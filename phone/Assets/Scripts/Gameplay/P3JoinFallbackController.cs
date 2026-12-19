using System;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using ZXing;
using ZXing.Common;

namespace ARPartyHorror.Haunt
{
    /// <summary>Validated result of parsing a pasted / scanned join link. Pairing fields are all-or-nothing.</summary>
    public sealed class P3JoinTarget
    {
        public string BaseUrl;     // scheme://host:port (no path, query or credentials)
        public string Origin;      // optional ?origin= (same rules as BaseUrl); falls back to BaseUrl for pairing
        public string SetId;
        public string JobId;
        public string Capability;
        public bool HasPairing => !string.IsNullOrEmpty(SetId) && !string.IsNullOrEmpty(JobId) && !string.IsNullOrEmpty(Capability);
        public string PairingOrigin => string.IsNullOrEmpty(Origin) ? BaseUrl : Origin;
    }

    /// <summary>
    /// Lane B4 join fallback for networks that block LAN multicast/UDP discovery (router client isolation): type or scan an
    /// http(s) LAN URL, optionally carrying the Room Location Tracking pairing as query parameters
    /// (origin, setId, jobId, capability). Raises events; HauntP3Bootstrap wires them:
    ///   ConnectRequested -> bootstrap.ConnectToUrl(baseUrl)
    ///   PairingRequested -> bootstrap.ConfigureLocationTracking(origin, setId, jobId, capability, true, true)
    /// Nothing here talks to the network or touches the tracker itself.
    /// </summary>
    public sealed class P3JoinFallbackController : MonoBehaviour
    {
        public const int MaxInputLength = 1024;
        public const int MaxUrlLength = 512;
        public const int MaxIdLength = 128;
        public const int MaxCapabilityLength = 512;

        [Header("Wiring (optional)")]
        [SerializeField] MinotaurClient client;
        [SerializeField] LanBeaconDiscovery discovery;
        [SerializeField, Tooltip("Show the fallback automatically when no server was discovered after this many seconds (0 = never).")] float autoShowAfterSeconds = 10f;
        [SerializeField] int sortingOrder = 480;
        [SerializeField] float qrScanFps = 8f;
        [SerializeField] float qrScanTimeoutSeconds = 45f;

        public event Action<string> ConnectRequested;                 // baseUrl
        public event Action<string, string, string, string> PairingRequested; // origin, setId, jobId, capability
        public event Action<P3JoinTarget> TargetParsed;
        public event Action<string> ParseFailed;                      // human-readable reason
        public event Action<string> StatusChanged;
        public event Action<bool> VisibilityChanged;

        public bool IsVisible => _canvas != null && _canvas.enabled;
        public bool IsScanning => _cam != null;
        public P3JoinTarget LastTarget { get; private set; }

        Canvas _canvas;
        Font _font;
        InputField _input;
        Text _status;
        Button _scanBtn;
        WebCamTexture _cam;
        IBarcodeReader _reader;
        Color32[] _pixels;
        Coroutine _pendingDispatch;
        float _scanStartedAt, _nextScanAt, _enabledAt;
        bool _serverSeen, _autoShown;

        // =================================================================== parsing (pure, static, testable)

        /// <summary>
        /// Accepts "http(s)://host[:port][/...][?origin=&amp;setId=&amp;jobId=&amp;capability=]" or a bare "host[:port]" (http assumed).
        /// Rejects any other scheme, credentials, control characters, over-long values and partial pairing.
        /// </summary>
        public static bool TryParse(string text, out P3JoinTarget target, out string error)
        {
            target = null; error = null;
            if (string.IsNullOrWhiteSpace(text)) { error = "Enter the PC address (for example 192.168.1.20:3000)."; return false; }
            text = text.Trim();
            if (text.Length > MaxInputLength) { error = "That link is too long."; return false; }
            for (int i = 0; i < text.Length; i++) if (char.IsControl(text[i]) || char.IsWhiteSpace(text[i])) { error = "The link contains spaces or invalid characters."; return false; }

            int delim = text.IndexOfAny(new[] { '/', '?', '#' });
            int schemeEnd = text.IndexOf("://", StringComparison.Ordinal);
            bool hasScheme = schemeEnd >= 0 && (delim < 0 || schemeEnd < delim);
            if (hasScheme)
            {
                string scheme = text.Substring(0, schemeEnd);
                if (!string.Equals(scheme, "http", StringComparison.OrdinalIgnoreCase) && !string.Equals(scheme, "https", StringComparison.OrdinalIgnoreCase))
                { error = "Only http:// or https:// links are accepted."; return false; }
            }
            else
            {
                string authoritySegment = delim >= 0 ? text.Substring(0, delim) : text;
                if (authoritySegment.IndexOf(':') >= 0 && !LooksLikeHostPort(authoritySegment))
                { error = "Only http:// or https:// links are accepted."; return false; }
                text = "http://" + text;
            }

            if (!TryAuthority(text, out string baseUrl, out Uri uri, out error)) return false;

            var t = new P3JoinTarget { BaseUrl = baseUrl };
            string query = uri.Query;
            if (!string.IsNullOrEmpty(query))
            {
                string origin = null, setId = null, jobId = null, cap = null;
                int pos = 1; // skip '?'
                while (pos <= query.Length)
                {
                    int amp = query.IndexOf('&', pos); if (amp < 0) amp = query.Length;
                    int eq = query.IndexOf('=', pos);
                    if (eq > pos && eq < amp)
                    {
                        string k = Decode(query, pos, eq), v = Decode(query, eq + 1, amp);
                        if (k == null || v == null) { error = "The link has a malformed parameter."; return false; }
                        switch (k)
                        {
                            case "origin": origin = v.Trim(); break;
                            case "setId": setId = v.Trim(); break;
                            case "jobId": jobId = v.Trim(); break;
                            case "capability": cap = v.Trim(); break;
                        }
                    }
                    pos = amp + 1;
                }

                if (!string.IsNullOrEmpty(origin))
                {
                    if (origin.Length > MaxUrlLength || !TryAuthority(origin, out string o, out _, out _)) { error = "The pairing origin is not a valid http(s) address."; return false; }
                    t.Origin = o;
                }
                bool any = !string.IsNullOrEmpty(setId) || !string.IsNullOrEmpty(jobId) || !string.IsNullOrEmpty(cap);
                if (any)
                {
                    if (!SafeId(setId) || !SafeId(jobId)) { error = "The pairing setId/jobId is missing or invalid."; return false; }
                    if (string.IsNullOrEmpty(cap) || cap.Length > MaxCapabilityLength || HasBadChar(cap)) { error = "The pairing capability is missing or invalid."; return false; }
                    t.SetId = setId; t.JobId = jobId; t.Capability = cap;
                }
            }
            target = t;
            return true;
        }

        static bool LooksLikeHostPort(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            int end = s.IndexOfAny(new[] { '/', '?', '#' });
            if (end < 0) end = s.Length;
            if (end <= 0) return false;
            int c = s.LastIndexOf(':', end - 1);
            if (c <= 0 || c == end - 1) return false;
            for (int i = c + 1; i < end; i++) { if (s[i] < '0' || s[i] > '9') return false; }
            return s.IndexOf("://", 0, end, StringComparison.Ordinal) < 0;
        }

        static bool TryAuthority(string url, out string authority, out Uri uri, out string error)
        {
            authority = null; error = null;
            if (url.Length > MaxUrlLength + MaxCapabilityLength + 256 || !Uri.TryCreate(url, UriKind.Absolute, out uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) || string.IsNullOrEmpty(uri.Host))
            { uri = null; error = "That is not a valid http(s) address."; return false; }
            if (!string.IsNullOrEmpty(uri.UserInfo)) { error = "Links with a user name or password are not accepted."; return false; }
            authority = uri.GetLeftPart(UriPartial.Authority);
            if (authority.Length > MaxUrlLength) { error = "That address is too long."; return false; }
            return true;
        }

        static string Decode(string s, int from, int to)
        {
            if (to < from || to - from > MaxCapabilityLength * 3) return null;
            try { return Uri.UnescapeDataString(s.Substring(from, to - from).Replace('+', ' ')); } catch { return null; }
        }

        static bool SafeId(string v)
        {
            if (string.IsNullOrEmpty(v) || v.Length > MaxIdLength) return false;
            for (int i = 0; i < v.Length; i++)
            {
                char c = v[i];
                if (!(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_' || c == '.' || c == ':')) return false;
            }
            return true;
        }

        static bool HasBadChar(string v)
        {
            for (int i = 0; i < v.Length; i++) if (char.IsControl(v[i]) || char.IsWhiteSpace(v[i])) return true;
            return false;
        }

        // =================================================================== public entry points

        /// <summary>Parse text from the input box, a QR, or any other source and raise the events. Returns true when accepted.</summary>
        public bool Submit(string text)
        {
            if (!TryParse(text, out var target, out var error))
            {
                SetStatus(error);
                ParseFailed?.Invoke(error);
                return false;
            }
            bool wasScanning = _cam != null;
            StopQrScan();
            CancelPendingDispatch();
            LastTarget = target;
            TargetParsed?.Invoke(target);
            SetStatus("Connecting to " + target.BaseUrl + (target.HasPairing ? " (room tracking paired)" : "") + "...");
            if (wasScanning && isActiveAndEnabled)
            {
                _pendingDispatch = StartCoroutine(DispatchAfterCameraRelease(target));
            }
            else
            {
                DispatchTarget(target);
            }
            return true;
        }

        System.Collections.IEnumerator DispatchAfterCameraRelease(P3JoinTarget target)
        {
            // Yield one frame after WebCamTexture.Stop()/Destroy() so Android releases the camera handle
            // before HauntP3Bootstrap calls BeginTracking() / starts ARSession.
            yield return null;
            _pendingDispatch = null;
            DispatchTarget(target);
        }

        void DispatchTarget(P3JoinTarget target)
        {
            if (target == null) return;
            ConnectRequested?.Invoke(target.BaseUrl);
            if (target.HasPairing) PairingRequested?.Invoke(target.PairingOrigin, target.SetId, target.JobId, target.Capability);
        }

        void CancelPendingDispatch()
        {
            if (_pendingDispatch != null)
            {
                StopCoroutine(_pendingDispatch);
                _pendingDispatch = null;
            }
        }

        public void Show() { EnsureUi(); if (_canvas.enabled) return; _canvas.enabled = true; VisibilityChanged?.Invoke(true); }
        public void Hide() { StopQrScan(); if (_canvas == null || !_canvas.enabled) return; _canvas.enabled = false; VisibilityChanged?.Invoke(false); }

        public void Bind(MinotaurClient c, LanBeaconDiscovery d)
        {
            Unwire();
            client = c; discovery = d;
            Wire();
        }

        // =================================================================== QR (own ZXing scan; the AR camera must not be running)

        public bool StartQrScan()
        {
            if (_cam != null) return true;
            var st = ARSession.state;
            if (st == ARSessionState.SessionInitializing || st == ARSessionState.SessionTracking)
            { SetStatus("The camera is in use by AR tracking. Type the PC address instead."); return false; }
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) { StartCoroutine(AskCameraThenScan()); return true; }
            return OpenCamera();
        }

        System.Collections.IEnumerator AskCameraThenScan()
        {
            yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) { SetStatus("Camera permission denied. Type the PC address instead."); yield break; }
            OpenCamera();
        }

        bool OpenCamera()
        {
            var devices = WebCamTexture.devices;
            if (devices.Length == 0) { SetStatus("No camera found. Type the PC address instead."); return false; }
            if (_reader == null)
                _reader = new BarcodeReader { AutoRotate = true, Options = new DecodingOptions { TryHarder = true, TryInverted = true, PossibleFormats = new System.Collections.Generic.List<BarcodeFormat> { BarcodeFormat.QR_CODE } } };
            string deviceName = devices[0].name;
            for (int i = 0; i < devices.Length; i++)
            {
                if (!devices[i].isFrontFacing)
                {
                    deviceName = devices[i].name;
                    break;
                }
            }
            _cam = new WebCamTexture(deviceName, 640, 480, 15);
            _cam.Play();
            _scanStartedAt = Time.realtimeSinceStartup; _nextScanAt = 0f;
            SetStatus("Point the camera at the QR code on the PC screen...");
            return true;
        }

        public void StopQrScan()
        {
            if (_cam == null) return;
            _cam.Stop();
            Destroy(_cam);
            _cam = null; _pixels = null;
        }

        void PumpQr()
        {
            if (_cam == null) return;
            float now = Time.realtimeSinceStartup;
            if (now - _scanStartedAt > qrScanTimeoutSeconds) { StopQrScan(); SetStatus("QR scan timed out. Type the PC address instead."); return; }
            if (now < _nextScanAt || !_cam.didUpdateThisFrame || _cam.width < 16) return;
            _nextScanAt = now + 1f / Mathf.Max(1f, qrScanFps);
            if (_pixels == null || _pixels.Length != _cam.width * _cam.height) _pixels = new Color32[_cam.width * _cam.height];
            _cam.GetPixels32(_pixels);
            Result r = null;
            try { r = _reader.Decode(_pixels, _cam.width, _cam.height); } catch { }
            if (r != null && !string.IsNullOrEmpty(r.Text))
            {
                if (_input != null) _input.text = r.Text.Length > MaxInputLength ? "" : r.Text;
                Submit(r.Text); // a bad QR sets the status and keeps scanning
            }
        }

        // =================================================================== auto-show / lifecycle

        void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (discovery == null) discovery = FindObjectOfType<LanBeaconDiscovery>();
            _enabledAt = Time.realtimeSinceStartup; _serverSeen = false; _autoShown = false;
            Wire();
        }

        void OnDisable() { Unwire(); CancelPendingDispatch(); StopQrScan(); }
        void OnDestroy() { Unwire(); CancelPendingDispatch(); StopQrScan(); }

        void Wire()
        {
            if (client != null) { client.LinkStateChanged -= OnLink; client.LinkStateChanged += OnLink; }
            if (discovery != null) { discovery.ServerFound -= OnServerFound; discovery.ServerFound += OnServerFound; }
        }

        void Unwire()
        {
            if (client != null) client.LinkStateChanged -= OnLink;
            if (discovery != null) discovery.ServerFound -= OnServerFound;
        }

        void OnServerFound(HauntServerInfo s) { _serverSeen = true; }
        void OnLink(HauntLinkState s) { if (s == HauntLinkState.Joined) Hide(); }

        void Update()
        {
            PumpQr();
            if (_autoShown || autoShowAfterSeconds <= 0f || _serverSeen) return;
            if (client != null && client.Link != HauntLinkState.Disconnected) return;
            if (Time.realtimeSinceStartup - _enabledAt < autoShowAfterSeconds) return;
            _autoShown = true;
            SetStatus("No PC found on this Wi-Fi (the router may block discovery). Enter its address or scan the QR.");
            Show();
        }

        void SetStatus(string s)
        {
            if (_status != null) _status.text = s ?? "";
            StatusChanged?.Invoke(s);
        }

        // =================================================================== programmatic panel

        void EnsureUi()
        {
            if (_canvas != null) return;
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("HauntJoinFallbackCanvas", sortingOrder, transform);
            var root = _canvas.transform;

            var bg = new GameObject("Panel").AddComponent<Image>();
            bg.transform.SetParent(root, false);
            bg.color = new Color(0f, 0f, 0f, 0.88f);
            B4Ui.Anchor(bg.rectTransform, 0.04f, 0.30f, 0.96f, 0.72f);

            var title = B4Ui.MakeText(bg.transform, "Title", "JOIN THE HAUNT", 46, _font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(title.rectTransform, 0.04f, 0.82f, 0.96f, 0.97f);

            var inputBg = new GameObject("InputBg").AddComponent<Image>();
            inputBg.transform.SetParent(bg.transform, false);
            inputBg.color = new Color(1f, 1f, 1f, 0.95f);
            B4Ui.Anchor(inputBg.rectTransform, 0.04f, 0.58f, 0.96f, 0.78f);
            var inputText = B4Ui.MakeText(inputBg.transform, "Text", "", 36, _font, TextAnchor.MiddleLeft, Color.black);
            B4Ui.Anchor(inputText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            var ph = B4Ui.MakeText(inputBg.transform, "Placeholder", "http://192.168.1.20:3000", 32, _font, TextAnchor.MiddleLeft, new Color(0.4f, 0.4f, 0.4f));
            B4Ui.Anchor(ph.rectTransform, 0.02f, 0f, 0.98f, 1f);
            _input = inputBg.gameObject.AddComponent<InputField>();
            _input.textComponent = inputText; _input.placeholder = ph;
            _input.contentType = InputField.ContentType.Standard;
            _input.lineType = InputField.LineType.SingleLine;
            _input.characterLimit = MaxInputLength;
            _input.keyboardType = TouchScreenKeyboardType.URL;

            var go = B4Ui.MakeButton(bg.transform, "Connect", "CONNECT", _font, new Color(0.15f, 0.55f, 0.25f, 1f), 0.04f, 0.36f, 0.48f, 0.54f);
            go.onClick.AddListener(() => Submit(_input.text));
            _scanBtn = B4Ui.MakeButton(bg.transform, "Scan", "SCAN QR", _font, new Color(0.15f, 0.4f, 0.75f, 1f), 0.52f, 0.36f, 0.96f, 0.54f);
            _scanBtn.onClick.AddListener(() => StartQrScan());

            _status = B4Ui.MakeText(bg.transform, "Status", "", 32, _font, TextAnchor.UpperLeft, new Color(1f, 0.9f, 0.5f));
            B4Ui.Anchor(_status.rectTransform, 0.04f, 0.12f, 0.96f, 0.34f);

            var close = B4Ui.MakeButton(bg.transform, "Close", "CLOSE", _font, new Color(0.4f, 0.4f, 0.4f, 1f), 0.30f, 0.01f, 0.70f, 0.11f);
            close.onClick.AddListener(Hide);
            _canvas.enabled = false;
        }
    }
}
