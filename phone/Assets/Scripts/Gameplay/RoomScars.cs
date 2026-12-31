using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum RoomScarKind
    {
        WetHandprints,
        TallyScratches,
        RotSeep,
        ClawMarksBehindPlayer,
        BurnedSilhouetteShadow,
        BrickedOverFrame,
        ShatteredPlasterSigil,
        BlackMoldBloom
    }

    /// <summary>
    /// Persistent environmental decay anchored to real RoomMemory walls/doors across a round (max 32 quads).
    /// Unlike RoomHauntEffects (which fades out after 9s), scars remain and silently multiply whenever the player
    /// turns their back, during host-synchronized blackouts, or from HIVE v4 permanent wall mutations.
    /// </summary>
    public sealed class RoomScars : MonoBehaviour
    {
        public const int MaxScars = 32;

        private readonly List<GameObject> pool = new List<GameObject>();
        private readonly string[] slotIds = new string[MaxScars];
        private readonly Dictionary<RoomScarKind, Texture2D> textures = new Dictionary<RoomScarKind, Texture2D>();
        private readonly HashSet<string> placedIds = new HashSet<string>();
        private readonly System.Random rng = new System.Random();
        private Material sharedMat;
        private int cursor;
        private bool visible = true;

        public int ActiveCount { get; private set; }
        public int PlacedIdCount => placedIds.Count;

        public static RoomScarKind MapHiveScarKind(string decalType)
        {
            switch (decalType)
            {
                case "claw_marks_behind_player": return RoomScarKind.ClawMarksBehindPlayer;
                case "burned_silhouette_shadow": return RoomScarKind.BurnedSilhouetteShadow;
                case "bricked_over_frame": return RoomScarKind.BrickedOverFrame;
                case "shattered_plaster_sigil": return RoomScarKind.ShatteredPlasterSigil;
                case "black_mold_bloom": return RoomScarKind.BlackMoldBloom;
                default: return RoomScarKind.RotSeep;
            }
        }

        public void SetVisible(bool show)
        {
            if (visible == show) return;
            visible = show;
            for (int i = 0; i < pool.Count; i++)
                if (pool[i] != null) pool[i].SetActive(show && i < ActiveCount);
        }

        public bool PlaceScarOnWallBehind(RoomHauntEffects room, Vector3 eye, Vector3 forward, RoomScarKind kind)
        {
            if (room == null) return false;
            var walls = room.Memory.Scan.walls;
            float best = float.MaxValue;
            Vector3 bestAt = default, bestN = default;
            for (int i = 0; i < walls.Count; i++)
            {
                WallPanel w = walls[i];
                if (w.fresh || w.inward == Vector3.zero) continue;
                Vector3 along = w.b - w.a;
                along.y = 0f;
                float len = along.magnitude;
                if (len < 0.4f) continue;
                // Random jitter along wall and height so scars spread naturally instead of stacking on one spot.
                float t = Mathf.Lerp(0.2f, 0.8f, (float)rng.NextDouble());
                Vector3 pos = Vector3.Lerp(w.a, w.b, t);
                pos.y = (room.Memory.Scan.hasFloor ? room.Memory.Scan.floorY : eye.y - 1.4f) + Mathf.Lerp(0.95f, 1.75f, (float)rng.NextDouble());
                Vector3 to = pos - eye;
                float dist = to.magnitude;
                if (dist < 0.8f || dist > 5.5f) continue;
                // Strictly behind or out of current view so it appears silently when the player turns back!
                if (Vector3.Angle(forward, to) < 70f) continue;
                if (dist < best) { best = dist; bestAt = pos; bestN = w.inward.normalized; }
            }
            if (best == float.MaxValue) return false;
            return PlaceAt(bestAt, bestN, kind);
        }

        public bool PlaceScarById(string scarId, Vector3 at, Vector3 inward, RoomScarKind kind, float scale = 1f, Transform anchorParent = null)
        {
            if (string.IsNullOrEmpty(scarId)) return PlaceAt(at, inward, kind, scale, anchorParent, out _);
            if (placedIds.Contains(scarId)) return false;
            if (!PlaceAt(at, inward, kind, scale, anchorParent, out int slotIndex)) return false;
            if (slotIndex >= 0 && slotIndex < slotIds.Length)
            {
                string evicted = slotIds[slotIndex];
                if (!string.IsNullOrEmpty(evicted)) placedIds.Remove(evicted);
                slotIds[slotIndex] = scarId;
            }
            placedIds.Add(scarId);
            return true;
        }

        public bool PlaceAt(Vector3 at, Vector3 inward, RoomScarKind kind, float scale = 1f) =>
            PlaceAt(at, inward, kind, scale, null, out _);

        private bool PlaceAt(Vector3 at, Vector3 inward, RoomScarKind kind, float scale, Transform anchorParent, out int slotIndex)
        {
            slotIndex = -1;
            if (inward.sqrMagnitude < 0.01f) inward = Vector3.forward;
            GameObject quad = Acquire(out slotIndex);
            if (quad == null) return false;
            if (slotIndex >= 0 && slotIndex < slotIds.Length && !string.IsNullOrEmpty(slotIds[slotIndex]))
            {
                placedIds.Remove(slotIds[slotIndex]);
                slotIds[slotIndex] = null;
            }
            Transform parent = anchorParent != null ? anchorParent : transform;
            if (quad.transform.parent != parent) quad.transform.SetParent(parent, false);
            float s = 0.75f * Mathf.Clamp(scale, 0.4f, 2.5f);
            if (anchorParent != null)
            {
                quad.transform.localPosition = at + inward.normalized * 0.014f;
                quad.transform.localRotation = Quaternion.LookRotation(-inward.normalized, Vector3.up);
            }
            else
            {
                quad.transform.SetPositionAndRotation(at + inward.normalized * 0.014f, Quaternion.LookRotation(-inward.normalized, Vector3.up));
            }
            quad.transform.localScale = new Vector3(s, s, 1f);
            var mr = quad.GetComponent<MeshRenderer>();
            var block = new MaterialPropertyBlock();
            block.SetTexture("_MainTex", TextureOf(kind));
            mr.SetPropertyBlock(block);
            quad.SetActive(visible);
            ActiveCount = Mathf.Min(MaxScars, ActiveCount + 1);
            return true;
        }

        public void ClearHiveScars()
        {
            int remaining = 0;
            for (int i = 0; i < pool.Count; i++)
            {
                GameObject q = pool[i];
                if (i < slotIds.Length && !string.IsNullOrEmpty(slotIds[i]))
                {
                    placedIds.Remove(slotIds[i]);
                    slotIds[i] = null;
                    if (q != null)
                    {
                        q.SetActive(false);
                        if (q.transform.parent != transform) q.transform.SetParent(transform, false);
                    }
                }
                else if (q != null && q.activeSelf)
                {
                    remaining++;
                }
            }
            ActiveCount = remaining;
        }

        public void ClearAll()
        {
            for (int i = 0; i < pool.Count; i++)
            {
                if (pool[i] != null)
                {
                    pool[i].SetActive(false);
                    if (pool[i].transform.parent != transform) pool[i].transform.SetParent(transform, false);
                }
            }
            System.Array.Clear(slotIds, 0, slotIds.Length);
            placedIds.Clear();
            cursor = 0;
            ActiveCount = 0;
        }

        private GameObject Acquire(out int slotIndex)
        {
            slotIndex = -1;
            if (sharedMat == null)
            {
                Shader s = Shader.Find("Sprites/Default");
                if (s == null) return null;
                sharedMat = new Material(s) { name = "RoomScarMat" };
            }
            if (pool.Count < MaxScars)
            {
                slotIndex = pool.Count;
                var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                q.name = "RoomScar_" + slotIndex;
                q.layer = 2;
                RoomHauntEffects.Release(q.GetComponent<Collider>());
                RoomHauntEffects.Dress(q.GetComponent<MeshRenderer>(), sharedMat);
                q.transform.SetParent(transform, false);
                pool.Add(q);
                return q;
            }
            slotIndex = cursor++ % MaxScars;
            return pool[slotIndex];
        }

        private Texture2D TextureOf(RoomScarKind kind)
        {
            if (textures.TryGetValue(kind, out Texture2D cached) && cached != null) return cached;
            const int n = 128;
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, false) { name = "Scar_" + kind, wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = (x + 0.5f) / n - 0.5f, v = (y + 0.5f) / n - 0.5f;
                    float a = 0f;
                    if (kind == RoomScarKind.TallyScratches || kind == RoomScarKind.ClawMarksBehindPlayer)
                    {
                        // Five ragged vertical claw/tally gouges + diagonal slash.
                        for (int k = -2; k <= 2; k++)
                        {
                            float spread = kind == RoomScarKind.ClawMarksBehindPlayer ? 0.068f : 0.085f;
                            float dx = Mathf.Abs(u - k * spread + Mathf.Sin(v * 14f + k) * 0.008f);
                            float bar = Mathf.Clamp01(1f - dx / 0.014f) * Mathf.Clamp01(1f - Mathf.Abs(v) / 0.34f);
                            a = Mathf.Max(a, bar * 0.84f);
                        }
                        if (kind == RoomScarKind.TallyScratches)
                        {
                            float diag = Mathf.Clamp01(1f - Mathf.Abs(v - u * 0.85f) / 0.016f) * Mathf.Clamp01(1f - Mathf.Abs(u) / 0.28f);
                            a = Mathf.Max(a, diag * 0.82f);
                        }
                    }
                    else if (kind == RoomScarKind.BurnedSilhouetteShadow)
                    {
                        float head = Mathf.Clamp01(1f - Mathf.Sqrt(u * u * 45f + (v - 0.16f) * (v - 0.16f) * 35f));
                        float body = Mathf.Clamp01(1f - Mathf.Sqrt(u * u * 16f + (v + 0.12f) * (v + 0.12f) * 6f));
                        a = Mathf.Max(head, body) * 0.78f;
                    }
                    else if (kind == RoomScarKind.BrickedOverFrame)
                    {
                        float brickY = Mathf.Repeat((v + 0.5f) * 8f, 1f);
                        float brickX = Mathf.Repeat((u + 0.5f) * 4f + (Mathf.Floor((v + 0.5f) * 8f) % 2f) * 0.5f, 1f);
                        float mortar = (brickY < 0.14f || brickX < 0.08f) ? 0.45f : 0.92f;
                        a = Mathf.Clamp01(1f - Mathf.Max(Mathf.Abs(u), Mathf.Abs(v)) * 2f) * mortar;
                    }
                    else if (kind == RoomScarKind.ShatteredPlasterSigil)
                    {
                        float ring = Mathf.Clamp01(1f - Mathf.Abs(Mathf.Sqrt(u * u + v * v) - 0.28f) / 0.025f);
                        float cross = Mathf.Max(
                            Mathf.Clamp01(1f - Mathf.Abs(u) / 0.016f) * Mathf.Clamp01(1f - Mathf.Abs(v) / 0.34f),
                            Mathf.Clamp01(1f - Mathf.Abs(v) / 0.016f) * Mathf.Clamp01(1f - Mathf.Abs(u) / 0.34f));
                        a = Mathf.Max(ring, cross) * 0.85f;
                    }
                    else if (kind == RoomScarKind.BlackMoldBloom)
                    {
                        float r = Mathf.Sqrt(u * u + v * v);
                        float bloom = Mathf.PerlinNoise(u * 12f + 11f, v * 12f + 3f);
                        a = Mathf.Clamp01((0.42f - r + bloom * 0.24f) * 2.6f) * 0.78f;
                    }
                    else if (kind == RoomScarKind.WetHandprints)
                    {
                        float palm = Mathf.Clamp01(1f - Mathf.Sqrt(u * u * 18f + (v + 0.08f) * (v + 0.08f) * 14f));
                        a = Mathf.Max(a, palm * 0.72f);
                        for (int k = -2; k <= 2; k++)
                        {
                            float fx = k * 0.068f, fy = 0.14f - Mathf.Abs(k) * 0.025f;
                            float d = Mathf.Sqrt((u - fx) * (u - fx) * 180f + (v - fy) * (v - fy) * 18f);
                            a = Mathf.Max(a, Mathf.Clamp01(1f - d) * 0.68f);
                        }
                    }
                    else
                    {
                        float r = Mathf.Sqrt(u * u + v * v);
                        float drip = Mathf.PerlinNoise(u * 14f + 5f, v * 5f + 5f);
                        a = Mathf.Clamp01((0.38f - r + drip * 0.18f) * 2.4f) * 0.65f;
                    }
                    byte alpha = (byte)(Mathf.Clamp01(a) * 210f);
                    px[y * n + x] = kind == RoomScarKind.BrickedOverFrame
                        ? new Color32(84, 46, 38, alpha)
                        : kind == RoomScarKind.BlackMoldBloom
                            ? new Color32(12, 18, 12, alpha)
                            : kind == RoomScarKind.ShatteredPlasterSigil
                                ? new Color32(210, 200, 185, alpha)
                                : kind == RoomScarKind.TallyScratches || kind == RoomScarKind.ClawMarksBehindPlayer
                                    ? new Color32(18, 12, 14, alpha)
                                    : new Color32(28, 10, 12, alpha);
                }
            tex.SetPixels32(px);
            tex.Apply(false, false);
            textures[kind] = tex;
            return tex;
        }

        private void OnDestroy()
        {
            foreach (Texture2D t in textures.Values) RoomHauntEffects.Release(t);
            RoomHauntEffects.Release(sharedMat);
        }
    }
}
