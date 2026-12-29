using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class CabinetSnapTests
    {
        RoomScan previous, scan;
        GameObject root;

        [SetUp]
        public void Start()
        {
            previous = WallMounts.Room;
            scan = WallMounts.Room = new RoomScan { hasFloor = true };
            root = new GameObject("Cabinet snap test");
        }

        [TearDown]
        public void End()
        {
            Object.DestroyImmediate(root);
            WallMounts.Room = previous;
            PlaySpace.Clear();
        }

        static WallPanel Panel(Vector3 p, Vector3 face, bool fresh = false)
        {
            Vector3 side = Vector3.Cross(Vector3.up, face) * 2f;
            return new WallPanel { a = p - side, b = p + side, inward = face, top = 2.4f, fresh = fresh };
        }

        static Vector3[] Patch(Vector3 centre, float r)
        {
            Vector3 x = Vector3.right * r, z = Vector3.forward * r;
            return new[] { centre - x - z, centre + x - z, centre + x + z, centre - x + z };
        }

        [TestCase(0f)]
        [TestCase(45f)]
        [TestCase(90f)]
        [TestCase(-137f)]
        public void BackClearsWallAndFeetStayOnLocalFloor(float yaw)
        {
            Vector3 face = Quaternion.Euler(0, yaw, 0) * Vector3.forward;
            Vector3 origin = new Vector3(3f, 0f, 4f);
            scan.walls.Add(Panel(origin, face));
            scan.floors.Add(Patch(origin + Vector3.up * .09f, 2f));
            scan.floors.Add(Patch(origin + Vector3.one * 10, 1f));
            scan.floors.Add(Patch(origin + Vector3.up * .7f, 2f));
            Vector3 position = origin + face * .23f;
            Vector3 forward = Quaternion.Euler(0, 10, 0) * face + Vector3.up * .15f;
            Assert.True(WallMounts.TryStand(origin + face, ref position, ref forward));
            var cabinet = WallCabinet.Make(root.transform, null);
            cabinet.Hang(null, position, forward);
            Assert.That(Vector3.Dot(cabinet.transform.forward, face), Is.GreaterThan(.9999f));
            var body = cabinet.transform.Find("Body").GetComponent<MeshFilter>().sharedMesh;
            var legs = cabinet.transform.Find("Foot").GetComponent<MeshFilter>().sharedMesh;
            float back = float.MaxValue, low = float.MaxValue;
            foreach (var v in body.vertices)
                back = Mathf.Min(back, Vector3.Dot(cabinet.transform.TransformPoint(v) - origin, face));
            foreach (var v in legs.vertices)
                low = Mathf.Min(low, cabinet.transform.TransformPoint(v).y);
            Assert.That(back, Is.EqualTo(.02f).Within(.0001f));
            Assert.That(low, Is.EqualTo(.09f).Within(.0001f));
        }

        [Test]
        public void RemoteOrPartialFloorAndFreshWallDoNotPullTheBox()
        {
            scan.walls.Add(Panel(Vector3.zero, Vector3.forward, true));
            var p = new Vector3(0, .34f, .47f);
            var face = Vector3.forward;
            scan.floors.Add(Patch(p - Vector3.up * .34f, .06f));
            scan.floors.Add(Patch(Vector3.right * 7, 1f));
            Assert.True(WallMounts.TryStand(Vector3.forward, ref p, ref face));
            Assert.That(p, Is.EqualTo(new Vector3(0, .34f, .47f)));
        }

        [Test]
        public void ASecondCabinetFindsAnotherSpotWithoutCrossingTheWall()
        {
            scan.walls.Add(Panel(Vector3.zero, Vector3.forward));
            var point = Vector3.forward * .3f;
            var face = Vector3.forward;
            Assert.True(WallMounts.TryStand(Vector3.forward, ref point, ref face));
            var cabinet = WallCabinet.Make(root.transform, null);
            cabinet.Hang(null, point, face);
            Vector3 again = point;
            Assert.True(WallMounts.TryStand(Vector3.forward, ref again, ref face, cabinet));
            Assert.That(again.z, Is.EqualTo(.32f).Within(.0001f));
            Assert.That(again.x, Is.EqualTo(0).Within(.0001f));
            Assert.True(WallMounts.TryStand(Vector3.forward, ref again, ref face));
            Assert.That(Mathf.Abs(again.x), Is.GreaterThan(.7f));
            Assert.That(again.z, Is.EqualTo(.32f).Within(.0001f));
            var behind = Vector3.back;
            Assert.False(WallMounts.TryStand(Vector3.forward, ref behind, ref face));
        }

        [Test]
        public void NoStandInsideFurnitureAndNoPromptThroughAnotherCabinet()
        {
            var surface = new[] { new Vector3(-2, .9f, -2), new Vector3(2, .9f, -2),
                new Vector3(2, .9f, 2), new Vector3(-2, .9f, 2) };
            var point = Vector3.zero;
            var face = Vector3.back;
            scan.tops.Add(surface);
            Assert.False(WallMounts.TryStand(point, ref point, ref face));
            scan.tops.Clear();
            scan.lowObstacles.Add(surface);
            Assert.False(WallMounts.TryStand(point, ref point, ref face));
            var near = WallCabinet.Make(root.transform, null);
            var far = WallCabinet.Make(root.transform, null);
            near.Hang(null, Vector3.forward, face);
            far.Hang(null, Vector3.forward * 2, face);
            var eye = Vector3.up * 1.3f;
            Assert.True(far.BehindCabinet(eye));
            Assert.False(near.BehindCabinet(eye));
            Assert.False(far.BehindCabinet(eye + Vector3.right * 2));
        }

        [Test]
        public void HostFloorSpotsKeepTheirLegsWhenARealWallSettles()
        {
            scan.walls.Add(Panel(Vector3.zero, Vector3.forward));
            var spot = new PlaySpot { room = Vector3.forward * .18f, roomInward = Vector3.forward };
            PlaySpace.Items.Add(spot);
            PlaySpace.Follow((Vector3 room, out Vector3 world) => { world = room; return true; });
            var thing = root.AddComponent<ThingBody>();
            thing.Hang(spot.at, spot.at);
            Assert.True(thing.SpaceAvailable);
            Assert.IsNull(thing.Cabinet.Mount);
            Assert.True(thing.Cabinet.transform.Find("Foot").gameObject.activeSelf);
            Assert.That(thing.Cabinet.transform.position.z, Is.EqualTo(.32f).Within(.0001f));
        }
    }
}
