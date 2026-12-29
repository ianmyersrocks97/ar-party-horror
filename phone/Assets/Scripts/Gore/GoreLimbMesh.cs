using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // A closed static proxy for the selected forearm. The long axis lies along
    // local Y. A half-facet offset across the cut avoids collinear cap vertices.
    public static class GoreLimbMesh
    {
        public static Mesh Create()
        {
            const int sides = 12;
            float[] y = { -.152f, -.11f, -.043f, .041f, .103f, .145f };
            float[] r = { .037f, .054f, .058f, .051f, .036f, .029f };
            int top = sides * r.Length + 1;
            var vertices = new Vector3[top+1];
            var uv = new Vector2[vertices.Length];
            var triangles = new int[6 * (top-1)];
            vertices[0] = Vector3.down * .173f;
            vertices[top] = Vector3.up * .166f;
            int n = 0;
            for (int ring = 0; ring < r.Length; ring++)
            for (int i = 0; i < sides; i++)
            {
                float a = 2 * Mathf.PI * (i + (ring >= 3 ? .5f : 0f)) / sides;
                int index = 1 + ring*sides + i;
                int next = 1 + ring*sides + (i+1)%sides;
                vertices[index] = new Vector3(r[ring] * Mathf.Cos(a), y[ring], r[ring] * .86f * Mathf.Sin(a));
                uv[index] = new Vector2(i / (float)sides, y[ring] * 3f);
                if (ring == 0)
                {
                    triangles[n++] = 0; triangles[n++] = index; triangles[n++] = next;
                }
                else
                {
                    triangles[n++] = index-sides; triangles[n++] = index; triangles[n++] = next-sides;
                    triangles[n++] = next-sides; triangles[n++] = index; triangles[n++] = next;
                }
                if (ring == r.Length-1)
                {
                    triangles[n++] = top; triangles[n++] = next; triangles[n++] = index;
                }
            }
            var mesh = new Mesh { name = "Haunt limb proxy", vertices = vertices, uv = uv, triangles = triangles };
            mesh.RecalculateNormals();
            return mesh;
        }

        // A single tileable, linear RGBA normal/height texture shared by all cuts.
        internal static Texture2D Tissue()
        {
            const int size = 64;
            var pixels = new Color32[size*size];
            float Height(int x, int y)
            {
                float u = x * (2*Mathf.PI / size);
                float v = y * (2*Mathf.PI / size);
                float waves = Mathf.Sin(4*u + 3*Mathf.Sin(v) + .7f*Mathf.Cos(5*v+u));
                return .5f + .24f*waves + .16f*Mathf.Sin(13*u-3*v+2*waves)
                     + .095f*Mathf.Cos(7*u+9*v+3*waves);
            }
            for(int y=0;y<size;y++)
            for(int x=0;x<size;x++)
            {
                var n = new Vector3(Height(x-1,y)-Height(x+1,y), Height(x,y-1)-Height(x,y+1), 1).normalized;
                pixels[y*size+x] = new Color(.5f+.5f*n.x,.5f+.5f*n.y,.5f+.5f*n.z,Height(x,y));
            }
            var texture = new Texture2D(size,size,TextureFormat.RGBA32,true,true)
                { name = "Haunt exposed tissue", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear };
            texture.SetPixels32(pixels);
            texture.Apply(true,true);
            return texture;
        }
    }
}
