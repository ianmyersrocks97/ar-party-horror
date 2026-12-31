using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Rendering;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    public enum RoomScare { None, Lens, Statue, Doorway }

    public static class RoomScareLogic
    {
        public const float FirstSeconds = 25f, GapSeconds = 30f, GapSpreadSeconds = 25f;
        /// <summary>Largest lens radius as a share of the screen's short side, and its brass rim in radii.</summary>
        public const float LensRadius = 0.34f, LensRim = 1.13f;
        public const float LensSeconds = 18f, LensAimDegrees = 10f, LungeSeconds = 0.9f, PhotoSeconds = 5f;
        public const float StatueStep = 0.6f, StatueClosest = 1.5f, StatueSeconds = 45f;
        public const float PeekSeconds = 12f;

        /// <summary>Down, turned to stone or in the middle of a hold: nothing new may get in the way.</summary>
        public static bool Busy(MinotaurView view) =>
            view != null && (view.downed || view.stone || !string.IsNullOrEmpty(view.channelId));

        /// <summary>These haunts have a real enemy that is stone or is ruled by who looks at it. A decoration would be read as that enemy.</summary>
        public static bool StatueFits(MinotaurView view) =>
            view == null || !(view.IsScarecrowHaunt || view.IsGuardianHaunt || view.IsGolemHaunt);

        /// <summary>The lens with its rim fills the free band of the screen and never leaves it. Centre as a share of the screen, bottom up.</summary>
        public static void FitLens(float width, float height, float bottom, out Vector2 centre, out float radius)
        {
            centre = new Vector2(0.5f, (bottom + HauntArHudBands.LensTop) * 0.5f);
            radius = Mathf.Min(LensRadius, (HauntArHudBands.LensTop - bottom) * 0.5f * height / Mathf.Min(width, height) / LensRim);
        }

        /// <summary>Where a point of the screen lies on the plane <paramref name="ahead"/> metres before the camera, in the camera's space.</summary>
        public static Vector3 OnGlass(Matrix4x4 p, Vector2 at, float ahead) =>
            new Vector3(ahead * (at.x * 2f - 1f + p.m02) / p.m00, ahead * (at.y * 2f - 1f + p.m12) / p.m11, ahead);

        /// <summary>Camazotz owns the microphone in his own haunt.</summary>
        public static bool MayListen(MinotaurView view) => view != null && !view.IsCamazotzHaunt;

        /// <summary>Any part of a standing figure that could be on the screen.</summary>
        public static bool Seen(Vector3 eye, Vector3 forward, Vector3 feet, float height)
        {
            for (int i = 0; i <= 2; i++)
                if (Vector3.Angle(forward, feet + Vector3.up * (height * 0.5f * i) - eye) < RoomHauntLogic.OutOfSightDegrees) return true;
            return false;
        }

        public static bool Aimed(Vector3 eye, Vector3 forward, Vector3 feet, float height, float degrees) =>
            Vector3.Angle(forward, feet + Vector3.up * (height * 0.7f) - eye) < degrees;

        /// <summary>One statue step over the floor, never closer than <see cref="StatueClosest"/>.</summary>
        public static Vector3 StepTowards(Vector3 feet, Vector3 eye, float step)
        {
            Vector3 way = eye - feet;
            way.y = 0f;
            float distance = way.magnitude;
            return distance <= StatueClosest ? feet : feet + way / distance * Mathf.Min(step, distance - StatueClosest);
        }
    }

    /// <summary>
    /// How still the phone is held, from the tracked direction (ARCore already fuses the gyro into it). Charge fills while the phone
    /// rests on the target; a jerk once it has begun to fill is what wakes the thing up.
    /// </summary>
    public sealed class SteadyHand
    {
        // Tune on a real phone: hand tremor is a few degrees a second, a careful sweep 30 to 60.
        public const float SteadyDegrees = 20f, ShakeDegrees = 100f, FullSeconds = 1.6f, WokenSeconds = 0.3f;
        private Vector3 last;
        private bool any;

        public float Charge { get; private set; }
        public float Speed { get; private set; }
        public bool Full => Charge >= FullSeconds;
        public bool Shaken => Charge > WokenSeconds && Speed > ShakeDegrees;

        public void Clear() { any = false; Charge = Speed = 0f; }

        public void Step(float dt, Vector3 forward, bool onTarget)
        {
            if (dt <= 0f) return;
            float raw = any ? Vector3.Angle(last, forward) / dt : 0f;
            any = true;
            last = forward;
            Speed = Mathf.Lerp(Speed, raw, 1f - Mathf.Exp(-dt / 0.15f));
            if (!onTarget) Charge = Mathf.Max(0f, Charge - dt * 0.5f);
            else if (Speed <= SteadyDegrees) Charge += dt;
        }
    }

    /// <summary>A detected wall seen from above: its two ends, and how much of its height is known.</summary>
    public struct WallPanel
    {
        public Vector3 a, b;
        public float bottom, top;
        /// <summary>Towards the side it was first seen from; zero when nobody knows.</summary>
        public Vector3 inward;
        /// <summary>Seen for less than a second: good enough to keep things out of it, not to call it a corner.</summary>
        public bool fresh;
    }

    public struct Doorway
    {
        public Vector3 centre, along, into;
        public float width;
    }

    /// <summary>An opening is a person-wide gap between two detected walls that stand in one line.</summary>
    public static class DoorwayFinder
    {
        public const float MinWidth = 0.6f, MaxWidth = 1.8f, MaxMeters = 5f, MinMeters = 1.2f;

        public static bool TryFind(List<WallPanel> walls, Vector3 eye, Vector3 forward, out Doorway found)
        {
            var all = new List<Doorway>();
            All(walls, all);
            return TryPick(all, eye, forward, out found);
        }

        /// <summary>The doorway nearest to where the phone points, from where the player can look through it.</summary>
        public static bool TryPick(List<Doorway> doors, Vector3 eye, Vector3 forward, out Doorway found)
        {
            found = default;
            float best = float.MaxValue;
            foreach (Doorway one in doors)
            {
                Doorway door = one;
                Vector3 to = Flat(door.centre) - Flat(eye);
                float distance = to.magnitude;
                if (distance < MinMeters || distance > MaxMeters) continue;
                if (Vector3.Dot(door.into, to) < 0f) door.into = -door.into;
                // Seen almost edge-on there is nothing to look through.
                if (Vector3.Dot(door.into, to / distance) < 0.35f) continue;
                float angle = Vector3.Angle(Flat(forward), to);
                if (angle >= best) continue;
                best = angle;
                found = door;
            }
            return best < float.MaxValue;
        }

        /// <summary>Every opening the walls show, wherever the player is.</summary>
        public static void All(List<WallPanel> walls, List<Doorway> into)
        {
            for (int i = 0; i < walls.Count; i++)
                for (int j = i + 1; j < walls.Count; j++)
                {
                    WallPanel one = walls[i], two = walls[j];
                    if (Mathf.Min(one.top, two.top) - Mathf.Max(one.bottom, two.bottom) < 0.3f) continue;
                    if (one.inward != Vector3.zero && two.inward != Vector3.zero && Vector3.Dot(one.inward, two.inward) < 0.7f) continue;   // of two rooms
                    for (int k = 0; k < 4; k++)
                    {
                        Vector3 near = Flat(k < 2 ? one.a : one.b), far = Flat(k < 2 ? one.b : one.a);
                        Vector3 near2 = Flat(k % 2 == 0 ? two.a : two.b), far2 = Flat(k % 2 == 0 ? two.b : two.a);
                        Vector3 gap = near2 - near;
                        float width = gap.magnitude;
                        if (width < MinWidth || width > MaxWidth) continue;
                        // Both walls must run on in the gap's own direction, away from each other.
                        Vector3 along = gap / width;
                        if (Vector3.Dot((near - far).normalized, along) < 0.966f || Vector3.Dot((far2 - near2).normalized, along) < 0.966f) continue;
                        Vector3 centre = (near + near2) * 0.5f;
                        if (Closed(walls, centre)) continue;
                        into.Add(new Doorway { centre = centre, along = along, into = Vector3.Cross(Vector3.up, along), width = width });
                    }
                }
        }

        /// <summary>A third piece of wall runs across the gap.</summary>
        private static bool Closed(List<WallPanel> walls, Vector3 centre)
        {
            foreach (WallPanel wall in walls)
            {
                Vector3 a = Flat(wall.a), run = Flat(wall.b) - a;
                float part = Vector3.Dot(centre - a, run) / Mathf.Max(run.sqrMagnitude, 0.0001f);
                if (part > 0f && part < 1f && (a + run * part - centre).sqrMagnitude < 0.0225f) return true;
            }
            return false;
        }

        private static Vector3 Flat(Vector3 v) => new Vector3(v.x, 0f, v.z);
    }

    /// <summary>
    /// Three scares in turn, for every haunt. A lens opens and shows something the bare eye cannot see: hold still to photograph it,
    /// jerk and it comes for you. A statue moves only while nobody looks at it. Something leans out of a real doorway and pulls back
    /// when it is noticed. With the microphone allowed, all three react to talking.
    /// Phone-only decoration like <see cref="RoomHauntEffects"/>: it never talks to the host and never changes a rule. Photos and sound
    /// stay in memory and are never saved or sent.
    /// </summary>
    public sealed class RoomScares : MonoBehaviour
    {
        public const string LensShader = "Hidden/Haunt/Lens";
        public const string HiddenKey = "s-hidden", StatueKey = "s-statue", PeekerKey = "s-peeker";
        internal const string AskedPref = "haunt.ear.asked";
        private static readonly int LensId = Shader.PropertyToID("_HauntLens"), LensAtId = Shader.PropertyToID("_HauntLensAt"), ChargeId = Shader.PropertyToID("_Charge"),
            OpenId = Shader.PropertyToID("_Open"), AgeId = Shader.PropertyToID("_Age");

        private readonly System.Random random = new System.Random();
        private readonly SteadyHand hand = new SteadyHand();
        private readonly List<Doorway> doors = new List<Doorway>();
        private readonly RoomEar ear = new RoomEar(MicPriority.Scare);
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private AmbientLaneMixer mixer;
        private RoomHauntEffects room;
        private Camera cam;

        private GameObject figure, lens, jambs;
        private MonsterBody body;
        private Material lensMaterial;
        private Vector3 feet;
        private Doorway door;
        private RoomScare last;
        private float clock, next = RoomScareLogic.FirstSeconds, age, lunge, unseen, closeSeen, hurry, peek, side, heardFor, photoAge;
        private bool leaving, minotaur = true, glassTaken;
        private float lensBottom = HauntArHudBands.LensBottom, nextGlassLook;
        private Vector2 lensAt = new Vector2(0.5f, 0.5f);
        private float lensRadius = RoomScareLogic.LensRadius;
        private readonly List<RaycastResult> hits = new List<RaycastResult>();

        private Canvas canvas;
        private Text caption;
        private RectTransform photoCard;
        private RawImage photo;
        private RenderTexture picture;
        private string resurfacedNote;

        /// <summary>Stretches the wait between scares. Set from the onboarding profile.</summary>
        public static float Pace = 1f;

        /// <summary>Resurfaces the last RAM-only polaroid later in the round with an eerie mutated caption.</summary>
        public bool ResurfaceMutatedPhoto(string eerieCaption)
        {
            if (picture == null || Active == RoomScare.Lens) return false;
            resurfacedNote = eerieCaption;
            photoAge = 0f;
            HauntSounds.Play("page", 0.45f);
            return true;
        }

        public RoomScare Active { get; private set; }
        public bool Lunging => Active == RoomScare.Lens && lunge >= 0f;
        public bool Leaving => leaving;
        public float Peek => peek;
        public Vector3 Feet => feet;
        public GameObject Figure => figure;
        public RenderTexture Picture => picture;
        public int PhotosTaken { get; private set; }

        /// <summary>A panel to read and choose from is open in the middle of the screen.</summary>
        public bool GlassInUse => glassTaken;

        /// <summary>The open lens covers part of this box (shares of the screen, bottom up): no words there.</summary>
        public bool Covers(Rect box)
        {
            if (Active != RoomScare.Lens || lunge >= 0f) return false;
            var near = new Vector2(Mathf.Clamp(lensAt.x, box.xMin, box.xMax), Mathf.Clamp(lensAt.y, box.yMin, box.yMax));
            var away = Vector2.Scale(near - lensAt, new Vector2(Screen.width, Screen.height));
            return away.magnitude < lensRadius * RoomScareLogic.LensRim * Mathf.Min(Screen.width, Screen.height);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, AmbientLaneMixer m, RoomHauntEffects effects)
        {
            client = c;
            tracker = t;
            mixer = m;
            room = effects;
        }

        public void UseCamera(Camera next)
        {
            Stop();
            cam = next;
        }

        internal bool DirectorReserved;
        private void Update()
        {
            Camera tracked = tracker != null ? tracker.TrackedCamera : null;
            if (tracked != cam) UseCamera(tracked);
            MinotaurView view = client != null ? client.View : null;
            bool kid = mixer != null && mixer.KidMode;
            AskToListen(view, kid);
            if (cam == null || kid || !RoomHauntLogic.Allowed(view, client != null && client.ActionsPaused))
            {
                glassTaken = false;
                Stop();
                return;
            }
            minotaur = !view.IsNonMinotaurHaunt;
            lensBottom = Mathf.Max(HauntArHudBands.LensBottom, BreatherShopLogic.QuickUseMinY(view));   // older haunts have their own words just under it
            if (Time.unscaledTime >= nextGlassLook) { nextGlassLook = Time.unscaledTime + 0.2f; glassTaken = GlassTaken(); }
            if (glassTaken && Active == RoomScare.Lens && lunge < 0f) End();   // a panel to read and choose from has opened there
            Heard heard = Heard.Nothing;
            if (Active != RoomScare.None && RoomScareLogic.MayListen(view) && CamazotzMicrophone.Allowed)
                heard = ear.Listen(Time.unscaledTime, room != null && Time.unscaledTime - Mathf.Max(room.WhisperedAt, HauntSounds.SpokeAt) < 2f);
            else ear.Stop();
            Advance(Mathf.Min(Time.deltaTime, 0.1f), cam.transform.position, cam.transform.forward, view, heard);
            Show();
        }

        private void OnDisable() { UseCamera(null); }

        private void OnApplicationPause(bool paused) { if (paused) ear.Stop(); }

        private void OnDestroy()
        {
            ear.Dispose();
            RoomHauntEffects.Release(figure);
            RoomHauntEffects.Release(lens);
            RoomHauntEffects.Release(jambs);
            RoomHauntEffects.Release(lensMaterial);
            RoomHauntEffects.Release(picture);
        }

        /// <summary>Asked once per install, before a round, never over the camera's own question. "No" only means the room is deaf.</summary>
        private static void AskToListen(MinotaurView view, bool kid)
        {
            if (kid || view == null || view.phase != "PREP" || !RoomScareLogic.MayListen(view) || CamazotzMicrophone.Allowed ||
                PlayerPrefs.GetInt(AskedPref, 0) != 0) return;
            PlayerPrefs.SetInt(AskedPref, 1);
            CamazotzMicrophone.Request();
        }

        /// <summary>One frame of play. Public so tests and the editor check can drive it without a phone.</summary>
        public void Advance(float dt, Vector3 eye, Vector3 forward, MinotaurView view = null, Heard heard = Heard.Nothing)
        {
            clock += dt;
            photoAge += dt;
            heardFor = heard == Heard.Nothing ? Mathf.Max(0f, heardFor - dt) : 2f;
            if (Active == RoomScare.None)
            {
                if (clock < next || DirectorReserved || RoomScareLogic.Busy(view)) return;
                next = clock + 3f;   // nothing fits right now: look again soon
                int first = random.Next(3);
                for (int i = 0; i < 3; i++)
                {
                    var pick = (RoomScare)(1 + (first + i) % 3);
                    if (pick != last && Begin(pick, eye, forward, view)) return;
                }
                return;
            }
            age += dt;
            switch (Active)
            {
                case RoomScare.Lens: AdvanceLens(dt, eye, forward, view, heard); break;
                case RoomScare.Statue: AdvanceStatue(dt, eye, forward, heard); break;
                default: AdvanceDoorway(dt, eye, forward, heard); break;
            }
        }

        public bool Begin(RoomScare scare, Vector3 eye, Vector3 forward, MinotaurView view = null)
        {
            if (scare == RoomScare.Lens)
            {
                if (glassTaken) return false;
                feet = Beside(eye, forward, 45f, 100f);
                return Appear(scare, HiddenKey, eye, forward, true, false);
            }
            if (scare == RoomScare.Statue)
            {
                feet = Beside(eye, forward, 100f, 160f);
                return RoomScareLogic.StatueFits(view) && Appear(scare, StatueKey, eye, forward, false, true);
            }
            doors.Clear();
            if (room != null) doors.AddRange(room.Memory.Scan.doors);
            if (tracker != null && tracker.TryStartDoor(out Doorway start)) doors.Add(start);   // the one the scan began in needs no finding
            return DoorwayFinder.TryPick(doors, eye, forward, out Doorway opening) && BeginDoorway(opening, eye, forward);
        }

        public bool BeginDoorway(Doorway opening, Vector3 eye, Vector3 forward)
        {
            door = opening;
            door.centre.y = FloorTowards(eye, (opening.centre - new Vector3(eye.x, opening.centre.y, eye.z)).normalized).y;
            side = random.Next(2) * 2 - 1;
            peek = 0f;
            feet = PeekFeet();
            if (!Appear(RoomScare.Doorway, PeekerKey, eye, forward, false, false)) return false;
            BuildJambs();
            return true;
        }

        private bool Appear(RoomScare scare, string key, Vector3 eye, Vector3 forward, bool veiled, bool still)
        {
            if (figure == null) figure = new GameObject("Haunt scare figure");
            figure.transform.position = Vector3.zero;
            figure.SetActive(true);
            body = MonsterBody.Ensure(figure, key);
            if (body == null) { figure.SetActive(false); return false; }
            body.Veiled = veiled;
            body.Still = still;
            body.Posture = scare == RoomScare.Doorway ? MonsterPosture.CrouchedPeek : MonsterPosture.Normal;
            body.Stand(feet, eye, forward);
            Active = last = scare;
            age = unseen = closeSeen = hurry = 0f;
            lunge = -1f;
            leaving = false;
            hand.Clear();
            HauntSounds.Play(scare == RoomScare.Lens ? "reveal" : scare == RoomScare.Statue ? "mon-stone" : "creak", 0.7f, feet + Vector3.up);
            return true;
        }

        private void AdvanceLens(float dt, Vector3 eye, Vector3 forward, MinotaurView view, Heard heard)
        {
            if (lunge >= 0f)
            {
                // Face to face, wherever the phone points.
                lunge += dt;
                Vector3 flat = Vector3.ProjectOnPlane(forward, Vector3.up);
                if (flat.sqrMagnitude < 0.01f) flat = feet - eye;
                feet = eye + flat.normalized * Mathf.Lerp(2.4f, 0.75f, Mathf.SmoothStep(0f, 1f, lunge / 0.35f));
                feet.y = eye.y - body.Height * 0.86f;
                body.Pose(eye, feet, age);
                if (lunge >= RoomScareLogic.LungeSeconds) End();
                return;
            }
            if (RoomScareLogic.Busy(view)) { End(); return; }

            if (heard == Heard.Speech) feet = RoomScareLogic.StepTowards(feet, eye, 0.5f * dt);   // it comes to the voice
            body.Stand(feet, eye, forward);
            hand.Step(dt, forward, RoomScareLogic.Aimed(eye, forward, feet, body.Height, RoomScareLogic.LensAimDegrees));
            if (hand.Shaken || heard == Heard.Scream)
            {
                lunge = 0f;
                body.Reach();
                body.Veiled = false;
                BodycamDarknessSettings.PulseChroma(0.7f, 0.8f);
                if (mixer != null) { mixer.Scare(0.7f, 0.8f); mixer.HapticPulse(); }
                if (room != null) room.Whisper(eye + forward, 1f);
                HauntSounds.Play("sting", 0.8f, eye + forward);
            }
            else if (hand.Full)
            {
                TakePhoto();
                End();
            }
            else if (age > RoomScareLogic.LensSeconds) End();
        }

        private void AdvanceStatue(float dt, Vector3 eye, Vector3 forward, Heard heard)
        {
            hurry = heard == Heard.Nothing ? Mathf.Max(0f, hurry - dt) : 3f;
            Vector3 way = feet - eye;
            way.y = 0f;
            float distance = way.magnitude;
            if (distance < RoomHauntLogic.TooCloseMeters || age > RoomScareLogic.StatueSeconds + 30f)
            {
                End();   // walked through, or stared at for half a minute too long
                return;
            }
            if (age > RoomScareLogic.StatueSeconds) leaving = true;
            if (RoomScareLogic.Seen(eye, forward, feet, body.Height))
            {
                unseen = 0f;
                if (leaving || distance > RoomScareLogic.StatueClosest + 0.1f) return;
                closeSeen += dt;
                if (closeSeen < 1.2f) return;
                leaving = true;   // it got there. Look away once more and it is gone.
                BodycamDarknessSettings.PulseChroma(0.5f, 1f);
                if (mixer != null) { mixer.Scare(0.5f); mixer.HapticPulse(); }
                HauntSounds.Play("sting", 0.6f, feet + Vector3.up * 1.5f);
                if (room != null) room.Whisper(feet + Vector3.up * 1.5f, 1f);
                return;
            }
            unseen += dt;
            if (unseen < (hurry > 0f ? 0.25f : 0.7f)) return;
            if (leaving) { End(); return; }
            unseen = -0.8f;   // the next step of the same look-away takes longer
            Vector3 to = RoomScareLogic.StepTowards(feet, eye, hurry > 0f ? RoomScareLogic.StatueStep * 1.7f : RoomScareLogic.StatueStep);
            bool moved = to != feet;
            feet = to;
            body.Pose(eye, feet, (float)random.NextDouble() * 60f);
            if (moved && room != null) room.Whisper(feet + Vector3.up * 1.5f, 0.3f);
            if (moved) HauntSounds.Play("scrape", 0.6f, feet);
        }

        private void AdvanceDoorway(float dt, Vector3 eye, Vector3 forward, Heard heard)
        {
            if (!leaving)
            {
                peek = Mathf.MoveTowards(peek, 1f, dt / 2.5f);
                bool noticed = heard != Heard.Nothing ||
                    peek > 0.6f && RoomScareLogic.Aimed(eye, forward, feet, body.Height, RoomHauntLogic.AimDegrees);
                if (noticed && peek > 0.2f)
                {
                    body.TriggerHeadSnap();
                    leaving = true;
                    hurry = 1f;
                    BodycamDarknessSettings.PulseChroma(0.3f);
                    if (room != null) room.Whisper(feet + Vector3.up * 1.5f, 0.8f);
                    if (mixer != null) { mixer.Scare(0.35f, 0.5f); mixer.HapticPulse(40); }
                    HauntSounds.Play("door-slam", 0.6f, feet + Vector3.up);
                }
                else if (age > RoomScareLogic.PeekSeconds) leaving = true;
            }
            else
            {
                peek = Mathf.MoveTowards(peek, 0f, dt / (hurry > 0f ? 0.3f : 2f));
                if (peek <= 0f) { End(); return; }
            }
            feet = PeekFeet();
            body.Stand(feet, eye, forward);
        }

        /// <summary>From fully behind the wall to half in the opening.</summary>
        private Vector3 PeekFeet() => door.centre + door.into * 0.45f +
            door.along * (side * Mathf.Lerp(door.width * 0.5f + 0.55f, door.width * 0.5f - 0.1f, Mathf.SmoothStep(0f, 1f, peek)));

        /// <summary>The walls beside the opening hide the figure even on phones without a depth picture.</summary>
        private void BuildJambs()
        {
            if (jambs == null)
            {
                jambs = new GameObject("Haunt doorway walls");
                for (int i = 0; i < 2; i++)
                {
                    var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    RoomHauntEffects.Release(wall.GetComponent<Collider>());
                    wall.transform.SetParent(jambs.transform, false);
                }
                OcclusionMaterialGenerator.ApplyDepthOnly(jambs);
            }
            jambs.SetActive(true);
            jambs.transform.SetPositionAndRotation(door.centre, Quaternion.LookRotation(door.into, Vector3.up));
            for (int i = 0; i < 2; i++)
            {
                Transform wall = jambs.transform.GetChild(i);
                wall.localScale = new Vector3(1.4f, 2.8f, 0.02f);
                wall.localPosition = new Vector3((i * 2 - 1) * (door.width * 0.5f + 0.7f), 1.4f, 0f);
            }
        }

        /// <summary>A wall plane seen from above. The outline is ARCore's own, so it ends before the wall does.</summary>
        internal static bool TryPanel(ARPlane plane, Vector3 eye, out WallPanel panel)
        {
            panel = default;
            Vector3 along = Vector3.Cross(Vector3.up, plane.normal);
            if (along.sqrMagnitude < 0.5f || plane.boundary.Length < 3) return false;
            along.Normalize();
            Vector3 centre = plane.center;
            float left = 0f, right = 0f, bottom = float.MaxValue, top = float.MinValue;
            foreach (Vector2 corner in plane.boundary)
            {
                Vector3 at = plane.transform.TransformPoint(new Vector3(corner.x, 0f, corner.y));
                float x = Vector3.Dot(at - centre, along);
                left = Mathf.Min(left, x);
                right = Mathf.Max(right, x);
                bottom = Mathf.Min(bottom, at.y);
                top = Mathf.Max(top, at.y);
            }
            if (right - left < 0.3f) return false;
            Vector3 inward = Vector3.Cross(along, Vector3.up);
            if (Vector3.Dot(inward, eye - centre) < 0f) inward = -inward;
            panel = new WallPanel { a = centre + along * left, b = centre + along * right, bottom = bottom, top = top, inward = inward };
            return true;
        }

        private Vector3 Beside(Vector3 eye, Vector3 forward, float from, float to)
        {
            if (!RoomHauntLogic.TryHeading(forward, out float heading)) heading = 0f;
            float turn = Mathf.Lerp(from, to, (float)random.NextDouble()) * (random.Next(2) * 2 - 1);
            return FloorTowards(eye, Quaternion.Euler(0f, heading + turn, 0f) * Vector3.forward);
        }

        private Vector3 FloorTowards(Vector3 eye, Vector3 direction) =>
            room != null ? room.FeetTowards(eye, direction) : new Vector3(eye.x + direction.x * 2.4f, eye.y - 1.4f, eye.z + direction.z * 2.4f);

        /// <summary>Ends whatever is running and waits a while before the next one.</summary>
        private void End()
        {
            Active = RoomScare.None;
            if (figure != null) figure.SetActive(false);
            if (jambs != null) jambs.SetActive(false);
            heardFor = 0f;
            next = clock + (RoomScareLogic.GapSeconds + RoomScareLogic.GapSpreadSeconds * (float)random.NextDouble()) * Pace;
        }

        /// <summary>ALL-STOP, a pause, lost tracking, the end of a round: everything is gone at once, the photo too.</summary>
        public void Stop()
        {
            if (Active != RoomScare.None) End();
            ear.Stop();
            photoAge = RoomScareLogic.PhotoSeconds;
            Show();
        }

        /// <summary>Draws the lens, the caption and the photo for the current state.</summary>
        public void Show()
        {
            bool looking = Active == RoomScare.Lens && lunge < 0f;
            float open = looking ? Mathf.SmoothStep(0f, 1f, age / 0.8f) * Mathf.SmoothStep(0f, 1f, RoomScareLogic.LensSeconds - age) : 0f;
            float width = cam != null ? cam.pixelWidth : Screen.width, height = cam != null ? cam.pixelHeight : Screen.height;
            RoomScareLogic.FitLens(width, height, lensBottom, out lensAt, out lensRadius);
            Shader.SetGlobalVector(LensAtId, lensAt);
            Shader.SetGlobalFloat(LensId, lensRadius * open);
            if (cam != null && looking && EnsureLens())
            {
                const float ahead = 0.3f;
                Matrix4x4 p = cam.projectionMatrix;
                float half = ahead * Mathf.Min(1f / Mathf.Abs(p.m00), 1f / Mathf.Abs(p.m11));
                lens.transform.localPosition = RoomScareLogic.OnGlass(p, lensAt, ahead);
                lens.transform.localRotation = Quaternion.identity;
                // Radius is a share of the full short side (2 half); the quad is 2.5 radii wide to leave room for the rim.
                lens.transform.localScale = Vector3.one * (half * 2f * lensRadius * 2.5f);
                lensMaterial.SetFloat(OpenId, open);
                lensMaterial.SetFloat(AgeId, age);
                lensMaterial.SetFloat(ChargeId, Mathf.Clamp01(hand.Charge / SteadyHand.FullSeconds));
                lens.SetActive(true);
            }
            else if (lens != null) lens.SetActive(false);

            string words = "";
            if (looking) words = heardFor > 0f ? "IT HEARD YOU" : hand.Charge > 0f ? "HOLD STILL" : "SOMETHING IS HERE\nFind it through the lens";
            else if (picture != null && photoAge < RoomScareLogic.PhotoSeconds && !string.IsNullOrEmpty(resurfacedNote)) words = resurfacedNote;
            // Two lines are what fits above the haunt's own words.
            if (ear.Running || DreadDirector.MicRunning) words = words.Length == 0 ? "MIC ON" : words.Contains("\n") ? words.Replace("\n", " · MIC ON\n") : words + " · MIC ON";
            float develop = photoAge / RoomScareLogic.PhotoSeconds;
            bool showPhoto = picture != null && develop < 1f;
            if (canvas == null)
            {
                if (words.Length == 0 && !showPhoto) return;
                BuildCanvas();
            }
            if (caption.text != words) caption.text = words;
            // Over the haunt's own words, never on them: the Minotaur's stand at the top, all others' in the middle.
            B4Ui.Anchor(caption.rectTransform, 0.05f, minotaur ? 0.73f : 0.80f, 0.95f, minotaur ? 0.795f : 0.862f);
            photoCard.gameObject.SetActive(showPhoto);
            if (!showPhoto) return;
            if (photo.texture != picture)
            {
                // The middle of the frame, cut to the card's shape.
                photo.texture = picture;
                float share = photoCard.sizeDelta.y * 0.78f / (photoCard.sizeDelta.x * 0.88f) * picture.width / picture.height;
                photo.uvRect = share < 1f ? new Rect(0f, (1f - share) * 0.5f, 1f, share) : new Rect((1f - 1f / share) * 0.5f, 0f, 1f / share, 1f);
            }
            float up = Mathf.SmoothStep(0f, 1f, develop * 2.2f);   // comes up slowly out of the dark, like the paper kind
            photo.color = new Color(up, up * Mathf.Lerp(0.75f, 1f, up), up * Mathf.Lerp(0.5f, 0.92f, up), 1f);
        }

        /// <summary>Something to tap lies where the lens would be.</summary>
        private bool GlassTaken()
        {
            EventSystem events = EventSystem.current;
            if (events == null) return false;
            RoomScareLogic.FitLens(Screen.width, Screen.height, lensBottom, out Vector2 centre, out float radius);
            float reach = radius * 0.75f * Mathf.Min(Screen.width, Screen.height);
            var touch = new PointerEventData(events);
            for (int i = 0; i <= 8; i++)
            {
                float turn = (i + 0.5f) * Mathf.PI / 4f;
                touch.position = new Vector2(centre.x * Screen.width, centre.y * Screen.height) +
                    (i == 8 ? Vector2.zero : new Vector2(Mathf.Cos(turn), Mathf.Sin(turn)) * reach);
                events.RaycastAll(touch, hits);
                foreach (RaycastResult hit in hits)
                    if (hit.gameObject.GetComponentInParent<Selectable>() != null || hit.gameObject.GetComponentInParent<B4HoldButton>() != null) return true;
            }
            return false;
        }

        private bool EnsureLens()
        {
            if (lens != null) return true;
            if (lensMaterial == null) lensMaterial = RoomHauntEffects.NewMaterial(LensShader);
            if (lensMaterial == null) return false;
            lens = GameObject.CreatePrimitive(PrimitiveType.Quad);
            lens.name = "Haunt lens";
            RoomHauntEffects.Release(lens.GetComponent<Collider>());
            RoomHauntEffects.Dress(lens.GetComponent<MeshRenderer>(), lensMaterial);
            lens.transform.SetParent(cam.transform, false);   // a new AR session takes it away with its camera
            return true;
        }

        /// <summary>One extra small frame of the room with the hidden thing in full view and no lens or HUD in it.</summary>
        private void TakePhoto()
        {
            PhotosTaken++;
            resurfacedNote = null;
            photoAge = 0f;
            BodycamDarknessSettings.PulseChroma(0.25f);
            if (mixer != null) mixer.HapticPulse();
            HauntSounds.Play("clasp", 0.9f);
            if (cam == null) return;
            if (picture == null) picture = new RenderTexture(420, Mathf.RoundToInt(420f / cam.aspect), 24) { name = "Haunt photo" };
            if (lens != null) lens.SetActive(false);
            Shader.SetGlobalFloat(LensId, 9f);
            RenderTexture before = cam.targetTexture;
            Matrix4x4 projection = cam.projectionMatrix;   // ARCore's own, which a target swap could reset
            cam.targetTexture = picture;
            cam.projectionMatrix = projection;
            cam.Render();
            cam.targetTexture = before;
            cam.projectionMatrix = projection;
            Shader.SetGlobalFloat(LensId, 0f);
        }

        private void BuildCanvas()
        {
            canvas = B4Ui.MakeCanvas("RoomScaresCanvas", 30, transform);   // under every HUD: a button always wins
            RoomHauntEffects.Release(canvas.GetComponent<GraphicRaycaster>());
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            caption = B4Ui.MakeText(canvas.transform, "Caption", "", 40, font, TextAnchor.MiddleCenter, new Color(0.86f, 0.95f, 0.84f));
            caption.gameObject.AddComponent<Shadow>().effectDistance = new Vector2(3f, -3f);

            var paper = new GameObject("Photo").AddComponent<Image>();
            paper.transform.SetParent(canvas.transform, false);
            paper.color = new Color(0.88f, 0.86f, 0.78f);
            paper.raycastTarget = false;
            photoCard = paper.rectTransform;
            photoCard.sizeDelta = new Vector2(470f, 600f);
            photoCard.localRotation = Quaternion.Euler(0f, 0f, -5f);
            photo = new GameObject("Picture").AddComponent<RawImage>();
            photo.transform.SetParent(photoCard, false);
            photo.raycastTarget = false;
            B4Ui.Anchor(photo.rectTransform, 0.06f, 0.17f, 0.94f, 0.95f);
        }
    }
}
