using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Haunt.VisualSuite
{
    internal sealed class WizardVisuals : IDisposable
    {
        internal static readonly Color Cyan = new Color(.11f, .88f, 1.45f);
        internal static readonly Color Violet = new Color(.72f, .26f, 1.25f);
        internal static readonly Color Gold = new Color(1.28f, .76f, .26f);
        private static readonly int Tint = Shader.PropertyToID("_Tint");
        private static readonly int BaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int Fade = Shader.PropertyToID("_Fade");
        private static readonly int Effect = Shader.PropertyToID("_Effect");
        private static readonly int Clock = Shader.PropertyToID("_Clock");
        private readonly Material solid;
        private readonly Material outline;
        private readonly Material energy;
        private readonly MaterialPropertyBlock properties = new MaterialPropertyBlock();
        private readonly List<Mesh> meshes = new List<Mesh>();
        private readonly List<Transient> transients = new List<Transient>();
        private readonly Mesh cube;
        private readonly Mesh gem;
        private readonly Mesh rock;
        private readonly Mesh quad;
        private readonly Mesh sleeve, trim;

        private enum Motion { Expand, Spark, Fade }

        private sealed class Transient
        {
            public MeshRenderer Renderer;
            public Vector3 Size, Origin, Velocity;
            public float Born, Duration, Delay, Style;
            public Color Color;
            public Motion Movement;
        }

        public WizardVisuals()
        {
            Shader solidShader = Resources.Load<Shader>("WizardSolid");
            Shader energyShader = Resources.Load<Shader>("WizardEnergy");
            Shader fallback = Shader.Find("Universal Render Pipeline/Unlit");
            if (!fallback)
                fallback = Shader.Find("Unlit/Color");
            solid = MakeMaterial(solidShader && solidShader.isSupported ? solidShader : fallback, "Wizard cel surface");
            outline = MakeMaterial(solidShader && solidShader.isSupported ? solidShader : fallback, "Wizard dark outline");
            outline.SetFloat("_Cull", (float)CullMode.Front);
            energy = MakeMaterial(energyShader && energyShader.isSupported ? energyShader : fallback, "Wizard local-clock energy");
            cube = CreateBox();
            gem = CreateStone("Wizard beveled crystal", false);
            rock = CreateStone("Wizard fractured basalt", true);
            quad = CreateQuad();
            sleeve = Profile("Tailored glove", new[] {
                new Vector2(0,-.5f),new Vector2(.34f,-.45f),new Vector2(.48f,-.32f),
                new Vector2(.5f,.22f),new Vector2(.395f,.43f),new Vector2(.16f,.5f),new Vector2(0,.5f)
            });
            trim = Profile("Cast metal ferrule", new[] {
                new Vector2(.33f,-.42f),new Vector2(.45f,-.5f),new Vector2(.5f,-.39f),
                new Vector2(.5f,.39f),new Vector2(.45f,.5f),new Vector2(.33f,.42f),new Vector2(.33f,-.42f)
            });
        }

        public Transform Group(string name, Transform parent)
        {
            var group = new GameObject(name).transform;
            group.SetParent(parent, false);
            return group;
        }

        public MeshRenderer Solid(string name, Transform parent, Vector3 position, Vector3 size, Color color,
            bool outlineEnabled = true, bool bevel = false, bool stone = false)
        {
            return Sculpted(name, parent, stone ? rock : bevel ? gem : cube, position, size, color, outlineEnabled);
        }

        public MeshRenderer GlovePart(string name, Transform parent, Vector3 position, Vector3 size, Color color,
            bool outlineEnabled = true, bool ring = false)
        {
            return Sculpted(name, parent, ring ? trim : sleeve, position, size, color, outlineEnabled);
        }

        private MeshRenderer Sculpted(string name, Transform parent, Mesh shape, Vector3 position,
            Vector3 size, Color color, bool outlineEnabled)
        {
            MeshRenderer renderer = Render(name, parent, shape, solid);
            renderer.transform.localPosition = position;
            renderer.transform.localScale = size;
            Set(renderer, color);
            if (outlineEnabled && outline.HasProperty("_Tint"))
            {
                MeshRenderer edge = Render(name + " outline", renderer.transform, shape, outline);
                edge.transform.localScale = Vector3.one * 1.045f;
                Set(edge, new Color(.065f, .044f, .12f));
            }
            return renderer;
        }

        public MeshRenderer Beam(string name, Transform parent, Vector3 from, Vector3 to, float width, Color color, bool ghost)
        {
            MeshRenderer renderer = ghost
                ? Render(name, parent, cube, energy)
                : Solid(name, parent, Vector3.zero, Vector3.one, color, false);
            Segment(renderer.transform, from, to, width);
            if (ghost)
                Set(renderer, color, .75f, 4f);
            return renderer;
        }

        public static void Segment(Transform piece, Vector3 from, Vector3 to, float width)
        {
            Vector3 direction = to - from;
            piece.localPosition = (from + to) * .5f;
            if (direction.sqrMagnitude > .00000001f)
                piece.localRotation = Quaternion.FromToRotation(Vector3.up, direction.normalized);
            piece.localScale = new Vector3(width, Mathf.Max(.001f, direction.magnitude), width);
        }

        public MeshRenderer Energy(string name, Transform parent, Vector3 position, Quaternion rotation,
            Vector3 size, Color color, float style, bool gemShape = false)
        {
            MeshRenderer renderer = Render(name, parent, gemShape ? gem : quad, energy);
            renderer.transform.SetPositionAndRotation(position, rotation);
            renderer.transform.localScale = size;
            Set(renderer, color, 1f, style);
            return renderer;
        }

        public MeshRenderer Ribbon(Transform parent, out Mesh mesh)
        {
            mesh = Track(new Mesh { name = "Wizard finger target ribbon" });
            mesh.MarkDynamic();
            return Render("Cyan–violet finger target", parent, mesh, energy);
        }

        public void Set(MeshRenderer renderer, Color color, float fade = 1f, float style = 0f, float clock = 0f)
        {
            properties.Clear();
            properties.SetColor(Tint, color);
            properties.SetColor(BaseColor, color);
            properties.SetFloat(Fade, fade);
            properties.SetFloat(Effect, style);
            properties.SetFloat(Clock, clock);
            renderer.SetPropertyBlock(properties);
        }

        public void Pulse(Transform parent, Vector3 center, Vector3 normal, float span, float duration, Color color,
            float clock, bool dust = false)
        {
            float style = dust ? 5f : 1f;
            MeshRenderer ring = Energy(dust ? "Dust wave" : "Pressure ring", parent, center + normal * .013f,
                Quaternion.FromToRotation(Vector3.forward, normal), Vector3.one * .05f, color, style);
            Add(ring, Vector3.one * span, Vector3.zero, color, style, clock, duration, Motion.Expand);
        }

        public void Mark(Transform parent, Vector3 center, Vector3 normal, float span, float clock)
        {
            MeshRenderer mark = Energy("Radiating fracture decal", parent, center + normal * .012f,
                Quaternion.FromToRotation(Vector3.forward, normal), new Vector3(span, span, 1f), Violet, 2f);
            Add(mark, mark.transform.localScale, Vector3.zero, Violet, 2f, clock, 1.85f, Motion.Fade);
        }

        public void Burst(Transform parent, Vector3 center, Vector3 normal, bool high, float span, Color color, float clock)
        {
            int count = high ? 16 : 8;
            Vector3 tangent = Vector3.Cross(normal, Vector3.forward);
            if (tangent.sqrMagnitude < .02f)
                tangent = Vector3.Cross(normal, Vector3.right);
            tangent.Normalize();
            Vector3 bitangent = Vector3.Cross(normal, tangent);
            Quaternion rotation = Quaternion.LookRotation(normal, bitangent);
            for (int i = 0; i < count; i++)
            {
                float angle = i * 2.3999632f;
                Vector3 away = Mathf.Cos(angle) * tangent + Mathf.Sin(angle) * bitangent;
                float travel = Mathf.Lerp(.3f, 1.2f, (i % 5) / 4f) * span;
                float scale = Mathf.Lerp(.034f, .085f, (i % 7) / 6f);
                Vector3 size = Vector3.one * scale;
                Color hue = i % 3 == 0 ? Color.white : color;
                MeshRenderer spark = Energy("Wave sparkle", parent, center + away * (travel * .08f), rotation, size, hue, 3f);
                Add(spark, size, away * travel + normal * span * .24f, hue, 3f, clock, .34f + i % 5 * .035f,
                    Motion.Spark, (i % 7) * .018f);
            }
        }

        public void Streak(Transform parent, Vector3 from, Vector3 to, Vector3 view, Color color, float clock)
        {
            Vector3 along = to - from;
            if (along.sqrMagnitude < .0001f)
                return;
            Vector3 across = Vector3.Cross(along, view);
            if (across.sqrMagnitude < .0001f)
                across = Vector3.Cross(along, Mathf.Abs(along.normalized.y) > .9f ? Vector3.right : Vector3.up);
            Quaternion rotation = Quaternion.LookRotation(Vector3.Cross(along, across), across);
            Vector3 size = new Vector3(along.magnitude, .15f, 1f);
            MeshRenderer streak = Energy("Directional blink streak", parent, (from + to) * .5f, rotation, size, color, 0f);
            Add(streak, size, Vector3.zero, color, 0f, clock, .24f, Motion.Fade);
        }

        public void Silhouette(Transform parent, Vector3 start, Vector3 direction, float clock)
        {
            direction.y = 0f;
            Quaternion rotation = direction.sqrMagnitude > .01f ? Quaternion.LookRotation(direction) : Quaternion.identity;
            Vector3[] positions =
            {
                new Vector3(0f, 1.58f, 0f), new Vector3(0f, 1.17f, 0f),
                new Vector3(-.24f, 1.13f, 0f), new Vector3(.24f, 1.13f, 0f),
                new Vector3(-.11f, .50f, 0f), new Vector3(.11f, .50f, 0f)
            };
            Vector3[] sizes =
            {
                new Vector3(.25f, .28f, .22f), new Vector3(.36f, .58f, .23f),
                new Vector3(.15f, .55f, .15f), new Vector3(.15f, .55f, .15f),
                new Vector3(.18f, .78f, .19f), new Vector3(.18f, .78f, .19f)
            };
            for (int i = 0; i < positions.Length; i++)
            {
                MeshRenderer trace = Energy("Blink origin silhouette", parent, start + rotation * positions[i],
                    rotation, sizes[i], Violet, 4f, true);
                Add(trace, sizes[i], Vector3.zero, Violet, 4f, clock, .26f, Motion.Fade);
            }
        }

        public void UpdateTransients(float clock)
        {
            for (int i = transients.Count - 1; i >= 0; i--)
            {
                Transient t = transients[i];
                if (!t.Renderer || !t.Renderer.gameObject.activeInHierarchy)
                {
                    transients.RemoveAt(i);
                    continue;
                }
                float age = clock - t.Born - t.Delay;
                if (age >= t.Duration)
                {
                    Destroy(t.Renderer.gameObject);
                    transients.RemoveAt(i);
                    continue;
                }
                t.Renderer.enabled = age >= 0f;
                if (age < 0f)
                    continue;
                float percent = age / t.Duration;
                float ease = 1f - (1f - percent) * (1f - percent);
                Transform transform = t.Renderer.transform;
                if (t.Movement == Motion.Expand)
                    transform.localScale = t.Size * Mathf.Lerp(.06f, 1f, ease);
                if (t.Movement == Motion.Spark)
                {
                    transform.localPosition = t.Origin + t.Velocity * ease + Vector3.down * (.35f * age * age);
                    transform.localScale = t.Size * Mathf.Lerp(1f, .12f, percent);
                }
                Set(t.Renderer, t.Color, (1f - percent) * (1f - percent), t.Style, clock);
            }
        }

        public void Dispose()
        {
            foreach (Mesh mesh in meshes)
                Destroy(mesh);
            Destroy(solid);
            Destroy(outline);
            Destroy(energy);
            transients.Clear();
        }

        public void Release(Mesh mesh)
        {
            meshes.Remove(mesh);
            Destroy(mesh);
        }

        public static void Destroy(UnityEngine.Object item)
        {
            if (!item)
                return;
            if (Application.isPlaying)
                UnityEngine.Object.Destroy(item);
            else
                UnityEngine.Object.DestroyImmediate(item);
        }

        private void Add(MeshRenderer renderer, Vector3 size, Vector3 velocity, Color color, float style,
            float clock, float duration, Motion movement, float delay = 0f)
        {
            if (transients.Count >= 72)
            {
                if (transients[0].Renderer)
                    Destroy(transients[0].Renderer.gameObject);
                transients.RemoveAt(0);
            }
            var transient = new Transient
            {
                Renderer = renderer, Size = size, Origin = renderer.transform.localPosition,
                Velocity = velocity, Color = color, Style = style, Born = clock,
                Duration = duration, Movement = movement, Delay = delay
            };
            transients.Add(transient);
            renderer.enabled = delay <= 0f;
        }

        private MeshRenderer Render(string name, Transform parent, Mesh mesh, Material material)
        {
            Transform transform = Group(name, parent);
            transform.gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = transform.gameObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.lightProbeUsage = LightProbeUsage.Off;
            return renderer;
        }

        private static Material MakeMaterial(Shader shader, string name) => new Material(shader) { name = name };

        private Mesh Track(Mesh mesh)
        {
            meshes.Add(mesh);
            return mesh;
        }

        private Mesh CreateQuad()
        {
            return Track(new Mesh
            {
                name = "Wizard effect card",
                vertices = new[] { new Vector3(-.5f, -.5f), new Vector3(.5f, -.5f), new Vector3(.5f, .5f), new Vector3(-.5f, .5f) },
                uv = new[] { Vector2.zero, Vector2.right, Vector2.one, Vector2.up },
                triangles = new[] { 0, 1, 2, 0, 2, 3 }
            });
        }

        private Mesh CreateBox()
        {
            var vertices = new List<Vector3>(24);
            var uv = new List<Vector2>(24);
            var indices = new List<int>(36);
            Vector3[] axes = { Vector3.right, Vector3.up, Vector3.forward };
            for (int axis = 0; axis < 3; axis++)
            {
                for (int sign = -1; sign <= 1; sign += 2)
                {
                    Vector3 n = axes[axis] * sign * .5f;
                    Vector3 u = axes[(axis + 1) % 3] * .5f * sign;
                    Vector3 v = axes[(axis + 2) % 3] * .5f;
                    int start = vertices.Count;
                    vertices.Add(n - u - v);
                    vertices.Add(n + u - v);
                    vertices.Add(n + u + v);
                    vertices.Add(n - u + v);
                    uv.Add(Vector2.zero);
                    uv.Add(Vector2.right);
                    uv.Add(Vector2.one);
                    uv.Add(Vector2.up);
                    indices.AddRange(new[] { start, start + 1, start + 2, start, start + 2, start + 3 });
                }
            }
            return MakeMesh("Wizard timber and masonry", vertices, uv, indices);
        }

        private Mesh Profile(string label, Vector2[] rings)
        {
            const int sides = 12;
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var indices = new List<int>();
            for (int j = 0; j < rings.Length; j++)
            {
                for (int k = 0; k < sides; k++)
                {
                    float a = 2f * Mathf.PI * k / sides;
                    vertices.Add(new Vector3(Mathf.Cos(a) * rings[j].x, rings[j].y, Mathf.Sin(a) * rings[j].x));
                    uv.Add(new Vector2(k / (float)sides, j / (float)(rings.Length - 1)));
                    if (j == 0) continue;
                    int low = (j - 1) * sides;
                    int left = low + k, right = low + (k + 1) % sides;
                    if (rings[j - 1].x > 0) {
                        indices.Add(left); indices.Add(left + sides); indices.Add(right);
                    }
                    if (rings[j].x > 0) {
                        indices.Add(right); indices.Add(left + sides); indices.Add(right + sides);
                    }
                }
            }
            return MakeMesh(label, vertices, uv, indices);
        }

        private Mesh CreateStone(string name, bool rough)
        {
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var indices = new List<int>();
            const int sides = 8;
            const int levels = 4;
            for (int y = 0; y < levels; y++)
            {
                for (int x = 0; x < sides; x++)
                {
                    Vector3 a = StonePoint(x, y, levels, sides, rough);
                    Vector3 b = StonePoint(x, y + 1, levels, sides, rough);
                    Vector3 c = StonePoint(x + 1, y, levels, sides, rough);
                    Vector3 d = StonePoint(x + 1, y + 1, levels, sides, rough);
                    if (y > 0)
                        AddTriangle(a, b, c, vertices, uv, indices);
                    if (y < levels - 1)
                        AddTriangle(c, b, d, vertices, uv, indices);
                }
            }
            return MakeMesh(name, vertices, uv, indices);
        }

        private static Vector3 StonePoint(int x, int y, int levels, int sides, bool rough)
        {
            float lat = Mathf.PI * y / levels;
            float lon = 2f * Mathf.PI * (x % sides) / sides + (rough ? y * .33f : 0f);
            float radius = rough ? .46f + Mathf.Sin(lon * 3f + lat * 5f) * Mathf.Sin(lat) * .09f : .5f;
            return new Vector3(Mathf.Cos(lon) * Mathf.Sin(lat), Mathf.Cos(lat), Mathf.Sin(lon) * Mathf.Sin(lat)) * radius;
        }

        private static void AddTriangle(Vector3 a, Vector3 b, Vector3 c, List<Vector3> vertices,
            List<Vector2> uv, List<int> indices)
        {
            int start = vertices.Count;
            vertices.Add(a);
            vertices.Add(b);
            vertices.Add(c);
            uv.Add(Vector2.zero);
            uv.Add(Vector2.up);
            uv.Add(Vector2.right);
            indices.Add(start);
            indices.Add(start + 2);
            indices.Add(start + 1);
        }

        private Mesh MakeMesh(string name, List<Vector3> vertices, List<Vector2> uv, List<int> indices)
        {
            Mesh mesh = Track(new Mesh { name = name });
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, uv);
            mesh.SetTriangles(indices, 0);
            mesh.RecalculateNormals();
            return mesh;
        }
    }
}
