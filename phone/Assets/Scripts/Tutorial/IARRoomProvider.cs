using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt.Tutorial
{
    /// <summary>What is known about the room right now, in the camera's own world.</summary>
    public sealed class RoomScan
    {
        public bool hasFloor;
        public float floorY;
        public readonly List<WallPanel> walls = new List<WallPanel>();
        public readonly List<Doorway> doors = new List<Doorway>();
        /// <summary>The middle of every table, counter and low shelf.</summary>
        public readonly List<Vector3> tables = new List<Vector3>();
        /// <summary>The outlines of the floor and of everything standing on it that has a flat top.</summary>
        public readonly List<Vector3[]> floors = new List<Vector3[]>(), tops = new List<Vector3[]>();
        /// <summary>Low obstacles between the floor and table range. Local decoration clearance only.</summary>
        public readonly List<Vector3[]> lowObstacles = new List<Vector3[]>();
        /// <summary>Above the floor; 0 when nobody looked up.</summary>
        public float ceiling;
        /// <summary>Seconds of tracking so far, to tell what was seen lately.</summary>
        public float clock;
        /// <summary>Windows, doors, shelves, vents: seen at least twice in the camera picture.</summary>
        public readonly List<RoomFeature> features = new List<RoomFeature>();
        /// <summary>Where two walls really meet, from inside the room. y is the floor's business.</summary>
        public readonly List<Vector3> corners = new List<Vector3>();

        public void Clear() { hasFloor = false; floorY = 0f; walls.Clear(); doors.Clear(); tables.Clear(); floors.Clear(); tops.Clear(); lowObstacles.Clear(); ceiling = clock = 0f; features.Clear(); corners.Clear(); }

        public void Copy(RoomScan from)
        {
            Clear();
            hasFloor = from.hasFloor;
            floorY = from.floorY;
            walls.AddRange(from.walls);
            doors.AddRange(from.doors);
            tables.AddRange(from.tables);
            floors.AddRange(from.floors);
            tops.AddRange(from.tops);
            lowObstacles.AddRange(from.lowObstacles);
            ceiling = from.ceiling;
            clock = from.clock;
            features.AddRange(from.features);
            corners.AddRange(from.corners);
        }
    }

    /// <summary>The only door between the tutorial and AR. Everything behind it can be replaced by a pretend room.</summary>
    public interface IARRoomProvider
    {
        /// <summary>Null until there is a picture. A different camera means a new world: old positions are void.</summary>
        Camera Camera { get; }
        bool Tracking { get; }
        /// <summary>Why there is no picture and will not be one without <see cref="Retry"/>, in words for the player; otherwise null.</summary>
        string Problem { get; }
        /// <summary>Called every frame while a room is needed. Starts AR when nothing runs yet.</summary>
        void Keep();
        void Retry();
        /// <summary>Gives the camera back.</summary>
        void Release();
        void Scan(RoomScan into);
        /// <summary>Ties a thing to the real table or floor under it, so it stays there when the phone corrects its idea of the room.</summary>
        void Pin(Transform thing);
    }

    /// <summary>The phone. Shares a paired session when there is one, otherwise runs AR on this phone alone, without a PC.</summary>
    public sealed class ArFoundationRoomProvider : IARRoomProvider
    {
        private readonly RoomLocationTracker tracker;
        private readonly RoomHauntEffects room;
        private bool tried;
        private string status;

        public ArFoundationRoomProvider(RoomLocationTracker tracker, RoomHauntEffects room)
        {
            this.tracker = tracker;
            this.room = room;
            tracker.StatusChanged += words => status = words;
        }

        public Camera Camera => tracker.TrackedCamera;
        public bool Tracking => Camera != null && ARSession.state == ARSessionState.SessionTracking;
        public string Problem => tried && !tracker.IsActive && !tracker.ResumePending ? status ?? "The camera did not start." : null;

        public void Keep()
        {
            if (Tracking) tried = false;   // a session that worked and then ended may be started once more
            if (tried || tracker.IsActive || tracker.ResumePending) return;
            tried = true;
            tracker.BeginSolo();
        }

        public void Retry() { tried = false; }

        public void Release()
        {
            tried = false;
            if (tracker.Solo && tracker.LocalFrame == null) tracker.EndTracking();   // a scanned room keeps its camera
        }

        public void Scan(RoomScan into)
        {
            if (room == null || Camera == null) into.Clear();
            else into.Copy(room.Memory.Scan);
        }

        public void Pin(Transform thing)
        {
            var anchors = Camera != null ? Camera.GetComponentInParent<ARAnchorManager>() : null;
            if (anchors == null || room == null || room.Planes == null) return;
            ARPlane under = null;
            foreach (ARPlane plane in room.Planes.trackables)
            {
                if (plane.alignment != PlaneAlignment.HorizontalUp || plane.trackingState != TrackingState.Tracking || plane.subsumedBy != null ||
                    plane.center.y > thing.position.y || under != null && plane.center.y <= under.center.y) continue;
                Vector3 at = plane.transform.InverseTransformPoint(thing.position);
                if (OfferingGroundSnap.PointInPolygon(new Vector2(at.x, at.z), plane.boundary)) under = plane;
            }
            ARAnchor anchor = under != null ? anchors.AttachAnchor(under, new Pose(thing.position, Quaternion.identity)) : null;
            if (anchor == null)
            {
                var free = new GameObject("Haunt anchor");
                free.transform.position = thing.position;
                anchor = free.AddComponent<ARAnchor>();
            }
            anchor.destroyOnRemoval = false;   // ARCore giving up on it must not take the thing away
            thing.SetParent(anchor.transform, true);
        }
    }

    /// <summary>A pretend 4.4 x 4.4 m room with a doorway in the north wall, for tests and Play mode in the editor.</summary>
    public sealed class SimulatedRoomProvider : IARRoomProvider
    {
        public const float Half = 2.2f, DoorHalf = 0.45f;
        public bool Doorway = true, Walls = true, Floor = true;

        public Camera Camera { get; set; }
        public bool Tracking { get; set; } = true;
        public string Problem { get; set; }
        public int Retries { get; private set; }
        public bool Released { get; private set; }

        public void Keep() { Released = false; }
        public void Retry() { Retries++; Problem = null; }
        public void Release() { Released = true; }
        public int Pinned { get; private set; }
        public void Pin(Transform thing) { Pinned++; }

        public void Scan(RoomScan into)
        {
            into.Clear();
            into.hasFloor = Floor;
            into.floorY = 0f;
            if (!Walls) return;
            if (Doorway)
            {
                Wall(into, -Half, Half, -DoorHalf, Half);
                Wall(into, DoorHalf, Half, Half, Half);
            }
            else Wall(into, -Half, Half, Half, Half);
            Wall(into, Half, Half, Half, -Half);
            Wall(into, Half, -Half, -Half, -Half);
            Wall(into, -Half, -Half, -Half, Half);
            DoorwayFinder.All(into.walls, into.doors);
        }

        private static void Wall(RoomScan into, float x0, float z0, float x1, float z1) => into.walls.Add(new WallPanel
            { a = new Vector3(x0, 1.2f, z0), b = new Vector3(x1, 1.2f, z1), bottom = 0f, top = 2.4f });
    }

    public enum AnchorKind { Doorway, Corner, Assigned }

    public struct RoomAnchor
    {
        public AnchorKind kind;
        public Vector3 feet;
    }

    /// <summary>Where things may stand, from a scan alone.</summary>
    public static class TutorialRoom
    {
        public const float FromWall = 0.35f, MaxMeters = 5f;

        /// <summary>A real doorway, else a real corner, else the most open direction.</summary>
        public static RoomAnchor FindAnchor(RoomScan scan, Vector3 eye, Vector3 forward)
        {
            float floor = Floor(scan, eye);
            if (DoorwayFinder.TryPick(scan.doors, eye, forward, out Doorway door))
                return new RoomAnchor { kind = AnchorKind.Doorway, feet = new Vector3(door.centre.x, floor, door.centre.z) + door.into * 0.15f };
            if (TryCorner(scan.walls, eye, out Vector3 corner))
                return new RoomAnchor { kind = AnchorKind.Corner, feet = new Vector3(corner.x, floor, corner.z) };
            Vector3 best = Vector3.forward;
            float far = -1f;
            for (int i = 0; i < 12; i++)
            {
                Vector3 way = Turn(i * 30f);
                float reach = Reach(scan, eye, way, 3f);
                if (reach > far + 0.01f) { far = reach; best = way; }
            }
            return new RoomAnchor { kind = AnchorKind.Assigned, feet = Spot(scan, eye, best, 3f) };
        }

        private static bool TryCorner(List<WallPanel> walls, Vector3 eye, out Vector3 found)
        {
            found = default;
            float best = float.MaxValue;
            Vector2 from = new Vector2(eye.x, eye.z);
            var all = new List<Vector3>();
            Corners(walls, all);
            foreach (Vector3 corner in all)
            {
                Vector2 at = Flat(corner), back = from - at;
                if (back.magnitude < 1.3f || back.magnitude > MaxMeters || back.magnitude >= best) continue;
                if (!SeenFrom(walls, at, from)) continue;   // the outer edge of a chimney or of another room
                best = back.magnitude;
                at += back.normalized * 0.45f;   // in the corner, not in the walls
                found = new Vector3(at.x, 0f, at.y);
            }
            return best < float.MaxValue;
        }

        private static bool SeenFrom(List<WallPanel> walls, Vector2 corner, Vector2 from)
        {
            foreach (WallPanel wall in walls)
            {
                Vector2 a = Flat(wall.a), b = Flat(wall.b);
                if (Mathf.Min((corner - a).magnitude, (corner - b).magnitude) > 0.65f || Mathf.Abs(Cross((b - a).normalized, corner - a)) > 0.05f) continue;
                if (Outside(wall, from - corner)) return false;
            }
            return true;
        }

        /// <summary>Every place where two known walls meet at about a right angle.</summary>
        public static void Corners(List<WallPanel> walls, List<Vector3> into)
        {
            for (int i = 0; i < walls.Count; i++)
                for (int j = i + 1; j < walls.Count; j++)
                {
                    if (walls[i].fresh || walls[j].fresh) continue;
                    Vector2 a = Flat(walls[i].a), b = Flat(walls[i].b), c = Flat(walls[j].a), d = Flat(walls[j].b);
                    Vector2 one = (b - a).normalized, two = (d - c).normalized;
                    float cross = Cross(one, two);
                    if (Mathf.Abs(cross) < 0.86f) continue;   // within 30 degrees of square
                    Vector2 at = a + one * (Cross(c - a, two) / cross);
                    if (Mathf.Min((at - a).magnitude, (at - b).magnitude) > 0.6f || Mathf.Min((at - c).magnitude, (at - d).magnitude) > 0.6f) continue;
                    var here = new Vector3(at.x, 0f, at.y);
                    if (!into.Exists(c => (c - here).sqrMagnitude < 0.09f)) into.Add(here);
                }
        }

        private static bool Outside(WallPanel wall, Vector2 toEye) => Vector2.Dot(Flat(wall.inward), toEye) < 0f;

        /// <summary>Free metres in a direction before a known wall, leaving room to stand in front of it.</summary>
        public static float Reach(RoomScan scan, Vector3 eye, Vector3 direction, float wanted)
        {
            Vector2 from = Flat(eye), way = Flat(direction).normalized;
            float reach = wanted;
            foreach (WallPanel wall in scan.walls)
            {
                Vector2 a = Flat(wall.a), along = Flat(wall.b) - a;
                float cross = Cross(way, along);
                if (Mathf.Abs(cross) < 0.0001f) continue;
                float range = Cross(a - from, along) / cross, part = Cross(a - from, way) / cross;
                if (range > 0f && part * along.magnitude > -WallGuard.Slack && (part - 1f) * along.magnitude < WallGuard.Slack) reach = Mathf.Min(reach, range - FromWall);
            }
            return Mathf.Max(reach, 0f);
        }

        /// <summary>
        /// On the floor in that direction, turned up to 40 degrees when the wall is too near. A direction with no known wall is only
        /// tried then: it may just be a wall nobody has looked at.
        /// </summary>
        public static Vector3 Spot(RoomScan scan, Vector3 eye, Vector3 direction, float wanted)
        {
            float far = -1f;
            Vector3 best = direction;
            foreach (float turn in new[] { 0f, 20f, -20f, 40f, -40f })
            {
                Vector3 way = Quaternion.Euler(0f, turn, 0f) * new Vector3(direction.x, 0f, direction.z).normalized;
                float reach = Reach(scan, eye, way, wanted);
                if (reach > far + 0.05f) { far = reach; best = way; }
                if (far >= 1f) break;
            }
            Vector3 at = eye + best * Mathf.Max(far, 0.5f);
            at.y = Floor(scan, eye);
            return WallGuard.Pull(scan.walls, eye, at, FromWall - WallGuard.Margin);
        }

        /// <summary>The nearest real table that is within reach and not behind a wall.</summary>
        public static bool TryTable(RoomScan scan, Vector3 eye, out Vector3 found)
        {
            found = default;
            float best = 3.5f;
            foreach (Vector3 table in scan.tables)
            {
                float away = (Flat(table) - Flat(eye)).magnitude;
                if (away < 1f || away >= best || (WallGuard.Pull(scan.walls, eye, table, 0.1f) - table).sqrMagnitude > 0.01f) continue;
                best = away;
                found = table;
            }
            return best < 3.5f;
        }

        public static float Floor(RoomScan scan, Vector3 eye) => scan.hasFloor ? scan.floorY : eye.y - 1.4f;
        public static Vector3 Turn(float degrees) => Quaternion.Euler(0f, degrees, 0f) * Vector3.forward;

        /// <summary>Degrees between where the phone points and a place, seen from above.</summary>
        public static float Off(Vector3 eye, Vector3 forward, Vector3 place) => Vector2.Angle(Flat(forward), Flat(place - eye));

        private static Vector2 Flat(Vector3 v) => new Vector2(v.x, v.z);
        private static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
    }
}
