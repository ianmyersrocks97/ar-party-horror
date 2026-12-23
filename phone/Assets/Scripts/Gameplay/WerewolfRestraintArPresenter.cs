using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Werewolf H6-03 <c>items</c> (<c>silver-blade</c>, <c>singing-bowl</c>, <c>silver-bolts</c>).</summary>
    [Serializable]
    public sealed class WerewolfItemState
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

        public WerewolfItemState() { }

        public WerewolfItemState(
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

    /// <summary>Parsed snapshot enemy entry (Feral Hound or Pack Stalker) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class WerewolfEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public WerewolfEnemyState() { }

        public WerewolfEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed active hold channel from <c>you.hold</c> or <c>haunt.holds</c> (including <c>wolf-hold-a</c> / <c>wolf-hold-b</c> role).</summary>
    [Serializable]
    public sealed class WerewolfHoldState
    {
        public string id;
        public string kind;
        public string role;
        public string playerId;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public WerewolfHoldState() { }

        public WerewolfHoldState(
            string id,
            string kind,
            string role,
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
            this.role = role;
            this.playerId = playerId;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Parsed Werewolf boss state from <c>haunt.werewolf</c>.</summary>
    [Serializable]
    public sealed class WerewolfBossState
    {
        public int hp;
        public int maxHp;
        public bool silverStunned;
        public int silverStunRemainingMs;
        public int stunWindowDamage;
        public int stunThreshold;
        public bool calmed;
        public int calmRemainingMs;
        public int silverHitsLanded;
        public int silverHitsRequired = WerewolfRestraintLogic.DefaultSilverHitsRequired;
        public bool restraintAvailable;
        public string restraintNodeId = WerewolfRestraintLogic.DefaultRestraintNodeId;
        public string holdAPlayerId = "";
        public string holdBPlayerId = "";
        public int dualHoldOverlapMs;
        public int totalRestraintMs = WerewolfRestraintLogic.DefaultTotalRestraintMs;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Werewolf H6-03 Restraint state.</summary>
    [Serializable]
    public sealed class WerewolfRestraintView
    {
        public string scenarioId = "minotaur";
        public bool IsWerewolf => string.Equals(scenarioId, WerewolfRestraintLogic.WerewolfScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public WerewolfBossState werewolf = new WerewolfBossState();
        public WerewolfHoldState activeHold;
        public List<WerewolfHoldState> holds = new List<WerewolfHoldState>();
        public List<WerewolfItemState> items = new List<WerewolfItemState>();
        public List<string> inventory = new List<string>();
        public List<WerewolfEnemyState> enemies = new List<WerewolfEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for the Werewolf HUD fallback button.</summary>
    public enum WerewolfActionKind
    {
        None,
        ContinueRestraintHold,
        PickupItem,
        BeginRestraint,
        CalmBowl,
        SilverStrike,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for Werewolf H6-03.</summary>
    [Serializable]
    public sealed class WerewolfActionRecommendation
    {
        public WerewolfActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static WerewolfActionRecommendation None()
        {
            return new WerewolfActionRecommendation { kind = WerewolfActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free slash/poke combat command for Werewolf H6-03.</summary>
    public enum WerewolfCombatKind
    {
        None,
        StrikeEnemy,
        SilverStrike
    }

    [Serializable]
    public struct WerewolfCombatCommand
    {
        public WerewolfCombatKind kind;
        public string targetId;
        public string itemId;
    }

    /// <summary>Deterministic step action for R3 proximity + gaze auto-restraint state machine.</summary>
    public enum WerewolfAutoRestraintAction
    {
        None,
        BeginRestraint,
        SendHoldAck,
        FinishRestraint,
        CancelRestraint
    }

    [Serializable]
    public struct WerewolfAutoRestraintDecision
    {
        public WerewolfAutoRestraintAction action;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, Silver Strike / Calm Bowl (D72) gating, dual-restraint slot eligibility,
    /// gaze auto-restraint evaluation, and status banner formatting for Werewolf H6-03
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class WerewolfRestraintLogic
    {
        public const string WerewolfScenarioId = "H6-03.werewolf-restraint";
        public const string RestraintOutcomeWon = "WEREWOLF_RESTRAINED";
        public const string SilverFelledOutcomeWon = "WEREWOLF_SILVER_FELLED";
        public const string DefaultRestraintNodeId = "mouth";
        public const int DefaultSilverHitsRequired = 3;
        public const int DefaultTotalRestraintMs = 4000;
        public const float TotalRestraintSeconds = 4.0f;
        public const int CalmBowlSanityCost = 10;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const string HoldKindRestraint = "restraint";

        public const string WerewolfTargetId = "werewolf";
        public const string CalmBowlFallbackLabel = "CALM BOWL (D72)";
        public const string SilverBladeId = "silver-blade";
        public const string SingingBowlId = "singing-bowl";
        public const string SilverBoltsId = "silver-bolts";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="WerewolfRestraintView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static WerewolfRestraintView Parse(JObject snap)
        {
            var view = new WerewolfRestraintView();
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
                    WerewolfHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var wolfObj = hauntObj["werewolf"] as JObject;
                if (wolfObj != null)
                {
                    view.werewolf.hp = Math.Max(0, SafeInt(wolfObj["hp"], 0));
                    view.werewolf.maxHp = Math.Max(0, SafeInt(wolfObj["maxHp"], 0));
                    view.werewolf.silverStunned = SafeBool(wolfObj["silverStunned"], false);
                    view.werewolf.silverStunRemainingMs = Math.Max(0, SafeInt(wolfObj["silverStunRemainingMs"], 0));
                    view.werewolf.stunWindowDamage = Math.Max(0, SafeInt(wolfObj["stunWindowDamage"], 0));
                    view.werewolf.stunThreshold = Math.Max(0, SafeInt(wolfObj["stunThreshold"], 0));
                    view.werewolf.calmed = SafeBool(wolfObj["calmed"], false);
                    view.werewolf.calmRemainingMs = Math.Max(0, SafeInt(wolfObj["calmRemainingMs"], 0));
                    view.werewolf.silverHitsLanded = Math.Max(0, SafeInt(wolfObj["silverHitsLanded"], 0));
                    int hitsReq = SafeInt(wolfObj["silverHitsRequired"], DefaultSilverHitsRequired);
                    view.werewolf.silverHitsRequired = hitsReq > 0 ? hitsReq : DefaultSilverHitsRequired;
                    view.werewolf.restraintAvailable = SafeBool(wolfObj["restraintAvailable"], false);

                    string rNode = SafeString(wolfObj["restraintNodeId"]);
                    view.werewolf.restraintNodeId = string.IsNullOrEmpty(rNode) ? DefaultRestraintNodeId : rNode;

                    view.werewolf.holdAPlayerId = SafeString(wolfObj["holdAPlayerId"]) ?? "";
                    view.werewolf.holdBPlayerId = SafeString(wolfObj["holdBPlayerId"]) ?? "";
                    view.werewolf.dualHoldOverlapMs = Math.Max(0, SafeInt(wolfObj["dualHoldOverlapMs"], 0));

                    int totalMs = SafeInt(wolfObj["totalRestraintMs"], DefaultTotalRestraintMs);
                    view.werewolf.totalRestraintMs = totalMs > 0 ? totalMs : DefaultTotalRestraintMs;
                    view.werewolf.outcome = SafeString(wolfObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>Returns true when Werewolf H6-03 has been won (either dual-restraint or 3-hit silver stake).</summary>
        public static bool IsCompleted(WerewolfRestraintView view)
        {
            if (view == null) return false;
            string outcome = view.werewolf != null ? (view.werewolf.outcome ?? "") : "";
            return string.Equals(outcome, RestraintOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(outcome, SilverFelledOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Checks whether Singing Bowl (D72) calming is valid right now:
        /// strictly R3 only, <c>silverStunned &amp;&amp; !calmed</c>, carrying ready usable <c>singing-bowl</c> (<c>D72</c>),
        /// <c>sanity &gt;= 10</c>, AND <c>"werewolf"</c> in authoritative <c>strikeTargets</c> (1-hop range parity).
        /// </summary>
        public static bool CanUseCalmBowl(WerewolfRestraintView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsWerewolf || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view)) return false;
            if (view.werewolf == null || !view.werewolf.silverStunned || view.werewolf.calmed) return false;
            if (view.sanity < CalmBowlSanityCost) return false;
            // Server requires player within 1 hop of the Werewolf (exact same range gate that adds "werewolf" to strikeTargets).
            if (!ContainsIgnoreCase(view.strikeTargets, WerewolfTargetId)) return false;

            WerewolfItemState bowl = FindCarriedReadyCalmBowl(view);
            if (bowl == null) return false;
            itemId = bowl.id;
            return true;
        }

        /// <summary>
        /// Returns true when the compact single-tap <c>"CALM BOWL (D72)"</c> fallback pill should be shown
        /// (when <see cref="CanUseCalmBowl"/> is true and either touch mode is active or no native Android volume bridge exists).
        /// </summary>
        public static bool ShouldShowCalmBowlFallbackButton(
            WerewolfRestraintView view,
            bool actionsGated,
            bool handsFreeMode,
            bool hasNativeVolumeBridge,
            out string itemId)
        {
            itemId = null;
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            return CanUseCalmBowl(view, actionsGated, out itemId);
        }

        /// <summary>Returns the count (0, 1, or 2) of distinct players currently occupying <c>wolf-hold-a</c> and <c>wolf-hold-b</c>.</summary>
        public static int CountActiveRestraintHolders(WerewolfRestraintView view)
        {
            if (view == null || view.werewolf == null) return 0;
            bool hasA = !string.IsNullOrEmpty(view.werewolf.holdAPlayerId);
            bool hasB = !string.IsNullOrEmpty(view.werewolf.holdBPlayerId);
            if (hasA && hasB)
            {
                return string.Equals(view.werewolf.holdAPlayerId, view.werewolf.holdBPlayerId, StringComparison.Ordinal) ? 1 : 2;
            }
            return (hasA || hasB) ? 1 : 0;
        }

        /// <summary>Returns true when at least one restraint slot (<c>holdA</c> or <c>holdB</c>) is open for the local player.</summary>
        public static bool HasOpenRestraintSlotForMe(WerewolfRestraintView view)
        {
            if (view == null || view.werewolf == null) return false;
            string holdA = view.werewolf.holdAPlayerId;
            string holdB = view.werewolf.holdBPlayerId;
            if (string.IsNullOrEmpty(holdA) || string.IsNullOrEmpty(holdB)) return true;
            if (!string.IsNullOrEmpty(view.myId) &&
                (string.Equals(holdA, view.myId, StringComparison.Ordinal) ||
                 string.Equals(holdB, view.myId, StringComparison.Ordinal)))
            {
                return true;
            }
            return false;
        }

        /// <summary>Returns true when two distinct holders are active and <c>dualHoldOverlapMs &gt;= totalRestraintMs</c>.</summary>
        public static bool IsDualHoldReadyToFinish(WerewolfRestraintView view)
        {
            if (view == null || view.werewolf == null) return false;
            if (CountActiveRestraintHolders(view) < 2) return false;
            int targetMs = view.werewolf.totalRestraintMs > 0 ? view.werewolf.totalRestraintMs : DefaultTotalRestraintMs;
            return view.werewolf.dualHoldOverlapMs >= targetMs;
        }

        /// <summary>
        /// Checks whether an active server-owned <c>restraint</c> hold in <paramref name="view"/> should be adopted locally
        /// when no local hold is currently tracked, preventing duplicate <c>beginRestraint</c> commands.
        /// </summary>
        public static bool CanAdoptServerHold(
            WerewolfRestraintView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out WerewolfHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsWerewolf || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!string.Equals(view.activeHold.kind, HoldKindRestraint, StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a <c>beginRestraint</c> attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "WEREWOLF_NOT_STUNNED", StringComparison.Ordinal) ||
                   string.Equals(code, "WEREWOLF_NOT_CALMED", StringComparison.Ordinal) ||
                   string.Equals(code, "INVALID_ROLE", StringComparison.Ordinal) ||
                   string.Equals(code, "SLOT_OCCUPIED", StringComparison.Ordinal) ||
                   string.Equals(code, "RESTRAINT_SLOTS_FULL", StringComparison.Ordinal) ||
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
        /// Checks whether the local player at <c>mouth</c> (<c>restraintNodeId</c>) is eligible to start a Dual Restraint hold.
        /// Strictly R3 only, <c>restraintAvailable</c> (<c>silverStunned &amp;&amp; calmed</c>), and a slot (<c>holdA</c>/<c>holdB</c>) is open for this player.
        /// </summary>
        public static bool CanAutoRestraintAtMouth(WerewolfRestraintView view, bool actionsGated)
        {
            if (view == null || !view.IsWerewolf || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view)) return false;
            if (view.werewolf == null || !view.werewolf.restraintAvailable || !view.werewolf.silverStunned || !view.werewolf.calmed)
            {
                return false;
            }
            if (!HasOpenRestraintSlotForMe(view)) return false;

            string restraintNode = string.IsNullOrEmpty(view.werewolf.restraintNodeId)
                ? DefaultRestraintNodeId
                : view.werewolf.restraintNodeId;
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, restraintNode, StringComparison.Ordinal))
            {
                return false;
            }

            return true;
        }

        /// <summary>
        /// Checks whether a R3 stunned <c>SilverStrike</c> toward the 3-hit Silver Stake win is available right now.
        /// </summary>
        public static bool CanSilverStakeWhileStunned(WerewolfRestraintView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsWerewolf || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view)) return false;
            if (view.werewolf == null || !view.werewolf.silverStunned) return false;
            if (!HasStrikeTarget(view, WerewolfTargetId)) return false;

            WerewolfItemState silverWeapon = FindCarriedReadySilverWeapon(view);
            if (silverWeapon == null) return false;
            itemId = silverWeapon.id;
            return true;
        }

        /// <summary>
        /// Resolves hands-free IMU Slash/Poke combat targeting from authoritative <c>view.strikeTargets</c>:
        /// 1) In R3 when <c>silverStunned</c>, <c>"werewolf"</c> in <c>strikeTargets</c>, and carrying ready <c>silver-blade</c>/<c>silver-bolts</c>
        ///    -&gt; <see cref="WerewolfCombatKind.SilverStrike"/> (advances 3-hit Silver Stake solo/party win);
        /// 2) Otherwise strikes nearest target in authoritative <c>strikeTargets</c> (Hounds / Pack Stalkers first, then <c>"werewolf"</c>).
        /// Never fires blind out-of-range <c>hitWerewolf</c>.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(WerewolfRestraintView view, bool actionsGated, out WerewolfCombatCommand command)
        {
            command = default(WerewolfCombatCommand);
            if (view == null || !view.IsWerewolf || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsCompleted(view)) return false;

            // 1. R3 + silverStunned + "werewolf" in strikeTargets + carrying ready silver-blade/silver-bolts -> SilverStrike
            if (CanSilverStakeWhileStunned(view, actionsGated: false, out string silverItemId))
            {
                command = new WerewolfCombatCommand
                {
                    kind = WerewolfCombatKind.SilverStrike,
                    targetId = WerewolfTargetId,
                    itemId = silverItemId
                };
                return true;
            }

            // 2. Nearest strikable Feral Hound / Pack Stalker (non-"werewolf" target, current node first)
            string enemyTargetId = SelectNearestStrikeTarget(view, includeWerewolf: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new WerewolfCombatCommand
                {
                    kind = WerewolfCombatKind.StrikeEnemy,
                    targetId = enemyTargetId
                };
                return true;
            }

            // 3. Otherwise engage "werewolf" only when server strikeTargets explicitly includes "werewolf" (R2/R3):
            //    if carrying ready silver-bolts without silver-blade, fire SilverStrike(bolts) so bolts contribute to silver-stun.
            if ((string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) &&
                HasStrikeTarget(view, WerewolfTargetId))
            {
                WerewolfItemState silverWeapon = FindCarriedReadySilverWeapon(view);
                if (silverWeapon != null && IsItemKind(silverWeapon, SilverBoltsId, "SILVER_BOLTS", "BOLTS"))
                {
                    command = new WerewolfCombatCommand
                    {
                        kind = WerewolfCombatKind.SilverStrike,
                        targetId = WerewolfTargetId,
                        itemId = silverWeapon.id
                    };
                    return true;
                }

                command = new WerewolfCombatCommand
                {
                    kind = WerewolfCombatKind.StrikeEnemy,
                    targetId = WerewolfTargetId
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for R3-only proximity + steady gaze auto-restraint at <c>mouth</c>.
        /// Starts <c>BeginRestraint</c> once gaze locks, emits <c>HoldAck</c> every 0.4 s, fires <c>FinishRestraint</c>
        /// ONLY once <c>dualHoldOverlapMs &gt;= totalRestraintMs</c> (4.0 s simultaneous dual hold!), and cancels cleanly on
        /// walk-away, look-away, node exit, or gating (local-only on <c>ALL-STOP</c>).
        /// </summary>
        public static WerewolfAutoRestraintDecision EvaluateAutoRestraintStep(
            WerewolfRestraintView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            bool currentlyHolding,
            string activeChannelId,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float beginRetryAfter = 0f)
        {
            var decision = new WerewolfAutoRestraintDecision
            {
                action = WerewolfAutoRestraintAction.None,
                channelId = activeChannelId
            };

            if (view == null || !view.IsWerewolf)
            {
                return decision;
            }

            string restraintNode = (view.werewolf != null && !string.IsNullOrEmpty(view.werewolf.restraintNodeId))
                ? view.werewolf.restraintNodeId
                : DefaultRestraintNodeId;

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    string.Equals(view.activeHold.kind, HoldKindRestraint, StringComparison.OrdinalIgnoreCase))
                {
                    return decision;
                }
                if (gaze.locked && CanAutoRestraintAtMouth(view, actionsGated))
                {
                    decision.action = WerewolfAutoRestraintAction.BeginRestraint;
                    decision.progress01 = 0f;
                }
                return decision;
            }

            // Currently holding restraint: check cancellation conditions
            bool atNode = !string.IsNullOrEmpty(view.myNodeId) &&
                          string.Equals(view.myNodeId, restraintNode, StringComparison.Ordinal);
            bool isR3 = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool windowOpen = isR3 && view.werewolf != null && view.werewolf.restraintAvailable &&
                              view.werewolf.silverStunned && view.werewolf.calmed;
            bool shouldCancel = actionsGated || view.downed || gaze.cancelled || !atNode || (!windowOpen && !IsCompleted(view));

            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = WerewolfAutoRestraintAction.CancelRestraint;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            int totalMs = (view.werewolf != null && view.werewolf.totalRestraintMs > 0)
                ? view.werewolf.totalRestraintMs
                : DefaultTotalRestraintMs;
            int holders = CountActiveRestraintHolders(view);
            int overlapMs = view.werewolf != null ? Math.Max(0, view.werewolf.dualHoldOverlapMs) : 0;
            decision.progress01 = holders >= 2 ? Mathf.Clamp01((float)overlapMs / totalMs) : 0f;

            if (!finishSent && nowSec >= finishRetryAfter && IsDualHoldReadyToFinish(view))
            {
                decision.action = WerewolfAutoRestraintAction.FinishRestraint;
                decision.channelId = activeChannelId;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = WerewolfAutoRestraintAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        /// <summary>Finds the highest-priority STAGED item at the local player's current node for proximity auto-pickup.</summary>
        public static WerewolfItemState FindAutoPickupItem(WerewolfRestraintView view, bool actionsGated)
        {
            if (view == null || !view.IsWerewolf || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        /// <summary>Resolves the highest-priority context action for fallback touch mode (when <c>handsFreeMode == false</c>).</summary>
        public static WerewolfActionRecommendation ResolvePrimaryAction(WerewolfRestraintView view, bool actionsGated)
        {
            if (view == null || !view.IsWerewolf || view.downed || actionsGated)
            {
                return WerewolfActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return WerewolfActionRecommendation.None();
            }

            string restraintNode = (view.werewolf != null && !string.IsNullOrEmpty(view.werewolf.restraintNodeId))
                ? view.werewolf.restraintNodeId
                : DefaultRestraintNodeId;

            // 1. Continue active dual restraint hold
            if (view.activeHold != null && string.Equals(view.activeHold.kind, HoldKindRestraint, StringComparison.OrdinalIgnoreCase))
            {
                int holders = CountActiveRestraintHolders(view);
                string label;
                if (holders >= 2 && view.werewolf != null)
                {
                    int totalMs = view.werewolf.totalRestraintMs > 0 ? view.werewolf.totalRestraintMs : DefaultTotalRestraintMs;
                    float overlapSec = Mathf.Min(totalMs, Math.Max(0, view.werewolf.dualHoldOverlapMs)) * 0.001f;
                    label = string.Format("2/2 HOLDING {0:0.0}s/{1:0}s", overlapSec, totalMs * 0.001f);
                }
                else
                {
                    label = "1/2 WAITING FOR PARTNER";
                }
                return new WerewolfActionRecommendation
                {
                    kind = WerewolfActionKind.ContinueRestraintHold,
                    label = label,
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? restraintNode : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = HoldKindRestraint,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up STAGED item at current node
            WerewolfItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new WerewolfActionRecommendation
                {
                    kind = WerewolfActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 3. Begin Dual Restraint at mouth when restraintAvailable (R3 only, open slot)
            if (CanAutoRestraintAtMouth(view, actionsGated: false))
            {
                int holders = CountActiveRestraintHolders(view);
                return new WerewolfActionRecommendation
                {
                    kind = WerewolfActionKind.BeginRestraint,
                    label = holders == 1 ? "HOLD 4s: JOIN DUAL RESTRAINT (1/2)" : "HOLD 4s: RESTRAIN WEREWOLF",
                    nodeId = restraintNode,
                    holdKind = HoldKindRestraint,
                    remainingMs = view.werewolf != null && view.werewolf.totalRestraintMs > 0
                        ? view.werewolf.totalRestraintMs
                        : DefaultTotalRestraintMs,
                    requiresHold = true
                };
            }

            // 4. Calm Bowl (D72) in R3 when silverStunned && !calmed
            if (CanUseCalmBowl(view, actionsGated: false, out string bowlId))
            {
                return new WerewolfActionRecommendation
                {
                    kind = WerewolfActionKind.CalmBowl,
                    label = CalmBowlFallbackLabel,
                    itemId = bowlId,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 5. Silver Strike (R3 stunned) or Strike nearest enemy / Werewolf from authoritative strikeTargets
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out WerewolfCombatCommand cmd))
            {
                if (cmd.kind == WerewolfCombatKind.SilverStrike)
                {
                    return new WerewolfActionRecommendation
                    {
                        kind = WerewolfActionKind.SilverStrike,
                        label = "SILVER STAKE WEREWOLF",
                        itemId = cmd.itemId,
                        targetId = WerewolfTargetId,
                        requiresHold = false
                    };
                }
                if (cmd.kind == WerewolfCombatKind.StrikeEnemy)
                {
                    bool isWolf = string.Equals(cmd.targetId, WerewolfTargetId, StringComparison.OrdinalIgnoreCase);
                    return new WerewolfActionRecommendation
                    {
                        kind = WerewolfActionKind.StrikeEnemy,
                        label = isWolf ? "STRIKE WEREWOLF" : "STRIKE PACK",
                        targetId = cmd.targetId,
                        requiresHold = false
                    };
                }
            }

            return WerewolfActionRecommendation.None();
        }

        /// <summary>
        /// Formats a concise HUD status banner with Werewolf HP, Stun/Calm timers, Silver Stakes X/3,
        /// and Dual Hold A/B status (<c>1/2 WAITING FOR PARTNER</c> / <c>2/2 HOLDING Xs/4s</c>).
        /// </summary>
        public static string FormatStatusBanner(WerewolfRestraintView view)
        {
            if (view == null || !view.IsWerewolf) return "";

            string phase = view.phase ?? "";
            if (IsCompleted(view))
            {
                string outcome = view.werewolf != null ? (view.werewolf.outcome ?? "") : "";
                return string.Equals(outcome, SilverFelledOutcomeWon, StringComparison.OrdinalIgnoreCase)
                    ? "WEREWOLF SILVER-FELLED!"
                    : "WEREWOLF RESTRAINED!";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED — WEREWOLF OVERWHELMED PARTY";
            }

            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return "ALL-STOP — PAUSED";
            }

            if (view.downed)
            {
                return "YOU ARE DOWN — WAIT FOR REVIVE";
            }

            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase))
            {
                return "WEREWOLF — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER SILVER BLADE, BOWL (D72) & BOLTS";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR FERAL HOUNDS (" + alive + " LEFT)"
                    : "R1: CLEAR FERAL HOUNDS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & COLLECT SILVER";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R2: CLEAR PACK STALKERS (" + alive + " LEFT)"
                    : "R2: SURVIVE WEREWOLF PROWL";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR WEREWOLF FINALE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                WerewolfBossState w = view.werewolf;
                int hp = w != null ? w.hp : 0;
                int maxHp = w != null ? w.maxHp : 0;
                int stakes = w != null ? w.silverHitsLanded : 0;
                int req = w != null && w.silverHitsRequired > 0 ? w.silverHitsRequired : DefaultSilverHitsRequired;
                string stats = (maxHp > 0 ? "WOLF " + hp + "/" + maxHp + " HP" : "WOLF " + hp + " HP") +
                               " | STAKES " + stakes + "/" + req;

                int holders = CountActiveRestraintHolders(view);
                if (w != null && w.restraintAvailable)
                {
                    int totalMs = w.totalRestraintMs > 0 ? w.totalRestraintMs : DefaultTotalRestraintMs;
                    int calmSec = Mathf.CeilToInt(Mathf.Max(0, w.calmRemainingMs) * 0.001f);
                    if (holders >= 2)
                    {
                        float heldSec = Mathf.Min(totalMs, Math.Max(0, w.dualHoldOverlapMs)) * 0.001f;
                        int totalSec = Mathf.Max(1, Mathf.RoundToInt(totalMs * 0.001f));
                        return stats + string.Format(" | CALM {0}s | 2/2 HOLDING {1:0.0}s/{2}s", calmSec, heldSec, totalSec);
                    }
                    if (holders == 1)
                    {
                        return stats + string.Format(" | CALM {0}s | 1/2 WAITING FOR PARTNER", calmSec);
                    }
                    return stats + string.Format(" | CALM {0}s — HOLD MOUTH (0/2)", calmSec);
                }

                if (w != null && w.silverStunned)
                {
                    int stunSec = Mathf.CeilToInt(Mathf.Max(0, w.silverStunRemainingMs) * 0.001f);
                    return stats + string.Format(" | STUN {0}s — CALM BOWL OR SILVER STAKE", stunSec);
                }

                return stats + " — SILVER SLASH TO STUN";
            }

            return string.IsNullOrEmpty(phase) ? "" : "WEREWOLF: " + phase.ToUpperInvariant();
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

        private static string SelectNearestStrikeTarget(WerewolfRestraintView view, bool includeWerewolf = true)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            // Prefer an alive enemy sharing our current nodeId
            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeWerewolf && string.Equals(id, WerewolfTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        WerewolfEnemyState enemy = view.enemies[e];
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
                if (!includeWerewolf && string.Equals(id, WerewolfTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }
            return null;
        }

        private static bool HasStrikeTarget(WerewolfRestraintView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool IsItemKind(WerewolfItemState item, string canonicalId, string altTypeA, string altTypeB)
        {
            if (item == null) return false;
            return string.Equals(item.id, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeA, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeB, StringComparison.OrdinalIgnoreCase);
        }

        private static WerewolfItemState FindBestStagedItemAtNode(List<WerewolfItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            WerewolfItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                WerewolfItemState item = items[i];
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

        private static int PickupPriority(WerewolfItemState item)
        {
            if (IsItemKind(item, SilverBladeId, "SILVER_BLADE", "BLADE")) return 0;
            if (IsItemKind(item, SingingBowlId, "D72", "SINGING_BOWL")) return 1;
            if (IsItemKind(item, SilverBoltsId, "SILVER_BOLTS", "BOLTS")) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(WerewolfRestraintView view, WerewolfItemState item)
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

        private static WerewolfItemState FindCarriedReadySilverWeapon(WerewolfRestraintView view)
        {
            if (view == null || view.items == null) return null;
            WerewolfItemState boltsCandidate = null;
            for (int i = 0; i < view.items.Count; i++)
            {
                WerewolfItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || (!item.reusable && item.uses <= 0)) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;

                if (IsItemKind(item, SilverBladeId, "SILVER_BLADE", "BLADE"))
                {
                    return item; // Prefer reusable Silver Blade
                }
                if (boltsCandidate == null && IsItemKind(item, SilverBoltsId, "SILVER_BOLTS", "BOLTS"))
                {
                    boltsCandidate = item;
                }
            }
            return boltsCandidate;
        }

        private static WerewolfItemState FindCarriedReadyCalmBowl(WerewolfRestraintView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                WerewolfItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, SingingBowlId, "D72", "SINGING_BOWL")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<WerewolfEnemyState> enemies)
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

        private static WerewolfHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new WerewolfHoldState(
                holdId ?? "",
                holdKind ?? "",
                SafeString(holdObj["role"]) ?? "",
                pid,
                SafeString(holdObj["itemId"]) ?? "",
                SafeString(holdObj["nodeId"]) ?? "",
                SafeLong(holdObj["startedAt"], 0L),
                SafeLong(holdObj["completeAt"], 0L),
                SafeLong(holdObj["leaseExpiresAt"], 0L),
                Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
        }

        private static void ParseHolds(JArray arr, List<WerewolfHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                WerewolfHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParseItems(JArray arr, List<WerewolfItemState> dest)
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

                dest.Add(new WerewolfItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<WerewolfEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "feral-hound";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new WerewolfEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Location-first, minimal-touch hands-free AR presenter for Werewolf H6-03 (<c>H6-03.werewolf-restraint</c>):
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Phone overhead slash fires <c>SilverStrike</c> in R3 when <c>silverStunned</c>, <c>"werewolf"</c> in <c>strikeTargets</c>,
    ///     and carrying <c>silver-blade</c>/<c>silver-bolts</c>; otherwise strikes nearest target in authoritative <c>strikeTargets</c>
    ///   - Phone forward poke / Volume Up fires <c>CalmBowl</c> when eligible (R3 only, <c>silverStunned &amp;&amp; !calmed</c>,
    ///     carrying ready <c>singing-bowl</c> D72, <c>sanity &gt;= 10</c>, and <c>"werewolf"</c> in <c>strikeTargets</c>); poke falls back to combat strike
    ///   - Proximity steady dwell (0.6 s, 1.0 s backoff) auto-picks up staged items (<c>silver-blade</c>, <c>singing-bowl</c>, <c>silver-bolts</c>)
    ///   - R3-only proximity + steady camera gaze at <c>mouth</c> when <c>restraintAvailable</c> and a restraint slot is open
    ///     auto-starts <c>BeginRestraint</c>, sustains <c>HoldAck</c> every 0.4 s, completes <c>FinishRestraint</c> once
    ///     <c>dualHoldOverlapMs &gt;= 4000</c> (4.0 s simultaneous dual hold), and cancels cleanly on walk-away / look-away / gating
    /// - Minimal HUD (<c>sortingOrder = 456</c>, y: 0.33..0.42): Werewolf HP, Stun/Calm timers, Silver Stakes X/3,
    ///   Dual Hold A/B status (<c>1/2 WAITING FOR PARTNER</c> / <c>2/2 HOLDING Xs/4s</c>), and compact <c>"CALM BOWL (D72)"</c> fallback pill
    /// - World-space AR visuals: hollow octagonal URP Unlit Restraint ring at <c>mouth</c> and recycled 16-slot Hound/Stalker markers
    ///   with zero per-frame allocations.
    /// </summary>
    public sealed class WerewolfRestraintArPresenter : MonoBehaviour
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
        [SerializeField] private int sortingOrder = 456;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Restraint & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = WerewolfRestraintLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color restraintLockedAmberColor = new Color(0.92f, 0.56f, 0.14f, 0.54f);
        [SerializeField] private Color stunCalmCyanColor = new Color(0.24f, 0.76f, 0.94f, 0.72f);
        [SerializeField] private Color restraintReadyEmeraldColor = new Color(0.14f, 0.90f, 0.50f, 0.78f);
        [SerializeField] private Color subduedSilverGoldColor = new Color(0.94f, 0.96f, 1.00f, 0.84f);
        [SerializeField] private Color feralHoundColor = new Color(0.76f, 0.36f, 0.24f, 0.78f);
        [SerializeField] private Color packStalkerColor = new Color(0.50f, 0.44f, 0.74f, 0.80f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.26f, 0.34f, 0.88f);

        private static readonly Color BannerBgColor = new Color(0.06f, 0.07f, 0.11f, 0.84f);
        private static readonly Color BannerStunnedBgColor = new Color(0.10f, 0.28f, 0.46f, 0.92f);
        private static readonly Color BannerRestraintReadyBgColor = new Color(0.08f, 0.34f, 0.22f, 0.92f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color ProgressFillColor = new Color(0.16f, 0.86f, 0.52f, 0.92f);
        private static readonly Color PickupBtnColor = new Color(0.18f, 0.46f, 0.74f, 0.94f);
        private static readonly Color RestraintBtnColor = new Color(0.12f, 0.68f, 0.46f, 0.96f);
        private static readonly Color CalmBowlBtnColor = new Color(0.26f, 0.52f, 0.86f, 0.96f);
        private static readonly Color SilverStakeBtnColor = new Color(0.68f, 0.72f, 0.84f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.76f, 0.24f, 0.28f, 0.94f);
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
        private RingVisual _restraintRing;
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
        private WerewolfRestraintView _wolfView = new WerewolfRestraintView();
        private WerewolfActionRecommendation _currentRec = WerewolfActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _restraintGazeTracker;
        private GazeLockState _lastRestraintGaze;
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
        private int _lastProgressHolders = -1;
        private bool _lastProgressHolding;
        private bool _lastProgressFinishSent;
        private float _lastRestraintFill = -1f;
        private string _lastBannerText = "";

        // ---- HUD (y: 0.33..0.42) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _restraintProgressRoot;
        private RectTransform _restraintProgressFill;
        private Text _restraintProgressText;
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
        public WerewolfRestraintView CurrentView => _wolfView;
        public WerewolfActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsWerewolfActive();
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
                handsFreeController.OnPhoneSlash -= OnHandsFreeCombatGesture;
                handsFreeController.OnPhonePoke -= OnHandsFreePokeGesture;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
                handsFreeController.OnPoseMotionTelemetry -= OnMotionTelemetry;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreePokeGesture(float magnitude)
        {
            if (!handsFreeMode || !IsWerewolfActive() || IsActionsGated()) return;

            if (WerewolfRestraintLogic.CanUseCalmBowl(_wolfView, actionsGated: false, out string bowlId))
            {
                if (client != null && client.CalmBowl(bowlId))
                {
                    _uiDirty = true;
                }
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsWerewolfActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!WerewolfRestraintLogic.ResolveHandsFreeCombatAction(_wolfView, actionsGated: false, out WerewolfCombatCommand cmd))
            {
                return;
            }

            bool sent = false;
            if (cmd.kind == WerewolfCombatKind.SilverStrike)
            {
                sent = client != null && client.SilverStrike(cmd.itemId);
            }
            else if (cmd.kind == WerewolfCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                sent = client != null && client.Strike(cmd.targetId);
            }

            if (sent)
            {
                _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                _uiDirty = true;
            }
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsWerewolfActive() || IsActionsGated()) return;
            if (WerewolfRestraintLogic.CanUseCalmBowl(_wolfView, actionsGated: false, out string bowlId))
            {
                if (client != null && client.CalmBowl(bowlId))
                {
                    _uiDirty = true;
                }
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsWerewolfActive() || client == null) return;
            if (_wolfView == null || _wolfView.downed || !WerewolfRestraintLogic.IsMovingPhase(_wolfView.phase) || IsActionsGated()) return;

            string restraintNode = (_wolfView.werewolf != null && !string.IsNullOrEmpty(_wolfView.werewolf.restraintNodeId))
                ? _wolfView.werewolf.restraintNodeId
                : WerewolfRestraintLogic.DefaultRestraintNodeId;

            string gazeNode = _lastRestraintGaze.inRange && _lastRestraintGaze.inCone ? restraintNode : _wolfView.myNodeId;
            int steadyMs = Mathf.RoundToInt(Mathf.Max(0f, motion.StillnessSeconds) * 1000f);
            int gazeDwellMs = Mathf.RoundToInt(Mathf.Max(0f, _lastRestraintGaze.dwellSeconds) * 1000f);

            client.ReportMotion(
                motion.SpeedMps,
                motion.LateralImpulseMeters,
                motion.VerticalDipMeters,
                motion.IsStill,
                steadyMs,
                gazeNode,
                _lastRestraintGaze.locked,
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
                _restraintGazeTracker.Reset();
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
            _restraintGazeTracker.Reset();
            _pickupDwellSeconds = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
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
                _restraintGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + WerewolfRestraintLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    WerewolfRestraintLogic.CanAdoptServerHold(_wolfView, currentlyHolding: false, _lastCancelledChannelId, out WerewolfHoldState adopted))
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

            if (WerewolfRestraintLogic.IsBeginHoldErrorCode(code))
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
                    _nextBeginRetryAt = now + WerewolfRestraintLogic.BeginRetryBackoffSeconds;
                    _uiDirty = true;
                    return;
                }
            }

            if (!_holding) return;

            if (_finishSent &&
                (string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal) ||
                 string.Equals(code, "NEED_TWO_PLAYERS", StringComparison.Ordinal)))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "WEREWOLF_NOT_STUNNED", StringComparison.Ordinal) ||
                 string.Equals(code, "WEREWOLF_NOT_CALMED", StringComparison.Ordinal) ||
                 string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsWerewolfHaunt)
            {
                _wolfView = new WerewolfRestraintView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _restraintGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _wolfView = WerewolfRestraintLogic.Parse(view.raw);
            if (!_wolfView.IsWerewolf)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _restraintGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _wolfView.phase;
            bool isWin = WerewolfRestraintLogic.IsCompleted(_wolfView);
            _lastActivePlay = WerewolfRestraintLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_wolfView.strikeTargets != null)
            {
                for (int i = 0; i < _wolfView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_wolfView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_wolfView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<WerewolfEnemyState> enemies = _wolfView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                WerewolfEnemyState e = enemies[i];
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
                WerewolfEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "WerewolfEnemy_" + e.id;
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
            if (_wolfView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_wolfView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_wolfView.activeHold != null &&
                        string.Equals(_wolfView.activeHold.kind, WerewolfRestraintLogic.HoldKindRestraint, StringComparison.OrdinalIgnoreCase) &&
                        !string.IsNullOrEmpty(_wolfView.activeHold.id))
                    {
                        string cancelledId = _wolfView.activeHold.id;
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
                    WerewolfRestraintLogic.CanAdoptServerHold(_wolfView, currentlyHolding: false, _lastCancelledChannelId, out WerewolfHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_wolfView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_wolfView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_wolfView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_wolfView.activeHold.id))
                {
                    _holdChannelId = _wolfView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_wolfView.activeHold.kind))
                {
                    _holdKind = _wolfView.activeHold.kind;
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
            if (!IsWerewolfActive())
            {
                if (_holding) ClearHoldState();
                _restraintGazeTracker.Reset();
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
                TickHandsFreeAutoRestraint(now, dt, gated);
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

            WerewolfItemState item = WerewolfRestraintLogic.FindAutoPickupItem(_wolfView, actionsGated: false);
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

        private void TickHandsFreeAutoRestraint(float now, float dt, bool gated)
        {
            RefreshNodesIfNeeded();

            string restraintNode = (_wolfView.werewolf != null && !string.IsNullOrEmpty(_wolfView.werewolf.restraintNodeId))
                ? _wolfView.werewolf.restraintNodeId
                : WerewolfRestraintLogic.DefaultRestraintNodeId;

            bool isR3 = string.Equals(_wolfView.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool eligibleNode = !string.IsNullOrEmpty(_wolfView.myNodeId) &&
                                string.Equals(_wolfView.myNodeId, restraintNode, StringComparison.Ordinal);
            bool restraintReady = isR3 && _wolfView.werewolf != null && _wolfView.werewolf.restraintAvailable &&
                                  _wolfView.werewolf.silverStunned && _wolfView.werewolf.calmed &&
                                  (_holding || WerewolfRestraintLogic.HasOpenRestraintSlotForMe(_wolfView));

            GazeLockState gaze;
            if (gated || _wolfView.downed || !eligibleNode || !restraintReady)
            {
                bool wasEngaged = _restraintGazeTracker.engaged;
                _restraintGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(restraintNode, out Vector3 restraintRoomPos))
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                Vector3 camForward = motion.RoomRotation * Vector3.forward;
                gaze = handsFreeController.Detector.EvaluateGazeDwell(
                    ref _restraintGazeTracker,
                    motion.RoomPosition,
                    camForward,
                    restraintRoomPos,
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
                    _restraintGazeTracker.engaged = true;
                    _restraintGazeTracker.dwellSeconds += dt;
                    gaze = new GazeLockState
                    {
                        inRange = true,
                        inCone = true,
                        dwellSeconds = _restraintGazeTracker.dwellSeconds,
                        locked = _restraintGazeTracker.dwellSeconds >= Mathf.Max(0.1f, gazeLockRequiredSeconds),
                        cancelled = false
                    };
                }
                else
                {
                    bool wasEngaged = _restraintGazeTracker.engaged;
                    _restraintGazeTracker.Reset();
                    gaze = new GazeLockState { cancelled = wasEngaged };
                }
            }

            _lastRestraintGaze = gaze;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            WerewolfAutoRestraintDecision step = WerewolfRestraintLogic.EvaluateAutoRestraintStep(
                _wolfView,
                gated,
                isStopped,
                gaze,
                _holding,
                _holdChannelId,
                _nextAckAt,
                now,
                _finishSent,
                _finishRetryAfter,
                _nextBeginRetryAt);

            switch (step.action)
            {
                case WerewolfAutoRestraintAction.BeginRestraint:
                    if (client != null && client.BeginRestraint())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case WerewolfAutoRestraintAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case WerewolfAutoRestraintAction.FinishRestraint:
                    _finishSent = true;
                    if (client != null)
                    {
                        client.FinishRestraint(step.channelId);
                    }
                    break;

                case WerewolfAutoRestraintAction.CancelRestraint:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeRestraintBar(step.progress01, gaze);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _wolfView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_wolfView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            if (!_finishSent && now >= _finishRetryAfter && WerewolfRestraintLogic.IsDualHoldReadyToFinish(_wolfView))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishRestraint(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            int totalMs = (_wolfView.werewolf != null && _wolfView.werewolf.totalRestraintMs > 0)
                ? _wolfView.werewolf.totalRestraintMs
                : WerewolfRestraintLogic.DefaultTotalRestraintMs;
            int holders = WerewolfRestraintLogic.CountActiveRestraintHolders(_wolfView);
            int overlapMs = _wolfView.werewolf != null ? Math.Max(0, _wolfView.werewolf.dualHoldOverlapMs) : 0;
            float progress = holders >= 2 ? Mathf.Clamp01((float)overlapMs / totalMs) : 0f;
            SetHoldBar(progress);

            int tenths = holders >= 2 ? Mathf.RoundToInt(Mathf.Min(totalMs, overlapMs) * 0.01f) : -1;
            if (_actionButtonLabel != null &&
                (tenths != _lastProgressTenths || holders != _lastProgressHolders || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolders = holders;
                _lastProgressFinishSent = _finishSent;
                if (_finishSent)
                {
                    _actionButtonLabel.text = "DUAL RESTRAINT (FINISHING...)";
                }
                else if (holders >= 2)
                {
                    int totalSec = Mathf.Max(1, Mathf.RoundToInt(totalMs * 0.001f));
                    _actionButtonLabel.text = string.Format("2/2 HOLDING {0:0.0}s/{1}s", tenths * 0.1f, totalSec);
                }
                else
                {
                    _actionButtonLabel.text = "1/2 WAITING FOR PARTNER";
                }
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsWerewolfActive())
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
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f);

            UpdateRestraintRing(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsWerewolfActive()
        {
            return client != null && client.View != null && client.View.IsWerewolfHaunt &&
                   _wolfView != null && _wolfView.IsWerewolf;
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
            if (handsFreeMode || !IsWerewolfActive() || IsActionsGated() || _holding) return;

            WerewolfActionRecommendation rec = WerewolfRestraintLogic.ResolvePrimaryAction(_wolfView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == WerewolfActionKind.BeginRestraint)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginRestraint()) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == WerewolfActionKind.ContinueRestraintHold)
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
            if (!IsWerewolfActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                if (WerewolfRestraintLogic.ShouldShowCalmBowlFallbackButton(
                        _wolfView, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge, out string bowlId))
                {
                    if (client.CalmBowl(bowlId))
                    {
                        _uiDirty = true;
                    }
                }
                return;
            }

            WerewolfActionRecommendation rec = WerewolfRestraintLogic.ResolvePrimaryAction(_wolfView, actionsGated: false);
            if (rec.requiresHold || rec.kind == WerewolfActionKind.None) return;

            switch (rec.kind)
            {
                case WerewolfActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case WerewolfActionKind.CalmBowl:
                    client.CalmBowl(rec.itemId);
                    break;
                case WerewolfActionKind.SilverStrike:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.SilverStrike(rec.itemId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
                case WerewolfActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now, string holdKind = WerewolfRestraintLogic.HoldKindRestraint)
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
            _lastProgressHolders = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastRestraintFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(WerewolfHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _nextAckAt = now; // Immediately send HoldAck heartbeat on next tick
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _wolfView != null && _wolfView.activeHold != null)
            {
                channel = _wolfView.activeHold.id;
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
            _lastProgressHolders = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastRestraintFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("WerewolfRestraintHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, GameTypeArOverlay at y 0.87..0.93, and REC HUD at y > 0.90).
            var rootGo = new GameObject("WerewolfHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: Werewolf HP, Stun/Calm timers, Silver Stakes X/3, Dual Hold A/B status (non-raycast)
            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.54f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 27, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 15;
            _bannerText.resizeTextMaxSize = 27;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            // Hands-free non-interactive Dual Restraint progress bar
            var progGo = new GameObject("HandsFreeRestraintProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.48f);
            _restraintProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _restraintProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_restraintProgressFill, 0f, 0f, 0f, 1f);

            _restraintProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _restraintProgressText.resizeTextForBestFit = true;
            _restraintProgressText.resizeTextMinSize = 15;
            _restraintProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_restraintProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Compact fallback touch button / Calm Bowl (D72) pill (when touch mode OR !HasNativeVolumeBridge)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "WerewolfFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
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

        private void UpdateHandsFreeRestraintBar(float restraintProgress01, GazeLockState gaze)
        {
            if (_restraintProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_restraintProgressRoot.activeSelf != showBar)
            {
                _restraintProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolders = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastRestraintFill = -1f;
                return;
            }

            int holders = WerewolfRestraintLogic.CountActiveRestraintHolders(_wolfView);
            float fill = _holding
                ? Mathf.Clamp01(restraintProgress01)
                : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_restraintProgressFill != null && Mathf.Abs(fill - _lastRestraintFill) > 0.005f)
            {
                _lastRestraintFill = fill;
                _restraintProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int totalMs = (_wolfView.werewolf != null && _wolfView.werewolf.totalRestraintMs > 0)
                ? _wolfView.werewolf.totalRestraintMs
                : WerewolfRestraintLogic.DefaultTotalRestraintMs;
            int overlapMs = _wolfView.werewolf != null ? Math.Max(0, _wolfView.werewolf.dualHoldOverlapMs) : 0;
            int tenths = _holding
                ? (_finishSent ? -1 : (holders >= 2 ? Mathf.RoundToInt(Mathf.Min(totalMs, overlapMs) * 0.01f) : -3))
                : -2;

            if (_restraintProgressText != null &&
                (tenths != _lastProgressTenths || holders != _lastProgressHolders || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolders = holders;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                if (_holding)
                {
                    if (_finishSent)
                    {
                        _restraintProgressText.text = "DUAL RESTRAINT: FINISHING...";
                    }
                    else if (holders >= 2)
                    {
                        int totalSec = Mathf.Max(1, Mathf.RoundToInt(totalMs * 0.001f));
                        _restraintProgressText.text = string.Format("2/2 HOLDING {0:0.0}s/{1}s — KEEP STEADY GAZE", tenths * 0.1f, totalSec);
                    }
                    else
                    {
                        _restraintProgressText.text = "1/2 WAITING FOR PARTNER AT MOUTH";
                    }
                }
                else
                {
                    _restraintProgressText.text = "LOCKING GAZE AT MOUTH — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsWerewolfActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                bool restraintReady = _wolfView.werewolf != null && _wolfView.werewolf.restraintAvailable;
                bool stunned = _wolfView.werewolf != null && _wolfView.werewolf.silverStunned;
                if (restraintReady) _bannerBg.color = BannerRestraintReadyBgColor;
                else if (stunned) _bannerBg.color = BannerStunnedBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = WerewolfRestraintLogic.FormatStatusBanner(_wolfView);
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

            _currentRec = WerewolfRestraintLogic.ResolvePrimaryAction(_wolfView, gated);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showCalmFallback = handsFreeMode && !_holding &&
                WerewolfRestraintLogic.ShouldShowCalmBowlFallbackButton(
                    _wolfView, gated, handsFreeMode: true, hasNativeVolumeBridge, out _);

            if (_actionButton != null)
            {
                bool showButton = showCalmFallback || (!handsFreeMode && (_holding || _currentRec.kind != WerewolfActionKind.None));
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    if (showCalmFallback)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = CalmBowlBtnColor;
                        if (_actionButtonLabel != null) _actionButtonLabel.text = WerewolfRestraintLogic.CalmBowlFallbackLabel;
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding &&
                                                 (_currentRec.kind == WerewolfActionKind.StrikeEnemy || _currentRec.kind == WerewolfActionKind.SilverStrike) &&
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

            if ((!handsFreeMode || showCalmFallback) && _restraintProgressRoot != null && _restraintProgressRoot.activeSelf)
            {
                _restraintProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(WerewolfActionKind kind)
        {
            switch (kind)
            {
                case WerewolfActionKind.ContinueRestraintHold: return HoldActiveBtnColor;
                case WerewolfActionKind.PickupItem: return PickupBtnColor;
                case WerewolfActionKind.BeginRestraint: return RestraintBtnColor;
                case WerewolfActionKind.CalmBowl: return CalmBowlBtnColor;
                case WerewolfActionKind.SilverStrike: return SilverStakeBtnColor;
                case WerewolfActionKind.StrikeEnemy: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsWerewolfActive()) return false;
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

        private void UpdateRestraintRing(bool frozen, float pulse)
        {
            WerewolfBossState wolf = _wolfView.werewolf;
            string restraintNode = (wolf != null && !string.IsNullOrEmpty(wolf.restraintNodeId))
                ? wolf.restraintNodeId
                : WerewolfRestraintLogic.DefaultRestraintNodeId;

            if (!_lastActivePlay || string.IsNullOrEmpty(restraintNode) ||
                !_nodeRoom.TryGetValue(restraintNode, out Vector3 ringRoomPos) ||
                !_location.TryRoomToWorldPosition(ringRoomPos, out Vector3 ringWorldPos))
            {
                SetRingShown(_restraintRing, false);
                return;
            }

            if (_restraintRing == null)
            {
                _restraintRing = CreateOctagonalRing("mouth_restraint", 0.50f, restraintLockedAmberColor);
            }

            ringWorldPos.y += groundYOffset;
            _restraintRing.root.position = ringWorldPos;

            bool isWin = WerewolfRestraintLogic.IsCompleted(_wolfView);
            bool restraintAvailable = wolf != null && wolf.restraintAvailable;
            bool stunned = wolf != null && wolf.silverStunned;

            Color col;
            float alpha;
            if (isWin)
            {
                col = subduedSilverGoldColor;
                alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
            }
            else if (restraintAvailable)
            {
                col = restraintReadyEmeraldColor;
                alpha = Mathf.Clamp(0.44f + 0.36f * (frozen ? 0.5f : pulse), 0.30f, 0.86f);
            }
            else if (stunned)
            {
                col = stunCalmCyanColor;
                alpha = Mathf.Clamp(0.40f + 0.32f * (frozen ? 0.5f : pulse), 0.30f, 0.80f);
            }
            else
            {
                col = restraintLockedAmberColor;
                alpha = Mathf.Clamp(col.a, 0.30f, 0.65f);
            }

            ApplyColor(_restraintRing.mat, col, alpha);
            SetRingShown(_restraintRing, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = WerewolfRestraintLogic.IsCompleted(_wolfView);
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
                bool isStalker = string.Equals(slot.kind, "pack-stalker", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isStalker ? 0.54f : 0.42f;
                float hover = (isStalker ? 0.04f : 0.05f) * Mathf.Sin(_animT * (isStalker ? 1.9f : 2.3f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isStalker ? packStalkerColor : feralHoundColor);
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
                _arRoot = new GameObject("HauntWerewolfArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("WerewolfRing_" + tag);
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
            var rootGo = new GameObject("WerewolfEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.42f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = feralHoundColor;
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
            SetRingShown(_restraintRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
