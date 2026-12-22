#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H4-02 Hanged phone presenter. Frames come from <see cref="HangedHostFrames"/> (real engine snapshots; party: p1 possessed,
    /// p2 holds the light, p3 cuts). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class HangedArTests
    {
        [Test]
        public void TheSoloRuleIsShownBeforeStart()
        {
            var solo = View(HangedHostFrames.LobbySolo);
            Assert.IsTrue(solo.IsHanged);
            StringAssert.Contains("Solo: hard", HangedArLogic.Status(solo));
            StringAssert.DoesNotContain("Solo", HangedArLogic.Status(View(HangedHostFrames.LobbyParty)));
        }

        [Test]
        public void PossessionCureAndWhispersBelongToTheRightSeat()
        {
            var possessed = View(HangedHostFrames.Possessed);
            Assert.IsTrue(possessed.Possessed);
            StringAssert.Contains("YOU ARE POSSESSED", HangedArLogic.Status(possessed));
            StringAssert.Contains("Whisper: Bel is calling from tribute door", HangedArLogic.Status(possessed));
            var other = View(HangedHostFrames.CureOffered);
            Assert.IsEmpty(other.whispers);
            StringAssert.Contains("Ash is possessed", HangedArLogic.Status(other));
            AssertWire(HangedArLogic.Cure(other, false), "{'type':'cure','targetId':'p1'}");
            var third = View(Edit(HangedHostFrames.CutReady, f => f["you"]["id"] = "p3"));
            Assert.IsNull(HangedArLogic.Cure(third, false).ToWire(), "the cutter may not cure with three seats");
            var duo = View(Edit(HangedHostFrames.CutReady, f => ((JArray)f["players"]).RemoveAt(1)));
            AssertWire(HangedArLogic.Cure(duo, false), "{'type':'cure','targetId':'p1','attemptId':'noose-a1'}");
        }

        [Test]
        public void LightTapAndCutFollowTheRope()
        {
            var high = View(HangedHostFrames.RopeHigh);
            Assert.IsNull(HangedArLogic.Light(high, false).ToWire());
            StringAssert.Contains("The rope drops in", HangedArLogic.Status(high));
            var lowered = View(HangedHostFrames.Lowered);
            AssertWire(HangedArLogic.Light(lowered, false), "{'type':'beginLight','attemptId':'noose-a1'}");
            AssertWire(HangedArLogic.Tap(lowered, false), "{'type':'tapNoose','attemptId':'noose-a1'}");
            AssertWire(HangedArLogic.Cut(View(HangedHostFrames.Armed), false), "{'type':'beginCut','attemptId':'noose-a1'}");
            var possessed = View(Edit(HangedHostFrames.Armed, f => f["haunt"]["ritual"]["possessedId"] = "p3"));
            Assert.IsNull(HangedArLogic.Cut(possessed, false).ToWire());
            Assert.IsNull(HangedArLogic.Tap(possessed, false).ToWire());
        }

        [Test]
        public void APartyCutKeepsAskingToFinishAndNeverOutlivesTheFinger()
        {
            var armed = View(HangedHostFrames.Armed);
            var held = View(HangedHostFrames.CutHeld);
            var ready = View(HangedHostFrames.CutReady);
            var press = new HangedHoldPress();
            press.Begin(HangedArLogic.Cut(armed, false), armed, 0f);
            AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
            press.Step(ready, false, 0.7f);
            AssertWire(press.Step(ready, false, 0.8f),
                "{'type':'finishCut','channelId':'" + held.holdId + "','attemptId':'noose-a1'}");
            press.Release();
            AssertWire(press.Step(ready, false, 0.9f), "{'type':'cancel','channelId':'" + held.holdId + "'}");
            var cured = View(Edit(HangedHostFrames.CutReady, f => f["haunt"]["ritual"]["cureTappedAgoMs"] = 200));
            Assert.AreEqual(HangedAction.FinishCut, HangedArLogic.ReleaseFinish(cured, false).action);
        }

        [Test]
        public void TheSoloCutFingerRidesOnTheLightHeartbeat()
        {
            var lit = View(HangedHostFrames.SoloLight);
            AssertWire(HangedArLogic.Tap(lit, false), "{'type':'tapNoose','attemptId':'noose-a1'}");
            var armed = View(HangedHostFrames.SoloArmed);
            AssertWire(HangedArLogic.Cut(armed, false), "{'type':'beginCut','attemptId':'noose-a1'}");
            var press = new HangedHoldPress();
            var start = View(Edit(HangedHostFrames.SoloLight, f => f["you"]["hold"] = null));
            start.lightBy = null;
            press.Begin(HangedArLogic.Light(start, false), start, 0f);
            AssertWire(press.Step(lit, false, 0.1f), "{'type':'holdAck','channelId':'" + lit.holdId + "','cutting':false}");
            press.Cutting = true;
            var cutting = View(HangedHostFrames.SoloCutting);
            AssertWire(press.Step(cutting, false, 0.7f), "{'type':'holdAck','channelId':'" + lit.holdId + "','cutting':true}");
            AssertWire(HangedArLogic.CutLift(cutting), "{'type':'holdAck','channelId':'" + lit.holdId + "','cutting':false}");
            var ready = View(HangedHostFrames.SoloReady);
            var finish = "{'type':'finishCut','channelId':'" + lit.holdId + "','attemptId':'noose-a1'}";
            AssertWire(HangedArLogic.CutLift(ready), finish);
            press.Step(ready, false, 1.3f);
            AssertWire(press.Step(ready, false, 1.4f), finish);
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(HangedHostFrames.Lowered);
            var held = View(HangedHostFrames.LightHeld);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(HangedHostFrames.LightHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(HangedHostFrames.LightHeld, f => f["stop"]["stopped"] = true));
            var newStop = View(Edit(HangedHostFrames.LightHeld, f => f["stopGeneration"] = 1));
            foreach (var end in new Func<HangedHoldPress, HangedCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new HangedHoldPress();
                press.Begin(HangedArLogic.Light(before, false), before, 0f);
                press.Step(held, false, 0.1f);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
            var latched = new HangedHoldPress();
            latched.Begin(HangedArLogic.Light(before, false), before, 0f);
            latched.Step(held, false, 0.1f);
            Assert.IsNull(latched.Step(newStop, false, 1f).ToWire());
            Assert.IsFalse(latched.Active);
            var cues = new List<string>();
            HangedArLogic.Cues(held, before, cues);
            CollectionAssert.Contains(cues, "Your light went out · hold still");
        }

        [Test]
        public void TheLashWarnsLongerThanAShadowAndStrikesFollowTheHostList()
        {
            var lash = View(HangedHostFrames.Lash);
            Assert.AreEqual(1500, lash.incomingMs);
            Assert.IsTrue(lash.incomingLash);
            StringAssert.Contains("NOOSE LASH · Incoming", HangedArLogic.Status(lash));
            var shadow = View(HangedHostFrames.ShadowTell);
            Assert.AreEqual(1000, shadow.incomingMs);
            Assert.IsFalse(shadow.incomingLash);
            AssertWire(HangedArLogic.Strike(shadow, false), "{'type':'strike','targetId':'shadow-90'}");
            AssertWire(HangedArLogic.Strike(lash, false), "{'type':'strike','targetId':'hanged'}");
            var due = View(Edit(HangedHostFrames.Lash, f => f["haunt"]["attacks"][0]["hitInMs"] = 400));
            AssertWire(HangedArLogic.Dodge(due, false), "{'type':'sidestep'}");
            var down = View(Edit(HangedHostFrames.R1, f => f["players"][1]["downed"] = true));
            AssertWire(HangedArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void ErrorCodesAreExplainedAndNoVerbClaimsStillness()
        {
            foreach (string code in new[] { "STALE_ATTEMPT", "NOOSE_OUT_OF_REACH", "RITUAL_BLOCKED", "LIGHT_COOLDOWN", "POSSESSED",
                "NOT_POSSESSED", "NOT_REQUIRED", "DOOR_BLOCKED", "HANGED_SUPPRESSED", "ALREADY_COMPLETED", "ITEM_UNAVAILABLE",
                "NOT_FOUND", "OUT_OF_RANGE", "COOLDOWN", "NO_CHARGE", "TOO_EARLY", "WRONG_NODE", "ALREADY_CHANNELLING",
                "ROSTER_UNSETTLED", "NOT_DOWNED", "ALREADY_REVIVING" })
                Assert.IsNotNull(HangedArLogic.ErrorText(code), code);
            foreach (HangedAction action in Enum.GetValues(typeof(HangedAction)))
            {
                var wire = new HangedCommand(action, "a", "b", true).ToWire();
                if (action == HangedAction.None) { Assert.IsNull(wire); continue; }
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "channelId", "attemptId", "cutting" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(HangedArLogic.Parse(JObject.Parse(HangedHostFrames.Possessed), "p2", true).IsHanged);
            Assert.IsFalse(HangedArLogic.Parse(JObject.Parse(HangedHostFrames.Possessed), "p1", false).IsHanged);
            Assert.IsFalse(HangedArLogic.Parse(null).IsHanged);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(HangedHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsHangedHaunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var touch = new[]
            {
                HauntArHudBands.HangedLightBand, HauntArHudBands.HangedCutBand, HauntArHudBands.HangedRescueBand,
                HauntArHudBands.HangedStrikeBand, HauntArHudBands.HangedDodgeBand, HauntArHudBands.HangedTapBand,
                HauntArHudBands.HangedCureBand,
            };
            for (int i = 0; i < touch.Length; i++)
            {
                for (int j = i + 1; j < touch.Length; j++) Assert.IsFalse(touch[i].Intersects(touch[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(touch[i].Intersects(other), i + " vs " + other.yMin);
            }
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(HangedHostFrames.R1, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(HangedArLogic.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static HangedArView View(string json) => View(JObject.Parse(json));
        private static HangedArView View(JObject frame) => HangedArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(HangedCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
