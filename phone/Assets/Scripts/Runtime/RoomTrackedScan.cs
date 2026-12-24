using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.XR.Management;
using Unity.XR.CoreUtils;

namespace ARPartyHorror
{
    /// <summary>Explicitly started, local-only RGB and ARCore environment-depth scan.</summary>
    public sealed class RoomTrackedScan : MonoBehaviour
    {
        public bool IsActive { get; private set; }
        public int FrameCount { get { return frames.Count; } }
        public bool CanFinish { get { return frames.Count >= 8 && MaximumBaseline() >= .4f; } }
        public event Action<string> StatusChanged;
        public event Action<bool> ActiveChanged;
        public event Action<string> Completed;

        const int MaxFrames = 64, MaxBytes = 268435456;
        const float CaptureInterval = .65f;
        readonly List<Frame> frames = new List<Frame>();
        int generation;
        bool loaderOwned, destroying, finishing;
        float nextCapture, startedAt;
        GameObject rig;
        Camera arCamera;
        ARCameraManager cameraManager;
        AROcclusionManager occlusionManager;
        ARSession session;
        XRManagerSettings xrManager;

        [Serializable] sealed class ScanDocument
        {
            public string schema = "haunt-tracked-scan/v1", units = "meters", coordinateSystem = "right-handed-y-up", cameraConvention = "opencv", source = "arcore-environment-depth";
            public float[] up = { 0, 1, 0 };
            public float[][] worldToGlb = { new float[] { 1, 0, 0, 0 }, new float[] { 0, 1, 0, 0 }, new float[] { 0, 0, 1, 0 }, new float[] { 0, 0, 0, 1 } };
            public bool physicalPhoneQualified = false;
            public List<FrameDocument> frames = new List<FrameDocument>();
        }
        [Serializable] sealed class FrameDocument
        {
            public string rgb, depth, trackingState = "tracking";
            public int width, height, depthWidth, depthHeight;
            public float[] intrinsics, depthIntrinsics, worldFromCamera;
            public double cameraTimestampSeconds, depthTimestampSeconds;
        }
        sealed class Frame
        {
            public byte[] jpeg, depth;
            public FrameDocument document;
            public Vector3 cameraPosition;
        }

        public void BeginScan()
        {
            if (IsActive) return;
            frames.Clear(); finishing = false; IsActive = true; generation++; int run = generation;
            ActiveChanged?.Invoke(true);
            StartCoroutine(Begin(run));
        }

        IEnumerator Begin(int run)
        {
            Status("Requesting camera access…");
#if UNITY_ANDROID && !UNITY_EDITOR
            if (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera))
            {
                UnityEngine.Android.Permission.RequestUserPermission(UnityEngine.Android.Permission.Camera);
                float deadline = Time.realtimeSinceStartup + 20;
                while (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera) && Time.realtimeSinceStartup < deadline && Current(run)) yield return null;
            }
            if (!Current(run)) yield break;
            if (!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Camera)) { Fail("Camera permission is required to scan the room."); yield break; }
#else
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);
            if (!Current(run)) yield break;
            if (!Application.HasUserAuthorization(UserAuthorization.WebCam)) { Fail("Camera permission is required to scan the room."); yield break; }
#endif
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
            if (!Current(run)) yield break;
            if (ARSession.state == ARSessionState.Unsupported || ARSession.state == ARSessionState.NeedsInstall) { Fail("Install or update Google Play Services for AR, then try again."); yield break; }
            if (occlusionManager == null || occlusionManager.subsystem == null || !occlusionManager.subsystem.running)
            { Fail("This device does not provide AR environment depth for room scanning."); yield break; }
            startedAt = Time.realtimeSinceStartup; nextCapture = startedAt;
            Status("Look around slowly and move sideways. Captured 0 frames; move at least 0.4 m to finish.");
        }

        void BuildRig()
        {
            rig = new GameObject("Room scan AR rig"); rig.SetActive(false); rig.transform.SetParent(transform, false);
            var offset = new GameObject("Camera offset"); offset.transform.SetParent(rig.transform, false);
            var cameraObject = new GameObject("Room scan camera"); cameraObject.transform.SetParent(offset.transform, false);
            arCamera = cameraObject.AddComponent<Camera>(); arCamera.nearClipPlane = .05f; arCamera.farClipPlane = 100;
            arCamera.clearFlags = CameraClearFlags.SolidColor; arCamera.backgroundColor = Color.black;
            cameraManager = cameraObject.AddComponent<ARCameraManager>(); cameraObject.AddComponent<ARCameraBackground>();
            cameraObject.AddComponent<UnityEngine.SpatialTracking.TrackedPoseDriver>();
            occlusionManager = cameraObject.AddComponent<AROcclusionManager>();
            occlusionManager.requestedEnvironmentDepthMode = EnvironmentDepthMode.Best;
            var origin = rig.AddComponent<XROrigin>(); origin.Origin = rig; origin.Camera = arCamera;
            origin.CameraFloorOffsetObject = offset; origin.CameraYOffset = 0; origin.RequestedTrackingOriginMode = XROrigin.TrackingOriginMode.Device;
            session = rig.AddComponent<ARSession>(); session.matchFrameRateRequested = false; rig.AddComponent<ARInputManager>();
            ARSession.stateChanged += OnTrackingStateChanged; rig.SetActive(true);
            cameraManager.frameReceived += OnCameraFrame;
        }

        void OnTrackingStateChanged(ARSessionStateChangedEventArgs args)
        { if (IsActive && frames.Count > 0 && args.state != ARSessionState.SessionTracking) Fail("Tracking was interrupted. This scan was discarded; start a new scan to avoid mixing tracking origins."); }

        void OnCameraFrame(ARCameraFrameEventArgs args)
        {
            if (!IsActive || finishing || frames.Count >= MaxFrames || Time.realtimeSinceStartup < nextCapture || ARSession.state != ARSessionState.SessionTracking) return;
            nextCapture = Time.realtimeSinceStartup + CaptureInterval;
            XRCpuImage rgb = default(XRCpuImage), depth = default(XRCpuImage);
            Texture2D texture = null;
            try
            {
                XRCameraIntrinsics intrinsics;
                if (!cameraManager.TryGetIntrinsics(out intrinsics) || !cameraManager.TryAcquireLatestCpuImage(out rgb)) return;
                if (!rgb.FormatSupported(TextureFormat.RGB24)) return;
                if (intrinsics.resolution.x != rgb.width || intrinsics.resolution.y != rgb.height) return;
                if (args.timestampNs.HasValue && Math.Abs(args.timestampNs.Value / 1e9 - rgb.timestamp) > .05) return;
                if (!occlusionManager.TryAcquireEnvironmentDepthCpuImage(out depth))
                {
                    if (Time.realtimeSinceStartup - startedAt > 12) Fail("ARCore environment depth was not available after 12 seconds. Check device depth support and retry.");
                    return;
                }
                if (Math.Abs(rgb.timestamp - depth.timestamp) > .05) return;
                if (depth.format != XRCpuImage.Format.DepthUint16 && depth.format != XRCpuImage.Format.DepthFloat32) return;
                float depthScale = Mathf.Min(1f, 640f / Mathf.Max(depth.width, depth.height));
                int dw = Mathf.Max(1, Mathf.RoundToInt(depth.width * depthScale)), dh = Mathf.Max(1, Mathf.RoundToInt(depth.height * depthScale));
                if (dw < 1 || dh < 1 || (long)dw * dh * 4 > MaxBytes) return;
                float rgbScale = Mathf.Min(1f, 960f / Mathf.Max(rgb.width, rgb.height));
                int width = Mathf.Max(1, Mathf.RoundToInt(rgb.width * rgbScale)), height = Mathf.Max(1, Mathf.RoundToInt(rgb.height * rgbScale));
                var cp = new XRCpuImage.ConversionParams { inputRect = new RectInt(0, 0, rgb.width, rgb.height), outputDimensions = new Vector2Int(width, height), outputFormat = TextureFormat.RGB24, transformation = XRCpuImage.Transformation.MirrorX };
                var pixels = new byte[rgb.GetConvertedDataSize(cp)]; var pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
                try { rgb.Convert(cp, pin.AddrOfPinnedObject(), pixels.Length); } finally { pin.Free(); }
                texture = new Texture2D(width, height, TextureFormat.RGB24, false); texture.LoadRawTextureData(pixels); texture.Apply();
                byte[] jpeg = texture.EncodeToJPG(75);
                byte[] depthBytes = ReadDepth(depth, dw, dh);
                float sx = width / (float)rgb.width, sy = height / (float)rgb.height;
                var cameraK = new[] { intrinsics.focalLength.x * sx, 0, intrinsics.principalPoint.x * sx, 0, intrinsics.focalLength.y * sy, intrinsics.principalPoint.y * sy, 0, 0, 1 };
                var depthK = new[] { cameraK[0] * dw / width, 0, cameraK[2] * dw / width, 0, cameraK[4] * dh / height, cameraK[5] * dh / height, 0, 0, 1 };
                frames.Add(new Frame { jpeg = jpeg, depth = depthBytes, cameraPosition = arCamera.transform.position,
                    document = new FrameDocument { rgb = "rgb/" + (frames.Count).ToString("D4") + ".jpg", width = width, height = height,
                        depth = "depth/" + frames.Count.ToString("D4") + ".f32", depthWidth = dw, depthHeight = dh, intrinsics = cameraK,
                        depthIntrinsics = depthK, worldFromCamera = CameraPose(arCamera.transform.localToWorldMatrix),
                        cameraTimestampSeconds = rgb.timestamp, depthTimestampSeconds = depth.timestamp } });
                Status("Captured " + frames.Count + " frames; maximum movement " + MaximumBaseline().ToString("F2") + " m.");
                if (frames.Count >= MaxFrames) { if (CanFinish) FinishScan(); else Fail("Captured 64 frames without the required 0.4 m camera movement. Start a new scan and move sideways."); }
            }
            catch (Exception) { Status("A camera or depth frame could not be read; continuing the scan."); }
            finally { if (rgb.valid) rgb.Dispose(); if (depth.valid) depth.Dispose(); if (texture != null) Destroy(texture); }
        }

        static byte[] ReadDepth(XRCpuImage image, int width, int height)
        {
            int bpp = image.format == XRCpuImage.Format.DepthUint16 ? 2 : 4;
            var plane = image.GetPlane(0); byte[] source = plane.data.ToArray();
            byte[] output = new byte[width * height * 4];
            for (int y = 0; y < height; y++) for (int x = 0; x < width; x++)
            {
                int sx = Mathf.Min(image.width - 1, x * image.width / width), sy = Mathf.Min(image.height - 1, y * image.height / height);
                int offset = sy * plane.rowStride + sx * plane.pixelStride;
                if (offset < 0 || offset + bpp > source.Length) continue;
                float meters = bpp == 2 ? BitConverter.ToUInt16(source, offset) * .001f : BitConverter.ToSingle(source, offset);
                if (float.IsNaN(meters) || float.IsInfinity(meters) || meters < .2f || meters > 8f) continue;
                byte[] bits = BitConverter.GetBytes(meters); if (!BitConverter.IsLittleEndian) Array.Reverse(bits);
                Buffer.BlockCopy(bits, 0, output, (y * width + x) * 4, 4);
            }
            return output;
        }

        public static float[] CameraPose(Matrix4x4 unityCameraToWorld)
        { return RoomLocationTracker.RowMajor(Matrix4x4.Scale(new Vector3(-1, 1, 1)) * unityCameraToWorld * Matrix4x4.Scale(new Vector3(1, -1, 1))); }

        public void FinishScan()
        {
            if (!IsActive || finishing) return;
            if (!CanFinish) { Status("Capture at least 8 frames and move the camera at least 0.4 m before finishing."); return; }
            finishing = true; if (cameraManager != null) cameraManager.frameReceived -= OnCameraFrame;
            int run = generation; StartCoroutine(WriteArchive(run));
        }

        IEnumerator WriteArchive(int run)
        {
            string scratch = Path.Combine(Application.persistentDataPath, "scans", ".work-" + Guid.NewGuid().ToString("N"));
            string archive = Path.Combine(Application.persistentDataPath, "scans", Guid.NewGuid().ToString("N") + ".scan.zip");
            var writing = WriteArchiveContents(run, scratch, archive);
            try
            {
                while (Current(run))
                {
                    bool more = false, failed = false;
                    try { more = writing.MoveNext(); }
                    catch (Exception) { failed = true; }
                    if (failed)
                    {
                        try { if (File.Exists(archive)) File.Delete(archive); } catch { }
                        Fail("The local scan archive could not be saved. Check device storage and retry.");
                        yield break;
                    }
                    if (!more) yield break;
                    yield return writing.Current;
                }
            }
            finally { (writing as IDisposable)?.Dispose(); }
        }

        IEnumerator WriteArchiveContents(int run, string scratch, string archive)
        {
            try
            {
                long bytes = 0;
                foreach (var frame in frames) bytes += frame.jpeg.Length + frame.depth.Length;
                if (bytes > MaxBytes) { Fail("This scan exceeded the local 256 MB capture limit."); yield break; }
                Directory.CreateDirectory(scratch); Directory.CreateDirectory(Path.Combine(scratch, "rgb")); Directory.CreateDirectory(Path.Combine(scratch, "depth"));
                var doc = new ScanDocument();
                for (int i = 0; i < frames.Count; i++)
                {
                    if (!Current(run)) yield break;
                    var f = frames[i]; doc.frames.Add(f.document);
                    File.WriteAllBytes(Path.Combine(scratch, f.document.rgb.Replace('/', Path.DirectorySeparatorChar)), f.jpeg);
                    File.WriteAllBytes(Path.Combine(scratch, f.document.depth.Replace('/', Path.DirectorySeparatorChar)), f.depth);
                    yield return null;
                }
                File.WriteAllText(Path.Combine(scratch, "scan.json"), JsonUtility.ToJson(doc), new UTF8Encoding(false));
                using (var zip = ZipFile.Open(archive, ZipArchiveMode.Create))
                    foreach (var file in Directory.GetFiles(scratch, "*", SearchOption.AllDirectories))
                    { string name = file.Substring(scratch.Length + 1).Replace('\\', '/'); zip.CreateEntryFromFile(file, name, System.IO.Compression.CompressionLevel.Fastest); }
                if (!Current(run)) { if (File.Exists(archive)) File.Delete(archive); yield break; }
                string completedPath = archive; EndScan(); Completed?.Invoke(completedPath);
            }
            finally { try { if (Directory.Exists(scratch)) Directory.Delete(scratch, true); } catch { } }
        }

        public void CancelScan() { if (IsActive) { EndScan(); Status("Room scan canceled."); } }
        void Update()
        { if (IsActive && !finishing && frames.Count == 0 && Time.realtimeSinceStartup - startedAt > 12 && occlusionManager != null) Status("Waiting for ARCore environment depth…"); }
        float MaximumBaseline()
        { float max = 0; for (int i = 0; i < frames.Count; i++) for (int j = i + 1; j < frames.Count; j++) max = Mathf.Max(max, Vector3.Distance(frames[i].cameraPosition, frames[j].cameraPosition)); return max; }
        bool Current(int run) { return IsActive && generation == run; }
        void Status(string value) { StatusChanged?.Invoke(value); }
        void Fail(string message) { EndScan(); Status(message); }
        void EndScan()
        {
            bool wasActive = IsActive; IsActive = false; generation++; StopAllCoroutines();
            if (cameraManager != null) cameraManager.frameReceived -= OnCameraFrame;
            ARSession.stateChanged -= OnTrackingStateChanged;
            if (session != null) session.enabled = false;
            if (rig != null) { rig.SetActive(false); Destroy(rig); }
            rig = null; cameraManager = null; occlusionManager = null; arCamera = null; session = null;
            if (loaderOwned && xrManager != null) { xrManager.StopSubsystems(); xrManager.DeinitializeLoader(); }
            loaderOwned = false; xrManager = null; finishing = false;
            if (wasActive) ActiveChanged?.Invoke(false);
        }
        void OnApplicationPause(bool paused) { if (paused && IsActive) Fail("The app was paused. This scan was discarded; start a new scan to avoid mixing tracking origins."); }
        void OnDestroy() { destroying = true; EndScan(); }
    }
}
