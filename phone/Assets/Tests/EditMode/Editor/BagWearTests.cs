using System.Collections.Generic;
using System.Reflection;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class BagWearTests
{
    [Test]
    public void BagWearLeavesTheSilhouetteAndVividPrintsIntact()
    {
        if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) Assert.Ignore("A graphics device is required.");
        const int w = 960, h = 432, rows = 4;
        string output = System.Environment.GetEnvironmentVariable("HAUNT_BAG_WEAR_CAPTURE");
        var old = RenderTexture.active;
        bool async = UnityEditor.ShaderUtil.allowAsyncCompilation;
        var target = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        var read = new Texture2D(w, h, TextureFormat.RGBA32, false);
        var sheet = string.IsNullOrEmpty(output) ? null : new Texture2D(2*w, rows*h, TextureFormat.RGBA32, false);
        try
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation = false;
            var kit = BagKit.Current;
            var inside = kit.insides[BagKit.IndexOf(kit.insides, "BI-01")];
            var empty = new List<BagStage.Laid>();
            var placed = new List<BagStage.Laid>
            {
                new BagStage.Laid { slug = "rainbow-flag", place = 0, level = 1 },
                new BagStage.Laid { slug = "wrench", place = 1, level = 1 },
                new BagStage.Laid { slug = "first-aid-kit", place = 2, level = 1 },
            };
            using (var stage = new BagStage())
            {
                // Disable wear on the same material to compare identical lamp, pose and shadow maps.
                var paint = (Material)typeof(BagStage).GetField("paint", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(stage);
                const string keyword = "HAUNT_BAG_WEAR";
                Assert.That(paint.IsKeywordEnabled(keyword), Is.True);
                Assert.That(paint.GetTexture("_Patina"), Is.EqualTo(Resources.Load<Texture2D>("CasePatina")));
                for (int row = 0; row < rows; row++)
                {
                    Color32[] Frame(bool worn)
                    {
                        if (worn) paint.EnableKeyword(keyword); else paint.DisableKeyword(keyword);
                        switch (row)
                        {
                            case 0: stage.DrawHand(target, null, 1, Vector2.zero, 0, "BH-01", .5f, .35f); break;
                            case 1: stage.DrawInside(target, inside, empty, null, 0, 0, Vector2.zero); break;
                            case 2: stage.DrawInside(target, inside, placed, null, 0, 0, Vector2.zero); break;
                            default: stage.DrawInside(target, inside, placed, "Things/rainbow-flag", 1, 0, Vector2.zero); break;
                        }
                        RenderTexture.active = target;
                        read.ReadPixels(new Rect(0, 0, w, h), 0, 0);
                        var pixels = read.GetPixels32();
                        if (sheet) sheet.SetPixels32(worn ? w : 0, (rows-1-row)*h, w, h, pixels);
                        return pixels;
                    }

                    var clean = Frame(false);
                    var aged = Frame(true);
                    int changed = 0, vivid = 0, preserved = 0;
                    for (int i = 0; i < clean.Length; i++)
                    {
                        Color32 a = clean[i], b = aged[i];
                        if (a.a != b.a) Assert.Fail("Alpha changed in row " + row);
                        if (Mathf.Abs(a.r-b.r) + Mathf.Abs(a.g-b.g) + Mathf.Abs(a.b-b.b) >= 6) changed++;
                        if (Chroma(a) > 70)
                        {
                            vivid++;
                            if (Chroma(b) >= Chroma(a)*.65f) preserved++;
                        }
                    }
                    Assert.That(changed, Is.GreaterThan(50), "Wear missing in row " + row);
                    if (row == 3)
                    {
                        Assert.That(vivid, Is.GreaterThan(100), "Missing flag print");
                        Assert.That(preserved, Is.GreaterThan(vivid*.80f), "Lost the bright colours of the lifted flag");
                    }
                }
            }
            if (sheet) System.IO.File.WriteAllBytes(output, sheet.EncodeToPNG());
        }
        finally
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation = async;
            RenderTexture.active = old;
            Object.DestroyImmediate(target);
            Object.DestroyImmediate(read);
            if (sheet) Object.DestroyImmediate(sheet);
        }
    }

    static int Chroma(Color32 c) => Mathf.Max(c.r, Mathf.Max(c.g, c.b)) - Mathf.Min(c.r, Mathf.Min(c.g, c.b));
}
