using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    // The host owns the rule and the verdict. A missing/unknown case leaves the v36 shop alone.
    public static class InvestigationLogic
    {
        static string Word(JToken value) => value?.Type == JTokenType.String ? (string)value : null;

        public static JObject Read(MinotaurView view)
        {
            if (!(view?.raw?["investigation"] is JObject item) || view.stopped || !CaseDirector.Supports(view) ||
                string.IsNullOrWhiteSpace(Word(item["caseId"])) || item["step"]?.Type != JTokenType.Integer) return null;
            string step = item["step"].ToString();
            if (step != "1" && step != "2") return null;
            string mode = Word(item["mode"]);
            if (mode == "recap")
                return view.phase == (step == "1" ? "R2" : "R3") &&
                       !string.IsNullOrWhiteSpace(Word(item["feedback"])) ? item : null;
            if (view.phase != "BREATHER_" + step || string.IsNullOrWhiteSpace(Word(item["title"]))) return null;
            if (mode == "result" && string.IsNullOrWhiteSpace(Word(item["feedback"]))) return null;
            if (mode != "result" && mode != "question") return null;
            if (item["cards"] is JArray cards && cards.Count > 0)
            {
                if (cards.Count != 4) return null;
                int observed = 0;
                foreach (JToken card in cards)
                {
                    if (!(card is JObject) || card["lit"]?.Type != JTokenType.Boolean ||
                        card["watched"]?.Type != JTokenType.Boolean || card["moved"]?.Type != JTokenType.Boolean) return null;
                    observed |= 1 << (((bool)card["lit"] ? 1 : 0) + ((bool)card["watched"] ? 2 : 0));
                }
                if (observed != 15) return null;
            }
            else if (mode == "question" && step == "1") return null;
            if (mode == "result") return item;
            if (string.IsNullOrWhiteSpace(Word(item["prompt"])) || !(item["options"] is JArray options)
                || options.Count < 2 || options.Count > 4) return null;
            for (int i = 0; i < options.Count; ++i)
            {
                JToken option = options[i];
                if (!(option is JObject) || string.IsNullOrWhiteSpace(Word(option["id"])) ||
                    string.IsNullOrWhiteSpace(Word(option["label"]))) return null;
                for (int j = 0; j < i; ++j)
                    if ((string)options[j]["id"] == (string)option["id"]) return null;
            }
            return item;
        }

        // Only a committed, answered opening sound extends the private receipt.
        public static float RecapSeconds(JObject item, JObject plan)
        {
            if (Word(item?["mode"]) != "recap" || item["correct"]?.Type != JTokenType.Boolean ||
                Word(plan?["state"]) != "live" || !(plan["beats"] is JArray beats) ||
                beats.Count == 0 || !(beats[0] is JObject first)) return 4f;
            string round = Word(plan["round"]), step = item["step"]?.ToString();
            if (!(step == "1" && round == "R2" || step == "2" && round == "R3")) return 4f;
            string sound = Word(first["effect"]);
            if (sound != "knock" && sound != "whisper" && sound != "footsteps") return 4f;
            int at = Milliseconds(first["atMs"]), elapsed = Milliseconds(plan["elapsedMs"]);
            if (at < 0 || elapsed < 0) return 4f;
            return Mathf.Clamp((at - elapsed + 1100) * .001f, 4f, 11f);
        }

        static int Milliseconds(JToken value)
        {
            if (!(value is JValue token) || token.Type != JTokenType.Integer) return -1;
            long number = token.Value is long l ? l : token.Value is int i ? i : -1;
            return number >= 0 && number <= 25000 ? (int)number : -1;
        }

        public static bool CanAnswer(MinotaurView view, int joinGeneration, int stopGeneration, string caseId, string choice)
        {
            if (view == null || view.joinGeneration != joinGeneration || view.stopGeneration != stopGeneration ||
                view.hostPaused || view.stopped) return false;
            var item = Read(view);
            if (item == null || (string)item["mode"] != "question" || (string)item["caseId"] != caseId) return false;
            foreach (var option in (JArray)item["options"])
                if ((string)option["id"] == choice) return true;
            return false;
        }
    }

    // One paper insert in the existing shop. The timer, host skip and ALL-STOP stay outside it.
    internal sealed class InvestigationPanel
    {
        readonly Transform tabs, page, notice, memory;
        static Transform activeNotice;
        internal static bool OutcomeVisible => activeNotice != null && activeNotice.gameObject.activeInHierarchy;

        public void PlaceOutcome(MinotaurView view)
        {
            var band = view.IsNonMinotaurHaunt ? HauntArHudBands.CaseOutcomeBand : HauntArHudBands.MidBannerBand;
            B4Ui.Anchor((RectTransform)notice, band.xMin, band.yMin, band.xMax, band.yMax);
        }
        readonly Text title, prompt, feedback, toast, hint, lightNote, gazeNote;
        readonly Button fileTab, shopTab, lightKey, gazeKey;
        readonly Button[] pins = new Button[4];
        readonly Button[] choices = new Button[4];
        readonly Text[] labels = new Text[4], cards = new Text[4];
        readonly GameObject[] flames = new GameObject[4];
        readonly Action refresh;
        readonly Action<string,string> answer;
        readonly string[] ids = new string[4];
        string current, lastRecap;
        bool shopping;
        float retryAt, hideAt;
        // These notes belong only to this phone. They never stand in for an answer.
        int pinned = -1;
        bool? lightGuess, gazeGuess;
        static readonly Color Paper = new Color(.21f,.15f,.08f,.11f);
        static readonly Color Highlight = new Color(.83f,.46f,.04f,.23f);

        public InvestigationPanel(Transform panel, Transform canvas, Font font, Action refresh, Action<string,string> answer)
        {
            this.refresh = refresh;
            this.answer = answer;
            tabs = PlayerCard.Box(panel, "Breather tabs", BadgeEditor.Clear, .03f,.908f,.635f,.997f);
            fileTab = BagController.Key(tabs, "CASE FILE", 0,0,.57f,1, () => Switch(false));
            shopTab = BagController.Key(tabs, "SHOP", .6f,0,1,1, () => Switch(true));
            fileTab.targetGraphic = fileTab.GetComponent<Image>();
            shopTab.targetGraphic = shopTab.GetComponent<Image>();
            page = PlayerCard.Box(panel, "Investigation", BadgeEditor.Clear, .035f,.12f,.965f,.9f);
            title = BadgeEditor.Words(page, "Title", "", 40, font, BadgeEditor.Ink, 0,.91f,.62f,1);
            BadgeEditor.Words(page, "Source", "RECONSTRUCTION", 28, font, BadgeEditor.Red, .63f,.91f,1,1);
            hint = BadgeEditor.Words(page, "Compare", "", 26, font, BadgeEditor.Ink, 0,.85f,1,.91f);
            prompt = BadgeEditor.Words(page, "Question", "", 36, font, BadgeEditor.Print, 0,.335f,1,.51f);
            feedback = BadgeEditor.Words(page, "Findings", "", 36, font, BadgeEditor.Ink, .02f,.03f,.98f,.485f);
            title.supportRichText = prompt.supportRichText = feedback.supportRichText = false;
            for (int i = 0; i < 4; i++)
            {
                float x = i % 2 * .51f, y = .685f - i / 2 * .17f;
                var card = PlayerCard.Box(page, "Evidence " + (i+1), Paper, x,y,x+.49f,y+.155f);
                PlayerCard.Box(card, "Wax", BadgeEditor.Print, .063f,.16f,.12f,.55f);
                PlayerCard.Box(card, "Wick", BadgeEditor.Print, .087f,.55f,.096f,.67f);
                flames[i] = PlayerCard.Box(card, "Flame", BadgeEditor.Red, .075f,.65f,.109f,.86f).gameObject;
                cards[i] = BadgeEditor.Words(card, "Observation", "", 29, font, BadgeEditor.Print, .15f,.03f,.99f,.97f);
                int slot = i;
                pins[i] = card.gameObject.AddComponent<Button>();
                pins[i].targetGraphic = card.GetComponent<Image>();
                pins[i].onClick.AddListener(() => { pinned = pinned == slot ? -1 : slot; refresh(); });
                choices[i] = BagController.Key(page, " ", 0,0,1,1, () => Choose(slot));
                labels[i] = choices[i].GetComponentInChildren<Text>(true);
                labels[i].supportRichText = false;
            }
            memory = PlayerCard.Box(page, "Recall", BadgeEditor.Clear, 0,.52f,1,.90f);
            BadgeEditor.Words(memory, "Guide", "When did it move? Tap to try a private guess.", 30, font,
                BadgeEditor.Ink, 0,.64f,1,1);
            lightKey = BagController.Key(memory, "CANDLE", 0,.04f,.49f,.6f,
                () => { lightGuess = NextGuess(lightGuess); refresh(); });
            gazeKey = BagController.Key(memory, "CAMERA", .51f,.04f,1,.6f,
                () => { gazeGuess = NextGuess(gazeGuess); refresh(); });
            lightNote = lightKey.GetComponentInChildren<Text>(true);
            gazeNote = gazeKey.GetComponentInChildren<Text>(true);
            // Keep this receipt between the round banner and the lens caption.
            notice = PlayerCard.Box(canvas, "Case outcome", new Color(.06f,.055f,.05f,.91f), .075f,.73f,.925f,.795f);
            notice.GetComponent<Image>().raycastTarget = false;
            toast = BadgeEditor.Words(notice,"Outcome","",32,font,new Color(1,.9f,.72f),.035f,.05f,.965f,.95f);
            toast.supportRichText = false;
            Reset();
        }

        static bool? NextGuess(bool? guess) => guess == false ? (bool?)null : !guess.HasValue;

        public void Reset()
        {
            // Preserve the selected tab and receipt ID across a reconnect to the same case.
            tabs.gameObject.SetActive(false);
            page.gameObject.SetActive(false);
            notice.gameObject.SetActive(false);
        }

        void Switch(bool shop)
        {
            shopping = shop;
            refresh();
        }

        void Choose(int slot)
        {
            if (shopping || Time.unscaledTime < retryAt || !page.gameObject.activeInHierarchy) return;
            retryAt = Time.unscaledTime + .75f;
            answer(current, ids[slot]);
        }

        public void Tick()
        {
            if (notice.gameObject.activeSelf && Time.unscaledTime >= hideAt) notice.gameObject.SetActive(false);
        }

        // True while the evidence occupies the catalog area.
        public bool Show(JObject item, bool paused, JObject plan = null)
        {
            string mode = (string)item?["mode"];
            bool reading = item != null && mode != "recap";
            tabs.gameObject.SetActive(reading);
            if (!reading)
            {
                page.gameObject.SetActive(false);
                // If a safety banner interrupts the receipt, show it again once tracking resumes.
                if (paused && notice.gameObject.activeSelf && Time.unscaledTime < hideAt)
                    lastRecap = null;
                if (mode == "recap" && lastRecap != (string)item["caseId"] && !paused)
                {
                    lastRecap = (string)item["caseId"];
                    toast.text = "RECONSTRUCTION\n" + (string)item["feedback"];
                    activeNotice = notice;
                    notice.gameObject.SetActive(true);
                    hideAt = Time.unscaledTime + InvestigationLogic.RecapSeconds(item, plan);
                }
                if (mode != "recap" || paused) notice.gameObject.SetActive(false);
                return false;
            }

            notice.gameObject.SetActive(false);
            if (current != (string)item["caseId"])
            {
                current = (string)item["caseId"];
                shopping = false;
                retryAt = 0;
                pinned = -1;
                lightGuess = gazeGuess = null;
            }
            fileTab.targetGraphic.color = shopping ? BadgeEditor.Print : BadgeEditor.Red;
            shopTab.targetGraphic.color = shopping ? BadgeEditor.Red : BadgeEditor.Print;
            page.gameObject.SetActive(!shopping);
            if (shopping) return false;

            title.text = (string)item["title"];
            var evidence = item["cards"] as JArray;
            bool hasCards = evidence != null && evidence.Count == 4;
            bool asking = mode == "question";
            bool recall = asking && !hasCards && (int)item["step"] == 2;
            memory.gameObject.SetActive(recall);
            if (recall)
            {
                lightNote.text = !lightGuess.HasValue ? "CANDLE ?" : lightGuess.Value ? "LIT" : "OUT";
                gazeNote.text = !gazeGuess.HasValue ? "CAMERA ?" : gazeGuess.Value ? "WATCHED" : "UNSEEN";
                lightKey.interactable = gazeKey.interactable = !paused;
            }
            hint.gameObject.SetActive(hasCards);
            hint.text = pinned < 0 ? "Tap a card to compare the other three." :
                "Compare one change at a time. Tap the pin to clear.";
            for (int i = 0; i < cards.Length; ++i)
            {
                pins[i].gameObject.SetActive(hasCards);
                if (!hasCards) continue;
                var card = evidence[i];
                bool lit = (bool)card["lit"], watched = (bool)card["watched"], moved = (bool)card["moved"];
                pins[i].interactable = !paused;
                string comparison = "";
                Color paper = Paper;
                if (pinned == i)
                {
                    comparison = "PINNED / ";
                    paper = Highlight;
                }
                else if (pinned >= 0)
                {
                    bool lightChanged = lit != (bool)evidence[pinned]["lit"];
                    bool gazeChanged = watched != (bool)evidence[pinned]["watched"];
                    comparison = lightChanged && gazeChanged ? "BOTH DIFFER / " : lightChanged ? "LIGHT DIFFERS / " : "GAZE DIFFERS / ";
                    if (lightChanged && gazeChanged) paper = BadgeEditor.Clear;
                }
                pins[i].targetGraphic.color = paper;
                flames[i].SetActive(lit);
                cards[i].color = moved ? BadgeEditor.Red : BadgeEditor.Print;
                cards[i].text = (lit ? "LIT" : "OUT") + (watched ? " / WATCHED" : " / UNSEEN")
                    + "\n" + comparison + (moved ? "MOVED" : "STILL");
            }

            prompt.text = asking ? (string)item["prompt"] : "";
            feedback.text = asking ? "" : (string)item["feedback"];
            var options = asking ? (JArray)item["options"] : null;
            int count = options?.Count ?? 0;
            for (int i = 0; i < choices.Length; ++i)
            {
                choices[i].gameObject.SetActive(i < count);
                if (i >= count) continue;
                ids[i] = (string)options[i]["id"];
                labels[i].text = (string)options[i]["label"];
                choices[i].interactable = !paused;
                float x = i % 2 * .51f;
                float y = count == 2 || i >= 2 ? 0 : .172f;
                B4Ui.Anchor((RectTransform)choices[i].transform, x,y, count == 3 && i == 2 ? 1 : x+.49f,count == 2 ? .31f : y+.15f);
            }
            return true;
        }
    }
}
