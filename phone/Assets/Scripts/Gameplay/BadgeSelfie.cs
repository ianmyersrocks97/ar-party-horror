using System;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The player's own photo for the badge: a plain crop of the front camera, kept as one file in the app's storage on this phone.
    /// Nothing here is ever sent; the host is told only the drawn look (<see cref="CardRig.Photo"/>).
    /// </summary>
    public static class BadgeSelfie
    {
        public const int MaxHigh = 512;
        private static string FilePath => Path.Combine(Application.persistentDataPath, "badge-selfie.jpg");

        /// <summary>Where an upright picture finds its pixels in the camera's: the picture's point (x, y), from 0 to 1 and from the bottom left, is at + right * x + up * y.</summary>
        public struct Crop { public Vector2 at, right, up; public Vector2Int size; }

        /// <summary>The largest middle part with this shape. turn and flipped are the camera's videoRotationAngle (clockwise) and videoVerticallyMirrored; mirror shows it as a looking glass does.</summary>
        public static Crop CropOf(int width, int height, int turn, bool flipped, bool mirror, float aspect, int maxHigh = MaxHigh)
        {
            turn = ((Mathf.RoundToInt(turn / 90f) % 4) + 4) % 4;
            int wide = turn % 2 == 0 ? width : height, high = turn % 2 == 0 ? height : width;
            float w = Mathf.Min(wide, high * aspect), h = w / aspect;
            Vector2 Source(float x, float y) // turned back against the clock, then into the camera's own 0 to 1
            {
                if (mirror) x = -x;
                Vector2 p = turn == 0 ? new Vector2(x, y) : turn == 1 ? new Vector2(-y, x) : turn == 2 ? new Vector2(-x, -y) : new Vector2(y, -x);
                return new Vector2(p.x / width, (flipped ? -p.y : p.y) / height);
            }
            Vector2 right = Source(w, 0f), up = Source(0f, h);
            float small = Mathf.Min(1f, maxHigh / h);
            return new Crop
            {
                at = Vector2.one * 0.5f - (right + up) * 0.5f, right = right, up = up,
                size = new Vector2Int(Mathf.Max(1, Mathf.RoundToInt(w * small)), Mathf.Max(1, Mathf.RoundToInt(h * small))),
            };
        }

        public static Color32[] Cut(Color32[] from, int width, int height, Crop crop)
        {
            var to = new Color32[crop.size.x * crop.size.y];
            for (int y = 0; y < crop.size.y; y++)
                for (int x = 0; x < crop.size.x; x++)
                {
                    Vector2 p = crop.at + crop.right * ((x + 0.5f) / crop.size.x) + crop.up * ((y + 0.5f) / crop.size.y);
                    to[y * crop.size.x + x] = from[Mathf.Clamp((int)(p.y * height), 0, height - 1) * width + Mathf.Clamp((int)(p.x * width), 0, width - 1)];
                }
            return to;
        }

        /// <summary>Keeps what the camera shows now, the way others see the player (not mirrored). Null when it could not be saved.</summary>
        public static Texture2D Take(WebCamTexture camera, float aspect)
        {
            Crop crop = CropOf(camera.width, camera.height, camera.videoRotationAngle, camera.videoVerticallyMirrored, false, aspect);
            var photo = new Texture2D(crop.size.x, crop.size.y, TextureFormat.RGB24, false) { name = "Selfie", wrapMode = TextureWrapMode.Clamp };
            photo.SetPixels32(Cut(camera.GetPixels32(), camera.width, camera.height, crop));
            photo.Apply(false, false);
            try { File.WriteAllBytes(FilePath, photo.EncodeToJPG(88)); return photo; }
            catch (Exception e) { Debug.LogWarning("[Badge] selfie not saved: " + e.Message); Things.Kill(photo); return null; }
        }

        /// <summary>The kept photo, or null.</summary>
        public static Texture2D Load()
        {
            try
            {
                if (!File.Exists(FilePath)) return null;
                var photo = new Texture2D(2, 2, TextureFormat.RGB24, false) { name = "Selfie", wrapMode = TextureWrapMode.Clamp };
                if (photo.LoadImage(File.ReadAllBytes(FilePath))) return photo;
                Things.Kill(photo);
            }
            catch (Exception e) { Debug.LogWarning("[Badge] selfie not read: " + e.Message); }
            return null;
        }

        public static bool Delete()
        {
            try { File.Delete(FilePath); return true; }
            catch (Exception e) { Debug.LogWarning("[Badge] selfie not deleted: " + e.Message); return false; }
        }
    }

    /// <summary>A picture that can show a turned or mirrored part of its texture.</summary>
    public sealed class TurnedImage : RawImage
    {
        private BadgeSelfie.Crop? crop;
        public BadgeSelfie.Crop? Crop { set { crop = value; SetVerticesDirty(); } }

        protected override void OnPopulateMesh(VertexHelper mesh)
        {
            base.OnPopulateMesh(mesh);
            if (!(crop is BadgeSelfie.Crop c)) return;
            Rect r = rectTransform.rect;
            UIVertex corner = default;
            for (int i = 0; i < mesh.currentVertCount; i++)
            {
                mesh.PopulateUIVertex(ref corner, i);
                corner.uv0 = c.at + c.right * ((corner.position.x - r.xMin) / r.width) + c.up * ((corner.position.y - r.yMin) / r.height);
                mesh.SetUIVertex(corner, i);
            }
        }
    }
}
