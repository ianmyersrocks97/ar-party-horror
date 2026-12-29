using System.Reflection;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using UnityEngine.UI;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TvSightingsTests
    {
        static Matrix4x4 At(float x) => Matrix4x4.TRS(new Vector3(x, 1.2f, 2f),
            Quaternion.LookRotation(Vector3.up, Vector3.back), Vector3.one);

        static JObject Display()
        {
            var q = At(0).rotation;
            return new JObject {
                ["frameId"] = "room", ["revision"] = "rev", ["artwork"] = "tv-mark-v1",
                ["widthMeters"] = .22, ["canRegister"] = false,
                ["mark"] = new JObject {
                    ["frameId"] = "room", ["at"] = new JArray(0, 1.2f, 2),
                    ["turn"] = new JArray(q.x, q.y, q.z, q.w)
                }
            };
        }

        static bool Reads(JObject o, bool registering = false) =>
            TvSightings.TryRead(o.ToString(), "room", "rev", registering, out _, out _);

        [TestCase("LOBBY")]
        [TestCase("PREP")]
        public void AimAtCrowCanRegisterWithoutReopeningSetup(string phase)
        {
            Assert.True(RoomSetup.AutoTvAllowed(phase, true, false, false));
            Assert.False(RoomSetup.AutoTvAllowed(phase, false, false, false), "requires a current scan");
            Assert.False(RoomSetup.AutoTvAllowed(phase, true, true, false), "card or lesson owns the camera");
            Assert.False(RoomSetup.AutoTvAllowed(phase, true, false, true), "tracking or host pause");
            var display = Display();
            display["mark"] = null;
            display["phase"] = phase;
            Assert.False(Reads(display, true));
            display["canRegister"] = true;
            Assert.True(Reads(display, true));
        }

        [TestCase("R1")]
        [TestCase("R2")]
        [TestCase("R3")]
        [TestCase("STOPPED")]
        [TestCase("BREATHER_1")]
        [TestCase("BREATHER_2")]
        [TestCase("END")]
        public void PassiveRegistrationDoesNotRunDuringPlay(string phase)
        {
            Assert.False(RoomSetup.AutoTvAllowed(phase, true, false, false));
        }

        [Test]
        public void PrepDoorwayMismatchOffersLocalRealignmentWithoutResettingTheRoom()
        {
            const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
            var root = new GameObject("Guest phone");
            try
            {
                var client = root.AddComponent<MinotaurClient>();
                var tracker = root.AddComponent<RoomLocationTracker>();
                var poses = root.AddComponent<RoomLocationPoseSource>();
                var setup = root.AddComponent<RoomSetup>();
                setup.Bind(client, tracker, poses, null, root.AddComponent<TutorialStateMachine>(), root.AddComponent<PlayerCard>());
                var package = new RoomPackageV2 { frameId = "room", reconstructionBackend = "arcore-tracked-scan" };
                typeof(RoomLocationPoseSource).GetProperty("ActivePackage").SetValue(poses, package);
                typeof(RoomLocationTracker).GetProperty("LocalFrame").SetValue(tracker, package.frameId);
                typeof(RoomLocationTracker).GetProperty("Solo").SetValue(tracker, true);
                typeof(RoomLocationTracker).GetProperty("IsActive").SetValue(tracker, true);
                typeof(MinotaurClient).GetField("_link", flags).SetValue(client, HauntLinkState.Joined);
                var view = new MinotaurView { phase = "PREP", joinGeneration = client.JoinGeneration };
                typeof(MinotaurClient).GetField("_view", flags).SetValue(client, view);
                FieldInfo Field(string name) => typeof(RoomSetup).GetField(name, flags);
                void Call(string name, params object[] args) => typeof(RoomSetup).GetMethod(name, flags).Invoke(setup, args);
                Field("provider").SetValue(setup, new SimulatedRoomProvider());
                Field("nextMap").SetValue(setup, float.MaxValue);
                var button = (Button)Field("launcher").GetValue(setup);
                Call("Update");
                Assert.False(button.gameObject.activeSelf, "No TV in this room");
                Call("CheckRegisteredTv", At(.2f), At(0), "rev");
                StringAssert.Contains("LINE UP AGAIN", (string)Field("tvHint").GetValue(setup));
                Call("Update");
                Assert.True(button.gameObject.activeSelf);
                Assert.AreEqual("LINE UP AGAIN", button.GetComponentInChildren<Text>(true).text);
                Assert.False(setup.Open);
                button.onClick.Invoke();
                Assert.AreEqual("Doorway", Field("step").GetValue(setup).ToString());
                Assert.True((bool)Field("joining").GetValue(setup));
                Assert.AreSame(package, poses.ActivePackage);
                Assert.AreEqual("room", tracker.LocalFrame);
                view.phase = "R1";
                Call("Update");
                Assert.False(setup.Open, "PREP recovery must yield to the round");
                view.phase = "PREP";
                Call("Update");
                button.onClick.Invoke();
                Call("FinishAlignment");
                Assert.IsNull(Field("retryTvFrame").GetValue(setup));
                Assert.IsNull(Field("tvHint").GetValue(setup));
            }
            finally { Object.DestroyImmediate(root); }
        }

        [Test]
        public void ExplicitRealignmentCanReplaceAnExistingDoorwayLock()
        {
            Assert.IsTrue(RoomSetup.TvSetupAllowed(false, true, true));
            Assert.IsTrue(RoomSetup.TvSetupAllowed(false, true, false));
            Assert.IsTrue(RoomSetup.TvSetupAllowed(true, false, true));
            Assert.IsFalse(RoomSetup.TvSetupAllowed(true, false, false));
            Assert.IsFalse(RoomSetup.TvSetupAllowed(false, false, true));
        }

        [Test]
        public void RequiresThreeIndependentFreshUpdates()
        {
            var seen = new TvSightings();
            Assert.IsFalse(seen.Push(At(0), 1, 10, 1f));
            Assert.IsFalse(seen.Push(At(.01f), 1, 11, 1.1f));
            Assert.IsFalse(seen.Push(At(.01f), 2, 10, 1.1f));
            Assert.IsFalse(seen.Push(At(.01f), 2, 11, 1.1f));
            Assert.IsTrue(seen.Push(At(.02f), 3, 12, 1.2f));
            Assert.AreEqual(.01f, seen.Average.m03, .001f);
        }

        [Test]
        public void RejectsStaleShiftingAndHorizontalSights()
        {
            var seen = new TvSightings();
            Assert.IsFalse(seen.Push(At(0), 1, 1, 1f));
            Assert.IsFalse(seen.Push(At(0), 2, 2, 1.1f));
            Assert.IsFalse(seen.Push(At(0), 3, 3, 2f));
            Assert.IsFalse(seen.Push(At(0), 4, 4, 2.1f));
            Assert.IsFalse(seen.Push(At(1), 5, 5, 2.2f));
            Assert.IsFalse(seen.Push(At(1), 6, 6, 2.3f));
            Assert.IsFalse(seen.Push(Matrix4x4.identity, 7, 7, 2.4f));
            Assert.IsFalse(seen.Push(At(1), 8, 8, 2.5f));
        }

        [Test]
        public void VerticalScreenRestoresTheWalkedFloor()
        {
            Assert.IsTrue(TvSightings.TryRead(Display().ToString(), "room", "rev", false, out _, out var placement));
            var truth = Matrix4x4.TRS(new Vector3(2,-1,1), Quaternion.Euler(0,80,0), Vector3.one);
            Assert.IsTrue(RoomLayers.TryFromMark(truth * placement, placement, out var found));
            Assert.Less(Vector3.Distance(found.GetColumn(3), truth.GetColumn(3)), .001f);
            Assert.Less(Quaternion.Angle(found.rotation, truth.rotation), .1f);
        }

        [Test]
        public void NewDisplayOrScanInvalidatesPlacement()
        {
            var o = Display();
            Assert.IsTrue(Reads(o));
            foreach (string field in new[] { "revision", "frameId", "artwork" })
            {
                o = Display();
                o[field] = "changed";
                Assert.IsFalse(Reads(o), field);
            }
            o = Display();
            o["widthMeters"] = .242;
            Assert.IsFalse(Reads(o));
            o = Display();
            o["mark"]["frameId"] = "old";
            Assert.IsFalse(Reads(o));
            o = Display();
            o["mark"]["turn"] = new JArray(0,0,0,1);
            Assert.IsFalse(Reads(o));
            o = Display();
            o["mark"]["at"] = new JArray(0,"NaN",1);
            Assert.IsFalse(Reads(o));
        }

        [Test]
        public void RegistrationNeedsPermissionAndAnEmptySlot()
        {
            var o = Display();
            o["canRegister"] = true;
            Assert.IsFalse(Reads(o, true));
            o["mark"] = JValue.CreateNull();
            Assert.IsTrue(Reads(o, true));
            Assert.IsFalse(Reads(o));
            o["canRegister"] = false;
            Assert.IsFalse(Reads(o, true));
        }
    }
}
