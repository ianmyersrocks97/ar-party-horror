using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class SpitterArView : RiteView
    {
        /// <summary>Own flag: a bait from this room would cut the house.</summary>
        public bool wouldCut;
        public int bellReadyMs;
        public int strikeReadyMs;
        /// <summary>Public: the pending mark or spit would cut the house.</summary>
        public bool cutWarning;
        public bool spitterPresent;
        public string spitterNode;
        public string nextHopNode;
        public int hardenedMs;
        public int score;
        public int scoreNeeded = 3;
        public bool practiced;
        public string noiseNode;
        public string bellNode;
        public int bellRingsMs = -1;
        public bool spitPending;
        public string spitRoom;
        public int impactMs = -1;
        public int spitReadyMs;
        public string markId;
        public string markNode;
        public int markMs = -1;
        public readonly List<(string node, string state, string baiterId)> puddles = new List<(string, string, string)>();
        public int fouledCount;
        public int fouledLimit = 4;
        public bool muffled;

        public bool MessRound => phase == "R2" || phase == "R3";
        public bool Fouled => puddles.Exists(p => p.node == nodeId);
    }

    /// <summary>
    /// H1-03 The Spitter (scenario H1-03.own-mess) phone verbs. No holds and no motion verb. Solo drops a timed bell, a party rings
    /// one; both name the own room or one next to it.
    /// </summary>
    public static class SpitterArLogic
    {
        public const string ScenarioId = "H1-03.own-mess";
        public const string BossId = "spitter";

        public static SpitterArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new SpitterArView();
            return Parse(snapshot);
        }

        public static SpitterArView Parse(JObject snapshot)
        {
            var view = new SpitterArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var self = snapshot["you"] as JObject;
            var haunt = snapshot["haunt"] as JObject;
            var boss = haunt?["spitter"] as JObject;
            var spit = haunt?["spit"] as JObject;
            var mark = haunt?["mark"] as JObject;
            var bell = haunt?["bell"] as JObject;
            view.outcome = RiteAr.Str(haunt, "outcome");
            view.solo = RiteAr.Bool(haunt, "soloHard");
            view.roundRemainingMs = RiteAr.Int(haunt, "roundDeadlineInMs", -1);
            view.wouldCut = RiteAr.Bool(self, "wouldCut");
            view.bellReadyMs = RiteAr.Int(self, "bellReadyInMs");
            view.strikeReadyMs = RiteAr.Int(self, "strikeReadyInMs");
            RiteAr.AddStrings(view.strikeTargets, self?["strikeTargets"]);
            view.cutWarning = RiteAr.Bool(haunt, "cutWarning");
            view.spitterPresent = RiteAr.Bool(boss, "present");
            view.spitterNode = RiteAr.Str(boss, "nodeId");
            view.nextHopNode = RiteAr.Str(boss, "nextHopNodeId");
            view.hardenedMs = RiteAr.Int(boss, "hardenedInMs");
            view.score = RiteAr.Int(haunt, "score");
            view.scoreNeeded = RiteAr.Int(haunt, "scoreNeeded", 3);
            view.practiced = RiteAr.Bool(haunt, "practiced");
            view.noiseNode = RiteAr.Str(haunt?["noise"] as JObject, "nodeId");
            view.bellNode = RiteAr.Str(bell, "nodeId");
            view.bellRingsMs = RiteAr.Int(bell, "ringsInMs", -1);
            view.spitReadyMs = RiteAr.Int(haunt, "spitReadyInMs");
            view.fouledCount = RiteAr.Int(haunt, "fouledCount");
            view.fouledLimit = RiteAr.Int(haunt, "fouledLimit", 4);
            if (haunt?["puddles"] is JArray puddles)
                foreach (JObject puddle in puddles.Children<JObject>())
                    view.puddles.Add((RiteAr.Str(puddle, "nodeId"), RiteAr.Str(puddle, "state"), RiteAr.Str(puddle, "baiterId")));
            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                    view.muffled |= RiteAr.Str(enemy, "nodeId") == view.nodeId;

            string NodeOf(string id)
            {
                if (snapshot["players"] is JArray roster)
                    foreach (JObject player in roster.Children<JObject>())
                        if (RiteAr.Str(player, "id") == id) return RiteAr.Str(player, "nodeId");
                return null;
            }

            view.markId = RiteAr.Str(mark, "playerId");
            view.markNode = view.markId == null ? null : NodeOf(view.markId);
            view.markMs = RiteAr.Int(mark, "tellInMs", -1);
            view.spitPending = spit != null;
            view.spitRoom = spit == null ? null : RiteAr.Str(spit, "roomId") ?? NodeOf(RiteAr.Str(spit, "baiterId"));
            view.impactMs = RiteAr.Int(spit, "impactInMs", -1);
            return view;
        }

        /// <summary>Offered even when it would cut: the button says so, and a party is refused with WOULD_CUT.</summary>
        public static RiteCommand Bait(SpitterArView view, bool gated) =>
            RiteAr.Idle(view, gated) && view.MessRound && !view.spitPending && !view.Fouled &&
            (view.markId != null || view.spitReadyMs <= 0) ? new RiteCommand("takeBait") : default;

        /// <summary>A mark shows the public warning; otherwise the own flag.</summary>
        public static string BaitLabel(SpitterArView view) =>
            (view.markId != null ? view.cutWarning && view.markId == view.playerId : view.phase == "R3" && view.wouldCut)
                ? "Bait · THIS WOULD CUT THE HOUSE" : "Take the bait here";

        /// <summary>The chosen bell room: the own room or one next to it.</summary>
        public static string Room(SpitterArView view, string chosen) =>
            chosen != null && view.near.Contains(chosen) ? chosen : view.nodeId;

        public static string NextRoom(SpitterArView view, string chosen) =>
            view.near.Count == 0 ? null : view.near[(view.near.IndexOf(Room(view, chosen)) + 1) % view.near.Count];

        private static bool BellUsable(SpitterArView view, bool gated) =>
            RiteAr.Idle(view, gated) && view.MessRound && !view.Fouled;

        public static RiteCommand Bell(SpitterArView view, bool gated, string chosen = null) =>
            BellUsable(view, gated) && view.bellReadyMs <= 0 && !view.muffled && !(view.solo && view.bellNode != null)
                ? new RiteCommand(view.solo ? "dropBell" : "ringBell", key: "nodeId", value: Room(view, chosen)) : default;

        public static RiteCommand ChooseRoom(SpitterArView view, bool gated) =>
            BellUsable(view, gated) && view.near.Count > 1 ? new RiteCommand("local:room") : default;

        public static RiteCommand Strike(SpitterArView view, bool gated) =>
            view.strikeReadyMs > 0 ? default : RiteAr.Strike(view, gated, BossId, false);

        public static void Markers(SpitterArView view, List<RiteMarker> into)
        {
            if (!view.active || (view.phase != "R2" && view.phase != "R3")) return;
            var acid = new Color(0.6f, 1f, 0.3f);
            var sound = new Color(1f, 0.85f, 0.4f);
            var warn = new Color(1f, 0.3f, 0.3f);
            if (view.spitterPresent) into.Add(new RiteMarker(view.spitterNode, "THE SPITTER", 1.8f, acid, "spitter", "THE SPITTER"));
            if (view.nextHopNode != null) into.Add(new RiteMarker(view.nextHopNode, "It comes here next", 1.5f, acid));
            foreach (var puddle in view.puddles)
                into.Add(new RiteMarker(puddle.node, puddle.state == "fresh" ? "Fresh puddle" :
                    puddle.state == "sour" ? "Sour puddle" : puddle.state == "crust" ? "Crust" : "Spent puddle", 0.4f, acid));
            if (view.noiseNode != null) into.Add(new RiteMarker(view.noiseNode, "Bell rang", 1.2f, sound));
            if (view.bellNode != null)
                into.Add(new RiteMarker(view.bellNode, $"Bell in {RiteAr.Seconds(view.bellRingsMs)}s", 1.0f, sound));
            if (view.spitRoom != null) into.Add(new RiteMarker(view.spitRoom, $"SPIT {RiteAr.Seconds(view.impactMs)}s", 0.8f, warn));
            if (view.markNode != null) into.Add(new RiteMarker(view.markNode, "Marked: " + view.NameOf(view.markId), 0.6f, warn));
            string cutRoom = view.spitRoom ?? view.markNode;
            if (view.cutWarning && cutRoom != null) into.Add(new RiteMarker(cutRoom, "CUTS THE HOUSE", 2.1f, warn));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "HOUSE_CUT": return "the house is cut in two";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string Status(SpitterArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE SPITTER DISSOLVES";
            if (view.phase == "FAILED") return "IT WINS · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: bait a spit and ring it into the puddle once";
                if (view.phase == "BREATHER_2") return "Next: three steps in its own mess · never cut the house";
                return "ITS OWN MESS\n" + (view.solo ? "Solo: hard · drop a timed bell" : "One baits, another rings it in");
            }

            string status = view.cutWarning ? "!!! THE NEXT PUDDLE CUTS THE HOUSE !!!\n" : "";
            status += view.phase == "R1" ? "STAGE 1 · Kill the zombies" :
                view.phase == "R2" ? "STAGE 2 · Lure it into a puddle once" + (view.practiced ? " (done)" : "") :
                $"STAGE 3 · Steps {view.score}/{view.scoreNeeded} · rooms fouled {view.fouledCount}/{view.fouledLimit}";
            if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";
            if (view.MessRound) status += MessLines(view);
            if (view.incomingMs >= 0) status += "\nATTACK ON YOU" + (view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string MessLines(SpitterArView view)
        {
            string lines = "";
            if (view.spitterPresent)
            {
                lines += "\nSpitter at " + RiteAr.Place(view.spitterNode);
                if (view.nextHopNode != null) lines += " → " + RiteAr.Place(view.nextHopNode);
                if (view.hardenedMs > 0) lines += $"\nIts hide is hard {RiteAr.Seconds(view.hardenedMs)}s: a step will not count";
            }
            if (view.markId != null)
                lines += "\n" + (view.markId != view.playerId ? view.NameOf(view.markId) + " is marked" :
                    "YOU ARE MARKED · " + (view.cutWarning ? "move: your room would cut the house" : "the spit follows you")) +
                    $" · {RiteAr.Seconds(view.markMs)}s";
            if (view.spitPending) lines += $"\nSpit at {RiteAr.Place(view.spitRoom)} in {RiteAr.Seconds(view.impactMs)}s";
            else if (view.spitReadyMs > 0 && view.markId == null) lines += $"\nNo spit for {RiteAr.Seconds(view.spitReadyMs)}s";
            var mess = new List<string>();
            foreach (var puddle in view.puddles)
                mess.Add(RiteAr.Place(puddle.node) + " " + puddle.state +
                    (puddle.state == "fresh" && !view.solo && puddle.baiterId == view.playerId ? " (another hero rings it)" : ""));
            if (mess.Count > 0) lines += "\nPuddles: " + string.Join(" · ", mess);
            if (view.phase == "R3" && view.wouldCut && view.markId == null && !view.spitPending)
                lines += "\nTHIS WOULD CUT THE HOUSE: do not bait from here";
            if (view.bellNode != null) lines += $"\nBell at {RiteAr.Place(view.bellNode)} rings in {RiteAr.Seconds(view.bellRingsMs)}s";
            else if (view.noiseNode != null) lines += "\nBell heard at " + RiteAr.Place(view.noiseNode);
            if (view.bellReadyMs > 0) lines += $"\nYour bell in {RiteAr.Seconds(view.bellReadyMs)}s";
            else if (view.muffled) lines += "\nSomething muffles your bell";
            if (view.Fouled) lines += "\nYou stand in acid: no bait, no bell from here";
            return lines;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "WOULD_CUT": return "A puddle here would cut the house. Move first.";
                case "ALREADY_REVIVING": return "Finish your revive first.";
                case "BELL_ARMED": return "A bell is already armed.";
                case "BELL_MUFFLED": return "Something muffles the bell. Strike it first.";
                case "BOSS_IMMUNE": return "Only its own mess can hurt it.";
                case "COOLDOWN": return "Not ready yet.";
                case "NOT_SOLO": return "Only a solo hero drops a timed bell.";
                case "SOLO_USES_DROP": return "Alone, you drop a timed bell.";
                case "ROOM_FOULED": return "You are standing in acid. Move first.";
                case "SPIT_PENDING": return "A spit is already coming.";
                default: return RiteAr.CommonError(code);
            }
        }

        public static void Cues(SpitterArView previous, SpitterArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE SPITTER DISSOLVES");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT WINS · " + FailureText(next.outcome));
                return;
            }
            if (next.score > previous.score) cues.Add($"It stepped in its mess: {next.score}/{next.scoreNeeded}");
            if (next.markId != null && previous.markId != next.markId)
                cues.Add(next.markId == next.playerId ? "It marks YOU" : "It marks " + next.NameOf(next.markId));
            if (!previous.cutWarning && next.cutWarning) cues.Add("THE NEXT PUDDLE CUTS THE HOUSE");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class SpitterArPresenter : RiteArPresenter
    {
        private string chosen;

        public SpitterArView CurrentView => (SpitterArView)View;
        protected override string Title => "Spitter";
        protected override int SortingOrder => 480;
        protected override HudBand HoldBand => HauntArHudBands.SpitterBaitBand; // never shown: this haunt has no holds

        protected override void BuildTaps()
        {
            AddTap("Revive", HauntArHudBands.SpitterRescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Bait", HauntArHudBands.SpitterBaitBand, 1f, () => SpitterArLogic.Bait(CurrentView, TapGated),
                _ => SpitterArLogic.BaitLabel(CurrentView));
            AddTap("Bell", HauntArHudBands.SpitterBellBand, 1f, () => SpitterArLogic.Bell(CurrentView, TapGated, chosen),
                c => (c.Type == "dropBell" ? "Drop bell: " : "Ring bell: ") + RiteAr.Place((string)c.ToWire()["nodeId"]));
            AddTap("Room", HauntArHudBands.SpitterRoomBand, 0f, () => SpitterArLogic.ChooseRoom(CurrentView, TapGated),
                _ => "Bell room: " + RiteAr.Place(SpitterArLogic.Room(CurrentView, chosen)) + " · change");
            AddTap("Strike zombie", HauntArHudBands.SpitterStrikeBand, 1f, () => SpitterArLogic.Strike(CurrentView, TapGated),
                _ => "Strike zombie", slash: true);
            AddTap("Sidestep", HauntArHudBands.SpitterDodgeBand, 0.5f, () => RiteAr.Dodge(View, TapGated), _ => "Sidestep now");
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) => SpitterArLogic.Markers((SpitterArView)view, into);
        protected override void OnLocal(string type) => chosen = SpitterArLogic.NextRoom(CurrentView, chosen);

        protected override void OnView(RiteView previous, RiteView next)
        {
            if (previous.phase != next.phase || previous.nodeId != next.nodeId) chosen = null;
        }

        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            SpitterArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) => default;
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled)
        {
            enabled = false;
            return null;
        }
        protected override string HeldLabel(RiteView view) => null;
        protected override RiteCommand Finish(RiteView view) => default;
        protected override string Status(RiteView view) => SpitterArLogic.Status((SpitterArView)view);
        protected override string ErrorText(string code) => SpitterArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) => null;
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            SpitterArLogic.Cues((SpitterArView)previous, (SpitterArView)next, cues);
    }
}
