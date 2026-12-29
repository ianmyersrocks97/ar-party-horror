using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>One mesh, one baked walk texture, one submission for the entire brood.</summary>
    public sealed class TvSwarmRenderer : IDisposable
    {
        static readonly int Cycle = Shader.PropertyToID("_Cycle");
        Material paint;
        Mesh beetle;
        Texture2D strides;

        public bool Available => paint != null;

        public TvSwarmRenderer()
        {
            if (!SystemInfo.supportsInstancing || SystemInfo.graphicsShaderLevel < 35) return;
            // The instanced template keeps the player build's Strip Unused pass
            // from removing the only variant this runtime-generated mesh needs.
            var template = Resources.Load<Material>("HauntTvSwarmPaint");
            if (template == null || !template.enableInstancing || template.shader == null ||
                !template.shader.isSupported) return;
            try
            {
                new Brood().Bake(out beetle, out strides);
                paint = new Material(template);
                paint.SetTexture("_StrideTex", strides);
            }
            catch (Exception e)
            {
                Dispose();
                Debug.LogWarning("TV swarm unavailable: " + e.Message);
            }
        }

        public void Draw(Camera camera, Matrix4x4[] matrices, int count, float seconds)
        {
            // The shader reserves one 200-matrix uniform buffer on GLES.
            if (!Available || camera == null || matrices == null || count <= 0 ||
                count > 200 || count > matrices.Length) return;
            paint.SetFloat(Cycle, Mathf.Repeat(seconds * 3.6f, 1f));
            Vector3 centre = matrices[0].GetColumn(3);
            var bounds = new Bounds(centre, Vector3.zero);
            for (int i = 1; i < count; i++) bounds.Encapsulate((Vector3)matrices[i].GetColumn(3));
            bounds.Expand(.18f);
            var parameters = new RenderParams(paint)
            {
                camera = camera, layer = 2,
                worldBounds = bounds, renderingLayerMask = 1,
                shadowCastingMode = ShadowCastingMode.Off, receiveShadows = false,
                lightProbeUsage = LightProbeUsage.Off, reflectionProbeUsage = ReflectionProbeUsage.Off,
                motionVectorMode = MotionVectorGenerationMode.ForceNoMotion
            };
            try
            {
                Graphics.RenderMeshInstanced(parameters, beetle, 0, matrices, count);
            }
            catch (InvalidOperationException e)
            {
                Dispose();
                Debug.LogWarning("TV swarm instancing unavailable: " + e.Message);
            }
        }

        public void Dispose()
        {
            Things.Kill(paint);
            Things.Kill(beetle);
            Things.Kill(strides);
            paint = null;
            beetle = null;
            strides = null;
        }

        // One body length from shell to jaws. Feet meet the wall at Y=0, head points +Z.
        sealed class Brood
        {
            const int Frames = 16;
            const uint Ink = 0x100F1E, Wine = 0x622739, Shell = 0x384055, Ember = 0xFF4921,
                Bone = 0xFFDB94, Hot = 0xFFF6BE;
            readonly List<Vector3> points = new List<Vector3>();
            readonly List<Color32> colors = new List<Color32>();
            readonly List<int> triangles = new List<int>();
            readonly bool linear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            Color32[] pixels;
            int cursor;

            public void Bake(out Mesh mesh, out Texture2D texture)
            {
                // Emit the same topology at each sample. Only the first pose needs
                // indices and vertex colours. Other poses store deltas in body units.
                Pose(0);
                int width = points.Count;
                pixels = new Color32[width * Frames];
                for (int frame = 0; frame < Frames; frame++)
                {
                    cursor = frame * width;
                    Pose(frame * (2f * Mathf.PI / Frames));
                }

                var uv = new Vector2[width];
                for (int i = 0; i < width; i++) uv[i] = new Vector2((i + .5f) / width, .5f / Frames);
                mesh = new Mesh { name = "Ash widow" };
                mesh.SetVertices(points);
                mesh.SetColors(colors);
                mesh.uv = uv;
                mesh.SetTriangles(triangles, 0);
                // Include the sweep of every foot beyond the rest pose.
                mesh.bounds = new Bounds(new Vector3(0, .25f, 0), new Vector3(1.6f, .7f, 1.8f));
                mesh.UploadMeshData(true);
                texture = new Texture2D(width, Frames, TextureFormat.RGBA32, false, true)
                {
                    name = "Ash widow stride", filterMode = FilterMode.Bilinear,
                    wrapModeU = TextureWrapMode.Clamp, wrapModeV = TextureWrapMode.Repeat
                };
                texture.SetPixels32(pixels);
                texture.Apply(false, true);
            }

            static byte Pack(float value) => (byte)Mathf.Clamp(128 + Mathf.RoundToInt(value * 255f), 0, 255);

            void Point(Vector3 position, uint rgb)
            {
                if (pixels != null)
                {
                    Vector3 d = position - points[cursor % points.Count];
                    pixels[cursor++] = new Color32(Pack(d.x), Pack(d.y), Pack(d.z), 255);
                    return;
                }
                points.Add(position);
                var color = new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
                colors.Add(linear ? (Color32)((Color)color).linear : color);
            }

            void Tri(int a, int b, int c)
            {
                if (pixels != null) return;
                triangles.Add(a);
                triangles.Add(b);
                triangles.Add(c);
            }

            void Pose(float t)
            {
                float bob = .012f * Mathf.Cos(2 * t);
                // A ridged abdomen and a smaller, armoured head.
                Plate(-.225f, .20f + bob, .26f, .165f, .29f);
                Plate(.19f, .17f + bob, .21f, .145f, .225f);
                for (int side = -1; side <= 1; side += 2)
                {
                    // Split ivory hourglass, eyes and hooked fangs.
                    int n = points.Count;
                    Point(new Vector3(0, .38f + bob, -.23f), Bone);
                    Point(new Vector3(side * .115f, .33f + bob, -.36f), Hot);
                    Point(new Vector3(0, .34f + bob, -.36f), Bone);
                    Point(new Vector3(side * .11f, .33f + bob, -.105f), Ember);
                    Point(new Vector3(0, .34f + bob, -.105f), Ember);
                    Tri(n, n+1, n+2);
                    Tri(n, n+3, n+4);
                    Point(new Vector3(side * .035f, .318f + bob, .255f), Hot);
                    Point(new Vector3(side * .16f, .27f + bob, .218f), Ember);
                    Point(new Vector3(side * .089f, .244f + bob, .377f), Ember);
                    Tri(n+5, n+6, n+7);
                    Point(new Vector3(side * .052f, .19f + bob, .33f), Wine);
                    Point(new Vector3(side * .14f, .15f + bob, .365f), Bone);
                    Point(new Vector3(side * .043f, .083f + bob, .50f), Hot);
                    Tri(n+8, n+9, n+10);
                    for (int leg = 0; leg < 4; leg++)
                        Leg(side, leg, t + (((leg & 1) == 0) == (side > 0) ? 0 : Mathf.PI), bob);
                }
            }

            void Plate(float z, float y, float width, float height, float length)
            {
                int n = points.Count;
                Point(new Vector3(0, y + height, z), Shell);
                Point(new Vector3(0, y - height, z), Ink);
                for (int i = 0; i < 8; i++)
                {
                    float a = i * Mathf.PI * .25f;
                    Point(new Vector3(width * Mathf.Cos(a), y, z + length * Mathf.Sin(a)), Ink);
                    Point(new Vector3(width * .68f * Mathf.Cos(a), y + height * .69f,
                        z + length * .68f * Mathf.Sin(a)), i % 2 == 0 ? Wine : Ink);
                    int p = n + 2 + 2 * i, q = n + 2 + 2 * ((i + 1) % 8);
                    Tri(n + 1, p, q);
                    Tri(p, q, q+1);
                    Tri(p, q+1, p+1);
                    Tri(n, p+1, q+1);
                }
            }

            void Leg(int side, int leg, float angle, float bob)
            {
                // Alternating sets of four. The tip lifts only on the forward stroke.
                float row = leg - 1.5f;
                var hip = new Vector3(.125f * side, .145f + bob, row * .105f);
                var toe = new Vector3(side * (.64f - .09f * row * row),
                    .105f * Mathf.Max(0, Mathf.Cos(angle)), row * .38f + .12f * Mathf.Sin(angle));
                // Two equal-length links, solved in the vertical plane through the foot.
                Vector3 span = toe - hip;
                Vector3 across = Vector3.Cross(Vector3.up, span).normalized;
                Vector3 bend = Vector3.Cross(span, across).normalized;
                Vector3 knee = (hip + toe) * .5f + bend * Mathf.Sqrt(.36f * .36f - span.sqrMagnitude * .25f);
                int n = points.Count;
                Point(hip - across * .047f, Ink);
                Point(hip + across * .047f, Shell);
                Point(hip - bend * .056f, Ink);
                Point(knee - across * .032f, Wine);
                Point(knee + across * .032f, Bone);
                Point(knee - bend * .055f, Ink);
                Point(toe, Ink);
                for (int i = 0; i < 3; i++)
                {
                    int a = n+i, b = n + (i+1)%3;
                    Tri(a, b, b+3);
                    Tri(a, b+3, a+3);
                    Tri(a+3, b+3, n+6);
                }
            }
        }
    }
}
