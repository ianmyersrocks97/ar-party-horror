using System.Reflection;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    // Exercise the authority transitions even when running pure NUnit without a camera or a scene.
    public sealed class RoomPackageScopeTests
    {
        private static MinotaurPackageHeader Header(string frame, int revision = 1) =>
            new MinotaurPackageHeader { roomId = "room", frameId = frame, mapRevision = revision };

        private static MinotaurPackageAnnouncement Announcement(string frame, int revision = 1) =>
            new MinotaurPackageAnnouncement { roomId = "room", frameId = frame, mapRevision = revision };

        [Test]
        public void ReplacingThePackageInvalidatesAHostPressEvenIfTheOriginalFrameReturns()
        {
            var scope = new RoomPackageScope();
            scope.Reset("room");
            int original = scope.Generation;
            var lobby = new MinotaurView { phase = "LOBBY" };
            var press = new HostRoundPress();
            press.Begin(0, lobby, true, original);
            Assert.IsTrue(scope.Accepts(original, Header("a")));
            Assert.IsTrue(scope.Announce(Announcement("b", 2), Header("a")));
            int second = scope.Generation;
            Assert.IsFalse(scope.Accepts(original, Header("a")));
            Assert.IsFalse(scope.Accepts(second, Header("b")));
            Assert.IsTrue(scope.Accepts(second, Header("b", 2)));
            Assert.IsTrue(scope.Announce(Announcement("a", 3), Header("b", 2)));
            Assert.IsFalse(scope.Accepts(original, Header("a", 3)));
            Assert.IsFalse(scope.Accepts(second, Header("b", 2)));
            Assert.IsFalse(press.Release(0, lobby, scope.Generation));
            Assert.IsTrue(scope.Accepts(scope.Generation, Header("a", 3)));
        }

        [Test]
        public void DelayedPoseErrorAndItsDuplicateCannotBlacklistAnAlreadyLoadedReplacement()
        {
            var scope = new RoomPackageScope();
            scope.Reset("room");
            Assert.IsTrue(scope.Announce(Announcement("b", 2), Header("a")));
            int current = scope.Generation;
            Assert.IsFalse(scope.RejectPose(null, "a", "b"));
            Assert.IsFalse(scope.RejectPose(Header("b", 2), "a", "b"));
            Assert.IsFalse(scope.RejectPose(Header("b", 2), "a", "b"));
            Assert.AreEqual(current, scope.Generation);
            Assert.IsTrue(scope.Accepts(current, Header("b", 2)));
        }

        [Test]
        public void CurrentMismatchRequiresTheExpectedFrameAndDisallowsOldHttpAndCacheResponses()
        {
            var scope = new RoomPackageScope();
            scope.Reset("room");
            int old = scope.Generation;
            Assert.IsTrue(scope.RejectPose(Header("a"), "a", "b"));
            Assert.IsFalse(scope.Accepts(old, Header("b")));
            Assert.IsFalse(scope.Accepts(scope.Generation, Header("a")));
            Assert.IsFalse(scope.Accepts(scope.Generation, Header("c")));
            Assert.IsTrue(scope.Accepts(scope.Generation, Header("b")));
            Assert.IsFalse(scope.Announce(Announcement("b"), Header("b")));
            int accepted = scope.Generation;
            scope.Reset("room");
            Assert.IsFalse(scope.Accepts(accepted, Header("b")));
            Assert.IsTrue(scope.Accepts(scope.Generation, Header("c")));
        }

        [Test]
        public void LegacyMismatchAllowsRediscoveryButNeverReusesTheRejectedCachedFrame()
        {
            var scope = new RoomPackageScope();
            scope.Reset("room");
            Assert.IsTrue(scope.RejectPose(Header("a"), null, null));
            Assert.IsFalse(scope.Accepts(scope.Generation, Header("a")));
            Assert.IsTrue(scope.Accepts(scope.Generation, Header("b")));
            scope.Reset(null);
            Assert.IsFalse(scope.Accepts(scope.Generation, new MinotaurPackageHeader { frameId = "b" }));
        }
    }

    public sealed class RoomExchangeTests
    {
        private const BindingFlags PrivateInstance = BindingFlags.Instance | BindingFlags.NonPublic;
        private GameObject root;
        private MinotaurClient client;
        private int readyCount;

        [SetUp]
        public void SetUp()
        {
            root = new GameObject(nameof(RoomExchangeTests));
            client = root.AddComponent<MinotaurClient>();
            readyCount = 0;
            client.RoomPackageReady += (_, __, ___) => readyCount++;
            EnterJoinedRoom("room-a");
        }

        [TearDown]
        public void TearDown() => Object.DestroyImmediate(root);

        [Test]
        public void AnnouncementClosesTheOldFrameBeforeHttpAndCancelsHeldBegin()
        {
            Assert.That(Apply(client.RoomPackageGeneration, "room-a", "frame-a", 1), Is.True);
            var lobby = new MinotaurView { phase = "LOBBY" };
            var press = new HostRoundPress();
            press.Begin(0, lobby, true, client.RoomPackageGeneration);

            int invalidations = 0;
            client.RoomPackageInvalidated += () =>
            {
                Assert.That(client.Package, Is.Null);
                Assert.That(client.PackageJson, Is.Null);
                invalidations++;
            };
            Announce("room-b", "frame-b", 2);

            Assert.That(invalidations, Is.EqualTo(1));
            Assert.That(RoomLocationPoseSource.FrameIdsMatch(client.Package?.frameId, "frame-a", "frame-a"), Is.False);
            Assert.That(press.Release(0, lobby, client.RoomPackageGeneration), Is.False);
            Assert.That(RoomLocationPoseSource.MatchesFrame(null, client), Is.True);

            Assert.That(Apply(client.RoomPackageGeneration, "room-b", "frame-b", 2), Is.True);
            Assert.That(RoomLocationPoseSource.FrameIdsMatch(client.Package.frameId, "frame-a", "frame-a"), Is.False);
            Assert.That(RoomLocationPoseSource.FrameIdsMatch(client.Package.frameId, "frame-b", "frame-b"), Is.True);
            press.Begin(0, lobby, true, client.RoomPackageGeneration);
            Assert.That(press.Release(0, lobby, client.RoomPackageGeneration), Is.True);
        }

        [Test]
        public void ReturningToARejectsTheFirstAAndTheInterveningB()
        {
            int firstA = client.RoomPackageGeneration;
            Assert.That(Apply(firstA, "room-a", "frame-a", 1), Is.True);
            var lobby = new MinotaurView { phase = "LOBBY" };
            var press = new HostRoundPress();
            press.Begin(0, lobby, true, firstA);

            Announce("room-b", "frame-b", 2);
            int requestB = client.RoomPackageGeneration;
            Announce("room-a", "frame-a", 1);
            int currentA = client.RoomPackageGeneration;

            Assert.That(Apply(firstA, "room-a", "frame-a", 1, fromCache: true), Is.False);
            Assert.That(Apply(requestB, "room-b", "frame-b", 2), Is.False);
            Assert.That(Apply(currentA, "room-b", "frame-a", 1), Is.False);
            Assert.That(Apply(currentA, "room-a", "frame-b", 1), Is.False);
            Assert.That(Apply(currentA, "room-a", "frame-a", 2), Is.False);
            Assert.That(client.Package, Is.Null);
            Assert.That(Apply(currentA, "room-a", "frame-a", 1, fromCache: true), Is.True);
            Assert.That(readyCount, Is.EqualTo(2));
            Assert.That(press.Release(0, lobby, currentA), Is.False);
        }

        [Test]
        public void FailedLoadKeepsRoomBlockedAndRetriesTheSameAuthority()
        {
            Announce("room-a", "frame-b", 2);
            int generation = client.RoomPackageGeneration;
            int failures = 0;
            client.RoomPackageFailed += _ => failures++;

            Assert.That((bool)Call("ApplyPackage", generation, "{", null, false), Is.False);
            Call("SchedulePackageRetry", generation, 20f);
            Assert.That(Field("_packageRetryAt").GetValue(client), Is.EqualTo(25f));
            Assert.That(client.Package, Is.Null);
            Assert.That(failures, Is.EqualTo(1));

            Announce("room-a", "frame-b", 2);
            Assert.That(client.RoomPackageGeneration, Is.EqualTo(generation));
            Assert.That(Apply(generation, "room-a", "frame-b", 2), Is.True);
            Assert.That(readyCount, Is.EqualTo(1));
        }

        [Test]
        public void MismatchRejectsCachedOldFrameAndDelayedErrorDuringAnAnnouncementKeepsTheNewRoom()
        {
            Announce("room-a", "frame-a", 1);
            Assert.That(Apply(client.RoomPackageGeneration, "room-a", "frame-a", 1), Is.True);
            int old = client.RoomPackageGeneration;

            Call("HandlePackageFrameMismatch", "frame-a", "frame-b");
            int recovery = client.RoomPackageGeneration;
            Assert.That(recovery, Is.Not.EqualTo(old));
            Assert.That(client.Package, Is.Null);
            Assert.That(Apply(recovery, "room-a", "frame-a", 1, fromCache: true), Is.False);
            Assert.That(Apply(recovery, "room-a", "frame-b", 2), Is.True);

            Announce("room-b", "frame-c", 3);
            int announced = client.RoomPackageGeneration;
            Call("HandlePackageFrameMismatch", "frame-a", "frame-b");
            Assert.That(client.RoomPackageGeneration, Is.EqualTo(announced));
            Assert.That(Apply(announced, "room-b", "frame-c", 3), Is.True);
        }

        [Test]
        public void RejoinRejectsOldRequestsEvenForTheSameRoomAndAllowsInitialHttpDiscovery()
        {
            Announce("room-a", "frame-a", 1);
            int beforeDisconnect = client.RoomPackageGeneration;
            Assert.That(Apply(beforeDisconnect, "room-a", "frame-a", 1), Is.True);
            Call("DisposeSocket");
            Assert.That(client.Package, Is.Null);
            Announce("room-b", "frame-b", 2);

            EnterJoinedRoom("room-a");
            int rejoined = client.RoomPackageGeneration;
            Assert.That(Apply(beforeDisconnect, "room-a", "frame-a", 1, fromCache: true), Is.False);
            Assert.That(Apply(rejoined, "room-b", "frame-b", 2), Is.False);
            Assert.That(Apply(rejoined, "room-a", "frame-c", 3), Is.True);
            Announce("room-a", "frame-c", 3);
            Assert.That(client.RoomPackageGeneration, Is.EqualTo(rejoined));
            Assert.That(readyCount, Is.EqualTo(2));
        }

        private void EnterJoinedRoom(string roomId)
        {
            // Use the same package-scope setup as joined/rejoined without writing a seat.
            Call("ResetPackageScope", roomId);
            Call("SetLink", HauntLinkState.Joined);
        }

        private void Announce(string roomId, string frameId, int revision) =>
            Call("HandlePackageAnnounced", new MinotaurPackageAnnouncement
            {
                roomId = roomId, frameId = frameId, mapRevision = revision
            });

        private bool Apply(int generation, string roomId, string frameId, int revision, bool fromCache = false)
        {
            var header = new JObject { ["roomId"] = roomId, ["frameId"] = frameId, ["mapRevision"] = revision };
            return (bool)Call("ApplyPackage", generation, header.ToString(), "etag", fromCache);
        }

        private object Call(string name, params object[] args) =>
            typeof(MinotaurClient).GetMethod(name, PrivateInstance).Invoke(client, args);

        private static FieldInfo Field(string name) => typeof(MinotaurClient).GetField(name, PrivateInstance);
    }
}
