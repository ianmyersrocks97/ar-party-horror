using System.Collections.Generic;
using ARPartyHorror.Spatial;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Where words that belong to a spot in the room go on the screen. Shares of the screen, bottom up.</summary>
    public static class RoomLabelLogic
    {
        /// <summary>Free of buttons, of the notes and of the haunt's own words.</summary>
        public static readonly Rect Free = Rect.MinMaxRect(0.04f, 0.42f, 0.96f, 0.61f);
        public const int MostAtEdge = 3;
        private const float Gap = 0.004f;

        /// <summary>Big enough to read at arm's length, smaller across the room, never too small to read.</summary>
        public static int FontSize(float meters) => Mathf.RoundToInt(Mathf.Lerp(42f, 26f, Mathf.InverseLerp(1f, 6f, meters)));

        /// <summary>
        /// A point in the camera's space to a point on the screen. False when it is out of sight; the point is then on the side to turn to.
        /// </summary>
        public static bool Project(Matrix4x4 p, Vector3 local, out Vector2 at)
        {
            if (local.z > 0.05f)
            {
                at = new Vector2((p.m00 * local.x / local.z - p.m02 + 1f) * 0.5f, (p.m11 * local.y / local.z - p.m12 + 1f) * 0.5f);
                if (at.x >= 0f && at.x <= 1f && at.y >= 0f && at.y <= 1f) return true;
                // Straight above or below is not left or right: the words stay over the spot.
                if (at.x >= 0f && at.x <= 1f) return false;
            }
            at = new Vector2(local.x < 0f ? 0f : 1f, 0.5f);
            return false;
        }

        /// <summary>Whole box inside the free band.</summary>
        public static Rect Fit(Vector2 centre, Vector2 size)
        {
            float x = Mathf.Clamp(centre.x, Free.xMin + size.x * 0.5f, Mathf.Max(Free.xMin + size.x * 0.5f, Free.xMax - size.x * 0.5f));
            float y = Mathf.Clamp(centre.y, Free.yMin + size.y * 0.5f, Free.yMax - size.y * 0.5f);
            return new Rect(x - size.x * 0.5f, y - size.y * 0.5f, size.x, size.y);
        }

        /// <summary>Moves a box up or down, whichever is nearer, until it covers none of those already placed. False: no room left.</summary>
        public static bool Place(ref Rect box, List<Rect> placed)
        {
            Rect best = box;
            float least = float.MaxValue;
            for (int i = -1; i < placed.Count * 2; i++)
            {
                Rect tried = box;
                if (i >= 0) tried.y = i % 2 == 0 ? placed[i / 2].yMax + Gap : placed[i / 2].yMin - Gap - box.height;
                if (tried.yMin < Free.yMin - 1e-4f || tried.yMax > Free.yMax + 1e-4f) continue;
                float moved = Mathf.Abs(tried.y - box.y);
                if (moved >= least || placed.Exists(p => p.Overlaps(tried))) continue;
                least = moved;
                best = tried;
            }
            if (least == float.MaxValue) return false;
            box = best;
            placed.Add(box);
            return true;
        }
    }

    /// <summary>
    /// All names of places and things in the room, drawn on the glass instead of in the air: always upright, always readable, never on
    /// top of each other or of a button. A target out of sight waits at the edge of the screen with an arrow. The presenters keep
    /// their TextMesh as before; it says what, where and whether, and is no longer drawn itself.
    /// </summary>
    [DefaultExecutionOrder(1000)]   // after every presenter has put its words down
    public sealed class RoomLabels : MonoBehaviour
    {
        private struct Name
        {
            public string text;
            public Vector3 at;
            public Color color;
            public float meters;
            public int rank;        // 0: tap this now, 1: goal of the haunt, 2: just a place
            public bool monster;
        }

        private static readonly List<TextMesh> taken = new List<TextMesh>();
        private static readonly HashSet<TextMesh> prompts = new HashSet<TextMesh>();
        private static readonly HashSet<TextMesh> quietPeers = new HashSet<TextMesh>();
        private readonly List<Name> names = new List<Name>();
        private readonly List<Rect> placed = new List<Rect>();
        private readonly List<Text> pool = new List<Text>();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poseSource;
        private RoomScares scares;
        private BreatherShopController shop;
        private Canvas canvas;
        private Font font;
        private int used;
        private string phantomText;
        private Vector3 phantomAt;
        private float phantomUntil;

        /// <summary>Injects a transient gaslighting edge-label (e.g. "BEHIND YOU") that vanishes the instant the player turns toward it.</summary>
        public void FlashPhantomLabel(string text, Vector3 worldAt, float durationSeconds = 4.5f)
        {
            phantomText = text;
            phantomAt = worldAt;
            phantomUntil = Time.unscaledTime + Mathf.Clamp(durationSeconds, 0.5f, 8f);
        }

        public void ClearPhantomLabel() { phantomUntil = 0f; phantomText = null; }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, RoomScares s,
            BreatherShopController counter = null)
        {
            shop = counter;
            client = c;
            tracker = t;
            poseSource = p;
            scares = s;
        }

        /// <summary>From now on these words are drawn here. Cheap to call every frame. quietPeer = rank 2, in-view only.</summary>
        public static void Take(TextMesh words, bool prompt = false, bool quietPeer = false)
        {
            if (words == null) return;
            var own = words.GetComponent<MeshRenderer>();
            if (own.forceRenderingOff) return;
            own.forceRenderingOff = true;   // "enabled" stays what the presenters say it is
            taken.Add(words);
            if (prompt) prompts.Add(words);
            if (quietPeer) quietPeers.Add(words);
        }

        private void LateUpdate()
        {
            Camera camera = tracker != null && tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            names.Clear();
            if (camera != null && (shop == null || !shop.SpatialShopOpen) && (scares == null || !scares.GlassInUse))
            {
                Collect(camera.transform.position);
                Places(camera.transform.position);
                CollectPhantom(camera.transform.position, camera.transform.forward);
            }
            Draw(camera);
        }

        private void OnDisable() { names.Clear(); ClearPhantomLabel(); if (canvas != null) canvas.enabled = false; }

        private void CollectPhantom(Vector3 eye, Vector3 forward)
        {
            if (string.IsNullOrEmpty(phantomText) || Time.unscaledTime >= phantomUntil) return;
            if (Vector3.Angle(forward, phantomAt - eye) < 24f) { ClearPhantomLabel(); return; }
            names.Add(new Name
            {
                text = phantomText, at = phantomAt, color = new Color(1f, 0.34f, 0.30f, 0.92f),
                meters = Mathf.Max(1.2f, Vector3.Distance(eye, phantomAt)), rank = 1, monster = false,
            });
        }

        private void Collect(Vector3 eye)
        {
            for (int i = taken.Count - 1; i >= 0; i--)
            {
                TextMesh words = taken[i];
                if (words == null) { prompts.Remove(words); quietPeers.Remove(words); taken.RemoveAt(i); continue; }
                if (!words.gameObject.activeInHierarchy || string.IsNullOrWhiteSpace(words.text) || !words.GetComponent<MeshRenderer>().enabled) continue;
                if (words.TryGetComponent(out ThingBody prop) && prop.Cabinet && !prop.RoomVisible) continue;
                Vector3 at = words.transform.position;
                names.Add(new Name
                {
                    text = words.text, at = at, color = words.color, meters = Vector3.Distance(eye, at),
                    rank = prompts.Contains(words) ? 0 : quietPeers.Contains(words) ? 2 : 1,
                    monster = words.TryGetComponent(out MonsterBody body) && body.Key != null,
                });
            }
        }

        /// <summary>Quiet names of the places of this room, three at most and only while playing.</summary>
        private void Places(Vector3 eye)
        {
            var room = tracker != null ? tracker.GameLocation : null;
            RoomPackageV2 package = poseSource != null ? poseSource.ActivePackage : null;
            if (client == null || !RoomHauntLogic.Allowed(client.View, client.ActionsPaused) || room == null || !room.IsRoomLocationValid ||
                !tracker.HasAlignment || package?.nodeBindings == null || package.frameId != room.RoomFrameId) return;
            int goals = names.Count;
            foreach (RoomNodeBindingV2 node in package.nodeBindings)
            {
                if (node == null || node.forbidden || string.IsNullOrEmpty(node.nodeId) ||
                    !room.TryRoomToWorldPosition(node.GetUnityRoomPosition(package, tracker.LastFrameConvention), out Vector3 at)) continue;
                at.y += 1.2f;
                // A goal in the same place says more than its name.
                bool said = false;
                for (int i = 0; i < goals && !said; i++)
                    said = new Vector2(names[i].at.x - at.x, names[i].at.z - at.z).sqrMagnitude < 0.36f;
                if (!said) names.Add(new Name { text = node.nodeId.Replace('-', ' ').ToUpperInvariant(), at = at, color = new Color(0.80f, 0.78f, 0.68f, 0.75f), meters = Vector3.Distance(eye, at), rank = 2 });
            }
        }

        private void Draw(Camera camera)
        {
            used = 0;
            if (names.Count > 0)
            {
                if (canvas == null) Build();
                names.Sort((a, b) => a.rank != b.rank ? a.rank - b.rank : a.meters.CompareTo(b.meters));
                placed.Clear();
                HudBand key = HauntArHudBands.CornerBand;   // "My role", "My notebook"
                placed.Add(Rect.MinMaxRect(key.xMin, key.yMin, key.xMax, key.yMax));
                Vector2 screen = ((RectTransform)canvas.transform).rect.size;
                int edge = 0, places = 0;
                foreach (Name name in names)
                {
                    Vector3 local = camera.transform.InverseTransformPoint(name.at);
                    bool seen = RoomLabelLogic.Project(camera.projectionMatrix, local, out Vector2 at);
                    // At the edge only goals: a place is no errand, a prompt needs its thing in view, and a monster is not given away.
                    if (!seen && (name.rank != 1 || name.monster || edge >= RoomLabelLogic.MostAtEdge)) continue;
                    if (name.rank == 2 && places >= 3) continue;
                    string words = seen || at.x > 0f && at.x < 1f ? name.text : at.x <= 0f ? "‹ " + name.text : name.text + " ›";
                    Text label = Next();
                    label.text = words;
                    label.fontSize = RoomLabelLogic.FontSize(name.meters) - (name.rank == 2 ? 6 : 0);
                    label.color = name.color;
                    float widest = RoomLabelLogic.Free.width * 0.6f * screen.x;
                    float wide = Mathf.Min(label.preferredWidth, widest);
                    label.rectTransform.sizeDelta = new Vector2(wide + 2f, 0f);   // preferredHeight wraps to this
                    Rect box = RoomLabelLogic.Fit(at, new Vector2((wide + 2f) / screen.x, label.preferredHeight / screen.y));
                    if (scares != null && scares.Covers(box) || !RoomLabelLogic.Place(ref box, placed)) { used--; continue; }
                    label.rectTransform.anchorMin = label.rectTransform.anchorMax = box.center;
                    label.rectTransform.anchoredPosition = Vector2.zero;
                    label.rectTransform.sizeDelta = new Vector2(wide + 2f, box.height * screen.y);
                    if (!seen) edge++;
                    if (name.rank == 2) places++;
                }
            }
            if (canvas == null) return;
            canvas.enabled = used > 0;
            for (int i = 0; i < pool.Count; i++) if (pool[i].gameObject.activeSelf != i < used) pool[i].gameObject.SetActive(i < used);
        }

        private Text Next()
        {
            if (used == pool.Count)
            {
                Text label = B4Ui.MakeText(canvas.transform, "Name", "", 40, font, TextAnchor.MiddleCenter, Color.white);
                var shadow = label.gameObject.AddComponent<Outline>();
                shadow.effectColor = new Color(0f, 0f, 0f, 0.85f);
                shadow.effectDistance = new Vector2(2f, -2f);
                pool.Add(label);
            }
            pool[used].gameObject.SetActive(true);
            return pool[used++];
        }

        private void Build()
        {
            canvas = B4Ui.MakeCanvas("RoomLabelsCanvas", 35, transform);   // over the lens, under every HUD
            RoomHauntEffects.Release(canvas.GetComponent<GraphicRaycaster>());
            font = Resources.Load<Font>("Badge/Roboto-Bold");
            Canvas.ForceUpdateCanvases();
        }
    }
}
