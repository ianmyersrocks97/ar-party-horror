using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

public static class PrepareHollow
{
    public const string ScenePath = "Assets/Windmill Hollow.unity";
    static string Output => Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/visual-suite"));

    [MenuItem("Spellcraft/Prepare village")]
    public static void Prepare()
    {
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        VerifyVisuals.Configure();
        var pipeline = GraphicsSettings.defaultRenderPipeline as UniversalRenderPipelineAsset;
        if (!pipeline) throw new InvalidOperationException("Missing Visual Suite URP pipeline");
        pipeline.shadowDistance = 41f;
        var data = new SerializedObject(pipeline);
        data.FindProperty("m_MainLightShadowsSupported").boolValue = true;
        data.FindProperty("m_SoftShadowsSupported").boolValue = true;
        data.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(pipeline);
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var sample = new GameObject("Spellcraft").AddComponent<WindmillHollow>();
        sample.Village = AssetDatabase.LoadAssetAtPath<TextAsset>("Assets/WindmillHollow.json");
        sample.SurfaceShader = AssetDatabase.LoadAssetAtPath<Shader>("Assets/HollowSurface.shader");
        sample.SkyShader = AssetDatabase.LoadAssetAtPath<Shader>("Assets/HollowSky.shader");
        if (!sample.Village || !sample.SurfaceShader || !sample.SkyShader)
            throw new InvalidOperationException("Lab assets missing");
        if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new IOException("Could not save sample scene");
        EditorBuildSettings.scenes = new [] { new EditorBuildSettingsScene(ScenePath, true) };
        PlayerSettings.companyName = "MOM Inc";
        PlayerSettings.productName = "Spellcraft";
        PlayerSettings.defaultScreenWidth = 1280;
        PlayerSettings.defaultScreenHeight = 800;
        PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
        PlayerSettings.resizableWindow = true;
        PlayerSettings.runInBackground = true;
        PlayerSettings.colorSpace = ColorSpace.Linear;
        AssetDatabase.SaveAssets();
        Directory.CreateDirectory(Output);
        Debug.Log("Spellcraft village ready in " + ScenePath);
    }

    [MenuItem("Spellcraft/Open village")]
    public static void Open()
    {
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        if (!File.Exists(ScenePath)) Prepare();
        else EditorSceneManager.OpenScene(ScenePath);
    }

    public static void Verify()
    {
        Open();
        if (Array.IndexOf(Environment.GetCommandLineArgs(), "-verifySpellcraft") < 0)
            throw new ArgumentException("Pass -verifySpellcraft to run Play Mode checks");
        // Let editor startup finish before changing domains. Entering immediately can
        // invalidate the pending search-index enumeration in 6000.6 batch runs.
        EditorApplication.delayCall += () => EditorApplication.delayCall += () => EditorApplication.EnterPlaymode();
    }

    [MenuItem("Spellcraft/Build Windows player")]
    public static void Build()
    {
        Open();
        string folder = Path.Combine(Output, "Windows");
        Directory.CreateDirectory(folder);
        var request = new BuildPlayerOptions {
            scenes = new[] { ScenePath }, locationPathName = Path.Combine(folder, "Spellcraft.exe"),
            target = BuildTarget.StandaloneWindows64, options = BuildOptions.StrictMode
        };
        BuildReport report = BuildPipeline.BuildPlayer(request);
        if (report.summary.result != BuildResult.Succeeded)
            throw new Exception("Player build failed with " + report.summary.totalErrors + " errors");
        Debug.Log("Spellcraft player ready. " + report.summary.totalSize + " bytes");
    }
}