using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// B2-19 REC HUD: a plain Canvas overlay (NOT post-processing). Blinking REC dot, running HH:MM:SS:FF timecode,
    /// battery, NIGHT label, plus safety banners (TRACKING PAUSED / HOST PAUSED / ALL-STOP) and a one-tap ALL-STOP button.
    /// Built from code so there is no prefab/font dependency (legacy built-in font). Kept to the screen edges so it does
    /// not fight the real world in AR. Nothing blinks faster than 1 Hz (no strobe).
    /// </summary>
    public sealed class RecHudOverlay : MonoBehaviour
    {
        [SerializeField] MinotaurClient client;
        [SerializeField] int timecodeFps = 30;
        [SerializeField] string modeLabel = "NIGHT";
        [SerializeField] bool showAllStopButton = true;
        [SerializeField] int sortingOrder = 500;

        Canvas _canvas;
        Font _font;
        Image _recDot;
        Text _recText, _timecode, _battery, _mode;
        Text _banner;
        Image _bannerBg;
        Text _bannerSub;
        Button _allStop, _resume;
        Button _leave;
        GameObject _leavePrompt;
        float _startedAt;
        float _nextBatteryAt;
        string _bannerKey = "";
        static Sprite _circle;
        readonly List<Image> _plates = new List<Image>();   // behind the readings, only when a style has a panel colour
        Color _ink = Color.white;

        public void Bind(MinotaurClient c) { Unbind(); client = c; Bindings(true); RefreshBanner(); }

        void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            Build();
        }

        void OnEnable()
        {
            _startedAt = Time.realtimeSinceStartup;
            Bindings(true);
            HauntStyle.Changed += Recolour;
            Recolour();
        }

        void OnDisable() { Bindings(false); HauntStyle.Changed -= Recolour; }

        /// <summary>The style's HUD skin. The safety controls keep their place, their words, their font and a solid plate.</summary>
        void Recolour()
        {
            _ink = HauntStyle.Hud("text", Color.white);
            Color plate = HauntStyle.Hud("panel", Color.clear);
            foreach (Image p in _plates) p.color = plate;
            _recText.color = _timecode.color = _ink;
            Tint(_allStop, "danger", "onDanger", new Color(0.8f, 0.05f, 0.05f, 0.85f));
            Tint(_resume, "accent", "onAccent", new Color(0.1f, 0.55f, 0.2f, 0.9f));
            Tint(_leave, "panel", "text", new Color(.09f, .11f, .15f, .9f));
            _nextBatteryAt = 0f;
            RefreshBanner();
        }

        static void Tint(Button b, string plate, string words, Color today)
        {
            Color c = HauntStyle.Hud(plate, today);
            if (HauntStyle.Current != null) c.a = 1f;
            b.targetGraphic.color = c;
            b.GetComponentInChildren<Text>(true).color = HauntStyle.Hud(words, Color.white);
        }
        void OnDestroy() { Unbind(); }
        void Unbind() { Bindings(false); }

        void Bindings(bool on)
        {
            if (client == null) return;
            client.ActionsPausedChanged -= OnPausedChanged;
            client.LinkStateChanged -= OnLinkChanged;
            client.SnapshotReceived -= OnSnapshot;
            client.AllStopped -= OnAllStop;
            client.Resumed -= OnResumed;
            client.HostChanged -= OnHostChanged;
            if (!on) return;
            client.ActionsPausedChanged += OnPausedChanged;
            client.LinkStateChanged += OnLinkChanged;
            client.SnapshotReceived += OnSnapshot;
            client.AllStopped += OnAllStop;
            client.Resumed += OnResumed;
            client.HostChanged += OnHostChanged;
        }

        void OnPausedChanged(bool p, string r) { RefreshBanner(); }
        void OnLinkChanged(HauntLinkState s)
        {
            if (_leavePrompt != null) _leavePrompt.SetActive(false);
            RefreshBanner();
        }
        void OnSnapshot(MinotaurView view) { RefreshBanner(); }
        void OnAllStop(MinotaurAllStopEvent e) { RefreshBanner(); }
        void OnResumed(MinotaurResumedEvent e) { RefreshBanner(); }
        void OnHostChanged(MinotaurHostChangedEvent e) { RefreshBanner(); }

        /// <summary>The badge form covers the screen: the camera's own readings step aside, banners and ALL-STOP stay.</summary>
        public static bool FormOpen;

        /// <summary>The bag is read with the phone sideways: 1 or -1 turns the word on ALL-STOP the same way, 0 upright.</summary>
        public static int Turned;
        /// <summary>Unreliable-UI psychological glitches driven by DreadDirector at low Sanity (never touches ALL-STOP or safety banners).</summary>
        public static bool GlitchActive, TimecodeReversed, FakeZeroBattery;
        public static string GlitchModeLabel;
        int _turnedNow;
        bool _lastFakeZeroBattery;

        void TurnAllStop()
        {
            if (_turnedNow == Turned) return;
            _turnedNow = Turned;
            var word = _allStop.GetComponentInChildren<Text>(true);
            word.text = Turned == 0 ? "ALL-STOP" : "ALL-\nSTOP";
            word.rectTransform.localRotation = Quaternion.Euler(0f, 0f, Turned * 90f);
            word.rectTransform.localScale = Vector3.one * (Turned == 0 ? 1f : 0.82f); // the key is narrow that way
        }

        void Update()
        {
            TurnAllStop();
            float t = Time.realtimeSinceStartup - _startedAt;

            // REC dot: 1 Hz, 0.5 s on / 0.5 s off.
            bool on = ((int)(t * 2f) & 1) == 0 && !FormOpen;
            if (_recText.enabled == FormOpen) _recText.enabled = _mode.enabled = _battery.enabled = _timecode.enabled = !FormOpen;
            if (_recDot != null) _recDot.enabled = on;
            foreach (Image p in _plates) p.enabled = !FormOpen;
            _plates[1].enabled &= _mode.gameObject.activeSelf;

            int fps = Mathf.Max(1, timecodeFps);
            bool allowGlitch = GlitchActive && !FormOpen && (client == null || (!client.Stopped && !client.HostPaused));
            float shownT = allowGlitch && TimecodeReversed ? Mathf.Max(0f, 12780f - t) : t;
            int total = (int)shownT;
            int frames = (int)((shownT - total) * fps);
            _timecode.text = string.Format("{0:00}:{1:00}:{2:00}:{3:00}", total / 3600, (total / 60) % 60, total % 60, frames);
            if (_mode != null)
            {
                string wantMode = allowGlitch && !string.IsNullOrEmpty(GlitchModeLabel) ? GlitchModeLabel : modeLabel;
                if (_mode.text != wantMode) _mode.text = wantMode;
                _mode.color = allowGlitch && !string.IsNullOrEmpty(GlitchModeLabel) ? new Color(1f, 0.35f, 0.3f) : HauntStyle.Current != null ? _ink : new Color(0.8f, 1f, 0.85f);
            }

            bool fakeBatNow = allowGlitch && FakeZeroBattery;
            if (Time.realtimeSinceStartup >= _nextBatteryAt || fakeBatNow != _lastFakeZeroBattery)
            {
                _lastFakeZeroBattery = fakeBatNow;
                _nextBatteryAt = Time.realtimeSinceStartup + 2f;
                if (fakeBatNow)
                {
                    _battery.text = "BAT 00%";
                    _battery.color = new Color(1f, 0.2f, 0.18f);
                }
                else
                {
                    float b = SystemInfo.batteryLevel; // -1 when unsupported (editor)
                    string charge = SystemInfo.batteryStatus == BatteryStatus.Charging ? "+" : "";
                    _battery.text = b < 0f ? "BAT --" : "BAT " + Mathf.RoundToInt(b * 100f) + "%" + charge;
                    _battery.color = (b >= 0f && b < 0.15f && charge.Length == 0) && HauntStyle.Current == null ? new Color(1f, 0.25f, 0.2f) : _ink;
                }
            }

            if (client != null) UpdateBannerPulse(t);
        }

        void UpdateBannerPulse(float t)
        {
            if (_banner == null || !_banner.gameObject.activeSelf) return;
            // slow breathing (0.5 Hz), never a strobe
            float a = 0.75f + 0.25f * Mathf.Sin(t * Mathf.PI);
            if (HauntStyle.Current == null) { var c = _bannerBg.color; c.a = 0.72f * a; _bannerBg.color = c; }

            if (client.TrackingImmunityPending || client.TrackingImmune) RefreshBannerSub();
        }

        void RefreshBanner()
        {
            if (_banner == null) return;
            string key = "";
            Color bg = new Color(0.85f, 0.1f, 0.1f);
            string title = null;
            bool showResume = false;

            bool leaving = client != null && client.LeftRoom;
            if (leaving) _wasEverJoined = false;
            if (!leaving && client != null && client.IsJoined)
            {
                if (client.Stopped) { title = "ALL-STOP"; key = "stop"; bg = new Color(0.9f, 0.05f, 0.05f); showResume = client.IsHost; }
                else if (client.ActionsPausedForTracking) { title = "TRACKING PAUSED"; key = "track"; bg = new Color(0.95f, 0.55f, 0.05f); }
                else if (client.HostPaused) { title = "HOST PAUSED"; key = "host"; bg = new Color(0.2f, 0.45f, 0.9f); }
            }
            else if (!leaving && client != null && client.Link != HauntLinkState.Disconnected)
            {
                title = "JOINING..."; key = "join"; bg = new Color(0.3f, 0.3f, 0.3f);
            }
            else if (client != null && _wasEverJoined)
            {
                title = "RECONNECTING..."; key = "recon"; bg = new Color(0.3f, 0.3f, 0.3f);
            }
            if (!leaving && client != null && client.IsJoined) _wasEverJoined = true;
            bool canLeave = !leaving && client != null && (_wasEverJoined || client.Link != HauntLinkState.Disconnected);
            _leave.gameObject.SetActive(canLeave);
            _mode.gameObject.SetActive(!canLeave);
            if (!canLeave) _leavePrompt.SetActive(false);

            _bannerKey = key;
            bool visible = title != null;
            _banner.gameObject.SetActive(visible);
            _bannerBg.gameObject.SetActive(visible);
            _bannerSub.gameObject.SetActive(visible);
            if (visible)
            {
                _banner.text = title;
                bool stop = key == "stop", styled = HauntStyle.Current != null;
                bg = HauntStyle.Hud(stop ? "danger" : "panel", bg);
                bg.a = styled ? 1f : 0.72f; _bannerBg.color = bg;
                _banner.color = _bannerSub.color = HauntStyle.Hud(stop ? "onDanger" : "text", Color.white);
                RefreshBannerSub();
            }
            if (_resume != null) _resume.gameObject.SetActive(showResume);
            if (_allStop != null) _allStop.gameObject.SetActive(showAllStopButton && client != null && client.IsJoined && !client.Stopped);
        }
        bool _wasEverJoined;

        void RefreshBannerSub()
        {
            if (_bannerSub == null || client == null) return;
            switch (_bannerKey)
            {
                case "track":
                    _bannerSub.text = client.TrackingImmune
                        ? "Immunity ON. Slowly aim at a familiar floor or corner."
                        : "Aim at the floor or a corner. Immunity pending (" + client.SecondsSinceTrackingLost.ToString("0.0") + "s)";
                    break;
                case "host": _bannerSub.text = "Waiting for the host to reconnect."; break;
                case "stop": _bannerSub.text = client.IsHost ? "Everyone stopped. Tap RESUME when it is safe." : "Everyone stopped. Host resumes."; break;
                default: _bannerSub.text = ""; break;
            }
        }

        // ------------------------------------------------------------------ build

        void Build()
        {
            var go = new GameObject("RecHudCanvas");
            go.transform.SetParent(transform, false);
            _canvas = go.AddComponent<Canvas>();
            _canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            _canvas.sortingOrder = sortingOrder;
            var scaler = go.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1080, 1920);
            scaler.matchWidthOrHeight = 0.5f;
            go.AddComponent<GraphicRaycaster>();

            if (EventSystem.current == null)
            {
                var es = new GameObject("EventSystem");
                es.AddComponent<EventSystem>();
                es.AddComponent<StandaloneInputModule>();
            }

            // Safe-area root so notches/cutouts never hide the HUD.
            var safe = new GameObject("SafeArea", typeof(RectTransform)).GetComponent<RectTransform>();
            safe.SetParent(go.transform, false);
            var sa = Screen.safeArea;
            safe.anchorMin = new Vector2(sa.xMin / Screen.width, sa.yMin / Screen.height);
            safe.anchorMax = new Vector2(sa.xMax / Screen.width, sa.yMax / Screen.height);
            safe.offsetMin = safe.offsetMax = Vector2.zero;

            // plates behind the readings, clear without a style
            Plate(safe, new Vector2(0, 1), new Vector2(28, -30), new Vector2(170, 54));
            Plate(safe, new Vector2(0.5f, 1), new Vector2(0, -30), new Vector2(240, 54));
            Plate(safe, new Vector2(1, 1), new Vector2(-28, -30), new Vector2(230, 54));
            Plate(safe, new Vector2(0, 0), new Vector2(28, 38), new Vector2(300, 54));

            // top-left: REC dot + REC
            _recDot = NewImage("RecDot", safe, new Color(1f, 0.1f, 0.1f), CircleSprite());
            Place(_recDot.rectTransform, new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(40, -40), new Vector2(34, 34));
            _recText = NewText("RecText", safe, "REC", 40, TextAnchor.MiddleLeft, Color.white);
            Place(_recText.rectTransform, new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(84, -34), new Vector2(160, 46));

            // top-center: NIGHT
            _mode = NewText("Mode", safe, modeLabel, 34, TextAnchor.MiddleCenter, new Color(0.8f, 1f, 0.85f));
            Place(_mode.rectTransform, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -34), new Vector2(240, 46));

            // top-right: battery
            _battery = NewText("Battery", safe, "BAT --", 34, TextAnchor.MiddleRight, Color.white);
            Place(_battery.rectTransform, new Vector2(1, 1), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-40, -34), new Vector2(260, 46));

            // bottom-left: timecode
            _timecode = NewText("Timecode", safe, "00:00:00:00", 40, TextAnchor.MiddleLeft, Color.white);
            Place(_timecode.rectTransform, new Vector2(0, 0), new Vector2(0, 0), new Vector2(0, 0), new Vector2(40, 40), new Vector2(420, 50));

            // safety banner (upper third)
            _bannerBg = NewImage("BannerBg", safe, new Color(0.85f, 0.1f, 0.1f, 0.72f), null);
            Place(_bannerBg.rectTransform, new Vector2(0.5f, 0.78f), new Vector2(0.5f, 0.78f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(900, 190));
            _banner = NewText("Banner", _bannerBg.rectTransform, "", 64, TextAnchor.MiddleCenter, Color.white);
            Place(_banner.rectTransform, new Vector2(0, 0.45f), new Vector2(1, 1), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            _bannerSub = NewText("BannerSub", _bannerBg.rectTransform, "", 30, TextAnchor.MiddleCenter, Color.white);
            Place(_bannerSub.rectTransform, new Vector2(0, 0), new Vector2(1, 0.45f), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            _bannerBg.raycastTarget = false; _banner.raycastTarget = false; _bannerSub.raycastTarget = false;
            _bannerBg.gameObject.SetActive(false);

            // bottom-right: one-tap ALL-STOP
            _allStop = NewButton("AllStop", safe, "ALL-STOP", new Color(0.8f, 0.05f, 0.05f, 0.85f), new Vector2(300, 120), new Vector2(1, 0), new Vector2(-40, 40));
            _allStop.onClick.AddListener(() => { if (client != null) client.AllStop(); });
            _allStop.gameObject.SetActive(false);

            // host-only RESUME next to it (shown only while stopped and host)
            _resume = NewButton("Resume", safe, "RESUME", new Color(0.1f, 0.55f, 0.2f, 0.9f), new Vector2(300, 120), new Vector2(1, 0), new Vector2(-360, 40));
            _resume.onClick.AddListener(() => { if (client != null) client.ResumeAfterStop(); });
            _resume.gameObject.SetActive(false);

            // Use the NIGHT slot so the scan controls, tracking banner and emergency buttons stay clear.
            _leave = NewButton("LeaveRoom", safe, "LEAVE ROOM", new Color(.09f,.11f,.15f,.9f),
                new Vector2(294, 94), new Vector2(.5f, 1f), new Vector2(0, -6));
            _leave.GetComponentInChildren<Text>().fontSize = 34;
            var prompt = NewImage("LeavePrompt", safe, new Color(.06f,.07f,.09f,.98f), null);
            prompt.raycastTarget = true;
            Place(prompt.rectTransform, Vector2.one * .5f, Vector2.one * .5f, Vector2.one * .5f,
                Vector2.zero, new Vector2(850, 340));
            _leavePrompt = prompt.gameObject;
            var warning = NewText("LeaveWarning", prompt.transform,
                "Leave this room?\nYou give up your spot. During prep,\nthe group may return to the lobby.",
                36, TextAnchor.MiddleCenter, Color.white);
            Place(warning.rectTransform, new Vector2(0,.46f), Vector2.one, Vector2.one * .5f, Vector2.zero, Vector2.zero);
            var stay = NewButton("Stay", prompt.transform, "STAY", new Color(.18f,.26f,.34f),
                new Vector2(375, 114), Vector2.zero, new Vector2(32, 30));
            var confirm = NewButton("ConfirmLeave", prompt.transform, "LEAVE", new Color(.61f,.15f,.1f),
                new Vector2(375, 114), new Vector2(1, 0), new Vector2(-32, 30));
            _leavePrompt.SetActive(false);
            _leave.onClick.AddListener(() => _leavePrompt.SetActive(true));
            stay.onClick.AddListener(() => _leavePrompt.SetActive(false));
            confirm.onClick.AddListener(() =>
            {
                if (!_leavePrompt.activeSelf || client == null) return;
                _leavePrompt.SetActive(false);
                client.LeaveRoom();
                RefreshBanner();
            });
        }

        static void Place(RectTransform rt, Vector2 aMin, Vector2 aMax, Vector2 pivot, Vector2 pos, Vector2 size)
        {
            rt.anchorMin = aMin; rt.anchorMax = aMax; rt.pivot = pivot;
            if (size == Vector2.zero) { rt.offsetMin = rt.offsetMax = Vector2.zero; }
            else { rt.anchoredPosition = pos; rt.sizeDelta = size; }
        }

        void Plate(Transform parent, Vector2 corner, Vector2 pos, Vector2 size)
        {
            Image p = NewImage("Plate", parent, Color.clear, null);
            Place(p.rectTransform, corner, corner, corner, pos, size);
            _plates.Add(p);
        }

        Text NewText(string name, Transform parent, string text, int size, TextAnchor anchor, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var t = go.AddComponent<Text>();
            t.font = _font; t.text = text; t.fontSize = size; t.alignment = anchor; t.color = color;
            t.horizontalOverflow = HorizontalWrapMode.Overflow; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.raycastTarget = false;
            var shadow = go.AddComponent<Shadow>();
            shadow.effectColor = new Color(0, 0, 0, 0.8f); shadow.effectDistance = new Vector2(2, -2);
            return t;
        }

        static Image NewImage(string name, Transform parent, Color color, Sprite sprite)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.color = color; img.sprite = sprite; img.raycastTarget = false;
            return img;
        }

        Button NewButton(string name, Transform parent, string label, Color bg, Vector2 size, Vector2 anchor, Vector2 pos)
        {
            var img = NewImage(name, parent, bg, null);
            img.raycastTarget = true;
            Place(img.rectTransform, anchor, anchor, anchor, pos, size);
            var btn = img.gameObject.AddComponent<Button>();
            btn.targetGraphic = img;
            var txt = NewText(name + "Label", img.rectTransform, label, 44, TextAnchor.MiddleCenter, Color.white);
            Place(txt.rectTransform, Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            return btn;
        }

        internal static Sprite CircleSprite()
        {
            if (_circle != null) return _circle;
            const int n = 64;
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, false) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[n * n];
            float r = n * 0.5f - 1f;
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(n * 0.5f, n * 0.5f));
                    byte a = (byte)(Mathf.Clamp01(r - d + 1f) * 255f);
                    px[y * n + x] = new Color32(255, 255, 255, a);
                }
            tex.SetPixels32(px);
            tex.Apply(false, true);
            _circle = Sprite.Create(tex, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f), 100f);
            return _circle;
        }
    }
}
