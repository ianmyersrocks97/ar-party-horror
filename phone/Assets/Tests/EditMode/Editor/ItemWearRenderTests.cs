using System.Collections.Generic;
using System.IO;
using System.Linq;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class ItemWearRenderTests
{
    static readonly string[] Samples = {
        "first-aid-kit", "rainbow-flag", "wrench", "photo-camera",
        "brick", "flashlight", "pride-pin", "walkie-talkie",
        "red-cap", "scissors", "pill-bottle", "battery"
    };

    static Texture2D Shoot(string slug, bool before, int size)
    {
        Material clean = null;
        try
        {
            return Things.Photo(root =>
            {
                var thing = Things.PoseIcon(slug,root);
                Assert.IsNotNull(thing,slug);
                foreach(var part in thing.GetComponentsInChildren<MeshRenderer>())
                {
                    var mat = part.sharedMaterial;
                    Assert.IsTrue(mat.IsKeywordEnabled("HAUNT_ITEM_WEAR"),slug);
                    Assert.AreEqual(ItemWear.For(slug),mat.GetVector("_ItemWear"),slug);
                    Assert.AreEqual("CasePatina",mat.GetTexture("_Patina").name,slug);
                    if (!before) continue;
                    if (!clean)
                    {
                        clean = new Material(mat);
                        clean.DisableKeyword("HAUNT_ITEM_WEAR");
                    }
                    part.sharedMaterial = clean;
                }
            },Vector3.zero,1.12f,size);
        }
        finally { if (clean) Object.DestroyImmediate(clean); }
    }

    static int Chroma(Color32 c) => Mathf.Max(c.r,Mathf.Max(c.g,c.b))-Mathf.Min(c.r,Mathf.Min(c.g,c.b));

    // Compare like-for-like lit pixels. Alpha also covers cutouts such as lenses and flag edges.
    static void CheckWear(string slug, Color32[] clean, Color32[] aged)
    {
        int bright=0, original=0, worn=0, changed=0;
        for(int i=0;i<aged.Length;i++)
        {
            var a=clean[i];
            var b=aged[i];
            if(a.a!=b.a) Assert.Fail(slug+" changed silhouette");
            if(a.a<=220) continue;
            if(Mathf.Abs(a.r-b.r)+Mathf.Abs(a.g-b.g)+Mathf.Abs(a.b-b.b)>=6) changed++;
            int c=Chroma(a);
            if(c<80) continue;
            bright++;
            original+=c;
            worn+=Chroma(b);
        }
        Assert.Greater(changed,10,slug+" has no wear");
        if(bright>50) Assert.GreaterOrEqual(worn,original*.88f,slug+" lost its bright colours");
    }

    [Test]
    public void ToolAndSignalColoursSurviveWeathering()
    {
        if(SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null) return;
        bool old=UnityEditor.ShaderUtil.allowAsyncCompilation;
        try
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation=false;
            foreach(string slug in Samples)
            {
                var clean=Shoot(slug,true,192);
                Texture2D aged=null;
                try
                {
                    aged=Shoot(slug,false,192);
                    CheckWear(slug,clean.GetPixels32(),aged.GetPixels32());
                }
                finally { Object.DestroyImmediate(clean); if(aged) Object.DestroyImmediate(aged); }
            }
        }
        finally { UnityEditor.ShaderUtil.allowAsyncCompilation=old; }
    }

    static void Sheet(string folder, string file, string[] slugs, int columns, int size)
    {
        int rows = (slugs.Length+columns-1)/columns;
        var sheet = new Texture2D(columns*size,rows*size,TextureFormat.RGBA32,false);
        var errors = new List<string>();
        try
        {
            File.WriteAllLines(Path.Combine(folder,file+".txt"),slugs);
            var baseline=new Color32[slugs.Length][];
            foreach(bool before in new[]{true,false})
            {
                sheet.SetPixels32(new Color32[sheet.width*sheet.height]);
                for(int index=0;index<slugs.Length;index++)
                {
                    string slug=slugs[index];
                    Texture2D shot=Shoot(slug,before,size);
                    try
                    {
                        var pixels=shot.GetPixels32();
                        if(before) baseline[index]=pixels;
                        else CheckWear(slug,baseline[index],pixels);
                        int count=0;
                        foreach(var c in pixels) if(c.a>220) count++;
                        if(count<50) errors.Add(slug+" has only "+count+" opaque pixels");
                        sheet.SetPixels32(index%columns*size,(rows-1-index/columns)*size,size,size,pixels);
                    }
                    finally { Object.DestroyImmediate(shot); }
                }
                File.WriteAllBytes(Path.Combine(folder,file+(before?"-before":"-after")+".png"),sheet.EncodeToPNG());
            }
        }
        finally { Object.DestroyImmediate(sheet); }
        Assert.IsEmpty(errors,string.Join(", ",errors));
    }

    [Test]
    public void CompareAllPropsWithTheSamePoseAndLightWhenRequested()
    {
        var folder=System.Environment.GetEnvironmentVariable("HAUNT_ITEM_CAPTURE");
        if (string.IsNullOrEmpty(folder) || SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null) return;
        Directory.CreateDirectory(folder);
        bool old=UnityEditor.ShaderUtil.allowAsyncCompilation;
        try
        {
            UnityEditor.ShaderUtil.allowAsyncCompilation=false;
            Sheet(folder,"tools",Samples,4,384);
            var slugs=Directory.GetFiles("Assets/Resources/Things","*.fbx")
                .Select(Path.GetFileNameWithoutExtension).Where(s=>ItemWear.For(s).x>0)
                .OrderBy(s=>s,System.StringComparer.Ordinal).ToArray();
            Sheet(folder,"roster",slugs,18,192);
        }
        finally { UnityEditor.ShaderUtil.allowAsyncCompilation=old; }
    }

    [Test]
    public void WearStaysOnTheItemAndNeverOnThePlayer()
    {
        var stage=new GameObject("Wear test");
        try
        {
            foreach(string slug in new[]{"head-01","hand-grip","arm",Things.Roster.beliefs[0].slug,"puppy"})
            {
                var part=Things.Make(slug,stage.transform).GetComponentInChildren<MeshRenderer>();
                Assert.False(part.sharedMaterial.IsKeywordEnabled("HAUNT_ITEM_WEAR"),slug);
            }
            var first=Things.Make("wrench",stage.transform);
            var second=Things.Make("wrench",stage.transform);
            var metal=first.GetComponentInChildren<MeshRenderer>().sharedMaterial;
            Assert.IsTrue(metal.IsKeywordEnabled("HAUNT_ITEM_WEAR"));
            Assert.AreSame(metal,second.GetComponentInChildren<MeshRenderer>().sharedMaterial);
            var clone=new Material(metal);
            try
            {
                WallMounts.Cut(clone,Vector3.zero,Vector3.forward);
                Assert.IsTrue(clone.IsKeywordEnabled("HAUNT_WALL"));
                Assert.IsTrue(clone.IsKeywordEnabled("HAUNT_ITEM_WEAR"));
                Assert.IsFalse(metal.IsKeywordEnabled("HAUNT_WALL"));
            }
            finally { Object.DestroyImmediate(clone); }
        }
        finally { Object.DestroyImmediate(stage); }
    }
}
