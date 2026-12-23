using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Troll H9-03 <c>items</c> (<c>bless-stone-01..</c>, <c>BLESS_STONE</c>).</summary>
    [Serializable]
    public sealed class TrollItemState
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

        public TrollItemState() { }

        public TrollItemState(string id, string typeId, string label, string state, string nodeId, string carriedBy, int uses, bool spent, bool reusable = false)
        {
            this.id = id;
            this.typeId = typeId;
            this.label = label;
            this.state = state;
            this.nodeId = nodeId;
            this.carriedBy = carriedBy;
            this.uses = uses;
            this.spent = spent;
            this.reusable = reusable;
        }
    }

    /// <summary>Parsed gnome entry from <c>haunt.enemies</c> (crouched in corners / harassing the circuit holder).</summary>
    [Serializable]
    public sealed class TrollEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public bool crouched;
        public bool harass;
        public long stumbledUntil;

        public TrollEnemyState() { }

        public TrollEnemyState(string id, string kind, string nodeId, int health, bool alive, bool crouched = false, bool harass = false, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.crouched = crouched;
            this.harass = harass;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Public player summary from <c>players</c> (carries <c>stone</c>).</summary>
    [Serializable]
    public sealed class TrollPlayerSummary
    {
        public string id;
        public string name;
        public string nodeId;
        public bool downed;
        public bool stone;
        public bool connected = true;

        public TrollPlayerSummary() { }

        public TrollPlayerSummary(string id, string name = "", string nodeId = "", bool downed = false, bool stone = false, bool connected = true)
        {
            this.id = id;
            this.name = name;
            this.nodeId = nodeId;
            this.downed = downed;
            this.stone = stone;
            this.connected = connected;
        }
    }

    /// <summary>Parsed active hold channel from <c>you.hold</c> or <c>haunt.holds</c> (bless holds also carry <c>targetId</c>).</summary>
    [Serializable]
    public sealed class TrollHoldState
    {
        public string id;
        public string kind;
        public string playerId;
        public string targetId;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public TrollHoldState() { }

        public TrollHoldState(string id, string kind, string playerId, string targetId, string itemId, string nodeId, long startedAt, long completeAt, long leaseExpiresAt, int remainingMs)
        {
            this.id = id;
            this.kind = kind;
            this.playerId = playerId;
            this.targetId = targetId;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Telegraphed attack from <c>haunt.attacks</c> (gnome-ambush / troll-club).</summary>
    [Serializable]
    public sealed class TrollAttackState
    {
        public string id;
        public string kind;
        public string creatureId;
        public string targetId;
        public int hitInMs;

        public TrollAttackState() { }

        public TrollAttackState(string id, string kind, string creatureId, string targetId, int hitInMs)
        {
            this.id = id;
            this.kind = kind;
            this.creatureId = creatureId;
            this.targetId = targetId;
            this.hitInMs = hitInMs;
        }
    }

    /// <summary>Active revive channel from <c>haunt.revives[]</c> (<c>reviverId</c>/<c>targetId</c>/<c>remainingMs</c>): a reviver is busy and cannot start another channel.</summary>
    [Serializable]
    public sealed class TrollReviveState
    {
        public string reviverId;
        public string targetId;
        public int remainingMs;

        public TrollReviveState() { }

        public TrollReviveState(string reviverId, string targetId, int remainingMs)
        {
            this.reviverId = reviverId;
            this.targetId = targetId;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>One riddle part. An OPEN part (R3 only) carries <c>prompt</c> + <c>options</c>; a SOLVED part carries <c>solvedWith</c>; LOCKED carries nothing.</summary>
    [Serializable]
    public sealed class TrollRiddlePart
    {
        public int part;
        public string status = "LOCKED";
        public string prompt = "";
        public List<string> options = new List<string>();
        public string solvedBy = "";
        public string solvedWith = "";
        public int wrongCount;

        public bool IsOpen => string.Equals(status, "OPEN", StringComparison.OrdinalIgnoreCase);
        public bool IsSolved => string.Equals(status, "SOLVED", StringComparison.OrdinalIgnoreCase);
    }

    [Serializable]
    public sealed class TrollRiddleState
    {
        public string nodeId = TrollTollLogic.DefaultRiddleNodeId;
        public int totalParts = TrollTollLogic.DefaultRiddleParts;
        public int solvedParts;
        public int currentPart = 1;
        public bool complete;
        public int wrongAttempts;
        public bool sequentialSolo;
        public List<TrollRiddlePart> parts = new List<TrollRiddlePart>();
    }

    [Serializable]
    public sealed class TrollCircuitState
    {
        public string nodeId = TrollTollLogic.DefaultCircuitNodeId;
        public int durationMs = TrollTollLogic.CircuitDurationMs;
        public bool powered;
        public string holderId = "";
        public int circuitsPowered = 4;
        public int circuitsRequired = 5;
    }

    [Serializable]
    public sealed class TrollTollState
    {
        public bool ready;
        public string bridgeNodeId = TrollTollLogic.DefaultBridgeNodeId;
        public string wardNodeId = TrollTollLogic.DefaultWardNodeId;
        public int bridgeDurationMs = TrollTollLogic.CrossingDurationMs;
        public int crossingMs;
        public string crossingHolderId = "";
        public string wardHolderId = "";
        public bool wardRequired = true;
        public bool wardActive;
        public bool crossingActive;
        public bool paused;
        public bool paid;
    }

    /// <summary>Parsed Troll boss &amp; toll state from <c>haunt.troll</c>.</summary>
    [Serializable]
    public sealed class TrollBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public bool soloMode;
        public int stoneCount;
        public List<string> stoneIds = new List<string>();
        public bool soloThawUsed;
        public int soloThawRemainingMs = -1;
        public TrollRiddleState riddle = new TrollRiddleState();
        public TrollCircuitState circuit = new TrollCircuitState();
        public TrollTollState toll = new TrollTollState();
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Jotunn Troll H9-03 Pay the Toll state.</summary>
    [Serializable]
    public sealed class TrollTollView
    {
        public string scenarioId = "minotaur";
        public bool IsTroll => string.Equals(scenarioId, TrollTollLogic.TrollScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        /// <summary>Private <c>you.stone</c>: petrified players cannot act until blessed (or the solo self-thaw fires).</summary>
        public bool stone;
        /// <summary>Remaining self-thaw time in ms from <c>you.thawRemainingMs</c> (solo, once per run); -1 when none is pending.</summary>
        public int selfThawRemainingMs = -1;
        public int hp = 100;
        public int sanity = 100;
        public string trollNodeId = "";
        public TrollBossState troll = new TrollBossState();
        public TrollHoldState activeHold;
        public bool circuitInProgressByOther;
        public bool crossingInProgressByOther;
        public bool wardInProgressByOther;
        public List<TrollHoldState> holds = new List<TrollHoldState>();
        public List<TrollReviveState> revives = new List<TrollReviveState>();
        public List<TrollPlayerSummary> players = new List<TrollPlayerSummary>();
        public List<TrollItemState> items = new List<TrollItemState>();
        public List<string> inventory = new List<string>();
        public List<TrollEnemyState> enemies = new List<TrollEnemyState>();
        public List<TrollAttackState> attacks = new List<TrollAttackState>();
        public List<string> strikeTargets = new List<string>();
    }

    public enum TrollActionKind
    {
        None,
        ContinueHold,
        PickupItem,
        BeginBless,
        BeginCircuit,
        BeginCrossing,
        BeginWard,
        Sidestep,
        StrikeEnemy
    }

    [Serializable]
    public sealed class TrollActionRecommendation
    {
        public TrollActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public bool requiresHold;

        public static TrollActionRecommendation None()
        {
            return new TrollActionRecommendation { kind = TrollActionKind.None, label = "" };
        }
    }

    public enum TrollQuickActionKind
    {
        None,
        ConfirmRiddle
    }

    public enum TrollCombatKind
    {
        None,
        StrikeEnemy
    }

    [Serializable]
    public struct TrollCombatCommand
    {
        public TrollCombatKind kind;
        public string targetId;
    }

    /// <summary>R3 proximity + gaze ritual target (priority: Bless a stone teammate &gt; Circuit &gt; Crossing &gt; Ward).</summary>
    public enum TrollRitualTargetKind
    {
        None,
        Bless,
        Circuit,
        Crossing,
        Ward
    }

    public enum TrollAutoRitualAction
    {
        None,
        BeginBless,
        BeginCircuit,
        BeginCrossing,
        BeginWard,
        SendHoldAck,
        FinishBless,
        FinishCircuit,
        FinishCrossing,
        CancelHold
    }

    [Serializable]
    public struct TrollAutoRitualDecision
    {
        public TrollAutoRitualAction action;
        public string holdKind;
        public string itemId;
        public string targetId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>Two-tap riddle card confirmation (a wrong answer petrifies, so a single stray tap never answers).</summary>
    [Serializable]
    public struct RiddleCardTapState
    {
        public int armedIndex;
        public int armedPart;
        public float armedAtSec;

        public static RiddleCardTapState Cleared()
        {
            return new RiddleCardTapState { armedIndex = -1, armedPart = 0, armedAtSec = 0f };
        }
    }

    /// <summary>
    /// Pure-C# parsing, riddle card mapping + tap confirmation, stone / bless gating, circuit / ward / crossing gating,
    /// authoritative <c>strikeTargets</c> targeting and auto-dwell step machine for Jotunn Troll H9-03
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class TrollTollLogic
    {
        public const string TrollScenarioId = "H9-03.troll-toll";
        public const string TollPaidOutcomeWon = "TROLL_TOLL_PAID";
        public const string AllStoneOutcomeFailed = "TROLL_ALL_STONE";
        public const string PartyWipedOutcomeFailed = "PARTY_WIPED";
        /// <summary>
        /// There is NO hardcoded riddle node. The engine decides it (it moved from the pass-through junction hall-fork to the standing
        /// room hall) and publishes it as <c>haunt.troll.riddle.nodeId</c>; until a snapshot states it the riddle UI stays off.
        /// </summary>
        public const string DefaultRiddleNodeId = "";
        public const string DefaultCircuitNodeId = "corner-a";
        public const string DefaultWardNodeId = "spine";
        public const string DefaultBridgeNodeId = "tribute-door";
        public const int DefaultRiddleParts = 3;
        public const int BlessDurationMs = 2000;
        public const float BlessDurationSeconds = 2.0f;
        public const int CircuitDurationMs = 3000;
        public const float CircuitDurationSeconds = 3.0f;
        public const int CrossingDurationMs = 2000;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const float FinishRetryBackoffSeconds = 0.6f;
        public const float GazeLossGraceSeconds = 1.2f;
        public const float RiddleTapWindowSeconds = 4.0f;
        public const float RiddleAnswerLockSeconds = 1.5f;
        public const float InterruptCueSeconds = 3.5f;

        public const string HoldKindBless = "troll-bless";
        public const string HoldKindCircuit = "troll-circuit";
        public const string HoldKindCrossing = "troll-crossing";
        public const string HoldKindWard = "troll-ward";

        public const string TrollTargetId = "troll";
        public const string BlessStoneTypeId = "BLESS_STONE";
        public const string GnomeAmbushKind = "gnome-ambush";
        public const string TrollClubKind = "troll-club";
        public const string ConfirmRiddleFallbackLabel = "CONFIRM ANSWER";

        public static TrollTollView Parse(JObject snap)
        {
            var view = new TrollTollView();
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

            int youThaw = -1;
            if (youObj != null)
            {
                view.myId = SafeString(youObj["id"]) ?? "";
                view.myNodeId = SafeString(youObj["nodeId"]) ?? "";
                view.downed = SafeBool(youObj["downed"], false);
                view.stone = SafeBool(youObj["stone"], false);
                view.hp = Math.Max(0, SafeInt(youObj["hp"], 100));
                view.sanity = Math.Max(0, SafeInt(youObj["sanity"], 100));
                youThaw = SafeInt(youObj["thawRemainingMs"], -1);
                ParseStringList(youObj["inventory"] as JArray, view.inventory);

                var holdObj = youObj["hold"] as JObject;
                if (holdObj != null)
                {
                    TrollHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null) view.activeHold = parsedHold;
                }
            }

            var trollCreature = snap["troll"] as JObject ?? snap["creature"] as JObject;
            if (trollCreature != null) view.trollNodeId = SafeString(trollCreature["nodeId"]) ?? "";

            if (hauntObj != null)
            {
                var tObj = hauntObj["troll"] as JObject ?? hauntObj["boss"] as JObject;
                if (tObj != null) ParseTroll(tObj, view.troll);

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    TrollHoldState h = view.holds[i];
                    if (h == null || string.Equals(h.playerId, view.myId, StringComparison.Ordinal)) continue;
                    if (string.Equals(h.kind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) view.circuitInProgressByOther = true;
                    else if (string.Equals(h.kind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase)) view.crossingInProgressByOther = true;
                    else if (string.Equals(h.kind, HoldKindWard, StringComparison.OrdinalIgnoreCase)) view.wardInProgressByOther = true;
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseAttacks(hauntObj["attacks"] as JArray, view.attacks);
                ParseRevives(hauntObj["revives"] as JArray, view.revives);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            // Self-thaw countdown: private per-player field first, then the shared solo-thaw block (only meaningful while I am stone).
            if (view.stone)
            {
                view.selfThawRemainingMs = youThaw >= 0 ? youThaw : view.troll.soloThawRemainingMs;
            }

            ParsePlayers(snap["players"] as JArray, view.players);
            ParseItems(snap["items"] as JArray, view.items);
            return view;
        }

        private static void ParseTroll(JObject tObj, TrollBossState t)
        {
            t.hp = Math.Max(0, SafeInt(tObj["hp"], 0));
            t.maxHp = Math.Max(0, SafeInt(tObj["maxHp"], 0));
            t.suppressed = SafeBool(tObj["suppressed"], false);
            t.suppressedRemainingMs = Math.Max(0, SafeInt(tObj["suppressedRemainingMs"], 0));
            t.soloMode = SafeBool(tObj["soloMode"], false);
            t.stoneCount = Math.Max(0, SafeInt(tObj["stoneCount"], 0));
            t.outcome = SafeString(tObj["outcome"]) ?? "";
            ParseStringList(tObj["stoneIds"] as JArray, t.stoneIds);

            var thawObj = tObj["soloThaw"] as JObject;
            if (thawObj != null)
            {
                t.soloThawUsed = SafeBool(thawObj["used"], false);
                t.soloThawRemainingMs = SafeInt(thawObj["remainingMs"], -1);
            }

            var rObj = tObj["riddle"] as JObject;
            if (rObj != null)
            {
                TrollRiddleState r = t.riddle;
                string rNode = SafeString(rObj["nodeId"]);
                r.nodeId = string.IsNullOrEmpty(rNode) ? (SafeString(tObj["riddleNodeId"]) ?? DefaultRiddleNodeId) : rNode; // never a hardcoded node
                int total = SafeInt(rObj["totalParts"], DefaultRiddleParts);
                r.totalParts = total > 0 ? total : DefaultRiddleParts;
                r.solvedParts = Math.Max(0, SafeInt(rObj["solvedParts"], 0));
                r.currentPart = Math.Max(0, SafeInt(rObj["currentPart"], 1));
                r.complete = SafeBool(rObj["complete"], false);
                r.wrongAttempts = Math.Max(0, SafeInt(rObj["wrongAttempts"], 0));
                r.sequentialSolo = SafeBool(rObj["sequentialSolo"], false);
                ParseRiddleParts(rObj["parts"] as JArray, r.parts);
            }
            else
            {
                string rNode = SafeString(tObj["riddleNodeId"]);
                if (!string.IsNullOrEmpty(rNode)) t.riddle.nodeId = rNode;
            }

            var cObj = tObj["circuit"] as JObject;
            if (cObj != null)
            {
                TrollCircuitState c = t.circuit;
                string cNode = SafeString(cObj["nodeId"]);
                c.nodeId = string.IsNullOrEmpty(cNode) ? (SafeString(tObj["circuitNodeId"]) ?? DefaultCircuitNodeId) : cNode;
                int dur = SafeInt(cObj["durationMs"], CircuitDurationMs);
                c.durationMs = dur > 0 ? dur : CircuitDurationMs;
                c.powered = SafeBool(cObj["powered"], false);
                c.holderId = SafeString(cObj["holderId"]) ?? "";
                c.circuitsPowered = Math.Max(0, SafeInt(cObj["circuitsPowered"], 4));
                int req = SafeInt(cObj["circuitsRequired"], 5);
                c.circuitsRequired = req > 0 ? req : 5;
            }

            var tollObj = tObj["toll"] as JObject;
            if (tollObj != null)
            {
                TrollTollState toll = t.toll;
                toll.ready = SafeBool(tollObj["ready"], false);
                string bNode = SafeString(tollObj["bridgeNodeId"]);
                toll.bridgeNodeId = string.IsNullOrEmpty(bNode) ? (SafeString(tObj["bridgeNodeId"]) ?? DefaultBridgeNodeId) : bNode;
                string wNode = SafeString(tollObj["wardNodeId"]);
                toll.wardNodeId = string.IsNullOrEmpty(wNode) ? (SafeString(tObj["wardNodeId"]) ?? DefaultWardNodeId) : wNode;
                int bdur = SafeInt(tollObj["bridgeDurationMs"], CrossingDurationMs);
                toll.bridgeDurationMs = bdur > 0 ? bdur : CrossingDurationMs;
                toll.crossingMs = Math.Max(0, SafeInt(tollObj["crossingMs"], 0));
                toll.crossingHolderId = SafeString(tollObj["crossingHolderId"]) ?? "";
                toll.wardHolderId = SafeString(tollObj["wardHolderId"]) ?? "";
                toll.wardRequired = SafeBool(tollObj["wardRequired"], true);
                toll.wardActive = SafeBool(tollObj["wardActive"], false);
                toll.crossingActive = SafeBool(tollObj["crossingActive"], false);
                toll.paused = SafeBool(tollObj["paused"], false);
                toll.paid = SafeBool(tollObj["paid"], false);
            }
        }

        public static bool IsCompleted(TrollTollView view)
        {
            if (view == null) return false;
            return string.Equals(view.troll != null ? (view.troll.outcome ?? "") : "", TollPaidOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   (view.troll != null && view.troll.toll != null && view.troll.toll.paid) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsFailed(TrollTollView view)
        {
            if (view == null) return false;
            string outcome = view.troll != null ? (view.troll.outcome ?? "") : "";
            return string.Equals(outcome, AllStoneOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(outcome, PartyWipedOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "FAILED", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>True when the local player can act at all (not downed, not stone, haunt still running).</summary>
        public static bool CanAct(TrollTollView view, bool actionsGated)
        {
            return view != null && view.IsTroll && !view.downed && !view.stone && !actionsGated && !IsCompleted(view) && !IsFailed(view);
        }

        public static bool IsR3(TrollTollView view)
        {
            return view != null && string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        // =================================================================== riddle cards

        /// <summary>The OPEN part that currently carries a prompt + options (R3 only; parts stay fully locked before R3). Null otherwise.</summary>
        public static TrollRiddlePart GetOpenRiddlePart(TrollTollView view)
        {
            if (view == null || !view.IsTroll || !IsR3(view) || view.troll == null || view.troll.riddle == null) return null;
            TrollRiddleState r = view.troll.riddle;
            if (r.complete) return null;
            TrollRiddlePart fallback = null;
            for (int i = 0; i < r.parts.Count; i++)
            {
                TrollRiddlePart p = r.parts[i];
                if (p == null || !p.IsOpen || p.options == null || p.options.Count == 0) continue;
                if (p.part == r.currentPart) return p;
                if (fallback == null) fallback = p;
            }
            return fallback;
        }

        public static bool AtRiddleNode(TrollTollView view)
        {
            if (view == null || view.troll == null || view.troll.riddle == null) return false;
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, view.troll.riddle.nodeId, StringComparison.Ordinal);
        }

        /// <summary>
        /// The ONE visibility rule for the billboarded world cards (camera + resolved node + within view distance). The screen-space fallback
        /// is wanted exactly when the riddle is answerable here and this is false, so cards and fallback can never both vanish.
        /// </summary>
        public static bool WorldCardsVisible(bool activePlay, bool hasOpenPart, bool hasCamera, bool downed, bool nodeResolved, float sqrDistanceToNode, float maxViewMeters)
        {
            return activePlay && hasOpenPart && hasCamera && !downed && nodeResolved && sqrDistanceToNode <= maxViewMeters * maxViewMeters;
        }

        public static bool FallbackCardsWanted(bool uiAllowed, bool joined, bool activePlay, bool hasOpenPart, bool atRiddleNode, bool downed, bool stone, bool worldCardsVisible)
        {
            return uiAllowed && joined && activePlay && hasOpenPart && atRiddleNode && !downed && !stone && !worldCardsVisible;
        }

        /// <summary>Cards are shown to everyone in R3 while a part is open; they are only tappable at the riddle node and when able to act.</summary>
        public static bool ShouldShowRiddleCards(TrollTollView view)
        {
            return GetOpenRiddlePart(view) != null && !IsCompleted(view) && !IsFailed(view);
        }

        public static bool CanAnswerRiddle(TrollTollView view, bool actionsGated)
        {
            // answerRiddle is rejected with ALREADY_CHANNELLING while I run a bless / circuit / crossing / ward hold or a revive.
            return CanAct(view, actionsGated) && !HasActiveChannel(view) && AtRiddleNode(view) && GetOpenRiddlePart(view) != null;
        }

        /// <summary>
        /// Maps a tapped card (option index in the displayed order) to the <c>answerRiddle</c> payload:
        /// <c>part</c> = the open part number, <c>choice</c> = the option index (the server indexes its own option array).
        /// </summary>
        public static bool TryBuildRiddleAnswer(TrollTollView view, int optionIndex, out int part, out int choice)
        {
            part = 0;
            choice = -1;
            TrollRiddlePart open = GetOpenRiddlePart(view);
            if (open == null || optionIndex < 0 || optionIndex >= open.options.Count) return false;
            part = open.part;
            choice = optionIndex;
            return true;
        }

        /// <summary>
        /// Two-tap confirmation: the first tap on a card ARMS it (returns false); a second tap on the SAME card/part within
        /// <paramref name="windowSec"/> CONFIRMS (returns true and clears). Tapping another card re-arms that card instead.
        /// </summary>
        public static bool AdvanceCardTap(ref RiddleCardTapState state, int tappedIndex, int part, float nowSec, float windowSec)
        {
            bool sameArmed = state.armedIndex == tappedIndex && state.armedPart == part &&
                             nowSec - state.armedAtSec <= windowSec && tappedIndex >= 0;
            if (sameArmed)
            {
                state = RiddleCardTapState.Cleared();
                return true;
            }
            state = new RiddleCardTapState { armedIndex = tappedIndex, armedPart = part, armedAtSec = nowSec };
            return false;
        }

        public static bool IsCardArmed(RiddleCardTapState state, int part, float nowSec, float windowSec, out int index)
        {
            index = state.armedIndex;
            return state.armedIndex >= 0 && state.armedPart == part && nowSec - state.armedAtSec <= windowSec;
        }

        /// <summary>Grid centre offset (metres, x right / y up) for card <paramref name="index"/> of <paramref name="count"/> in a 1- or 2-column grid.</summary>
        public static Vector2 GetCardGridOffset(int index, int count, float cardW, float cardH, float gap)
        {
            int n = Mathf.Max(1, count);
            int cols = n <= 1 ? 1 : 2;
            int rows = (n + cols - 1) / cols;
            int col = index % cols;
            int row = index / cols;
            float x = (col - (cols - 1) * 0.5f) * (cardW + gap);
            float y = ((rows - 1) * 0.5f - row) * (cardH + gap);
            return new Vector2(x, y);
        }

        /// <summary>Ray vs. a vertical quad card centred at <paramref name="center"/> with orthonormal <paramref name="right"/> / <paramref name="up"/>.</summary>
        public static bool RayHitsCard(Vector3 rayOrigin, Vector3 rayDir, Vector3 center, Vector3 right, Vector3 up, float halfW, float halfH, out float distance)
        {
            distance = 0f;
            Vector3 normal = Vector3.Cross(right, up);
            float denom = Vector3.Dot(normal, rayDir);
            if (Mathf.Abs(denom) < 1e-5f) return false;
            float t = Vector3.Dot(center - rayOrigin, normal) / denom;
            if (t <= 0f) return false;
            Vector3 local = rayOrigin + rayDir * t - center;
            if (Mathf.Abs(Vector3.Dot(local, right)) > halfW || Mathf.Abs(Vector3.Dot(local, up)) > halfH) return false;
            distance = t;
            return true;
        }

        /// <summary>One line per SOLVED part, in part order: <c>"1) It turns to stone"</c>.</summary>
        public static string FormatSolvedLedger(TrollTollView view)
        {
            if (view == null || view.troll == null || view.troll.riddle == null) return "";
            string text = "";
            for (int i = 0; i < view.troll.riddle.parts.Count; i++)
            {
                TrollRiddlePart p = view.troll.riddle.parts[i];
                if (p == null || !p.IsSolved) continue;
                if (text.Length > 0) text += "\n";
                text += p.part + ") " + (string.IsNullOrEmpty(p.solvedWith) ? "SOLVED" : p.solvedWith);
            }
            return text;
        }

        // =================================================================== stone & bless

        public static bool IsStonePlayer(TrollTollView view, string playerId)
        {
            if (view == null || string.IsNullOrEmpty(playerId)) return false;
            if (view.players != null)
            {
                for (int i = 0; i < view.players.Count; i++)
                {
                    TrollPlayerSummary p = view.players[i];
                    if (p != null && string.Equals(p.id, playerId, StringComparison.Ordinal)) return p.stone;
                }
            }
            return view.troll != null && view.troll.stoneIds != null && ContainsOrdinal(view.troll.stoneIds, playerId);
        }

        /// <summary>Finds a stone teammate standing at MY node whom I can bless right now (I carry a usable bless stone).</summary>
        public static bool TryFindBlessTarget(TrollTollView view, bool actionsGated, out string targetId, out string itemId)
        {
            targetId = null;
            itemId = null;
            if (!CanAct(view, actionsGated) || !IsR3(view) || string.IsNullOrEmpty(view.myNodeId)) return false;
            TrollItemState stone = FindCarriedUsableBlessStone(view);
            if (stone == null) return false;
            for (int i = 0; i < view.players.Count; i++)
            {
                TrollPlayerSummary p = view.players[i];
                if (p == null || !p.stone || !p.connected || string.Equals(p.id, view.myId, StringComparison.Ordinal)) continue;
                if (!string.Equals(p.nodeId, view.myNodeId, StringComparison.Ordinal)) continue;
                if (IsBlessInProgressOn(view, p.id)) continue;
                targetId = p.id;
                itemId = stone.id;
                return true;
            }
            return false;
        }

        public static bool IsBlessInProgressOn(TrollTollView view, string targetId)
        {
            if (view == null || view.holds == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.holds.Count; i++)
            {
                TrollHoldState h = view.holds[i];
                if (h != null && string.Equals(h.kind, HoldKindBless, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(h.targetId, targetId, StringComparison.Ordinal) &&
                    !string.Equals(h.playerId, view.myId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        /// <summary>Banner/veil text for MY petrified state, including the solo self-thaw countdown when one is pending.</summary>
        public static string FormatSelfStoneCue(TrollTollView view)
        {
            if (view == null || !view.IsTroll || !view.stone) return "";
            if (view.selfThawRemainingMs >= 0)
            {
                int sec = Mathf.CeilToInt(view.selfThawRemainingMs * 0.001f);
                return "PETRIFIED \u2014 THAWING IN " + sec + "s";
            }
            return "PETRIFIED \u2014 A TEAMMATE MUST BLESS YOU";
        }

        // =================================================================== circuit interrupt feedback

        /// <summary>
        /// True when I was holding the circuit, the hold is now gone without the circuit being powered, and I lost HP in between
        /// (a gnome hit interrupts the hold).
        /// </summary>
        public static bool DetectCircuitInterrupt(bool wasHoldingCircuit, int previousHp, TrollTollView current)
        {
            if (!wasHoldingCircuit || current == null || !current.IsTroll || current.troll == null || current.troll.circuit == null) return false;
            if (current.troll.circuit.powered) return false;
            if (current.activeHold != null && string.Equals(current.activeHold.kind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) return false;
            return current.hp < previousHp;
        }

        public static string FormatCircuitInterruptCue()
        {
            return "GNOME HIT THE CIRCUIT \u2014 STRIKE IT, THEN HOLD AGAIN";
        }

        // =================================================================== telegraphs

        public static bool HasIncomingAttack(TrollTollView view, out TrollAttackState soonest)
        {
            soonest = null;
            if (view == null || string.IsNullOrEmpty(view.myId) || view.attacks == null) return false;
            for (int i = 0; i < view.attacks.Count; i++)
            {
                TrollAttackState a = view.attacks[i];
                if (a == null || !string.Equals(a.targetId, view.myId, StringComparison.Ordinal)) continue;
                if (soonest == null || a.hitInMs < soonest.hitInMs) soonest = a;
            }
            return soonest != null;
        }

        public static string FormatSidestepCue(TrollAttackState attack)
        {
            if (attack == null) return "";
            int tenths = Mathf.CeilToInt(Mathf.Max(0, attack.hitInMs) * 0.01f);
            string what = string.Equals(attack.kind, TrollClubKind, StringComparison.OrdinalIgnoreCase) ? "CLUB SMASH" : "GNOME AMBUSH";
            return string.Format("{0} AT YOU \u2014 SIDESTEP ({1:0.0}s)", what, tenths * 0.1f);
        }

        // =================================================================== quick actions

        /// <summary>Poke / Volume Up confirms an ARMED riddle card (so a hands-free player never has to double-tap the glass).</summary>
        public static TrollQuickActionKind ResolveQuickAction(TrollTollView view, bool actionsGated, bool cardArmed)
        {
            return cardArmed && CanAnswerRiddle(view, actionsGated) ? TrollQuickActionKind.ConfirmRiddle : TrollQuickActionKind.None;
        }

        public static bool ShouldShowQuickFallbackPill(TrollTollView view, bool actionsGated, bool handsFreeMode, bool hasNativeVolumeBridge, bool cardArmed, out TrollQuickActionKind kind)
        {
            kind = TrollQuickActionKind.None;
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            kind = ResolveQuickAction(view, actionsGated, cardArmed);
            return kind != TrollQuickActionKind.None;
        }

        // =================================================================== ritual targeting

        public static bool CanAutoCircuit(TrollTollView view, bool actionsGated)
        {
            if (!CanAct(view, actionsGated) || !IsR3(view) || view.troll == null) return false;
            TrollCircuitState c = view.troll.circuit;
            if (c.powered || view.circuitInProgressByOther) return false;
            if (!string.IsNullOrEmpty(c.holderId) && !string.Equals(c.holderId, view.myId, StringComparison.Ordinal)) return false;
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, c.nodeId, StringComparison.Ordinal);
        }

        /// <summary>The toll opens only after the riddle is complete AND the 5th circuit is powered (<c>toll.ready</c>).</summary>
        public static bool CanAutoCrossing(TrollTollView view, bool actionsGated)
        {
            if (!CanAct(view, actionsGated) || !IsR3(view) || view.troll == null) return false;
            TrollTollState toll = view.troll.toll;
            if (!toll.ready || toll.paid || view.crossingInProgressByOther) return false;
            if (!string.IsNullOrEmpty(toll.crossingHolderId) && !string.Equals(toll.crossingHolderId, view.myId, StringComparison.Ordinal)) return false;
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, toll.bridgeNodeId, StringComparison.Ordinal);
        }

        /// <summary>The Ward is held by a DIFFERENT player than the crossing holder; solo waives it entirely.</summary>
        public static bool CanAutoWard(TrollTollView view, bool actionsGated)
        {
            if (!CanAct(view, actionsGated) || !IsR3(view) || view.troll == null) return false;
            TrollTollState toll = view.troll.toll;
            if (view.troll.soloMode || !toll.wardRequired || !toll.ready || toll.paid || view.wardInProgressByOther) return false;
            if (!string.IsNullOrEmpty(toll.wardHolderId) && !string.Equals(toll.wardHolderId, view.myId, StringComparison.Ordinal)) return false;
            if (string.Equals(toll.crossingHolderId, view.myId, StringComparison.Ordinal)) return false;
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, toll.wardNodeId, StringComparison.Ordinal);
        }

        public static TrollRitualTargetKind ResolveEligibleRitualTarget(
            TrollTollView view,
            bool actionsGated,
            out string nodeId,
            out string itemId,
            out string targetId)
        {
            nodeId = null;
            itemId = null;
            targetId = null;

            // One channel per player (ALREADY_CHANNELLING): a hold or a revive in progress blocks every begin / bless.
            if (HasActiveChannel(view)) return TrollRitualTargetKind.None;

            if (TryFindBlessTarget(view, actionsGated, out string blessTarget, out string stoneId))
            {
                nodeId = view.myNodeId;
                itemId = stoneId;
                targetId = blessTarget;
                return TrollRitualTargetKind.Bless;
            }
            if (CanAutoCircuit(view, actionsGated))
            {
                nodeId = view.troll.circuit.nodeId;
                return TrollRitualTargetKind.Circuit;
            }
            if (CanAutoCrossing(view, actionsGated))
            {
                nodeId = view.troll.toll.bridgeNodeId;
                return TrollRitualTargetKind.Crossing;
            }
            if (CanAutoWard(view, actionsGated))
            {
                nodeId = view.troll.toll.wardNodeId;
                return TrollRitualTargetKind.Ward;
            }
            return TrollRitualTargetKind.None;
        }

        /// <summary>True while I hold ANOTHER channel (e.g. a revive): the server rejects a second channel with ALREADY_CHANNELLING, so show busy and never auto-begin.</summary>
        public static bool IsBusyWithForeignChannel(TrollTollView view)
        {
            if (view == null) return false;
            if (IsReviving(view)) return true;
            return view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id) && !IsTrollHoldKind(view.activeHold.kind);
        }

        /// <summary>True while I am the reviver of any active revive (<c>haunt.revives[].reviverId</c>); revives are NOT published in <c>you.hold</c>.</summary>
        public static bool IsReviving(TrollTollView view)
        {
            if (view == null || string.IsNullOrEmpty(view.myId) || view.revives == null) return false;
            for (int i = 0; i < view.revives.Count; i++)
            {
                TrollReviveState r = view.revives[i];
                if (r != null && string.Equals(r.reviverId, view.myId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        /// <summary>One channel per player: I own a hold (bless / circuit / crossing / ward) OR I am a reviver. Every begin AND every answerRiddle is gated on this.</summary>
        public static bool HasActiveChannel(TrollTollView view)
        {
            if (view == null) return false;
            return (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id)) || IsReviving(view);
        }

        public static bool IsTrollHoldKind(string holdKind)
        {
            return string.Equals(holdKind, HoldKindBless, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindWard, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// True when the server hold being re-adopted is the very channel I already track (same id, or a locally begun hold with no id yet
        /// and the same kind): the ritual timers must then be KEPT, never restarted (loophole-style stationary holds, bless, circuit).
        /// </summary>
        public static bool KeepsTrackedHoldTimers(bool holding, string trackedChannelId, string trackedKind, TrollHoldState adopted)
        {
            if (!holding || adopted == null || string.IsNullOrEmpty(adopted.id)) return false;
            if (!string.IsNullOrEmpty(trackedChannelId)) return string.Equals(trackedChannelId, adopted.id, StringComparison.Ordinal);
            return !string.IsNullOrEmpty(trackedKind) && string.Equals(trackedKind, adopted.kind, StringComparison.OrdinalIgnoreCase);
        }

        public static bool CanAdoptServerHold(TrollTollView view, bool currentlyHolding, string lastCancelledChannelId, out TrollHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsTroll || view.downed || view.stone) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!IsTrollHoldKind(view.activeHold.kind)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            switch (code)
            {
                case "WRONG_PHASE":
                case "ALREADY_COMPLETED":
                case "ALREADY_CHANNELLING":
                case "WRONG_NODE":
                case "CIRCUIT_ALREADY_POWERED":
                case "CIRCUIT_IN_PROGRESS":
                case "CROSSING_IN_PROGRESS":
                case "SLOT_OCCUPIED":
                case "SOLO_NO_WARD_NEEDED":
                case "TOLL_NOT_READY":
                case "RIDDLE_INCOMPLETE":
                case "CIRCUIT_UNPOWERED":
                case "NOT_STONE":
                case "CANNOT_BLESS_SELF":
                case "BLESS_IN_PROGRESS":
                case "ITEM_NOT_CARRIED":
                case "ITEM_SPENT":
                case "UNKNOWN_PLAYER":
                case "PLAYER_DOWNED":
                case "PLAYER_STONE":
                case "STALE_GENERATION":
                case "TRACKING_LOST":
                case "HOST_PAUSED":
                case "STOPPED":
                case "NOT_CONNECTED":
                case "INVALID_COMMAND":
                    return true;
                default:
                    return false;
            }
        }

        // =================================================================== combat

        /// <summary>Slash strikes gnomes from authoritative <c>strikeTargets</c> first (same node first), then <c>"troll"</c> in R2/R3 when listed and not suppressed.</summary>
        public static bool ResolveHandsFreeCombatAction(TrollTollView view, bool actionsGated, out TrollCombatCommand command)
        {
            command = default(TrollCombatCommand);
            if (!CanAct(view, actionsGated)) return false;
            if (!IsRoundPhase(view.phase)) return false;

            string enemyTargetId = SelectNearestStrikeTarget(view, includeTroll: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new TrollCombatCommand { kind = TrollCombatKind.StrikeEnemy, targetId = enemyTargetId };
                return true;
            }

            if ((string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) || string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) &&
                (view.troll == null || !view.troll.suppressed) && HasStrikeTarget(view, TrollTargetId))
            {
                command = new TrollCombatCommand { kind = TrollCombatKind.StrikeEnemy, targetId = TrollTargetId };
                return true;
            }
            return false;
        }

        // =================================================================== auto-ritual step machine

        public static bool CanSendFinish(string channelId, bool sent, float now, float retryAt)
        {
            // A local touch or gaze can outlast the first server snapshot.
            return !string.IsNullOrWhiteSpace(channelId) && !sent && now >= retryAt;
        }

        public static TrollAutoRitualDecision EvaluateAutoRitualStep(
            TrollTollView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            float gazeLostSeconds,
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
            var decision = new TrollAutoRitualDecision
            {
                action = TrollAutoRitualAction.None,
                holdKind = activeHoldKind,
                channelId = activeChannelId
            };

            if (view == null || !view.IsTroll) return decision;

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                // One channel per player (ALREADY_CHANNELLING): never auto-begin a bless/circuit/crossing/ward while ANY hold OR a revive (haunt.revives) is active.
                if (HasActiveChannel(view)) return decision;
                if (!gaze.locked) return decision;

                TrollRitualTargetKind target = ResolveEligibleRitualTarget(view, actionsGated, out _, out string itemId, out string targetId);
                switch (target)
                {
                    case TrollRitualTargetKind.Bless:
                        decision.action = TrollAutoRitualAction.BeginBless;
                        decision.holdKind = HoldKindBless;
                        decision.itemId = itemId;
                        decision.targetId = targetId;
                        break;
                    case TrollRitualTargetKind.Circuit:
                        decision.action = TrollAutoRitualAction.BeginCircuit;
                        decision.holdKind = HoldKindCircuit;
                        break;
                    case TrollRitualTargetKind.Crossing:
                        decision.action = TrollAutoRitualAction.BeginCrossing;
                        decision.holdKind = HoldKindCrossing;
                        break;
                    case TrollRitualTargetKind.Ward:
                        decision.action = TrollAutoRitualAction.BeginWard;
                        decision.holdKind = HoldKindWard;
                        break;
                }
                return decision;
            }

            string resolvedKind = !string.IsNullOrEmpty(activeHoldKind) ? activeHoldKind : (view.activeHold != null ? view.activeHold.kind : "");
            string expectedNode = GetNodeForHoldKind(view, resolvedKind);
            bool atNode = !string.IsNullOrEmpty(view.myNodeId) && !string.IsNullOrEmpty(expectedNode) &&
                          string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
            bool windowValid = IsActiveHoldWindowValid(view, resolvedKind);
            bool done = IsCompleted(view);
            bool gazeGone = gazeLostSeconds >= GazeLossGraceSeconds;

            if (actionsGated || view.downed || view.stone || gazeGone || !atNode || (!windowValid && !done))
            {
                string chan = !string.IsNullOrEmpty(activeChannelId) ? activeChannelId : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = TrollAutoRitualAction.CancelHold;
                decision.holdKind = resolvedKind;
                decision.channelId = chan;
                // A stone / downed player's holds are already server-cancelled; only send a cancel while still able.
                decision.sendServerCancel = !isStopped && !view.downed && !view.stone && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            decision.holdKind = resolvedKind;
            decision.progress01 = ComputeHoldProgress01(view, resolvedKind, holdElapsedSec);

            if (CanSendFinish(activeChannelId, finishSent, nowSec, finishRetryAfter))
            {
                bool finish = false;
                if (string.Equals(resolvedKind, HoldKindBless, StringComparison.OrdinalIgnoreCase))
                {
                    finish = holdElapsedSec >= BlessDurationSeconds || ServerHoldDone(view, BlessDurationSeconds, holdElapsedSec);
                    if (finish) decision.action = TrollAutoRitualAction.FinishBless;
                }
                else if (string.Equals(resolvedKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase))
                {
                    float need = view.troll != null && view.troll.circuit != null ? view.troll.circuit.durationMs * 0.001f : CircuitDurationSeconds;
                    finish = holdElapsedSec >= need || ServerHoldDone(view, need, holdElapsedSec);
                    if (finish) decision.action = TrollAutoRitualAction.FinishCircuit;
                }
                else if (string.Equals(resolvedKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase))
                {
                    finish = CrossingProgressFull(view);
                    if (finish) decision.action = TrollAutoRitualAction.FinishCrossing;
                }
                if (finish)
                {
                    decision.channelId = activeChannelId;
                    return decision;
                }
            }

            if (nowSec >= nextAckAt && !string.IsNullOrWhiteSpace(activeChannelId))
            {
                decision.action = TrollAutoRitualAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        private static bool ServerHoldDone(TrollTollView view, float needSec, float elapsedSec)
        {
            return view.activeHold != null && view.activeHold.completeAt > 0L && view.activeHold.remainingMs <= 0 && elapsedSec >= needSec * 0.85f;
        }

        public static bool CrossingProgressFull(TrollTollView view)
        {
            if (view == null || view.troll == null || view.troll.toll == null) return false;
            TrollTollState t = view.troll.toll;
            int need = t.bridgeDurationMs > 0 ? t.bridgeDurationMs : CrossingDurationMs;
            return t.crossingMs >= need;
        }

        public static float ComputeCrossingProgress01(TrollTollView view)
        {
            if (view == null || view.troll == null || view.troll.toll == null) return 0f;
            TrollTollState t = view.troll.toll;
            int need = t.bridgeDurationMs > 0 ? t.bridgeDurationMs : CrossingDurationMs;
            return Mathf.Clamp01(t.crossingMs / (float)need);
        }

        public static float ComputeHoldProgress01(TrollTollView view, string holdKind, float localElapsedSec)
        {
            if (string.Equals(holdKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(holdKind, HoldKindWard, StringComparison.OrdinalIgnoreCase))
            {
                return ComputeCrossingProgress01(view);
            }

            float need = string.Equals(holdKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)
                ? (view != null && view.troll != null && view.troll.circuit != null ? view.troll.circuit.durationMs * 0.001f : CircuitDurationSeconds)
                : BlessDurationSeconds;
            float elapsed = Mathf.Clamp01(Mathf.Max(0f, localElapsedSec) / Mathf.Max(0.1f, need));
            TrollHoldState h = view != null ? view.activeHold : null;
            if (h != null && h.completeAt > h.startedAt && h.remainingMs >= 0)
            {
                float totalMs = Mathf.Max(1f, h.completeAt - h.startedAt);
                return Mathf.Max(elapsed, Mathf.Clamp01(1f - (h.remainingMs / totalMs)));
            }
            return elapsed;
        }

        // =================================================================== touch-mode primary action & banner

        public static TrollActionRecommendation ResolvePrimaryAction(TrollTollView view, bool actionsGated)
        {
            if (!CanAct(view, actionsGated)) return TrollActionRecommendation.None();

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return TrollActionRecommendation.None();
            }

            if (IsBusyWithForeignChannel(view)) return TrollActionRecommendation.None();

            if (view.activeHold != null && IsTrollHoldKind(view.activeHold.kind))
            {
                return new TrollActionRecommendation
                {
                    kind = TrollActionKind.ContinueHold,
                    label = GetActiveHoldTouchLabel(view.activeHold.kind),
                    nodeId = view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = view.activeHold.kind,
                    itemId = view.activeHold.itemId,
                    targetId = view.activeHold.targetId,
                    requiresHold = true
                };
            }

            TrollItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label) ? staged.label.ToUpperInvariant() : staged.id.ToUpperInvariant();
                return new TrollActionRecommendation { kind = TrollActionKind.PickupItem, label = "PICK UP: " + itemName, itemId = staged.id, nodeId = view.myNodeId };
            }

            TrollRitualTargetKind target = ResolveEligibleRitualTarget(view, false, out string nodeId, out string itemId, out string targetId);
            switch (target)
            {
                case TrollRitualTargetKind.Bless:
                    return new TrollActionRecommendation { kind = TrollActionKind.BeginBless, label = "HOLD 2s: BLESS STONE TEAMMATE", itemId = itemId, targetId = targetId, nodeId = nodeId, holdKind = HoldKindBless, requiresHold = true };
                case TrollRitualTargetKind.Circuit:
                    return new TrollActionRecommendation { kind = TrollActionKind.BeginCircuit, label = "HOLD 3s: POWER THE CIRCUIT", nodeId = nodeId, holdKind = HoldKindCircuit, requiresHold = true };
                case TrollRitualTargetKind.Crossing:
                    return new TrollActionRecommendation { kind = TrollActionKind.BeginCrossing, label = "HOLD 2s: CROSS THE BRIDGE", nodeId = nodeId, holdKind = HoldKindCrossing, requiresHold = true };
                case TrollRitualTargetKind.Ward:
                    return new TrollActionRecommendation { kind = TrollActionKind.BeginWard, label = "HOLD: KEEP THE WARD", nodeId = nodeId, holdKind = HoldKindWard, requiresHold = true };
            }

            if (HasIncomingAttack(view, out _))
            {
                return new TrollActionRecommendation { kind = TrollActionKind.Sidestep, label = "SIDESTEP" };
            }

            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out TrollCombatCommand cmd))
            {
                bool isBoss = string.Equals(cmd.targetId, TrollTargetId, StringComparison.OrdinalIgnoreCase);
                return new TrollActionRecommendation { kind = TrollActionKind.StrikeEnemy, label = isBoss ? "STRIKE TROLL" : "STRIKE GNOME", targetId = cmd.targetId };
            }

            return TrollActionRecommendation.None();
        }

        /// <summary>Readable upper-case label from a node id ("hall" -> "THE HALL", "tribute-door" -> "THE TRIBUTE DOOR"); empty for an unknown node.</summary>
        public static string FormatNodeLabel(string nodeId)
        {
            if (string.IsNullOrEmpty(nodeId)) return "";
            string words = nodeId.Replace('-', ' ').Replace('_', ' ').Trim().ToUpperInvariant();
            return words.Length == 0 ? "" : "THE " + words;
        }

        public static string FormatStatusBanner(TrollTollView view)
        {
            if (view == null || !view.IsTroll) return "";

            string phase = view.phase ?? "";
            if (IsCompleted(view)) return "TOLL PAID \u2014 THE BRIDGE IS OPEN!";
            if (IsFailed(view))
            {
                string outcome = view.troll != null ? (view.troll.outcome ?? "") : "";
                return string.Equals(outcome, AllStoneOutcomeFailed, StringComparison.OrdinalIgnoreCase)
                    ? "HAUNT FAILED \u2014 EVERYONE TURNED TO STONE"
                    : "HAUNT FAILED \u2014 PARTY WIPED";
            }
            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase)) return "ALL-STOP \u2014 PAUSED";
            if (view.stone) return FormatSelfStoneCue(view);
            if (view.downed) return "YOU ARE DOWN \u2014 WAIT FOR REVIVE";
            if (IsBusyWithForeignChannel(view)) return "BUSY \u2014 FINISH YOUR CURRENT HOLD";
            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase)) return "TROLL \u2014 WAITING IN LOBBY";
            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase)) return "PREP: COLLECT A BLESS STONE";
            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0 ? "R1: CLEAR THE GNOMES (" + alive + " LEFT)" : "R1: CLEAR THE GNOMES";
            }
            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase)) return "BREATHER 1: REGROUP";
            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase)) return "BREATHER 2: PREPARE TO PAY THE TOLL";
            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0 ? "R2: GNOME WAVE (" + alive + " LEFT) \u00B7 DODGE THE CLUB" : "R2: DODGE THE CLUB SMASH";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                TrollBossState t = view.troll ?? new TrollBossState();
                string stones = t.stoneCount > 0 ? " | STONE " + t.stoneCount : "";
                if (t.suppressed)
                {
                    int sec = Mathf.CeilToInt(Mathf.Max(0, t.suppressedRemainingMs) * 0.001f);
                    return "R3: TROLL STUNNED (" + sec + "s)" + stones;
                }
                if (!t.riddle.complete)
                {
                    string where = FormatNodeLabel(t.riddle.nodeId);
                    return "R3: RIDDLE " + t.riddle.solvedParts + "/" + t.riddle.totalParts + " \u2014 ANSWER " + (where.Length > 0 ? "AT " + where : "THE RIDDLE") + stones;
                }
                if (!t.circuit.powered)
                {
                    return "R3: POWER CIRCUIT " + (t.circuit.circuitsPowered + 1) + "/" + t.circuit.circuitsRequired + " AT THE CORNER (3s)" + stones;
                }
                if (t.toll.ready)
                {
                    if (t.toll.paused) return "R3: WARD DROPPED \u2014 CROSSING PAUSED" + stones;
                    if (t.toll.crossingActive) return string.Format("R3: CROSSING {0:0.0}/{1:0.0}s", t.toll.crossingMs * 0.001f, t.toll.bridgeDurationMs * 0.001f) + stones;
                    return (t.soloMode || !t.toll.wardRequired
                        ? "R3: TOLL READY \u2014 HOLD THE BRIDGE DOOR 2s"
                        : "R3: TOLL READY \u2014 ONE CROSSES, ANOTHER HOLDS THE WARD AT SPINE") + stones;
                }
                return "R3: PAY THE TOLL" + stones;
            }

            return string.IsNullOrEmpty(phase) ? "" : "TROLL: " + phase.ToUpperInvariant();
        }

        // =================================================================== node / phase helpers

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
        /// Forget every armed/pending answer: the armed card, the post-answer lock and a shown confirm pill. Called on disable, rebind and
        /// link loss so a same-part snapshot can never resurrect the old 4 s confirm window.
        /// </summary>
        public static void ClearArmedAnswer(ref RiddleCardTapState tap, ref float answerLockedUntil, ref bool confirmShown)
        {
            tap = RiddleCardTapState.Cleared();
            answerLockedUntil = 0f;
            confirmShown = false;
        }

        public static string GetRiddleNodeId(TrollTollView view)
        {
            return (view != null && view.troll != null && view.troll.riddle != null && !string.IsNullOrEmpty(view.troll.riddle.nodeId)) ? view.troll.riddle.nodeId : DefaultRiddleNodeId;
        }

        public static string GetCircuitNodeId(TrollTollView view)
        {
            return (view != null && view.troll != null && view.troll.circuit != null && !string.IsNullOrEmpty(view.troll.circuit.nodeId)) ? view.troll.circuit.nodeId : DefaultCircuitNodeId;
        }

        public static string GetWardNodeId(TrollTollView view)
        {
            return (view != null && view.troll != null && view.troll.toll != null && !string.IsNullOrEmpty(view.troll.toll.wardNodeId)) ? view.troll.toll.wardNodeId : DefaultWardNodeId;
        }

        public static string GetBridgeNodeId(TrollTollView view)
        {
            return (view != null && view.troll != null && view.troll.toll != null && !string.IsNullOrEmpty(view.troll.toll.bridgeNodeId)) ? view.troll.toll.bridgeNodeId : DefaultBridgeNodeId;
        }

        public static string GetNodeForHoldKind(TrollTollView view, string holdKind)
        {
            if (string.Equals(holdKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) return GetCircuitNodeId(view);
            if (string.Equals(holdKind, HoldKindWard, StringComparison.OrdinalIgnoreCase)) return GetWardNodeId(view);
            if (string.Equals(holdKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase)) return GetBridgeNodeId(view);
            // Bless happens wherever the stone teammate is: the server-reported hold node, else where I stand right now.
            if (view != null && view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.nodeId)) return view.activeHold.nodeId;
            return view != null ? view.myNodeId : null;
        }

        public static string GetPlayerNodeId(TrollTollView view, string playerId)
        {
            if (view == null || view.players == null || string.IsNullOrEmpty(playerId)) return null;
            for (int i = 0; i < view.players.Count; i++)
            {
                TrollPlayerSummary p = view.players[i];
                if (p != null && string.Equals(p.id, playerId, StringComparison.Ordinal)) return p.nodeId;
            }
            return null;
        }

        public static TrollItemState FindAutoPickupItem(TrollTollView view, bool actionsGated)
        {
            if (!CanAct(view, actionsGated) || !IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            TrollItemState best = null;
            for (int i = 0; i < view.items.Count; i++)
            {
                TrollItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, view.myNodeId, StringComparison.Ordinal)) continue;
                if (best == null || string.CompareOrdinal(item.id, best.id) < 0) best = item;
            }
            return best;
        }

        private static bool IsActiveHoldWindowValid(TrollTollView view, string holdKind)
        {
            if (view == null || view.troll == null || IsFailed(view) || IsCompleted(view) || !IsR3(view)) return false;
            if (string.Equals(holdKind, HoldKindBless, StringComparison.OrdinalIgnoreCase))
            {
                string wanted = view.activeHold != null ? view.activeHold.targetId : null;
                if (!string.IsNullOrEmpty(wanted))
                {
                    return IsStonePlayer(view, wanted) && FindCarriedUsableBlessStone(view) != null &&
                           string.Equals(GetPlayerNodeId(view, wanted), view.myNodeId, StringComparison.Ordinal);
                }
                return TryFindBlessTarget(view, false, out _, out _);
            }
            if (string.Equals(holdKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) return !view.troll.circuit.powered;
            if (string.Equals(holdKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase)) return view.troll.toll.ready && !view.troll.toll.paid;
            if (string.Equals(holdKind, HoldKindWard, StringComparison.OrdinalIgnoreCase)) return view.troll.toll.ready && !view.troll.soloMode && !view.troll.toll.paid;
            return false;
        }

        private static string GetActiveHoldTouchLabel(string holdKind)
        {
            if (string.Equals(holdKind, HoldKindBless, StringComparison.OrdinalIgnoreCase)) return "BLESSING...";
            if (string.Equals(holdKind, HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) return "POWERING CIRCUIT...";
            if (string.Equals(holdKind, HoldKindCrossing, StringComparison.OrdinalIgnoreCase)) return "CROSSING...";
            return "HOLDING THE WARD...";
        }

        private static string SelectNearestStrikeTarget(TrollTollView view, bool includeTroll)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeTroll && string.Equals(id, TrollTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        TrollEnemyState enemy = view.enemies[e];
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
                if (!includeTroll && string.Equals(id, TrollTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }
            return null;
        }

        private static bool HasStrikeTarget(TrollTollView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool IsCarriedByMe(TrollTollView view, TrollItemState item)
        {
            if (view == null || item == null || string.IsNullOrEmpty(item.id)) return false;
            bool carriedByMe = string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                               !string.IsNullOrEmpty(view.myId) && string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal);
            bool inMyInventory = view.inventory != null && ContainsOrdinal(view.inventory, item.id) &&
                                 (string.IsNullOrEmpty(item.state) || string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase));
            return carriedByMe || inMyInventory;
        }

        private static TrollItemState FindCarriedUsableBlessStone(TrollTollView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                TrollItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                bool isStone = string.Equals(item.typeId, BlessStoneTypeId, StringComparison.OrdinalIgnoreCase) ||
                               item.id.StartsWith("bless-stone", StringComparison.OrdinalIgnoreCase);
                if (!isStone || !IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<TrollEnemyState> enemies)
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

        // =================================================================== tolerant JSON parsing

        private static void ParseStringList(JArray arr, List<string> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                string val = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(val) && seen.Add(val)) dest.Add(val);
            }
        }

        private static void ParseRiddleParts(JArray arr, List<TrollRiddlePart> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                int partNo = SafeInt(obj["part"], i + 1);
                var part = new TrollRiddlePart
                {
                    part = partNo,
                    status = SafeString(obj["status"]) ?? "LOCKED",
                    prompt = SafeString(obj["prompt"]) ?? "",
                    solvedBy = SafeString(obj["solvedBy"]) ?? "",
                    solvedWith = SafeString(obj["solvedWith"]) ?? ""
                };
                var opts = obj["options"] as JArray;
                if (opts != null)
                {
                    for (int o = 0; o < opts.Count; o++)
                    {
                        // Order is preserved verbatim (the server's option index is positional); non-strings keep their slot as "".
                        part.options.Add(SafeString(opts[o]) ?? "");
                    }
                }
                var wrong = obj["wrongBy"] as JArray;
                part.wrongCount = wrong != null ? wrong.Count : 0;
                dest.Add(part);
            }
        }

        private static TrollHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new TrollHoldState(
                holdId ?? "",
                holdKind ?? "",
                pid,
                SafeString(holdObj["targetId"]) ?? "",
                SafeString(holdObj["itemId"]) ?? "",
                SafeString(holdObj["nodeId"]) ?? "",
                SafeLong(holdObj["startedAt"], 0L),
                SafeLong(holdObj["completeAt"], 0L),
                SafeLong(holdObj["leaseExpiresAt"], 0L),
                Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
        }

        private static void ParseHolds(JArray arr, List<TrollHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                TrollHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParsePlayers(JArray arr, List<TrollPlayerSummary> dest)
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
                dest.Add(new TrollPlayerSummary(id, name, SafeString(obj["nodeId"]) ?? "", SafeBool(obj["downed"], false), SafeBool(obj["stone"], false), SafeBool(obj["connected"], true)));
            }
        }

        private static void ParseItems(JArray arr, List<TrollItemState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                string label = SafeString(obj["label"]);
                if (string.IsNullOrWhiteSpace(label)) label = id;
                dest.Add(new TrollItemState(
                    id,
                    SafeString(obj["typeId"]) ?? "",
                    label,
                    SafeString(obj["state"]) ?? "",
                    SafeString(obj["nodeId"]) ?? "",
                    SafeString(obj["carriedBy"]) ?? "",
                    Math.Max(0, SafeInt(obj["uses"], 1)),
                    SafeBool(obj["spent"], false),
                    SafeBool(obj["reusable"], false)));
            }
        }

        private static void ParseEnemies(JArray arr, List<TrollEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                dest.Add(new TrollEnemyState(
                    id,
                    SafeString(obj["kind"]) ?? "gnome",
                    SafeString(obj["nodeId"]) ?? "",
                    health,
                    SafeBool(obj["alive"], health > 0),
                    SafeBool(obj["crouched"], false),
                    SafeBool(obj["harass"], false),
                    Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L))));
            }
        }

        private static void ParseRevives(JArray arr, List<TrollReviveState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string reviverId = SafeString(obj["reviverId"]);
                if (string.IsNullOrEmpty(reviverId)) continue;
                dest.Add(new TrollReviveState(reviverId, SafeString(obj["targetId"]) ?? "", Math.Max(0, SafeInt(obj["remainingMs"], 0))));
            }
        }

        private static void ParseAttacks(JArray arr, List<TrollAttackState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id)) continue;
                dest.Add(new TrollAttackState(
                    id,
                    SafeString(obj["kind"]) ?? "",
                    SafeString(obj["creatureId"]) ?? "",
                    SafeString(obj["targetId"]) ?? "",
                    Math.Max(0, SafeInt(obj["hitInMs"], 0))));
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
    /// Location-first, minimal-touch hands-free AR presenter for the Jotunn Troll (<c>H9-03.troll-toll</c>, "Pay the Toll"):
    /// - Riddle: the OPEN part's prompt + options float as tap-in-real-space cards at the riddle node (two-tap confirm, because a
    ///   wrong answer petrifies); solved parts stay listed in order. Poke / Volume Up confirms an armed card.
    /// - Stone: a petrified player gets a grey veil + countdown (solo self-thaw); a teammate who carries a bless stone auto-dwells
    ///   (2 s) on a stone teammate at their node.
    /// - Circuit 3 s at corner-a (gnome-interrupt feedback), Ward at spine, 2 s crossing at tribute-door (pauses when the Ward drops).
    /// - IMU slash strikes authoritative <c>strikeTargets</c> (gnomes / troll); physical sidestep is sent by the hands-free controller.
    /// - World-space URP Unlit rings, 8 pooled stone markers, 16 pooled gnome slots (crouched ambush telegraph); zero per-frame allocations.
    /// </summary>
    public sealed class TrollTollArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int MaxStoneMarkers = 8;
        private const int MaxRiddleCards = 4;
        private const int RingSegments = 8;
        private const float CardW = 0.48f;
        private const float CardH = 0.19f;
        private const float CardGap = 0.04f;
        private const float PanelPxPerMeter = 1000f;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        [Header("Hands-Free & HUD")]
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private int sortingOrder = 463;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Ritual & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = TrollTollLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("Riddle Cards (world space)")]
        [SerializeField] private float cardHeightMeters = 1.35f;
        [SerializeField] private float cardMaxViewMeters = 6.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color riddleRingColor = new Color(0.62f, 0.50f, 0.92f, 0.56f);
        [SerializeField] private Color riddleDoneColor = new Color(0.42f, 0.90f, 0.62f, 0.78f);
        [SerializeField] private Color circuitLockedColor = new Color(0.92f, 0.62f, 0.18f, 0.56f);
        [SerializeField] private Color circuitPoweredColor = new Color(0.30f, 0.90f, 0.98f, 0.82f);
        [SerializeField] private Color interruptColor = new Color(1.00f, 0.26f, 0.22f, 0.88f);
        [SerializeField] private Color wardIdleColor = new Color(0.46f, 0.40f, 0.86f, 0.52f);
        [SerializeField] private Color wardActiveColor = new Color(0.40f, 0.86f, 0.98f, 0.84f);
        [SerializeField] private Color crossingLockedColor = new Color(0.86f, 0.46f, 0.20f, 0.50f);
        [SerializeField] private Color crossingActiveColor = new Color(0.98f, 0.86f, 0.38f, 0.86f);
        [SerializeField] private Color crossingPausedColor = new Color(0.94f, 0.50f, 0.18f, 0.80f);
        [SerializeField] private Color completedGoldColor = new Color(0.98f, 0.88f, 0.42f, 0.84f);
        [SerializeField] private Color stoneColor = new Color(0.58f, 0.58f, 0.62f, 0.78f);
        [SerializeField] private Color gnomeColor = new Color(0.46f, 0.66f, 0.30f, 0.78f);
        [SerializeField] private Color gnomeHarassColor = new Color(0.78f, 0.30f, 0.62f, 0.84f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.24f, 0.28f, 0.88f);
        [SerializeField] private Color windupColor = new Color(1.00f, 0.62f, 0.12f, 0.92f);

        private static readonly Color BannerBgColor = new Color(0.08f, 0.07f, 0.12f, 0.86f);
        private static readonly Color BannerTollBgColor = new Color(0.18f, 0.16f, 0.34f, 0.92f);
        private static readonly Color BannerDangerBgColor = new Color(0.40f, 0.08f, 0.08f, 0.94f);
        private static readonly Color BannerStoneBgColor = new Color(0.24f, 0.24f, 0.28f, 0.94f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color ProgressFillColor = new Color(0.92f, 0.62f, 0.18f, 0.94f);
        private static readonly Color PickupBtnColor = new Color(0.20f, 0.48f, 0.76f, 0.94f);
        private static readonly Color BlessBtnColor = new Color(0.86f, 0.80f, 0.40f, 0.96f);
        private static readonly Color CircuitBtnColor = new Color(0.22f, 0.62f, 0.88f, 0.96f);
        private static readonly Color CrossBtnColor = new Color(0.82f, 0.56f, 0.16f, 0.96f);
        private static readonly Color WardBtnColor = new Color(0.46f, 0.40f, 0.86f, 0.96f);
        private static readonly Color ConfirmBtnColor = new Color(0.56f, 0.30f, 0.84f, 0.96f);
        private static readonly Color SidestepBtnColor = new Color(0.90f, 0.46f, 0.14f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.78f, 0.24f, 0.26f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.18f, 0.78f, 0.50f, 0.96f);
        private static readonly Color StoneVeilColor = new Color(0.50f, 0.50f, 0.54f, 0.26f);
        private static readonly Color CardColor = new Color(0.10f, 0.09f, 0.16f, 0.88f);
        private static readonly Color CardArmedColor = new Color(0.66f, 0.50f, 0.12f, 0.94f);
        private static readonly Color PromptCardColor = new Color(0.16f, 0.10f, 0.26f, 0.90f);
        private static readonly Color LedgerCardColor = new Color(0.08f, 0.22f, 0.16f, 0.86f);

        private sealed class RingVisual
        {
            public Transform root;
            public Material mat;
            public bool shown;
        }

        private sealed class EnemySlot
        {
            public string id;
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool strikable;
            public bool windup;
            public bool crouched;
            public bool harass;
            public bool shown;
            public float phase;
            public Transform root;
            public Material mat;
        }

        private sealed class StoneSlot
        {
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool shown;
            public Transform root;
            public Material mat;
        }

        private sealed class CardPanel
        {
            public RectTransform rect;
            public Image bg;
            public Text text;
            public string lastText = "";
            public Color lastColor;
        }

        // ---- AR world state (pre-allocated / recycled, zero LateUpdate GC) ----
        private Transform _arRoot;
        private RingVisual _riddleRing;
        private RingVisual _circuitRing;
        private RingVisual _wardRing;
        private RingVisual _crossingRing;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>(MaxEnemies);
        private readonly List<StoneSlot> _stoneSlots = new List<StoneSlot>(MaxStoneMarkers);
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _stoneNodeCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly HashSet<string> _aliveEnemyIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _windupEnemyIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;
        private int _activeStoneCount;

        // ---- riddle card rig (single world-space canvas, billboarded) ----
        private Transform _cardRig;
        private Canvas _cardCanvas;
        private CardPanel _promptPanel;
        private CardPanel _ledgerPanel;
        private readonly CardPanel[] _optionPanels = new CardPanel[MaxRiddleCards];
        private readonly Vector3[] _cardCenters = new Vector3[MaxRiddleCards];
        private int _cardCount;
        private int _cardPart;
        private bool _cardsVisible;
        private bool _cardsDirty = true;
        private Vector3 _cardRight = Vector3.right;
        private RiddleCardTapState _cardTap = RiddleCardTapState.Cleared();
        private float _answerLockedUntil;
        private float _riddleCueUntil;
        private string _riddleCueText = "";
        private int _lastArmedIndex = -2;
        private bool _actionShowsConfirm;

        // ---- screen-space riddle fallback (no world anchor for the riddle node) ----
        private GameObject _fallbackRoot;
        private Text _fallbackPrompt;
        private Text _fallbackLedger;
        private readonly Button[] _fallbackButtons = new Button[MaxRiddleCards];
        private readonly Image[] _fallbackBgs = new Image[MaxRiddleCards];
        private readonly Text[] _fallbackLabels = new Text[MaxRiddleCards];
        private int _snapshotSerial;
        private int _fbSerial = -1;
        private int _fbArmed = -2;
        private bool _fbCanAnswer;
        private bool _fbShown;

        // ---- snapshot & recommendation state ----
        private TrollTollView _trollView = new TrollTollView();
        private TrollActionRecommendation _currentRec = TrollActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;
        private int _lastAttackBucket = -2;
        private int _lastThawBucket = -2;
        private float _interruptUntil;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _ritualGazeTracker;
        private GazeLockState _lastRitualGaze;
        private string _lastGazeTargetNode;
        private float _gazeLostSeconds;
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
        private string _holdTargetId;
        private string _holdItemId;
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

        // ---- HUD (sortingOrder = 463; final band map in BuildHud + HauntArHudBands) ----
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
        private Image _stoneVeil;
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
                    if (_holding) CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public bool AreRiddleCardsVisible => _cardsVisible;
        public int ActiveEnemyCount => _activeEnemyCount;
        public int ActiveStoneMarkerCount => _activeStoneCount;
        public TrollTollView CurrentView => _trollView;
        public TrollActionRecommendation CurrentRecommendation => _currentRec;

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null, SpatialArHandsFreeController handsFree = null)
        {
            Unwire();
            ClearArmedAnswer();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            ReplayCachedSnapshot();
            _uiDirty = true;
        }

        public void SetUiVisible(bool visible)
        {
            _uiAllowed = visible;
            if (_canvas != null) _canvas.enabled = _uiAllowed && IsTrollActive();
        }

        /// <summary>Drop every armed answer / pending confirmation (disable, rebind, link loss).</summary>
        private void ClearArmedAnswer()
        {
            TrollTollLogic.ClearArmedAnswer(ref _cardTap, ref _answerLockedUntil, ref _actionShowsConfirm);
            _cardsDirty = true;
            _uiDirty = true;
        }

        /// <summary>Replay the client's cached snapshot only when it belongs to the current joined session.</summary>
        private void ReplayCachedSnapshot()
        {
            if (client != null && client.IsCurrentSession(client.View)) OnSnapshot(client.View);
        }

        private void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            _cardTap = RiddleCardTapState.Cleared();
            BuildHud();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            ClearArmedAnswer();
            Wire();
            ReplayCachedSnapshot();
            _uiDirty = true;
        }

        private void OnDisable()
        {
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            Unwire();
            ClearArmedAnswer();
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
            if (_cardRig != null) Destroy(_cardRig.gameObject);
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
            if (!handsFreeMode || !IsTrollActive() || IsActionsGated()) return;
            if (TryConfirmArmedCard()) return;
            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsTrollActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!TrollTollLogic.ResolveHandsFreeCombatAction(_trollView, actionsGated: false, out TrollCombatCommand cmd)) return;
            if (cmd.kind == TrollCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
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
            if (!handsFreeMode || !IsTrollActive() || IsActionsGated()) return;
            TryConfirmArmedCard();
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsTrollActive() || client == null) return;
            if (_trollView == null || _trollView.downed || _trollView.stone || !TrollTollLogic.IsMovingPhase(_trollView.phase) || IsActionsGated()) return;

            string gazeNode = (_lastRitualGaze.inRange && _lastRitualGaze.inCone && !string.IsNullOrEmpty(_lastGazeTargetNode))
                ? _lastGazeTargetNode
                : _trollView.myNodeId;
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

        // =================================================================== riddle card tapping

        private bool IsCardArmedNow(out int index, out TrollRiddlePart open)
        {
            index = -1;
            open = TrollTollLogic.GetOpenRiddlePart(_trollView);
            if (open == null) return false;
            return TrollTollLogic.IsCardArmed(_cardTap, open.part, Time.realtimeSinceStartup, TrollTollLogic.RiddleTapWindowSeconds, out index) &&
                   index < open.options.Count;
        }

        /// <summary>Sends the armed answer (Poke / Volume Up / fallback pill / second tap). Returns true when a command was sent.</summary>
        private bool TryConfirmArmedCard()
        {
            if (client == null || !IsCardArmedNow(out int index, out TrollRiddlePart open)) return false;
            if (!TrollTollLogic.CanAnswerRiddle(_trollView, IsActionsGated())) return false;
            return SendRiddleAnswer(index);
        }

        private bool SendRiddleAnswer(int optionIndex)
        {
            float now = Time.realtimeSinceStartup;
            if (now < _answerLockedUntil) return false;
            if (!TrollTollLogic.TryBuildRiddleAnswer(_trollView, optionIndex, out int part, out int choice)) return false;
            _cardTap = RiddleCardTapState.Cleared();
            if (client == null || !client.AnswerRiddle(part, choice)) return false;
            _answerLockedUntil = now + TrollTollLogic.RiddleAnswerLockSeconds;
            _cardsDirty = true;
            _uiDirty = true;
            return true;
        }

        private bool TryGetTapScreenPosition(out Vector2 pos)
        {
            pos = default(Vector2);
            if (Input.touchCount > 0)
            {
                Touch t = Input.GetTouch(0);
                if (t.phase != TouchPhase.Began) return false;
                if (EventSystem.current != null && EventSystem.current.IsPointerOverGameObject(t.fingerId)) return false;
                pos = t.position;
                return true;
            }
#if UNITY_EDITOR
            if (Input.GetMouseButtonDown(0))
            {
                if (EventSystem.current != null && EventSystem.current.IsPointerOverGameObject()) return false;
                pos = Input.mousePosition;
                return true;
            }
#endif
            return false;
        }

        private Camera ResolveCamera()
        {
            if (tracker != null && tracker.TrackedCamera != null) return tracker.TrackedCamera;
            return Camera.main;
        }

        private void TickRiddleCardTaps(float now)
        {
            if (!_cardsVisible || _cardCount <= 0 || now < _answerLockedUntil) return;
            if (!TrollTollLogic.CanAnswerRiddle(_trollView, IsActionsGated())) return;
            if (!TryGetTapScreenPosition(out Vector2 screenPos)) return;
            Camera cam = ResolveCamera();
            if (cam == null) return;

            Ray ray = cam.ScreenPointToRay(new Vector3(screenPos.x, screenPos.y, 0f));
            Vector3 up = Vector3.up;
            int bestIndex = -1;
            float bestDist = float.MaxValue;
            for (int i = 0; i < _cardCount; i++)
            {
                if (TrollTollLogic.RayHitsCard(ray.origin, ray.direction, _cardCenters[i], _cardRight, up, CardW * 0.5f, CardH * 0.5f, out float dist) && dist < bestDist)
                {
                    bestDist = dist;
                    bestIndex = i;
                }
            }
            if (bestIndex < 0) return;

            if (TrollTollLogic.AdvanceCardTap(ref _cardTap, bestIndex, _cardPart, now, TrollTollLogic.RiddleTapWindowSeconds))
            {
                SendRiddleAnswer(bestIndex);
            }
            _cardsDirty = true;
            _uiDirty = true;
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
                _cardTap = RiddleCardTapState.Cleared();
                if (_holding) CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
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
            _cardTap = RiddleCardTapState.Cleared();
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
                ClearArmedAnswer();
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;

            // Riddle feedback (codes only; server text is never shown).
            if (string.Equals(code, "SAME_VOICE_NOT_ALLOWED", StringComparison.Ordinal))
            {
                SetRiddleCue("ANOTHER VOICE MUST ANSWER THIS PART", now);
                return;
            }
            if (string.Equals(code, "RIDDLE_OUT_OF_ORDER", StringComparison.Ordinal) ||
                string.Equals(code, "RIDDLE_COMPLETE", StringComparison.Ordinal))
            {
                _cardTap = RiddleCardTapState.Cleared();
                _cardsDirty = true;
                _uiDirty = true;
                return;
            }
            if (string.Equals(code, "PLAYER_STONE", StringComparison.Ordinal))
            {
                _cardTap = RiddleCardTapState.Cleared();
                _uiDirty = true;
            }

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + TrollTollLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    TrollTollLogic.CanAdoptServerHold(_trollView, currentlyHolding: false, _lastCancelledChannelId, out TrollHoldState adopted))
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

            if (TrollTollLogic.IsBeginHoldErrorCode(code))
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
                    _nextBeginRetryAt = now + TrollTollLogic.BeginRetryBackoffSeconds;
                    _uiDirty = true;
                    return;
                }
            }

            if (!_holding) return;

            if (_finishSent &&
                (string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal) ||
                 string.Equals(code, "WARD_REQUIRED", StringComparison.Ordinal)))
            {
                // Crossing without a live Ward (or an early finish) is retried: the server keeps the progress it has.
                _finishSent = false;
                _finishRetryAfter = now + (string.Equals(code, "WARD_REQUIRED", StringComparison.Ordinal) ? TrollTollLogic.FinishRetryBackoffSeconds : 0.15f);
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
            }
        }

        private void SetRiddleCue(string text, float now)
        {
            _riddleCueText = text;
            _riddleCueUntil = now + 4f;
            _uiDirty = true;
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsTrollHaunt)
            {
                ResetForInactive();
                return;
            }

            int previousHp = _trollView != null ? _trollView.hp : 100;
            bool wasHoldingCircuit = _holding && string.Equals(_holdKind, TrollTollLogic.HoldKindCircuit, StringComparison.OrdinalIgnoreCase);

            TrollTollView next = TrollTollLogic.Parse(view.raw);
            if (!next.IsTroll)
            {
                ResetForInactive();
                return;
            }

            _inactiveApplied = false;

            // Gnome-interrupt feedback: the circuit hold vanished unpowered while I took damage.
            if (TrollTollLogic.DetectCircuitInterrupt(wasHoldingCircuit, previousHp, next))
            {
                _interruptUntil = Time.realtimeSinceStartup + TrollTollLogic.InterruptCueSeconds;
                _nextBeginRetryAt = Mathf.Max(_nextBeginRetryAt, Time.realtimeSinceStartup + 1.5f);
            }

            bool partChanged = _trollView == null || TrollTollLogic.GetOpenRiddlePart(_trollView) == null ||
                               TrollTollLogic.GetOpenRiddlePart(next) == null ||
                               TrollTollLogic.GetOpenRiddlePart(_trollView).part != TrollTollLogic.GetOpenRiddlePart(next).part;
            if (partChanged) _cardTap = RiddleCardTapState.Cleared();
            _cardsDirty = true;

            _trollView = next;
            _snapshotSerial++;

            string phase = _trollView.phase;
            bool isWin = TrollTollLogic.IsCompleted(_trollView);
            _lastActivePlay = TrollTollLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            if (_trollView.stone && _holding) CancelActiveHold(sendServerCancel: false);

            SyncEnemyState();
            SyncStoneState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private bool _inactiveApplied;

        private void ResetForInactive()
        {
            if (_inactiveApplied) return; // already reset: unrelated snapshots must not allocate or touch the HUD again
            _inactiveApplied = true;
            _trollView = new TrollTollView();
            _lastActivePlay = false;
            _nextBeginRetryAt = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            _ritualGazeTracker.Reset();
            _lastGazeTargetNode = null;
            _gazeLostSeconds = 0f;
            _pickupDwellSeconds = 0f;
            _cardTap = RiddleCardTapState.Cleared();
            ClearHoldState();
            HideAllAr();
            HideHud();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            for (int i = 0; i < _trollView.strikeTargets.Count; i++)
            {
                if (!string.IsNullOrEmpty(_trollView.strikeTargets[i])) _strikeTargetSet.Add(_trollView.strikeTargets[i]);
            }

            _windupEnemyIds.Clear();
            for (int i = 0; i < _trollView.attacks.Count; i++)
            {
                TrollAttackState a = _trollView.attacks[i];
                if (a != null && !string.IsNullOrEmpty(a.creatureId)) _windupEnemyIds.Add(a.creatureId);
            }

            _aliveEnemyIds.Clear();
            List<TrollEnemyState> enemies = _trollView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                TrollEnemyState e = enemies[i];
                if (e != null && e.alive && !string.IsNullOrEmpty(e.id) && !string.IsNullOrEmpty(e.nodeId)) _aliveEnemyIds.Add(e.id);
            }

            for (int i = 0; i < _enemySlots.Count; i++)
            {
                _enemySlots[i].active = false;
                _enemySlots[i].strikable = false;
                _enemySlots[i].windup = false;
            }
            _nodeSlotCounts.Clear();

            for (int i = 0; i < enemies.Count; i++)
            {
                TrollEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "TrollGnome_" + e.id;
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

                slot.nodeId = e.nodeId;
                slot.slotIndex = countOnNode;
                slot.crouched = e.crouched;
                slot.harass = e.harass;
                slot.strikable = _strikeTargetSet.Contains(e.id);
                slot.windup = _windupEnemyIds.Contains(e.id);
                slot.active = true;
            }
        }

        /// <summary>Stone overlay markers for every OTHER petrified player (my own stone state is the HUD veil).</summary>
        private void SyncStoneState()
        {
            for (int i = 0; i < _stoneSlots.Count; i++) _stoneSlots[i].active = false;
            _stoneNodeCounts.Clear();

            int used = 0;
            for (int i = 0; i < _trollView.players.Count; i++)
            {
                TrollPlayerSummary p = _trollView.players[i];
                if (p == null || !p.stone || string.IsNullOrEmpty(p.nodeId) || string.Equals(p.id, _trollView.myId, StringComparison.Ordinal)) continue;
                if (used >= MaxStoneMarkers) break;

                StoneSlot slot;
                if (used < _stoneSlots.Count) slot = _stoneSlots[used];
                else
                {
                    slot = CreateStoneSlot(used);
                    _stoneSlots.Add(slot);
                }
                used++;

                _stoneNodeCounts.TryGetValue(p.nodeId, out int countOnNode);
                _stoneNodeCounts[p.nodeId] = countOnNode + 1;
                slot.nodeId = p.nodeId;
                slot.slotIndex = countOnNode;
                slot.active = true;
            }
        }

        private void SyncHoldFromSnapshot()
        {
            if (_trollView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_trollView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_trollView.activeHold != null && TrollTollLogic.IsTrollHoldKind(_trollView.activeHold.kind) &&
                        !string.IsNullOrEmpty(_trollView.activeHold.id))
                    {
                        string cancelledId = _trollView.activeHold.id;
                        _lastCancelledChannelId = cancelledId;
                        _pendingTouchCancel = false;
                        if (client != null && client.IsJoined && !client.Stopped) client.Cancel(cancelledId);
                        _uiDirty = true;
                    }
                    return;
                }

                if ((handsFreeMode || _touchPointerDown) &&
                    TrollTollLogic.CanAdoptServerHold(_trollView, currentlyHolding: false, _lastCancelledChannelId, out TrollHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_trollView.downed || _trollView.stone)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_trollView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_trollView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_trollView.activeHold.id)) _holdChannelId = _trollView.activeHold.id;
                if (!string.IsNullOrEmpty(_trollView.activeHold.kind)) _holdKind = _trollView.activeHold.kind;
            }
            else if (_holdServerSeen || _finishSent)
            {
                ClearHoldState();
            }
        }

        // =================================================================== update, hands-free dwell & hold loop

        private void Update()
        {
            if (!IsTrollActive())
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
            int attackBucket = ComputeAttackBucket();
            int thawBucket = _trollView.stone && _trollView.selfThawRemainingMs >= 0 ? Mathf.CeilToInt(_trollView.selfThawRemainingMs * 0.001f) : -1;
            int armed = IsCardArmedNow(out int armedIdx, out _) ? armedIdx : -1;

            if (gated != _lastGated ||
                strikeOnCooldown != _lastStrikeCooldown ||
                handsFreeMode != _lastHandsFreeMode ||
                hasNativeVolumeBridge != _lastHasNativeVolumeBridge ||
                attackBucket != _lastAttackBucket ||
                thawBucket != _lastThawBucket ||
                armed != _lastArmedIndex)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
                _lastHasNativeVolumeBridge = hasNativeVolumeBridge;
                _lastAttackBucket = attackBucket;
                _lastThawBucket = thawBucket;
                _lastArmedIndex = armed;
                _cardsDirty = true;
                _uiDirty = true;
            }

            TickRiddleCardTaps(now);
            UpdateFallbackCards(now, gated);

            if (_trollView.stone)
            {
                _ritualGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
            }
            else if (handsFreeMode)
            {
                TickHandsFreeAutoPickup(now, dt, gated);
                TickHandsFreeAutoRitual(now, dt, gated);
            }
            else if (_holding)
            {
                TickTouchHold(now, gated);
            }

            ApplyHudBands();
            if (_uiDirty) RefreshHud(now, gated);
        }

        private int ComputeAttackBucket()
        {
            if (!TrollTollLogic.HasIncomingAttack(_trollView, out TrollAttackState a)) return -1;
            return Mathf.CeilToInt(Mathf.Max(0, a.hitInMs) * 0.01f);
        }

        private void TickHandsFreeAutoPickup(float now, float dt, bool gated)
        {
            if (gated || _holding || now < _nextPickupAllowedAt)
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                return;
            }

            TrollItemState item = TrollTollLogic.FindAutoPickupItem(_trollView, actionsGated: false);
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
                targetNode = TrollTollLogic.GetNodeForHoldKind(_trollView, _holdKind);
                ritualEligible = !gated && !_trollView.downed && !_trollView.stone && string.Equals(_trollView.myNodeId, targetNode, StringComparison.Ordinal);
            }
            else
            {
                TrollRitualTargetKind eligible = TrollTollLogic.ResolveEligibleRitualTarget(_trollView, gated, out string eligibleNode, out _, out _);
                if (eligible != TrollRitualTargetKind.None)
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
                    requireStillness: !_holding);
            }
            else
            {
                bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
                if (isStill || _holding)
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
            if (_holding && !(gaze.inRange && gaze.inCone)) _gazeLostSeconds += dt;
            else _gazeLostSeconds = 0f;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            TrollAutoRitualDecision step = TrollTollLogic.EvaluateAutoRitualStep(
                _trollView, gated, isStopped, gaze, _gazeLostSeconds, _holding, _holdKind, _holdChannelId,
                elapsed, _nextAckAt, now, _finishSent, _finishRetryAfter, _nextBeginRetryAt);

            switch (step.action)
            {
                case TrollAutoRitualAction.BeginBless:
                    if (client != null && client.BlessStone(step.targetId, step.itemId))
                    {
                        _holdTargetId = step.targetId;
                        _holdItemId = step.itemId;
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, TrollTollLogic.HoldKindBless);
                        _uiDirty = true;
                    }
                    break;

                case TrollAutoRitualAction.BeginCircuit:
                    if (client != null && client.BeginTrollCircuit())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, TrollTollLogic.HoldKindCircuit);
                        _uiDirty = true;
                    }
                    break;

                case TrollAutoRitualAction.BeginCrossing:
                    if (client != null && client.BeginTrollCrossing())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, TrollTollLogic.HoldKindCrossing);
                        _uiDirty = true;
                    }
                    break;

                case TrollAutoRitualAction.BeginWard:
                    if (client != null && client.BeginTrollWard())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, TrollTollLogic.HoldKindWard);
                        _uiDirty = true;
                    }
                    break;

                case TrollAutoRitualAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
                    }
                    break;

                case TrollAutoRitualAction.FinishBless:
                    _finishSent = client != null && client.FinishBlessStone(step.channelId);
                    break;

                case TrollAutoRitualAction.FinishCircuit:
                    _finishSent = client != null && client.FinishTrollCircuit(step.channelId);
                    break;

                case TrollAutoRitualAction.FinishCrossing:
                    _finishSent = client != null && client.FinishTrollCrossing(step.channelId);
                    break;

                case TrollAutoRitualAction.CancelHold:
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
            if (gated || _trollView.downed || _trollView.stone)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_trollView.downed && !_trollView.stone;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId)) _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
            }

            float progress = TrollTollLogic.ComputeHoldProgress01(_trollView, _holdKind, elapsed);

            if (client != null && TrollTollLogic.CanSendFinish(_holdChannelId, _finishSent, now, _finishRetryAfter))
            {
                if (string.Equals(_holdKind, TrollTollLogic.HoldKindBless, StringComparison.OrdinalIgnoreCase) &&
                    elapsed >= TrollTollLogic.BlessDurationSeconds)
                {
                    _finishSent = client.FinishBlessStone(_holdChannelId);
                }
                else if (string.Equals(_holdKind, TrollTollLogic.HoldKindCircuit, StringComparison.OrdinalIgnoreCase) &&
                         elapsed >= _trollView.troll.circuit.durationMs * 0.001f)
                {
                    _finishSent = client.FinishTrollCircuit(_holdChannelId);
                }
                else if (string.Equals(_holdKind, TrollTollLogic.HoldKindCrossing, StringComparison.OrdinalIgnoreCase) &&
                         TrollTollLogic.CrossingProgressFull(_trollView))
                {
                    _finishSent = client.FinishTrollCrossing(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            SetHoldBar(progress);

            int pct = Mathf.RoundToInt(progress * 100f);
            string kindKey = _holdKind ?? "";
            if (_actionButtonLabel != null &&
                (pct != _lastProgressTenths || _finishSent != _lastProgressFinishSent || !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = pct;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                string prefix = GetHoldTitle(kindKey);
                _actionButtonLabel.text = _finishSent ? prefix + " (FINISHING...)" : string.Format("{0} {1}%", prefix, pct);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsTrollActive())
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

            UpdateRings(frozen, pulse);
            UpdateRiddleCards();
            UpdateStoneMarkers();
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsTrollActive()
        {
            return client != null && client.View != null && client.View.IsTrollHaunt &&
                   _trollView != null && _trollView.IsTroll;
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
            if (handsFreeMode || !IsTrollActive() || IsActionsGated() || _holding) return;

            TrollActionRecommendation rec = TrollTollLogic.ResolvePrimaryAction(_trollView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == TrollActionKind.ContinueHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) && string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal)) return;
                _pointerDownStartedHold = true;
                _holdTargetId = rec.targetId;
                BeginLocalHold(rec.channelId, serverSeen: true, viaTouch: true, now, rec.holdKind);
                if (!string.IsNullOrEmpty(rec.channelId)) client.HoldAck(rec.channelId);
            }
            else
            {
                if (now < _nextBeginRetryAt) return;
                bool sent = false;
                if (rec.kind == TrollActionKind.BeginBless) sent = client.BlessStone(rec.targetId, rec.itemId);
                else if (rec.kind == TrollActionKind.BeginCircuit) sent = client.BeginTrollCircuit();
                else if (rec.kind == TrollActionKind.BeginCrossing) sent = client.BeginTrollCrossing();
                else if (rec.kind == TrollActionKind.BeginWard) sent = client.BeginTrollWard();
                if (!sent) return;
                _pointerDownStartedHold = true;
                _holdTargetId = rec.targetId;
                _holdItemId = rec.itemId;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, rec.holdKind);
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
                if (!_holdServerSeen && string.IsNullOrEmpty(_holdChannelId)) _pendingTouchCancel = true;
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
            if (!IsTrollActive() || IsActionsGated()) return;

            // ONLY the explicitly labelled CONFIRM ANSWER pill confirms an armed riddle answer (a wrong answer petrifies): touch-mode
            // strike / pickup / sidestep taps never do. In touch mode the answer is confirmed by a second tap on the same card.
            if (_actionShowsConfirm)
            {
                TryConfirmArmedCard();
                return;
            }
            if (handsFreeMode) return;

            TrollActionRecommendation rec = TrollTollLogic.ResolvePrimaryAction(_trollView, false);
            if (rec.requiresHold || rec.kind == TrollActionKind.None) return;

            switch (rec.kind)
            {
                case TrollActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case TrollActionKind.Sidestep:
                    if (client.Sidestep()) _uiDirty = true;
                    break;
                case TrollActionKind.StrikeEnemy:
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
            _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
            _finishRetryAfter = 0f;
            _gazeLostSeconds = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(TrollHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            _holdTargetId = adopted.targetId;
            _holdItemId = adopted.itemId;
            if (TrollTollLogic.KeepsTrackedHoldTimers(_holding, _holdChannelId, _holdKind, adopted))
            {
                // Same channel: attach the server id only. Restarting the clocks on each ALREADY_CHANNELLING echo kept bless/circuit from finishing.
                _holdChannelId = adopted.id;
                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(adopted.kind)) _holdKind = adopted.kind;
                return;
            }
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _trollView != null && _trollView.activeHold != null) channel = _trollView.activeHold.id;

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
            _holdTargetId = null;
            _holdItemId = null;
            _holdServerSeen = false;
            _finishSent = false;
            _holdStartedAt = 0f;
            _nextAckAt = 0f;
            _finishRetryAfter = 0f;
            _gazeLostSeconds = 0f;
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
            _canvas = B4Ui.MakeCanvas("TrollTollHudCanvas", sortingOrder, transform);

            // Full-screen petrified veil (behind the banner, never blocks touches).
            var veilGo = new GameObject("StoneVeil", typeof(RectTransform));
            veilGo.transform.SetParent(_canvas.transform, false);
            _stoneVeil = veilGo.AddComponent<Image>();
            _stoneVeil.color = StoneVeilColor;
            _stoneVeil.raycastTarget = false;
            B4Ui.Anchor((RectTransform)veilGo.transform, 0f, 0f, 1f, 1f);
            veilGo.SetActive(false);

            // BAND MAP (final; table + owners in HauntArHudBands): action/hold bar y 0.398..0.438 x 0.03..0.49 (clear of quick-use <=0.395,
            // spotter badge x>=0.64, breather >=0.44); status banner = top gap 0.932..safeTop-0.046 (above GameType 0.87..0.93, below the REC
            // row), or the mid band 0.665..0.725 on notched screens (hidden in a breather); riddle fallback cards 0.445..0.655 (R3 only, so
            // no breather panel; clear of the shared status 0.80..0.85 and the REC safety banner 0.73..0.83). Offering <=0.31 is never touched.
            // Root is full-screen; every child is anchored in absolute screen fractions.
            var rootGo = new GameObject("TrollHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0f, 0f, 1f, 1f);
            _hudRoot = rootGo;

            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0.03f, HauntArHudBands.TopBannerMinY, 0.97f, 0.954f);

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
            B4Ui.Anchor((RectTransform)progGo.transform, HauntArHudBands.ActionBand.xMin, HauntArHudBands.ActionBand.yMin, HauntArHudBands.ActionBand.xMax, HauntArHudBands.ActionBand.yMax);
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

            _actionButton = B4Ui.MakeButton(rootGo.transform, "TrollFallbackActionButton", "", _font, PickupBtnColor, HauntArHudBands.ActionBand.xMin, HauntArHudBands.ActionBand.yMin, HauntArHudBands.ActionBand.xMax, HauntArHudBands.ActionBand.yMax);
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

            BuildFallbackCards();
            HideHud();
        }

        private void HideHud()
        {
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_stoneVeil != null && _stoneVeil.gameObject.activeSelf) _stoneVeil.gameObject.SetActive(false);
            if (_fallbackRoot != null && _fallbackRoot.activeSelf) _fallbackRoot.SetActive(false);
            _fbShown = false;
            _actionShowsConfirm = false;
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        // =================================================================== screen-space riddle fallback

        /// <summary>True when the billboarded world cards are actually drawn (shared with <see cref="UpdateRiddleCards"/>): anchor + camera + within range.</summary>
        private bool TryResolveWorldCards(out Camera cam, out Vector3 nodeWorld)
        {
            cam = ResolveCamera();
            nodeWorld = default(Vector3);
            RefreshNodesIfNeeded();
            bool showAr = ComputeShowAr();   // same gate Update uses before it draws any AR (HideAllAr otherwise)
            bool resolved = showAr && cam != null && TrollTollLogic.GetOpenRiddlePart(_trollView) != null && TryNodeWorld(TrollTollLogic.GetRiddleNodeId(_trollView), out nodeWorld);
            float sqr = resolved ? (cam.transform.position - nodeWorld).sqrMagnitude : 0f;
            return TrollTollLogic.WorldCardsVisible(_lastActivePlay && showAr, TrollTollLogic.GetOpenRiddlePart(_trollView) != null, cam != null, _trollView != null && _trollView.downed, resolved, sqr, cardMaxViewMeters);
        }

        private void BuildFallbackCards()
        {
            // Open part list in the riddle band (y 0.445..0.655): only ever shown in R3 (no breather panel then); clear of the shared status (0.80..0.85).
            var go = new GameObject("RiddleFallbackCards", typeof(RectTransform));
            go.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)go.transform, HauntArHudBands.RiddleFallbackBand.xMin, HauntArHudBands.RiddleFallbackBand.yMin, HauntArHudBands.RiddleFallbackBand.xMax, HauntArHudBands.RiddleFallbackBand.yMax);
            var bg = go.AddComponent<Image>();
            bg.color = new Color(0.06f, 0.05f, 0.10f, 0.78f);
            bg.raycastTarget = false;
            _fallbackRoot = go;

            _fallbackPrompt = B4Ui.MakeText(go.transform, "Prompt", "", 26, _font, TextAnchor.MiddleCenter, Color.white);
            _fallbackPrompt.resizeTextForBestFit = true;
            _fallbackPrompt.resizeTextMinSize = 14;
            _fallbackPrompt.resizeTextMaxSize = 26;
            B4Ui.Anchor(_fallbackPrompt.rectTransform, 0.03f, 0.70f, 0.97f, 0.98f);

            for (int i = 0; i < MaxRiddleCards; i++)
            {
                int col = i % 2;
                int row = i / 2;
                float x0 = col == 0 ? 0.03f : 0.52f;
                float x1 = col == 0 ? 0.48f : 0.97f;
                float y1 = row == 0 ? 0.68f : 0.38f;
                Button b = B4Ui.MakeButton(go.transform, "Option" + i, "", _font, CardColor, x0, y1 - 0.27f, x1, y1);
                int index = i;
                b.onClick.AddListener(() => OnFallbackCardClicked(index));
                _fallbackButtons[i] = b;
                _fallbackBgs[i] = b.GetComponent<Image>();
                Text label = b.GetComponentInChildren<Text>(true);
                if (label != null)
                {
                    label.fontSize = 26;
                    label.resizeTextForBestFit = true;
                    label.resizeTextMinSize = 14;
                    label.resizeTextMaxSize = 26;
                }
                _fallbackLabels[i] = label;
            }

            _fallbackLedger = B4Ui.MakeText(go.transform, "SolvedLedger", "", 20, _font, TextAnchor.MiddleLeft, new Color(0.7f, 1f, 0.8f, 1f));
            _fallbackLedger.resizeTextForBestFit = true;
            _fallbackLedger.resizeTextMinSize = 10;
            _fallbackLedger.resizeTextMaxSize = 20;
            B4Ui.Anchor(_fallbackLedger.rectTransform, 0.03f, 0.01f, 0.97f, 0.10f);
            go.SetActive(false);
        }

        private void OnFallbackCardClicked(int index)
        {
            float now = Time.realtimeSinceStartup;
            if (now < _answerLockedUntil || !IsTrollActive()) return;
            if (!TrollTollLogic.CanAnswerRiddle(_trollView, IsActionsGated())) return;
            TrollRiddlePart open = TrollTollLogic.GetOpenRiddlePart(_trollView);
            if (open == null || index < 0 || index >= open.options.Count) return;
            // Two taps on the SAME option (a wrong answer petrifies): the first arms, the second sends.
            if (TrollTollLogic.AdvanceCardTap(ref _cardTap, index, open.part, now, TrollTollLogic.RiddleTapWindowSeconds))
            {
                SendRiddleAnswer(index);
            }
            _cardsDirty = true;
            _uiDirty = true;
        }

        /// <summary>Gated screen-space card list: shown only when the player stands at the riddle node and the node has no world anchor.</summary>
        private void UpdateFallbackCards(float now, bool gated)
        {
            if (_fallbackRoot == null) return;
            TrollRiddlePart open = TrollTollLogic.GetOpenRiddlePart(_trollView);
            bool want = client != null && TrollTollLogic.FallbackCardsWanted(_uiAllowed, client.IsJoined, _lastActivePlay, open != null,
                TrollTollLogic.AtRiddleNode(_trollView), _trollView.downed, _trollView.stone, TryResolveWorldCards(out _, out _));
            if (_fallbackRoot.activeSelf != want) _fallbackRoot.SetActive(want);
            if (!want)
            {
                _fbShown = false;
                return;
            }

            bool canAnswer = TrollTollLogic.CanAnswerRiddle(_trollView, gated) && now >= _answerLockedUntil;
            int armed = TrollTollLogic.IsCardArmed(_cardTap, open.part, now, TrollTollLogic.RiddleTapWindowSeconds, out int armedIndex) ? armedIndex : -1;
            if (_fbShown && _fbSerial == _snapshotSerial && _fbArmed == armed && _fbCanAnswer == canAnswer) return;
            _fbShown = true;
            _fbSerial = _snapshotSerial;
            _fbArmed = armed;
            _fbCanAnswer = canAnswer;

            _fallbackPrompt.text = "PART " + open.part + "/" + _trollView.troll.riddle.totalParts + ": " + open.prompt;
            int count = Mathf.Min(MaxRiddleCards, open.options.Count);
            for (int i = 0; i < MaxRiddleCards; i++)
            {
                bool active = i < count;
                if (_fallbackButtons[i].gameObject.activeSelf != active) _fallbackButtons[i].gameObject.SetActive(active);
                if (!active) continue;
                bool isArmed = armed == i;
                _fallbackButtons[i].interactable = canAnswer;
                _fallbackBgs[i].color = isArmed ? CardArmedColor : CardColor;
                if (_fallbackLabels[i] != null) _fallbackLabels[i].text = isArmed ? open.options[i] + "\nTAP AGAIN" : open.options[i];
            }
            _fallbackLedger.text = TrollTollLogic.FormatSolvedLedger(_trollView).Replace("\n", "   ");
        }

        private void UpdateHandsFreeRitualBar(float ritualProgress01, GazeLockState gaze)
        {
            if (_ritualProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_ritualProgressRoot.activeSelf != showBar) _ritualProgressRoot.SetActive(showBar);
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastProgressHoldKind = "";
                _lastRitualFill = -1f;
                return;
            }

            float fill = _holding ? Mathf.Clamp01(ritualProgress01) : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_ritualProgressFill != null && Mathf.Abs(fill - _lastRitualFill) > 0.005f)
            {
                _lastRitualFill = fill;
                _ritualProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int pct = _holding ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Clamp01(ritualProgress01) * 100f)) : -2;
            string kindKey = _holdKind ?? "";

            if (_ritualProgressText != null &&
                (pct != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent ||
                 !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = pct;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                if (_holding)
                {
                    string title = GetHoldTitle(kindKey);
                    _ritualProgressText.text = _finishSent ? title + ": FINISHING..." : string.Format("{0} {1}% \u2014 KEEP STEADY GAZE", title, pct);
                }
                else
                {
                    _ritualProgressText.text = "LOCKING GAZE \u2014 HOLD STILL";
                }
            }
        }


        // ---- HUD band map (see HauntArHudBands for the full table) ----
        private float _bandSafeTop = -1f;
        private float _bandSafeBottom = -1f;
        private bool _bandBreather;
        private bool _bandLobby;
        private bool _bandSafety;
        private bool _bandsApplied;

        /// <summary>Re-anchor the banner / private strip when the safe area, breather / lobby phase or a REC safety banner changes (cheap: compared every frame).</summary>
        private void ApplyHudBands()
        {
            if (client == null) return;
            string phase = _trollView.phase;
            bool breather = BreatherShopLogic.IsBreatherPhase(phase);
            bool lobby = BreatherShopLogic.IsLobbyPhase(phase);
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking, client.HostPaused);
            float safeTop = HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height);
            float safeBottom = HauntArHudBands.NormalizedSafeBottom(Screen.safeArea, Screen.height);
            if (_bandsApplied && Mathf.Abs(safeTop - _bandSafeTop) < 0.0005f && Mathf.Abs(safeBottom - _bandSafeBottom) < 0.0005f &&
                breather == _bandBreather && lobby == _bandLobby && safety == _bandSafety) return;
            _bandsApplied = true;
            _bandSafeTop = safeTop;
            _bandSafeBottom = safeBottom;
            _bandBreather = breather;
            _bandLobby = lobby;
            _bandSafety = safety;

            HudBand banner = HauntArHudBands.ResolveBanner(safeTop, breather, lobby, safety);
            if (_bannerBg != null)
            {
                if (banner.visible) B4Ui.Anchor((RectTransform)_bannerBg.transform, banner.xMin, banner.yMin, banner.xMax, banner.yMax);
                _bannerBg.gameObject.SetActive(banner.visible);
            }
            if (_fallbackRoot != null)
            {
                HudBand fb = HauntArHudBands.RiddleFallbackBand;
                B4Ui.Anchor((RectTransform)_fallbackRoot.transform, fb.xMin, fb.yMin, fb.xMax, fb.yMax);
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsTrollActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);
            if (_stoneVeil != null)
            {
                bool veil = _trollView.stone;
                if (_stoneVeil.gameObject.activeSelf != veil) _stoneVeil.gameObject.SetActive(veil);
            }

            bool incoming = TrollTollLogic.HasIncomingAttack(_trollView, out TrollAttackState attack);
            bool interrupted = now < _interruptUntil;
            bool riddleCue = now < _riddleCueUntil && !string.IsNullOrEmpty(_riddleCueText);
            bool armed = IsCardArmedNow(out int armedIdx, out TrollRiddlePart armedPart);

            if (_bannerBg != null)
            {
                if (_trollView.stone) _bannerBg.color = BannerStoneBgColor;
                else if (incoming || interrupted) _bannerBg.color = BannerDangerBgColor;
                else if (_trollView.troll.toll.ready) _bannerBg.color = BannerTollBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = TrollTollLogic.FormatStatusBanner(_trollView);
                if (incoming) banner = TrollTollLogic.FormatSidestepCue(attack);
                else if (interrupted) banner = TrollTollLogic.FormatCircuitInterruptCue();
                else if (armed) banner = "ANSWER: " + armedPart.options[armedIdx] + "? TAP AGAIN / POKE TO CONFIRM";
                else if (riddleCue) banner = _riddleCueText;
                if (gated && !string.IsNullOrEmpty(client.PauseReason)) banner = client.PauseReason + " | " + banner;
                if (!string.Equals(_lastBannerText, banner, StringComparison.Ordinal))
                {
                    _lastBannerText = banner;
                    _bannerText.text = banner;
                }
            }

            _currentRec = TrollTollLogic.ResolvePrimaryAction(_trollView, gated);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showPill = handsFreeMode && !_holding &&
                TrollTollLogic.ShouldShowQuickFallbackPill(_trollView, gated, true, hasNativeVolumeBridge, armed, out _);

            if (_actionButton != null)
            {
                bool showButton = showPill || (!handsFreeMode && (_holding || _currentRec.kind != TrollActionKind.None));
                _actionShowsConfirm = showPill && showButton;
                if (_actionButton.gameObject.activeSelf != showButton) _actionButton.gameObject.SetActive(showButton);

                if (showButton)
                {
                    if (showPill)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = ConfirmBtnColor;
                        if (_actionButtonLabel != null) _actionButtonLabel.text = TrollTollLogic.ConfirmRiddleFallbackLabel;
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding && _currentRec.kind == TrollActionKind.StrikeEnemy && now < _strikeReadyAt;
                        _actionButton.interactable = !gated && !strikeCoolingDown;
                        if (_actionButtonBg != null) _actionButtonBg.color = _holding ? HoldActiveBtnColor : ResolveActionColor(_currentRec.kind);
                        if (!_holding && _actionButtonLabel != null)
                        {
                            _actionButtonLabel.text = strikeCoolingDown ? "STRIKE (COOLING...)" : _currentRec.label;
                            SetHoldBar(0f);
                        }
                    }
                }
            }

            if ((!handsFreeMode || showPill) && _ritualProgressRoot != null && _ritualProgressRoot.activeSelf)
            {
                _ritualProgressRoot.SetActive(false);
            }
        }

        private static string GetHoldTitle(string holdKind)
        {
            if (string.Equals(holdKind, TrollTollLogic.HoldKindBless, StringComparison.OrdinalIgnoreCase)) return "BLESS";
            if (string.Equals(holdKind, TrollTollLogic.HoldKindCircuit, StringComparison.OrdinalIgnoreCase)) return "CIRCUIT";
            if (string.Equals(holdKind, TrollTollLogic.HoldKindCrossing, StringComparison.OrdinalIgnoreCase)) return "CROSSING";
            return "WARD";
        }

        private static Color ResolveActionColor(TrollActionKind kind)
        {
            switch (kind)
            {
                case TrollActionKind.ContinueHold: return HoldActiveBtnColor;
                case TrollActionKind.PickupItem: return PickupBtnColor;
                case TrollActionKind.BeginBless: return BlessBtnColor;
                case TrollActionKind.BeginCircuit: return CircuitBtnColor;
                case TrollActionKind.BeginCrossing: return CrossBtnColor;
                case TrollActionKind.BeginWard: return WardBtnColor;
                case TrollActionKind.Sidestep: return SidestepBtnColor;
                case TrollActionKind.StrikeEnemy: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsTrollActive()) return false;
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

        private bool TryNodeWorld(string nodeId, out Vector3 world)
        {
            world = default(Vector3);
            if (string.IsNullOrEmpty(nodeId) || !_nodeRoom.TryGetValue(nodeId, out Vector3 room)) return false;
            if (_location == null || !_location.TryRoomToWorldPosition(room, out world)) return false;
            world.y += groundYOffset;
            return true;
        }

        private void UpdateRings(bool frozen, float pulse)
        {
            TrollBossState t = _trollView.troll;
            bool isWin = TrollTollLogic.IsCompleted(_trollView);
            float breathe = frozen ? 0.5f : pulse;
            bool interrupted = Time.realtimeSinceStartup < _interruptUntil;

            // 1. Riddle ring at the server's riddle node (haunt.troll.riddle.nodeId): violet while open, green once complete.
            if (!_lastActivePlay || !TryNodeWorld(TrollTollLogic.GetRiddleNodeId(_trollView), out Vector3 riddlePos))
            {
                SetRingShown(_riddleRing, false);
            }
            else
            {
                if (_riddleRing == null) _riddleRing = CreateOctagonalRing("riddle", 0.50f, riddleRingColor);
                _riddleRing.root.position = riddlePos;
                Color col = isWin ? completedGoldColor : (t.riddle.complete ? riddleDoneColor : riddleRingColor);
                float alpha = isWin ? 0.84f : (t.riddle.complete ? 0.62f : Mathf.Clamp(0.36f + 0.26f * breathe, 0.28f, 0.72f));
                ApplyColor(_riddleRing.mat, col, alpha);
                SetRingShown(_riddleRing, true);
            }

            // 2. Circuit ring at corner-a: amber until powered, cyan after; red flash on a gnome interrupt; fills while held.
            if (!_lastActivePlay || !TryNodeWorld(TrollTollLogic.GetCircuitNodeId(_trollView), out Vector3 circuitPos))
            {
                SetRingShown(_circuitRing, false);
            }
            else
            {
                if (_circuitRing == null) _circuitRing = CreateOctagonalRing("circuit", 0.46f, circuitLockedColor);
                _circuitRing.root.position = circuitPos;
                Color col;
                float alpha;
                if (isWin) { col = completedGoldColor; alpha = 0.84f; }
                else if (interrupted) { col = interruptColor; alpha = Mathf.Clamp(0.52f + 0.36f * breathe, 0.30f, 0.90f); }
                else if (t.circuit.powered) { col = circuitPoweredColor; alpha = 0.78f; }
                else
                {
                    bool holdingCircuit = _holding && string.Equals(_holdKind, TrollTollLogic.HoldKindCircuit, StringComparison.OrdinalIgnoreCase);
                    float p = holdingCircuit ? TrollTollLogic.ComputeHoldProgress01(_trollView, _holdKind, Mathf.Max(0f, Time.realtimeSinceStartup - _holdStartedAt)) : 0f;
                    col = Color.Lerp(circuitLockedColor, circuitPoweredColor, p);
                    alpha = Mathf.Clamp(0.38f + 0.34f * p + 0.18f * breathe, 0.28f, 0.88f);
                }
                ApplyColor(_circuitRing.mat, col, alpha);
                SetRingShown(_circuitRing, true);
            }

            // 3. Ward ring at spine: only meaningful once the toll is ready and the Ward is not waived (multiplayer).
            bool wardRelevant = _lastActivePlay && t.toll.ready && t.toll.wardRequired && !t.soloMode && !isWin;
            if (!wardRelevant || !TryNodeWorld(TrollTollLogic.GetWardNodeId(_trollView), out Vector3 wardPos))
            {
                SetRingShown(_wardRing, false);
            }
            else
            {
                if (_wardRing == null) _wardRing = CreateOctagonalRing("ward", 0.44f, wardIdleColor);
                _wardRing.root.position = wardPos;
                bool active = t.toll.wardActive || !string.IsNullOrEmpty(t.toll.wardHolderId);
                ApplyColor(_wardRing.mat, active ? wardActiveColor : wardIdleColor, Mathf.Clamp((active ? 0.60f : 0.40f) + 0.26f * breathe, 0.28f, 0.86f));
                SetRingShown(_wardRing, true);
            }

            // 4. Crossing ring at tribute-door: locked amber, active gold (progress), paused orange when the Ward drops.
            bool crossingRelevant = _lastActivePlay && (t.toll.ready || isWin);
            if (!crossingRelevant || !TryNodeWorld(TrollTollLogic.GetBridgeNodeId(_trollView), out Vector3 bridgePos))
            {
                SetRingShown(_crossingRing, false);
            }
            else
            {
                if (_crossingRing == null) _crossingRing = CreateOctagonalRing("crossing", 0.52f, crossingLockedColor);
                _crossingRing.root.position = bridgePos;
                Color col;
                float alpha;
                if (isWin) { col = completedGoldColor; alpha = 0.86f; }
                else if (t.toll.paused) { col = crossingPausedColor; alpha = Mathf.Clamp(0.42f + 0.38f * breathe, 0.30f, 0.86f); }
                else if (t.toll.crossingActive)
                {
                    float p = TrollTollLogic.ComputeCrossingProgress01(_trollView);
                    col = Color.Lerp(crossingLockedColor, crossingActiveColor, p);
                    alpha = Mathf.Clamp(0.46f + 0.34f * p + 0.14f * breathe, 0.30f, 0.90f);
                }
                else { col = crossingLockedColor; alpha = Mathf.Clamp(0.40f + 0.26f * breathe, 0.28f, 0.74f); }
                ApplyColor(_crossingRing.mat, col, alpha);
                SetRingShown(_crossingRing, true);
            }
        }

        /// <summary>Positions + fills the billboarded riddle card rig. Text/colours are only rewritten when they change.</summary>
        private void UpdateRiddleCards()
        {
            TrollRiddlePart open = TrollTollLogic.GetOpenRiddlePart(_trollView);
            bool wantShow = TryResolveWorldCards(out Camera cam, out Vector3 nodeWorld);

            if (!wantShow)
            {
                SetCardsVisible(false);
                return;
            }

            EnsureCardRig();
            Vector3 center = nodeWorld + new Vector3(0f, cardHeightMeters, 0f);
            Vector3 toward = cam.transform.position - center;
            toward.y = 0f;
            if (toward.sqrMagnitude < 1e-4f) toward = -cam.transform.forward;
            toward.y = 0f;
            Quaternion rot = Quaternion.LookRotation(-toward.normalized, Vector3.up); // canvas +Z points away from the viewer
            _cardRig.SetPositionAndRotation(center, rot);
            _cardRight = rot * Vector3.right;

            int count = Mathf.Min(MaxRiddleCards, open.options.Count);
            if (count != _cardCount || open.part != _cardPart)
            {
                _cardCount = count;
                _cardPart = open.part;
                _cardsDirty = true;
            }

            float gridHalfH = ((((count + 1) / 2) - 1) * 0.5f + 0.5f) * (CardH + CardGap) - CardGap * 0.5f;
            for (int i = 0; i < MaxRiddleCards; i++)
            {
                CardPanel panel = _optionPanels[i];
                bool active = i < count;
                if (panel.rect.gameObject.activeSelf != active) panel.rect.gameObject.SetActive(active);
                if (!active) continue;
                Vector2 off = TrollTollLogic.GetCardGridOffset(i, count, CardW, CardH, CardGap);
                panel.rect.anchoredPosition = off * PanelPxPerMeter;
                _cardCenters[i] = center + _cardRight * off.x + Vector3.up * off.y;
            }

            if (_cardsDirty)
            {
                _cardsDirty = false;
                bool canAnswer = TrollTollLogic.CanAnswerRiddle(_trollView, IsActionsGated()) && Time.realtimeSinceStartup >= _answerLockedUntil;
                bool hasArmed = TrollTollLogic.IsCardArmed(_cardTap, open.part, Time.realtimeSinceStartup, TrollTollLogic.RiddleTapWindowSeconds, out int armedIndex);

                SetPanel(_promptPanel, "PART " + open.part + "/" + _trollView.troll.riddle.totalParts + ": " + open.prompt, PromptCardColor);
                _promptPanel.rect.anchoredPosition = new Vector2(0f, (gridHalfH + CardGap + 0.14f) * PanelPxPerMeter);

                for (int i = 0; i < count; i++)
                {
                    bool isArmed = hasArmed && armedIndex == i;
                    string label = isArmed ? open.options[i] + "\nTAP AGAIN" : open.options[i];
                    SetPanel(_optionPanels[i], label, isArmed ? CardArmedColor : (canAnswer ? CardColor : new Color(CardColor.r, CardColor.g, CardColor.b, 0.55f)));
                }

                string ledger = TrollTollLogic.FormatSolvedLedger(_trollView);
                bool showLedger = !string.IsNullOrEmpty(ledger);
                if (_ledgerPanel.rect.gameObject.activeSelf != showLedger) _ledgerPanel.rect.gameObject.SetActive(showLedger);
                if (showLedger)
                {
                    SetPanel(_ledgerPanel, ledger, LedgerCardColor);
                    _ledgerPanel.rect.anchoredPosition = new Vector2(0f, -(gridHalfH + CardGap + 0.12f) * PanelPxPerMeter);
                }
            }

            SetCardsVisible(true);
        }

        private void SetCardsVisible(bool visible)
        {
            if (_cardsVisible == visible) return;
            _cardsVisible = visible;
            if (_cardRig != null) _cardRig.gameObject.SetActive(visible);
            if (!visible) _cardCount = 0;
        }

        private void UpdateStoneMarkers()
        {
            int visible = 0;
            for (int i = 0; i < _stoneSlots.Count; i++)
            {
                StoneSlot slot = _stoneSlots[i];
                if (!slot.active || !_lastActivePlay || !TryNodeWorld(slot.nodeId, out Vector3 worldPos))
                {
                    SetStoneShown(slot, false);
                    continue;
                }

                float angle = slot.slotIndex * 2.1f + 0.7f;
                float radius = 0.34f + 0.08f * slot.slotIndex;
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, 0.42f, Mathf.Sin(angle) * radius);
                ApplyColor(slot.mat, stoneColor, stoneColor.a);
                SetStoneShown(slot, true);
                visible++;
            }
            _activeStoneCount = visible;
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = TrollTollLogic.IsCompleted(_trollView);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                EnemySlot slot = _enemySlots[i];
                if (!slot.active || !_lastActivePlay || isWin || !TryNodeWorld(slot.nodeId, out Vector3 worldPos))
                {
                    SetEnemyShown(slot, false);
                    continue;
                }

                // Crouched gnomes squat low and flat in the corner; the ambush windup pops them up and enlarges them.
                bool crouched = slot.crouched && !slot.windup;
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = crouched ? 0.12f : 0.30f;
                float hover = crouched ? 0f : 0.04f * Mathf.Sin(_animT * 2.2f + slot.phase);
                float windupLift = slot.windup ? 0.14f : 0f;
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover + windupLift, Mathf.Sin(angle) * radius);
                slot.root.localScale = slot.windup ? new Vector3(1.3f, 1.3f, 1.3f) : (crouched ? new Vector3(1.15f, 0.45f, 1.15f) : Vector3.one);

                Color baseCol = slot.windup ? windupColor : (slot.strikable ? strikableColor : (slot.harass ? gnomeHarassColor : gnomeColor));
                float targetAlpha = (slot.strikable || slot.windup)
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
            if (_arRoot == null) _arRoot = new GameObject("HauntTrollArRoot").transform;
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("TrollRing_" + tag);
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
            return new RingVisual { root = rootGo.transform, mat = mat, shown = false };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("TrollGnome_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.24f, 0.34f, 0.24f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = gnomeColor;
            initCol.a = Mathf.Min(initCol.a, 0.78f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);
            ConfigureRenderer(mesh, mat);
            mesh.SetActive(false); // HauntMonsters draws the enemy

            rootGo.SetActive(false);
            return new EnemySlot { id = enemyId, root = rootGo.transform, mat = mat, phase = index * 0.85f };
        }

        private StoneSlot CreateStoneSlot(int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("TrollStone_" + index);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.30f, 0.84f, 0.30f);
            mesh.transform.localPosition = Vector3.zero;

            Material mat = OcclusionMaterialGenerator.CreateUnlit(stoneColor);
            if (mat != null) _materials.Add(mat);
            ConfigureRenderer(mesh, mat);

            rootGo.SetActive(false);
            return new StoneSlot { root = rootGo.transform, mat = mat };
        }

        private void EnsureCardRig()
        {
            if (_cardRig != null) return;

            var rigGo = new GameObject("HauntTrollRiddleRig", typeof(RectTransform));
            rigGo.layer = 2; // Ignore Raycast
            _cardRig = rigGo.transform;
            _cardCanvas = rigGo.AddComponent<Canvas>();
            _cardCanvas.renderMode = RenderMode.WorldSpace;
            var rigRect = (RectTransform)rigGo.transform;
            rigRect.sizeDelta = new Vector2(1200f, 900f);
            rigRect.localScale = new Vector3(1f / PanelPxPerMeter, 1f / PanelPxPerMeter, 1f / PanelPxPerMeter);

            _promptPanel = CreateCardPanel("Prompt", 1000f, 240f, 34, PromptCardColor);
            _ledgerPanel = CreateCardPanel("SolvedLedger", 1000f, 200f, 30, LedgerCardColor);
            for (int i = 0; i < MaxRiddleCards; i++)
            {
                _optionPanels[i] = CreateCardPanel("Option" + i, CardW * PanelPxPerMeter, CardH * PanelPxPerMeter, 34, CardColor);
            }
            rigGo.SetActive(false);
            _cardsVisible = false;
            _cardsDirty = true;
        }

        private CardPanel CreateCardPanel(string name, float widthPx, float heightPx, int fontSize, Color bg)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.layer = 2;
            go.transform.SetParent(_cardRig, false);
            var rect = (RectTransform)go.transform;
            rect.sizeDelta = new Vector2(widthPx, heightPx);
            var img = go.AddComponent<Image>();
            img.color = bg;
            img.raycastTarget = false;

            Text text = B4Ui.MakeText(go.transform, "Label", "", fontSize, _font, TextAnchor.MiddleCenter, Color.white);
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = fontSize;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            B4Ui.Anchor(text.rectTransform, 0.03f, 0.04f, 0.97f, 0.96f);
            return new CardPanel { rect = rect, bg = img, text = text, lastColor = bg };
        }

        private static void SetPanel(CardPanel panel, string text, Color color)
        {
            if (panel == null) return;
            if (!string.Equals(panel.lastText, text, StringComparison.Ordinal))
            {
                panel.lastText = text;
                panel.text.text = text;
            }
            if (panel.lastColor != color)
            {
                panel.lastColor = color;
                panel.bg.color = color;
            }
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

        private static void SetStoneShown(StoneSlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private void HideAllAr()
        {
            _shown = false;
            _activeEnemyCount = 0;
            _activeStoneCount = 0;
            SetRingShown(_riddleRing, false);
            SetRingShown(_circuitRing, false);
            SetRingShown(_wardRing, false);
            SetRingShown(_crossingRing, false);
            SetCardsVisible(false);
            for (int i = 0; i < _enemySlots.Count; i++) SetEnemyShown(_enemySlots[i], false);
            for (int i = 0; i < _stoneSlots.Count; i++) SetStoneShown(_stoneSlots[i], false);
        }
    }
}
