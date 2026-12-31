using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt.Tutorial
{
    /// <summary>
    /// The Committee on the phone: its letterhead, the running of <see cref="TutorialStateMachine"/> in the real app, the microphone, and
    /// keeping every other screen away meanwhile. Offers itself once per install; later from a button in the lobby.
    /// </summary>
    public sealed class CommitteeHud : MonoBehaviour
    {
        private static readonly Color Paper = new Color(0.96f, 0.955f, 0.93f), Ink = new Color(0.09f, 0.13f, 0.22f),
            Violet = new Color(0.36f, 0.22f, 0.56f), Lilac = new Color(0.82f, 0.74f, 1f), Faint = new Color(0.27f, 0.3f, 0.36f);

        private readonly OthersAway others = new OthersAway();
        private readonly RoomEar ear = new RoomEar(MicPriority.Tutorial);
        private TutorialStateMachine machine;
        private MinotaurClient client;
        private AmbientLaneMixer mixer;
        private PlayerCard card;
        private bool offered, asking;

        private Canvas canvas;
        private Font bold, plain;
        private GameObject sheet, header, memo, comment, calibration;
        private Text memoText, hint, commentText, count, calibrationText, reveal, listening;
        private Button again, waive, replay;
        private RectTransform calibrationBar, scanBar;
        private Image veil;
        private Text leftEye, rightEye, mouth;
        private string guidance = "oov", reaction = "oov";

        public Canvas Canvas => canvas;

        public void Bind(TutorialStateMachine m, MinotaurClient c, AmbientLaneMixer a, PlayerCard playerCard)
        {
            if (machine != null) machine.onLine.RemoveListener(Respond);
            machine = m;
            if (machine != null) machine.onLine.AddListener(Respond);
            client = c;
            mixer = a;
            card = playerCard;
            if (canvas == null) Build();
        }

        /// <summary>In the lobby or without a PC: the only times the camera and the player are free.</summary>
        public static bool MayRun(MinotaurView view, bool stopped) => !stopped && (view == null || BreatherShopLogic.IsLobbyPhase(view.phase));

        private void Update()
        {
            if (machine == null) return;
            bool free = MayRun(client != null ? client.View : null, client != null && client.Stopped);
            if (!free) machine.Abort();
            else if (!machine.Running && !offered && PlayerPrefs.GetInt(TutorialStateMachine.DonePref, 0) == 0) machine.Open();
            offered |= machine.Running;

            machine.Kid = mixer != null && mixer.KidMode;
            Heard heard = Heard.Nothing;
            float level = -1f;
            if (machine.Phase == TutorialPhase.CollectionAndPranks && !machine.Kid && CamazotzMicrophone.Allowed)
            {
                bool deaf = machine.Speaking;
                heard = ear.Listen(Time.unscaledTime, deaf);
                if (!deaf && ear.Running) level = ear.Level;
            }
            else ear.Stop();
            machine.Advance(Mathf.Min(Time.deltaTime, 0.1f), heard, level);
            ReadTap();
            Draw(free);
        }

        private void LateUpdate() { if (machine != null) others.Keep(machine.Running, canvas, card, transform.root); }

        private void OnDisable()
        {
            asking = false;
            ear.Stop();
            others.Keep(false, canvas, card, transform.root);
        }

        private void OnDestroy()
        {
            if (machine != null) machine.onLine.RemoveListener(Respond);
            ear.Dispose();
        }
        private void OnApplicationPause(bool paused) { if (paused) ear.Stop(); }

        private void ReadTap()
        {
            Camera cam = machine.Provider.Camera;
            if (!machine.Running || cam == null || !Input.GetMouseButtonDown(0)) return;
            EventSystem events = EventSystem.current;
            if (events != null && (Input.touchCount > 0 ? events.IsPointerOverGameObject(Input.GetTouch(0).fingerId) : events.IsPointerOverGameObject())) return;
            machine.Tap(cam.ScreenPointToRay(Input.mousePosition));
        }

        private void Agree()
        {
            if (asking) return;
            // Asked here, where the sheet says what it is for. "No" only means the Committee cannot hear.
            if (machine.Kid || CamazotzMicrophone.Allowed || PlayerPrefs.GetInt(RoomScares.AskedPref, 0) != 0) { machine.Accept(); return; }
            asking = true;
            PlayerPrefs.SetInt(RoomScares.AskedPref, 1);
            CamazotzMicrophone.Request();
            StartCoroutine(AcceptAfterQuestion());
        }

        /// <summary>Android shows one permission question at a time and drops a second one, and the camera's comes next.</summary>
        private System.Collections.IEnumerator AcceptAfterQuestion()
        {
            yield return new WaitForSecondsRealtime(0.7f);
            while (!Application.isFocused) yield return null;
            asking = false;
            machine.Accept();
        }

        // ------------------------------------------------------------------ drawing

        public void Draw(bool free)
        {
            TutorialPhase phase = machine.Phase;
            bool on = machine.Running, field = phase == TutorialPhase.RoomCalibration || phase == TutorialPhase.CollectionAndPranks;
            Show(sheet, phase == TutorialPhase.CommitteeBriefing);
            Show(header, on);
            Show(memo, on && phase != TutorialPhase.CommitteeBriefing && machine.LensAge < 0f);
            Show(waive.gameObject, field);
            Show(replay.gameObject, free && !on && (card == null || !card.EditorOpen));
            bool note = field && machine.CommentShowing && machine.Prank == null;
            Show(comment, note);
            Show(listening.gameObject, ear.Running);
            DrawLens(machine.LensAge);
            if (!on) return;

            string problem = phase == TutorialPhase.RoomCalibration ? machine.Provider.Problem : null;
            Portrait(problem != null ? "oo?" : note ? reaction : guidance);
            Show(again.gameObject, problem != null);
            Set(memoText, problem ?? machine.Instruction);
            Set(hint, problem == null ? Hint() : "");
            Set(commentText, machine.Comment);
            Set(count, phase == TutorialPhase.CollectionAndPranks || phase == TutorialPhase.TelemetrySync ? "ITEMS " + machine.Collected + " / " + machine.ItemCount : "");
            Show(scanBar.parent.gameObject, phase == TutorialPhase.RoomCalibration && problem == null);
            scanBar.anchorMax = new Vector2(machine.ScanProgress, 1f);
        }

        private string Hint()
        {
            Camera cam = machine.Provider.Camera;
            if (machine.Phase == TutorialPhase.RoomCalibration)
                return cam == null ? "Starting the camera..." : !machine.Provider.Tracking ? "Hold the phone up and move it a little." :
                    machine.ScanProgress < 1f ? "Keep turning." : "Under review. Point at the floor, then at a doorway.";
            TutorialItem item = machine.Wanted;
            if (item == null || cam == null) return "";
            if (!machine.Provider.Tracking) return "The Committee has lost sight of you. Hold still.";
            return Direction(cam.transform.position, cam.transform.forward, item.Centre) + ". Walk up to it or tap it.";
        }

        public static string Direction(Vector3 eye, Vector3 forward, Vector3 place)
        {
            float turn = Vector2.SignedAngle(new Vector2(place.x - eye.x, place.z - eye.z), new Vector2(forward.x, forward.z));
            return Mathf.Abs(turn) < 25f ? "It is in front of you" : Mathf.Abs(turn) > 135f ? "It is behind you" : turn > 0f ? "It is to your right" : "It is to your left";
        }

        /// <summary>One dip to black, one soft flash that fades, one dip. Never repeated, so never a strobe.</summary>
        public static Color LensVeil(float age)
        {
            const float dip = TutorialStateMachine.LensDipAt, reveal = TutorialStateMachine.LensRevealAt;
            if (age < dip) return Color.clear;
            if (age < reveal) return new Color(0f, 0f, 0f, 0.96f * Mathf.SmoothStep(0f, 1f, (age - dip) / 0.2f));
            float since = age - reveal;
            if (since < 0.5f) return new Color(1f, 0.98f, 0.92f, 0.5f * (1f - Mathf.Clamp01(since / 0.3f)));
            return new Color(0f, 0f, 0f, 0.9f * (1f - Mathf.SmoothStep(0f, 1f, (since - 0.5f) / 0.6f)));
        }

        private void DrawLens(float age)
        {
            Color cover = LensVeil(age);
            Show(veil.gameObject, cover.a > 0f);
            veil.color = cover;
            Show(calibration, age >= 0f && age < TutorialStateMachine.LensDipAt);
            Show(reveal.gameObject, age >= TutorialStateMachine.LensRevealAt && age < TutorialStateMachine.LensRevealAt + 0.5f);
            if (!calibration.activeSelf) return;
            float part = Mathf.Clamp01(age / TutorialStateMachine.LensDipAt);
            calibrationBar.anchorMax = new Vector2(part, 1f);
            Set(calibrationText, "MOM Inc. Lens Calibration\n" + Mathf.RoundToInt(part * 100f) + "%  Hold the device level.");
            // The page itself comes loose, a little more each moment.
            ((RectTransform)calibration.transform).anchoredPosition = new Vector2(Mathf.Sin(age * 23f) * 26f * part * part, 0f);
        }

        private static void Show(GameObject thing, bool on) { if (thing.activeSelf != on) thing.SetActive(on); }
        private static void Set(Text text, string words) { if (text.text != words) text.text = words; }

        // The voice ID also fires with audio disabled. A passing joke and the next
        // objective can arrive together, so keep the two expressions separately.
        private void Respond(string id)
        {
            switch (id)
            {
                case "briefing": guidance = reaction = "o^v"; break;
                case "scan": guidance = "oo."; break;
                case "item-1": guidance = "oov"; break;
                case "item-2": guidance = "-o~"; break;
                case "standby": guidance = "Oo!"; break;
                case "item-3": guidance = "^ow"; break;
                case "filing": guidance = "--."; break;
                case "complete": guidance = "^^W"; break;
                case "not-authorized": reaction = "><-"; break;
                case "scan-assigned": reaction = "-o~"; break;
                case "scan-corner": reaction = "oo~"; break;
                case "scan-doorway": reaction = "^ov"; break;
                default:
                    if (id.EndsWith("-startled", System.StringComparison.Ordinal)) reaction = "OoO";
                    else if (id.EndsWith("-calm", System.StringComparison.Ordinal)) reaction = "^^w";
                    break;
            }
        }

        private string expression;
        private void Portrait(string face)
        {
            if (face == expression) return;
            expression = face;
            Set(leftEye, face[0].ToString());
            Set(rightEye, face[1].ToString());
            Set(mouth, face[2].ToString());
        }

        // Only Trollie's face uses ASCII. Each character gets an equal cell,
        // independent of Roboto's glyph widths. No camera effect or gameplay HUD.
        private void BuildPortrait()
        {
            var face = new GameObject("Trollie", typeof(RectTransform)).GetComponent<RectTransform>();
            face.SetParent(header.transform, false);
            B4Ui.Anchor(face, .023f, .045f, .213f, .955f);
            string[] rows = { @" /\___/\ ", "<| o o |>", " |  v  | ", @"  \___/  " };
            for (int row = 0; row < rows.Length; row++)
            for (int col = 0; col < rows[row].Length; col++)
            {
                char glyph = rows[row][col];
                if (glyph == ' ') continue;
                bool eye = row == 1 && (col == 3 || col == 5);
                bool lip = row == 2 && col == 4;
                string label = eye ? (col == 3 ? "Left" : "Right") : lip ? "Mouth" : "Outline";
                Text cell = B4Ui.MakeText(face, label, glyph.ToString(), 35, bold, TextAnchor.MiddleCenter,
                    eye || lip ? Color.white : Lilac);
                cell.supportRichText = false;
                cell.raycastTarget = false;
                PlayerCard.Fit(cell, 8);
                B4Ui.Anchor(cell.rectTransform, (col-.16f)/9, 1-(row+1.10f)/4, (col+1.16f)/9, 1-(row-.10f)/4);
                if (eye && col == 3) leftEye = cell;
                if (eye && col == 5) rightEye = cell;
                if (lip) mouth = cell;
            }
        }

        private void Build()
        {
            bold = Resources.Load<Font>("Badge/Roboto-Bold");
            plain = Resources.Load<Font>("Badge/Roboto-Regular");
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("CommitteeCanvas", 485, transform);   // over every HUD but the badge form (490) and REC (500)
            veil = Panel(canvas.transform, "Veil", Color.clear, 0f, 0f, 1f, 1f);

            // The briefing sheet covers everything, also behind the notch.
            Image page = Panel(canvas.transform, "Sheet", Paper, 0f, 0f, 1f, 1f);
            page.raycastTarget = true;
            sheet = page.gameObject;
            Write(page.transform, "Title", "Asset Onboarding", 84, bold, Ink, TextAnchor.LowerLeft, 0.08f, 0.735f, 0.92f, 0.81f);
            Write(page.transform, "To", "TO: Recruit\nFROM: Executive Haunt Committee\nRE: Field Compliance and Item Retrieval", 34, plain, Faint, TextAnchor.UpperLeft, 0.08f, 0.62f, 0.92f, 0.715f);
            Write(page.transform, "Body", "Welcome.\n\nFirst the Committee will verify your workspace. Then you will retrieve three items.\n\nThis is routine.", 50, plain, Ink, TextAnchor.UpperLeft, 0.08f, 0.365f, 0.92f, 0.6f);
            Write(page.transform, "Small print", "Contains sudden scares, darkness and one soft flash. Clear the floor and walk slowly: the real furniture is real. " +
                "Your movement and how loud you are get measured on this phone. No sound is saved or sent.", 30, plain, Faint, TextAnchor.UpperLeft, 0.08f, 0.235f, 0.92f, 0.35f);
            MakeButton(page.transform, "BEGIN ONBOARDING", Violet, Color.white, 0.08f, 0.145f, 0.92f, 0.215f).onClick.AddListener(Agree);
            MakeButton(page.transform, "Waive onboarding", new Color(0f, 0f, 0f, 0.06f), Faint, 0.08f, 0.075f, 0.92f, 0.13f).onClick.AddListener(() => machine.Waive());

            var safe = new GameObject("Safe", typeof(RectTransform)).GetComponent<RectTransform>();
            safe.SetParent(canvas.transform, false);
            Rect area = Screen.safeArea;
            B4Ui.Anchor(safe, area.xMin / Screen.width, area.yMin / Screen.height, area.xMax / Screen.width, area.yMax / Screen.height);

            header = Panel(safe, "Letterhead", Ink, 0f, 0.915f, 1f, 1f).gameObject;
            BuildPortrait();
            Write(header.transform, "Name", "Trollie  //  Shift Supervisor", 38, bold, Color.white, TextAnchor.MiddleLeft, 0.24f, 0.46f, 0.97f, 0.92f);
            Write(header.transform, "Matter", "MOM Inc.  //  Onboarding", 30, plain, new Color(0.78f, 0.8f, 0.88f), TextAnchor.MiddleLeft, 0.24f, 0.08f, 0.6f, 0.46f);
            count = Write(header.transform, "Count", "", 30, bold, Lilac, TextAnchor.MiddleRight, 0.6f, 0.08f, 0.95f, 0.46f);
            header.SetActive(false);

            memo = Panel(safe, "Memo", Paper, 0.04f, 0.105f, 0.96f, 0.255f).gameObject;
            Panel(memo.transform, "Edge", Violet, 0f, 0f, 0.012f, 1f);
            memoText = Write(memo.transform, "Words", "", 40, bold, Ink, TextAnchor.MiddleLeft, 0.05f, 0.34f, 0.96f, 0.96f);
            hint = Write(memo.transform, "Hint", "", 32, plain, Faint, TextAnchor.MiddleLeft, 0.05f, 0.05f, 0.96f, 0.32f);
            Image track = Panel(memo.transform, "Scan track", new Color(0f, 0f, 0f, 0.1f), 0f, 0f, 1f, 0.035f);
            scanBar = Panel(track.transform, "Scan", Violet, 0f, 0f, 0f, 1f).rectTransform;
            again = MakeButton(memo.transform, "TRY AGAIN", Violet, Color.white, 0.62f, 0.05f, 0.97f, 0.33f);
            again.onClick.AddListener(() => machine.Provider.Retry());

            comment = Panel(safe, "Comment", Ink, 0.07f, 0.765f, 0.93f, 0.885f).gameObject;
            Write(comment.transform, "Head", "TROLLIE  //  COMMITTEE NOTE", 24, bold, Lilac, TextAnchor.MiddleLeft, 0.05f, 0.74f, 0.95f, 0.95f);
            commentText = Write(comment.transform, "Words", "", 38, plain, Color.white, TextAnchor.UpperLeft, 0.05f, 0.05f, 0.95f, 0.72f);

            calibration = Panel(safe, "Calibration", Paper, 0.12f, 0.5f, 0.88f, 0.62f).gameObject;
            calibrationText = Write(calibration.transform, "Words", "", 38, bold, Ink, TextAnchor.MiddleCenter, 0.04f, 0.3f, 0.96f, 0.96f);
            Image bar = Panel(calibration.transform, "Track", new Color(0f, 0f, 0f, 0.12f), 0.06f, 0.14f, 0.94f, 0.22f);
            calibrationBar = Panel(bar.transform, "Bar", Violet, 0f, 0f, 0f, 1f).rectTransform;
            reveal = Write(safe, "Reveal", "THANK YOU FOR LOOKING", 60, bold, Color.white, TextAnchor.MiddleCenter, 0.05f, 0.29f, 0.95f, 0.36f);
            reveal.gameObject.AddComponent<Shadow>().effectDistance = new Vector2(4f, -4f);

            listening = Write(safe, "Mic", "MIC ON", 28, bold, Color.white, TextAnchor.MiddleRight, 0.6f, 0.262f, 0.95f, 0.29f);
            waive = MakeButton(safe, "Waive onboarding", new Color(0f, 0f, 0f, 0.55f), Color.white, 0.04f, 0.035f, 0.44f, 0.085f);
            waive.onClick.AddListener(() => machine.Waive());
            replay = MakeButton(safe, "ONBOARDING", Violet, Color.white, 0.05f, 0.836f, 0.34f, 0.881f);   // across from PAIR ROOM
            replay.onClick.AddListener(() => machine.Open());
        }

        private static Image Panel(Transform parent, string name, Color color, float x0, float y0, float x1, float y1)
        {
            var image = new GameObject(name).AddComponent<Image>();
            image.transform.SetParent(parent, false);
            image.color = color;
            image.raycastTarget = false;
            B4Ui.Anchor(image.rectTransform, x0, y0, x1, y1);
            return image;
        }

        private static Text Write(Transform parent, string name, string words, int size, Font font, Color color, TextAnchor anchor, float x0, float y0, float x1, float y1)
        {
            Text text = B4Ui.MakeText(parent, name, words, size, font, anchor, color);
            PlayerCard.Fit(text, 18);
            B4Ui.Anchor(text.rectTransform, x0, y0, x1, y1);
            return text;
        }

        private Button MakeButton(Transform parent, string words, Color back, Color front, float x0, float y0, float x1, float y1)
        {
            Button button = B4Ui.MakeButton(parent, words, words, bold, back, x0, y0, x1, y1);
            Text label = button.GetComponentInChildren<Text>();
            label.color = front;
            PlayerCard.Fit(label, 18);
            return button;
        }
    }

    /// <summary>Clears the screen for one form: every other canvas but the REC one, which owns ALL-STOP and the safety banners.</summary>
    internal sealed class OthersAway
    {
        private readonly List<Canvas> found = new List<Canvas>(), hidden = new List<Canvas>();
        private bool holding;

        public void Keep(bool away, Canvas mine, PlayerCard card, Transform root)
        {
            if (!away)
            {
                if (!holding) return;
                holding = false;
                foreach (Canvas other in hidden) if (other != null) other.enabled = true;
                hidden.Clear();
                if (card != null) card.enabled = true;
                RecHudOverlay.FormOpen = false;
                return;
            }
            holding = true;
            RecHudOverlay.FormOpen = true;
            if (card != null) card.enabled = false;   // it would open the badge form by itself on joining
            root.GetComponentsInChildren(false, found);
            foreach (Canvas other in found)
            {
                if (!other.enabled || !other.isRootCanvas || other == mine || other.GetComponentInParent<RecHudOverlay>() != null) continue;
                other.enabled = false;
                if (!hidden.Contains(other)) hidden.Add(other);
            }
        }
    }
}
