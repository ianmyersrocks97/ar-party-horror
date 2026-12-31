using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

namespace ARPartyHorror.Haunt
{
    public sealed class WallStyleMeta
    {
        public readonly string styleId;
        public readonly string packSlug;
        public readonly int tier;
        public readonly string name;
        public readonly float tilingMeters;
        public readonly float wetnessSmoothness;
        public readonly float vertexBreatheAmp;
        public readonly Color ambientTint;

        public WallStyleMeta(string styleId, string packSlug, int tier, string name, float tilingMeters, float wetnessSmoothness, float vertexBreatheAmp, string hexTint)
        {
            this.styleId = styleId;
            this.packSlug = packSlug;
            this.tier = tier;
            this.name = name;
            this.tilingMeters = tilingMeters;
            this.wetnessSmoothness = wetnessSmoothness;
            this.vertexBreatheAmp = vertexBreatheAmp;
            ambientTint = ColorUtility.TryParseHtmlString(hexTint, out Color c) ? c : new Color(0.85f, 0.85f, 0.85f, 1f);
        }
    }

    public sealed class StyleTexturePack
    {
        public WallStyleMeta meta;
        public Texture2D albedo;
        public Texture2D normal;
        public Texture2D rma;
        public Texture2D decay;
        public Texture2D trim;
        public bool fromNetwork;
        public bool ownsTextures;

        public void Dispose()
        {
            if (!ownsTextures) return;
            DestroyTex(albedo);
            DestroyTex(normal);
            DestroyTex(rma);
            DestroyTex(decay);
            DestroyTex(trim);
            albedo = normal = rma = decay = trim = null;
        }

        private static void DestroyTex(Texture2D t)
        {
            if (t == null) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(t);
            else UnityEngine.Object.DestroyImmediate(t);
        }
    }

    public sealed class StyleLoadSession
    {
        public Coroutine coroutine;
        public bool cancelled;
        public StyleTexturePack partialPack;
        internal Texture2D inFlightTexture;

        public void Cancel(MonoBehaviour runner)
        {
            if (cancelled) return;
            cancelled = true;
            if (coroutine != null && runner != null) runner.StopCoroutine(coroutine);
            coroutine = null;
            if (inFlightTexture != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(inFlightTexture);
                else UnityEngine.Object.DestroyImmediate(inFlightTexture);
                inFlightTexture = null;
            }
            if (partialPack != null)
            {
                partialPack.Dispose();
                partialPack = null;
            }
        }
    }

    /// <summary>
    /// 30-style fallback metadata table (matching host/data/wall_styles_catalog.json),
    /// persistent PNG disk cache with ETag revalidation, same-origin URL validation,
    /// cancellation-safe UnityWebRequestTexture loader (8s timeout), and procedural fallback packs.
    /// </summary>
    public static class HouseStyleLoader
    {
        public static readonly WallStyleMeta[] Catalog =
        {
            new WallStyleMeta("FP_01_CLEAN_DRYWALL", "fp01", 1, "Clean Drywall & Subtle Shadow", 2.0f, 0.15f, 0.002f, "#D8D6D0"),
            new WallStyleMeta("FP_02_70S_FLORAL", "fp02", 1, "Peeling 1970s Floral Wallpaper", 1.5f, 0.20f, 0.004f, "#C4B48C"),
            new WallStyleMeta("FP_03_WATER_PLASTER", "fp03", 1, "Water-Stained Plaster", 2.2f, 0.55f, 0.005f, "#9DA39A"),
            new WallStyleMeta("FP_04_WOOD_DEN", "fp04", 1, "Wood-Paneled Den", 1.8f, 0.30f, 0.003f, "#6E4E37"),
            new WallStyleMeta("FP_05_CRACKED_STUCCO", "fp05", 1, "Cracked Stucco & Hairline Fractures", 2.0f, 0.10f, 0.006f, "#B8B0A4"),
            new WallStyleMeta("FP_06_VICTORIAN_DAMASK", "fp06", 2, "Victorian Damask & Dark Wainscoting", 1.6f, 0.25f, 0.008f, "#4A2528"),
            new WallStyleMeta("FP_07_CENTURY_BRICK", "fp07", 2, "Exposed Century Brick", 2.0f, 0.35f, 0.005f, "#693A2E"),
            new WallStyleMeta("FP_08_CABIN_TIMBER", "fp08", 2, "Rotting Cabin Timber", 2.4f, 0.40f, 0.009f, "#4D3B2B"),
            new WallStyleMeta("FP_09_COLONIAL_LIMEWASH", "fp09", 2, "Colonial Limewash", 2.2f, 0.12f, 0.007f, "#C9C2B2"),
            new WallStyleMeta("FP_10_ART_DECO_MARBLE", "fp10", 2, "Art Deco Tarnished Gold & Marble", 2.5f, 0.72f, 0.006f, "#3B423D"),
            new WallStyleMeta("FP_11_ASYLUM_TILE", "fp11", 3, "Chipped Asylum Tile (Mint Green)", 1.5f, 0.68f, 0.008f, "#7C9B8E"),
            new WallStyleMeta("FP_12_BRUTALIST_CONCRETE", "fp12", 3, "Brutalist Weeping Concrete", 3.0f, 0.58f, 0.010f, "#5C6163"),
            new WallStyleMeta("FP_13_RUSTED_METAL", "fp13", 3, "Rusted Industrial Sheet Metal", 2.0f, 0.45f, 0.011f, "#5E3726"),
            new WallStyleMeta("FP_14_OFFICE_PARTITION", "fp14", 3, "Flickering Fluorescent Office Partition", 1.8f, 0.18f, 0.007f, "#BFB88F"),
            new WallStyleMeta("FP_15_MORGUE_STAINLESS", "fp15", 3, "Morgue Stainless & Grout", 1.6f, 0.88f, 0.006f, "#849299"),
            new WallStyleMeta("FP_16_FLOODED_BAYOU", "fp16", 4, "Flooded Bayou Mold & Cypress", 2.0f, 0.85f, 0.015f, "#1A2E28"),
            new WallStyleMeta("FP_17_CHARRED_FIRE", "fp17", 4, "Charred House-Fire Ash & Timber", 2.2f, 0.08f, 0.014f, "#241E1C"),
            new WallStyleMeta("FP_18_FROST_FREEZER", "fp18", 4, "Frost-Caked Freezer Walls", 1.8f, 0.90f, 0.009f, "#7AA6B8"),
            new WallStyleMeta("FP_19_OVERGROWN_ROOTS", "fp19", 4, "Overgrown Roots & Moss Masonry", 2.5f, 0.62f, 0.018f, "#263B25"),
            new WallStyleMeta("FP_20_TERMITE_COBWEB", "fp20", 4, "Termite-Hollowed Dust & Cobweb", 1.9f, 0.10f, 0.012f, "#574B3E"),
            new WallStyleMeta("FP_21_CHALK_SIGIL_STONE", "fp21", 5, "Chalk-Sigil Basement Stone", 2.2f, 0.35f, 0.016f, "#333438"),
            new WallStyleMeta("FP_22_TALISMAN_CORRIDOR", "fp22", 5, "Talisman-Papered Corridor", 1.4f, 0.15f, 0.020f, "#9E844A"),
            new WallStyleMeta("FP_23_CATACOMB_BONE", "fp23", 5, "Catacomb Bone & Limestone", 1.8f, 0.28f, 0.015f, "#8C8270"),
            new WallStyleMeta("FP_24_CANDLE_CHAPEL", "fp24", 5, "Candle-Waxed Chapel Plaster", 2.0f, 0.50f, 0.014f, "#6B513B"),
            new WallStyleMeta("FP_25_WICKER_TAPESTRY", "fp25", 5, "Woven Wicker & Pagan Tapestry", 1.7f, 0.14f, 0.017f, "#634E34"),
            new WallStyleMeta("FP_26_ORGANIC_FLESH", "fp26", 6, "Breathing Organic Flesh-Wall", 2.0f, 0.92f, 0.045f, "#591A1A"),
            new WallStyleMeta("FP_27_MIRROR_LABYRINTH", "fp27", 6, "Shifting Mirror/Glass Labyrinth", 1.5f, 0.98f, 0.025f, "#89A1A8"),
            new WallStyleMeta("FP_28_UPSIDE_DOWN", "fp28", 6, "Upside-Down Gravity Wallpaper", 1.6f, 0.30f, 0.030f, "#453A54"),
            new WallStyleMeta("FP_29_STATIC_VOID", "fp29", 6, "Static-Glitch Void Geometry", 2.0f, 0.40f, 0.035f, "#1B1E26"),
            new WallStyleMeta("FP_30_FALSE_DOORWAYS", "fp30", 6, "Infinite False-Doorway Hallway", 2.4f, 0.25f, 0.028f, "#2E2924"),
        };

        private static readonly Dictionary<string, WallStyleMeta> ById = BuildIndex();
        private static readonly string[] MapNames = { "albedo", "normal", "rma", "decay", "trim" };

        private static Dictionary<string, WallStyleMeta> BuildIndex()
        {
            var dict = new Dictionary<string, WallStyleMeta>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < Catalog.Length; i++) dict[Catalog[i].styleId] = Catalog[i];
            return dict;
        }

        public static WallStyleMeta GetMeta(string styleId)
        {
            if (!string.IsNullOrEmpty(styleId) && ById.TryGetValue(styleId, out var meta)) return meta;
            return Catalog[0];
        }

        public static string CacheDirectory(string styleId) =>
            Path.Combine(Application.persistentDataPath, "haunt-styles", GetMeta(styleId).styleId);

        public static string ResolvePackUrl(WallStyleMeta meta, string rawPackUrl, string serverBaseUrl)
        {
            if (meta == null) return null;
            string expectedPath = "/styles/" + meta.packSlug + "/";
            if (string.IsNullOrWhiteSpace(serverBaseUrl)) return null;
            if (!Uri.TryCreate(serverBaseUrl.TrimEnd('/') + "/", UriKind.Absolute, out Uri serverUri)) return null;
            if (string.IsNullOrWhiteSpace(rawPackUrl))
                return new Uri(serverUri, expectedPath).AbsoluteUri;
            if (rawPackUrl.StartsWith("/", StringComparison.Ordinal))
            {
                string norm = rawPackUrl.EndsWith("/") ? rawPackUrl : rawPackUrl + "/";
                if (!norm.Equals(expectedPath, StringComparison.OrdinalIgnoreCase)) return null;
                return new Uri(serverUri, norm).AbsoluteUri;
            }
            if (Uri.TryCreate(rawPackUrl.EndsWith("/") ? rawPackUrl : rawPackUrl + "/", UriKind.Absolute, out Uri abs) &&
                string.Equals(abs.Scheme, serverUri.Scheme, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(abs.Host, serverUri.Host, StringComparison.OrdinalIgnoreCase) &&
                abs.Port == serverUri.Port &&
                abs.AbsolutePath.Equals(expectedPath, StringComparison.OrdinalIgnoreCase))
            {
                return abs.AbsoluteUri;
            }
            return null;
        }

        public static StyleLoadSession LoadStylePack(MonoBehaviour runner, string styleId, string stylePackUrl, string serverBaseUrl, Action<StyleTexturePack> onReady)
        {
            var meta = GetMeta(styleId);
            var session = new StyleLoadSession();
            if (runner == null || !runner.isActiveAndEnabled)
            {
                onReady?.Invoke(CreateProceduralFallback(meta));
                return session;
            }
            string resolved = ResolvePackUrl(meta, stylePackUrl, serverBaseUrl);
            session.coroutine = runner.StartCoroutine(LoadRoutine(session, meta, resolved, onReady));
            return session;
        }

        private static IEnumerator LoadRoutine(StyleLoadSession session, WallStyleMeta meta, string baseUrl, Action<StyleTexturePack> onReady)
        {
            var pack = new StyleTexturePack { meta = meta, ownsTextures = true };
            session.partialPack = pack;
            string cacheDir = CacheDirectory(meta.styleId);
            bool anyNetwork = false;

            for (int i = 0; i < MapNames.Length; i++)
            {
                if (session.cancelled) { pack.Dispose(); yield break; }
                string map = MapNames[i];
                string diskPath = Path.Combine(cacheDir, map + ".png");
                string etagPath = diskPath + ".etag";
                Texture2D loaded = TryLoadFromDisk(diskPath, map != "albedo");
                session.inFlightTexture = loaded;
                string savedEtag = TryReadText(etagPath);

                if (!string.IsNullOrEmpty(baseUrl))
                {
                    string url = baseUrl + map + ".png";
                    using (var req = UnityWebRequestTexture.GetTexture(url, nonReadable: false))
                    {
                        req.timeout = 8;
                        if (loaded != null && !string.IsNullOrEmpty(savedEtag))
                            req.SetRequestHeader("If-None-Match", savedEtag);
                        yield return req.SendWebRequest();
                        if (session.cancelled)
                        {
                            session.inFlightTexture = null;
                            if (loaded != null) DestroySingle(loaded);
                            pack.Dispose();
                            yield break;
                        }
                        if (req.responseCode == 304 && loaded != null)
                        {
                            anyNetwork = true;
                        }
                        else if (req.result == UnityWebRequest.Result.Success && req.responseCode == 200)
                        {
                            Texture2D netTex = DownloadHandlerTexture.GetContent(req);
                            if (netTex != null)
                            {
                                session.inFlightTexture = null;
                                if (loaded != null) DestroySingle(loaded);
                                loaded = netTex;
                                loaded.name = meta.styleId + "_" + map;
                                loaded.wrapMode = map == "trim" ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
                                anyNetwork = true;
                                TrySaveToDisk(cacheDir, map + ".png", req.downloadHandler.data);
                                string newEtag = req.GetResponseHeader("ETag");
                                if (!string.IsNullOrEmpty(newEtag)) TrySaveText(etagPath, newEtag);
                            }
                        }
                    }
                }

                if (loaded == null) loaded = CreateProceduralMap(meta, map, 64);
                session.inFlightTexture = null;
                Assign(pack, map, loaded);
            }

            if (session.cancelled) { pack.Dispose(); yield break; }
            session.partialPack = null;
            pack.fromNetwork = anyNetwork;
            onReady?.Invoke(pack);
        }

        private static string TryReadText(string path)
        {
            try { return File.Exists(path) ? File.ReadAllText(path).Trim() : null; }
            catch (Exception) { return null; }
        }

        private static void TrySaveText(string path, string text)
        {
            try { File.WriteAllText(path, text); }
            catch (Exception) { }
        }

        private static void DestroySingle(Texture2D t)
        {
            if (t == null) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(t);
            else UnityEngine.Object.DestroyImmediate(t);
        }

        public static StyleTexturePack CreateProceduralFallback(WallStyleMeta meta, int size = 64)
        {
            meta = meta ?? Catalog[0];
            return new StyleTexturePack
            {
                meta = meta,
                albedo = CreateProceduralMap(meta, "albedo", size),
                normal = CreateProceduralMap(meta, "normal", size),
                rma = CreateProceduralMap(meta, "rma", size),
                decay = CreateProceduralMap(meta, "decay", size),
                trim = CreateProceduralMap(meta, "trim", size),
                fromNetwork = false,
                ownsTextures = true,
            };
        }

        private static Texture2D TryLoadFromDisk(string path, bool linear)
        {
            try
            {
                if (!File.Exists(path)) return null;
                byte[] bytes = File.ReadAllBytes(path);
                if (bytes == null || bytes.Length < 16) return null;
                var tex = new Texture2D(2, 2, TextureFormat.RGBA32, mipChain: true, linear: linear);
                if (!tex.LoadImage(bytes))
                {
                    UnityEngine.Object.DestroyImmediate(tex);
                    return null;
                }
                tex.wrapMode = path.EndsWith("trim.png", StringComparison.OrdinalIgnoreCase) ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
                return tex;
            }
            catch (Exception)
            {
                return null;
            }
        }

        private static void TrySaveToDisk(string dir, string filename, byte[] bytes)
        {
            if (bytes == null || bytes.Length < 16) return;
            try
            {
                Directory.CreateDirectory(dir);
                File.WriteAllBytes(Path.Combine(dir, filename), bytes);
            }
            catch (Exception) { }
        }

        private static void Assign(StyleTexturePack pack, string map, Texture2D tex)
        {
            switch (map)
            {
                case "albedo": pack.albedo = tex; break;
                case "normal": pack.normal = tex; break;
                case "rma": pack.rma = tex; break;
                case "decay": pack.decay = tex; break;
                case "trim": pack.trim = tex; break;
            }
        }

        private static Texture2D CreateProceduralMap(WallStyleMeta meta, string map, int size)
        {
            bool linear = map != "albedo";
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, mipChain: false, linear: linear)
            {
                name = meta.styleId + "_fallback_" + map,
                wrapMode = map == "trim" ? TextureWrapMode.Clamp : TextureWrapMode.Repeat,
            };
            var px = new Color32[size * size];
            float seed = meta.tier * 13.7f + (meta.styleId.GetHashCode() & 0xFF) * 0.19f;
            Color tint = meta.ambientTint;
            for (int y = 0; y < size; y++)
            {
                float v = (y + 0.5f) / size;
                for (int x = 0; x < size; x++)
                {
                    float u = (x + 0.5f) / size;
                    float n = Mathf.PerlinNoise(u * 6f + seed, v * 6f + seed);
                    Color c;
                    if (map == "albedo")
                    {
                        float shade = Mathf.Lerp(0.75f, 1.15f, n);
                        c = new Color(tint.r * shade, tint.g * shade, tint.b * shade, 1f);
                    }
                    else if (map == "normal")
                    {
                        float nx = Mathf.PerlinNoise((u + 0.02f) * 6f + seed, v * 6f + seed) - n;
                        float ny = Mathf.PerlinNoise(u * 6f + seed, (v + 0.02f) * 6f + seed) - n;
                        c = new Color(0.5f + nx * 1.6f, 0.5f + ny * 1.6f, 1f, 1f);
                    }
                    else if (map == "rma")
                    {
                        // Match host/src/style-textures.ts: R = roughness, G = metallic, B = ambient occlusion.
                        float rough = Mathf.Clamp01(1f - meta.wetnessSmoothness + (n - 0.5f) * 0.25f);
                        float ao = Mathf.Lerp(0.72f, 1f, n);
                        c = new Color(rough, 0f, ao, 1f);
                    }
                    else if (map == "decay")
                    {
                        float edge = Mathf.Max(1f - Mathf.Clamp01(v * 5f), 1f - Mathf.Clamp01((1f - v) * 5f));
                        float d = Mathf.Clamp01(edge * 0.7f + n * 0.65f);
                        c = new Color(d, d, d, 1f);
                    }
                    else
                    {
                        bool mold = v < 0.14f || v > 0.86f;
                        float shade = mold ? 0.55f + 0.25f * Mathf.Sin(v * 60f) : 1f;
                        c = new Color(shade, shade, shade, 1f);
                    }
                    px[y * size + x] = c;
                }
            }
            tex.SetPixels32(px);
            tex.Apply(false, false);
            return tex;
        }
    }
}
