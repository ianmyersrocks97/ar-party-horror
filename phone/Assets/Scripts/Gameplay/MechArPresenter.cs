using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H10-03 Heavy Combat Mech (scenario finale:H10-03) phone verbs. The engine reads no motion and has no items. begin, start,
    /// skipBreather, resume, ALL-STOP, move and trackingState belong to the shared controls and the client.
    /// </summary>
    public enum MechAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, Sabotage, BeginWatch, BeginCore, FinishCore, BeginDefuse, FinishDefuse,
        HoldAck, Cancel,
    }

    /// <summary>One phone verb. <c>id</c> is the target, channel or sabotage kind.</summary>
    public readonly struct MechCommand
    {
        public readonly MechAction action;
        public readonly string id;

        public MechCommand(MechAction action, string id = null)
        {
            this.action = action;
            this.id = id;
        }

        public bool Matches(MechCommand other) => action != MechAction.None && action == other.action && id == other.id;

        public JObject ToWire()
        {
            if (action == MechAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = null;
            switch (action)
            {
                case MechAction.Strike:
                case MechAction.Revive:
                case MechAction.BeginWatch: key = "targetId"; break;
                case MechAction.Sabotage: key = "kind"; break;
                case MechAction.BeginDefuse: key = string.IsNullOrEmpty(id) ? null : "watchTargetId"; break;
                case MechAction.FinishCore:
                case MechAction.FinishDefuse:
                case MechAction.HoldAck:
                case MechAction.Cancel: key = "channelId"; break;
            }
            if (key == null) return wire; // sidestep, cancelRevive, beginCore and a plain beginDefuse take no field
            if (string.IsNullOrWhiteSpace(id)) return null;
            wire[key] = id;
            return wire;
        }
    }

    public sealed class MechArView
    {
        public bool IsMech { get; internal set; }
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
        public int minPlayers = 4;
        public int roundRemainingMs = -1;
        public string outcome;

        public bool present;
        public string mechNode;
        public bool fallen;
        public bool disabled;
        public bool armored;
        public int bossHp;
        public int bossMaxHp;
        public string strikerId;
        public int fallMs;
        public int ventInMs = -1;
        public int ventMs;
        public int words;
        public int wordsTotal = 3;
        public int recoveries;
        public int maxRecoveries = 3;
        public string tellCode;
        public string tellTarget;
        public int tellMs;

        public bool coreRemoved;
        public bool coreActive;
        public string corePuller;
        public int coreProgressMs;
        public int coreDurationMs = 3000;
        public bool watchLive;
        public int anchorHolders;

        // Public: the traitor is named only once exposed or fled, and in the end debrief.
        public bool traitorExposed;
        public string exposedId;
        public bool traitorFled;
        public string debriefTraitorId;

        // PRIVATE to this seat (you.traitor). Only the role panel the holder opens may show it.
        public bool isTraitor;
        public int sabotageLeft;
        public bool selfExposed;

        /// <summary>The chosen player to watch; the presenter may replace it with another candidate.</summary>
        public string watchTarget;
        public readonly List<string> watchCandidates = new List<string>();
        public string strikeDrone;
        public bool canStrikeMech;
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingFromMech;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Seated => Play || phase == "PREP" || phase == "BREATHER_1" || phase == "BREATHER_2";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class MechArLogic
    {
        public const string ScenarioId = "finale:H10-03";
        public const float AckSeconds = 0.5f;
        public const string WatchKind = "mech-watch";
        public const string CoreKind = "mech-core";
        public const string DefuseKind = "mech-defuse";
        public const string BossId = "mech";
        public const string CoreNode = "mouth";
        public const string SpineNode = "spine";
        public const int SidestepWindowMs = 500;

        public static MechArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new MechArView();
            return Parse(snapshot);
        }

        public static MechArView Parse(JObject snapshot)
        {
            var view = new MechArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsMech = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var mech = haunt?["mech"] as JObject;
            var core = haunt?["core"] as JObject;
            var tell = mech?["tell"] as JObject;
            var traitor = haunt?["traitor"] as JObject;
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
            if (self?["traitor"] is JObject own)
            {
                view.isTraitor = true;
                view.sabotageLeft = Int(own, "sabotageLeft");
                view.selfExposed = Bool(own, "exposed");
            }

            view.partyN = Int(haunt, "partyN");
            view.minPlayers = Math.Max(1, Int(haunt, "minPlayers", 4));
            view.roundRemainingMs = Int(haunt, "roundRemainingMs", -1);
            view.present = Bool(mech, "present");
            view.mechNode = Str(mech, "nodeId");
            view.fallen = Bool(mech, "fallen");
            view.disabled = Bool(mech, "disabled");
            view.armored = Bool(mech, "armored");
            view.bossHp = Int(mech, "hp");
            view.bossMaxHp = Int(mech, "maxHp");
            view.strikerId = Str(mech, "strikerId");
            view.fallMs = Int(mech, "suppressionRemainingMs");
            view.ventInMs = Int(mech, "ventInMs", -1);
            view.ventMs = Int(mech, "ventRemainingMs");
            view.words = Int(mech, "wordsRemoved");
            view.wordsTotal = Math.Max(1, Int(mech, "wordsTotal", 3));
            view.recoveries = Int(mech, "recoveries");
            view.maxRecoveries = Math.Max(1, Int(mech, "maxRecoveries", 3));
            view.outcome = Str(mech, "outcome");
            view.tellCode = Str(tell, "code");
            view.tellTarget = Str(tell, "targetId");
            view.tellMs = Int(tell, "hitInMs");
            view.coreRemoved = Bool(core, "removed");
            view.coreActive = Bool(core, "active");
            view.corePuller = Str(core, "pullerId");
            view.coreProgressMs = Int(core, "progressMs");
            view.coreDurationMs = Math.Max(1, Int(core, "durationMs", 3000));
            view.watchLive = Bool(core, "watchLive");
            view.anchorHolders = ((haunt?["defuse"] as JObject)?["holders"] as JArray)?.Count ?? 0;
            view.traitorExposed = Bool(traitor, "exposed");
            view.exposedId = Str(traitor, "exposedId");
            view.traitorFled = Bool(traitor, "fled");
            view.debriefTraitorId = Str(haunt?["debrief"] as JObject, "traitorId");

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));

            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                    if (view.strikeDrone == null && near.Contains(Str(enemy, "nodeId"))) view.strikeDrone = Str(enemy, "id");
            view.canStrikeMech = view.phase == "R3" && view.present && !view.armored && !view.fallen && !view.disabled &&
                !view.coreRemoved && near.Contains(view.mechNode);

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
                        view.incomingFromMech = Str(attack, "sourceId") == BossId;
                    }
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var rescuing = new HashSet<string>(StringComparer.Ordinal);
            if (self?["revive"] is JObject mine && !string.IsNullOrEmpty(Str(mine, "targetId")))
            {
                view.reviving = true;
                view.activeReviveTarget = Str(mine, "targetId");
                view.reviveRemainingMs = Int(mine, "remainingMs");
            }
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>()) rescuing.Add(Str(revive, "targetId"));

            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (Bool(player, "downed")) view.downedIds.Add(id);
                    if (id == view.playerId || !Bool(player, "connected") || !near.Contains(Str(player, "nodeId"))) continue;
                    if (!Bool(player, "downed")) view.watchCandidates.Add(id);
                    else if (view.reviveTarget == null && !rescuing.Contains(id)) view.reviveTarget = id;
                }
            // Default to whoever is pulling the core, else the first player in reach.
            view.watchTarget = view.watchCandidates.Contains(view.corePuller) ? view.corePuller :
                view.watchCandidates.Count > 0 ? view.watchCandidates[0] : null;
            return view;
        }

        /// <summary>Keeps the holder's chosen watch target while that player stays in reach.</summary>
        public static void Choose(MechArView view, string chosen)
        {
            if (chosen != null && view.watchCandidates.Contains(chosen)) view.watchTarget = chosen;
        }

        public static string NextTarget(MechArView view) => view.watchCandidates.Count == 0 ? null :
            view.watchCandidates[(view.watchCandidates.IndexOf(view.watchTarget) + 1) % view.watchCandidates.Count];

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(MechArView view, bool gated) =>
            view.IsMech && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(MechArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        /// <summary>The one hold button: pull the core at mouth; watch, or hold the anchor, at spine.</summary>
        public static MechCommand Hold(MechArView view, bool gated)
        {
            if (!Idle(view, gated) || view.phase != "R3") return default;
            if (view.nodeId == CoreNode)
                return view.fallen && !view.coreRemoved && view.strikerId != view.playerId && view.watchLive &&
                    view.fallMs > view.coreDurationMs ? new MechCommand(MechAction.BeginCore) : default;
            if (view.nodeId != SpineNode) return default;
            if (view.coreRemoved) return new MechCommand(MechAction.BeginDefuse, view.watchTarget);
            return view.present && view.watchTarget != null && !(view.fallen && view.strikerId == view.playerId)
                ? new MechCommand(MechAction.BeginWatch, view.watchTarget) : default;
        }

        public static string HoldLabel(MechArView view, bool gated, out bool enabled)
        {
            var command = Hold(view, gated);
            enabled = command.action != MechAction.None;
            if (command.action == MechAction.BeginCore) return "Hold to pull core word";
            if (command.action == MechAction.BeginWatch) return "Hold to watch " + view.NameOf(command.id);
            if (command.action == MechAction.BeginDefuse)
                return command.id == null ? "Hold the anchor" : "Hold anchor · watching " + view.NameOf(command.id);
            if (!Idle(view, gated) || view.phase != "R3" || view.coreRemoved) return null;
            if (view.nodeId == CoreNode)
                return !view.fallen ? "Core: knock it down first" :
                    view.strikerId == view.playerId ? "You struck last: another pulls" :
                    !view.watchLive ? "Core: needs a watcher" : "Window too short";
            if (view.nodeId != SpineNode || !view.present) return null;
            return view.fallen && view.strikerId == view.playerId ? "You struck last: cannot watch" : "No one in reach to watch";
        }

        public static MechCommand Strike(MechArView view, bool gated, bool mech)
        {
            if (!Idle(view, gated)) return default;
            if (mech) return view.canStrikeMech ? new MechCommand(MechAction.Strike, BossId) : default;
            return view.strikeDrone != null ? new MechCommand(MechAction.Strike, view.strikeDrone) : default;
        }

        public static MechCommand Dodge(MechArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new MechCommand(MechAction.Sidestep) : default;

        public static MechCommand Rescue(MechArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new MechCommand(MechAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new MechCommand(MechAction.Revive, view.reviveTarget) : default;
        }

        /// <summary>PRIVATE. Offered only inside the opened role panel; the host alone decides whether it lands.</summary>
        public static MechCommand Sabotage(MechArView view, bool gated, string kind) =>
            Idle(view, gated) && view.phase == "R3" && view.isTraitor && view.sabotageLeft > 0 && !view.selfExposed
                ? new MechCommand(MechAction.Sabotage, kind) : default;

        /// <summary>PRIVATE. The text of the role panel; never used by the status banner or cues.</summary>
        public static string RoleText(MechArView view)
        {
            if (!view.isTraitor)
                return "You are CREW. One player is a traitor. Watch anyone you doubt while they are near you.";
            if (view.selfExposed) return "You are the TRAITOR and you are exposed.";
            if (view.sabotageLeft <= 0) return "You are the TRAITOR. Your one sabotage is used.";
            return "You are the TRAITOR. Once, in stage 3, cut a core pull or reset the anchor. Be within one room of it. " +
                "Sabotage while watched exposes you.";
        }

        internal static string HoldKind(MechAction begin) => begin == MechAction.BeginWatch ? WatchKind :
            begin == MechAction.BeginCore ? CoreKind : begin == MechAction.BeginDefuse ? DefuseKind : null;

        /// <summary>Only after the host's own clock has run out. A watch has no finish: it lasts as long as it is held.</summary>
        public static MechCommand Finish(MechArView view)
        {
            if (!CanAct(view, false) || view.holdRemainingMs != 0 || string.IsNullOrEmpty(view.holdId)) return default;
            if (view.holdKind == CoreKind) return new MechCommand(MechAction.FinishCore, view.holdId);
            return view.holdKind == DefuseKind ? new MechCommand(MechAction.FinishDefuse, view.holdId) : default;
        }

        public static HudBand StatusBand(MechArView view, float safeTop, bool safety)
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
                case "MECH_RECOVERED_X3": return "the mech recovered three times";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        public static string Status(MechArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            string debrief = view.debriefTraitorId == null ? "" : "\nThe traitor was " + ShortLabel(view.NameOf(view.debriefTraitorId));
            if (view.phase == "COMPLETE") return "THE MECH IS DEFUSED" + debrief;
            if (view.phase == "FAILED") return "THE MECH WINS · " + FailureText(view.outcome) + debrief;
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: kill the drones · the mech arrives";
                if (view.phase == "BREATHER_2") return "Next: stun the mech together, watch, pull the core, hold the anchor";
                string head = "DEFUSE THE MECH";
                if (view.phase == "LOBBY" && view.partyN < view.minPlayers)
                    return head + $"\nNeeds {view.minPlayers} players. It cannot be played alone.";
                return head + "\nOne of you is a traitor. Tap My role where only you can see";
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the drones" :
                view.phase == "R2" ? "STAGE 2 · Kill the drones · the mech cannot be hurt yet" :
                $"STAGE 3 · Core words {view.words}/{view.wordsTotal} · Recoveries {view.recoveries}/{view.maxRecoveries}";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R3")
            {
                if (view.coreRemoved) status += $"\nHold the anchor together at {SpineNode} · {view.anchorHolders} holding";
                else if (view.fallen)
                    status += $"\nMECH DOWN {Seconds(view.fallMs)}s · watch at {SpineNode}, pull at {CoreNode}" +
                        (view.coreActive ? $" · {view.coreProgressMs * 100 / view.coreDurationMs}%" : "");
                else status += $"\nMech {view.bossHp}/{view.bossMaxHp} at {NodeLabel(view.mechNode)} · " +
                    (view.armored ? $"plating closed, vents in {Seconds(view.ventInMs)}s" :
                        $"plating open {Seconds(view.ventMs)}s, two players strike");
            }
            if (view.traitorExposed)
                status += view.traitorFled ? "\nThe traitor fled" : "\nTraitor exposed: " + ShortLabel(view.NameOf(view.exposedId));
            if (view.tellCode == "MECH_SLAM")
                status += $"\nMech slam at {(view.tellTarget == view.playerId ? "YOU" : ShortLabel(view.NameOf(view.tellTarget)))} in {Seconds(view.tellMs)}s";
            if (view.incomingMs >= 0)
            {
                string what = view.incomingFromMech ? "THE MECH SLAMS AT YOU" : "DRONE ATTACK";
                status += "\n" + what + (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            }
            if (view.holdKind == WatchKind) status += "\nWatching · keep your finger down";
            if (view.holdKind == CoreKind) status += "\nPulling the core · keep your finger down";
            if (view.holdKind == DefuseKind) status += "\nHolding the anchor · keep your finger down";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        /// <summary>The line shown for a host rejection. Sabotage refusals are shown only inside the role panel.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "SABOTAGE_UNAVAILABLE": return "You have nothing to sabotage.";
                case "NOTHING_TO_SABOTAGE": return "No one is holding that right now.";
                case "NOT_NEAR_SITE": return "Get within one room of it first.";
                case "IMPOSSIBLE_SOLO": return "This haunt cannot be played alone.";
                case "NOT_ENOUGH_PLAYERS": return "This haunt needs four players.";
                case "INVALID_TARGET": return "Pick another player to watch.";
                case "WATCH_NOT_NEEDED": return "Nothing is left to watch for.";
                case "WATCH_OUT_OF_RANGE": return "Watch someone within one room of you.";
                case "STRIKER_CANNOT_WATCH": return "You struck the last blow, so you cannot watch.";
                case "PULLER_SAME_AS_STRIKER": return "You struck the last blow. Another player pulls the core.";
                case "WATCH_REQUIRED": return "Someone must be watching first.";
                case "MECH_NOT_DOWN": return "Knock the mech down first.";
                case "MECH_DOWN": return "It is already down. Pull the core.";
                case "MECH_ARMORED": return "The plating is closed. Wait for it to vent.";
                case "MECH_INVULNERABLE": return "The mech cannot be hurt yet.";
                case "MECH_DISABLED": return "The mech is shut down. Hold the anchor.";
                case "NOT_IN_PLAY": return "The mech is not here yet.";
                case "CORE_ALREADY_REMOVED": return "The core words are already pulled.";
                case "CORE_NOT_REMOVED": return "Pull the core words first.";
                case "WINDOW_TOO_SHORT": return "Too little of the fall is left. Knock it down again.";
                case "WINDOW_CLOSED": return "It got back up.";
                case "DEFUSE_NEEDS_PARTY": return "Too few survivors to hold the anchor.";
                case "DEFUSE_INCOMPLETE": return "Nearly every survivor must hold the anchor together.";
                case "ALREADY_COMPLETED": return "The mech is already defused.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "UNKNOWN_TARGET":
                case "TARGET_DEAD": return "That target is gone.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "SIDESTEP_TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "NOT_HOST": return "Only the host can do that.";
                case "NOT_STARTED": return "The host has not begun yet.";
                case "HAUNT_OVER": return "The haunt is over.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "NOT_ABLE": return "You cannot act right now.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "You are in the wrong room for that.";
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
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED" || code == "WINDOW_CLOSED";

        /// <summary>
        /// Host cues from consecutive own-seat snapshots. Public facts only: nothing about this seat's role. A cue needs the same
        /// seat and stop generation; only the terminal verdict may cross a phase.
        /// </summary>
        public static void Cues(MechArView previous, MechArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsMech || !next.IsMech ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE MECH IS DEFUSED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE MECH WINS · " + FailureText(next.outcome));
                return;
            }

            if (!previous.present && next.present) cues.Add("The mech powers up");
            if (previous.armored && !next.armored && !next.fallen) cues.Add("Plating open · two players strike");
            if (!previous.fallen && next.fallen) cues.Add("THE MECH IS DOWN · watch, then pull");
            if (next.words > previous.words) cues.Add($"Core word pulled ({next.words}/{next.wordsTotal})");
            if (next.recoveries > previous.recoveries) cues.Add($"The mech stands up ({next.recoveries}/{next.maxRecoveries})");
            if (!previous.coreRemoved && next.coreRemoved) cues.Add("Core out · everyone to the anchor");
            if (!previous.traitorExposed && next.traitorExposed)
                cues.Add(next.traitorFled ? "The traitor fled" : "Traitor exposed: " + ShortLabel(next.NameOf(next.exposedId)));

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, MechArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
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
    public sealed class MechTapPress
    {
        private MechCommand command;
        private MechArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, MechArView view, MechCommand shown, MechCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, MechArView view, MechCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public MechCommand Release(int pointer, int join, MechArView view, MechCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            MechCommand result = command;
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
    public sealed class MechHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private MechCommand retryBegin;
        private MechCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(MechCommand command, MechArView view, float now)
        {
            kind = MechArLogic.HoldKind(command.action);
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

        public MechCommand Step(MechArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsMech || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != MechAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(MechArLogic.Hold(view, gated)))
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
                MechCommand done = !interrupted ? MechArLogic.Finish(view) : default;
                var end = done.action != MechAction.None ? done : new MechCommand(MechAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + MechArLogic.AckSeconds;
                return new MechCommand(MechAction.HoldAck, channel);
            }

            MechCommand finish = MechArLogic.Finish(view);
            if (finish.action == MechAction.None || now < nextFinish) return default;
            nextFinish = now + MechArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class MechArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly MechTapPress press = new MechTapPress();
            public MechCommand shown;
            public Func<MechCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 470;

        private readonly MechHoldPress hold = new MechHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button holdButton, roleButton;
        private Text roleText;
        private float roleUntil; // the private panel is open while unscaledTime < roleUntil
        private string chosenWatch;
        private string sabotageCommandId;
        private string privateFeedback;
        private Tap rescue, strikeBoss, strikeDrone, dodge, watch, cutCore, cutAnchor;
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
        private readonly TextMesh[] markers = new TextMesh[3]; // the mech, the core and the watch / anchor spot

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public bool IsRoleShowing => Time.unscaledTime < roleUntil;
        public MechArView CurrentView { get; private set; } = new MechArView();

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
            canvas = B4Ui.MakeCanvas("MechHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Mech Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.MechHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.MechRescueBand, 0.5f,
                () => MechArLogic.Rescue(CurrentView, TapGated));
            strikeBoss = BindTap("Strike mech", font, HauntArHudBands.MechBossBand, 1f,
                () => MechArLogic.Strike(CurrentView, TapGated, true));
            strikeDrone = BindTap("Strike drone", font, HauntArHudBands.MechStrikeBand, 1f,
                () => MechArLogic.Strike(CurrentView, TapGated, false));
            dodge = BindTap("Sidestep", font, HauntArHudBands.MechDodgeBand, 0.5f,
                () => MechArLogic.Dodge(CurrentView, TapGated));
            cutCore = BindTap("Cut core pull", font, HauntArHudBands.MechSabotageCoreBand, 1f,
                () => IsRoleShowing ? MechArLogic.Sabotage(CurrentView, TapGated, "core") : default);
            cutAnchor = BindTap("Reset anchor", font, HauntArHudBands.MechSabotageAnchorBand, 1f,
                () => IsRoleShowing ? MechArLogic.Sabotage(CurrentView, TapGated, "anchor") : default);
            taps = new[] { rescue, strikeBoss, strikeDrone, dodge, cutCore, cutAnchor };

            // Choosing who to watch sends nothing, so it is a plain button. So is the role toggle: every seat has the same one.
            watch = new Tap { button = Button("Next to watch", font, HauntArHudBands.MechWatchBand) };
            watch.button.onClick.AddListener(() =>
            {
                chosenWatch = MechArLogic.NextTarget(CurrentView);
                MechArLogic.Choose(CurrentView, chosenWatch);
            });
            roleButton = Button("My role", font, HauntArHudBands.MechRoleBand);
            roleButton.onClick.AddListener(ToggleRole);
            var strip = HauntArHudBands.MechRoleTextBand;
            roleText = B4Ui.MakeText(canvas.transform, "Mech Role", "", 20, font, TextAnchor.MiddleCenter, new Color(0.8f, 0.8f, 0.8f));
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
            if (cutCore != null) cutCore.button.gameObject.SetActive(false);
            if (cutAnchor != null) cutAnchor.button.gameObject.SetActive(false);
        }

        private void OnApplicationPause(bool paused)
        {
            if (paused) HideRole();
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<MechCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                MechCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, MechCommand command)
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
            MechArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = MechArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            MechArLogic.Choose(next, chosenWatch);
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsMech || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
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
            MechArLogic.Cues(CurrentView, next, cueScratch);
            if (MechArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingFromMech ? "The mech winds up at you" : "A drone winds up at you");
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
            if (!CurrentView.IsMech) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (MechArLogic.DropsHold(code)) hold.Reset();
            string text = MechArLogic.ErrorText(code);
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
            chosenWatch = sabotageCommandId = null;
            HideRole();
            CurrentView = new MechArView();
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
            MechCommand command = MechArLogic.Hold(CurrentView, InputGated);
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
            MechCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (MechArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(MechCommand command, Action<string> captureCommandId = null)
        {
            JObject wire = command.ToWire();
            if (wire == null || !CurrentSeat) return false;
            if (command.action == MechAction.Sabotage) privateFeedback = null;
            string type = (string)wire["type"];
            wire.Remove("type");
            return client.TrySend(type, out _, frame =>
            {
                foreach (JProperty field in wire.Properties()) frame[field.Name] = field.Value.DeepClone();
                captureCommandId?.Invoke((string)frame["commandId"]);
                if (command.action == MechAction.Sabotage) sabotageCommandId = (string)frame["commandId"];
            });
        }

        // The slash strikes a drone first: they are what reaches the holders.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeDrone == null) return;
            var tap = strikeDrone.current().action != MechAction.None ? strikeDrone : strikeBoss;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsMech && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = MechArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : MechArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            if (gated || busy || !view.Seated) HideRole();
            bool role = IsRoleShowing;
            string holdLabel = MechArLogic.HoldLabel(view, gated || busy, out bool holdEnabled);
            if (busy)
            {
                holdLabel = view.holdId == null ? "Starting…" :
                    view.holdKind == MechArLogic.WatchKind ? "Watching" :
                    $"Holding · {MechArLogic.Seconds(view.holdRemainingMs)}s";
                holdEnabled = true;
            }
            // While the panel is open it owns the grid.
            SetButton(holdButton, role ? null : holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == MechAction.None || (role && tap != cutCore && tap != cutAnchor) ? null :
                    tap == rescue ? (tap.shown.action == MechAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBoss ? "Strike mech" : tap == strikeDrone ? "Strike drone" :
                    tap == dodge ? "Sidestep now" : tap == cutCore ? "Cut core pull" : "Reset anchor";
                SetButton(tap.button, label, true);
            }
            SetButton(watch.button, !role && !busy && !gated && view.phase == "R3" && view.nodeId == MechArLogic.SpineNode &&
                view.watchCandidates.Count > 1 ? "Next to watch" : null, true);
            SetButton(roleButton, view.Seated && !busy && !gated ? (role ? "Hide" : "My role") : null, true);
            roleText.enabled = role;
            string secret = !role ? "" : MechArLogic.RoleText(view) + (privateFeedback != null ? "\n" + privateFeedback : "");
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

            SetMarker(0, view.present ? view.mechNode : null,
                view.fallen ? "MECH DOWN" : view.disabled ? "Mech (dead)" : view.armored ? "MECH (plated)" : "MECH", camera, 1.6f);
            bool finale = view.phase == "R3";
            SetMarker(1, finale && !view.coreRemoved ? MechArLogic.CoreNode : null, "Core", camera, 1.0f);
            SetMarker(2, finale ? MechArLogic.SpineNode : null, view.coreRemoved ? "Anchor" : "Watch", camera, 1.0f);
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
                var marker = new GameObject("Mech Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(1f, 0.35f, 0.3f) : new Color(0.4f, 0.85f, 1f);
                markers[index] = marker;
            }
            var text = markers[index];
            text.gameObject.SetActive(true);
            if (text.text != label) text.text = label;
            text.transform.SetPositionAndRotation(position + Vector3.up * height, camera.transform.rotation);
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
