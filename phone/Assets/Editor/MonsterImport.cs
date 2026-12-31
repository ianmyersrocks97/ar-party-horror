#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>Import rules for Resources/Monsters, Resources/Things and Resources/Bag: bare meshes (the game builds the material) and phone-compressed skins.</summary>
public sealed class MonsterImport : AssetPostprocessor
{
    private bool Bag => assetPath.StartsWith("Assets/Resources/Bag/");
    private bool Thing => Bag || assetPath.StartsWith("Assets/Resources/Things/");
    private bool Ours => Thing || assetPath.StartsWith("Assets/Resources/Monsters/");

    private static readonly System.Collections.Generic.HashSet<string> RiggedMonsters =
        new System.Collections.Generic.HashSet<string>(System.StringComparer.OrdinalIgnoreCase)
        {
            "brute", "camazotz", "clown", "crimson-jack", "deep-one", "demon", "dracula", "drowned",
            "fairy", "golem", "guardian", "hanged", "hunter", "llorona", "m-cultist", "m-gnome",
            "m-grey", "m-imp", "m-stalker", "m-thrall", "m-wraith", "m-zombie", "mech", "mimic",
            "minotaur", "pharaoh", "sage", "scarecrow", "spitter", "talos", "troll", "werewolf",
            "m-wolf", "m-hound", "cerberus", "m-bat", "moult", "lamp",
        };

    private bool IsRiggedMonster()
    {
        if (!assetPath.StartsWith("Assets/Resources/Monsters/") || !assetPath.EndsWith(".fbx", System.StringComparison.OrdinalIgnoreCase))
            return false;
        string name = System.IO.Path.GetFileNameWithoutExtension(assetPath);
        return RiggedMonsters.Contains(name);
    }

    public override uint GetVersion() => 1;

    private void OnPreprocessModel()
    {
        if (!Ours) return;
        var model = (ModelImporter)assetImporter;
        model.materialImportMode = ModelImporterMaterialImportMode.None;
        model.animationType = IsRiggedMonster() ? ModelImporterAnimationType.Generic : ModelImporterAnimationType.None;
        model.importAnimation = model.importCameras = model.importLights = model.isReadable = false;
        model.importTangents = ModelImporterTangents.None;
        model.meshCompression = ModelImporterMeshCompression.Low;
    }

    private void OnPreprocessTexture()
    {
        if (assetPath.StartsWith("Assets/Resources/Badge/") || assetPath.StartsWith("Assets/Resources/Form/")) { Badge((TextureImporter)assetImporter); return; }
        if (!Ours) return;
        var picture = (TextureImporter)assetImporter;
        int size = assetPath.Contains("/BI-") ? 2048 : Thing && !Bag && !assetPath.Contains("/head-") ? 512 : 1024; // a lining fills the screen
        picture.wrapMode = Thing ? TextureWrapMode.Clamp : TextureWrapMode.Mirror; // mirror hides the seam of a non-repeating photo
        picture.maxTextureSize = size;
        picture.anisoLevel = Thing ? 1 : 4;
        picture.SetPlatformTextureSettings(new TextureImporterPlatformSettings
            { name = "Android", overridden = true, maxTextureSize = size, format = TextureImporterFormat.ASTC_6x6 });
    }

    /// <summary>Card art stays sharp enough to read; the carabiners' own pictures are small grey reliefs.</summary>
    private void Badge(TextureImporter picture)
    {
        bool face = assetPath.EndsWith("/front.jpg") || assetPath.EndsWith("/back.jpg"), flat = assetPath.EndsWith(".png");
        // A mipmapped card picture with odd sides ships uncompressed, so scale it up to powers of two. The faces get
        // 4096 so that 1500x2200 does not shrink to 1024 wide. Flat art and Form art keep their exact pixels.
        bool scaled = !flat && assetPath.StartsWith("Assets/Resources/Badge/");
        int size = scaled && face ? 4096 : 2048;
        picture.npotScale = scaled ? TextureImporterNPOTScale.ToLarger : TextureImporterNPOTScale.None;
        picture.wrapMode = TextureWrapMode.Clamp;
        picture.maxTextureSize = size;
        picture.mipmapEnabled = !flat;
        picture.alphaIsTransparency = flat;
        picture.anisoLevel = 4;
        picture.SetPlatformTextureSettings(new TextureImporterPlatformSettings
            { name = "Android", overridden = true, maxTextureSize = size, format = face || flat ? TextureImporterFormat.ASTC_4x4 : TextureImporterFormat.ASTC_6x6 });
    }
}
#endif
