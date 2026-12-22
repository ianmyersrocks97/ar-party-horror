#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H2-03 Star-spawn phone presenter. Frames come from <see cref="StarSpawnHostFrames"/> (real engine snapshots; four seats:
    /// p4 speaks, p1 and p2 hold the circle). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class StarSpawnArTests
    {
        [Test]
        public void MarkersFollowThePhase()
        {
            foreach (var json in new[] { JObject.Parse(StarSpawnHostFrames.Lobby), JObject.Parse(StarSpawnHostFrames.LobbySolo),
                JObject.Parse(StarSpawnHostFrames.R1),
                Edit(StarSpawnHostFrames.AtCircle, f => f["haunt"]["phase"] = "COMPLETE"),
                Edit(StarSpawnHostFrames.AtCircle, f => f["haunt"]["phase"] = "FAILED") })
                Assert.IsEmpty(Labels(json));

            var r2 = Labels(JObject.Parse(StarSpawnHostFrames.R2AtStar));
            Assert.AreEqual(3, r2.Count);
            foreach (string label in r2) StringAssert.StartsWith("Lamp", label);
            Assert.AreEqual("Lamp out", Labels(Edit(StarSpawnHostFrames.R2AtStar, f =>
            {
                f["haunt"]["lamps"][0]["lit"] = false;
                f["haunt"]["lamps"][0]["litOnce"] = true;
            }))[0]);
            Assert.AreEqual("Lamp 12s", Labels(Edit(StarSpawnHostFrames.R2AtStar, f =>
            {
                f["haunt"]["lamps"][0]["lit"] = true;
                f["haunt"]["lamps"][0]["burnRemainingMs"] = 12000;
            }))[0]);

            var r3 = Labels(JObject.Parse(StarSpawnHostFrames.MirrorReadyToBegin));
            CollectionAssert.IsSubsetOf(new[] { "THE STAR-SPAWN", "Circle 2/2", "Mirror" }, r3);
            CollectionAssert.Contains(Labels(Edit(StarSpawnHostFrames.AtCircle,
                f => f["starSpawn"]["suppressed"] = true)), "Stunned");
            var solo = Labels(Edit(StarSpawnHostFrames.AtCircle, f => f["haunt"]["soloNotice"] = "solo: hard"));
            Assert.IsFalse(solo.Exists(l => l.StartsWith("Circle")));
        }

        private static List<string> Labels(JObject frame)
        {
            var markers = new List<RiteMarker>();
            StarSpawnArLogic.Markers(View(frame), markers);
            return markers.ConvertAll(m => m.label);
        }

        [Test]
        public void ParsesLobbySoloAndTheStages()
        {
            StringAssert.Contains("Solo: hard", Status(StarSpawnHostFrames.LobbySolo));
            StringAssert.DoesNotContain("Solo: hard", Status(StarSpawnHostFrames.Lobby));
            StringAssert.Contains("STAGE 1", Status(StarSpawnHostFrames.R1));
            StringAssert.Contains("STAGE 2", Status(StarSpawnHostFrames.R2AtStar));
            StringAssert.Contains("stars come right in", Status(StarSpawnHostFrames.ThreeAlignments));
            var view = View(StarSpawnHostFrames.OneAlignment);
            Assert.AreEqual(1, view.alignments);
            Assert.AreEqual(5, view.cards.Count);
            Assert.AreEqual(3, view.lamps.Count);
            StringAssert.Contains("Sky dark", StarSpawnArLogic.Status(view));
            StringAssert.Contains("struck: ", StarSpawnArLogic.Status(view));
            StringAssert.Contains("A stun takes 2 strikers", StarSpawnArLogic.Status(view));
            StringAssert.DoesNotContain("HP", StarSpawnArLogic.Status(view));
        }

        [Test]
        public void CircleNumbersComeFromTheHostAndNeverSayEveryone()
        {
            foreach (int need in new[] { 0, 1, 2, 6 })
                StringAssert.Contains($"{need} needed", Status(Edit(StarSpawnHostFrames.AtCircle,
                    f => f["haunt"]["ritual"]["circle"]["required"] = need)));
            var held = View(StarSpawnHostFrames.MirrorReadyToBegin);
            Assert.AreEqual(2, held.circleRequired);
            StringAssert.Contains("2 holding, 2 needed", StarSpawnArLogic.Status(held));
            foreach (string json in new[] { StarSpawnHostFrames.AtCircle, StarSpawnHostFrames.Mirror, StarSpawnHostFrames.MirrorNoCircle })
                StringAssert.DoesNotContain("everyone else", Status(json).ToLowerInvariant());
        }

        [Test]
        public void LampCircleAndMirrorHolds()
        {
            AssertWire(StarSpawnArLogic.Hold(View(StarSpawnHostFrames.R2AtStar), false), "{'type':'beginLamp'}");
            var dark = View(StarSpawnHostFrames.DarkSky);
            Assert.IsTrue(StarSpawnArLogic.Hold(dark, false).IsNone);
            Assert.AreEqual("The sky is dark. Wait.", StarSpawnArLogic.HoldLabel(dark, false, null, out bool enabled));
            Assert.IsFalse(enabled);
            Assert.IsTrue(StarSpawnArLogic.Finish(View(StarSpawnHostFrames.LampHeld)).IsNone);
            var ready = View(StarSpawnHostFrames.LampReady);
            AssertWire(StarSpawnArLogic.Finish(ready), "{'type':'finishLamp','channelId':'" + ready.holdId + "'}");
            AssertWire(StarSpawnArLogic.Hold(View(StarSpawnHostFrames.AtCircle), false), "{'type':'beginCircle'}");

            var alone = View(StarSpawnHostFrames.MirrorNoCircle);
            string card = StarSpawnArLogic.NextCard(alone, null);
            Assert.IsNotNull(card);
            Assert.IsTrue(StarSpawnArLogic.Hold(alone, false, card).IsNone);
            Assert.AreEqual("Waiting for the circle: 2 needed", StarSpawnArLogic.HoldLabel(alone, false, card, out _));

            var speaker = View(StarSpawnHostFrames.MirrorReadyToBegin);
            card = StarSpawnArLogic.NextCard(speaker, null);
            Assert.IsTrue(StarSpawnArLogic.CanChooseCard(speaker, false));
            Assert.AreEqual("Choose a name first", StarSpawnArLogic.HoldLabel(speaker, false, null, out _));
            AssertWire(StarSpawnArLogic.Hold(speaker, false, card),
                "{'type':'beginMirror','cardId':'" + card + "','attemptId':'" + speaker.attemptId + "'}");

            Assert.IsTrue(StarSpawnArLogic.Finish(View(StarSpawnHostFrames.Mirror)).IsNone);
            var done = View(StarSpawnHostFrames.MirrorReady);
            AssertWire(StarSpawnArLogic.Finish(done),
                "{'type':'finishMirror','channelId':'" + done.holdId + "','attemptId':'" + done.attemptId + "'}");
            var cues = new List<string>();
            StarSpawnArLogic.Cues(done, View(StarSpawnHostFrames.Broken), cues);
            Assert.IsNotEmpty(cues);
        }

        [Test]
        public void GraceReusesTheCardAndASatOutSeatIsToldWhyButMayHoldTheCircle()
        {
            var grace = View(Edit(StarSpawnHostFrames.MirrorReadyToBegin, f =>
            {
                var rite = f["haunt"]["ritual"];
                rite["step"] = "mirror";
                rite["callerId"] = "p4";
                rite["cardId"] = "card-3";
                rite["graceRemainingMs"] = 4000;
            }));
            StringAssert.Contains("GRACE 4s", StarSpawnArLogic.Status(grace));
            Assert.AreEqual("card-3", (string)StarSpawnArLogic.Hold(grace, false, "card-1").ToWire()["cardId"]);

            var out_ = View(Edit(StarSpawnHostFrames.MirrorReadyToBegin, f => f["haunt"]["ritual"]["sitOutIds"] = new JArray("p4")));
            Assert.IsTrue(StarSpawnArLogic.Hold(out_, false, "card-1").IsNone);
            Assert.IsFalse(StarSpawnArLogic.CanChooseCard(out_, false));
            StringAssert.Contains("You sit out", StarSpawnArLogic.HoldLabel(out_, false, "card-1", out _));
            StringAssert.Contains("You may still hold the circle", StarSpawnArLogic.Status(out_));
            var circle = View(Edit(StarSpawnHostFrames.AtCircle, f => f["haunt"]["ritual"]["sitOutIds"] = new JArray("p1")));
            AssertWire(StarSpawnArLogic.Hold(circle, false), "{'type':'beginCircle'}");
        }

        [Test]
        public void ReleaseStopPauseOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(StarSpawnHostFrames.R2AtStar);
            var held = View(StarSpawnHostFrames.LampHeld);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(StarSpawnHostFrames.LampHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(StarSpawnHostFrames.LampHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<RiteHoldPress, RiteCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); }, // finger up, background and tracking pause all release
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = Press();
                press.Begin(StarSpawnArLogic.Hold(before, false), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                Assert.IsTrue(press.Held);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsTrue(press.Step(held, false, 5f).IsNone);
            }

            var paused = Press();
            paused.Begin(StarSpawnArLogic.Hold(before, false), before, 0f);
            paused.Step(held, false, 0.1f);
            Assert.IsTrue(paused.Step(held, false, 1f, hostPaused: true).IsNone, "a host freeze sends nothing");
            paused.Release();
            Assert.IsTrue(paused.Step(held, false, 2f, hostPaused: true).IsNone);
            AssertWire(paused.Step(held, false, 3f), cancel);

            var lapsed = Press();
            lapsed.Begin(StarSpawnArLogic.Hold(before, false), before, 0f);
            lapsed.Step(held, false, 0.1f);
            var gone = View(Edit(StarSpawnHostFrames.LampHeld, f => f["you"]["hold"] = null));
            StringAssert.Contains("Your hold broke", StarSpawnArLogic.BrokeText(held, gone));
            Assert.IsTrue(lapsed.Step(gone, false, 2f).IsNone);
            Assert.IsFalse(lapsed.Active);
            Assert.IsNull(StarSpawnArLogic.BrokeText(View(StarSpawnHostFrames.LampReady), View(StarSpawnHostFrames.LampLit)),
                "a lit lamp is not a broken hold");
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(StarSpawnHostFrames.AtCircle, f =>
            {
                f["players"][1]["downed"] = true;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(RiteAr.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void EveryRefusalIsExplained()
        {
            foreach (string code in new[]
            {
                "ALREADY_CHANNELLING", "ALREADY_COMPLETED", "COOLDOWN", "FORBIDDEN_NODE", "HAUNT_OVER", "HOLD_COOLDOWN",
                "HOLD_TOO_SHORT", "INVALID_COMMAND", "INVALID_PARTY", "ITEM_UNAVAILABLE", "NOT_ADJACENT", "NOT_AT_STAR",
                "NOT_CONNECTED", "NOT_DOWNED", "NOT_FOUND", "NOT_HOST", "NOT_STARTED", "NO_ACTIVE_REVIVE", "NO_CHARGE",
                "OUT_OF_RANGE", "PLAYER_DOWNED", "RITUAL_BLOCKED", "ROSTER_UNSETTLED", "SEATS_NOT_CONNECTED", "SKY_DARK",
                "SPEAKER_SITS_OUT", "STALE_ATTEMPT", "STAR_SPAWN_SUPPRESSED", "TOO_EARLY", "UNKNOWN_COMMAND", "UNKNOWN_NODE",
                "WRONG_NODE", "WRONG_PHASE", "BAD_COMMAND", "UNKNOWN_PLAYER", "STALE_GENERATION", "HOST_PAUSED", "STOPPED",
                "TRACKING_LOST", "INVALID_VOTE", "INTERNAL", "NO_ACTIVE_HOLD", "STALE_CHANNEL",
            })
                Assert.IsNotNull(StarSpawnArLogic.ErrorText(code), code);
        }

        [Test]
        public void OtherSeatsRoutingTextAndBands()
        {
            Assert.IsFalse(StarSpawnArLogic.Parse(JObject.Parse(StarSpawnHostFrames.Mirror), "p1", true).active);
            Assert.IsFalse(StarSpawnArLogic.Parse(JObject.Parse(StarSpawnHostFrames.Mirror), "p4", false).active);
            Assert.IsFalse(StarSpawnArLogic.Parse(null).active);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(StarSpawnHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsStarSpawnHaunt && view.IsWave13Haunt);
            Assert.IsFalse(view.IsLampHaunt);
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(view, 1f), "stillness is judged from the pose stream");
            foreach (string json in new[] { StarSpawnHostFrames.MirrorReady, StarSpawnHostFrames.ThreeAlignments, StarSpawnHostFrames.LampHeld })
                Wave15Layout.AssertFits(Status(json));
            Wave15Layout.AssertGrid(HauntArHudBands.StarSpawnHoldBand, HauntArHudBands.StarSpawnBossBand,
                HauntArHudBands.StarSpawnRescueBand, HauntArHudBands.StarSpawnStrikeBand, HauntArHudBands.StarSpawnDodgeBand,
                HauntArHudBands.StarSpawnCardBand);
        }

        private static RiteHoldPress Press() => new RiteHoldPress(
            (v, gated) => StarSpawnArLogic.Hold((StarSpawnArView)v, gated), v => StarSpawnArLogic.Finish((StarSpawnArView)v));
        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => StarSpawnArLogic.Status(View(json));
        private static string Status(JObject frame) => StarSpawnArLogic.Status(View(frame));
        private static StarSpawnArView View(string json) => View(JObject.Parse(json));
        private static StarSpawnArView View(JObject frame) => StarSpawnArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }

    internal static class Wave15Layout
    {
        /// <summary>A rough line count at the smallest banner font (14 on the 1080x1920 canvas: about 120 characters a line).</summary>
        public static void AssertFits(string text)
        {
            int lines = 0;
            foreach (string line in text.Split('\n')) lines += 1 + line.Length / 120;
            Assert.LessOrEqual(lines, 16, text);
        }

        public static void AssertGrid(params HudBand[] grid)
        {
            for (int i = 0; i < grid.Length; i++)
            {
                for (int j = i + 1; j < grid.Length; j++) Assert.IsFalse(grid[i].Intersects(grid[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(grid[i].Intersects(other), i + " vs " + other.yMin);
            }
        }
    }
}
#endif
