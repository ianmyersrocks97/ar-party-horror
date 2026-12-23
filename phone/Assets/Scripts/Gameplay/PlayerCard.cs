using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>What a player wears on their card: one head, one belief's clothes, one profession's accessory. Indexes into the roster.</summary>
    [Serializable]
    public struct CardLook : IEquatable<CardLook>
    {
        public int head, belief, profession; // from 0

        public CardLook(int head, int belief, int profession) { this.head = head; this.belief = belief; this.profession = profession; }

        public bool Equals(CardLook o) => head == o.head && belief == o.belief && profession == o.profession;
        public override bool Equals(object o) => o is CardLook look && Equals(look);
        public override int GetHashCode() => (head * 26 + belief) * 105 + profession;

        public string BeliefId => "belief-" + (belief + 1);
        public string ProfessionId => "profession-" + (profession + 1);

        public CardLook Stepped(int row, int by)
        {
            CardLook next = this;
            if (row == 0) next.head = Wrap(head + by, Things.Roster.heads.Length);
            else if (row == 1) next.belief = Wrap(belief + by, Things.Roster.beliefs.Length);
            else next.profession = Wrap(profession + by, Things.Roster.professions.Length);
            return next;
        }

        private static int Wrap(int value, int count) => ((value % count) + count) % count;

        /// <summary>Reads <c>players[].look</c> as the host shares it.</summary>
        public static bool TryRead(JToken token, out CardLook look)
        {
            look = default;
            if (!(token is JObject o) || !(o["head"] is JValue h) || h.Type != JTokenType.Integer) return false;
            look = new CardLook((int)h - 1, Number(o["belief"], "belief-"), Number(o["profession"], "profession-"));
            return look.head >= 0 && look.head < Things.Roster.heads.Length && look.belief >= 0 && look.belief < Things.Roster.beliefs.Length &&
                   look.profession >= 0 && look.profession < Things.Roster.professions.Length;
        }

        private static int Number(JToken token, string prefix) =>
            token is JValue v && v.Type == JTokenType.String && ((string)v).StartsWith(prefix, StringComparison.Ordinal) &&
            int.TryParse(((string)v).Substring(prefix.Length), out int n) ? n - 1 : -1;
    }

    /// <summary>
    /// Dresses a head. Everything is measured in temple widths with the eyes at the origin, so every hat, pair of glasses and shirt
    /// fits every head.
    /// </summary>
    public static class CardRig
    {
        public static readonly Vector3 Middle = new Vector3(0f, -0.42f, 0f);
        public const float Span = 3.6f;

        /// <summary>Height of the collar: a good piece of neck shows under the chin, the cut edge of the neck stays inside the clothes.</summary>
        public static float CollarOf(ThingRoster.Fit head) => Mathf.Max(head.chin - 0.02f * head.w, head.lo[1] + 0.06f * head.w) / head.w - head.eye / head.w;

        public static void Build(Transform stage, CardLook look, float turn = 0f, bool showHead = true, bool showClothes = true, bool showGear = true, float? collarAt = null)
        {
            ThingRoster roster = Things.Roster;
            var body = new GameObject("Card").transform;
            body.SetParent(stage, false);
            body.localRotation = Quaternion.Euler(0f, 180f + turn, 0f); // models look along +z, the lens stands at -z

            ThingRoster.Fit head = Things.FitOf(roster.heads[look.head]);
            float s = 1f / head.w, midZ = (head.front + head.back) * 0.5f, face = (head.front - midZ) * s;
            if (showHead) Put(roster.heads[look.head], body, s, new Vector3(0f, -head.eye * s, -midZ * s));

            ThingRoster.Fit wear = Things.FitOf(roster.beliefs[look.belief].slug);
            float ws = 2.9f / (wear.hi[0] - wear.lo[0]), collar = collarAt ?? CollarOf(head);
            float neckZ = (head.cz - midZ) * s, chest = (wear.front - wear.cz) * ws + neckZ;
            if (showClothes) Put(wear.slug, body, ws, new Vector3(-wear.cx * ws, collar - wear.hi[1] * ws, neckZ - wear.cz * ws));

            if (!showGear) return;
            ThingRoster.Entry job = roster.professions[look.profession];
            ThingRoster.Fit gear = Things.FitOf(job.slug);
            bool sideways = job.slot == "ears" && gear.hi[2] > gear.hi[0]; // two headsets were sculpted turned 50 degrees
            float gw = sideways ? 1.15f : gear.hi[0] - gear.lo[0], gh = gear.hi[1] - gear.lo[1];
            float width; Vector3 at; // where the middle of the piece goes
            switch (job.slot)
            {
                case "hat":
                    width = gw > 0.95f && gh < 0.55f ? 1.75f : 1.25f; // a wide brim is mostly brim
                    at = new Vector3(0f, 0.24f + gh * width / gw * 0.5f, 0.02f);
                    break;
                case "eyes": width = 1.06f; at = new Vector3(0f, 0f, face + 0.05f - gear.hi[2] * width / gw); break;
                case "ears": width = 1.35f; at = new Vector3(0f, 0.10f, 0f); break;
                case "brow": width = 1.10f; at = new Vector3(0f, 0.34f, 0.02f); break;
                case "face": width = 1.20f; at = new Vector3(0f, 0f, 0.12f); break;
                case "mouth": width = 1.0f; at = new Vector3(0f, -0.26f, face + 0.10f - gear.hi[2] * width / gw); break;
                case "neck": // a bow is wide, a tie or a stethoscope is long
                    width = gh > gw ? gw / gh * 1.2f : 0.62f;
                    at = new Vector3(0f, collar - 0.22f - (gh > gw ? 0.42f : 0f), chest + 0.05f);
                    break;
                case "chest": width = gw / Mathf.Max(gw, gh) * 1.7f; at = new Vector3(0f, collar - 0.35f - gh * width / gw * 0.5f, chest + 0.16f); break;
                case "badge": width = gw / Mathf.Max(gw, gh) * 0.42f; at = new Vector3(0.52f, collar - 0.62f, chest + 0.06f); break;
                default: width = gw * 0.95f; at = new Vector3(1.02f, -1.18f, chest + 0.35f); break; // held up beside the shoulder
            }
            Put(job.slug, body, width / gw, at, sideways ? 50f : 0f);
        }

        private static void Put(string slug, Transform body, float scale, Vector3 at, float yaw = 0f)
        {
            GameObject thing = Things.Make(slug, body);
            if (thing == null) return;
            thing.transform.localPosition = at;
            thing.transform.localRotation = Quaternion.Euler(0f, yaw, 0f);
            thing.transform.localScale = Vector3.one * scale;
        }

        public static Texture2D Photo(CardLook look, int pixels) => Things.Photo(stage => Build(stage, look, 14f), Middle, Span, pixels);
    }

    /// <summary>
    /// The player card. In the lobby a strip shows everyone in the party; tapping your own card opens the wardrobe. The look is kept on
    /// this phone, sent to the host whenever the host shows something else, and five professions also switch on their power.
    /// </summary>
    public sealed class PlayerCard : MonoBehaviour
    {
        private const string PrefKey = "haunt.card.look";
        private const int StripSeats = 6, GallerySlots = 12;

        [SerializeField] private MinotaurClient client;

        private sealed class Seat { public GameObject root; public RawImage face; public Text name; }
        private sealed class Row { public Text title, value, note; }

        private static readonly Color Panel = new Color(0.06f, 0.05f, 0.07f, 0.97f), Key = new Color(0.36f, 0.09f, 0.10f, 0.98f),
            Quiet = new Color(0.16f, 0.15f, 0.19f, 0.98f), Bone = new Color(0.93f, 0.89f, 0.80f);

        private readonly Dictionary<CardLook, Texture2D> photos = new Dictionary<CardLook, Texture2D>();
        private readonly List<Seat> seats = new List<Seat>();
        private readonly Row[] rows = new Row[3];
        private readonly RawImage[] gallery = new RawImage[GallerySlots];
        private readonly string[] galleryNames = new string[GallerySlots], gallerySlugs = new string[GallerySlots];
        private Canvas canvas;
        private GameObject strip, wardrobe;
        private RawImage mirror;
        private Text galleryCaption;
        private Texture2D mirrorPhoto;
        private int galleryNext = GallerySlots;
        private float nextSendAt, settledAt;
        private object drawnFrom;
        private bool introduced;

        public CardLook Look { get; private set; }
        public bool WardrobeOpen => wardrobe != null && wardrobe.activeSelf;

        private void Awake()
        {
            introduced = PlayerPrefs.HasKey(PrefKey);
            Look = introduced ? Parse(PlayerPrefs.GetString(PrefKey)) : Surprise();
            BuildUi();
        }

        private void OnEnable() { if (client == null) client = FindObjectOfType<MinotaurClient>(); }

        private void OnDestroy()
        {
            foreach (var photo in photos.Values) Things.Kill(photo);
            Things.Kill(mirrorPhoto);
        }

        public static CardLook Parse(string saved)
        {
            string[] part = (saved ?? "").Split(',');
            int At(int i) => part.Length > i && int.TryParse(part[i], out int n) ? n : 0;
            return new CardLook(At(0), At(1), At(2)).Stepped(0, 0).Stepped(1, 0).Stepped(2, 0); // steps of 0 pull a stale number into range
        }

        private static CardLook Surprise() => new CardLook(UnityEngine.Random.Range(0, Things.Roster.heads.Length),
            UnityEngine.Random.Range(0, Things.Roster.beliefs.Length), UnityEngine.Random.Range(0, Things.Roster.professions.Length));

        private void Update()
        {
            MinotaurView view = client != null ? client.View : null;
            bool lobby = view != null && SharedSessionControls.IsCurrent(client, view) && !client.Stopped && BreatherShopLogic.IsLobbyPhase(view.phase);
            if (!lobby && WardrobeOpen) Close();
            bool showStrip = lobby && !WardrobeOpen;
            if (strip.activeSelf != showStrip) { strip.SetActive(showStrip); drawnFrom = null; }
            if (lobby && !introduced) { introduced = true; Open(); }
            if (showStrip && !ReferenceEquals(drawnFrom, view)) { drawnFrom = view; DrawStrip(view); }
            if (WardrobeOpen && galleryNext < GallerySlots) DrawNextIcon();
            if (view != null && Time.unscaledTime >= nextSendAt && Time.unscaledTime >= settledAt) Tell(view, lobby);
        }

        /// <summary>The host is always told again until it shows what this phone shows.</summary>
        private void Tell(MinotaurView view, bool lobby)
        {
            nextSendAt = Time.unscaledTime + 1f;
            if (!client.IsJoined || client.HostPaused || client.Stopped) return;
            bool known = CardLook.TryRead(PlayerIn(view.raw, client.PlayerId)?["look"], out CardLook shown);
            if (!known || !shown.Equals(Look)) client.SetLook(Look.head + 1, Look.BeliefId, Look.ProfessionId);
            if (!lobby || client.LocalTracking != HauntTracking.Tracking) return;
            string power = PowerId(view.raw, Look.ProfessionId);
            var mine = (view.raw?["you"] as JObject)?["professionId"] as JValue;
            if (power != null && power != ((mine?.Value as string) ?? "none")) client.SelectProfession(power);
        }

        /// <summary>Engine id of the power behind a profession, "none" when it only has an accessory, null when this host has no powers.</summary>
        public static string PowerId(JObject snapshot, string professionId)
        {
            if (!((snapshot?["haunt"] as JObject)?["professions"] is JArray list) || list.Count == 0) return null;
            foreach (JToken p in list)
                if (p is JObject o && (string)(o["sourceId"] as JValue) == professionId) return (string)(o["id"] as JValue);
            return "none";
        }

        private static string PowerText(JObject snapshot, string professionId)
        {
            if ((snapshot?["haunt"] as JObject)?["professions"] is JArray list)
                foreach (JToken p in list)
                    if (p is JObject o && (string)(o["sourceId"] as JValue) == professionId) return (string)(o["effect"] as JValue);
            return null;
        }

        private static JObject PlayerIn(JObject snapshot, string id)
        {
            if (id != null && snapshot?["players"] is JArray players)
                foreach (JToken p in players)
                    if (p is JObject o && (string)(o["id"] as JValue) == id) return o;
            return null;
        }

        // ------------------------------------------------------------------ party strip

        private void DrawStrip(MinotaurView view)
        {
            int used = 0;
            Fill(seats[used++], Look, "YOU  ·  CHANGE");
            if (view.raw?["players"] is JArray players)
                foreach (JToken token in players)
                {
                    if (used == StripSeats) break;
                    if (!(token is JObject p) || (string)(p["id"] as JValue) == client.PlayerId) continue;
                    if (CardLook.TryRead(p["look"], out CardLook look)) Fill(seats[used++], look, (string)(p["name"] as JValue) ?? "Player");
                }
            for (int i = 0; i < seats.Count; i++)
                if (seats[i].root.activeSelf != i < used) seats[i].root.SetActive(i < used);
        }

        private void Fill(Seat seat, CardLook look, string label)
        {
            seat.face.texture = PhotoOf(look);
            seat.name.text = label;
        }

        private Texture2D PhotoOf(CardLook look)
        {
            if (photos.TryGetValue(look, out Texture2D photo) && photo != null) return photo;
            if (photos.Count >= 24)
            {
                foreach (var old in photos.Values) Things.Kill(old);
                photos.Clear();
                drawnFrom = null; // every seat is drawn again with the next snapshot
            }
            return photos[look] = CardRig.Photo(look, 256);
        }

        // ------------------------------------------------------------------ wardrobe

        public void Open()
        {
            wardrobe.SetActive(true);
            strip.SetActive(false);
            Wear(Look);
        }

        private void Close()
        {
            wardrobe.SetActive(false);
            Save();
        }

        private void Save() { PlayerPrefs.SetString(PrefKey, Look.head + "," + Look.belief + "," + Look.profession); PlayerPrefs.Save(); }

        private void Wear(CardLook look)
        {
            bool newBelief = look.belief != Look.belief || gallerySlugs[0] == null;
            Look = look;
            settledAt = Time.unscaledTime + 0.5f;
            Things.Kill(mirrorPhoto);
            mirror.texture = mirrorPhoto = CardRig.Photo(look, 512);

            ThingRoster roster = Things.Roster;
            rows[0].value.text = "Head " + (look.head + 1) + " of " + roster.heads.Length;
            rows[1].value.text = roster.beliefs[look.belief].name;
            ThingRoster.Entry job = roster.professions[look.profession];
            rows[2].value.text = job.name;
            string power = PowerText(client != null ? client.View?.raw : null, job.id);
            rows[2].note.text = power != null ? "POWER: " + power : "Look only";
            if (newBelief) StartGallery(roster.beliefs[look.belief].id);
        }

        private void StartGallery(string beliefId)
        {
            int used = 0;
            foreach (ThingRoster.Entry item in Things.Roster.items)
            {
                if (used == GallerySlots) break;
                if (item.belief != beliefId) continue;
                gallerySlugs[used] = item.slug;
                galleryNames[used++] = item.name;
            }
            galleryCaption.text = used > 0 ? "Items of this belief  ·  tap one for its name" : "";
            for (int i = 0; i < GallerySlots; i++)
            {
                if (i >= used) gallerySlugs[i] = galleryNames[i] = null;
                gallery[i].enabled = false;
            }
            galleryNext = 0;
        }

        /// <summary>One icon a frame, so opening a belief never stalls the camera.</summary>
        private void DrawNextIcon()
        {
            int i = galleryNext++;
            if (gallerySlugs[i] == null) { galleryNext = GallerySlots; return; }
            gallery[i].texture = Things.Icon(gallerySlugs[i]);
            gallery[i].enabled = true;
        }

        private void BuildUi()
        {
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("PlayerCardCanvas", 490, transform); // over the haunt HUDs, under the REC and ALL-STOP bar (500)
            Transform root = canvas.transform;

            strip = Box(root, "PartyStrip", new Color(0f, 0f, 0f, 0.45f), 0.03f, 0.655f, 0.97f, 0.79f).gameObject;
            for (int i = 0; i < StripSeats; i++)
            {
                float x = 0.01f + i * 0.98f / StripSeats;
                var seat = new Seat();
                if (i == 0)
                {
                    Button mine = B4Ui.MakeButton(strip.transform, "MyCard", "", font, Key, x, 0.03f, x + 0.158f, 0.97f);
                    mine.onClick.AddListener(Open);
                    seat.root = mine.gameObject;
                }
                else seat.root = Box(strip.transform, "Seat " + i, Quiet, x, 0.03f, x + 0.158f, 0.97f).gameObject;
                seat.face = Picture(seat.root.transform, "Face", 0.02f, 0.24f, 0.98f, 0.99f);
                seat.face.uvRect = new Rect(0.15f, 0f, 0.7f, 1f); // seats are tall: cut the empty sides
                seat.face.GetComponent<AspectRatioFitter>().aspectRatio = 0.7f;
                seat.name = B4Ui.MakeText(seat.root.transform, "Name", "", 22, font, TextAnchor.MiddleCenter, Bone);
                Fit(seat.name, 12);
                B4Ui.Anchor(seat.name.rectTransform, 0.02f, 0.01f, 0.98f, 0.24f);
                seats.Add(seat);
            }

            wardrobe = Box(root, "Wardrobe", Panel, 0.03f, 0.165f, 0.97f, 0.86f).gameObject;
            Transform w = wardrobe.transform;
            Text title = B4Ui.MakeText(w, "Title", "WHO ARE YOU?", 46, font, TextAnchor.MiddleLeft, Bone);
            B4Ui.Anchor(title.rectTransform, 0.04f, 0.93f, 0.6f, 0.99f);
            B4Ui.MakeButton(w, "Surprise", "SURPRISE ME", font, Quiet, 0.62f, 0.935f, 0.97f, 0.985f).onClick.AddListener(() => Wear(Surprise()));
            mirror = Picture(w, "Mirror", 0.14f, 0.53f, 0.86f, 0.93f);
            string[] names = { "HEAD", "BELIEF", "PROFESSION" };
            for (int i = 0; i < 3; i++)
            {
                int row = i;
                float y = 0.445f - i * 0.085f;
                Transform line = Box(w, names[i], new Color(1f, 1f, 1f, 0.05f), 0.03f, y, 0.97f, y + 0.078f);
                Step(line, "<<", 0.005f, row, -10, font);
                Step(line, "<", 0.115f, row, -1, font);
                Step(line, ">", 0.785f, row, 1, font);
                Step(line, ">>", 0.895f, row, 10, font);
                var r = rows[i] = new Row();
                r.title = B4Ui.MakeText(line, "Title", names[i], 22, font, TextAnchor.MiddleCenter, new Color(0.85f, 0.35f, 0.32f));
                B4Ui.Anchor(r.title.rectTransform, 0.23f, 0.70f, 0.77f, 0.98f);
                r.value = B4Ui.MakeText(line, "Value", "", 34, font, TextAnchor.MiddleCenter, Color.white);
                Fit(r.value, 18);
                B4Ui.Anchor(r.value.rectTransform, 0.23f, 0.26f, 0.77f, 0.72f);
                r.note = B4Ui.MakeText(line, "Note", "", 20, font, TextAnchor.MiddleCenter, new Color(0.65f, 0.9f, 0.7f));
                Fit(r.note, 12);
                B4Ui.Anchor(r.note.rectTransform, 0.23f, 0.01f, 0.77f, 0.27f);
            }
            galleryCaption = B4Ui.MakeText(w, "GalleryCaption", "", 24, font, TextAnchor.MiddleCenter, Bone);
            B4Ui.Anchor(galleryCaption.rectTransform, 0.03f, 0.238f, 0.97f, 0.27f);
            for (int i = 0; i < GallerySlots; i++)
            {
                int slot = i;
                float x = 0.03f + i % 6 * 0.157f, y = i < 6 ? 0.16f : 0.082f;
                gallery[i] = Picture(w, "Item " + i, x, y, x + 0.155f, y + 0.076f);
                gallery[i].raycastTarget = true;
                gallery[i].gameObject.AddComponent<Button>().onClick.AddListener(() => galleryCaption.text = galleryNames[slot]);
            }
            B4Ui.MakeButton(w, "Done", "DONE", font, Key, 0.25f, 0.012f, 0.75f, 0.072f).onClick.AddListener(Close);
            strip.SetActive(false);
            wardrobe.SetActive(false);
        }

        private void Step(Transform line, string label, float x, int row, int by, Font font) =>
            B4Ui.MakeButton(line, label, label, font, Quiet, x, 0.06f, x + 0.10f, 0.94f).onClick.AddListener(() => Wear(Look.Stepped(row, by)));

        private static void Fit(Text text, int smallest)
        {
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = smallest;
            text.resizeTextMaxSize = text.fontSize;
            text.verticalOverflow = VerticalWrapMode.Truncate;
        }

        private static Transform Box(Transform parent, string name, Color color, float x0, float y0, float x1, float y1)
        {
            var image = new GameObject(name).AddComponent<Image>();
            image.transform.SetParent(parent, false);
            image.color = color;
            B4Ui.Anchor(image.rectTransform, x0, y0, x1, y1);
            return image.transform;
        }

        internal static RawImage Picture(Transform parent, string name, float x0, float y0, float x1, float y1)
        {
            var frame = new GameObject(name + " Frame", typeof(RectTransform));
            frame.transform.SetParent(parent, false);
            B4Ui.Anchor((RectTransform)frame.transform, x0, y0, x1, y1);
            var picture = new GameObject(name).AddComponent<RawImage>();
            picture.transform.SetParent(frame.transform, false);
            picture.raycastTarget = false;
            var square = picture.gameObject.AddComponent<AspectRatioFitter>();
            square.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            square.aspectRatio = 1f;
            return picture;
        }
    }
}
