using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Prints both faces of the badge for one look: the art from Resources/Badge with the player's own photo, words and belief items set
    /// into it. Laid out in card pixels, 1500 x 2200 from the top left.
    /// </summary>
    public sealed class BadgePrint : IDisposable
    {
        public const int ItemsAPage = 4;
        private const int Width = 1200, Height = 1760;
        private static readonly Rect Window = new Rect(212f, 530f, 1076f, 764f);
        private static readonly Color Ink = new Color(0.03f, 0.035f, 0.05f), Bronze = new Color(0.55f, 0.42f, 0.2f), Deed = new Color(0.5f, 0.07f, 0.06f), Pen = new Color(0.07f, 0.13f, 0.44f);
        private static readonly string[] SkinNames = { "Porcelain", "Fair", "Light Medium", "Warm Medium", "Tan", "Brown", "Deep" };

        public sealed class Item { public string id, title, does, text; }
        private static List<Item> items;
        /// <summary>What each belief item does in the game and what it is in the real world, in the order they are listed.</summary>
        public static List<Item> Items => items ?? (items = JsonConvert.DeserializeObject<List<Item>>(Resources.Load<TextAsset>("Badge/items").text));

        /// <summary>The item written on a row of the back at card pixels, from 0; -1 beside the rows.</summary>
        public static int RowAt(Vector2 pixel)
        {
            int row = Mathf.FloorToInt((pixel.y - RowTop + 10f) / RowTall);
            return pixel.x > 160f && pixel.x < 1340f && row >= 0 && row < ItemsAPage ? row : -1;
        }

        private const float RowTop = 606f, RowTall = 274f;
        private sealed class Line { public RawImage icon, ring; public Text name, does, text, mark; }

        public readonly RenderTexture front, back;
        private readonly GameObject stage, frontSheet, backSheet;
        private readonly Camera lens;
        private readonly Font regular, bold;
        private readonly TurnedImage photo;
        private readonly RawImage faceGuide;
        private readonly Text faceGuidePrompt;
        private readonly RawImage hair, skin, face;
        private readonly Text number, jobTitle, job, beliefTitle, belief, page, code;
        private readonly Text[] tiles = new Text[4];
        private readonly Line[] lines = new Line[ItemsAPage];
        private Texture2D taken;
        /// <summary>The player's own photo, printed instead of the drawn character. Not owned by the print.</summary>
        public Texture2D selfie;
        public static float PhotoAspect => Window.width / Window.height;

        public BadgePrint()
        {
            regular = Resources.Load<Font>("Badge/Roboto-Regular"); bold = Resources.Load<Font>("Badge/Roboto-Bold");
            front = Sheet("Badge Front"); back = Sheet("Badge Back");
            stage = new GameObject("Badge Print");
            stage.transform.position = new Vector3(0f, -1900f, 0f);
            lens = new GameObject("Lens").AddComponent<Camera>();
            lens.enabled = false;
            lens.transform.SetParent(stage.transform, false);
            lens.transform.localPosition = Vector3.back * 5f;
            lens.orthographic = true; lens.orthographicSize = 11f; lens.nearClipPlane = 1f; lens.farClipPlane = 10f;
            lens.clearFlags = CameraClearFlags.SolidColor; lens.backgroundColor = Color.black; lens.allowHDR = lens.allowMSAA = false;

            frontSheet = Board("Front");
            Picture(frontSheet, "Badge/front", 0f, 0f, 1500f, 2200f);
            photo = Place<TurnedImage>(frontSheet, Window.x, Window.y, Window.width, Window.height);
            faceGuide = Place<RawImage>(frontSheet, Window.x, Window.y, Window.width, Window.height);
            faceGuide.texture = BadgeSelfie.AlignmentGuide();
            faceGuide.enabled = false;
            faceGuidePrompt = Words(frontSheet, bold, 34, Window.x, Window.y + Window.height - 62f, Window.width, 54f, TextAnchor.MiddleCenter);
            faceGuidePrompt.text = "LINE UP EYES & CHIN FOR YOUR 3D HEAD";
            faceGuidePrompt.color = new Color(0.62f, 1f, 0.72f, 0.95f);
            faceGuidePrompt.enabled = false;
            hair = Picture(frontSheet, "Badge/mask-hair", 270f, 1595f, 92f, 110f);
            skin = Picture(frontSheet, "Badge/mask-skin", 566f, 1610f, 79f, 57f);
            face = Picture(frontSheet, "Badge/mask-head", 850f, 1600f, 90f, 100f);
            number = Words(frontSheet, bold, 60, 170f, 1346f, 1160f, 70f, TextAnchor.MiddleCenter);
            jobTitle = Words(frontSheet, regular, 52, 0f, 1422f, 100f, 64f, TextAnchor.MiddleLeft); job = Words(frontSheet, bold, 52, 0f, 1422f, 100f, 64f, TextAnchor.MiddleLeft);
            beliefTitle = Words(frontSheet, regular, 52, 0f, 1496f, 100f, 64f, TextAnchor.MiddleLeft); belief = Words(frontSheet, bold, 52, 0f, 1496f, 100f, 64f, TextAnchor.MiddleLeft);
            for (int i = 0; i < 4; i++) tiles[i] = Words(frontSheet, regular, 31, new[] { 209f, 498f, 787f, 1076f }[i], 1744f, 216f, 44f, TextAnchor.MiddleCenter);

            backSheet = Board("Back");
            Picture(backSheet, "Badge/back", 0f, 0f, 1500f, 2200f);
            for (int i = 0; i < ItemsAPage; i++)
            {
                float y = RowTop + i * RowTall;
                lines[i] = new Line
                {
                    icon = Picture(backSheet, null, 180f, y - 2f, 140f, 140f),
                    name = Words(backSheet, bold, 38, 344f, y, 970f, 48f, TextAnchor.MiddleLeft),
                    does = Words(backSheet, bold, 33, 344f, y + 50f, 970f, 82f, TextAnchor.UpperLeft),
                    text = Words(backSheet, regular, 32, 344f, y + 133f, 970f, 122f, TextAnchor.UpperLeft),
                };
                lines[i].does.color = Deed;
                lines[i].ring = Picture(backSheet, "Form/ring", 156f, y - 26f, 188f, 188f);
                lines[i].mark = Words(backSheet, Resources.Load<Font>("Form/Handwriting"), 42, 146f, y + 154f, 192f, 92f, TextAnchor.MiddleCenter);
                lines[i].mark.text = "STARTING\nITEM";
                lines[i].mark.lineSpacing = 0.8f;
                lines[i].mark.transform.localRotation = Quaternion.Euler(0f, 0f, 4f);
                lines[i].ring.color = lines[i].mark.color = Pen;
            }
            page = Words(backSheet, bold, 27, 230f, 1698f, 1040f, 40f, TextAnchor.MiddleCenter); page.color = Bronze;
            code = Words(backSheet, regular, 27, 160f, 2016f, 434f, 36f, TextAnchor.MiddleCenter);
            frontSheet.SetActive(false); backSheet.SetActive(false);
        }

        public void Dispose()
        {
            front.Release(); back.Release();
            Things.Kill(front); Things.Kill(back); Things.Kill(taken); Things.Kill(stage);
        }

        public static List<Item> ItemsOf(string beliefId) => Items.FindAll(i => Array.Exists(Things.Roster.items, r => r.id == i.id && r.belief == beliefId));

        /// <summary>What belongs on a belief's page. Pages wrap round.</summary>
        public static List<Item> PageOf(string beliefId, ref int number, out int pages)
        {
            var all = ItemsOf(beliefId);
            pages = Mathf.Max(1, (all.Count + ItemsAPage - 1) / ItemsAPage);
            number = (number % pages + pages) % pages;
            int first = number * ItemsAPage;
            return all.GetRange(first, Mathf.Min(ItemsAPage, all.Count - first));
        }

        public static string SkinName(CardLook look)
        {
            int tone = look.tone > 0 ? look.tone : CardRig.ToneOf(look.head);
            return SkinNames[Mathf.Min(SkinNames.Length - 1, (tone - 1) * SkinNames.Length / 100)];
        }

        public void PrintFront(CardLook look, bool quick)
        {
            ThingRoster roster = Things.Roster;
            Things.Kill(taken);
            taken = null;
            photo.Crop = null;
            faceGuide.enabled = faceGuidePrompt.enabled = false;
            // wide enough for the window, a little closer than the square card photo, with the same room over the head for hats
            const float tall = CardRig.Span - 0.4f;
            float wide = Window.width / Window.height, span = CardRig.Span * wide;
            if (selfie == null) taken = CardRig.Photo(look, quick ? 420 : 960, span);
            photo.texture = selfie != null ? selfie : taken;
            photo.uvRect = selfie != null ? new Rect(0f, 0f, 1f, 1f) : new Rect(0.5f - tall * wide / span / 2f, 0.5f + (CardRig.Span / 2f - tall) / span, tall * wide / span, tall / span);
            hair.color = CardRig.HairOf(look);
            skin.color = face.color = CardRig.SkinOf(look);
            number.text = "ID NO. #" + (look.head + 1).ToString("000") + " / HEAD " + (look.head + 1) + " OF " + roster.heads.Length;
            Pair(jobTitle, "PROFESSION: ", job, roster.professions[look.profession].name);
            Pair(beliefTitle, "BELIEF: ", belief, roster.beliefs[look.belief].name);
            tiles[0].text = CardRig.HairColors[look.hairColor].name;
            tiles[1].text = SkinName(look);
            tiles[2].text = (look.head + 1) + " of " + roster.heads.Length;
            tiles[3].text = roster.hairs[look.hair].name;
            Take(frontSheet, front);
        }

        /// <summary>The camera in the photo's place, mirrored like a looking glass. The rest stays as last printed; <see cref="PrintFront"/> ends it.</summary>
        public void PrintLive(WebCamTexture camera)
        {
            photo.texture = camera;
            photo.Crop = BadgeSelfie.CropOf(camera.width, camera.height, camera.videoRotationAngle, camera.videoVerticallyMirrored, true, PhotoAspect);
            faceGuide.enabled = faceGuidePrompt.enabled = true;
            Take(frontSheet, front);
        }

        /// <summary>RAM-only delayed live preview frame drawn with the source WebCamTexture's upright/mirrored crop.</summary>
        public void PrintLive(Texture preview, BadgeSelfie.Crop crop)
        {
            photo.texture = preview;
            photo.Crop = crop;
            faceGuide.enabled = faceGuidePrompt.enabled = true;
            Take(frontSheet, front);
        }

        /// <summary>Icons must be ready (<see cref="Things.Icon"/>), or this frame draws them all.</summary>
        public void PrintBack(CardLook look, ref int pageNumber)
        {
            List<Item> shown = PageOf(Things.Roster.beliefs[look.belief].id, ref pageNumber, out int pages);
            string starter = look.StarterId;
            for (int i = 0; i < ItemsAPage; i++)
            {
                bool used = i < shown.Count;
                lines[i].ring.enabled = lines[i].mark.enabled = used && shown[i].id == starter;
                lines[i].icon.enabled = lines[i].name.enabled = lines[i].does.enabled = lines[i].text.enabled = used;
                if (!used) continue;
                ThingRoster.Entry thing = Array.Find(Things.Roster.items, r => r.id == shown[i].id);
                lines[i].icon.texture = Things.Icon(thing.slug);
                lines[i].name.text = shown[i].title ?? thing.name.ToUpperInvariant();
                lines[i].does.text = "IN GAME:  " + shown[i].does;
                lines[i].text.text = shown[i].text;
                lines[i].text.rectTransform.anchoredPosition = lines[i].does.rectTransform.anchoredPosition + Vector2.down * (Mathf.Min(lines[i].does.preferredHeight, 78f) + 5f);
            }
            if (shown.Count == 0) { lines[0].text.enabled = true; lines[0].text.text = "Nothing to declare."; }
            page.text = (shown.Count > 0 ? "TAP AN ITEM TO START WITH IT" : "") + (pages > 1 ? "  ▪  PAGE " + (pageNumber + 1) + " OF " + pages + ": TAP HERE TO TURN" : "");
            code.text = "AUTH CODE: " + (look.head + 1).ToString("000") + "-" + Things.Roster.heads.Length + "-HAUNT";
            Take(backSheet, back);
        }

        private void Pair(Text title, string titleText, Text value, string valueText)
        {
            title.text = titleText; value.text = valueText.ToUpperInvariant();
            title.fontSize = value.fontSize = 52;
            float all = title.preferredWidth + value.preferredWidth;
            if (all > 1130f) { title.fontSize = value.fontSize = Mathf.FloorToInt(52f * 1130f / all); all = title.preferredWidth + value.preferredWidth; }
            float x = 750f - all / 2f;
            title.rectTransform.anchoredPosition = new Vector2(x, title.rectTransform.anchoredPosition.y);
            value.rectTransform.anchoredPosition = new Vector2(x + title.preferredWidth, value.rectTransform.anchoredPosition.y);
        }

        private void Take(GameObject sheet, RenderTexture target)
        {
            sheet.SetActive(true);
            UnityEngine.Canvas.ForceUpdateCanvases();
            lens.targetTexture = target;
            bool dark = BodycamDarknessSettings.BodycamEnabled; // no darkness or grain on the print; preview cameras would skip it, but they draw no text
            BodycamDarknessSettings.BodycamEnabled = false;
            try { lens.Render(); } finally { BodycamDarknessSettings.BodycamEnabled = dark; }
            lens.targetTexture = null;
            sheet.SetActive(false);
            target.GenerateMips();
        }

        private static RenderTexture Sheet(string name) => new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32)
            { name = name, useMipMap = true, autoGenerateMips = false, filterMode = FilterMode.Trilinear, anisoLevel = 8, wrapMode = TextureWrapMode.Clamp };

        private GameObject Board(string name)
        {
            var go = new GameObject(name);
            go.transform.SetParent(stage.transform, false);
            var canvas = go.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            var box = (RectTransform)go.transform;
            box.sizeDelta = new Vector2(1500f, 2200f);
            box.localScale = Vector3.one * 0.01f;
            box.localPosition = Vector3.zero;
            return go;
        }

        private static T Place<T>(GameObject sheet, float x, float y, float w, float h) where T : MaskableGraphic
        {
            var g = new GameObject(typeof(T).Name).AddComponent<T>();
            g.transform.SetParent(sheet.transform, false);
            g.raycastTarget = false;
            RectTransform r = g.rectTransform;
            r.anchorMin = r.anchorMax = r.pivot = new Vector2(0f, 1f);
            r.anchoredPosition = new Vector2(x, -y); r.sizeDelta = new Vector2(w, h);
            return g;
        }

        private static RawImage Picture(GameObject sheet, string art, float x, float y, float w, float h)
        {
            var picture = Place<RawImage>(sheet, x, y, w, h);
            if (art != null) picture.texture = Resources.Load<Texture2D>(art);
            return picture;
        }

        private static Text Words(GameObject sheet, Font font, int size, float x, float y, float w, float h, TextAnchor anchor)
        {
            var words = Place<Text>(sheet, x, y, w, h);
            words.font = font; words.fontSize = size; words.alignment = anchor; words.color = Ink;
            words.horizontalOverflow = HorizontalWrapMode.Overflow; words.verticalOverflow = VerticalWrapMode.Overflow;
            if (w > 100f) { words.horizontalOverflow = HorizontalWrapMode.Wrap; PlayerCard.Fit(words, size / 2); }
            return words;
        }
    }
}
