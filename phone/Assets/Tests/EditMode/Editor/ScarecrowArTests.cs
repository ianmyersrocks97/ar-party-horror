#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H0-04 Scarecrow phone presenter. Frames come from <see cref="ScarecrowHostFrames"/> (real engine snapshots). A test that
    /// needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class ScarecrowArTests
    {
        [Test]
        public void EachActionHasItsExactWire()
        {
            var cut = View(ScarecrowHostFrames.CutOffered);
            AssertWire(ScarecrowArLogic.Hold(cut, false), "{'type':'beginCut','attemptId':'" + cut.attemptId + "'}");
            var cutDone = View(ScarecrowHostFrames.CutReady);
            AssertWire(ScarecrowArLogic.Finish(cutDone),
                "{'type':'finishCut','channelId':'" + cutDone.holdId + "','attemptId':'" + cutDone.attemptId + "'}");
            var pull = View(ScarecrowHostFrames.PullOffered);
            AssertWire(ScarecrowArLogic.Hold(pull, false), "{'type':'beginPull','attemptId':'" + pull.attemptId + "'}");
            var pullDone = View(ScarecrowHostFrames.PullReady);
            AssertWire(ScarecrowArLogic.Finish(pullDone),
                "{'type':'finishPull','channelId':'" + pullDone.holdId + "','attemptId':'" + pullDone.attemptId + "'}");
            Assert.IsTrue(ScarecrowArLogic.Finish(View(ScarecrowHostFrames.CutHeld)).IsNone);
            AssertWire(RiteAr.Strike(View(ScarecrowHostFrames.R1), false, "scarecrow", false), "{'type':'strike','targetId':'crow-1'}");
            AssertWire(RiteAr.Dodge(View(ScarecrowHostFrames.CreakClose), false), "{'type':'sidestep'}");
            AssertWire(RiteAr.Rescue(View(ScarecrowHostFrames.Down), false), "{'type':'revive','targetId':'p4'}");
            AssertWire(RiteAr.Rescue(View(ScarecrowHostFrames.Reviving), false), "{'type':'cancelRevive'}");
        }

        [Test]
        public void TheWatchSaysWhoAndHowLong()
        {
            StringAssert.Contains("YOU ARE WATCHING · your eyes 7s", Status(ScarecrowHostFrames.Watcher));
            StringAssert.Contains("eyes on it: you (7s left)", Status(ScarecrowHostFrames.Watcher));
            StringAssert.Contains("eyes on it: P1", Status(ScarecrowHostFrames.Other));
            StringAssert.Contains("You are not watching: aim at it", Status(ScarecrowHostFrames.Other));
            StringAssert.Contains("You are aimed at it (backup)", Status(ScarecrowHostFrames.Backup));
            StringAssert.Contains("UNWATCHED", Status(ScarecrowHostFrames.Unwatched));
        }

        [Test]
        public void LookAwayCrowdAndLashAreSpelledOut()
        {
            StringAssert.Contains("LOOK AWAY: turn the phone right round", Status(ScarecrowHostFrames.LookAway));
            StringAssert.Contains("Your eyes gave out", Status(ScarecrowHostFrames.LookAway));
            StringAssert.Contains("LOOK AWAY: turn the phone right round", Status(ScarecrowHostFrames.LookAwayRested));
            StringAssert.DoesNotContain("LOOK AWAY:", Status(ScarecrowHostFrames.Watcher));

            StringAssert.Contains("TOO MANY EYES · lash in", Status(ScarecrowHostFrames.CrowdedWatcher));
            StringAssert.Contains("tell the others to look away", Status(ScarecrowHostFrames.CrowdedWatcher));
            StringAssert.Contains("YOU look away", Status(ScarecrowHostFrames.CrowdedSpare));
            StringAssert.Contains("stay off it", Status(ScarecrowHostFrames.CrowdedOut));
            StringAssert.DoesNotContain("TOO MANY EYES", Status(ScarecrowHostFrames.Watcher));

            StringAssert.Contains("LASH AT YOU 2s", Status(ScarecrowHostFrames.Lash));
            StringAssert.Contains("watching will not stop it", Status(ScarecrowHostFrames.Lash));
            StringAssert.Contains("CROW DIVE AT YOU", Status(ScarecrowHostFrames.Dive));
            StringAssert.Contains("SCYTHE AT YOU 1s", Status(ScarecrowHostFrames.Creak));
            StringAssert.Contains("CREAK: it hops to spine", Status(ScarecrowHostFrames.Creak));
            StringAssert.Contains("Sidestep now", Status(ScarecrowHostFrames.CreakClose));
        }

        [Test]
        public void NoSidestepDuringAHold()
        {
            var close = View(Edit(ScarecrowHostFrames.CutPaused, f => f["haunt"]["attacks"][0]["hitInMs"] = 400));
            Assert.IsTrue(RiteAr.Dodge(close, false).IsNone);
            StringAssert.Contains("no sidestep while cutting: let go first", ScarecrowArLogic.Status(close));
            var pulling = View(Edit(ScarecrowHostFrames.PullHeld, f => f["haunt"]["attacks"] = JArray.Parse(
                "[{'id':'a','kind':'lash','targetId':'p3','hitInMs':400}]")));
            Assert.IsTrue(RiteAr.Dodge(pulling, false).IsNone);
            StringAssert.Contains("keep holding", ScarecrowArLogic.Status(pulling));
        }

        [Test]
        public void WrongRoomLocksAndCooldownSayWhy()
        {
            Assert.AreEqual("Pull: go to mouth", Reason(View(ScarecrowHostFrames.WrongRoom)));
            Assert.AreEqual("Knot locked 26s", Reason(View(Edit(ScarecrowHostFrames.Locked,
                f => f["you"]["nodeId"] = f["haunt"]["scarecrow"]["nodeId"]))));
            Assert.AreEqual("Cut: go to hall fork", Reason(View(ScarecrowHostFrames.Locked)), "it hopped away");
            Assert.AreEqual("Hold again in 3s", Reason(View(Edit(ScarecrowHostFrames.CutOffered,
                f => f["you"]["holdReadyInMs"] = 3000))));
            Assert.AreEqual("Hold: cut knot 1", ScarecrowArLogic.HoldLabel(View(ScarecrowHostFrames.CutOffered), false, out bool ok));
            Assert.IsTrue(ok);
            Assert.IsNull(ScarecrowArLogic.HoldLabel(View(ScarecrowHostFrames.R1), false, out _));
            StringAssert.Contains("knots 1/3 · gates 0/3", Status(ScarecrowHostFrames.Locked));
            StringAssert.Contains("Next knot unlocks in 26s", Status(ScarecrowHostFrames.Locked));
            StringAssert.Contains("SHRIEK: eyes shut 5s", Status(ScarecrowHostFrames.Shriek));
        }

        [Test]
        public void ACrowdIsToldSomebodyIsAlreadyReviving()
        {
            var view = View(ScarecrowHostFrames.AlreadyReviving);
            Assert.IsTrue(RiteAr.Rescue(view, false).IsNone);
            StringAssert.Contains("P2 is ALREADY reviving P4", ScarecrowArLogic.Status(view));
            StringAssert.Contains("P4 is down", Status(ScarecrowHostFrames.Down));
            StringAssert.Contains("Reviving P4", Status(ScarecrowHostFrames.Reviving));
            StringAssert.Contains("P2 is reviving you", Status(ScarecrowHostFrames.BeingRevived));
            StringAssert.Contains("A teammate within one room", Status(ScarecrowHostFrames.DownSelf));
        }

        [Test]
        public void SoloHasTheRootTrickAndPartiesDoNot()
        {
            foreach (string json in new[] { ScarecrowHostFrames.LobbySolo, ScarecrowHostFrames.SoloRooted })
            {
                StringAssert.Contains("Solo: hard", Status(json));
                StringAssert.Contains("look away: it stays rooted 6s", Status(json));
            }
            foreach (string json in new[] { ScarecrowHostFrames.Lobby, ScarecrowHostFrames.Watcher })
                StringAssert.DoesNotContain("rooted 6s", Status(json));
            var solo = View(ScarecrowHostFrames.SoloRooted);
            Assert.AreEqual("Hold: cut knot 1", ScarecrowArLogic.HoldLabel(solo, false, out _), "rooted counts as watched");
            StringAssert.Contains("Phones ready to watch: 1/2", Status(ScarecrowHostFrames.PrepOneReady));
            StringAssert.Contains("Point your phone", Status(ScarecrowHostFrames.PrepOneReady));
            StringAssert.Contains("Your phone is ready", Status(ScarecrowHostFrames.PrepReady));
            StringAssert.Contains("UNSTUFFED", Status(ScarecrowHostFrames.Won));
            StringAssert.Contains("gate three times", Status(ScarecrowHostFrames.Lost));
        }

        [Test]
        public void HoldIsAckedFinishedCancelledAndExplained()
        {
            var before = View(ScarecrowHostFrames.CutOffered);
            var held = View(ScarecrowHostFrames.CutHeld);
            var ack = "{'type':'holdAck','channelId':'" + held.holdId + "'}";
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var press = Press();
            press.Begin(ScarecrowArLogic.Hold(before, false), before, 0f);
            AssertWire(press.Step(held, false, 0.1f), ack);
            Assert.IsTrue(press.Step(held, false, 0.4f).IsNone);
            AssertWire(press.Step(held, false, 0.7f), ack);
            press.Release();
            AssertWire(press.Step(held, false, 0.8f), cancel);
            Assert.IsFalse(press.Active);

            press.Begin(ScarecrowArLogic.Hold(before, false), before, 0f);
            press.Step(held, false, 0.1f);
            press.Release();
            Assert.AreEqual("finishCut", press.Step(View(ScarecrowHostFrames.CutReady), false, 1f).Type);

            Assert.AreEqual("Cutting 0% · keep holding", ScarecrowArLogic.HeldLabel(held));
            Assert.AreEqual("PAUSED 50% · nobody is watching", ScarecrowArLogic.HeldLabel(View(ScarecrowHostFrames.CutPaused)));
            var lapsed = View(Edit(ScarecrowHostFrames.CutHeld, f => f["you"]["hold"] = null));
            StringAssert.Contains("Your cut ended", ScarecrowArLogic.BrokeText(held, lapsed));
            var hopped = View(Edit(ScarecrowHostFrames.CutHeld, f =>
            {
                f["you"]["hold"] = null;
                f["haunt"]["scarecrow"]["attemptId"] = "attempt-99";
            }));
            StringAssert.Contains("hopped away", ScarecrowArLogic.BrokeText(held, hopped));
            Assert.IsNull(ScarecrowArLogic.BrokeText(View(ScarecrowHostFrames.CutReady), View(ScarecrowHostFrames.Shriek)));
        }

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in (
                "ALREADY_CHANNELLING BOSS_IMMUNE COOLDOWN FORBIDDEN_NODE HAUNT_OVER HOLD_TOO_SHORT INVALID_COMMAND INVALID_LAYOUT " +
                "INVALID_PARTY ITEM_UNAVAILABLE KNOTS_DONE KNOTS_REMAIN KNOT_LOCKED NOT_ADJACENT NOT_CONNECTED NOT_DOWNED NOT_FOUND " +
                "NOT_HOST NOT_STARTED NOT_STOPPED NO_ACTIVE_REVIVE NO_CHARGE NO_GAZE_POSE OUT_OF_RANGE PLAYER_DOWNED " +
                "ROSTER_UNSETTLED SEATS_NOT_CONNECTED STALE_ATTEMPT TOO_EARLY UNKNOWN_COMMAND UNKNOWN_NODE WRONG_NODE WRONG_PHASE " +
                "BAD_COMMAND UNKNOWN_PLAYER STALE_GENERATION HOST_PAUSED STOPPED TRACKING_LOST INVALID_VOTE INTERNAL " +
                "NO_ACTIVE_HOLD STALE_CHANNEL HOLD_COOLDOWN").Split(' '))
                Assert.IsNotNull(ScarecrowArLogic.ErrorText(code), code);
        }

        [Test]
        public void MarkerSitsOnItsNodeAndRoutingAndBandsHold()
        {
            var markers = new List<RiteMarker>();
            var view = View(ScarecrowHostFrames.Watcher);
            ScarecrowArLogic.Markers(view, markers);
            Assert.AreEqual(1, markers.Count);
            Assert.AreEqual(view.scareNode, markers[0].node);
            StringAssert.Contains("rooted 7s", markers[0].label);
            markers.Clear();
            ScarecrowArLogic.Markers(View(ScarecrowHostFrames.CreakClose), markers);
            StringAssert.Contains("UNWATCHED", markers[0].label);
            markers.Clear();
            ScarecrowArLogic.Markers(View(ScarecrowHostFrames.R1), markers);
            Assert.IsEmpty(markers);

            var parsed = MinotaurClient.ParseSnapshot(JObject.Parse(ScarecrowHostFrames.R1), 3, 0);
            Assert.IsTrue(parsed.IsScarecrowHaunt && parsed.IsWave13Haunt);
            Assert.IsFalse(ScarecrowArLogic.Parse(JObject.Parse(ScarecrowHostFrames.Watcher), "p3", true).active);

            var bands = new[]
            {
                ScarecrowArLogic.HoldBand, ScarecrowArLogic.DodgeBand, ScarecrowArLogic.RescueBand, ScarecrowArLogic.StrikeBand,
            };
            Wave15Layout.AssertGrid(bands);
            foreach (var band in bands) Assert.GreaterOrEqual(band.yMax - band.yMin, 0.05f);
            foreach (string json in new[] { ScarecrowHostFrames.CrowdedWatcher, ScarecrowHostFrames.Lash, ScarecrowHostFrames.LookAway })
                Wave15Layout.AssertFits(Status(json));
        }

        private static string Reason(ScarecrowArView view)
        {
            Assert.IsTrue(ScarecrowArLogic.Hold(view, false).IsNone);
            string label = ScarecrowArLogic.HoldLabel(view, false, out bool enabled);
            Assert.IsFalse(enabled);
            return label;
        }

        private static RiteHoldPress Press() => new RiteHoldPress(
            (v, gated) => ScarecrowArLogic.Hold((ScarecrowArView)v, gated),
            v => ScarecrowArLogic.Finish((ScarecrowArView)v));

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => ScarecrowArLogic.Status(View(json));
        private static ScarecrowArView View(string json) => View(JObject.Parse(json));
        private static ScarecrowArView View(JObject frame) => ScarecrowArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
