#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H8-02 Pharaoh phone presenter. Frames come from <see cref="PharaohHostFrames"/> (real engine snapshots). A test that needs a
    /// state no recorded run reaches changes one field of a real frame and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class PharaohArTests
    {
        [Test]
        public void ThePlayerNeedIsShownBeforeStart()
        {
            var duo = View(PharaohHostFrames.LobbyDuo);
            Assert.IsTrue(duo.IsPharaoh);
            StringAssert.Contains("Needs 3 players", PharaohArLogic.Status(duo));
            StringAssert.DoesNotContain("Needs 3 players", PharaohArLogic.Status(View(PharaohHostFrames.Prep)));
            StringAssert.Contains("Kill the mummies", PharaohArLogic.Status(View(PharaohHostFrames.R1)));
            StringAssert.Contains("light a torch", PharaohArLogic.Status(View(PharaohHostFrames.Breather)));
        }

        [Test]
        public void ATorchLightsAtTheBrazierAndFinishesOnTheHostClock()
        {
            var before = View(PharaohHostFrames.AtBrazier);
            var held = View(PharaohHostFrames.LightHeld);
            var command = PharaohArLogic.Hold(before, false);
            AssertWire(command, "{'type':'beginLight','itemId':'torch-1'}");
            Assert.IsNull(PharaohArLogic.Hold(before, true).ToWire());
            var press = new PharaohHoldPress();
            press.Begin(command, before, 10f);
            AssertWire(press.Step(held, false, 10.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
            Assert.IsNull(press.Step(held, false, 10.3f).ToWire());
            var done = View(PharaohHostFrames.LightDone);
            Assert.AreEqual(PharaohAction.HoldAck, press.Step(done, false, 10.7f).action);
            AssertWire(press.Step(done, false, 10.8f), "{'type':'finishLight','channelId':'" + held.holdId + "'}");
            var cues = new List<string>();
            PharaohArLogic.Cues(done, View(PharaohHostFrames.TorchLit), cues);
            CollectionAssert.Contains(cues, "A torch is lit");
        }

        [Test]
        public void TheBurnWaitsForThreeAndFinishesWhenTheOverlapIsDone()
        {
            var staggered = View(PharaohHostFrames.Staggered);
            StringAssert.Contains("STAGGERED", PharaohArLogic.Status(staggered));
            var command = PharaohArLogic.Hold(staggered, false);
            AssertWire(command, "{'type':'beginBurn'}");
            var held = View(PharaohHostFrames.BurnHeld);
            Assert.AreEqual(1, held.burners);
            Assert.IsNull(PharaohArLogic.Finish(held).ToWire());
            var press = new PharaohHoldPress();
            press.Begin(command, staggered, 0f);
            press.Step(held, false, 0.1f);
            var ready = View(PharaohHostFrames.BurnReady);
            Assert.IsTrue(ready.overlapActive);
            Assert.AreEqual(PharaohAction.HoldAck, press.Step(ready, false, 0.7f).action);
            AssertWire(press.Step(ready, false, 0.8f), "{'type':'finishBurn','channelId':'" + ready.holdId + "'}");
            // Not staggered or no flame: explained, never offered.
            var up = View(PharaohHostFrames.Unshrouded);
            Assert.IsNull(PharaohArLogic.Hold(up, false).ToWire());
            Assert.AreEqual("Burn: stagger him first", PharaohArLogic.HoldLabel(up, false, out bool enabled));
            Assert.IsFalse(enabled);
            var dark = View(Edit(PharaohHostFrames.Staggered, f => f["you"]["torches"][0]["lit"] = false));
            Assert.AreEqual("Burn needs a lit torch", PharaohArLogic.HoldLabel(dark, false, out _));
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(PharaohHostFrames.Staggered);
            var held = View(PharaohHostFrames.BurnHeld);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(PharaohHostFrames.BurnHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(PharaohHostFrames.BurnHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<PharaohHoldPress, PharaohCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new PharaohHoldPress();
                press.Begin(PharaohArLogic.Hold(before, false), before, 0f);
                press.Step(held, false, 0.1f);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
            // A real ALL-STOP frame is a new stop generation: the old hold is dropped silently.
            var latched = new PharaohHoldPress();
            latched.Begin(PharaohArLogic.Hold(before, false), before, 0f);
            latched.Step(held, false, 0.1f);
            Assert.IsNull(latched.Step(View(PharaohHostFrames.Stopped), false, 1f).ToWire());
            Assert.IsFalse(latched.Active);
            Assert.AreEqual("ALL-STOP", PharaohArLogic.Status(View(PharaohHostFrames.Stopped)));
        }

        [Test]
        public void StrikeSidestepReviveAndTorchHandlingFollowTheHostView()
        {
            var up = View(PharaohHostFrames.Unshrouded);
            AssertWire(PharaohArLogic.Strike(up, false, true), "{'type':'strike','targetId':'pharaoh'}");
            Assert.IsNull(PharaohArLogic.Strike(up, false, false).ToWire());
            var tell = View(PharaohHostFrames.MummyTell);
            AssertWire(PharaohArLogic.Strike(tell, false, false), "{'type':'strike','targetId':'mummy-099'}");
            Assert.AreEqual(900, tell.incomingMs);
            Assert.IsNull(PharaohArLogic.Dodge(tell, false).ToWire());
            var due = View(Edit(PharaohHostFrames.MummyTell, f => f["haunt"]["tells"][0]["hitInMs"] = 400));
            AssertWire(PharaohArLogic.Dodge(due, false), "{'type':'sidestep'}");
            var down = View(Edit(PharaohHostFrames.R1, f => f["players"][1]["downed"] = true));
            AssertWire(PharaohArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
            var prep = View(Edit(PharaohHostFrames.Prep, f => f["you"]["nearbyItems"] = new JArray("torch-2")));
            AssertWire(PharaohArLogic.Pickup(prep, false), "{'type':'pickupItem','itemId':'torch-2'}");
            AssertWire(PharaohArLogic.Drop(View(PharaohHostFrames.AtBrazier), false), "{'type':'dropItem','itemId':'torch-1'}");
            var full = View(Edit(PharaohHostFrames.Prep, f =>
            {
                f["you"]["nearbyItems"] = new JArray("torch-3");
                f["you"]["inventory"] = new JArray("torch-1", "torch-2");
            }));
            Assert.IsNull(PharaohArLogic.Pickup(full, false).ToWire());
        }

        [Test]
        public void ErrorCodesAreExplainedAndNoVerbClaimsMotionOrTime()
        {
            foreach (string code in new[] { "NOT_AT_BRAZIER", "ITEM_UNAVAILABLE", "NOT_AT_PHARAOH", "PHARAOH_NOT_STAGGERED",
                "PHARAOH_STAGGERED", "PHARAOH_SHROUDED", "NOT_IN_PLAY", "NO_LIT_TORCH", "BURN_FULL", "PARTNERS_NOT_READY",
                "HOLD_TOO_SHORT", "HOLD_INTERRUPTED", "ROSTER_UNSETTLED", "UNKNOWN_TARGET", "TARGET_DEAD", "OUT_OF_RANGE",
                "COOLDOWN", "NO_CHARGE", "SIDESTEP_TOO_EARLY", "NOT_ENOUGH_PLAYERS", "NOT_DOWNED", "NOT_CONNECTED", "WRONG_NODE",
                "ALREADY_REVIVING", "ALREADY_CHANNELLING", "PLAYER_DOWNED" })
                Assert.IsNotNull(PharaohArLogic.ErrorText(code), code);
            foreach (PharaohAction action in Enum.GetValues(typeof(PharaohAction)))
            {
                var wire = new PharaohCommand(action, "a").ToWire();
                if (action == PharaohAction.None) { Assert.IsNull(wire); continue; }
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "itemId", "channelId" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(PharaohArLogic.Parse(JObject.Parse(PharaohHostFrames.BurnHeld), "p2", true).IsPharaoh);
            Assert.IsFalse(PharaohArLogic.Parse(JObject.Parse(PharaohHostFrames.BurnHeld), "p1", false).IsPharaoh);
            Assert.IsFalse(PharaohArLogic.Parse(null).IsPharaoh);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(PharaohHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsPharaohHaunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var touch = new[]
            {
                HauntArHudBands.PharaohHoldBand, HauntArHudBands.PharaohBossBand, HauntArHudBands.PharaohRescueBand,
                HauntArHudBands.PharaohStrikeBand, HauntArHudBands.PharaohDodgeBand, HauntArHudBands.PharaohPickupBand,
                HauntArHudBands.PharaohDropBand,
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
            var view = View(Edit(PharaohHostFrames.R1, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(PharaohArLogic.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static PharaohArView View(string json) => View(JObject.Parse(json));
        private static PharaohArView View(JObject frame) => PharaohArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(PharaohCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
