#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class RoomScaresTests
    {
        private const float Dt = 1f / 30f;
        private static readonly Vector3 Eye = new Vector3(0f, 1.4f, 0f);
        private static Vector3 Heading(float degrees) => Quaternion.Euler(0f, degrees, 0f) * Vector3.forward;

        private static void Run(Action<RoomScares> test)
        {
            var owner = new GameObject("scares");
            var fx = owner.AddComponent<RoomScares>();
            try { test(fx); }
            finally
            {
                if (fx.Figure != null) UnityEngine.Object.DestroyImmediate(fx.Figure);
                UnityEngine.Object.DestroyImmediate(owner);
            }
        }

        private static Vector3 At(RoomScares fx) => (fx.Feet + Vector3.up * 1.3f - Eye).normalized;
        private static float Away(RoomScares fx) => new Vector2(fx.Feet.x - Eye.x, fx.Feet.z - Eye.z).magnitude;

        [Test]
        public void ARestingHandFillsAndAJerkWakesIt()
        {
            var hand = new SteadyHand();
            for (float t = 0f; t < SteadyHand.FullSeconds + 0.2f; t += Dt) hand.Step(Dt, Heading(Mathf.Sin(t * 9f) * 0.5f), true);
            Assert.IsTrue(hand.Full, "normal tremor still counts as steady");
            Assert.IsFalse(hand.Shaken);
            for (int i = 1; i <= 8; i++) hand.Step(Dt, Heading(i * 8f), false);
            Assert.IsTrue(hand.Shaken);
        }

        [Test]
        public void SweepingTheRoomNeitherFillsNorWakes()
        {
            var hand = new SteadyHand();
            for (int i = 0; i < 90; i++)
            {
                hand.Step(Dt, Heading(i * 7f), i % 20 < 3);
                Assert.IsFalse(hand.Shaken);
            }
            Assert.IsFalse(hand.Full);
        }

        private static WallPanel Wall(float x0, float z0, float x1, float z1) =>
            new WallPanel { a = new Vector3(x0, 1f, z0), b = new Vector3(x1, 1f, z1), bottom = 0.2f, top = 2f };

        private static bool Finds(params WallPanel[] walls) =>
            DoorwayFinder.TryFind(new List<WallPanel>(walls), Eye, Vector3.forward, out _);

        [Test]
        public void FindsTheGapBetweenTwoWallsInOneLine()
        {
            var walls = new List<WallPanel> { Wall(-2f, 3f, -0.4f, 3f), Wall(2.5f, 3.05f, 0.5f, 3.05f) };
            Assert.IsTrue(DoorwayFinder.TryFind(walls, Eye, Vector3.forward, out Doorway door));
            Assert.AreEqual(0.9f, door.width, 0.02f);
            Assert.AreEqual(0.05f, door.centre.x, 0.02f);
            Assert.Greater(door.into.z, 0.99f, "away from the player");
        }

        [Test]
        public void CornersSolidWallsAndWideRoomsAreNotDoorways()
        {
            Assert.IsFalse(Finds());
            Assert.IsFalse(Finds(Wall(-2f, 3f, 2f, 3f)), "one wall");
            Assert.IsFalse(Finds(Wall(-2f, 3f, 0f, 3f), Wall(0.8f, 3f, 0.8f, 1f)), "corner");
            Assert.IsFalse(Finds(Wall(-2f, 3f, -0.1f, 3f), Wall(0.1f, 3f, 2f, 3f)), "seam");
            Assert.IsFalse(Finds(Wall(-3f, 3f, -1.5f, 3f), Wall(1.5f, 3f, 3f, 3f)), "too wide");
            Assert.IsFalse(Finds(Wall(-2f, 3f, 0f, 3f), Wall(-0.9f, 3.05f, 2f, 3.05f)), "overlapping");
        }

        [Test]
        public void ThePeekerLeansOutAndPullsBackWhenNoticed()
        {
            Run(fx =>
            {
                var door = new Doorway { centre = new Vector3(0f, 0f, 3f), along = Vector3.right, into = Vector3.forward, width = 0.9f };
                Assert.IsTrue(fx.BeginDoorway(door, Eye, Heading(60f)));
                Assert.Greater(Mathf.Abs(fx.Feet.x), 0.9f, "starts behind the wall");
                for (int i = 0; i < 90; i++) fx.Advance(Dt, Eye, Heading(60f));
                Assert.AreEqual(1f, fx.Peek, 1e-3f);
                Assert.Less(Mathf.Abs(fx.Feet.x), 0.45f, "half in the opening");
                Assert.Greater(fx.Feet.z, 3f, "behind the wall line");
                fx.Advance(Dt, Eye, At(fx));
                Assert.IsTrue(fx.Leaving);
                for (int i = 0; i < 15; i++) fx.Advance(Dt, Eye, Heading(0f));
                Assert.AreEqual(RoomScare.None, fx.Active);
            });
        }

        [Test]
        public void TheStatueNeverMovesWhileAnyPartOfItIsOnScreen()
        {
            Run(fx =>
            {
                Assert.IsTrue(fx.Begin(RoomScare.Statue, Eye, Vector3.forward));
                Assert.IsFalse(RoomScareLogic.Seen(Eye, Vector3.forward, fx.Feet, 1.8f), "arrives out of sight");
                Vector3 start = fx.Feet;
                for (int i = 0; i < 300; i++) fx.Advance(Dt, Eye, At(fx));
                Assert.AreEqual(start, fx.Feet);
                Vector3 toes = Quaternion.AngleAxis(40f, Vector3.Cross(Vector3.up, At(fx))) * (fx.Feet - Eye).normalized;
                Assert.IsTrue(RoomScareLogic.Seen(Eye, toes, fx.Feet, 1.8f));
                for (int i = 0; i < 60; i++) fx.Advance(Dt, Eye, toes);
                Assert.AreEqual(start, fx.Feet, "seeing only its feet is seeing it");
            });
        }

        [Test]
        public void EachLookAwayBringsItCloserUntilItLeaves()
        {
            Run(fx =>
            {
                fx.Begin(RoomScare.Statue, Eye, Vector3.forward);
                float before = Away(fx);
                for (int i = 0; i < 30; i++) fx.Advance(Dt, Eye, -At(fx));
                Assert.AreEqual(before - RoomScareLogic.StatueStep, Away(fx), 0.01f);
                for (int i = 0; i < 200; i++) fx.Advance(Dt, Eye, -At(fx));
                Assert.AreEqual(RoomScareLogic.StatueClosest, Away(fx), 0.01f, "arm's length, no closer");
                for (int i = 0; i < 45; i++) fx.Advance(Dt, Eye, At(fx));
                Assert.IsTrue(fx.Leaving);
                Assert.AreEqual(RoomScare.Statue, fx.Active, "it does not vanish in plain sight");
                for (int i = 0; i < 30; i++) fx.Advance(Dt, Eye, -At(fx));
                Assert.AreEqual(RoomScare.None, fx.Active);
            });
        }

        [Test]
        public void TalkingMakesTheStatueComeFaster()
        {
            float Left(Heard heard)
            {
                float left = 0f;
                Run(fx =>
                {
                    fx.Begin(RoomScare.Statue, Eye, Vector3.forward);
                    for (int i = 0; i < 12; i++) fx.Advance(Dt, Eye, -At(fx), null, heard);
                    left = Away(fx);
                });
                return left;
            }
            Assert.Less(Left(Heard.Speech), Left(Heard.Nothing) - 0.3f);
        }

        [Test]
        public void HoldingStillOnTheHiddenThingTakesOnePhoto()
        {
            Run(fx =>
            {
                Assert.IsTrue(fx.Begin(RoomScare.Lens, Eye, Vector3.forward));
                for (int i = 0; i < 60 && fx.Active == RoomScare.Lens; i++) fx.Advance(Dt, Eye, At(fx));
                Assert.AreEqual(1, fx.PhotosTaken);
                Assert.AreEqual(RoomScare.None, fx.Active);
            });
        }

        [Test]
        public void JerkingTheLensOrScreamingBringsItAtYou()
        {
            Run(fx =>
            {
                fx.Begin(RoomScare.Lens, Eye, Vector3.forward);
                for (int i = 0; i < 25; i++) fx.Advance(Dt, Eye, At(fx));
                Vector3 aim = At(fx);
                for (int i = 1; i <= 10 && !fx.Lunging; i++) fx.Advance(Dt, Eye, Quaternion.Euler(0f, i * 8f, 0f) * aim);
                Assert.IsTrue(fx.Lunging);
                for (int i = 0; i < 15; i++) fx.Advance(Dt, Eye, aim);
                Assert.AreEqual(0.75f, Away(fx), 0.02f, "face to face");
                for (int i = 0; i < 25; i++) fx.Advance(Dt, Eye, aim);
                Assert.AreEqual(RoomScare.None, fx.Active);
                Assert.AreEqual(0, fx.PhotosTaken);

                fx.Begin(RoomScare.Lens, Eye, Vector3.forward);
                fx.Advance(Dt, Eye, Vector3.forward, null, Heard.Scream);
                Assert.IsTrue(fx.Lunging);
            });
        }

        [Test]
        public void TheLensClosesWhenThePlayerGoesDownOrStartsAHold()
        {
            Run(fx =>
            {
                foreach (var view in new[] { new MinotaurView { downed = true }, new MinotaurView { channelId = "c1" }, new MinotaurView { stone = true } })
                {
                    Assert.IsTrue(fx.Begin(RoomScare.Lens, Eye, Vector3.forward, view));
                    fx.Advance(Dt, Eye, Vector3.forward, view);
                    Assert.AreEqual(RoomScare.None, fx.Active);
                }
            });
        }

        [Test]
        public void ScaresTakeTurnsWithQuietBetweenAndStopAtOnce()
        {
            Run(fx =>
            {
                RoomScare last = RoomScare.None;
                int runs = 0;
                float quiet = 0f;
                for (float t = 0f; t < 600f; t += 0.1f)
                {
                    RoomScare was = fx.Active;
                    fx.Advance(0.1f, Eye, Heading(t * 20f), new MinotaurView());
                    if (was == RoomScare.None && fx.Active != RoomScare.None)
                    {
                        Assert.GreaterOrEqual(quiet, 24f);
                        Assert.AreNotEqual(last, fx.Active);
                        last = fx.Active;
                        runs++;
                    }
                    quiet = fx.Active == RoomScare.None ? quiet + 0.1f : 0f;
                }
                Assert.Greater(runs, 5);
                fx.Begin(RoomScare.Statue, Eye, Vector3.forward);
                fx.Stop();
                Assert.AreEqual(RoomScare.None, fx.Active);
                Assert.IsFalse(fx.Figure.activeSelf);
            });
        }

        [Test]
        public void NoFalseStatueInHauntsThatHaveARealOneAndNoEarInCamazotz()
        {
            foreach (string id in new[] { "H0-04.dont-look-away", "H7-03.guardian-wakes", "H8-01.golem-wipe" })
                Assert.IsFalse(RoomScareLogic.StatueFits(new MinotaurView { scenarioId = id }), id);
            Assert.IsTrue(RoomScareLogic.StatueFits(new MinotaurView { scenarioId = "H6-01.dracula" }));
            Assert.IsFalse(RoomScareLogic.MayListen(new MinotaurView { scenarioId = "H6-02.light-ritual" }));
            Assert.IsTrue(RoomScareLogic.MayListen(new MinotaurView { scenarioId = "H6-01.dracula" }));
        }

        private static float[] Tone(float amplitude, float seconds, int channels = 1)
        {
            var block = new float[(int)(16000 * seconds) * channels];
            for (int i = 0; i < block.Length; i++) block[i] = amplitude * Mathf.Sin(i / channels * 0.2f);
            return block;
        }

        private static Heard Hears(bool? voice, float[] block, int channels = 1) =>
            new VoiceMeter(voice.HasValue ? (f, r) => voice.Value : (Func<short[], int, bool>)null).Feed(block, 16000, channels);

        [Test]
        public void TheEarTellsSpeechFromNoiseAndShouting()
        {
            Assert.AreEqual(Heard.Speech, Hears(true, Tone(0.1f, 0.5f)));
            Assert.AreEqual(Heard.Nothing, Hears(false, Tone(0.1f, 0.5f)), "a fan is loud but not a voice");
            Assert.AreEqual(Heard.Nothing, Hears(true, Tone(0.005f, 0.5f)), "the next room");
            Assert.AreEqual(Heard.Nothing, Hears(true, Tone(0.1f, 0.1f)), "a cough");
            Assert.AreEqual(Heard.Scream, Hears(true, Tone(0.9f, 0.3f, 2), 2));
            Assert.AreEqual(Heard.Speech, Hears(null, Tone(0.2f, 0.5f)), "no detector: loudness");
        }

        [Test]
        public void SpeechAcrossManySmallBlocksIsStillHeard()
        {
            var meter = new VoiceMeter((f, r) => f.Length == 320 && r == 16000);
            var heard = Heard.Nothing;
            for (int i = 0; i < 12 && heard == Heard.Nothing; i++) heard = meter.Feed(Tone(0.1f, 0.05f), 16000, 1);
            Assert.AreEqual(Heard.Speech, heard);
            meter.Clear();
            Assert.AreEqual(Heard.Nothing, meter.Feed(Tone(0.1f, 0.05f), 16000, 1));
        }
    }
}
#endif
