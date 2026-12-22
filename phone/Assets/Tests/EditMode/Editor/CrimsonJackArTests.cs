#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H0-02 Crimson Jack phone presenter. Frames come from <see cref="CrimsonJackHostFrames"/> (real engine snapshots; four seats:
    /// p3 is the Heir, p1 holds the door; the answer is tribute door, bread, stair). A test that needs a state no recorded run
    /// reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class CrimsonJackArTests
    {
        [Test]
        public void EveryScreenNamesTheHeirAndSoloSaysHard()
        {
            foreach (string json in new[] { CrimsonJackHostFrames.R1, CrimsonJackHostFrames.OtherClue, CrimsonJackHostFrames.AtDoor })
                StringAssert.Contains("Heir: P3", Status(json));
            foreach (string json in new[] { CrimsonJackHostFrames.HeirAtHall, CrimsonJackHostFrames.Laid })
                StringAssert.Contains("Heir: YOU", Status(json));
            StringAssert.Contains("Heir: not chosen yet", Status(CrimsonJackHostFrames.Lobby));
            StringAssert.Contains("role passes in 10s", Status(CrimsonJackHostFrames.HeirPassing));
            StringAssert.DoesNotContain("role passes", Status(CrimsonJackHostFrames.OtherClue));
            foreach (var edit in new Action<JObject>[]
            {
                f => f["haunt"]["phase"] = "STOPPED", f => f["haunt"]["hostPaused"] = true, f => f["haunt"]["phase"] = "FAILED",
                f => f["you"]["downed"] = true, f => f["haunt"]["phase"] = "BREATHER_1",
            })
                StringAssert.Contains("Heir: P3", Status(Edit(CrimsonJackHostFrames.OtherClue, edit)));
            StringAssert.Contains("Solo: hard", Status(CrimsonJackHostFrames.LobbySolo));
            StringAssert.Contains("Solo: hard", Status(CrimsonJackHostFrames.SoloStoneLit));
            StringAssert.DoesNotContain("Solo", Status(CrimsonJackHostFrames.Lobby));
            foreach (string json in new[] { CrimsonJackHostFrames.HeirPassing, CrimsonJackHostFrames.RiteDone })
            {
                StringAssert.DoesNotContain("HP", Status(json));
                Wave15Layout.AssertFits(Status(json));
            }
        }

        [Test]
        public void CluesAreOwnPlainWordsAndNeverOnMarkers()
        {
            StringAssert.Contains("Not the grave at mouth", Status(CrimsonJackHostFrames.HeirAtHall));
            StringAssert.DoesNotContain("Not the grave at corner b", Status(CrimsonJackHostFrames.HeirAtHall));
            StringAssert.Contains("Not the grave at corner b", Status(CrimsonJackHostFrames.OtherClue));
            StringAssert.DoesNotContain("Not the grave at mouth", Status(CrimsonJackHostFrames.OtherClue));
            StringAssert.Contains("none read yet", Status(CrimsonJackHostFrames.SoloStoneLit));
            Assert.IsFalse(CrimsonJackArLogic.Parse(JObject.Parse(CrimsonJackHostFrames.OtherClue), "p3", true).active);
            foreach (string label in Labels(JObject.Parse(CrimsonJackHostFrames.HeirPassing)))
                StringAssert.DoesNotContain("Not ", label);
        }

        [Test]
        public void AWrongRestSaysOnlyThatItWasWrong()
        {
            var before = View(CrimsonJackHostFrames.RiteDone);
            var after = View(CrimsonJackHostFrames.WrongRest);
            var cues = new List<string>();
            CrimsonJackArLogic.Cues(before, after, cues);
            CollectionAssert.Contains(cues, "A wrong rest. He grows stronger");
            StringAssert.Contains("Wrong rests 1/3", CrimsonJackArLogic.Status(after));
            Assert.IsNull(CrimsonJackArLogic.BrokeText(before, after), "the new attempt is not a broken hold");
            foreach (string cue in cues)
                foreach (string hint in new[] { "grave", "gift", "facing", "right" })
                    StringAssert.DoesNotContain(hint, cue);
        }

        [Test]
        public void GiftsDoorAndStrikesOnTheWire()
        {
            var hall = View(CrimsonJackHostFrames.HeirAtHall);
            AssertWire(CrimsonJackArLogic.Slot(hall, false, 1), "{'type':'pickupItem','itemId':'gift-bread'}");
            Assert.AreEqual("Take the ring", CrimsonJackArLogic.SlotLabel(CrimsonJackArLogic.Slot(hall, false, 0), null));
            Assert.IsTrue(CrimsonJackArLogic.Slot(View(CrimsonJackHostFrames.OtherClue), false, 0).IsNone);
            var carrying = View(CrimsonJackHostFrames.HeirCarrying);
            AssertWire(CrimsonJackArLogic.Drop(carrying, false), "{'type':'dropItem','itemId':'gift-bread'}");
            Assert.IsTrue(CrimsonJackArLogic.Slot(carrying, false, 0).IsNone);

            AssertWire(CrimsonJackArLogic.Hold(View(CrimsonJackHostFrames.AtDoor), false), "{'type':'beginDoor'}");
            Assert.IsTrue(CrimsonJackArLogic.Finish(View(CrimsonJackHostFrames.DoorHeld)).IsNone, "a party door has no finish");
            var heirAtDoor = View(Edit(CrimsonJackHostFrames.AtDoor, f => f["haunt"]["heirId"] = "p1"));
            Assert.IsTrue(CrimsonJackArLogic.Hold(heirAtDoor, false).IsNone);
            Assert.AreEqual("The Heir cannot hold the door", CrimsonJackArLogic.HoldLabel(heirAtDoor, false, null, out bool enabled));
            Assert.IsFalse(enabled);

            var swing = View(CrimsonJackHostFrames.DoorSwing);
            AssertWire(CrimsonJackArLogic.Dodge(swing, false), "{'type':'sidestep'}");
            StringAssert.Contains("keep holding the door", CrimsonJackArLogic.Status(swing));
            Assert.IsTrue(CrimsonJackArLogic.Dodge(View(Edit(CrimsonJackHostFrames.DoorSwing,
                f => f["you"]["hold"]["kind"] = "jack-rite")), false).IsNone);
            AssertWire(RiteAr.Strike(View(CrimsonJackHostFrames.HeirPassing), false, "jack", true),
                "{'type':'strike','targetId':'jack'}");
            AssertWire(RiteAr.Strike(View(CrimsonJackHostFrames.R1), false, "jack", false), "{'type':'strike','targetId':'husk-1'}");
            var downed = View(CrimsonJackHostFrames.Downed);
            Assert.AreEqual("revive", RiteAr.Rescue(downed, false).Type);
        }

        [Test]
        public void TheRiteIsOfferedOnlyWhenEverythingIsReady()
        {
            string Reason(CrimsonJackArView view, string facing)
            {
                Assert.IsTrue(CrimsonJackArLogic.Hold(view, false, facing).IsNone);
                return CrimsonJackArLogic.HoldLabel(view, false, facing, out _);
            }
            Assert.AreEqual("He has not risen yet", Reason(View(CrimsonJackHostFrames.HeirAtGraveNotRisen), "stair"));
            Assert.AreEqual("Rite: knock him down first", Reason(View(CrimsonJackHostFrames.HeirAtGraveJackUp), "stair"));
            Assert.AreEqual("Rite: someone must hold the door", Reason(View(CrimsonJackHostFrames.HeirNoDoor), "stair"));
            Assert.AreEqual("Carry a gift to the grave", Reason(View(Edit(CrimsonJackHostFrames.RiteReady,
                f => f["you"]["inventory"] = new JArray())), "stair"));
            Assert.AreEqual("Rite: tap a facing first", Reason(View(CrimsonJackHostFrames.RiteReady), null));
            Assert.AreEqual("Rite: bar the door (5s or more left)", Reason(View(Edit(CrimsonJackHostFrames.SoloRiteReady,
                f => f["haunt"]["door"]["barRemainingMs"] = 4999)), "stair"));

            var ready = View(CrimsonJackHostFrames.RiteReady);
            var face = CrimsonJackArLogic.Slot(ready, false, 3);
            Assert.IsTrue(face.IsLocal, "a facing never leaves the phone by itself");
            Assert.AreEqual("> Facing stair <", CrimsonJackArLogic.SlotLabel(face, "stair"));
            AssertWire(CrimsonJackArLogic.Hold(ready, false, "stair"),
                "{'type':'beginRite','facing':'stair','attemptId':'rite-a1'}");
            AssertWire(CrimsonJackArLogic.Hold(View(CrimsonJackHostFrames.SoloRiteReady), false, "door"),
                "{'type':'beginRite','facing':'door','attemptId':'rite-a1'}");

            Assert.IsTrue(CrimsonJackArLogic.Finish(View(CrimsonJackHostFrames.RiteHeld)).IsNone);
            var done = View(CrimsonJackHostFrames.RiteDone);
            AssertWire(CrimsonJackArLogic.Finish(done),
                "{'type':'finishRite','channelId':'" + done.holdId + "','attemptId':'rite-a1'}");
            StringAssert.Contains("FINISH NOW", CrimsonJackArLogic.Status(done));
            var downAgain = View(Edit(CrimsonJackHostFrames.RiteDone, f => f["jack"]["down"] = true));
            Assert.IsTrue(CrimsonJackArLogic.Finish(downAgain).IsNone);
            StringAssert.Contains("FINISH NOW", CrimsonJackArLogic.Status(downAgain));
        }

        [Test]
        public void SoloReadsStonesAndBarsTheDoor()
        {
            AssertWire(CrimsonJackArLogic.ReadStone(View(CrimsonJackHostFrames.SoloStoneLit), false), "{'type':'readStone'}");
            Assert.IsTrue(CrimsonJackArLogic.ReadStone(View(CrimsonJackHostFrames.SoloStoneDark), false).IsNone);
            Assert.AreEqual(3, View(CrimsonJackHostFrames.SoloStoneRead).clues.Count);
            AssertWire(CrimsonJackArLogic.Hold(View(CrimsonJackHostFrames.SoloAtDoor), false), "{'type':'beginDoor'}");
            Assert.IsTrue(CrimsonJackArLogic.Finish(View(CrimsonJackHostFrames.SoloBarring)).IsNone);
            var ready = View(CrimsonJackHostFrames.SoloBarReady);
            AssertWire(CrimsonJackArLogic.Finish(ready), "{'type':'finishDoor','channelId':'" + ready.holdId + "'}");
            Assert.IsNull(CrimsonJackArLogic.BrokeText(ready, View(CrimsonJackHostFrames.SoloBarred)), "a barred door is not broken");
            StringAssert.Contains("Door barred 30s", Status(CrimsonJackHostFrames.SoloBarred));
        }

        [Test]
        public void HoldIsAckedEveryHalfSecondAndReleaseCancels()
        {
            var before = View(CrimsonJackHostFrames.RiteReady);
            var held = View(CrimsonJackHostFrames.RiteHeld);
            var ack = "{'type':'holdAck','channelId':'" + held.holdId + "'}";
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            foreach (var end in new Func<RiteHoldPress, RiteCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1.4f); },
                p => p.Step(held, true, 1.4f),
                p => p.Step(View(Edit(CrimsonJackHostFrames.RiteHeld, f => f["you"]["trackingState"] = "lost")), false, 1.4f),
            })
            {
                var press = Press("stair");
                press.Begin(CrimsonJackArLogic.Hold(before, false, "stair"), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), ack);
                Assert.IsTrue(press.Step(held, false, 0.4f).IsNone);
                AssertWire(press.Step(held, false, 0.7f), ack);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
            }

            var finishing = Press("stair");
            finishing.Begin(CrimsonJackArLogic.Hold(before, false, "stair"), before, 0f);
            finishing.Step(held, false, 0.1f);
            finishing.Release();
            Assert.AreEqual("finishRite", finishing.Step(View(CrimsonJackHostFrames.RiteDone), false, 1f).Type);

            var lapsed = View(Edit(CrimsonJackHostFrames.RiteHeld, f => f["you"]["hold"] = null));
            StringAssert.Contains("The rite broke", CrimsonJackArLogic.BrokeText(held, lapsed));
            StringAssert.Contains("lost the door", CrimsonJackArLogic.BrokeText(View(CrimsonJackHostFrames.DoorHeld),
                View(CrimsonJackHostFrames.AtDoor)));
        }

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in new[]
            {
                "ALREADY_CHANNELLING", "COOLDOWN", "FORBIDDEN_NODE", "HAUNT_OVER", "HEIR_CANNOT_HOLD", "HOLD_TOO_SHORT",
                "INVALID_COMMAND", "INVALID_PARTY", "ITEM_UNAVAILABLE", "JACK_DOWN", "NOT_ADJACENT", "NOT_CONNECTED", "NOT_DOWNED",
                "NOT_FOUND", "NOT_HEIR", "NOT_HOST", "NOT_SOLO", "NOT_STARTED", "NO_ACTIVE_REVIVE", "NO_CHARGE", "NO_GIFT",
                "OUT_OF_RANGE", "PLAYER_DOWNED", "RITUAL_BLOCKED", "ROSTER_UNSETTLED", "SEATS_NOT_CONNECTED", "STALE_ATTEMPT",
                "STONE_DARK", "TOO_EARLY", "UNKNOWN_COMMAND", "UNKNOWN_NODE", "WRONG_NODE", "WRONG_PHASE", "BAD_COMMAND",
                "UNKNOWN_PLAYER", "STALE_GENERATION", "HOST_PAUSED", "STOPPED", "TRACKING_LOST", "INVALID_VOTE", "INTERNAL",
                "NO_ACTIVE_HOLD", "STALE_CHANNEL", "HOLD_COOLDOWN",
            })
                Assert.IsNotNull(CrimsonJackArLogic.ErrorText(code), code);
        }

        [Test]
        public void MarkersRoutingAndBands()
        {
            Assert.IsEmpty(Labels(JObject.Parse(CrimsonJackHostFrames.R1)));
            var labels = Labels(JObject.Parse(CrimsonJackHostFrames.DoorHeld));
            CollectionAssert.IsSubsetOf(new[] { "Grave", "Door held", "Gifts: ring, coin, lantern" }, labels);
            Assert.IsTrue(labels.Exists(l => l.StartsWith("Jack down")));
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(CrimsonJackHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsCrimsonJackHaunt && view.IsWave13Haunt);
            var bands = new List<HudBand>
            {
                CrimsonJackArLogic.HoldBand, CrimsonJackArLogic.DodgeBand, CrimsonJackArLogic.BossBand,
                CrimsonJackArLogic.StrikeBand, CrimsonJackArLogic.RescueBand, CrimsonJackArLogic.DropBand,
            };
            bands.AddRange(CrimsonJackArLogic.SlotBands);
            Wave15Layout.AssertGrid(bands.ToArray());
        }

        private static List<string> Labels(JObject frame)
        {
            var markers = new List<RiteMarker>();
            CrimsonJackArLogic.Markers(View(frame), markers);
            return markers.ConvertAll(m => m.label);
        }

        private static RiteHoldPress Press(string facing) => new RiteHoldPress(
            (v, gated) => CrimsonJackArLogic.Hold((CrimsonJackArView)v, gated, facing),
            v => CrimsonJackArLogic.Finish((CrimsonJackArView)v));
        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => CrimsonJackArLogic.Status(View(json));
        private static string Status(JObject frame) => CrimsonJackArLogic.Status(View(frame));
        private static CrimsonJackArView View(string json) => View(JObject.Parse(json));
        private static CrimsonJackArView View(JObject frame) => CrimsonJackArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
