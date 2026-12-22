#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H2-01 Deep One phone presenter; four seats: p1 reads, p4 says the name. Frames come from <see cref="DeepOneHostFrames"/> (real engine
    /// snapshots). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class DeepOneArTests
    {
        [Test]
        public void OnlyTheReadersPhoneShowsGlyphsAndCardsArePublic()
        {
            StringAssert.Contains("PRIVATE · only you see this: hook", Status(DeepOneHostFrames.OneReading));
            foreach (string json in new[] { DeepOneHostFrames.OneReadingOther, DeepOneHostFrames.NamingBlocked,
                DeepOneHostFrames.NamingReady })
            {
                StringAssert.DoesNotContain("PRIVATE", Status(json));
                Assert.IsEmpty(View(json).glyphs);
            }

            var cards = Status(DeepOneHostFrames.NamingBlocked);
            for (int i = 1; i <= 8; i++) StringAssert.Contains("card " + i + " (", cards);
            foreach (string json in new[] { DeepOneHostFrames.OneReading, DeepOneHostFrames.NamingReader })
                foreach (string label in Labels(Frame(json)))
                    foreach (string glyph in new[] { "hook", "ring", "eye", "fork", "wave", "tooth" })
                        StringAssert.DoesNotContain(glyph, label.ToLowerInvariant());
            Assert.IsFalse(DeepOneArLogic.Parse(Frame(DeepOneHostFrames.OneReading), "p4", true).active);
            Assert.IsFalse(DeepOneArLogic.Parse(Frame(DeepOneHostFrames.OneReading), "p1", false).active);
            Assert.IsFalse(DeepOneArLogic.Parse(null).active);
        }

        [Test]
        public void LightCircleAndMirrorHoldsSendTheContractWires()
        {
            var light = View(DeepOneHostFrames.R3Surfaced);
            AssertWire(DeepOneArLogic.Hold(light, false), "{'type':'beginLight','attemptId':'" + light.attemptId + "'}");
            Assert.IsTrue(DeepOneArLogic.Finish(View(DeepOneHostFrames.LightHeld)).IsNone);
            var read = View(DeepOneHostFrames.LightReady);
            AssertWire(DeepOneArLogic.Finish(read),
                "{'type':'finishLight','channelId':'" + read.holdId + "','attemptId':'" + read.attemptId + "'}");
            Assert.IsTrue(DeepOneArLogic.Finish(View(Edit(DeepOneHostFrames.LightReady,
                f => f["haunt"]["ritual"]["readerId"] = "p2"))).IsNone, "only the Reader finishes a reading");
            AssertWire(DeepOneArLogic.Hold(View(DeepOneHostFrames.AtCircle), false), "{'type':'beginCircle'}");

            var speaker = View(DeepOneHostFrames.NamingReady);
            Assert.IsTrue(DeepOneArLogic.CanChooseCard(speaker, false));
            Assert.AreEqual("beginLight", DeepOneArLogic.Hold(speaker, false).Type, "no card chosen: the light");
            string card = DeepOneArLogic.NextCard(speaker, null);
            AssertWire(DeepOneArLogic.Hold(speaker, false, card),
                "{'type':'beginMirror','cardId':'card-1','attemptId':'" + speaker.attemptId + "'}");
            Assert.IsNull(DeepOneArLogic.NextCard(speaker, "card-8"), "the cycle returns to the light");

            Assert.IsTrue(DeepOneArLogic.Finish(View(DeepOneHostFrames.Mirror)).IsNone);
            var done = View(DeepOneHostFrames.MirrorReady);
            AssertWire(DeepOneArLogic.Finish(done),
                "{'type':'finishMirror','channelId':'" + done.holdId + "','attemptId':'" + done.attemptId + "'}");

            var grace = View(Edit(DeepOneHostFrames.Grace, f => f["you"]["holdReadyInMs"] = 0));
            StringAssert.Contains("GRACE 5s", DeepOneArLogic.Status(grace));
            Assert.AreEqual("card-1", (string)DeepOneArLogic.Hold(grace, false, "card-3").ToWire()["cardId"]);
        }

        [Test]
        public void MembershipNeverDisablesTheNameAndTheReaderIsTold()
        {
            var flagged = View(Edit(DeepOneHostFrames.NamingReady, f =>
            {
                var rite = f["haunt"]["ritual"];
                rite["readByIds"] = new JArray("p1", "p4");
                rite["brokeSpeakerId"] = "p4";
                rite["spentSpeakerId"] = "p4";
            }));
            Assert.AreEqual("beginMirror", DeepOneArLogic.Hold(flagged, false, "card-2").Type);
            var reader = View(DeepOneHostFrames.NamingReader);
            Assert.IsFalse(DeepOneArLogic.CanChooseCard(reader, false));
            Assert.AreEqual("beginLight", DeepOneArLogic.Hold(reader, false).Type);
            StringAssert.Contains("Another hero must speak", DeepOneArLogic.ErrorText("SPEAKER_SPENT"));
            StringAssert.Contains("Another hero must say it", DeepOneArLogic.ErrorText("READER_CANNOT_SPEAK"));
            var waiting = View(DeepOneHostFrames.NamingBlocked);
            Assert.IsTrue(DeepOneArLogic.Hold(waiting, false, "card-1").IsNone);
            StringAssert.Contains("light", DeepOneArLogic.HoldLabel(waiting, false, "card-1", out _));
            StringAssert.Contains("1 needed", DeepOneArLogic.HoldLabel(View(Edit(DeepOneHostFrames.NamingReady,
                f => f["haunt"]["ritual"]["circle"]["holderIds"] = new JArray())), false, "card-1", out _));
        }

        [Test]
        public void CircleNumbersComeFromTheHost()
        {
            foreach (int need in new[] { 0, 1, 5 })
            {
                var status = Status(Edit(DeepOneHostFrames.NamingReady, f => f["haunt"]["ritual"]["circle"]["required"] = need));
                StringAssert.Contains($"{need} needed", status);
                StringAssert.DoesNotContain("everyone", status.ToLowerInvariant());
            }
        }

        [Test]
        public void ReleaseStopOrLostTrackingCancelsAndPauseSendsNothing()
        {
            var before = View(DeepOneHostFrames.R3Surfaced);
            var held = View(DeepOneHostFrames.LightHeld);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(DeepOneHostFrames.LightHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(DeepOneHostFrames.LightHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<RiteHoldPress, RiteCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); }, // finger up, background and tracking pause all release
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = Press();
                press.Begin(DeepOneArLogic.Hold(before, false), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
            }

            var paused = Press();
            paused.Begin(DeepOneArLogic.Hold(before, false), before, 0f);
            paused.Step(held, false, 0.1f);
            Assert.IsTrue(paused.Step(held, false, 1f, hostPaused: true).IsNone);
            var gone = View(Edit(DeepOneHostFrames.LightHeld, f => f["you"]["hold"] = null));
            StringAssert.Contains("Your hold broke", DeepOneArLogic.BrokeText(held, gone));
            Assert.IsNull(DeepOneArLogic.BrokeText(View(DeepOneHostFrames.LightReady), View(DeepOneHostFrames.OneReading)));
        }

        [Test]
        public void ASidesteppedUndertowIsNotOfferedAgain()
        {
            var view = View(Edit(DeepOneHostFrames.R3Surfaced, f => f["haunt"]["attacks"] =
                JArray.Parse("[{'id':'a1','creatureId':'deep-one','targetId':'p1','hitInMs':400,'nodeId':'spine'}]")));
            AssertWire(DeepOneArLogic.Dodge(view, false), "{'type':'sidestep'}");
            view.dodged = new HashSet<string> { "a1" };
            Assert.IsTrue(DeepOneArLogic.Dodge(view, false).IsNone);
            StringAssert.Contains("UNDERTOW ON YOU", DeepOneArLogic.Status(view));
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(DeepOneHostFrames.AtCircle, f =>
            {
                f["players"][0]["downed"] = true;
                f["players"][0]["nodeId"] = "hall";
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p1','remainingMs':900}]");
            }));
            AssertWire(RiteAr.Rescue(view, false), "{'type':'revive','targetId':'p1'}");
        }

        [Test]
        public void MarkersFollowThePhaseAndStatusFits()
        {
            foreach (var json in new[] { Frame(DeepOneHostFrames.Lobby), Frame(DeepOneHostFrames.R1),
                Edit(DeepOneHostFrames.Mirror, f => f["haunt"]["phase"] = "COMPLETE"),
                Edit(DeepOneHostFrames.Mirror, f => f["haunt"]["phase"] = "FAILED") })
                Assert.IsEmpty(Labels(json));
            CollectionAssert.AreEquivalent(new[] { "THE DEEP ONE", "Circle" }, Labels(Frame(DeepOneHostFrames.R2Surfaced)));
            CollectionAssert.AreEquivalent(new[] { "THE DEEP ONE", "Circle 1/1", "Mirror" },
                Labels(Frame(DeepOneHostFrames.NamingReady)));
            CollectionAssert.Contains(Labels(Edit(DeepOneHostFrames.NamingReady, f =>
            {
                f["haunt"]["tide"]["warningNodeId"] = "hall";
                f["haunt"]["tide"]["warningRemainingMs"] = 3000;
            })), "Flood in 3s");
            StringAssert.Contains("Solo: hard", Status(DeepOneHostFrames.LobbySolo));
            StringAssert.DoesNotContain("HP", Status(DeepOneHostFrames.NamingReady));
            foreach (string json in new[] { DeepOneHostFrames.NamingReader, DeepOneHostFrames.MirrorReady,
                DeepOneHostFrames.OneReading })
                Wave15Layout.AssertFits(Status(json));
            Wave15Layout.AssertGrid(HauntArHudBands.DeepOneHoldBand, HauntArHudBands.DeepOneBossBand,
                HauntArHudBands.DeepOneRescueBand, HauntArHudBands.DeepOneStrikeBand, HauntArHudBands.DeepOneDodgeBand,
                HauntArHudBands.DeepOneCardBand);
            var routed = MinotaurClient.ParseSnapshot(Frame(DeepOneHostFrames.R1), 3, 0);
            Assert.IsTrue(routed.IsDeepOneHaunt && routed.IsWave13Haunt);
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(routed, 1f));
        }

        private static RiteHoldPress Press() => new RiteHoldPress(
            (v, gated) => DeepOneArLogic.Hold((DeepOneArView)v, gated), v => DeepOneArLogic.Finish((DeepOneArView)v));

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in ("ALREADY_CHANNELLING FORBIDDEN_NODE INVALID_COMMAND INVALID_PARTY ITEM_UNAVAILABLE NOT_ADJACENT NOT_CONNECTED NOT_DOWNED NOT_FOUND NOT_HOST NO_ACTIVE_REVIVE NO_CHARGE OUT_OF_RANGE PLAYER_DOWNED ROSTER_UNSETTLED SEATS_NOT_CONNECTED TOO_EARLY UNKNOWN_COMMAND UNKNOWN_NODE WRONG_NODE WRONG_PHASE BAD_COMMAND UNKNOWN_PLAYER STALE_GENERATION HOST_PAUSED STOPPED TRACKING_LOST INVALID_VOTE INTERNAL NO_ACTIVE_HOLD STALE_CHANNEL HOLD_COOLDOWN COOLDOWN DEEP_ONE_SUPPRESSED HAUNT_OVER HOLD_TOO_SHORT NODE_FLOODED NOT_READER NOT_STARTED NOT_SURFACED READER_CANNOT_SPEAK RITUAL_BLOCKED SPEAKER_SPENT STALE_ATTEMPT").Split(' '))
                Assert.IsNotNull(DeepOneArLogic.ErrorText(code), code);
        }

        private static List<string> Labels(JObject frame)
        {
            var markers = new List<RiteMarker>();
            DeepOneArLogic.Markers(View(frame), markers);
            return markers.ConvertAll(m => m.label);
        }

        private static JObject Frame(string json) => JObject.Parse(json);
        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => DeepOneArLogic.Status(View(json));
        private static string Status(JObject frame) => DeepOneArLogic.Status(View(frame));
        private static DeepOneArView View(string json) => View(JObject.Parse(json));
        private static DeepOneArView View(JObject frame) => DeepOneArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
