using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using System.Threading.Tasks;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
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
        private const int PoseHistoryCapacity = 16;
        private const int MaxLocalizeImageDimension = 960;
        private const int MinLocalizeImageDimension = 96;
        private const int JpegQuality = 75;
        private const float UnlocalizedProbeIntervalSeconds = 1.0f;
        private const float MinDriftRecheckIntervalSeconds = 3.0f;
        private const float MaxDriftRecheckIntervalSeconds = 5.0f;
        private const float AlignmentApplyPositionEpsilonMeters = 0.002f;
        private const float AlignmentApplyRotationEpsilonDegrees = 0.1f;
        private const float AlignmentApplyScaleEpsilon = 0.001f;

        public event Action<string> StatusChanged;
        public event Action<string> LocationCue;
        public event Action<bool> ActiveChanged;
        public event Action<Camera> RigBuilt;
        public event Action<Matrix4x4, float> AlignmentUpdated;
        public event Action<byte[], int, int, float> GrayscaleFrameSampled;

        public bool IsActive { get; private set; }
        public bool IsConfigured => !string.IsNullOrEmpty(mapBase);
        public bool ResumePending { get; private set; }
        /// <summary>AR runs on this phone alone: no PC, no room frame, nothing is sent.</summary>
        public bool Solo { get; private set; }
        /// <summary>The room frame this phone lined itself up with, without a PC map; null when it did not.</summary>
        public string LocalFrame { get; private set; }
        /// <summary>Everything that tells where the walked room is, at the same time.</summary>
        public RoomLayers Layers { get; } = new RoomLayers();
        public RoomZones Zones { get; } = new RoomZones();
        private ARRaycastManager roomRays;
        private readonly List<ARRaycastHit> sightHits = new List<ARRaycastHit>();

        // Check only candidate interactions. The GPU depth cut does not affect UI hit testing.
        public bool DepthBlocks(Vector3 target)
        {
            if (!roomRays || !roomRays.isActiveAndEnabled || !arCamera ||
                ARSession.state != ARSessionState.SessionTracking) return false;
            Vector3 pixel = arCamera.WorldToScreenPoint(target);
            if (pixel.z <= 0 || !arCamera.pixelRect.Contains((Vector2)pixel)) return false;
            if (!roomRays.Raycast((Vector2)pixel, sightHits, TrackableType.Depth)) return false;
            return RoomVisibility.Foreground(sightHits[0].distance, Vector3.Distance(arCamera.transform.position, target));
        }
        /// <summary>What this phone knows of the walls and things around it.</summary>
        public Func<RoomScan> Seen;
        private readonly Dictionary<RoomLayers.Tie, ARAnchor> anchors = new Dictionary<RoomLayers.Tie, ARAnchor>();
        private Matrix4x4 localRoomToAr;
        private float nextLocal, nextShown, nextLayers, pictureAge;
        private bool pictureSeen;
        private const float PictureLostSeconds = 6f;
        public bool ShareSiteLocation = false;

        /// <summary>Maximum allowed timestamp delta (ms) between XRCpuImage and matched AR camera pose.</summary>
        [Tooltip("Maximum allowed timestamp skew between camera image and AR pose (< 15 ms).")]
        public float MaxPoseTimestampSkewMs = 15.0f;

        /// <summary>Background drift re-check interval (seconds) once locked (clamped to 3-5 s).</summary>
        [Range(MinDriftRecheckIntervalSeconds, MaxDriftRecheckIntervalSeconds)]
        public float DriftRecheckIntervalSeconds = 4.0f;

        /// <summary>Physical rear camera sensor clockwise mount angle on Android devices (typically 90 deg).</summary>
        public int SensorMountDegreesCW = 90;

        public RoomGameLocation GameLocation => gameLocation;
        public Se3PoseFilter PoseFilter => poseFilter;
        public Camera TrackedCamera => arCamera;
        public string ActiveFrameId => frameId;
        public RoomFrameConvention LastFrameConvention => lastConvention;
        public bool HasExplicitFrameConvention => hasExplicitFrameConvention;
        public bool HasAlignment => hasAlignment;
        public int LastSensorRotationDegreesCW { get; private set; }
        public double LastPoseTimestampSkewMs { get; private set; }
        public int RejectedSkewFrameCount { get; private set; }

        private struct TimestampedCameraPose
        {
            public double RealtimeSeconds;
            public Matrix4x4 LocalToWorld;
            public bool Valid;
        }

        private string mapBase, uploadToken, trackerId, trackerToken, frameId;
        private long clockOffset;
        private int generation, poseSequence, frameSequence;
        private bool localizing, sendingPose, hasIndex, loaderOwned, destroying;
        private float nextFrame, nextPose, nextMarker, lastPoseSuccess;
        private float alignmentHoldSeconds = RoomGameLocation.DefaultAlignmentHoldSeconds;
        private RoomMarkerSource roomMarker;
        private GameObject rig;
        private Camera arCamera;
        private ARCameraManager cameraManager;
        private ARSession session;
        private XRManagerSettings xrManager;
        private RoomGameLocation gameLocation;
        private readonly Se3PoseFilter poseFilter = new Se3PoseFilter();
        private readonly TimestampedCameraPose[] poseHistory = new TimestampedCameraPose[PoseHistoryCapacity];
        private int poseHistoryHead;
        private bool hasNativeClockOffset;
        private double nativeToRealtimeOffsetSeconds;
        private RoomFrameConvention lastConvention = RoomFrameConvention.OpenCvYDown;
        private bool hasExplicitFrameConvention;
        private bool hasAppliedFilterAlignment;
        private Vector3 lastAppliedFilterPosition;
        private Quaternion lastAppliedFilterRotation = Quaternion.identity;
        private float lastAppliedFilterScale = 1f;
        private readonly List<RoomLocationMarker> latestUnityMarkers = new List<RoomLocationMarker>();
        private readonly HashSet<UnityWebRequest> requests = new HashSet<UnityWebRequest>();
        private readonly HashSet<string> seenCues = new HashSet<string>();
        private readonly Queue<string> cueOrder = new Queue<string>();
        private bool hasAlignment, roomPositionFresh;
        private bool reportTrackingLoss;
        private int interruptionSerial;

        private void Awake()
        {
            gameLocation = GetComponent<RoomGameLocation>();
            if (gameLocation == null) gameLocation = gameObject.AddComponent<RoomGameLocation>();
            gameLocation.SetRoomActive(false);
        }

        public void Configure(string origin, string setId, string jobId, string capability)
        {
            Configure(origin, setId, jobId, capability, restart: false);
        }

        internal void Configure(string origin, string setId, string jobId, string capability, bool restart)
        {
            string nextMapBase = PairingMapBase(origin, setId, jobId, capability);
            if (nextMapBase == null) throw new ArgumentException("A private paired room link is required.");
            if (!restart && mapBase == nextMapBase && uploadToken == capability) return;

            EndTracking();
            mapBase = nextMapBase;
            uploadToken = capability;
        }

        private static string PairingMapBase(string origin, string setId, string jobId, string capability)
        {
            Uri uri;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out uri) ||
                (uri.Scheme != "http" && uri.Scheme != "https") || !string.IsNullOrEmpty(uri.UserInfo) ||
                string.IsNullOrEmpty(setId) || string.IsNullOrEmpty(jobId) || string.IsNullOrEmpty(capability))
                return null;
            return uri.GetLeftPart(UriPartial.Authority) + "/api/captures/" +
                Uri.EscapeDataString(setId) + "/map-jobs/" + Uri.EscapeDataString(jobId);
        }

        internal IEnumerator RegisterPairing(string origin, string setId, string jobId, string capability,
            Func<string, bool> acceptsFrame, Action<JObject> accept)
        {
            string candidate = PairingMapBase(origin, setId, jobId, capability);
            if (candidate == null) yield break;

            JObject registration = null;
            yield return RequestRegistration(candidate, capability, data => registration = data);
            if (!ValidRegistration(registration)) yield break;

            if (acceptsFrame((string)registration["frameId"]))
            {
                accept(registration);
                yield break;
            }

            string registeredId = Uri.EscapeDataString((string)registration["trackerId"]);
            yield return Send(candidate + "/tracking/" + registeredId, "DELETE", (string)registration["token"], null, null);
        }

        private IEnumerator RequestRegistration(string endpoint, string capability, Action<JObject> completed)
        {
            return Send(endpoint + "/tracking/sessions", "POST", capability,
                new TrackingSessionRequest { name = "Phone " + Guid.NewGuid().ToString("N").Substring(0, 4) },
                (data, status) => completed(status == 201 ? data : null));
        }

        private static bool ValidRegistration(JObject registration)
        {
            if (registration?["trackerId"]?.Type != JTokenType.String ||
                registration["token"]?.Type != JTokenType.String ||
                registration["frameId"]?.Type != JTokenType.String) return false;

            string frame = (string)registration["frameId"];
            return !string.IsNullOrWhiteSpace((string)registration["trackerId"]) &&
                !string.IsNullOrWhiteSpace((string)registration["token"]) &&
                !string.IsNullOrWhiteSpace(frame) && frame.Length <= 100;
        }

        internal event Action BeforeTrackingStarts;

        public void BeginTracking() => BeginTracking(null, null, null);

        internal void BeginTracking(JObject registration, Func<string, bool> acceptsFrame, Action pairingAccepted)
        {
            if (IsActive || !isActiveAndEnabled) return;
            ResumePending = false;
            if (string.IsNullOrEmpty(mapBase)) { Status("Connect to a completed PC room map first."); return; }
            Launch(registration, acceptsFrame, pairingAccepted);
        }

        /// <summary>Camera, planes and depth without a paired PC, for the onboarding.</summary>
        public void BeginSolo()
        {
            if (IsActive || !isActiveAndEnabled) return;
            ResumePending = false;
            Solo = true;
            Launch(null, null, null);
        }

        /// <summary>
        /// The player stood at the doorway and tapped START: from now on this phone knows where the scanned room is, on its own.
        /// ARCore carries it; when tracking comes back after a gap the same alignment holds again.
        /// </summary>
        /// <param name="offMeters">How far off that may be: nothing for the phone that scanned, a step for one that stood in "the same" doorway.</param>
        public bool SetLocalRoom(string frame, Matrix4x4 arFromUnityRoom, float offMeters = 0.02f, float offDegrees = 0.5f)
        {
            if (!IsActive || !Solo || arCamera == null || gameLocation == null || !gameLocation.SetSessionFrame(frame)) return false;
            if (LocalFrame != frame) Zones.Reset();
            LocalFrame = frameId = frame;
            ForgetTv();
            localRoomToAr = arFromUnityRoom;
            DropAnchors();
            Layers.Begin(arFromUnityRoom, offMeters, offDegrees);
            Anchor(localRoomToAr.GetColumn(3), localRoomToAr.rotation);   // the doorway
            lastConvention = RoomFrameConvention.RoomRhYUp;
            hasExplicitFrameConvention = true;
            nextLocal = 0f;
            nextLayers = Time.unscaledTime + 1f;
            PumpLocal();
            AlignmentUpdated?.Invoke(arFromUnityRoom, 1f);
            return true;
        }

        /// <summary>The doorway the scan began in: the one doorway nobody has to detect.</summary>
        internal bool TryStartDoor(out Doorway door)
        {
            door = default;
            if (LocalFrame == null || !hasAlignment) return false;
            door = new Doorway { centre = localRoomToAr.GetColumn(3), along = localRoomToAr.GetColumn(0), into = -(Vector3)localRoomToAr.GetColumn(2), width = 0.9f };
            return true;
        }

        /// <summary>Where the mark on another phone's screen is in this phone's world, while the camera sees it.</summary>
        public bool TrySeeScreenMark(out Matrix4x4 arFromMark)
        {
            arFromMark = Matrix4x4.identity;
            return ARSession.state == ARSessionState.SessionTracking && roomMarker != null && roomMarker.TryGetMarker(RoomMarkerSource.OnScreen, out arFromMark);
        }

        private long pictureStamp;
        internal int TrackingEpoch => interruptionSerial;
        private TvShopLink tvLink;
        internal bool HasTvLink => tvLink != null;
        internal bool HasTvRevision(string value) => tvLink != null && tvLink.Matches(value);
        private string lastTvFrame;
        internal bool NeedsTvAlignment => tvLink == null && LocalFrame != null && lastTvFrame == LocalFrame;
        private readonly TvThermalBudget tvBudget = new TvThermalBudget();
        // Share Android's rate-limited headroom sample even in a room with no TV.
        internal int DirectorTier
        {
            get
            {
                tvBudget.Available(Time.realtimeSinceStartup);
                return tvBudget.DirectorTier;
            }
        }
        private readonly TvSwarm swarm = new TvSwarm();
        internal void ForgetTv()
        {
            swarm.Dispose();
            tvLink?.Retire();
            tvLink = null;
        }
        internal void ConfirmTv(MinotaurClient client, string revision, Matrix4x4 roomFromTarget)
        {
            ForgetTv();
            lastTvFrame = LocalFrame;
            tvLink = new TvShopLink(client, LocalFrame, revision, roomFromTarget, TrackingEpoch);
        }
        private bool TvTracking => Solo && IsActive && arCamera != null && roomPositionFresh && hasAlignment &&
            pictureSeen && pictureAge <= .25f && ARSession.state == ARSessionState.SessionTracking &&
            gameLocation != null && gameLocation.IsRoomLocationValid;

        public bool TryGetTvShopPose(MinotaurClient client, out Matrix4x4 arFromTarget)
        {
            arFromTarget = Matrix4x4.identity;
            if (tvLink == null || !TvTracking || !tvLink.CanShow(client, LocalFrame, TrackingEpoch) ||
                !tvBudget.Available(Time.realtimeSinceStartup)) return false;
            arFromTarget = Layers.Shown * tvLink.Placement;
            return TvInSight(arFromTarget);
        }
        private bool TvInSight(Matrix4x4 pose) => Zones.Current == 0 && arCamera != null &&
            RoomVisibility.Clear(Zones, Seen?.Invoke(), arCamera.transform.position,
                pose.MultiplyPoint3x4(Vector3.up * .05f));
        internal bool FreshTvCamera(out long cameraFrame)
        {
            cameraFrame = pictureStamp;
            return Solo && IsActive && arCamera != null && pictureSeen && pictureAge <= .25f &&
                ARSession.state == ARSessionState.SessionTracking;
        }
        internal bool TrySeeTv(out Matrix4x4 pose, out int markerFrame, out long cameraFrame)
        {
            pose = Matrix4x4.identity;
            markerFrame = 0;
            if (!FreshTvCamera(out cameraFrame) || roomMarker == null ||
                !roomMarker.TryGetMarker(RoomMarkerSource.Tv, out pose)) return false;
            markerFrame = roomMarker.TvFrame;
            Vector3 centre = pose.GetColumn(3);
            Vector3 point = arCamera.WorldToViewportPoint(centre);
            return point.z > 0f && point.x > 0.08f && point.x < 0.92f && point.y > 0.08f && point.y < 0.92f &&
                   Vector3.Dot(pose.GetColumn(1), (arCamera.transform.position - centre).normalized) > 0.35f;
        }

        private void DropAnchors()
        {
            foreach (ARAnchor anchor in anchors.Values) if (anchor != null) Destroy(anchor.gameObject);
            anchors.Clear();
        }

        /// <summary>Real anchors carry the room, the first at the doorway and more along the way: near things then move with what is near them.</summary>
        private void Anchor(Vector3 place, Quaternion turned)
        {
            if (rig == null || rig.GetComponent<ARAnchorManager>() == null || ARSession.state != ARSessionState.SessionTracking) return;
            var at = new GameObject("Haunt room anchor");
            at.transform.SetPositionAndRotation(place, turned);
            ARAnchor anchor = at.AddComponent<ARAnchor>();
            anchor.destroyOnRemoval = false;
            anchors[Layers.Add(place, turned)] = anchor;
        }

        /// <summary>Level, whatever the anchor says: a tilt of one degree lifts the far end of the room off its floor.</summary>
        public static bool TryLevel(Vector3 position, Quaternion rotation, out Matrix4x4 room)
        {
            Vector3 ahead = Vector3.ProjectOnPlane(rotation * Vector3.forward, Vector3.up);
            room = Matrix4x4.identity;
            if (ahead.sqrMagnitude < 0.25f) return false;
            room = Matrix4x4.TRS(position, Quaternion.LookRotation(ahead.normalized, Vector3.up), Vector3.one);
            return true;
        }

        private void PumpLocal()
        {
            bool tracking = ARSession.state == ARSessionState.SessionTracking;
            if (tracking)
            {
                Vector3 eye = arCamera.transform.position;
                RoomScan scan = Seen?.Invoke();
                Zones.Tick(scan, eye);
                RoomLayers.Tie lost = null;
                foreach (KeyValuePair<RoomLayers.Tie, ARAnchor> pair in anchors)
                {
                    ARAnchor anchor = pair.Value;
                    RoomLayers.Tie tie = pair.Key;
                    if (!anchor || !anchor.enabled) lost = tie;
                    Matrix4x4 level = default;
                    tie.seen = anchor != null && !anchor.pending && anchor.trackingState == TrackingState.Tracking &&
                        TryLevel(anchor.transform.position, anchor.transform.rotation, out level);
                    if (!tie.seen) continue;
                    tie.arAt = level.GetColumn(3);
                    tie.arTurn = Mathf.Atan2(level.m02, level.m22);
                }
                if (lost != null)
                {
                    if (anchors[lost]) Destroy(anchors[lost].gameObject);
                    anchors.Remove(lost);
                    Layers.Ties.Remove(lost);
                }
                Layers.Carry(eye, Time.unscaledDeltaTime);
                if (Time.unscaledTime >= nextLayers)
                {
                    nextLayers = Time.unscaledTime + 1f;
                    if (Layers.Solve(scan, eye, 1f)) AlignmentUpdated?.Invoke(Layers.ArFromRoom, 1f);
                    if (Layers.WantsTie(eye) || RoomVisibility.NeedsHub(Layers, Zones, eye))
                        Anchor(eye, Quaternion.LookRotation(RoomWalk.Ahead(arCamera.transform)));
                }
            }
            Matrix4x4 shown = Layers.Shown;
            bool moved = Vector3.Distance(shown.GetColumn(3), localRoomToAr.GetColumn(3)) > AlignmentApplyPositionEpsilonMeters ||
                Quaternion.Angle(shown.rotation, localRoomToAr.rotation) > AlignmentApplyRotationEpsilonDegrees;
            if (tracking && (Time.unscaledTime >= nextLocal || moved && Time.unscaledTime >= nextShown))
            {
                nextLocal = Time.unscaledTime + 1f;
                nextShown = Time.unscaledTime + 0.1f;
                localRoomToAr = shown;
                hasAlignment = gameLocation.SetRoomAlignment(LocalFrame, localRoomToAr, latestUnityMarkers);
            }
            roomPositionFresh = tracking && hasAlignment;
            gameLocation.SetTrackingState(roomPositionFresh, arCamera.transform.position, Time.unscaledTime);
        }

        private void Launch(JObject registration, Func<string, bool> acceptsFrame, Action pairingAccepted)
        {
            BeforeTrackingStarts?.Invoke();
            IsActive = true;
            generation++;
            poseSequence = frameSequence = 0;
            RejectedSkewFrameCount = 0;
            LastPoseTimestampSkewMs = 0.0;
            ClearPoseHistory();
            poseFilter.Reset();
            poseFilter.SetTrackingPaused(false);
            hasAppliedFilterAlignment = false;
            lastConvention = RoomFrameConvention.OpenCvYDown;
            hasExplicitFrameConvention = false;
            latestUnityMarkers.Clear();
            seenCues.Clear();
            cueOrder.Clear();
            localizing = sendingPose = false;
            reportTrackingLoss = true;
            interruptionSerial++;
            gameLocation?.SetRoomActive(true);
            ActiveChanged?.Invoke(true);
            StartCoroutine(Begin(generation, registration, acceptsFrame, pairingAccepted));
        }

        private IEnumerator Begin(int run, JObject registration, Func<string, bool> acceptsFrame, Action pairingAccepted)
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
            xrManager.StartSubsystems();
            BuildRig();
            yield return ARSession.CheckAvailability();
            if (!Current(run)) yield break;
            if (ARSession.state == ARSessionState.NeedsInstall) yield return ARSession.Install();
            if (ARSession.state == ARSessionState.Unsupported || ARSession.state == ARSessionState.NeedsInstall)
            { Fail("Install or update Google Play Services for AR, then try again."); yield break; }
            if (Solo) yield break;

            if (registration == null)
                yield return RequestRegistration(mapBase, uploadToken, data => registration = data);
            if (!Current(run)) yield break;
            if (!ValidRegistration(registration))
            { Fail("Could not join room tracking. Check the PC connection and room link."); yield break; }

            trackerId = (string)registration["trackerId"];
            trackerToken = (string)registration["token"];
            frameId = (string)registration["frameId"];
            if ((acceptsFrame != null && !acceptsFrame(frameId)) ||
                gameLocation == null || !gameLocation.SetSessionFrame(frameId))
            { Fail("The PC returned an invalid room frame."); yield break; }

            clockOffset = ((long?)registration["serverTimeMs"] ?? Now()) - Now();
            hasIndex = (bool?)registration["localizationAvailable"] == true;
            nextFrame = nextPose = nextMarker = Time.unscaledTime;
            lastPoseSuccess = Time.unscaledTime;
            cameraManager.frameReceived += OnCameraFrame;
            pairingAccepted?.Invoke();
            Status(hasIndex
                ? "Look slowly around the saved room, then move the phone sideways to locate it."
                : "This room needs visual localization data rebuilt on the PC.");
        }

        private void BuildRig()
        {
            rig = new GameObject("Room tracking AR rig");
            rig.SetActive(false);
            rig.transform.SetParent(transform, false);
            var offset = new GameObject("Camera offset");
            offset.transform.SetParent(rig.transform, false);
            var cameraObject = new GameObject("Room tracking camera");
            cameraObject.transform.SetParent(offset.transform, false);
            arCamera = cameraObject.AddComponent<Camera>();
            arCamera.nearClipPlane = .05f;
            arCamera.farClipPlane = 100;
            arCamera.clearFlags = CameraClearFlags.SolidColor;
            arCamera.backgroundColor = Color.black;
            cameraManager = cameraObject.AddComponent<ARCameraManager>();
            cameraObject.AddComponent<ARCameraBackground>();
            // Real furniture and people hide what stands behind them. Phones without depth (or without people cut-outs, which
            // ARCore never has) ignore the request.
            var occlusion = cameraObject.AddComponent<AROcclusionManager>();
            occlusion.requestedEnvironmentDepthMode = EnvironmentDepthMode.Fastest;
            occlusion.requestedOcclusionPreferenceMode = OcclusionPreferenceMode.PreferEnvironmentOcclusion;
            occlusion.requestedHumanStencilMode = HumanSegmentationStencilMode.Fastest;
            cameraObject.AddComponent<UnityEngine.SpatialTracking.TrackedPoseDriver>();
            var origin = rig.AddComponent<XROrigin>();
            origin.Origin = rig;
            origin.Camera = arCamera;
            origin.CameraFloorOffsetObject = offset;
            origin.CameraYOffset = 0;
            origin.RequestedTrackingOriginMode = XROrigin.TrackingOriginMode.Device;
            HorrorLightEstimate.Install(rig, cameraManager, this);
            session = rig.AddComponent<ARSession>();
            session.matchFrameRateRequested = false;
            rig.AddComponent<ARAnchorManager>();
            roomRays = rig.AddComponent<ARRaycastManager>();
            rig.AddComponent<ARPlaneManager>().requestedDetectionMode = PlaneDetectionMode.Horizontal | PlaneDetectionMode.Vertical;
            rig.AddComponent<ARInputManager>();   // starts the phone's motion feed; without it the camera never moves
            ARSession.stateChanged += OnTrackingStateChanged;
            Application.onBeforeRender -= OnBeforeRenderRecordPose;
            Application.onBeforeRender += OnBeforeRenderRecordPose;
            rig.SetActive(true);
            roomMarker = rig.AddComponent<RoomMarkerSource>();
            pictureSeen = false;
            pictureAge = 0f;
            cameraManager.frameReceived += OnPicture;
            RigBuilt?.Invoke(arCamera);
        }

        private void OnTrackingStateChanged(ARSessionStateChangedEventArgs args)
        {
            if (!IsActive) return;
            if (args.state == ARSessionState.SessionTracking)
            {
                poseFilter.SetTrackingPaused(false);
                return;
            }
            InvalidateAlignment();
            poseFilter.SetTrackingPaused(true);
        }

        public void InvalidateAlignment()
        {
            interruptionSerial++;
            reportTrackingLoss = true;
            hasAlignment = roomPositionFresh = false;
            hasAppliedFilterAlignment = false;
            nextPose = nextLocal = 0;
            nextFrame = Time.unscaledTime;
            ClearPoseHistory();
            poseFilter.Reset();
            gameLocation?.InvalidateTracking(true);
        }

        private void OnPicture(ARCameraFrameEventArgs args)
        {
            pictureSeen = true;
            pictureAge = 0f;
            pictureStamp = args.timestampNs ?? Time.frameCount;
        }

        private void Update()
        {
            // Android may take the camera away for good while the app is in the background. Whoever needs it starts a fresh one.
            if (IsActive && Solo && pictureSeen && (pictureAge += Mathf.Min(Time.unscaledDeltaTime, 0.1f)) > PictureLostSeconds)
            {
                Fail("The camera stopped.");
                return;
            }
            if (IsActive && LocalFrame != null && arCamera != null)
            {
                PumpLocal();
                if (tvLink != null)
                {
                    tvBudget.Available(Time.realtimeSinceStartup);
                    if (!tvLink.Tick(LocalFrame, TrackingEpoch, TvTracking)) ForgetTv();
                }
                return;
            }
            if (!IsActive || string.IsNullOrEmpty(trackerId) || arCamera == null) return;
            if (Time.unscaledTime - lastPoseSuccess > 10)
            {
                Fail("Connection to the PC was lost. Reconnect to restore tracking.");
                return;
            }

            // Smoothly step SE(3) alignment drift correction when locked and actively tracking.
            if (hasAlignment && ARSession.state == ARSessionState.SessionTracking)
            {
                Zones.Tick(Seen?.Invoke(), arCamera.transform.position);
            }
            if (hasAlignment && poseFilter.IsInitialized && !poseFilter.IsTrackingPaused &&
                ARSession.state == ARSessionState.SessionTracking)
            {
                if (poseFilter.Step(Time.unscaledDeltaTime) && ShouldApplyFilteredAlignment() &&
                    CoordinateFrameMath.TryInvertSimilarity(poseFilter.CurrentMatrix, out var arFromUnityRoom))
                {
                    if (gameLocation != null && gameLocation.SetRoomAlignment(frameId, arFromUnityRoom, latestUnityMarkers, alignmentHoldSeconds))
                    {
                        RecordAppliedFilterAlignment();
                    }
                }
            }

            PumpMarker();

            if (!sendingPose && Time.unscaledTime >= nextPose)
            {
                nextPose = Time.unscaledTime + .2f;
                StartCoroutine(SendPose(generation));
            }
        }

        /// <summary>
        /// Shows the PC the room marker: fast until this phone is in the room, then now and then so a marker that moved is learned
        /// again and drift is corrected.
        /// </summary>
        private void PumpMarker()
        {
            if (localizing || reportTrackingLoss || roomMarker == null || Time.unscaledTime < nextMarker ||
                ARSession.state != ARSessionState.SessionTracking || !roomMarker.TryGetMarker(RoomMarkerSource.Printed, out var arFromMarker)) return;
            // The PC wants three agreeing looks inside five seconds.
            nextMarker = Time.unscaledTime + (hasAlignment && roomPositionFresh ? 1.5f : 0.35f);
            localizing = true;
            StartCoroutine(Localize(new MarkerRequest
            {
                frameId = frameId,
                sampledAtMs = Now() + clockOffset,
                arMarkerMatrix = RowMajor(arFromMarker)
            }, generation, interruptionSerial, "/marker"));
        }

        private void LateUpdate()
        {
            RecordArCameraTransformPose();
            if (tvLink == null) return;
            if (TvTracking && tvBudget.Available(Time.realtimeSinceStartup) && TvInSight(Layers.Shown * tvLink.Placement) &&
                tvLink.TrySwarm(LocalFrame, TrackingEpoch, Time.realtimeSinceStartupAsDouble, out int seed, out float seconds, out int limit))
                swarm.Show(arCamera, Layers.Shown * tvLink.Placement, Layers.Shown.m13, seed, seconds, limit);
            else swarm.Hide();
        }

        private void OnBeforeRenderRecordPose()
        {
            RecordArCameraTransformPose();
        }

        private void RecordArCameraTransformPose()
        {
            if (!IsActive || arCamera == null || ARSession.state != ARSessionState.SessionTracking) return;
            RecordCameraPose(Time.realtimeSinceStartupAsDouble, arCamera.transform.localToWorldMatrix);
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
                var payload = new TrackingPoseRequest
                {
                    frameId = frameId,
                    sequence = poseSequence++,
                    sampledAtMs = Now() + clockOffset,
                    trackingState = state,
                    arPosition = new[] { p.x, p.y, p.z },
                    geo = null
                };
                JObject result = null;
                long code = 0;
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
                poseFilter.SetTrackingPaused(!phoneTracking && hasAlignment);
                gameLocation?.SetTrackingState(phoneTracking, arCamera.transform.position, Time.unscaledTime);
                if (!phoneTracking) gameLocation?.InvalidateTracking(false);
                Status(phase == "tracking"
                    ? "Located in the room. Location cues are active."
                    : (string)serverState?["reason"] ?? "Look at a textured part of the room and move slowly sideways.");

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
                        cuePosition = CoordinateFrameMath.ServerRoomPointToUnity(new Vector3(px, py, pz), lastConvention);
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
                    cueOrder.Enqueue(id);
                    if (cueOrder.Count > 128) seenCues.Remove(cueOrder.Dequeue());
                    LocationCue?.Invoke(typedCue.label);
                }
            }
            finally { if (Current(run)) sendingPose = false; }
        }

        private void OnCameraFrame(ARCameraFrameEventArgs args)
        {
            if (!IsActive || arCamera == null) return;

            double callbackRealtimeSeconds = Time.realtimeSinceStartupAsDouble;
            if (args.timestampNs.HasValue && args.timestampNs.Value > 0)
            {
                UpdateNativeClockOffset(args.timestampNs.Value / 1e9, callbackRealtimeSeconds);
            }

            // Query the live XR CenterEye pose (not arCamera.transform, which TrackedPoseDriver has not updated yet)
            // and stamp it with real Time.realtimeSinceStartupAsDouble so the < 15 ms skew check is honest.
            if (ARSession.state == ARSessionState.SessionTracking &&
                TryReadLiveXrCameraPose(out var liveXrPose))
            {
                RecordCameraPose(callbackRealtimeSeconds, liveXrPose);
            }

            if (reportTrackingLoss || !hasIndex || string.IsNullOrEmpty(trackerId) || localizing ||
                Time.unscaledTime < nextFrame || ARSession.state != ARSessionState.SessionTracking)
            {
                return;
            }

            float probeInterval = (hasAlignment && roomPositionFresh)
                ? Mathf.Clamp(DriftRecheckIntervalSeconds, MinDriftRecheckIntervalSeconds, MaxDriftRecheckIntervalSeconds)
                : UnlocalizedProbeIntervalSeconds;
            nextFrame = Time.unscaledTime + probeInterval;

            XRCameraIntrinsics intrinsics;
            XRCpuImage image;
            if (!cameraManager.TryGetIntrinsics(out intrinsics) || !cameraManager.TryAcquireLatestCpuImage(out image))
            {
                return;
            }

            try
            {
                if (intrinsics.resolution.x != image.width || intrinsics.resolution.y != image.height)
                {
                    Status("Camera calibration does not match this image. Tracking is paused.");
                    return;
                }

                // Match camera AR pose strictly within < 15 ms of image timestamp in unified realtime clock domain.
                double maxSkewSeconds = Mathf.Clamp(MaxPoseTimestampSkewMs, 1f, 15f) / 1000.0;
                Matrix4x4 matchedPose;
                double skewSeconds;
                if (!TryMatchCameraPose(image.timestamp, maxSkewSeconds, out matchedPose, out skewSeconds))
                {
                    RejectedSkewFrameCount++;
                    LastPoseTimestampSkewMs = CoordinateFrameMath.IsFinite(skewSeconds) ? skewSeconds * 1000.0 : double.PositiveInfinity;
                    // Retry promptly on next frame instead of waiting a full drift interval.
                    nextFrame = Time.unscaledTime + 0.1f;
                    return;
                }
                LastPoseTimestampSkewMs = skewSeconds * 1000.0;

                float scale = Mathf.Min(1f, MaxLocalizeImageDimension / (float)Mathf.Max(image.width, image.height));
                int width = Mathf.Clamp(Mathf.RoundToInt(image.width * scale), MinLocalizeImageDimension, MaxLocalizeImageDimension);
                int height = Mathf.Clamp(Mathf.RoundToInt(image.height * scale), MinLocalizeImageDimension, MaxLocalizeImageDimension);

                // Acquire grayscale R8 Y-plane asynchronously so the main thread never blocks on RGB conversion.
                var conversionParams = new XRCpuImage.ConversionParams
                {
                    inputRect = new RectInt(0, 0, image.width, image.height),
                    outputDimensions = new Vector2Int(width, height),
                    outputFormat = TextureFormat.R8,
                    // Reverse rows for Unity's bottom-up image origin; sent in raw sensor orientation
                    // alongside explicit sensorRotationDegreesCW for server-side upright normalization.
                    transformation = XRCpuImage.Transformation.MirrorX
                };

                XRCpuImage.AsyncConversion asyncConversion = image.ConvertAsync(conversionParams);
                int sensorRotationCW = ComputeSensorRotationDegreesCW();
                LastSensorRotationDegreesCW = sensorRotationCW;

                float sx = width / (float)image.width;
                float sy = height / (float)image.height;
                var k = new[]
                {
                    intrinsics.focalLength.x * sx, 0f, intrinsics.principalPoint.x * sx,
                    0f, intrinsics.focalLength.y * sy, intrinsics.principalPoint.y * sy,
                    0f, 0f, 1f
                };

                long sampledAtMs = Now() + clockOffset;
                // Convert screen-oriented AR camera pose into raw sensor orientation so it matches
                // Python localize_room.py unrotate_camera_to_world.
                Matrix4x4 sensorPose = matchedPose * Matrix4x4.Rotate(Quaternion.Euler(0f, 0f, -sensorRotationCW));
                float[] cameraPose = RowMajor(sensorPose);
                localizing = true;
                StartCoroutine(CompleteConversionAndLocalize(
                    asyncConversion,
                    width,
                    height,
                    k,
                    cameraPose,
                    sensorRotationCW,
                    sampledAtMs,
                    generation,
                    interruptionSerial));
            }
            catch (Exception)
            {
                Status("Could not read a calibrated camera frame. Look around and retry.");
            }
            finally
            {
                // Dispose XRCpuImage immediately so the ARCore camera buffer is never stalled.
                image.Dispose();
            }
        }

        private IEnumerator CompleteConversionAndLocalize(
            XRCpuImage.AsyncConversion conversion,
            int width,
            int height,
            float[] intrinsics,
            float[] cameraPose,
            int sensorRotationDegreesCW,
            long sampledAtMs,
            int run,
            int sampleInterruption)
        {
            bool handedOffToLocalize = false;
            try
            {
                byte[] rawLuma = null;
                try
                {
                    while (!conversion.status.IsDone())
                    {
                        if (!Current(run) || sampleInterruption != interruptionSerial || reportTrackingLoss)
                        {
                            yield break;
                        }
                        yield return null;
                    }

                    if (conversion.status != XRCpuImage.AsyncConversionStatus.Ready)
                    {
                        yield break;
                    }

                    NativeArray<byte> nativeLuma = conversion.GetData<byte>();
                    if (!nativeLuma.IsCreated || nativeLuma.Length < width * height)
                    {
                        yield break;
                    }

                    rawLuma = nativeLuma.ToArray();
                }
                finally
                {
                    conversion.Dispose();
                }

                if (!Current(run) || sampleInterruption != interruptionSerial || reportTrackingLoss)
                {
                    yield break;
                }

                GrayscaleFrameSampled?.Invoke(rawLuma, width, height, Time.unscaledTime);

                // Encode grayscale R8 JPEG on a worker thread to keep the main thread at 30fps.
                Task<byte[]> encodeTask = Task.Run(() => EncodeGrayscaleJpeg(rawLuma, width, height, JpegQuality));
                while (!encodeTask.IsCompleted)
                {
                    if (!Current(run) || sampleInterruption != interruptionSerial || reportTrackingLoss)
                    {
                        yield break;
                    }
                    yield return null;
                }

                byte[] jpeg = (!encodeTask.IsFaulted && !encodeTask.IsCanceled) ? encodeTask.Result : null;
                if (jpeg == null || jpeg.Length < 4)
                {
                    yield break;
                }

                // Strictly matches host/src/location-routes.ts frameSchema (.strict()).
                var payload = new LocalizeFrameRequest
                {
                    frameId = frameId,
                    sequence = frameSequence++,
                    sampledAtMs = sampledAtMs,
                    jpegBase64 = Convert.ToBase64String(jpeg),
                    width = width,
                    height = height,
                    intrinsics = intrinsics,
                    arCameraMatrix = cameraPose,
                    sensorRotationDegreesCW = sensorRotationDegreesCW
                };

                handedOffToLocalize = true;
                yield return Localize(payload, run, sampleInterruption);
            }
            finally
            {
                if (!handedOffToLocalize && Current(run))
                {
                    localizing = false;
                }
            }
        }

        private IEnumerator Localize(object sample, int run, int sampleInterruption, string route = "/localize")
        {
            try
            {
                JObject result = null;
                long code = 0;
                yield return Send(TrackerUrl(route), "POST", trackerToken, sample, (data, status) => { result = data; code = status; });
                if (!Current(run)) yield break;
                if (sampleInterruption != interruptionSerial || reportTrackingLoss || ARSession.state != ARSessionState.SessionTracking) yield break;
                if (code == 401) { Fail("This location session expired. Reconnect to the room."); yield break; }
                if (code == 409) { Status("Tracking changed. Look around the saved room again."); yield break; }

                if (code == 200 && result != null && (bool?)result["localized"] == true)
                {
                    string returnedFrame = (string)result["frameId"];
                    if (!string.IsNullOrEmpty(returnedFrame) && !string.Equals(returnedFrame, frameId, StringComparison.Ordinal))
                    {
                        hasAlignment = roomPositionFresh = false;
                        poseFilter.Reset();
                        gameLocation?.InvalidateTracking(true);
                        Status("The PC localized against a different room map.");
                        yield break;
                    }

                    string rawConvention = (string)result["frameConvention"];
                    RoomFrameConvention convention = ParseFrameConvention(rawConvention);
                    Matrix4x4 unityWorldFromAr;
                    if (!TryExtractUnityWorldFromAr(result, convention, out unityWorldFromAr))
                    {
                        hasAlignment = roomPositionFresh = false;
                        poseFilter.Reset();
                        gameLocation?.InvalidateTracking(true);
                        Status("The PC returned invalid room alignment data.");
                        yield break;
                    }

                    var markerArray = result["roomMarkers"] as JArray;
                    if (markerArray == null)
                    {
                        hasAlignment = roomPositionFresh = false;
                        poseFilter.Reset();
                        gameLocation?.InvalidateTracking(true);
                        Status("The PC returned invalid room marker data.");
                        yield break;
                    }

                    var parsedMarkers = new List<RoomLocationMarker>(markerArray.Count);
                    foreach (var marker in markerArray)
                    {
                        var position = marker?["position"] as JArray;
                        string markerId = (string)marker?["id"];
                        if (position == null || position.Count != 3 || string.IsNullOrWhiteSpace(markerId) ||
                            !TryFiniteFloat(position[0], out var mx) || !TryFiniteFloat(position[1], out var my) || !TryFiniteFloat(position[2], out var mz))
                        {
                            hasAlignment = roomPositionFresh = false;
                            poseFilter.Reset();
                            gameLocation?.InvalidateTracking(true);
                            Status("The PC returned invalid room marker data.");
                            yield break;
                        }
                        // Convert server room marker coordinates into Unity-LH room space so
                        // arFromUnityRoom * markerUnityPos lands on the exact physical AR point.
                        Vector3 unityMarkerPos = CoordinateFrameMath.ServerRoomPointToUnity(new Vector3(mx, my, mz), convention);
                        parsedMarkers.Add(new RoomLocationMarker
                        {
                            id = markerId,
                            label = (string)marker["label"] ?? "Room point",
                            roomPosition = unityMarkerPos
                        });
                    }

                    int inliers = (int?)result["inliers"] ?? 30;
                    float medianReprojPx = (float?)result["medianReprojectionPixels"] ?? 1.2f;
                    float confidence = Se3PoseFilter.ComputeLocalizationConfidence(inliers, medianReprojPx);
                    bool isInitialLock = !hasAlignment || !poseFilter.IsInitialized;

                    PoseFilterUpdateStatus filterStatus = poseFilter.PushMeasurement(
                        unityWorldFromAr,
                        confidence,
                        forceSnap: isInitialLock);

                    if (filterStatus == PoseFilterUpdateStatus.RejectedInvalidMatrix)
                    {
                        if (isInitialLock)
                        {
                            hasAlignment = roomPositionFresh = false;
                            gameLocation?.InvalidateTracking(true);
                            Status("The PC returned a degenerate room alignment.");
                        }
                        yield break;
                    }

                    if (filterStatus == PoseFilterUpdateStatus.RejectedOutlier ||
                        filterStatus == PoseFilterUpdateStatus.RejectedLowConfidence ||
                        filterStatus == PoseFilterUpdateStatus.RejectedPaused)
                    {
                        // Ignore noisy background drift spike while retaining current locked alignment.
                        yield break;
                    }

                    alignmentHoldSeconds = Mathf.Clamp(((float?)result["holdMs"] ?? 30000f) / 1000f, 5f, 300f);
                    latestUnityMarkers.Clear();
                    latestUnityMarkers.AddRange(parsedMarkers);

                    if (!CoordinateFrameMath.TryInvertSimilarity(poseFilter.CurrentMatrix, out var arFromUnityRoom))
                    {
                        hasAlignment = roomPositionFresh = false;
                        poseFilter.Reset();
                        gameLocation?.InvalidateTracking(true);
                        Status("The PC returned a non-invertible room alignment.");
                        yield break;
                    }

                    hasAlignment = gameLocation != null && gameLocation.SetRoomAlignment(frameId, arFromUnityRoom, latestUnityMarkers, alignmentHoldSeconds);
                    if (!hasAlignment)
                    {
                        roomPositionFresh = false;
                        hasAppliedFilterAlignment = false;
                        poseFilter.Reset();
                        Status("The PC returned an invalid room alignment.");
                        yield break;
                    }

                    lastConvention = convention;
                    hasExplicitFrameConvention = !string.IsNullOrEmpty(rawConvention);
                    RecordAppliedFilterAlignment();
                    AlignmentUpdated?.Invoke(poseFilter.CurrentMatrix, confidence);
                }

                // A phone already in the room does not need the marker's "hold steady" lines.
                if (code == 200 && result != null && (bool?)result["localized"] != true && !(hasAlignment && route == "/marker"))
                {
                    Status((string)result["reason"] ?? "Look toward a textured part of the room.");
                }
            }
            finally { if (Current(run)) localizing = false; }
        }

        /// <summary>
        /// Prefers unityWorldFromAr (proper Unity-LH similarity, det &gt; 0) from Track A server responses,
        /// falling back to worldFromAr converted via CoordinateFrameMath.RoomFromArToUnityWorldFromAr.
        /// </summary>
        public static bool TryExtractUnityWorldFromAr(
            JObject response,
            RoomFrameConvention convention,
            out Matrix4x4 unityWorldFromAr)
        {
            unityWorldFromAr = Matrix4x4.identity;
            if (response == null) return false;

            if (TryParseMatrix16(response["unityWorldFromAr"] as JArray, out var directUnity) &&
                CoordinateFrameMath.TryDecomposeSimilarity(directUnity, out _, out _, out _))
            {
                unityWorldFromAr = directUnity;
                return true;
            }

            if (TryParseMatrix16(response["worldFromAr"] as JArray, out var legacyRoomFromAr))
            {
                Matrix4x4 converted = CoordinateFrameMath.RoomFromArToUnityWorldFromAr(legacyRoomFromAr, convention);
                if (CoordinateFrameMath.TryDecomposeSimilarity(converted, out _, out _, out _))
                {
                    unityWorldFromAr = converted;
                    return true;
                }
            }

            return false;
        }

        public static float[] RowMajor(Matrix4x4 matrix)
        {
            return CoordinateFrameMath.ToRowMajor(matrix);
        }

        /// <summary>
        /// Computes explicit clockwise sensor rotation (0/90/180/270) needed to orient the raw
        /// camera sensor image upright for visual localization.
        /// </summary>
        public int ComputeSensorRotationDegreesCW()
        {
            int displayDegreesCW;
            switch (Screen.orientation)
            {
                case ScreenOrientation.Portrait:
                    displayDegreesCW = 0;
                    break;
                case ScreenOrientation.LandscapeLeft:
                    displayDegreesCW = 90;
                    break;
                case ScreenOrientation.PortraitUpsideDown:
                    displayDegreesCW = 180;
                    break;
                case ScreenOrientation.LandscapeRight:
                    displayDegreesCW = 270;
                    break;
                default:
                    displayDegreesCW = 0;
                    break;
            }
            // Rear camera image clockwise rotation to upright = (sensorMount - displayRotation) mod 360.
            return CoordinateFrameMath.NormalizeRotationDegreesCW(SensorMountDegreesCW - displayDegreesCW);
        }

        /// <summary>
        /// Preserved for backwards compatibility with RoomMapperFlow and smoke checks.
        /// Indoor markerless tracking does not require or request Android GPS permissions.
        /// </summary>
        public void SetGpsEnabled(bool enabled)
        {
            ShareSiteLocation = enabled;
            if (enabled)
            {
                Status("Indoor markerless mode does not use GPS; visual localization remains active.");
            }
        }

        private bool ShouldApplyFilteredAlignment()
        {
            if (!hasAppliedFilterAlignment) return true;
            float posDelta = Vector3.Distance(poseFilter.CurrentPosition, lastAppliedFilterPosition);
            float rotDelta = Quaternion.Angle(poseFilter.CurrentRotation, lastAppliedFilterRotation);
            float scaleDelta = Mathf.Abs(poseFilter.CurrentScale - lastAppliedFilterScale);
            if (posDelta > AlignmentApplyPositionEpsilonMeters ||
                rotDelta > AlignmentApplyRotationEpsilonDegrees ||
                scaleDelta > AlignmentApplyScaleEpsilon)
            {
                return true;
            }
            return poseFilter.IsConverged() && (posDelta > 1e-5f || rotDelta > 1e-3f || scaleDelta > 1e-5f);
        }

        private void RecordAppliedFilterAlignment()
        {
            lastAppliedFilterPosition = poseFilter.CurrentPosition;
            lastAppliedFilterRotation = poseFilter.CurrentRotation;
            lastAppliedFilterScale = poseFilter.CurrentScale;
            hasAppliedFilterAlignment = true;
        }

        private void UpdateNativeClockOffset(double nativeTimestampSeconds, double realtimeNowSeconds)
        {
            if (!CoordinateFrameMath.IsFinite(nativeTimestampSeconds) || !CoordinateFrameMath.IsFinite(realtimeNowSeconds)) return;
            double observedOffset = realtimeNowSeconds - nativeTimestampSeconds;
            if (!hasNativeClockOffset)
            {
                nativeToRealtimeOffsetSeconds = observedOffset;
                hasNativeClockOffset = true;
                return;
            }
            // Lower observedOffset implies lower exposure-to-callback latency, so snap down; gently track slow drift upwards.
            if (observedOffset < nativeToRealtimeOffsetSeconds)
            {
                nativeToRealtimeOffsetSeconds = observedOffset;
            }
            else if (observedOffset - nativeToRealtimeOffsetSeconds < 0.25)
            {
                nativeToRealtimeOffsetSeconds += 0.002 * (observedOffset - nativeToRealtimeOffsetSeconds);
            }
        }

        private bool TryReadLiveXrCameraPose(out Matrix4x4 localToWorld)
        {
            localToWorld = Matrix4x4.identity;
            if (arCamera == null) return false;
            var device = UnityEngine.XR.InputDevices.GetDeviceAtXRNode(UnityEngine.XR.XRNode.CenterEye);
            if (!device.isValid) return false;
            if (!device.TryGetFeatureValue(UnityEngine.XR.CommonUsages.devicePosition, out Vector3 localPos) ||
                !device.TryGetFeatureValue(UnityEngine.XR.CommonUsages.deviceRotation, out Quaternion localRot))
            {
                return false;
            }
            if (!CoordinateFrameMath.IsFinite(localPos) || !CoordinateFrameMath.IsFinite(localRot))
            {
                return false;
            }
            Matrix4x4 localMat = Matrix4x4.TRS(localPos, localRot, Vector3.one);
            Transform parent = arCamera.transform.parent;
            localToWorld = parent != null ? parent.localToWorldMatrix * localMat : localMat;
            return CoordinateFrameMath.IsFinite(localToWorld);
        }

        private void RecordCameraPose(double realtimeSeconds, Matrix4x4 localToWorld)
        {
            if (!CoordinateFrameMath.IsFinite(realtimeSeconds) || !CoordinateFrameMath.IsFinite(localToWorld)) return;
            poseHistory[poseHistoryHead] = new TimestampedCameraPose
            {
                RealtimeSeconds = realtimeSeconds,
                LocalToWorld = localToWorld,
                Valid = true
            };
            poseHistoryHead = (poseHistoryHead + 1) % PoseHistoryCapacity;
        }

        private void ClearPoseHistory()
        {
            for (int i = 0; i < poseHistory.Length; i++)
            {
                poseHistory[i].Valid = false;
            }
            poseHistoryHead = 0;
            hasNativeClockOffset = false;
            nativeToRealtimeOffsetSeconds = 0.0;
        }

        private bool TryMatchCameraPose(
            double imageTimestampSeconds,
            double maxSkewSeconds,
            out Matrix4x4 matchedPose,
            out double bestSkewSeconds)
        {
            matchedPose = Matrix4x4.identity;
            bestSkewSeconds = double.PositiveInfinity;

            if (!hasNativeClockOffset || !CoordinateFrameMath.IsFinite(imageTimestampSeconds) || imageTimestampSeconds <= 0.0)
            {
                return false;
            }

            double imageRealtimeSeconds = imageTimestampSeconds + nativeToRealtimeOffsetSeconds;

            // Search pose ring buffer (stamped with Time.realtimeSinceStartupAsDouble) for the closest AR pose.
            int bestIdx = -1;
            for (int i = 0; i < poseHistory.Length; i++)
            {
                if (!poseHistory[i].Valid) continue;
                double delta = Math.Abs(poseHistory[i].RealtimeSeconds - imageRealtimeSeconds);
                if (delta < bestSkewSeconds)
                {
                    bestSkewSeconds = delta;
                    bestIdx = i;
                }
            }

            if (bestIdx >= 0 && bestSkewSeconds < maxSkewSeconds)
            {
                matchedPose = poseHistory[bestIdx].LocalToWorld;
                return true;
            }

            return false;
        }

        private static byte[] EncodeGrayscaleJpeg(byte[] rawLuma, int width, int height, int quality)
        {
            byte[] encoded = null;
            try
            {
                encoded = ImageConversion.EncodeArrayToJPG(
                    rawLuma,
                    GraphicsFormat.R8_UNorm,
                    (uint)width,
                    (uint)height,
                    0u,
                    quality);
            }
            catch (ArgumentException)
            {
                encoded = null;
            }
            catch (NotSupportedException)
            {
                encoded = null;
            }

            if (encoded != null && encoded.Length > 0)
            {
                return encoded;
            }

            // Fallback when a runtime lacks direct R8 JPEG encoding or returns an empty buffer: expand Y-plane to RGB24.
            var rgb = new byte[width * height * 3];
            for (int i = 0, j = 0; i < width * height; i++, j += 3)
            {
                byte y = rawLuma[i];
                rgb[j] = y;
                rgb[j + 1] = y;
                rgb[j + 2] = y;
            }
            return ImageConversion.EncodeArrayToJPG(
                rgb,
                GraphicsFormat.R8G8B8_UNorm,
                (uint)width,
                (uint)height,
                0u,
                quality);
        }

        private static RoomFrameConvention ParseFrameConvention(string raw)
        {
            return string.Equals(raw, "room-rh-y-up", StringComparison.Ordinal)
                ? RoomFrameConvention.RoomRhYUp
                : RoomFrameConvention.OpenCvYDown;
        }

        private static bool TryParseMatrix16(JArray values, out Matrix4x4 matrix)
        {
            matrix = Matrix4x4.identity;
            if (values == null || values.Count != 16) return false;
            for (int r = 0; r < 4; r++)
            {
                for (int c = 0; c < 4; c++)
                {
                    if (!TryFiniteFloat(values[r * 4 + c], out var element)) return false;
                    matrix[r, c] = element;
                }
            }
            return true;
        }

        private IEnumerator Send(string url, string method, string token, object body, Action<JObject, long> completed)
        {
            using (var request = new UnityWebRequest(url, method))
            {
                request.timeout = method == "DELETE" ? 3 : 15;
                request.downloadHandler = new DownloadHandlerBuffer();
                request.SetRequestHeader("Authorization", "Bearer " + token);
                if (body != null)
                {
                    request.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(body)));
                    request.SetRequestHeader("Content-Type", "application/json");
                }
                requests.Add(request);
                try
                {
                    yield return request.SendWebRequest();
                    JObject data = null;
                    try { data = JObject.Parse(request.downloadHandler.text); } catch { }
                    completed?.Invoke(data, request.responseCode);
                }
                finally { requests.Remove(request); }
            }
        }

        public void SuspendForForegroundResume()
        {
            if (!IsActive || !IsConfigured) return;
            ResumePending = true;
            StopTracking();
        }

        public void CancelForegroundResume() { ResumePending = false; }

        public void EndTracking()
        {
            CancelForegroundResume();
            StopTracking();
        }

        private void StopTracking()
        {
            bool wasActive = IsActive;
            string oldUrl = string.IsNullOrEmpty(trackerId) ? null : TrackerUrl("");
            string oldToken = trackerToken;
            IsActive = Solo = false;
            generation++;
            gameLocation?.SetRoomActive(false);
            foreach (var request in new List<UnityWebRequest>(requests)) request.Abort();
            StopAllCoroutines();
            requests.Clear();
            if (cameraManager != null) { cameraManager.frameReceived -= OnCameraFrame; cameraManager.frameReceived -= OnPicture; }
            ARSession.stateChanged -= OnTrackingStateChanged;
            Application.onBeforeRender -= OnBeforeRenderRecordPose;
            DropAnchors();
            if (session != null) session.enabled = false;
            if (rig != null) { rig.SetActive(false); Destroy(rig); }
            rig = null;
            cameraManager = null;
            arCamera = null;
            session = null;
            roomMarker = null;
            if (loaderOwned && xrManager != null) { xrManager.StopSubsystems(); xrManager.DeinitializeLoader(); }
            loaderOwned = false;
            xrManager = null;
            trackerId = trackerToken = frameId = LocalFrame = null;
            Zones.Reset();
            ForgetTv();
            localizing = sendingPose = false;
            seenCues.Clear();
            cueOrder.Clear();
            latestUnityMarkers.Clear();
            ClearPoseHistory();
            poseFilter.Reset();
            hasAlignment = roomPositionFresh = false;
            hasAppliedFilterAlignment = false;
            lastConvention = RoomFrameConvention.OpenCvYDown;
            hasExplicitFrameConvention = false;
            if (wasActive) ActiveChanged?.Invoke(false);
            if (!destroying && oldUrl != null && isActiveAndEnabled)
            {
                StartCoroutine(Send(oldUrl, "DELETE", oldToken, null, (_data, _code) => { }));
            }
        }

        private string TrackerUrl(string suffix) { return mapBase + "/tracking/" + Uri.EscapeDataString(trackerId) + suffix; }
        private bool Current(int run) { return IsActive && run == generation; }
        private static long Now() { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); }

        private static bool TryFiniteFloat(JToken token, out float value)
        {
            value = 0;
            try
            {
                value = token.Value<float>();
                return CoordinateFrameMath.IsFinite(value);
            }
            catch { return false; }
        }

        private void Status(string message) { StatusChanged?.Invoke(message); }
        private void Fail(string message) { EndTracking(); Status(message); }
        internal bool BootstrapOwnsPause { get; set; }

        private void OnApplicationPause(bool paused)
        {
            if (!BootstrapOwnsPause && paused && IsActive && trackerId != null)
                Fail("Tracking paused. Tap Track this phone to resume.");
        }

        private void OnDisable() { EndTracking(); }
        private void OnDestroy() { destroying = true; EndTracking(); }

        [Serializable]
        private sealed class TrackingSessionRequest
        {
            [JsonProperty("name")]
            public string name;
        }

        [Serializable]
        private sealed class TrackingPoseRequest
        {
            [JsonProperty("frameId")]
            public string frameId;

            [JsonProperty("sequence")]
            public int sequence;

            [JsonProperty("sampledAtMs")]
            public long sampledAtMs;

            [JsonProperty("trackingState")]
            public string trackingState;

            [JsonProperty("arPosition")]
            public float[] arPosition;

            [JsonProperty("geo", NullValueHandling = NullValueHandling.Include)]
            public object geo;
        }

        [Serializable]
        private sealed class MarkerRequest
        {
            [JsonProperty("frameId")] public string frameId;
            [JsonProperty("sampledAtMs")] public long sampledAtMs;
            [JsonProperty("arMarkerMatrix")] public float[] arMarkerMatrix;
        }

        [Serializable]
        private sealed class LocalizeFrameRequest
        {
            [JsonProperty("frameId")]
            public string frameId;

            [JsonProperty("sequence")]
            public int sequence;

            [JsonProperty("sampledAtMs")]
            public long sampledAtMs;

            [JsonProperty("jpegBase64")]
            public string jpegBase64;

            [JsonProperty("width")]
            public int width;

            [JsonProperty("height")]
            public int height;

            [JsonProperty("intrinsics")]
            public float[] intrinsics;

            [JsonProperty("arCameraMatrix")]
            public float[] arCameraMatrix;

            [JsonProperty("sensorRotationDegreesCW")]
            public int sensorRotationDegreesCW;
        }
    }
}
