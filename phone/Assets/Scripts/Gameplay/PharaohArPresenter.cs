using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H8-02 Pharaoh ("Burn Together", scenario H8-02.pharaoh-burn) phone verbs. The engine reads no stillness, so there is no motion
    /// verb. begin, start, skipBreather, resume, ALL-STOP, move and trackingState belong to the shared controls and the client.
    /// </summary>
    public enum PharaohAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, PickupItem, DropItem,
        BeginLight, FinishLight, BeginBurn, FinishBurn, HoldAck, Cancel,
    }

    /// <summary>One phone verb. <c>id</c> is the target, item or channel.</summary>
    public readonly struct PharaohCommand
    {
        public readonly PharaohAction action;
        public readonly string id;

        public PharaohCommand(PharaohAction action, string id = null)
        {
            this.action = action;
            this.id = id;
        }

        public bool Matches(PharaohCommand other) => action != PharaohAction.None && action == other.action && id == other.id;

        public JObject ToWire()
        {
            if (action == PharaohAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = null;
            switch (action)
            {
                case PharaohAction.Strike:
                case PharaohAction.Revive: key = "targetId"; break;
                case PharaohAction.PickupItem:
                case PharaohAction.DropItem:
                case PharaohAction.BeginLight: key = "itemId"; break;
                case PharaohAction.FinishLight:
                case PharaohAction.FinishBurn:
                case PharaohAction.HoldAck:
                case PharaohAction.Cancel: key = "channelId"; break;
            }
            if (key == null) return wire; // sidestep, cancelRevive and beginBurn take no field
            if (string.IsNullOrWhiteSpace(id)) return null;
            wire[key] = id;
            return wire;
        }
    }

    public sealed class PharaohTorch
    {
        public string id;
        public bool lit;
        public int litMs;
    }

    public sealed class PharaohArView
    {
        public bool IsPharaoh { get; internal set; }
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

        public string soloNotice;
        public int roundRemainingMs = -1;
        public string pharaohNode = "mouth";
        public string brazierNode = "hall";
        public bool present;
        public bool shrouded;
        public bool staggered;
        public int bossHp;
        public int bossMaxHp;
        public int staggerMs;
        public int recoveries;
        public int maxRecoveries = 3;
        public int slain;
        public int needed;
        public bool torchLitThisRound;
        public int burners;
        public int burnersRequired = 3;
        public bool overlapActive;
        public int overlapMs;
        public int overlapDurationMs = 3000;
        public string outcome;

        public readonly List<PharaohTorch> torches = new List<PharaohTorch>();
        public readonly List<string> carriedIds = new List<string>();
        public readonly List<string> nearbyItems = new List<string>();
        public readonly List<KeyValuePair<string, int>> floorTorches = new List<KeyValuePair<string, int>>();
        public string strikeMummy;
        public bool canStrikePharaoh;
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingFromPharaoh;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Moving => Play || phase == "PREP" || phase == "BREATHER_1" || phase == "BREATHER_2";
        public bool HasLitTorch => torches.Exists(torch => torch.lit);
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class PharaohArLogic
    {
        public const string ScenarioId = "H8-02.pharaoh-burn";
        public const float AckSeconds = 0.5f;
        public const string LightKind = "pharaoh-light";
        public const string BurnKind = "pharaoh-burn";
        public const string BossId = "pharaoh";
        public const int SidestepWindowMs = 500;
        public const int BagSize = 2;

        public static PharaohArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new PharaohArView();
            return Parse(snapshot);
        }

        public static PharaohArView Parse(JObject snapshot)
        {
            var view = new PharaohArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsPharaoh = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var boss = haunt?["boss"] as JObject;
            var burn = haunt?["burn"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.hp = Int(self, "hp", -1);
            // Self-only channels: hold ids and the bag are on this seat's own view.
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            AddStrings(view.carriedIds, self?["inventory"]);
            AddStrings(view.nearbyItems, self?["nearbyItems"]);
            if (self?["torches"] is JArray torches)
                foreach (JObject torch in torches.Children<JObject>())
                    view.torches.Add(new PharaohTorch
                    {
                        id = Str(torch, "itemId"), lit = Bool(torch, "lit"), litMs = Int(torch, "litRemainingMs"),
                    });

            view.soloNotice = Str(haunt, "soloNotice");
            view.roundRemainingMs = Int(haunt, "roundRemainingMs", -1);
            view.pharaohNode = Str(haunt, "pharaohNode") ?? view.pharaohNode;
            view.brazierNode = Str(haunt, "brazierNode") ?? view.brazierNode;
            view.present = Bool(boss, "present");
            view.shrouded = Bool(boss, "shrouded");
            view.staggered = Bool(boss, "staggered");
            view.bossHp = Int(boss, "hp");
            view.bossMaxHp = Int(boss, "maxHp");
            view.staggerMs = Int(boss, "suppressionRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.maxRecoveries = Math.Max(1, Int(boss, "maxRecoveries", 3));
            view.outcome = Str(boss, "outcome");
            view.slain = Int(haunt?["procession"] as JObject, "slain");
            view.needed = Int(haunt?["procession"] as JObject, "needed");
            view.torchLitThisRound = Bool(haunt?["wave"] as JObject, "torchLit");
            view.burners = (burn?["burners"] as JArray)?.Count ?? 0;
            view.burnersRequired = Math.Max(1, Int(burn, "required", 3));
            view.overlapActive = Bool(burn, "overlapActive");
            view.overlapMs = Int(burn, "overlapMs");
            view.overlapDurationMs = Math.Max(1, Int(burn, "durationMs", 3000));
            if (haunt?["floorTorches"] is JArray floor)
                foreach (JObject row in floor.Children<JObject>())
                    if (!string.IsNullOrEmpty(Str(row, "nodeId")))
                        view.floorTorches.Add(new KeyValuePair<string, int>(Str(row, "nodeId"), Int(row, "count")));

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));

            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                    if (view.strikeMummy == null && near.Contains(Str(enemy, "nodeId"))) view.strikeMummy = Str(enemy, "id");
            view.canStrikePharaoh = view.present && !view.shrouded && !view.staggered && near.Contains(view.pharaohNode);

            if (haunt?["tells"] is JArray tells && !string.IsNullOrEmpty(view.playerId))
                foreach (JObject tell in tells.Children<JObject>())
                {
                    int remaining = Int(tell, "hitInMs", -1);
                    if (Str(tell, "targetId") != view.playerId || remaining < 0) continue;
                    string tellId = Str(tell, "id");
                    if (!string.IsNullOrEmpty(tellId)) view.incomingIds.Add(tellId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingFromPharaoh = Str(tell, "sourceId") == BossId;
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
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        Bool(player, "downed") && near.Contains(Str(player, "nodeId")) && !rescuing.Contains(id))
                        view.reviveTarget = id;
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        private static bool Free(PharaohArView view, bool gated) =>
            view.IsPharaoh && view.able && !view.hostPaused && !gated;

        public static bool CanAct(PharaohArView view, bool gated) => Free(view, gated) && view.Play;

        public static bool Idle(PharaohArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        /// <summary>The carried torch a brazier hold would light: an unlit one first, else the one closest to going out.</summary>
        public static PharaohTorch TorchToLight(PharaohArView view)
        {
            PharaohTorch best = null;
            foreach (var torch in view.torches)
                if (best == null || (best.lit && (!torch.lit || torch.litMs < best.litMs))) best = torch;
            return best;
        }

        /// <summary>The one hold button: light a torch at the brazier, or burn the staggered Pharaoh with a lit one.</summary>
        public static PharaohCommand Hold(PharaohArView view, bool gated)
        {
            if (!Idle(view, gated)) return default;
            if (view.nodeId == view.brazierNode && TorchToLight(view) is PharaohTorch torch)
                return new PharaohCommand(PharaohAction.BeginLight, torch.id);
            return view.phase == "R3" && view.staggered && view.nodeId == view.pharaohNode && view.HasLitTorch &&
                view.burners < view.burnersRequired ? new PharaohCommand(PharaohAction.BeginBurn) : default;
        }

        public static string HoldLabel(PharaohArView view, bool gated, out bool enabled)
        {
            var command = Hold(view, gated);
            enabled = command.action != PharaohAction.None;
            if (command.action == PharaohAction.BeginLight) return "Hold to light torch";
            if (command.action == PharaohAction.BeginBurn) return "Hold to BURN";
            if (!Idle(view, gated) || view.phase != "R3" || view.nodeId != view.pharaohNode) return null;
            if (!view.HasLitTorch) return "Burn needs a lit torch";
            if (!view.staggered) return "Burn: stagger him first";
            return view.burners >= view.burnersRequired ? "Three already burning" : null;
        }

        public static PharaohCommand Strike(PharaohArView view, bool gated, bool pharaoh)
        {
            if (!Idle(view, gated)) return default;
            if (pharaoh) return view.canStrikePharaoh ? new PharaohCommand(PharaohAction.Strike, BossId) : default;
            return view.strikeMummy != null ? new PharaohCommand(PharaohAction.Strike, view.strikeMummy) : default;
        }

        public static PharaohCommand Dodge(PharaohArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new PharaohCommand(PharaohAction.Sidestep) : default;

        public static PharaohCommand Rescue(PharaohArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new PharaohCommand(PharaohAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new PharaohCommand(PharaohAction.Revive, view.reviveTarget) : default;
        }

        private static bool Handling(PharaohArView view, bool gated) =>
            Free(view, gated) && view.Moving && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static PharaohCommand Pickup(PharaohArView view, bool gated) =>
            Handling(view, gated) && view.carriedIds.Count < BagSize && view.nearbyItems.Count > 0
                ? new PharaohCommand(PharaohAction.PickupItem, view.nearbyItems[0]) : default;

        /// <summary>Drops an unlit torch before a lit one.</summary>
        public static PharaohCommand Drop(PharaohArView view, bool gated)
        {
            if (!Handling(view, gated) || view.carriedIds.Count == 0) return default;
            var unlit = view.torches.Find(torch => !torch.lit);
            return new PharaohCommand(PharaohAction.DropItem, unlit != null ? unlit.id : view.carriedIds[0]);
        }

        internal static string HoldKind(PharaohAction begin) =>
            begin == PharaohAction.BeginLight ? LightKind : begin == PharaohAction.BeginBurn ? BurnKind : null;

        /// <summary>Only on the host's own clock: the light is done, or three burners have overlapped long enough.</summary>
        public static PharaohCommand Finish(PharaohArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId)) return default;
            if (view.holdKind == LightKind && view.holdRemainingMs == 0)
                return new PharaohCommand(PharaohAction.FinishLight, view.holdId);
            return view.holdKind == BurnKind && view.overlapActive && view.overlapMs >= view.overlapDurationMs
                ? new PharaohCommand(PharaohAction.FinishBurn, view.holdId) : default;
        }

        public static HudBand StatusBand(PharaohArView view, float safeTop, bool safety)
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
                case "PHARAOH_RECOVERED_X3": return "the Pharaoh recovered three times";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "fewer than three players are left";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        public static string Status(PharaohArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE PHARAOH BURNS";
            if (view.phase == "FAILED") return "THE PHARAOH RULES · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: kill the mummies and light a torch at the " + NodeLabel(view.brazierNode);
                if (view.phase == "BREATHER_2") return "Next: stagger the Pharaoh, then three burn him together";
                string head = "BURN TOGETHER";
                // The engine refuses solo and duo at begin, so say it in the lobby.
                if (view.soloNotice != null) return head + "\nNeeds 3 players. Solo and duo cannot win: three must burn him at once.";
                return head + "\nPick up a torch. Three lit torches must burn the Pharaoh at the same time";
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the mummies" :
                view.phase == "R2" ? "STAGE 2 · " + (view.torchLitThisRound ? "Torch lit · kill the mummies" :
                    "Kill the mummies and light a torch at the " + NodeLabel(view.brazierNode)) :
                "STAGE 3 · Recoveries " + view.recoveries + "/" + view.maxRecoveries;
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R3")
            {
                if (view.shrouded) status += $"\nPharaoh shrouded · mummies down {view.slain}/{view.needed}";
                else if (view.staggered)
                    status += $"\nSTAGGERED {Seconds(view.staggerMs)}s · burners {view.burners}/{view.burnersRequired} at {NodeLabel(view.pharaohNode)}" +
                        (view.overlapActive ? $" · {Math.Min(100, view.overlapMs * 100 / view.overlapDurationMs)}%" : "");
                else status += $"\nPharaoh {view.bossHp}/{view.bossMaxHp} · strike fast with fire to stagger him";
            }
            var lit = view.torches.FindAll(torch => torch.lit);
            if (view.torches.Count > 0)
                status += lit.Count == 0 ? "\nYour torch is unlit" :
                    "\nTorch burning " + string.Join(", ", lit.ConvertAll(torch => Seconds(torch.litMs) + "s"));
            else status += "\nNo torch";
            if (view.incomingMs >= 0)
            {
                string what = view.incomingFromPharaoh ? "THE PHARAOH SWINGS AT YOU" : "MUMMY ATTACK";
                status += "\n" + what + (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            }
            if (view.holdKind == LightKind) status += "\nLighting · keep your finger down";
            if (view.holdKind == BurnKind) status += "\nBurning · keep your finger down until all three are in";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        /// <summary>The line shown for a host rejection.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "NOT_AT_BRAZIER": return "Light torches at the brazier.";
                case "ITEM_UNAVAILABLE": return "No torch to take, drop or light here. You can carry two.";
                case "NOT_AT_PHARAOH": return "Stand with the Pharaoh to burn him.";
                case "PHARAOH_NOT_STAGGERED": return "He only burns while staggered. Strike him fast first.";
                case "PHARAOH_STAGGERED": return "He is already staggered. Burn him now.";
                case "PHARAOH_SHROUDED": return "He is shrouded until the mummies fall.";
                case "NOT_IN_PLAY": return "The Pharaoh is not here yet.";
                case "NO_LIT_TORCH": return "Carry a lit torch to burn him.";
                case "BURN_FULL": return "Three burners are already in.";
                case "PARTNERS_NOT_READY": return "Three burners must hold at the same time.";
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
                case "NOT_ENOUGH_PLAYERS": return "This haunt needs three players.";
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
                case "WRONG_NODE": return "Move closer first.";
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
        /// Host cues derived from consecutive own-seat snapshots. A cue needs the same seat and stop generation; only the terminal
        /// verdict may cross a phase. A replayed frame never repeats one.
        /// </summary>
        public static void Cues(PharaohArView previous, PharaohArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsPharaoh || !next.IsPharaoh ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE PHARAOH BURNS");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE PHARAOH RULES · " + FailureText(next.outcome));
                return;
            }

            if (previous.shrouded && !next.shrouded && next.present) cues.Add("The shroud falls · strike him");
            if (!previous.staggered && next.staggered) cues.Add($"Pharaoh staggered · burn him at {NodeLabel(next.pharaohNode)}");
            if (next.recoveries > previous.recoveries) cues.Add($"The Pharaoh recovers ({next.recoveries}/{next.maxRecoveries})");
            if (!previous.torchLitThisRound && next.torchLitThisRound) cues.Add("A torch is lit");
            if (previous.HasLitTorch && !next.HasLitTorch) cues.Add("Your torch went out");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, PharaohArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static void AddStrings(List<string> list, JToken token)
        {
            if (!(token is JArray array)) return;
            foreach (JToken entry in array)
            {
                string value = Str(entry);
                if (!string.IsNullOrWhiteSpace(value)) list.Add(value);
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
    public sealed class PharaohTapPress
    {
        private PharaohCommand command;
        private PharaohArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, PharaohArView view, PharaohCommand shown, PharaohCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, PharaohArView view, PharaohCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public PharaohCommand Release(int pointer, int join, PharaohArView view, PharaohCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            PharaohCommand result = command;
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
    public sealed class PharaohHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private PharaohCommand retryBegin;
        private PharaohCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(PharaohCommand command, PharaohArView view, float now)
        {
            kind = PharaohArLogic.HoldKind(command.action);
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

        public PharaohCommand Step(PharaohArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsPharaoh || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != PharaohAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(PharaohArLogic.Hold(view, gated)))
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
                PharaohCommand done = !interrupted ? PharaohArLogic.Finish(view) : default;
                var end = done.action != PharaohAction.None ? done : new PharaohCommand(PharaohAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + PharaohArLogic.AckSeconds;
                return new PharaohCommand(PharaohAction.HoldAck, channel);
            }

            PharaohCommand finish = PharaohArLogic.Finish(view);
            if (finish.action == PharaohAction.None || now < nextFinish) return default;
            nextFinish = now + PharaohArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class PharaohArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly PharaohTapPress press = new PharaohTapPress();
            public PharaohCommand shown;
            public Func<PharaohCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 469;

        private readonly PharaohHoldPress hold = new PharaohHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button holdButton;
        private Tap rescue, strikeBoss, strikeMummy, dodge, pickup, drop;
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
        private readonly TextMesh[] markers = new TextMesh[7]; // the Pharaoh, the brazier and five torch spots

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public PharaohArView CurrentView { get; private set; } = new PharaohArView();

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
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("PharaohHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Pharaoh Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.PharaohHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.PharaohRescueBand, 0f,
                () => PharaohArLogic.Rescue(CurrentView, TapGated));
            strikeBoss = BindTap("Strike Pharaoh", font, HauntArHudBands.PharaohBossBand, 1f,
                () => PharaohArLogic.Strike(CurrentView, TapGated, true));
            strikeMummy = BindTap("Strike mummy", font, HauntArHudBands.PharaohStrikeBand, 1f,
                () => PharaohArLogic.Strike(CurrentView, TapGated, false));
            dodge = BindTap("Sidestep", font, HauntArHudBands.PharaohDodgeBand, 0.5f,
                () => PharaohArLogic.Dodge(CurrentView, TapGated));
            pickup = BindTap("Take torch", font, HauntArHudBands.PharaohPickupBand, 0.5f,
                () => PharaohArLogic.Pickup(CurrentView, TapGated));
            drop = BindTap("Drop torch", font, HauntArHudBands.PharaohDropBand, 0.5f,
                () => PharaohArLogic.Drop(CurrentView, TapGated));
            taps = new[] { rescue, strikeBoss, strikeMummy, dodge, pickup, drop };
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<PharaohCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                PharaohCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, PharaohCommand command)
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
            PharaohArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = PharaohArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsPharaoh || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
            }

            cueScratch.Clear();
            PharaohArLogic.Cues(CurrentView, next, cueScratch);
            if (PharaohArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingFromPharaoh ? "The Pharaoh raises his arm" : "A mummy winds up at you");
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
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsPharaoh) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (PharaohArLogic.DropsHold(code)) hold.Reset();
            string text = PharaohArLogic.ErrorText(code);
            if (text == null) return;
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
            CurrentView = new PharaohArView();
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
            PharaohCommand command = PharaohArLogic.Hold(CurrentView, InputGated);
            if (Send(command, id => beginCommandId = id))
                hold.Begin(command, CurrentView, Time.unscaledTime);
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
            PharaohCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (PharaohArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(PharaohCommand command, Action<string> captureCommandId = null)
        {
            JObject wire = command.ToWire();
            if (wire == null || !CurrentSeat) return false;
            string type = (string)wire["type"];
            wire.Remove("type");
            return client.TrySend(type, out _, frame =>
            {
                foreach (JProperty field in wire.Properties()) frame[field.Name] = field.Value.DeepClone();
                captureCommandId?.Invoke((string)frame["commandId"]);
            });
        }

        // The slash strikes a mummy first: they are what reaches the burners.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeMummy == null) return;
            var tap = strikeMummy.current().action != PharaohAction.None ? strikeMummy : strikeBoss;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsPharaoh && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = PharaohArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : PharaohArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string holdLabel = PharaohArLogic.HoldLabel(view, gated || busy, out bool holdEnabled);
            if (busy)
            {
                holdLabel = view.holdId == null ? "Starting…" :
                    view.holdKind == PharaohArLogic.BurnKind ? $"Burning · {view.burners}/{view.burnersRequired}" :
                    $"Lighting · {PharaohArLogic.Seconds(view.holdRemainingMs)}s";
                holdEnabled = true;
            }
            SetButton(holdButton, holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == PharaohAction.None ? null :
                    tap == rescue ? (tap.shown.action == PharaohAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBoss ? "Strike Pharaoh" : tap == strikeMummy ? "Strike mummy" :
                    tap == dodge ? "Sidestep now" : tap == pickup ? "Take torch" : "Drop torch";
                SetButton(tap.button, label, true);
            }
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
            if (!IsShowing || InputGated || !view.Moving || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            SetMarker(0, view.present ? view.pharaohNode : null,
                view.shrouded ? "Pharaoh (shrouded)" : view.staggered ? "BURN HIM" : "PHARAOH", camera, 1.6f);
            SetMarker(1, view.brazierNode, "Brazier", camera, 1.0f);
            for (int i = 0; i < 5; i++)
            {
                bool has = i < view.floorTorches.Count && view.floorTorches[i].Value > 0;
                SetMarker(2 + i, has ? view.floorTorches[i].Key : null, has ? "Torch" : null, camera, 0.6f);
            }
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
                var marker = new GameObject("Pharaoh Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(1f, 0.85f, 0.3f) : new Color(1f, 0.6f, 0.3f);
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
