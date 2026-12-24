using System.Collections.Generic;
using System.Linq;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Tests
{
    /// <summary>Nothing may stand in or behind a wall, and a doorway stays known while the phone spins.</summary>
    public sealed class RoomPlacementTests
    {
        private static readonly Vector3 Eye = new Vector3(0f, 1.4f, 0f);

        private static WallPanel Wall(float x0, float z0, float x1, float z1) =>
            new WallPanel { a = new Vector3(x0, 1f, z0), b = new Vector3(x1, 1f, z1), bottom = 0.2f, top = 2f };

        private static List<WallPanel> Room(float half) => new List<WallPanel>
            { Wall(-half, half, half, half), Wall(half, half, half, -half), Wall(half, -half, -half, -half), Wall(-half, -half, -half, half) };

        [TestCase(0f, 3.5f, TestName = "far behind the wall")]
        [TestCase(0.5f, 2.05f, TestName = "just behind the wall")]
        [TestCase(-1f, 1.95f, TestName = "half in the wall")]
        [TestCase(2.6f, 2.7f, TestName = "behind the corner")]
        [TestCase(1.99f, -1.99f, TestName = "in the corner")]
        public void PullsAThingOutOfTheWallByItsOwnSize(float x, float z)
        {
            Vector3 at = WallGuard.Pull(Room(2f), Eye, new Vector3(x, 0.7f, z), 0.17f);
            float most = 2f - 0.17f - WallGuard.Margin + 0.002f;
            Assert.LessOrEqual(Mathf.Abs(at.x), most);
            Assert.LessOrEqual(Mathf.Abs(at.z), most);
            Assert.AreEqual(0.7f, at.y, 0.0001f, "the height is not the wall's business");
        }

        [Test]
        public void LeavesGoodPlacesAlone()
        {
            Vector3 fine = new Vector3(1.5f, 0f, -1.2f);
            Assert.AreEqual(fine, WallGuard.Pull(Room(2f), Eye, fine, 0.17f));
            Assert.AreEqual(fine, WallGuard.Pull(new List<WallPanel>(), Eye, fine, 0.17f));
            // An open doorway: the place beyond is reached without going through a wall.
            var opening = new List<WallPanel> { Wall(-2f, 2f, -0.6f, 2f), Wall(0.6f, 2f, 2f, 2f) };
            Vector3 beyond = new Vector3(0f, 0f, 3f);
            Assert.AreEqual(beyond, WallGuard.Pull(opening, Eye, beyond, 0.17f));
        }

        [Test]
        public void TheOutlineARCoreGivesIsShorterThanTheWall()
        {
            var stub = new List<WallPanel> { Wall(-1f, 2f, 0.8f, 2f) };
            Assert.Less(WallGuard.Pull(stub, Eye, new Vector3(1.4f, 0f, 3f), 0.17f).z, 2f, "past the end of the outline, not of the wall");
        }

        [Test]
        public void ANarrowPlaceEndsInsideIt()
        {
            var corridor = new List<WallPanel> { Wall(-0.2f, -3f, -0.2f, 3f), Wall(0.2f, -3f, 0.2f, 3f) };
            Vector3 at = WallGuard.Pull(corridor, Eye, new Vector3(1f, 0f, 1f), 0.3f);
            Assert.Less(Mathf.Abs(at.x), 0.2f);
        }

        [Test]
        public void ScaresStayInFrontOfAWallTheyAreTooCloseTo()
        {
            var scan = new RoomScan();
            scan.walls.AddRange(Room(0.8f));
            for (int d = 0; d < 360; d += 15)
            {
                Vector3 at = TutorialRoom.Spot(scan, Eye, TutorialRoom.Turn(d), 2.4f);
                Assert.Less(Mathf.Max(Mathf.Abs(at.x), Mathf.Abs(at.z)), 0.8f, d + " degrees");
            }
        }

        [Test]
        public void AnUnseenWallIsNotTheFavouriteDirection()
        {
            var scan = new RoomScan();
            scan.walls.Add(Wall(-3f, 1.8f, 3f, 1.8f));   // only the wall ahead is known, 1.45 m of floor before it
            Vector3 at = TutorialRoom.Spot(scan, Eye, Vector3.forward, 2.4f);
            Assert.AreEqual(0f, at.x, 0.001f);
            Assert.AreEqual(1.45f, at.z, 0.001f);
        }

        private static TrackableId Id(ulong n) => new TrackableId(n, 1);

        private static RoomMemory Seen(float seconds, params WallPanel[] walls)
        {
            var memory = new RoomMemory();
            for (float t = 0f; t < seconds; t += 0.2f)
            {
                for (int i = 0; i < walls.Length; i++) memory.See(Id((ulong)i), walls[i]);
                memory.Settle(0.2f);
            }
            return memory;
        }

        private static readonly WallPanel[] Door = { Wall(-2f, 3f, -0.45f, 3f), Wall(0.45f, 3f, 2f, 3f) };

        [Test]
        public void ADoorwayNeedsASecondLookAndSurvivesASpin()
        {
            Assert.IsEmpty(Seen(0.6f, Door).Scan.doors, "one glimpse is not a doorway");
            RoomMemory memory = Seen(3f, Door);
            Assert.AreEqual(1, memory.Scan.doors.Count);
            Assert.AreEqual(0.9f, memory.Scan.doors[0].width, 0.01f);
            for (float t = 0f; t < 5f; t += 0.2f) memory.Settle(0.2f);   // ARCore lets go of both walls while the phone turns
            Assert.AreEqual(1, memory.Scan.doors.Count);
            Assert.AreEqual(2, memory.Scan.walls.Count);
            for (float t = 0f; t < RoomMemory.WallForgetSeconds + RoomMemory.DoorForgetSeconds; t += 0.2f) memory.Settle(0.2f);
            Assert.IsEmpty(memory.Scan.doors, "gone for good");
            Assert.IsEmpty(memory.Scan.walls);
        }

        [Test]
        public void AShortMergeDoesNotLoseTheDoorwayButASolidWallDoes()
        {
            RoomMemory memory = Seen(3f, Door);
            void Merged(float seconds)
            {
                memory.Drop(Id(1));
                for (float t = 0f; t < seconds; t += 0.2f) { memory.See(Id(0), Wall(-2f, 3f, 2f, 3f)); memory.Settle(0.2f); }
            }
            Merged(2f);
            Assert.AreEqual(1, memory.Scan.doors.Count);
            Merged(2f);
            Assert.IsEmpty(memory.Scan.doors);
        }

        [Test]
        public void AWallOfTheNextRoomMakesNoDoorwayAndNoCorner()
        {
            WallPanel here = Wall(-2f, 3f, -0.45f, 3f), other = Wall(0.45f, 3.05f, 2f, 3.05f);
            here.inward = Vector3.back;
            other.inward = Vector3.forward;
            Assert.IsFalse(DoorwayFinder.TryFind(new List<WallPanel> { here, other }, Eye, Vector3.forward, out _));

            WallPanel side = Wall(-2f, 3f, -2f, 1f);
            var scan = new RoomScan();
            here.b.x = 2f;
            scan.walls.AddRange(new[] { here, side });
            Assert.AreEqual(AnchorKind.Corner, TutorialRoom.FindAnchor(scan, Eye, Vector3.forward).kind);
            side.inward = Vector3.left;
            scan.walls[1] = side;
            Assert.AreEqual(AnchorKind.Assigned, TutorialRoom.FindAnchor(scan, Eye, Vector3.forward).kind, "its outer edge");
            side.inward = Vector3.right;
            side.fresh = true;
            scan.walls[1] = side;
            Assert.AreEqual(AnchorKind.Assigned, TutorialRoom.FindAnchor(scan, Eye, Vector3.forward).kind, "a glimpse");
        }

        [Test]
        public void ThePcGetsEveryPlaceThePlayerStoodOnOnce()
        {
            var walk = new RoomWalk();
            walk.Begin(new Vector3(1f, 1.4f, 1f), Vector3.right, 0f);
            for (int lap = 0; lap < 3; lap++)
                for (float d = 0f; d <= 3f; d += 0.05f) walk.Step(new Vector3(1f + d, 1.4f, 1f));
            List<Vector2> path = walk.PathForHost().ToList();
            Assert.That(path.Count, Is.InRange(10, 13));
            Assert.AreEqual(Vector2.zero, path[0]);
            (Vector2 min, Vector2 max) = walk.ForHost();
            foreach (Vector2 p in path)
            {
                Assert.AreEqual(0f, p.x, 0.001f);
                Assert.That(p.y, Is.InRange(-3.01f, 0f), "into the room is -Z for the PC");
                Assert.That(p.y, Is.InRange(min.y, max.y));
            }
            for (int i = 0; i < 40000; i++) walk.Step(new Vector3(i % 200 * 0.3f, 1.4f, i / 200 * 0.3f));
            Assert.AreEqual(RoomWalk.MostSteps, walk.Path.Count);
            walk.Begin(Vector3.zero, Vector3.forward, 0f);
            Assert.AreEqual(1, walk.Path.Count);
        }

        [Test]
        public void ObjectsFanOutIntoTheRoom()
        {
            for (int n = 0; n < 12; n++) Assert.Greater(Vector3.Dot(HauntMonsters.Fan(new Vector3(3f, 1f, 0f), n), Vector3.right), 0.1f, n.ToString());
        }

        [Test]
        public void TheClipboardLiesOnARealTable()
        {
            var scan = new RoomScan { hasFloor = true };
            scan.walls.AddRange(Room(2f));
            Assert.IsFalse(TutorialRoom.TryTable(scan, Eye, out _));
            scan.tables.Add(new Vector3(0f, 0.8f, 2.6f));   // next door
            scan.tables.Add(new Vector3(0.2f, 0.8f, 0f));   // the player leans on it
            Assert.IsFalse(TutorialRoom.TryTable(scan, Eye, out _));
            scan.tables.Add(new Vector3(-1.4f, 0.75f, 0f));
            Assert.IsTrue(TutorialRoom.TryTable(scan, Eye, out Vector3 table));
            Assert.AreEqual(-1.4f, table.x);
        }

        [Test]
        public void TheRoomStaysLevelWhateverTheAnchorSays()
        {
            Assert.IsTrue(RoomLocationTracker.TryLevel(new Vector3(1f, -1.4f, 2f), Quaternion.Euler(4f, 30f, -3f), out Matrix4x4 room));
            Assert.AreEqual(-1.4f, room.MultiplyPoint3x4(new Vector3(0f, 0f, 6f)).y, 0.0001f);
            Assert.Less(Vector3.Angle(Quaternion.Euler(0f, 30f, 0f) * Vector3.forward, room.MultiplyVector(Vector3.forward)), 1f);
            Assert.IsFalse(RoomLocationTracker.TryLevel(Vector3.zero, Quaternion.Euler(90f, 0f, 0f), out _));
        }
    }
}
