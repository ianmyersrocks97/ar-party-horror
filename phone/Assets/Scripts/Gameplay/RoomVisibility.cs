using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // The depth buffer can cut pixels, but it cannot silence a HUD prompt or a tap.
    // Test the front of the opening, never the item recessed inside its supporting wall.
    public static class RoomVisibility
    {
        public const float Range = 6f, HubRadius = 3f;
        public static bool Foreground(float depth, float range) =>
            depth > .1f && depth + Mathf.Max(.16f, range * .08f) < range;

        public static bool Clear(RoomZones zones, RoomScan scan, Vector3 eye, Vector3 target)
        {
            if ((eye - target).sqrMagnitude > Range * Range ||
                (zones != null && zones.At(target) != zones.Current)) return false;
            if (scan == null) return true;
            foreach (var wall in scan.walls)
            {
                if (Crosses(eye, target, wall.a, wall.b, wall.bottom, wall.top)) return false;
            }
            foreach (var feature in scan.features)
            {
                if (!feature.Sure || feature.kind != FeatureKind.Mirror) continue;
                Vector3 span = feature.Right * (feature.width * .5f);
                if (Crosses(eye, target, feature.centre - span, feature.centre + span,
                    feature.centre.y - feature.height * .5f, feature.centre.y + feature.height * .5f)) return false;
            }
            return true;
        }

        static float Cross(Vector3 a, Vector3 b) => a.x * b.z - a.z * b.x;
        static bool Crosses(Vector3 eye, Vector3 target, Vector3 a, Vector3 b, float low, float high)
        {
            Vector3 ray = target - eye, along = b - a;
            float det = Cross(ray, along);
            if (Mathf.Abs(det) < .00001f) return false;
            float t = Cross(a - eye, along) / det;
            if (t <= 0f || t >= 1f) return false;
            float u = Cross(a - eye, ray) / det;
            if (u < 0f || u > 1f) return false;
            float y = eye.y + ray.y * t;
            return high <= low || (y >= low - .06f && y <= high + .06f);
        }

        public static bool NeedsHub(RoomLayers layers, RoomZones zones, Vector3 eye)
        {
            if (zones.Count < 2 || layers.Ties.Count >= RoomLayers.MostTies || zones.At(eye) != zones.Current) return false;
            foreach (var tie in layers.Ties)
                if (zones.At(tie.arAt) == zones.Current) return false;
            return true;
        }

        // Resolve the shared placement in the nearest tracked anchor's level frame.
        // Keep the measured floor Y and ignore large discrepancies during relocalization.
        public static Vector3 LocalPoint(RoomLayers layers, RoomZones zones, Vector3 point)
        {
            int zone = zones.At(point);
            float best = HubRadius * HubRadius;
            RoomLayers.Tie near = null;
            foreach (var tie in layers.Ties)
            {
                if (!tie.seen) continue;
                Vector3 offset = tie.arAt - point;
                offset.y = 0;
                if (offset.sqrMagnitude > best || zones.At(tie.arAt) != zone) continue;
                best = offset.sqrMagnitude;
                near = tie;
            }
            if (near == null) return point;
            Quaternion yaw = Quaternion.Euler(0, (near.arTurn - near.roomTurn) * Mathf.Rad2Deg, 0);
            Vector3 local = near.arAt + yaw * (layers.Shown.inverse.MultiplyPoint3x4(point) - near.roomAt);
            local.y = point.y;
            return (local - point).sqrMagnitude < .04f && zones.At(local) == zone ? local : point;
        }
    }
}
