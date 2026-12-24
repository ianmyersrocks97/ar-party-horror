using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class CrimsonJackArView : RiteView
    {
        public string heirId;
        public int heirPassMs = -1;
        public bool risen;
        public string jackNode;
        public int riseInMs;
        public bool down;
        public int downMs;
        public int bracedMs;
        public int wrongRests;
        public string ritePlayerId;
        public int creditMs;
        public int durationMs = 5000;
        public string doorNode = "hall-fork";
        public readonly List<string> doorHolders = new List<string>();
        public bool barred;
        public int barMs;
        public int doorReadyMs;
        public int riteReadyMs;
        public int nextClueMs = -1;
        public readonly List<string> spots = new List<string>();
        public readonly List<string> giftNames = new List<string>();
        public readonly List<string> facings = new List<string>();
        public readonly List<(string name, string node, string carriedBy)> gifts = new List<(string, string, string)>();
        public readonly List<(string node, bool lit)> stones = new List<(string, bool)>();
        // Private: this seat's own.
        public readonly List<(string category, string not)> clues = new List<(string, string)>();
        public readonly List<string> inventory = new List<string>();
        public readonly List<string> nearbyItems = new List<string>();

        public bool IsHeir => playerId != null && heirId == playerId;
        public bool AtGrave => spots.Contains(nodeId);
        public bool DoorOk => solo || doorHolders.Count > 0;
    }

    /// <summary>
    /// H0-02 Crimson Jack (scenario H0-02.lay-him-right) phone verbs. No motion verb: the facing is a tap, chosen on this phone and
    /// sent only with beginRite. A wrong rest is never explained, because the phone is not told. Clues stay on their own phone.
    /// </summary>
    public static class CrimsonJackArLogic
    {
        public const string ScenarioId = "H0-02.lay-him-right";
        public const string BossId = "jack";
        public const string DoorKind = "jack-door";
        public const string RiteKind = "jack-rite";
        public const int BarNeededMs = 5000;

        // Own rows: this haunt needs ten buttons (two of them share a slot: revive is party only, the stone is solo only).
        // Five rows from 0.442 up: the bottom right from 0.436 down belongs to another control.
        public static readonly HudBand HoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand DodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand BossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand StrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand RescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand DropBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);
        public static readonly HudBand[] SlotBands =
        {
            new HudBand(0.03f, 0.48f, 0.49f, 0.516f), new HudBand(0.51f, 0.48f, 0.97f, 0.516f),
            new HudBand(0.03f, 0.442f, 0.49f, 0.478f), new HudBand(0.51f, 0.442f, 0.97f, 0.478f),
        };

        public static CrimsonJackArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new CrimsonJackArView();
            return Parse(snapshot);
        }

        public static CrimsonJackArView Parse(JObject snapshot)
        {
            var view = new CrimsonJackArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var self = snapshot["you"] as JObject;
            var jack = snapshot["jack"] as JObject;
            var rite = haunt?["rite"] as JObject;
            var door = haunt?["door"] as JObject;
            view.heirId = RiteAr.Str(haunt, "heirId");
            view.heirPassMs = RiteAr.Int(haunt, "heirPassInMs", -1);
            view.risen = RiteAr.Bool(jack, "risen");
            view.jackNode = RiteAr.Str(jack, "nodeId");
            view.riseInMs = RiteAr.Int(jack, "riseInMs");
            view.down = RiteAr.Bool(jack, "down");
            view.downMs = RiteAr.Int(jack, "downRemainingMs");
            view.bracedMs = RiteAr.Int(jack, "bracedRemainingMs");
            view.outcome = RiteAr.Str(jack, "outcome");
            view.attemptId = RiteAr.Str(rite, "attemptId");
            view.wrongRests = RiteAr.Int(rite, "wrongRests");
            view.ritePlayerId = RiteAr.Str(rite, "playerId");
            view.creditMs = RiteAr.Int(rite, "creditMs");
            view.durationMs = Math.Max(1, RiteAr.Int(rite, "durationMs", 5000));
            RiteAr.AddStrings(view.spots, rite?["spots"]);
            RiteAr.AddStrings(view.giftNames, rite?["gifts"]);
            RiteAr.AddStrings(view.facings, rite?["facings"]);
            if (rite?["clueInMs"] is JObject clueIn)
                foreach (var entry in clueIn.Properties())
                {
                    int ms = RiteAr.Int(clueIn, entry.Name);
                    if (ms > 0 && (view.nextClueMs < 0 || ms < view.nextClueMs)) view.nextClueMs = ms;
                }
            view.doorNode = RiteAr.Str(door, "nodeId") ?? view.doorNode;
            RiteAr.AddStrings(view.doorHolders, door?["holderIds"]);
            view.barred = RiteAr.Bool(door, "barred");
            view.barMs = RiteAr.Int(door, "barRemainingMs");
            view.doorReadyMs = RiteAr.Int(self, "doorReadyInMs");
            view.riteReadyMs = RiteAr.Int(self, "riteReadyInMs");
            if (haunt?["gifts"] is JArray gifts)
                foreach (JObject gift in gifts.Children<JObject>())
                    view.gifts.Add((RiteAr.Str(gift, "name"), RiteAr.Str(gift, "nodeId"), RiteAr.Str(gift, "carriedBy")));
            if (haunt?["stones"] is JArray stones)
                foreach (JObject stone in stones.Children<JObject>())
                    view.stones.Add((RiteAr.Str(stone, "nodeId"), RiteAr.Bool(stone, "lit")));
            if (self?["clues"] is JArray clues)
                foreach (JObject clue in clues.Children<JObject>())
                    view.clues.Add((RiteAr.Str(clue, "category"), RiteAr.Str(clue, "not")));
            RiteAr.AddStrings(view.inventory, self?["inventory"]);
            RiteAr.AddStrings(view.nearbyItems, self?["nearbyItems"]);
            return view;
        }

        private static bool Idle(CrimsonJackArView view, bool gated) => RiteAr.Idle(view, gated) && view.phase == "R3";

        /// <summary>Which hold this seat's room offers: "door", "rite", a reason it cannot start, or null (none here).</summary>
        private static string HoldHere(CrimsonJackArView view, string facing, out string label)
        {
            label = null;
            if (view.phase != "R3") return null;
            if (view.nodeId == view.doorNode)
            {
                if (!view.solo && view.IsHeir) return "The Heir cannot hold the door";
                if (view.doorReadyMs > 0) return $"Door again in {RiteAr.Seconds(view.doorReadyMs)}s";
                label = !view.solo ? "Hold the door" :
                    view.barred ? $"Hold: bar again ({RiteAr.Seconds(view.barMs)}s left)" : "Hold: bar the door";
                return "door";
            }
            if (!view.IsHeir || !view.AtGrave) return null;
            if (view.inventory.Count == 0) return "Carry a gift to the grave";
            if (!view.risen) return "He has not risen yet";
            if (!view.down) return "Rite: knock him down first";
            if (view.solo && (!view.barred || view.barMs < BarNeededMs)) return "Rite: bar the door (5s or more left)";
            if (!view.DoorOk) return "Rite: someone must hold the door";
            if (view.riteReadyMs > 0) return $"Rite again in {RiteAr.Seconds(view.riteReadyMs)}s";
            if (!view.facings.Contains(facing)) return "Rite: tap a facing first";
            label = "Hold: speak the rite, facing " + facing;
            return "rite";
        }

        public static RiteCommand Hold(CrimsonJackArView view, bool gated, string facing = null)
        {
            if (!Idle(view, gated)) return default;
            switch (HoldHere(view, facing, out _))
            {
                case "door": return new RiteCommand("beginDoor", DoorKind);
                case "rite": return new RiteCommand("beginRite", RiteKind, "facing", facing, view.attemptId);
                default: return default;
            }
        }

        public static string HoldLabel(CrimsonJackArView view, bool gated, string facing, out bool enabled)
        {
            enabled = false;
            if (!Idle(view, gated)) return null;
            string state = HoldHere(view, facing, out string label);
            if (state != "door" && state != "rite") return state;
            enabled = true;
            return label;
        }

        /// <summary>The bar (solo) and the rite have a finish; a party door hold has none.</summary>
        public static RiteCommand Finish(CrimsonJackArView view)
        {
            if (!RiteAr.CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.holdRemainingMs != 0) return default;
            if (view.holdKind == DoorKind)
                return view.solo ? new RiteCommand("finishDoor", key: "channelId", value: view.holdId) : default;
            return view.holdKind == RiteKind && !view.down && view.DoorOk
                ? new RiteCommand("finishRite", key: "channelId", value: view.holdId, attempt: view.attemptId) : default;
        }

        /// <summary>A door holder may step aside without letting go.</summary>
        public static RiteCommand Dodge(CrimsonJackArView view, bool gated) =>
            RiteAr.CanAct(view, gated) && !view.reviving && view.canSidestep &&
            (string.IsNullOrEmpty(view.holdId) || view.holdKind == DoorKind) ? new RiteCommand("sidestep") : default;

        public static RiteCommand ReadStone(CrimsonJackArView view, bool gated) =>
            Idle(view, gated) && view.solo && view.stones.Exists(s => s.node == view.nodeId && s.lit)
                ? new RiteCommand("readStone") : default;

        public static RiteCommand Drop(CrimsonJackArView view, bool gated) =>
            Idle(view, gated) && view.inventory.Count > 0
                ? new RiteCommand("dropItem", key: "itemId", value: view.inventory[0]) : default;

        /// <summary>The four choice buttons: take a gift while empty-handed, or pick the facing while carrying one at a grave.</summary>
        public static RiteCommand Slot(CrimsonJackArView view, bool gated, int index)
        {
            if (!Idle(view, gated) || !view.IsHeir) return default;
            if (view.inventory.Count == 0)
            {
                if (index >= view.giftNames.Count) return default;
                string item = "gift-" + view.giftNames[index];
                return view.nearbyItems.Contains(item) ? new RiteCommand("pickupItem", key: "itemId", value: item) : default;
            }
            return view.AtGrave && index < view.facings.Count ? new RiteCommand("local:face:" + view.facings[index]) : default;
        }

        public static string SlotLabel(RiteCommand command, string facing)
        {
            if (command.Type == "pickupItem") return "Take the " + ((string)command.ToWire()["itemId"]).Substring(5);
            string shown = command.Type.Substring("local:face:".Length);
            return shown == facing ? $"> Facing {shown} <" : "Face " + shown;
        }

        public static void Markers(CrimsonJackArView view, List<RiteMarker> into)
        {
            if (!view.active || view.phase != "R3") return;
            var grave = new Color(0.75f, 0.75f, 0.8f);
            foreach (string spot in view.spots) into.Add(new RiteMarker(spot, "Grave", 0.8f, grave));
            if (view.risen)
                into.Add(new RiteMarker(view.jackNode, view.down ? $"Jack down {RiteAr.Seconds(view.downMs)}s" : "CRIMSON JACK", 1.8f,
                    new Color(1f, 0.3f, 0.3f), "crimson-jack", "CRIMSON JACK"));
            into.Add(new RiteMarker(view.doorNode, view.barred ? $"Door barred {RiteAr.Seconds(view.barMs)}s" :
                view.doorHolders.Count > 0 ? "Door held" : "Door", 1.4f, new Color(1f, 0.8f, 0.4f)));
            var lying = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var gift in view.gifts)
            {
                if (!string.IsNullOrEmpty(gift.carriedBy) || string.IsNullOrEmpty(gift.node)) continue;
                if (!lying.TryGetValue(gift.node, out var names)) lying[gift.node] = names = new List<string>();
                names.Add(gift.name);
            }
            foreach (var pile in lying)
                into.Add(new RiteMarker(pile.Key, "Gifts: " + string.Join(", ", pile.Value), 0.5f, new Color(0.6f, 1f, 0.7f)));
            foreach (var stone in view.stones)
                into.Add(new RiteMarker(stone.node, stone.lit ? "Stone (lit)" : "Stone (dark)", 1.2f, new Color(0.7f, 0.85f, 1f)));
        }

        public static string ClueText((string category, string not) clue)
        {
            switch (clue.category)
            {
                case "spot": return "Not the grave at " + RiteAr.Place(clue.not);
                case "gift": return "Not the gift of " + clue.not;
                case "facing": return "Not facing the " + clue.not;
                default: return "Not " + clue.not;
            }
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "JACK_RISEN_X3": return "three wrong rests";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        private static string HeirLine(CrimsonJackArView view)
        {
            string line = "Heir: " + (string.IsNullOrEmpty(view.heirId) ? "not chosen yet" :
                view.IsHeir ? "YOU" : view.NameOf(view.heirId));
            return view.heirPassMs >= 0 ? line + $" · role passes in {RiteAr.Seconds(view.heirPassMs)}s" : line;
        }

        public static string Status(CrimsonJackArView view)
        {
            string heir = "\n" + HeirLine(view);
            if (view.phase == "STOPPED") return "ALL-STOP" + heir;
            if (view.hostPaused) return "HOST PAUSED" + heir;
            if (view.phase == "COMPLETE") return "CRIMSON JACK IS LAID TO REST" + heir;
            if (view.phase == "FAILED") return "JACK WALKS · " + FailureText(view.outcome) + heir;
            if (view.downed) return "DOWNED · A nearby teammate can revive you" + heir;
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: two waves of husks" + heir;
                if (view.phase == "BREATHER_2") return "Next: lay him right · pool your clues" + heir;
                return "LAY HIM RIGHT\n" + (view.solo ? "Solo: hard. Read three stones and bar the door yourself." :
                    "One gift, one grave, one facing. Share your clues out loud.") + heir;
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the husks" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2" : "STAGE 3 · Lay him right";
            if (view.solo) status += " · Solo: hard";
            if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";
            status += heir;
            if (view.phase == "R3") status += "\n" + RiteLines(view);
            if (view.incomingMs >= 0)
                status += (view.incomingBoss ? "\nJACK SWINGS AT YOU" : "\nHUSK ATTACK") +
                    (view.holdKind == RiteKind ? "" : view.canSidestep ? " · Sidestep now" : " · Incoming") +
                    (view.holdKind == DoorKind ? " (keep holding the door)" : "");
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string RiteLines(CrimsonJackArView view)
        {
            string lines = !view.risen ? $"He rises in {RiteAr.Seconds(view.riseInMs)}s" :
                view.down ? $"Jack is down {RiteAr.Seconds(view.downMs)}s: start the rite now" :
                $"Jack walks at {RiteAr.Place(view.jackNode)} · hit him hard and fast to knock him down (he cannot be killed)" +
                (view.bracedMs > 0 ? $" · braced {RiteAr.Seconds(view.bracedMs)}s: hits will not knock him down" : "");
            if (view.wrongRests > 0) lines += $"\nWrong rests {view.wrongRests}/3: he is stronger";

            if (view.solo)
                lines += view.barred ? $"\nDoor barred {RiteAr.Seconds(view.barMs)}s" : $"\nDoor not barred ({RiteAr.Place(view.doorNode)})";
            else
                lines += $"\nDoor ({RiteAr.Place(view.doorNode)}): " + (view.doorHolders.Count == 0 ? "nobody holding" :
                    "held by " + string.Join(", ", view.doorHolders.ConvertAll(id => id == view.playerId ? "you" : view.NameOf(id))));

            var gifts = new List<string>();
            foreach (var gift in view.gifts)
                gifts.Add(gift.name + (string.IsNullOrEmpty(gift.carriedBy) ? " at " + RiteAr.Place(gift.node) :
                    gift.carriedBy == view.playerId ? " with you" : " with " + view.NameOf(gift.carriedBy)));
            lines += "\nGifts: " + string.Join(" · ", gifts);

            if (view.solo)
                lines += "\nStones: " + string.Join(" · ", view.stones.ConvertAll(s => RiteAr.Place(s.node) + (s.lit ? " lit" : " dark")));
            lines += "\nYour clues (only on this phone): " +
                (view.clues.Count == 0 ? (view.solo ? "none read yet" : "none yet") :
                    string.Join(" · ", view.clues.ConvertAll(ClueText)));
            if (view.nextClueMs > 0) lines += $" · next clue in {RiteAr.Seconds(view.nextClueMs)}s";

            if (view.holdKind == RiteKind)
                lines += view.holdRemainingMs == 0
                    ? "\nFINISH NOW · keep holding or lift your finger" +
                      (view.down ? " (he must be up)" : !view.DoorOk ? " (the door must be held)" : "")
                    : $"\nThe rite {RiteAr.Percent(view.creditMs, view.durationMs)}% · it counts only while he is up and the door is held";
            else if (!string.IsNullOrEmpty(view.ritePlayerId))
                lines += $"\n{view.NameOf(view.ritePlayerId)} speaks the rite {RiteAr.Percent(view.creditMs, view.durationMs)}%: hold the door";
            return lines;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "HEIR_CANNOT_HOLD": return "The Heir cannot hold the door.";
                case "NOT_HEIR": return "Only the Heir speaks the rite.";
                case "NOT_SOLO": return "That is only for a lone player.";
                case "NO_GIFT": return "Carry a gift to the grave first.";
                case "RITUAL_BLOCKED": return "Blocked: start while he is down, finish while he is up, with the door held.";
                case "STONE_DARK": return "This stone is still dark.";
                case "JACK_DOWN": return "He is already down. Start the rite.";
                case "COOLDOWN": return "Not ready yet. Wait a moment.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when it finished or the rite moved on.</summary>
        public static string BrokeText(CrimsonJackArView previous, CrimsonJackArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused || previous.attemptId != next.attemptId) return null;
            if (previous.holdKind == RiteKind) return "The rite broke. Start again while he is down.";
            if (next.barMs > previous.barMs) return null;
            return "You lost the door. A hold lasts 20s at most; press again shortly.";
        }

        public static void Cues(CrimsonJackArView previous, CrimsonJackArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("CRIMSON JACK IS LAID TO REST");
                else if (previous.Play && next.phase == "FAILED") cues.Add("JACK WALKS · " + FailureText(next.outcome));
                return;
            }
            if (next.clues.Count > previous.clues.Count) cues.Add("A new clue is on your phone");
            if (!previous.risen && next.risen) cues.Add("Crimson Jack rises");
            if (!previous.down && next.down) cues.Add("Jack is down");
            if (previous.down && !next.down) cues.Add("Jack is up");
            if (next.wrongRests > previous.wrongRests) cues.Add("A wrong rest. He grows stronger");
            if (previous.heirId != next.heirId && !string.IsNullOrEmpty(next.heirId))
                cues.Add(next.IsHeir ? "You are now the Heir" : next.NameOf(next.heirId) + " is now the Heir");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class CrimsonJackArPresenter : RiteArPresenter
    {
        private string facing;

        public CrimsonJackArView CurrentView => (CrimsonJackArView)View;
        protected override string Title => "CrimsonJack";
        protected override int SortingOrder => 481;
        protected override HudBand HoldBand => CrimsonJackArLogic.HoldBand;

        protected override void BuildTaps()
        {
            AddTap("Revive", CrimsonJackArLogic.RescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Read stone", CrimsonJackArLogic.RescueBand, 0.5f,
                () => CrimsonJackArLogic.ReadStone(CurrentView, TapGated), _ => "Read the stone");
            AddTap("Strike Jack", CrimsonJackArLogic.BossBand, 1f,
                () => CurrentView.phase == "R3" ? RiteAr.Strike(View, TapGated, CrimsonJackArLogic.BossId, true) : default,
                _ => "Strike Jack");
            AddTap("Strike husk", CrimsonJackArLogic.StrikeBand, 1f,
                () => RiteAr.Strike(View, TapGated, CrimsonJackArLogic.BossId, false), _ => "Strike husk", slash: true);
            // InputGated, not TapGated: the door holder's other finger is already down.
            AddTap("Sidestep", CrimsonJackArLogic.DodgeBand, 0.5f, () => CrimsonJackArLogic.Dodge(CurrentView, InputGated),
                _ => "Sidestep now");
            AddTap("Drop", CrimsonJackArLogic.DropBand, 0.5f, () => CrimsonJackArLogic.Drop(CurrentView, TapGated),
                c => "Drop the " + ((string)c.ToWire()["itemId"]).Substring(5));
            for (int i = 0; i < CrimsonJackArLogic.SlotBands.Length; i++)
            {
                int slot = i;
                AddTap("Choice " + (i + 1), CrimsonJackArLogic.SlotBands[i], 0f,
                    () => CrimsonJackArLogic.Slot(CurrentView, TapGated, slot),
                    c => CrimsonJackArLogic.SlotLabel(c, facing));
            }
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) =>
            CrimsonJackArLogic.Markers((CrimsonJackArView)view, into);

        protected override void OnLocal(string type) => facing = type.Substring("local:face:".Length);

        protected override void OnView(RiteView previous, RiteView next)
        {
            if (previous.phase != next.phase || previous.attemptId != next.attemptId) facing = null;
        }

        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            CrimsonJackArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) =>
            CrimsonJackArLogic.Hold((CrimsonJackArView)view, gated, facing);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            CrimsonJackArLogic.HoldLabel((CrimsonJackArView)view, gated, facing, out enabled);
        protected override string HeldLabel(RiteView view) =>
            view.holdKind == CrimsonJackArLogic.RiteKind
                ? view.holdRemainingMs == 0 ? "FINISH NOW" : "Speaking the rite · keep holding"
                : view.solo ? "Barring the door · keep holding" : "Holding the door · sidestep still works";
        protected override RiteCommand Finish(RiteView view) => CrimsonJackArLogic.Finish((CrimsonJackArView)view);
        protected override string Status(RiteView view) => CrimsonJackArLogic.Status((CrimsonJackArView)view);
        protected override string ErrorText(string code) => CrimsonJackArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) =>
            CrimsonJackArLogic.BrokeText((CrimsonJackArView)previous, (CrimsonJackArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            CrimsonJackArLogic.Cues((CrimsonJackArView)previous, (CrimsonJackArView)next, cues);
    }
}
