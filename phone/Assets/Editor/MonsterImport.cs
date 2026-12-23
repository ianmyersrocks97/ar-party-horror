#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>Import rules for Resources/Monsters and Resources/Things: bare meshes (the game builds the material) and phone-compressed skins.</summary>
public sealed class MonsterImport : AssetPostprocessor
{
    private bool Thing => assetPath.StartsWith("Assets/Resources/Things/");
    private bool Ours => Thing || assetPath.StartsWith("Assets/Resources/Monsters/");

    private void OnPreprocessModel()
    {
        if (!Ours) return;
        var model = (ModelImporter)assetImporter;
        model.materialImportMode = ModelImporterMaterialImportMode.None;
        model.animationType = ModelImporterAnimationType.None;
        model.importAnimation = model.importCameras = model.importLights = model.isReadable = false;
        model.importTangents = ModelImporterTangents.None;
        model.meshCompression = ModelImporterMeshCompression.Low;
    }

    private void OnPreprocessTexture()
    {
        if (!Ours) return;
        var picture = (TextureImporter)assetImporter;
        int size = Thing && !assetPath.Contains("/head-") ? 512 : 1024;
        picture.wrapMode = Thing ? TextureWrapMode.Clamp : TextureWrapMode.Mirror; // mirror hides the seam of a non-repeating photo
        picture.maxTextureSize = size;
        picture.anisoLevel = Thing ? 1 : 4;
        picture.SetPlatformTextureSettings(new TextureImporterPlatformSettings
            { name = "Android", overridden = true, maxTextureSize = size, format = TextureImporterFormat.ASTC_6x6 });
    }
}
#endif
