using System.Linq;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class BagTests
{
    private static BagState Read(string bag) => BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":{""bag"":" + bag + "}}"));

    [Test]
    public void AnOldHostHasNoBag()
    {
        Assert.That(BagState.Read(null), Is.Null);
        Assert.That(BagState.Read(JObject.Parse(@"{""you"":{""bag"":{""slots"":2}}}")), Is.Null, "no bagVersion");
        Assert.That(BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":null}")), Is.Null);
        Assert.That(BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":{}}")), Is.Null);
        Assert.That(BagState.HeldBy(JObject.Parse(@"{""bagHeld"":null}")), Is.Null.Or.Empty);
        Assert.That(BagState.HeldBy(JObject.Parse(@"{""bagHeld"":""D31""}")), Is.EqualTo("D31"));
    }

    [Test]
    public void AFullBagIsReadAndTheNewestNoteComesFirst()
    {
        BagState bag = Read(@"{""slots"":3,""heldId"":""b1"",""equipInMs"":700,""sanity"":40,""sanityMax"":120,
            ""items"":[{""instanceId"":""b1"",""typeId"":""D31"",""name"":""Kara"",""effect"":""Blocks."",""uses"":-1,""usesMax"":-1,""cost"":10,""readyInMs"":500,""passive"":false,""target"":""player"",""targets"":[""p2"",""p2"",""p3""],""usable"":false,""why"":""Too far."",""from"":""starter""}],
            ""here"":[{""id"":""f1"",""typeId"":""D94"",""name"":""Bone Dice""}],
            ""effects"":[{""id"":""hidden"",""label"":""Hidden"",""msLeft"":12000,""good"":true}],
            ""notes"":[{""id"":1,""text"":""old"",""kind"":""info""},{""id"":2,""text"":""new"",""kind"":""whisper""}]}");
        Assert.That(bag.slots, Is.EqualTo(3));
        Assert.That(bag.equipInMs, Is.EqualTo(700));
        Assert.That(bag.sanity, Is.EqualTo(40));
        Assert.That(bag.sanityMax, Is.EqualTo(120));
        Assert.That(bag.Held.uses, Is.EqualTo(-1));
        Assert.That(bag.Held.targets, Is.EqualTo(new[] { "p2", "p3" }));
        Assert.That(bag.Held.why, Is.EqualTo("Too far."));
        Assert.That(bag.here.Single().typeId, Is.EqualTo("D94"));
        Assert.That(bag.effects.Single().good, Is.True);
        Assert.That(bag.notes.Select(n => n.text), Is.EqualTo(new[] { "new", "old" }));
    }

    [Test]
    public void MissingAndBrokenFieldsNeverThrow()
    {
        BagState empty = Read("{}");
        Assert.That(empty.slots, Is.EqualTo(2));
        Assert.That(empty.Held, Is.Null);
        Assert.That(empty.items.Count + empty.here.Count + empty.effects.Count + empty.notes.Count, Is.Zero);
        BagState odd = Read(@"{""slots"":null,""heldId"":""gone"",""sanityMax"":0,""items"":[null,7,{},{""instanceId"":""a""},{""instanceId"":""b"",""typeId"":""D31""},{""instanceId"":""b"",""typeId"":""D94""}],
            ""here"":{},""effects"":[{""id"":""x""}],""notes"":[""text"",{""id"":3}]}");
        Assert.That(odd.items.Single().name, Is.EqualTo(Things.NameOf("D31")), "a nameless item takes the roster's name");
        Assert.That(odd.items[0].usable, Is.False);
        Assert.That(odd.items[0].targets, Is.Empty);
        Assert.That(odd.Held, Is.Null);
        Assert.That(odd.sanityMax, Is.GreaterThan(0));
        Assert.That(odd.here.Count + odd.effects.Count + odd.notes.Count, Is.Zero);
    }

    [Test]
    public void ShoutPowerAndSpotAreReadAndMinusOneStays()
    {
        BagState bag = Read(@"{""items"":[{""instanceId"":""a"",""typeId"":""D31"",""readyInMs"":-1}],""effects"":[{""id"":""half"",""label"":""Half harm"",""msLeft"":-1,""good"":true}],
            ""spot"":[""peace"",""cursed"",""new kind"",7],""phrase"":{""text"":""Om"",""effect"":""Calm."",""cost"":10,""usable"":false,""why"":""Next round again.""},
            ""job"":{""name"":""Teacher"",""effect"":""Always on."",""passive"":true,""usable"":false,""why"":""It works by itself.""}}");
        Assert.That(bag.items[0].readyInMs, Is.EqualTo(-1));
        Assert.That(bag.effects[0].msLeft, Is.EqualTo(-1));
        Assert.That(bag.spot.Select(s => s.good), Is.EqualTo(new[] { true, false }), "an unknown kind is left out");
        Assert.That(bag.phrase.name, Is.EqualTo("Om"));
        Assert.That(bag.phrase.why, Is.EqualTo("Next round again."));
        Assert.That(bag.phrase.cost, Is.EqualTo(10));
        Assert.That(bag.job.passive, Is.True);
        BagState old = Read(@"{""phrase"":null,""job"":""?"",""spot"":{}}");
        Assert.That(old.phrase, Is.Null);
        Assert.That(old.job, Is.Null);
        Assert.That(old.spot, Is.Empty);
    }

    [Test]
    public void TheShopKeepsTheBagsOwnGoods()
    {
        BreatherShopView shop = BreatherShopLogic.ParseShopState(JObject.Parse(@"{""bagVersion"":1,""haunt"":{""phase"":""BREATHER_1"",""shop"":{""open"":true,""catalog"":[{""id"":""bag:D31"",""sourceId"":""D31"",""name"":""Kara"",""cost"":15,""uses"":3,""effect"":""Blocks one hit.""}]}},
            ""you"":{""coins"":20,""hp"":60,""shopItems"":[],""bag"":{""slots"":2,""items"":[]}}}"));
        Assert.That(shop.catalog.Single().id, Is.EqualTo("bag:D31"));
        Assert.That(shop.catalog[0].effect, Is.EqualTo("Blocks one hit."));
        Assert.That(Things.Icon(Things.SlugOf(shop.catalog[0].sourceId)), Is.Not.Null);
        Assert.That(BreatherShopLogic.CanBuy(shop, "bag:D31", out _), Is.True);
    }

    [Test]
    public void TargetsAreCalledByTheirNames()
    {
        JObject raw = JObject.Parse(@"{""players"":[{""id"":""p2"",""name"":""Joel""}]}");
        Assert.That(BagState.TargetName(raw, "p2", "p1"), Is.EqualTo("JOEL"));
        Assert.That(BagState.TargetName(raw, "p1", "p1"), Is.EqualTo("YOURSELF"));
        Assert.That(BagState.TargetName(raw, "star-spawn_2", "p1"), Is.EqualTo("STAR SPAWN 2"));
    }

    private static void Hold(BagLatch latch, float seconds, bool held = true, bool pulled = true, int side = 1, bool sensor = true, bool stopped = false)
    {
        for (int i = Mathf.RoundToInt(seconds * 20f); i > 0; i--) latch.Step(0.05f, held, pulled, side, sensor, stopped);
    }

    [Test]
    public void TheBagOpensAfterThreeSecondsSidewaysWithTheHandleUp()
    {
        var latch = new BagLatch();
        Hold(latch, 2.9f);
        Assert.That(latch.IsOpen, Is.False);
        Assert.That(latch.Progress, Is.InRange(0.9f, 1f));
        Hold(latch, 0.1f);
        Assert.That(latch.IsOpen, Is.True);
        Hold(latch, 5f, held: false);
        Assert.That(latch.IsOpen, Is.True, "it stays open without a finger");
        Hold(latch, 0.05f, held: false, side: 0);
        Assert.That(latch.IsOpen, Is.False, "upright closes it");
        Hold(latch, 0.05f, held: false, side: 0); Hold(latch, 3f);
        Assert.That(latch.IsOpen, Is.True, "a new pull opens it again");
        latch.Hit();
        Assert.That(latch.IsOpen, Is.True, "a hit only breaks the opening");
        latch.Step(0.05f, false, false, 1, true, true);
        Assert.That(latch.IsOpen, Is.False, "ALL-STOP closes it");
    }

    [Test]
    public void EverythingElseStartsTheThreeSecondsOver()
    {
        foreach (string how in new[] { "let go", "handle down", "upright", "hit", "stop" })
        {
            var latch = new BagLatch();
            Hold(latch, 2.5f);
            if (how == "hit") latch.Hit();
            else latch.Step(0.05f, how != "let go", how != "handle down", how == "upright" ? 0 : 1, true, how == "stop");
            Assert.That(latch.Progress, Is.Zero, how);
            Hold(latch, 2.5f);
            Assert.That(latch.IsOpen, Is.False, how);
        }
        var hit = new BagLatch();
        Hold(hit, 1f); hit.Hit(); Hold(hit, 6f);
        Assert.That(hit.IsOpen, Is.False, "after a hit the finger has to let go first");
        Hold(hit, 0.05f, held: false); Hold(hit, 3f);
        Assert.That(hit.IsOpen, Is.True);
        var stall = new BagLatch();
        stall.Step(10f, true, true, 1, true, false);
        Assert.That(stall.Progress, Is.LessThan(0.05f), "one long frame is not three seconds");
    }

    [Test]
    public void APhoneWithoutASensorOnlyHoldsTheHandle()
    {
        var latch = new BagLatch();
        Hold(latch, 3f, pulled: false, side: 0, sensor: false);
        Assert.That(latch.IsOpen, Is.True);
        Hold(latch, 1f, held: false, side: 0, sensor: false);
        Assert.That(latch.IsOpen, Is.True, "nothing tells it to close but the button");
        latch.Close();
        Assert.That(latch.IsOpen, Is.False);
    }

    [Test]
    public void BothWaysOfLyingSidewaysCountAndTheAngleHasSlack()
    {
        Vector3 At(float roll) => new Vector3(Mathf.Sin(roll * Mathf.Deg2Rad), -Mathf.Cos(roll * Mathf.Deg2Rad), 0f);
        Assert.That(BagLatch.SideOf(At(0f), 1), Is.Zero);
        Assert.That(BagLatch.SideOf(At(90f), 0), Is.EqualTo(1));
        Assert.That(BagLatch.SideOf(At(-90f), 0), Is.EqualTo(-1));
        Assert.That(BagLatch.SideOf(At(48f), 0), Is.Zero);
        Assert.That(BagLatch.SideOf(At(48f), 1), Is.EqualTo(1));
        Assert.That(BagLatch.SideOf(At(180f), 1), Is.EqualTo(1), "upside down changes nothing");
        Assert.That(BagLatch.SideOf(new Vector3(0.05f, -0.05f, -1f), -1), Is.EqualTo(-1), "flat on the table");
        Assert.That(BagLatch.SideOf(Vector3.zero, 1), Is.EqualTo(1));
    }

    [Test]
    public void ItemsKeepTheirPlaceWhileOthersComeAndGo()
    {
        var placed = new string[BagController.Places];
        string Items(params string[] ids) => @"{""items"":[" + string.Join(",", ids.Select(i => @"{""instanceId"":""" + i + @""",""typeId"":""D31""}")) + "]}";
        BagController.Place(placed, Read(Items("a", "b", "c")));
        BagController.Place(placed, Read(Items("a", "c")));
        Assert.That(placed.Take(3), Is.EqualTo(new[] { "a", null, "c" }));
        BagController.Place(placed, Read(Items("a", "c", "d")));
        Assert.That(placed.Take(3), Is.EqualTo(new[] { "a", "d", "c" }));
        BagController.Place(placed, Read(Items("1", "2", "3", "4", "5", "6", "7", "8")));
        Assert.That(placed.Distinct().Count(), Is.EqualTo(BagController.Places));
    }

    [Test]
    public void TheBagsControlsStayOffAllStopTheClockAndEachOther()
    {
        var stop = new HudBand(0.648f, 0.019f, 0.96f, 0.075f);
        var clock = new HudBand(0f, 0.019f, 0.27f, 0.075f);
        bool Meet(HudBand a, HudBand b) => a.xMin < b.xMax && b.xMin < a.xMax && a.yMin < b.yMax && b.yMin < a.yMax;
        Assert.That(Meet(BagController.HandleBand, stop), Is.False);
        Assert.That(Meet(BagController.HandleBand, clock), Is.False);
        Assert.That(Meet(BagController.TagBand, BagController.HandleBand), Is.False);
        Assert.That(BagController.TagBand.yMax, Is.LessThan(BreatherShopLogic.QuickUseMinY(null)), "under the notes");
        Assert.That(BagController.TagBand.xMin, Is.GreaterThan(0.34f), "right of CANCEL");
        foreach (HudBand mine in new[] { BagController.ShoutBand, BagController.PowerBand, BagController.SosBand })
            foreach (HudBand other in new[] { stop, clock, BagController.TagBand, BagController.HandleBand }) Assert.That(Meet(mine, other), Is.False);
        Assert.That(Meet(BagController.ShoutBand, BagController.PowerBand), Is.False);
        Assert.That(BagController.ShoutBand.xMin, Is.GreaterThan(0.62f), "right of the item in the hand");
    }

    [Test]
    public void EveryPlaceOfEveryLiningIsOnTheScreenLeftOfThePapers()
    {
        BagKit kit = BagKit.Current;
        Assert.That(kit.insides, Is.Not.Empty);
        Assert.That(kit.handles, Is.Not.Empty);
        foreach (BagKit.Look inside in kit.insides)
        {
            Assert.That(inside.places.Length, Is.EqualTo(5), inside.id);
            for (int i = 0; i < BagController.Places; i++)
            {
                Rect at = BagStage.AreaOf(inside, i, 2400f / 1080f);
                Assert.That(at.xMin, Is.GreaterThan(0.02f), inside.id + " " + i);
                Assert.That(at.xMax, Is.LessThan(0.72f), inside.id + " " + i);
                Assert.That(at.center.y, Is.GreaterThan(0.2f), inside.id + " " + i);
                Assert.That(at.center.y, Is.LessThan(0.84f), inside.id + " " + i); // a tip may go under the top papers
            }
            if (inside.id != "plain") Assert.That(Resources.Load<GameObject>("Bag/" + inside.id), Is.Not.Null, inside.id);
        }
        foreach (BagKit.Look handle in kit.handles)
            if (handle.id != "plain") Assert.That(Resources.Load<GameObject>("Bag/" + handle.id), Is.Not.Null, handle.id);
        Assert.That(BagKit.IndexOf(kit.insides, "no such lining"), Is.Zero);
    }

    [Test]
    public void NameTagsNeverCoverEachOther()
    {
        foreach (float y in new[] { 0.17f, 0.35f, 0.6f }) // six items in one heap
        {
            var items = new Rect[BagController.Places];
            var tags = new Rect[BagController.Places];
            for (int i = 0; i < items.Length; i++) items[i] = new Rect(0.3f + i * 0.02f, y, 0.1f, 0.2f);
            BagController.LayTags(items, tags);
            NoTwoMeet(tags, y.ToString());
        }
    }

    private static void NoTwoMeet(Rect[] tags, string where)
    {
        for (int i = 0; i < tags.Length; i++)
        {
            if (tags[i].width <= 0f) continue;
            Assert.That(tags[i].yMin, Is.InRange(0.16f, 0.83f), where);
            for (int k = 0; k < i; k++) Assert.That(tags[i].Overlaps(tags[k]), Is.False, where + ": " + i + " on " + k);
        }
    }

    [Test]
    public void NameTagsKeepOffTheOtherItemsInEveryLining()
    {
        foreach (BagKit.Look inside in BagKit.Current.insides)
            foreach (int count in new[] { 3, 5 })
            {
                var items = new Rect[BagController.Places];
                var tags = new Rect[BagController.Places];
                for (int i = 0; i < count; i++) items[i] = BagStage.AreaOf(inside, i, 2400f / 1080f);
                BagController.LayTags(items, tags);
                NoTwoMeet(tags, inside.id);
                for (int i = 0; i < count; i++)
                {
                    for (int k = 0; k < count; k++) if (k != i) Assert.That(BagController.Shared(tags[i], items[k]), Is.LessThan(0.2f), inside.id + " of " + count + ": tag " + i + " on item " + k);
                    Assert.That(Mathf.Abs(tags[i].center.x - items[i].center.x), Is.LessThan(0.2f), inside.id + ": tag " + i + " wandered off");
                }
                Assert.That(tags[count].width, Is.Zero, "no item, no tag");
            }
    }

    [Test]
    public void ANewBagHostHidesTheOldBarAndCountsTheBagsPlaces()
    {
        const string shop = @"""haunt"":{""phase"":""BREATHER_1"",""shop"":{""open"":true,""catalog"":[{""id"":""brick"",""sourceId"":""D209"",""name"":""The Brick"",""cost"":20,""uses"":2}]}},""you"":{""coins"":40,""hp"":60,""shopItems"":[]";
        BreatherShopView old = BreatherShopLogic.ParseShopState(JObject.Parse("{" + shop + "}}"));
        Assert.That(old.oneBag, Is.False);
        Assert.That(old.bag, Is.Null);
        string Full(int slots) => @"{""bagVersion"":1," + shop + @",""bag"":{""slots"":" + slots + @",""items"":[{""instanceId"":""a"",""typeId"":""D31""},{""instanceId"":""b"",""typeId"":""D94""}]}}}";
        BreatherShopView now = BreatherShopLogic.ParseShopState(JObject.Parse(Full(2)));
        Assert.That(now.oneBag, Is.True);
        Assert.That(BreatherShopLogic.CanBuy(old, "brick", out _), Is.True);
        Assert.That(BreatherShopLogic.CanBuy(now, "brick", out _), Is.False, "two found items fill two places");
        Assert.That(BreatherShopLogic.CanBuy(BreatherShopLogic.ParseShopState(JObject.Parse(Full(3))), "brick", out _), Is.True);
    }

    // ------------------------------------------------------------------ the starting item

    [Test]
    public void TheStartingItemIsTheFirstUntilOneIsPickedAndANewBeliefStartsOver()
    {
        CardLook look = new CardLook(4, 3, 2);
        var items = BadgePrint.ItemsOf(look.BeliefId).Select(i => i.id).ToArray();
        Assert.That(items.Length, Is.GreaterThan(1));
        Assert.That(look.StarterId, Is.EqualTo(items[0]));
        CardLook same = look;
        look.starter = items[1];
        Assert.That(look.StarterId, Is.EqualTo(items[1]));
        Assert.That(look, Is.EqualTo(same), "what is printed on the front did not change");
        CardLook other = look.Stepped((int)BadgeEditor.Part.Belief, 1);
        Assert.That(other.StarterId, Is.EqualTo(BadgePrint.ItemsOf(other.BeliefId).First().id));
        Assert.That(look.Stepped((int)BadgeEditor.Part.Hair, 1).StarterId, Is.EqualTo(items[1]), "new hair keeps it");
        look.starter = "D0";
        Assert.That(look.StarterId, Is.EqualTo(items[0]), "not of this belief");
    }

    [Test]
    public void ARowPicksAndTheRestOfTheBackTurnsThePage()
    {
        for (int row = 0; row < 4; row++) Assert.That(BadgePrint.RowAt(new Vector2(750f, 606f + row * 274f + 120f)), Is.EqualTo(row));
        foreach (Vector2 beside in new[] { new Vector2(750f, 300f), new Vector2(750f, 1900f), new Vector2(60f, 800f), new Vector2(1450f, 800f) })
            Assert.That(BadgePrint.RowAt(beside), Is.EqualTo(-1), beside.ToString());
    }

    [Test]
    public void ThePickIsSavedWithTheLookAndOldSavesStillLoad()
    {
        CardLook look = new CardLook(4, 3, 2, 50, 7, 1);
        look.starter = BadgePrint.ItemsOf(look.BeliefId).Last().id;
        string text = PlayerCard.Save(look);
        Assert.That(PlayerCard.Parse(text).StarterId, Is.EqualTo(look.starter));
        Assert.That(PlayerCard.Parse(text), Is.EqualTo(look));
        CardLook old = PlayerCard.Parse(text.Substring(0, text.LastIndexOf(',')));
        Assert.That(old, Is.EqualTo(look));
        Assert.That(old.StarterId, Is.EqualTo(BadgePrint.ItemsOf(look.BeliefId).First().id));
    }
}
