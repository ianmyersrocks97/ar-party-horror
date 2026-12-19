#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class CoordinateFrameMathTests
    {
        private const float MaxTranslationErrorMeters = 0.001f; // < 1 mm
        private const float MaxRotationErrorDegrees = 0.01f;    // < 0.01 deg
        private const float OrthogonalityTolerance = 1e-4f;

        private static readonly int[] SensorRotationsCW = { 0, 90, 180, 270 };

        [Test]
        public void OpenCvUnityPoseRoundTrip_PreservesSO3AndAccuracyAcrossAllOrientations()
        {
            var sampleTranslations = new[]
            {
                new Vector3(0f, 0f, 0f),
                new Vector3(1.425f, -0.83f, 2.715f),
                new Vector3(-3.12f, 1.65f, -0.94f)
            };

            var sampleRotations = new[]
            {
                Quaternion.identity,
                Quaternion.Euler(18.5f, -42.25f, 7.75f),
                Quaternion.Euler(-65f, 133.5f, -24f),
                Quaternion.Euler(82f, -175f, 91f)
            };

            foreach (Vector3 t in sampleTranslations)
            {
                foreach (Quaternion q in sampleRotations)
                {
                    Matrix4x4 unityPose = CoordinateFrameMath.ComposeSimilarity(t, q, 1f);
                    AssertStrictSO3(unityPose, "Initial Unity pose");

                    foreach (int rotCW in SensorRotationsCW)
                    {
                        // Simulate sensor rotation in Unity frame, convert to OpenCV, unrotate, and round-trip back.
                        Matrix4x4 rotatedUnity = CoordinateFrameMath.RotateCameraPose(unityPose, rotCW, openCvConvention: false);
                        AssertStrictSO3(rotatedUnity, $"Rotated Unity pose ({rotCW} CW)");

                        Matrix4x4 openCvPose = CoordinateFrameMath.UnityPoseToOpenCv(rotatedUnity);
                        AssertStrictSO3(openCvPose, $"OpenCV pose ({rotCW} CW)");

                        Matrix4x4 roundTripRotatedUnity = CoordinateFrameMath.OpenCvPoseToUnity(openCvPose);
                        AssertStrictSO3(roundTripRotatedUnity, $"Round-trip Unity pose ({rotCW} CW)");

                        Matrix4x4 restoredUnity = CoordinateFrameMath.RotateCameraPose(
                            roundTripRotatedUnity,
                            (360 - rotCW) % 360,
                            openCvConvention: false);
                        AssertStrictSO3(restoredUnity, $"Restored Unity pose ({rotCW} CW)");

                        AssertPoseClose(unityPose, restoredUnity, $"OpenCV<->Unity round-trip rot={rotCW}");
                    }
                }
            }
        }

        [Test]
        public void OpenCvInPlaneRotation_PreservesSO3AndRoundTripsForPortraitAndLandscape()
        {
            Matrix4x4 cvPose = CoordinateFrameMath.ComposeSimilarity(
                new Vector3(0.65f, -1.20f, 3.15f),
                Quaternion.Euler(14f, -112f, 29f),
                1f);

            foreach (int rotCW in SensorRotationsCW)
            {
                Matrix4x4 rotated = CoordinateFrameMath.RotateCameraPose(cvPose, rotCW, openCvConvention: true);
                AssertStrictSO3(rotated, $"OpenCV RotateCameraPose({rotCW})");

                Matrix4x4 unrotated = CoordinateFrameMath.RotateCameraPose(rotated, (360 - rotCW) % 360, openCvConvention: true);
                AssertStrictSO3(unrotated, $"OpenCV unrotate({rotCW})");

                AssertPoseClose(cvPose, unrotated, $"OpenCV in-plane round-trip {rotCW} deg");
            }
        }

        [Test]
        public void RoomCvCameraAndRoomRhConversions_PreserveDetPlusOneAndRoundTripWithinTolerance()
        {
            Matrix4x4 original = CoordinateFrameMath.ComposeSimilarity(
                new Vector3(2.34f, 1.52f, -1.87f),
                Quaternion.Euler(-22.5f, 74.2f, -11.8f),
                1f);

            Matrix4x4 roomCv = CoordinateFrameMath.UnityRoomCameraToRoomCv(original);
            // Note: RoomCvCameraToUnityRoom multiplies C_z * T * C_y (det(C_z) = -1, det(C_y) = -1 => det = +1).
            AssertStrictSO3(roomCv, "UnityRoomCameraToRoomCv");

            Matrix4x4 restoredFromCv = CoordinateFrameMath.RoomCvCameraToUnityRoom(roomCv);
            AssertStrictSO3(restoredFromCv, "RoomCvCameraToUnityRoom");
            AssertPoseClose(original, restoredFromCv, "RoomCvCamera<->UnityRoom round-trip");

            Matrix4x4 roomRh = CoordinateFrameMath.UnityLhPoseToRoomRh(original);
            AssertStrictSO3(roomRh, "UnityLhPoseToRoomRh");

            Matrix4x4 restoredFromRh = CoordinateFrameMath.RoomRhPoseToUnityLh(roomRh);
            AssertStrictSO3(restoredFromRh, "RoomRhPoseToUnityLh");
            AssertPoseClose(original, restoredFromRh, "RoomRh<->UnityLh round-trip");
        }

        [Test]
        public void RotateIntrinsics_RoundTripsAcrossPortraitAndLandscape()
        {
            const int width = 640;
            const int height = 480;
            float[] k0 =
            {
                520f, 0f, 318.5f,
                0f, 518f, 241.25f,
                0f, 0f, 1f
            };

            foreach (int rotCW in SensorRotationsCW)
            {
                float[] kRot = CoordinateFrameMath.RotateIntrinsics(k0, width, height, rotCW, out int wRot, out int hRot);
                float[] kBack = CoordinateFrameMath.RotateIntrinsics(kRot, wRot, hRot, (360 - rotCW) % 360, out int wBack, out int hBack);

                Assert.AreEqual(width, wBack, $"Width mismatch for rot={rotCW}");
                Assert.AreEqual(height, hBack, $"Height mismatch for rot={rotCW}");
                for (int i = 0; i < 9; i++)
                {
                    Assert.That(kBack[i], Is.EqualTo(k0[i]).Within(1e-4f), $"Intrinsics[{i}] mismatch for rot={rotCW}");
                }
            }
        }

        [Test]
        public void RoomFromArToUnityWorldFromAr_ConvertsNegativeDetLegacyMatrixToProperSimilarity()
        {
            Matrix4x4 properUnity = CoordinateFrameMath.ComposeSimilarity(
                new Vector3(0.8f, 0.25f, -1.5f),
                Quaternion.Euler(10f, 55f, -5f),
                1.05f);

            // Legacy server convention: single-sided basis flip gives det < 0.
            Matrix4x4 legacyOpenCv = CoordinateFrameMath.OpenCvToUnityBasis * properUnity;
            Assert.Less(CoordinateFrameMath.Determinant3x3(legacyOpenCv), 0f);

            Matrix4x4 recoveredOpenCv = CoordinateFrameMath.RoomFromArToUnityWorldFromAr(
                legacyOpenCv,
                RoomFrameConvention.OpenCvYDown);
            Assert.Greater(CoordinateFrameMath.Determinant3x3(recoveredOpenCv), 0f);
            Assert.IsTrue(CoordinateFrameMath.TryDecomposeSimilarity(recoveredOpenCv, out var t1, out var q1, out float s1));
            Assert.IsTrue(CoordinateFrameMath.TryDecomposeSimilarity(properUnity, out var t0, out var q0, out float s0));
            Assert.Less(Vector3.Distance(t0, t1), MaxTranslationErrorMeters);
            Assert.Less(Quaternion.Angle(q0, q1), MaxRotationErrorDegrees);
            Assert.That(s1, Is.EqualTo(s0).Within(1e-4f));

            // Already-proper positive-det matrix must be returned unchanged.
            Matrix4x4 unchanged = CoordinateFrameMath.RoomFromArToUnityWorldFromAr(
                properUnity,
                RoomFrameConvention.RoomRhYUp);
            AssertPoseClose(properUnity, unchanged, "Already-proper unityWorldFromAr");
        }

        [Test]
        public void ReflectionMatrix_IsRejectedByStrictRigidAndSimilarityDecomposition()
        {
            Matrix4x4 reflection = CoordinateFrameMath.Diagonal4x4(-1f, 1f, 1f, 1f);
            Assert.That(CoordinateFrameMath.Determinant3x3(reflection), Is.EqualTo(-1f).Within(1e-5f));
            Assert.IsFalse(CoordinateFrameMath.IsStrictRigid(reflection));
            Assert.IsFalse(CoordinateFrameMath.TryDecomposeSimilarity(reflection, out _, out _, out _));
            Assert.IsFalse(CoordinateFrameMath.TryMatrixToQuaternion(reflection, out _));
        }

        [Test]
        public void ReconstructionToRoom_CanonicalLandmarkTransformsRoundTripWithinSubMillimeterAndSubHundredthDegree()
        {
            // Build a non-trivial OpenCV-Y-down -> Canonical RH-Y-up strict rigid transform:
            // R_flip = diag(1, -1, -1) (180 deg about X, det = +1, m[1][1] = -1 < 0) composed with yaw + translation.
            Matrix4x4 yaw = Matrix4x4.Rotate(Quaternion.Euler(0f, 37.5f, 0f));
            Matrix4x4 cvToRhUp = CoordinateFrameMath.Diagonal4x4(1f, -1f, -1f, 1f);
            Matrix4x4 reconToRoom = yaw * cvToRhUp;
            reconToRoom[0, 3] = 1.25f;
            reconToRoom[1, 3] = 0.40f;
            reconToRoom[2, 3] = -2.10f;

            AssertStrictSO3(reconToRoom, "reconstructionToRoom");
            Assert.IsTrue(CoordinateFrameMath.TryInvertRigid(reconToRoom, out Matrix4x4 roomToRecon));
            AssertStrictSO3(roomToRecon, "roomToReconstruction");

            var landmarkPosCanonical = new Vector3(1.80f, 1.10f, -0.75f);
            var landmarkRotCanonical = Quaternion.Euler(5f, -62.5f, 3f).normalized;
            var landmarkNormalCanonical = new Vector3(0.6f, 0f, 0.8f).normalized;

            var pkg = new RoomPackageV2
            {
                reconstructionToRoom = CoordinateFrameMath.ToNestedRowMajor(reconToRoom),
                roomToReconstruction = CoordinateFrameMath.ToNestedRowMajor(roomToRecon),
                landmarks = new List<RoomLandmarkV2>
                {
                    new RoomLandmarkV2
                    {
                        id = "door_north",
                        kind = "door",
                        label = "North Door",
                        position = new double[] { landmarkPosCanonical.x, landmarkPosCanonical.y, landmarkPosCanonical.z },
                        rotation = new double[] { landmarkRotCanonical.x, landmarkRotCanonical.y, landmarkRotCanonical.z, landmarkRotCanonical.w },
                        normal = new double[] { landmarkNormalCanonical.x, landmarkNormalCanonical.y, landmarkNormalCanonical.z },
                        confidence = 0.95,
                        source = "host_placed",
                        excludeFromLocalization = false
                    }
                }
            };
            pkg.BindCoordinateContext();

            // Verify OpenCvYDown inferred from m[1][1] < 0
            Assert.AreEqual(RoomFrameConvention.OpenCvYDown, pkg.DefaultReconstructionConvention);

            // Point round-trip: Canonical -> Unity -> Canonical
            Vector3 unityPos = pkg.landmarks[0].UnityRoomPosition;
            Assert.IsTrue(pkg.TryCanonicalRoomPointToUnityRoom(landmarkPosCanonical, out Vector3 explicitUnityPos));
            Assert.Less(Vector3.Distance(unityPos, explicitUnityPos), 1e-5f);

            Assert.IsTrue(pkg.TryUnityRoomPointToCanonicalRoom(unityPos, out Vector3 roundTripCanonicalPos));
            Assert.Less(Vector3.Distance(landmarkPosCanonical, roundTripCanonicalPos), MaxTranslationErrorMeters);

            // Rotation round-trip: Canonical -> Unity -> Canonical
            Quaternion unityRot = pkg.landmarks[0].UnityRoomRotation;
            Assert.IsTrue(pkg.TryCanonicalRoomRotationToUnityRoom(landmarkRotCanonical, out Quaternion explicitUnityRot));
            Assert.Less(Quaternion.Angle(unityRot, explicitUnityRot), MaxRotationErrorDegrees);

            Assert.IsTrue(pkg.TryUnityRoomRotationToCanonicalRoom(unityRot, out Quaternion roundTripCanonicalRot));
            Assert.Less(Quaternion.Angle(landmarkRotCanonical, roundTripCanonicalRot), MaxRotationErrorDegrees);

            // Direction / normal round-trip: Canonical -> Unity -> Canonical
            Assert.IsTrue(pkg.TryCanonicalRoomDirectionToUnityRoom(landmarkNormalCanonical, out Vector3 unityDir));
            Assert.That(unityDir.magnitude, Is.EqualTo(1f).Within(1e-4f));
            Assert.IsTrue(pkg.TryUnityRoomDirectionToCanonicalRoom(unityDir, out Vector3 roundTripDir));
            Assert.Less(Vector3.Angle(landmarkNormalCanonical, roundTripDir), MaxRotationErrorDegrees);
        }

        private static void AssertStrictSO3(Matrix4x4 m, string label)
        {
            Assert.IsTrue(CoordinateFrameMath.IsStrictRigid(m, OrthogonalityTolerance), $"{label}: IsStrictRigid failed.");
            float det = CoordinateFrameMath.Determinant3x3(m);
            Assert.That(det, Is.EqualTo(1f).Within(OrthogonalityTolerance), $"{label}: det(R) must equal +1.");

            // Explicit R^T R == I check
            for (int i = 0; i < 3; i++)
            {
                for (int j = 0; j < 3; j++)
                {
                    float dot = m[0, i] * m[0, j] + m[1, i] * m[1, j] + m[2, i] * m[2, j];
                    float expected = i == j ? 1f : 0f;
                    Assert.That(dot, Is.EqualTo(expected).Within(OrthogonalityTolerance),
                        $"{label}: (R^T R)[{i},{j}] expected {expected} got {dot}.");
                }
            }
        }

        private static void AssertPoseClose(Matrix4x4 expected, Matrix4x4 actual, string label)
        {
            Assert.IsTrue(CoordinateFrameMath.TryDecomposeSimilarity(expected, out var t0, out var q0, out float s0),
                $"{label}: expected matrix failed decomposition.");
            Assert.IsTrue(CoordinateFrameMath.TryDecomposeSimilarity(actual, out var t1, out var q1, out float s1),
                $"{label}: actual matrix failed decomposition.");

            float posErr = Vector3.Distance(t0, t1);
            float rotErr = Quaternion.Angle(q0, q1);
            Assert.Less(posErr, MaxTranslationErrorMeters, $"{label}: translation error {posErr * 1000f:F4} mm >= 1 mm.");
            Assert.Less(rotErr, MaxRotationErrorDegrees, $"{label}: rotation error {rotErr:F5} deg >= 0.01 deg.");
            Assert.That(s1, Is.EqualTo(s0).Within(1e-4f), $"{label}: scale mismatch.");
        }
    }
}
#endif
