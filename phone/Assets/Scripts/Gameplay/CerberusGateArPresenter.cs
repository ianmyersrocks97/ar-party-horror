using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Cerberus H5-03 <c>items</c> (<c>obol-01..03</c>, <c>obsidian-mirror</c>).</summary>
    [Serializable]
    public sealed class CerberusItemState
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

        public CerberusItemState() { }

        public CerberusItemState(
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

    /// <summary>Parsed snapshot enemy entry (Cerberus Pup or Gate Hound) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class CerberusEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public CerberusEnemyState() { }

        public CerberusEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed player summary from <c>players</c> used for distinct living witness checks at <c>tribute-door</c>.</summary>
    [Serializable]
    public sealed class CerberusPlayerSummary
    {
        public string id;
        public string name;
        public string nodeId;
        public bool downed;
        public bool connected = true;

        public CerberusPlayerSummary() { }

        public CerberusPlayerSummary(string id, string name = "", string nodeId = "", bool downed = false, bool connected = true)
        {
            this.id = id;
            this.name = name;
            this.nodeId = nodeId;
            this.downed = downed;
            this.connected = connected;
        }
    }

    /// <summary>Parsed active hold channel from <c>you.hold</c> or <c>haunt.holds</c>.</summary>
    [Serializable]
    public sealed class CerberusHoldState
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

        public CerberusHoldState() { }

        public CerberusHoldState(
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

    /// <summary>Parsed Cerberus boss &amp; gate state from <c>haunt.cerberus</c>.</summary>
    [Serializable]
    public sealed class CerberusBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public int suppressionWindowDamage;
        public int suppressionThreshold = CerberusGateLogic.DefaultSuppressionThreshold;
        public int tributesDelivered;
        public int tributesRequired = CerberusGateLogic.DefaultTributesRequired;
        public int markTags;
        public int maxMarkTags = CerberusGateLogic.DefaultMaxMarkTags;
        public bool trueNameSpoken;
        public bool gateReady;
        public bool allLivingAtGate;
        public bool mirrorAvailable;
        public string tributeNodeId = CerberusGateLogic.DefaultTributeNodeId;
        public string mirrorNodeId = CerberusGateLogic.DefaultMirrorNodeId;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Cerberus H5-03 Three-Headed Gate state.</summary>
    [Serializable]
    public sealed class CerberusGateView
    {
        public string scenarioId = "minotaur";
        public bool IsCerberus => string.Equals(scenarioId, CerberusGateLogic.CerberusScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public CerberusBossState cerberus = new CerberusBossState();
        public CerberusHoldState activeHold;
        public bool tributeInProgressByOther;
        public bool gatePassInProgressByOther;
        public bool mirrorBanishInProgressByOther;
        public List<CerberusHoldState> holds = new List<CerberusHoldState>();
        public List<CerberusPlayerSummary> players = new List<CerberusPlayerSummary>();
        public List<CerberusItemState> items = new List<CerberusItemState>();
        public List<string> inventory = new List<string>();
        public List<CerberusEnemyState> enemies = new List<CerberusEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for Cerberus H5-03 fallback touch mode.</summary>
    public enum CerberusActionKind
    {
        None,
        ContinueHold,
        PickupItem,
        BeginMirrorBanish,
        BeginGatePass,
        BeginTribute,
        SpeakTrueName,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for Cerberus H5-03.</summary>
    [Serializable]
    public sealed class CerberusActionRecommendation
    {
        public CerberusActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static CerberusActionRecommendation None()
        {
            return new CerberusActionRecommendation { kind = CerberusActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free combat command for Cerberus H5-03.</summary>
    public enum CerberusCombatKind
    {
        None,
        StrikeEnemy
    }

    [Serializable]
    public struct CerberusCombatCommand
    {
        public CerberusCombatKind kind;
        public string targetId;
    }

    /// <summary>Target R3 proximity + gaze ritual for Cerberus H5-03 (priority: MirrorBanish &gt; GatePass &gt; Tribute).</summary>
    public enum CerberusRitualTargetKind
    {
        None,
        MirrorBanish,
        GatePass,
        Tribute
    }

    /// <summary>Deterministic step action for Cerberus R3 proximity + gaze auto-dwell rituals.</summary>
    public enum CerberusAutoRitualAction
    {
        None,
        BeginMirrorBanish,
        BeginGatePass,
        BeginTribute,
        SendHoldAck,
        FinishMirrorBanish,
        FinishGatePass,
        FinishTribute,
        CancelHold
    }

    [Serializable]
    public struct CerberusAutoRitualDecision
    {
        public CerberusAutoRitualAction action;
        public string holdKind;
        public string itemId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, witness validation, True-Name / Mirror Banish / Gate Pass / Obol Tribute gating,
    /// authoritative <c>strikeTargets</c> targeting, and gaze auto-dwell step machine for Cerberus H5-03
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class CerberusGateLogic
    {
        public const string CerberusScenarioId = "H5-03.cerberus-gate";
        public const string GatePassedOutcomeWon = "CERBERUS_GATE_PASSED";
        public const string BanishedOutcomeWon = "CERBERUS_BANISHED";
        public const string TributeTakenOutcomeFailed = "CERBERUS_TRIBUTE_TAKEN";
        public const string DefaultTributeNodeId = "tribute-door";
        public const string DefaultMirrorNodeId = "spine";
        public const int DefaultTributesRequired = 3;
        public const int DefaultMaxMarkTags = 3;
        public const int DefaultSuppressionThreshold = 50;
        public const float RitualHoldDurationSeconds = 2.0f;
        public const int RitualHoldDurationMs = 2000;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;

        public const string HoldKindTribute = "cerberus-tribute";
        public const string HoldKindGate = "cerberus-gate";
        public const string HoldKindMirror = "cerberus-mirror";

        public const string CerberusTargetId = "cerberus";
        public const string SpeakTrueNameFallbackLabel = "SPEAK TRUE NAME";
        public const string ObsidianMirrorId = "obsidian-mirror";
        public const string ObolTypeId = "OBOL_TRIBUTE";
        public const string ObsidianMirrorTypeId = "OBSIDIAN_MIRROR";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="CerberusGateView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static CerberusGateView Parse(JObject snap)
        {
            var view = new CerberusGateView();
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
                    CerberusHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var cerbObj = hauntObj["cerberus"] as JObject ?? hauntObj["boss"] as JObject;
                if (cerbObj != null)
                {
                    view.cerberus.hp = Math.Max(0, SafeInt(cerbObj["hp"], 0));
                    view.cerberus.maxHp = Math.Max(0, SafeInt(cerbObj["maxHp"], 0));
                    view.cerberus.suppressed = SafeBool(cerbObj["suppressed"], false);
                    view.cerberus.suppressedRemainingMs = Math.Max(0, SafeInt(cerbObj["suppressedRemainingMs"], 0));
                    view.cerberus.suppressionWindowDamage = Math.Max(0, SafeInt(cerbObj["suppressionWindowDamage"], 0));
                    int suppressThresh = SafeInt(cerbObj["suppressionThreshold"], DefaultSuppressionThreshold);
                    view.cerberus.suppressionThreshold = suppressThresh > 0 ? suppressThresh : DefaultSuppressionThreshold;

                    view.cerberus.tributesDelivered = Math.Max(0, SafeInt(cerbObj["tributesDelivered"], 0));
                    int reqTributes = SafeInt(cerbObj["tributesRequired"], DefaultTributesRequired);
                    view.cerberus.tributesRequired = reqTributes > 0 ? reqTributes : DefaultTributesRequired;

                    view.cerberus.markTags = Math.Max(0, SafeInt(cerbObj["markTags"], 0));
                    int maxMarks = SafeInt(cerbObj["maxMarkTags"], DefaultMaxMarkTags);
                    view.cerberus.maxMarkTags = maxMarks > 0 ? maxMarks : DefaultMaxMarkTags;

                    view.cerberus.trueNameSpoken = SafeBool(cerbObj["trueNameSpoken"], false);
                    view.cerberus.gateReady = SafeBool(cerbObj["gateReady"], false);
                    view.cerberus.allLivingAtGate = SafeBool(cerbObj["allLivingAtGate"], false);
                    view.cerberus.mirrorAvailable = SafeBool(cerbObj["mirrorAvailable"], false);

                    string tNode = SafeString(cerbObj["tributeNodeId"]);
                    view.cerberus.tributeNodeId = string.IsNullOrEmpty(tNode) ? DefaultTributeNodeId : tNode;

                    string mNode = SafeString(cerbObj["mirrorNodeId"]);
                    view.cerberus.mirrorNodeId = string.IsNullOrEmpty(mNode) ? DefaultMirrorNodeId : mNode;

                    view.cerberus.outcome = SafeString(cerbObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    CerberusHoldState h = view.holds[i];
                    if (h == null || string.Equals(h.playerId, view.myId, StringComparison.Ordinal)) continue;
                    if (string.Equals(h.kind, HoldKindTribute, StringComparison.OrdinalIgnoreCase))
                    {
                        view.tributeInProgressByOther = true;
                    }
                    else if (string.Equals(h.kind, HoldKindGate, StringComparison.OrdinalIgnoreCase))
                    {
                        view.gatePassInProgressByOther = true;
                    }
                    else if (string.Equals(h.kind, HoldKindMirror, StringComparison.OrdinalIgnoreCase))
                    {
                        view.mirrorBanishInProgressByOther = true;
                    }
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParsePlayers(snap["players"] as JArray, view.players);
            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>Returns true when Cerberus H5-03 has been won (Gate Passed or Obsidian Mirror Banished).</summary>
        public static bool IsCompleted(CerberusGateView view)
        {
            if (view == null) return false;
            string outcome = view.cerberus != null ? (view.cerberus.outcome ?? "") : "";
            return string.Equals(outcome, GatePassedOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(outcome, BanishedOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Returns true when the haunt has ended in failure (3 markTags or party wipe).</summary>
        public static bool IsFailed(CerberusGateView view)
        {
            if (view == null) return false;
            string outcome = view.cerberus != null ? (view.cerberus.outcome ?? "") : "";
            return string.Equals(outcome, TributeTakenOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "FAILED", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Checks server tribute-witness parity:
        /// - Solo (0 or 1 living connected players): Director acts as witness (<c>true</c>).
        /// - Multiplayer (2+ living connected players): requires a distinct living connected teammate standing at <c>tributeNodeId</c>.
        /// </summary>
        public static bool HasTributeWitness(CerberusGateView view)
        {
            if (view == null) return false;
            string tributeNode = GetTributeNodeId(view);
            if (view.players == null || view.players.Count == 0) return true;

            int livingCount = 0;
            bool distinctWitnessAtDoor = false;
            for (int i = 0; i < view.players.Count; i++)
            {
                CerberusPlayerSummary p = view.players[i];
                if (p == null || !p.connected || p.downed) continue;
                livingCount++;
                if (!string.Equals(p.id, view.myId, StringComparison.Ordinal) &&
                    string.Equals(p.nodeId, tributeNode, StringComparison.Ordinal))
                {
                    distinctWitnessAtDoor = true;
                }
            }

            return livingCount <= 1 || distinctWitnessAtDoor;
        }

        /// <summary>
        /// Checks whether <c>SpeakTrueName()</c> is valid right now: strictly R3, at <c>spine</c> (<c>mirrorNodeId</c>),
        /// and <c>!trueNameSpoken</c>.
        /// </summary>
        public static bool CanSpeakTrueName(CerberusGateView view, bool actionsGated)
        {
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.cerberus == null || view.cerberus.trueNameSpoken) return false;

            string mirrorNode = GetMirrorNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) &&
                   string.Equals(view.myNodeId, mirrorNode, StringComparison.Ordinal);
        }

        /// <summary>
        /// Returns true when the compact single-tap <c>"SPEAK TRUE NAME"</c> fallback pill should be shown
        /// (when eligible at <c>spine</c> and either touch mode is active or no native Android volume bridge exists).
        /// </summary>
        public static bool ShouldShowSpeakTrueNameFallbackButton(
            CerberusGateView view,
            bool actionsGated,
            bool handsFreeMode,
            bool hasNativeVolumeBridge)
        {
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            return CanSpeakTrueName(view, actionsGated);
        }

        /// <summary>
        /// Priority 1 R3 ritual: Obsidian Mirror Banish at <c>spine</c> when <c>mirrorAvailable &amp;&amp; trueNameSpoken &amp;&amp; suppressed</c>
        /// and carrying usable <c>obsidian-mirror</c>.
        /// </summary>
        public static bool CanAutoMirrorBanishAtSpine(CerberusGateView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view) || view.mirrorBanishInProgressByOther) return false;
            if (view.cerberus == null || !view.cerberus.mirrorAvailable || !view.cerberus.trueNameSpoken || !view.cerberus.suppressed)
            {
                return false;
            }

            string mirrorNode = GetMirrorNodeId(view);
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, mirrorNode, StringComparison.Ordinal))
            {
                return false;
            }

            CerberusItemState mirror = FindCarriedUsableMirror(view);
            if (mirror == null) return false;
            itemId = mirror.id;
            return true;
        }

        /// <summary>
        /// Priority 2 R3 ritual: 2 s Gate Pass at <c>tribute-door</c> when <c>gateReady &amp;&amp; allLivingAtGate</c>.
        /// </summary>
        public static bool CanAutoGatePassAtDoor(CerberusGateView view, bool actionsGated)
        {
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view) || view.gatePassInProgressByOther) return false;
            if (view.cerberus == null || !view.cerberus.gateReady || !view.cerberus.allLivingAtGate)
            {
                return false;
            }

            string tributeNode = GetTributeNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) &&
                   string.Equals(view.myNodeId, tributeNode, StringComparison.Ordinal);
        }

        /// <summary>
        /// Priority 3 R3 ritual: 2 s witnessed Obol Tribute at <c>tribute-door</c> when <c>!gateReady</c>,
        /// carrying an unspent obol, and witness is satisfied (distinct living teammate at <c>tribute-door</c>, or solo).
        /// </summary>
        public static bool CanAutoTributeAtDoor(CerberusGateView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view) || view.tributeInProgressByOther) return false;
            if (view.cerberus == null || view.cerberus.gateReady) return false;
            int required = view.cerberus.tributesRequired > 0 ? view.cerberus.tributesRequired : DefaultTributesRequired;
            if (view.cerberus.tributesDelivered >= required) return false;

            string tributeNode = GetTributeNodeId(view);
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, tributeNode, StringComparison.Ordinal))
            {
                return false;
            }

            if (!HasTributeWitness(view)) return false;

            CerberusItemState obol = FindCarriedUsableObol(view);
            if (obol == null) return false;
            itemId = obol.id;
            return true;
        }

        /// <summary>
        /// Resolves the highest-priority eligible R3 proximity ritual target and its node/item (priority order:
        /// 1) Mirror Banish at <c>spine</c>, 2) Gate Pass at <c>tribute-door</c>, 3) Obol Tribute at <c>tribute-door</c>).
        /// </summary>
        public static CerberusRitualTargetKind ResolveEligibleRitualTarget(
            CerberusGateView view,
            bool actionsGated,
            out string nodeId,
            out string itemId)
        {
            nodeId = null;
            itemId = null;

            if (CanAutoMirrorBanishAtSpine(view, actionsGated, out string mirrorId))
            {
                nodeId = GetMirrorNodeId(view);
                itemId = mirrorId;
                return CerberusRitualTargetKind.MirrorBanish;
            }

            if (CanAutoGatePassAtDoor(view, actionsGated))
            {
                nodeId = GetTributeNodeId(view);
                return CerberusRitualTargetKind.GatePass;
            }

            if (CanAutoTributeAtDoor(view, actionsGated, out string obolId))
            {
                nodeId = GetTributeNodeId(view);
                itemId = obolId;
                return CerberusRitualTargetKind.Tribute;
            }

            return CerberusRitualTargetKind.None;
        }

        /// <summary>Returns true if <paramref name="holdKind"/> is one of the 3 Cerberus ritual hold kinds.</summary>
        public static bool IsCerberusHoldKind(string holdKind)
        {
            return string.Equals(holdKind, HoldKindMirror, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindGate, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindTribute, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Checks whether an active server-owned Cerberus hold in <paramref name="view"/> should be adopted locally
        /// when no local hold is currently tracked, preventing duplicate begin commands.
        /// </summary>
        public static bool CanAdoptServerHold(
            CerberusGateView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out CerberusHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsCerberus || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!IsCerberusHoldKind(view.activeHold.kind)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a Cerberus begin-hold command.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "TRIBUTES_COMPLETE", StringComparison.Ordinal) ||
                   string.Equals(code, "TRIBUTES_INCOMPLETE", StringComparison.Ordinal) ||
                   string.Equals(code, "TRIBUTE_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "GATE_PASS_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "BANISH_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_NOT_CARRIED", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_SPENT", StringComparison.Ordinal) ||
                   string.Equals(code, "WITNESS_REQUIRED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALL_PLAYERS_AT_GATE_REQUIRED", StringComparison.Ordinal) ||
                   string.Equals(code, "TRUE_NAME_REQUIRED", StringComparison.Ordinal) ||
                   string.Equals(code, "CERBERUS_NOT_SUPPRESSED", StringComparison.Ordinal) ||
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
        /// Resolves hands-free IMU Slash combat targeting strictly from authoritative <c>view.strikeTargets</c>:
        /// prefers alive Pups / Gate Hounds (same node first), then <c>"cerberus"</c> in R2/R3 when in <c>strikeTargets</c>
        /// and not suppressed. Never fires blind out-of-range <c>hitCerberus</c>.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(CerberusGateView view, bool actionsGated, out CerberusCombatCommand command)
        {
            command = default(CerberusCombatCommand);
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsCompleted(view) || IsFailed(view)) return false;

            string enemyTargetId = SelectNearestStrikeTarget(view, includeCerberus: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new CerberusCombatCommand
                {
                    kind = CerberusCombatKind.StrikeEnemy,
                    targetId = enemyTargetId
                };
                return true;
            }

            if ((string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) &&
                (view.cerberus == null || !view.cerberus.suppressed) &&
                HasStrikeTarget(view, CerberusTargetId))
            {
                command = new CerberusCombatCommand
                {
                    kind = CerberusCombatKind.StrikeEnemy,
                    targetId = CerberusTargetId
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for R3-only proximity + gaze auto-dwell rituals:
        /// Mirror Banish at <c>spine</c> (priority 1), Gate Pass at <c>tribute-door</c> (priority 2),
        /// and Witnessed Obol Tribute at <c>tribute-door</c> (priority 3).
        /// Each hold is 2.0 s, emits <c>HoldAck</c> every 0.4 s, and cancels cleanly on look-away / node-exit / gating
        /// (local-only on <c>ALL-STOP</c>).
        /// </summary>
        public static CerberusAutoRitualDecision EvaluateAutoRitualStep(
            CerberusGateView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            bool currentlyHolding,
            string activeHoldKind,
            string activeChannelId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float beginRetryAfter = 0f)
        {
            var decision = new CerberusAutoRitualDecision
            {
                action = CerberusAutoRitualAction.None,
                holdKind = activeHoldKind,
                channelId = activeChannelId
            };

            if (view == null || !view.IsCerberus)
            {
                return decision;
            }

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    IsCerberusHoldKind(view.activeHold.kind))
                {
                    return decision;
                }

                if (!gaze.locked) return decision;

                CerberusRitualTargetKind target = ResolveEligibleRitualTarget(view, actionsGated, out _, out string itemId);
                switch (target)
                {
                    case CerberusRitualTargetKind.MirrorBanish:
                        decision.action = CerberusAutoRitualAction.BeginMirrorBanish;
                        decision.holdKind = HoldKindMirror;
                        decision.itemId = itemId;
                        decision.progress01 = 0f;
                        break;
                    case CerberusRitualTargetKind.GatePass:
                        decision.action = CerberusAutoRitualAction.BeginGatePass;
                        decision.holdKind = HoldKindGate;
                        decision.progress01 = 0f;
                        break;
                    case CerberusRitualTargetKind.Tribute:
                        decision.action = CerberusAutoRitualAction.BeginTribute;
                        decision.holdKind = HoldKindTribute;
                        decision.itemId = itemId;
                        decision.progress01 = 0f;
                        break;
                }
                return decision;
            }

            string resolvedKind = !string.IsNullOrEmpty(activeHoldKind)
                ? activeHoldKind
                : (view.activeHold != null ? view.activeHold.kind : "");
            string expectedNode = GetNodeForHoldKind(view, resolvedKind);
            bool atNode = !string.IsNullOrEmpty(view.myNodeId) &&
                          string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
            bool windowStillValid = IsActiveHoldWindowValid(view, resolvedKind);
            bool done = IsCompleted(view);

            bool shouldCancel = actionsGated || view.downed || gaze.cancelled || !atNode || (!windowStillValid && !done);
            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = CerberusAutoRitualAction.CancelHold;
                decision.holdKind = resolvedKind;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            decision.holdKind = resolvedKind;
            decision.progress01 = ComputeHoldProgress01(view.activeHold, holdElapsedSec);

            bool readyToFinish = holdElapsedSec >= RitualHoldDurationSeconds ||
                                 (view.activeHold != null && view.activeHold.completeAt > 0L && view.activeHold.remainingMs <= 0 &&
                                  holdElapsedSec >= RitualHoldDurationSeconds * 0.85f);

            if (!finishSent && nowSec >= finishRetryAfter && readyToFinish)
            {
                if (string.Equals(resolvedKind, HoldKindMirror, StringComparison.OrdinalIgnoreCase))
                {
                    decision.action = CerberusAutoRitualAction.FinishMirrorBanish;
                }
                else if (string.Equals(resolvedKind, HoldKindGate, StringComparison.OrdinalIgnoreCase))
                {
                    decision.action = CerberusAutoRitualAction.FinishGatePass;
                }
                else if (string.Equals(resolvedKind, HoldKindTribute, StringComparison.OrdinalIgnoreCase))
                {
                    decision.action = CerberusAutoRitualAction.FinishTribute;
                }
                decision.channelId = activeChannelId;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = CerberusAutoRitualAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        /// <summary>Finds the highest-priority STAGED item at the local player's current node for proximity auto-pickup.</summary>
        public static CerberusItemState FindAutoPickupItem(CerberusGateView view, bool actionsGated)
        {
            if (view == null || !view.IsCerberus || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        /// <summary>Resolves the highest-priority context action for fallback touch mode (when <c>handsFreeMode == false</c>).</summary>
        public static CerberusActionRecommendation ResolvePrimaryAction(CerberusGateView view, bool actionsGated)
        {
            if (view == null || !view.IsCerberus || view.downed || actionsGated)
            {
                return CerberusActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return CerberusActionRecommendation.None();
            }

            // 1. Continue active ritual hold
            if (view.activeHold != null && IsCerberusHoldKind(view.activeHold.kind))
            {
                string label = GetActiveHoldTouchLabel(view.activeHold.kind);
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.ContinueHold,
                    label = label,
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? GetNodeForHoldKind(view, view.activeHold.kind) : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = view.activeHold.kind,
                    itemId = view.activeHold.itemId,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up STAGED item at current node
            CerberusItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 3. R3 ritual holds in priority order: Mirror Banish > Gate Pass > Obol Tribute
            if (CanAutoMirrorBanishAtSpine(view, actionsGated: false, out string mirrorId))
            {
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.BeginMirrorBanish,
                    label = "HOLD 2s: MIRROR BANISH",
                    itemId = mirrorId,
                    nodeId = GetMirrorNodeId(view),
                    holdKind = HoldKindMirror,
                    remainingMs = RitualHoldDurationMs,
                    requiresHold = true
                };
            }

            if (CanAutoGatePassAtDoor(view, actionsGated: false))
            {
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.BeginGatePass,
                    label = "HOLD 2s: PASS GATE",
                    nodeId = GetTributeNodeId(view),
                    holdKind = HoldKindGate,
                    remainingMs = RitualHoldDurationMs,
                    requiresHold = true
                };
            }

            if (CanAutoTributeAtDoor(view, actionsGated: false, out string obolId))
            {
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.BeginTribute,
                    label = "HOLD 2s: OFFER OBOL",
                    itemId = obolId,
                    nodeId = GetTributeNodeId(view),
                    holdKind = HoldKindTribute,
                    remainingMs = RitualHoldDurationMs,
                    requiresHold = true
                };
            }

            // 4. Speak True Name at spine in R3
            if (CanSpeakTrueName(view, actionsGated: false))
            {
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.SpeakTrueName,
                    label = SpeakTrueNameFallbackLabel,
                    nodeId = GetMirrorNodeId(view),
                    requiresHold = false
                };
            }

            // 5. Strike nearest authoritative target in strikeTargets
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out CerberusCombatCommand cmd))
            {
                bool isBoss = string.Equals(cmd.targetId, CerberusTargetId, StringComparison.OrdinalIgnoreCase);
                return new CerberusActionRecommendation
                {
                    kind = CerberusActionKind.StrikeEnemy,
                    label = isBoss ? "STRIKE CERBERUS" : "STRIKE HOUND",
                    targetId = cmd.targetId,
                    requiresHold = false
                };
            }

            return CerberusActionRecommendation.None();
        }

        /// <summary>
        /// Formats a concise HUD status banner with Cerberus HP, Marks <c>X/3</c>, Tributes <c>X/3</c>,
        /// and Gate / True-Name / Suppression status.
        /// </summary>
        public static string FormatStatusBanner(CerberusGateView view)
        {
            if (view == null || !view.IsCerberus) return "";

            string phase = view.phase ?? "";
            if (IsCompleted(view))
            {
                string outcome = view.cerberus != null ? (view.cerberus.outcome ?? "") : "";
                return string.Equals(outcome, BanishedOutcomeWon, StringComparison.OrdinalIgnoreCase)
                    ? "CERBERUS BANISHED BY MIRROR!"
                    : "THREE-HEADED GATE PASSED!";
            }

            if (IsFailed(view))
            {
                string outcome = view.cerberus != null ? (view.cerberus.outcome ?? "") : "";
                return string.Equals(outcome, TributeTakenOutcomeFailed, StringComparison.OrdinalIgnoreCase)
                    ? "HAUNT FAILED — 3 MARKS CLAIMED"
                    : "HAUNT FAILED — PARTY WIPED";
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
                return "CERBERUS — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: COLLECT OBOLS & OBSIDIAN MIRROR";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR CERBERUS PUPS (" + alive + " LEFT)"
                    : "R1: CLEAR CERBERUS PUPS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & CARRY OBOLS";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                int marks = view.cerberus != null ? view.cerberus.markTags : 0;
                int maxMarks = view.cerberus != null && view.cerberus.maxMarkTags > 0 ? view.cerberus.maxMarkTags : DefaultMaxMarkTags;
                return alive > 0
                    ? "R2: GATE HOUNDS (" + alive + " LEFT) | MARKS " + marks + "/" + maxMarks
                    : "R2: DODGE MARK DASH | MARKS " + marks + "/" + maxMarks;
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR CERBERUS GATE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                CerberusBossState c = view.cerberus;
                int hp = c != null ? c.hp : 0;
                int maxHp = c != null ? c.maxHp : 0;
                int marks = c != null ? c.markTags : 0;
                int maxMarks = c != null && c.maxMarkTags > 0 ? c.maxMarkTags : DefaultMaxMarkTags;
                int tributes = c != null ? c.tributesDelivered : 0;
                int reqTributes = c != null && c.tributesRequired > 0 ? c.tributesRequired : DefaultTributesRequired;

                string stats = (maxHp > 0 ? "CERBERUS " + hp + "/" + maxHp : "CERBERUS " + hp) +
                               " | MARKS " + marks + "/" + maxMarks +
                               " | TRIBUTES " + tributes + "/" + reqTributes;

                if (c != null && c.mirrorAvailable)
                {
                    int supSec = Mathf.CeilToInt(Mathf.Max(0, c.suppressedRemainingMs) * 0.001f);
                    return stats + string.Format(" | MIRROR READY ({0}s) AT SPINE", supSec);
                }

                if (c != null && c.gateReady)
                {
                    return c.allLivingAtGate
                        ? stats + " | GATE OPEN — HOLD DOOR 2s"
                        : stats + " | GATE READY — ALL TO DOOR";
                }

                if (c != null && c.trueNameSpoken)
                {
                    return c.suppressed
                        ? stats + " | TRUE NAME SPOKEN · SUPPRESSED"
                        : stats + " | TRUE NAME SPOKEN — SUPPRESS OR OFFER";
                }

                return stats + " | OFFER AT DOOR OR NAME AT SPINE";
            }

            return string.IsNullOrEmpty(phase) ? "" : "CERBERUS: " + phase.ToUpperInvariant();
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

        public static string GetTributeNodeId(CerberusGateView view)
        {
            return (view != null && view.cerberus != null && !string.IsNullOrEmpty(view.cerberus.tributeNodeId))
                ? view.cerberus.tributeNodeId
                : DefaultTributeNodeId;
        }

        public static string GetMirrorNodeId(CerberusGateView view)
        {
            return (view != null && view.cerberus != null && !string.IsNullOrEmpty(view.cerberus.mirrorNodeId))
                ? view.cerberus.mirrorNodeId
                : DefaultMirrorNodeId;
        }

        public static string GetNodeForHoldKind(CerberusGateView view, string holdKind)
        {
            if (string.Equals(holdKind, HoldKindMirror, StringComparison.OrdinalIgnoreCase))
            {
                return GetMirrorNodeId(view);
            }
            return GetTributeNodeId(view);
        }

        public static float ComputeHoldProgress01(CerberusHoldState hold, float localElapsedSec)
        {
            float elapsedProgress = Mathf.Clamp01(Mathf.Max(0f, localElapsedSec) / RitualHoldDurationSeconds);
            if (hold != null && hold.completeAt > hold.startedAt && hold.remainingMs >= 0)
            {
                float totalMs = Mathf.Max(1f, hold.completeAt - hold.startedAt);
                float serverProgress = Mathf.Clamp01(1f - (hold.remainingMs / totalMs));
                return Mathf.Max(elapsedProgress, serverProgress);
            }
            return elapsedProgress;
        }

        private static bool IsActiveHoldWindowValid(CerberusGateView view, string holdKind)
        {
            if (view == null || view.cerberus == null) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsFailed(view)) return false;

            if (string.Equals(holdKind, HoldKindMirror, StringComparison.OrdinalIgnoreCase))
            {
                return view.cerberus.mirrorAvailable &&
                       view.cerberus.trueNameSpoken &&
                       view.cerberus.suppressed &&
                       FindCarriedUsableMirror(view) != null;
            }

            if (string.Equals(holdKind, HoldKindGate, StringComparison.OrdinalIgnoreCase))
            {
                return view.cerberus.gateReady && view.cerberus.allLivingAtGate;
            }

            if (string.Equals(holdKind, HoldKindTribute, StringComparison.OrdinalIgnoreCase))
            {
                int req = view.cerberus.tributesRequired > 0 ? view.cerberus.tributesRequired : DefaultTributesRequired;
                return !view.cerberus.gateReady &&
                       view.cerberus.tributesDelivered < req &&
                       HasTributeWitness(view) &&
                       FindCarriedUsableObol(view) != null;
            }

            return false;
        }

        private static string GetActiveHoldTouchLabel(string holdKind)
        {
            if (string.Equals(holdKind, HoldKindMirror, StringComparison.OrdinalIgnoreCase)) return "HOLDING MIRROR BANISH...";
            if (string.Equals(holdKind, HoldKindGate, StringComparison.OrdinalIgnoreCase)) return "HOLDING GATE PASS...";
            return "HOLDING OBOL TRIBUTE...";
        }

        private static string SelectNearestStrikeTarget(CerberusGateView view, bool includeCerberus)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeCerberus && string.Equals(id, CerberusTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        CerberusEnemyState enemy = view.enemies[e];
                        if (enemy != null && enemy.alive &&
                            string.Equals(enemy.id, id, StringComparison.Ordinal) &&
                            string.Equals(enemy.nodeId, view.myNodeId, StringComparison.Ordinal))
                        {
                            return id;
                        }
                    }
                }
            }

            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                string id = view.strikeTargets[i];
                if (string.IsNullOrEmpty(id)) continue;
                if (!includeCerberus && string.Equals(id, CerberusTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }

            return null;
        }

        private static bool HasStrikeTarget(CerberusGateView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool IsObolItem(CerberusItemState item)
        {
            if (item == null) return false;
            return string.Equals(item.typeId, ObolTypeId, StringComparison.OrdinalIgnoreCase) ||
                   (!string.IsNullOrEmpty(item.id) && item.id.StartsWith("obol-", StringComparison.OrdinalIgnoreCase));
        }

        private static bool IsMirrorItem(CerberusItemState item)
        {
            if (item == null) return false;
            return string.Equals(item.id, ObsidianMirrorId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, ObsidianMirrorTypeId, StringComparison.OrdinalIgnoreCase);
        }

        private static CerberusItemState FindBestStagedItemAtNode(List<CerberusItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            CerberusItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                CerberusItemState item = items[i];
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

        private static int PickupPriority(CerberusItemState item)
        {
            if (IsMirrorItem(item)) return 0;
            if (IsObolItem(item)) return 1;
            return 2;
        }

        private static bool IsCarriedByMe(CerberusGateView view, CerberusItemState item)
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

        private static CerberusItemState FindCarriedUsableObol(CerberusGateView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                CerberusItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsObolItem(item)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }
            return null;
        }

        private static CerberusItemState FindCarriedUsableMirror(CerberusGateView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                CerberusItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsMirrorItem(item)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<CerberusEnemyState> enemies)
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

        private static CerberusHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new CerberusHoldState(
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

        private static void ParseHolds(JArray arr, List<CerberusHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                CerberusHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParsePlayers(JArray arr, List<CerberusPlayerSummary> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = id;
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                bool downed = SafeBool(obj["downed"], false);
                bool connected = SafeBool(obj["connected"], true);

                dest.Add(new CerberusPlayerSummary(id, name, nodeId, downed, connected));
            }
        }

        private static void ParseItems(JArray arr, List<CerberusItemState> dest)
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

                dest.Add(new CerberusItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<CerberusEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "cerberus-pup";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new CerberusEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Location-first, minimal-touch hands-free AR presenter for Cerberus H5-03 (<c>H5-03.cerberus-gate</c>):
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Phone slash strikes nearest target in authoritative <c>strikeTargets</c> (Pups / Gate Hounds / <c>"cerberus"</c>)
    ///   - Phone poke / Volume Up in R3 at <c>spine</c> when <c>!trueNameSpoken</c> invokes <c>SpeakTrueName()</c>
    ///   - Compact single-tap <c>"SPEAK TRUE NAME"</c> fallback pill when eligible at <c>spine</c> and <c>!HasNativeVolumeBridge</c>
    ///   - Proximity steady dwell (0.6 s, 1.0 s backoff) auto-picks up staged <c>obol-*</c> and <c>obsidian-mirror</c>
    ///   - R3-only proximity + gaze auto-dwell rituals (priority: Mirror Banish at <c>spine</c>, Gate Pass at <c>tribute-door</c>,
    ///     witnessed Obol Tribute at <c>tribute-door</c>; 2.0 s each)
    /// - Minimal HUD (<c>sortingOrder = 457</c>, y: 0.33..0.42): HP, Marks X/3, Tributes X/3, Gate/True-Name status, 2 s progress bar
    /// - World-space URP Unlit rings for <c>tribute-door</c> (Gate) and <c>spine</c> (Obsidian Mirror) + 16-slot recycled Pup/Hound markers;
    ///   zero per-frame allocations.
    /// </summary>
    public sealed class CerberusGateArPresenter : MonoBehaviour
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

        [Header("Ritual & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = CerberusGateLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color gateLockedAmberColor = new Color(0.92f, 0.54f, 0.14f, 0.56f);
        [SerializeField] private Color gateReadyEmeraldColor = new Color(0.16f, 0.90f, 0.48f, 0.78f);
        [SerializeField] private Color mirrorLockedVioletColor = new Color(0.54f, 0.32f, 0.86f, 0.54f);
        [SerializeField] private Color mirrorReadyCyanColor = new Color(0.24f, 0.84f, 0.98f, 0.82f);
        [SerializeField] private Color completedGoldColor = new Color(0.98f, 0.88f, 0.42f, 0.84f);
        [SerializeField] private Color cerberusPupColor = new Color(0.84f, 0.34f, 0.20f, 0.78f);
        [SerializeField] private Color gateHoundColor = new Color(0.68f, 0.22f, 0.44f, 0.82f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.24f, 0.28f, 0.88f);

        private static readonly Color BannerBgColor = new Color(0.08f, 0.06f, 0.10f, 0.86f);
        private static readonly Color BannerMirrorBgColor = new Color(0.14f, 0.24f, 0.44f, 0.92f);
        private static readonly Color BannerGateBgColor = new Color(0.10f, 0.34f, 0.22f, 0.92f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color ProgressFillColor = new Color(0.92f, 0.62f, 0.18f, 0.94f);
        private static readonly Color PickupBtnColor = new Color(0.20f, 0.48f, 0.76f, 0.94f);
        private static readonly Color MirrorBtnColor = new Color(0.22f, 0.62f, 0.88f, 0.96f);
        private static readonly Color GateBtnColor = new Color(0.14f, 0.70f, 0.44f, 0.96f);
        private static readonly Color TributeBtnColor = new Color(0.82f, 0.56f, 0.16f, 0.96f);
        private static readonly Color TrueNameBtnColor = new Color(0.56f, 0.30f, 0.84f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.78f, 0.24f, 0.26f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.18f, 0.78f, 0.50f, 0.96f);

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
        private RingVisual _gateRing;
        private RingVisual _mirrorRing;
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
        private CerberusGateView _cerberusView = new CerberusGateView();
        private CerberusActionRecommendation _currentRec = CerberusActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _ritualGazeTracker;
        private GazeLockState _lastRitualGaze;
        private string _lastGazeTargetNode;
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
        private string _lastProgressHoldKind = "";
        private float _lastRitualFill = -1f;
        private string _lastBannerText = "";

        // ---- HUD (sortingOrder = 457, y: 0.33..0.42) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _ritualProgressRoot;
        private RectTransform _ritualProgressFill;
        private Text _ritualProgressText;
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
        public CerberusGateView CurrentView => _cerberusView;
        public CerberusActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsCerberusActive();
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
            if (!handsFreeMode || !IsCerberusActive() || IsActionsGated()) return;

            if (CerberusGateLogic.CanSpeakTrueName(_cerberusView, actionsGated: false))
            {
                if (client != null && client.SpeakTrueName())
                {
                    _uiDirty = true;
                }
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsCerberusActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!CerberusGateLogic.ResolveHandsFreeCombatAction(_cerberusView, actionsGated: false, out CerberusCombatCommand cmd))
            {
                return;
            }

            if (cmd.kind == CerberusCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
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
            if (!handsFreeMode || !IsCerberusActive() || IsActionsGated()) return;
            if (CerberusGateLogic.CanSpeakTrueName(_cerberusView, actionsGated: false))
            {
                if (client != null && client.SpeakTrueName())
                {
                    _uiDirty = true;
                }
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsCerberusActive() || client == null) return;
            if (_cerberusView == null || _cerberusView.downed || !CerberusGateLogic.IsMovingPhase(_cerberusView.phase) || IsActionsGated()) return;

            string gazeNode = (_lastRitualGaze.inRange && _lastRitualGaze.inCone && !string.IsNullOrEmpty(_lastGazeTargetNode))
                ? _lastGazeTargetNode
                : _cerberusView.myNodeId;
            int steadyMs = Mathf.RoundToInt(Mathf.Max(0f, motion.StillnessSeconds) * 1000f);
            int gazeDwellMs = Mathf.RoundToInt(Mathf.Max(0f, _lastRitualGaze.dwellSeconds) * 1000f);

            client.ReportMotion(
                motion.SpeedMps,
                motion.LateralImpulseMeters,
                motion.VerticalDipMeters,
                motion.IsStill,
                steadyMs,
                gazeNode,
                _lastRitualGaze.locked,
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
                _ritualGazeTracker.Reset();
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
            _ritualGazeTracker.Reset();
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
                _ritualGazeTracker.Reset();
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
                _nextBeginRetryAt = now + CerberusGateLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    CerberusGateLogic.CanAdoptServerHold(_cerberusView, currentlyHolding: false, _lastCancelledChannelId, out CerberusHoldState adopted))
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

            if (CerberusGateLogic.IsBeginHoldErrorCode(code))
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
                    _nextBeginRetryAt = now + CerberusGateLogic.BeginRetryBackoffSeconds;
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
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "WITNESS_REQUIRED", StringComparison.Ordinal) ||
                 string.Equals(code, "ALL_PLAYERS_AT_GATE_REQUIRED", StringComparison.Ordinal) ||
                 string.Equals(code, "TRUE_NAME_REQUIRED", StringComparison.Ordinal) ||
                 string.Equals(code, "CERBERUS_NOT_SUPPRESSED", StringComparison.Ordinal) ||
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
            if (view == null || !view.IsCerberusHaunt)
            {
                _cerberusView = new CerberusGateView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _ritualGazeTracker.Reset();
                _lastGazeTargetNode = null;
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _cerberusView = CerberusGateLogic.Parse(view.raw);
            if (!_cerberusView.IsCerberus)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                _ritualGazeTracker.Reset();
                _lastGazeTargetNode = null;
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _cerberusView.phase;
            bool isWin = CerberusGateLogic.IsCompleted(_cerberusView);
            _lastActivePlay = CerberusGateLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_cerberusView.strikeTargets != null)
            {
                for (int i = 0; i < _cerberusView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_cerberusView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_cerberusView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<CerberusEnemyState> enemies = _cerberusView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                CerberusEnemyState e = enemies[i];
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
                CerberusEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "CerberusEnemy_" + e.id;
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
            if (_cerberusView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_cerberusView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_cerberusView.activeHold != null &&
                        CerberusGateLogic.IsCerberusHoldKind(_cerberusView.activeHold.kind) &&
                        !string.IsNullOrEmpty(_cerberusView.activeHold.id))
                    {
                        string cancelledId = _cerberusView.activeHold.id;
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
                    CerberusGateLogic.CanAdoptServerHold(_cerberusView, currentlyHolding: false, _lastCancelledChannelId, out CerberusHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_cerberusView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_cerberusView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_cerberusView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_cerberusView.activeHold.id))
                {
                    _holdChannelId = _cerberusView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_cerberusView.activeHold.kind))
                {
                    _holdKind = _cerberusView.activeHold.kind;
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
            if (!IsCerberusActive())
            {
                if (_holding) ClearHoldState();
                _ritualGazeTracker.Reset();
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
                TickHandsFreeAutoRitual(now, dt, gated);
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

            CerberusItemState item = CerberusGateLogic.FindAutoPickupItem(_cerberusView, actionsGated: false);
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

        private void TickHandsFreeAutoRitual(float now, float dt, bool gated)
        {
            RefreshNodesIfNeeded();

            string targetNode = null;
            bool ritualEligible = false;

            if (_holding)
            {
                targetNode = CerberusGateLogic.GetNodeForHoldKind(_cerberusView, _holdKind);
                ritualEligible = !gated && !_cerberusView.downed &&
                                 string.Equals(_cerberusView.phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                                 string.Equals(_cerberusView.myNodeId, targetNode, StringComparison.Ordinal);
            }
            else
            {
                CerberusRitualTargetKind eligible = CerberusGateLogic.ResolveEligibleRitualTarget(
                    _cerberusView, gated, out string eligibleNode, out _);
                if (eligible != CerberusRitualTargetKind.None)
                {
                    targetNode = eligibleNode;
                    ritualEligible = true;
                }
            }

            if (!string.Equals(_lastGazeTargetNode, targetNode, StringComparison.Ordinal))
            {
                _ritualGazeTracker.Reset();
                _lastGazeTargetNode = targetNode;
            }

            GazeLockState gaze;
            if (!ritualEligible || string.IsNullOrEmpty(targetNode))
            {
                bool wasEngaged = _ritualGazeTracker.engaged;
                _ritualGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(targetNode, out Vector3 targetRoomPos))
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                Vector3 camForward = motion.RoomRotation * Vector3.forward;
                gaze = handsFreeController.Detector.EvaluateGazeDwell(
                    ref _ritualGazeTracker,
                    motion.RoomPosition,
                    camForward,
                    targetRoomPos,
                    dt,
                    motion.IsStill,
                    SpatialMotionDetector.DefaultGazeMaxDistanceMeters,
                    SpatialMotionDetector.DefaultGazeMaxAngleDeg,
                    gazeLockRequiredSeconds,
                    requireStillness: true);
            }
            else
            {
                bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
                if (isStill)
                {
                    _ritualGazeTracker.engaged = true;
                    _ritualGazeTracker.dwellSeconds += dt;
                    gaze = new GazeLockState
                    {
                        inRange = true,
                        inCone = true,
                        dwellSeconds = _ritualGazeTracker.dwellSeconds,
                        locked = _ritualGazeTracker.dwellSeconds >= Mathf.Max(0.1f, gazeLockRequiredSeconds),
                        cancelled = false
                    };
                }
                else
                {
                    bool wasEngaged = _ritualGazeTracker.engaged;
                    _ritualGazeTracker.Reset();
                    gaze = new GazeLockState { cancelled = wasEngaged };
                }
            }

            _lastRitualGaze = gaze;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            CerberusAutoRitualDecision step = CerberusGateLogic.EvaluateAutoRitualStep(
                _cerberusView,
                gated,
                isStopped,
                gaze,
                _holding,
                _holdKind,
                _holdChannelId,
                elapsed,
                _nextAckAt,
                now,
                _finishSent,
                _finishRetryAfter,
                _nextBeginRetryAt);

            switch (step.action)
            {
                case CerberusAutoRitualAction.BeginMirrorBanish:
                    if (client != null && client.BeginMirrorBanish(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, CerberusGateLogic.HoldKindMirror);
                        _uiDirty = true;
                    }
                    break;

                case CerberusAutoRitualAction.BeginGatePass:
                    if (client != null && client.BeginGatePass())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, CerberusGateLogic.HoldKindGate);
                        _uiDirty = true;
                    }
                    break;

                case CerberusAutoRitualAction.BeginTribute:
                    if (client != null && client.BeginCerberusTribute(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, CerberusGateLogic.HoldKindTribute);
                        _uiDirty = true;
                    }
                    break;

                case CerberusAutoRitualAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case CerberusAutoRitualAction.FinishMirrorBanish:
                    _finishSent = true;
                    if (client != null) client.FinishMirrorBanish(step.channelId);
                    break;

                case CerberusAutoRitualAction.FinishGatePass:
                    _finishSent = true;
                    if (client != null) client.FinishGatePass(step.channelId);
                    break;

                case CerberusAutoRitualAction.FinishTribute:
                    _finishSent = true;
                    if (client != null) client.FinishCerberusTribute(step.channelId);
                    break;

                case CerberusAutoRitualAction.CancelHold:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeRitualBar(step.progress01, gaze);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _cerberusView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_cerberusView.downed;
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

            float progress = CerberusGateLogic.ComputeHoldProgress01(_cerberusView.activeHold, elapsed);
            bool readyToFinish = elapsed >= CerberusGateLogic.RitualHoldDurationSeconds ||
                                 (_cerberusView.activeHold != null && _cerberusView.activeHold.completeAt > 0L &&
                                  _cerberusView.activeHold.remainingMs <= 0 &&
                                  elapsed >= CerberusGateLogic.RitualHoldDurationSeconds * 0.85f);

            if (!_finishSent && now >= _finishRetryAfter && readyToFinish)
            {
                _finishSent = true;
                if (client != null)
                {
                    if (string.Equals(_holdKind, CerberusGateLogic.HoldKindMirror, StringComparison.OrdinalIgnoreCase))
                    {
                        client.FinishMirrorBanish(_holdChannelId);
                    }
                    else if (string.Equals(_holdKind, CerberusGateLogic.HoldKindGate, StringComparison.OrdinalIgnoreCase))
                    {
                        client.FinishGatePass(_holdChannelId);
                    }
                    else
                    {
                        client.FinishCerberusTribute(_holdChannelId);
                    }
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            SetHoldBar(progress);

            int tenths = Mathf.RoundToInt(Mathf.Min(CerberusGateLogic.RitualHoldDurationSeconds, elapsed) * 10f);
            string kindKey = _holdKind ?? "";
            if (_actionButtonLabel != null &&
                (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent || !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                string prefix = GetHoldTitle(kindKey);
                _actionButtonLabel.text = _finishSent
                    ? prefix + " (FINISHING...)"
                    : string.Format("{0} {1:0.0}s/2s", prefix, tenths * 0.1f);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsCerberusActive())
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

            UpdateGateAndMirrorRings(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsCerberusActive()
        {
            return client != null && client.View != null && client.View.IsCerberusHaunt &&
                   _cerberusView != null && _cerberusView.IsCerberus;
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
            if (handsFreeMode || !IsCerberusActive() || IsActionsGated() || _holding) return;

            CerberusActionRecommendation rec = CerberusGateLogic.ResolvePrimaryAction(_cerberusView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == CerberusActionKind.BeginMirrorBanish)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginMirrorBanish(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, CerberusGateLogic.HoldKindMirror);
            }
            else if (rec.kind == CerberusActionKind.BeginGatePass)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginGatePass()) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, CerberusGateLogic.HoldKindGate);
            }
            else if (rec.kind == CerberusActionKind.BeginTribute)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginCerberusTribute(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, CerberusGateLogic.HoldKindTribute);
            }
            else if (rec.kind == CerberusActionKind.ContinueHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.channelId, serverSeen: true, viaTouch: true, now, rec.holdKind);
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
            if (!IsCerberusActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                if (CerberusGateLogic.ShouldShowSpeakTrueNameFallbackButton(
                        _cerberusView, actionsGated: false, handsFreeMode: true, hasNativeVolumeBridge))
                {
                    if (client.SpeakTrueName())
                    {
                        _uiDirty = true;
                    }
                }
                return;
            }

            CerberusActionRecommendation rec = CerberusGateLogic.ResolvePrimaryAction(_cerberusView, actionsGated: false);
            if (rec.requiresHold || rec.kind == CerberusActionKind.None) return;

            switch (rec.kind)
            {
                case CerberusActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case CerberusActionKind.SpeakTrueName:
                    if (client.SpeakTrueName())
                    {
                        _uiDirty = true;
                    }
                    break;
                case CerberusActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now, string holdKind)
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
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(CerberusHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _cerberusView != null && _cerberusView.activeHold != null)
            {
                channel = _cerberusView.activeHold.id;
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
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("CerberusGateHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, GameTypeArOverlay at y 0.87..0.93, and REC HUD at y > 0.90).
            var rootGo = new GameObject("CerberusHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.54f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 26, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 14;
            _bannerText.resizeTextMaxSize = 26;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            var progGo = new GameObject("HandsFreeRitualProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.48f);
            _ritualProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _ritualProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_ritualProgressFill, 0f, 0f, 0f, 1f);

            _ritualProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _ritualProgressText.resizeTextForBestFit = true;
            _ritualProgressText.resizeTextMinSize = 15;
            _ritualProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_ritualProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            _actionButton = B4Ui.MakeButton(rootGo.transform, "CerberusFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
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

        private void UpdateHandsFreeRitualBar(float ritualProgress01, GazeLockState gaze)
        {
            if (_ritualProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_ritualProgressRoot.activeSelf != showBar)
            {
                _ritualProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastProgressHoldKind = "";
                _lastRitualFill = -1f;
                return;
            }

            float fill = _holding
                ? Mathf.Clamp01(ritualProgress01)
                : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_ritualProgressFill != null && Mathf.Abs(fill - _lastRitualFill) > 0.005f)
            {
                _lastRitualFill = fill;
                _ritualProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int tenths = _holding
                ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Clamp01(ritualProgress01) * CerberusGateLogic.RitualHoldDurationSeconds * 10f))
                : -2;
            string kindKey = _holdKind ?? "";

            if (_ritualProgressText != null &&
                (tenths != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent ||
                 !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                if (_holding)
                {
                    string title = GetHoldTitle(kindKey);
                    _ritualProgressText.text = _finishSent
                        ? title + ": FINISHING..."
                        : string.Format("{0} {1:0.0}s/2s — KEEP STEADY GAZE", title, tenths * 0.1f);
                }
                else
                {
                    _ritualProgressText.text = "LOCKING GAZE — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsCerberusActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                bool mirrorReady = _cerberusView.cerberus != null && _cerberusView.cerberus.mirrorAvailable;
                bool gateReady = _cerberusView.cerberus != null && _cerberusView.cerberus.gateReady;
                if (mirrorReady) _bannerBg.color = BannerMirrorBgColor;
                else if (gateReady) _bannerBg.color = BannerGateBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = CerberusGateLogic.FormatStatusBanner(_cerberusView);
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

            _currentRec = CerberusGateLogic.ResolvePrimaryAction(_cerberusView, gated);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showTrueNameFallback = handsFreeMode && !_holding &&
                CerberusGateLogic.ShouldShowSpeakTrueNameFallbackButton(
                    _cerberusView, gated, handsFreeMode: true, hasNativeVolumeBridge);

            if (_actionButton != null)
            {
                bool showButton = showTrueNameFallback || (!handsFreeMode && (_holding || _currentRec.kind != CerberusActionKind.None));
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    if (showTrueNameFallback)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = TrueNameBtnColor;
                        if (_actionButtonLabel != null) _actionButtonLabel.text = CerberusGateLogic.SpeakTrueNameFallbackLabel;
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding &&
                                                 _currentRec.kind == CerberusActionKind.StrikeEnemy &&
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

            if ((!handsFreeMode || showTrueNameFallback) && _ritualProgressRoot != null && _ritualProgressRoot.activeSelf)
            {
                _ritualProgressRoot.SetActive(false);
            }
        }

        private static string GetHoldTitle(string holdKind)
        {
            if (string.Equals(holdKind, CerberusGateLogic.HoldKindMirror, StringComparison.OrdinalIgnoreCase)) return "MIRROR BANISH";
            if (string.Equals(holdKind, CerberusGateLogic.HoldKindGate, StringComparison.OrdinalIgnoreCase)) return "GATE PASS";
            return "OBOL TRIBUTE";
        }

        private static Color ResolveActionColor(CerberusActionKind kind)
        {
            switch (kind)
            {
                case CerberusActionKind.ContinueHold: return HoldActiveBtnColor;
                case CerberusActionKind.PickupItem: return PickupBtnColor;
                case CerberusActionKind.BeginMirrorBanish: return MirrorBtnColor;
                case CerberusActionKind.BeginGatePass: return GateBtnColor;
                case CerberusActionKind.BeginTribute: return TributeBtnColor;
                case CerberusActionKind.SpeakTrueName: return TrueNameBtnColor;
                case CerberusActionKind.StrikeEnemy: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsCerberusActive()) return false;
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

        private void UpdateGateAndMirrorRings(bool frozen, float pulse)
        {
            CerberusBossState cerb = _cerberusView.cerberus;
            bool isWin = CerberusGateLogic.IsCompleted(_cerberusView);

            // 1. Tribute / Gate ring at tribute-door
            string gateNode = CerberusGateLogic.GetTributeNodeId(_cerberusView);
            if (!_lastActivePlay || string.IsNullOrEmpty(gateNode) ||
                !_nodeRoom.TryGetValue(gateNode, out Vector3 gateRoomPos) ||
                !_location.TryRoomToWorldPosition(gateRoomPos, out Vector3 gateWorldPos))
            {
                SetRingShown(_gateRing, false);
            }
            else
            {
                if (_gateRing == null)
                {
                    _gateRing = CreateOctagonalRing("tribute_gate", 0.52f, gateLockedAmberColor);
                }

                gateWorldPos.y += groundYOffset;
                _gateRing.root.position = gateWorldPos;

                Color col;
                float alpha;
                if (isWin)
                {
                    col = completedGoldColor;
                    alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
                }
                else if (cerb != null && cerb.gateReady)
                {
                    col = gateReadyEmeraldColor;
                    alpha = Mathf.Clamp(0.45f + 0.35f * (frozen ? 0.5f : pulse), 0.30f, 0.86f);
                }
                else
                {
                    col = gateLockedAmberColor;
                    alpha = Mathf.Clamp(0.36f + 0.24f * (frozen ? 0.5f : pulse), 0.28f, 0.72f);
                }

                ApplyColor(_gateRing.mat, col, alpha);
                SetRingShown(_gateRing, true);
            }

            // 2. Obsidian Mirror / True-Name ring at spine
            string mirrorNode = CerberusGateLogic.GetMirrorNodeId(_cerberusView);
            if (!_lastActivePlay || string.IsNullOrEmpty(mirrorNode) ||
                !_nodeRoom.TryGetValue(mirrorNode, out Vector3 mirrorRoomPos) ||
                !_location.TryRoomToWorldPosition(mirrorRoomPos, out Vector3 mirrorWorldPos))
            {
                SetRingShown(_mirrorRing, false);
            }
            else
            {
                if (_mirrorRing == null)
                {
                    _mirrorRing = CreateOctagonalRing("spine_mirror", 0.46f, mirrorLockedVioletColor);
                }

                mirrorWorldPos.y += groundYOffset;
                _mirrorRing.root.position = mirrorWorldPos;

                Color col;
                float alpha;
                if (isWin)
                {
                    col = completedGoldColor;
                    alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
                }
                else if (cerb != null && cerb.mirrorAvailable)
                {
                    col = mirrorReadyCyanColor;
                    alpha = Mathf.Clamp(0.48f + 0.36f * (frozen ? 0.5f : pulse), 0.32f, 0.88f);
                }
                else
                {
                    col = mirrorLockedVioletColor;
                    alpha = Mathf.Clamp(0.32f + 0.22f * (frozen ? 0.5f : pulse), 0.25f, 0.68f);
                }

                ApplyColor(_mirrorRing.mat, col, alpha);
                SetRingShown(_mirrorRing, true);
            }
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = CerberusGateLogic.IsCompleted(_cerberusView);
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
                bool isHound = string.Equals(slot.kind, "gate-hound", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isHound ? 0.52f : 0.40f;
                float hover = (isHound ? 0.04f : 0.05f) * Mathf.Sin(_animT * (isHound ? 2.0f : 2.4f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isHound ? gateHoundColor : cerberusPupColor);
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
                _arRoot = new GameObject("HauntCerberusArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("CerberusRing_" + tag);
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
            var rootGo = new GameObject("CerberusEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.40f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = cerberusPupColor;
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
            SetRingShown(_gateRing, false);
            SetRingShown(_mirrorRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
