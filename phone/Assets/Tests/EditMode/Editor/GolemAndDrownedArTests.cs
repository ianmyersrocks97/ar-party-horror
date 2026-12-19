#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class GolemAndDrownedArTests
    {
        // =================================================================== Golem H8-01 Wipe Tests

        [Test]
        public void GolemParse_NullMalformedAndNonGolemSnapshotsReturnIsGolemFalse()
        {
            GolemWipeView fromNull = GolemWipeLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsGolem);
            Assert.IsNotNull(fromNull.golem);
            Assert.AreEqual(GolemWipeLogic.DefaultWipeNodeId, fromNull.golem.wipeNodeId);
            Assert.AreEqual(GolemWipeLogic.DefaultMaxRecoveries, fromNull.golem.maxRecoveries);

            GolemWipeView fromDrowned = GolemWipeLogic.Parse(new JObject
            {
                ["scenarioId"] = "H4-03.drowned-seal",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromDrowned.IsGolem);

            GolemWipeView malformed = GolemWipeLogic.Parse(new JObject
            {
                ["scenarioId"] = 777,
                ["at"] = "bad",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "max",
                    ["sanity"] = "ok",
                    ["downed"] = "nope",
                    ["inventory"] = "bad",
                    ["hold"] = 42
                },
                ["items"] = new JArray { JValue.CreateNull(), "bad", new JObject { ["typeId"] = "CHISEL" } },
                ["haunt"] = new JObject
                {
                    ["phase"] = 123,
                    ["golem"] = "not-an-object",
                    ["holds"] = new JArray { JValue.CreateNull(), "bad" },
                    ["enemies"] = new JArray { JValue.CreateNull(), 99 },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsGolem);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void GolemParse_FullSnapshotExtractsBossSuppressionRecoveriesLightItemsEnemiesAndHolds()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H8-01.golem-wipe",
                ["at"] = 45000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "mouth",
                    ["hp"] = 75,
                    ["sanity"] = 55,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "iron-chisel", "mezuzah-ward" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "wipe-hold-1",
                        ["kind"] = "wipe",
                        ["itemId"] = "iron-chisel",
                        ["nodeId"] = "mouth",
                        ["startedAt"] = 43500,
                        ["completeAt"] = 46500,
                        ["leaseExpiresAt"] = 46000,
                        ["remainingMs"] = 1500
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "iron-chisel",
                        ["typeId"] = "IRON_CHISEL",
                        ["label"] = "Iron Chisel",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 1,
                        ["reusable"] = true,
                        ["spent"] = false
                    },
                    new JObject
                    {
                        ["id"] = "mezuzah-ward",
                        ["typeId"] = "MEZUZAH_WARD",
                        ["label"] = "Mezuzah Ward",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 2,
                        ["spent"] = false,
                        ["readyAt"] = 40000
                    },
                    new JObject
                    {
                        ["id"] = "clay-mallet",
                        ["typeId"] = "CLAY_MALLET",
                        ["label"] = "Clay Mallet",
                        ["state"] = "STAGED",
                        ["nodeId"] = "corner-a",
                        ["uses"] = 3,
                        ["spent"] = false
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H8-01.golem-wipe",
                    ["phase"] = "R3",
                    ["golem"] = new JObject
                    {
                        ["hp"] = 80,
                        ["maxHp"] = 240,
                        ["suppressed"] = true,
                        ["suppressedRemainingMs"] = 6500,
                        ["suppressionWindowDamage"] = 90,
                        ["suppressionThreshold"] = 80,
                        ["recoveries"] = 2,
                        ["maxRecoveries"] = 3,
                        ["wipeAvailable"] = true,
                        ["wipeNodeId"] = "mouth",
                        ["lightState"] = "RED",
                        ["lightRemainingMs"] = 3200,
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "wipe-hold-1",
                            ["kind"] = "wipe",
                            ["playerId"] = "p1",
                            ["itemId"] = "iron-chisel",
                            ["nodeId"] = "mouth",
                            ["remainingMs"] = 1500
                        }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "sentinel-01", ["kind"] = "clay-sentinel", ["nodeId"] = "mouth", ["health"] = 30, ["alive"] = true },
                        new JObject { ["id"] = "warden-01", ["kind"] = "stone-warden", ["nodeId"] = "spine", ["health"] = 50, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "sentinel-01" }
                }
            };

            GolemWipeView view = GolemWipeLogic.Parse(snap);

            Assert.IsTrue(view.IsGolem);
            Assert.AreEqual(45000L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("mouth", view.myNodeId);
            Assert.AreEqual(80, view.golem.hp);
            Assert.AreEqual(240, view.golem.maxHp);
            Assert.IsTrue(view.golem.suppressed);
            Assert.AreEqual(6500, view.golem.suppressedRemainingMs);
            Assert.AreEqual(90, view.golem.suppressionWindowDamage);
            Assert.AreEqual(80, view.golem.suppressionThreshold);
            Assert.AreEqual(2, view.golem.recoveries);
            Assert.AreEqual(3, view.golem.maxRecoveries);
            Assert.IsTrue(view.golem.wipeAvailable);
            Assert.AreEqual("mouth", view.golem.wipeNodeId);
            Assert.AreEqual("RED", view.golem.lightState);
            Assert.AreEqual(3200, view.golem.lightRemainingMs);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("wipe-hold-1", view.activeHold.id);
            Assert.IsFalse(view.wipeInProgressByOther);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.AreEqual(1, view.strikeTargets.Count);

            // Teammate wiping sets wipeInProgressByOther = true
            ((JObject)snap["you"])["hold"] = JValue.CreateNull();
            ((JArray)((JObject)snap["haunt"])["holds"])[0]["playerId"] = "p2";
            GolemWipeView otherWiping = GolemWipeLogic.Parse(snap);
            Assert.IsTrue(otherWiping.wipeInProgressByOther);
        }

        [Test]
        public void GolemMezuzah_AllowedInR2AndR3WhenUnsuppressedAndShowsFallbackWithoutNativeVolumeBridge()
        {
            GolemWipeView view = CreateBaseGolemView("R2", "spine");
            view.sanity = 10;
            view.golem.suppressed = false;
            view.strikeTargets.Add("golem");
            view.items.Add(new GolemItemState("mezuzah-ward", "MEZUZAH_WARD", "Mezuzah Ward", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("mezuzah-ward");

            // Allowed in R2 when Golem is in 1-hop range (strikeTargets contains "golem")
            Assert.IsTrue(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out string r2ItemId));
            Assert.AreEqual("mezuzah-ward", r2ItemId);

            // Out of range (no "golem" in strikeTargets) -> blocked
            view.strikeTargets.Clear();
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));
            view.strikeTargets.Add("golem");

            // Allowed in R3
            view.phase = "R3";
            Assert.IsTrue(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out string r3ItemId));
            Assert.AreEqual("mezuzah-ward", r3ItemId);

            // Fallback tap button shown in hands-free mode without native Android volume bridge, hidden once bridge is active
            Assert.IsTrue(GolemWipeLogic.ShouldShowMezuzahFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: false, out string fbId));
            Assert.AreEqual("mezuzah-ward", fbId);
            Assert.IsFalse(GolemWipeLogic.ShouldShowMezuzahFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: true, out _));
            Assert.IsTrue(GolemWipeLogic.ShouldShowMezuzahFallbackButton(view, actionsGated: false, handsFreeMode: false, hasNativeVolumeBridge: true, out _));

            // Blocked in R1 / PREP
            view.phase = "R1";
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));
            view.phase = "PREP";
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));
        }

        [Test]
        public void GolemMezuzah_BlockedWhenAlreadySuppressedOrLowSanityOrCooldown()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "spine");
            view.strikeTargets.Add("golem");
            var mezuzah = new GolemItemState("mezuzah-ward", "MEZUZAH_WARD", "Mezuzah Ward", "CARRIED", "", "p1", 2, false, readyAt: 0);
            view.items.Add(mezuzah);
            view.inventory.Add("mezuzah-ward");

            // Already suppressed -> blocked
            view.golem.suppressed = true;
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));
            view.golem.suppressed = false;

            // Sanity < 10 -> blocked
            view.sanity = 9;
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));
            view.sanity = 40;

            // Cooldown active -> blocked
            view.serverAtMs = 10000;
            mezuzah.readyAt = 25000;
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));

            // Cooldown expired -> allowed
            view.serverAtMs = 25000;
            Assert.IsTrue(GolemWipeLogic.CanUseMezuzah(view, actionsGated: false, out _));

            // Actions gated -> blocked
            Assert.IsFalse(GolemWipeLogic.CanUseMezuzah(view, actionsGated: true, out _));
        }

        [Test]
        public void GolemAutoWipe_EligibilityRequiresWipeAvailableMouthNodeAndNoTeammateWipe()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.golem.wipeAvailable = true;
            view.items.Add(new GolemItemState("iron-chisel", "IRON_CHISEL", "Iron Chisel", "CARRIED", "", "p1", 1, false, 0, reusable: true));
            view.inventory.Add("iron-chisel");

            Assert.IsTrue(GolemWipeLogic.CanAutoWipeAtMouth(view, actionsGated: false, out string itemId));
            Assert.AreEqual("iron-chisel", itemId);

            // Not at mouth -> blocked
            view.myNodeId = "spine";
            Assert.IsFalse(GolemWipeLogic.CanAutoWipeAtMouth(view, actionsGated: false, out _));
            view.myNodeId = "mouth";

            // wipeAvailable false -> blocked
            view.golem.wipeAvailable = false;
            Assert.IsFalse(GolemWipeLogic.CanAutoWipeAtMouth(view, actionsGated: false, out _));
            view.golem.wipeAvailable = true;

            // Teammate wiping -> blocked
            view.wipeInProgressByOther = true;
            Assert.IsFalse(GolemWipeLogic.CanAutoWipeAtMouth(view, actionsGated: false, out _));
        }

        [Test]
        public void GolemHandsFreeCombat_PrioritizesNearestStrikableSentinelOverGolem()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.enemies.Add(new GolemEnemyState("warden-far", "stone-warden", "spine", 50, true));
            view.enemies.Add(new GolemEnemyState("sentinel-here", "clay-sentinel", "mouth", 30, true));
            view.strikeTargets.Add("warden-far");
            view.strikeTargets.Add("sentinel-here");

            Assert.IsTrue(GolemWipeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out GolemCombatCommand cmd));
            Assert.AreEqual(GolemCombatKind.StrikeEnemy, cmd.kind);
            Assert.AreEqual("sentinel-here", cmd.targetId);
        }

        [Test]
        public void GolemHandsFreeCombat_ReliesOnStrikeTargetsForGolemAndNeverSendsOutOfRangeHitGolem()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.golem.suppressed = false;
            view.golem.wipeAvailable = false;

            // Empty strikeTargets -> never guesses range with hitGolem (prevents OUT_OF_RANGE spam)
            Assert.IsFalse(GolemWipeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));

            // When server strikeTargets lists "golem", emits StrikeEnemy("golem")
            view.strikeTargets.Add("golem");
            Assert.IsTrue(GolemWipeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out GolemCombatCommand golemCmd));
            Assert.AreEqual(GolemCombatKind.StrikeEnemy, golemCmd.kind);
            Assert.AreEqual("golem", golemCmd.targetId);

            // Enemies in strikeTargets take priority over "golem"
            view.enemies.Add(new GolemEnemyState("sentinel-01", "clay-sentinel", "mouth", 30, true));
            view.strikeTargets.Add("sentinel-01");
            Assert.IsTrue(GolemWipeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out GolemCombatCommand enemyCmd));
            Assert.AreEqual(GolemCombatKind.StrikeEnemy, enemyCmd.kind);
            Assert.AreEqual("sentinel-01", enemyCmd.targetId);

            // When Golem is already suppressed and only "golem" is in strikeTargets -> do not strike
            view.strikeTargets.Clear();
            view.strikeTargets.Add("golem");
            view.golem.suppressed = true;
            Assert.IsFalse(GolemWipeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));
        }

        [Test]
        public void GolemHoldAdoptionAndBackoff_AdoptsServerWipeHoldAndEnforces1sRetryBackoff()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.golem.wipeAvailable = true;
            view.activeHold = new GolemHoldState("wipe-srv-1", "wipe", "p1", "iron-chisel", "mouth", 1000, 4000, 3500, 1800);

            // Adopts server-active wipe hold when no local hold is tracked
            Assert.IsTrue(GolemWipeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out GolemHoldState adopted));
            Assert.AreEqual("wipe-srv-1", adopted.id);

            // Does not adopt when already holding, downed, cancelled channel, or non-wipe kind
            Assert.IsFalse(GolemWipeLogic.CanAdoptServerHold(view, currentlyHolding: true, lastCancelledChannelId: null, out _));
            Assert.IsFalse(GolemWipeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "wipe-srv-1", out _));
            view.downed = true;
            Assert.IsFalse(GolemWipeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out _));
            view.downed = false;
            view.activeHold.kind = "revive";
            Assert.IsFalse(GolemWipeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out _));

            // While server already holds an active wipe, EvaluateAutoWipeStep does not re-send BeginWipe
            view.activeHold.kind = "wipe";
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 1.0f };
            GolemAutoWipeDecision waitAdopt = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyWiping: false,
                activeChannelId: null, wipeElapsedSec: 0f, nextAckAt: 0f, nowSec: 12.0f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.None, waitAdopt.action);

            // Retry backoff (1.0s) suppresses BeginWipe until beginRetryAfter elapses
            view.activeHold = null;
            Assert.AreEqual(1.0f, GolemWipeLogic.BeginRetryBackoffSeconds, 1e-4f);
            GolemAutoWipeDecision backedOff = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyWiping: false,
                activeChannelId: null, wipeElapsedSec: 0f, nextAckAt: 0f, nowSec: 10.5f, finishSent: false,
                beginRetryAfter: 11.0f);
            Assert.AreEqual(GolemAutoWipeAction.None, backedOff.action);

            GolemAutoWipeDecision afterBackoff = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyWiping: false,
                activeChannelId: null, wipeElapsedSec: 0f, nextAckAt: 0f, nowSec: 11.0f, finishSent: false,
                beginRetryAfter: 11.0f);
            Assert.AreEqual(GolemAutoWipeAction.BeginWipe, afterBackoff.action);
        }

        [Test]
        public void GolemAutoWipe_GazeLockStartsWipeEmits04sHeartbeatsAndFinishesAt3s()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.golem.wipeAvailable = true;
            view.items.Add(new GolemItemState("iron-chisel", "IRON_CHISEL", "Iron Chisel", "CARRIED", "", "p1", 1, false, 0, reusable: true));

            var detector = new SpatialMotionDetector();
            var tracker = default(GazeDwellTracker);
            Vector3 playerPos = new Vector3(0f, 1.6f, 0f);
            Vector3 mouthPos = new Vector3(0f, 1.6f, 1.2f);

            // Dwell for 0.8s -> gaze locks -> BeginWipe
            GazeLockState g1 = detector.EvaluateGazeDwell(ref tracker, playerPos, Vector3.forward, mouthPos, 0.85f, isStill: true, requiredDwellSeconds: 0.8f);
            Assert.IsTrue(g1.locked);

            GolemAutoWipeDecision startDec = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, g1, currentlyWiping: false,
                activeChannelId: null, wipeElapsedSec: 0f, nextAckAt: 0f, nowSec: 10.0f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.BeginWipe, startDec.action);
            Assert.AreEqual("iron-chisel", startDec.itemId);

            // At t=10.4s (elapsed 0.4s) with active channel -> SendHoldAck heartbeat
            GazeLockState gHold = detector.EvaluateGazeDwell(ref tracker, playerPos, Vector3.forward, mouthPos, 0.4f, isStill: true, requiredDwellSeconds: 0.8f);
            GolemAutoWipeDecision ackDec = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, gHold, currentlyWiping: true,
                activeChannelId: "wipe-ch-1", wipeElapsedSec: 0.4f, nextAckAt: 10.4f, nowSec: 10.4f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.SendHoldAck, ackDec.action);
            Assert.AreEqual("wipe-ch-1", ackDec.channelId);

            // At t=13.0s (elapsed 3.0s) -> FinishWipe
            GolemAutoWipeDecision finishDec = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, gHold, currentlyWiping: true,
                activeChannelId: "wipe-ch-1", wipeElapsedSec: 3.0f, nextAckAt: 13.2f, nowSec: 13.0f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.FinishWipe, finishDec.action);
            Assert.AreEqual("wipe-ch-1", finishDec.channelId);
            Assert.AreEqual(1.0f, finishDec.progress01, 1e-3f);
        }

        [Test]
        public void GolemAutoWipe_WalkAwayLookAwayOrTrackingLossCancelsHoldSafely()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "mouth");
            view.golem.wipeAvailable = true;

            var detector = new SpatialMotionDetector();
            var tracker = default(GazeDwellTracker);
            Vector3 mouthPos = new Vector3(0f, 1.6f, 1.2f);
            detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.6f, 0f), Vector3.forward, mouthPos, 1.0f, isStill: true, requiredDwellSeconds: 0.8f);

            // 1. Walk away (> 2.35m) cancels gaze & triggers CancelWipe with sendServerCancel = true
            GazeLockState walkedAway = detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.6f, -1.5f), Vector3.forward, mouthPos, 0.2f, isStill: true, requiredDwellSeconds: 0.8f);
            Assert.IsTrue(walkedAway.cancelled);
            GolemAutoWipeDecision cancelWalk = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, walkedAway, currentlyWiping: true,
                activeChannelId: "wipe-ch-2", wipeElapsedSec: 1.2f, nextAckAt: 2.0f, nowSec: 1.2f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.CancelWipe, cancelWalk.action);
            Assert.IsTrue(cancelWalk.sendServerCancel);

            // 2. Look away (> 32 deg) cancels gaze & triggers CancelWipe
            tracker.Reset();
            detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.6f, 0f), Vector3.forward, mouthPos, 1.0f, isStill: true, requiredDwellSeconds: 0.8f);
            GazeLockState lookedAway = detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.6f, 0f), Vector3.right, mouthPos, 0.2f, isStill: true, requiredDwellSeconds: 0.8f);
            Assert.IsTrue(lookedAway.cancelled);
            GolemAutoWipeDecision cancelLook = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: false, isStopped: false, lookedAway, currentlyWiping: true,
                activeChannelId: "wipe-ch-2", wipeElapsedSec: 1.2f, nextAckAt: 2.0f, nowSec: 1.2f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.CancelWipe, cancelLook.action);
            Assert.IsTrue(cancelLook.sendServerCancel);

            // 3. Tracking loss (actionsGated = true, isStopped = false) -> cancels with sendServerCancel = true
            GolemAutoWipeDecision cancelTracking = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: true, isStopped: false, new GazeLockState { locked = true }, currentlyWiping: true,
                activeChannelId: "wipe-ch-2", wipeElapsedSec: 1.2f, nextAckAt: 2.0f, nowSec: 1.2f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.CancelWipe, cancelTracking.action);
            Assert.IsTrue(cancelTracking.sendServerCancel);

            // 4. ALL-STOP (isStopped = true) -> cancels locally with sendServerCancel = false
            GolemAutoWipeDecision cancelAllStop = GolemWipeLogic.EvaluateAutoWipeStep(
                view, actionsGated: true, isStopped: true, new GazeLockState { locked = true }, currentlyWiping: true,
                activeChannelId: "wipe-ch-2", wipeElapsedSec: 1.2f, nextAckAt: 2.0f, nowSec: 1.2f, finishSent: false);
            Assert.AreEqual(GolemAutoWipeAction.CancelWipe, cancelAllStop.action);
            Assert.IsFalse(cancelAllStop.sendServerCancel);
        }

        [Test]
        public void GolemAutoPickupAndBanner_PrioritizesChiselAndFormatsHpRecoveriesAndLightAlerts()
        {
            GolemWipeView view = CreateBaseGolemView("R3", "hall");
            view.golem.hp = 120;
            view.golem.maxHp = 240;
            view.golem.recoveries = 2;
            view.golem.maxRecoveries = 3;
            view.golem.lightState = "RED";

            view.items.Add(new GolemItemState("clay-mallet", "CLAY_MALLET", "Clay Mallet", "STAGED", "hall", "", 3, false));
            view.items.Add(new GolemItemState("mezuzah-ward", "MEZUZAH_WARD", "Mezuzah Ward", "STAGED", "hall", "", 2, false));
            view.items.Add(new GolemItemState("iron-chisel", "IRON_CHISEL", "Iron Chisel", "STAGED", "hall", "", 1, false, 0, reusable: true));

            GolemItemState picked = GolemWipeLogic.FindAutoPickupItem(view, actionsGated: false);
            Assert.IsNotNull(picked);
            Assert.AreEqual("iron-chisel", picked.id);

            string banner = GolemWipeLogic.FormatStatusBanner(view);
            StringAssert.Contains("RED LIGHT", banner);
            StringAssert.Contains("120/240 HP", banner);
            StringAssert.Contains("REC 2/3", banner);

            view.golem.outcome = GolemWipeLogic.WipeOutcomeWon;
            Assert.AreEqual("ALEPH WIPED — GOLEM UNMADE", GolemWipeLogic.FormatStatusBanner(view));
        }

        // =================================================================== Drowned H4-03 Seal Tests

        [Test]
        public void DrownedParse_NullMalformedAndNonDrownedSnapshotsReturnIsDrownedFalse()
        {
            DrownedSealView fromNull = DrownedSealLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsDrowned);
            Assert.AreEqual(DrownedSealLogic.DefaultSaltNodeId, fromNull.flood.saltNodeId);
            Assert.AreEqual(DrownedSealLogic.DefaultPourNodeId, fromNull.flood.pourNodeId);
            Assert.AreEqual(DrownedSealLogic.DefaultPlaceNodeId, fromNull.flood.placeNodeId);
            Assert.AreEqual(DrownedSealLogic.DefaultMaxWaterLevel, fromNull.flood.maxWaterLevel);

            DrownedSealView fromGolem = DrownedSealLogic.Parse(new JObject
            {
                ["scenarioId"] = "H8-01.golem-wipe",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromGolem.IsDrowned);

            DrownedSealView malformed = DrownedSealLogic.Parse(new JObject
            {
                ["scenarioId"] = 999,
                ["haunt"] = new JObject
                {
                    ["phase"] = 42,
                    ["flood"] = "bad",
                    ["enemies"] = "bad",
                    ["strikeTargets"] = 123
                },
                ["items"] = new JArray { JValue.CreateNull(), 55 },
                ["players"] = new JArray { JValue.CreateNull(), "bad" }
            });
            Assert.IsFalse(malformed.IsDrowned);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.players);
        }

        [Test]
        public void DrownedParse_FullSnapshotExtractsFloodStateItemsEnemiesPlayersAndHolds()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H4-03.drowned-seal",
                ["at"] = 60000,
                ["you"] = new JObject
                {
                    ["id"] = "p2",
                    ["nodeId"] = "mouth",
                    ["hp"] = 90,
                    ["sanity"] = 80,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "blessing-flask" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "pour-1",
                        ["kind"] = "pour",
                        ["itemId"] = "blessing-flask",
                        ["nodeId"] = "mouth",
                        ["remainingMs"] = 1800
                    }
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["name"] = "Alice", ["nodeId"] = "tribute-door", ["connected"] = true },
                    new JObject { ["id"] = "p2", ["name"] = "Bob", ["nodeId"] = "mouth", ["connected"] = true }
                },
                ["items"] = new JArray
                {
                    new JObject { ["id"] = "sea-salt", ["typeId"] = "SEA_SALT", ["label"] = "Sea Salt", ["state"] = "SPENT", ["uses"] = 0, ["spent"] = true },
                    new JObject { ["id"] = "blessing-flask", ["typeId"] = "BLESSING_FLASK", ["label"] = "Blessing Flask", ["state"] = "CARRIED", ["carriedBy"] = "p2", ["uses"] = 1 },
                    new JObject { ["id"] = "silver-bell", ["typeId"] = "SILVER_BELL", ["label"] = "Silver Bell", ["state"] = "STAGED", ["nodeId"] = "hall", ["uses"] = 2 },
                    new JObject { ["id"] = "drowned-relic", ["typeId"] = "DROWNED_RELIC", ["label"] = "Drowned Relic", ["state"] = "STAGED", ["nodeId"] = "spine", ["uses"] = 1, ["reusable"] = true }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H4-03.drowned-seal",
                    ["phase"] = "R2",
                    ["flood"] = new JObject
                    {
                        ["waterLevel"] = 2,
                        ["maxWaterLevel"] = 4,
                        ["floodedNodes"] = new JArray { "corner-a", "hall-fork" },
                        ["timerRemainingMs"] = 42000,
                        ["salted"] = true,
                        ["saltedBy"] = "p1",
                        ["poured"] = false,
                        ["pouredBy"] = JValue.CreateNull(),
                        ["relicCarriedBy"] = JValue.CreateNull(),
                        ["relicNodeId"] = "spine",
                        ["placed"] = false,
                        ["saltNodeId"] = "tribute-door",
                        ["pourNodeId"] = "mouth",
                        ["placeNodeId"] = "corner-b"
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "wraith-01", ["kind"] = "tide-wraith", ["nodeId"] = "mouth", ["health"] = 30, ["alive"] = true },
                        new JObject { ["id"] = "shade-01", ["kind"] = "undertow-shade", ["nodeId"] = "corner-a", ["health"] = 40, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "wraith-01" }
                }
            };

            DrownedSealView view = DrownedSealLogic.Parse(snap);

            Assert.IsTrue(view.IsDrowned);
            Assert.AreEqual(2, view.flood.waterLevel);
            Assert.AreEqual(4, view.flood.maxWaterLevel);
            Assert.AreEqual(2, view.flood.floodedNodes.Count);
            Assert.AreEqual(42000, view.flood.timerRemainingMs);
            Assert.IsTrue(view.flood.salted);
            Assert.AreEqual("p1", view.flood.saltedBy);
            Assert.IsFalse(view.flood.poured);
            Assert.AreEqual("spine", view.flood.relicNodeId);
            Assert.AreEqual(2, view.ActivePlayerCount);
            Assert.IsTrue(view.IsMultiplayer);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("pour-1", view.activeHold.id);
            Assert.AreEqual(4, view.items.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.AreEqual(1, view.strikeTargets.Count);
        }

        [Test]
        public void DrownedRitual_SequentialSaltPourCarryPlaceEnforcedInOrder()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "mouth", solo: true);
            view.items.Add(new DrownedItemState("sea-salt", "SEA_SALT", "Sea Salt", "CARRIED", "", "p1", 1, false));
            view.items.Add(new DrownedItemState("blessing-flask", "BLESSING_FLASK", "Blessing Flask", "CARRIED", "", "p1", 1, false));
            view.items.Add(new DrownedItemState("drowned-relic", "DROWNED_RELIC", "Drowned Relic", "STAGED", "spine", "", 1, false, 0, reusable: true));

            // Ritual steps are strictly R3-only (matching drowned-haunt.js WRONG_PHASE guard in R1/R2)
            view.phase = "R1";
            view.myNodeId = "tribute-door";
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out _));
            view.phase = "R2";
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out _));
            view.phase = "R3";
            view.myNodeId = "mouth";

            // Cannot Pour before Salted
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out _));

            // Step 1: Salt at tribute-door (5s)
            view.myNodeId = "tribute-door";
            Assert.IsTrue(DrownedSealLogic.ResolveActiveRitualStep(view, false, out DrownedRitualKind sKind, out string sNode, out string sItem, out float sDur, out _));
            Assert.AreEqual(DrownedRitualKind.Salt, sKind);
            Assert.AreEqual("tribute-door", sNode);
            Assert.AreEqual("sea-salt", sItem);
            Assert.AreEqual(5.0f, sDur, 1e-3f);

            // Step 2: After Salt, Pour at mouth (3s)
            view.flood.salted = true;
            view.flood.saltedBy = "p1";
            view.myNodeId = "mouth";
            Assert.IsTrue(DrownedSealLogic.ResolveActiveRitualStep(view, false, out DrownedRitualKind pKind, out string pNode, out string pItem, out float pDur, out _));
            Assert.AreEqual(DrownedRitualKind.Pour, pKind);
            Assert.AreEqual("mouth", pNode);
            Assert.AreEqual("blessing-flask", pItem);
            Assert.AreEqual(3.0f, pDur, 1e-3f);

            // Cannot Place before carrying relic
            view.flood.poured = true;
            view.flood.pouredBy = "p1";
            view.myNodeId = "corner-b";
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out _));

            // Step 3 -> Step 4: Carrying relic enables Place at corner-b (3s)
            view.flood.relicCarriedBy = "p1";
            view.items[2].state = "CARRIED";
            view.items[2].carriedBy = "p1";
            Assert.IsTrue(DrownedSealLogic.ResolveActiveRitualStep(view, false, out DrownedRitualKind plKind, out string plNode, out string plItem, out float plDur, out _));
            Assert.AreEqual(DrownedRitualKind.Place, plKind);
            Assert.AreEqual("corner-b", plNode);
            Assert.AreEqual("drowned-relic", plItem);
            Assert.AreEqual(3.0f, plDur, 1e-3f);
        }

        [Test]
        public void DrownedDistinctRoles_SoloPlayerCanCompleteSaltPourCarryAndPlace()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "mouth", solo: true);
            view.flood.salted = true;
            view.flood.saltedBy = "p1";

            // Solo player who salted CAN still pour
            Assert.IsFalse(view.IsMultiplayer);
            Assert.IsTrue(DrownedSealLogic.CanPourRole(view, out string pourHint));
            Assert.AreEqual("", pourHint);

            // Solo player who salted and poured CAN still carry the relic
            view.flood.poured = true;
            view.flood.pouredBy = "p1";
            Assert.IsTrue(DrownedSealLogic.CanCarryRelicRole(view, out string carryHint));
            Assert.AreEqual("", carryHint);
        }

        [Test]
        public void DrownedDistinctRoles_MultiplayerBlocksSalterFromPouringWithTeammateHint()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "mouth", solo: false);
            view.flood.salted = true;
            view.flood.saltedBy = "p1";
            view.flood.poured = false;
            view.items.Add(new DrownedItemState("blessing-flask", "BLESSING_FLASK", "Blessing Flask", "CARRIED", "", "p1", 1, false));

            Assert.IsTrue(view.IsMultiplayer);
            Assert.IsFalse(DrownedSealLogic.CanPourRole(view, out string hint));
            Assert.AreEqual(DrownedSealLogic.TeammateMustPourHint, hint);
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out string stepHint));
            Assert.AreEqual(DrownedSealLogic.TeammateMustPourHint, stepHint);

            string banner = DrownedSealLogic.FormatStatusBanner(view);
            StringAssert.Contains("TEAMMATE MUST POUR", banner);

            // Teammate p2 IS allowed to pour
            view.myId = "p2";
            Assert.IsTrue(DrownedSealLogic.CanPourRole(view, out string p2Hint));
            Assert.AreEqual("", p2Hint);
        }

        [Test]
        public void DrownedDistinctRoles_DownedTeammateIn2PlayerGameAllowsSoloLivingPlayerToPour()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "mouth", solo: false);
            view.players[1].downed = true; // Teammate p2 is connected but downed
            view.flood.salted = true;
            view.flood.saltedBy = "p1";
            view.flood.poured = false;
            view.items.Add(new DrownedItemState("blessing-flask", "BLESSING_FLASK", "Blessing Flask", "CARRIED", "", "p1", 1, false));

            // Only living connected players count (matching server canPerformPourRole)
            Assert.AreEqual(1, view.ActivePlayerCount);
            Assert.IsFalse(view.IsMultiplayer);
            Assert.IsTrue(DrownedSealLogic.CanPourRole(view, out string hint));
            Assert.AreEqual("", hint);

            Assert.IsTrue(DrownedSealLogic.ResolveActiveRitualStep(
                view, actionsGated: false, out DrownedRitualKind kind, out string node, out string item, out float dur, out string stepHint));
            Assert.AreEqual(DrownedRitualKind.Pour, kind);
            Assert.AreEqual("mouth", node);
            Assert.AreEqual("blessing-flask", item);
            Assert.AreEqual(3.0f, dur, 1e-3f);
            Assert.AreEqual("", stepHint);

            string banner = DrownedSealLogic.FormatStatusBanner(view);
            Assert.IsFalse(banner.Contains("TEAMMATE MUST POUR"));
        }

        [Test]
        public void DrownedHoldAdoptionBackoffAndErrorCodes_AdoptsSaltPourPlaceHoldsAndHandlesExactServerErrors()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "tribute-door", solo: true);
            view.items.Add(new DrownedItemState("sea-salt", "SEA_SALT", "Sea Salt", "CARRIED", "", "p1", 1, false));

            // Adopts salt, pour, and place server holds
            string[] kinds = { "salt", "pour", "place" };
            DrownedRitualKind[] expectedKinds = { DrownedRitualKind.Salt, DrownedRitualKind.Pour, DrownedRitualKind.Place };
            for (int i = 0; i < kinds.Length; i++)
            {
                view.activeHold = new DrownedHoldState("srv-hold-" + i, kinds[i], "p1", "sea-salt", "tribute-door", 1000, 6000, 5500, 2500);
                Assert.IsTrue(DrownedSealLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out DrownedHoldState adopted, out DrownedRitualKind ritualKind));
                Assert.AreEqual("srv-hold-" + i, adopted.id);
                Assert.AreEqual(expectedKinds[i], ritualKind);
            }

            // Ignores already-cancelled hold, unknown hold kinds, downed, or already holding
            view.activeHold = new DrownedHoldState("srv-salt-1", "salt", "p1", "sea-salt", "tribute-door", 1000, 6000, 5500, 2500);
            Assert.IsFalse(DrownedSealLogic.CanAdoptServerHold(view, currentlyHolding: true, lastCancelledChannelId: null, out _, out _));
            Assert.IsFalse(DrownedSealLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "srv-salt-1", out _, out _));
            view.activeHold.kind = "revive";
            Assert.IsFalse(DrownedSealLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out _, out _));

            // Does not re-send BeginSalt while server hold is present or during 1.0s retry backoff
            view.activeHold.kind = "salt";
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 1.0f };
            DrownedAutoRitualDecision waitAdopt = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyHolding: false,
                activeRitualKind: DrownedRitualKind.None, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5.0f, finishSent: false);
            Assert.AreEqual(DrownedAutoRitualAction.None, waitAdopt.action);

            view.activeHold = null;
            Assert.AreEqual(1.0f, DrownedSealLogic.BeginRetryBackoffSeconds, 1e-4f);
            DrownedAutoRitualDecision backedOff = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyHolding: false,
                activeRitualKind: DrownedRitualKind.None, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5.4f, finishSent: false, beginRetryAfter: 6.0f);
            Assert.AreEqual(DrownedAutoRitualAction.None, backedOff.action);

            DrownedAutoRitualDecision afterBackoff = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lockedGaze, currentlyHolding: false,
                activeRitualKind: DrownedRitualKind.None, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 6.0f, finishSent: false, beginRetryAfter: 6.0f);
            Assert.AreEqual(DrownedAutoRitualAction.BeginSalt, afterBackoff.action);

            // Exact drowned-haunt.js error codes handled
            string[] exactServerErrors =
            {
                "SALT_REQUIRED",
                "POUR_REQUIRED",
                "ROLE_CONFLICT",
                "SALT_IN_PROGRESS",
                "POUR_IN_PROGRESS",
                "PLACE_IN_PROGRESS",
                "ALREADY_CHANNELLING"
            };
            for (int i = 0; i < exactServerErrors.Length; i++)
            {
                Assert.IsTrue(DrownedSealLogic.IsBeginHoldErrorCode(exactServerErrors[i]), "Missing server error code: " + exactServerErrors[i]);
            }
        }

        [Test]
        public void DrownedDistinctRoles_MultiplayerBlocksPourerAndSalterFromCarryingRelicIn3PlayerParty()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "spine", solo: false);
            view.players.Add(new DrownedPlayerSummary("p3", "Charlie", "hall"));
            view.flood.salted = true;
            view.flood.saltedBy = "p1";
            view.flood.poured = true;
            view.flood.pouredBy = "p2";
            view.flood.relicCarriedBy = "";

            // p1 (salter) blocked in 3-player party
            view.myId = "p1";
            Assert.IsFalse(DrownedSealLogic.CanCarryRelicRole(view, out string h1));
            Assert.AreEqual(DrownedSealLogic.TeammateMustCarryHint, h1);

            // p2 (pourer) blocked in 3-player party
            view.myId = "p2";
            Assert.IsFalse(DrownedSealLogic.CanCarryRelicRole(view, out string h2));
            Assert.AreEqual(DrownedSealLogic.TeammateMustCarryHint, h2);

            // p3 (third teammate) eligible
            view.myId = "p3";
            Assert.IsTrue(DrownedSealLogic.CanCarryRelicRole(view, out string h3));
            Assert.AreEqual("", h3);
        }

        [Test]
        public void DrownedFloodedNode_DetectsFloodedPositionAndFormatsDryNodeWarningInBanner()
        {
            DrownedSealView view = CreateBaseDrownedView("R2", "corner-a", solo: true);
            view.flood.waterLevel = 3;
            view.flood.maxWaterLevel = 4;
            view.flood.timerRemainingMs = 28500;
            view.flood.floodedNodes.Add("corner-a");
            view.flood.floodedNodes.Add("hall-fork");

            Assert.IsTrue(view.IsStandingOnFloodedNode);
            string warnBanner = DrownedSealLogic.FormatStatusBanner(view);
            StringAssert.Contains("FLOODED NODE", warnBanner);
            StringAssert.Contains("WATER 3/4", warnBanner);
            StringAssert.Contains("29s", warnBanner);

            // Moving to dry node clears warning
            view.myNodeId = "mouth";
            Assert.IsFalse(view.IsStandingOnFloodedNode);
            string dryBanner = DrownedSealLogic.FormatStatusBanner(view);
            Assert.IsFalse(dryBanner.Contains("FLOODED NODE"));
            StringAssert.Contains("WATER 3/4", dryBanner);
        }

        [Test]
        public void DrownedRelicDrop_ResetsCarryingStateAndReEnablesPickupForEligiblePlayer()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "corner-b", solo: true);
            view.flood.salted = true;
            view.flood.saltedBy = "p1";
            view.flood.poured = true;
            view.flood.pouredBy = "p1";
            view.flood.relicCarriedBy = "p1";
            var relic = new DrownedItemState("drowned-relic", "DROWNED_RELIC", "Drowned Relic", "CARRIED", "", "p1", 1, false, 0, reusable: true);
            view.items.Add(relic);

            Assert.IsTrue(view.IsCarryingRelic);
            Assert.IsTrue(DrownedSealLogic.ResolveActiveRitualStep(view, false, out DrownedRitualKind kindBeforeDrop, out _, out _, out _, out _));
            Assert.AreEqual(DrownedRitualKind.Place, kindBeforeDrop);

            // Simulate relic dropped on spine (player downed / dropped)
            view.flood.relicCarriedBy = "";
            view.flood.relicNodeId = "spine";
            relic.state = "STAGED";
            relic.carriedBy = "";
            relic.nodeId = "spine";

            Assert.IsFalse(view.IsCarryingRelic);
            Assert.IsFalse(DrownedSealLogic.ResolveActiveRitualStep(view, false, out _, out _, out _, out _, out _));

            // Walking onto spine re-enables auto-pickup of dropped relic
            view.myNodeId = "spine";
            DrownedItemState pickup = DrownedSealLogic.FindAutoPickupItem(view, actionsGated: false);
            Assert.IsNotNull(pickup);
            Assert.AreEqual("drowned-relic", pickup.id);
        }

        [Test]
        public void DrownedAutoPickup_GatesDrownedRelicUntilPouredAndPrioritizesRelicOverSalt()
        {
            DrownedSealView view = CreateBaseDrownedView("R2", "spine", solo: true);
            view.flood.salted = true;
            view.flood.poured = false;
            view.items.Add(new DrownedItemState("sea-salt", "SEA_SALT", "Sea Salt", "STAGED", "spine", "", 1, false));
            view.items.Add(new DrownedItemState("drowned-relic", "DROWNED_RELIC", "Drowned Relic", "STAGED", "spine", "", 1, false, 0, reusable: true));

            // Before poured == true, relic is NOT pickable; sea-salt is picked
            DrownedItemState beforePour = DrownedSealLogic.FindAutoPickupItem(view, actionsGated: false);
            Assert.IsNotNull(beforePour);
            Assert.AreEqual("sea-salt", beforePour.id);

            // After poured == true, relic takes top pickup priority
            view.flood.poured = true;
            DrownedItemState afterPour = DrownedSealLogic.FindAutoPickupItem(view, actionsGated: false);
            Assert.IsNotNull(afterPour);
            Assert.AreEqual("drowned-relic", afterPour.id);
        }

        [Test]
        public void DrownedAutoRitual_GazeDwellStartsSaltAndCancelsOnLookAwayWalkAwayOrAllStop()
        {
            DrownedSealView view = CreateBaseDrownedView("R3", "tribute-door", solo: true);
            view.items.Add(new DrownedItemState("sea-salt", "SEA_SALT", "Sea Salt", "CARRIED", "", "p1", 1, false));

            var detector = new SpatialMotionDetector();
            var tracker = default(GazeDwellTracker);
            Vector3 doorPos = new Vector3(0f, 1.5f, 1.1f);

            // Lock gaze -> BeginSalt (5s)
            GazeLockState locked = detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.5f, 0f), Vector3.forward, doorPos, 0.9f, isStill: true, requiredDwellSeconds: 0.8f);
            Assert.IsTrue(locked.locked);
            DrownedAutoRitualDecision startSalt = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, locked, currentlyHolding: false,
                activeRitualKind: DrownedRitualKind.None, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 5.0f, finishSent: false);
            Assert.AreEqual(DrownedAutoRitualAction.BeginSalt, startSalt.action);
            Assert.AreEqual("sea-salt", startSalt.itemId);
            Assert.AreEqual(5.0f, startSalt.durationSeconds, 1e-3f);

            // At 5.0s elapsed -> FinishSalt
            DrownedAutoRitualDecision finishSalt = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, locked, currentlyHolding: true,
                activeRitualKind: DrownedRitualKind.Salt, activeChannelId: "salt-ch-1", holdElapsedSec: 5.0f,
                nextAckAt: 10.2f, nowSec: 10.0f, finishSent: false);
            Assert.AreEqual(DrownedAutoRitualAction.FinishSalt, finishSalt.action);

            // Look away during hold -> CancelRitual (sendServerCancel = true)
            GazeLockState lookedAway = detector.EvaluateGazeDwell(ref tracker, new Vector3(0f, 1.5f, 0f), Vector3.left, doorPos, 0.2f, isStill: true, requiredDwellSeconds: 0.8f);
            Assert.IsTrue(lookedAway.cancelled);
            DrownedAutoRitualDecision cancelLook = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: false, isStopped: false, lookedAway, currentlyHolding: true,
                activeRitualKind: DrownedRitualKind.Salt, activeChannelId: "salt-ch-1", holdElapsedSec: 1.5f,
                nextAckAt: 2.0f, nowSec: 6.5f, finishSent: false);
            Assert.AreEqual(DrownedAutoRitualAction.CancelRitual, cancelLook.action);
            Assert.IsTrue(cancelLook.sendServerCancel);

            // ALL-STOP cancels locally with sendServerCancel = false
            DrownedAutoRitualDecision cancelStop = DrownedSealLogic.EvaluateAutoRitualStep(
                view, actionsGated: true, isStopped: true, locked, currentlyHolding: true,
                activeRitualKind: DrownedRitualKind.Salt, activeChannelId: "salt-ch-1", holdElapsedSec: 1.5f,
                nextAckAt: 2.0f, nowSec: 6.5f, finishSent: false);
            Assert.AreEqual(DrownedAutoRitualAction.CancelRitual, cancelStop.action);
            Assert.IsFalse(cancelStop.sendServerCancel);
        }

        [Test]
        public void DrownedHandsFreeCombat_StrikesNearestWraithOrRepelsDrownedWith20Damage()
        {
            DrownedSealView view = CreateBaseDrownedView("R2", "mouth", solo: true);
            view.enemies.Add(new DrownedEnemyState("shade-far", "undertow-shade", "corner-a", 40, true));
            view.enemies.Add(new DrownedEnemyState("wraith-near", "tide-wraith", "mouth", 25, true));
            view.strikeTargets.Add("shade-far");
            view.strikeTargets.Add("wraith-near");

            Assert.IsTrue(DrownedSealLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out DrownedCombatCommand enemyCmd));
            Assert.AreEqual(DrownedCombatKind.StrikeEnemy, enemyCmd.kind);
            Assert.AreEqual("wraith-near", enemyCmd.targetId);

            // With no authoritative strikeTargets -> returns false (avoids blind OUT_OF_RANGE HitDrowned)
            view.strikeTargets.Clear();
            Assert.IsFalse(DrownedSealLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));

            // When drowned-ghost is in authoritative strikeTargets -> strikes drowned-ghost
            view.strikeTargets.Add("drowned-ghost");
            Assert.IsTrue(DrownedSealLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out DrownedCombatCommand bossCmd));
            Assert.AreEqual(DrownedCombatKind.StrikeEnemy, bossCmd.kind);
            Assert.AreEqual("drowned-ghost", bossCmd.targetId);
        }

        // =================================================================== 6-Haunt MinotaurView & BreatherShop Anchor Tests

        [Test]
        public void MinotaurView_IdentifiesAllSixHauntsAndIsNonMinotaurHauntFlags()
        {
            var minotaur = new MinotaurView { scenarioId = "minotaur" };
            Assert.IsFalse(minotaur.IsDraculaHaunt);
            Assert.IsFalse(minotaur.IsQueenHaunt);
            Assert.IsFalse(minotaur.IsTalosHaunt);
            Assert.IsFalse(minotaur.IsGolemHaunt);
            Assert.IsFalse(minotaur.IsDrownedHaunt);
            Assert.IsFalse(minotaur.IsNonMinotaurHaunt);

            var dracula = new MinotaurView { scenarioId = "H6-01.dracula" };
            Assert.IsTrue(dracula.IsDraculaHaunt);
            Assert.IsTrue(dracula.IsNonMinotaurHaunt);

            var queen = new MinotaurView { scenarioId = "H3-01.the-queen" };
            Assert.IsTrue(queen.IsQueenHaunt);
            Assert.IsTrue(queen.IsNonMinotaurHaunt);

            var talos = new MinotaurView { scenarioId = "H10-01.talos" };
            Assert.IsTrue(talos.IsTalosHaunt);
            Assert.IsTrue(talos.IsNonMinotaurHaunt);

            var golem = new MinotaurView { scenarioId = "H8-01.golem-wipe" };
            Assert.IsTrue(golem.IsGolemHaunt);
            Assert.IsFalse(golem.IsDrownedHaunt);
            Assert.IsTrue(golem.IsNonMinotaurHaunt);

            var drowned = new MinotaurView { scenarioId = "H4-03.drowned-seal" };
            Assert.IsTrue(drowned.IsDrownedHaunt);
            Assert.IsFalse(drowned.IsGolemHaunt);
            Assert.IsTrue(drowned.IsNonMinotaurHaunt);
        }

        [Test]
        public void BreatherShopAnchor_ReservesNonOverlapping044To086BandForAllFiveNonMinotaurHaunts()
        {
            var populatedShop = new BreatherShopView();
            populatedShop.catalog.Add(new ShopCatalogEntry("medkit", "S1", "Medkit", 20, 1, "self", "Heal"));

            string[] nonMinotaurScenarios =
            {
                "H6-01.dracula",
                "H3-01.the-queen",
                "H10-01.talos",
                "H8-01.golem-wipe",
                "H4-03.drowned-seal"
            };

            for (int i = 0; i < nonMinotaurScenarios.Length; i++)
            {
                var clientView = new MinotaurView { scenarioId = nonMinotaurScenarios[i] };
                float minY = BreatherShopLogic.ResolveBreatherPanelMinY(clientView, populatedShop);
                Assert.AreEqual(
                    BreatherShopLogic.NonShopHauntBreatherPanelMinY,
                    minY,
                    1e-4f,
                    "Expected y=0.44 anchor for scenario " + nonMinotaurScenarios[i]);
            }
        }

        [Test]
        public void BreatherShopAnchor_Uses033To086OnlyForMinotaurWithNonEmptyCatalog()
        {
            var minotaurView = new MinotaurView { scenarioId = "minotaur" };

            var populatedShop = new BreatherShopView();
            populatedShop.catalog.Add(new ShopCatalogEntry("medkit", "S1", "Medkit", 20, 1, "self", "Heal"));
            Assert.AreEqual(
                BreatherShopLogic.DefaultBreatherPanelMinY,
                BreatherShopLogic.ResolveBreatherPanelMinY(minotaurView, populatedShop),
                1e-4f);

            var emptyShop = new BreatherShopView();
            Assert.AreEqual(
                BreatherShopLogic.NonShopHauntBreatherPanelMinY,
                BreatherShopLogic.ResolveBreatherPanelMinY(minotaurView, emptyShop),
                1e-4f);
        }

        // =================================================================== Helpers

        private static GolemWipeView CreateBaseGolemView(string phase, string myNodeId)
        {
            return new GolemWipeView
            {
                scenarioId = GolemWipeLogic.GolemScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                golem = new GolemBossState
                {
                    hp = 240,
                    maxHp = 240,
                    maxRecoveries = 3,
                    wipeNodeId = GolemWipeLogic.DefaultWipeNodeId
                }
            };
        }

        private static DrownedSealView CreateBaseDrownedView(string phase, string myNodeId, bool solo)
        {
            var view = new DrownedSealView
            {
                scenarioId = DrownedSealLogic.DrownedScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                flood = new DrownedFloodState
                {
                    waterLevel = 1,
                    maxWaterLevel = 4,
                    timerRemainingMs = 60000,
                    saltNodeId = DrownedSealLogic.DefaultSaltNodeId,
                    pourNodeId = DrownedSealLogic.DefaultPourNodeId,
                    placeNodeId = DrownedSealLogic.DefaultPlaceNodeId
                }
            };

            view.players.Add(new DrownedPlayerSummary("p1", "Alice", myNodeId));
            if (!solo)
            {
                view.players.Add(new DrownedPlayerSummary("p2", "Bob", "hall"));
            }
            return view;
        }
    }
}
#endif
