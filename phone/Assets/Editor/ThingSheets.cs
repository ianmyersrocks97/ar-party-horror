#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using ARPartyHorror.Haunt;
using UnityEngine;

/// <summary>
/// Draws what the phone will draw: every item, head, outfit and accessory, as picture sheets, plus the flat layers the TV stacks.
/// -executeMethod ThingSheets.Render, output folder in HAUNT_SHEETS.
/// </summary>
public static class ThingSheets
{
    /// <summary>Cards only, for tuning the fit: every profession; every hair with every kind of hat and glasses; three skins on every outfit.</summary>
    public static void Fitting()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        ThingRoster r = Things.Roster;
        size = 320;
        var jobs = new List<Texture2D>();
        for (int i = 0; i < r.professions.Length; i++) jobs.Add(Card(new CardLook((i * 7 + 3) % r.heads.Length, i % r.beliefs.Length, i, i % 3 == 0 ? 0 : i * 37 % 100 + 1)));
        for (int half = 0; half < 105; half += 35) Sheet(folder + "/jobs-" + (half / 35 + 1) + ".png", jobs.GetRange(half, 35), 7);
        var skins = new List<Texture2D>();
        for (int i = 0; i < r.beliefs.Length; i++) foreach (int tone in new[] { 0, 1, 50, 100 }) skins.Add(Card(new CardLook(i * 5 % r.heads.Length, i, new[] { 11, 7, 55, 37 }[i % 4], tone)));
        Sheet(folder + "/skins.png", skins, 12);
        var hairs = new List<Texture2D>();
        int[] over = { 4, 24, 39, 86, 1, 94, 80, 34 }; // bare, glasses, cap, top hat..., headset, headband, music clip, welding mask
        size = 240;
        for (int h = 0; h < r.hairs.Length; h++) for (int k = 0; k < over.Length; k++) hairs.Add(Card(new CardLook((h * 11 + k * 5) % r.heads.Length, 14, over[k], 0, h, (h + k) % CardRig.HairColors.Length)));
        Sheet(folder + "/hairs.png", hairs, 8);
        Debug.Log("THINGSHEETS fitting");
    }

    /// <summary>Everyone who holds something, on several outfits.</summary>
    public static void Held()
    {
        ThingRoster r = Things.Roster;
        size = 320;
        var cards = new List<Texture2D>();
        for (int i = 0; i < r.professions.Length; i++) if (r.professions[i].slot == "side") cards.Add(Card(new CardLook((i * 7 + 3) % r.heads.Length, i % r.beliefs.Length, i)));
        Sheet(Environment.GetEnvironmentVariable("HAUNT_SHEETS") + "/held.png", cards, 7);
        Debug.Log("THINGSHEETS held");
    }

    public static void Render()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS") ?? "Sheets";
        Directory.CreateDirectory(folder);
        ThingRoster r = Things.Roster;

        var items = new List<Texture2D>();
        var names = new List<string>();
        var seen = new HashSet<string>();
        foreach (var item in r.items)
            if (seen.Add(item.slug) && Resources.Load<GameObject>("Things/" + item.slug) != null) { items.Add(Things.Icon(item.slug)); names.Add(item.slug); }
        Sheet(folder + "/items.png", items, 16);
        File.WriteAllLines(folder + "/items.txt", names);

        var heads = new List<Texture2D>();
        for (int i = 0; i < r.heads.Length; i++) heads.Add(Card(new CardLook(i, i % r.beliefs.Length, i * 3 % r.professions.Length)));
        Sheet(folder + "/heads.png", heads, 10);
        var clothes = new List<Texture2D>();
        for (int i = 0; i < r.beliefs.Length; i++) clothes.Add(Card(new CardLook(i * 5 % r.heads.Length, i, 5)));
        Sheet(folder + "/clothes.png", clothes, 7);
        var jobs = new List<Texture2D>();
        for (int i = 0; i < r.professions.Length; i++) jobs.Add(Card(new CardLook((i * 7 + 3) % r.heads.Length, i % r.beliefs.Length, i)));
        Sheet(folder + "/professions.png", jobs, 12);
        Debug.Log("THINGSHEETS " + items.Count + " items");
    }

    /// <summary>Straight-on pictures for the TV: per belief one sheet of every head in those clothes (10 a row), and the accessories, hung from a collar at -1.</summary>
    public static void TvLayers()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        Directory.CreateDirectory(folder);
        ThingRoster r = Things.Roster;
        clear = true;
        for (int b = 0; b < r.beliefs.Length; b++)
        {
            var looks = new List<Texture2D>();
            for (int h = 0; h < r.heads.Length; h++) { int n = h, w = b; looks.Add(Things.Photo(s => CardRig.Build(s, new CardLook(n, w, 0), 0f, true, true, false), CardRig.Middle, CardRig.Span, size)); }
            Sheet(folder + "/belief-" + (b + 1) + ".png", looks, 10);
            foreach (Texture2D t in looks) UnityEngine.Object.DestroyImmediate(t);
        }
        Texture2D bare = Things.Photo(s => CardRig.Build(s, new CardLook(0, 0, 0), 0f, true, false, false, -1f), CardRig.Middle, CardRig.Span, size);
        Color32[] face = bare.GetPixels32();
        for (int i = 0; i < r.professions.Length; i++)
        {
            int n = i;
            bool worn = Array.IndexOf(new[] { "ears", "hat", "brow", "face" }, r.professions[i].slot) >= 0;
            Texture2D t = Things.Photo(s => CardRig.Build(s, new CardLook(0, 0, n), 0f, worn, false, true, -1f), CardRig.Middle, CardRig.Span, size);
            if (worn) // the head hides the far side of what it wears: keep only what differs from the bare head
            {
                Color32[] p = t.GetPixels32();
                for (int k = 0; k < p.Length; k++) if (p[k].Equals(face[k])) p[k] = default;
                t.SetPixels32(p);
            }
            File.WriteAllBytes(folder + "/profession-" + (i + 1) + ".png", t.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(t);
        }
        string drops = string.Join(",", Array.ConvertAll(r.heads, h => ((CardRig.CollarOf(Things.FitOf(h)) + 1f) / CardRig.Span).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture)));
        string hangs = string.Join(",", Array.ConvertAll(r.professions, p => p.slot == "neck" || p.slot == "chest" || p.slot == "badge" ? "1" : "0"));
        File.WriteAllText(folder + "/cards.json", "{\"rise\":[" + drops + "],\"hangs\":[" + hangs + "]}");
        Debug.Log("THINGSHEETS layers");
    }

    /// <summary>Pictures of the real screens on a tall phone: wardrobe, party strip, shop, bag.</summary>
    public static void Screens()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        var card = new GameObject("card").AddComponent<PlayerCard>();
        Call(card, "Awake");
        var badge = card.GetComponent<BadgeEditor>();
        Canvas board = card.GetComponentInChildren<Canvas>(true);
        void Badge(string name, CardLook look, BadgeEditor.Part part, int clip, float yaw = 0f, float roll = 0f, int pageNumber = 0)
        {
            badge.Open(look);
            var stage = (BadgeStage)Get(badge, "stage");
            stage.SetClip(clip);
            Call(badge, "Edit", part);
            if (yaw != 0f) Call(badge, "Flip", 1);
            stage.tilt = new Vector2(roll, roll * 0.5f);
            for (int i = 0; i < 1200; i++) stage.Step(1f / 60f);
            if (yaw > 0f && yaw < 3f) typeof(BadgeStage).GetField("yaw", Hidden).SetValue(stage, yaw);
            typeof(BadgeEditor).GetField("page", Hidden).SetValue(badge, pageNumber);
            for (int i = 0; i < 8; i++) Call(badge, "Refresh", 100f + i);
            Call(badge, "Draw", 1080, 2400);
            Canvas.ForceUpdateCanvases();
            Call(badge, "Write", Time.unscaledTime + (name == "job" ? 0.25f : 10f));
            if (name == "back2") { ((RectTransform)Get(badge, "stamp")).gameObject.SetActive(true); }
            Shot(board, folder + "/badge-" + name + ".png");
        }
        Badge("front", new CardLook(46, 24, 1, 62, 7, 9), BadgeEditor.Part.HairColor, 13);
        Badge("back", new CardLook(46, 3, 1, 62, 7, 9), BadgeEditor.Part.Belief, 0, 9f);
        Badge("back2", new CardLook(4, 0, 1), BadgeEditor.Part.Belief, 29, 9f, 0f, 1);
        Badge("turning", new CardLook(20, 8, 40, 0, 3, 5), BadgeEditor.Part.Clip, 19, 0.9f, 0.2f);
        Badge("skin", new CardLook(12, 17, 90, 80, 2, 1), BadgeEditor.Part.Skin, 7, 0f, -0.3f);
        Badge("job", new CardLook(33, 13, 77, 0, 5, 10), BadgeEditor.Part.Profession, 24);
        badge.Shut();
        var strip = (GameObject)Get(card, "strip");
        strip.SetActive(true);
        var seats = (System.Collections.IList)Get(card, "seats");
        for (int i = 0; i < seats.Count; i++) Call(card, "Fill", seats[i], new CardLook(i * 9 % 67, i * 7 % 26, i * 13 % 105, i * 17, i * 2, i), i == 0 ? "YOU  ·  CHANGE" : "Player " + i);
        Shot(card.GetComponentInChildren<Canvas>(true), folder + "/screen-party.png");

        card.gameObject.SetActive(false);
        var shop = new GameObject("shop").AddComponent<BreatherShopController>();
        Call(shop, "Awake");
        var raw = Newtonsoft.Json.Linq.JObject.Parse(@"{""scenarioId"":""H3-02.no-more-hiding"",""haunt"":{""phase"":""BREATHER_1"",""breather"":{""remainingMs"":41000},""shop"":{""open"":true,""catalog"":[
            {""id"":""brick"",""sourceId"":""D209"",""name"":""The Brick"",""cost"":20,""uses"":2,""effect"":""Deal 20 damage to a creature within 1 hop""},
            {""id"":""medkit"",""sourceId"":""D198"",""name"":""Meal Prep Box"",""cost"":25,""uses"":1,""effect"":""Restore 30 HP""},
            {""id"":""snack"",""sourceId"":""D255"",""name"":""Snack Pack"",""cost"":25,""uses"":1,""effect"":""Restore 20 HP to self or a living teammate at your node""},
            {""id"":""shield"",""sourceId"":""D199"",""name"":""Spotter Handshake"",""cost"":30,""uses"":1,""effect"":""Prevent one lethal hit""}]}},
            ""you"":{""coins"":40,""hp"":60,""shopItems"":[{""id"":""brick"",""instanceId"":""a"",""sourceId"":""D209"",""name"":""The Brick"",""uses"":2},{""id"":""snack"",""instanceId"":""b"",""sourceId"":""D255"",""name"":""Snack Pack"",""uses"":1}]}}");
        typeof(BreatherShopController).GetField("_shopView", Hidden).SetValue(shop, BreatherShopLogic.ParseShopState(raw));
        Call(shop, "RefreshBreatherUi");
        Shot(shop.GetComponentInChildren<Canvas>(true), folder + "/screen-shop.png");
        Call(shop, "RefreshRoundQuickUseUi");
        Shot(shop.GetComponentInChildren<Canvas>(true), folder + "/screen-bag.png");
        Debug.Log("THINGSHEETS screens");
    }

    private const System.Reflection.BindingFlags Hidden = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    private static object Get(object o, string name) => o.GetType().GetField(name, Hidden).GetValue(o);
    private static void Call(object o, string name, params object[] with) => o.GetType().GetMethod(name, Hidden).Invoke(o, with);

    private static void Shot(Canvas canvas, string path)
    {
        var target = new RenderTexture(1080, 2400, 24);
        var lens = new GameObject("ui lens").AddComponent<Camera>();
        ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.BodycamEnabled = false;
        lens.clearFlags = CameraClearFlags.SolidColor;
        lens.backgroundColor = new Color(.22f, .24f, .22f);
        lens.targetTexture = target;
        canvas.gameObject.SetActive(true);
        // The scaler's own sum for 1080 x 2400, then a plain board in front of the lens: overlay canvases cannot be photographed in batch mode.
        float scale = Mathf.Sqrt(2400f / 1920f);
        canvas.GetComponent<UnityEngine.UI.CanvasScaler>().enabled = false;
        canvas.renderMode = RenderMode.WorldSpace;
        canvas.transform.SetPositionAndRotation(Vector3.forward * 5f, Quaternion.identity);
        canvas.transform.localScale = Vector3.one * 0.01f;
        ((RectTransform)canvas.transform).sizeDelta = new Vector2(1080f, 2400f) / scale;
        lens.orthographic = true;
        lens.orthographicSize = 12f / scale;
        Canvas.ForceUpdateCanvases();
        lens.Render();
        RenderTexture.active = target;
        var t = new Texture2D(1080, 2400, TextureFormat.RGB24, false);
        t.ReadPixels(new Rect(0, 0, 1080, 2400), 0, 0);
        File.WriteAllBytes(path, t.EncodeToPNG());
        RenderTexture.active = null;
        UnityEngine.Object.DestroyImmediate(lens.gameObject);
    }

    private static int size = 192;
    private static bool clear; // see-through ground
    private static Texture2D Card(CardLook look) => CardRig.Photo(look, size);

    private static void Sheet(string path, List<Texture2D> pictures, int columns)
    {
        int rows = (pictures.Count + columns - 1) / columns;
        var sheet = new Texture2D(columns * size, rows * size, TextureFormat.RGBA32, false);
        var ground = new Color32[sheet.width * sheet.height];
        for (int i = 0; i < ground.Length; i++) ground[i] = clear ? default : new Color32(46, 44, 52, 255);
        sheet.SetPixels32(ground);
        for (int n = 0; n < pictures.Count; n++)
        {
            int x = n % columns * size, y = (rows - 1 - n / columns) * size;
            Color[] over = pictures[n].GetPixels();
            if (!clear) for (int i = 0; i < over.Length; i++) { float a = over[i].a; over[i] = over[i] * a + new Color(.18f, .17f, .2f) * (1f - a); over[i].a = 1f; }
            sheet.SetPixels(x, y, size, size, over);
        }
        File.WriteAllBytes(path, sheet.EncodeToPNG());
    }
}
#endif
