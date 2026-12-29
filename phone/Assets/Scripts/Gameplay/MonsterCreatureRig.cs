using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Bind-space retargeting for the fitted non-SOMA skeletons. No transforms are
    /// looked up by name during animation. All deltas start from bind, never the last pose.</summary>
    internal sealed class MonsterCreatureRig
    {
        readonly struct Joint
        {
            public readonly Transform bone;
            public readonly Vector3 point;
            readonly Quaternion rest, parentRest;

            public Joint(Transform model, Transform bone)
            {
                this.bone = bone;
                point = model.InverseTransformPoint(bone.position);
                rest = bone.localRotation;
                parentRest = Quaternion.Inverse(model.rotation) * bone.parent.rotation;
            }
            public void Bend(Quaternion delta) =>
                bone.localRotation = Quaternion.Inverse(parentRest) * delta * parentRest * rest;

            public void Aim(Transform model, Quaternion delta) =>
                bone.rotation = model.rotation * delta * parentRest * rest;
        }

        readonly Transform model;
        readonly Joint[] joints;
        readonly bool wolf, bat;
        readonly int heads;
        float crouch, lunge, stun, stride, phase, elapsed;

        // Named anatomical chains are in pairs. Left is negative X in Unity.
        static readonly string[] Dog = {
            "body","spine","neck","head","jaw",
            "upper_leg_front_left","leg_front_left","paw_front_left",
            "upper_leg_front_right","leg_front_right","paw_front_right",
            "upper_leg_rear_left","leg_rear_left","paw_rear_left",
            "upper_leg_rear_right","leg_rear_right","paw_rear_right"
        };
        static readonly string[] ExtraHeads = { "neck_left","head_left","jaw_left","neck_right","head_right","jaw_right" };
        static readonly string[] Bat = { "body","spine","neck","head","wing_left","wing_tip_left","wing_right","wing_tip_right",
            "arm_left","forearm_left","arm_right","forearm_right" };

        public MonsterCreatureRig(Transform model, Transform[] all, string key)
        {
            this.model = model;
            wolf = key == "m-wolf";
            bat = key == "m-bat";
            heads = key == "cerberus" ? 3 : 1;
            var byName = new Dictionary<string, Transform>(StringComparer.Ordinal);
            foreach (var bone in all) byName[bone.name] = bone;
            var names = new List<string>();
            if (wolf) for (int i = 0; i < 52; i++) names.Add("bone_" + i);
            else if (bat) names.AddRange(Bat);
            else
            {
                names.AddRange(Dog);
                names.Add("upper_leg_inner_left");
                names.Add("leg_inner_left");
                names.Add("paw_inner_left");
                if (heads == 3) names.AddRange(ExtraHeads);
                for (int i = 0; byName.ContainsKey("tail" + i); i++) names.Add("tail" + i);
            }
            var found = new Joint[names.Count];
            for (int i = 0; i < names.Count; i++)
            {
                if (!byName.TryGetValue(names[i], out var bone)) return;
                found[i] = new Joint(model, bone);
            }
            joints = found;
        }

        public bool IsValid => joints != null;

        public void Reset()
        {
            foreach (var joint in joints) joint.Bend(Quaternion.identity);
            SetOffset(Vector3.zero);
            crouch = lunge = stun = phase = stride = elapsed = 0;
        }

        void SetOffset(Vector3 offset) =>
            joints[0].bone.position = model.TransformPoint(joints[0].point + offset);

        static Quaternion Pitch(float degrees) => Quaternion.AngleAxis(degrees, Vector3.right);
        static Quaternion Roll(float degrees) => Quaternion.AngleAxis(degrees, Vector3.forward);
        static Quaternion Scale(Quaternion q, float weight) => Quaternion.Slerp(Quaternion.identity, q, weight);

        public void Apply(Quaternion[] soma, float hip, string style, float dt, float age,
                          float speed, float snap, Vector4 reaction)
        {
            var desired = new Vector3(style == "crouch_peek" ? 1 : 0, style == "lunge" ? 1 : 0, style == "stunned" ? 1 : 0);
            float step = dt * 4f;
            crouch = Mathf.MoveTowards(crouch, desired.x, step);
            lunge = Mathf.MoveTowards(lunge, desired.y, step);
            stun = Mathf.MoveTowards(stun, desired.z, step);
            elapsed = desired.y > 0 ? elapsed + dt : 0;
            stride = Mathf.MoveTowards(stride, Mathf.Clamp01(speed * 1.6f) * (1 - Mathf.Max(stun, crouch, lunge)), dt * 6f);
            phase = Mathf.Repeat(phase + dt * Mathf.Clamp(speed * 9f, 4f, 14f), 2f * Mathf.PI);
            float reach = lunge * Mathf.SmoothStep(0, 1, (elapsed - .18f) / .34f)
                                * (1 - Mathf.SmoothStep(0, 1, (elapsed - .8f) / .75f));
            reach = Mathf.Max(reaction.x, reach) * (1 - reaction.y);
            if (wolf) Wolf(soma, hip, snap, reach, reaction);
            else if (bat) Fly(soma, age, snap, reach, reaction);
            else Hound(soma, age, snap, reach, reaction);
        }

        void Wolf(Quaternion[] q, float hip, float snap, float reach, Vector4 cue)
        {
            // The fitted Pack Stalker has one fewer spine segment, two muzzle joints,
            // four three-joint fingers per hand and a hock below each knee.
            SetOffset(new Vector3(-.025f * lunge + .015f * stun, Mathf.Min(0, hip * .8f) - .07f * lunge,
                -.05f * crouch + .055f * lunge - .04f * cue.y));
            joints[0].Bend(Scale(q[0], .52f));
            joints[1].Bend(Scale(q[1], .55f));
            joints[2].Bend(Pitch(-13 * cue.y + 6 * cue.z) * Scale(q[2] * q[3], .64f));
            joints[3].Bend(Scale(q[4], .70f));
            joints[4].Bend(Quaternion.AngleAxis(snap * .90f + cue.w * 14, Vector3.up) * Roll(-snap * .09f)
                * Pitch(-23 * crouch - 38 * lunge - 8 * cue.y) * Scale(q[5] * q[6], .65f));
            joints[6].Bend(Pitch(12 * reach));
            Arm(23, 7, -1, q, reach, cue.z);
            Arm(7, 11, 1, q, reach, cue.z);
            Plant(44, phase);
            Plant(48, phase + Mathf.PI);
        }

        void Arm(int k, int b, int side, Quaternion[] q, float reach, float brace)
        {
            float flex = Mathf.Clamp01(stun + crouch + lunge);
            joints[k].Bend(Scale(q[b], .55f));
            joints[k+1].Bend(Pitch(-24 * crouch - 14 * lunge - (side < 0 ? 63 : 46) * reach - 29 * stun - 10 * brace)
                * Roll(side * (16 + 15 * flex)) * Scale(q[b+1], .73f));
            joints[k+2].Bend(Pitch(-12 - 28 * crouch - 17 * lunge - (side < 0 ? 13 : 10) * reach - 18 * brace)
                * Scale(q[b+2], .68f));
            joints[k+3].Bend(Pitch(8 * crouch + 12 * lunge) * Scale(q[b+3], .30f * (1 - flex)));
            var curl = Pitch(-5 * crouch + 7 * reach - 4 * stun - 6 * brace);
            for (int i = k + 4; i < k + 16; i++) joints[i].Bend(curl);
        }

        void Plant(int k, float cycle, float height = 1)
        {
            // A two-segment solve to the hock (wolf) or paw (canines). Keep
            // intermediate ankle helpers in bind pose and cancel roll at contact.
            var a = joints[k+1].point - joints[k].point;
            var b = joints[k+2].point - joints[k+1].point;
            var goal = joints[k+2].point + stride * height * new Vector3(0,
                Mathf.Max(0, Mathf.Sin(cycle)) * (wolf ? .075f : .085f), -(wolf ? .105f : .113f) * Mathf.Cos(cycle));
            var c = goal - model.InverseTransformPoint(joints[k].bone.position);
            // Asymmetric stances have different reach. Shorten the step along Z
            // before either segment would have to stretch or lift the planted paw.
            float reach = a.magnitude + b.magnitude;
            float maxZ = Mathf.Sqrt(Mathf.Max(0, reach * reach - c.x * c.x - c.y * c.y));
            c.z = Mathf.Clamp(c.z, -maxZ, maxZ);
            float length = Mathf.Max(.0001f, c.magnitude), r = a.magnitude;
            float h = Mathf.Clamp((length * length + a.sqrMagnitude - b.sqrMagnitude) / (2 * length), -r, r);
            var bend = wolf ? new Vector3(Mathf.Sign(joints[k].point.x) * (.35f + .3f * crouch), 0, 1)
                : Vector3.ProjectOnPlane(a, a + b);
            var knee = c / length * h + Vector3.ProjectOnPlane(bend, c).normalized * Mathf.Sqrt(Mathf.Max(0, r * r - h * h));
            joints[k].Aim(model, Quaternion.FromToRotation(a, knee));
            joints[k+1].Aim(model, Quaternion.FromToRotation(b, c - knee));
            joints[k+2].Aim(model, Quaternion.identity);
        }

        void Hound(Quaternion[] q, float age, float snap, float reach, Vector4 cue)
        {
            float lower = .045f * crouch + .065f * stun + .025f * cue.z;
            float height = joints[1].point.y;
            SetOffset(new Vector3(0, -lower, 0) * height);
            joints[1].Bend(Pitch(7 * stun - 7 * cue.y) * Scale(q[1], .15f));
            for (int i = 0; i < heads; i++)
            {
                int n = i == 0 ? 2 : 20 + (i - 1) * 3;
                float look = 7 * Mathf.Sin(age * 1.4f + i * 2.1f) + .45f * snap + 18 * cue.w;
                joints[n].Bend(Quaternion.Euler(12 * stun - 11 * reach - 8 * cue.y, look, 0) * Scale(q[4], .35f));
                joints[n+1].Bend(Quaternion.Euler(9 * cue.z + 5 * reach, .25f * snap, 3 * Mathf.Sin(age + i))
                    * Scale(q[6], .35f));
                joints[n+2].Bend(Pitch(3 + 18 * reach + 3 * Mathf.Sin(age * 3 + i)));
            }
            for (int leg = 0; leg < 5; leg++)
            {
                int n = 5 + 3 * leg;
                float angle = phase + (leg == 1 || leg == 2 ? Mathf.PI : 0);
                Plant(n, angle, height);
            }
            for (int n = 20 + 3 * (heads - 1); n < joints.Length; n++)
                joints[n].Bend(Quaternion.Euler(4 * stun, (6 + 3 * stride) * Mathf.Sin(age * 3 - n * .5f), 0));
        }

        void Fly(Quaternion[] q, float age, float snap, float reach, Vector4 cue)
        {
            float beat = age * 11f, amplitude = (1 - .8f * stun) * (1 - .35f * cue.z);
            SetOffset(new Vector3(0, .06f * Mathf.Sin(beat - 1) * amplitude - .16f * stun,
                .10f * reach - .07f * cue.y) * joints[1].point.y);
            joints[1].Bend(Pitch(14 * reach - 15 * cue.y + 25 * stun));
            joints[2].Bend(Quaternion.Euler(0, snap * .65f + 16 * cue.w, 0) * Scale(q[4], .4f));
            joints[3].Bend(Pitch(-9 * reach) * Scale(q[6], .55f));
            for (int i = 4; i <= 6; i += 2)
            {
                int side = i == 4 ? -1 : 1;
                joints[i].Bend(Roll(side * (26 * amplitude * Mathf.Sin(beat) - 15 * stun)));
                joints[i+1].Bend(Roll(side * (13 * amplitude * Mathf.Sin(beat - .8f) - 12 * cue.z)));
                joints[i+4].Bend(Pitch(-22 * reach + 7 * cue.y));
                joints[i+5].Bend(Pitch(-15 * reach - 11 * cue.z));
            }
        }
    }
}
