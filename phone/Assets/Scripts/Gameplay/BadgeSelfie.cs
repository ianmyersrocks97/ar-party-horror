using System;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The player's own photo for the badge AND 3D head projection: framed so eyes and chin land on canonical UV coordinates,
    /// saved locally and optionally synced as a small aligned face JPEG over LAN so teammates see your 3D head.
    /// </summary>
    public static class BadgeSelfie
    {
        public const int MaxHigh = 512;
        /// <summary>Canonical facial alignment coordinates in the captured 1.41-aspect selfie (0..1 from bottom-left).</summary>
        public const float EyeUvY = 0.56f, ChinUvY = 0.22f, MouthUvY = 0.34f, FaceHalfU = 0.185f;
        public const int FaceUploadSize = 256;
        private const string LanConsentPref = "haunt.selfie.lanConsent";
        private static string FilePath => Path.Combine(Application.persistentDataPath, "badge-selfie.jpg");
        private static Texture2D cachedGuide;

        /// <summary>True only when the player took a selfie under the LAN sharing notice (never auto-uploads pre-v33 selfies).</summary>
        public static bool LanShareConsented
        {
            get => PlayerPrefs.GetInt(LanConsentPref, 0) == 1;
            set { PlayerPrefs.SetInt(LanConsentPref, value ? 1 : 0); PlayerPrefs.Save(); }
        }

        /// <summary>Aspect-accurate horizontal UV half-span matching a head mesh's measured width/(eye-chin) ratio.</summary>
        public static float HalfUForHead(float width, float eyeY, float chinY, float photoAspect)
        {
            float span = Mathf.Max(0.05f, eyeY - chinY);
            float u = (EyeUvY - ChinUvY) * width / (2f * span * Mathf.Max(0.5f, photoAspect));
            return Mathf.Clamp(u, 0.13f, 0.23f);
        }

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
                    to[y * crop.size.x + x] = from[Mathf.Clamp((int)(p.y * height), 0, height - 1) * width + Math.Max(0, Mathf.Min((int)(p.x * width), width - 1))];
                }
            return to;
        }

        /// <summary>Procedural biometric framing overlay (oval + eye-line + nose-line + mouth/chin ticks) matching the 3D head shader UVs.</summary>
        public static Texture2D AlignmentGuide(int width = 512, int height = 364)
        {
            if (cachedGuide != null) return cachedGuide;
            var tex = new Texture2D(width, height, TextureFormat.RGBA32, false) { name = "FaceAlignmentGuide", wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[width * height];
            var lime = new Color32(145, 255, 175, 220);
            var soft = new Color32(145, 255, 175, 120);
            var shade = new Color32(0, 0, 0, 115);

            float cx = 0.5f, cy = 0.51f;
            float rx = FaceHalfU * 0.96f, ry = 0.34f;
            for (int y = 0; y < height; y++)
            {
                float v = (y + 0.5f) / height;
                for (int x = 0; x < width; x++)
                {
                    float u = (x + 0.5f) / width;
                    float dx = (u - cx) / rx, dy = (v - cy) / ry;
                    float r = Mathf.Sqrt(dx * dx + dy * dy);
                    Color32 c = new Color32(0, 0, 0, 0);
                    if (r > 1.04f) c = shade;
                    // Dashed head oval
                    float angle = Mathf.Atan2(dy, dx);
                    bool dash = ((int)(Mathf.Repeat(angle + Mathf.PI, Mathf.PI * 2f) * 8f) & 1) == 0;
                    if (Mathf.Abs(r - 1.0f) < 0.022f && dash) c = lime;
                    // Horizontal eye line & two eye target rings at EyeUvY
                    if (Mathf.Abs(v - EyeUvY) < 0.005f && Mathf.Abs(u - cx) < rx * 0.88f) c = soft;
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float ex = cx + side * FaceHalfU * 0.44f;
                        float er = Mathf.Sqrt(Mathf.Pow((u - ex) * (width / (float)height), 2f) + Mathf.Pow(v - EyeUvY, 2f));
                        if (Mathf.Abs(er - 0.048f) < 0.007f) c = lime;
                    }
                    // Center vertical nose bridge tick
                    if (Mathf.Abs(u - cx) < 0.004f && v > MouthUvY && v < EyeUvY + 0.08f) c = soft;
                    // Mouth line tick
                    if (Mathf.Abs(v - MouthUvY) < 0.005f && Mathf.Abs(u - cx) < rx * 0.32f) c = lime;
                    // Chin bracket at ChinUvY
                    if (Mathf.Abs(v - ChinUvY) < 0.006f && Mathf.Abs(u - cx) < rx * 0.38f) c = lime;
                    px[y * width + x] = c;
                }
            }
            tex.SetPixels32(px);
            tex.Apply(false, false);
            cachedGuide = tex;
            return tex;
        }

        /// <summary>Keeps what the camera shows now, the way others see the player (not mirrored). Null when it could not be saved.</summary>
        public static Texture2D Take(WebCamTexture camera, float aspect)
        {
            Crop crop = CropOf(camera.width, camera.height, camera.videoRotationAngle, camera.videoVerticallyMirrored, false, aspect);
            var photo = new Texture2D(crop.size.x, crop.size.y, TextureFormat.RGB24, false) { name = "Selfie", wrapMode = TextureWrapMode.Clamp };
            photo.SetPixels32(Cut(camera.GetPixels32(), camera.width, camera.height, crop));
            photo.Apply(false, false);
            try { File.WriteAllBytes(FilePath, photo.EncodeToJPG(88)); LanShareConsented = true; return photo; }
            catch (Exception e) { Debug.LogWarning("[Badge] selfie not saved: " + e.Message); Things.Kill(photo); return null; }
        }

        /// <summary>Compact JPEG of the saved aligned selfie (<= 128 KB) for LAN peer 3D head painting, or null.</summary>
        public static byte[] LoadFaceBytes()
        {
            try
            {
                if (!File.Exists(FilePath)) return null;
                byte[] bytes = File.ReadAllBytes(FilePath);
                if (bytes.Length <= 115 * 1024) return bytes;
                Texture2D full = Load();
                if (full == null) return null;
                try { return full.EncodeToJPG(72); } finally { Things.Kill(full); }
            }
            catch (Exception e) { Debug.LogWarning("[Badge] face bytes not read: " + e.Message); return null; }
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
            LanShareConsented = false;
            try { File.Delete(FilePath); return true; }
            catch (Exception e) { Debug.LogWarning("[Badge] selfie not deleted: " + e.Message); return false; }
        }
    }

    /// <summary>RAM-only circular ring index/timestamp scheduler delaying pre-AR badge preview frames (~400ms).</summary>
    public sealed class BadgePreviewDelay
    {
        public const int DefaultCapacity = 12;
        private readonly float[] times;
        private int head;
        private int count;

        public int Capacity => times.Length;
        public int Count => count;

        public BadgePreviewDelay(int capacity = DefaultCapacity)
        {
            times = new float[Mathf.Max(2, capacity)];
        }

        public void Clear()
        {
            Array.Clear(times, 0, times.Length);
            head = 0;
            count = 0;
        }

        public int PushAndPickDelayed(float now, float delaySec, out int writeSlot)
        {
            writeSlot = head;
            times[head] = now;
            head = (head + 1) % times.Length;
            if (count < times.Length) count++;

            float target = now - Mathf.Max(0f, delaySec);
            int oldest = (head - count + times.Length) % times.Length;
            int chosen = oldest;
            for (int i = 0; i < count; i++)
            {
                int idx = (oldest + i) % times.Length;
                if (times[idx] <= target) chosen = idx;
                else break;
            }
            return chosen;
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
