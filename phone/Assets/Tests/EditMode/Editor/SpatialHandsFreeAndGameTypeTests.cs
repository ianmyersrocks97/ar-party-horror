#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class SpatialHandsFreeAndGameTypeTests
    {
        // =================================================================== SpatialMotionDetector: Stillness

        [Test]
        public void Stillness_AccumulatesWhenStationaryAndResetsImmediatelyOnMove()
        {
            var detector = new SpatialMotionDetector();
            Quaternion facingForward = Quaternion.identity;

            SpatialMotionSnapshot s0 = detector.SamplePose(new Vector3(0f, 1.65f, 0f), facingForward, 1.0f);
            Assert.IsTrue(s0.IsStill);
            Assert.AreEqual(0f, s0.StillnessSeconds, 1e-4f);

            SpatialMotionSnapshot s1 = detector.SamplePose(new Vector3(0.01f, 1.65f, 0f), facingForward, 1.5f);
            Assert.IsTrue(s1.IsStill);
            Assert.AreEqual(0.5f, s1.StillnessSeconds, 1e-3f);

            SpatialMotionSnapshot s2 = detector.SamplePose(new Vector3(0.02f, 1.65f, 0.01f), facingForward, 2.0f);
            Assert.IsTrue(s2.IsStill);
            Assert.AreEqual(1.0f, s2.StillnessSeconds, 1e-3f);

            // Walk 0.40m in 0.5s => 0.80 m/s (> 0.15 m/s) -> breaks stillness immediately
            SpatialMotionSnapshot s3 = detector.SamplePose(new Vector3(0.02f, 1.65f, 0.41f), facingForward, 2.5f);
            Assert.IsFalse(s3.IsStill);
            Assert.Greater(s3.SpeedMps, 0.7f);
            Assert.AreEqual(0f, s3.StillnessSeconds, 1e-4f);
        }

        [Test]
        public void Stillness_Respects015MpsBoundaryThreshold()
        {
            var detector = new SpatialMotionDetector();
            detector.SamplePose(new Vector3(0f, 1.6f, 0f), Quaternion.identity, 0f);

            // 0.070m in 0.5s = 0.14 m/s <= 0.15 m/s => still
            SpatialMotionSnapshot slow = detector.SamplePose(new Vector3(0.070f, 1.6f, 0f), Quaternion.identity, 0.5f);
            Assert.IsTrue(slow.IsStill);
            Assert.AreEqual(0.5f, slow.StillnessSeconds, 1e-3f);

            // 0.090m in 0.5s = 0.18 m/s > 0.15 m/s => moving, stillness resets
            SpatialMotionSnapshot moving = detector.SamplePose(new Vector3(0.160f, 1.6f, 0f), Quaternion.identity, 1.0f);
            Assert.IsFalse(moving.IsStill);
            Assert.AreEqual(0f, moving.StillnessSeconds, 1e-4f);
        }

        // =================================================================== SpatialMotionDetector: Sidestep

        [Test]
        public void Sidestep_DetectsLateralImpulseWithin06sWindowAndEnforces1sCooldown()
        {
            var detector = new SpatialMotionDetector();
            Quaternion facingForward = Quaternion.identity; // +Z forward => +/-X is lateral

            detector.SamplePose(new Vector3(0f, 1.65f, 0f), facingForward, 1.0f);
            SpatialMotionSnapshot mid = detector.SamplePose(new Vector3(0.25f, 1.65f, 0f), facingForward, 1.2f);
            Assert.IsFalse(mid.SidestepDetected);

            // Total lateral move 0.52m within 0.4s (<= 0.6s) => triggers sidestep
            SpatialMotionSnapshot trigger = detector.SamplePose(new Vector3(0.52f, 1.65f, 0f), facingForward, 1.4f);
            Assert.IsTrue(trigger.SidestepDetected);
            Assert.GreaterOrEqual(trigger.LateralImpulseMeters, 0.45f);

            // Immediate second lateral jump at t=1.8s (within 1.0s cooldown from 1.4s) => suppressed
            SpatialMotionSnapshot suppressed = detector.SamplePose(new Vector3(1.10f, 1.65f, 0f), facingForward, 1.8f);
            Assert.IsFalse(suppressed.SidestepDetected);
            Assert.GreaterOrEqual(suppressed.LateralImpulseMeters, 0.45f);

            // After cooldown expires (t=2.45s >= 2.4s), another crisp lateral jump triggers
            detector.SamplePose(new Vector3(1.10f, 1.65f, 0f), facingForward, 2.2f);
            SpatialMotionSnapshot retrigger = detector.SamplePose(new Vector3(1.62f, 1.65f, 0f), facingForward, 2.5f);
            Assert.IsTrue(retrigger.SidestepDetected);
        }

        [Test]
        public void Sidestep_IgnoresForwardMotionAndSlowLateralDriftOutsideWindow()
        {
            var detector = new SpatialMotionDetector();
            Quaternion facingForward = Quaternion.identity;

            // Pure forward sprint along +Z (0.8m in 0.4s) has ~0 lateral impulse
            detector.SamplePose(new Vector3(0f, 1.65f, 0f), facingForward, 0.0f);
            SpatialMotionSnapshot forward = detector.SamplePose(new Vector3(0f, 1.65f, 0.80f), facingForward, 0.4f);
            Assert.IsFalse(forward.SidestepDetected);
            Assert.Less(forward.LateralImpulseMeters, 0.05f);

            // Very slow lateral drift: 0.10m every 0.35s => max lateral within 0.6s stays <= 0.20m
            detector.Reset();
            float t = 0f;
            float x = 0f;
            for (int i = 0; i < 10; i++)
            {
                SpatialMotionSnapshot s = detector.SamplePose(new Vector3(x, 1.65f, 0f), facingForward, t);
                Assert.IsFalse(s.SidestepDetected, "Slow drift must not trigger sidestep at step " + i);
                x += 0.10f;
                t += 0.35f;
            }
        }

        // =================================================================== SpatialMotionDetector: Crouch

        [Test]
        public void Crouch_DetectsVerticalDipOfAtLeast028mAndRequiresRecoveryBeforeRetrigger()
        {
            var detector = new SpatialMotionDetector();
            Quaternion rot = Quaternion.identity;

            detector.SamplePose(new Vector3(0f, 1.68f, 0f), rot, 0.0f);
            SpatialMotionSnapshot slight = detector.SamplePose(new Vector3(0f, 1.50f, 0f), rot, 0.2f);
            Assert.IsFalse(slight.CrouchDetected);
            Assert.IsFalse(slight.IsCrouching);

            // Dip 0.33m below standing baseline 1.68m => triggers crouch
            SpatialMotionSnapshot crouch = detector.SamplePose(new Vector3(0f, 1.35f, 0f), rot, 0.4f);
            Assert.IsTrue(crouch.CrouchDetected);
            Assert.IsTrue(crouch.IsCrouching);
            Assert.GreaterOrEqual(crouch.VerticalDipMeters, 0.28f);

            // Staying crouched must not spam CrouchDetected edge events
            SpatialMotionSnapshot stillDown = detector.SamplePose(new Vector3(0f, 1.32f, 0f), rot, 0.7f);
            Assert.IsFalse(stillDown.CrouchDetected);
            Assert.IsTrue(stillDown.IsCrouching);

            // Stand back up above release threshold, wait cooldown, then crouch again
            SpatialMotionSnapshot standUp = detector.SamplePose(new Vector3(0f, 1.66f, 0f), rot, 1.2f);
            Assert.IsFalse(standUp.IsCrouching);

            SpatialMotionSnapshot secondCrouch = detector.SamplePose(new Vector3(0f, 1.34f, 0f), rot, 1.5f);
            Assert.IsTrue(secondCrouch.CrouchDetected);
            Assert.IsTrue(secondCrouch.IsCrouching);
        }

        [Test]
        public void Crouch_SustainedCrouchDoesNotErodeStandingHeightBaseline()
        {
            var detector = new SpatialMotionDetector();
            detector.SamplePose(new Vector3(0f, 1.70f, 0f), Quaternion.identity, 0.0f);

            // Hold crouch at 1.35m for 3 full seconds (0.35m dip)
            float t = 0.2f;
            SpatialMotionSnapshot last = default(SpatialMotionSnapshot);
            for (int i = 0; i < 15; i++)
            {
                last = detector.SamplePose(new Vector3(0f, 1.35f, 0f), Quaternion.identity, t);
                t += 0.2f;
            }

            Assert.IsTrue(last.IsCrouching);
            Assert.GreaterOrEqual(detector.StandingHeightMeters, 1.68f);
            Assert.GreaterOrEqual(last.VerticalDipMeters, 0.30f);
        }

        // =================================================================== SpatialMotionDetector: IMU Slash & Poke

        [Test]
        public void ImuSlash_TriggersOnFastDownwardArcOver60DegAndRespects15sCooldown()
        {
            var detector = new SpatialMotionDetector();
            Vector3 zeroAcc = Vector3.zero;

            // Seed IMU clock
            detector.SampleImu(Vector3.zero, zeroAcc, 1.0f);

            // Fast downward pitch: 240 deg/s over 0.30s (three 0.1s steps) => 72 deg > 60 deg
            ImuGestureResult r1 = detector.SampleImu(new Vector3(240f, 0f, 0f), zeroAcc, 1.1f); // 24 deg
            Assert.IsFalse(r1.SlashDetected);
            ImuGestureResult r2 = detector.SampleImu(new Vector3(240f, 0f, 0f), zeroAcc, 1.2f); // 48 deg
            Assert.IsFalse(r2.SlashDetected);
            ImuGestureResult r3 = detector.SampleImu(new Vector3(240f, 0f, 0f), zeroAcc, 1.3f); // 72 deg
            Assert.IsTrue(r3.SlashDetected);
            Assert.Greater(r3.DownwardPitchArcDeg, 60f);
            Assert.Greater(r3.PeakPitchRateDegPerSec, 160f);

            // Second slash at t=1.8s (within 1.5s cooldown until 2.8s) => blocked
            detector.SampleImu(new Vector3(250f, 0f, 0f), zeroAcc, 1.5f);
            detector.SampleImu(new Vector3(250f, 0f, 0f), zeroAcc, 1.7f);
            ImuGestureResult blocked = detector.SampleImu(new Vector3(250f, 0f, 0f), zeroAcc, 1.9f);
            Assert.IsFalse(blocked.SlashDetected);

            // After cooldown (t >= 2.8s), clean fast downward slash triggers again
            detector.SampleImu(Vector3.zero, zeroAcc, 2.7f);
            detector.SampleImu(new Vector3(220f, 0f, 0f), zeroAcc, 2.85f); // 33 deg
            ImuGestureResult again = detector.SampleImu(new Vector3(220f, 0f, 0f), zeroAcc, 3.05f); // 77 deg
            Assert.IsTrue(again.SlashDetected);
        }

        [Test]
        public void ImuSlash_RejectsSlowWaveUpwardWindupAndShortTwitch()
        {
            var detector = new SpatialMotionDetector();
            Vector3 zeroAcc = Vector3.zero;

            // 1. Slow wave: 110 deg/s for 1.0s => 110 deg arc (> 60 deg) but rate <= 160 deg/s => REJECT
            detector.SampleImu(Vector3.zero, zeroAcc, 0.0f);
            for (int i = 1; i <= 10; i++)
            {
                ImuGestureResult slow = detector.SampleImu(new Vector3(110f, 0f, 0f), zeroAcc, i * 0.1f);
                Assert.IsFalse(slow.SlashDetected, "Slow downward wave must not trigger slash");
            }

            // 2. Fast upward wind-up (-260 deg/s) => REJECT
            detector.Reset();
            detector.SampleImu(Vector3.zero, zeroAcc, 0.0f);
            for (int i = 1; i <= 5; i++)
            {
                ImuGestureResult up = detector.SampleImu(new Vector3(-260f, 0f, 0f), zeroAcc, i * 0.1f);
                Assert.IsFalse(up.SlashDetected, "Upward wind-up must not trigger downward slash");
            }

            // 3. Fast short twitch: 250 deg/s for 0.15s => 37.5 deg (< 60 deg) => REJECT
            detector.Reset();
            detector.SampleImu(Vector3.zero, zeroAcc, 0.0f);
            ImuGestureResult twitch = detector.SampleImu(new Vector3(250f, 0f, 0f), zeroAcc, 0.15f);
            Assert.IsFalse(twitch.SlashDetected);
        }

        [Test]
        public void ImuPoke_TriggersOnForwardThrustAtLeast14GAndRespects15sCooldown()
        {
            var detector = new SpatialMotionDetector();
            float g = SpatialMotionDetector.GravityMps2;

            // Sub-threshold thrust (1.2g) => no poke
            ImuGestureResult weak = detector.SampleImu(new Vector3(10f, 5f, 0f), new Vector3(0f, 0f, 1.2f * g), 1.0f);
            Assert.IsFalse(weak.PokeDetected);

            // Clean forward thrust (1.55g) => triggers poke
            ImuGestureResult thrust = detector.SampleImu(new Vector3(15f, 5f, 0f), new Vector3(0.1f * g, 0.1f * g, 1.55f * g), 1.2f);
            Assert.IsTrue(thrust.PokeDetected);
            Assert.GreaterOrEqual(thrust.ForwardAccelG, 1.4f);

            // Within 1.5s cooldown => suppressed
            ImuGestureResult cooling = detector.SampleImu(Vector3.zero, new Vector3(0f, 0f, 1.8f * g), 2.0f);
            Assert.IsFalse(cooling.PokeDetected);

            // After 1.5s cooldown (t=2.8s >= 2.7s) => triggers again
            ImuGestureResult again = detector.SampleImu(Vector3.zero, new Vector3(0f, 0f, 1.6f * g), 2.8f);
            Assert.IsTrue(again.PokeDetected);
        }

        [Test]
        public void ImuPoke_RejectsRapidShakeAndHighOffAxisMotion()
        {
            var detector = new SpatialMotionDetector();
            float g = SpatialMotionDetector.GravityMps2;

            // 1. Rapid forward/backward shaking (alternating Z reversals within 0.35s)
            detector.SampleImu(Vector3.zero, new Vector3(0f, 0f, 1.0f * g), 1.00f);
            detector.SampleImu(Vector3.zero, new Vector3(0f, 0f, -1.1f * g), 1.08f);
            ImuGestureResult shake = detector.SampleImu(Vector3.zero, new Vector3(0f, 0f, 1.7f * g), 1.16f);
            Assert.IsFalse(shake.PokeDetected, "Rapid alternating shake must not trigger poke");

            // 2. High rotational whip (> 220 deg/s) + off-axis acceleration (> 1.1g)
            detector.Reset();
            ImuGestureResult wild = detector.SampleImu(
                new Vector3(0f, 320f, 0f),
                new Vector3(1.5f * g, 0f, 1.6f * g),
                2.0f);
            Assert.IsFalse(wild.PokeDetected, "High rotational/lateral shake must not trigger poke");
        }

        // =================================================================== SpatialMotionDetector: Gaze Auto-Dwell

        [Test]
        public void GazeDwell_AccumulatesAndLocksWhenInRangeInConeAndStill()
        {
            var detector = new SpatialMotionDetector();
            Vector3 player = new Vector3(0f, 1.6f, 0f);
            Vector3 forward = Vector3.forward;
            Vector3 target = new Vector3(0f, 1.6f, 1.5f); // 1.5m <= 2.0m, 0 deg <= 25 deg

            GazeLockState g1 = detector.EvaluateGazeDwell(player, forward, target, 0.5f, isStill: true, requiredDwellSeconds: 1.5f);
            Assert.IsTrue(g1.inRange);
            Assert.IsTrue(g1.inCone);
            Assert.IsFalse(g1.locked);
            Assert.IsFalse(g1.cancelled);
            Assert.AreEqual(0.5f, g1.dwellSeconds, 1e-4f);

            GazeLockState g2 = detector.EvaluateGazeDwell(player, forward, target, 0.5f, isStill: true, requiredDwellSeconds: 1.5f);
            Assert.IsFalse(g2.locked);
            Assert.AreEqual(1.0f, g2.dwellSeconds, 1e-4f);

            GazeLockState g3 = detector.EvaluateGazeDwell(player, forward, target, 0.5f, isStill: true, requiredDwellSeconds: 1.5f);
            Assert.IsTrue(g3.inRange);
            Assert.IsTrue(g3.inCone);
            Assert.IsTrue(g3.locked);
            Assert.IsFalse(g3.cancelled);
            Assert.AreEqual(1.5f, g3.dwellSeconds, 1e-4f);
        }

        [Test]
        public void GazeDwell_HysteresisHoldsUpTo235mAndCancelsImmediatelyBeyond235m()
        {
            var detector = new SpatialMotionDetector();
            Vector3 forward = Vector3.forward;
            Vector3 target = new Vector3(0f, 1.6f, 2.0f);

            // Engage within 2.0m (distance = 1.6m)
            GazeLockState engage = detector.EvaluateGazeDwell(new Vector3(0f, 1.6f, 0.4f), forward, target, 0.4f, isStill: true);
            Assert.IsTrue(engage.inRange);
            Assert.IsFalse(engage.cancelled);

            // Step back slightly to 2.25m (inside 2.0m..2.35m hysteresis band) => still holding dwell
            GazeLockState hold = detector.EvaluateGazeDwell(new Vector3(0f, 1.6f, -0.25f), forward, target, 0.4f, isStill: true);
            Assert.IsTrue(hold.inRange);
            Assert.IsFalse(hold.cancelled);
            Assert.AreEqual(0.8f, hold.dwellSeconds, 1e-4f);

            // Walk away to 2.40m (> 2.35m) => immediate cancel!
            GazeLockState cancel = detector.EvaluateGazeDwell(new Vector3(0f, 1.6f, -0.40f), forward, target, 0.4f, isStill: true);
            Assert.IsTrue(cancel.cancelled);
            Assert.IsFalse(cancel.locked);
            Assert.AreEqual(0f, cancel.dwellSeconds, 1e-4f);
        }

        [Test]
        public void GazeDwell_HysteresisHoldsUpTo32DegAndCancelsImmediatelyBeyond32Deg()
        {
            var detector = new SpatialMotionDetector();
            Vector3 player = new Vector3(0f, 1.6f, 0f);
            Vector3 target = new Vector3(0f, 1.6f, 1.5f);

            // Engage at 10 deg (<= 25 deg)
            Vector3 fwd10 = Quaternion.Euler(0f, 10f, 0f) * Vector3.forward;
            GazeLockState engage = detector.EvaluateGazeDwell(player, fwd10, target, 0.5f, isStill: true);
            Assert.IsTrue(engage.inCone);
            Assert.IsFalse(engage.cancelled);

            // Drift aim to 29 deg (inside 25..32 deg hysteresis band) => still holds
            Vector3 fwd29 = Quaternion.Euler(0f, 29f, 0f) * Vector3.forward;
            GazeLockState hold = detector.EvaluateGazeDwell(player, fwd29, target, 0.5f, isStill: true);
            Assert.IsTrue(hold.inCone);
            Assert.IsFalse(hold.cancelled);
            Assert.AreEqual(1.0f, hold.dwellSeconds, 1e-4f);

            // Look away to 36 deg (> 32 deg) => immediate cancel!
            Vector3 fwd36 = Quaternion.Euler(0f, 36f, 0f) * Vector3.forward;
            GazeLockState cancel = detector.EvaluateGazeDwell(player, fwd36, target, 0.5f, isStill: true);
            Assert.IsTrue(cancel.cancelled);
            Assert.IsFalse(cancel.locked);
            Assert.AreEqual(0f, cancel.dwellSeconds, 1e-4f);
        }

        [Test]
        public void GazeDwell_CancelsImmediatelyWhenPlayerStopsBeingStill()
        {
            var detector = new SpatialMotionDetector();
            Vector3 player = new Vector3(0f, 1.6f, 0f);
            Vector3 target = new Vector3(0f, 1.6f, 1.2f);

            GazeLockState engage = detector.EvaluateGazeDwell(player, Vector3.forward, target, 0.6f, isStill: true);
            Assert.AreEqual(0.6f, engage.dwellSeconds, 1e-4f);
            Assert.IsFalse(engage.cancelled);

            GazeLockState moved = detector.EvaluateGazeDwell(player, Vector3.forward, target, 0.2f, isStill: false);
            Assert.IsTrue(moved.cancelled);
            Assert.AreEqual(0f, moved.dwellSeconds, 1e-4f);
        }

        // =================================================================== SpatialMotionDetector: Hardware Volume Buttons

        [Test]
        public void HardwareButtons_VolumeUpMapsToBatterySwapWith2sCooldown()
        {
            var detector = new SpatialMotionDetector();

            Assert.AreEqual(HardwareAction.BatterySwapOrQuickUse, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeUp, 1.0f));
            Assert.AreEqual(HardwareAction.None, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeUp, 2.5f));
            Assert.AreEqual(HardwareAction.BatterySwapOrQuickUse, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeUp, 3.0f));
        }

        [Test]
        public void HardwareButtons_VolumeDownMapsToCaptureProofWith15sCooldownIndependentOfVolumeUp()
        {
            var detector = new SpatialMotionDetector();

            // Press VolumeUp at t=1.0s
            Assert.AreEqual(HardwareAction.BatterySwapOrQuickUse, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeUp, 1.0f));

            // VolumeDown immediately at t=1.1s MUST still fire independently
            Assert.AreEqual(HardwareAction.CaptureProof, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeDown, 1.1f));

            // VolumeDown within 1.5s cooldown => None
            Assert.AreEqual(HardwareAction.None, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeDown, 2.2f));

            // VolumeDown after 1.5s cooldown (2.65 >= 2.6) => fires
            Assert.AreEqual(HardwareAction.CaptureProof, detector.EvaluateHardwareButton(HardwareVolumeButton.VolumeDown, 2.65f));
        }

        // =================================================================== SpatialHandsFreeLogic: Charge Telegraph

        [Test]
        public void ChargeTelegraph_DetectsAttackTargetingLocalPlayerOnly()
        {
            var snap = new JObject
            {
                ["you"] = new JObject { ["id"] = "p2" },
                ["haunt"] = new JObject
                {
                    ["attacks"] = new JArray
                    {
                        new JObject { ["targetId"] = "p1", ["hitInMs"] = 900 },
                        new JObject { ["targetId"] = "p2", ["hitInMs"] = 1400 }
                    }
                }
            };

            Assert.IsTrue(SpatialHandsFreeLogic.HasActiveChargeTarget(snap, null, out float hitSec));
            Assert.AreEqual(1.4f, hitSec, 1e-3f);

            Assert.IsFalse(SpatialHandsFreeLogic.HasActiveChargeTarget(snap, "p3", out _));
            Assert.IsFalse(SpatialHandsFreeLogic.HasActiveChargeTarget(null, "p2", out _));
        }

        // =================================================================== GameTypeOverlayLogic: All 11 Game Types

        [Test]
        public void GameTypeLogic_ParsesAllElevenLockedGameTypesAndProducesNonEmptyDirectives()
        {
            string[] all11 =
            {
                "hide_and_seek",
                "sardines",
                "duck_duck_goose",
                "freeze_tag",
                "zombie_lava",
                "scavenger_hunt",
                "obstacle_trap",
                "spreading_gas",
                "tag",
                "mafia",
                "red_light_green_light"
            };

            Assert.AreEqual(11, GameTypeOverlayLogic.AllLockedGameTypes.Length);

            for (int i = 0; i < all11.Length; i++)
            {
                string id = all11[i];
                var snap = new JObject
                {
                    ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "center", ["downed"] = false },
                    ["haunt"] = new JObject
                    {
                        ["phase"] = "R1",
                        ["gameType"] = id,
                        ["gameTypeState"] = new JObject
                        {
                            ["lightState"] = "GREEN"
                        }
                    }
                };

                GameTypeOverlayView view = GameTypeOverlayLogic.Parse(snap);
                Assert.IsTrue(view.hasGameType, "Failed hasGameType for " + id);
                Assert.AreEqual(id, view.gameTypeId);
                Assert.IsFalse(string.IsNullOrEmpty(view.gameName), "Missing gameName for " + id);

                string directive = GameTypeOverlayLogic.BuildHandsFreeDirective(view);
                Assert.IsFalse(string.IsNullOrEmpty(directive), "Missing directive for " + id);

                string badge = GameTypeOverlayLogic.FormatBadge(view);
                Assert.IsFalse(string.IsNullOrEmpty(badge), "Missing badge for " + id);
            }
        }

        [Test]
        public void GameTypeLogic_RedYellowGreenLightDirectivesRemainingMsAndBadges()
        {
            JObject MakeRlglSnap(string state, int remainingMs)
            {
                return new JObject
                {
                    ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "hall" },
                    ["haunt"] = new JObject
                    {
                        ["phase"] = "R1",
                        ["gameType"] = new JObject
                        {
                            ["id"] = "red_light_green_light",
                            ["lightState"] = state,
                            ["lightRemainingMs"] = remainingMs
                        }
                    }
                };
            }

            GameTypeOverlayView red = GameTypeOverlayLogic.Parse(MakeRlglSnap("RED", 3200));
            Assert.AreEqual("RED", red.lightState);
            Assert.AreEqual(3200, red.lightRemainingMs);
            Assert.AreEqual("RED LIGHT — HOLD PHONE STILL!", GameTypeOverlayLogic.BuildHandsFreeDirective(red));
            Assert.AreEqual("RED LIGHT", GameTypeOverlayLogic.FormatBadge(red));

            GameTypeOverlayView yellow = GameTypeOverlayLogic.Parse(MakeRlglSnap("yellow", 900));
            Assert.AreEqual("YELLOW", yellow.lightState);
            Assert.AreEqual(900, yellow.lightRemainingMs);
            Assert.AreEqual("YELLOW LIGHT — SLOW DOWN NOW", GameTypeOverlayLogic.BuildHandsFreeDirective(yellow));
            Assert.AreEqual("YELLOW LIGHT", GameTypeOverlayLogic.FormatBadge(yellow));

            GameTypeOverlayView green = GameTypeOverlayLogic.Parse(MakeRlglSnap("GREEN", 4500));
            Assert.AreEqual("GREEN", green.lightState);
            Assert.AreEqual(4500, green.lightRemainingMs);
            Assert.AreEqual("GREEN — MOVE TO OBJECTIVE", GameTypeOverlayLogic.BuildHandsFreeDirective(green));
            Assert.AreEqual("GREEN LIGHT", GameTypeOverlayLogic.FormatBadge(green));
        }

        [Test]
        public void GameTypeLogic_ClassifiesLavaGasTrapRelicSafeRingsWithPriorityDeduplicationAnd12SlotCap()
        {
            var snap = new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "n1" },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R2",
                    ["gameType"] = "zombie_lava",
                    ["gameTypeState"] = new JObject
                    {
                        ["lavaNodes"] = new JArray { "n1", "n2" },
                        ["gasNodes"] = new JArray { "n2", "n3" }, // n2 overlaps lava => lava wins
                        ["trapNodes"] = new JArray { "n4", "n5" },
                        ["relicNodes"] = new JArray { "n6", "n7", "n8" },
                        ["safeNodes"] = new JArray { "n9", "n10", "n11", "n12", "n13", "n14", "n15" }
                    }
                }
            };

            GameTypeOverlayView view = GameTypeOverlayLogic.Parse(snap);
            Assert.IsTrue(view.inHazard); // myNodeId == "n1" which is in lavaNodes

            List<FloorRingAssignment> rings = GameTypeOverlayLogic.ClassifyFloorRings(view, 12);
            Assert.AreEqual(12, rings.Count, "Must cap to recycled 12-slot pool");

            Assert.AreEqual("n1", rings[0].nodeId);
            Assert.AreEqual(GameTypeRingKind.Lava, rings[0].kind);
            Assert.AreEqual("n2", rings[1].nodeId);
            Assert.AreEqual(GameTypeRingKind.Lava, rings[1].kind); // lava beats gas on n2
            Assert.AreEqual("n3", rings[2].nodeId);
            Assert.AreEqual(GameTypeRingKind.Gas, rings[2].kind);
            Assert.AreEqual("n4", rings[3].nodeId);
            Assert.AreEqual(GameTypeRingKind.Trap, rings[3].kind);
            Assert.AreEqual("n6", rings[5].nodeId);
            Assert.AreEqual(GameTypeRingKind.Relic, rings[5].kind);
            Assert.AreEqual("n9", rings[8].nodeId);
            Assert.AreEqual(GameTypeRingKind.Safe, rings[8].kind);
        }

        [Test]
        public void GameTypeLogic_MafiaPrivacyNeverExposesOtherPlayersTraitorStatus()
        {
            // Innocent player's snapshot — even if rogue/leaked fields exist in haunt or players[],
            // GameTypeOverlayLogic MUST read isTraitor strictly from you.gameType only.
            var innocentSnap = new JObject
            {
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "hall",
                    ["gameType"] = new JObject { ["isTraitor"] = false, ["role"] = "innocent" }
                },
                ["players"] = new JArray
                {
                    new JObject { ["id"] = "p1", ["isTraitor"] = false },
                    new JObject { ["id"] = "p2", ["isTraitor"] = true, ["role"] = "traitor" }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "mafia",
                    ["gameTypeState"] = new JObject
                    {
                        ["traitorId"] = "p2",
                        ["traitors"] = new JArray { "p2" },
                        ["meetingActive"] = false
                    }
                }
            };

            GameTypeOverlayView innocentView = GameTypeOverlayLogic.Parse(innocentSnap);
            Assert.AreEqual("mafia", innocentView.gameTypeId);
            Assert.IsFalse(innocentView.isTraitor, "Non-traitor must never be marked traitor");
            string innocentCue = GameTypeOverlayLogic.BuildHandsFreeDirective(innocentView);
            Assert.IsFalse(innocentCue.Contains("p2"), "Directive must never leak another player's ID");
            Assert.IsFalse(innocentCue.Contains("TRAITOR"), "Innocent player must not see traitor cue");

            // Traitor's own private view (strictly from you.gameType)
            var traitorSnap = new JObject
            {
                ["you"] = new JObject
                {
                    ["id"] = "p2",
                    ["nodeId"] = "hall",
                    ["gameType"] = new JObject { ["isTraitor"] = true }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "mafia",
                    ["gameTypeState"] = new JObject { ["meetingActive"] = false }
                }
            };

            GameTypeOverlayView traitorView = GameTypeOverlayLogic.Parse(traitorSnap);
            Assert.IsTrue(traitorView.isTraitor);
            string traitorCue = GameTypeOverlayLogic.BuildHandsFreeDirective(traitorView);
            Assert.AreEqual("STAY UNSEEN · SABOTAGE ALONE", traitorCue);
            Assert.IsFalse(traitorCue.Contains("TRAITOR"), "Low-profile cue must not scream TRAITOR to shoulder-surfers");
        }

        [Test]
        public void GameTypeLogic_ParsesRealGetPublicStateFixtureWithGameTypeKeyAndExactFields()
        {
            // Fixture mirrors Track A game-types.js:getPublicState() output directly
            var rlglSnap = JObject.Parse(@"{
                ""you"": { ""id"": ""p1"", ""nodeId"": ""hall"", ""downed"": false },
                ""haunt"": {
                    ""phase"": ""R2"",
                    ""gameType"": {
                        ""gameType"": ""red_light_green_light"",
                        ""gameIndex"": 11,
                        ""gameName"": ""Red Light / Green Light"",
                        ""active"": true,
                        ""paused"": false,
                        ""lightState"": ""RED"",
                        ""lightRemainingMs"": 2750,
                        ""gooseTargetId"": ""p1"",
                        ""frozenPlayerIds"": [""p1"", ""p2""],
                        ""zombiePlayerIds"": [""p1""]
                    }
                }
            }");

            GameTypeOverlayView view = GameTypeOverlayLogic.Parse(rlglSnap);
            Assert.IsTrue(view.hasGameType);
            Assert.AreEqual("red_light_green_light", view.gameTypeId);
            Assert.AreEqual("Red Light / Green Light", view.gameName);
            Assert.IsTrue(view.active);
            Assert.IsFalse(view.paused);
            Assert.AreEqual("RED", view.lightState);
            Assert.AreEqual(2750, view.lightRemainingMs);
            Assert.IsTrue(view.isGoose);
            Assert.IsTrue(view.frozen);
            Assert.IsTrue(view.anyTeammateFrozen);
            Assert.IsTrue(view.isZombie);
            Assert.AreEqual("RED LIGHT — HOLD PHONE STILL!", GameTypeOverlayLogic.BuildHandsFreeDirective(view));
            Assert.AreEqual("RED LIGHT", GameTypeOverlayLogic.FormatBadge(view));

            // Verify paused=true and active=false parse accurately on Mafia object fixture
            var mafiaPausedSnap = JObject.Parse(@"{
                ""you"": { ""id"": ""p2"", ""nodeId"": ""spine"", ""gameType"": { ""isTraitor"": true } },
                ""haunt"": {
                    ""phase"": ""R1"",
                    ""gameType"": {
                        ""gameType"": ""mafia"",
                        ""gameIndex"": 9,
                        ""gameName"": ""Mafia / Among Us"",
                        ""active"": false,
                        ""paused"": true
                    }
                }
            }");

            GameTypeOverlayView mafiaView = GameTypeOverlayLogic.Parse(mafiaPausedSnap);
            Assert.IsTrue(mafiaView.hasGameType);
            Assert.AreEqual("mafia", mafiaView.gameTypeId);
            Assert.AreEqual("Mafia / Among Us", mafiaView.gameName);
            Assert.IsFalse(mafiaView.active);
            Assert.IsTrue(mafiaView.paused);
            Assert.IsTrue(mafiaView.isTraitor);
            Assert.AreEqual("STAY UNSEEN · SABOTAGE ALONE", GameTypeOverlayLogic.BuildHandsFreeDirective(mafiaView));
        }

        [Test]
        public void GameTypeLogic_DirectivesCoverFloodLavaHideFreezeTrapAndMalformedInputSafety()
        {
            // Spreading gas / rising flood
            var flood = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "a" },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "spreading_gas",
                    ["gameTypeState"] = new JObject { ["gasNodes"] = new JArray { "a" }, ["safeNodes"] = new JArray { "b" } }
                }
            });
            Assert.AreEqual("RISING FLOOD — WALK TO DRY NODE", GameTypeOverlayLogic.BuildHandsFreeDirective(flood));

            // Floor is lava
            var lava = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "a" },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "zombie_lava",
                    ["gameTypeState"] = new JObject { ["lavaNodes"] = new JArray { "a" } }
                }
            });
            Assert.AreEqual("FLOOR IS LAVA — STEP OFF HAZARD", GameTypeOverlayLogic.BuildHandsFreeDirective(lava));

            // Hide and seek
            var hide = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["gameType"] = new JObject { ["concealed"] = false, ["isIt"] = false } },
                ["haunt"] = new JObject { ["phase"] = "R1", ["gameType"] = "hide_and_seek" }
            });
            Assert.AreEqual("HOLD STILL TO HIDE", GameTypeOverlayLogic.BuildHandsFreeDirective(hide));

            // Freeze tag rescuer
            var freeze = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["gameType"] = new JObject { ["frozen"] = false, ["isIt"] = false } },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "freeze_tag",
                    ["gameTypeState"] = new JObject { ["frozenPlayers"] = new JArray { "p2" } }
                }
            });
            Assert.IsTrue(freeze.anyTeammateFrozen);
            Assert.AreEqual("WALK TO FROZEN TEAMMATE TO THAW", GameTypeOverlayLogic.BuildHandsFreeDirective(freeze));

            // Obstacle trap
            var trap = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "safe" },
                ["haunt"] = new JObject
                {
                    ["phase"] = "R1",
                    ["gameType"] = "obstacle_trap",
                    ["gameTypeState"] = new JObject { ["trapNodes"] = new JArray { "door" } }
                }
            });
            Assert.AreEqual("SIDESTEP OR CROUCH PAST TRAP", GameTypeOverlayLogic.BuildHandsFreeDirective(trap));

            // Null / malformed safety
            GameTypeOverlayView fromNull = GameTypeOverlayLogic.Parse(null);
            Assert.IsFalse(fromNull.hasGameType);
            Assert.AreEqual("", GameTypeOverlayLogic.BuildHandsFreeDirective(fromNull));

            GameTypeOverlayView malformed = GameTypeOverlayLogic.Parse(new JObject
            {
                ["you"] = "bad",
                ["haunt"] = new JObject
                {
                    ["gameType"] = 999,
                    ["gameTypeState"] = new JObject
                    {
                        ["lightRemainingMs"] = "soon",
                        ["lavaNodes"] = "not-an-array"
                    }
                }
            });
            Assert.IsFalse(malformed.hasGameType);
            Assert.AreEqual(0, malformed.lightRemainingMs);
            Assert.IsEmpty(malformed.lavaNodes);
        }
    }
}
#endif
