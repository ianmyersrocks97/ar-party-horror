#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H1-01 Darkness phone presenter. Frames come from <see cref="DarknessHostFrames"/> (real engine snapshots). A test that needs a
    /// state no recorded run reaches changes one field of a real frame and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class DarknessArTests
    {
        [Test]
        public void SoloRuleIsShownBeforeStartOnly()
        {
            var solo = View(DarknessHostFrames.LobbySolo);
            Assert.IsTrue(solo.IsDarkness);
            Assert.IsTrue(solo.soloHard);
            StringAssert.Contains("Burn all 5 anchors before the third tag", DarknessArLogic.Status(solo));
            var duo = View(DarknessHostFrames.LobbyDuo);
            Assert.IsNull(duo.soloRule);
            StringAssert.DoesNotContain("Solo", DarknessArLogic.Status(duo));
            StringAssert.Contains("Kill the shambling dead", DarknessArLogic.Status(View(DarknessHostFrames.R1)));
            StringAssert.Contains("practice anchor", DarknessArLogic.Status(View(DarknessHostFrames.Breather)));
        }

        [Test]
        public void TheBurnIsOfferedOnAFreeAnchorAndWaitsForTheFlame()
        {
            var view = View(DarknessHostFrames.AtAnchor);
            Assert.AreEqual(5, view.anchors.Count);
            Assert.IsTrue(view.darknessPresent);
            Assert.GreaterOrEqual(view.nextStepInMs, 0);
            Assert.GreaterOrEqual(view.nextCheckInMs, 0);
            StringAssert.Contains("steps in", DarknessArLogic.Status(view));
            StringAssert.Contains("Still alight: hall, hall fork, corner a", DarknessArLogic.Status(view));
            AssertWire(DarknessArLogic.Burn(view, false), "{'type':'beginBurn'}");
            Assert.IsNull(DarknessArLogic.Burn(view, true).ToWire());
            var cooling = View(Edit(DarknessHostFrames.AtAnchor, f => f["you"]["burnReadyInMs"] = 2100));
            Assert.IsNull(DarknessArLogic.Burn(cooling, false).ToWire());
            Assert.AreEqual("Flame relights in 3s", DarknessArLogic.BurnLabel(cooling, false, out bool enabled));
            Assert.IsFalse(enabled);
            Assert.IsNull(DarknessArLogic.BurnLabel(View(Edit(DarknessHostFrames.AtAnchor, f => f["you"]["nodeId"] = "spine")), false, out _));
            var mate = View(DarknessHostFrames.MateBurning);
            Assert.IsNull(DarknessArLogic.Burn(mate, false).ToWire(), "one flame in the room");
            Assert.IsNull(mate.holdId);
            Assert.IsNotNull(mate.watcherHint);
            StringAssert.Contains("Ash is burning corner a", DarknessArLogic.Status(mate));
            StringAssert.Contains("Watch: " + mate.watcherHint, DarknessArLogic.Status(mate));
        }

        [Test]
        public void ABurnAcksEveryHalfSecondAndFinishesOnTheHostClock()
        {
            var before = View(DarknessHostFrames.AtAnchor);
            var held = View(DarknessHostFrames.BurnHeld);
            var press = new DarknessHoldPress();
            press.Begin(DarknessArLogic.Burn(before, false), before, 10f);
            var ack = press.Step(held, false, 10.1f);
            AssertWire(ack, "{'type':'holdAck','channelId':'" + held.holdId + "'}");
            Assert.IsNull(press.Step(held, false, 10.3f).ToWire());
            Assert.AreEqual(DarknessAction.HoldAck, press.Step(held, false, 10.7f).action);
            var done = View(DarknessHostFrames.BurnDone);
            Assert.AreEqual(0, done.holdRemainingMs);
            AssertWire(press.Step(done, false, 10.8f), "{'type':'finishBurn','channelId':'" + held.holdId + "'}");
            var cues = new List<string>();
            DarknessArLogic.Cues(done, View(Edit(DarknessHostFrames.BurnDone, f => // Edit: the recorded finish also ends stage 2
            {
                f["haunt"]["anchors"][2]["burned"] = true;
                f["haunt"]["anchors"][2]["burn"] = null;
                f["haunt"]["burnedCount"] = 1;
            })), cues);
            CollectionAssert.Contains(cues, "Anchor at corner a burned out (1/5)");
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(DarknessHostFrames.AtAnchor);
            var held = View(DarknessHostFrames.BurnHeld);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(DarknessHostFrames.BurnHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(DarknessHostFrames.BurnHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<DarknessHoldPress, DarknessCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new DarknessHoldPress();
                press.Begin(DarknessArLogic.Burn(before, false), before, 0f);
                press.Step(held, false, 0.1f);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
            // A real ALL-STOP frame is a new stop generation: the old hold is dropped silently.
            var latched = new DarknessHoldPress();
            latched.Begin(DarknessArLogic.Burn(before, false), before, 0f);
            latched.Step(held, false, 0.1f);
            Assert.IsNull(latched.Step(View(DarknessHostFrames.Stopped), false, 1f).ToWire());
            Assert.IsFalse(latched.Active);
            Assert.AreEqual("ALL-STOP", DarknessArLogic.Status(View(DarknessHostFrames.Stopped)));
            Assert.IsTrue(MinotaurClient.TrackingAllows("allStop", HauntTracking.Lost));
        }

        [Test]
        public void SidestepStrikeAndReviveFollowTheHostView()
        {
            var tell = View(DarknessHostFrames.DarkTell);
            Assert.AreEqual(1000, tell.incomingMs);
            Assert.IsTrue(tell.incomingFromDark);
            Assert.IsNull(DarknessArLogic.Combat(tell, false, true).ToWire());
            StringAssert.Contains("THE DARK REACHES FOR YOU · Incoming", DarknessArLogic.Status(tell));
            var due = View(Edit(DarknessHostFrames.DarkTell, f => f["haunt"]["attacks"][0]["hitInMs"] = 400));
            AssertWire(DarknessArLogic.Combat(due, false, true), "{'type':'sidestep'}");

            var r1 = View(DarknessHostFrames.R1);
            var near = View(Edit(DarknessHostFrames.R1, f => f["you"]["strikeTargets"] = new JArray("shambler-001")));
            AssertWire(DarknessArLogic.Combat(near, false, false), "{'type':'strike','targetId':'shambler-001'}");
            var cooling = View(Edit(DarknessHostFrames.R1, f =>
            {
                f["you"]["strikeTargets"] = new JArray("shambler-001");
                f["you"]["strikeReadyInMs"] = 300;
            }));
            Assert.IsNull(DarknessArLogic.Combat(cooling, false, false).ToWire());

            var down = View(Edit(DarknessHostFrames.R1, f => f["players"][1]["downed"] = true));
            AssertWire(DarknessArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
            var reviving = View(Edit(DarknessHostFrames.R1, f => f["you"]["revive"] = new JObject { ["targetId"] = "p2" }));
            AssertWire(DarknessArLogic.Rescue(reviving, false), "{'type':'cancelRevive'}");
            Assert.IsNull(DarknessArLogic.Rescue(r1, false).ToWire());
        }

        [Test]
        public void ErrorCodesAreExplainedAndNoVerbClaimsMotionOrTime()
        {
            foreach (string code in new[] { "NO_WATCHER", "NOT_AT_ANCHOR", "ALREADY_BURNED", "BURN_COOLDOWN", "ANCHOR_BUSY",
                "DARKNESS_UNTOUCHABLE", "HOLD_TOO_SHORT", "HOLD_INTERRUPTED", "ROSTER_UNSETTLED", "SIDESTEP_TOO_EARLY" })
                Assert.IsNotNull(DarknessArLogic.ErrorText(code), code);
            foreach (DarknessAction action in Enum.GetValues(typeof(DarknessAction)))
            {
                var wire = new DarknessCommand(action, "a").ToWire();
                if (action == DarknessAction.None) { Assert.IsNull(wire); continue; }
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "channelId" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(DarknessArLogic.Parse(JObject.Parse(DarknessHostFrames.BurnHeld), "p2", true).IsDarkness);
            Assert.IsFalse(DarknessArLogic.Parse(JObject.Parse(DarknessHostFrames.BurnHeld), "p1", false).IsDarkness);
            Assert.IsFalse(DarknessArLogic.Parse(null).IsDarkness);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(DarknessHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsDarknessHaunt);
            Assert.IsTrue(view.IsWave13Haunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var touch = new[]
            {
                HauntArHudBands.DarknessBurnBand, HauntArHudBands.DarknessRescueBand,
                HauntArHudBands.DarknessStrikeBand, HauntArHudBands.DarknessDodgeBand,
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
            var view = View(Edit(DarknessHostFrames.R1, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(DarknessArLogic.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static DarknessArView View(string json) => View(JObject.Parse(json));
        private static DarknessArView View(JObject frame) => DarknessArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(DarknessCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
