using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>One axis of the hanging chain (cord, clip, card), in radians from straight down. Same numbers as the web badge.</summary>
    public sealed class BadgeSway
    {
        private static readonly float[] Stiff = { 17f, 60f, 24f }, Damp = { 1.1f, 1.9f, 1.15f }, Tug = { 9f, 34f, 26f }; // the clip is light and quick
        public readonly float[] at = new float[3], speed = new float[3];
        private readonly float[] push = new float[3];

        public void Step(float dt, float pull)
        {
            int n = Mathf.Max(1, Mathf.CeilToInt(dt * 240f));
            for (float h = dt / n; n-- > 0;)
            {
                for (int i = 0; i < 3; i++)
                    push[i] = -Stiff[i] * (at[i] - pull) - Damp[i] * speed[i] + (i > 0 ? Tug[i] * (at[i - 1] - at[i]) : 0f) + (i < 2 ? Tug[i] * (at[i + 1] - at[i]) : 0f);
                for (int i = 0; i < 3; i++) { speed[i] += push[i] * h; at[i] = Mathf.Clamp(at[i] + speed[i] * h, -0.9f, 0.9f); }
            }
        }

        /// <summary>The way down in the phone's own axes; (almost) zero without a sensor.</summary>
        public static Vector3 Gravity() => SystemInfo.supportsGyroscope && Input.gyro.gravity.sqrMagnitude > 0.1f ? Input.gyro.gravity : Input.acceleration;

        /// <summary>Where gravity points on the screen: x to the right, y into the glass.</summary>
        public static Vector2 Lean(Vector3 gravity)
        {
            gravity.Normalize();
            return new Vector2(Mathf.Asin(Mathf.Clamp(gravity.x, -1f, 1f)), Mathf.Asin(Mathf.Clamp(-gravity.z, -1f, 1f)));
        }

        /// <summary>A quick sideways stroke flips; a slow one only swings. Distances in screen heights.</summary>
        public static bool IsSwipe(Vector2 moved, float seconds) => seconds < 0.38f && Mathf.Abs(moved.x) > 0.05f && Mathf.Abs(moved.x) > 1.5f * Mathf.Abs(moved.y);
    }

    /// <summary>
    /// The hanging badge in 3D: cord, carabiner, steel link and card in front of a board. It is drawn straight into a picture with its own
    /// matrices, so no camera, layer or room effect touches it. 1 unit = 100 pixels of the card art; x right, y up, z toward the eye.
    /// </summary>
    public sealed class BadgeStage : IDisposable
    {
        public const string ShaderName = "Hidden/Haunt/Badge";
        public const int ClipCount = 30;
        public const float W = 15f, H = 22f;
        private const float HoleY = 2.9f, Hole = 0.56f, Thick = 0.17f, BoardScale = 0.016f, Wire = 0.105f, Cord = 0.13f, Loop = 1.9f, Drop = 0.62f, Fov = 26f;

        public sealed class Clip { public string name; public float turn; public float[] top, eye; public bool split; }
        private struct Piece { public Mesh mesh; public Matrix4x4 at; public MaterialPropertyBlock look; }

        private static Clip[] clips;
        public static Clip[] Clips => clips ?? (clips = JsonConvert.DeserializeObject<Clip[]>(Resources.Load<TextAsset>("Badge/clips").text));

        public readonly BadgeSway swayX = new BadgeSway(), swayZ = new BadgeSway();
        /// <summary>Where the phone's own tilt pulls, and where a finger pulls while it holds the badge.</summary>
        public Vector2 tilt;
        public Vector2? hand;
        /// <summary>Card pixels (from the top left) of the part being changed.</summary>
        public Rect pick;

        private readonly Material paint;
        private readonly CommandBuffer draw = new CommandBuffer { name = "Badge" };
        private readonly RenderTexture sunMap;
        private readonly List<Mesh> made = new List<Mesh>();
        private readonly List<Piece> pieces = new List<Piece>();
        private readonly Mesh wall, front, back, navyEdge, goldEdge, grommet, link, cordLoop, crimp, cord;
        private readonly Mesh[] clipMesh = new Mesh[2];
        private readonly MaterialPropertyBlock wallLook = new MaterialPropertyBlock(), frontLook, backLook, navy, gold, brass, steel, rope, clipLook;
        private readonly Texture2D weave;
        private Vector2 pull;
        private float yaw, yawSpeed, top, cordLong, hang, high, far, time;
        private int side;
        private Matrix4x4 cardAt, view, lens;

        public int ClipIndex { get; private set; } = -1;
        public bool BackShown => (side & 1) != 0;

        public BadgeStage(Texture frontPrint, Texture backPrint)
        {
            paint = new Material(Shader.Find(ShaderName)) { hideFlags = HideFlags.DontSave };
            RenderTextureFormat deep = SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RFloat) ? RenderTextureFormat.RFloat : RenderTextureFormat.RHalf;
            sunMap = new RenderTexture(1024, 1365, 24, deep) { name = "Badge Lamp", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };

            weave = new Texture2D(32, 32, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat, hideFlags = HideFlags.DontSave };
            for (int y = 0; y < 32; y++)
                for (int x = 0; x < 32; x++)
                    weave.SetPixel(x, y, (x + 32 - y) % 32 < 4 ? new Color(0.76f, 0.63f, 0.36f) : (x + y) % 16 < 5 ? new Color(0.05f, 0.11f, 0.22f) : new Color(0.12f, 0.21f, 0.37f));
            weave.Apply();

            frontLook = Look(frontPrint, Color.white, 0.55f, 0.9f, 1.35f); frontLook.SetTexture("_Foil", Resources.Load<Texture2D>("Badge/front-foil")); frontLook.SetFloat("_Card", 1f);
            backLook = Look(backPrint, Color.white, 0.55f, 0.9f, 1.35f); backLook.SetTexture("_Foil", Resources.Load<Texture2D>("Badge/back-foil")); backLook.SetFloat("_Card", 1f);
            navy = Look(null, new Color(0.010f, 0.024f, 0.07f), 0f, 0.5f, 0.6f);
            gold = Look(null, new Color(0.58f, 0.38f, 0.12f), 0.8f, 0.4f, 1f);
            brass = Look(null, new Color(0.62f, 0.42f, 0.15f), 0.9f, 0.26f, 1.6f);
            steel = Look(null, new Color(0.55f, 0.54f, 0.51f), 0.75f, 0.26f, 1.8f);
            rope = Look(weave, Color.white, 0f, 0.85f, 0.3f);
            clipLook = Look(null, new Color(1.0f, 0.95f, 0.87f), 0.55f, 0.34f, 1.9f); clipLook.SetFloat("_Bump", 0.035f);

            wall = Grid(2, 2, (u, v) => new Vector3(u - 0.5f, v - 0.5f, 0f) * 160f);
            front = Face(1f); back = Face(-1f);
            float z0 = -Thick / 2f, a = Thick * 0.36f, b = Thick * 0.28f;
            navyEdge = Keep(Join(Band(z0, z0 + a), Band(z0 + a + b, -z0)));
            goldEdge = Band(z0 + a, z0 + a + b);
            Vector2[] roll = { new Vector2(Hole, -.13f), new Vector2(Hole + .05f, -.17f), new Vector2(Hole + .17f, -.175f), new Vector2(Hole + .29f, -.13f), new Vector2(Hole + .33f, -.085f), new Vector2(Hole + .33f, .085f), new Vector2(Hole + .29f, .13f), new Vector2(Hole + .17f, .175f), new Vector2(Hole + .05f, .17f), new Vector2(Hole, .13f), new Vector2(Hole, -.13f) };
            grommet = Grid(roll.Length, 65, (u, v) => { Vector2 p = roll[Mathf.RoundToInt(u * (roll.Length - 1))]; float t = v * Mathf.PI * 2f; return new Vector3(p.x * Mathf.Sin(t), p.x * Mathf.Cos(t), p.y); });

            var ring = new List<Vector3>();
            float low = -Drop - (HoleY - Hole) - Wire;
            for (int i = 0; i <= 12; i++) { float t = Mathf.PI * i / 12f; ring.Add(new Vector3(0f, Wire - 0.4f + Mathf.Sin(t) * 0.4f, Mathf.Cos(t) * 0.4f)); }
            for (int i = 0; i <= 12; i++) { float t = Mathf.PI * (1f + i / 12f); ring.Add(new Vector3(0f, low + 0.4f + Mathf.Sin(t) * 0.4f, Mathf.Cos(t) * 0.4f)); }
            ring.Add(ring[0]);
            link = Tube(ring, Wire, 14, true, 1f);

            Vector2[] half = { new Vector2(Loop, .1f), new Vector2(Loop - .5f, .26f), new Vector2(Loop - .95f, .44f), new Vector2(.6f, .44f), new Vector2(.2f, .36f), new Vector2(0f, 0f) };
            var knots = new List<Vector3>();
            foreach (Vector2 p in half) knots.Add(new Vector3(0f, p.x, p.y));
            for (int i = half.Length - 2; i >= 0; i--) knots.Add(new Vector3(0f, half[i].x, -half[i].y));
            cordLoop = Tube(Smooth(knots, 9), Cord, 10, false, 5f);
            crimp = Tube(new List<Vector3> { new Vector3(0f, -.375f, 0f), new Vector3(0f, -.374f, 0f), new Vector3(0f, .374f, 0f), new Vector3(0f, .375f, 0f) }, 0.33f, 28, false, 1f, true);
            cord = Tube(new List<Vector3> { Vector3.zero, new Vector3(0f, 40f, 0f) }, 0.17f, 12, false, 3f);
        }

        public void Dispose()
        {
            foreach (Mesh m in made) Things.Kill(m);
            foreach (Mesh m in clipMesh) Things.Kill(m);
            Things.Kill(paint); Things.Kill(weave);
            sunMap.Release(); Things.Kill(sunMap);
            draw.Release();
        }

        private static MaterialPropertyBlock Look(Texture print, Color color, float metal, float rough, float spec)
        {
            var look = new MaterialPropertyBlock();
            look.SetTexture("_MainTex", print != null ? print : Texture2D.whiteTexture);
            look.SetVector("_Color", color); look.SetFloat("_Metal", metal); look.SetFloat("_Rough", rough); look.SetFloat("_Spec", spec);
            look.SetFloat("_Card", 0f); look.SetFloat("_Bump", 0f); look.SetFloat("_Glow", 0f);
            return look;
        }

        // ------------------------------------------------------------------ carabiners

        public void SetClip(int index, bool touched = false)
        {
            index = Mathf.Clamp(index, 0, ClipCount - 1);
            if (index == ClipIndex) return;
            foreach (Mesh m in clipMesh) Things.Kill(m);
            clipMesh[0] = clipMesh[1] = null;
            Clip clip = Clips[index];
            Mesh[] parts = Load(index);
            for (int i = 0; i < parts.Length; i++) clipMesh[i] = parts[i];
            clipLook.SetTexture("_MainTex", Resources.Load<Texture2D>("Badge/clip-" + (index + 1).ToString("00")));
            ClipIndex = index;
            hang = new Vector2(clip.eye[0] - clip.top[0], clip.eye[1] - clip.top[1]).magnitude * BoardScale;
            if (touched) { swayX.speed[1] += 2.4f; swayZ.speed[1] += 1.6f; swayZ.speed[2] += 0.35f; }
        }

        /// <summary>The meshes tools/things/badge.py packed: 1/128 board pixels, moved so the cord holds the clip at the origin.</summary>
        public static Mesh[] Load(int index)
        {
            Clip clip = Clips[index];
            byte[] raw = Resources.Load<TextAsset>("Badge/clip-" + (index + 1).ToString("00")).bytes;
            var parts = new Mesh[clip.split ? 2 : 1];
            float c = Mathf.Cos(clip.turn), s = Mathf.Sin(clip.turn);
            for (int p = 0, k = 0; p < parts.Length; p++)
            {
                int count = BitConverter.ToInt32(raw, k), corners = BitConverter.ToInt32(raw, k + 4);
                k += 8;
                var points = new Vector3[count];
                var uv = new Vector2[count];
                for (int i = 0; i < count; i++, k += 6)
                {
                    float x = BitConverter.ToInt16(raw, k) / 128f, y = BitConverter.ToInt16(raw, k + 2) / 128f, z = BitConverter.ToInt16(raw, k + 4) / 128f;
                    uv[i] = new Vector2(x / 330f + 0.5f, y / 370f + 0.5f);
                    x -= clip.top[0]; y -= clip.top[1];
                    points[i] = new Vector3(x * c - y * s, x * s + y * c, z) * BoardScale;
                }
                var faces = new int[corners];
                for (int i = 0; i < corners; i++, k += 2) faces[i] = BitConverter.ToUInt16(raw, k);
                parts[p] = new Mesh { name = "Clip " + clip.name, hideFlags = HideFlags.DontSave, vertices = points, uv = uv, triangles = faces };
                parts[p].RecalculateNormals();
            }
            return parts;
        }

        // ------------------------------------------------------------------ movement

        public void Flip(int way)
        {
            side += way;
            swayX.speed[2] += 0.5f; swayZ.speed[2] -= way * 0.5f;
        }

        public void Step(float dt)
        {
            time += dt;
            pull += ((hand ?? tilt) - pull) * Mathf.Min(1f, dt * 14f);
            float idle = hand.HasValue ? 0f : 1f;
            swayX.Step(dt, pull.y + idle * 0.012f * Mathf.Sin(time * 0.83f));
            swayZ.Step(dt, pull.x + idle * 0.014f * Mathf.Sin(time * 0.61f + 1f));
            for (int i = 0; i < 4; i++) { float h = dt / 4f; yawSpeed += ((side * Mathf.PI - yaw) * 46f - yawSpeed * 9.6f) * h; yaw += yawSpeed * h; }
        }

        // ------------------------------------------------------------------ drawing

        private static Quaternion Turn(float radians, Vector3 axis) => Quaternion.AngleAxis(radians * Mathf.Rad2Deg, axis);
        private static Matrix4x4 Hinge(float down, float x, float z) => Matrix4x4.TRS(new Vector3(0f, -down, 0f), Turn(x, Vector3.right) * Turn(z, Vector3.forward), Vector3.one);
        private static Matrix4x4 Spin(float radians) => Matrix4x4.Rotate(Turn(radians, Vector3.up));

        /// <summary>floor: the part of the picture's height the controls cover.</summary>
        public void Draw(RenderTexture target, float floor)
        {
            Frame(target.width, target.height, floor);
            float[] x = swayX.at, z = swayZ.at;
            float lean = z[2] * 0.35f, turned = yaw + lean;
            bool swivel = Clips[ClipIndex].split;
            Matrix4x4 rootAt = Matrix4x4.Translate(new Vector3(0f, top, 0f)) * Hinge(0f, x[0], z[0]);
            Matrix4x4 twist = rootAt * Matrix4x4.Translate(new Vector3(0f, -cordLong, 0f)) * Spin(0.5f + (swivel ? 0f : yaw));
            Matrix4x4 clipAt = rootAt * Hinge(cordLong, x[1] - x[0], z[1] - z[0]);
            Matrix4x4 low = clipAt * Hinge(hang, x[2] - x[1], z[2] - z[1]) * Spin(turned);
            cardAt = low * Matrix4x4.Translate(new Vector3(0f, -Drop, 0f));
            Vector3 middle = cardAt.MultiplyPoint3x4(new Vector3(0f, -H / 2f, 0f));
            float wallZ = -3.2f - Mathf.Abs(Mathf.Sin(turned)) * 7.6f - Mathf.Max(0f, Mathf.Sin(x[2])) * 27f; // the board gives way, so nothing cuts into it

            pieces.Clear();
            Add(front, cardAt, frontLook); Add(back, cardAt, backLook);
            Add(navyEdge, cardAt, navy); Add(goldEdge, cardAt, gold);
            Add(grommet, cardAt * Matrix4x4.Translate(new Vector3(0f, -HoleY, 0f)), brass);
            Add(link, low * Spin(0.42f), steel);
            Add(clipMesh[0], clipAt * Spin(swivel ? lean * 0.3f : turned), clipLook);
            if (clipMesh[1] != null) Add(clipMesh[1], clipAt * Spin(turned), clipLook);
            Add(cordLoop, twist * Matrix4x4.Translate(new Vector3(0f, -Cord, 0f)), rope);
            Add(crimp, twist * Matrix4x4.Translate(new Vector3(0f, Loop + 0.1f, 0f)), brass);
            Add(cord, twist * Matrix4x4.Translate(new Vector3(0f, Loop, 0f)), rope);

            // the lamp: up and to the left, close to the eye
            Vector3 aim = new Vector3(0f, -1f, -2f), lamp = new Vector3(-11f, top + 13f, 34f), toLamp = (lamp - aim).normalized;
            Vector3 right = Vector3.Cross(Vector3.up, toLamp).normalized, up = Vector3.Cross(toLamp, right);
            float wide = 19f, tall = wide * 1365f / 1024f;
            var sunView = Matrix4x4.identity;
            sunView.SetRow(0, Row(right, lamp)); sunView.SetRow(1, Row(up, lamp)); sunView.SetRow(2, Row(toLamp, lamp));
            Matrix4x4 clip = GL.GetGPUProjectionMatrix(Matrix4x4.Ortho(-wide, wide, -tall, tall, 1f, 120f), true) * sunView, from = sunView;
            from.SetRow(0, sunView.GetRow(0) / (2f * wide) + new Vector4(0f, 0f, 0f, 0.5f));
            from.SetRow(1, sunView.GetRow(1) / (2f * tall) + new Vector4(0f, 0f, 0f, 0.5f));
            from.SetRow(2, -sunView.GetRow(2));

            paint.SetMatrix("_SunClip", clip); paint.SetMatrix("_SunFrom", from);
            paint.SetMatrix("_Studio", Matrix4x4.Rotate(Turn(x[2] * 1.5f, Vector3.right) * Turn(yaw * 0.12f + z[2] * 2.4f, Vector3.up) * Turn(z[2] * 0.7f, Vector3.forward)));
            paint.SetTexture("_SunMap", sunMap);
            paint.SetFloat("_SunTexel", 1f / 1024f);
            paint.SetVector("_SunAt", toLamp);
            paint.SetVector("_Eye", new Vector4(0f, 0f, far, high * 0.5f));
            float off = Mathf.Clamp01((middle.z - wallZ - 3f) / 14f);
            paint.SetVector("_Shade", new Vector4(middle.x + 0.5f + off * 0.5f, middle.y - 0.8f - off, z[2], Mathf.Abs(Mathf.Cos(turned))));
            paint.SetFloat("_ShadeDark", 0.42f - off * 0.16f);
            frontLook.SetVector("_Pick", new Vector4(pick.center.x / 1500f, 1f - pick.center.y / 2200f, pick.width / 3000f, pick.height / 4400f));
            frontLook.SetFloat("_Glow", pick.width > 0f ? 0.9f : 0f);

            draw.Clear();
            draw.SetRenderTarget(sunMap);
            draw.ClearRenderTarget(true, true, new Color(9999f, 0f, 0f, 0f));
            foreach (Piece p in pieces) draw.DrawMesh(p.mesh, p.at, paint, 0, 2, p.look);
            draw.SetRenderTarget(target);
            draw.ClearRenderTarget(true, true, Color.black);
            draw.SetViewProjectionMatrices(view, lens);
            foreach (Piece p in pieces) draw.DrawMesh(p.mesh, p.at, paint, 0, 0, p.look);
            draw.DrawMesh(wall, Matrix4x4.Translate(new Vector3(0f, 0f, wallZ)), paint, 0, 1, wallLook);
            Graphics.ExecuteCommandBuffer(draw);
        }

        private void Add(Mesh mesh, Matrix4x4 at, MaterialPropertyBlock look) => pieces.Add(new Piece { mesh = mesh, at = at, look = look });
        private static Vector4 Row(Vector3 axis, Vector3 origin) => new Vector4(axis.x, axis.y, axis.z, -Vector3.Dot(axis, origin));

        /// <summary>The cord comes from the top of the screen; the whole badge ends above the controls.</summary>
        private void Frame(int width, int height, float floor)
        {
            float bar = height * floor, length = hang + Drop + H, unit = Mathf.Min(width * 0.86f / W, (height - bar) / (length + 3.2f));
            high = height / unit;
            top = high / 2f;
            float spare = high - bar / unit - length;
            cordLong = Mathf.Max(Loop + 0.6f, Mathf.Min(spare * 0.7f, spare - 0.5f));
            far = high / 2f / Mathf.Tan(Fov * 0.5f * Mathf.Deg2Rad);
            view = Matrix4x4.Translate(new Vector3(0f, 0f, -far));
            lens = Matrix4x4.Perspective(Fov, width / (float)height, Mathf.Max(1f, far - 45f), far + 60f);
        }

        /// <summary>Card pixels under a point of the picture (0..1 from the bottom left). False beside the card.</summary>
        public bool Hit(Vector2 at, out Vector2 pixel)
        {
            Matrix4x4 back_ = (lens * view * cardAt).inverse;
            Vector3 a = back_.MultiplyPoint(new Vector3(at.x * 2f - 1f, at.y * 2f - 1f, -1f)), b = back_.MultiplyPoint(new Vector3(at.x * 2f - 1f, at.y * 2f - 1f, 1f));
            Vector3 on = Vector3.LerpUnclamped(a, b, a.z / (a.z - b.z));
            pixel = new Vector2(((BackShown ? -on.x : on.x) / W + 0.5f) * 1500f, -on.y / H * 2200f);
            return pixel.x >= 0f && pixel.x <= 1500f && pixel.y >= 0f && pixel.y <= 2200f;
        }

        // ------------------------------------------------------------------ shapes

        private Mesh Keep(Mesh mesh) { mesh.hideFlags = HideFlags.DontSave; made.Add(mesh); return mesh; }

        /// <summary>A sheet of columns x rows points; u runs over the columns.</summary>
        private Mesh Grid(int columns, int rows, Func<float, float, Vector3> point, Func<float, float, Vector2> uv = null, bool smooth = true)
        {
            var points = new Vector3[columns * rows];
            var map = new Vector2[points.Length];
            var faces = new List<int>();
            for (int r = 0; r < rows; r++)
                for (int c = 0; c < columns; c++)
                {
                    float u = c / (columns - 1f), v = r / (rows - 1f);
                    int i = r * columns + c;
                    points[i] = point(u, v);
                    map[i] = uv != null ? uv(u, v) : new Vector2(u, v);
                    if (r + 1 < rows && c + 1 < columns) faces.AddRange(new[] { i, i + 1, i + columns, i + 1, i + columns + 1, i + columns });
                }
            var mesh = new Mesh { vertices = points, uv = map, triangles = faces.ToArray() };
            mesh.RecalculateNormals();
            return Keep(mesh);
        }

        private Mesh Tube(List<Vector3> path, float radius, int sides, bool closed, float weaves, bool capped = false)
        {
            int n = path.Count;
            var along = new float[n];
            for (int i = 1; i < n; i++) along[i] = along[i - 1] + (path[i] - path[i - 1]).magnitude;
            Mesh mesh = Grid(sides + 1, n, (u, v) =>
            {
                int i = Mathf.RoundToInt(v * (n - 1));
                Vector3 a = path[i == 0 ? (closed ? n - 2 : 0) : i - 1], b = path[i == n - 1 ? (closed ? 1 : n - 1) : i + 1], way = (b - a).normalized; // every path lies in the plane x = 0
                Vector3 across = Vector3.Cross(way, Vector3.right);
                float t = u * Mathf.PI * 2f, r = capped && (i == 0 || i == n - 1) ? 0f : radius;
                return path[i] + (Vector3.right * Mathf.Cos(t) + across * Mathf.Sin(t)) * r;
            }, (u, v) => new Vector2(u * 2f, along[Mathf.RoundToInt(v * (n - 1))] * weaves / 2f));
            // the seam: first and last side share one normal
            Vector3[] normals = mesh.normals;
            for (int r = 0; r < n; r++) normals[r * (sides + 1)] = normals[r * (sides + 1) + sides] = (normals[r * (sides + 1)] + normals[r * (sides + 1) + sides]).normalized;
            mesh.normals = normals;
            return mesh;
        }

        private static List<Vector3> Smooth(List<Vector3> knots, int steps)
        {
            var path = new List<Vector3>();
            for (int i = 0; i < knots.Count - 1; i++)
            {
                Vector3 a = knots[Mathf.Max(0, i - 1)], b = knots[i], c = knots[i + 1], d = knots[Mathf.Min(knots.Count - 1, i + 2)];
                for (int k = 0; k < steps; k++)
                {
                    float t = k / (float)steps;
                    path.Add(0.5f * (2f * b + (c - a) * t + (2f * a - 5f * b + 4f * c - d) * t * t + (3f * b - a - 3f * c + d) * t * t * t));
                }
            }
            path.Add(knots[knots.Count - 1]);
            return path;
        }

        /// <summary>Points round the card's outline, seen from the front, measured from the middle of its top edge.</summary>
        private static Vector2 Outline(float t)
        {
            const float r = 0.62f, x = W / 2f - r, y = H - 2f * r, arc = Mathf.PI * r / 2f, all = 4f * arc + 4f * x + 2f * y;
            float s = t * all;
            for (int q = 0; q < 4; q++)
            {
                bool level = q % 2 == 0; // top edge, right, bottom, left
                float side = level ? 2f * x : y;
                Vector2 way = q == 0 ? Vector2.right : q == 1 ? Vector2.down : q == 2 ? Vector2.left : Vector2.up, outw = new Vector2(-way.y, way.x);
                var corner = new Vector2(q == 0 || q == 3 ? -x : x, q == 0 || q == 1 ? -r : -H + r);
                if (s <= side) return corner + outw * r + way * s;
                s -= side;
                if (s <= arc || q == 3) { float a = Mathf.Min(s, arc) / r; return corner + way * side + (outw * Mathf.Cos(a) + way * Mathf.Sin(a)) * r; }
                s -= arc;
            }
            return default;
        }

        private Mesh Face(float to)
        {
            var hole = new Vector2(0f, -HoleY);
            Vector2 At(float u, float v) { Vector2 edge = Outline(v); return u < 0.5f ? hole + (edge - hole).normalized * (Hole + 0.04f) : edge; }
            Mesh mesh = Grid(2, 721, (u, v) => { Vector2 p = At(u, v); return new Vector3(p.x, p.y, to * Thick / 2f); }, (u, v) => { Vector2 p = At(u, v); return new Vector2(to * p.x / W + 0.5f, 1f + p.y / H); });
            var normals = new Vector3[mesh.vertexCount];
            for (int i = 0; i < normals.Length; i++) normals[i] = Vector3.forward * to;
            mesh.normals = normals;
            return mesh;
        }

        private Mesh Band(float z0, float z1) => Grid(2, 721, (u, v) => { Vector2 p = Outline(v); return new Vector3(p.x, p.y, u < 0.5f ? z0 : z1); });

        private static Mesh Join(Mesh a, Mesh b)
        {
            var mesh = new Mesh();
            mesh.CombineMeshes(new[] { new CombineInstance { mesh = a }, new CombineInstance { mesh = b } }, true, false);
            return mesh;
        }
    }
}
