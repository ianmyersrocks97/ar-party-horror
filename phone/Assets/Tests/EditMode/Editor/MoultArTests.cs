#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>H3-03 Moult phone presenter. Frames come from <see cref="MoultHostFrames"/> (real engine snapshots, four seats).</summary>
    [TestFixture]
    public sealed class MoultArTests
    {
        [Test]
        public void TheSoloRuleIsShownBeforeStart()
        {
            StringAssert.Contains("SOLO: hard. No Taken and no vote", Status(MoultHostFrames.LobbySolo));
            StringAssert.Contains("secretly be the Taken", Status(MoultHostFrames.LobbyParty));
        }

        [Test]
        public void TheTakenIsOnlyInTheRolePanel()
        {
            var taken = View(MoultHostFrames.TakenView);
            var other = View(MoultHostFrames.VoteOpen);
            Assert.IsTrue(taken.taken);
            StringAssert.Contains("YOU ARE THE TAKEN", MoultArLogic.RoleText(taken));
            StringAssert.Contains("You are NOT the Taken", MoultArLogic.RoleText(other));
            StringAssert.Contains("is not the Taken", MoultArLogic.RoleText(View(MoultHostFrames.ClueHolder)));
            foreach (var view in new[] { taken, other })
            {
                string status = MoultArLogic.Status(view);
                StringAssert.DoesNotContain("YOU ARE THE TAKEN", status);
                StringAssert.DoesNotContain("is not the Taken", status);
            }
        }

        [Test]
        public void FreezingAndThawing()
        {
            var beamed = View(MoultHostFrames.Beamed);
            Assert.IsTrue(beamed.beamOnMe);
            Assert.IsNull(MoultArLogic.Dodge(beamed, false).ToWire());
            AssertWire(MoultArLogic.Dodge(View(MoultHostFrames.BeamClose), false), "{'type':'sidestep'}");
            var frozen = View(MoultHostFrames.Frozen);
            StringAssert.Contains("FROZEN", MoultArLogic.Status(frozen));
            Assert.IsNull(MoultArLogic.Strike(frozen, false, false).ToWire());
            var helper = View(MoultHostFrames.Thawer);
            AssertWire(MoultArLogic.Thaw(helper, false), "{'type':'beginThaw','targetId':'" + helper.thawTarget + "'}");
            Assert.IsNull(MoultArLogic.Finish(View(MoultHostFrames.Thawing)).ToWire());
            var ready = View(MoultHostFrames.ThawReady);
            AssertWire(MoultArLogic.Finish(ready), "{'type':'finishThaw','channelId':'" + ready.holdId + "'}");
        }

        [Test]
        public void EvidenceHoldTakesItsLengthFromTheHost()
        {
            AssertWire(MoultArLogic.Hold(View(MoultHostFrames.EvidenceHere), false), "{'type':'beginEvidence'}");
            var holding = View(MoultHostFrames.Collecting);
            Assert.Greater(holding.holdRemainingMs, 0);
            Assert.IsNull(MoultArLogic.Finish(holding).ToWire());
            var ready = View(MoultHostFrames.CollectReady);
            AssertWire(MoultArLogic.Finish(ready), "{'type':'finishEvidence','channelId':'" + ready.holdId + "'}");
        }

        [Test]
        public void VotingWrongNamesAndTheRosterWait()
        {
            var open = View(MoultHostFrames.VoteOpen);
            MoultArLogic.Choose(open, null);
            var vote = MoultArLogic.Vote(open, false);
            Assert.AreEqual("voteTaken", (string)vote.ToWire()["type"]);
            Assert.AreEqual(open.attemptId, (string)vote.ToWire()["attemptId"]);
            Assert.AreNotEqual(open.playerId, vote.id);
            var balloted = View(MoultHostFrames.Balloted);
            balloted.chosen = balloted.ballots[balloted.playerId];
            Assert.IsNull(MoultArLogic.Vote(balloted, false).ToWire(), "the same ballot is not sent twice");
            StringAssert.Contains("Split vote. A new vote can be called in", Status(MoultHostFrames.Split));
            StringAssert.Contains("Vote is waiting for the roster", Status(MoultHostFrames.VoteRoster));
            var wrong = View(MoultHostFrames.WrongName);
            Assert.AreEqual(1, wrong.tier);
            StringAssert.Contains("Wrong names 1/3", MoultArLogic.Status(wrong));
            StringAssert.Contains("extra evidence", MoultArLogic.Status(wrong));
            var cues = new List<string>();
            MoultArLogic.Cues(balloted, wrong, cues);
            CollectionAssert.Contains(cues, "Wrong name. One more piece of evidence appears and the beam grows");
        }

        [Test]
        public void TheTrueNameAtTheMirror()
        {
            StringAssert.Contains("was the Taken and is free", Status(MoultHostFrames.Named));
            var waiting = View(MoultHostFrames.MirrorWaiting);
            Assert.IsNull(MoultArLogic.Hold(waiting, false).ToWire());
            Assert.AreEqual("Stun the beast first", MoultArLogic.HoldLabel(waiting, false, out _));
            AssertWire(MoultArLogic.Hold(View(MoultHostFrames.MirrorReady), false), "{'type':'beginTrueName'}");
            var ready = View(MoultHostFrames.NameReady);
            AssertWire(MoultArLogic.Finish(ready), "{'type':'finishTrueName','channelId':'" + ready.holdId + "'}");
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var before = View(MoultHostFrames.EvidenceHere);
            var held = View(MoultHostFrames.Collecting);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(MoultHostFrames.Collecting, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(MoultHostFrames.Collecting, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<MoultHoldPress, MoultCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new MoultHoldPress();
                press.Begin(MoultArLogic.Hold(before, false), before, 0f);
                AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
        }

        [Test]
        public void ErrorCodesAreExplained()
        {
            foreach (string code in new[] { "INVALID_PARTY", "SEATS_NOT_CONNECTED", "PLAYER_FROZEN", "NO_EVIDENCE_HERE", "HOLD_COOLDOWN",
                "SOLO_NO_VOTE", "SELF_VOTE", "NAME_CLEARED", "UNKNOWN_PLAYER", "CANNOT_THAW_SELF", "NOT_FROZEN", "STALE_ATTEMPT",
                "RITUAL_BLOCKED", "HOLD_TOO_SHORT", "HOLD_INTERRUPTED", "NO_ACTIVE_HOLD", "BEAST_SUPPRESSED", "ALREADY_COMPLETED",
                "NOT_FOUND", "OUT_OF_RANGE", "COOLDOWN", "NO_CHARGE", "TOO_EARLY", "ALREADY_CHANNELLING", "NOT_DOWNED",
                "NOT_CONNECTED", "WRONG_NODE", "NOT_ADJACENT", "PLAYER_DOWNED", "WRONG_PHASE", "NO_ACTIVE_REVIVE" })
                Assert.IsNotNull(MoultArLogic.ErrorText(code), code);
        }

        [Test]
        public void RoutingAndBands()
        {
            Assert.IsFalse(MoultArLogic.Parse(JObject.Parse(MoultHostFrames.TakenView), "nobody", true).IsMoult);
            Assert.IsFalse(MoultArLogic.Parse(null).IsMoult);
            Assert.IsTrue(MinotaurClient.ParseSnapshot(JObject.Parse(MoultHostFrames.LobbySolo), 3, 0).IsMoultHaunt);
            var grid = new[]
            {
                HauntArHudBands.MoultHoldBand, HauntArHudBands.MoultBossBand, HauntArHudBands.MoultRescueBand,
                HauntArHudBands.MoultStrikeBand, HauntArHudBands.MoultDodgeBand, HauntArHudBands.MoultThawBand,
                HauntArHudBands.MoultRoleBand, HauntArHudBands.MoultVoteBand, HauntArHudBands.MoultNextBand,
            };
            for (int i = 0; i < grid.Length; i++)
            {
                for (int j = i + 1; j < grid.Length; j++) Assert.IsFalse(grid[i].Intersects(grid[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(grid[i].Intersects(other), i + " vs " + other.yMin);
            }
            Assert.IsFalse(HauntArHudBands.MoultRoleTextBand.Intersects(HauntArHudBands.MoultRoleBand));
        }

        [Test]
        public void AnUnsettledRosterKeepsTheNameHold()
        {
            Assert.AreEqual("Waiting for a missing player", MoultArLogic.ErrorText("ROSTER_UNSETTLED"));
            Assert.IsFalse(MoultArLogic.DropsHold("ROSTER_UNSETTLED"));
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static string Status(string json) => MoultArLogic.Status(View(json));
        private static MoultArView View(string json) => View(JObject.Parse(json));
        private static MoultArView View(JObject frame) => MoultArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(MoultCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
