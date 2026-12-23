using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class ThingsTests
{
    private static JObject Json(string text) => JObject.Parse(text.Replace('\'', '"'));

    [Test]
    public void EveryRosterEntryHasItsModelPictureAndFit()
    {
        ThingRoster r = Things.Roster;
        Assert.That(new[] { r.heads.Length, r.beliefs.Length, r.professions.Length }, Is.EqualTo(new[] { 67, 26, 105 }));
        var slugs = new HashSet<string>(r.heads);
        foreach (var e in r.items) slugs.Add(e.slug);
        foreach (var e in r.beliefs) slugs.Add(e.slug);
        foreach (var e in r.professions) slugs.Add(e.slug);
        var missing = new List<string>();
        foreach (string slug in slugs)
            if (Resources.Load<GameObject>("Things/" + slug) == null || Resources.Load<Texture2D>("Things/" + slug + "-skin") == null) missing.Add(slug);
        foreach (string slug in r.heads) if (!(Things.FitOf(slug)?.w > 0f)) missing.Add(slug + " fit");
        foreach (var e in r.beliefs) if (Things.FitOf(e.slug)?.hi == null) missing.Add(e.slug + " fit");
        foreach (var e in r.professions) if (Things.FitOf(e.slug)?.hi == null) missing.Add(e.slug + " fit");
        Assert.That(missing, Is.Empty);
        foreach (string shop in new[] { "D209", "D198", "D255", "D199" }) Assert.That(Things.SlugOf(shop), Is.Not.Null, "shop item " + shop);
    }

    [Test]
    public void ALookSurvivesTheHostAndRefusesNonsense()
    {
        var look = new CardLook(66, 25, 104);
        JObject sent = Json("{'head':67,'belief':'belief-26','profession':'profession-105'}");
        Assert.That(CardLook.TryRead(sent, out CardLook read) && read.Equals(look), Is.True);
        foreach (string bad in new[] { "{'head':68,'belief':'belief-1','profession':'profession-1'}", "{'head':'1'}", "{'head':1,'belief':'x','profession':'profession-1'}", "{}" })
            Assert.That(CardLook.TryRead(Json(bad), out _), Is.False, bad);
        Assert.That(CardLook.TryRead(null, out _), Is.False);
        Assert.That(look.Stepped(0, 1).head, Is.Zero);
        Assert.That(new CardLook(0, 0, 0).Stepped(2, -10).profession, Is.EqualTo(95));
        Assert.That(PlayerCard.Parse("500,junk").Equals(new CardLook(500 % 67, 0, 0)), Is.True);
    }

    [Test]
    public void OnlyTheFivePowersReachTheEngine()
    {
        JObject snapshot = Json("{'haunt':{'professions':[{'id':'karen','sourceId':'profession-1'}]}}");
        Assert.That(PlayerCard.PowerId(snapshot, "profession-1"), Is.EqualTo("karen"));
        Assert.That(PlayerCard.PowerId(snapshot, "profession-2"), Is.EqualTo("none"));
        Assert.That(PlayerCard.PowerId(new JObject(), "profession-1"), Is.Null);
    }

    [Test]
    public void ObjectsOnTheFloorAreReadFromEveryKindOfHaunt()
    {
        var seen = new List<PropSighting>();
        HauntPropsLogic.Read(Json(@"{
            'offerings':[{'id':'off-01','nodeId':'n1','state':'STAGED','carriedBy':null},{'id':'off-02','nodeId':'n1','state':'CARRIED','carriedBy':'p1'}],
            'items':[{'id':'crucifix','typeId':'D01','nodeId':'n2','state':'STAGED','spent':false},{'id':'x','typeId':'D02','nodeId':'n2','state':'STAGED','spent':true}],
            'haunt':{'items':[{'typeId':'D286','nodeId':'n3','carried':false}],'floorItems':[{'nodeId':'n4','typeId':'SPENT_THROWABLE','count':2}],
                     'water':{'floorItems':[{'nodeId':'n5','typeId':'BLESSED_WATER','count':0}]},'gifts':[{'id':'gift-bread','nodeId':'n6','carriedBy':null}]}}"), "R1", seen);
        Assert.That(seen.ConvertAll(p => p.slug + "@" + p.nodeId),
            Is.EqualTo(new[] { "golden-calf@n1", "crucifix@n2", "athena-owl@n3", "brick@n4", "brick@n4", "challah@n6" }));
        HauntPropsLogic.Read(null, null, seen);
        Assert.That(seen, Is.Empty);
    }

    [Test]
    public void EveryPropAndFixtureNameIsARealModel()
    {
        foreach (string type in new[] { "SPENT_THROWABLE", "OBOL_TRIBUTE", "OBSIDIAN_MIRROR", "BAGUA_MIRROR", "BRASS_WHISTLE", "FLASH_BULB", "SLEDGE_PROP", "BLESSED_WATER",
            "GARLIC", "BLESSING_FLASK", "DROWNED_RELIC", "SEA_SALT", "CIRCLE_CHALK", "SILVER_BELL", "COLD_IRON", "ROWAN_CHARM", "TRUE_NAME_SCROLL", "CLAY_MALLET",
            "IRON_CHISEL", "WRENCH", "CUTTER", "DEFUSE_KIT", "BLESS_STONE", "SILVER_BLADE", "SILVER_BOLTS", "BANISH_SIGIL", "D286", "D261", "D01", "D02", "D23", "D61", "D72" })
            Has(HauntPropsLogic.SlugFor(null, type), type);
        foreach (string gift in new[] { "gift-ring", "gift-bread", "gift-coin", "gift-lantern" }) Has(HauntPropsLogic.SlugFor(gift, null), gift);
        for (int i = 1; i <= 12; i++) Has(HauntPropsLogic.SlugFor("off-" + i.ToString("00"), null), "offering " + i);
        foreach (string label in new[] { "Mirror", "Mirror · Ian", "Brazier", "Torch", "Evidence", "Core", "Page", "Read here", "Lamp open", "Bell in 3s", "Stone (lit)", "Grave",
            "Circle 1/3", "Light here", "Keepsake", "Crushed · clear it", "Fragment 1", "Ward · open", "Place Ward", "Seal · OPEN", "CRUSH in 2s", "Anchor 1/2", "Burning 20%" })
        {
            Assert.That(Things.FixtureFor(label, out string slug, out _), Is.True, label);
            Has(slug, label);
        }
        Assert.That(Things.FixtureFor("THE HUNTER", out _, out _), Is.False);
    }

    private static void Has(string slug, string what) =>
        Assert.That(slug != null && Resources.Load<GameObject>("Things/" + slug) != null, Is.True, what + " -> " + slug);

    [Test]
    public void AnObjectStandsUnderItsWordsAndLeavesWithThem()
    {
        var words = new GameObject("marker").AddComponent<TextMesh>();
        words.text = "Mirror";
        words.transform.position = new Vector3(1f, 1.2f, 2f);
        Things.Under(words, new Vector3(1f, 0f, 2f));
        var body = words.GetComponent<ThingBody>();
        Assert.That(body.Slug, Is.EqualTo("bagua-mirror"));
        Assert.That(body.Position.y, Is.InRange(0.27f, 1.0f));
        words.text = "FLOODED";
        Things.Under(words, Vector3.zero);
        Assert.That(words.transform.childCount, Is.Zero);
        Object.DestroyImmediate(words.gameObject);
    }

    [TestCase("H3-02.no-more-hiding")]
    [TestCase("H6-01.dracula")]
    public void TheShopBagIsReadInEveryHaunt(string scenario)
    {
        JObject snapshot = Json(@"{'haunt':{'phase':'BREATHER_1','shop':{'open':true,'catalog':[{'id':'brick','sourceId':'D209','name':'The Brick','cost':20,'target':'enemy'}]}},
            'you':{'coins':30,'strikeTargets':['e1'],'inventory':['x'],'items':[{'id':'crucifix','instanceId':'crucifix'}],
                   'shopItems':[{'id':'brick','instanceId':'shop-item-1','sourceId':'D209','name':'The Brick','uses':2}]}}");
        snapshot["scenarioId"] = scenario;
        BreatherShopView shop = BreatherShopLogic.ParseShopState(snapshot);
        Assert.That(BreatherShopLogic.CanBuy(shop, "brick", out _), Is.True);
        Assert.That(shop.ownedItems.ConvertAll(i => i.instanceId), Is.EqualTo(new[] { "shop-item-1" }));
        shop.phase = "R1";
        Assert.That(BreatherShopLogic.ResolveUseItemTarget(shop, shop.ownedItems[0], out string target) && target == "e1", Is.True);
        float y = BreatherShopLogic.QuickUseMinY(new MinotaurView { scenarioId = scenario });
        Assert.That(y, Is.EqualTo(scenario.StartsWith("H6") ? 0.43f : 0.325f), "Dracula's own HUD fills 0.33..0.42");
    }
}
