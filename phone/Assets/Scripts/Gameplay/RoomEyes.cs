using System;
using System.Collections;
using System.Collections.Generic;
using System.Threading.Tasks;
using ARPartyHorror.Haunt.Tutorial;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    public enum FeatureKind { Window, Door, Doorway, Shelf, Cabinet, Vent, Mirror, Picture, Table, Tv, Switch, Curtain }

    /// <summary>A real thing on a real wall, found in the camera picture.</summary>
    public sealed class RoomFeature
    {
        public FeatureKind kind;
        public Vector3 centre;     // on the wall
        public Vector3 inward;     // out of the wall, into the room
        public float width, height;
        public int hits;
        /// <summary>Its end was outside the picture so far: it is at least this wide.</summary>
        public bool partial;
        /// <summary>When it was last seen, on the clock of the room's memory.</summary>
        public float seen;
        /// <summary>One picture may be wrong; two from different moments that agree are believed.</summary>
        public bool Sure => hits >= 2;
        public Vector3 Right => Vector3.Cross(Vector3.up, -inward);
    }

    /// <summary>The arithmetic between a box in a picture and a place on a wall. No AR and no network, so it can be tested.</summary>
    public static class RoomSight
    {
        public static bool TryKind(string word, out FeatureKind kind) => Enum.TryParse(word, true, out kind) && Enum.IsDefined(typeof(FeatureKind), kind);

        /// <summary>Upright picture to raw sensor picture, both as shares from the top left.</summary>
        public static Vector2 Sensor(int turnedCW, float u, float v)
        {
            switch (turnedCW)
            {
                case 90: return new Vector2(v, 1f - u);
                case 180: return new Vector2(1f - u, 1f - v);
                case 270: return new Vector2(1f - v, u);
                default: return new Vector2(u, v);
            }
        }

        /// <summary>Raw rows from the top become an upright picture with rows from the bottom, the way Unity stores it.</summary>
        public static byte[] Upright(byte[] raw, int width, int height, int turnedCW, out int w, out int h)
        {
            bool side = turnedCW == 90 || turnedCW == 270;
            w = side ? height : width;
            h = side ? width : height;
            var upright = new byte[w * h * 3];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    Vector2 from = Sensor(turnedCW, (x + 0.5f) / w, (y + 0.5f) / h);
                    int source = (Mathf.Min((int)(from.y * height), height - 1) * width + Mathf.Min((int)(from.x * width), width - 1)) * 3;
                    int to = ((h - 1 - y) * w + x) * 3;
                    upright[to] = raw[source];
                    upright[to + 1] = raw[source + 1];
                    upright[to + 2] = raw[source + 2];
                }
            return upright;
        }

        /// <summary>One picture: where the camera stood and how its lens sees.</summary>
        public struct Shot
        {
            public Vector3 eye;
            public Quaternion turn;         // of the upright camera
            public int turnedCW;
            public Vector2 focal, centre;   // as shares of the raw picture's width and height

            public Vector3 Ray(float u, float v)
            {
                Vector2 at = Sensor(turnedCW, u, v);
                return turn * Quaternion.Euler(0f, 0f, -turnedCW) * new Vector3((at.x - centre.x) / focal.x, -(at.y - centre.y) / focal.y, 1f).normalized;
            }
        }

        private const float Edge = 0.012f;

        /// <summary>Lays a box (left, top, right, bottom as shares) on the wall it was seen on. False when there is no such wall or the size is silly.</summary>
        public static bool TryLay(List<WallPanel> walls, Shot shot, FeatureKind kind, float left, float top, float right, float bottom, out RoomFeature found)
        {
            found = null;
            // A phone held upright rarely gets a whole window in: one end may be missing, the next pictures add it.
            bool cut = left < Edge || right > 1f - Edge;
            if (cut && (left < Edge && right > 1f - Edge || !MayBeCut(kind))) return false;
            float u = (left + right) * 0.5f, v = (top + bottom) * 0.5f;
            Vector3 middle = shot.Ray(u, v);
            float best = float.MaxValue;
            Vector3 on = default, inward = default;
            foreach (WallPanel wall in walls)
            {
                Vector3 n = wall.inward;
                if (n.sqrMagnitude < 0.5f) continue;
                float facing = Vector3.Dot(middle, n);
                if (facing > -0.3f) continue;   // from behind, or almost along the wall
                float range = Vector3.Dot(wall.a - shot.eye, n) / facing;
                if (range < 0.4f || range > 8f) continue;
                Vector3 at = shot.eye + middle * range, along = wall.b - wall.a;
                along.y = 0f;
                float length = along.magnitude, part = Vector3.Dot(at - wall.a, along / length);
                // ARCore's outline stops short at every window and door, so a wall counts a metre further than it was measured.
                float beyond = Mathf.Max(0f, -part, part - length);
                if (beyond > 1f || range + beyond * 2f >= best) continue;
                best = range + beyond * 2f;
                on = wall.a;
                inward = n;
            }
            if (best == float.MaxValue) return false;

            if (!Hit(shot, on, inward, left, v, out Vector3 l) || !Hit(shot, on, inward, right, v, out Vector3 r) ||
                !Hit(shot, on, inward, u, top, out Vector3 t) || !Hit(shot, on, inward, u, bottom, out Vector3 b)) return false;
            float width = Vector3.ProjectOnPlane(r - l, Vector3.up).magnitude, height = Mathf.Abs(t.y - b.y);
            if (!Fits(kind, width, height)) return false;
            Vector3 centre = (l + r) * 0.5f;
            centre.y = (t.y + b.y) * 0.5f;
            found = new RoomFeature { kind = kind, centre = centre, inward = inward, width = width, height = height, hits = 1, partial = cut };
            return true;
        }

        private static bool MayBeCut(FeatureKind kind) => kind == FeatureKind.Window || kind == FeatureKind.Mirror || kind == FeatureKind.Door || kind == FeatureKind.Doorway ||
            kind == FeatureKind.Shelf || kind == FeatureKind.Cabinet || kind == FeatureKind.Curtain;

        private static bool Hit(Shot shot, Vector3 on, Vector3 n, float u, float v, out Vector3 at)
        {
            Vector3 ray = shot.Ray(u, v);
            float facing = Vector3.Dot(ray, n);
            at = facing < -0.1f ? shot.eye + ray * (Vector3.Dot(on - shot.eye, n) / facing) : default;
            return facing < -0.1f;
        }

        /// <summary>Real sizes in metres. A blind's rail looks like a vent, but no vent is two metres long and a hand high.</summary>
        public static bool Fits(FeatureKind kind, float w, float h)
        {
            switch (kind)
            {
                case FeatureKind.Window: return In(w, 0.3f, 3.5f) && In(h, 0.3f, 3f);
                case FeatureKind.Door: case FeatureKind.Doorway: return In(w, 0.5f, 2f) && In(h, 1.1f, 3f);
                case FeatureKind.Vent: return In(w, 0.08f, 1.2f) && In(h, 0.06f, 1f) && Mathf.Max(w, h) < 5f * Mathf.Min(w, h);
                case FeatureKind.Switch: return In(w, 0.03f, 0.35f) && In(h, 0.03f, 0.35f);
                case FeatureKind.Shelf: case FeatureKind.Cabinet: return In(w, 0.25f, 3.5f) && In(h, 0.08f, 3f);
                default: return In(w, 0.12f, 3f) && In(h, 0.12f, 3f);
            }
        }

        private static bool In(float x, float low, float high) => x >= low && x <= high;
    }

    /// <summary>
    /// Looks at the room: every second or two a small camera picture goes to the party's own PC, which answers with the windows, doors,
    /// shelves and vents in it. Here each one is laid on its wall and remembered. Without such a PC the room is simply walls and corners.
    /// </summary>
    public sealed class RoomEyes : MonoBehaviour
    {
        public const int LongSide = 768;
        private const float ScanSeconds = 0.6f, PlaySeconds = 3f, BlindSeconds = 45f, SteadyDegrees = 45f;

        private RoomHauntEffects room;
        private MinotaurClient client;
        private ARCameraManager source;
        private Camera cam;
        private bool busy;
        private float next, speed;
        private Quaternion last = Quaternion.identity;
        private readonly List<LineRenderer> frames = new List<LineRenderer>();
        private readonly List<TextMesh> names = new List<TextMesh>();

        /// <summary>The scan sheet is open: look often, and draw what was found.</summary>
        public bool Scanning { get; set; }
        /// <summary>This PC answered that it has no detector.</summary>
        public bool Blind { get; private set; }
        public int Looks { get; private set; }

        public void Bind(RoomHauntEffects effects, MinotaurClient c) { room = effects; client = c; }

        public void UseCamera(Camera camera, ARCameraManager manager)
        {
            if (source != null) source.frameReceived -= OnFrame;
            cam = camera;
            source = manager;
            if (source != null) source.frameReceived += OnFrame;
        }

        private void OnDestroy() { UseCamera(null, null); }

        private void OnFrame(ARCameraFrameEventArgs args)
        {
            Quaternion now = cam.transform.rotation;
            speed = Mathf.Lerp(speed, Quaternion.Angle(last, now) / Mathf.Max(Time.unscaledDeltaTime, 0.001f), 0.4f);
            last = now;
            if (busy || Time.unscaledTime < next || speed > SteadyDegrees || client == null || !client.IsJoined ||
                ARSession.state != ARSessionState.SessionTracking || room.Memory.Scan.walls.Count == 0) return;
            if (!source.TryGetIntrinsics(out XRCameraIntrinsics lens) || !source.TryAcquireLatestCpuImage(out XRCpuImage image)) return;
            next = Time.unscaledTime + (Scanning ? ScanSeconds : PlaySeconds);
            using (image)
            {
                int turned = TurnedCW();
                float scale = Mathf.Min(1f, LongSide / (float)Mathf.Max(image.width, image.height));
                var size = new Vector2Int(Mathf.RoundToInt(image.width * scale), Mathf.RoundToInt(image.height * scale));
                XRCpuImage.AsyncConversion making = image.ConvertAsync(new XRCpuImage.ConversionParams
                {
                    inputRect = new RectInt(0, 0, image.width, image.height),
                    outputDimensions = size,
                    outputFormat = TextureFormat.RGB24,
                    transformation = XRCpuImage.Transformation.None
                });
                var shot = new RoomSight.Shot
                {
                    eye = cam.transform.position, turn = now, turnedCW = turned,
                    focal = new Vector2(lens.focalLength.x / lens.resolution.x, lens.focalLength.y / lens.resolution.y),
                    centre = new Vector2(lens.principalPoint.x / lens.resolution.x, lens.principalPoint.y / lens.resolution.y)
                };
                busy = true;
                StartCoroutine(Look(making, size, shot, cam));
            }
        }

        private int TurnedCW() => room.Tracker != null ? room.Tracker.ComputeSensorRotationDegreesCW() : 90;

        private IEnumerator Look(XRCpuImage.AsyncConversion making, Vector2Int size, RoomSight.Shot shot, Camera with)
        {
            try
            {
                byte[] raw = null;
                try
                {
                    while (!making.status.IsDone()) yield return null;
                    if (making.status != XRCpuImage.AsyncConversionStatus.Ready) yield break;
                    raw = making.GetData<byte>().ToArray();
                }
                finally { making.Dispose(); }
                Task<byte[]> packing = Task.Run(() =>
                {
                    byte[] upright = RoomSight.Upright(raw, size.x, size.y, shot.turnedCW, out int w, out int h);
                    return ImageConversion.EncodeArrayToJPG(upright, GraphicsFormat.R8G8B8_UNorm, (uint)w, (uint)h, 0, 72);
                });
                while (!packing.IsCompleted) yield return null;
                if (packing.IsFaulted || packing.Result == null) yield break;
                string answer = null;
                long code = 0;
                yield return client.LookAtRoom(packing.Result, (status, text) => { code = status; answer = text; });
                Blind = code == 503 || code == 404;
                if (code == 429) next = Time.unscaledTime + 2f;
                else if (code != 200) next = Time.unscaledTime + (Blind ? BlindSeconds : 5f);
                if (code == 200 && with == cam && cam != null) Take(answer, shot, room.Memory);   // another camera means another world
            }
            finally { busy = false; }
        }

        private void OnDisable() { busy = false; Show(null); }

        /// <summary>Public so tests can feed it what the PC says.</summary>
        public void Take(string answer, RoomSight.Shot shot, RoomMemory memory)
        {
            JArray things;
            try { things = JObject.Parse(answer)["things"] as JArray; }
            catch (Exception) { return; }
            if (things == null) return;
            Looks++;
            foreach (JToken thing in things)
            {
                if (!(thing is JObject o) || !(o["box"] is JArray box) || box.Count != 4 || !RoomSight.TryKind((string)o["kind"], out FeatureKind kind)) continue;
                if (RoomSight.TryLay(memory.Scan.walls, shot, kind, (float)box[0], (float)box[1], (float)box[2], (float)box[3], out RoomFeature found))
                    memory.Spot(found);
            }
        }

        private void LateUpdate() { Show(Scanning && cam != null ? room.Memory.Scan.features : null); }

        /// <summary>Frames with names round everything found, so whoever scans sees what the phone knows.</summary>
        private void Show(List<RoomFeature> features)
        {
            int count = features != null ? Mathf.Min(features.Count, 24) : 0;
            while (frames.Count < count)
            {
                var line = new GameObject("Found").AddComponent<LineRenderer>();
                line.transform.SetParent(transform, false);
                line.material = new Material(Shader.Find("Sprites/Default"));
                line.widthMultiplier = 0.015f;
                line.loop = true;
                line.positionCount = 4;
                frames.Add(line);
                var name = new GameObject("Name").AddComponent<TextMesh>();
                name.transform.SetParent(line.transform, false);
                name.anchor = TextAnchor.LowerCenter;
                name.fontSize = 52;
                name.characterSize = 0.012f;
                names.Add(name);
            }
            for (int i = 0; i < frames.Count; i++)
            {
                if (frames[i] == null) continue;
                frames[i].gameObject.SetActive(i < count);
                if (i >= count) continue;
                RoomFeature one = features[i];
                Vector3 x = one.Right * one.width * 0.5f, y = Vector3.up * one.height * 0.5f, at = one.centre + one.inward * 0.03f;
                frames[i].SetPositions(new[] { at - x - y, at + x - y, at + x + y, at - x + y });
                frames[i].startColor = frames[i].endColor = names[i].color = new Color(0.45f, 1f, 0.6f);
                names[i].text = one.kind.ToString().ToUpperInvariant();
                names[i].transform.SetPositionAndRotation(at + y + one.inward * 0.02f, Quaternion.LookRotation(-one.inward));
            }
        }

        /// <summary>"2 windows, 1 vent, 3 corners"</summary>
        public static string Found(RoomScan scan)
        {
            var words = new List<string>();
            void Add(int n, string one, string many) { if (n > 0) words.Add(n + " " + (n == 1 ? one : many)); }
            int Of(params FeatureKind[] kinds) => scan.features.FindAll(f => Array.IndexOf(kinds, f.kind) >= 0).Count;
            Add(scan.walls.Count, "wall", "walls");
            Add(scan.corners.Count, "corner", "corners");
            Add(Of(FeatureKind.Window, FeatureKind.Curtain), "window", "windows");
            Add(Of(FeatureKind.Door, FeatureKind.Doorway), "door", "doors");
            Add(Of(FeatureKind.Shelf, FeatureKind.Cabinet), "shelf", "shelves");
            Add(Of(FeatureKind.Vent), "vent", "vents");
            Add(Of(FeatureKind.Mirror, FeatureKind.Picture, FeatureKind.Tv, FeatureKind.Switch, FeatureKind.Table), "other thing", "other things");
            return words.Count == 0 ? "" : string.Join(", ", words);
        }
    }
}
