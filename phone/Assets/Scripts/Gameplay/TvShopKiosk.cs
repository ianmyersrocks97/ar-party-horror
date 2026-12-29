using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>One unlit relief mesh and one of the inventory's actual, pooled models.</summary>
    public sealed class TvShopKiosk : IDisposable
    {
        readonly GameObject root;
        readonly Mesh mesh;
        readonly Material material;
        GameObject ware;
        Material stockPaint;
        string slug;

        public TvShopKiosk(Shader shader)
        {
            root = new GameObject("TV apothecary");
            root.layer = 2;
            material = new Material(shader);
            mesh = new Relief().Build();
            root.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = root.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
        }

        public void Place(Matrix4x4 target, string source)
        {
            // +Y is the screen normal, +Z points up the image. Stock faces local -Z.
            root.transform.SetPositionAndRotation(target.GetColumn(3),
                Quaternion.LookRotation(-target.GetColumn(1), target.GetColumn(2)));
            // Keep the real TV depth from swallowing the relief. Local -Z points into the room.
            Vector3 screen = root.transform.position, inward = -root.transform.forward;
            WallMounts.Cut(material, screen, inward);
            if (!root.activeSelf) root.SetActive(true);
            string next = Things.SlugOf(source);
            if (slug != next)
            {
                ReleaseItem();
                slug = next;
            }
            if (slug == null) return;
            if (ware == null && Things.Fetch(slug))
            {
                ware = Things.Borrow(slug, root.transform);
                if (ware == null) return;
                ware.transform.localScale = Vector3.one * .084f;
                // Things shares paint with every copy of this item. Only this display copy is wall-mounted.
                var parts = ware.GetComponentsInChildren<MeshRenderer>(true);
                if (parts.Length == 0 || parts[0].sharedMaterial == null) { ReleaseItem(); return; }
                stockPaint = new Material(parts[0].sharedMaterial);
                foreach (var part in parts) part.sharedMaterial = stockPaint;
            }
            if (ware == null) return;
            WallMounts.Cut(stockPaint, screen, inward);
            float t = Time.unscaledTime;
            ware.transform.localPosition = new Vector3(0, -.003f + .003f * Mathf.Sin(2f * t), -.084f);
            ware.transform.localRotation = Quaternion.Euler(-23, 180 + 34 * t, 0);
        }

        void ReleaseItem()
        {
            if (ware != null) Things.GiveBack(slug, ware);
            Things.Kill(stockPaint);
            stockPaint = null;
            ware = null;
            slug = null;
        }

        public void Hide()
        {
            ReleaseItem();
            if (root != null) root.SetActive(false);
        }

        public void Dispose()
        {
            Hide();
            Things.Kill(root);
            Things.Kill(mesh);
            Things.Kill(material);
        }

        // Dimensions in millimetres. Each box starts at its rear face on the TV
        // and extends toward the viewer. Bake face lighting once for mobile URP.
        sealed class Relief
        {
            const uint Oak = 0x472027, Black = 0x1E121D, Brass = 0xCE8544, Gold = 0xFFDA81,
                Velvet = 0xAC2433, Glass = 0x167677, Sea = 0x67DBBA, Bone = 0xFFF0C0;
            static readonly Vector3[] Normals = { Vector3.up, Vector3.down, Vector3.left,
                Vector3.right, Vector3.forward, Vector3.back };
            readonly List<Vector3> points = new List<Vector3>();
            readonly List<Color32> colors = new List<Color32>();
            readonly List<int> indices = new List<int>();

            void Box(float x, float y, float back, float width, float height, float depth, uint rgb)
            {
                Vector3 c = new Vector3(x, y, -back-depth/2) * .001f;
                Vector3 e = new Vector3(width, height, depth) * .0005f;
                Color color = (Color)new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
                if (QualitySettings.activeColorSpace == ColorSpace.Linear) color = color.linear;
                foreach (Vector3 n in Normals)
                {
                    Vector3 u = new Vector3(n.y, n.z, n.x), v = Vector3.Cross(n, u);
                    int start = points.Count;
                    points.Add(c + Vector3.Scale(e, n-u-v));
                    points.Add(c + Vector3.Scale(e, n+u-v));
                    points.Add(c + Vector3.Scale(e, n+u+v));
                    points.Add(c + Vector3.Scale(e, n-u+v));
                    Color face = color * (n.z < 0 ? .95f : n.y > 0 ? 1f : n.x < 0 ? .62f : .42f);
                    face.a = 1;
                    for (int i = 0; i < 4; i++) colors.Add(face);
                    indices.Add(start); indices.Add(start+1); indices.Add(start+2);
                    indices.Add(start); indices.Add(start+2); indices.Add(start+3);
                }
            }

            public Mesh Build()
            {
                // A backlit lancet window, fluted columns and twin candle shrines.
                Box(0, 0, 1, 218, 220, 9, Black);
                Box(0, 0, 10, 162, 158, 4, Oak);
                for (int i = -4; i <= 4; i++)
                {
                    float h = 143 - Mathf.Abs(i) * 11;
                    Box(i * 15, -60+h/2, 14, 13, h, 3, Glass);
                    Box(i * 15, h-74, 17, 9, 22, 1, Sea);
                }
                Box(0, -71, 2, 260, 22, 105, Oak);
                Box(0, -57, 2, 270, 8, 113, Brass);
                Box(0, -53, 60, 116, 6, 52, Black);
                Box(0, -72, 107, 246, 12, 2, Velvet);
                Box(0, -86, 1, 236, 9, 90, Brass);
                Box(0, -98, 1, 216, 15, 60, Oak);
                for (int s = -1; s <= 1; s += 2)
                {
                    Box(s*95, 2, 10, 27, 142, 51, Oak);
                    Box(s*95, 2, 61, 11, 120, 5, Velvet);
                    Box(s*95, 2, 66, 3, 108, 2, Brass);
                    Box(s*78, 1, 13, 6, 134, 43, Brass);
                    for (int i = 0; i < 5; i++)
                    {
                        Box(s*(75-13*i), 35+9*i, 12, 16, 48-6*i, 33, Black);
                        Box(s*(75-13*i), 12+12*i, 45, 16, 4, 2, Brass);
                        Box(s*(110-22*i), -72, 109, 5, 5, 2, Gold);
                    }
                    Box(s*95, 56, 10, 35, 10, 61, Brass);
                    Box(s*95, 74, 10, 22, 26, 38, Velvet);
                    Box(s*95, 91, 10, 12, 16, 38, Brass);
                    Box(s*95, 103, 10, 5, 10, 38, Gold);
                    Box(s*89, -49, 72, 28, 8, 26, Black);
                    Box(s*89, -43, 76, 20, 5, 19, Gold);
                    Box(s*89, -24, 79, 12, 36, 12, Bone);
                    Box(s*89, 4, 79, 10, 15, 10, 0xFF6B26);
                    Box(s*89, 3, 89, 6, 9, 2, Gold);
                    Box(s*87, 14, 80, 5, 7, 6, Bone);
                }
                // Crowned skull on the cornice.
                Box(0, 71, 10, 165, 22, 42, Velvet);
                Box(0, 85, 10, 155, 6, 49, Brass);
                Box(0, 78, 52, 38, 26, 13, Bone);
                Box(0, 62, 52, 21, 8, 12, Bone);
                Box(-9, 78, 65, 10, 9, 3, Black);
                Box(9, 78, 65, 10, 9, 3, Black);
                Box(0, 69, 65, 4, 6, 3, Black);
                Box(0, 93, 49, 44, 8, 22, Gold);
                for (int i = -1; i <= 1; i++) Box(i*17, 101, 49, 8, 10, 20, Brass);
                var result = new Mesh { name = "Apothecary relief" };
                result.SetVertices(points);
                result.SetColors(colors);
                result.SetTriangles(indices, 0);
                return result;
            }
        }
    }
}
