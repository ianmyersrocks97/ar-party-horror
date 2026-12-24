using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Syncs lightweight invisible BoxColliders from settled RoomMemory walls onto an acoustic-only layer (layer 30)
    /// and binds it to AmbientLaneMixer.wallMask, so whispers, knocks, and footsteps behind real walls/doors are
    /// genuinely low-pass muffled (900 Hz) without interfering with UI or gameplay raycasts.
    /// </summary>
    public sealed class AcousticWalls : MonoBehaviour
    {
        public const int WallLayer = 30;
        public const int MaxColliders = 16;
        private const float WallThickness = 0.08f, SyncIntervalSeconds = 0.8f;

        private readonly List<Transform> slabs = new List<Transform>();
        private RoomHauntEffects room;
        private AmbientLaneMixer mixer;
        private float nextSync;

        public int ActiveWallCount { get; private set; }

        public void Bind(RoomHauntEffects effects, AmbientLaneMixer audioMixer)
        {
            room = effects;
            mixer = audioMixer;
            if (mixer != null) mixer.SetWallMask(1 << WallLayer);
        }

        private void Update()
        {
            if (room == null || Time.unscaledTime < nextSync) return;
            nextSync = Time.unscaledTime + SyncIntervalSeconds;
            Sync(room.Memory.Scan.walls, room.Memory.Scan.hasFloor ? room.Memory.Scan.floorY : 0f);
        }

        public void Sync(List<WallPanel> walls, float floorY)
        {
            int used = 0;
            if (walls != null)
            {
                for (int i = 0; i < walls.Count && used < MaxColliders; i++)
                {
                    WallPanel w = walls[i];
                    if (w.fresh) continue;
                    Vector3 run = w.b - w.a;
                    run.y = 0f;
                    float length = run.magnitude;
                    if (length < 0.35f) continue;

                    Transform slab = EnsureSlab(used++);
                    float bottom = w.top > w.bottom ? w.bottom : floorY;
                    float height = w.top > w.bottom ? Mathf.Clamp(w.top - w.bottom, 1.2f, 3.5f) : 2.6f;
                    Vector3 mid = (w.a + w.b) * 0.5f;
                    mid.y = bottom + height * 0.5f;
                    Vector3 normal = w.inward.sqrMagnitude > 0.1f ? w.inward.normalized : Vector3.Cross(run / length, Vector3.up).normalized;
                    slab.SetPositionAndRotation(mid, Quaternion.LookRotation(normal, Vector3.up));
                    slab.localScale = new Vector3(length, height, WallThickness);
                    if (!slab.gameObject.activeSelf) slab.gameObject.SetActive(true);
                }
            }
            for (int i = used; i < slabs.Count; i++)
                if (slabs[i] != null && slabs[i].gameObject.activeSelf) slabs[i].gameObject.SetActive(false);
            ActiveWallCount = used;
        }

        private Transform EnsureSlab(int index)
        {
            while (slabs.Count <= index)
            {
                var go = new GameObject("AcousticWall_" + slabs.Count) { layer = WallLayer };
                go.transform.SetParent(transform, false);
                var box = go.AddComponent<BoxCollider>();
                box.size = Vector3.one;
                slabs.Add(go.transform);
            }
            return slabs[index];
        }
    }
}
