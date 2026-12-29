using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>Keeps things on the player's side of the detected walls. Every placement on the phone goes through here.</summary>
    public static class WallGuard
    {
        /// <summary>Air between a thing and the wall.</summary>
        public const float Margin = 0.04f;
        /// <summary>A detected wall ends a little before the real one does.</summary>
        public const float Slack = 0.3f;
        private const float Thick = 0.3f;

        /// <summary>Pulls a place out of every wall it is in, behind or too near to, straight along the wall's inward side.</summary>
        /// <param name="inside">A spot that is surely in the room, such as the player or floor somebody walked on. It tells which side is inside.</param>
        /// <param name="extent">Half the thing's width.</param>
        public static Vector3 Pull(List<WallPanel> walls, Vector3 inside, Vector3 at, float extent)
        {
            float keep = extent + Margin;
            Vector2 from = Flat(inside), p = Flat(at);
            for (int pass = 0; pass < 4; pass++)
            {
                bool moved = false;
                foreach (WallPanel wall in walls)
                    if (Blocks(wall, from, p, keep, out Vector2 push)) { p += push; moved = true; }
                if (!moved) return new Vector3(p.x, at.y, p.y);
            }
            // Wedged between walls: back towards the inside until it fits.
            for (int i = 0; i < 10; i++)
            {
                Vector2 q = Vector2.Lerp(p, from, i * 0.1f);
                if (Fits(walls, from, q, keep)) return new Vector3(q.x, at.y, q.y);
            }
            return new Vector3(from.x, at.y, from.y);
        }

        private static bool Fits(List<WallPanel> walls, Vector2 from, Vector2 p, float keep)
        {
            foreach (WallPanel wall in walls) if (Blocks(wall, from, p, keep, out _)) return false;
            return true;
        }

        private static bool Blocks(WallPanel wall, Vector2 from, Vector2 p, float keep, out Vector2 push)
        {
            push = default;
            Vector2 a = Flat(wall.a), along = Flat(wall.b) - a;
            float length = along.magnitude;
            if (length < 0.01f) return false;
            along /= length;
            Vector2 inward = new Vector2(-along.y, along.x);
            float side = Vector2.Dot(from - a, inward);
            if (side < 0f) { side = -side; inward = -inward; }
            if (side < 0.02f) return false;   // in the wall's own line there is no inside
            keep = Mathf.Min(keep, side);
            float depth = Vector2.Dot(p - a, inward);
            if (depth >= keep - 0.001f) return false;
            float part = Vector2.Dot(p - a, along);
            bool blocked = depth > -Thick && part > 0f && part < length;
            if (!blocked && depth < 0f)
            {
                // Behind it only when the way there leads through it, not round its end.
                float through = Mathf.Lerp(Vector2.Dot(from - a, along), part, side / (side - depth));
                blocked = through > -Slack && through < length + Slack;
            }
            if (blocked) push = inward * (keep - depth);
            return blocked;
        }

        private static Vector2 Flat(Vector3 v) => new Vector2(v.x, v.z);
    }

    /// <summary>
    /// What the phone has learned about the room since the camera started. ARCore forgets, merges and pauses its planes when the phone
    /// spins; walls, floor and doorways stay known here until they are really gone. Time only runs while tracking works.
    /// </summary>
    public sealed class RoomMemory
    {
        public const float SettleSeconds = 1f, WallForgetSeconds = 10f, DoorForgetSeconds = 3f;
        /// <summary>Tables, counters and low shelves, above the floor.</summary>
        public const float TableLow = 0.35f, TableHigh = 1.3f, TableArea = 0.12f;

        private sealed class Wall { public WallPanel panel; public float first, last; }
        private sealed class Door { public Doorway at; public float first, last; }

        private readonly Dictionary<TrackableId, Wall> walls = new Dictionary<TrackableId, Wall>();
        private readonly List<Door> doors = new List<Door>();
        private readonly List<TrackableId> gone = new List<TrackableId>();
        private readonly List<WallPanel> settled = new List<WallPanel>();
        private readonly List<Doorway> found = new List<Doorway>();
        private readonly List<RoomFeature> features = new List<RoomFeature>();
        private float clock;

        public RoomScan Scan { get; } = new RoomScan();

        public void Clear()
        {
            walls.Clear();
            doors.Clear();
            features.Clear();
            Scan.Clear();
            clock = 0f;
        }

        public void Read(ARPlaneManager planes, Vector3 eye, float dt)
        {
            float low = float.MaxValue;
            foreach (ARPlane plane in planes.trackables)
            {
                bool now = plane.trackingState == TrackingState.Tracking;
                if (plane.alignment == PlaneAlignment.Vertical)
                {
                    if (plane.subsumedBy != null) Drop(plane.trackableId);
                    else if (now && RoomScares.TryPanel(plane, eye, out WallPanel panel)) See(plane.trackableId, panel);
                    else Keep(plane.trackableId);
                }
                else if (now && plane.alignment == PlaneAlignment.HorizontalUp && plane.subsumedBy == null && plane.center.y < eye.y - 0.7f)
                    low = Mathf.Min(low, plane.center.y);   // higher than that is a table
            }
            if (low < float.MaxValue) { Scan.hasFloor = true; Scan.floorY = low; }
            Scan.tables.Clear();
            Scan.tops.Clear();
            Scan.lowObstacles.Clear();
            Scan.floors.Clear();
            if (Scan.hasFloor)
                foreach (ARPlane plane in planes.trackables)
                {
                    float up = plane.center.y - Scan.floorY;
                    if (plane.subsumedBy == null && plane.alignment == PlaneAlignment.HorizontalUp && up < 0.15f) Scan.floors.Add(Outline(plane));
                    if (plane.subsumedBy == null && plane.alignment == PlaneAlignment.HorizontalUp &&
                        up >= .15f && up <= TableLow) Scan.lowObstacles.Add(Outline(plane));
                    if (plane.subsumedBy == null && plane.alignment == PlaneAlignment.HorizontalDown && up > 1.5f && plane.size.x * plane.size.y > 0.5f)
                        Scan.ceiling = Scan.ceiling > 0f ? Mathf.Min(Scan.ceiling, up) : up;
                    if (plane.alignment == PlaneAlignment.HorizontalUp && plane.trackingState == TrackingState.Tracking && plane.subsumedBy == null &&
                        up > TableLow && up < TableHigh && plane.size.x * plane.size.y >= TableArea) { Scan.tables.Add(plane.center); Scan.tops.Add(Outline(plane)); }
                }
            Settle(dt);
        }

        private static Vector3[] Outline(ARPlane plane)
        {
            var points = new Vector3[plane.boundary.Length];
            for (int i = 0; i < points.Length; i++) points[i] = plane.transform.TransformPoint(new Vector3(plane.boundary[i].x, 0f, plane.boundary[i].y));
            return points;
        }

        public void See(TrackableId id, WallPanel panel)
        {
            if (!walls.TryGetValue(id, out Wall wall)) walls[id] = wall = new Wall { first = clock };
            else if (Vector3.Dot(wall.panel.inward, panel.inward) < 0f) panel.inward = -panel.inward;   // first seen from inside
            wall.panel = panel;
            wall.last = clock;
        }

        /// <summary>Not tracked at this moment, but not given up by the phone either.</summary>
        private void Keep(TrackableId id) { if (walls.TryGetValue(id, out Wall wall)) wall.last = clock; }
        public void Drop(TrackableId id) { walls.Remove(id); }

        /// <summary>
        /// A thing was seen on a wall. The same thing seen again gets steadier; a thing is kept for as long as the camera knows the room,
        /// because windows do not walk away.
        /// </summary>
        public void Spot(RoomFeature seen)
        {
            seen.seen = clock;
            // The biggest overlap wins, whatever it was called: a door is not also a cabinet.
            RoomFeature known = features.Find(f => Vector3.Dot(f.inward, seen.inward) > 0.8f && Overlap(f, seen) > 0.4f);
            if (known == null) { if (features.Count < 64) features.Add(seen); return; }
            if (known.kind != seen.kind)
            {
                if (--known.hits <= 0) { features.Remove(known); features.Add(seen); }
                return;
            }
            known.hits = Mathf.Min(known.hits + 1, 8);
            known.seen = clock;
            if (seen.partial)
            {
                if (known.partial) Join(known, seen);
                return;   // a whole one is known already: half of it adds nothing
            }
            if (known.partial)
            {
                seen.hits = known.hits;
                features[features.IndexOf(known)] = seen;
                return;
            }
            float part = 1f / (Mathf.Min(known.hits, 6));
            known.centre = Vector3.Lerp(known.centre, seen.centre, part);
            known.inward = Vector3.Slerp(known.inward, seen.inward, part);
            known.width = Mathf.Lerp(known.width, seen.width, part);
            known.height = Mathf.Lerp(known.height, seen.height, part);
        }

        /// <summary>Two halves of one thing: from the outermost left to the outermost right.</summary>
        private static void Join(RoomFeature a, RoomFeature b)
        {
            float x = Vector3.Dot(b.centre - a.centre, a.Right);
            float left = Mathf.Min(-a.width * 0.5f, x - b.width * 0.5f), right = Mathf.Max(a.width * 0.5f, x + b.width * 0.5f);
            float low = Mathf.Min(a.centre.y - a.height * 0.5f, b.centre.y - b.height * 0.5f), high = Mathf.Max(a.centre.y + a.height * 0.5f, b.centre.y + b.height * 0.5f);
            if (!RoomSight.Fits(a.kind, right - left, high - low)) return;
            a.centre += a.Right * ((left + right) * 0.5f);
            a.centre.y = (low + high) * 0.5f;
            a.width = right - left;
            a.height = high - low;
        }

        private static float Overlap(RoomFeature a, RoomFeature b)
        {
            Vector3 way = b.centre - a.centre;
            if (Mathf.Abs(Vector3.Dot(way, a.inward)) > 0.5f) return 0f;
            float w = (a.width + b.width) * 0.5f - Mathf.Abs(Vector3.Dot(way, a.Right)), h = (a.height + b.height) * 0.5f - Mathf.Abs(way.y);
            w = Mathf.Min(w, Mathf.Min(a.width, b.width));
            h = Mathf.Min(h, Mathf.Min(a.height, b.height));
            return w <= 0f || h <= 0f ? 0f : w * h / Mathf.Min(a.width * a.height, b.width * b.height);
        }

        /// <summary>Nothing known is hanging within <paramref name="half"/> metres sideways and up of this place on a wall.</summary>
        public static bool Bare(RoomScan scan, Vector3 at, Vector3 inward, Vector2 half)
        {
            foreach (RoomFeature f in scan.features)
            {
                Vector3 way = f.centre - at;
                if (Vector3.Dot(f.inward, inward) > 0.8f && Mathf.Abs(Vector3.Dot(way, f.inward)) < 0.5f &&
                    Mathf.Abs(Vector3.Dot(way, f.Right)) < half.x + f.width * 0.5f && Mathf.Abs(way.y) < half.y + f.height * 0.5f) return false;
            }
            return true;
        }

        /// <summary>One look is over: works out what is known now.</summary>
        public void Settle(float dt)
        {
            clock += dt;
            Scan.clock = clock;
            gone.Clear();
            settled.Clear();
            Scan.walls.Clear();
            foreach (KeyValuePair<TrackableId, Wall> pair in walls)
            {
                Wall wall = pair.Value;
                if (clock - wall.last > WallForgetSeconds) { gone.Add(pair.Key); continue; }
                WallPanel panel = wall.panel;
                panel.fresh = clock - wall.first < SettleSeconds;
                Scan.walls.Add(panel);
                if (!panel.fresh) settled.Add(panel);
            }
            foreach (TrackableId id in gone) walls.Remove(id);

            // ponytail: a doorway ARCore papers over (it joins walls in one line) is lost after three seconds, like a gap that was
            // only a wall not seen yet. Telling the two apart needs the depth picture.
            found.Clear();
            DoorwayFinder.All(settled, found);
            foreach (Doorway one in found)
            {
                Door door = doors.Find(d => (d.at.centre - one.centre).sqrMagnitude < 0.16f);
                if (door == null) doors.Add(door = new Door { first = clock });
                door.at = one;
                door.last = clock;
            }
            doors.RemoveAll(d => clock - d.last > DoorForgetSeconds);
            Scan.doors.Clear();
            foreach (Door door in doors) if (clock - door.first >= SettleSeconds) Scan.doors.Add(door.at);
            Scan.features.Clear();
            foreach (RoomFeature f in features)
            {
                if (!f.Sure) continue;
                Snap(f);
                Scan.features.Add(f);
                // An opening ARCore has papered over is still an opening when the picture shows one.
                Vector3 flat = new Vector3(f.centre.x, 0f, f.centre.z);
                if (f.kind == FeatureKind.Doorway && !Scan.doors.Exists(d => (d.centre - flat).sqrMagnitude < 0.64f))
                    Scan.doors.Add(new Doorway { centre = flat, along = f.Right, into = -f.inward, width = Mathf.Clamp(f.width, DoorwayFinder.MinWidth, DoorwayFinder.MaxWidth) });
            }
            Scan.corners.Clear();
            TutorialRoom.Corners(settled, Scan.corners);
        }

        /// <summary>The phone keeps correcting its walls by some centimetres; what hangs on them goes along.</summary>
        private void Snap(RoomFeature f)
        {
            foreach (WallPanel wall in settled)
            {
                float off = Vector3.Dot(wall.a - f.centre, wall.inward);
                if (Vector3.Dot(wall.inward, f.inward) < 0.95f || Mathf.Abs(off) > 0.25f) continue;
                Vector3 run = wall.b - wall.a;
                float part = Vector3.Dot(f.centre - wall.a, run) / run.sqrMagnitude, slack = 1f / run.magnitude;
                if (part < -slack || part > 1f + slack) continue;
                f.centre += wall.inward * off;
                f.inward = wall.inward;
                return;
            }
        }
    }
}
