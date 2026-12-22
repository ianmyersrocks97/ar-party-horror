#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Linq;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class RoomHauntEffectsTests
    {
        private static readonly Vector3 Eye = new Vector3(0f, 1.4f, 0f);
        private static Vector3 Heading(float degrees) => Quaternion.Euler(0f, degrees, 0f) * Vector3.forward;

        [Test]
        public void EffectsRunOnlyInsideAnUnpausedRound()
        {
            foreach (string phase in new[] { "R1", "R2", "R3" })
            {
                Assert.IsTrue(RoomHauntLogic.Allowed(new MinotaurView { phase = phase }, false));
                Assert.IsFalse(RoomHauntLogic.Allowed(new MinotaurView { phase = phase }, true));
            }
            foreach (string phase in new[] { null, "LOBBY", "PREP", "BREATHER_1", "STOPPED", "COMPLETE", "FAILED" })
                Assert.IsFalse(RoomHauntLogic.Allowed(new MinotaurView { phase = phase }, false), phase);
            Assert.IsFalse(RoomHauntLogic.Allowed(null, false));
        }

        [Test]
        public void ThePhoneNeverWhispersOverTheMicrophoneHaunt()
        {
            Assert.IsFalse(RoomHauntLogic.MayWhisper(new MinotaurView { scenarioId = "H6-02.light-ritual" }));
            Assert.IsTrue(RoomHauntLogic.MayWhisper(new MinotaurView { scenarioId = "H0-04.dont-look-away" }));
        }

        [Test]
        public void SpiritPicksTheDarkestSeenDirectionOutOfView()
        {
            var map = new RoomDarkMap();
            Assert.IsFalse(map.TryDarkest(Heading(0f), out _), "nothing seen yet");
            map.Observe(Heading(15f), 0.05f);    // darkest, but the phone points at it
            map.Observe(Heading(105f), 0.6f);
            map.Observe(Heading(195f), 0.2f);
            Assert.IsTrue(map.TryDarkest(Heading(15f), out Vector3 found));
            Assert.Less(Vector3.Angle(found, Heading(195f)), 1f);
            Assert.IsTrue(map.TryDarkest(Heading(105f), out found));
            Assert.Less(Vector3.Angle(found, Heading(15f)), 1f);
        }

        [TestCase(0f, 100f, true)]
        [TestCase(320f, 60f, true)]     // through north
        [TestCase(0f, 60f, false)]
        public void OnlyABigFastTurnCounts(float from, float to, bool expected)
        {
            var turn = new TurnAwayDetector();
            bool turned = false;
            Vector3 behind = default;
            for (int i = 0; i <= 10 && !turned; i++)
                turned = turn.Step(i * 0.08f, Heading(Mathf.LerpAngle(from, to, i / 10f)), out behind);
            Assert.AreEqual(expected, turned);
            if (expected) Assert.Less(Vector3.Angle(behind, Heading(from)), 1f);
        }

        [Test]
        public void ASlowLookAroundOrAPhonePutDownIsNotATurn()
        {
            var turn = new TurnAwayDetector();
            for (int i = 0; i <= 80; i++) Assert.IsFalse(turn.Step(i * 0.1f, Heading(i * 4.5f), out _));
            turn.Clear();
            Assert.IsFalse(turn.Step(10f, Heading(0f), out _));
            Assert.IsFalse(turn.Step(10.2f, Vector3.down, out _));
            Assert.IsFalse(turn.Step(10.4f, Heading(180f), out _));
        }

        [Test]
        public void PatchStaysOnTheWallAndTinyPlanesAreSkipped()
        {
            Assert.IsTrue(RoomHauntLogic.TryFitPatch(new Vector2(9f, 0f), Vector2.zero, new Vector2(4f, 1f), out Vector2 at, out float patch));
            Assert.AreEqual(1f, patch, 1e-4f);
            Assert.AreEqual(1.5f, at.x, 1e-4f);
            Assert.AreEqual(0f, at.y, 1e-4f);
            Assert.IsFalse(RoomHauntLogic.TryFitPatch(Vector2.zero, Vector2.zero, new Vector2(3f, 0.2f), out _, out _));
        }

        [Test]
        public void SurfaceFadesInAndOutWithoutAFlash()
        {
            Assert.AreEqual(0f, RoomHauntLogic.SurfaceLevel(0f), 1e-4f);
            Assert.AreEqual(1f, RoomHauntLogic.SurfaceLevel(4f), 1e-4f);
            Assert.AreEqual(0f, RoomHauntLogic.SurfaceLevel(RoomHauntLogic.SurfaceSeconds), 1e-4f);
            for (float t = 0f; t < RoomHauntLogic.SurfaceSeconds; t += 1f / 30f)
                Assert.Less(Mathf.Abs(RoomHauntLogic.SurfaceLevel(t + 1f / 30f) - RoomHauntLogic.SurfaceLevel(t)), 0.05f);
        }

        [Test]
        public void WhisperIsAudibleBoundedAndEndsQuietly()
        {
            float[] samples = RoomHauntLogic.WhisperSamples(22050);
            Assert.AreEqual(22050 * 3 / 2, samples.Length);
            Assert.IsTrue(samples.All(s => !float.IsNaN(s) && Mathf.Abs(s) <= 0.801f));
            Assert.Greater(samples.Average(s => Mathf.Abs(s)), 0.02f);
            Assert.Less(Mathf.Abs(samples[samples.Length - 1]), 0.01f);
        }

        [Test]
        public void SpiritWaitsWhileUnseenAndScattersWhenThePhonePointsAtIt()
        {
            Run(fx =>
            {
                Assert.IsTrue(fx.ShowSpirit(new Vector3(0f, 0f, 2.4f), 1f));
                for (int i = 0; i < 30; i++) fx.Advance(0.1f, Eye, Heading(60f));
                Assert.IsTrue(fx.SpiritShowing);
                Assert.IsFalse(fx.SpiritScattering);
                fx.Advance(0.1f, Eye, Heading(30f));
                fx.Advance(0.1f, Eye, Heading(0f));
                Assert.IsTrue(fx.SpiritScattering);
                for (int i = 0; i < 12; i++) fx.Advance(0.1f, Eye, Heading(0f));
                Assert.IsFalse(fx.SpiritShowing);
            });
        }

        [Test]
        public void TurningAwayPutsSomethingWhereThePlayerWasLooking()
        {
            Run(fx =>
            {
                for (int i = 0; i <= 10; i++) fx.Advance(0.05f, Eye, Heading(i * 10f));
                Assert.IsTrue(fx.SpiritShowing);
                Vector3 to = fx.SpiritFeet - Eye;
                to.y = 0f;
                Assert.Less(Vector3.Angle(to, Heading(0f)), 1f);
                Assert.AreEqual(0f, fx.SpiritFeet.y, 0.01f);
                fx.HideAll();
                for (int i = 0; i <= 10; i++) fx.Advance(0.05f, Eye, Heading(i * 10f));
                Assert.IsFalse(fx.SpiritShowing, "one scare per cooldown");
            });
        }

        [Test]
        public void SurfaceEndsByItselfAndStopsAtOnceWhenHidden()
        {
            Run(fx =>
            {
                foreach (RoomSurfaceEffect effect in System.Enum.GetValues(typeof(RoomSurfaceEffect)))
                {
                    Assert.IsTrue(fx.ShowSurface(effect, new Vector3(0f, 1.4f, 3f), Vector3.back, 1.5f, Eye));
                    fx.Advance(1f, Eye, Vector3.forward);
                    Assert.IsTrue(fx.SurfaceShowing);
                    fx.HideAll();
                    Assert.IsFalse(fx.SurfaceShowing);
                }
                fx.ShowSurface(RoomSurfaceEffect.Peel, new Vector3(0f, 1.4f, 3f), Vector3.back, 1.5f, Eye);
                for (int i = 0; i < 10; i++) fx.Advance(1f, Eye, Vector3.forward);
                Assert.IsFalse(fx.SurfaceShowing);
            });
        }

        private static void Run(System.Action<RoomHauntEffects> test)
        {
            var root = new GameObject("RoomHauntEffectsTests");
            try { test(root.AddComponent<RoomHauntEffects>()); }
            finally
            {
                Object.DestroyImmediate(root);
                foreach (string left in new[] { "Haunt spirit", "Haunt room surface" })
                {
                    var go = Resources.FindObjectsOfTypeAll<GameObject>().FirstOrDefault(g => g.name == left);
                    if (go != null) Object.DestroyImmediate(go);
                }
            }
        }
    }
}
#endif
