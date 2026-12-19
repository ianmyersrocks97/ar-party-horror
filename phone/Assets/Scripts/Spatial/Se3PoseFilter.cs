using System;
using UnityEngine;

namespace ARPartyHorror.Spatial
{
    public enum PoseFilterUpdateStatus
    {
        Initialized = 0,
        Accepted = 1,
        Resnapped = 2,
        RejectedInvalidMatrix = 3,
        RejectedPaused = 4,
        RejectedLowConfidence = 5,
        RejectedOutlier = 6
    }

    /// <summary>
    /// Smooth SO(3)/SE(3) + uniform positive scale drift filter for room-to-AR alignment.
    /// Applies slerp/lerp convergence, jump/outlier rejection, confidence gating,
    /// and a tracking-loss pause flag so virtual horror anchors never teleport or drift wildly.
    /// </summary>
    public sealed class Se3PoseFilter
    {
        /// <summary>Exponential position smoothing rate (1/s). Higher converges faster.</summary>
        public float PositionLerpSpeed = 3.5f;

        /// <summary>Exponential rotation slerp rate (1/s). Higher converges faster.</summary>
        public float RotationSlerpSpeed = 4.0f;

        /// <summary>Exponential uniform scale smoothing rate (1/s).</summary>
        public float ScaleLerpSpeed = 2.5f;

        /// <summary>Maximum allowed single-update translation jump in meters before outlier rejection.</summary>
        public float MaxPositionJumpMeters = 1.25f;

        /// <summary>Maximum allowed single-update rotation jump in degrees before outlier rejection.</summary>
        public float MaxRotationJumpDegrees = 30.0f;

        /// <summary>Maximum allowed relative scale change (e.g. 0.25 = +/-25%) before outlier rejection.</summary>
        public float MaxRelativeScaleJump = 0.25f;

        /// <summary>Minimum confidence in [0, 1] required to accept a localization update.</summary>
        public float MinConfidence = 0.15f;

        /// <summary>
        /// Number of mutually consistent outlier observations required to resnap after severe drift.
        /// Set to 0 to never auto-resnap on outliers.
        /// </summary>
        public int ConsecutiveOutliersToResnap = 3;

        private bool hasPendingOutlier;
        private Vector3 pendingOutlierPosition;
        private Quaternion pendingOutlierRotation = Quaternion.identity;
        private float pendingOutlierScale = 1f;
        private int consecutiveConsistentOutliers;

        public bool IsInitialized { get; private set; }
        public bool IsTrackingPaused { get; private set; }

        public Vector3 CurrentPosition { get; private set; }
        public Quaternion CurrentRotation { get; private set; } = Quaternion.identity;
        public float CurrentScale { get; private set; } = 1f;
        public Matrix4x4 CurrentMatrix { get; private set; } = Matrix4x4.identity;

        public Vector3 TargetPosition { get; private set; }
        public Quaternion TargetRotation { get; private set; } = Quaternion.identity;
        public float TargetScale { get; private set; } = 1f;

        public float LastConfidence { get; private set; }
        public int AcceptedCount { get; private set; }
        public int RejectedOutlierCount { get; private set; }
        public int RejectedLowConfidenceCount { get; private set; }

        /// <summary>
        /// Pauses or resumes filter convergence when AR tracking is interrupted.
        /// While paused, Step() holds the last valid pose and PushMeasurement() rejects incoming samples.
        /// </summary>
        public void SetTrackingPaused(bool paused, bool resetIfPaused = false)
        {
            IsTrackingPaused = paused;
            if (paused && resetIfPaused)
            {
                Reset();
            }
        }

        public void Reset()
        {
            IsInitialized = false;
            CurrentPosition = Vector3.zero;
            CurrentRotation = Quaternion.identity;
            CurrentScale = 1f;
            CurrentMatrix = Matrix4x4.identity;
            TargetPosition = Vector3.zero;
            TargetRotation = Quaternion.identity;
            TargetScale = 1f;
            LastConfidence = 0f;
            ClearPendingOutlier();
        }

        /// <summary>
        /// Computes a normalized [0, 1] localization confidence score from PnP inlier count
        /// and median reprojection error in pixels (aligned with localize_room.py thresholds:
        /// min 20 inliers, max 2.5 px median reprojection error -> 0.40 >= MinLockConfidence 0.35).
        /// </summary>
        public static float ComputeLocalizationConfidence(int inliers, float medianReprojectionPixels)
        {
            if (inliers < 12 || !CoordinateFrameMath.IsFinite(medianReprojectionPixels) || medianReprojectionPixels < 0f)
            {
                return 0f;
            }
            float inlierScore = Mathf.Clamp01((inliers - 8f) / 40f);
            float reprojScore = Mathf.Clamp01(1f - (medianReprojectionPixels / 5.0f));
            return Mathf.Clamp01(0.5f * inlierScore + 0.5f * reprojScore);
        }

        /// <summary>
        /// Pushes a new proper Unity-LH similarity alignment measurement (unityWorldFromAr, det &gt; 0).
        /// Rejects non-proper/reflected/NaN transforms, low-confidence frames, and sudden outlier jumps.
        /// </summary>
        public PoseFilterUpdateStatus PushMeasurement(Matrix4x4 unityWorldFromAr, float confidence, bool forceSnap = false)
        {
            if (IsTrackingPaused && !forceSnap)
            {
                return PoseFilterUpdateStatus.RejectedPaused;
            }

            if (!forceSnap && (!CoordinateFrameMath.IsFinite(confidence) || confidence < MinConfidence))
            {
                RejectedLowConfidenceCount++;
                return PoseFilterUpdateStatus.RejectedLowConfidence;
            }

            if (!CoordinateFrameMath.TryDecomposeSimilarity(unityWorldFromAr, out var measPos, out var measRot, out float measScale))
            {
                return PoseFilterUpdateStatus.RejectedInvalidMatrix;
            }

            float clampedConfidence = CoordinateFrameMath.IsFinite(confidence) ? Mathf.Clamp01(confidence) : 0f;

            bool wasInitialized = IsInitialized;
            if (!wasInitialized || forceSnap)
            {
                ApplyImmediate(measPos, measRot, measScale, clampedConfidence);
                AcceptedCount++;
                ClearPendingOutlier();
                return wasInitialized && forceSnap
                    ? PoseFilterUpdateStatus.Resnapped
                    : PoseFilterUpdateStatus.Initialized;
            }

            float posDelta = Vector3.Distance(TargetPosition, measPos);
            float rotDelta = Quaternion.Angle(TargetRotation, measRot);
            float scaleRatioDelta = Mathf.Abs(measScale / Mathf.Max(TargetScale, 1e-6f) - 1f);

            bool isOutlier =
                posDelta > MaxPositionJumpMeters ||
                rotDelta > MaxRotationJumpDegrees ||
                scaleRatioDelta > MaxRelativeScaleJump;

            if (isOutlier)
            {
                RejectedOutlierCount++;

                if (ConsecutiveOutliersToResnap > 0)
                {
                    if (hasPendingOutlier &&
                        Vector3.Distance(pendingOutlierPosition, measPos) <= MaxPositionJumpMeters * 0.5f &&
                        Quaternion.Angle(pendingOutlierRotation, measRot) <= MaxRotationJumpDegrees * 0.5f &&
                        Mathf.Abs(measScale / Mathf.Max(pendingOutlierScale, 1e-6f) - 1f) <= MaxRelativeScaleJump * 0.5f)
                    {
                        consecutiveConsistentOutliers++;
                    }
                    else
                    {
                        consecutiveConsistentOutliers = 1;
                    }

                    hasPendingOutlier = true;
                    pendingOutlierPosition = measPos;
                    pendingOutlierRotation = measRot;
                    pendingOutlierScale = measScale;

                    if (consecutiveConsistentOutliers >= ConsecutiveOutliersToResnap)
                    {
                        TargetPosition = measPos;
                        TargetRotation = AlignHemisphere(CurrentRotation, measRot);
                        TargetScale = measScale;
                        LastConfidence = clampedConfidence;
                        AcceptedCount++;
                        ClearPendingOutlier();
                        return PoseFilterUpdateStatus.Resnapped;
                    }
                }

                return PoseFilterUpdateStatus.RejectedOutlier;
            }

            ClearPendingOutlier();

            // Confidence-weighted target update prevents noisy low-inlier frames from pulling the target strongly.
            float weight = Mathf.Clamp(clampedConfidence, 0.25f, 1.0f);
            TargetPosition = Vector3.Lerp(TargetPosition, measPos, weight);
            TargetRotation = Quaternion.Slerp(TargetRotation, AlignHemisphere(TargetRotation, measRot), weight).normalized;
            TargetScale = Mathf.Lerp(TargetScale, measScale, weight);
            LastConfidence = clampedConfidence;
            AcceptedCount++;
            return PoseFilterUpdateStatus.Accepted;
        }

        /// <summary>
        /// Advances smooth SE(3) + scale interpolation toward the latest accepted target.
        /// Returns true only when CurrentMatrix changed (returns false once converged to target).
        /// </summary>
        public bool Step(float deltaTimeSeconds)
        {
            if (!IsInitialized || IsTrackingPaused || !CoordinateFrameMath.IsFinite(deltaTimeSeconds) || deltaTimeSeconds <= 0f)
            {
                return false;
            }

            if (IsConverged())
            {
                return false;
            }

            float dt = Mathf.Min(deltaTimeSeconds, 0.25f);
            float tPos = 1f - Mathf.Exp(-Mathf.Max(0.01f, PositionLerpSpeed) * dt);
            float tRot = 1f - Mathf.Exp(-Mathf.Max(0.01f, RotationSlerpSpeed) * dt);
            float tScale = 1f - Mathf.Exp(-Mathf.Max(0.01f, ScaleLerpSpeed) * dt);

            CurrentPosition = Vector3.Lerp(CurrentPosition, TargetPosition, tPos);
            CurrentRotation = Quaternion.Slerp(CurrentRotation, AlignHemisphere(CurrentRotation, TargetRotation), tRot).normalized;
            CurrentScale = Mathf.Lerp(CurrentScale, TargetScale, tScale);

            if (IsConverged())
            {
                CurrentPosition = TargetPosition;
                CurrentRotation = TargetRotation;
                CurrentScale = TargetScale;
            }

            CurrentMatrix = CoordinateFrameMath.ComposeSimilarity(CurrentPosition, CurrentRotation, CurrentScale);
            return true;
        }

        public bool IsConverged(float posEpsMeters = 1e-4f, float rotEpsDegrees = 0.02f, float scaleEps = 1e-4f)
        {
            if (!IsInitialized) return true;
            return Vector3.Distance(CurrentPosition, TargetPosition) <= posEpsMeters &&
                   Quaternion.Angle(CurrentRotation, TargetRotation) <= rotEpsDegrees &&
                   Mathf.Abs(CurrentScale - TargetScale) <= scaleEps;
        }

        private void ApplyImmediate(Vector3 pos, Quaternion rot, float scale, float confidence)
        {
            IsInitialized = true;
            CurrentPosition = TargetPosition = pos;
            CurrentRotation = TargetRotation = rot.normalized;
            CurrentScale = TargetScale = scale;
            LastConfidence = confidence;
            CurrentMatrix = CoordinateFrameMath.ComposeSimilarity(CurrentPosition, CurrentRotation, CurrentScale);
        }

        private void ClearPendingOutlier()
        {
            hasPendingOutlier = false;
            consecutiveConsistentOutliers = 0;
        }

        private static Quaternion AlignHemisphere(Quaternion reference, Quaternion candidate)
        {
            float dot = reference.x * candidate.x + reference.y * candidate.y +
                        reference.z * candidate.z + reference.w * candidate.w;
            return dot < 0f
                ? new Quaternion(-candidate.x, -candidate.y, -candidate.z, -candidate.w)
                : candidate;
        }
    }
}
