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
            into.hasFloor = false;
            into.walls.Clear();
            var planes = room != null ? room.Planes : null;
            if (planes == null || Camera == null) return;
            RoomScares.ReadWalls(planes, into.walls);
            float below = Camera.transform.position.y - 0.7f;   // higher than that is a table
            foreach (var plane in planes.trackables)
            {
                if (plane.alignment != PlaneAlignment.HorizontalUp || plane.trackingState != TrackingState.Tracking || plane.subsumedBy != null ||
                    plane.center.y > below || into.hasFloor && plane.center.y >= into.floorY) continue;
                into.hasFloor = true;
                into.floorY = plane.center.y;
            }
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

        public void Scan(RoomScan into)
        {
            into.walls.Clear();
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
            if (DoorwayFinder.TryFind(scan.walls, eye, forward, out Doorway door))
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
            for (int i = 0; i < walls.Count; i++)
                for (int j = i + 1; j < walls.Count; j++)
                {
                    Vector2 a = Flat(walls[i].a), b = Flat(walls[i].b), c = Flat(walls[j].a), d = Flat(walls[j].b);
                    Vector2 one = (b - a).normalized, two = (d - c).normalized;
                    float cross = Cross(one, two);
                    if (Mathf.Abs(cross) < 0.86f) continue;   // within 30 degrees of square
                    Vector2 at = a + one * (Cross(c - a, two) / cross);
                    if (Mathf.Min((at - a).magnitude, (at - b).magnitude) > 0.6f || Mathf.Min((at - c).magnitude, (at - d).magnitude) > 0.6f) continue;
                    Vector2 back = from - at;
                    if (back.magnitude < 1.6f || back.magnitude > MaxMeters || back.magnitude >= best) continue;
                    best = back.magnitude;
                    at += back.normalized * 0.45f;   // in the corner, not in the walls
                    found = new Vector3(at.x, 0f, at.y);
                }
            return best < float.MaxValue;
        }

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
                if (range > 0f && part > -0.05f && part < 1.05f) reach = Mathf.Min(reach, range - FromWall);
            }
            return Mathf.Max(reach, 0f);
        }

        /// <summary>On the floor in that direction, turned up to 40 degrees when the wall is too near.</summary>
        public static Vector3 Spot(RoomScan scan, Vector3 eye, Vector3 direction, float wanted)
        {
            float far = -1f;
            Vector3 best = direction;
            foreach (float turn in new[] { 0f, 20f, -20f, 40f, -40f })
            {
                Vector3 way = Quaternion.Euler(0f, turn, 0f) * new Vector3(direction.x, 0f, direction.z).normalized;
                float reach = Reach(scan, eye, way, wanted);
                if (reach > far + 0.05f) { far = reach; best = way; }
            }
            Vector3 at = eye + best * Mathf.Max(far, 0.5f);
            at.y = Floor(scan, eye);
            return at;
        }

        public static float Floor(RoomScan scan, Vector3 eye) => scan.hasFloor ? scan.floorY : eye.y - 1.4f;
        public static Vector3 Turn(float degrees) => Quaternion.Euler(0f, degrees, 0f) * Vector3.forward;

        /// <summary>Degrees between where the phone points and a place, seen from above.</summary>
        public static float Off(Vector3 eye, Vector3 forward, Vector3 place) => Vector2.Angle(Flat(forward), Flat(place - eye));

        private static Vector2 Flat(Vector3 v) => new Vector2(v.x, v.z);
        private static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
    }
}
