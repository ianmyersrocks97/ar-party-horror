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
                Vector4 wear = ItemWear.For(slug);
                if (wear.x > 0 && Resources.Load<Texture2D>("CasePatina") is Texture2D patina)
                {
                    material.SetVector("_ItemWear", wear);
                    material.SetTexture("_Patina", patina);
                    material.EnableKeyword("HAUNT_ITEM_WEAR");
                }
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

        // ------------------------------------------------------------------ objects in the room: loaded when needed, used again

        public const int PoolMax = 6;
        private static readonly Dictionary<string, ResourceRequest[]> Coming = new Dictionary<string, ResourceRequest[]>(StringComparer.Ordinal);
        private static readonly List<(string slug, GameObject root)> Idle = new List<(string, GameObject)>();

        /// <summary>How many objects wait to be used again.</summary>
        public static int Pooled => Idle.Count;

        /// <summary>Asks for a model and its pictures without stopping the game for them; true once they are here.</summary>
        public static bool Fetch(string slug)
        {
            if (!Application.isPlaying) return true;
            if (!Coming.TryGetValue(slug, out ResourceRequest[] parts))
                Coming[slug] = parts = new[]
                {
                    Resources.LoadAsync<GameObject>("Things/" + slug), Resources.LoadAsync<Texture2D>("Things/" + slug + "-skin"), Resources.LoadAsync<Texture2D>("Things/" + slug + "-mask"),
                };
            return Array.TrueForAll(parts, p => p.isDone);
        }

        /// <summary>An object as from Make, but one that was given back before if there is one.</summary>
        public static GameObject Borrow(string slug, Transform parent)
        {
            Idle.RemoveAll(i => i.root == null);
            int at = Idle.FindIndex(i => i.slug == slug);
            if (at < 0) return Make(slug, parent);
            GameObject root = Idle[at].root;
            Idle.RemoveAt(at);
            root.transform.SetParent(parent, false);
            root.transform.localPosition = Vector3.zero;
            root.transform.localRotation = Quaternion.identity;
            root.transform.localScale = Vector3.one;
            root.SetActive(true);
            return root;
        }

        public static void GiveBack(string slug, GameObject root)
        {
            if (root == null) return;
            root.SetActive(false);
            root.transform.SetParent(null, false);
            if (Materials.TryGetValue(slug, out Material material))
                foreach (var part in root.GetComponentsInChildren<MeshRenderer>(true)) part.sharedMaterial = material;
            Idle.Add((slug, root));
            if (Idle.Count <= PoolMax) return;
            Kill(Idle[0].root);
            Idle.RemoveAt(0);
        }

        /// <summary>Small see-through picture of a model for buttons. Drawn once, on first use.</summary>
        public static Texture2D Icon(string slug)
        {
            if (slug == null) return null;
            if (Icons.TryGetValue(slug, out Texture2D icon) && icon != null) return icon;
            icon = Photo(root => PoseIcon(slug,root), Vector3.zero, 1.12f, 192);
            Icons[slug] = icon;
            return icon;
        }

        // The render checks use exactly the same pose as the catalogue.
        public static GameObject PoseIcon(string slug,Transform root)
        {
            GameObject thing = Make(slug, root);
            if (thing != null)
            {
                Vector3 size = thing.GetComponentInChildren<MeshFilter>().sharedMesh.bounds.size;
                // flat things lying down are tipped toward the lens, flat things standing sideways are turned to it
                bool lying = size.y < 0.35f * Mathf.Min(1f, Mathf.Max(size.x, size.z)), edge = !lying && size.x < 0.35f * size.z;
                thing.transform.localRotation = Quaternion.Euler(lying ? -55f : 0f, 0f, 0f) * Quaternion.Euler(0f, edge ? 110f : 200f, 0f);
            }
            return thing;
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

        private static readonly (string start, string slug)[] Fixtures =
        {
            ("Mirror", "bagua-mirror"), ("Brazier", "incense-burner"), ("Torch", "candle"), ("Evidence", "whistleblower-file"),
            ("Core", "battery"), ("Page", "tax-document"), ("Read here", "truth-notebook"), ("Lamp", "crescent-lantern"),
            ("Bell", "cathedral-bell"), ("Stone (", "rune-stone"), ("Grave", "rune-stone"), ("Circle", "candle"),
            ("Light here", "candle"), ("Keepsake", "family-photo"), ("Crushed", "brick"), ("Fragment", "fu-talisman"),
            ("Ward", "fu-talisman"), ("Place Ward", "fu-talisman"), ("Seal", "anchor"), ("CRUSH", "anchor"),
            ("Anchor", "rune-stone"), ("Burning", "rune-stone"), ("Burned out", "rune-stone"),
        };

        public static bool FixtureFor(string label, out string slug)
        {
            if (label != null)
                foreach (var f in Fixtures)
                    if (label.StartsWith(f.start, StringComparison.Ordinal)) { slug = f.slug; return true; }
            slug = null;
            return false;
        }

        /// <summary>
        /// Puts the real object belonging to words such as "Mirror" into a cabinet in the nearest wall. The words go along; only without
        /// a wall do they stay over the place itself.
        /// </summary>
        public static void Under(TextMesh words, Vector3 floor)
        {
            RoomLabels.Take(words);
            bool wanted = FixtureFor(words.text, out string slug);
            if (!words.TryGetComponent(out ThingBody body))
            {
                if (!wanted) return;
                body = words.gameObject.AddComponent<ThingBody>();
            }
            body.Show(slug);
            if (!wanted) return;
            body.Place(floor, floor);
            if (body.Cabinet.Mount == null) return;
            // The cabinet is the words' child: it must not come along when they move.
            Transform cabinet = body.Cabinet.transform;
            Vector3 at = cabinet.position;
            Quaternion facing = cabinet.rotation;
            words.transform.position = body.Cabinet.Top + Vector3.up * 0.06f;
            cabinet.SetPositionAndRotation(at, facing);
        }
    }

    /// <summary>One roster object of the haunt, in a cabinet. The rules know a place on the floor; the cabinet hangs in the wall next to it.</summary>
    public sealed class ThingBody : MonoBehaviour
    {
        /// <summary>May hang at any place of the room: it is opened by whoever stands before it.</summary>
        public bool Loot;
        public bool Pinned;
        private const float NearPlace = 1.5f, LookAgainSeconds = 1f, MovedMeters = 0.6f;
        private WallMount mount;
        private PlaySpot spot;
        private Vector3 around, asked;
        private float nextLook;
        private float nextStand;
        private Vector3 lastRequest, standPoint, standNormal;
        public bool SpaceAvailable { get; private set; }
        public bool RoomVisible { get; private set; }
        public bool Reachable => RoomVisible && Cabinet && Cabinet.gameObject.activeInHierarchy &&
            (!Eye || Vector3.Dot(Eye.transform.position - Cabinet.transform.position, Cabinet.transform.forward) > 0f);
        public static RoomLocationTracker Tracker;

        public string Slug { get; private set; }
        public WallCabinet Cabinet { get; private set; }
        public Vector3 Position => Cabinet != null ? Cabinet.ItemAt : transform.position;

        public void Show(string slug)
        {
            if (slug == Slug) return;
            Slug = slug;
            if (slug != null && Cabinet != null) { Cabinet.Put(slug); return; }
            if (Cabinet != null) Things.Kill(Cabinet.gameObject);
            Cabinet = null;
            Let();
        }

        /// <param name="floor">The place the rules know.</param>
        /// <param name="aside">Where it stands when there is no wall near by.</param>
        public void Place(Vector3 floor, Vector3 aside)
        {
            if (Slug == null) return;
            Hang(floor, aside);
        }

        /// <summary>The cabinet of a box: it hangs there whether or not something is in it.</summary>
        public void Hang(Vector3 floor, Vector3 aside)
        {
            if (Cabinet == null) Cabinet = WallCabinet.Make(transform, Slug);
            // The PC said where in this room a cabinet has a place. The nearest of those, and it stays there.
            if (spot != null && (!PlaySpace.On || !PlaySpace.Items.Contains(spot) || (asked - floor).sqrMagnitude > MovedMeters * MovedMeters)) Let();
            if (!Pinned && spot == null && PlaySpace.On && (spot = PlaySpace.TakeItem(floor, this, Loot ? float.MaxValue : NearPlace)) != null)
            {
                WallMounts.Release(mount);
                mount = null;
                nextLook = 0f;
                asked = floor;
            }
            if (spot != null)
            {
                floor = spot.at + spot.inward * .4f;
                // Wall spots lie on the wall, floor spots are half a cabinet deep into the room.
                aside = spot.at + spot.inward * (WallCabinet.Deep * (spot.wall ? 1f : .5f) + WallMounts.Clearance);
            }
            if (!Pinned && Tracker && Tracker.LocalFrame != null)
            {
                Vector3 delta = RoomVisibility.LocalPoint(Tracker.Layers, Tracker.Zones, aside) - aside;
                aside += delta;
                floor += delta;
            }
            if (mount != null && (around - floor).sqrMagnitude > MovedMeters * MovedMeters) Let();   // another place, or the room was corrected
            if (mount == null && (spot == null || spot.wall) && Time.unscaledTime >= nextLook)
            {
                nextLook = Time.unscaledTime + LookAgainSeconds;
                if (WallMounts.TryTake(floor, WallCabinet.Half + Vector2.one * 0.04f, out mount, spot != null ? 1f : WallMounts.MaxMeters, Cabinet)) around = floor;
            }
            Camera camera = Eye != null ? Eye : Camera.main;
            Vector3 eye = camera != null ? camera.transform.position : aside + new Vector3(0f, 1.4f, -1f);
            float dt = MonsterBody.Paused ? 0f : Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            if (mount != null) WallMounts.Follow(mount, dt);
            // On the floor it turns to the player once, and then stands still like furniture.
            Vector3 front = spot != null ? spot.inward : mount == null && Cabinet.Placed ? Cabinet.transform.forward : eye - aside;
            // The tutorial provider already chose and pinned each lesson target.
            if (Pinned || mount != null)
            {
                SpaceAvailable = true;
                nextStand = 0f;
            }
            else if (!Tracker || Time.unscaledTime >= nextStand || (lastRequest - aside).sqrMagnitude > .0025f)
            {
                // A crowded room may need fifteen footprint tests per cabinet. Stagger those
                // checks over five updates per second. Door changes and taps still gate every frame.
                nextStand = Time.unscaledTime + .16f + (GetInstanceID() & 7) * .005f;
                lastRequest = aside;
                SpaceAvailable = WallMounts.TryStand(floor, ref aside, ref front, Cabinet);
                standPoint = aside;
                standNormal = front;
            }
            else { aside = standPoint; front = standNormal; }
            Cabinet.Hang(mount, aside, front);
            Vector3 face = Cabinet.transform.position + Cabinet.transform.forward * .04f;
            RoomVisible = SpaceAvailable && (!Eye || ((mount == null || Vector3.Dot(eye - mount.at, mount.inward) > 0f) &&
                RoomVisibility.Clear(Tracker ? Tracker.Zones : null, WallMounts.Room, eye, face)));
            if (Cabinet.gameObject.activeSelf != RoomVisible) Cabinet.gameObject.SetActive(RoomVisible);
            if (!RoomVisible) return;
            Cabinet.Step(eye, camera != null ? camera.transform.forward : Vector3.forward, dt);
        }

        /// <summary>The tracked phone camera, set by RoomHauntEffects.</summary>
        public static Camera Eye;

        private void Let()
        {
            WallMounts.Release(mount);
            if (spot != null && ReferenceEquals(spot.owner, this)) spot.owner = null;
            mount = null;
            spot = null;
            nextStand = 0f;
            nextLook = 0f;
        }

        private void OnDisable() { RoomVisible = false; Let(); }
    }
}
