using NUnit.Framework;
using UnityEngine;

namespace Haunt.VisualSuite.Tests
{
    public sealed class WizardHandTests
    {
        [Test]
        public void ThreeFingerPoseDebouncesAndOnlyFiresOnceWhileHeld()
        {
            var hand = new WizardHand();
            Vector3[] landmarks = ThreeFingers();
            Assert.That(hand.Push(landmarks, 0f), Is.True);
            Assert.That(hand.LevitationStarted, Is.False);
            Assert.That(hand.Push(landmarks, .04f), Is.True);
            Assert.That(hand.LevitationStarted, Is.True);
            for (int sample = 2; sample <= 20; sample++)
            {
                Assert.That(hand.Push(landmarks, sample * .04f), Is.True);
                Assert.That(hand.LevitationStarted, Is.False);
            }
        }

        [TestCase(8, .60f)]
        [TestCase(12, 1.45f)]
        public void BothPinchFingersAreScaleInvariantAndHysteretic(int finger, float scale)
        {
            var hand = new WizardHand();
            Vector3[] pose = ThreeFingers();
            for (int i = 0; i < pose.Length; i++)
                pose[i] = new Vector3(.5f, .5f, 0f) + (pose[i] - new Vector3(.5f, .5f, 0f)) * scale;
            float palmScale = (Vector3.Distance(pose[0], pose[9]) + Vector3.Distance(pose[5], pose[17])) * .5f;

            pose[4] = pose[finger] + Vector3.up * palmScale * .18f;
            Assert.That(hand.Push(pose, 0f), Is.True);
            Assert.That(hand.PinchStarted, Is.True);
            Assert.That(hand.PinchFinger, Is.EqualTo(finger));

            pose[4] = pose[finger] + Vector3.up * palmScale * .34f;
            hand.Push(pose, .04f);
            Assert.That(hand.Pinching, Is.True);
            Assert.That(hand.PinchStarted, Is.False);

            pose[4] = pose[finger] + Vector3.up * palmScale * .65f;
            hand.Push(pose, .06f);
            Assert.That(hand.PinchEnded, Is.True);
            Assert.That(hand.Flicked, Is.True);
        }

        [Test]
        public void StaleOrMalformedFramesDoNotReplaceTheLastGoodPose()
        {
            var hand = new WizardHand();
            Vector3[] valid = ThreeFingers();
            Assert.That(hand.Push(valid, 10f), Is.True);
            Vector3 palm = hand.Palm;
            Assert.That(hand.Push(new Vector3[20], 10.01f), Is.False);
            Assert.That(hand.Push(new Vector3[21], 10.01f), Is.False);
            Assert.That(hand.Push(valid, 10f), Is.False);
            Assert.That(hand.Push(valid, float.PositiveInfinity), Is.False);
            valid[7].z = float.NaN;
            Assert.That(hand.Push(valid, 10.03f), Is.False);
            Assert.That(hand.Palm, Is.EqualTo(palm));
            Assert.That(hand.Push(ThreeFingers(), 10.04f), Is.True);
        }

        [Test]
        public void RecoveryAfterLostTrackingDoesNotFireAVelocityFlick()
        {
            var hand = new WizardHand();
            hand.Push(ThreeFingers(), 0f);
            Vector3[] offset = ThreeFingers();
            for (int i = 0; i < offset.Length; i++)
                offset[i] += new Vector3(.32f, 0f, 0f);
            Assert.That(hand.Push(offset, .4f), Is.True);
            Assert.That(hand.Flicked, Is.False);
            Assert.That(hand.LevitationStarted, Is.False);
        }

        private static Vector3[] ThreeFingers()
        {
            var pose = new Vector3[WizardHand.LandmarkCount];
            pose[0] = new Vector3(.50f, .60f);
            pose[1] = new Vector3(.455f, .555f);
            pose[2] = new Vector3(.44f, .54f);
            pose[3] = new Vector3(.46f, .53f);
            pose[4] = new Vector3(.48f, .53f);
            for (int finger = 0; finger < 3; finger++)
            {
                float x = .445f + finger * .051f;
                for (int joint = 0; joint < 4; joint++)
                    pose[5 + finger * 4 + joint] = new Vector3(x, .500f - joint * .036f);
            }
            pose[17] = new Vector3(.594f, .51f);
            pose[18] = new Vector3(.605f, .49f);
            pose[19] = new Vector3(.614f, .52f);
            pose[20] = new Vector3(.59f, .54f);
            return pose;
        }
    }
}
