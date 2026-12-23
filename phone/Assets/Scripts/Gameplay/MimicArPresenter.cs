using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class MimicArView : RiteView
    {
        public bool stillFresh;
        /// <summary>Null while it is in the vents.</summary>
        public string androidNode;
        public string androidState;
        public readonly List<string> path = new List<string>();
        public int nextStepMs = -1;
        public int searchMs = -1;
        public int ventsMs = -1;
        public int stunnedMs;
        public int callAttempt;
        public string ventNode = "spine";
        public readonly List<string> callRooms = new List<string>();
        public readonly List<string> secondRooms = new List<string>();
        public readonly List<string> usedRooms = new List<string>();
        public int nextCall = 1;
        public int tryNumber;
        public string callerId;
        public int soundsMs = -1;
        public readonly List<string> practicePath = new List<string>();
        public string breakerHolder;
        public bool jammed;
        public bool down;
        public int windowMs = -1;
        public string captorId;
        public bool coreOut;
        public int coreOpenMs = -1;
        public bool shutdown;
        public int creditMs;
        public int durationMs = 5000;
        public int holders;
        public int required;

        public bool Stunned => androidState == "SUPPRESSED";
    }

    /// <summary>
    /// H10-02 Android Mimic (scenario H10-02.third-call) phone verbs. No verb takes a room (a call sounds from the caller's node) and
    /// there is no motion verb: the host derives stillness from the pose stream. Reach is worked out from the public nodes.
    /// </summary>
    public static class MimicArLogic
    {
        public const string ScenarioId = "H10-02.third-call";
        public const string BossId = "android";
        public const string CallKind = "mimic-call";
        public const string CutKind = "mimic-cut";
        public const string CaptureKind = "mimic-capture";
        public const string CoreKind = "mimic-core";
        public const string DefuseKind = "mimic-defuse";

        public static MimicArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new MimicArView();
            return Parse(snapshot);
        }

        public static MimicArView Parse(JObject snapshot)
        {
            var view = new MimicArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var android = haunt?["android"] as JObject;
            var calls = haunt?["calls"] as JObject;
            var breaker = haunt?["breaker"] as JObject;
            var down = haunt?["down"] as JObject;
            var shutdown = haunt?["shutdown"] as JObject;
            view.stillFresh = RiteAr.Bool(snapshot["you"] as JObject, "stillFresh");
            view.outcome = RiteAr.Str(haunt, "outcome");
            view.androidNode = RiteAr.Str(android, "nodeId");
            view.androidState = RiteAr.Str(android, "state");
            RiteAr.AddStrings(view.path, android?["path"]);
            view.nextStepMs = RiteAr.Int(android, "nextStepInMs", -1);
            view.searchMs = RiteAr.Int(android, "searchRemainingMs", -1);
            view.ventsMs = RiteAr.Int(android, "ventsRemainingMs", -1);
            view.stunnedMs = RiteAr.Int(android, "suppressedRemainingMs");
            view.callAttempt = RiteAr.Int(calls, "attemptId");
            view.ventNode = RiteAr.Str(calls, "ventNodeId") ?? view.ventNode;
            RiteAr.AddStrings(view.callRooms, calls?["callRooms"]);
            RiteAr.AddStrings(view.secondRooms, calls?["secondRooms"]);
            RiteAr.AddStrings(view.usedRooms, calls?["usedRooms"]);
            view.nextCall = RiteAr.Int(calls, "next", 1);
            view.tryNumber = RiteAr.Int(calls, "try");
            view.callerId = RiteAr.Str(calls, "caller");
            view.soundsMs = RiteAr.Int(calls, "soundsInMs", -1);
            RiteAr.AddStrings(view.practicePath, (calls?["practice"] as JObject)?["path"]);
            view.breakerHolder = RiteAr.Str(breaker, "heldBy");
            view.jammed = RiteAr.Bool(breaker, "jammed");
            view.down = down != null;
            view.windowMs = RiteAr.Int(down, "windowRemainingMs", -1);
            view.captorId = RiteAr.Str(down, "captorId");
            view.coreOut = RiteAr.Bool(down, "coreOut");
            view.coreOpenMs = RiteAr.Int(down, "coreOpenInMs", -1);
            view.shutdown = shutdown != null;
            view.creditMs = RiteAr.Int(shutdown, "creditMs");
            view.durationMs = Math.Max(1, RiteAr.Int(shutdown, "durationMs", 5000));
            view.holders = RiteAr.Int(shutdown, "holders");
            view.required = RiteAr.Int(shutdown, "required");

            // The host sends no strikeTargets here: sparks, and the android in stage 3, within one hop.
            if (view.Play && !view.downed)
            {
                if (haunt?["enemies"] is JArray enemies)
                    foreach (JObject enemy in enemies.Children<JObject>())
                        if (view.near.Contains(RiteAr.Str(enemy, "nodeId"))) view.strikeTargets.Add(RiteAr.Str(enemy, "id"));
                if (view.phase == "R3" && !view.down && !view.Stunned && view.androidNode != null &&
                    view.near.Contains(view.androidNode)) view.strikeTargets.Add(BossId);
            }
            return view;
        }

        private static JObject Attempt(MimicArView view) => new JObject { ["attemptId"] = view.callAttempt };

        /// <summary>Which hold this seat's room offers, or why it cannot start yet (null = nothing here).</summary>
        private static string HoldHere(MimicArView view, out string label)
        {
            label = null;
            if (view.phase != "R2" && view.phase != "R3") return null;
            if (view.nodeId == view.ventNode)
            {
                if (view.down)
                {
                    if (view.coreOut) { label = "Hold: shut it down"; return "defuse"; }
                    if (view.captorId == null) { label = "Hold: capture · phone still"; return "capture"; }
                    label = "Hold: pull the core";
                    return view.captorId != view.playerId && view.coreOpenMs > 0
                        ? $"{view.NameOf(view.captorId)} has the core for {RiteAr.Seconds(view.coreOpenMs)}s" : "core";
                }
                label = "Hold: breaker";
                if (view.jammed) return "A spark jams the breaker: strike it";
                if (view.callerId == view.playerId && view.names.Count > 1) return "You made the call: someone else must cut";
                return view.Stunned ? "It is stunned" : "cut";
            }

            if (!view.callRooms.Contains(view.nodeId)) return null;
            label = "Hold: call from this room";
            if (view.soundsMs >= 0) return "A call is already on its way";
            if (view.phase == "R3")
            {
                if (view.usedRooms.Contains(view.nodeId)) return "It will not fall for this room again";
                if (view.nextCall == 2 && !view.secondRooms.Contains(view.nodeId))
                    return "Call 2 must come from " + Places(view.secondRooms);
                if (view.androidState != "IDLE" && !view.Stunned) return "It cannot hear a call right now";
            }
            if (view.androidNode == view.nodeId) return "It is already in this room";
            return view.Stunned ? "It is stunned" : "call";
        }

        public static RiteCommand Hold(MimicArView view, bool gated)
        {
            if (!RiteAr.Idle(view, gated) || view.holdReadyMs > 0) return default;
            switch (HoldHere(view, out _))
            {
                case "call": return new RiteCommand("beginCall", CallKind, extra: Attempt(view));
                case "cut": return new RiteCommand("beginCut", CutKind);
                case "capture": return new RiteCommand("beginCapture", CaptureKind, extra: Attempt(view));
                case "core": return new RiteCommand("beginCore", CoreKind, extra: Attempt(view));
                case "defuse": return new RiteCommand("beginDefuse", DefuseKind);
                default: return default;
            }
        }

        public static string HoldLabel(MimicArView view, bool gated, out bool enabled)
        {
            enabled = false;
            if (!RiteAr.Idle(view, gated)) return null;
            string state = HoldHere(view, out string label);
            if (state == null) return null;
            if (view.holdReadyMs > 0) return $"Hold again in {RiteAr.Seconds(view.holdReadyMs)}s";
            if (state != "call" && state != "cut" && state != "capture" && state != "core" && state != "defuse") return state;
            enabled = true;
            return label;
        }

        /// <summary>A cut that does not land costs a cooldown, so in stage 3 it finishes only while the third call has the android
        /// on the vent.</summary>
        public static RiteCommand Finish(MimicArView view)
        {
            if (!RiteAr.CanAct(view, false) || string.IsNullOrEmpty(view.holdId)) return default;
            bool ready = view.holdRemainingMs == 0;
            switch (view.holdKind)
            {
                case CallKind: return ready ? Done("finishCall", view, Attempt(view)) : default;
                case CutKind:
                    return ready && (view.phase == "R2" || (view.callerId != null && view.androidState == "WALKING" &&
                        view.androidNode == view.ventNode)) ? Done("finishCut", view) : default;
                case CaptureKind: return ready ? Done("finishCapture", view, Attempt(view)) : default;
                case CoreKind: return ready ? Done("finishCore", view, Attempt(view)) : default;
                case DefuseKind:
                    return view.shutdown && view.creditMs >= view.durationMs && view.holders >= view.required
                        ? Done("finishDefuse", view) : default;
                default: return default;
            }
        }

        private static RiteCommand Done(string type, MimicArView view, JObject extra = null) =>
            new RiteCommand(type, key: "channelId", value: view.holdId, extra: extra);

        public static string HeldLabel(MimicArView view)
        {
            switch (view.holdKind)
            {
                case CallKind: return "Calling · keep holding";
                case CutKind:
                    return view.phase == "R3" && view.holdRemainingMs == 0 ? "Armed · waiting for it on the vent" : "Breaker · keep holding";
                case CaptureKind: return "Capture · hold the phone still";
                case CoreKind: return "Pulling the core · keep holding";
                default: return $"Shutting down · {view.required} holders needed";
            }
        }

        public static void Markers(MimicArView view, List<RiteMarker> into)
        {
            if (!view.active || (view.phase != "R2" && view.phase != "R3")) return;
            var metal = new Color(0.7f, 0.9f, 1f);
            var warn = new Color(1f, 0.7f, 0.3f);
            if (view.androidNode != null)
                into.Add(new RiteMarker(view.androidNode, view.down ? "DOWN" : view.Stunned ? "Stunned" : "THE MIMIC", 1.8f,
                    new Color(1f, 0.4f, 0.4f), "mimic", "THE MIMIC"));
            string vent = view.jammed ? "Breaker jammed" : "Breaker";
            if (view.down)
                vent = view.coreOut ? $"Shut down: {view.required} holders needed" :
                    view.windowMs >= 0 ? $"Down {RiteAr.Seconds(view.windowMs)}s" : "Down";
            into.Add(new RiteMarker(view.ventNode, vent, 1.2f, warn));
            foreach (string room in view.usedRooms) into.Add(new RiteMarker(room, "Room used", 0.8f, metal));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "THIRD_CALL_FAILED_X3": return "the third call failed three times";
                case "ANDROID_RECOVERED_X3": return "it recovered three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        private static string Places(List<string> rooms) => string.Join(", ", rooms.ConvertAll(RiteAr.Place));
        private static string Route(List<string> rooms) => string.Join(" → ", rooms.ConvertAll(RiteAr.Place));

        public static string Status(MimicArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE MIMIC IS SHUT DOWN";
            if (view.phase == "FAILED") return "IT ANSWERS THE DOOR · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: try a call and watch where it walks";
                if (view.phase == "BREATHER_2") return "Next: on the third call, cut the power as it crosses the vent";
                return "THE THIRD CALL\n" + (view.solo ? "Solo: hard" : "Call it over the vent, then cut the power");
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the sparks" :
                view.phase == "R2" ? "STAGE 2 · Practise a call" : "STAGE 3 · Drag it over the vent";
            if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";
            if (view.phase != "R1") status += "\n" + CallLines(view);
            if (view.down)
            {
                if (view.windowMs >= 0) status += $"\nIT IS DOWN · {RiteAr.Seconds(view.windowMs)}s left";
                status += view.coreOut ? $"\nCore out · shut down: {view.holders} holding, {view.required} holders needed · " +
                        $"{RiteAr.Percent(view.creditMs, view.durationMs)}%" :
                    view.captorId == null ? "\nCapture at the vent: hold still on screen" :
                    "\nCaptured by " + (view.captorId == view.playerId ? "you" : view.NameOf(view.captorId)) + " · pull the core";
            }
            if (view.holdKind == CaptureKind) status += view.stillFresh ? "\nStill: good, keep holding" : "\nHOLD THE PHONE STEADY";
            if (view.Stunned) status += $"\nStunned {RiteAr.Seconds(view.stunnedMs)}s";
            if (view.incomingMs >= 0)
                status += "\nATTACK ON YOUR ROOM" + (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string CallLines(MimicArView view)
        {
            string lines = "Android: " + (view.androidState == "VENTS" ? $"in the vents {RiteAr.Seconds(view.ventsMs)}s" :
                (view.androidState ?? "").ToLowerInvariant().Replace('_', ' ') +
                (view.androidNode == null ? "" : " at " + RiteAr.Place(view.androidNode)));
            if (view.path.Count > 0) lines += "\nPath: " + Route(view.path) +
                (view.nextStepMs >= 0 ? $" · next step {RiteAr.Seconds(view.nextStepMs)}s" : "");
            if (view.searchMs >= 0) lines += $"\nSearching {RiteAr.Seconds(view.searchMs)}s: it hears no call";
            if (view.phase == "R2" && view.practicePath.Count > 0) lines += "\nPractice walk: " + Route(view.practicePath);
            if (view.phase == "R3")
            {
                lines += view.nextCall >= 3 ? $"\nTHIRD CALL · try {view.tryNumber}/3" : $"\nNext: call {view.nextCall}";
                if (view.nextCall == 2) lines += " from " + Places(view.secondRooms);
                if (view.usedRooms.Count > 0) lines += "\nUsed rooms: " + Places(view.usedRooms);
                if (view.callerId != null)
                    lines += "\n" + (view.callerId == view.playerId ? "You" : view.NameOf(view.callerId)) + " made the third call";
                if (view.soundsMs >= 0) lines += $"\nThe call sounds in {RiteAr.Seconds(view.soundsMs)}s";
            }
            return lines + "\nBreaker at " + RiteAr.Place(view.ventNode) + ": " + (view.jammed ? "JAMMED by a spark" :
                view.breakerHolder == null ? "free" : view.breakerHolder == view.playerId ? "you hold it" :
                view.NameOf(view.breakerHolder) + " holds it");
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "ALREADY_DONE": return "It is already captured.";
                case "ANDROID_ALREADY_HERE": return "It is already in that room.";
                case "ANDROID_BUSY": return "It cannot hear a call right now.";
                case "ANDROID_STUNNED": return "It is stunned. Wait.";
                case "ANDROID_SUPPRESSED": return "It is stunned. Strikes do nothing until it wakes.";
                case "BREAKER_JAMMED": return "A spark jams the breaker. Strike it first.";
                case "CALLER_CANNOT_CUT": return "You made the call. Someone else must cut.";
                case "CALL_IN_PROGRESS": return "One call at a time.";
                case "COOLDOWN": return "Too soon. Wait a few seconds.";
                case "CUT_OVERLOADED": return "Held too long: the breaker tripped.";
                case "DEFUSE_INCOMPLETE": return "Not enough holders yet.";
                case "NOT_A_CALL_ROOM": return "No call can be made from here.";
                case "NOT_A_SECOND_ROOM": return "The second call must come from beside the vent.";
                case "NOT_DOWN": return "It is not down.";
                case "NOT_READY": return "The core is still in.";
                case "NOT_STILL": return "Hold the phone still.";
                case "NO_PROOF": return "Capture it first.";
                case "ROLE_CONFLICT": return "Someone else must do this.";
                case "ROOM_USED": return "It will not fall for that room again.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds before holding again.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when it finished or the haunt moved on.</summary>
        public static string BrokeText(MimicArView previous, MimicArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused || previous.callAttempt != next.callAttempt ||
                previous.down != next.down || previous.coreOut != next.coreOut || previous.captorId != next.captorId) return null;
            switch (previous.holdKind)
            {
                case CutKind: return next.jammed ? "A spark jammed the breaker." : "The breaker hold ended.";
                case CaptureKind: return "Capture broke. Hold the phone steady.";
                default: return "Your hold broke. Press again shortly.";
            }
        }

        public static void Cues(MimicArView previous, MimicArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE MIMIC IS SHUT DOWN");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT ANSWERS THE DOOR · " + FailureText(next.outcome));
                return;
            }
            if (previous.androidState != "WALKING" && next.androidState == "WALKING") cues.Add("It walks to the call");
            if (previous.androidNode != next.androidNode && next.androidNode == next.ventNode) cues.Add("It is on the vent");
            if (!previous.down && next.down) cues.Add("The power cuts · it is down");
            if (previous.captorId == null && next.captorId != null) cues.Add("Captured");
            if (!previous.coreOut && next.coreOut) cues.Add("The core is out · shut it down");
            if (previous.androidState != "VENTS" && next.androidState == "VENTS") cues.Add("It slips into the vents");
            if (!previous.Stunned && next.Stunned) cues.Add("It is stunned");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class MimicArPresenter : RiteArPresenter
    {
        public MimicArView CurrentView => (MimicArView)View;
        protected override string Title => "Mimic";
        protected override int SortingOrder => 479;
        protected override HudBand HoldBand => HauntArHudBands.MimicHoldBand;

        protected override void BuildTaps()
        {
            AddTap("Revive", HauntArHudBands.MimicRescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Strike android", HauntArHudBands.MimicBossBand, 1f,
                () => RiteAr.Strike(View, TapGated, MimicArLogic.BossId, true), _ => "Strike the android");
            AddTap("Strike spark", HauntArHudBands.MimicStrikeBand, 1f,
                () => RiteAr.Strike(View, TapGated, MimicArLogic.BossId, false), _ => "Strike spark", slash: true);
            AddTap("Sidestep", HauntArHudBands.MimicDodgeBand, 0.5f, () => RiteAr.Dodge(View, TapGated), _ => "Sidestep now");
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) => MimicArLogic.Markers((MimicArView)view, into);
        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            MimicArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) => MimicArLogic.Hold((MimicArView)view, gated);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            MimicArLogic.HoldLabel((MimicArView)view, gated, out enabled);
        protected override string HeldLabel(RiteView view) => MimicArLogic.HeldLabel((MimicArView)view);
        protected override RiteCommand Finish(RiteView view) => MimicArLogic.Finish((MimicArView)view);
        protected override string Status(RiteView view) => MimicArLogic.Status((MimicArView)view);
        protected override string ErrorText(string code) => MimicArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) =>
            MimicArLogic.BrokeText((MimicArView)previous, (MimicArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            MimicArLogic.Cues((MimicArView)previous, (MimicArView)next, cues);
    }
}
