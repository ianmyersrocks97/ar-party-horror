#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>Import rules for Resources/Monsters: bare meshes (the game builds the material) and mirrored, phone-compressed skins.</summary>
public sealed class MonsterImport : AssetPostprocessor
{
    private bool Ours => assetPath.StartsWith("Assets/Resources/Monsters/");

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
        picture.wrapMode = TextureWrapMode.Mirror; // hides the seam of a non-repeating photo
        picture.maxTextureSize = 1024;
        picture.anisoLevel = 4;
        picture.SetPlatformTextureSettings(new TextureImporterPlatformSettings
            { name = "Android", overridden = true, maxTextureSize = 1024, format = TextureImporterFormat.ASTC_6x6 });
    }
}
#endif
