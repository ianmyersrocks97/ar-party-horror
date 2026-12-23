using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Golem H8-01 <c>items</c> (<c>iron-chisel</c>, <c>mezuzah-ward</c>, <c>clay-mallet</c>).</summary>
    [Serializable]
    public sealed class GolemItemState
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

        public GolemItemState() { }

        public GolemItemState(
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

    /// <summary>Parsed snapshot enemy entry (Clay Sentinel or Stone Warden) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class GolemEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public GolemEnemyState() { }

        public GolemEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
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
    public sealed class GolemHoldState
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

        public GolemHoldState() { }

        public GolemHoldState(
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

    /// <summary>Parsed Golem state from <c>haunt.golem</c>.</summary>
    [Serializable]
    public sealed class GolemBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public int suppressionWindowDamage;
        public int suppressionThreshold;
        public int recoveries;
        public int maxRecoveries = GolemWipeLogic.DefaultMaxRecoveries;
        public bool wipeAvailable;
        public string wipeNodeId = GolemWipeLogic.DefaultWipeNodeId;
        public string lightState = "";
        public int lightRemainingMs;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Golem H8-01 Wipe state.</summary>
    [Serializable]
    public sealed class GolemWipeView
    {
        public string scenarioId = "minotaur";
        public bool IsGolem => string.Equals(scenarioId, GolemWipeLogic.GolemScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public GolemBossState golem = new GolemBossState();
        public GolemHoldState activeHold;
        public bool wipeInProgressByOther;
        public List<GolemHoldState> holds = new List<GolemHoldState>();
        public List<GolemItemState> items = new List<GolemItemState>();
        public List<string> inventory = new List<string>();
        public List<GolemEnemyState> enemies = new List<GolemEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for the Golem Wipe HUD fallback button.</summary>
    public enum GolemActionKind
    {
        None,
        ContinueWipeHold,
        PickupItem,
        BeginWipe,
        UseMezuzah,
        StrikeEnemy,
        HitGolem
    }

    /// <summary>Resolved context action recommendation for Golem H8-01.</summary>
    [Serializable]
    public sealed class GolemActionRecommendation
    {
        public GolemActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int damage;
        public int remainingMs;
        public bool requiresHold;

        public static GolemActionRecommendation None()
        {
            return new GolemActionRecommendation { kind = GolemActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free slash/poke combat command for Golem H8-01.</summary>
    public enum GolemCombatKind
    {
        None,
        StrikeEnemy,
        HitGolem
    }

    [Serializable]
    public struct GolemCombatCommand
    {
        public GolemCombatKind kind;
        public string targetId;
        public int damage;
    }

    /// <summary>Deterministic step action for proximity + gaze auto-wipe state machine.</summary>
    public enum GolemAutoWipeAction
    {
        None,
        BeginWipe,
        SendHoldAck,
        FinishWipe,
        CancelWipe
    }

    [Serializable]
    public struct GolemAutoWipeDecision
    {
        public GolemAutoWipeAction action;
        public string itemId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, hands-free targeting, gaze auto-wipe evaluation, and status banner formatting
    /// for Golem H8-01 Wipe (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class GolemWipeLogic
    {
        public const string GolemScenarioId = "H8-01.golem-wipe";
        public const string WipeOutcomeWon = "GOLEM_WIPED";
        public const string DefaultWipeNodeId = "mouth";
        public const int DefaultMaxRecoveries = 3;
        public const int MezuzahSanityCost = 10;
        public const int WipeDurationMs = 3000;
        public const float WipeDurationSeconds = 3.0f;
        public const float WipeHoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const int BaseGolemHitDamage = 20;
        public const int MalletGolemHitDamage = 35;

        public const string GolemTargetId = "golem";
        public const string MezuzahFallbackLabel = "USE MEZUZAH (D61)";
        public const string IronChiselId = "iron-chisel";
        public const string MezuzahWardId = "mezuzah-ward";
        public const string ClayMalletId = "clay-mallet";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="GolemWipeView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static GolemWipeView Parse(JObject snap)
        {
            var view = new GolemWipeView();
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
                    GolemHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var golemObj = hauntObj["golem"] as JObject;
                if (golemObj != null)
                {
                    view.golem.hp = Math.Max(0, SafeInt(golemObj["hp"], 0));
                    view.golem.maxHp = Math.Max(0, SafeInt(golemObj["maxHp"], 0));
                    view.golem.suppressed = SafeBool(golemObj["suppressed"], false);
                    view.golem.suppressedRemainingMs = Math.Max(0, SafeInt(golemObj["suppressedRemainingMs"], 0));
                    view.golem.suppressionWindowDamage = Math.Max(0, SafeInt(golemObj["suppressionWindowDamage"], 0));
                    view.golem.suppressionThreshold = Math.Max(0, SafeInt(golemObj["suppressionThreshold"], 0));
                    view.golem.recoveries = Math.Max(0, SafeInt(golemObj["recoveries"], 0));
                    int maxRec = SafeInt(golemObj["maxRecoveries"], DefaultMaxRecoveries);
                    view.golem.maxRecoveries = maxRec > 0 ? maxRec : DefaultMaxRecoveries;
                    view.golem.wipeAvailable = SafeBool(golemObj["wipeAvailable"], false);

                    string wNode = SafeString(golemObj["wipeNodeId"]);
                    view.golem.wipeNodeId = string.IsNullOrEmpty(wNode) ? DefaultWipeNodeId : wNode;

                    view.golem.lightState = NormalizeLightState(SafeString(golemObj["lightState"]));
                    view.golem.lightRemainingMs = Math.Max(0, SafeInt(golemObj["lightRemainingMs"], 0));
                    view.golem.outcome = SafeString(golemObj["outcome"]) ?? "";
                }

                // Fallback for lightState from haunt.gameTypeState if omitted on haunt.golem
                if (string.IsNullOrEmpty(view.golem.lightState))
                {
                    var gtState = hauntObj["gameTypeState"] as JObject ?? hauntObj["gameType"] as JObject;
                    if (gtState != null)
                    {
                        view.golem.lightState = NormalizeLightState(SafeString(gtState["lightState"]) ?? SafeString(gtState["light"]));
                        if (view.golem.lightRemainingMs <= 0)
                        {
                            view.golem.lightRemainingMs = Math.Max(0, SafeInt(gtState["lightRemainingMs"], 0));
                        }
                    }
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    GolemHoldState h = view.holds[i];
                    if (h == null || !string.Equals(h.kind, "wipe", StringComparison.OrdinalIgnoreCase)) continue;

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
                        view.wipeInProgressByOther = true;
                        break;
                    }
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>Returns true when Golem H8-01 has been won.</summary>
        public static bool IsWiped(GolemWipeView view)
        {
            if (view == null) return false;
            string outcome = view.golem != null ? (view.golem.outcome ?? "") : "";
            return string.Equals(outcome, WipeOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Checks whether Mezuzah Ward quick-use is valid right now:
        /// R2 or R3 phase, carrying ready usable <c>mezuzah-ward</c>, Golem NOT already suppressed, and sanity &gt;= 10.
        /// </summary>
        public static bool CanUseMezuzah(GolemWipeView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsGolem || view.downed || actionsGated) return false;
            bool validPhase = string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                              string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            if (!validPhase) return false;
            if (view.golem != null && view.golem.suppressed) return false;
            if (view.sanity < MezuzahSanityCost) return false;
            // Server requires player within 1 hop of the Golem (exact same range gate that adds "golem" to strikeTargets).
            if (!ContainsIgnoreCase(view.strikeTargets, "golem")) return false;

            GolemItemState mezuzah = FindCarriedReadyMezuzah(view);
            if (mezuzah == null) return false;
            itemId = mezuzah.id;
            return true;
        }

        /// <summary>
        /// Returns true when the compact single-tap Mezuzah fallback button should be shown
        /// (when <see cref="CanUseMezuzah"/> is true and either touch mode is active or no native Android volume bridge exists).
        /// </summary>
        public static bool ShouldShowMezuzahFallbackButton(
            GolemWipeView view,
            bool actionsGated,
            bool handsFreeMode,
            bool hasNativeVolumeBridge,
            out string itemId)
        {
            itemId = null;
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            return CanUseMezuzah(view, actionsGated, out itemId);
        }

        /// <summary>
        /// Checks whether an active server-owned wipe hold in <paramref name="view"/> should be adopted locally
        /// when no local hold is currently tracked, preventing duplicate <c>beginWipe</c> commands.
        /// </summary>
        public static bool CanAdoptServerHold(
            GolemWipeView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out GolemHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsGolem || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!string.Equals(view.activeHold.kind, "wipe", StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a begin-wipe hold attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_WIPED", StringComparison.Ordinal) ||
                   string.Equals(code, "GOLEM_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                   string.Equals(code, "WIPE_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_NOT_CARRIED", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_SPENT", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                   string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                   string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                   string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STOPPED", StringComparison.Ordinal);
        }

        /// <summary>
        /// Checks whether the local player at <c>mouth</c> (<c>wipeNodeId</c>) is eligible to start/sustain a Wipe hold.
        /// </summary>
        public static bool CanAutoWipeAtMouth(GolemWipeView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsGolem || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (view.golem == null || !view.golem.wipeAvailable) return false;
            if (view.wipeInProgressByOther) return false;

            string wipeNode = string.IsNullOrEmpty(view.golem.wipeNodeId) ? DefaultWipeNodeId : view.golem.wipeNodeId;
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, wipeNode, StringComparison.Ordinal))
            {
                return false;
            }

            GolemItemState carriedChisel = FindCarriedUsableChisel(view);
            if (carriedChisel != null)
            {
                itemId = carriedChisel.id;
                return true;
            }

            // If iron-chisel is explicitly present in items, require carrying a usable one; otherwise allow bare-itemId null.
            if (HasAnyChiselItem(view.items))
            {
                return false;
            }

            return true;
        }

        /// <summary>
        /// Resolves hands-free IMU Slash/Poke combat targeting from authoritative <c>view.strikeTargets</c>:
        /// prioritizes nearest strikable Clay Sentinel / Stone Warden, then <c>"golem"</c> when listed in
        /// <c>strikeTargets</c> (server <c>strike</c> accepts <c>"golem"</c> when in range, avoiding out-of-range <c>hitGolem</c>).
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(GolemWipeView view, bool actionsGated, out GolemCombatCommand command)
        {
            command = default(GolemCombatCommand);
            if (view == null || !view.IsGolem || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsWiped(view)) return false;

            // 1. Prefer nearest strikable Clay Sentinel / Stone Warden (non-"golem" target, current node first)
            string enemyTargetId = SelectNearestStrikeTarget(view, includeGolem: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new GolemCombatCommand
                {
                    kind = GolemCombatKind.StrikeEnemy,
                    targetId = enemyTargetId,
                    damage = 0
                };
                return true;
            }

            // 2. Otherwise strike "golem" only when server strikeTargets explicitly includes "golem" and Golem is unsuppressed
            if (view.golem != null &&
                !view.golem.suppressed &&
                !view.golem.wipeAvailable &&
                HasStrikeTarget(view, GolemTargetId))
            {
                command = new GolemCombatCommand
                {
                    kind = GolemCombatKind.StrikeEnemy,
                    targetId = GolemTargetId,
                    damage = 0
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for proximity + steady gaze auto-wipe.
        /// Starts <c>BeginWipe</c> once gaze locks, emits <c>HoldAck</c> every 0.4s, finishes at 3.0s,
        /// and cancels cleanly on walk-away, look-away, node exit, or tracking loss.
        /// </summary>
        public static GolemAutoWipeDecision EvaluateAutoWipeStep(
            GolemWipeView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            bool currentlyWiping,
            string activeChannelId,
            float wipeElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float wipeDurationSec = WipeDurationSeconds,
            float beginRetryAfter = 0f)
        {
            var decision = new GolemAutoWipeDecision
            {
                action = GolemAutoWipeAction.None,
                channelId = activeChannelId
            };

            if (view == null || !view.IsGolem)
            {
                return decision;
            }

            string wipeNode = (view.golem != null && !string.IsNullOrEmpty(view.golem.wipeNodeId))
                ? view.golem.wipeNodeId
                : DefaultWipeNodeId;

            if (!currentlyWiping)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    string.Equals(view.activeHold.kind, "wipe", StringComparison.OrdinalIgnoreCase))
                {
                    return decision;
                }
                if (gaze.locked && CanAutoWipeAtMouth(view, actionsGated, out string itemId))
                {
                    decision.action = GolemAutoWipeAction.BeginWipe;
                    decision.itemId = itemId;
                    decision.progress01 = 0f;
                }
                return decision;
            }

            // Currently wiping: check cancellation conditions (walk-away, look-away, tracking loss, downed, node exit, or wipe no longer available)
            bool atWipeNode = !string.IsNullOrEmpty(view.myNodeId) &&
                              string.Equals(view.myNodeId, wipeNode, StringComparison.Ordinal);
            bool wipeStillOpen = view.golem != null && view.golem.wipeAvailable;
            bool shouldCancel = actionsGated || view.downed || gaze.cancelled || !atWipeNode || (!wipeStillOpen && !IsWiped(view));

            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = GolemAutoWipeAction.CancelWipe;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            float duration = Mathf.Max(0.25f, wipeDurationSec);
            float progress = view.activeHold != null
                ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(Mathf.Max(0f, wipeElapsedSec) / duration);
            decision.progress01 = progress;

            bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
            bool elapsedDone = wipeElapsedSec >= duration;

            if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                decision.action = GolemAutoWipeAction.FinishWipe;
                decision.channelId = activeChannelId;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = GolemAutoWipeAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        /// <summary>Finds the highest-priority STAGED item at the local player's current node for proximity auto-pickup.</summary>
        public static GolemItemState FindAutoPickupItem(GolemWipeView view, bool actionsGated)
        {
            if (view == null || !view.IsGolem || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        /// <summary>Resolves the highest-priority context action for fallback touch mode (when <c>handsFreeMode == false</c>).</summary>
        public static GolemActionRecommendation ResolvePrimaryAction(GolemWipeView view, bool actionsGated)
        {
            if (view == null || !view.IsGolem || view.downed || actionsGated)
            {
                return GolemActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return GolemActionRecommendation.None();
            }

            string wipeNode = (view.golem != null && !string.IsNullOrEmpty(view.golem.wipeNodeId))
                ? view.golem.wipeNodeId
                : DefaultWipeNodeId;

            // 1. Continue active 3s wipe hold
            if (view.activeHold != null)
            {
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                return new GolemActionRecommendation
                {
                    kind = GolemActionKind.ContinueWipeHold,
                    label = string.Format("HOLD WIPE ALEPH ({0:0.0}s)", remSec),
                    itemId = view.activeHold.itemId,
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? wipeNode : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = string.IsNullOrEmpty(view.activeHold.kind) ? "wipe" : view.activeHold.kind,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up STAGED item at current node
            GolemItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new GolemActionRecommendation
                {
                    kind = GolemActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 3. Begin 3s Wipe at mouth when wipeAvailable
            if (CanAutoWipeAtMouth(view, actionsGated: false, out string chiselId))
            {
                return new GolemActionRecommendation
                {
                    kind = GolemActionKind.BeginWipe,
                    label = "HOLD 3s: WIPE ALEPH",
                    itemId = chiselId,
                    nodeId = wipeNode,
                    holdKind = "wipe",
                    remainingMs = WipeDurationMs,
                    requiresHold = true
                };
            }

            // 4. Use Mezuzah Ward (suppress Golem when not suppressed and sanity >= 10)
            if (CanUseMezuzah(view, actionsGated: false, out string mezuzahId))
            {
                return new GolemActionRecommendation
                {
                    kind = GolemActionKind.UseMezuzah,
                    label = MezuzahFallbackLabel,
                    itemId = mezuzahId,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 5. Strike nearest Sentinel/Warden or Golem (from authoritative strikeTargets)
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out GolemCombatCommand cmd))
            {
                if (cmd.kind == GolemCombatKind.StrikeEnemy)
                {
                    bool isGolemTarget = string.Equals(cmd.targetId, GolemTargetId, StringComparison.OrdinalIgnoreCase);
                    return new GolemActionRecommendation
                    {
                        kind = GolemActionKind.StrikeEnemy,
                        label = isGolemTarget ? "STRIKE GOLEM" : "STRIKE GUARDIAN",
                        targetId = cmd.targetId,
                        requiresHold = false
                    };
                }

                if (cmd.kind == GolemCombatKind.HitGolem)
                {
                    return new GolemActionRecommendation
                    {
                        kind = GolemActionKind.HitGolem,
                        label = cmd.damage >= MalletGolemHitDamage ? "MALLET HIT GOLEM" : "STRIKE GOLEM",
                        damage = cmd.damage,
                        nodeId = view.myNodeId,
                        requiresHold = false
                    };
                }
            }

            return GolemActionRecommendation.None();
        }

        /// <summary>Formats a concise HUD status banner with Golem HP, Recoveries X/3, and Red/Yellow/Green Light alert.</summary>
        public static string FormatStatusBanner(GolemWipeView view)
        {
            if (view == null || !view.IsGolem) return "";

            string phase = view.phase ?? "";
            if (IsWiped(view))
            {
                return "ALEPH WIPED — GOLEM UNMADE";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED — GOLEM OVERWHELMED PARTY";
            }

            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return "ALL-STOP — PAUSED";
            }

            if (view.downed)
            {
                return "YOU ARE DOWN — WAIT FOR REVIVE";
            }

            string lightPrefix = FormatLightAlertPrefix(view.golem != null ? view.golem.lightState : "");

            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase))
            {
                return "GOLEM WIPE — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return lightPrefix + "PREP: GATHER CHISEL, MEZUZAH & MALLET";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return lightPrefix + (alive > 0
                    ? "R1: CLEAR CLAY SENTINELS (" + alive + " LEFT)"
                    : "R1: CLEAR CLAY SENTINELS");
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return lightPrefix + "BREATHER 1: REGROUP & COLLECT WARDS";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return lightPrefix + (alive > 0
                    ? "R2: CLEAR STONE WARDENS (" + alive + " LEFT)"
                    : "R2: SURVIVE GOLEM MARCH");
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return lightPrefix + "BREATHER 2: PREPARE FOR GOLEM WIPE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                GolemBossState g = view.golem;
                int hp = g != null ? g.hp : 0;
                int maxHp = g != null ? g.maxHp : 0;
                int rec = g != null ? g.recoveries : 0;
                int maxRec = g != null && g.maxRecoveries > 0 ? g.maxRecoveries : DefaultMaxRecoveries;
                string stats = (maxHp > 0 ? "GOLEM " + hp + "/" + maxHp + " HP" : "GOLEM " + hp + " HP") +
                               " | REC " + rec + "/" + maxRec;

                if (g != null && g.wipeAvailable)
                {
                    string suffix = view.wipeInProgressByOther ? " (TEAMMATE WIPING)" : "";
                    return lightPrefix + stats + " — AIM AT MOUTH TO WIPE" + suffix;
                }

                if (g != null && g.suppressed)
                {
                    return lightPrefix + stats + " | SUPPRESSED — MOVE TO MOUTH";
                }

                return lightPrefix + stats + " — SLASH/POKE OR VOL+ MEZUZAH";
            }

            return string.IsNullOrEmpty(phase) ? "" : lightPrefix + "GOLEM: " + phase.ToUpperInvariant();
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

        private static string FormatLightAlertPrefix(string lightState)
        {
            if (string.Equals(lightState, "RED", StringComparison.Ordinal)) return "[RED LIGHT — FREEZE!] ";
            if (string.Equals(lightState, "YELLOW", StringComparison.Ordinal)) return "[YELLOW LIGHT — SLOW] ";
            if (string.Equals(lightState, "GREEN", StringComparison.Ordinal)) return "[GREEN] ";
            return "";
        }

        private static string SelectNearestStrikeTarget(GolemWipeView view, bool includeGolem = true)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            // Prefer an alive enemy sharing our current nodeId
            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeGolem && string.Equals(id, GolemTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        GolemEnemyState enemy = view.enemies[e];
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
                if (!includeGolem && string.Equals(id, GolemTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }
            return null;
        }

        private static bool HasStrikeTarget(GolemWipeView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool IsItemKind(GolemItemState item, string canonicalId, string altTypeA, string altTypeB)
        {
            if (item == null) return false;
            return string.Equals(item.id, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeA, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeB, StringComparison.OrdinalIgnoreCase);
        }

        private static bool HasAnyChiselItem(List<GolemItemState> items)
        {
            if (items == null) return false;
            for (int i = 0; i < items.Count; i++)
            {
                if (IsItemKind(items[i], IronChiselId, "IRON_CHISEL", "CHISEL")) return true;
            }
            return false;
        }

        private static GolemItemState FindBestStagedItemAtNode(List<GolemItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            GolemItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                GolemItemState item = items[i];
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

        private static int PickupPriority(GolemItemState item)
        {
            if (IsItemKind(item, IronChiselId, "IRON_CHISEL", "CHISEL")) return 0;
            if (IsItemKind(item, MezuzahWardId, "MEZUZAH_WARD", "MEZUZAH")) return 1;
            if (IsItemKind(item, ClayMalletId, "CLAY_MALLET", "MALLET")) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(GolemWipeView view, GolemItemState item)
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

        private static GolemItemState FindCarriedUsableChisel(GolemWipeView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                GolemItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, IronChiselId, "IRON_CHISEL", "CHISEL")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || (!item.reusable && item.uses <= 0)) continue;
                return item;
            }
            return null;
        }

        private static GolemItemState FindCarriedReadyMezuzah(GolemWipeView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                GolemItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, MezuzahWardId, "MEZUZAH_WARD", "MEZUZAH")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;
                return item;
            }
            return null;
        }

        private static GolemItemState FindCarriedUsableMallet(GolemWipeView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                GolemItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, ClayMalletId, "CLAY_MALLET", "MALLET")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<GolemEnemyState> enemies)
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

        private static string NormalizeLightState(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "";
            string up = raw.Trim().ToUpperInvariant();
            if (up == "GREEN" || up == "YELLOW" || up == "RED") return up;
            if (up == "AMBER") return "YELLOW";
            return "";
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

        private static GolemHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new GolemHoldState(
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

        private static void ParseHolds(JArray arr, List<GolemHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                GolemHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParseItems(JArray arr, List<GolemItemState> dest)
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

                dest.Add(new GolemItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<GolemEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "clay-sentinel";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new GolemEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Location-first, minimal-touch hands-free AR presenter for Golem H8-01 Wipe:
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Phone overhead slash / forward poke auto-fires <c>Strike</c> on nearest Sentinel/Warden or <c>HitGolem</c>
    ///   - Hardware Volume Up auto-fires <c>UseMezuzah</c> when carrying <c>mezuzah-ward</c>, Golem unsuppressed, sanity &gt;= 10
    ///   - Proximity + steady camera gaze at <c>mouth</c> auto-starts <c>BeginWipe</c>, sends <c>HoldAck</c> every 0.4s,
    ///     completes <c>FinishWipe</c> at 3.0s, and cancels cleanly on walk-away / look-away / tracking loss
    ///   - Proximity dwell auto-picks up <c>iron-chisel</c>, <c>mezuzah-ward</c>, and <c>clay-mallet</c>
    /// - Minimal HUD (sortingOrder 453, y: 0.33..0.42): Golem HP, Recoveries X/3, Red/Yellow/Green Light alert,
    ///   and Wipe progress bar (compact fallback touch button ONLY visible when <c>handsFreeMode == false</c>)
    /// - World-space AR visuals: hollow octagonal URP Unlit Wipe ring at <c>mouth</c> (amber locked, pulsing emerald ready,
    ///   white-gold wiped) and recycled 16-slot Clay Sentinel / Stone Warden markers with zero per-frame allocations.
    /// </summary>
    public sealed class GolemWipeArPresenter : MonoBehaviour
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
        [SerializeField] private int sortingOrder = 453;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Wipe & Auto-Pickup Tuning")]
        [SerializeField] private float wipeDurationSeconds = GolemWipeLogic.WipeDurationSeconds;
        [SerializeField] private float holdAckIntervalSeconds = GolemWipeLogic.WipeHoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.8f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.75f;
        [SerializeField] private float pickupCooldownSeconds = 1.25f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color wipeLockedAmberColor = new Color(0.96f, 0.62f, 0.14f, 0.54f);
        [SerializeField] private Color wipeReadyEmeraldColor = new Color(0.14f, 0.90f, 0.50f, 0.76f);
        [SerializeField] private Color wipeWonWhiteGoldColor = new Color(1.00f, 0.94f, 0.74f, 0.84f);
        [SerializeField] private Color claySentinelColor = new Color(0.82f, 0.44f, 0.22f, 0.76f);
        [SerializeField] private Color stoneWardenColor = new Color(0.56f, 0.60f, 0.68f, 0.80f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.26f, 0.34f, 0.86f);

        private static readonly Color BannerBgColor = new Color(0.06f, 0.06f, 0.09f, 0.82f);
        private static readonly Color BannerRedLightBgColor = new Color(0.56f, 0.10f, 0.10f, 0.92f);
        private static readonly Color BannerYellowLightBgColor = new Color(0.52f, 0.36f, 0.06f, 0.90f);
        private static readonly Color BannerWipeReadyBgColor = new Color(0.08f, 0.32f, 0.20f, 0.90f);
        private static readonly Color WipeProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color WipeProgressFillColor = new Color(0.16f, 0.86f, 0.52f, 0.92f);
        private static readonly Color PickupBtnColor = new Color(0.18f, 0.46f, 0.74f, 0.94f);
        private static readonly Color WipeBtnColor = new Color(0.12f, 0.68f, 0.46f, 0.96f);
        private static readonly Color MezuzahBtnColor = new Color(0.42f, 0.38f, 0.82f, 0.96f);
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
        private RingVisual _wipeRing;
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
        private GolemWipeView _golemView = new GolemWipeView();
        private GolemActionRecommendation _currentRec = GolemActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _wipeGazeTracker;
        private GazeLockState _lastWipeGaze;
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
        private float _lastWipeFill = -1f;
        private string _lastBannerText = "";

        // ---- HUD (y: 0.33..0.42) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _wipeProgressRoot;
        private RectTransform _wipeProgressFill;
        private Text _wipeProgressText;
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
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public int ActiveEnemyCount => _activeEnemyCount;
        public GolemWipeView CurrentView => _golemView;
        public GolemActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsGolemActive();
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
            if (!handsFreeMode || !IsGolemActive() || IsActionsGated()) return;

            // Hands-free IMU path for Mezuzah Ward (forward thrust) when carrying mezuzah-ward and eligible.
            if (GolemWipeLogic.CanUseMezuzah(_golemView, actionsGated: false, out string mezuzahId))
            {
                if (client != null && client.UseMezuzah(mezuzahId))
                {
                    _uiDirty = true;
                }
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsGolemActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!GolemWipeLogic.ResolveHandsFreeCombatAction(_golemView, actionsGated: false, out GolemCombatCommand cmd))
            {
                return;
            }

            bool sent = false;
            if (cmd.kind == GolemCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                sent = client.Strike(cmd.targetId);
            }
            else if (cmd.kind == GolemCombatKind.HitGolem && cmd.damage > 0)
            {
                sent = client.HitGolem(cmd.damage);
            }

            if (sent)
            {
                _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                _uiDirty = true;
            }
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsGolemActive() || IsActionsGated()) return;
            if (GolemWipeLogic.CanUseMezuzah(_golemView, actionsGated: false, out string mezuzahId))
            {
                client.UseMezuzah(mezuzahId);
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsGolemActive() || client == null) return;
            if (_golemView == null || _golemView.downed || !GolemWipeLogic.IsMovingPhase(_golemView.phase) || IsActionsGated()) return;

            string wipeNode = (_golemView.golem != null && !string.IsNullOrEmpty(_golemView.golem.wipeNodeId))
                ? _golemView.golem.wipeNodeId
                : GolemWipeLogic.DefaultWipeNodeId;

            string gazeNode = _lastWipeGaze.inRange && _lastWipeGaze.inCone ? wipeNode : _golemView.myNodeId;
            int steadyMs = Mathf.RoundToInt(Mathf.Max(0f, motion.StillnessSeconds) * 1000f);
            int gazeDwellMs = Mathf.RoundToInt(Mathf.Max(0f, _lastWipeGaze.dwellSeconds) * 1000f);

            client.ReportMotion(
                motion.SpeedMps,
                motion.LateralImpulseMeters,
                motion.VerticalDipMeters,
                motion.IsStill,
                steadyMs,
                gazeNode,
                _lastWipeGaze.locked,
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
                _wipeGazeTracker.Reset();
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
            _wipeGazeTracker.Reset();
            _pickupDwellSeconds = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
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
                _wipeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + GolemWipeLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    GolemWipeLogic.CanAdoptServerHold(_golemView, currentlyHolding: false, _lastCancelledChannelId, out GolemHoldState adopted))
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

            if (!_holding) return;

            if (_finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "GOLEM_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            if (!_holdServerSeen && now - _holdStartedAt < 0.75f &&
                GolemWipeLogic.IsBeginHoldErrorCode(code))
            {
                ClearHoldState();
                _nextBeginRetryAt = now + GolemWipeLogic.BeginRetryBackoffSeconds;
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsGolemHaunt)
            {
                _golemView = new GolemWipeView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _wipeGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _golemView = GolemWipeLogic.Parse(view.raw);
            if (!_golemView.IsGolem)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _wipeGazeTracker.Reset();
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _golemView.phase;
            bool isWin = GolemWipeLogic.IsWiped(_golemView);
            _lastActivePlay = GolemWipeLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_golemView.strikeTargets != null)
            {
                for (int i = 0; i < _golemView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_golemView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_golemView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<GolemEnemyState> enemies = _golemView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                GolemEnemyState e = enemies[i];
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
                GolemEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "GolemEnemy_" + e.id;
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
            if (_golemView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_golemView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_golemView.activeHold != null &&
                        string.Equals(_golemView.activeHold.kind, "wipe", StringComparison.OrdinalIgnoreCase) &&
                        !string.IsNullOrEmpty(_golemView.activeHold.id))
                    {
                        string cancelledId = _golemView.activeHold.id;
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
                    GolemWipeLogic.CanAdoptServerHold(_golemView, currentlyHolding: false, _lastCancelledChannelId, out GolemHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_golemView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_golemView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_golemView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_golemView.activeHold.id))
                {
                    _holdChannelId = _golemView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_golemView.activeHold.kind))
                {
                    _holdKind = _golemView.activeHold.kind;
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
            if (!IsGolemActive())
            {
                if (_holding) ClearHoldState();
                _wipeGazeTracker.Reset();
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
                TickHandsFreeAutoWipe(now, dt, gated);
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

            GolemItemState item = GolemWipeLogic.FindAutoPickupItem(_golemView, actionsGated: false);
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

        private void TickHandsFreeAutoWipe(float now, float dt, bool gated)
        {
            RefreshNodesIfNeeded();

            string wipeNode = (_golemView.golem != null && !string.IsNullOrEmpty(_golemView.golem.wipeNodeId))
                ? _golemView.golem.wipeNodeId
                : GolemWipeLogic.DefaultWipeNodeId;

            bool eligibleNode = !string.IsNullOrEmpty(_golemView.myNodeId) &&
                                string.Equals(_golemView.myNodeId, wipeNode, StringComparison.Ordinal);

            GazeLockState gaze;
            if (gated || _golemView.downed || !eligibleNode || (_golemView.golem == null || !_golemView.golem.wipeAvailable))
            {
                bool wasEngaged = _wipeGazeTracker.engaged;
                _wipeGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(wipeNode, out Vector3 wipeRoomPos))
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                Vector3 camForward = motion.RoomRotation * Vector3.forward;
                gaze = handsFreeController.Detector.EvaluateGazeDwell(
                    ref _wipeGazeTracker,
                    motion.RoomPosition,
                    camForward,
                    wipeRoomPos,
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
                    _wipeGazeTracker.engaged = true;
                    _wipeGazeTracker.dwellSeconds += dt;
                    gaze = new GazeLockState
                    {
                        inRange = true,
                        inCone = true,
                        dwellSeconds = _wipeGazeTracker.dwellSeconds,
                        locked = _wipeGazeTracker.dwellSeconds >= Mathf.Max(0.1f, gazeLockRequiredSeconds),
                        cancelled = false
                    };
                }
                else
                {
                    bool wasEngaged = _wipeGazeTracker.engaged;
                    _wipeGazeTracker.Reset();
                    gaze = new GazeLockState { cancelled = wasEngaged };
                }
            }

            _lastWipeGaze = gaze;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            GolemAutoWipeDecision step = GolemWipeLogic.EvaluateAutoWipeStep(
                _golemView,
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
                wipeDurationSeconds,
                _nextBeginRetryAt);

            switch (step.action)
            {
                case GolemAutoWipeAction.BeginWipe:
                    if (client != null && client.BeginWipe(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case GolemAutoWipeAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case GolemAutoWipeAction.FinishWipe:
                    _finishSent = true;
                    if (client != null)
                    {
                        client.FinishWipe(step.channelId);
                    }
                    break;

                case GolemAutoWipeAction.CancelWipe:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeWipeBar(step.progress01, gaze);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _golemView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_golemView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);
            float duration = Mathf.Max(0.25f, wipeDurationSeconds);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            bool serverRemainingDone = _golemView.activeHold != null && _golemView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishWipe(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _golemView.activeHold != null
                ? Mathf.Clamp01(1f - (_golemView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            int tenths = Mathf.RoundToInt(Mathf.Max(0f, duration * (1f - progress)) * 10f);
            if (_actionButtonLabel != null && (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                _actionButtonLabel.text = _finishSent
                    ? "HOLD WIPE ALEPH (FINISHING...)"
                    : string.Format("HOLD WIPE ALEPH ({0:0.0}s)", tenths * 0.1f);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsGolemActive())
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

            UpdateWipeRing(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsGolemActive()
        {
            return client != null && client.View != null && client.View.IsGolemHaunt &&
                   _golemView != null && _golemView.IsGolem;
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
            if (handsFreeMode || !IsGolemActive() || IsActionsGated() || _holding) return;

            GolemActionRecommendation rec = GolemWipeLogic.ResolvePrimaryAction(_golemView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == GolemActionKind.BeginWipe)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginWipe(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == GolemActionKind.ContinueWipeHold)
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
            if (!IsGolemActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                if (GolemWipeLogic.ShouldShowMezuzahFallbackButton(
                        _golemView, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge, out string mezuzahId))
                {
                    if (client.UseMezuzah(mezuzahId))
                    {
                        _uiDirty = true;
                    }
                }
                return;
            }

            GolemActionRecommendation rec = GolemWipeLogic.ResolvePrimaryAction(_golemView, actionsGated: false);
            if (rec.requiresHold || rec.kind == GolemActionKind.None) return;

            switch (rec.kind)
            {
                case GolemActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case GolemActionKind.UseMezuzah:
                    client.UseMezuzah(rec.itemId);
                    break;
                case GolemActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
                case GolemActionKind.HitGolem:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.HitGolem(rec.damage > 0 ? rec.damage : GolemWipeLogic.BaseGolemHitDamage))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now, string holdKind = "wipe")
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
            _lastWipeFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(GolemHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            float dur = Mathf.Max(0.25f, wipeDurationSeconds);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now; // Immediately send HoldAck heartbeat on next tick
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _golemView != null && _golemView.activeHold != null)
            {
                channel = _golemView.activeHold.id;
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
            _lastWipeFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("GolemWipeHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, GameTypeArOverlay at y 0.87..0.93, and REC HUD at y > 0.90).
            var rootGo = new GameObject("GolemHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: Golem HP, Recoveries X/3, Red/Yellow/Green Light alert (non-raycast)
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

            // Hands-free non-interactive Wipe progress bar (shown only during active gaze/wipe in handsFreeMode)
            var progGo = new GameObject("HandsFreeWipeProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = WipeProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.48f);
            _wipeProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = WipeProgressFillColor;
            fillImg.raycastTarget = false;
            _wipeProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_wipeProgressFill, 0f, 0f, 0f, 1f);

            _wipeProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _wipeProgressText.resizeTextForBestFit = true;
            _wipeProgressText.resizeTextMinSize = 15;
            _wipeProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_wipeProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Compact fallback touch button (ONLY visible when handsFreeMode == false)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "GolemFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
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

        private void UpdateHandsFreeWipeBar(float wipeProgress01, GazeLockState gaze)
        {
            if (_wipeProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_wipeProgressRoot.activeSelf != showBar)
            {
                _wipeProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastWipeFill = -1f;
                return;
            }

            float fill = _holding
                ? Mathf.Clamp01(wipeProgress01)
                : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_wipeProgressFill != null && Mathf.Abs(fill - _lastWipeFill) > 0.005f)
            {
                _lastWipeFill = fill;
                _wipeProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int tenths = _holding
                ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Max(0f, wipeDurationSeconds * (1f - fill)) * 10f))
                : -2;

            if (_wipeProgressText != null &&
                (tenths != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                if (_holding)
                {
                    _wipeProgressText.text = _finishSent
                        ? "AUTO-WIPE: FINISHING..."
                        : string.Format("AUTO-WIPE ALEPH ({0:0.0}s) — KEEP STEADY GAZE", tenths * 0.1f);
                }
                else
                {
                    _wipeProgressText.text = "LOCKING GAZE AT MOUTH — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsGolemActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                string light = _golemView.golem != null ? _golemView.golem.lightState : "";
                bool wipeReady = _golemView.golem != null && _golemView.golem.wipeAvailable;
                if (string.Equals(light, "RED", StringComparison.Ordinal)) _bannerBg.color = BannerRedLightBgColor;
                else if (string.Equals(light, "YELLOW", StringComparison.Ordinal)) _bannerBg.color = BannerYellowLightBgColor;
                else if (wipeReady) _bannerBg.color = BannerWipeReadyBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = GolemWipeLogic.FormatStatusBanner(_golemView);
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

            _currentRec = GolemWipeLogic.ResolvePrimaryAction(_golemView, gated);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showMezuzahFallback = handsFreeMode && !_holding &&
                GolemWipeLogic.ShouldShowMezuzahFallbackButton(
                    _golemView, gated, handsFreeMode: true, hasNativeVolumeBridge, out _);

            // Compact fallback touch button: shown in touch mode, OR in hands-free mode without a native volume-key bridge when Mezuzah is ready.
            if (_actionButton != null)
            {
                bool showButton = showMezuzahFallback || (!handsFreeMode && (_holding || _currentRec.kind != GolemActionKind.None));
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    if (showMezuzahFallback)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = MezuzahBtnColor;
                        if (_actionButtonLabel != null) _actionButtonLabel.text = GolemWipeLogic.MezuzahFallbackLabel;
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding &&
                                                 (_currentRec.kind == GolemActionKind.StrikeEnemy || _currentRec.kind == GolemActionKind.HitGolem) &&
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

            if ((!handsFreeMode || showMezuzahFallback) && _wipeProgressRoot != null && _wipeProgressRoot.activeSelf)
            {
                _wipeProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(GolemActionKind kind)
        {
            switch (kind)
            {
                case GolemActionKind.ContinueWipeHold: return HoldActiveBtnColor;
                case GolemActionKind.PickupItem: return PickupBtnColor;
                case GolemActionKind.BeginWipe: return WipeBtnColor;
                case GolemActionKind.UseMezuzah: return MezuzahBtnColor;
                case GolemActionKind.StrikeEnemy:
                case GolemActionKind.HitGolem: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsGolemActive()) return false;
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

        private void UpdateWipeRing(bool frozen, float pulse)
        {
            GolemBossState golem = _golemView.golem;
            string wipeNode = (golem != null && !string.IsNullOrEmpty(golem.wipeNodeId))
                ? golem.wipeNodeId
                : GolemWipeLogic.DefaultWipeNodeId;

            if (!_lastActivePlay || string.IsNullOrEmpty(wipeNode) ||
                !_nodeRoom.TryGetValue(wipeNode, out Vector3 wipeRoomPos) ||
                !_location.TryRoomToWorldPosition(wipeRoomPos, out Vector3 wipeWorldPos))
            {
                SetRingShown(_wipeRing, false);
                return;
            }

            if (_wipeRing == null)
            {
                _wipeRing = CreateOctagonalRing("mouth_wipe", 0.48f, wipeLockedAmberColor);
            }

            wipeWorldPos.y += groundYOffset;
            _wipeRing.root.position = wipeWorldPos;

            bool isWin = GolemWipeLogic.IsWiped(_golemView);
            bool wipeAvailable = golem != null && golem.wipeAvailable;

            Color col;
            float alpha;
            if (isWin)
            {
                col = wipeWonWhiteGoldColor;
                alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
            }
            else if (wipeAvailable)
            {
                col = wipeReadyEmeraldColor;
                alpha = Mathf.Clamp(0.42f + 0.36f * (frozen ? 0.5f : pulse), 0.30f, 0.84f);
            }
            else
            {
                col = wipeLockedAmberColor;
                alpha = Mathf.Clamp(col.a, 0.30f, 0.65f);
            }

            ApplyColor(_wipeRing.mat, col, alpha);
            SetRingShown(_wipeRing, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = GolemWipeLogic.IsWiped(_golemView);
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
                bool isWarden = string.Equals(slot.kind, "stone-warden", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isWarden ? 0.56f : 0.44f;
                float hover = (isWarden ? 0.03f : 0.05f) * Mathf.Sin(_animT * (isWarden ? 1.4f : 2.0f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isWarden ? stoneWardenColor : claySentinelColor);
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
                _arRoot = new GameObject("HauntGolemArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("GolemRing_" + tag);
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
            var rootGo = new GameObject("GolemEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.42f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = claySentinelColor;
            initCol.a = Mathf.Min(initCol.a, 0.76f);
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
            SetRingShown(_wipeRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
