using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    public enum HostRoundAction { None, Begin, StartRound }

    /// <summary>A touch belongs to the lobby or preparation round shown at pointer-down.</summary>
    public sealed class HostRoundPress
    {
        private int owner;
        private MinotaurView scope;
        private int packageGeneration;

        public void Begin(int pointer, MinotaurView view, bool enabled) => Begin(pointer, view, enabled, 0);

        public void Begin(int pointer, MinotaurView view, bool enabled, int roomPackageGeneration)
        {
            owner = pointer;
            scope = enabled ? view : null;
            packageGeneration = roomPackageGeneration;
        }

        public void Cancel() => scope = null;

        public bool Release(int pointer, MinotaurView current) => Release(pointer, current, 0);

        public bool Release(int pointer, MinotaurView current, int roomPackageGeneration)
        {
            if (pointer != owner) return false;
            bool matches = packageGeneration == roomPackageGeneration &&
                HostRoundControlLogic.SamePhaseScope(scope, current);
            Cancel();
            return matches;
        }
    }

    /// <summary>Authorization and command response policy shared by the HUD and EditMode tests.</summary>
    public static class HostRoundControlLogic
    {
        public static HostRoundAction Resolve(MinotaurView view, string playerId, int joinGeneration,
            int stopGeneration, bool joined, bool isHost, bool focused, bool uiVisible, bool paused)
        {
            JToken viewer = view?.raw?.SelectToken("you.id");
            if (!joined || !isHost || !focused || !uiVisible || paused || view == null ||
                view.stopped || view.hostPaused || view.joinGeneration != joinGeneration ||
                view.stopGeneration != stopGeneration || string.IsNullOrEmpty(playerId) ||
                !string.Equals(view.hostId, playerId, StringComparison.Ordinal) ||
                viewer?.Type != JTokenType.String ||
                !string.Equals((string)viewer, playerId, StringComparison.Ordinal))
                return HostRoundAction.None;

            if (view.phase == "LOBBY") return HostRoundAction.Begin;
            if (view.phase == "PREP") return HostRoundAction.StartRound;
            return HostRoundAction.None;
        }

        public static bool SamePhaseScope(MinotaurView first, MinotaurView current)
        {
            return first != null && current != null && first.joinGeneration == current.joinGeneration &&
                first.stopGeneration == current.stopGeneration && first.hauntRevision == current.hauntRevision &&
                first.hostId == current.hostId && first.scenarioId == current.scenarioId && first.phase == current.phase;
        }

        public static bool CanSubmit(HostRoundAction displayed, HostRoundAction current,
            bool localizing, bool pending, float now, float retryAt)
        {
            return displayed != HostRoundAction.None && displayed == current &&
                !localizing && !pending && now >= retryAt;
        }

        public static string FeedbackFor(string code)
        {
            switch (code)
            {
                case "NOT_ENOUGH_PLAYERS":
                case "MIN_PLAYERS":
                case "NO_PLAYERS":
                    return "More players must join.";
                case "INVALID_PARTY":
                    return "Make sure 1–8 players have joined.";
                case "SEATS_NOT_CONNECTED":
                case "NOT_ALL_CONNECTED":
                case "ROSTER_NOT_READY":
                    return "Wait for the whole party to reconnect.";
                case "PREP_NOT_READY":
                    return "Find the required items to start.";
                case "WRONG_PHASE":
                case "STALE_GENERATION":
                    return "The haunt changed. Check the current phase.";
                default:
                    return "The host action was blocked. Try again.";
            }
        }

        public static Rect FitHud(HostRoundAction action, Rect safeArea, float width, float height)
        {
            if (width <= 0 || height <= 0 || safeArea.width <= 0 || safeArea.height <= 0)
                return new Rect();

            float xMin = Mathf.Max(0.05f, safeArea.xMin / width + 0.02f);
            float xMax = Mathf.Min(0.95f, safeArea.xMax / width - 0.02f);
            float yMin = Mathf.Max(action == HostRoundAction.Begin ? 0.09f : 0.605f, safeArea.yMin / height);
            float yMax = Mathf.Min(action == HostRoundAction.Begin ? 0.156f : 0.66f, safeArea.yMax / height);

            if (action == HostRoundAction.Begin)
            {
                // REC uses B4's 1080x1920 CanvasScaler and anchors to the safe bottom.
                // Leave horizontal space when the home inset or landscape pushes REC into this band.
                float scale = Mathf.Sqrt(width / 1080f * (height / 1920f));
                if (safeArea.yMin + 90f * scale > yMin * height)
                    xMin = Mathf.Max(xMin, (safeArea.xMin + 472f * scale) / width);
                if (safeArea.yMin + 160f * scale > yMin * height)
                    xMax = Mathf.Min(xMax, (safeArea.xMax - 352f * scale) / width);
            }

            return Rect.MinMaxRect(xMin, yMin, xMax, yMax);
        }
    }

    [DisallowMultipleComponent]
    public sealed class HostRoundControls : MonoBehaviour
    {
        private const float TapCooldownSeconds = 0.65f;
        private const float ResponseTimeoutSeconds = 5f;

        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private bool uiVisible = true;
        private bool foreground = true;
        private bool applicationPaused;
        private Canvas canvas;
        private RectTransform row;
        private Button beginButton;
        private Button startButton;
        private Text feedbackText;
        private readonly HostRoundPress press = new HostRoundPress();

        private MinotaurView commandScope;
        private string commandId;
        private string feedback;
        private float retryAt;
        private float responseDeadline;
        private string micWarned;
        private MinotaurView micScope;

        public void Bind(MinotaurClient client, RoomLocationTracker tracker)
        {
            press.Cancel();
            this.tracker = tracker;
            if (this.client != client)
            {
                Unsubscribe();
                this.client = client;
                ClearCommand();
                if (isActiveAndEnabled) Subscribe();
            }
            Refresh();
        }

        public void SetUiVisible(bool visible)
        {
            uiVisible = visible;
            Refresh();
        }

        private void OnEnable()
        {
            foreground = Application.isFocused;
            if (canvas == null) BuildHud();
            Subscribe();
            Refresh();
        }

        private void OnDisable()
        {
            Unsubscribe();
            SetHudActive(false);
        }

        private void OnApplicationFocus(bool focused)
        {
            foreground = focused;
            Refresh();
        }

        private void OnApplicationPause(bool paused)
        {
            applicationPaused = paused;
            Refresh();
        }

        private void Subscribe()
        {
            if (client == null) return;
            client.ServerErrorWithCommand += OnServerError;
            client.SnapshotReceived += OnSnapshotReceived;
        }

        private void Unsubscribe()
        {
            if (client == null) return;
            client.ServerErrorWithCommand -= OnServerError;
            client.SnapshotReceived -= OnSnapshotReceived;
        }

        private void OnSnapshotReceived(MinotaurView view)
        {
            Refresh();
        }

        private void Update()
        {
            Refresh();
        }

        private HostRoundAction CurrentAction(MinotaurView view)
        {
            if (client == null) return HostRoundAction.None;
            return HostRoundControlLogic.Resolve(view, client.PlayerId, client.JoinGeneration,
                client.StopGeneration, client.IsJoined, client.IsHost,
                foreground && !applicationPaused && Application.isFocused, uiVisible, client.ActionsPaused);
        }

        private bool LocalizationLost()
        {
            return !RoomLocationPoseSource.MatchesFrame(tracker, client);
        }

        private void ClearCommand()
        {
            commandScope = null;
            commandId = null;
            feedback = null;
        }

        private void Refresh()
        {
            if (canvas == null) return;
            MinotaurView view = client != null ? client.View : null;
            if (commandScope != null && !HostRoundControlLogic.SamePhaseScope(commandScope, view))
                ClearCommand();

            float now = Time.realtimeSinceStartup;
            if (commandId != null && now >= responseDeadline)
            {
                commandId = null;
                feedback = "No confirmation yet. Try again.";
            }

            HostRoundAction action = CurrentAction(view);
            if (!isActiveAndEnabled || action == HostRoundAction.None)
            {
                SetHudActive(false);
                return;
            }

            Rect band = HostRoundControlLogic.FitHud(action, Screen.safeArea, Screen.width, Screen.height);
            bool fits = band.width > 0 && band.height > 0;
            SetHudActive(fits);
            if (!fits) return;

            B4Ui.Anchor(row, band.xMin, band.yMin, band.xMax, band.yMax);
            Button active = action == HostRoundAction.Begin ? beginButton : startButton;
            beginButton.gameObject.SetActive(active == beginButton);
            startButton.gameObject.SetActive(active == startButton);

            var startLabel = startButton.GetComponentInChildren<Text>(true);
            startLabel.text = micWarned != null && HostRoundControlLogic.SamePhaseScope(micScope, view) &&
                CamazotzMicCheck.StartWarning(view.raw) != null ? "Start anyway" : "Start Round";

            bool localizing = LocalizationLost();
            active.interactable = HostRoundControlLogic.CanSubmit(action, action, localizing, commandId != null, now, retryAt);
            if (!active.interactable) press.Cancel();
            string status = localizing ? "Waiting for room alignment…" :
                commandId != null ? "Waiting for the host server…" : feedback;
            bool showStatus = !string.IsNullOrEmpty(status);
            feedbackText.transform.parent.gameObject.SetActive(showStatus);   // with its dark paper, which lay over the button
            if (showStatus) feedbackText.text = status;
            B4Ui.Anchor((RectTransform)active.transform, showStatus ? 0.59f : 0.25f,
                0f, showStatus ? 1f : 0.75f, 1f);
        }

        private void OnTap(HostRoundAction displayedAction)
        {
            float now = Time.realtimeSinceStartup;
            MinotaurView view = client != null ? client.View : null;
            if (canvas == null || !canvas.enabled || !isActiveAndEnabled ||
                !HostRoundControlLogic.CanSubmit(displayedAction, CurrentAction(view), LocalizationLost(),
                    commandId != null, now, retryAt))
                return;

            retryAt = now + TapCooldownSeconds;
            responseDeadline = now + ResponseTimeoutSeconds;
            commandScope = view;
            feedback = null;
            // Use the same command envelopes as Begin()/StartRound() and capture the generated ID
            // before emit so unrelated server errors never appear on this control.
            // Camazotz: the first Start only names who has no working microphone. The next one starts anyway.
            string warning = displayedAction == HostRoundAction.StartRound ? CamazotzMicCheck.StartWarning(view?.raw) : null;
            if (warning != null && (warning != micWarned || !HostRoundControlLogic.SamePhaseScope(micScope, view)))
            {
                micWarned = warning;
                micScope = view;
                commandScope = view;
                feedback = warning + ". Tap Start anyway.";
                Refresh();
                return;
            }
            string command = displayedAction == HostRoundAction.Begin ? "begin" : "start";
            if (!client.TrySend(command, out _, envelope => commandId = (string)envelope["commandId"]))
                feedback = "The host action was blocked. Try again.";
            Refresh();
        }

        private void OnServerError(string code, string message, string id)
        {
            if (commandId == null || commandId != id) return;
            commandId = null;
            feedback = HostRoundControlLogic.FeedbackFor(code);
            Refresh();
        }

        private void SetHudActive(bool active)
        {
            if (!active) press.Cancel();
            if (canvas == null) return;
            canvas.enabled = active;
            if (row.gameObject.activeSelf != active) row.gameObject.SetActive(active);
        }

        private void BuildHud()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("Host Round Controls", 459, transform);
            row = new GameObject("Host Action", typeof(RectTransform)).GetComponent<RectTransform>();
            row.SetParent(canvas.transform, false);
            Font font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            beginButton = MakeButton("Begin", font, HostRoundAction.Begin);
            startButton = MakeButton("Start Round", font, HostRoundAction.StartRound);

            var background = new GameObject("Feedback", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            background.transform.SetParent(row, false);
            background.color = new Color(0.05f, 0.08f, 0.12f, 0.96f);
            background.raycastTarget = false;
            B4Ui.Anchor(background.rectTransform, 0f, 0f, 0.57f, 1f);
            feedbackText = B4Ui.MakeText(background.transform, "Message", "", 38, font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(feedbackText.rectTransform, 0.04f, 0.04f, 0.96f, 0.96f);
            FitText(feedbackText, 38);
        }

        private Button MakeButton(string label, Font font, HostRoundAction action)
        {
            Button button = B4Ui.MakeButton(row, label, label, font, new Color(0.11f, 0.28f, 0.42f), 0f, 0f, 1f, 1f);
            var colors = button.colors;
            colors.disabledColor = new Color(0.75f, 0.75f, 0.75f, 1f);
            button.colors = colors;
            Text text = button.GetComponentInChildren<Text>();
            text.fontStyle = FontStyle.Bold;
            FitText(text, 44);
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer =>
            {
                MinotaurView view = client != null ? client.View : null;
                press.Begin(pointer, view, button.interactable && action == CurrentAction(view) && !LocalizationLost(),
                    client != null ? client.RoomPackageGeneration : 0);
            };
            touch.PointerClicked += pointer =>
            {
                if (press.Release(pointer, client != null ? client.View : null,
                    client != null ? client.RoomPackageGeneration : 0)) OnTap(action);
            };
            touch.Submitted += () => { if (button.interactable) OnTap(action); };
            return button;
        }

        private static void FitText(Text text, int size)
        {
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 18;
            text.resizeTextMaxSize = size;
            text.verticalOverflow = VerticalWrapMode.Truncate;
        }
    }
}
