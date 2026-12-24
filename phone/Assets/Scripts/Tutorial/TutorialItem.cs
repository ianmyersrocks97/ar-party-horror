using System;
using UnityEngine;

namespace ARPartyHorror.Haunt.Tutorial
{
    /// <summary>A thing to fetch: floats in the room, picked up by tapping it or walking up to it.</summary>
    public sealed class TutorialItem : MonoBehaviour
    {
        public const float WalkMeters = 0.8f, TapMeters = 3f, TapDegrees = 9f, Height = 1.3f, Size = 0.34f;

        private ThingBody body;
        private TextMesh label;

        public string Title { get; private set; }
        public Vector3 Centre => transform.position;
        public bool Collected { get; private set; }
        public event Action<TutorialItem> PickedUp;

        public static TutorialItem Create(string title, string slug, Vector3 feet)
        {
            var item = new GameObject("Tutorial item " + title).AddComponent<TutorialItem>();
            item.Title = title;
            item.transform.position = feet + Vector3.up * Height;
            item.body = item.gameObject.AddComponent<ThingBody>();
            item.body.Show(slug, Size);
            var words = new GameObject("Label");
            words.transform.SetParent(item.transform, false);
            words.transform.localPosition = Vector3.up * 0.24f;
            item.label = words.AddComponent<TextMesh>();
            var font = Resources.Load<Font>("Badge/Roboto-Bold");
            item.label.font = font;
            item.label.GetComponent<MeshRenderer>().sharedMaterial = font.material;
            item.label.fontSize = 60;
            item.label.characterSize = 0.0065f;
            item.label.anchor = TextAnchor.LowerCenter;
            item.label.alignment = TextAlignment.Center;
            return item;
        }

        /// <summary>Turns the item, and its label towards the player.</summary>
        public void Show(Vector3 eye, bool wanted)
        {
            body.Place(transform.position);
            string words = wanted ? Title.ToUpperInvariant() : "NOT YET AUTHORIZED";
            if (label.text != words) label.text = words;
            label.color = wanted ? Color.white : new Color(1f, 1f, 1f, 0.35f);
            Vector3 way = label.transform.position - eye;
            if (way.sqrMagnitude > 0.01f) label.transform.rotation = Quaternion.LookRotation(way);
        }

        public float Metres(Vector3 eye) => new Vector2(eye.x - Centre.x, eye.z - Centre.z).magnitude;
        public bool WalkedInto(Vector3 eye) => Metres(eye) < WalkMeters;
        public bool TappedBy(Ray tap) =>
            Vector3.Distance(tap.origin, Centre) < TapMeters && Vector3.Angle(tap.direction, Centre - tap.origin) < TapDegrees;

        /// <summary>A wall turned up where it stands.</summary>
        public void KeepIn(RoomScan scan, Vector3 inside)
        {
            Vector3 at = WallGuard.Pull(scan.walls, inside, transform.position, Size * 0.5f);
            if ((at - transform.position).sqrMagnitude > 0.0025f) transform.position = at;
        }

        private void OnDestroy() { if (transform.parent != null) RoomHauntEffects.Release(transform.parent.gameObject); }   // its anchor

        public void Collect()
        {
            if (Collected) return;
            Collected = true;
            gameObject.SetActive(false);
            PickedUp?.Invoke(this);
        }
    }
}
