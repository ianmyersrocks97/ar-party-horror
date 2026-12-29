using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Option A live LAN MotionBricks pose receiver.
    /// Stores the latest two 188-byte SOMA bone frames per monster ID/key with zero per-frame allocations
    /// and reports freshness so MonsterSkeletonRig seamlessly falls back to Option B (offline baked bank)
    /// whenever the host has no GPU sidecar or packets stall past LiveTimeoutSec.
    /// </summary>
    public static class MonsterPoseStream
    {
        public const float LiveTimeoutSec = 0.45f;

        private sealed class Track
        {
            public readonly Quaternion[] prev = new Quaternion[MonsterPoseBank.BoneCount];
            public readonly Quaternion[] curr = new Quaternion[MonsterPoseBank.BoneCount];
            public float prevHipY, currHipY;
            public byte footMask;
            public float prevTime, currTime;
            public int seq;
            public bool hasPrev;

            public Track()
            {
                for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
                    prev[i] = curr[i] = Quaternion.identity;
            }
        }

        private static readonly Dictionary<string, Track> ById = new Dictionary<string, Track>(StringComparer.Ordinal);
        private static readonly Dictionary<string, Track> ByKey = new Dictionary<string, Track>(StringComparer.Ordinal);
        private static float lastPacketAt = -999f;

        public static string ActiveEngine { get; private set; } = "offline-fallback";
        public static int PacketsReceived { get; private set; }
        public static bool IsLiveStreaming => (Time.unscaledTime - lastPacketAt) <= LiveTimeoutSec;

        public static void Clear()
        {
            ById.Clear();
            ByKey.Clear();
            lastPacketAt = -999f;
            ActiveEngine = "offline-fallback";
        }

        public static void Ingest(MinotaurMonsterPoses packet)
        {
            if (packet == null || packet.monsters == null || packet.monsters.Length == 0) return;
            float now = Time.unscaledTime;
            lastPacketAt = now;
            PacketsReceived++;
            if (!string.IsNullOrEmpty(packet.engine)) ActiveEngine = packet.engine;

            for (int i = 0; i < packet.monsters.Length; i++)
            {
                MinotaurStreamedMonsterPose m = packet.monsters[i];
                if (m == null || string.IsNullOrEmpty(m.b64)) continue;
                byte[] raw;
                try { raw = Convert.FromBase64String(m.b64); }
                catch { continue; }
                if (raw.Length < MonsterPoseBank.FrameBytes) continue;

                // A host can stream only a subset of a pack. An ID-bound pose must
                // not drive an unstreamed sibling or a decoration sharing its sculpt.
                Track t = null;
                if (!string.IsNullOrEmpty(m.id))
                {
                    if (!ById.TryGetValue(m.id, out t)) ById[m.id] = t = new Track();
                }
                else if (!string.IsNullOrEmpty(m.key))
                {
                    if (!ByKey.TryGetValue(m.key, out t)) ByKey[m.key] = t = new Track();
                }
                if (t == null) continue;

                // Shift curr -> prev for smooth inter-packet SLERP.
                if (t.currTime > 0f)
                {
                    Array.Copy(t.curr, t.prev, MonsterPoseBank.BoneCount);
                    t.prevHipY = t.currHipY;
                    t.prevTime = t.currTime;
                    t.hasPrev = true;
                }
                if (!MonsterPoseBank.DecodeFrame(raw, 0, out float hipY, out byte mask, t.curr)) continue;
                t.currHipY = hipY;
                t.footMask = mask;
                t.currTime = now;
                t.seq = m.seq;
            }
        }

        public static bool TrySampleLive(string monsterId, string monsterKey, float now, out float hipOffsetY, out byte footMask, Quaternion[] outQuats)
        {
            hipOffsetY = 0f;
            footMask = 0;
            if (outQuats == null || outQuats.Length < MonsterPoseBank.BoneCount) return false;

            Track t = null;
            if (!string.IsNullOrEmpty(monsterId)) ById.TryGetValue(monsterId, out t);
            if (t == null && !string.IsNullOrEmpty(monsterKey)) ByKey.TryGetValue(monsterKey, out t);
            if (t == null || (now - t.currTime) > LiveTimeoutSec) return false;

            float span = t.hasPrev ? Mathf.Clamp(t.currTime - t.prevTime, 0.02f, 0.15f) : 0.05f;
            float alpha = t.hasPrev ? Mathf.Clamp01((now - t.currTime) / span + 0.5f) : 1f;
            hipOffsetY = t.hasPrev ? Mathf.Lerp(t.prevHipY, t.currHipY, alpha) : t.currHipY;
            footMask = t.footMask;
            for (int i = 0; i < MonsterPoseBank.BoneCount; i++)
                outQuats[i] = t.hasPrev ? Quaternion.Slerp(t.prev[i], t.curr[i], alpha) : t.curr[i];
            return true;
        }
    }
}
