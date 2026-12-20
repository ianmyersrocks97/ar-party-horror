#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class CerberusAndFairyArTests
    {
        // =================================================================== Cerberus H5-03 Tests

        [Test]
        public void CerberusParse_NullMalformedAndNonCerberusSnapshotsReturnIsCerberusFalse()
        {
            CerberusGateView fromNull = CerberusGateLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsCerberus);
            Assert.IsNotNull(fromNull.cerberus);
            Assert.AreEqual(CerberusGateLogic.DefaultTributeNodeId, fromNull.cerberus.tributeNodeId);
            Assert.AreEqual(CerberusGateLogic.DefaultMirrorNodeId, fromNull.cerberus.mirrorNodeId);
            Assert.AreEqual(CerberusGateLogic.DefaultTributesRequired, fromNull.cerberus.tributesRequired);
            Assert.AreEqual(CerberusGateLogic.DefaultMaxMarkTags, fromNull.cerberus.maxMarkTags);

            CerberusGateView fromFairy = CerberusGateLogic.Parse(new JObject
            {
                ["scenarioId"] = "H9-02.fairy-vote",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromFairy.IsCerberus);

            CerberusGateView malformed = CerberusGateLogic.Parse(new JObject
            {
                ["scenarioId"] = 503,
                ["at"] = "bad",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "max",
                    ["sanity"] = "fine",
                    ["downed"] = "false",
                    ["inventory"] = "bad",
                    ["hold"] = 42
                },
                ["players"] = new JArray { JValue.CreateNull(), "bad", new JObject { ["name"] = "no-id" } },
                ["items"] = new JArray { JValue.CreateNull(), 99, new JObject { ["typeId"] = "OBOL_TRIBUTE" } },
                ["haunt"] = new JObject
                {
                    ["phase"] = 123,
                    ["cerberus"] = "not-an-object",
                    ["holds"] = new JArray { JValue.CreateNull(), "bad" },
                    ["enemies"] = new JArray { JValue.CreateNull(), 7 },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsCerberus);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.players);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void CerberusParse_FullSnapshotExtractsBossItemsEnemiesPlayersHoldsAndOtherProgressFlags()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H5-03.cerberus-gate",
                ["at"] = 45000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "tribute-door",
                    ["hp"] = 85,
                    ["sanity"] = 90,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "obol-01", "obsidian-mirror" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-3",
                        ["kind"] = "cerberus-tribute",
                        ["itemId"] = "obol-01",
                        ["nodeId"] = "tribute-door",
                        ["startedAt"] = 44000,
                        ["completeAt"] = 46000,
                        ["leaseExpiresAt"] = 47500,
                        ["remainingMs"] = 1000
                    }
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "Alice", ["nodeId"] = "tribute-door", ["downed"] = false, ["connected"] = true },
                    new JObject { ["id"] = "p2", ["name"] = "Bob", ["nodeId"] = "tribute-door", ["downed"] = false, ["connected"] = true }
                },
                ["items"] = new JArray
                {
                    new JObject { ["id"] = "obol-01", ["typeId"] = "OBOL_TRIBUTE", ["label"] = "Obol Tribute I", ["state"] = "CARRIED", ["carriedBy"] = "p1", ["uses"] = 1, ["reusable"] = false, ["spent"] = false },
                    new JObject { ["id"] = "obol-02", ["typeId"] = "OBOL_TRIBUTE", ["label"] = "Obol Tribute II", ["state"] = "STAGED", ["nodeId"] = "corner-b", ["uses"] = 1, ["reusable"] = false, ["spent"] = false },
                    new JObject { ["id"] = "obsidian-mirror", ["typeId"] = "OBSIDIAN_MIRROR", ["label"] = "Obsidian Mirror", ["state"] = "CARRIED", ["carriedBy"] = "p1", ["uses"] = 1, ["reusable"] = true, ["spent"] = false }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H5-03.cerberus-gate",
                    ["phase"] = "R3",
                    ["cerberus"] = new JObject
                    {
                        ["hp"] = 140,
                        ["maxHp"] = 200,
                        ["suppressed"] = true,
                        ["suppressedRemainingMs"] = 9500,
                        ["suppressionWindowDamage"] = 50,
                        ["suppressionThreshold"] = 50,
                        ["tributesDelivered"] = 2,
                        ["tributesRequired"] = 3,
                        ["markTags"] = 1,
                        ["maxMarkTags"] = 3,
                        ["trueNameSpoken"] = true,
                        ["gateReady"] = false,
                        ["allLivingAtGate"] = true,
                        ["mirrorAvailable"] = true,
                        ["tributeNodeId"] = "tribute-door",
                        ["mirrorNodeId"] = "spine",
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject { ["id"] = "hold-3", ["kind"] = "cerberus-tribute", ["playerId"] = "p1", ["itemId"] = "obol-01", ["nodeId"] = "tribute-door", ["remainingMs"] = 1000 },
                        new JObject { ["id"] = "hold-4", ["kind"] = "cerberus-mirror", ["playerId"] = "p2", ["itemId"] = "obsidian-mirror", ["nodeId"] = "spine", ["remainingMs"] = 1500 }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "pup-01", ["kind"] = "cerberus-pup", ["nodeId"] = "tribute-door", ["health"] = 40, ["alive"] = true },
                        new JObject { ["id"] = "r2-w1-hound-01", ["kind"] = "gate-hound", ["nodeId"] = "spine", ["health"] = 25, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "pup-01", "cerberus" }
                }
            };

            CerberusGateView view = CerberusGateLogic.Parse(snap);

            Assert.IsTrue(view.IsCerberus);
            Assert.AreEqual(45000L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("tribute-door", view.myNodeId);
            Assert.AreEqual(140, view.cerberus.hp);
            Assert.AreEqual(200, view.cerberus.maxHp);
            Assert.IsTrue(view.cerberus.suppressed);
            Assert.AreEqual(9500, view.cerberus.suppressedRemainingMs);
            Assert.AreEqual(2, view.cerberus.tributesDelivered);
            Assert.AreEqual(3, view.cerberus.tributesRequired);
            Assert.AreEqual(1, view.cerberus.markTags);
            Assert.AreEqual(3, view.cerberus.maxMarkTags);
            Assert.IsTrue(view.cerberus.trueNameSpoken);
            Assert.IsFalse(view.cerberus.gateReady);
            Assert.IsTrue(view.cerberus.allLivingAtGate);
            Assert.IsTrue(view.cerberus.mirrorAvailable);
            Assert.AreEqual("tribute-door", view.cerberus.tributeNodeId);
            Assert.AreEqual("spine", view.cerberus.mirrorNodeId);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-3", view.activeHold.id);
            Assert.IsFalse(view.tributeInProgressByOther);
            Assert.IsTrue(view.mirrorBanishInProgressByOther);
            Assert.AreEqual(2, view.players.Count);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.AreEqual(2, view.strikeTargets.Count);
        }

        [Test]
        public void CerberusWitness_MultiplayerRequiresDistinctLivingConnectedPlayerAtDoorWhileSoloUsesDirector()
        {
            CerberusGateView solo = CreateBaseCerberusView("R3", "tribute-door");
            solo.players.Add(new CerberusPlayerSummary("p1", "Solo", "tribute-door", downed: false, connected: true));
            Assert.IsTrue(CerberusGateLogic.HasTributeWitness(solo));

            // Multiplayer: teammate at another node -> no witness
            CerberusGateView multi = CreateBaseCerberusView("R3", "tribute-door");
            multi.players.Add(new CerberusPlayerSummary("p1", "Alice", "tribute-door", downed: false, connected: true));
            multi.players.Add(new CerberusPlayerSummary("p2", "Bob", "hall", downed: false, connected: true));
            Assert.IsFalse(CerberusGateLogic.HasTributeWitness(multi));

            // Teammate at tribute-door but downed -> sole living player left -> Director witness fallback matches server upPlayers().length <= 1
            multi.players[1].nodeId = "tribute-door";
            multi.players[1].downed = true;
            Assert.IsTrue(CerberusGateLogic.HasTributeWitness(multi));

            // 3 players: p2 downed at door, p3 alive at hall -> livingCount = 2, no living witness at door -> false
            multi.players.Add(new CerberusPlayerSummary("p3", "Cara", "hall", downed: false, connected: true));
            Assert.IsFalse(CerberusGateLogic.HasTributeWitness(multi));

            // p3 moves to tribute-door -> distinct living connected witness satisfied
            multi.players[2].nodeId = "tribute-door";
            Assert.IsTrue(CerberusGateLogic.HasTributeWitness(multi));

            // p3 disconnects -> livingCount = 1 (solo living) -> Director witness
            multi.players[2].connected = false;
            Assert.IsTrue(CerberusGateLogic.HasTributeWitness(multi));
        }

        [Test]
        public void CerberusTribute_StrictlyR3RequiresObolWitnessAndIncompleteTributes()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "tribute-door");
            view.players.Add(new CerberusPlayerSummary("p1", "Alice", "tribute-door", false, true));
            view.players.Add(new CerberusPlayerSummary("p2", "Bob", "tribute-door", false, true));
            view.items.Add(new CerberusItemState("obol-01", "OBOL_TRIBUTE", "Obol Tribute I", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("obol-01");

            Assert.IsTrue(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out string itemId));
            Assert.AreEqual("obol-01", itemId);

            // Blocked in R1/R2
            view.phase = "R2";
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
            view.phase = "R3";

            // Blocked if witness leaves tribute-door
            view.players[1].nodeId = "spine";
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
            view.players[1].nodeId = "tribute-door";

            // Blocked once gateReady or 3/3 tributes delivered
            view.cerberus.gateReady = true;
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
            view.cerberus.gateReady = false;
            view.cerberus.tributesDelivered = 3;
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
            view.cerberus.tributesDelivered = 1;

            // Blocked when obol spent or another player already delivering tribute
            view.tributeInProgressByOther = true;
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
            view.tributeInProgressByOther = false;
            view.items[0].spent = true;
            Assert.IsFalse(CerberusGateLogic.CanAutoTributeAtDoor(view, actionsGated: false, out _));
        }

        [Test]
        public void CerberusGatePass_RequiresR3GateReadyAllLivingAtGateAndDoorNode()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "tribute-door");
            view.cerberus.tributesDelivered = 3;
            view.cerberus.gateReady = true;
            view.cerberus.allLivingAtGate = true;

            Assert.IsTrue(CerberusGateLogic.CanAutoGatePassAtDoor(view, actionsGated: false));

            // Not all living at gate -> false
            view.cerberus.allLivingAtGate = false;
            Assert.IsFalse(CerberusGateLogic.CanAutoGatePassAtDoor(view, actionsGated: false));
            view.cerberus.allLivingAtGate = true;

            // Wrong node or wrong phase -> false
            view.myNodeId = "spine";
            Assert.IsFalse(CerberusGateLogic.CanAutoGatePassAtDoor(view, actionsGated: false));
            view.myNodeId = "tribute-door";
            view.phase = "R2";
            Assert.IsFalse(CerberusGateLogic.CanAutoGatePassAtDoor(view, actionsGated: false));
            view.phase = "R3";

            // Another player already holding gate pass -> false
            view.gatePassInProgressByOther = true;
            Assert.IsFalse(CerberusGateLogic.CanAutoGatePassAtDoor(view, actionsGated: false));
        }

        [Test]
        public void CerberusSpeakTrueName_R3OnlyAtSpineAndFallbackPillRespectsNativeVolumeBridge()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "spine");
            view.cerberus.trueNameSpoken = false;

            Assert.IsTrue(CerberusGateLogic.CanSpeakTrueName(view, actionsGated: false));
            Assert.IsFalse(CerberusGateLogic.ShouldShowSpeakTrueNameFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: true));
            Assert.IsTrue(CerberusGateLogic.ShouldShowSpeakTrueNameFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: false));
            Assert.IsTrue(CerberusGateLogic.ShouldShowSpeakTrueNameFallbackButton(view, actionsGated: false, handsFreeMode: false, hasNativeVolumeBridge: true));

            // Blocked once spoken, in wrong node, or in R2
            view.cerberus.trueNameSpoken = true;
            Assert.IsFalse(CerberusGateLogic.CanSpeakTrueName(view, actionsGated: false));
            view.cerberus.trueNameSpoken = false;
            view.myNodeId = "tribute-door";
            Assert.IsFalse(CerberusGateLogic.CanSpeakTrueName(view, actionsGated: false));
            view.myNodeId = "spine";
            view.phase = "R2";
            Assert.IsFalse(CerberusGateLogic.CanSpeakTrueName(view, actionsGated: false));
        }

        [Test]
        public void CerberusMirrorBanish_RequiresTrueNameSuppressionMirrorAtSpineAndPrioritizesOverGateAndTribute()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "spine");
            view.cerberus.trueNameSpoken = true;
            view.cerberus.suppressed = true;
            view.cerberus.mirrorAvailable = true;
            view.items.Add(new CerberusItemState("obsidian-mirror", "OBSIDIAN_MIRROR", "Obsidian Mirror", "CARRIED", "", "p1", 1, false, 0, reusable: true));
            view.inventory.Add("obsidian-mirror");

            Assert.IsTrue(CerberusGateLogic.CanAutoMirrorBanishAtSpine(view, actionsGated: false, out string mirrorId));
            Assert.AreEqual("obsidian-mirror", mirrorId);

            // Missing suppression or trueNameSpoken -> false
            view.cerberus.suppressed = false;
            Assert.IsFalse(CerberusGateLogic.CanAutoMirrorBanishAtSpine(view, actionsGated: false, out _));
            view.cerberus.suppressed = true;
            view.cerberus.trueNameSpoken = false;
            Assert.IsFalse(CerberusGateLogic.CanAutoMirrorBanishAtSpine(view, actionsGated: false, out _));
            view.cerberus.trueNameSpoken = true;

            // Priority check when tribute & mirror share a hypothetical node override
            view.cerberus.tributeNodeId = "spine";
            view.cerberus.gateReady = true;
            view.cerberus.allLivingAtGate = true;
            CerberusRitualTargetKind prio1 = CerberusGateLogic.ResolveEligibleRitualTarget(view, false, out _, out string resolvedItem);
            Assert.AreEqual(CerberusRitualTargetKind.MirrorBanish, prio1);
            Assert.AreEqual("obsidian-mirror", resolvedItem);

            // Without mirrorAvailable, priority falls to GatePass
            view.cerberus.mirrorAvailable = false;
            CerberusRitualTargetKind prio2 = CerberusGateLogic.ResolveEligibleRitualTarget(view, false, out _, out _);
            Assert.AreEqual(CerberusRitualTargetKind.GatePass, prio2);

            // Without gateReady and carrying obol (solo Director witness), priority falls to Tribute
            view.cerberus.gateReady = false;
            view.items.Add(new CerberusItemState("obol-01", "OBOL_TRIBUTE", "Obol Tribute I", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("obol-01");
            CerberusRitualTargetKind prio3 = CerberusGateLogic.ResolveEligibleRitualTarget(view, false, out _, out string obolId);
            Assert.AreEqual(CerberusRitualTargetKind.Tribute, prio3);
            Assert.AreEqual("obol-01", obolId);
        }

        [Test]
        public void CerberusCombat_AuthoritativeStrikeTargetsPrefersSameNodeEnemyAndNeverBlindHitsBoss()
        {
            CerberusGateView view = CreateBaseCerberusView("R2", "hall-fork");
            view.enemies.Add(new CerberusEnemyState("r2-w1-hound-01", "gate-hound", "spine", 25, true));
            view.enemies.Add(new CerberusEnemyState("r2-w1-hound-02", "gate-hound", "hall-fork", 25, true));
            view.strikeTargets.Add("r2-w1-hound-01");
            view.strikeTargets.Add("r2-w1-hound-02");
            view.strikeTargets.Add("cerberus");

            Assert.IsTrue(CerberusGateLogic.ResolveHandsFreeCombatAction(view, false, out CerberusCombatCommand cmd));
            Assert.AreEqual(CerberusCombatKind.StrikeEnemy, cmd.kind);
            Assert.AreEqual("r2-w1-hound-02", cmd.targetId);

            // Only cerberus in strikeTargets -> strikes "cerberus"
            view.strikeTargets.Clear();
            view.strikeTargets.Add("cerberus");
            Assert.IsTrue(CerberusGateLogic.ResolveHandsFreeCombatAction(view, false, out cmd));
            Assert.AreEqual("cerberus", cmd.targetId);

            // Empty strikeTargets -> never fires blind hitCerberus
            view.strikeTargets.Clear();
            Assert.IsFalse(CerberusGateLogic.ResolveHandsFreeCombatAction(view, false, out _));

            // Suppressed boss in R3 -> does not strike cerberus
            view.phase = "R3";
            view.cerberus.suppressed = true;
            view.strikeTargets.Add("cerberus");
            Assert.IsFalse(CerberusGateLogic.ResolveHandsFreeCombatAction(view, false, out _));
        }

        [Test]
        public void CerberusAutoRitual_DrivesBeginAckFinish2sAndLocalOnlyCancelOnAllStop()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "tribute-door");
            view.cerberus.tributesDelivered = 3;
            view.cerberus.gateReady = true;
            view.cerberus.allLivingAtGate = true;
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.8f };

            // 1. Begin Gate Pass on gaze lock
            CerberusAutoRitualDecision dBegin = CerberusGateLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeHoldKind: null, activeChannelId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 10f, finishSent: false);
            Assert.AreEqual(CerberusAutoRitualAction.BeginGatePass, dBegin.action);
            Assert.AreEqual(CerberusGateLogic.HoldKindGate, dBegin.holdKind);

            // 2. Heartbeat HoldAck during 2s hold
            CerberusAutoRitualDecision dAck = CerberusGateLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeHoldKind: CerberusGateLogic.HoldKindGate, activeChannelId: "hold-9",
                holdElapsedSec: 1.0f, nextAckAt: 10.4f, nowSec: 10.5f, finishSent: false);
            Assert.AreEqual(CerberusAutoRitualAction.SendHoldAck, dAck.action);
            Assert.AreEqual("hold-9", dAck.channelId);
            Assert.That(dAck.progress01, Is.InRange(0.49f, 0.51f));

            // 3. Finish Gate Pass at 2.0s
            CerberusAutoRitualDecision dFinish = CerberusGateLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeHoldKind: CerberusGateLogic.HoldKindGate, activeChannelId: "hold-9",
                holdElapsedSec: 2.0f, nextAckAt: 12.4f, nowSec: 12.0f, finishSent: false);
            Assert.AreEqual(CerberusAutoRitualAction.FinishGatePass, dFinish.action);
            Assert.AreEqual("hold-9", dFinish.channelId);

            // 4. ALL-STOP triggers local-only cancel (sendServerCancel == false)
            CerberusAutoRitualDecision dStop = CerberusGateLogic.EvaluateAutoRitualStep(
                view, actionsGated: true, isStopped: true, lockedGaze,
                currentlyHolding: true, activeHoldKind: CerberusGateLogic.HoldKindGate, activeChannelId: "hold-9",
                holdElapsedSec: 1.0f, nextAckAt: 12.4f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(CerberusAutoRitualAction.CancelHold, dStop.action);
            Assert.IsFalse(dStop.sendServerCancel);

            // 5. Look-away during active play sends server cancel
            var cancelledGaze = new GazeLockState { cancelled = true };
            CerberusAutoRitualDecision dCancel = CerberusGateLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, cancelledGaze,
                currentlyHolding: true, activeHoldKind: CerberusGateLogic.HoldKindGate, activeChannelId: "hold-9",
                holdElapsedSec: 1.0f, nextAckAt: 12.4f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(CerberusAutoRitualAction.CancelHold, dCancel.action);
            Assert.IsTrue(dCancel.sendServerCancel);
        }

        [Test]
        public void CerberusHoldAdoptionAndBackoff_AdoptsValidHoldsRejectsCancelledAndRecognizesBeginErrors()
        {
            CerberusGateView view = CreateBaseCerberusView("R3", "spine");
            view.activeHold = new CerberusHoldState("hold-12", CerberusGateLogic.HoldKindMirror, "p1", "obsidian-mirror", "spine", 1000, 3000, 4500, 1400);

            Assert.IsTrue(CerberusGateLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out CerberusHoldState adopted));
            Assert.AreEqual("hold-12", adopted.id);

            // Recently cancelled channel is not re-adopted
            Assert.IsFalse(CerberusGateLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "hold-12", out _));
            Assert.IsFalse(CerberusGateLogic.CanAdoptServerHold(view, currentlyHolding: true, lastCancelledChannelId: null, out _));

            // Begin retry backoff suppresses duplicate begin while nowSec < beginRetryAfter
            view.activeHold = null;
            view.cerberus.trueNameSpoken = true;
            view.cerberus.suppressed = true;
            view.cerberus.mirrorAvailable = true;
            view.items.Add(new CerberusItemState("obsidian-mirror", "OBSIDIAN_MIRROR", "Obsidian Mirror", "CARRIED", "", "p1", 1, false, 0, true));
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.9f };
            CerberusAutoRitualDecision duringBackoff = CerberusGateLogic.EvaluateAutoRitualStep(
                view, false, false, lockedGaze, false, null, null, 0f, 0f, nowSec: 10.5f, finishSent: false, finishRetryAfter: 0f, beginRetryAfter: 11.0f);
            Assert.AreEqual(CerberusAutoRitualAction.None, duringBackoff.action);

            // Exact Cerberus server error codes
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("WITNESS_REQUIRED"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("ALL_PLAYERS_AT_GATE_REQUIRED"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("TRUE_NAME_REQUIRED"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("CERBERUS_NOT_SUPPRESSED"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("TRIBUTE_IN_PROGRESS"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("GATE_PASS_IN_PROGRESS"));
            Assert.IsTrue(CerberusGateLogic.IsBeginHoldErrorCode("BANISH_IN_PROGRESS"));
            Assert.IsFalse(CerberusGateLogic.IsBeginHoldErrorCode("COOLDOWN"));
        }

        [Test]
        public void CerberusAutoPickupAndBanner_PrioritizesMirrorAndFormatsMarksTributesAndOutcomes()
        {
            CerberusGateView view = CreateBaseCerberusView("PREP", "hall-fork");
            view.items.Add(new CerberusItemState("obol-01", "OBOL_TRIBUTE", "Obol Tribute I", "STAGED", "hall-fork", "", 1, false));
            view.items.Add(new CerberusItemState("obsidian-mirror", "OBSIDIAN_MIRROR", "Obsidian Mirror", "STAGED", "hall-fork", "", 1, false, 0, true));

            CerberusItemState pickup = CerberusGateLogic.FindAutoPickupItem(view, actionsGated: false);
            Assert.IsNotNull(pickup);
            Assert.AreEqual("obsidian-mirror", pickup.id);

            // R3 status banner displays HP, Marks X/3, Tributes X/3
            view.phase = "R3";
            view.cerberus.hp = 150;
            view.cerberus.maxHp = 200;
            view.cerberus.markTags = 2;
            view.cerberus.maxMarkTags = 3;
            view.cerberus.tributesDelivered = 2;
            view.cerberus.tributesRequired = 3;
            string r3Banner = CerberusGateLogic.FormatStatusBanner(view);
            StringAssert.Contains("150/200", r3Banner);
            StringAssert.Contains("MARKS 2/3", r3Banner);
            StringAssert.Contains("TRIBUTES 2/3", r3Banner);

            // Outcomes
            view.cerberus.outcome = CerberusGateLogic.GatePassedOutcomeWon;
            StringAssert.Contains("GATE PASSED", CerberusGateLogic.FormatStatusBanner(view));

            view.cerberus.outcome = CerberusGateLogic.BanishedOutcomeWon;
            StringAssert.Contains("BANISHED", CerberusGateLogic.FormatStatusBanner(view));

            view.cerberus.outcome = CerberusGateLogic.TributeTakenOutcomeFailed;
            view.phase = "FAILED";
            StringAssert.Contains("3 MARKS", CerberusGateLogic.FormatStatusBanner(view));
        }

        // =================================================================== Sidhe Fairy Queen H9-02 Tests

        [Test]
        public void FairyParse_NullMalformedAndNonFairySnapshotsReturnIsFairyFalse()
        {
            FairyVoteView fromNull = FairyVoteLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsFairy);
            Assert.IsFalse(fromNull.isChangeling);
            Assert.IsNotNull(fromNull.fairy);
            Assert.AreEqual(FairyVoteLogic.DefaultWardNodeId, fromNull.fairy.wardNodeId);
            Assert.AreEqual(FairyVoteLogic.DefaultBanishNodeId, fromNull.fairy.banishNodeId);
            Assert.AreEqual(FairyVoteLogic.DefaultBanishDurationMs, fromNull.fairy.banishDurationMs);

            FairyVoteView fromCerberus = FairyVoteLogic.Parse(new JObject
            {
                ["scenarioId"] = "H5-03.cerberus-gate",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromCerberus.IsFairy);

            FairyVoteView malformed = FairyVoteLogic.Parse(new JObject
            {
                ["scenarioId"] = 902,
                ["at"] = "bad",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["isChangeling"] = "yes",
                    ["removedFromCircle"] = 1,
                    ["hp"] = "full",
                    ["sanity"] = "ok",
                    ["hold"] = "bad"
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = 99,
                    ["fairy"] = "bad",
                    ["holds"] = "bad",
                    ["enemies"] = new JArray { JValue.CreateNull(), 5 },
                    ["strikeTargets"] = 123
                }
            });
            Assert.IsFalse(malformed.IsFairy);
            Assert.IsFalse(malformed.isChangeling);
            Assert.IsFalse(malformed.removedFromCircle);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void FairyParse_FullSnapshotExtractsBossPrivateYouFieldsItemsEnemiesHoldsAndStrikeTargets()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H9-02.fairy-vote",
                ["at"] = 60000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "mouth",
                    ["hp"] = 90,
                    ["sanity"] = 70,
                    ["downed"] = false,
                    ["isChangeling"] = true,
                    ["removedFromCircle"] = false,
                    ["inventory"] = new JArray { "cold-iron-nail", "rowan-charm" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-5",
                        ["kind"] = "fairy-banish",
                        ["role"] = "fairy-banish",
                        ["nodeId"] = "mouth",
                        ["startedAt"] = 59000,
                        ["completeAt"] = 61000,
                        ["leaseExpiresAt"] = 60500,
                        ["remainingMs"] = 1000
                    }
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "Alice", ["nodeId"] = "mouth", ["downed"] = false, ["connected"] = true },
                    new JObject { ["id"] = "p2", ["name"] = "Bob", ["nodeId"] = "spine", ["downed"] = false, ["connected"] = true }
                },
                ["items"] = new JArray
                {
                    new JObject { ["id"] = "cold-iron-nail", ["typeId"] = "COLD_IRON", ["label"] = "Cold Iron Nail", ["state"] = "CARRIED", ["carriedBy"] = "p1", ["uses"] = 1, ["reusable"] = true, ["spent"] = false },
                    new JObject { ["id"] = "rowan-charm", ["typeId"] = "ROWAN_CHARM", ["label"] = "Rowan Charm", ["state"] = "CARRIED", ["carriedBy"] = "p1", ["uses"] = 3, ["reusable"] = false, ["spent"] = false, ["readyAt"] = 50000 },
                    new JObject { ["id"] = "true-name-scroll", ["typeId"] = "TRUE_NAME_SCROLL", ["label"] = "True Name Scroll", ["state"] = "STAGED", ["nodeId"] = "hall-fork", ["uses"] = 1, ["reusable"] = true, ["spent"] = false }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H9-02.fairy-vote",
                    ["phase"] = "R3",
                    ["fairy"] = new JObject
                    {
                        ["hp"] = 160,
                        ["maxHp"] = 200,
                        ["changelingExposed"] = true,
                        ["exposedChangelingId"] = "p1",
                        ["removedVoterIds"] = new JArray { "p3" },
                        ["eligibleVoterCount"] = 2,
                        ["trueNameSpoken"] = true,
                        ["wardAvailable"] = true,
                        ["banishAvailable"] = true,
                        ["wardHolderId"] = "p2",
                        ["banishHolderId"] = "p1",
                        ["dualWardBanishMs"] = 1200,
                        ["banishDurationMs"] = 2000,
                        ["wardNodeId"] = "spine",
                        ["banishNodeId"] = "mouth",
                        ["soloMode"] = false,
                        ["decoyNodeId"] = JValue.CreateNull(),
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject { ["id"] = "hold-4", ["kind"] = "fairy-ward", ["role"] = "fairy-ward", ["playerId"] = "p2", ["nodeId"] = "spine", ["remainingMs"] = 800 },
                        new JObject { ["id"] = "hold-5", ["kind"] = "fairy-banish", ["role"] = "fairy-banish", ["playerId"] = "p1", ["nodeId"] = "mouth", ["remainingMs"] = 800 }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "wisp-01", ["kind"] = "glamour-wisp", ["nodeId"] = "mouth", ["health"] = 35, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "wisp-01", "fairy-queen" }
                }
            };

            FairyVoteView view = FairyVoteLogic.Parse(snap);

            Assert.IsTrue(view.IsFairy);
            Assert.AreEqual(60000L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.IsTrue(view.isChangeling);
            Assert.IsFalse(view.removedFromCircle);
            Assert.AreEqual(160, view.fairy.hp);
            Assert.AreEqual(200, view.fairy.maxHp);
            Assert.IsTrue(view.fairy.changelingExposed);
            Assert.AreEqual("p1", view.fairy.exposedChangelingId);
            Assert.AreEqual(1, view.fairy.removedVoterIds.Count);
            Assert.AreEqual(2, view.fairy.eligibleVoterCount);
            Assert.IsTrue(view.fairy.trueNameSpoken);
            Assert.IsTrue(view.fairy.wardAvailable);
            Assert.IsTrue(view.fairy.banishAvailable);
            Assert.AreEqual("p2", view.fairy.wardHolderId);
            Assert.AreEqual("p1", view.fairy.banishHolderId);
            Assert.AreEqual(1200, view.fairy.dualWardBanishMs);
            Assert.AreEqual(2000, view.fairy.banishDurationMs);
            Assert.AreEqual("spine", view.fairy.wardNodeId);
            Assert.AreEqual("mouth", view.fairy.banishNodeId);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-5", view.activeHold.id);
            Assert.AreEqual(2, view.holds.Count);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(1, view.enemies.Count);
            Assert.AreEqual(2, view.strikeTargets.Count);
        }

        [Test]
        public void FairyPrivacy_StrictPerViewerPrivateCueUsesLowProfileGlamourTextAndNeverLeaksChangeling()
        {
            // Even if a rogue players[] entry somehow had an isChangeling key, parser MUST ignore players[] and read ONLY you.isChangeling
            JObject snap = new JObject
            {
                ["scenarioId"] = "H9-02.fairy-vote",
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "hall", ["isChangeling"] = false },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "Alice", ["nodeId"] = "hall", ["isChangeling"] = true },
                    new JObject { ["id"] = "p2", ["name"] = "Bob", ["nodeId"] = "spine", ["isChangeling"] = true }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R3",
                    ["fairy"] = new JObject
                    {
                        ["changelingExposed"] = false,
                        ["exposedChangelingId"] = "p2", // ignored while changelingExposed == false
                        ["eligibleVoterCount"] = 2
                    }
                }
            };

            FairyVoteView nonChangeling = FairyVoteLogic.Parse(snap);
            Assert.IsFalse(nonChangeling.isChangeling);
            Assert.AreEqual("", nonChangeling.fairy.exposedChangelingId);
            Assert.AreEqual("", FairyVoteLogic.FormatPrivateRoleCue(nonChangeling));

            // For the actual changeling before exposure: subtle cue "GLAMOUR ACTIVE · BLEND IN", NEVER "CHANGELING"!
            ((JObject)snap["you"])["isChangeling"] = true;
            FairyVoteView changeling = FairyVoteLogic.Parse(snap);
            Assert.IsTrue(changeling.isChangeling);
            string cue = FairyVoteLogic.FormatPrivateRoleCue(changeling);
            Assert.AreEqual(FairyVoteLogic.PrivateChangelingCue, cue);
            StringAssert.Contains("GLAMOUR ACTIVE", cue);
            StringAssert.Contains("BLEND IN", cue);
            Assert.IsFalse(cue.IndexOf("CHANGELING", StringComparison.OrdinalIgnoreCase) >= 0);

            // Banner also does not shout "CHANGELING"
            string banner = FairyVoteLogic.FormatStatusBanner(changeling);
            Assert.IsFalse(banner.IndexOf("CHANGELING", StringComparison.OrdinalIgnoreCase) >= 0);

            // Once exposed, private blend-in cue clears
            changeling.fairy.changelingExposed = true;
            Assert.AreEqual("", FairyVoteLogic.FormatPrivateRoleCue(changeling));
        }

        [Test]
        public void FairySoloDecoyVote_AutoVotesGlamourDecoyAtCornerAOnGazeLockInR3Only()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "corner-a");
            view.fairy.soloMode = true;
            view.fairy.decoyNodeId = "corner-a";
            view.fairy.changelingExposed = false;

            Assert.IsTrue(FairyVoteLogic.CanAutoVoteDecoyAtCornerA(view, actionsGated: false));

            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.8f };
            FairyAutoRitualDecision step = FairyVoteLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeHoldKind: null, activeChannelId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 20f, finishSent: false);
            Assert.AreEqual(FairyAutoRitualAction.VoteDecoy, step.action);
            Assert.AreEqual(FairyVoteLogic.DecoyTargetId, step.targetId);

            // Blocked in R2, when not at corner-a, or once exposed
            view.phase = "R2";
            Assert.IsFalse(FairyVoteLogic.CanAutoVoteDecoyAtCornerA(view, false));
            view.phase = "R3";
            view.myNodeId = "spine";
            Assert.IsFalse(FairyVoteLogic.CanAutoVoteDecoyAtCornerA(view, false));
            view.myNodeId = "corner-a";
            view.fairy.changelingExposed = true;
            Assert.IsFalse(FairyVoteLogic.CanAutoVoteDecoyAtCornerA(view, false));
        }

        [Test]
        public void FairyMultiplayerVote_ListsCandidatesFindsProximitySuspectAndBlocksRemovedVoters()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "hall-fork");
            view.fairy.soloMode = false;
            view.fairy.changelingExposed = false;
            view.players.Add(new FairyPlayerSummary("p1", "Alice", "hall-fork", false, true));
            view.players.Add(new FairyPlayerSummary("p3", "Cara", "spine", false, true));
            view.players.Add(new FairyPlayerSummary("p2", "Bob", "hall-fork", false, true));

            Assert.IsTrue(FairyVoteLogic.CanVoteChangelingMultiplayer(view, false));
            List<FairyPlayerSummary> candidates = FairyVoteLogic.GetVoteCandidates(view);
            Assert.AreEqual(2, candidates.Count);
            Assert.AreEqual("p2", candidates[0].id);
            Assert.AreEqual("p3", candidates[1].id);

            FairyPlayerSummary nearby = FairyVoteLogic.FindProximityVoteCandidate(view);
            Assert.IsNotNull(nearby);
            Assert.AreEqual("p2", nearby.id);

            // Fallback pill surfaces VoteSuspect even with native volume bridge so player can choose & confirm suspect
            Assert.AreEqual(
                FairyFallbackPillKind.VoteSuspect,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, actionsGated: false, hasNativeVolumeBridge: true, out _));

            // Removed voter cannot vote
            view.removedFromCircle = true;
            Assert.IsFalse(FairyVoteLogic.CanVoteChangelingMultiplayer(view, false));
            Assert.AreEqual(
                FairyFallbackPillKind.None,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, actionsGated: false, hasNativeVolumeBridge: false, out _));
        }

        [Test]
        public void FairyRowanCharm_AllowedInR2R3WithQueenInRangeOrSoloR3DecoyAndChecksSanityAndCooldown()
        {
            FairyVoteView view = CreateBaseFairyView("R2", "hall-fork");
            view.serverAtMs = 20000;
            view.sanity = 10;
            view.strikeTargets.Add("fairy-queen");
            view.items.Add(new FairyItemState("rowan-charm", "ROWAN_CHARM", "Rowan Charm", "CARRIED", "", "p1", 3, false, readyAt: 15000));
            view.inventory.Add("rowan-charm");

            Assert.IsTrue(FairyVoteLogic.CanUseRowanCharm(view, false, out string charmId));
            Assert.AreEqual("rowan-charm", charmId);

            // Fallback pill respects HasNativeVolumeBridge
            Assert.AreEqual(
                FairyFallbackPillKind.None,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, false, hasNativeVolumeBridge: true, out _));
            Assert.AreEqual(
                FairyFallbackPillKind.UseRowanCharm,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, false, hasNativeVolumeBridge: false, out string pillItem));
            Assert.AreEqual("rowan-charm", pillItem);

            // Blocked on cooldown, low sanity, spent, or R1
            view.items[0].readyAt = 25000;
            Assert.IsFalse(FairyVoteLogic.CanUseRowanCharm(view, false, out _));
            view.items[0].readyAt = 15000;
            view.sanity = 9;
            Assert.IsFalse(FairyVoteLogic.CanUseRowanCharm(view, false, out _));
            view.sanity = 10;
            view.phase = "R1";
            Assert.IsFalse(FairyVoteLogic.CanUseRowanCharm(view, false, out _));

            // Solo R3 at decoyNodeId ("corner-a") before changelingExposed allows Rowan Charm even without fairy-queen in strikeTargets
            view.phase = "R3";
            view.strikeTargets.Clear();
            view.fairy.soloMode = true;
            view.fairy.decoyNodeId = "corner-a";
            view.fairy.changelingExposed = false;
            view.myNodeId = "corner-a";
            Assert.IsTrue(FairyVoteLogic.CanUseRowanCharm(view, false, out _));

            // Once exposed and queen out of range -> false
            view.fairy.changelingExposed = true;
            Assert.IsFalse(FairyVoteLogic.CanUseRowanCharm(view, false, out _));
        }

        [Test]
        public void FairySpeakTrueName_RequiresR3ExposedAtSpineNotRemovedAndPrioritizesOverRowanPill()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "spine");
            view.fairy.changelingExposed = true;
            view.fairy.trueNameSpoken = false;
            view.strikeTargets.Add("fairy-queen");
            view.items.Add(new FairyItemState("rowan-charm", "ROWAN_CHARM", "Rowan Charm", "CARRIED", "", "p1", 3, false));
            view.inventory.Add("rowan-charm");

            Assert.IsTrue(FairyVoteLogic.CanSpeakTrueName(view, false));
            Assert.AreEqual(
                FairyFallbackPillKind.SpeakTrueName,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, false, hasNativeVolumeBridge: false, out _));
            Assert.AreEqual(
                FairyFallbackPillKind.None,
                FairyVoteLogic.ResolveHandsFreeFallbackPill(view, false, hasNativeVolumeBridge: true, out _));

            // Blocked before changelingExposed, after trueNameSpoken, if removedFromCircle, or away from spine
            view.fairy.changelingExposed = false;
            Assert.IsFalse(FairyVoteLogic.CanSpeakTrueName(view, false));
            view.fairy.changelingExposed = true;
            view.removedFromCircle = true;
            Assert.IsFalse(FairyVoteLogic.CanSpeakTrueName(view, false));
            view.removedFromCircle = false;
            view.myNodeId = "mouth";
            Assert.IsFalse(FairyVoteLogic.CanSpeakTrueName(view, false));
        }

        [Test]
        public void FairyWardAtSpine_MultiplayerR3OnlyDistinctFromBanishHolderAndBlockedInSolo()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "spine");
            view.fairy.soloMode = false;
            view.fairy.changelingExposed = true;
            view.fairy.trueNameSpoken = true;
            view.fairy.wardAvailable = true;
            view.fairy.banishAvailable = true;

            Assert.IsTrue(FairyVoteLogic.CanAutoWardAtSpine(view, false));

            // Blocked in soloMode
            view.fairy.soloMode = true;
            Assert.IsFalse(FairyVoteLogic.CanAutoWardAtSpine(view, false));
            view.fairy.soloMode = false;

            // Blocked if I am banishHolderId or another player holds ward
            view.fairy.banishHolderId = "p1";
            Assert.IsFalse(FairyVoteLogic.CanAutoWardAtSpine(view, false));
            view.fairy.banishHolderId = "p2";
            Assert.IsTrue(FairyVoteLogic.CanAutoWardAtSpine(view, false));

            view.fairy.wardHolderId = "p3";
            Assert.IsFalse(FairyVoteLogic.CanAutoWardAtSpine(view, false));
            view.fairy.wardHolderId = "";

            // Blocked in R2 or if removedFromCircle
            view.phase = "R2";
            Assert.IsFalse(FairyVoteLogic.CanAutoWardAtSpine(view, false));
            view.phase = "R3";
            view.removedFromCircle = true;
            Assert.IsFalse(FairyVoteLogic.CanAutoWardAtSpine(view, false));
        }

        [Test]
        public void FairyBanishAtMouth_RequiresR3TrueNameDistinctFromWardHolderOrSoloMode()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "mouth");
            view.fairy.soloMode = false;
            view.fairy.changelingExposed = true;
            view.fairy.trueNameSpoken = true;
            view.fairy.banishAvailable = true;
            view.fairy.wardHolderId = "p2";

            Assert.IsTrue(FairyVoteLogic.CanAutoBanishAtMouth(view, false));

            // Blocked if I am already holding ward in multiplayer
            view.fairy.wardHolderId = "p1";
            Assert.IsFalse(FairyVoteLogic.CanAutoBanishAtMouth(view, false));
            view.fairy.wardHolderId = "p2";

            // Blocked if another player holds banish
            view.fairy.banishHolderId = "p3";
            Assert.IsFalse(FairyVoteLogic.CanAutoBanishAtMouth(view, false));
            view.fairy.banishHolderId = "";

            // Allowed in soloMode without wardHolderId
            view.fairy.soloMode = true;
            view.fairy.wardHolderId = "";
            Assert.IsTrue(FairyVoteLogic.CanAutoBanishAtMouth(view, false));
        }

        [Test]
        public void FairyDualNodeOverlap_WardNeverCallsFinishWhileBanishCompletesAt2sOverlapOrSoloElapsed()
        {
            // Multiplayer Ward holder at spine: sustains HoldAck, NEVER calls FinishBanish even at dualWardBanishMs >= 2000
            FairyVoteView wardView = CreateBaseFairyView("R3", "spine");
            wardView.fairy.soloMode = false;
            wardView.fairy.changelingExposed = true;
            wardView.fairy.trueNameSpoken = true;
            wardView.fairy.wardAvailable = true;
            wardView.fairy.banishAvailable = true;
            wardView.fairy.wardHolderId = "p1";
            wardView.fairy.banishHolderId = "p2";
            wardView.fairy.dualWardBanishMs = 2000;
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.9f };

            FairyAutoRitualDecision wardStep = FairyVoteLogic.EvaluateAutoRitualStep(
                wardView, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeHoldKind: FairyVoteLogic.HoldKindWard, activeChannelId: "hold-w",
                holdElapsedSec: 2.5f, nextAckAt: 10.0f, nowSec: 10.5f, finishSent: false);
            Assert.AreEqual(FairyAutoRitualAction.SendHoldAck, wardStep.action);
            Assert.AreEqual(1.0f, wardStep.progress01, 0.001f);

            // Multiplayer Banish holder at mouth: waits while overlap < 2000, finishes once dualWardBanishMs >= 2000 with distinct wardHolderId
            FairyVoteView banishView = CreateBaseFairyView("R3", "mouth");
            banishView.fairy.soloMode = false;
            banishView.fairy.changelingExposed = true;
            banishView.fairy.trueNameSpoken = true;
            banishView.fairy.banishAvailable = true;
            banishView.fairy.wardHolderId = "p2";
            banishView.fairy.banishHolderId = "p1";
            banishView.fairy.dualWardBanishMs = 1000;

            FairyAutoRitualDecision midStep = FairyVoteLogic.EvaluateAutoRitualStep(
                banishView, false, false, lockedGaze,
                currentlyHolding: true, activeHoldKind: FairyVoteLogic.HoldKindBanish, activeChannelId: "hold-b",
                holdElapsedSec: 2.2f, nextAckAt: 10.0f, nowSec: 10.5f, finishSent: false);
            Assert.AreEqual(FairyAutoRitualAction.SendHoldAck, midStep.action);
            Assert.That(midStep.progress01, Is.InRange(0.49f, 0.51f));

            banishView.fairy.dualWardBanishMs = 2000;
            FairyAutoRitualDecision finishStep = FairyVoteLogic.EvaluateAutoRitualStep(
                banishView, false, false, lockedGaze,
                currentlyHolding: true, activeHoldKind: FairyVoteLogic.HoldKindBanish, activeChannelId: "hold-b",
                holdElapsedSec: 2.2f, nextAckAt: 12.0f, nowSec: 11.5f, finishSent: false);
            Assert.AreEqual(FairyAutoRitualAction.FinishBanish, finishStep.action);
            Assert.AreEqual("hold-b", finishStep.channelId);

            // Solo mode Banish finishes at 2.0s local elapsed even if wardHolderId is empty
            banishView.fairy.soloMode = true;
            banishView.fairy.wardHolderId = "";
            banishView.fairy.dualWardBanishMs = 0;
            Assert.IsFalse(FairyVoteLogic.IsBanishReadyToFinish(banishView, 1.5f));
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(banishView, 2.0f));

            // ALL-STOP cancels locally only (sendServerCancel == false)
            FairyAutoRitualDecision stopStep = FairyVoteLogic.EvaluateAutoRitualStep(
                banishView, actionsGated: true, isStopped: true, lockedGaze,
                currentlyHolding: true, activeHoldKind: FairyVoteLogic.HoldKindBanish, activeChannelId: "hold-b",
                holdElapsedSec: 1.0f, nextAckAt: 12.0f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(FairyAutoRitualAction.CancelHold, stopStep.action);
            Assert.IsFalse(stopStep.sendServerCancel);
        }

        [Test]
        public void FairyBanish_SoloProgressAndFinishAgreeAtTheMillisecondBoundary()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "mouth");
            view.fairy.soloMode = true;
            view.fairy.banishHolderId = view.myId;

            Assert.IsFalse(FairyVoteLogic.IsBanishReadyToFinish(view, 1.999f));
            Assert.Less(FairyVoteLogic.ComputeDualOverlapProgress01(view, 1.999f), 1f);
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(view, 2f));
            Assert.AreEqual(1f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 2f));
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(view, 2.001f));
            Assert.AreEqual(1f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 2.001f));

            // Adopting an existing hold may reset the local timer after the server has already earned full credit.
            view.fairy.dualWardBanishMs = 2000;
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(view, 0f));
            Assert.AreEqual(1f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 0f));
        }

        [Test]
        public void FairyBanish_MultiplayerRequiresServerOverlapAndDistinctHoldersRegardlessOfLocalTime()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "mouth");
            view.fairy.soloMode = false;
            view.fairy.banishHolderId = view.myId;
            view.fairy.wardHolderId = "p2";

            view.fairy.dualWardBanishMs = 1999;
            Assert.IsFalse(FairyVoteLogic.IsBanishReadyToFinish(view, 10f));
            Assert.Less(FairyVoteLogic.ComputeDualOverlapProgress01(view, 10f), 1f);
            view.fairy.dualWardBanishMs = 2000;
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(view, 0f));
            Assert.AreEqual(1f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 0f));
            view.fairy.dualWardBanishMs = 2001;
            Assert.IsTrue(FairyVoteLogic.IsBanishReadyToFinish(view, 0f));
            Assert.AreEqual(1f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 0f));
            view.fairy.wardHolderId = view.myId;
            Assert.IsFalse(FairyVoteLogic.IsBanishReadyToFinish(view, 10f));
            Assert.AreEqual(0f, FairyVoteLogic.ComputeDualOverlapProgress01(view, 10f));
        }

        [Test]
        public void FairyCombat_AuthoritativeStrikeTargetsPrefersSameNodeFaeAndNeverBlindHitsQueen()
        {
            FairyVoteView view = CreateBaseFairyView("R2", "corner-b");
            view.enemies.Add(new FairyEnemyState("r2-w1-sprite-01", "bramble-sprite", "hall", 25, true));
            view.enemies.Add(new FairyEnemyState("r2-w1-sprite-02", "bramble-sprite", "corner-b", 25, true));
            view.strikeTargets.Add("r2-w1-sprite-01");
            view.strikeTargets.Add("r2-w1-sprite-02");
            view.strikeTargets.Add("fairy-queen");

            Assert.IsTrue(FairyVoteLogic.ResolveHandsFreeCombatAction(view, false, out FairyCombatCommand cmd));
            Assert.AreEqual(FairyCombatKind.StrikeEnemy, cmd.kind);
            Assert.AreEqual("r2-w1-sprite-02", cmd.targetId);

            // Only fairy-queen in strikeTargets -> strikes fairy-queen
            view.strikeTargets.Clear();
            view.strikeTargets.Add("fairy-queen");
            Assert.IsTrue(FairyVoteLogic.ResolveHandsFreeCombatAction(view, false, out cmd));
            Assert.AreEqual("fairy-queen", cmd.targetId);

            // Empty strikeTargets -> never fires blind hitFairy
            view.strikeTargets.Clear();
            Assert.IsFalse(FairyVoteLogic.ResolveHandsFreeCombatAction(view, false, out _));
        }

        [Test]
        public void FairyHoldAdoptionAndBackoff_AdoptsWardAndBanishRejectsCancelledAndRecognizesBeginErrors()
        {
            FairyVoteView view = CreateBaseFairyView("R3", "spine");
            view.activeHold = new FairyHoldState("hold-21", FairyVoteLogic.HoldKindWard, FairyVoteLogic.HoldKindWard, "p1", "", "spine", 5000, 7000, 6500, 1500);

            Assert.IsTrue(FairyVoteLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out FairyHoldState adopted));
            Assert.AreEqual("hold-21", adopted.id);
            Assert.IsFalse(FairyVoteLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "hold-21", out _));

            // Backoff blocks duplicate BeginWard while nowSec < beginRetryAfter
            view.activeHold = null;
            view.fairy.soloMode = false;
            view.fairy.changelingExposed = true;
            view.fairy.trueNameSpoken = true;
            view.fairy.wardAvailable = true;
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.8f };
            FairyAutoRitualDecision blocked = FairyVoteLogic.EvaluateAutoRitualStep(
                view, false, false, lockedGaze, false, null, null, 0f, 0f, nowSec: 5.5f, finishSent: false, finishRetryAfter: 0f, beginRetryAfter: 6.0f);
            Assert.AreEqual(FairyAutoRitualAction.None, blocked.action);

            Assert.IsTrue(FairyVoteLogic.IsBeginHoldErrorCode("SOLO_NO_WARD_NEEDED"));
            Assert.IsTrue(FairyVoteLogic.IsBeginHoldErrorCode("VOTER_REMOVED"));
            Assert.IsTrue(FairyVoteLogic.IsBeginHoldErrorCode("CHANGELING_NOT_EXPOSED"));
            Assert.IsTrue(FairyVoteLogic.IsBeginHoldErrorCode("TRUE_NAME_NOT_SPOKEN"));
            Assert.IsTrue(FairyVoteLogic.IsBeginHoldErrorCode("SLOT_OCCUPIED"));
            Assert.IsFalse(FairyVoteLogic.IsBeginHoldErrorCode("COOLDOWN"));
        }

        [Test]
        public void FairyAutoPickupAndBanner_PrioritizesColdIronAndFormatsRitualAndOutcomes()
        {
            FairyVoteView view = CreateBaseFairyView("PREP", "corner-a");
            view.items.Add(new FairyItemState("true-name-scroll", "TRUE_NAME_SCROLL", "True Name Scroll", "STAGED", "corner-a", "", 1, false, 0, true));
            view.items.Add(new FairyItemState("cold-iron-nail", "COLD_IRON", "Cold Iron Nail", "STAGED", "corner-a", "", 1, false, 0, true));

            FairyItemState pickup = FairyVoteLogic.FindAutoPickupItem(view, false);
            Assert.IsNotNull(pickup);
            Assert.AreEqual("cold-iron-nail", pickup.id);

            view.phase = "R3";
            view.fairy.hp = 180;
            view.fairy.maxHp = 200;
            view.fairy.changelingExposed = true;
            view.fairy.trueNameSpoken = true;
            view.fairy.wardHolderId = "p2";
            view.fairy.banishHolderId = "p1";
            view.fairy.dualWardBanishMs = 1400;
            StringAssert.Contains("WARD+BANISH", FairyVoteLogic.FormatStatusBanner(view));

            view.fairy.outcome = FairyVoteLogic.BanishedOutcomeWon;
            StringAssert.Contains("BANISHED", FairyVoteLogic.FormatStatusBanner(view));

            view.fairy.outcome = FairyVoteLogic.CircleBrokenOutcomeFailed;
            view.phase = "FAILED";
            StringAssert.Contains("CIRCLE BROKEN", FairyVoteLogic.FormatStatusBanner(view));
        }

        // =================================================================== 10-Haunt MinotaurView & WorldPresenter Polish Tests

        [Test]
        public void MinotaurView_AllTenHauntFlagsAndIsNonMinotaurHauntAreExactAndMutuallyExclusive()
        {
            var minotaur = new MinotaurView { scenarioId = "minotaur" };
            Assert.IsFalse(minotaur.IsNonMinotaurHaunt);
            Assert.IsFalse(minotaur.IsCerberusHaunt);
            Assert.IsFalse(minotaur.IsFairyHaunt);
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(minotaur));
            Assert.IsFalse(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(null));

            string[] nonMinotaurScenarios =
            {
                "H6-01.dracula",
                "H3-01.the-queen",
                "H10-01.talos",
                "H8-01.golem-wipe",
                "H4-03.drowned-seal",
                "H0-03.humming-clown",
                "H6-03.werewolf-restraint",
                "H5-03.cerberus-gate",
                "H9-02.fairy-vote"
            };

            for (int i = 0; i < nonMinotaurScenarios.Length; i++)
            {
                var v = new MinotaurView { scenarioId = nonMinotaurScenarios[i] };
                Assert.IsTrue(v.IsNonMinotaurHaunt, "Expected IsNonMinotaurHaunt true for " + nonMinotaurScenarios[i]);
                Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(v),
                    "Expected MinotaurArWorldPresenter to hide Minotaur-only visuals for " + nonMinotaurScenarios[i]);

                int flagSum =
                    (v.IsDraculaHaunt ? 1 : 0) +
                    (v.IsQueenHaunt ? 1 : 0) +
                    (v.IsTalosHaunt ? 1 : 0) +
                    (v.IsGolemHaunt ? 1 : 0) +
                    (v.IsDrownedHaunt ? 1 : 0) +
                    (v.IsClownHaunt ? 1 : 0) +
                    (v.IsWerewolfHaunt ? 1 : 0) +
                    (v.IsCerberusHaunt ? 1 : 0) +
                    (v.IsFairyHaunt ? 1 : 0);
                Assert.AreEqual(1, flagSum, "Expected exactly one scenario flag set for " + nonMinotaurScenarios[i]);
            }

            // Case-insensitivity check for Cerberus and Fairy
            var cerbUpper = new MinotaurView { scenarioId = "h5-03.CERBERUS-GATE" };
            Assert.IsTrue(cerbUpper.IsCerberusHaunt);
            Assert.IsTrue(cerbUpper.IsNonMinotaurHaunt);

            var fairyUpper = new MinotaurView { scenarioId = "h9-02.FAIRY-VOTE" };
            Assert.IsTrue(fairyUpper.IsFairyHaunt);
            Assert.IsTrue(fairyUpper.IsNonMinotaurHaunt);
        }

        [Test]
        public void CerberusAndFairyTouchRecommendations_PrioritizeHoldPickupRitualAndCombatCleanly()
        {
            CerberusGateView cerb = CreateBaseCerberusView("R3", "tribute-door");
            cerb.cerberus.tributesDelivered = 3;
            cerb.cerberus.gateReady = true;
            cerb.cerberus.allLivingAtGate = true;
            CerberusActionRecommendation cerbRec = CerberusGateLogic.ResolvePrimaryAction(cerb, false);
            Assert.AreEqual(CerberusActionKind.BeginGatePass, cerbRec.kind);
            Assert.IsTrue(cerbRec.requiresHold);

            FairyVoteView fairy = CreateBaseFairyView("R3", "mouth");
            fairy.fairy.changelingExposed = true;
            fairy.fairy.trueNameSpoken = true;
            fairy.fairy.banishAvailable = true;
            fairy.fairy.wardHolderId = "p2";
            FairyActionRecommendation fairyRec = FairyVoteLogic.ResolvePrimaryAction(fairy, false);
            Assert.AreEqual(FairyActionKind.BeginBanish, fairyRec.kind);
            Assert.IsTrue(fairyRec.requiresHold);
        }

        // =================================================================== Helpers

        private static CerberusGateView CreateBaseCerberusView(string phase, string myNodeId)
        {
            return new CerberusGateView
            {
                scenarioId = CerberusGateLogic.CerberusScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                cerberus = new CerberusBossState
                {
                    hp = 200,
                    maxHp = 200,
                    tributesRequired = 3,
                    maxMarkTags = 3,
                    tributeNodeId = "tribute-door",
                    mirrorNodeId = "spine"
                }
            };
        }

        private static FairyVoteView CreateBaseFairyView(string phase, string myNodeId)
        {
            return new FairyVoteView
            {
                scenarioId = FairyVoteLogic.FairyScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                fairy = new FairyBossState
                {
                    hp = 200,
                    maxHp = 200,
                    banishDurationMs = 2000,
                    wardNodeId = "spine",
                    banishNodeId = "mouth"
                }
            };
        }
    }
}
#endif
