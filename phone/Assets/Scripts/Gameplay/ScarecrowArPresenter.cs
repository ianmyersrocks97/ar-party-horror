using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class ScarecrowArView : RiteView
    {
        // Public.
        public bool present;
        public string scareNode;
        public bool watched;
        public string watcherId;
        public int eyeLeftMs = -1;
        public bool crowded;
        public int lashInMs;
        public int rootedMs;
        public int shriekMs;
        public int knots;
        public int knotsNeeded = 3;
        public int frayedMs;
        public int knotLockMs;
        public int gates;
        public int gateLimit = 3;
        public int gazeReady;
        public int gazeNeeded;
        public string creakId;
        public string creakTo;
        public int creakMs;
        public readonly List<(string playerId, string kind, int creditMs, int durationMs)> holds =
            new List<(string, string, int, int)>();
        public readonly List<(string reviverId, string targetId, int remainingMs)> revives = new List<(string, string, int)>();
        // Private: this seat's own.
        public int myEyeMs;
        public int eyeLimitMs = 8000;
        public int restMs;
        public bool blinded;
        public bool lookAway;
        public bool onTarget;
        public bool watching;
        public bool myGazeReady;
        public int creditMs;
        public string incomingKind;

        public bool EyesShut => blinded || shriekMs > 0;
        /// <summary>A rooted scarecrow counts as watched for a lone player.</summary>
        public bool Counting => watched || (solo && rootedMs > 0);
    }

    /// <summary>
    /// H0-04 Scarecrow (scenario H0-04.dont-look-away) phone verbs. There is no gaze or motion verb: the host works out aim from
    /// the pose stream. Only this seat's own aim is ever shown; the frames carry no other seat's camera or tracking state.
    /// </summary>
    public static class ScarecrowArLogic
    {
        public const string ScenarioId = "H0-04.dont-look-away";
        public const string BossId = "scarecrow";
        public const string CutKind = "scarecrow-cut";
        public const string PullKind = "scarecrow-pull";
        public const float MarkerHeight = 1.4f;

        // Four buttons share the free area. Strike is shorter because of the spotter badge below it.
        public static readonly HudBand HoldBand = new HudBand(0.03f, 0.177f, 0.3225f, 0.2575f);
        public static readonly HudBand DodgeBand = new HudBand(0.3375f, 0.177f, 0.63f, 0.2575f);
        public static readonly HudBand RescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.173f);
        public static readonly HudBand StrikeBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.173f);

        public static ScarecrowArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new ScarecrowArView();
            return Parse(snapshot);
        }

        public static ScarecrowArView Parse(JObject snapshot)
        {
            var view = new ScarecrowArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var self = snapshot["you"] as JObject;
            var scare = haunt?["scarecrow"] as JObject;
            view.present = RiteAr.Bool(scare, "present");
            view.scareNode = RiteAr.Str(scare, "nodeId");
            view.watched = RiteAr.Bool(scare, "watched");
            view.watcherId = RiteAr.Str(scare, "watcherId");
            view.eyeLeftMs = RiteAr.Int(scare, "eyeLeftMs", -1);
            view.crowded = RiteAr.Bool(scare, "crowded");
            view.lashInMs = RiteAr.Int(scare, "lashInMs");
            view.rootedMs = RiteAr.Int(scare, "rootedMs");
            view.shriekMs = RiteAr.Int(scare, "shriekMs");
            view.attemptId = RiteAr.Str(scare, "attemptId");
            view.knots = RiteAr.Int(scare, "knots");
            view.knotsNeeded = RiteAr.Int(scare, "knotsNeeded", 3);
            view.frayedMs = RiteAr.Int(scare, "frayedMs");
            view.knotLockMs = RiteAr.Int(scare, "knotLockMs");
            view.gates = RiteAr.Int(scare, "gates");
            view.gateLimit = RiteAr.Int(scare, "gateLimit", 3);
            view.outcome = RiteAr.Str(scare, "outcome");
            view.gazeReady = (haunt?["gazeReadyIds"] as JArray)?.Count ?? 0;
            view.gazeNeeded = RiteAr.Int(haunt, "gazeNeeded");

            view.myEyeMs = RiteAr.Int(self, "eyeMs");
            view.eyeLimitMs = RiteAr.Int(self, "eyeLimitMs", 8000);
            view.restMs = RiteAr.Int(self, "restRemainingMs");
            view.blinded = RiteAr.Bool(self, "blinded");
            view.lookAway = RiteAr.Bool(self, "lookAway");
            view.onTarget = RiteAr.Bool(self, "onTarget");
            view.watching = RiteAr.Bool(self, "watching");
            view.myGazeReady = RiteAr.Bool(self, "gazeReady");
            view.creditMs = RiteAr.Int(self?["hold"] as JObject, "creditMs");

            if (haunt?["holds"] is JArray holds)
                foreach (JObject hold in holds.Children<JObject>())
                    view.holds.Add((RiteAr.Str(hold, "playerId"), RiteAr.Str(hold, "kind"), RiteAr.Int(hold, "creditMs"),
                        RiteAr.Int(hold, "durationMs")));
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                    view.revives.Add((RiteAr.Str(revive, "reviverId"), RiteAr.Str(revive, "targetId"),
                        RiteAr.Int(revive, "remainingMs")));

            int soonest = -1;
            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int ms = RiteAr.Int(attack, "hitInMs", -1);
                    if (ms < 0) continue;
                    string kind = RiteAr.Str(attack, "kind");
                    if (kind == "scythe" && attack["nodeIds"] is JArray path && path.Count > 1)
                    {
                        view.creakId = RiteAr.Str(attack, "id");
                        view.creakTo = RiteAr.Str(path[1]);
                        view.creakMs = ms;
                    }
                    if (string.IsNullOrEmpty(view.playerId) || RiteAr.Str(attack, "targetId") != view.playerId ||
                        (soonest >= 0 && ms >= soonest)) continue;
                    soonest = ms;
                    view.incomingKind = kind;
                }

            // Only offer a friend nobody else is reviving, so a crowd does not pile in.
            view.reviveTarget = null;
            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = RiteAr.Str(player, "id");
                    if (id == null || id == view.playerId || !view.downedIds.Contains(id) || !RiteAr.Bool(player, "connected") ||
                        !view.near.Contains(RiteAr.Str(player, "nodeId")) || view.revives.Exists(r => r.targetId == id)) continue;
                    view.reviveTarget = id;
                    break;
                }
            return view;
        }

        /// <summary>"cut", "pull" or null: what the scarecrow offers in this round.</summary>
        private static string Objective(ScarecrowArView view)
        {
            if (!view.present || (view.phase != "R2" && view.phase != "R3")) return null;
            if (view.knots < view.knotsNeeded) return "cut";
            return view.phase == "R3" ? "pull" : null;
        }

        /// <summary>Why the objective cannot start from here, or null.</summary>
        private static string Blocked(ScarecrowArView view, string objective)
        {
            if (view.nodeId != view.scareNode)
                return $"{(objective == "cut" ? "Cut" : "Pull")}: go to {RiteAr.Place(view.scareNode)}";
            if (view.phase == "R3" && view.knotLockMs > 0)
                return $"{(objective == "cut" ? "Knot" : "Heart")} locked {RiteAr.Seconds(view.knotLockMs)}s";
            return view.holdReadyMs > 0 ? $"Hold again in {RiteAr.Seconds(view.holdReadyMs)}s" : null;
        }

        public static RiteCommand Hold(ScarecrowArView view, bool gated)
        {
            string objective = Objective(view);
            if (!RiteAr.Idle(view, gated) || objective == null || Blocked(view, objective) != null) return default;
            return objective == "cut"
                ? new RiteCommand("beginCut", CutKind, "attemptId", view.attemptId)
                : new RiteCommand("beginPull", PullKind, "attemptId", view.attemptId);
        }

        public static string HoldLabel(ScarecrowArView view, bool gated, out bool enabled)
        {
            enabled = false;
            string objective = Objective(view);
            if (!RiteAr.Idle(view, gated) || objective == null) return null;
            string blocked = Blocked(view, objective);
            if (blocked != null) return blocked;
            enabled = true;
            string label = objective == "cut" ? $"Hold: cut knot {view.knots + 1}" : "Hold: pull the heart";
            if (view.watching) return label + " (you stop watching)";
            return view.Counting ? label : label + " (needs a watcher)";
        }

        public static string HeldLabel(ScarecrowArView view)
        {
            if (view.holdRemainingMs == 0) return "FINISHING · keep holding";
            string verb = view.holdKind == PullKind ? "Pulling" : "Cutting";
            int percent = RiteAr.Percent(view.creditMs, view.creditMs + Math.Max(0, view.holdRemainingMs));
            return view.Counting ? $"{verb} {percent}% · keep holding" : $"PAUSED {percent}% · nobody is watching";
        }

        public static RiteCommand Finish(ScarecrowArView view)
        {
            if (!RiteAr.CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.holdRemainingMs != 0) return default;
            string type = view.holdKind == CutKind ? "finishCut" : view.holdKind == PullKind ? "finishPull" : null;
            return type == null ? default : new RiteCommand(type, key: "channelId", value: view.holdId, attempt: view.attemptId);
        }

        public static void Markers(ScarecrowArView view, List<RiteMarker> into)
        {
            if (!view.active || !view.Play || !view.present || string.IsNullOrEmpty(view.scareNode)) return;
            string state = view.rootedMs > 0 ? $"rooted {RiteAr.Seconds(view.rootedMs)}s" : view.watched ? "watched" : "UNWATCHED";
            // Straight above the bound position: the host's aim test is horizontal.
            into.Add(new RiteMarker(view.scareNode, "SCARECROW\n" + state, MarkerHeight,
                view.watched || view.rootedMs > 0 ? new Color(0.6f, 1f, 0.7f) : new Color(1f, 0.3f, 0.3f), "scarecrow", null));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "SCARECROW_AT_GATE_X3": return "it reached the gate three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string AttackName(string kind) =>
            kind == "lash" ? "LASH" : kind == "dive" ? "CROW DIVE" : "SCYTHE";

        private static string Who(ScarecrowArView view, string id) => id == view.playerId ? "you" : view.NameOf(id);

        public static string Status(ScarecrowArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP\nAim at the scarecrow again after the host resumes";
            if (view.hostPaused) return "HOST PAUSED\nAim at the scarecrow again after the host is back";
            if (view.phase == "COMPLETE") return "THE SCARECROW IS UNSTUFFED";
            if (view.phase == "FAILED") return "THE SCARECROW WINS · " + FailureText(view.outcome);
            var lines = new List<string>();
            if (!view.Play)
            {
                lines.Add(view.phase == "BREATHER_1" ? "Next: keep your eyes on it and cut a practice knot" :
                    view.phase == "BREATHER_2" ? "Next: three knots, then pull the heart" : "DON'T LOOK AWAY");
                lines.Add("It cannot move while a phone watches it. Eyes last 8s.");
                if (view.solo) lines.Add("Solo: hard. " + SoloTrick);
                if (view.phase == "PREP")
                {
                    lines.Add($"Phones ready to watch: {view.gazeReady}/{view.gazeNeeded}");
                    lines.Add(view.myGazeReady ? "Your phone is ready" : "Point your phone at the room so it can get ready");
                }
                return string.Join("\n", lines);
            }

            string header = view.phase == "R1" ? "STAGE 1 · Shoo the crows" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · one practice knot" : "STAGE 3 · Unstuff it";
            if (view.present)
            {
                header += $" · knots {view.knots}/{view.knotsNeeded}";
                if (view.phase == "R3") header += $" · gates {view.gates}/{view.gateLimit}";
            }
            if (view.roundRemainingMs >= 0) header += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";
            if (view.solo) header += " · Solo: hard";
            lines.Add(header);

            if (view.downed)
            {
                var helper = view.revives.Find(r => r.targetId == view.playerId);
                lines.Add(helper.reviverId == null ? "DOWNED · A teammate within one room can revive you" :
                    $"DOWNED · {view.NameOf(helper.reviverId)} is reviving you {RiteAr.Seconds(helper.remainingMs)}s");
            }
            else if (view.incomingMs >= 0) lines.Add(Warning(view));

            if (view.present) Watch(view, lines);

            foreach (string id in view.downedIds)
            {
                if (id == view.playerId) continue;
                var revive = view.revives.Find(r => r.targetId == id);
                lines.Add(revive.reviverId == null ? view.NameOf(id) + " is down: one teammate revive them" :
                    revive.reviverId == view.playerId ? $"Reviving {view.NameOf(id)} · {RiteAr.Seconds(revive.remainingMs)}s" :
                    $"{view.NameOf(revive.reviverId)} is ALREADY reviving {view.NameOf(id)}: leave it to them");
            }
            foreach (var hold in view.holds)
                if (hold.playerId != view.playerId)
                    lines.Add($"{view.NameOf(hold.playerId)} is {(hold.kind == PullKind ? "pulling" : "cutting")} " +
                        $"{RiteAr.Percent(hold.creditMs, hold.durationMs)}%");
            return string.Join("\n", lines);
        }

        private const string SoloTrick = "Watch it 4s, then look away: it stays rooted 6s. Dash in, cut, look back.";

        private static string Warning(ScarecrowArView view)
        {
            string line = $"{AttackName(view.incomingKind)} AT YOU {RiteAr.Seconds(view.incomingMs)}s";
            if (view.holdKind == PullKind) return line + " · pulling protects you: keep holding";
            if (view.holdKind == CutKind) return line + " · no sidestep while cutting: let go first";
            if (view.reviving) return line + " · no sidestep while reviving: cancel first";
            line += view.canSidestep ? " · Sidestep now" : " · sidestep in the last half second";
            return view.incomingKind == "lash" ? line + " (watching will not stop it)" : line;
        }

        private static void Watch(ScarecrowArView view, List<string> lines)
        {
            string at = "Scarecrow at " + RiteAr.Place(view.scareNode) + " · ";
            if (view.watched)
                at += $"eyes on it: {Who(view, view.watcherId)}" +
                    (view.eyeLeftMs >= 0 ? $" ({RiteAr.Seconds(view.eyeLeftMs)}s left)" : "");
            else at += view.rootedMs > 0 ? "UNWATCHED" : "UNWATCHED: it can move";
            if (view.rootedMs > 0) at += $" · rooted {RiteAr.Seconds(view.rootedMs)}s";
            lines.Add(at);
            if (view.creakTo != null)
                lines.Add($"CREAK: it hops to {RiteAr.Place(view.creakTo)} in {RiteAr.Seconds(view.creakMs)}s · aim at it to stop it");

            if (!view.downed)
            {
                int left = view.eyeLimitMs - view.myEyeMs;
                if (view.shriekMs > 0) lines.Add($"SHRIEK: eyes shut {RiteAr.Seconds(view.shriekMs)}s");
                else if (view.blinded) lines.Add($"Your eyes gave out · back in {RiteAr.Seconds(view.restMs)}s");
                else if (view.watching) lines.Add($"YOU ARE WATCHING · your eyes {RiteAr.Seconds(left)}s");
                else
                {
                    string mine = !view.near.Contains(view.scareNode) ? "You are too far to watch: get within one room" :
                        !string.IsNullOrEmpty(view.holdId) || view.reviving ? "Busy: your eyes do not count" :
                        view.lookAway ? "Not watching" :
                        view.onTarget ? "You are aimed at it (backup)" : "You are not watching: aim at it";
                    mine += $" · your eyes {RiteAr.Seconds(left)}s";
                    if (view.myEyeMs > 0 && view.restMs > 0) mine += $" · full after {RiteAr.Seconds(view.restMs)}s not watching";
                    lines.Add(mine);
                }
                if (view.lookAway) lines.Add("LOOK AWAY: turn the phone right round, then aim again");
            }

            if (view.crowded)
                lines.Add($"TOO MANY EYES · lash in {RiteAr.Seconds(view.lashInMs)}s · " +
                    (view.watching ? "tell the others to look away" : view.onTarget ? "YOU look away" : "stay off it"));
            if (view.knotLockMs > 0)
                lines.Add($"Next {(view.knots < view.knotsNeeded ? "knot" : "heart pull")} unlocks in {RiteAr.Seconds(view.knotLockMs)}s");
            if (view.frayedMs > 0 && string.IsNullOrEmpty(view.holdId)) lines.Add($"Frayed: {RiteAr.Seconds(view.frayedMs)}s already done");
            if (view.solo) lines.Add(SoloTrick);
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "BOSS_IMMUNE": return "Straw does not care. Cut the knots.";
                case "KNOTS_DONE": return "Every knot is cut.";
                case "KNOTS_REMAIN": return "Cut every knot first.";
                case "KNOT_LOCKED": return "Still locked. Wait for the countdown.";
                case "NO_GAZE_POSE": return "Not enough phones are ready to watch. Point them at the room with tracking on.";
                case "NOT_STOPPED": return "Nothing is stopped.";
                case "INVALID_LAYOUT": return "This room layout cannot host the haunt.";
                case "HOLD_TOO_SHORT": return "It only counts while someone watches.";
                case "STALE_ATTEMPT": return "The scarecrow has moved on. Try again.";
                case "COOLDOWN": return "Not ready yet. Wait a moment.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when it was this phone's own finish.</summary>
        public static string BrokeText(ScarecrowArView previous, ScarecrowArView next)
        {
            if (previous.holdId == null || next.holdId != null || next.downed || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused) return null;
            if (next.knots > previous.knots) return previous.holdRemainingMs == 0 ? null : "Another hero cut that knot first.";
            string what = previous.holdKind == PullKind ? "pull" : "cut";
            if (previous.attemptId != next.attemptId) return $"It hopped away: your {what} ended.";
            return $"Your {what} ended (a cut lasts 20s at most, a pull 8s). Press again shortly.";
        }

        public static void Cues(ScarecrowArView previous, ScarecrowArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE SCARECROW IS UNSTUFFED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE SCARECROW WINS · " + FailureText(next.outcome));
                return;
            }
            if (next.knots > previous.knots) cues.Add("A knot is cut");
            if (next.gates > previous.gates) cues.Add("It reached the gate");
            else if (next.present && previous.scareNode != next.scareNode) cues.Add("It hopped to " + RiteAr.Place(next.scareNode));
            if (next.creakId != null && previous.creakId != next.creakId) cues.Add("It creaks: somebody aim at it");
            if (!previous.watching && next.watching) cues.Add("The watch is yours");
            if (previous.watching && !next.watching) cues.Add(next.lookAway ? "LOOK AWAY" : "You lost the watch");
            if (!previous.crowded && next.crowded) cues.Add("TOO MANY EYES");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class ScarecrowArPresenter : RiteArPresenter
    {
        public ScarecrowArView CurrentView => (ScarecrowArView)View;
        protected override string Title => "Scarecrow";
        protected override int SortingOrder => 482;
        protected override HudBand HoldBand => ScarecrowArLogic.HoldBand;

        protected override void BuildTaps()
        {
            AddTap("Revive", ScarecrowArLogic.RescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Strike crow", ScarecrowArLogic.StrikeBand, 1f,
                () => RiteAr.Strike(View, TapGated, ScarecrowArLogic.BossId, false), _ => "Strike crow", slash: true);
            AddTap("Sidestep", ScarecrowArLogic.DodgeBand, 0.5f, () => RiteAr.Dodge(View, TapGated), _ => "Sidestep now");
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) =>
            ScarecrowArLogic.Markers((ScarecrowArView)view, into);
        protected override string IncomingCue(RiteView view) =>
            ScarecrowArLogic.AttackName(((ScarecrowArView)view).incomingKind) + " coming at you";
        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            ScarecrowArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) =>
            ScarecrowArLogic.Hold((ScarecrowArView)view, gated);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            ScarecrowArLogic.HoldLabel((ScarecrowArView)view, gated, out enabled);
        protected override string HeldLabel(RiteView view) => ScarecrowArLogic.HeldLabel((ScarecrowArView)view);
        protected override RiteCommand Finish(RiteView view) => ScarecrowArLogic.Finish((ScarecrowArView)view);
        protected override string Status(RiteView view) => ScarecrowArLogic.Status((ScarecrowArView)view);
        protected override string ErrorText(string code) => ScarecrowArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) =>
            ScarecrowArLogic.BrokeText((ScarecrowArView)previous, (ScarecrowArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            ScarecrowArLogic.Cues((ScarecrowArView)previous, (ScarecrowArView)next, cues);
    }
}
