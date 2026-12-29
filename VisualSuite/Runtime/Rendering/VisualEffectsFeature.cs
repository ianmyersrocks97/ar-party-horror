using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

#if UNITY_6000_0_OR_NEWER
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.RenderGraphModule.Util;
#endif

namespace Haunt.VisualSuite
{
    [DisallowMultipleRendererFeature("Haunt Visual Effects")]
    public sealed class VisualEffectsFeature : ScriptableRendererFeature
    {
        const string CompositeResource = "HauntVisualComposite";
        const string GeometryResource = "HauntVisualGeometry";

        Material composite;
        Material geometry;
        VisualPass pass;

        public override void Create()
        {
            Release();
            Shader compositeShader = Resources.Load<Shader>(CompositeResource);
            Shader geometryShader = Resources.Load<Shader>(GeometryResource);
            if (!compositeShader || !geometryShader || !compositeShader.isSupported || !geometryShader.isSupported)
                return;

            composite = CoreUtils.CreateEngineMaterial(compositeShader);
            geometry = CoreUtils.CreateEngineMaterial(geometryShader);
            pass = new VisualPass(composite, geometry)
            {
                renderPassEvent = (RenderPassEvent)((int)RenderPassEvent.AfterRenderingPostProcessing + 1)
            };
        }

        public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData renderingData)
        {
            Camera camera = renderingData.cameraData.camera;
            if (pass == null || camera.cameraType != CameraType.Game ||
                renderingData.cameraData.renderType != CameraRenderType.Base ||
                !camera.TryGetComponent(out VisualEffects settings) || !settings.isActiveAndEnabled)
                return;

            if (pass.Prepare(settings, ref renderingData))
                renderer.EnqueuePass(pass);
        }

        protected override void Dispose(bool disposing)
        {
            Release();
        }

        void Release()
        {
            pass?.Dispose();
            pass = null;
            CoreUtils.Destroy(composite);
            CoreUtils.Destroy(geometry);
            composite = null;
            geometry = null;
        }

        sealed class VisualPass : ScriptableRenderPass
        {
            const string IdBufferName = "_HauntVisualIdBuffer";
            const string CloudsName = "_HauntVisualCloudBuffer";
            const string ShaftsName = "_HauntVisualShaftBuffer";
            const string CompositeName = "Haunt Visual Effects";
            static readonly int IdBuffer = Shader.PropertyToID(IdBufferName);
            static readonly int CloudBuffer = Shader.PropertyToID(CloudsName);
            static readonly int ShaftBuffer = Shader.PropertyToID(ShaftsName);
            static readonly int DrawId = Shader.PropertyToID("_HauntDrawId");
            static readonly int Modes = Shader.PropertyToID("_HauntVisualModes");
            static readonly int Impact = Shader.PropertyToID("_HauntVisualImpact");
            static readonly int ImpactColor = Shader.PropertyToID("_HauntImpactColor");
            static readonly int Paper = Shader.PropertyToID("_HauntPaper");
            static readonly int PaperStyle = Shader.PropertyToID("_HauntPaperStyle");
            static readonly int Screen = Shader.PropertyToID("_HauntVisualScreen");
            static readonly int CloudScreen = Shader.PropertyToID("_HauntCloudScreen");
            static readonly int CloudParams = Shader.PropertyToID("_HauntCloudParams");
            static readonly int CloudTint = Shader.PropertyToID("_HauntCloudTint");
            static readonly int Sun = Shader.PropertyToID("_HauntVisualSun");
            static readonly int SunColor = Shader.PropertyToID("_HauntVisualSunColor");
            static readonly int SunPoint = Shader.PropertyToID("_HauntVisualSunPoint");
            static readonly int Pattern = Shader.PropertyToID("_HauntSemanticPatterns");
            static readonly int PatternMix = Shader.PropertyToID("_HauntStructuralMix");
            static readonly int Atlas = Shader.PropertyToID("_HauntSemanticAtlas");
            static readonly int BlitTexture = Shader.PropertyToID("_BlitTexture");
            static readonly int BlitScaleBias = Shader.PropertyToID("_BlitScaleBias");
            static readonly int[] Palette =
            {
                Shader.PropertyToID("_HauntPaperCream"), Shader.PropertyToID("_HauntPaperLight"),
                Shader.PropertyToID("_HauntPaperMid"), Shader.PropertyToID("_HauntPaperDark"),
                Shader.PropertyToID("_HauntPaperInk")
            };
            static readonly Vector4 BlitScale = new Vector4(1f, 1f, 0f, 0f);
            static readonly ProfilingSampler MaskSampler = new ProfilingSampler("Haunt Semantic IDs");
            static readonly ProfilingSampler CloudSampler = new ProfilingSampler("Haunt Cloud Layers");
            static readonly ProfilingSampler ShaftSampler = new ProfilingSampler("Haunt Cloud Shafts");

            readonly Material composite;
            readonly Material geometry;
            readonly MaterialPropertyBlock properties = new MaterialPropertyBlock();
            readonly List<SemanticDraw> semanticCache = new List<SemanticDraw>();
            readonly List<SemanticDraw> semanticDraws = new List<SemanticDraw>();
            readonly List<CloudDraw> cloudDraws = new List<CloudDraw>();
            readonly List<Material> sharedMaterials = new List<Material>();
            readonly Plane[] cameraPlanes = new Plane[6];
            VisualEffects cachedSettings;
            float nextSemanticRefresh;
            int cachedRevision;
            bool cachedPaperCoverage;
            bool cachedAscii;
            SceneFrame frame;
            readonly Mesh[] roughClouds = new Mesh[CloudGeometry.VariantCount];
            readonly Mesh[] fineClouds = new Mesh[CloudGeometry.VariantCount];
#if !UNITY_6000_0_OR_NEWER
            RTHandle semanticTarget;
            RTHandle semanticDepth;
            RTHandle cloudTarget;
            RTHandle shaftTarget;
            RTHandle compositeTarget;
#endif

            public VisualPass(Material composite, Material geometry)
            {
                this.composite = composite;
                this.geometry = geometry;
                profilingSampler = new ProfilingSampler(CompositeName);
#if UNITY_6000_0_OR_NEWER
                requiresIntermediateTexture = true;
#endif
            }

            public bool Prepare(VisualEffects settings, ref RenderingData renderingData)
            {
                Camera camera = settings.GetComponent<Camera>();
                int impact = settings.Impact ? settings.ImpactFrame : 0;
                Texture2D patterns = settings.Ascii ? SemanticCatalog.Patterns : null;
                Texture2D atlas = settings.Ascii ? SemanticCatalog.Atlas : null;
                bool ascii = patterns != null && atlas != null;
                var arBackground = settings.Paper ? camera.GetComponent("ARCameraBackground") as Behaviour : null;
                bool paperCoverage = settings.Paper &&
                    (settings.ProtectCameraFeed || (arBackground && arBackground.isActiveAndEnabled));
                if (impact == 0 && !settings.Clouds && !settings.Paper && !ascii)
                    return false;

                var descriptor = renderingData.cameraData.cameraTargetDescriptor;
                int quality = Mathf.Clamp((int)settings.Quality, 0, 2);
                int cloudDivisor = quality == 2 ? 2 : quality == 1 ? 3 : 4;
                Vector3 lightDirection = (camera.transform.forward * .84f + camera.transform.up * .30f +
                    camera.transform.right * .22f).normalized;
                Color lightColor = new Color(1f, .89f, .72f);
                int main = renderingData.lightData.mainLightIndex;
                if (main >= 0)
                {
                    VisibleLight light = renderingData.lightData.visibleLights[main];
                    if (light.lightType == LightType.Directional)
                    {
                        lightDirection = -(Vector3)light.localToWorldMatrix.GetColumn(2);
                        lightColor = light.finalColor;
                    }
                }

                if (settings.CloudSunDirection.sqrMagnitude > .0001f)
                    lightDirection = settings.CloudSunDirection.normalized;

                Vector3 lightPoint = camera.transform.position + lightDirection * camera.farClipPlane * .98f;
                Vector3 lightViewport = camera.WorldToViewportPoint(lightPoint);
                Vector3 impactPoint = settings.ImpactPoint;
                if (impact == 0 || camera.WorldToViewportPoint(impactPoint).z <= 0f)
                    impactPoint = camera.ViewportToWorldPoint(new Vector3(.5f, .5f, camera.nearClipPlane * 2f));
                int width = Mathf.Max(1, descriptor.width);
                int height = Mathf.Max(1, descriptor.height);
                float playTime = Time.unscaledTime;
                frame = new SceneFrame
                {
                    Paper = settings.Paper,
                    PaperCoverage = paperCoverage,
                    PaperSky = settings.PaperSky && !paperCoverage,
                    PaperShadowStrength = Mathf.Clamp01(settings.PaperShadowStrength),
                    Ascii = ascii,
                    Clouds = settings.Clouds,
                    Shafts = settings.Clouds && settings.ShaftStrength > 0f && lightViewport.z > 0f,
                    Quality = quality,
                    Seconds = playTime,
                    Impact = new Vector4(impactPoint.x, impactPoint.y, impactPoint.z, impact),
                    Accent = settings.Accent == ImpactAccent.Crimson
                        ? new Color(1f, .018f, .12f) : new Color(.04f, 1f, 1f),
                    Palette = settings.Palette,
                    Patterns = patterns,
                    Atlas = atlas,
                    PaperRange = Mathf.Max(.05f, settings.PaperDepthRange),
                    Bands = settings.DepthBands == PaperLayers.Automatic ? (quality == 2 ? 8 : quality == 1 ? 6 : 5)
                        : Mathf.Clamp((int)settings.DepthBands, 5, 8),
                    CellWidth = settings.ScreenAlignedGlyphs ? Mathf.Clamp(settings.AsciiCellWidth, 5, 24) : 0,
                    InkThreshold = Mathf.Clamp(settings.InkThreshold, .05f, .95f),
                    AsciiScale = Mathf.Max(.25f, settings.AsciiScale),
                    StructuralMix = Mathf.Clamp01(settings.StructuralMix),
                    CloudFade = Mathf.Max(.05f, settings.CloudDepthFade),
                    ShaftStrength = settings.ShaftStrength,
                    Sun = lightDirection,
                    SunColor = lightColor,
                    SunPoint = new Vector4(lightPoint.x, lightPoint.y, lightPoint.z, Mathf.Max(0f, lightViewport.z)),
                    Width = width,
                    Height = height,
                    CloudWidth = Mathf.Max(1, width / cloudDivisor),
                    CloudHeight = Mathf.Max(1, height / cloudDivisor)
                };

                if (frame.NeedsIdMask)
                {
                    CollectSemanticDraws(settings, camera, ascii, paperCoverage);
                    // The separate cloud alpha mask also owns a catalog entry.
                    frame.Ascii &= semanticDraws.Count > 0 || frame.Clouds;
                    frame.Paper &= !paperCoverage || semanticDraws.Count > 0;
                    frame.PaperCoverage &= frame.Paper;
                }

                if (frame.Clouds)
                {
                    GatherClouds(settings, camera, playTime);
                    frame.Clouds = cloudDraws.Count > 0;
                    frame.Shafts &= frame.Clouds;
                }

                if (!frame.Ascii && !frame.Clouds && !frame.Paper && impact == 0)
                    return false;

                var input = frame.Ascii || frame.Clouds || frame.Paper
                    ? ScriptableRenderPassInput.Depth
                    : ScriptableRenderPassInput.None;
#if !UNITY_6000_0_OR_NEWER
                // URP 14 uses Color input to force a sampleable intermediate camera target.
                input |= ScriptableRenderPassInput.Color;
                ReleaseIfDisabled(ref semanticTarget, frame.NeedsIdMask);
                ReleaseIfDisabled(ref semanticDepth, frame.NeedsIdMask);
                ReleaseIfDisabled(ref cloudTarget, frame.Clouds);
                ReleaseIfDisabled(ref shaftTarget, frame.Shafts);
#endif
                ConfigureInput(input);
                return true;
            }

            void CollectSemanticDraws(VisualEffects settings, Camera camera, bool ascii, bool paperCoverage)
            {
                float now = Time.realtimeSinceStartup;
                if (cachedSettings != settings || cachedRevision != settings.AsciiRevision ||
                    cachedAscii != ascii || cachedPaperCoverage != paperCoverage || now >= nextSemanticRefresh)
                {
                    cachedSettings = settings;
                    cachedRevision = settings.AsciiRevision;
                    cachedAscii = ascii;
                    cachedPaperCoverage = paperCoverage;
                    nextSemanticRefresh = now + .5f;
                    semanticCache.Clear();
#if UNITY_6000_6_OR_NEWER
                    Renderer[] renderers = Object.FindObjectsByType<Renderer>(FindObjectsInactive.Exclude);
#else
                    Renderer[] renderers = Object.FindObjectsByType<Renderer>(
                        FindObjectsInactive.Exclude, FindObjectsSortMode.None);
#endif
                    foreach (Renderer renderer in renderers)
                    {
                        if (!(renderer is MeshRenderer) && !(renderer is SkinnedMeshRenderer))
                            continue;

                        Mesh mesh = renderer is SkinnedMeshRenderer skinned ? skinned.sharedMesh
                            : renderer.TryGetComponent(out MeshFilter filter) ? filter.sharedMesh : null;
                        if (mesh == null)
                            continue;

                        renderer.GetSharedMaterials(sharedMaterials);
                        int submeshes = Mathf.Min(mesh.subMeshCount, sharedMaterials.Count);
                        for (int submesh = 0; submesh < submeshes; submesh++)
                        {
                            Material material = sharedMaterials[submesh];
                            if (material == null || material.renderQueue > (int)RenderQueue.GeometryLast)
                                continue;

                            // Haunt depth-only room meshes shape virtual occlusion and never contribute color.
                            string shaderName = material.shader.name;
                            if (material.name.StartsWith("HauntOcclusionDepthOnly", System.StringComparison.Ordinal) ||
                                shaderName.EndsWith("/OcclusionDepthOnly", System.StringComparison.Ordinal))
                                continue;

                            int index = ascii ? SemanticCatalog.Resolve(renderer, submesh) : -1;
                            bool tagged = index >= 0 && index < SemanticCatalog.Count;
                            if (tagged || paperCoverage)
                                semanticCache.Add(new SemanticDraw(renderer, submesh, tagged ? index : -1));
                        }
                    }
                    sharedMaterials.Clear();
                }

                GeometryUtility.CalculateFrustumPlanes(camera, cameraPlanes);
                semanticDraws.Clear();
                foreach (SemanticDraw draw in semanticCache)
                {
                    Renderer renderer = draw.Renderer;
                    if (renderer && renderer.enabled && !renderer.forceRenderingOff && renderer.gameObject.activeInHierarchy &&
                        renderer.shadowCastingMode != ShadowCastingMode.ShadowsOnly &&
                        (camera.cullingMask & (1 << renderer.gameObject.layer)) != 0 &&
                        GeometryUtility.TestPlanesAABB(cameraPlanes, renderer.bounds))
                        semanticDraws.Add(draw);
                }
            }

            void GatherClouds(VisualEffects settings, Camera camera, float seconds)
            {
                cloudDraws.Clear();
                GeometryUtility.CalculateFrustumPlanes(camera, cameraPlanes);
                VisualCloud[] layers = settings.CloudLayers;
                if (layers != null && layers.Length > 0)
                {
                    for (int i = 0; i < layers.Length; i++)
                    {
                        VisualCloud layer = layers[i];
                        if (layer && layer.isActiveAndEnabled && layer.Density > 0f &&
                            (camera.cullingMask & (1 << layer.gameObject.layer)) != 0)
                            AddCloud(layer.Matrix(seconds), layer.Tint, layer.Density, i, camera);
                    }
                }
                else
                {
                    Matrix4x4 anchor = settings.GetAutomaticCloudAnchor();
                    int variant = 0;
                    AddAutomaticCloud(anchor, new Vector3(-7f, 5.3f, 31f), new Vector3(8.4f, 3.7f, 5f),
                        new Color(.78f, .85f, .99f), .78f, .15f);
                    AddAutomaticCloud(anchor, new Vector3(8f, 4.0f, 22f), new Vector3(7.2f, 3.9f, 5f),
                        new Color(.86f, .92f, 1f), .90f, .10f);
                    if (frame.Quality > 0)
                        AddAutomaticCloud(anchor, new Vector3(-2f, 4.8f, 17f), new Vector3(4.3f, 2.1f, 3f),
                            new Color(.94f, .94f, 1f), .68f, .08f);
                    if (frame.Quality > 1)
                        AddAutomaticCloud(anchor, new Vector3(1.7f, 10.3f, 36f), new Vector3(10.2f, 2.6f, 4f),
                            new Color(.75f, .79f, .96f), .64f, .21f);

                    void AddAutomaticCloud(Matrix4x4 origin, Vector3 point, Vector3 size,
                        Color tint, float density, float drift)
                    {
                        point.x += Mathf.Sin(seconds * .10f + point.z) * drift;
                        AddCloud(origin * Matrix4x4.TRS(point, Quaternion.identity, size), tint, density, variant++, camera);
                    }
                }

                cloudDraws.Sort(CloudDraw.BackToFront);
            }

            void AddCloud(Matrix4x4 matrix, Color tint, float density, int index, Camera camera)
            {
                Vector3 point = matrix.MultiplyPoint3x4(new Vector3(0f, .175f, 0f));
                Vector3 extent = new Vector3(
                    Mathf.Abs(matrix.m00) * 1.03f + Mathf.Abs(matrix.m01) * .875f + Mathf.Abs(matrix.m02) * .81f,
                    Mathf.Abs(matrix.m10) * 1.03f + Mathf.Abs(matrix.m11) * .875f + Mathf.Abs(matrix.m12) * .81f,
                    Mathf.Abs(matrix.m20) * 1.03f + Mathf.Abs(matrix.m21) * .875f + Mathf.Abs(matrix.m22) * .81f);
                if (GeometryUtility.TestPlanesAABB(cameraPlanes, new Bounds(point, extent * 2f)))
                {
                    float distance = Vector3.Dot(point - camera.transform.position, camera.transform.forward);
                    cloudDraws.Add(new CloudDraw(matrix, tint, density, distance, index % CloudGeometry.VariantCount));
                }
            }

            Mesh CloudMesh(int quality, int variant)
            {
                bool detailed = quality == 2;
                Mesh[] meshes = detailed ? fineClouds : roughClouds;
                if (meshes[variant] == null)
                    meshes[variant] = CloudGeometry.Create(detailed, variant);
                return meshes[variant];
            }

            void SetCompositeProperties(in SceneFrame info, bool shaftsOnly)
            {
                properties.Clear();
                properties.SetVector(BlitScaleBias, BlitScale);
                properties.SetVector(Modes, new Vector4(info.PaperCoverage ? 2f : info.Paper ? 1f : 0f, info.Ascii ? 1f : 0f,
                    info.Clouds ? 1f : 0f, info.Shafts ? 1f : 0f));
                properties.SetVector(Screen, info.ScreenSize);
                properties.SetVector(CloudScreen, info.CloudSize);
                properties.SetVector(SunPoint, info.SunPoint);
                properties.SetColor(SunColor, info.SunColor);
                properties.SetVector(CloudParams, new Vector4(info.CloudFade, info.ShaftStrength, info.Quality, info.Seconds));
                if (shaftsOnly)
                    return;

                properties.SetVector(Impact, info.Impact);
                properties.SetColor(ImpactColor, info.Accent);
                properties.SetVector(Paper, new Vector4(info.PaperRange, info.AsciiScale, info.Quality, info.Bands));
                properties.SetVector(PaperStyle, new Vector4(info.PaperSky ? 1f : 0f, info.PaperShadowStrength,
                    info.CellWidth, info.InkThreshold));
                properties.SetColor(Palette[0], info.Palette.Cream);
                properties.SetColor(Palette[1], info.Palette.Light);
                properties.SetColor(Palette[2], info.Palette.Mid);
                properties.SetColor(Palette[3], info.Palette.Dark);
                properties.SetColor(Palette[4], info.Palette.Ink);
                if (info.Ascii)
                {
                    properties.SetFloat(PatternMix, info.StructuralMix);
                    properties.SetTexture(Pattern, info.Patterns);
                    properties.SetTexture(Atlas, info.Atlas);
                }
            }

            void SetCloudProperties(in SceneFrame info, in CloudDraw draw)
            {
                properties.Clear();
                properties.SetVector(CloudScreen, info.CloudSize);
                properties.SetVector(CloudParams, new Vector4(info.CloudFade, draw.Density, info.Quality, info.Seconds));
                properties.SetVector(Sun, info.Sun);
                properties.SetColor(SunColor, info.SunColor);
                properties.SetColor(CloudTint, draw.Tint);
            }

            public void Dispose()
            {
                for (int i = 0; i < CloudGeometry.VariantCount; i++)
                {
                    CoreUtils.Destroy(roughClouds[i]);
                    CoreUtils.Destroy(fineClouds[i]);
                    roughClouds[i] = null;
                    fineClouds[i] = null;
                }
#if !UNITY_6000_0_OR_NEWER
                ReleaseIfDisabled(ref semanticTarget, false);
                ReleaseIfDisabled(ref semanticDepth, false);
                ReleaseIfDisabled(ref cloudTarget, false);
                ReleaseIfDisabled(ref shaftTarget, false);
                ReleaseIfDisabled(ref compositeTarget, false);
#endif
                cachedSettings = null;
                semanticCache.Clear();
                semanticDraws.Clear();
                cloudDraws.Clear();
                sharedMaterials.Clear();
                properties.Clear();
            }

            readonly struct SemanticDraw
            {
                internal readonly Renderer Renderer;
                internal readonly int Submesh;
                internal readonly Vector4 Encoded;

                internal SemanticDraw(Renderer renderer, int submesh, int index)
                {
                    Renderer = renderer;
                    Submesh = submesh;
                    // Zero in the first channel is the clear value. IDs 0–199 are encoded as 1–200.
                    Encoded = index < 0
                        ? new Vector4(0f, 2f / 255f, 0f, 0f)
                        : new Vector4((index % 200 + 1) / 255f, (index / 200) / 255f, 0f, 0f);
                }
            }

            readonly struct CloudDraw
            {
                internal readonly Matrix4x4 Matrix;
                internal readonly Color Tint;
                internal readonly float Density;
                internal readonly int Variant;
                readonly float distance;

                internal CloudDraw(Matrix4x4 matrix, Color tint, float density, float distance, int variant)
                {
                    Matrix = matrix;
                    Tint = tint;
                    Density = density;
                    Variant = variant;
                    this.distance = distance;
                }

                internal static int BackToFront(CloudDraw a, CloudDraw b) => b.distance.CompareTo(a.distance);
            }

            struct SceneFrame
            {
                internal bool Paper;
                internal bool PaperCoverage;
                internal bool PaperSky;
                internal float PaperShadowStrength;
                internal bool Ascii;
                internal bool Clouds;
                internal bool Shafts;
                internal int Quality;
                internal float Seconds;
                internal Vector4 Impact;
                internal Color Accent;
                internal PaperPalette Palette;
                internal Texture2D Patterns;
                internal Texture2D Atlas;
                internal float PaperRange;
                internal int Bands, CellWidth;
                internal float InkThreshold;
                internal float AsciiScale, StructuralMix;
                internal float CloudFade;
                internal float ShaftStrength;
                internal Vector3 Sun;
                internal Color SunColor;
                internal Vector4 SunPoint;
                internal int Width;
                internal int Height;
                internal int CloudWidth;
                internal int CloudHeight;

                internal bool NeedsIdMask => Ascii || PaperCoverage;
                internal Vector4 ScreenSize => new Vector4(Width, Height, 1f / Width, 1f / Height);
                internal Vector4 CloudSize => new Vector4(CloudWidth, CloudHeight, 1f / CloudWidth, 1f / CloudHeight);
            }
#if UNITY_6000_0_OR_NEWER
            sealed class GraphPassData
            {
                internal VisualPass Pass;
                internal SceneFrame Frame;
                internal TextureHandle Source;
                internal TextureHandle Ids;
                internal TextureHandle Clouds;
                internal TextureHandle Shafts;
            }

            public override void RecordRenderGraph(RenderGraph graph, ContextContainer frameData)
            {
                var resources = frameData.Get<UniversalResourceData>();
                if (resources.isActiveTargetBackBuffer)
                    return;

                TextureHandle source = resources.activeColorTexture;
                TextureHandle depth = resources.cameraDepthTexture;
                SceneFrame info = frame;
                if (!depth.IsValid())
                {
                    info.Ascii = false;
                    info.Clouds = false;
                    info.Shafts = false;
                    info.Paper = false;
                    info.PaperCoverage = false;
                    if (info.Impact.w == 0f)
                        return;
                }

                TextureDesc sourceDesc = graph.GetTextureDesc(source);
                TextureHandle ids = info.NeedsIdMask ? RecordIdMask(graph, sourceDesc, depth, info) : default;
                TextureHandle clouds = info.Clouds ? RecordClouds(graph, sourceDesc, depth, info) : default;
                TextureHandle shafts = info.Shafts ? RecordShafts(graph, sourceDesc, clouds, info) : default;
                TextureDesc outputDesc = sourceDesc;
                outputDesc.name = CompositeName;
                outputDesc.clearBuffer = false;
                outputDesc.msaaSamples = MSAASamples.None;
                outputDesc.bindTextureMS = false;
                TextureHandle output = graph.CreateTexture(outputDesc);

                using (var builder = graph.AddRasterRenderPass<GraphPassData>(CompositeName, out var data, profilingSampler))
                {
                    data.Pass = this;
                    data.Frame = info;
                    data.Source = source;
                    data.Ids = ids;
                    data.Clouds = clouds;
                    data.Shafts = shafts;
                    builder.UseTexture(source);
                    if (info.Paper || info.Ascii || info.Shafts)
                        builder.UseTexture(depth);
                    if (ids.IsValid())
                        builder.UseTexture(ids);
                    if (clouds.IsValid())
                        builder.UseTexture(clouds);
                    if (shafts.IsValid())
                        builder.UseTexture(shafts);
                    builder.SetRenderAttachment(output, 0, AccessFlags.Write);
                    builder.SetRenderFunc(static (GraphPassData passData, RasterGraphContext context) =>
                    {
                        VisualPass p = passData.Pass;
                        p.SetCompositeProperties(passData.Frame, false);
                        RTHandle sourceTexture = passData.Source;
                        p.properties.SetTexture(BlitTexture, sourceTexture);
                        if (sourceTexture.useScaling)
                            p.properties.SetVector(BlitScaleBias, sourceTexture.rtHandleProperties.rtHandleScale);
                        if (passData.Ids.IsValid())
                            p.properties.SetTexture(IdBuffer, (RTHandle)passData.Ids);
                        if (passData.Clouds.IsValid())
                            p.properties.SetTexture(CloudBuffer, (RTHandle)passData.Clouds);
                        if (passData.Shafts.IsValid())
                            p.properties.SetTexture(ShaftBuffer, (RTHandle)passData.Shafts);
                        context.cmd.DrawProcedural(Matrix4x4.identity, p.composite, 0, MeshTopology.Triangles,
                            3, 1, p.properties);
                    });
                }

                if (frameData.Get<UniversalCameraData>().resolveFinalTarget && sourceDesc.msaaSamples == MSAASamples.None)
                    resources.cameraColor = output;
                else
                    graph.AddBlitPass(output, source, Vector2.one, Vector2.zero, passName: "Haunt Camera Stack Composite");
            }

            static TextureDesc MaskDescriptor(TextureDesc source, int width, int height, string name, FilterMode filter)
            {
                return new TextureDesc(width, height)
                {
                    name = name,
                    dimension = source.dimension,
                    slices = source.slices,
                    colorFormat = GraphicsFormat.R8G8B8A8_UNorm,
                    filterMode = filter,
                    wrapMode = TextureWrapMode.Clamp,
                    clearBuffer = true,
                    clearColor = Color.clear
                };
            }

            TextureHandle RecordIdMask(RenderGraph graph, TextureDesc source, TextureHandle depth, SceneFrame info)
            {
                var colorDesc = MaskDescriptor(source, info.Width, info.Height, IdBufferName, FilterMode.Point);
                TextureHandle ids = graph.CreateTexture(colorDesc);
                var depthDesc = colorDesc;
                depthDesc.name = "Haunt Semantic Depth";
                depthDesc.colorFormat = GraphicsFormat.None;
                depthDesc.depthBufferBits = DepthBits.Depth24;
                TextureHandle privateDepth = graph.CreateTexture(depthDesc);

                using (var builder = graph.AddRasterRenderPass<GraphPassData>("Haunt Semantic IDs", out var data, MaskSampler))
                {
                    data.Pass = this;
                    data.Frame = info;
                    builder.UseTexture(depth);
                    builder.SetRenderAttachment(ids, 0, AccessFlags.Write);
                    builder.SetRenderAttachmentDepth(privateDepth, AccessFlags.ReadWrite);
                    builder.AllowGlobalStateModification(true);
                    builder.SetRenderFunc(static (GraphPassData passData, RasterGraphContext context) =>
                    {
                        VisualPass p = passData.Pass;
                        context.cmd.SetGlobalVector(Screen, passData.Frame.ScreenSize);
                        foreach (SemanticDraw draw in p.semanticDraws)
                        {
                            if (draw.Renderer)
                            {
                                context.cmd.SetGlobalVector(DrawId, draw.Encoded);
                                context.cmd.DrawRenderer(draw.Renderer, p.geometry, draw.Submesh, 0);
                            }
                        }

                        context.cmd.SetGlobalVector(DrawId, Vector4.zero);
                    });
                }

                return ids;
            }

            TextureHandle RecordClouds(RenderGraph graph, TextureDesc source, TextureHandle depth, SceneFrame info)
            {
                TextureHandle clouds = graph.CreateTexture(MaskDescriptor(source, info.CloudWidth, info.CloudHeight,
                    CloudsName, FilterMode.Bilinear));
                using (var builder = graph.AddRasterRenderPass<GraphPassData>("Haunt Cloud Layers", out var data, CloudSampler))
                {
                    data.Pass = this;
                    data.Frame = info;
                    builder.UseTexture(depth);
                    builder.SetRenderAttachment(clouds, 0, AccessFlags.ReadWrite);
                    builder.SetRenderFunc(static (GraphPassData passData, RasterGraphContext context) =>
                    {
                        VisualPass p = passData.Pass;
                        foreach (CloudDraw draw in p.cloudDraws)
                        {
                            Mesh mesh = p.CloudMesh(passData.Frame.Quality, draw.Variant);
                            p.SetCloudProperties(passData.Frame, draw);
                            context.cmd.DrawMesh(mesh, draw.Matrix, p.geometry, 0, 1, p.properties);
                        }
                    });
                }

                return clouds;
            }

            TextureHandle RecordShafts(RenderGraph graph, TextureDesc source,
                TextureHandle clouds, SceneFrame info)
            {
                TextureDesc desc = MaskDescriptor(source, info.CloudWidth, info.CloudHeight, ShaftsName, FilterMode.Bilinear);
                TextureHandle shafts = graph.CreateTexture(desc);
                using (var builder = graph.AddRasterRenderPass<GraphPassData>("Haunt Cloud Shafts", out var data, ShaftSampler))
                {
                    data.Pass = this;
                    data.Frame = info;
                    data.Clouds = clouds;
                    builder.UseTexture(clouds);
                    builder.SetRenderAttachment(shafts, 0, AccessFlags.Write);
                    builder.SetRenderFunc(static (GraphPassData passData, RasterGraphContext context) =>
                    {
                        VisualPass p = passData.Pass;
                        p.SetCompositeProperties(passData.Frame, true);
                        p.properties.SetTexture(CloudBuffer, (RTHandle)passData.Clouds);
                        context.cmd.DrawProcedural(Matrix4x4.identity, p.composite, 1, MeshTopology.Triangles,
                            3, 1, p.properties);
                    });
                }

                return shafts;
            }
#else
            public override void OnCameraSetup(CommandBuffer cmd, ref RenderingData renderingData)
            {
                RenderTextureDescriptor desc = renderingData.cameraData.cameraTargetDescriptor;
                desc.depthBufferBits = 0;
                desc.msaaSamples = 1;
                desc.bindMS = false;
                desc.useMipMap = false;
                desc.autoGenerateMips = false;
                RenderingUtils.ReAllocateIfNeeded(ref compositeTarget, desc, FilterMode.Bilinear,
                    TextureWrapMode.Clamp, name: CompositeName);

                desc.graphicsFormat = GraphicsFormat.R8G8B8A8_UNorm;
                if (frame.NeedsIdMask)
                {
                    RenderingUtils.ReAllocateIfNeeded(ref semanticTarget, desc, FilterMode.Point,
                        TextureWrapMode.Clamp, name: IdBufferName);
                    RenderTextureDescriptor depth = desc;
                    depth.graphicsFormat = GraphicsFormat.None;
                    depth.depthBufferBits = 24;
                    RenderingUtils.ReAllocateIfNeeded(ref semanticDepth, depth, FilterMode.Point,
                        TextureWrapMode.Clamp, name: "Haunt Semantic Depth");
                }

                desc.width = frame.CloudWidth;
                desc.height = frame.CloudHeight;
                if (frame.Clouds)
                    RenderingUtils.ReAllocateIfNeeded(ref cloudTarget, desc, FilterMode.Bilinear,
                        TextureWrapMode.Clamp, name: CloudsName);
                if (frame.Shafts)
                    RenderingUtils.ReAllocateIfNeeded(ref shaftTarget, desc, FilterMode.Bilinear,
                        TextureWrapMode.Clamp, name: ShaftsName);
            }

            public override void Execute(ScriptableRenderContext context, ref RenderingData renderingData)
            {
                var source = renderingData.cameraData.renderer.cameraColorTargetHandle;
                if (source == null || source.rt == null)
                    return;

                var cmd = CommandBufferPool.Get();
                try
                {
                    if (frame.NeedsIdMask)
                    {
                        using (new ProfilingScope(cmd, MaskSampler))
                        {
                            CoreUtils.SetRenderTarget(cmd, semanticTarget, semanticDepth, ClearFlag.All, Color.clear);
                            cmd.SetGlobalVector(Screen, frame.ScreenSize);
                            foreach (SemanticDraw draw in semanticDraws)
                            {
                                if (draw.Renderer)
                                {
                                    cmd.SetGlobalVector(DrawId, draw.Encoded);
                                    cmd.DrawRenderer(draw.Renderer, geometry, draw.Submesh, 0);
                                }
                            }

                            cmd.SetGlobalVector(DrawId, Vector4.zero);
                        }
                    }

                    if (frame.Clouds)
                    {
                        using (new ProfilingScope(cmd, CloudSampler))
                        {
                            CoreUtils.SetRenderTarget(cmd, cloudTarget, ClearFlag.Color, Color.clear);
                            foreach (CloudDraw draw in cloudDraws)
                            {
                                Mesh mesh = CloudMesh(frame.Quality, draw.Variant);
                                SetCloudProperties(frame, draw);
                                cmd.DrawMesh(mesh, draw.Matrix, geometry, 0, 1, properties);
                            }
                        }
                    }

                    if (frame.Shafts)
                    {
                        using (new ProfilingScope(cmd, ShaftSampler))
                        {
                            SetCompositeProperties(frame, true);
                            properties.SetTexture(CloudBuffer, cloudTarget);
                            CoreUtils.SetRenderTarget(cmd, shaftTarget);
                            cmd.DrawProcedural(Matrix4x4.identity, composite, 1, MeshTopology.Triangles, 3, 1, properties);
                        }
                    }

                    using (new ProfilingScope(cmd, profilingSampler))
                    {
                        SetCompositeProperties(frame, false);
                        if (frame.NeedsIdMask)
                            properties.SetTexture(IdBuffer, semanticTarget);
                        if (frame.Clouds)
                            properties.SetTexture(CloudBuffer, cloudTarget);
                        if (frame.Shafts)
                            properties.SetTexture(ShaftBuffer, shaftTarget);
                        properties.SetTexture(BlitTexture, source);
                        if (source.useScaling)
                            properties.SetVector(BlitScaleBias, source.rtHandleProperties.rtHandleScale);

                        CoreUtils.SetRenderTarget(cmd, compositeTarget);
                        cmd.DrawProcedural(Matrix4x4.identity, composite, 0, MeshTopology.Triangles, 3, 1, properties);
                        Blitter.BlitCameraTexture(cmd, compositeTarget, source);
                    }

                    context.ExecuteCommandBuffer(cmd);
                }
                finally
                {
                    CommandBufferPool.Release(cmd);
                }
            }

            static void ReleaseIfDisabled(ref RTHandle handle, bool enabled)
            {
                if (enabled)
                    return;

                handle?.Release();
                handle = null;
            }
#endif
        }
    }
}
