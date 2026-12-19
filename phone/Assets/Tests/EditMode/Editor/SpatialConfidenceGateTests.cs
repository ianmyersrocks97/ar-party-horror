#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Spatial.Engine;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class SpatialConfidenceGateTests
    {
        [Test]
        public void HysteresisTransitions_UnlocalizedToLockedToDegradedToLostAndRecovery()
        {
            var gate = new SpatialConfidenceGate(new SpatialConfidenceGateConfig
            {
                MinLockInliers = 20,
                MinMaintainInliers = 14,
                MaxLockReprojectionPixels = 2.5,
                MaxMaintainReprojectionPixels = 3.5,
                MinLockConfidence = 0.35,
                MinMaintainConfidence = 0.20,
                ConsecutiveGoodFramesToLock = 2,
                ConsecutiveBadFramesToDegrade = 2,
                ConsecutiveBadFramesToLose = 4,
                DegradedPoseAgeSeconds = 1.5,
                MaxPoseAgeSeconds = 3.0,
                ImmunityDelaySeconds = 2.5
            });

            Assert.AreEqual(SpatialConfidenceState.Unlocalized, gate.CurrentState);
            Assert.IsFalse(gate.LastSnapshot.IsImmunityEligible);

            // 1st good frame: still Unlocalized (requires 2 consecutive good frames to lock).
            SpatialConfidenceSnapshot s1 = gate.EvaluateObservation(SpatialObservation.Create(36, 1.1, 1.0));
            Assert.AreEqual(SpatialConfidenceState.Unlocalized, s1.State);

            // 2nd consecutive good frame -> Locked.
            SpatialConfidenceSnapshot s2 = gate.EvaluateObservation(SpatialObservation.Create(40, 1.0, 1.5));
            Assert.AreEqual(SpatialConfidenceState.Locked, s2.State);
            Assert.IsFalse(s2.IsImmunityEligible);

            // Hysteresis maintain band: inliers=16 (below MinLock=20, above MinMaintain=14) stays Locked.
            SpatialConfidenceSnapshot sMaintain = gate.EvaluateObservation(SpatialObservation.Create(16, 2.8, 2.0, explicitConfidence: 0.25));
            Assert.AreEqual(SpatialConfidenceState.Locked, sMaintain.State);

            // 1st bad frame: stays Locked (hysteresis prevents single-frame flap).
            SpatialConfidenceSnapshot b1 = gate.EvaluateObservation(SpatialObservation.Create(8, 4.2, 2.2));
            Assert.AreEqual(SpatialConfidenceState.Locked, b1.State);

            // 2nd consecutive bad frame -> Degraded.
            SpatialConfidenceSnapshot b2 = gate.EvaluateObservation(SpatialObservation.Create(6, 4.5, 2.4));
            Assert.AreEqual(SpatialConfidenceState.Degraded, b2.State);
            Assert.IsFalse(b2.IsImmunityEligible);

            // From Degraded, a maintain-only frame (inliers=16 < MinLock=20) must NOT re-lock (counts as 3rd non-lock frame).
            SpatialConfidenceSnapshot weakRecovery = gate.EvaluateObservation(SpatialObservation.Create(16, 2.8, 2.6, explicitConfidence: 0.25));
            Assert.AreEqual(SpatialConfidenceState.Degraded, weakRecovery.State);
            Assert.AreEqual(3, weakRecovery.ConsecutiveBadObservations);

            // 4th consecutive bad/non-lock frame -> Lost at t = 2.8s with full immunity delay remaining.
            SpatialConfidenceSnapshot lost = gate.EvaluateObservation(SpatialObservation.Create(5, 5.0, 2.8));
            Assert.AreEqual(SpatialConfidenceState.Lost, lost.State);
            Assert.IsFalse(lost.IsImmunityEligible);
            Assert.That(lost.ImmunityDelayRemainingSeconds, Is.EqualTo(2.5).Within(1e-6));

            // Recovery from Lost requires 2 consecutive strong Lock-quality frames.
            SpatialConfidenceSnapshot rec1 = gate.EvaluateObservation(SpatialObservation.Create(35, 1.2, 3.1));
            Assert.AreEqual(SpatialConfidenceState.Lost, rec1.State);
            SpatialConfidenceSnapshot rec2 = gate.EvaluateObservation(SpatialObservation.Create(38, 1.0, 3.4));
            Assert.AreEqual(SpatialConfidenceState.Locked, rec2.State);
            Assert.IsFalse(rec2.IsImmunityEligible);
            Assert.That(rec2.ContinuousLossDurationSeconds, Is.EqualTo(0.0).Within(1e-6));
        }

        [Test]
        public void PoseAgeStalenessExpiry_DegradesAndExpiresToLostDeterministically()
        {
            var gate = new SpatialConfidenceGate(new SpatialConfidenceGateConfig
            {
                ConsecutiveGoodFramesToLock = 1,
                DegradedPoseAgeSeconds = 1.5,
                MaxPoseAgeSeconds = 3.0,
                ImmunityDelaySeconds = 2.5
            });

            // Lock at t = 10.0s.
            SpatialConfidenceSnapshot locked = gate.EvaluateObservation(SpatialObservation.Create(45, 0.9, 10.0));
            Assert.AreEqual(SpatialConfidenceState.Locked, locked.State);
            Assert.That(locked.PoseAgeSeconds, Is.EqualTo(0.0).Within(1e-6));

            // At t = 11.4s (age = 1.4s < 1.5s): remains Locked.
            SpatialConfidenceSnapshot fresh = gate.Tick(11.4);
            Assert.AreEqual(SpatialConfidenceState.Locked, fresh.State);
            Assert.That(fresh.PoseAgeSeconds, Is.EqualTo(1.4).Within(1e-6));

            // At t = 11.6s (age = 1.6s >= 1.5s): transitions to Degraded.
            SpatialConfidenceSnapshot degraded = gate.Tick(11.6);
            Assert.AreEqual(SpatialConfidenceState.Degraded, degraded.State);
            Assert.IsFalse(degraded.IsImmunityEligible);

            // At t = 13.0s (age = 3.0s >= MaxPoseAgeSeconds): transitions to Lost with full immunity delay remaining.
            SpatialConfidenceSnapshot expired = gate.Tick(13.0);
            Assert.AreEqual(SpatialConfidenceState.Lost, expired.State);
            Assert.That(expired.PoseAgeSeconds, Is.EqualTo(3.0).Within(1e-6));
            Assert.IsFalse(expired.IsImmunityEligible);
            Assert.That(expired.ImmunityDelayRemainingSeconds, Is.EqualTo(2.5).Within(1e-6));
        }

        [Test]
        public void AntiCheatImmunityDelay_BlocksBriefFlickersAndActivatesOnlyAfterSustainedLoss()
        {
            var defaultConfig = new SpatialConfidenceGateConfig();
            Assert.That(defaultConfig.ImmunityDelaySeconds, Is.EqualTo(2.5).Within(1e-6));

            var gate = new SpatialConfidenceGate(new SpatialConfidenceGateConfig
            {
                ConsecutiveGoodFramesToLock = 1,
                DegradedPoseAgeSeconds = 1.5,
                MaxPoseAgeSeconds = 3.0
            });

            // Lock at t = 20.0s.
            Assert.AreEqual(
                SpatialConfidenceState.Locked,
                gate.EvaluateObservation(SpatialObservation.Create(50, 0.8, 20.0)).State);

            // Simulate sudden camera occlusion / AR interruption at t = 21.0s.
            SpatialConfidenceSnapshot interrupted = gate.NotifyTrackingInterrupted(21.0, "Camera occluded");
            Assert.AreEqual(SpatialConfidenceState.Lost, interrupted.State);
            Assert.IsFalse(interrupted.IsImmunityEligible);
            Assert.That(interrupted.ContinuousLossDurationSeconds, Is.EqualTo(0.0).Within(1e-6));
            Assert.That(interrupted.ImmunityDelayRemainingSeconds, Is.EqualTo(2.5).Within(1e-6));

            // 1.2s later (still < 2.5s delay): immunity MUST remain false.
            SpatialConfidenceSnapshot midDelay = gate.Tick(22.2);
            Assert.AreEqual(SpatialConfidenceState.Lost, midDelay.State);
            Assert.IsFalse(midDelay.IsImmunityEligible);
            Assert.That(midDelay.ContinuousLossDurationSeconds, Is.EqualTo(1.2).Within(1e-6));
            Assert.That(midDelay.ImmunityDelayRemainingSeconds, Is.EqualTo(1.3).Within(1e-6));

            // Brief flicker recovery before delay expires resets timer and never grants immunity.
            SpatialConfidenceSnapshot recoveredEarly = gate.EvaluateObservation(SpatialObservation.Create(45, 1.0, 22.5));
            Assert.AreEqual(SpatialConfidenceState.Locked, recoveredEarly.State);
            Assert.IsFalse(recoveredEarly.IsImmunityEligible);
            Assert.That(recoveredEarly.ContinuousLossDurationSeconds, Is.EqualTo(0.0).Within(1e-6));

            // Sustained tracking loss starting at t = 30.0s.
            gate.NotifyTrackingInterrupted(30.0, "Sustained occlusion");
            Assert.IsFalse(gate.Tick(32.49).IsImmunityEligible);

            // At t = 32.5s (lossDuration == 2.5s >= default ImmunityDelaySeconds): immunity activates.
            SpatialConfidenceSnapshot immune = gate.Tick(32.5);
            Assert.AreEqual(SpatialConfidenceState.Lost, immune.State);
            Assert.IsTrue(immune.IsImmunityEligible);
            Assert.That(immune.ContinuousLossDurationSeconds, Is.EqualTo(2.5).Within(1e-6));
            Assert.That(immune.ImmunityDelayRemainingSeconds, Is.EqualTo(0.0).Within(1e-6));

            // Re-locking clears immunity immediately.
            SpatialConfidenceSnapshot relocked = gate.EvaluateObservation(SpatialObservation.Create(42, 1.1, 33.0));
            Assert.AreEqual(SpatialConfidenceState.Locked, relocked.State);
            Assert.IsFalse(relocked.IsImmunityEligible);
        }

        [Test]
        public void ExactLockAndMaintainThresholds_AreReachableWithoutExplicitConfidenceOverride()
        {
            var cfg = new SpatialConfidenceGateConfig { ConsecutiveGoodFramesToLock = 1 };
            double lockBoundaryConf = SpatialConfidenceGate.ComputeConfidence(cfg.MinLockInliers, cfg.MaxLockReprojectionPixels);
            double maintainBoundaryConf = SpatialConfidenceGate.ComputeConfidence(cfg.MinMaintainInliers, cfg.MaxMaintainReprojectionPixels);

            Assert.GreaterOrEqual(lockBoundaryConf, cfg.MinLockConfidence);
            Assert.GreaterOrEqual(maintainBoundaryConf, cfg.MinMaintainConfidence);

            var gate = new SpatialConfidenceGate(cfg);
            SpatialConfidenceSnapshot locked = gate.EvaluateObservation(
                SpatialObservation.Create(cfg.MinLockInliers, cfg.MaxLockReprojectionPixels, 1.0));
            Assert.AreEqual(SpatialConfidenceState.Locked, locked.State);

            SpatialConfidenceSnapshot maintained = gate.EvaluateObservation(
                SpatialObservation.Create(cfg.MinMaintainInliers, cfg.MaxMaintainReprojectionPixels, 1.5));
            Assert.AreEqual(SpatialConfidenceState.Locked, maintained.State);

            // Confidence-only observation (no synthesized inliers/reprojection) can also lock cleanly.
            var confOnlyGate = new SpatialConfidenceGate(cfg);
            SpatialConfidenceSnapshot confLocked = confOnlyGate.EvaluateObservation(
                SpatialObservation.CreateFromConfidence(0.65, 2.0, arTrackingHealthy: true));
            Assert.AreEqual(SpatialConfidenceState.Locked, confLocked.State);
        }

        [Test]
        public void NonFiniteInputsAndReset_FailClosedWithoutStateCorruption()
        {
            var gate = new SpatialConfidenceGate(new SpatialConfidenceGateConfig { ConsecutiveGoodFramesToLock = 1 });
            Assert.AreEqual(
                SpatialConfidenceState.Locked,
                gate.EvaluateObservation(SpatialObservation.Create(40, 1.0, 5.0)).State);

            // Non-finite timestamp must not poison state or pose age.
            SpatialConfidenceSnapshot nanTick = gate.Tick(double.NaN);
            Assert.AreEqual(SpatialConfidenceState.Locked, nanTick.State);
            Assert.IsFalse(double.IsNaN(nanTick.PoseAgeSeconds));

            SpatialConfidenceSnapshot nanObs = gate.EvaluateObservation(SpatialObservation.Create(40, double.NaN, 5.5));
            Assert.IsFalse(double.IsNaN(nanObs.Confidence));

            gate.Reset();
            Assert.AreEqual(SpatialConfidenceState.Unlocalized, gate.CurrentState);
            Assert.IsFalse(gate.LastSnapshot.IsImmunityEligible);
        }
    }
}
#endif
