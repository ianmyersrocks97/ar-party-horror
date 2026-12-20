using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Spatial
{
    public enum LandmarkAuthHeaderMode
    {
        Bearer = 0,
        HostSecret = 1,
        AdminToken = 2
    }

    /// <summary>
    /// Host landmark review &amp; manual floor/wall tap placement controller.
    /// Edits RoomPackageV2.landmarks and RoomPackageV2.nodeBindings while enforcing
    /// canonical room bounds and forbidden node invariants (enterRadiusMeters &gt;= 1.0m,
    /// cannot unset forbidden or delete forbidden bindings), then submits
    /// PUT /api/rooms/:id/landmarks with expectedRevision and host/controller auth header.
    /// </summary>
    public sealed class LandmarkEditorController : MonoBehaviour
    {
        private static readonly List<ARRaycastHit> RaycastHits = new List<ARRaycastHit>();
        private static readonly Regex IdSanitizerRegex = new Regex("[^a-zA-Z0-9_-]+", RegexOptions.Compiled);

        [Header("Scene References (Optional)")]
        public ARRaycastManager RaycastManager;
        public RoomLocationTracker LocationTracker;

        [Header("Network Settings")]
        public int RequestTimeoutSeconds = 15;

        public event Action<RoomPackageV2> PackageLoaded;
        public event Action<RoomPackageV2> PackageSaved;
        public event Action<RoomPackageV2> WorkingPackageChanged;
        public event Action<string> StatusChanged;

        public RoomPackageV2 LoadedPackage { get; private set; }
        public RoomPackageV2 WorkingPackage { get; private set; }
        public string LastETag { get; private set; }
        public bool IsBusy { get; private set; }
        public bool IsDirty { get; private set; }

        private string serverOrigin;
        private string roomId;
        private string authSecret;
        private LandmarkAuthHeaderMode authMode = LandmarkAuthHeaderMode.Bearer;

        private bool hasExplicitAlignment;
        private Matrix4x4 explicitUnityWorldFromAr = Matrix4x4.identity;
        private readonly HashSet<string> immutableForbiddenNodeIds = new HashSet<string>(StringComparer.Ordinal);
        private UnityWebRequest activeRequest;

        /// <summary>
        /// Configures the host API endpoint and credentials used for GET /api/rooms/:id/package
        /// and PUT /api/rooms/:id/landmarks.
        /// </summary>
        public void Configure(
            string origin,
            string targetRoomId,
            string secret,
            LandmarkAuthHeaderMode headerMode = LandmarkAuthHeaderMode.Bearer)
        {
            if (!Uri.TryCreate(origin, UriKind.Absolute, out Uri uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
                !string.IsNullOrEmpty(uri.UserInfo))
            {
                throw new ArgumentException("A valid http(s) host origin is required.", nameof(origin));
            }
            if (string.IsNullOrWhiteSpace(targetRoomId) || targetRoomId.Length > 100)
            {
                throw new ArgumentException("roomId must be 1..100 characters.", nameof(targetRoomId));
            }
            if (string.IsNullOrWhiteSpace(secret))
            {
                throw new ArgumentException("Host secret or controller token is required.", nameof(secret));
            }

            serverOrigin = uri.GetLeftPart(UriPartial.Authority);
            roomId = targetRoomId.Trim();
            authSecret = secret.Trim();
            authMode = headerMode;
        }

        /// <summary>
        /// Loads an already-validated RoomPackageV2 into the editor (e.g., from cache or tests).
        /// </summary>
        public bool LoadPackage(RoomPackageV2 package, out string error)
        {
            error = null;
            if (package == null)
            {
                error = "RoomPackage v2 is null.";
                return false;
            }
            if (!package.Validate(out var errors))
            {
                error = string.Join("; ", errors);
                return false;
            }

            LoadedPackage = package.DeepClone();
            WorkingPackage = package.DeepClone();
            RefreshForbiddenNodeSet(LoadedPackage);
            IsDirty = false;
            PackageLoaded?.Invoke(LoadedPackage);
            WorkingPackageChanged?.Invoke(WorkingPackage);
            return true;
        }

        /// <summary>Discards unsaved edits and restores WorkingPackage from LoadedPackage.</summary>
        public void RevertEdits()
        {
            if (LoadedPackage == null) return;
            WorkingPackage = LoadedPackage.DeepClone();
            IsDirty = false;
            WorkingPackageChanged?.Invoke(WorkingPackage);
            EmitStatus("Reverted unsaved landmark edits.");
        }

        /// <summary>
        /// Sets an explicit proper Unity-LH similarity alignment (unityWorldFromAr) for tap placement.
        /// If unset, the controller reads the smoothed alignment from LocationTracker.PoseFilter.
        /// </summary>
        public bool SetAlignmentTransform(Matrix4x4 unityWorldFromAr)
        {
            if (!CoordinateFrameMath.TryDecomposeSimilarity(unityWorldFromAr, out _, out _, out _))
            {
                return false;
            }
            explicitUnityWorldFromAr = unityWorldFromAr;
            hasExplicitAlignment = true;
            return true;
        }

        public void ClearExplicitAlignment()
        {
            hasExplicitAlignment = false;
            explicitUnityWorldFromAr = Matrix4x4.identity;
        }

        /// <summary>
        /// Fetches GET /api/rooms/:id/package with ETag conditional caching and validates the RoomPackageV2 contract.
        /// </summary>
        public Coroutine FetchRoomPackage(Action<bool, string> completed = null)
        {
            return StartCoroutine(FetchRoomPackageRoutine(completed));
        }

        /// <summary>
        /// Submits PUT /api/rooms/:id/landmarks with expectedRevision and host/controller auth header.
        /// Validates schema and forbidden node invariants before sending over the network.
        /// </summary>
        public Coroutine SubmitLandmarks(Action<bool, string, RoomPackageV2> completed = null)
        {
            return StartCoroutine(SubmitLandmarksRoutine(completed));
        }

        /// <summary>
        /// Raycasts a user screen tap against AR planes/feature points, converts the hit pose
        /// into canonical metric room coordinates (RH, +Y up, -Z forward), and inserts a host_placed landmark.
        /// </summary>
        public bool TryPlaceLandmarkFromScreenTap(
            Vector2 screenPosition,
            string kind,
            string label,
            out RoomLandmarkV2 placed,
            out string error,
            string optionalId = null)
        {
            placed = null;
            error = null;

            if (WorkingPackage == null)
            {
                error = "Load a RoomPackage v2 before placing landmarks.";
                return false;
            }
            if (RaycastManager == null)
            {
                error = "ARRaycastManager is not assigned.";
                return false;
            }
            if (!TryGetActiveUnityWorldFromAr(out var unityWorldFromAr))
            {
                error = "Room alignment is not locked yet. Relocalize before placing landmarks.";
                return false;
            }

            RaycastHits.Clear();
            bool hitPlane = RaycastManager.Raycast(
                screenPosition,
                RaycastHits,
                TrackableType.PlaneWithinPolygon | TrackableType.FeaturePoint);
            if (!hitPlane || RaycastHits.Count == 0)
            {
                error = "No floor or wall surface detected at tap point. Aim at a textured surface.";
                return false;
            }

            return TryPlaceLandmarkFromArPose(RaycastHits[0].pose, unityWorldFromAr, kind, label, out placed, out error, optionalId);
        }

        /// <summary>
        /// Converts an AR world Pose into canonical room coordinates using unityWorldFromAr and
        /// WorkingPackage.reconstructionToRoom, then adds it as a host_placed landmark.
        /// </summary>
        public bool TryPlaceLandmarkFromArPose(
            Pose arWorldPose,
            Matrix4x4 unityWorldFromAr,
            string kind,
            string label,
            out RoomLandmarkV2 placed,
            out string error,
            string optionalId = null,
            RoomFrameConvention? frameConvention = null)
        {
            placed = null;
            error = null;

            if (WorkingPackage == null)
            {
                error = "Load a RoomPackage v2 before placing landmarks.";
                return false;
            }
            if (!CoordinateFrameMath.TryDecomposeSimilarity(unityWorldFromAr, out _, out var alignRot, out _))
            {
                error = "Invalid room alignment matrix.";
                return false;
            }

            RoomFrameConvention convention = ResolveFrameConvention(frameConvention);

            Vector3 unityRoomPos = unityWorldFromAr.MultiplyPoint3x4(arWorldPose.position);
            if (!WorkingPackage.TryUnityRoomPointToCanonicalRoom(unityRoomPos, out var canonicalPos, convention))
            {
                error = "Failed to convert AR position through RoomPackage v2 reconstructionToRoom.";
                return false;
            }

            Quaternion unityRoomRot = (alignRot * arWorldPose.rotation).normalized;
            if (!WorkingPackage.TryUnityRoomRotationToCanonicalRoom(unityRoomRot, out var canonicalRot, convention))
            {
                error = "Failed to convert AR rotation through RoomPackage v2 reconstructionToRoom.";
                return false;
            }

            Vector3 unityRoomNormal = (alignRot * (arWorldPose.rotation * Vector3.up)).normalized;
            if (!WorkingPackage.TryUnityRoomDirectionToCanonicalRoom(unityRoomNormal, out var canonicalNormal, convention) ||
                canonicalNormal.sqrMagnitude < 1e-6f)
            {
                canonicalNormal = Vector3.up;
            }
            else
            {
                canonicalNormal.Normalize();
            }

            string safeKind = string.IsNullOrWhiteSpace(kind) ? "custom" : kind.Trim();
            string safeLabel = string.IsNullOrWhiteSpace(label) ? safeKind : label.Trim();
            if (safeLabel.Length > 80) safeLabel = safeLabel.Substring(0, 80);

            string id = !string.IsNullOrWhiteSpace(optionalId)
                ? SanitizeSafeId(optionalId)
                : GenerateUniqueLandmarkId(safeKind);

            var candidate = new RoomLandmarkV2
            {
                id = id,
                kind = safeKind,
                label = safeLabel,
                position = new double[] { canonicalPos.x, canonicalPos.y, canonicalPos.z },
                rotation = new double[] { canonicalRot.x, canonicalRot.y, canonicalRot.z, canonicalRot.w },
                normal = new double[] { canonicalNormal.x, canonicalNormal.y, canonicalNormal.z },
                bounds = null,
                confidence = 1.0,
                source = "host_placed",
                excludeFromLocalization = string.Equals(safeKind, "mirror", StringComparison.Ordinal)
            };

            if (!AddOrUpdateLandmark(candidate, out error))
            {
                return false;
            }

            placed = candidate;
            return true;
        }

        /// <summary>
        /// Converts a canonical landmark position into AR world coordinates via roomToReconstruction
        /// and the inverse of the active unityWorldFromAr alignment.
        /// </summary>
        public bool TryGetLandmarkArWorldPosition(
            RoomLandmarkV2 landmark,
            out Vector3 arWorldPosition,
            RoomFrameConvention? frameConvention = null)
        {
            arWorldPosition = Vector3.zero;
            if (WorkingPackage == null || landmark == null) return false;
            if (!TryGetActiveUnityWorldFromAr(out var unityWorldFromAr) ||
                !CoordinateFrameMath.TryInvertSimilarity(unityWorldFromAr, out var arFromUnityRoom))
            {
                return false;
            }
            if (!WorkingPackage.TryGetLandmarkUnityRoomPosition(landmark, out var unityRoomPos, ResolveFrameConvention(frameConvention)))
            {
                return false;
            }
            arWorldPosition = arFromUnityRoom.MultiplyPoint3x4(unityRoomPos);
            return CoordinateFrameMath.IsFinite(arWorldPosition);
        }

        /// <summary>
        /// Converts a canonical node binding position into AR world coordinates via roomToReconstruction
        /// and the inverse of the active unityWorldFromAr alignment.
        /// </summary>
        public bool TryGetNodeBindingArWorldPosition(
            RoomNodeBindingV2 binding,
            out Vector3 arWorldPosition,
            RoomFrameConvention? frameConvention = null)
        {
            arWorldPosition = Vector3.zero;
            if (WorkingPackage == null || binding == null) return false;
            if (!TryGetActiveUnityWorldFromAr(out var unityWorldFromAr) ||
                !CoordinateFrameMath.TryInvertSimilarity(unityWorldFromAr, out var arFromUnityRoom))
            {
                return false;
            }
            if (!WorkingPackage.TryGetNodeBindingUnityRoomPosition(binding, out var unityRoomPos, ResolveFrameConvention(frameConvention)))
            {
                return false;
            }
            arWorldPosition = arFromUnityRoom.MultiplyPoint3x4(unityRoomPos);
            return CoordinateFrameMath.IsFinite(arWorldPosition);
        }

        /// <summary>Adds or updates a landmark in WorkingPackage after full schema and room-bounds validation.</summary>
        public bool AddOrUpdateLandmark(RoomLandmarkV2 landmark, out string error)
        {
            error = null;
            if (WorkingPackage == null)
            {
                error = "No RoomPackage v2 is loaded.";
                return false;
            }
            if (landmark == null)
            {
                error = "Landmark cannot be null.";
                return false;
            }

            var validationErrors = new List<string>();
            landmark.Validate(validationErrors);
            if (validationErrors.Count > 0)
            {
                error = string.Join("; ", validationErrors);
                return false;
            }

            if (WorkingPackage.bounds != null && !WorkingPackage.bounds.Contains(landmark.position))
            {
                error = $"Landmark '{landmark.id}' position is outside room bounds.";
                return false;
            }

            int existingIndex = WorkingPackage.landmarks.FindIndex(l => l != null && string.Equals(l.id, landmark.id, StringComparison.Ordinal));
            if (existingIndex < 0 && WorkingPackage.landmarks.Count >= RoomPackageV2.MaxLandmarks)
            {
                error = $"Cannot exceed maximum {RoomPackageV2.MaxLandmarks} landmarks.";
                return false;
            }

            if (existingIndex >= 0) WorkingPackage.landmarks[existingIndex] = landmark;
            else WorkingPackage.landmarks.Add(landmark);
            landmark.OwnerPackage = WorkingPackage;

            // Sync position on any nodeBindings linked to this landmark.
            for (int i = 0; i < WorkingPackage.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 nb = WorkingPackage.nodeBindings[i];
                if (nb != null && string.Equals(nb.landmarkId, landmark.id, StringComparison.Ordinal))
                {
                    nb.position = new double[] { landmark.position[0], landmark.position[1], landmark.position[2] };
                }
            }

            IsDirty = true;
            WorkingPackageChanged?.Invoke(WorkingPackage);
            return true;
        }

        /// <summary>
        /// Removes a landmark by ID and safely detaches any nodeBindings pointing to it
        /// (preserving their metric positions and forbidden node invariants).
        /// </summary>
        public bool RemoveLandmark(string landmarkId, out string error)
        {
            error = null;
            if (WorkingPackage == null)
            {
                error = "No RoomPackage v2 is loaded.";
                return false;
            }
            int idx = WorkingPackage.landmarks.FindIndex(l => l != null && string.Equals(l.id, landmarkId, StringComparison.Ordinal));
            if (idx < 0)
            {
                error = $"Landmark '{landmarkId}' not found.";
                return false;
            }

            WorkingPackage.landmarks.RemoveAt(idx);
            for (int i = 0; i < WorkingPackage.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 nb = WorkingPackage.nodeBindings[i];
                if (nb != null && string.Equals(nb.landmarkId, landmarkId, StringComparison.Ordinal))
                {
                    nb.landmarkId = null;
                }
            }

            IsDirty = true;
            WorkingPackageChanged?.Invoke(WorkingPackage);
            return true;
        }

        /// <summary>
        /// Binds an existing or new gameplay node to a landmark, enforcing forbidden node invariants
        /// (forbidden flag cannot be cleared; forbidden nodes require enterRadiusMeters &gt;= 1.0m).
        /// </summary>
        public bool BindNodeToLandmark(
            string nodeId,
            string landmarkId,
            double? enterRadiusMeters,
            double? exitHysteresisMeters,
            out string error)
        {
            error = null;
            if (WorkingPackage == null)
            {
                error = "No RoomPackage v2 is loaded.";
                return false;
            }

            RoomLandmarkV2 landmark = WorkingPackage.landmarks.Find(l => l != null && string.Equals(l.id, landmarkId, StringComparison.Ordinal));
            if (landmark == null)
            {
                error = $"Unknown landmarkId '{landmarkId}'.";
                return false;
            }

            RoomNodeBindingV2 existing = WorkingPackage.nodeBindings.Find(nb => nb != null && string.Equals(nb.nodeId, nodeId, StringComparison.Ordinal));
            bool forbidden = existing != null ? existing.forbidden : immutableForbiddenNodeIds.Contains(nodeId);
            double enterR = enterRadiusMeters ?? (existing != null ? existing.enterRadiusMeters : (forbidden ? 1.5 : 1.0));
            double exitHyst = exitHysteresisMeters ?? (existing != null ? existing.exitHysteresisMeters : 0.4);
            string role = existing != null ? existing.role : (forbidden ? "forbidden" : null);

            return UpsertNodeBinding(
                nodeId,
                landmarkId,
                landmark.CanonicalPosition,
                enterR,
                exitHyst,
                forbidden,
                role,
                "host_placed",
                out error);
        }

        /// <summary>
        /// Adds or updates a nodeBinding while strictly preserving forbidden node invariants.
        /// </summary>
        public bool UpsertNodeBinding(
            string nodeId,
            string landmarkId,
            Vector3 canonicalRoomPosition,
            double enterRadiusMeters,
            double exitHysteresisMeters,
            bool forbidden,
            string role,
            string source,
            out string error)
        {
            error = null;
            if (WorkingPackage == null)
            {
                error = "No RoomPackage v2 is loaded.";
                return false;
            }
            if (!RoomPackageV2.IsSafeId(nodeId))
            {
                error = $"Invalid nodeId '{nodeId}'.";
                return false;
            }

            bool mustStayForbidden = immutableForbiddenNodeIds.Contains(nodeId);
            if (mustStayForbidden && !forbidden)
            {
                error = $"Cannot mark forbidden graph node '{nodeId}' as non-forbidden.";
                return false;
            }
            if (forbidden && (!CoordinateFrameMath.IsFinite(enterRadiusMeters) || enterRadiusMeters < RoomPackageV2.MinForbiddenEnterRadiusMeters))
            {
                error = $"Forbidden graph node '{nodeId}' enterRadiusMeters must be >= {RoomPackageV2.MinForbiddenEnterRadiusMeters:0.0}m.";
                return false;
            }

            if (landmarkId != null && !WorkingPackage.landmarks.Exists(l => l != null && string.Equals(l.id, landmarkId, StringComparison.Ordinal)))
            {
                error = $"nodeBinding '{nodeId}' references unknown landmarkId '{landmarkId}'.";
                return false;
            }

            var candidate = new RoomNodeBindingV2
            {
                nodeId = nodeId,
                landmarkId = landmarkId,
                position = new double[] { canonicalRoomPosition.x, canonicalRoomPosition.y, canonicalRoomPosition.z },
                enterRadiusMeters = enterRadiusMeters,
                exitHysteresisMeters = exitHysteresisMeters,
                forbidden = forbidden,
                role = role,
                source = string.IsNullOrEmpty(source) ? "host_placed" : source
            };

            var validationErrors = new List<string>();
            candidate.Validate(validationErrors);
            if (validationErrors.Count > 0)
            {
                error = string.Join("; ", validationErrors);
                return false;
            }

            if (WorkingPackage.bounds != null && !WorkingPackage.bounds.Contains(candidate.position))
            {
                error = $"nodeBinding '{nodeId}' position is outside room bounds.";
                return false;
            }

            int idx = WorkingPackage.nodeBindings.FindIndex(nb => nb != null && string.Equals(nb.nodeId, nodeId, StringComparison.Ordinal));
            if (idx < 0 && WorkingPackage.nodeBindings.Count >= RoomPackageV2.MaxNodeBindings)
            {
                error = $"Cannot exceed maximum {RoomPackageV2.MaxNodeBindings} nodeBindings.";
                return false;
            }

            if (idx >= 0) WorkingPackage.nodeBindings[idx] = candidate;
            else WorkingPackage.nodeBindings.Add(candidate);
            candidate.OwnerPackage = WorkingPackage;

            IsDirty = true;
            WorkingPackageChanged?.Invoke(WorkingPackage);
            return true;
        }

        /// <summary>
        /// Validates WorkingPackage against both RoomPackageV2 schema rules and immutable forbidden node invariants.
        /// </summary>
        public bool ValidateWorkingPackage(out List<string> errors)
        {
            errors = new List<string>();
            if (WorkingPackage == null)
            {
                errors.Add("No RoomPackage v2 is loaded.");
                return false;
            }

            WorkingPackage.roomToARWorld = null;
            WorkingPackage.Validate(out errors);

            // Verify no forbidden node was removed, un-flagged, or shrunk below 1.0m.
            foreach (string forbiddenNodeId in immutableForbiddenNodeIds)
            {
                RoomNodeBindingV2 nb = WorkingPackage.nodeBindings.Find(
                    b => b != null && string.Equals(b.nodeId, forbiddenNodeId, StringComparison.Ordinal));
                if (nb == null)
                {
                    errors.Add($"Missing required forbidden graph node binding: '{forbiddenNodeId}'.");
                    continue;
                }
                if (!nb.forbidden)
                {
                    errors.Add($"Cannot mark forbidden graph node '{forbiddenNodeId}' as non-forbidden.");
                }
                if (!CoordinateFrameMath.IsFinite(nb.enterRadiusMeters) ||
                    nb.enterRadiusMeters < RoomPackageV2.MinForbiddenEnterRadiusMeters)
                {
                    errors.Add($"Forbidden graph node '{forbiddenNodeId}' enterRadiusMeters must be >= 1.0m.");
                }
            }

            return errors.Count == 0;
        }

        private IEnumerator FetchRoomPackageRoutine(Action<bool, string> completed)
        {
            if (string.IsNullOrEmpty(serverOrigin) || string.IsNullOrEmpty(roomId))
            {
                string msg = "LandmarkEditorController is not configured.";
                EmitStatus(msg);
                completed?.Invoke(false, msg);
                yield break;
            }
            if (IsBusy)
            {
                completed?.Invoke(false, "Another room package request is already in flight.");
                yield break;
            }

            IsBusy = true;
            string url = serverOrigin + "/api/rooms/" + Uri.EscapeDataString(roomId) + "/package";
            using (var request = UnityWebRequest.Get(url))
            {
                activeRequest = request;
                request.timeout = Mathf.Max(3, RequestTimeoutSeconds);
                if (!string.IsNullOrEmpty(LastETag))
                {
                    request.SetRequestHeader("If-None-Match", LastETag);
                }

                yield return request.SendWebRequest();
                activeRequest = null;
                IsBusy = false;

                if (request.responseCode == 304 && LoadedPackage != null)
                {
                    EmitStatus($"Room package up to date (rev {LoadedPackage.mapRevision}).");
                    completed?.Invoke(true, "Not modified");
                    yield break;
                }

                if (request.result != UnityWebRequest.Result.Success || request.responseCode != 200)
                {
                    string err = ExtractServerError(request, $"Failed to fetch room package (HTTP {request.responseCode}).");
                    EmitStatus(err);
                    completed?.Invoke(false, err);
                    yield break;
                }

                RoomPackageV2 pkg = RoomPackageV2.DeserializeAndValidate(request.downloadHandler.text, out var errors);
                if (pkg == null)
                {
                    string err = "Server returned invalid RoomPackage v2: " + string.Join("; ", errors);
                    EmitStatus(err);
                    completed?.Invoke(false, err);
                    yield break;
                }

                LastETag = request.GetResponseHeader("ETag");
                LoadedPackage = pkg;
                WorkingPackage = pkg.DeepClone();
                RefreshForbiddenNodeSet(LoadedPackage);
                IsDirty = false;

                EmitStatus($"Loaded room '{pkg.roomId}' rev {pkg.mapRevision} ({pkg.landmarks.Count} landmarks).");
                PackageLoaded?.Invoke(LoadedPackage);
                WorkingPackageChanged?.Invoke(WorkingPackage);
                completed?.Invoke(true, null);
            }
        }

        private IEnumerator SubmitLandmarksRoutine(Action<bool, string, RoomPackageV2> completed)
        {
            if (string.IsNullOrEmpty(serverOrigin) || string.IsNullOrEmpty(roomId) || string.IsNullOrEmpty(authSecret))
            {
                string msg = "LandmarkEditorController is not configured with host credentials.";
                EmitStatus(msg);
                completed?.Invoke(false, msg, null);
                yield break;
            }
            if (IsBusy)
            {
                completed?.Invoke(false, "Another room package request is already in flight.", null);
                yield break;
            }

            if (!ValidateWorkingPackage(out var validationErrors))
            {
                string msg = "Landmark validation failed: " + string.Join("; ", validationErrors);
                EmitStatus(msg);
                completed?.Invoke(false, msg, null);
                yield break;
            }

            IsBusy = true;
            string url = serverOrigin + "/api/rooms/" + Uri.EscapeDataString(roomId) + "/landmarks";
            var payload = new LandmarkUpdateRequest
            {
                expectedRevision = WorkingPackage.mapRevision,
                landmarks = WorkingPackage.landmarks,
                nodeBindings = WorkingPackage.nodeBindings
            };
            byte[] bodyBytes = Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(payload, Formatting.None));

            using (var request = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPUT))
            {
                activeRequest = request;
                request.timeout = Mathf.Max(3, RequestTimeoutSeconds);
                request.uploadHandler = new UploadHandlerRaw(bodyBytes);
                request.downloadHandler = new DownloadHandlerBuffer();
                request.SetRequestHeader("Content-Type", "application/json");
                ApplyAuthHeader(request);

                yield return request.SendWebRequest();
                activeRequest = null;
                IsBusy = false;

                if (request.responseCode == 401)
                {
                    string err = ExtractServerError(request, "Unauthorized: host secret or controller token required.");
                    EmitStatus(err);
                    completed?.Invoke(false, err, null);
                    yield break;
                }
                if (request.responseCode == 409)
                {
                    string err = ExtractServerError(request, "Map revision conflict or match active; reload room package before saving.");
                    EmitStatus(err);
                    completed?.Invoke(false, err, null);
                    yield break;
                }
                if (request.result != UnityWebRequest.Result.Success || request.responseCode != 200)
                {
                    string err = ExtractServerError(request, $"Failed to save landmarks (HTTP {request.responseCode}).");
                    EmitStatus(err);
                    completed?.Invoke(false, err, null);
                    yield break;
                }

                RoomPackageV2 updated = RoomPackageV2.DeserializeAndValidate(request.downloadHandler.text, out var errors);
                if (updated == null)
                {
                    string err = "Server returned invalid updated RoomPackage v2: " + string.Join("; ", errors);
                    EmitStatus(err);
                    completed?.Invoke(false, err, null);
                    yield break;
                }

                LastETag = request.GetResponseHeader("ETag");
                LoadedPackage = updated;
                WorkingPackage = updated.DeepClone();
                RefreshForbiddenNodeSet(LoadedPackage);
                IsDirty = false;

                EmitStatus($"Saved landmarks (rev {updated.mapRevision}).");
                PackageSaved?.Invoke(LoadedPackage);
                WorkingPackageChanged?.Invoke(WorkingPackage);
                completed?.Invoke(true, null, LoadedPackage);
            }
        }

        private RoomFrameConvention ResolveFrameConvention(RoomFrameConvention? explicitConvention)
        {
            if (explicitConvention.HasValue) return explicitConvention.Value;
            return LocationTracker != null ? LocationTracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
        }

        private bool TryGetActiveUnityWorldFromAr(out Matrix4x4 unityWorldFromAr)
        {
            if (hasExplicitAlignment)
            {
                unityWorldFromAr = explicitUnityWorldFromAr;
                return true;
            }
            if (LocationTracker != null && LocationTracker.HasAlignment &&
                LocationTracker.PoseFilter != null && LocationTracker.PoseFilter.IsInitialized)
            {
                unityWorldFromAr = LocationTracker.PoseFilter.CurrentMatrix;
                return true;
            }
            unityWorldFromAr = Matrix4x4.identity;
            return false;
        }

        private void ApplyAuthHeader(UnityWebRequest request)
        {
            switch (authMode)
            {
                case LandmarkAuthHeaderMode.HostSecret:
                    request.SetRequestHeader("x-haunt-host-secret", authSecret);
                    break;
                case LandmarkAuthHeaderMode.AdminToken:
                    request.SetRequestHeader("x-haunt-admin-token", authSecret);
                    break;
                default:
                    request.SetRequestHeader("Authorization", "Bearer " + authSecret);
                    break;
            }
        }

        private void RefreshForbiddenNodeSet(RoomPackageV2 pkg)
        {
            immutableForbiddenNodeIds.Clear();
            if (pkg?.nodeBindings == null) return;
            for (int i = 0; i < pkg.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 nb = pkg.nodeBindings[i];
                if (nb != null && nb.forbidden && !string.IsNullOrEmpty(nb.nodeId))
                {
                    immutableForbiddenNodeIds.Add(nb.nodeId);
                }
            }
        }

        private string GenerateUniqueLandmarkId(string kind)
        {
            string prefix = SanitizeSafeId(string.IsNullOrWhiteSpace(kind) ? "landmark" : kind);
            for (int n = 1; n <= 999; n++)
            {
                string candidate = prefix + "-" + n;
                if (!WorkingPackage.landmarks.Exists(l => l != null && string.Equals(l.id, candidate, StringComparison.Ordinal)))
                {
                    return candidate;
                }
            }
            return prefix + "-" + Guid.NewGuid().ToString("N").Substring(0, 8);
        }

        private static string SanitizeSafeId(string raw)
        {
            string cleaned = IdSanitizerRegex.Replace(raw ?? "", "_");
            if (cleaned.Length > 64) cleaned = cleaned.Substring(0, 64);
            if (!RoomPackageV2.IsSafeId(cleaned)) cleaned = "lm_" + Guid.NewGuid().ToString("N").Substring(0, 8);
            return cleaned;
        }

        private static string ExtractServerError(UnityWebRequest request, string fallback)
        {
            try
            {
                string text = request.downloadHandler?.text;
                if (!string.IsNullOrWhiteSpace(text))
                {
                    var obj = JObject.Parse(text);
                    string err = (string)obj["error"];
                    string detail = (string)obj["detail"];
                    if (!string.IsNullOrEmpty(err))
                    {
                        return string.IsNullOrEmpty(detail) ? err : err + ": " + detail;
                    }
                }
            }
            catch
            {
                // Fall back to default message
            }
            return string.IsNullOrEmpty(request.error) ? fallback : fallback + " (" + request.error + ")";
        }

        private void EmitStatus(string message)
        {
            StatusChanged?.Invoke(message);
        }

        private void OnDestroy()
        {
            if (activeRequest != null)
            {
                activeRequest.Abort();
                activeRequest = null;
            }
        }

        [Serializable]
        private sealed class LandmarkUpdateRequest
        {
            [JsonProperty("expectedRevision")]
            public int expectedRevision;

            [JsonProperty("landmarks")]
            public List<RoomLandmarkV2> landmarks;

            [JsonProperty("nodeBindings")]
            public List<RoomNodeBindingV2> nodeBindings;
        }
    }
}
