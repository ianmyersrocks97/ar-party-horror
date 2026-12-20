using ARPartyHorror.Haunt;
using ARPartyHorror.Spatial;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    public sealed class PairedTrackingGateTests
    {
        private static MinotaurPackageHeader Header() =>
            new MinotaurPackageHeader { roomId = "room", mapRevision = 2, frameId = "b" };

        private static RoomPackageV2 Map() =>
            new RoomPackageV2 { roomId = "room", mapRevision = 2, frameId = "b" };

        [Test]
        public void ManualModeStaysUsableAndConfiguredInactiveTrackingRemainsGated()
        {
            Assert.IsTrue(RoomLocationPoseSource.AlignmentReady(false, false, false, null, null, null, null));
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, false, true, Header(), Map(), "b", "b"));
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, false, Header(), Map(), "b", "b"));
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, true, Header(), null, "b", "b"));
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, true, null, Map(), "b", "b"));
        }

        [TestCase("a", "b", false)]
        [TestCase("b", "a", false)]
        [TestCase("b", null, false)]
        [TestCase(null, "b", false)]
        [TestCase("b", "b", true)]
        public void RequiresBothCurrentRegistrationAndCurrentRoomPose(string location, string registered, bool ready)
        {
            Assert.AreEqual(ready, RoomLocationPoseSource.AlignmentReady(true, true, true, Header(), Map(), location, registered));
        }

        [Test]
        public void RejectsOldParsedMapDespiteLiveArSession()
        {
            var map = Map();
            var current = Header();
            current.roomId = "other";
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, true, current, map, "b", "b"));
            current = Header();
            current.mapRevision++;
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, true, current, map, "b", "b"));
            map.mapRevision++;
            current.frameId = "new";
            Assert.IsFalse(RoomLocationPoseSource.AlignmentReady(true, true, true, current, map, "b", "b"));
        }

        [TestCase("allStop", true)]
        [TestCase("resume", true)]
        [TestCase("trackingState", true)]
        [TestCase("cancel", true)]
        [TestCase("cancelRevive", true)]
        [TestCase("cancelThaw", true)]
        [TestCase("holdAck", false)]
        [TestCase("begin", false)]
        [TestCase("start", false)]
        [TestCase("strike", false)]
        [TestCase("finishSeal", false)]
        [TestCase("sidestep", false)]
        public void TrackingLossAllowsOnlySafetyAndCancellation(string verb, bool allowed)
        {
            Assert.AreEqual(allowed, MinotaurClient.TrackingAllows(verb, HauntTracking.Lost));
            Assert.AreEqual(allowed, MinotaurClient.TrackingAllows(verb, HauntTracking.Limited));
            Assert.IsTrue(MinotaurClient.TrackingAllows(verb, HauntTracking.Tracking));
        }
    }
}
