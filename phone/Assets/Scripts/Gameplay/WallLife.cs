using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum WallScene { None, Through, Glass, Eyes, Knock, Press, Corner, Curtain }

    /// <summary>
    /// The real things in the room come alive: a face rises behind the window or in the mirror, eyes open in the vent and on the shelf,
    /// something knocks on the door, stands in the corner, or leans through a bare wall. Always at the place where the thing really is.
    /// Phone-only decoration like <see cref="RoomScares"/>: it never talks to the host and never changes a rule.
    /// </summary>
    public sealed class WallLife : MonoBehaviour
    {
        public const float FirstSeconds = 10f, GapSeconds = 12f, GapSpreadSeconds = 12f, MaxMeters = 5f, MinMeters = 0.9f, ViewDegrees = 32f;
        public const float SwellSeconds = 3f, GlassSeconds = 8f, ThroughSeconds = 9f;

        private readonly System.Random random = new System.Random();
        private readonly List<(WallScene scene, RoomFeature on, Vector3 at, Vector3 inward)> choices = new List<(WallScene, RoomFeature, Vector3, Vector3)>();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private AmbientLaneMixer mixer;
        private RoomHauntEffects room;
        private RoomScares scares;
        private Camera cam;

        private GameObject figure;
        private MonsterBody body;
        private WallScene last;
        private Vector3 at, inward;
        private Vector2 opening;
        private float clock, next = FirstSeconds, age, looked, leave, knock;
        private bool noticed;

        public WallScene Active { get; private set; }
        public GameObject Figure => figure;

        public void Bind(MinotaurClient c, RoomLocationTracker t, AmbientLaneMixer m, RoomHauntEffects effects, RoomScares others)
        {
            client = c;
            tracker = t;
            mixer = m;
            room = effects;
            scares = others;
        }

        /// <summary>The house wakes up slowly: 1 walls breathe, 2 things press from behind, 3 they come through.</summary>
        public static int Stage(string phase) => phase == "R3" ? 3 : phase == "R2" ? 2 : phase == "R1" ? 1 : 0;

        internal bool DirectorReserved;
        internal void YieldToEcho()
        {
            if (Active == WallScene.None || leave >= 0) return;
            if (Active == WallScene.Glass) leave = age;
            else if (Active == WallScene.Through && age >= SwellSeconds) leave = age-SwellSeconds;
            else End();
        }
        private void Update()
        {
            Camera tracked = tracker != null ? tracker.TrackedCamera : null;
            if (tracked != cam) { Stop(); cam = tracked; }
            MinotaurView view = client != null ? client.View : null;
            if (cam == null || room == null || mixer != null && mixer.KidMode || !RoomHauntLogic.Allowed(view, client != null && client.ActionsPaused))
            {
                Stop();
                return;
            }
            bool free = !RoomScareLogic.Busy(view) && (scares == null || scares.Active == RoomScare.None);
            Advance(Mathf.Min(Time.deltaTime, 0.1f), cam.transform.position, cam.transform.forward, Stage(view.phase), free);
        }

        private void OnDisable() { Stop(); }
        private void OnDestroy() { RoomHauntEffects.Release(figure); }

        /// <summary>One frame of play. Public so tests and the editor check can drive it without a phone.</summary>
        public void Advance(float dt, Vector3 eye, Vector3 forward, int stage, bool free = true)
        {
            clock += dt;
            if (Active == WallScene.None)
            {
                if (clock < next || !free || DirectorReserved) return;
                next = clock + 1.5f;   // nothing in view: look again soon
                if (!Pick(eye, forward, stage)) return;
                var choice = choices[random.Next(choices.Count)];
                Begin(choice.scene, choice.on, choice.at, choice.inward, eye);
                return;
            }
            age += dt;
            switch (Active)
            {
                case WallScene.Through: AdvanceThrough(dt, eye, forward); break;
                case WallScene.Glass: AdvanceGlass(dt, eye, forward); break;
                case WallScene.Knock:
                    if (age >= knock && knock < 1.6f) { knock += 0.55f; HauntSounds.Play("knock", 0.9f, at); }
                    if (age > RoomHauntLogic.SurfaceSeconds) End();
                    break;
                default:
                    if (age > RoomHauntLogic.SurfaceSeconds) End();
                    break;
            }
        }

        /// <summary>Everything the player could see happen from here, without what happened last.</summary>
        private bool Pick(Vector3 eye, Vector3 forward, int stage)
        {
            choices.Clear();
            RoomScan scan = room.Memory.Scan;
            foreach (RoomFeature f in scan.features)
            {
                WallScene scene = SceneOf(f.kind);
                if (scene != WallScene.None && scene != last && InView(eye, forward, f.centre) && Vector3.Dot(eye - f.centre, f.inward) > 0.3f)
                    choices.Add((scene, f, f.centre, f.inward));
            }
            if (last != WallScene.Corner && stage >= 2 && !room.SpiritShowing)
                foreach (Vector3 corner in scan.corners)
                {
                    Vector3 up = new Vector3(corner.x, scan.floorY + 1.2f, corner.z);
                    if (InView(eye, forward, up)) choices.Add((WallScene.Corner, null, up, Vector3.zero));
                }
            if (stage >= 3 && last != WallScene.Through && TryBareWall(scan, eye, forward, out Vector3 bare, out Vector3 n))
                choices.Add((WallScene.Through, null, bare, n));
            return choices.Count > 0;
        }

        public static WallScene SceneOf(FeatureKind kind)
        {
            switch (kind)
            {
                case FeatureKind.Window: case FeatureKind.Mirror: return WallScene.Glass;
                case FeatureKind.Vent: case FeatureKind.Shelf: case FeatureKind.Cabinet: return WallScene.Eyes;
                case FeatureKind.Door: return WallScene.Knock;
                case FeatureKind.Picture: case FeatureKind.Tv: return WallScene.Press;
                case FeatureKind.Curtain: return WallScene.Curtain;
                default: return WallScene.None;   // an open doorway belongs to RoomScares
            }
        }

        private static bool InView(Vector3 eye, Vector3 forward, Vector3 place)
        {
            float range = Vector3.Distance(eye, place);
            return range > MinMeters && range < MaxMeters && Vector3.Angle(forward, place - eye) < ViewDegrees;
        }

        /// <summary>The bare piece of wall the phone points at, a metre wide at least.</summary>
        public static bool TryBareWall(RoomScan scan, Vector3 eye, Vector3 forward, out Vector3 place, out Vector3 n)
        {
            place = n = default;
            float best = MaxMeters;
            foreach (WallPanel wall in scan.walls)
            {
                if (wall.fresh || wall.inward == Vector3.zero) continue;
                float facing = Vector3.Dot(forward, wall.inward);
                if (facing > -0.35f) continue;
                float range = Vector3.Dot(wall.a - eye, wall.inward) / facing;
                if (range < 1.2f || range >= best) continue;
                Vector3 hit = eye + forward * range, run = wall.b - wall.a;
                run.y = 0f;
                float length = run.magnitude, part = Vector3.Dot(hit - wall.a, run / length);
                if (part < -0.3f || part > length + 0.3f) continue;   // looking past this wall
                best = range;   // the nearest wall in the way decides, also when there is no room on it
                n = default;
                if (length < 1f) continue;
                part = Mathf.Clamp(part, 0.45f, length - 0.45f);
                hit = wall.a + run / length * part;
                hit.y = (scan.hasFloor ? scan.floorY : eye.y - 1.4f) + 1.5f;
                if (!RoomMemory.Bare(scan, hit, wall.inward, new Vector2(0.4f, 0.5f))) continue;
                place = hit;
                n = wall.inward;
            }
            return n != default;
        }

        public bool Begin(WallScene scene, RoomFeature on, Vector3 place, Vector3 n, Vector3 eye)
        {
            at = place;
            inward = n;
            age = looked = knock = 0f;
            leave = -1f;
            noticed = false;
            bool shown;
            switch (scene)
            {
                case WallScene.Through:
                    shown = room.ShowSurface(RoomSurfaceEffect.Press, at, n, 0.95f, eye) && Appear("s-hidden");
                    if (shown) { body.Embed(at, n); figure.SetActive(false); HauntSounds.Play("scrape", 0.6f, at); }
                    break;
                case WallScene.Glass:
                    opening = new Vector2(on.width * 0.5f - 0.03f, on.height * 0.5f - 0.03f);
                    shown = Appear(random.Next(2) == 0 ? "s-peeker" : "s-hidden");
                    if (shown) { body.Embed(at, n, opening); StandBehindGlass(0f); HauntSounds.Play("glass-tick", 0.8f, at); }
                    break;
                case WallScene.Eyes:
                    shown = room.ShowSurface(RoomSurfaceEffect.Eyes, at, n, on.width, eye, Mathf.Min(on.height, on.width * 0.9f));
                    if (shown) HauntSounds.Play(on.kind == FeatureKind.Vent ? "mon-click" : "scrape", 0.6f, at);
                    break;
                case WallScene.Knock:
                    shown = room.ShowSurface(RoomSurfaceEffect.Shadow, at, n, Mathf.Min(on.width, on.height), eye);
                    break;
                case WallScene.Press:
                    shown = room.ShowSurface(RoomSurfaceEffect.Press, at, n, 0.95f, eye);
                    if (shown) HauntSounds.Play("creak", 0.6f, at);
                    break;
                case WallScene.Curtain:
                    shown = room.ShowSurface(RoomSurfaceEffect.Breathe, at, n, on.width, eye, on.height);
                    break;
                default:
                    Vector3 away = Vector3.ProjectOnPlane(eye - at, Vector3.up).normalized;
                    shown = room.ShowSpirit(new Vector3(at.x, at.y - 1.2f, at.z) + away * 0.4f, 2f);
                    if (shown) room.Whisper(at, 0.5f);
                    break;
            }
            if (!shown) { Hide(); return false; }
            Active = last = scene;
            return true;
        }

        private bool Appear(string key)
        {
            if (figure == null) figure = new GameObject("Haunt wall figure");
            figure.transform.position = Vector3.zero;
            figure.SetActive(true);
            body = MonsterBody.Ensure(figure, key);
            return body != null;
        }

        /// <summary>First the wall swells, then somebody leans out of it to the hips, waits, and is pulled back in.</summary>
        private void AdvanceThrough(float dt, Vector3 eye, Vector3 forward)
        {
            float t = age - SwellSeconds;
            if (t < 0f) return;
            if (!figure.activeSelf)
            {
                figure.SetActive(true);
                room.ShowSurface(RoomSurfaceEffect.Ripple, at - Vector3.up * 0.5f, inward, 2f, eye);
                HauntSounds.Play("reveal", 0.8f, at);
            }
            float outside = Mathf.Lerp(-1.05f, -0.36f, Mathf.SmoothStep(0f, 1f, t / 2.2f));   // of the feet: the head comes first, the legs never do
            bool near = Vector3.ProjectOnPlane(eye - at, Vector3.up).magnitude < 1.3f;
            if (!noticed && t > 1.8f && (near || Vector3.Angle(forward, at - eye) < 14f && t > 2.6f)) Startle();
            if (noticed) outside += 0.16f * Mathf.Sin(Mathf.Clamp01((t - looked) / 0.35f) * Mathf.PI);   // one lunge
            if (leave < 0f && (noticed ? t - looked > 1.6f : t > ThroughSeconds)) leave = t;
            if (leave >= 0f) outside = Mathf.Lerp(outside, -1.1f, Mathf.SmoothStep(0f, 1f, (t - leave) / 0.7f));
            if (leave >= 0f && t - leave > 0.7f) { End(); return; }
            Vector3 feet = new Vector3(at.x, at.y - 1.5f, at.z) + inward * outside;
            body.Pose(feet + inward, feet, age, 24f);
        }

        private void AdvanceGlass(float dt, Vector3 eye, Vector3 forward)
        {
            float up = Mathf.SmoothStep(0f, 1f, age / 3f);
            if (!noticed && age > 2f && Vector3.Angle(forward, at - eye) < 12f && (knock += dt) > 1.1f) Startle();
            if (leave < 0f && (noticed && age - looked > 0.45f || age > GlassSeconds)) leave = age;
            if (leave >= 0f) up = Mathf.Lerp(up, 0f, (age - leave) / 0.35f);
            if (leave >= 0f && up <= 0f) { End(); return; }
            StandBehindGlass(up);
        }

        /// <summary>Its face at the middle of the glass, half a metre behind it; the frame hides the rest.</summary>
        private void StandBehindGlass(float up)
        {
            Vector3 feet = at - inward * (noticed ? 0.28f : 0.5f);
            feet.y = at.y - body.Height * 0.86f - (1f - up) * (opening.y * 2f + 0.3f);
            body.Pose(feet + inward, feet, age);
        }

        private void Startle()
        {
            noticed = true;
            if (body)
            {
                body.TriggerHeadSnap();
                body.Reach();
            }
            looked = Active == WallScene.Through ? age - SwellSeconds : age;
            BodycamDarknessSettings.PulseChroma(0.5f, 0.8f);
            if (mixer != null) { mixer.Scare(0.6f, 0.7f); mixer.HapticPulse(); }
            HauntSounds.Play("sting", 0.7f, at);
        }

        private void Hide()
        {
            if (figure != null) figure.SetActive(false);
        }

        private void End()
        {
            Active = WallScene.None;
            Hide();
            next = clock + (GapSeconds + GapSpreadSeconds * (float)random.NextDouble()) * RoomScares.Pace;
        }

        public void Stop() { if (Active != WallScene.None) End(); }
    }
}
