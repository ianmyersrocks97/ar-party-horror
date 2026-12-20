using System;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Physical hardware volume button input mapped for hands-free play (locked 2026-11-10).</summary>
    public enum HardwareVolumeButton
    {
        VolumeUp,
        VolumeDown
    }

    /// <summary>Locked hardware button action resolved by <see cref="SpatialMotionDetector.EvaluateHardwareButton"/>.</summary>
    public enum HardwareAction
    {
        None,
        BatterySwapOrQuickUse,
        CaptureProof
    }

    /// <summary>Per-sample pose-derived motion telemetry (value type for zero per-frame heap allocation).</summary>
    [Serializable]
    public struct SpatialMotionSnapshot
    {
        public float TimeSec;
        public Vector3 RoomPosition;
        public Quaternion RoomRotation;
        public float SpeedMps;
        public float StillnessSeconds;
        public bool IsStill;
        public float LateralImpulseMeters;
        public bool SidestepDetected;
        public float VerticalDipMeters;
        public bool CrouchDetected;
        public bool IsCrouching;
    }

    /// <summary>Per-sample IMU gesture detection result (value type for zero per-frame heap allocation).</summary>
    [Serializable]
    public struct ImuGestureResult
    {
        public float TimeSec;
        public float DownwardPitchArcDeg;
        public float PeakPitchRateDegPerSec;
        public bool SlashDetected;
        public float ForwardAccelG;
        public bool PokeDetected;
    }

    /// <summary>Camera gaze + proximity auto-dwell lock evaluation result (zero touchscreen hold required).</summary>
    [Serializable]
    public struct GazeLockState
    {
        public bool inRange;
        public bool inCone;
        public bool locked;
        public float dwellSeconds;
        public bool cancelled;
        public float distanceMeters;
        public float angleDeg;
    }

    /// <summary>Reusable per-target dwell tracker so presenters can evaluate multiple anchors without allocations.</summary>
    [Serializable]
    public struct GazeDwellTracker
    {
        public bool engaged;
        public float dwellSeconds;

        public void Reset()
        {
            engaged = false;
            dwellSeconds = 0f;
        }
    }

    /// <summary>
    /// Pure-C# helper for extracting active charge telegraphs from server snapshots (EditMode testable).
    /// </summary>
    public static class SpatialHandsFreeLogic
    {
        public static bool ShouldDispatchPhysicalSidestep(MinotaurView view, SpatialMotionSnapshot motion) =>
            motion.SidestepDetected && view?.IsWave13Haunt != true;

        public static bool HasActiveChargeTarget(JObject snap, string myPlayerId, out float hitInSeconds)
        {
            hitInSeconds = 0f;
            if (snap == null) return false;

            string resolvedMyId = myPlayerId;
            if (string.IsNullOrEmpty(resolvedMyId))
            {
                var youObj = snap["you"] as JObject;
                if (youObj != null && youObj["id"] is JValue idVal && idVal.Type == JTokenType.String)
                {
                    resolvedMyId = (string)idVal.Value;
                }
            }
            if (string.IsNullOrEmpty(resolvedMyId)) return false;

            var hauntObj = snap["haunt"] as JObject;
            if (hauntObj == null) return false;

            var attacks = hauntObj["attacks"] as JArray;
            if (attacks == null || attacks.Count == 0) return false;

            bool found = false;
            float soonest = float.MaxValue;
            for (int i = 0; i < attacks.Count; i++)
            {
                var atk = attacks[i] as JObject;
                if (atk == null) continue;

                string targetId = null;
                if (atk["targetId"] is JValue tgtVal && tgtVal.Type == JTokenType.String)
                {
                    targetId = (string)tgtVal.Value;
                }
                if (!string.Equals(targetId, resolvedMyId, StringComparison.Ordinal)) continue;

                float hitInMs = 0f;
                if (atk["hitInMs"] is JValue msVal && msVal.Value != null)
                {
                    if (msVal.Type == JTokenType.Integer || msVal.Type == JTokenType.Float)
                    {
                        try
                        {
                            double d = Convert.ToDouble(msVal.Value);
                            if (!double.IsNaN(d) && !double.IsInfinity(d))
                            {
                                hitInMs = (float)Math.Max(0.0, d);
                            }
                        }
                        catch
                        {
                            hitInMs = 0f;
                        }
                    }
                }

                float sec = hitInMs * 0.001f;
                if (!found || sec < soonest)
                {
                    soonest = sec;
                    found = true;
                }
            }

            if (found)
            {
                hitInSeconds = soonest;
            }
            return found;
        }
    }

    /// <summary>
    /// Pure-C# deterministic motion, IMU gesture, camera gaze auto-dwell, and hardware button detector.
    /// Zero Unity runtime dependencies and zero per-sample heap allocations; fully EditMode testable.
    /// </summary>
    public sealed class SpatialMotionDetector
    {
        public const float GravityMps2 = 9.80665f;

        // Locked motion thresholds
        public const float DefaultStillSpeedThresholdMps = 0.15f;
        public const float DefaultSidestepDistanceMeters = 0.45f;
        public const float DefaultSidestepWindowSeconds = 0.6f;
        public const float DefaultSidestepCooldownSeconds = 1.0f;
        public const float DefaultCrouchDipMeters = 0.28f;
        public const float DefaultCrouchReleaseDipMeters = 0.18f;
        public const float DefaultCrouchCooldownSeconds = 0.8f;

        // Locked IMU gesture thresholds
        public const float DefaultSlashMinArcDeg = 60f;
        public const float DefaultSlashMinPitchRateDegPerSec = 160f;
        public const float DefaultSlashCooldownSeconds = 1.5f;
        public const float DefaultPokeMinForwardAccelG = 1.4f;
        public const float DefaultPokeMaxShakeAngularSpeedDegPerSec = 220f;
        public const float DefaultPokeMaxOffAxisAccelG = 1.1f;
        public const float DefaultPokeCooldownSeconds = 1.5f;

        // Locked gaze + proximity auto-dwell thresholds
        public const float DefaultGazeMaxDistanceMeters = 2.0f;
        public const float DefaultGazeDistanceHysteresisMeters = 0.35f; // 2.0m -> 2.35m cancel
        public const float DefaultGazeMaxAngleDeg = 25f;
        public const float DefaultGazeAngleHysteresisDeg = 7f;         // 25 deg -> 32 deg cancel
        public const float DefaultGazeRequiredDwellSeconds = 1.5f;

        // Locked hardware volume button cooldowns (2026-11-10)
        public const float DefaultVolumeUpCooldownSeconds = 2.0f;
        public const float DefaultVolumeDownCooldownSeconds = 1.5f;

        private const int PoseWindowCapacity = 64;
        private const float MaxPoseSampleGapSeconds = 1.0f;
        private const float MaxImuSampleGapSeconds = 0.35f;
        private const float SlashActiveMinPitchRateDegPerSec = 25f;
        private const float ShakeSignFlipAccelG = 0.85f;
        private const float ShakeWindowSeconds = 0.35f;

        private struct PoseSample
        {
            public Vector3 Position;
            public Quaternion Rotation;
            public float TimeSec;
        }

        // Configurable thresholds
        public float StillSpeedThresholdMps = DefaultStillSpeedThresholdMps;
        public float SidestepDistanceMeters = DefaultSidestepDistanceMeters;
        public float SidestepWindowSeconds = DefaultSidestepWindowSeconds;
        public float SidestepCooldownSeconds = DefaultSidestepCooldownSeconds;
        public float CrouchDipMeters = DefaultCrouchDipMeters;
        public float CrouchReleaseDipMeters = DefaultCrouchReleaseDipMeters;
        public float CrouchCooldownSeconds = DefaultCrouchCooldownSeconds;

        public float SlashMinArcDeg = DefaultSlashMinArcDeg;
        public float SlashMinPitchRateDegPerSec = DefaultSlashMinPitchRateDegPerSec;
        public float SlashCooldownSeconds = DefaultSlashCooldownSeconds;
        public float PokeMinForwardAccelG = DefaultPokeMinForwardAccelG;
        public float PokeMaxShakeAngularSpeedDegPerSec = DefaultPokeMaxShakeAngularSpeedDegPerSec;
        public float PokeMaxOffAxisAccelG = DefaultPokeMaxOffAxisAccelG;
        public float PokeCooldownSeconds = DefaultPokeCooldownSeconds;

        public float GazeDistanceHysteresisMeters = DefaultGazeDistanceHysteresisMeters;
        public float GazeAngleHysteresisDeg = DefaultGazeAngleHysteresisDeg;

        public float VolumeUpCooldownSeconds = DefaultVolumeUpCooldownSeconds;
        public float VolumeDownCooldownSeconds = DefaultVolumeDownCooldownSeconds;

        // Ring buffer for sliding pose window (pre-allocated, zero GC)
        private readonly PoseSample[] _poseRing = new PoseSample[PoseWindowCapacity];
        private int _poseHead;
        private int _poseCount;
        private bool _hasLastPose;
        private PoseSample _lastPose;

        // Pose-derived running state
        private float _stillnessSeconds;
        private float _standingHeightMeters;
        private bool _hasStandingHeight;
        private bool _isCrouching;
        private float _nextSidestepAllowedAt = float.NegativeInfinity;
        private float _nextCrouchAllowedAt = float.NegativeInfinity;
        private SpatialMotionSnapshot _lastMotion;

        // IMU running state
        private bool _hasLastImu;
        private float _lastImuTimeSec;
        private float _slashArcDeg;
        private float _slashPeakPitchRateDegPerSec;
        private float _nextSlashAllowedAt = float.NegativeInfinity;
        private float _nextPokeAllowedAt = float.NegativeInfinity;
        private int _lastAccelZSign;
        private int _recentAccelZFlips;
        private float _lastAccelZFlipTimeSec = float.NegativeInfinity;

        // Gaze running state
        private GazeDwellTracker _defaultGazeTracker;

        // Hardware volume button cooldowns
        private float _nextVolumeUpAllowedAt = float.NegativeInfinity;
        private float _nextVolumeDownAllowedAt = float.NegativeInfinity;

        public SpatialMotionSnapshot LastMotion => _lastMotion;
        public float StandingHeightMeters => _standingHeightMeters;
        public float StillnessSeconds => _stillnessSeconds;
        public bool IsCrouching => _isCrouching;

        /// <summary>Resets all sliding windows, baselines, dwell, and cooldown timers.</summary>
        public void Reset()
        {
            _poseHead = 0;
            _poseCount = 0;
            _hasLastPose = false;
            _stillnessSeconds = 0f;
            _standingHeightMeters = 0f;
            _hasStandingHeight = false;
            _isCrouching = false;
            _nextSidestepAllowedAt = float.NegativeInfinity;
            _nextCrouchAllowedAt = float.NegativeInfinity;
            _lastMotion = default(SpatialMotionSnapshot);

            _hasLastImu = false;
            _lastImuTimeSec = 0f;
            _slashArcDeg = 0f;
            _slashPeakPitchRateDegPerSec = 0f;
            _nextSlashAllowedAt = float.NegativeInfinity;
            _nextPokeAllowedAt = float.NegativeInfinity;
            _lastAccelZSign = 0;
            _recentAccelZFlips = 0;
            _lastAccelZFlipTimeSec = float.NegativeInfinity;

            _defaultGazeTracker.Reset();

            _nextVolumeUpAllowedAt = float.NegativeInfinity;
            _nextVolumeDownAllowedAt = float.NegativeInfinity;
        }

        /// <summary>Clears the active gaze auto-dwell state without resetting motion baselines.</summary>
        public void ResetGazeDwell()
        {
            _defaultGazeTracker.Reset();
        }

        /// <summary>
        /// Ingests a room-space pose sample and computes horizontal speed, stillness duration,
        /// lateral sidestep impulse, and vertical crouch dip.
        /// </summary>
        public SpatialMotionSnapshot SamplePose(Vector3 roomPos, Quaternion roomRot, float timeSec)
        {
            if (!IsFinite(roomPos) || !IsFinite(roomRot) || float.IsNaN(timeSec) || float.IsInfinity(timeSec))
            {
                return _lastMotion;
            }

            Quaternion normRot = NormalizeSafe(roomRot);

            if (!_hasLastPose)
            {
                _hasLastPose = true;
                _lastPose = new PoseSample { Position = roomPos, Rotation = normRot, TimeSec = timeSec };
                PushPoseSample(_lastPose);
                _standingHeightMeters = roomPos.y;
                _hasStandingHeight = true;
                _stillnessSeconds = 0f;
                _isCrouching = false;

                _lastMotion = new SpatialMotionSnapshot
                {
                    TimeSec = timeSec,
                    RoomPosition = roomPos,
                    RoomRotation = normRot,
                    SpeedMps = 0f,
                    StillnessSeconds = 0f,
                    IsStill = true,
                    LateralImpulseMeters = 0f,
                    SidestepDetected = false,
                    VerticalDipMeters = 0f,
                    CrouchDetected = false,
                    IsCrouching = false
                };
                return _lastMotion;
            }

            float dt = timeSec - _lastPose.TimeSec;
            if (dt <= 0f)
            {
                return _lastMotion;
            }

            // If tracking resumed after a large time gap, reset sliding speed/stillness continuity.
            if (dt > MaxPoseSampleGapSeconds)
            {
                _poseHead = 0;
                _poseCount = 0;
                _stillnessSeconds = 0f;
                _lastPose = new PoseSample { Position = roomPos, Rotation = normRot, TimeSec = timeSec };
                PushPoseSample(_lastPose);
                if (!_hasStandingHeight || roomPos.y > _standingHeightMeters)
                {
                    _standingHeightMeters = roomPos.y;
                    _hasStandingHeight = true;
                }
                float gapDip = Mathf.Max(0f, _standingHeightMeters - roomPos.y);
                _lastMotion = new SpatialMotionSnapshot
                {
                    TimeSec = timeSec,
                    RoomPosition = roomPos,
                    RoomRotation = normRot,
                    SpeedMps = 0f,
                    StillnessSeconds = 0f,
                    IsStill = true,
                    LateralImpulseMeters = 0f,
                    SidestepDetected = false,
                    VerticalDipMeters = gapDip,
                    CrouchDetected = false,
                    IsCrouching = _isCrouching
                };
                return _lastMotion;
            }

            // 1. Horizontal speed & stillness accumulation
            float dx = roomPos.x - _lastPose.Position.x;
            float dz = roomPos.z - _lastPose.Position.z;
            float horizDist = Mathf.Sqrt(dx * dx + dz * dz);
            float speedMps = dt > 1e-5f ? horizDist / dt : 0f;
            bool isStill = speedMps <= StillSpeedThresholdMps;

            if (isStill)
            {
                _stillnessSeconds += dt;
            }
            else
            {
                _stillnessSeconds = 0f;
            }

            // 2. Lateral sidestep impulse perpendicular to camera forward over sliding window (<= 0.6s)
            Vector3 fwd = normRot * Vector3.forward;
            fwd.y = 0f;
            if (fwd.sqrMagnitude < 1e-6f)
            {
                fwd = Vector3.forward;
            }
            else
            {
                fwd.Normalize();
            }
            Vector3 lateralAxis = Vector3.Cross(Vector3.up, fwd);
            if (lateralAxis.sqrMagnitude < 1e-6f)
            {
                lateralAxis = Vector3.right;
            }
            else
            {
                lateralAxis.Normalize();
            }

            float minWindowTime = timeSec - Mathf.Max(0.05f, SidestepWindowSeconds);
            float maxLateralMeters = 0f;
            for (int i = 0; i < _poseCount; i++)
            {
                int idx = (_poseHead - 1 - i + PoseWindowCapacity) % PoseWindowCapacity;
                PoseSample sample = _poseRing[idx];
                if (sample.TimeSec < minWindowTime) break;

                float sdx = roomPos.x - sample.Position.x;
                float sdz = roomPos.z - sample.Position.z;
                float lateralProj = Mathf.Abs(sdx * lateralAxis.x + sdz * lateralAxis.z);
                if (lateralProj > maxLateralMeters)
                {
                    maxLateralMeters = lateralProj;
                }
            }

            bool sidestepDetected = false;
            if (maxLateralMeters >= SidestepDistanceMeters && timeSec >= _nextSidestepAllowedAt)
            {
                sidestepDetected = true;
                _nextSidestepAllowedAt = timeSec + Mathf.Max(0f, SidestepCooldownSeconds);
            }

            // 3. Vertical crouch dip below rolling standing height (baseline freezes during dip so sustained crouch holds)
            if (!_hasStandingHeight)
            {
                _standingHeightMeters = roomPos.y;
                _hasStandingHeight = true;
            }
            else if (roomPos.y > _standingHeightMeters)
            {
                _standingHeightMeters = Mathf.Lerp(_standingHeightMeters, roomPos.y, Mathf.Clamp01(dt * 1.5f));
            }
            else if (!_isCrouching && (_standingHeightMeters - roomPos.y) <= 0.08f)
            {
                _standingHeightMeters = Mathf.Lerp(_standingHeightMeters, roomPos.y, Mathf.Clamp01(dt * 0.25f));
            }

            float verticalDipMeters = Mathf.Max(0f, _standingHeightMeters - roomPos.y);
            bool crouchDetected = false;
            if (!_isCrouching && verticalDipMeters >= CrouchDipMeters)
            {
                _isCrouching = true;
                if (timeSec >= _nextCrouchAllowedAt)
                {
                    crouchDetected = true;
                    _nextCrouchAllowedAt = timeSec + Mathf.Max(0f, CrouchCooldownSeconds);
                }
            }
            else if (_isCrouching && verticalDipMeters <= CrouchReleaseDipMeters)
            {
                _isCrouching = false;
            }

            _lastPose = new PoseSample { Position = roomPos, Rotation = normRot, TimeSec = timeSec };
            PushPoseSample(_lastPose);

            _lastMotion = new SpatialMotionSnapshot
            {
                TimeSec = timeSec,
                RoomPosition = roomPos,
                RoomRotation = normRot,
                SpeedMps = speedMps,
                StillnessSeconds = _stillnessSeconds,
                IsStill = isStill,
                LateralImpulseMeters = maxLateralMeters,
                SidestepDetected = sidestepDetected,
                VerticalDipMeters = verticalDipMeters,
                CrouchDetected = crouchDetected,
                IsCrouching = _isCrouching
            };
            return _lastMotion;
        }

        /// <summary>
        /// Ingests phone IMU readings (<paramref name="angularVelocityDegPerSec"/> with +X = downward pitch,
        /// <paramref name="linearAccelMps2"/> gravity-removed with +Z = forward thrust).
        /// Detects Overhead Slash (&gt; 60 deg downward pitch arc at &gt; 160 deg/s, 1.5s cooldown) and
        /// Forward Poke / Thrust (&gt;= 1.4g forward accel without rapid shake, 1.5s cooldown).
        /// </summary>
        public ImuGestureResult SampleImu(Vector3 angularVelocityDegPerSec, Vector3 linearAccelMps2, float timeSec)
        {
            var result = new ImuGestureResult { TimeSec = timeSec };
            if (!IsFinite(angularVelocityDegPerSec) || !IsFinite(linearAccelMps2) ||
                float.IsNaN(timeSec) || float.IsInfinity(timeSec))
            {
                return result;
            }

            float dt = 0f;
            if (_hasLastImu)
            {
                dt = timeSec - _lastImuTimeSec;
                if (dt < 0f)
                {
                    return result;
                }
            }
            else
            {
                _hasLastImu = true;
            }
            _lastImuTimeSec = timeSec;

            // ---- Overhead Slash (downward pitch arc > 60 deg, pitch rate > 160 deg/s, 1.5s cooldown) ----
            float downwardPitchRate = angularVelocityDegPerSec.x;
            if (dt > MaxImuSampleGapSeconds || downwardPitchRate < SlashActiveMinPitchRateDegPerSec)
            {
                _slashArcDeg = 0f;
                _slashPeakPitchRateDegPerSec = 0f;
            }
            else if (dt > 0f)
            {
                _slashArcDeg += downwardPitchRate * dt;
                if (downwardPitchRate > _slashPeakPitchRateDegPerSec)
                {
                    _slashPeakPitchRateDegPerSec = downwardPitchRate;
                }
            }

            result.DownwardPitchArcDeg = _slashArcDeg;
            result.PeakPitchRateDegPerSec = _slashPeakPitchRateDegPerSec;

            if (_slashArcDeg > SlashMinArcDeg &&
                _slashPeakPitchRateDegPerSec > SlashMinPitchRateDegPerSec &&
                downwardPitchRate > SlashMinPitchRateDegPerSec &&
                timeSec >= _nextSlashAllowedAt)
            {
                result.SlashDetected = true;
                _nextSlashAllowedAt = timeSec + Mathf.Max(0f, SlashCooldownSeconds);
                _slashArcDeg = 0f;
                _slashPeakPitchRateDegPerSec = 0f;
            }

            // ---- Forward Poke / Thrust (forward accel >= 1.4g without rapid shake, 1.5s cooldown) ----
            float forwardAccelG = linearAccelMps2.z / GravityMps2;
            result.ForwardAccelG = forwardAccelG;

            // Track rapid alternating Z-axis reversals to distinguish shaking from a clean forward poke
            if (timeSec - _lastAccelZFlipTimeSec > ShakeWindowSeconds)
            {
                _recentAccelZFlips = 0;
            }

            int currentZSign = 0;
            if (forwardAccelG >= ShakeSignFlipAccelG) currentZSign = 1;
            else if (forwardAccelG <= -ShakeSignFlipAccelG) currentZSign = -1;

            if (currentZSign != 0 && _lastAccelZSign != 0 && currentZSign != _lastAccelZSign)
            {
                _recentAccelZFlips++;
                _lastAccelZFlipTimeSec = timeSec;
            }
            if (currentZSign != 0)
            {
                _lastAccelZSign = currentZSign;
            }

            float offAxisAccelG = Mathf.Sqrt(linearAccelMps2.x * linearAccelMps2.x + linearAccelMps2.y * linearAccelMps2.y) / GravityMps2;
            float angularSpeedDeg = angularVelocityDegPerSec.magnitude;
            bool isRapidShake = _recentAccelZFlips >= 2 ||
                                angularSpeedDeg > PokeMaxShakeAngularSpeedDegPerSec ||
                                offAxisAccelG > PokeMaxOffAxisAccelG;

            if (forwardAccelG >= PokeMinForwardAccelG &&
                !isRapidShake &&
                timeSec >= _nextPokeAllowedAt)
            {
                result.PokeDetected = true;
                _nextPokeAllowedAt = timeSec + Mathf.Max(0f, PokeCooldownSeconds);
            }

            return result;
        }

        /// <summary>
        /// Evaluates camera gaze + proximity auto-dwell on the default internal tracker.
        /// Accumulates dwell automatically while the player stands within <paramref name="maxDistanceMeters"/>
        /// and aims within <paramref name="maxAngleDeg"/>; immediately signals <c>cancelled</c> on walk-away
        /// (&gt; maxDistance + 0.35m = 2.35m) or look-away (&gt; maxAngle + 7 deg = 32 deg).
        /// </summary>
        public GazeLockState EvaluateGazeDwell(
            Vector3 playerPos,
            Vector3 cameraForward,
            Vector3 targetPos,
            float deltaTimeSec,
            bool isStill,
            float maxDistanceMeters = DefaultGazeMaxDistanceMeters,
            float maxAngleDeg = DefaultGazeMaxAngleDeg,
            float requiredDwellSeconds = DefaultGazeRequiredDwellSeconds,
            bool requireStillness = true)
        {
            return EvaluateGazeDwell(
                ref _defaultGazeTracker,
                playerPos,
                cameraForward,
                targetPos,
                deltaTimeSec,
                isStill,
                maxDistanceMeters,
                maxAngleDeg,
                requiredDwellSeconds,
                requireStillness);
        }

        /// <summary>
        /// Evaluates camera gaze + proximity auto-dwell using a caller-owned <see cref="GazeDwellTracker"/>.
        /// </summary>
        public GazeLockState EvaluateGazeDwell(
            ref GazeDwellTracker tracker,
            Vector3 playerPos,
            Vector3 cameraForward,
            Vector3 targetPos,
            float deltaTimeSec,
            bool isStill,
            float maxDistanceMeters = DefaultGazeMaxDistanceMeters,
            float maxAngleDeg = DefaultGazeMaxAngleDeg,
            float requiredDwellSeconds = DefaultGazeRequiredDwellSeconds,
            bool requireStillness = true)
        {
            var state = new GazeLockState();
            if (!IsFinite(playerPos) || !IsFinite(cameraForward) || !IsFinite(targetPos))
            {
                if (tracker.engaged)
                {
                    tracker.Reset();
                    state.cancelled = true;
                }
                return state;
            }

            float dt = float.IsNaN(deltaTimeSec) || float.IsInfinity(deltaTimeSec) ? 0f : Mathf.Max(0f, deltaTimeSec);
            float reqDwell = Mathf.Max(0.05f, requiredDwellSeconds);
            float acquireDist = Mathf.Max(0.05f, maxDistanceMeters);
            float cancelDist = acquireDist + Mathf.Max(0f, GazeDistanceHysteresisMeters);
            float acquireAngle = Mathf.Clamp(maxAngleDeg, 1f, 180f);
            float cancelAngle = Mathf.Clamp(acquireAngle + Mathf.Max(0f, GazeAngleHysteresisDeg), acquireAngle, 180f);

            Vector3 toTarget = targetPos - playerPos;
            float dist = toTarget.magnitude;
            float angleDeg;
            if (dist < 1e-4f)
            {
                angleDeg = 0f;
            }
            else if (cameraForward.sqrMagnitude < 1e-6f)
            {
                angleDeg = 180f;
            }
            else
            {
                angleDeg = Vector3.Angle(cameraForward.normalized, toTarget / dist);
            }

            state.distanceMeters = dist;
            state.angleDeg = angleDeg;

            bool stillnessOk = !requireStillness || isStill;

            if (!tracker.engaged)
            {
                state.inRange = dist <= acquireDist;
                state.inCone = angleDeg <= acquireAngle;

                if (state.inRange && state.inCone && stillnessOk)
                {
                    tracker.engaged = true;
                    tracker.dwellSeconds = dt;
                    state.dwellSeconds = tracker.dwellSeconds;
                    state.locked = tracker.dwellSeconds >= reqDwell;
                    state.cancelled = false;
                }
                else
                {
                    tracker.dwellSeconds = 0f;
                    state.dwellSeconds = 0f;
                    state.locked = false;
                    state.cancelled = false;
                }
            }
            else
            {
                bool walkedAway = dist > cancelDist;
                bool lookedAway = angleDeg > cancelAngle;

                if (walkedAway || lookedAway || !stillnessOk)
                {
                    tracker.Reset();
                    state.inRange = dist <= acquireDist;
                    state.inCone = angleDeg <= acquireAngle;
                    state.dwellSeconds = 0f;
                    state.locked = false;
                    state.cancelled = true;
                }
                else
                {
                    tracker.dwellSeconds += dt;
                    state.inRange = true;
                    state.inCone = true;
                    state.dwellSeconds = tracker.dwellSeconds;
                    state.locked = tracker.dwellSeconds >= reqDwell;
                    state.cancelled = false;
                }
            }

            return state;
        }

        /// <summary>
        /// Locked 2026-11-10 hardware volume button mapping:
        /// VolumeUp -&gt; BatterySwapOrQuickUse (2.0s cooldown), VolumeDown -&gt; CaptureProof (1.5s cooldown).
        /// </summary>
        public HardwareAction EvaluateHardwareButton(HardwareVolumeButton button, float timeSec)
        {
            if (float.IsNaN(timeSec) || float.IsInfinity(timeSec))
            {
                return HardwareAction.None;
            }

            if (button == HardwareVolumeButton.VolumeUp)
            {
                if (timeSec >= _nextVolumeUpAllowedAt)
                {
                    _nextVolumeUpAllowedAt = timeSec + Mathf.Max(0f, VolumeUpCooldownSeconds);
                    return HardwareAction.BatterySwapOrQuickUse;
                }
                return HardwareAction.None;
            }

            if (button == HardwareVolumeButton.VolumeDown)
            {
                if (timeSec >= _nextVolumeDownAllowedAt)
                {
                    _nextVolumeDownAllowedAt = timeSec + Mathf.Max(0f, VolumeDownCooldownSeconds);
                    return HardwareAction.CaptureProof;
                }
                return HardwareAction.None;
            }

            return HardwareAction.None;
        }

        private void PushPoseSample(PoseSample sample)
        {
            _poseRing[_poseHead] = sample;
            _poseHead = (_poseHead + 1) % PoseWindowCapacity;
            if (_poseCount < PoseWindowCapacity)
            {
                _poseCount++;
            }
        }

        private static Quaternion NormalizeSafe(Quaternion q)
        {
            float magSq = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
            if (magSq < 1e-8f) return Quaternion.identity;
            float inv = 1f / Mathf.Sqrt(magSq);
            return new Quaternion(q.x * inv, q.y * inv, q.z * inv, q.w * inv);
        }

        private static bool IsFinite(Vector3 v)
        {
            return !(float.IsNaN(v.x) || float.IsInfinity(v.x) ||
                     float.IsNaN(v.y) || float.IsInfinity(v.y) ||
                     float.IsNaN(v.z) || float.IsInfinity(v.z));
        }

        private static bool IsFinite(Quaternion q)
        {
            return !(float.IsNaN(q.x) || float.IsInfinity(q.x) ||
                     float.IsNaN(q.y) || float.IsInfinity(q.y) ||
                     float.IsNaN(q.z) || float.IsInfinity(q.z) ||
                     float.IsNaN(q.w) || float.IsInfinity(q.w));
        }
    }

    /// <summary>
    /// Hands-free location-based AR spatial input controller:
    /// reads <see cref="IRoomPoseSource"/> + IMU gyro/accelerometer + hardware volume keys,
    /// emits clean physical gesture/motion events, and auto-forwards physical sidesteps during
    /// active charge telegraphs when not gated by ALL-STOP, host pause, or tracking loss.
    /// Keeps touchscreen strictly minimal (leaving only permanent ALL-STOP / host RESUME on screen during play).
    /// </summary>
    public sealed class SpatialArHandsFreeController : MonoBehaviour
    {
        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;

        [Header("Hands-Free Behavior")]
        [SerializeField] private bool handsFreeEnabled = true;
        [SerializeField] private bool autoForwardSidestepOnCharge = true;
        [SerializeField] private bool requireRoomLocalization = false;
        [SerializeField] private bool enableImuGestures = true;
        [SerializeField] private bool enableEditorVolumeKeySimulation = true;

        // ---- events ----
        public event Action<float> OnPhysicalSidestep;
        public event Action<float> OnPhysicalCrouch;
        public event Action<float> OnPhoneSlash;
        public event Action<float> OnPhonePoke;
        public event Action<bool, float> OnStillnessChanged;
        public event Action OnVolumeUpBatterySwap;
        public event Action OnVolumeDownCapture;
        public event Action<SpatialMotionSnapshot> OnPoseMotionTelemetry;

        // ---- internal state ----
        private readonly SpatialMotionDetector _detector = new SpatialMotionDetector();
        private IRoomPoseSource _customPoseSource;
        private bool _wired;
        private bool _gyroEnabled;
        private bool _hasLastStillState;
        private bool _lastIsStill;
        private bool _meDowned;
        private bool _chargeAimedAtMe;
        private float _chargeExpiresAt;
        private string _myId;
        private Vector3 _gravityEstimate = new Vector3(0f, -1f, 0f);
        private bool _hasGravityEstimate;

        public bool HandsFreeEnabled
        {
            get => handsFreeEnabled;
            set => handsFreeEnabled = value;
        }

        /// <summary>
        /// True when a native Android volume-key bridge has been registered or has delivered a key event.
        /// Defaults to false so presenters can expose a compact fallback control when no Activity bridge is present.
        /// </summary>
        public bool HasNativeVolumeBridge { get; set; }

        public SpatialMotionDetector Detector => _detector;
        public SpatialMotionSnapshot LastMotion => _detector.LastMotion;
        public bool IsChargeAimedAtMe => _chargeAimedAtMe && Time.realtimeSinceStartup <= _chargeExpiresAt;
        public bool IsActionsGated => ComputeActionsGated();

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null)
        {
            Unwire();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            Wire();
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
        }

        /// <summary>Overrides the room pose source (useful for tests or custom spatial adapters).</summary>
        public void SetPoseSource(IRoomPoseSource source)
        {
            _customPoseSource = source;
        }

        /// <summary>
        /// Evaluates camera gaze + proximity auto-dwell against a room-space target position using the latest tracked pose.
        /// </summary>
        public GazeLockState EvaluateGazeDwell(
            Vector3 targetRoomPos,
            float deltaTimeSec,
            float maxDistanceMeters = SpatialMotionDetector.DefaultGazeMaxDistanceMeters,
            float maxAngleDeg = SpatialMotionDetector.DefaultGazeMaxAngleDeg,
            float requiredDwellSeconds = SpatialMotionDetector.DefaultGazeRequiredDwellSeconds,
            bool requireStillness = true)
        {
            if (!handsFreeEnabled || ComputeActionsGated())
            {
                _detector.ResetGazeDwell();
                return default(GazeLockState);
            }

            SpatialMotionSnapshot last = _detector.LastMotion;
            Vector3 camForward = last.RoomRotation * Vector3.forward;
            return _detector.EvaluateGazeDwell(
                last.RoomPosition,
                camForward,
                targetRoomPos,
                deltaTimeSec,
                last.IsStill,
                maxDistanceMeters,
                maxAngleDeg,
                requiredDwellSeconds,
                requireStillness);
        }

        /// <summary>
        /// Direct entry point for Android hardware volume key bridges or automated tests.
        /// Respects <see cref="HandsFreeEnabled"/> and gameplay gating.
        /// </summary>
        public HardwareAction InjectHardwareVolumeButton(HardwareVolumeButton button)
        {
            if (!handsFreeEnabled || ComputeActionsGated())
            {
                return HardwareAction.None;
            }

            HardwareAction action = _detector.EvaluateHardwareButton(button, Time.realtimeSinceStartup);
            DispatchHardwareAction(action);
            return action;
        }

        /// <summary>UnitySendMessage-compatible callback for Android Activity <c>dispatchKeyEvent</c>.</summary>
        public void OnAndroidVolumeKey(string key)
        {
            HasNativeVolumeBridge = true;
            if (string.IsNullOrEmpty(key)) return;
            if (string.Equals(key, "UP", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(key, "VOLUME_UP", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(key, "24", StringComparison.Ordinal))
            {
                InjectHardwareVolumeButton(HardwareVolumeButton.VolumeUp);
            }
            else if (string.Equals(key, "DOWN", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(key, "VOLUME_DOWN", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(key, "25", StringComparison.Ordinal))
            {
                InjectHardwareVolumeButton(HardwareVolumeButton.VolumeDown);
            }
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();

            if (enableImuGestures && SystemInfo.supportsGyroscope)
            {
                Input.gyro.enabled = true;
                _gyroEnabled = true;
            }

            Wire();
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
        }

        private void OnDisable()
        {
            Unwire();
            _detector.ResetGazeDwell();
            _chargeAimedAtMe = false;
        }

        private void OnDestroy()
        {
            Unwire();
        }

        private void Wire()
        {
            if (_wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.ActionsPausedChanged += OnPausedChanged;
            client.AllStopped += OnAllStop;
            client.LinkStateChanged += OnLinkChanged;
            _wired = true;
        }

        private void Unwire()
        {
            if (!_wired || client == null)
            {
                _wired = false;
                return;
            }
            client.SnapshotReceived -= OnSnapshot;
            client.ActionsPausedChanged -= OnPausedChanged;
            client.AllStopped -= OnAllStop;
            client.LinkStateChanged -= OnLinkChanged;
            _wired = false;
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (paused)
            {
                _detector.ResetGazeDwell();
            }
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            _detector.ResetGazeDwell();
            _chargeAimedAtMe = false;
            _chargeExpiresAt = 0f;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined)
            {
                _detector.ResetGazeDwell();
                _chargeAimedAtMe = false;
                _chargeExpiresAt = 0f;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null)
            {
                _meDowned = false;
                _chargeAimedAtMe = false;
                _chargeExpiresAt = 0f;
                return;
            }

            _meDowned = view.downed;
            if (client != null && !string.IsNullOrEmpty(client.PlayerId))
            {
                _myId = client.PlayerId;
            }

            if (SpatialHandsFreeLogic.HasActiveChargeTarget(view.raw, _myId, out float hitInSec))
            {
                _chargeAimedAtMe = true;
                _chargeExpiresAt = Time.realtimeSinceStartup + Mathf.Max(0.35f, hitInSec + 0.35f);
            }
            else
            {
                _chargeAimedAtMe = false;
                _chargeExpiresAt = 0f;
            }
        }

        private void Update()
        {
            if (!handsFreeEnabled) return;

            float now = Time.realtimeSinceStartup;
            bool gated = ComputeActionsGated();

            if (_chargeAimedAtMe && now > _chargeExpiresAt)
            {
                _chargeAimedAtMe = false;
            }

            // 1. Pose motion sampling (sliding window speed, stillness, sidestep, crouch)
            IRoomPoseSource src = _customPoseSource != null ? _customPoseSource : (IRoomPoseSource)poseSource;
            if (src != null && src.TryGetRoomPose(out Vector3 roomPos, out Quaternion roomRot))
            {
                SpatialMotionSnapshot motion = _detector.SamplePose(roomPos, roomRot, now);
                OnPoseMotionTelemetry?.Invoke(motion);

                if (!_hasLastStillState || motion.IsStill != _lastIsStill)
                {
                    _hasLastStillState = true;
                    _lastIsStill = motion.IsStill;
                    OnStillnessChanged?.Invoke(motion.IsStill, motion.StillnessSeconds);
                }

                if (!gated)
                {
                    // Wave 13 physical dodges are resolved from pose updates on the host.
                    if (SpatialHandsFreeLogic.ShouldDispatchPhysicalSidestep(client?.View, motion))
                    {
                        OnPhysicalSidestep?.Invoke(motion.LateralImpulseMeters);
                        if (autoForwardSidestepOnCharge && _chargeAimedAtMe && client != null)
                        {
                            client.Sidestep();
                        }
                    }

                    if (motion.CrouchDetected)
                    {
                        OnPhysicalCrouch?.Invoke(motion.VerticalDipMeters);
                    }
                }
            }

            // 2. IMU gesture sampling (overhead slash & forward poke)
            if (enableImuGestures && !gated)
            {
                ReadImuSample(out Vector3 angVelDeg, out Vector3 linAccelMps2);
                ImuGestureResult imu = _detector.SampleImu(angVelDeg, linAccelMps2, now);
                if (imu.SlashDetected)
                {
                    OnPhoneSlash?.Invoke(imu.DownwardPitchArcDeg);
                }
                if (imu.PokeDetected)
                {
                    OnPhonePoke?.Invoke(imu.ForwardAccelG);
                }
            }

            // 3. Hardware volume button polling (Editor simulation when enabled; Android uses OnAndroidVolumeKey / Inject)
            if (!gated)
            {
                PollHardwareVolumeButtons(now);
            }
        }

        private void ReadImuSample(out Vector3 angularVelocityDegPerSec, out Vector3 linearAccelMps2)
        {
            if (_gyroEnabled && Input.gyro.enabled)
            {
                // Unity gyroscope rotationRateUnbiased is in rad/s; invert X so downward pitch maps to +X deg/s.
                Vector3 rateRad = Input.gyro.rotationRateUnbiased;
                angularVelocityDegPerSec = new Vector3(-rateRad.x, rateRad.y, rateRad.z) * Mathf.Rad2Deg;

                // userAcceleration is gravity-removed in g units; map phone forward (+Z away from screen) to +Z.
                Vector3 userAccG = Input.gyro.userAcceleration;
                linearAccelMps2 = new Vector3(userAccG.x, userAccG.y, -userAccG.z) * SpatialMotionDetector.GravityMps2;
                return;
            }

            angularVelocityDegPerSec = Vector3.zero;

            // Low-pass gravity filter fallback when gyroscope is unavailable.
            Vector3 rawAccG = Input.acceleration;
            if (!_hasGravityEstimate)
            {
                _gravityEstimate = rawAccG;
                _hasGravityEstimate = true;
            }
            else
            {
                _gravityEstimate = Vector3.Lerp(_gravityEstimate, rawAccG, 0.1f);
            }
            Vector3 linearG = rawAccG - _gravityEstimate;
            linearAccelMps2 = new Vector3(linearG.x, linearG.y, -linearG.z) * SpatialMotionDetector.GravityMps2;
        }

        private void PollHardwareVolumeButtons(float now)
        {
#if UNITY_EDITOR
            if (enableEditorVolumeKeySimulation)
            {
                if (Input.GetKeyDown(KeyCode.PageUp))
                {
                    DispatchHardwareAction(_detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeUp, now));
                }
                if (Input.GetKeyDown(KeyCode.PageDown))
                {
                    DispatchHardwareAction(_detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeDown, now));
                }
            }
#endif
        }

        private void DispatchHardwareAction(HardwareAction action)
        {
            if (action == HardwareAction.BatterySwapOrQuickUse)
            {
                OnVolumeUpBatterySwap?.Invoke();
            }
            else if (action == HardwareAction.CaptureProof)
            {
                OnVolumeDownCapture?.Invoke();
            }
        }

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || tracker == null || !tracker.IsActive) return false;
            RoomGameLocation loc = tracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool ComputeActionsGated()
        {
            if (client == null) return true;
            if (!client.IsJoined) return true;
            if (client.ActionsPaused || client.Stopped || client.HostPaused) return true;
            if (client.LocalTracking != HauntTracking.Tracking) return true;
            if (_meDowned) return true;
            return LocalizationLost();
        }
    }
}
