using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class LampArView : RiteView
    {
        public readonly List<List<string>> slots = new List<List<string>>();
        public readonly List<(string id, string text)> endings = new List<(string, string)>();
        public string lampNode = "hall";
        public string deskNode = "spine";
        /// <summary>Where the Smoke is (public).</summary>
        public string bossNode;
        public bool lampOpen;
        public int progressMs;
        public int durationMs = 5000;
        public int twisted;
        public string twistWord;
        public string twistLine;
        public int tier;
        public readonly List<(string node, int inMs, bool read)> pages = new List<(string, int, bool)>();
        public readonly List<string> answer = new List<string>();
        /// <summary>Rooms the Smoke is lunging at (public).</summary>
        public readonly List<string> lungeNodes = new List<string>();

        // PRIVATE to this seat (you.*). Never taken from anywhere else.
        public readonly List<(int slot, string word)> traps = new List<(int, string)>();
        public readonly List<(int slot, string word)> sweet = new List<(int, string)>();
        public string offerId;
        public string offerText;
        public int offerMs;
        public readonly List<string> draft = new List<string>();
        public string draftEnding;
        public bool voiceSpent;

        public bool Taken(string role)
        {
            foreach (var held in roles.Values)
                if (held.Contains(role)) return true;
            return false;
        }
    }

    /// <summary>What this seat has picked on its own screen. Nothing here is sent until the wish is read.</summary>
    public sealed class LampChoices
    {
        public readonly string[] words = new string[4];
        public string ending;
        /// <summary>The private notebook and word pickers are on screen.</summary>
        public bool open;

        public void Clear()
        {
            Array.Clear(words, 0, words.Length);
            ending = null;
        }

        private static string Next(List<string> list, string current) =>
            list.Count == 0 ? null : list[(list.IndexOf(current) + 1) % list.Count];

        public void Pick(LampArView view, int slot)
        {
            if (slot < view.slots.Count) words[slot] = Next(view.slots[slot], words[slot]);
        }

        public void PickEnding(LampArView view) => ending = Next(view.endings.ConvertAll(e => e.id), ending);

        public bool Complete(LampArView view)
        {
            if (view.slots.Count == 0 || view.slots.Count > words.Length) return false;
            for (int i = 0; i < view.slots.Count; i++)
                if (!view.slots[i].Contains(words[i])) return false;
            return view.endings.Count == 0 || view.endings.Exists(e => e.id == ending);
        }
    }

    /// <summary>
    /// H5-02 "Smoke in the Lamp" (scenario H5-02.lamp-wish) phone verbs. The Smoke cannot be struck, so it has no strike button and
    /// no health on screen. Notebook words, the offer and the wish draft come from <c>you</c> and are shown only here, labelled
    /// private. A lamp hold is released with cancel.
    /// </summary>
    public static class LampArLogic
    {
        public const string ScenarioId = "H5-02.lamp-wish";
        public const string BossId = "smoke";
        public const string OpenKind = "lamp-open";
        public const string WishKind = "lamp-wish";

        public static LampArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || RiteAr.Str(snapshot?["you"] as JObject, "id") != playerId)
                return new LampArView();
            return Parse(snapshot);
        }

        public static LampArView Parse(JObject snapshot)
        {
            var view = new LampArView();
            if (!RiteAr.Parse(view, snapshot, ScenarioId, BossId)) return view;
            var haunt = snapshot["haunt"] as JObject;
            var wish = haunt?["wish"] as JObject;
            var self = snapshot["you"] as JObject;
            view.outcome = RiteAr.Str(snapshot["smoke"] as JObject, "outcome");
            view.bossNode = RiteAr.Str(snapshot["smoke"] as JObject, "nodeId");
            view.attemptId = RiteAr.Str(wish, "attemptId");
            if (wish?["slots"] is JArray slots)
                foreach (var slot in slots)
                {
                    var list = new List<string>();
                    RiteAr.AddStrings(list, slot);
                    view.slots.Add(list);
                }
            if (wish?["endings"] is JArray endings)
                foreach (JObject ending in endings.Children<JObject>())
                    view.endings.Add((RiteAr.Str(ending, "id"), RiteAr.Str(ending, "text")));
            view.lampNode = RiteAr.Str(wish, "lampNodeId") ?? view.lampNode;
            view.deskNode = RiteAr.Str(wish, "deskNodeId") ?? view.deskNode;
            view.lampOpen = RiteAr.Bool(wish, "lampOpen");
            view.progressMs = RiteAr.Int(wish, "progressMs");
            view.durationMs = Math.Max(1, RiteAr.Int(wish, "durationMs", 5000));
            view.twisted = RiteAr.Int(wish, "twisted");
            view.tier = RiteAr.Int(wish, "tier");
            if (wish?["twists"] is JArray twists && twists.Count > 0 && twists[twists.Count - 1] is JObject last)
            {
                view.twistWord = RiteAr.Str(last, "word");
                view.twistLine = RiteAr.Str(last, "line");
            }
            if (wish?["pages"] is JArray pages)
                foreach (JObject page in pages.Children<JObject>())
                    view.pages.Add((RiteAr.Str(page, "nodeId"), RiteAr.Int(page, "surfacesInMs"), RiteAr.Bool(page, "read")));
            // The host sends the answer to phones only for the debrief; never read it before the run is over.
            if (view.Over) RiteAr.AddStrings(view.answer, wish?["answer"]);
            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                    RiteAr.AddStrings(view.lungeNodes, attack["nodeIds"]);

            var notebook = self?["notebook"] as JObject;
            AddWords(view.traps, notebook?["traps"]);
            AddWords(view.sweet, notebook?["sweet"]);
            var offer = self?["offer"] as JObject;
            view.offerId = RiteAr.Str(offer, "offerId");
            view.offerText = RiteAr.Str(offer, "text");
            view.offerMs = RiteAr.Int(offer, "remainingMs");
            var draft = self?["wishDraft"] as JObject;
            RiteAr.AddStrings(view.draft, draft?["words"]);
            view.draftEnding = RiteAr.Str(draft, "ending");
            view.voiceSpent = RiteAr.Bool(self, "voiceSpent");
            return view;
        }

        private static void AddWords(List<(int, string)> into, JToken token)
        {
            if (token is JArray array)
                foreach (JObject entry in array.Children<JObject>())
                    into.Add((RiteAr.Int(entry, "slot"), RiteAr.Str(entry, "word")));
        }

        /// <summary>Which hold this seat's room offers, and why it cannot start yet (null = it can).</summary>
        private static string HoldHere(LampArView view, LampChoices choices, out string label)
        {
            label = null;
            if (view.phase != "R2" && view.phase != "R3") return null;
            if (view.nodeId == view.deskNode)
            {
                label = "Hold: read the wish";
                if (view.phase == "R3" && view.voiceSpent) return "Another hero must read this wish";
                if (!choices.Complete(view)) return "Choose every word first";
                if (!view.solo && !view.lampOpen) return "Waiting for the lamp to open";
                return view.Taken("wisher") ? "Someone is reading the wish" : "wish";
            }
            if (view.nodeId != view.lampNode || view.solo) return null;
            label = "Hold the lamp open";
            return view.lampOpen ? "Someone has the lamp" : "open";
        }

        public static RiteCommand Hold(LampArView view, bool gated, LampChoices choices)
        {
            if (!RiteAr.Idle(view, gated) || view.holdReadyMs > 0) return default;
            switch (HoldHere(view, choices, out _))
            {
                case "open": return new RiteCommand("beginOpen", OpenKind, attempt: view.attemptId);
                case "wish":
                    var words = new JArray();
                    for (int i = 0; i < view.slots.Count; i++) words.Add(choices.words[i]);
                    var extra = view.endings.Count > 0 ? new JObject { ["ending"] = choices.ending } : null;
                    return new RiteCommand("beginWish", WishKind, "words", words, view.attemptId, extra);
                default: return default;
            }
        }

        public static string HoldLabel(LampArView view, bool gated, LampChoices choices, out bool enabled)
        {
            enabled = false;
            if (!RiteAr.Idle(view, gated)) return null;
            string state = HoldHere(view, choices, out string label);
            if (state == null) return null;
            if (view.holdReadyMs > 0) return $"Hold again in {RiteAr.Seconds(view.holdReadyMs)}s";
            if (state != "open" && state != "wish") return state;
            enabled = true;
            return label;
        }

        public static RiteCommand Finish(LampArView view) =>
            RiteAr.CanAct(view, false) && !string.IsNullOrEmpty(view.holdId) && view.holdKind == WishKind &&
            view.progressMs >= view.durationMs && (view.solo || view.lampOpen)
                ? new RiteCommand("finishWish", key: "channelId", value: view.holdId, attempt: view.attemptId) : default;

        public static RiteCommand TakeOffer(LampArView view, bool gated) =>
            RiteAr.CanAct(view, gated) && view.offerId != null
                ? new RiteCommand("takeOffer", key: "offerId", value: view.offerId) : default;

        public static string OfferLabel(LampArView view) => $"PRIVATE: {view.offerText} · {RiteAr.Seconds(view.offerMs)}s";

        /// <summary>Fixed labels on public rooms: never a notebook word, offer, draft or answer.</summary>
        public static void Markers(LampArView view, List<RiteMarker> into)
        {
            if (!view.active || !view.Play) return;
            into.Add(new RiteMarker(view.bossNode, "THE SMOKE", 1.8f, new Color(0.75f, 0.75f, 0.85f), "lamp", "THE SMOKE"));
            foreach (string node in view.lungeNodes)
                into.Add(new RiteMarker(node, "Lunge!", 2.2f, new Color(1f, 0.35f, 0.3f)));
            if (view.phase == "R1") return;
            var rite = new Color(1f, 0.85f, 0.4f);
            if (!view.solo) into.Add(new RiteMarker(view.lampNode, view.lampOpen ? "Lamp open" : "Lamp", 1.2f, rite));
            into.Add(new RiteMarker(view.deskNode, "Read here", 1.2f, rite));
            if (view.phase != "R3" || !view.solo) return;
            foreach (var page in view.pages)
                if (!page.read && page.inMs <= 0) into.Add(new RiteMarker(page.node, "Page", 0.9f, Color.white));
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "LAMP_WISH_TWISTED_X3": return "three wishes were twisted";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        private static string Verdict(LampArView view) => view.phase == "FAILED" ? "THE SMOKE STAYS · " + FailureText(view.outcome) :
            view.outcome == "LAMP_FREED" ? "THE SMOKE GOES FREE" : "THE SMOKE IS SEALED";

        public static string Status(LampArView view, LampChoices choices)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.Over)
                return Verdict(view) + (view.answer.Count > 0 ? "\nThe safe words were: " + string.Join(" · ", view.answer) : "");
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: one practice wish";
                if (view.phase == "BREATHER_2") return "Next: the real wish · pool your words out loud";
                return "SMOKE IN THE LAMP\n" + (view.solo ? "Solo: hard · read the pages around the house" :
                    "It cannot be fought, only out-worded");
            }
            string warning = Warning(view);
            if (choices.open && string.IsNullOrEmpty(view.holdId)) return Notebook(view, choices) + warning;

            string status = view.phase == "R1" ? "STAGE 1 · Clear the wisps" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Make one practice wish" :
                "STAGE 3 · Say one safe sentence";
            if (view.roundRemainingMs >= 0) status += $" · {RiteAr.Seconds(view.roundRemainingMs)}s";
            if (view.phase != "R1")
            {
                status += $"\nRead at {RiteAr.Place(view.deskNode)}" +
                    (view.solo ? "" : $" · lamp at {RiteAr.Place(view.lampNode)}: " + (view.lampOpen ? "OPEN" : "closed"));
                if (view.progressMs > 0) status += $" · wish {RiteAr.Percent(view.progressMs, view.durationMs)}%";
                if (view.twisted > 0)
                    status += $"\nTwisted {view.twisted}/3 · “{view.twistWord}”: {view.twistLine}";
                status += $"\nPrivate notebook: {view.traps.Count} words · open it to read";
            }
            if (view.voiceSpent) status += "\nAnother hero must read this wish. You can still hold the lamp.";
            if (view.draft.Count > 0)
                status += "\nPRIVATE · you are reading: " + Sentence(view, view.draft, view.draftEnding);
            status += warning;
            if (!string.IsNullOrEmpty(view.holdId)) status += "\nKeep your finger down";
            if (view.reviving) status += $"\nReviving {view.NameOf(view.activeReviveTarget)} · {RiteAr.Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string Warning(LampArView view)
        {
            string warning = "";
            if (view.lungeNodes.Count > 0)
                warning += "\nTHE SMOKE LUNGES AT " + RiteAr.Place(string.Join(", ", view.lungeNodes)).ToUpperInvariant();
            if (view.incomingMs >= 0)
                warning += (view.incomingBoss || view.lungeNodes.Contains(view.nodeId) ? "\nIT IS COMING FOR YOU" : "\nWISP ATTACK") +
                    (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" : view.canSidestep ? " · Sidestep now" : " · Move or wait");
            return warning;
        }

        private static string Sentence(LampArView view, IList<string> words, string ending)
        {
            string sentence = "Let the Smoke";
            for (int i = 0; i < view.slots.Count; i++)
                sentence += " " + (i < words.Count && words[i] != null ? words[i] : "___");
            if (view.endings.Count == 0) return sentence + ".";
            return sentence + ", and " + (view.endings.Find(e => e.id == ending).text ?? "___") + ".";
        }

        private static string Words(List<(int slot, string word)> list)
        {
            var lines = new List<string>();
            for (int slot = 0; slot < 4; slot++)
            {
                var words = list.FindAll(t => t.slot == slot).ConvertAll(t => t.word);
                if (words.Count > 0) lines.Add($"{slot + 1}: {string.Join(" / ", words)}");
            }
            return string.Join("\n", lines);
        }

        private static string Notebook(LampArView view, LampChoices choices)
        {
            string text = "PRIVATE · only on your phone\n" + (view.traps.Count == 0 ? "No words that go wrong yet" :
                "These go wrong. Say them out loud:\n" + Words(view.traps));
            if (view.sweet.Count > 0) text += "\nThe Smoke's own words (never use):\n" + Words(view.sweet);
            if (view.pages.Count > 0)
                text += "\nPages: " + string.Join(" · ", view.pages.ConvertAll(p => RiteAr.Place(p.node) +
                    (p.read ? " read" : p.inMs > 0 ? $" in {RiteAr.Seconds(p.inMs)}s" : " ready")));
            if (view.slots.Count > 0) text += "\n" + Sentence(view, choices.words, choices.ending);
            if (view.offerId != null) text += "\nAn offer waits: close the notebook";
            return text;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "VOICE_SPENT": return "Another hero must read this wish.";
                case "LAMP_CLOSED": return "The lamp is not open. Hold it open and clear the wisps.";
                case "LAMP_TAKEN": return "Someone already has the lamp.";
                case "WISH_TAKEN": return "Someone else is reading the wish.";
                case "UNKNOWN_WORD": return "That word is not on the list. Choose again.";
                case "OFFER_STALE": return "That offer is gone.";
                case "SMOKE_UNTOUCHABLE": return "The Smoke cannot be fought, only out-worded.";
                case "COOLDOWN": return "Too soon. Wait a moment before you strike or hold again.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds before holding again.";
                case "WRONG_PHASE": return "Not available now. The practice wish may already be done.";
                default: return RiteAr.CommonError(code);
            }
        }

        /// <summary>The host ended a hold the finger is still on. Null when the wish was judged.</summary>
        public static string BrokeText(LampArView previous, LampArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused || previous.attemptId != next.attemptId ||
                previous.progressMs >= previous.durationMs) return null;
            return previous.holdKind == OpenKind
                ? "You let go of the lamp. It holds 20s at most; moving breaks it sooner."
                : "The reading broke: the lamp dropped or your hold slipped. Nothing was judged.";
        }

        /// <summary>Cues never quote a private word.</summary>
        public static void Cues(LampArView previous, LampArView next, List<string> cues)
        {
            if (!RiteAr.Comparable(previous, next)) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.Over) cues.Add(Verdict(next));
                return;
            }
            if (next.twisted > previous.twisted) cues.Add("Twisted! The safe words have changed");
            else if (next.phase == "R2" && previous.attemptId != next.attemptId) cues.Add("The practice wish twisted. Try again.");
            if (!previous.lampOpen && next.lampOpen) cues.Add("The lamp is open");
            if (next.offerId != null && previous.offerId != next.offerId) cues.Add("A private offer reached you");
            if (next.tier > previous.tier) cues.Add("The Smoke grows bolder");
            RiteAr.RosterCues(previous, next, cues);
        }
    }

    public sealed class LampArPresenter : RiteArPresenter
    {
        private readonly LampChoices choices = new LampChoices();

        public LampArView CurrentView => (LampArView)View;
        protected override string Title => "Lamp";
        protected override int SortingOrder => 477;
        protected override HudBand HoldBand => HauntArHudBands.LampHoldBand;

        private RiteCommand Local(string type, bool show) => show ? new RiteCommand("local:" + type) : default;
        private bool Composing => choices.open && (View.phase == "R2" || View.phase == "R3") && RiteAr.Idle(View, TapGated);

        protected override void BuildTaps()
        {
            AddTap("Revive", HauntArHudBands.LampRescueBand, 0.5f,
                () => choices.open ? default : RiteAr.Rescue(View, TapGated),
                c => c.Type == "cancelRevive" ? "Cancel revive" : "Revive " + View.NameOf(View.reviveTarget));
            AddTap("Strike wisp", HauntArHudBands.LampStrikeBand, 1f,
                () => choices.open ? default : RiteAr.Strike(View, TapGated, LampArLogic.BossId, false), _ => "Strike wisp", slash: true);
            AddTap("Sidestep", HauntArHudBands.LampDodgeBand, 0.5f, () => RiteAr.Dodge(View, TapGated), _ => "Sidestep now");
            AddTap("Offer", HauntArHudBands.LampOfferBand, 0.5f,
                () => choices.open ? default : LampArLogic.TakeOffer(CurrentView, TapGated), _ => LampArLogic.OfferLabel(CurrentView));
            AddTap("Notebook", HauntArHudBands.LampNotebookBand, 0f,
                () => Local("notebook", (View.phase == "R2" || View.phase == "R3") && !View.downed && !TapGated),
                _ => choices.open ? "Close" : "My notebook");
            var bands = new[]
            {
                HauntArHudBands.LampWord1Band, HauntArHudBands.LampWord2Band, HauntArHudBands.LampWord3Band,
                HauntArHudBands.LampWord4Band,
            };
            for (int i = 0; i < bands.Length; i++)
            {
                int slot = i;
                AddTap("Word " + (slot + 1), bands[slot], 0f, () => Local("word" + slot, Composing && slot < CurrentView.slots.Count),
                    _ => $"{slot + 1}: {choices.words[slot] ?? "choose"}");
            }
            AddTap("Ending", HauntArHudBands.LampEndingBand, 0f, () => Local("ending", Composing && CurrentView.endings.Count > 0),
                _ => "End: " + (choices.ending ?? "choose"));
        }

        protected override void Markers(RiteView view, List<RiteMarker> into) =>
            LampArLogic.Markers((LampArView)view, into);

        protected override void OnLocal(string type)
        {
            if (type == "local:notebook") choices.open = !choices.open;
            else if (type == "local:ending") choices.PickEnding(CurrentView);
            else choices.Pick(CurrentView, type[type.Length - 1] - '0');
        }

        // A new wish has a new answer: old picks must be made again.
        protected override void OnView(RiteView previous, RiteView next)
        {
            if (previous.phase != next.phase) choices.open = false;
            if (previous.attemptId != next.attemptId) choices.Clear();
        }

        protected override void ClosePrivate() => choices.open = false;

        protected override RiteView ParseView(JObject raw, string playerId, bool currentSession) =>
            LampArLogic.Parse(raw, playerId, currentSession);
        protected override RiteCommand HoldCommand(RiteView view, bool gated) => LampArLogic.Hold((LampArView)view, gated, choices);
        protected override string HoldLabel(RiteView view, bool gated, out bool enabled) =>
            LampArLogic.HoldLabel((LampArView)view, gated, choices, out enabled);
        protected override string HeldLabel(RiteView view) =>
            view.holdKind == LampArLogic.OpenKind ? "Holding the lamp open" : "Reading the wish · keep holding";
        protected override RiteCommand Finish(RiteView view) => LampArLogic.Finish((LampArView)view);
        protected override string Status(RiteView view) => LampArLogic.Status((LampArView)view, choices);
        protected override string ErrorText(string code) => LampArLogic.ErrorText(code);
        protected override string BrokeText(RiteView previous, RiteView next) =>
            LampArLogic.BrokeText((LampArView)previous, (LampArView)next);
        protected override void Cues(RiteView previous, RiteView next, List<string> cues) =>
            LampArLogic.Cues((LampArView)previous, (LampArView)next, cues);
    }
}
