#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Spatial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class Se3PoseFilterTests
    {
        [Test]
        public void PushMeasurementAndStep_ConvergesSmoothlyViaSlerpAndLerp()
        {
            var filter = new Se3PoseFilter();

            Vector3 startPos = new Vector3(0.5f, 0.2f, -0.4f);
            Quaternion startRot = Quaternion.Euler(0f, 15f, 0f);
            Matrix4x4 startPose = CoordinateFrameMath.ComposeSimilarity(startPos, startRot, 1.0f);

            PoseFilterUpdateStatus initStatus = filter.PushMeasurement(startPose, confidence: 0.9f);
            Assert.AreEqual(PoseFilterUpdateStatus.Initialized, initStatus);
            Assert.IsTrue(filter.IsInitialized);
            Assert.IsTrue(filter.IsConverged());
            Assert.Less(Vector3.Distance(filter.CurrentPosition, startPos), 1e-5f);

            Vector3 nextPos = startPos + new Vector3(0.45f, -0.10f, 0.30f);
            Quaternion nextRot = Quaternion.Euler(4f, 30f, -3f);
            // Negate quaternion hemisphere (-q) to verify shortest-arc SLERP alignment.
            Quaternion antipodalNextRot = new Quaternion(-nextRot.x, -nextRot.y, -nextRot.z, -nextRot.w);
            Matrix4x4 nextPose = CoordinateFrameMath.ComposeSimilarity(nextPos, antipodalNextRot, 1.04f);

            PoseFilterUpdateStatus updateStatus = filter.PushMeasurement(nextPose, confidence: 1.0f);
            Assert.AreEqual(PoseFilterUpdateStatus.Accepted, updateStatus);
            Assert.IsFalse(filter.IsConverged());

            float prevPosErr = Vector3.Distance(filter.CurrentPosition, filter.TargetPosition);
            float prevRotErr = Quaternion.Angle(filter.CurrentRotation, filter.TargetRotation);
            int changedSteps = 0;

            for (int i = 0; i < 300; i++)
            {
                bool changed = filter.Step(0.05f);
                float posErr = Vector3.Distance(filter.CurrentPosition, filter.TargetPosition);
                float rotErr = Quaternion.Angle(filter.CurrentRotation, filter.TargetRotation);

                Assert.LessOrEqual(posErr, prevPosErr + 1e-5f, "Position error must decrease monotonically.");
                Assert.LessOrEqual(rotErr, prevRotErr + 1e-3f, "Rotation error must decrease monotonically.");
                prevPosErr = posErr;
                prevRotErr = rotErr;

                if (changed) changedSteps++;
                if (filter.IsConverged()) break;
            }

            Assert.Greater(changedSteps, 1);
            Assert.IsTrue(filter.IsConverged());
            Assert.Less(Vector3.Distance(filter.CurrentPosition, nextPos), 0.001f);
            Assert.Less(Quaternion.Angle(filter.CurrentRotation, nextRot), 0.02f);
            Assert.That(filter.CurrentScale, Is.EqualTo(1.04f).Within(1e-3f));

            // Once converged, Step() must return false.
            Assert.IsFalse(filter.Step(0.05f));
        }

        [Test]
        public void PushMeasurement_RejectsTeleportOutliersAndResnapsOnlyAfterConsistentConsensus()
        {
            var filter = new Se3PoseFilter
            {
                MaxPositionJumpMeters = 1.0f,
                MaxRotationJumpDegrees = 25f,
                MaxRelativeScaleJump = 0.2f,
                ConsecutiveOutliersToResnap = 3
            };

            Matrix4x4 basePose = CoordinateFrameMath.ComposeSimilarity(Vector3.zero, Quaternion.identity, 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.Initialized, filter.PushMeasurement(basePose, 0.9f));

            // Single position teleport spike -> rejected, current pose untouched.
            Matrix4x4 teleportPos = CoordinateFrameMath.ComposeSimilarity(new Vector3(4.5f, 0f, 0f), Quaternion.identity, 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedOutlier, filter.PushMeasurement(teleportPos, 0.9f));
            Assert.Less(Vector3.Distance(filter.TargetPosition, Vector3.zero), 1e-5f);
            Assert.AreEqual(1, filter.RejectedOutlierCount);

            // Single rotation jump spike -> rejected (also breaks consistency with previous outlier).
            Matrix4x4 teleportRot = CoordinateFrameMath.ComposeSimilarity(Vector3.zero, Quaternion.Euler(0f, 95f, 0f), 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedOutlier, filter.PushMeasurement(teleportRot, 0.9f));
            Assert.Less(Quaternion.Angle(filter.TargetRotation, Quaternion.identity), 1e-3f);

            // Single scale jump spike -> rejected.
            Matrix4x4 teleportScale = CoordinateFrameMath.ComposeSimilarity(Vector3.zero, Quaternion.identity, 1.8f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedOutlier, filter.PushMeasurement(teleportScale, 0.9f));
            Assert.That(filter.TargetScale, Is.EqualTo(1f).Within(1e-5f));

            // Three mutually consistent outlier observations -> Resnapped.
            Matrix4x4 driftedPose = CoordinateFrameMath.ComposeSimilarity(new Vector3(3.0f, 0.2f, -1.0f), Quaternion.Euler(0f, 60f, 0f), 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedOutlier, filter.PushMeasurement(driftedPose, 0.85f));
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedOutlier, filter.PushMeasurement(driftedPose, 0.85f));
            Assert.AreEqual(PoseFilterUpdateStatus.Resnapped, filter.PushMeasurement(driftedPose, 0.85f));
            Assert.Less(Vector3.Distance(filter.TargetPosition, new Vector3(3.0f, 0.2f, -1.0f)), 1e-4f);
        }

        [Test]
        public void ResetAndTrackingPause_ClearOrHoldStateDeterministically()
        {
            var filter = new Se3PoseFilter();
            Matrix4x4 pose = CoordinateFrameMath.ComposeSimilarity(new Vector3(2f, 1f, -3f), Quaternion.Euler(10f, 40f, 0f), 1.1f);
            Assert.AreEqual(PoseFilterUpdateStatus.Initialized, filter.PushMeasurement(pose, 0.8f));

            // Pause without reset: rejects updates and holds CurrentMatrix.
            filter.SetTrackingPaused(true, resetIfPaused: false);
            Assert.IsTrue(filter.IsTrackingPaused);
            Matrix4x4 nudge = CoordinateFrameMath.ComposeSimilarity(new Vector3(2.2f, 1f, -3f), Quaternion.Euler(10f, 42f, 0f), 1.1f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedPaused, filter.PushMeasurement(nudge, 0.9f));
            Assert.IsFalse(filter.Step(0.05f));
            Assert.Less(Vector3.Distance(filter.CurrentPosition, new Vector3(2f, 1f, -3f)), 1e-5f);

            // Pause with reset clears initialization and restores identity.
            filter.SetTrackingPaused(true, resetIfPaused: true);
            Assert.IsFalse(filter.IsInitialized);
            Assert.AreEqual(Vector3.zero, filter.CurrentPosition);
            Assert.AreEqual(Quaternion.identity, filter.CurrentRotation);
            Assert.AreEqual(1f, filter.CurrentScale);
            Assert.AreEqual(Matrix4x4.identity, filter.CurrentMatrix);
            Assert.AreEqual(0f, filter.LastConfidence);

            // Resume and re-initialize.
            filter.SetTrackingPaused(false);
            Assert.AreEqual(PoseFilterUpdateStatus.Initialized, filter.PushMeasurement(nudge, 0.9f));
            Assert.IsTrue(filter.IsInitialized);

            // Explicit Reset() clears state cleanly.
            filter.Reset();
            Assert.IsFalse(filter.IsInitialized);
            Assert.AreEqual(Matrix4x4.identity, filter.CurrentMatrix);
        }

        [Test]
        public void Guards_RejectNaNInfinityReflectionsLowConfidenceAndInvalidDeltaTime()
        {
            var filter = new Se3PoseFilter();
            Matrix4x4 valid = CoordinateFrameMath.ComposeSimilarity(new Vector3(1f, 0f, 0f), Quaternion.identity, 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.Initialized, filter.PushMeasurement(valid, 0.9f));

            // NaN matrix
            Matrix4x4 nanMat = valid;
            nanMat[0, 3] = float.NaN;
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedInvalidMatrix, filter.PushMeasurement(nanMat, 0.9f));

            // Infinity matrix
            Matrix4x4 infMat = valid;
            infMat[1, 3] = float.PositiveInfinity;
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedInvalidMatrix, filter.PushMeasurement(infMat, 0.9f));

            // Reflection matrix (det == -1)
            Matrix4x4 reflected = CoordinateFrameMath.Diagonal4x4(-1f, 1f, 1f, 1f);
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedInvalidMatrix, filter.PushMeasurement(reflected, 0.9f));

            // Non-finite and low confidence
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedLowConfidence, filter.PushMeasurement(valid, float.NaN));
            Assert.AreEqual(PoseFilterUpdateStatus.RejectedLowConfidence, filter.PushMeasurement(valid, 0.05f));

            // Non-finite and non-positive deltaTime in Step
            Assert.IsFalse(filter.Step(float.NaN));
            Assert.IsFalse(filter.Step(float.PositiveInfinity));
            Assert.IsFalse(filter.Step(0f));
            Assert.IsFalse(filter.Step(-0.1f));

            // Confidence helper guards
            Assert.AreEqual(0f, Se3PoseFilter.ComputeLocalizationConfidence(8, 1.0f));
            Assert.AreEqual(0f, Se3PoseFilter.ComputeLocalizationConfidence(40, float.NaN));
            Assert.AreEqual(0f, Se3PoseFilter.ComputeLocalizationConfidence(40, -0.5f));
            Assert.Greater(Se3PoseFilter.ComputeLocalizationConfidence(45, 1.0f), 0.5f);

            // Pose remains finite and valid after all hostile inputs.
            Assert.IsTrue(CoordinateFrameMath.IsFinite(filter.CurrentMatrix));
            Assert.Less(Vector3.Distance(filter.CurrentPosition, new Vector3(1f, 0f, 0f)), 1e-5f);
        }
    }
}
#endif
