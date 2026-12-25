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

        [Test]
        public void MotionBricks_PoseFrameRoundTripsAndStreamFallsBackCleanly()
        {
            var quats = new Quaternion[MonsterPoseBank.BoneCount];
            for (int i = 0; i < quats.Length; i++)
                quats[i] = Quaternion.Euler(i * 3.5f - 20f, i * 2.1f, -i * 1.3f);

            byte[] encoded = MonsterPoseBank.EncodeFrame(-0.245f, 0b1010, quats);
            Assert.AreEqual(MonsterPoseBank.FrameBytes, encoded.Length);

            var decoded = new Quaternion[MonsterPoseBank.BoneCount];
            Assert.IsTrue(MonsterPoseBank.DecodeFrame(encoded, 0, out float hipY, out byte footMask, decoded));
            Assert.AreEqual(-0.245f, hipY, 0.002f);
            Assert.AreEqual(0b1010, footMask);
            for (int i = 0; i < quats.Length; i++)
                Assert.Less(Quaternion.Angle(quats[i], decoded[i]), 0.15f);

            // Live stream ingest + sample + stale timeout fallback
            MonsterPoseStream.Clear();
            var pkt = new MinotaurMonsterPoses
            {
                roomId = "r1",
                engine = "motionbricks-soma-fp16",
                monsters = new[]
                {
                    new MinotaurStreamedMonsterPose
                    {
                        id = "boss",
                        key = "minotaur",
                        style = "stalk",
                        seq = 1,
                        b64 = System.Convert.ToBase64String(encoded),
                    }
                }
            };
            MonsterPoseStream.Ingest(pkt);
            var sampled = new Quaternion[MonsterPoseBank.BoneCount];
            Assert.IsTrue(MonsterPoseStream.TrySampleLive("boss", "minotaur", Time.unscaledTime, out float sHip, out byte sFoot, sampled));
            Assert.AreEqual(-0.245f, sHip, 0.002f);
            Assert.AreEqual(0b1010, sFoot);
            Assert.IsFalse(MonsterPoseStream.TrySampleLive("boss", "minotaur", Time.unscaledTime + 1.0f, out _, out _, sampled));
            MonsterPoseStream.Clear();

            // Style selection for Option B fallback
            Assert.AreEqual("stunned", MonsterSkeletonRig.ChooseStyle(1.5f, MonsterPosture.Normal, true, true));
            Assert.AreEqual("corner_freeze", MonsterSkeletonRig.ChooseStyle(0f, MonsterPosture.FacingCorner, false, false));
            Assert.AreEqual("crouch_peek", MonsterSkeletonRig.ChooseStyle(0f, MonsterPosture.CrouchedPeek, false, false));
            Assert.AreEqual("lunge", MonsterSkeletonRig.ChooseStyle(0.5f, MonsterPosture.Normal, false, true));
            Assert.AreEqual("stalk", MonsterSkeletonRig.ChooseStyle(1.2f, MonsterPosture.Normal, false, false));
            Assert.AreEqual("shamble", MonsterSkeletonRig.ChooseStyle(0.35f, MonsterPosture.Normal, false, false));
            Assert.AreEqual("idle", MonsterSkeletonRig.ChooseStyle(0.02f, MonsterPosture.Normal, false, false));
        }

        [Test]
        public void MotionBricks_OfflineHorrorBankLoadsAllSevenClips()
        {
            Assert.IsTrue(MonsterPoseBank.HasBank, "Expected Resources/Monsters/motionbricks-horror-bank.bytes");
            Assert.GreaterOrEqual(MonsterPoseBank.ClipCount, 7);
            var outQ = new Quaternion[MonsterPoseBank.BoneCount];
            string[] styles = { "idle", "stalk", "shamble", "lunge", "crouch_peek", "corner_freeze", "stunned" };
            foreach (string s in styles)
            {
                Assert.IsTrue(MonsterPoseBank.SampleClip(s, 0.37f, out float hipY, out _, outQ), "Missing clip: " + s);
                Assert.IsFalse(float.IsNaN(hipY));
                Assert.Greater(outQ[0].x * outQ[0].x + outQ[0].y * outQ[0].y + outQ[0].z * outQ[0].z + outQ[0].w * outQ[0].w, 0.99f);

                // N6: Verify loop seam (last frame -> frame 0) has no pop (> 28 deg on any bone).
                var qEnd = new Quaternion[MonsterPoseBank.BoneCount];
                var qStart = new Quaternion[MonsterPoseBank.BoneCount];
                MonsterPoseBank.SampleClip(s, 0f, out _, out _, qStart);
                MonsterPoseBank.SampleClip(s, 100f - (1f / 30f), out _, out _, qEnd); // wrap check
                // Sample exact clip boundary using a small delta across t=0
                MonsterPoseBank.SampleClip(s, 0.001f, out _, out _, qStart);
                MonsterPoseBank.SampleClip(s, -0.001f, out _, out _, qEnd);
                float maxSeam = 0f;
                for (int b = 0; b < MonsterPoseBank.BoneCount; b++)
                    maxSeam = Mathf.Max(maxSeam, Quaternion.Angle(qStart[b], qEnd[b]));
                Assert.Less(maxSeam, 28f, $"Loop seam pop too large on {s}: {maxSeam:F1} deg");
            }
        }

        [Test]
        public void MotionBricks_AllRiggedMonstersMatchIntendedHeightWithin5Percent()
        {
            int checkedRigged = 0;
            foreach (string key in MonsterBody.Keys)
            {
                var go = new GameObject("Test_" + key);
                try
                {
                    MonsterBody body = MonsterBody.Ensure(go, key);
                    if (body == null || !body.IsRigged) continue;
                    checkedRigged++;
                    var smr = go.GetComponentInChildren<SkinnedMeshRenderer>();
                    Assert.IsNotNull(smr, "Expected SkinnedMeshRenderer on rigged monster " + key);
                    var baked = new Mesh();
                    try
                    {
                        smr.BakeMesh(baked, true);
                        Vector3[] verts = baked.vertices;
                        float minY = float.PositiveInfinity, maxY = float.NegativeInfinity;
                        Matrix4x4 l2w = smr.transform.localToWorldMatrix;
                        for (int i = 0; i < verts.Length; i++)
                        {
                            float y = l2w.MultiplyPoint3x4(verts[i]).y;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                        float actualH = maxY - minY;
                        float ratio = actualH / Mathf.Max(body.Height, 0.01f);
                        Assert.GreaterOrEqual(ratio, 0.95f, $"{key} too short: actual={actualH:F2}m expected={body.Height:F2}m");
                        Assert.LessOrEqual(ratio, 1.05f, $"{key} too tall (N1 regression): actual={actualH:F2}m expected={body.Height:F2}m");
                    }
                    finally
                    {
                        UnityEngine.Object.DestroyImmediate(baked);
                    }
                }
                finally
                {
                    UnityEngine.Object.DestroyImmediate(go);
                }
            }
            Assert.GreaterOrEqual(checkedRigged, 32, "Expected all 32+ rigged humanoid monsters to be height-verified");
        }

        [Test]
        public void BobbleHead_HatCutTracksWorldPositionInPose()
        {
            // Find any hat profession (slot == "hat" and not clip/nurse-cap) to verify N5 dynamic _Cut tracking.
            int hatIdx = -1;
            var profs = Things.Roster.professions;
            for (int i = 0; i < profs.Length; i++)
            {
                var p = profs[i];
                if (p.slot == "hat" && p.slug != "flower-clip" && p.slug != "music-clip" && p.slug != "nurse-cap")
                {
                    hatIdx = i;
                    break;
                }
            }
            Assert.GreaterOrEqual(hatIdx, 0, "Expected at least one hat profession in roster");

            var go = new GameObject("TestHatHead");
            try
            {
                var bh = go.AddComponent<BobbleHead>();
                var look = new CardLook { head = 0, hair = 0, profession = hatIdx };
                bh.Configure(look, null, 1.4f, mirroredForSelf: false);
                Assert.IsNotNull(bh.FaceMaterial);
                float cutAtZero = bh.FaceMaterial.GetFloat("_Cut");
                bh.Pose(new Vector3(0f, 1.75f, 0f), Vector3.forward, 0.016f);
                float cutAtEye = bh.FaceMaterial.GetFloat("_Cut");
                Assert.Greater(cutAtEye, cutAtZero + 1.5f, "Expected _Cut to rise with world head position so hats never clip teammates' skulls");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(go);
            }
        }
    }
}
