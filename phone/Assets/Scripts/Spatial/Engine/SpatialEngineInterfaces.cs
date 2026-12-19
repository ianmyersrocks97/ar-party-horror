using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Spatial.Engine
{
    /// <summary>
    /// High-level spatial tracking state exposed across the reusable HIVE / HexGenieOS
    /// spatial engine boundary. Contains zero game-specific rules.
    /// </summary>
    public enum SpatialTrackingState
    {
        Unlocalized = 0,
        Localizing = 1,
        Locked = 2,
        Degraded = 3,
        Lost = 4
    }

    /// <summary>
    /// Hysteresis confidence state produced by <see cref="ISpatialConfidenceGate"/>.
    /// </summary>
    public enum SpatialConfidenceState
    {
        Unlocalized = 0,
        Locked = 1,
        Degraded = 2,
        Lost = 3
    }

    /// <summary>
    /// Immutable telemetry snapshot from a visual room localizer update.
    /// </summary>
    [Serializable]
    public struct RoomLocalizationTelemetry
    {
        public bool IsLocalized;
        public string FrameId;
        public bool HasRawFeatureMetrics;
        public int Inliers;
        public double MedianReprojectionPixels;
        public double Confidence;
        public double PoseTimestampSkewMs;
        public int SensorRotationDegreesCW;
        public double TimestampSeconds;
        public RoomFrameConvention Convention;
        public string StatusMessage;
    }

    /// <summary>
    /// Immutable room-frame camera pose sample in canonical metric RoomPackage v2 coordinates
    /// (right-handed, +X right, +Y up, -Z forward, meters).
    /// </summary>
    [Serializable]
    public struct RoomPoseSample
    {
        public string FrameId;
        public Vector3 Position;
        public Quaternion Rotation;
        public float Confidence;
        public SpatialTrackingState TrackingState;
        public double SampledAtSeconds;
    }

    /// <summary>
    /// Result returned by <see cref="IRoomPackageStore.FetchPackageAsync"/>.
    /// </summary>
    public sealed class RoomPackageFetchResult
    {
        public bool Success { get; }
        public RoomPackageV2 Package { get; }
        public bool FromCache { get; }
        public string ETag { get; }
        public string Error { get; }

        public RoomPackageFetchResult(
            bool success,
            RoomPackageV2 package,
            bool fromCache = false,
            string etag = null,
            string error = null)
        {
            Success = success;
            Package = package;
            FromCache = fromCache;
            ETag = etag;
            Error = error;
        }
    }

    /// <summary>
    /// Reusable visual room localizer contract (HIVE / HexGenieOS spatial engine boundary).
    /// Implementations own sensor capture and alignment solving without coupling to any gameplay layer.
    /// </summary>
    public interface IRoomLocalizer
    {
        bool IsActive { get; }
        bool IsLocalized { get; }
        string ActiveFrameId { get; }
        RoomLocalizationTelemetry LastTelemetry { get; }

        event Action<RoomLocalizationTelemetry> LocalizationUpdated;
        event Action<string> StatusChanged;

        void StartLocalization(
            Action<RoomLocalizationTelemetry> onLocalized = null,
            Action<string> onError = null);

        void StopLocalization();
        void ResetLocalization();
    }

    /// <summary>
    /// Reusable room-frame pose provider contract (HIVE / HexGenieOS spatial engine boundary).
    /// Emits canonical metric room-frame poses alongside tracking confidence and state.
    /// </summary>
    public interface ISpatialPoseSource
    {
        string ActiveFrameId { get; }
        SpatialTrackingState TrackingState { get; }
        float Confidence { get; }
        double LastSampleTimestampSeconds { get; }

        bool TryGetRoomPose(
            out Vector3 position,
            out Quaternion rotation,
            out float confidence,
            out SpatialTrackingState trackingState);

        bool TryGetPoseSample(out RoomPoseSample sample);
    }

    /// <summary>
    /// Reusable RoomPackage v2 fetch/cache/validation store keyed by (roomId, mapRevision).
    /// </summary>
    public interface IRoomPackageStore
    {
        bool TryGetCached(string roomId, int mapRevision, out RoomPackageV2 package);
        bool TryGetLatestCached(string roomId, out RoomPackageV2 package);

        bool TryStoreAndValidate(
            string rawJson,
            out RoomPackageV2 package,
            out IReadOnlyList<string> errors,
            string etag = null);

        void FetchPackageAsync(
            string roomId,
            int? expectedMapRevision,
            Action<RoomPackageFetchResult> onCompleted);

        void Invalidate(string roomId, int? mapRevision = null);
        void Clear();
    }

    /// <summary>
    /// Pure-C# configuration for <see cref="SpatialConfidenceGate"/>.
    /// Defaults align with visual PnP relocalization thresholds (>= 20 inliers, <= 2.5 px median reprojection)
    /// and 3.0 s pose freshness with anti-cheat tracking-loss immunity delay.
    /// </summary>
    [Serializable]
    public sealed class SpatialConfidenceGateConfig
    {
        /// <summary>Minimum PnP inliers required to acquire or re-acquire Locked state.</summary>
        public int MinLockInliers = 20;

        /// <summary>Lower hysteresis inlier threshold to remain Locked once acquired.</summary>
        public int MinMaintainInliers = 14;

        /// <summary>Maximum median reprojection error (px) to acquire or re-acquire Locked state.</summary>
        public double MaxLockReprojectionPixels = 2.5;

        /// <summary>Upper hysteresis reprojection error (px) to remain Locked once acquired.</summary>
        public double MaxMaintainReprojectionPixels = 3.5;

        /// <summary>Minimum normalized confidence [0, 1] required to acquire Locked state.</summary>
        public double MinLockConfidence = 0.35;

        /// <summary>Lower hysteresis confidence [0, 1] to remain Locked once acquired.</summary>
        public double MinMaintainConfidence = 0.20;

        /// <summary>Consecutive lock-quality observations required to enter or recover to Locked.</summary>
        public int ConsecutiveGoodFramesToLock = 2;

        /// <summary>Consecutive below-maintain observations required to transition Locked -> Degraded.</summary>
        public int ConsecutiveBadFramesToDegrade = 2;

        /// <summary>Consecutive below-maintain observations required to transition to Lost.</summary>
        public int ConsecutiveBadFramesToLose = 4;

        /// <summary>Pose age (seconds) after which a Locked pose transitions to Degraded.</summary>
        public double DegradedPoseAgeSeconds = 1.5;

        /// <summary>Maximum pose age (seconds) after which tracking expires into Lost.</summary>
        public double MaxPoseAgeSeconds = 3.0;

        /// <summary>
        /// Continuous Lost duration (seconds) required before anti-cheat tracking-loss immunity becomes eligible.
        /// Prevents instant immunity from brief camera occlusion flickers (aligned with TRACKING_IMMUNITY_DELAY_MS = 2500).
        /// </summary>
        public double ImmunityDelaySeconds = 2.5;

        public SpatialConfidenceGateConfig CloneValidated()
        {
            int minLockInliers = Math.Max(1, MinLockInliers);
            int minMaintainInliers = Math.Max(1, Math.Min(MinMaintainInliers, minLockInliers));

            double maxLockReproj = IsFinitePositive(MaxLockReprojectionPixels) ? MaxLockReprojectionPixels : 2.5;
            double maxMaintainReproj = IsFinitePositive(MaxMaintainReprojectionPixels)
                ? Math.Max(MaxMaintainReprojectionPixels, maxLockReproj)
                : Math.Max(3.5, maxLockReproj);

            double minLockConf = Clamp01(IsFinite(MinLockConfidence) ? MinLockConfidence : 0.35);
            double minMaintainConf = Clamp01(IsFinite(MinMaintainConfidence) ? Math.Min(MinMaintainConfidence, minLockConf) : Math.Min(0.20, minLockConf));

            int goodToLock = Math.Max(1, ConsecutiveGoodFramesToLock);
            int badToDegrade = Math.Max(1, ConsecutiveBadFramesToDegrade);
            int badToLose = Math.Max(badToDegrade, ConsecutiveBadFramesToLose);

            double maxAge = IsFinitePositive(MaxPoseAgeSeconds) ? MaxPoseAgeSeconds : 3.0;
            double degradedAge = IsFinitePositive(DegradedPoseAgeSeconds)
                ? Math.Min(DegradedPoseAgeSeconds, maxAge)
                : Math.Min(1.5, maxAge);

            double immunityDelay = IsFinite(ImmunityDelaySeconds) && ImmunityDelaySeconds >= 0.0
                ? ImmunityDelaySeconds
                : 2.5;

            return new SpatialConfidenceGateConfig
            {
                MinLockInliers = minLockInliers,
                MinMaintainInliers = minMaintainInliers,
                MaxLockReprojectionPixels = maxLockReproj,
                MaxMaintainReprojectionPixels = maxMaintainReproj,
                MinLockConfidence = minLockConf,
                MinMaintainConfidence = minMaintainConf,
                ConsecutiveGoodFramesToLock = goodToLock,
                ConsecutiveBadFramesToDegrade = badToDegrade,
                ConsecutiveBadFramesToLose = badToLose,
                DegradedPoseAgeSeconds = degradedAge,
                MaxPoseAgeSeconds = maxAge,
                ImmunityDelaySeconds = immunityDelay
            };
        }

        private static bool IsFinite(double v) => !double.IsNaN(v) && !double.IsInfinity(v);
        private static bool IsFinitePositive(double v) => IsFinite(v) && v > 0.0;
        private static double Clamp01(double v) => v < 0.0 ? 0.0 : (v > 1.0 ? 1.0 : v);
    }

    /// <summary>
    /// Pure-C# observation fed into <see cref="ISpatialConfidenceGate.EvaluateObservation"/>.
    /// Set <see cref="Confidence"/> to a negative value (default -1) to derive confidence automatically
    /// from <see cref="Inliers"/> and <see cref="MedianReprojectionPixels"/>.
    /// </summary>
    [Serializable]
    public struct SpatialObservation
    {
        public int Inliers;
        public double MedianReprojectionPixels;
        public double Confidence;
        public bool ArTrackingHealthy;
        public double TimestampSeconds;
        /// <summary>
        /// When true, raw PnP feature counts/reprojection metrics are unavailable and the gate evaluates
        /// strictly on <see cref="Confidence"/> + <see cref="ArTrackingHealthy"/> without synthesizing fake metrics.
        /// </summary>
        public bool ConfidenceOnly;

        public static SpatialObservation Create(
            int inliers,
            double medianReprojectionPixels,
            double timestampSeconds,
            bool arTrackingHealthy = true,
            double explicitConfidence = -1.0)
        {
            return new SpatialObservation
            {
                Inliers = inliers,
                MedianReprojectionPixels = medianReprojectionPixels,
                Confidence = explicitConfidence,
                ArTrackingHealthy = arTrackingHealthy,
                TimestampSeconds = timestampSeconds,
                ConfidenceOnly = false
            };
        }

        public static SpatialObservation CreateFromConfidence(
            double confidence,
            double timestampSeconds,
            bool arTrackingHealthy = true)
        {
            return new SpatialObservation
            {
                Inliers = 0,
                MedianReprojectionPixels = double.PositiveInfinity,
                Confidence = confidence,
                ArTrackingHealthy = arTrackingHealthy,
                TimestampSeconds = timestampSeconds,
                ConfidenceOnly = true
            };
        }
    }

    /// <summary>
    /// Pure-C# output snapshot from <see cref="ISpatialConfidenceGate"/>.
    /// </summary>
    [Serializable]
    public struct SpatialConfidenceSnapshot
    {
        public SpatialConfidenceState State;
        public double Confidence;
        public double PoseAgeSeconds;
        public bool IsImmunityEligible;
        public double ImmunityDelayRemainingSeconds;
        public double ContinuousLossDurationSeconds;
        public int ConsecutiveGoodObservations;
        public int ConsecutiveBadObservations;
        public string Reason;
    }

    /// <summary>
    /// Pure-C# hysteresis confidence gate contract for tracking lock/loss classification
    /// and anti-cheat immunity-delay timing.
    /// </summary>
    public interface ISpatialConfidenceGate
    {
        SpatialConfidenceState CurrentState { get; }
        SpatialConfidenceSnapshot LastSnapshot { get; }

        SpatialConfidenceSnapshot EvaluateObservation(SpatialObservation observation);
        SpatialConfidenceSnapshot Tick(double currentTimeSeconds);
        SpatialConfidenceSnapshot NotifyTrackingInterrupted(double currentTimeSeconds, string reason = null);
        void Reset();
    }

    /// <summary>
    /// Unity-free pure-C# hysteresis state machine for spatial localization confidence
    /// (Unlocalized -&gt; Locked -&gt; Degraded -&gt; Lost), pose staleness expiration,
    /// and anti-cheat immunity-delay timer evaluation.
    /// Safe to run in EditMode unit tests, headless servers, and HIVE / HexGenieOS runtimes.
    /// </summary>
    public sealed class SpatialConfidenceGate : ISpatialConfidenceGate
    {
        private readonly SpatialConfidenceGateConfig config;

        private SpatialConfidenceState state = SpatialConfidenceState.Unlocalized;
        private double lastConfidence;
        private bool hasLastGoodTimestamp;
        private double lastGoodTimestampSeconds;
        private bool hasLastEvaluatedTimestamp;
        private double lastEvaluatedTimestampSeconds;
        private bool hasLossStartTimestamp;
        private double lossStartTimestampSeconds;
        private int consecutiveGoodObservations;
        private int consecutiveBadObservations;
        private string lastReason = "Awaiting initial room localization.";
        private SpatialConfidenceSnapshot lastSnapshot;

        public SpatialConfidenceGate(SpatialConfidenceGateConfig configuration = null)
        {
            config = (configuration ?? new SpatialConfidenceGateConfig()).CloneValidated();
            Reset();
        }

        public SpatialConfidenceGateConfig Config => config.CloneValidated();
        public SpatialConfidenceState CurrentState => state;
        public SpatialConfidenceSnapshot LastSnapshot => lastSnapshot;

        /// <summary>
        /// Pure-C# normalized localization confidence score in [0, 1], matching
        /// <see cref="Se3PoseFilter.ComputeLocalizationConfidence(int, float)"/>.
        /// Calibrated so exact lock thresholds (20 inliers, 2.5 px reprojection) yield 0.40 (&gt;= MinLockConfidence 0.35)
        /// and exact maintain thresholds (14 inliers, 3.5 px reprojection) yield 0.225 (&gt;= MinMaintainConfidence 0.20).
        /// </summary>
        public static double ComputeConfidence(int inliers, double medianReprojectionPixels)
        {
            if (inliers < 12 || !IsFinite(medianReprojectionPixels) || medianReprojectionPixels < 0.0)
            {
                return 0.0;
            }
            double inlierScore = Clamp01((inliers - 8.0) / 40.0);
            double reprojScore = Clamp01(1.0 - (medianReprojectionPixels / 5.0));
            return Clamp01(0.5 * inlierScore + 0.5 * reprojScore);
        }

        public void Reset()
        {
            state = SpatialConfidenceState.Unlocalized;
            lastConfidence = 0.0;
            hasLastGoodTimestamp = false;
            lastGoodTimestampSeconds = 0.0;
            hasLastEvaluatedTimestamp = false;
            lastEvaluatedTimestampSeconds = 0.0;
            hasLossStartTimestamp = false;
            lossStartTimestampSeconds = 0.0;
            consecutiveGoodObservations = 0;
            consecutiveBadObservations = 0;
            lastReason = "Awaiting initial room localization.";
            lastSnapshot = BuildSnapshot(0.0);
        }

        public SpatialConfidenceSnapshot EvaluateObservation(SpatialObservation observation)
        {
            if (!IsFinite(observation.TimestampSeconds))
            {
                lastReason = "Rejected non-finite observation timestamp.";
                lastSnapshot = BuildSnapshot(hasLastEvaluatedTimestamp ? lastEvaluatedTimestampSeconds : 0.0);
                return lastSnapshot;
            }

            double now = observation.TimestampSeconds;
            if (hasLastEvaluatedTimestamp && now < lastEvaluatedTimestampSeconds)
            {
                now = lastEvaluatedTimestampSeconds;
            }
            hasLastEvaluatedTimestamp = true;
            lastEvaluatedTimestampSeconds = now;

            double resolvedConfidence = ResolveConfidence(observation);
            bool validMetrics = observation.ArTrackingHealthy &&
                                IsFinite(resolvedConfidence) &&
                                (observation.ConfidenceOnly ||
                                 (IsFinite(observation.MedianReprojectionPixels) && observation.MedianReprojectionPixels >= 0.0));

            bool meetsLockThresholds = validMetrics &&
                                       resolvedConfidence >= config.MinLockConfidence &&
                                       (observation.ConfidenceOnly ||
                                        (observation.Inliers >= config.MinLockInliers &&
                                         observation.MedianReprojectionPixels <= config.MaxLockReprojectionPixels));

            bool meetsMaintainThresholds = validMetrics &&
                                           resolvedConfidence >= config.MinMaintainConfidence &&
                                           (observation.ConfidenceOnly ||
                                            (observation.Inliers >= config.MinMaintainInliers &&
                                             observation.MedianReprojectionPixels <= config.MaxMaintainReprojectionPixels));

            switch (state)
            {
                case SpatialConfidenceState.Unlocalized:
                    if (meetsLockThresholds)
                    {
                        consecutiveGoodObservations++;
                        consecutiveBadObservations = 0;
                        lastConfidence = resolvedConfidence;
                        if (consecutiveGoodObservations >= config.ConsecutiveGoodFramesToLock)
                        {
                            EnterLocked(now, "Room localization locked.");
                        }
                        else
                        {
                            lastReason = "Acquiring room localization lock.";
                        }
                    }
                    else
                    {
                        consecutiveGoodObservations = 0;
                        consecutiveBadObservations++;
                        lastConfidence = validMetrics ? resolvedConfidence : 0.0;
                        lastReason = DescribeObservationFailure(observation, resolvedConfidence, requireLock: true);
                    }
                    break;

                case SpatialConfidenceState.Locked:
                    if (meetsMaintainThresholds)
                    {
                        consecutiveGoodObservations++;
                        consecutiveBadObservations = 0;
                        lastConfidence = resolvedConfidence;
                        hasLastGoodTimestamp = true;
                        lastGoodTimestampSeconds = now;
                        ClearLossTimer();
                        lastReason = "Room localization locked.";
                    }
                    else
                    {
                        consecutiveGoodObservations = 0;
                        consecutiveBadObservations++;
                        lastConfidence = validMetrics ? resolvedConfidence : 0.0;
                        lastReason = DescribeObservationFailure(observation, resolvedConfidence, requireLock: false);

                        if (consecutiveBadObservations >= config.ConsecutiveBadFramesToLose)
                        {
                            EnterLost(now, lastReason);
                        }
                        else if (consecutiveBadObservations >= config.ConsecutiveBadFramesToDegrade)
                        {
                            state = SpatialConfidenceState.Degraded;
                        }
                    }
                    break;

                case SpatialConfidenceState.Degraded:
                    if (meetsLockThresholds)
                    {
                        consecutiveGoodObservations++;
                        consecutiveBadObservations = 0;
                        lastConfidence = resolvedConfidence;
                        if (consecutiveGoodObservations >= config.ConsecutiveGoodFramesToLock)
                        {
                            EnterLocked(now, "Room localization recovered.");
                        }
                        else
                        {
                            lastReason = "Recovering room localization lock.";
                        }
                    }
                    else
                    {
                        consecutiveGoodObservations = 0;
                        consecutiveBadObservations++;
                        lastConfidence = validMetrics ? resolvedConfidence : 0.0;
                        lastReason = DescribeObservationFailure(observation, resolvedConfidence, requireLock: true);

                        if (consecutiveBadObservations >= config.ConsecutiveBadFramesToLose)
                        {
                            EnterLost(now, lastReason);
                        }
                        else
                        {
                            EvaluatePoseAgeAt(now);
                        }
                    }
                    break;

                case SpatialConfidenceState.Lost:
                    if (meetsLockThresholds)
                    {
                        consecutiveGoodObservations++;
                        consecutiveBadObservations = 0;
                        lastConfidence = resolvedConfidence;
                        if (consecutiveGoodObservations >= config.ConsecutiveGoodFramesToLock)
                        {
                            EnterLocked(now, "Room localization re-acquired after loss.");
                        }
                        else
                        {
                            lastReason = "Re-acquiring room localization lock.";
                        }
                    }
                    else
                    {
                        consecutiveGoodObservations = 0;
                        consecutiveBadObservations++;
                        lastConfidence = validMetrics ? resolvedConfidence : 0.0;
                        lastReason = DescribeObservationFailure(observation, resolvedConfidence, requireLock: true);
                        EnsureLossTimerStarted(now);
                    }
                    break;
            }

            lastSnapshot = BuildSnapshot(now);
            return lastSnapshot;
        }

        public SpatialConfidenceSnapshot Tick(double currentTimeSeconds)
        {
            if (!IsFinite(currentTimeSeconds))
            {
                lastReason = "Ignored non-finite tick timestamp.";
                lastSnapshot = BuildSnapshot(hasLastEvaluatedTimestamp ? lastEvaluatedTimestampSeconds : 0.0);
                return lastSnapshot;
            }

            double now = currentTimeSeconds;
            if (hasLastEvaluatedTimestamp && now < lastEvaluatedTimestampSeconds)
            {
                now = lastEvaluatedTimestampSeconds;
            }
            hasLastEvaluatedTimestamp = true;
            lastEvaluatedTimestampSeconds = now;

            EvaluatePoseAgeAt(now);

            lastSnapshot = BuildSnapshot(now);
            return lastSnapshot;
        }

        public SpatialConfidenceSnapshot NotifyTrackingInterrupted(double currentTimeSeconds, string reason = null)
        {
            double now = IsFinite(currentTimeSeconds)
                ? currentTimeSeconds
                : (hasLastEvaluatedTimestamp ? lastEvaluatedTimestampSeconds : 0.0);

            if (hasLastEvaluatedTimestamp && now < lastEvaluatedTimestampSeconds)
            {
                now = lastEvaluatedTimestampSeconds;
            }
            hasLastEvaluatedTimestamp = true;
            lastEvaluatedTimestampSeconds = now;

            consecutiveGoodObservations = 0;
            consecutiveBadObservations = Math.Max(consecutiveBadObservations + 1, config.ConsecutiveBadFramesToLose);
            lastConfidence = 0.0;
            EnterLost(now, string.IsNullOrWhiteSpace(reason) ? "AR tracking interrupted." : reason);

            lastSnapshot = BuildSnapshot(now);
            return lastSnapshot;
        }

        private void EvaluatePoseAgeAt(double now)
        {
            if (!hasLastGoodTimestamp)
            {
                return;
            }

            double poseAge = Math.Max(0.0, now - lastGoodTimestampSeconds);
            if (state == SpatialConfidenceState.Locked || state == SpatialConfidenceState.Degraded)
            {
                if (poseAge >= config.MaxPoseAgeSeconds)
                {
                    double expiryTimestamp = Math.Min(now, lastGoodTimestampSeconds + config.MaxPoseAgeSeconds);
                    consecutiveGoodObservations = 0;
                    EnterLost(expiryTimestamp, "Pose age exceeded maximum freshness window.");
                }
                else if (state == SpatialConfidenceState.Locked && poseAge >= config.DegradedPoseAgeSeconds)
                {
                    state = SpatialConfidenceState.Degraded;
                    consecutiveGoodObservations = 0;
                    lastReason = "Pose freshness degraded; awaiting relocalization update.";
                }
            }
        }

        private void EnterLocked(double now, string reason)
        {
            state = SpatialConfidenceState.Locked;
            hasLastGoodTimestamp = true;
            lastGoodTimestampSeconds = now;
            consecutiveBadObservations = 0;
            ClearLossTimer();
            lastReason = reason;
        }

        private void EnterLost(double lossStartedAtSeconds, string reason)
        {
            state = SpatialConfidenceState.Lost;
            EnsureLossTimerStarted(lossStartedAtSeconds);
            lastReason = reason;
        }

        private void EnsureLossTimerStarted(double timestampSeconds)
        {
            if (!hasLossStartTimestamp)
            {
                hasLossStartTimestamp = true;
                lossStartTimestampSeconds = timestampSeconds;
            }
        }

        private void ClearLossTimer()
        {
            hasLossStartTimestamp = false;
            lossStartTimestampSeconds = 0.0;
        }

        private SpatialConfidenceSnapshot BuildSnapshot(double now)
        {
            double poseAge = hasLastGoodTimestamp
                ? Math.Max(0.0, now - lastGoodTimestampSeconds)
                : double.PositiveInfinity;

            double lossDuration = 0.0;
            double immunityRemaining = 0.0;
            bool immunityEligible = false;

            if (state == SpatialConfidenceState.Lost && hasLossStartTimestamp)
            {
                lossDuration = Math.Max(0.0, now - lossStartTimestampSeconds);
                if (lossDuration >= config.ImmunityDelaySeconds)
                {
                    immunityEligible = true;
                    immunityRemaining = 0.0;
                }
                else
                {
                    immunityEligible = false;
                    immunityRemaining = Math.Max(0.0, config.ImmunityDelaySeconds - lossDuration);
                }
            }

            return new SpatialConfidenceSnapshot
            {
                State = state,
                Confidence = lastConfidence,
                PoseAgeSeconds = poseAge,
                IsImmunityEligible = immunityEligible,
                ImmunityDelayRemainingSeconds = immunityRemaining,
                ContinuousLossDurationSeconds = lossDuration,
                ConsecutiveGoodObservations = consecutiveGoodObservations,
                ConsecutiveBadObservations = consecutiveBadObservations,
                Reason = lastReason
            };
        }

        private static double ResolveConfidence(SpatialObservation observation)
        {
            if (observation.ConfidenceOnly)
            {
                return IsFinite(observation.Confidence) && observation.Confidence >= 0.0
                    ? Clamp01(observation.Confidence)
                    : double.NaN;
            }
            if (IsFinite(observation.Confidence) && observation.Confidence >= 0.0)
            {
                return Clamp01(observation.Confidence);
            }
            return ComputeConfidence(observation.Inliers, observation.MedianReprojectionPixels);
        }

        private string DescribeObservationFailure(SpatialObservation obs, double confidence, bool requireLock)
        {
            if (!obs.ArTrackingHealthy) return "AR tracking is not healthy.";
            double minConf = requireLock ? config.MinLockConfidence : config.MinMaintainConfidence;

            if (!obs.ConfidenceOnly)
            {
                if (!IsFinite(obs.MedianReprojectionPixels) || obs.MedianReprojectionPixels < 0.0)
                    return "Invalid reprojection error.";

                int minInliers = requireLock ? config.MinLockInliers : config.MinMaintainInliers;
                double maxReproj = requireLock ? config.MaxLockReprojectionPixels : config.MaxMaintainReprojectionPixels;

                if (obs.Inliers < minInliers) return $"Insufficient PnP inliers ({obs.Inliers} < {minInliers}).";
                if (obs.MedianReprojectionPixels > maxReproj)
                    return $"Reprojection error too high ({obs.MedianReprojectionPixels:F2}px > {maxReproj:F2}px).";
            }

            if (!IsFinite(confidence) || confidence < minConf)
                return $"Localization confidence too low ({confidence:F2} < {minConf:F2}).";

            return "Localization quality below threshold.";
        }

        private static bool IsFinite(double v) => !double.IsNaN(v) && !double.IsInfinity(v);
        private static double Clamp01(double v) => v < 0.0 ? 0.0 : (v > 1.0 ? 1.0 : v);
    }

    /// <summary>
    /// Thread-safe in-memory implementation of <see cref="IRoomPackageStore"/> keyed by (roomId, mapRevision).
    /// Performs strict <see cref="RoomPackageV2.DeserializeAndValidate"/> on every write and optionally
    /// delegates cache misses to an external transport callback.
    /// </summary>
    public sealed class InMemoryRoomPackageStore : IRoomPackageStore
    {
        public delegate void PackageFetcher(
            string roomId,
            int? expectedMapRevision,
            string cachedETag,
            Action<bool, string, string, string> onRawResponse);

        private sealed class CacheRecord
        {
            public RoomPackageV2 Package;
            public string ETag;
        }

        private readonly object sync = new object();
        private readonly Dictionary<string, Dictionary<int, CacheRecord>> byRoom =
            new Dictionary<string, Dictionary<int, CacheRecord>>(StringComparer.Ordinal);
        private readonly PackageFetcher remoteFetcher;

        public InMemoryRoomPackageStore(PackageFetcher remoteFetcher = null)
        {
            this.remoteFetcher = remoteFetcher;
        }

        public bool TryGetCached(string roomId, int mapRevision, out RoomPackageV2 package)
        {
            package = null;
            if (string.IsNullOrWhiteSpace(roomId) || mapRevision < 0) return false;

            lock (sync)
            {
                if (byRoom.TryGetValue(roomId, out var revisions) &&
                    revisions.TryGetValue(mapRevision, out var record) &&
                    record?.Package != null)
                {
                    package = record.Package.DeepClone();
                    return true;
                }
            }
            return false;
        }

        public bool TryGetLatestCached(string roomId, out RoomPackageV2 package)
        {
            package = null;
            if (string.IsNullOrWhiteSpace(roomId)) return false;

            lock (sync)
            {
                if (!byRoom.TryGetValue(roomId, out var revisions) || revisions.Count == 0)
                {
                    return false;
                }

                int bestRevision = -1;
                CacheRecord bestRecord = null;
                foreach (var kv in revisions)
                {
                    if (kv.Value?.Package != null && kv.Key > bestRevision)
                    {
                        bestRevision = kv.Key;
                        bestRecord = kv.Value;
                    }
                }

                if (bestRecord == null) return false;
                package = bestRecord.Package.DeepClone();
                return true;
            }
        }

        public bool TryStoreAndValidate(
            string rawJson,
            out RoomPackageV2 package,
            out IReadOnlyList<string> errors,
            string etag = null)
        {
            package = RoomPackageV2.DeserializeAndValidate(rawJson, out var validationErrors);
            errors = validationErrors ?? new List<string>();
            if (package == null)
            {
                return false;
            }

            StoreValidatedInternal(package, etag);
            package = package.DeepClone();
            return true;
        }

        public void FetchPackageAsync(
            string roomId,
            int? expectedMapRevision,
            Action<RoomPackageFetchResult> onCompleted)
        {
            if (string.IsNullOrWhiteSpace(roomId))
            {
                onCompleted?.Invoke(new RoomPackageFetchResult(false, null, false, null, "roomId is required."));
                return;
            }

            if (expectedMapRevision.HasValue && TryGetCachedRecord(roomId, expectedMapRevision.Value, out var exact))
            {
                onCompleted?.Invoke(new RoomPackageFetchResult(true, exact.Package.DeepClone(), true, exact.ETag, null));
                return;
            }

            if (remoteFetcher == null)
            {
                if (!expectedMapRevision.HasValue && TryGetLatestCachedRecord(roomId, out var latest))
                {
                    onCompleted?.Invoke(new RoomPackageFetchResult(true, latest.Package.DeepClone(), true, latest.ETag, null));
                    return;
                }
                onCompleted?.Invoke(new RoomPackageFetchResult(
                    false,
                    null,
                    false,
                    null,
                    $"RoomPackage v2 not found in cache for room '{roomId}' (revision={expectedMapRevision?.ToString() ?? "latest"})."));
                return;
            }

            string cachedEtag = TryGetLatestCachedRecord(roomId, out var existing) ? existing.ETag : null;
            remoteFetcher(roomId, expectedMapRevision, cachedEtag, (ok, rawJson, etag, error) =>
            {
                if (!ok)
                {
                    onCompleted?.Invoke(new RoomPackageFetchResult(false, null, false, etag, error ?? "Package fetch failed."));
                    return;
                }

                if (string.IsNullOrWhiteSpace(rawJson) && existing != null)
                {
                    // 304 Not Modified path when fetcher signals unchanged ETag.
                    if (expectedMapRevision.HasValue && existing.Package.mapRevision != expectedMapRevision.Value)
                    {
                        onCompleted?.Invoke(new RoomPackageFetchResult(
                            false,
                            null,
                            true,
                            existing.ETag,
                            $"Cached 304 package mapRevision {existing.Package.mapRevision} does not match expected {expectedMapRevision.Value}."));
                        return;
                    }
                    onCompleted?.Invoke(new RoomPackageFetchResult(true, existing.Package.DeepClone(), true, existing.ETag, null));
                    return;
                }

                if (!TryStoreAndValidate(rawJson, out var validated, out var errors, etag))
                {
                    onCompleted?.Invoke(new RoomPackageFetchResult(
                        false,
                        null,
                        false,
                        etag,
                        errors.Count > 0 ? string.Join("; ", errors) : "RoomPackage v2 validation failed."));
                    return;
                }

                if (!string.Equals(validated.roomId, roomId, StringComparison.Ordinal))
                {
                    onCompleted?.Invoke(new RoomPackageFetchResult(
                        false,
                        null,
                        false,
                        etag,
                        $"Fetched package roomId '{validated.roomId}' does not match requested '{roomId}'."));
                    return;
                }

                if (expectedMapRevision.HasValue && validated.mapRevision != expectedMapRevision.Value)
                {
                    onCompleted?.Invoke(new RoomPackageFetchResult(
                        false,
                        null,
                        false,
                        etag,
                        $"Fetched package mapRevision {validated.mapRevision} does not match expected {expectedMapRevision.Value}."));
                    return;
                }

                onCompleted?.Invoke(new RoomPackageFetchResult(true, validated, false, etag, null));
            });
        }

        public void Invalidate(string roomId, int? mapRevision = null)
        {
            if (string.IsNullOrWhiteSpace(roomId)) return;
            lock (sync)
            {
                if (!byRoom.TryGetValue(roomId, out var revisions)) return;
                if (mapRevision.HasValue)
                {
                    revisions.Remove(mapRevision.Value);
                    if (revisions.Count == 0) byRoom.Remove(roomId);
                }
                else
                {
                    byRoom.Remove(roomId);
                }
            }
        }

        public void Clear()
        {
            lock (sync)
            {
                byRoom.Clear();
            }
        }

        private void StoreValidatedInternal(RoomPackageV2 validated, string etag)
        {
            lock (sync)
            {
                if (!byRoom.TryGetValue(validated.roomId, out var revisions))
                {
                    revisions = new Dictionary<int, CacheRecord>();
                    byRoom[validated.roomId] = revisions;
                }
                revisions[validated.mapRevision] = new CacheRecord
                {
                    Package = validated.DeepClone(),
                    ETag = etag
                };
            }
        }

        private bool TryGetCachedRecord(string roomId, int mapRevision, out CacheRecord record)
        {
            record = null;
            lock (sync)
            {
                return byRoom.TryGetValue(roomId, out var revisions) &&
                       revisions.TryGetValue(mapRevision, out record) &&
                       record?.Package != null;
            }
        }

        private bool TryGetLatestCachedRecord(string roomId, out CacheRecord record)
        {
            record = null;
            lock (sync)
            {
                if (!byRoom.TryGetValue(roomId, out var revisions) || revisions.Count == 0)
                {
                    return false;
                }

                int bestRevision = -1;
                foreach (var kv in revisions)
                {
                    if (kv.Value?.Package != null && kv.Key > bestRevision)
                    {
                        bestRevision = kv.Key;
                        record = kv.Value;
                    }
                }
                return record != null;
            }
        }
    }
}
