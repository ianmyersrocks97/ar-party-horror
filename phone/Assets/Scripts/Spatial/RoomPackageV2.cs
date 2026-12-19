using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using UnityEngine;

namespace ARPartyHorror.Spatial
{
    /// <summary>
    /// Canonical metric RoomPackage v2 contract matching shared/room-package-v2.schema.json
    /// and host/src/room-package-v2.ts.
    /// Per-phone AR world alignment (roomToARWorld) is strictly forbidden from persistence/wire payloads.
    /// </summary>
    [Serializable]
    public sealed class RoomPackageV2
    {
        public const string ExpectedSchemaVersion = "haunt-room-package/2.0";
        public const string ExpectedVersion = "2.0";
        public const string ExpectedUnits = "meters";
        public const double ExpectedMetersPerUnit = 1.0;
        public const string ExpectedCoordinateSystem = "right-handed; +X right; +Y up; -Z forward";
        public const string ExpectedMatrixConvention = "row-major nested 4x4; column vectors; left multiplication";

        public const int MaxLandmarks = 128;
        public const int MaxNodeBindings = 64;
        public const double MinEnterRadiusMeters = 0.25;
        public const double MinForbiddenEnterRadiusMeters = 1.0;
        public const double MaxEnterRadiusMeters = 10.0;
        public const double MinExitHysteresisMeters = 0.05;
        public const double MaxExitHysteresisMeters = 5.0;

        private static readonly Regex Hex64Regex = new Regex("^[0-9a-f]{64}$", RegexOptions.Compiled);
        private static readonly Regex SafeIdRegex = new Regex("^[a-zA-Z0-9_-]{1,64}$", RegexOptions.Compiled);
        private static readonly Regex SafePosixCharsRegex = new Regex("^[A-Za-z0-9._/-]+$", RegexOptions.Compiled);
        private static readonly Regex DrivePrefixRegex = new Regex("^[A-Za-z]:", RegexOptions.Compiled);

        private static readonly HashSet<string> ForbiddenIds = new HashSet<string>(StringComparer.Ordinal)
        {
            "__proto__", "constructor", "prototype"
        };

        public static readonly HashSet<string> ValidReconstructionBackends = new HashSet<string>(StringComparer.Ordinal)
        {
            "mapanything-apache", "arcore-tracked-scan", "sandbox-synthetic", "manual"
        };

        public static readonly HashSet<string> ValidLandmarkKinds = new HashSet<string>(StringComparer.Ordinal)
        {
            "door", "corner", "light_fixture", "window", "mirror", "surface", "vent", "custom"
        };

        public static readonly HashSet<string> ValidLandmarkSources = new HashSet<string>(StringComparer.Ordinal)
        {
            "detected", "host_placed", "migrated_anchor", "sandbox_fixture"
        };

        public static readonly HashSet<string> ValidNodeBindingRoles = new HashSet<string>(StringComparer.Ordinal)
        {
            "spawn", "tribute_door", "exit_door", "offering_spot", "patrol", "cover", "hazard", "forbidden"
        };

        public static readonly HashSet<string> ValidNodeBindingSources = new HashSet<string>(StringComparer.Ordinal)
        {
            "auto_landmark", "host_placed", "sandbox_fixture"
        };

        public static readonly HashSet<string> ValidRelocalizationMethods = new HashSet<string>(StringComparer.Ordinal)
        {
            "xfeat-lightglue-pnp", "aliked-lightglue-pnp", "opencv-sift-pnp", "arcore-tracked-scan", "simulated"
        };

        public static readonly HashSet<string> ValidTrackingReadiness = new HashSet<string>(StringComparer.Ordinal)
        {
            "unqualified", "simulated", "pc_verified", "physical_qualified"
        };

        public static readonly HashSet<string> ValidPhysicsReadiness = new HashSet<string>(StringComparer.Ordinal)
        {
            "unqualified", "simulated", "mesh_verified"
        };

        public static readonly HashSet<string> ValidMigratedFromVersions = new HashSet<string>(StringComparer.Ordinal)
        {
            "1.0", "anchor-schema", "haunt-metric-sandbox/1"
        };

        [JsonProperty("schemaVersion", Required = Required.Always)]
        public string schemaVersion;

        [JsonProperty("version", Required = Required.Always)]
        public string version;

        [JsonProperty("roomId", Required = Required.Always)]
        public string roomId;

        [JsonProperty("frameId", Required = Required.Always)]
        public string frameId;

        [JsonProperty("mapRevision", Required = Required.Always)]
        public int mapRevision;

        [JsonProperty("jobId", Required = Required.AllowNull)]
        public string jobId;

        [JsonProperty("setId", Required = Required.AllowNull)]
        public string setId;

        [JsonProperty("reconstructionBackend", Required = Required.Always)]
        public string reconstructionBackend;

        [JsonProperty("units", Required = Required.Always)]
        public string units;

        [JsonProperty("metersPerUnit", Required = Required.Always)]
        public double metersPerUnit;

        [JsonProperty("scaleConfidence", Required = Required.AllowNull)]
        public double? scaleConfidence;

        [JsonProperty("coordinateSystem", Required = Required.Always)]
        public string coordinateSystem;

        [JsonProperty("up", Required = Required.Always)]
        public double[] up;

        [JsonProperty("matrixConvention", Required = Required.Always)]
        public string matrixConvention;

        [JsonProperty("reconstructionToRoom", Required = Required.Always)]
        public double[][] reconstructionToRoom;

        [JsonProperty("roomToReconstruction", Required = Required.Always)]
        public double[][] roomToReconstruction;

        /// <summary>
        /// Always null in canonical packages. Per-phone AR world alignment is runtime-only
        /// and must never be persisted into RoomPackage v2.
        /// </summary>
        [JsonProperty("roomToARWorld", NullValueHandling = NullValueHandling.Include)]
        public object roomToARWorld;

        [JsonProperty("bounds", Required = Required.Always)]
        public RoomAabbV2 bounds;

        [JsonProperty("actorClearanceMeters", Required = Required.Always)]
        public double actorClearanceMeters;

        [JsonProperty("assets", Required = Required.Always)]
        public RoomAssetsV2 assets;

        [JsonProperty("landmarks", Required = Required.Always)]
        public List<RoomLandmarkV2> landmarks = new List<RoomLandmarkV2>();

        [JsonProperty("nodeBindings", Required = Required.Always)]
        public List<RoomNodeBindingV2> nodeBindings = new List<RoomNodeBindingV2>();

        [JsonProperty("tracking", Required = Required.Always)]
        public RoomTrackingV2 tracking;

        [JsonProperty("physicsReadiness", Required = Required.Always)]
        public string physicsReadiness;

        [JsonProperty("sourceClips", Required = Required.Always)]
        public List<RoomSourceClipV2> sourceClips = new List<RoomSourceClipV2>();

        [JsonProperty("provenance", NullValueHandling = NullValueHandling.Ignore)]
        public RoomProvenanceV2 provenance;

        [JsonIgnore]
        public string CoordinateConvention => coordinateSystem;

        /// <summary>
        /// Infers the default reconstruction frame convention from reconstructionToRoom:
        /// OpenCV-Y-down reconstructions invert the Y axis to reach canonical +Y up (m[1][1] &lt; 0),
        /// whereas RH +Y-up reconstructions preserve Y orientation (m[1][1] &gt;= 0).
        /// </summary>
        [JsonIgnore]
        public RoomFrameConvention DefaultReconstructionConvention =>
            reconstructionToRoom != null &&
            reconstructionToRoom.Length == 4 &&
            reconstructionToRoom[1] != null &&
            reconstructionToRoom[1].Length == 4 &&
            reconstructionToRoom[1][1] < 0.0
                ? RoomFrameConvention.OpenCvYDown
                : RoomFrameConvention.RoomRhYUp;

        /// <summary>
        /// Binds child landmarks and nodeBindings back to this package so their UnityRoomPosition /
        /// UnityRoomRotation helpers transform through roomToReconstruction automatically.
        /// </summary>
        public void BindCoordinateContext()
        {
            if (landmarks != null)
            {
                for (int i = 0; i < landmarks.Count; i++)
                {
                    if (landmarks[i] != null) landmarks[i].OwnerPackage = this;
                }
            }
            if (nodeBindings != null)
            {
                for (int i = 0; i < nodeBindings.Count; i++)
                {
                    if (nodeBindings[i] != null) nodeBindings[i].OwnerPackage = this;
                }
            }
        }

        public bool TryGetReconstructionToRoomMatrix(out Matrix4x4 matrix)
        {
            return CoordinateFrameMath.TryFromNestedRowMajor(reconstructionToRoom, out matrix) &&
                   CoordinateFrameMath.IsStrictRigid(matrix);
        }

        public bool TryGetRoomToReconstructionMatrix(out Matrix4x4 matrix)
        {
            return CoordinateFrameMath.TryFromNestedRowMajor(roomToReconstruction, out matrix) &&
                   CoordinateFrameMath.IsStrictRigid(matrix);
        }

        /// <summary>
        /// Converts a point in Unity-LH reconstruction/room space into canonical metric RoomPackage v2
        /// coordinates (RH, +X right, +Y up, -Z forward) via reconstructionToRoom.
        /// </summary>
        public bool TryUnityRoomPointToCanonicalRoom(
            Vector3 unityRoomPoint,
            out Vector3 canonicalRoomPoint,
            RoomFrameConvention? convention = null)
        {
            canonicalRoomPoint = Vector3.zero;
            if (!CoordinateFrameMath.IsFinite(unityRoomPoint) || !TryGetReconstructionToRoomMatrix(out var reconToRoom))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Vector3 reconPoint = CoordinateFrameMath.UnityPointToServerRoom(unityRoomPoint, conv);
            canonicalRoomPoint = reconToRoom.MultiplyPoint3x4(reconPoint);
            return CoordinateFrameMath.IsFinite(canonicalRoomPoint);
        }

        /// <summary>
        /// Converts a canonical metric RoomPackage v2 point (RH, +X right, +Y up, -Z forward)
        /// into Unity-LH reconstruction/room space via roomToReconstruction (rigid inverse).
        /// </summary>
        public bool TryCanonicalRoomPointToUnityRoom(
            Vector3 canonicalRoomPoint,
            out Vector3 unityRoomPoint,
            RoomFrameConvention? convention = null)
        {
            unityRoomPoint = Vector3.zero;
            if (!CoordinateFrameMath.IsFinite(canonicalRoomPoint) || !TryGetRoomToReconstructionMatrix(out var roomToRecon))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Vector3 reconPoint = roomToRecon.MultiplyPoint3x4(canonicalRoomPoint);
            unityRoomPoint = CoordinateFrameMath.ServerRoomPointToUnity(reconPoint, conv);
            return CoordinateFrameMath.IsFinite(unityRoomPoint);
        }

        /// <summary>
        /// Converts a direction/normal vector from Unity-LH reconstruction/room space into canonical Room RH
        /// using the rotational part of reconstructionToRoom.
        /// </summary>
        public bool TryUnityRoomDirectionToCanonicalRoom(
            Vector3 unityRoomDirection,
            out Vector3 canonicalRoomDirection,
            RoomFrameConvention? convention = null)
        {
            canonicalRoomDirection = Vector3.up;
            if (!CoordinateFrameMath.IsFinite(unityRoomDirection) || !TryGetReconstructionToRoomMatrix(out var reconToRoom))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Vector3 reconDir = CoordinateFrameMath.UnityPointToServerRoom(unityRoomDirection, conv);
            canonicalRoomDirection = reconToRoom.MultiplyVector(reconDir);
            return CoordinateFrameMath.IsFinite(canonicalRoomDirection);
        }

        /// <summary>
        /// Converts a direction/normal vector from canonical Room RH into Unity-LH reconstruction/room space
        /// using the rotational part of roomToReconstruction.
        /// </summary>
        public bool TryCanonicalRoomDirectionToUnityRoom(
            Vector3 canonicalRoomDirection,
            out Vector3 unityRoomDirection,
            RoomFrameConvention? convention = null)
        {
            unityRoomDirection = Vector3.up;
            if (!CoordinateFrameMath.IsFinite(canonicalRoomDirection) || !TryGetRoomToReconstructionMatrix(out var roomToRecon))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Vector3 reconDir = roomToRecon.MultiplyVector(canonicalRoomDirection);
            unityRoomDirection = CoordinateFrameMath.ServerRoomPointToUnity(reconDir, conv);
            return CoordinateFrameMath.IsFinite(unityRoomDirection);
        }

        /// <summary>
        /// Converts an orientation quaternion from Unity-LH reconstruction/room space into canonical Room RH
        /// (preserving det(R) == +1): R_canonical = R_reconToRoom * C_basis * R_unity * C_z.
        /// </summary>
        public bool TryUnityRoomRotationToCanonicalRoom(
            Quaternion unityRoomRotation,
            out Quaternion canonicalRoomRotation,
            RoomFrameConvention? convention = null)
        {
            canonicalRoomRotation = Quaternion.identity;
            if (!CoordinateFrameMath.IsFinite(unityRoomRotation) || !TryGetReconstructionToRoomMatrix(out var reconToRoom))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Matrix4x4 basis = conv == RoomFrameConvention.RoomRhYUp
                ? CoordinateFrameMath.RoomRhToUnityLhBasis
                : CoordinateFrameMath.OpenCvToUnityBasis;
            Matrix4x4 reconToRoomRot = reconToRoom;
            reconToRoomRot[0, 3] = 0f;
            reconToRoomRot[1, 3] = 0f;
            reconToRoomRot[2, 3] = 0f;
            Matrix4x4 unityRotMat = Matrix4x4.Rotate(unityRoomRotation.normalized);
            Matrix4x4 canonicalRotMat = reconToRoomRot * basis * unityRotMat * CoordinateFrameMath.RoomRhToUnityLhBasis;
            return CoordinateFrameMath.TryMatrixToQuaternion(CoordinateFrameMath.ProjectToSO3(canonicalRotMat), out canonicalRoomRotation);
        }

        /// <summary>
        /// Converts an orientation quaternion from canonical Room RH into Unity-LH reconstruction/room space
        /// (exact inverse of TryUnityRoomRotationToCanonicalRoom): R_unity = C_basis * R_roomToRecon * R_canonical * C_z.
        /// </summary>
        public bool TryCanonicalRoomRotationToUnityRoom(
            Quaternion canonicalRoomRotation,
            out Quaternion unityRoomRotation,
            RoomFrameConvention? convention = null)
        {
            unityRoomRotation = Quaternion.identity;
            if (!CoordinateFrameMath.IsFinite(canonicalRoomRotation) || !TryGetRoomToReconstructionMatrix(out var roomToRecon))
            {
                return false;
            }
            RoomFrameConvention conv = convention ?? DefaultReconstructionConvention;
            Matrix4x4 basis = conv == RoomFrameConvention.RoomRhYUp
                ? CoordinateFrameMath.RoomRhToUnityLhBasis
                : CoordinateFrameMath.OpenCvToUnityBasis;
            Matrix4x4 roomToReconRot = roomToRecon;
            roomToReconRot[0, 3] = 0f;
            roomToReconRot[1, 3] = 0f;
            roomToReconRot[2, 3] = 0f;
            Matrix4x4 canonicalRotMat = Matrix4x4.Rotate(canonicalRoomRotation.normalized);
            Matrix4x4 unityRotMat = basis * roomToReconRot * canonicalRotMat * CoordinateFrameMath.RoomRhToUnityLhBasis;
            return CoordinateFrameMath.TryMatrixToQuaternion(CoordinateFrameMath.ProjectToSO3(unityRotMat), out unityRoomRotation);
        }

        public bool TryGetLandmarkUnityRoomPosition(
            RoomLandmarkV2 landmark,
            out Vector3 unityRoomPosition,
            RoomFrameConvention? convention = null)
        {
            unityRoomPosition = Vector3.zero;
            if (landmark == null || !IsFiniteVec3(landmark.position)) return false;
            return TryCanonicalRoomPointToUnityRoom(landmark.CanonicalPosition, out unityRoomPosition, convention);
        }

        public bool TryGetLandmarkUnityRoomRotation(
            RoomLandmarkV2 landmark,
            out Quaternion unityRoomRotation,
            RoomFrameConvention? convention = null)
        {
            unityRoomRotation = Quaternion.identity;
            if (landmark == null || !IsFiniteQuat(landmark.rotation)) return false;
            return TryCanonicalRoomRotationToUnityRoom(landmark.CanonicalRotation, out unityRoomRotation, convention);
        }

        public bool TryGetNodeBindingUnityRoomPosition(
            RoomNodeBindingV2 binding,
            out Vector3 unityRoomPosition,
            RoomFrameConvention? convention = null)
        {
            unityRoomPosition = Vector3.zero;
            if (binding == null || !IsFiniteVec3(binding.position)) return false;
            return TryCanonicalRoomPointToUnityRoom(binding.CanonicalPosition, out unityRoomPosition, convention);
        }

        public static RoomPackageV2 DeserializeAndValidate(string json, out List<string> errors)
        {
            errors = new List<string>();
            if (string.IsNullOrWhiteSpace(json))
            {
                errors.Add("RoomPackage v2 JSON is empty.");
                return null;
            }

            RoomPackageV2 pkg;
            try
            {
                var settings = new JsonSerializerSettings
                {
                    MissingMemberHandling = MissingMemberHandling.Error,
                    FloatParseHandling = FloatParseHandling.Double
                };
                pkg = JsonConvert.DeserializeObject<RoomPackageV2>(json, settings);
            }
            catch (Exception ex)
            {
                errors.Add("Failed to deserialize RoomPackage v2: " + ex.Message);
                return null;
            }

            if (pkg == null)
            {
                errors.Add("Deserialized RoomPackage v2 is null.");
                return null;
            }

            if (!pkg.Validate(out errors))
            {
                return null;
            }

            pkg.BindCoordinateContext();
            return pkg;
        }

        /// <summary>
        /// Serializes this package for wire/persistence while guaranteeing roomToARWorld is null.
        /// Throws if validation fails.
        /// </summary>
        public string SerializeForWire()
        {
            roomToARWorld = null;
            if (!Validate(out var errors))
            {
                throw new InvalidOperationException("Cannot serialize invalid RoomPackage v2: " + string.Join("; ", errors));
            }
            return JsonConvert.SerializeObject(this, Formatting.None);
        }

        public RoomPackageV2 DeepClone()
        {
            string raw = JsonConvert.SerializeObject(this, Formatting.None);
            var clone = JsonConvert.DeserializeObject<RoomPackageV2>(raw);
            if (clone != null)
            {
                clone.roomToARWorld = null;
                clone.BindCoordinateContext();
            }
            return clone;
        }

        public bool Validate(out List<string> errors)
        {
            errors = new List<string>();

            if (!string.Equals(schemaVersion, ExpectedSchemaVersion, StringComparison.Ordinal))
                errors.Add($"schemaVersion must be '{ExpectedSchemaVersion}'.");

            if (!string.Equals(version, ExpectedVersion, StringComparison.Ordinal))
                errors.Add($"version must be '{ExpectedVersion}'.");

            if (string.IsNullOrEmpty(roomId) || roomId.Length > 100)
                errors.Add("roomId must be 1..100 characters.");

            if (!IsHex64(frameId))
                errors.Add("frameId must be a 64-char lowercase hex sha256.");

            if (mapRevision < 0)
                errors.Add("mapRevision must be >= 0.");

            if (jobId != null && (jobId.Length < 1 || jobId.Length > 100))
                errors.Add("jobId must be null or 1..100 characters.");

            if (setId != null && (setId.Length < 1 || setId.Length > 100))
                errors.Add("setId must be null or 1..100 characters.");

            if (string.IsNullOrEmpty(reconstructionBackend) || !ValidReconstructionBackends.Contains(reconstructionBackend))
                errors.Add($"Invalid reconstructionBackend '{reconstructionBackend}'.");

            if (!string.Equals(units, ExpectedUnits, StringComparison.Ordinal))
                errors.Add($"units must be '{ExpectedUnits}'.");

            if (!CoordinateFrameMath.IsFinite(metersPerUnit) || Math.Abs(metersPerUnit - ExpectedMetersPerUnit) > 1e-9)
                errors.Add("metersPerUnit must be 1.");

            if (scaleConfidence.HasValue && (!CoordinateFrameMath.IsFinite(scaleConfidence.Value) || scaleConfidence.Value < 0.0 || scaleConfidence.Value > 1.0))
                errors.Add("scaleConfidence must be null or in [0, 1].");

            if (!string.Equals(coordinateSystem, ExpectedCoordinateSystem, StringComparison.Ordinal))
                errors.Add($"coordinateSystem must be '{ExpectedCoordinateSystem}'.");

            if (up == null || up.Length != 3 || Math.Abs(up[0]) > 1e-9 || Math.Abs(up[1] - 1.0) > 1e-9 || Math.Abs(up[2]) > 1e-9)
                errors.Add("up must be [0, 1, 0].");

            if (!string.Equals(matrixConvention, ExpectedMatrixConvention, StringComparison.Ordinal))
                errors.Add($"matrixConvention must be '{ExpectedMatrixConvention}'.");

            if (roomToARWorld != null)
                errors.Add("roomToARWorld must be null; per-phone AR world alignment cannot be persisted.");

            bool rigidA = CoordinateFrameMath.IsStrictRigid(reconstructionToRoom);
            if (!rigidA)
                errors.Add("reconstructionToRoom must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1).");

            bool rigidB = CoordinateFrameMath.IsStrictRigid(roomToReconstruction);
            if (!rigidB)
                errors.Add("roomToReconstruction must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1).");

            if (rigidA && rigidB)
            {
                double[][] prod = CoordinateFrameMath.Multiply4x4(reconstructionToRoom, roomToReconstruction);
                bool isIdentity = true;
                for (int r = 0; r < 4 && isIdentity; r++)
                {
                    for (int c = 0; c < 4; c++)
                    {
                        double target = r == c ? 1.0 : 0.0;
                        if (Math.Abs(prod[r][c] - target) > 1e-5)
                        {
                            isIdentity = false;
                            break;
                        }
                    }
                }
                if (!isIdentity)
                    errors.Add("roomToReconstruction must be the strict inverse of reconstructionToRoom.");
            }

            bool validBounds = bounds != null && bounds.ValidateRoomBounds(errors);

            if (!CoordinateFrameMath.IsFinite(actorClearanceMeters) || actorClearanceMeters < 0.1 || actorClearanceMeters > 2.0)
                errors.Add("actorClearanceMeters must be in [0.1, 2.0].");

            if (assets == null)
                errors.Add("assets object is required.");
            else
                assets.Validate(errors);

            var landmarkIds = new HashSet<string>(StringComparer.Ordinal);
            if (landmarks == null)
            {
                errors.Add("landmarks array is required.");
            }
            else
            {
                if (landmarks.Count > MaxLandmarks)
                    errors.Add($"landmarks count {landmarks.Count} exceeds maximum {MaxLandmarks}.");

                for (int i = 0; i < landmarks.Count; i++)
                {
                    RoomLandmarkV2 lm = landmarks[i];
                    if (lm == null)
                    {
                        errors.Add($"landmarks[{i}] is null.");
                        continue;
                    }
                    lm.Validate(errors);
                    if (!string.IsNullOrEmpty(lm.id) && !landmarkIds.Add(lm.id))
                        errors.Add($"Duplicate landmark id '{lm.id}'.");
                    if (validBounds && IsFiniteVec3(lm.position) && !bounds.Contains(lm.position))
                        errors.Add($"Landmark '{lm.id}' position is outside room bounds.");
                }
            }

            var nodeIds = new HashSet<string>(StringComparer.Ordinal);
            if (nodeBindings == null)
            {
                errors.Add("nodeBindings array is required.");
            }
            else
            {
                if (nodeBindings.Count > MaxNodeBindings)
                    errors.Add($"nodeBindings count {nodeBindings.Count} exceeds maximum {MaxNodeBindings}.");

                for (int i = 0; i < nodeBindings.Count; i++)
                {
                    RoomNodeBindingV2 nb = nodeBindings[i];
                    if (nb == null)
                    {
                        errors.Add($"nodeBindings[{i}] is null.");
                        continue;
                    }
                    nb.Validate(errors);
                    if (!string.IsNullOrEmpty(nb.nodeId) && !nodeIds.Add(nb.nodeId))
                        errors.Add($"Duplicate nodeBinding nodeId '{nb.nodeId}'.");
                    if (nb.landmarkId != null && !landmarkIds.Contains(nb.landmarkId))
                        errors.Add($"nodeBinding '{nb.nodeId}' references unknown landmarkId '{nb.landmarkId}'.");
                    if (validBounds && IsFiniteVec3(nb.position) && !bounds.Contains(nb.position))
                        errors.Add($"nodeBinding '{nb.nodeId}' position is outside room bounds.");
                }
            }

            if (tracking == null)
                errors.Add("tracking object is required.");
            else
                tracking.Validate(errors);

            if (string.IsNullOrEmpty(physicsReadiness) || !ValidPhysicsReadiness.Contains(physicsReadiness))
                errors.Add($"Invalid physicsReadiness '{physicsReadiness}'.");

            if (sourceClips == null)
            {
                errors.Add("sourceClips array is required.");
            }
            else
            {
                for (int i = 0; i < sourceClips.Count; i++)
                {
                    RoomSourceClipV2 clip = sourceClips[i];
                    if (clip == null)
                    {
                        errors.Add($"sourceClips[{i}] is null.");
                        continue;
                    }
                    if (string.IsNullOrEmpty(clip.clipId) || clip.clipId.Length > 100)
                        errors.Add($"sourceClips[{i}].clipId must be 1..100 characters.");
                    if (!IsHex64(clip.sha256))
                        errors.Add($"sourceClips[{i}].sha256 must be a 64-char lowercase hex sha256.");
                    if (clip.bytes < 1)
                        errors.Add($"sourceClips[{i}].bytes must be >= 1.");
                }
            }

            if (provenance != null)
            {
                provenance.Validate(errors);
            }

            if (errors.Count == 0)
            {
                BindCoordinateContext();
            }

            return errors.Count == 0;
        }

        public static bool IsHex64(string value)
        {
            return !string.IsNullOrEmpty(value) && Hex64Regex.IsMatch(value);
        }

        public static bool IsSafeId(string value)
        {
            return !string.IsNullOrEmpty(value) && SafeIdRegex.IsMatch(value) && !ForbiddenIds.Contains(value);
        }

        public static bool IsSafeRelativePosixPath(string value)
        {
            if (string.IsNullOrEmpty(value) || value.Length > 240) return false;
            if (value.StartsWith("/", StringComparison.Ordinal) || value.Contains("\\") || DrivePrefixRegex.IsMatch(value))
                return false;
            if (!SafePosixCharsRegex.IsMatch(value)) return false;

            string[] segments = value.Split('/');
            for (int i = 0; i < segments.Length; i++)
            {
                string seg = segments[i];
                if (seg.Length == 0 || seg == "." || seg == "..") return false;
            }
            return true;
        }

        public static bool IsFiniteVec3(double[] v)
        {
            return v != null && v.Length == 3 &&
                   CoordinateFrameMath.IsFinite(v[0]) &&
                   CoordinateFrameMath.IsFinite(v[1]) &&
                   CoordinateFrameMath.IsFinite(v[2]);
        }

        public static bool IsFiniteQuat(double[] q)
        {
            return q != null && q.Length == 4 &&
                   CoordinateFrameMath.IsFinite(q[0]) &&
                   CoordinateFrameMath.IsFinite(q[1]) &&
                   CoordinateFrameMath.IsFinite(q[2]) &&
                   CoordinateFrameMath.IsFinite(q[3]);
        }
    }

    [Serializable]
    public sealed class RoomAabbV2
    {
        [JsonProperty("min", Required = Required.Always)]
        public double[] min;

        [JsonProperty("max", Required = Required.Always)]
        public double[] max;

        public bool ValidateRoomBounds(List<string> errors)
        {
            if (!RoomPackageV2.IsFiniteVec3(min) || !RoomPackageV2.IsFiniteVec3(max))
            {
                errors.Add("bounds.min and bounds.max must be finite 3-element arrays.");
                return false;
            }
            bool ok = true;
            for (int i = 0; i < 3; i++)
            {
                double span = max[i] - min[i];
                if (!(min[i] < max[i]) || span < 0.5 || span > 100.0)
                {
                    errors.Add($"bounds axis {i} must satisfy min < max with span in [0.5, 100.0] meters.");
                    ok = false;
                }
            }
            return ok;
        }

        public bool ValidateOptionalBounds(string context, List<string> errors)
        {
            if (!RoomPackageV2.IsFiniteVec3(min) || !RoomPackageV2.IsFiniteVec3(max))
            {
                errors.Add($"{context} bounds must have finite 3-element min/max.");
                return false;
            }
            bool ok = true;
            for (int i = 0; i < 3; i++)
            {
                if (min[i] > max[i])
                {
                    errors.Add($"{context} bounds are inverted on axis {i}.");
                    ok = false;
                }
            }
            return ok;
        }

        public bool Contains(double[] p)
        {
            return p[0] >= min[0] && p[0] <= max[0] &&
                   p[1] >= min[1] && p[1] <= max[1] &&
                   p[2] >= min[2] && p[2] <= max[2];
        }
    }

    [Serializable]
    public sealed class RoomAssetRefV2
    {
        [JsonProperty("path", Required = Required.Always)]
        public string path;

        [JsonProperty("sha256", Required = Required.Always)]
        public string sha256;

        [JsonProperty("bytes", Required = Required.Always)]
        public long bytes;

        public void Validate(string slot, List<string> errors)
        {
            if (!RoomPackageV2.IsSafeRelativePosixPath(path))
                errors.Add($"assets.{slot}.path must be a safe relative POSIX path.");
            if (!RoomPackageV2.IsHex64(sha256))
                errors.Add($"assets.{slot}.sha256 must be a 64-char lowercase hex sha256.");
            if (bytes < 1)
                errors.Add($"assets.{slot}.bytes must be >= 1.");
        }
    }

    [Serializable]
    public sealed class RoomAssetsV2
    {
        [JsonProperty("visual", Required = Required.AllowNull)]
        public RoomAssetRefV2 visual;

        [JsonProperty("collision", Required = Required.AllowNull)]
        public RoomAssetRefV2 collision;

        [JsonProperty("occlusion", Required = Required.AllowNull)]
        public RoomAssetRefV2 occlusion;

        [JsonProperty("cameras", Required = Required.AllowNull)]
        public RoomAssetRefV2 cameras;

        [JsonProperty("frames", Required = Required.AllowNull)]
        public RoomAssetRefV2 frames;

        [JsonProperty("localizationIndex", Required = Required.AllowNull)]
        public RoomAssetRefV2 localizationIndex;

        public void Validate(List<string> errors)
        {
            visual?.Validate("visual", errors);
            collision?.Validate("collision", errors);
            occlusion?.Validate("occlusion", errors);
            cameras?.Validate("cameras", errors);
            frames?.Validate("frames", errors);
            localizationIndex?.Validate("localizationIndex", errors);
        }
    }

    [Serializable]
    public sealed class RoomLandmarkV2
    {
        [JsonProperty("id", Required = Required.Always)]
        public string id;

        [JsonProperty("kind", Required = Required.Always)]
        public string kind;

        [JsonProperty("label", Required = Required.Always)]
        public string label;

        [JsonProperty("position", Required = Required.Always)]
        public double[] position;

        [JsonProperty("rotation", Required = Required.Always)]
        public double[] rotation;

        [JsonProperty("normal", Required = Required.AllowNull)]
        public double[] normal;

        [JsonProperty("bounds", Required = Required.AllowNull)]
        public RoomAabbV2 bounds;

        [JsonProperty("confidence", Required = Required.Always)]
        public double confidence;

        [JsonProperty("source", Required = Required.Always)]
        public string source;

        [JsonProperty("excludeFromLocalization", Required = Required.Always)]
        public bool excludeFromLocalization;

        [JsonIgnore]
        internal RoomPackageV2 OwnerPackage;

        [JsonIgnore]
        public Vector3 CanonicalPosition =>
            position != null && position.Length == 3
                ? new Vector3((float)position[0], (float)position[1], (float)position[2])
                : Vector3.zero;

        [JsonIgnore]
        public Vector3 UnityRoomPosition => GetUnityRoomPosition(OwnerPackage);

        public Vector3 GetUnityRoomPosition(RoomPackageV2 package, RoomFrameConvention? convention = null)
        {
            if (package != null && package.TryCanonicalRoomPointToUnityRoom(CanonicalPosition, out var unityPos, convention))
            {
                return unityPos;
            }
            return CoordinateFrameMath.RoomRhPointToUnityLh(CanonicalPosition);
        }

        [JsonIgnore]
        public Quaternion CanonicalRotation =>
            rotation != null && rotation.Length == 4
                ? new Quaternion((float)rotation[0], (float)rotation[1], (float)rotation[2], (float)rotation[3])
                : Quaternion.identity;

        [JsonIgnore]
        public Quaternion UnityRoomRotation => GetUnityRoomRotation(OwnerPackage);

        public Quaternion GetUnityRoomRotation(RoomPackageV2 package, RoomFrameConvention? convention = null)
        {
            if (package != null && package.TryCanonicalRoomRotationToUnityRoom(CanonicalRotation, out var unityRot, convention))
            {
                return unityRot;
            }
            return CoordinateFrameMath.RoomRhQuaternionToUnityLh(CanonicalRotation);
        }

        public void Validate(List<string> errors)
        {
            if (!RoomPackageV2.IsSafeId(id))
                errors.Add($"Landmark id '{id}' is invalid.");
            if (string.IsNullOrEmpty(kind) || !RoomPackageV2.ValidLandmarkKinds.Contains(kind))
                errors.Add($"Landmark '{id}' has invalid kind '{kind}'.");
            if (string.IsNullOrEmpty(label) || label.Length > 80)
                errors.Add($"Landmark '{id}' label must be 1..80 characters.");
            if (!RoomPackageV2.IsFiniteVec3(position))
                errors.Add($"Landmark '{id}' position must be a finite 3-element array.");
            if (!RoomPackageV2.IsFiniteQuat(rotation))
            {
                errors.Add($"Landmark '{id}' rotation must be a finite 4-element unit quaternion.");
            }
            else
            {
                double qNorm = Math.Sqrt(rotation[0] * rotation[0] + rotation[1] * rotation[1] + rotation[2] * rotation[2] + rotation[3] * rotation[3]);
                if (Math.Abs(qNorm - 1.0) > 1e-3)
                    errors.Add($"Landmark '{id}' rotation must be a unit quaternion.");
            }

            if (normal != null)
            {
                if (!RoomPackageV2.IsFiniteVec3(normal))
                {
                    errors.Add($"Landmark '{id}' normal must be null or a finite 3-element unit vector.");
                }
                else
                {
                    double nNorm = Math.Sqrt(normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2]);
                    if (Math.Abs(nNorm - 1.0) > 1e-3)
                        errors.Add($"Landmark '{id}' normal must be a unit vector.");
                }
            }

            if (bounds != null)
            {
                bounds.ValidateOptionalBounds($"Landmark '{id}'", errors);
            }

            if (!CoordinateFrameMath.IsFinite(confidence) || confidence < 0.0 || confidence > 1.0)
                errors.Add($"Landmark '{id}' confidence must be in [0, 1].");

            if (string.IsNullOrEmpty(source) || !RoomPackageV2.ValidLandmarkSources.Contains(source))
                errors.Add($"Landmark '{id}' has invalid source '{source}'.");
        }
    }

    [Serializable]
    public sealed class RoomNodeBindingV2
    {
        [JsonProperty("nodeId", Required = Required.Always)]
        public string nodeId;

        [JsonProperty("landmarkId", Required = Required.AllowNull)]
        public string landmarkId;

        [JsonProperty("position", Required = Required.Always)]
        public double[] position;

        [JsonProperty("enterRadiusMeters", Required = Required.Always)]
        public double enterRadiusMeters;

        [JsonProperty("exitHysteresisMeters", Required = Required.Always)]
        public double exitHysteresisMeters;

        [JsonProperty("forbidden", Required = Required.Always)]
        public bool forbidden;

        [JsonProperty("role", Required = Required.AllowNull)]
        public string role;

        [JsonProperty("source", Required = Required.Always)]
        public string source;

        /// <summary>Effective exit radius in meters (enterRadiusMeters + exitHysteresisMeters).</summary>
        [JsonIgnore]
        public double ExitRadiusMeters => enterRadiusMeters + exitHysteresisMeters;

        [JsonIgnore]
        internal RoomPackageV2 OwnerPackage;

        [JsonIgnore]
        public Vector3 CanonicalPosition =>
            position != null && position.Length == 3
                ? new Vector3((float)position[0], (float)position[1], (float)position[2])
                : Vector3.zero;

        [JsonIgnore]
        public Vector3 UnityRoomPosition => GetUnityRoomPosition(OwnerPackage);

        public Vector3 GetUnityRoomPosition(RoomPackageV2 package, RoomFrameConvention? convention = null)
        {
            if (package != null && package.TryCanonicalRoomPointToUnityRoom(CanonicalPosition, out var unityPos, convention))
            {
                return unityPos;
            }
            return CoordinateFrameMath.RoomRhPointToUnityLh(CanonicalPosition);
        }

        public void Validate(List<string> errors)
        {
            if (!RoomPackageV2.IsSafeId(nodeId))
                errors.Add($"nodeBinding nodeId '{nodeId}' is invalid.");
            if (landmarkId != null && !RoomPackageV2.IsSafeId(landmarkId))
                errors.Add($"nodeBinding '{nodeId}' landmarkId '{landmarkId}' is invalid.");
            if (!RoomPackageV2.IsFiniteVec3(position))
                errors.Add($"nodeBinding '{nodeId}' position must be a finite 3-element array.");
            if (!CoordinateFrameMath.IsFinite(enterRadiusMeters) ||
                enterRadiusMeters < RoomPackageV2.MinEnterRadiusMeters ||
                enterRadiusMeters > RoomPackageV2.MaxEnterRadiusMeters)
            {
                errors.Add($"nodeBinding '{nodeId}' enterRadiusMeters must be in [0.25, 10.0].");
            }
            if (forbidden && CoordinateFrameMath.IsFinite(enterRadiusMeters) &&
                enterRadiusMeters < RoomPackageV2.MinForbiddenEnterRadiusMeters)
            {
                errors.Add($"Forbidden nodeBinding '{nodeId}' enterRadiusMeters must be >= 1.0m.");
            }
            if (!CoordinateFrameMath.IsFinite(exitHysteresisMeters) ||
                exitHysteresisMeters < RoomPackageV2.MinExitHysteresisMeters ||
                exitHysteresisMeters > RoomPackageV2.MaxExitHysteresisMeters)
            {
                errors.Add($"nodeBinding '{nodeId}' exitHysteresisMeters must be in [0.05, 5.0].");
            }
            if (role != null && !RoomPackageV2.ValidNodeBindingRoles.Contains(role))
                errors.Add($"nodeBinding '{nodeId}' has invalid role '{role}'.");
            if (string.IsNullOrEmpty(source) || !RoomPackageV2.ValidNodeBindingSources.Contains(source))
                errors.Add($"nodeBinding '{nodeId}' has invalid source '{source}'.");
        }
    }

    [Serializable]
    public sealed class RoomTrackingV2
    {
        [JsonProperty("relocalizationMethod", Required = Required.AllowNull)]
        public string relocalizationMethod;

        [JsonProperty("readiness", Required = Required.Always)]
        public string readiness;

        [JsonProperty("physicalPhoneQualified", Required = Required.Always)]
        public bool physicalPhoneQualified;

        public void Validate(List<string> errors)
        {
            if (relocalizationMethod != null && !RoomPackageV2.ValidRelocalizationMethods.Contains(relocalizationMethod))
                errors.Add($"tracking.relocalizationMethod '{relocalizationMethod}' is invalid.");
            if (string.IsNullOrEmpty(readiness) || !RoomPackageV2.ValidTrackingReadiness.Contains(readiness))
                errors.Add($"tracking.readiness '{readiness}' is invalid.");
        }
    }

    [Serializable]
    public sealed class RoomSourceClipV2
    {
        [JsonProperty("clipId", Required = Required.Always)]
        public string clipId;

        [JsonProperty("sha256", Required = Required.Always)]
        public string sha256;

        [JsonProperty("bytes", Required = Required.Always)]
        public long bytes;
    }

    [Serializable]
    public sealed class RoomProvenanceV2
    {
        [JsonProperty("migratedFromVersion", NullValueHandling = NullValueHandling.Ignore)]
        public string migratedFromVersion;

        [JsonProperty("sourceScaleMetersPerUnit", NullValueHandling = NullValueHandling.Ignore)]
        public double? sourceScaleMetersPerUnit;

        [JsonProperty("notes", NullValueHandling = NullValueHandling.Ignore)]
        public string notes;

        public void Validate(List<string> errors)
        {
            if (migratedFromVersion != null && !RoomPackageV2.ValidMigratedFromVersions.Contains(migratedFromVersion))
                errors.Add($"provenance.migratedFromVersion '{migratedFromVersion}' is invalid.");
            if (sourceScaleMetersPerUnit.HasValue && (!CoordinateFrameMath.IsFinite(sourceScaleMetersPerUnit.Value) || sourceScaleMetersPerUnit.Value <= 0.0))
                errors.Add("provenance.sourceScaleMetersPerUnit must be > 0.");
            if (notes != null && notes.Length > 500)
                errors.Add("provenance.notes must be <= 500 characters.");
        }
    }
}
