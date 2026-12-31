using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Client-side mirror of host architectural placement invariants and pose resolution
    /// from right-handed canonical room space to Unity AR world space.
    /// </summary>
    public static class HousePlacementRules
    {
        public const float WalkwayHalfWidth = 0.425f;
        public const float WallOpeningClearance = 0.25f;
        public const float WallEndClearance = 0.30f;
        public const float FloorPortalClearance = 0.95f;
        public const float MaxFloorOccupancy = 0.20f;

        public static bool ValidatePlacement(
            HouseFloorPlanData plan,
            HousePlacementDto placement,
            IReadOnlyList<HousePlacementDto> existing,
            out string reason)
        {
            if (plan == null || placement == null)
            {
                reason = "Missing plan or placement.";
                return false;
            }
            HouseRoomDto room = plan.rooms.Find(r => r.id == placement.roomId);
            if (room == null)
            {
                reason = "Unknown roomId.";
                return false;
            }

            Vector2 ptXZ = new Vector2(placement.position.x, placement.position.z);
            float width = Mathf.Max(0.05f, placement.dimensions.x);
            float depth = Mathf.Max(0.05f, placement.dimensions.z);

            if (placement.propRole != "false_doorway" && placement.ruleType == "wall_mounted")
            {
                if (!placement.wallIndex.HasValue || placement.wallIndex.Value < 0 || placement.wallIndex.Value >= plan.walls.Count)
                {
                    reason = "Invalid wallIndex for wall_mounted placement.";
                    return false;
                }
                HouseWallDto wall = plan.walls[placement.wallIndex.Value];
                Vector2 dir = (wall.b - wall.a).normalized;
                float along = Vector2.Dot(ptXZ - wall.a, dir);
                if (along - width * 0.5f < WallEndClearance - 0.02f || along + width * 0.5f > wall.lengthMeters - WallEndClearance + 0.02f)
                {
                    reason = "Wall-mounted prop violates wall-end clearance.";
                    return false;
                }
                foreach (var op in wall.openings)
                {
                    if (Mathf.Abs(along - op.offsetAlong) < op.width * 0.5f + width * 0.5f + WallOpeningClearance - 0.02f)
                    {
                        reason = "Wall-mounted prop overlaps an opening clearance zone.";
                        return false;
                    }
                }
            }

            if (placement.propRole != "false_doorway" && placement.ruleType == "floor_against_wall")
            {
                foreach (var portal in plan.portals)
                {
                    if (Vector2.Distance(ptXZ, portal.center) < FloorPortalClearance - 0.02f)
                    {
                        reason = "Floor prop blocks a portal threshold.";
                        return false;
                    }
                }

                float radius = Mathf.Sqrt(width * width + depth * depth) * 0.5f;
                Vector2 centroid = PolygonCentroid(room.polygon);
                if (room.areaSqM >= 3.5f && Vector2.Distance(ptXZ, centroid) < WalkwayHalfWidth + radius * 0.35f)
                {
                    reason = "Floor prop intrudes on the 0.85m room walkway spine.";
                    return false;
                }

                float usedArea = width * depth;
                if (existing != null)
                {
                    for (int i = 0; i < existing.Count; i++)
                    {
                        var ex = existing[i];
                        if (ex != null && ex.roomId == placement.roomId && ex.ruleType == "floor_against_wall" && ex.id != placement.id)
                            usedArea += ex.dimensions.x * ex.dimensions.z;
                    }
                }
                float cap = Mathf.Max(0.5f, room.areaSqM * MaxFloorOccupancy);
                if (usedArea > cap + 0.01f)
                {
                    reason = "Room floor occupancy exceeds 20% ceiling.";
                    return false;
                }
            }

            reason = null;
            return true;
        }

        public static void ResolvePlacementWorldPose(
            HousePlacementDto placement,
            Matrix4x4 arFromRoom,
            out Vector3 position,
            out Quaternion rotation)
        {
            Vector3 roomLh = HouseFloorPlan.RoomRhToUnityLh(placement.position);
            Vector3 inwardLh = HouseFloorPlan.RoomRhToUnityLh(placement.inward);
            inwardLh.y = 0f;
            if (inwardLh.sqrMagnitude < 1e-4f) inwardLh = Vector3.forward;
            inwardLh.Normalize();

            position = arFromRoom.MultiplyPoint3x4(roomLh);
            Vector3 worldInward = arFromRoom.MultiplyVector(inwardLh);
            worldInward.y = 0f;
            rotation = worldInward.sqrMagnitude > 1e-4f
                ? Quaternion.LookRotation(worldInward.normalized, Vector3.up)
                : Quaternion.identity;
        }

        private static Vector2 PolygonCentroid(List<Vector2> poly)
        {
            if (poly == null || poly.Count == 0) return Vector2.zero;
            Vector2 sum = Vector2.zero;
            for (int i = 0; i < poly.Count; i++) sum += poly[i];
            return sum / poly.Count;
        }
    }
}
