using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt.Bodycam
{
    /// <summary>
    /// What flies off a monster when it is hit, for every style except today's gore: blocks, yarn, paper, ink and so on. One pool of 48
    /// pieces in one mesh, so one draw. No physics, no limbs, no flash. The pieces hop once, shrink and are gone in 1.2 seconds, and they
    /// stand still at ALL-STOP. Goes beside HauntStyle.cs.
    /// </summary>
    public sealed class StyleDebris : MonoBehaviour
    {
        public const string ShaderName = "Hidden/Haunt/Debris";
        private const int Most = 48;
        private const float Life = 1.2f;

        private enum Shape { Block, Sheet, Strand, Bead, Glyph }

        private readonly struct Kind
        {
            public readonly Shape shape;
            public readonly float size, gravity, bounce, shine;
            public readonly int hit, down;       // pieces for a hit, and when it goes down
            public readonly string[] colours;    // used when the monster's own style has no palette
            public Kind(Shape shape, float size, float gravity, float bounce, float shine, int hit, int down, params string[] colours)
            {
                this.shape = shape; this.size = size; this.gravity = gravity; this.bounce = bounce; this.shine = shine;
                this.hit = hit; this.down = down; this.colours = colours;
            }
        }

        // validate-manifests.mjs checks that every reaction of the schema is here, except none and gore_default.
        private static readonly Dictionary<string, Kind> Kinds = new Dictionary<string, Kind>
        {
            ["block_pop"] = new Kind(Shape.Block, 0.060f, 6.0f, 0.45f, 0.10f, 6, 18, "#E79AA6", "#F6DDB4", "#A9D1B2", "#9CC0DC", "#C8B1DC"),
            ["yarn_puff"] = new Kind(Shape.Strand, 0.075f, 1.6f, 0.10f, 0.00f, 8, 24, "#D98F86", "#E3B866", "#8FB58A", "#86AFC9", "#E8DCC4"),
            ["paper_confetti"] = new Kind(Shape.Sheet, 0.050f, 1.3f, 0.00f, 0.00f, 10, 30, "#F4EBDC", "#E8B7A0", "#A9C7B5", "#B8C7E0"),
            ["sparkle_poof"] = new Kind(Shape.Glyph, 0.034f, 0.6f, 0.20f, 0.35f, 8, 24, "#FFE9A8", "#FFD3E2", "#CFEFFF"),
            ["watercolor_bloom"] = new Kind(Shape.Bead, 0.030f, 1.0f, 0.00f, 0.05f, 8, 24, "#7FA8C9", "#C98FA8", "#A9C48A", "#E0C07A"),
            ["pixel_shatter"] = new Kind(Shape.Block, 0.038f, 7.0f, 0.35f, 0.00f, 10, 32, "#8C3B2E", "#5B4A3A", "#A08A5A", "#3A4A3A"),
            ["ink_splash"] = new Kind(Shape.Bead, 0.026f, 8.0f, 0.00f, 0.25f, 10, 30, "#0C0C10", "#1B1B22", "#2A2A30"),
            ["wire_fray"] = new Kind(Shape.Strand, 0.090f, 5.0f, 0.25f, 0.55f, 8, 22, "#7A4A30", "#5B5550", "#8C7F75"),
            ["glyph_scatter"] = new Kind(Shape.Glyph, 0.045f, 2.0f, 0.10f, 0.00f, 10, 30, "#8CFFB0", "#C9FFD9", "#2E8B57"),
            ["ferro_splat"] = new Kind(Shape.Bead, 0.032f, 7.5f, 0.05f, 0.90f, 9, 26, "#08080A", "#121216"),
            ["mercury_beads"] = new Kind(Shape.Bead, 0.030f, 7.0f, 0.50f, 1.00f, 9, 26, "#9AA3AA", "#C2CAD0", "#6E777E"),
            ["gel_burst"] = new Kind(Shape.Bead, 0.038f, 3.5f, 0.30f, 0.60f, 9, 26, "#39D353", "#2FB6C9", "#C94FB0"),
            ["paint_dab"] = new Kind(Shape.Sheet, 0.048f, 5.5f, 0.00f, 0.30f, 9, 26, "#7A2F2A", "#C08A3E", "#3F5B4A", "#2C3A55"),
        };

        private struct Piece { public Vector3 at, speed, axis; public float age, spin, size, floor; public Color32 colour; public Kind kind; public bool hopped; }

        private static StyleDebris only;
        private readonly Piece[] pieces = new Piece[Most];
        private int alive;
        private float nextPop;
        private Mesh mesh;
        private Material material;
        private readonly List<Vector3> points = new List<Vector3>(), normals = new List<Vector3>();
        private readonly List<Color32> colours = new List<Color32>();
        private readonly List<int> corners = new List<int>();

        public static int Alive => only == null ? 0 : only.alive;

        /// <summary>
        /// A monster lost health. Does nothing for none and gore_default, on a hot phone, or while the game stands still.
        /// </summary>
        /// <param name="at">Middle of its body.</param>
        /// <param name="toward">From the monster to the player: pieces fly past the sides, not into the player's face.</param>
        /// <param name="down">It was beaten, not only hit.</param>
        public static void Pop(Vector3 at, float floorY, Vector3 toward, float height, bool down)
        {
            string name = HauntStyle.HitReaction;
            if (HauntStyle.Paused || HauntStyle.LowPower || !Kinds.TryGetValue(name, out Kind kind)) return;
            if (only == null)
            {
                Shader shader = Shader.Find(ShaderName);
                if (shader == null) { Debug.LogWarning("[StyleDebris] " + ShaderName + " is not in this build. See Editor/UrpP3AssetSetup.cs"); return; }
                only = new GameObject("StyleDebris", typeof(MeshFilter), typeof(MeshRenderer)) { layer = 2 }.AddComponent<StyleDebris>();
                only.mesh = new Mesh { name = "StyleDebris" };
                only.mesh.MarkDynamic();
                only.material = new Material(shader);
                only.GetComponent<MeshFilter>().sharedMesh = only.mesh;
                var r = only.GetComponent<MeshRenderer>();
                r.sharedMaterial = only.material;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            only.Throw(kind, name, at, floorY, toward, height, down);
        }

        /// <summary>Another room or another style: nothing left in the air.</summary>
        public static void Clear() { if (only != null) { only.alive = 0; only.Draw(); } }

        private void Throw(Kind kind, string name, Vector3 at, float floorY, Vector3 toward, float height, bool down)
        {
            if (!down && Time.unscaledTime < nextPop) return;    // three puffs a second at most
            nextPop = Time.unscaledTime + 0.34f;
            JToken s = HauntStyle.Current?["monsterStyle"], block = s?["toyBlock"];
            var own = (name == "block_pop" ? block?["palette"] : name == "paper_confetti" ? s?["origami"]?["palette"] : name == "yarn_puff" ? s?["skinDye"]?["palette"] : null) as JArray;
            int count = !down ? kind.hit : name == "block_pop" && block?["debrisPieces"] != null ? (int)block["debrisPieces"] : kind.down;
            float scale = Mathf.Clamp(height / 1.9f, 0.45f, 1.2f);
            toward.y = 0f;
            Vector3 side = toward.sqrMagnitude < 1e-4f ? Vector3.right : Vector3.Cross(Vector3.up, toward.normalized);
            for (int i = 0; i < count && alive < Most; i++)
            {
                float way = Random.Range(-1f, 1f);
                pieces[alive++] = new Piece
                {
                    at = at + Random.insideUnitSphere * (0.16f * height),
                    speed = (side * Mathf.Sign(way) * (0.5f + Mathf.Abs(way)) + Vector3.up * Random.Range(0.6f, 1.8f) - toward.normalized * Random.Range(0f, 0.6f)) * (0.7f + 0.3f * scale),
                    axis = Random.onUnitSphere, spin = Random.Range(120f, 420f), age = Random.Range(0f, 0.12f),
                    size = kind.size * scale * Random.Range(0.75f, 1.25f), floor = floorY, kind = kind,
                    colour = own != null && own.Count > 0 ? HauntStyle.Hex(own[Random.Range(0, own.Count)]) : HauntStyle.Hex(kind.colours[Random.Range(0, kind.colours.Length)]),
                };
                pieces[alive - 1].colour.a = (byte)(kind.shine * 255f);
            }
        }

        private void LateUpdate() { if (!HauntStyle.Paused) Advance(Time.unscaledDeltaTime); }

        /// <summary>Public so that a test can run it without a frame loop.</summary>
        public static void Step(float dt) { if (only != null && !HauntStyle.Paused) only.Advance(dt); }

        private void Advance(float dt)
        {
            if (alive == 0) return;
            dt = Mathf.Min(dt, 0.05f);
            for (int i = alive - 1; i >= 0; i--)
            {
                ref Piece p = ref pieces[i];
                p.age += dt;
                if (p.age >= Life) { pieces[i] = pieces[--alive]; continue; }
                p.speed.y -= p.kind.gravity * dt;
                p.speed *= Mathf.Exp(-dt * (p.kind.gravity < 2.5f ? 2.2f : 0.6f));      // light things float
                p.at += p.speed * dt;
                if (p.at.y < p.floor + p.size * 0.5f)
                {
                    p.at.y = p.floor + p.size * 0.5f;
                    p.speed = p.hopped ? Vector3.zero : new Vector3(p.speed.x * 0.5f, -p.speed.y * p.kind.bounce, p.speed.z * 0.5f);
                    p.spin *= p.hopped ? 0f : 0.4f;
                    p.hopped = true;
                }
            }
            Draw();
        }

        private void Draw()
        {
            points.Clear(); normals.Clear(); colours.Clear(); corners.Clear();
            for (int i = 0; i < alive; i++)
            {
                Piece p = pieces[i];
                float left = Mathf.Clamp01((Life - p.age) / 0.45f);
                Build(p, Matrix4x4.TRS(p.at, Quaternion.AngleAxis(p.spin * p.age, p.axis), Vector3.one * (p.size * left)));
            }
            mesh.Clear();
            mesh.SetVertices(points); mesh.SetNormals(normals); mesh.SetColors(colours); mesh.SetTriangles(corners, 0);
        }

        private static readonly Vector3[] Ways = { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back };

        private void Build(in Piece p, Matrix4x4 m)
        {
            switch (p.kind.shape)
            {
                case Shape.Block: Box(p, m, Vector3.zero, Vector3.one * 0.5f); break;
                case Shape.Glyph: Box(p, m, Vector3.zero, new Vector3(0.5f, 0.10f, 0.08f)); Box(p, m, Vector3.zero, new Vector3(0.10f, 0.5f, 0.08f)); break;
                case Shape.Sheet:   // folded once
                    Quad(p, m, new Vector3(-0.5f, 0.12f, -0.35f), new Vector3(0, 0, 0.7f), new Vector3(0.5f, -0.12f, 0));
                    Quad(p, m, new Vector3(0, 0, -0.35f), new Vector3(0, 0, 0.7f), new Vector3(0.5f, 0.12f, 0));
                    break;
                case Shape.Strand:  // a bent thread
                    for (int k = 0; k < 4; k++)
                    {
                        float a = k * 0.8f, b = a + 0.8f;
                        Vector3 from = new Vector3(k * 0.25f - 0.5f, Mathf.Sin(a) * 0.22f, Mathf.Cos(a) * 0.15f), to = new Vector3(k * 0.25f - 0.25f, Mathf.Sin(b) * 0.22f, Mathf.Cos(b) * 0.15f);
                        Quad(p, m, from - Vector3.up * 0.04f, Vector3.up * 0.08f, to - from);
                        Quad(p, m, from - Vector3.forward * 0.04f, Vector3.forward * 0.08f, to - from);
                    }
                    break;
                case Shape.Bead:    // an octahedron with round normals
                {
                    int at = points.Count;
                    foreach (Vector3 way in Ways) Add(p, m, way * 0.5f, way);
                    for (int x = 0; x < 2; x++) for (int y = 2; y < 4; y++) for (int z = 4; z < 6; z++) { corners.Add(at + x); corners.Add(at + y); corners.Add(at + z); }
                    break;
                }
            }
        }

        private void Box(in Piece p, Matrix4x4 m, Vector3 mid, Vector3 half)
        {
            foreach (Vector3 way in Ways)
            {
                Vector3 u = way.y != 0f ? Vector3.right : Vector3.up, v = Vector3.Cross(way, u);
                Quad(p, m, mid + Vector3.Scale(way - u - v, half), Vector3.Scale(u, half) * 2f, Vector3.Scale(v, half) * 2f);
            }
        }

        // The shader draws both sides and turns the normal to the eye, so winding does not matter.
        private void Quad(in Piece p, Matrix4x4 m, Vector3 at, Vector3 u, Vector3 v)
        {
            int first = points.Count;
            Vector3 n = Vector3.Cross(u, v);
            Add(p, m, at, n); Add(p, m, at + u, n); Add(p, m, at + u + v, n); Add(p, m, at + v, n);
            corners.Add(first); corners.Add(first + 1); corners.Add(first + 2); corners.Add(first); corners.Add(first + 2); corners.Add(first + 3);
        }

        private void Add(in Piece p, Matrix4x4 m, Vector3 at, Vector3 n)
        {
            points.Add(m.MultiplyPoint3x4(at)); normals.Add(m.MultiplyVector(n).normalized); colours.Add(p.colour);
        }

        private void OnDestroy() { Destroy(mesh); Destroy(material); if (only == this) only = null; }
    }
}
