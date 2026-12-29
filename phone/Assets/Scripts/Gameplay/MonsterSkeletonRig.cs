using System;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Hybrid MotionBricks skeletal animator for rigged humanoid MonsterBody sculpts.
    /// - Option A (Primary): smoothly interpolates 23-bone SOMA poses streamed live from the LAN host MotionBricks GPU sidecar.
    /// - Option B (Automatic Backup): seamlessly crossfades (0.25s) into the compact offline MotionBricks-baked horror bank
    ///   whenever live streaming is absent, unavailable, or paused on a non-GPU host.
    /// Uses bone-roll-invariant rest-pose delta application so any FBX rig orientation deforms with zero limb twist.
    /// </summary>
    public sealed class MonsterSkeletonRig
    {
        private readonly MonsterCreatureRig creature;
        private readonly Transform[] bones = new Transform[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] restModelRot = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] restLocalRot = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] liveQuats = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] bankQuats = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] blendedQuats = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] appliedDelta = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly Quaternion[] appliedModelRot = new Quaternion[MonsterPoseBank.BoneCount];

        private Vector3 hipsRestLocalPos;
        private Quaternion hipsParentRestModelRot = Quaternion.identity;
        private float liveWeight;
        private float lastLiveHipY;
        private byte lastLiveMask;
        private bool hasLastLive;
        private float styleBlend = 1f;
        private string activeStyle = "idle";
        private string prevStyle = "idle";
        private float styleStart, previousStart;
        private readonly Quaternion[] prevBankQuats = new Quaternion[MonsterPoseBank.BoneCount];
        private readonly float heightScale;

        public bool IsValid { get; }
        public bool UsingLiveStream => liveWeight > 0.5f;
        public byte LastFootContacts { get; private set; }

        public MonsterSkeletonRig(Transform modelRoot, float targetHeight, string key = null)
        {
            heightScale = Mathf.Clamp(targetHeight / 1.75f, 0.45f, 1.45f);
            if (modelRoot == null) return;

            int found = 0;
            Transform[] all = modelRoot.GetComponentsInChildren<Transform>(true);
            if (key == "m-wolf" || key == "cerberus" || key == "m-hound" || key == "m-bat")
            {
                creature = new MonsterCreatureRig(modelRoot, all, key);
                IsValid = creature.IsValid;
                return;
            }
            Quaternion invRoot = Quaternion.Inverse(modelRoot.rotation);

            for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
            {
                string want = MonsterPoseBank.BoneNames[i];
                Transform match = null;
                for (int k = 0; k < all.Length; k++)
                {
                    if (string.Equals(all[k].name, want, StringComparison.Ordinal))
                    {
                        match = all[k];
                        break;
                    }
                }
                bones[i] = match;
                liveQuats[i] = bankQuats[i] = prevBankQuats[i] = blendedQuats[i] = Quaternion.identity;
                appliedDelta[i] = appliedModelRot[i] = Quaternion.identity;
                if (match != null)
                {
                    found++;
                    restModelRot[i] = invRoot * match.rotation;
                    restLocalRot[i] = match.localRotation;
                }
                else
                {
                    restModelRot[i] = Quaternion.identity;
                    restLocalRot[i] = Quaternion.identity;
                }
            }

            if (bones[0] != null)
            {
                hipsRestLocalPos = bones[0].localPosition;
                hipsParentRestModelRot = bones[0].parent != null
                    ? invRoot * bones[0].parent.rotation
                    : Quaternion.identity;
            }

            IsValid = found >= 15 && bones[0] != null;
        }

        public static string ChooseStyle(float moveSpeed, MonsterPosture posture, bool stunned, bool alert)
        {
            if (stunned) return "stunned";
            if (posture == MonsterPosture.FacingCorner) return "corner_freeze";
            if (posture == MonsterPosture.CrouchedPeek) return "crouch_peek";
            if (alert) return "lunge";
            if (moveSpeed > 0.72f) return "stalk";
            if (moveSpeed > 0.12f) return "shamble";
            return "idle";
        }

        public void Apply(
            float dt,
            float age,
            float moveSpeed,
            MonsterPosture posture,
            bool stunned,
            bool alert,
            float headSnapRad,
            string monsterId,
            string monsterKey,
            Vector4 reaction = default)
        {
            if (!IsValid) return;

            float now = Time.unscaledTime;
            bool hasLive = MonsterPoseStream.TrySampleLive(monsterId, monsterKey, now, out float liveHipY, out byte liveMask, liveQuats);
            if (hasLive)
            {
                lastLiveHipY = liveHipY;
                lastLiveMask = liveMask;
                hasLastLive = true;
            }
            liveWeight = Mathf.MoveTowards(liveWeight, hasLive ? 1f : 0f, dt * 4f); // 0.25s seamless crossfade

            string wantStyle = ChooseStyle(moveSpeed, posture, stunned, alert || reaction.x > .05f);
            if (!string.Equals(wantStyle, activeStyle, StringComparison.Ordinal))
            {
                prevStyle = activeStyle;
                previousStart = styleStart;
                styleStart = age - dt;
                activeStyle = wantStyle;
                styleBlend = 0f;
            }
            if (styleBlend < 1f) styleBlend = Mathf.MoveTowards(styleBlend, 1f, dt * 4f);

            bool hasBank = MonsterPoseBank.SampleClip(activeStyle, age - styleStart, out float bankHipY, out byte bankMask, bankQuats);
            if (hasBank && styleBlend < 0.999f && MonsterPoseBank.SampleClip(prevStyle, age - previousStart, out float prevHipY, out _, prevBankQuats))
            {
                bankHipY = Mathf.Lerp(prevHipY, bankHipY, styleBlend);
                for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
                    bankQuats[i] = Quaternion.Slerp(prevBankQuats[i], bankQuats[i], styleBlend);
            }

            bool blendLive = hasLastLive && liveWeight > 0.001f;
            if (!blendLive && !hasBank)
            {
                ResetToRest();
                return;
            }

            float hipOffsetY;
            if (blendLive && hasBank)
            {
                hipOffsetY = Mathf.Lerp(bankHipY, lastLiveHipY, liveWeight);
                LastFootContacts = liveWeight > 0.5f ? lastLiveMask : bankMask;
                for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
                    blendedQuats[i] = Quaternion.Slerp(bankQuats[i], liveQuats[i], liveWeight);
            }
            else if (blendLive)
            {
                hipOffsetY = lastLiveHipY;
                LastFootContacts = lastLiveMask;
                Array.Copy(liveQuats, blendedQuats, MonsterPoseBank.BoneCount);
            }
            else
            {
                hipOffsetY = bankHipY;
                LastFootContacts = bankMask;
                Array.Copy(bankQuats, blendedQuats, MonsterPoseBank.BoneCount);
            }

            if (creature != null)
            {
                creature.Apply(blendedQuats, hipOffsetY, activeStyle, dt, age, moveSpeed, headSnapRad * Mathf.Rad2Deg, reaction);
                return;
            }

            // Clip wrists can reverse at the 180 degree seam in crouch, lunge and stun.
            // Limit flexion on both live and local animation before reacting to an interaction.
            for (int hand = 10; hand <= 14; hand += 4)
            {
                float angle = Quaternion.Angle(Quaternion.identity, blendedQuats[hand]);
                float limit = 54 * Mathf.InverseLerp(180, 130, angle);
                blendedQuats[hand] = Quaternion.RotateTowards(Quaternion.identity, blendedQuats[hand], limit);
            }
            float reach = reaction.x, recoil = reaction.y, brace = reaction.z;
            blendedQuats[3] = Quaternion.Euler(8 * reach - 16 * recoil, 6 * reaction.w, -4 * brace) * blendedQuats[3];
            blendedQuats[6] = Quaternion.Euler(-6 * reach - 9 * recoil, 16 * reaction.w, 5 * recoil) * blendedQuats[6];
            for (int arm = 8; arm <= 12; arm += 4)
            {
                float side = arm == 8 ? -1 : 1;
                blendedQuats[arm] = Quaternion.Euler(-22 * reach - 14 * brace + 9 * recoil, 0, side * 8 * brace) * blendedQuats[arm];
                blendedQuats[arm+1] = Quaternion.Euler(-19 * brace - 10 * reach, 0, 0) * blendedQuats[arm+1];
            }

            // Layer uncanny flashlight neck-snap directly on Neck2 + Head bones.
            if (Mathf.Abs(headSnapRad) > 0.001f)
            {
                float deg = headSnapRad * Mathf.Rad2Deg;
                blendedQuats[5] = Quaternion.Euler(0f, deg * 0.42f, 0f) * blendedQuats[5];
                blendedQuats[6] = Quaternion.Euler(0f, deg * 0.58f, deg * 0.14f) * blendedQuats[6];
            }

            // Apply bone-roll-invariant deltas in parent-before-child order.
            for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
            {
                int p = MonsterPoseBank.BoneParents[i];
                Quaternion d = p < 0 ? blendedQuats[i] : appliedDelta[p] * blendedQuats[i];
                appliedDelta[i] = d;
                Quaternion targetModel = d * restModelRot[i];
                appliedModelRot[i] = targetModel;

                Transform b = bones[i];
                if (b == null) continue;
                Quaternion parentModel = p < 0 ? hipsParentRestModelRot : appliedModelRot[p];
                b.localRotation = Quaternion.Inverse(parentModel) * targetModel;
            }

            // Apply vertical hip drop/bounce (crouch, stalk, stride, stun slump) in local hips space.
            if (bones[0] != null)
            {
                float scaledOffset = hipOffsetY * heightScale;
                Vector3 localUp = Quaternion.Inverse(hipsParentRestModelRot) * Vector3.up;
                bones[0].localPosition = hipsRestLocalPos + localUp * scaledOffset;
            }
        }

        public void ResetToRest()
        {
            if (!IsValid) return;
            hasLastLive = false;
            liveWeight = styleStart = previousStart = 0;
            styleBlend = 1;
            activeStyle = prevStyle = "idle";
            if (creature != null) { creature.Reset(); return; }
            for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
                if (bones[i] != null) bones[i].localRotation = restLocalRot[i];
            if (bones[0] != null) bones[0].localPosition = hipsRestLocalPos;
        }
    }
}
