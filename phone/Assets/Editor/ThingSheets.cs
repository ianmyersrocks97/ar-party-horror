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
            if (name == "starter") Call(badge, "TapBack", new Vector2(750f, 1000f)); // the second row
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
        // the four longest effects of the game stand on these pages
        foreach (string id in new[] { "D10", "D101", "D38", "D72" })
        {
            string belief = Array.Find(Things.Roster.items, i => i.id == id).belief;
            int at = new List<BadgePrint.Item>(BadgePrint.ItemsOf(belief)).FindIndex(i => i.id == id);
            Badge("long-" + id, new CardLook(4, Array.FindIndex(Things.Roster.beliefs, b => b.id == belief), 1), BadgeEditor.Part.Belief, 0, 9f, 0f, at / 4);
        }
        Badge("starter", new CardLook(46, 16, 1, 62, 7, 9), BadgeEditor.Part.Belief, 0, 9f);
        Badge("turning", new CardLook(20, 8, 40, 0, 3, 5), BadgeEditor.Part.Clip, 19, 0.9f, 0.2f);
        Badge("skin", new CardLook(12, 17, 90, 80, 2, 1), BadgeEditor.Part.Skin, 7, 0f, -0.3f);
        Badge("job", new CardLook(33, 13, 77, 0, 5, 10), BadgeEditor.Part.Profession, 24);
        badge.Shut();
        var strip = (GameObject)Get(card, "strip");
        strip.SetActive(true);
        var seats = (System.Collections.IList)Get(card, "seats");
        for (int i = 0; i < seats.Count; i++) Call(card, "Fill", seats[i], new CardLook(i * 9 % 67, i * 7 % 26, i * 13 % 105, i * 17, i * 2, i), i == 0 ? "YOU  ·  CHANGE" : "Player " + i, i % 3 == 2 ? null : Things.Roster.items[i * 23].id);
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
        // nine rows: the old four and five of the bag, with the longest texts
        var goods = (Newtonsoft.Json.Linq.JArray)raw["haunt"]["shop"]["catalog"];
        foreach (string id in new[] { "D84", "D10", "D09", "D101", "D38" })
            goods.Add(new Newtonsoft.Json.Linq.JObject { ["id"] = "bag:" + id, ["sourceId"] = id, ["name"] = Things.NameOf(id), ["cost"] = 15, ["uses"] = 3, ["effect"] = new List<BadgePrint.Item>(BadgePrint.ItemsOf(Array.Find(Things.Roster.items, i => i.id == id).belief)).Find(i => i.id == id).does });
        raw["bagVersion"] = 1;
        raw["you"]["bag"] = Newtonsoft.Json.Linq.JObject.Parse(@"{""slots"":3,""items"":[{""instanceId"":""a"",""typeId"":""D31""}]}");
        typeof(BreatherShopController).GetField("_shopView", Hidden).SetValue(shop, BreatherShopLogic.ParseShopState(raw));
        Call(shop, "RefreshBreatherUi");
        Shot(shop.GetComponentInChildren<Canvas>(true), folder + "/screen-shop-bag.png");
        Call(shop, "RefreshRoundQuickUseUi");
        Shot(shop.GetComponentInChildren<Canvas>(true), folder + "/screen-bag.png");
        shop.gameObject.SetActive(false);
        Bags();
        Debug.Log("THINGSHEETS screens");
    }

    /// <summary>The hand, the handle and the inside of the bag, with a made-up snapshot.</summary>
    public static void Bags()
    {
        string folder = Environment.GetEnvironmentVariable("HAUNT_SHEETS");
        ThingRoster r = Things.Roster;
        var bag = new GameObject("bag").AddComponent<BagController>();
        Call(bag, "Awake");
        var rec = new GameObject("rec").AddComponent<RecHudOverlay>();
        Call(rec, "Awake");
        Call(rec, "Update");
        ((UnityEngine.UI.Button)Get(rec, "_allStop")).gameObject.SetActive(true);
        Canvas[] all = { bag.GetComponentsInChildren<Canvas>(true)[0], bag.GetComponentsInChildren<Canvas>(true)[1], rec.GetComponentInChildren<Canvas>(true) };
        var latch = (BagLatch)Get(bag, "latch");
        void Set(string name, object value) => typeof(BagController).GetField(name, Hidden).SetValue(bag, value);
        string Item(int n, string id, string more) { ThingRoster.Entry e = Array.Find(r.items, i => i.id == id); return "{\"instanceId\":\"b" + n + "\",\"typeId\":\"" + id + "\",\"name\":\"" + e.name + "\"," + more + "}"; }
        void Screen(string name, string held, string more, int side, float progress, string lifted, bool down = false, string jam = null)
        {
            string items = Item(1, "D31", @"""effect"":""Blocks one hit for you or a friend beside you."",""uses"":3,""usesMax"":4,""cost"":10,""target"":""player"",""targets"":[""p1"",""p2""],""usable"":true,""from"":""starter""") + "," +
                Item(2, "D209", @"""effect"":""Deal 20 damage to a creature within 1 hop."",""uses"":2,""usesMax"":2,""target"":""monster"",""targets"":[],""usable"":false,""why"":""No creature is close enough."",""from"":""shop""") + "," +
                Item(3, "D94", @"""effect"":""Roll for luck. A high roll hides you for 12 seconds, a low roll makes a noise."",""uses"":-1,""usesMax"":-1,""cost"":5,""target"":""none"",""usable"":true,""from"":""found""") + "," +
                Item(4, "D255", @"""effect"":""Restore 20 HP to yourself or a friend at your spot."",""uses"":1,""usesMax"":1,""passive"":true,""target"":""none"",""usable"":true,""from"":""found""");
            var raw = Newtonsoft.Json.Linq.JObject.Parse(@"{""bagVersion"":1,""players"":[{""id"":""p1"",""name"":""Marta""},{""id"":""p2"",""name"":""Joel""}],""you"":{""bag"":{""slots"":5,""heldId"":" + (held == null ? "null" : "\"" + held + "\"") + @",""equipInMs"":0,""sanity"":64,""sanityMax"":100,""items"":[" + items + "]," + more + "}}}");
            Set("noteAt", new Dictionary<int, float>());
            Set("now", 100f);
            Call(bag, "Read", new MinotaurView { phase = "R2", scenarioId = "H3-02.no-more-hiding", raw = raw, downed = down });
            Set("told", null);
            if (jam != null) Call(bag, "OnRefused", "JAMMED", jam, "x");
            Set("sensor", true); Set("side", side); Set("lifted", lifted); Set("rise", 1f); Set("spin", 25f); Set("raised", down ? 0f : 1f);
            Set("handSlug", Things.SlugOf(held == null ? null : ((BagState)Get(bag, "state")).Find(held).typeId));
            latch.Close();
            latch.Step(0f, false, false, side, true, false);
            Set("held", progress > 0f && progress < 1f); Set("pull", progress > 0f ? 0.09f : 0f); Set("pullShown", progress > 0f && progress < 1f ? 0.09f : 0f);
            for (int i = 0; i < Mathf.RoundToInt(progress * 60f); i++) latch.Step(0.05f, true, true, side, true, false);
            Shot(folder + "/bag-" + name + ".png", () =>
            {
                Call(bag, "Say");
                if (progress > 0f && progress < 1f) Call(bag, "SayPull");
                Call(rec, "Update");
                Call(bag, latch.IsOpen ? "DrawBag" : "DrawHand", 1080, 2400);
            }, all);
        }
        const string quiet = @"""here"":[],""effects"":[],""notes"":[]", full = @"""here"":[{""id"":""f1"",""typeId"":""D198"",""name"":""Meal Prep Box""},{""id"":""f2"",""typeId"":""D199"",""name"":""Spotter Handshake""}],
            ""effects"":[{""id"":""hidden"",""label"":""Monsters cannot see you"",""msLeft"":12000,""good"":true},{""id"":""curse"",""label"":""Your steps are loud"",""msLeft"":31000,""good"":false}],
            ""notes"":[{""id"":1,""text"":""Something under the stairs knows your name."",""kind"":""bad""},{""id"":2,""text"":""The monster goes to the kitchen next."",""kind"":""truth""},{""id"":3,""text"":""Joel is not who he says he is."",""kind"":""whisper""}]";
        Screen("hand", "b1", quiet, 0, 0f, null);
        Screen("hand-notes", "b2", full, 0, 0f, null);
        Screen("hand-slips", "b4", full.Replace("\"effects\":[{", "\"off\":[{"), 0, 0f, null);
        const string calls = @",""spot"":[""peace""],""phrase"":{""text"":""Families can be together forever"",""effect"":""Voices and false views fail on you for 10 seconds, and your last clue is tested."",""cost"":10,""usable"":true,""why"":""""},
            ""job"":{""name"":""Waiter / Waitress"",""effect"":""Once per haunt you slip away: no noise for 20 seconds and the monster loses you for 5."",""passive"":false,""usable"":true,""why"":""""}";
        string spent = calls.Replace("\"usable\":true,\"why\":\"\"", "\"usable\":false,\"why\":\"You did this already. Once per haunt.\"").Replace("[\"peace\"]", "[\"bar\",\"cursed\"]");
        Screen("calls", "b1", full.Replace("31000", "-1") + calls, 0, 0f, null);
        Screen("calls-spent", "b3", quiet + spent, 0, 0f, null);
        Screen("jammed", "b1", quiet + calls, 0, 0f, null, false, "The door to the upstairs bathroom is jammed for 12 seconds. Go round, or open it.");
        Screen("down", "b2", quiet + calls, 0, 0f, null, true);
        Screen("open-spot", "b1", full.Replace("31000", "-1") + calls, -1, 1f, null);
        Screen("hand-none", null, quiet, 0, 0f, null);
        Screen("pull", "b3", quiet, -1, 0.5f, null);
        Screen("open", "b1", full, -1, 1f, null);
        Screen("open-other", "b1", quiet, 1, 1f, null);
        Screen("lifted", "b1", full, -1, 1f, "b3");
        Screen("lifted-held", "b2", quiet, 1, 1f, "b2");
        RecHudOverlay.FormOpen = false; RecHudOverlay.Turned = 0;
        Debug.Log("THINGSHEETS bags");
    }

    private const System.Reflection.BindingFlags Hidden = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    private static object Get(object o, string name) => o.GetType().GetField(name, Hidden).GetValue(o);
    private static void Call(object o, string name, params object[] with) => o.GetType().GetMethod(name, Hidden).Invoke(o, with);

    private static void Shot(Canvas canvas, string path) => Shot(path, null, canvas);

    /// <summary>sized runs when the canvases have the phone's size.</summary>
    private static void Shot(string path, Action sized, params Canvas[] canvases)
    {
        var target = new RenderTexture(1080, 2400, 24);
        var lens = new GameObject("ui lens").AddComponent<Camera>();
        ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.BodycamEnabled = false;
        lens.clearFlags = CameraClearFlags.SolidColor;
        lens.backgroundColor = new Color(.22f, .24f, .22f);
        lens.targetTexture = target;
        // The scaler's own sum for 1080 x 2400, then a plain board in front of the lens: overlay canvases cannot be photographed in batch mode.
        float scale = Mathf.Sqrt(2400f / 1920f);
        foreach (Canvas canvas in canvases)
        {
            canvas.gameObject.SetActive(true);
            canvas.GetComponent<UnityEngine.UI.CanvasScaler>().enabled = false;
            canvas.renderMode = RenderMode.WorldSpace;
            canvas.transform.SetPositionAndRotation(Vector3.forward * 5f, Quaternion.identity);
            canvas.transform.localScale = Vector3.one * 0.01f;
            ((RectTransform)canvas.transform).sizeDelta = new Vector2(1080f, 2400f) / scale;
        }
        sized?.Invoke();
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
