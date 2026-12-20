#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TrackingResumeTests
    {
        private GameObject root;
        private RoomLocationTracker tracker;

        [SetUp]
        public void SetUp()
        {
            root = new GameObject("Tracking resume test");
            tracker = root.AddComponent<RoomLocationTracker>();
        }

        [TearDown]
        public void TearDown()
        {
            UnityEngine.Object.DestroyImmediate(root);
        }

        [Test]
        public void SuspendOnlyArmsForActiveConfiguredTrackingAndManualStopCancels()
        {
            Configure();
            tracker.SuspendForForegroundResume();
            Assert.That(tracker.ResumePending, Is.False);

            MarkActive();
            tracker.SuspendForForegroundResume();
            tracker.SuspendForForegroundResume();
            Assert.That(tracker.ResumePending, Is.True);
            Assert.That(tracker.IsActive, Is.False);
            Assert.That(RoomLocationPoseSource.MatchesFrame(tracker, null), Is.False);

            tracker.EndTracking();
            Assert.That(tracker.ResumePending, Is.False);
        }

        [Test]
        public void RepeatedCredentialsKeepActiveRunButChangedCredentialsStopIt()
        {
            Configure();
            MarkActive();

            tracker.Configure("https://host.example/", "set", "job", "token");
            Assert.That(tracker.IsActive, Is.True);
            Assert.Throws<ArgumentException>(() => tracker.Configure("invalid", "set", "job", "token"));
            Assert.That(tracker.IsActive, Is.True);

            tracker.Configure("https://host.example", "set", "new-job", "new-token");
            Assert.That(tracker.IsActive, Is.False);
            Assert.That(tracker.IsConfigured, Is.True);
            Assert.That(RoomLocationPoseSource.MatchesFrame(tracker, null), Is.False);
        }

        [Test]
        public void ReplacingPairingCancelsSuspendedRun()
        {
            Configure();
            MarkActive();
            tracker.SuspendForForegroundResume();

            tracker.Configure("https://host.example", "set", "job", "replacement-token");
            Assert.That(tracker.ResumePending, Is.False);
        }

        [TestCase("https://HOST.example", "room", "seat", true)]
        [TestCase("https://other.example", "room", "seat", false)]
        [TestCase("https://host.example", "other-room", "seat", false)]
        [TestCase("https://host.example", "room", "other-seat", false)]
        [TestCase("https://host.example", "room", null, false)]
        public void ResumeRequiresSameAuthorityRoomAndSeat(string origin, string room, string seat, bool expected)
        {
            var method = typeof(HauntP3Bootstrap).GetMethod("SameResumeSeat", BindingFlags.NonPublic | BindingFlags.Static);
            Assert.That(method.Invoke(null, new object[] { "https://host.example", "room", "seat", origin, room, seat }),
                Is.EqualTo(expected));
        }

        private void Configure()
        {
            tracker.Configure("https://host.example", "set", "job", "token");
        }

        private void MarkActive()
        {
            // Exercise teardown and resume intent without starting camera or network work in EditMode.
            typeof(RoomLocationTracker).GetProperty(nameof(RoomLocationTracker.IsActive))
                .GetSetMethod(true).Invoke(tracker, new object[] { true });
        }
    }
}
#endif
