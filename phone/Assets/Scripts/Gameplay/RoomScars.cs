using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum RoomScarKind { WetHandprints, TallyScratches, RotSeep }

    /// <summary>
    /// Persistent environmental decay anchored to real RoomMemory walls/doors across a round (max 8 quads).
    /// Unlike RoomHauntEffects (which fades out after 9s), scars remain and silently multiply whenever the player
    /// turns their back or during host-synchronized blackouts—so the room remembers and deteriorates.
    /// </summary>
    public sealed class RoomScars : MonoBehaviour
    {
        public const int MaxScars = 8;

        private readonly List<GameObject> pool = new List<GameObject>();
        private readonly Dictionary<RoomScarKind, Texture2D> textures = new Dictionary<RoomScarKind, Texture2D>();
        private readonly System.Random rng = new System.Random();
        private Material sharedMat;
        private int cursor;
        private bool visible = true;

        public int ActiveCount { get; private set; }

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

        public bool PlaceAt(Vector3 at, Vector3 inward, RoomScarKind kind)
        {
            if (inward.sqrMagnitude < 0.01f) inward = Vector3.forward;
            GameObject quad = Acquire();
            if (quad == null) return false;
            quad.transform.SetPositionAndRotation(at + inward.normalized * 0.014f, Quaternion.LookRotation(-inward.normalized, Vector3.up));
            quad.transform.localScale = new Vector3(0.75f, 0.75f, 1f);
            var mr = quad.GetComponent<MeshRenderer>();
            var block = new MaterialPropertyBlock();
            block.SetTexture("_MainTex", TextureOf(kind));
            mr.SetPropertyBlock(block);
            quad.SetActive(visible);
            ActiveCount = Mathf.Min(MaxScars, ActiveCount + 1);
            return true;
        }

        public void ClearAll()
        {
            for (int i = 0; i < pool.Count; i++) if (pool[i] != null) pool[i].SetActive(false);
            cursor = 0;
            ActiveCount = 0;
        }

        private GameObject Acquire()
        {
            if (sharedMat == null)
            {
                Shader s = Shader.Find("Sprites/Default");
                if (s == null) return null;
                sharedMat = new Material(s) { name = "RoomScarMat" };
            }
            if (pool.Count < MaxScars)
            {
                var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                q.name = "RoomScar_" + pool.Count;
                q.layer = 2;
                RoomHauntEffects.Release(q.GetComponent<Collider>());
                RoomHauntEffects.Dress(q.GetComponent<MeshRenderer>(), sharedMat);
                q.transform.SetParent(transform, false);
                pool.Add(q);
                return q;
            }
            return pool[cursor++ % MaxScars];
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
                    if (kind == RoomScarKind.TallyScratches)
                    {
                        // Five ragged vertical claw/tally gouges + diagonal slash.
                        for (int k = -2; k <= 2; k++)
                        {
                            float dx = Mathf.Abs(u - k * 0.085f + Mathf.Sin(v * 14f + k) * 0.008f);
                            float bar = Mathf.Clamp01(1f - dx / 0.014f) * Mathf.Clamp01(1f - Mathf.Abs(v) / 0.30f);
                            a = Mathf.Max(a, bar * 0.78f);
                        }
                        float diag = Mathf.Clamp01(1f - Mathf.Abs(v - u * 0.85f) / 0.016f) * Mathf.Clamp01(1f - Mathf.Abs(u) / 0.28f);
                        a = Mathf.Max(a, diag * 0.82f);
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
                    px[y * n + x] = kind == RoomScarKind.TallyScratches ? new Color32(18, 12, 14, alpha) : new Color32(28, 10, 12, alpha);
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
