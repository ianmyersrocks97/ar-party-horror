using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class DeepOneArView : RiteView
    {
        /// <summary>Private: filled from <c>you</c>, so only the Reader's phone ever has any.</summary>
        public readonly List<string> glyphs = new List<string>();
        public readonly List<(string id, string glyphs, bool struck)> cards = new List<(string, string, bool)>();
        public bool surfaced;
        public string poolNode;
        public int readings;
        public int readingsNeeded = 3;
        public string readerId;
        public bool practiceDone;
        public bool namingOpen;
        public int wrongNames;
        public string step;
        public string speakerId;
        public string spokenCardId;
        public int creditMs;
        public int durationMs = 5000;
        public int graceMs = -1;
        public int tier;
        public string circleNode = "hall";
        public int circleRequired;
        public readonly List<string> circleHolders = new List<string>();
        public readonly List<string> lightHolders = new List<string>();
        public string mirrorNode = "spine";
        public bool suppressed;
        public int suppressedMs;
        public int recoveries;
        public string floodWarnNode;
        public int floodWarnMs;
        public string floodedNode;
        public int floodMs;
        /// <summary>Attacks this phone already sidestepped: the Undertow stays listed, and a second sidestep is refused.</summary>
        public HashSet<string> dodged;

        public bool InGrace => step == "mirror" && graceMs >= 0;
        public string CardName(string id) => id == null ? null :
            id.Replace("card-", "card ") + " (" + cards.Find(c => c.id == id).glyphs + ")";
    }

    /// <summary>
    /// H2-01 Deep One (scenario H2-01.deep-one-name) phone verbs. Only the Reader's own snapshot carries glyphs; no verb takes a
    /// glyph or a name. A circle is a lease with no finish; light and mirror finish on the host's credited time.
    /// </summary>
    public static class DeepOneArLogic
    {
        public const string ScenarioId = "H2-01.deep-one-name";
        public const string BossId = "deep-one";
        public const string CircleKind = "deep-one-circle";
        public const string LightKind = "deep-one-light";
        public const string MirrorKind = "deep-one-mirror";

        public static DeepOneArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new DeepOneArView();
            return Parse(snapshot);
        }

        public static DeepOneArView Parse(JObject snapshot)
        {
            var view = new DeepOneArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var circle = rite?["circle"] as JObject;
            var tide = haunt?["tide"] as JObject;
            var boss = snapshot["deepOne"] as JObject;
            RiteAr.AddStrings(view.glyphs, (snapshot["you"] as JObject)?["glyphs"]);
            if (rite?["cards"] is JArray cards)
                foreach (JObject card in cards.Children<JObject>())
                {
                    var marks = new List<string>();
                    RiteAr.AddStrings(marks, card["glyphs"]);
                    view.cards.Add((RiteAr.Str(card, "id"), string.Join(" ", marks), RiteAr.Bool(card, "struck")));
                }
            view.surfaced = RiteAr.Bool(rite, "surfaced");
            view.poolNode = RiteAr.Str(rite, "poolNodeId");
            view.readings = RiteAr.Int(rite, "readings");
            view.readingsNeeded = RiteAr.Int(rite, "readingsNeeded", 3);
            view.readerId = RiteAr.Str(rite, "readerId");
            view.practiceDone = RiteAr.Bool(rite, "practiceDone");
            view.namingOpen = RiteAr.Bool(rite, "namingOpen");
            view.wrongNames = RiteAr.Int(rite, "wrongNames");
            view.attemptId = RiteAr.Str(rite, "attemptId");
            view.step = RiteAr.Str(rite, "step");
            view.speakerId = RiteAr.Str(rite, "speakerId");
            view.spokenCardId = RiteAr.Str(rite, "spokenCardId");
            view.creditMs = RiteAr.Int(rite, "creditMs");
            view.durationMs = Math.Max(1, RiteAr.Int(rite, "durationMs", 5000));
            view.graceMs = RiteAr.Int(rite, "graceRemainingMs", -1);
            view.tier = RiteAr.Int(rite, "tier");
            view.circleNode = RiteAr.Str(circle, "nodeId") ?? view.circleNode;
            view.circleRequired = RiteAr.Int(circle, "required");
            RiteAr.AddStrings(view.circleHolders, circle?["holderIds"]);
            RiteAr.AddStrings(view.lightHolders, rite?["lightHolderIds"]);
            view.mirrorNode = RiteAr.Str(rite, "mirrorNodeId") ?? view.mirrorNode;
            view.suppressed = RiteAr.Bool(boss, "suppressed");
            view.suppressedMs = RiteAr.Int(boss, "suppressedRemainingMs");
            view.recoveries = RiteAr.Int(boss, "recoveries");
            view.outcome = RiteAr.Str(boss, "outcome");
            view.floodWarnNode = RiteAr.Str(tide, "warningNodeId");
            view.floodWarnMs = RiteAr.Int(tide, "warningRemainingMs");
            view.floodedNode = RiteAr.Str(tide, "floodedNodeId");
            view.floodMs = RiteAr.Int(tide, "floodRemainingMs");
            return view;
        }

        /// <summary>The card a mirror hold would name: during a grace, the same one as before. Never refused for who the seat is.</summary>
        public static string Card(DeepOneArView view, string chosen)
        {
            if (view.InGrace && view.speakerId == view.playerId) return view.spokenCardId;
            return view.cards.Exists(c => c.id == chosen && !c.struck) ? chosen : null;
        }

        /// <summary>The next unstruck card; after the last, none (which frees the light hold at the mirror).</summary>
        public static string NextCard(DeepOneArView view, string chosen)
        {
            var open = view.cards.FindAll(c => !c.struck);
            int next = open.FindIndex(c => c.id == chosen) + 1;
            return next < open.Count ? open[next].id : null;
        }

        private static bool AtMirror(DeepOneArView view) => view.phase == "R3" && view.nodeId == view.mirrorNode && view.namingOpen;

        public static bool CanChooseCard(DeepOneArView view, bool gated) =>
            RiteAr.Idle(view, gated) && AtMirror(view) && (view.solo || view.readerId != view.playerId) && view.step == "idle";

        /// <summary>Which hold this seat's room offers, or why it cannot start yet (null = nothing here).</summary>
        private static string HoldHere(DeepOneArView view, string chosen, out string label)
        {
            label = null;
            if (view.phase != "R2" && view.phase != "R3") return null;
            bool flooded = view.floodedNode != null && view.floodedNode == view.nodeId;
            if (view.nodeId == view.circleNode && !(view.solo && view.phase == "R3"))
            {
                label = "Hold the circle";
                return flooded ? "The floor is under water" : "circle";
            }

            bool named = view.readings >= view.readingsNeeded;
            string card = Card(view, chosen);
            if (AtMirror(view) && (card != null || (view.solo && named) || (view.InGrace && view.speakerId == view.playerId)))
            {
                label = card == null ? "Speak a name" : "Hold: speak " + view.CardName(card);
                if (view.step == "mirror" && view.speakerId != view.playerId) return view.NameOf(view.speakerId) + " is speaking";
                if (!view.solo && view.readerId == view.playerId) return "You are the Reader: another hero says the name";
                if (view.solo && flooded) return "The floor is under water";
                if (card == null) return "Choose a name first";
                if (view.suppressed) return "Stunned: nothing counts yet";
                if (!view.surfaced) return "The elder is under";
                if (!view.solo && !view.lightHolders.Exists(id => id != view.playerId)) return "Waiting for another hero's light";
                if (!view.solo && view.circleHolders.FindAll(id => id != view.playerId).Count < view.circleRequired)
                    return $"Waiting for the circle: {view.circleRequired} needed";
                return "mirror";
            }

            if (!view.surfaced || !view.near.Contains(view.poolNode) || (view.solo && named)) return null;
            label = "Hold the light on it";
            return flooded ? "The floor is under water" : "light";
        }

        public static RiteCommand Hold(DeepOneArView view, bool gated, string chosen = null)
        {
            if (!RiteAr.Idle(view, gated) || view.holdReadyMs > 0) return default;
            switch (HoldHere(view, chosen, out _))
            {
                case "circle": return new RiteCommand("beginCircle", CircleKind);
                case "light": return new RiteCommand("beginLight", LightKind, attempt: view.attemptId);
                case "mirror":
                    return new RiteCommand("beginMirror", MirrorKind, "cardId", Card(view, chosen), view.attemptId);
                default: return default;
            }
        }

        public static string HoldLabel(DeepOneArView view, bool gated, string chosen, out bool enabled)
        {
            enabled = false;
            if (!RiteAr.Idle(view, gated)) return null;
            string state = HoldHere(view, chosen, out string label);
            if (state == null) return null;
            if (view.holdReadyMs > 0) return $"Hold again in {RiteAr.Seconds(view.holdReadyMs)}s";
            if (state != "circle" && state != "light" && state != "mirror") return state;
            enabled = true;
            return label;
        }

        /// <summary>The mirror finishes itself at full credit. A light finishes only for a seat that may read.</summary>
        public static RiteCommand Finish(DeepOneArView view)
        {
            if (!RiteAr.CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.suppressed) return default;
            if (view.holdKind == LightKind)
                return view.holdRemainingMs == 0 && view.readings < view.readingsNeeded &&
                    (view.phase != "R3" || view.readerId == null || view.readerId == view.playerId)
                    ? new RiteCommand("finishLight", key: "channelId", value: view.holdId, attempt: view.attemptId) : default;
            return view.holdKind == MirrorKind && view.step == "mirror" && view.speakerId == view.playerId &&
                view.creditMs >= view.durationMs
                ? new RiteCommand("finishMirror", key: "channelId", value: view.holdId, attempt: view.attemptId) : default;
        }

        public static RiteCommand Dodge(DeepOneArView view, bool gated) =>
            view.dodged != null && view.closeIds.TrueForAll(view.dodged.Contains) ? default : RiteAr.Dodge(view, gated);

        /// <summary>Public facts only: never a glyph.</summary>
        public static void Markers(DeepOneArView view, List<RiteMarker> into)
        {
            if (!view.active || (view.phase != "R2" && view.phase != "R3")) return;
            var rite = new Color(0.8f, 0.6f, 1f);
            var water = new Color(0.4f, 0.7f, 1f);
            if (view.surfaced)
                into.Add(new RiteMarker(view.poolNode, view.suppressed ? "Stunned" : "THE DEEP ONE", 1.8f, new Color(0.5f, 1f, 0.8f), "deep-one", "THE DEEP ONE"));
            if (!(view.solo && view.phase == "R3"))
                into.Add(new RiteMarker(view.circleNode, view.solo || view.phase == "R2" ? "Circle" :
                    $"Circle {view.circleHolders.Count}/{view.circleRequired}", 1.2f, rite));
            if (view.phase == "R3") into.Add(new RiteMarker(view.mirrorNode, "Mirror", 1.2f, rite));
            if (view.floodedNode != null) into.Add(new RiteMarker(view.floodedNode, "FLOODED", 0.6f, water));
            if (view.floodWarnNode != null)
                into.Add(new RiteMarker(view.floodWarnNode, $"Flood in {RiteAr.Seconds(view.floodWarnMs)}s", 0.6f, water));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "DEEP_ONE_NAME_SPENT": return "two wrong names";
                case "DEEP_ONE_RECOVERED_X3": return "it recovered three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string Status(DeepOneArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE DEEP ONE IS BANISHED";
            if (view.phase == "FAILED") return "IT KEEPS ITS NAME · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: hold the circle and put your light on the elder";
                if (view.phase == "BREATHER_2") return "Next: one reads the name by light, another says it";
                return "WHAT THE LIGHT READS\n" + (view.solo ? "Solo: hard" : "The one who reads may not be the one who says it");
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the husks" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Practise one reading" :
                "STAGE 3 · Read it, then name it";
            if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";

            if (view.phase != "R1")
            {
                status += "\n" + (view.surfaced ? "The elder is up at " + RiteAr.Place(view.poolNode) : "The elder is under");
                if (view.phase == "R2")
                    status += view.practiceDone ? " · practice done" : view.solo ? "" : " · a circle must be held while the light reads";
                else
                {
                    status += $"\nGlyphs read {view.readings}/{view.readingsNeeded}" +
                        (view.readerId == null ? "" : " · Reader: " + (view.readerId == view.playerId ? "you" : view.NameOf(view.readerId)));
                    if (view.glyphs.Count > 0)
                        status += "\nPRIVATE · only you see this: " + string.Join(" · ", view.glyphs) + " · say it out loud";
                    status += view.solo ? "\nAlone: light, circle and name in one hold at " + RiteAr.Place(view.mirrorNode) :
                        $"\nCircle at {RiteAr.Place(view.circleNode)}: {view.circleHolders.Count} holding, {view.circleRequired} needed · " +
                        $"light {(view.lightHolders.Count > 0 ? "held" : "needed")}";
                }
            }
            if (view.namingOpen && view.phase == "R3") status += "\n" + NameLines(view);
            if (view.floodedNode != null) status += $"\n{RiteAr.Place(view.floodedNode)} is flooded {RiteAr.Seconds(view.floodMs)}s";
            else if (view.floodWarnNode != null)
                status += $"\nTIDE: {RiteAr.Place(view.floodWarnNode)} floods in {RiteAr.Seconds(view.floodWarnMs)}s";
            if (view.suppressed) status += $"\nStunned {RiteAr.Seconds(view.suppressedMs)}s: nothing counts";
            if (view.recoveries > 0) status += $"\nIt has recovered {view.recoveries}/3";
            if (view.incomingMs >= 0)
                status += (view.incomingBoss ? "\nUNDERTOW ON YOU" : "\nHUSK ATTACK") + (!string.IsNullOrEmpty(view.holdId)
                    ? " · let go to sidestep" : view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (!string.IsNullOrEmpty(view.holdId)) status += "\nKeep your hands and phone still, finger down";
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string NameLines(DeepOneArView view)
        {
            var left = new List<string>();
            var struck = new List<string>();
            foreach (var card in view.cards) (card.struck ? struck : left).Add(view.CardName(card.id));
            string lines = "Cards: " + string.Join(", ", left) + (struck.Count > 0 ? "\nStruck: " + string.Join(", ", struck) : "");
            if (view.wrongNames > 0) lines += $"\nWrong names {view.wrongNames}/2";
            if (view.step != "mirror") return lines;
            string speaker = view.speakerId == view.playerId ? "You speak" : view.NameOf(view.speakerId) + " speaks";
            lines += $"\n{speaker} {view.CardName(view.spokenCardId)} · {RiteAr.Percent(view.creditMs, view.durationMs)}%";
            if (view.InGrace) lines += $" · GRACE {RiteAr.Seconds(view.graceMs)}s: get back to it";
            return lines;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "SPEAKER_SPENT": return "You may not say it this time. Another hero must speak.";
                case "READER_CANNOT_SPEAK": return "You read this name. Another hero must say it.";
                case "NOT_READER": return "Another hero is the Reader.";
                case "NOT_SURFACED": return "The elder is under. Wait for it.";
                case "NODE_FLOODED": return "The floor is under water.";
                case "RITUAL_BLOCKED": return "Not yet: the light and circle must be held first.";
                case "DEEP_ONE_SUPPRESSED": return "It is stunned. Strikes do nothing until it wakes.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds before holding or reviving again.";
                case "COOLDOWN": return "Strike is cooling down.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when it finished or the rite moved on.</summary>
        public static string BrokeText(DeepOneArView previous, DeepOneArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused || next.readings > previous.readings ||
                (!previous.practiceDone && next.practiceDone) || previous.attemptId != next.attemptId) return null;
            if (previous.holdKind == LightKind && previous.surfaced && !next.surfaced) return "The elder dived.";
            return previous.holdKind == CircleKind
                ? "Your hold broke. A circle lasts a short time; moving breaks it sooner. Press again shortly."
                : "Your hold broke. Keep your hands and phone still.";
        }

        public static void Cues(DeepOneArView previous, DeepOneArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE DEEP ONE IS BANISHED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT KEEPS ITS NAME · " + FailureText(next.outcome));
                return;
            }
            if (!previous.surfaced && next.surfaced) cues.Add("The elder surfaces");
            if (next.readings > previous.readings) cues.Add($"A glyph is read: {next.readings}/{next.readingsNeeded}");
            if (next.wrongNames > previous.wrongNames) cues.Add("Wrong name");
            else if (next.tier > previous.tier) cues.Add("The rite breaks · it grows stronger");
            if (!previous.InGrace && next.InGrace) cues.Add("A hold slipped: get back to it");
            if (previous.floodWarnNode == null && next.floodWarnNode != null)
                cues.Add("The tide is coming to " + RiteAr.Place(next.floodWarnNode));
            if (!previous.suppressed && next.suppressed) cues.Add("It is stunned");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class DeepOneArPresenter : RiteArPresenter
    {
        private string chosen;
        private readonly HashSet<string> dodged = new HashSet<string>(StringComparer.Ordinal);

        public DeepOneArView CurrentView => (DeepOneArView)View;
        protected override string Title => "DeepOne";
        protected override int SortingOrder => 478;
        protected override HudBand HoldBand => HauntArHudBands.DeepOneHoldBand;

        protected override void BuildTaps()
        {
            AddTap("Revive", HauntArHudBands.DeepOneRescueBand, 0.5f, () => RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Strike elder", HauntArHudBands.DeepOneBossBand, 1f,
                () => RiteAr.Strike(View, TapGated, DeepOneArLogic.BossId, true), _ => "Strike the elder");
            AddTap("Strike husk", HauntArHudBands.DeepOneStrikeBand, 1f,
                () => RiteAr.Strike(View, TapGated, DeepOneArLogic.BossId, false), _ => "Strike husk", slash: true);
            AddTap("Sidestep", HauntArHudBands.DeepOneDodgeBand, 0.5f, () => DeepOneArLogic.Dodge(CurrentView, TapGated),
                _ => "Sidestep now");
            AddTap("Name", HauntArHudBands.DeepOneCardBand, 0f,
                () => DeepOneArLogic.CanChooseCard(CurrentView, TapGated) ? new RiteCommand("local:card") : default,
                _ => DeepOneArLogic.Card(CurrentView, chosen) == null ? "Choose a name" :
                    CurrentView.CardName(chosen) + " · change");
        }

        protected override void OnSent(RiteCommand command)
        {
            if (command.Type == "sidestep") dodged.UnionWith(View.closeIds);
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) =>
            DeepOneArLogic.Markers((DeepOneArView)view, into);

        protected override void OnLocal(string type) => chosen = DeepOneArLogic.NextCard(CurrentView, chosen);

        protected override void OnView(RiteView previous, RiteView next)
        {
            if (previous.phase == next.phase && previous.generation == next.generation) return;
            chosen = null;
            dodged.Clear();
        }

        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession)
        {
            var view = DeepOneArLogic.Parse(raw, playerId, currentSession);
            view.dodged = dodged;
            return view;
        }
        protected override RiteCommand HoldCommand(RiteView view, bool gated) =>
            DeepOneArLogic.Hold((DeepOneArView)view, gated, chosen);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            DeepOneArLogic.HoldLabel((DeepOneArView)view, gated, chosen, out enabled);
        protected override string HeldLabel(RiteView view) =>
            view.holdKind == DeepOneArLogic.LightKind ? "Holding the light · keep still" :
            view.holdKind == DeepOneArLogic.MirrorKind ? "Speaking the name · keep still" : "Holding the circle · keep still";
        protected override RiteCommand Finish(RiteView view) => DeepOneArLogic.Finish((DeepOneArView)view);
        protected override string Status(RiteView view) => DeepOneArLogic.Status((DeepOneArView)view);
        protected override string ErrorText(string code)
        {
            if (code == "TOO_EARLY" || code == "HOST_PAUSED") dodged.Clear(); // that sidestep did not happen
            return DeepOneArLogic.ErrorText(code);
        }
        protected override string BrokeText(RiteView previous, RiteView next) =>
            DeepOneArLogic.BrokeText((DeepOneArView)previous, (DeepOneArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            DeepOneArLogic.Cues((DeepOneArView)previous, (DeepOneArView)next, cues);
    }
}
