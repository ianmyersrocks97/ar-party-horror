#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H1-03 Spitter phone presenter; three seats and solo. Frames come from <see cref="SpitterHostFrames"/> (real engine
    /// snapshots). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class SpitterArTests
    {
        [Test]
        public void BaitAndBellSendTheContractWires()
        {
            var party = View(SpitterHostFrames.R2);
            AssertWire(SpitterArLogic.Bait(party, false), "{'type':'takeBait'}");
            AssertWire(SpitterArLogic.Bell(party, false), "{'type':'ringBell','nodeId':'hall'}");
            string next = SpitterArLogic.NextRoom(party, null);
            Assert.AreNotEqual("hall", next);
            AssertWire(SpitterArLogic.Bell(party, false, next), "{'type':'ringBell','nodeId':'" + next + "'}");
            AssertWire(SpitterArLogic.Bell(party, false, "mouth"), "{'type':'ringBell','nodeId':'hall'}");
            Assert.AreEqual("local:room", SpitterArLogic.ChooseRoom(party, false).Type);

            var solo = View(SpitterHostFrames.SoloR2);
            AssertWire(SpitterArLogic.Bell(solo, false), "{'type':'dropBell','nodeId':'hall'}");
            Assert.IsTrue(SpitterArLogic.Bell(View(SpitterHostFrames.SoloArmed), false).IsNone);

            Assert.IsTrue(SpitterArLogic.Bait(View(SpitterHostFrames.Baited), false).IsNone, "a spit is pending");
            var acid = View(SpitterHostFrames.Puddle);
            Assert.IsTrue(SpitterArLogic.Bait(acid, false).IsNone);
            Assert.IsTrue(SpitterArLogic.Bell(acid, false).IsNone);
            var rang = View(SpitterHostFrames.Rang);
            Assert.IsTrue(SpitterArLogic.Bell(rang, false).IsNone);
            StringAssert.Contains("Your bell in 8s", SpitterArLogic.Status(rang));
            Assert.IsTrue(SpitterArLogic.Bell(party, true).IsNone, "tracking or pause gate");
        }

        [Test]
        public void CutWarningsUseTheOwnFlagOrThePublicOneForAMark()
        {
            var own = View(Edit(SpitterHostFrames.R3, f => f["you"]["wouldCut"] = true));
            StringAssert.Contains("WOULD CUT", SpitterArLogic.BaitLabel(own));
            StringAssert.Contains("THIS WOULD CUT THE HOUSE", SpitterArLogic.Status(own));
            StringAssert.Contains("cut the house", SpitterArLogic.ErrorText("WOULD_CUT"));

            var safeMark = View(Edit(SpitterHostFrames.Marked, f => f["you"]["wouldCut"] = true));
            StringAssert.DoesNotContain("WOULD CUT", SpitterArLogic.BaitLabel(safeMark));
            StringAssert.Contains("YOU ARE MARKED · the spit follows you", SpitterArLogic.Status(safeMark));
            var cut = Edit(SpitterHostFrames.Marked, f => f["haunt"]["cutWarning"] = true);
            StringAssert.StartsWith("!!! THE NEXT PUDDLE CUTS THE HOUSE", Status(cut));
            StringAssert.Contains("move: your room", Status(cut));
            CollectionAssert.Contains(Labels(cut), "CUTS THE HOUSE");
        }

        [Test]
        public void SidestepStrikeAndRevive()
        {
            AssertWire(RiteAr.Dodge(View(SpitterHostFrames.SpitClose), false), "{'type':'sidestep'}");
            Assert.IsTrue(RiteAr.Dodge(View(SpitterHostFrames.SpitTell), false).IsNone);
            var zombie = View(Edit(SpitterHostFrames.R2, f => f["you"]["strikeTargets"] = new JArray("z1")));
            AssertWire(SpitterArLogic.Strike(zombie, false), "{'type':'strike','targetId':'z1'}");
            var down = View(Edit(SpitterHostFrames.R2, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(RiteAr.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
            Assert.IsTrue(SpitterArLogic.Bait(View(Edit(SpitterHostFrames.R2, f => f["stop"]["stopped"] = true)), false).IsNone);
            Assert.IsTrue(SpitterArLogic.Bait(View(Edit(SpitterHostFrames.R2,
                f => f["you"]["trackingState"] = "lost")), false).IsNone);
        }

        [Test]
        public void MarkersFollowThePhaseAndStatusFits()
        {
            foreach (var json in new[] { Frame(SpitterHostFrames.Lobby), Frame(SpitterHostFrames.R1) })
                Assert.IsEmpty(Labels(json));
            CollectionAssert.Contains(Labels(Frame(SpitterHostFrames.Puddle)), "Fresh puddle");
            CollectionAssert.Contains(Labels(Frame(SpitterHostFrames.Rang)), "Bell rang");
            CollectionAssert.Contains(Labels(Frame(SpitterHostFrames.SpitTell)), "SPIT 2s");
            CollectionAssert.Contains(Labels(Frame(SpitterHostFrames.Marked)), "Marked: P1");
            StringAssert.Contains("Solo: hard", Status(SpitterHostFrames.LobbySolo));
            StringAssert.DoesNotContain("HP", Status(SpitterHostFrames.R3));
            foreach (string json in new[] { SpitterHostFrames.Puddle, SpitterHostFrames.Marked, SpitterHostFrames.Rang })
                Wave15Layout.AssertFits(Status(json));
            Wave15Layout.AssertGrid(HauntArHudBands.SpitterBaitBand, HauntArHudBands.SpitterBellBand,
                HauntArHudBands.SpitterRescueBand, HauntArHudBands.SpitterStrikeBand, HauntArHudBands.SpitterDodgeBand,
                HauntArHudBands.SpitterRoomBand);
            var routed = MinotaurClient.ParseSnapshot(Frame(SpitterHostFrames.R1), 3, 0);
            Assert.IsTrue(routed.IsSpitterHaunt && routed.IsWave13Haunt);
            Assert.IsFalse(SpitterArLogic.Parse(Frame(SpitterHostFrames.R1), "p2", true).active);
        }

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in ("ALREADY_CHANNELLING FORBIDDEN_NODE INVALID_COMMAND INVALID_PARTY ITEM_UNAVAILABLE NOT_ADJACENT NOT_CONNECTED NOT_DOWNED NOT_FOUND NOT_HOST NO_ACTIVE_REVIVE NO_CHARGE OUT_OF_RANGE PLAYER_DOWNED ROSTER_UNSETTLED SEATS_NOT_CONNECTED TOO_EARLY UNKNOWN_COMMAND UNKNOWN_NODE WRONG_NODE WRONG_PHASE BAD_COMMAND UNKNOWN_PLAYER STALE_GENERATION HOST_PAUSED STOPPED TRACKING_LOST INVALID_VOTE INTERNAL NO_ACTIVE_HOLD STALE_CHANNEL ALREADY_REVIVING BELL_ARMED BELL_MUFFLED BOSS_IMMUNE COOLDOWN HAUNT_OVER NOT_SOLO NOT_STARTED ROOM_FOULED SOLO_USES_DROP SPIT_PENDING WOULD_CUT").Split(' '))
                Assert.IsNotNull(SpitterArLogic.ErrorText(code), code);
        }

        private static List<string> Labels(JObject frame)
        {
            var markers = new List<RiteMarker>();
            SpitterArLogic.Markers(View(frame), markers);
            return markers.ConvertAll(m => m.label);
        }

        private static JObject Frame(string json) => JObject.Parse(json);
        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => SpitterArLogic.Status(View(json));
        private static string Status(JObject frame) => SpitterArLogic.Status(View(frame));
        private static SpitterArView View(string json) => View(JObject.Parse(json));
        private static SpitterArView View(JObject frame) => SpitterArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
