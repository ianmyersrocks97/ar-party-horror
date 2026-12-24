using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Compact 23-bone SOMA pose decoder shared by both Option A (live LAN host MotionBricks stream)
    /// and Option B (offline MotionBricks-baked horror animation bank in Resources/Monsters/motionbricks-horror-bank.bytes).
    /// Total memory footprint on phone: ~80-180 KB for the entire 7-clip horror bank.
    /// </summary>
    public static class MonsterPoseBank
    {
        public const int BoneCount = 23;
        public const int FrameBytes = 4 + BoneCount * 8; // 2 (hipOffsetY_mm) + 1 (footMask) + 1 (pad) + 184 (23 * 4 * i16) = 188 bytes
        public const string BankResourcePath = "Monsters/motionbricks-horror-bank";
        private static readonly byte[] Magic = { (byte)'M', (byte)'B', (byte)'H', (byte)'1' };

        public static readonly string[] BoneNames =
        {
            "Hips", "Spine1", "Spine2", "Chest", "Neck1", "Neck2", "Head",
            "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
            "RightShoulder", "RightArm", "RightForeArm", "RightHand",
            "LeftLeg", "LeftShin", "LeftFoot", "LeftToeBase",
            "RightLeg", "RightShin", "RightFoot", "RightToeBase",
        };

        public static readonly int[] BoneParents =
        {
            -1, 0, 1, 2, 3, 4, 5,
            3, 7, 8, 9,
            3, 11, 12, 13,
            0, 15, 16, 17,
            0, 19, 20, 21,
        };

        public sealed class Clip
        {
            public readonly string name;
            public readonly float fps;
            public readonly int frameCount;
            public readonly byte[] data; // frameCount * FrameBytes

            public Clip(string name, float fps, int frameCount, byte[] data)
            {
                this.name = name;
                this.fps = fps > 1f ? fps : 30f;
                this.frameCount = frameCount;
                this.data = data;
            }
        }

        private static bool loaded;
        private static readonly Dictionary<string, Clip> Clips = new Dictionary<string, Clip>(StringComparer.Ordinal);
        private static readonly Quaternion[] ScratchA = new Quaternion[BoneCount];
        private static readonly Quaternion[] ScratchB = new Quaternion[BoneCount];

        public static bool HasBank
        {
            get { EnsureLoaded(); return Clips.Count > 0; }
        }

        public static int ClipCount
        {
            get { EnsureLoaded(); return Clips.Count; }
        }

        public static void EnsureLoaded()
        {
            if (loaded) return;
            loaded = true;
            TextAsset asset = Resources.Load<TextAsset>(BankResourcePath);
            if (asset != null && asset.bytes != null && asset.bytes.Length >= 8)
            {
                LoadFromBytes(asset.bytes);
            }
        }

        /// <summary>Parses a binary MBH1 horror bank buffer (callable directly from EditMode tests).</summary>
        public static int LoadFromBytes(byte[] bytes)
        {
            Clips.Clear();
            if (bytes == null || bytes.Length < 8) return 0;
            if (bytes[0] != Magic[0] || bytes[1] != Magic[1] || bytes[2] != Magic[2] || bytes[3] != Magic[3]) return 0;
            int clipCount = BitConverter.ToUInt16(bytes, 4);
            int boneCount = BitConverter.ToUInt16(bytes, 6);
            if (boneCount != BoneCount) return 0;
            int cursor = 8;
            for (int c = 0; c < clipCount; c++)
            {
                if (cursor + 8 > bytes.Length) break;
                int nameLen = bytes[cursor++];
                float fps = bytes[cursor++];
                int frames = BitConverter.ToUInt16(bytes, cursor);
                cursor += 2;
                if (cursor + nameLen > bytes.Length) break;
                string name = Encoding.ASCII.GetString(bytes, cursor, nameLen);
                cursor += nameLen;
                int payloadBytes = frames * FrameBytes;
                if (frames <= 0 || cursor + payloadBytes > bytes.Length) break;
                var buf = new byte[payloadBytes];
                Buffer.BlockCopy(bytes, cursor, buf, 0, payloadBytes);
                cursor += payloadBytes;
                Clips[name] = new Clip(name, fps, frames, buf);
            }
            return Clips.Count;
        }

        /// <summary>Decodes one 188-byte frame into hipOffsetY (meters), footContacts bitmask, and 23 normalized Unity quaternions.</summary>
        public static bool DecodeFrame(byte[] raw, int offset, out float hipOffsetY, out byte footMask, Quaternion[] outQuats)
        {
            hipOffsetY = 0f;
            footMask = 0;
            if (raw == null || outQuats == null || outQuats.Length < BoneCount || offset < 0 || offset + FrameBytes > raw.Length)
                return false;

            short hipMm = (short)(raw[offset] | (raw[offset + 1] << 8));
            hipOffsetY = Mathf.Clamp(hipMm * 0.001f, -0.75f, 0.45f);
            footMask = raw[offset + 2];

            const float inv = 1f / 32767f;
            int p = offset + 4;
            for (int i = 0; i < BoneCount; i++)
            {
                float x = (short)(raw[p] | (raw[p + 1] << 8)) * inv;
                float y = (short)(raw[p + 2] | (raw[p + 3] << 8)) * inv;
                float z = (short)(raw[p + 4] | (raw[p + 5] << 8)) * inv;
                float w = (short)(raw[p + 6] | (raw[p + 7] << 8)) * inv;
                p += 8;
                float lenSq = x * x + y * y + z * z + w * w;
                if (lenSq > 1e-6f)
                {
                    float s = 1f / Mathf.Sqrt(lenSq);
                    outQuats[i] = new Quaternion(x * s, y * s, z * s, w * s);
                }
                else
                {
                    outQuats[i] = Quaternion.identity;
                }
            }
            return true;
        }

        /// <summary>Encodes one 23-bone pose into 188 bytes (used for tests and tooling).</summary>
        public static byte[] EncodeFrame(float hipOffsetY, byte footMask, Quaternion[] quats)
        {
            var raw = new byte[FrameBytes];
            short hipMm = (short)Mathf.RoundToInt(Mathf.Clamp(hipOffsetY, -0.75f, 0.45f) * 1000f);
            raw[0] = (byte)(hipMm & 0xff);
            raw[1] = (byte)((hipMm >> 8) & 0xff);
            raw[2] = footMask;
            raw[3] = 0;
            int p = 4;
            for (int i = 0; i < BoneCount; i++)
            {
                Quaternion q = quats != null && i < quats.Length ? quats[i] : Quaternion.identity;
                float lenSq = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
                if (lenSq > 1e-6f)
                {
                    float s = 1f / Mathf.Sqrt(lenSq);
                    q = new Quaternion(q.x * s, q.y * s, q.z * s, q.w * s);
                }
                else q = Quaternion.identity;

                WriteI16(raw, p, (short)Mathf.Clamp(Mathf.RoundToInt(q.x * 32767f), -32767, 32767));
                WriteI16(raw, p + 2, (short)Mathf.Clamp(Mathf.RoundToInt(q.y * 32767f), -32767, 32767));
                WriteI16(raw, p + 4, (short)Mathf.Clamp(Mathf.RoundToInt(q.z * 32767f), -32767, 32767));
                WriteI16(raw, p + 6, (short)Mathf.Clamp(Mathf.RoundToInt(q.w * 32767f), -32767, 32767));
                p += 8;
            }
            return raw;
        }

        private static void WriteI16(byte[] buf, int idx, short v)
        {
            buf[idx] = (byte)(v & 0xff);
            buf[idx + 1] = (byte)((v >> 8) & 0xff);
        }

        /// <summary>Samples a looping MotionBricks-baked horror clip with smooth SLERP interpolation.</summary>
        public static bool SampleClip(string style, float timeSec, out float hipOffsetY, out byte footMask, Quaternion[] outQuats)
        {
            EnsureLoaded();
            hipOffsetY = 0f;
            footMask = 0;
            if (Clips.Count == 0 || outQuats == null || outQuats.Length < BoneCount) return false;

            if (string.IsNullOrEmpty(style) || !Clips.TryGetValue(style, out Clip clip))
            {
                if (!Clips.TryGetValue("idle", out clip))
                {
                    foreach (Clip any in Clips.Values) { clip = any; break; }
                }
            }
            if (clip == null || clip.frameCount <= 0) return false;

            if (clip.frameCount == 1)
                return DecodeFrame(clip.data, 0, out hipOffsetY, out footMask, outQuats);

            float f = Mathf.Repeat(timeSec * clip.fps, clip.frameCount);
            int i0 = Mathf.FloorToInt(f) % clip.frameCount;
            int i1 = (i0 + 1) % clip.frameCount;
            float t = f - Mathf.Floor(f);

            if (!DecodeFrame(clip.data, i0 * FrameBytes, out float hipA, out byte maskA, ScratchA) ||
                !DecodeFrame(clip.data, i1 * FrameBytes, out float hipB, out byte maskB, ScratchB))
                return false;

            hipOffsetY = Mathf.Lerp(hipA, hipB, t);
            footMask = t < 0.5f ? maskA : maskB;
            for (int b = 0; b < BoneCount; b++)
                outQuats[b] = Quaternion.Slerp(ScratchA[b], ScratchB[b], t);
            return true;
        }
    }
}
