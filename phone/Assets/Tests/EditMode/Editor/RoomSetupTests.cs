using System.Reflection;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Tests
{
    public sealed class RoomSetupTests
    {
        private const BindingFlags Hidden = BindingFlags.Instance | BindingFlags.NonPublic;

        [Test]
        public void TheWalkedFloorReachesThePcInItsOwnFrame()
        {
            var walk = new RoomWalk();
            Vector3 door = new Vector3(3f, 1.5f, -2f);
            walk.Begin(door, Vector3.right, 0.1f);          // into the room = world +X, so the player's right = world -Z
            walk.Step(door + new Vector3(4f, 0f, 0f));      // four metres in
            walk.Step(door + new Vector3(2f, 0f, -1.5f));   // and a metre and a half to the right
            (Vector2 min, Vector2 max) = walk.ForHost();
            Assert.AreEqual(-0.4f, min.x, 0.001f);
            Assert.AreEqual(1.9f, max.x, 0.001f);
            Assert.AreEqual(-4.4f, min.y, 0.001f);
            Assert.AreEqual(0.4f, max.y, 0.001f);
            // The PC's far wall is where the player really stood.
            Vector3 far = walk.ArFromRoom.MultiplyPoint3x4(CoordinateFrameMath.RoomRhPointToUnityLh(new Vector3(0f, 0f, -4f)));
            Assert.Less(Vector3.Distance(new Vector3(7f, 0.1f, -2f), far), 0.001f);
            walk.Floor(0f);
            Assert.AreEqual(0f, walk.ArFromRoom.MultiplyPoint3x4(Vector3.zero).y, 0.001f);
        }

        [TestCase(20f)]
        [TestCase(89.9f)]
        [TestCase(-89.9f)]
        public void AheadIsAlongTheFloorHoweverThePhoneIsHeld(float pitch)
        {
            var eye = new GameObject("eye").transform;
            eye.rotation = Quaternion.Euler(pitch, 90f, 0f);
            Assert.Less(Vector3.Angle(Vector3.right, RoomWalk.Ahead(eye)), 1f);
            Object.DestroyImmediate(eye.gameObject);
        }

        [Test]
        public void ScanCanBeFinishedAtOnceAndAFailureCanBeTriedAgain()
        {
            var root = new GameObject("root");
            var eye = new GameObject("eye").AddComponent<Camera>();
            var setup = root.AddComponent<RoomSetup>();
            var tracker = root.AddComponent<RoomLocationTracker>();
            setup.Bind(root.AddComponent<MinotaurClient>(), tracker, root.AddComponent<RoomLocationPoseSource>(), null, null, null);
            var room = new SimulatedRoomProvider { Camera = eye, Tracking = false };
            typeof(RoomSetup).GetField("provider", Hidden).SetValue(setup, room);
            void Call(string name, params object[] with) => typeof(RoomSetup).GetMethod(name, Hidden).Invoke(setup, with);
            var go = (Button)typeof(RoomSetup).GetField("go", Hidden).GetValue(setup);
            var hint = (Text)typeof(RoomSetup).GetField("hint", Hidden).GetValue(setup);
            string Label() => go.GetComponentInChildren<Text>(true).text;
            try
            {
                Call("Begin", false);
                Call("Advance");
                Assert.IsFalse(go.interactable, "no camera picture yet");
                room.Tracking = true;
                Call("Advance");
                Assert.AreEqual("START", Label());
                Assert.IsTrue(go.interactable);
                Call("Go");
                room.Tracking = false;   // lost in the middle: still finishable
                Call("Advance");
                Assert.AreEqual("FINISH", Label());
                Assert.IsTrue(go.interactable);
                Call("Go");              // not connected: the reason is shown and the walk is kept
                Call("Advance");
                Assert.AreEqual("FINISH", Label());
                Assert.IsTrue(go.interactable);
                StringAssert.Contains("Tap again", hint.text);
                Call("TurnOff");
                Assert.IsFalse(setup.Open);
            }
            finally
            {
                Object.DestroyImmediate(root);
                Object.DestroyImmediate(eye.gameObject);
            }
        }

        [Test]
        public void TheCameraIsMovedByThePhone()
        {
            var root = new GameObject("root");
            var tracker = root.AddComponent<RoomLocationTracker>();
            typeof(RoomLocationTracker).GetMethod("BuildRig", Hidden).Invoke(tracker, null);
            Assert.IsNotNull(((GameObject)typeof(RoomLocationTracker).GetField("rig", Hidden).GetValue(tracker)).GetComponent("ARInputManager"), "nothing starts the motion feed");
            Assert.IsNotNull(tracker.TrackedCamera.GetComponent("TrackedPoseDriver"));
            typeof(RoomLocationTracker).GetField("session", Hidden).SetValue(tracker, null);
            typeof(RoomLocationTracker).GetField("rig", Hidden).SetValue(tracker, null);
            tracker.EndTracking();
            Object.DestroyImmediate(root);
        }

        [Test]
        public void ComingBackToTheAppKeepsTheScanOpen()
        {
            Assert.IsTrue(RoomSetup.MayStay(false, false, "LOBBY", false, 4f), "joining again takes a few seconds");
            Assert.IsFalse(RoomSetup.MayStay(false, false, "LOBBY", false, RoomSetup.AwaySeconds));
            Assert.IsTrue(RoomSetup.MayStay(true, false, "LOBBY", false, 0f));
            Assert.IsFalse(RoomSetup.MayStay(true, false, "PREP", false, 0f), "a new scan is for the lobby");
            Assert.IsTrue(RoomSetup.MayStay(true, false, "R2", true, 0f), "lining up again is not");
            Assert.IsFalse(RoomSetup.MayStay(true, true, "LOBBY", false, 0f));
        }

        [Test]
        public void ACameraThatWasGivenBackDoesNotPauseTheHaunt()
        {
            var root = new GameObject("root");
            var client = root.AddComponent<MinotaurClient>();
            var source = root.AddComponent<RoomLocationPoseSource>();
            source.LocationTracker = root.AddComponent<RoomLocationTracker>();
            typeof(MinotaurClient).GetField("_poseSource", Hidden).SetValue(client, source);
            typeof(MinotaurClient).GetField("_arSeen", Hidden).SetValue(client, true);   // onboarding had run
            Assert.AreEqual(HauntTracking.Tracking, typeof(MinotaurClient).GetMethod("ReadArSession", Hidden).Invoke(client, null));
            Object.DestroyImmediate(root);
        }
    }
}
