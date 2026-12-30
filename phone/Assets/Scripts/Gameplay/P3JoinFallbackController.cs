using System;
using System.Collections.Generic;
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
    /// The tracker binding only checks camera availability.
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

        public bool IsVisible => _panel != null && _panel.activeSelf;
        public Func<bool> MapExists;
        public bool IsScanning => _cam != null;
        // The last submitted address, without pairing credentials.
        public P3JoinTarget LastTarget { get; private set; }

        Canvas _canvas;
        Font _font;
        InputField _input;
        Text _status, _title, _placeholder, _submitLabel, _launcherLabel;
        GameObject _panel;
        Button _launcher, _pasteButton;
        int _interactionVersion, _scanVersion;
        int _panelJoinGeneration, _panelPackageGeneration;
        RoomLocationTracker _tracker;
        string _panelRoomId, _panelServerBaseUrl;
        WebCamTexture _cam;
        IBarcodeReader _reader;
        Color32[] _pixels;
        Coroutine _pendingDispatch;
        float _scanStartedAt, _nextScanAt, _enabledAt;
        bool _serverSeen, _autoShown;

        // =================================================================== parsing (pure, static, testable)

        /// <summary>
        /// Accepts "http(s)://host[:port][/...][?origin=&amp;setId=&amp;jobId=&amp;capability=]" or a bare "host[:port]" (http assumed).
        /// Also accepts private pairing credentials in a #haunt-pair? fragment.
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
            const string pairMarker = "#haunt-pair";
            int fragmentStart = text.IndexOf('#');
            if (fragmentStart >= 0)
            {
                string fragment = text.Substring(fragmentStart);
                if (fragment == pairMarker || fragment.StartsWith(pairMarker + "?", StringComparison.Ordinal))
                {
                    int queryStart = text.IndexOf('?');
                    string queryParameters = queryStart >= 0 && queryStart < fragmentStart
                        ? text.Substring(queryStart + 1, fragmentStart - queryStart - 1)
                        : "";
                    if (!TryParsePrivatePairing(fragment, pairMarker.Length, queryParameters, t))
                    {
                        error = "The private room pairing link is invalid.";
                        return false;
                    }
                    target = t;
                    return true;
                }
            }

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

        static bool TryParsePrivatePairing(string fragment, int markerLength, string query, P3JoinTarget target)
        {
            foreach (string parameter in query.Split('&'))
            {
                int equals = parameter.IndexOf('=');
                string key = Decode(parameter, 0, equals < 0 ? parameter.Length : equals);
                if (string.Equals(key, "origin", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(key, "setId", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(key, "jobId", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(key, "capability", StringComparison.OrdinalIgnoreCase))
                    return false;
            }

            if (fragment.Length <= markerLength + 1) return false;
            var fields = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (string parameter in fragment.Substring(markerLength + 1).Split('&'))
            {
                int equals = parameter.IndexOf('=');
                if (equals <= 0) return false;
                string key = Decode(parameter, 0, equals);
                string value = Decode(parameter, equals + 1, parameter.Length);
                if ((key != "setId" && key != "jobId" && key != "capability") ||
                    value == null || fields.ContainsKey(key))
                    return false;
                fields.Add(key, value);
            }

            if (!fields.TryGetValue("setId", out string setId) || !SafeId(setId) ||
                !fields.TryGetValue("jobId", out string jobId) || !SafeId(jobId) ||
                !fields.TryGetValue("capability", out string capability) || !IsPrivatePairingTicket(capability))
                return false;

            target.SetId = setId;
            target.JobId = jobId;
            target.Capability = capability;
            return true;
        }

        static bool IsPrivatePairingTicket(string value)
        {
            // 32 bytes encode to 43 unpadded base64url characters.
            if (value.Length != 43) return false;
            const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
            foreach (char c in value)
                if (alphabet.IndexOf(c) < 0) return false;
            return alphabet.IndexOf(value[value.Length - 1]) % 4 == 0;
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
            if (!CanUsePanel()) return false;
            bool pairingOnly = _panelRoomId != null;
            int packageGeneration = client != null ? client.RoomPackageGeneration : 0;
            CancelPendingDispatch();
            int version = ++_interactionVersion;
            if (!TryParse(text, out var target, out var error))
                return Reject(pairingOnly && string.IsNullOrWhiteSpace(text) ? "Enter the room pairing link." : error);

            if (pairingOnly && !target.HasPairing)
                return Reject("Use the full room pairing link from the PC.");
            if (pairingOnly && !string.Equals(target.BaseUrl, client.ServerBaseUrl, StringComparison.OrdinalIgnoreCase))
                return Reject("This pairing link is for a different PC.");

            bool wasScanning = IsScanning;
            StopQrScan();
            if (_input != null) _input.text = "";
            LastTarget = new P3JoinTarget { BaseUrl = target.BaseUrl };
            TargetParsed?.Invoke(target);
            SetStatus(pairingOnly ? "Applying room pairing..." : "Connecting to " + target.BaseUrl + "...");
            if (version != _interactionVersion) return true;
            if (wasScanning && isActiveAndEnabled)
                _pendingDispatch = StartCoroutine(DispatchAfterCameraRelease(target, version, packageGeneration));
            else
                DispatchTarget(target, version, packageGeneration);
            return true;
        }

        bool Reject(string reason)
        {
            SetStatus(reason);
            ParseFailed?.Invoke(reason);
            return false;
        }

        System.Collections.IEnumerator DispatchAfterCameraRelease(P3JoinTarget target, int version, int packageGeneration)
        {
            // Give Android a frame to release the QR camera before starting AR.
            yield return null;
            _pendingDispatch = null;
            DispatchTarget(target, version, packageGeneration);
        }

        void DispatchTarget(P3JoinTarget target, int version, int packageGeneration)
        {
            if (version != _interactionVersion || !CanUsePanel() || !IsCurrentPackage(packageGeneration)) return;

            if (_panelRoomId != null)
            {
                if (!target.HasPairing || !string.Equals(target.BaseUrl, client.ServerBaseUrl, StringComparison.OrdinalIgnoreCase))
                    return;
                PairingRequested?.Invoke(target.PairingOrigin, target.SetId, target.JobId, target.Capability);
                if (version == _interactionVersion) Hide();
                return;
            }

            ConnectRequested?.Invoke(target.BaseUrl);
            if (target.HasPairing && IsCurrentPackage(packageGeneration))
                PairingRequested?.Invoke(target.PairingOrigin, target.SetId, target.JobId, target.Capability);
        }

        void CancelPendingDispatch()
        {
            if (_pendingDispatch != null)
            {
                StopCoroutine(_pendingDispatch);
                _pendingDispatch = null;
            }
        }

        bool CanPairInLobby()
        {
            if (client == null || string.IsNullOrEmpty(client.RoomId)) return false;
            var view = client.View;
            return client.IsCurrentSession(view) && view.phase == "LOBBY" && !client.Stopped && !view.stopped;
        }

        bool IsCurrentPackage(int generation) => generation == (client != null ? client.RoomPackageGeneration : 0);

        bool CanUsePanel()
        {
            if (!isActiveAndEnabled) return false;
            if (_panelRoomId == null)
                return client == null || client.Link == HauntLinkState.Disconnected;
            return IsVisible && CanPairInLobby() &&
                _panelJoinGeneration == client.JoinGeneration && _panelRoomId == client.RoomId &&
                _panelServerBaseUrl == client.ServerBaseUrl && IsCurrentPackage(_panelPackageGeneration);
        }

        public void Show()
        {
            if (!isActiveAndEnabled || IsVisible) return;
            bool pairingOnly = CanPairInLobby();
            if (!pairingOnly && client != null && client.Link != HauntLinkState.Disconnected) return;

            EnsureUi();
            _panelRoomId = pairingOnly ? client.RoomId : null;
            _panelJoinGeneration = pairingOnly ? client.JoinGeneration : 0;
            _panelPackageGeneration = client != null ? client.RoomPackageGeneration : 0;
            _panelServerBaseUrl = pairingOnly ? client.ServerBaseUrl : null;
            _title.text = pairingOnly ? "PAIR ROOM TRACKING" : "JOIN THE HAUNT";
            _placeholder.text = pairingOnly ? "Paste room pairing link" : "http://192.168.1.20:3000";
            _submitLabel.text = pairingOnly ? "PAIR" : "CONNECT";
            _pasteButton.gameObject.SetActive(pairingOnly);
            _input.contentType = pairingOnly ? InputField.ContentType.Password : InputField.ContentType.Standard;
            _input.lineType = InputField.LineType.SingleLine;
            _input.keyboardType = TouchScreenKeyboardType.URL;
            if (!pairingOnly && client != null && client.LeftRoom) _input.text = client.ServerBaseUrl ?? "";
            _status.text = "";
            _panel.SetActive(true);
            RefreshLauncher();
            VisibilityChanged?.Invoke(true);
        }

        public void Hide()
        {
            ++_interactionVersion;
            CancelPendingDispatch();
            StopQrScan();
            _panelRoomId = null;
            _panelServerBaseUrl = null;
            if (!IsVisible) return;
            _input.DeactivateInputField();
            _input.text = "";
            _panel.SetActive(false);
            RefreshLauncher();
            VisibilityChanged?.Invoke(false);
        }

        public void Bind(MinotaurClient c, LanBeaconDiscovery d)
        {
            if (client != c || discovery != d) Hide();
            Unwire();
            client = c; discovery = d;
            if (isActiveAndEnabled)
            {
                Wire();
                RefreshLauncher();
            }
        }

        // =================================================================== QR (own ZXing scan; the AR camera must not be running)

        public void BindTracker(RoomLocationTracker tracker)
        {
            if (_tracker != tracker) StopQrScan();
            _tracker = tracker;
        }

        public bool StartQrScan()
        {
            if (!IsVisible || !CanUsePanel()) return false;
            if (CameraInUse()) return false;
            if (_cam != null) return true;
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam))
            {
                StartCoroutine(AskCameraThenScan(++_scanVersion));
                return true;
            }
            return OpenCamera();
        }

        System.Collections.IEnumerator AskCameraThenScan(int version)
        {
            yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);
            if (version != _scanVersion || !IsVisible || !CanUsePanel()) yield break;
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) { SetStatus("Camera permission denied. Paste the link instead."); yield break; }
            OpenCamera();
        }

        bool CameraInUse()
        {
            if (!TrackingOwnsCamera(_tracker != null && _tracker.IsActive,
                _tracker != null && _tracker.ResumePending, ARSession.state)) return false;
            StopQrScan();
            SetStatus("The camera is in use by AR tracking. Paste the link instead.");
            return true;
        }

        public static bool TrackingOwnsCamera(bool active, bool resumePending, ARSessionState state) =>
            active || resumePending || state == ARSessionState.SessionInitializing || state == ARSessionState.SessionTracking;

        bool OpenCamera()
        {
            if (CameraInUse()) return false;
            var devices = WebCamTexture.devices;
            if (devices.Length == 0) { SetStatus("No camera found. Paste the link instead."); return false; }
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
            ++_scanVersion;
            if (_cam == null) return;
            _cam.Stop();
            Destroy(_cam);
            _cam = null; _pixels = null;
        }

        void PumpQr()
        {
            if (_cam == null || CameraInUse()) return;
            float now = Time.realtimeSinceStartup;
            if (now - _scanStartedAt > qrScanTimeoutSeconds) { StopQrScan(); SetStatus("QR scan timed out. Paste the link instead."); return; }
            if (now < _nextScanAt || !_cam.didUpdateThisFrame || _cam.width < 16) return;
            _nextScanAt = now + 1f / Mathf.Max(1f, qrScanFps);
            if (_pixels == null || _pixels.Length != _cam.width * _cam.height) _pixels = new Color32[_cam.width * _cam.height];
            _cam.GetPixels32(_pixels);
            Result r = null;
            try { r = _reader.Decode(_pixels, _cam.width, _cam.height); } catch { }
            if (r != null && !string.IsNullOrEmpty(r.Text))
            {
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

        void OnDisable()
        {
            Unwire();
            Hide();
            if (_canvas != null) _canvas.enabled = false;
        }

        void Wire()
        {
            if (client != null)
            {
                client.LinkStateChanged -= OnLink;
                client.LinkStateChanged += OnLink;
                client.SnapshotReceived -= OnSnapshot;
                client.SnapshotReceived += OnSnapshot;
                client.ActionsPausedChanged -= OnActionsPaused;
                client.ActionsPausedChanged += OnActionsPaused;
                client.RoomPackageInvalidated -= Hide;
                client.RoomPackageInvalidated += Hide;
            }
            if (discovery != null) { discovery.ServerFound -= OnServerFound; discovery.ServerFound += OnServerFound; }
        }

        void Unwire()
        {
            if (client != null)
            {
                client.LinkStateChanged -= OnLink;
                client.SnapshotReceived -= OnSnapshot;
                client.ActionsPausedChanged -= OnActionsPaused;
                client.RoomPackageInvalidated -= Hide;
            }
            if (discovery != null) discovery.ServerFound -= OnServerFound;
        }

        void OnServerFound(HauntServerInfo s) { _serverSeen = true; }
        void OnLink(HauntLinkState state)
        {
            // Leave the manual panel open to show the connection in progress. A join or
            // loss of the joined seat invalidates any pending pairing input.
            if (state == HauntLinkState.Joined || _panelRoomId != null)
                Hide();
            else
            {
                ++_interactionVersion;
                CancelPendingDispatch();
                StopQrScan();
            }
            RefreshLauncher();
        }

        void OnSnapshot(MinotaurView _) => RefreshLauncher();
        void OnActionsPaused(bool _, string __) => RefreshLauncher();

        void RefreshLauncher()
        {
            if (!isActiveAndEnabled) return;
            if (IsVisible && _panelRoomId != null && !CanUsePanel())
            {
                Hide();
                return;
            }

            bool pairingOnly = CanPairInLobby();
            // Pairing needs a map the PC built. Every other room is scanned with the phone (RoomSetup), which uses this place.
            if (pairingOnly && MapExists != null && !MapExists()) pairingOnly = false;
            bool showLauncher = !IsVisible && (pairingOnly || client == null || client.Link == HauntLinkState.Disconnected);
            if (!showLauncher && _canvas == null) return;
            EnsureUi();
            _canvas.enabled = IsVisible || showLauncher;
            _launcher.gameObject.SetActive(showLauncher);
            string label = pairingOnly ? "PAIR ROOM" : "MANUAL CONNECT";
            if (_launcherLabel.text != label) _launcherLabel.text = label;
        }

        void Update()
        {
            RefreshLauncher();
            PumpQr();
            if (_autoShown || autoShowAfterSeconds <= 0f || _serverSeen || IsVisible) return;
            if (client != null && client.Link != HauntLinkState.Disconnected) return;
            if (Time.realtimeSinceStartup - _enabledAt < autoShowAfterSeconds) return;
            _autoShown = true;
            Show();
            SetStatus("No PC found on this Wi-Fi (the router may block discovery). Enter its address or scan the QR.");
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

            _launcher = B4Ui.MakeButton(root, "OpenJoinFallback", "PAIR ROOM", _font, new Color(0.15f, 0.4f, 0.75f),
                0.66f, 0.836f, 0.95f, 0.881f);
            _launcherLabel = _launcher.GetComponentInChildren<Text>();
            _launcherLabel.resizeTextForBestFit = true;
            _launcherLabel.resizeTextMinSize = 18;
            _launcherLabel.resizeTextMaxSize = 32;
            _launcher.onClick.AddListener(Show);

            var bg = new GameObject("Panel").AddComponent<Image>();
            _panel = bg.gameObject;
            bg.transform.SetParent(root, false);
            bg.color = new Color(0f, 0f, 0f, 0.88f);
            B4Ui.Anchor(bg.rectTransform, 0.04f, 0.30f, 0.96f, 0.72f);

            _title = B4Ui.MakeText(bg.transform, "Title", "JOIN THE HAUNT", 46, _font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(_title.rectTransform, 0.04f, 0.82f, 0.96f, 0.97f);

            var inputBg = new GameObject("InputBg").AddComponent<Image>();
            inputBg.transform.SetParent(bg.transform, false);
            inputBg.color = new Color(1f, 1f, 1f, 0.95f);
            B4Ui.Anchor(inputBg.rectTransform, 0.04f, 0.58f, 0.96f, 0.78f);
            var inputText = B4Ui.MakeText(inputBg.transform, "Text", "", 36, _font, TextAnchor.MiddleLeft, Color.black);
            B4Ui.Anchor(inputText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            _placeholder = B4Ui.MakeText(inputBg.transform, "Placeholder", "http://192.168.1.20:3000", 32, _font, TextAnchor.MiddleLeft, new Color(0.4f, 0.4f, 0.4f));
            B4Ui.Anchor(_placeholder.rectTransform, 0.02f, 0f, 0.98f, 1f);
            _input = inputBg.gameObject.AddComponent<InputField>();
            _input.textComponent = inputText; _input.placeholder = _placeholder;
            _input.characterLimit = MaxInputLength;

            var go = B4Ui.MakeButton(bg.transform, "Connect", "CONNECT", _font, new Color(0.15f, 0.55f, 0.25f, 1f), 0.04f, 0.36f, 0.48f, 0.54f);
            _submitLabel = go.GetComponentInChildren<Text>();
            go.onClick.AddListener(() => Submit(_input.text));
            var scan = B4Ui.MakeButton(bg.transform, "Scan", "SCAN QR", _font, new Color(0.15f, 0.4f, 0.75f, 1f), 0.52f, 0.36f, 0.96f, 0.54f);
            scan.onClick.AddListener(() => StartQrScan());

            _status = B4Ui.MakeText(bg.transform, "Status", "", 32, _font, TextAnchor.UpperLeft, new Color(1f, 0.9f, 0.5f));
            B4Ui.Anchor(_status.rectTransform, 0.04f, 0.12f, 0.96f, 0.34f);

            _pasteButton = B4Ui.MakeButton(bg.transform, "PastePairingLink", "PASTE & PAIR", _font,
                new Color(0.15f, 0.55f, 0.25f), 0.04f, 0.01f, 0.50f, 0.11f);
            _pasteButton.onClick.AddListener(() =>
            {
                if (_panelRoomId != null && CanUsePanel()) Submit(GUIUtility.systemCopyBuffer);
            });

            var close = B4Ui.MakeButton(bg.transform, "Close", "CLOSE", _font, new Color(0.4f, 0.4f, 0.4f, 1f), 0.54f, 0.01f, 0.96f, 0.11f);
            close.onClick.AddListener(Hide);
            _panel.SetActive(false);
            _canvas.enabled = false;
        }
    }
}
