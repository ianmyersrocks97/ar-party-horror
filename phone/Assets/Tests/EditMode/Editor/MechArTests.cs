#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H10-03 Mech phone presenter. Frames come from <see cref="MechHostFrames"/> (real engine snapshots; seat p3 is the traitor).
    /// A test that needs a state no recorded run reaches changes one field of a real frame and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class MechArTests
    {
        [Test]
        public void ThePartySizeIsShownBeforeStart()
        {
            var solo = View(MechHostFrames.LobbySolo);
            Assert.IsTrue(solo.IsMech);
            StringAssert.Contains("cannot be played alone", MechArLogic.Status(solo));
            StringAssert.Contains("One of you is a traitor", MechArLogic.Status(View(MechHostFrames.PrepCrew)));
        }

        [Test]
        public void TheRoleNeverReachesTheBannerButtonsOrCues()
        {
            var traitor = View(MechHostFrames.PrepTraitor);
            var crew = View(MechHostFrames.PrepCrew);
            Assert.IsTrue(traitor.isTraitor);
            Assert.IsFalse(crew.isTraitor);
            Assert.AreEqual(MechArLogic.Status(crew), MechArLogic.Status(traitor));
            StringAssert.Contains("TRAITOR", MechArLogic.RoleText(traitor));
            StringAssert.Contains("CREW", MechArLogic.RoleText(crew));
            // The same live frame with and without the private field: identical public output.
            var with = View(MechHostFrames.CoreHeldTraitor);
            var without = View(Edit(MechHostFrames.CoreHeldTraitor, f => f["you"]["traitor"] = null));
            Assert.AreEqual(MechArLogic.Status(without), MechArLogic.Status(with));
            Assert.AreEqual(MechArLogic.HoldLabel(without, false, out _), MechArLogic.HoldLabel(with, false, out _));
            var a = new List<string>();
            var b = new List<string>();
            MechArLogic.Cues(View(Edit(MechHostFrames.FallenWatcher, f => f["you"]["id"] = "p3")), with, a);
            MechArLogic.Cues(View(Edit(MechHostFrames.FallenWatcher, f => f["you"]["id"] = "p3")), without, b);
            CollectionAssert.AreEqual(b, a);
            AssertWire(MechArLogic.Sabotage(with, false, "core"), "{'type':'sabotage','kind':'core'}");
            Assert.IsNull(MechArLogic.Sabotage(without, false, "core").ToWire());
            var spent = View(Edit(MechHostFrames.CoreHeldTraitor, f => f["you"]["traitor"]["sabotageLeft"] = 0));
            Assert.IsNull(MechArLogic.Sabotage(spent, false, "anchor").ToWire());
        }

        [Test]
        public void WatchAndCoreNeedEachOtherAndTheStrikerIsBarred()
        {
            var watcher = View(MechHostFrames.FallenWatcher);
            var command = MechArLogic.Hold(watcher, false);
            Assert.AreEqual(MechAction.BeginWatch, command.action);
            var second = MechArLogic.NextTarget(watcher);
            Assert.AreNotEqual(command.id, second);
            MechArLogic.Choose(watcher, second);
            AssertWire(MechArLogic.Hold(watcher, false), "{'type':'beginWatch','targetId':'" + second + "'}");
            Assert.AreEqual("Core: needs a watcher", MechArLogic.HoldLabel(View(MechHostFrames.FallenPuller), false, out _));
            Assert.AreEqual("You struck last: cannot watch", MechArLogic.HoldLabel(View(MechHostFrames.FallenStriker), false, out _));
            var ready = View(MechHostFrames.CoreReady);
            AssertWire(MechArLogic.Hold(ready, false), "{'type':'beginCore'}");
            var held = View(MechHostFrames.CoreHeld);
            var press = new MechHoldPress();
            press.Begin(MechArLogic.Hold(ready, false), ready, 0f);
            AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
            var done = View(MechHostFrames.CoreDone);
            Assert.AreEqual(MechAction.HoldAck, press.Step(done, false, 0.7f).action);
            AssertWire(press.Step(done, false, 0.8f), "{'type':'finishCore','channelId':'" + held.holdId + "'}");
            var cues = new List<string>();
            MechArLogic.Cues(done, View(MechHostFrames.WordPulled), cues);
            CollectionAssert.Contains(cues, "Core word pulled (1/3)");
        }

        [Test]
        public void TheAnchorHoldCarriesTheWatchTargetAndFinishesOnTheHostClock()
        {
            var anchor = View(MechHostFrames.Anchor);
            var command = MechArLogic.Hold(anchor, false);
            Assert.AreEqual(MechAction.BeginDefuse, command.action);
            Assert.AreEqual(command.id, (string)command.ToWire()["watchTargetId"]);
            AssertWire(new MechCommand(MechAction.BeginDefuse), "{'type':'beginDefuse'}");
            var held = View(MechHostFrames.AnchorHeld);
            var done = View(MechHostFrames.AnchorDone);
            var press = new MechHoldPress();
            press.Begin(command, anchor, 0f);
            press.Step(held, false, 0.1f);
            press.Step(done, false, 0.7f);
            AssertWire(press.Step(done, false, 0.8f), "{'type':'finishDefuse','channelId':'" + held.holdId + "'}");
            StringAssert.Contains("The traitor was Cyd", MechArLogic.Status(View(MechHostFrames.Complete)));
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(MechHostFrames.FallenWatcher);
            var held = View(MechHostFrames.Watching);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(MechHostFrames.Watching, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(MechHostFrames.Watching, f => f["stop"]["stopped"] = true));
            var newStop = View(Edit(MechHostFrames.Watching, f => f["stopGeneration"] = 1));
            foreach (var end in new Func<MechHoldPress, MechCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new MechHoldPress();
                press.Begin(MechArLogic.Hold(before, false), before, 0f);
                press.Step(held, false, 0.1f);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
            var latched = new MechHoldPress();
            latched.Begin(MechArLogic.Hold(before, false), before, 0f);
            latched.Step(held, false, 0.1f);
            Assert.IsNull(latched.Step(newStop, false, 1f).ToWire());
            Assert.IsFalse(latched.Active);
            Assert.AreEqual("ALL-STOP", MechArLogic.Status(View(MechHostFrames.Stopped)));
        }

        [Test]
        public void StrikeSidestepAndReviveFollowTheHostView()
        {
            var open = View(MechHostFrames.Vented);
            AssertWire(MechArLogic.Strike(open, false, true), "{'type':'strike','targetId':'mech'}");
            var plated = View(MechHostFrames.Armored);
            Assert.IsNull(MechArLogic.Strike(plated, false, true).ToWire());
            StringAssert.Contains("plating closed", MechArLogic.Status(plated));
            var tell = View(MechHostFrames.DroneTell);
            AssertWire(MechArLogic.Strike(tell, false, false), "{'type':'strike','targetId':'drone-9'}");
            var due = View(Edit(MechHostFrames.DroneTell, f => f["haunt"]["tells"][0]["hitInMs"] = 400));
            AssertWire(MechArLogic.Dodge(due, false), "{'type':'sidestep'}");
            var down = View(Edit(MechHostFrames.R1, f => f["players"][1]["downed"] = true));
            AssertWire(MechArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void ErrorCodesAreExplainedAndNoVerbClaimsMotionOrTime()
        {
            foreach (string code in new[] { "SABOTAGE_UNAVAILABLE", "NOTHING_TO_SABOTAGE", "NOT_NEAR_SITE", "IMPOSSIBLE_SOLO",
                "INVALID_TARGET", "WATCH_NOT_NEEDED", "WATCH_OUT_OF_RANGE", "STRIKER_CANNOT_WATCH", "PULLER_SAME_AS_STRIKER",
                "WATCH_REQUIRED", "MECH_NOT_DOWN", "MECH_DOWN", "MECH_ARMORED", "MECH_INVULNERABLE", "MECH_DISABLED", "NOT_IN_PLAY",
                "CORE_ALREADY_REMOVED", "CORE_NOT_REMOVED", "WINDOW_TOO_SHORT", "WINDOW_CLOSED", "DEFUSE_NEEDS_PARTY",
                "DEFUSE_INCOMPLETE", "ALREADY_COMPLETED", "HOLD_TOO_SHORT", "HOLD_INTERRUPTED", "SIDESTEP_TOO_EARLY", "COOLDOWN",
                "OUT_OF_RANGE", "WRONG_NODE", "ALREADY_CHANNELLING" })
                Assert.IsNotNull(MechArLogic.ErrorText(code), code);
            foreach (MechAction action in Enum.GetValues(typeof(MechAction)))
            {
                var wire = new MechCommand(action, "a").ToWire();
                if (action == MechAction.None) { Assert.IsNull(wire); continue; }
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "watchTargetId", "kind", "channelId" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(MechArLogic.Parse(JObject.Parse(MechHostFrames.PrepTraitor), "p1", true).IsMech);
            Assert.IsFalse(MechArLogic.Parse(JObject.Parse(MechHostFrames.PrepTraitor), "p3", false).IsMech);
            Assert.IsFalse(MechArLogic.Parse(null).IsMech);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(MechHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsMechHaunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var grid = new[]
            {
                HauntArHudBands.MechHoldBand, HauntArHudBands.MechBossBand, HauntArHudBands.MechRescueBand,
                HauntArHudBands.MechStrikeBand, HauntArHudBands.MechDodgeBand, HauntArHudBands.MechWatchBand,
                HauntArHudBands.MechRoleBand,
            };
            // The open panel replaces the grid; it only has to clear the toggle and the other HUDs.
            var panel = new[]
            {
                HauntArHudBands.MechRoleTextBand, HauntArHudBands.MechSabotageCoreBand, HauntArHudBands.MechSabotageAnchorBand,
                HauntArHudBands.MechRoleBand,
            };
            foreach (var set in new[] { grid, panel })
                for (int i = 0; i < set.Length; i++)
                {
                    for (int j = i + 1; j < set.Length; j++) Assert.IsFalse(set[i].Intersects(set[j]), i + " vs " + j);
                    foreach (float top in new[] { 1f, 0.94f })
                        foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                            Assert.IsFalse(set[i].Intersects(other), i + " vs " + other.yMin);
                }
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(MechHostFrames.R1, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(MechArLogic.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static MechArView View(string json) => View(JObject.Parse(json));
        private static MechArView View(JObject frame) => MechArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(MechCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
