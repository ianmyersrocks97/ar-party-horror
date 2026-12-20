using System.Collections;
using System.Reflection;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;

namespace ARPartyHorror.Tests
{
    public sealed class PairCameraOwnershipTests
    {
        [TestCase(true, false, ARSessionState.None, true)]
        [TestCase(false, true, ARSessionState.None, true)]
        [TestCase(false, false, ARSessionState.SessionInitializing, true)]
        [TestCase(false, false, ARSessionState.SessionTracking, true)]
        [TestCase(false, false, ARSessionState.None, false)]
        public void CameraOwnershipIncludesTrackerStartupAndPendingResume(
            bool active, bool pending, ARSessionState state, bool blocked)
        {
            Assert.That(P3JoinFallbackController.TrackingOwnsCamera(active, pending, state), Is.EqualTo(blocked));
        }
    }

    public sealed class JoinedRoomPairTests
    {
        const BindingFlags InstancePrivate = BindingFlags.Instance | BindingFlags.NonPublic;
        const string Pc = "http://192.168.1.20:3000";
        const string PairLink = Pc + "/join?origin=https%3A%2F%2Ftracking.example&setId=set-a&jobId=job-a&capability=test-capability";
        GameObject root;
        EventSystem originalEventSystem;
        MinotaurClient client;
        P3JoinFallbackController controller;

        [SetUp]
        public void SetUp()
        {
            originalEventSystem = Object.FindObjectOfType<EventSystem>();
            root = new GameObject("Joined Room Pair Test");
            client = root.AddComponent<MinotaurClient>();
            controller = root.AddComponent<P3JoinFallbackController>();
            Set(client, "_baseUrl", Pc);
            Set(client, "_roomId", "room-a");
            Set(client, "_joinGeneration", 7);
            controller.Bind(client, null);
        }

        [TearDown]
        public void TearDown()
        {
            Object.DestroyImmediate(root);
            if (originalEventSystem == null)
            {
                var generated = Object.FindObjectOfType<EventSystem>();
                if (generated != null) Object.DestroyImmediate(generated.gameObject);
            }
        }

        [Test]
        public void DiscoveryLeavesManualConnectAvailableAndJoiningClosesTheManualPanel()
        {
            Invoke(controller, "OnServerFound", new HauntServerInfo());
            Invoke(controller, "Update");
            var launcher = Get<Button>(controller, "_launcher");
            Assert.That(launcher.gameObject.activeSelf, Is.True);
            launcher.onClick.Invoke();
            Assert.That(controller.IsVisible, Is.True);

            Invoke(client, "SetLink", HauntLinkState.Joined);
            Assert.That(controller.IsVisible, Is.False);
            Assert.That(launcher.gameObject.activeSelf, Is.False);

            Snapshot("LOBBY", 7);
            Assert.That(launcher.gameObject.activeSelf, Is.True);
            launcher.onClick.Invoke();
            Assert.That(controller.IsVisible, Is.True);

            Invoke(client, "SetLink", HauntLinkState.Disconnected);
            Assert.That(controller.IsVisible, Is.False);
            Assert.That(launcher.GetComponentInChildren<Text>().text, Is.EqualTo("MANUAL CONNECT"));
        }

        [TestCase("PREP", 7, false)]
        [TestCase("R1", 7, false)]
        [TestCase("BREATHER_1", 7, false)]
        [TestCase("LOBBY", 6, false)]
        [TestCase("LOBBY", 7, true)]
        public void PairRequiresCurrentLobbySnapshot(string phase, int generation, bool allowed)
        {
            Join(phase, generation);
            controller.Show();
            Assert.That(controller.IsVisible, Is.EqualTo(allowed));
            Assert.That(controller.Submit(PairLink), Is.EqualTo(allowed));
        }

        [Test]
        public void RepairUsesExplicitPairingEventAndKeepsJoinedSeat()
        {
            Join();
            int connections = 0;
            var jobs = new System.Collections.Generic.List<string>();
            controller.ConnectRequested += _ => connections++;
            controller.PairingRequested += (origin, setId, jobId, capability) =>
            {
                Assert.That(origin, Is.EqualTo("https://tracking.example"));
                Assert.That(setId, Is.EqualTo("set-a"));
                Assert.That(capability, Is.EqualTo("test-capability"));
                jobs.Add(jobId);
            };

            controller.Show();
            Assert.That(controller.Submit(PairLink), Is.True);
            Assert.That(controller.IsVisible, Is.False);
            controller.Show();
            Assert.That(controller.Submit(PairLink.Replace("job-a", "job-b")), Is.True);

            Assert.That(jobs, Is.EqualTo(new[] { "job-a", "job-b" }));
            Assert.That(connections, Is.Zero);
            Assert.That(client.Link, Is.EqualTo(HauntLinkState.Joined));
            Assert.That(client.RoomId, Is.EqualTo("room-a"));
            Assert.That(client.JoinGeneration, Is.EqualTo(7));
            Assert.That(controller.LastTarget.Capability, Is.Null);
        }

        [Test]
        public void JoinedPanelRejectsPlainAddressesAndPairingLinksForAnotherPc()
        {
            Join();
            controller.Show();
            controller.ConnectRequested += _ => Assert.Fail("Unexpected connection");
            controller.PairingRequested += (_, __, ___, ____) => Assert.Fail("Unexpected pairing");
            Assert.That(controller.Submit(Pc), Is.False);
            Assert.That(controller.Submit(PairLink.Replace(Pc, "http://192.168.1.21:3000")), Is.False);
            Assert.That(controller.IsVisible, Is.True);
        }

        [TestCase("close")]
        [TestCase("leave")]
        [TestCase("phase")]
        [TestCase("generation")]
        [TestCase("room")]
        [TestCase("authority")]
        [TestCase("new-submit")]
        [TestCase("package-generation")]
        public void StaleCameraDispatchCannotPairAfterScopeChanges(string change)
        {
            Join();
            controller.Show();
            Assert.That(P3JoinFallbackController.TryParse(PairLink, out var target, out _), Is.True);
            int version = Get<int>(controller, "_interactionVersion");
            int packageGeneration = client.RoomPackageGeneration;
            controller.PairingRequested += (_, __, ___, ____) => Assert.Fail("Stale pairing");

            switch (change)
            {
                case "close": controller.Hide(); controller.Show(); break;
                case "leave": Invoke(client, "SetLink", HauntLinkState.Disconnected); Join(); controller.Show(); break;
                case "phase": Snapshot("PREP", 7); Snapshot("LOBBY", 7); break;
                case "generation": Set(client, "_joinGeneration", 8); Snapshot("LOBBY", 8); break;
                case "room": Set(client, "_roomId", "room-b"); Snapshot("LOBBY", 7); break;
                case "authority": Set(client, "_baseUrl", "http://192.168.1.21:3000"); break;
                case "package-generation": packageGeneration--; break;
                case "new-submit": Assert.That(controller.Submit(Pc), Is.False); break;
            }

            Invoke(controller, "DispatchTarget", target, version, packageGeneration);
        }

        [Test]
        public void PackageInvalidationClosesPanelAndDropsDelayedPairingForSameSeat()
        {
            Join();
            controller.Show();
            Assert.That(P3JoinFallbackController.TryParse(PairLink, out var target, out _), Is.True);
            var dispatch = (IEnumerator)Invoke(controller, "DispatchAfterCameraRelease", target,
                Get<int>(controller, "_interactionVersion"), client.RoomPackageGeneration);
            Assert.That(dispatch.MoveNext(), Is.True);

            int pairings = 0;
            controller.PairingRequested += (_, __, ___, ____) => pairings++;
            Invoke(client, "ResetPackageScope", client.RoomId);
            Assert.That(controller.IsVisible, Is.False);
            Assert.That(client.RoomId, Is.EqualTo("room-a"));
            Assert.That(client.JoinGeneration, Is.EqualTo(7));

            controller.Show();
            Assert.That(dispatch.MoveNext(), Is.False);
            Assert.That(pairings, Is.Zero);
            Assert.That(controller.Submit(PairLink), Is.True);
            Assert.That(pairings, Is.EqualTo(1));
        }

        [Test]
        public void PackageInvalidationDuringSubmitStopsDispatchAfterPanelCloses()
        {
            Join();
            controller.Show();
            controller.TargetParsed += _ =>
            {
                controller.Hide();
                int version = Get<int>(controller, "_interactionVersion");
                Invoke(client, "ResetPackageScope", client.RoomId);
                Assert.That(Get<int>(controller, "_interactionVersion"), Is.GreaterThan(version));
            };
            controller.PairingRequested += (_, __, ___, ____) => Assert.Fail("Stale pairing");
            Assert.That(controller.Submit(PairLink), Is.True);
        }

        [TestCase("IsActive")]
        [TestCase("ResumePending")]
        public void BoundTrackerBlocksScanInJoinedLobby(string property)
        {
            Join();
            controller.Show();
            var tracker = root.AddComponent<RoomLocationTracker>();
            Set(tracker, "<" + property + ">k__BackingField", true);
            controller.BindTracker(tracker);
            try
            {
                Assert.That(controller.StartQrScan(), Is.False);
                Assert.That(controller.IsScanning, Is.False);
                Assert.That(controller.IsVisible, Is.True);
                Assert.That(controller.Submit(PairLink), Is.True);
            }
            finally
            {
                Set(tracker, "<" + property + ">k__BackingField", false);
            }
        }

        [Test]
        public void DisconnectedSubmitStillConnectsAndCanIncludePairing()
        {
            int connections = 0;
            int pairings = 0;
            controller.ConnectRequested += address => { Assert.That(address, Is.EqualTo(Pc)); connections++; };
            controller.PairingRequested += (_, __, ___, ____) => pairings++;
            Assert.That(controller.Submit(Pc), Is.True);
            Assert.That(controller.Submit(PairLink), Is.True);
            Assert.That(connections, Is.EqualTo(2));
            Assert.That(pairings, Is.EqualTo(1));
        }

        void Join(string phase = "LOBBY", int generation = 7)
        {
            Invoke(client, "SetLink", HauntLinkState.Joined);
            Snapshot(phase, generation);
        }

        void Snapshot(string phase, int generation)
        {
            var view = new MinotaurView { phase = phase, joinGeneration = generation };
            Set(client, "_view", view);
            Invoke(controller, "OnSnapshot", view);
        }

        static T Get<T>(object target, string field) =>
            (T)target.GetType().GetField(field, InstancePrivate).GetValue(target);

        static void Set(object target, string field, object value) =>
            target.GetType().GetField(field, InstancePrivate).SetValue(target, value);

        static object Invoke(object target, string method, params object[] args) =>
            target.GetType().GetMethod(method, InstancePrivate).Invoke(target, args);
    }
}
