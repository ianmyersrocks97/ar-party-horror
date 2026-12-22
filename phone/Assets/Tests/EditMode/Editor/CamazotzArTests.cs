#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>H6-02 Camazotz phone presenter. Frames come from <see cref="CamazotzHostFrames"/> (real engine snapshots, two seats).</summary>
    [TestFixture]
    public sealed class CamazotzArTests
    {
        private const CamazotzMicState Live = CamazotzMicState.Live;

        [Test]
        public void SoloRuleAndTheReasonForTheMicrophone()
        {
            StringAssert.Contains("SOLO: hard", Status(CamazotzHostFrames.LobbySolo));
            StringAssert.Contains("Needs a holder and a guard", Status(CamazotzHostFrames.LobbyParty));
            string blocked = CamazotzArLogic.Status(View(Edit(CamazotzHostFrames.Holding, f => f["haunt"]["phase"] = "R1")),
                CamazotzMicState.Blocked);
            StringAssert.Contains("cannot win a vigil until this phone allows it", blocked);
            StringAssert.Contains(CamazotzArLogic.MicReason, blocked);
            Assert.AreEqual(CamazotzArLogic.MicReason, new CamazotzMicCheck().Line(0), "the lobby says why before asking");
            StringAssert.Contains("MICROPHONE GIVES NO SOUND",
                CamazotzArLogic.Status(View(CamazotzHostFrames.Holding), CamazotzMicState.NoSound));
        }

        [Test]
        public void OnlyQuietOrLoudLeavesThePhoneAndSilenceOfAMutedMicIsNotProof()
        {
            var samples = new float[1600];
            Assert.AreEqual(-1, CamazotzArLogic.Loudness(samples, 800));
            for (int i = 0; i < samples.Length; i++) samples[i] = i % 2 == 0 ? 0.01f : -0.01f;
            Assert.AreEqual(0, CamazotzArLogic.Loudness(samples, 800));
            for (int i = 800; i < samples.Length; i++) samples[i] = i % 2 == 0 ? 0.5f : -0.5f;
            Assert.AreEqual(1, CamazotzArLogic.Loudness(samples, 800), "one loud 50 ms is enough");
        }

        [Test]
        public void TheMicrophoneStopsWithTheHauntAndStaysOnWhileDowned()
        {
            var holding = View(CamazotzHostFrames.Holding);
            Assert.IsTrue(CamazotzArLogic.ShouldListen(holding, true, false, false));
            Assert.IsTrue(CamazotzArLogic.ShouldListen(View(CamazotzHostFrames.Downed), true, false, false));
            Assert.IsFalse(CamazotzArLogic.ShouldListen(holding, true, false, true), "background");
            Assert.IsFalse(CamazotzArLogic.ShouldListen(holding, true, true, false), "paused");
            Assert.IsFalse(CamazotzArLogic.ShouldListen(holding, false, false, false), "not this seat");
            Assert.IsFalse(CamazotzArLogic.ShouldListen(View(CamazotzHostFrames.Stopped), true, false, false));
            Assert.IsFalse(CamazotzArLogic.ShouldListen(View(CamazotzHostFrames.LobbyParty), true, false, false));
            Assert.IsFalse(CamazotzArLogic.ShouldListen(
                View(Edit(CamazotzHostFrames.LobbyParty, f => f["haunt"]["phase"] = "PREP")), true, false, false), "only a test in PREP");
            foreach (string phase in new[] { "COMPLETE", "FAILED" })
                Assert.IsFalse(CamazotzArLogic.ShouldListen(View(Edit(CamazotzHostFrames.Holding, f => f["haunt"]["phase"] = phase)),
                    true, false, false), phase);
        }

        [Test]
        public void LightHoldAndFinish()
        {
            var open = View(CamazotzHostFrames.VentOpen);
            AssertWire(CamazotzArLogic.Hold(open, false, Live), "{'type':'beginLight','attemptId':'" + open.attemptId + "'}");
            Assert.IsNull(CamazotzArLogic.Hold(open, false, CamazotzMicState.Blocked).ToWire());
            Assert.IsNull(CamazotzArLogic.Finish(View(CamazotzHostFrames.Holding)).ToWire());
            var ready = View(CamazotzHostFrames.LightReady);
            AssertWire(CamazotzArLogic.Finish(ready),
                "{'type':'finishLight','channelId':'" + ready.holdId + "','attemptId':'" + ready.attemptId + "'}");
            StringAssert.Contains("not proven silent", Status(CamazotzHostFrames.Shouted));
            var closed = View(CamazotzHostFrames.VentClosed);
            Assert.IsNull(CamazotzArLogic.Hold(closed, false, Live).ToWire());
            StringAssert.Contains("Vent opens in", CamazotzArLogic.Status(closed, Live));
            var cues = new List<string>();
            CamazotzArLogic.Cues(ready, View(CamazotzHostFrames.Banked), cues);
            CollectionAssert.Contains(cues, "The light holds · vigil 1/1");
        }

        [Test]
        public void TheHolderMaySidestep()
        {
            var swooped = View(CamazotzHostFrames.Swooped);
            Assert.IsNotNull(swooped.holdId);
            AssertWire(CamazotzArLogic.Dodge(swooped, false), "{'type':'sidestep'}");
            StringAssert.Contains("you keep the light", CamazotzArLogic.Status(swooped, Live));
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(CamazotzHostFrames.VentOpen);
            var held = View(CamazotzHostFrames.Holding);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(CamazotzHostFrames.Holding, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(CamazotzHostFrames.Holding, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<CamazotzHoldPress, CamazotzCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new CamazotzHoldPress();
                press.Begin(CamazotzArLogic.Hold(before, false, Live), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
        }

        [Test]
        public void ErrorCodesAreExplained()
        {
            foreach (string code in new[] { "INVALID_PARTY", "SEATS_NOT_CONNECTED", "VENT_CLOSED", "LIGHT_COOLDOWN", "ANCHOR_BUSY",
                "STALE_ATTEMPT", "RITUAL_BLOCKED", "ROSTER_UNSETTLED", "NO_ACTIVE_HOLD", "STALE_CHANNEL", "CAMAZOTZ_SUPPRESSED",
                "ALREADY_COMPLETED", "ITEM_UNAVAILABLE", "NOT_FOUND", "OUT_OF_RANGE", "COOLDOWN", "NO_CHARGE", "TOO_EARLY",
                "ALREADY_CHANNELLING", "ALREADY_REVIVING", "NOT_DOWNED", "NOT_CONNECTED", "WRONG_NODE", "NOT_ADJACENT",
                "PLAYER_DOWNED", "WRONG_PHASE", "NO_ACTIVE_REVIVE", "TRACKING_LOST" })
                Assert.IsNotNull(CamazotzArLogic.ErrorText(code), code);
        }

        [Test]
        public void RoutingAndBands()
        {
            Assert.IsFalse(CamazotzArLogic.Parse(JObject.Parse(CamazotzHostFrames.Holding), "p2", true).IsCamazotz);
            Assert.IsFalse(CamazotzArLogic.Parse(null).IsCamazotz);
            Assert.IsTrue(MinotaurClient.ParseSnapshot(JObject.Parse(CamazotzHostFrames.R1), 3, 0).IsCamazotzHaunt);
            var grid = new[]
            {
                HauntArHudBands.CamazotzHoldBand, HauntArHudBands.CamazotzBossBand, HauntArHudBands.CamazotzRescueBand,
                HauntArHudBands.CamazotzStrikeBand, HauntArHudBands.CamazotzDodgeBand, HauntArHudBands.CamazotzMicBand,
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
            var view = View(Edit(CamazotzHostFrames.Holding, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p2','remainingMs':900}]");
                f["players"][1]["nodeId"] = "mouth";
                f["you"]["hold"] = null;
            }));
            AssertWire(CamazotzArLogic.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void TheLobbyCheckReachesEveryStatusAndAlwaysEnds()
        {
            var check = new CamazotzMicCheck();
            Assert.AreEqual("untested", check.Word);
            Assert.IsFalse(check.Tap(0, true));
            Assert.IsTrue(check.Step(1, true, true));
            check.Heard(0);
            check.Heard(-1);
            Assert.IsTrue(check.Testing, "quiet is not a pass");
            check.Heard(1);
            Assert.IsFalse(check.Testing, "the microphone closes on the pass");
            Assert.AreEqual("ok", check.Word);
            Assert.AreEqual("Microphone works", check.Line(0));

            check.Tap(10, true);
            Assert.IsFalse(check.Step(10 + CamazotzMicCheck.TestSeconds, true, true));
            Assert.AreEqual("silent", check.Word);
            Assert.AreEqual("No sound heard, try again", check.Line(0));

            check.Tap(20, true);
            Assert.IsFalse(check.Step(20, true, false));
            Assert.AreEqual("No microphone found", check.Line(0));

            Assert.IsTrue(check.Tap(30, false), "asks");
            Assert.IsFalse(check.Step(30.5f, false, true));
            Assert.AreEqual("none", check.Word, "no verdict while the popup is new");
            check.Step(32, false, true);
            Assert.AreEqual("Blocked: open Settings", check.Line(0));
            Assert.IsTrue(check.Step(33, true, true), "a later allow still starts the test");

            Assert.IsFalse(check.Step(34, false, true), "permission taken away mid test");
            Assert.AreEqual("blocked", check.Word);

            check.Tap(40, true);
            check.Interrupt();
            Assert.IsFalse(check.Step(40, true, true), "background or hidden");
            check.Tap(41, true);
            check.Forget();
            Assert.IsFalse(check.Step(41, true, true), "haunt change or leaving");
            Assert.AreEqual("untested", check.Word);

            check.Tap(50, false);
            check.Interrupt();
            Assert.IsTrue(check.Step(55, true, true), "the permission popup pauses the app and the answer still counts");
            Assert.AreEqual("[#####-----]", CamazotzMicCheck.Bar(CamazotzArLogic.LoudRms / 2));
            Assert.AreEqual("[##########]", CamazotzMicCheck.Bar(1));
        }

        [Test]
        public void TheCheckIsForLobbyAndPrepAndOnlyWordsAreShared()
        {
            Assert.IsTrue(CamazotzMicCheck.CanTest(View(CamazotzHostFrames.LobbyParty)));
            Assert.IsFalse(CamazotzMicCheck.CanTest(View(CamazotzHostFrames.Holding)));
            Assert.IsFalse(CamazotzMicCheck.CanTest(new CamazotzArView()));

            var old = JObject.Parse(CamazotzHostFrames.LobbyParty);
            Assert.IsNull(CamazotzMicCheck.HostWord(old, "p1"), "an old host is sent nothing");
            Assert.IsNull(CamazotzMicCheck.StartWarning(old));
            Assert.AreEqual("", CamazotzMicCheck.Team(old));

            var now = Edit(CamazotzHostFrames.LobbyParty, f =>
            {
                f["players"][0]["micStatus"] = "ok";
                f["players"][1]["micStatus"] = "blocked";
            });
            Assert.AreEqual("blocked", CamazotzMicCheck.HostWord(now, "p2"));
            Assert.AreEqual("Ash: mic ready · Bel: mic blocked", CamazotzMicCheck.Team(now));
            Assert.AreEqual("Not ready: Bel (mic blocked)", CamazotzMicCheck.StartWarning(now));
            now["players"][1]["connected"] = false;
            Assert.IsNull(CamazotzMicCheck.StartWarning(now), "only connected seats");
            Assert.AreEqual("mic not tested", CamazotzMicCheck.Label("silent"));
        }

        [Test]
        public void TheLobbyCheckBandsOverlapNothing()
        {
            var text = HauntArHudBands.CamazotzMicTextBand;
            var button = HauntArHudBands.CamazotzMicTestBand;
            Assert.IsFalse(text.Intersects(button));
            var screen = new UnityEngine.Rect(0, 0, 1080, 1920);
            foreach (var band in new[] { text, button })
            {
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(band.Intersects(other));
                foreach (var action in new[] { HostRoundAction.Begin, HostRoundAction.StartRound })
                {
                    var host = HostRoundControlLogic.FitHud(action, screen, 1080, 1920);
                    Assert.IsFalse(band.Intersects(new HudBand(host.xMin, host.yMin, host.xMax, host.yMax)), action.ToString());
                }
            }
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => CamazotzArLogic.Status(View(json), Live);
        private static CamazotzArView View(string json) => View(JObject.Parse(json));
        private static CamazotzArView View(JObject frame) => CamazotzArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(CamazotzCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
