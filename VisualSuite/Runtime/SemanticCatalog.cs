using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using UnityEngine;

namespace Haunt.VisualSuite
{
    /// <summary>Shared 300-surface table. Row = 200 * bank + material_id. All data textures are linear.</summary>
    public static class SemanticCatalog
    {
        [Serializable] public sealed class Entry
        {
            public string name, glyphs;
            public string[] aliases;
            public int pattern, x, y, family;
        }
        [Serializable] sealed class Family { public string ramp, edges; }
        [Serializable] sealed class Registry { public Entry[] materials; public Family[] families; public string atlas; }

        public const int Count = 300;
        static Registry registry;
        static Texture2D atlas, patterns;
        static readonly Dictionary<string,int> names = new Dictionary<string,int>(StringComparer.Ordinal);
        static readonly List<Material> shared = new List<Material>(8);
        static readonly Regex caseChange = new Regex("([a-z])([A-Z])");
        static readonly Regex punctuation = new Regex("[^a-z]+");
        static readonly List<int> textureProperties = new List<int>(16);
        static MaterialPropertyBlock allSlots, oneSlot;
        static int maxWords;

        public static Texture2D Patterns { get { Load(); if (!patterns) BuildPatterns(); return patterns; } }
        public static Texture2D Atlas { get { Load(); if (!atlas) BuildAtlas(); return atlas; } }
        public static Entry At(int row) { Load(); return registry.materials[row]; }
        static string Clean(string label) => punctuation.Replace(caseChange.Replace(label ?? "", "$1 $2").ToLowerInvariant(), " ").Trim();
        static void Register(string name, int i)
        {
            string key = Clean(name);
            names[key] = i;
            maxWords = Math.Max(maxWords, key.Split(' ').Length);
        }
        static void Load()
        {
            if (registry != null) return;
            TextAsset text = Resources.Load<TextAsset>("HauntSemanticCatalog");
            if (!text) throw new InvalidOperationException("Missing HauntSemanticCatalog resource");
            var data = JsonUtility.FromJson<Registry>(text.text);
            if (data?.materials?.Length != Count) throw new InvalidOperationException("Incomplete semantic material catalog");
            if (data.families?.Length != 6) throw new InvalidOperationException("Missing Symbols families");
            foreach (Family family in data.families)
                if (family.ramp?.Length != 12 || family.edges?.Length != 4)
                    throw new InvalidOperationException("Invalid Symbols alphabet");
            for (int i = 0; i < Count; i++)
            {
                Entry entry = data.materials[i];
                if (entry.family < 0 || entry.family >= data.families.Length)
                    throw new InvalidOperationException("Invalid Symbols family for " + entry.name);
                if (string.IsNullOrEmpty(entry.glyphs) || entry.glyphs.Length > 31)
                    throw new InvalidOperationException("Invalid glyphs for " + entry.name);
                foreach (string alias in entry.aliases) Register(alias, i);
            }
            for (int i = 0; i < Count; i++) Register(data.materials[i].name, i);
            registry = data;
        }

        /// <summary>Whole words with longest matches first. No guessing from reflectance or color.</summary>
        public static int Match(string label)
        {
            if (string.IsNullOrEmpty(label)) return -1;
            Load();
            string key = Clean(label);
            if (names.TryGetValue(key, out int row)) return row;
            string[] parts = key.Split(' ');
            for (int n = Math.Min(maxWords, parts.Length - 1); n > 0; n--)
                for (int start = 0; start <= parts.Length - n; start++)
                    if (names.TryGetValue(string.Join(" ", parts, start, n), out row)) return row;
            return -1;
        }

        public static int Resolve(Renderer renderer, int submeshIndex)
        {
            if (!renderer || submeshIndex < 0) return -1;
            renderer.GetSharedMaterials(shared);
            Material mat = submeshIndex < shared.Count ? shared[submeshIndex] : null;
            shared.Clear();
            if (!mat || mat.renderQueue > 2500) return -1;
            SemanticSurface surface = renderer.GetComponent<SemanticSurface>();
            if (surface && surface.PreserveTexture) return -1;
            // Imported Shader Graph materials can give their maps arbitrary
            // names. Renderer-specific overrides must protect the same pixels.
            textureProperties.Clear();
            mat.GetTexturePropertyNameIDs(textureProperties);
            bool overrides = textureProperties.Count > 0 && renderer.HasPropertyBlock();
            if (overrides)
            {
                allSlots ??= new MaterialPropertyBlock();
                oneSlot ??= new MaterialPropertyBlock();
                renderer.GetPropertyBlock(allSlots);
                renderer.GetPropertyBlock(oneSlot, submeshIndex);
            }
            foreach (int property in textureProperties)
            {
                if (mat.GetTexture(property)) return -1;
                if (overrides && (allSlots.GetTexture(property) || oneSlot.GetTexture(property))) return -1;
            }
            int id = surface ? surface.ForSlot(submeshIndex) : 0;
            if (id != 0) return id >= 1 && id <= Count ? id - 1 : -1;
            int index = Match(mat.name);
            return index >= 0 ? index : Match(renderer.gameObject.name);
        }

        static Texture2D Data(int width, int height, Color32[] pixels, string name)
        {
            var t = new Texture2D(width, height, TextureFormat.RGBA32, false, true)
            {
                name = name, filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp,
                hideFlags = HideFlags.HideAndDontSave, anisoLevel = 0
            };
            t.SetPixels32(pixels);
            t.Apply(false, true);
            return t;
        }

        static void BuildPatterns()
        {
            var pixels = new Color32[32 * Count];
            for (int row = 0; row < Count; row++)
            {
                Entry m = registry.materials[row];
                pixels[32 * row] = new Color32((byte)m.glyphs.Length, (byte)m.pattern, (byte)m.x, (byte)m.y);
                // The blue lane provides the original 12 characters and four
                // edge strokes without a second texture, atlas or screen pass.
                Family family = registry.families[m.family];
                for (int i = 0; i < Math.Max(16, m.glyphs.Length); i++)
                {
                    byte structural = i < m.glyphs.Length ? (byte)m.glyphs[i] : (byte)0;
                    byte symbol = i < 12 ? (byte)family.ramp[i] : i < 16 ? (byte)family.edges[i - 12] : (byte)0;
                    pixels[32 * row + 1 + i] = new Color32(structural, (byte)m.family, symbol, 255);
                }
            }
            patterns = Data(32, Count, pixels, "Structural patterns");
        }
        static void BuildAtlas()
        {
            byte[] bits = Convert.FromBase64String(registry.atlas);
            if (bits.Length != 16 * 192) throw new InvalidOperationException("Corrupt type atlas");
            var pixels = new Color32[128 * 192];
            for (int i = 0; i < bits.Length; i++)
                for (int bit = 0; bit < 8; bit++)
                {
                    byte ink = (byte)(((bits[i] >> bit) & 1) * 255);
                    pixels[i * 8 + bit] = new Color32(ink, ink, ink, 255);
                }
            atlas = Data(128, 192, pixels, "Structural type");
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        public static void Release()
        {
            foreach (var t in new[] { atlas, patterns })
                if (t)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(t);
                    else UnityEngine.Object.DestroyImmediate(t);
                }
            patterns = atlas = null;
            registry = null;
            names.Clear();
            maxWords = 0;
        }
    }
}
