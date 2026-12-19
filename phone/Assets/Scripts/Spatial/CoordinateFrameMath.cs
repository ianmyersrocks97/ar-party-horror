using System;
using UnityEngine;

namespace ARPartyHorror.Spatial
{
    /// <summary>
    /// Frame convention reported by the host localization/reconstruction pipeline,
    /// mirroring host/src/location-alignment.ts FrameConvention.
    /// </summary>
    public enum RoomFrameConvention
    {
        /// <summary>OpenCV camera/world convention (RH, +X right, +Y down, +Z forward).</summary>
        OpenCvYDown = 0,

        /// <summary>HAUNT Canonical Room convention (RH, +X right, +Y up, -Z forward).</summary>
        RoomRhYUp = 1
    }

    /// <summary>
    /// Exact coordinate frame conversions between:
    /// - OpenCV (RH, +X right, +Y down, +Z forward)
    /// - HAUNT Canonical Room (RH, +X right, +Y up, -Z forward)
    /// - Unity AR / World (LH, +X right, +Y up, +Z forward)
    ///
    /// Matches host/src/location-alignment.ts and shared/room-package-v2.schema.json.
    /// Every pose conversion applies a two-sided change of basis so det(R) == +1 and R^T R == I.
    /// </summary>
    public static class CoordinateFrameMath
    {
        public const float DefaultRigidTolerance = 1e-4f;
        public const float DefaultSimilarityTolerance = 1e-3f;
        public const float MinValidScale = 1e-3f;
        public const float MaxValidScale = 1e3f;

        /// <summary>Self-inverse diagonal basis matrix diag(1, -1, 1, 1): OpenCV (RH +Y down) &lt;-&gt; Unity (LH +Y up).</summary>
        public static readonly Matrix4x4 OpenCvToUnityBasis = Diagonal4x4(1f, -1f, 1f, 1f);

        /// <summary>Self-inverse diagonal basis matrix diag(1, 1, -1, 1): Canonical Room (RH -Z fwd) &lt;-&gt; Unity (LH +Z fwd).</summary>
        public static readonly Matrix4x4 RoomRhToUnityLhBasis = Diagonal4x4(1f, 1f, -1f, 1f);

        /// <summary>Self-inverse diagonal basis matrix diag(1, -1, 1, 1): Unity camera &lt;-&gt; OpenCV camera.</summary>
        public static readonly Matrix4x4 UnityCamToOpenCvCam = Diagonal4x4(1f, -1f, 1f, 1f);

        public static Matrix4x4 Diagonal4x4(float m00, float m11, float m22, float m33)
        {
            var m = Matrix4x4.zero;
            m[0, 0] = m00;
            m[1, 1] = m11;
            m[2, 2] = m22;
            m[3, 3] = m33;
            return m;
        }

        public static bool IsFinite(float v)
        {
            return !float.IsNaN(v) && !float.IsInfinity(v);
        }

        public static bool IsFinite(double v)
        {
            return !double.IsNaN(v) && !double.IsInfinity(v);
        }

        public static bool IsFinite(Vector3 v)
        {
            return IsFinite(v.x) && IsFinite(v.y) && IsFinite(v.z);
        }

        public static bool IsFinite(Quaternion q)
        {
            return IsFinite(q.x) && IsFinite(q.y) && IsFinite(q.z) && IsFinite(q.w);
        }

        public static bool IsFinite(Matrix4x4 m)
        {
            for (int r = 0; r < 4; r++)
            {
                for (int c = 0; c < 4; c++)
                {
                    if (!IsFinite(m[r, c])) return false;
                }
            }
            return true;
        }

        /// <summary>Determinant of the upper-left 3x3 submatrix.</summary>
        public static float Determinant3x3(Matrix4x4 m)
        {
            return
                m[0, 0] * (m[1, 1] * m[2, 2] - m[1, 2] * m[2, 1]) -
                m[0, 1] * (m[1, 0] * m[2, 2] - m[1, 2] * m[2, 0]) +
                m[0, 2] * (m[1, 0] * m[2, 1] - m[1, 1] * m[2, 0]);
        }

        /// <summary>Double-precision determinant of a nested 4x4 row-major matrix's upper-left 3x3.</summary>
        public static double Determinant3x3(double[][] m)
        {
            double[] r0 = m[0];
            double[] r1 = m[1];
            double[] r2 = m[2];
            return
                r0[0] * (r1[1] * r2[2] - r1[2] * r2[1]) -
                r0[1] * (r1[0] * r2[2] - r1[2] * r2[0]) +
                r0[2] * (r1[0] * r2[1] - r1[1] * r2[0]);
        }

        /// <summary>
        /// Proper two-sided change-of-basis: T_unity = C_y * T_cv * C_y^-1.
        /// Preserves det(R) == +1 and R^T R == I.
        /// </summary>
        public static Matrix4x4 OpenCvPoseToUnity(Matrix4x4 tCv)
        {
            return OpenCvToUnityBasis * tCv * OpenCvToUnityBasis;
        }

        /// <summary>Exact inverse of OpenCvPoseToUnity (C_y is self-inverse).</summary>
        public static Matrix4x4 UnityPoseToOpenCv(Matrix4x4 tUnity)
        {
            return OpenCvPoseToUnity(tUnity);
        }

        /// <summary>
        /// Converts OpenCV camera-in-Canonical-Room (RH +Y up, -Z fwd) to Unity camera-in-Unity-Room (LH +Y up, +Z fwd):
        /// T_unityRoom = C_z * T_roomFromCv * C_y.
        /// </summary>
        public static Matrix4x4 RoomCvCameraToUnityRoom(Matrix4x4 tRoomFromCv)
        {
            return RoomRhToUnityLhBasis * tRoomFromCv * UnityCamToOpenCvCam;
        }

        /// <summary>Exact inverse of RoomCvCameraToUnityRoom.</summary>
        public static Matrix4x4 UnityRoomCameraToRoomCv(Matrix4x4 tUnityRoom)
        {
            return RoomRhToUnityLhBasis * tUnityRoom * UnityCamToOpenCvCam;
        }

        /// <summary>
        /// Proper two-sided change-of-basis between Canonical Room (RH +Y up, -Z fwd) and Unity Room (LH +Y up, +Z fwd):
        /// T_unity = C_z * T_room * C_z^-1. Preserves det(R) == +1.
        /// </summary>
        public static Matrix4x4 RoomRhPoseToUnityLh(Matrix4x4 tRoomRh)
        {
            return RoomRhToUnityLhBasis * tRoomRh * RoomRhToUnityLhBasis;
        }

        /// <summary>Exact inverse of RoomRhPoseToUnityLh.</summary>
        public static Matrix4x4 UnityLhPoseToRoomRh(Matrix4x4 tUnityLh)
        {
            return RoomRhPoseToUnityLh(tUnityLh);
        }

        /// <summary>
        /// Converts a legacy server roomFromAr / worldFromAr matrix (which includes a single-sided basis flip
        /// roomFromAr = C_basis * unityWorldFromAr with det &lt; 0) into a proper Unity-LH similarity matrix
        /// unityWorldFromAr with det(R) == +1. If the input already has det &gt; 0, returns it unchanged.
        /// </summary>
        public static Matrix4x4 RoomFromArToUnityWorldFromAr(
            Matrix4x4 roomFromAr,
            RoomFrameConvention convention = RoomFrameConvention.OpenCvYDown)
        {
            if (Determinant3x3(roomFromAr) >= 0f)
            {
                return roomFromAr;
            }
            Matrix4x4 basis = convention == RoomFrameConvention.RoomRhYUp
                ? RoomRhToUnityLhBasis
                : OpenCvToUnityBasis;
            return basis * roomFromAr;
        }

        /// <summary>Point/direction basis conversion OpenCV (RH +Y down) &lt;-&gt; Unity (LH +Y up).</summary>
        public static Vector3 OpenCvPointToUnity(Vector3 p) => new Vector3(p.x, -p.y, p.z);

        /// <summary>Point/direction basis conversion Unity (LH +Y up) &lt;-&gt; OpenCV (RH +Y down).</summary>
        public static Vector3 UnityPointToOpenCv(Vector3 p) => new Vector3(p.x, -p.y, p.z);

        /// <summary>Point/direction basis conversion Canonical Room (RH -Z fwd) &lt;-&gt; Unity Room (LH +Z fwd).</summary>
        public static Vector3 RoomRhPointToUnityLh(Vector3 p) => new Vector3(p.x, p.y, -p.z);

        /// <summary>Point/direction basis conversion Unity Room (LH +Z fwd) &lt;-&gt; Canonical Room (RH -Z fwd).</summary>
        public static Vector3 UnityLhPointToRoomRh(Vector3 p) => new Vector3(p.x, p.y, -p.z);

        /// <summary>Server room point to Unity room point according to frame convention.</summary>
        public static Vector3 ServerRoomPointToUnity(Vector3 p, RoomFrameConvention convention)
        {
            return convention == RoomFrameConvention.RoomRhYUp
                ? RoomRhPointToUnityLh(p)
                : OpenCvPointToUnity(p);
        }

        /// <summary>Unity room point to server room point according to frame convention.</summary>
        public static Vector3 UnityPointToServerRoom(Vector3 p, RoomFrameConvention convention)
        {
            return ServerRoomPointToUnity(p, convention);
        }

        /// <summary>Quaternion conversion matching C_z * R * C_z^-1 (Canonical Room RH &lt;-&gt; Unity LH).</summary>
        public static Quaternion RoomRhQuaternionToUnityLh(Quaternion q)
        {
            var r = new Quaternion(-q.x, -q.y, q.z, q.w);
            return NormalizeSafe(r);
        }

        /// <summary>Exact inverse of RoomRhQuaternionToUnityLh.</summary>
        public static Quaternion UnityLhQuaternionToRoomRh(Quaternion q)
        {
            return RoomRhQuaternionToUnityLh(q);
        }

        /// <summary>Quaternion conversion matching C_y * R * C_y^-1 (OpenCV RH &lt;-&gt; Unity LH).</summary>
        public static Quaternion OpenCvQuaternionToUnity(Quaternion q)
        {
            var r = new Quaternion(-q.x, q.y, -q.z, q.w);
            return NormalizeSafe(r);
        }

        /// <summary>Exact inverse of OpenCvQuaternionToUnity.</summary>
        public static Quaternion UnityQuaternionToOpenCv(Quaternion q)
        {
            return OpenCvQuaternionToUnity(q);
        }

        /// <summary>
        /// Strict rigid 4x4 validation: finite entries, bottom row [0, 0, 0, 1],
        /// orthonormal rotation (R^T R == I), and det(R) == +1 (rejects reflections and non-unit scale).
        /// </summary>
        public static bool IsStrictRigid(Matrix4x4 m, float tol = DefaultRigidTolerance)
        {
            if (!IsFinite(m)) return false;
            if (Mathf.Abs(m[3, 0]) > tol || Mathf.Abs(m[3, 1]) > tol ||
                Mathf.Abs(m[3, 2]) > tol || Mathf.Abs(m[3, 3] - 1f) > tol)
            {
                return false;
            }

            for (int i = 0; i < 3; i++)
            {
                for (int j = 0; j < 3; j++)
                {
                    float sum = 0f;
                    for (int k = 0; k < 3; k++)
                    {
                        sum += m[k, i] * m[k, j];
                    }
                    float target = i == j ? 1f : 0f;
                    if (Mathf.Abs(sum - target) > tol) return false;
                }
            }

            return Mathf.Abs(Determinant3x3(m) - 1f) <= tol;
        }

        /// <summary>
        /// Double-precision strict rigid 4x4 check matching host/src/room-package-v2.ts isStrictRigidMatrix4x4.
        /// </summary>
        public static bool IsStrictRigid(double[][] matrix, double tol = 1e-4)
        {
            if (matrix == null || matrix.Length != 4) return false;
            for (int r = 0; r < 4; r++)
            {
                if (matrix[r] == null || matrix[r].Length != 4) return false;
                for (int c = 0; c < 4; c++)
                {
                    if (!IsFinite(matrix[r][c])) return false;
                }
            }

            double[] bottom = matrix[3];
            if (Math.Abs(bottom[0]) > tol || Math.Abs(bottom[1]) > tol ||
                Math.Abs(bottom[2]) > tol || Math.Abs(bottom[3] - 1.0) > tol)
            {
                return false;
            }

            for (int i = 0; i < 3; i++)
            {
                for (int j = 0; j < 3; j++)
                {
                    double sum = 0.0;
                    for (int k = 0; k < 3; k++)
                    {
                        sum += matrix[k][i] * matrix[k][j];
                    }
                    double target = i == j ? 1.0 : 0.0;
                    if (Math.Abs(sum - target) > tol) return false;
                }
            }

            return Math.Abs(Determinant3x3(matrix) - 1.0) <= tol;
        }

        /// <summary>
        /// Validates and decomposes a proper 4x4 similarity transform M = [s * R, t; 0, 1]
        /// with uniform positive scale s in [MinValidScale, MaxValidScale] and det(R) == +1.
        /// Rejects reflections (det &lt;= 0), NaN/Inf, shear, non-uniform scale, and degenerate scale.
        /// </summary>
        public static bool TryDecomposeSimilarity(
            Matrix4x4 m,
            out Vector3 translation,
            out Quaternion rotation,
            out float scale,
            float tol = DefaultSimilarityTolerance)
        {
            translation = Vector3.zero;
            rotation = Quaternion.identity;
            scale = 1f;

            if (!IsFinite(m)) return false;
            if (Mathf.Abs(m[3, 0]) > tol || Mathf.Abs(m[3, 1]) > tol ||
                Mathf.Abs(m[3, 2]) > tol || Mathf.Abs(m[3, 3] - 1f) > tol)
            {
                return false;
            }

            var c0 = new Vector3(m[0, 0], m[1, 0], m[2, 0]);
            var c1 = new Vector3(m[0, 1], m[1, 1], m[2, 1]);
            var c2 = new Vector3(m[0, 2], m[1, 2], m[2, 2]);

            float s0 = c0.magnitude;
            float s1 = c1.magnitude;
            float s2 = c2.magnitude;
            if (!IsFinite(s0) || !IsFinite(s1) || !IsFinite(s2)) return false;
            if (s0 < MinValidScale || s0 > MaxValidScale) return false;
            if (Mathf.Abs(s1 / s0 - 1f) > tol || Mathf.Abs(s2 / s0 - 1f) > tol) return false;

            float invS = 1f / s0;
            Vector3 r0 = c0 * invS;
            Vector3 r1 = c1 * invS;
            Vector3 r2 = c2 * invS;

            // Orthogonality check R^T R == I
            if (Mathf.Abs(Vector3.Dot(r0, r1)) > tol ||
                Mathf.Abs(Vector3.Dot(r0, r2)) > tol ||
                Mathf.Abs(Vector3.Dot(r1, r2)) > tol)
            {
                return false;
            }

            // Proper rotation check det(R) == +1 (strictly rejects reflections det == -1)
            float detR = Vector3.Dot(r0, Vector3.Cross(r1, r2));
            if (!IsFinite(detR) || Mathf.Abs(detR - 1f) > Mathf.Max(tol * 2f, 0.02f))
            {
                return false;
            }

            var rotMat = Matrix4x4.identity;
            rotMat[0, 0] = r0.x; rotMat[1, 0] = r0.y; rotMat[2, 0] = r0.z;
            rotMat[0, 1] = r1.x; rotMat[1, 1] = r1.y; rotMat[2, 1] = r1.z;
            rotMat[0, 2] = r2.x; rotMat[1, 2] = r2.y; rotMat[2, 2] = r2.z;

            if (!TryMatrixToQuaternion(ProjectToSO3(rotMat), out rotation))
            {
                return false;
            }

            translation = new Vector3(m[0, 3], m[1, 3], m[2, 3]);
            scale = (s0 + s1 + s2) / 3f;
            return IsFinite(translation) && IsFinite(rotation) && IsFinite(scale);
        }

        /// <summary>Composes a proper 4x4 similarity transform M = [s * R, t; 0, 1].</summary>
        public static Matrix4x4 ComposeSimilarity(Vector3 translation, Quaternion rotation, float scale = 1f)
        {
            Quaternion q = NormalizeSafe(rotation);
            var m = Matrix4x4.Rotate(q);
            for (int r = 0; r < 3; r++)
            {
                for (int c = 0; c < 3; c++)
                {
                    m[r, c] *= scale;
                }
            }
            m[0, 3] = translation.x;
            m[1, 3] = translation.y;
            m[2, 3] = translation.z;
            m[3, 0] = 0f;
            m[3, 1] = 0f;
            m[3, 2] = 0f;
            m[3, 3] = 1f;
            return m;
        }

        /// <summary>
        /// Closed-form inverse of a proper similarity transform [s * R, t; 0, 1].
        /// Rejects reflections, NaN/Inf, and degenerate scale.
        /// </summary>
        public static bool TryInvertSimilarity(Matrix4x4 m, out Matrix4x4 inverse, float tol = DefaultSimilarityTolerance)
        {
            inverse = Matrix4x4.identity;
            if (!TryDecomposeSimilarity(m, out var t, out var q, out float s, tol))
            {
                return false;
            }

            float invS = 1f / s;
            Quaternion invQ = Quaternion.Inverse(q);
            Vector3 invT = invQ * (-t * invS);
            inverse = ComposeSimilarity(invT, invQ, invS);
            return IsFinite(inverse);
        }

        /// <summary>Closed-form inverse of a strict rigid transform (scale == 1, det(R) == +1).</summary>
        public static bool TryInvertRigid(Matrix4x4 m, out Matrix4x4 inverse, float tol = DefaultRigidTolerance)
        {
            inverse = Matrix4x4.identity;
            if (!IsStrictRigid(m, tol)) return false;

            float tx = m[0, 3];
            float ty = m[1, 3];
            float tz = m[2, 3];

            inverse = Matrix4x4.identity;
            for (int r = 0; r < 3; r++)
            {
                for (int c = 0; c < 3; c++)
                {
                    inverse[r, c] = m[c, r];
                }
            }
            inverse[0, 3] = -(m[0, 0] * tx + m[1, 0] * ty + m[2, 0] * tz);
            inverse[1, 3] = -(m[0, 1] * tx + m[1, 1] * ty + m[2, 1] * tz);
            inverse[2, 3] = -(m[0, 2] * tx + m[1, 2] * ty + m[2, 2] * tz);
            return IsFinite(inverse);
        }

        /// <summary>
        /// Gram-Schmidt orthonormalization projecting the upper 3x3 onto SO(3) (det == +1),
        /// matching host/src/location-alignment.ts projectToSO3.
        /// </summary>
        public static Matrix4x4 ProjectToSO3(Matrix4x4 m)
        {
            var c0 = new Vector3(m[0, 0], m[1, 0], m[2, 0]);
            Vector3 x = c0.sqrMagnitude > 1e-12f ? c0.normalized : Vector3.right;

            var c1 = new Vector3(m[0, 1], m[1, 1], m[2, 1]);
            Vector3 yRaw = c1 - Vector3.Dot(x, c1) * x;
            Vector3 y = yRaw.sqrMagnitude > 1e-12f ? yRaw.normalized : Vector3.up;

            Vector3 z = Vector3.Cross(x, y);
            if (z.sqrMagnitude <= 1e-12f)
            {
                y = Mathf.Abs(x.y) < 0.9f ? Vector3.Cross(Vector3.up, x).normalized : Vector3.Cross(Vector3.right, x).normalized;
                z = Vector3.Cross(x, y);
            }
            z.Normalize();

            var outM = Matrix4x4.identity;
            outM[0, 0] = x.x; outM[0, 1] = y.x; outM[0, 2] = z.x;
            outM[1, 0] = x.y; outM[1, 1] = y.y; outM[1, 2] = z.y;
            outM[2, 0] = x.z; outM[2, 1] = y.z; outM[2, 2] = z.z;
            return outM;
        }

        /// <summary>
        /// Converts a proper SO(3) upper-3x3 matrix to a canonical unit quaternion (w &gt;= 0),
        /// matching host/src/location-alignment.ts matrixToQuaternion. Rejects reflections and NaN.
        /// </summary>
        public static bool TryMatrixToQuaternion(Matrix4x4 m, out Quaternion q)
        {
            q = Quaternion.identity;
            if (!IsFinite(m) || Determinant3x3(m) <= 0.5f) return false;

            float r00 = m[0, 0], r01 = m[0, 1], r02 = m[0, 2];
            float r10 = m[1, 0], r11 = m[1, 1], r12 = m[1, 2];
            float r20 = m[2, 0], r21 = m[2, 1], r22 = m[2, 2];
            float trace = r00 + r11 + r22;

            float x, y, z, w;
            if (trace > 0f)
            {
                float s = Mathf.Sqrt(trace + 1f) * 2f;
                w = 0.25f * s;
                x = (r21 - r12) / s;
                y = (r02 - r20) / s;
                z = (r10 - r01) / s;
            }
            else if (r00 > r11 && r00 > r22)
            {
                float s = Mathf.Sqrt(1f + r00 - r11 - r22) * 2f;
                w = (r21 - r12) / s;
                x = 0.25f * s;
                y = (r01 + r10) / s;
                z = (r02 + r20) / s;
            }
            else if (r11 > r22)
            {
                float s = Mathf.Sqrt(1f + r11 - r00 - r22) * 2f;
                w = (r02 - r20) / s;
                x = (r01 + r10) / s;
                y = 0.25f * s;
                z = (r12 + r21) / s;
            }
            else
            {
                float s = Mathf.Sqrt(1f + r22 - r00 - r11) * 2f;
                w = (r10 - r01) / s;
                x = (r02 + r20) / s;
                y = (r12 + r21) / s;
                z = 0.25f * s;
            }

            float norm = Mathf.Sqrt(x * x + y * y + z * z + w * w);
            if (!IsFinite(norm) || norm < 1e-8f) return false;

            float inv = w < 0f ? -1f / norm : 1f / norm;
            q = new Quaternion(x * inv, y * inv, z * inv, w * inv);
            return IsFinite(q);
        }

        /// <summary>
        /// Adjusts a camera-to-world pose for clockwise in-plane sensor image rotation (0/90/180/270, det == +1),
        /// matching host/src/location-alignment.ts rotateCameraPose.
        /// </summary>
        public static Matrix4x4 RotateCameraPose(Matrix4x4 pose, int rotationDegreesCW, bool openCvConvention = true)
        {
            int deg = NormalizeRotationDegreesCW(rotationDegreesCW);
            if (deg == 0) return pose;

            var r4 = Matrix4x4.identity;
            if (deg == 180)
            {
                r4[0, 0] = -1f;
                r4[1, 1] = -1f;
            }
            else if ((openCvConvention && deg == 90) || (!openCvConvention && deg == 270))
            {
                r4[0, 0] = 0f; r4[0, 1] = -1f;
                r4[1, 0] = 1f; r4[1, 1] = 0f;
            }
            else
            {
                r4[0, 0] = 0f; r4[0, 1] = 1f;
                r4[1, 0] = -1f; r4[1, 1] = 0f;
            }

            return pose * r4;
        }

        /// <summary>
        /// Rotates 3x3 row-major pinhole intrinsics to match clockwise image rotation (0/90/180/270),
        /// matching host/src/location-alignment.ts rotateIntrinsics.
        /// </summary>
        public static float[] RotateIntrinsics(
            float[] k9,
            int width,
            int height,
            int rotationDegreesCW,
            out int outWidth,
            out int outHeight)
        {
            if (k9 == null || k9.Length != 9)
            {
                throw new ArgumentException("Intrinsics must be a 9-element row-major 3x3 matrix.", nameof(k9));
            }
            int deg = NormalizeRotationDegreesCW(rotationDegreesCW);
            float fx = k9[0];
            float fy = k9[4];
            float cx = k9[2];
            float cy = k9[5];

            if (deg == 0)
            {
                outWidth = width;
                outHeight = height;
                return (float[])k9.Clone();
            }
            if (deg == 90)
            {
                outWidth = height;
                outHeight = width;
                return new[] { fy, 0f, (height - 1) - cy, 0f, fx, cx, 0f, 0f, 1f };
            }
            if (deg == 180)
            {
                outWidth = width;
                outHeight = height;
                return new[] { fx, 0f, (width - 1) - cx, 0f, fy, (height - 1) - cy, 0f, 0f, 1f };
            }
            outWidth = height;
            outHeight = width;
            return new[] { fy, 0f, cy, 0f, fx, (width - 1) - cx, 0f, 0f, 1f };
        }

        /// <summary>Normalizes any integer angle in multiples of 90 degrees to {0, 90, 180, 270}.</summary>
        public static int NormalizeRotationDegreesCW(int degrees)
        {
            int mod = ((degrees % 360) + 360) % 360;
            if (mod == 0 || mod == 90 || mod == 180 || mod == 270) return mod;
            return ((Mathf.RoundToInt(mod / 90f) % 4) + 4) % 4 * 90;
        }

        /// <summary>Parses a 16-element flat row-major float array into a Unity Matrix4x4.</summary>
        public static bool TryFromRowMajor(float[] values16, out Matrix4x4 matrix)
        {
            matrix = Matrix4x4.identity;
            if (values16 == null || values16.Length != 16) return false;
            for (int r = 0; r < 4; r++)
            {
                for (int c = 0; c < 4; c++)
                {
                    float v = values16[r * 4 + c];
                    if (!IsFinite(v)) return false;
                    matrix[r, c] = v;
                }
            }
            return true;
        }

        /// <summary>Exports a Unity Matrix4x4 to a 16-element flat row-major float array.</summary>
        public static float[] ToRowMajor(Matrix4x4 matrix)
        {
            var values = new float[16];
            for (int r = 0; r < 4; r++)
            {
                for (int c = 0; c < 4; c++)
                {
                    values[r * 4 + c] = matrix[r, c];
                }
            }
            return values;
        }

        /// <summary>Parses a nested 4x4 row-major double array (RoomPackage v2 wire format) into a Unity Matrix4x4.</summary>
        public static bool TryFromNestedRowMajor(double[][] rows, out Matrix4x4 matrix)
        {
            matrix = Matrix4x4.identity;
            if (rows == null || rows.Length != 4) return false;
            for (int r = 0; r < 4; r++)
            {
                if (rows[r] == null || rows[r].Length != 4) return false;
                for (int c = 0; c < 4; c++)
                {
                    double v = rows[r][c];
                    if (!IsFinite(v)) return false;
                    matrix[r, c] = (float)v;
                }
            }
            return IsFinite(matrix);
        }

        /// <summary>Exports a Unity Matrix4x4 to nested 4x4 row-major double arrays.</summary>
        public static double[][] ToNestedRowMajor(Matrix4x4 matrix)
        {
            var rows = new double[4][];
            for (int r = 0; r < 4; r++)
            {
                rows[r] = new double[] { matrix[r, 0], matrix[r, 1], matrix[r, 2], matrix[r, 3] };
            }
            return rows;
        }

        /// <summary>Multiplies two nested 4x4 double matrices (left multiplication, matching RoomPackage v2).</summary>
        public static double[][] Multiply4x4(double[][] a, double[][] b)
        {
            var outM = new double[4][];
            for (int r = 0; r < 4; r++)
            {
                outM[r] = new double[4];
                for (int c = 0; c < 4; c++)
                {
                    double sum = 0.0;
                    for (int k = 0; k < 4; k++)
                    {
                        sum += a[r][k] * b[k][c];
                    }
                    outM[r][c] = sum;
                }
            }
            return outM;
        }

        private static Quaternion NormalizeSafe(Quaternion q)
        {
            float n = Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
            if (!IsFinite(n) || n < 1e-8f) return Quaternion.identity;
            return new Quaternion(q.x / n, q.y / n, q.z / n, q.w / n);
        }
    }
}
