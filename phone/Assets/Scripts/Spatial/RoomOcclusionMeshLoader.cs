using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using UnityEngine;

namespace ARPartyHorror.Spatial
{
    /// <summary>
    /// Axis-aligned occlusion box volume in Unity room space (meters).
    /// </summary>
    [Serializable]
    public struct OcclusionObstacleVolume
    {
        public string nodeId;
        public Vector3 center;
        public Vector3 size;

        public OcclusionObstacleVolume(string nodeId, Vector3 center, Vector3 size)
        {
            this.nodeId = nodeId;
            this.center = center;
            this.size = size;
        }
    }

    /// <summary>
    /// Pure-C# procedural occlusion volume calculator (EditMode testable without AR hardware).
    /// Produces deterministic axis-aligned obstacle boxes for forbidden RoomPackage v2 bindings
    /// and optional floor/perimeter proxy slabs when no scanned room mesh is loaded yet.
    /// </summary>
    public static class OcclusionVolumeBuilder
    {
        public const float MinObstacleExtentMeters = 0.2f;
        public const float MaxObstacleExtentMeters = 20f;
        public const float DefaultObstacleHeightMeters = 2.4f;
        public const float MaxForbiddenObstacleHeightMeters = 0.9f;
        public const float DefaultWallThicknessMeters = 0.12f;
        public const float DefaultFloorThicknessMeters = 0.08f;

        /// <summary>
        /// Computes deterministic axis-aligned obstacle boxes (in Unity room space) for every
        /// forbidden <see cref="RoomNodeBindingV2"/> with finite coordinates and positive enterRadiusMeters.
        /// Results are sorted by <see cref="OcclusionObstacleVolume.nodeId"/> using <see cref="StringComparer.Ordinal"/>.
        /// </summary>
        public static List<OcclusionObstacleVolume> ComputeForbiddenObstacleVolumes(
            RoomPackageV2 package,
            RoomFrameConvention? convention = null)
        {
            var volumes = new List<OcclusionObstacleVolume>();
            if (package == null || package.nodeBindings == null || package.nodeBindings.Count == 0)
            {
                return volumes;
            }

            bool hasValidBounds = TryComputeUnityRoomBounds(package, convention, out Vector3 boundsMin, out Vector3 boundsMax);
            float boundsHeight = hasValidBounds
                ? ClampExtent(boundsMax.y - boundsMin.y)
                : DefaultObstacleHeightMeters;

            var seenNodeIds = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < package.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 binding = package.nodeBindings[i];
                if (binding == null || !binding.forbidden) continue;
                if (string.IsNullOrEmpty(binding.nodeId)) continue;
                if (!RoomPackageV2.IsFiniteVec3(binding.position)) continue;
                if (!CoordinateFrameMath.IsFinite(binding.enterRadiusMeters) || binding.enterRadiusMeters <= 0.0) continue;

                Vector3 unityPos = binding.GetUnityRoomPosition(package, convention);
                if (!CoordinateFrameMath.IsFinite(unityPos)) continue;
                if (!seenNodeIds.Add(binding.nodeId)) continue;

                float diameter = ClampExtent((float)(binding.enterRadiusMeters * 2.0));
                float rawHeight = hasValidBounds ? boundsHeight : DefaultObstacleHeightMeters;
                float height = Mathf.Clamp(rawHeight, MinObstacleExtentMeters, MaxForbiddenObstacleHeightMeters);
                float baseY = hasValidBounds ? boundsMin.y : unityPos.y;
                float centerY = baseY + height * 0.5f;

                var center = new Vector3(unityPos.x, centerY, unityPos.z);
                var size = new Vector3(diameter, height, diameter);
                if (!CoordinateFrameMath.IsFinite(center) || !CoordinateFrameMath.IsFinite(size)) continue;

                volumes.Add(new OcclusionObstacleVolume(binding.nodeId, center, size));
            }

            volumes.Sort((a, b) => string.CompareOrdinal(a.nodeId, b.nodeId));
            return volumes;
        }

        /// <summary>
        /// Computes floor and 4 exterior perimeter proxy slabs in Unity room space from
        /// <see cref="RoomPackageV2.bounds"/> so virtual props depth-test cleanly against room boundaries
        /// before a scanned glTF/room mesh is available.
        /// </summary>
        public static List<OcclusionObstacleVolume> ComputeRoomBoundsProxyVolumes(
            RoomPackageV2 package,
            RoomFrameConvention? convention = null)
        {
            var volumes = new List<OcclusionObstacleVolume>();
            if (!TryComputeUnityRoomBounds(package, convention, out Vector3 min, out Vector3 max))
            {
                return volumes;
            }

            float spanX = ClampExtent(max.x - min.x);
            float spanY = ClampExtent(max.y - min.y);
            float spanZ = ClampExtent(max.z - min.z);
            float midX = (min.x + max.x) * 0.5f;
            float midY = (min.y + max.y) * 0.5f;
            float midZ = (min.z + max.z) * 0.5f;
            float floorT = DefaultFloorThicknessMeters;
            float wallT = DefaultWallThicknessMeters;

            // Floor slab sits directly below room min Y so props resting on the floor are not self-occluded.
            volumes.Add(new OcclusionObstacleVolume(
                "__bounds_floor",
                new Vector3(midX, min.y - floorT * 0.5f, midZ),
                new Vector3(spanX + wallT * 2f, floorT, spanZ + wallT * 2f)));

            // Four perimeter walls sit directly outside room bounds to occlude geometry behind room boundaries.
            volumes.Add(new OcclusionObstacleVolume(
                "__bounds_wall_min_x",
                new Vector3(min.x - wallT * 0.5f, midY, midZ),
                new Vector3(wallT, spanY, spanZ + wallT * 2f)));
            volumes.Add(new OcclusionObstacleVolume(
                "__bounds_wall_max_x",
                new Vector3(max.x + wallT * 0.5f, midY, midZ),
                new Vector3(wallT, spanY, spanZ + wallT * 2f)));
            volumes.Add(new OcclusionObstacleVolume(
                "__bounds_wall_min_z",
                new Vector3(midX, midY, min.z - wallT * 0.5f),
                new Vector3(spanX + wallT * 2f, spanY, wallT)));
            volumes.Add(new OcclusionObstacleVolume(
                "__bounds_wall_max_z",
                new Vector3(midX, midY, max.z + wallT * 0.5f),
                new Vector3(spanX + wallT * 2f, spanY, wallT)));

            return volumes;
        }

        public static bool TryComputeUnityRoomBounds(
            RoomPackageV2 package,
            RoomFrameConvention? convention,
            out Vector3 min,
            out Vector3 max)
        {
            min = Vector3.zero;
            max = Vector3.zero;
            if (package == null || package.bounds == null) return false;
            if (!RoomPackageV2.IsFiniteVec3(package.bounds.min) || !RoomPackageV2.IsFiniteVec3(package.bounds.max)) return false;

            double[] bMin = package.bounds.min;
            double[] bMax = package.bounds.max;
            if (!(bMin[0] < bMax[0]) || !(bMin[1] < bMax[1]) || !(bMin[2] < bMax[2])) return false;

            float minX = float.PositiveInfinity;
            float minY = float.PositiveInfinity;
            float minZ = float.PositiveInfinity;
            float maxX = float.NegativeInfinity;
            float maxY = float.NegativeInfinity;
            float maxZ = float.NegativeInfinity;

            for (int ix = 0; ix < 2; ix++)
            {
                float cx = (float)(ix == 0 ? bMin[0] : bMax[0]);
                for (int iy = 0; iy < 2; iy++)
                {
                    float cy = (float)(iy == 0 ? bMin[1] : bMax[1]);
                    for (int iz = 0; iz < 2; iz++)
                    {
                        float cz = (float)(iz == 0 ? bMin[2] : bMax[2]);
                        var canonical = new Vector3(cx, cy, cz);
                        if (!package.TryCanonicalRoomPointToUnityRoom(canonical, out Vector3 unity, convention))
                        {
                            unity = CoordinateFrameMath.RoomRhPointToUnityLh(canonical);
                        }
                        if (!CoordinateFrameMath.IsFinite(unity)) return false;

                        if (unity.x < minX) minX = unity.x;
                        if (unity.y < minY) minY = unity.y;
                        if (unity.z < minZ) minZ = unity.z;
                        if (unity.x > maxX) maxX = unity.x;
                        if (unity.y > maxY) maxY = unity.y;
                        if (unity.z > maxZ) maxZ = unity.z;
                    }
                }
            }

            min = new Vector3(minX, minY, minZ);
            max = new Vector3(maxX, maxY, maxZ);
            return CoordinateFrameMath.IsFinite(min) && CoordinateFrameMath.IsFinite(max) &&
                   min.x < max.x && min.y < max.y && min.z < max.z;
        }

        private static float ClampExtent(float value)
        {
            if (!CoordinateFrameMath.IsFinite(value)) return MinObstacleExtentMeters;
            return Mathf.Clamp(value, MinObstacleExtentMeters, MaxObstacleExtentMeters);
        }
    }

    /// <summary>
    /// Applies depth-only occlusion and non-convex MeshColliders to either a scanned room mesh
    /// or procedural RoomPackage v2 obstacle/perimeter proxy volumes so virtual AR entities
    /// occlude properly against real room geometry.
    /// </summary>
    public sealed class RoomOcclusionMeshLoader : MonoBehaviour
    {
        [Header("Wiring (optional)")]
        [SerializeField] private RoomLocationTracker locationTracker;

        [Header("Options")]
        [SerializeField] private bool includeRoomBoundsProxy = true;
        [SerializeField, Tooltip("Opt-in: generate low (<=0.9m) depth-only proxy boxes for forbidden zones. Keep false for open-plan rooms so the Minotaur and charge telegraphs stay visible.")]
        private bool includeForbiddenZoneBoxes = false;
        [SerializeField, Tooltip("Unity layer assigned to generated occlusion colliders (-1 keeps default layer).")]
        private int occlusionLayer = -1;

        private Transform _worldRoot;
        private Transform _customParent;
        private GameObject _proceduralOcclusionRoot;
        private GameObject _scannedOcclusionRoot;
        private RoomPackageV2 _activePackage;
        private string _activeFrameId;
        private RoomFrameConvention _appliedConvention = RoomFrameConvention.OpenCvYDown;
        private bool _hasTrackedConvention;
        private bool _wired;

        public int ActiveVolumeCount { get; private set; }
        public int AppliedRendererCount { get; private set; }
        public int AttachedColliderCount { get; private set; }
        public int SkippedColliderCount { get; private set; }
        public bool HasScannedMeshOcclusion => _scannedOcclusionRoot != null;
        public GameObject ProceduralOcclusionRoot => _proceduralOcclusionRoot;
        public GameObject ScannedOcclusionRoot => _scannedOcclusionRoot;

        public void Bind(RoomLocationTracker tracker)
        {
            Unwire();
            locationTracker = tracker;
            Wire();
            SyncProceduralTransform();
        }

        /// <summary>
        /// Builds or rebuilds procedural depth-only occlusion volumes for forbidden zones and room bounds
        /// from <paramref name="package"/>, applying <see cref="OcclusionMaterialGenerator.ApplyDepthOnly"/>
        /// and <see cref="OcclusionMaterialGenerator.AttachMeshColliders"/>.
        /// </summary>
        public int ApplyRoomPackageOcclusion(RoomPackageV2 package, Transform parent = null)
        {
            string previousFrameId = _activeFrameId;
            DestroyProceduralRoot();
            _activePackage = package;
            _activeFrameId = package != null ? package.frameId : null;
            if (!string.Equals(previousFrameId, _activeFrameId, StringComparison.Ordinal))
            {
                // Switching rooms or clearing the package invalidates any previous scanned room mesh reference.
                _scannedOcclusionRoot = null;
            }
            _customParent = parent;
            ActiveVolumeCount = 0;

            if (package == null)
            {
                if (_scannedOcclusionRoot == null)
                {
                    AppliedRendererCount = 0;
                    AttachedColliderCount = 0;
                    SkippedColliderCount = 0;
                }
                return 0;
            }

            RoomFrameConvention? convention = ResolveConvention();
            List<OcclusionObstacleVolume> obstacles = includeForbiddenZoneBoxes
                ? OcclusionVolumeBuilder.ComputeForbiddenObstacleVolumes(package, convention)
                : null;
            List<OcclusionObstacleVolume> boundsVolumes = includeRoomBoundsProxy
                ? OcclusionVolumeBuilder.ComputeRoomBoundsProxyVolumes(package, convention)
                : null;

            Transform containerParent = parent != null ? parent : EnsureWorldRoot();
            var rootGo = new GameObject("HauntProceduralOcclusion");
            rootGo.transform.SetParent(containerParent, false);
            rootGo.transform.localPosition = Vector3.zero;
            rootGo.transform.localRotation = Quaternion.identity;
            rootGo.transform.localScale = Vector3.one;

            int built = 0;
            if (boundsVolumes != null)
            {
                for (int i = 0; i < boundsVolumes.Count; i++)
                {
                    CreateVolumeBox(rootGo.transform, boundsVolumes[i]);
                    built++;
                }
            }
            if (obstacles != null)
            {
                for (int i = 0; i < obstacles.Count; i++)
                {
                    CreateVolumeBox(rootGo.transform, obstacles[i]);
                    built++;
                }
            }

            _proceduralOcclusionRoot = rootGo;
            ActiveVolumeCount = built;

            int renderers = OcclusionMaterialGenerator.ApplyDepthOnly(rootGo);
            DisableRenderersIfShaderMissing(rootGo, renderers);
            var colliders = OcclusionMaterialGenerator.AttachMeshColliders(rootGo, occlusionLayer);

            if (_scannedOcclusionRoot != null)
            {
                // Scanned room mesh takes precedence over procedural proxies.
                _proceduralOcclusionRoot.SetActive(false);
            }
            else
            {
                AppliedRendererCount = renderers;
                AttachedColliderCount = colliders.attached;
                SkippedColliderCount = colliders.skipped;
                SyncProceduralTransform();
            }

            return renderers;
        }

        /// <summary>
        /// Applies depth-only occlusion and non-convex MeshColliders to an imported scanned room mesh root,
        /// disabling any previously generated procedural proxy geometry.
        /// </summary>
        public int ApplyScannedMeshOcclusion(GameObject importedRoomRoot)
        {
            if (importedRoomRoot == null) return 0;

            _scannedOcclusionRoot = importedRoomRoot;
            if (_proceduralOcclusionRoot != null)
            {
                _proceduralOcclusionRoot.SetActive(false);
            }

            int renderers = OcclusionMaterialGenerator.ApplyDepthOnly(importedRoomRoot);
            DisableRenderersIfShaderMissing(importedRoomRoot, renderers);
            var colliders = OcclusionMaterialGenerator.AttachMeshColliders(importedRoomRoot, occlusionLayer);
            AppliedRendererCount = renderers;
            AttachedColliderCount = colliders.attached;
            SkippedColliderCount = colliders.skipped;
            return renderers;
        }

        private static void DisableRenderersIfShaderMissing(GameObject rootGo, int appliedRenderers)
        {
            if (rootGo == null || appliedRenderers > 0) return;
            MeshRenderer[] renderers = rootGo.GetComponentsInChildren<MeshRenderer>(true);
            for (int i = 0; i < renderers.Length; i++)
            {
                if (renderers[i] != null) renderers[i].enabled = false;
            }
        }

        /// <summary>
        /// Tears down all generated procedural occlusion objects and resets occlusion tracking state.
        /// </summary>
        public void ClearOcclusion()
        {
            DestroyProceduralRoot();
            _scannedOcclusionRoot = null;
            _activePackage = null;
            _activeFrameId = null;
            _customParent = null;
            ActiveVolumeCount = 0;
            AppliedRendererCount = 0;
            AttachedColliderCount = 0;
            SkippedColliderCount = 0;
        }

        private void OnEnable()
        {
            Wire();
            SyncProceduralTransform();
        }

        private void OnDisable()
        {
            Unwire();
            if (_proceduralOcclusionRoot != null && _customParent == null && locationTracker != null)
            {
                _proceduralOcclusionRoot.SetActive(false);
            }
        }

        private void OnDestroy()
        {
            Unwire();
            ClearOcclusion();
            if (_worldRoot != null)
            {
                ReleaseObject(_worldRoot.gameObject);
                _worldRoot = null;
            }
        }

        private void LateUpdate()
        {
            if (_proceduralOcclusionRoot == null || _scannedOcclusionRoot != null) return;

            if (locationTracker != null && _activePackage != null)
            {
                RoomFrameConvention currentConv = locationTracker.LastFrameConvention;
                if (!_hasTrackedConvention || currentConv != _appliedConvention)
                {
                    _hasTrackedConvention = true;
                    _appliedConvention = currentConv;
                    ApplyRoomPackageOcclusion(_activePackage, _customParent);
                    return;
                }
            }

            SyncProceduralTransform();
        }

        private void Wire()
        {
            if (_wired || locationTracker == null) return;
            locationTracker.AlignmentUpdated += OnAlignmentUpdated;
            _wired = true;
        }

        private void Unwire()
        {
            if (!_wired || locationTracker == null)
            {
                _wired = false;
                return;
            }
            locationTracker.AlignmentUpdated -= OnAlignmentUpdated;
            _wired = false;
        }

        private void OnAlignmentUpdated(Matrix4x4 worldToRoom, float confidence)
        {
            SyncProceduralTransform();
        }

        private RoomFrameConvention? ResolveConvention()
        {
            if (locationTracker != null)
            {
                _hasTrackedConvention = true;
                _appliedConvention = locationTracker.LastFrameConvention;
                return _appliedConvention;
            }
            return null;
        }

        private void SyncProceduralTransform()
        {
            if (_proceduralOcclusionRoot == null) return;
            if (_scannedOcclusionRoot != null)
            {
                if (_proceduralOcclusionRoot.activeSelf) _proceduralOcclusionRoot.SetActive(false);
                return;
            }

            // Standalone or caller-parented mode: stay active at local identity without AR tracker gating.
            if (_customParent != null || locationTracker == null)
            {
                if (!_proceduralOcclusionRoot.activeSelf) _proceduralOcclusionRoot.SetActive(true);
                return;
            }

            RoomGameLocation loc = locationTracker.GameLocation;
            // Condition inlined into the if so C# definite assignment can see the out vars (CS0165 as a stored bool).
            if (!(locationTracker.IsActive &&
                  locationTracker.HasAlignment &&
                  loc != null &&
                  loc.IsRoomLocationValid &&
                  !string.IsNullOrEmpty(_activeFrameId) &&
                  string.Equals(loc.RoomFrameId, _activeFrameId, StringComparison.Ordinal) &&
                  loc.TryGetWorldToRoomMatrix(out Matrix4x4 worldToRoom) &&
                  CoordinateFrameMath.TryInvertSimilarity(worldToRoom, out Matrix4x4 roomToWorld) &&
                  CoordinateFrameMath.TryDecomposeSimilarity(roomToWorld, out Vector3 worldPos, out Quaternion worldRot, out float worldScale)))
            {
                if (_proceduralOcclusionRoot.activeSelf) _proceduralOcclusionRoot.SetActive(false);
                return;
            }

            Transform root = EnsureWorldRoot();
            root.position = worldPos;
            root.rotation = worldRot;
            root.localScale = Vector3.one * worldScale;
            if (!_proceduralOcclusionRoot.activeSelf) _proceduralOcclusionRoot.SetActive(true);
        }

        private Transform EnsureWorldRoot()
        {
            if (_worldRoot == null)
            {
                _worldRoot = new GameObject("HauntRoomOcclusionRoot").transform;
            }
            return _worldRoot;
        }

        private void DestroyProceduralRoot()
        {
            if (_proceduralOcclusionRoot != null)
            {
                ReleaseObject(_proceduralOcclusionRoot);
                _proceduralOcclusionRoot = null;
            }
        }

        private static void CreateVolumeBox(Transform parent, OcclusionObstacleVolume volume)
        {
            GameObject box = GameObject.CreatePrimitive(PrimitiveType.Cube);
            box.name = "Occlusion_" + (string.IsNullOrEmpty(volume.nodeId) ? "Volume" : volume.nodeId);
            var defaultCollider = box.GetComponent<Collider>();
            if (defaultCollider != null)
            {
                ReleaseObject(defaultCollider);
            }
            box.transform.SetParent(parent, false);
            box.transform.localPosition = volume.center;
            box.transform.localRotation = Quaternion.identity;
            box.transform.localScale = volume.size;
        }

        private static void ReleaseObject(UnityEngine.Object obj)
        {
            if (obj == null) return;
            if (Application.isPlaying) Destroy(obj);
            else DestroyImmediate(obj);
        }
    }
}
