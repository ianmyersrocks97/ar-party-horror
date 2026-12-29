using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>One 92 x 44 cm still life against a measured wall. Does not claim a gameplay mount.</summary>
    public sealed class CasePlinth
    {
        // Include a little air around the mesh. The reference point is the centre of its base.
        const float HalfWidth = .51f, HalfDepth = .27f, Height = .8f;
        static readonly Vector2 Clearance = new Vector2(HalfWidth, Height * .5f + .06f);
        RoomScan room;
        Vector3 foot, normal;
        float offset, checkedAt, lastValid;
        bool fixedPlace, clear, visible;
        Vector3? excluded;
        readonly List<Vector3> nodes = new List<Vector3>();

        public bool UpdateNodes(RoomPackageV2 pkg, RoomGameLocation location, RoomFrameConvention convention)
        {
            nodes.Clear();
            if (pkg?.nodeBindings == null || !location || !location.IsRoomLocationValid ||
                pkg.frameId != location.RoomFrameId) return false;
            foreach (var node in pkg.nodeBindings)
            {
                if (node == null || node.forbidden) continue;
                if (!location.TryRoomToWorldPosition(node.GetUnityRoomPosition(pkg, convention),
                    out var position)) return false;
                nodes.Add(position);
            }
            return true;
        }

        public void Reset()
        {
            room = null;
            fixedPlace = clear = visible = false;
        }

        public bool Locate(RoomScan scan, Vector3 eye, out Vector3 floorPoint, out Vector3 inwardNormal,
            Vector3? avoid = null)
        {
            floorPoint = inwardNormal = default;
            if (scan == null || !scan.hasFloor || scan.floors.Count == 0 || scan.walls.Count == 0 ||
                (scan.ceiling > 0 && scan.ceiling < Height + .1f)) return false;
            if (scan != room || scan.clock < checkedAt) Reset();
            // RoomMemory advances only on a scan. Check the body of the room twice
            // a second, but re-evaluate the moving viewer on every frame.
            if (room == null || scan.clock - checkedAt >= .45f || excluded != avoid || fixedPlace && !ClearOfNodes(foot))
            {
                room = scan;
                checkedAt = scan.clock;
                excluded = avoid;
                clear = Find(scan, eye, avoid);
                if (clear) lastValid = scan.clock;
            }
            visible = clear && Visible(scan, eye, foot, normal, visible);
            if (!visible) return false;
            floorPoint = foot;
            inwardNormal = normal;
            return true;
        }

        static bool Visible(RoomScan scan, Vector3 eye, Vector3 at, Vector3 n, bool showing = false)
        {
            // Keep a dead band between hiding and showing the mesh at all three limits.
            var chest = at + Vector3.up * .4f;
            if (!showing && (Vector3.Dot(eye - at,n) < .8f || (eye - chest).sqrMagnitude > 4.8f * 4.8f)) return false;
            float min = showing ? 1.15f : 1.3f;
            return Flat(eye - at).sqrMagnitude >= min * min && CaseFrieze.Visible(scan, eye, chest, n);
        }

        bool Find(RoomScan scan, Vector3 eye, Vector3? avoid)
        {
            float best = float.PositiveInfinity;
            Vector3 pick = default, face = default;
            float depth = 0;
            foreach (var wall in scan.walls)
            {
                if (wall.fresh || wall.bottom > scan.floorY + .55f || wall.top < scan.floorY + Height) continue;
                var tangent = Flat(wall.b - wall.a);
                float length = tangent.magnitude;
                if (length < 1.5f) continue;
                tangent /= length;
                var n = Vector3.Cross(tangent, Vector3.up);
                var inside = wall.inward;
                if (inside == Vector3.zero)
                    inside = fixedPlace && Mathf.Abs(Vector3.Dot(n, normal)) > .94f ? normal : eye - wall.a;
                if (Vector3.Dot(n, inside) < 0) n = -n;
                var a = new Vector3(wall.a.x, scan.floorY, wall.a.z);
                // Reproject the same wall point after AR corrections, even when
                // temporarily out of sight or no longer nearest to the player.
                if (fixedPlace && Vector3.Dot(normal, n) > .94f)
                {
                    var from = foot - normal * offset - a;
                    float d = Vector3.Dot(from, tangent);
                    if (d >= HalfWidth && d <= length - HalfWidth && Mathf.Abs(Vector3.Dot(from, n)) <= .18f)
                    {
                        var prior = a + tangent * d + n * offset;
                        if (Fits(scan, prior, tangent, n, offset, avoid))
                        {
                            foot = prior;
                            normal = n;
                            return true;
                        }
                    }
                }
                // Near either end first. A second setback helps when a floor
                // outline ends a few centimetres short of the wall.
                for (int i = 0; i < 6; i++)
                {
                    float along = i % 3 == 0 ? .69f : i % 3 == 1 ? length - .69f : length * .5f;
                    float step = i < 3 ? .36f : .58f;
                    var p = a + tangent * along + n * step;
                    float score = Flat(p - n * step - eye).sqrMagnitude + (i % 3 == 2 ? 1 : 0) + step * 2;
                    if (score >= best || !Visible(scan, eye, p, n) || !Fits(scan,p,tangent,n,step,avoid)) continue;
                    best = score;
                    pick = p;
                    face = n;
                    depth = step;
                }
            }
            // Hide immediately if obstructed, retaining the prior anchor briefly
            // so a single merged or intermittent panel cannot change walls.
            if (fixedPlace && scan.clock - lastValid < 1.25f) return false;
            fixedPlace = !float.IsPositiveInfinity(best);
            if (fixedPlace) { foot = pick; normal = face; offset = depth; }
            return fixedPlace;
        }

        // The largest ritual ring extends .52 m from its centre. Include the
        // footprint diagonal even on phones without a measured PlaySpace.
        bool ClearOfNodes(Vector3 p)
        {
            foreach (var node in nodes)
                if (Flat(node - p).sqrMagnitude < 1.21f) return false;
            return true;
        }

        bool Fits(RoomScan scan, Vector3 p, Vector3 x, Vector3 n, float step, Vector3? avoid)
        {
            if (!ClearOfNodes(p)) return false;
            var backing = p - n * step + Vector3.up * (Height * .5f);
            if (!WallMounts.Free(backing, n, Clearance) || !RoomMemory.Bare(scan, backing, n, Clearance)) return false;
            if (WallCabinet.Near(p, 1f)) return false;
            if (PlaySpace.On)
            {
                foreach (var spot in PlaySpace.Items)
                    if (Flat(spot.at - p).sqrMagnitude < 1f) return false;
                foreach (var spot in PlaySpace.Monsters)
                    if (Flat(spot.at - p).sqrMagnitude < PlaySpace.Apart * PlaySpace.Apart) return false;
            }
            if (avoid.HasValue && avoid.Value.y < p.y + Height + .32f &&
                Flat(avoid.Value - backing).sqrMagnitude < 1.1f * 1.1f) return false;
            foreach (var door in scan.doors)
                if (Flat(door.centre - p).magnitude < door.width * .5f + .85f) return false;
            foreach (var feature in scan.features)
            {
                if (feature.kind != FeatureKind.Tv && feature.kind != FeatureKind.Door &&
                    feature.kind != FeatureKind.Doorway && feature.kind != FeatureKind.Cabinet && feature.kind != FeatureKind.Mirror) continue;
                if (Flat(feature.centre - p).magnitude < feature.width * .5f + .8f) return false;
            }
            foreach (var wall in scan.walls)
                if (Cuts(wall.a - p, wall.b - p, x, n)) return false;
            foreach (var table in scan.tables)
                if (Flat(table - p).sqrMagnitude < .8f * .8f) return false;
            foreach (var top in scan.tops) if (Overlaps(top,p,x,n)) return false;
            foreach (var low in scan.lowObstacles) if (Overlaps(low,p,x,n)) return false;
            // ARCore boundaries are convex. Require all corners on one patch
            // rather than bridging a gap between separate patches.
            Vector3 w = x * HalfWidth, d = n * HalfDepth;
            bool supported = false;
            foreach (var floor in scan.floors)
            {
                if (floor.Length < 3) continue;
                // A floor scan can include 15 cm steps. Avoid sinking into them.
                if (Mathf.Abs(floor[0].y - scan.floorY) > .06f)
                {
                    if (Overlaps(floor,p,x,n)) return false;
                }
                else if (Inside(floor,p-w-d) && Inside(floor,p+w-d) && Inside(floor,p-w+d) && Inside(floor,p+w+d))
                    supported = true;
            }
            return supported;
        }

        internal static bool Overlaps(Vector3[] polygon, Vector3 p, Vector3 x, Vector3 n,
            float width = HalfWidth, float depth = HalfDepth)
        {
            if (Inside(polygon,p)) return true;
            for (int i = 0; i < polygon.Length; i++)
                if (Cuts(polygon[i]-p, polygon[(i+1)%polygon.Length]-p, x, n, width, depth)) return true;
            return false;
        }

        static Vector3 Flat(Vector3 v) => new Vector3(v.x, 0, v.z);

        // Separating axes of a segment and our oriented base, including an
        // endpoint inside the footprint and walls that are still settling.
        internal static bool Cuts(Vector3 a, Vector3 b, Vector3 x, Vector3 n,
            float width = HalfWidth, float depth = HalfDepth)
        {
            Vector3 m = (a+b)*.5f, h = (b-a)*.5f;
            float mx = Vector3.Dot(m,x), my = Vector3.Dot(m,n);
            float hx = Vector3.Dot(h,x), hy = Vector3.Dot(h,n);
            return Mathf.Abs(mx) <= width + Mathf.Abs(hx) && Mathf.Abs(my) <= depth + Mathf.Abs(hy) &&
                Mathf.Abs(mx*hy-my*hx) <= width*Mathf.Abs(hy) + depth*Mathf.Abs(hx);
        }

        internal static bool Inside(Vector3[] polygon, Vector3 p)
        {
            bool odd = false;
            for (int i = 0, j = polygon.Length - 1; i < polygon.Length; j = i++)
            {
                var a = polygon[i];
                var b = polygon[j];
                if ((a.z > p.z) != (b.z > p.z) && p.x < a.x + (p.z-a.z)*(b.x-a.x)/(b.z-a.z)) odd = !odd;
            }
            return odd;
        }
    }
}
