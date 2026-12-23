using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Humming Clown H0-03 <c>items</c> (<c>sledge-prop</c>, <c>flash-bulb</c>, <c>brass-whistle</c>).</summary>
    [Serializable]
    public sealed class ClownItemState
    {
        public string id;
        public string typeId;
        public string label;
        public string state;
        public string nodeId;
        public string carriedBy;
        public int uses;
        public bool reusable;
        public bool spent;
        public long readyAt;

        public ClownItemState() { }

        public ClownItemState(
            string id,
            string typeId,
            string label,
            string state,
            string nodeId,
            string carriedBy,
            int uses,
            bool spent,
            long readyAt = 0,
            bool reusable = false)
        {
            this.id = id;
            this.typeId = typeId;
            this.label = label;
            this.state = state;
            this.nodeId = nodeId;
            this.carriedBy = carriedBy;
            this.uses = uses;
            this.spent = spent;
            this.readyAt = readyAt;
            this.reusable = reusable;
        }
    }

    /// <summary>Parsed snapshot enemy entry (Jack-in-Box Stalker or Carnival Mimic) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class ClownEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public ClownEnemyState() { }

        public ClownEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed active hold channel from <c>you.hold</c> or <c>haunt.holds</c>.</summary>
    [Serializable]
    public sealed class ClownHoldState
    {
        public string id;
        public string kind;
        public string playerId;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public ClownHoldState() { }

        public ClownHoldState(
            string id,
            string kind,
            string playerId,
            string itemId,
            string nodeId,
            long startedAt,
            long completeAt,
            long leaseExpiresAt,
            int remainingMs)
        {
            this.id = id;
            this.kind = kind;
            this.playerId = playerId;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Parsed 1.0 s Humming Throw tell window from <c>haunt.clown.activeThrow</c>.</summary>
    [Serializable]
    public sealed class ClownActiveThrowState
    {
        public string id;
        public string targetId;
        public long startedAt;
        public long hitAt;
        public int remainingMs;

        public ClownActiveThrowState() { }

        public ClownActiveThrowState(string id, string targetId, int remainingMs, long startedAt = 0, long hitAt = 0)
        {
            this.id = id;
            this.targetId = targetId;
            this.remainingMs = remainingMs;
            this.startedAt = startedAt;
            this.hitAt = hitAt;
        }
    }

    /// <summary>Parsed Humming Clown boss state from <c>haunt.clown</c>.</summary>
    [Serializable]
    public sealed class ClownBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public int suppressionWindowDamage;
        public int suppressionThreshold;
        public int hitsLanded;
        public int hitsRequired = ClownStrikeLogic.DefaultHitsRequired;
        public bool strikeAvailable;
        public string strikeNodeId = ClownStrikeLogic.DefaultStrikeNodeId;
        public ClownActiveThrowState activeThrow;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Humming Clown H0-03 Strike state.</summary>
    [Serializable]
    public sealed class ClownStrikeView
    {
        public string scenarioId = "minotaur";
        public bool IsClown => string.Equals(scenarioId, ClownStrikeLogic.ClownScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public ClownBossState clown = new ClownBossState();
        public ClownHoldState activeHold;
        public bool strikeInProgressByOther;
        public List<ClownHoldState> holds = new List<ClownHoldState>();
        public List<ClownItemState> items = new List<ClownItemState>();
        public List<string> inventory = new List<string>();
        public List<ClownEnemyState> enemies = new List<ClownEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for the Humming Clown HUD fallback button.</summary>
    public enum ClownActionKind
    {
        None,
        DodgeThrow,
        ContinueStrikeHold,
        PickupItem,
        BeginClownStrike,
        UseFlashBulb,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for Humming Clown H0-03.</summary>
    [Serializable]
    public sealed class ClownActionRecommendation
    {
        public ClownActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static ClownActionRecommendation None()
        {
            return new ClownActionRecommendation { kind = ClownActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free slash/poke combat command for Humming Clown H0-03.</summary>
    public enum ClownCombatKind
    {
        None,
        StrikeEnemy
    }

    [Serializable]
    public struct ClownCombatCommand
    {
        public ClownCombatKind kind;
        public string targetId;
    }

    /// <summary>Deterministic step action for proximity + gaze auto-strike state machine.</summary>
    public enum ClownAutoStrikeAction
    {
        None,
        BeginStrike,
        SendHoldAck,
        FinishStrike,
        CancelStrike
    }

    [Serializable]
    public struct ClownAutoStrikeDecision
    {
        public ClownAutoStrikeAction action;
        public string itemId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, Humming Throw dodge evaluation, Flash Bulb gating, hands-free targeting,
    /// gaze auto-strike evaluation, and status banner formatting for Humming Clown H0-03
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class ClownStrikeLogic
    {
        public const string ClownScenarioId = "H0-03.humming-clown";
        public const string BanishedOutcome = "CLOWN_BANISHED";
        public const string DefaultStrikeNodeId = "mouth";
        public const int DefaultHitsRequired = 3;
        public const int FlashBulbSanityCost = 10;
        public const int StrikeDurationMs = 1500;
        public const float StrikeDurationSeconds = 1.5f;
        public const int TellWindowMs = 1000;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const string HoldKindClownStrike = "clown-strike";

        public const string ClownTargetId = "clown";
        public const string FlashBulbFallbackLabel = "FLASH BULB";
        public const string SledgePropId = "sledge-prop";
        public const string FlashBulbId = "flash-bulb";
        public const string BrassWhistleId = "brass-whistle";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="ClownStrikeView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static ClownStrikeView Parse(JObject snap)
        {
            var view = new ClownStrikeView();
            if (snap == null) return view;

            view.serverAtMs = Math.Max(0L, SafeLong(snap["at"], 0L));

            var hauntObj = snap["haunt"] as JObject;
            var roundObj = snap["round"] as JObject;
            var youObj = snap["you"] as JObject;

            string sid = SafeString(snap["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && hauntObj != null) sid = SafeString(hauntObj["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && roundObj != null) sid = SafeString(roundObj["scenarioId"]);
            view.scenarioId = string.IsNullOrEmpty(sid) ? "minotaur" : sid;

            string phase = hauntObj != null ? SafeString(hauntObj["phase"]) : null;
            if (string.IsNullOrEmpty(phase) && roundObj != null) phase = SafeString(roundObj["state"]);
            view.phase = phase ?? "";

            if (youObj != null)
            {
                view.myId = SafeString(youObj["id"]) ?? "";
                view.myNodeId = SafeString(youObj["nodeId"]) ?? "";
                view.downed = SafeBool(youObj["downed"], false);
                view.hp = Math.Max(0, SafeInt(youObj["hp"], 100));
                view.sanity = Math.Max(0, SafeInt(youObj["sanity"], 100));
                ParseStringList(youObj["inventory"] as JArray, view.inventory);

                var holdObj = youObj["hold"] as JObject;
                if (holdObj != null)
                {
                    ClownHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var clownObj = hauntObj["clown"] as JObject;
                if (clownObj != null)
                {
                    view.clown.hp = Math.Max(0, SafeInt(clownObj["hp"], 0));
                    view.clown.maxHp = Math.Max(0, SafeInt(clownObj["maxHp"], 0));
                    view.clown.suppressed = SafeBool(clownObj["suppressed"], false);
                    view.clown.suppressedRemainingMs = Math.Max(0, SafeInt(clownObj["suppressedRemainingMs"], 0));
                    view.clown.suppressionWindowDamage = Math.Max(0, SafeInt(clownObj["suppressionWindowDamage"], 0));
                    view.clown.suppressionThreshold = Math.Max(0, SafeInt(clownObj["suppressionThreshold"], 0));
                    view.clown.hitsLanded = Math.Max(0, SafeInt(clownObj["hitsLanded"], 0));
                    int hitsReq = SafeInt(clownObj["hitsRequired"], DefaultHitsRequired);
                    view.clown.hitsRequired = hitsReq > 0 ? hitsReq : DefaultHitsRequired;
                    view.clown.strikeAvailable = SafeBool(clownObj["strikeAvailable"], false);

                    string sNode = SafeString(clownObj["strikeNodeId"]);
                    view.clown.strikeNodeId = string.IsNullOrEmpty(sNode) ? DefaultStrikeNodeId : sNode;

                    var throwObj = clownObj["activeThrow"] as JObject;
                    if (throwObj != null)
                    {
                        string thrId = SafeString(throwObj["id"]);
                        string tgtId = SafeString(throwObj["targetId"]);
                        if (!string.IsNullOrEmpty(thrId) || !string.IsNullOrEmpty(tgtId))
                        {
                            view.clown.activeThrow = new ClownActiveThrowState(
                                thrId ?? "",
                                tgtId ?? "",
                                Math.Max(0, SafeInt(throwObj["remainingMs"], 0)),
                                Math.Max(0L, SafeLong(throwObj["startedAt"], 0L)),
                                Math.Max(0L, SafeLong(throwObj["hitAt"], 0L)));
                        }
                    }

                    view.clown.outcome = SafeString(clownObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    ClownHoldState h = view.holds[i];
                    if (h == null || !string.Equals(h.kind, HoldKindClownStrike, StringComparison.OrdinalIgnoreCase)) continue;

                    bool isOther;
                    if (!string.IsNullOrEmpty(view.myId) && !string.IsNullOrEmpty(h.playerId))
                    {
                        isOther = !string.Equals(h.playerId, view.myId, StringComparison.Ordinal);
                    }
                    else if (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id) && !string.IsNullOrEmpty(h.id))
                    {
                        isOther = !string.Equals(h.id, view.activeHold.id, StringComparison.Ordinal);
                    }
                    else
                    {
                        isOther = view.activeHold == null;
                    }

                    if (isOther)
                    {
                        view.strikeInProgressByOther = true;
                        break;
                    }
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>Returns true when Humming Clown H0-03 has been won.</summary>
        public static bool IsBanished(ClownStrikeView view)
        {
            if (view == null) return false;
            string outcome = view.clown != null ? (view.clown.outcome ?? "") : "";
            return string.Equals(outcome, BanishedOutcome, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Returns true when an active 1.0 s Humming Throw is aimed at the local player.</summary>
        public static bool IsThrowTargetedAtMe(ClownStrikeView view)
        {
            if (view == null || !view.IsClown || view.clown == null || view.clown.activeThrow == null) return false;
            if (string.IsNullOrEmpty(view.myId)) return false;
            return string.Equals(view.clown.activeThrow.targetId, view.myId, StringComparison.Ordinal);
        }

        /// <summary>
        /// Checks whether <c>DodgeThrow()</c> should be emitted on physical sidestep/crouch:
        /// active Humming Throw aimed at <c>myId</c> during R2 or R3, not downed, and not gated.
        /// </summary>
        public static bool CanDodgeActiveThrow(ClownStrikeView view, bool actionsGated)
        {
            if (view == null || !view.IsClown || view.downed || actionsGated) return false;
            bool validPhase = string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                              string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            if (!validPhase || IsBanished(view)) return false;
            return IsThrowTargetedAtMe(view);
        }

        /// <summary>
        /// Checks whether Flash Bulb quick-use is valid right now:
        /// R2 or R3 phase, carrying ready usable <c>flash-bulb</c>, Clown NOT already suppressed,
        /// sanity &gt;= 10, AND <c>"clown"</c> in authoritative <c>strikeTargets</c> (1-hop range parity).
        /// </summary>
        public static bool CanUseFlashBulb(ClownStrikeView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsClown || view.downed || actionsGated) return false;
            bool validPhase = string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                              string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            if (!validPhase || IsBanished(view)) return false;
            if (view.clown != null && view.clown.suppressed) return false;
            if (view.sanity < FlashBulbSanityCost) return false;
            // Server requires player within 1 hop of the Clown (exact same range gate that adds "clown" to strikeTargets).
            if (!ContainsIgnoreCase(view.strikeTargets, ClownTargetId)) return false;

            ClownItemState flashBulb = FindCarriedReadyFlashBulb(view);
            if (flashBulb == null) return false;
            itemId = flashBulb.id;
            return true;
        }

        /// <summary>
        /// Returns true when the compact single-tap <c>"FLASH BULB"</c> fallback pill should be shown
        /// (when <see cref="CanUseFlashBulb"/> is true and either touch mode is active or no native Android volume bridge exists).
        /// </summary>
        public static bool ShouldShowFlashBulbFallbackButton(
            ClownStrikeView view,
            bool actionsGated,
            bool handsFreeMode,
            bool hasNativeVolumeBridge,
            out string itemId)
        {
            itemId = null;
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            return CanUseFlashBulb(view, actionsGated, out itemId);
        }

        /// <summary>
        /// Checks whether an active server-owned <c>clown-strike</c> hold in <paramref name="view"/> should be adopted locally
        /// when no local hold is currently tracked, preventing duplicate <c>beginClownStrike</c> commands.
        /// </summary>
        public static bool CanAdoptServerHold(
            ClownStrikeView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out ClownHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsClown || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!string.Equals(view.activeHold.kind, HoldKindClownStrike, StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a <c>beginClownStrike</c> attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_BANISHED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "CLOWN_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STRIKE_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_NOT_CARRIED", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_SPENT", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                   string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                   string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                   string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STOPPED", StringComparison.Ordinal) ||
                   string.Equals(code, "NOT_CONNECTED", StringComparison.Ordinal) ||
                   string.Equals(code, "UNKNOWN_PLAYER", StringComparison.Ordinal) ||
                   string.Equals(code, "INVALID_COMMAND", StringComparison.Ordinal);
        }

        /// <summary>
        /// Checks whether the local player at <c>mouth</c> (<c>strikeNodeId</c>) is eligible to start/sustain a 1.5 s Clown Strike hold.
        /// Strictly R3 only, when <c>strikeAvailable</c> is true and no other player is currently holding.
        /// Server allows bare strike (<c>itemId == null</c>) or carrying <c>sledge-prop</c>.
        /// </summary>
        public static bool CanAutoStrikeAtMouth(ClownStrikeView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsClown || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsBanished(view)) return false;
            if (view.clown == null || !view.clown.strikeAvailable) return false;
            if (view.strikeInProgressByOther) return false;

            string strikeNode = string.IsNullOrEmpty(view.clown.strikeNodeId) ? DefaultStrikeNodeId : view.clown.strikeNodeId;
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, strikeNode, StringComparison.Ordinal))
            {
                return false;
            }

            ClownItemState carriedSledge = FindCarriedUsableSledge(view);
            if (carriedSledge != null)
            {
                itemId = carriedSledge.id;
            }
            return true;
        }

        /// <summary>
        /// Resolves hands-free IMU Slash/Poke combat targeting from authoritative <c>view.strikeTargets</c>:
        /// prioritizes nearest strikable Stalker / Mimic (same node first), then <c>"clown"</c> ONLY when explicitly
        /// listed in <c>strikeTargets</c> and unsuppressed. Never fires blind out-of-range <c>hitClown</c>.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(ClownStrikeView view, bool actionsGated, out ClownCombatCommand command)
        {
            command = default(ClownCombatCommand);
            if (view == null || !view.IsClown || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsBanished(view)) return false;

            // 1. Prefer nearest strikable Jack-in-Box Stalker / Carnival Mimic (non-"clown" target, current node first)
            string enemyTargetId = SelectNearestStrikeTarget(view, includeClown: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new ClownCombatCommand
                {
                    kind = ClownCombatKind.StrikeEnemy,
                    targetId = enemyTargetId
                };
                return true;
            }

            // 2. Otherwise strike "clown" only when server strikeTargets explicitly includes "clown" and Clown is unsuppressed
            if (view.clown != null &&
                !view.clown.suppressed &&
                !view.clown.strikeAvailable &&
                HasStrikeTarget(view, ClownTargetId))
            {
                command = new ClownCombatCommand
                {
                    kind = ClownCombatKind.StrikeEnemy,
                    targetId = ClownTargetId
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for R3-only proximity + steady gaze auto-strike at <c>mouth</c>.
        /// Starts <c>BeginClownStrike</c> once gaze locks, emits <c>HoldAck</c> every 0.4 s, finishes at 1.5 s,
        /// and cancels cleanly on walk-away, look-away, node exit, or gating (local-only on <c>ALL-STOP</c>).
        /// </summary>
        public static ClownAutoStrikeDecision EvaluateAutoStrikeStep(
            ClownStrikeView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            bool currentlyHolding,
            string activeChannelId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float strikeDurationSec = StrikeDurationSeconds,
            float beginRetryAfter = 0f)
        {
            var decision = new ClownAutoStrikeDecision
            {
                action = ClownAutoStrikeAction.None,
                channelId = activeChannelId
            };

            if (view == null || !view.IsClown)
            {
                return decision;
            }

            string strikeNode = (view.clown != null && !string.IsNullOrEmpty(view.clown.strikeNodeId))
                ? view.clown.strikeNodeId
                : DefaultStrikeNodeId;

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    string.Equals(view.activeHold.kind, HoldKindClownStrike, StringComparison.OrdinalIgnoreCase))
                {
                    return decision;
                }
                if (gaze.locked && CanAutoStrikeAtMouth(view, actionsGated, out string itemId))
                {
                    decision.action = ClownAutoStrikeAction.BeginStrike;
                    decision.itemId = itemId;
                    decision.progress01 = 0f;
                }
                return decision;
            }

            // Currently striking: check cancellation conditions (walk-away, look-away, tracking loss, downed, node exit, non-R3, or window closed)
            bool atStrikeNode = !string.IsNullOrEmpty(view.myNodeId) &&
                                string.Equals(view.myNodeId, strikeNode, StringComparison.Ordinal);
            bool isR3 = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool strikeStillOpen = isR3 && view.clown != null && view.clown.strikeAvailable;
            bool shouldCancel = actionsGated || view.downed || gaze.cancelled || !atStrikeNode || (!strikeStillOpen && !IsBanished(view));

            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = ClownAutoStrikeAction.CancelStrike;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            float duration = Mathf.Max(0.25f, strikeDurationSec);
            float progress = view.activeHold != null
                ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(Mathf.Max(0f, holdElapsedSec) / duration);
            decision.progress01 = progress;

            bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
            bool elapsedDone = holdElapsedSec >= duration;

            if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                decision.action = ClownAutoStrikeAction.FinishStrike;
                decision.channelId = activeChannelId;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = ClownAutoStrikeAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        /// <summary>Finds the highest-priority STAGED item at the local player's current node for proximity auto-pickup.</summary>
        public static ClownItemState FindAutoPickupItem(ClownStrikeView view, bool actionsGated)
        {
            if (view == null || !view.IsClown || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        /// <summary>Resolves the highest-priority context action for fallback touch mode (when <c>handsFreeMode == false</c>).</summary>
        public static ClownActionRecommendation ResolvePrimaryAction(ClownStrikeView view, bool actionsGated)
        {
            if (view == null || !view.IsClown || view.downed || actionsGated)
            {
                return ClownActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return ClownActionRecommendation.None();
            }

            string strikeNode = (view.clown != null && !string.IsNullOrEmpty(view.clown.strikeNodeId))
                ? view.clown.strikeNodeId
                : DefaultStrikeNodeId;

            // 1. Urgent 1.0 s Humming Throw dodge
            if (CanDodgeActiveThrow(view, actionsGated: false))
            {
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.DodgeThrow,
                    label = "DODGE HUMMING THROW!",
                    nodeId = view.myNodeId,
                    remainingMs = view.clown != null && view.clown.activeThrow != null ? view.clown.activeThrow.remainingMs : 0,
                    requiresHold = false
                };
            }

            // 2. Continue active 1.5 s clown-strike hold
            if (view.activeHold != null && string.Equals(view.activeHold.kind, HoldKindClownStrike, StringComparison.OrdinalIgnoreCase))
            {
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.ContinueStrikeHold,
                    label = string.Format("HOLD CLOWN STRIKE ({0:0.0}s)", remSec),
                    itemId = view.activeHold.itemId,
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? strikeNode : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = HoldKindClownStrike,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 3. Pick up STAGED item at current node
            ClownItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 4. Begin 1.5 s Clown Strike at mouth when strikeAvailable (R3 only)
            if (CanAutoStrikeAtMouth(view, actionsGated: false, out string sledgeId))
            {
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.BeginClownStrike,
                    label = "HOLD 1.5s: STRIKE CLOWN",
                    itemId = sledgeId,
                    nodeId = strikeNode,
                    holdKind = HoldKindClownStrike,
                    remainingMs = StrikeDurationMs,
                    requiresHold = true
                };
            }

            // 5. Use Flash Bulb (R2/R3 when unsuppressed, sanity >= 10, in 1-hop range)
            if (CanUseFlashBulb(view, actionsGated: false, out string flashId))
            {
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.UseFlashBulb,
                    label = FlashBulbFallbackLabel,
                    itemId = flashId,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 6. Strike nearest Stalker/Mimic or Clown from authoritative strikeTargets
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out ClownCombatCommand cmd) &&
                cmd.kind == ClownCombatKind.StrikeEnemy)
            {
                bool isClownTarget = string.Equals(cmd.targetId, ClownTargetId, StringComparison.OrdinalIgnoreCase);
                return new ClownActionRecommendation
                {
                    kind = ClownActionKind.StrikeEnemy,
                    label = isClownTarget ? "STRIKE CLOWN" : "STRIKE ENEMY",
                    targetId = cmd.targetId,
                    requiresHold = false
                };
            }

            return ClownActionRecommendation.None();
        }

        /// <summary>Formats a concise HUD status banner with urgent Humming Throw alert, Clown HP, and Strikes X/3.</summary>
        public static string FormatStatusBanner(ClownStrikeView view)
        {
            if (view == null || !view.IsClown) return "";

            string phase = view.phase ?? "";
            if (IsBanished(view))
            {
                return "HUMMING CLOWN BANISHED!";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED — CLOWN OVERWHELMED PARTY";
            }

            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return "ALL-STOP — PAUSED";
            }

            if (view.downed)
            {
                return "YOU ARE DOWN — WAIT FOR REVIVE";
            }

            if (CanDodgeActiveThrow(view, actionsGated: false))
            {
                return "HUMMING THROW — SIDESTEP!";
            }

            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase))
            {
                return "HUMMING CLOWN — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER SLEDGE, FLASH BULB & WHISTLE";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR JACK-IN-BOX STALKERS (" + alive + " LEFT)"
                    : "R1: CLEAR JACK-IN-BOX STALKERS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & COLLECT PROPS";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R2: CLEAR CARNIVAL MIMICS (" + alive + " LEFT) — WATCH THROWS"
                    : "R2: DODGE THROWS & SURVIVE CLOWN";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR CLOWN FINALE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                ClownBossState c = view.clown;
                int hp = c != null ? c.hp : 0;
                int maxHp = c != null ? c.maxHp : 0;
                int hits = c != null ? c.hitsLanded : 0;
                int req = c != null && c.hitsRequired > 0 ? c.hitsRequired : DefaultHitsRequired;
                string stats = (maxHp > 0 ? "CLOWN " + hp + "/" + maxHp + " HP" : "CLOWN " + hp + " HP") +
                               " | STRIKES " + hits + "/" + req;

                if (c != null && c.strikeAvailable)
                {
                    string suffix = view.strikeInProgressByOther ? " (TEAMMATE STRIKING)" : "";
                    return stats + " — AIM AT MOUTH TO STRIKE" + suffix;
                }

                if (c != null && c.suppressed)
                {
                    return stats + " | SUPPRESSED — MOVE TO MOUTH";
                }

                return stats + " — SLASH OR FLASH BULB TO SUPPRESS";
            }

            return string.IsNullOrEmpty(phase) ? "" : "CLOWN: " + phase.ToUpperInvariant();
        }

        public static bool IsMovingPhase(string phase)
        {
            return string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsRoundPhase(string phase)
        {
            return string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        private static string SelectNearestStrikeTarget(ClownStrikeView view, bool includeClown = true)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            // Prefer an alive enemy sharing our current nodeId
            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeClown && string.Equals(id, ClownTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        ClownEnemyState enemy = view.enemies[e];
                        if (enemy != null && enemy.alive &&
                            string.Equals(enemy.id, id, StringComparison.Ordinal) &&
                            string.Equals(enemy.nodeId, view.myNodeId, StringComparison.Ordinal))
                        {
                            return id;
                        }
                    }
                }
            }

            // Otherwise first non-empty strikable target
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                string id = view.strikeTargets[i];
                if (string.IsNullOrEmpty(id)) continue;
                if (!includeClown && string.Equals(id, ClownTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }
            return null;
        }

        private static bool HasStrikeTarget(ClownStrikeView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool IsItemKind(ClownItemState item, string canonicalId, string altTypeA, string altTypeB)
        {
            if (item == null) return false;
            return string.Equals(item.id, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeA, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeB, StringComparison.OrdinalIgnoreCase);
        }

        private static ClownItemState FindBestStagedItemAtNode(List<ClownItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            ClownItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                ClownItemState item = items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, nodeId, StringComparison.Ordinal)) continue;

                int prio = PickupPriority(item);
                if (best == null || prio < bestPriority ||
                    (prio == bestPriority && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPriority = prio;
                }
            }
            return best;
        }

        private static int PickupPriority(ClownItemState item)
        {
            if (IsItemKind(item, SledgePropId, "SLEDGE_PROP", "SLEDGE")) return 0;
            if (IsItemKind(item, FlashBulbId, "FLASH_BULB", "FLASH")) return 1;
            if (IsItemKind(item, BrassWhistleId, "BRASS_WHISTLE", "WHISTLE")) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(ClownStrikeView view, ClownItemState item)
        {
            if (view == null || item == null || string.IsNullOrEmpty(item.id)) return false;

            bool carriedByMe =
                string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myId) &&
                string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal);

            bool inMyInventory =
                view.inventory != null &&
                ContainsOrdinal(view.inventory, item.id) &&
                (string.IsNullOrEmpty(item.state) || string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase));

            return carriedByMe || inMyInventory;
        }

        private static ClownItemState FindCarriedUsableSledge(ClownStrikeView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                ClownItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, SledgePropId, "SLEDGE_PROP", "SLEDGE")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || (!item.reusable && item.uses <= 0)) continue;
                return item;
            }
            return null;
        }

        private static ClownItemState FindCarriedReadyFlashBulb(ClownStrikeView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                ClownItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, FlashBulbId, "FLASH_BULB", "FLASH")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<ClownEnemyState> enemies)
        {
            if (enemies == null || enemies.Count == 0) return 0;
            int count = 0;
            for (int i = 0; i < enemies.Count; i++)
            {
                if (enemies[i] != null && enemies[i].alive) count++;
            }
            return count;
        }

        private static bool ContainsOrdinal(List<string> list, string value)
        {
            if (list == null || string.IsNullOrEmpty(value)) return false;
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i], value, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        private static bool ContainsIgnoreCase(List<string> list, string value)
        {
            if (list == null || string.IsNullOrEmpty(value)) return false;
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i], value, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static void ParseStringList(JArray arr, List<string> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                string val = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(val) && seen.Add(val))
                {
                    dest.Add(val);
                }
            }
        }

        private static ClownHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new ClownHoldState(
                holdId ?? "",
                holdKind ?? "",
                pid,
                SafeString(holdObj["itemId"]) ?? "",
                SafeString(holdObj["nodeId"]) ?? "",
                SafeLong(holdObj["startedAt"], 0L),
                SafeLong(holdObj["completeAt"], 0L),
                SafeLong(holdObj["leaseExpiresAt"], 0L),
                Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
        }

        private static void ParseHolds(JArray arr, List<ClownHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                ClownHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParseItems(JArray arr, List<ClownItemState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string typeId = SafeString(obj["typeId"]) ?? "";
                string label = SafeString(obj["label"]);
                if (string.IsNullOrWhiteSpace(label)) label = id;
                string state = SafeString(obj["state"]) ?? "";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                string carriedBy = SafeString(obj["carriedBy"]) ?? "";
                int uses = Math.Max(0, SafeInt(obj["uses"], 1));
                bool reusable = SafeBool(obj["reusable"], false);
                bool spent = SafeBool(obj["spent"], false);
                long readyAt = Math.Max(0L, SafeLong(obj["readyAt"], 0L));

                dest.Add(new ClownItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<ClownEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "jack-in-box-stalker";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new ClownEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
            }
        }

        private static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            return val.Type == JTokenType.String ? (string)val.Value : null;
        }

        private static int SafeInt(JToken token, int fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try
                    {
                        long v = Convert.ToInt64(val.Value);
                        if (v < int.MinValue) return int.MinValue;
                        if (v > int.MaxValue) return int.MaxValue;
                        return (int)v;
                    }
                    catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        if (double.IsNaN(d) || double.IsInfinity(d)) return fallback;
                        if (d < int.MinValue) return int.MinValue;
                        if (d > int.MaxValue) return int.MaxValue;
                        return (int)Math.Round(d);
                    }
                    catch { return fallback; }
                default:
                    return fallback;
            }
        }

        private static long SafeLong(JToken token, long fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try { return Convert.ToInt64(val.Value); } catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        return double.IsNaN(d) || double.IsInfinity(d) ? fallback : (long)Math.Round(d);
                    }
                    catch { return fallback; }
                default:
                    return fallback;
            }
        }

        private static bool SafeBool(JToken token, bool fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            return val.Type == JTokenType.Boolean ? (bool)val.Value : fallback;
        }
    }

    /// <summary>
    /// Location-first, minimal-touch hands-free AR presenter for Humming Clown H0-03 (<c>H0-03.humming-clown</c>):
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Physical sidestep / crouch auto-calls <c>DodgeThrow()</c> when targeted by the 1.0 s Humming Throw tell
    ///   - Phone overhead slash strikes nearest target in authoritative <c>strikeTargets</c> (Stalkers / Mimics / <c>"clown"</c>)
    ///   - Phone forward poke / Volume Up fires <c>UseFlashBulb</c> when eligible (R2/R3, carrying ready <c>flash-bulb</c>,
    ///     <c>!suppressed</c>, <c>sanity &gt;= 10</c>, and <c>"clown"</c> in <c>strikeTargets</c>); poke falls back to combat strike
    ///   - Proximity steady dwell (0.6 s, 1.0 s backoff) auto-picks up staged items (<c>sledge-prop</c>, <c>flash-bulb</c>, <c>brass-whistle</c>)
    ///   - R3-only proximity + steady camera gaze at <c>mouth</c> auto-starts <c>BeginClownStrike</c>, sends <c>HoldAck</c> every 0.4 s,
    ///     completes <c>FinishClownStrike</c> at 1.5 s, and cancels cleanly on walk-away / look-away / gating (local-only on <c>ALL-STOP</c>)
    /// - Minimal HUD (<c>sortingOrder = 455</c>, y: 0.33..0.42): Clown HP, Strikes X/3, urgent <c>"HUMMING THROW — SIDESTEP!"</c> alert,
    ///   1.5 s Strike progress bar, and compact <c>"FLASH BULB"</c> fallback pill when <c>!HasNativeVolumeBridge</c>
    /// - World-space AR visuals: hollow octagonal URP Unlit Strike ring at <c>mouth</c> and recycled 16-slot Stalker/Mimic markers
    ///   with zero per-frame allocations.
    /// </summary>
    public sealed class ClownStrikeArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int RingSegments = 8;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        [Header("Hands-Free & HUD")]
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private int sortingOrder = 455;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Strike & Auto-Pickup Tuning")]
        [SerializeField] private float strikeDurationSeconds = ClownStrikeLogic.StrikeDurationSeconds;
        [SerializeField] private float holdAckIntervalSeconds = ClownStrikeLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color strikeLockedAmberColor = new Color(0.96f, 0.56f, 0.14f, 0.54f);
        [SerializeField] private Color strikeReadyEmeraldColor = new Color(0.16f, 0.92f, 0.52f, 0.76f);
        [SerializeField] private Color strikeBanishedGoldColor = new Color(1.00f, 0.92f, 0.68f, 0.84f);
        [SerializeField] private Color stalkerColor = new Color(0.86f, 0.30f, 0.58f, 0.78f);
        [SerializeField] private Color mimicColor = new Color(0.96f, 0.68f, 0.18f, 0.80f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.24f, 0.32f, 0.88f);

        private static readonly Color BannerBgColor = new Color(0.07f, 0.05f, 0.10f, 0.84f);
        private static readonly Color BannerThrowUrgentBgColor = new Color(0.74f, 0.10f, 0.14f, 0.96f);
        private static readonly Color BannerStrikeReadyBgColor = new Color(0.08f, 0.34f, 0.22f, 0.90f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color ProgressFillColor = new Color(0.18f, 0.88f, 0.54f, 0.92f);
        private static readonly Color DodgeBtnColor = new Color(0.86f, 0.16f, 0.20f, 0.98f);
        private static readonly Color PickupBtnColor = new Color(0.18f, 0.46f, 0.74f, 0.94f);
        private static readonly Color StrikeHoldBtnColor = new Color(0.12f, 0.68f, 0.46f, 0.96f);
        private static readonly Color FlashBulbBtnColor = new Color(0.76f, 0.58f, 0.14f, 0.96f);
        private static readonly Color CombatBtnColor = new Color(0.76f, 0.24f, 0.28f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.16f, 0.78f, 0.52f, 0.96f);

        private sealed class RingVisual
        {
            public Transform root;
            public Material mat;
            public bool shown;
        }

        private sealed class EnemySlot
        {
            public string id;
            public string kind;
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool strikable;
            public bool shown;
            public float phase;
            public Transform root;
            public Material mat;
        }

        // ---- AR world state (pre-allocated / recycled, zero LateUpdate GC) ----
        private Transform _arRoot;
        private RingVisual _strikeRing;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>(MaxEnemies);
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly HashSet<string> _aliveEnemyIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);
        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;

        // ---- snapshot & recommendation state ----
        private ClownStrikeView _clownView = new ClownStrikeView();
        private ClownActionRecommendation _currentRec = ClownActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;

        // ---- hands-free dodge, gaze & hold state ----
        private string _lastDodgedThrowId;
        private GazeDwellTracker _strikeGazeTracker;
        private GazeLockState _lastStrikeGaze;
        private float _pickupDwellSeconds;
        private string _pickupCandidateItemId;
        private float _nextPickupAllowedAt;

        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private bool _pointerDownStartedHold;
        private string _holdChannelId;
        private string _holdKind;
        private string _lastCancelledChannelId;
        private bool _holdServerSeen;
        private bool _finishSent;
        private int _holdReleaseFrame = -1;
        private float _holdStartedAt;
        private float _nextAckAt;
        private float _finishRetryAfter;
        private float _nextBeginRetryAt;
        private float _strikeReadyAt;
        private int _lastProgressTenths = -1;
        private bool _lastProgressHolding;
        private bool _lastProgressFinishSent;
        private float _lastStrikeFill = -1f;
        private string _lastBannerText = "";

        // ---- HUD (y: 0.33..0.42) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _strikeProgressRoot;
        private RectTransform _strikeProgressFill;
        private Text _strikeProgressText;
        private Button _actionButton;
        private Image _actionButtonBg;
        private Text _actionButtonLabel;
        private RectTransform _holdBar;
        private bool _uiAllowed = true;

        public bool HandsFreeMode
        {
            get => handsFreeMode;
            set
            {
                if (handsFreeMode != value)
                {
                    handsFreeMode = value;
                    _touchPointerDown = false;
                    _pendingTouchCancel = false;
                    _pointerDownStartedHold = false;
                    if (_holding)
                    {
                        CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
                    }
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public int ActiveEnemyCount => _activeEnemyCount;
        public ClownStrikeView CurrentView => _clownView;
        public ClownActionRecommendation CurrentRecommendation => _currentRec;

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(
            MinotaurClient c,
            RoomLocationTracker t,
            RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            Unwire();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
            _uiDirty = true;
        }

        public void SetUiVisible(bool visible)
        {
            _uiAllowed = visible;
            if (_canvas != null)
            {
                _canvas.enabled = _uiAllowed && IsClownActive();
            }
        }

        private void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            BuildHud();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
            _uiDirty = true;
        }

        private void OnDisable()
        {
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            Unwire();
            HideAllAr();
            HideHud();
        }

        private void OnDestroy()
        {
            Unwire();
            for (int i = 0; i < _materials.Count; i++)
            {
                if (_materials[i] != null) Destroy(_materials[i]);
            }
            _materials.Clear();
            if (_arRoot != null) Destroy(_arRoot.gameObject);
        }

        private void Wire()
        {
            if (!_wired && client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.RoomPackageReady += OnRoomPackageReady;
                client.ActionsPausedChanged += OnPausedChanged;
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                client.LinkStateChanged += OnLinkChanged;
                client.ServerError += OnServerError;
                _wired = true;
            }

            if (!_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhysicalSidestep += OnHandsFreeDodgeGesture;
                handsFreeController.OnPhysicalCrouch += OnHandsFreeDodgeGesture;
                handsFreeController.OnPhoneSlash += OnHandsFreeCombatGesture;
                handsFreeController.OnPhonePoke += OnHandsFreePokeGesture;
                handsFreeController.OnVolumeUpBatterySwap += OnHandsFreeVolumeUp;
                handsFreeController.OnPoseMotionTelemetry += OnMotionTelemetry;
                _handsFreeWired = true;
            }
        }

        private void Unwire()
        {
            if (_wired && client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.RoomPackageReady -= OnRoomPackageReady;
                client.ActionsPausedChanged -= OnPausedChanged;
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
                client.LinkStateChanged -= OnLinkChanged;
                client.ServerError -= OnServerError;
            }
            _wired = false;

            if (_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhysicalSidestep -= OnHandsFreeDodgeGesture;
                handsFreeController.OnPhysicalCrouch -= OnHandsFreeDodgeGesture;
                handsFreeController.OnPhoneSlash -= OnHandsFreeCombatGesture;
                handsFreeController.OnPhonePoke -= OnHandsFreePokeGesture;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
                handsFreeController.OnPoseMotionTelemetry -= OnMotionTelemetry;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreeDodgeGesture(float magnitude)
        {
            if (!handsFreeMode || !IsClownActive() || IsActionsGated()) return;
            if (!ClownStrikeLogic.CanDodgeActiveThrow(_clownView, actionsGated: false)) return;

            string throwId = _clownView.clown != null && _clownView.clown.activeThrow != null
                ? _clownView.clown.activeThrow.id
                : null;
            if (!string.IsNullOrEmpty(throwId) &&
                string.Equals(throwId, _lastDodgedThrowId, StringComparison.Ordinal))
            {
                return;
            }

            if (client != null && client.DodgeThrow())
            {
                _lastDodgedThrowId = throwId;
                _uiDirty = true;
            }
        }

        private void OnHandsFreePokeGesture(float magnitude)
        {
            if (!handsFreeMode || !IsClownActive() || IsActionsGated()) return;

            if (ClownStrikeLogic.CanUseFlashBulb(_clownView, actionsGated: false, out string flashId))
            {
                if (client != null && client.UseFlashBulb(flashId))
                {
                    _uiDirty = true;
                }
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsClownActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!ClownStrikeLogic.ResolveHandsFreeCombatAction(_clownView, actionsGated: false, out ClownCombatCommand cmd))
            {
                return;
            }

            if (cmd.kind == ClownCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                if (client != null && client.Strike(cmd.targetId))
                {
                    _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsClownActive() || IsActionsGated()) return;
            if (ClownStrikeLogic.CanUseFlashBulb(_clownView, actionsGated: false, out string flashId))
            {
                if (client != null && client.UseFlashBulb(flashId))
                {
                    _uiDirty = true;
                }
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsClownActive() || client == null) return;
            if (_clownView == null || _clownView.downed || !ClownStrikeLogic.IsMovingPhase(_clownView.phase) || IsActionsGated()) return;

            string strikeNode = (_clownView.clown != null && !string.IsNullOrEmpty(_clownView.clown.strikeNodeId))
                ? _clownView.clown.strikeNodeId
                : ClownStrikeLogic.DefaultStrikeNodeId;

            string gazeNode = _lastStrikeGaze.inRange && _lastStrikeGaze.inCone ? strikeNode : _clownView.myNodeId;
            int steadyMs = Mathf.RoundToInt(Mathf.Max(0f, motion.StillnessSeconds) * 1000f);
            int gazeDwellMs = Mathf.RoundToInt(Mathf.Max(0f, _lastStrikeGaze.dwellSeconds) * 1000f);

            client.ReportMotion(
                motion.SpeedMps,
                motion.LateralImpulseMeters,
                motion.VerticalDipMeters,
                motion.IsStill,
                steadyMs,
                gazeNode,
                _lastStrikeGaze.locked,
                gazeDwellMs);
        }

        // =================================================================== client events

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (paused)
            {
                _strikeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                if (_holding)
                {
                    CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
                }
            }
            _uiDirty = true;
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            _strikeGazeTracker.Reset();
            _pickupDwellSeconds = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            _lastDodgedThrowId = null;
            CancelActiveHold(sendServerCancel: false);
            _uiDirty = true;
        }

        private void OnResumed(MinotaurResumedEvent evt)
        {
            _uiDirty = true;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined)
            {
                _strikeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _lastDodgedThrowId = null;
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + ClownStrikeLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    ClownStrikeLogic.CanAdoptServerHold(_clownView, currentlyHolding: false, _lastCancelledChannelId, out ClownHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, now);
                }
                else if (_holding && !_holdServerSeen)
                {
                    ClearHoldState();
                }
                _uiDirty = true;
                return;
            }

            if (ClownStrikeLogic.IsBeginHoldErrorCode(code))
            {
                if (_pendingTouchCancel)
                {
                    _pendingTouchCancel = false;
                    _touchPointerDown = false;
                }
                if (_holding && !_holdServerSeen && now - _holdStartedAt < 0.75f)
                {
                    _touchPointerDown = false;
                    _pendingTouchCancel = false;
                    ClearHoldState();
                    _nextBeginRetryAt = now + ClownStrikeLogic.BeginRetryBackoffSeconds;
                    _uiDirty = true;
                    return;
                }
            }

            if (!_holding) return;

            if (_finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "CLOWN_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsClownHaunt)
            {
                _clownView = new ClownStrikeView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _lastDodgedThrowId = null;
                _strikeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _clownView = ClownStrikeLogic.Parse(view.raw);
            if (!_clownView.IsClown)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _lastDodgedThrowId = null;
                _strikeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            if (_clownView.clown == null || _clownView.clown.activeThrow == null ||
                (!string.IsNullOrEmpty(_lastDodgedThrowId) &&
                 !string.Equals(_clownView.clown.activeThrow.id, _lastDodgedThrowId, StringComparison.Ordinal)))
            {
                _lastDodgedThrowId = null;
            }

            string phase = _clownView.phase;
            bool isWin = ClownStrikeLogic.IsBanished(_clownView);
            _lastActivePlay = ClownStrikeLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_clownView.strikeTargets != null)
            {
                for (int i = 0; i < _clownView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_clownView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_clownView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<ClownEnemyState> enemies = _clownView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                ClownEnemyState e = enemies[i];
                if (e != null && e.alive && !string.IsNullOrEmpty(e.id) && !string.IsNullOrEmpty(e.nodeId))
                {
                    _aliveEnemyIds.Add(e.id);
                }
            }

            for (int i = 0; i < _enemySlots.Count; i++)
            {
                _enemySlots[i].active = false;
                _enemySlots[i].strikable = false;
            }
            _nodeSlotCounts.Clear();

            for (int i = 0; i < enemies.Count; i++)
            {
                ClownEnemyState e = enemies[i];
                if (e == null || !e.alive || string.IsNullOrEmpty(e.id) || string.IsNullOrEmpty(e.nodeId)) continue;

                if (!_enemySlotById.TryGetValue(e.id, out EnemySlot slot))
                {
                    EnemySlot recyclable = null;
                    for (int s = 0; s < _enemySlots.Count; s++)
                    {
                        EnemySlot candidate = _enemySlots[s];
                        if (!candidate.active && (string.IsNullOrEmpty(candidate.id) || !_aliveEnemyIds.Contains(candidate.id)))
                        {
                            recyclable = candidate;
                            break;
                        }
                    }

                    if (recyclable != null)
                    {
                        if (!string.IsNullOrEmpty(recyclable.id)) _enemySlotById.Remove(recyclable.id);
                        recyclable.id = e.id;
                        if (recyclable.root != null) recyclable.root.name = "ClownEnemy_" + e.id;
                        slot = recyclable;
                        _enemySlotById[e.id] = slot;
                    }
                    else
                    {
                        if (_enemySlots.Count >= MaxEnemies) continue;
                        slot = CreateEnemySlot(e.id, _enemySlots.Count);
                        _enemySlotById[e.id] = slot;
                        _enemySlots.Add(slot);
                    }
                }

                _nodeSlotCounts.TryGetValue(e.nodeId, out int countOnNode);
                _nodeSlotCounts[e.nodeId] = countOnNode + 1;

                slot.kind = e.kind;
                slot.nodeId = e.nodeId;
                slot.slotIndex = countOnNode;
                slot.strikable = _strikeTargetSet.Contains(e.id);
                slot.active = true;
            }
        }

        private void SyncHoldFromSnapshot()
        {
            if (_clownView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_clownView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_clownView.activeHold != null &&
                        string.Equals(_clownView.activeHold.kind, ClownStrikeLogic.HoldKindClownStrike, StringComparison.OrdinalIgnoreCase) &&
                        !string.IsNullOrEmpty(_clownView.activeHold.id))
                    {
                        string cancelledId = _clownView.activeHold.id;
                        _lastCancelledChannelId = cancelledId;
                        _pendingTouchCancel = false;
                        if (client != null && client.IsJoined && !client.Stopped)
                        {
                            client.Cancel(cancelledId);
                        }
                        _uiDirty = true;
                    }
                    return;
                }

                if ((handsFreeMode || _touchPointerDown) &&
                    ClownStrikeLogic.CanAdoptServerHold(_clownView, currentlyHolding: false, _lastCancelledChannelId, out ClownHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_clownView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_clownView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_clownView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_clownView.activeHold.id))
                {
                    _holdChannelId = _clownView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_clownView.activeHold.kind))
                {
                    _holdKind = _clownView.activeHold.kind;
                }
            }
            else if (_holdServerSeen || _finishSent)
            {
                ClearHoldState();
            }
        }

        // =================================================================== update, hands-free dwell & hold loop

        private void Update()
        {
            if (!IsClownActive())
            {
                if (_holding) ClearHoldState();
                _strikeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                HideHud();
                return;
            }

            float now = Time.realtimeSinceStartup;
            float dt = Time.unscaledDeltaTime;
            bool gated = IsActionsGated();
            bool strikeOnCooldown = now < _strikeReadyAt;
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;

            if (gated != _lastGated ||
                strikeOnCooldown != _lastStrikeCooldown ||
                handsFreeMode != _lastHandsFreeMode ||
                hasNativeVolumeBridge != _lastHasNativeVolumeBridge)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
                _lastHasNativeVolumeBridge = hasNativeVolumeBridge;
                _uiDirty = true;
            }

            if (handsFreeMode)
            {
                TickHandsFreeAutoPickup(now, dt, gated);
                TickHandsFreeAutoStrike(now, dt, gated);
            }
            else if (_holding)
            {
                TickTouchHold(now, gated);
            }

            if (_uiDirty)
            {
                RefreshHud(now, gated);
            }
        }

        private void TickHandsFreeAutoPickup(float now, float dt, bool gated)
        {
            if (gated || _holding || now < _nextPickupAllowedAt)
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                return;
            }

            ClownItemState item = ClownStrikeLogic.FindAutoPickupItem(_clownView, actionsGated: false);
            if (item == null || string.IsNullOrEmpty(item.id))
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                return;
            }

            bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
            if (!isStill)
            {
                _pickupDwellSeconds = 0f;
                return;
            }

            if (!string.Equals(_pickupCandidateItemId, item.id, StringComparison.Ordinal))
            {
                _pickupCandidateItemId = item.id;
                _pickupDwellSeconds = 0f;
            }

            _pickupDwellSeconds += dt;
            if (_pickupDwellSeconds >= Mathf.Max(0.15f, pickupDwellRequiredSeconds))
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                if (client != null && client.PickupItem(item.id))
                {
                    _nextPickupAllowedAt = now + Mathf.Max(0.35f, pickupCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void TickHandsFreeAutoStrike(float now, float dt, bool gated)
        {
            RefreshNodesIfNeeded();

            string strikeNode = (_clownView.clown != null && !string.IsNullOrEmpty(_clownView.clown.strikeNodeId))
                ? _clownView.clown.strikeNodeId
                : ClownStrikeLogic.DefaultStrikeNodeId;

            bool isR3 = string.Equals(_clownView.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool eligibleNode = !string.IsNullOrEmpty(_clownView.myNodeId) &&
                                string.Equals(_clownView.myNodeId, strikeNode, StringComparison.Ordinal);

            GazeLockState gaze;
            if (gated || _clownView.downed || !isR3 || !eligibleNode || (_clownView.clown == null || !_clownView.clown.strikeAvailable))
            {
                bool wasEngaged = _strikeGazeTracker.engaged;
                _strikeGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(strikeNode, out Vector3 strikeRoomPos))
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                Vector3 camForward = motion.RoomRotation * Vector3.forward;
                gaze = handsFreeController.Detector.EvaluateGazeDwell(
                    ref _strikeGazeTracker,
                    motion.RoomPosition,
                    camForward,
                    strikeRoomPos,
                    dt,
                    motion.IsStill,
                    SpatialMotionDetector.DefaultGazeMaxDistanceMeters,
                    SpatialMotionDetector.DefaultGazeMaxAngleDeg,
                    gazeLockRequiredSeconds,
                    requireStillness: true);
            }
            else
            {
                // Graceful stillness-only dwell fallback when RoomPackage node binding is unavailable
                bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
                if (isStill)
                {
                    _strikeGazeTracker.engaged = true;
                    _strikeGazeTracker.dwellSeconds += dt;
                    gaze = new GazeLockState
                    {
                        inRange = true,
                        inCone = true,
                        dwellSeconds = _strikeGazeTracker.dwellSeconds,
                        locked = _strikeGazeTracker.dwellSeconds >= Mathf.Max(0.1f, gazeLockRequiredSeconds),
                        cancelled = false
                    };
                }
                else
                {
                    bool wasEngaged = _strikeGazeTracker.engaged;
                    _strikeGazeTracker.Reset();
                    gaze = new GazeLockState { cancelled = wasEngaged };
                }
            }

            _lastStrikeGaze = gaze;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            ClownAutoStrikeDecision step = ClownStrikeLogic.EvaluateAutoStrikeStep(
                _clownView,
                gated,
                isStopped,
                gaze,
                _holding,
                _holdChannelId,
                elapsed,
                _nextAckAt,
                now,
                _finishSent,
                _finishRetryAfter,
                strikeDurationSeconds,
                _nextBeginRetryAt);

            switch (step.action)
            {
                case ClownAutoStrikeAction.BeginStrike:
                    if (client != null && client.BeginClownStrike(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case ClownAutoStrikeAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case ClownAutoStrikeAction.FinishStrike:
                    _finishSent = true;
                    if (client != null)
                    {
                        client.FinishClownStrike(step.channelId);
                    }
                    break;

                case ClownAutoStrikeAction.CancelStrike:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeStrikeBar(step.progress01, gaze);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _clownView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_clownView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);
            float duration = Mathf.Max(0.25f, strikeDurationSeconds);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            bool serverRemainingDone = _clownView.activeHold != null && _clownView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishClownStrike(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _clownView.activeHold != null
                ? Mathf.Clamp01(1f - (_clownView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            int tenths = Mathf.RoundToInt(Mathf.Max(0f, duration * (1f - progress)) * 10f);
            if (_actionButtonLabel != null && (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                _actionButtonLabel.text = _finishSent
                    ? "HOLD CLOWN STRIKE (FINISHING...)"
                    : string.Format("HOLD CLOWN STRIKE ({0:0.0}s)", tenths * 0.1f);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsClownActive())
            {
                HideAllAr();
                return;
            }

            RefreshNodesIfNeeded();
            if (!ComputeShowAr())
            {
                HideAllAr();
                return;
            }

            _shown = true;
            bool frozen = client.Stopped;
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.2f);

            UpdateStrikeRing(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsClownActive()
        {
            return client != null && client.View != null && client.View.IsClownHaunt &&
                   _clownView != null && _clownView.IsClown;
        }

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || tracker == null || !tracker.IsActive) return false;
            RoomGameLocation loc = tracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool IsActionsGated()
        {
            return client == null || !client.IsJoined || client.ActionsPaused || LocalizationLost();
        }

        private void OnActionPointerDown()
        {
            _touchPointerDown = true;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            if (handsFreeMode || !IsClownActive() || IsActionsGated() || _holding) return;

            ClownActionRecommendation rec = ClownStrikeLogic.ResolvePrimaryAction(_clownView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == ClownActionKind.BeginClownStrike)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginClownStrike(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == ClownActionKind.ContinueStrikeHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.channelId, serverSeen: true, viaTouch: true, now);
                if (!string.IsNullOrEmpty(rec.channelId))
                {
                    client.HoldAck(rec.channelId);
                }
            }
            _uiDirty = true;
        }

        private void OnActionPointerUp()
        {
            _touchPointerDown = false;
            if (_pointerDownStartedHold)
            {
                _holdReleaseFrame = Time.frameCount;
                _pointerDownStartedHold = false;
            }
            if (!_holding || !_holdViaTouch) return;

            _holdReleaseFrame = Time.frameCount;
            if (!_finishSent)
            {
                if (!_holdServerSeen && string.IsNullOrEmpty(_holdChannelId))
                {
                    _pendingTouchCancel = true;
                }
                CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            }
            else
            {
                ClearHoldState();
            }
            _uiDirty = true;
        }

        private void OnActionClicked()
        {
            if (_holding || Time.frameCount == _holdReleaseFrame) return;
            if (!IsClownActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                if (ClownStrikeLogic.ShouldShowFlashBulbFallbackButton(
                        _clownView, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge, out string flashId))
                {
                    if (client.UseFlashBulb(flashId))
                    {
                        _uiDirty = true;
                    }
                }
                return;
            }

            ClownActionRecommendation rec = ClownStrikeLogic.ResolvePrimaryAction(_clownView, actionsGated: false);
            if (rec.requiresHold || rec.kind == ClownActionKind.None) return;

            switch (rec.kind)
            {
                case ClownActionKind.DodgeThrow:
                    client.DodgeThrow();
                    break;
                case ClownActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case ClownActionKind.UseFlashBulb:
                    client.UseFlashBulb(rec.itemId);
                    break;
                case ClownActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now, string holdKind = ClownStrikeLogic.HoldKindClownStrike)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
            _holdChannelId = channelId;
            _holdKind = holdKind;
            _holdServerSeen = serverSeen;
            _finishSent = false;
            _holdStartedAt = now;
            _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastStrikeFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(ClownHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            float dur = Mathf.Max(0.25f, strikeDurationSeconds);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now; // Immediately send HoldAck heartbeat on next tick
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _clownView != null && _clownView.activeHold != null)
            {
                channel = _clownView.activeHold.id;
            }

            ClearHoldState();

            if (sendServerCancel && client != null && client.IsJoined && !client.Stopped && !string.IsNullOrEmpty(channel))
            {
                _lastCancelledChannelId = channel;
                client.Cancel(channel);
            }
        }

        private void ClearHoldState()
        {
            _holding = false;
            _holdViaTouch = false;
            _holdChannelId = null;
            _holdKind = null;
            _holdServerSeen = false;
            _finishSent = false;
            _holdStartedAt = 0f;
            _nextAckAt = 0f;
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastStrikeFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("ClownStrikeHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, GameTypeArOverlay at y 0.87..0.93, and REC HUD at y > 0.90).
            var rootGo = new GameObject("ClownHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: Clown HP, Strikes X/3, urgent Humming Throw alert (non-raycast)
            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.54f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 27, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 16;
            _bannerText.resizeTextMaxSize = 27;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            // Hands-free non-interactive 1.5 s Strike progress bar
            var progGo = new GameObject("HandsFreeStrikeProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.48f);
            _strikeProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _strikeProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_strikeProgressFill, 0f, 0f, 0f, 1f);

            _strikeProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _strikeProgressText.resizeTextForBestFit = true;
            _strikeProgressText.resizeTextMinSize = 15;
            _strikeProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_strikeProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Compact fallback touch button / Flash Bulb pill (when touch mode OR !HasNativeVolumeBridge)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "ClownFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
            _actionButtonBg = _actionButton.GetComponent<Image>();
            _actionButtonLabel = _actionButton.GetComponentInChildren<Text>(true);
            if (_actionButtonLabel != null)
            {
                _actionButtonLabel.fontSize = 28;
                _actionButtonLabel.resizeTextForBestFit = true;
                _actionButtonLabel.resizeTextMinSize = 16;
                _actionButtonLabel.resizeTextMaxSize = 28;
            }

            _holdBar = B4Ui.AddHoldBar(_actionButton);
            var holdDetector = _actionButton.gameObject.AddComponent<B4HoldButton>();
            holdDetector.Pressed += OnActionPointerDown;
            holdDetector.Released += OnActionPointerUp;
            _actionButton.onClick.AddListener(OnActionClicked);
            _actionButton.gameObject.SetActive(false);

            HideHud();
        }

        private void HideHud()
        {
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        private void UpdateHandsFreeStrikeBar(float strikeProgress01, GazeLockState gaze)
        {
            if (_strikeProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_strikeProgressRoot.activeSelf != showBar)
            {
                _strikeProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastStrikeFill = -1f;
                return;
            }

            float fill = _holding
                ? Mathf.Clamp01(strikeProgress01)
                : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_strikeProgressFill != null && Mathf.Abs(fill - _lastStrikeFill) > 0.005f)
            {
                _lastStrikeFill = fill;
                _strikeProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int tenths = _holding
                ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Max(0f, strikeDurationSeconds * (1f - fill)) * 10f))
                : -2;

            if (_strikeProgressText != null &&
                (tenths != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                if (_holding)
                {
                    _strikeProgressText.text = _finishSent
                        ? "AUTO-STRIKE: FINISHING..."
                        : string.Format("AUTO-STRIKE CLOWN ({0:0.0}s) — KEEP STEADY GAZE", tenths * 0.1f);
                }
                else
                {
                    _strikeProgressText.text = "LOCKING GAZE AT MOUTH — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsClownActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                bool throwAtMe = ClownStrikeLogic.CanDodgeActiveThrow(_clownView, actionsGated: false);
                bool strikeReady = _clownView.clown != null && _clownView.clown.strikeAvailable;
                if (throwAtMe) _bannerBg.color = BannerThrowUrgentBgColor;
                else if (strikeReady) _bannerBg.color = BannerStrikeReadyBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = ClownStrikeLogic.FormatStatusBanner(_clownView);
                if (gated && !string.IsNullOrEmpty(client.PauseReason))
                {
                    banner = client.PauseReason + " | " + banner;
                }
                if (!string.Equals(_lastBannerText, banner, StringComparison.Ordinal))
                {
                    _lastBannerText = banner;
                    _bannerText.text = banner;
                }
            }

            _currentRec = ClownStrikeLogic.ResolvePrimaryAction(_clownView, gated);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showFlashFallback = handsFreeMode && !_holding &&
                ClownStrikeLogic.ShouldShowFlashBulbFallbackButton(
                    _clownView, gated, handsFreeMode: true, hasNativeVolumeBridge, out _);

            if (_actionButton != null)
            {
                bool showButton = showFlashFallback || (!handsFreeMode && (_holding || _currentRec.kind != ClownActionKind.None));
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    if (showFlashFallback)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = FlashBulbBtnColor;
                        if (_actionButtonLabel != null) _actionButtonLabel.text = ClownStrikeLogic.FlashBulbFallbackLabel;
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding &&
                                                 _currentRec.kind == ClownActionKind.StrikeEnemy &&
                                                 now < _strikeReadyAt;
                        _actionButton.interactable = !gated && !strikeCoolingDown;

                        if (_actionButtonBg != null)
                        {
                            _actionButtonBg.color = _holding ? HoldActiveBtnColor : ResolveActionColor(_currentRec.kind);
                        }

                        if (!_holding && _actionButtonLabel != null)
                        {
                            _actionButtonLabel.text = strikeCoolingDown ? "STRIKE (COOLING...)" : _currentRec.label;
                            SetHoldBar(0f);
                        }
                    }
                }
            }

            if ((!handsFreeMode || showFlashFallback) && _strikeProgressRoot != null && _strikeProgressRoot.activeSelf)
            {
                _strikeProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(ClownActionKind kind)
        {
            switch (kind)
            {
                case ClownActionKind.DodgeThrow: return DodgeBtnColor;
                case ClownActionKind.ContinueStrikeHold: return HoldActiveBtnColor;
                case ClownActionKind.PickupItem: return PickupBtnColor;
                case ClownActionKind.BeginClownStrike: return StrikeHoldBtnColor;
                case ClownActionKind.UseFlashBulb: return FlashBulbBtnColor;
                case ClownActionKind.StrikeEnemy: return CombatBtnColor;
                default: return PickupBtnColor;
            }
        }

        private void SetHoldBar(float progress)
        {
            if (_holdBar == null) return;
            _holdBar.anchorMax = new Vector2(Mathf.Clamp01(progress), 1f);
        }

        // =================================================================== AR world rendering (zero LateUpdate GC)

        private bool ComputeShowAr()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (client == null || !client.IsJoined || !IsClownActive()) return false;
            if (_location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment) return false;
            if (client.LocalTracking == HauntTracking.Lost) return false;
            if (!_location.IsRoomLocationValid) return false;

            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            return pkg != null && string.Equals(pkg.frameId, _location.RoomFrameId, StringComparison.Ordinal);
        }

        private void RefreshNodesIfNeeded()
        {
            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            RoomFrameConvention conv = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            if (pkg == _builtFrom && conv == _builtConvention) return;

            _builtFrom = pkg;
            _builtConvention = conv;
            _nodeRoom.Clear();

            if (pkg == null || pkg.nodeBindings == null) return;
            for (int i = 0; i < pkg.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 binding = pkg.nodeBindings[i];
                if (binding == null || string.IsNullOrEmpty(binding.nodeId)) continue;
                _nodeRoom[binding.nodeId] = binding.GetUnityRoomPosition(pkg, conv);
            }
        }

        private void UpdateStrikeRing(bool frozen, float pulse)
        {
            ClownBossState clown = _clownView.clown;
            string strikeNode = (clown != null && !string.IsNullOrEmpty(clown.strikeNodeId))
                ? clown.strikeNodeId
                : ClownStrikeLogic.DefaultStrikeNodeId;

            if (!_lastActivePlay || string.IsNullOrEmpty(strikeNode) ||
                !_nodeRoom.TryGetValue(strikeNode, out Vector3 strikeRoomPos) ||
                !_location.TryRoomToWorldPosition(strikeRoomPos, out Vector3 strikeWorldPos))
            {
                SetRingShown(_strikeRing, false);
                return;
            }

            if (_strikeRing == null)
            {
                _strikeRing = CreateOctagonalRing("mouth_strike", 0.48f, strikeLockedAmberColor);
            }

            strikeWorldPos.y += groundYOffset;
            _strikeRing.root.position = strikeWorldPos;

            bool isWin = ClownStrikeLogic.IsBanished(_clownView);
            bool strikeAvailable = clown != null && clown.strikeAvailable;

            Color col;
            float alpha;
            if (isWin)
            {
                col = strikeBanishedGoldColor;
                alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
            }
            else if (strikeAvailable)
            {
                col = strikeReadyEmeraldColor;
                alpha = Mathf.Clamp(0.42f + 0.36f * (frozen ? 0.5f : pulse), 0.30f, 0.84f);
            }
            else
            {
                col = strikeLockedAmberColor;
                alpha = Mathf.Clamp(col.a, 0.30f, 0.65f);
            }

            ApplyColor(_strikeRing.mat, col, alpha);
            SetRingShown(_strikeRing, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = ClownStrikeLogic.IsBanished(_clownView);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                EnemySlot slot = _enemySlots[i];
                if (!slot.active || !_lastActivePlay || isWin || string.IsNullOrEmpty(slot.nodeId) ||
                    !_nodeRoom.TryGetValue(slot.nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetEnemyShown(slot, false);
                    continue;
                }

                worldPos.y += groundYOffset;
                bool isMimic = string.Equals(slot.kind, "carnival-mimic", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isMimic ? 0.52f : 0.44f;
                float hover = (isMimic ? 0.06f : 0.04f) * Mathf.Sin(_animT * (isMimic ? 2.4f : 1.8f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isMimic ? mimicColor : stalkerColor);
                float targetAlpha = slot.strikable
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.28f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.28f, 0.85f);
                ApplyColor(slot.mat, baseCol, targetAlpha);
                SetEnemyShown(slot, true);
                visibleCount++;
            }

            _activeEnemyCount = visibleCount;
        }

        // =================================================================== AR primitive builders

        private void EnsureArRoot()
        {
            if (_arRoot == null)
            {
                _arRoot = new GameObject("HauntClownArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("ClownRing_" + tag);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = initialColor;
            initCol.a = Mathf.Min(initCol.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            float segLen = 2f * radius * Mathf.Tan(Mathf.PI / RingSegments) * 0.86f;
            for (int s = 0; s < RingSegments; s++)
            {
                float angle = (s * Mathf.PI * 2f) / RingSegments;
                GameObject seg = CreateNoColliderPrimitive(PrimitiveType.Cube, "Seg_" + s, rootGo.transform);
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.06f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.038f, 0.034f, segLen);
                ConfigureRenderer(seg, mat);
            }

            rootGo.SetActive(false);
            return new RingVisual
            {
                root = rootGo.transform,
                mat = mat,
                shown = false
            };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("ClownEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.42f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = stalkerColor;
            initCol.a = Mathf.Min(initCol.a, 0.78f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);
            ConfigureRenderer(mesh, mat);
            mesh.SetActive(false); // HauntMonsters draws the enemy

            rootGo.SetActive(false);
            return new EnemySlot
            {
                id = enemyId,
                root = rootGo.transform,
                mat = mat,
                phase = index * 0.85f
            };
        }

        private static GameObject CreateNoColliderPrimitive(PrimitiveType type, string name, Transform parent)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            Collider col = go.GetComponent<Collider>();
            if (col != null) Destroy(col);
            go.layer = 2; // Ignore Raycast
            go.transform.SetParent(parent, false);
            return go;
        }

        private static void ConfigureRenderer(GameObject go, Material mat)
        {
            if (go == null) return;
            Renderer r = go.GetComponent<Renderer>();
            if (r == null) return;

            if (mat != null)
            {
                r.sharedMaterial = mat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            else
            {
                r.enabled = false;
            }
        }

        private static void ApplyColor(Material mat, Color color, float alpha)
        {
            if (mat == null) return;
            color.a = Mathf.Clamp(alpha, 0.05f, 0.95f);
            mat.SetColor(BaseColorId, color);
            mat.SetColor(ColorId, color);
        }

        private static void SetRingShown(RingVisual ring, bool shown)
        {
            if (ring == null || ring.shown == shown) return;
            ring.shown = shown;
            if (ring.root != null) ring.root.gameObject.SetActive(shown);
        }

        private static void SetEnemyShown(EnemySlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private void HideAllAr()
        {
            _shown = false;
            _activeEnemyCount = 0;
            SetRingShown(_strikeRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
