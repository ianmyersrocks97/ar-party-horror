#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H5-02 Smoke in the Lamp phone presenter. Frames come from <see cref="LampHostFrames"/> (real engine snapshots; three seats:
    /// p1 opens the lamp, p2 reads). A test that needs a state no recorded run reaches changes one field and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class LampArTests
    {
        [Test]
        public void MarkersFollowThePhaseAndNeverCarryAPrivateWord()
        {
            foreach (string json in new[] { LampHostFrames.Lobby, LampHostFrames.LobbySolo, LampHostFrames.Sealed })
                Assert.IsEmpty(Labels(View(json)));
            CollectionAssert.AreEqual(new[] { "THE SMOKE" }, Labels(View(LampHostFrames.R1)));
            CollectionAssert.AreEqual(new[] { "THE SMOKE", "Lamp", "Read here" }, Labels(View(LampHostFrames.R3Start)));
            CollectionAssert.Contains(Labels(View(Edit(LampHostFrames.R3Start,
                f => f["haunt"]["wish"]["lampOpen"] = true))), "Lamp open");
            CollectionAssert.Contains(Labels(View(Edit(LampHostFrames.R3Start,
                f => f["haunt"]["attacks"] = new JArray(new JObject { ["nodeIds"] = new JArray("hall") })))), "Lunge!");

            Action<JObject> pages = f => f["haunt"]["wish"]["pages"] = new JArray(
                new JObject { ["nodeId"] = "hall", ["surfacesInMs"] = 0, ["read"] = false },
                new JObject { ["nodeId"] = "mouth", ["surfacesInMs"] = 5000, ["read"] = false },
                new JObject { ["nodeId"] = "spine", ["surfacesInMs"] = 0, ["read"] = true });
            Assert.AreEqual(0, Labels(View(Edit(LampHostFrames.R3Start, pages))).FindAll(l => l == "Page").Count);
            Assert.AreEqual(1, Labels(View(Edit(LampHostFrames.R3Start, f =>
            {
                pages(f);
                f["haunt"]["soloNotice"] = "solo: hard";
            }))).FindAll(l => l == "Page").Count);

            // Alone nobody holds the lamp, so nothing points to it.
            CollectionAssert.DoesNotContain(Labels(View(Edit(LampHostFrames.R3Start,
                f => f["haunt"]["soloNotice"] = "solo: hard"))), "Lamp");

            var allowed = new[] { "THE SMOKE", "Lunge!", "Lamp", "Lamp open", "Read here", "Page" };
            foreach (string json in new[] { LampHostFrames.R1, LampHostFrames.PracticeDesk, LampHostFrames.PracticeLampNode,
                LampHostFrames.PracticeLampHeld, LampHostFrames.PracticeReady, LampHostFrames.R3Start, LampHostFrames.R3Lamp,
                LampHostFrames.R3Other, LampHostFrames.Reading, LampHostFrames.ReadingSeenByOther,
                LampHostFrames.TwistedVoiceSpent, LampHostFrames.Offered, LampHostFrames.OfferOther, LampHostFrames.TookSweet })
                CollectionAssert.IsSubsetOf(Labels(View(json)), allowed);
        }

        private static List<string> Labels(LampArView view)
        {
            var markers = new List<RiteMarker>();
            LampArLogic.Markers(view, markers);
            return markers.ConvertAll(m => m.label);
        }

        [Test]
        public void ParsesLobbyStagesAndTheWordLists()
        {
            StringAssert.Contains("Solo: hard", Status(LampHostFrames.LobbySolo));
            StringAssert.Contains("out-worded", Status(LampHostFrames.Lobby));
            StringAssert.Contains("STAGE 1", Status(LampHostFrames.R1));
            Assert.AreEqual(2, View(LampHostFrames.PracticeDesk).slots.Count);
            var real = View(LampHostFrames.R3Start);
            Assert.AreEqual(4, real.slots.Count);
            Assert.AreEqual(2, real.endings.Count);
            Assert.IsNotEmpty(real.traps);
            StringAssert.Contains("STAGE 3", LampArLogic.Status(real, new LampChoices()));
        }

        [Test]
        public void PrivateWordsOfferAndDraftStayWithTheirSeat()
        {
            var mine = View(LampHostFrames.R3Start);
            var open = new LampChoices { open = true };
            string panel = LampArLogic.Status(mine, open);
            StringAssert.StartsWith("PRIVATE", panel);
            foreach (var trap in mine.traps) StringAssert.Contains(trap.word, panel);
            string closed = LampArLogic.Status(mine, new LampChoices());
            var other = View(LampHostFrames.R3Other);
            string otherPanel = LampArLogic.Status(other, open);
            foreach (var trap in mine.traps)
            {
                StringAssert.DoesNotContain(trap.word, closed);
                if (!other.traps.Exists(t => t.word == trap.word)) StringAssert.DoesNotContain(trap.word, otherPanel);
            }

            var reading = View(LampHostFrames.Reading);
            Assert.AreEqual(4, reading.draft.Count);
            StringAssert.Contains("PRIVATE · you are reading: Let the Smoke " + reading.draft[0], LampArLogic.Status(reading, new LampChoices()));
            var watching = View(LampHostFrames.ReadingSeenByOther);
            Assert.IsEmpty(watching.draft);
            StringAssert.DoesNotContain("you are reading", LampArLogic.Status(watching, new LampChoices()));

            var offered = View(LampHostFrames.Offered);
            StringAssert.StartsWith("PRIVATE: Let me mend you.", LampArLogic.OfferLabel(offered));
            AssertWire(LampArLogic.TakeOffer(offered, false), "{'type':'takeOffer','offerId':'" + offered.offerId + "'}");
            var unasked = View(LampHostFrames.OfferOther);
            Assert.IsTrue(LampArLogic.TakeOffer(unasked, false).IsNone);
            StringAssert.DoesNotContain("mend", LampArLogic.Status(unasked, open));
            var cues = new List<string>();
            LampArLogic.Cues(View(LampHostFrames.R3Start), View(LampHostFrames.R3Start), cues);
            Assert.IsEmpty(cues);

            var took = View(LampHostFrames.TookSweet);
            Assert.AreEqual(1, took.sweet.Count);
            StringAssert.Contains("never use", LampArLogic.Status(took, open));

            Assert.IsFalse(LampArLogic.Parse(JObject.Parse(LampHostFrames.R3Start), "p3", true).active);
            Assert.IsFalse(LampArLogic.Parse(JObject.Parse(LampHostFrames.R3Start), "p2", false).active);
        }

        [Test]
        public void TheAnswerShowsOnlyOnceTheRunIsOverAndTheSmokeHasNoHealthOrStrike()
        {
            var early = View(Edit(LampHostFrames.R3Start, f => f["haunt"]["wish"]["answer"] = new JArray("zzz-secret")));
            Assert.IsEmpty(early.answer);
            StringAssert.DoesNotContain("zzz-secret", LampArLogic.Status(early, new LampChoices { open = true }));
            var over = View(LampHostFrames.Sealed);
            Assert.AreEqual(4, over.answer.Count);
            StringAssert.Contains("THE SMOKE IS SEALED\nThe safe words were: " + over.answer[0], LampArLogic.Status(over, new LampChoices()));
            var aimed = View(Edit(LampHostFrames.R3Start, f => f["haunt"]["strikeTargets"] = new JArray("smoke")));
            Assert.IsTrue(RiteAr.Strike(aimed, false, LampArLogic.BossId, false).IsNone);
            StringAssert.DoesNotContain("HP", LampArLogic.Status(early, new LampChoices()));
        }

        [Test]
        public void OpenReadAndFinish()
        {
            var lamp = View(LampHostFrames.R3Lamp);
            AssertWire(LampArLogic.Hold(lamp, false, new LampChoices()), "{'type':'beginOpen','attemptId':'wish-1'}");

            var desk = View(Edit(LampHostFrames.R3Start, f => f["haunt"]["wish"]["lampOpen"] = true));
            var picks = new LampChoices();
            Assert.AreEqual("Choose every word first", LampArLogic.HoldLabel(desk, false, picks, out _));
            for (int slot = 0; slot < 4; slot++) picks.Pick(desk, slot);
            Assert.IsFalse(picks.Complete(desk), "the ending is still to choose");
            picks.PickEnding(desk);
            var wire = LampArLogic.Hold(desk, false, picks).ToWire();
            Assert.AreEqual("beginWish", (string)wire["type"]);
            Assert.AreEqual("wish-1", (string)wire["attemptId"]);
            Assert.AreEqual("seal", (string)wire["ending"]);
            CollectionAssert.AreEqual(picks.words, wire["words"].ToObject<string[]>());
            var shut = View(LampHostFrames.R3Start);
            Assert.AreEqual("Waiting for the lamp to open", LampArLogic.HoldLabel(shut, false, picks, out _));

            var practice = View(Edit(LampHostFrames.PracticeDesk, f => f["haunt"]["wish"]["lampOpen"] = true));
            picks.Clear();
            picks.Pick(practice, 0);
            picks.Pick(practice, 1);
            var two = LampArLogic.Hold(practice, false, picks).ToWire();
            Assert.AreEqual(2, ((JArray)two["words"]).Count);
            Assert.IsNull(two["ending"]);

            Assert.IsTrue(LampArLogic.Finish(View(LampHostFrames.Reading)).IsNone);
            var ready = View(LampHostFrames.PracticeReady);
            AssertWire(LampArLogic.Finish(ready),
                "{'type':'finishWish','channelId':'" + ready.holdId + "','attemptId':'practice-1'}");
            Assert.IsTrue(LampArLogic.Finish(View(LampHostFrames.PracticeLampHeld)).IsNone, "a lamp hold has no finish");
        }

        [Test]
        public void ASpentVoiceIsToldAnotherHeroReadsAndTheTwistIsPublic()
        {
            var spent = View(LampHostFrames.TwistedVoiceSpent);
            Assert.IsTrue(spent.voiceSpent);
            Assert.AreEqual(1, spent.twisted);
            string status = LampArLogic.Status(spent, new LampChoices());
            StringAssert.Contains("Another hero must read this wish", status);
            StringAssert.Contains(spent.twistLine, status);
            var open = View(Edit(LampHostFrames.TwistedVoiceSpent, f =>
            {
                f["haunt"]["wish"]["lampOpen"] = true;
                f["you"]["holdReadyInMs"] = 0;
            }));
            var picks = new LampChoices();
            for (int slot = 0; slot < 4; slot++) picks.Pick(open, slot);
            picks.PickEnding(open);
            Assert.IsTrue(LampArLogic.Hold(open, false, picks).IsNone);
            Assert.AreEqual("Another hero must read this wish", LampArLogic.HoldLabel(open, false, picks, out _));
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheLampHold()
        {
            var before = View(LampHostFrames.PracticeLampNode);
            var held = View(LampHostFrames.PracticeLampHeld);
            var lost = View(Edit(LampHostFrames.PracticeLampHeld, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(LampHostFrames.PracticeLampHeld, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<RiteHoldPress, RiteCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f),
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new RiteHoldPress((v, gated) => LampArLogic.Hold((LampArView)v, gated, new LampChoices()),
                    v => LampArLogic.Finish((LampArView)v));
                press.Begin(LampArLogic.Hold(before, false, new LampChoices()), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                AssertWire(end(press), "{'type':'cancel','channelId':'" + held.holdId + "'}");
                Assert.IsTrue(press.Step(held, false, 5f).IsNone);
            }
            var gone = View(Edit(LampHostFrames.PracticeLampHeld, f => f["you"]["hold"] = null));
            StringAssert.Contains("You let go of the lamp", LampArLogic.BrokeText(held, gone));
        }

        [Test]
        public void ReviveStaysOfferedAndEveryRefusalIsExplained()
        {
            var view = View(Edit(LampHostFrames.R3Lamp, f =>
            {
                f["players"][1]["downed"] = true;
                f["players"][1]["nodeId"] = "hall";
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(RiteAr.Rescue(view, false), "{'type':'revive','targetId':'p2'}");
            foreach (string code in Refusals) Assert.IsNotNull(LampArLogic.ErrorText(code), code);
        }

        [Test]
        public void RoutingTextAndBands()
        {
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(LampHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsLampHaunt && view.IsWave13Haunt);
            Assert.IsFalse(view.IsStarSpawnHaunt);
            var full = View(Edit(LampHostFrames.TwistedVoiceSpent, f =>
            {
                var traps = new JArray();
                for (int i = 0; i < 12; i++)
                    traps.Add(new JObject { ["slot"] = i % 4, ["word"] = "to the place we name: this lamp" });
                f["you"]["notebook"]["traps"] = traps;
            }));
            Wave15Layout.AssertFits(LampArLogic.Status(full, new LampChoices { open = true }));
            Wave15Layout.AssertFits(LampArLogic.Status(full, new LampChoices()));
            Wave15Layout.AssertGrid(HauntArHudBands.LampHoldBand, HauntArHudBands.LampDodgeBand, HauntArHudBands.LampOfferBand,
                HauntArHudBands.LampStrikeBand, HauntArHudBands.LampRescueBand, HauntArHudBands.LampNotebookBand);
            Wave15Layout.AssertGrid(HauntArHudBands.LampHoldBand, HauntArHudBands.LampDodgeBand, HauntArHudBands.LampNotebookBand,
                HauntArHudBands.LampWord1Band, HauntArHudBands.LampWord2Band, HauntArHudBands.LampWord3Band,
                HauntArHudBands.LampWord4Band, HauntArHudBands.LampEndingBand);
        }

        /// <summary>The respect rule: none of the banned words may appear in this haunt's code, frames, tests or screens.</summary>
        [Test]
        public void TheRespectRuleHolds()
        {
            var banned = new Regex(string.Join("|", "dj" + "inn", "ji" + "nn", "gen" + "ie", "dem" + "on"), RegexOptions.IgnoreCase);
            string here = Path.GetDirectoryName(Here());
            string scripts = Path.Combine(here, "..", "..", "..", "Scripts", "Gameplay");
            foreach (string path in new[]
            {
                Path.Combine(scripts, "LampArPresenter.cs"), Path.Combine(scripts, "Wave15Rite.cs"),
                Path.Combine(here, "LampHostFrames.cs"), Here(),
            })
                Assert.IsFalse(banned.IsMatch(File.ReadAllText(path)), path);
            foreach (string code in Refusals) Assert.IsFalse(banned.IsMatch(LampArLogic.ErrorText(code)), code);
        }

        private static string Here([CallerFilePath] string path = null) => path;

        private static readonly string[] Refusals =
        {
            "ALREADY_CHANNELLING", "COOLDOWN", "FORBIDDEN_NODE", "HOLD_TOO_SHORT", "INVALID_COMMAND", "INVALID_PARTY",
            "ITEM_UNAVAILABLE", "LAMP_CLOSED", "LAMP_TAKEN", "NOT_ADJACENT", "NOT_CONNECTED", "NOT_DOWNED", "NOT_FOUND", "NOT_HOST",
            "NO_ACTIVE_REVIVE", "NO_CHARGE", "OFFER_STALE", "OUT_OF_RANGE", "PLAYER_DOWNED", "ROSTER_UNSETTLED",
            "SEATS_NOT_CONNECTED", "SMOKE_UNTOUCHABLE", "STALE_ATTEMPT", "TOO_EARLY", "UNKNOWN_COMMAND", "UNKNOWN_NODE",
            "UNKNOWN_WORD", "VOICE_SPENT", "WISH_TAKEN", "WRONG_NODE", "WRONG_PHASE", "BAD_COMMAND", "UNKNOWN_PLAYER",
            "STALE_GENERATION", "HOST_PAUSED", "STOPPED", "TRACKING_LOST", "INVALID_VOTE", "INTERNAL", "NO_ACTIVE_HOLD",
            "STALE_CHANNEL", "HOLD_COOLDOWN", "HAUNT_OVER",
        };

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => LampArLogic.Status(View(json), new LampChoices());
        private static LampArView View(string json) => View(JObject.Parse(json));
        private static LampArView View(JObject frame) => LampArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(RiteCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
