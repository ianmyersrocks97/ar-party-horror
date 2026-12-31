using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum DreadState { Calm, Unease, Stalked, Hush, Strike, Aftermath }

    /// <summary>
    /// Pure-C# psychological tension &amp; pacing state machine (EditMode testable).
    /// Drives earned silences (Hush -> SetSilence), false-relief fakeouts (30%), weighted non-repeating channel picks,
    /// and escalating horror beats instead of isolated random timers.
    /// </summary>
    public sealed class DreadStateMachine
    {
        public DreadState State { get; private set; } = DreadState.Calm;
        public float StateAge { get; private set; }
        public float Tension { get; private set; }
        public bool WantsSilence => State == DreadState.Hush;
        public bool WantsPhantomFollower => State == DreadState.Unease || State == DreadState.Stalked;

        private float targetDuration = 12f;
        private bool falseReliefArmed;

        public void Reset()
        {
            State = DreadState.Calm;
            StateAge = 0f;
            Tension = 0f;
            targetDuration = 12f;
            falseReliefArmed = false;
        }

        /// <summary>Weighted random channel selection avoiding consecutive repeats.</summary>
        public static string PickStrikeChannel(FearVector fv, string lastChannel, float roll01)
        {
            string[] names = { "audio", "peripheral", "darkness", "gaze" };
            float[] weights =
            {
                Mathf.Max(0.1f, fv.audio) * (lastChannel == "audio" ? 0.25f : 1f),
                Mathf.Max(0.1f, fv.peripheral) * (lastChannel == "peripheral" ? 0.25f : 1f),
                Mathf.Max(0.1f, fv.darkness) * (lastChannel == "darkness" ? 0.25f : 1f),
                Mathf.Max(0.1f, fv.gaze) * (lastChannel == "gaze" ? 0.25f : 1f),
            };
            float sum = weights[0] + weights[1] + weights[2] + weights[3];
            float pick = Mathf.Clamp01(roll01) * sum;
            float acc = 0f;
            for (int i = 0; i < names.Length; i++)
            {
                acc += weights[i];
                if (pick <= acc) return names[i];
            }
            return names[0];
        }

        /// <summary>Advances tension &amp; state. Returns true on any state transition.</summary>
        public bool Step(float dt, int stage, float fear01, bool panic, float dice01, out DreadState entered)
        {
            entered = State;
            if (dt <= 0f) return false;
            StateAge += dt;
            float baseTension = Mathf.Clamp01((stage - 1) * 0.25f + fear01 * 0.55f + (panic ? 0.3f : 0f));
            Tension = Mathf.Lerp(Tension, baseTension, 1f - Mathf.Exp(-dt * 0.6f));

            if (StateAge < targetDuration) return false;

            DreadState prev = State;
            switch (State)
            {
                case DreadState.Calm:
                    Transition(DreadState.Unease, Mathf.Lerp(14f, 7f, Tension));
                    break;
                case DreadState.Unease:
                    Transition(DreadState.Stalked, Mathf.Lerp(11f, 6f, Tension));
                    break;
                case DreadState.Stalked:
                    falseReliefArmed = dice01 < 0.30f; // 30% false-relief beats train players to dread every hush
                    Transition(DreadState.Hush, Mathf.Lerp(3.0f, 4.4f, dice01));
                    break;
                case DreadState.Hush:
                    if (falseReliefArmed)
                    {
                        falseReliefArmed = false;
                        Transition(DreadState.Aftermath, 3.5f);
                    }
                    else
                    {
                        Transition(DreadState.Strike, 3.2f);
                    }
                    break;
                case DreadState.Strike:
                    Transition(DreadState.Aftermath, Mathf.Lerp(16f, 8f, Tension));
                    break;
                default:
                    Transition(DreadState.Calm, Mathf.Lerp(10f, 4f, Tension));
                    break;
            }
            entered = State;
            return State != prev;
        }

        public void ForceStrike(float duration = 3.0f) => Transition(DreadState.Strike, duration);

        private void Transition(DreadState next, float duration)
        {
            State = next;
            StateAge = 0f;
            targetDuration = Mathf.Max(0.5f, duration);
        }
    }

    /// <summary>
    /// Unified psychological horror conductor on the phone ("Project Nightmare").
    /// Bridges Host Director &amp; Dead-Player Ghost cues, earned silences with instant BreakSilence(),
    /// windowed RoomEar silence-traps (visible in MIC ON sign + stopped on app pause), live adaptive FearVector,
    /// all-adult unreliable REC HUD &amp; phantom RoomLabels, bag-tilt ambushes, blackout mutations, and witness-only scares.
    /// </summary>
    public sealed class DreadDirector : MonoBehaviour
    {
        /// <summary>True while DreadDirector's windowed silence-trap mic is listening (surfaced in RoomScares' MIC ON sign).</summary>
        public static bool MicRunning { get; private set; }

        private readonly DreadStateMachine fsm = new DreadStateMachine();
        private readonly CaseDirector caseDirector = new CaseDirector();
        private readonly EchoPlayback echoes = new EchoPlayback();
        private readonly CaseSoundscape soundscape = new CaseSoundscape();
        private bool lastReady;
        private readonly CaseDirectorAssets caseAssets = new CaseDirectorAssets();
        private bool directedBeat;
        private readonly RoomEar ear = new RoomEar(MicPriority.Dread);
        private readonly HashSet<int> handledCues = new HashSet<int>();
        private readonly System.Random rng = new System.Random();

        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poseSource;
        private AmbientLaneMixer mixer;
        private RoomLight roomLight;
        private RoomHauntEffects room;
        private RoomScares scares;
        private WallLife wallLife;
        private RoomLabels labels;
        private PeerHeads peerHeads;
        private PeripheralStalker peripheral;
        private RoomScars scars;

        private FearVector fearVector = FearVector.Default;
        private MinotaurView cachedView;
        private BagState cachedBag;
        private GameObject behindFriendObj;
        private MonsterBody behindFriendBody;
        private Vector3 behindFriendFloor;
        private bool behindFriendSnapped;
        private float behindFriendUntil, glitchUntil, nextGlitchAt, nextProfileSync, polaroidResurfaceAt = -1f;
        private bool hushTrapped, bagWasSideways, bagAmbushReady, wasKid;
        private float bagSidewaysFor;
        private int lastPhotosTaken;
        private string lastPhase, lastStrikeChannel;

        public DreadState State => fsm.State;
        public FearVector LiveFearVector => fearVector;

        public void Bind(
            MinotaurClient c,
            RoomLocationTracker t,
            RoomLocationPoseSource p,
            AmbientLaneMixer m,
            RoomLight light,
            RoomHauntEffects effects,
            RoomScares roomScares,
            WallLife walls,
            RoomLabels roomLabels,
            PeerHeads peers,
            PeripheralStalker stalker,
            RoomScars roomScars)
        {
            if (roomLight != null) roomLight.BlackoutPeak -= OnBlackoutPeak;
            if (room != null) room.TurnedAway -= OnTurnedAway;
            if (peripheral != null) peripheral.PeripheralResolved -= OnPeripheralResolved;

            client = c;
            tracker = t;
            poseSource = p;
            mixer = m;
            roomLight = light;
            room = effects;
            scares = roomScares;
            wallLife = walls;
            labels = roomLabels;
            peerHeads = peers;
            peripheral = stalker;
            scars = roomScars;

            if (roomLight != null) roomLight.BlackoutPeak += OnBlackoutPeak;
            if (room != null) room.TurnedAway += OnTurnedAway;
            if (peripheral != null) peripheral.PeripheralResolved += OnPeripheralResolved;

            if (HIVEBaselineProfile.TryLoad(HIVEBaselineProfile.FilePath, out var saved))
                fearVector = saved.fearVector;
        }

        private void OnApplicationPause(bool paused)
        {
            if (!paused) return;
            soundscape.Stop();
            echoes.Stop();
            ear.Stop();
            MicRunning = false;
        }

        private void OnDisable() { StopAllHorror(resetCycle: true); }

        // Keep preparing during the 2D breaks. A disabled phone reports zero so the host can
        // downgrade the plan for everyone without waiting for a timeout.
        private bool TickCase(MinotaurView view, Camera cam, bool kid)
        {
            if (client == null || !client.IsCurrentSession(view) || client.Stopped || client.HostPaused || kid)
            { soundscape.Stop(); echoes.Stop(); return false; }
            double now = Time.realtimeSinceStartupAsDouble;
            if (!caseDirector.Read(view, client.JoinGeneration, client.StopGeneration, now))
            { soundscape.Stop(); echoes.Stop(); return false; }

            bool enabled = !kid && mixer != null && mixer.isActiveAndEnabled;
            int thermal = enabled ? (tracker != null ? tracker.DirectorTier : 1) : 0;
            bool supported = false;
            bool loaded = thermal == 0 || caseAssets.Ready(out supported);
            int budget = caseDirector.Sample(Time.unscaledDeltaTime, thermal, supported);
            bool active = budget > 0 && cam != null && cam.isActiveAndEnabled && !client.ActionsPaused && !AudioListener.pause;
            // A painted wall is static scenery. A teammate's attacks and short holds must not blink it on and off.
            if (room != null && thermal >= 2) room.Scenery.Prepare(view.scenarioId);
            if (!caseDirector.Live && thermal > 0) soundscape.Prepare(view);
            bool available = active && !CaseDirector.Busy(view) && (scares == null || scares.Active == RoomScare.None);
            bool occupied = (wallLife != null && wallLife.Active != WallScene.None) || (room != null && room.SpiritShowing);
            bool attack = CaseDirector.Threatened(view);
            bool echo = echoes.Update(view, caseDirector, cam, budget, available, room, occupied, attack);
            if (loaded && (caseDirector.ReportDue(client.JoinGeneration, client.StopGeneration, now) || lastReady != echoes.Ready))
            {
                lastReady = echoes.Ready;
                client.SendDirectorReady(view, caseDirector.Revision, budget, lastReady);
            }
            string effect = caseDirector.Take(available && !attack, out bool reserve);
            if (effect != null)
            {
                Vector3 door = effect == "knock" ? NearestDoorOrBehind(cam.transform.position, cam.transform.forward) : default;
                occupied |= !CaseDirector.AllowShadow(view) || room != null && room.SurfaceShowing;
                // Keep the currently visible scene. Shadow has an authored footfall fallback.
                caseAssets.Play(effect, mixer, room, cam, door, occupied ? 1 : budget, HauntSoundLogic.Quiet(view));
            }
            bool duck = !available || attack || reserve || echo || echoes.Approaching;
            if (caseDirector.Live && active)
                soundscape.Tick(view,mixer,budget,duck,Time.unscaledDeltaTime);
            else soundscape.Stop();
            bool scenery = caseDirector.ShowScenery(budget,now);
            if (room != null)
            {
                bool props = room.Scenery.CanDraw(caseDirector.Revision,budget,scenery,Time.unscaledTime);
                if (scenery && active)
                {
                    props = props && room.Scenery.UpdateNodes(poseSource?.ActivePackage, tracker);
                    room.Dress(view,cam,props,budget >= 3 && !duck,echoes.Actor);
                }
            }
            return reserve || echo;
        }

        private void ReserveRoom(bool on)
        {
            if (wallLife != null) wallLife.DirectorReserved = on;
            if (scares != null) scares.DirectorReserved = on;
            if (room != null) room.DirectorReserved = on;
        }

        private void OnDestroy()
        {
            echoes.Dispose();
            soundscape.Dispose();
            Bind(null, null, null, null, null, null, null, null, null, null, null, null);
            ear.Dispose();
            MicRunning = false;
            RoomHauntEffects.Release(behindFriendObj);
        }

        private void Update()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            MinotaurView view = client != null ? client.View : null;
            bool kid = mixer != null && mixer.KidMode;
            bool stoppedOrHostPaused = client != null && (client.Stopped || client.HostPaused);
            bool trackingPaused = client != null && client.ActionsPaused && !stoppedOrHostPaused;
            bool inRound = view != null && (view.phase == "R1" || view.phase == "R2" || view.phase == "R3");
            bool wasDirected = directedBeat;
            directedBeat = TickCase(view, cam, kid);
            ReserveRoom(directedBeat || echoes.Approaching);
            if (echoes.Approaching)
            {
                room?.YieldToEcho();
                wallLife?.YieldToEcho();
            }

            // Hide persistent room scars immediately during ALL-STOP, HostPaused, or lost tracking; restore when active.
            scars?.SetVisible(inRound && !stoppedOrHostPaused && !trackingPaused && !kid);

            if (cam == null || !inRound || stoppedOrHostPaused)
            {
                if (view == null || view.phase == "LOBBY" || view.phase == "COMPLETE" || view.phase == "FAILED")
                {
                    scars?.ClearAll();
                    handledCues.Clear();
                    polaroidResurfaceAt = -1f;
                }
                StopAllHorror(resetCycle: true);
                return;
            }

            if (trackingPaused)
            {
                // Freeze the DreadDirector cycle across brief tracking hiccups instead of discarding 60s of tension.
                StopAllHorror(resetCycle: false);
                return;
            }

            if (kid && !wasKid) StopAllHorror(resetCycle: true);
            wasKid = kid;

            if (view.phase != lastPhase)
            {
                lastPhase = view.phase;
                hushTrapped = false;
                fsm.Reset();
            }

            if (!ReferenceEquals(view, cachedView))
            {
                cachedView = view;
                cachedBag = BagState.Read(view.raw);
            }

            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            float now = Time.unscaledTime;
            Vector3 eye = cam.transform.position, forward = cam.transform.forward;
            BagState bag = cachedBag;
            int stage = WallLife.Stage(view.phase);
            int sanity = bag != null ? bag.sanity : 100;
            bool panic = bag != null && bag.panic;
            float fear01 = HauntSoundLogic.Fear(view.hp, 100, bag);

            // Sync adaptive FearVector to the host every 20s so the host Director biases its deck for this player.
            if (now >= nextProfileSync && client != null && client.IsJoined)
            {
                nextProfileSync = now + 20f;
                client.SendFearProfile(fearVector.audio, fearVector.peripheral, fearVector.darkness, fearVector.gaze);
            }

            // Track new polaroid photos so we can resurface a mutated version 45-70s later!
            if (scares != null && scares.PhotosTaken > lastPhotosTaken)
            {
                lastPhotosTaken = scares.PhotosTaken;
                polaroidResurfaceAt = now + 45f + (float)rng.NextDouble() * 25f;
            }
            if (!kid && !directedBeat && polaroidResurfaceAt > 0f && now >= polaroidResurfaceAt)
            {
                polaroidResurfaceAt = -1f;
                scares?.ResurfaceMutatedPhoto(rng.Next(2) == 0 ? "IT WAS BEHIND YOU" : "IT MOVED IN THE PHOTO");
            }

            if (directedBeat && !wasDirected)
            {
                ear.Stop();
                MicRunning = false;
                mixer.SetSilence(false);
                mixer.SetPhantomFollower(false);
                peripheral?.StopAll();
                ClearUnreliableHud();
            }
            // Consume private cues after clearing ambience, so their HUD survives.
            if (bag != null && bag.cues.Count > 0)
            {
                foreach (BagCue cue in bag.cues)
                {
                    if (!handledCues.Add(cue.id)) continue;
                    soundscape.DuckPrivate();
                    echoes.Stop();
                    ExecuteHostCue(cue, eye, forward, cam.projectionMatrix, kid, view);
                }
            }

            // Reserve the planned cue's window without muting private gameplay cues or resetting the cycle.
            if (directedBeat)
            {
                if (behindFriendObj != null && now >= behindFriendUntil) behindFriendObj.SetActive(false);
                return;
            }

            // 2. Step peripheral phantoms & haunted ceiling baits.
            if (!kid) peripheral?.Step(dt, eye, forward, cam);
            else peripheral?.StopAll();

            // 3. Step Witness-Only "Behind Your Friend" apparition (test against stored floor + chest height, trigger head-snap ONCE).
            if (behindFriendObj != null && behindFriendObj.activeSelf)
            {
                if (now >= behindFriendUntil || kid) behindFriendObj.SetActive(false);
                else if (!behindFriendSnapped && behindFriendBody != null)
                {
                    Vector3 chest = behindFriendFloor + Vector3.up * (behindFriendBody.Height * 0.65f);
                    if (Vector3.Angle(forward, chest - eye) < 16f)
                    {
                        behindFriendSnapped = true;
                        behindFriendBody.TriggerHeadSnap(1f);
                        behindFriendUntil = Mathf.Min(behindFriendUntil, now + 0.65f);
                        BodycamDarknessSettings.PulseDropout(0.45f);
                        HauntSounds.Play("sting", 0.6f, chest);
                    }
                }
            }

            if (kid)
            {
                ear.Stop();
                MicRunning = false;
                return;
            }

            // 4. Advance DreadStateMachine (hold before Hush/Strike if another scare or busy hold is active).
            bool otherScareBusy = RoomScareLogic.Busy(view) ||
                                  (scares != null && scares.Active != RoomScare.None) ||
                                  (wallLife != null && wallLife.Active != WallScene.None) ||
                                  (room != null && room.SpiritShowing);
            bool holdBeforeStrike = otherScareBusy && (fsm.State == DreadState.Stalked || fsm.State == DreadState.Hush);
            if (!holdBeforeStrike && fsm.Step(dt, stage, fear01, panic, (float)rng.NextDouble(), out DreadState entered))
                OnEnterState(entered, eye, forward, cam.projectionMatrix, stage);

            mixer?.SetSilence(fsm.WantsSilence);
            mixer?.SetPhantomFollower(fsm.WantsPhantomFollower || panic, Mathf.Lerp(0.45f, 0.9f, fear01));

            // Windowed RoomEar "Don't Breathe" Silence-Trap during Hush (strictly disabled in Camazotz rounds; shown in MIC ON sign).
            bool canListen = fsm.State == DreadState.Hush && !hushTrapped && RoomScareLogic.MayListen(view) &&
                             CamazotzMicrophone.Allowed && (scares == null || scares.Active == RoomScare.None);
            if (canListen)
            {
                BodycamDarknessSettings.PulseFrost(0.35f);
                bool deaf = room != null && now - Mathf.Max(room.WhisperedAt, HauntSounds.SpokeAt) < 2.0f;
                Heard heard = ear.Listen(now, deaf);
                MicRunning = ear.Running;
                if (heard == Heard.Speech || heard == Heard.Scream)
                {
                    hushTrapped = true;
                    ear.Stop();
                    MicRunning = false;
                    fearVector.RecordOutcome("audio", true, fsm.StateAge);
                    TriggerSilenceTrapPunishment(eye, forward);
                }
            }
            else
            {
                ear.Stop();
                MicRunning = false;
            }

            // 5. Bag-Opening Vulnerability Ambush (RecHudOverlay.Turned != 0 means phone is sideways in the bag!).
            StepBagVulnerability(dt, eye, forward, cam.projectionMatrix);

            // 6. All-Adult Unreliable REC HUD & Phantom RoomLabels at low Sanity / curses (never touches ALL-STOP!).
            StepUnreliableUi(now, eye, forward, sanity, panic, bag);
        }

        private void OnEnterState(DreadState state, Vector3 eye, Vector3 forward, Matrix4x4 proj, int stage)
        {
            if (state == DreadState.Hush)
            {
                hushTrapped = false;
                // Play the pacing step right as hush begins (before silence fully fades in).
                Vector3 doorAt = NearestDoorOrBehind(eye, forward);
                HauntSounds.Play("step-heavy", 0.55f, doorAt);
            }
            else if (state == DreadState.Strike)
            {
                // Break silence immediately so the strike sound is never muted by the Hush fade!
                mixer?.BreakSilence();
                if (!hushTrapped) fearVector.RecordOutcome("audio", false, -1f); // quiet hush -> slightly decay audio bias
                string channel = DreadStateMachine.PickStrikeChannel(fearVector, lastStrikeChannel, (float)rng.NextDouble());
                lastStrikeChannel = channel;
                if (channel == "peripheral" && peripheral != null && peripheral.TriggerPeripheral(eye, forward, proj)) return;
                if (stage >= 2 && peripheral != null && (channel == "gaze" || rng.Next(3) == 0) && peripheral.TriggerCeilingBait(eye, forward)) return;
                if (channel == "audio")
                {
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayBehindEar(wh, 0.8f);
                    else HauntSounds.Play("knock", 0.85f, NearestDoorOrBehind(eye, forward));
                }
                else
                {
                    BodycamDarknessSettings.SputterFlicker = 0.55f;
                    BodycamDarknessSettings.PulseChroma(0.4f, 1.4f);
                    peripheral?.TriggerPeripheral(eye, forward, proj);
                }
            }
        }

        private void TriggerSilenceTrapPunishment(Vector3 eye, Vector3 forward)
        {
            Vector3 doorAt = NearestDoorOrBehind(eye, forward);
            mixer?.BreakSilence();
            HauntSounds.Play("door-slam", 0.95f, doorAt);
            BodycamDarknessSettings.PulseChroma(0.75f, 1.0f);
            BodycamDarknessSettings.PulseDropout(0.5f);
            mixer?.Scare(0.7f, 0.9f);
            mixer?.HapticPulse(90);
            labels?.FlashPhantomLabel("IT HEARD YOU", doorAt, 3.2f);
            fsm.ForceStrike(2.5f);
        }

        private void ExecuteHostCue(BagCue cue, Vector3 eye, Vector3 forward, Matrix4x4 proj, bool kid, MinotaurView view)
        {
            if (cue == null || kid) return;
            mixer?.BreakSilence();
            switch (cue.kind)
            {
                case "taunt":
                {
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayBehindEar(wh, 0.85f);
                    BodycamDarknessSettings.PulseChroma(0.45f, 1.4f);
                    mixer?.HapticPulse(55);
                    TriggerBriefHudGlitch("WATCHING", 1.2f, false, false);
                    break;
                }
                case "whisper":
                {
                    Vector3 at = TryNodeWorld(cue.nodeId, out Vector3 nodeFloor) ? nodeFloor + Vector3.up * 1.45f : NearestDoorOrBehind(eye, forward);
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayFrom(wh, at, 0.65f, true);
                    else HauntSounds.Play("whisper", 0.65f, at);
                    break;
                }
                case "hallucination":
                {
                    if (!RoomScareLogic.Busy(view))
                    {
                        peripheral?.TriggerPeripheral(eye, forward, proj);
                        BodycamDarknessSettings.PulseChroma(0.35f, 1.4f);
                    }
                    break;
                }
                case "mom":
                {
                    if (cue.stage >= 2)
                    {
                        BodycamDarknessSettings.PulseChroma(cue.stage >= 3 ? 0.45f : 0.2f, 1.5f);
                        if (cue.stage >= 3) TriggerBriefHudGlitch("NOT MOM", 1.1f, false, false);
                    }
                    break;
                }
                case "behind_friend":
                {
                    if (RoomScareLogic.Busy(view)) break;
                    Vector3 spot = Vector3.zero;
                    bool placed = false;
                    if (peerHeads != null && peerHeads.TryGetPeerWorldPose(cue.targetId, out Vector3 peerPos, out Vector3 peerFwd))
                    {
                        spot = peerPos - Vector3.ProjectOnPlane(peerFwd, Vector3.up).normalized * 0.85f;
                        spot.y = room != null && room.Memory.Scan.hasFloor ? room.Memory.Scan.floorY : eye.y - 1.45f;
                        placed = true;
                    }
                    else if (TryNodeWorld(cue.nodeId, out Vector3 nodeFloor)) { spot = nodeFloor; placed = true; }
                    if (placed) SpawnBehindFriend(spot, eye);
                    break;
                }
                case "doppelganger":
                {
                    if (RoomScareLogic.Busy(view)) break;
                    Vector3 floor = TryNodeWorld(cue.nodeId, out Vector3 nodeFloor) ? nodeFloor : room != null ? room.FeetTowards(eye, -forward) : eye + forward * 2.4f;
                    peerHeads?.SpawnDoppelganger(cue.targetId, cue.targetName, floor, eye);
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayFrom(wh, floor + Vector3.up * 1.5f, 0.7f, true);
                    break;
                }
                case "ghost_knock":
                {
                    Vector3 doorAt = NearestDoorOrBehind(eye, forward);
                    HauntSounds.Play("knock", 0.95f, doorAt);
                    StartCoroutine(DelayedKnocks(doorAt));
                    room?.ShowSurface(RoomSurfaceEffect.Shadow, doorAt, (eye - doorAt).normalized, 1.1f, eye);
                    break;
                }
                case "ghost_whisper":
                {
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayBehindEar(wh, 0.85f);
                    BodycamDarknessSettings.PulseFrost(0.6f);
                    Vector3 corner = BestCornerInView(eye, forward);
                    peerHeads?.SpawnGhostPeek(cue.fromId, corner, eye);
                    break;
                }
                case "ghost_cold":
                case "cold":
                    BodycamDarknessSettings.PulseFrost(0.9f);
                    HauntSounds.Play("breath-scared", 0.55f);
                    break;
                case "ghost_jam":
                case "jam":
                    HauntSounds.Play("door-slam", 0.8f, NearestDoorOrBehind(eye, forward));
                    break;
                case "snatch":
                    BodycamDarknessSettings.PulseDropout(0.55f);
                    BodycamDarknessSettings.PulseChroma(0.6f, 1.4f);
                    mixer?.HapticPulse(110);
                    HauntSounds.Play("sting", 0.8f);
                    break;
                case "panic":
                    BodycamDarknessSettings.SputterFlicker = 0.65f;
                    TriggerBriefHudGlitch("DON'T TURN", 2.2f, true, false);
                    break;
                case "ghost_lights":
                    BodycamDarknessSettings.SputterFlicker = 0.7f;
                    break;
                default:
                    Debug.LogWarning("[DreadDirector] unknown host cue kind: " + cue.kind);
                    break;
            }
        }

        private System.Collections.IEnumerator DelayedKnocks(Vector3 at)
        {
            yield return new WaitForSecondsRealtime(0.42f);
            if (this != null && isActiveAndEnabled && client != null && !client.Stopped && !client.HostPaused)
            {
                mixer?.BreakSilence();
                HauntSounds.Play("knock", 0.95f, at);
            }
            yield return new WaitForSecondsRealtime(0.42f);
            if (this != null && isActiveAndEnabled && client != null && !client.Stopped && !client.HostPaused)
            {
                mixer?.BreakSilence();
                HauntSounds.Play("knock", 1.0f, at);
            }
        }

        private void SpawnBehindFriend(Vector3 floor, Vector3 eye)
        {
            if (behindFriendObj == null) behindFriendObj = new GameObject("BehindFriendApparition");
            behindFriendObj.SetActive(true);
            behindFriendBody = MonsterBody.Ensure(behindFriendObj, RoomScares.HiddenKey);
            if (behindFriendBody == null) { behindFriendObj.SetActive(false); return; }
            behindFriendBody.Veiled = false;
            behindFriendBody.Still = true;
            behindFriendBody.Posture = MonsterPosture.FacingCorner;
            behindFriendBody.EyeShine = 1.6f;
            behindFriendFloor = floor;
            behindFriendSnapped = false;
            behindFriendBody.Pose(eye, floor, 0.2f);
            behindFriendUntil = Time.unscaledTime + 7.5f;
            HauntSounds.Play("whisper", 0.55f, floor + Vector3.up * 1.5f);
        }

        private void StepBagVulnerability(float dt, Vector3 eye, Vector3 forward, Matrix4x4 proj)
        {
            bool sideways = RecHudOverlay.Turned != 0;
            if (sideways)
            {
                bagSidewaysFor += dt;
                if (bagSidewaysFor > 1.4f && !bagAmbushReady)
                {
                    bagAmbushReady = true;
                    mixer?.BreakSilence();
                    HauntSounds.Play("step-heavy", 0.75f, eye + forward * 1.4f);
                }
            }
            else if (bagWasSideways && bagAmbushReady)
            {
                bagAmbushReady = false;
                bagSidewaysFor = 0f;
                scars?.PlaceScarOnWallBehind(room, eye, -forward, RoomScarKind.WetHandprints);
                peripheral?.TriggerPeripheral(eye, forward, proj);
                BodycamDarknessSettings.PulseChroma(0.4f, 1.8f);
            }
            else bagSidewaysFor = 0f;
            bagWasSideways = sideways;
        }

        private void StepUnreliableUi(float now, Vector3 eye, Vector3 forward, int sanity, bool panic, BagState bag)
        {
            bool cursed = bag != null && bag.effects.Exists(e => !e.good && (e.id == "confused" || e.id == "garbled" || e.id == "sight" || e.id == "panic"));
            bool eligible = sanity < 65 || panic || cursed;
            if (!eligible)
            {
                ClearUnreliableHud();
                return;
            }
            if (now < glitchUntil) return;
            ClearUnreliableHud();
            if (now < nextGlitchAt) return;
            nextGlitchAt = now + Mathf.Lerp(18f, 7f, Mathf.Clamp01((65f - sanity) / 35f));

            int roll = rng.Next(4);
            if (roll == 0) TriggerBriefHudGlitch("WATCHING", 1.1f, true, false);
            else if (roll == 1) TriggerBriefHudGlitch("2 IN ROOM", 0.9f, false, false);
            else if (roll == 2) TriggerBriefHudGlitch(null, 1.6f, true, true);
            else labels?.FlashPhantomLabel(rng.Next(2) == 0 ? "BEHIND YOU" : "DOORWAY (OPEN)", eye - forward * 2.2f, 4.2f);
        }

        private void TriggerBriefHudGlitch(string modeWord, float seconds, bool reverseClock, bool zeroBat)
        {
            RecHudOverlay.GlitchActive = true;
            RecHudOverlay.GlitchModeLabel = modeWord;
            RecHudOverlay.TimecodeReversed = reverseClock;
            RecHudOverlay.FakeZeroBattery = zeroBat;
            glitchUntil = Time.unscaledTime + seconds;
        }

        private static void ClearUnreliableHud()
        {
            RecHudOverlay.GlitchActive = false;
            RecHudOverlay.GlitchModeLabel = null;
            RecHudOverlay.TimecodeReversed = false;
            RecHudOverlay.FakeZeroBattery = false;
        }

        private void OnTurnedAway(Vector3 behindDir)
        {
            if (directedBeat) return;
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            if (cam == null || mixer != null && mixer.KidMode) return;
            RoomScarKind kind = (RoomScarKind)rng.Next(3);
            scars?.PlaceScarOnWallBehind(room, cam.transform.position, cam.transform.forward, kind);
        }

        private void OnBlackoutPeak()
        {
            if (directedBeat) return;
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            if (cam == null || mixer != null && mixer.KidMode) return;
            Vector3 eye = cam.transform.position, fwd = cam.transform.forward;
            mixer?.BreakSilence();
            scars?.PlaceScarOnWallBehind(room, eye, fwd, RoomScarKind.TallyScratches);
            labels?.FlashPhantomLabel("BEHIND YOU", eye - fwd * 2f, 3.0f);
            HauntSounds.Play("creak", 0.7f, NearestDoorOrBehind(eye, fwd));
            fearVector.RecordOutcome("darkness", true, 0.9f);
        }

        private void OnPeripheralResolved(bool caught, float reactionSec)
        {
            fearVector.RecordOutcome("peripheral", caught, reactionSec);
        }

        private Vector3 BestCornerInView(Vector3 eye, Vector3 forward)
        {
            if (room != null && room.Memory.Scan.corners.Count > 0)
            {
                float bestAngle = float.MaxValue;
                Vector3 best = default;
                foreach (Vector3 c in room.Memory.Scan.corners)
                {
                    Vector3 up = new Vector3(c.x, eye.y, c.z);
                    float dist = Vector3.Distance(eye, up);
                    if (dist < 1.0f || dist > 6f) continue;
                    float ang = Vector3.Angle(forward, up - eye);
                    if (ang < bestAngle) { bestAngle = ang; best = up; }
                }
                if (bestAngle < float.MaxValue) return best;
            }
            return eye + Vector3.ProjectOnPlane(forward, Vector3.up).normalized * 2.2f;
        }

        private Vector3 NearestDoorOrBehind(Vector3 eye, Vector3 forward)
        {
            if (room != null)
            {
                float best = float.MaxValue;
                Vector3 bestAt = default;
                foreach (RoomFeature f in room.Memory.Scan.features)
                {
                    if (f.kind != FeatureKind.Door && f.kind != FeatureKind.Doorway && f.kind != FeatureKind.Window) continue;
                    float d = Vector3.Distance(eye, f.centre);
                    if (d < best) { best = d; bestAt = f.centre; }
                }
                if (best < float.MaxValue) return bestAt;
                foreach (Doorway d in room.Memory.Scan.doors)
                {
                    float dist = Vector3.Distance(eye, d.centre);
                    if (dist < best) { best = dist; bestAt = d.centre + Vector3.up * 1.4f; }
                }
                if (best < float.MaxValue) return bestAt;
            }
            return eye - Vector3.ProjectOnPlane(forward, Vector3.up).normalized * 2.0f;
        }

        private bool TryNodeWorld(string nodeId, out Vector3 worldPos)
        {
            worldPos = default;
            if (string.IsNullOrEmpty(nodeId) || poseSource?.ActivePackage?.nodeBindings == null || tracker?.GameLocation == null) return false;
            RoomPackageV2 pkg = poseSource.ActivePackage;
            foreach (RoomNodeBindingV2 n in pkg.nodeBindings)
                if (n != null && n.nodeId == nodeId)
                    return tracker.GameLocation.TryRoomToWorldPosition(n.GetUnityRoomPosition(pkg, tracker.LastFrameConvention), out worldPos);
            return false;
        }

        public void StopAllHorror(bool resetCycle = true)
        {
            soundscape.Stop();
            echoes.Stop();
            ReserveRoom(false);
            if (resetCycle) fsm.Reset();
            ear.Stop();
            MicRunning = false;
            mixer?.SetSilence(false);
            mixer?.SetPhantomFollower(false);
            peripheral?.StopAll();
            peerHeads?.StopApparitions();
            labels?.ClearPhantomLabel();
            ClearUnreliableHud();
            BodycamDarknessSettings.FrostIntensity = 0f;
            BodycamDarknessSettings.SputterFlicker = 0f;
            if (behindFriendObj != null) behindFriendObj.SetActive(false);
            hushTrapped = bagAmbushReady = false;
        }
    }
}
