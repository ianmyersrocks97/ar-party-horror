using System;
using ARPartyHorror.Haunt;
using ARPartyHorror.Spatial;
using UnityEngine;

namespace ARPartyHorror
{
    /// <summary>
    /// Bridges Lane B1/B2 spatial localization (RoomLocationTracker + RoomGameLocation + RoomPackageV2)
    /// into Lane B3's MinotaurClient IRoomPoseSource contract.
    /// Converts the tracked AR camera pose through RoomGameLocation and RoomPackageV2.reconstructionToRoom
    /// into canonical metric room coordinates (RH, +X right, +Y up, -Z forward; matching host/src/spatial-node-resolver.ts)
    /// and strictly enforces frameId equality before emitting any pose.
    /// </summary>
    public sealed class RoomLocationPoseSource : MonoBehaviour, IRoomPoseSource
    {
        [Header("Spatial Dependencies")]
        public RoomLocationTracker LocationTracker;
        public RoomGameLocation GameLocation;
        public Camera TrackedCameraOverride;

        public RoomPackageV2 ActivePackage { get; private set; }
        public string LastPackageError { get; private set; }

        public void Configure(
            RoomLocationTracker tracker,
            RoomGameLocation gameLocation = null,
            Camera cameraOverride = null)
        {
            LocationTracker = tracker;
            GameLocation = gameLocation != null ? gameLocation : (tracker != null ? tracker.GameLocation : null);
            if (cameraOverride != null) TrackedCameraOverride = cameraOverride;
        }

        public bool SetRoomPackage(RoomPackageV2 package, out string error)
        {
            error = null;
            if (package == null)
            {
                ActivePackage = null;
                LastPackageError = "RoomPackage v2 is null.";
                error = LastPackageError;
                return false;
            }
            if (!package.Validate(out var errors))
            {
                ActivePackage = null;
                LastPackageError = string.Join("; ", errors);
                error = LastPackageError;
                return false;
            }

            ActivePackage = package;
            LastPackageError = null;
            return true;
        }

        public bool UpdateRoomPackageFromJson(string json, out string error)
        {
            error = null;
            RoomPackageV2 parsed = RoomPackageV2.DeserializeAndValidate(json, out var errors);
            if (parsed == null)
            {
                ActivePackage = null;
                LastPackageError = errors != null && errors.Count > 0
                    ? string.Join("; ", errors)
                    : "Invalid RoomPackage v2 JSON.";
                error = LastPackageError;
                return false;
            }

            ActivePackage = parsed;
            LastPackageError = null;
            return true;
        }

        public void ClearRoomPackage()
        {
            ActivePackage = null;
            LastPackageError = null;
        }

        // A package can change while a previous localization still reports a
        // valid pose. Gate both input and pose publication on the same frame.
        public static bool MatchesFrame(RoomLocationTracker tracker, MinotaurClient client)
        {
            if (tracker == null || (!tracker.IsConfigured && !tracker.IsActive)) return true;
            return tracker.IsActive && client != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid &&
                FrameIdsMatch(client.Package?.frameId, tracker.GameLocation.RoomFrameId, tracker.ActiveFrameId);
        }

        public static bool FrameIdsMatch(string packageFrame, string locationFrame, string trackerFrame)
        {
            return !string.IsNullOrEmpty(packageFrame) &&
                string.Equals(packageFrame, locationFrame, StringComparison.Ordinal) &&
                (string.IsNullOrEmpty(trackerFrame) || string.Equals(packageFrame, trackerFrame, StringComparison.Ordinal));
        }

        // ARCore knowing where the camera is does not mean that it is localized
        // in the room the host currently uses. Check the parsed map as well as
        // the wire header, including after a failed room deserialization.
        public bool AllowsGameplay(MinotaurPackageHeader header)
        {
            var tracker = LocationTracker;
            if (tracker == null) return true;
            var location = tracker.GameLocation;
            return AlignmentReady(tracker.IsConfigured, tracker.IsActive,
                location != null && location.IsRoomLocationValid,
                header, ActivePackage, location?.RoomFrameId, tracker.ActiveFrameId);
        }

        public static bool AlignmentReady(bool paired, bool active, bool localized,
            MinotaurPackageHeader header, RoomPackageV2 parsed, string locationFrame, string trackerFrame)
        {
            if (!paired && !active) return true;
            return active && localized && header != null && parsed != null &&
                header.roomId == parsed.roomId && header.mapRevision == parsed.mapRevision &&
                header.frameId == parsed.frameId && !string.IsNullOrEmpty(trackerFrame) &&
                FrameIdsMatch(parsed.frameId, locationFrame, trackerFrame);
        }

        public bool TryGetRoomPose(out Vector3 position, out Quaternion rotation)
        {
            position = Vector3.zero;
            rotation = Quaternion.identity;

            if (ActivePackage == null || string.IsNullOrEmpty(ActivePackage.frameId))
            {
                return false;
            }

            RoomGameLocation location = ResolveGameLocation();
            if (location == null || !location.IsRoomLocationValid)
            {
                return false;
            }

            // Enforce strict frameId equality between the active localization session and loaded RoomPackageV2.
            if (!FrameIdsMatch(ActivePackage.frameId, location.RoomFrameId,
                LocationTracker != null ? LocationTracker.ActiveFrameId : null))
            {
                return false;
            }

            Camera cam = ResolveCamera();
            Vector3 unityRoomPos;
            if (cam != null)
            {
                if (!location.TryWorldToRoomPosition(cam.transform.position, out unityRoomPos) &&
                    !location.TryGetRoomPosition(out unityRoomPos))
                {
                    return false;
                }
            }
            else if (!location.TryGetRoomPosition(out unityRoomPos))
            {
                return false;
            }

            RoomFrameConvention convention = ResolveFrameConvention();
            if (!ActivePackage.TryUnityRoomPointToCanonicalRoom(unityRoomPos, out position, convention))
            {
                return false;
            }

            if (cam != null)
            {
                if (!TryGetWorldToRoomMatrix(location, out Matrix4x4 worldToRoom) ||
                    !CoordinateFrameMath.TryDecomposeSimilarity(worldToRoom, out _, out Quaternion alignRot, out _))
                {
                    return false;
                }
                Quaternion unityRoomRot = (alignRot * cam.transform.rotation).normalized;
                if (!ActivePackage.TryUnityRoomRotationToCanonicalRoom(unityRoomRot, out rotation, convention))
                {
                    return false;
                }
            }

            return CoordinateFrameMath.IsFinite(position) && CoordinateFrameMath.IsFinite(rotation);
        }

        private RoomGameLocation ResolveGameLocation()
        {
            if (GameLocation != null) return GameLocation;
            if (LocationTracker != null && LocationTracker.GameLocation != null) return LocationTracker.GameLocation;
            return null;
        }

        private Camera ResolveCamera()
        {
            if (TrackedCameraOverride != null) return TrackedCameraOverride;
            if (LocationTracker != null && LocationTracker.TrackedCamera != null) return LocationTracker.TrackedCamera;
            return Camera.main;
        }

        private RoomFrameConvention ResolveFrameConvention()
        {
            if (LocationTracker != null)
            {
                return LocationTracker.LastFrameConvention;
            }
            return RoomFrameConvention.OpenCvYDown;
        }

        private bool TryGetWorldToRoomMatrix(RoomGameLocation location, out Matrix4x4 worldToRoom)
        {
            if (LocationTracker != null && LocationTracker.HasAlignment &&
                LocationTracker.PoseFilter != null && LocationTracker.PoseFilter.IsInitialized)
            {
                worldToRoom = LocationTracker.PoseFilter.CurrentMatrix;
                return CoordinateFrameMath.IsFinite(worldToRoom);
            }
            return location.TryGetWorldToRoomMatrix(out worldToRoom);
        }
    }
}
