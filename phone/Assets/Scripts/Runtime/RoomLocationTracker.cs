using System;
using System.Collections;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.XR.Management;
using Unity.XR.CoreUtils;

namespace ARPartyHorror
{
    // Live frames stay in memory and go only to the paired PC. The PC owns
    // localization/alignment and cue evaluation; this client never invents a pose.
    public class RoomLocationTracker : MonoBehaviour
    {
        public event Action<string> StatusChanged;
        public event Action<string> LocationCue;
        public event Action<bool> ActiveChanged;
        public bool IsActive { get; private set; }
        public bool ShareSiteLocation = false;
        private string mapBase, uploadToken, trackerId, trackerToken, frameId;
        private long clockOffset;
        private int generation, poseSequence, frameSequence;
        private bool localizing, sendingPose, hasIndex, loaderOwned, destroying;
        private float nextFrame, nextPose, lastPoseSuccess;
        private GameObject rig;
        private Camera arCamera;
        private ARCameraManager cameraManager;
        private ARSession session;
        private XRManagerSettings xrManager;
        private RoomGameLocation gameLocation;
        private readonly HashSet<UnityWebRequest> requests = new HashSet<UnityWebRequest>();
        private readonly HashSet<string> seenCues = new HashSet<string>();
        private readonly Queue<string> cueOrder = new Queue<string>();
        private bool hasAlignment, roomPositionFresh;
        private bool reportTrackingLoss;
        private int interruptionSerial;
        public RoomGameLocation GameLocation => gameLocation;

        private void Awake()
        {
            gameLocation = GetComponent<RoomGameLocation>();
            if (gameLocation == null) gameLocation = gameObject.AddComponent<RoomGameLocation>();
            gameLocation.SetRoomActive(false);
        }

        public void Configure(string origin, string setId, string jobId, string capability)
        {
            if (IsActive) EndTracking();
            gameLocation?.ClearRoom();
            hasAlignment = roomPositionFresh = false;
            Uri uri;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out uri) ||
                (uri.Scheme != "http" && uri.Scheme != "https") || !string.IsNullOrEmpty(uri.UserInfo) ||
                string.IsNullOrEmpty(setId) || string.IsNullOrEmpty(jobId) || string.IsNullOrEmpty(capability))
                throw new ArgumentException("A private paired room link is required.");
            mapBase = uri.GetLeftPart(UriPartial.Authority) + "/api/captures/" + Uri.EscapeDataString(setId) + "/map-jobs/" + Uri.EscapeDataString(jobId);
            uploadToken = capability;
        }
        public void BeginTracking()
        {
            if (IsActive) return;
            if (string.IsNullOrEmpty(mapBase)) { Status("Connect to a completed PC room map first."); return; }
            IsActive = true; generation++; poseSequence = frameSequence = 0;
            seenCues.Clear(); cueOrder.Clear(); localizing = sendingPose = false;
            reportTrackingLoss = true; interruptionSerial++;
            gameLocation?.SetRoomActive(true);
            ActiveChanged?.Invoke(true); StartCoroutine(Begin(generation));
        }
        private IEnumerator Begin(int run)
        {
            Status("Requesting camera access…");
#if UNITY_ANDROID && !UNITY_EDITOR
            if (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera))
            {
                UnityEngine.Android.Permission.RequestUserPermission(UnityEngine.Android.Permission.Camera);
                float deadline = Time.realtimeSinceStartup + 20;
                while (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera) && Time.realtimeSinceStartup < deadline) yield return null;
            }
            if (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera)) { Fail("Camera permission is required for room tracking."); yield break; }
#else
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) { Fail("Camera permission is required for room tracking."); yield break; }
#endif
            if (!Current(run)) yield break;
            xrManager = XRGeneralSettings.Instance == null ? null : XRGeneralSettings.Instance.Manager;
            if (xrManager == null) { Fail("AR services are unavailable on this device."); yield break; }
            loaderOwned = !xrManager.isInitializationComplete;
            if (loaderOwned) yield return xrManager.InitializeLoader();
            if (!Current(run)) yield break;
            if (xrManager.activeLoader == null) { Fail("This device could not start AR tracking."); yield break; }
            xrManager.StartSubsystems(); BuildRig();
            yield return ARSession.CheckAvailability();
            if (!Current(run)) yield break;
            if (ARSession.state == ARSessionState.NeedsInstall) yield return ARSession.Install();
            if (ARSession.state == ARSessionState.Unsupported || ARSession.state == ARSessionState.NeedsInstall)
            { Fail("Install or update Google Play Services for AR, then try again."); yield break; }
            JObject registration = null; long code = 0;
            yield return Send(mapBase + "/tracking/sessions", "POST", uploadToken, new { name = "Phone " + Guid.NewGuid().ToString("N").Substring(0, 4) },
                (data, status) => { registration = data; code = status; });
            if (!Current(run)) yield break;
            if (registration == null || code != 201) { Fail("Could not join room tracking. Check the PC connection and room link."); yield break; }
            trackerId = (string)registration["trackerId"]; trackerToken = (string)registration["token"]; frameId = (string)registration["frameId"];
            if (string.IsNullOrEmpty(trackerId) || string.IsNullOrEmpty(trackerToken) || string.IsNullOrEmpty(frameId)) { Fail("The PC returned an invalid location session."); yield break; }
            if (gameLocation == null || !gameLocation.SetSessionFrame(frameId)) { Fail("The PC returned an invalid room frame."); yield break; }
            clockOffset = ((long?)registration["serverTimeMs"] ?? Now()) - Now();
            hasIndex = (bool?)registration["localizationAvailable"] == true;
            nextFrame = nextPose = Time.unscaledTime; lastPoseSuccess = Time.unscaledTime;
            cameraManager.frameReceived += OnCameraFrame;
            if (ShareSiteLocation) StartCoroutine(StartGps(run));
            Status(hasIndex ? "Look slowly around the saved room, then move the phone sideways to locate it." : "This room needs visual localization data rebuilt on the PC.");
        }
        private void BuildRig()
        {
            rig = new GameObject("Room tracking AR rig"); rig.SetActive(false); rig.transform.SetParent(transform, false);
            var offset = new GameObject("Camera offset"); offset.transform.SetParent(rig.transform, false);
            var cameraObject = new GameObject("Room tracking camera"); cameraObject.transform.SetParent(offset.transform, false);
            arCamera = cameraObject.AddComponent<Camera>(); arCamera.nearClipPlane = .05f; arCamera.farClipPlane = 100;
            arCamera.clearFlags = CameraClearFlags.SolidColor; arCamera.backgroundColor = Color.black;
            cameraManager = cameraObject.AddComponent<ARCameraManager>(); cameraObject.AddComponent<ARCameraBackground>();
            cameraObject.AddComponent<UnityEngine.SpatialTracking.TrackedPoseDriver>();
            var origin = rig.AddComponent<XROrigin>(); origin.Origin = rig; origin.Camera = arCamera;
            origin.CameraFloorOffsetObject = offset; origin.CameraYOffset = 0; origin.RequestedTrackingOriginMode = XROrigin.TrackingOriginMode.Device;
            session = rig.AddComponent<ARSession>(); session.matchFrameRateRequested = false;
            ARSession.stateChanged += OnTrackingStateChanged; rig.SetActive(true);
        }
        private void OnTrackingStateChanged(ARSessionStateChangedEventArgs args)
        {
            if (!IsActive || args.state == ARSessionState.SessionTracking) return;
            interruptionSerial++; reportTrackingLoss = true; hasAlignment = roomPositionFresh = false; nextPose = 0;
            gameLocation?.InvalidateTracking(true);
        }
        private void Update()
        {
            if (!IsActive || string.IsNullOrEmpty(trackerId) || arCamera == null) return;
            if (Time.unscaledTime - lastPoseSuccess > 10) { Fail("Connection to the PC was lost. Reconnect to restore tracking."); return; }
            if (!sendingPose && Time.unscaledTime >= nextPose)
            { nextPose = Time.unscaledTime + .2f; StartCoroutine(SendPose(generation)); }
        }
        private IEnumerator SendPose(int run)
        {
            sendingPose = true;
            try
            {
                var p = arCamera.transform.position;
                int sampleInterruption = interruptionSerial;
                bool reportsLoss = reportTrackingLoss;
                string state = ARSession.state == ARSessionState.SessionTracking && !reportsLoss ? "tracking" : "limited";
                JObject gps = null;
                if (ShareSiteLocation && Input.location.status == LocationServiceStatus.Running)
                {
                    var fix = Input.location.lastData;
                    gps = new JObject { ["latitude"] = fix.latitude, ["longitude"] = fix.longitude,
                        ["accuracyMeters"] = fix.horizontalAccuracy, ["capturedAtMs"] = (long)(fix.timestamp * 1000) + clockOffset };
                }
                var payload = new { frameId, sequence = poseSequence++, sampledAtMs = Now() + clockOffset, trackingState = state, arPosition = new[] { p.x, p.y, p.z }, geo = gps };
                JObject result = null; long code = 0;
                yield return Send(TrackerUrl("/pose"), "POST", trackerToken, payload, (data, status) => { result = data; code = status; });
                if (!Current(run)) yield break;
                if (code == 409 || code == 401) { Fail("The location session ended. Reconnect to the PC room."); yield break; }
                if (code != 200 || result == null) { Status("Waiting for the PC connection; location cues are paused."); yield break; }
                lastPoseSuccess = Time.unscaledTime;
                if (reportsLoss && sampleInterruption == interruptionSerial) reportTrackingLoss = false;
                var serverState = result["state"];
                string phase = (string)serverState?["status"];
                roomPositionFresh = phase == "tracking";
                if (phase == "stopped") { Fail("ALL STOP. The room session has ended."); yield break; }
                bool phoneTracking = ARSession.state == ARSessionState.SessionTracking && !reportTrackingLoss &&
                    roomPositionFresh && hasAlignment && Time.unscaledTime - lastPoseSuccess <= 3f;
                gameLocation?.SetTrackingState(phoneTracking, arCamera.transform.position, Time.unscaledTime);
                if (!phoneTracking) gameLocation?.InvalidateTracking(false);
                Status(phase == "tracking" ? "Located in the room. Location cues are active." : (string)serverState?["reason"] ?? "Look at a textured part of the room and move slowly sideways.");
                var events = result["events"] as JArray;
                if (events != null) foreach (var cue in events)
                {
                    if (cue == null || cue.Type != JTokenType.Object) continue;
                    string id = (string)cue["id"];
                    string kind = (string)cue["kind"];
                    bool requiresRoom = kind == "room";
                    if ((string)cue["event"] != "locationCue" || string.IsNullOrEmpty(id) || seenCues.Contains(id) ||
                        (kind != "room" && kind != "geo") || Time.unscaledTime - lastPoseSuccess > 3f ||
                        (requiresRoom && (gameLocation == null || !gameLocation.IsRoomLocationValid))) continue;
                    var cueFrame = (string)cue["frameId"] ?? frameId;
                    if (!string.Equals(cueFrame, frameId, StringComparison.Ordinal)) continue;
                    Vector3? cuePosition = null;
                    var position = cue["position"] as JArray;
                    if (position != null)
                    {
                        if (position.Count != 3 || !TryFiniteFloat(position[0], out var px) ||
                            !TryFiniteFloat(position[1], out var py) || !TryFiniteFloat(position[2], out var pz)) continue;
                        cuePosition = new Vector3(px, py, pz);
                    }
                    var typedCue = new RoomLocationCue
                    {
                        id = id,
                        frameId = cueFrame,
                        triggerId = (string)cue["triggerId"] ?? "",
                        kind = kind,
                        label = (string)cue["label"] ?? "Location cue",
                        timestamp = (long?)cue["timestamp"] ?? Now(),
                        roomPosition = cuePosition
                    };
                    if (gameLocation == null || !gameLocation.DeliverCue(typedCue, requiresRoom)) continue;
                    seenCues.Add(id);
                    cueOrder.Enqueue(id); if (cueOrder.Count > 128) seenCues.Remove(cueOrder.Dequeue());
                    LocationCue?.Invoke(typedCue.label);
                }
            }
            finally { if (Current(run)) sendingPose = false; }
        }
        private void OnCameraFrame(ARCameraFrameEventArgs args)
        {
            if (!IsActive || reportTrackingLoss || !hasIndex || string.IsNullOrEmpty(trackerId) || localizing || Time.unscaledTime < nextFrame || ARSession.state != ARSessionState.SessionTracking) return;
            nextFrame = Time.unscaledTime + 1;
            XRCameraIntrinsics intrinsics; XRCpuImage image;
            if (!cameraManager.TryGetIntrinsics(out intrinsics) || !cameraManager.TryAcquireLatestCpuImage(out image)) return;
            Texture2D texture = null;
            try
            {
                if (intrinsics.resolution.x != image.width || intrinsics.resolution.y != image.height) { Status("Camera calibration does not match this image. Tracking is paused."); return; }
                if (args.timestampNs.HasValue && Math.Abs(args.timestampNs.Value / 1e9 - image.timestamp) > .1) return;
                long sampled = Now() + clockOffset;
                float[] cameraPose = RowMajor(arCamera.transform.localToWorldMatrix);
                float scale = Mathf.Min(1, 960f / Mathf.Max(image.width, image.height));
                int width = Mathf.RoundToInt(image.width * scale), height = Mathf.RoundToInt(image.height * scale);
                var conversion = new XRCpuImage.ConversionParams { inputRect = new RectInt(0, 0, image.width, image.height),
                    outputDimensions = new Vector2Int(width, height), outputFormat = TextureFormat.RGB24,
                    // Reverse rows for Unity's bottom-up texture storage. JPEG is
                    // sent in the raw sensor orientation, with no display crop.
                    transformation = XRCpuImage.Transformation.MirrorX };
                var bytes = new byte[image.GetConvertedDataSize(conversion)]; var pinned = GCHandle.Alloc(bytes, GCHandleType.Pinned);
                try { image.Convert(conversion, pinned.AddrOfPinnedObject(), bytes.Length); } finally { pinned.Free(); }
                texture = new Texture2D(width, height, TextureFormat.RGB24, false); texture.LoadRawTextureData(bytes); texture.Apply();
                byte[] jpeg = texture.EncodeToJPG(75);
                float sx = width / (float)image.width, sy = height / (float)image.height;
                var k = new[] { intrinsics.focalLength.x * sx, 0, intrinsics.principalPoint.x * sx,
                    0, intrinsics.focalLength.y * sy, intrinsics.principalPoint.y * sy, 0, 0, 1 };
                var payload = new { frameId, sequence = frameSequence++, sampledAtMs = sampled, jpegBase64 = Convert.ToBase64String(jpeg), width, height, intrinsics = k, arCameraMatrix = cameraPose };
                localizing = true; StartCoroutine(Localize(payload, generation, interruptionSerial));
            }
            catch (Exception) { Status("Could not read a calibrated camera frame. Look around and retry."); }
            finally { image.Dispose(); if (texture != null) Destroy(texture); }
        }
        private IEnumerator Localize(object sample, int run, int sampleInterruption)
        {
            try
            {
                JObject result = null; long code = 0;
                yield return Send(TrackerUrl("/localize"), "POST", trackerToken, sample, (data, status) => { result = data; code = status; });
                if (!Current(run)) yield break;
                if (sampleInterruption != interruptionSerial || reportTrackingLoss || ARSession.state != ARSessionState.SessionTracking) yield break;
                if (code == 401) { Fail("This location session expired. Reconnect to the room."); yield break; }
                if (code == 409) { Status("Tracking changed. Look around the saved room again."); yield break; }
                if (code == 200 && result != null && (bool?)result["localized"] == true)
                {
                    string returnedFrame = (string)result["frameId"];
                    if (!string.IsNullOrEmpty(returnedFrame) && !string.Equals(returnedFrame, frameId, StringComparison.Ordinal))
                    { hasAlignment = roomPositionFresh = false; gameLocation?.InvalidateTracking(true); Status("The PC localized against a different room map."); yield break; }
                    var values = result["worldFromAr"] as JArray;
                    var markerArray = result["roomMarkers"] as JArray;
                    if (values == null || values.Count != 16 || markerArray == null)
                    {
                        hasAlignment = roomPositionFresh = false; gameLocation?.InvalidateTracking(true);
                        Status("The PC returned invalid room alignment or marker data."); yield break;
                    }
                    var matrix = new Matrix4x4();
                    for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++)
                    {
                        if (!TryFiniteFloat(values[r * 4 + c], out var element))
                        { hasAlignment = roomPositionFresh = false; gameLocation?.InvalidateTracking(true); Status("The PC returned invalid room alignment data."); yield break; }
                        matrix[r, c] = element;
                    }
                    var markers = new List<RoomLocationMarker>();
                    foreach (var marker in markerArray)
                    {
                        var position = marker?["position"] as JArray;
                        string markerId = (string)marker?["id"];
                        if (position == null || position.Count != 3 || string.IsNullOrWhiteSpace(markerId) ||
                            !TryFiniteFloat(position[0], out var mx) || !TryFiniteFloat(position[1], out var my) || !TryFiniteFloat(position[2], out var mz))
                        { hasAlignment = roomPositionFresh = false; gameLocation?.InvalidateTracking(true); Status("The PC returned invalid room marker data."); yield break; }
                        markers.Add(new RoomLocationMarker { id = markerId, label = (string)marker["label"] ?? "Room point", roomPosition = new Vector3(mx, my, mz) });
                    }
                    hasAlignment = gameLocation != null && gameLocation.SetRoomAlignment(frameId, matrix.inverse, markers);
                    if (!hasAlignment)
                    { roomPositionFresh = false; Status("The PC returned an invalid room alignment."); yield break; }
                }
                if (code == 200 && result != null && (bool?)result["localized"] != true) Status((string)result["reason"] ?? "Look toward a textured part of the room.");
            }
            finally { if (Current(run)) localizing = false; }
        }
        public static float[] RowMajor(Matrix4x4 matrix)
        { var values = new float[16]; for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) values[r * 4 + c] = matrix[r, c]; return values; }
        public void SetGpsEnabled(bool enabled)
        {
            ShareSiteLocation = enabled;
            if (!enabled) { Input.location.Stop(); return; }
            if (IsActive) StartCoroutine(StartGps(generation));
        }
        private IEnumerator StartGps(int run)
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            if (!HasLocationPermission())
            {
                UnityEngine.Android.Permission.RequestUserPermission(UnityEngine.Android.Permission.FineLocation);
                float deadline = Time.realtimeSinceStartup + 20;
                while (!HasLocationPermission() && Time.realtimeSinceStartup < deadline) yield return null;
            }
            if (!HasLocationPermission()) { Status("GPS permission was denied. Room tracking can still work."); yield break; }
#endif
            if (Current(run) && ShareSiteLocation) Input.location.Start(1f, .5f);
            yield break;
        }
#if UNITY_ANDROID && !UNITY_EDITOR
        private static bool HasLocationPermission()
        { return UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.FineLocation) || UnityEngine.Android.Permission.HasUserAuthorizedPermission("android.permission.ACCESS_COARSE_LOCATION"); }
#endif
        private IEnumerator Send(string url, string method, string token, object body, Action<JObject, long> completed)
        {
            using (var request = new UnityWebRequest(url, method))
            {
                request.timeout = method == "DELETE" ? 3 : 15; request.downloadHandler = new DownloadHandlerBuffer();
                request.SetRequestHeader("Authorization", "Bearer " + token);
                if (body != null) { request.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(body))); request.SetRequestHeader("Content-Type", "application/json"); }
                requests.Add(request);
                try { yield return request.SendWebRequest(); JObject data = null; try { data = JObject.Parse(request.downloadHandler.text); } catch { }
                    completed?.Invoke(data, request.responseCode); }
                finally { requests.Remove(request); }
            }
        }
        public void EndTracking()
        {
            bool wasActive = IsActive; string oldUrl = string.IsNullOrEmpty(trackerId) ? null : TrackerUrl(""); string oldToken = trackerToken;
            IsActive = false; generation++; gameLocation?.SetRoomActive(false); foreach (var request in new List<UnityWebRequest>(requests)) request.Abort(); StopAllCoroutines(); requests.Clear();
            if (cameraManager != null) cameraManager.frameReceived -= OnCameraFrame;
            ARSession.stateChanged -= OnTrackingStateChanged;
            if (session != null) session.enabled = false;
            if (rig != null) { rig.SetActive(false); Destroy(rig); }
            rig = null; cameraManager = null; arCamera = null; session = null;
            if (loaderOwned && xrManager != null) { xrManager.StopSubsystems(); xrManager.DeinitializeLoader(); }
            loaderOwned = false; xrManager = null; Input.location.Stop();
            trackerId = trackerToken = frameId = null; localizing = sendingPose = false; seenCues.Clear(); cueOrder.Clear();
            hasAlignment = roomPositionFresh = false;
            if (wasActive) ActiveChanged?.Invoke(false);
            if (!destroying && oldUrl != null && isActiveAndEnabled) StartCoroutine(Send(oldUrl, "DELETE", oldToken, null, (_data, _code) => { }));
        }
        private string TrackerUrl(string suffix) { return mapBase + "/tracking/" + Uri.EscapeDataString(trackerId) + suffix; }
        private bool Current(int run) { return IsActive && run == generation; }
        private static long Now() { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); }
        private static bool TryFiniteFloat(JToken token, out float value)
        {
            value = 0;
            try { value = token.Value<float>(); return !float.IsNaN(value) && !float.IsInfinity(value); }
            catch { return false; }
        }
        private void Status(string message) { StatusChanged?.Invoke(message); }
        private void Fail(string message) { EndTracking(); Status(message); }
        private void OnApplicationPause(bool paused) { if (paused && IsActive && trackerId != null) Fail("Tracking paused. Tap Track this phone to resume."); }
        private void OnDestroy() { destroying = true; EndTracking(); }
    }
}
