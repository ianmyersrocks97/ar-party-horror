#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Text;
using ARPartyHorror.Haunt.Bodycam;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.XR.ARFoundation;

namespace ARPartyHorror.Editor
{
    /// <summary>
    /// Idempotent URP 14.0.12 (Unity 2022.3.62f3) pipeline asset authoring tool for Haunt P3.
    /// Creates and wires:
    /// - Assets/Settings/HauntP3_UniversalRenderer.asset (UniversalRendererData)
    ///   - ARBackgroundRendererFeature (UnityEngine.XR.ARFoundation)
    ///   - BodycamDarknessFeature (ARPartyHorror.Haunt.Bodycam) with Assets/Shaders/BodycamDarkness.shader
    /// - Assets/Settings/HauntP3_URPAsset.asset (UniversalRenderPipelineAsset)
    /// Assigns the URP asset to GraphicsSettings.defaultRenderPipeline and every QualitySettings level
    /// so HorrorApkBuild.BuildP3()'s EnsureUrpReadinessForP3() passes cleanly.
    ///
    /// Batch invocation:
    ///   Unity.exe -batchmode -quit -projectPath phone -executeMethod ARPartyHorror.Editor.UrpP3AssetSetup.EnsureP3UrpAssets
    /// </summary>
    public static class UrpP3AssetSetup
    {
        public const string SettingsFolder = "Assets/Settings";
        public const string RendererAssetPath = "Assets/Settings/HauntP3_UniversalRenderer.asset";
        public const string UrpAssetPath = "Assets/Settings/HauntP3_URPAsset.asset";
        public const string BodycamShaderAssetPath = "Assets/Shaders/BodycamDarkness.shader";
        public const string BodycamShaderName = "Hidden/Haunt/BodycamDarkness";
        public const string OcclusionShaderAssetPath = "Assets/Shaders/HauntOcclusionDepthOnly.shader";
        public const string OcclusionShaderName = "Hidden/Haunt/OcclusionDepthOnly";
        public const string UrpUnlitShaderAssetPath = "Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader";
        public const string UrpUnlitShaderName = "Universal Render Pipeline/Unlit";

        [MenuItem("Haunt/P3/Setup URP Pipeline Assets")]
        public static void EnsureP3UrpAssets()
        {
            EnsureSettingsFolder();

            UniversalRendererData rendererData = EnsureUniversalRendererAsset();
            ARBackgroundRendererFeature arFeature = EnsureRendererFeature<ARBackgroundRendererFeature>(
                rendererData,
                "ARBackgroundRendererFeature",
                out bool createdArFeature);
            BodycamDarknessFeature bodycamFeature = EnsureRendererFeature<BodycamDarknessFeature>(
                rendererData,
                "BodycamDarknessFeature",
                out bool createdBodycamFeature);

            ConfigureArBackgroundFeature(arFeature);
            Shader bodycamShader = ConfigureBodycamDarknessFeature(bodycamFeature);
            EnsureFeatureOrder(rendererData, arFeature, bodycamFeature);
            // Transparent blood volumes sample this frame's room depth.
            rendererData.copyDepthMode = CopyDepthMode.AfterOpaques;

            rendererData.SetDirty();
            EditorUtility.SetDirty(rendererData);
            AssetDatabase.SaveAssets();

            UniversalRenderPipelineAsset urpAsset = EnsureUrpPipelineAsset(rendererData);
            urpAsset.supportsCameraDepthTexture = true;
            var lights = new SerializedObject(urpAsset);
            lights.FindProperty("m_AdditionalLightsRenderingMode").intValue = (int)LightRenderingMode.PerPixel;
            lights.FindProperty("m_AdditionalLightShadowsSupported").boolValue = false;
            lights.FindProperty("m_MainLightShadowsSupported").boolValue = false;
            lights.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(urpAsset);

            GraphicsSettings.defaultRenderPipeline = urpAsset;
            QualitySettings.renderPipeline = urpAsset;
            int qualityLevelsUpdated = AssignUrpToAllQualityLevels(urpAsset);
            EnsureAlwaysIncludedShader(OcclusionShaderAssetPath, OcclusionShaderName);
            EnsureAlwaysIncludedShader(UrpUnlitShaderAssetPath, UrpUnlitShaderName);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntRoomSurface.shader", ARPartyHorror.Haunt.RoomHauntEffects.SurfaceShader);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntSpirit.shader", ARPartyHorror.Haunt.RoomHauntEffects.SpiritShader);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntLens.shader", ARPartyHorror.Haunt.RoomScares.LensShader);
            foreach (string name in new System.Collections.Generic.HashSet<string>(ARPartyHorror.Haunt.Bodycam.HauntStyle.MonsterShaders.Values) { ARPartyHorror.Haunt.Bodycam.StyleDebris.ShaderName })
                EnsureAlwaysIncludedShader("Assets/Shaders/Haunt" + name.Substring("Hidden/Haunt/".Length) + ".shader", name);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntThing.shader", ARPartyHorror.Haunt.Things.ShaderName);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntCabinet.shader", ARPartyHorror.Haunt.WallCabinet.ShaderName);
            EnsureAlwaysIncludedShader("Assets/Shaders/HauntBadge.shader", ARPartyHorror.Haunt.BadgeStage.ShaderName);

            EditorUtility.SetDirty(urpAsset);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();

            VerifySetup(
                rendererData,
                urpAsset,
                arFeature,
                bodycamFeature,
                bodycamShader,
                createdArFeature,
                createdBodycamFeature,
                qualityLevelsUpdated);
        }

        private static void EnsureAlwaysIncludedShader(string assetPath, string shaderName)
        {
            Shader shader = AssetDatabase.LoadAssetAtPath<Shader>(assetPath) ?? Shader.Find(shaderName);
            if (shader == null)
            {
                Debug.LogWarning("[UrpP3AssetSetup] Optional shader not found for AlwaysIncludedShaders: " + assetPath);
                return;
            }

            UnityEngine.Object[] graphicsAssets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
            if (graphicsAssets == null || graphicsAssets.Length == 0) return;

            var graphicsSo = new SerializedObject(graphicsAssets[0]);
            SerializedProperty alwaysIncluded = graphicsSo.FindProperty("m_AlwaysIncludedShaders");
            if (alwaysIncluded == null || !alwaysIncluded.isArray) return;

            for (int i = 0; i < alwaysIncluded.arraySize; i++)
            {
                if (alwaysIncluded.GetArrayElementAtIndex(i).objectReferenceValue == shader)
                {
                    return;
                }
            }

            int idx = alwaysIncluded.arraySize;
            alwaysIncluded.InsertArrayElementAtIndex(idx);
            alwaysIncluded.GetArrayElementAtIndex(idx).objectReferenceValue = shader;
            graphicsSo.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(graphicsAssets[0]);
        }

        private static void EnsureSettingsFolder()
        {
            if (!AssetDatabase.IsValidFolder(SettingsFolder))
            {
                AssetDatabase.CreateFolder("Assets", "Settings");
            }
        }

        private static UniversalRendererData EnsureUniversalRendererAsset()
        {
            var rendererData = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(RendererAssetPath);
            bool created = false;
            if (rendererData == null)
            {
                rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
                rendererData.name = "HauntP3_UniversalRenderer";

                string defaultPostProcessPath = UniversalRenderPipelineAsset.packagePath + "/Runtime/Data/PostProcessData.asset";
                var postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>(defaultPostProcessPath);
                if (postProcessData != null)
                {
                    rendererData.postProcessData = postProcessData;
                }

                AssetDatabase.CreateAsset(rendererData, RendererAssetPath);
                created = true;
            }
            else if (rendererData.postProcessData == null)
            {
                string defaultPostProcessPath = UniversalRenderPipelineAsset.packagePath + "/Runtime/Data/PostProcessData.asset";
                var postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>(defaultPostProcessPath);
                if (postProcessData != null)
                {
                    rendererData.postProcessData = postProcessData;
                }
            }

            // Populate URP 14 [Reload] shader references (including coreBlitPS / coreBlitColorAndDepthPS for Blitter).
            ResourceReloader.ReloadAllNullIn(rendererData, UniversalRenderPipelineAsset.packagePath);
            if (rendererData.postProcessData != null)
            {
                ResourceReloader.ReloadAllNullIn(rendererData.postProcessData, UniversalRenderPipelineAsset.packagePath);
            }

            if (created)
            {
                EditorUtility.SetDirty(rendererData);
                AssetDatabase.SaveAssets();
            }

            return rendererData;
        }

        private static T EnsureRendererFeature<T>(
            UniversalRendererData rendererData,
            string featureName,
            out bool created) where T : ScriptableRendererFeature
        {
            created = false;
            var so = new SerializedObject(rendererData);
            so.Update();

            SerializedProperty featuresProp = so.FindProperty("m_RendererFeatures");
            SerializedProperty mapProp = so.FindProperty("m_RendererFeatureMap");
            if (featuresProp == null || !featuresProp.isArray)
            {
                throw new InvalidOperationException("UniversalRendererData is missing serialized array m_RendererFeatures.");
            }

            // Remove any broken null slots first so m_RendererFeatures and m_RendererFeatureMap stay clean.
            bool prunedNulls = PruneNullFeatures(featuresProp, mapProp);
            if (prunedNulls)
            {
                so.ApplyModifiedPropertiesWithoutUndo();
                PruneOrphanedFeatureSubAssets(rendererData, featuresProp);
                so.Update();
                featuresProp = so.FindProperty("m_RendererFeatures");
                mapProp = so.FindProperty("m_RendererFeatureMap");
            }

            T existing = null;
            for (int i = 0; i < featuresProp.arraySize; i++)
            {
                var obj = featuresProp.GetArrayElementAtIndex(i).objectReferenceValue as T;
                if (obj != null)
                {
                    existing = obj;
                    break;
                }
            }

            if (existing != null)
            {
                SyncFeatureMap(featuresProp, mapProp);
                so.ApplyModifiedPropertiesWithoutUndo();
                return existing;
            }

            T feature = ScriptableObject.CreateInstance<T>();
            feature.name = featureName;
            feature.SetActive(true);

            AssetDatabase.AddObjectToAsset(feature, rendererData);
            AssetDatabase.SaveAssets();

            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(feature, out _, out long localId);

            int newIndex = featuresProp.arraySize;
            featuresProp.arraySize = newIndex + 1;
            featuresProp.GetArrayElementAtIndex(newIndex).objectReferenceValue = feature;

            if (mapProp != null && mapProp.isArray)
            {
                SyncFeatureMap(featuresProp, mapProp);
                if (mapProp.arraySize > newIndex && mapProp.GetArrayElementAtIndex(newIndex).longValue == 0)
                {
                    mapProp.GetArrayElementAtIndex(newIndex).longValue = localId;
                }
            }

            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(feature);
            EditorUtility.SetDirty(rendererData);
            AssetDatabase.SaveAssets();

            created = true;
            return feature;
        }

        private static void ConfigureArBackgroundFeature(ARBackgroundRendererFeature feature)
        {
            if (feature == null) return;
            feature.SetActive(true);
            var so = new SerializedObject(feature);
            so.Update();
            SerializedProperty activeProp = so.FindProperty("m_Active");
            if (activeProp != null)
            {
                activeProp.boolValue = true;
            }
            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(feature);
        }

        private static Shader ConfigureBodycamDarknessFeature(BodycamDarknessFeature feature)
        {
            if (feature == null)
            {
                throw new InvalidOperationException("BodycamDarknessFeature was not created.");
            }

            Shader shader = AssetDatabase.LoadAssetAtPath<Shader>(BodycamShaderAssetPath);
            if (shader == null)
            {
                shader = Shader.Find(BodycamShaderName);
            }
            if (shader == null)
            {
                throw new InvalidOperationException(
                    $"Required bodycam shader not found at '{BodycamShaderAssetPath}' (name '{BodycamShaderName}').");
            }

            feature.SetActive(true);

            var so = new SerializedObject(feature);
            so.Update();

            SerializedProperty activeProp = so.FindProperty("m_Active");
            if (activeProp != null)
            {
                activeProp.boolValue = true;
            }

            SerializedProperty shaderProp = so.FindProperty("config.shader");
            if (shaderProp == null)
            {
                throw new InvalidOperationException("BodycamDarknessFeature is missing serialized property 'config.shader'.");
            }
            shaderProp.objectReferenceValue = shader;

            SerializedProperty passEventProp = so.FindProperty("config.passEvent");
            if (passEventProp != null)
            {
                passEventProp.intValue = (int)RenderPassEvent.BeforeRenderingPostProcessing;
            }

            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(feature);
            return shader;
        }

        private static void EnsureFeatureOrder(
            UniversalRendererData rendererData,
            ARBackgroundRendererFeature arFeature,
            BodycamDarknessFeature bodycamFeature)
        {
            var so = new SerializedObject(rendererData);
            so.Update();

            SerializedProperty featuresProp = so.FindProperty("m_RendererFeatures");
            SerializedProperty mapProp = so.FindProperty("m_RendererFeatureMap");
            if (featuresProp == null || !featuresProp.isArray) return;

            int arIndex = -1;
            int bodycamIndex = -1;
            for (int i = 0; i < featuresProp.arraySize; i++)
            {
                UnityEngine.Object obj = featuresProp.GetArrayElementAtIndex(i).objectReferenceValue;
                if (obj == arFeature) arIndex = i;
                else if (obj == bodycamFeature) bodycamIndex = i;
            }

            if (arIndex >= 0 && bodycamIndex >= 0 && arIndex > bodycamIndex)
            {
                featuresProp.MoveArrayElement(arIndex, bodycamIndex);
            }

            SyncFeatureMap(featuresProp, mapProp);
            so.ApplyModifiedPropertiesWithoutUndo();
        }

        private static UniversalRenderPipelineAsset EnsureUrpPipelineAsset(UniversalRendererData rendererData)
        {
            var urpAsset = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(UrpAssetPath);
            bool created = false;
            if (urpAsset == null)
            {
                urpAsset = UniversalRenderPipelineAsset.Create(rendererData);
                urpAsset.name = "HauntP3_URPAsset";
                AssetDatabase.CreateAsset(urpAsset, UrpAssetPath);
                created = true;
            }

            var so = new SerializedObject(urpAsset);
            so.Update();

            SerializedProperty rendererListProp = so.FindProperty("m_RendererDataList");
            if (rendererListProp != null && rendererListProp.isArray)
            {
                if (rendererListProp.arraySize == 0)
                {
                    rendererListProp.arraySize = 1;
                }
                rendererListProp.GetArrayElementAtIndex(0).objectReferenceValue = rendererData;
            }

            SerializedProperty defaultIndexProp = so.FindProperty("m_DefaultRendererIndex");
            if (defaultIndexProp != null)
            {
                defaultIndexProp.intValue = 0;
            }

            // Shadow maps stay off: nothing in the app casts shadows, and they risk GPU context loss on the
            // Pixel 10 (PowerVR DXT-48-1536).
            foreach (string name in new[] { "m_MainLightShadowsSupported", "m_AdditionalLightShadowsSupported" })
            {
                SerializedProperty shadowProp = so.FindProperty(name);
                if (shadowProp == null) throw new InvalidOperationException("URP asset is missing " + name);
                shadowProp.boolValue = false;
            }

            // Apply mobile AR defaults (LDR, no MSAA, SRP Batcher enabled) only when newly creating the URP asset,
            // preserving any intentional HDR/MSAA/SRP Batcher tuning on an existing asset.
            if (created)
            {
                SerializedProperty hdrProp = so.FindProperty("m_SupportsHDR");
                if (hdrProp != null) hdrProp.boolValue = false;

                SerializedProperty msaaProp = so.FindProperty("m_MSAA");
                if (msaaProp != null) msaaProp.intValue = (int)MsaaQuality.Disabled;

                SerializedProperty srpBatcherProp = so.FindProperty("m_UseSRPBatcher");
                if (srpBatcherProp != null) srpBatcherProp.boolValue = true;
            }

            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(urpAsset);
            return urpAsset;
        }

        private static int AssignUrpToAllQualityLevels(UniversalRenderPipelineAsset urpAsset)
        {
            UnityEngine.Object[] qualityAssets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/QualitySettings.asset");
            if (qualityAssets == null || qualityAssets.Length == 0)
            {
                throw new InvalidOperationException("ProjectSettings/QualitySettings.asset could not be loaded.");
            }

            var so = new SerializedObject(qualityAssets[0]);
            so.Update();

            SerializedProperty levelsProp = so.FindProperty("m_QualitySettings");
            if (levelsProp == null || !levelsProp.isArray)
            {
                throw new InvalidOperationException("ProjectSettings/QualitySettings.asset is missing m_QualitySettings array.");
            }

            int updated = 0;
            for (int i = 0; i < levelsProp.arraySize; i++)
            {
                SerializedProperty levelProp = levelsProp.GetArrayElementAtIndex(i);
                SerializedProperty rpProp = levelProp.FindPropertyRelative("customRenderPipeline");
                if (rpProp != null)
                {
                    rpProp.objectReferenceValue = urpAsset;
                    updated++;
                }
            }

            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(qualityAssets[0]);
            return updated;
        }

        private static bool PruneNullFeatures(SerializedProperty featuresProp, SerializedProperty mapProp)
        {
            bool pruned = false;
            for (int i = featuresProp.arraySize - 1; i >= 0; i--)
            {
                if (featuresProp.GetArrayElementAtIndex(i).objectReferenceValue == null)
                {
                    featuresProp.DeleteArrayElementAtIndex(i);
                    if (mapProp != null && mapProp.isArray && i < mapProp.arraySize)
                    {
                        mapProp.DeleteArrayElementAtIndex(i);
                    }
                    pruned = true;
                }
            }
            return pruned;
        }

        private static void PruneOrphanedFeatureSubAssets(UniversalRendererData rendererData, SerializedProperty featuresProp)
        {
            if (rendererData == null || featuresProp == null) return;
            string assetPath = AssetDatabase.GetAssetPath(rendererData);
            if (string.IsNullOrEmpty(assetPath)) return;

            var referenced = new HashSet<UnityEngine.Object>();
            for (int i = 0; i < featuresProp.arraySize; i++)
            {
                UnityEngine.Object obj = featuresProp.GetArrayElementAtIndex(i).objectReferenceValue;
                if (obj != null) referenced.Add(obj);
            }

            UnityEngine.Object[] allSubAssets = AssetDatabase.LoadAllAssetsAtPath(assetPath);
            bool removedAny = false;
            for (int i = 0; i < allSubAssets.Length; i++)
            {
                UnityEngine.Object sub = allSubAssets[i];
                if (sub == null || sub == rendererData) continue;
                if (sub is ScriptableRendererFeature && !referenced.Contains(sub))
                {
                    UnityEngine.Object.DestroyImmediate(sub, allowDestroyingAssets: true);
                    removedAny = true;
                }
            }

            if (removedAny)
            {
                EditorUtility.SetDirty(rendererData);
                AssetDatabase.SaveAssets();
            }
        }

        private static void SyncFeatureMap(SerializedProperty featuresProp, SerializedProperty mapProp)
        {
            if (mapProp == null || !mapProp.isArray) return;

            mapProp.arraySize = featuresProp.arraySize;
            for (int i = 0; i < featuresProp.arraySize; i++)
            {
                UnityEngine.Object obj = featuresProp.GetArrayElementAtIndex(i).objectReferenceValue;
                long localId = 0;
                if (obj != null)
                {
                    AssetDatabase.TryGetGUIDAndLocalFileIdentifier(obj, out _, out localId);
                }
                mapProp.GetArrayElementAtIndex(i).longValue = localId;
            }
        }

        private static void VerifySetup(
            UniversalRendererData rendererData,
            UniversalRenderPipelineAsset urpAsset,
            ARBackgroundRendererFeature arFeature,
            BodycamDarknessFeature bodycamFeature,
            Shader bodycamShader,
            bool createdArFeature,
            bool createdBodycamFeature,
            int qualityLevelsUpdated)
        {
            if (GraphicsSettings.defaultRenderPipeline != urpAsset)
            {
                throw new InvalidOperationException(
                    "URP_P3_SETUP_FAILED GraphicsSettings.defaultRenderPipeline was not set to HauntP3_URPAsset.");
            }

            var featureNames = new List<string>();
            bool hasAr = false;
            bool hasBodycam = false;
            foreach (ScriptableRendererFeature feature in rendererData.rendererFeatures)
            {
                if (feature == null) continue;
                featureNames.Add(feature.GetType().Name + (feature.isActive ? ":active" : ":inactive"));
                if (feature is ARBackgroundRendererFeature) hasAr = true;
                if (feature is BodycamDarknessFeature) hasBodycam = true;
            }

            if (!hasAr || !hasBodycam || arFeature == null || bodycamFeature == null)
            {
                throw new InvalidOperationException(
                    $"URP_P3_SETUP_FAILED Missing required renderer features (ARBackground={hasAr}, BodycamDarkness={hasBodycam}).");
            }

            var bodycamSo = new SerializedObject(bodycamFeature);
            Shader serializedShader = bodycamSo.FindProperty("config.shader")?.objectReferenceValue as Shader;
            if (serializedShader == null)
            {
                throw new InvalidOperationException(
                    "URP_P3_SETUP_FAILED BodycamDarknessFeature config.shader did not serialize.");
            }

            var summary = new StringBuilder();
            summary.Append("URP_P3_SETUP_OK");
            summary.Append(" urpAsset=").Append(UrpAssetPath);
            summary.Append(" renderer=").Append(RendererAssetPath);
            summary.Append(" defaultRenderPipeline=").Append(GraphicsSettings.defaultRenderPipeline.name);
            summary.Append(" qualityLevels=").Append(qualityLevelsUpdated);
            summary.Append(" features=[").Append(string.Join(", ", featureNames)).Append(']');
            summary.Append(" createdAr=").Append(createdArFeature);
            summary.Append(" createdBodycam=").Append(createdBodycamFeature);
            summary.Append(" bodycamShader=").Append(serializedShader.name);
            summary.Append(" (expected=").Append(bodycamShader.name).Append(')');

            Debug.Log(summary.ToString());
        }
    }
}
#endif
