#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    /// <summary>A pretend 5 x 4 m room, seen by phones that start with a wrong idea of where it is.</summary>
    [TestFixture]
    public sealed class RoomLayersTests
    {
        private static readonly Matrix4x4 Truth = Room(3f, -1.2f, -2f, 130f);
        private static readonly Vector3 Middle = new Vector3(0f, 1.4f, 2f);

        private static Matrix4x4 Room(float x, float y, float z, float turn) => Matrix4x4.TRS(new Vector3(x, y, z), Quaternion.Euler(0f, turn, 0f), Vector3.one);

        /// <summary>The room from the inside, in the world <paramref name="at"/> puts it in.</summary>
        private static RoomScan See(Matrix4x4 at, bool ends = true, bool things = true, bool floor = true)
        {
            var scan = new RoomScan { hasFloor = floor, floorY = at.m13, clock = 5f };
            void Wall(float ax, float az, float bx, float bz, Vector3 inward) => scan.walls.Add(new WallPanel
            {
                a = at.MultiplyPoint3x4(new Vector3(ax, 1f, az)), b = at.MultiplyPoint3x4(new Vector3(bx, 1f, bz)), top = 2.4f, inward = at.MultiplyVector(inward),
            });
            Wall(-2f, 0f, -2f, 5f, Vector3.right);
            Wall(2f, 0f, 2f, 5f, Vector3.left);
            if (ends) Wall(-2f, 5f, 2f, 5f, Vector3.back);
            if (things)
                scan.features.Add(new RoomFeature { kind = FeatureKind.Window, centre = at.MultiplyPoint3x4(new Vector3(-2f, 1.5f, 3f)), inward = at.MultiplyVector(Vector3.right), width = 1.2f, height = 1f, hits = 3, seen = 4f });
            return scan;
        }

        private static RoomMap Shared(RoomScan seen, Matrix4x4 at)
        {
            var o = new Newtonsoft.Json.Linq.JObject { ["frameId"] = "f", ["marks"] = RoomMap.Of(seen, at.inverse).ToJson() };
            Assert.IsNull(RoomMap.Read(o.ToString(), "another"));
            return RoomMap.Read(o.ToString(), "f");
        }

        private static float Off(Matrix4x4 a, Vector3 room) => Vector3.Distance(a.MultiplyPoint3x4(room), Truth.MultiplyPoint3x4(room));

        private static RoomLayers Start(Matrix4x4 guess, float meters, float degrees, RoomMap map)
        {
            var layers = new RoomLayers();
            layers.Begin(guess, meters, degrees);
            layers.Map = map;
            return layers;
        }

        private static void Run(RoomLayers layers, RoomScan seen, int seconds)
        {
            Vector3 eye = Truth.MultiplyPoint3x4(Middle);
            for (int i = 0; i < seconds; i++) { layers.Carry(eye, 1f); layers.Solve(seen, eye, 1f); }
        }

        [TestCase(0.3f, 0.05f, 0f, 8f)]
        [TestCase(-0.25f, -0.1f, 0.3f, -7f)]
        [TestCase(0.1f, 0f, -0.35f, 5f)]
        public void ATapNextToTheDoorwayIsPutRightByWallsAndWindows(float x, float y, float z, float turn)
        {
            RoomLayers layers = Start(Truth * Room(x, y, z, turn), 0.3f, 8f, Shared(See(Truth), Truth));
            Assert.Greater(Off(layers.ArFromRoom, new Vector3(0f, 0f, 5f)), 0.25f);
            Run(layers, See(Truth), 6);
            foreach (Vector3 p in new[] { Vector3.zero, new Vector3(2f, 0f, 5f), new Vector3(-2f, 0f, 5f) }) Assert.Less(Off(layers.ArFromRoom, p), 0.03f, p.ToString());
            StringAssert.Contains("wall x3", layers.Holding);
            StringAssert.Contains("window", layers.Holding);
            StringAssert.Contains("floor", layers.Holding);
        }

        [Test]
        public void ACorridorDoesNotInventWhereAlongItYouAre()
        {
            RoomScan seen = See(Truth, ends: false, things: false);
            RoomLayers layers = Start(Truth * Room(0.2f, 0f, 0.2f, 0f), 0.3f, 8f, Shared(seen, Truth));
            Run(layers, seen, 60);
            Vector3 left = Truth.inverse.MultiplyPoint3x4(layers.ArFromRoom.MultiplyPoint3x4(Vector3.zero));
            Assert.Less(Mathf.Abs(left.x), 0.02f, "across it the walls tell");
            Assert.AreEqual(0.2f, left.z, 0.03f, "along it only the first guess does");
            Assert.Greater(layers.UnsureMeters, 0.15f);
        }

        [Test]
        public void AWardrobeThatWasNotThereDoesNotPullTheRoom()
        {
            RoomScan seen = See(Truth);
            seen.walls.Add(new WallPanel   // its front, 25 cm before the right wall
            {
                a = Truth.MultiplyPoint3x4(new Vector3(1.75f, 1f, 1f)), b = Truth.MultiplyPoint3x4(new Vector3(1.75f, 1f, 3f)), top = 2f, inward = Truth.MultiplyVector(Vector3.left),
            });
            RoomLayers layers = Start(Truth, 0.02f, 0.5f, Shared(See(Truth), Truth));
            Run(layers, seen, 30);
            Assert.Less(Off(layers.ArFromRoom, Middle), 0.05f);
        }

        [Test]
        public void AnchorsCarryTheRoomAndKeepWhatTheWallsPutRight()
        {
            Vector3 eye = Truth.MultiplyPoint3x4(Middle);
            RoomLayers layers = Start(Truth * Room(0.2f, 0f, 0.1f, 5f), 0.3f, 8f, Shared(See(Truth), Truth));
            RoomLayers.Tie door = layers.Add(layers.ArFromRoom.GetColumn(3), layers.ArFromRoom.rotation), near = layers.Add(eye, Quaternion.identity), lost = layers.Add(eye + Vector3.right, Quaternion.identity);
            door.seen = near.seen = true;
            Run(layers, See(Truth), 6);
            Assert.Less(Off(layers.ArFromRoom, Middle), 0.03f);
            // ARCore corrects itself: its whole world turns and slides, and no wall is in sight.
            Matrix4x4 slide = Room(0.7f, 0.05f, -0.4f, 12f);
            foreach (RoomLayers.Tie t in new[] { door, near, lost }) { t.arAt = slide.MultiplyPoint3x4(t.arAt); t.arTurn += 12f * Mathf.Deg2Rad; }
            layers.Carry(slide.MultiplyPoint3x4(eye), 0.02f);
            Vector3 Want(Vector3 p) => (slide * Truth).MultiplyPoint3x4(p);
            Assert.Less(Vector3.Distance(layers.ArFromRoom.MultiplyPoint3x4(Vector3.zero), Want(Vector3.zero)), 0.04f);
            // The one that was not seen while the walls corrected the room was corrected with it.
            door.seen = near.seen = false;
            lost.seen = true;
            layers.Carry(slide.MultiplyPoint3x4(eye), 0.02f);
            Assert.Less(Vector3.Distance(layers.ArFromRoom.MultiplyPoint3x4(Middle), Want(Middle)), 0.05f);
            Assert.IsFalse(layers.WantsTie(slide.MultiplyPoint3x4(eye)));
            Assert.IsTrue(layers.WantsTie(slide.MultiplyPoint3x4(eye) + Vector3.forward * 4f));
        }

        [Test]
        public void ACorrectionGlidesInAndIsNeverAJump()
        {
            Vector3 eye = Truth.MultiplyPoint3x4(Middle);
            RoomLayers layers = Start(Truth * Room(0.3f, 0f, 0f, 4f), 0.3f, 8f, Shared(See(Truth), Truth));
            Vector3 before = layers.Shown.MultiplyPoint3x4(Middle);
            Assert.IsTrue(layers.Solve(See(Truth), eye, 1f));
            Assert.Less(Vector3.Distance(before, layers.Shown.MultiplyPoint3x4(Middle)), 0.001f);
            for (int i = 0; i < 200; i++)
            {
                Vector3 last = layers.Shown.MultiplyPoint3x4(Middle);
                layers.Carry(eye, 0.016f);
                Assert.Less(Vector3.Distance(last, layers.Shown.MultiplyPoint3x4(Middle)), 0.03f);
            }
            Assert.Less(Off(layers.Shown, Middle), 0.05f);
        }

        [Test]
        public void AMarkOnAFriendsScreenPutsAPhoneInTheRoom()
        {
            // The friend stands in the room, its screen towards us, a little tilted.
            var lens = new GameObject("lens").transform;
            lens.SetPositionAndRotation(new Vector3(0.5f, 1.4f, 2f), Quaternion.Euler(-10f, 40f, 0f));
            Matrix4x4 inRoom = RoomSetup.MarkOf(lens);
            Object.DestroyImmediate(lens.gameObject);
            Assert.Less(Vector3.Angle(inRoom.GetColumn(1), Quaternion.Euler(-10f, 40f, 0f) * Vector3.back), 0.1f, "it faces away from the friend's camera");
            string json = new Newtonsoft.Json.Linq.JObject
            {
                ["frameId"] = "f", ["at"] = new Newtonsoft.Json.Linq.JArray(inRoom.m03, inRoom.m13, inRoom.m23),
                ["turn"] = new Newtonsoft.Json.Linq.JArray(inRoom.rotation.x, inRoom.rotation.y, inRoom.rotation.z, inRoom.rotation.w),
            }.ToString();
            Assert.IsFalse(RoomSetup.TryReadMark(json, "g", out _));
            Assert.IsFalse(RoomSetup.TryReadMark("{}", "f", out _));
            Assert.IsTrue(RoomSetup.TryReadMark(json, "f", out Matrix4x4 read));
            Matrix4x4 seen = Truth * read;
            Assert.IsTrue(RoomLayers.TryFromMark(seen, read, out Matrix4x4 found));
            Assert.Less(Off(found, new Vector3(2f, 0f, 5f)), 0.01f);
            Assert.IsFalse(RoomLayers.TryFromMark(Matrix4x4.Rotate(Quaternion.Euler(30f, 0f, 0f)) * seen, read, out _), "two phones must agree on what is up");

            // A phone that lined up in the wrong place entirely: one look is not enough, three are.
            RoomLayers layers = Start(Truth * Room(1.5f, 0f, 1f, 60f), 0.02f, 0.5f, new RoomMap());
            Vector3 eye = Truth.MultiplyPoint3x4(Middle);
            for (int i = 0; i < 3; i++)
            {
                Assert.Greater(Off(layers.ArFromRoom, Middle), 0.5f);
                layers.SeeMark(seen, read);
                layers.Solve(null, eye, 1f);
            }
            Assert.Less(Off(layers.ArFromRoom, Middle), 0.05f);
            StringAssert.Contains("friend's mark", layers.Holding);
        }
    }
}
#endif
