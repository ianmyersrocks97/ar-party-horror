using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Dracula H6-01 <c>items</c>.</summary>
    [Serializable]
    public sealed class DraculaItemState
    {
        public string id;
        public string typeId;
        public string label;
        public string state;
        public string nodeId;
        public string carriedBy;
        public int uses;
        public bool spent;
        public long readyAt;

        public DraculaItemState() { }

        public DraculaItemState(
            string id,
            string typeId,
            string label,
            string state,
            string nodeId,
            string carriedBy,
            int uses,
            bool spent,
            long readyAt = 0)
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
        }
    }

    /// <summary>Parsed snapshot enemy entry (Thrall or Bat Swarm) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class DraculaEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public DraculaEnemyState() { }

        public DraculaEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed active player hold channel from <c>you.hold</c>.</summary>
    [Serializable]
    public sealed class DraculaHoldState
    {
        public string id;
        public string kind;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public DraculaHoldState() { }

        public DraculaHoldState(
            string id,
            string kind,
            string itemId,
            string nodeId,
            long startedAt,
            long completeAt,
            long leaseExpiresAt,
            int remainingMs)
        {
            this.id = id;
            this.kind = kind;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Snapshot-derived pure-C# view of Dracula H6-01 Mirror Banish state.</summary>
    [Serializable]
    public sealed class DraculaMirrorView
    {
        public string scenarioId = "minotaur";
        public bool IsDracula => string.Equals(scenarioId, DraculaMirrorLogic.DraculaScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public List<string> requiredWardNodes = new List<string>();
        public List<string> placedWardNodes = new List<string>();
        public string mirrorNodeId = DraculaMirrorLogic.DefaultMirrorNodeId;
        public bool holyWaterApplied;
        public bool crucifixConfirmed;
        public string mirrorOutcome = "";
        public DraculaHoldState activeHold;
        public List<DraculaItemState> items = new List<DraculaItemState>();
        public List<string> inventory = new List<string>();
        public List<DraculaEnemyState> enemies = new List<DraculaEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for the Dracula HUD button.</summary>
    public enum DraculaActionKind
    {
        None,
        ContinueHold,
        PickupItem,
        PlaceGarlic,
        ApplyHolyWater,
        BeginCrucifixHold,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for the Dracula HUD.</summary>
    [Serializable]
    public sealed class DraculaActionRecommendation
    {
        public DraculaActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static DraculaActionRecommendation None()
        {
            return new DraculaActionRecommendation { kind = DraculaActionKind.None, label = "" };
        }
    }

    /// <summary>Deterministic step action for Dracula hands-free proximity + stillness auto-pickup and auto-hold.</summary>
    public enum DraculaHandsFreeAction
    {
        None,
        PickupItem,
        BeginPlaceGarlic,
        BeginCrucifixHold,
        SendHoldAck,
        FinishGarlic,
        FinishCrucifixHold,
        CancelHold
    }

    /// <summary>Pure-C# step evaluation result for Dracula hands-free interactions.</summary>
    [Serializable]
    public struct DraculaHandsFreeDecision
    {
        public DraculaHandsFreeAction action;
        public string itemId;
        public string nodeId;
        public string channelId;
        public string holdKind;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, context-action resolution, hands-free step evaluation, and status banner formatting for Dracula H6-01 Mirror Banish
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class DraculaMirrorLogic
    {
        public const string DraculaScenarioId = "H6-01.dracula";
        public const string DefaultMirrorNodeId = "spine";
        public const int HolyWaterSanityCost = 10;
        public const int CrucifixSanityCost = 20;
        public const int MinRitualSanity = HolyWaterSanityCost;
        public const int DefaultHoldDurationMs = 2000;
        public const float DefaultHoldDurationSeconds = 2.0f;
        public const float DefaultHoldAckIntervalSeconds = 0.5f;
        public const float DefaultSteadyStillnessSeconds = 0.6f;
        public const float DefaultRetryBackoffSeconds = 1.0f;
        public static readonly string[] DefaultWardNodes = { "tribute-door", "hall-fork" };

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="DraculaMirrorView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static DraculaMirrorView Parse(JObject snap)
        {
            var view = new DraculaMirrorView();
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
                    string holdId = SafeString(holdObj["id"]);
                    string holdKind = SafeString(holdObj["kind"]);
                    if (!string.IsNullOrEmpty(holdId) || !string.IsNullOrEmpty(holdKind))
                    {
                        view.activeHold = new DraculaHoldState(
                            holdId ?? "",
                            holdKind ?? "",
                            SafeString(holdObj["itemId"]) ?? "",
                            SafeString(holdObj["nodeId"]) ?? "",
                            SafeLong(holdObj["startedAt"], 0),
                            SafeLong(holdObj["completeAt"], 0),
                            SafeLong(holdObj["leaseExpiresAt"], 0),
                            Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
                    }
                }
            }

            if (hauntObj != null)
            {
                var wardsObj = hauntObj["wards"] as JObject;
                if (wardsObj != null)
                {
                    ParseStringList(wardsObj["requiredNodes"] as JArray, view.requiredWardNodes);
                    ParseStringList(wardsObj["placedNodes"] as JArray, view.placedWardNodes);
                }

                var mirrorObj = hauntObj["mirror"] as JObject;
                if (mirrorObj != null)
                {
                    string mNode = SafeString(mirrorObj["nodeId"]);
                    view.mirrorNodeId = string.IsNullOrEmpty(mNode) ? DefaultMirrorNodeId : mNode;
                    view.holyWaterApplied = SafeBool(mirrorObj["holyWaterApplied"], false);
                    view.crucifixConfirmed = SafeBool(mirrorObj["crucifixConfirmed"], false);
                    view.mirrorOutcome = SafeString(mirrorObj["outcome"]) ?? "";
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>
        /// Resolves the highest-priority valid Dracula context action for the local player.
        /// </summary>
        public static DraculaActionRecommendation ResolvePrimaryAction(DraculaMirrorView view, bool actionsGated)
        {
            if (view == null || !view.IsDracula || view.downed || actionsGated)
            {
                return DraculaActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return DraculaActionRecommendation.None();
            }

            // 1. Continue an active server hold channel (garlic or crucifix)
            if (view.activeHold != null)
            {
                string hk = view.activeHold.kind ?? "";
                bool isCrucifix = string.Equals(hk, "crucifix", StringComparison.OrdinalIgnoreCase);
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                string label = isCrucifix
                    ? string.Format("HOLD CRUCIFIX ({0:0.0}s)", remSec)
                    : string.Format("HOLD GARLIC WARD ({0:0.0}s)", remSec);

                return new DraculaActionRecommendation
                {
                    kind = DraculaActionKind.ContinueHold,
                    label = label,
                    itemId = view.activeHold.itemId,
                    nodeId = view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = hk,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up a STAGED item at the player's current node (D02 > D01 > GARLIC)
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId))
            {
                DraculaItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    string itemName = !string.IsNullOrEmpty(staged.label) ? staged.label.ToUpperInvariant() : staged.id.ToUpperInvariant();
                    return new DraculaActionRecommendation
                    {
                        kind = DraculaActionKind.PickupItem,
                        label = "PICK UP: " + itemName,
                        itemId = staged.id,
                        nodeId = view.myNodeId,
                        requiresHold = false
                    };
                }
            }

            // 3. R1: Hang Garlic Ward at an unplaced required ward node
            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                ContainsOrdinal(view.requiredWardNodes, view.myNodeId) &&
                !ContainsOrdinal(view.placedWardNodes, view.myNodeId))
            {
                DraculaItemState garlic = FindCarriedItem(view, "GARLIC", requireUsableRitual: false, requiredSanity: 0);
                if (garlic != null)
                {
                    return new DraculaActionRecommendation
                    {
                        kind = DraculaActionKind.PlaceGarlic,
                        label = "HOLD 2s: HANG GARLIC WARD",
                        itemId = garlic.id,
                        nodeId = view.myNodeId,
                        holdKind = "garlic",
                        remainingMs = DefaultHoldDurationMs,
                        requiresHold = true
                    };
                }
            }

            // 4. R3: Mirror Banish ritual at mirrorNodeId (Holy Water D02 -> 2s Crucifix D01)
            string mirrorNode = string.IsNullOrEmpty(view.mirrorNodeId) ? DefaultMirrorNodeId : view.mirrorNodeId;
            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, mirrorNode, StringComparison.Ordinal))
            {
                if (!view.holyWaterApplied)
                {
                    DraculaItemState holyWater = FindCarriedItem(view, "D02", requireUsableRitual: true, requiredSanity: HolyWaterSanityCost);
                    if (holyWater != null)
                    {
                        return new DraculaActionRecommendation
                        {
                            kind = DraculaActionKind.ApplyHolyWater,
                            label = "PURIFY MIRROR (HOLY WATER)",
                            itemId = holyWater.id,
                            nodeId = mirrorNode,
                            requiresHold = false
                        };
                    }
                }
                else if (!view.crucifixConfirmed)
                {
                    DraculaItemState crucifix = FindCarriedItem(view, "D01", requireUsableRitual: true, requiredSanity: CrucifixSanityCost);
                    if (crucifix != null)
                    {
                        return new DraculaActionRecommendation
                        {
                            kind = DraculaActionKind.BeginCrucifixHold,
                            label = "HOLD 2s: CRUCIFIX BANISH",
                            itemId = crucifix.id,
                            nodeId = mirrorNode,
                            holdKind = "crucifix",
                            remainingMs = DefaultHoldDurationMs,
                            requiresHold = true
                        };
                    }
                }
            }

            // 5. R1 / R2 / R3: Strike an in-range enemy
            if (IsRoundPhase(phase) && view.strikeTargets != null && view.strikeTargets.Count > 0)
            {
                string targetId = FirstNonEmpty(view.strikeTargets);
                if (!string.IsNullOrEmpty(targetId))
                {
                    string enemyKind = ResolveEnemyLabel(view.enemies, targetId);
                    return new DraculaActionRecommendation
                    {
                        kind = DraculaActionKind.StrikeEnemy,
                        label = "STRIKE " + enemyKind,
                        targetId = targetId,
                        requiresHold = false
                    };
                }
            }

            return DraculaActionRecommendation.None();
        }

        /// <summary>Formats a concise player/operator phase banner for the Dracula HUD.</summary>
        public static string FormatStatusBanner(DraculaMirrorView view)
        {
            if (view == null || !view.IsDracula) return "";

            string phase = view.phase ?? "";
            if (string.Equals(view.mirrorOutcome, "DRACULA_MIRROR_BANISHED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase))
            {
                return "DRACULA BANISHED";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED - PARTY DOWNED";
            }

            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return "ALL-STOP - PAUSED";
            }

            if (view.downed)
            {
                return "YOU ARE DOWN - WAIT FOR REVIVE";
            }

            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase))
            {
                return "DRACULA HAUNT - WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER GARLIC, HOLY WATER & CRUCIFIX";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int required = view.requiredWardNodes != null && view.requiredWardNodes.Count > 0
                    ? view.requiredWardNodes.Count
                    : DefaultWardNodes.Length;
                int placed = view.placedWardNodes != null ? view.placedWardNodes.Count : 0;
                if (placed < required)
                {
                    return "R1: HANG GARLIC WARDS (" + placed + "/" + required + ")";
                }
                return "R1: CLEAR REMAINING THRALLS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & COLLECT RELICS";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                if (alive > 0)
                {
                    return "R2: REPEL BAT SWARMS (" + alive + " LEFT)";
                }
                return "R2: SURVIVE DRACULA PROWL";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR MIRROR BANISH";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                if (view.holyWaterApplied && view.crucifixConfirmed)
                {
                    return "DRACULA BANISHED";
                }
                if (!view.holyWaterApplied)
                {
                    return "R3: PURIFY MIRROR WITH HOLY WATER";
                }
                return "R3: HOLD CRUCIFIX AT MIRROR (2s)";
            }

            return string.IsNullOrEmpty(phase) ? "" : "DRACULA: " + phase.ToUpperInvariant();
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

        /// <summary>
        /// Checks whether the local player can apply ready Holy Water (D02) at <c>mirrorNodeId</c> in R3
        /// via Volume Up or forward Poke.
        /// </summary>
        public static bool CanApplyHolyWater(DraculaMirrorView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsDracula || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (view.holyWaterApplied) return false;

            string mirrorNode = string.IsNullOrEmpty(view.mirrorNodeId) ? DefaultMirrorNodeId : view.mirrorNodeId;
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, mirrorNode, StringComparison.Ordinal))
            {
                return false;
            }

            DraculaItemState holyWater = FindCarriedItem(view, "D02", requireUsableRitual: true, requiredSanity: HolyWaterSanityCost);
            if (holyWater == null) return false;
            itemId = holyWater.id;
            return true;
        }

        /// <summary>
        /// Selects the nearest strikable target from authoritative <c>view.strikeTargets</c>
        /// (Thrall / Bat Swarm / Dracula), preferring an alive enemy sharing <c>myNodeId</c>.
        /// </summary>
        public static string SelectNearestStrikeTarget(DraculaMirrorView view, bool actionsGated)
        {
            if (view == null || !view.IsDracula || view.downed || actionsGated) return null;
            if (!IsRoundPhase(view.phase)) return null;
            if (view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        DraculaEnemyState enemy = view.enemies[e];
                        if (enemy != null && enemy.alive &&
                            string.Equals(enemy.id, id, StringComparison.Ordinal) &&
                            string.Equals(enemy.nodeId, view.myNodeId, StringComparison.Ordinal))
                        {
                            return id;
                        }
                    }
                }
            }

            return FirstNonEmpty(view.strikeTargets);
        }

        /// <summary>
        /// Checks whether an active server-owned hold (<c>garlic</c> or <c>crucifix</c>) should be adopted locally.
        /// </summary>
        public static bool CanAdoptServerHold(
            DraculaMirrorView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out DraculaHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsDracula || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            bool validKind = string.Equals(view.activeHold.kind, "garlic", StringComparison.OrdinalIgnoreCase) ||
                             string.Equals(view.activeHold.kind, "crucifix", StringComparison.OrdinalIgnoreCase);
            if (!validKind) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a begin-hold attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "WARD_ALREADY_PLACED", StringComparison.Ordinal) ||
                   string.Equals(code, "WARD_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_NOT_CARRIED", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_SPENT", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_ON_COOLDOWN", StringComparison.Ordinal) ||
                   string.Equals(code, "INSUFFICIENT_SANITY", StringComparison.Ordinal) ||
                   string.Equals(code, "CRUCIFIX_ALREADY_CONFIRMED", StringComparison.Ordinal) ||
                   string.Equals(code, "CRUCIFIX_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                   string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                   string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                   string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STOPPED", StringComparison.Ordinal);
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for Dracula hands-free auto-pickup and auto-hold:
        /// - Auto-picks up staged items (<c>garlic</c>, <c>holy-water</c>, <c>crucifix</c>) on steady dwell (&gt;= 0.6s)
        /// - In R1 at an unwarded ward node with garlic, auto-starts <c>PlaceGarlic</c> -&gt; <c>HoldAck</c> -&gt; <c>FinishGarlic</c> (2s)
        /// - In R3 at <c>mirrorNodeId</c> with crucifix after holy water, auto-starts <c>BeginCrucifixHold</c> -&gt; <c>HoldAck</c> -&gt; <c>FinishCrucifixHold</c> (2s)
        /// - Auto-cancels on walk-away / movement / gating (never sending server cancel on ALL-STOP).
        /// </summary>
        public static DraculaHandsFreeDecision EvaluateDraculaHandsFreeStep(
            DraculaMirrorView view,
            bool actionsGated,
            bool isStopped,
            bool isStill,
            float stillnessSeconds,
            bool currentlyHolding,
            DraculaActionKind holdActionKind,
            string activeChannelId,
            string activeHoldNodeId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float holdDurationSec = DefaultHoldDurationSeconds,
            float nextBeginRetryAt = 0f,
            float nextPickupRetryAt = 0f,
            float requiredStillnessSec = DefaultSteadyStillnessSeconds)
        {
            var decision = new DraculaHandsFreeDecision
            {
                action = DraculaHandsFreeAction.None,
                channelId = activeChannelId
            };

            if (view == null || !view.IsDracula)
            {
                if (currentlyHolding)
                {
                    decision.action = DraculaHandsFreeAction.CancelHold;
                    decision.sendServerCancel = !finishSent && !isStopped && !string.IsNullOrEmpty(activeChannelId);
                }
                return decision;
            }

            string mirrorNode = string.IsNullOrEmpty(view.mirrorNodeId) ? DefaultMirrorNodeId : view.mirrorNodeId;

            if (currentlyHolding)
            {
                bool isCrucifix = holdActionKind == DraculaActionKind.BeginCrucifixHold;
                string expectedNode = isCrucifix
                    ? mirrorNode
                    : (!string.IsNullOrEmpty(activeHoldNodeId)
                        ? activeHoldNodeId
                        : (view.activeHold != null ? view.activeHold.nodeId : ""));
                bool atExpectedNode = !string.IsNullOrEmpty(view.myNodeId) &&
                                      !string.IsNullOrEmpty(expectedNode) &&
                                      string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
                bool alreadyCompleted = isCrucifix
                    ? (view.crucifixConfirmed || string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase))
                    : (!string.IsNullOrEmpty(expectedNode) && ContainsOrdinal(view.placedWardNodes, expectedNode));
                bool validPhase = isCrucifix
                    ? (string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) && view.holyWaterApplied)
                    : string.Equals(view.phase, "R1", StringComparison.OrdinalIgnoreCase);

                bool shouldCancel = actionsGated || view.downed || !isStill || !atExpectedNode || !validPhase || alreadyCompleted;
                if (shouldCancel)
                {
                    string chan = !string.IsNullOrEmpty(activeChannelId)
                        ? activeChannelId
                        : (view.activeHold != null ? view.activeHold.id : null);
                    decision.action = DraculaHandsFreeAction.CancelHold;
                    decision.channelId = chan;
                    decision.holdKind = isCrucifix ? "crucifix" : "garlic";
                    decision.sendServerCancel = !finishSent && !isStopped && !view.downed && !alreadyCompleted && !string.IsNullOrEmpty(chan);
                    decision.progress01 = 0f;
                    return decision;
                }

                float duration = Mathf.Max(0.25f, holdDurationSec);
                float progress = view.activeHold != null
                    ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                    : Mathf.Clamp01(Mathf.Max(0f, holdElapsedSec) / duration);
                decision.progress01 = progress;
                decision.holdKind = isCrucifix ? "crucifix" : "garlic";

                bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
                bool elapsedDone = holdElapsedSec >= duration;

                if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
                {
                    decision.action = isCrucifix ? DraculaHandsFreeAction.FinishCrucifixHold : DraculaHandsFreeAction.FinishGarlic;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
                {
                    decision.action = DraculaHandsFreeAction.SendHoldAck;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                return decision;
            }

            if (actionsGated || view.downed) return decision;
            if (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id)) return decision;

            bool steady = isStill && stillnessSeconds >= Mathf.Max(0.05f, requiredStillnessSec);
            if (!steady) return decision;

            string phase = view.phase ?? "";

            // 1. Staged item auto-pickup during moving phases
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId) && nowSec >= nextPickupRetryAt)
            {
                DraculaItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    decision.action = DraculaHandsFreeAction.PickupItem;
                    decision.itemId = staged.id;
                    decision.nodeId = view.myNodeId;
                    return decision;
                }
            }

            if (nowSec < nextBeginRetryAt) return decision;

            // 2. R1: Auto-hang Garlic Ward at unwarded required ward node
            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                ContainsOrdinal(view.requiredWardNodes, view.myNodeId) &&
                !ContainsOrdinal(view.placedWardNodes, view.myNodeId))
            {
                DraculaItemState garlic = FindCarriedItem(view, "GARLIC", requireUsableRitual: false, requiredSanity: 0);
                if (garlic != null)
                {
                    decision.action = DraculaHandsFreeAction.BeginPlaceGarlic;
                    decision.itemId = garlic.id;
                    decision.nodeId = view.myNodeId;
                    decision.holdKind = "garlic";
                    return decision;
                }
            }

            // 3. R3: Auto-begin 2s Crucifix Banish at mirrorNodeId after Holy Water has been applied
            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                view.holyWaterApplied &&
                !view.crucifixConfirmed &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, mirrorNode, StringComparison.Ordinal))
            {
                DraculaItemState crucifix = FindCarriedItem(view, "D01", requireUsableRitual: true, requiredSanity: CrucifixSanityCost);
                if (crucifix != null)
                {
                    decision.action = DraculaHandsFreeAction.BeginCrucifixHold;
                    decision.itemId = crucifix.id;
                    decision.nodeId = mirrorNode;
                    decision.holdKind = "crucifix";
                    return decision;
                }
            }

            return decision;
        }

        private static DraculaItemState FindBestStagedItemAtNode(List<DraculaItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            DraculaItemState best = null;
            int bestPriority = int.MaxValue;

            for (int i = 0; i < items.Count; i++)
            {
                DraculaItemState item = items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, nodeId, StringComparison.Ordinal)) continue;

                int prio = PickupPriority(item.typeId);
                if (best == null || prio < bestPriority ||
                    (prio == bestPriority && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPriority = prio;
                }
            }

            return best;
        }

        private static int PickupPriority(string typeId)
        {
            if (string.Equals(typeId, "D02", StringComparison.OrdinalIgnoreCase)) return 0;
            if (string.Equals(typeId, "D01", StringComparison.OrdinalIgnoreCase)) return 1;
            if (string.Equals(typeId, "GARLIC", StringComparison.OrdinalIgnoreCase)) return 2;
            return 3;
        }

        private static DraculaItemState FindCarriedItem(DraculaMirrorView view, string typeId, bool requireUsableRitual, int requiredSanity)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;
            if (requireUsableRitual && view.sanity < requiredSanity) return null;

            for (int i = 0; i < view.items.Count; i++)
            {
                DraculaItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.typeId, typeId, StringComparison.OrdinalIgnoreCase)) continue;

                bool carriedByMe =
                    string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrEmpty(view.myId) &&
                    string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal);

                bool inMyInventory =
                    view.inventory != null &&
                    ContainsOrdinal(view.inventory, item.id) &&
                    (string.IsNullOrEmpty(item.state) || string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase));

                if (!carriedByMe && !inMyInventory) continue;
                if (item.spent) continue;
                if (requireUsableRitual && item.uses <= 0) continue;
                if (requireUsableRitual && item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;

                return item;
            }

            return null;
        }

        private static string ResolveEnemyLabel(List<DraculaEnemyState> enemies, string targetId)
        {
            if (enemies != null)
            {
                for (int i = 0; i < enemies.Count; i++)
                {
                    DraculaEnemyState e = enemies[i];
                    if (e != null && string.Equals(e.id, targetId, StringComparison.Ordinal))
                    {
                        if (string.Equals(e.kind, "thrall", StringComparison.OrdinalIgnoreCase)) return "THRALL";
                        if (e.kind != null && e.kind.IndexOf("bat", StringComparison.OrdinalIgnoreCase) >= 0) return "BAT SWARM";
                        break;
                    }
                }
            }
            return "ENEMY";
        }

        private static int CountAliveEnemies(List<DraculaEnemyState> enemies)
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

        private static string FirstNonEmpty(List<string> list)
        {
            if (list == null) return null;
            for (int i = 0; i < list.Count; i++)
            {
                if (!string.IsNullOrEmpty(list[i])) return list[i];
            }
            return null;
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

        private static void ParseItems(JArray arr, List<DraculaItemState> dest)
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
                int uses = Math.Max(0, SafeInt(obj["uses"], 0));
                bool spent = SafeBool(obj["spent"], false);
                long readyAt = Math.Max(0L, SafeLong(obj["readyAt"], 0L));

                dest.Add(new DraculaItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt));
            }
        }

        private static void ParseEnemies(JArray arr, List<DraculaEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "enemy";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new DraculaEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Dedicated AR world presenter and context ritual HUD for Dracula H6-01 Mirror Banish:
    /// - AR Garlic Ward ring markers at <c>WARD_NODES</c> (<c>tribute-door</c>, <c>hall-fork</c>)
    /// - AR Mirror Banish frame at <c>spine</c> (dim silver -&gt; cyan shimmer -&gt; gold)
    /// - AR Thrall / Bat Swarm markers (<c>MaxEnemies = 16</c>) with full slot recycling
    /// - Context ritual HUD (sortingOrder 455, anchored at y 0.33..0.42) with 2s continuous press-and-hold
    ///   plus 500ms <c>HoldAck</c> heartbeat and safe cancel on early release/pause (never on ALL-STOP).
    ///
    /// Automatically hides all AR roots and HUD whenever <c>!IsDraculaHaunt</c> for zero impact on Minotaur mode.
    /// </summary>
    public sealed class DraculaMirrorArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int WardRingSegments = 8;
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

        [Header("Hold Tuning")]
        [SerializeField] private float holdDurationSeconds = 2.0f;
        [SerializeField] private float holdAckIntervalSeconds = 0.5f;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;
        [SerializeField] private float handsFreeStillnessSeconds = DraculaMirrorLogic.DefaultSteadyStillnessSeconds;
        [SerializeField] private float handsFreeRetryBackoffSeconds = DraculaMirrorLogic.DefaultRetryBackoffSeconds;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color wardPendingColor = new Color(0.96f, 0.84f, 0.42f, 0.62f);
        [SerializeField] private Color wardPlacedColor = new Color(0.20f, 0.92f, 0.48f, 0.80f);
        [SerializeField] private Color mirrorSilverColor = new Color(0.70f, 0.74f, 0.82f, 0.58f);
        [SerializeField] private Color mirrorCyanColor = new Color(0.18f, 0.88f, 1.00f, 0.78f);
        [SerializeField] private Color mirrorGoldColor = new Color(1.00f, 0.84f, 0.22f, 0.88f);
        [SerializeField] private Color thrallColor = new Color(0.76f, 0.18f, 0.36f, 0.76f);
        [SerializeField] private Color batSwarmColor = new Color(0.46f, 0.22f, 0.88f, 0.72f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.22f, 0.42f, 0.86f);

        private static readonly Color BannerBgColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color PickupBtnColor = new Color(0.16f, 0.46f, 0.76f, 0.94f);
        private static readonly Color GarlicBtnColor = new Color(0.22f, 0.62f, 0.36f, 0.94f);
        private static readonly Color HolyWaterBtnColor = new Color(0.12f, 0.60f, 0.78f, 0.95f);
        private static readonly Color CrucifixBtnColor = new Color(0.82f, 0.62f, 0.14f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.68f, 0.18f, 0.46f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.86f, 0.58f, 0.12f, 0.96f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color ProgressFillColor = new Color(0.86f, 0.62f, 0.16f, 0.92f);

        private sealed class WardRingVisual
        {
            public string nodeId;
            public Transform root;
            public Material mat;
            public bool shown;
        }

        private sealed class MirrorFrameVisual
        {
            public Transform root;
            public Material frameMat;
            public Material sheenMat;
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

        // ---- AR world state ----
        private Transform _arRoot;
        private readonly Dictionary<string, WardRingVisual> _wardRings = new Dictionary<string, WardRingVisual>(StringComparer.Ordinal);
        private readonly List<WardRingVisual> _wardRingList = new List<WardRingVisual>();
        private MirrorFrameVisual _mirrorFrame;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>();
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _placedWardSet = new HashSet<string>(StringComparer.Ordinal);

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;

        // ---- snapshot & recommendation state ----
        private DraculaMirrorView _draculaView = new DraculaMirrorView();
        private DraculaActionRecommendation _currentRec = DraculaActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;

        // ---- 2s press-and-hold & hands-free state ----
        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private bool _pointerDownStartedHold;
        private DraculaActionKind _holdActionKind = DraculaActionKind.None;
        private string _holdNodeId;
        private string _holdChannelId;
        private string _lastCancelledChannelId;
        private bool _holdServerSeen;
        private bool _finishSent;
        private int _holdReleaseFrame = -1;
        private float _holdStartedAt;
        private float _nextAckAt;
        private float _finishRetryAfter;
        private float _nextBeginRetryAt;
        private float _nextPickupRetryAt;
        private float _strikeReadyAt;
        private float _fallbackStillSeconds;
        private string _lastStillNodeId;
        private int _lastProgressTenths = -1;
        private bool _lastProgressFinishSent;
        private float _lastHandsFreeFill = -1f;

        // ---- HUD ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Text _bannerText;
        private GameObject _handsFreeProgressRoot;
        private RectTransform _handsFreeProgressFill;
        private Text _handsFreeProgressText;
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
        public DraculaMirrorView CurrentView => _draculaView;
        public DraculaActionRecommendation CurrentRecommendation => _currentRec;

        public void Bind(MinotaurClient c, RoomLocationTracker t)
        {
            Bind(c, t, poseSource, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p)
        {
            Bind(c, t, p, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, SpatialArHandsFreeController handsFree)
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
                _canvas.enabled = _uiAllowed && IsDraculaActive();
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
                handsFreeController.OnPhoneSlash += OnHandsFreeSlash;
                handsFreeController.OnPhonePoke += OnHandsFreePoke;
                handsFreeController.OnVolumeUpBatterySwap += OnHandsFreeVolumeUp;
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
                handsFreeController.OnPhoneSlash -= OnHandsFreeSlash;
                handsFreeController.OnPhonePoke -= OnHandsFreePoke;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreeSlash(float magnitude)
        {
            if (!handsFreeMode || !IsDraculaActive() || IsActionsGated() || _draculaView.downed) return;
            TryHandsFreeStrike();
        }

        private void OnHandsFreePoke(float magnitude)
        {
            if (!handsFreeMode || !IsDraculaActive() || IsActionsGated() || _draculaView.downed) return;
            if (DraculaMirrorLogic.CanApplyHolyWater(_draculaView, actionsGated: false, out string holyWaterId))
            {
                if (client != null && client.ApplyHolyWater(holyWaterId))
                {
                    _uiDirty = true;
                }
                return;
            }
            TryHandsFreeStrike();
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsDraculaActive() || IsActionsGated() || _draculaView.downed) return;
            if (DraculaMirrorLogic.CanApplyHolyWater(_draculaView, actionsGated: false, out string holyWaterId))
            {
                if (client != null && client.ApplyHolyWater(holyWaterId))
                {
                    _uiDirty = true;
                }
            }
        }

        private void TryHandsFreeStrike()
        {
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;
            string targetId = DraculaMirrorLogic.SelectNearestStrikeTarget(_draculaView, actionsGated: false);
            if (string.IsNullOrEmpty(targetId)) return;
            if (client != null && client.Strike(targetId))
            {
                _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                _uiDirty = true;
            }
        }

        // =================================================================== client events

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (paused && _holding)
            {
                CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
            }
            _uiDirty = true;
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            // Never send Cancel when client.Stopped (ALL-STOP clears holds server-side).
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _fallbackStillSeconds = 0f;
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
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _fallbackStillSeconds = 0f;
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;
            float backoff = Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + backoff;
                if ((handsFreeMode || _touchPointerDown) &&
                    DraculaMirrorLogic.CanAdoptServerHold(_draculaView, currentlyHolding: false, _lastCancelledChannelId, out DraculaHoldState adopted))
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

            if (DraculaMirrorLogic.IsBeginHoldErrorCode(code))
            {
                _pendingTouchCancel = false;
            }

            if (!_holding) return;

            if (_finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (!_holdServerSeen && now - _holdStartedAt < 0.75f &&
                DraculaMirrorLogic.IsBeginHoldErrorCode(code))
            {
                ClearHoldState();
                _nextBeginRetryAt = now + backoff;
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsDraculaHaunt)
            {
                _draculaView = new DraculaMirrorView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _fallbackStillSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _draculaView = DraculaMirrorLogic.Parse(view.raw);
            if (!_draculaView.IsDracula)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _fallbackStillSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _draculaView.phase;
            _lastActivePlay = DraculaMirrorLogic.IsMovingPhase(phase) ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncWardAndEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncWardAndEnemyState()
        {
            _placedWardSet.Clear();
            if (_draculaView.placedWardNodes != null)
            {
                for (int i = 0; i < _draculaView.placedWardNodes.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_draculaView.placedWardNodes[i]))
                    {
                        _placedWardSet.Add(_draculaView.placedWardNodes[i]);
                    }
                }
            }

            _strikeTargetSet.Clear();
            if (_draculaView.strikeTargets != null)
            {
                for (int i = 0; i < _draculaView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_draculaView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_draculaView.strikeTargets[i]);
                    }
                }
            }

            var aliveIds = new HashSet<string>(StringComparer.Ordinal);
            List<DraculaEnemyState> enemies = _draculaView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                DraculaEnemyState e = enemies[i];
                if (e != null && e.alive && !string.IsNullOrEmpty(e.id) && !string.IsNullOrEmpty(e.nodeId))
                {
                    aliveIds.Add(e.id);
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
                DraculaEnemyState e = enemies[i];
                if (e == null || !e.alive || string.IsNullOrEmpty(e.id) || string.IsNullOrEmpty(e.nodeId)) continue;

                if (!_enemySlotById.TryGetValue(e.id, out EnemySlot slot))
                {
                    // Recycle any inactive slot whose previous enemy ID is no longer alive (R1 Thralls -> R2 Bat Swarm waves).
                    EnemySlot recyclable = null;
                    for (int s = 0; s < _enemySlots.Count; s++)
                    {
                        EnemySlot candidate = _enemySlots[s];
                        if (!candidate.active && (string.IsNullOrEmpty(candidate.id) || !aliveIds.Contains(candidate.id)))
                        {
                            recyclable = candidate;
                            break;
                        }
                    }

                    if (recyclable != null)
                    {
                        if (!string.IsNullOrEmpty(recyclable.id)) _enemySlotById.Remove(recyclable.id);
                        recyclable.id = e.id;
                        if (recyclable.root != null) recyclable.root.name = "DraculaEnemy_" + e.id;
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
            if (_draculaView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_draculaView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_draculaView.activeHold != null && !string.IsNullOrEmpty(_draculaView.activeHold.id))
                    {
                        string cancelledId = _draculaView.activeHold.id;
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
                    DraculaMirrorLogic.CanAdoptServerHold(_draculaView, currentlyHolding: false, _lastCancelledChannelId, out DraculaHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_draculaView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_draculaView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_draculaView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_draculaView.activeHold.id))
                {
                    _holdChannelId = _draculaView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_draculaView.activeHold.nodeId))
                {
                    _holdNodeId = _draculaView.activeHold.nodeId;
                }
                if (string.Equals(_draculaView.activeHold.kind, "crucifix", StringComparison.OrdinalIgnoreCase))
                {
                    _holdActionKind = DraculaActionKind.BeginCrucifixHold;
                }
                else if (string.Equals(_draculaView.activeHold.kind, "garlic", StringComparison.OrdinalIgnoreCase))
                {
                    _holdActionKind = DraculaActionKind.PlaceGarlic;
                }
            }
            else if (_holdServerSeen || _finishSent)
            {
                ClearHoldState();
            }
        }

        // =================================================================== update & hold loop

        private void Update()
        {
            if (!IsDraculaActive())
            {
                if (_holding) ClearHoldState();
                _fallbackStillSeconds = 0f;
                HideHud();
                return;
            }

            float now = Time.realtimeSinceStartup;
            float dt = Time.unscaledDeltaTime;
            bool gated = IsActionsGated();
            bool strikeOnCooldown = now < _strikeReadyAt;

            if (gated != _lastGated || strikeOnCooldown != _lastStrikeCooldown || handsFreeMode != _lastHandsFreeMode)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
                _uiDirty = true;
            }

            if (handsFreeMode)
            {
                TickHandsFree(now, dt, gated);
            }
            else if (_holding)
            {
                TickActiveHold(now, gated);
            }

            if (_uiDirty)
            {
                RefreshHud(now, gated);
            }
        }

        private void TickHandsFree(float now, float dt, bool gated)
        {
            string curNode = _draculaView != null ? _draculaView.myNodeId : null;
            if (gated || _draculaView.downed || string.IsNullOrEmpty(curNode) ||
                !string.Equals(curNode, _lastStillNodeId, StringComparison.Ordinal))
            {
                _lastStillNodeId = curNode;
                _fallbackStillSeconds = 0f;
            }
            else
            {
                _fallbackStillSeconds += dt;
            }

            bool isStill;
            float stillnessSeconds;
            if (handsFreeController != null)
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                isStill = motion.IsStill;
                stillnessSeconds = motion.StillnessSeconds;
            }
            else
            {
                isStill = true;
                stillnessSeconds = _fallbackStillSeconds;
            }

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            DraculaHandsFreeDecision step = DraculaMirrorLogic.EvaluateDraculaHandsFreeStep(
                _draculaView,
                gated,
                isStopped,
                isStill,
                stillnessSeconds,
                _holding,
                _holdActionKind,
                _holdChannelId,
                _holdNodeId,
                elapsed,
                _nextAckAt,
                now,
                _finishSent,
                _finishRetryAfter,
                holdDurationSeconds,
                _nextBeginRetryAt,
                _nextPickupRetryAt,
                handsFreeStillnessSeconds);

            float backoff = Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
            switch (step.action)
            {
                case DraculaHandsFreeAction.PickupItem:
                    _nextPickupRetryAt = now + backoff;
                    if (client != null && client.PickupItem(step.itemId))
                    {
                        _uiDirty = true;
                    }
                    break;

                case DraculaHandsFreeAction.BeginPlaceGarlic:
                    _nextBeginRetryAt = now + backoff;
                    if (client != null && client.PlaceGarlic(step.nodeId, step.itemId))
                    {
                        BeginLocalHold(DraculaActionKind.PlaceGarlic, null, serverSeen: false, viaTouch: false, now, step.nodeId);
                        _uiDirty = true;
                    }
                    break;

                case DraculaHandsFreeAction.BeginCrucifixHold:
                    _nextBeginRetryAt = now + backoff;
                    if (client != null && client.BeginCrucifixHold(step.itemId))
                    {
                        BeginLocalHold(DraculaActionKind.BeginCrucifixHold, null, serverSeen: false, viaTouch: false, now, step.nodeId);
                        _uiDirty = true;
                    }
                    break;

                case DraculaHandsFreeAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case DraculaHandsFreeAction.FinishGarlic:
                    _finishSent = true;
                    if (client != null) client.FinishGarlic(step.channelId);
                    break;

                case DraculaHandsFreeAction.FinishCrucifixHold:
                    _finishSent = true;
                    if (client != null) client.FinishCrucifixHold(step.channelId);
                    break;

                case DraculaHandsFreeAction.CancelHold:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _nextBeginRetryAt = now + backoff;
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _nextBeginRetryAt = now + backoff;
                _uiDirty = true;
            }

            UpdateHandsFreeProgressBar(step.progress01);
        }

        private void TickActiveHold(float now, bool gated)
        {
            if (gated || _draculaView.downed)
            {
                CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);
            float duration = Mathf.Max(0.25f, holdDurationSeconds);

            // Heartbeat HoldAck every 500ms while held; only advance timer once an ack is actually sent.
            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            bool serverRemainingDone = _draculaView.activeHold != null && _draculaView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    if (_holdActionKind == DraculaActionKind.PlaceGarlic)
                    {
                        client.FinishGarlic(_holdChannelId);
                    }
                    else if (_holdActionKind == DraculaActionKind.BeginCrucifixHold)
                    {
                        client.FinishCrucifixHold(_holdChannelId);
                    }
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _draculaView.activeHold != null
                ? Mathf.Clamp01(1f - (_draculaView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            if (_actionButtonLabel != null)
            {
                float rem = Mathf.Max(0f, duration * (1f - progress));
                string prefix = _holdActionKind == DraculaActionKind.BeginCrucifixHold ? "HOLD CRUCIFIX" : "HOLD GARLIC WARD";
                _actionButtonLabel.text = _finishSent ? prefix + " (FINISHING...)" : string.Format("{0} ({1:0.0}s)", prefix, rem);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsDraculaActive())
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
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f); // <= 0.5 Hz gentle pulse

            UpdateWardRings(frozen, pulse);
            UpdateMirrorFrame(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & input handlers

        private bool IsDraculaActive()
        {
            return client != null && client.View != null && client.View.IsDraculaHaunt &&
                   _draculaView != null && _draculaView.IsDracula;
        }

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || tracker == null || !tracker.IsActive) return false;
            RoomGameLocation loc = tracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool IsActionsGated()
        {
            return client == null || !client.IsJoined || client.ActionsPaused || client.Stopped || client.HostPaused ||
                   client.LocalTracking != HauntTracking.Tracking || LocalizationLost();
        }

        private void OnActionPointerDown()
        {
            _touchPointerDown = true;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            if (handsFreeMode || !IsDraculaActive() || IsActionsGated() || _holding) return;

            DraculaActionRecommendation rec = DraculaMirrorLogic.ResolvePrimaryAction(_draculaView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == DraculaActionKind.PlaceGarlic)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.PlaceGarlic(rec.nodeId, rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(DraculaActionKind.PlaceGarlic, null, serverSeen: false, viaTouch: true, now, rec.nodeId);
            }
            else if (rec.kind == DraculaActionKind.BeginCrucifixHold)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginCrucifixHold(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(DraculaActionKind.BeginCrucifixHold, null, serverSeen: false, viaTouch: true, now, rec.nodeId);
            }
            else if (rec.kind == DraculaActionKind.ContinueHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                DraculaActionKind mapped = string.Equals(rec.holdKind, "crucifix", StringComparison.OrdinalIgnoreCase)
                    ? DraculaActionKind.BeginCrucifixHold
                    : DraculaActionKind.PlaceGarlic;
                _pointerDownStartedHold = true;
                BeginLocalHold(mapped, rec.channelId, serverSeen: true, viaTouch: true, now, rec.nodeId);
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
                // Always suppress the same-release onClick even if the server already finished or errored the hold.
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
            if (handsFreeMode || _holding || Time.frameCount == _holdReleaseFrame) return;
            if (!IsDraculaActive() || IsActionsGated()) return;

            DraculaActionRecommendation rec = DraculaMirrorLogic.ResolvePrimaryAction(_draculaView, actionsGated: false);
            if (rec.requiresHold || rec.kind == DraculaActionKind.None) return;

            switch (rec.kind)
            {
                case DraculaActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case DraculaActionKind.ApplyHolyWater:
                    client.ApplyHolyWater(rec.itemId);
                    break;
                case DraculaActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(DraculaActionKind actionKind, string channelId, bool serverSeen, bool viaTouch, float now, string holdNodeId = null)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
            _holdActionKind = actionKind;
            _holdNodeId = holdNodeId;
            _holdChannelId = channelId;
            _holdServerSeen = serverSeen;
            _finishSent = false;
            _holdStartedAt = now;
            _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressFinishSent = false;
            _lastHandsFreeFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(DraculaHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            DraculaActionKind mapped = string.Equals(adopted.kind, "crucifix", StringComparison.OrdinalIgnoreCase)
                ? DraculaActionKind.BeginCrucifixHold
                : DraculaActionKind.PlaceGarlic;
            float dur = Mathf.Max(0.25f, holdDurationSeconds);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(mapped, adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.nodeId);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _draculaView != null && _draculaView.activeHold != null)
            {
                channel = _draculaView.activeHold.id;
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
            _holdActionKind = DraculaActionKind.None;
            _holdNodeId = null;
            _holdChannelId = null;
            _holdServerSeen = false;
            _finishSent = false;
            _holdStartedAt = 0f;
            _nextAckAt = 0f;
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressFinishSent = false;
            _lastHandsFreeFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("DraculaMirrorHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController rows at y 0.015..0.31, status at y 0.80..0.85, and REC HUD at y > 0.90; BreatherShopController panels are hidden in Dracula mode).
            var rootGo = new GameObject("DraculaHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: status banner (non-raycast)
            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            var bannerImg = bannerBgGo.AddComponent<Image>();
            bannerImg.color = BannerBgColor;
            bannerImg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.56f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 28, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 18;
            _bannerText.resizeTextMaxSize = 28;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            // Hands-free non-interactive auto-hold progress strip (shown only during active auto-hold in handsFreeMode)
            var progGo = new GameObject("HandsFreeDraculaProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.50f);
            _handsFreeProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _handsFreeProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_handsFreeProgressFill, 0f, 0f, 0f, 1f);

            _handsFreeProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _handsFreeProgressText.resizeTextForBestFit = true;
            _handsFreeProgressText.resizeTextMinSize = 15;
            _handsFreeProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_handsFreeProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Bottom strip: single context action / 2s hold button (touch fallback when handsFreeMode == false)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "DraculaActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.52f);
            _actionButtonBg = _actionButton.GetComponent<Image>();
            _actionButtonLabel = _actionButton.GetComponentInChildren<Text>(true);
            if (_actionButtonLabel != null)
            {
                _actionButtonLabel.fontSize = 30;
                _actionButtonLabel.resizeTextForBestFit = true;
                _actionButtonLabel.resizeTextMinSize = 18;
                _actionButtonLabel.resizeTextMaxSize = 30;
            }

            _holdBar = B4Ui.AddHoldBar(_actionButton);
            var holdDetector = _actionButton.gameObject.AddComponent<B4HoldButton>();
            holdDetector.Pressed += OnActionPointerDown;
            holdDetector.Released += OnActionPointerUp;
            _actionButton.onClick.AddListener(OnActionClicked);

            HideHud();
        }

        private void HideHud()
        {
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        private void UpdateHandsFreeProgressBar(float progress01)
        {
            if (_handsFreeProgressRoot == null) return;
            bool showBar = handsFreeMode && _holding;
            if (_handsFreeProgressRoot.activeSelf != showBar)
            {
                _handsFreeProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressFinishSent = false;
                _lastHandsFreeFill = -1f;
                return;
            }

            float fill = Mathf.Clamp01(progress01);
            if (_handsFreeProgressFill != null && Mathf.Abs(fill - _lastHandsFreeFill) > 0.005f)
            {
                _lastHandsFreeFill = fill;
                _handsFreeProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            float dur = Mathf.Max(0.25f, holdDurationSeconds);
            int tenths = _finishSent ? -1 : Mathf.RoundToInt(Mathf.Max(0f, dur * (1f - fill)) * 10f);
            if (_handsFreeProgressText != null && (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                string prefix = _holdActionKind == DraculaActionKind.BeginCrucifixHold
                    ? "AUTO-CRUCIFIX BANISH"
                    : "AUTO-HANG GARLIC WARD";
                _handsFreeProgressText.text = _finishSent
                    ? prefix + " (FINISHING...)"
                    : string.Format("{0} ({1:0.0}s) — HOLD STILL", prefix, tenths * 0.1f);
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsDraculaActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerText != null)
            {
                string banner = DraculaMirrorLogic.FormatStatusBanner(_draculaView);
                if (gated && !string.IsNullOrEmpty(client.PauseReason))
                {
                    banner = client.PauseReason + " | " + banner;
                }
                _bannerText.text = banner;
            }

            _currentRec = DraculaMirrorLogic.ResolvePrimaryAction(_draculaView, gated);
            bool showButton = !handsFreeMode && (_holding || _currentRec.kind != DraculaActionKind.None);

            if (_actionButton != null)
            {
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    bool strikeCoolingDown = !_holding && _currentRec.kind == DraculaActionKind.StrikeEnemy && now < _strikeReadyAt;
                    _actionButton.interactable = !gated && !strikeCoolingDown;

                    if (_actionButtonBg != null)
                    {
                        _actionButtonBg.color = ResolveActionColor(_holding ? _holdActionKind : _currentRec.kind);
                    }

                    if (!_holding && _actionButtonLabel != null)
                    {
                        _actionButtonLabel.text = strikeCoolingDown ? "STRIKE (COOLING...)" : _currentRec.label;
                        SetHoldBar(0f);
                    }
                }
            }

            if (!handsFreeMode && _handsFreeProgressRoot != null && _handsFreeProgressRoot.activeSelf)
            {
                _handsFreeProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(DraculaActionKind kind)
        {
            switch (kind)
            {
                case DraculaActionKind.PickupItem: return PickupBtnColor;
                case DraculaActionKind.PlaceGarlic: return GarlicBtnColor;
                case DraculaActionKind.ApplyHolyWater: return HolyWaterBtnColor;
                case DraculaActionKind.BeginCrucifixHold: return CrucifixBtnColor;
                case DraculaActionKind.ContinueHold: return HoldActiveBtnColor;
                case DraculaActionKind.StrikeEnemy: return StrikeBtnColor;
                default: return PickupBtnColor;
            }
        }

        private void SetHoldBar(float progress)
        {
            if (_holdBar == null) return;
            _holdBar.anchorMax = new Vector2(Mathf.Clamp01(progress), 1f);
        }

        // =================================================================== AR world rendering

        private bool ComputeShowAr()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (client == null || !client.IsJoined || !IsDraculaActive())
            {
                return false;
            }
            if (_location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment)
            {
                return false;
            }
            if (client.LocalTracking == HauntTracking.Lost)
            {
                return false;
            }
            if (!_location.IsRoomLocationValid)
            {
                return false;
            }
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

        private void UpdateWardRings(bool frozen, float pulse)
        {
            IList<string> wardNodes = _draculaView.requiredWardNodes != null && _draculaView.requiredWardNodes.Count > 0
                ? (IList<string>)_draculaView.requiredWardNodes
                : DraculaMirrorLogic.DefaultWardNodes;

            for (int i = 0; i < _wardRingList.Count; i++)
            {
                SetWardShown(_wardRingList[i], false);
            }

            if (!_lastActivePlay) return;

            for (int i = 0; i < wardNodes.Count; i++)
            {
                string nodeId = wardNodes[i];
                if (string.IsNullOrEmpty(nodeId)) continue;
                if (!_nodeRoom.TryGetValue(nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    continue;
                }

                WardRingVisual ring = GetOrCreateWardRing(nodeId);
                worldPos.y += groundYOffset;
                ring.root.position = worldPos;

                bool placed = _placedWardSet.Contains(nodeId);
                Color col = placed ? wardPlacedColor : wardPendingColor;
                float alpha = placed
                    ? Mathf.Clamp(col.a, 0.35f, 0.88f)
                    : Mathf.Clamp(0.38f + 0.30f * (frozen ? 0.5f : pulse), 0.25f, 0.78f);
                ApplyColor(ring.mat, col, alpha);
                SetWardShown(ring, true);
            }
        }

        private void UpdateMirrorFrame(bool frozen, float pulse)
        {
            string mirrorNode = string.IsNullOrEmpty(_draculaView.mirrorNodeId)
                ? DraculaMirrorLogic.DefaultMirrorNodeId
                : _draculaView.mirrorNodeId;

            if (!_lastActivePlay ||
                !_nodeRoom.TryGetValue(mirrorNode, out Vector3 roomPos) ||
                !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
            {
                SetMirrorShown(false);
                return;
            }

            EnsureMirrorFrame();
            worldPos.y += groundYOffset;
            _mirrorFrame.root.position = worldPos;

            Color frameCol;
            float frameAlpha;
            float sheenAlpha;
            if (_draculaView.crucifixConfirmed)
            {
                frameCol = mirrorGoldColor;
                frameAlpha = Mathf.Clamp(0.76f + 0.14f * (frozen ? 0.5f : pulse), 0.50f, 0.92f);
                sheenAlpha = 0.36f;
            }
            else if (_draculaView.holyWaterApplied)
            {
                frameCol = mirrorCyanColor;
                frameAlpha = Mathf.Clamp(0.58f + 0.26f * (frozen ? 0.5f : pulse), 0.40f, 0.88f);
                sheenAlpha = 0.26f + 0.14f * (frozen ? 0.5f : pulse);
            }
            else
            {
                frameCol = mirrorSilverColor;
                frameAlpha = Mathf.Clamp(frameCol.a, 0.35f, 0.70f);
                sheenAlpha = 0.16f;
            }

            ApplyColor(_mirrorFrame.frameMat, frameCol, frameAlpha);
            ApplyColor(_mirrorFrame.sheenMat, frameCol, sheenAlpha);
            SetMirrorShown(true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                EnemySlot slot = _enemySlots[i];
                if (!slot.active || !_lastActivePlay || string.IsNullOrEmpty(slot.nodeId) ||
                    !_nodeRoom.TryGetValue(slot.nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetEnemyShown(slot, false);
                    continue;
                }

                worldPos.y += groundYOffset;
                bool isBatSwarm = slot.kind != null && slot.kind.IndexOf("bat", StringComparison.OrdinalIgnoreCase) >= 0;
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.28f + 0.06f * slot.slotIndex;
                float baseHeight = isBatSwarm ? 0.48f : 0.04f;
                float hover = (isBatSwarm ? 0.08f : 0.03f) * Mathf.Sin(_animT * (isBatSwarm ? 2.4f : 1.6f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isBatSwarm ? batSwarmColor : thrallColor);
                float targetAlpha = slot.strikable
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.25f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.25f, 0.85f);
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
                _arRoot = new GameObject("HauntDraculaArRoot").transform;
            }
        }

        private WardRingVisual GetOrCreateWardRing(string nodeId)
        {
            if (_wardRings.TryGetValue(nodeId, out WardRingVisual existing))
            {
                return existing;
            }

            EnsureArRoot();
            var rootGo = new GameObject("GarlicWardRing_" + nodeId);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = wardPendingColor;
            initCol.a = Mathf.Min(initCol.a, 0.65f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            // Hollow octagonal ring made of thin transparent edge segments (never an opaque floor slab).
            const float radius = 0.42f;
            float segLen = 2f * radius * Mathf.Tan(Mathf.PI / WardRingSegments) * 0.86f;
            for (int s = 0; s < WardRingSegments; s++)
            {
                float angle = (s * Mathf.PI * 2f) / WardRingSegments;
                GameObject seg = CreateNoColliderPrimitive(PrimitiveType.Cube, "Seg_" + s, rootGo.transform);
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.06f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.035f, 0.03f, segLen);
                ConfigureRenderer(seg, mat);
            }

            rootGo.SetActive(false);
            var visual = new WardRingVisual
            {
                nodeId = nodeId,
                root = rootGo.transform,
                mat = mat,
                shown = false
            };
            _wardRings[nodeId] = visual;
            _wardRingList.Add(visual);
            return visual;
        }

        private void EnsureMirrorFrame()
        {
            if (_mirrorFrame != null) return;

            EnsureArRoot();
            var rootGo = new GameObject("DraculaMirrorFrame");
            rootGo.transform.SetParent(_arRoot, false);

            Color initFrame = mirrorSilverColor;
            initFrame.a = Mathf.Min(initFrame.a, 0.65f);
            Material frameMat = OcclusionMaterialGenerator.CreateUnlit(initFrame);
            if (frameMat != null) _materials.Add(frameMat);

            Color initSheen = mirrorSilverColor;
            initSheen.a = 0.18f;
            Material sheenMat = OcclusionMaterialGenerator.CreateUnlit(initSheen);
            if (sheenMat != null) _materials.Add(sheenMat);

            // Upright hollow mirror frame (4 slim border bars + translucent mirror sheen)
            const float halfW = 0.42f;
            const float bottomY = 0.14f;
            const float height = 1.36f;
            const float bar = 0.055f;
            float midY = bottomY + height * 0.5f;

            GameObject leftBar = CreateNoColliderPrimitive(PrimitiveType.Cube, "FrameLeft", rootGo.transform);
            leftBar.transform.localPosition = new Vector3(-halfW, midY, 0f);
            leftBar.transform.localScale = new Vector3(bar, height, bar);
            ConfigureRenderer(leftBar, frameMat);

            GameObject rightBar = CreateNoColliderPrimitive(PrimitiveType.Cube, "FrameRight", rootGo.transform);
            rightBar.transform.localPosition = new Vector3(halfW, midY, 0f);
            rightBar.transform.localScale = new Vector3(bar, height, bar);
            ConfigureRenderer(rightBar, frameMat);

            GameObject topBar = CreateNoColliderPrimitive(PrimitiveType.Cube, "FrameTop", rootGo.transform);
            topBar.transform.localPosition = new Vector3(0f, bottomY + height, 0f);
            topBar.transform.localScale = new Vector3(halfW * 2f + bar, bar, bar);
            ConfigureRenderer(topBar, frameMat);

            GameObject bottomBar = CreateNoColliderPrimitive(PrimitiveType.Cube, "FrameBottom", rootGo.transform);
            bottomBar.transform.localPosition = new Vector3(0f, bottomY, 0f);
            bottomBar.transform.localScale = new Vector3(halfW * 2f + bar, bar, bar);
            ConfigureRenderer(bottomBar, frameMat);

            GameObject sheen = CreateNoColliderPrimitive(PrimitiveType.Cube, "MirrorSheen", rootGo.transform);
            sheen.transform.localPosition = new Vector3(0f, midY, 0f);
            sheen.transform.localScale = new Vector3(halfW * 2f - bar, height - bar, 0.01f);
            ConfigureRenderer(sheen, sheenMat);

            rootGo.SetActive(false);
            _mirrorFrame = new MirrorFrameVisual
            {
                root = rootGo.transform,
                frameMat = frameMat,
                sheenMat = sheenMat,
                shown = false
            };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("DraculaEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Capsule, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.34f, 0.50f, 0.34f);
            mesh.transform.localPosition = new Vector3(0f, 0.50f, 0f);

            Color initCol = thrallColor;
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
                // Never leave Unity's default opaque white material visible in AR.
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

        private static void SetWardShown(WardRingVisual ring, bool shown)
        {
            if (ring == null || ring.shown == shown) return;
            ring.shown = shown;
            if (ring.root != null) ring.root.gameObject.SetActive(shown);
        }

        private void SetMirrorShown(bool shown)
        {
            if (_mirrorFrame == null || _mirrorFrame.shown == shown) return;
            _mirrorFrame.shown = shown;
            if (_mirrorFrame.root != null) _mirrorFrame.root.gameObject.SetActive(shown);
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
            for (int i = 0; i < _wardRingList.Count; i++)
            {
                SetWardShown(_wardRingList[i], false);
            }
            SetMirrorShown(false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
