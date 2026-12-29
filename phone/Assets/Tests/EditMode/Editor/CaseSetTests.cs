using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CaseSetTests
    {
        static readonly string[] Scenarios =
        {
            "minotaur", "H6-01.dracula", "H3-01.the-queen",
            "H10-01.talos", "H8-01.golem-wipe", "H4-03.drowned-seal",
            "H0-03.humming-clown", "H6-03.werewolf-restraint", "H5-03.cerberus-gate",
            "H9-02.fairy-vote", "H5-01.demon-banish", "H9-03.troll-toll",
            "H7-03.guardian-wakes", "H8-03.high-water", "H1-02.lay-them-to-rest",
            "H9-01.name-and-wards", "H4-01.seance-banish", "H7-01.three-seals",
            "H3-02.no-more-hiding", "H1-01.burn-the-darkness", "H8-02.pharaoh-burn",
            "finale:H10-03", "H4-02.noose-cut", "H7-02.kraken-head",
            "H2-02.shoggoth-banish", "H6-02.light-ritual", "H3-03.the-moult",
            "H2-03.star-spawn-clock", "H5-02.lamp-wish", "H2-01.deep-one-name",
            "H10-02.third-call", "H1-03.own-mess", "H0-02.lay-him-right",
            "H0-04.dont-look-away"
        };

        static Mesh Load(string id)
        {
            string slug = CaseSet.Slug(id);
            Assert.NotNull(slug,id);
            var asset = Resources.Load<TextAsset>("CaseSets/"+slug);
            Assert.NotNull(asset,id);
            var mesh = CaseSet.Decode(asset.bytes);
            Assert.NotNull(mesh,id);
            return mesh;
        }

        [Test]
        public void EveryScenarioHasItsOwnBoundedSet()
        {
            var shapes = new HashSet<int>();
            foreach (var id in Scenarios)
            {
                var mesh = Load(id);
                try
                {
                    int hash = 17;
                    foreach (var p in mesh.vertices) hash = unchecked(hash * 31 + p.GetHashCode());
                    Assert.True(shapes.Add(hash),id);
                    Assert.That(mesh.triangles.Length/3, Is.InRange(100,10000),id);
                    Assert.AreEqual(mesh.vertexCount,mesh.colors32.Length);
                    Assert.AreEqual(mesh.vertexCount,mesh.normals.Length);
                    var projection = new List<Vector4>();
                    mesh.GetUVs(0,projection);
                    Assert.AreEqual(mesh.vertexCount,projection.Count);
                    Assert.True(projection.Exists(t => t.y==0 || t.z==0 || t.w==0),id);
                    Assert.True(projection.Exists(t => Mathf.Min(t.y, Mathf.Min(t.z,t.w))>5),id);
                    Assert.That(System.Array.Exists(mesh.colors32, c => c.a>5),Is.True,id);
                    Assert.AreEqual(0f,mesh.bounds.min.y,.003f,id);
                }
                finally { Object.DestroyImmediate(mesh); }
            }
            Assert.AreEqual(34, shapes.Count);
            Assert.AreEqual("moult",CaseSet.Slug("H3-03.the-moult.solo-no-traitor"));
            Assert.Null(CaseSet.Slug("unknown"));
            Assert.Null(CaseSet.Decode(new byte[]{3,0,1,0}));
            byte[] bad = Resources.Load<TextAsset>("CaseSets/mech").bytes;
            bad[bad.Length-1] = 255;
            Assert.Null(CaseSet.Decode(bad));
        }

        [Test]
        public void RepeatedDropsRetirePropsUntilNextRound()
        {
            using (var set = new CaseSet())
            {
                Assert.False(set.CanDraw(1,3,false,0));
                Assert.True(set.CanDraw(1,2,true,1));
                Assert.False(set.CanDraw(1,1,false,2));
                Assert.True(set.CanDraw(1,2,true,6));
                Assert.False(set.CanDraw(1,1,false,7));
                Assert.False(set.CanDraw(1,3,true,11));
                Assert.True(set.CanDraw(2,2,true,12));
            }
        }

        [Test]
        public void BodycamAtARViewingDistances()
        {
            string output = System.Environment.GetEnvironmentVariable("HAUNT_SET_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            const int w=1080, h=2400;
            var cam = new GameObject("Room material probe").AddComponent<Camera>();
            var piece = new GameObject("Relic") { layer=2 };
            var model = piece.AddComponent<MeshFilter>();
            var renderer = piece.AddComponent<MeshRenderer>();
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            var rt = new RenderTexture(w,h,24);
            var pixels = new Texture2D(w,h,TextureFormat.RGB24,false);
            var sets = CaseSet.CreateMaterial();
            var wall = CaseFrieze.CreateMaterial();
            var old = RenderTexture.active;
            bool asyncShaders = UnityEditor.ShaderUtil.allowAsyncCompilation;
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                BodycamDarknessSettings.BodycamEnabled = true;
                cam.targetTexture=rt;
                cam.cullingMask=1<<2;
                cam.clearFlags=CameraClearFlags.SolidColor;
                cam.backgroundColor=Color.black;
                cam.fieldOfView=64;
                cam.aspect=(float)w/h;
                foreach (int index in new[]{1,8,21,23,33})
                foreach (bool plaque in new[]{false,true})
                {
                    string id=Scenarios[index];
                    bool high=false;
                    model.sharedMesh=plaque ? CaseFrieze.Carve(id,out high) : Load(id);
                    renderer.sharedMaterial=plaque ? wall : sets;
                    var anchor = new Vector3(0,plaque ? (high ? 1.9f : .62f) : 0,0);
                    piece.transform.position=anchor+(plaque ? Vector3.back*.008f : Vector3.zero);
                    if (plaque) WallMounts.Cut(wall,anchor,Vector3.back);
                    foreach (float distance in new[]{1.3f,2.5f,4.5f})
                    foreach (float side in new[]{-.22f,.22f})
                    {
                        cam.transform.position=new Vector3(side,1.38f,-distance);
                        cam.transform.LookAt(anchor+(plaque ? Vector3.zero : model.sharedMesh.bounds.center));
                        cam.Render();
                        cam.Render();
                        RenderTexture.active=rt;
                        pixels.ReadPixels(new Rect(0,0,w,h),0,0);
                        pixels.Apply();
                        int lit=0;
                        foreach(var c in pixels.GetPixels32()) if(c.r>85 || c.g>85 || c.b>85) ++lit;
                        Assert.Greater(lit,250,id+" at "+distance);
                        if (distance<2 || index==1 && side<0)
                            System.IO.File.WriteAllBytes(output+"-"+CaseSet.Slug(id)+(plaque?"-wall":"-floor")+
                                Mathf.RoundToInt(distance*10)+(side<0?"L":"R")+".png",pixels.EncodeToPNG());
                    }
                    Object.DestroyImmediate(model.sharedMesh);
                }
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = asyncShaders;
                BodycamDarknessSettings.BodycamEnabled = bodycam;
                RenderTexture.active=old;
                if (model.sharedMesh) Object.DestroyImmediate(model.sharedMesh);
                Object.DestroyImmediate(cam.gameObject);
                Object.DestroyImmediate(piece);
                Object.DestroyImmediate(sets);
                Object.DestroyImmediate(wall);
                Object.DestroyImmediate(pixels);
                Object.DestroyImmediate(rt);
            }
        }

        [Test]
        public void SheetOfAllSetsWhenRequested()
        {
            string output = System.Environment.GetEnvironmentVariable("HAUNT_SET_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            const int width=1800, height=1440;
            var camera = new GameObject("Case art preview").AddComponent<Camera>();
            var rt = new RenderTexture(width,height,24);
            var image = new Texture2D(width,height,TextureFormat.RGB24,false);
            var before = RenderTexture.active;
            var meshes = new List<Mesh>();
            var material = CaseSet.CreateMaterial();
            Assert.NotNull(material);
            bool asyncShaders = UnityEditor.ShaderUtil.allowAsyncCompilation;
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                // One flashlight over a 6x6 sheet would bury all four corners in darkness.
                BodycamDarknessSettings.BodycamEnabled = false;
                camera.orthographic = true;
                camera.orthographicSize = 2.88f;
                camera.transform.rotation = Quaternion.Euler(17,0,0);
                camera.cullingMask = 1 << 2;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = new Color(.07f,.075f,.09f);
                camera.targetTexture = rt;
                camera.aspect = 1.25f;
                for(int i=0; i<Scenarios.Length; i++)
                {
                    var piece = new GameObject(Scenarios[i]) {layer=2};
                    piece.transform.SetParent(camera.transform,true);
                    piece.transform.rotation = Quaternion.Euler(0, -11, 0);
                    piece.transform.position = camera.transform.TransformPoint(
                        new Vector3((i%6-2.5f+(i>=30?1:0))*1.2f,(2.5f-i/6)*.96f-.36f,5));
                    var mesh = Load(Scenarios[i]);
                    meshes.Add(mesh);
                    piece.AddComponent<MeshFilter>().sharedMesh = mesh;
                    var renderer = piece.AddComponent<MeshRenderer>();
                    renderer.sharedMaterial = material;
                    renderer.shadowCastingMode = ShadowCastingMode.Off;
                }
                camera.Render();
                camera.Render();
                RenderTexture.active = rt;
                image.ReadPixels(new Rect(0,0,width,height),0,0);
                image.Apply();
                System.IO.File.WriteAllBytes(output,image.EncodeToPNG());
                var pixels = image.GetPixels32();
                for(int i=0; i<Scenarios.Length; i++)
                {
                    int lit=0, col=i%6+(i>=30?1:0), row=5-i/6;
                    for(int y=0;y<240;y++)
                        for(int x=0;x<300;x++)
                        {
                            Color32 p = pixels[(row*240+y)*width+col*300+x];
                            if (p.r>80 || p.g>80 || p.b>80) lit++;
                        }
                    Assert.Greater(lit, 500, Scenarios[i]);
                }
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = asyncShaders;
                BodycamDarknessSettings.BodycamEnabled = bodycam;
                RenderTexture.active = before;
                Object.DestroyImmediate(camera.gameObject);
                Object.DestroyImmediate(material);
                foreach (var mesh in meshes) Object.DestroyImmediate(mesh);
                Object.DestroyImmediate(image);
                Object.DestroyImmediate(rt);
            }
        }
    }
}
