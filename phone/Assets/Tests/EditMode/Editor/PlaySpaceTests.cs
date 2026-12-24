using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class PlaySpaceTests
    {
        private static readonly Vector3 Eye = new Vector3(0f, 1.5f, 0f);
        private static readonly Vector3[] Nobody = new Vector3[0];

        [SetUp]
        public void Room()
        {
            string json = @"{""frameId"":""f1"",""enemies"":[{""x"":0,""z"":-3,""nx"":0,""nz"":1,""on"":""floor""},{""x"":2,""z"":-2,""nx"":-1,""nz"":0,""on"":""edge""}],
                ""items"":[{""x"":-1.5,""z"":-2,""nx"":1,""nz"":0,""on"":""wall""},{""x"":1.5,""z"":-1,""nx"":-1,""nz"":0,""on"":""floor""}],
                ""pacing"":{""safeRadius"":1.2,""speed"":1.4,""graceFront"":2.5,""graceRear"":3.5,""viewHalfAngle"":35}}";
            Assert.IsFalse(PlaySpace.Read(json, "another room"));
            Assert.IsTrue(PlaySpace.Read(json, "f1"));
            Assert.IsFalse(PlaySpace.On, "not before the room is found");
            PlaySpace.Follow((Vector3 p, out Vector3 world) => { world = new Vector3(p.x, p.y, -p.z); return true; });
            Assert.IsTrue(PlaySpace.On);
        }

        [TearDown]
        public void Leave() { PlaySpace.Clear(); }

        [Test]
        public void AMonsterGoesWhereItIsSeenWhole()
        {
            Vector3 node = new Vector3(0f, 0f, 1f);   // the player almost stands on it
            Vector3 at = PlaySpace.Choose(node, null, Eye, 2.1f, Nobody);
            Assert.AreEqual(new Vector3(0f, 0f, 3f), at);
            Vector3 second = PlaySpace.Choose(node, null, Eye, 2.1f, new[] { at });
            Assert.Greater(Vector3.Distance(at, second), 1f, "not in the other one");
            // Far enough away it stands at its own place.
            Assert.AreEqual(new Vector3(0f, 0f, 4f), PlaySpace.Choose(new Vector3(0f, 0f, 4f), null, Eye, 2.1f, Nobody));
        }

        [Test]
        public void ItDoesNotHopAboutForAFewCentimetres()
        {
            Vector3 node = new Vector3(0f, 0f, 1.6f), now = PlaySpace.Choose(node, null, Eye, 2.1f, Nobody);
            for (float x = 0f; x <= 0.2f; x += 0.02f) Assert.AreEqual(now, PlaySpace.Choose(node, now, Eye + Vector3.right * x, 2.1f, Nobody));
            // Walked into, it does go.
            Vector3 close = PlaySpace.Choose(node, now, new Vector3(now.x, 1.5f, now.z - 0.5f), 2.1f, Nobody);
            Assert.Greater(Vector3.Distance(now, close), 0.5f);
        }

        [TestCase(1.5f)]
        [TestCase(4f)]
        [TestCase(9f)]
        public void ThereIsTimeToReact(float far)
        {
            Vector3 front = new Vector3(0f, 0f, far);
            Assert.GreaterOrEqual(far / PlaySpace.Pace(Eye, Vector3.forward, front, Vector3.zero), 2.5f - 0.001f);
            Assert.GreaterOrEqual(far / PlaySpace.Pace(Eye, Vector3.back, front, Vector3.zero), 3.5f - 0.001f);
            Assert.AreEqual(1.4f, PlaySpace.Pace(Eye, Vector3.forward, front, front * 2f), "going away it may hurry");
        }

        [Test]
        public void EveryCabinetHasItsOwnPlace()
        {
            object a = new object(), b = new object(), c = new object();
            PlaySpot one = PlaySpace.TakeItem(new Vector3(-1f, 0f, 2f), a);
            Assert.AreEqual(-1.5f, one.at.x, 0.001f);
            Assert.AreEqual(Vector3.right, one.inward);
            Assert.AreSame(one, PlaySpace.TakeItem(new Vector3(-1f, 0f, 2f), a));
            Assert.IsNull(PlaySpace.TakeItem(new Vector3(-1f, 0f, 2f), b, 1f), "a thing of the rules stays near its place");
            Assert.AreEqual(1.5f, PlaySpace.TakeItem(new Vector3(-1f, 0f, 2f), b).at.x, 0.001f);
            Assert.IsNull(PlaySpace.TakeItem(Vector3.zero, c));
        }

        [Test]
        public void ACabinetNeverStandsInTheMiddleOfTheWay()
        {
            WallMounts.Room = null;
            var thing = new GameObject("box").AddComponent<ThingBody>();
            try
            {
                thing.Loot = true;
                thing.Hang(new Vector3(-0.5f, 0f, 2f), new Vector3(-0.5f, 0f, 2f));
                Vector3 at = thing.Cabinet.transform.position;
                Assert.AreEqual(-1.5f + 0.32f, at.x, 0.001f, "its back against the wall");
                Assert.Less(Vector3.Angle(Vector3.right, thing.Cabinet.transform.forward), 1f);
            }
            finally { Object.DestroyImmediate(thing.gameObject); }
        }

        [Test]
        public void MonstersKeepTheirDistanceInTheRoom()
        {
            MonsterBody.Walls = null;
            var owner = new GameObject("m");
            try
            {
                MonsterBody body = MonsterBody.Ensure(owner, "moult");
                Assert.IsNotNull(body);
                Vector3 node = new Vector3(0f, 0f, 0.4f);
                body.Haunt(node, Eye, Vector3.forward);
                Assert.GreaterOrEqual(new Vector2(body.Feet.x, body.Feet.z).magnitude, PlaySpace.Comfort(body.Height));
                for (int i = 0; i < 5; i++)
                {
                    Vector3 eye = new Vector3(0f, 1.5f, i * 0.6f);
                    body.Haunt(node, eye, Vector3.forward);
                    Assert.GreaterOrEqual(Vector3.Distance(new Vector3(eye.x, 0f, eye.z), body.Feet), PlaySpace.SafeRadius - 0.001f);
                }
            }
            finally { Object.DestroyImmediate(owner); }
        }

        [Test]
        public void ThePcHearsWhatTheCameraSaw()
        {
            var walk = new RoomWalk();
            walk.Begin(new Vector3(1f, 1.4f, 1f), Vector3.right, 0f);   // into the room = world +X
            var seen = new RoomScan { hasFloor = true, ceiling = 2.4f };
            var floor = new List<Vector3>();
            for (int i = 0; i < 200; i++) floor.Add(new Vector3(3f + Mathf.Cos(i * 0.0314f) * 2f, 0f, 1f + Mathf.Sin(i * 0.0314f) * 2f));
            seen.floors.Add(floor.ToArray());
            seen.tops.Add(new[] { new Vector3(3f, 0.7f, 1f), new Vector3(4f, 0.7f, 1f), new Vector3(4f, 0.7f, 2f) });
            seen.walls.Add(new WallPanel { a = new Vector3(1f, 1f, -1f), b = new Vector3(5f, 1f, -1f) });
            seen.walls.Add(new WallPanel { a = Vector3.zero, b = Vector3.right, fresh = true });
            seen.features.Add(new RoomFeature { kind = FeatureKind.Window, centre = new Vector3(3f, 1.5f, -1f), inward = Vector3.forward, width = 1.1f, height = 1f, hits = 3 });
            JObject space = walk.SpaceForHost(seen, false);
            Assert.That(((JArray)space["floors"][0]).Count, Is.InRange(40, 64));
            Assert.AreEqual(1, ((JArray)space["walls"]).Count, "a wall just seen may be a mistake");
            float[] wall = space["walls"][0].ToObject<float[]>();
            Assert.AreEqual(new[] { 2f, 0f, 2f, -4f }, wall, "right of the door, straight into the room");
            Assert.AreEqual(new[] { 2f, -2f, 1.1f }, space["openings"][0].ToObject<float[]>());
            Assert.AreEqual(new[] { 0f, -2f }, space["tables"][0][0].ToObject<float[]>());
            Assert.AreEqual(2.4f, (float)space["ceiling"], 0.001f);
            Assert.IsNull(space["compact"]);
            Assert.IsTrue((bool)walk.SpaceForHost(seen, true)["compact"]);
        }

        [Test]
        public void AnOpenDoorIsNoWall()
        {
            var room = new RoomScan();
            room.walls.Add(new WallPanel { a = new Vector3(-0.4f, 1f, 1f), b = new Vector3(0.4f, 1f, 1f), bottom = 0f, top = 2f, inward = Vector3.back });
            room.walls.Add(new WallPanel { a = new Vector3(-2f, 0.4f, 1.5f), b = new Vector3(2f, 0.4f, 1.5f), bottom = 0f, top = 0.8f, inward = Vector3.back });
            WallMounts.Room = room;
            try
            {
                Assert.IsFalse(WallMounts.TryTake(Vector3.zero, WallCabinet.Half, out _), "a door leaf and a counter");
                room.walls.Add(new WallPanel { a = new Vector3(-2f, 1f, 2f), b = new Vector3(2f, 1f, 2f), bottom = 0f, top = 2.4f, inward = Vector3.back });
                room.walls.RemoveRange(0, 2);
                Assert.IsTrue(WallMounts.TryTake(Vector3.zero, WallCabinet.Half, out WallMount mount));
                WallMounts.Release(mount);
            }
            finally { WallMounts.Room = null; }
        }
    }
}
