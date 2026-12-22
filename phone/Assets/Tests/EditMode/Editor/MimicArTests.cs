#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H10-02 Android Mimic phone presenter; three seats. Frames come from <see cref="MimicHostFrames"/> (real engine
    /// snapshots). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class MimicArTests
    {
        [Test]
        public void CallsAndCutSendTheContractWires()
        {
            AssertWire(MimicArLogic.Hold(View(MimicHostFrames.CallRoom), false), "{'type':'beginCall','attemptId':1}");
            Assert.IsTrue(MimicArLogic.Finish(View(MimicHostFrames.CallHeld)).IsNone);
            var call = View(MimicHostFrames.CallReady);
            AssertWire(MimicArLogic.Finish(call), "{'type':'finishCall','attemptId':1,'channelId':'" + call.holdId + "'}");

            AssertWire(MimicArLogic.Hold(View(MimicHostFrames.ThirdCall), false), "{'type':'beginCut'}");
            Assert.IsTrue(MimicArLogic.Finish(View(MimicHostFrames.CutHeld)).IsNone);
            var cut = View(MimicHostFrames.CutReady);
            AssertWire(MimicArLogic.Finish(cut), "{'type':'finishCut','channelId':'" + cut.holdId + "'}");
            Assert.IsTrue(MimicArLogic.Finish(View(Edit(MimicHostFrames.CutReady,
                f => f["haunt"]["android"]["nodeId"] = "corner-b"))).IsNone, "a cut off the vent would only fizzle");

            var caller = View(Edit(MimicHostFrames.CallerView, f => f["you"]["nodeId"] = "spine"));
            Assert.IsTrue(MimicArLogic.Hold(caller, false).IsNone);
            StringAssert.Contains("You made the call", MimicArLogic.HoldLabel(caller, false, out _));
        }

        [Test]
        public void RoomRulesAreExplained()
        {
            var used = View(Edit(MimicHostFrames.BeforeThird, f =>
            {
                f["you"]["nodeId"] = "corner-b";
                f["you"]["holdReadyInMs"] = 0;
            }));
            Assert.IsTrue(MimicArLogic.Hold(used, false).IsNone);
            StringAssert.Contains("again", MimicArLogic.HoldLabel(used, false, out _));
            var second = View(Edit(MimicHostFrames.R3, f => f["haunt"]["calls"]["next"] = 2));
            StringAssert.Contains("Call 2 must come from", MimicArLogic.HoldLabel(second, false, out _));
            StringAssert.Contains("Path: ", Status(MimicHostFrames.Walking));
            StringAssert.Contains("THIRD CALL", Status(MimicHostFrames.ThirdCall));
        }

        [Test]
        public void CaptureCoreAndShutdown()
        {
            var down = View(MimicHostFrames.Down);
            AssertWire(MimicArLogic.Hold(down, false), "{'type':'beginCapture','attemptId':" + down.callAttempt + "}");
            StringAssert.Contains("hold still on screen", MimicArLogic.Status(down));
            StringAssert.Contains("s left", MimicArLogic.Status(down));
            StringAssert.Contains("HOLD THE PHONE STEADY", Status(MimicHostFrames.CaptureHeld));
            var captured = View(MimicHostFrames.CaptureReady);
            AssertWire(MimicArLogic.Finish(captured),
                "{'type':'finishCapture','attemptId':" + captured.callAttempt + ",'channelId':'" + captured.holdId + "'}");

            var captor = View(MimicHostFrames.Captured);
            AssertWire(MimicArLogic.Hold(captor, false), "{'type':'beginCore','attemptId':" + captor.callAttempt + "}");
            var other = View(MimicHostFrames.CapturedOther);
            Assert.IsTrue(MimicArLogic.Hold(other, false).IsNone);
            StringAssert.Contains("has the core", MimicArLogic.HoldLabel(other, false, out _));
            var core = View(MimicHostFrames.CoreReady);
            AssertWire(MimicArLogic.Finish(core),
                "{'type':'finishCore','attemptId':" + core.callAttempt + ",'channelId':'" + core.holdId + "'}");

            AssertWire(MimicArLogic.Hold(View(Edit(MimicHostFrames.CoreOut, f => f["you"]["holdReadyInMs"] = 0)), false),
                "{'type':'beginDefuse'}");
            Assert.IsTrue(MimicArLogic.Finish(View(MimicHostFrames.Defuse)).IsNone);
            var done = View(MimicHostFrames.DefuseReady);
            AssertWire(MimicArLogic.Finish(done), "{'type':'finishDefuse','channelId':'" + done.holdId + "'}");
            StringAssert.Contains("2 holders needed", MimicArLogic.Status(done));
            StringAssert.DoesNotContain("everyone", MimicArLogic.Status(done).ToLowerInvariant());
        }

        [Test]
        public void ReachComesFromThePublicNodes()
        {
            var near = View(Edit(MimicHostFrames.R3, f =>
            {
                f["you"]["nodeId"] = "corner-b";
                f["haunt"]["android"]["nodeId"] = "spine";
                f["haunt"]["enemies"] = JArray.Parse(
                    "[{'id':'s1','kind':'spark','nodeId':'corner-b'},{'id':'s2','kind':'spark','nodeId':'hall-fork'}]");
            }));
            CollectionAssert.AreEquivalent(new[] { "s1", "android" }, near.strikeTargets);
            AssertWire(RiteAr.Strike(near, false, MimicArLogic.BossId, true), "{'type':'strike','targetId':'android'}");
            AssertWire(RiteAr.Strike(near, false, MimicArLogic.BossId, false), "{'type':'strike','targetId':'s1'}");
            Assert.IsEmpty(View(Edit(MimicHostFrames.R3, f => f["haunt"]["android"]["nodeId"] = null)).strikeTargets);
        }

        [Test]
        public void ReleaseStopOrLostTrackingCancels()
        {
            var before = View(MimicHostFrames.CallRoom);
            var held = View(MimicHostFrames.CallHeld);
            var lost = View(Edit(MimicHostFrames.CallHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(MimicHostFrames.CallHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<RiteHoldPress, RiteCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f),
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new RiteHoldPress((v, gated) => MimicArLogic.Hold((MimicArView)v, gated),
                    v => MimicArLogic.Finish((MimicArView)v));
                press.Begin(MimicArLogic.Hold(before, false), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                AssertWire(end(press), "{'type':'cancel','channelId':'" + held.holdId + "'}");
                Assert.IsFalse(press.Active);
            }
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(MimicHostFrames.R3, f =>
            {
                f["players"][1]["downed"] = true;
                f["players"][1]["nodeId"] = "corner-a";
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(RiteAr.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void MarkersFollowThePhaseAndStatusFits()
        {
            foreach (var json in new[] { Frame(MimicHostFrames.Lobby), Frame(MimicHostFrames.R1), Frame(MimicHostFrames.Practice) })
                Assert.IsEmpty(Labels(json));
            CollectionAssert.AreEquivalent(new[] { "THE MIMIC", "Breaker" }, Labels(Frame(MimicHostFrames.CallRoom)));
            CollectionAssert.Contains(Labels(Frame(MimicHostFrames.BeforeThird)), "Room used");
            CollectionAssert.Contains(Labels(Frame(MimicHostFrames.Down)), "DOWN");
            CollectionAssert.Contains(Labels(Frame(MimicHostFrames.DefuseReady)), "Shut down: 2 holders needed");
            StringAssert.Contains("Solo: hard", Status(MimicHostFrames.LobbySolo));
            foreach (string json in new[] { MimicHostFrames.ThirdCall, MimicHostFrames.DefuseReady, MimicHostFrames.Walking })
                Wave15Layout.AssertFits(Status(json));
            Wave15Layout.AssertGrid(HauntArHudBands.MimicHoldBand, HauntArHudBands.MimicBossBand,
                HauntArHudBands.MimicRescueBand, HauntArHudBands.MimicStrikeBand, HauntArHudBands.MimicDodgeBand);
            var routed = MinotaurClient.ParseSnapshot(Frame(MimicHostFrames.R1), 3, 0);
            Assert.IsTrue(routed.IsMimicHaunt && routed.IsWave13Haunt);
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(routed, 1f), "stillness is judged from the pose stream");
            Assert.IsFalse(MimicArLogic.Parse(Frame(MimicHostFrames.R1), "p2", true).active);
        }

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in ("ALREADY_CHANNELLING FORBIDDEN_NODE INVALID_COMMAND INVALID_PARTY ITEM_UNAVAILABLE NOT_ADJACENT NOT_CONNECTED NOT_DOWNED NOT_FOUND NOT_HOST NO_ACTIVE_REVIVE NO_CHARGE OUT_OF_RANGE PLAYER_DOWNED ROSTER_UNSETTLED SEATS_NOT_CONNECTED TOO_EARLY UNKNOWN_COMMAND UNKNOWN_NODE WRONG_NODE WRONG_PHASE BAD_COMMAND UNKNOWN_PLAYER STALE_GENERATION HOST_PAUSED STOPPED TRACKING_LOST INVALID_VOTE INTERNAL NO_ACTIVE_HOLD STALE_CHANNEL HOLD_COOLDOWN ALREADY_DONE ANDROID_ALREADY_HERE ANDROID_BUSY ANDROID_STUNNED ANDROID_SUPPRESSED BREAKER_JAMMED CALLER_CANNOT_CUT CALL_IN_PROGRESS COOLDOWN CUT_OVERLOADED DEFUSE_INCOMPLETE HOLD_TOO_SHORT NOT_A_CALL_ROOM NOT_A_SECOND_ROOM NOT_DOWN NOT_READY NOT_STILL NO_PROOF ROLE_CONFLICT ROOM_USED STALE_ATTEMPT").Split(' '))
                Assert.IsNotNull(MimicArLogic.ErrorText(code), code);
        }

        private static List<string> Labels(JObject frame)
        {
            var markers = new List<RiteMarker>();
            MimicArLogic.Markers(View(frame), markers);
            return markers.ConvertAll(m => m.label);
        }

        private static JObject Frame(string json) => JObject.Parse(json);
        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => MimicArLogic.Status(View(json));
        private static string Status(JObject frame) => MimicArLogic.Status(View(frame));
        private static MimicArView View(string json) => View(JObject.Parse(json));
        private static MimicArView View(JObject frame) => MimicArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
