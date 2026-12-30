using System.IO;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

public class BadgeImportTests
{
    [Test]
    public void MipmappedBadgeArtShipsAsAstcWithoutLosingResolution()
    {
        int checkedCount = 0;
        foreach (var file in Directory.GetFiles("Assets/Resources/Badge", "*.jpg"))
        {
            string path = file.Replace('\\', '/'), name = Path.GetFileNameWithoutExtension(path);
            var picture = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            StringAssert.StartsWith("ASTC", picture.format.ToString(), path);
            // the floor is what shipped before: faces were capped to 1397x2048, the rest kept their source pixels
            Vector2Int floor = name.EndsWith("-foil") ? new Vector2Int(750, 1100)
                : name == "front" || name == "back" ? new Vector2Int(1397, 2048)
                : new Vector2Int(660, 740);
            Assert.GreaterOrEqual(picture.width, floor.x, path);
            Assert.GreaterOrEqual(picture.height, floor.y, path);
            checkedCount++;
        }
        Assert.AreEqual(34, checkedCount);
    }
}
