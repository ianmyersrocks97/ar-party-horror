using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CaseFriezeTests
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

        [Test]
        public void EveryHauntHasABoundedDistinctCarving()
        {
            var meshes = new HashSet<int>();
            var colors = new HashSet<Color32>();
            var families = new HashSet<int>();
            var seeds = new HashSet<Vector2>();
            foreach (string id in Scenarios)
            {
                Assert.True(CaseDirector.Supports(new MinotaurView { scenarioId=id }), id);
                Mesh mesh = CaseFrieze.Carve(id, out _);
                Assert.NotNull(mesh, id);
                try
                {
                    Assert.That(mesh.vertexCount, Is.InRange(90,1000), id);
                    Assert.AreEqual(mesh.vertexCount, mesh.colors32.Length);
                    Assert.True(colors.Add(mesh.colors32[4]), id);
                    var wear = new List<Vector4>();
                    mesh.GetUVs(0,wear);
                    Assert.AreEqual(mesh.vertexCount, wear.Count, id);
                    int family = Mathf.RoundToInt(wear[0].w);
                    Assert.That(family,Is.InRange(0,4),id);
                    families.Add(family);
                    var seed = wear[0];
                    var origin = mesh.vertices[0];
                    Assert.True(seeds.Add(new Vector2(seed.x,seed.y) -
                        new Vector2(origin.x,origin.y)*(.046f/.035f)),id);
                    Assert.True(wear.Exists(w => w.z==0), "No backing in "+id);
                    Assert.True(wear.Exists(w => w.z==1), "No relief in "+id);
                    Assert.True(wear.Exists(w => w.z==2), "No fastenings in "+id);
                    int hash = 17;
                    foreach (var p in mesh.vertices)
                    {
                        Assert.Less(Mathf.Abs(p.x), .48f);
                        Assert.Less(Mathf.Abs(p.y), .27f);
                        Assert.That(p.z,Is.InRange(-.008f,.007f), id);
                        hash = unchecked(hash * 31 + p.GetHashCode());
                    }
                    Assert.True(meshes.Add(hash), id);
                    var v = mesh.vertices;
                    var t = mesh.triangles;
                    for (int i = 0; i < t.Length; i+=3)
                        Assert.Less(Vector3.Cross(v[t[i+1]]-v[t[i]], v[t[i+2]]-v[t[i]]).z, 0, id);
                }
                finally { Object.DestroyImmediate(mesh); }
            }
            Assert.AreEqual(34, meshes.Count);
            Assert.AreEqual(5, families.Count);
            var solo = CaseFrieze.Carve("H3-03.the-moult.solo-no-traitor", out bool high);
            Assert.False(high);
            Assert.AreEqual("Split shell", solo.name);
            Object.DestroyImmediate(solo);
            Assert.Null(CaseFrieze.Carve("not-a-haunt", out _));
        }

        [Test]
        public void RejectsDoorsScreenFreshOrMissingWallAndLowCeilings()
        {
            var scan = new RoomScan();
            var eye = new Vector3(10,1.4f,0);
            var wall = new WallPanel { a=new Vector3(8,0,2), b=new Vector3(12,0,2),
                bottom=0, top=2.4f, inward=Vector3.back, fresh=true };
            scan.walls.Add(wall);
            Assert.False(CaseFrieze.Place(scan,eye,true,out _,out _));
            scan.hasFloor = true;
            Assert.False(CaseFrieze.Place(scan,eye,true,out _,out _));
            wall.fresh = false;
            scan.walls[0] = wall;
            Assert.True(CaseFrieze.Place(scan,eye,true,out var point,out var n));
            Assert.AreEqual(1.84f,point.y);
            Assert.AreEqual(Vector3.back,n);
            foreach (float z in new[] { 1.9f, -6f, 2.5f })
            {
                var walking = new Vector3(11, 1.4f, z);
                Assert.False(CaseFrieze.Visible(scan,walking,point,n));
                Assert.True(CaseFrieze.Place(scan,walking,true,out var retained,out var normal,point));
                Assert.Less(Vector3.Distance(point,retained),.001f);
                Assert.AreEqual(n,normal);
            }
            Assert.True(CaseFrieze.Visible(scan,eye,point,n));
            scan.ceiling = 2;
            Assert.False(CaseFrieze.Place(scan,eye,true,out _,out _));
            Assert.True(CaseFrieze.Place(scan,eye,false,out point,out _));
            Assert.AreEqual(.62f,point.y);
            scan.doors.Add(new Doorway { centre=point, width=.8f });
            Assert.True(CaseFrieze.Place(scan,eye,false,out var other,out _,point));
            Assert.AreNotEqual(point,other);
            scan.features.Add(new RoomFeature { kind=FeatureKind.Tv, centre=other, inward=n, height=1, width=2 });
            Assert.False(CaseFrieze.Place(scan,eye,false,out _,out _));
            scan.walls.Clear();
            Assert.False(CaseFrieze.Place(scan,eye,false,out _,out _));
        }

        [Test]
        public void WallMaterialUsesPackedWearAndRetainsTheWallCut()
        {
            var shader = Resources.Load<Shader>("HauntCaseFrieze");
            var patina = Resources.Load<Texture2D>("CasePatina");
            Assert.NotNull(shader);
            Assert.NotNull(patina);
            Assert.Greater(patina.mipmapCount,1);
            Assert.AreEqual(TextureWrapMode.Repeat,patina.wrapMode);
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            var material = CaseFrieze.CreateMaterial();
            Assert.NotNull(material);
            try
            {
                Assert.AreEqual(shader,material.shader);
                Assert.AreEqual(patina,material.GetTexture("_Patina"));
                WallMounts.Cut(material,Vector3.zero,Vector3.back);
                Assert.True(material.IsKeywordEnabled("HAUNT_WALL"));
            }
            finally { Object.DestroyImmediate(material); }
        }

        [Test]
        public void SheetOfAllWallCarvingsWhenRequested()
        {
            string output = System.Environment.GetEnvironmentVariable("HAUNT_ART_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            const int width=1800, height=1080;
            var camera = new GameObject("Case art preview").AddComponent<Camera>();
            var rt = new RenderTexture(width,height,24);
            var image = new Texture2D(width,height,TextureFormat.RGB24,false);
            var before = RenderTexture.active;
            var meshes = new List<Mesh>();
            var material = CaseFrieze.CreateMaterial();
            bool asyncShaders = UnityEditor.ShaderUtil.allowAsyncCompilation;
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                Assert.NotNull(material);
                // One flashlight over a 6x6 sheet would bury all four corners in darkness.
                BodycamDarknessSettings.BodycamEnabled = false;
                camera.orthographic = true;
                camera.orthographicSize = 1.8f;
                camera.transform.position = new Vector3(0,0,-4f);
                camera.cullingMask = 1 << 2;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = new Color(.07f,.075f,.09f);
                camera.targetTexture = rt;
                WallMounts.Cut(material, Vector3.zero, Vector3.back);
                for(int i=0; i<Scenarios.Length; i++)
                {
                    var piece = new GameObject(Scenarios[i]) {layer=2};
                    piece.transform.SetParent(camera.transform);
                    piece.transform.position = new Vector3(i%6-2.5f+(i>=30?1:0), 1.5f-i/6*.6f, -.008f);
                    var mesh = CaseFrieze.Carve(Scenarios[i],out _);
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
                    int lit=0, crest=0, col=i%6+(i>=30?1:0), row=5-i/6;
                    for(int y=0;y<180;y++)
                        for(int x=0;x<300;x++)
                        {
                            Color32 p = pixels[(row*180+y)*width+col*300+x];
                            if (p.r>80 || p.g>80 || p.b>80) lit++;
                            if (p.r>135 || p.g>135 || p.b>135) crest++;
                        }
                    Assert.Greater(lit, 500, Scenarios[i]);
                    Assert.Greater(crest, 70, Scenarios[i]+" lost its relief");
                }
                // Check the first motif in an actual player's field of view, with grading restored.
                BodycamDarknessSettings.BodycamEnabled = true;
                camera.orthographic = false;
                camera.aspect = (float)width / height;
                camera.fieldOfView = 60f;
                camera.transform.position = new Vector3(0,0,-2.5f);
                for (int i=1; i<camera.transform.childCount; i++)
                    camera.transform.GetChild(i).gameObject.SetActive(false);
                camera.transform.GetChild(0).position = new Vector3(0,0,-.008f);
                camera.backgroundColor = Color.black;
                camera.Render();
                RenderTexture.active = rt;
                image.ReadPixels(new Rect(0,0,width,height),0,0);
                image.Apply();
                int visible = 0;
                foreach (var p in image.GetPixels32()) if (p.r>80 && p.g>55) visible++;
                Assert.Greater(visible, 1000, "No lit carving under gameplay grading");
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
