using System.Collections.Generic;
using System.Linq;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class NightTests
{
    private const string Night = @"{""you"":{""id"":""p1"",""night"":{""coins"":40,""xp"":110,""rank"":2,""nextRankXp"":250,
            ""ghost"":{""readyInMs"":12000,""targets"":[""p2""],""acts"":[{""id"":""whisper"",""name"":""Whisper"",""effect"":""e"",""needsTarget"":true,""usable"":false},{""id"":""jam"",""name"":""Jam"",""usable"":true},7,{}]},
            ""recap"":{""purse"":64,""coins"":24,""xp"":110,""rankUp"":true,""falseWhispers"":[""The cellar is safe."",3]}}},
        ""night"":{""version"":1,""kid"":true,""haunts"":1,""players"":[{""id"":""p1"",""ready"":true},{""id"":""p2"",""ready"":false}],""waiting"":[""Sam""],
            ""tutorial"":{""cues"":[{""id"":""T-01"",""atMs"":1798070000000,""teaches"":""freeze"",""line"":""Boo!"",""loud"":true},{""id"":""T-02""},null]},
            ""reveal"":{""name"":""The Mimic"",""genre"":""Robots Future"",""sound"":""whisper"",""atMs"":1798070450000},
            ""merchant"":{""name"":""MyR5"",""line"":""Maybe.""},
            ""recap"":{""name"":""the Mimic"",""won"":true,""rounds"":3,""best"":""Ann brought Sam back."",""players"":[{""id"":""p1"",""name"":""Ann"",""title"":""Lifesaver"",""revives"":1,""objectives"":2,""downs"":0,
                ""items"":[{""typeId"":""D31"",""uses"":2}],""coins"":24,""rank"":2,""rankUp"":true}]}}}";

    [Test]
    public void AnOldHostHasNoNight()
    {
        Assert.That(NightState.Read(null), Is.Null);
        Assert.That(NightState.Read(JObject.Parse(@"{""you"":{""night"":{}}}")), Is.Null);
        Assert.That(NightState.Read(JObject.Parse(@"{""night"":{""version"":0}}")), Is.Null);
        Assert.That(NightState.Read(JObject.Parse(@"{""night"":null}")), Is.Null);
        NightState bare = NightState.Read(JObject.Parse(@"{""night"":{""version"":1,""players"":3,""tutorial"":null,""recap"":null},""you"":null}"));
        Assert.That(bare.ghost == null && bare.cues == null && bare.reveal == null && bare.recap == null && !bare.ready, Is.True);
        Assert.That(bare.rank, Is.EqualTo(1));
    }

    [Test]
    public void AFullNightIsReadAndBrokenPartsAreLeftOut()
    {
        NightState n = NightState.Read(JObject.Parse(Night));
        Assert.That(n.kid && n.ready, Is.True);
        Assert.That(n.waiting, Is.EqualTo(new[] { "Sam" }));
        Assert.That(n.cues.Single().atMs, Is.EqualTo(1798070000000d));
        Assert.That(n.reveal.name, Is.EqualTo("The Mimic"));
        Assert.That(n.merchantLine, Is.EqualTo("Maybe."));
        Assert.That(n.ghost.acts.Select(a => a.id), Is.EqualTo(new[] { "whisper", "jam" }));
        Assert.That(n.recap.lies, Is.EqualTo(new[] { "The cellar is safe." }));
        Assert.That(n.recap.players[0].did, Is.EqualTo("2 tasks, 1 revive"));
        Assert.That(n.recap.players[0].items, Is.EqualTo(Things.NameOf("D31") + " x2"));
    }

    [Test]
    public void EveryLessonPlaysOnceAndLateOrHushedOnesAreDropped()
    {
        var cues = new List<NightCue> { new NightCue { id = "a", atMs = 1000 }, new NightCue { id = "b", atMs = 5000 }, new NightCue { id = "c", atMs = 9000 } };
        var lessons = new NightLessons();
        Assert.That(lessons.Step(cues, 999, false), Is.Null);
        Assert.That(lessons.Step(cues, 1100, false).id, Is.EqualTo("a"));
        Assert.That(lessons.Step(cues, 1200, false), Is.Null, "once");
        Assert.That(lessons.Step(cues, 5100, true), Is.Null, "the committee teaches");
        Assert.That(lessons.Step(cues, 5200, false), Is.Null, "dropped, not kept for later");
        cues[2].atMs = 20000; // the host moved it after a stop
        Assert.That(lessons.Step(null, 21000, false), Is.Null);
        Assert.That(lessons.Step(cues, 23001, false), Is.Null, "more than three seconds late");
        lessons.Forget();
        Assert.That(lessons.Step(cues, 22000, false).id, Is.EqualTo("c"));
    }

    [Test]
    public void EveryLessonHasASoundInTheBuild()
    {
        var clips = new HashSet<string>(Resources.LoadAll<AudioClip>("Audio").Select(c => System.Text.RegularExpressions.Regex.Replace(c.name, @"-\d+$", "")));
        foreach (string teaches in new[] { "look-at-anchor", "check-vents", "door-choke", "noise-radii", "freeze", "walk-dont-run", "false-steps", "card-opt-in", "search-anchor", "hide-corner", "all-stop-tv", "badge", "new" })
            Assert.That(clips, Does.Contain(NightLessons.SoundOf(teaches).clip), teaches);
    }

    [Test]
    public void TheNameStaysHiddenUntilItsMoment()
    {
        NightState n = NightState.Read(JObject.Parse(Night));
        double at = n.reveal.atMs;
        Assert.That(n.Conceals("LOBBY", at + 1, false), Is.True);
        Assert.That(n.Conceals("PREP", at - 1, false), Is.True);
        Assert.That(n.Conceals("PREP", null, false), Is.True, "no clock yet");
        Assert.That(n.Conceals("PREP", at, false), Is.False);
        Assert.That(n.Conceals("PREP", at - 1, true), Is.False, "once out it stays out");
        Assert.That(n.Conceals("R1", at - 1, false), Is.True);
        Assert.That(n.Conceals("R1", null, false), Is.False, "never play blind");
        Assert.That(n.Conceals("R2", at - 1, false), Is.False);
        n.reveal = null;
        Assert.That(n.Conceals("PREP", at, false), Is.True, "paused before the reveal");
    }

    [TestCase("THE MOULT\nSOLO: hard", "SOMETHING\nSOLO: hard")]
    [TestCase("BREATHER 2: PREPARE FOR CLOWN FINALE", "BREATHER 2: PREPARE FOR SOMETHING FINALE")]
    [TestCase("The Star-Spawn wakes", "Something wakes")]
    [TestCase("Follow the lamp.", "Follow something.")]
    [TestCase("PREP: GATHER GARLIC", "PREP: GATHER GARLIC")]
    [TestCase("Clamp the message", "Clamp the message")]
    public void NamesBecomeSomething(string text, string masked)
    {
        Assert.That(NightState.Masked(text), Is.EqualTo(masked));
    }

    [Test]
    public void ACoveredNameComesBackAsItWasWritten()
    {
        var hud = new GameObject("MoultHudCanvas", typeof(Canvas));
        var night = new GameObject("night").AddComponent<NightController>();
        try
        {
            var words = new GameObject("words").AddComponent<UnityEngine.UI.Text>();
            words.transform.SetParent(hud.transform, false);
            words.text = "THE MOULT";
            const System.Reflection.BindingFlags hidden = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
            void Frame(bool conceal)
            {
                typeof(NightController).GetField("conceal", hidden).SetValue(night, conceal);
                typeof(NightController).GetMethod("LateUpdate", hidden).Invoke(night, null);
            }
            Frame(true);
            Assert.That(words.text, Is.EqualTo("SOMETHING"));
            words.text = "The Moult is close"; // the haunt writes again
            Frame(true);
            Assert.That(words.text, Is.EqualTo("Something is close"));
            Frame(false);
            Assert.That(words.text, Is.EqualTo("The Moult is close"));
        }
        finally { Object.DestroyImmediate(hud); Object.DestroyImmediate(night.gameObject); }
    }

    [Test]
    public void OnlyTheHauntsOwnScreensAreCovered()
    {
        foreach (string canvas in new[] { "MoultHudCanvas", "HauntActionsCanvas", "GameTypeOverlayCanvas" }) Assert.That(NightController.Tells(canvas), Is.True, canvas);
        foreach (string canvas in new[] { "RecHudCanvas", "NightCanvas", "NightPaperCanvas", "PlayerCardCanvas" }) Assert.That(NightController.Tells(canvas), Is.False, canvas);
    }

    [Test]
    public void AGhostIsToldWhyItCannotHaunt()
    {
        NightGhost ghost = NightState.Read(JObject.Parse(Night)).ghost;
        NightAct whisper = ghost.acts[0], jam = ghost.acts[1];
        Assert.That(NightState.WhyNot(ghost, whisper, 12, "R1"), Is.EqualTo("In 12 s"));
        Assert.That(NightState.WhyNot(ghost, whisper, 0, "R1"), Is.EqualTo("Almost ready"));
        Assert.That(NightState.WhyNot(ghost, jam, 0, "R3"), Is.EqualTo("Not in the last round"));
        Assert.That(NightState.WhyNot(ghost, jam, 0, "R2"), Is.Null);
        ghost.targets.Clear();
        Assert.That(NightState.WhyNot(ghost, whisper, 0, "R1"), Is.EqualTo("Nobody is alive"));
    }

    private static JObject Shop(string phase, string shop, int coins) => JObject.Parse(@"{""bagVersion"":1,""haunt"":{""phase"":""" + phase + @""",""shop"":{""open"":" + (phase == "R2" ? "false" : "true") + @",""catalog"":[
        {""id"":""brick"",""name"":""The Brick"",""cost"":10},{""id"":""bag:D31"",""name"":""Kara"",""cost"":15}]}},""you"":{""coins"":" + coins + @",""bag"":{""slots"":3,""panic"":true,""shop"":" + shop + "}}}");

    [Test]
    public void AHackedShopSellsTheBagsThingsCheaperInARound()
    {
        BreatherShopView hacked = BreatherShopLogic.ParseShopState(Shop("R2", @"{""open"":true,""midRound"":true,""hack"":{""active"":true,""percent"":12,""max"":30}}", 14));
        Assert.That(hacked.bag.panic, Is.True);
        Assert.That(BreatherShopLogic.PriceOf(hacked, hacked.catalog[1]), Is.EqualTo(14), "15 less 12 %, rounded up");
        Assert.That(BreatherShopLogic.CanBuy(hacked, "bag:D31", out _), Is.True);
        Assert.That(BreatherShopLogic.CanBuy(hacked, "brick", out string why), Is.False);
        Assert.That(why, Is.EqualTo("SHOP_CLOSED"), "the four old goods wait for the breather");
        hacked.coins = 13;
        Assert.That(BreatherShopLogic.CanBuy(hacked, "bag:D31", out _), Is.False);
        BreatherShopView shut = BreatherShopLogic.ParseShopState(Shop("R2", @"{""open"":false,""midRound"":false,""hack"":null}", 99));
        Assert.That(BreatherShopLogic.CanBuy(shut, "bag:D31", out _), Is.False);
        BreatherShopView breather = BreatherShopLogic.ParseShopState(Shop("BREATHER_1", "null", 99)); // a bag host without a night
        Assert.That(BreatherShopLogic.CanBuy(breather, "bag:D31", out _) && BreatherShopLogic.CanBuy(breather, "brick", out _), Is.True);
        Assert.That(BreatherShopLogic.PriceOf(breather, breather.catalog[1]), Is.EqualTo(15));
        Assert.That(breather.merchant, Is.Null);
    }

    [Test]
    public void TheDarkIsBlamedOnlyWhenItWasTheDark()
    {
        BagState Bag(int sanity, string effects = "") => BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":{""bag"":{""sanity"":" + sanity + @",""effects"":[" + effects + "]}}}"));
        Assert.That(BagState.Darkened(Bag(60), Bag(58), 0.1f), Is.True);
        Assert.That(BagState.Darkened(Bag(60), Bag(59), 0.1f), Is.True, "children lose half");
        Assert.That(BagState.Darkened(Bag(60), Bag(50), 0.1f), Is.False, "that was something else");
        Assert.That(BagState.Darkened(Bag(60), Bag(58), 0.5f), Is.False);
        Assert.That(BagState.Darkened(Bag(60), Bag(58), null), Is.False, "nobody measured");
        Assert.That(BagState.Darkened(Bag(60), Bag(58, @"{""id"":""light"",""label"":""Candle""}"), 0.1f), Is.False);
        Assert.That(BagState.Darkened(null, Bag(58), 0.1f), Is.False);
    }

    [Test]
    public void ABrokenHackSoundsBad()
    {
        BagState Bag(string notes) => BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":{""bag"":{""notes"":[" + notes + "]}}}"));
        Assert.That(HauntSoundLogic.OfBag(Bag(""), Bag(@"{""id"":1,""text"":""The shop caught Ann hacking."",""kind"":""bad""}")), Is.EqualTo("curse"));
        Assert.That(HauntSoundLogic.OfBag(Bag(""), Bag(@"{""id"":1,""text"":""Something is wrong."",""kind"":""bad""}")), Is.EqualTo("page"));
    }

    [Test]
    public void ThePagesLeaveTheirNeighboursAlone()
    {
        HudBand sos = BagController.SosBand, begin = new HudBand(0.05f, 0.09f, 0.95f, 0.156f), party = new HudBand(0.03f, 0.61f, 0.97f, 0.79f), start = new HudBand(0.05f, 0.605f, 0.95f, 0.66f),
            stop = new HudBand(0.62f, 0.015f, 0.97f, 0.09f);
        Assert.That(NightController.GhostBand.Intersects(sos), Is.False, "CALL FOR HELP stays in reach");
        Assert.That(NightController.LobbyBand.Intersects(begin) || NightController.LobbyBand.Intersects(party) || NightController.LobbyBand.Intersects(NightController.AgainBand), Is.False);
        Assert.That(NightController.PrepBand.Intersects(start), Is.False);
        foreach (HudBand mine in new[] { NightController.LobbyBand, NightController.PrepBand, NightController.GhostBand, NightController.ReportBand, NightController.AgainBand, BagController.HackBand })
            Assert.That(mine.Intersects(stop), Is.False, "ALL-STOP");
        Assert.That(BagController.HackBand.Intersects(BagController.TagBand) || BagController.HackBand.Intersects(BagController.HandleBand), Is.False);
    }

    [TestCase("nightReady")]
    [TestCase("nightNext")]
    [TestCase("ghostAct")]
    public void ThePartyPagesWorkWithThePhoneOnTheTable(string type)
    {
        Assert.That(MinotaurClient.TrackingAllows(type, HauntTracking.Lost), Is.True);
        Assert.That(MinotaurClient.TrackingAllows("bagHack", HauntTracking.Lost), Is.False);
    }
}
