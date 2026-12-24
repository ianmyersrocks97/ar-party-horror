using System;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class NightmareScaresTests
    {
        [Test]
        public void BobbleSpring_RespondsToMotionAndStaysBounded()
        {
            var spring = new BobbleSpring();
            spring.Step(0.02f, Vector3.zero, 0f);
            for (int i = 1; i <= 20; i++)
                spring.Step(0.02f, new Vector3(i * 0.08f, Mathf.Sin(i * 0.4f) * 0.05f, 0f), i * 0.02f);

            Assert.Greater(spring.TiltDegrees.magnitude, 0.5f);
            Assert.LessOrEqual(spring.TiltDegrees.magnitude, BobbleSpring.MaxTiltDegrees + 0.01f);
            Assert.LessOrEqual(Mathf.Abs(spring.BobMeters), BobbleSpring.MaxBobMeters + 0.001f);
        }

        [Test]
        public void MirrorHeadLogic_ReflectsLookOutwardAndScalesHorrorWithSanity()
        {
            Vector3 look = MirrorHeadLogic.ReflectedLook(Vector3.forward, Vector3.back, Vector3.forward * 2f, Vector3.zero);
            Assert.Greater(Vector3.Dot(look, Vector3.back), 0.2f);

            MirrorHeadLogic.HorrorOf(100, 1, false, out float calmTurn, out float calmEyes, out _, out _);
            MirrorHeadLogic.HorrorOf(35, 3, false, out float dreadTurn, out float dreadEyes, out float dreadDesat, out float dreadWarp);
            Assert.Less(dreadTurn, calmTurn);
            Assert.Greater(dreadEyes, calmEyes);
            Assert.Greater(dreadDesat, 0.5f);
            Assert.Greater(dreadWarp, 0.3f);

            MirrorHeadLogic.HorrorOf(30, 3, true, out float kidTurn, out float kidEyes, out float kidDesat, out float kidWarp);
            Assert.AreEqual(0f, kidEyes);
            Assert.AreEqual(0f, kidDesat);
            Assert.AreEqual(0f, kidWarp);
            Assert.Greater(kidTurn, 5f);
        }

        [Test]
        public void DreadStateMachine_EntersEarnedSilenceSupportsFalseReliefAndAvoidsRepeats()
        {
            var fsm = new DreadStateMachine();
            Assert.AreEqual(DreadState.Calm, fsm.State);
            bool sawHush = false, sawStrike = false;
            for (int i = 0; i < 600; i++)
            {
                fsm.Step(0.1f, 3, 0.8f, true, 0.7f, out _);
                if (fsm.WantsSilence) sawHush = true;
                if (fsm.State == DreadState.Strike) sawStrike = true;
            }
            Assert.IsTrue(sawHush, "Expected DreadStateMachine to enter Hush (SetSilence)");
            Assert.IsTrue(sawStrike, "Expected DreadStateMachine to reach Strike");

            fsm.Reset();
            while (fsm.State != DreadState.Hush) fsm.Step(0.25f, 3, 0.9f, true, 0.1f, out _);
            while (fsm.State == DreadState.Hush) fsm.Step(0.25f, 3, 0.9f, true, 0.1f, out _);
            Assert.AreEqual(DreadState.Aftermath, fsm.State);

            // Equal weights should distribute across channels instead of always picking audio.
            var fv = FearVector.Default;
            string p1 = DreadStateMachine.PickStrikeChannel(fv, "audio", 0.5f);
            string p2 = DreadStateMachine.PickStrikeChannel(fv, p1, 0.85f);
            Assert.AreNotEqual("audio", p1);
            Assert.AreNotEqual(p1, p2);
        }

        [Test]
        public void FearVector_ReinforcesEffectiveChannelAndPivotsOnHabituation()
        {
            var fv = FearVector.Default;
            fv.RecordOutcome("peripheral", true, 0.6f);
            Assert.AreEqual("peripheral", fv.StrongestChannel());

            float beforeAudio = fv.audio;
            fv.RecordOutcome("peripheral", false, -1f);
            fv.RecordOutcome("peripheral", false, -1f);
            fv.RecordOutcome("peripheral", false, -1f);
            Assert.Greater(fv.audio, beforeAudio);
        }

        [Test]
        public void PeripheralStalkerLogic_FitsInsidePortraitFovAndVanishesWhenLookedAt()
        {
            // Portrait phone projection: 60 deg vertical FOV, 9:16 aspect -> ~18.7 deg half horizontal FOV.
            Matrix4x4 portraitProj = Matrix4x4.Perspective(60f, 9f / 16f, 0.1f, 50f);
            float halfH = PeripheralStalkerLogic.HalfHorizontalDegrees(portraitProj);
            Assert.Greater(halfH, 16f);
            Assert.Less(halfH, 21f);

            Vector3 dir = PeripheralStalkerLogic.PeripheralDirection(Vector3.forward, 1, 0.5f, halfH);
            float spawnAngle = Vector3.Angle(Vector3.forward, dir);
            Assert.Less(spawnAngle, halfH, "Spawn must be visibly inside the portrait viewport");
            Assert.Greater(spawnAngle, halfH * PeripheralStalkerLogic.VanishShare);
            Assert.IsFalse(PeripheralStalkerLogic.CaughtInDirectGaze(Vector3.zero, Vector3.forward, dir * 2.5f, halfH));
            Assert.IsTrue(PeripheralStalkerLogic.CaughtInDirectGaze(Vector3.zero, dir, dir * 2.5f, halfH));
        }

        [Test]
        public void PeerHeadMath_CanonicalForwardIsMinusZAndSmoothingSnapsTeleports()
        {
            Assert.AreEqual(Vector3.back, PeerHeadMath.CanonicalForwardFromRotation(Quaternion.identity));
            Vector3 rotated = PeerHeadMath.CanonicalForwardFromRotation(Quaternion.Euler(0f, 90f, 0f));
            Assert.Less(Vector3.Distance(rotated, Vector3.left), 0.001f);

            Vector3 smooth = PeerHeadMath.SmoothPosition(Vector3.zero, new Vector3(0.5f, 0f, 0f), true, 0.05f);
            Assert.Greater(smooth.x, 0.05f);
            Assert.Less(smooth.x, 0.45f);

            Vector3 snapped = PeerHeadMath.SmoothPosition(Vector3.zero, new Vector3(2.5f, 0f, 0f), true, 0.05f);
            Assert.AreEqual(2.5f, snapped.x, 0.001f);
        }

        [Test]
        public void BadgeSelfie_ComputesAspectAccurateHalfUAndGeneratesGuide()
        {
            float halfU = BadgeSelfie.HalfUForHead(0.16f, 0.05f, -0.05f, 1.41f);
            Assert.GreaterOrEqual(halfU, 0.16f);
            Assert.LessOrEqual(halfU, 0.22f);

            Texture2D guide = BadgeSelfie.AlignmentGuide(256, 182);
            Assert.IsNotNull(guide);
            Assert.AreEqual(256, guide.width);
            Assert.AreEqual(182, guide.height);
            Color32 eyePx = guide.GetPixel(128, Mathf.RoundToInt(BadgeSelfie.EyeUvY * 182));
            Assert.Greater(eyePx.a, 0);
        }

        [Test]
        public void BagState_ParsesDirectorCuesAndPlayerFacePhoto()
        {
            var snap = JObject.Parse(@"{
                ""bagVersion"": 1,
                ""players"": [{ ""id"": ""p2"", ""name"": ""Sam"", ""facePhoto"": ""abc123face"" }],
                ""you"": {
                    ""bag"": {
                        ""sanity"": 48,
                        ""cues"": [{ ""id"": 7, ""kind"": ""behind_friend"", ""targetId"": ""p2"", ""targetName"": ""Sam"", ""intensity"": 0.95 }]
                    }
                }
            }");
            BagState bag = BagState.Read(snap);
            Assert.IsNotNull(bag);
            Assert.AreEqual(1, bag.cues.Count);
            Assert.AreEqual("behind_friend", bag.cues[0].kind);
            Assert.AreEqual("p2", bag.cues[0].targetId);
            Assert.AreEqual("abc123face", BagState.FacePhotoOf((JObject)((JArray)snap["players"])[0]));
        }
    }
}
