using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>Resources/Bag/bag.json: the linings and handles, and where five items lie in each lining.</summary>
    public sealed class BagKit
    {
        public sealed class Look
        {
            public string id, name;
            public Place[] places; // linings only
        }
        /// <summary>In the lining's own axes: y up, the player at +z. Turned from standing and facing the player; size is the item's longest side.</summary>
        public sealed class Place { public float[] at, turn; public float size; }
        public Look[] insides, handles;

        private static BagKit kit;
        public static BagKit Current
        {
            get
            {
                if (kit != null) return kit;
                var text = Resources.Load<TextAsset>("Bag/bag");
                return kit = text != null ? JsonConvert.DeserializeObject<BagKit>(text.text) : new BagKit
                {
                    insides = new[] { new Look { id = "plain", name = "Plain", places = Array.ConvertAll(new[] { new Vector2(0.82f, -0.25f), new Vector2(0.30f, -0.25f), new Vector2(-0.22f, -0.25f), new Vector2(0.69f, 0.24f), new Vector2(-0.09f, 0.24f) },
                        p => new Place { at = new[] { p.x, 0.15f, p.y }, turn = new[] { -63f, 0f, 0f }, size = 0.42f }) } },
                    handles = new[] { new Look { id = "plain", name = "Plain" } },
                };
            }
        }

        public static int IndexOf(Look[] all, string id) => Mathf.Max(0, Array.FindIndex(all, l => l.id == id));
    }

    /// <summary>
    /// Draws the item in the hand, the bag's handle and the inside of the bag straight into a picture, with the badge's shader, lamp and
    /// shadows. Unity's axes, seen from -z; the picture is 10 units high.
    /// </summary>
    public sealed class BagStage : IDisposable
    {
        public const float High = 10f;
        private const float HandFov = 26f;

        private sealed class Model
        {
            public Mesh[] meshes;
            public Matrix4x4[] at;
            public Texture skin;
            public Color color = Color.white;
            public Bounds box;
            public bool made;
            public Vector4 wear;
            public float wearScale = 1f;
        }
        private struct Piece { public Mesh mesh; public Matrix4x4 at; public MaterialPropertyBlock look; }

        private readonly Material paint;
        private readonly CommandBuffer draw = new CommandBuffer { name = "Bag" };
        private readonly RenderTexture sunMap;
        private readonly Dictionary<string, Model> models = new Dictionary<string, Model>(StringComparer.Ordinal);
        private readonly List<Piece> pieces = new List<Piece>();
        private Matrix4x4 view, lens;

        public BagStage()
        {
            paint = new Material(Shader.Find(BadgeStage.ShaderName)) { hideFlags = HideFlags.DontSave };
            // BadgeStage also uses this shader. Only the bag's own material enables the patina.
            var patina = Resources.Load<Texture2D>("CasePatina");
            if (patina)
            {
                paint.SetTexture("_Patina", patina);
                paint.EnableKeyword("HAUNT_BAG_WEAR");
            }
            RenderTextureFormat deep = SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RFloat) ? RenderTextureFormat.RFloat : RenderTextureFormat.RHalf;
            sunMap = new RenderTexture(1024, 1024, 24, deep) { name = "Bag Lamp", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        }

        public void Dispose()
        {
            foreach (Model m in models.Values) if (m.made) foreach (Mesh mesh in m.meshes) Things.Kill(mesh);
            Things.Kill(paint);
            sunMap.Release(); Things.Kill(sunMap);
            draw.Release();
        }

        public static string HandlePath(string id) => id == "plain" ? "plain-handle" : "Bag/" + id;

        // ------------------------------------------------------------------ the hand

        /// <summary>
        /// The item stands on the left with its lowest quarter under the edge of the screen; the handle hangs in the middle.
        /// raised 0 to 1; pull in picture heights.
        /// </summary>
        public void DrawHand(RenderTexture target, string slug, float raised, Vector2 lean, float time, string handle, float handleX, float pull)
        {
            float wide = High * target.width / target.height;
            pieces.Clear();
            // the item is half in the room's own light
            Vector4 room = Shader.GetGlobalVector("_HauntRoom");
            Color level = Color.Lerp(Color.white, new Color(1f + room.x, 1f + room.y, 1f + room.z), 0.5f);
            Model item = slug != null ? Load("Things/" + slug) : null;
            if (item != null)
            {
                Quaternion rest = Rest(item.box.size);
                Vector3 size = Turned(item.box.size, rest);
                float scale = Mathf.Min(High * 0.94f / (0.75f * size.y), wide * 0.60f / Mathf.Max(size.x, size.z * 0.6f)), tall = size.y * scale;
                float down = (1f - raised) * (1f - raised) * tall;
                var at = new Vector3(-wide * 0.5f + wide * 0.31f + lean.x * 0.9f, -High * 0.5f + tall * 0.25f - down + lean.y * 0.4f - Mathf.Abs(lean.y) * 0.4f, 0f);
                Quaternion sway = Quaternion.Euler(lean.y * 22f + (1f - raised) * 35f, Mathf.Sin(time * 0.55f) * 34f - lean.x * 30f, -lean.x * 16f + Mathf.Sin(time * 0.9f) * 1.2f);
                Add(item, Matrix4x4.TRS(at, sway * rest, Vector3.one * scale), level);
            }
            Model grip = Load(HandlePath(handle));
            if (grip != null)
            {
                float scale = 3.5f / Mathf.Max(0.01f, Mathf.Max(grip.box.size.x, grip.box.size.y * 1.5f)), tall = grip.box.size.y * scale;
                var at = new Vector3((handleX - 0.5f) * wide, -High * 0.5f + tall * 0.36f + pull * High, 0f);
                const float near = 0.7f; // well in front of any item, and as much smaller
                at = at * near + Vector3.back * (High / 2f / Mathf.Tan(HandFov * 0.5f * Mathf.Deg2Rad) * (1f - near));
                Add(grip, Matrix4x4.TRS(at, Quaternion.Euler(-6f, lean.x * 20f, -lean.x * 10f), Vector3.one * scale * near) * Matrix4x4.Translate(-grip.box.center), Color.white);
            }
            Render(target, HandFov, new Vector3(-0.5f, 0.8f, -1f), wide * 0.62f, lean, Color.clear);
        }

        // ------------------------------------------------------------------ the inside

        public struct Laid { public string slug; public int place; public float level; }

        // The bag lies open in front of the player; its light was painted for exactly this eye (kit.py, VIEW).
        private const float InsideFov = 30f, InsideTilt = 27f, InsideHigh = 2.85f; // a little smaller than painted, to clear the papers above
        private static readonly Matrix4x4 InsideAt = Matrix4x4.TRS(new Vector3(-1.9f, -0.3f, 0f), Quaternion.Euler(InsideTilt - 90f, 0f, 0f) * Quaternion.Euler(0f, 180f, 0f), Vector3.one * (High / InsideHigh)) *
            Matrix4x4.Translate(new Vector3(0f, -0.32f, -0.02f));

        /// <summary>Everything in its place. lifted turns large in the middle of the free side, over the dimmed bag.</summary>
        public void DrawInside(RenderTexture target, BagKit.Look inside, List<Laid> laid, string lifted, float rise, float spin, Vector2 lean)
        {
            float wide = High * target.width / target.height;
            pieces.Clear();
            Color dim = Color.white * Mathf.Lerp(1f, 0.3f, lifted != null ? rise : 0f);
            Model lining = Load(inside.id == "plain" ? "plain-inside" : "Bag/" + inside.id);
            if (lining != null) Add(lining, InsideAt, dim * (lining.made ? 1f : 1.8f)); // the light in its picture is painted: undo what the lamp takes off
            foreach (Laid l in laid)
            {
                Model item = Load("Things/" + l.slug);
                if (item == null) continue;
                BagKit.Place place = PlaceOf(inside, l.place);
                Vector3 size = item.box.size;
                bool lying = size.y < 0.35f * Mathf.Max(size.x, size.z), edge = !lying && size.x < 0.35f * size.z; // its broad side goes to the player
                Quaternion turn = Quaternion.Euler(place.turn[0], place.turn[1], place.turn[2]) * Quaternion.Euler(lying ? 90f : 0f, edge ? -90f : 0f, 0f);
                Add(item, InsideAt * Matrix4x4.TRS(At(place), turn, Vector3.one * (place.size / Mathf.Max(size.x, Mathf.Max(size.y, size.z)))) * Matrix4x4.Translate(-item.box.center), dim * l.level);
            }
            Model shown = lifted == null ? null : Load(lifted);
            if (shown != null)
            {
                float s = 6.6f / shown.box.size.magnitude * Mathf.Lerp(0.5f, 1f, rise);
                Quaternion turn = Quaternion.Euler(-10f + lean.y * 15f, spin, 0f) * Rest(shown.box.size);
                Add(shown, Matrix4x4.TRS(new Vector3(wide * (LiftedX - 0.5f), 0.2f, -5f), turn, Vector3.one * s) * Matrix4x4.Translate(-shown.box.center), Color.white);
            }
            Render(target, InsideFov, new Vector3(-0.55f, 0.75f, -1f), wide * 0.6f, lean, new Color(0.03f, 0.022f, 0.018f, 1f));
        }

        public const float LiftedX = 0.34f;

        private static Vector3 At(BagKit.Place p) => new Vector3(p.at[0], p.at[1], p.at[2]);

        private static BagKit.Place PlaceOf(BagKit.Look inside, int index)
        {
            BagKit.Place[] all = inside.places;
            if (index < all.Length) return all[index];
            // Karen's sixth place: in the middle, on top of the rest
            Vector3 middle = Vector3.zero;
            foreach (BagKit.Place p in all) middle += At(p) / all.Length;
            return new BagKit.Place { at = new[] { middle.x, middle.y + 0.2f, middle.z }, turn = new[] { -63f, 0f, 0f }, size = 0.42f };
        }

        /// <summary>Where a place shows in a picture of this shape, 0 to 1 from the bottom left.</summary>
        public static Rect AreaOf(BagKit.Look inside, int index, float aspect)
        {
            BagKit.Place p = PlaceOf(inside, index);
            Vector3 at = InsideAt.MultiplyPoint3x4(At(p));
            float far = High / 2f / Mathf.Tan(InsideFov * 0.5f * Mathf.Deg2Rad), near = far / (far + at.z), half = p.size * High / InsideHigh * near / 2f;
            Vector2 middle = new Vector2(at.x, at.y) * near;
            return Rect.MinMaxRect((middle.x - half) / High / aspect + 0.5f, (middle.y - half) / High + 0.5f, (middle.x + half) / High / aspect + 0.5f, (middle.y + half) / High + 0.5f);
        }

        // ------------------------------------------------------------------ drawing

        private void Render(RenderTexture target, float fov, Vector3 toLamp, float reach, Vector2 lean, Color ground)
        {
            float far = High / 2f / Mathf.Tan(fov * 0.5f * Mathf.Deg2Rad);
            view = Matrix4x4.Scale(new Vector3(1f, 1f, -1f)) * Matrix4x4.Translate(new Vector3(0f, 0f, far));
            lens = Matrix4x4.Perspective(fov, target.width / (float)target.height, 2f, far + 30f);
            toLamp.Normalize();
            Vector3 lamp = toLamp * 40f, right = Vector3.Cross(Vector3.up, toLamp).normalized, up = Vector3.Cross(toLamp, right);
            var sunView = Matrix4x4.identity;
            sunView.SetRow(0, Row(right, lamp)); sunView.SetRow(1, Row(up, lamp)); sunView.SetRow(2, Row(toLamp, lamp));
            Matrix4x4 clip = GL.GetGPUProjectionMatrix(Matrix4x4.Ortho(-reach, reach, -reach, reach, 1f, 90f), true) * sunView, from = sunView;
            from.SetRow(0, sunView.GetRow(0) / (2f * reach) + new Vector4(0f, 0f, 0f, 0.5f));
            from.SetRow(1, sunView.GetRow(1) / (2f * reach) + new Vector4(0f, 0f, 0f, 0.5f));
            from.SetRow(2, -sunView.GetRow(2));
            paint.SetMatrix("_SunClip", clip); paint.SetMatrix("_SunFrom", from);
            paint.SetTexture("_SunMap", sunMap); paint.SetFloat("_SunTexel", 1f / 1024f); paint.SetVector("_SunAt", toLamp);
            paint.SetMatrix("_Studio", Matrix4x4.Scale(new Vector3(1f, 1f, -1f)) * Matrix4x4.Rotate(Quaternion.Euler(lean.y * 60f, lean.x * 90f, 0f)));
            paint.SetVector("_Eye", new Vector4(0f, 0f, -far, High / 2f));

            draw.Clear();
            draw.SetRenderTarget(sunMap);
            draw.ClearRenderTarget(true, true, new Color(9999f, 0f, 0f, 0f));
            foreach (Piece p in pieces) draw.DrawMesh(p.mesh, p.at, paint, 0, 2, p.look);
            draw.SetRenderTarget(target);
            draw.ClearRenderTarget(true, true, ground);
            draw.SetViewProjectionMatrices(view, lens);
            foreach (Piece p in pieces) draw.DrawMesh(p.mesh, p.at, paint, 0, 0, p.look);
            Graphics.ExecuteCommandBuffer(draw);
        }

        private static Vector4 Row(Vector3 axis, Vector3 origin) => new Vector4(axis.x, axis.y, axis.z, -Vector3.Dot(axis, origin));

        private void Add(Model model, Matrix4x4 at, Color level)
        {
            var look = new MaterialPropertyBlock();
            look.SetTexture("_MainTex", model.skin);
            look.SetVector("_ItemWear", model.wear);
            look.SetFloat("_WearScale", model.wearScale);
            look.SetVector("_Color", model.color * level);
            look.SetFloat("_Metal", 0f); look.SetFloat("_Rough", 0.85f); look.SetFloat("_Spec", 0.35f * level.r); // these skins have their shine painted in; more turns every facet into a mirror
            for (int i = 0; i < model.meshes.Length; i++) pieces.Add(new Piece { mesh = model.meshes[i], at = at * model.at[i], look = look });
        }

        // ------------------------------------------------------------------ models

        /// <summary>The same view the small pictures use: flat things turn their broad side to the eye.</summary>
        private static Quaternion Rest(Vector3 size)
        {
            bool lying = size.y < 0.35f * Mathf.Min(1f, Mathf.Max(size.x, size.z)), edge = !lying && size.x < 0.35f * size.z;
            return Quaternion.Euler(lying ? -55f : 0f, 0f, 0f) * Quaternion.Euler(0f, edge ? 110f : 200f, 0f);
        }

        private static Vector3 Turned(Vector3 size, Quaternion by)
        {
            Vector3 x = by * new Vector3(size.x, 0f, 0f), y = by * new Vector3(0f, size.y, 0f), z = by * new Vector3(0f, 0f, size.z);
            return new Vector3(Mathf.Abs(x.x) + Mathf.Abs(y.x) + Mathf.Abs(z.x), Mathf.Abs(x.y) + Mathf.Abs(y.y) + Mathf.Abs(z.y), Mathf.Abs(x.z) + Mathf.Abs(y.z) + Mathf.Abs(z.z));
        }

        private Model Load(string path)
        {
            if (models.TryGetValue(path, out Model model)) return model;
            if (path == "plain-inside")
            {
                model = Boxes(new Color(0.12f, 0.05f, 0.035f), new Bounds(new Vector3(0f, 0f, 0.05f), new Vector3(2.5f, 1.15f, 0.1f)), new Bounds(new Vector3(0f, 0.53f, -0.1f), new Vector3(2.5f, 0.06f, 0.4f)),
                    new Bounds(new Vector3(0f, -0.52f, -0.1f), new Vector3(2.5f, 0.06f, 0.4f)), new Bounds(new Vector3(-1.1f, 0f, -0.1f), new Vector3(0.06f, 1.1f, 0.4f)), new Bounds(new Vector3(0.5f, 0f, -0.05f), new Vector3(0.04f, 1.1f, 0.3f)),
                    new Bounds(new Vector3(-0.3f, 0f, -0.05f), new Vector3(1.6f, 0.03f, 0.2f)), new Bounds(new Vector3(-0.56f, 0.25f, -0.05f), new Vector3(0.03f, 0.5f, 0.2f)), new Bounds(new Vector3(-0.04f, 0.25f, -0.05f), new Vector3(0.03f, 0.5f, 0.2f)),
                    new Bounds(new Vector3(-0.3f, -0.25f, -0.05f), new Vector3(0.03f, 0.5f, 0.2f)));
                model.at[0] = Matrix4x4.Rotate(Quaternion.Euler(0f, 180f, 0f) * Quaternion.Euler(90f, 0f, 0f)); // drawn upright, lies down
            }
            else if (path == "plain-handle")
                model = Boxes(new Color(0.16f, 0.07f, 0.04f), new Bounds(new Vector3(0f, 0.25f, 0f), new Vector3(1f, 0.16f, 0.16f)), new Bounds(new Vector3(-0.42f, -0.1f, 0f), new Vector3(0.12f, 0.6f, 0.1f)), new Bounds(new Vector3(0.42f, -0.1f, 0f), new Vector3(0.12f, 0.6f, 0.1f)));
            else
            {
                var prefab = Resources.Load<GameObject>(path);
                if (prefab == null) { Debug.LogWarning("[Bag] no model for " + path); return models[path] = null; }
                MeshFilter[] parts = prefab.GetComponentsInChildren<MeshFilter>(true);
                model = new Model { meshes = Array.ConvertAll(parts, p => p.sharedMesh), at = Array.ConvertAll(parts, p => p.transform.localToWorldMatrix), skin = Resources.Load<Texture2D>(path + "-skin") ?? Texture2D.whiteTexture };
                for (int i = 0; i < parts.Length; i++)
                    for (int c = 0; c < 8; c++)
                    {
                        Bounds b = model.meshes[i].bounds;
                        Vector3 corner = model.at[i].MultiplyPoint3x4(b.center + Vector3.Scale(b.extents, new Vector3((c & 1) * 2 - 1, (c & 2) - 1, (c >> 1 & 2) - 1)));
                        if (i + c == 0) model.box = new Bounds(corner, Vector3.zero); else model.box.Encapsulate(corner);
                    }
            }
            // A lifted handle or item reuses the same mesh-local coordinates as it did at rest.
            // Things are already unit sized. The lining and grip models have independent scales.
            if (path.StartsWith("Things/", StringComparison.Ordinal))
                model.wear = ItemWear.For(path.Substring("Things/".Length));
            else if (!model.made)
            {
                model.wear = ItemWear.Bag(path.Substring("Bag/".Length));
                var size = model.box.size;
                model.wearScale = 1f / Mathf.Max(.001f, Mathf.Max(size.x, Mathf.Max(size.y, size.z)));
            }
            return models[path] = model;
        }

        /// <summary>Plain stand-in until Resources/Bag has the real ones.</summary>
        private static Model Boxes(Color color, params Bounds[] boxes)
        {
            var points = new List<Vector3>();
            var faces = new List<int>();
            var all = boxes[0];
            foreach (Bounds b in boxes)
            {
                all.Encapsulate(b);
                for (int axis = 0; axis < 3; axis++)
                    for (int end = -1; end <= 1; end += 2)
                    {
                        int n = points.Count;
                        for (int c = 0; c < 4; c++)
                        {
                            Vector3 p = default;
                            p[axis] = end; p[(axis + 1) % 3] = c == 1 || c == 2 ? 1f : -1f; p[(axis + 2) % 3] = c > 1 ? 1f : -1f;
                            points.Add(b.center + Vector3.Scale(b.extents, p));
                        }
                        faces.AddRange(new[] { n, n + 1, n + 2, n, n + 2, n + 3 });
                    }
            }
            var mesh = new Mesh { hideFlags = HideFlags.DontSave, vertices = points.ToArray(), triangles = faces.ToArray() };
            mesh.RecalculateNormals();
            return new Model { meshes = new[] { mesh }, at = new[] { Matrix4x4.identity }, skin = Texture2D.whiteTexture, color = color, box = all, made = true };
        }
    }
}
