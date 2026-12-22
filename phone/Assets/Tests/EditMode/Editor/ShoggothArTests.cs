#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H2-02 Shoggoth phone presenter. Frames come from <see cref="ShoggothHostFrames"/> (real engine snapshots; four seats: p1 is
    /// taken, p2 touches and later speaks the name). A test that needs a state no recorded run reaches changes one field and says
    /// "Edit".
    /// </summary>
    [TestFixture]
    public sealed class ShoggothArTests
    {
        [Test]
        public void TheSoloRuleIsShownBeforeStart()
        {
            StringAssert.Contains("You are alone: it cannot start.", Status(ShoggothHostFrames.LobbySolo));
            StringAssert.Contains("Impossible solo: needs at least 2 players", Status(ShoggothHostFrames.LobbyParty));
        }

        [Test]
        public void StagesAndTheChosenRules()
        {
            StringAssert.Contains("STAGE 1", Status(ShoggothHostFrames.R1));
            StringAssert.Contains("STAGE 2", Status(ShoggothHostFrames.R2));
            StringAssert.Contains("It comes through", Status(ShoggothHostFrames.Through));
            var chosen = View(ShoggothHostFrames.ChosenAtHall);
            Assert.IsTrue(chosen.Chosen);
            string status = ShoggothArLogic.Status(chosen);
            StringAssert.Contains("You can: walk, sidestep", status);
            StringAssert.Contains("You cannot: strike, hold the circle, touch or revive", status);
            AssertWire(ShoggothArLogic.Hold(chosen, false), "{'type':'beginYield','attemptId':'rite-a1'}");
            Assert.IsNull(ShoggothArLogic.Strike(chosen, false, false).ToWire());
            Assert.IsNull(ShoggothArLogic.Hold(View(ShoggothHostFrames.ChosenAway), false).ToWire());
            AssertWire(ShoggothArLogic.Hold(View(ShoggothHostFrames.Toucher), false), "{'type':'beginTouch','attemptId':'rite-a1'}");
        }

        [Test]
        public void TheCureProgressSlipCooldownAndFinish()
        {
            var cure = View(ShoggothHostFrames.CureToucher);
            var slipped = View(ShoggothHostFrames.CureSlipped);
            StringAssert.Contains($"{cure.cureCreditMs * 100 / cure.cureDurationMs}%", ShoggothArLogic.Status(cure));
            StringAssert.Contains("A slipped hold loses some progress", ShoggothArLogic.Status(cure));
            var cues = new List<string>();
            ShoggothArLogic.Cues(cure, slipped, cues);
            Assert.IsTrue(cues.Exists(c => c.StartsWith("A hold slipped")), string.Join("|", cues));

            var cooling = View(ShoggothHostFrames.Cooldown);
            Assert.IsNull(ShoggothArLogic.Hold(cooling, false).ToWire());
            StringAssert.StartsWith("Hold again in ", ShoggothArLogic.HoldLabel(cooling, false, out bool enabled));
            Assert.IsFalse(enabled);

            Assert.IsNull(ShoggothArLogic.Finish(View(ShoggothHostFrames.CureChosen)).ToWire());
            var ready = View(ShoggothHostFrames.CureReady);
            AssertWire(ShoggothArLogic.Finish(ready),
                "{'type':'finishCure','channelId':'" + ready.holdId + "','attemptId':'rite-a1'}");

            // From four seats a toucher finishes with their own touch hold, so an idle Chosen cannot stall a full cure.
            Action<JObject> full = f =>
            {
                var c = f["haunt"]["ritual"]["cure"];
                c["creditMs"] = c["durationMs"];
                c["yielding"] = c["calm"] = true;
                c["toucherIds"] = new JArray("p2", "p3");
            };
            Action<JObject> three = f => { full(f); ((JArray)f["players"]).RemoveAt(3); };
            Assert.IsNull(ShoggothArLogic.Finish(View(Edit(ShoggothHostFrames.CureToucher, three))).ToWire());
            var toucher = View(Edit(ShoggothHostFrames.CureToucher, full));
            AssertWire(ShoggothArLogic.Finish(toucher),
                "{'type':'finishCure','channelId':'" + toucher.holdId + "','attemptId':'rite-a1'}");
            toucher.yielding = false;
            Assert.IsNull(ShoggothArLogic.Finish(toucher).ToWire());
        }

        [Test]
        public void NameCircleMirrorAndTheStun()
        {
            AssertWire(ShoggothArLogic.Speak(View(ShoggothHostFrames.BanishSpeaker), false), "{'type':'speakTrueName','attemptId':'rite-a1'}");
            AssertWire(ShoggothArLogic.Hold(View(ShoggothHostFrames.BanishHall), false), "{'type':'beginCircle'}");
            var waiting = View(ShoggothHostFrames.NamedWaiting);
            Assert.IsNull(ShoggothArLogic.Hold(waiting, false).ToWire());
            Assert.AreEqual("Waiting for the circle", ShoggothArLogic.HoldLabel(waiting, false, out _));
            AssertWire(ShoggothArLogic.Hold(View(ShoggothHostFrames.NamedReady), false), "{'type':'beginMirror','attemptId':'rite-a1'}");
            Assert.IsNull(ShoggothArLogic.Finish(View(ShoggothHostFrames.Mirror)).ToWire());
            var ready = View(ShoggothHostFrames.MirrorReady);
            AssertWire(ShoggothArLogic.Finish(ready),
                "{'type':'finishMirror','channelId':'" + ready.holdId + "','attemptId':'rite-a1'}");
            StringAssert.Contains("its lunge only waits", Status(ShoggothHostFrames.Stunned));
            StringAssert.Contains("IT LUNGES AT HALL", Status(ShoggothHostFrames.Lunge));
            var cues = new List<string>();
            ShoggothArLogic.Cues(ready, View(ShoggothHostFrames.Broken), cues);
            CollectionAssert.Contains(cues, "The rite breaks · it takes hold again, stronger");
            Assert.IsNull(ShoggothArLogic.BrokeText(ready, View(ShoggothHostFrames.Broken)), "a break is its own cue");
        }

        [Test]
        public void LiesStayInTheirOwnersView()
        {
            var owner = View(ShoggothHostFrames.LieOwner);
            Assert.AreEqual(1, owner.lies.Count);
            StringAssert.Contains(owner.lies[0], ShoggothArLogic.Status(owner));
            var other = View(ShoggothHostFrames.LieOther);
            Assert.IsEmpty(other.lies);
            StringAssert.DoesNotContain(owner.lies[0], ShoggothArLogic.Status(other));
            var cues = new List<string>();
            ShoggothArLogic.Cues(View(ShoggothHostFrames.R1), owner, cues);
            CollectionAssert.Contains(cues, "It whispers…");
            foreach (string cue in cues) StringAssert.DoesNotContain(owner.lies[0], cue);
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(ShoggothHostFrames.Toucher);
            var held = View(ShoggothHostFrames.CureToucher);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(ShoggothHostFrames.CureToucher, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(ShoggothHostFrames.CureToucher, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<ShoggothHoldPress, ShoggothCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new ShoggothHoldPress();
                press.Begin(ShoggothArLogic.Hold(before, false), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                Assert.IsTrue(press.Held);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
            var gone = View(Edit(ShoggothHostFrames.CureToucher, f => f["you"]["hold"] = null));
            StringAssert.Contains("Your hold broke", ShoggothArLogic.BrokeText(held, gone));
        }

        [Test]
        public void StrikesSidestepAndRevive()
        {
            Assert.AreEqual("strike", (string)ShoggothArLogic.Strike(View(ShoggothHostFrames.R1), false, false).ToWire()["type"]);
            var lunge = View(ShoggothHostFrames.Lunge);
            Assert.Greater(lunge.incomingMs, 0);
            var due = View(Edit(ShoggothHostFrames.Lunge, f =>
            {
                foreach (var attack in (JArray)f["haunt"]["attacks"]) attack["hitInMs"] = 400;
                f["you"]["hold"] = null;
            }));
            AssertWire(ShoggothArLogic.Dodge(due, false), "{'type':'sidestep'}");
            var down = View(Edit(ShoggothHostFrames.BanishHall, f => f["players"][2]["downed"] = true));
            AssertWire(ShoggothArLogic.Rescue(down, false), "{'type':'revive','targetId':'p3'}");
        }

        [Test]
        public void ErrorCodesAreExplainedAndMotionIsNeverSent()
        {
            foreach (string code in new[] { "IMPOSSIBLE_SOLO", "INVALID_PARTY", "SEATS_NOT_CONNECTED", "POSSESSED", "RITUAL_BLOCKED",
                "STALE_ATTEMPT", "HOLD_COOLDOWN", "SANITY_BROKEN", "SHOGGOTH_SUPPRESSED", "ALREADY_COMPLETED", "ITEM_UNAVAILABLE",
                "NOT_FOUND", "OUT_OF_RANGE", "COOLDOWN", "NO_CHARGE", "TOO_EARLY", "STALE_CHANNEL", "NO_ACTIVE_HOLD",
                "ROSTER_UNSETTLED", "ALREADY_CHANNELLING", "ALREADY_REVIVING", "NO_ACTIVE_REVIVE", "NOT_DOWNED", "NOT_CONNECTED",
                "WRONG_NODE", "NOT_ADJACENT", "PLAYER_DOWNED", "WRONG_PHASE" })
                Assert.IsNotNull(ShoggothArLogic.ErrorText(code), code);
            foreach (ShoggothAction action in Enum.GetValues(typeof(ShoggothAction)))
            {
                var wire = new ShoggothCommand(action, "a", "rite-a1").ToWire();
                if (action == ShoggothAction.None) { Assert.IsNull(wire); continue; }
                Assert.AreNotEqual("reportMotion", (string)wire["type"]);
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "channelId", "attemptId" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(ShoggothArLogic.Parse(JObject.Parse(ShoggothHostFrames.LieOwner), "p2", true).IsShoggoth);
            Assert.IsFalse(ShoggothArLogic.Parse(JObject.Parse(ShoggothHostFrames.LieOwner), "p1", false).IsShoggoth);
            Assert.IsFalse(ShoggothArLogic.Parse(null).IsShoggoth);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(ShoggothHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsShoggothHaunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var grid = new[]
            {
                HauntArHudBands.ShoggothHoldBand, HauntArHudBands.ShoggothBossBand, HauntArHudBands.ShoggothRescueBand,
                HauntArHudBands.ShoggothStrikeBand, HauntArHudBands.ShoggothDodgeBand, HauntArHudBands.ShoggothSpeakBand,
            };
            for (int i = 0; i < grid.Length; i++)
            {
                for (int j = i + 1; j < grid.Length; j++) Assert.IsFalse(grid[i].Intersects(grid[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(grid[i].Intersects(other), i + " vs " + other.yMin);
            }
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(ShoggothHostFrames.BanishHall, f =>
            {
                f["players"][2]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p3','remainingMs':900}]");
            }));
            AssertWire(ShoggothArLogic.Rescue(view, false), "{'type':'revive','targetId':'p3'}");
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => ShoggothArLogic.Status(View(json));
        private static ShoggothArView View(string json) => View(JObject.Parse(json));
        private static ShoggothArView View(JObject frame) => ShoggothArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(ShoggothCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
