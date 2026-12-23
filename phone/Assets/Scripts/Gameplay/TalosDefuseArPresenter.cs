using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Talos H10-01 <c>items</c>.</summary>
    [Serializable]
    public sealed class TalosItemState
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

        public TalosItemState() { }

        public TalosItemState(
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

    /// <summary>Parsed snapshot enemy entry (Scout Drone or Shock Drone) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class TalosEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public TalosEnemyState() { }

        public TalosEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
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
    public sealed class TalosHoldState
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

        public TalosHoldState() { }

        public TalosHoldState(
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

    /// <summary>Parsed boss state from <c>haunt.boss</c>.</summary>
    [Serializable]
    public sealed class TalosBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public bool empShutdown;
        public int empRemainingMs;
        public bool defuseAvailable;
        public string defuseNodeId = TalosDefuseLogic.DefaultDefuseNodeId;
        public string ankleNodeId = TalosDefuseLogic.DefaultAnkleNodeId;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Talos H10-01 Defuse state.</summary>
    [Serializable]
    public sealed class TalosDefuseView
    {
        public string scenarioId = "minotaur";
        public bool IsTalos => string.Equals(scenarioId, TalosDefuseLogic.TalosScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public TalosBossState boss = new TalosBossState();
        public TalosHoldState activeHold;
        public bool defuseInProgressByOther;
        public List<TalosHoldState> holds = new List<TalosHoldState>();
        public List<TalosItemState> items = new List<TalosItemState>();
        public List<string> inventory = new List<string>();
        public List<TalosEnemyState> enemies = new List<TalosEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for the Talos Defuse HUD button.</summary>
    public enum TalosActionKind
    {
        None,
        ContinueDefuseHold,
        PickupItem,
        BeginDefuse,
        UseEmp,
        StrikeAnkle,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for the Talos Defuse HUD.</summary>
    [Serializable]
    public sealed class TalosActionRecommendation
    {
        public TalosActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static TalosActionRecommendation None()
        {
            return new TalosActionRecommendation { kind = TalosActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free IMU Slash command for Talos H10-01 (Drone strike or Ankle strike).</summary>
    public enum TalosSlashKind
    {
        None,
        StrikeEnemy,
        StrikeAnkle
    }

    [Serializable]
    public struct TalosSlashCommand
    {
        public TalosSlashKind kind;
        public string targetId;
        public string itemId;
    }

    /// <summary>Deterministic step action for Talos hands-free proximity + stillness auto-pickup and 5s auto-defuse.</summary>
    public enum TalosHandsFreeAction
    {
        None,
        PickupItem,
        BeginDefuse,
        SendHoldAck,
        FinishDefuse,
        CancelDefuse
    }

    /// <summary>Pure-C# step evaluation result for Talos hands-free interactions.</summary>
    [Serializable]
    public struct TalosHandsFreeDecision
    {
        public TalosHandsFreeAction action;
        public string itemId;
        public string nodeId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, context-action resolution, hands-free step evaluation, and status banner formatting for Talos H10-01 Defuse
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class TalosDefuseLogic
    {
        public const string TalosScenarioId = "H10-01.talos";
        public const string DefuseOutcomeWon = "TALOS_DEFUSED";
        public const string DefaultDefuseNodeId = "spine";
        public const string DefaultAnkleNodeId = "tribute-door";
        public const int EmpSanityCost = 10;
        public const int EmpCooldownMs = 20000;
        public const int EmpShutdownMs = 10000;
        public const int DefuseDurationMs = 5000;
        public const float DefaultDefuseDurationSeconds = 5.0f;
        public const float DefaultHoldAckIntervalSeconds = 0.5f;
        public const float DefaultSteadyStillnessSeconds = 0.6f;
        public const float DefaultRetryBackoffSeconds = 1.0f;
        public const int HoldLeaseMs = 1500;

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="TalosDefuseView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static TalosDefuseView Parse(JObject snap)
        {
            var view = new TalosDefuseView();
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
                    TalosHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var bossObj = hauntObj["boss"] as JObject;
                if (bossObj != null)
                {
                    view.boss.hp = Math.Max(0, SafeInt(bossObj["hp"], 0));
                    view.boss.maxHp = Math.Max(0, SafeInt(bossObj["maxHp"], 0));
                    view.boss.suppressed = SafeBool(bossObj["suppressed"], false);
                    view.boss.suppressedRemainingMs = Math.Max(0, SafeInt(bossObj["suppressedRemainingMs"], 0));
                    view.boss.empShutdown = SafeBool(bossObj["empShutdown"], false);
                    view.boss.empRemainingMs = Math.Max(0, SafeInt(bossObj["empRemainingMs"], 0));
                    view.boss.defuseAvailable = SafeBool(bossObj["defuseAvailable"], false);

                    string dNode = SafeString(bossObj["defuseNodeId"]);
                    view.boss.defuseNodeId = string.IsNullOrEmpty(dNode) ? DefaultDefuseNodeId : dNode;
                    string aNode = SafeString(bossObj["ankleNodeId"]);
                    view.boss.ankleNodeId = string.IsNullOrEmpty(aNode) ? DefaultAnkleNodeId : aNode;

                    view.boss.outcome = SafeString(bossObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    TalosHoldState h = view.holds[i];
                    if (h == null || !string.Equals(h.kind, "defuse", StringComparison.OrdinalIgnoreCase)) continue;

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
                        view.defuseInProgressByOther = true;
                        break;
                    }
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>
        /// Resolves the highest-priority valid Talos Defuse context action for the local player.
        /// Matches <c>talos-haunt.js</c> rules: 5s continuous defuse hold at <c>spine</c>,
        /// D261 EMP Disruptor (10 sanity / 20s cooldown / 10s shutdown), ankle strike at <c>tribute-door</c>
        /// (with optional Arc Wrench bonus), item pickups, and drone strikes.
        /// </summary>
        public static TalosActionRecommendation ResolvePrimaryAction(TalosDefuseView view, bool actionsGated)
        {
            if (view == null || !view.IsTalos || view.downed || actionsGated)
            {
                return TalosActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return TalosActionRecommendation.None();
            }

            TalosBossState boss = view.boss;
            string defuseNode = (boss != null && !string.IsNullOrEmpty(boss.defuseNodeId))
                ? boss.defuseNodeId
                : DefaultDefuseNodeId;
            string ankleNode = (boss != null && !string.IsNullOrEmpty(boss.ankleNodeId))
                ? boss.ankleNodeId
                : DefaultAnkleNodeId;

            // 1. Continue an active 5s defuse hold channel
            if (view.activeHold != null)
            {
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                return new TalosActionRecommendation
                {
                    kind = TalosActionKind.ContinueDefuseHold,
                    label = string.Format("HOLD DEFUSE TALOS ({0:0.0}s)", remSec),
                    itemId = view.activeHold.itemId,
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? defuseNode : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = string.IsNullOrEmpty(view.activeHold.kind) ? "defuse" : view.activeHold.kind,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up a STAGED item at our current node (DEFUSE_KIT > D261 > WRENCH)
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId))
            {
                TalosItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    string itemName = !string.IsNullOrEmpty(staged.label)
                        ? staged.label.ToUpperInvariant()
                        : staged.id.ToUpperInvariant();
                    return new TalosActionRecommendation
                    {
                        kind = TalosActionKind.PickupItem,
                        label = "PICK UP: " + itemName,
                        itemId = staged.id,
                        nodeId = view.myNodeId,
                        requiresHold = false
                    };
                }
            }

            bool isR3 = string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool defuseAvailable = boss != null && boss.defuseAvailable;
            bool suppressed = boss != null && boss.suppressed;

            // 3. R3: Begin 5s Defuse hold at spine when Talos is suppressed or under EMP shutdown
            if (isR3 &&
                defuseAvailable &&
                !view.defuseInProgressByOther &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, defuseNode, StringComparison.Ordinal))
            {
                TalosItemState defuseKit = FindCarriedDefuseKit(view);
                if (defuseKit != null)
                {
                    return new TalosActionRecommendation
                    {
                        kind = TalosActionKind.BeginDefuse,
                        label = "HOLD 5s: DEFUSE TALOS",
                        itemId = defuseKit.id,
                        nodeId = defuseNode,
                        holdKind = "defuse",
                        remainingMs = DefuseDurationMs,
                        requiresHold = true
                    };
                }
            }

            // 4. R3: Fire D261 EMP Disruptor when Talos is not yet defusable
            if (isR3 && !defuseAvailable)
            {
                TalosItemState emp = FindCarriedReadyEmp(view);
                if (emp != null)
                {
                    return new TalosActionRecommendation
                    {
                        kind = TalosActionKind.UseEmp,
                        label = "FIRE EMP (10s SHUTDOWN)",
                        itemId = emp.id,
                        nodeId = view.myNodeId,
                        requiresHold = false
                    };
                }
            }

            // 5. R3: Strike Talos ankle at tribute-door when not suppressed (with optional Arc Wrench)
            if (isR3 &&
                !suppressed &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, ankleNode, StringComparison.Ordinal))
            {
                TalosItemState wrench = FindCarriedUsableWrench(view);
                if (wrench != null)
                {
                    return new TalosActionRecommendation
                    {
                        kind = TalosActionKind.StrikeAnkle,
                        label = "WRENCH ANKLE STRIKE",
                        itemId = wrench.id,
                        nodeId = ankleNode,
                        requiresHold = false
                    };
                }

                return new TalosActionRecommendation
                {
                    kind = TalosActionKind.StrikeAnkle,
                    label = "STRIKE ANKLE",
                    itemId = null,
                    nodeId = ankleNode,
                    requiresHold = false
                };
            }

            // 6. R1 / R2 / R3: Strike an in-range Scout or Shock Drone
            if (IsRoundPhase(phase) && view.strikeTargets != null && view.strikeTargets.Count > 0)
            {
                string targetId = FirstNonEmpty(view.strikeTargets);
                if (!string.IsNullOrEmpty(targetId))
                {
                    return new TalosActionRecommendation
                    {
                        kind = TalosActionKind.StrikeEnemy,
                        label = "STRIKE DRONE",
                        targetId = targetId,
                        requiresHold = false
                    };
                }
            }

            return TalosActionRecommendation.None();
        }

        /// <summary>Formats a concise player/operator phase banner for the Talos Defuse HUD.</summary>
        public static string FormatStatusBanner(TalosDefuseView view)
        {
            if (view == null || !view.IsTalos) return "";

            string phase = view.phase ?? "";
            string outcome = view.boss != null ? (view.boss.outcome ?? "") : "";
            if (string.Equals(outcome, DefuseOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase))
            {
                return "TALOS DEFUSED — FACILITY SAVED";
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
                return "TALOS DEFUSE - WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER DEFUSE KIT, EMP & ARC WRENCH";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR SCOUT DRONES (" + alive + " LEFT)"
                    : "R1: CLEAR SCOUT DRONES";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & COLLECT GEAR";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R2: CLEAR SHOCK DRONES (" + alive + " LEFT)"
                    : "R2: SURVIVE TALOS PROWL";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR TALOS FINALE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                TalosBossState boss = view.boss;
                int hp = boss != null ? boss.hp : 0;
                int maxHp = boss != null ? boss.maxHp : 0;
                string hpText = maxHp > 0
                    ? "TALOS " + hp + "/" + maxHp + " HP"
                    : "TALOS " + hp + " HP";

                if (boss != null && boss.defuseAvailable)
                {
                    string statusTag;
                    if (boss.suppressed && boss.empShutdown) statusTag = "SUPPRESSED & EMP SHUTDOWN";
                    else if (boss.empShutdown) statusTag = "EMP SHUTDOWN";
                    else if (boss.suppressed) statusTag = "SUPPRESSED";
                    else statusTag = "VULNERABLE";

                    string suffix = view.defuseInProgressByOther ? " (TEAMMATE DEFUSING)" : "";
                    return "R3: " + hpText + " | " + statusTag + " — DEFUSE AT SPINE" + suffix;
                }

                return "R3: " + hpText + " — STRIKE ANKLE OR FIRE EMP";
            }

            return string.IsNullOrEmpty(phase) ? "" : "TALOS: " + phase.ToUpperInvariant();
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

        public static bool IsDefused(TalosDefuseView view)
        {
            if (view == null) return false;
            string outcome = view.boss != null ? (view.boss.outcome ?? "") : "";
            return string.Equals(outcome, DefuseOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Resolves hands-free IMU Slash command for Talos H10-01:
        /// - Strikes nearest target in <c>strikeTargets</c> (Scout Drone / Shock Drone)
        /// - Or triggers <c>StrikeAnkle</c> (with optional Arc Wrench) when in R3 at <c>ankleNodeId</c> and Talos is NOT suppressed.
        /// </summary>
        public static bool ResolveHandsFreeSlashAction(TalosDefuseView view, bool actionsGated, out TalosSlashCommand command)
        {
            command = default(TalosSlashCommand);
            if (view == null || !view.IsTalos || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsDefused(view)) return false;

            string droneTargetId = SelectNearestStrikeTarget(view);
            if (!string.IsNullOrEmpty(droneTargetId))
            {
                command = new TalosSlashCommand
                {
                    kind = TalosSlashKind.StrikeEnemy,
                    targetId = droneTargetId
                };
                return true;
            }

            bool isR3 = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool suppressed = view.boss != null && view.boss.suppressed;
            string ankleNode = (view.boss != null && !string.IsNullOrEmpty(view.boss.ankleNodeId))
                ? view.boss.ankleNodeId
                : DefaultAnkleNodeId;

            if (isR3 && !suppressed &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, ankleNode, StringComparison.Ordinal))
            {
                TalosItemState wrench = FindCarriedUsableWrench(view);
                command = new TalosSlashCommand
                {
                    kind = TalosSlashKind.StrikeAnkle,
                    itemId = wrench != null ? wrench.id : null
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Checks whether D261 EMP Disruptor can be fired via Poke or Volume Up:
        /// requires R3, carrying ready <c>D261</c>, Talos NOT already EMP-shutdown/suppressed, and sanity &gt;= 10.
        /// </summary>
        public static bool CanUseEmp(TalosDefuseView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsTalos || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) || IsDefused(view)) return false;
            if (view.boss != null && (view.boss.empShutdown || view.boss.suppressed || view.boss.defuseAvailable)) return false;
            if (view.sanity < EmpSanityCost) return false;

            TalosItemState emp = FindCarriedReadyEmp(view);
            if (emp == null) return false;
            itemId = emp.id;
            return true;
        }

        /// <summary>
        /// Checks whether an active server-owned defuse hold in <paramref name="view"/> should be adopted locally.
        /// </summary>
        public static bool CanAdoptServerHold(
            TalosDefuseView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out TalosHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsTalos || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!string.Equals(view.activeHold.kind, "defuse", StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a begin-defuse hold attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_DEFUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "TALOS_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                   string.Equals(code, "DEFUSE_IN_PROGRESS", StringComparison.Ordinal) ||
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
        /// Pure-C# deterministic step evaluation for Talos hands-free proximity + stillness auto-pickup and 5s auto-defuse:
        /// - Auto-picks up staged items on steady dwell (&gt;= 0.6s)
        /// - At <c>defuseNodeId</c> (<c>spine</c>) in R3 when <c>defuseAvailable &amp;&amp; !defuseInProgressByOther</c>,
        ///   auto-starts <c>BeginDefuse</c> -&gt; <c>HoldAck</c> -&gt; <c>FinishDefuse</c> (5s), auto-cancelling on walk-away / gating
        ///   (never sending server cancel on ALL-STOP).
        /// </summary>
        public static TalosHandsFreeDecision EvaluateTalosHandsFreeStep(
            TalosDefuseView view,
            bool actionsGated,
            bool isStopped,
            bool isStill,
            float stillnessSeconds,
            bool currentlyHolding,
            string activeChannelId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float defuseDurationSec = DefaultDefuseDurationSeconds,
            float nextBeginRetryAt = 0f,
            float nextPickupRetryAt = 0f,
            float requiredStillnessSec = DefaultSteadyStillnessSeconds)
        {
            var decision = new TalosHandsFreeDecision
            {
                action = TalosHandsFreeAction.None,
                channelId = activeChannelId
            };

            if (view == null || !view.IsTalos)
            {
                if (currentlyHolding)
                {
                    decision.action = TalosHandsFreeAction.CancelDefuse;
                    decision.sendServerCancel = !finishSent && !isStopped && !string.IsNullOrEmpty(activeChannelId);
                }
                return decision;
            }

            string defuseNode = (view.boss != null && !string.IsNullOrEmpty(view.boss.defuseNodeId))
                ? view.boss.defuseNodeId
                : DefaultDefuseNodeId;
            bool isDefused = IsDefused(view);

            if (currentlyHolding)
            {
                bool atDefuseNode = !string.IsNullOrEmpty(view.myNodeId) &&
                                    string.Equals(view.myNodeId, defuseNode, StringComparison.Ordinal);
                bool defuseStillOpen = view.boss != null && view.boss.defuseAvailable;
                bool validPhase = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
                bool shouldCancel = actionsGated || view.downed || !isStill || !atDefuseNode || !validPhase || (!defuseStillOpen && !isDefused) || isDefused;

                if (shouldCancel)
                {
                    string chan = !string.IsNullOrEmpty(activeChannelId)
                        ? activeChannelId
                        : (view.activeHold != null ? view.activeHold.id : null);
                    decision.action = TalosHandsFreeAction.CancelDefuse;
                    decision.channelId = chan;
                    decision.sendServerCancel = !finishSent && !isStopped && !view.downed && !isDefused && !string.IsNullOrEmpty(chan);
                    decision.progress01 = 0f;
                    return decision;
                }

                float duration = Mathf.Max(0.25f, defuseDurationSec);
                float progress = view.activeHold != null
                    ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                    : Mathf.Clamp01(Mathf.Max(0f, holdElapsedSec) / duration);
                decision.progress01 = progress;

                bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
                bool elapsedDone = holdElapsedSec >= duration;

                if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
                {
                    decision.action = TalosHandsFreeAction.FinishDefuse;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
                {
                    decision.action = TalosHandsFreeAction.SendHoldAck;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                return decision;
            }

            if (actionsGated || view.downed || isDefused) return decision;
            if (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id)) return decision;

            bool steady = isStill && stillnessSeconds >= Mathf.Max(0.05f, requiredStillnessSec);
            if (!steady) return decision;

            string phase = view.phase ?? "";

            // 1. Staged item auto-pickup during moving phases
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId) && nowSec >= nextPickupRetryAt)
            {
                TalosItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    decision.action = TalosHandsFreeAction.PickupItem;
                    decision.itemId = staged.id;
                    decision.nodeId = view.myNodeId;
                    return decision;
                }
            }

            // 2. R3: 5s Auto-Defuse at spine when defuseAvailable && !defuseInProgressByOther
            if (nowSec >= nextBeginRetryAt &&
                string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                view.boss != null &&
                view.boss.defuseAvailable &&
                !view.defuseInProgressByOther &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                string.Equals(view.myNodeId, defuseNode, StringComparison.Ordinal))
            {
                TalosItemState defuseKit = FindCarriedDefuseKit(view);
                if (defuseKit != null)
                {
                    decision.action = TalosHandsFreeAction.BeginDefuse;
                    decision.itemId = defuseKit.id;
                    decision.nodeId = defuseNode;
                    return decision;
                }
            }

            return decision;
        }

        private static string SelectNearestStrikeTarget(TalosDefuseView view)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        TalosEnemyState enemy = view.enemies[e];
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

        private static TalosItemState FindBestStagedItemAtNode(List<TalosItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            TalosItemState best = null;
            int bestPriority = int.MaxValue;

            for (int i = 0; i < items.Count; i++)
            {
                TalosItemState item = items[i];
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
            if (string.Equals(typeId, "DEFUSE_KIT", StringComparison.OrdinalIgnoreCase)) return 0;
            if (string.Equals(typeId, "D261", StringComparison.OrdinalIgnoreCase)) return 1;
            if (string.Equals(typeId, "WRENCH", StringComparison.OrdinalIgnoreCase)) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(TalosDefuseView view, TalosItemState item)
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

        private static TalosItemState FindCarriedDefuseKit(TalosDefuseView view)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;

            for (int i = 0; i < view.items.Count; i++)
            {
                TalosItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.typeId, "DEFUSE_KIT", StringComparison.OrdinalIgnoreCase)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }

            return null;
        }

        private static TalosItemState FindCarriedReadyEmp(TalosDefuseView view)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;
            if (view.sanity < EmpSanityCost) return null;

            for (int i = 0; i < view.items.Count; i++)
            {
                TalosItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.typeId, "D261", StringComparison.OrdinalIgnoreCase)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;
                return item;
            }

            return null;
        }

        private static TalosItemState FindCarriedUsableWrench(TalosDefuseView view)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;

            for (int i = 0; i < view.items.Count; i++)
            {
                TalosItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.typeId, "WRENCH", StringComparison.OrdinalIgnoreCase)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }

            return null;
        }

        private static int CountAliveEnemies(List<TalosEnemyState> enemies)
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

        private static TalosHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new TalosHoldState(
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

        private static void ParseHolds(JArray arr, List<TalosHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                TalosHoldState hold = ParseHold(obj, "");
                if (hold != null)
                {
                    dest.Add(hold);
                }
            }
        }

        private static void ParseItems(JArray arr, List<TalosItemState> dest)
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
                bool reusable = SafeBool(obj["reusable"], false);
                bool spent = SafeBool(obj["spent"], false);
                long readyAt = Math.Max(0L, SafeLong(obj["readyAt"], 0L));

                dest.Add(new TalosItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<TalosEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "drone";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new TalosEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Dedicated AR world presenter and context HUD for Talos H10-01 Defuse:
    /// - AR octagonal Defuse Core ring at <c>spine</c> (slate -&gt; cyan pulsing when <c>defuseAvailable</c> -&gt; emerald solid when <c>TALOS_DEFUSED</c>)
    /// - AR octagonal Ankle Strike target ring at <c>tribute-door</c> (amber pulsing when <c>!suppressed</c>)
    /// - AR Scout / Shock Drone markers (<c>MaxEnemies = 16</c>) with full slot recycling across R1 -&gt; R2 waves
    /// - Context HUD (sortingOrder 457, anchored at y 0.33..0.42) with 5s continuous press-and-hold for Talos Defuse
    ///   plus 500ms <c>HoldAck</c> heartbeat, safe cancel on early release/pause (never on ALL-STOP),
    ///   D261 EMP Disruptor, Ankle Strike (base / Arc Wrench), item pickup, and drone strike.
    ///
    /// Completely hidden and inert whenever <c>!IsTalosHaunt</c> for zero impact on Minotaur, Dracula, or Queen modes.
    /// </summary>
    public sealed class TalosDefuseArPresenter : MonoBehaviour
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
        [SerializeField] private int sortingOrder = 457;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Hold Tuning")]
        [SerializeField] private float holdDurationSeconds = 5.0f;
        [SerializeField] private float holdAckIntervalSeconds = 0.5f;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;
        [SerializeField] private float handsFreeStillnessSeconds = TalosDefuseLogic.DefaultSteadyStillnessSeconds;
        [SerializeField] private float handsFreeRetryBackoffSeconds = TalosDefuseLogic.DefaultRetryBackoffSeconds;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color defuseIdleSlateColor = new Color(0.46f, 0.54f, 0.64f, 0.48f);
        [SerializeField] private Color defuseReadyCyanColor = new Color(0.14f, 0.86f, 0.98f, 0.72f);
        [SerializeField] private Color defuseWonEmeraldColor = new Color(0.14f, 0.90f, 0.46f, 0.82f);
        [SerializeField] private Color ankleTargetAmberColor = new Color(0.98f, 0.68f, 0.14f, 0.68f);
        [SerializeField] private Color ankleSuppressedSlateColor = new Color(0.42f, 0.48f, 0.56f, 0.34f);
        [SerializeField] private Color scoutDroneColor = new Color(0.94f, 0.56f, 0.18f, 0.76f);
        [SerializeField] private Color shockDroneColor = new Color(0.32f, 0.62f, 0.98f, 0.78f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.24f, 0.36f, 0.86f);

        private static readonly Color BannerBgColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color BannerDefuseReadyBgColor = new Color(0.06f, 0.24f, 0.30f, 0.90f);
        private static readonly Color PickupBtnColor = new Color(0.16f, 0.46f, 0.76f, 0.94f);
        private static readonly Color DefuseBtnColor = new Color(0.10f, 0.66f, 0.72f, 0.96f);
        private static readonly Color EmpBtnColor = new Color(0.24f, 0.44f, 0.86f, 0.96f);
        private static readonly Color AnkleBtnColor = new Color(0.84f, 0.48f, 0.14f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.72f, 0.20f, 0.34f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.14f, 0.76f, 0.54f, 0.96f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color ProgressFillColor = new Color(0.14f, 0.82f, 0.92f, 0.92f);

        private sealed class RingVisual
        {
            public string tag;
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

        // ---- AR world state ----
        private Transform _arRoot;
        private RingVisual _defuseRing;
        private RingVisual _ankleRing;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>();
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;

        // ---- snapshot & recommendation state ----
        private TalosDefuseView _talosView = new TalosDefuseView();
        private TalosActionRecommendation _currentRec = TalosActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;

        // ---- 5s press-and-hold & hands-free state ----
        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private bool _pointerDownStartedHold;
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
        private Image _bannerBg;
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
        public TalosDefuseView CurrentView => _talosView;
        public TalosActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsTalosActive();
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
            if (!handsFreeMode || !IsTalosActive() || IsActionsGated() || _talosView.downed) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!TalosDefuseLogic.ResolveHandsFreeSlashAction(_talosView, actionsGated: false, out TalosSlashCommand cmd))
            {
                return;
            }

            bool sent = false;
            if (cmd.kind == TalosSlashKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                sent = client != null && client.Strike(cmd.targetId);
            }
            else if (cmd.kind == TalosSlashKind.StrikeAnkle)
            {
                sent = client != null && client.StrikeAnkle(cmd.itemId);
            }

            if (sent)
            {
                _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                _uiDirty = true;
            }
        }

        private void OnHandsFreePoke(float magnitude)
        {
            if (!handsFreeMode || !IsTalosActive() || IsActionsGated() || _talosView.downed) return;
            TryHandsFreeUseEmp();
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsTalosActive() || IsActionsGated() || _talosView.downed) return;
            TryHandsFreeUseEmp();
        }

        private void TryHandsFreeUseEmp()
        {
            if (TalosDefuseLogic.CanUseEmp(_talosView, actionsGated: false, out string empId))
            {
                if (client != null && client.UseEmp(empId))
                {
                    _uiDirty = true;
                }
            }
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
                _fallbackStillSeconds = 0f;
                if (_holding)
                {
                    CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
                }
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
                    TalosDefuseLogic.CanAdoptServerHold(_talosView, currentlyHolding: false, _lastCancelledChannelId, out TalosHoldState adopted))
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

            if (TalosDefuseLogic.IsBeginHoldErrorCode(code))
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

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "TALOS_NOT_SUPPRESSED", StringComparison.Ordinal) ||
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            if (!_holdServerSeen && now - _holdStartedAt < 0.75f &&
                TalosDefuseLogic.IsBeginHoldErrorCode(code))
            {
                ClearHoldState();
                _nextBeginRetryAt = now + backoff;
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsTalosHaunt)
            {
                _talosView = new TalosDefuseView();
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

            _talosView = TalosDefuseLogic.Parse(view.raw);
            if (!_talosView.IsTalos)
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

            string phase = _talosView.phase;
            bool isWin = IsTalosDefused();
            _lastActivePlay = TalosDefuseLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_talosView.strikeTargets != null)
            {
                for (int i = 0; i < _talosView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_talosView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_talosView.strikeTargets[i]);
                    }
                }
            }

            var aliveIds = new HashSet<string>(StringComparer.Ordinal);
            List<TalosEnemyState> enemies = _talosView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                TalosEnemyState e = enemies[i];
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
                TalosEnemyState e = enemies[i];
                if (e == null || !e.alive || string.IsNullOrEmpty(e.id) || string.IsNullOrEmpty(e.nodeId)) continue;

                if (!_enemySlotById.TryGetValue(e.id, out EnemySlot slot))
                {
                    // Recycle any inactive slot whose previous drone ID is no longer alive (R1 Scout -> R2 Shock waves).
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
                        if (recyclable.root != null) recyclable.root.name = "TalosDrone_" + e.id;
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
            if (_talosView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_talosView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_talosView.activeHold != null &&
                        string.Equals(_talosView.activeHold.kind, "defuse", StringComparison.OrdinalIgnoreCase) &&
                        !string.IsNullOrEmpty(_talosView.activeHold.id))
                    {
                        string cancelledId = _talosView.activeHold.id;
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
                    TalosDefuseLogic.CanAdoptServerHold(_talosView, currentlyHolding: false, _lastCancelledChannelId, out TalosHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_talosView.downed)
            {
                // Server already cancelled holds when downed.
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_talosView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_talosView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_talosView.activeHold.id))
                {
                    _holdChannelId = _talosView.activeHold.id;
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
            if (!IsTalosActive())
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
            string curNode = _talosView != null ? _talosView.myNodeId : null;
            if (gated || _talosView.downed || string.IsNullOrEmpty(curNode) ||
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
            TalosHandsFreeDecision step = TalosDefuseLogic.EvaluateTalosHandsFreeStep(
                _talosView,
                gated,
                isStopped,
                isStill,
                stillnessSeconds,
                _holding,
                _holdChannelId,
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
                case TalosHandsFreeAction.PickupItem:
                    _nextPickupRetryAt = now + backoff;
                    if (client != null && client.PickupItem(step.itemId))
                    {
                        _uiDirty = true;
                    }
                    break;

                case TalosHandsFreeAction.BeginDefuse:
                    _nextBeginRetryAt = now + backoff;
                    if (client != null && client.BeginDefuse(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case TalosHandsFreeAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case TalosHandsFreeAction.FinishDefuse:
                    _finishSent = true;
                    if (client != null) client.FinishDefuse(step.channelId);
                    break;

                case TalosHandsFreeAction.CancelDefuse:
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
            if (gated || _talosView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_talosView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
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

            bool serverRemainingDone = _talosView.activeHold != null && _talosView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishDefuse(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _talosView.activeHold != null
                ? Mathf.Clamp01(1f - (_talosView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            if (_actionButtonLabel != null)
            {
                float rem = Mathf.Max(0f, duration * (1f - progress));
                _actionButtonLabel.text = _finishSent
                    ? "HOLD DEFUSE TALOS (FINISHING...)"
                    : string.Format("HOLD DEFUSE TALOS ({0:0.0}s)", rem);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsTalosActive())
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

            UpdateBossRings(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & input handlers

        private bool IsTalosActive()
        {
            return client != null && client.View != null && client.View.IsTalosHaunt &&
                   _talosView != null && _talosView.IsTalos;
        }

        private bool IsTalosDefused()
        {
            if (_talosView == null) return false;
            string outcome = _talosView.boss != null ? (_talosView.boss.outcome ?? "") : "";
            return string.Equals(outcome, TalosDefuseLogic.DefuseOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(_talosView.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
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
            if (handsFreeMode || !IsTalosActive() || IsActionsGated() || _holding) return;

            TalosActionRecommendation rec = TalosDefuseLogic.ResolvePrimaryAction(_talosView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == TalosActionKind.BeginDefuse)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginDefuse(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == TalosActionKind.ContinueDefuseHold)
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
            if (!IsTalosActive() || IsActionsGated()) return;

            TalosActionRecommendation rec = TalosDefuseLogic.ResolvePrimaryAction(_talosView, actionsGated: false);
            if (rec.requiresHold || rec.kind == TalosActionKind.None) return;

            switch (rec.kind)
            {
                case TalosActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case TalosActionKind.UseEmp:
                    client.UseEmp(rec.itemId);
                    break;
                case TalosActionKind.StrikeAnkle:
                    client.StrikeAnkle(rec.itemId);
                    break;
                case TalosActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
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

        private void AdoptServerHold(TalosHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            float dur = Mathf.Max(0.25f, holdDurationSeconds);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _talosView != null && _talosView.activeHold != null)
            {
                channel = _talosView.activeHold.id;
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
            _canvas = B4Ui.MakeCanvas("TalosDefuseHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController rows at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, Status at y 0.80..0.85, and REC HUD at y > 0.90).
            var rootGo = new GameObject("TalosHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: status banner (non-raycast)
            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.56f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 28, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 18;
            _bannerText.resizeTextMaxSize = 28;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            // Hands-free non-interactive auto-defuse progress strip (shown only during active auto-defuse in handsFreeMode)
            var progGo = new GameObject("HandsFreeTalosProgress", typeof(RectTransform));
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

            // Bottom strip: single context action / 5s defuse hold button (touch fallback when handsFreeMode == false)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "TalosActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.52f);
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
                _handsFreeProgressText.text = _finishSent
                    ? "AUTO-DEFUSE TALOS (FINISHING...)"
                    : string.Format("AUTO-DEFUSE TALOS ({0:0.0}s) — HOLD STILL", tenths * 0.1f);
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsTalosActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                bool defuseReady = _talosView.boss != null && _talosView.boss.defuseAvailable;
                _bannerBg.color = defuseReady ? BannerDefuseReadyBgColor : BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = TalosDefuseLogic.FormatStatusBanner(_talosView);
                if (gated && !string.IsNullOrEmpty(client.PauseReason))
                {
                    banner = client.PauseReason + " | " + banner;
                }
                _bannerText.text = banner;
            }

            _currentRec = TalosDefuseLogic.ResolvePrimaryAction(_talosView, gated);
            bool showButton = !handsFreeMode && (_holding || _currentRec.kind != TalosActionKind.None);

            if (_actionButton != null)
            {
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    bool strikeCoolingDown = !_holding && _currentRec.kind == TalosActionKind.StrikeEnemy && now < _strikeReadyAt;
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

            if (!handsFreeMode && _handsFreeProgressRoot != null && _handsFreeProgressRoot.activeSelf)
            {
                _handsFreeProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(TalosActionKind kind)
        {
            switch (kind)
            {
                case TalosActionKind.ContinueDefuseHold: return HoldActiveBtnColor;
                case TalosActionKind.PickupItem: return PickupBtnColor;
                case TalosActionKind.BeginDefuse: return DefuseBtnColor;
                case TalosActionKind.UseEmp: return EmpBtnColor;
                case TalosActionKind.StrikeAnkle: return AnkleBtnColor;
                case TalosActionKind.StrikeEnemy: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsTalosActive())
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

        private void UpdateBossRings(bool frozen, float pulse)
        {
            TalosBossState boss = _talosView.boss;
            string defuseNode = (boss != null && !string.IsNullOrEmpty(boss.defuseNodeId))
                ? boss.defuseNodeId
                : TalosDefuseLogic.DefaultDefuseNodeId;
            string ankleNode = (boss != null && !string.IsNullOrEmpty(boss.ankleNodeId))
                ? boss.ankleNodeId
                : TalosDefuseLogic.DefaultAnkleNodeId;

            bool isWin = IsTalosDefused();
            bool defuseAvailable = boss != null && boss.defuseAvailable;
            bool suppressed = boss != null && boss.suppressed;

            // Defuse Core ring at spine: slate -> cyan pulsing when defuseAvailable -> emerald solid when TALOS_DEFUSED
            if (!_lastActivePlay || string.IsNullOrEmpty(defuseNode) ||
                !_nodeRoom.TryGetValue(defuseNode, out Vector3 defuseRoomPos) ||
                !_location.TryRoomToWorldPosition(defuseRoomPos, out Vector3 defuseWorldPos))
            {
                SetRingShown(_defuseRing, false);
            }
            else
            {
                if (_defuseRing == null) _defuseRing = CreateOctagonalRing("defuse", 0.46f, defuseIdleSlateColor);
                defuseWorldPos.y += groundYOffset;
                _defuseRing.root.position = defuseWorldPos;

                Color col;
                float alpha;
                if (isWin)
                {
                    col = defuseWonEmeraldColor;
                    alpha = Mathf.Clamp(col.a, 0.45f, 0.88f);
                }
                else if (defuseAvailable)
                {
                    col = defuseReadyCyanColor;
                    alpha = Mathf.Clamp(0.42f + 0.36f * (frozen ? 0.5f : pulse), 0.28f, 0.84f);
                }
                else
                {
                    col = defuseIdleSlateColor;
                    alpha = Mathf.Clamp(col.a, 0.25f, 0.60f);
                }

                ApplyColor(_defuseRing.mat, col, alpha);
                SetRingShown(_defuseRing, true);
            }

            // Ankle Strike target ring at tribute-door: amber pulsing when !suppressed (hidden on win)
            if (!_lastActivePlay || isWin || string.IsNullOrEmpty(ankleNode) ||
                !_nodeRoom.TryGetValue(ankleNode, out Vector3 ankleRoomPos) ||
                !_location.TryRoomToWorldPosition(ankleRoomPos, out Vector3 ankleWorldPos))
            {
                SetRingShown(_ankleRing, false);
            }
            else
            {
                if (_ankleRing == null) _ankleRing = CreateOctagonalRing("ankle", 0.44f, ankleTargetAmberColor);
                ankleWorldPos.y += groundYOffset;
                _ankleRing.root.position = ankleWorldPos;

                Color col = suppressed ? ankleSuppressedSlateColor : ankleTargetAmberColor;
                float alpha = suppressed
                    ? Mathf.Clamp(col.a, 0.20f, 0.45f)
                    : Mathf.Clamp(0.38f + 0.34f * (frozen ? 0.5f : pulse), 0.25f, 0.80f);

                ApplyColor(_ankleRing.mat, col, alpha);
                SetRingShown(_ankleRing, true);
            }
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = IsTalosDefused();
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
                bool isShock = string.Equals(slot.kind, "shock-drone", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.28f + 0.06f * slot.slotIndex;
                float baseHeight = isShock ? 0.52f : 0.42f;
                float hover = (isShock ? 0.06f : 0.04f) * Mathf.Sin(_animT * (isShock ? 2.4f : 1.8f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isShock ? shockDroneColor : scoutDroneColor);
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
                _arRoot = new GameObject("HauntTalosArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("TalosRing_" + tag);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = initialColor;
            initCol.a = Mathf.Min(initCol.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            // Hollow octagonal ring made of thin transparent edge segments (never an opaque floor slab).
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
                tag = tag,
                root = rootGo.transform,
                mat = mat,
                shown = false
            };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("TalosDrone_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Sphere, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.32f, 0.22f, 0.32f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = scoutDroneColor;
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
            SetRingShown(_defuseRing, false);
            SetRingShown(_ankleRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
