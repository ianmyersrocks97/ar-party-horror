using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TvSwarmTests
    {
        static MinotaurView Snapshot()
        {
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(@"{
              'scenarioId':'H6-03.werewolf-restraint', 'haunt':{'phase':'R1'},
              'tvSwarm':{'revision':'r','frameId':'f','seed':71,'elapsedMs':3111}
            }"), 1, 3);
            view.receivedAt = 20;
            return view;
        }

        static bool Allowed(MinotaurView view) => TvSwarmCue.TryRead(view, "f", "r", 3, 20.1, out _, out _);

        [Test]
        public void HostCapIsOptionalOnLegacyHostsAndStrictOtherwise()
        {
            var view = Snapshot();
            Assert.AreEqual(200, TvSwarmCue.Limit(view));
            view.raw["tvSwarm"]["limit"] = 50;
            Assert.AreEqual(50, TvSwarmCue.Limit(view));
            view.raw["tvSwarm"]["limit"] = 201;
            Assert.Zero(TvSwarmCue.Limit(view));
        }

        [Test]
        public void HostTimeIncludesTravelBetweenSnapshotsButExpiresOnSilence()
        {
            var view = Snapshot();
            Assert.True(TvSwarmCue.TryRead(view, "f", "r", 3, 20.1, out int id, out float seconds));
            Assert.AreEqual(71, id);
            Assert.AreEqual(3.211f, seconds, .001f);
            Assert.False(TvSwarmCue.TryRead(view, "f", "r", 3, 20.61, out _, out _));
            Assert.False(TvSwarmCue.TryRead(view, "f", "r", 3, 19, out _, out _));
            view.raw["tvSwarm"]["elapsedMs"] = 11940;
            Assert.False(Allowed(view));
        }

        [Test]
        public void OnlyLiveRoundsForTheCorrectTvAndStopGeneration()
        {
            var view = Snapshot();
            Assert.False(TvSwarmCue.TryRead(view, "old", "r", 3, 20, out _, out _));
            Assert.False(TvSwarmCue.TryRead(view, "f", "old", 3, 20, out _, out _));
            Assert.False(TvSwarmCue.TryRead(view, "f", "r", 4, 20, out _, out _));
            view.scenarioId = "H0-04.dont-look-away";
            foreach (string phase in new[] {"R1","R2","R3"}) { view.phase = phase; Assert.True(Allowed(view)); }
            foreach (string phase in new[] {"LOBBY","PREP","BREATHER_1","BREATHER_2","END","STOPPED"})
            { view.phase = phase; Assert.False(Allowed(view)); }
            view.phase = "R1";
            view.hostPaused = true;
            Assert.False(Allowed(view));
            view.hostPaused = false;
            view.stopped = true;
            Assert.False(Allowed(view));
            view.stopped = false;
            view.scenarioId = "unregistered";
            Assert.False(Allowed(view));
        }

        [TestCase("seed", "0")]
        [TestCase("seed", "2147483648")]
        [TestCase("seed", "123456789123456789123456789")]
        [TestCase("elapsedMs", "-1")]
        [TestCase("elapsedMs", "12.5")]
        [TestCase("elapsedMs", "'2'")]
        [TestCase("elapsedMs", "12000")]
        [TestCase("frameId", "[]")]
        [TestCase("revision", "{}")]
        public void IgnoreMalformedCuesAndOldHosts(string name, string json)
        {
            var view = Snapshot();
            view.raw["tvSwarm"][name] = JToken.Parse(json);
            Assert.False(Allowed(view));
            view.raw.Remove("tvSwarm");
            Assert.False(Allowed(view));
        }

        [Test]
        public void SustainedMissesShedWorkWithoutOscillating()
        {
            var budget = new TvSwarmBudget();
            budget.Sample(.31f);
            for (int i=0; i<15; i++) budget.Sample(1f/30);
            Assert.AreEqual(200, budget.Limit);
            for (int i=0; i<14; i++) budget.Sample(.045f);
            Assert.AreEqual(100, budget.Limit);
            for (int i=0; i<20; i++) budget.Sample(.031f);
            Assert.AreEqual(100, budget.Limit);
            for (int i=0; i<15; i++) budget.Sample(.045f);
            Assert.AreEqual(50, budget.Limit);
            for (int i=0; i<25; i++) budget.Sample(.065f);
            Assert.AreEqual(0, budget.Limit);
        }

        [Test]
        public void LowScreenDoesNotSendBeetlesUnderTheFloor()
        {
            var pose = Matrix4x4.TRS(new Vector3(0, .4f, 0), Quaternion.LookRotation(Vector3.up, Vector3.back), Vector3.one);
            var matrices = new Matrix4x4[200];
            int count = new TvSwarmPaths(97).Fill(pose, 6f, 200, matrices, 0);
            Assert.That(count, Is.InRange(70, 190));
            for (int i=0; i<count; i++) Assert.Greater(matrices[i].m13, .019f);
        }

        [Test]
        public void BuildKeepsInstancingVariant()
        {
            var paint = Resources.Load<Material>("HauntTvSwarmPaint");
            Assert.NotNull(paint);
            Assert.AreEqual("Hidden/Haunt/TvSwarm", paint.shader.name);
            Assert.True(paint.enableInstancing);
        }

        [TestCase(5.1f, 2.55f, "wide")]
        [TestCase(1.7f, .73f, "close")]
        public void RenderAroundMark(float time, float distance, string shot)
        {
            var output = System.Environment.GetEnvironmentVariable("HAUNT_SWARM_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null) return;
            const int w = 1280, h = 960;
            var camera = new GameObject("Swarm test").AddComponent<Camera>();
            var rt = new RenderTexture(w, h, 24);
            var image = new Texture2D(w, h, TextureFormat.RGB24, false);
            var previous = RenderTexture.active;
            bool async = UnityEditor.ShaderUtil.allowAsyncCompilation;
            var screen = GameObject.CreatePrimitive(PrimitiveType.Quad);
            var mark = new Texture2D(2, 2);
            var ink = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                Assert.True(mark.LoadImage(Resources.Load<TextAsset>("tv-mark-v1").bytes));
                ink.mainTexture = mark;
                screen.layer = 2;
                screen.transform.localScale = Vector3.one * .22f;
                screen.GetComponent<Renderer>().sharedMaterial = ink;
                camera.transform.position = new Vector3(0, 0, -distance);
                camera.nearClipPlane = .01f;
                camera.fieldOfView = 54;
                camera.cullingMask = 1 << 2;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = new Color(.08f,.055f,.045f);
                camera.targetTexture = rt;
                var paths = new TvSwarmPaths(1739);
                var matrices = new Matrix4x4[200];
                var pose = Matrix4x4.Rotate(Quaternion.LookRotation(Vector3.up, Vector3.back));
                int count = paths.Fill(pose, time, 200, matrices);
                if (shot == "wide") Assert.AreEqual(200, count);
                using (var swarm = new TvSwarmRenderer())
                {
                    Assert.True(swarm.Available);
                    camera.Render();
                    swarm.Draw(camera, matrices, count, time);
                    Assert.True(swarm.Available);
                    camera.Render();
                    RenderTexture.active = rt;
                    image.ReadPixels(new Rect(0,0,w,h),0,0);
                    image.Apply();
                    System.IO.File.WriteAllBytes(output + "-" + shot + ".png", image.EncodeToPNG());
                    var pixels = image.GetPixels32();
                    var quadrants = new int[4];
                    for (int y = 0; y < h; ++y)
                    for (int x = 0; x < w; ++x)
                    {
                        if (Mathf.Max(Mathf.Abs(x-w/2), Mathf.Abs(y-h/2)) < 120/distance) continue;
                        if (pixels[y*w+x].r > 100) quadrants[(x<w/2 ? 0 : 1)+(y<h/2 ? 0 : 2)]++;
                    }
                    foreach (int lit in quadrants) Assert.Greater(lit, 150, "Missing swarm quadrant");
                    string clip = System.Environment.GetEnvironmentVariable("HAUNT_SWARM_FRAMES");
                    if (shot == "wide" && !string.IsNullOrEmpty(clip))
                    {
                        System.IO.Directory.CreateDirectory(clip);
                        for (int frame = 0; frame < 360; ++frame)
                        {
                            float t = frame / 30f;
                            float range = Mathf.SmoothStep(.63f, 2.8f, t / 9f);
                            camera.transform.position = new Vector3(.10f * Mathf.Sin(.8f*t), .045f, -range);
                            camera.transform.LookAt(Vector3.zero);
                            int n = paths.Fill(pose, t, 200, matrices, -1.3f);
                            swarm.Draw(camera, matrices, n, t);
                            camera.Render();
                            RenderTexture.active = rt;
                            image.ReadPixels(new Rect(0,0,w,h),0,0);
                            System.IO.File.WriteAllBytes(System.IO.Path.Combine(clip, frame.ToString("D3") + ".jpg"),
                                image.EncodeToJPG(94));
                        }
                    }
                }
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = async;
                RenderTexture.active = previous;
                Object.DestroyImmediate(screen);
                Object.DestroyImmediate(ink);
                Object.DestroyImmediate(mark);
                Object.DestroyImmediate(camera.gameObject);
                Object.DestroyImmediate(image);
                Object.DestroyImmediate(rt);
            }
        }
    }
}
