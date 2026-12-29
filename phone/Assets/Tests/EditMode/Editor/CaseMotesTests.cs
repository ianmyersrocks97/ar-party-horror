using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CaseMotesTests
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
        public void EveryHauntHasADistinctBoundedCurrentAndReusesOneBatch()
        {
            var signatures = new HashSet<int>();
            using (var field = new CaseMotes())
            {
                Mesh mesh = field.Sample("minotaur",0);
                Assert.NotNull(mesh);
                Assert.AreEqual(1,mesh.subMeshCount);
                Assert.AreEqual(28*4,mesh.vertexCount);
                Assert.AreEqual(28*6,mesh.triangles.Length);
                var envelope = mesh.bounds;
                Assert.Greater(envelope.size.x*envelope.size.y*envelope.size.z,0f);
                var vertices = new List<Vector3>(mesh.vertexCount);
                foreach (var id in Scenarios)
                {
                    Assert.AreSame(mesh,field.Sample(id,2),id);
                    var original = mesh.vertices;
                    var colors = mesh.colors32;
                    int hash = 17;
                    foreach (var c in colors) hash = unchecked(hash*31+c.GetHashCode());
                    Assert.True(signatures.Add(hash),id);
                    for (int k=0;k<32;k++)
                    {
                        Assert.AreSame(mesh,field.Sample(id,k*.375f),id);
                        var bounds = mesh.bounds;
                        Assert.AreEqual(envelope,bounds,id);
                        mesh.GetVertices(vertices);
                        foreach (var vertex in vertices)
                            if (!bounds.Contains(vertex) || vertex.y < .054f)
                                Assert.Fail($"{id} particle outside the envelope or too close to the floor at sample {k}: {vertex}");
                        Assert.That(bounds.min.y,Is.GreaterThan(.001f),id);
                        Assert.That(bounds.max.y,Is.LessThan(1.02f),id);
                        Assert.That(Mathf.Max(-bounds.min.x,bounds.max.x),Is.LessThan(.56f),id);
                        Assert.That(bounds.min.z,Is.GreaterThan(.02f),id);
                        Assert.That(bounds.max.z,Is.LessThan(.3f),id);
                    }
                    CollectionAssert.AreNotEqual(original,mesh.vertices,id);
                    field.Sample(id,2);
                    CollectionAssert.AreEqual(original,mesh.vertices,id);
                }
                Assert.AreEqual(34,signatures.Count);
                var split = field.Sample("H3-03.the-moult",1).vertices;
                CollectionAssert.AreEqual(split,field.Sample("H3-03.the-moult.solo-no-traitor",1).vertices);
                Assert.Null(field.Sample("invalid",1));
                Assert.Null(field.Sample("minotaur",float.NaN));
                Assert.Null(field.Sample("minotaur",float.PositiveInfinity));
                field.Dispose();
                Assert.NotNull(field.Sample("minotaur",0));
            }
        }

        [Test]
        public void RenderCurrentsThroughTheRuntimeBatchWhenRequested()
        {
            string output = System.Environment.GetEnvironmentVariable("HAUNT_MOTES_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            const int size=1800, tile=size/6;
            var camera = new GameObject("Atmosphere preview").AddComponent<Camera>();
            var rt = new RenderTexture(size,size,24);
            var image = new Texture2D(size,size,TextureFormat.RGB24,false);
            var before = RenderTexture.active;
            var fields = new CaseMotes[Scenarios.Length];
            bool asyncShaders = UnityEditor.ShaderUtil.allowAsyncCompilation;
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                BodycamDarknessSettings.BodycamEnabled = false;
                camera.orthographic = true;
                camera.orthographicSize = 3;
                camera.transform.position = new Vector3(0,0,-2);
                camera.cullingMask = 1 << 2;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = Color.black;
                camera.targetTexture = rt;
                for (int i=0; i<Scenarios.Length; i++) fields[i]=new CaseMotes();
                for (int pass=0; pass<2; pass++)
                {
                    for (int i=0; i<Scenarios.Length; i++)
                    {
                        var anchor = new Vector3(i%6-2.5f+(i>=30?1:0),2f-i/6,0);
                        fields[i].Draw(Scenarios[i],camera,anchor,Vector3.back,2.6f);
                    }
                    camera.Render();
                }
                RenderTexture.active = rt;
                image.ReadPixels(new Rect(0,0,size,size),0,0);
                image.Apply();
                System.IO.File.WriteAllBytes(output,image.EncodeToPNG());
                var pixels = image.GetPixels32();
                for (int i=0; i<Scenarios.Length; i++)
                {
                    int lit=0, col=i%6+(i>=30?1:0), row=5-i/6;
                    for (int y=0;y<tile;y++)
                        for (int x=0;x<tile;x++)
                        {
                            Color32 p = pixels[(row*tile+y)*size+col*tile+x];
                            if (p.r>18 || p.g>18 || p.b>18) lit++;
                        }
                    Assert.Greater(lit,12,Scenarios[i]);
                }
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = asyncShaders;
                BodycamDarknessSettings.BodycamEnabled = bodycam;
                RenderTexture.active = before;
                Object.DestroyImmediate(camera.gameObject);
                foreach (var field in fields) field?.Dispose();
                Object.DestroyImmediate(image);
                Object.DestroyImmediate(rt);
            }
        }
    }
}
