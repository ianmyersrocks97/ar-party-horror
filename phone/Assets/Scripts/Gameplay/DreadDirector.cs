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
    /// Drives earned silences (Hush -> SetSilence), false-relief fakeouts (30%), and escalating horror beats
    /// instead of isolated random timers.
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

        /// <summary>Advances tension &amp; state. Returns true on the exact frame Strike begins, or when a Hush silence-trap opens.</summary>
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
                        // False relief: silence lifts for 3.5s, then strikes during the exhale!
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
    /// Bridges:
    /// - Host Director &amp; Dead-Player Ghost cues (you.bag.cues[]) into embodied 3D AR + spatial audio events
    /// - DreadStateMachine earned silences (AmbientLaneMixer.SetSilence) &amp; Windowed RoomEar "Don't Breathe" silence traps
    /// - Live adaptive HIVEBaselineProfile.FearVector synced back to the host
    /// - All-adult unreliable REC HUD &amp; phantom RoomLabels at low Sanity / curses (never touching ALL-STOP or safety banners)
    /// - Bag-opening vulnerability ambushes, Turn-Away room scar mutations, Blackout "Musical Chairs", and Witness-Only "Behind Your Friend" scares.
    /// </summary>
    public sealed class DreadDirector : MonoBehaviour
    {
        private readonly DreadStateMachine fsm = new DreadStateMachine();
        private readonly RoomEar ear = new RoomEar();
        private readonly HashSet<int> handledCues = new HashSet<int>();
        private readonly System.Random rng = new System.Random();

        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poseSource;
        private AmbientLaneMixer mixer;
        private RoomLight roomLight;
        private RoomHauntEffects room;
        private RoomScares scares;
        private RoomLabels labels;
        private PeerHeads peerHeads;
        private PeripheralStalker peripheral;
        private RoomScars scars;

        private FearVector fearVector = FearVector.Default;
        private GameObject behindFriendObj;
        private MonsterBody behindFriendBody;
        private float behindFriendUntil, glitchUntil, nextGlitchAt, nextProfileSync, polaroidResurfaceAt = -1f;
        private bool hushTrapped, bagWasSideways, bagAmbushReady;
        private float bagSidewaysFor, nextBeatKnock;
        private int lastPhotosTaken;
        private string lastPhase;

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

        private void OnDisable() { StopAllHorror(); }

        private void OnDestroy()
        {
            Bind(null, null, null, null, null, null, null, null, null, null, null);
            ear.Dispose();
            RoomHauntEffects.Release(behindFriendObj);
        }

        private void Update()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            MinotaurView view = client != null ? client.View : null;
            bool kid = mixer != null && mixer.KidMode;
            bool playing = cam != null && RoomHauntLogic.Allowed(view, client != null && (client.ActionsPaused || client.Stopped || client.HostPaused));

            if (!playing)
            {
                if (view == null || view.phase == "LOBBY" || view.phase == "COMPLETE" || view.phase == "FAILED")
                {
                    scars?.ClearAll();
                    handledCues.Clear();
                    polaroidResurfaceAt = -1f;
                }
                StopAllHorror();
                return;
            }

            if (view.phase != lastPhase)
            {
                lastPhase = view.phase;
                hushTrapped = false;
            }

            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            float now = Time.unscaledTime;
            Vector3 eye = cam.transform.position, forward = cam.transform.forward;
            BagState bag = BagState.Read(view.raw);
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

            // Track new polaroid photos so we can resurface a mutated version 50s later!
            if (scares != null && scares.PhotosTaken > lastPhotosTaken)
            {
                lastPhotosTaken = scares.PhotosTaken;
                polaroidResurfaceAt = now + 45f + (float)rng.NextDouble() * 25f;
            }
            if (!kid && polaroidResurfaceAt > 0f && now >= polaroidResurfaceAt)
            {
                polaroidResurfaceAt = -1f;
                scares?.ResurfaceMutatedPhoto(rng.Next(2) == 0 ? "IT WAS BEHIND YOU" : "IT MOVED IN THE PHOTO");
            }

            // 1. Consume Host Director & Dead-Player Ghost structured AR cues (you.bag.cues[]).
            if (bag != null && bag.cues.Count > 0)
            {
                foreach (BagCue cue in bag.cues)
                {
                    if (!handledCues.Add(cue.id)) continue;
                    ExecuteHostCue(cue, eye, forward, kid);
                }
            }

            // 2. Step peripheral phantoms & haunted ceiling baits.
            if (!kid) peripheral?.Step(dt, eye, forward);
            else peripheral?.StopAll();

            // 3. Step Witness-Only "Behind Your Friend" apparition.
            if (behindFriendObj != null && behindFriendObj.activeSelf)
            {
                if (now >= behindFriendUntil || kid) behindFriendObj.SetActive(false);
                else if (behindFriendBody != null && Vector3.Angle(forward, behindFriendBody.transform.position - eye) < 16f)
                {
                    behindFriendBody.TriggerHeadSnap(1f);
                    behindFriendUntil = Mathf.Min(behindFriendUntil, now + 0.55f);
                    BodycamDarknessSettings.PulseDropout(0.45f);
                }
            }

            // 4. Advance DreadStateMachine (earned silences, extra footsteps, silence-traps, and strikes).
            if (kid)
            {
                mixer?.SetSilence(false);
                mixer?.SetPhantomFollower(false);
                ClearUnreliableHud();
                ear.Stop();
                return;
            }

            if (fsm.Step(dt, stage, fear01, panic, (float)rng.NextDouble(), out DreadState entered))
                OnEnterState(entered, eye, forward, stage);

            mixer?.SetSilence(fsm.WantsSilence);
            mixer?.SetPhantomFollower(fsm.WantsPhantomFollower || panic, Mathf.Lerp(0.45f, 0.9f, fear01));

            // Windowed RoomEar "Don't Breathe" Silence-Trap during Hush (strictly disabled in Camazotz rounds).
            bool canListen = fsm.State == DreadState.Hush && !hushTrapped && RoomScareLogic.MayListen(view) &&
                             CamazotzMicrophone.Allowed && (scares == null || scares.Active == RoomScare.None);
            if (canListen)
            {
                BodycamDarknessSettings.PulseFrost(0.35f);
                bool deaf = room != null && now - Mathf.Max(room.WhisperedAt, HauntSounds.SpokeAt) < 1.8f;
                Heard heard = ear.Listen(now, deaf);
                if (heard == Heard.Speech || heard == Heard.Scream)
                {
                    hushTrapped = true;
                    ear.Stop();
                    fearVector.RecordOutcome("audio", true, fsm.StateAge);
                    TriggerSilenceTrapPunishment(eye, forward);
                }
            }
            else ear.Stop();

            // 5. Bag-Opening Vulnerability Ambush (RecHudOverlay.Turned != 0 means phone is sideways in the bag!).
            StepBagVulnerability(dt, eye, forward);

            // 6. All-Adult Unreliable REC HUD & Phantom RoomLabels at low Sanity / curses (never touches ALL-STOP!).
            StepUnreliableUi(now, eye, forward, sanity, panic, bag);
        }

        private void OnEnterState(DreadState state, Vector3 eye, Vector3 forward, int stage)
        {
            if (state == DreadState.Hush)
            {
                hushTrapped = false;
                // Heavy pacing steps outside the nearest real doorway right as the room drops dead silent.
                Vector3 doorAt = NearestDoorOrBehind(eye, forward);
                HauntSounds.Play("step-heavy", 0.55f, doorAt);
            }
            else if (state == DreadState.Strike)
            {
                string channel = fearVector.StrongestChannel();
                if (channel == "peripheral" && peripheral != null && peripheral.TriggerPeripheral(eye, forward)) return;
                if (stage >= 2 && peripheral != null && rng.Next(3) == 0 && peripheral.TriggerCeilingBait(eye, forward)) return;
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
                    if (peripheral != null) peripheral.TriggerPeripheral(eye, forward);
                }
            }
        }

        private void TriggerSilenceTrapPunishment(Vector3 eye, Vector3 forward)
        {
            Vector3 doorAt = NearestDoorOrBehind(eye, forward);
            mixer?.SetSilence(false);
            HauntSounds.Play("door-slam", 0.95f, doorAt);
            BodycamDarknessSettings.PulseChroma(0.75f, 1.0f);
            BodycamDarknessSettings.PulseDropout(0.5f);
            mixer?.Scare(0.7f, 0.9f);
            mixer?.HapticPulse(90);
            labels?.FlashPhantomLabel("IT HEARD YOU", doorAt, 3.2f);
            fsm.ForceStrike(2.5f);
        }

        private void ExecuteHostCue(BagCue cue, Vector3 eye, Vector3 forward, bool kid)
        {
            if (cue == null || kid) return;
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
                case "behind_friend":
                {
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
                    nextBeatKnock = Time.unscaledTime + 0.45f;
                    StartCoroutine(DelayedKnocks(doorAt));
                    room?.ShowSurface(RoomSurfaceEffect.Shadow, doorAt, (eye - doorAt).normalized, 1.1f, eye);
                    break;
                }
                case "ghost_whisper":
                {
                    AudioClip wh = HauntSounds.Clip("whisper");
                    if (wh != null) mixer?.PlayBehindEar(wh, 0.85f);
                    BodycamDarknessSettings.PulseFrost(0.6f);
                    Vector3 corner = room != null && room.Memory.Scan.corners.Count > 0
                        ? new Vector3(room.Memory.Scan.corners[0].x, eye.y, room.Memory.Scan.corners[0].z)
                        : eye - forward * 2f;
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
            }
        }

        private System.Collections.IEnumerator DelayedKnocks(Vector3 at)
        {
            yield return new WaitForSecondsRealtime(0.42f);
            if (this != null && isActiveAndEnabled) HauntSounds.Play("knock", 0.95f, at);
            yield return new WaitForSecondsRealtime(0.42f);
            if (this != null && isActiveAndEnabled) HauntSounds.Play("knock", 1.0f, at);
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
            behindFriendBody.Pose(eye, floor, 0.2f);
            behindFriendUntil = Time.unscaledTime + 7.5f;
            HauntSounds.Play("whisper", 0.55f, floor + Vector3.up * 1.5f);
        }

        private void StepBagVulnerability(float dt, Vector3 eye, Vector3 forward)
        {
            bool sideways = RecHudOverlay.Turned != 0;
            if (sideways)
            {
                bagSidewaysFor += dt;
                if (bagSidewaysFor > 1.4f && !bagAmbushReady)
                {
                    bagAmbushReady = true;
                    // Approaching bare footsteps stop right in front of you while you're fumbling in your bag!
                    HauntSounds.Play("step-heavy", 0.75f, eye + forward * 1.4f);
                }
            }
            else if (bagWasSideways && bagAmbushReady)
            {
                bagAmbushReady = false;
                bagSidewaysFor = 0f;
                scars?.PlaceScarOnWallBehind(room, eye, -forward, RoomScarKind.WetHandprints);
                peripheral?.TriggerPeripheral(eye, forward);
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
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            if (cam == null || mixer != null && mixer.KidMode) return;
            RoomScarKind kind = (RoomScarKind)rng.Next(3);
            scars?.PlaceScarOnWallBehind(room, cam.transform.position, cam.transform.forward, kind);
        }

        private void OnBlackoutPeak()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            if (cam == null || mixer != null && mixer.KidMode) return;
            Vector3 eye = cam.transform.position, fwd = cam.transform.forward;
            // Synchronized Blackout "Musical Chairs": silently mutate the room while pitch black!
            scars?.PlaceScarOnWallBehind(room, eye, fwd, RoomScarKind.TallyScratches);
            labels?.FlashPhantomLabel("BEHIND YOU", eye - fwd * 2f, 3.0f);
            HauntSounds.Play("creak", 0.7f, NearestDoorOrBehind(eye, fwd));
            fearVector.RecordOutcome("darkness", true, 0.9f);
        }

        private void OnPeripheralResolved(bool caught, float reactionSec)
        {
            fearVector.RecordOutcome("peripheral", caught, reactionSec);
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

        public void StopAllHorror()
        {
            fsm.Reset();
            ear.Stop();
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
