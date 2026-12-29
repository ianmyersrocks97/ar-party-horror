using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using Unity.XR.CoreUtils;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>The numbers are the modes of HauntRoomSurface.shader. Breathe and Press belong on bare walls, Eyes in something dark.</summary>
    public enum RoomSurfaceEffect { Ripple, Shadow, Peel, Breathe, Press, Eyes }

    /// <summary>Which way the room is darkest, learned from the camera brightness while the player looks around.</summary>
    public sealed class RoomDarkMap
    {
        public const int Sectors = 12;
        private readonly float[] light = new float[Sectors];

        public RoomDarkMap() { Clear(); }
        public void Clear() { for (int i = 0; i < Sectors; i++) light[i] = -1f; }

        public void Observe(Vector3 forward, float brightness)
        {
            if (!RoomHauntLogic.TryHeading(forward, out float heading)) return;
            int i = (int)(heading / 360f * Sectors) % Sectors;
            light[i] = light[i] < 0f ? brightness : Mathf.Lerp(light[i], brightness, 0.1f);
        }

        /// <summary>The darkest direction already seen that the phone is not pointing at now.</summary>
        public bool TryDarkest(Vector3 forward, out Vector3 direction)
        {
            direction = default;
            if (!RoomHauntLogic.TryHeading(forward, out float heading)) return false;
            int best = -1;
            for (int i = 0; i < Sectors; i++)
            {
                if (light[i] < 0f || Mathf.Abs(Mathf.DeltaAngle(heading, Centre(i))) < RoomHauntLogic.OutOfSightDegrees) continue;
                if (best < 0 || light[i] < light[best]) best = i;
            }
            if (best < 0) return false;
            direction = Quaternion.Euler(0f, Centre(best), 0f) * Vector3.forward;
            return true;
        }

        private static float Centre(int i) => (i + 0.5f) * 360f / Sectors;
    }

    /// <summary>Notices a fast turn and remembers what the player turned their back on.</summary>
    public sealed class TurnAwayDetector
    {
        public const float WindowSeconds = 1.2f, TurnDegrees = 80f;
        private readonly Queue<(float time, float heading)> recent = new Queue<(float time, float heading)>();

        public void Clear() { recent.Clear(); }

        public bool Step(float now, Vector3 forward, out Vector3 leftBehind)
        {
            leftBehind = default;
            // Phone flat on its back or face: the heading means nothing.
            if (!RoomHauntLogic.TryHeading(forward, out float heading)) { recent.Clear(); return false; }
            while (recent.Count > 0 && now - recent.Peek().time > WindowSeconds) recent.Dequeue();
            recent.Enqueue((now, heading));
            float from = recent.Peek().heading;
            if (Mathf.Abs(Mathf.DeltaAngle(from, heading)) < TurnDegrees) return false;
            recent.Clear();
            leftBehind = Quaternion.Euler(0f, from, 0f) * Vector3.forward;
            return true;
        }
    }

    public static class RoomHauntLogic
    {
        public const float AimDegrees = 9f, OutOfSightDegrees = 45f, TooCloseMeters = 0.8f;
        public const float SurfaceSeconds = 9f, SpiritSeconds = 14f, ScatterSeconds = 0.9f;
        public const float MinPatchMeters = 0.45f, MaxPatchMeters = 2.2f;

        public static bool TryHeading(Vector3 forward, out float degrees)
        {
            degrees = Mathf.Repeat(Mathf.Atan2(forward.x, forward.z) * Mathf.Rad2Deg, 360f);
            return forward.x * forward.x + forward.z * forward.z > 0.15f;
        }

        /// <summary>Only during a round: never in the lobby, a breather, ALL-STOP, a host pause or lost tracking.</summary>
        public static bool Allowed(MinotaurView view, bool actionsPaused) =>
            view != null && !actionsPaused && (view.phase == "R1" || view.phase == "R2" || view.phase == "R3");

        /// <summary>Camazotz hunts by microphone, so the phone must not whisper over it.</summary>
        public static bool MayWhisper(MinotaurView view) => view == null || !view.IsCamazotzHaunt;

        /// <summary>Slides a square patch along a detected plane until it fits, as near the player's gaze as it can.</summary>
        public static bool TryFitPatch(Vector2 gaze, Vector2 centre, Vector2 size, out Vector2 at, out float patch)
        {
            patch = Mathf.Min(Mathf.Min(size.x, size.y), MaxPatchMeters);
            Vector2 slack = (size - Vector2.one * patch) * 0.5f;
            at = new Vector2(Mathf.Clamp(gaze.x, centre.x - slack.x, centre.x + slack.x),
                Mathf.Clamp(gaze.y, centre.y - slack.y, centre.y + slack.y));
            return patch >= MinPatchMeters;
        }

        /// <summary>Slow in, slow out. Nothing here ever flashes.</summary>
        public static float SurfaceLevel(float age) =>
            Mathf.SmoothStep(0f, 1f, age / 1.5f) * Mathf.SmoothStep(0f, 1f, (SurfaceSeconds - age) / 1.8f);

        /// <summary>The phone points at the figure, or the player has walked into it.</summary>
        public static bool Touches(Vector3 eye, Vector3 forward, Vector3 feet)
        {
            Vector3 flat = feet - eye;
            flat.y = 0f;
            return flat.magnitude < TooCloseMeters || Vector3.Angle(forward, feet + Vector3.up * 1.2f - eye) < AimDegrees;
        }

        /// <summary>1.5 s of breathy syllables made from noise, so no recording has to ship.</summary>
        public static float[] WhisperSamples(int rate)
        {
            var random = new System.Random(34);
            var samples = new float[rate * 3 / 2];
            float low = 0f, band = 0f, peak = 0f;
            for (int i = 0; i < samples.Length; i++)
            {
                float t = i / (float)rate;
                float f = 2f * Mathf.Sin(Mathf.PI * (1700f + 900f * Mathf.Sin(t * 9f)) / rate);
                low += f * band;
                band += f * ((float)random.NextDouble() * 2f - 1f - low - 0.45f * band);
                float syllable = Mathf.Pow(Mathf.Abs(Mathf.Sin(t * Mathf.PI * 3.3f)), 1.5f);
                samples[i] = band * syllable * Mathf.Clamp01(t * 6f) * Mathf.Clamp01((1.5f - t) * 3f);
                peak = Mathf.Max(peak, Mathf.Abs(samples[i]));
            }
            for (int i = 0; i < samples.Length; i++) samples[i] *= 0.8f / Mathf.Max(peak, 0.0001f);
            return samples;
        }
    }

    /// <summary>
    /// Whole-room scares for every haunt: walls and floors ripple, peel and grow a reaching shadow; a spirit forms in the darkest
    /// part of the room and scatters when the phone points at it; a fast turn away brings a whisper from behind.
    /// Phone-only decoration: it never talks to the host and never changes a rule.
    /// </summary>
    public sealed class RoomHauntEffects : MonoBehaviour
    {
        public const string SurfaceShader = "Hidden/Haunt/RoomSurface", SpiritShader = "Hidden/Haunt/Spirit";
        private const float LookSeconds = 0.2f, SpiritMeters = 2.4f, TurnCooldownSeconds = 25f;
        private static readonly int ModeId = Shader.PropertyToID("_Mode"), AgeId = Shader.PropertyToID("_Age"),
            LevelId = Shader.PropertyToID("_Level"), SizeId = Shader.PropertyToID("_Size"), SeedId = Shader.PropertyToID("_Seed"),
            FormId = Shader.PropertyToID("_Form"), ScatterId = Shader.PropertyToID("_Scatter");

        private readonly RoomDarkMap dark = new RoomDarkMap();
        private readonly TurnAwayDetector turns = new TurnAwayDetector();
        private readonly System.Random random = new System.Random();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private AmbientLaneMixer mixer;
        private Camera cam;
        private ARCameraManager cameraManager;
        private ARPlaneManager planes;
        private AudioClip whisper;

        private GameObject surface, spirit;
        private Material surfaceMaterial, spiritMaterial;
        private Mesh spiritMesh;
        private float looked, clock, surfaceAge, spiritAge, spiritFormSeconds, scatterAge;
        private float nextSurface = 2f, nextSpirit = 14f, nextTurn;

        public bool SurfaceShowing => surface != null && surface.activeSelf;
        public bool SpiritShowing => spirit != null && spirit.activeSelf;
        internal bool DirectorReserved;
        readonly CaseFrieze frieze = new CaseFrieze();
        internal readonly CaseSet Scenery = new CaseSet();

        // TickCase has already validated the live packet, session and local performance tier.
        internal void Dress(MinotaurView view, Camera camera, bool props, bool animate, Vector3? actor)
        {
            // DirectorReserved suppresses ambient spawns, never static scenery.
            if (!isActiveAndEnabled || camera != cam || !cam || ARSession.state != ARSessionState.SessionTracking) return;
            frieze.Draw(view.scenarioId, Memory.Scan, cam, SurfaceShowing ? surface.transform : null);
            if (props) Scenery.Draw(Memory.Scan, cam, frieze.LowAnchor, actor, animate);
        }
        internal void YieldToEcho()
        {
            if (SpiritShowing && scatterAge < 0f) scatterAge = 0f;
            if (SurfaceShowing) surfaceAge = Mathf.Max(surfaceAge, RoomHauntLogic.SurfaceSeconds - .85f);
        }
        public bool SpiritScattering => SpiritShowing && scatterAge >= 0f;
        public Vector3 SpiritFeet => spirit.transform.position;
        public ARPlaneManager Planes => planes;
        public RoomLocationTracker Tracker => tracker;
        /// <summary>Windows, doors, shelves and vents, from the camera picture.</summary>
        public RoomEyes Eyes { get; private set; }
        /// <summary>Walls, floor and doorways, kept while the phone spins. Shared by everything that places something.</summary>
        public RoomMemory Memory { get; } = new RoomMemory();
        /// <summary>When this phone last whispered (unscaled time), so its own microphone can ignore it.</summary>
        public float WhisperedAt { get; private set; } = -100f;
        /// <summary>Fires with the direction left behind whenever TurnAwayDetector notices a rapid turn away.</summary>
        public event System.Action<Vector3> TurnedAway;

        public void Bind(MinotaurClient c, RoomLocationTracker t, AmbientLaneMixer m)
        {
            client = c;
            tracker = t;
            mixer = m;
            if (Eyes == null) Eyes = gameObject.AddComponent<RoomEyes>();
            Eyes.Bind(this, c);
        }

        private void Update()
        {
            Camera tracked = tracker != null ? tracker.TrackedCamera : null;
            if (tracked != cam) UseCamera(tracked);
            if (cam != null && planes != null && ARSession.state == ARSessionState.SessionTracking &&
                (looked += Mathf.Min(Time.unscaledDeltaTime, 0.1f)) >= LookSeconds)
            {
                Memory.Read(planes, cam.transform.position, looked);
                looked = 0f;
            }
            if (cam == null || client == null || !RoomHauntLogic.Allowed(client.View, client.ActionsPaused))
            {
                HideAll();
                return;
            }
            Advance(Mathf.Min(Time.deltaTime, 0.1f), cam.transform.position, cam.transform.forward);
        }

        private void OnDisable() { UseCamera(null); }

        private void OnDestroy()
        {
            frieze.Dispose();
            Scenery.Dispose();
            Release(surface);
            Release(spirit);
            Release(surfaceMaterial);
            Release(spiritMaterial);
            Release(spiritMesh);
            Release(whisper);
        }

        /// <summary>A new camera means a new AR session: every remembered direction and plane is void.</summary>
        public void UseCamera(Camera next)
        {
            frieze.ClearAnchor();
            Scenery.Reset();
            HideAll();
            if (cameraManager != null) cameraManager.frameReceived -= OnFrame;
            cam = next;
            cameraManager = null;
            planes = null;
            dark.Clear();
            Memory.Clear();
            MonsterBody.Walls = Memory.Scan.walls;
            WallMounts.Room = Memory.Scan;
            ThingBody.Eye = next;
            ThingBody.Tracker = next ? tracker : null;
            if (cam == null)
            {
                if (Eyes != null) Eyes.UseCamera(null, null);
                return;
            }

            cameraManager = cam.GetComponent<ARCameraManager>();
            if (cameraManager != null)
            {
                cameraManager.frameReceived += OnFrame;
            }
            if (Eyes != null) Eyes.UseCamera(cam, cameraManager);
            var origin = cam.GetComponentInParent<XROrigin>();
            if (origin == null) return;
            // Shared with MinotaurArWorldPresenter, which reuses any manager it finds and only reads horizontal planes.
            planes = origin.GetComponent<ARPlaneManager>();
            if (planes == null) planes = origin.gameObject.AddComponent<ARPlaneManager>();
            planes.requestedDetectionMode = PlaneDetectionMode.Horizontal | PlaneDetectionMode.Vertical;
        }

        private void OnFrame(ARCameraFrameEventArgs args)
        {
            // RoomLight asks for the estimate. Without one every seen direction ties, which still keeps the spirit out of view.
            if (cam != null) dark.Observe(cam.transform.forward, RoomLightLogic.Level(args.lightEstimation) ?? 0.5f);
        }

        /// <summary>One frame of play. Public so tests and the editor check can drive it without a phone.</summary>
        public void Advance(float dt, Vector3 eye, Vector3 forward)
        {
            clock += dt;
            bool kid = mixer != null && mixer.KidMode;   // kids keep gently wobbling walls, nothing that jumps out
            AdvanceSurface(dt, eye, forward, kid);
            if (kid)
            {
                if (spirit != null) spirit.SetActive(false);
                return;
            }

            if (!DirectorReserved && turns.Step(clock, forward, out Vector3 behind) && clock >= nextTurn)
            {
                nextTurn = clock + TurnCooldownSeconds;
                Vector3 feet = FeetTowards(eye, behind);
                Whisper(feet + Vector3.up * 1.5f, 1f);
                if (!SpiritShowing) ShowSpirit(feet, 0.8f);
                TurnedAway?.Invoke(behind);
            }
            AdvanceSpirit(dt, eye, forward);
        }

        private void AdvanceSurface(float dt, Vector3 eye, Vector3 forward, bool kid)
        {
            if (SurfaceShowing)
            {
                surfaceAge += dt;
                if (surfaceAge >= RoomHauntLogic.SurfaceSeconds)
                {
                    HideSurface();
                    nextSurface = clock + 2f + 4f * (float)random.NextDouble();
                    return;
                }
                surfaceMaterial.SetFloat(AgeId, surfaceAge);
                surfaceMaterial.SetFloat(LevelId, RoomHauntLogic.SurfaceLevel(surfaceAge) * (kid ? 0.5f : 1f));
            }
            else if (!DirectorReserved && clock >= nextSurface)
            {
                nextSurface = clock + 1f;   // no wall or floor found in view yet: look again in a second
                TryShowSurface(eye, forward, kid);
            }
        }

        private void TryShowSurface(Vector3 eye, Vector3 forward, bool kid)
        {
            if (planes == null) return;
            float bestAngle = 40f, bestPatch = 0f;
            Vector3 bestAt = default, bestNormal = default;
            bool bestWall = false;
            foreach (var plane in planes.trackables)
            {
                bool wall = plane.alignment == PlaneAlignment.Vertical;
                if ((!wall && plane.alignment != PlaneAlignment.HorizontalUp) || plane.trackingState != TrackingState.Tracking ||
                    plane.subsumedBy != null) continue;
                Vector2 gaze = plane.centerInPlaneSpace;
                if (plane.infinitePlane.Raycast(new Ray(eye, forward), out float range))
                {
                    Vector3 local = plane.transform.InverseTransformPoint(eye + forward * range);
                    gaze = new Vector2(local.x, local.z);
                }
                if (!RoomHauntLogic.TryFitPatch(gaze, plane.centerInPlaneSpace, plane.size, out Vector2 at, out float patch)) continue;
                Vector3 world = plane.transform.TransformPoint(new Vector3(at.x, 0f, at.y));
                float distance = Vector3.Distance(eye, world), angle = Vector3.Angle(forward, world - eye);
                if (distance < 0.6f || distance > 6f || angle >= bestAngle) continue;
                bestAngle = angle;
                bestPatch = patch;
                bestAt = world;
                bestNormal = plane.normal;
                bestWall = wall;
            }
            if (bestPatch <= 0f) return;
            bool bare = bestWall && RoomMemory.Bare(Memory.Scan, bestAt, bestNormal, Vector2.one * bestPatch * 0.3f);
            int stage = WallLife.Stage(client != null && client.View != null ? client.View.phase : null);
            RoomSurfaceEffect effect = WallEffect(bestWall, bare, kid, stage, (float)random.NextDouble());
            if (effect == RoomSurfaceEffect.Press) bestPatch = Mathf.Min(bestPatch, 0.95f);   // a face is as big as a face
            if (ShowSurface(effect, bestAt, bestNormal, bestPatch, eye)) HauntSounds.Play(bestWall ? "scrape" : "drip", 0.5f, bestAt);
        }

        /// <summary>Gently first: a bare wall breathes in round 1, something presses from behind in round 2, and nothing is safe in round 3.</summary>
        public static RoomSurfaceEffect WallEffect(bool wall, bool bare, bool kid, int stage, float dice)
        {
            if (!wall) return kid || dice < 0.5f ? RoomSurfaceEffect.Ripple : RoomSurfaceEffect.Shadow;
            if (kid) return bare && dice < 0.6f ? RoomSurfaceEffect.Breathe : RoomSurfaceEffect.Ripple;
            if (!bare) return dice < 0.4f ? RoomSurfaceEffect.Shadow : dice < 0.7f ? RoomSurfaceEffect.Ripple : RoomSurfaceEffect.Peel;
            if (stage <= 1) return dice < 0.75f ? RoomSurfaceEffect.Breathe : RoomSurfaceEffect.Ripple;
            if (dice < (stage == 2 ? 0.4f : 0.55f)) return RoomSurfaceEffect.Press;
            return dice < 0.75f ? RoomSurfaceEffect.Breathe : dice < 0.88f ? RoomSurfaceEffect.Peel : RoomSurfaceEffect.Shadow;
        }

        public bool ShowSurface(RoomSurfaceEffect effect, Vector3 at, Vector3 normal, float size, Vector3 eye, float height = 0f)
        {
            if (surface == null)
            {
                surfaceMaterial = NewMaterial(SurfaceShader);
                if (surfaceMaterial == null) return false;
                surface = GameObject.CreatePrimitive(PrimitiveType.Quad);
                surface.name = "Haunt room surface";
                Release(surface.GetComponent<Collider>());
                Dress(surface.GetComponent<MeshRenderer>(), surfaceMaterial);
            }
            if (Vector3.Dot(normal, eye - at) < 0f) normal = -normal;
            // On a wall the effect stands upright; on the floor or a table it reaches towards the player.
            Vector3 up = Vector3.ProjectOnPlane(Mathf.Abs(normal.y) < 0.7f ? Vector3.up : eye - at, normal);
            if (up.sqrMagnitude < 0.0001f) up = Vector3.ProjectOnPlane(Vector3.forward, normal);
            surface.transform.SetPositionAndRotation(at + normal * 0.01f, Quaternion.LookRotation(-normal, up));
            surface.transform.localScale = new Vector3(size, height > 0f ? height : size, 1f);
            surfaceAge = 0f;
            surfaceMaterial.SetFloat(ModeId, (float)effect);
            surfaceMaterial.SetFloat(SizeId, effect == RoomSurfaceEffect.Eyes && height > 0f ? size / height : effect == RoomSurfaceEffect.Eyes ? 1f : size);
            surfaceMaterial.SetFloat(SeedId, random.Next(1, 90));
            surfaceMaterial.SetFloat(AgeId, 0f);
            surfaceMaterial.SetFloat(LevelId, 0f);
            surface.SetActive(true);
            CopyCameraPicture(effect != RoomSurfaceEffect.Shadow && effect != RoomSurfaceEffect.Eyes);
            return true;
        }

        private void AdvanceSpirit(float dt, Vector3 eye, Vector3 forward)
        {
            if (!SpiritShowing)
            {
                if (DirectorReserved || clock < nextSpirit) return;
                nextSpirit = clock + 2f;
                if (dark.TryDarkest(forward, out Vector3 direction)) ShowSpirit(FeetTowards(eye, direction), 2.5f);
                return;
            }

            spiritAge += dt;
            float form = Mathf.Clamp01(spiritAge / spiritFormSeconds);
            Vector3 look = Vector3.ProjectOnPlane(SpiritFeet - eye, Vector3.up);
            if (look.sqrMagnitude > 0.01f) spirit.transform.rotation = Quaternion.LookRotation(look);

            if (scatterAge >= 0f) scatterAge += dt;
            else if (form > 0.35f && RoomHauntLogic.Touches(eye, forward, SpiritFeet))
            {
                scatterAge = 0f;
                BodycamDarknessSettings.PulseChroma(0.35f);
                Whisper(SpiritFeet + Vector3.up * 1.5f, 0.6f);
            }
            else if (spiritAge > RoomHauntLogic.SpiritSeconds) scatterAge = 0f;   // nobody looked: it slips away in silence

            if (scatterAge >= RoomHauntLogic.ScatterSeconds)
            {
                spirit.SetActive(false);
                nextSpirit = clock + 15f + 15f * (float)random.NextDouble();
                return;
            }
            spiritMaterial.SetFloat(AgeId, spiritAge);
            spiritMaterial.SetFloat(FormId, form);
            spiritMaterial.SetFloat(ScatterId, Mathf.SmoothStep(0f, 1f, Mathf.Max(0f, scatterAge) / RoomHauntLogic.ScatterSeconds));
        }

        public bool ShowSpirit(Vector3 feet, float formSeconds)
        {
            if (spirit == null)
            {
                spiritMaterial = NewMaterial(SpiritShader);
                if (spiritMaterial == null) return false;
                spiritMesh = BuildSpiritMesh();
                spirit = new GameObject("Haunt spirit");
                spirit.AddComponent<MeshFilter>().sharedMesh = spiritMesh;
                Dress(spirit.AddComponent<MeshRenderer>(), spiritMaterial);
            }
            spirit.transform.position = feet;
            spiritAge = 0f;
            scatterAge = -1f;
            spiritFormSeconds = formSeconds;
            spiritMaterial.SetFloat(FormId, 0f);
            spiritMaterial.SetFloat(ScatterId, 0f);
            spirit.SetActive(true);
            return true;
        }

        /// <summary>Standing room in that direction: on the known floor, in front of every known wall.</summary>
        public Vector3 FeetTowards(Vector3 eye, Vector3 direction) => TutorialRoom.Spot(Memory.Scan, eye, direction, SpiritMeters);

        public void Whisper(Vector3 at, float volume)
        {
            if (mixer == null || !RoomHauntLogic.MayWhisper(client != null ? client.View : null)) return;
            if (whisper == null)
            {
                const int rate = 22050;
                float[] samples = RoomHauntLogic.WhisperSamples(rate);
                whisper = AudioClip.Create("Haunt whisper", samples.Length, 1, rate, false);
                whisper.SetData(samples, 0);
                mixer.FillEmptyLane("whispers", whisper);
            }
            WhisperedAt = Time.unscaledTime;
            mixer.PlayAt("whispers", at, volume);
        }

        public void HideAll()
        {
            HideSurface();
            if (spirit != null) spirit.SetActive(false);
            turns.Clear();
        }

        private void HideSurface()
        {
            if (!SurfaceShowing) return;
            surface.SetActive(false);
            CopyCameraPicture(false);
        }

        /// <summary>The copy costs a little GPU every frame, so it only runs while a wall is bending.</summary>
        private void CopyCameraPicture(bool on)
        {
            if (cam != null) cam.GetUniversalAdditionalCameraData().requiresColorTexture = on;
        }

        internal static Material NewMaterial(string shaderName)
        {
            var shader = Shader.Find(shaderName);
            if (shader != null) return new Material(shader);
            Debug.LogWarning("[RoomHauntEffects] " + shaderName + " is not in the build.");
            return null;
        }

        internal static void Dress(MeshRenderer renderer, Material material)
        {
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.lightProbeUsage = LightProbeUsage.Off;
            renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
        }

        /// <summary>A hooded figure, feet at the origin, facing the viewer (-Z).</summary>
        public static Mesh BuildSpiritMesh()
        {
            const int glyphs = 340;
            var random = new System.Random(13);
            float Range(float a, float b) => a + (b - a) * (float)random.NextDouble();
            var vertices = new List<Vector3>();
            var corners = new List<Vector2>();
            var drift = new List<Vector4>();
            var triangles = new List<int>();

            void Glyph(Vector3 home, float seed)
            {
                Vector3 way = new Vector3(Range(-1f, 1f), Range(-0.6f, 1f), Range(-1f, 1f)).normalized;
                int first = vertices.Count;
                for (int k = 0; k < 4; k++)
                {
                    vertices.Add(home);
                    corners.Add(new Vector2(k == 0 || k == 3 ? -1f : 1f, k < 2 ? -1f : 1f));
                    drift.Add(new Vector4(way.x, way.y, way.z, seed));
                }
                triangles.AddRange(new[] { first, first + 2, first + 1, first, first + 3, first + 2 });
            }

            for (int i = 0; i < glyphs; i++)
            {
                float part = Range(0f, 1f);
                Vector3 home;
                if (part < 0.16f)
                {
                    float a = Range(0f, Mathf.PI * 2f), r = Mathf.Sqrt(Range(0f, 1f));
                    home = new Vector3(Mathf.Cos(a) * r * 0.12f, 1.62f + Mathf.Sin(a) * r * 0.17f, Range(-0.05f, 0.05f));
                }
                else if (part < 0.34f)
                {
                    float side = random.Next(2) * 2 - 1, along = Range(0f, 1f);   // arms hang too low
                    home = new Vector3(side * (0.24f + 0.10f * along + Range(-0.03f, 0.03f)), 1.36f - 0.82f * along, Range(-0.1f, 0.05f));
                }
                else
                {
                    float y = Range(0.05f, 1.45f);
                    float half = y > 1.2f ? Mathf.Lerp(0.24f, 0.08f, (y - 1.2f) / 0.25f) : Mathf.Lerp(0.30f, 0.19f, y / 1.2f);
                    home = new Vector3(Range(-half, half), y, Range(-0.08f, 0.08f));
                }
                Glyph(home, Range(0f, 0.99f));
            }
            Glyph(new Vector3(-0.045f, 1.65f, -0.08f), 1.1f);
            Glyph(new Vector3(0.045f, 1.65f, -0.08f), 1.4f);

            var mesh = new Mesh { name = "Haunt spirit" };
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, corners);
            mesh.SetUVs(1, drift);
            mesh.SetTriangles(triangles, 0);
            mesh.bounds = new Bounds(Vector3.up, Vector3.one * 7f);   // room for the scatter
            return mesh;
        }

        internal static void Release(UnityEngine.Object target)
        {
            if (target == null) return;
            if (Application.isPlaying) Destroy(target);
            else DestroyImmediate(target);
        }
    }
}
