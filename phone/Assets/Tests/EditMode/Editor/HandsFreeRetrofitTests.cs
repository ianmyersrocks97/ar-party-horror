#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class HandsFreeRetrofitTests
    {
        // =================================================================== Minotaur Hands-Free Tests

        [Test]
        public void Minotaur_AutoPickupOnSteadyStillnessAndRespectsRetryBackoff()
        {
            // Moving or insufficient stillness (< 0.6s) -> None
            MinotaurHandsFreeDecision moving = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: false, stillnessSeconds: 1.0f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, moving.action);

            MinotaurHandsFreeDecision tooShort = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.4f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, tooShort.action);

            // Steady >= 0.6s on staged offering -> PickupOffering
            MinotaurHandsFreeDecision pickup = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.65f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f);
            Assert.AreEqual(MinotaurHandsFreeAction.PickupOffering, pickup.action);
            Assert.AreEqual("off-1", pickup.offeringId);

            // 1.0s retry backoff suppresses duplicate pickup until nowSec >= nextPickupRetryAt
            MinotaurHandsFreeDecision backedOff = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 1.2f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10.5f,
                nextPickupRetryAt: 11.0f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, backedOff.action);

            MinotaurHandsFreeDecision retryReady = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 1.7f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 11.0f,
                nextPickupRetryAt: 11.0f);
            Assert.AreEqual(MinotaurHandsFreeAction.PickupOffering, retryReady.action);
        }

        [Test]
        public void Minotaur_AutoDeliverLifecycleHoldAckAndFinishAt3Seconds()
        {
            // Witness required with 0 witnesses -> does not spam BeginDeliver
            MinotaurHandsFreeDecision noWitness = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.8f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: true, requireWitness: true, witnesses: 0,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 20f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, noWitness.action);

            // Witness present -> BeginDeliver
            MinotaurHandsFreeDecision begin = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.8f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: true, requireWitness: true, witnesses: 1,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 20f);
            Assert.AreEqual(MinotaurHandsFreeAction.BeginDeliver, begin.action);
            Assert.AreEqual("off-2", begin.offeringId);

            // Holding mid-delivery -> SendHoldAck heartbeat
            MinotaurHandsFreeDecision ack = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2.0f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: true, requireWitness: true, witnesses: 1,
                downedMateId: null, holdingDeliver: true, channelId: "ch-del-1", channelProgress: 0.5f,
                deliverElapsedSec: 1.5f, nextAckAt: 21.0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 21.5f);
            Assert.AreEqual(MinotaurHandsFreeAction.SendHoldAck, ack.action);
            Assert.AreEqual("ch-del-1", ack.channelId);
            Assert.That(ack.progress01, Is.EqualTo(0.5f).Within(1e-3f));

            // At 3s (channelProgress >= 1f) -> FinishDelivery
            MinotaurHandsFreeDecision finish = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 3.8f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: true, requireWitness: true, witnesses: 1,
                downedMateId: null, holdingDeliver: true, channelId: "ch-del-1", channelProgress: 1.0f,
                deliverElapsedSec: 3.0f, nextAckAt: 24.0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 23.0f);
            Assert.AreEqual(MinotaurHandsFreeAction.FinishDelivery, finish.action);
            Assert.AreEqual("ch-del-1", finish.channelId);
        }

        [Test]
        public void Minotaur_AutoDeliverWalkAwayCancelAndAllStopLocalCancel()
        {
            // Walked away from tribute door -> CancelDelivery with sendServerCancel = true
            MinotaurHandsFreeDecision walkAway = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 1.0f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: null, holdingDeliver: true, channelId: "ch-del-2", channelProgress: 0.4f,
                deliverElapsedSec: 1.2f, nextAckAt: 30f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 25f);
            Assert.AreEqual(MinotaurHandsFreeAction.CancelDelivery, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);
            Assert.AreEqual("ch-del-2", walkAway.channelId);

            // ALL-STOP active (actionsGated = true, isStopped = true) -> local cancel ONLY (sendServerCancel = false)
            MinotaurHandsFreeDecision allStop = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: true, isStopped: true, meDowned: false,
                isStill: true, stillnessSeconds: 1.0f,
                nearOfferingId: null, carryingOfferingId: "off-2", atDoor: true, requireWitness: false, witnesses: 0,
                downedMateId: null, holdingDeliver: true, channelId: "ch-del-2", channelProgress: 0.4f,
                deliverElapsedSec: 1.2f, nextAckAt: 30f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 25f);
            Assert.AreEqual(MinotaurHandsFreeAction.CancelDelivery, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void Minotaur_AutoReviveOnDownedTeammateAndWalkAwayCancelRevive()
        {
            // Standing steady on downed teammate's node -> BeginRevive (takes priority over staged offering)
            MinotaurHandsFreeDecision beginRevive = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.7f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 40f);
            Assert.AreEqual(MinotaurHandsFreeAction.BeginRevive, beginRevive.action);
            Assert.AreEqual("p2", beginRevive.reviveTargetId);

            // Staying steady while reviving -> sustains revive with progress
            MinotaurHandsFreeDecision sustaining = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2.2f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: true, activeReviveTargetId: "p2", reviveElapsedSec: 1.5f, nowSec: 41.5f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, sustaining.action);
            Assert.That(sustaining.progress01, Is.EqualTo(0.5f).Within(1e-3f));

            // Walking away while reviving -> CancelRevive with sendServerCancel = true
            MinotaurHandsFreeDecision walkAway = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: false,
                isStill: false, stillnessSeconds: 0f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: true, activeReviveTargetId: "p2", reviveElapsedSec: 1.5f, nowSec: 41.6f);
            Assert.AreEqual(MinotaurHandsFreeAction.CancelRevive, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);

            // ALL-STOP during revive -> CancelRevive local only (sendServerCancel = false)
            MinotaurHandsFreeDecision allStop = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: true, isStopped: true, meDowned: false,
                isStill: true, stillnessSeconds: 2.0f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: true, activeReviveTargetId: "p2", reviveElapsedSec: 1.5f, nowSec: 41.6f);
            Assert.AreEqual(MinotaurHandsFreeAction.CancelRevive, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void Minotaur_GatingDownedAndInactiveHauntBlockHandsFreeActions()
        {
            Assert.IsFalse(MinotaurHandsFreeLogic.IsActivePhase("LOBBY"));
            Assert.IsFalse(MinotaurHandsFreeLogic.IsActivePhase("COMPLETE"));
            Assert.IsFalse(MinotaurHandsFreeLogic.IsActivePhase("FAILED"));
            Assert.IsFalse(MinotaurHandsFreeLogic.IsActivePhase("STOPPED"));
            Assert.IsFalse(MinotaurHandsFreeLogic.IsActivePhase(""));
            Assert.IsTrue(MinotaurHandsFreeLogic.IsActivePhase("PLAY"));
            Assert.IsTrue(MinotaurHandsFreeLogic.IsActivePhase("R1"));

            // Downed player cannot auto-pickup or auto-revive
            MinotaurHandsFreeDecision downed = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: true, actionsGated: false, isStopped: false, meDowned: true,
                isStill: true, stillnessSeconds: 2.0f,
                nearOfferingId: "off-1", carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, downed.action);

            // Non-Minotaur haunt inactive blocks everything when reviveActive is false
            MinotaurHandsFreeDecision inactive = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2.0f,
                nearOfferingId: "off-1", carryingOfferingId: "off-2", atDoor: true, requireWitness: false, witnesses: 1,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f);
            Assert.AreEqual(MinotaurHandsFreeAction.None, inactive.action);
        }

        [Test]
        public void NonMinotaurHaunt_ReviveActiveTriggersBeginReviveAndCancelReviveWithoutOfferingActions()
        {
            // Non-Minotaur haunt (Dracula, Queen, Talos, Golem, Drowned, Clown, Werewolf):
            // isMinotaurActive = false, reviveActive = true -> steady player auto-revives downed teammate
            MinotaurHandsFreeDecision beginRev = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 0.7f,
                nearOfferingId: "off-1", carryingOfferingId: "off-2", atDoor: true, requireWitness: false, witnesses: 1,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 10f,
                reviveActive: true);
            Assert.AreEqual(MinotaurHandsFreeAction.BeginRevive, beginRev.action);
            Assert.AreEqual("p2", beginRev.reviveTargetId);

            // Moving away during non-Minotaur revive -> CancelRevive with server cancel
            MinotaurHandsFreeDecision cancelRev = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: false, stillnessSeconds: 0f,
                nearOfferingId: null, carryingOfferingId: null, atDoor: false, requireWitness: false, witnesses: 0,
                downedMateId: "p2", holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: true, activeReviveTargetId: "p2", reviveElapsedSec: 1.0f, nowSec: 11f,
                reviveActive: true);
            Assert.AreEqual(MinotaurHandsFreeAction.CancelRevive, cancelRev.action);
            Assert.IsTrue(cancelRev.sendServerCancel);

            // No downed teammate in non-Minotaur haunt -> never fires Minotaur offering pickup/deliver
            MinotaurHandsFreeDecision noOfferings = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                isMinotaurActive: false, actionsGated: false, isStopped: false, meDowned: false,
                isStill: true, stillnessSeconds: 2.0f,
                nearOfferingId: "off-1", carryingOfferingId: "off-2", atDoor: true, requireWitness: false, witnesses: 1,
                downedMateId: null, holdingDeliver: false, channelId: null, channelProgress: 0f,
                deliverElapsedSec: 0f, nextAckAt: 0f, finishSent: false, finishRetryAfter: 0f,
                reviveInProgress: false, activeReviveTargetId: null, reviveElapsedSec: 0f, nowSec: 12f,
                reviveActive: true);
            Assert.AreEqual(MinotaurHandsFreeAction.None, noOfferings.action);
        }

        // =================================================================== Dracula H6-01 Hands-Free Tests

        [Test]
        public void Dracula_AutoPickupStagedItemsOnSteadyStillnessWithBackoff()
        {
            DraculaMirrorView view = CreateDraculaView("PREP", "hall");
            view.items.Add(new DraculaItemState("garlic-1", "GARLIC", "Garlic", "STAGED", "hall", "", 1, false));
            view.items.Add(new DraculaItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));

            // Below 0.6s -> None
            DraculaHandsFreeDecision tooShort = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.3f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.None, tooShort.action);

            // Steady >= 0.6s -> prioritizes holy-water (D02) over garlic
            DraculaHandsFreeDecision pickup = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.65f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.PickupItem, pickup.action);
            Assert.AreEqual("holy-water", pickup.itemId);

            // Retry backoff active -> None
            DraculaHandsFreeDecision backoff = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5.5f, finishSent: false, nextPickupRetryAt: 6.0f);
            Assert.AreEqual(DraculaHandsFreeAction.None, backoff.action);
        }

        [Test]
        public void Dracula_GarlicWardAutoHoldAckFinishAndWalkAwayCancel()
        {
            DraculaMirrorView view = CreateDraculaView("R1", "tribute-door");
            view.items.Add(new DraculaItemState("garlic-1", "GARLIC", "Garlic", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("garlic-1");

            // Steady at unwarded ward node -> BeginPlaceGarlic
            DraculaHandsFreeDecision begin = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 10f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.BeginPlaceGarlic, begin.action);
            Assert.AreEqual("garlic-1", begin.itemId);
            Assert.AreEqual("tribute-door", begin.nodeId);

            // Mid-hold -> SendHoldAck
            view.activeHold = new DraculaHoldState("hold-g1", "garlic", "garlic-1", "tribute-door", 10000, 12000, 11000, 1000);
            DraculaHandsFreeDecision ack = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.7f,
                currentlyHolding: true, holdActionKind: DraculaActionKind.PlaceGarlic,
                activeChannelId: "hold-g1", activeHoldNodeId: "tribute-door", holdElapsedSec: 1.0f,
                nextAckAt: 10.5f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.SendHoldAck, ack.action);
            Assert.AreEqual("hold-g1", ack.channelId);

            // At 2s -> FinishGarlic
            view.activeHold.remainingMs = 0;
            DraculaHandsFreeDecision finish = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 2.7f,
                currentlyHolding: true, holdActionKind: DraculaActionKind.PlaceGarlic,
                activeChannelId: "hold-g1", activeHoldNodeId: "tribute-door", holdElapsedSec: 2.0f,
                nextAckAt: 12.5f, nowSec: 12.0f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.FinishGarlic, finish.action);
            Assert.AreEqual("hold-g1", finish.channelId);

            // Walked away from ward node -> CancelHold with sendServerCancel = true
            view.activeHold.remainingMs = 1000;
            view.myNodeId = "hall";
            DraculaHandsFreeDecision walkAway = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: true, holdActionKind: DraculaActionKind.PlaceGarlic,
                activeChannelId: "hold-g1", activeHoldNodeId: "tribute-door", holdElapsedSec: 1.0f,
                nextAckAt: 12.5f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.CancelHold, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);

            // ALL-STOP cancels locally without sending server Cancel
            view.myNodeId = "tribute-door";
            DraculaHandsFreeDecision allStop = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: true, isStopped: true, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: true, holdActionKind: DraculaActionKind.PlaceGarlic,
                activeChannelId: "hold-g1", activeHoldNodeId: "tribute-door", holdElapsedSec: 1.0f,
                nextAckAt: 12.5f, nowSec: 11.0f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.CancelHold, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void Dracula_HolyWaterPokeOrVolumeTriggerGatedByNodeSanityAndState()
        {
            DraculaMirrorView view = CreateDraculaView("R3", "spine");
            view.sanity = 10;
            view.holyWaterApplied = false;
            var hw = new DraculaItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 2, false);
            view.items.Add(hw);
            view.inventory.Add("holy-water");

            // Ready at mirrorNode -> true
            Assert.IsTrue(DraculaMirrorLogic.CanApplyHolyWater(view, actionsGated: false, out string itemId));
            Assert.AreEqual("holy-water", itemId);

            // Actions gated -> false
            Assert.IsFalse(DraculaMirrorLogic.CanApplyHolyWater(view, actionsGated: true, out _));

            // Already applied -> false
            view.holyWaterApplied = true;
            Assert.IsFalse(DraculaMirrorLogic.CanApplyHolyWater(view, actionsGated: false, out _));
            view.holyWaterApplied = false;

            // Sanity < 10 -> false
            view.sanity = 9;
            Assert.IsFalse(DraculaMirrorLogic.CanApplyHolyWater(view, actionsGated: false, out _));
            view.sanity = 10;

            // Wrong node -> false
            view.myNodeId = "hall";
            Assert.IsFalse(DraculaMirrorLogic.CanApplyHolyWater(view, actionsGated: false, out _));
        }

        [Test]
        public void Dracula_Crucifix2sAutoHoldRequiresHolyWaterAndAdoptsServerHold()
        {
            DraculaMirrorView view = CreateDraculaView("R3", "spine");
            view.sanity = 25;
            view.holyWaterApplied = false;
            view.items.Add(new DraculaItemState("crucifix", "D01", "Crucifix", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("crucifix");

            // Before holy water applied -> None
            DraculaHandsFreeDecision beforeWater = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.8f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 20f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.None, beforeWater.action);

            // After holy water applied -> BeginCrucifixHold
            view.holyWaterApplied = true;
            DraculaHandsFreeDecision begin = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.8f,
                currentlyHolding: false, holdActionKind: DraculaActionKind.None,
                activeChannelId: null, activeHoldNodeId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 20f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.BeginCrucifixHold, begin.action);
            Assert.AreEqual("crucifix", begin.itemId);

            // Server hold adoption skips cancelled channel, adopts live crucifix hold
            view.activeHold = new DraculaHoldState("hold-c1", "crucifix", "crucifix", "spine", 20000, 22000, 21000, 1200);
            Assert.IsFalse(DraculaMirrorLogic.CanAdoptServerHold(view, currentlyHolding: false, "hold-c1", out _));
            Assert.IsTrue(DraculaMirrorLogic.CanAdoptServerHold(view, currentlyHolding: false, "old-chan", out DraculaHoldState adopted));
            Assert.AreEqual("hold-c1", adopted.id);

            // FinishCrucifixHold at 2.0s
            view.activeHold.remainingMs = 0;
            DraculaHandsFreeDecision finish = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 2.8f,
                currentlyHolding: true, holdActionKind: DraculaActionKind.BeginCrucifixHold,
                activeChannelId: "hold-c1", activeHoldNodeId: "spine", holdElapsedSec: 2.0f,
                nextAckAt: 22.5f, nowSec: 22.0f, finishSent: false);
            Assert.AreEqual(DraculaHandsFreeAction.FinishCrucifixHold, finish.action);
            Assert.AreEqual("hold-c1", finish.channelId);
        }

        [Test]
        public void Dracula_CombatStrikePrefersCurrentNodeAndSupportsDraculaTarget()
        {
            DraculaMirrorView view = CreateDraculaView("R2", "hall-fork");
            view.enemies.Add(new DraculaEnemyState("swarm-far", "bat-swarm", "spine", 20, true));
            view.enemies.Add(new DraculaEnemyState("swarm-here", "bat-swarm", "hall-fork", 20, true));
            view.strikeTargets.Add("swarm-far");
            view.strikeTargets.Add("swarm-here");

            // Prefers alive enemy on myNodeId
            Assert.AreEqual("swarm-here", DraculaMirrorLogic.SelectNearestStrikeTarget(view, actionsGated: false));

            // Falls back to boss target ("dracula") when no enemy shares node
            view.enemies.Clear();
            view.strikeTargets.Clear();
            view.strikeTargets.Add("dracula");
            Assert.AreEqual("dracula", DraculaMirrorLogic.SelectNearestStrikeTarget(view, actionsGated: false));

            // Gated / downed returns null
            Assert.IsNull(DraculaMirrorLogic.SelectNearestStrikeTarget(view, actionsGated: true));
            view.downed = true;
            Assert.IsNull(DraculaMirrorLogic.SelectNearestStrikeTarget(view, actionsGated: false));
        }

        // =================================================================== The Queen H3-01 Hands-Free Tests

        [Test]
        public void Queen_WebbedSlashOrPokeFiresCutWebAndUnwebbedStrikesEnemy()
        {
            QueenVentSealView view = CreateQueenView("R2", "hall");
            view.webbed = true;
            view.enemies.Add(new QueenEnemyState("brood-1", "broodling", "hall", 20, true));
            view.strikeTargets.Add("brood-1");

            // Webbed without cutter -> blocked (cannot strike while webbed)
            Assert.IsFalse(QueenVentSealLogic.ResolveHandsFreeGestureAction(view, actionsGated: false, out _));

            // Webbed with knife/cutter -> CutWeb
            view.items.Add(new QueenItemState("knife", "CUTTER", "Web Knife", "CARRIED", "", "p1", 3, false));
            view.inventory.Add("knife");
            Assert.IsTrue(QueenVentSealLogic.ResolveHandsFreeGestureAction(view, actionsGated: false, out QueenGestureCommand cutCmd));
            Assert.AreEqual(QueenGestureKind.CutWeb, cutCmd.kind);
            Assert.AreEqual("knife", cutCmd.itemId);

            // Unwebbed -> StrikeEnemy targeting nearest broodling/spiderling/queen
            view.webbed = false;
            Assert.IsTrue(QueenVentSealLogic.ResolveHandsFreeGestureAction(view, actionsGated: false, out QueenGestureCommand strikeCmd));
            Assert.AreEqual(QueenGestureKind.StrikeEnemy, strikeCmd.kind);
            Assert.AreEqual("brood-1", strikeCmd.targetId);
        }

        [Test]
        public void Queen_TeammateProximityAutoThawAndWalkAwayCancelThaw()
        {
            QueenVentSealView view = CreateQueenView("R2", "hall");
            view.players.Add(new QueenPlayerState("p1", "Alice", "hall", 100, 100, false, false, true));
            view.players.Add(new QueenPlayerState("p2", "Bob", "hall", 90, 100, false, true, true));

            // Standing steady >= 0.6s on webbed teammate -> BeginThaw
            QueenHandsFreeDecision beginThaw = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 15f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.BeginThaw, beginThaw.action);
            Assert.AreEqual("p2", beginThaw.targetId);
            Assert.AreEqual("hall", beginThaw.nodeId);

            // Walking away while thawing -> CancelThaw with sendServerCancel = true
            view.activeThaw = new QueenThawState("p1", "p2", "hall", 1200);
            view.myNodeId = "corner-a";
            QueenHandsFreeDecision walkAway = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 16f, finishSent: false,
                autoThawActive: true, activeThawTargetId: "p2", activeThawNodeId: "hall");
            Assert.AreEqual(QueenHandsFreeAction.CancelThaw, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);

            // ALL-STOP while thawing -> CancelThaw local only (sendServerCancel = false)
            view.myNodeId = "hall";
            QueenHandsFreeDecision allStop = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: true, isStopped: true, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 16f, finishSent: false,
                autoThawActive: true, activeThawTargetId: "p2", activeThawNodeId: "hall");
            Assert.AreEqual(QueenHandsFreeAction.CancelThaw, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void Queen_VentAndDoor5sAutoSealLifecycleHoldAckFinishAndCancel()
        {
            QueenVentSealView view = CreateQueenView("R3", "mouth");
            view.sanity = 60;
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("holy-water");

            // Steady at unsealed vent -> BeginSeal
            QueenHandsFreeDecision beginVent = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 30f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.BeginSeal, beginVent.action);
            Assert.AreEqual("vent", beginVent.slot);
            Assert.AreEqual("mouth", beginVent.nodeId);
            Assert.AreEqual("holy-water", beginVent.itemId);

            // Mid-hold -> SendHoldAck
            view.activeHold = new QueenHoldState("hold-s1", "seal", "vent", "holy-water", "mouth", 30000, 35000, 31500, 2500);
            QueenHandsFreeDecision ack = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 3.2f,
                currentlyHolding: true, activeChannelId: "hold-s1", activeHoldSlot: "vent", activeHoldNodeId: "mouth",
                holdElapsedSec: 2.5f, nextAckAt: 32.0f, nowSec: 32.5f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.SendHoldAck, ack.action);
            Assert.That(ack.progress01, Is.EqualTo(0.5f).Within(1e-3f));

            // At 5.0s -> FinishSeal
            view.activeHold.remainingMs = 0;
            QueenHandsFreeDecision finish = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 5.7f,
                currentlyHolding: true, activeChannelId: "hold-s1", activeHoldSlot: "vent", activeHoldNodeId: "mouth",
                holdElapsedSec: 5.0f, nextAckAt: 36.0f, nowSec: 35.0f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.FinishSeal, finish.action);
            Assert.AreEqual("hold-s1", finish.channelId);

            // Walk-away cancels seal on server
            view.activeHold.remainingMs = 3000;
            view.myNodeId = "hall";
            QueenHandsFreeDecision walkAway = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: true, activeChannelId: "hold-s1", activeHoldSlot: "vent", activeHoldNodeId: "mouth",
                holdElapsedSec: 2.0f, nextAckAt: 36.0f, nowSec: 32.0f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.CancelSeal, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);

            // Door anchor seals cleanly once vent is sealed
            view.activeHold = null;
            view.ventSealed = true;
            view.myNodeId = "tribute-door";
            QueenHandsFreeDecision beginDoor = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.8f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 40f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.BeginSeal, beginDoor.action);
            Assert.AreEqual("door", beginDoor.slot);
            Assert.AreEqual("tribute-door", beginDoor.nodeId);
        }

        [Test]
        public void Queen_AutoPickupAndServerHoldAdoptionRespectCancelledChannel()
        {
            QueenVentSealView view = CreateQueenView("PREP", "hall");
            view.items.Add(new QueenItemState("web-cutter", "CUTTER", "Cutter", "STAGED", "hall", "", 3, false));
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));

            QueenHandsFreeDecision pickup = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, activeChannelId: null, activeHoldSlot: "vent", activeHoldNodeId: null,
                holdElapsedSec: 0f, nextAckAt: 0f, nowSec: 5f, finishSent: false,
                autoThawActive: false, activeThawTargetId: null, activeThawNodeId: null);
            Assert.AreEqual(QueenHandsFreeAction.PickupItem, pickup.action);
            Assert.AreEqual("holy-water", pickup.itemId);

            // Server hold adoption respects cancelled channel ID
            view.phase = "R3";
            view.activeHold = new QueenHoldState("hold-q9", "seal", "door", "holy-water", "tribute-door", 0, 5000, 1500, 3500);
            Assert.IsFalse(QueenVentSealLogic.CanAdoptServerHold(view, currentlyHolding: false, "hold-q9", out _));
            Assert.IsTrue(QueenVentSealLogic.CanAdoptServerHold(view, currentlyHolding: false, null, out QueenHoldState adopted));
            Assert.AreEqual("hold-q9", adopted.id);
        }

        // =================================================================== Talos H10-01 Hands-Free Tests

        [Test]
        public void Talos_SlashPrioritizesDroneThenAnkleStrikeWhenUnsuppressed()
        {
            TalosDefuseView view = CreateTalosView("R3", "tribute-door");
            view.boss.suppressed = false;
            view.enemies.Add(new TalosEnemyState("shock-1", "shock-drone", "tribute-door", 20, true));
            view.strikeTargets.Add("shock-1");

            // Drone in range -> StrikeEnemy first
            Assert.IsTrue(TalosDefuseLogic.ResolveHandsFreeSlashAction(view, actionsGated: false, out TalosSlashCommand droneCmd));
            Assert.AreEqual(TalosSlashKind.StrikeEnemy, droneCmd.kind);
            Assert.AreEqual("shock-1", droneCmd.targetId);

            // No drone in range at ankleNodeId -> StrikeAnkle (with carried Arc Wrench if available)
            view.strikeTargets.Clear();
            view.items.Add(new TalosItemState("arc-wrench", "WRENCH", "Arc Wrench", "CARRIED", "", "p1", 3, false));
            view.inventory.Add("arc-wrench");
            Assert.IsTrue(TalosDefuseLogic.ResolveHandsFreeSlashAction(view, actionsGated: false, out TalosSlashCommand ankleCmd));
            Assert.AreEqual(TalosSlashKind.StrikeAnkle, ankleCmd.kind);
            Assert.AreEqual("arc-wrench", ankleCmd.itemId);

            // When Talos is already suppressed -> Ankle strike blocked
            view.boss.suppressed = true;
            Assert.IsFalse(TalosDefuseLogic.ResolveHandsFreeSlashAction(view, actionsGated: false, out _));
        }

        [Test]
        public void Talos_EmpPokeOrVolumeGuardChecksSanityCooldownAndShutdownState()
        {
            TalosDefuseView view = CreateTalosView("R3", "hall");
            view.sanity = 10;
            view.boss.empShutdown = false;
            view.boss.suppressed = false;
            view.boss.defuseAvailable = false;
            var emp = new TalosItemState("emp-disruptor", "D261", "EMP Disruptor", "CARRIED", "", "p1", 3, false, readyAt: 0);
            view.items.Add(emp);
            view.inventory.Add("emp-disruptor");

            // Valid EMP trigger
            Assert.IsTrue(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out string empId));
            Assert.AreEqual("emp-disruptor", empId);

            // Sanity < 10 -> blocked
            view.sanity = 9;
            Assert.IsFalse(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out _));
            view.sanity = 10;

            // Already EMP-shutdown or suppressed -> blocked
            view.boss.empShutdown = true;
            Assert.IsFalse(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out _));
            view.boss.empShutdown = false;
            view.boss.suppressed = true;
            Assert.IsFalse(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out _));
            view.boss.suppressed = false;

            // Cooldown -> blocked until serverAtMs >= readyAt
            view.serverAtMs = 10000;
            emp.readyAt = 25000;
            Assert.IsFalse(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out _));
            view.serverAtMs = 25000;
            Assert.IsTrue(TalosDefuseLogic.CanUseEmp(view, actionsGated: false, out _));

            // Actions gated -> blocked
            Assert.IsFalse(TalosDefuseLogic.CanUseEmp(view, actionsGated: true, out _));
        }

        [Test]
        public void Talos_5sDefuseAutoHoldLifecycleWalkAwayCancelAndAllStopLocalCancel()
        {
            TalosDefuseView view = CreateTalosView("R3", "spine");
            view.boss.defuseAvailable = true;
            view.boss.suppressed = true;
            view.items.Add(new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "CARRIED", "", "p1", 1, false, 0, reusable: true));
            view.inventory.Add("defuse-kit");

            // Steady at spine -> BeginDefuse
            TalosHandsFreeDecision begin = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.7f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 50f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.BeginDefuse, begin.action);
            Assert.AreEqual("defuse-kit", begin.itemId);
            Assert.AreEqual("spine", begin.nodeId);

            // Mid-hold -> SendHoldAck
            view.activeHold = new TalosHoldState("hold-d1", "defuse", "p1", "defuse-kit", "spine", 50000, 55000, 51500, 2500);
            TalosHandsFreeDecision ack = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 3.2f,
                currentlyHolding: true, activeChannelId: "hold-d1", holdElapsedSec: 2.5f,
                nextAckAt: 52.0f, nowSec: 52.5f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.SendHoldAck, ack.action);
            Assert.That(ack.progress01, Is.EqualTo(0.5f).Within(1e-3f));

            // At 5.0s -> FinishDefuse
            view.activeHold.remainingMs = 0;
            TalosHandsFreeDecision finish = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 5.7f,
                currentlyHolding: true, activeChannelId: "hold-d1", holdElapsedSec: 5.0f,
                nextAckAt: 56.0f, nowSec: 55.0f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.FinishDefuse, finish.action);
            Assert.AreEqual("hold-d1", finish.channelId);

            // Walk-away cancels on server
            view.activeHold.remainingMs = 2000;
            view.myNodeId = "hall";
            TalosHandsFreeDecision walkAway = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: true, activeChannelId: "hold-d1", holdElapsedSec: 3.0f,
                nextAckAt: 56.0f, nowSec: 53.0f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.CancelDefuse, walkAway.action);
            Assert.IsTrue(walkAway.sendServerCancel);

            // ALL-STOP cancels locally without server Cancel
            view.myNodeId = "spine";
            TalosHandsFreeDecision allStop = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: true, isStopped: true, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: true, activeChannelId: "hold-d1", holdElapsedSec: 3.0f,
                nextAckAt: 56.0f, nowSec: 53.0f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.CancelDefuse, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void Talos_DefuseYieldsToTeammateHoldAndRespects1sRetryBackoff()
        {
            TalosDefuseView view = CreateTalosView("R3", "spine");
            view.boss.defuseAvailable = true;
            view.defuseInProgressByOther = true;
            view.items.Add(new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "CARRIED", "", "p1", 1, false, 0, reusable: true));
            view.inventory.Add("defuse-kit");

            // Teammate already defusing -> yields (None)
            TalosHandsFreeDecision teammateHolding = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 60f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.None, teammateHolding.action);

            // Teammate releases, but 1.0s begin retry backoff is active -> None
            view.defuseInProgressByOther = false;
            TalosHandsFreeDecision backoff = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 60.5f, finishSent: false, nextBeginRetryAt: 61.0f);
            Assert.AreEqual(TalosHandsFreeAction.None, backoff.action);

            // Once backoff expires -> BeginDefuse
            TalosHandsFreeDecision ready = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.5f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 61.0f, finishSent: false, nextBeginRetryAt: 61.0f);
            Assert.AreEqual(TalosHandsFreeAction.BeginDefuse, ready.action);

            // Server hold adoption skips cancelled channel and adopts live defuse hold
            view.activeHold = new TalosHoldState("hold-t8", "defuse", "p1", "defuse-kit", "spine", 61000, 66000, 62500, 4000);
            Assert.IsFalse(TalosDefuseLogic.CanAdoptServerHold(view, currentlyHolding: false, "hold-t8", out _));
            Assert.IsTrue(TalosDefuseLogic.CanAdoptServerHold(view, currentlyHolding: false, "other", out TalosHoldState adopted));
            Assert.AreEqual("hold-t8", adopted.id);
        }

        [Test]
        public void Talos_AutoPickupStagedItemsOnSteadyStillnessWithBackoff()
        {
            TalosDefuseView view = CreateTalosView("PREP", "corner-b");
            view.items.Add(new TalosItemState("arc-wrench", "WRENCH", "Arc Wrench", "STAGED", "corner-b", "", 3, false));
            view.items.Add(new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "STAGED", "corner-b", "", 1, false, 0, reusable: true));

            // Steady >= 0.6s -> picks up DEFUSE_KIT before WRENCH
            TalosHandsFreeDecision pickup = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 0.65f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5f, finishSent: false);
            Assert.AreEqual(TalosHandsFreeAction.PickupItem, pickup.action);
            Assert.AreEqual("defuse-kit", pickup.itemId);

            // Backoff blocks immediate re-pickup
            TalosHandsFreeDecision backoff = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                view, actionsGated: false, isStopped: false, isStill: true, stillnessSeconds: 1.0f,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5.4f, finishSent: false, nextPickupRetryAt: 6.0f);
            Assert.AreEqual(TalosHandsFreeAction.None, backoff.action);
        }

        // =================================================================== Helpers

        private static DraculaMirrorView CreateDraculaView(string phase, string myNodeId)
        {
            var view = new DraculaMirrorView
            {
                scenarioId = DraculaMirrorLogic.DraculaScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                mirrorNodeId = DraculaMirrorLogic.DefaultMirrorNodeId
            };
            view.requiredWardNodes.Add("tribute-door");
            view.requiredWardNodes.Add("hall-fork");
            return view;
        }

        private static QueenVentSealView CreateQueenView(string phase, string myNodeId)
        {
            return new QueenVentSealView
            {
                scenarioId = QueenVentSealLogic.QueenScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                ventNodeId = QueenVentSealLogic.DefaultVentNodeId,
                doorNodeId = QueenVentSealLogic.DefaultDoorNodeId
            };
        }

        private static TalosDefuseView CreateTalosView(string phase, string myNodeId)
        {
            return new TalosDefuseView
            {
                scenarioId = TalosDefuseLogic.TalosScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                boss = new TalosBossState
                {
                    hp = 200,
                    maxHp = 200,
                    defuseNodeId = TalosDefuseLogic.DefaultDefuseNodeId,
                    ankleNodeId = TalosDefuseLogic.DefaultAnkleNodeId
                }
            };
        }
    }
}
#endif
