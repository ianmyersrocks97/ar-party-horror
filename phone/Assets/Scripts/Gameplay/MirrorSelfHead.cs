using System;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Pure-C# mirror reflection math (EditMode testable): mirrors look direction across a real mirror's inward normal
    /// and computes uncanny horror lag/corruption from Sanity & round stage.
    /// </summary>
    public static class MirrorHeadLogic
    {
        public const float MaxMeters = 2.6f, MinMeters = .75f, MaxAngleDegrees = 24f;

        public static bool Usable(RoomFeature f) => f != null && f.Sure && !f.partial &&
            f.kind == FeatureKind.Mirror && f.width >= .36f && f.height >= .44f;

        /// <summary>Reflects the player's viewing direction across the mirror plane so the mirror head looks back out of the glass.</summary>
        public static Vector3 ReflectedLook(Vector3 cameraForward, Vector3 mirrorInward, Vector3 mirrorCentre, Vector3 eye)
        {
            Vector3 n = mirrorInward.sqrMagnitude > 0.001f ? mirrorInward.normalized : Vector3.forward;
            // Base look points from the mirror back toward the player, modulated by where the player tilts/turns their face.
            Vector3 toEye = (eye - mirrorCentre).normalized;
            Vector3 reflected = Vector3.Reflect(cameraForward.normalized, n);
            Vector3 blended = Vector3.Slerp(toEye, reflected, 0.55f);
            if (Vector3.Dot(blended, n) < 0.25f) blended = (blended + n * 0.6f).normalized;
            return blended;
        }

        /// <summary>Maps Sanity (0..100) and round stage (1..3) to reflection lag speed and horror face distortion.</summary>
        public static void HorrorOf(int sanity, int stage, bool kid, out float turnSpeed, out float eyeDarken, out float desat, out float warp)
        {
            if (kid)
            {
                turnSpeed = 7f; eyeDarken = 0f; desat = 0f; warp = 0f;
                return;
            }
            float dread = Mathf.Clamp01((85f - sanity) / 55f);
            float stageBoost = Mathf.Clamp01((stage - 1) * 0.35f);
            float k = Mathf.Clamp01(dread * 0.7f + stageBoost * 0.45f);
            turnSpeed = Mathf.Lerp(6.5f, 1.35f, k); // lower Sanity -> eerie delayed stare that lags behind your movement
            eyeDarken = Mathf.Clamp01(k * 0.9f);
            desat = Mathf.Clamp01(0.15f + k * 0.65f);
            warp = Mathf.Clamp01((k - 0.3f) * 1.1f);
        }

        /// <summary>Delayed uncanny mirror ring-buffer lag in seconds (0 in KidMode, 0.30..0.80s in adult play).</summary>
        public static float DelaySecondsOf(int sanity, int stage, bool kid)
        {
            if (kid) return 0f;
            float dread = Mathf.Clamp01((90f - sanity) / 65f);
            float stageBoost = Mathf.Clamp01((stage - 1) * 0.25f);
            return Mathf.Lerp(0.30f, 0.80f, Mathf.Clamp01(dread * 0.75f + stageBoost * 0.35f));
        }
    }

    /// <summary>Fixed-capacity, zero-allocation circular ring buffer delaying mirror head look vectors by 300-800ms.</summary>
    public sealed class MirrorPoseDelay
    {
        public const int Capacity = 48;
        public const float MinRecordIntervalSec = 0.025f;
        private readonly float[] times = new float[Capacity];
        private readonly Vector3[] looks = new Vector3[Capacity];
        private int head;
        private int count;
        private float lastRecordTime = float.NegativeInfinity;

        public int Count => count;

        public void Clear()
        {
            head = 0;
            count = 0;
            lastRecordTime = float.NegativeInfinity;
        }

        public void Record(float now, Vector3 look)
        {
            if (look.sqrMagnitude < 0.0001f) return;
            if (count > 0 && now - lastRecordTime < MinRecordIntervalSec) return;
            lastRecordTime = now;
            times[head] = now;
            looks[head] = look.normalized;
            head = (head + 1) % Capacity;
            if (count < Capacity) count++;
        }

        public Vector3 Sample(float now, float delaySec, Vector3 fallback)
        {
            if (count == 0 || delaySec <= 0.001f) return fallback;
            float target = now - delaySec;
            int oldest = (head - count + Capacity) % Capacity;
            Vector3 chosen = looks[oldest];
            for (int i = 0; i < count; i++)
            {
                int idx = (oldest + i) % Capacity;
                if (times[idx] <= target) chosen = looks[idx];
                else break;
            }
            return chosen;
        }
    }

    /// <summary>Smooth attack/release envelope converting RAM-only microphone or monster loudness into lip-sync openness (0..1).</summary>
    public sealed class AmplitudeLipSync
    {
        private float current;
        public float Value => current;

        public void Reset() => current = 0f;

        public float Step(float dt, float rawLevel, float floor = 0.015f, float gain = 6f)
        {
            float target = Mathf.Clamp01((Mathf.Max(0f, rawLevel) - floor) * gain);
            float rate = target > current ? 18f : 7f;
            current = Mathf.Lerp(current, target, 1f - Mathf.Exp(-rate * Mathf.Clamp(dt, 0.001f, 0.1f)));
            return current;
        }
    }

    /// <summary>
    /// During a round a sustained look into a confirmed mirror can reveal the player's selfie behind the glass.
    /// At low Sanity or during scares, its gaze lags behind, its eyes darken, and a pale horror silhouette rises behind it.
    /// </summary>
    public sealed class MirrorSelfHead : MonoBehaviour
    {
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomHauntEffects room;
        private AmbientLaneMixer mixer;
        private PlayerCard card;

        private BobbleHead head;
        private GameObject lurker;
        private MonsterBody lurkerBody;
        private Texture2D localSelfie;
        private MinotaurView cachedView;
        private BagState cachedBag;
        private float nextSelfieCheck, dwellSeconds, lurkerRise;
        private bool showing;
        private RoomFeature watching;
        private readonly MirrorPoseDelay poseDelay = new MirrorPoseDelay();
        private readonly AmplitudeLipSync lipSync = new AmplitudeLipSync();

        public bool Showing => showing;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomHauntEffects effects, AmbientLaneMixer m, PlayerCard playerCard)
        {
            client = c;
            tracker = t;
            room = effects;
            mixer = m;
            card = playerCard;
        }

        public void ReloadSelfie()
        {
            Things.Kill(localSelfie);
            localSelfie = BadgeSelfie.Load();
            if (head != null) head.SetFaceTexture(localSelfie);
        }

        private void OnDisable() { Hide(); }

        private void OnDestroy()
        {
            Things.Kill(localSelfie);
            if (head != null) RoomHauntEffects.Release(head.gameObject);
            if (lurker != null) RoomHauntEffects.Release(lurker);
        }

        private void Update()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            MinotaurView view = client != null ? client.View : null;
            bool paused = client != null && (client.Stopped || client.HostPaused || client.ActionsPaused);
            bool kid = (mixer != null && mixer.KidMode) || Bodycam.BodycamDarknessSettings.KidMode;
            if (cam == null || room == null || card == null || !RoomHauntLogic.Allowed(view, paused) || kid)
            {
                Hide();
                return;
            }
            if (Time.unscaledTime >= nextSelfieCheck)
            {
                nextSelfieCheck = Time.unscaledTime + 4f;
                if (localSelfie == null) localSelfie = BadgeSelfie.Load();
            }

            Vector3 eye = cam.transform.position, forward = cam.transform.forward;
            RoomFeature mirror = localSelfie ? FindMirror(eye, forward) : null;
            if (mirror == null)
            {
                Hide();
                return;
            }

            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            if (watching != mirror) { Hide(); watching = mirror; }
            dwellSeconds += dt;
            if (dwellSeconds < .8f) return;
            EnsureHead();
            head.Configure(card.Look, localSelfie, BobbleHead.MirrorScale, mirroredForSelf: true);
            if (!head.gameObject.activeSelf) head.gameObject.SetActive(true);
            showing = true;

            Vector2 opening = new Vector2(Mathf.Max(0.18f, mirror.width * 0.5f - 0.02f), Mathf.Max(0.22f, mirror.height * 0.5f - 0.02f));
            head.EmbedInOpening(mirror.centre, mirror.inward, opening);

            if (!ReferenceEquals(view, cachedView)) { cachedView = view; cachedBag = view != null ? BagState.Read(view.raw) : null; }
            int sanity = cachedBag != null ? cachedBag.sanity : 100;
            int stage = WallLife.Stage(view?.phase);
            MirrorHeadLogic.HorrorOf(sanity, stage, kid, out float turnSpeed, out float eyeDarken, out float desat, out float warp);

            // Embedded ~38cm behind the mirror glass at eye height clamped inside the mirror frame.
            float y = Mathf.Clamp(eye.y, mirror.centre.y - opening.y * 0.55f, mirror.centre.y + opening.y * 0.55f);
            Vector3 anchor = new Vector3(mirror.centre.x, y, mirror.centre.z) - mirror.inward * 0.38f;
            Vector3 liveLook = MirrorHeadLogic.ReflectedLook(forward, mirror.inward, mirror.centre, eye);
            float now = Time.unscaledTime;
            poseDelay.Record(now, liveLook);
            float delaySec = MirrorHeadLogic.DelaySecondsOf(sanity, stage, kid);
            Vector3 look = poseDelay.Sample(now, delaySec, liveLook);
            float localVoice = (!kid && RoomScareLogic.MayListen(view)) ? CamazotzMicrophone.LocalVoiceLevel : 0f;
            float mouthOpen = lipSync.Step(dt, localVoice);
            head.ApplyFaceSlots(new FaceSlotProfile
            {
                faceTex = localSelfie,
                eyeDarken = eyeDarken,
                desat = desat,
                warp = warp,
                mouthOpen = mouthOpen,
                hollowFace = false, // Disabled until a dedicated 180-deg inverted mask without hair/hats is authored and tested in Unity Editor.
                scaleMultiplier = BobbleHead.MirrorScale
            }, kid);
            head.Pose(anchor, look, dt, turnSpeed);

            // Nightmare beat: after staring for > 2.2s in a round with low Sanity or stage >= 2, a second figure rises behind your shoulder.
            bool allowLurker = !kid && RoomHauntLogic.Allowed(view, false) && dwellSeconds > 2.2f && (sanity < 65 || stage >= 2);
            if (allowLurker)
            {
                lurkerRise = Mathf.MoveTowards(lurkerRise, 1f, dt / 2.4f);
                ShowLurker(mirror, opening, anchor, lurkerRise);
            }
            else if (lurker != null && lurker.activeSelf)
            {
                lurkerRise = 0f;
                lurker.SetActive(false);
            }
        }

        private RoomFeature FindMirror(Vector3 eye, Vector3 forward)
        {
            RoomFeature best = null;
            float bestScore = float.MaxValue;
            foreach (RoomFeature f in room.Memory.Scan.features)
            {
                if (!MirrorHeadLogic.Usable(f)) continue;
                float dist = Vector3.Distance(eye, f.centre);
                if (dist < MirrorHeadLogic.MinMeters || dist > MirrorHeadLogic.MaxMeters) continue;
                if (Vector3.Dot(eye - f.centre, f.inward) < 0.25f) continue;
                float angle = Vector3.Angle(forward, f.centre - eye);
                if (angle > MirrorHeadLogic.MaxAngleDegrees) continue;
                if (!RoomVisibility.Clear(tracker.Zones, room.Memory.Scan, eye, f.centre + f.inward * .05f)) continue;
                if (dist < bestScore) { bestScore = dist; best = f; }
            }
            return best;
        }

        private void ShowLurker(RoomFeature mirror, Vector2 opening, Vector3 headPos, float rise)
        {
            if (lurker == null)
            {
                lurker = new GameObject("Mirror lurker");
                lurkerBody = MonsterBody.Ensure(lurker, RoomScares.PeekerKey);
            }
            if (lurkerBody == null) return;
            if (!lurker.activeSelf)
            {
                lurker.SetActive(true);
                lurkerBody.Embed(mirror.centre, mirror.inward, opening);
                HauntSounds.Play("glass-tick", 0.6f, mirror.centre);
            }
            Vector3 feet = headPos - mirror.inward * 0.42f + mirror.Right * 0.28f;
            feet.y = headPos.y - lurkerBody.Height * 0.85f - (1f - Mathf.SmoothStep(0f, 1f, rise)) * 0.7f;
            lurkerBody.Pose(feet + mirror.inward, feet, dwellSeconds);
        }

        private void EnsureHead()
        {
            if (head != null) return;
            head = new GameObject("MirrorSelfHead").AddComponent<BobbleHead>();
            head.transform.SetParent(transform, false);
        }

        private void Hide()
        {
            showing = false;
            watching = null;
            dwellSeconds = 0f;
            lurkerRise = 0f;
            poseDelay.Clear();
            lipSync.Reset();
            if (head != null && head.gameObject.activeSelf) head.gameObject.SetActive(false);
            if (lurker != null && lurker.activeSelf) lurker.SetActive(false);
        }
    }
}
