using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Fairy Queen H9-02 <c>items</c> (<c>cold-iron-nail</c>, <c>rowan-charm</c>, <c>true-name-scroll</c>).</summary>
    [Serializable]
    public sealed class FairyItemState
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

        public FairyItemState() { }

        public FairyItemState(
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

    /// <summary>Parsed snapshot enemy entry (Glamour Wisp or Bramble Sprite) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class FairyEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public FairyEnemyState() { }

        public FairyEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed public player summary from <c>players</c> (strictly never contains changeling identity).</summary>
    [Serializable]
    public sealed class FairyPlayerSummary
    {
        public string id;
        public string name;
        public string nodeId;
        public bool downed;
        public bool connected = true;

        public FairyPlayerSummary() { }

        public FairyPlayerSummary(string id, string name = "", string nodeId = "", bool downed = false, bool connected = true)
        {
            this.id = id;
            this.name = name;
            this.nodeId = nodeId;
            this.downed = downed;
            this.connected = connected;
        }
    }

    /// <summary>Parsed active ritual hold channel from <c>you.hold</c> or <c>haunt.holds</c> (<c>fairy-ward</c> / <c>fairy-banish</c>).</summary>
    [Serializable]
    public sealed class FairyHoldState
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

        public FairyHoldState() { }

        public FairyHoldState(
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

    /// <summary>Parsed Sidhe Fairy Queen boss &amp; circle-vote state from <c>haunt.fairy</c>.</summary>
    [Serializable]
    public sealed class FairyBossState
    {
        public int hp;
        public int maxHp;
        public bool changelingExposed;
        public string exposedChangelingId = "";
        public List<string> removedVoterIds = new List<string>();
        public int eligibleVoterCount;
        public bool trueNameSpoken;
        public bool wardAvailable;
        public bool banishAvailable;
        public string wardHolderId = "";
        public string banishHolderId = "";
        public int dualWardBanishMs;
        public int banishDurationMs = FairyVoteLogic.DefaultBanishDurationMs;
        public string wardNodeId = FairyVoteLogic.DefaultWardNodeId;
        public string banishNodeId = FairyVoteLogic.DefaultBanishNodeId;
        public bool soloMode;
        public string decoyNodeId = "";
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Sidhe Fairy Queen H9-02 Circle Vote &amp; Banish state.</summary>
    [Serializable]
    public sealed class FairyVoteView
    {
        public string scenarioId = "minotaur";
        public bool IsFairy => string.Equals(scenarioId, FairyVoteLogic.FairyScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;

        /// <summary>Strictly parsed from private <c>you.isChangeling</c> only; never read from shared fields.</summary>
        public bool isChangeling;
        public bool removedFromCircle;

        public FairyBossState fairy = new FairyBossState();
        public FairyHoldState activeHold;
        public List<FairyHoldState> holds = new List<FairyHoldState>();
        public List<FairyPlayerSummary> players = new List<FairyPlayerSummary>();
        public List<FairyItemState> items = new List<FairyItemState>();
        public List<string> inventory = new List<string>();
        public List<FairyEnemyState> enemies = new List<FairyEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for Fairy Queen H9-02 fallback touch mode.</summary>
    public enum FairyActionKind
    {
        None,
        ContinueHold,
        PickupItem,
        BeginBanish,
        BeginWard,
        SpeakTrueName,
        UseRowanCharm,
        VoteChangeling,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for Fairy Queen H9-02.</summary>
    [Serializable]
    public sealed class FairyActionRecommendation
    {
        public FairyActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public int remainingMs;
        public bool requiresHold;

        public static FairyActionRecommendation None()
        {
            return new FairyActionRecommendation { kind = FairyActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free combat command for Fairy Queen H9-02.</summary>
    public enum FairyCombatKind
    {
        None,
        StrikeEnemy
    }

    [Serializable]
    public struct FairyCombatCommand
    {
        public FairyCombatKind kind;
        public string targetId;
    }

    /// <summary>Compact single-tap fallback pill kind for hands-free mode when volume bridge is absent or Circle Vote is active.</summary>
    public enum FairyFallbackPillKind
    {
        None,
        SpeakTrueName,
        UseRowanCharm,
        VoteSuspect
    }

    /// <summary>Target R3 proximity + gaze ritual for Fairy Queen H9-02.</summary>
    public enum FairyRitualTargetKind
    {
        None,
        SoloDecoyVote,
        FairyWard,
        FairyBanish
    }

    /// <summary>Deterministic step action for Fairy Queen R3 proximity + gaze auto-dwell state machine.</summary>
    public enum FairyAutoRitualAction
    {
        None,
        VoteDecoy,
        BeginWard,
        BeginBanish,
        SendHoldAck,
        FinishBanish,
        CancelHold
    }

    [Serializable]
    public struct FairyAutoRitualDecision
    {
        public FairyAutoRitualAction action;
        public string holdKind;
        public string targetId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, strict per-viewer changeling privacy cue, Circle Vote &amp; solo decoy unmasking,
    /// Rowan Charm / True Name gating, dual-node Ward (<c>spine</c>) + Banish (<c>mouth</c>) 2 s overlap step machine,
    /// and authoritative <c>strikeTargets</c> combat resolution for Sidhe Fairy Queen H9-02
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class FairyVoteLogic
    {
        public const string FairyScenarioId = "H9-02.fairy-vote";
        public const string BanishedOutcomeWon = "FAIRY_QUEEN_BANISHED";
        public const string CircleBrokenOutcomeFailed = "FAIRY_CIRCLE_BROKEN";

        public const string DefaultWardNodeId = "spine";
        public const string DefaultBanishNodeId = "mouth";
        public const string DefaultTrueNameNodeId = "spine";
        public const string DefaultDecoyNodeId = "corner-a";
        public const string DecoyTargetId = "glamour-decoy";
        public const int DefaultBanishDurationMs = 2000;
        public const float DefaultBanishDurationSeconds = 2.0f;
        public const int RowanCharmSanityCost = 10;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;

        public const string HoldKindWard = "fairy-ward";
        public const string HoldKindBanish = "fairy-banish";

        public const string FairyQueenTargetId = "fairy-queen";
        public const string ColdIronNailId = "cold-iron-nail";
        public const string RowanCharmId = "rowan-charm";
        public const string TrueNameScrollId = "true-name-scroll";

        public const string SpeakTrueNameFallbackLabel = "SPEAK TRUE NAME";
        public const string RowanCharmFallbackLabel = "ROWAN CHARM";

        /// <summary>Subtle low-profile private cue for the changeling player (never shows a large shoulder-surfable "CHANGELING" banner).</summary>
        public const string PrivateChangelingCue = "GLAMOUR ACTIVE \u00B7 BLEND IN";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="FairyVoteView"/>.
        /// Strictly parses <c>isChangeling</c> ONLY from private <c>you.isChangeling</c>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static FairyVoteView Parse(JObject snap)
        {
            var view = new FairyVoteView();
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
                // STRICT PER-VIEWER PRIVACY: read exclusively from private `you` block.
                view.isChangeling = SafeBool(youObj["isChangeling"], false);
                view.removedFromCircle = SafeBool(youObj["removedFromCircle"], false);
                ParseStringList(youObj["inventory"] as JArray, view.inventory);

                var holdObj = youObj["hold"] as JObject;
                if (holdObj != null)
                {
                    FairyHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var fairyObj = hauntObj["fairy"] as JObject ?? hauntObj["boss"] as JObject;
                if (fairyObj != null)
                {
                    view.fairy.hp = Math.Max(0, SafeInt(fairyObj["hp"], 0));
                    view.fairy.maxHp = Math.Max(0, SafeInt(fairyObj["maxHp"], 0));
                    view.fairy.changelingExposed = SafeBool(fairyObj["changelingExposed"], false);
                    view.fairy.exposedChangelingId = view.fairy.changelingExposed
                        ? (SafeString(fairyObj["exposedChangelingId"]) ?? "")
                        : "";
                    ParseStringList(fairyObj["removedVoterIds"] as JArray, view.fairy.removedVoterIds);
                    view.fairy.eligibleVoterCount = Math.Max(0, SafeInt(fairyObj["eligibleVoterCount"], 0));
                    view.fairy.trueNameSpoken = SafeBool(fairyObj["trueNameSpoken"], false);
                    view.fairy.wardAvailable = SafeBool(fairyObj["wardAvailable"], false);
                    view.fairy.banishAvailable = SafeBool(fairyObj["banishAvailable"], false);
                    view.fairy.wardHolderId = SafeString(fairyObj["wardHolderId"]) ?? "";
                    view.fairy.banishHolderId = SafeString(fairyObj["banishHolderId"]) ?? "";
                    view.fairy.dualWardBanishMs = Math.Max(0, SafeInt(fairyObj["dualWardBanishMs"], 0));
                    int durationMs = SafeInt(fairyObj["banishDurationMs"], DefaultBanishDurationMs);
                    view.fairy.banishDurationMs = durationMs > 0 ? durationMs : DefaultBanishDurationMs;

                    string wNode = SafeString(fairyObj["wardNodeId"]);
                    view.fairy.wardNodeId = string.IsNullOrEmpty(wNode) ? DefaultWardNodeId : wNode;

                    string bNode = SafeString(fairyObj["banishNodeId"]);
                    view.fairy.banishNodeId = string.IsNullOrEmpty(bNode) ? DefaultBanishNodeId : bNode;

                    view.fairy.soloMode = SafeBool(fairyObj["soloMode"], false);
                    string dNode = SafeString(fairyObj["decoyNodeId"]);
                    view.fairy.decoyNodeId = !string.IsNullOrEmpty(dNode)
                        ? dNode
                        : (view.fairy.soloMode ? DefaultDecoyNodeId : "");
                    view.fairy.outcome = SafeString(fairyObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            // Reconcile removedFromCircle if server listed myId in removedVoterIds
            if (!view.removedFromCircle && !string.IsNullOrEmpty(view.myId) &&
                ContainsOrdinal(view.fairy.removedVoterIds, view.myId))
            {
                view.removedFromCircle = true;
            }

            ParsePlayers(snap["players"] as JArray, view.players);
            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>Returns true when Sidhe Fairy Queen H9-02 has been won (<c>FAIRY_QUEEN_BANISHED</c>).</summary>
        public static bool IsCompleted(FairyVoteView view)
        {
            if (view == null) return false;
            string outcome = view.fairy != null ? (view.fairy.outcome ?? "") : "";
            return string.Equals(outcome, BanishedOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Returns true when the haunt has ended in failure (<c>FAIRY_CIRCLE_BROKEN</c> or party wipe).</summary>
        public static bool IsFailed(FairyVoteView view)
        {
            if (view == null) return false;
            string outcome = view.fairy != null ? (view.fairy.outcome ?? "") : "";
            return string.Equals(outcome, CircleBrokenOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "FAILED", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Returns the subtle, shoulder-surf-safe private cue (<c>"GLAMOUR ACTIVE · BLEND IN"</c>) ONLY when the local
        /// player's private <c>you.isChangeling</c> is true and the impostor has not yet been exposed.
        /// Never returns the word <c>"CHANGELING"</c>.
        /// </summary>
        public static string FormatPrivateRoleCue(FairyVoteView view)
        {
            if (view == null || !view.IsFairy || !view.isChangeling) return "";
            if (IsCompleted(view) || IsFailed(view)) return "";
            if (view.fairy != null && view.fairy.changelingExposed) return "";
            if (!IsMovingPhase(view.phase)) return "";
            return PrivateChangelingCue;
        }

        /// <summary>
        /// Checks whether <c>SpeakTrueName()</c> is valid right now: strictly R3, <c>changelingExposed &amp;&amp; !trueNameSpoken</c>,
        /// at <c>spine</c>, and <c>!removedFromCircle</c>.
        /// </summary>
        public static bool CanSpeakTrueName(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || view.removedFromCircle || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.fairy == null || !view.fairy.changelingExposed || view.fairy.trueNameSpoken) return false;

            string trueNameNode = DefaultTrueNameNodeId;
            return !string.IsNullOrEmpty(view.myNodeId) &&
                   string.Equals(view.myNodeId, trueNameNode, StringComparison.Ordinal);
        }

        /// <summary>
        /// Checks whether <c>UseRowanCharm(itemId)</c> is valid right now:
        /// R2 or R3, carrying ready usable <c>rowan-charm</c>, <c>sanity &gt;= 10</c>, AND either
        /// <c>"fairy-queen"</c> is in authoritative <c>strikeTargets</c> OR solo R3 at <c>decoyNodeId</c> before <c>changelingExposed</c>.
        /// </summary>
        public static bool CanUseRowanCharm(FairyVoteView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsFairy || view.downed || actionsGated) return false;
            bool isR2 = string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase);
            bool isR3 = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            if (!isR2 && !isR3) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.sanity < RowanCharmSanityCost) return false;

            bool queenInRange = ContainsIgnoreCase(view.strikeTargets, FairyQueenTargetId);
            string decoyNode = GetDecoyNodeId(view);
            bool soloDecoyEligible = isR3 && view.fairy != null && view.fairy.soloMode && !view.fairy.changelingExposed &&
                                     !string.IsNullOrEmpty(decoyNode) &&
                                     string.Equals(view.myNodeId, decoyNode, StringComparison.Ordinal);
            if (!queenInRange && !soloDecoyEligible) return false;

            FairyItemState charm = FindCarriedReadyRowanCharm(view);
            if (charm == null) return false;
            itemId = charm.id;
            return true;
        }

        /// <summary>Checks whether solo-mode gaze auto-vote at <c>corner-a</c> (<c>decoyNodeId</c>) is valid right now.</summary>
        public static bool CanAutoVoteDecoyAtCornerA(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || view.removedFromCircle || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.fairy == null || !view.fairy.soloMode || view.fairy.changelingExposed) return false;

            string decoyNode = GetDecoyNodeId(view);
            return !string.IsNullOrEmpty(decoyNode) &&
                   string.Equals(view.myNodeId, decoyNode, StringComparison.Ordinal);
        }

        /// <summary>Checks whether multiplayer Circle Vote is currently available to the local player.</summary>
        public static bool CanVoteChangelingMultiplayer(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || view.removedFromCircle || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.fairy == null || view.fairy.soloMode || view.fairy.changelingExposed) return false;
            return GetVoteCandidates(view).Count > 0;
        }

        /// <summary>Returns ordered suspect candidates for R3 multiplayer Circle Vote (other players only; never allows self-vote).</summary>
        public static List<FairyPlayerSummary> GetVoteCandidates(FairyVoteView view)
        {
            var result = new List<FairyPlayerSummary>();
            if (view == null || view.players == null || view.players.Count == 0) return result;

            for (int i = 0; i < view.players.Count; i++)
            {
                FairyPlayerSummary p = view.players[i];
                if (p == null || string.IsNullOrEmpty(p.id)) continue;
                if (!string.Equals(p.id, view.myId, StringComparison.Ordinal))
                {
                    result.Add(p);
                }
            }

            result.Sort((a, b) => string.CompareOrdinal(a.id, b.id));
            return result;
        }

        /// <summary>Finds a distinct player currently standing at the local player's node (for proximity suspect pre-selection).</summary>
        public static FairyPlayerSummary FindProximityVoteCandidate(FairyVoteView view)
        {
            if (view == null || string.IsNullOrEmpty(view.myNodeId) || view.players == null) return null;
            for (int i = 0; i < view.players.Count; i++)
            {
                FairyPlayerSummary p = view.players[i];
                if (p == null || string.IsNullOrEmpty(p.id)) continue;
                if (string.Equals(p.id, view.myId, StringComparison.Ordinal)) continue;
                if (string.Equals(p.nodeId, view.myNodeId, StringComparison.Ordinal))
                {
                    return p;
                }
            }
            return null;
        }

        /// <summary>
        /// Determines which compact single-tap fallback pill should be shown in hands-free mode:
        /// 1) <c>SpeakTrueName</c> when eligible at <c>spine</c> and <c>!hasNativeVolumeBridge</c>;
        /// 2) <c>UseRowanCharm</c> when eligible and <c>!hasNativeVolumeBridge</c>;
        /// 3) <c>VoteSuspect</c> in multiplayer R3 before exposed so players can explicitly pick &amp; vote a suspect.
        /// </summary>
        public static FairyFallbackPillKind ResolveHandsFreeFallbackPill(
            FairyVoteView view,
            bool actionsGated,
            bool hasNativeVolumeBridge,
            out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsFairy || view.downed || actionsGated) return FairyFallbackPillKind.None;

            if (!hasNativeVolumeBridge && CanSpeakTrueName(view, actionsGated: false))
            {
                return FairyFallbackPillKind.SpeakTrueName;
            }

            if (!hasNativeVolumeBridge && CanUseRowanCharm(view, actionsGated: false, out string charmId))
            {
                itemId = charmId;
                return FairyFallbackPillKind.UseRowanCharm;
            }

            if (CanVoteChangelingMultiplayer(view, actionsGated: false))
            {
                return FairyFallbackPillKind.VoteSuspect;
            }

            return FairyFallbackPillKind.None;
        }

        /// <summary>
        /// Checks whether the local player can begin/hold <c>fairy-ward</c> at <c>spine</c>:
        /// strictly R3, multiplayer only (<c>!soloMode</c>), <c>!removedFromCircle</c>, <c>changelingExposed &amp;&amp; trueNameSpoken &amp;&amp; wardAvailable</c>,
        /// ward slot open for me, and I am NOT the <c>banishHolderId</c>.
        /// </summary>
        public static bool CanAutoWardAtSpine(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || view.removedFromCircle || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.fairy == null || view.fairy.soloMode) return false;
            if (!view.fairy.changelingExposed || !view.fairy.trueNameSpoken || !view.fairy.wardAvailable) return false;

            if (!string.IsNullOrEmpty(view.fairy.banishHolderId) &&
                string.Equals(view.fairy.banishHolderId, view.myId, StringComparison.Ordinal))
            {
                return false;
            }

            if (!string.IsNullOrEmpty(view.fairy.wardHolderId) &&
                !string.Equals(view.fairy.wardHolderId, view.myId, StringComparison.Ordinal))
            {
                return false;
            }

            string wardNode = GetWardNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) &&
                   string.Equals(view.myNodeId, wardNode, StringComparison.Ordinal);
        }

        /// <summary>
        /// Checks whether the local player can begin/hold <c>fairy-banish</c> at <c>mouth</c>:
        /// strictly R3, <c>!removedFromCircle</c>, <c>changelingExposed &amp;&amp; trueNameSpoken &amp;&amp; banishAvailable</c>,
        /// banish slot open for me, and distinct from <c>wardHolderId</c> (or solo mode).
        /// </summary>
        public static bool CanAutoBanishAtMouth(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || view.removedFromCircle || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.fairy == null || !view.fairy.changelingExposed || !view.fairy.trueNameSpoken || !view.fairy.banishAvailable)
            {
                return false;
            }

            if (!view.fairy.soloMode &&
                !string.IsNullOrEmpty(view.fairy.wardHolderId) &&
                string.Equals(view.fairy.wardHolderId, view.myId, StringComparison.Ordinal))
            {
                return false;
            }

            if (!string.IsNullOrEmpty(view.fairy.banishHolderId) &&
                !string.Equals(view.fairy.banishHolderId, view.myId, StringComparison.Ordinal))
            {
                return false;
            }

            string banishNode = GetBanishNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) &&
                   string.Equals(view.myNodeId, banishNode, StringComparison.Ordinal);
        }

        /// <summary>Returns true when <c>FinishFairyBanish</c> can complete (2 s dual overlap in multiplayer, or 2 s solo banish hold).</summary>
        public static bool IsBanishReadyToFinish(FairyVoteView view, float localHoldElapsedSec)
        {
            if (view == null || view.fairy == null) return false;
            int targetMs = view.fairy.banishDurationMs > 0 ? view.fairy.banishDurationMs : DefaultBanishDurationMs;
            if (view.fairy.soloMode)
            {
                // Compare in milliseconds. Mono can retain 2000 * 0.001f as slightly more than 2 seconds.
                return view.fairy.dualWardBanishMs >= targetMs ||
                       localHoldElapsedSec * 1000f >= targetMs;
            }

            bool hasDistinctPair = !string.IsNullOrEmpty(view.fairy.wardHolderId) &&
                                   !string.IsNullOrEmpty(view.fairy.banishHolderId) &&
                                   !string.Equals(view.fairy.wardHolderId, view.fairy.banishHolderId, StringComparison.Ordinal);
            return hasDistinctPair && view.fairy.dualWardBanishMs >= targetMs;
        }

        /// <summary>Resolves the active R3 proximity + gaze auto-dwell target (Solo Decoy Vote, Ward at spine, or Banish at mouth).</summary>
        public static FairyRitualTargetKind ResolveEligibleRitualTarget(FairyVoteView view, bool actionsGated, out string nodeId)
        {
            nodeId = null;
            if (CanAutoVoteDecoyAtCornerA(view, actionsGated))
            {
                nodeId = GetDecoyNodeId(view);
                return FairyRitualTargetKind.SoloDecoyVote;
            }

            if (CanAutoBanishAtMouth(view, actionsGated))
            {
                nodeId = GetBanishNodeId(view);
                return FairyRitualTargetKind.FairyBanish;
            }

            if (CanAutoWardAtSpine(view, actionsGated))
            {
                nodeId = GetWardNodeId(view);
                return FairyRitualTargetKind.FairyWard;
            }

            return FairyRitualTargetKind.None;
        }

        public static bool IsFairyHoldKind(string holdKind)
        {
            return string.Equals(holdKind, HoldKindWard, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Checks whether an active server-owned <c>fairy-ward</c> or <c>fairy-banish</c> hold should be adopted locally
        /// when no local hold is currently tracked, preventing duplicate begin commands.
        /// </summary>
        public static bool CanAdoptServerHold(
            FairyVoteView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out FairyHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsFairy || view.downed || view.removedFromCircle) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!IsFairyHoldKind(view.activeHold.kind)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a Fairy begin-hold command.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                   string.Equals(code, "VOTER_REMOVED", StringComparison.Ordinal) ||
                   string.Equals(code, "CHANGELING_NOT_EXPOSED", StringComparison.Ordinal) ||
                   string.Equals(code, "TRUE_NAME_NOT_SPOKEN", StringComparison.Ordinal) ||
                   string.Equals(code, "SOLO_NO_WARD_NEEDED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "SLOT_OCCUPIED", StringComparison.Ordinal) ||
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
        /// prefers alive Wisps / Bramble Sprites (same node first), then <c>"fairy-queen"</c> in R2/R3 when in <c>strikeTargets</c>.
        /// Never fires blind out-of-range <c>hitFairy</c>.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(FairyVoteView view, bool actionsGated, out FairyCombatCommand command)
        {
            command = default(FairyCombatCommand);
            if (view == null || !view.IsFairy || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsCompleted(view) || IsFailed(view)) return false;

            string enemyTargetId = SelectNearestStrikeTarget(view, includeQueen: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new FairyCombatCommand
                {
                    kind = FairyCombatKind.StrikeEnemy,
                    targetId = enemyTargetId
                };
                return true;
            }

            if ((string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) &&
                ContainsIgnoreCase(view.strikeTargets, FairyQueenTargetId))
            {
                command = new FairyCombatCommand
                {
                    kind = FairyCombatKind.StrikeEnemy,
                    targetId = FairyQueenTargetId
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for R3-only proximity + gaze auto-dwell rituals:
        /// - Solo decoy auto-vote at <c>corner-a</c> (<c>VoteChangeling("glamour-decoy")</c>) before exposure
        /// - Dual-node <c>fairy-ward</c> at <c>spine</c> (multiplayer: sustains <c>HoldAck</c> until banish finishes or cancelled)
        /// - <c>fairy-banish</c> at <c>mouth</c> (sustains <c>HoldAck</c> and fires <c>FinishFairyBanish</c> at 2 s overlap or 2 s solo).
        /// Cancels cleanly on look-away, node exit, or gating (local-only on <c>ALL-STOP</c>).
        /// </summary>
        public static FairyAutoRitualDecision EvaluateAutoRitualStep(
            FairyVoteView view,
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
            var decision = new FairyAutoRitualDecision
            {
                action = FairyAutoRitualAction.None,
                holdKind = activeHoldKind,
                channelId = activeChannelId
            };

            if (view == null || !view.IsFairy)
            {
                return decision;
            }

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    IsFairyHoldKind(view.activeHold.kind))
                {
                    return decision;
                }

                if (!gaze.locked) return decision;

                FairyRitualTargetKind target = ResolveEligibleRitualTarget(view, actionsGated, out _);
                switch (target)
                {
                    case FairyRitualTargetKind.SoloDecoyVote:
                        decision.action = FairyAutoRitualAction.VoteDecoy;
                        decision.targetId = DecoyTargetId;
                        decision.progress01 = 1f;
                        break;
                    case FairyRitualTargetKind.FairyWard:
                        decision.action = FairyAutoRitualAction.BeginWard;
                        decision.holdKind = HoldKindWard;
                        decision.progress01 = 0f;
                        break;
                    case FairyRitualTargetKind.FairyBanish:
                        decision.action = FairyAutoRitualAction.BeginBanish;
                        decision.holdKind = HoldKindBanish;
                        decision.progress01 = 0f;
                        break;
                }
                return decision;
            }

            string resolvedKind = !string.IsNullOrEmpty(activeHoldKind)
                ? activeHoldKind
                : (view.activeHold != null ? view.activeHold.kind : "");
            bool isWard = string.Equals(resolvedKind, HoldKindWard, StringComparison.OrdinalIgnoreCase);
            bool isBanish = string.Equals(resolvedKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase);

            string expectedNode = isWard ? GetWardNodeId(view) : GetBanishNodeId(view);
            bool atNode = !string.IsNullOrEmpty(view.myNodeId) &&
                          string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
            bool isR3 = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            bool windowOpen = isR3 && view.fairy != null && view.fairy.changelingExposed && view.fairy.trueNameSpoken &&
                              (isWard ? (view.fairy.wardAvailable && !view.fairy.soloMode) : view.fairy.banishAvailable);
            bool shouldCancel = actionsGated || view.downed || view.removedFromCircle || gaze.cancelled || !atNode ||
                                (!windowOpen && !IsCompleted(view));

            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = FairyAutoRitualAction.CancelHold;
                decision.holdKind = resolvedKind;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            decision.holdKind = resolvedKind;
            decision.progress01 = ComputeDualOverlapProgress01(view, holdElapsedSec);

            // Only the banish holder calls FinishFairyBanish; the ward holder sustains HoldAck until banish completes.
            if (isBanish && !finishSent && nowSec >= finishRetryAfter && IsBanishReadyToFinish(view, holdElapsedSec))
            {
                decision.action = FairyAutoRitualAction.FinishBanish;
                decision.channelId = activeChannelId;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = FairyAutoRitualAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            return decision;
        }

        /// <summary>Finds the highest-priority STAGED item at the local player's current node for proximity auto-pickup.</summary>
        public static FairyItemState FindAutoPickupItem(FairyVoteView view, bool actionsGated)
        {
            if (view == null || !view.IsFairy || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        /// <summary>Resolves the highest-priority context action for fallback touch mode (when <c>handsFreeMode == false</c>).</summary>
        public static FairyActionRecommendation ResolvePrimaryAction(FairyVoteView view, bool actionsGated, string selectedVoteTargetId = null)
        {
            if (view == null || !view.IsFairy || view.downed || actionsGated)
            {
                return FairyActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return FairyActionRecommendation.None();
            }

            // 1. Continue active fairy-ward or fairy-banish hold
            if (view.activeHold != null && IsFairyHoldKind(view.activeHold.kind))
            {
                bool isWard = string.Equals(view.activeHold.kind, HoldKindWard, StringComparison.OrdinalIgnoreCase);
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.ContinueHold,
                    label = isWard ? "HOLDING WARD AT SPINE" : "HOLDING BANISH AT MOUTH",
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId)
                        ? (isWard ? GetWardNodeId(view) : GetBanishNodeId(view))
                        : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = view.activeHold.kind,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up STAGED item at current node
            FairyItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 3. R3 ritual holds (Banish at mouth / Ward at spine)
            if (CanAutoBanishAtMouth(view, actionsGated: false))
            {
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.BeginBanish,
                    label = view.fairy.soloMode ? "HOLD 2s: BANISH QUEEN" : "HOLD 2s: BANISH AT MOUTH",
                    nodeId = GetBanishNodeId(view),
                    holdKind = HoldKindBanish,
                    remainingMs = view.fairy.banishDurationMs > 0 ? view.fairy.banishDurationMs : DefaultBanishDurationMs,
                    requiresHold = true
                };
            }

            if (CanAutoWardAtSpine(view, actionsGated: false))
            {
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.BeginWard,
                    label = "HOLD: FAIRY WARD AT SPINE",
                    nodeId = GetWardNodeId(view),
                    holdKind = HoldKindWard,
                    remainingMs = view.fairy.banishDurationMs > 0 ? view.fairy.banishDurationMs : DefaultBanishDurationMs,
                    requiresHold = true
                };
            }

            // 4. Speak True Name at spine
            if (CanSpeakTrueName(view, actionsGated: false))
            {
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.SpeakTrueName,
                    label = SpeakTrueNameFallbackLabel,
                    nodeId = DefaultTrueNameNodeId,
                    requiresHold = false
                };
            }

            // 5. Rowan Charm (R2/R3 stun or solo decoy)
            if (CanUseRowanCharm(view, actionsGated: false, out string charmId))
            {
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.UseRowanCharm,
                    label = RowanCharmFallbackLabel,
                    itemId = charmId,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 6. R3 Circle Vote (solo decoy at corner-a, or multiplayer suspect)
            if (CanAutoVoteDecoyAtCornerA(view, actionsGated: false))
            {
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.VoteChangeling,
                    label = "EXPOSE GLAMOUR DECOY",
                    targetId = DecoyTargetId,
                    nodeId = GetDecoyNodeId(view),
                    requiresHold = false
                };
            }

            if (CanVoteChangelingMultiplayer(view, actionsGated: false))
            {
                List<FairyPlayerSummary> candidates = GetVoteCandidates(view);
                FairyPlayerSummary chosen = null;
                if (!string.IsNullOrEmpty(selectedVoteTargetId))
                {
                    for (int i = 0; i < candidates.Count; i++)
                    {
                        if (string.Equals(candidates[i].id, selectedVoteTargetId, StringComparison.Ordinal))
                        {
                            chosen = candidates[i];
                            break;
                        }
                    }
                }
                if (chosen == null) chosen = FindProximityVoteCandidate(view) ?? (candidates.Count > 0 ? candidates[0] : null);
                if (chosen != null)
                {
                    string display = !string.IsNullOrEmpty(chosen.name) ? chosen.name.ToUpperInvariant() : chosen.id.ToUpperInvariant();
                    return new FairyActionRecommendation
                    {
                        kind = FairyActionKind.VoteChangeling,
                        label = "VOTE: " + display,
                        targetId = chosen.id,
                        requiresHold = false
                    };
                }
            }

            // 7. Strike nearest authoritative target
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out FairyCombatCommand cmd))
            {
                bool isQueen = string.Equals(cmd.targetId, FairyQueenTargetId, StringComparison.OrdinalIgnoreCase);
                return new FairyActionRecommendation
                {
                    kind = FairyActionKind.StrikeEnemy,
                    label = isQueen ? "STRIKE FAIRY QUEEN" : "STRIKE FAE",
                    targetId = cmd.targetId,
                    requiresHold = false
                };
            }

            return FairyActionRecommendation.None();
        }

        /// <summary>
        /// Formats a concise HUD status banner for Sidhe Fairy Queen H9-02.
        /// STRICT PRIVACY: never reveals whether the local player is the changeling and never displays a big "CHANGELING" banner!
        /// </summary>
        public static string FormatStatusBanner(FairyVoteView view)
        {
            if (view == null || !view.IsFairy) return "";

            string phase = view.phase ?? "";
            if (IsCompleted(view))
            {
                return "SIDHE FAIRY QUEEN BANISHED!";
            }

            if (IsFailed(view))
            {
                string outcome = view.fairy != null ? (view.fairy.outcome ?? "") : "";
                return string.Equals(outcome, CircleBrokenOutcomeFailed, StringComparison.OrdinalIgnoreCase)
                    ? "HAUNT FAILED — CIRCLE BROKEN"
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
                return "FAIRY QUEEN — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: FIND COLD IRON, ROWAN CHARM & SCROLL";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR GLAMOUR WISPS (" + alive + " LEFT)"
                    : "R1: CLEAR GLAMOUR WISPS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & CARRY COLD IRON";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R2: CLEAR BRAMBLE SPRITES (" + alive + " LEFT)"
                    : "R2: DODGE QUEEN LURES";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR CIRCLE VOTE";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                FairyBossState f = view.fairy;
                int hp = f != null ? f.hp : 0;
                int maxHp = f != null ? f.maxHp : 0;
                string stats = maxHp > 0 ? "QUEEN " + hp + "/" + maxHp : "QUEEN " + hp;

                if (view.removedFromCircle)
                {
                    return stats + " | REMOVED FROM CIRCLE — SUPPORT TEAM";
                }

                if (f != null && !f.changelingExposed)
                {
                    if (f.soloMode)
                    {
                        return stats + " | EXPOSE DECOY AT CORNER-A";
                    }
                    return stats + " | CIRCLE VOTE (" + f.eligibleVoterCount + " VOTERS)";
                }

                if (f != null && !f.trueNameSpoken)
                {
                    return stats + " | IMPOSTOR UNMASKED — SPEAK NAME AT SPINE";
                }

                if (f != null)
                {
                    int targetMs = f.banishDurationMs > 0 ? f.banishDurationMs : DefaultBanishDurationMs;
                    int totalSec = Mathf.Max(1, Mathf.RoundToInt(targetMs * 0.001f));
                    if (f.soloMode)
                    {
                        float heldSec = Mathf.Min(targetMs, Math.Max(0, f.dualWardBanishMs)) * 0.001f;
                        return !string.IsNullOrEmpty(f.banishHolderId)
                            ? stats + string.Format(" | BANISHING {0:0.0}s/{1}s", heldSec, totalSec)
                            : stats + " | HOLD BANISH AT MOUTH (2s)";
                    }

                    bool hasWard = !string.IsNullOrEmpty(f.wardHolderId);
                    bool hasBanish = !string.IsNullOrEmpty(f.banishHolderId);
                    if (hasWard && hasBanish)
                    {
                        float overlapSec = Mathf.Min(targetMs, Math.Max(0, f.dualWardBanishMs)) * 0.001f;
                        return stats + string.Format(" | WARD+BANISH {0:0.0}s/{1}s", overlapSec, totalSec);
                    }
                    if (hasWard)
                    {
                        return stats + " | WARD HELD — BANISH AT MOUTH";
                    }
                    if (hasBanish)
                    {
                        return stats + " | BANISH HELD — WARD AT SPINE";
                    }
                    return stats + " | HOLD WARD (SPINE) + BANISH (MOUTH)";
                }
            }

            return string.IsNullOrEmpty(phase) ? "" : "FAIRY QUEEN: " + phase.ToUpperInvariant();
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

        public static string GetWardNodeId(FairyVoteView view)
        {
            return (view != null && view.fairy != null && !string.IsNullOrEmpty(view.fairy.wardNodeId))
                ? view.fairy.wardNodeId
                : DefaultWardNodeId;
        }

        public static string GetBanishNodeId(FairyVoteView view)
        {
            return (view != null && view.fairy != null && !string.IsNullOrEmpty(view.fairy.banishNodeId))
                ? view.fairy.banishNodeId
                : DefaultBanishNodeId;
        }

        public static string GetDecoyNodeId(FairyVoteView view)
        {
            if (view == null || view.fairy == null || !view.fairy.soloMode) return "";
            return !string.IsNullOrEmpty(view.fairy.decoyNodeId) ? view.fairy.decoyNodeId : DefaultDecoyNodeId;
        }

        public static float ComputeDualOverlapProgress01(FairyVoteView view, float localElapsedSec)
        {
            if (view == null || view.fairy == null) return 0f;
            int targetMs = view.fairy.banishDurationMs > 0 ? view.fairy.banishDurationMs : DefaultBanishDurationMs;
            float serverProgress = Mathf.Clamp01((float)Math.Max(0, view.fairy.dualWardBanishMs) / targetMs);
            if (view.fairy.soloMode)
            {
                float soloElapsed = Mathf.Clamp01(Mathf.Max(0f, localElapsedSec) * 1000f / targetMs);
                return Mathf.Max(serverProgress, soloElapsed);
            }
            bool hasPair = !string.IsNullOrEmpty(view.fairy.wardHolderId) &&
                           !string.IsNullOrEmpty(view.fairy.banishHolderId) &&
                           !string.Equals(view.fairy.wardHolderId, view.fairy.banishHolderId, StringComparison.Ordinal);
            return hasPair ? serverProgress : 0f;
        }

        private static string SelectNearestStrikeTarget(FairyVoteView view, bool includeQueen)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeQueen && string.Equals(id, FairyQueenTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        FairyEnemyState enemy = view.enemies[e];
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
                if (!includeQueen && string.Equals(id, FairyQueenTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }

            return null;
        }

        private static bool IsItemKind(FairyItemState item, string canonicalId, string altType)
        {
            if (item == null) return false;
            return string.Equals(item.id, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altType, StringComparison.OrdinalIgnoreCase);
        }

        private static FairyItemState FindBestStagedItemAtNode(List<FairyItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            FairyItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                FairyItemState item = items[i];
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

        private static int PickupPriority(FairyItemState item)
        {
            if (IsItemKind(item, ColdIronNailId, "COLD_IRON")) return 0;
            if (IsItemKind(item, RowanCharmId, "ROWAN_CHARM")) return 1;
            if (IsItemKind(item, TrueNameScrollId, "TRUE_NAME_SCROLL")) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(FairyVoteView view, FairyItemState item)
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

        private static FairyItemState FindCarriedReadyRowanCharm(FairyVoteView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                FairyItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, RowanCharmId, "ROWAN_CHARM")) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<FairyEnemyState> enemies)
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

        private static FairyHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new FairyHoldState(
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

        private static void ParseHolds(JArray arr, List<FairyHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                FairyHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParsePlayers(JArray arr, List<FairyPlayerSummary> dest)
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

                dest.Add(new FairyPlayerSummary(id, name, nodeId, downed, connected));
            }
        }

        private static void ParseItems(JArray arr, List<FairyItemState> dest)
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

                dest.Add(new FairyItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<FairyEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "glamour-wisp";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new FairyEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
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
    /// Location-first, minimal-touch hands-free AR presenter for Sidhe Fairy Queen H9-02 (<c>H9-02.fairy-vote</c>):
    /// - Strict per-viewer changeling privacy: subtle low-profile cue <c>"GLAMOUR ACTIVE · BLEND IN"</c> only, never a large shoulder-surfable banner
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Phone slash strikes nearest target in authoritative <c>strikeTargets</c> (Wisps / Sprites / <c>"fairy-queen"</c>)
    ///   - Phone poke / Volume Up fires <c>SpeakTrueName()</c> at <c>spine</c> in R3 after exposure, else <c>UseRowanCharm</c> when eligible
    ///   - Compact fallback pill when <c>!HasNativeVolumeBridge</c>, plus explicit suspect cycle/vote pill in R3 multiplayer Circle Vote
    ///   - Proximity steady dwell (0.6 s, 1.0 s backoff) auto-picks up staged <c>cold-iron-nail</c>, <c>rowan-charm</c>, <c>true-name-scroll</c>
    ///   - R3-only proximity + gaze auto-dwell rituals:
    ///     - Solo mode at <c>corner-a</c> before exposure: steady gaze auto-calls <c>VoteChangeling("glamour-decoy")</c>
    ///     - After <c>trueNameSpoken</c>: <c>BeginFairyWard</c> at <c>spine</c> (multiplayer, sustains <c>HoldAck</c>) +
    ///       distinct <c>BeginFairyBanish</c> at <c>mouth</c> -&gt; <c>FinishFairyBanish</c> after 2 s overlap (or 2 s solo)
    /// - Minimal HUD (<c>sortingOrder = 459</c>, y: 0.33..0.42, clear of <c>GameTypeArOverlayPresenter</c> at 458 and <c>BreatherShopController</c> at 460)
    /// - World-space URP Unlit rings for <c>spine</c> (Ward) and <c>mouth</c> (Banish) + 16-slot recycled Wisp/Sprite markers; zero per-frame allocations.
    /// </summary>
    public sealed class FairyVoteArPresenter : MonoBehaviour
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
        [SerializeField] private int sortingOrder = 459;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Ritual & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = FairyVoteLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color wardLockedVioletColor = new Color(0.56f, 0.36f, 0.88f, 0.50f);
        [SerializeField] private Color wardReadyCyanColor = new Color(0.24f, 0.84f, 0.96f, 0.80f);
        [SerializeField] private Color banishLockedAmberColor = new Color(0.86f, 0.56f, 0.22f, 0.50f);
        [SerializeField] private Color banishReadyEmeraldColor = new Color(0.16f, 0.92f, 0.54f, 0.82f);
        [SerializeField] private Color decoyGlamourColor = new Color(0.86f, 0.42f, 0.92f, 0.72f);
        [SerializeField] private Color banishedGoldColor = new Color(0.96f, 0.94f, 0.68f, 0.84f);
        [SerializeField] private Color wispColor = new Color(0.68f, 0.48f, 0.96f, 0.78f);
        [SerializeField] private Color spriteColor = new Color(0.28f, 0.78f, 0.46f, 0.80f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.28f, 0.42f, 0.88f);

        private static readonly Color BannerBgColor = new Color(0.07f, 0.06f, 0.12f, 0.86f);
        private static readonly Color BannerRitualBgColor = new Color(0.08f, 0.32f, 0.26f, 0.92f);
        private static readonly Color BannerVoteBgColor = new Color(0.24f, 0.14f, 0.36f, 0.92f);
        private static readonly Color PrivateCueColor = new Color(0.76f, 0.72f, 0.88f, 0.88f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color ProgressFillColor = new Color(0.20f, 0.88f, 0.60f, 0.94f);
        private static readonly Color PickupBtnColor = new Color(0.20f, 0.48f, 0.76f, 0.94f);
        private static readonly Color BanishBtnColor = new Color(0.14f, 0.72f, 0.48f, 0.96f);
        private static readonly Color WardBtnColor = new Color(0.24f, 0.62f, 0.88f, 0.96f);
        private static readonly Color TrueNameBtnColor = new Color(0.56f, 0.32f, 0.86f, 0.96f);
        private static readonly Color RowanBtnColor = new Color(0.78f, 0.42f, 0.20f, 0.96f);
        private static readonly Color VoteBtnColor = new Color(0.50f, 0.26f, 0.74f, 0.96f);
        private static readonly Color CycleBtnColor = new Color(0.26f, 0.22f, 0.38f, 0.94f);
        private static readonly Color StrikeBtnColor = new Color(0.76f, 0.24f, 0.32f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.16f, 0.80f, 0.56f, 0.96f);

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
        private RingVisual _wardRing;
        private RingVisual _banishRing;
        private RingVisual _decoyRing;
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
        private FairyVoteView _fairyView = new FairyVoteView();
        private FairyActionRecommendation _currentRec = FairyActionRecommendation.None();
        private string _selectedVoteTargetId;
        private bool _manualVoteSelection;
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
        private bool _lastProgressBothHeld;
        private string _lastProgressHoldKind = "";
        private float _lastRitualFill = -1f;
        private string _lastBannerText = "";
        private string _lastPrivateCueText = "";

        // ---- HUD (sortingOrder = 459, y: 0.33..0.42) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private Text _privateCueText;
        private GameObject _ritualProgressRoot;
        private RectTransform _ritualProgressFill;
        private Text _ritualProgressText;
        private Button _actionButton;
        private Image _actionButtonBg;
        private Text _actionButtonLabel;
        private RectTransform _actionButtonRect;
        private Button _cycleSuspectButton;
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
        public FairyVoteView CurrentView => _fairyView;
        public FairyActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsFairyActive();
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
            if (!handsFreeMode || !IsFairyActive() || IsActionsGated()) return;

            if (TryTriggerTrueNameOrRowan())
            {
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsFairyActive() || IsActionsGated()) return;
            TryTriggerTrueNameOrRowan();
        }

        private bool TryTriggerTrueNameOrRowan()
        {
            if (FairyVoteLogic.CanSpeakTrueName(_fairyView, actionsGated: false))
            {
                if (client != null && client.SpeakTrueName())
                {
                    _uiDirty = true;
                }
                return true;
            }

            if (FairyVoteLogic.CanUseRowanCharm(_fairyView, actionsGated: false, out string charmId))
            {
                if (client != null && client.UseRowanCharm(charmId))
                {
                    _uiDirty = true;
                }
                return true;
            }

            return false;
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsFairyActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!FairyVoteLogic.ResolveHandsFreeCombatAction(_fairyView, actionsGated: false, out FairyCombatCommand cmd))
            {
                return;
            }

            if (cmd.kind == FairyCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                if (client != null && client.Strike(cmd.targetId))
                {
                    _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsFairyActive() || client == null) return;
            if (_fairyView == null || _fairyView.downed || !FairyVoteLogic.IsMovingPhase(_fairyView.phase) || IsActionsGated()) return;

            string gazeNode = (_lastRitualGaze.inRange && _lastRitualGaze.inCone && !string.IsNullOrEmpty(_lastGazeTargetNode))
                ? _lastGazeTargetNode
                : _fairyView.myNodeId;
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
                _nextBeginRetryAt = now + FairyVoteLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    FairyVoteLogic.CanAdoptServerHold(_fairyView, currentlyHolding: false, _lastCancelledChannelId, out FairyHoldState adopted))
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

            if (FairyVoteLogic.IsBeginHoldErrorCode(code))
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
                    _nextBeginRetryAt = now + FairyVoteLogic.BeginRetryBackoffSeconds;
                    _uiDirty = true;
                    return;
                }
            }

            if (!_holding) return;

            if (_finishSent &&
                (string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal) ||
                 string.Equals(code, "NEED_WARD_AND_BANISH", StringComparison.Ordinal)))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "CHANGELING_NOT_EXPOSED", StringComparison.Ordinal) ||
                 string.Equals(code, "TRUE_NAME_NOT_SPOKEN", StringComparison.Ordinal) ||
                 string.Equals(code, "VOTER_REMOVED", StringComparison.Ordinal) ||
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
            if (view == null || !view.IsFairyHaunt)
            {
                _fairyView = new FairyVoteView();
                _lastActivePlay = false;
                _selectedVoteTargetId = null;
                _manualVoteSelection = false;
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

            _fairyView = FairyVoteLogic.Parse(view.raw);
            if (!_fairyView.IsFairy)
            {
                _lastActivePlay = false;
                _selectedVoteTargetId = null;
                _manualVoteSelection = false;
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

            string phase = _fairyView.phase;
            bool isWin = FairyVoteLogic.IsCompleted(_fairyView);
            _lastActivePlay = FairyVoteLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            ReconcileSelectedVoteCandidate();
            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void ReconcileSelectedVoteCandidate()
        {
            if (!FairyVoteLogic.CanVoteChangelingMultiplayer(_fairyView, actionsGated: false))
            {
                _selectedVoteTargetId = null;
                _manualVoteSelection = false;
                return;
            }

            List<FairyPlayerSummary> candidates = FairyVoteLogic.GetVoteCandidates(_fairyView);
            if (candidates.Count == 0)
            {
                _selectedVoteTargetId = null;
                _manualVoteSelection = false;
                return;
            }

            if (!_manualVoteSelection)
            {
                FairyPlayerSummary nearbyFirst = FairyVoteLogic.FindProximityVoteCandidate(_fairyView);
                if (nearbyFirst != null)
                {
                    _selectedVoteTargetId = nearbyFirst.id;
                    return;
                }
            }

            if (!string.IsNullOrEmpty(_selectedVoteTargetId))
            {
                for (int i = 0; i < candidates.Count; i++)
                {
                    if (string.Equals(candidates[i].id, _selectedVoteTargetId, StringComparison.Ordinal))
                    {
                        return;
                    }
                }
            }

            FairyPlayerSummary nearby = FairyVoteLogic.FindProximityVoteCandidate(_fairyView);
            _selectedVoteTargetId = nearby != null ? nearby.id : candidates[0].id;
            _manualVoteSelection = false;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_fairyView.strikeTargets != null)
            {
                for (int i = 0; i < _fairyView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_fairyView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_fairyView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<FairyEnemyState> enemies = _fairyView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                FairyEnemyState e = enemies[i];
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
                FairyEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "FairyEnemy_" + e.id;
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
            if (_fairyView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_fairyView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_fairyView.activeHold != null &&
                        FairyVoteLogic.IsFairyHoldKind(_fairyView.activeHold.kind) &&
                        !string.IsNullOrEmpty(_fairyView.activeHold.id))
                    {
                        string cancelledId = _fairyView.activeHold.id;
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
                    FairyVoteLogic.CanAdoptServerHold(_fairyView, currentlyHolding: false, _lastCancelledChannelId, out FairyHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_fairyView.downed || _fairyView.removedFromCircle)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_fairyView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_fairyView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_fairyView.activeHold.id))
                {
                    _holdChannelId = _fairyView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_fairyView.activeHold.kind))
                {
                    _holdKind = _fairyView.activeHold.kind;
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
            if (!IsFairyActive())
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

            FairyItemState item = FairyVoteLogic.FindAutoPickupItem(_fairyView, actionsGated: false);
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
                bool isWard = string.Equals(_holdKind, FairyVoteLogic.HoldKindWard, StringComparison.OrdinalIgnoreCase);
                targetNode = isWard ? FairyVoteLogic.GetWardNodeId(_fairyView) : FairyVoteLogic.GetBanishNodeId(_fairyView);
                ritualEligible = !gated && !_fairyView.downed && !_fairyView.removedFromCircle &&
                                 string.Equals(_fairyView.phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                                 string.Equals(_fairyView.myNodeId, targetNode, StringComparison.Ordinal);
            }
            else
            {
                FairyRitualTargetKind eligible = FairyVoteLogic.ResolveEligibleRitualTarget(_fairyView, gated, out string eligibleNode);
                if (eligible != FairyRitualTargetKind.None)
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
            FairyAutoRitualDecision step = FairyVoteLogic.EvaluateAutoRitualStep(
                _fairyView,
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
                case FairyAutoRitualAction.VoteDecoy:
                    if (client != null && client.VoteChangeling(step.targetId))
                    {
                        _nextBeginRetryAt = now + FairyVoteLogic.BeginRetryBackoffSeconds;
                        _ritualGazeTracker.Reset();
                        _uiDirty = true;
                    }
                    break;

                case FairyAutoRitualAction.BeginWard:
                    if (client != null && client.BeginFairyWard())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, FairyVoteLogic.HoldKindWard);
                        _uiDirty = true;
                    }
                    break;

                case FairyAutoRitualAction.BeginBanish:
                    if (client != null && client.BeginFairyBanish())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, FairyVoteLogic.HoldKindBanish);
                        _uiDirty = true;
                    }
                    break;

                case FairyAutoRitualAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case FairyAutoRitualAction.FinishBanish:
                    _finishSent = true;
                    if (client != null)
                    {
                        client.FinishFairyBanish(step.channelId);
                    }
                    break;

                case FairyAutoRitualAction.CancelHold:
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
            if (gated || _fairyView.downed || _fairyView.removedFromCircle)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_fairyView.downed;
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

            bool isBanish = string.Equals(_holdKind, FairyVoteLogic.HoldKindBanish, StringComparison.OrdinalIgnoreCase);
            if (isBanish && !_finishSent && now >= _finishRetryAfter && FairyVoteLogic.IsBanishReadyToFinish(_fairyView, elapsed))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishFairyBanish(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = FairyVoteLogic.ComputeDualOverlapProgress01(_fairyView, elapsed);
            SetHoldBar(progress);

            int targetMs = (_fairyView.fairy != null && _fairyView.fairy.banishDurationMs > 0)
                ? _fairyView.fairy.banishDurationMs
                : FairyVoteLogic.DefaultBanishDurationMs;
            bool solo = _fairyView.fairy != null && _fairyView.fairy.soloMode;
            bool bothHeld = solo ||
                            (_fairyView.fairy != null &&
                             !string.IsNullOrEmpty(_fairyView.fairy.wardHolderId) &&
                             !string.IsNullOrEmpty(_fairyView.fairy.banishHolderId) &&
                             !string.Equals(_fairyView.fairy.wardHolderId, _fairyView.fairy.banishHolderId, StringComparison.Ordinal));
            int tenths = bothHeld ? Mathf.RoundToInt(Mathf.Clamp01(progress) * (targetMs * 0.01f)) : -1;
            string kindKey = _holdKind ?? "";

            if (_actionButtonLabel != null &&
                (tenths != _lastProgressTenths || bothHeld != _lastProgressBothHeld || _finishSent != _lastProgressFinishSent ||
                 !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = tenths;
                _lastProgressBothHeld = bothHeld;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                if (_finishSent)
                {
                    _actionButtonLabel.text = "BANISHING QUEEN...";
                }
                else if (bothHeld)
                {
                    int totalSec = Mathf.Max(1, Mathf.RoundToInt(targetMs * 0.001f));
                    _actionButtonLabel.text = string.Format("{0} {1:0.0}s/{2}s", isBanish ? "BANISHING" : "WARDING", tenths * 0.1f, totalSec);
                }
                else
                {
                    _actionButtonLabel.text = isBanish ? "WAITING FOR WARD AT SPINE" : "WAITING FOR BANISH AT MOUTH";
                }
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsFairyActive())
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

            UpdateRitualRings(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsFairyActive()
        {
            return client != null && client.View != null && client.View.IsFairyHaunt &&
                   _fairyView != null && _fairyView.IsFairy;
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

        private void OnCycleSuspectClicked()
        {
            if (!IsFairyActive() || IsActionsGated()) return;
            List<FairyPlayerSummary> candidates = FairyVoteLogic.GetVoteCandidates(_fairyView);
            if (candidates.Count <= 1) return;

            int curIdx = -1;
            for (int i = 0; i < candidates.Count; i++)
            {
                if (string.Equals(candidates[i].id, _selectedVoteTargetId, StringComparison.Ordinal))
                {
                    curIdx = i;
                    break;
                }
            }
            int nextIdx = (curIdx + 1) % candidates.Count;
            _selectedVoteTargetId = candidates[nextIdx].id;
            _manualVoteSelection = true;
            _uiDirty = true;
        }

        private void OnActionPointerDown()
        {
            _touchPointerDown = true;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            if (handsFreeMode || !IsFairyActive() || IsActionsGated() || _holding) return;

            FairyActionRecommendation rec = FairyVoteLogic.ResolvePrimaryAction(_fairyView, actionsGated: false, _selectedVoteTargetId);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == FairyActionKind.BeginWard)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginFairyWard()) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, FairyVoteLogic.HoldKindWard);
            }
            else if (rec.kind == FairyActionKind.BeginBanish)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginFairyBanish()) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, FairyVoteLogic.HoldKindBanish);
            }
            else if (rec.kind == FairyActionKind.ContinueHold)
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
            if (!IsFairyActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                FairyFallbackPillKind pill = FairyVoteLogic.ResolveHandsFreeFallbackPill(
                    _fairyView, actionsGated: false, hasNativeVolumeBridge, out string charmId);
                switch (pill)
                {
                    case FairyFallbackPillKind.SpeakTrueName:
                        if (client.SpeakTrueName()) _uiDirty = true;
                        break;
                    case FairyFallbackPillKind.UseRowanCharm:
                        if (client.UseRowanCharm(charmId)) _uiDirty = true;
                        break;
                    case FairyFallbackPillKind.VoteSuspect:
                        // Use the target currently displayed on the pill without re-reconciling at tap time,
                        // so proximity changes cannot swap the suspect under the player's finger.
                        if (!string.IsNullOrEmpty(_selectedVoteTargetId) && client.VoteChangeling(_selectedVoteTargetId))
                        {
                            _uiDirty = true;
                        }
                        break;
                }
                return;
            }

            FairyActionRecommendation rec = FairyVoteLogic.ResolvePrimaryAction(_fairyView, actionsGated: false, _selectedVoteTargetId);
            if (rec.requiresHold || rec.kind == FairyActionKind.None) return;

            switch (rec.kind)
            {
                case FairyActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case FairyActionKind.SpeakTrueName:
                    if (client.SpeakTrueName()) _uiDirty = true;
                    break;
                case FairyActionKind.UseRowanCharm:
                    if (client.UseRowanCharm(rec.itemId)) _uiDirty = true;
                    break;
                case FairyActionKind.VoteChangeling:
                    if (!string.IsNullOrEmpty(rec.targetId) && client.VoteChangeling(rec.targetId)) _uiDirty = true;
                    break;
                case FairyActionKind.StrikeEnemy:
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
            _lastProgressBothHeld = false;
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(FairyHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _fairyView != null && _fairyView.activeHold != null)
            {
                channel = _fairyView.activeHold.id;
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
            _lastProgressBothHeld = false;
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("FairyVoteHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at sortingOrder 460 y 0.44..0.86, GameTypeArOverlay at sortingOrder 458 y 0.87..0.93).
            var rootGo = new GameObject("FairyHudRoot", typeof(RectTransform));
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
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0.18f, 0.98f, 1f);

            // Low-profile private cue (small, muted, never shoulder-surfable "CHANGELING" text)
            _privateCueText = B4Ui.MakeText(bannerBgGo.transform, "PrivateGlamourCue", "", 13, _font, TextAnchor.LowerCenter, PrivateCueColor);
            _privateCueText.resizeTextForBestFit = true;
            _privateCueText.resizeTextMinSize = 10;
            _privateCueText.resizeTextMaxSize = 14;
            B4Ui.Anchor(_privateCueText.rectTransform, 0.02f, 0f, 0.98f, 0.34f);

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

            _ritualProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 23, _font, TextAnchor.MiddleCenter, Color.white);
            _ritualProgressText.resizeTextForBestFit = true;
            _ritualProgressText.resizeTextMinSize = 14;
            _ritualProgressText.resizeTextMaxSize = 23;
            B4Ui.Anchor(_ritualProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            _actionButton = B4Ui.MakeButton(rootGo.transform, "FairyFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
            _actionButtonRect = _actionButton.GetComponent<RectTransform>();
            _actionButtonBg = _actionButton.GetComponent<Image>();
            _actionButtonLabel = _actionButton.GetComponentInChildren<Text>(true);
            if (_actionButtonLabel != null)
            {
                _actionButtonLabel.fontSize = 27;
                _actionButtonLabel.resizeTextForBestFit = true;
                _actionButtonLabel.resizeTextMinSize = 15;
                _actionButtonLabel.resizeTextMaxSize = 27;
            }

            _holdBar = B4Ui.AddHoldBar(_actionButton);
            var holdDetector = _actionButton.gameObject.AddComponent<B4HoldButton>();
            holdDetector.Pressed += OnActionPointerDown;
            holdDetector.Released += OnActionPointerUp;
            _actionButton.onClick.AddListener(OnActionClicked);
            _actionButton.gameObject.SetActive(false);

            // Compact suspect-cycle button shown beside the Vote pill only during multiplayer R3 Circle Vote
            _cycleSuspectButton = B4Ui.MakeButton(rootGo.transform, "FairyCycleSuspectButton", "NEXT", _font, CycleBtnColor, 0.78f, 0f, 1f, 0.50f);
            Text cycleLbl = _cycleSuspectButton.GetComponentInChildren<Text>(true);
            if (cycleLbl != null)
            {
                cycleLbl.fontSize = 22;
                cycleLbl.resizeTextForBestFit = true;
                cycleLbl.resizeTextMinSize = 14;
                cycleLbl.resizeTextMaxSize = 22;
            }
            _cycleSuspectButton.onClick.AddListener(OnCycleSuspectClicked);
            _cycleSuspectButton.gameObject.SetActive(false);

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
                _lastProgressBothHeld = false;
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

            int targetMs = (_fairyView.fairy != null && _fairyView.fairy.banishDurationMs > 0)
                ? _fairyView.fairy.banishDurationMs
                : FairyVoteLogic.DefaultBanishDurationMs;
            bool solo = _fairyView.fairy != null && _fairyView.fairy.soloMode;
            bool bothHeld = solo ||
                            (_fairyView.fairy != null &&
                             !string.IsNullOrEmpty(_fairyView.fairy.wardHolderId) &&
                             !string.IsNullOrEmpty(_fairyView.fairy.banishHolderId) &&
                             !string.Equals(_fairyView.fairy.wardHolderId, _fairyView.fairy.banishHolderId, StringComparison.Ordinal));
            int tenths = _holding
                ? (_finishSent ? -1 : (bothHeld ? Mathf.RoundToInt(Mathf.Clamp01(ritualProgress01) * (targetMs * 0.01f)) : -3))
                : -2;
            string kindKey = _holdKind ?? "";

            if (_ritualProgressText != null &&
                (tenths != _lastProgressTenths || bothHeld != _lastProgressBothHeld || _holding != _lastProgressHolding ||
                 _finishSent != _lastProgressFinishSent || !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = tenths;
                _lastProgressBothHeld = bothHeld;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;

                if (_holding)
                {
                    bool isWard = string.Equals(kindKey, FairyVoteLogic.HoldKindWard, StringComparison.OrdinalIgnoreCase);
                    if (_finishSent)
                    {
                        _ritualProgressText.text = "BANISHING FAIRY QUEEN...";
                    }
                    else if (bothHeld)
                    {
                        int totalSec = Mathf.Max(1, Mathf.RoundToInt(targetMs * 0.001f));
                        _ritualProgressText.text = string.Format(
                            "{0} {1:0.0}s/{2}s — KEEP STEADY GAZE",
                            isWard ? "WARD+BANISH" : "BANISH",
                            tenths * 0.1f,
                            totalSec);
                    }
                    else
                    {
                        _ritualProgressText.text = isWard
                            ? "WARD HELD AT SPINE — WAIT FOR BANISH AT MOUTH"
                            : "BANISH HELD AT MOUTH — WAIT FOR WARD AT SPINE";
                    }
                }
                else
                {
                    _ritualProgressText.text = (_fairyView.fairy != null && _fairyView.fairy.soloMode && !_fairyView.fairy.changelingExposed)
                        ? "UNMASKING DECOY — HOLD STILL"
                        : "LOCKING GAZE — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsFairyActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                bool ritualReady = _fairyView.fairy != null && _fairyView.fairy.trueNameSpoken;
                bool votePhase = string.Equals(_fairyView.phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                                 _fairyView.fairy != null && !_fairyView.fairy.changelingExposed;
                if (ritualReady) _bannerBg.color = BannerRitualBgColor;
                else if (votePhase) _bannerBg.color = BannerVoteBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = FairyVoteLogic.FormatStatusBanner(_fairyView);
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

            if (_privateCueText != null)
            {
                string privateCue = FairyVoteLogic.FormatPrivateRoleCue(_fairyView);
                if (!string.Equals(_lastPrivateCueText, privateCue, StringComparison.Ordinal))
                {
                    _lastPrivateCueText = privateCue;
                    _privateCueText.text = privateCue;
                }
            }

            ReconcileSelectedVoteCandidate();
            _currentRec = FairyVoteLogic.ResolvePrimaryAction(_fairyView, gated, _selectedVoteTargetId);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            FairyFallbackPillKind fallbackPill = (handsFreeMode && !_holding)
                ? FairyVoteLogic.ResolveHandsFreeFallbackPill(_fairyView, gated, hasNativeVolumeBridge, out _)
                : FairyFallbackPillKind.None;

            bool showCycleButton = false;

            if (_actionButton != null)
            {
                bool showFallback = fallbackPill != FairyFallbackPillKind.None;
                bool showTouch = !handsFreeMode && (_holding || _currentRec.kind != FairyActionKind.None);
                bool showButton = showFallback || showTouch;

                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    if (showFallback)
                    {
                        _actionButton.interactable = !gated;
                        SetHoldBar(0f);
                        if (fallbackPill == FairyFallbackPillKind.SpeakTrueName)
                        {
                            if (_actionButtonBg != null) _actionButtonBg.color = TrueNameBtnColor;
                            if (_actionButtonLabel != null) _actionButtonLabel.text = FairyVoteLogic.SpeakTrueNameFallbackLabel;
                        }
                        else if (fallbackPill == FairyFallbackPillKind.UseRowanCharm)
                        {
                            if (_actionButtonBg != null) _actionButtonBg.color = RowanBtnColor;
                            if (_actionButtonLabel != null) _actionButtonLabel.text = FairyVoteLogic.RowanCharmFallbackLabel;
                        }
                        else if (fallbackPill == FairyFallbackPillKind.VoteSuspect)
                        {
                            showCycleButton = FairyVoteLogic.GetVoteCandidates(_fairyView).Count > 1;
                            if (_actionButtonBg != null) _actionButtonBg.color = VoteBtnColor;
                            if (_actionButtonLabel != null) _actionButtonLabel.text = FormatSelectedVoteLabel();
                        }
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding &&
                                                 _currentRec.kind == FairyActionKind.StrikeEnemy &&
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

                        showCycleButton = !_holding &&
                                          _currentRec.kind == FairyActionKind.VoteChangeling &&
                                          FairyVoteLogic.CanVoteChangelingMultiplayer(_fairyView, gated) &&
                                          FairyVoteLogic.GetVoteCandidates(_fairyView).Count > 1;
                    }
                }
            }

            if (_actionButtonRect != null)
            {
                B4Ui.Anchor(_actionButtonRect, 0f, 0f, showCycleButton ? 0.76f : 1f, 0.50f);
            }
            if (_cycleSuspectButton != null)
            {
                if (_cycleSuspectButton.gameObject.activeSelf != showCycleButton)
                {
                    _cycleSuspectButton.gameObject.SetActive(showCycleButton);
                }
                _cycleSuspectButton.interactable = !gated;
            }

            if ((!handsFreeMode || fallbackPill != FairyFallbackPillKind.None) &&
                _ritualProgressRoot != null && _ritualProgressRoot.activeSelf)
            {
                _ritualProgressRoot.SetActive(false);
            }
        }

        private string FormatSelectedVoteLabel()
        {
            List<FairyPlayerSummary> candidates = FairyVoteLogic.GetVoteCandidates(_fairyView);
            for (int i = 0; i < candidates.Count; i++)
            {
                if (string.Equals(candidates[i].id, _selectedVoteTargetId, StringComparison.Ordinal))
                {
                    string display = !string.IsNullOrEmpty(candidates[i].name)
                        ? candidates[i].name.ToUpperInvariant()
                        : candidates[i].id.ToUpperInvariant();
                    return "VOTE: " + display;
                }
            }
            return "VOTE SUSPECT";
        }

        private static Color ResolveActionColor(FairyActionKind kind)
        {
            switch (kind)
            {
                case FairyActionKind.ContinueHold: return HoldActiveBtnColor;
                case FairyActionKind.PickupItem: return PickupBtnColor;
                case FairyActionKind.BeginBanish: return BanishBtnColor;
                case FairyActionKind.BeginWard: return WardBtnColor;
                case FairyActionKind.SpeakTrueName: return TrueNameBtnColor;
                case FairyActionKind.UseRowanCharm: return RowanBtnColor;
                case FairyActionKind.VoteChangeling: return VoteBtnColor;
                case FairyActionKind.StrikeEnemy: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsFairyActive()) return false;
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

        private void UpdateRitualRings(bool frozen, float pulse)
        {
            FairyBossState fairy = _fairyView.fairy;
            bool isWin = FairyVoteLogic.IsCompleted(_fairyView);

            // 1. Ward / True Name ring at spine
            string wardNode = FairyVoteLogic.GetWardNodeId(_fairyView);
            if (!_lastActivePlay || string.IsNullOrEmpty(wardNode) ||
                !_nodeRoom.TryGetValue(wardNode, out Vector3 wardRoomPos) ||
                !_location.TryRoomToWorldPosition(wardRoomPos, out Vector3 wardWorldPos))
            {
                SetRingShown(_wardRing, false);
            }
            else
            {
                if (_wardRing == null)
                {
                    _wardRing = CreateOctagonalRing("spine_ward", 0.48f, wardLockedVioletColor);
                }

                wardWorldPos.y += groundYOffset;
                _wardRing.root.position = wardWorldPos;

                Color col;
                float alpha;
                if (isWin)
                {
                    col = banishedGoldColor;
                    alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
                }
                else if (fairy != null && (fairy.wardAvailable || (fairy.changelingExposed && !fairy.trueNameSpoken)))
                {
                    col = wardReadyCyanColor;
                    alpha = Mathf.Clamp(0.46f + 0.36f * (frozen ? 0.5f : pulse), 0.32f, 0.88f);
                }
                else
                {
                    col = wardLockedVioletColor;
                    alpha = Mathf.Clamp(0.32f + 0.20f * (frozen ? 0.5f : pulse), 0.25f, 0.68f);
                }

                ApplyColor(_wardRing.mat, col, alpha);
                SetRingShown(_wardRing, true);
            }

            // 2. Banish ring at mouth
            string banishNode = FairyVoteLogic.GetBanishNodeId(_fairyView);
            if (!_lastActivePlay || string.IsNullOrEmpty(banishNode) ||
                !_nodeRoom.TryGetValue(banishNode, out Vector3 banishRoomPos) ||
                !_location.TryRoomToWorldPosition(banishRoomPos, out Vector3 banishWorldPos))
            {
                SetRingShown(_banishRing, false);
            }
            else
            {
                if (_banishRing == null)
                {
                    _banishRing = CreateOctagonalRing("mouth_banish", 0.52f, banishLockedAmberColor);
                }

                banishWorldPos.y += groundYOffset;
                _banishRing.root.position = banishWorldPos;

                Color col;
                float alpha;
                if (isWin)
                {
                    col = banishedGoldColor;
                    alpha = Mathf.Clamp(col.a, 0.55f, 0.88f);
                }
                else if (fairy != null && fairy.banishAvailable)
                {
                    col = banishReadyEmeraldColor;
                    alpha = Mathf.Clamp(0.48f + 0.36f * (frozen ? 0.5f : pulse), 0.32f, 0.88f);
                }
                else
                {
                    col = banishLockedAmberColor;
                    alpha = Mathf.Clamp(0.30f + 0.20f * (frozen ? 0.5f : pulse), 0.24f, 0.66f);
                }

                ApplyColor(_banishRing.mat, col, alpha);
                SetRingShown(_banishRing, true);
            }

            // 3. Optional solo decoy ring at corner-a only during solo R3 before unmasking
            string decoyNode = FairyVoteLogic.GetDecoyNodeId(_fairyView);
            if (!_lastActivePlay || isWin ||
                !string.Equals(_fairyView.phase, "R3", StringComparison.OrdinalIgnoreCase) ||
                fairy == null || !fairy.soloMode || fairy.changelingExposed ||
                string.IsNullOrEmpty(decoyNode) ||
                !_nodeRoom.TryGetValue(decoyNode, out Vector3 decoyRoomPos) ||
                !_location.TryRoomToWorldPosition(decoyRoomPos, out Vector3 decoyWorldPos))
            {
                SetRingShown(_decoyRing, false);
            }
            else
            {
                if (_decoyRing == null)
                {
                    _decoyRing = CreateOctagonalRing("decoy_corner_a", 0.44f, decoyGlamourColor);
                }

                decoyWorldPos.y += groundYOffset;
                _decoyRing.root.position = decoyWorldPos;
                float alpha = Mathf.Clamp(0.42f + 0.34f * (frozen ? 0.5f : pulse), 0.30f, 0.84f);
                ApplyColor(_decoyRing.mat, decoyGlamourColor, alpha);
                SetRingShown(_decoyRing, true);
            }
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = FairyVoteLogic.IsCompleted(_fairyView);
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
                bool isSprite = string.Equals(slot.kind, "bramble-sprite", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isSprite ? 0.48f : 0.62f;
                float hover = (isSprite ? 0.04f : 0.07f) * Mathf.Sin(_animT * (isSprite ? 2.1f : 2.6f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isSprite ? spriteColor : wispColor);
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
                _arRoot = new GameObject("HauntFairyArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("FairyRing_" + tag);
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
            var rootGo = new GameObject("FairyEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Sphere, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.28f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = wispColor;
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
            SetRingShown(_wardRing, false);
            SetRingShown(_banishRing, false);
            SetRingShown(_decoyRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
