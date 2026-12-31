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
                if (along - width * 0.5f < WallEndClearance - 0.05f || along + width * 0.5f > wall.lengthMeters - WallEndClearance + 0.05f)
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
                if (placement.position.y < room.floorY + 0.85f || placement.position.y > room.ceilingY - placement.dimensions.y * 0.4f)
                {
                    reason = "Wall-mounted prop height out of range.";
                    return false;
                }
            }
            else if (placement.propRole != "false_doorway" && placement.ruleType == "floor_against_wall")
            {
                if (room.polygon != null && room.polygon.Count >= 3 && !PointInPolygon(ptXZ, room.polygon))
                {
                    reason = "Floor prop lies outside room polygon.";
                    return false;
                }
                foreach (var portal in plan.portals)
                {
                    if (Vector2.Distance(ptXZ, portal.center) < FloorPortalClearance - 0.02f + portal.width * 0.25f)
                    {
                        reason = "Floor prop blocks a portal threshold.";
                        return false;
                    }
                }
                float radius = Mathf.Sqrt(width * width + depth * depth) * 0.5f;
                if (plan.furniture != null)
                {
                    foreach (var f in plan.furniture)
                    {
                        if (f != null && f.roomId == room.id && f.polygon != null && f.polygon.Count >= 3 &&
                            (PointInPolygon(ptXZ, f.polygon) || PolygonDistance(ptXZ, f.polygon) < 0.35f + radius - 0.02f))
                        {
                            reason = "Floor prop overlaps furniture clearance margin.";
                            return false;
                        }
                    }
                }
                var anchors = new List<Vector2>();
                if (room.polygon != null && room.polygon.Count >= 3 && PointInPolygon(Vector2.zero, room.polygon))
                    anchors.Add(Vector2.zero);
                if (plan.portals != null)
                {
                    foreach (var portal in plan.portals)
                    {
                        if (portal.fromRoomId == room.id || portal.toRoomId == room.id)
                            anchors.Add(portal.center);
                    }
                }
                for (int ai = 0; ai < anchors.Count; ai++)
                {
                    for (int aj = ai + 1; aj < anchors.Count; aj++)
                    {
                        if (Vector2.Distance(anchors[ai], anchors[aj]) < 0.4f) continue;
                        if (PointToSegmentDistance(ptXZ, anchors[ai], anchors[aj]) < WalkwayHalfWidth + radius - 0.02f)
                        {
                            reason = "Floor prop intrudes on the 0.85m room walkway spine.";
                            return false;
                        }
                    }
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
            else if (placement.ruleType == "corner_anchored")
            {
                foreach (var portal in plan.portals)
                {
                    if (Vector2.Distance(ptXZ, portal.center) < 0.78f + portal.width * 0.25f)
                    {
                        reason = "Corner prop too close to portal.";
                        return false;
                    }
                }
            }
            else if (placement.ruleType == "doorway_threshold")
            {
                if (string.IsNullOrEmpty(placement.portalId) || !plan.portals.Exists(p => p.portalId == placement.portalId))
                {
                    reason = "Doorway threshold placement missing valid portalId.";
                    return false;
                }
            }
            else if (placement.ruleType == "ceiling_overhead")
            {
                if (room.ceilingY - room.floorY < 2.2f)
                {
                    reason = "Ceiling too low for overhead prop.";
                    return false;
                }
                if (plan.walls != null)
                {
                    foreach (var w in plan.walls)
                    {
                        if (w != null && w.roomId == room.id && PointToSegmentDistance(ptXZ, w.a, w.b) < 0.58f)
                        {
                            reason = "Ceiling prop too close to wall.";
                            return false;
                        }
                    }
                }
            }

            reason = null;
            return true;
        }

        private static bool PointInPolygon(Vector2 p, List<Vector2> poly)
        {
            bool inside = false;
            for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
            {
                Vector2 a = poly[i], b = poly[j];
                if (((a.y > p.y) != (b.y > p.y)) &&
                    (p.x < (b.x - a.x) * (p.y - a.y) / ((b.y - a.y) == 0f ? 1e-6f : (b.y - a.y)) + a.x))
                    inside = !inside;
            }
            return inside;
        }

        private static float PolygonDistance(Vector2 p, List<Vector2> poly)
        {
            float best = float.MaxValue;
            for (int i = 0; i < poly.Count; i++)
                best = Mathf.Min(best, PointToSegmentDistance(p, poly[i], poly[(i + 1) % poly.Count]));
            return best;
        }

        private static float PointToSegmentDistance(Vector2 p, Vector2 a, Vector2 b)
        {
            Vector2 d = b - a;
            float lenSq = d.sqrMagnitude;
            if (lenSq < 1e-6f) return Vector2.Distance(p, a);
            float t = Mathf.Clamp01(Vector2.Dot(p - a, d) / lenSq);
            return Vector2.Distance(p, a + d * t);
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
