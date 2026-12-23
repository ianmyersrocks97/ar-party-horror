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
    /// <summary>Only heads, clothes and gear that are already in the build, for tuning the fit.</summary>
    public static void Fitting()
    {
        ThingRoster r = Things.Roster;
        bool Has(string slug) => Resources.Load<GameObject>("Things/" + slug) != null;
        var h = new List<int>(); var b = new List<int>(); var p = new List<int>();
        for (int i = 0; i < r.heads.Length; i++) if (Has(r.heads[i])) h.Add(i);
        for (int i = 0; i < r.beliefs.Length; i++) if (Has(r.beliefs[i].slug)) b.Add(i);
        for (int i = 0; i < r.professions.Length; i++) if (Has(r.professions[i].slug)) p.Add(i);
        size = 384;
        var cards = new List<Texture2D>();
        for (int i = 0; i < Math.Max(p.Count, Math.Max(h.Count, b.Count)); i++) cards.Add(Card(new CardLook(h[i % h.Count], b[i % b.Count], p[i % p.Count])));
        Sheet(Environment.GetEnvironmentVariable("HAUNT_SHEETS") + "/fit.png", cards, 8);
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

    /// <summary>Straight-on layers: clothes are drawn for a neck at -1, the TV moves them to each head's own neck.</summary>
    public static void TvLayers()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        Directory.CreateDirectory(folder);
        ThingRoster r = Things.Roster;
        var necks = new List<string>();
        for (int i = 0; i < r.heads.Length; i++)
        {
            int n = i;
            Save(folder + "/head-" + (i + 1), s => CardRig.Build(s, new CardLook(n, 0, 0), 0f, true, false, false));
            necks.Add((CardRig.NeckOf(Things.FitOf(r.heads[i])) + 1f).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture));
        }
        for (int i = 0; i < r.beliefs.Length; i++) { int n = i; Save(folder + "/belief-" + (i + 1), s => CardRig.Build(s, new CardLook(0, n, 0), 0f, false, true, false, -1f)); }
        for (int i = 0; i < r.professions.Length; i++) { int n = i; Save(folder + "/profession-" + (i + 1), s => CardRig.Build(s, new CardLook(0, 0, n), 0f, false, false, true, -1f)); }
        string hangs = string.Join(",", Array.ConvertAll(r.professions, p => p.slot == "neck" || p.slot == "chest" || p.slot == "badge" ? "1" : "0"));
        File.WriteAllText(folder + "/cards.json", "{\"necks\":[" + string.Join(",", necks) + "],\"hangs\":[" + hangs + "]}");
        Debug.Log("THINGSHEETS layers");
    }

    /// <summary>Pictures of the real screens on a tall phone: wardrobe, party strip, shop, bag.</summary>
    public static void Screens()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        var card = new GameObject("card").AddComponent<PlayerCard>();
        Call(card, "Awake");
        Call(card, "Wear", new CardLook(4, 0, 20));
        ((GameObject)Get(card, "wardrobe")).SetActive(true);
        for (int i = 0; i < 12; i++) if ((int)Get(card, "galleryNext") < 12) Call(card, "DrawNextIcon");
        Shot(card.GetComponentInChildren<Canvas>(true), folder + "/screen-wardrobe.png");
        ((GameObject)Get(card, "wardrobe")).SetActive(false);
        var strip = (GameObject)Get(card, "strip");
        strip.SetActive(true);
        var seats = (System.Collections.IList)Get(card, "seats");
        for (int i = 0; i < seats.Count; i++) Call(card, "Fill", seats[i], new CardLook(i * 9 % 67, i * 7 % 26, i * 13 % 105), i == 0 ? "YOU  ·  CHANGE" : "Player " + i);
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
    private static Texture2D Card(CardLook look) => CardRig.Photo(look, size);

    private static void Save(string path, Action<Transform> build)
    {
        Texture2D t = Things.Photo(build, CardRig.Middle, CardRig.Span, 192);
        File.WriteAllBytes(path + ".png", t.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(t);
    }

    private static void Sheet(string path, List<Texture2D> pictures, int columns)
    {
        int rows = (pictures.Count + columns - 1) / columns;
        var sheet = new Texture2D(columns * size, rows * size, TextureFormat.RGBA32, false);
        var ground = new Color32[sheet.width * sheet.height];
        for (int i = 0; i < ground.Length; i++) ground[i] = new Color32(46, 44, 52, 255);
        sheet.SetPixels32(ground);
        for (int n = 0; n < pictures.Count; n++)
        {
            int x = n % columns * size, y = (rows - 1 - n / columns) * size;
            Color[] over = pictures[n].GetPixels();
            for (int i = 0; i < over.Length; i++) { float a = over[i].a; over[i] = over[i] * a + new Color(.18f, .17f, .2f) * (1f - a); over[i].a = 1f; }
            sheet.SetPixels(x, y, size, size, over);
        }
        File.WriteAllBytes(path, sheet.EncodeToPNG());
    }
}
#endif
