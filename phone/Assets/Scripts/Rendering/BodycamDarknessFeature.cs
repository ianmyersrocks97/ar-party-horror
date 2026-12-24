using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace ARPartyHorror.Haunt.Bodycam
{
    /// <summary>
    /// B2-19 bodycam: ONE fullscreen pass (see Shaders/BodycamDarkness.shader). Add to the URP Renderer asset.
    /// Targets URP 14.0.x (Unity 2022.3): RTHandle + Blitter API. Compiled only when the URP 14 package is present
    /// (Haunt.Bodycam.Urp.asmdef defineConstraint HAUNT_URP_14), so it can never break a project without URP.
    ///
    /// Pass order: the AR camera feed is drawn by ARBackgroundRendererFeature; this pass runs after post-processing
    /// so it sees the final composited colour (feed + virtual hands/weapon) and darkens/grades all of it together.
    /// Leave URP Tonemapping = None (this pass owns the ACES curve). Keep Bloom HQ filtering OFF, no Motion Blur, no DoF.
    /// Camera shake is intentionally not implemented: in AR the phone's real hand shake is the shake.
    /// </summary>
    public sealed class BodycamDarknessFeature : ScriptableRendererFeature
    {
        [System.Serializable]
        public sealed class Config
        {
            public RenderPassEvent passEvent = RenderPassEvent.AfterRenderingPostProcessing;
            [Tooltip("Assign Hidden/Haunt/BodycamDarkness. A direct reference keeps it in the player build.")]
            public Shader shader;
        }

        public Config config = new Config();

        Material _material;
        BodycamPass _pass;

        public override void Create()
        {
            DisposeResources();
            var shader = config.shader != null ? config.shader : Shader.Find("Hidden/Haunt/BodycamDarkness");
            if (shader == null)
            {
                Debug.LogWarning("[BodycamDarkness] Shader Hidden/Haunt/BodycamDarkness not found; assign it on the feature.");
                return;
            }
            _material = CoreUtils.CreateEngineMaterial(shader);
            _pass = new BodycamPass(_material) { renderPassEvent = config.passEvent };
        }

        public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData renderingData)
        {
            if (_pass == null || _material == null) return;
            if (!BodycamDarknessSettings.BodycamEnabled)
            {
                Shader.SetGlobalVector(Shader.PropertyToID("_HauntDepthOn"), Vector4.zero);
                return; // off = zero cost
            }
            var cd = renderingData.cameraData;
            if (cd.cameraType != CameraType.Game) return;                        // never SceneView/Preview/Reflection
            if (cd.renderType == CameraRenderType.Overlay) return;               // base camera only
            renderer.EnqueuePass(_pass);
        }

        protected override void Dispose(bool disposing)
        {
            DisposeResources();
        }

        void DisposeResources()
        {
            _pass?.Dispose();
            _pass = null;
            CoreUtils.Destroy(_material);
            _material = null;
        }

        sealed class BodycamPass : ScriptableRenderPass
        {
            static readonly ProfilingSampler Sampler = new ProfilingSampler("HauntBodycamDarkness");
            static readonly int P0 = Shader.PropertyToID("_HP0");
            static readonly int P1 = Shader.PropertyToID("_HP1");
            static readonly int P2 = Shader.PropertyToID("_HP2");
            static readonly int P3 = Shader.PropertyToID("_HP3");
            static readonly int P4 = Shader.PropertyToID("_HP4");
            static readonly int P5 = Shader.PropertyToID("_HP5");
            static readonly int P6 = Shader.PropertyToID("_HP6");
            static readonly int P7 = Shader.PropertyToID("_HP7");
            static readonly int PTint = Shader.PropertyToID("_HTint");
            static readonly int EnvDepthId = Shader.PropertyToID("_HauntEnvDepth");
            static readonly int DisplayMatrixId = Shader.PropertyToID("_HauntDisplayMatrix");
            static readonly int DepthOnId = Shader.PropertyToID("_HauntDepthOn");

            readonly Material _mat;
            RTHandle _tmp;
            float _lastTickTime = -1f;

            public BodycamPass(Material mat)
            {
                _mat = mat;
                profilingSampler = Sampler;
                ConfigureInput(ScriptableRenderPassInput.Color);
            }

            public override void OnCameraSetup(CommandBuffer cmd, ref RenderingData renderingData)
            {
                var desc = renderingData.cameraData.cameraTargetDescriptor;
                desc.depthBufferBits = 0;
                desc.msaaSamples = 1;
                RenderingUtils.ReAllocateIfNeeded(ref _tmp, desc, FilterMode.Bilinear, TextureWrapMode.Clamp, name: "_HauntBodycamTmp");
            }

            public override void Execute(ScriptableRenderContext context, ref RenderingData renderingData)
            {
                if (_mat == null || _tmp == null) return;

                // Advance the pulse/dropout decay once per rendered frame (not once per camera).
                float now = Time.unscaledTime;
                if (_lastTickTime >= 0f && now > _lastTickTime) BodycamDarknessSettings.Tick(now - _lastTickTime);
                _lastTickTime = now;

                bool fxOn = BodycamDarknessSettings.GrainAndDistortionEnabled;
                var tint = BodycamDarknessSettings.GenreTint;

                _mat.SetVector(P0, new Vector4(
                    now % 1000f,
                    Mathf.Clamp01(BodycamDarknessSettings.DarknessStrength),
                    Mathf.Max(0f, BodycamDarknessSettings.FlashlightIntensity),
                    fxOn ? BodycamDarknessSettings.EffectiveGrainStrength : 0f));
                _mat.SetVector(P1, new Vector4(
                    BodycamDarknessSettings.VignetteStrength,
                    fxOn ? BodycamDarknessSettings.CurrentChroma : 0f,
                    fxOn ? BodycamDarknessSettings.ScanlineStrength : 0f,
                    fxOn ? BodycamDarknessSettings.MacroblockStrength : 0f));
                var fc = BodycamDarknessSettings.FlashlightCenter;
                _mat.SetVector(P2, new Vector4(fc.x, fc.y,
                    BodycamDarknessSettings.FlashlightInnerRadius,
                    BodycamDarknessSettings.FlashlightOuterRadius));
                _mat.SetVector(P3, new Vector4(
                    Mathf.Clamp01(BodycamDarknessSettings.FlashlightFlicker + (BodycamDarknessSettings.KidMode ? 0f : BodycamDarknessSettings.SputterFlicker)),
                    fxOn ? BodycamDarknessSettings.TrackingBandStrength : 0f,
                    BodycamDarknessSettings.Exposure,
                    BodycamDarknessSettings.AcesMix));
                _mat.SetVector(P4, new Vector4(
                    BodycamDarknessSettings.BlackLift,
                    BodycamDarknessSettings.Saturation,
                    fxOn ? 1f : 0f,
                    fxOn ? Mathf.Max(BodycamDarknessSettings.Dropout, BodycamDarknessSettings.Interference) : 0f));
                _mat.SetVector(P5, new Vector4(
                    BodycamDarknessSettings.AmbientFloor,
                    BodycamDarknessSettings.GrainSize,
                    BodycamDarknessSettings.GenreTintStrength,
                    fxOn ? Mathf.Clamp(BodycamDarknessSettings.BarrelDistortionStrength, 0f, 0.25f) : 0f));
                _mat.SetVector(P6, new Vector4(
                    fxOn ? Mathf.Clamp01(BodycamDarknessSettings.ChromaBleedStrength) : 0f,
                    1f - Mathf.Clamp(BodycamDarknessSettings.RoomLight, 0f, 1.5f), 0f, 0f));
                Texture depthTex = BodycamDarknessSettings.EnvironmentDepthTexture;
                bool hasDepth = depthTex != null && BodycamDarknessSettings.HasDisplayMatrix;
                Shader.SetGlobalTexture(EnvDepthId, hasDepth ? depthTex : Texture2D.blackTexture);
                Shader.SetGlobalMatrix(DisplayMatrixId, hasDepth ? BodycamDarknessSettings.DisplayMatrix : Matrix4x4.identity);
                Shader.SetGlobalVector(DepthOnId, new Vector4(hasDepth ? 1f : 0f, BodycamDarknessSettings.KidMode ? 0.40f : 0.22f, 0f, 0f));
                _mat.SetVector(P7, new Vector4(
                    hasDepth ? 1f : 0f,
                    BodycamDarknessSettings.KidMode ? BodycamDarknessSettings.DepthFogDensity * 0.45f : BodycamDarknessSettings.DepthFogDensity,
                    Mathf.Max(1.2f, BodycamDarknessSettings.FlashlightRangeMeters),
                    BodycamDarknessSettings.KidMode ? BodycamDarknessSettings.FrostIntensity * 0.4f : BodycamDarknessSettings.FrostIntensity));
                _mat.SetColor(PTint, tint);

                var cmd = CommandBufferPool.Get();
                using (new ProfilingScope(cmd, Sampler))
                {
                    var source = renderingData.cameraData.renderer.cameraColorTargetHandle;
                    Blitter.BlitCameraTexture(cmd, source, _tmp, _mat, 0); // camera colour -> tmp, filtered
                    Blitter.BlitCameraTexture(cmd, _tmp, source);          // tmp -> camera colour
                }
                context.ExecuteCommandBuffer(cmd);
                cmd.Clear();
                CommandBufferPool.Release(cmd);
            }

            public void Dispose()
            {
                _tmp?.Release();
                _tmp = null;
            }
        }
    }
}
