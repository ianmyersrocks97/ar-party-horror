#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using System.IO;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class TutorialTests
    {
        private const float Dt = 1f / 30f;

        /// <summary>Walks a pretend player through a pretend room with the prank assets that ship.</summary>
        private sealed class Player : IDisposable
        {
            public readonly SimulatedRoomProvider room = new SimulatedRoomProvider();
            public readonly TutorialStateMachine machine;
            public readonly List<string> lines = new List<string>(), pranks = new List<string>();
            public readonly List<TutorialPhase> phases = new List<TutorialPhase>();
            public string json;
            public int finished;
            private readonly GameObject owner = new GameObject("tutorial");
            private readonly bool wasDone = PlayerPrefs.HasKey(TutorialStateMachine.DonePref);

            public Player(bool withPranks = true)
            {
                NewCamera();
                machine = owner.AddComponent<TutorialStateMachine>();
                machine.Setup(room, withPranks ? Resources.LoadAll<CommitteePrankSO>("Tutorial/Pranks") : null);
                machine.onLine.AddListener(lines.Add);
                machine.onPhaseChanged.AddListener(phases.Add);
                machine.onPrankStarted.AddListener(p => pranks.Add(p.prankId));
                machine.onProfileReady.AddListener(text => json = text);
                machine.onFinished.AddListener(() => finished++);
                PlayerPrefs.DeleteKey(TutorialStateMachine.DonePref);
            }

            public Transform Eye => room.Camera.transform;

            public void NewCamera()
            {
                if (room.Camera != null) UnityEngine.Object.DestroyImmediate(room.Camera.gameObject);
                room.Camera = new GameObject("camera").AddComponent<Camera>();
                Eye.position = new Vector3(0f, 1.4f, 0f);
            }

            public void Wait(float seconds, Heard heard = Heard.Nothing)
            {
                for (float t = 0f; t < seconds; t += Dt) machine.Advance(Dt, heard);
            }

            /// <summary>An ordinary turn, 90 degrees a second.</summary>
            public void Face(Vector3 place, float speed = 90f)
            {
                Vector3 way = place - Eye.position;
                way.y = 0f;
                Quaternion to = Quaternion.LookRotation(way);
                for (int i = 0; i < 400 && Quaternion.Angle(Eye.rotation, to) > 0.1f; i++)
                {
                    Eye.rotation = Quaternion.RotateTowards(Eye.rotation, to, speed * Dt);
                    machine.Advance(Dt);
                }
            }

            public void Scan()
            {
                machine.Open();
                machine.Accept();
                for (int i = 0; i < 180; i++) { Eye.Rotate(0f, 2f, 0f); machine.Advance(Dt); }
                Wait(1f);
            }

            public void WalkTo(TutorialItem item)
            {
                Face(item.Centre);
                for (int i = 0; i < 300 && !item.Collected && machine.Prank == null; i++)
                {
                    Vector3 to = new Vector3(item.Centre.x, Eye.position.y, item.Centre.z);
                    Eye.position = Vector3.MoveTowards(Eye.position, to, 1.2f * Dt);
                    machine.Advance(Dt);
                }
            }

            public void Dispose()
            {
                UnityEngine.Object.DestroyImmediate(owner);
                UnityEngine.Object.DestroyImmediate(room.Camera.gameObject);
                if (wasDone) PlayerPrefs.SetInt(TutorialStateMachine.DonePref, 1); else PlayerPrefs.DeleteKey(TutorialStateMachine.DonePref);
            }
        }

        [Test]
        public void TheWholeOnboardingRunsInOrder()
        {
            float before = BodycamDarknessSettings.DarknessStrength;
            using (var p = new Player())
            {
                p.Scan();
                Assert.AreEqual(TutorialPhase.CollectionAndPranks, p.machine.Phase);
                Assert.AreEqual(AnchorKind.Doorway, p.machine.Anchor.kind);
                Assert.AreEqual(3, p.machine.Placed.Count);

                p.WalkTo(p.machine.Placed[0]);
                Assert.AreEqual(1, p.machine.Collected);
                Assert.IsEmpty(p.pranks);

                // Watching the doorway: nothing. Turning away: something is there. Looking back: a glimpse, then gone.
                p.Face(p.machine.Anchor.feet);
                p.Wait(3f);
                Assert.IsEmpty(p.pranks, "it must wait until nobody looks");
                p.Face(p.machine.Placed[1].Centre);
                CollectionAssert.AreEqual(new[] { "turn-away" }, p.pranks);
                Assert.IsTrue(p.machine.FigureShowing);
                Assert.Less(Vector3.Distance(p.machine.PrankPlace, p.machine.Anchor.feet), 0.01f);
                p.Face(p.machine.Anchor.feet);
                p.Wait(0.7f);
                Assert.IsFalse(p.machine.FigureShowing, "it stayed to be looked at");
                p.Wait(3f);
                Assert.IsNull(p.machine.Prank);
                Assert.AreEqual("turn-away-calm", p.lines[p.lines.Count - 1]);

                p.WalkTo(p.machine.Placed[1]);
                Assert.AreEqual("lens-fakeout", p.pranks[1]);
                Assert.AreEqual(1, p.machine.Collected, "the prank comes before the item");
                Assert.IsFalse(p.machine.FigureShowing);
                p.Wait(TutorialStateMachine.LensRevealAt + 0.1f);
                Assert.IsTrue(p.machine.FigureShowing);
                p.Wait(0.6f);
                Assert.IsFalse(p.machine.FigureShowing);
                p.Wait(3f);
                p.WalkTo(p.machine.Placed[1]);
                Assert.AreEqual(2, p.machine.Collected);
                Assert.IsNull(p.machine.Wanted, "the last item waits for the knock");

                p.Wait(3.2f);
                Assert.AreEqual("behind-you", p.pranks[2]);
                Assert.Less(Vector3.Dot(p.machine.PrankPlace - p.Eye.position, p.Eye.forward), -1f, "not behind the player");
                p.Wait(0.3f);
                p.Wait(0.2f, Heard.Scream);
                p.Wait(6f);
                StringAssert.StartsWith("Note: Recruit exhibits elevated flinch response.", p.machine.Comment);
                Assert.AreEqual(p.machine.Placed[2], p.machine.Wanted);
                p.WalkTo(p.machine.Placed[2]);
                Assert.AreEqual(TutorialPhase.TelemetrySync, p.machine.Phase);
                Assert.AreEqual(0, PlayerPrefs.GetInt(TutorialStateMachine.DonePref, 0));
                p.Wait(TutorialStateMachine.FilingSeconds + TutorialStateMachine.SignOffSeconds + 1f);
                Assert.AreEqual(1, p.finished);
                Assert.IsTrue(p.room.Released, "the camera was not given back");
                Assert.AreEqual(1, PlayerPrefs.GetInt(TutorialStateMachine.DonePref, 0));
                CollectionAssert.AreEqual(new[] { TutorialPhase.CommitteeBriefing, TutorialPhase.RoomCalibration, TutorialPhase.CollectionAndPranks,
                    TutorialPhase.TelemetrySync, TutorialPhase.TutorialComplete, TutorialPhase.Idle }, p.phases);

                Assert.IsTrue(HIVEBaselineProfile.TryParse(p.json, out HIVEBaselineProfile profile));
                Assert.AreEqual(3, profile.pranks.Length);
                Assert.AreEqual(1, profile.startleCount);
                Assert.IsFalse(profile.pranks[0].startled, "turning round to look is not a flinch");
                Assert.Greater(profile.pranks[0].reactionSeconds, 0.5f);
                Assert.IsTrue(profile.pranks[2].vocal);
                Assert.AreEqual(HIVEBaselineProfile.Standard, profile.hazardTier);
            }
            Assert.AreEqual(before, BodycamDarknessSettings.DarknessStrength);
        }

        [Test]
        public void EverySpokenLineHasARecording()
        {
            foreach (string id in new[] { "briefing", "scan", "scan-doorway", "scan-corner", "scan-assigned", "item-1", "item-2", "standby", "item-3",
                "filing", "complete", "not-authorized" })
                Assert.IsNotNull(Resources.Load<AudioClip>("Tutorial/voice/" + id), id);
            var pranks = Resources.LoadAll<CommitteePrankSO>("Tutorial/Pranks");
            Assert.AreEqual(3, pranks.Length);
            foreach (CommitteePrankSO prank in pranks)
            {
                Assert.IsNotNull(prank.audioClip, prank.prankId);
                Assert.IsNotNull(Resources.Load<AudioClip>("Tutorial/voice/" + prank.prankId + "-calm"), prank.prankId);
                Assert.IsNotNull(Resources.Load<AudioClip>("Tutorial/voice/" + prank.prankId + "-startled"), prank.prankId);
            }
        }

        [Test]
        public void ARoomWithoutADoorwayStillWorks()
        {
            using (var p = new Player())
            {
                p.room.Doorway = false;
                p.Scan();
                Assert.AreEqual(AnchorKind.Corner, p.machine.Anchor.kind);
            }
            using (var p = new Player())
            {
                p.room.Walls = p.room.Floor = false;
                p.Scan();
                Assert.AreEqual(TutorialPhase.RoomCalibration, p.machine.Phase);
                p.Wait(TutorialStateMachine.ScanPatienceSeconds);
                Assert.AreEqual(TutorialPhase.CollectionAndPranks, p.machine.Phase, "blank walls must not trap the player");
                Assert.AreEqual(AnchorKind.Assigned, p.machine.Anchor.kind);
            }
        }

        [Test]
        public void ItemsStandInsideTheRoomAndTheSecondIsAwayFromTheDoor()
        {
            using (var p = new Player())
            {
                p.Scan();
                foreach (TutorialItem item in p.machine.Placed)
                {
                    Assert.Less(Mathf.Abs(item.Centre.x), SimulatedRoomProvider.Half - 0.2f, item.Title);
                    Assert.Less(Mathf.Abs(item.Centre.z), SimulatedRoomProvider.Half - 0.2f, item.Title);
                    Assert.Greater(item.Metres(p.Eye.position), 0.9f, item.Title);
                }
                Assert.Greater(TutorialRoom.Off(p.Eye.position, p.machine.Anchor.feet - p.Eye.position, p.machine.Placed[1].Centre), 90f);
            }
        }

        [Test]
        public void TappingTakesOnlyTheItemThatWasAskedFor()
        {
            using (var p = new Player(withPranks: false))
            {
                p.Scan();
                Ray At(int i) => new Ray(p.Eye.position, p.machine.Placed[i].Centre - p.Eye.position);
                p.machine.Tap(At(2));
                Assert.AreEqual(0, p.machine.Collected);
                Assert.AreEqual("not-authorized", p.lines[p.lines.Count - 1]);
                p.machine.Tap(At(0));
                p.machine.Tap(At(1));
                p.machine.Tap(At(2));
                Assert.AreEqual(TutorialPhase.TelemetrySync, p.machine.Phase);
                Assert.AreEqual(HIVEBaselineProfile.Standard, p.machine.Profile.hazardTier, "nothing was measured");
            }
        }

        [Test]
        public void KidModePlaysNoPranks()
        {
            using (var p = new Player())
            {
                p.machine.Kid = true;
                p.Scan();
                for (int i = 0; i < 3; i++) p.WalkTo(p.machine.Placed[i]);
                Assert.AreEqual(TutorialPhase.TelemetrySync, p.machine.Phase);
                Assert.IsEmpty(p.pranks);
            }
        }

        [Test]
        public void LostTrackingFreezesItAndANewCameraStartsTheScanAgain()
        {
            using (var p = new Player())
            {
                p.Scan();
                p.WalkTo(p.machine.Placed[0]);
                p.room.Tracking = false;
                p.Face(-p.machine.Anchor.feet);
                p.Wait(5f);
                Assert.IsEmpty(p.pranks);
                p.room.Tracking = true;
                p.NewCamera();
                p.Wait(0.1f);
                Assert.AreEqual(TutorialPhase.RoomCalibration, p.machine.Phase);
                Assert.IsEmpty(p.machine.Placed);
            }
        }

        [Test]
        public void ARoundEndsItAtOnceAndWaivingIsRemembered()
        {
            using (var p = new Player())
            {
                p.Scan();
                p.machine.Abort();
                Assert.AreEqual(TutorialPhase.Idle, p.machine.Phase);
                Assert.IsTrue(p.room.Released);
                Assert.AreEqual(0, PlayerPrefs.GetInt(TutorialStateMachine.DonePref, 0));
                p.machine.Open();
                p.machine.Waive();
                Assert.AreEqual(1, PlayerPrefs.GetInt(TutorialStateMachine.DonePref, 0));
                Assert.IsNull(p.json);
            }
            Assert.IsTrue(CommitteeHud.MayRun(null, false));
            Assert.IsTrue(CommitteeHud.MayRun(new MinotaurView { phase = "LOBBY" }, false));
            Assert.IsFalse(CommitteeHud.MayRun(new MinotaurView { phase = "R1" }, false));
            Assert.IsFalse(CommitteeHud.MayRun(null, true));
        }

        [Test]
        public void AFlinchIsTellableFromATurn()
        {
            var meter = new ReactionMeter();
            void Turn(float degreesPerSecond, int frames, bool measure)
            {
                for (int i = 0; i < frames; i++)
                {
                    heading += degreesPerSecond * Dt;
                    meter.Follow(Dt, TutorialRoom.Turn(heading));
                    if (measure) meter.Step(Dt, 180f, Heard.Nothing, 0.1f);
                }
            }
            Turn(110f, 30, false);
            meter.Begin("x", true);
            Turn(110f, 30, true);
            Assert.IsFalse(meter.Result.startled);
            Assert.AreEqual(1f, meter.Result.gazeAvoidance);
            Assert.AreEqual(-1f, meter.Result.reactionSeconds);
            Assert.AreEqual(0.1f, meter.Result.peakMicLevel, 0.001f);
            Turn(0f, 60, false);
            meter.Begin("y", false);
            Turn(420f, 8, true);
            Assert.IsTrue(meter.Result.startled);
        }

        private float heading;

        [Test]
        public void TheProfileSurvivesTheDiskAndBadFilesAreIgnored()
        {
            var jumpy = new PrankReaction { prankId = "a", startled = true, reactionSeconds = 0.4f };
            var profile = HIVEBaselineProfile.From(new List<PrankReaction> { jumpy, jumpy }, true, DateTime.UtcNow);
            Assert.AreEqual(HIVEBaselineProfile.Gentle, profile.hazardTier);
            Assert.Greater(profile.Pace, 1f);
            string path = Path.Combine(Path.GetTempPath(), "haunt-tutorial-test.json");
            try
            {
                profile.Save(path);
                Assert.IsTrue(HIVEBaselineProfile.TryLoad(path, out var back));
                Assert.AreEqual(0.4f, back.pranks[1].reactionSeconds, 0.001f);
                File.WriteAllText(path, "{ not json");
                Assert.IsFalse(HIVEBaselineProfile.TryLoad(path, out _));
                File.WriteAllText(path, "{}");
                Assert.IsFalse(HIVEBaselineProfile.TryLoad(path, out _));
            }
            finally { File.Delete(path); }
        }

        [Test]
        public void TheLensFakeoutFlashesOnce()
        {
            int flashes = 0;
            float last = 0f;
            for (float t = 0f; t < 5f; t += Dt)
            {
                Color veil = CommitteeHud.LensVeil(t);
                float white = veil.r * veil.a;
                Assert.LessOrEqual(white, 0.5f);
                if (white > last + 0.05f) flashes++;
                last = white;
            }
            Assert.AreEqual(1, flashes);
        }

        [Test]
        public void HintsPointTheRightWay()
        {
            Assert.AreEqual("It is to your right", CommitteeHud.Direction(Vector3.zero, Vector3.forward, Vector3.right));
            Assert.AreEqual("It is to your left", CommitteeHud.Direction(Vector3.zero, Vector3.forward, Vector3.left));
            Assert.AreEqual("It is behind you", CommitteeHud.Direction(Vector3.zero, Vector3.forward, Vector3.back));
        }
    }
}
#endif
