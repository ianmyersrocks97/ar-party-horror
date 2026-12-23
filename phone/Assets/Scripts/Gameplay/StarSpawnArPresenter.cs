using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class StarSpawnArView : RiteView
    {
        public string sky;
        /// <summary>Where the Star-spawn stands (public).</summary>
        public string bossNode;
        public int darkMs;
        public int countdownMs = -1;
        /// <summary>The three star-points: node, burn left (0 = out), lit at least once.</summary>
        public readonly List<(string node, int burnMs, bool litOnce)> lamps = new List<(string, int, bool)>();
        public readonly List<(string id, string name, bool struck)> cards = new List<(string, string, bool)>();
        public string step;
        public string callerId;
        public string cardId;
        public int creditMs;
        public int durationMs = 5000;
        public int graceMs = -1;
        public int alignments;
        public int alignmentTarget = 3;
        public int holdOutMs;
        public int holdOutTargetMs = 20000;
        public int tier;
        public string circleNode = "hall";
        public int circleRequired;
        public readonly List<string> circleHolders = new List<string>();
        public string mirrorNode = "spine";
        public readonly List<string> sitOut = new List<string>();
        public bool suppressed;
        public int suppressedMs;
        public int strikers = 1;
        public int recoveries;

        public bool SitsOut => playerId != null && sitOut.Contains(playerId);
        public bool InGrace => step == "mirror" && graceMs >= 0;
        public string CardName(string id) => cards.Find(c => c.id == id).name;
        public bool AllLit => lamps.Count > 0 && lamps.TrueForAll(l => l.burnMs > 0);

        /// <summary>Holders other than <paramref name="speaker"/>, against the number the host asks for.</summary>
        public bool CircleReady(string speaker) => circleHolders.FindAll(id => id != speaker).Count >= circleRequired;
    }

    /// <summary>
    /// H2-03 Star-spawn (scenario H2-03.star-spawn-clock) phone verbs. The host derives hands-in-view from the pose stream, so there
    /// is no motion verb. begin, start, skipBreather, resume, ALL-STOP, move and trackingState belong to the shared controls and
    /// the client. A circle is a lease with no finish.
    /// </summary>
    public static class StarSpawnArLogic
    {
        public const string ScenarioId = "H2-03.star-spawn-clock";
        public const string BossId = "star-spawn";
        public const string LampKind = "star-lamp";
        public const string CircleKind = "star-circle";
        public const string MirrorKind = "star-mirror";

        public static StarSpawnArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new StarSpawnArView();
            return Parse(snapshot);
        }

        public static StarSpawnArView Parse(JObject snapshot)
        {
            var view = new StarSpawnArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var circle = rite?["circle"] as JObject;
            var boss = snapshot["starSpawn"] as JObject;
            var sky = haunt?["sky"] as JObject;
            view.sky = RiteAr.Str(sky, "state");
            view.darkMs = RiteAr.Int(sky, "darkRemainingMs");
            view.countdownMs = RiteAr.Int(haunt, "countdownRemainingMs", -1);
            if (haunt?["lamps"] is JArray lamps)
                foreach (JObject lamp in lamps.Children<JObject>())
                    view.lamps.Add((RiteAr.Str(lamp, "nodeId"), RiteAr.Bool(lamp, "lit") ? RiteAr.Int(lamp, "burnRemainingMs") : 0,
                        RiteAr.Bool(lamp, "litOnce")));
            if (haunt?["cards"] is JArray cards)
                foreach (JObject card in cards.Children<JObject>())
                    view.cards.Add((RiteAr.Str(card, "id"), RiteAr.Str(card, "name"), RiteAr.Bool(card, "struck")));
            view.step = RiteAr.Str(rite, "step");
            view.attemptId = RiteAr.Str(rite, "attemptId");
            view.callerId = RiteAr.Str(rite, "callerId");
            view.cardId = RiteAr.Str(rite, "cardId");
            view.creditMs = RiteAr.Int(rite, "creditMs");
            view.durationMs = Math.Max(1, RiteAr.Int(rite, "durationMs", 5000));
            view.graceMs = RiteAr.Int(rite, "graceRemainingMs", -1);
            view.alignments = RiteAr.Int(rite, "alignments");
            view.alignmentTarget = RiteAr.Int(rite, "alignmentTarget", 3);
            view.holdOutMs = RiteAr.Int(rite, "holdOutMs");
            view.holdOutTargetMs = RiteAr.Int(rite, "holdOutTargetMs", 20000);
            view.tier = RiteAr.Int(rite, "tier");
            view.circleNode = RiteAr.Str(circle, "nodeId") ?? view.circleNode;
            view.circleRequired = RiteAr.Int(circle, "required");
            RiteAr.AddStrings(view.circleHolders, circle?["holderIds"]);
            view.mirrorNode = RiteAr.Str(rite, "mirrorNodeId") ?? view.mirrorNode;
            RiteAr.AddStrings(view.sitOut, rite?["sitOutIds"]);
            view.bossNode = RiteAr.Str(boss, "nodeId");
            view.suppressed = RiteAr.Bool(boss, "suppressed");
            view.suppressedMs = RiteAr.Int(boss, "suppressedRemainingMs");
            view.strikers = RiteAr.Int(boss, "suppressionStrikers", 1);
            view.recoveries = RiteAr.Int(boss, "recoveries");
            view.outcome = RiteAr.Str(boss, "outcome");
            return view;
        }

        private static bool AtStar(StarSpawnArView view) =>
            (view.phase == "R2" || view.phase == "R3") && view.lamps.Exists(l => l.node == view.nodeId);

        /// <summary>The card a mirror hold would name: during a grace, the same one as before.</summary>
        public static string Card(StarSpawnArView view, string chosen)
        {
            if (view.InGrace && view.callerId == view.playerId) return view.cardId;
            return view.cards.Exists(c => c.id == chosen && !c.struck) ? chosen : null;
        }

        /// <summary>The next unstruck card after the chosen one, for the one card button.</summary>
        public static string NextCard(StarSpawnArView view, string chosen)
        {
            var open = view.cards.FindAll(c => !c.struck);
            return open.Count == 0 ? null : open[(open.FindIndex(c => c.id == chosen) + 1) % open.Count].id;
        }

        public static bool CanChooseCard(StarSpawnArView view, bool gated) =>
            RiteAr.Idle(view, gated) && view.phase == "R3" && view.nodeId == view.mirrorNode && view.step == "idle" && !view.SitsOut;

        /// <summary>Which hold this seat's room offers, and why it cannot start yet (null = it can).</summary>
        private static string HoldHere(StarSpawnArView view, string chosen, out string label)
        {
            label = null;
            if (AtStar(view))
            {
                label = "Hold: light the lamp";
                return view.sky == "open" ? "lamp" : "The sky is dark. Wait.";
            }
            if (view.phase != "R3") return null;
            if (view.nodeId == view.circleNode && !view.solo)
            {
                label = "Hold the circle";
                return "circle";
            }
            if (view.nodeId != view.mirrorNode) return null;
            bool again = view.InGrace && view.callerId == view.playerId;
            string card = Card(view, chosen);
            label = card == null ? "Speak a name" : "Hold: speak " + view.CardName(card);
            if (view.step == "mirror" && view.callerId != view.playerId) return view.NameOf(view.callerId) + " is speaking";
            if (!again && view.SitsOut) return "You sit out: you cannot speak this name";
            if (view.alignments < view.alignmentTarget) return $"Too many false names ({view.alignments}/{view.alignmentTarget} stars)";
            if (!view.AllLit) return "All three lamps must burn";
            if (view.suppressed) return "Stunned: nothing counts yet";
            if (!view.CircleReady(view.playerId)) return $"Waiting for the circle: {view.circleRequired} needed";
            return card == null ? "Choose a name first" : "mirror";
        }

        public static RiteCommand Hold(StarSpawnArView view, bool gated, string chosen = null)
        {
            if (!RiteAr.Idle(view, gated) || view.holdReadyMs > 0) return default;
            switch (HoldHere(view, chosen, out _))
            {
                case "lamp": return new RiteCommand("beginLamp", LampKind);
                case "circle": return new RiteCommand("beginCircle", CircleKind);
                case "mirror":
                    return new RiteCommand("beginMirror", MirrorKind, "cardId", Card(view, chosen), view.attemptId);
                default: return default;
            }
        }

        public static string HoldLabel(StarSpawnArView view, bool gated, string chosen, out bool enabled)
        {
            enabled = false;
            if (!RiteAr.Idle(view, gated)) return null;
            string state = HoldHere(view, chosen, out string label);
            if (state == null) return null;
            if (view.holdReadyMs > 0) return $"Hold again in {RiteAr.Seconds(view.holdReadyMs)}s";
            if (state != "lamp" && state != "circle" && state != "mirror") return state;
            enabled = true;
            return label;
        }

        public static RiteCommand Finish(StarSpawnArView view)
        {
            if (!RiteAr.CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.suppressed) return default;
            if (view.holdKind == LampKind)
                return view.holdRemainingMs == 0 ? new RiteCommand("finishLamp", key: "channelId", value: view.holdId) : default;
            return view.holdKind == MirrorKind && view.step == "mirror" && view.callerId == view.playerId &&
                view.creditMs >= view.durationMs && view.CircleReady(view.playerId)
                ? new RiteCommand("finishMirror", key: "channelId", value: view.holdId, attempt: view.attemptId) : default;
        }

        public static void Markers(StarSpawnArView view, List<RiteMarker> into)
        {
            if (!view.active || (view.phase != "R2" && view.phase != "R3")) return;
            foreach (var lamp in view.lamps)
                into.Add(new RiteMarker(lamp.node, lamp.burnMs > 0 ? $"Lamp {RiteAr.Seconds(lamp.burnMs)}s" :
                    lamp.litOnce ? "Lamp out" : "Lamp", 1.2f, new Color(1f, 0.85f, 0.4f)));
            if (view.phase != "R3") return;
            var rite = new Color(0.8f, 0.6f, 1f);
            into.Add(new RiteMarker(view.bossNode, view.suppressed ? "Stunned" : "THE STAR-SPAWN", 1.8f,
                new Color(0.6f, 1f, 0.5f), "star-spawn", "THE STAR-SPAWN"));
            if (!view.solo)
                into.Add(new RiteMarker(view.circleNode, $"Circle {view.circleHolders.Count}/{view.circleRequired}", 1.2f, rite));
            into.Add(new RiteMarker(view.mirrorNode, "Mirror", 1.2f, rite));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "STARS_CAME_RIGHT": return "the stars came right";
                case "STAR_SPAWN_RECOVERED_X3": return "it recovered three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string Status(StarSpawnArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE STAR-SPAWN IS BANISHED";
            if (view.phase == "FAILED") return "IT WAKES · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: light each star-lamp once";
                if (view.phase == "BREATHER_2") return "Next: the countdown · find the true name";
                return "BEFORE THE STARS COME RIGHT\n" + (view.solo ? "Solo: hard" : "Keep the lamps burning, then speak the name");
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the husks" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Light each lamp once" :
                "STAGE 3 · Name it";
            if (view.phase == "R3" && view.countdownMs >= 0) status += $" · stars come right in {RiteAr.Seconds(view.countdownMs)}s";
            else if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";

            if (view.phase != "R1")
            {
                var lamps = new List<string>();
                foreach (var lamp in view.lamps)
                    lamps.Add(RiteAr.Place(lamp.node) + (lamp.burnMs > 0 ? $" {RiteAr.Seconds(lamp.burnMs)}s" :
                        view.phase == "R2" && lamp.litOnce ? " out (done)" : " out"));
                status += "\n" + (view.sky == "dark" ? $"Sky dark {RiteAr.Seconds(view.darkMs)}s" : "Sky open") +
                    " · Lamps: " + string.Join(" · ", lamps);
            }
            if (view.phase == "R3") status += "\n" + RiteLines(view);
            if (view.suppressed) status += $"\nStunned {RiteAr.Seconds(view.suppressedMs)}s: nothing counts, the countdown runs on";
            else if (view.phase == "R3")
                status += $"\nA stun takes {view.strikers} striker" + (view.strikers == 1 ? "" : "s") +
                    (view.recoveries > 0 ? $" · it has recovered {view.recoveries}/3" : "");
            if (view.incomingMs >= 0)
                status += (view.incomingBoss ? "\nDREAM WEIGHT ON YOU" : "\nHUSK ATTACK") + (!string.IsNullOrEmpty(view.holdId)
                    ? " · let go to sidestep" : view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (!string.IsNullOrEmpty(view.holdId)) status += "\nKeep your hands and phone still, finger down";
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string RiteLines(StarSpawnArView view)
        {
            var left = new List<string>();
            var struck = new List<string>();
            foreach (var card in view.cards) (card.struck ? struck : left).Add(card.name);
            string lines = "Names left: " + string.Join(", ", left) +
                (struck.Count > 0 ? " · struck: " + string.Join(", ", struck) : "");
            lines += view.solo ? "\nAlone: no circle needed" :
                $"\nCircle at {RiteAr.Place(view.circleNode)}: {view.circleHolders.Count} holding, {view.circleRequired} needed";
            if (view.step == "mirror")
            {
                string caller = view.callerId == view.playerId ? "You speak" : view.NameOf(view.callerId) + " speaks";
                lines += $"\n{caller} {view.CardName(view.cardId)} · {RiteAr.Percent(view.creditMs, view.durationMs)}%";
                if (view.InGrace) lines += $" · GRACE {RiteAr.Seconds(view.graceMs)}s: get back to it";
            }
            else if (view.alignments >= view.alignmentTarget && view.AllLit && left.Count >= 2)
                lines += $"\nSpeak now, or hold the sky {RiteAr.Seconds(view.holdOutTargetMs - view.holdOutMs)}s for one more name to fall";
            else
                lines += $"\nStars aligned {view.alignments}/{view.alignmentTarget} · speak at {RiteAr.Place(view.mirrorNode)}";
            if (view.SitsOut) lines += "\nYou sit out: your last name or circle failed. You may still hold the circle.";
            return lines;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "SKY_DARK": return "The sky is dark. Lamps will not light yet.";
                case "NOT_AT_STAR": return "Stand at a star-point to light a lamp.";
                case "RITUAL_BLOCKED": return "Not yet: the rite is not ready for that.";
                case "SPEAKER_SITS_OUT": return "You sit out this name. Another hero speaks; you may hold the circle.";
                case "STAR_SPAWN_SUPPRESSED": return "It is stunned. Strikes do nothing until it wakes.";
                case "ALREADY_COMPLETED": return "It is already banished.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds before holding or reviving again.";
                case "COOLDOWN": return "Strike is cooling down.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when it finished or the rite moved on.</summary>
        public static string BrokeText(StarSpawnArView previous, StarSpawnArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused || previous.attemptId != next.attemptId) return null;
            if (previous.holdKind == LampKind)
                return next.lamps.Exists(l => l.node == previous.holdNode && l.burnMs > 0) && previous.holdRemainingMs < 500 ? null :
                    next.sky == "dark" ? "The sky went dark." : "Your hold broke. Keep your hands and phone still.";
            return previous.holdKind == CircleKind
                ? "Your hold broke. A circle lasts 20s at most; moving breaks it sooner. Press again shortly."
                : "Your hold broke. Keep your hands and phone still.";
        }

        public static void Cues(StarSpawnArView previous, StarSpawnArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE STAR-SPAWN IS BANISHED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT WAKES · " + FailureText(next.outcome));
                return;
            }
            foreach (var card in next.cards)
                if (card.struck && previous.cards.Exists(c => c.id == card.id && !c.struck)) cues.Add("A false name falls: " + card.name);
            if (previous.sky == "open" && next.sky == "dark") cues.Add("The sky goes dark");
            if (next.tier > previous.tier) cues.Add("The rite fails · it grows stronger");
            if (!previous.InGrace && next.InGrace) cues.Add("A hold slipped: get back to it");
            if (!previous.suppressed && next.suppressed) cues.Add("It is stunned");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class StarSpawnArPresenter : RiteArPresenter
    {
        private string chosen;

        public StarSpawnArView CurrentView => (StarSpawnArView)View;
        protected override string Title => "StarSpawn";
        protected override int SortingOrder => 476;
        protected override HudBand HoldBand => HauntArHudBands.StarSpawnHoldBand;

        protected override void BuildTaps()
        {
            AddTap("Revive", HauntArHudBands.StarSpawnRescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Strike it", HauntArHudBands.StarSpawnBossBand, 1f,
                () => RiteAr.Strike(View, TapGated, StarSpawnArLogic.BossId, true), _ => "Strike it");
            AddTap("Strike husk", HauntArHudBands.StarSpawnStrikeBand, 1f,
                () => RiteAr.Strike(View, TapGated, StarSpawnArLogic.BossId, false), _ => "Strike husk", slash: true);
            AddTap("Sidestep", HauntArHudBands.StarSpawnDodgeBand, 0.5f, () => RiteAr.Dodge(View, TapGated), _ => "Sidestep now");
            AddTap("Name", HauntArHudBands.StarSpawnCardBand, 0f,
                () => StarSpawnArLogic.CanChooseCard(CurrentView, TapGated) ? new RiteCommand("local:card") : default,
                _ => StarSpawnArLogic.Card(CurrentView, chosen) == null ? "Choose a name" :
                    "Name: " + CurrentView.CardName(chosen) + " · change");
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) =>
            StarSpawnArLogic.Markers((StarSpawnArView)view, into);

        protected override void OnLocal(string type) => chosen = StarSpawnArLogic.NextCard(CurrentView, chosen);

        protected override void OnView(RiteView previous, RiteView next)
        {
            if (previous.phase != next.phase) chosen = null;
        }

        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            StarSpawnArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) =>
            StarSpawnArLogic.Hold((StarSpawnArView)view, gated, chosen);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            StarSpawnArLogic.HoldLabel((StarSpawnArView)view, gated, chosen, out enabled);
        protected override string HeldLabel(RiteView view) =>
            view.holdKind == StarSpawnArLogic.LampKind ? "Lighting · keep still" :
            view.holdKind == StarSpawnArLogic.MirrorKind ? "Speaking the name · keep still" : "Holding the circle · keep still";
        protected override RiteCommand Finish(RiteView view) => StarSpawnArLogic.Finish((StarSpawnArView)view);
        protected override string Status(RiteView view) => StarSpawnArLogic.Status((StarSpawnArView)view);
        protected override string ErrorText(string code) => StarSpawnArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) =>
            StarSpawnArLogic.BrokeText((StarSpawnArView)previous, (StarSpawnArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            StarSpawnArLogic.Cues((StarSpawnArView)previous, (StarSpawnArView)next, cues);
    }
}
