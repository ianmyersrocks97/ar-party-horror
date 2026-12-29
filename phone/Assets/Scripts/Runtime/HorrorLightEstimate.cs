using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    // Attached to the inactive XROrigin, so the camera requests HDR on its very first frame.
    // RoomLight still measures the unmodified samples for host logic, colour temperature and fog.
    [DisallowMultipleComponent]
    public sealed class HorrorLightEstimate : MonoBehaviour
    {
        public const float AmbientWeight = .15f;
        public const LightEstimation Requested = LightEstimation.AmbientIntensity | LightEstimation.AmbientColor |
            LightEstimation.AmbientSphericalHarmonics | LightEstimation.MainLightDirection | LightEstimation.MainLightIntensity;
        static readonly int LightId = Shader.PropertyToID("_HauntRoomLight");
        static readonly int CubeId = Shader.PropertyToID("_HauntRoomProbe");

        RoomLocationTracker tracker;
        ARCameraManager source;
        AREnvironmentProbeManager probes;
        AmbientMode previousMode;
        SphericalHarmonicsL2 previousProbe;
        bool ownsProbe, probesRequested;
        float nextProbe, lastEstimate;
        Cubemap cube;
        Vector4 tint;
        static HorrorLightEstimate owner;

        public static void Install(GameObject rig, ARCameraManager camera, RoomLocationTracker tracker)
        {
            var view = rig.AddComponent<HorrorLightEstimate>();
            view.source = camera;
            view.tracker = tracker;
            camera.requestedLightEstimation = Requested;
            view.probes = rig.AddComponent<AREnvironmentProbeManager>();
            view.probes.enabled = false;
            view.probes.automaticPlacementRequested = true;
            view.probes.environmentTextureHDRRequested = true;
            view.probes.environmentTextureFilterMode = FilterMode.Bilinear;
        }

        static float Valid(float x) => float.IsNaN(x) || float.IsInfinity(x) ? 0f : x;

        public static SphericalHarmonicsL2 Dim(SphericalHarmonicsL2 sh)
        {
            for (int c = 0; c < 3; c++)
                for (int i = 0; i < 9; i++)
                    sh[c, i] = AmbientWeight * Valid(sh[c, i]);
            return sh;
        }

        public static Vector4 RoomTint(ARLightEstimationData data)
        {
            Color rgb;
            if (data.ambientSphericalHarmonics.HasValue)
                rgb = RoomLightLogic.Ambient(data.ambientSphericalHarmonics.Value);
            else if (data.averageBrightness.HasValue || data.colorCorrection.HasValue)
                rgb = (data.colorCorrection ?? Color.white) * Mathf.Clamp01(Valid(data.averageBrightness ?? .5f));
            else return Vector4.zero;
            return new Vector4(Mathf.Clamp01(Valid(rgb.r)), Mathf.Clamp01(Valid(rgb.g)),
                Mathf.Clamp01(Valid(rgb.b)), 0f) * AmbientWeight;
        }

        void OnEnable()
        {
            if (!source) return;
            if (owner && owner != this) owner.ResetLight();
            owner = this;
            source.frameReceived += Frame;
        }

        void Frame(ARCameraFrameEventArgs frame)
        {
            if (owner != this || ARSession.state != ARSessionState.SessionTracking) return;
            var data = frame.lightEstimation;
            if (!data.ambientSphericalHarmonics.HasValue && !data.averageBrightness.HasValue && !data.colorCorrection.HasValue) return;
            lastEstimate = Time.unscaledTime;
            if (data.ambientSphericalHarmonics.HasValue)
            {
                if (!ownsProbe)
                {
                    previousMode = RenderSettings.ambientMode;
                    previousProbe = RenderSettings.ambientProbe;
                    ownsProbe = true;
                    RenderSettings.ambientMode = AmbientMode.Custom;
                }
                RenderSettings.ambientProbe = Dim(data.ambientSphericalHarmonics.Value);
            }
            else RestoreAmbient();
            tint = RoomTint(data);
            Publish();
        }

        void RestoreAmbient()
        {
            if (!ownsProbe) return;
            RenderSettings.ambientProbe = previousProbe;
            RenderSettings.ambientMode = previousMode;
            ownsProbe = false;
        }

        void Publish()
        {
            tint.w = cube ? .12f : 0f;
            Shader.SetGlobalVector(LightId, tint);
        }

        void LateUpdate()
        {
            if (owner != this) return;
            bool tracking = ARSession.state == ARSessionState.SessionTracking;
            if (!tracking)
            {
                if (ownsProbe || tint != Vector4.zero || cube) ResetLight();
                return;
            }
            if (Time.unscaledTime - lastEstimate > 1f && (ownsProbe || tint.x + tint.y + tint.z > 0f))
            {
                RestoreAmbient();
                tint = Vector4.zero;
                Publish();
            }
            // Share the phone's existing thermal readings. No RenderProbe() or manual cubemap cameras.
            bool permit = tracker && tracker.DirectorTier >= 2;
            if (probesRequested != permit)
            {
                probesRequested = permit;
                probes.enabled = permit;
                nextProbe = 0;
            }
            if (Time.unscaledTime < nextProbe && (cube || tint.w == 0f)) return;
            nextProbe = Time.unscaledTime + .5f;
            Cubemap best = null;
            float nearest = float.PositiveInfinity;
            if (permit && probes.isActiveAndEnabled && probes.subsystem != null && probes.subsystem.running)
            {
                foreach (var p in probes.trackables)
                {
                    if (!p || p.trackingState != TrackingState.Tracking ||
                        !p.TryGetComponent<ReflectionProbe>(out var probe) || !probe.enabled ||
                        !(probe.customBakedTexture is Cubemap texture)) continue;
                    float distance = (source.transform.position - p.transform.position).sqrMagnitude;
                    if (distance >= nearest) continue;
                    nearest = distance;
                    best = texture;
                }
            }
            cube = best;
            Shader.SetGlobalTexture(CubeId, cube);
            Publish();
        }

        void ResetLight()
        {
            RestoreAmbient();
            tint = Vector4.zero;
            cube = null;
            Shader.SetGlobalTexture(CubeId, null);
            Publish();
        }

        void OnDisable()
        {
            if (source) source.frameReceived -= Frame;
            if (owner != this) return;
            ResetLight();
            owner = null;
        }
    }
}
