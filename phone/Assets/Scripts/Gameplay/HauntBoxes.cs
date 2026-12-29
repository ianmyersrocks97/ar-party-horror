using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The cabinets with things for the bag. The host decides where they are and what is in them; here they hang on this player's walls.
    /// Walking up to one asks the host to open it, and only its answer brings an object into the room. A tap takes it.
    /// </summary>
    public sealed class HauntBoxes
    {
        public delegate bool Locate(string nodeId, out Vector3 floor);

        public const float AskAgainSeconds = 1.5f, TapMeters = 3f, TapDegrees = 9f;

        private sealed class Box
        {
            public BagBox state;
            public BagFound inside;
            public ThingBody body;
            public TextMesh label;
            public float nextAsk;
            public float nextDepth;
            public bool blocked;
            public bool looked;
        }

        private readonly Dictionary<string, Box> boxes = new Dictionary<string, Box>(StringComparer.Ordinal);
        private readonly List<string> gone = new List<string>();
        private RoomHauntEffects effects;
        private BagController bag;

        public int Count => boxes.Count;

        /// <summary>Null: no bag, so no cabinets.</summary>
        public void Read(BagState now)
        {
            gone.Clear();
            foreach (string id in boxes.Keys) if (now == null || !now.boxes.Exists(b => b.id == id)) gone.Add(id);
            foreach (string id in gone) { if (boxes[id].body != null) Things.Kill(boxes[id].body.gameObject); boxes.Remove(id); }
            if (now == null) return;
            foreach (BagBox next in now.boxes)
            {
                if (!boxes.TryGetValue(next.id, out Box box)) boxes[next.id] = box = new Box();
                if (next.Shut) box.looked = false;
                box.state = next;
                box.inside = next.Shut ? null : now.here.Find(f => f.boxId == next.id);
            }
        }

        public void Hide()
        {
            foreach (Box box in boxes.Values) if (box.body != null && box.body.gameObject.activeSelf) box.body.gameObject.SetActive(false);
        }

        public void Place(Transform parent, MinotaurClient client, Camera camera, Dictionary<string, int> crowd, Locate locate, Func<Vector3, int, Vector3> beside)
        {
            Vector3 eye = camera.transform.position;
            Box best = null;
            float bestAngle = TapDegrees;
            bool tapped = Tapped(camera, out Ray tap);
            foreach (Box box in boxes.Values)
            {
                if (!locate(box.state.nodeId, out Vector3 floor))
                {
                    if (box.body) box.body.gameObject.SetActive(false);
                    continue;
                }
                crowd.TryGetValue(box.state.nodeId, out int n);
                crowd[box.state.nodeId] = n + 1;
                if (box.body == null) Make(box, parent);
                if (!box.body.gameObject.activeSelf) box.body.gameObject.SetActive(true);
                Step(box, floor, beside(floor, n), eye, tapped);
                WallCabinet cabinet = box.body.Cabinet;
                if (!box.body.Reachable || box.blocked || MonsterBody.Paused || client.ActionsPaused) continue;
                if (box.state.Shut)
                {
                    if (!cabinet.Faced || Time.unscaledTime < box.nextAsk) continue;
                    box.nextAsk = Time.unscaledTime + AskAgainSeconds;
                    client.Bag("bagOpen", box.state.id);
                }
                else if (box.state.scare && !box.looked && cabinet.Faced && cabinet.Opened > 0.3f)
                {
                    box.looked = true;
                    if (effects == null) effects = UnityEngine.Object.FindObjectOfType<RoomHauntEffects>();
                    if (effects != null) effects.ShowSurface(RoomSurfaceEffect.Eyes, cabinet.transform.position, cabinet.transform.forward, WallCabinet.Half.x * 1.7f, eye, WallCabinet.Half.y * 1.6f);
                    HauntSounds.Play("sting", 0.7f, cabinet.transform.position);
                }
                if (!tapped || !cabinet.Shows || Vector3.Distance(eye, cabinet.transform.position) > TapMeters) continue;
                float angle = Vector3.Angle(tap.direction, cabinet.ItemAt - tap.origin);
                if (angle < bestAngle) { bestAngle = angle; best = box; }
            }
            if (best?.inside == null) return;
            if (bag == null) bag = UnityEngine.Object.FindObjectOfType<BagController>();
            if (bag != null) bag.Take(best.inside.id);
        }

        private static void Step(Box box, Vector3 floor, Vector3 aside, Vector3 eye, bool tapped)
        {
            box.body.Hang(floor, aside);
            WallCabinet cabinet = box.body.Cabinet;
            if (!box.body.Reachable || !ThingBody.Tracker || (!cabinet.Faced && !cabinet.Shows))
            {
                box.nextDepth = 0f;
                box.blocked = false;
            }
            else if (tapped || Time.unscaledTime >= box.nextDepth)
            {
                box.nextDepth = Time.unscaledTime + .2f;
                box.blocked = ThingBody.Tracker.DepthBlocks(cabinet.transform.position);
            }
            if (box.body.Reachable && (cabinet.Shows || cabinet.Faced) && cabinet.BehindCabinet(eye))
            {
                box.blocked = true;
                box.nextDepth = 0f;
            }
            if (!box.body.Reachable || box.blocked)
            {
                if (box.label.text.Length != 0) box.label.text = "";
                return;
            }
            cabinet.Put(box.inside != null ? Things.SlugOf(box.inside.typeId) : null);
            cabinet.Locked = box.state.Shut;
            cabinet.Searched = box.state.state == "LOOTED" || box.state.state == "EMPTY";
            string words = cabinet.Shows && box.inside != null ? box.inside.name.ToUpperInvariant() + "\nTAP TO TAKE" : "";
            if (box.label.text != words) box.label.text = words;
            if (words.Length == 0) return;
            box.label.transform.position = cabinet.Top;
            Vector3 way = cabinet.Top - eye;
            if (way.sqrMagnitude > 0.01f) box.label.transform.rotation = Quaternion.LookRotation(way);
        }

        private static void Make(Box box, Transform parent)
        {
            box.body = new GameObject("Haunt Box " + box.state.id).AddComponent<ThingBody>();
            box.body.transform.SetParent(parent, false);
            box.body.Loot = true;
            var words = new GameObject("Label");
            words.transform.SetParent(box.body.transform, false);
            box.label = words.AddComponent<TextMesh>();
            var font = Resources.Load<Font>("Badge/Roboto-Bold");
            box.label.font = font;
            box.label.GetComponent<MeshRenderer>().sharedMaterial = font.material;
            box.label.fontSize = 60;
            box.label.characterSize = 0.0065f;
            box.label.anchor = TextAnchor.LowerCenter;
            box.label.alignment = TextAlignment.Center;
            RoomLabels.Take(box.label, true);
        }

        private static bool Tapped(Camera camera, out Ray tap)
        {
            tap = default;
            if (!Input.GetMouseButtonDown(0)) return false;
            EventSystem events = EventSystem.current;
            if (events != null && (Input.touchCount > 0 ? events.IsPointerOverGameObject(Input.GetTouch(0).fingerId) : events.IsPointerOverGameObject())) return false;
            tap = camera.ScreenPointToRay(Input.mousePosition);
            return true;
        }
    }
}
