using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Impact points are in the tracker's world frame. Clear when that frame changes.
    /// Slots have no GameObjects, physics, per-impact meshes or private materials.
    /// Tick submits the visible volumes to the supplied camera for this frame only.
    /// </summary>
    public sealed class ARBloodDecalPool : IDisposable
    {
        public const int Capacity = 50;
        public const float Lifetime = 24f;
        public Camera Camera { get; set; }
        public int ActiveCount { get; private set; }

        struct Impact
        {
            public Matrix4x4 world;
            public float remaining;
            public float seed;
            public float wall;
        }

        static readonly int Stain = Shader.PropertyToID("_Stain");
        readonly Impact[] slots = new Impact[Capacity];
        readonly MaterialPropertyBlock parameters = new MaterialPropertyBlock();
        readonly Mesh cube;
        readonly Material ink;
        int cursor;
        uint sequence;
        bool disposed;

        public ARBloodDecalPool()
        {
            var shader = Resources.Load<Shader>("HauntBloodDecal");
            if (!shader || !shader.isSupported || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            ink = new Material(shader) { hideFlags = HideFlags.HideAndDontSave };
            var patina = Resources.Load<Texture2D>("CasePatina");
            if (patina) ink.SetTexture("_Patina", patina);
            cube = new Mesh
            {
                name = "HAUNT blood projection volume",
                hideFlags = HideFlags.HideAndDontSave,
                vertices = new[]
                {
                    new Vector3(-.5f,-.5f,-.5f), new Vector3(.5f,-.5f,-.5f),
                    new Vector3(.5f,.5f,-.5f), new Vector3(-.5f,.5f,-.5f),
                    new Vector3(-.5f,-.5f,.5f), new Vector3(.5f,-.5f,.5f),
                    new Vector3(.5f,.5f,.5f), new Vector3(-.5f,.5f,.5f)
                },
                triangles = new[]
                {
                    0,2,1, 0,3,2, 4,5,6, 4,6,7,
                    0,4,7, 0,7,3, 1,2,6, 1,6,5,
                    0,1,5, 0,5,4, 3,7,6, 3,6,2
                }
            };
            cube.UploadMeshData(true);
        }

        public void Stamp(Vector3 point, Vector3 normal, float force)
        {
            // Squared-length comparisons also reject infinities and NaNs.
            float n = normal.sqrMagnitude;
            if (disposed || !(n > 1e-8f && n < 1e8f) || !(point.sqrMagnitude < 1e8f)
                || !(force > 0f && force <= float.MaxValue)) return;
            normal /= Mathf.Sqrt(n);
            float seed = (unchecked(++sequence * 2654435761u) >> 8) / 16777216f;
            float wall = 1f - Mathf.SmoothStep(0f, 1f, Mathf.Abs(normal.y));
            Vector3 up = Mathf.Abs(normal.y) > .97f ? Vector3.forward : Vector3.up;
            // Runs on vertical surfaces hang down. Floor spatters scatter freely.
            var rotation = Quaternion.LookRotation(normal, up)
                * Quaternion.AngleAxis((seed-.5f)*Mathf.Lerp(360f, 10f, wall), Vector3.forward);
            float diameter = Mathf.Lerp(.15f, .72f, Mathf.Sqrt(Mathf.Clamp01(force / 32f)));
            var scale = new Vector3(diameter, diameter * (1f + .26f * wall),
                Mathf.Clamp(diameter * .45f, .11f, .24f));
            // The upper part holds the initial impact, leaving space below for the drip.
            Vector3 centre = point - rotation * Vector3.up * (.115f * wall * scale.y);
            if (slots[cursor].remaining <= 0f) ActiveCount++;
            slots[cursor] = new Impact
            {
                world = Matrix4x4.TRS(centre, rotation, scale),
                seed = seed, wall = wall, remaining = Lifetime
            };
            cursor = (cursor + 1) % Capacity;
        }

        public void Tick(float dt)
        {
            if (disposed || ActiveCount == 0 || !(dt >= 0 && dt <= float.MaxValue)) return;
            // Fixed submission order, oldest to newest. URP still sorts by camera distance.
            var eye = Camera ? Camera.transform.position : Vector3.zero;
            for (int i = 0; i < Capacity; i++)
            {
                ref var mark = ref slots[(cursor+i)%Capacity];
                if (mark.remaining <= 0) continue;
                mark.remaining -= dt;
                if (mark.remaining <= 0)
                {
                    ActiveCount--;
                    continue;
                }
                if (!ink || !Camera) continue;
                Vector3 toEye = eye - (Vector3)mark.world.GetColumn(3);
                if (Vector3.Dot(toEye, mark.world.GetColumn(2)) <= 0f) continue;
                parameters.SetVector(Stain, new Vector4(mark.seed, mark.wall, Lifetime - mark.remaining,
                    Mathf.SmoothStep(0, 1, mark.remaining / 3f)));
                Graphics.DrawMesh(cube, mark.world, ink, 2, Camera, 0, parameters,
                    ShadowCastingMode.Off, false, null, LightProbeUsage.Off, null);
            }
        }

        public void Clear()
        {
            Array.Clear(slots, 0, Capacity);
            ActiveCount = cursor = 0;
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            Clear();
            Camera = null;
            RoomHauntEffects.Release(cube);
            RoomHauntEffects.Release(ink);
        }
    }
}
