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
                Call("Update");
                var manual = (Button)Field("alignTv").GetValue(setup);
                Assert.True(manual.gameObject.activeInHierarchy);
                manual.onClick.Invoke();
                Call("Update");
                Assert.True(((GameObject)Field("guidePage").GetValue(setup)).activeInHierarchy);
                Assert.False(((GameObject)Field("sheet").GetValue(setup)).activeSelf);
                Assert.False(((Button)Field("confirmGuide").GetValue(setup)).interactable, "No camera");
                ((Button)Field("backGuide").GetValue(setup)).onClick.Invoke();
                Call("Update");
                Assert.True(manual.gameObject.activeInHierarchy);
                manual.onClick.Invoke();
                Assert.AreSame(package, poses.ActivePackage);
                Assert.AreEqual("room", tracker.LocalFrame);
                view.phase = "R1";
                Call("Update");
                Assert.False(setup.Open, "PREP recovery must yield to the round");
                Assert.False(((GameObject)Field("guidePage").GetValue(setup)).activeSelf);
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

        [TestCase(0f, 0f)]
        [TestCase(52f, .07f)]
        public void ManualCornersMatchThePhysicalCrow(float yaw, float lensShift)
        {
            var root = new GameObject("AR preview");
            try
            {
                var camera = root.AddComponent<Camera>();
                camera.transform.SetPositionAndRotation(new Vector3(1, 1.3f, -2), Quaternion.Euler(0, yaw, 0));
                var projection = Matrix4x4.Perspective(72f, .4455f, .05f, 30);
                projection.m02 = lensShift;
                camera.projectionMatrix = projection;
                var guide = new CrowGuide();
                Assert.True(guide.Project(camera, out var pose));
                Assert.True(TvSightings.Upright(pose));
                Vector3 center = pose.GetColumn(3);
                Assert.Greater(Vector3.Dot((camera.transform.position - center).normalized, pose.GetColumn(1)), .999f);
                var plane = new Plane(pose.GetColumn(1), center);
                Vector3 Hit(int i)
                {
                    Ray ray = camera.ViewportPointToRay(guide.Corners[i]);
                    Assert.True(plane.Raycast(ray, out float t));
                    return ray.GetPoint(t);
                }
                Assert.AreEqual(.22f, Vector3.Distance(Hit(0), Hit(1)), .0001f);
                Assert.AreEqual(.22f, Vector3.Distance(Hit(0), Hit(2)), .0001f);
                Assert.Less(Vector3.Distance(center, (Hit(0) + Hit(3)) * .5f), .0001f);
                Assert.True(RoomLayers.TryFromMark(pose, At(0), out var room));
                Assert.True(TvSightings.Agrees(pose, room * At(0)));
                camera.transform.rotation = Quaternion.Euler(25, yaw, 0);
                Assert.False(guide.Project(camera, out _));
                camera.transform.rotation = Quaternion.Euler(0, yaw, 35);
                Assert.False(guide.Project(camera, out _));
            }
            finally { Object.DestroyImmediate(root); }
        }

        [Test]
        public void ManualHoldRequiresFreshFramesAndResetsOnMotionAndCancel()
        {
            var guide = new CrowGuide();
            Assert.False(guide.Steady(At(0), 1, 0));
            Assert.False(guide.Steady(At(0), 1, .14f));
            Assert.False(guide.Steady(At(0), 2, .21f));
            Assert.True(guide.Steady(At(0), 3, .24f));
            Assert.False(guide.Steady(At(.06f), 3, .24f));
            Assert.False(guide.Steady(At(.06f), 4, .36f));
            Assert.True(guide.Steady(At(.06f), 5, .49f));
            Assert.False(guide.Steady(At(.06f), 5, .8f));
            guide.Clear();
            Assert.False(guide.Steady(At(.06f), 6, .9f));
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
