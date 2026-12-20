#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class DemonAndTrollArTests
    {
        // =================================================================== Demon H5-01 Tests

        [Test]
        public void DemonParse_NullMalformedAndNonDemonSnapshotsReturnIsDemonFalse()
        {
            DemonBanishView fromNull = DemonBanishLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsDemon);
            Assert.IsNotNull(fromNull.demon);
            Assert.AreEqual(DemonBanishLogic.DefaultLoopholeNodeId, fromNull.demon.loopholeNodeId);
            Assert.AreEqual(DemonBanishLogic.DefaultCircleNodeId, fromNull.demon.circleNodeId);
            Assert.AreEqual(DemonBanishLogic.DefaultBanishNodeId, fromNull.demon.banishNodeId);

            DemonBanishView fromTroll = DemonBanishLogic.Parse(new JObject
            {
                ["scenarioId"] = "H9-03.troll-toll",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromTroll.IsDemon);

            DemonBanishView malformed = DemonBanishLogic.Parse(new JObject
            {
                ["scenarioId"] = 12,
                ["at"] = "bad",
                ["you"] = new JObject { ["id"] = 5, ["hp"] = "full", ["bargain"] = "nope" },
                ["haunt"] = new JObject { ["phase"] = 3, ["demon"] = new JObject { ["hp"] = "x", ["ritual"] = 7 } }
            });
            Assert.IsNotNull(malformed);
            Assert.IsFalse(malformed.IsDemon);
            Assert.IsNull(malformed.bargainOffer);
        }

        [Test]
        public void DemonParse_ReadsRitualReaperShieldAndAttacks()
        {
            DemonBanishView v = DemonBanishLogic.Parse(BuildDemonSnapshot("R3", "spine", ritualProgressMs: 1200));
            Assert.IsTrue(v.IsDemon);
            Assert.AreEqual("R3", v.phase);
            Assert.AreEqual("p1", v.myId);
            Assert.AreEqual("spine", v.myNodeId);
            Assert.IsTrue(v.demon.trueNameSpoken);
            Assert.IsNotNull(v.demon.ritual);
            Assert.AreEqual(1200, v.demon.ritual.progressMs);
            Assert.AreEqual(2000, v.demon.ritual.durationMs);
            Assert.AreEqual("p2", v.demon.reaperMarkedId);
            Assert.IsFalse(v.shieldUp);
            Assert.AreEqual(1, v.attacks.Count);
            Assert.AreEqual(1, v.strikeTargets.Count);
            Assert.AreEqual(0.6f, DemonBanishLogic.ComputeRitualProgress01(v), 0.001f);
            Assert.IsFalse(DemonBanishLogic.RitualProgressFull(v));
        }

        [Test]
        public void DemonBargain_OnlyTheRecipientParsesAndSeesTheOffer()
        {
            // Recipient: you.bargain.offer present.
            JObject recipient = BuildDemonSnapshot("R2", "spine");
            recipient["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = "o1", ["round"] = 2, ["textId"] = "t1", ["text"] = "Sign and live." },
                ["signed"] = false
            };
            DemonBanishView mine = DemonBanishLogic.Parse(recipient);
            Assert.IsTrue(DemonBanishLogic.HasPrivateBargainOffer(mine));
            Assert.IsTrue(DemonBanishLogic.ShouldShowPrivateBargainStrip(mine));
            Assert.AreEqual("Sign and live.", DemonBanishLogic.FormatPrivateBargainText(mine));

            // Another player's snapshot: the offer lives only on SOMEONE ELSE's block (players[], haunt, demon) and
            // must never surface; you.bargain.offer is null.
            JObject other = BuildDemonSnapshot("R2", "spine");
            other["you"]["bargain"] = new JObject { ["offer"] = null, ["signed"] = false };
            ((JObject)other["players"][1])["bargain"] = new JObject { ["offer"] = new JObject { ["offerId"] = "o9", ["text"] = "leak" } };
            ((JObject)other["haunt"])["bargain"] = new JObject { ["offer"] = new JObject { ["offerId"] = "o9", ["text"] = "leak" } };
            DemonBanishView theirs = DemonBanishLogic.Parse(other);
            Assert.IsNull(theirs.bargainOffer);
            Assert.IsFalse(DemonBanishLogic.HasPrivateBargainOffer(theirs));
            Assert.IsFalse(DemonBanishLogic.ShouldShowPrivateBargainStrip(theirs));
            Assert.AreEqual("", DemonBanishLogic.FormatPrivateBargainText(theirs));
            Assert.AreEqual("", DemonBanishLogic.FormatPrivateSignedCue(theirs));
            Assert.IsFalse(DemonBanishLogic.CanAnswerBargain(theirs, false));
        }

        [Test]
        public void DemonBargain_BannerNeverRevealsBargainOrContractState()
        {
            string[] phases = { "PREP", "R1", "BREATHER_1", "R2", "BREATHER_2", "R3" };
            for (int i = 0; i < phases.Length; i++)
            {
                DemonBanishView v = CreateBaseDemonView(phases[i], "hall");
                v.bargainOffer = new DemonBargainOffer { offerId = "o1", text = "secret" };
                v.bargainSigned = true;
                string banner = DemonBanishLogic.FormatStatusBanner(v).ToUpperInvariant();
                Assert.IsFalse(banner.Contains("BARGAIN"), banner);
                Assert.IsFalse(banner.Contains("CONTRACT"), banner);
                Assert.IsFalse(banner.Contains("PACT"), banner);
                Assert.IsFalse(banner.Contains("SECRET"), banner);
            }
        }

        [Test]
        public void DemonBargain_SignedCueIsOwnPhoneOnlyAndHiddenWhileAnOfferIsOpen()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            Assert.AreEqual("", DemonBanishLogic.FormatPrivateSignedCue(v));

            v.bargainSigned = true;
            Assert.IsFalse(string.IsNullOrEmpty(DemonBanishLogic.FormatPrivateSignedCue(v)));
            Assert.IsTrue(DemonBanishLogic.ShouldShowPrivateBargainStrip(v));

            v.bargainOffer = new DemonBargainOffer { offerId = "o2", text = "again" };
            Assert.AreEqual("", DemonBanishLogic.FormatPrivateSignedCue(v));
            Assert.IsTrue(DemonBanishLogic.HasPrivateBargainOffer(v));
        }

        [Test]
        public void DemonBargain_NotOfferedWhenDownedGatedOrOutsidePlayRounds()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            v.bargainOffer = new DemonBargainOffer { offerId = "o1", text = "x" };
            Assert.IsTrue(DemonBanishLogic.CanAnswerBargain(v, false));
            Assert.IsFalse(DemonBanishLogic.CanAnswerBargain(v, true));

            v.downed = true;
            Assert.IsFalse(DemonBanishLogic.HasPrivateBargainOffer(v));

            DemonBanishView lobby = CreateBaseDemonView("LOBBY", "hall");
            lobby.bargainOffer = new DemonBargainOffer { offerId = "o1", text = "x" };
            Assert.IsFalse(DemonBanishLogic.HasPrivateBargainOffer(lobby));
        }

        [Test]
        public void DemonQuickAction_PokeNeverSignsAndVolumeCanRefuse()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            v.bargainOffer = new DemonBargainOffer { offerId = "o1", text = "x" };
            Assert.AreEqual(DemonQuickActionKind.RaiseShield, DemonBanishLogic.ResolveQuickAction(v, false, includeBargainRefuse: false));
            Assert.AreEqual(DemonQuickActionKind.RefuseBargain, DemonBanishLogic.ResolveQuickAction(v, false, includeBargainRefuse: true));

            // The compact fallback pill never offers the bargain.
            DemonQuickActionKind pill;
            Assert.IsFalse(DemonBanishLogic.ShouldShowQuickFallbackPill(v, false, true, false, out pill));
            Assert.AreEqual(DemonQuickActionKind.None, pill);
        }

        [Test]
        public void DemonQuickAction_TrueNameWinsAtSpineInR3AndShieldNeedsReadyShield()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = false;
            Assert.IsTrue(DemonBanishLogic.CanSpeakTrueName(v, false));
            Assert.AreEqual(DemonQuickActionKind.SpeakTrueName, DemonBanishLogic.ResolveQuickAction(v, false, true));

            v.demon.trueNameSpoken = true;
            Assert.IsFalse(DemonBanishLogic.CanSpeakTrueName(v, false));
            Assert.AreEqual(DemonQuickActionKind.RaiseShield, DemonBanishLogic.ResolveQuickAction(v, false, false));

            v.shieldReadyInMs = 4000;
            Assert.IsFalse(DemonBanishLogic.CanRaiseShield(v, false));
            v.shieldReadyInMs = 0;
            v.shieldUp = true;
            Assert.IsFalse(DemonBanishLogic.CanRaiseShield(v, false));
        }

        [Test]
        public void DemonErrors_RitualBlockedIsNeutralAndNeverABeginHoldError()
        {
            Assert.IsTrue(DemonBanishLogic.IsRitualBlockedCode("RITUAL_BLOCKED"));
            Assert.IsFalse(DemonBanishLogic.IsRitualBlockedCode("CONTRACT_BINDING"));
            Assert.IsFalse(DemonBanishLogic.IsBeginHoldErrorCode("RITUAL_BLOCKED"));
            Assert.IsFalse(DemonBanishLogic.IsBeginHoldErrorCode(null));
            Assert.IsTrue(DemonBanishLogic.IsBeginHoldErrorCode("ALREADY_CHANNELLING"));
        }

        [Test]
        public void DemonLoophole_AutoDwellAtSpineNeedsMirrorAndIsHeldBackInR3UntilTrueName()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "spine");
            string itemId;
            Assert.IsFalse(DemonBanishLogic.CanAutoLoopholeAtSpine(v, false, out itemId), "no mirror carried");

            GiveMirror(v);
            Assert.IsTrue(DemonBanishLogic.CanAutoLoopholeAtSpine(v, false, out itemId));
            Assert.AreEqual("bagua-mirror", itemId);
            Assert.IsTrue(DemonBanishLogic.CarriesMirror(v));

            v.phase = "R3";
            v.demon.trueNameSpoken = false;
            Assert.IsFalse(DemonBanishLogic.CanAutoLoopholeAtSpine(v, false, out itemId));

            v.phase = "R2";
            v.myNodeId = "hall";
            Assert.IsFalse(DemonBanishLogic.CanAutoLoopholeAtSpine(v, false, out itemId));
        }

        [Test]
        public void DemonRitualTargets_BanishBeatsLoopholeUnlessPreferredAndCircleNeedsAnotherLivingPlayer()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = true;
            GiveMirror(v);

            string nodeId, itemId;
            Assert.AreEqual(DemonRitualTargetKind.Banish,
                DemonBanishLogic.ResolveEligibleRitualTarget(v, false, false, out nodeId, out itemId));
            Assert.AreEqual(DemonRitualTargetKind.Loophole,
                DemonBanishLogic.ResolveEligibleRitualTarget(v, false, true, out nodeId, out itemId));
            Assert.AreEqual("bagua-mirror", itemId);

            // Circle at hall: solo -> nothing, with a teammate -> Circle.
            DemonBanishView atHall = CreateBaseDemonView("R3", "hall");
            atHall.demon.trueNameSpoken = true;
            Assert.IsFalse(DemonBanishLogic.CanAutoCircleAtHall(atHall, false));
            atHall.players.Add(new DemonPlayerSummary("p2", "Two", "spine"));
            Assert.IsTrue(DemonBanishLogic.CanAutoCircleAtHall(atHall, false));
            Assert.AreEqual(DemonRitualTargetKind.Circle,
                DemonBanishLogic.ResolveEligibleRitualTarget(atHall, false, false, out nodeId, out itemId));
        }

        [Test]
        public void DemonAutoStep_BeginsOnGazeLockButNeverWhileAnotherChannelIsActive()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "spine");
            GiveMirror(v);
            GazeLockState locked = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 1f };

            DemonAutoRitualDecision begin = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, locked, 0f, false, null, null, 0f, 0f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.BeginLoophole, begin.action);
            Assert.AreEqual("bagua-mirror", begin.itemId);

            // Real engine shape: an active revive is published in haunt.revives[] (reviverId/targetId/remainingMs), NOT in you.hold.
            JObject snap = BuildDemonSnapshot("R2", "spine");
            AddRevive(snap, "p1", "p2");
            DemonBanishView busyView = DemonBanishLogic.Parse(snap);
            GiveMirror(busyView);
            Assert.IsNull(busyView.activeHold, "revives never appear in you.hold");
            Assert.IsTrue(DemonBanishLogic.IsReviving(busyView));
            Assert.IsTrue(DemonBanishLogic.IsBusyWithForeignChannel(busyView));
            DemonAutoRitualDecision busy = DemonBanishLogic.EvaluateAutoRitualStep(
                busyView, false, false, locked, 0f, false, null, null, 0f, 0f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.None, busy.action);
            Assert.IsTrue(DemonBanishLogic.FormatStatusBanner(busyView).Contains("BUSY"));
            Assert.AreEqual(DemonActionKind.None, DemonBanishLogic.ResolvePrimaryAction(busyView, false).kind);
        }

        [Test]
        public void DemonAutoStep_LoopholeAcksWithinLeaseThenFinishesAtTenSeconds()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "spine");
            GiveMirror(v);
            v.activeHold = new DemonHoldState("c1", DemonBanishLogic.HoldKindLoophole, "p1", "bagua-mirror", "spine", 0, 10000, 1500, 7000);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            DemonAutoRitualDecision ack = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 3f, 1f, 2f, false);
            Assert.AreEqual(DemonAutoRitualAction.SendHoldAck, ack.action);
            Assert.AreEqual("c1", ack.channelId);
            Assert.Less(DemonBanishLogic.HoldAckIntervalSeconds, 0.5f, "acks must beat the 1500 ms lease");

            DemonAutoRitualDecision finish = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 10.1f, 99f, 12f, false);
            Assert.AreEqual(DemonAutoRitualAction.FinishLoophole, finish.action);
        }

        [Test]
        public void DemonAutoStep_GazeLossBeyondGraceAndNodeExitCancelTheHold()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "spine");
            GiveMirror(v);
            v.activeHold = new DemonHoldState("c1", DemonBanishLogic.HoldKindLoophole, "p1", "bagua-mirror", "spine", 0, 10000, 1500, 7000);
            GazeLockState lost = new GazeLockState();

            DemonAutoRitualDecision brief = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, lost, 0.5f, true, DemonBanishLogic.HoldKindLoophole, "c1", 3f, 99f, 4f, false);
            Assert.AreNotEqual(DemonAutoRitualAction.CancelHold, brief.action, "a brief look-away is tolerated");

            DemonAutoRitualDecision away = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, lost, DemonBanishLogic.GazeLossGraceSeconds + 0.1f, true, DemonBanishLogic.HoldKindLoophole, "c1", 3f, 99f, 4f, false);
            Assert.AreEqual(DemonAutoRitualAction.CancelHold, away.action);
            Assert.IsTrue(away.sendServerCancel);

            v.myNodeId = "hall";
            DemonAutoRitualDecision exited = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, new GazeLockState { inRange = true, inCone = true, locked = true }, 0f, true,
                DemonBanishLogic.HoldKindLoophole, "c1", 3f, 99f, 4f, false);
            Assert.AreEqual(DemonAutoRitualAction.CancelHold, exited.action);
        }

        [Test]
        public void DemonTelegraphs_NoiseDashLaneAndSidestepCueAndReaperMark()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            v.attacks.Add(new DemonAttackState("a1", DemonBanishLogic.DashKind, "demon-1", "p2", 1800));
            Assert.IsTrue(DemonBanishLogic.TryGetNoiseDash(v, out DemonAttackState dash));
            Assert.AreEqual("p2", dash.targetId);
            Assert.IsFalse(DemonBanishLogic.HasIncomingAttack(v, out _), "dash is aimed at p2, not me");

            v.attacks.Add(new DemonAttackState("a2", DemonBanishLogic.DashKind, "demon-1", "p1", 900));
            Assert.IsTrue(DemonBanishLogic.HasIncomingAttack(v, out DemonAttackState mine));
            Assert.AreEqual("a2", mine.id);
            string cue = DemonBanishLogic.FormatSidestepCue(mine);
            StringAssert.Contains("NOISE DASH", cue);
            StringAssert.Contains("SIDESTEP", cue);

            Assert.IsFalse(DemonBanishLogic.IsMarkedByReaper(v));
            v.demon.reaperMarkedId = "p1";
            Assert.IsTrue(DemonBanishLogic.IsMarkedByReaper(v));
        }

        [Test]
        public void DemonCombat_StrikesImpsFirstThenDemonOnlyWhenListedAndNotSuppressed()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            v.enemies.Add(new DemonEnemyState("imp-1", "demon-imp", "hall", 10, true));
            v.strikeTargets.Add("demon");
            v.strikeTargets.Add("imp-1");

            Assert.IsTrue(DemonBanishLogic.ResolveHandsFreeCombatAction(v, false, out DemonCombatCommand cmd));
            Assert.AreEqual("imp-1", cmd.targetId);

            v.strikeTargets.Remove("imp-1");
            Assert.IsTrue(DemonBanishLogic.ResolveHandsFreeCombatAction(v, false, out cmd));
            Assert.AreEqual("demon", cmd.targetId);

            v.demon.suppressed = true;
            Assert.IsFalse(DemonBanishLogic.ResolveHandsFreeCombatAction(v, false, out _));

            DemonBanishView r1 = CreateBaseDemonView("R1", "hall");
            r1.strikeTargets.Add("demon");
            Assert.IsFalse(DemonBanishLogic.ResolveHandsFreeCombatAction(r1, false, out _), "the demon does not take part in R1");
        }

        // =================================================================== Troll H9-03 Tests

        [Test]
        public void TrollParse_NullMalformedAndNonTrollSnapshotsReturnIsTrollFalse()
        {
            TrollTollView fromNull = TrollTollLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.IsFalse(fromNull.IsTroll);
            Assert.AreEqual(TrollTollLogic.DefaultRiddleNodeId, fromNull.troll.riddle.nodeId);
            Assert.AreEqual(TrollTollLogic.DefaultCircuitNodeId, fromNull.troll.circuit.nodeId);
            Assert.AreEqual(TrollTollLogic.DefaultWardNodeId, fromNull.troll.toll.wardNodeId);
            Assert.AreEqual(TrollTollLogic.DefaultBridgeNodeId, fromNull.troll.toll.bridgeNodeId);

            TrollTollView fromDemon = TrollTollLogic.Parse(new JObject
            {
                ["scenarioId"] = "H5-01.demon-banish",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromDemon.IsTroll);

            TrollTollView malformed = TrollTollLogic.Parse(new JObject
            {
                ["scenarioId"] = 9,
                ["you"] = new JObject { ["stone"] = "yes", ["thawRemainingMs"] = "soon" },
                ["haunt"] = new JObject { ["phase"] = 1, ["troll"] = new JObject { ["riddle"] = 4, ["toll"] = "x" } }
            });
            Assert.IsNotNull(malformed);
            Assert.IsFalse(malformed.IsTroll);
            Assert.IsFalse(malformed.stone);
            Assert.AreEqual(-1, malformed.selfThawRemainingMs);
        }

        [Test]
        public void TrollRiddle_PartsStayFullyLockedBeforeR3()
        {
            TrollTollView r2 = TrollTollLogic.Parse(BuildTrollSnapshot("R2", "hall", riddleOpen: false));
            Assert.IsTrue(r2.IsTroll);
            Assert.AreEqual(3, r2.troll.riddle.parts.Count);
            for (int i = 0; i < r2.troll.riddle.parts.Count; i++)
            {
                Assert.AreEqual(0, r2.troll.riddle.parts[i].options.Count);
                Assert.AreEqual("", r2.troll.riddle.parts[i].prompt);
            }
            Assert.IsNull(TrollTollLogic.GetOpenRiddlePart(r2));
            Assert.IsFalse(TrollTollLogic.ShouldShowRiddleCards(r2));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(r2, false));
        }

        [Test]
        public void TrollRiddle_OpenPartMapsOptionsToAnswerRiddlePayloadInOrder()
        {
            TrollTollView v = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            TrollRiddlePart open = TrollTollLogic.GetOpenRiddlePart(v);
            Assert.IsNotNull(open);
            Assert.AreEqual(2, open.part);
            Assert.AreEqual(4, open.options.Count);
            Assert.AreEqual("Echo", open.options[0]);
            Assert.AreEqual("Shadow", open.options[1]);

            Assert.IsTrue(TrollTollLogic.TryBuildRiddleAnswer(v, 1, out int part, out int choice));
            Assert.AreEqual(2, part);
            Assert.AreEqual(1, choice);
            Assert.IsFalse(TrollTollLogic.TryBuildRiddleAnswer(v, 4, out _, out _));
            Assert.IsFalse(TrollTollLogic.TryBuildRiddleAnswer(v, -1, out _, out _));

            Assert.IsTrue(TrollTollLogic.ShouldShowRiddleCards(v));
            Assert.IsTrue(TrollTollLogic.CanAnswerRiddle(v, false));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(v, true), "gated");
        }

        [Test]
        public void TrollRiddle_CardsAreShownToEveryoneButOnlyTappableAtTheRiddleNode()
        {
            TrollTollView away = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "spine", riddleOpen: true));
            Assert.IsTrue(TrollTollLogic.ShouldShowRiddleCards(away));
            Assert.IsFalse(TrollTollLogic.AtRiddleNode(away));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(away, false));
        }

        [Test]
        public void TrollRiddle_SolvedPartsListedInOrderAndNothingOpenOnceComplete()
        {
            TrollTollView v = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            Assert.AreEqual("1) Stone", TrollTollLogic.FormatSolvedLedger(v));

            JObject done = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            JObject riddle = (JObject)done["haunt"]["troll"]["riddle"];
            riddle["complete"] = true;
            riddle["solvedParts"] = 3;
            riddle["parts"] = new JArray
            {
                new JObject { ["part"] = 1, ["status"] = "SOLVED", ["prompt"] = "p1", ["solvedBy"] = "p1", ["solvedWith"] = "Stone" },
                new JObject { ["part"] = 2, ["status"] = "SOLVED", ["prompt"] = "p2", ["solvedBy"] = "p2", ["solvedWith"] = "Shadow" },
                new JObject { ["part"] = 3, ["status"] = "SOLVED", ["prompt"] = "p3", ["solvedBy"] = "p1", ["solvedWith"] = "Bridge" }
            };
            TrollTollView complete = TrollTollLogic.Parse(done);
            Assert.AreEqual("1) Stone\n2) Shadow\n3) Bridge", TrollTollLogic.FormatSolvedLedger(complete));
            Assert.IsNull(TrollTollLogic.GetOpenRiddlePart(complete));
            Assert.IsFalse(TrollTollLogic.ShouldShowRiddleCards(complete));
        }

        [Test]
        public void TrollRiddle_CardTapNeedsTwoTapsOnTheSameCardWithinTheWindow()
        {
            RiddleCardTapState state = RiddleCardTapState.Cleared();
            Assert.IsFalse(TrollTollLogic.AdvanceCardTap(ref state, 2, 2, 10f, TrollTollLogic.RiddleTapWindowSeconds), "first tap arms");
            Assert.IsTrue(TrollTollLogic.IsCardArmed(state, 2, 11f, TrollTollLogic.RiddleTapWindowSeconds, out int armed));
            Assert.AreEqual(2, armed);

            Assert.IsFalse(TrollTollLogic.AdvanceCardTap(ref state, 3, 2, 11f, TrollTollLogic.RiddleTapWindowSeconds), "other card re-arms");
            Assert.IsTrue(TrollTollLogic.AdvanceCardTap(ref state, 3, 2, 12f, TrollTollLogic.RiddleTapWindowSeconds), "second tap confirms");
            Assert.AreEqual(-1, state.armedIndex);

            Assert.IsFalse(TrollTollLogic.AdvanceCardTap(ref state, 1, 2, 20f, TrollTollLogic.RiddleTapWindowSeconds));
            Assert.IsFalse(TrollTollLogic.AdvanceCardTap(ref state, 1, 2, 30f, TrollTollLogic.RiddleTapWindowSeconds), "expired window re-arms");
            Assert.IsFalse(TrollTollLogic.IsCardArmed(state, 3, 30.5f, TrollTollLogic.RiddleTapWindowSeconds, out _), "armed for another part");
        }

        [Test]
        public void TrollRiddle_QuickConfirmNeedsAnArmedCardAndAnAbleAnswerer()
        {
            TrollTollView v = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            Assert.AreEqual(TrollQuickActionKind.None, TrollTollLogic.ResolveQuickAction(v, false, cardArmed: false));
            Assert.AreEqual(TrollQuickActionKind.ConfirmRiddle, TrollTollLogic.ResolveQuickAction(v, false, cardArmed: true));

            TrollQuickActionKind pill;
            Assert.IsFalse(TrollTollLogic.ShouldShowQuickFallbackPill(v, false, true, true, true, out pill), "native volume bridge present");
            Assert.IsTrue(TrollTollLogic.ShouldShowQuickFallbackPill(v, false, true, false, true, out pill));
            Assert.AreEqual(TrollQuickActionKind.ConfirmRiddle, pill);

            v.stone = true;
            Assert.AreEqual(TrollQuickActionKind.None, TrollTollLogic.ResolveQuickAction(v, false, cardArmed: true));
        }

        [Test]
        public void TrollRiddle_RayHitsCardAndGridLayoutMatchesTwoColumns()
        {
            Vector3 center = new Vector3(0f, 1.5f, 2f);
            float dist;
            Assert.IsTrue(TrollTollLogic.RayHitsCard(Vector3.up * 1.5f, Vector3.forward, center, Vector3.right, Vector3.up, 0.24f, 0.095f, out dist));
            Assert.AreEqual(2f, dist, 0.001f);
            Assert.IsFalse(TrollTollLogic.RayHitsCard(Vector3.up * 1.5f + Vector3.right, Vector3.forward, center, Vector3.right, Vector3.up, 0.24f, 0.095f, out _));
            Assert.IsFalse(TrollTollLogic.RayHitsCard(Vector3.up * 1.5f, Vector3.back, center, Vector3.right, Vector3.up, 0.24f, 0.095f, out _), "behind the ray");

            Vector2 a = TrollTollLogic.GetCardGridOffset(0, 4, 0.48f, 0.19f, 0.04f);
            Vector2 b = TrollTollLogic.GetCardGridOffset(1, 4, 0.48f, 0.19f, 0.04f);
            Vector2 c = TrollTollLogic.GetCardGridOffset(2, 4, 0.48f, 0.19f, 0.04f);
            Assert.Less(a.x, b.x);
            Assert.AreEqual(a.x, c.x, 0.0001f);
            Assert.Greater(a.y, c.y);
        }

        [Test]
        public void TrollStone_SelfStoneParsesCountdownAndGatesEveryAction()
        {
            JObject snap = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            snap["you"]["stone"] = true;
            snap["you"]["thawRemainingMs"] = 7400;
            TrollTollView v = TrollTollLogic.Parse(snap);
            Assert.IsTrue(v.stone);
            Assert.AreEqual(7400, v.selfThawRemainingMs);
            StringAssert.Contains("THAWING IN 8s", TrollTollLogic.FormatSelfStoneCue(v));
            Assert.AreEqual(TrollTollLogic.FormatSelfStoneCue(v), TrollTollLogic.FormatStatusBanner(v));

            Assert.IsFalse(TrollTollLogic.CanAct(v, false));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(v, false));
            Assert.AreEqual(TrollActionKind.None, TrollTollLogic.ResolvePrimaryAction(v, false).kind);
            Assert.IsFalse(TrollTollLogic.ResolveHandsFreeCombatAction(v, false, out _));

            v.selfThawRemainingMs = -1;
            StringAssert.Contains("BLESS", TrollTollLogic.FormatSelfStoneCue(v));
        }

        [Test]
        public void TrollStone_SoloThawCountdownFallsBackToSharedBlockWhileStone()
        {
            JObject snap = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            snap["you"]["stone"] = true;
            ((JObject)snap["haunt"]["troll"])["soloThaw"] = new JObject { ["delayMs"] = 10000, ["used"] = false, ["remainingMs"] = 4000 };
            TrollTollView v = TrollTollLogic.Parse(snap);
            Assert.AreEqual(4000, v.selfThawRemainingMs);

            JObject notStone = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            ((JObject)notStone["haunt"]["troll"])["soloThaw"] = new JObject { ["delayMs"] = 10000, ["used"] = false, ["remainingMs"] = 4000 };
            Assert.AreEqual(-1, TrollTollLogic.Parse(notStone).selfThawRemainingMs);
            Assert.AreEqual("", TrollTollLogic.FormatSelfStoneCue(TrollTollLogic.Parse(notStone)));
        }

        [Test]
        public void TrollBless_NeedsCarriedStoneAndAStoneTeammateAtMyNode()
        {
            TrollTollView v = CreateBaseTrollView("R3", "mouth");
            v.players.Add(new TrollPlayerSummary("p2", "Two", "mouth", stone: true));
            string target, item;
            Assert.IsFalse(TrollTollLogic.TryFindBlessTarget(v, false, out target, out item), "no bless stone carried");

            GiveBlessStone(v);
            Assert.IsTrue(TrollTollLogic.TryFindBlessTarget(v, false, out target, out item));
            Assert.AreEqual("p2", target);
            Assert.AreEqual("bless-stone-01", item);
            Assert.AreEqual(TrollRitualTargetKind.Bless,
                TrollTollLogic.ResolveEligibleRitualTarget(v, false, out string nodeId, out string itemId, out string targetId));
            Assert.AreEqual("mouth", nodeId);
            Assert.AreEqual("p2", targetId);

            v.players[0] = new TrollPlayerSummary("p2", "Two", "spine", stone: true);
            Assert.IsFalse(TrollTollLogic.TryFindBlessTarget(v, false, out _, out _), "teammate is elsewhere");

            v.players[0] = new TrollPlayerSummary("p2", "Two", "mouth", stone: false);
            Assert.IsFalse(TrollTollLogic.TryFindBlessTarget(v, false, out _, out _), "teammate is not stone");
        }

        [Test]
        public void TrollBless_StoneTeammateOtherBlesserAlreadyOnThemIsSkipped()
        {
            TrollTollView v = CreateBaseTrollView("R3", "mouth");
            GiveBlessStone(v);
            v.players.Add(new TrollPlayerSummary("p2", "Two", "mouth", stone: true));
            v.holds.Add(new TrollHoldState("c5", TrollTollLogic.HoldKindBless, "p3", "p2", "bless-stone-02", "mouth", 0, 2000, 1500, 1000));
            Assert.IsTrue(TrollTollLogic.IsBlessInProgressOn(v, "p2"));
            Assert.IsFalse(TrollTollLogic.TryFindBlessTarget(v, false, out _, out _));
        }

        [TestCase(null)]
        [TestCase("")]
        [TestCase("   ")]
        public void TrollFinish_AwaitsTheServerChannelForTouchAndGaze(string channelId)
        {
            Assert.IsFalse(TrollTollLogic.CanSendFinish(channelId, false, 3f, 0f));
            var view = CreateBaseTrollView("R3", "corner-a");
            var gaze = new GazeLockState { inRange = true, inCone = true, locked = true };
            var decision = TrollTollLogic.EvaluateAutoRitualStep(
                view, false, false, gaze, 0f, true, TrollTollLogic.HoldKindCircuit, channelId, 3.1f, 1f, 4f, false);
            Assert.AreEqual(TrollAutoRitualAction.None, decision.action);
            Assert.IsTrue(TrollTollLogic.CanSendFinish("confirmed", false, 4f, 4f));
            Assert.IsFalse(TrollTollLogic.CanSendFinish("confirmed", true, 4f, 4f));
            Assert.IsFalse(TrollTollLogic.CanSendFinish("confirmed", false, 3.99f, 4f));
        }

        [Test]
        public void TrollCircuit_ThreeSecondAutoDwellAtCornerAndGnomeInterruptFeedback()
        {
            TrollTollView v = CreateBaseTrollView("R3", "corner-a");
            Assert.IsTrue(TrollTollLogic.CanAutoCircuit(v, false));
            Assert.AreEqual(TrollRitualTargetKind.Circuit,
                TrollTollLogic.ResolveEligibleRitualTarget(v, false, out string nodeId, out _, out _));
            Assert.AreEqual("corner-a", nodeId);

            GazeLockState locked = new GazeLockState { inRange = true, inCone = true, locked = true };
            Assert.AreEqual(TrollAutoRitualAction.BeginCircuit,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, false, null, null, 0f, 0f, 5f, false).action);

            v.activeHold = new TrollHoldState("c1", TrollTollLogic.HoldKindCircuit, "p1", "", "", "corner-a", 0, 3000, 1500, 500);
            Assert.AreEqual(TrollAutoRitualAction.FinishCircuit,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, true, TrollTollLogic.HoldKindCircuit, "c1", 3.05f, 99f, 9f, false).action);
            Assert.AreEqual(TrollAutoRitualAction.SendHoldAck,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, true, TrollTollLogic.HoldKindCircuit, "c1", 1.0f, 1f, 2f, false).action);

            // Gnome hit: the hold vanished unpowered and HP dropped.
            TrollTollView after = CreateBaseTrollView("R3", "corner-a");
            after.hp = 85;
            Assert.IsTrue(TrollTollLogic.DetectCircuitInterrupt(true, 100, after));
            Assert.IsFalse(TrollTollLogic.DetectCircuitInterrupt(false, 100, after), "was not holding");
            Assert.IsFalse(TrollTollLogic.DetectCircuitInterrupt(true, 85, after), "no damage taken");
            after.troll.circuit.powered = true;
            Assert.IsFalse(TrollTollLogic.DetectCircuitInterrupt(true, 100, after), "circuit completed instead");
        }

        [Test]
        public void TrollWard_SpineWardIsHeldByAnotherPlayerAndWaivedSolo()
        {
            TrollTollView v = CreateBaseTrollView("R3", "spine");
            v.troll.toll.ready = true;
            v.troll.riddle.complete = true;
            v.troll.circuit.powered = true;
            v.players.Add(new TrollPlayerSummary("p2", "Two", "tribute-door"));
            Assert.IsTrue(TrollTollLogic.CanAutoWard(v, false));
            Assert.AreEqual(TrollRitualTargetKind.Ward,
                TrollTollLogic.ResolveEligibleRitualTarget(v, false, out string nodeId, out _, out _));
            Assert.AreEqual("spine", nodeId);

            v.troll.toll.crossingHolderId = "p1";
            Assert.IsFalse(TrollTollLogic.CanAutoWard(v, false), "the crosser cannot also ward");
            v.troll.toll.crossingHolderId = "";

            v.troll.toll.wardHolderId = "p2";
            Assert.IsFalse(TrollTollLogic.CanAutoWard(v, false), "slot occupied");
            v.troll.toll.wardHolderId = "";

            v.troll.soloMode = true;
            Assert.IsFalse(TrollTollLogic.CanAutoWard(v, false), "solo waives the ward");
        }

        [Test]
        public void TrollCrossing_TwoSecondDwellAtTributeDoorOnlyWhenTollReadyAndFinishesOnProgress()
        {
            TrollTollView v = CreateBaseTrollView("R3", "tribute-door");
            Assert.IsFalse(TrollTollLogic.CanAutoCrossing(v, false), "toll not ready");

            v.troll.toll.ready = true;
            Assert.IsTrue(TrollTollLogic.CanAutoCrossing(v, false));
            Assert.AreEqual(TrollRitualTargetKind.Crossing,
                TrollTollLogic.ResolveEligibleRitualTarget(v, false, out string nodeId, out _, out _));
            Assert.AreEqual("tribute-door", nodeId);

            v.activeHold = new TrollHoldState("c2", TrollTollLogic.HoldKindCrossing, "p1", "", "", "tribute-door", 0, 2000, 1500, 1500);
            GazeLockState locked = new GazeLockState { inRange = true, inCone = true, locked = true };
            Assert.AreNotEqual(TrollAutoRitualAction.FinishCrossing,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, true, TrollTollLogic.HoldKindCrossing, "c2", 1f, 99f, 3f, false).action);

            v.troll.toll.crossingMs = 2000;
            Assert.IsTrue(TrollTollLogic.CrossingProgressFull(v));
            Assert.AreEqual(1f, TrollTollLogic.ComputeCrossingProgress01(v), 0.001f);
            Assert.AreEqual(TrollAutoRitualAction.FinishCrossing,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, true, TrollTollLogic.HoldKindCrossing, "c2", 1f, 99f, 3f, false).action);
        }

        [Test]
        public void TrollCrossing_PausedStateShowsInBannerWhenWardDrops()
        {
            TrollTollView v = CreateBaseTrollView("R3", "tribute-door");
            v.troll.riddle.complete = true;
            v.troll.circuit.powered = true;
            v.troll.toll.ready = true;
            v.troll.toll.paused = true;
            StringAssert.Contains("PAUSED", TrollTollLogic.FormatStatusBanner(v));
            v.troll.toll.paused = false;
            v.troll.toll.crossingActive = true;
            v.troll.toll.crossingMs = 1000;
            StringAssert.Contains("CROSSING", TrollTollLogic.FormatStatusBanner(v));
        }

        [Test]
        public void TrollAutoStep_NeverBeginsWhileAnotherChannelIsActiveAndShowsBusy()
        {
            TrollTollView v = CreateBaseTrollView("R3", "corner-a");
            GazeLockState locked = new GazeLockState { inRange = true, inCone = true, locked = true };
            Assert.AreEqual(TrollAutoRitualAction.BeginCircuit,
                TrollTollLogic.EvaluateAutoRitualStep(v, false, false, locked, 0f, false, null, null, 0f, 0f, 5f, false).action);

            // Real engine shape: an active revive is published in haunt.revives[], NOT in you.hold.
            JObject snap = BuildTrollSnapshot("R3", "corner-a", riddleOpen: false);
            AddRevive(snap, "p1", "p2");
            TrollTollView busy = TrollTollLogic.Parse(snap);
            Assert.IsNull(busy.activeHold, "revives never appear in you.hold");
            Assert.IsTrue(TrollTollLogic.IsReviving(busy));
            Assert.IsTrue(TrollTollLogic.IsBusyWithForeignChannel(busy));
            Assert.AreEqual(TrollAutoRitualAction.None,
                TrollTollLogic.EvaluateAutoRitualStep(busy, false, false, locked, 0f, false, null, null, 0f, 0f, 5f, false).action);
            StringAssert.Contains("BUSY", TrollTollLogic.FormatStatusBanner(busy));
            Assert.AreEqual(TrollActionKind.None, TrollTollLogic.ResolvePrimaryAction(busy, false).kind);
        }

        [Test]
        public void TrollAutoStep_GazeLossBeyondGraceCancelsAndLeaseAcksAreFasterThanLease()
        {
            Assert.Less(TrollTollLogic.HoldAckIntervalSeconds, 0.5f, "acks must beat the 1500 ms lease");
            TrollTollView v = CreateBaseTrollView("R3", "corner-a");
            v.activeHold = new TrollHoldState("c1", TrollTollLogic.HoldKindCircuit, "p1", "", "", "corner-a", 0, 3000, 1500, 2000);
            GazeLockState lost = new GazeLockState();
            TrollAutoRitualDecision d = TrollTollLogic.EvaluateAutoRitualStep(
                v, false, false, lost, TrollTollLogic.GazeLossGraceSeconds + 0.1f, true, TrollTollLogic.HoldKindCircuit, "c1", 1f, 99f, 2f, false);
            Assert.AreEqual(TrollAutoRitualAction.CancelHold, d.action);
            Assert.IsTrue(d.sendServerCancel);

            // Becoming stone mid-hold: the server already cancelled it, so do not send a second cancel.
            v.stone = true;
            TrollAutoRitualDecision stone = TrollTollLogic.EvaluateAutoRitualStep(
                v, false, false, new GazeLockState { inRange = true, inCone = true, locked = true }, 0f, true, TrollTollLogic.HoldKindCircuit, "c1", 1f, 99f, 2f, false);
            Assert.AreEqual(TrollAutoRitualAction.CancelHold, stone.action);
            Assert.IsFalse(stone.sendServerCancel);
        }

        [Test]
        public void TrollGnomes_CrouchedAmbushParsesAndSidestepCueNamesTheAttack()
        {
            JObject snap = BuildTrollSnapshot("R2", "hall", riddleOpen: false);
            ((JObject)snap["haunt"])["enemies"] = new JArray
            {
                new JObject { ["id"] = "g1", ["kind"] = "gnome", ["nodeId"] = "corner-a", ["health"] = 5, ["alive"] = true, ["crouched"] = true, ["harass"] = false },
                new JObject { ["id"] = "g2", ["kind"] = "gnome", ["nodeId"] = "mouth", ["health"] = 5, ["alive"] = true, ["crouched"] = false, ["harass"] = true }
            };
            ((JObject)snap["haunt"])["attacks"] = new JArray
            {
                new JObject { ["id"] = "a1", ["kind"] = "gnome-ambush", ["creatureId"] = "g1", ["targetId"] = "p1", ["hitInMs"] = 700 },
                new JObject { ["id"] = "a2", ["kind"] = "troll-club", ["creatureId"] = "troll", ["targetId"] = "p1", ["hitInMs"] = 1400 }
            };
            TrollTollView v = TrollTollLogic.Parse(snap);
            Assert.AreEqual(2, v.enemies.Count);
            Assert.IsTrue(v.enemies[0].crouched);
            Assert.IsTrue(v.enemies[1].harass);

            Assert.IsTrue(TrollTollLogic.HasIncomingAttack(v, out TrollAttackState soonest));
            Assert.AreEqual("a1", soonest.id);
            StringAssert.Contains("GNOME AMBUSH", TrollTollLogic.FormatSidestepCue(soonest));
            StringAssert.Contains("CLUB SMASH", TrollTollLogic.FormatSidestepCue(v.attacks[1]));
            StringAssert.Contains("SIDESTEP", TrollTollLogic.FormatStatusBanner(v) + TrollTollLogic.FormatSidestepCue(soonest));
        }

        [Test]
        public void TrollCombat_StrikesGnomesFirstThenTrollOnlyInR2R3WhenListedAndNotSuppressed()
        {
            TrollTollView v = CreateBaseTrollView("R2", "hall");
            v.enemies.Add(new TrollEnemyState("g1", "gnome", "hall", 5, true));
            v.strikeTargets.Add("troll");
            v.strikeTargets.Add("g1");
            Assert.IsTrue(TrollTollLogic.ResolveHandsFreeCombatAction(v, false, out TrollCombatCommand cmd));
            Assert.AreEqual("g1", cmd.targetId);

            v.strikeTargets.Remove("g1");
            Assert.IsTrue(TrollTollLogic.ResolveHandsFreeCombatAction(v, false, out cmd));
            Assert.AreEqual("troll", cmd.targetId);

            v.troll.suppressed = true;
            Assert.IsFalse(TrollTollLogic.ResolveHandsFreeCombatAction(v, false, out _));

            TrollTollView r1 = CreateBaseTrollView("R1", "hall");
            r1.strikeTargets.Add("troll");
            Assert.IsFalse(TrollTollLogic.ResolveHandsFreeCombatAction(r1, false, out _), "the troll does not attack or take hits in R1");
        }

        [Test]
        public void TrollOutcomes_PaidIsCompleteAndAllStoneIsFailed()
        {
            TrollTollView v = CreateBaseTrollView("R3", "tribute-door");
            Assert.IsFalse(TrollTollLogic.IsCompleted(v));
            v.troll.outcome = TrollTollLogic.TollPaidOutcomeWon;
            Assert.IsTrue(TrollTollLogic.IsCompleted(v));
            StringAssert.Contains("TOLL PAID", TrollTollLogic.FormatStatusBanner(v));

            v.troll.outcome = TrollTollLogic.AllStoneOutcomeFailed;
            Assert.IsTrue(TrollTollLogic.IsFailed(v));
            StringAssert.Contains("STONE", TrollTollLogic.FormatStatusBanner(v));
        }

        // =================================================================== Shared / world presenter

        [Test]
        public void MinotaurView_DemonAndTrollFlagsAreExactMutuallyExclusiveAndHideMinotaurOnlyVisuals()
        {
            var demon = new MinotaurView { scenarioId = "H5-01.demon-banish" };
            var troll = new MinotaurView { scenarioId = "H9-03.troll-toll" };
            Assert.IsTrue(demon.IsDemonHaunt);
            Assert.IsFalse(demon.IsTrollHaunt);
            Assert.IsTrue(troll.IsTrollHaunt);
            Assert.IsFalse(troll.IsDemonHaunt);
            Assert.IsTrue(demon.IsNonMinotaurHaunt);
            Assert.IsTrue(troll.IsNonMinotaurHaunt);
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(demon));
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(troll));

            string[] twelve =
            {
                "H6-01.dracula", "H3-01.the-queen", "H10-01.talos", "H8-01.golem-wipe", "H4-03.drowned-seal",
                "H0-03.humming-clown", "H6-03.werewolf-restraint", "H5-03.cerberus-gate", "H9-02.fairy-vote",
                "H5-01.demon-banish", "H9-03.troll-toll"
            };
            for (int i = 0; i < twelve.Length; i++)
            {
                var v = new MinotaurView { scenarioId = twelve[i] };
                int flagSum =
                    (v.IsDraculaHaunt ? 1 : 0) + (v.IsQueenHaunt ? 1 : 0) + (v.IsTalosHaunt ? 1 : 0) +
                    (v.IsGolemHaunt ? 1 : 0) + (v.IsDrownedHaunt ? 1 : 0) + (v.IsClownHaunt ? 1 : 0) +
                    (v.IsWerewolfHaunt ? 1 : 0) + (v.IsCerberusHaunt ? 1 : 0) + (v.IsFairyHaunt ? 1 : 0) +
                    (v.IsDemonHaunt ? 1 : 0) + (v.IsTrollHaunt ? 1 : 0);
                Assert.AreEqual(1, flagSum, "exactly one flag for " + twelve[i]);
                Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(v), twelve[i]);
            }

            var minotaur = new MinotaurView { scenarioId = "minotaur" };
            Assert.IsFalse(minotaur.IsDemonHaunt);
            Assert.IsFalse(minotaur.IsTrollHaunt);
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(minotaur));
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(null));

            Assert.IsTrue(new MinotaurView { scenarioId = "h5-01.DEMON-BANISH" }.IsDemonHaunt);
            Assert.IsTrue(new MinotaurView { scenarioId = "h9-03.TROLL-TOLL" }.IsTrollHaunt);
        }

        [Test]
        public void SoloPaths_DemonSoloNeedsNoCircleAndTrollSoloNeedsNoWard()
        {
            DemonBanishView d = CreateBaseDemonView("R3", "spine");
            d.demon.soloHard = true;
            d.demon.trueNameSpoken = true;
            Assert.IsTrue(DemonBanishLogic.CanAutoBanishAtSpine(d, false), "solo caller can banish alone");
            Assert.IsFalse(DemonBanishLogic.CanAutoCircleAtHall(d, false));

            TrollTollView t = CreateBaseTrollView("R3", "tribute-door");
            t.troll.soloMode = true;
            t.troll.toll.ready = true;
            t.troll.toll.wardRequired = false;
            t.troll.riddle.complete = true;
            t.troll.circuit.powered = true;
            Assert.IsTrue(TrollTollLogic.CanAutoCrossing(t, false), "solo crosses without a ward");
            StringAssert.Contains("2s", TrollTollLogic.FormatStatusBanner(t));
        }


        // =================================================================== Review fixes: busy / privacy / re-affirm / heartbeat

        [Test]
        public void DemonRevives_ParseFromHauntRevivesAndOnlyTheReviverIsBusy()
        {
            JObject snap = BuildDemonSnapshot("R3", "spine");
            AddRevive(snap, "p2", "p3");
            DemonBanishView other = DemonBanishLogic.Parse(snap);
            Assert.AreEqual(1, other.revives.Count);
            Assert.AreEqual("p2", other.revives[0].reviverId);
            Assert.AreEqual("p3", other.revives[0].targetId);
            Assert.AreEqual(1500, other.revives[0].remainingMs);
            Assert.IsFalse(DemonBanishLogic.IsReviving(other), "p2 revives, I am p1");
            Assert.IsFalse(DemonBanishLogic.HasActiveChannel(other));

            AddRevive(snap, "p1", "p3");
            Assert.IsTrue(DemonBanishLogic.IsReviving(DemonBanishLogic.Parse(snap)));
        }

        [Test]
        public void DemonRevive_BlocksLoopholeCircleAndBanishBeginsForTheReviver()
        {
            JObject snap = BuildDemonSnapshot("R3", "spine");
            AddRevive(snap, "p1", "p2");
            DemonBanishView v = DemonBanishLogic.Parse(snap);
            GiveMirror(v);
            Assert.IsTrue(v.demon.trueNameSpoken);
            string nodeId, itemId;
            Assert.AreEqual(DemonRitualTargetKind.None, DemonBanishLogic.ResolveEligibleRitualTarget(v, false, false, out nodeId, out itemId));
            Assert.AreEqual(DemonRitualTargetKind.None, DemonBanishLogic.ResolveEligibleRitualTarget(v, false, true, out nodeId, out itemId));
            Assert.AreEqual(DemonActionKind.None, DemonBanishLogic.ResolvePrimaryAction(v, false).kind);

            v.revives.Clear();
            Assert.AreEqual(DemonRitualTargetKind.Banish, DemonBanishLogic.ResolveEligibleRitualTarget(v, false, false, out nodeId, out itemId));
        }

        [Test]
        public void DemonHold_RealYouHoldShapeParsesAndIsNotForeign()
        {
            JObject snap = BuildDemonSnapshot("R2", "spine");
            snap["you"]["hold"] = new JObject
            {
                ["id"] = "hold-3", ["kind"] = "demon-loophole", ["itemId"] = "bagua-mirror", ["nodeId"] = "spine",
                ["startedAt"] = 1000, ["completeAt"] = 11000, ["leaseExpiresAt"] = 2500, ["remainingMs"] = 9000
            };
            DemonBanishView v = DemonBanishLogic.Parse(snap);
            Assert.IsNotNull(v.activeHold);
            Assert.AreEqual("hold-3", v.activeHold.id);
            Assert.AreEqual(DemonBanishLogic.HoldKindLoophole, v.activeHold.kind);
            Assert.AreEqual(9000, v.activeHold.remainingMs);
            Assert.IsTrue(DemonBanishLogic.HasActiveChannel(v));
            Assert.IsFalse(DemonBanishLogic.IsBusyWithForeignChannel(v), "my own demon hold is not a foreign channel");
        }

        [Test]
        public void DemonPrivacy_ForeignOrUnknownSeatSnapshotDropsTheWhisperAndSignedFlag()
        {
            JObject snap = BuildDemonSnapshot("R2", "spine");
            snap["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = "o1", ["round"] = 2, ["textId"] = "t1", ["text"] = "whisper" },
                ["signed"] = true
            };

            DemonBanishView mine = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(mine, "p1");
            Assert.IsTrue(DemonBanishLogic.IsOwnSeatView(mine, "p1"));
            Assert.IsTrue(DemonBanishLogic.HasPrivateBargainOffer(mine));
            Assert.IsTrue(mine.bargainSigned);

            string[] notMe = { "p2", "", null, "P1" };
            for (int i = 0; i < notMe.Length; i++)
            {
                DemonBanishView seen = DemonBanishLogic.Parse(snap);
                DemonBanishLogic.ScrubForeignPrivateState(seen, notMe[i]);
                Assert.IsFalse(DemonBanishLogic.IsOwnSeatView(seen, notMe[i]));
                Assert.IsNull(seen.bargainOffer);
                Assert.IsFalse(seen.bargainSigned);
                Assert.IsFalse(DemonBanishLogic.HasPrivateBargainOffer(seen));
                Assert.IsFalse(DemonBanishLogic.ShouldShowPrivateBargainStrip(seen));
                Assert.AreEqual("", DemonBanishLogic.FormatPrivateBargainText(seen));
                Assert.AreEqual("", DemonBanishLogic.FormatPrivateSignedCue(seen));
                Assert.IsFalse(DemonBanishLogic.CanAnswerBargain(seen, false));
            }
        }

        [Test]
        public void DemonPrivacy_ReconnectAsADifferentSeatNeverSeesThePreviousViewersWhisper()
        {
            JObject previousViewer = BuildDemonSnapshot("R2", "spine");
            previousViewer["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = "o7", ["round"] = 2, ["textId"] = "t", ["text"] = "for p1 only" },
                ["signed"] = false
            };

            // Seat p1 sees its own whisper.
            DemonBanishView first = DemonBanishLogic.Parse(previousViewer);
            DemonBanishLogic.ScrubForeignPrivateState(first, "p1");
            Assert.AreEqual("for p1 only", DemonBanishLogic.FormatPrivateBargainText(first));

            // The client reconnects as seat p4 and re-evaluates the stale cached snapshot before any new snapshot arrives.
            DemonBanishView replay = DemonBanishLogic.Parse(previousViewer);
            DemonBanishLogic.ScrubForeignPrivateState(replay, "p4");
            Assert.AreEqual("", DemonBanishLogic.FormatPrivateBargainText(replay));
            Assert.IsFalse(DemonBanishLogic.ShouldShowPrivateBargainStrip(replay));
            Assert.AreEqual(DemonQuickActionKind.RaiseShield,
                DemonBanishLogic.ResolveQuickAction(replay, false, includeBargainRefuse: true), "no refuse for someone else's offer");
        }

        [Test]
        public void DemonReaffirm_NeedsReformReSendsBeginCircleForACurrentCircleHolder()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "hall");
            v.demon.trueNameSpoken = true;
            v.players.Add(new DemonPlayerSummary("p2", "Two", "spine"));
            v.demon.ritual = new DemonRitualState { callerId = "p2", progressMs = 700, needsReform = true, paused = true, breaks = 1 };
            v.activeHold = new DemonHoldState("c4", DemonBanishLogic.HoldKindCircle, "p1", "", "hall", 0, 99999, 1500, 90000);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            Assert.IsTrue(DemonBanishLogic.NeedsRitualReaffirm(v, DemonBanishLogic.HoldKindCircle));

            // The scheduled holdAck ALWAYS goes first (only holdAck extends the lease), reform or not.
            DemonAutoRitualDecision due = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindCircle, "c4", 2f, 1f, 2f, false);
            Assert.AreEqual(DemonAutoRitualAction.SendHoldAck, due.action, "needsReform must not replace the heartbeat");
            Assert.AreEqual("c4", due.channelId);

            // Between beats the re-form goes out as a separate one-shot request.
            DemonAutoRitualDecision d = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindCircle, "c4", 2f, 5f, 2f, false);
            Assert.AreEqual(DemonAutoRitualAction.ReaffirmCircle, d.action);
            Assert.AreEqual("c4", d.channelId);

            // Already requested for this snapshot (no fresh snapshot yet): nothing more is sent.
            DemonAutoRitualDecision spent = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindCircle, "c4", 2f, 5f, 2f, false, reformRequestAllowed: false);
            Assert.AreEqual(DemonAutoRitualAction.None, spent.action);

            v.demon.ritual.needsReform = false;
            DemonAutoRitualDecision ack = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindCircle, "c4", 2f, 1f, 2f, false);
            Assert.AreEqual(DemonAutoRitualAction.SendHoldAck, ack.action, "healthy circle only heartbeats");
        }

        [Test]
        public void DemonReaffirm_CallerResendsBeginBanishAndNeverFinishesWhileThePartyMustReform()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = true;
            v.demon.ritual = new DemonRitualState { callerId = "p1", progressMs = 2000, durationMs = 2000, needsReform = true, paused = true };
            v.activeHold = new DemonHoldState("c8", DemonBanishLogic.HoldKindBanish, "p1", "", "spine", 0, 2000, 1500, 0);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            DemonAutoRitualDecision beat = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindBanish, "c8", 3f, 1f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.SendHoldAck, beat.action, "RITUAL_PAUSED finish would only burn the blocked streak; the beat keeps the lease");

            DemonAutoRitualDecision d = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindBanish, "c8", 3f, 9f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.ReaffirmBanish, d.action, "one-shot re-form between beats");

            v.demon.ritual.needsReform = false;
            v.demon.ritual.paused = false;
            v.demon.ritual.circleFormed = true;
            DemonAutoRitualDecision finish = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindBanish, "c8", 3f, 1f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.FinishBanish, finish.action);
        }

        [Test]
        public void DemonReaffirm_OnlyInR3AndOnlyForCircleOrBanishHolds()
        {
            DemonBanishView v = CreateBaseDemonView("R2", "hall");
            v.demon.ritual = new DemonRitualState { needsReform = true };
            Assert.IsFalse(DemonBanishLogic.NeedsRitualReaffirm(v, DemonBanishLogic.HoldKindCircle), "not R3");
            v.phase = "R3";
            Assert.IsTrue(DemonBanishLogic.NeedsRitualReaffirm(v, DemonBanishLogic.HoldKindBanish));
            Assert.IsFalse(DemonBanishLogic.NeedsRitualReaffirm(v, DemonBanishLogic.HoldKindLoophole));
            v.demon.ritual = null;
            Assert.IsFalse(DemonBanishLogic.NeedsRitualReaffirm(v, DemonBanishLogic.HoldKindCircle));
        }

        [Test]
        public void DemonHeartbeat_AcksOnlyWhenDueAndBeatTheLeaseAndStopWhenGated()
        {
            Assert.AreEqual(0.4f, DemonBanishLogic.HoldAckIntervalSeconds, 0.0001f);
            Assert.Less(DemonBanishLogic.HoldAckIntervalSeconds, 0.5f);

            DemonBanishView v = CreateBaseDemonView("R2", "spine");
            GiveMirror(v);
            v.activeHold = new DemonHoldState("c1", DemonBanishLogic.HoldKindLoophole, "p1", "bagua-mirror", "spine", 0, 10000, 1500, 7000);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            Assert.AreEqual(DemonAutoRitualAction.None, DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 1f, 3.0f, 2.9f, false).action, "not due");
            Assert.AreEqual(DemonAutoRitualAction.SendHoldAck, DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 1f, 3.0f, 3.0f, false).action, "due");

            // Lost tracking / host pause = actionsGated: cancel and let the lease lapse (no further acks).
            DemonAutoRitualDecision gated = DemonBanishLogic.EvaluateAutoRitualStep(
                v, true, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 1f, 0f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.CancelHold, gated.action);

            // Downed: the server already dropped the hold, so no cancel is sent.
            v.downed = true;
            DemonAutoRitualDecision down = DemonBanishLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, DemonBanishLogic.HoldKindLoophole, "c1", 1f, 0f, 5f, false);
            Assert.AreEqual(DemonAutoRitualAction.CancelHold, down.action);
            Assert.IsFalse(down.sendServerCancel);
        }

        [Test]
        public void DemonYield_HonoursTheMirrorWaiverAndStillNeedsAMirrorOtherwise()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = true;
            Assert.IsFalse(DemonBanishLogic.CanYieldToLoophole(v), "mirror required and none carried");

            v.demon.loopholeMirrorRequired = false;
            Assert.IsTrue(DemonBanishLogic.CanYieldToLoophole(v), "waiver: no mirror needed");

            v.demon.loopholeMirrorRequired = true;
            GiveMirror(v);
            Assert.IsTrue(DemonBanishLogic.CanYieldToLoophole(v));

            v.loopholeInProgressByOther = true;
            Assert.IsFalse(DemonBanishLogic.CanYieldToLoophole(v), "someone else already holds the loophole");
        }

        [Test]
        public void TrollRevives_ParseFromHauntRevivesAndBlockAnswerBlessAndBegin()
        {
            JObject snap = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            AddRevive(snap, "p2", "p3");
            TrollTollView other = TrollTollLogic.Parse(snap);
            Assert.AreEqual(1, other.revives.Count);
            Assert.AreEqual("p2", other.revives[0].reviverId);
            Assert.IsFalse(TrollTollLogic.IsReviving(other));
            Assert.IsTrue(TrollTollLogic.CanAnswerRiddle(other, false), "someone else reviving does not block me");

            AddRevive(snap, "p1", "p3");
            TrollTollView mine = TrollTollLogic.Parse(snap);
            Assert.IsTrue(TrollTollLogic.IsReviving(mine));
            Assert.IsTrue(TrollTollLogic.HasActiveChannel(mine));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(mine, false), "answerRiddle would return ALREADY_CHANNELLING");
            Assert.AreEqual(TrollQuickActionKind.None, TrollTollLogic.ResolveQuickAction(mine, false, cardArmed: true));

            GiveBlessStone(mine);
            mine.players.Add(new TrollPlayerSummary("p3", "Three", "hall", stone: true));
            Assert.AreEqual(TrollRitualTargetKind.None,
                TrollTollLogic.ResolveEligibleRitualTarget(mine, false, out _, out _, out _), "no bless while reviving");
        }

        [Test]
        public void TrollRiddle_AnswerIsBlockedWhileRunningAnyOfMyOwnHolds()
        {
            TrollTollView v = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            Assert.IsTrue(TrollTollLogic.CanAnswerRiddle(v, false));
            string[] kinds =
            {
                TrollTollLogic.HoldKindBless, TrollTollLogic.HoldKindCircuit, TrollTollLogic.HoldKindCrossing, TrollTollLogic.HoldKindWard
            };
            for (int i = 0; i < kinds.Length; i++)
            {
                v.activeHold = new TrollHoldState("c" + i, kinds[i], "p1", "", "", "hall", 0, 3000, 1500, 1000);
                Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(v, false), kinds[i]);
                Assert.AreEqual(TrollQuickActionKind.None, TrollTollLogic.ResolveQuickAction(v, false, cardArmed: true), kinds[i]);
            }
        }

        [Test]
        public void TrollHold_RealYouHoldShapeParsesBlessTargetAndKind()
        {
            JObject snap = BuildTrollSnapshot("R3", "mouth", riddleOpen: false);
            snap["you"]["hold"] = new JObject
            {
                ["id"] = "hold-9", ["kind"] = "troll-bless", ["itemId"] = "bless-stone-01", ["targetId"] = "p2", ["nodeId"] = "mouth",
                ["startedAt"] = 1000, ["completeAt"] = 3000, ["leaseExpiresAt"] = 2500, ["remainingMs"] = 1200
            };
            TrollTollView v = TrollTollLogic.Parse(snap);
            Assert.IsNotNull(v.activeHold);
            Assert.AreEqual(TrollTollLogic.HoldKindBless, v.activeHold.kind);
            Assert.AreEqual("p2", v.activeHold.targetId);
            Assert.IsTrue(TrollTollLogic.HasActiveChannel(v));
            Assert.IsFalse(TrollTollLogic.IsBusyWithForeignChannel(v));
        }

        [Test]
        public void TrollHeartbeat_EveryHoldKindAcksWhenDueAndTheWardNeverFinishes()
        {
            Assert.AreEqual(0.4f, TrollTollLogic.HoldAckIntervalSeconds, 0.0001f);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            TrollTollView ward = CreateBaseTrollView("R3", "spine");
            ward.troll.toll.ready = true;
            ward.players.Add(new TrollPlayerSummary("p2", "Two", "tribute-door"));
            ward.activeHold = new TrollHoldState("w1", TrollTollLogic.HoldKindWard, "p1", "", "", "spine", 0, 60000, 1500, 60000);
            Assert.AreEqual(TrollAutoRitualAction.None, TrollTollLogic.EvaluateAutoRitualStep(
                ward, false, false, steady, 0f, true, TrollTollLogic.HoldKindWard, "w1", 30f, 9f, 8f, false).action, "ward: not due, never finishes");
            Assert.AreEqual(TrollAutoRitualAction.SendHoldAck, TrollTollLogic.EvaluateAutoRitualStep(
                ward, false, false, steady, 0f, true, TrollTollLogic.HoldKindWard, "w1", 30f, 8f, 8f, false).action);

            TrollTollView bless = CreateBaseTrollView("R3", "mouth");
            GiveBlessStone(bless);
            bless.players.Add(new TrollPlayerSummary("p2", "Two", "mouth", stone: true));
            bless.activeHold = new TrollHoldState("b1", TrollTollLogic.HoldKindBless, "p1", "p2", "bless-stone-01", "mouth", 0, 2000, 1500, 1500);
            Assert.AreEqual(TrollAutoRitualAction.SendHoldAck, TrollTollLogic.EvaluateAutoRitualStep(
                bless, false, false, steady, 0f, true, TrollTollLogic.HoldKindBless, "b1", 0.5f, 0.4f, 0.5f, false).action);
            Assert.AreEqual(TrollAutoRitualAction.FinishBless, TrollTollLogic.EvaluateAutoRitualStep(
                bless, false, false, steady, 0f, true, TrollTollLogic.HoldKindBless, "b1", 2.05f, 99f, 3f, false).action);
        }

        [Test]
        public void TrollHeartbeat_GatedTrackingLossCancelsAndStonedHolderSendsNoCancel()
        {
            TrollTollView v = CreateBaseTrollView("R3", "corner-a");
            v.activeHold = new TrollHoldState("c1", TrollTollLogic.HoldKindCircuit, "p1", "", "", "corner-a", 0, 3000, 1500, 2000);
            GazeLockState steady = new GazeLockState { inRange = true, inCone = true, locked = true };

            TrollAutoRitualDecision gated = TrollTollLogic.EvaluateAutoRitualStep(
                v, true, false, steady, 0f, true, TrollTollLogic.HoldKindCircuit, "c1", 1f, 0f, 2f, false);
            Assert.AreEqual(TrollAutoRitualAction.CancelHold, gated.action);

            v.stone = true;
            TrollAutoRitualDecision stone = TrollTollLogic.EvaluateAutoRitualStep(
                v, false, false, steady, 0f, true, TrollTollLogic.HoldKindCircuit, "c1", 1f, 0f, 2f, false);
            Assert.AreEqual(TrollAutoRitualAction.CancelHold, stone.action);
            Assert.IsFalse(stone.sendServerCancel);
        }

        [Test]
        public void TrollStone_PublicPlayersStoneFlagParsesAndStoneIsNotDowned()
        {
            JObject snap = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            ((JObject)snap["players"][1])["stone"] = true;
            ((JObject)snap["players"][1])["downed"] = false;
            TrollTollView v = TrollTollLogic.Parse(snap);
            Assert.IsTrue(TrollTollLogic.IsStonePlayer(v, "p2"));
            Assert.IsFalse(v.players[1].downed, "the server keeps downed=false for stone players");
            Assert.IsFalse(v.stone);
        }

        // =================================================================== Helpers

        private static DemonBanishView CreateBaseDemonView(string phase, string myNodeId)
        {
            var v = new DemonBanishView
            {
                scenarioId = DemonBanishLogic.DemonScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                demon = new DemonBossState
                {
                    hp = 200,
                    maxHp = 200,
                    trueNameSpoken = false,
                    loopholeNodeId = "spine",
                    circleNodeId = "hall",
                    banishNodeId = "spine",
                    loopholeMirrorRequired = true
                }
            };
            return v;
        }

        private static void GiveMirror(DemonBanishView v)
        {
            v.items.Add(new DemonItemState("bagua-mirror", "BAGUA_MIRROR", "Bagua Mirror", "CARRIED", "", v.myId, 1, false));
            v.inventory.Add("bagua-mirror");
        }

        private static TrollTollView CreateBaseTrollView(string phase, string myNodeId)
        {
            var v = new TrollTollView
            {
                scenarioId = TrollTollLogic.TrollScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                stone = false,
                troll = new TrollBossState { hp = 300, maxHp = 300 }
            };
            return v;
        }

        private static void GiveBlessStone(TrollTollView v)
        {
            v.items.Add(new TrollItemState("bless-stone-01", TrollTollLogic.BlessStoneTypeId, "Bless Stone", "CARRIED", "", v.myId, 1, false));
            v.inventory.Add("bless-stone-01");
        }

        /// <summary>Appends one entry in the engines' real <c>haunt.revives[]</c> shape (reviverId / targetId / remainingMs).</summary>
        private static void AddRevive(JObject snap, string reviverId, string targetId)
        {
            JObject haunt = (JObject)snap["haunt"];
            JArray revives = haunt["revives"] as JArray;
            if (revives == null)
            {
                revives = new JArray();
                haunt["revives"] = revives;
            }
            revives.Add(new JObject { ["reviverId"] = reviverId, ["targetId"] = targetId, ["remainingMs"] = 1500 });
        }

        private static JObject BuildDemonSnapshot(string phase, string myNodeId, int ritualProgressMs = 0)
        {
            return new JObject
            {
                ["scenarioId"] = DemonBanishLogic.DemonScenarioId,
                ["at"] = 1000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = myNodeId,
                    ["hp"] = 100,
                    ["sanity"] = 100,
                    ["downed"] = false,
                    ["inventory"] = new JArray(),
                    ["shield"] = new JObject { ["up"] = false, ["remainingMs"] = 0, ["readyInMs"] = 0 },
                    ["bargain"] = new JObject { ["offer"] = null, ["signed"] = false }
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "One", ["nodeId"] = myNodeId },
                    new JObject { ["id"] = "p2", ["name"] = "Two", ["nodeId"] = "hall" }
                },
                ["demon"] = new JObject { ["nodeId"] = "hall", ["state"] = "idle" },
                ["haunt"] = new JObject
                {
                    ["phase"] = phase,
                    ["demon"] = new JObject
                    {
                        ["hp"] = 200,
                        ["maxHp"] = 200,
                        ["trueNameSpoken"] = true,
                        ["noisePings"] = 1,
                        ["noisePingsToDash"] = 3,
                        ["ritual"] = new JObject { ["callerId"] = "p1", ["progressMs"] = ritualProgressMs, ["durationMs"] = 2000, ["paused"] = false },
                        ["reaper"] = new JObject { ["markedId"] = "p2", ["tags"] = 1, ["maxTags"] = 3 }
                    },
                    ["attacks"] = new JArray
                    {
                        new JObject { ["id"] = "a1", ["kind"] = "demon-dash", ["creatureId"] = "demon", ["targetId"] = "p2", ["hitInMs"] = 1500 }
                    },
                    ["strikeTargets"] = new JArray { "demon" },
                    ["revives"] = new JArray()
                }
            };
        }

        private static JObject BuildTrollSnapshot(string phase, string myNodeId, bool riddleOpen)
        {
            JArray parts;
            if (riddleOpen)
            {
                parts = new JArray
                {
                    new JObject { ["part"] = 1, ["status"] = "SOLVED", ["prompt"] = "First?", ["solvedBy"] = "p2", ["solvedWith"] = "Stone" },
                    new JObject
                    {
                        ["part"] = 2,
                        ["status"] = "OPEN",
                        ["prompt"] = "Second?",
                        ["options"] = new JArray { "Echo", "Shadow", "Mirror", "Breath" },
                        ["wrongBy"] = new JArray()
                    },
                    new JObject { ["part"] = 3, ["status"] = "LOCKED" }
                };
            }
            else
            {
                parts = new JArray
                {
                    new JObject { ["part"] = 1, ["status"] = "LOCKED" },
                    new JObject { ["part"] = 2, ["status"] = "LOCKED" },
                    new JObject { ["part"] = 3, ["status"] = "LOCKED" }
                };
            }

            return new JObject
            {
                ["scenarioId"] = TrollTollLogic.TrollScenarioId,
                ["at"] = 2000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = myNodeId,
                    ["hp"] = 100,
                    ["sanity"] = 100,
                    ["downed"] = false,
                    ["stone"] = false,
                    ["inventory"] = new JArray(),
                    ["thawRemainingMs"] = null
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "One", ["nodeId"] = myNodeId, ["stone"] = false },
                    new JObject { ["id"] = "p2", ["name"] = "Two", ["nodeId"] = "mouth", ["stone"] = false }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = phase,
                    ["troll"] = new JObject
                    {
                        ["hp"] = 300,
                        ["maxHp"] = 300,
                        ["riddle"] = new JObject
                        {
                            ["nodeId"] = "hall",
                            ["totalParts"] = 3,
                            ["solvedParts"] = riddleOpen ? 1 : 0,
                            ["currentPart"] = riddleOpen ? 2 : 1,
                            ["complete"] = false,
                            ["parts"] = parts
                        },
                        ["circuit"] = new JObject { ["nodeId"] = "corner-a", ["durationMs"] = 3000, ["powered"] = false },
                        ["toll"] = new JObject
                        {
                            ["ready"] = false,
                            ["bridgeNodeId"] = "tribute-door",
                            ["wardNodeId"] = "spine",
                            ["bridgeDurationMs"] = 2000,
                            ["crossingMs"] = 0
                        }
                    },
                    ["revives"] = new JArray()
                }
            };
        }

        // =================================================================== round 3 (reviewer P0 / P1 / P2)

        // ---- P0-1: a cached bargain never crosses sessions ----

        [Test]
        public void Session_BargainOnlyShowsForASnapshotOfTheCurrentJoinedSession()
        {
            Assert.IsTrue(DemonBanishLogic.IsCurrentSession(4, 4, linkJoined: true));
            Assert.IsFalse(DemonBanishLogic.IsCurrentSession(3, 4, linkJoined: true), "older generation (previous socket / host)");
            Assert.IsFalse(DemonBanishLogic.IsCurrentSession(4, 4, linkJoined: false), "handshake / disconnected link");

            JObject snap = BuildDemonSnapshot("R2", "spine");
            snap["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = "o1", ["round"] = 2, ["textId"] = "t1", ["text"] = "whisper" },
                ["signed"] = true
            };

            // A restarted host reuses seat id p1: the id matches, only the session differs.
            DemonBanishView stale = DemonBanishLogic.Parse(snap);
            Assert.IsTrue(DemonBanishLogic.IsOwnSeatView(stale, "p1"), "id equality alone is not proof");
            DemonBanishLogic.ScrubForeignPrivateState(stale, "p1", isCurrentSession: false);
            Assert.IsNull(stale.bargainOffer);
            Assert.IsFalse(stale.bargainSigned);
            Assert.IsFalse(DemonBanishLogic.HasPrivateBargainOffer(stale));
            Assert.IsFalse(DemonBanishLogic.CanAnswerBargain(stale, false));

            DemonBanishView fresh = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(fresh, "p1", isCurrentSession: true);
            Assert.IsTrue(DemonBanishLogic.HasPrivateBargainOffer(fresh));
            Assert.IsTrue(fresh.bargainSigned);

            // The 2-arg overload keeps its old meaning (current session assumed).
            DemonBanishView legacy = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(legacy, "p1");
            Assert.IsTrue(DemonBanishLogic.HasPrivateBargainOffer(legacy));
        }

        [Test]
        public void Session_NewSnapshotsStartAtGenerationZeroSoAnUnstampedViewIsNeverCurrent()
        {
            var view = new MinotaurView();
            Assert.AreEqual(0, view.joinGeneration);
            // The client bumps JoinGeneration on connect, on the joined frame and on socket disposal, so 0 never equals a live generation.
            Assert.IsFalse(DemonBanishLogic.IsCurrentSession(view.joinGeneration, 1, linkJoined: true));
        }

        // ---- P1-2: shared auto-revive never restarts a ritual hold ----

        [Test]
        public void SharedAutoRevive_NeverBeginsWhileIAlreadyRunAServerHoldOrRevive()
        {
            JObject snap = BuildDemonSnapshot("R3", "hall");
            Assert.IsFalse(MinotaurHandsFreeLogic.IsBusyWithServerChannel(snap, "p1"));

            ((JObject)snap["you"])["hold"] = new JObject { ["id"] = "c9", ["kind"] = "loophole" };
            Assert.IsTrue(MinotaurHandsFreeLogic.IsBusyWithServerChannel(snap, "p1"), "you.hold");

            JObject reviver = BuildDemonSnapshot("R3", "hall");
            AddRevive(reviver, "p1", "p2");
            Assert.IsTrue(MinotaurHandsFreeLogic.IsBusyWithServerChannel(reviver, "p1"), "I am the reviver");
            Assert.IsFalse(MinotaurHandsFreeLogic.IsBusyWithServerChannel(reviver, "p3"), "someone else reviving is not my channel");

            ((JObject)snap["you"])["hold"] = new JObject { ["id"] = "" };
            Assert.IsFalse(MinotaurHandsFreeLogic.IsBusyWithServerChannel(snap, "p1"), "empty hold id is no hold");
            Assert.IsFalse(MinotaurHandsFreeLogic.IsBusyWithServerChannel(null, "p1"));
        }

        [Test]
        public void SharedAutoRevive_DownedTeammateBesideAHolderDoesNotRestartTheRevive()
        {
            MinotaurHandsFreeDecision idle = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 30f,
                reviveActive: true, meBusyWithServerChannel: true);
            Assert.AreEqual(MinotaurHandsFreeAction.None, idle.action, "ALREADY_CHANNELLING storm would re-adopt and reset the ritual clock");

            MinotaurHandsFreeDecision free = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 30f,
                reviveActive: true);
            Assert.AreEqual(MinotaurHandsFreeAction.BeginRevive, free.action, "every other haunt keeps auto-reviving");
        }

        [Test]
        public void DemonAdopt_SameChannelKeepsTheTimersAndAnotherChannelRestarts()
        {
            var adopted = new DemonHoldState("c5", DemonBanishLogic.HoldKindLoophole, "p1", "mirror", "hall", 0, 99999, 1500, 8000);
            Assert.IsTrue(DemonBanishLogic.KeepsTrackedHoldTimers(true, "c5", DemonBanishLogic.HoldKindLoophole, adopted), "same channel id");
            Assert.IsTrue(DemonBanishLogic.KeepsTrackedHoldTimers(true, null, DemonBanishLogic.HoldKindLoophole, adopted), "local begin, id not known yet");
            Assert.IsTrue(DemonBanishLogic.KeepsTrackedHoldTimers(true, "", DemonBanishLogic.HoldKindLoophole.ToUpperInvariant(), adopted), "kind compares case-insensitively");
            Assert.IsFalse(DemonBanishLogic.KeepsTrackedHoldTimers(true, "c4", DemonBanishLogic.HoldKindLoophole, adopted), "different channel");
            Assert.IsFalse(DemonBanishLogic.KeepsTrackedHoldTimers(true, null, DemonBanishLogic.HoldKindCircle, adopted), "different kind");
            Assert.IsFalse(DemonBanishLogic.KeepsTrackedHoldTimers(false, "c5", DemonBanishLogic.HoldKindLoophole, adopted), "not holding: adopt for real");
            Assert.IsFalse(DemonBanishLogic.KeepsTrackedHoldTimers(true, "c5", DemonBanishLogic.HoldKindLoophole, null));
        }

        [Test]
        public void TrollAdopt_SameChannelKeepsTheTimersAndAnotherChannelRestarts()
        {
            var adopted = new TrollHoldState("b2", TrollTollLogic.HoldKindBless, "p1", "p2", "", "hall", 0, 99999, 1500, 2000);
            Assert.IsTrue(TrollTollLogic.KeepsTrackedHoldTimers(true, "b2", TrollTollLogic.HoldKindBless, adopted));
            Assert.IsTrue(TrollTollLogic.KeepsTrackedHoldTimers(true, null, TrollTollLogic.HoldKindBless, adopted));
            Assert.IsFalse(TrollTollLogic.KeepsTrackedHoldTimers(true, "b1", TrollTollLogic.HoldKindBless, adopted));
            Assert.IsFalse(TrollTollLogic.KeepsTrackedHoldTimers(false, "b2", TrollTollLogic.HoldKindBless, adopted));
        }

        // ---- P1-3: touch ritual recovery (same pure decisions the touch heartbeat now calls) ----

        [Test]
        public void DemonReform_IsBoundedPerSignatureWithASlowFallbackAndNeverReplacesTheHeartbeat()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "hall");
            v.demon.trueNameSpoken = true;
            v.players.Add(new DemonPlayerSummary("p2", "Two", "hall"));
            v.demon.ritual = new DemonRitualState { callerId = "p2", progressMs = 1000, durationMs = 2000, needsReform = true, paused = true, breaks = 1 };

            Assert.AreEqual(DemonAutoRitualAction.ReaffirmCircle, DemonBanishLogic.ResolveReformAction(v, DemonBanishLogic.HoldKindCircle));
            Assert.AreEqual(DemonAutoRitualAction.ReaffirmBanish, DemonBanishLogic.ResolveReformAction(v, DemonBanishLogic.HoldKindBanish));
            Assert.AreEqual(DemonAutoRitualAction.None, DemonBanishLogic.ResolveReformAction(v, DemonBanishLogic.HoldKindLoophole));

            var gate = new DemonBanishLogic.DemonReformGate();
            string kind = DemonBanishLogic.HoldKindCircle;
            DemonBanishLogic.NoteSnapshot(gate, 10f);
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 1, 10f), "new signature: first request");
            DemonBanishLogic.MarkReformSent(gate, v, 1, 10f);

            // Unchanged broken circle + a snapshot on every heartbeat: gap of 1 s, then at most 3 attempts per signature.
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 2, 10.4f), "inside the retry gap");
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 1, 11.1f), "no fresh snapshot (and < 3 s)");
            DemonBanishLogic.NoteSnapshot(gate, 11.1f);
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 2, 11.1f));
            DemonBanishLogic.MarkReformSent(gate, v, 2, 11.1f);
            DemonBanishLogic.NoteSnapshot(gate, 12.2f);
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 3, 12.2f));
            DemonBanishLogic.MarkReformSent(gate, v, 3, 12.2f);
            Assert.AreEqual(3, gate.attempts);
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 4, 13.5f), "3 attempts spent for this signature, snapshots alone stop here");
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 50, 15.1f), "fallback only after 3 s since the last send");

            // Stalled snapshot stream (the last snapshot arrived at 12.2): the slow timer still recovers WITHOUT a fresh snapshot.
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 3, 15.3f), "3 s fallback after a 3 s stall");
            DemonBanishLogic.MarkReformSent(gate, v, 3, 15.3f);
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 3, 16f), "fallback is rate limited to one per 3 s");

            // A new break or a changed circle membership is a new signature and re-arms the attempts.
            v.demon.ritual.breaks = 2;
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 3, 16f), "new break");
            DemonBanishLogic.MarkReformSent(gate, v, 3, 16f);
            Assert.AreEqual(1, gate.attempts);
            v.players.Add(new DemonPlayerSummary("p3", "Three", "hall"));
            Assert.AreNotEqual(DemonBanishLogic.ReformSignature(DemonBanishLogic.Parse(BuildDemonSnapshot("R3", "hall"))), DemonBanishLogic.ReformSignature(v));
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 3, 16.1f), "membership changed");

            // Downed / disconnected players are not eligible holders.
            DemonBanishView w = CreateBaseDemonView("R3", "hall");
            w.demon.ritual = new DemonRitualState { breaks = 1, needsReform = true };
            w.players.Add(new DemonPlayerSummary("p2", "Two", "hall", downed: true));
            w.players.Add(new DemonPlayerSummary("p4", "Four", "hall", false, connected: false));
            Assert.AreEqual("1|", DemonBanishLogic.ReformSignature(w));

            // Healed: another player restored the circle -> nothing to send.
            v.demon.ritual.needsReform = false;
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, 99, 99f));
        }

        // ---- round 5: the fallback needs a real stream stall (P2-2) ----

        [Test]
        public void DemonReform_ContinuousSnapshotsNeverBypassTheCapAndAStallOrNewSignatureStillRecovers()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "hall");
            v.demon.trueNameSpoken = true;
            v.players.Add(new DemonPlayerSummary("p2", "Two", "hall"));
            v.demon.ritual = new DemonRitualState { callerId = "p2", progressMs = 1000, durationMs = 2000, needsReform = true, paused = true, breaks = 1 };
            string kind = DemonBanishLogic.HoldKindCircle;
            var gate = new DemonBanishLogic.DemonReformGate();

            // 10 snapshots/s for 30 s, nothing ever changes: the old fallback sent at 0,1,2,5,8,11,14...; now only the 3 capped sends.
            var sentAt = new List<float>();
            int serial = 0;
            for (int i = 0; i <= 300; i++)
            {
                float now = i * 0.1f;
                serial++;
                DemonBanishLogic.NoteSnapshot(gate, now);
                if (DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial, now))
                {
                    DemonBanishLogic.MarkReformSent(gate, v, serial, now);
                    sentAt.Add(now);
                }
            }
            Assert.AreEqual(3, sentAt.Count, "capped at 3 per signature while snapshots keep arriving: " + string.Join(",", sentAt));
            Assert.Less(sentAt[2], 3f);

            // The stream stalls: only once no snapshot has arrived for 3 s does the slow fallback fire (and it is still 1 per 3 s).
            float lastSnap = 30f;
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial, lastSnap + 2.5f), "2.5 s of silence is not a stall");
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial, lastSnap + 3.2f), "3 s stall: recovery");
            DemonBanishLogic.MarkReformSent(gate, v, serial, lastSnap + 3.2f);
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial, lastSnap + 4f), "one fallback per 3 s");

            // A snapshot arriving again ends the stall: no more fallback sends from the timer alone.
            DemonBanishLogic.NoteSnapshot(gate, lastSnap + 6.5f);
            Assert.IsFalse(DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial + 1, lastSnap + 6.6f), "stream is live again, attempts are spent");

            // A signature change recovers immediately even though the stream is live.
            v.demon.ritual.breaks = 2;
            Assert.IsTrue(DemonBanishLogic.ShouldRequestReform(v, kind, gate, serial + 2, lastSnap + 6.7f), "new signature, immediate");
        }

        // ---- round 5: pending answer lifetime, press invalidation, pointer identity (P2-1, P2-3) ----

        [Test]
        public void DemonPendingAnswer_IsClearedWhenTheAnsweredOfferDisappearsOrChanges()
        {
            Assert.IsFalse(DemonBanishLogic.ShouldClearPendingAnswer(null, BargainView("oA")), "nothing pending");
            Assert.IsFalse(DemonBanishLogic.ShouldClearPendingAnswer("", BargainView("oA")));
            Assert.IsFalse(DemonBanishLogic.ShouldClearPendingAnswer("oA", BargainView("oA")), "same offer still showing: keep (OFFER_STALE may still come)");
            Assert.IsTrue(DemonBanishLogic.ShouldClearPendingAnswer("oA", BargainView("oB")), "replaced");
            Assert.IsTrue(DemonBanishLogic.ShouldClearPendingAnswer("oA", DemonBanishLogic.Parse(BuildDemonSnapshot("R2", "spine"))), "offer disappeared");
            Assert.IsTrue(DemonBanishLogic.ShouldClearPendingAnswer("oA", null), "no view");
        }

        [Test]
        public void DemonOfferStale_LateErrorForOfferADoesNotCancelAValidPressOnOfferB()
        {
            DemonBanishLogic.BargainPress onB = DemonBanishLogic.BeginBargainPress(BargainView("oB"), "oB", null, false, sign: true, joinGeneration: 3, pointerId: 1);
            Assert.IsTrue(onB.valid);

            // Pending ids were cleared when A went away (see the test above), so the late correlated error finds nothing outstanding: ignored.
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "cmd-A", null, null, out string rejected));
            // And even if a match did happen for A, the press on B survives.
            Assert.IsTrue(DemonBanishLogic.InvalidatePressForRejected(onB, "oA").valid, "press on B survives a rejection of A");
            Assert.AreEqual("oB", DemonBanishLogic.InvalidatePressForRejected(onB, "oA").offerId);

            // A press for the rejected offer itself is invalidated.
            DemonBanishLogic.BargainPress onA = DemonBanishLogic.BeginBargainPress(BargainView("oA"), "oA", null, false, sign: true, joinGeneration: 3, pointerId: 1);
            Assert.IsFalse(DemonBanishLogic.InvalidatePressForRejected(onA, "oA").valid);
            Assert.IsFalse(DemonBanishLogic.InvalidatePressForRejected(default(DemonBanishLogic.BargainPress), "oA").valid);

            // B can still be released and sent.
            Assert.IsTrue(DemonBanishLogic.TryResolveBargainRelease(onB, BargainView("oB"), 3, true, null, false, out string id, pointerId: 1));
            Assert.AreEqual("oB", id);
        }

        [Test]
        public void DemonBargainPress_ReleaseRequiresTheSamePointerThatPressed()
        {
            DemonBanishView a = BargainView("oA");
            DemonBanishLogic.BargainPress press = DemonBanishLogic.BeginBargainPress(a, "oA", null, false, sign: true, joinGeneration: 3, pointerId: 7);
            Assert.AreEqual(7, press.pointerId);

            Assert.IsTrue(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, true, null, false, out string id, pointerId: 7), "same finger");
            Assert.AreEqual("oA", id);
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, true, null, false, out id, pointerId: 8), "another finger released on the button");
            Assert.IsNull(id);

            // Finger 7 is held over SIGN through an offer change; finger 8 presses the newer offer B and releases: B goes out,
            // and finger 7's later release on the re-enabled button sends nothing.
            DemonBanishView b = BargainView("oB");
            DemonBanishLogic.BargainPress held = press;
            held = DemonBanishLogic.RevalidateBargainPress(held, b, 3);
            Assert.IsFalse(held.valid, "the held press died with offer A");
            DemonBanishLogic.BargainPress second = DemonBanishLogic.BeginBargainPress(b, "oB", null, false, sign: true, joinGeneration: 3, pointerId: 8);
            Assert.IsTrue(DemonBanishLogic.TryResolveBargainRelease(second, b, 3, true, null, false, out id, pointerId: 8));
            Assert.AreEqual("oB", id);
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(second, b, 3, true, null, false, out id, pointerId: 7), "finger 7 cannot answer finger 8's press");
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(held, b, 3, true, null, false, out id, pointerId: 7), "finger 7's invalid press sends nothing");
        }

        // ---- round 6: click ownership, primary button, Submit, Troll card/fallback predicate ----

        [Test]
        public void DemonBargainClick_ForeignPointerNeverClearsTheOwnersPress()
        {
            DemonBanishView a = BargainView("oA");
            DemonBanishLogic.BargainPress press = DemonBanishLogic.BeginBargainPress(a, "oA", null, false, sign: true, joinGeneration: 3, pointerId: 7);

            // down 7 -> click 8 -> click 7: finger 8's click is ignored and must not touch the press.
            Assert.IsFalse(DemonBanishLogic.TryConsumeBargainClick(ref press, a, 3, true, null, false, 8, out string id));
            Assert.IsNull(id);
            Assert.IsTrue(press.valid, "foreign click left the press alone");
            Assert.AreEqual(7, press.pointerId);
            Assert.IsTrue(DemonBanishLogic.TryConsumeBargainClick(ref press, a, 3, true, null, false, 7, out id), "owner's click still sends");
            Assert.AreEqual("oA", id);
            Assert.IsFalse(press.valid, "the owner's click consumes the press");

            // A click with no press: nothing sent, nothing to preserve.
            Assert.IsFalse(DemonBanishLogic.TryConsumeBargainClick(ref press, a, 3, true, null, false, 8, out id));

            // The owner's click that fails validation (offer changed) still consumes its own press.
            DemonBanishLogic.BargainPress stale = DemonBanishLogic.BeginBargainPress(a, "oA", null, false, true, 3, 7);
            Assert.IsFalse(DemonBanishLogic.TryConsumeBargainClick(ref stale, BargainView("oB"), 3, true, null, false, 7, out id));
            Assert.IsFalse(stale.valid);
        }

        [Test]
        public void DemonBargainPointer_OnlyThePrimaryButtonAnswers()
        {
            Assert.IsTrue(DemonBanishLogic.IsPrimaryPointerButton(UnityEngine.EventSystems.PointerEventData.InputButton.Left), "left mouse and touch");
            Assert.IsFalse(DemonBanishLogic.IsPrimaryPointerButton(UnityEngine.EventSystems.PointerEventData.InputButton.Right));
            Assert.IsFalse(DemonBanishLogic.IsPrimaryPointerButton(UnityEngine.EventSystems.PointerEventData.InputButton.Middle));
        }

        [Test]
        public void DemonBargainSubmit_AnswersOnlyTheDisplayedOfferOfTheCurrentSnapshot()
        {
            Assert.IsTrue(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oA"), "oA", null, false, out string id));
            Assert.AreEqual("oA", id);
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oB"), "oA", null, false, out id), "strip shows A but B is live");
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oA"), null, null, false, out id), "no displayed offer");
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oA"), "", null, false, out id));
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oA"), "oA", "oA", false, out id), "already rejected");
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(BargainView("oA"), "oA", null, true, out id), "actions gated");
            Assert.IsFalse(DemonBanishLogic.TryGetSubmitAnswerId(DemonBanishLogic.Parse(BuildDemonSnapshot("R2", "spine")), "oA", null, false, out id), "no offer in the snapshot");
        }

        [Test]
        public void TrollRiddle_ExactlyOneOfWorldCardsOrFallbackIsShownWheneverAnswerable()
        {
            const float max = 6f;
            // Sweep every combination that makes the riddle answerable here (joined, UI on, active play, open part, at the node, upright).
            foreach (bool hasCamera in new[] { true, false })
            foreach (bool nodeResolved in new[] { true, false })
            foreach (float dist in new[] { 0f, 5.9f, 6f, 6.1f, 40f })
            {
                bool cards = TrollTollLogic.WorldCardsVisible(true, true, hasCamera, false, nodeResolved, dist * dist, max);
                bool fallback = TrollTollLogic.FallbackCardsWanted(true, true, true, true, true, false, false, cards);
                Assert.AreNotEqual(cards, fallback, $"cam={hasCamera} node={nodeResolved} dist={dist}: exactly one of cards / fallback");
            }

            // Beyond 6 m the cards hide and the fallback takes over; at 6 m the cards stay and the fallback is off.
            Assert.IsFalse(TrollTollLogic.WorldCardsVisible(true, true, true, false, true, 6.1f * 6.1f, max));
            Assert.IsTrue(TrollTollLogic.FallbackCardsWanted(true, true, true, true, true, false, false, false));
            Assert.IsTrue(TrollTollLogic.WorldCardsVisible(true, true, true, false, true, 36f, max));
            Assert.IsFalse(TrollTollLogic.FallbackCardsWanted(true, true, true, true, true, false, false, true));

            // Not answerable here (not at the node, stone, no UI): the fallback stays off whatever the cards do.
            Assert.IsFalse(TrollTollLogic.FallbackCardsWanted(true, true, true, true, false, false, false, false), "not at the riddle node");
            Assert.IsFalse(TrollTollLogic.FallbackCardsWanted(true, true, true, true, true, false, true, false), "stone");
            Assert.IsFalse(TrollTollLogic.FallbackCardsWanted(false, true, true, true, true, false, false, false), "UI not allowed");
        }

        [Test]
        public void DemonTouchFinish_BanishNeverFinishesWhileNeedsReform()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = true;
            v.demon.ritual = new DemonRitualState { callerId = "p1", progressMs = 2000, durationMs = 2000, needsReform = true, paused = true };
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish), "would only return RITUAL_BLOCKED");

            v.demon.ritual.needsReform = false;
            v.demon.ritual.paused = false;
            v.demon.ritual.circleFormed = false;
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish), "circle not formed");
            v.demon.ritual.circleFormed = true;
            v.demon.ritual.paused = true;
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish), "ALL-STOP resume: paused, needsReform false");
            v.demon.ritual.paused = false;
            Assert.IsTrue(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish));
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindCircle), "only banish holds finish via finishBanish");

            v.demon.ritual.progressMs = 500;
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish), "bar not full");
        }

        [Test]
        public void DemonLoophole_PendingCompletionSurvivesReleaseUntilTheSnapshotDropsTheHold()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "hall");
            v.activeHold = new DemonHoldState("c7", DemonBanishLogic.HoldKindLoophole, "p1", "mirror", "hall", 0, 99999, 1500, 0);

            Assert.IsFalse(DemonBanishLogic.ShouldClearLoopholePreference(false, v), "nothing pending");
            Assert.IsFalse(DemonBanishLogic.ShouldClearLoopholePreference(true, v), "finish sent, server still shows my loophole hold");

            v.activeHold = null;
            Assert.IsTrue(DemonBanishLogic.ShouldClearLoopholePreference(true, v), "hold gone: the 30 s nudge is spent");

            v.activeHold = new DemonHoldState("c8", DemonBanishLogic.HoldKindCircle, "p1", "", "hall", 0, 99999, 1500, 0);
            Assert.IsTrue(DemonBanishLogic.ShouldClearLoopholePreference(true, v), "a different hold is not the loophole");
            Assert.IsFalse(DemonBanishLogic.ShouldClearLoopholePreference(true, null));
        }

        // ---- P1-4: the riddle node always comes from haunt.troll.riddle.nodeId ----

        [Test]
        public void TrollRiddleNode_IsAlwaysReadFromTheSnapshotNeverHardcoded()
        {
            Assert.AreEqual("", TrollTollLogic.DefaultRiddleNodeId, "no hardcoded node");

            TrollTollView hall = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            Assert.AreEqual("hall", TrollTollLogic.GetRiddleNodeId(hall));
            Assert.IsTrue(TrollTollLogic.AtRiddleNode(hall));

            // Standing on the old pass-through junction is NOT the riddle node any more.
            TrollTollView fork = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall-fork", riddleOpen: true));
            Assert.AreEqual("hall", TrollTollLogic.GetRiddleNodeId(fork));
            Assert.IsFalse(TrollTollLogic.AtRiddleNode(fork));

            // Any node the engine names works, including one moved again later.
            JObject moved = BuildTrollSnapshot("R3", "study", riddleOpen: true);
            moved["haunt"]["troll"]["riddle"]["nodeId"] = "study";
            TrollTollView study = TrollTollLogic.Parse(moved);
            Assert.AreEqual("study", TrollTollLogic.GetRiddleNodeId(study));
            Assert.IsTrue(TrollTollLogic.AtRiddleNode(study));

            // No node published yet: riddle UI off, even at the old junction.
            JObject silent = BuildTrollSnapshot("R3", "hall-fork", riddleOpen: true);
            ((JObject)silent["haunt"]["troll"]["riddle"]).Remove("nodeId");
            TrollTollView unknown = TrollTollLogic.Parse(silent);
            Assert.AreEqual("", TrollTollLogic.GetRiddleNodeId(unknown));
            Assert.IsFalse(TrollTollLogic.AtRiddleNode(unknown));
            Assert.IsFalse(TrollTollLogic.CanAnswerRiddle(unknown, false));
        }

        // ---- P2-5: armed answers are cleared on disable / rebind ----

        [Test]
        public void TrollArmedAnswer_ClearOnDisableOrRebindDropsTheArmedCardLockAndConfirm()
        {
            RiddleCardTapState tap = RiddleCardTapState.Cleared();
            Assert.IsFalse(TrollTollLogic.AdvanceCardTap(ref tap, 2, 2, 10f, TrollTollLogic.RiddleTapWindowSeconds), "first tap only arms");
            Assert.IsTrue(TrollTollLogic.IsCardArmed(tap, 2, 11f, TrollTollLogic.RiddleTapWindowSeconds, out int armed));
            Assert.AreEqual(2, armed);

            float lockedUntil = 99f;
            bool confirm = true;
            TrollTollLogic.ClearArmedAnswer(ref tap, ref lockedUntil, ref confirm);

            Assert.IsFalse(TrollTollLogic.IsCardArmed(tap, 2, 11f, TrollTollLogic.RiddleTapWindowSeconds, out _), "the old 4 s window must not survive a rebind");
            Assert.AreEqual(0f, lockedUntil);
            Assert.IsFalse(confirm);
            Assert.AreEqual(-1, tap.armedIndex);
        }

        // ---- P2-6: the final HUD band map is disjoint from every other HUD ----

        [Test]
        public void HudBands_NeverIntersectRecSpotterSharedStatusQuickUseBreatherLobbyOrGameType()
        {
            float[] safeTops = { 1.0f, 0.985f, 0.97f, 0.944f };
            float[] safeBottoms = { 0f, 0.035f };
            for (int s = 0; s < safeTops.Length; s++)
            for (int sb = 0; sb < safeBottoms.Length; sb++)
            for (int state = 0; state < 8; state++)
            {
                bool breather = (state & 1) != 0;
                bool lobby = (state & 2) != 0 && !breather;
                bool safety = (state & 4) != 0;
                HudBand[] others = HauntArHudBands.OccupiedByOthers(safeBottoms[sb], safeTops[s], breather, lobby, safety);
                var mine = new System.Collections.Generic.List<HudBand>();
                HudBand action = HauntArHudBands.ResolveAction(lobby);
                if (action.visible) mine.Add(action);
                HudBand banner = HauntArHudBands.ResolveBanner(safeTops[s], breather, lobby, safety);
                if (banner.visible) mine.Add(banner);
                HudBand strip = HauntArHudBands.ResolvePrivateStrip(breather, lobby);
                if (strip.visible) mine.Add(strip);
                if (!breather && !lobby) mine.Add(HauntArHudBands.RiddleFallbackBand); // R3 only, never alongside a breather / lobby panel

                for (int m = 0; m < mine.Count; m++)
                    for (int o = 0; o < others.Length; o++)
                        Assert.IsFalse(mine[m].Intersects(others[o]),
                            string.Format("band {0} ({1:0.000}..{2:0.000}) hits other {3} ({4:0.000}..{5:0.000}) safeTop={6} safeBottom={7} breather={8} lobby={9} safety={10}",
                                m, mine[m].yMin, mine[m].yMax, o, others[o].yMin, others[o].yMax, safeTops[s], safeBottoms[sb], breather, lobby, safety));
            }
        }

        [Test]
        public void HudBands_FlatScreenKeepsTheBannerOnTopAndNotchedScreensMoveItMidOrHideIt()
        {
            HudBand flat = HauntArHudBands.ResolveBanner(1.0f, false);
            Assert.IsTrue(flat.visible);
            Assert.GreaterOrEqual(flat.yMin, 0.93f, "above the game-type strip");
            Assert.LessOrEqual(flat.yMax, 1.0f - HauntArHudBands.RecRowHeight + 0.0001f, "below the REC row");

            HudBand notchedMid = HauntArHudBands.ResolveBanner(0.944f, false);
            Assert.IsTrue(notchedMid.visible);
            Assert.AreEqual(HauntArHudBands.MidBannerBand.yMin, notchedMid.yMin);

            Assert.IsFalse(HauntArHudBands.ResolveBanner(0.944f, true).visible, "no free band while the breather panel owns the middle");
            Assert.IsFalse(HauntArHudBands.ResolveBanner(0.944f, false, lobby: true).visible, "the lobby profession panel covers y 0.16..0.84");
            Assert.IsFalse(HauntArHudBands.ResolveBanner(0.944f, false, safetyOverlay: true).visible, "a REC safety banner is showing");
            Assert.IsTrue(HauntArHudBands.ResolveBanner(1.0f, false, safetyOverlay: true).visible, "the top banner never touches the mid-screen safety banner");

            Assert.IsFalse(HauntArHudBands.ResolvePrivateStrip(true).visible);
            Assert.IsFalse(HauntArHudBands.ResolvePrivateStrip(false, lobby: true).visible);
            Assert.IsTrue(HauntArHudBands.ResolvePrivateStrip(false).visible);
            Assert.IsFalse(HauntArHudBands.ResolveAction(true).visible);
            Assert.AreEqual(1f, HauntArHudBands.NormalizedSafeTop(new Rect(0, 0, 1080, 1920), 1920f), 0.0001f);
            Assert.AreEqual(0.95f, HauntArHudBands.NormalizedSafeTop(new Rect(0, 0, 1080, 1824), 1920f), 0.0001f);
            Assert.AreEqual(0.05f, HauntArHudBands.NormalizedSafeBottom(new Rect(0, 96, 1080, 1824), 1920f), 0.0001f);
        }

        [Test]
        public void HudBands_RecSafetyBannerFollowsTheSafeAreaAndOverlayStatesMirrorTheRecHud()
        {
            HudBand flat = HauntArHudBands.RecSafetyBanner(0f, 1f);
            Assert.AreEqual(0.78f, (flat.yMin + flat.yMax) * 0.5f, 0.0001f);
            HudBand notch = HauntArHudBands.RecSafetyBanner(0.035f, 0.944f);
            Assert.Less((notch.yMin + notch.yMax) * 0.5f, 0.78f, "moves down with the safe-area parent");
            Assert.IsTrue(notch.Intersects(HauntArHudBands.MidBannerBand), "this is why the mid banner hides while the overlay shows");

            Assert.IsFalse(HauntArHudBands.IsSafetyOverlayShowing(false, false, false));
            Assert.IsTrue(HauntArHudBands.IsSafetyOverlayShowing(true, false, false));
            Assert.IsTrue(HauntArHudBands.IsSafetyOverlayShowing(false, true, false));
            Assert.IsTrue(HauntArHudBands.IsSafetyOverlayShowing(false, false, true));
        }

        // ---- engine contract: signBargain / refuseBargain carry the current offerId ----

        [Test]
        public void DemonBargain_AnswerCarriesTheCurrentOfferIdAndASupersededOfferIsNeverSent()
        {
            JObject snap = BuildDemonSnapshot("R2", "spine");
            snap["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = "o7", ["round"] = 2, ["textId"] = "t1", ["text"] = "whisper" },
                ["signed"] = false
            };
            DemonBanishView v = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(v, "p1", isCurrentSession: true);

            Assert.IsTrue(DemonBanishLogic.TryGetBargainAnswerId(v, "o7", null, false, out string id));
            Assert.AreEqual("o7", id, "the id comes from you.bargain.offer.offerId of THIS snapshot");
            Assert.IsTrue(DemonBanishLogic.TryGetBargainAnswerId(v, null, null, false, out id), "volume refuse has no strip, uses the live offer");
            Assert.AreEqual("o7", id);

            // The strip still shows offer o6 but the newest snapshot superseded it with o7: that tap sends nothing.
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(v, "o6", null, false, out id));
            Assert.IsNull(id);

            // OFFER_STALE already rejected o7: never retried.
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(v, "o7", "o7", false, out id));
            Assert.IsTrue(DemonBanishLogic.IsOfferStaleCode("OFFER_STALE"));
            Assert.IsFalse(DemonBanishLogic.IsOfferStaleCode("ALREADY_CHANNELLING"));

            // Gated, someone else's seat / stale session, or no offer: nothing to answer.
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(v, "o7", null, true, out id), "actions gated");
            DemonBanishView stale = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(stale, "p1", isCurrentSession: false);
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(stale, null, null, false, out id), "a previous session's offer id is never answered");
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(null, null, null, false, out id));
        }

        // ---- Troll banner follows the snapshot's riddle node ----

        [Test]
        public void TrollBanner_NamesTheRiddleNodeFromTheSnapshotNotTheHallFork()
        {
            TrollTollView hall = TrollTollLogic.Parse(BuildTrollSnapshot("R3", "hall", riddleOpen: true));
            string banner = TrollTollLogic.FormatStatusBanner(hall);
            StringAssert.Contains("ANSWER AT THE HALL", banner);
            StringAssert.DoesNotContain("FORK", banner);

            JObject moved = BuildTrollSnapshot("R3", "study-room", riddleOpen: true);
            moved["haunt"]["troll"]["riddle"]["nodeId"] = "study-room";
            StringAssert.Contains("ANSWER AT THE STUDY ROOM", TrollTollLogic.FormatStatusBanner(TrollTollLogic.Parse(moved)));

            JObject silent = BuildTrollSnapshot("R3", "hall", riddleOpen: true);
            ((JObject)silent["haunt"]["troll"]["riddle"]).Remove("nodeId");
            string unknown = TrollTollLogic.FormatStatusBanner(TrollTollLogic.Parse(silent));
            StringAssert.Contains("ANSWER THE RIDDLE", unknown);
            StringAssert.DoesNotContain("HALL", unknown);

            Assert.AreEqual("THE HALL", TrollTollLogic.FormatNodeLabel("hall"));
            Assert.AreEqual("THE TRIBUTE DOOR", TrollTollLogic.FormatNodeLabel("tribute-door"));
            Assert.AreEqual("", TrollTollLogic.FormatNodeLabel(null));
        }

        // ---- ALL-STOP resume: paused ritual neither finishes nor feeds the blocked streak ----

        [Test]
        public void DemonBlockedStreak_PausedOrNeedsReformRitualDoesNotCountAndAHealthyOneDoes()
        {
            DemonBanishView v = CreateBaseDemonView("R3", "spine");
            v.demon.trueNameSpoken = true;
            v.demon.ritual = new DemonRitualState { callerId = "p1", progressMs = 2000, durationMs = 2000, paused = true, needsReform = false, circleFormed = true };
            Assert.IsFalse(DemonBanishLogic.CanFinishBanish(v, DemonBanishLogic.HoldKindBanish), "the Caller resumed before the circle holders");
            Assert.IsFalse(DemonBanishLogic.ShouldCountBlockedAttempt(v));

            v.demon.ritual.paused = false;
            v.demon.ritual.needsReform = true;
            Assert.IsFalse(DemonBanishLogic.ShouldCountBlockedAttempt(v));

            v.demon.ritual.needsReform = false;
            Assert.IsTrue(DemonBanishLogic.ShouldCountBlockedAttempt(v), "a genuinely blocked finish still counts toward the loophole yield");
            Assert.IsTrue(DemonBanishLogic.ShouldCountBlockedAttempt(null));
        }

        // ---- round 4: press-bound answers (P1-1) ----

        private static DemonBanishView BargainView(string offerId)
        {
            JObject snap = BuildDemonSnapshot("R2", "spine");
            snap["you"]["bargain"] = new JObject
            {
                ["offer"] = new JObject { ["offerId"] = offerId, ["round"] = 2, ["textId"] = "t1", ["text"] = "whisper" },
                ["signed"] = false
            };
            DemonBanishView v = DemonBanishLogic.Parse(snap);
            DemonBanishLogic.ScrubForeignPrivateState(v, "p1", isCurrentSession: true);
            return v;
        }

        [Test]
        public void DemonBargainPress_ReleaseSendsOnlyTheOfferThatWasPressed()
        {
            DemonBanishView a = BargainView("oA");
            DemonBanishLogic.BargainPress press = DemonBanishLogic.BeginBargainPress(a, "oA", null, false, sign: true, joinGeneration: 3);
            Assert.IsTrue(press.valid);
            Assert.AreEqual("oA", press.offerId);

            // Same offer, same session: the release sends exactly the pressed id.
            Assert.IsTrue(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, true, null, false, out string id));
            Assert.AreEqual("oA", id);

            // Rounds change while the finger is down: offer B is on the reused button. Release sends NOTHING.
            DemonBanishView b = BargainView("oB");
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, b, 3, true, null, false, out id), "pressed A, B showing");
            Assert.IsNull(id);
            Assert.IsFalse(DemonBanishLogic.RevalidateBargainPress(press, b, 3).valid, "the press is invalidated by the new offer");
            Assert.IsFalse(DemonBanishLogic.RevalidateBargainPress(press, DemonBanishLogic.Parse(BuildDemonSnapshot("R2", "spine")), 3).valid, "offer disappeared");
            Assert.IsTrue(DemonBanishLogic.RevalidateBargainPress(press, a, 3).valid, "unchanged offer keeps the press");

            // Wrong button, other session, no press, gated, rejected: nothing.
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, false, null, false, out id), "pressed SIGN, released REFUSE");
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, a, 4, true, null, false, out id), "join generation changed");
            Assert.IsFalse(DemonBanishLogic.RevalidateBargainPress(press, a, 4).valid);
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(default(DemonBanishLogic.BargainPress), a, 3, true, null, false, out id), "never pressed");
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, true, null, true, out id), "actions gated");
            Assert.IsFalse(DemonBanishLogic.TryResolveBargainRelease(press, a, 3, true, "oA", false, out id), "already rejected");

            // A press can only begin on the offer actually shown.
            Assert.IsFalse(DemonBanishLogic.BeginBargainPress(b, "oA", null, false, true, 3).valid, "strip still shows A but B is live");
        }

        // ---- round 4: OFFER_STALE only acts when correlated (P1-2) ----

        [Test]
        public void DemonOfferStale_OnlyTheErrorEchoingMyOutstandingAnswerActsAndOnlyItsOfferIsRejected()
        {
            // The matched error blacklists exactly the offer that answer carried.
            Assert.IsTrue(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "cmd-9", "cmd-9", "oA", out string rejected));
            Assert.AreEqual("oA", rejected);

            // No commandId (pre-validation error), another command's id, or no outstanding answer: ignored, nothing blacklisted.
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", null, "cmd-9", "oA", out rejected));
            Assert.IsNull(rejected);
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "", "cmd-9", "oA", out rejected));
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "cmd-7", "cmd-9", "oA", out rejected), "late error from an older answer");
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "cmd-9", null, "oA", out rejected), "nothing outstanding");
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("OFFER_STALE", "cmd-9", "cmd-9", null, out rejected));
            Assert.IsFalse(DemonBanishLogic.TryMatchOfferStale("ALREADY_CHANNELLING", "cmd-9", "cmd-9", "oA", out rejected), "other codes never match");

            // The blacklist is the exact id: the current offer B is still answerable.
            DemonBanishView b = BargainView("oB");
            Assert.IsTrue(DemonBanishLogic.TryGetBargainAnswerId(b, null, "oA", false, out string id));
            Assert.AreEqual("oB", id);
            Assert.IsFalse(DemonBanishLogic.TryGetBargainAnswerId(BargainView("oA"), null, "oA", false, out id));
        }

        // ---- round 4: the visibility predicate is the production one (P2-4) ----

        [Test]
        public void MinotaurVisibility_ProductionPredicateIsSafeOutsideUnityAndMatchesTheHauntFlags()
        {
            var demon = new MinotaurView { scenarioId = "H5-01.demon-banish" };
            var troll = new MinotaurView { scenarioId = "H9-03.troll-toll" };
            var minotaur = new MinotaurView { scenarioId = "minotaur" };
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(demon));
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(troll));
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(minotaur));
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(null));
        }
    }
}
#endif
