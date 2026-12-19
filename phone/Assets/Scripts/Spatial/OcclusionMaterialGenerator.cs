using UnityEngine;
#if HAUNT_GLTFAST_OCCLUSION
using GLTFast;
using GLTFast.Logging;
using GLTFast.Materials;
using GLTFast.Schema;
#endif

namespace ARPartyHorror.Rendering
{
    /// <summary>
    /// Lane B4 depth-only occlusion material source for the reconstructed room mesh, plus tiny unlit prop materials.
    /// Lives in Scripts/Spatial (Assembly-CSharp) while keeping namespace ARPartyHorror.Rendering so all callers stay
    /// source-compatible AND optional HAUNT_GLTFAST_OCCLUSION compiles directly against glTFast without asmdef coupling.
    ///
    /// Why: glTFast's stock URP generator pulls the PBR shader graph (the "glTF/*" always-included shaders that cost ~12k
    /// variants and OOM the shader compiler, see HorrorApkBuild.ExcludeMapperShaders). Occlusion / collision meshes need NO
    /// colour, so every glTF material maps to ONE cached depth-only material.
    ///
    /// Always compiled: GetDepthOnlyMaterial / ApplyDepthOnly / AttachMeshColliders / CreateUnlit (usable with any loader).
    /// Optional glTFast hook: define HAUNT_GLTFAST_OCCLUSION (Scripting Define Symbols) to make this class implement
    /// GLTFast.Materials.IMaterialGenerator for glTFast 6.0.1, then `new GltfImport(materialGenerator: new OcclusionMaterialGenerator())`.
    ///
    /// Shader resolution (Shader.Find - the shader must be in the player build / AlwaysIncludedShaders):
    ///   1. "Hidden/Haunt/OcclusionDepthOnly" (Assets/Shaders/HauntOcclusionDepthOnly.shader) -> real ColorMask 0 + DepthOnly pass.
    ///   2. fallback "Universal Render Pipeline/Unlit" driven with Blend Zero One + ZWrite On at queue 1990 (colour-neutral, writes depth).
    /// </summary>
    public sealed class OcclusionMaterialGenerator
#if HAUNT_GLTFAST_OCCLUSION
        : IMaterialGenerator
#endif
    {
        public const string DepthOnlyShaderName = "Hidden/Haunt/OcclusionDepthOnly";
        public const string UrpUnlitShaderName = "Universal Render Pipeline/Unlit";
        public const int OcclusionRenderQueue = 1990; // Geometry-10: before virtual props (2000) so they depth-test against the room

        static Material _depthOnly;
        static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        static readonly int ColorId = Shader.PropertyToID("_Color");
        static readonly int SrcBlendId = Shader.PropertyToID("_SrcBlend");
        static readonly int DstBlendId = Shader.PropertyToID("_DstBlend");
        static readonly int ZWriteId = Shader.PropertyToID("_ZWrite");
        static readonly int SurfaceId = Shader.PropertyToID("_Surface");

        /// <summary>Shared, cached depth-only material (null only when neither shader exists in the build; a warning is logged once).</summary>
        public static Material GetDepthOnlyMaterial()
        {
            if (_depthOnly != null) return _depthOnly;
            var shader = Shader.Find(DepthOnlyShaderName);
            if (shader != null)
            {
                _depthOnly = new Material(shader) { name = "HauntOcclusionDepthOnly", renderQueue = OcclusionRenderQueue };
                return _depthOnly;
            }
            shader = Shader.Find(UrpUnlitShaderName);
            if (shader == null)
            {
                Debug.LogWarning("[OcclusionMaterialGenerator] neither " + DepthOnlyShaderName + " nor " + UrpUnlitShaderName + " is in the build; occlusion disabled.");
                return null;
            }
            var m = new Material(shader) { name = "HauntOcclusionDepthOnly(urp-unlit-fallback)" };
            if (m.HasProperty(BaseColorId)) m.SetColor(BaseColorId, Color.black);
            if (m.HasProperty(SrcBlendId)) m.SetFloat(SrcBlendId, (float)UnityEngine.Rendering.BlendMode.Zero); // out = dst*1 + src*0 -> no colour change
            if (m.HasProperty(DstBlendId)) m.SetFloat(DstBlendId, (float)UnityEngine.Rendering.BlendMode.One);
            if (m.HasProperty(ZWriteId)) m.SetFloat(ZWriteId, 1f);
            m.renderQueue = OcclusionRenderQueue;
            _depthOnly = m;
            return _depthOnly;
        }

        /// <summary>Unlit colour material for AR props. alpha &lt; 1 => alpha-blended, no depth write. Never throws; null only if no shader found.</summary>
        public static Material CreateUnlit(Color color)
        {
            var shader = Shader.Find(UrpUnlitShaderName);
            if (shader == null) shader = Shader.Find("Sprites/Default");
            if (shader == null) shader = Shader.Find("Unlit/Color");
            if (shader == null) return null;
            var m = new Material(shader) { name = "HauntProp" };
            if (m.HasProperty(BaseColorId)) m.SetColor(BaseColorId, color);
            if (m.HasProperty(ColorId)) m.SetColor(ColorId, color);
            if (color.a < 0.999f)
            {
                if (m.HasProperty(SurfaceId)) m.SetFloat(SurfaceId, 1f);
                if (m.HasProperty(SrcBlendId)) m.SetFloat(SrcBlendId, (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
                if (m.HasProperty(DstBlendId)) m.SetFloat(DstBlendId, (float)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
                if (m.HasProperty(ZWriteId)) m.SetFloat(ZWriteId, 0f);
                m.SetOverrideTag("RenderType", "Transparent");
                m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                m.renderQueue = 3000;
            }
            return m;
        }

        /// <summary>Re-skins every renderer under root with the shared depth-only material (no shadows, no probes). Returns renderer count.</summary>
        public static int ApplyDepthOnly(GameObject root)
        {
            var mat = GetDepthOnlyMaterial();
            if (root == null || mat == null) return 0;
            var renderers = root.GetComponentsInChildren<Renderer>(true);
            for (int i = 0; i < renderers.Length; i++)
            {
                var r = renderers[i];
                r.sharedMaterial = mat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
                r.lightProbeUsage = UnityEngine.Rendering.LightProbeUsage.Off;
                r.reflectionProbeUsage = UnityEngine.Rendering.ReflectionProbeUsage.Off;
            }
            return renderers.Length;
        }

        /// <summary>
        /// Adds a NON-convex MeshCollider to every MeshFilter under root. Non-readable meshes cannot be cooked at runtime, so they
        /// are skipped and counted. Returns (attached, skipped).
        /// </summary>
        public static (int attached, int skipped) AttachMeshColliders(GameObject root, int layer = -1)
        {
            int attached = 0, skipped = 0;
            if (root == null) return (0, 0);
            var filters = root.GetComponentsInChildren<MeshFilter>(true);
            for (int i = 0; i < filters.Length; i++)
            {
                var mesh = filters[i].sharedMesh;
                if (mesh == null || mesh.vertexCount < 3 || !mesh.isReadable) { skipped++; continue; }
                var go = filters[i].gameObject;
                if (layer >= 0) go.layer = layer;
                var col = go.GetComponent<MeshCollider>();
                if (col == null) col = go.AddComponent<MeshCollider>();
                col.convex = false; // room geometry is concave; convex would fill the room
                col.sharedMesh = mesh;
                attached++;
            }
            if (skipped > 0) Debug.LogWarning("[OcclusionMaterialGenerator] " + skipped + " mesh(es) skipped for MeshCollider (not readable / degenerate).");
            return (attached, skipped);
        }

#if HAUNT_GLTFAST_OCCLUSION
        // ---- GLTFast.Materials.IMaterialGenerator (glTFast 6.0.x) ----
        public Material GetDefaultMaterial(bool pointsSupport = false) { return GetDepthOnlyMaterial(); }

        public Material GenerateMaterial(MaterialBase gltfMaterial, IGltfReadable gltf, bool pointsSupport = false)
        {
            return GetDepthOnlyMaterial(); // every glTF material -> one shared depth-only material (no PBR variants)
        }

        public void SetLogger(ICodeLogger logger) { }
#endif
    }
}
