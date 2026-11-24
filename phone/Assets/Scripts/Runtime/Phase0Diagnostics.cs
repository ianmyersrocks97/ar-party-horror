using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
#if UNITY_ANDROID
using UnityEngine.Android;
#endif

namespace ARPartyHorror
{
    // P2 Phase 0/1 diagnostics + offline calibration. Works with no network.
    // Every value shown comes from ARFoundation/Unity at runtime; nothing is simulated.
    // Logcat: adb logcat -s Unity | findstr HAUNT_DIAG
    public class Phase0Diagnostics : MonoBehaviour
    {
        // ponytail: provisional values, no project spec exists yet. Tune on device.
        public static float BoundaryRadius = 2.0f;      // metres from origin, horizontal
        public const float DriftWarnMetres = 0.10f;     // anchor correction since placement

        public static bool Paused { get; private set; }
        public static string PauseReason = "";

        ARSession session;
        ARRaycastManager raycasts;
        ARAnchorManager anchors;
        ARCameraManager cameraManager;
        SocketClient socket;
        Camera cam;
        string buildInfo;

        readonly float[] frameMs = new float[120];
        int frameIndex, frameFilled, cameraFrames, cameraFramesLastSec;
        float cameraFpsTimer, cameraFps, logTimer;
        bool expanded = true;
        string mode = "";               // "", "origin", "marker"
        string note = "";
        ARAnchor origin, marker;
        Vector3 markerPlacedPos;
        LineRenderer ring;
        int trackingLosses;
        bool wasTracking;
        readonly List<ARRaycastHit> hits = new List<ARRaycastHit>();
        Rect panel;

        public void Init(ARSession s, ARRaycastManager r, ARAnchorManager a, ARCameraManager c, SocketClient sock)
        {
            session = s; raycasts = r; anchors = a; cameraManager = c; socket = sock;
            cam = c != null ? c.GetComponent<Camera>() : Camera.main;
            if (cameraManager != null) cameraManager.frameReceived += _ => cameraFrames++;
            var info = Resources.Load<TextAsset>("HauntBuildInfo");
            buildInfo = info != null ? info.text.Trim() : "v" + Application.version + " (no build info)";
            Debug.Log("HAUNT_DIAG boot " + buildInfo.Replace('\n', ' '));
        }

        void Update()
        {
            frameMs[frameIndex] = Time.unscaledDeltaTime * 1000f;
            frameIndex = (frameIndex + 1) % frameMs.Length;
            frameFilled = Mathf.Min(frameFilled + 1, frameMs.Length);

            cameraFpsTimer += Time.unscaledDeltaTime;
            if (cameraFpsTimer >= 1f)
            {
                cameraFps = (cameraFrames - cameraFramesLastSec) / cameraFpsTimer;
                cameraFramesLastSec = cameraFrames;
                cameraFpsTimer = 0f;
            }

            bool tracking = ARSession.state == ARSessionState.SessionTracking && ARSession.notTrackingReason == NotTrackingReason.None;
            if (wasTracking && !tracking) { trackingLosses++; Debug.Log("HAUNT_DIAG tracking_lost reason=" + ARSession.notTrackingReason + " state=" + ARSession.state); }
            if (!wasTracking && tracking && trackingLosses > 0) Debug.Log("HAUNT_DIAG tracking_recovered");
            wasTracking = tracking;

            float outside = origin != null && cam != null ? HorizontalDistance(cam.transform.position, origin.transform.position) - BoundaryRadius : -1f;
            Paused = !tracking || outside > 0f;
            PauseReason = !tracking ? "AR NOT TRACKING (" + ARSession.state + ", " + ARSession.notTrackingReason + ")"
                : outside > 0f ? "OUTSIDE PLAY BOUNDARY by " + outside.ToString("0.00") + " m - step back" : "";

            UpdateRing();
            HandleCalibrationTap(tracking);

            logTimer += Time.unscaledDeltaTime;
            if (logTimer >= 5f) { logTimer = 0f; Debug.Log("HAUNT_DIAG " + Summary().Replace("\n", " | ")); }
        }

        void HandleCalibrationTap(bool tracking)
        {
            if (mode == "" || Input.touchCount == 0) return;
            var t = Input.GetTouch(0);
            if (t.phase != TouchPhase.Began) return;
            var guiPos = new Vector2(t.position.x, Screen.height - t.position.y);
            if (panel.Contains(guiPos)) return;
            if (!tracking) { note = "Cannot place while tracking is lost."; return; }
            hits.Clear();
            if (!raycasts.Raycast(t.position, hits, TrackableType.PlaneWithinPolygon) || hits.Count == 0) { note = "No plane hit. Scan the floor, tap a detected surface."; return; }
            var go = new GameObject(mode == "origin" ? "Calibration Origin" : "Test Marker");
            go.transform.SetPositionAndRotation(hits[0].pose.position, hits[0].pose.rotation);
            var anchor = go.AddComponent<ARAnchor>();
            var vis = GameObject.CreatePrimitive(mode == "origin" ? PrimitiveType.Cylinder : PrimitiveType.Cube);
            Destroy(vis.GetComponent<Collider>());
            vis.transform.SetParent(go.transform, false);
            vis.transform.localScale = mode == "origin" ? new Vector3(0.2f, 0.01f, 0.2f) : Vector3.one * 0.1f;
            vis.transform.localPosition = mode == "origin" ? Vector3.zero : new Vector3(0, 0.05f, 0);
            vis.GetComponent<Renderer>().material.color = mode == "origin" ? Color.cyan : Color.magenta;
            if (mode == "origin") { if (origin) Destroy(origin.gameObject); origin = anchor; }
            else { if (marker) Destroy(marker.gameObject); marker = anchor; markerPlacedPos = go.transform.position; }
            Debug.Log("HAUNT_DIAG placed " + mode + " at " + go.transform.position.ToString("F3"));
            note = mode == "origin" ? "Origin placed. Boundary ring = " + BoundaryRadius.ToString("0.0") + " m." : "Marker placed. Walk around it; watch drift.";
            mode = "";
        }

        void UpdateRing()
        {
            if (origin == null) { if (ring) ring.enabled = false; return; }
            if (ring == null)
            {
                ring = new GameObject("Boundary Ring").AddComponent<LineRenderer>();
                ring.loop = true; ring.useWorldSpace = true; ring.positionCount = 48; ring.widthMultiplier = 0.02f;
                ring.material = new Material(Shader.Find("Sprites/Default"));
            }
            ring.enabled = true;
            ring.startColor = ring.endColor = Paused ? Color.red : new Color(0f, 1f, 0.4f);
            var c = origin.transform.position;
            for (int i = 0; i < 48; i++)
            {
                float a = i / 48f * Mathf.PI * 2f;
                ring.SetPosition(i, c + new Vector3(Mathf.Cos(a), 0.01f, Mathf.Sin(a)) * BoundaryRadius);
            }
        }

        string Summary()
        {
            float sum = 0f, worst = 0f;
            var sorted = new List<float>(frameFilled);
            for (int i = 0; i < frameFilled; i++) { sum += frameMs[i]; worst = Mathf.Max(worst, frameMs[i]); sorted.Add(frameMs[i]); }
            sorted.Sort();
            float avg = frameFilled > 0 ? sum / frameFilled : 0f;
            float p95 = frameFilled > 0 ? sorted[Mathf.Min(sorted.Count - 1, (int)(sorted.Count * 0.95f))] : 0f;
            string camState = cameraManager == null ? "none" : cameraManager.permissionGranted ? "granted" : "NOT granted";
            string net = (Application.internetReachability == NetworkReachability.NotReachable ? "offline" : Application.internetReachability.ToString())
                + " | host " + (socket != null && socket.IsConnected ? "connected" : "not connected");
            var s = buildInfo.Split('\n')[0]
                + "\nAR " + ARSession.state + " | reason " + ARSession.notTrackingReason + " | losses " + trackingLosses
                + "\ncamera perm " + camState + " | camera frames " + cameraFps.ToString("0") + "/s"
                + "\nframe avg " + avg.ToString("0.0") + " ms (" + (avg > 0 ? 1000f / avg : 0f).ToString("0") + " fps) p95 " + p95.ToString("0.0") + " worst " + worst.ToString("0")
                + "\nnet " + net;
            if (origin != null && cam != null)
            {
                var local = origin.transform.InverseTransformPoint(cam.transform.position);
                s += "\nroom pos x " + local.x.ToString("0.00") + " z " + local.z.ToString("0.00") + " | origin " + origin.trackingState
                    + " | boundary " + BoundaryRadius.ToString("0.0") + " m";
            }
            if (marker != null && cam != null)
            {
                float drift = Vector3.Distance(marker.transform.position, markerPlacedPos);
                s += "\nmarker " + marker.trackingState + " | dist " + Vector3.Distance(cam.transform.position, marker.transform.position).ToString("0.00")
                    + " m | drift " + (drift * 100f).ToString("0.0") + " cm" + (drift > DriftWarnMetres ? " HIGH" : "");
                if (origin != null) s += " | origin-marker " + Vector3.Distance(origin.transform.position, marker.transform.position).ToString("0.00") + " m";
            }
            return s;
        }

        static float HorizontalDistance(Vector3 a, Vector3 b) { a.y = 0; b.y = 0; return Vector3.Distance(a, b); }

        void OnGUI()
        {
            float scale = Screen.width / 540f;
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale, scale, 1));
            float w = 540f;
            var label = new GUIStyle(GUI.skin.label) { fontSize = 15, wordWrap = true };
            label.normal.textColor = Color.white;
            var btn = new GUIStyle(GUI.skin.button) { fontSize = 15 };

            if (Paused)
            {
                var banner = new GUIStyle(label) { fontSize = 20, alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Bold };
                GUI.color = new Color(0.8f, 0f, 0f, 0.85f);
                GUI.DrawTexture(new Rect(0, Screen.height / scale * 0.42f, w, 60), Texture2D.whiteTexture);
                GUI.color = Color.white;
                GUI.Label(new Rect(0, Screen.height / scale * 0.42f, w, 60), "PAUSED - " + PauseReason, banner);
            }

            float h = expanded ? 330f : 44f;
            panel = new Rect(0, 40 * scale, w * scale, h * scale);
            GUI.color = new Color(0, 0, 0, 0.7f);
            GUI.DrawTexture(new Rect(0, 40, w, h), Texture2D.whiteTexture);
            GUI.color = Color.white;
            if (GUI.Button(new Rect(4, 44, 90, 36), expanded ? "DIAG -" : "DIAG +", btn)) expanded = !expanded;
            if (!expanded) { GUI.Label(new Rect(100, 50, w - 104, 30), ARSession.state + " | " + ARSession.notTrackingReason, label); return; }

            GUI.Label(new Rect(100, 44, w - 104, 170), Summary(), label);
            float y = 216;
            if (GUI.Button(new Rect(4, y, 128, 40), mode == "origin" ? "tap floor..." : "Place origin", btn)) mode = mode == "origin" ? "" : "origin";
            if (GUI.Button(new Rect(136, y, 128, 40), mode == "marker" ? "tap floor..." : "Test marker", btn)) mode = mode == "marker" ? "" : "marker";
            if (GUI.Button(new Rect(268, y, 128, 40), "Clear anchors", btn))
            {
                if (origin) Destroy(origin.gameObject); if (marker) Destroy(marker.gameObject);
                origin = marker = null; mode = ""; note = "Anchors cleared.";
            }
            if (GUI.Button(new Rect(400, y, 136, 40), "Reset session", btn))
            {
                if (origin) Destroy(origin.gameObject); if (marker) Destroy(marker.gameObject);
                origin = marker = null; if (session) session.Reset(); note = "AR session reset."; Debug.Log("HAUNT_DIAG session_reset");
            }
            y += 44;
            if (GUI.Button(new Rect(4, y, 60, 36), "R-", btn)) BoundaryRadius = Mathf.Max(0.5f, BoundaryRadius - 0.25f);
            if (GUI.Button(new Rect(68, y, 60, 36), "R+", btn)) BoundaryRadius = Mathf.Min(6f, BoundaryRadius + 0.25f);
#if UNITY_ANDROID
            if (!Permission.HasUserAuthorizedPermission(Permission.Camera) && GUI.Button(new Rect(136, y, 200, 36), "Retry camera permission", btn))
                RequestCamera();
#endif
            GUI.Label(new Rect(340, y, w - 344, 60), note, label);
        }

#if UNITY_ANDROID
        void RequestCamera()
        {
            var cb = new PermissionCallbacks();
            cb.PermissionGranted += _ => { note = "Camera granted. Restarting AR."; Debug.Log("HAUNT_DIAG camera_granted"); RestartSession(); };
            cb.PermissionDenied += _ => { note = "Camera denied. AR needs the camera."; Debug.Log("HAUNT_DIAG camera_denied"); };
            cb.PermissionDeniedAndDontAskAgain += _ => { note = "Blocked. Android Settings > Apps > Haunt P2 > Permissions > Camera."; Debug.Log("HAUNT_DIAG camera_blocked"); };
            Permission.RequestUserPermission(Permission.Camera, cb);
        }

        void RestartSession()
        {
            if (session == null) return;
            session.enabled = false;
            session.enabled = true;
        }
#endif
    }
}
