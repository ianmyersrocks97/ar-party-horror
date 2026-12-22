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
            string blocked = CamazotzArLogic.Status(View(CamazotzHostFrames.LobbyParty), CamazotzMicState.Blocked);
            StringAssert.Contains("cannot win a vigil until this phone allows it", blocked);
            StringAssert.Contains(CamazotzArLogic.MicReason, blocked);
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
