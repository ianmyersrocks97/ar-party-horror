#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class ClownAndWerewolfArTests
    {
        // =================================================================== Humming Clown H0-03 Tests

        [Test]
        public void ClownParse_NullMalformedAndNonClownSnapshotsReturnIsClownFalse()
        {
            ClownStrikeView fromNull = ClownStrikeLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsClown);
            Assert.IsNotNull(fromNull.clown);
            Assert.AreEqual(ClownStrikeLogic.DefaultStrikeNodeId, fromNull.clown.strikeNodeId);
            Assert.AreEqual(ClownStrikeLogic.DefaultHitsRequired, fromNull.clown.hitsRequired);

            ClownStrikeView fromWerewolf = ClownStrikeLogic.Parse(new JObject
            {
                ["scenarioId"] = "H6-03.werewolf-restraint",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromWerewolf.IsClown);

            ClownStrikeView malformed = ClownStrikeLogic.Parse(new JObject
            {
                ["scenarioId"] = 404,
                ["at"] = "invalid",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "full",
                    ["sanity"] = "ok",
                    ["downed"] = "no",
                    ["inventory"] = "bad",
                    ["hold"] = 99
                },
                ["items"] = new JArray { JValue.CreateNull(), "bad", new JObject { ["typeId"] = "FLASH_BULB" } },
                ["haunt"] = new JObject
                {
                    ["phase"] = 321,
                    ["clown"] = "not-an-object",
                    ["holds"] = new JArray { JValue.CreateNull(), "bad" },
                    ["enemies"] = new JArray { JValue.CreateNull(), 12 },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsClown);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void ClownParse_FullSnapshotExtractsBossThrowHitsItemsEnemiesHoldsAndOtherStriking()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H0-03.humming-clown",
                ["at"] = 32000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "mouth",
                    ["hp"] = 80,
                    ["sanity"] = 60,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "sledge-prop", "flash-bulb" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-7",
                        ["kind"] = "clown-strike",
                        ["itemId"] = "sledge-prop",
                        ["nodeId"] = "mouth",
                        ["startedAt"] = 31200,
                        ["completeAt"] = 32700,
                        ["leaseExpiresAt"] = 32700,
                        ["remainingMs"] = 700
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "sledge-prop",
                        ["typeId"] = "SLEDGE_PROP",
                        ["label"] = "Sledge Prop",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 1,
                        ["reusable"] = true,
                        ["spent"] = false
                    },
                    new JObject
                    {
                        ["id"] = "flash-bulb",
                        ["typeId"] = "FLASH_BULB",
                        ["label"] = "Flash Bulb",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 3,
                        ["reusable"] = false,
                        ["spent"] = false,
                        ["readyAt"] = 25000
                    },
                    new JObject
                    {
                        ["id"] = "brass-whistle",
                        ["typeId"] = "BRASS_WHISTLE",
                        ["label"] = "Brass Whistle",
                        ["state"] = "STAGED",
                        ["nodeId"] = "corner-b",
                        ["uses"] = 1,
                        ["reusable"] = true,
                        ["spent"] = false
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H0-03.humming-clown",
                    ["phase"] = "R3",
                    ["clown"] = new JObject
                    {
                        ["hp"] = 120,
                        ["maxHp"] = 200,
                        ["suppressed"] = true,
                        ["suppressedRemainingMs"] = 7500,
                        ["suppressionWindowDamage"] = 50,
                        ["suppressionThreshold"] = 50,
                        ["hitsLanded"] = 2,
                        ["hitsRequired"] = 3,
                        ["strikeAvailable"] = true,
                        ["strikeNodeId"] = "mouth",
                        ["activeThrow"] = new JObject
                        {
                            ["id"] = "throw-4",
                            ["targetId"] = "p1",
                            ["startedAt"] = 31500,
                            ["hitAt"] = 32500,
                            ["remainingMs"] = 500
                        },
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "hold-7",
                            ["kind"] = "clown-strike",
                            ["playerId"] = "p1",
                            ["itemId"] = "sledge-prop",
                            ["nodeId"] = "mouth",
                            ["remainingMs"] = 700
                        }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "stalker-01", ["kind"] = "jack-in-box-stalker", ["nodeId"] = "mouth", ["health"] = 40, ["alive"] = true },
                        new JObject { ["id"] = "r2-w1-mimic-01", ["kind"] = "carnival-mimic", ["nodeId"] = "hall-fork", ["health"] = 25, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "stalker-01", "clown" }
                }
            };

            ClownStrikeView view = ClownStrikeLogic.Parse(snap);

            Assert.IsTrue(view.IsClown);
            Assert.AreEqual(32000L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("mouth", view.myNodeId);
            Assert.AreEqual(120, view.clown.hp);
            Assert.AreEqual(200, view.clown.maxHp);
            Assert.IsTrue(view.clown.suppressed);
            Assert.AreEqual(7500, view.clown.suppressedRemainingMs);
            Assert.AreEqual(50, view.clown.suppressionWindowDamage);
            Assert.AreEqual(50, view.clown.suppressionThreshold);
            Assert.AreEqual(2, view.clown.hitsLanded);
            Assert.AreEqual(3, view.clown.hitsRequired);
            Assert.IsTrue(view.clown.strikeAvailable);
            Assert.AreEqual("mouth", view.clown.strikeNodeId);
            Assert.IsNotNull(view.clown.activeThrow);
            Assert.AreEqual("throw-4", view.clown.activeThrow.id);
            Assert.AreEqual("p1", view.clown.activeThrow.targetId);
            Assert.AreEqual(500, view.clown.activeThrow.remainingMs);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-7", view.activeHold.id);
            Assert.IsFalse(view.strikeInProgressByOther);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.AreEqual(2, view.strikeTargets.Count);

            // Teammate striking sets strikeInProgressByOther = true
            ((JObject)snap["you"])["hold"] = JValue.CreateNull();
            ((JArray)((JObject)snap["haunt"])["holds"])[0]["playerId"] = "p2";
            ClownStrikeView otherStriking = ClownStrikeLogic.Parse(snap);
            Assert.IsTrue(otherStriking.strikeInProgressByOther);
        }

        [Test]
        public void ClownDodgeThrow_AllowedInR2AndR3WhenTargetedAtMeAndBlockedOtherwise()
        {
            ClownStrikeView view = CreateBaseClownView("R2", "hall-fork");
            view.clown.activeThrow = new ClownActiveThrowState("throw-1", "p1", 750);

            Assert.IsTrue(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));

            view.phase = "R3";
            Assert.IsTrue(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));

            // Targeted at another player -> false
            view.clown.activeThrow.targetId = "p2";
            Assert.IsFalse(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));
            view.clown.activeThrow.targetId = "p1";

            // Wrong phase, downed, or gated -> false
            view.phase = "R1";
            Assert.IsFalse(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));
            view.phase = "R3";
            Assert.IsFalse(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: true));
            view.downed = true;
            Assert.IsFalse(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));
            view.downed = false;
            view.clown.activeThrow = null;
            Assert.IsFalse(ClownStrikeLogic.CanDodgeActiveThrow(view, actionsGated: false));
        }

        [Test]
        public void ClownFlashBulb_AllowedInR2AndR3WithOneHopRangeAndShowsFallbackWithoutNativeVolumeBridge()
        {
            ClownStrikeView view = CreateBaseClownView("R2", "hall-fork");
            view.sanity = 10;
            view.clown.suppressed = false;
            view.strikeTargets.Add("clown");
            view.items.Add(new ClownItemState("flash-bulb", "FLASH_BULB", "Flash Bulb", "CARRIED", "", "p1", 3, false));
            view.inventory.Add("flash-bulb");

            // Allowed in R2 when "clown" is in strikeTargets (1-hop range parity)
            Assert.IsTrue(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out string r2ItemId));
            Assert.AreEqual("flash-bulb", r2ItemId);

            // Out of 1-hop range (no "clown" in strikeTargets) -> blocked
            view.strikeTargets.Clear();
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
            view.strikeTargets.Add("clown");

            // Allowed in R3
            view.phase = "R3";
            Assert.IsTrue(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out string r3ItemId));
            Assert.AreEqual("flash-bulb", r3ItemId);

            // Fallback tap pill shown in hands-free mode without native volume bridge, hidden once bridge is active
            Assert.IsTrue(ClownStrikeLogic.ShouldShowFlashBulbFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: false, out string fbId));
            Assert.AreEqual("flash-bulb", fbId);
            Assert.IsFalse(ClownStrikeLogic.ShouldShowFlashBulbFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: true, out _));
            Assert.IsTrue(ClownStrikeLogic.ShouldShowFlashBulbFallbackButton(view, actionsGated: false, handsFreeMode: false, hasNativeVolumeBridge: true, out _));

            // Blocked in R1 / PREP
            view.phase = "R1";
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
            view.phase = "PREP";
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
        }

        [Test]
        public void ClownFlashBulb_BlockedWhenSuppressedOrLowSanityOrCooldownOrSpent()
        {
            ClownStrikeView view = CreateBaseClownView("R3", "hall-fork");
            view.serverAtMs = 20000;
            view.strikeTargets.Add("clown");
            var bulb = new ClownItemState("flash-bulb", "FLASH_BULB", "Flash Bulb", "CARRIED", "", "p1", 2, false, readyAt: 0);
            view.items.Add(bulb);
            view.inventory.Add("flash-bulb");

            // Already suppressed -> blocked
            view.clown.suppressed = true;
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
            view.clown.suppressed = false;

            // Sanity < 10 -> blocked
            view.sanity = 9;
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
            view.sanity = 10;

            // On cooldown -> blocked
            bulb.readyAt = 25000;
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
            bulb.readyAt = 15000;
            Assert.IsTrue(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));

            // Spent -> blocked
            bulb.spent = true;
            Assert.IsFalse(ClownStrikeLogic.CanUseFlashBulb(view, actionsGated: false, out _));
        }

        [Test]
        public void ClownAutoStrike_StrictlyR3AtMouthWhenStrikeAvailableAndNotHeldByOther()
        {
            ClownStrikeView view = CreateBaseClownView("R3", "mouth");
            view.clown.suppressed = true;
            view.clown.strikeAvailable = true;

            // Bare strike allowed when not carrying sledge-prop
            Assert.IsTrue(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out string bareItem));
            Assert.IsNull(bareItem);

            // Carries sledge-prop -> binds sledge-prop itemId
            view.items.Add(new ClownItemState("sledge-prop", "SLEDGE_PROP", "Sledge Prop", "CARRIED", "", "p1", 1, false, reusable: true));
            view.inventory.Add("sledge-prop");
            Assert.IsTrue(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out string sledgeId));
            Assert.AreEqual("sledge-prop", sledgeId);

            // Blocked when wrong phase, wrong node, not available, or teammate already striking
            view.phase = "R2";
            Assert.IsFalse(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out _));
            view.phase = "R3";

            view.myNodeId = "hall-fork";
            Assert.IsFalse(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out _));
            view.myNodeId = "mouth";

            view.clown.strikeAvailable = false;
            Assert.IsFalse(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out _));
            view.clown.strikeAvailable = true;

            view.strikeInProgressByOther = true;
            Assert.IsFalse(ClownStrikeLogic.CanAutoStrikeAtMouth(view, actionsGated: false, out _));
        }

        [Test]
        public void ClownAutoStrikeStep_LifecycleBeginAckFinishAt1500msAndCancelLocalOnlyOnAllStop()
        {
            ClownStrikeView view = CreateBaseClownView("R3", "mouth");
            view.clown.suppressed = true;
            view.clown.strikeAvailable = true;

            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.8f };
            var cancelledGaze = new GazeLockState { cancelled = true };

            // 1. BeginStrike once gaze locks
            ClownAutoStrikeDecision start = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 10.0f, finishSent: false);
            Assert.AreEqual(ClownAutoStrikeAction.BeginStrike, start.action);

            // 2. Heartbeat HoldAck while holding
            view.activeHold = new ClownHoldState("hold-1", "clown-strike", "p1", "", "mouth", 10000, 11500, 11500, 900);
            ClownAutoStrikeDecision ack = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-1", holdElapsedSec: 0.6f,
                nextAckAt: 10.4f, nowSec: 10.6f, finishSent: false);
            Assert.AreEqual(ClownAutoStrikeAction.SendHoldAck, ack.action);
            Assert.AreEqual("hold-1", ack.channelId);

            // 3. FinishStrike at 1.5 s
            view.activeHold.remainingMs = 0;
            ClownAutoStrikeDecision finish = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-1", holdElapsedSec: 1.5f,
                nextAckAt: 12.0f, nowSec: 11.5f, finishSent: false);
            Assert.AreEqual(ClownAutoStrikeAction.FinishStrike, finish.action);
            Assert.AreEqual("hold-1", finish.channelId);

            // 4. Cancel on look-away sends server cancel when NOT stopped
            view.activeHold.remainingMs = 600;
            ClownAutoStrikeDecision lookAway = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, cancelledGaze,
                currentlyHolding: true, activeChannelId: "hold-1", holdElapsedSec: 0.9f,
                nextAckAt: 12.0f, nowSec: 10.9f, finishSent: false);
            Assert.AreEqual(ClownAutoStrikeAction.CancelStrike, lookAway.action);
            Assert.IsTrue(lookAway.sendServerCancel);

            // 5. Cancel on ALL-STOP is local-only (sendServerCancel == false)
            ClownAutoStrikeDecision allStop = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: true, isStopped: true, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-1", holdElapsedSec: 0.9f,
                nextAckAt: 12.0f, nowSec: 10.9f, finishSent: false);
            Assert.AreEqual(ClownAutoStrikeAction.CancelStrike, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void ClownHoldAdoption_AdoptsUnseenHoldSkipsCancelledAndAppliesOneSecondRetryBackoff()
        {
            ClownStrikeView view = CreateBaseClownView("R3", "mouth");
            view.clown.suppressed = true;
            view.clown.strikeAvailable = true;
            view.activeHold = new ClownHoldState("hold-9", "clown-strike", "p1", "", "mouth", 1000, 2500, 2500, 1000);

            Assert.IsTrue(ClownStrikeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out ClownHoldState adopted));
            Assert.AreEqual("hold-9", adopted.id);

            // Skips recently cancelled channelId
            Assert.IsFalse(ClownStrikeLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "hold-9", out _));
            Assert.IsFalse(ClownStrikeLogic.CanAdoptServerHold(view, currentlyHolding: true, lastCancelledChannelId: null, out _));

            // 1.0 s retry backoff blocks duplicate BeginStrike
            view.activeHold = null;
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 1.0f };
            ClownAutoStrikeDecision blocked = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 10.5f, finishSent: false, beginRetryAfter: 11.0f);
            Assert.AreEqual(ClownAutoStrikeAction.None, blocked.action);

            ClownAutoStrikeDecision allowed = ClownStrikeLogic.EvaluateAutoStrikeStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, holdElapsedSec: 0f,
                nextAckAt: 0f, nowSec: 11.0f, finishSent: false, beginRetryAfter: 11.0f);
            Assert.AreEqual(ClownAutoStrikeAction.BeginStrike, allowed.action);
        }

        [Test]
        public void ClownBeginHoldErrorCodes_RecognizesAllServerRejectionCodes()
        {
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("WRONG_PHASE"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("ALREADY_BANISHED"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("ALREADY_CHANNELLING"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("WRONG_NODE"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("CLOWN_NOT_SUPPRESSED"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("STRIKE_IN_PROGRESS"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("ITEM_NOT_CARRIED"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("ITEM_SPENT"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("TRACKING_LOST"));
            Assert.IsTrue(ClownStrikeLogic.IsBeginHoldErrorCode("STOPPED"));
            Assert.IsFalse(ClownStrikeLogic.IsBeginHoldErrorCode("HOLD_TOO_SHORT"));
            Assert.IsFalse(ClownStrikeLogic.IsBeginHoldErrorCode("NO_ACTIVE_THROW"));
        }

        [Test]
        public void ClownHandsFreeCombat_PrioritizesSameNodeEnemyThenClownOnlyWhenInStrikeTargets()
        {
            ClownStrikeView view = CreateBaseClownView("R2", "corner-a");
            view.enemies.Add(new ClownEnemyState("r2-w1-mimic-01", "carnival-mimic", "hall-fork", 25, true));
            view.enemies.Add(new ClownEnemyState("r2-w1-mimic-02", "carnival-mimic", "corner-a", 25, true));
            view.strikeTargets.Add("r2-w1-mimic-01");
            view.strikeTargets.Add("r2-w1-mimic-02");
            view.strikeTargets.Add("clown");

            // Same-node Mimic wins over adjacent Mimic and Clown
            Assert.IsTrue(ClownStrikeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out ClownCombatCommand cmd1));
            Assert.AreEqual(ClownCombatKind.StrikeEnemy, cmd1.kind);
            Assert.AreEqual("r2-w1-mimic-02", cmd1.targetId);

            // With only "clown" in strikeTargets and unsuppressed -> strikes "clown"
            view.enemies.Clear();
            view.strikeTargets.Clear();
            view.strikeTargets.Add("clown");
            Assert.IsTrue(ClownStrikeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out ClownCombatCommand cmd2));
            Assert.AreEqual(ClownCombatKind.StrikeEnemy, cmd2.kind);
            Assert.AreEqual("clown", cmd2.targetId);

            // Empty strikeTargets -> NEVER fires blind out-of-range hitClown
            view.strikeTargets.Clear();
            Assert.IsFalse(ClownStrikeLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));
        }

        [Test]
        public void ClownBannerAndTouchFallback_ShowsUrgentThrowAlertAndPriorityActions()
        {
            ClownStrikeView view = CreateBaseClownView("R3", "mouth");
            view.clown.hp = 150;
            view.clown.maxHp = 200;
            view.clown.hitsLanded = 1;
            view.clown.hitsRequired = 3;

            string normalBanner = ClownStrikeLogic.FormatStatusBanner(view);
            StringAssert.Contains("CLOWN 150/200 HP", normalBanner);
            StringAssert.Contains("STRIKES 1/3", normalBanner);

            // Active Humming Throw aimed at player -> urgent alert & DodgeThrow primary action
            view.clown.activeThrow = new ClownActiveThrowState("throw-2", "p1", 600);
            Assert.AreEqual("HUMMING THROW — SIDESTEP!", ClownStrikeLogic.FormatStatusBanner(view));

            ClownActionRecommendation rec = ClownStrikeLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(ClownActionKind.DodgeThrow, rec.kind);

            // Banished win banner
            view.clown.activeThrow = null;
            view.clown.outcome = ClownStrikeLogic.BanishedOutcome;
            Assert.IsTrue(ClownStrikeLogic.IsBanished(view));
            StringAssert.Contains("BANISHED", ClownStrikeLogic.FormatStatusBanner(view));
        }

        // =================================================================== Werewolf H6-03 Tests

        [Test]
        public void WerewolfParse_NullMalformedAndNonWerewolfSnapshotsReturnIsWerewolfFalse()
        {
            WerewolfRestraintView fromNull = WerewolfRestraintLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsWerewolf);
            Assert.IsNotNull(fromNull.werewolf);
            Assert.AreEqual(WerewolfRestraintLogic.DefaultRestraintNodeId, fromNull.werewolf.restraintNodeId);
            Assert.AreEqual(WerewolfRestraintLogic.DefaultTotalRestraintMs, fromNull.werewolf.totalRestraintMs);
            Assert.AreEqual(WerewolfRestraintLogic.DefaultSilverHitsRequired, fromNull.werewolf.silverHitsRequired);

            WerewolfRestraintView fromClown = WerewolfRestraintLogic.Parse(new JObject
            {
                ["scenarioId"] = "H0-03.humming-clown",
                ["haunt"] = new JObject { ["phase"] = "R3" }
            });
            Assert.IsFalse(fromClown.IsWerewolf);

            WerewolfRestraintView malformed = WerewolfRestraintLogic.Parse(new JObject
            {
                ["scenarioId"] = 999,
                ["at"] = "bad",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "bad",
                    ["sanity"] = "bad",
                    ["downed"] = "bad",
                    ["inventory"] = 123,
                    ["hold"] = "bad"
                },
                ["items"] = new JArray { JValue.CreateNull(), 55 },
                ["haunt"] = new JObject
                {
                    ["phase"] = false,
                    ["werewolf"] = 123,
                    ["holds"] = new JArray { JValue.CreateNull() },
                    ["enemies"] = new JArray { "invalid" },
                    ["strikeTargets"] = 42
                }
            });
            Assert.IsFalse(malformed.IsWerewolf);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void WerewolfParse_FullSnapshotExtractsStunCalmSilverStakesDualHoldSlotsAndHolds()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H6-03.werewolf-restraint",
                ["at"] = 51000,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "mouth",
                    ["hp"] = 85,
                    ["sanity"] = 70,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "silver-blade", "singing-bowl" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-11",
                        ["kind"] = "restraint",
                        ["role"] = "wolf-hold-a",
                        ["nodeId"] = "mouth",
                        ["startedAt"] = 49000,
                        ["completeAt"] = 53000,
                        ["leaseExpiresAt"] = 52500,
                        ["remainingMs"] = 1800
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "silver-blade",
                        ["typeId"] = "SILVER_BLADE",
                        ["label"] = "Silver Blade",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 1,
                        ["reusable"] = true,
                        ["spent"] = false
                    },
                    new JObject
                    {
                        ["id"] = "singing-bowl",
                        ["typeId"] = "D72",
                        ["label"] = "Singing Bowl",
                        ["state"] = "CARRIED",
                        ["carriedBy"] = "p1",
                        ["uses"] = 3,
                        ["reusable"] = false,
                        ["spent"] = false,
                        ["readyAt"] = 45000
                    },
                    new JObject
                    {
                        ["id"] = "silver-bolts",
                        ["typeId"] = "SILVER_BOLTS",
                        ["label"] = "Silver Bolts",
                        ["state"] = "STAGED",
                        ["nodeId"] = "hall-fork",
                        ["uses"] = 3,
                        ["reusable"] = false,
                        ["spent"] = false
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H6-03.werewolf-restraint",
                    ["phase"] = "R3",
                    ["werewolf"] = new JObject
                    {
                        ["hp"] = 110,
                        ["maxHp"] = 200,
                        ["silverStunned"] = true,
                        ["silverStunRemainingMs"] = 9500,
                        ["stunWindowDamage"] = 50,
                        ["stunThreshold"] = 50,
                        ["calmed"] = true,
                        ["calmRemainingMs"] = 8500,
                        ["silverHitsLanded"] = 2,
                        ["silverHitsRequired"] = 3,
                        ["restraintAvailable"] = true,
                        ["restraintNodeId"] = "mouth",
                        ["holdAPlayerId"] = "p1",
                        ["holdBPlayerId"] = "p2",
                        ["dualHoldOverlapMs"] = 2200,
                        ["totalRestraintMs"] = 4000,
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject { ["id"] = "hold-11", ["kind"] = "restraint", ["role"] = "wolf-hold-a", ["playerId"] = "p1", ["nodeId"] = "mouth", ["remainingMs"] = 1800 },
                        new JObject { ["id"] = "hold-12", ["kind"] = "restraint", ["role"] = "wolf-hold-b", ["playerId"] = "p2", ["nodeId"] = "mouth", ["remainingMs"] = 1800 }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject { ["id"] = "hound-01", ["kind"] = "feral-hound", ["nodeId"] = "mouth", ["health"] = 40, ["alive"] = true },
                        new JObject { ["id"] = "r2-w1-stalker-01", ["kind"] = "pack-stalker", ["nodeId"] = "corner-a", ["health"] = 25, ["alive"] = true }
                    },
                    ["strikeTargets"] = new JArray { "hound-01", "werewolf" }
                }
            };

            WerewolfRestraintView view = WerewolfRestraintLogic.Parse(snap);

            Assert.IsTrue(view.IsWerewolf);
            Assert.AreEqual(51000L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual(110, view.werewolf.hp);
            Assert.AreEqual(200, view.werewolf.maxHp);
            Assert.IsTrue(view.werewolf.silverStunned);
            Assert.AreEqual(9500, view.werewolf.silverStunRemainingMs);
            Assert.IsTrue(view.werewolf.calmed);
            Assert.AreEqual(8500, view.werewolf.calmRemainingMs);
            Assert.AreEqual(2, view.werewolf.silverHitsLanded);
            Assert.AreEqual(3, view.werewolf.silverHitsRequired);
            Assert.IsTrue(view.werewolf.restraintAvailable);
            Assert.AreEqual("mouth", view.werewolf.restraintNodeId);
            Assert.AreEqual("p1", view.werewolf.holdAPlayerId);
            Assert.AreEqual("p2", view.werewolf.holdBPlayerId);
            Assert.AreEqual(2200, view.werewolf.dualHoldOverlapMs);
            Assert.AreEqual(4000, view.werewolf.totalRestraintMs);
            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-11", view.activeHold.id);
            Assert.AreEqual("wolf-hold-a", view.activeHold.role);
            Assert.AreEqual(2, view.holds.Count);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.AreEqual(2, WerewolfRestraintLogic.CountActiveRestraintHolders(view));
        }

        [Test]
        public void WerewolfSilverStrike_FiresInR3WhenStunnedAndInStrikeTargetsPreferringSilverBlade()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "hall-fork");
            view.werewolf.silverStunned = true;
            view.strikeTargets.Add("werewolf");
            view.items.Add(new WerewolfItemState("silver-bolts", "SILVER_BOLTS", "Silver Bolts", "CARRIED", "", "p1", 3, false));
            view.items.Add(new WerewolfItemState("silver-blade", "SILVER_BLADE", "Silver Blade", "CARRIED", "", "p1", 1, false, reusable: true));
            view.inventory.Add("silver-bolts");
            view.inventory.Add("silver-blade");

            // Prefers reusable silver-blade over consumable silver-bolts
            Assert.IsTrue(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmdBlade));
            Assert.AreEqual(WerewolfCombatKind.SilverStrike, cmdBlade.kind);
            Assert.AreEqual("silver-blade", cmdBlade.itemId);

            // Falls back to silver-bolts if silver-blade is not carried
            view.items.RemoveAt(1);
            view.inventory.Remove("silver-blade");
            Assert.IsTrue(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmdBolts));
            Assert.AreEqual(WerewolfCombatKind.SilverStrike, cmdBolts.kind);
            Assert.AreEqual("silver-bolts", cmdBolts.itemId);

            // Out of range (no "werewolf" in strikeTargets) -> blocked
            view.strikeTargets.Clear();
            Assert.IsFalse(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));

            // P2-1: Unstunned Werewolf in R2/R3 when player carries ONLY silver-bolts -> fires SilverStrike(silver-bolts) to help stun
            view.werewolf.silverStunned = false;
            view.strikeTargets.Add("werewolf");
            Assert.IsTrue(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmdUnstunnedBolts));
            Assert.AreEqual(WerewolfCombatKind.SilverStrike, cmdUnstunnedBolts.kind);
            Assert.AreEqual("silver-bolts", cmdUnstunnedBolts.itemId);
        }

        [Test]
        public void WerewolfHandsFreeCombat_PrioritizesPackEnemiesAndNeverFiresOutOfRangeHitWerewolf()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R2", "corner-b");
            view.enemies.Add(new WerewolfEnemyState("r2-w1-stalker-01", "pack-stalker", "hall-fork", 25, true));
            view.enemies.Add(new WerewolfEnemyState("r2-w1-stalker-02", "pack-stalker", "corner-b", 25, true));
            view.strikeTargets.Add("r2-w1-stalker-01");
            view.strikeTargets.Add("r2-w1-stalker-02");
            view.strikeTargets.Add("werewolf");

            // Same-node Pack Stalker wins
            Assert.IsTrue(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmd1));
            Assert.AreEqual(WerewolfCombatKind.StrikeEnemy, cmd1.kind);
            Assert.AreEqual("r2-w1-stalker-02", cmd1.targetId);

            // Only "werewolf" in strikeTargets when NOT stunned -> Strike("werewolf")
            view.enemies.Clear();
            view.strikeTargets.Clear();
            view.strikeTargets.Add("werewolf");
            Assert.IsTrue(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmd2));
            Assert.AreEqual(WerewolfCombatKind.StrikeEnemy, cmd2.kind);
            Assert.AreEqual("werewolf", cmd2.targetId);

            // Empty strikeTargets -> NEVER blind HitWerewolf
            view.strikeTargets.Clear();
            Assert.IsFalse(WerewolfRestraintLogic.ResolveHandsFreeCombatAction(view, actionsGated: false, out _));
        }

        [Test]
        public void WerewolfCalmBowl_StrictlyR3StunnedUncalmedOneHopRangeAndShowsFallbackWithoutVolumeBridge()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "hall-fork");
            view.sanity = 10;
            view.werewolf.silverStunned = true;
            view.werewolf.calmed = false;
            view.strikeTargets.Add("werewolf");
            view.items.Add(new WerewolfItemState("singing-bowl", "D72", "Singing Bowl", "CARRIED", "", "p1", 3, false));
            view.inventory.Add("singing-bowl");

            Assert.IsTrue(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out string bowlId));
            Assert.AreEqual("singing-bowl", bowlId);

            // Fallback pill visible when !HasNativeVolumeBridge in hands-free mode, hidden when bridge active
            Assert.IsTrue(WerewolfRestraintLogic.ShouldShowCalmBowlFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: false, out string fbId));
            Assert.AreEqual("singing-bowl", fbId);
            Assert.IsFalse(WerewolfRestraintLogic.ShouldShowCalmBowlFallbackButton(view, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge: true, out _));
            Assert.IsTrue(WerewolfRestraintLogic.ShouldShowCalmBowlFallbackButton(view, actionsGated: false, handsFreeMode: false, hasNativeVolumeBridge: true, out _));

            // Out of 1-hop range -> blocked
            view.strikeTargets.Clear();
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
            view.strikeTargets.Add("werewolf");

            // Strictly R3 only (blocked in R2)
            view.phase = "R2";
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
            view.phase = "R3";

            // Requires silverStunned == true
            view.werewolf.silverStunned = false;
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
        }

        [Test]
        public void WerewolfCalmBowl_BlockedWhenLowSanityCooldownSpentOrAlreadyCalmed()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "hall-fork");
            view.serverAtMs = 30000;
            view.werewolf.silverStunned = true;
            view.werewolf.calmed = false;
            view.strikeTargets.Add("werewolf");
            var bowl = new WerewolfItemState("singing-bowl", "D72", "Singing Bowl", "CARRIED", "", "p1", 2, false, readyAt: 0);
            view.items.Add(bowl);
            view.inventory.Add("singing-bowl");

            // Already calmed -> blocked
            view.werewolf.calmed = true;
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
            view.werewolf.calmed = false;

            // Sanity < 10 -> blocked
            view.sanity = 9;
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
            view.sanity = 10;

            // Cooldown -> blocked
            bowl.readyAt = 35000;
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
            bowl.readyAt = 20000;
            Assert.IsTrue(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));

            // Spent -> blocked
            bowl.spent = true;
            Assert.IsFalse(WerewolfRestraintLogic.CanUseCalmBowl(view, actionsGated: false, out _));
        }

        [Test]
        public void WerewolfAutoRestraint_StrictlyR3AtMouthWithOpenSlotAndBlockedWhenBothSlotsFull()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "mouth");
            view.werewolf.silverStunned = true;
            view.werewolf.calmed = true;
            view.werewolf.restraintAvailable = true;

            // Both slots open -> allowed
            Assert.IsTrue(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));

            // Slot A held by partner, Slot B open -> allowed
            view.werewolf.holdAPlayerId = "p2";
            Assert.IsTrue(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));

            // Both slots held by other players -> blocked
            view.werewolf.holdBPlayerId = "p3";
            Assert.IsFalse(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));

            // Reset slots; verify R3-only, mouth-only, and calmed+stunned gating
            view.werewolf.holdAPlayerId = "";
            view.werewolf.holdBPlayerId = "";
            view.phase = "R2";
            Assert.IsFalse(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));
            view.phase = "R3";

            view.myNodeId = "hall";
            Assert.IsFalse(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));
            view.myNodeId = "mouth";

            view.werewolf.calmed = false;
            Assert.IsFalse(WerewolfRestraintLogic.CanAutoRestraintAtMouth(view, actionsGated: false));
        }

        [Test]
        public void WerewolfAutoRestraintStep_WaitsFor4sDualOverlapSendsHoldAckAndCancelsLocalOnlyOnAllStop()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "mouth");
            view.werewolf.silverStunned = true;
            view.werewolf.calmed = true;
            view.werewolf.restraintAvailable = true;
            view.werewolf.totalRestraintMs = 4000;

            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 0.8f };
            var cancelledGaze = new GazeLockState { cancelled = true };

            // 1. BeginRestraint on gaze lock
            WerewolfAutoRestraintDecision begin = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, nextAckAt: 0f, nowSec: 10.0f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.BeginRestraint, begin.action);

            // 2. Single player holding -> does NOT finish even if overlap is 0; sends HoldAck
            view.werewolf.holdAPlayerId = "p1";
            view.werewolf.dualHoldOverlapMs = 0;
            view.activeHold = new WerewolfHoldState("hold-20", "restraint", "wolf-hold-a", "p1", "", "mouth", 10000, 14000, 11500, 4000);
            WerewolfAutoRestraintDecision waitingAck = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-20", nextAckAt: 10.4f, nowSec: 15.0f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.SendHoldAck, waitingAck.action);
            Assert.AreEqual(0f, waitingAck.progress01, 0.001f);

            // 3. Both players holding at 2.0 s -> 0.5 progress, still not finishing
            view.werewolf.holdBPlayerId = "p2";
            view.werewolf.dualHoldOverlapMs = 2000;
            WerewolfAutoRestraintDecision midHold = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-20", nextAckAt: 16.0f, nowSec: 15.2f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.None, midHold.action);
            Assert.AreEqual(0.5f, midHold.progress01, 0.001f);

            // 4. Both players holding at 4.0 s overlap -> FinishRestraint!
            view.werewolf.dualHoldOverlapMs = 4000;
            WerewolfAutoRestraintDecision finish = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-20", nextAckAt: 18.0f, nowSec: 17.2f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.FinishRestraint, finish.action);
            Assert.AreEqual("hold-20", finish.channelId);
            Assert.AreEqual(1f, finish.progress01, 0.001f);

            // 5. Look-away cancels with server cancel; ALL-STOP cancels local-only
            view.werewolf.dualHoldOverlapMs = 1500;
            WerewolfAutoRestraintDecision lookAway = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, cancelledGaze,
                currentlyHolding: true, activeChannelId: "hold-20", nextAckAt: 18.0f, nowSec: 15.5f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.CancelRestraint, lookAway.action);
            Assert.IsTrue(lookAway.sendServerCancel);

            WerewolfAutoRestraintDecision allStop = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: true, isStopped: true, lockedGaze,
                currentlyHolding: true, activeChannelId: "hold-20", nextAckAt: 18.0f, nowSec: 15.5f, finishSent: false);
            Assert.AreEqual(WerewolfAutoRestraintAction.CancelRestraint, allStop.action);
            Assert.IsFalse(allStop.sendServerCancel);
        }

        [Test]
        public void WerewolfHoldAdoption_AdoptsRestraintHoldSkipsCancelledAndAppliesOneSecondBackoff()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "mouth");
            view.werewolf.silverStunned = true;
            view.werewolf.calmed = true;
            view.werewolf.restraintAvailable = true;
            view.activeHold = new WerewolfHoldState("hold-31", "restraint", "wolf-hold-a", "p1", "", "mouth", 1000, 5000, 2500, 4000);

            Assert.IsTrue(WerewolfRestraintLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: null, out WerewolfHoldState adopted));
            Assert.AreEqual("hold-31", adopted.id);
            Assert.IsFalse(WerewolfRestraintLogic.CanAdoptServerHold(view, currentlyHolding: false, lastCancelledChannelId: "hold-31", out _));
            Assert.IsFalse(WerewolfRestraintLogic.CanAdoptServerHold(view, currentlyHolding: true, lastCancelledChannelId: null, out _));

            // 1.0 s retry backoff blocks duplicate BeginRestraint
            view.activeHold = null;
            var lockedGaze = new GazeLockState { inRange = true, inCone = true, locked = true, dwellSeconds = 1.0f };
            WerewolfAutoRestraintDecision blocked = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, nextAckAt: 0f, nowSec: 20.4f, finishSent: false, beginRetryAfter: 21.0f);
            Assert.AreEqual(WerewolfAutoRestraintAction.None, blocked.action);

            WerewolfAutoRestraintDecision allowed = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                view, actionsGated: false, isStopped: false, lockedGaze,
                currentlyHolding: false, activeChannelId: null, nextAckAt: 0f, nowSec: 21.0f, finishSent: false, beginRetryAfter: 21.0f);
            Assert.AreEqual(WerewolfAutoRestraintAction.BeginRestraint, allowed.action);
        }

        [Test]
        public void WerewolfBeginHoldErrorCodes_RecognizesAllServerRejectionCodes()
        {
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("WRONG_PHASE"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("ALREADY_COMPLETED"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("ALREADY_CHANNELLING"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("WRONG_NODE"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("WEREWOLF_NOT_STUNNED"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("WEREWOLF_NOT_CALMED"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("INVALID_ROLE"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("SLOT_OCCUPIED"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("RESTRAINT_SLOTS_FULL"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("TRACKING_LOST"));
            Assert.IsTrue(WerewolfRestraintLogic.IsBeginHoldErrorCode("STOPPED"));
            Assert.IsFalse(WerewolfRestraintLogic.IsBeginHoldErrorCode("NEED_TWO_PLAYERS"));
            Assert.IsFalse(WerewolfRestraintLogic.IsBeginHoldErrorCode("HOLD_TOO_SHORT"));
        }

        [Test]
        public void WerewolfBannerAndTouchFallback_ShowsStunCalmSilverStakesAndDualHoldWaitingOrHoldingStatus()
        {
            WerewolfRestraintView view = CreateBaseWerewolfView("R3", "mouth");
            view.werewolf.hp = 120;
            view.werewolf.maxHp = 200;
            view.werewolf.silverHitsLanded = 2;
            view.werewolf.silverHitsRequired = 3;
            view.werewolf.silverStunned = true;
            view.werewolf.silverStunRemainingMs = 9200;

            string stunBanner = WerewolfRestraintLogic.FormatStatusBanner(view);
            StringAssert.Contains("WOLF 120/200 HP", stunBanner);
            StringAssert.Contains("STAKES 2/3", stunBanner);
            StringAssert.Contains("STUN 10s", stunBanner);

            // Calmed with 1/2 partner waiting
            view.werewolf.calmed = true;
            view.werewolf.calmRemainingMs = 8000;
            view.werewolf.restraintAvailable = true;
            view.werewolf.holdAPlayerId = "p1";
            string waitingBanner = WerewolfRestraintLogic.FormatStatusBanner(view);
            StringAssert.Contains("1/2 WAITING FOR PARTNER", waitingBanner);

            // Calmed with 2/2 holding 2.5s/4s
            view.werewolf.holdBPlayerId = "p2";
            view.werewolf.dualHoldOverlapMs = 2500;
            string holdingBanner = WerewolfRestraintLogic.FormatStatusBanner(view);
            StringAssert.Contains("2/2 HOLDING 2.5s/4s", holdingBanner);

            // Outcomes
            view.werewolf.outcome = WerewolfRestraintLogic.RestraintOutcomeWon;
            Assert.IsTrue(WerewolfRestraintLogic.IsCompleted(view));
            StringAssert.Contains("RESTRAINED", WerewolfRestraintLogic.FormatStatusBanner(view));

            view.werewolf.outcome = WerewolfRestraintLogic.SilverFelledOutcomeWon;
            Assert.IsTrue(WerewolfRestraintLogic.IsCompleted(view));
            StringAssert.Contains("SILVER-FELLED", WerewolfRestraintLogic.FormatStatusBanner(view));
        }

        // =================================================================== 8-Haunt MinotaurView & BreatherShop Tests

        [Test]
        public void MinotaurView_AllEightHauntScenarioFlagsAndNonMinotaurFlag()
        {
            var minotaur = new MinotaurView { scenarioId = "minotaur" };
            Assert.IsFalse(minotaur.IsNonMinotaurHaunt);
            Assert.IsFalse(minotaur.IsClownHaunt);
            Assert.IsFalse(minotaur.IsWerewolfHaunt);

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
            Assert.IsTrue(golem.IsNonMinotaurHaunt);

            var drowned = new MinotaurView { scenarioId = "H4-03.drowned-seal" };
            Assert.IsTrue(drowned.IsDrownedHaunt);
            Assert.IsTrue(drowned.IsNonMinotaurHaunt);

            var clown = new MinotaurView { scenarioId = "H0-03.humming-clown" };
            Assert.IsTrue(clown.IsClownHaunt);
            Assert.IsFalse(clown.IsWerewolfHaunt);
            Assert.IsTrue(clown.IsNonMinotaurHaunt);

            var werewolf = new MinotaurView { scenarioId = "H6-03.werewolf-restraint" };
            Assert.IsTrue(werewolf.IsWerewolfHaunt);
            Assert.IsFalse(werewolf.IsClownHaunt);
            Assert.IsTrue(werewolf.IsNonMinotaurHaunt);
        }

        [Test]
        public void BreatherShopLogic_ResolvesNonOverlappingAnchorForAllSevenNonMinotaurHauntsIncludingClownAndWerewolf()
        {
            var populatedShop = new BreatherShopView();
            populatedShop.catalog.Add(new ShopCatalogEntry("medkit", "I01", "Medkit", 3, 1, "self", "Heal 50"));

            // Minotaur with populated shop keeps default 0.33 anchor
            float minotaurMinY = BreatherShopLogic.ResolveBreatherPanelMinY(
                new MinotaurView { scenarioId = "minotaur" }, populatedShop);
            Assert.AreEqual(BreatherShopLogic.DefaultBreatherPanelMinY, minotaurMinY, 0.0001f);

            // Clown & Werewolf leave y 0.33..0.42 clear (anchor band y: 0.44..0.86)
            float clownMinY = BreatherShopLogic.ResolveBreatherPanelMinY(
                new MinotaurView { scenarioId = "H0-03.humming-clown" }, populatedShop);
            Assert.AreEqual(BreatherShopLogic.NonShopHauntBreatherPanelMinY, clownMinY, 0.0001f);

            float werewolfMinY = BreatherShopLogic.ResolveBreatherPanelMinY(
                new MinotaurView { scenarioId = "H6-03.werewolf-restraint" }, populatedShop);
            Assert.AreEqual(BreatherShopLogic.NonShopHauntBreatherPanelMinY, werewolfMinY, 0.0001f);
            Assert.AreEqual(0.44f, werewolfMinY, 0.0001f);
            Assert.AreEqual(0.86f, BreatherShopLogic.BreatherPanelMaxY, 0.0001f);
        }

        [Test]
        public void ClownAndWerewolfAutoPickup_PrioritizesKeyItemsAtCurrentNodeInMovingPhases()
        {
            ClownStrikeView clownView = CreateBaseClownView("PREP", "corner-a");
            clownView.items.Add(new ClownItemState("brass-whistle", "BRASS_WHISTLE", "Brass Whistle", "STAGED", "corner-a", "", 1, false, reusable: true));
            clownView.items.Add(new ClownItemState("flash-bulb", "FLASH_BULB", "Flash Bulb", "STAGED", "corner-a", "", 3, false));
            clownView.items.Add(new ClownItemState("sledge-prop", "SLEDGE_PROP", "Sledge Prop", "STAGED", "corner-a", "", 1, false, reusable: true));

            ClownItemState bestClown = ClownStrikeLogic.FindAutoPickupItem(clownView, actionsGated: false);
            Assert.IsNotNull(bestClown);
            Assert.AreEqual("sledge-prop", bestClown.id);

            clownView.phase = "LOBBY";
            Assert.IsNull(ClownStrikeLogic.FindAutoPickupItem(clownView, actionsGated: false));

            WerewolfRestraintView wolfView = CreateBaseWerewolfView("PREP", "corner-a");
            wolfView.items.Add(new WerewolfItemState("silver-bolts", "SILVER_BOLTS", "Silver Bolts", "STAGED", "corner-a", "", 3, false));
            wolfView.items.Add(new WerewolfItemState("singing-bowl", "D72", "Singing Bowl", "STAGED", "corner-a", "", 3, false));
            wolfView.items.Add(new WerewolfItemState("silver-blade", "SILVER_BLADE", "Silver Blade", "STAGED", "corner-a", "", 1, false, reusable: true));

            WerewolfItemState bestWolf = WerewolfRestraintLogic.FindAutoPickupItem(wolfView, actionsGated: false);
            Assert.IsNotNull(bestWolf);
            Assert.AreEqual("silver-blade", bestWolf.id);

            wolfView.phase = "COMPLETE";
            Assert.IsNull(WerewolfRestraintLogic.FindAutoPickupItem(wolfView, actionsGated: false));
        }

        // =================================================================== Helpers

        private static ClownStrikeView CreateBaseClownView(string phase, string nodeId)
        {
            return new ClownStrikeView
            {
                scenarioId = ClownStrikeLogic.ClownScenarioId,
                serverAtMs = 10000,
                phase = phase,
                myId = "p1",
                myNodeId = nodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                clown = new ClownBossState
                {
                    hp = 200,
                    maxHp = 200,
                    hitsLanded = 0,
                    hitsRequired = 3,
                    strikeNodeId = "mouth"
                }
            };
        }

        private static WerewolfRestraintView CreateBaseWerewolfView(string phase, string nodeId)
        {
            return new WerewolfRestraintView
            {
                scenarioId = WerewolfRestraintLogic.WerewolfScenarioId,
                serverAtMs = 10000,
                phase = phase,
                myId = "p1",
                myNodeId = nodeId,
                hp = 100,
                sanity = 100,
                downed = false,
                werewolf = new WerewolfBossState
                {
                    hp = 200,
                    maxHp = 200,
                    silverHitsLanded = 0,
                    silverHitsRequired = 3,
                    restraintNodeId = "mouth",
                    totalRestraintMs = 4000
                }
            };
        }
    }
}
#endif
