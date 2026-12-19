using System;
using System.Collections;
using Unity.Collections;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Spatial
{
    public enum PreHauntSweepState
    {
        Idle = 0,
        Preparing = 1,
        Sweeping = 2,
        ReadyToFinish = 3,
        Completed = 4,
        Aborted = 5,
        Incomplete = 6
    }

    [Flags]
    public enum SweepWarningFlags
    {
        None = 0,
        MovingTooFast = 1 << 0,
        RotatingTooFast = 1 << 1,
        NotMovingEnough = 1 << 2,
        AimOffChestHeight = 1 << 3,
        TooDark = 1 << 4,
        TooBright = 1 << 5,
        LowTextureBlankWall = 1 << 6,
        MirrorOrGlareSuspected = 1 << 7,
        InsufficientCoverage = 1 << 8
    }

    [Serializable]
    public struct GrayscaleFrameMetrics
    {
        public float MeanLuma;
        public float MeanGradient;
        public float TexturedCellFraction;
        public float SpecularHighlightFraction;
        public float DarkClipFraction;
        public SweepWarningFlags ImageWarnings;
    }

    [Serializable]
    public struct PreHauntSweepTelemetry
    {
        public PreHauntSweepState State;
        public float ElapsedSeconds;
        public float TargetDurationSeconds;
        public float MaxDurationSeconds;
        public float LinearSpeedMetersPerSec;
        public float AngularSpeedDegPerSec;
        public float CameraPitchDegrees;
        public float BaselineSpanMeters;
        public float PathDistanceMeters;
        public int CoveredYawSectors;
        public int TotalYawSectors;
        public int AcceptedFrames;
        public float CoverageProgress;
        public GrayscaleFrameMetrics LastImageMetrics;
        public SweepWarningFlags ActiveWarnings;
        public string GuidanceMessage;
    }

    /// <summary>
    /// Guided 30-60 second Pre-Haunt Sweep UI and state coach.
    /// Monitors chest-height sweep speed, camera tilt, grayscale brightness/texture richness,
    /// blank-wall/mirror heuristics, and yaw + baseline room coverage progress.
    /// </summary>
    public sealed class PreHauntSweepCoach : MonoBehaviour
    {
        public const int YawSectorCount = 12;

        [Header("Duration Window (Seconds)")]
        [Range(20f, 45f)] public float MinSweepDurationSeconds = 30f;
        [Range(30f, 60f)] public float TargetSweepDurationSeconds = 45f;
        [Range(45f, 90f)] public float MaxSweepDurationSeconds = 60f;

        [Header("Chest-Height Motion Thresholds")]
        public float MaxLinearSpeedMetersPerSec = 0.75f;
        public float MaxAngularSpeedDegPerSec = 55f;
        public float MinActiveSpeedMetersPerSec = 0.04f;
        public float MinActiveAngularSpeedDegPerSec = 3.5f;
        public float StagnationWarningSeconds = 5.0f;
        public float MaxPitchDeviationDegrees = 40f;
        public float MaxHeightExcursionMeters = 0.55f;

        [Header("Luma & Texture Heuristics")]
        public float MinMeanLuma = 35f;
        public float MaxMeanLuma = 230f;
        public float MinMeanGradient = 7.5f;
        public float MinTexturedCellFraction = 0.25f;
        public float MaxSpecularHighlightFraction = 0.12f;

        [Header("Coverage Targets")]
        public int MinYawSectorsForReady = 8;
        public float TargetBaselineMeters = 1.5f;
        public float MinBaselineForReadyMeters = 1.0f;

        [Header("Optional Scene / HUD Bindings")]
        public Camera TrackedCamera;
        public ARCameraManager CameraManager;
        public RoomLocationTracker LocationTracker;
        public float SweepImageSampleIntervalSeconds = 0.5f;
        public Text StatusLabel;
        public Text WarningLabel;
        public Text TimerLabel;
        public Slider CoverageSlider;

        public event Action<PreHauntSweepState> StateChanged;
        public event Action<PreHauntSweepTelemetry> TelemetryUpdated;
        public event Action<SweepWarningFlags, string> WarningChanged;

        public PreHauntSweepState State { get; private set; } = PreHauntSweepState.Idle;
        public PreHauntSweepTelemetry LatestTelemetry { get; private set; }

        private readonly bool[] coveredSectors = new bool[YawSectorCount];
        private int coveredSectorCount;
        private float sweepStartTime;
        private float lastPoseSampleTime;
        private float lastMeaningfulMotionTime;
        private bool hasInitialPose;
        private Vector3 initialPosition;
        private Vector3 lastPosition;
        private Quaternion lastRotation = Quaternion.identity;
        private float minX, maxX, minZ, maxZ;
        private float pathDistanceMeters;
        private int acceptedFrames;
        private GrayscaleFrameMetrics lastImageMetrics;
        private SweepWarningFlags lastWarnings;
        private bool subscribedToTracker;
        private bool subscribedToCameraManager;
        private bool cameraSampleInFlight;
        private float lastImageSampleTime = -999f;

        public void SetLocationTracker(RoomLocationTracker tracker)
        {
            if (ReferenceEquals(LocationTracker, tracker))
            {
                if (isActiveAndEnabled) BindTracker(true);
                return;
            }
            BindTracker(false);
            LocationTracker = tracker;
            if (isActiveAndEnabled) BindTracker(true);
            if (tracker != null && tracker.TrackedCamera != null)
            {
                SetCamera(tracker.TrackedCamera);
            }
        }

        public void SetCamera(Camera cam)
        {
            TrackedCamera = cam;
            ARCameraManager nextManager = cam != null ? cam.GetComponent<ARCameraManager>() : null;
            if (!ReferenceEquals(CameraManager, nextManager))
            {
                BindCameraManager(false);
                CameraManager = nextManager;
                if (isActiveAndEnabled) BindCameraManager(true);
            }
            else if (CameraManager == null)
            {
                subscribedToCameraManager = false;
            }
        }

        private void OnEnable()
        {
            BindTracker(true);
            BindCameraManager(true);
        }

        private void OnDisable()
        {
            BindTracker(false);
            BindCameraManager(false);
            cameraSampleInFlight = false;
        }

        private void OnDestroy()
        {
            BindTracker(false);
            BindCameraManager(false);
        }

        private void Update()
        {
            if (State != PreHauntSweepState.Sweeping && State != PreHauntSweepState.ReadyToFinish)
            {
                return;
            }

            Camera cam = TrackedCamera != null ? TrackedCamera : Camera.main;
            if (cam != null)
            {
                EvaluatePose(cam.transform.position, cam.transform.rotation, Time.unscaledTime);
            }
        }

        public void BeginSweep(Camera cameraOverride = null, RoomLocationTracker trackerOverride = null, float? startTimeSeconds = null)
        {
            if (cameraOverride != null) SetCamera(cameraOverride);
            if (trackerOverride != null)
            {
                SetLocationTracker(trackerOverride);
            }
            else
            {
                BindTracker(true);
            }
            if (CameraManager == null)
            {
                Camera cam = TrackedCamera != null ? TrackedCamera : (LocationTracker != null ? LocationTracker.TrackedCamera : Camera.main);
                if (cam != null) SetCamera(cam);
            }
            BindCameraManager(true);

            Array.Clear(coveredSectors, 0, coveredSectors.Length);
            coveredSectorCount = 0;
            hasInitialPose = false;
            pathDistanceMeters = 0f;
            acceptedFrames = 0;
            lastImageMetrics = default(GrayscaleFrameMetrics);
            lastWarnings = SweepWarningFlags.None;
            lastImageSampleTime = -999f;
            cameraSampleInFlight = false;

            float now = startTimeSeconds ?? Time.unscaledTime;
            sweepStartTime = now;
            lastPoseSampleTime = now;
            lastMeaningfulMotionTime = now;

            SetState(PreHauntSweepState.Sweeping);
            EmitTelemetry(now, 0f, 0f, 0f, SweepWarningFlags.None, "Hold phone at chest height and sweep slowly around the room (30-60s).");
        }

        public void FinishSweep()
        {
            if (State == PreHauntSweepState.Sweeping || State == PreHauntSweepState.ReadyToFinish)
            {
                SetState(PreHauntSweepState.Completed);
                EmitTelemetry(
                    lastPoseSampleTime,
                    LatestTelemetry.LinearSpeedMetersPerSec,
                    LatestTelemetry.AngularSpeedDegPerSec,
                    LatestTelemetry.CameraPitchDegrees,
                    SweepWarningFlags.None,
                    "Pre-Haunt Sweep complete. Ready for reconstruction or landmark review.");
            }
        }

        public void AbortSweep(string reason = "Sweep cancelled.")
        {
            if (State == PreHauntSweepState.Idle || State == PreHauntSweepState.Completed) return;
            SetState(PreHauntSweepState.Aborted);
            EmitTelemetry(lastPoseSampleTime, 0f, 0f, 0f, SweepWarningFlags.None, reason);
        }

        /// <summary>
        /// Evaluates camera motion, chest-height pitch/excursion, and room coverage for a pose sample.
        /// Public so it can be driven both from Update() and deterministic tests.
        /// </summary>
        public PreHauntSweepTelemetry EvaluatePose(Vector3 worldPosition, Quaternion worldRotation, float unscaledTimeSeconds)
        {
            if (State != PreHauntSweepState.Sweeping && State != PreHauntSweepState.ReadyToFinish)
            {
                return LatestTelemetry;
            }

            if (!hasInitialPose)
            {
                hasInitialPose = true;
                initialPosition = lastPosition = worldPosition;
                lastRotation = worldRotation;
                minX = maxX = worldPosition.x;
                minZ = maxZ = worldPosition.z;
                lastPoseSampleTime = unscaledTimeSeconds;
                lastMeaningfulMotionTime = unscaledTimeSeconds;
            }

            float dt = Mathf.Max(0.001f, unscaledTimeSeconds - lastPoseSampleTime);
            float stepDist = Vector3.Distance(lastPosition, worldPosition);
            float linearSpeed = stepDist / dt;
            float angleDeg = Quaternion.Angle(lastRotation, worldRotation);
            float angularSpeed = angleDeg / dt;

            Vector3 forward = worldRotation * Vector3.forward;
            float pitchDeg = Mathf.Asin(Mathf.Clamp(forward.y, -1f, 1f)) * Mathf.Rad2Deg;
            float heightDelta = Mathf.Abs(worldPosition.y - initialPosition.y);

            if (linearSpeed >= MinActiveSpeedMetersPerSec || angularSpeed >= MinActiveAngularSpeedDegPerSec)
            {
                lastMeaningfulMotionTime = unscaledTimeSeconds;
            }

            pathDistanceMeters += stepDist;
            if (worldPosition.x < minX) minX = worldPosition.x;
            if (worldPosition.x > maxX) maxX = worldPosition.x;
            if (worldPosition.z < minZ) minZ = worldPosition.z;
            if (worldPosition.z > maxZ) maxZ = worldPosition.z;

            lastPosition = worldPosition;
            lastRotation = worldRotation;
            lastPoseSampleTime = unscaledTimeSeconds;

            SweepWarningFlags motionWarnings = SweepWarningFlags.None;
            if (linearSpeed > MaxLinearSpeedMetersPerSec) motionWarnings |= SweepWarningFlags.MovingTooFast;
            if (angularSpeed > MaxAngularSpeedDegPerSec) motionWarnings |= SweepWarningFlags.RotatingTooFast;
            if (unscaledTimeSeconds - lastMeaningfulMotionTime > StagnationWarningSeconds) motionWarnings |= SweepWarningFlags.NotMovingEnough;
            if (Mathf.Abs(pitchDeg) > MaxPitchDeviationDegrees || heightDelta > MaxHeightExcursionMeters) motionWarnings |= SweepWarningFlags.AimOffChestHeight;

            SweepWarningFlags combinedWarnings = motionWarnings | lastImageMetrics.ImageWarnings;

            // Count yaw sector coverage only when frame quality & motion are usable.
            bool qualityUsable =
                (combinedWarnings & (SweepWarningFlags.MovingTooFast |
                                     SweepWarningFlags.RotatingTooFast |
                                     SweepWarningFlags.AimOffChestHeight |
                                     SweepWarningFlags.TooDark |
                                     SweepWarningFlags.LowTextureBlankWall)) == SweepWarningFlags.None;

            if (qualityUsable)
            {
                float yaw = Mathf.Atan2(forward.x, forward.z) * Mathf.Rad2Deg;
                if (yaw < 0f) yaw += 360f;
                int sector = Mathf.Clamp(Mathf.FloorToInt((yaw / 360f) * YawSectorCount), 0, YawSectorCount - 1);
                if (!coveredSectors[sector])
                {
                    coveredSectors[sector] = true;
                    coveredSectorCount++;
                }
                acceptedFrames++;
            }

            float elapsed = Mathf.Max(0f, unscaledTimeSeconds - sweepStartTime);
            float baseline = CurrentBaselineMeters();
            bool coverageSufficient =
                coveredSectorCount >= MinYawSectorsForReady &&
                baseline >= MinBaselineForReadyMeters;

            if (elapsed >= MaxSweepDurationSeconds)
            {
                if (coverageSufficient)
                {
                    SetState(PreHauntSweepState.Completed);
                }
                else
                {
                    combinedWarnings |= SweepWarningFlags.InsufficientCoverage;
                    SetState(PreHauntSweepState.Incomplete);
                }
            }
            else if (State == PreHauntSweepState.Sweeping &&
                     elapsed >= MinSweepDurationSeconds &&
                     coverageSufficient)
            {
                SetState(PreHauntSweepState.ReadyToFinish);
            }

            string guidance = BuildGuidanceMessage(combinedWarnings, elapsed, baseline);
            return EmitTelemetry(unscaledTimeSeconds, linearSpeed, angularSpeed, pitchDeg, combinedWarnings, guidance);
        }

        /// <summary>
        /// Ingests a grayscale R8 Y-plane frame from ARCore / RoomLocationTracker to compute
        /// brightness, blank-wall texture richness, and mirror/glare heuristics.
        /// </summary>
        public GrayscaleFrameMetrics IngestGrayscaleFrame(byte[] lumaBytes, int width, int height)
        {
            lastImageMetrics = AnalyzeGrayscaleFrame(
                lumaBytes,
                width,
                height,
                MinMeanLuma,
                MaxMeanLuma,
                MinMeanGradient,
                MinTexturedCellFraction,
                MaxSpecularHighlightFraction);
            lastImageSampleTime = Time.unscaledTime;
            return lastImageMetrics;
        }

        /// <summary>
        /// Pure, allocation-free heuristic analyzer on an 8-bit grayscale Y-plane buffer.
        /// Evaluates mean luma, 4x4 grid edge-gradient texture richness, and mirror/glare spikes.
        /// </summary>
        public static GrayscaleFrameMetrics AnalyzeGrayscaleFrame(
            byte[] lumaBytes,
            int width,
            int height,
            float minMeanLuma = 35f,
            float maxMeanLuma = 230f,
            float minMeanGradient = 7.5f,
            float minTexturedCellFraction = 0.25f,
            float maxSpecularHighlightFraction = 0.12f)
        {
            var metrics = default(GrayscaleFrameMetrics);
            if (lumaBytes == null || width < 8 || height < 8 || lumaBytes.Length < width * height)
            {
                metrics.ImageWarnings = SweepWarningFlags.LowTextureBlankWall;
                return metrics;
            }

            int stride = Mathf.Max(1, Mathf.Min(width, height) / 64);
            long lumaSum = 0;
            long gradSum = 0;
            int sampleCount = 0;
            int darkCount = 0;
            int brightSpecularCount = 0;

            // 4x4 spatial cell texture distribution catches blank walls filling most of the frame.
            const int Grid = 4;
            int[] cellGradSum = new int[Grid * Grid];
            int[] cellSamples = new int[Grid * Grid];

            for (int y = 0; y < height - stride; y += stride)
            {
                int rowOffset = y * width;
                int nextRowOffset = (y + stride) * width;
                int cy = Mathf.Min(Grid - 1, (y * Grid) / height);

                for (int x = 0; x < width - stride; x += stride)
                {
                    int p = lumaBytes[rowOffset + x];
                    int px = lumaBytes[rowOffset + x + stride];
                    int py = lumaBytes[nextRowOffset + x];

                    int grad = (Mathf.Abs(px - p) + Mathf.Abs(py - p)) >> 1;
                    lumaSum += p;
                    gradSum += grad;
                    sampleCount++;

                    if (p <= 18) darkCount++;
                    if (p >= 245) brightSpecularCount++;

                    int cx = Mathf.Min(Grid - 1, (x * Grid) / width);
                    int cellIdx = cy * Grid + cx;
                    cellGradSum[cellIdx] += grad;
                    cellSamples[cellIdx]++;
                }
            }

            if (sampleCount == 0)
            {
                metrics.ImageWarnings = SweepWarningFlags.LowTextureBlankWall;
                return metrics;
            }

            float meanLuma = lumaSum / (float)sampleCount;
            float meanGrad = gradSum / (float)sampleCount;
            float darkFraction = darkCount / (float)sampleCount;
            float specularFraction = brightSpecularCount / (float)sampleCount;

            int texturedCells = 0;
            int activeCells = 0;
            for (int i = 0; i < Grid * Grid; i++)
            {
                if (cellSamples[i] == 0) continue;
                activeCells++;
                float cellMeanGrad = cellGradSum[i] / (float)cellSamples[i];
                if (cellMeanGrad >= minMeanGradient)
                {
                    texturedCells++;
                }
            }
            float texturedFraction = activeCells > 0 ? texturedCells / (float)activeCells : 0f;

            SweepWarningFlags warnings = SweepWarningFlags.None;
            if (meanLuma < minMeanLuma || darkFraction > 0.65f)
            {
                warnings |= SweepWarningFlags.TooDark;
            }
            if (meanLuma > maxMeanLuma)
            {
                warnings |= SweepWarningFlags.TooBright;
            }
            if (meanGrad < minMeanGradient || texturedFraction < minTexturedCellFraction)
            {
                warnings |= SweepWarningFlags.LowTextureBlankWall;
            }
            // Localized bright highlight inside a non-overexposed room strongly suggests a mirror, window glare, or lamp reflection.
            if (specularFraction > maxSpecularHighlightFraction ||
                (specularFraction > 0.06f && meanLuma < 175f))
            {
                warnings |= SweepWarningFlags.MirrorOrGlareSuspected;
            }

            metrics.MeanLuma = meanLuma;
            metrics.MeanGradient = meanGrad;
            metrics.TexturedCellFraction = texturedFraction;
            metrics.SpecularHighlightFraction = specularFraction;
            metrics.DarkClipFraction = darkFraction;
            metrics.ImageWarnings = warnings;
            return metrics;
        }

        private void HandleTrackerGrayscaleFrame(byte[] luma, int width, int height, float timestamp)
        {
            if (State == PreHauntSweepState.Sweeping || State == PreHauntSweepState.ReadyToFinish)
            {
                IngestGrayscaleFrame(luma, width, height);
            }
        }

        private void HandleCameraFrame(ARCameraFrameEventArgs args)
        {
            if (State != PreHauntSweepState.Sweeping && State != PreHauntSweepState.ReadyToFinish) return;
            if (CameraManager == null || cameraSampleInFlight) return;
            float interval = Mathf.Max(0.15f, SweepImageSampleIntervalSeconds);
            if (Time.unscaledTime - lastImageSampleTime < interval) return;

            XRCpuImage image;
            if (!CameraManager.TryAcquireLatestCpuImage(out image)) return;
            try
            {
                float scale = Mathf.Min(1f, 160f / Mathf.Max(1, Mathf.Max(image.width, image.height)));
                int w = Mathf.Clamp(Mathf.RoundToInt(image.width * scale), 32, 160);
                int h = Mathf.Clamp(Mathf.RoundToInt(image.height * scale), 32, 160);
                var convParams = new XRCpuImage.ConversionParams
                {
                    inputRect = new RectInt(0, 0, image.width, image.height),
                    outputDimensions = new Vector2Int(w, h),
                    outputFormat = TextureFormat.R8,
                    transformation = XRCpuImage.Transformation.MirrorX
                };
                XRCpuImage.AsyncConversion conversion = image.ConvertAsync(convParams);
                cameraSampleInFlight = true;
                StartCoroutine(CompleteSweepGrayscaleSample(conversion, w, h));
            }
            catch (Exception)
            {
                cameraSampleInFlight = false;
            }
            finally
            {
                image.Dispose();
            }
        }

        private IEnumerator CompleteSweepGrayscaleSample(XRCpuImage.AsyncConversion conversion, int width, int height)
        {
            try
            {
                while (!conversion.status.IsDone())
                {
                    yield return null;
                }
                if (conversion.status == XRCpuImage.AsyncConversionStatus.Ready &&
                    (State == PreHauntSweepState.Sweeping || State == PreHauntSweepState.ReadyToFinish))
                {
                    NativeArray<byte> data = conversion.GetData<byte>();
                    if (data.IsCreated && data.Length >= width * height)
                    {
                        IngestGrayscaleFrame(data.ToArray(), width, height);
                    }
                }
            }
            finally
            {
                conversion.Dispose();
                cameraSampleInFlight = false;
            }
        }

        private void BindTracker(bool subscribe)
        {
            if (LocationTracker == null) return;
            if (subscribe && !subscribedToTracker)
            {
                LocationTracker.GrayscaleFrameSampled += HandleTrackerGrayscaleFrame;
                subscribedToTracker = true;
            }
            else if (!subscribe && subscribedToTracker)
            {
                LocationTracker.GrayscaleFrameSampled -= HandleTrackerGrayscaleFrame;
                subscribedToTracker = false;
            }
        }

        private void BindCameraManager(bool subscribe)
        {
            if (CameraManager == null)
            {
                subscribedToCameraManager = false;
                return;
            }
            if (subscribe && !subscribedToCameraManager)
            {
                CameraManager.frameReceived += HandleCameraFrame;
                subscribedToCameraManager = true;
            }
            else if (!subscribe && subscribedToCameraManager)
            {
                CameraManager.frameReceived -= HandleCameraFrame;
                subscribedToCameraManager = false;
            }
        }

        private float CurrentBaselineMeters()
        {
            if (!hasInitialPose) return 0f;
            float dx = maxX - minX;
            float dz = maxZ - minZ;
            return Mathf.Sqrt(dx * dx + dz * dz);
        }

        private string BuildGuidanceMessage(SweepWarningFlags warnings, float elapsed, float baseline)
        {
            if (State == PreHauntSweepState.Completed)
                return "Sweep complete. Review landmarks to lock your haunt room.";
            if (State == PreHauntSweepState.Incomplete)
                return $"Sweep timed out with insufficient coverage ({coveredSectorCount}/{MinYawSectorsForReady} sectors, {baseline:0.0}m/{MinBaselineForReadyMeters:0.0}m baseline). Retry sweep.";
            if ((warnings & SweepWarningFlags.TooDark) != 0)
                return "Room is too dark to map. Turn on a light during Pre-Haunt Sweep.";
            if ((warnings & SweepWarningFlags.MirrorOrGlareSuspected) != 0)
                return "Mirror or bright glare detected — angle away from mirrors and bare bulbs.";
            if ((warnings & SweepWarningFlags.TooBright) != 0)
                return "Image overexposed — avoid pointing directly at bright windows or lamps.";
            if ((warnings & SweepWarningFlags.MovingTooFast) != 0 || (warnings & SweepWarningFlags.RotatingTooFast) != 0)
                return "Slow down — walk and pan smoothly at chest height.";
            if ((warnings & SweepWarningFlags.AimOffChestHeight) != 0)
                return "Hold phone level at chest height facing the room walls and furniture.";
            if ((warnings & SweepWarningFlags.LowTextureBlankWall) != 0)
                return "Blank wall detected — include doorways, furniture, or room corners.";
            if ((warnings & SweepWarningFlags.NotMovingEnough) != 0)
                return "Take a few slow steps sideways while sweeping across the room.";
            if (State == PreHauntSweepState.ReadyToFinish)
                return "Great coverage! You can finish now or keep sweeping up to 60s.";
            if (baseline < MinBaselineForReadyMeters)
                return $"Walk slowly sideways ({baseline:0.0}m / {MinBaselineForReadyMeters:0.0}m) while panning.";
            return $"Keep sweeping slowly ({coveredSectorCount}/{YawSectorCount} sectors, {elapsed:0}s / {MinSweepDurationSeconds:0}s min).";
        }

        private PreHauntSweepTelemetry EmitTelemetry(
            float currentTimeSeconds,
            float linearSpeed,
            float angularSpeed,
            float pitchDeg,
            SweepWarningFlags warnings,
            string guidance)
        {
            float elapsed = State == PreHauntSweepState.Idle ? 0f : Mathf.Max(0f, currentTimeSeconds - sweepStartTime);
            float baseline = CurrentBaselineMeters();

            float sectorFrac = coveredSectorCount / (float)YawSectorCount;
            float baselineFrac = Mathf.Clamp01(baseline / Mathf.Max(0.25f, TargetBaselineMeters));
            float durationFrac = Mathf.Clamp01(elapsed / Mathf.Max(1f, MinSweepDurationSeconds));
            float progress = State == PreHauntSweepState.Completed
                ? 1f
                : Mathf.Clamp01(0.50f * sectorFrac + 0.25f * baselineFrac + 0.25f * durationFrac);

            var telemetry = new PreHauntSweepTelemetry
            {
                State = State,
                ElapsedSeconds = elapsed,
                TargetDurationSeconds = TargetSweepDurationSeconds,
                MaxDurationSeconds = MaxSweepDurationSeconds,
                LinearSpeedMetersPerSec = linearSpeed,
                AngularSpeedDegPerSec = angularSpeed,
                CameraPitchDegrees = pitchDeg,
                BaselineSpanMeters = baseline,
                PathDistanceMeters = pathDistanceMeters,
                CoveredYawSectors = coveredSectorCount,
                TotalYawSectors = YawSectorCount,
                AcceptedFrames = acceptedFrames,
                CoverageProgress = progress,
                LastImageMetrics = lastImageMetrics,
                ActiveWarnings = warnings,
                GuidanceMessage = guidance
            };

            LatestTelemetry = telemetry;
            UpdateHud(telemetry);

            if (warnings != lastWarnings)
            {
                lastWarnings = warnings;
                WarningChanged?.Invoke(warnings, guidance);
            }
            TelemetryUpdated?.Invoke(telemetry);
            return telemetry;
        }

        private void UpdateHud(PreHauntSweepTelemetry t)
        {
            if (StatusLabel != null)
            {
                StatusLabel.text = $"{t.State} | {Mathf.RoundToInt(t.CoverageProgress * 100f)}% coverage ({t.CoveredYawSectors}/{t.TotalYawSectors})";
            }
            if (WarningLabel != null)
            {
                WarningLabel.text = t.GuidanceMessage;
            }
            if (TimerLabel != null)
            {
                TimerLabel.text = $"{t.ElapsedSeconds:0}s / {t.MaxDurationSeconds:0}s";
            }
            if (CoverageSlider != null)
            {
                CoverageSlider.value = t.CoverageProgress;
            }
        }

        private void SetState(PreHauntSweepState next)
        {
            if (State == next) return;
            State = next;
            StateChanged?.Invoke(next);
        }
    }
}
