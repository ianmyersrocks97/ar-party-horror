#if UNITY_ANDROID
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

public static class BuildSpellcraftAndroid
{
    // Build the touch sample under its own identifier. This is an offline lab,
    // not a replacement for Haunt and it does not start an AR session.
    [MenuItem("Spellcraft/Build Android touch lab")]
    public static void Build()
    {
        PrepareHollow.Open();
        var android = NamedBuildTarget.Android;
        PlayerSettings.SetApplicationIdentifier(android, "online.mominc.spellcraft.lab");
        PlayerSettings.SetScriptingBackend(android, ScriptingImplementation.IL2CPP);
        PlayerSettings.SetIl2CppCompilerConfiguration(android, Il2CppCompilerConfiguration.Release);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64 | AndroidArchitecture.X86_64;
        PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel26;
        PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
        PlayerSettings.Android.useCustomKeystore = false;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3, GraphicsDeviceType.Vulkan });
        PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
        PlayerSettings.allowedAutorotateToLandscapeLeft = true;
        PlayerSettings.allowedAutorotateToLandscapeRight = true;
        PlayerSettings.allowedAutorotateToPortrait = true;
        EditorUserBuildSettings.buildAppBundle = false;
        EditorUserBuildSettings.exportAsGoogleAndroidProject = false;
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/visual-suite/Android"));
        Directory.CreateDirectory(folder);
        var request = new BuildPlayerOptions {
            scenes = new[] { PrepareHollow.ScenePath }, locationPathName = Path.Combine(folder, "Spellcraft-Lab.apk"),
            target = BuildTarget.Android, options = BuildOptions.StrictMode
        };
        BuildReport report = BuildPipeline.BuildPlayer(request);
        if (report.summary.result != BuildResult.Succeeded)
            throw new Exception("Android player build failed with " + report.summary.totalErrors + " errors");
        Debug.Log("Spellcraft Android player ready. " + report.summary.totalSize + " bytes");
    }
}
#endif
