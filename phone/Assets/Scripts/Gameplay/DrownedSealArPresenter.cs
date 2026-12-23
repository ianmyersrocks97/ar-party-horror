using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Drowned H4-03 <c>items</c> (<c>sea-salt</c>, <c>blessing-flask</c>, <c>silver-bell</c>, <c>drowned-relic</c>).</summary>
    [Serializable]
    public sealed class DrownedItemState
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

        public DrownedItemState() { }

        public DrownedItemState(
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

    /// <summary>Parsed snapshot enemy entry (Tide Wraith or Undertow Shade) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class DrownedEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public DrownedEnemyState() { }

        public DrownedEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed player summary from <c>players</c> used for solo vs multiplayer distinct-role checks.</summary>
    [Serializable]
    public sealed class DrownedPlayerSummary
    {
        public string id;
        public string name;
        public string nodeId;
        public bool downed;
        public bool connected = true;

        public DrownedPlayerSummary() { }

        public DrownedPlayerSummary(string id, string name = "", string nodeId = "", bool downed = false, bool connected = true)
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
    public sealed class DrownedHoldState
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

        public DrownedHoldState() { }

        public DrownedHoldState(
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

    /// <summary>Parsed flood and sequential ritual state from <c>haunt.flood</c>.</summary>
    [Serializable]
    public sealed class DrownedFloodState
    {
        public int waterLevel;
        public int maxWaterLevel = DrownedSealLogic.DefaultMaxWaterLevel;
        public List<string> floodedNodes = new List<string>();
        public int timerRemainingMs;
        public bool salted;
        public string saltedBy = "";
        public bool poured;
        public string pouredBy = "";
        public string relicCarriedBy = "";
        public string relicNodeId = "";
        public bool placed;
        public string saltNodeId = DrownedSealLogic.DefaultSaltNodeId;
        public string pourNodeId = DrownedSealLogic.DefaultPourNodeId;
        public string placeNodeId = DrownedSealLogic.DefaultPlaceNodeId;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Drowned H4-03 Seal state.</summary>
    [Serializable]
    public sealed class DrownedSealView
    {
        public string scenarioId = "minotaur";
        public bool IsDrowned => string.Equals(scenarioId, DrownedSealLogic.DrownedScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public DrownedFloodState flood = new DrownedFloodState();
        public DrownedHoldState activeHold;
        public List<DrownedHoldState> holds = new List<DrownedHoldState>();
        public List<DrownedItemState> items = new List<DrownedItemState>();
        public List<string> inventory = new List<string>();
        public List<DrownedEnemyState> enemies = new List<DrownedEnemyState>();
        public List<string> strikeTargets = new List<string>();
        public List<DrownedPlayerSummary> players = new List<DrownedPlayerSummary>();

        public int ActivePlayerCount
        {
            get
            {
                if (players == null || players.Count == 0) return 1;
                int count = 0;
                for (int i = 0; i < players.Count; i++)
                {
                    if (players[i] != null && !string.IsNullOrEmpty(players[i].id) && players[i].connected && !players[i].downed)
                    {
                        count++;
                    }
                }
                return count > 0 ? count : 1;
            }
        }

        public bool IsMultiplayer => ActivePlayerCount >= 2;
        public bool IsStandingOnFloodedNode => DrownedSealLogic.IsNodeFlooded(flood, myNodeId);
        public bool IsCarryingRelic => DrownedSealLogic.IsPlayerCarryingRelic(this);
    }

    /// <summary>Ritual hold category for Drowned H4-03 sequential steps.</summary>
    public enum DrownedRitualKind
    {
        None,
        Salt,
        Pour,
        Place
    }

    /// <summary>Context-driven primary action for fallback touch mode.</summary>
    public enum DrownedActionKind
    {
        None,
        ContinueRitualHold,
        PickupItem,
        BeginSalt,
        BeginPour,
        BeginPlace,
        StrikeEnemy,
        HitDrowned
    }

    /// <summary>Resolved context action recommendation for Drowned H4-03.</summary>
    [Serializable]
    public sealed class DrownedActionRecommendation
    {
        public DrownedActionKind kind;
        public DrownedRitualKind ritualKind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public int damage;
        public int remainingMs;
        public bool requiresHold;

        public static DrownedActionRecommendation None()
        {
            return new DrownedActionRecommendation { kind = DrownedActionKind.None, ritualKind = DrownedRitualKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free slash/poke combat command for Drowned H4-03.</summary>
    public enum DrownedCombatKind
    {
        None,
        StrikeEnemy,
        HitDrowned
    }

    [Serializable]
    public struct DrownedCombatCommand
    {
        public DrownedCombatKind kind;
        public string targetId;
        public int damage;
    }

    /// <summary>Deterministic step action for proximity + gaze auto-dwell ritual state machine.</summary>
    public enum DrownedAutoRitualAction
    {
        None,
        BeginSalt,
        BeginPour,
        BeginPlace,
        SendHoldAck,
        FinishSalt,
        FinishPour,
        FinishPlace,
        CancelRitual
    }

    [Serializable]
    public struct DrownedAutoRitualDecision
    {
        public DrownedAutoRitualAction action;
        public DrownedRitualKind ritualKind;
        public string itemId;
        public string nodeId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
        public float durationSeconds;
    }

    /// <summary>
    /// Pure-C# parsing, sequential Salt -&gt; Pour -&gt; Carry -&gt; Place progression, solo vs multiplayer
    /// distinct-role enforcement, flooded-node warning detection, hands-free targeting, and gaze auto-dwell
    /// evaluation for Drowned H4-03 Seal (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class DrownedSealLogic
    {
        public const string DrownedScenarioId = "H4-03.drowned-seal";
        public const string SealOutcomeWon = "DROWNED_SEALED";
        public const string DefaultSaltNodeId = "tribute-door";
        public const string DefaultPourNodeId = "mouth";
        public const string DefaultPlaceNodeId = "corner-b";
        public const int DefaultMaxWaterLevel = 4;
        public const int SaltDurationMs = 5000;
        public const int PourDurationMs = 3000;
        public const int PlaceDurationMs = 3000;
        public const float SaltDurationSeconds = 5.0f;
        public const float PourDurationSeconds = 3.0f;
        public const float PlaceDurationSeconds = 3.0f;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const int DefaultHitDrownedDamage = 20;

        public const string SeaSaltId = "sea-salt";
        public const string BlessingFlaskId = "blessing-flask";
        public const string SilverBellId = "silver-bell";
        public const string DrownedRelicId = "drowned-relic";

        public const string TeammateMustPourHint = "TEAMMATE MUST POUR";
        public const string TeammateMustCarryHint = "TEAMMATE MUST CARRY RELIC";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="DrownedSealView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static DrownedSealView Parse(JObject snap)
        {
            var view = new DrownedSealView();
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
                    DrownedHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null)
                    {
                        view.activeHold = parsedHold;
                    }
                }
            }

            if (hauntObj != null)
            {
                var floodObj = hauntObj["flood"] as JObject;
                if (floodObj != null)
                {
                    view.flood.waterLevel = Math.Max(0, SafeInt(floodObj["waterLevel"], 0));
                    int maxWater = SafeInt(floodObj["maxWaterLevel"], DefaultMaxWaterLevel);
                    view.flood.maxWaterLevel = maxWater > 0 ? maxWater : DefaultMaxWaterLevel;
                    ParseStringList(floodObj["floodedNodes"] as JArray, view.flood.floodedNodes);
                    view.flood.timerRemainingMs = Math.Max(0, SafeInt(floodObj["timerRemainingMs"], 0));
                    view.flood.salted = SafeBool(floodObj["salted"], false);
                    view.flood.saltedBy = SafeString(floodObj["saltedBy"]) ?? "";
                    view.flood.poured = SafeBool(floodObj["poured"], false);
                    view.flood.pouredBy = SafeString(floodObj["pouredBy"]) ?? "";
                    view.flood.relicCarriedBy = SafeString(floodObj["relicCarriedBy"]) ?? "";
                    view.flood.relicNodeId = SafeString(floodObj["relicNodeId"]) ?? "";
                    view.flood.placed = SafeBool(floodObj["placed"], false);

                    string sNode = SafeString(floodObj["saltNodeId"]);
                    view.flood.saltNodeId = string.IsNullOrEmpty(sNode) ? DefaultSaltNodeId : sNode;
                    string pNode = SafeString(floodObj["pourNodeId"]);
                    view.flood.pourNodeId = string.IsNullOrEmpty(pNode) ? DefaultPourNodeId : pNode;
                    string plNode = SafeString(floodObj["placeNodeId"]);
                    view.flood.placeNodeId = string.IsNullOrEmpty(plNode) ? DefaultPlaceNodeId : plNode;

                    view.flood.outcome = SafeString(floodObj["outcome"]) ?? "";
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParseItems(snap["items"] as JArray, view.items);
            ParsePlayers(snap["players"] as JArray, view.players);

            return view;
        }

        public static bool IsSealed(DrownedSealView view)
        {
            if (view == null) return false;
            if (view.flood != null && view.flood.placed) return true;
            string outcome = view.flood != null ? (view.flood.outcome ?? "") : "";
            return string.Equals(outcome, SealOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsNodeFlooded(DrownedFloodState flood, string nodeId)
        {
            if (flood == null || flood.floodedNodes == null || string.IsNullOrEmpty(nodeId)) return false;
            return ContainsOrdinal(flood.floodedNodes, nodeId);
        }

        /// <summary>Returns true when the local player is currently carrying the <c>drowned-relic</c>.</summary>
        public static bool IsPlayerCarryingRelic(DrownedSealView view)
        {
            if (view == null || string.IsNullOrEmpty(view.myId)) return false;
            if (view.flood != null && !string.IsNullOrEmpty(view.flood.relicCarriedBy))
            {
                return string.Equals(view.flood.relicCarriedBy, view.myId, StringComparison.Ordinal);
            }

            if (view.items != null)
            {
                for (int i = 0; i < view.items.Count; i++)
                {
                    DrownedItemState item = view.items[i];
                    if (item != null && IsItemKind(item, DrownedRelicId, "DROWNED_RELIC", "RELIC"))
                    {
                        if (string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                            string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal))
                        {
                            return true;
                        }
                        // If relic item explicitly exists and is STAGED (dropped), player is NOT carrying it.
                        if (string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase))
                        {
                            return false;
                        }
                    }
                }
            }

            return false;
        }

        /// <summary>
        /// Checks whether the local player is eligible to perform Pour (step 2):
        /// requires <c>salted == true &amp;&amp; !poured</c>; in multiplayer, a player who already salted
        /// cannot pour and receives <c>"TEAMMATE MUST POUR"</c>.
        /// </summary>
        public static bool CanPourRole(DrownedSealView view, out string roleHint)
        {
            roleHint = "";
            if (view == null || !view.IsDrowned || view.flood == null) return false;
            if (!view.flood.salted || view.flood.poured) return false;

            if (view.IsMultiplayer &&
                !string.IsNullOrEmpty(view.myId) &&
                !string.IsNullOrEmpty(view.flood.saltedBy) &&
                string.Equals(view.flood.saltedBy, view.myId, StringComparison.Ordinal))
            {
                roleHint = TeammateMustPourHint;
                return false;
            }

            return true;
        }

        /// <summary>
        /// Checks whether the local player is eligible to pick up / carry the <c>drowned-relic</c> (step 3):
        /// requires <c>poured == true &amp;&amp; !placed</c> and relic currently uncarried.
        /// In 2-player multiplayer, the pourer must yield to teammate; in 3+ players, neither salter nor pourer carries.
        /// Solo players can complete every step themselves.
        /// </summary>
        public static bool CanCarryRelicRole(DrownedSealView view, out string roleHint)
        {
            roleHint = "";
            if (view == null || !view.IsDrowned || view.flood == null) return false;
            if (!view.flood.poured || view.flood.placed) return false;
            if (!string.IsNullOrEmpty(view.flood.relicCarriedBy)) return false;

            int playerCount = view.ActivePlayerCount;
            if (playerCount >= 3 && !string.IsNullOrEmpty(view.myId))
            {
                bool wasSalter = string.Equals(view.flood.saltedBy, view.myId, StringComparison.Ordinal);
                bool wasPourer = string.Equals(view.flood.pouredBy, view.myId, StringComparison.Ordinal);
                if (wasSalter || wasPourer)
                {
                    roleHint = TeammateMustCarryHint;
                    return false;
                }
            }
            else if (playerCount == 2 && !string.IsNullOrEmpty(view.myId))
            {
                bool wasPourer = string.Equals(view.flood.pouredBy, view.myId, StringComparison.Ordinal);
                if (wasPourer)
                {
                    roleHint = TeammateMustCarryHint;
                    return false;
                }
            }

            return true;
        }

        /// <summary>
        /// Resolves which sequential ritual hold (Salt 5s at <c>tribute-door</c>, Pour 3s at <c>mouth</c>,
        /// or Place 3s at <c>corner-b</c>) the local player is currently standing on and eligible to execute.
        /// </summary>
        public static bool ResolveActiveRitualStep(
            DrownedSealView view,
            bool actionsGated,
            out DrownedRitualKind ritualKind,
            out string targetNodeId,
            out string itemId,
            out float durationSec,
            out string roleHint)
        {
            ritualKind = DrownedRitualKind.None;
            targetNodeId = null;
            itemId = null;
            durationSec = 0f;
            roleHint = "";

            if (view == null || !view.IsDrowned || view.downed || actionsGated || view.flood == null) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) || IsSealed(view)) return false;
            if (string.IsNullOrEmpty(view.myNodeId)) return false;

            DrownedFloodState flood = view.flood;
            string saltNode = string.IsNullOrEmpty(flood.saltNodeId) ? DefaultSaltNodeId : flood.saltNodeId;
            string pourNode = string.IsNullOrEmpty(flood.pourNodeId) ? DefaultPourNodeId : flood.pourNodeId;
            string placeNode = string.IsNullOrEmpty(flood.placeNodeId) ? DefaultPlaceNodeId : flood.placeNodeId;

            // Step 1: Salt at tribute-door (5.0s)
            if (!flood.salted)
            {
                if (!string.Equals(view.myNodeId, saltNode, StringComparison.Ordinal)) return false;
                if (HasOtherHoldOfKind(view, "salt")) return false;

                DrownedItemState salt = FindCarriedUsableItem(view, SeaSaltId, "SEA_SALT", "SALT");
                if (salt == null && HasAnyItemKind(view.items, SeaSaltId, "SEA_SALT", "SALT")) return false;

                ritualKind = DrownedRitualKind.Salt;
                targetNodeId = saltNode;
                itemId = salt != null ? salt.id : null;
                durationSec = SaltDurationSeconds;
                return true;
            }

            // Step 2: Pour at mouth (3.0s)
            if (!flood.poured)
            {
                if (!CanPourRole(view, out roleHint)) return false;
                if (!string.Equals(view.myNodeId, pourNode, StringComparison.Ordinal)) return false;
                if (HasOtherHoldOfKind(view, "pour")) return false;

                DrownedItemState flask = FindCarriedUsableItem(view, BlessingFlaskId, "BLESSING_FLASK", "FLASK");
                if (flask == null && HasAnyItemKind(view.items, BlessingFlaskId, "BLESSING_FLASK", "FLASK")) return false;

                ritualKind = DrownedRitualKind.Pour;
                targetNodeId = pourNode;
                itemId = flask != null ? flask.id : null;
                durationSec = PourDurationSeconds;
                return true;
            }

            // Step 4: Place carried relic at corner-b (3.0s)
            if (!flood.placed && IsPlayerCarryingRelic(view))
            {
                if (!string.Equals(view.myNodeId, placeNode, StringComparison.Ordinal)) return false;
                if (HasOtherHoldOfKind(view, "place")) return false;

                DrownedItemState relic = FindCarriedUsableItem(view, DrownedRelicId, "DROWNED_RELIC", "RELIC");
                ritualKind = DrownedRitualKind.Place;
                targetNodeId = placeNode;
                itemId = relic != null ? relic.id : DrownedRelicId;
                durationSec = PlaceDurationSeconds;
                return true;
            }

            // Surface carry role hint if poured and relic is still uncarried
            if (!flood.placed && string.IsNullOrEmpty(flood.relicCarriedBy))
            {
                CanCarryRelicRole(view, out roleHint);
            }

            return false;
        }

        /// <summary>
        /// Checks whether an active server-owned ritual hold (<c>salt</c>, <c>pour</c>, or <c>place</c>) in
        /// <paramref name="view"/> should be adopted locally when no local hold is active.
        /// </summary>
        public static bool CanAdoptServerHold(
            DrownedSealView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out DrownedHoldState adoptedHold,
            out DrownedRitualKind adoptedKind)
        {
            adoptedHold = null;
            adoptedKind = DrownedRitualKind.None;
            if (currentlyHolding || view == null || !view.IsDrowned || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;

            DrownedRitualKind kind = ParseRitualKind(view.activeHold.kind);
            if (kind == DrownedRitualKind.None) return false;

            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }

            adoptedHold = view.activeHold;
            adoptedKind = kind;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a begin-salt/pour/place hold attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_SALTED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_POURED", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_PLACED", StringComparison.Ordinal) ||
                   string.Equals(code, "SALT_REQUIRED", StringComparison.Ordinal) ||
                   string.Equals(code, "POUR_REQUIRED", StringComparison.Ordinal) ||
                   string.Equals(code, "ROLE_CONFLICT", StringComparison.Ordinal) ||
                   string.Equals(code, "SALT_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "POUR_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "PLACE_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "NOT_SALTED", StringComparison.Ordinal) ||
                   string.Equals(code, "NOT_POURED", StringComparison.Ordinal) ||
                   string.Equals(code, "DISTINCT_ROLE_REQUIRED", StringComparison.Ordinal) ||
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
        /// Pure-C# deterministic gaze auto-dwell state machine for Drowned H4-03 rituals
        /// (Salt 5s at <c>tribute-door</c>, Pour 3s at <c>mouth</c>, Place 3s at <c>corner-b</c>).
        /// </summary>
        public static DrownedAutoRitualDecision EvaluateAutoRitualStep(
            DrownedSealView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            bool currentlyHolding,
            DrownedRitualKind activeRitualKind,
            string activeChannelId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float beginRetryAfter = 0f)
        {
            var decision = new DrownedAutoRitualDecision
            {
                action = DrownedAutoRitualAction.None,
                ritualKind = activeRitualKind,
                channelId = activeChannelId
            };

            if (view == null || !view.IsDrowned || view.flood == null)
            {
                return decision;
            }

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                if (view.activeHold != null &&
                    !string.IsNullOrEmpty(view.activeHold.id) &&
                    ParseRitualKind(view.activeHold.kind) != DrownedRitualKind.None)
                {
                    return decision;
                }
                if (!gaze.locked) return decision;
                if (!ResolveActiveRitualStep(view, actionsGated, out DrownedRitualKind kind, out string nodeId, out string itemId, out float dur, out _))
                {
                    return decision;
                }

                decision.ritualKind = kind;
                decision.nodeId = nodeId;
                decision.itemId = itemId;
                decision.durationSeconds = dur;
                decision.progress01 = 0f;

                if (kind == DrownedRitualKind.Salt) decision.action = DrownedAutoRitualAction.BeginSalt;
                else if (kind == DrownedRitualKind.Pour) decision.action = DrownedAutoRitualAction.BeginPour;
                else if (kind == DrownedRitualKind.Place) decision.action = DrownedAutoRitualAction.BeginPlace;
                return decision;
            }

            // Currently holding a ritual channel: validate continuity
            bool stillEligible = IsActiveRitualStillValid(view, activeRitualKind, out string expectedNode, out float duration);
            bool atExpectedNode = !string.IsNullOrEmpty(expectedNode) &&
                                  string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);

            bool shouldCancel = actionsGated || view.downed || gaze.cancelled || !stillEligible || !atExpectedNode;
            if (shouldCancel)
            {
                string chan = !string.IsNullOrEmpty(activeChannelId)
                    ? activeChannelId
                    : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = DrownedAutoRitualAction.CancelRitual;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            decision.durationSeconds = duration;
            decision.nodeId = expectedNode;
            float progress = view.activeHold != null
                ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(Mathf.Max(0f, holdElapsedSec) / duration);
            decision.progress01 = progress;

            bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
            bool elapsedDone = holdElapsedSec >= duration;

            if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                if (activeRitualKind == DrownedRitualKind.Salt) decision.action = DrownedAutoRitualAction.FinishSalt;
                else if (activeRitualKind == DrownedRitualKind.Pour) decision.action = DrownedAutoRitualAction.FinishPour;
                else if (activeRitualKind == DrownedRitualKind.Place) decision.action = DrownedAutoRitualAction.FinishPlace;
                return decision;
            }

            if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
            {
                decision.action = DrownedAutoRitualAction.SendHoldAck;
                return decision;
            }

            return decision;
        }

        /// <summary>
        /// Finds the highest-priority STAGED item at <c>myNodeId</c> eligible for proximity dwell auto-pickup.
        /// Respects <c>drowned-relic</c> gating (only pickable once <c>poured == true</c> and role eligible).
        /// </summary>
        public static DrownedItemState FindAutoPickupItem(DrownedSealView view, bool actionsGated)
        {
            if (view == null || !view.IsDrowned || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId) || view.items == null) return null;

            DrownedItemState best = null;
            int bestPrio = int.MaxValue;
            for (int i = 0; i < view.items.Count; i++)
            {
                DrownedItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, view.myNodeId, StringComparison.Ordinal)) continue;

                // Relic requires poured == true and distinct-role eligibility
                if (IsItemKind(item, DrownedRelicId, "DROWNED_RELIC", "RELIC"))
                {
                    if (!CanCarryRelicRole(view, out _)) continue;
                }

                int prio = PickupPriority(item);
                if (best == null || prio < bestPrio ||
                    (prio == bestPrio && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPrio = prio;
                }
            }
            return best;
        }

        /// <summary>
        /// Resolves hands-free IMU Slash/Poke combat targeting:
        /// strikes nearest Tide Wraith / Undertow Shade in <c>strikeTargets</c>, or fires <c>HitDrowned(20)</c>.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(DrownedSealView view, bool actionsGated, out DrownedCombatCommand command)
        {
            command = default(DrownedCombatCommand);
            if (view == null || !view.IsDrowned || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase) || IsSealed(view)) return false;

            string targetId = SelectNearestStrikeTarget(view);
            if (!string.IsNullOrEmpty(targetId))
            {
                command = new DrownedCombatCommand
                {
                    kind = DrownedCombatKind.StrikeEnemy,
                    targetId = targetId,
                    damage = 0
                };
                return true;
            }

            // Server adds "drowned-ghost" to strikeTargets whenever the ghost is in range; avoid blind HitDrowned calls.
            return false;
        }

        /// <summary>Resolves context action for fallback touch button (only shown when <c>handsFreeMode == false</c>).</summary>
        public static DrownedActionRecommendation ResolvePrimaryAction(DrownedSealView view, bool actionsGated)
        {
            if (view == null || !view.IsDrowned || view.downed || actionsGated)
            {
                return DrownedActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return DrownedActionRecommendation.None();
            }

            // 1. Continue active ritual hold
            if (view.activeHold != null)
            {
                DrownedRitualKind kind = ParseRitualKind(view.activeHold.kind);
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                return new DrownedActionRecommendation
                {
                    kind = DrownedActionKind.ContinueRitualHold,
                    ritualKind = kind,
                    label = string.Format("HOLD {0} ({1:0.0}s)", RitualVerb(kind), remSec),
                    itemId = view.activeHold.itemId,
                    nodeId = view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Pick up eligible STAGED item at current node
            DrownedItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label)
                    ? staged.label.ToUpperInvariant()
                    : staged.id.ToUpperInvariant();
                return new DrownedActionRecommendation
                {
                    kind = DrownedActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            // 3. Begin sequential ritual step at current node
            if (ResolveActiveRitualStep(view, actionsGated: false, out DrownedRitualKind ritual, out string nodeId, out string itemId, out float durSec, out _))
            {
                DrownedActionKind actionKind = ritual == DrownedRitualKind.Salt
                    ? DrownedActionKind.BeginSalt
                    : (ritual == DrownedRitualKind.Pour ? DrownedActionKind.BeginPour : DrownedActionKind.BeginPlace);
                return new DrownedActionRecommendation
                {
                    kind = actionKind,
                    ritualKind = ritual,
                    label = string.Format("HOLD {0:0}s: {1}", durSec, RitualVerb(ritual)),
                    itemId = itemId,
                    nodeId = nodeId,
                    remainingMs = Mathf.RoundToInt(durSec * 1000f),
                    requiresHold = true
                };
            }

            // 4. Strike enemy or Hit Drowned
            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out DrownedCombatCommand cmd))
            {
                if (cmd.kind == DrownedCombatKind.StrikeEnemy)
                {
                    return new DrownedActionRecommendation
                    {
                        kind = DrownedActionKind.StrikeEnemy,
                        label = "STRIKE WRAITH",
                        targetId = cmd.targetId,
                        requiresHold = false
                    };
                }

                return new DrownedActionRecommendation
                {
                    kind = DrownedActionKind.HitDrowned,
                    label = "REPEL DROWNED",
                    damage = cmd.damage,
                    requiresHold = false
                };
            }

            return DrownedActionRecommendation.None();
        }

        /// <summary>
        /// Formats a concise HUD status banner showing Water Level X/4, Countdown Xs, Salt/Pour/Carry checklist,
        /// multiplayer role hints (e.g. <c>TEAMMATE MUST POUR</c>), and dry-node warning if standing on a flooded node.
        /// </summary>
        public static string FormatStatusBanner(DrownedSealView view)
        {
            if (view == null || !view.IsDrowned) return "";

            string phase = view.phase ?? "";
            if (IsSealed(view))
            {
                return "DROWNED SEALED — FLOOD RECEDED";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED — ROOM SUBMERGED";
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
                return "DROWNED SEAL — WAITING IN LOBBY";
            }

            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER SEA SALT, FLASK & SILVER BELL";
            }

            DrownedFloodState flood = view.flood;
            int water = flood != null ? flood.waterLevel : 0;
            int maxWater = flood != null && flood.maxWaterLevel > 0 ? flood.maxWaterLevel : DefaultMaxWaterLevel;
            int sec = flood != null ? (Math.Max(0, flood.timerRemainingMs) + 999) / 1000 : 0;

            string checklist = FormatStepChecklist(view);
            string header = "WATER " + water + "/" + maxWater + " | " + sec + "s | " + checklist;

            if (view.IsStandingOnFloodedNode)
            {
                return "FLOODED NODE — WALK TO DRY GROUND! | " + header;
            }

            if (flood != null && flood.salted && !flood.poured && !CanPourRole(view, out string pourHint) && !string.IsNullOrEmpty(pourHint))
            {
                return header + " | " + pourHint;
            }

            if (flood != null && flood.poured && !flood.placed && string.IsNullOrEmpty(flood.relicCarriedBy) &&
                !CanCarryRelicRole(view, out string carryHint) && !string.IsNullOrEmpty(carryHint))
            {
                return header + " | " + carryHint;
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return phase.Replace("_", " ") + " | " + header;
            }

            return header;
        }

        public static string FormatStepChecklist(DrownedSealView view)
        {
            if (view == null || view.flood == null) return "SALT>POUR>CARRY";
            DrownedFloodState f = view.flood;
            string s = f.salted ? "[OK]SALT" : "[ ]SALT";
            string p = f.poured ? "[OK]POUR" : "[ ]POUR";
            string c = f.placed ? "[OK]SEALED" : (!string.IsNullOrEmpty(f.relicCarriedBy) ? "[*]PLACE" : "[ ]CARRY");
            return s + " " + p + " " + c;
        }

        public static float GetRitualDurationSeconds(DrownedRitualKind kind)
        {
            switch (kind)
            {
                case DrownedRitualKind.Salt: return SaltDurationSeconds;
                case DrownedRitualKind.Pour: return PourDurationSeconds;
                case DrownedRitualKind.Place: return PlaceDurationSeconds;
                default: return 3.0f;
            }
        }

        public static DrownedRitualKind ParseRitualKind(string kind)
        {
            if (string.IsNullOrEmpty(kind)) return DrownedRitualKind.None;
            if (string.Equals(kind, "salt", StringComparison.OrdinalIgnoreCase)) return DrownedRitualKind.Salt;
            if (string.Equals(kind, "pour", StringComparison.OrdinalIgnoreCase)) return DrownedRitualKind.Pour;
            if (string.Equals(kind, "place", StringComparison.OrdinalIgnoreCase)) return DrownedRitualKind.Place;
            return DrownedRitualKind.None;
        }

        public static string RitualVerb(DrownedRitualKind kind)
        {
            switch (kind)
            {
                case DrownedRitualKind.Salt: return "SALT DOOR";
                case DrownedRitualKind.Pour: return "POUR FLASK";
                case DrownedRitualKind.Place: return "PLACE RELIC";
                default: return "SEAL";
            }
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

        private static bool IsActiveRitualStillValid(DrownedSealView view, DrownedRitualKind kind, out string expectedNode, out float duration)
        {
            expectedNode = null;
            duration = 3.0f;
            if (view == null || view.flood == null || !IsRoundPhase(view.phase) || IsSealed(view)) return false;

            DrownedFloodState f = view.flood;
            switch (kind)
            {
                case DrownedRitualKind.Salt:
                    expectedNode = string.IsNullOrEmpty(f.saltNodeId) ? DefaultSaltNodeId : f.saltNodeId;
                    duration = SaltDurationSeconds;
                    return !f.salted;
                case DrownedRitualKind.Pour:
                    expectedNode = string.IsNullOrEmpty(f.pourNodeId) ? DefaultPourNodeId : f.pourNodeId;
                    duration = PourDurationSeconds;
                    return f.salted && !f.poured && CanPourRole(view, out _);
                case DrownedRitualKind.Place:
                    expectedNode = string.IsNullOrEmpty(f.placeNodeId) ? DefaultPlaceNodeId : f.placeNodeId;
                    duration = PlaceDurationSeconds;
                    return f.poured && !f.placed && IsPlayerCarryingRelic(view);
                default:
                    return false;
            }
        }

        private static bool HasOtherHoldOfKind(DrownedSealView view, string kind)
        {
            if (view == null || view.holds == null) return false;
            for (int i = 0; i < view.holds.Count; i++)
            {
                DrownedHoldState h = view.holds[i];
                if (h == null || !string.Equals(h.kind, kind, StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.IsNullOrEmpty(view.myId) && !string.IsNullOrEmpty(h.playerId))
                {
                    if (!string.Equals(h.playerId, view.myId, StringComparison.Ordinal)) return true;
                }
                else if (view.activeHold == null || !string.Equals(h.id, view.activeHold.id, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static string SelectNearestStrikeTarget(DrownedSealView view)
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
                        DrownedEnemyState enemy = view.enemies[e];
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
                if (!string.IsNullOrEmpty(view.strikeTargets[i])) return view.strikeTargets[i];
            }
            return null;
        }

        private static bool IsItemKind(DrownedItemState item, string canonicalId, string altTypeA, string altTypeB)
        {
            if (item == null) return false;
            return string.Equals(item.id, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, canonicalId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeA, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(item.typeId, altTypeB, StringComparison.OrdinalIgnoreCase);
        }

        private static bool HasAnyItemKind(List<DrownedItemState> items, string canonicalId, string altTypeA, string altTypeB)
        {
            if (items == null) return false;
            for (int i = 0; i < items.Count; i++)
            {
                if (IsItemKind(items[i], canonicalId, altTypeA, altTypeB)) return true;
            }
            return false;
        }

        private static int PickupPriority(DrownedItemState item)
        {
            if (IsItemKind(item, DrownedRelicId, "DROWNED_RELIC", "RELIC")) return 0;
            if (IsItemKind(item, SeaSaltId, "SEA_SALT", "SALT")) return 1;
            if (IsItemKind(item, BlessingFlaskId, "BLESSING_FLASK", "FLASK")) return 2;
            if (IsItemKind(item, SilverBellId, "SILVER_BELL", "BELL")) return 3;
            return 4;
        }

        private static bool IsCarriedByMe(DrownedSealView view, DrownedItemState item)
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

        private static DrownedItemState FindCarriedUsableItem(DrownedSealView view, string canonicalId, string altTypeA, string altTypeB)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                DrownedItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!IsItemKind(item, canonicalId, altTypeA, altTypeB)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || (!item.reusable && item.uses <= 0)) continue;
                return item;
            }
            return null;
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

        private static DrownedHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new DrownedHoldState(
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

        private static void ParseHolds(JArray arr, List<DrownedHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                DrownedHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParseItems(JArray arr, List<DrownedItemState> dest)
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

                dest.Add(new DrownedItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt, reusable));
            }
        }

        private static void ParseEnemies(JArray arr, List<DrownedEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "tide-wraith";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new DrownedEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
            }
        }

        private static void ParsePlayers(JArray arr, List<DrownedPlayerSummary> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string name = SafeString(obj["name"]) ?? "";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                bool downed = SafeBool(obj["downed"], false);
                bool connected = SafeBool(obj["connected"], true);

                dest.Add(new DrownedPlayerSummary(id, name, nodeId, downed, connected));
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
    /// Location-first, minimal-touch hands-free AR presenter for Drowned H4-03 Seal:
    /// - Hands-free by default (<c>handsFreeMode = true</c>):
    ///   - Walking onto <c>sea-salt</c>, <c>blessing-flask</c>, <c>silver-bell</c>, or <c>drowned-relic</c>
    ///     (when <c>poured == true</c> and role eligible) auto-picks up on steady proximity dwell
    ///   - Walking to <c>tribute-door</c> (Salt 5s), <c>mouth</c> (Pour 3s), or <c>corner-b</c> (Place 3s while carrying relic)
    ///     with steady camera gaze auto-starts, sustains <c>HoldAck</c>, and completes with ZERO touchscreen hold
    ///   - Phone overhead slash / forward poke auto-fires <c>Strike</c> on Tide Wraiths/Undertow Shades or <c>HitDrowned(20)</c>
    /// - Minimal HUD (sortingOrder 454, y: 0.33..0.42): Water Level X/4, Countdown Xs, Salt/Pour/Carry checklist,
    ///   multiplayer role hint, and flooded-node warning (compact fallback touch button ONLY visible when <c>handsFreeMode == false</c>)
    /// - World-space AR visuals: transparent URP Unlit floor rings for flooded nodes (rising cyan-blue pool),
    ///   Salt/Pour/Place anchor rings, and recycled 16-slot Tide Wraith / Undertow Shade markers with zero per-frame allocations.
    /// </summary>
    public sealed class DrownedSealArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int MaxFloodPools = 12;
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
        [SerializeField] private int sortingOrder = 454;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Ritual & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = DrownedSealLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.8f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.75f;
        [SerializeField] private float pickupCooldownSeconds = 1.25f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color floodPoolCyanColor = new Color(0.10f, 0.68f, 0.96f, 0.62f);
        [SerializeField] private Color saltReadyWhiteAmberColor = new Color(0.96f, 0.88f, 0.56f, 0.72f);
        [SerializeField] private Color pourReadyCyanColor = new Color(0.18f, 0.88f, 0.98f, 0.76f);
        [SerializeField] private Color placeReadyGoldColor = new Color(1.00f, 0.82f, 0.20f, 0.80f);
        [SerializeField] private Color ritualDoneEmeraldColor = new Color(0.16f, 0.90f, 0.50f, 0.78f);
        [SerializeField] private Color ritualLockedSlateColor = new Color(0.42f, 0.50f, 0.58f, 0.40f);
        [SerializeField] private Color tideWraithColor = new Color(0.18f, 0.74f, 0.88f, 0.78f);
        [SerializeField] private Color undertowShadeColor = new Color(0.24f, 0.36f, 0.78f, 0.80f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.26f, 0.36f, 0.88f);

        private static readonly Color BannerBgColor = new Color(0.04f, 0.08f, 0.14f, 0.84f);
        private static readonly Color BannerFloodWarnBgColor = new Color(0.58f, 0.14f, 0.14f, 0.92f);
        private static readonly Color BannerSealedBgColor = new Color(0.08f, 0.34f, 0.22f, 0.90f);
        private static readonly Color RitualProgressTrackColor = new Color(0.04f, 0.08f, 0.12f, 0.82f);
        private static readonly Color RitualProgressFillColor = new Color(0.16f, 0.84f, 0.92f, 0.92f);
        private static readonly Color PickupBtnColor = new Color(0.16f, 0.50f, 0.78f, 0.94f);
        private static readonly Color RitualBtnColor = new Color(0.12f, 0.66f, 0.74f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.74f, 0.22f, 0.34f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.14f, 0.78f, 0.56f, 0.96f);

        private sealed class RingVisual
        {
            public Transform root;
            public Material mat;
            public bool shown;
            public float phase;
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
        private RingVisual _saltRing;
        private RingVisual _pourRing;
        private RingVisual _placeRing;
        private readonly RingVisual[] _floodPoolRings = new RingVisual[MaxFloodPools];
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
        private int _visibleFloodPoolCount;

        // ---- snapshot & recommendation state ----
        private DrownedSealView _drownedView = new DrownedSealView();
        private DrownedActionRecommendation _currentRec = DrownedActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _ritualGazeTracker;
        private GazeLockState _lastRitualGaze;
        private string _lastGazeNodeId;
        private float _pickupDwellSeconds;
        private string _pickupCandidateItemId;
        private float _nextPickupAllowedAt;

        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private DrownedRitualKind _activeRitualKind = DrownedRitualKind.None;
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
        private float _lastRitualFill = -1f;
        private string _lastBannerText = "";

        // ---- HUD (y: 0.33..0.42) ----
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
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public int ActiveEnemyCount => _activeEnemyCount;
        public int VisibleFloodPoolCount => _visibleFloodPoolCount;
        public DrownedSealView CurrentView => _drownedView;
        public DrownedActionRecommendation CurrentRecommendation => _currentRec;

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
                _canvas.enabled = _uiAllowed && IsDrownedActive();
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
                handsFreeController.OnPhonePoke += OnHandsFreeCombatGesture;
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
                handsFreeController.OnPhonePoke -= OnHandsFreeCombatGesture;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsDrownedActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!DrownedSealLogic.ResolveHandsFreeCombatAction(_drownedView, actionsGated: false, out DrownedCombatCommand cmd))
            {
                return;
            }

            bool sent = false;
            if (cmd.kind == DrownedCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                sent = client.Strike(cmd.targetId);
            }
            else if (cmd.kind == DrownedCombatKind.HitDrowned && cmd.damage > 0)
            {
                sent = client.HitDrowned(cmd.damage);
            }

            if (sent)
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
                CancelActiveHold(sendServerCancel: false);
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + DrownedSealLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    DrownedSealLogic.CanAdoptServerHold(
                        _drownedView, currentlyHolding: false, _lastCancelledChannelId,
                        out DrownedHoldState adopted, out DrownedRitualKind adoptedKind))
                {
                    AdoptServerHold(adopted, adoptedKind, viaTouch: !handsFreeMode, now);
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
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            if (!_holdServerSeen && now - _holdStartedAt < 0.75f &&
                DrownedSealLogic.IsBeginHoldErrorCode(code))
            {
                ClearHoldState();
                _nextBeginRetryAt = now + DrownedSealLogic.BeginRetryBackoffSeconds;
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsDrownedHaunt)
            {
                _drownedView = new DrownedSealView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _ritualGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _drownedView = DrownedSealLogic.Parse(view.raw);
            if (!_drownedView.IsDrowned)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _ritualGazeTracker.Reset();
                ClearHoldState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _drownedView.phase;
            bool isWin = DrownedSealLogic.IsSealed(_drownedView);
            _lastActivePlay = DrownedSealLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_drownedView.strikeTargets != null)
            {
                for (int i = 0; i < _drownedView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_drownedView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_drownedView.strikeTargets[i]);
                    }
                }
            }

            _aliveEnemyIds.Clear();
            List<DrownedEnemyState> enemies = _drownedView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                DrownedEnemyState e = enemies[i];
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
                DrownedEnemyState e = enemies[i];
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
                        if (recyclable.root != null) recyclable.root.name = "DrownedEnemy_" + e.id;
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
            if (_drownedView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_drownedView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_drownedView.activeHold != null &&
                        DrownedSealLogic.ParseRitualKind(_drownedView.activeHold.kind) != DrownedRitualKind.None &&
                        !string.IsNullOrEmpty(_drownedView.activeHold.id))
                    {
                        string cancelledId = _drownedView.activeHold.id;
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
                    DrownedSealLogic.CanAdoptServerHold(
                        _drownedView, currentlyHolding: false, _lastCancelledChannelId,
                        out DrownedHoldState adopted, out DrownedRitualKind adoptedKind))
                {
                    AdoptServerHold(adopted, adoptedKind, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_drownedView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_drownedView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_drownedView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_drownedView.activeHold.id))
                {
                    _holdChannelId = _drownedView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_drownedView.activeHold.kind))
                {
                    _holdKind = _drownedView.activeHold.kind;
                }
                DrownedRitualKind parsedKind = DrownedSealLogic.ParseRitualKind(_drownedView.activeHold.kind);
                if (parsedKind != DrownedRitualKind.None)
                {
                    _activeRitualKind = parsedKind;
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
            if (!IsDrownedActive())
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

            if (gated != _lastGated || strikeOnCooldown != _lastStrikeCooldown || handsFreeMode != _lastHandsFreeMode)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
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

            DrownedItemState item = DrownedSealLogic.FindAutoPickupItem(_drownedView, actionsGated: false);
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

            string targetNodeId = null;
            DrownedRitualKind targetKind = _activeRitualKind;

            if (_holding)
            {
                targetNodeId = ResolveNodeForRitual(_drownedView.flood, _activeRitualKind);
            }
            else if (DrownedSealLogic.ResolveActiveRitualStep(
                _drownedView,
                gated,
                out DrownedRitualKind candidateKind,
                out string candidateNode,
                out _,
                out _,
                out _))
            {
                targetKind = candidateKind;
                targetNodeId = candidateNode;
            }

            if (!string.Equals(_lastGazeNodeId, targetNodeId, StringComparison.Ordinal))
            {
                _lastGazeNodeId = targetNodeId;
                if (!_holding)
                {
                    _ritualGazeTracker.Reset();
                }
            }

            GazeLockState gaze;
            if (gated || _drownedView.downed || string.IsNullOrEmpty(targetNodeId))
            {
                bool wasEngaged = _ritualGazeTracker.engaged;
                _ritualGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(targetNodeId, out Vector3 targetRoomPos))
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
            DrownedAutoRitualDecision step = DrownedSealLogic.EvaluateAutoRitualStep(
                _drownedView,
                gated,
                isStopped,
                gaze,
                _holding,
                _activeRitualKind,
                _holdChannelId,
                elapsed,
                _nextAckAt,
                now,
                _finishSent,
                _finishRetryAfter,
                _nextBeginRetryAt);

            switch (step.action)
            {
                case DrownedAutoRitualAction.BeginSalt:
                    if (client != null && client.BeginSalt(step.itemId))
                    {
                        BeginLocalHold(DrownedRitualKind.Salt, null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case DrownedAutoRitualAction.BeginPour:
                    if (client != null && client.BeginPour(step.itemId))
                    {
                        BeginLocalHold(DrownedRitualKind.Pour, null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case DrownedAutoRitualAction.BeginPlace:
                    if (client != null && client.BeginPlace(step.itemId))
                    {
                        BeginLocalHold(DrownedRitualKind.Place, null, serverSeen: false, viaTouch: false, now);
                        _uiDirty = true;
                    }
                    break;

                case DrownedAutoRitualAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case DrownedAutoRitualAction.FinishSalt:
                    _finishSent = true;
                    if (client != null) client.FinishSalt(step.channelId);
                    break;

                case DrownedAutoRitualAction.FinishPour:
                    _finishSent = true;
                    if (client != null) client.FinishPour(step.channelId);
                    break;

                case DrownedAutoRitualAction.FinishPlace:
                    _finishSent = true;
                    if (client != null) client.FinishPlace(step.channelId);
                    break;

                case DrownedAutoRitualAction.CancelRitual:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeRitualBar(targetKind, step.progress01, gaze);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _drownedView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_drownedView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);
            float duration = DrownedSealLogic.GetRitualDurationSeconds(_activeRitualKind);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            bool serverRemainingDone = _drownedView.activeHold != null && _drownedView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    if (_activeRitualKind == DrownedRitualKind.Salt) client.FinishSalt(_holdChannelId);
                    else if (_activeRitualKind == DrownedRitualKind.Pour) client.FinishPour(_holdChannelId);
                    else if (_activeRitualKind == DrownedRitualKind.Place) client.FinishPlace(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _drownedView.activeHold != null
                ? Mathf.Clamp01(1f - (_drownedView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            int tenths = Mathf.RoundToInt(Mathf.Max(0f, duration * (1f - progress)) * 10f);
            if (_actionButtonLabel != null && (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                string verb = DrownedSealLogic.RitualVerb(_activeRitualKind);
                _actionButtonLabel.text = _finishSent
                    ? "HOLD " + verb + " (FINISHING...)"
                    : string.Format("HOLD {0} ({1:0.0}s)", verb, tenths * 0.1f);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsDrownedActive())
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

            UpdateFloodPools(frozen, pulse);
            UpdateRitualAnchors(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsDrownedActive()
        {
            return client != null && client.View != null && client.View.IsDrownedHaunt &&
                   _drownedView != null && _drownedView.IsDrowned;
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
            if (handsFreeMode || !IsDrownedActive() || IsActionsGated() || _holding) return;

            DrownedActionRecommendation rec = DrownedSealLogic.ResolvePrimaryAction(_drownedView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == DrownedActionKind.BeginSalt)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginSalt(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(DrownedRitualKind.Salt, null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == DrownedActionKind.BeginPour)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginPour(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(DrownedRitualKind.Pour, null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == DrownedActionKind.BeginPlace)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginPlace(rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(DrownedRitualKind.Place, null, serverSeen: false, viaTouch: true, now);
            }
            else if (rec.kind == DrownedActionKind.ContinueRitualHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.ritualKind, rec.channelId, serverSeen: true, viaTouch: true, now);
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
            if (handsFreeMode || _holding || Time.frameCount == _holdReleaseFrame) return;
            if (!IsDrownedActive() || IsActionsGated()) return;

            DrownedActionRecommendation rec = DrownedSealLogic.ResolvePrimaryAction(_drownedView, actionsGated: false);
            if (rec.requiresHold || rec.kind == DrownedActionKind.None) return;

            switch (rec.kind)
            {
                case DrownedActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case DrownedActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
                case DrownedActionKind.HitDrowned:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.HitDrowned(rec.damage > 0 ? rec.damage : DrownedSealLogic.DefaultHitDrownedDamage))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(DrownedRitualKind kind, string channelId, bool serverSeen, bool viaTouch, float now, string rawKind = null)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
            _activeRitualKind = kind;
            _holdChannelId = channelId;
            _holdKind = !string.IsNullOrEmpty(rawKind) ? rawKind : RitualKindToWireString(kind);
            _holdServerSeen = serverSeen;
            _finishSent = false;
            _holdStartedAt = now;
            _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(DrownedHoldState adopted, DrownedRitualKind kind, bool viaTouch, float now)
        {
            if (adopted == null || kind == DrownedRitualKind.None) return;
            float dur = DrownedSealLogic.GetRitualDurationSeconds(kind);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(kind, adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now; // Immediately send HoldAck heartbeat on next tick
        }

        private static string RitualKindToWireString(DrownedRitualKind kind)
        {
            switch (kind)
            {
                case DrownedRitualKind.Salt: return "salt";
                case DrownedRitualKind.Pour: return "pour";
                case DrownedRitualKind.Place: return "place";
                default: return null;
            }
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _drownedView != null && _drownedView.activeHold != null)
            {
                channel = _drownedView.activeHold.id;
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
            _activeRitualKind = DrownedRitualKind.None;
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
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("DrownedSealHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, GameTypeArOverlay at y 0.87..0.93, and REC HUD at y > 0.90).
            var rootGo = new GameObject("DrownedHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: Water Level X/4, Countdown Xs, Salt/Pour/Carry checklist, dry-node warning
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

            // Hands-free non-interactive ritual progress bar
            var progGo = new GameObject("HandsFreeRitualProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = RitualProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.48f);
            _ritualProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = RitualProgressFillColor;
            fillImg.raycastTarget = false;
            _ritualProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_ritualProgressFill, 0f, 0f, 0f, 1f);

            _ritualProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _ritualProgressText.resizeTextForBestFit = true;
            _ritualProgressText.resizeTextMinSize = 15;
            _ritualProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_ritualProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Compact fallback touch button (ONLY visible when handsFreeMode == false)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "DrownedFallbackActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.50f);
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

        private void UpdateHandsFreeRitualBar(DrownedRitualKind kind, float progress01, GazeLockState gaze)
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
                _lastRitualFill = -1f;
                return;
            }

            DrownedRitualKind displayKind = _holding ? _activeRitualKind : kind;
            float dur = DrownedSealLogic.GetRitualDurationSeconds(displayKind);
            float fill = _holding
                ? Mathf.Clamp01(progress01)
                : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_ritualProgressFill != null && Mathf.Abs(fill - _lastRitualFill) > 0.005f)
            {
                _lastRitualFill = fill;
                _ritualProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int tenths = _holding
                ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Max(0f, dur * (1f - fill)) * 10f))
                : -2 - (int)displayKind;

            if (_ritualProgressText != null &&
                (tenths != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent))
            {
                _lastProgressTenths = tenths;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                string verb = DrownedSealLogic.RitualVerb(displayKind);
                if (_holding)
                {
                    _ritualProgressText.text = _finishSent
                        ? "AUTO " + verb + ": FINISHING..."
                        : string.Format("AUTO {0} ({1:0.0}s) — KEEP STEADY GAZE", verb, tenths * 0.1f);
                }
                else
                {
                    _ritualProgressText.text = "LOCKING GAZE: " + verb + " — HOLD STILL";
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsDrownedActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                if (DrownedSealLogic.IsSealed(_drownedView)) _bannerBg.color = BannerSealedBgColor;
                else if (_drownedView.IsStandingOnFloodedNode) _bannerBg.color = BannerFloodWarnBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = DrownedSealLogic.FormatStatusBanner(_drownedView);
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

            _currentRec = DrownedSealLogic.ResolvePrimaryAction(_drownedView, gated);

            // Compact fallback touch button ONLY visible when handsFreeMode == false
            if (_actionButton != null)
            {
                bool showButton = !handsFreeMode && (_holding || _currentRec.kind != DrownedActionKind.None);
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    bool strikeCoolingDown = !_holding &&
                                             (_currentRec.kind == DrownedActionKind.StrikeEnemy || _currentRec.kind == DrownedActionKind.HitDrowned) &&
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

            if (!handsFreeMode && _ritualProgressRoot != null && _ritualProgressRoot.activeSelf)
            {
                _ritualProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(DrownedActionKind kind)
        {
            switch (kind)
            {
                case DrownedActionKind.ContinueRitualHold: return HoldActiveBtnColor;
                case DrownedActionKind.PickupItem: return PickupBtnColor;
                case DrownedActionKind.BeginSalt:
                case DrownedActionKind.BeginPour:
                case DrownedActionKind.BeginPlace: return RitualBtnColor;
                case DrownedActionKind.StrikeEnemy:
                case DrownedActionKind.HitDrowned: return StrikeBtnColor;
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
            if (client == null || !client.IsJoined || !IsDrownedActive()) return false;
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

        private void UpdateFloodPools(bool frozen, float pulse)
        {
            DrownedFloodState flood = _drownedView.flood;
            bool isWin = DrownedSealLogic.IsSealed(_drownedView);
            List<string> flooded = flood != null ? flood.floodedNodes : null;
            int count = (flooded != null && _lastActivePlay && !isWin) ? Mathf.Min(flooded.Count, MaxFloodPools) : 0;

            float waterRatio = (flood != null && flood.maxWaterLevel > 0)
                ? Mathf.Clamp01((float)flood.waterLevel / flood.maxWaterLevel)
                : 0f;
            float riseY = 0.02f + waterRatio * 0.14f;

            int visible = 0;
            for (int i = 0; i < MaxFloodPools; i++)
            {
                if (i >= count)
                {
                    SetRingShown(_floodPoolRings[i], false);
                    continue;
                }

                string nodeId = flooded[i];
                if (string.IsNullOrEmpty(nodeId) ||
                    !_nodeRoom.TryGetValue(nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetRingShown(_floodPoolRings[i], false);
                    continue;
                }

                RingVisual pool = _floodPoolRings[i];
                if (pool == null)
                {
                    pool = CreateOctagonalRing("flood_" + i, 0.56f, floodPoolCyanColor);
                    pool.phase = i * 0.65f;
                    _floodPoolRings[i] = pool;
                }

                float wave = frozen ? 0.5f : (0.5f + 0.5f * Mathf.Sin(_animT * 2.0f + pool.phase));
                worldPos.y += groundYOffset + riseY + 0.015f * wave;
                pool.root.position = worldPos;

                float alpha = Mathf.Clamp(0.38f + 0.30f * waterRatio + 0.12f * pulse, 0.30f, 0.84f);
                ApplyColor(pool.mat, floodPoolCyanColor, alpha);
                SetRingShown(pool, true);
                visible++;
            }

            _visibleFloodPoolCount = visible;
        }

        private void UpdateRitualAnchors(bool frozen, float pulse)
        {
            DrownedFloodState flood = _drownedView.flood;
            string saltNode = (flood != null && !string.IsNullOrEmpty(flood.saltNodeId)) ? flood.saltNodeId : DrownedSealLogic.DefaultSaltNodeId;
            string pourNode = (flood != null && !string.IsNullOrEmpty(flood.pourNodeId)) ? flood.pourNodeId : DrownedSealLogic.DefaultPourNodeId;
            string placeNode = (flood != null && !string.IsNullOrEmpty(flood.placeNodeId)) ? flood.placeNodeId : DrownedSealLogic.DefaultPlaceNodeId;

            bool salted = flood != null && flood.salted;
            bool poured = flood != null && flood.poured;
            bool placed = flood != null && flood.placed;

            // 1. Salt anchor (tribute-door)
            UpdateSingleRitualRing(
                ref _saltRing,
                "salt",
                saltNode,
                0.44f,
                salted ? ritualDoneEmeraldColor : saltReadyWhiteAmberColor,
                !salted,
                frozen,
                pulse);

            // 2. Pour anchor (mouth)
            Color pourCol = poured ? ritualDoneEmeraldColor : (salted ? pourReadyCyanColor : ritualLockedSlateColor);
            UpdateSingleRitualRing(
                ref _pourRing,
                "pour",
                pourNode,
                0.46f,
                pourCol,
                salted && !poured,
                frozen,
                pulse);

            // 3. Place anchor (corner-b)
            Color placeCol = placed ? ritualDoneEmeraldColor : (poured ? placeReadyGoldColor : ritualLockedSlateColor);
            UpdateSingleRitualRing(
                ref _placeRing,
                "place",
                placeNode,
                0.48f,
                placeCol,
                poured && !placed,
                frozen,
                pulse);
        }

        private void UpdateSingleRitualRing(
            ref RingVisual ring,
            string tag,
            string nodeId,
            float radius,
            Color col,
            bool pulsing,
            bool frozen,
            float pulse)
        {
            if (!_lastActivePlay || string.IsNullOrEmpty(nodeId) ||
                !_nodeRoom.TryGetValue(nodeId, out Vector3 roomPos) ||
                !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
            {
                SetRingShown(ring, false);
                return;
            }

            if (ring == null)
            {
                ring = CreateOctagonalRing(tag, radius, col);
            }

            worldPos.y += groundYOffset;
            ring.root.position = worldPos;
            float alpha = pulsing
                ? Mathf.Clamp(0.42f + 0.36f * (frozen ? 0.5f : pulse), 0.30f, 0.84f)
                : Mathf.Clamp(col.a, 0.25f, 0.80f);
            ApplyColor(ring.mat, col, alpha);
            SetRingShown(ring, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = DrownedSealLogic.IsSealed(_drownedView);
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
                bool isShade = string.Equals(slot.kind, "undertow-shade", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.28f + 0.06f * slot.slotIndex;
                float baseHeight = isShade ? 0.50f : 0.42f;
                float hover = (isShade ? 0.07f : 0.05f) * Mathf.Sin(_animT * (isShade ? 2.2f : 1.7f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isShade ? undertowShadeColor : tideWraithColor);
                float targetAlpha = slot.strikable
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.28f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.28f, 0.85f);
                ApplyColor(slot.mat, baseCol, targetAlpha);
                SetEnemyShown(slot, true);
                visibleCount++;
            }

            _activeEnemyCount = visibleCount;
        }

        private static string ResolveNodeForRitual(DrownedFloodState flood, DrownedRitualKind kind)
        {
            if (flood == null) return null;
            switch (kind)
            {
                case DrownedRitualKind.Salt:
                    return string.IsNullOrEmpty(flood.saltNodeId) ? DrownedSealLogic.DefaultSaltNodeId : flood.saltNodeId;
                case DrownedRitualKind.Pour:
                    return string.IsNullOrEmpty(flood.pourNodeId) ? DrownedSealLogic.DefaultPourNodeId : flood.pourNodeId;
                case DrownedRitualKind.Place:
                    return string.IsNullOrEmpty(flood.placeNodeId) ? DrownedSealLogic.DefaultPlaceNodeId : flood.placeNodeId;
                default:
                    return null;
            }
        }

        // =================================================================== AR primitive builders

        private void EnsureArRoot()
        {
            if (_arRoot == null)
            {
                _arRoot = new GameObject("HauntDrownedArRoot").transform;
            }
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("DrownedRing_" + tag);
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
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.055f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.038f, 0.032f, segLen);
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
            var rootGo = new GameObject("DrownedEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Capsule, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.24f, 0.30f, 0.24f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = tideWraithColor;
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
            _visibleFloodPoolCount = 0;
            SetRingShown(_saltRing, false);
            SetRingShown(_pourRing, false);
            SetRingShown(_placeRing, false);
            for (int i = 0; i < MaxFloodPools; i++)
            {
                SetRingShown(_floodPoolRings[i], false);
            }
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
