using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Resources/Things/things.json: which model belongs to which roster entry, and where heads, collars and gear sit.</summary>
    public sealed class ThingRoster
    {
        public sealed class Entry
        {
            public string id, name, slug, belief, slot;
            public string hand;                  // profession: the raised hand's sign, or "rod" / "bag" for a fist round the item
            public float[] grip;                 // size, grip point x y on the item, yaw, roll, push away from the lens
            public float width;                  // clothes: how wide on the card
            public float[] arms, sleeve;         // clothes: bare arms (shoulder x y, way out x y, forward), or the colour of the long sleeve
        }
        /// <summary>Measured on the model itself: x right, y up, z out of the face; the longest side is 1.</summary>
        public sealed class Fit { public string slug; public float[] lo, hi; public float eye, chin, w, front, back, cx, cz;
            /// <summary>Heads, in card units: top of the skull, and its width, front and back at the heights in <see cref="At"/>.</summary>
            public float crown; public float[] wide, deepF, deepB;
            /// <summary>Average painted colour of the skin and of real painted hair.</summary>
            public float[] tone, hairTone;

            private static readonly float[] At = { -.2f, -.05f, .1f, .2f, .3f, .4f, .5f, .6f };
            public float Wide(float y) => Read(wide, y);
            public float Front(float y) => Read(deepF, y);
            public float Back(float y) => Read(deepB, y);
            private static float Read(float[] row, float y)
            {
                int i = 0;
                while (i < At.Length - 2 && y > At[i + 1]) i++;
                return Mathf.Lerp(row[i], row[i + 1], Mathf.InverseLerp(At[i], At[i + 1], y));
            }
        }

        public Entry[] items, beliefs, professions, hairs;
        public string[] heads;
        public Fit[] fit;
    }

    /// <summary>
    /// The coloured models of the roster: items, heads, belief clothes and profession accessories. Meshes and pictures live in
    /// Resources/Things; one shared material per model.
    /// </summary>
    public static class Things
    {
        public const string ShaderName = "Hidden/Haunt/Thing";

        private static ThingRoster roster;
        private static Dictionary<string, string> slugOfItem;
        private static Dictionary<string, ThingRoster.Fit> fits;
        private static readonly Dictionary<string, Material> Materials = new Dictionary<string, Material>(StringComparer.Ordinal);
        private static readonly Dictionary<string, Texture2D> Icons = new Dictionary<string, Texture2D>(StringComparer.Ordinal);

        public static ThingRoster Roster
        {
            get
            {
                if (roster != null) return roster;
                var text = Resources.Load<TextAsset>("Things/things");
                roster = JsonConvert.DeserializeObject<ThingRoster>(text.text);
                slugOfItem = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var item in roster.items) slugOfItem[item.id] = item.slug;
                fits = new Dictionary<string, ThingRoster.Fit>(StringComparer.Ordinal);
                foreach (var fit in roster.fit) fits[fit.slug] = fit;
                return roster;
            }
        }

        /// <summary>Model of a roster item id such as D209; null when Ian has no sculpt of it.</summary>
        public static string SlugOf(string sourceId) =>
            Roster != null && sourceId != null && slugOfItem.TryGetValue(sourceId, out string slug) ? slug : null;

        public static string NameOf(string sourceId) => Array.Find(Roster.items, i => i.id == sourceId)?.name ?? "";

        public static ThingRoster.Fit FitOf(string slug) => Roster != null && fits.TryGetValue(slug, out var fit) ? fit : null;

        /// <summary>The model with its picture on, longest side 1, middle at the origin. Null when it is not in the build.</summary>
        public static GameObject Make(string slug, Transform parent)
        {
            var prefab = Resources.Load<GameObject>("Things/" + slug);
            if (prefab == null) { Debug.LogWarning("[Things] no model for " + slug); return null; }
            if (!Materials.TryGetValue(slug, out Material material) || material == null)
            {
                material = new Material(Shader.Find(ShaderName)) { name = "Thing " + slug };
                material.SetTexture("_Skin", Resources.Load<Texture2D>("Things/" + slug + "-skin") ?? Texture2D.whiteTexture);
                material.SetTexture("_Mask", Resources.Load<Texture2D>("Things/" + slug + "-mask") ?? Texture2D.whiteTexture);
                Materials[slug] = material;
            }
            var root = new GameObject("Thing " + slug);
            root.transform.SetParent(parent, false);
            UnityEngine.Object.Instantiate(prefab, root.transform, false);
            foreach (var part in root.GetComponentsInChildren<MeshRenderer>())
            {
                part.sharedMaterial = material;
                part.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                part.receiveShadows = false;
                part.gameObject.layer = 2; // Ignore Raycast
            }
            return root;
        }

        /// <summary>Small see-through picture of a model for buttons. Drawn once, on first use.</summary>
        public static Texture2D Icon(string slug)
        {
            if (slug == null) return null;
            if (Icons.TryGetValue(slug, out Texture2D icon) && icon != null) return icon;
            icon = Photo(root =>
            {
                GameObject thing = Make(slug, root);
                if (thing == null) return;
                Vector3 size = thing.GetComponentInChildren<MeshFilter>().sharedMesh.bounds.size;
                // flat things lying down are tipped toward the lens, flat things standing sideways are turned to it
                bool lying = size.y < 0.35f * Mathf.Min(1f, Mathf.Max(size.x, size.z)), edge = !lying && size.x < 0.35f * size.z;
                thing.transform.localRotation = Quaternion.Euler(lying ? -55f : 0f, 0f, 0f) * Quaternion.Euler(0f, edge ? 110f : 200f, 0f);
            }, Vector3.zero, 1.12f, 192);
            Icons[slug] = icon;
            return icon;
        }

        /// <summary>
        /// Builds something far under the house, photographs it from the front (camera looks along +z, so models are turned round) and
        /// throws it away.
        /// </summary>
        public static Texture2D Photo(Action<Transform> build, Vector3 middle, float span, int pixels)
        {
            var stage = new GameObject("Thing Photo Stage");
            stage.transform.position = new Vector3(0f, -900f, 0f);
            var target = RenderTexture.GetTemporary(pixels * 2, pixels * 2, 24, RenderTextureFormat.ARGB32); // twice the size, halved below: smooth edges
            var small = RenderTexture.GetTemporary(pixels, pixels, 0, RenderTextureFormat.ARGB32);
            RenderTexture before = RenderTexture.active;
            try
            {
                build(stage.transform);
                var lens = new GameObject("Lens").AddComponent<Camera>();
                lens.enabled = false;
                lens.cameraType = CameraType.Preview; // keeps the bodycam darkness and grain off the picture
                lens.transform.SetParent(stage.transform, false);
                lens.transform.localPosition = middle + Vector3.back * 6f;
                lens.orthographic = true;
                lens.orthographicSize = span * 0.5f;
                lens.nearClipPlane = 0.1f;
                lens.farClipPlane = 12f;
                lens.clearFlags = CameraClearFlags.SolidColor;
                lens.backgroundColor = Color.clear;
                lens.allowHDR = false;
                lens.targetTexture = target;
                lens.Render();
                lens.targetTexture = null;
                target.filterMode = FilterMode.Bilinear;
                Graphics.Blit(target, small);
                RenderTexture.active = small;
                var picture = new Texture2D(pixels, pixels, TextureFormat.RGBA32, false) { name = "Thing Photo", wrapMode = TextureWrapMode.Clamp };
                picture.ReadPixels(new Rect(0, 0, pixels, pixels), 0, 0);
                picture.Apply(false, false);
                return picture;
            }
            finally
            {
                RenderTexture.active = before;
                RenderTexture.ReleaseTemporary(target);
                RenderTexture.ReleaseTemporary(small);
                stage.SetActive(false); // Destroy waits for the end of the frame; the next photo may be taken before that
                Kill(stage);
            }
        }

        public static void Kill(UnityEngine.Object o)
        {
            if (o == null) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(o); else UnityEngine.Object.DestroyImmediate(o);
        }

        // ------------------------------------------------------------------ words that floated where an object belongs

        private static readonly (string start, string slug, float size)[] Fixtures =
        {
            ("Mirror", "bagua-mirror", .55f), ("Brazier", "incense-burner", .6f), ("Torch", "candle", .35f), ("Evidence", "whistleblower-file", .35f),
            ("Core", "battery", .35f), ("Page", "tax-document", .3f), ("Read here", "truth-notebook", .35f), ("Lamp", "crescent-lantern", .45f),
            ("Bell", "cathedral-bell", .4f), ("Stone (", "rune-stone", .4f), ("Grave", "rune-stone", .6f), ("Circle", "candle", .4f),
            ("Light here", "candle", .4f), ("Keepsake", "family-photo", .3f), ("Crushed", "brick", .4f), ("Fragment", "fu-talisman", .3f),
            ("Ward", "fu-talisman", .35f), ("Place Ward", "fu-talisman", .35f), ("Seal", "anchor", .5f), ("CRUSH", "anchor", .5f),
            ("Anchor", "rune-stone", .45f), ("Burning", "rune-stone", .45f), ("Burned out", "rune-stone", .45f),
        };

        public static bool FixtureFor(string label, out string slug, out float size)
        {
            if (label != null)
                foreach (var f in Fixtures)
                    if (label.StartsWith(f.start, StringComparison.Ordinal)) { slug = f.slug; size = f.size; return true; }
            slug = null; size = 0f;
            return false;
        }

        /// <summary>Stands the real object under floating words such as "Mirror"; the words stay just above it.</summary>
        public static void Under(TextMesh words, Vector3 floor)
        {
            bool wanted = FixtureFor(words.text, out string slug, out float size);
            if (!words.TryGetComponent(out ThingBody body))
            {
                if (!wanted) return;
                body = words.gameObject.AddComponent<ThingBody>();
            }
            body.Show(slug, size);
            if (!wanted) return;
            float middle = Mathf.Max(size * 0.5f + 0.02f, words.transform.position.y - floor.y - size * 0.5f - 0.12f);
            body.Place(floor + Vector3.up * middle);
        }
    }

    /// <summary>One roster object in the room, turning slowly.</summary>
    public sealed class ThingBody : MonoBehaviour
    {
        private Transform model;

        public string Slug { get; private set; }
        public Vector3 Position => model != null ? model.position : transform.position;

        public void Show(string slug, float size)
        {
            if (slug != Slug)
            {
                Slug = slug;
                if (model != null) Things.Kill(model.gameObject);
                GameObject made = slug != null ? Things.Make(slug, transform) : null;
                model = made != null ? made.transform : null;
            }
            if (model != null) model.localScale = Vector3.one * size;
        }

        public void Place(Vector3 middle)
        {
            if (model == null) return;
            float turn = MonsterBody.Paused ? model.eulerAngles.y : Time.unscaledTime * 40f % 360f;
            model.SetPositionAndRotation(middle, Quaternion.Euler(0f, turn, 0f));
        }
    }
}
