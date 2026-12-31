using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Android;
using UnityEditor.Build.Reporting;
using UnityEditor.XR.Management;
using UnityEditor.XR.Management.Metadata;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.Management;

public static class HorrorApkBuild
{
    const string PackageName = "com.horror.party.test";

    static string RepoRoot()
    {
        return Path.GetFullPath(Path.Combine(Application.dataPath, "../..")).Replace('\\', '/');
    }

    public static void Build()
    {
        Configure();
        string apkPath = RepoRoot() + "/builds/android/horror-phase01-pixel10-4e9c21f-dirty-20261115-v4.apk";
        Directory.CreateDirectory(Path.GetDirectoryName(apkPath));
        var report = BuildPipeline.BuildPlayer(
            EditorBuildSettings.scenes,
            apkPath,
            BuildTarget.Android,
            BuildOptions.Development);
        var summary = report.summary;
        if (summary.result != BuildResult.Succeeded)
        {
            Debug.LogError("BUILD_FAILED " + summary.result + " errors=" + summary.totalErrors);
            EditorApplication.Exit(1);
            return;
        }
        Debug.Log("BUILD_OK " + apkPath + " bytes=" + summary.totalSize);
        EditorApplication.Exit(0);
    }

    public static void BuildMapper()
    {
        Configure(5, true);
        string output = RepoRoot() + "/builds/android/haunt-v5.apk";
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, output, BuildTarget.Android, BuildOptions.Development);
        Debug.Log("MAPPER_BUILD_" + report.summary.result + " bytes=" + report.summary.totalSize + " errors=" + report.summary.totalErrors);
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }

    public static void BuildLocationTest()
    {
        Debug.Log("LOCATION_TEST_BURST_DISABLED=" + Environment.GetCommandLineArgs().Contains("--burst-disable-compilation"));
        ARPartyHorror.Editor.RoomLocationTrackerCheck.Validate();
        Configure(6, true);
        string output = RepoRoot() + "/builds/android/haunt-v6-location-test.apk";
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, output, BuildTarget.Android, BuildOptions.Development);
        Debug.Log("LOCATION_BUILD_" + report.summary.result + " bytes=" + report.summary.totalSize + " errors=" + report.summary.totalErrors);
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }

    public static void BuildFullPassTest()
    {
        ARPartyHorror.Editor.RoomLocationTrackerCheck.Validate();
        Configure(7, true);
        string output = RepoRoot() + "/builds/android/haunt-v7-full-pass-test.apk";
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, output, BuildTarget.Android, BuildOptions.Development);
        Debug.Log("FULL_PASS_BUILD_" + report.summary.result + " apkBytes=" + (File.Exists(output) ? new FileInfo(output).Length : 0) + " errors=" + report.summary.totalErrors);
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded && report.summary.totalErrors == 0 ? 0 : 1);
    }

    // P2 Phase 0/1 diagnostics build. Distinct app id so it installs beside the Room Mapper.
    // Run: Unity.exe -batchmode -quit -projectPath phone -buildTarget Android -executeMethod HorrorApkBuild.BuildP2 -logFile build.log
    public static void BuildP2()
    {
        const int version = 8;
        var root = RepoRoot();
        string sha = Git(root, "rev-parse --short HEAD");
        string dirty = Git(root, "status --porcelain -- phone/Assets phone/Packages phone/ProjectSettings").Length > 0 ? "-dirty" : "";
        Configure(version, false);
        ExcludeMapperShaders();
        PlayerSettings.productName = "Haunt P2";
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.horror.party.p2");
        PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed; // LAN http host, dev build only
        PlayerSettings.Android.forceInternetPermission = true;
        string output = root + "/builds/haunt-p2-v" + version + "-" + sha + dirty + ".apk";
        Directory.CreateDirectory("Assets/Resources");
        File.WriteAllText("Assets/Resources/HauntBuildInfo.txt", "Haunt P2 v" + version + " " + sha + dirty + " dev " + DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm") + "Z\n");
        AssetDatabase.ImportAsset("Assets/Resources/HauntBuildInfo.txt");
        AssetDatabase.SaveAssets();
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, output, BuildTarget.Android, BuildOptions.Development);
        Debug.Log("P2_BUILD_" + report.summary.result + " path=" + output + " errors=" + report.summary.totalErrors);
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded && report.summary.totalErrors == 0 ? 0 : 1);
    }

    // P3 URP + Markerless Spatial v2 build. Distinct app id so it installs beside P2 and Room Mapper.
    // Run: Unity.exe -batchmode -quit -projectPath phone -buildTarget Android -executeMethod HorrorApkBuild.BuildP3 -logFile build.log
    public static void BuildP3()
    {
        EnsureUrpReadinessForP3();
        var brood = AssetDatabase.LoadAssetAtPath<Material>("Assets/Resources/HauntTvSwarmPaint.mat");
        if (!brood || !brood.enableInstancing || !brood.shader || brood.shader.name != "Hidden/Haunt/TvSwarm")
            throw new InvalidOperationException("Missing instanced Ash Widow material for the P3 Android build.");
        const int version = 52;
        var root = RepoRoot();
        string sha = Git(root, "rev-parse --short HEAD");
        string dirty = Git(root, "status --porcelain -- phone/Assets phone/Packages phone/ProjectSettings").Length > 0 ? "-dirty" : "";
        Configure(version, false);
        // The playtest APK is a release player. HAUNT_DEV=1 brings back the development player.
        bool development = Environment.GetEnvironmentVariable("HAUNT_DEV") == "1";
        EditorUserBuildSettings.development = development;
        ExcludeMapperShaders();
        EnsureArCoreDepthOptional();
        var p3Defines = PlayerSettings.GetScriptingDefineSymbolsForGroup(BuildTargetGroup.Android)
            .Split(';')
            .Where(d => !string.IsNullOrEmpty(d) && d != "HAUNT_MAPPER" && d != "HAUNT_P3")
            .ToList();
        p3Defines.Add("HAUNT_P3");
        PlayerSettings.SetScriptingDefineSymbolsForGroup(BuildTargetGroup.Android, string.Join(";", p3Defines));
        PlayerSettings.productName = "Haunt P3";
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.horror.party.p3");
        PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed; // LAN http host, dev build only
        PlayerSettings.Android.forceInternetPermission = true;
        string output = root + "/builds/haunt-p3-v" + version + "-" + sha + dirty + ".apk";
        Directory.CreateDirectory("Assets/Resources");
        File.WriteAllText(
            "Assets/Resources/HauntBuildInfo.txt",
            "Haunt P3 v" + version + " " + sha + dirty + " urp-markerless " + (development ? "dev " : "release ") + DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm") + "Z\n");
        AssetDatabase.ImportAsset("Assets/Resources/HauntBuildInfo.txt");
        AssetDatabase.SaveAssets();
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, output, BuildTarget.Android,
            development ? BuildOptions.Development : BuildOptions.None);
        Debug.Log("P3_BUILD_" + report.summary.result + " path=" + output + " development=" + development + " errors=" + report.summary.totalErrors);
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded && report.summary.totalErrors == 0 ? 0 : 1);
    }

    // Ensures non-depth ARCore Android phones can install and run (ARCoreSettings.Requirement.Optional == 1).
    static void EnsureArCoreDepthOptional()
    {
        const string settingsPath = "Assets/XR/Settings/ARCoreSettings.asset";
        var asset = AssetDatabase.LoadMainAssetAtPath(settingsPath);
        if (asset == null)
        {
            Debug.LogWarning("ARCORE_DEPTH_CHECK missing " + settingsPath);
            return;
        }
        var so = new SerializedObject(asset);
        var depthProp = so.FindProperty("m_Depth");
        if (depthProp != null && depthProp.intValue != 1)
        {
            depthProp.intValue = 1;
            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(asset);
            AssetDatabase.SaveAssets();
            Debug.Log("ARCORE_DEPTH_CHECK updated m_Depth to Optional (1)");
        }
        else
        {
            Debug.Log("ARCORE_DEPTH_CHECK m_Depth=" + (depthProp != null ? depthProp.intValue.ToString() : "missing") + " (Optional=1)");
        }
    }

    static void EnsureUrpReadinessForP3()
    {
        var rp = GraphicsSettings.defaultRenderPipeline;
        if (rp == null)
        {
            const string message = "URP_READINESS_FAILED GraphicsSettings.defaultRenderPipeline is null. Assign a UniversalRenderPipelineAsset with ARBackgroundRendererFeature and BodycamDarknessFeature before building Haunt P3.";
            Debug.LogError(message);
            if (Application.isBatchMode)
            {
                EditorApplication.Exit(1);
            }
            throw new InvalidOperationException(message);
        }
        Debug.Log("URP_READINESS activeRenderPipeline=" + rp.name + " (" + rp.GetType().FullName + ")");
    }

    static string Git(string dir, string args)
    {
        var p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("git", "-C \"" + dir + "\" " + args)
            { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true });
        string o = p.StandardOutput.ReadToEnd().Trim(); p.WaitForExit(); return o;
    }

    static void Configure(int version = 4, bool mapper = false)
    {
        if (EditorUserBuildSettings.activeBuildTarget != BuildTarget.Android)
        {
            if (!EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Android, BuildTarget.Android))
                throw new Exception("SwitchActiveBuildTarget Android failed");
        }

        EditorBuildSettings.scenes = new[]
        {
            new EditorBuildSettingsScene("Assets/Scenes/Lobby.unity", true),
            new EditorBuildSettingsScene("Assets/Scenes/Scan.unity", true),
            new EditorBuildSettingsScene("Assets/Scenes/Play.unity", true)
        };

        PinUnityAndroidTools();
        PlayerSettings.productName = mapper ? "Haunt Room Mapper" : "Horror Test";
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, PackageName);
        PlayerSettings.Android.bundleVersionCode = version;
        PlayerSettings.bundleVersion = version.ToString();
        PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;
        PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevel34;
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = mapper ? AndroidArchitecture.ARM64 | AndroidArchitecture.X86_64 : AndroidArchitecture.ARM64;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3 });
        EditorUserBuildSettings.buildAppBundle = false;
        EditorUserBuildSettings.development = true;
        EditorUserBuildSettings.exportAsGoogleAndroidProject = false;

        EnableArCoreOnly();
        var defines = PlayerSettings.GetScriptingDefineSymbolsForGroup(BuildTargetGroup.Android).Split(';').Where(d => d != "" && d != "HAUNT_MAPPER" && d != "HAUNT_P3").ToList();
        if (mapper) defines.Add("HAUNT_MAPPER");
        PlayerSettings.SetScriptingDefineSymbolsForGroup(BuildTargetGroup.Android, string.Join(";", defines));
        if (mapper)
        {
            PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed;
            PlayerSettings.Android.forceInternetPermission = true;
            var xr = GetOrCreatePerBuildTarget().SettingsForBuildTarget(BuildTargetGroup.Android);
            xr.InitManagerOnStart = false;
            EditorUtility.SetDirty(xr);
            IncludeMapperShaders();
        }
        AssetDatabase.SaveAssets();

        Debug.Log("CONFIG package=" + PlayerSettings.GetApplicationIdentifier(BuildTargetGroup.Android)
            + " minSdk=" + (int)PlayerSettings.Android.minSdkVersion
            + " targetSdk=" + (int)PlayerSettings.Android.targetSdkVersion
            + " versionCode=" + PlayerSettings.Android.bundleVersionCode
            + " il2cpp=" + PlayerSettings.GetScriptingBackend(BuildTargetGroup.Android)
            + " arch=" + PlayerSettings.Android.targetArchitectures
            + " dev=" + EditorUserBuildSettings.development
            + " aab=" + EditorUserBuildSettings.buildAppBundle);
    }

    // P2 renders no glTF; always-including those shaders costs ~12k variants and OOMs the compiler.
    static void ExcludeMapperShaders()
    {
        var graphics = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0]);
        var included = graphics.FindProperty("m_AlwaysIncludedShaders");
        for (int i = included.arraySize - 1; i >= 0; i--)
        {
            var shader = included.GetArrayElementAtIndex(i).objectReferenceValue as Shader;
            if (shader != null && shader.name.StartsWith("glTF/")) included.DeleteArrayElementAtIndex(i);
        }
        graphics.ApplyModifiedPropertiesWithoutUndo();
        AssetDatabase.SaveAssets();
    }

    static void IncludeMapperShaders()
    {
        var graphics = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0]);
        var included = graphics.FindProperty("m_AlwaysIncludedShaders");
        foreach (var name in new[] { "glTF/PbrMetallicRoughness", "glTF/Unlit", "Unlit/Color" })
        {
            var shader = Shader.Find(name);
            if (shader == null) throw new Exception("Required map shader is unavailable: " + name);
            bool exists = false;
            for (int i = 0; i < included.arraySize; i++) if (included.GetArrayElementAtIndex(i).objectReferenceValue == shader) exists = true;
            if (!exists) { included.InsertArrayElementAtIndex(included.arraySize); included.GetArrayElementAtIndex(included.arraySize - 1).objectReferenceValue = shader; }
        }
        graphics.ApplyModifiedPropertiesWithoutUndo();
    }

    static void PinUnityAndroidTools()
    {
        const string root = @"C:\Users\ianmy\Unity\Hub\Editor\2022.3.62f3\Editor\Data\PlaybackEngines\AndroidPlayer";
        AndroidExternalToolsSettings.sdkRootPath = root + @"\SDK";
        AndroidExternalToolsSettings.ndkRootPath = root + @"\NDK";
        AndroidExternalToolsSettings.jdkRootPath = root + @"\OpenJDK";
    }

    static void EnableArCoreOnly()
    {
        const string loaderName = "UnityEngine.XR.ARCore.ARCoreLoader";
        var group = BuildTargetGroup.Android;
        var perTarget = GetOrCreatePerBuildTarget();
        if (!perTarget.HasSettingsForBuildTarget(group))
            perTarget.CreateDefaultSettingsForBuildTarget(group);
        if (!perTarget.HasManagerSettingsForBuildTarget(group))
            perTarget.CreateDefaultManagerSettingsForBuildTarget(group);

        var general = perTarget.SettingsForBuildTarget(group);
        if (general == null || general.Manager == null)
            throw new Exception("Android XR settings were not created");
        general.InitManagerOnStart = true;

        var manager = general.Manager;
        var loaders = manager.activeLoaders;
        if (loaders != null)
        {
            foreach (var existing in loaders.Where(loader => loader != null && loader.GetType().FullName != loaderName).ToList())
            {
                if (!XRPackageMetadataStore.RemoveLoader(manager, existing.GetType().FullName, group))
                    throw new Exception("Could not remove XR loader " + existing.GetType().FullName);
            }
        }

        var hasArCore = manager.activeLoaders != null && manager.activeLoaders.Any(loader => loader != null && loader.GetType().FullName == loaderName);
        if (!hasArCore && !XRPackageMetadataStore.AssignLoader(manager, loaderName, group))
            throw new Exception("Could not assign ARCore loader " + loaderName);

        var names = (manager.activeLoaders ?? Enumerable.Empty<XRLoader>())
            .Where(loader => loader != null)
            .Select(loader => loader.GetType().FullName)
            .ToList();
        foreach (var name in names)
            Debug.Log("XR loader " + name);
        if (names.Count != 1 || names[0] != loaderName)
            throw new Exception("Expected only ARCore loader, found: " + string.Join(",", names));

        EditorUtility.SetDirty(manager);
        EditorUtility.SetDirty(general);
        EditorUtility.SetDirty(perTarget);
    }

    static XRGeneralSettingsPerBuildTarget GetOrCreatePerBuildTarget()
    {
        XRGeneralSettingsPerBuildTarget settings;
        if (EditorBuildSettings.TryGetConfigObject(XRGeneralSettings.k_SettingsKey, out settings) && settings != null)
            return settings;

        var guids = AssetDatabase.FindAssets("t:XRGeneralSettingsPerBuildTarget");
        if (guids.Length > 0)
        {
            settings = AssetDatabase.LoadAssetAtPath<XRGeneralSettingsPerBuildTarget>(AssetDatabase.GUIDToAssetPath(guids[0]));
            if (settings != null)
            {
                EditorBuildSettings.AddConfigObject(XRGeneralSettings.k_SettingsKey, settings, true);
                return settings;
            }
        }

        if (!AssetDatabase.IsValidFolder("Assets/XR"))
            AssetDatabase.CreateFolder("Assets", "XR");
        settings = ScriptableObject.CreateInstance<XRGeneralSettingsPerBuildTarget>();
        AssetDatabase.CreateAsset(settings, "Assets/XR/XRGeneralSettingsPerBuildTarget.asset");
        EditorBuildSettings.AddConfigObject(XRGeneralSettings.k_SettingsKey, settings, true);
        AssetDatabase.SaveAssets();
        return settings;
    }
}
