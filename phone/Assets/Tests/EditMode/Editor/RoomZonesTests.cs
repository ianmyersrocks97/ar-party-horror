using System.Reflection;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Tests
{
    public sealed class RoomZonesTests
    {
        static Vector3 P(float z, float x = 0f) => new Vector3(x, 1.4f, z);

        [Test]
        public void OnlyMarkedDoorsSwitchWithADeadBandInBothDirections()
        {
            var zones = new RoomZones();
            var scan = new RoomScan();
            scan.doors.Add(new Doorway { centre = P(0), into = Vector3.back, width = .9f });
            zones.Tick(scan, P(-.3f));
            zones.Tick(scan, P(.5f));
            Assert.AreEqual(0, zones.Current);
            Assert.IsTrue(zones.AddDoor(scan, P(-.18f), Vector3.forward));
            Assert.IsFalse(zones.AddDoor(scan, P(.05f), Vector3.back));
            scan.Clear();
            zones.Tick(scan, P(.1f));
            Assert.AreEqual(0, zones.Current);
            zones.Tick(scan, P(.24f));
            Assert.AreEqual(1, zones.Current);
            zones.Tick(scan, P(-.1f));
            Assert.AreEqual(1, zones.Current);
            zones.Tick(scan, P(-.24f));
            Assert.AreEqual(0, zones.Current);
            Assert.AreEqual(1, zones.At(P(.1f)), "prop side ignores camera jitter");
            Assert.AreEqual(0, zones.At(P(-.1f)));
        }

        [Test]
        public void CrossingTheWallOrJumpingAcrossATrackingGapDoesNotMoveThePlayer()
        {
            var zones = new RoomZones();
            zones.AddDoor(null, P(0), Vector3.forward);
            zones.Tick(null, P(-.5f));
            zones.Tick(null, P(-.5f, 1f));
            zones.Tick(null, P(.5f, 1f));
            Assert.AreEqual(0, zones.Current);
            zones.Tick(null, P(-1f));
            zones.Tick(null, P(1f));
            Assert.AreEqual(0, zones.Current);
            zones.SetCurrentRoom(1);
            zones.Tick(null, P(1.2f));
            Assert.AreEqual(1, zones.Current);
            zones.SetCurrentRoom(10);
            Assert.AreEqual(1, zones.Current);
        }

        [Test]
        public void DraftMapsAreIndependentAndRevisitNestedAndNeighbouringRooms()
        {
            var draft = new RoomZones();
            draft.AddDoor(null, P(0), Vector3.forward);
            draft.Tick(null, P(.8f));
            draft.AddDoor(null, P(.8f, .8f), Vector3.right);
            draft.Tick(null, P(.8f, 1.3f));
            var zones = new RoomZones();
            zones.CopyFrom(draft);
            draft.Reset();
            Assert.AreEqual(2, zones.Current);
            Assert.AreEqual(2, zones.At(P(.8f, 1.5f)));
            Assert.AreEqual(1, zones.At(P(.8f)));
            Assert.AreEqual(0, zones.At(P(-1f, 1.5f)));
            zones.Tick(null, P(.8f));
            Assert.AreEqual(1, zones.Current);
            zones.Tick(null, P(-.35f));
            Assert.AreEqual(0, zones.Current);
            zones.AddDoor(null, P(0, -2f), Vector3.forward);
            zones.Tick(null, P(.4f, -2f));
            Assert.AreEqual(3, zones.Current);
            Assert.AreEqual(3, zones.At(P(.4f, -2f)));
            Assert.AreEqual(1, zones.At(P(.4f)));
            zones.Undo();
            Assert.AreEqual(0, zones.Current);
            Assert.AreEqual(3, zones.Count);
            zones.Reset();
            Assert.AreEqual(1, zones.Count);
            Assert.AreEqual(0, zones.At(P(.8f, 1.5f)));
        }

        [Test]
        public void ASecondDoorOffTheHallwayCanFaceBackIntoTheHouse()
        {
            var zones = new RoomZones();
            zones.AddDoor(null, P(0), Vector3.forward);
            zones.Tick(null, P(.6f));
            zones.AddDoor(null, P(0, 2f), Vector3.back);
            zones.Tick(null, P(-.4f, 2f));
            Assert.AreEqual(2, zones.Current);
            Assert.AreEqual(2, zones.At(P(-1f, 2f)));
            Assert.AreEqual(1, zones.At(P(.5f, 2f)));
            Assert.AreEqual(0, zones.At(P(-1f)));
        }

        [Test]
        public void PortalCountIsBoundedAndADegenerateDirectionIsRejected()
        {
            var zones = new RoomZones();
            Assert.IsFalse(zones.AddDoor(null, P(0), Vector3.up));
            for (int i = 1; i < RoomZones.MaxRooms; i++)
                Assert.IsTrue(zones.AddDoor(null, P(0, i), Vector3.forward));
            Assert.IsFalse(zones.AddDoor(null, P(0, 15f), Vector3.forward));
            Assert.AreEqual(RoomZones.MaxRooms, zones.Count);
        }

        [Test]
        public void WalkingSheetLetsScannerMarkSwitchAndUndoWithoutChangingTheLiveFrame()
        {
            const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
            var root = new GameObject("Room test");
            var eye = new GameObject("Camera").AddComponent<Camera>();
            try
            {
                var setup = root.AddComponent<RoomSetup>();
                var tracker = root.AddComponent<RoomLocationTracker>();
                setup.Bind(root.AddComponent<MinotaurClient>(), tracker, root.AddComponent<RoomLocationPoseSource>(), null, null, null);
                var provider = new SimulatedRoomProvider { Camera = eye, Tracking = true };
                typeof(RoomSetup).GetField("provider", flags).SetValue(setup, provider);
                void Call(string name, params object[] args) => typeof(RoomSetup).GetMethod(name, flags).Invoke(setup, args);
                Button ButtonNamed(string name) => (Button)typeof(RoomSetup).GetField(name, flags).GetValue(setup);
                Call("Begin", false);
                Call("Advance");
                var add = ButtonNamed("addDoor");
                Assert.IsFalse(add.transform.parent.gameObject.activeSelf);
                Call("Go");
                Call("Advance");
                Assert.IsTrue(add.interactable);
                add.onClick.Invoke();
                eye.transform.position = P(.45f);
                Call("Advance");
                var cycle = ButtonNamed("nextZone");
                Assert.AreEqual("ROOM 1", cycle.GetComponentInChildren<Text>(true).text);
                cycle.onClick.Invoke();
                Call("Advance");
                Assert.AreEqual("TV ROOM", cycle.GetComponentInChildren<Text>(true).text);
                ButtonNamed("undoDoor").onClick.Invoke();
                Call("Advance");
                Assert.IsFalse(cycle.interactable);
                Assert.AreEqual(1, tracker.Zones.Count);
                provider.Tracking = false;
                Call("Advance");
                Assert.IsFalse(add.interactable);
                Call("TurnOff");
            }
            finally
            {
                Object.DestroyImmediate(root);
                Object.DestroyImmediate(eye.gameObject);
            }
        }
    }
}
