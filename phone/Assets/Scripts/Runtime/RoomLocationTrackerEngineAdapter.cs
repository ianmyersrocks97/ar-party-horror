using System;
using ARPartyHorror.Spatial;
using ARPartyHorror.Spatial.Engine;
using UnityEngine;

namespace ARPartyHorror
{
    /// <summary>
    /// Clean runtime adapter bridging <see cref="RoomLocationTracker"/> and <see cref="RoomLocationPoseSource"/>
    /// to the HIVE / HexGenieOS spatial engine interfaces (<see cref="IRoomLocalizer"/> and <see cref="ISpatialPoseSource"/>).
    /// Lives in Scripts/Runtime (namespace ARPartyHorror) so SpatialEngineInterfaces.cs remains completely decoupled
    /// from runtime MonoBehaviours and gameplay layers.
    /// </summary>
    public sealed class RoomLocationTrackerEngineAdapter : IRoomLocalizer, ISpatialPoseSource, IDisposable
    {
        private readonly RoomLocationTracker tracker;
        private readonly RoomLocationPoseSource poseSource;
        private readonly ISpatialConfidenceGate confidenceGate;

        private Action<RoomLocalizationTelemetry> pendingLocalizedCallback;
        private RoomLocalizationTelemetry lastTelemetry;
        private double lastSampleTimestampSeconds;
        private bool disposed;

        public event Action<RoomLocalizationTelemetry> LocalizationUpdated;
        public event Action<string> StatusChanged;

        public RoomLocationTrackerEngineAdapter(
            RoomLocationTracker locationTracker,
            RoomLocationPoseSource roomPoseSource = null,
            ISpatialConfidenceGate spatialConfidenceGate = null)
        {
            tracker = locationTracker ?? throw new ArgumentNullException(nameof(locationTracker));
            poseSource = roomPoseSource;
            confidenceGate = spatialConfidenceGate;

            tracker.AlignmentUpdated += OnTrackerAlignmentUpdated;
            tracker.StatusChanged += OnTrackerStatusChanged;
            tracker.ActiveChanged += OnTrackerActiveChanged;
        }

        public bool IsActive => !disposed && tracker != null && tracker.IsActive;

        public bool IsLocalized =>
            !disposed &&
            tracker != null &&
            tracker.IsActive &&
            tracker.HasAlignment &&
            tracker.GameLocation != null &&
            tracker.GameLocation.IsRoomLocationValid;

        public string ActiveFrameId
        {
            get
            {
                if (disposed) return null;
                if (tracker != null && !string.IsNullOrEmpty(tracker.ActiveFrameId))
                {
                    return tracker.ActiveFrameId;
                }
                if (tracker?.GameLocation != null && !string.IsNullOrEmpty(tracker.GameLocation.RoomFrameId))
                {
                    return tracker.GameLocation.RoomFrameId;
                }
                return poseSource?.ActivePackage?.frameId;
            }
        }

        public RoomLocalizationTelemetry LastTelemetry => lastTelemetry;

        public float Confidence =>
            !disposed && tracker?.PoseFilter != null && tracker.PoseFilter.IsInitialized
                ? tracker.PoseFilter.LastConfidence
                : 0f;

        public double LastSampleTimestampSeconds => lastSampleTimestampSeconds;

        /// <summary>
        /// Pure read-only tracking state view (never mutates <see cref="ISpatialConfidenceGate"/>).
        /// Call <see cref="TickTracking"/> explicitly to advance pose-staleness timers when not polling poses.
        /// </summary>
        public SpatialTrackingState TrackingState => ReadTrackingState();

        /// <summary>
        /// Advances the underlying <see cref="ISpatialConfidenceGate"/> clock (if attached) and returns the resulting state.
        /// </summary>
        public SpatialTrackingState TickTracking(double? currentTimeSeconds = null)
        {
            if (disposed || tracker == null || !tracker.IsActive)
            {
                return SpatialTrackingState.Unlocalized;
            }

            if (confidenceGate != null)
            {
                double now = currentTimeSeconds ?? Time.realtimeSinceStartupAsDouble;
                confidenceGate.Tick(now);
            }
            return ReadTrackingState();
        }

        public void StartLocalization(
            Action<RoomLocalizationTelemetry> onLocalized = null,
            Action<string> onError = null)
        {
            if (disposed || tracker == null)
            {
                onError?.Invoke("Room localizer adapter is disposed or missing tracker.");
                return;
            }

            if (!tracker.IsConfigured)
            {
                onError?.Invoke("RoomLocationTracker is not configured.");
                return;
            }

            pendingLocalizedCallback = onLocalized;
            tracker.BeginTracking();
            if (!tracker.IsActive)
            {
                pendingLocalizedCallback = null;
                onError?.Invoke("RoomLocationTracker failed to start tracking.");
            }
        }

        public void StopLocalization()
        {
            if (disposed || tracker == null) return;
            pendingLocalizedCallback = null;
            if (tracker.IsActive)
            {
                tracker.EndTracking();
            }
        }

        public void ResetLocalization()
        {
            if (disposed) return;
            pendingLocalizedCallback = null;
            lastTelemetry = default(RoomLocalizationTelemetry);
            lastSampleTimestampSeconds = 0.0;
            confidenceGate?.Reset();
            tracker?.PoseFilter?.Reset();
            tracker?.GameLocation?.InvalidateTracking(clearAlignment: true);
        }

        public bool TryGetRoomPose(
            out Vector3 position,
            out Quaternion rotation,
            out float confidence,
            out SpatialTrackingState trackingState)
        {
            position = Vector3.zero;
            rotation = Quaternion.identity;
            confidence = Confidence;
            double now = Time.realtimeSinceStartupAsDouble;
            if (!disposed && tracker != null && tracker.IsActive)
            {
                confidenceGate?.Tick(now);
            }
            trackingState = ReadTrackingState();

            if (disposed || poseSource == null)
            {
                return false;
            }

            if (!poseSource.TryGetRoomPose(out position, out rotation))
            {
                return false;
            }

            lastSampleTimestampSeconds = now;
            trackingState = ReadTrackingState();
            confidence = Confidence;
            return true;
        }

        public bool TryGetPoseSample(out RoomPoseSample sample)
        {
            sample = default(RoomPoseSample);
            if (!TryGetRoomPose(out var pos, out var rot, out float conf, out var state))
            {
                return false;
            }

            sample = new RoomPoseSample
            {
                FrameId = ActiveFrameId,
                Position = pos,
                Rotation = rot,
                Confidence = conf,
                TrackingState = state,
                SampledAtSeconds = lastSampleTimestampSeconds
            };
            return true;
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            pendingLocalizedCallback = null;
            if (tracker != null)
            {
                tracker.AlignmentUpdated -= OnTrackerAlignmentUpdated;
                tracker.StatusChanged -= OnTrackerStatusChanged;
                tracker.ActiveChanged -= OnTrackerActiveChanged;
            }
        }

        private SpatialTrackingState ReadTrackingState()
        {
            if (disposed || tracker == null || !tracker.IsActive)
            {
                return SpatialTrackingState.Unlocalized;
            }

            if (confidenceGate != null)
            {
                switch (confidenceGate.CurrentState)
                {
                    case SpatialConfidenceState.Locked:
                        return SpatialTrackingState.Locked;
                    case SpatialConfidenceState.Degraded:
                        return SpatialTrackingState.Degraded;
                    case SpatialConfidenceState.Lost:
                        return SpatialTrackingState.Lost;
                    default:
                        return SpatialTrackingState.Localizing;
                }
            }

            if (!tracker.HasAlignment)
            {
                return SpatialTrackingState.Localizing;
            }

            if (tracker.GameLocation == null || !tracker.GameLocation.IsRoomLocationValid)
            {
                return SpatialTrackingState.Lost;
            }

            if (tracker.PoseFilter != null && tracker.PoseFilter.IsTrackingPaused)
            {
                return SpatialTrackingState.Degraded;
            }

            return SpatialTrackingState.Locked;
        }

        private void OnTrackerAlignmentUpdated(Matrix4x4 unityWorldFromAr, float confidence)
        {
            if (disposed) return;

            double now = Time.realtimeSinceStartupAsDouble;
            lastSampleTimestampSeconds = now;
            // AlignmentUpdated only provides pre-computed confidence (not raw PnP inliers/reprojection error).
            // Report honest absent feature metrics rather than synthesizing fake inlier/reprojection numbers.
            lastTelemetry = new RoomLocalizationTelemetry
            {
                IsLocalized = tracker.HasAlignment,
                FrameId = ActiveFrameId,
                HasRawFeatureMetrics = false,
                Inliers = 0,
                MedianReprojectionPixels = double.PositiveInfinity,
                Confidence = confidence,
                PoseTimestampSkewMs = tracker.LastPoseTimestampSkewMs,
                SensorRotationDegreesCW = tracker.LastSensorRotationDegreesCW,
                TimestampSeconds = now,
                Convention = tracker.LastFrameConvention,
                StatusMessage = "Room alignment updated."
            };

            confidenceGate?.EvaluateObservation(SpatialObservation.CreateFromConfidence(
                confidence,
                now,
                arTrackingHealthy: tracker.GameLocation != null && tracker.GameLocation.IsRoomLocationValid));

            LocalizationUpdated?.Invoke(lastTelemetry);

            var cb = pendingLocalizedCallback;
            if (cb != null && lastTelemetry.IsLocalized)
            {
                pendingLocalizedCallback = null;
                cb.Invoke(lastTelemetry);
            }
        }

        private void OnTrackerStatusChanged(string message)
        {
            if (disposed) return;
            lastTelemetry.StatusMessage = message;
            StatusChanged?.Invoke(message);
        }

        private void OnTrackerActiveChanged(bool active)
        {
            if (disposed) return;
            if (!active)
            {
                confidenceGate?.NotifyTrackingInterrupted(Time.realtimeSinceStartupAsDouble, "Room tracker stopped.");
            }
        }
    }
}
