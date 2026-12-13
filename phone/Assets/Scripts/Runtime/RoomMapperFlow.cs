using System;
using System.Collections;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UI;

namespace ARPartyHorror
{
    public class RoomMapperFlow : MonoBehaviour
    {
        private const string LinkPref = "roommapper.privateLink";
        private const long MaxClipBytes = 512L * 1024L * 1024L;
        private static readonly Regex SetIdPattern = new Regex("^[A-Za-z0-9_-]{1,100}$");

        private InputField linkField;
        private Text statusText;
        private Text detailText;
        private Button connectButton, recordButton, pickButton, uploadButton, cancelButton;
        private Button retryButton, downloadButton, viewButton, browserButton;
        private RoomMapViewer viewer;
        private RoomLocationTracker locationTracker;
        private Button trackButton;
        private Canvas mapperCanvas, trackingCanvas;
        private Text trackingStatus, trackingCue;
        private bool appPaused;
        private CaptureLink link;
        private string videoPath;
        private string latestJobId;
        private string latestJobStatus;
        private string glbPath;
        private bool connected, sessionEnded, busy, uploadCancelled, uploading, backendConfigured;
        private int clipCount, captureRevision, jobRevision;
        private string downloadAttemptKey;
        private UnityWebRequest activeRequest;
        private Coroutine pollRoutine;
        private Coroutine operationRoutine;
        private string currentPhase = "unknown";
        private string lastStatus = "Enter the private PC upload link to connect.";

        private void Start()
        {
            BuildUi();
            viewer = GetComponent<RoomMapViewer>();
            if (viewer == null) viewer = gameObject.AddComponent<RoomMapViewer>();
            locationTracker = GetComponent<RoomLocationTracker>();
            if (locationTracker == null) locationTracker = gameObject.AddComponent<RoomLocationTracker>();
            locationTracker.StatusChanged += message => { SetStatus(message); if (trackingStatus != null) trackingStatus.text = message; };
            locationTracker.LocationCue += message => { if (trackingCue != null) trackingCue.text = "Cue: " + message; };
            locationTracker.ActiveChanged += active => { if(mapperCanvas != null) mapperCanvas.enabled = !active; if(trackingCanvas != null) trackingCanvas.enabled = active; if (active) StopPolling(); else if (connected && !appPaused && isActiveAndEnabled) StartPolling(); };
            glbPath = FindSavedMap();
            linkField.text = PlayerPrefs.GetString(LinkPref, "");
            Application.deepLinkActivated += OnDeepLink;
            if (!string.IsNullOrEmpty(Application.absoluteURL)) OnDeepLink(Application.absoluteURL);
            else if (!string.IsNullOrEmpty(linkField.text)) OnConnect();
            SetStatus(lastStatus);
            RefreshButtons();
        }

        private void OnDestroy()
        {
            Application.deepLinkActivated -= OnDeepLink;
            StopPolling();
            if (locationTracker != null) locationTracker.EndTracking();
            if (activeRequest != null) activeRequest.Abort();
        }

        private void OnApplicationPause(bool paused)
        {
            appPaused = paused;
            if (paused) { StopPolling(); return; }
            if (!connected || busy) return;
            StopPolling();
            StartOperation(FetchCapture());
        }

        private void BuildUi()
        {
            var canvasObject = new GameObject("Room Mapper UI", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasObject.transform.SetParent(transform, false);
            var canvas = canvasObject.GetComponent<Canvas>();
            mapperCanvas = canvas;
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 50;
            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(720, 1280);
            scaler.matchWidthOrHeight = 0.5f;

            var viewport = MakeRect("Mapper scroll viewport", canvasObject.transform, new Vector2(.06f,.04f), new Vector2(.94f,.96f));
            viewport.gameObject.AddComponent<Image>().color = new Color(.055f,.065f,.085f,.96f);
            viewport.gameObject.AddComponent<RectMask2D>();
            var scroll = viewport.gameObject.AddComponent<ScrollRect>(); scroll.horizontal = false; scroll.vertical = true; scroll.viewport = viewport;
            var panel = MakeRect("Panel", viewport, new Vector2(0,1), new Vector2(1,1)); panel.pivot = new Vector2(.5f,1);
            var fitter = panel.gameObject.AddComponent<ContentSizeFitter>(); fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize; scroll.content = panel;
            panel.gameObject.AddComponent<Image>().color = new Color(0.055f, 0.065f, 0.085f, 0.96f);
            var layout = panel.gameObject.AddComponent<VerticalLayoutGroup>();
            layout.padding = new RectOffset(24, 24, 24, 24);
            layout.spacing = 14;
            layout.childControlHeight = true; layout.childControlWidth = true;
            layout.childForceExpandHeight = false; layout.childForceExpandWidth = true;

            AddLabel(panel, "ROOM MAPPER", 34, 64, FontStyle.Bold, Color.white);
            AddLabel(panel, "Upload a room video from this phone to the PC map builder.", 22, 58, FontStyle.Normal, new Color(.78f,.82f,.9f));
            linkField = AddInput(panel, "Private PC upload link (http://.../capture/...#token=...)", 92);
            connectButton = AddButton(panel, "Connect", OnConnect, 62);
            var row = MakeRect("Capture buttons", panel, Vector2.zero, Vector2.one);
            var rowLayout = row.gameObject.AddComponent<HorizontalLayoutGroup>();
            rowLayout.spacing = 12; rowLayout.childControlHeight = true; rowLayout.childControlWidth = true;
            rowLayout.childForceExpandHeight = false; rowLayout.childForceExpandWidth = true;
            recordButton = AddButton(row, "Record video", OnRecord, 70);
            pickButton = AddButton(row, "Pick video", OnPick, 70);
            uploadButton = AddButton(panel, "Upload & build map", OnUpload, 70);
            cancelButton = AddButton(panel, "Cancel upload", OnCancelUpload, 60);
            retryButton = AddButton(panel, "Retry map build", OnRetryMap, 60);
            downloadButton = AddButton(panel, "Download 3D map", () => StartOperation(DownloadGlb()), 60);
            viewButton = AddButton(panel, "View downloaded map", OnViewMap, 60);
            trackButton = AddButton(panel, "Track this phone in room", OnTrackPhone, 60);
            browserButton = AddButton(panel, "Open PC map in browser", OnOpenBrowser, 60);
            statusText = AddLabel(panel, "", 23, 110, FontStyle.Bold, Color.white);
            detailText = AddLabel(panel, "Keep the PC mapper running. Open its private phone link and tap Open in Haunt app, or paste that link above. Videos stay on the PC.", 17, 150, FontStyle.Normal, new Color(.65f,.72f,.82f));
            BuildTrackingOverlay();
        }

        private void BuildTrackingOverlay()
        {
            var overlay = new GameObject("Room tracking controls", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            overlay.transform.SetParent(transform, false); trackingCanvas = overlay.GetComponent<Canvas>(); trackingCanvas.renderMode = RenderMode.ScreenSpaceOverlay; trackingCanvas.sortingOrder = 100;
            var scaler = overlay.GetComponent<CanvasScaler>(); scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; scaler.referenceResolution = new Vector2(720, 1280);
            var top = MakeRect("Tracking status", overlay.transform, new Vector2(.04f, .73f), new Vector2(.96f, .97f));
            top.gameObject.AddComponent<Image>().color = new Color(.04f,.06f,.1f,.85f);
            var topLayout = top.gameObject.AddComponent<VerticalLayoutGroup>(); topLayout.padding = new RectOffset(15,15,10,10); topLayout.spacing = 8; topLayout.childControlHeight = true; topLayout.childControlWidth = true; topLayout.childForceExpandHeight = false;
            AddLabel(top, "ROOM LOCATION", 28, 45, FontStyle.Bold, Color.white);
            trackingStatus = AddLabel(top, "Look around the saved room.", 23, 120, FontStyle.Normal, Color.white);
            trackingCue = AddLabel(top, "", 24, 60, FontStyle.Bold, new Color(1,.8f,.4f));
            var bottom = MakeRect("Tracking buttons", overlay.transform, new Vector2(.04f,.03f), new Vector2(.96f,.24f));
            var layout = bottom.gameObject.AddComponent<VerticalLayoutGroup>(); layout.spacing = 12; layout.childControlHeight = true; layout.childControlWidth = true; layout.childForceExpandHeight = false;
            Button gps = null;
            gps = AddButton(bottom, "GPS location: off", () => { locationTracker.SetGpsEnabled(!locationTracker.ShareSiteLocation); gps.GetComponentInChildren<Text>().text = locationTracker.ShareSiteLocation ? "GPS location: on" : "GPS location: off"; }, 60);
            AddButton(bottom, "Stop tracking", () => locationTracker.EndTracking(), 60);
            var stop = AddButton(bottom, "ALL STOP", () => StartCoroutine(StopLocationRoom()), 70); stop.GetComponent<Image>().color = new Color(.7f,.12f,.12f);
            trackingCanvas.enabled = false;
        }
        private void OnTrackPhone()
        {
            if (!connected || sessionEnded || busy || latestJobStatus != "reconstruction_preview" || link == null) return;
            viewer.Clear(); trackingCue.text = "";
            locationTracker.Configure(link.Origin, link.SetId, latestJobId, link.Token);
            locationTracker.BeginTracking();
        }
        private IEnumerator StopLocationRoom()
        {
            locationTracker.EndTracking();
            if (link == null || string.IsNullOrEmpty(latestJobId)) yield break;
            using (var request = MakeRequest("/api/captures/" + link.SetId + "/map-jobs/" + latestJobId + "/tracking/all-stop", "POST"))
            { yield return request.SendWebRequest(); SetStatus(RequestOk(request) ? "ALL STOP. Room session ended." : "Tracking stopped locally. PC ALL STOP could not be confirmed; use the PC stop control."); }
        }

        private static RectTransform MakeRect(string name, Transform parent, Vector2 anchorMin, Vector2 anchorMax)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var rect = (RectTransform)go.transform;
            rect.anchorMin = anchorMin; rect.anchorMax = anchorMax; rect.offsetMin = Vector2.zero; rect.offsetMax = Vector2.zero;
            return rect;
        }

        private static Text AddLabel(Transform parent, string value, int size, float height, FontStyle style, Color color)
        {
            var go = new GameObject("Label", typeof(RectTransform), typeof(Text), typeof(LayoutElement));
            go.transform.SetParent(parent, false);
            var text = go.GetComponent<Text>(); text.text = value; text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.raycastTarget = false; text.supportRichText = false;
            text.fontSize = size; text.fontStyle = style; text.color = color; text.alignment = TextAnchor.MiddleLeft;
            text.horizontalOverflow = HorizontalWrapMode.Wrap; text.verticalOverflow = VerticalWrapMode.Overflow;
            go.GetComponent<LayoutElement>().preferredHeight = height;
            return text;
        }

        private static InputField AddInput(Transform parent, string hint, float height)
        {
            var root = new GameObject("Private link", typeof(RectTransform), typeof(Image), typeof(InputField), typeof(LayoutElement));
            root.transform.SetParent(parent, false); root.GetComponent<Image>().color = new Color(.14f,.16f,.2f);
            root.GetComponent<LayoutElement>().preferredHeight = height;
            var text = AddLabel(root.transform, "", 19, height, FontStyle.Normal, Color.white);
            var placeholder = AddLabel(root.transform, hint, 18, height, FontStyle.Italic, new Color(.58f,.62f,.69f));
            Inset(text.rectTransform, 14); Inset(placeholder.rectTransform, 14);
            var field = root.GetComponent<InputField>(); field.textComponent = text; field.placeholder = placeholder;
            field.lineType = InputField.LineType.SingleLine; field.contentType = InputField.ContentType.Standard;
            return field;
        }

        private static void Inset(RectTransform rect, float amount)
        { rect.anchorMin = Vector2.zero; rect.anchorMax = Vector2.one; rect.offsetMin = new Vector2(amount, 4); rect.offsetMax = new Vector2(-amount, -4); }

        private static Button AddButton(Transform parent, string label, Action action, float height)
        {
            var go = new GameObject(label, typeof(RectTransform), typeof(Image), typeof(Button), typeof(LayoutElement));
            go.transform.SetParent(parent, false); go.GetComponent<Image>().color = new Color(.25f,.32f,.43f);
            go.GetComponent<LayoutElement>().preferredHeight = height;
            var text = AddLabel(go.transform, label, 20, height, FontStyle.Bold, Color.white);
            text.alignment = TextAnchor.MiddleCenter; Inset(text.rectTransform, 8);
            go.GetComponent<Button>().onClick.AddListener(() => action()); return go.GetComponent<Button>();
        }

        private void OnConnect()
        {
            if (busy) return;
            CaptureLink parsed;
            if (!TryParseLink(linkField.text, out parsed)) { SetStatus("That private link is invalid. Paste the full http(s) capture link from the PC."); return; }
            link = parsed;
            StopPolling();
            latestJobId = null; latestJobStatus = null; downloadAttemptKey = null; clipCount = 0;
            linkField.text = link.FullUrl;
            PlayerPrefs.SetString(LinkPref, link.FullUrl); PlayerPrefs.Save();
            connected = false; sessionEnded = false;
            SetStatus("Connecting to PC map session…");
            StartOperation(FetchCapture());
        }

        private void OnDeepLink(string raw)
        {
            try
            {
                var uri = new Uri(raw);
                if (uri.Scheme != "hauntmapper" || uri.Host != "capture") return;
                var query = uri.Query.TrimStart('?').Split('&');
                for (int i = 0; i < query.Length; i++)
                {
                    var pair = query[i].Split(new[] { '=' }, 2);
                    if (pair.Length == 2 && pair[0] == "url")
                    {
                        var candidate = Uri.UnescapeDataString(pair[1]);
                        CaptureLink parsed;
                        if (TryParseLink(candidate, out parsed)) { linkField.text = parsed.FullUrl; OnConnect(); }
                        return;
                    }
                }
            }
            catch { }
        }

        private static bool TryParseLink(string value, out CaptureLink parsed)
        {
            parsed = null;
            if (string.IsNullOrWhiteSpace(value)) return false;
            Uri uri;
            if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
                !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query)) return false;
            var match = Regex.Match(uri.AbsolutePath, "^/capture/([A-Za-z0-9_-]{1,100})/?$");
            if (!match.Success) return false;
            var fragment = Uri.UnescapeDataString(uri.Fragment.TrimStart('#'));
            if (!fragment.StartsWith("token=", StringComparison.Ordinal)) return false;
            var token = fragment.Substring(6);
            if (token.Length < 16 || token.Length > 1024 || token.IndexOfAny(new[] { '\r', '\n', '\0' }) >= 0) return false;
            parsed = new CaptureLink { FullUrl = uri.GetLeftPart(UriPartial.Path) + "#token=" + Uri.EscapeDataString(token),
                Origin = uri.GetLeftPart(UriPartial.Authority), SetId = match.Groups[1].Value, Token = token };
            return true;
        }

        private void OnRecord()
        {
            if (busy || sessionEnded) return;
            SetStatus("Opening camera…");
            NativeCamera.RecordVideo(path => {
                if (string.IsNullOrEmpty(path) && !NativeCamera.CheckPermission(false)) SetStatus("Camera permission was denied. Allow camera access in phone settings, then tap Record video.");
                else OnVideoSelected(path);
            }, NativeCamera.Quality.Medium, 60,
                MaxClipBytes, NativeCamera.PreferredCamera.Rear);
        }

        private void OnPick()
        {
            if (busy || sessionEnded) return;
            NativeGallery.GetVideoFromGallery(path => OnVideoSelected(path));
        }

        private void OnVideoSelected(string path)
        {
            if (string.IsNullOrEmpty(path)) { SetStatus("No video was selected."); return; }
            if (!File.Exists(path)) { SetStatus("The selected video is no longer available on this phone."); return; }
            var info = new FileInfo(path);
            if (info.Length <= 0 || info.Length > MaxClipBytes) { SetStatus("Choose a video between 1 byte and 512 MiB."); return; }
            videoPath = path;
            SetStatus("Video ready: " + Path.GetFileName(path) + " (" + FormatBytes(info.Length) + "). Tap Upload & build map.");
            RefreshButtons();
        }

        private void OnUpload()
        {
            if (!connected || sessionEnded || busy || string.IsNullOrEmpty(videoPath)) return;
            StartOperation(UploadAndBuild());
        }

        private void OnCancelUpload()
        {
            if (!uploading) return;
            uploadCancelled = true;
            if (activeRequest != null) activeRequest.Abort();
            SetStatus("Cancelling the current request…");
        }

        private void OnRetryMap()
        {
            if (!connected || sessionEnded || busy || clipCount < 1) return;
            StartOperation(BuildMap());
        }

        private void OnViewMap()
        {
            if (string.IsNullOrEmpty(glbPath) || !File.Exists(glbPath)) { SetStatus("No downloaded map is available on this phone."); return; }
            StartOperation(ViewMap());
        }

        private void OnOpenBrowser()
        {
            if (link == null) { SetStatus("Connect to a private PC upload link first."); return; }
            Application.OpenURL(link.Origin + "/capture/" + Uri.EscapeDataString(link.SetId) + "#token=" + Uri.EscapeDataString(link.Token));
        }

        private IEnumerator FetchCapture()
        {
            using (var req = MakeRequest("/api/captures/" + Uri.EscapeDataString(link.SetId), "GET"))
            {
                yield return Send(req);
                if (!RequestOk(req)) { SetStatus("Could not connect: " + ErrorText(req)); yield break; }
                var data = ParseObject(req.downloadHandler.text);
                if (data == null) { SetStatus("PC returned an unreadable capture status."); yield break; }
                connected = true; ApplyCapture(data);
                StartPolling();
                if (!sessionEnded && latestJobStatus == "reconstruction_preview" && !string.IsNullOrEmpty(latestJobId))
                {
                    string key = latestJobId + ":" + ReadString(data["latestJob"] as JObject, "updatedAt", "");
                    if (downloadAttemptKey != key) { downloadAttemptKey = key; yield return DownloadGlb(); }
                }
            }
        }

        private IEnumerator UploadAndBuild()
        {
            if (!File.Exists(videoPath)) { SetStatus("The selected video is no longer available; pick it again."); yield break; }
            var file = new FileInfo(videoPath); uploadCancelled = false;
            var endpoint = "/api/captures/" + Uri.EscapeDataString(link.SetId) + "/clips";
            var request = new UnityWebRequest(link.Origin + endpoint, "POST");
            request.uploadHandler = new UploadHandlerFile(videoPath);
            request.downloadHandler = new DownloadHandlerBuffer();
            request.SetRequestHeader("Authorization", "Bearer " + link.Token);
            request.SetRequestHeader("Content-Type", ContentType(videoPath));
            request.SetRequestHeader("X-Filename", Uri.EscapeDataString(Path.GetFileName(videoPath)));
            using (request)
            {
                uploading = true; activeRequest = request; request.timeout = 600; request.SendWebRequest(); RefreshButtons();
                while (!request.isDone && !uploadCancelled)
                {
                    SetStatus(string.Format("Uploading video… {0:0}% ({1} / {2})", request.uploadProgress * 100f,
                        FormatBytes((long)(file.Length * request.uploadProgress)), FormatBytes(file.Length)));
                    yield return null;
                }
                uploading = false;
                if (uploadCancelled) { request.Abort(); activeRequest = null; SetStatus("Upload cancelled. No map build was started."); yield break; }
                activeRequest = null;
                if (!RequestOk(request) || request.responseCode != 201) { SetStatus("Video upload failed: " + ErrorText(request)); yield break; }
            }
            SetStatus("Video uploaded. Starting map build…");
            yield return BuildMap();
        }

        private IEnumerator BuildMap()
        {
            var endpoint = "/api/captures/" + Uri.EscapeDataString(link.SetId) + "/map-jobs";
            using (var req = MakeRequest(endpoint, "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(
                    latestJobStatus == "reconstruction_preview" ? "{\"rebuild\":true}" : "{}"));
                req.SetRequestHeader("Content-Type", "application/json");
                yield return Send(req);
                if (!RequestOk(req)) { SetStatus("Map build could not start: " + ErrorText(req)); yield break; }
                var job = ParseObject(req.downloadHandler.text);
                if (job == null) { SetStatus("PC returned an unreadable map job."); yield break; }
                latestJobId = ReadString(job, "jobId", ReadString(job, "id", ""));
                latestJobStatus = ReadString(job, "status", "queued").ToLowerInvariant();
                if (string.IsNullOrEmpty(latestJobId)) { SetStatus("PC did not return a map job id."); yield break; }
                SetStatus("Map build started. You can leave this screen; status will refresh while the app is active.");
                StartPolling();
            }
        }

        private IEnumerator PollLoop()
        {
            while (connected && !sessionEnded)
            {
                yield return new WaitForSeconds(2f);
                if (!connected || sessionEnded || busy || link == null) continue;
                StartOperation(FetchCapture());
            }
            pollRoutine = null;
        }

        private IEnumerator DownloadGlb()
        {
            if (link == null || sessionEnded || latestJobStatus != "reconstruction_preview" || string.IsNullOrEmpty(latestJobId)) yield break;
            var safeId = Regex.Replace(latestJobId, "[^A-Za-z0-9_-]", "_");
            var folder = Path.Combine(Application.persistentDataPath, "maps");
            Directory.CreateDirectory(folder);
            var finalPath = Path.Combine(folder, safeId + ".glb");
            if (IsGlb(finalPath)) { glbPath = finalPath; RefreshButtons(); yield break; }
            var tempPath = finalPath + ".part";
            SetStatus("Map is ready. Downloading the 3D model…");
            var url = link.Origin + "/api/captures/" + Uri.EscapeDataString(link.SetId) + "/map-jobs/" + Uri.EscapeDataString(latestJobId) + "/scene";
            var request = new UnityWebRequest(url, "GET");
            request.downloadHandler = new DownloadHandlerFile(tempPath, false);
            request.timeout = 180;
            request.SetRequestHeader("Authorization", "Bearer " + link.Token);
            using (request)
            {
                activeRequest = request;
                yield return Send(request);
                activeRequest = null;
                if (!RequestOk(request)) { SafeDelete(tempPath); SetStatus("Map download failed: " + ErrorText(request)); yield break; }
            }
            if (!IsGlb(tempPath)) { SafeDelete(tempPath); SetStatus("PC response is not a valid GLB model; retry the map build or download later."); yield break; }
            if (File.Exists(finalPath)) File.Delete(finalPath);
            File.Move(tempPath, finalPath); glbPath = finalPath;
            SetStatus("Map downloaded and ready to view on this phone.");
            SetDetail("3D map saved on this phone. Tap View downloaded map, then Share 3D file to export. Measurements are estimates.");
            RefreshButtons();
        }

        private IEnumerator ViewMap()
        {
            if (viewer == null) viewer = GetComponent<RoomMapViewer>();
            if (viewer == null) { SetStatus("The native map viewer is unavailable in this build."); yield break; }
            SetStatus("Opening the downloaded map…");
            var task = viewer.ShowFile(glbPath);
            while (!task.IsCompleted) yield return null;
            if (task.IsFaulted) SetStatus("Could not open map: " + task.Exception.GetBaseException().Message);
            else if (task.IsCanceled) SetStatus("Opening the map was cancelled.");
            else SetStatus(task.Result ? "Map is open. The file remains saved for offline viewing." : "The map viewer could not open this GLB file.");
        }

        private void ApplyCapture(JObject data)
        {
            currentPhase = ReadString(data, "phase", "unknown").ToLowerInvariant();
            sessionEnded = currentPhase == "ended" || currentPhase == "complete" || currentPhase == "closed";
            var job = data["latestJob"] as JObject;
            if (job != null)
            {
                latestJobId = ReadString(job, "jobId", ReadString(job, "id", latestJobId));
                latestJobStatus = ReadString(job, "status", latestJobStatus).ToLowerInvariant();
            }
            var revision = ReadString(data, "revision", "unknown");
            var clips = ReadString(data, "clipCount", "0");
            var bytes = ReadLong(data, "byteLength", 0);
            backendConfigured = ReadBool(data, "backendConfigured", false);
            clipCount = (int)ReadLong(data, "clipCount", 0); captureRevision = (int)ReadLong(data, "revision", 0); jobRevision = (int)ReadLong(job, "revision", 0);
            var backend = backendConfigured ? "PC reconstruction ready" : "Start Room Mapper on the PC";
            if (sessionEnded) { locationTracker.EndTracking(); viewer.Clear(); SetStatus("Session ended. Open a new private room link from the PC."); }
            else if (!backendConfigured) SetStatus("Room mapping is unavailable. Start Room Mapper on the PC, then reconnect.");
            else if (latestJobStatus == "reconstruction_preview") SetStatus("Your 3D map is ready. Download it and open the native 3D view.");
            else if (latestJobStatus == "running") SetStatus("Building the 3D map on your PC...");
            else if (latestJobStatus == "awaiting_backend") SetStatus("Map queued on your PC...");
            else if (latestJobStatus == "failed") SetStatus("Map failed: " + ReadString(job, "error", "Please retry the map."));
            else if (latestJobStatus == "cancelled") SetStatus("Map cancelled. You can retry.");
            else SetStatus("Connected. Record or select a room video, then upload and build.");
            SetDetail("Phase: " + currentPhase + "  •  revision " + revision + "\nClips: " + clips + "  •  video data: " + FormatBytes(bytes) + "\n" + backend +
                (string.IsNullOrEmpty(latestJobStatus) ? "" : "\nLatest map job: " + latestJobStatus));
            RefreshButtons();
        }

        private void StartOperation(IEnumerator routine)
        {
            if (busy) return;
            busy = true; RefreshButtons();
            operationRoutine = StartCoroutine(RunOperation(routine));
        }

        private IEnumerator RunOperation(IEnumerator routine)
        {
            try { yield return routine; }
            finally { busy = false; uploading = false; activeRequest = null; operationRoutine = null; RefreshButtons(); }
        }

        private void StartPolling()
        { if (pollRoutine == null && connected) pollRoutine = StartCoroutine(PollLoop()); }

        private void StopPolling()
        { if (pollRoutine != null) { StopCoroutine(pollRoutine); pollRoutine = null; } }

        private UnityWebRequest MakeRequest(string path, string method)
        {
            var req = new UnityWebRequest(link.Origin + path, method);
            req.timeout = 15;
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("Authorization", "Bearer " + link.Token);
            if (method == "POST") req.uploadHandler = new UploadHandlerRaw(new byte[0]);
            return req;
        }

        private IEnumerator Send(UnityWebRequest request)
        {
            activeRequest = request;
            yield return request.SendWebRequest();
            if (activeRequest == request) activeRequest = null;
        }

        private static bool RequestOk(UnityWebRequest req) { return req.result == UnityWebRequest.Result.Success && req.responseCode >= 200 && req.responseCode < 300; }
        private static JObject ParseObject(string json) { try { return JObject.Parse(json); } catch { return null; } }
        private static string ReadString(JObject obj, string key, string fallback) { var t = obj == null ? null : obj[key]; return t == null || t.Type == JTokenType.Null ? fallback : t.ToString(); }
        private static long ReadLong(JObject obj, string key, long fallback) { long value; return long.TryParse(ReadString(obj, key, ""), out value) ? value : fallback; }
        private static bool ReadBool(JObject obj, string key, bool fallback) { bool value; return bool.TryParse(ReadString(obj, key, ""), out value) ? value : fallback; }
        private static string ErrorText(UnityWebRequest req)
        { var data = req.downloadHandler is DownloadHandlerBuffer ? ParseObject(req.downloadHandler.text) : null;
          return data != null ? ReadString(data, "error", "HTTP " + req.responseCode) : string.IsNullOrEmpty(req.error) ? "HTTP " + req.responseCode : "HTTP " + req.responseCode + ": " + req.error; }
        private static string ContentType(string path)
        {
            var ext = Path.GetExtension(path).ToLowerInvariant();
            if (ext == ".mov" || ext == ".qt") return "video/quicktime";
            if (ext == ".webm") return "video/webm";
            return "video/mp4";
        }
        private static string FormatBytes(long bytes)
        { if (bytes < 1024) return bytes + " B"; if (bytes < 1024 * 1024) return (bytes / 1024f).ToString("0.0") + " KiB"; return (bytes / (1024f * 1024f)).ToString("0.0") + " MiB"; }
        private static bool IsGlb(string path)
        {
            try
            {
                var info = new FileInfo(path); if (!info.Exists || info.Length < 20 || info.Length > int.MaxValue) return false;
                using (var stream = File.OpenRead(path))
                {
                    var header = new byte[12]; if (stream.Read(header, 0, 12) != 12) return false;
                    return header[0] == 0x67 && header[1] == 0x6C && header[2] == 0x54 && header[3] == 0x46 &&
                        BitConverter.ToUInt32(header, 4) == 2 && BitConverter.ToUInt32(header, 8) == info.Length;
                }
            }
            catch { return false; }
        }
        private static void SafeDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }
        private static string FindSavedMap()
        {
            try
            {
                var folder = Path.Combine(Application.persistentDataPath, "maps");
                if (!Directory.Exists(folder)) return null;
                var files = Directory.GetFiles(folder, "*.glb");
                if (files.Length == 0) return null;
                Array.Sort(files, (a, b) => File.GetLastWriteTimeUtc(b).CompareTo(File.GetLastWriteTimeUtc(a)));
                return IsGlb(files[0]) ? files[0] : null;
            }
            catch { return null; }
        }

        private void SetStatus(string message) { lastStatus = message; if (statusText != null) statusText.text = message; }
        private void SetDetail(string message) { if (detailText != null) detailText.text = message; }
        private void RefreshButtons()
        {
            if (connectButton == null) return;
            connectButton.interactable = !busy;
            recordButton.interactable = !busy && !sessionEnded;
            pickButton.interactable = !busy && !sessionEnded;
            linkField.interactable = !busy;
            uploadButton.interactable = connected && backendConfigured && !busy && !sessionEnded && clipCount < 3 && !string.IsNullOrEmpty(videoPath);
            cancelButton.interactable = uploading && activeRequest != null;
            retryButton.interactable = connected && backendConfigured && !busy && !sessionEnded && clipCount > 0 &&
                (latestJobStatus == "reconstruction_preview" || latestJobStatus == "failed" || latestJobStatus == "cancelled" || string.IsNullOrEmpty(latestJobStatus) || jobRevision != captureRevision);
            retryButton.GetComponentInChildren<Text>().text = latestJobStatus == "reconstruction_preview" ? "Rebuild saved videos" : "Retry map build";
            downloadButton.interactable = connected && !busy && !sessionEnded && latestJobStatus == "reconstruction_preview";
            trackButton.interactable = connected && !busy && !sessionEnded && latestJobStatus == "reconstruction_preview";
            trackButton.gameObject.SetActive(latestJobStatus == "reconstruction_preview");
            viewButton.interactable = !busy && !sessionEnded && !string.IsNullOrEmpty(glbPath) && File.Exists(glbPath) &&
                (!connected || (latestJobStatus == "reconstruction_preview" && Path.GetFileNameWithoutExtension(glbPath) == Regex.Replace(latestJobId ?? "", "[^A-Za-z0-9_-]", "_")));
            browserButton.interactable = link != null;
            cancelButton.gameObject.SetActive(uploading);
            retryButton.gameObject.SetActive(clipCount > 0 && latestJobStatus != "running" && latestJobStatus != "awaiting_backend");
            downloadButton.gameObject.SetActive(latestJobStatus == "reconstruction_preview");
            viewButton.gameObject.SetActive(!string.IsNullOrEmpty(glbPath) && File.Exists(glbPath));
            browserButton.gameObject.SetActive(link != null);
        }

        private sealed class CaptureLink
        { public string FullUrl, Origin, SetId, Token; }
    }
}
