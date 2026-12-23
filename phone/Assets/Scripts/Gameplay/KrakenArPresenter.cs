using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H7-02 Kraken (scenario H7-02.kraken-head) phone verbs. reportMotion is the host's (pose-derived) and is never sent from here.
    /// begin, start, skipBreather, resume, ALL-STOP, move and trackingState belong to the shared controls and the client.
    /// </summary>
    public enum KrakenAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, PickupItem, DropItem, ThrowWater, Sabotage, BeginLight, FinishLight,
        BeginClear, FinishClear, HoldAck, Cancel,
    }

    /// <summary>One phone verb. <c>id</c> is the target, item, node or channel.</summary>
    public readonly struct KrakenCommand
    {
        public readonly KrakenAction action;
        public readonly string id;

        public KrakenCommand(KrakenAction action, string id = null)
        {
            this.action = action;
            this.id = id;
        }

        public bool Matches(KrakenCommand other) => action != KrakenAction.None && action == other.action && id == other.id;

        public JObject ToWire()
        {
            if (action == KrakenAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = null;
            switch (action)
            {
                case KrakenAction.Strike:
                case KrakenAction.Revive:
                case KrakenAction.Sabotage: key = "targetId"; break;
                case KrakenAction.PickupItem:
                case KrakenAction.DropItem:
                case KrakenAction.ThrowWater: key = "itemId"; break;
                case KrakenAction.BeginClear: key = "nodeId"; break;
                case KrakenAction.FinishLight:
                case KrakenAction.FinishClear:
                case KrakenAction.HoldAck:
                case KrakenAction.Cancel: key = "channelId"; break;
            }
            if (key == null) return wire; // sidestep, cancelRevive and beginLight take no field
            if (string.IsNullOrWhiteSpace(id)) return null;
            wire[key] = id;
            return wire;
        }
    }

    public sealed class KrakenArView
    {
        public bool IsKraken { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public int hp = -1;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;

        public int partyN;
        public int minPlayers = 3;
        public int roundRemainingMs = -1;
        public string outcome;

        public bool present;
        public string bossState;
        public int bossHp;
        public int bossMaxHp;
        public string strikerId;
        public int sunkMs;
        public int burnedMs;
        public int recoveries;
        public int maxRecoveries = 3;
        public int burns;
        public int burnsRequired = 5;

        public bool lit;
        public int overlapMs;
        public int needMs = 5000;
        public int lightsCounted;
        public int lightsRequired = 2;
        public int hits;
        public int hitsNeeded = 3;
        public string gutteredId;
        public int gutterMs;

        public string crushState;
        public string deniedNode;
        public int crushLandsMs = -1;
        public string hintText;
        public readonly List<string> resting = new List<string>();
        public bool iAmResting;

        public readonly List<string> carriedIds = new List<string>();
        public readonly List<string> nearbyItems = new List<string>();
        public int hallFlasks;
        public int throwReadyMs;

        public string debriefTraitorId;

        // PRIVATE to this seat (you.role / you.sabotage). Only the role panel the holder opens may show it.
        public bool isTraitor;
        public bool sabotageReady;
        public readonly List<string> lightTargets = new List<string>();
        /// <summary>The chosen light to dim; the presenter may replace it with another candidate.</summary>
        public string lightTarget;

        public bool nearDenial;
        public string strikeTip;
        public bool canStrikeHead;
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingFromHead;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Seated => Play || phase == "PREP" || phase == "BREATHER_1" || phase == "BREATHER_2";
        public bool HeadUp => present && bossState == "UP";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class KrakenArLogic
    {
        public const string ScenarioId = "H7-02.kraken-head";
        public const float AckSeconds = 0.5f;
        public const string LightKind = "kraken-light";
        public const string ClearKind = "kraken-clear";
        public const string BossId = "kraken";
        public const string WindowNode = "mouth";
        public const string SpineNode = "spine";
        public const string DeniedNodeId = "hall-fork";
        public const int BagSize = 3;
        public const int SidestepWindowMs = 500;

        public static KrakenArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new KrakenArView();
            return Parse(snapshot);
        }

        public static KrakenArView Parse(JObject snapshot)
        {
            var view = new KrakenArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsKraken = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var boss = haunt?["boss"] as JObject;
            var window = haunt?["window"] as JObject;
            var water = haunt?["water"] as JObject;
            var crush = haunt?["crush"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.hp = Int(self, "hp", -1);
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            view.isTraitor = Str(self, "role") == "traitor";
            view.sabotageReady = view.isTraitor && Bool(self?["sabotage"] as JObject, "available");
            AddStrings(view.carriedIds, self?["inventory"]);
            AddStrings(view.nearbyItems, self?["nearbyItems"]);
            view.throwReadyMs = Int(self, "throwReadyInMs");

            view.partyN = Int(haunt, "partyN");
            view.minPlayers = Math.Max(1, Int(haunt, "minPlayers", 3));
            view.roundRemainingMs = Int(haunt, "roundRemainingMs", -1);
            view.present = Bool(boss, "present");
            view.bossState = Str(boss, "state");
            view.bossHp = Int(boss, "hp");
            view.bossMaxHp = Int(boss, "maxHp");
            view.strikerId = Str(boss, "strikerId");
            view.sunkMs = Int(boss, "suppressionRemainingMs");
            view.burnedMs = Int(boss, "burnRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.maxRecoveries = Math.Max(1, Int(boss, "maxRecoveries", 3));
            view.burns = Int(boss, "burns");
            view.burnsRequired = Math.Max(1, Int(boss, "burnsRequired", 5));
            view.outcome = Str(boss, "outcome");

            view.lit = Bool(window, "lit");
            view.overlapMs = Int(window, "overlapMs");
            view.needMs = Math.Max(1, Int(window, "needMs", 5000));
            view.lightsRequired = Math.Max(1, Int(window, "lightsRequired", 2));
            view.hits = Int(window, "hits");
            view.hitsNeeded = Math.Max(1, Int(window, "hitsNeeded", 3));
            if (window?["lights"] is JArray lights)
                foreach (JObject light in lights.Children<JObject>())
                {
                    string holder = Str(light, "holderId");
                    if (Bool(light, "counted")) view.lightsCounted++;
                    if (Bool(light, "guttered"))
                    {
                        view.gutteredId = holder;
                        view.gutterMs = Int(light, "gutterRemainingMs");
                    }
                    if (!string.IsNullOrEmpty(holder) && holder != view.playerId) view.lightTargets.Add(holder);
                }
            view.lightTarget = view.lightTargets.Count > 0 ? view.lightTargets[0] : null;

            view.crushState = Str(crush, "state");
            view.deniedNode = Str(haunt, "deniedNode");
            view.crushLandsMs = Int(crush, "landsInMs", -1);
            view.hintText = Str(haunt?["hint"] as JObject, "text");
            AddStrings(view.resting, water?["resting"]);
            view.iAmResting = view.resting.Contains(view.playerId);
            if (water?["floorItems"] is JArray floor)
                foreach (JObject stack in floor.Children<JObject>())
                    if (Str(stack, "nodeId") == "hall") view.hallFlasks = Int(stack, "count");
            view.debriefTraitorId = Str(haunt?["debrief"] as JObject, "traitorId");

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));
            view.nearDenial = view.deniedNode != null && view.nodeId != view.deniedNode && near.Contains(view.deniedNode);

            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                    // A stunned tentacle cannot be struck again (ALREADY_STUNNED).
                    if (view.strikeTip == null && near.Contains(Str(enemy, "nodeId")) && Int(enemy, "stunnedMs") <= 0)
                        view.strikeTip = Str(enemy, "id");
            view.canStrikeHead = view.phase == "R3" && view.HeadUp && near.Contains(WindowNode);

            if (haunt?["tells"] is JArray tells && !string.IsNullOrEmpty(view.playerId))
                foreach (JObject attack in tells.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingFromHead = Str(attack, "sourceId") == BossId;
                    }
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            if (self?["revive"] is JObject mine && !string.IsNullOrEmpty(Str(mine, "targetId")))
            {
                view.reviving = true;
                view.activeReviveTarget = Str(mine, "targetId");
                view.reviveRemainingMs = Int(mine, "remainingMs");
            }

            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (!Bool(player, "downed")) continue;
                    view.downedIds.Add(id);
                    // Revives are concurrent: another reviver never blocks this one.
                    if (view.reviveTarget == null && id != view.playerId && Bool(player, "connected") &&
                        near.Contains(Str(player, "nodeId"))) view.reviveTarget = id;
                }
            return view;
        }

        /// <summary>Keeps the holder's chosen light while it is still held.</summary>
        public static void Choose(KrakenArView view, string chosen)
        {
            if (chosen != null && view.lightTargets.Contains(chosen)) view.lightTarget = chosen;
        }

        public static string NextTarget(KrakenArView view) => view.lightTargets.Count == 0 ? null :
            view.lightTargets[(view.lightTargets.IndexOf(view.lightTarget) + 1) % view.lightTargets.Count];

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(KrakenArView view, bool gated) =>
            view.IsKraken && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(KrakenArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        // Flasks may be moved in PREP and the breathers too, so only the play-phase checks are skipped.
        private static bool Handling(KrakenArView view, bool gated) =>
            view.IsKraken && view.Seated && view.able && !view.hostPaused && !gated && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        /// <summary>The one hold button: the light at the window, or clearing the crushed room from next to it.</summary>
        public static KrakenCommand Hold(KrakenArView view, bool gated)
        {
            if (!Idle(view, gated)) return default;
            if (view.phase == "R3" && view.nodeId == WindowNode) return new KrakenCommand(KrakenAction.BeginLight);
            return view.phase != "R1" && view.nearDenial
                ? new KrakenCommand(KrakenAction.BeginClear, view.deniedNode) : default;
        }

        public static string HoldLabel(KrakenArView view, bool gated, out bool enabled)
        {
            var command = Hold(view, gated);
            enabled = command.action != KrakenAction.None;
            if (command.action == KrakenAction.BeginLight) return "Hold the light";
            if (command.action == KrakenAction.BeginClear) return "Hold to clear " + NodeLabel(command.id);
            return null;
        }

        public static KrakenCommand Strike(KrakenArView view, bool gated, bool head)
        {
            if (!Idle(view, gated)) return default;
            if (head) return view.canStrikeHead ? new KrakenCommand(KrakenAction.Strike, BossId) : default;
            return view.strikeTip != null ? new KrakenCommand(KrakenAction.Strike, view.strikeTip) : default;
        }

        public static KrakenCommand Dodge(KrakenArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new KrakenCommand(KrakenAction.Sidestep) : default;

        public static KrakenCommand Rescue(KrakenArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new KrakenCommand(KrakenAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new KrakenCommand(KrakenAction.Revive, view.reviveTarget) : default;
        }

        public static KrakenCommand Pickup(KrakenArView view, bool gated) =>
            Handling(view, gated) && view.carriedIds.Count < BagSize && view.nearbyItems.Count > 0
                ? new KrakenCommand(KrakenAction.PickupItem, view.nearbyItems[0]) : default;

        public static KrakenCommand Throw(KrakenArView view, bool gated) =>
            Idle(view, gated) && view.phase == "R3" && view.nodeId == WindowNode && view.carriedIds.Count > 0 && view.HeadUp &&
            view.crushState == "cleared" && !view.iAmResting && view.lit && view.hits < view.hitsNeeded && view.throwReadyMs <= 0
                ? new KrakenCommand(KrakenAction.ThrowWater, view.carriedIds[0]) : default;

        /// <summary>One water button: throw at the window, put a flask down anywhere else.</summary>
        public static KrakenCommand Water(KrakenArView view, bool gated)
        {
            if (view.nodeId == WindowNode) return Throw(view, gated);
            return Handling(view, gated) && view.carriedIds.Count > 0
                ? new KrakenCommand(KrakenAction.DropItem, view.carriedIds[0]) : default;
        }

        /// <summary>PRIVATE. Offered only inside the opened role panel; the host alone decides whether it lands.</summary>
        public static KrakenCommand Sabotage(KrakenArView view, bool gated) =>
            Idle(view, gated) && view.phase == "R3" && view.sabotageReady && view.lightTarget != null &&
            (view.nodeId == WindowNode || view.nodeId == SpineNode)
                ? new KrakenCommand(KrakenAction.Sabotage, view.lightTarget) : default;

        /// <summary>PRIVATE. The text of the role panel; never used by the status banner or cues.</summary>
        public static string RoleText(KrakenArView view)
        {
            if (view.partyN < 4) return "No traitor with three players. Everyone is honest.";
            if (!view.isTraitor) return "You are HONEST. One player is a traitor who can dim one light.";
            return view.sabotageReady || view.phase != "R3"
                ? "You are the TRAITOR. Once, in stage 3, dim another player's light. Stand at the window or the spine."
                : "You are the TRAITOR. Your one sabotage is used.";
        }

        internal static string HoldKind(KrakenAction begin) => begin == KrakenAction.BeginLight ? LightKind :
            begin == KrakenAction.BeginClear ? ClearKind : null;

        /// <summary>
        /// A clear finishes on its own clock. A light finishes only when the whole burn is ready (lit long enough, water landed,
        /// room cleared); until then the holder keeps holding.
        /// </summary>
        public static KrakenCommand Finish(KrakenArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId)) return default;
            if (view.holdKind == ClearKind)
                return view.holdRemainingMs == 0 ? new KrakenCommand(KrakenAction.FinishClear, view.holdId) : default;
            return view.holdKind == LightKind && view.HeadUp && view.lit && view.overlapMs >= view.needMs &&
                view.hits >= view.hitsNeeded && view.crushState == "cleared"
                ? new KrakenCommand(KrakenAction.FinishLight, view.holdId) : default;
        }

        public static HudBand StatusBand(KrakenArView view, float safeTop, bool safety)
        {
            bool breather = view.phase == "BREATHER_1" || view.phase == "BREATHER_2";
            safety |= view.hostPaused || view.phase == "STOPPED";
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return HauntArHudBands.ResolveWave13Banner(safeTop, breather, safety);
            var band = HauntArHudBands.ResolveBanner(safeTop, breather, safetyOverlay: safety);
            if (view.Play && !safety)
            {
                band = HauntArHudBands.MidBannerBand;
                band.yMin = 0.64f;
                band.yMax = Math.Min(0.79f, safeTop - HauntArHudBands.RecRowHeight);
                band.visible = band.yMax >= HauntArHudBands.MidBannerBand.yMax;
            }
            return band;
        }

        internal static int Seconds(int ms) => Mathf.CeilToInt(Math.Max(0, ms) / 1000f);
        internal static string NodeLabel(string id) => (id ?? "").Replace('-', ' ');

        private static string ShortLabel(string value)
        {
            if (string.IsNullOrEmpty(value)) return "—";
            if (value.Length > 18) value = value.Substring(0, 17) + "…";
            return value.Replace('\r', ' ').Replace('\n', ' ');
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "KRAKEN_RECOVERED_X3": return "the head recovered three times";
                case "KRAKEN_TIME_UP":
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string Status(KrakenArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            string debrief = view.debriefTraitorId == null ? "" : "\nThe traitor was " + ShortLabel(view.NameOf(view.debriefTraitorId));
            if (view.phase == "COMPLETE") return "THE KRAKEN IS BANISHED" + debrief;
            if (view.phase == "FAILED") return "THE KRAKEN WINS · " + FailureText(view.outcome) + debrief;
            if (view.downed)
                return "DOWNED · A nearby teammate can revive you" + (view.hintText == null ? "" : "\n" + view.hintText);
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: two waves · a tentacle will crush a room, clear it from next door";
                if (view.phase == "BREATHER_2") return "Next: the head · two hold lights at the window, a third throws water";
                return $"THE HEAD COMES UP\nImpossible solo: needs {view.minPlayers} players, two lights and a thrower." +
                    "\nTap My role where only you can see";
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the tentacle tips" :
                view.phase == "R2" ? "STAGE 2 · Kill the tips and clear the crushed room" :
                $"STAGE 3 · Burns {view.burns}/{view.burnsRequired} · Recoveries {view.recoveries}/{view.maxRecoveries}";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R3")
            {
                if (view.bossState == "WITHDRAWN") status += $"\nHead sunk {Seconds(view.sunkMs)}s · tentacles frozen";
                else if (view.bossState == "BURNED") status += $"\nBurned back! It rises in {Seconds(view.burnedMs)}s";
                else status += $"\nLights {view.lightsCounted}/{view.lightsRequired}" +
                    (view.lit ? $" lit {view.overlapMs * 100 / view.needMs}%" : "") + $" · water {view.hits}/{view.hitsNeeded}";
                if (view.gutteredId != null)
                    status += $"\n{ShortLabel(view.NameOf(view.gutteredId))}'s light is dimmed {Seconds(view.gutterMs)}s";
                if (view.iAmResting) status += "\nYou threw last burn: rest, another player throws";
                else if (view.resting.Count > 0)
                    status += "\nResting from throwing: " + string.Join(", ", view.resting.ConvertAll(id => ShortLabel(view.NameOf(id))));
            }
            if (view.deniedNode != null)
                status += $"\n{NodeLabel(view.deniedNode).ToUpperInvariant()} IS CRUSHED · clear it from a room next to it";
            else if (view.crushLandsMs >= 0)
                status += $"\nRoar! {NodeLabel(DeniedNodeId)} is crushed in {Seconds(view.crushLandsMs)}s";
            if (view.hintText != null) status += "\n" + view.hintText;
            if (view.incomingMs >= 0)
            {
                string what = view.incomingFromHead ? "THE HEAD LASHES AT YOU" : "TENTACLE ATTACK";
                status += "\n" + what + (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            }
            if (view.holdKind == LightKind) status += "\nLight up · keep your finger down";
            if (view.holdKind == ClearKind) status += "\nClearing · keep your finger down";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        /// <summary>The line shown for a host rejection. Sabotage refusals are shown only inside the role panel.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "THROWER_RESTING": return "You threw last burn, so you rest this one. Another player throws.";
                case "LIGHTS_NOT_LIT": return "Two players must be holding lights at the window.";
                case "WATER_MISSING": return "Blessed water has not landed three times yet.";
                case "WATER_ENOUGH": return "Enough water has landed. Keep the lights up.";
                case "NOT_AT_WINDOW": return "Go to the window at the mouth.";
                case "KRAKEN_WITHDRAWN": return "The head has sunk. Wait for it to rise.";
                case "NODE_DENIED": return "That room is crushed. Clear it from next door first.";
                case "NOT_DENIED": return "That room is not crushed.";
                case "NOT_NEAR_DENIAL": return "Stand in a room next to the crushed one.";
                case "ALREADY_STUNNED": return "That tentacle is already stunned.";
                case "NOT_IN_PLAY": return "The head is not here yet.";
                case "ITEM_UNAVAILABLE": return "That flask is not there, or your bag is full.";
                case "SABOTAGE_UNAVAILABLE": return "You have nothing to sabotage.";
                case "SABOTAGE_USED": return "Your one sabotage is used.";
                case "NOT_NEAR_WINDOW": return "Stand at the window or the spine.";
                case "NO_LIGHT_TARGET": return "No other light is being held right now.";
                case "NOT_ENOUGH_PLAYERS": return "This haunt needs three players.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "UNKNOWN_TARGET":
                case "TARGET_DEAD": return "That target is gone.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Wait a second before doing that again.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "SIDESTEP_TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "NOT_HOST": return "Only the host can do that.";
                case "NOT_STARTED": return "The host has not begun yet.";
                case "HAUNT_OVER": return "The haunt is over.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "Get within one room of them first.";
                case "UNKNOWN_NODE":
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "UNKNOWN_COMMAND":
                case "BAD_COMMAND":
                case "INVALID_COMMAND": return "The host rejected that command.";
                default: return null;
            }
        }

        /// <summary>A host answer that says the hold is gone: the phone drops its hold UI and sends nothing more for it.</summary>
        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED";

        /// <summary>
        /// Host cues from consecutive own-seat snapshots. Public facts only: nothing about this seat's role. A cue needs the same
        /// seat and stop generation; only the terminal verdict may cross a phase.
        /// </summary>
        public static void Cues(KrakenArView previous, KrakenArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsKraken || !next.IsKraken ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE KRAKEN IS BANISHED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE KRAKEN WINS · " + FailureText(next.outcome));
                return;
            }

            if (!previous.present && next.present) cues.Add("The head comes up at the window");
            if (previous.deniedNode == null && next.deniedNode != null) cues.Add(NodeLabel(next.deniedNode) + " is crushed · clear it");
            if (previous.deniedNode != null && next.deniedNode == null) cues.Add(NodeLabel(previous.deniedNode) + " is clear");
            if (next.hits > previous.hits) cues.Add($"Water lands ({next.hits}/{next.hitsNeeded})");
            if (next.burns > previous.burns) cues.Add($"BURNED BACK ({next.burns}/{next.burnsRequired})");
            if (previous.bossState == "UP" && next.bossState == "WITHDRAWN") cues.Add("The head sinks");
            if (next.recoveries > previous.recoveries) cues.Add($"The head recovers ({next.recoveries}/{next.maxRecoveries})");
            if (previous.gutteredId == null && next.gutteredId != null)
                cues.Add(ShortLabel(next.NameOf(next.gutteredId)) + "'s light dims");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, KrakenArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static void AddStrings(List<string> into, JToken token)
        {
            if (token is JArray array)
                foreach (var item in array)
                {
                    string value = Str(item);
                    if (!string.IsNullOrEmpty(value)) into.Add(value);
                }
        }

        private static string Str(JToken token) => token?.Type == JTokenType.String ? token.Value<string>() : null;
        private static string Str(JObject obj, string key) => Str(obj?[key]);
        private static bool Bool(JObject obj, string key) =>
            obj?[key]?.Type == JTokenType.Boolean && obj[key].Value<bool>();
        private static int Int(JObject obj, string key, int fallback = 0)
        {
            var token = obj?[key];
            return token?.Type == JTokenType.Integer && int.TryParse(token.ToString(), out int value) ? value : fallback;
        }
    }

    /// <summary>Owns a single pressed tap and matches the authoritative view it was shown against.</summary>
    public sealed class KrakenTapPress
    {
        private KrakenCommand command;
        private KrakenArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, KrakenArView view, KrakenCommand shown, KrakenCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, KrakenArView view, KrakenCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public KrakenCommand Release(int pointer, int join, KrakenArView view, KrakenCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            KrakenCommand result = command;
            Reset();
            return result;
        }

        public void Reset()
        {
            command = default;
            pressedView = null;
        }
    }

    /// <summary>
    /// The pressed hold (light or burn). The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish goes out only
    /// once the host's own clock allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class KrakenHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private KrakenCommand retryBegin;
        private KrakenCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(KrakenCommand command, KrakenArView view, float now)
        {
            kind = KrakenArLogic.HoldKind(command.action);
            begin = command;
            retryBegin = default;
            node = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            channel = null;
            released = frozen = interrupted = false;
            deadline = now + 2.5f;
            nextAck = now;
            nextFinish = now;
        }

        public void Reset()
        {
            kind = null;
            channel = null;
            retryBegin = default;
        }

        public void Release() { released = true; }

        public void RejectBegin(string code)
        {
            if (code == "HOST_PAUSED" && Active)
            {
                frozen = true;
                retryBegin = begin;
            }
            else Reset();
        }

        public KrakenCommand Step(KrakenArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsKraken || generation != view.generation || phase != view.phase)
            {
                Reset();
                return default;
            }

            // A host freeze stops the lease clock, even when it arrives before the begin response.
            bool paused = view.hostPaused || hostPaused;
            if (released && (paused || frozen)) interrupted = true;
            if (frozen && !paused)
            {
                deadline = now + 2.5f;
                nextAck = now;
            }
            frozen = paused;
            if ((!frozen && gated) || !view.able || view.nodeId != node) interrupted = true;
            bool matching = !string.IsNullOrEmpty(view.holdId) && view.holdKind == kind && view.holdNode == node;
            if (channel == null)
            {
                if (!matching)
                {
                    if ((!frozen && now >= deadline) || !string.IsNullOrEmpty(view.holdId))
                    {
                        Reset();
                        return default;
                    }
                    if (!frozen && visible && retryBegin.action != KrakenAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(KrakenArLogic.Hold(view, gated)))
                            return retry;
                        Reset();
                    }
                    return default;
                }
                channel = view.holdId;
                retryBegin = default;
            }

            if (!matching || view.holdId != channel)
            {
                Reset();
                return default;
            }

            if (frozen) return default;
            if (released || interrupted)
            {
                // Letting go after the host says it is done still finishes; any earlier release or interruption cancels.
                KrakenCommand done = !interrupted ? KrakenArLogic.Finish(view) : default;
                var end = done.action != KrakenAction.None ? done : new KrakenCommand(KrakenAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + KrakenArLogic.AckSeconds;
                return new KrakenCommand(KrakenAction.HoldAck, channel);
            }

            KrakenCommand finish = KrakenArLogic.Finish(view);
            if (finish.action == KrakenAction.None || now < nextFinish) return default;
            nextFinish = now + KrakenArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class KrakenArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly KrakenTapPress press = new KrakenTapPress();
            public KrakenCommand shown;
            public Func<KrakenCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 472;

        private readonly KrakenHoldPress hold = new KrakenHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button holdButton, roleButton;
        private Text roleText;
        private float roleUntil; // the private panel is open while unscaledTime < roleUntil
        private string chosenLight;
        private string sabotageCommandId;
        private string privateFeedback;
        private Tap rescue, strikeBoss, strikeTip, dodge, water, pickup, nextLight, dim;
        private Tap[] taps = new Tap[0];
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly TextMesh[] markers = new TextMesh[3]; // the head, the crushed room and the water at hall

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public bool IsRoleShowing => Time.unscaledTime < roleUntil;
        public KrakenArView CurrentView { get; private set; } = new KrakenArView();

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ResetPresenter();
            Unwire();
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Wire();
        }

        public void SetUiVisible(bool visible)
        {
            uiAllowed = visible;
            if (visible) return;
            Disarm();
            HideRole();
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("KrakenHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Kraken Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.KrakenHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.KrakenRescueBand, 0.5f,
                () => KrakenArLogic.Rescue(CurrentView, TapGated));
            strikeBoss = BindTap("Strike head", font, HauntArHudBands.KrakenBossBand, 1f,
                () => KrakenArLogic.Strike(CurrentView, TapGated, true));
            strikeTip = BindTap("Strike tentacle", font, HauntArHudBands.KrakenStrikeBand, 1f,
                () => KrakenArLogic.Strike(CurrentView, TapGated, false));
            dodge = BindTap("Sidestep", font, HauntArHudBands.KrakenDodgeBand, 0.5f,
                () => KrakenArLogic.Dodge(CurrentView, TapGated));
            water = BindTap("Throw water", font, HauntArHudBands.KrakenWaterBand, 0.5f,
                () => KrakenArLogic.Water(CurrentView, TapGated));
            pickup = BindTap("Take water", font, HauntArHudBands.KrakenPickupBand, 0.5f,
                () => KrakenArLogic.Pickup(CurrentView, TapGated));
            dim = BindTap("Dim light", font, HauntArHudBands.KrakenDimBand, 1f,
                () => IsRoleShowing ? KrakenArLogic.Sabotage(CurrentView, TapGated) : default);
            taps = new[] { rescue, strikeBoss, strikeTip, dodge, water, pickup, dim };

            // Choosing which light sends nothing, so it is a plain button. So is the role toggle: every seat has the same one.
            nextLight = new Tap { button = Button("Next light", font, HauntArHudBands.KrakenNextBand) };
            nextLight.button.onClick.AddListener(() =>
            {
                chosenLight = KrakenArLogic.NextTarget(CurrentView);
                KrakenArLogic.Choose(CurrentView, chosenLight);
            });
            roleButton = Button("My role", font, HauntArHudBands.KrakenRoleBand);
            roleButton.onClick.AddListener(ToggleRole);
            var strip = HauntArHudBands.KrakenRoleTextBand;
            roleText = B4Ui.MakeText(canvas.transform, "Kraken Role", "", 20, font, TextAnchor.MiddleCenter, new Color(0.8f, 0.8f, 0.8f));
            B4Ui.Anchor(roleText.rectTransform, strip.xMin, strip.yMin, strip.xMax, strip.yMax);
            roleText.raycastTarget = false;
            roleText.supportRichText = false;
            roleText.resizeTextForBestFit = true;
            roleText.resizeTextMinSize = 12;
            roleText.resizeTextMaxSize = 20;
            HideRole();
        }

        private void ToggleRole()
        {
            if (IsRoleShowing || InputGated || hold.Active || !CurrentView.Seated) HideRole();
            else roleUntil = Time.unscaledTime + 6f;
        }

        private void HideRole()
        {
            roleUntil = 0;
            privateFeedback = null;
            if (roleText != null) { roleText.text = ""; roleText.enabled = false; }
            if (dim != null) dim.button.gameObject.SetActive(false);
            if (nextLight != null) nextLight.button.gameObject.SetActive(false);
        }

        private void OnApplicationPause(bool paused)
        {
            if (paused) HideRole();
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<KrakenCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                KrakenCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, KrakenCommand command)
        {
            if (Send(command)) tap.readyAt = Time.unscaledTime + tap.cooldown;
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.2f, 0.12f, 0.06f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
            var text = button.GetComponentInChildren<Text>(true);
            text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = 24;
            return button;
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
        }

        private void OnDisable()
        {
            ResetPresenter();
            Unwire();
        }

        private void Wire()
        {
            if (wired) return;
            wired = true;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.LinkStateChanged += OnLink;
                client.ActionsPausedChanged += OnPause;
                client.ServerErrorWithCommand += OnError;
                if (client.IsCurrentSession(client.View)) OnSnapshot(client.View);
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash += OnSlash;
        }

        private void Unwire()
        {
            if (!wired) return;
            wired = false;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.LinkStateChanged -= OnLink;
                client.ActionsPausedChanged -= OnPause;
                client.ServerErrorWithCommand -= OnError;
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash -= OnSlash;
        }

        private bool CurrentSeat => client != null && client.IsCurrentSession(client.View) &&
            joinGeneration == client.JoinGeneration && CurrentView.playerId == client.PlayerId &&
            CurrentView.generation == client.StopGeneration;
        private bool LocalizationLost => !RoomLocationPoseSource.MatchesFrame(tracker, client) ||
            KrakenArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = KrakenArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            KrakenArLogic.Choose(next, chosenLight);
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsKraken || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
                HideRole();
            }

            cueScratch.Clear();
            KrakenArLogic.Cues(CurrentView, next, cueScratch);
            if (KrakenArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingFromHead ? "The head rears back at you" : "A tentacle coils at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            foreach (var tap in taps) tap.press.Revalidate(joinGeneration, next, tap.current());
            StepHold();
        }

        private void ShowCue(string text)
        {
            cue = text;
            cueUntil = Time.unscaledTime + 3.5f;
        }

        private void OnLink(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ResetPresenter();
        }

        private void OnPause(bool paused, string reason)
        {
            if (!paused) return;
            Disarm();
            HideRole();
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsKraken) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (KrakenArLogic.DropsHold(code)) hold.Reset();
            string text = KrakenArLogic.ErrorText(code);
            if (text == null) return;
            // A refused sabotage would name the traitor on the banner: it stays inside the panel.
            if (sabotageCommandId != null && commandId == sabotageCommandId)
            {
                if (IsRoleShowing) privateFeedback = text;
                return;
            }
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm()
        {
            foreach (var tap in taps) tap.press.Reset();
        }

        private void ResetPresenter()
        {
            Disarm();
            ReleaseHold();
            hold.Reset();
            beginCommandId = null;
            awaitingBeginSnapshot = false;
            joinGeneration = -1;
            chosenLight = sabotageCommandId = null;
            HideRole();
            CurrentView = new KrakenArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            foreach (var tap in taps) tap.readyAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void PressHold()
        {
            if (hold.Active) return;
            KrakenCommand command = KrakenArLogic.Hold(CurrentView, InputGated);
            if (Send(command, id => beginCommandId = id))
            {
                HideRole();
                hold.Begin(command, CurrentView, Time.unscaledTime);
            }
        }

        private void ReleaseHold()
        {
            hold.Release();
            StepHold();
        }

        private void StepHold()
        {
            if (!hold.Active || awaitingBeginSnapshot) return;
            if (!CurrentSeat || client.Stopped) { hold.Reset(); return; }
            KrakenCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (KrakenArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(KrakenCommand command, Action<string> captureCommandId = null)
        {
            JObject wire = command.ToWire();
            if (wire == null || !CurrentSeat) return false;
            if (command.action == KrakenAction.Sabotage) privateFeedback = null;
            string type = (string)wire["type"];
            wire.Remove("type");
            return client.TrySend(type, out _, frame =>
            {
                foreach (JProperty field in wire.Properties()) frame[field.Name] = field.Value.DeepClone();
                captureCommandId?.Invoke((string)frame["commandId"]);
                if (command.action == KrakenAction.Sabotage) sabotageCommandId = (string)frame["commandId"];
            });
        }

        // The slash strikes a tentacle first: they are what reaches the thrower.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeTip == null) return;
            var tap = strikeTip.current().action != KrakenAction.None ? strikeTip : strikeBoss;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsKraken && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = KrakenArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : KrakenArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            if (gated || busy || !view.Seated) HideRole();
            bool role = IsRoleShowing;
            string holdLabel = KrakenArLogic.HoldLabel(view, gated || busy, out bool holdEnabled);
            if (busy)
            {
                holdLabel = view.holdId == null ? "Starting…" :
                    view.holdKind == KrakenArLogic.LightKind ? "Lighting · keep holding" :
                    $"Clearing · {KrakenArLogic.Seconds(view.holdRemainingMs)}s";
                holdEnabled = true;
            }
            // While the panel is open it owns the grid.
            SetButton(holdButton, role ? null : holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == KrakenAction.None || (role && tap != dim) ? null :
                    tap == rescue ? (tap.shown.action == KrakenAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBoss ? "Strike head" : tap == strikeTip ? "Strike tentacle" :
                    tap == dodge ? "Sidestep now" : tap == pickup ? "Take water" :
                    tap == dim ? "Dim " + view.NameOf(tap.shown.id) + "'s light" :
                    tap.shown.action == KrakenAction.ThrowWater ? "Throw water" : "Drop water";
                SetButton(tap.button, label, true);
            }
            SetButton(nextLight.button, role && !busy && !gated && view.sabotageReady && view.lightTargets.Count > 1 ? "Next light" : null, true);
            SetButton(roleButton, view.Seated && !busy && !gated ? (role ? "Hide" : "My role") : null, true);
            roleText.enabled = role;
            string secret = !role ? "" : KrakenArLogic.RoleText(view) + (privateFeedback != null ? "\n" + privateFeedback : "");
            if (roleText.text != secret) roleText.text = secret;
        }

        private static void SetButton(Button button, string label, bool enabled)
        {
            button.gameObject.SetActive(label != null);
            button.interactable = enabled;
            if (label == null) return;
            var text = button.GetComponentInChildren<Text>(true);
            if (text.text != label) text.text = label;
        }

        private void LateUpdate()
        {
            var view = CurrentView;
            var room = tracker != null ? tracker.GameLocation : null;
            var package = poseSource != null ? poseSource.ActivePackage : null;
            Camera camera = tracker != null && tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            if (!IsShowing || InputGated || !view.Play || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            SetMarker(0, view.present ? KrakenArLogic.WindowNode : null, view.HeadUp ? "THE HEAD" : "Head sunk", camera, 1.6f);
            MonsterBody.Under(markers[0], "kraken", "THE HEAD", 1.6f, camera);
            SetMarker(1, view.deniedNode, "Crushed · clear it", camera, 1.0f);
            SetMarker(2, view.hallFlasks > 0 ? "hall" : null, "Water", camera, 0.6f);
        }

        private void SetMarker(int index, string nodeId, string label, Camera camera, float height)
        {
            if (nodeId == null || label == null || !TryLocate(nodeId, out Vector3 position))
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Kraken Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(0.5f, 1f, 0.7f) : new Color(0.4f, 0.85f, 1f);
                markers[index] = marker;
            }
            var text = markers[index];
            text.gameObject.SetActive(true);
            if (text.text != label) text.text = label;
            text.transform.SetPositionAndRotation(position + Vector3.up * height, camera.transform.rotation);
            Things.Under(text, position);
        }

        private bool TryLocate(string id, out Vector3 position)
        {
            var package = poseSource.ActivePackage;
            var room = tracker.GameLocation;
            foreach (var node in package.nodeBindings)
            {
                if (node == null || node.nodeId != id) continue;
                return room.TryRoomToWorldPosition(node.GetUnityRoomPosition(package, tracker.LastFrameConvention), out position);
            }
            position = default;
            return false;
        }

        private void HideMarkers()
        {
            foreach (var marker in markers)
                if (marker != null) marker.gameObject.SetActive(false);
        }
    }
}
