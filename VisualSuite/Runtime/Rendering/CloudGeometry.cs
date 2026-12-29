using System.Collections.Generic;
using UnityEngine;

namespace Haunt.VisualSuite
{
    internal static class CloudGeometry
    {
        internal const int VariantCount = 3;

        // These interlocking lobes leave gaps at the shoulders, a raised crown, and a rounded base.
        static readonly Vector3[] Centers =
        {
            new Vector3(-.52f, -.13f, -.04f), new Vector3(-.33f, .07f, -.08f),
            new Vector3(-.21f, .32f, .01f), new Vector3(.01f, .39f, .07f),
            new Vector3(.24f, .23f, -.16f), new Vector3(.42f, .08f, -.02f),
            new Vector3(.56f, -.10f, .11f), new Vector3(-.15f, -.17f, .19f),
            new Vector3(.15f, -.20f, .14f), new Vector3(-.15f, -.12f, -.27f),
            new Vector3(.15f, .01f, -.32f), new Vector3(.33f, -.11f, .23f)
        };

        static readonly Vector3[] Sizes =
        {
            new Vector3(.26f, .24f, .26f), new Vector3(.26f, .33f, .30f),
            new Vector3(.24f, .32f, .30f), new Vector3(.28f, .40f, .33f),
            new Vector3(.25f, .31f, .30f), new Vector3(.25f, .29f, .28f),
            new Vector3(.21f, .21f, .26f), new Vector3(.34f, .27f, .30f),
            new Vector3(.31f, .24f, .33f), new Vector3(.37f, .30f, .34f),
            new Vector3(.28f, .29f, .28f), new Vector3(.25f, .23f, .23f)
        };

        static readonly int[,] Tetrahedra =
        {
            { 0, 1, 3, 7 }, { 0, 1, 5, 7 }, { 0, 2, 3, 7 },
            { 0, 2, 6, 7 }, { 0, 4, 5, 7 }, { 0, 4, 6, 7 }
        };

        internal static Mesh Create(bool detailed, int variant)
        {
            Puff[] puffs = BuildPuffs(variant);
            int width = detailed ? 30 : 18;
            int height = detailed ? 23 : 14;
            int depth = detailed ? 19 : 13;
            int xy = width * height;
            var start = new Vector3(-1.03f, -.70f, -.81f);
            var step = new Vector3(2.06f / (width - 1), 1.75f / (height - 1), 1.62f / (depth - 1));
            var values = new float[xy * depth];
            var points = new Vector3[values.Length];
            var gradients = new Vector3[values.Length];
            var vertices = new List<Vector3>();
            var normals = new List<Vector3>();
            var colors = new List<Color>();
            var indices = new List<int>();
            var crossings = new Dictionary<ulong, int>();

            for (int z = 0; z < depth; z++)
            for (int y = 0; y < height; y++)
            for (int x = 0; x < width; x++)
            {
                int i = x + y * width + z * xy;
                points[i] = start + new Vector3(x * step.x, y * step.y, z * step.z);
                values[i] = DensityField(points[i], puffs, variant);
            }

            for (int z = 1; z < depth - 1; z++)
            for (int y = 1; y < height - 1; y++)
            for (int x = 1; x < width - 1; x++)
            {
                int i = x + y * width + z * xy;
                gradients[i] = new Vector3((values[i + 1] - values[i - 1]) / step.x,
                    (values[i + width] - values[i - width]) / step.y,
                    (values[i + xy] - values[i - xy]) / step.z).normalized;
            }

            var corners = new int[8];
            var inside = new int[3];
            var outside = new int[3];
            for (int z = 0; z < depth - 1; z++)
            for (int y = 0; y < height - 1; y++)
            for (int x = 0; x < width - 1; x++)
            {
                int origin = x + y * width + z * xy;
                int count = 0;
                for (int corner = 0; corner < corners.Length; corner++)
                {
                    int i = origin + (corner & 1) + ((corner >> 1) & 1) * width + (corner >> 2) * xy;
                    corners[corner] = i;
                    if (values[i] < 0f)
                        count++;
                }
                if (count == 0 || count == corners.Length)
                    continue;

                for (int tet = 0; tet < Tetrahedra.GetLength(0); tet++)
                {
                    int inner = 0;
                    int outer = 0;
                    for (int corner = 0; corner < 4; corner++)
                    {
                        int i = corners[Tetrahedra[tet, corner]];
                        if (values[i] < 0f)
                        {
                            if (inner < inside.Length) inside[inner] = i;
                            inner++;
                        }
                        else
                        {
                            if (outer < outside.Length) outside[outer] = i;
                            outer++;
                        }
                    }

                    if (inner == 1)
                        AddTriangle(Edge(inside[0], outside[0]), Edge(inside[0], outside[1]), Edge(inside[0], outside[2]));
                    else if (inner == 3)
                        AddTriangle(Edge(inside[0], outside[0]), Edge(inside[1], outside[0]), Edge(inside[2], outside[0]));
                    else if (inner == 2)
                    {
                        int a = Edge(inside[0], outside[0]);
                        int b = Edge(inside[0], outside[1]);
                        int c = Edge(inside[1], outside[0]);
                        int d = Edge(inside[1], outside[1]);
                        AddTriangle(a, b, c);
                        AddTriangle(b, d, c);
                    }
                }
            }

            int Edge(int a, int b)
            {
                // The caller always passes the in-volume endpoint first, so neighbors share this key.
                ulong key = ((ulong)(uint)a << 32) | (uint)b;
                if (crossings.TryGetValue(key, out int index))
                    return index;

                float t = values[a] / (values[a] - values[b]);
                Vector3 point = Vector3.LerpUnclamped(points[a], points[b], t);
                Vector3 gradient = Vector3.LerpUnclamped(gradients[a], gradients[b], t).normalized;
                index = vertices.Count;
                crossings.Add(key, index);
                vertices.Add(point);
                normals.Add(gradient);
                colors.Add(BakeLobeData(point, gradient, puffs));
                return index;
            }

            void AddTriangle(int a, int b, int c)
            {
                Vector3 face = Vector3.Cross(vertices[b] - vertices[a], vertices[c] - vertices[a]);
                if (face.sqrMagnitude < 1e-14f)
                    return;
                if (Vector3.Dot(face, normals[a] + normals[b] + normals[c]) < 0f)
                    (b, c) = (c, b);
                indices.Add(a);
                indices.Add(b);
                indices.Add(c);
            }

            var mesh = new Mesh
            {
                name = (detailed ? "Haunt Cumulus Bank " : "Haunt Cumulus Bank (Mobile) ") + (variant + 1),
                hideFlags = HideFlags.HideAndDontSave
            };
            mesh.SetVertices(vertices);
            mesh.SetNormals(normals);
            mesh.SetColors(colors);
            mesh.SetTriangles(indices, 0);
            mesh.UploadMeshData(true);
            return mesh;
        }

        static Puff[] BuildPuffs(int variant)
        {
            var puffs = new Puff[Centers.Length];
            for (int i = 0; i < puffs.Length; i++)
            {
                Vector3 center = Centers[i];
                Vector3 size = Sizes[i];
                if (variant == 1)
                {
                    center = new Vector3(-center.x * .92f, center.y + center.x * .19f, -center.z - center.x * .15f);
                    size = Vector3.Scale(size, new Vector3(.94f, 1.02f, 1.01f));
                }
                else if (variant == 2)
                {
                    center = new Vector3(center.x * .93f, center.y * .77f - center.x * .14f, center.z + center.x * .23f);
                    size = Vector3.Scale(size, new Vector3(1.04f, .92f, 1.05f));
                }
                puffs[i] = new Puff(center, size);
            }
            return puffs;
        }

        static float DensityField(Vector3 point, Puff[] puffs, int variant)
        {
            float density = 2f;
            foreach (Puff puff in puffs)
            {
                Vector3 offset = Vector3.Scale(point - puff.Center, puff.InverseSize);
                float oval = (offset.magnitude - 1f) * puff.Radius;
                density = SmoothMin(density, oval, .066f);
            }

            float phase = variant * 1.76f;
            float scallops = Mathf.Sin(point.x * 21f + point.z * 11f + phase) *
                             Mathf.Cos(point.y * 19f - point.z * 12f);
            float billows = Mathf.Sin(point.x * 11f - point.y * 6f) *
                            Mathf.Sin(point.z * 13f + point.y * 8f + phase);
            return density + .012f * scallops + .022f * billows;
        }

        static Color BakeLobeData(Vector3 surface, Vector3 normal, Puff[] puffs)
        {
            // Analytic chords through the lobes are computed only when baking the mesh.
            float core = 0f;
            float cover = 0f;
            foreach (Puff puff in puffs)
            {
                core = Mathf.Max(core, LobeChord(puff, surface + normal * .025f, -normal));
                cover = Mathf.Max(cover, LobeChord(puff, surface + normal * .045f, Vector3.up));
            }

            float thickness = Mathf.SmoothStep(.18f, .98f, Mathf.InverseLerp(.045f, .78f, core));
            float occlusion = Mathf.SmoothStep(0f, .96f, Mathf.InverseLerp(.025f, .87f, cover));
            float altitude = Mathf.InverseLerp(-.44f, .78f, surface.y);
            return new Color(thickness, occlusion, altitude, 1f);
        }

        static float LobeChord(Puff puff, Vector3 origin, Vector3 direction)
        {
            Vector3 p = Vector3.Scale(origin - puff.Center, puff.InverseSize);
            Vector3 d = Vector3.Scale(direction, puff.InverseSize);
            float a = Vector3.Dot(d, d);
            if (a < .0001f)
                return 0f;
            float b = Vector3.Dot(p, d);
            float discriminant = b * b - a * (Vector3.Dot(p, p) - 1f);
            if (discriminant <= 0f)
                return 0f;
            float halfSpan = Mathf.Sqrt(discriminant);
            float entry = Mathf.Max(0f, (-b - halfSpan) / a);
            float exit = Mathf.Max(entry, (-b + halfSpan) / a);
            return (exit - entry) / (1f + entry * 2.2f);
        }

        static float SmoothMin(float a, float b, float distance)
        {
            float blend = Mathf.Max(distance - Mathf.Abs(a - b), 0f) / distance;
            return Mathf.Min(a, b) - blend * blend * distance * .25f;
        }

        readonly struct Puff
        {
            internal readonly Vector3 Center;
            internal readonly Vector3 InverseSize;
            internal readonly float Radius;

            internal Puff(Vector3 center, Vector3 size)
            {
                Center = center;
                InverseSize = new Vector3(1f / size.x, 1f / size.y, 1f / size.z);
                Radius = Mathf.Min(size.x, Mathf.Min(size.y, size.z));
            }
        }
    }
}
