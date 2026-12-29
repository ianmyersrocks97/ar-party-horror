using System.Collections.Generic;
using System.IO;
using System.Text;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class EchoFigureTests
    {
        static IEnumerable<int> MotionIds()
        {
            string path = System.Environment.GetEnvironmentVariable("HAUNT_ECHO_CATALOG");
            HashSet<int> expected = null;
            if (!string.IsNullOrEmpty(path))
            {
                expected = new HashSet<int>();
                foreach (var item in JArray.Parse(File.ReadAllText(path)))
                {
                    string code = (string)item["id"];
                    if (!code.StartsWith("A", System.StringComparison.Ordinal)) continue;
                    int id = int.Parse(code.Substring(1), System.Globalization.CultureInfo.InvariantCulture);
                    Assert.That(id, Is.InRange(1, 500));
                    Assert.AreEqual("A" + id.ToString("D3"), code);
                    Assert.True(expected.Add(id), "Duplicate " + code);
                }
                Assert.AreEqual(349, expected.Count);
            }

            int supported = 0;
            for (int id = -1; id <= 501; id++)
            {
                bool accepted = EchoPose.Sample(id, .5f, out _);
                if (expected != null) Assert.AreEqual(expected.Contains(id), accepted, "A" + id);
                if (!accepted) continue;
                Assert.That(id, Is.InRange(1, 500));
                supported++;
                yield return id;
            }
            Assert.AreEqual(349, supported);
        }

        // Quantize to avoid treating sub-millimetre noise as an animation difference.
        static void Append(StringBuilder key, Vector3 v)
        {
            if (!(v.sqrMagnitude < 1e8f)) Assert.Fail("Non-finite or out-of-range pose target");
            key.Append(Mathf.RoundToInt(1000*v.x)).Append(',')
               .Append(Mathf.RoundToInt(1000*v.y)).Append(',')
               .Append(Mathf.RoundToInt(1000*v.z)).Append(';');
        }

        [Test]
        public void AllMotionsHaveDistinctTimeVaryingPoseTracks()
        {
            var seen = new Dictionary<string, int>();
            var track = new StringBuilder(4096);
            foreach (int id in MotionIds())
            {
                track.Clear();
                var first = "";
                bool animated = false;
                for (int frame = 0; frame <= 24; ++frame)
                {
                    Assert.True(EchoPose.Sample(id, frame/24f, out var p));
                    int start = track.Length;
                    Append(track, p.root); Append(track, p.turn); Append(track, p.spine); Append(track, p.head);
                    Append(track, p.lHand); Append(track, p.rHand); Append(track, p.lFoot); Append(track, p.rFoot);
                    Append(track, p.propOffset); Append(track, p.propAngles);
                    Append(track, new Vector3(p.alpha, p.scale, (int)p.prop));
                    if (frame == 0) first = track.ToString();
                    else if (!animated) animated = first != track.ToString(start, track.Length-start);
                }
                Assert.True(animated, "Static track A" + id);
                var signature = track.ToString();
                if (seen.TryGetValue(signature, out int other))
                    Assert.Fail("Duplicate performances A" + other + " and A" + id);
                seen.Add(signature, id);
            }
        }

        [Test]
        public void GeometryStaysFiniteAboveFloorAndInsideTheStage()
        {
            var shader = Resources.Load<Shader>("HauntEchoFigure");
            Assert.NotNull(shader);
            Assert.AreEqual("Hidden/Haunt/EchoFigure", shader.name);
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            var vertices = new List<Vector3>(1800);
            using (var figure = new EchoFigure())
            {
                Assert.True(figure.Prepare());
                var mesh = figure.Geometry;
                Assert.False(figure.Sample(0, .5f, out _));
                Assert.False(figure.Sample(501, .5f, out _));
                foreach (int id in MotionIds())
                for (int frame = 0; frame <= 8; ++frame)
                {
                    Assert.True(figure.Sample(id, frame / 8f, out var local), "A" + id);
                    Assert.AreSame(mesh, figure.Geometry);
                    mesh.GetVertices(vertices);
                    Assert.That(vertices.Count, Is.InRange(100, 1800));
                    Assert.That((int)mesh.GetIndexCount(0), Is.InRange(300, 8500));
                    foreach (var v in vertices)
                    {
                        var point = local.MultiplyPoint3x4(v);
                        // Burrows deliberately cross the floor. The fragment shader clips the submerged half.
                        float floor = id==69 || id==70 ? -2.15f : -.001f;
                        if (!(point.y >= floor && point.y < 5 && Mathf.Abs(point.x) < 4 && Mathf.Abs(point.z) < 4))
                            Assert.Fail("Out of bounds A" + id + ", sample " + frame + ": " + point);
                    }
                }
            }
        }

        [Test]
        public void CaptureSixteenPerformancesWhenRequested()
        {
            string output = System.Environment.GetEnvironmentVariable("HAUNT_ECHO_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            // Reading order, from top left. Each draw needs its own live mesh until the camera renders.
            int[] ids = { 4, 26, 76, 101, 153, 177, 201, 226, 244, 270, 326, 330, 388, 431, 462, 468 };
            float[] phases = { .32f,.49f,.41f,.54f,.42f,.51f,.5f,.79f,.5f,.61f,.71f,.4f,.37f,.5f,.31f,.39f };
            const int cell = 320, size = cell * 4;
            const float span = 2.6f;
            var camera = new GameObject("Echo contact sheet").AddComponent<Camera>();
            var rt = new RenderTexture(size, size, 24);
            var image = new Texture2D(size, size, TextureFormat.RGB24, false);
            var previous = RenderTexture.active;
            bool async = UnityEditor.ShaderUtil.allowAsyncCompilation;
            var figures = new EchoFigure[ids.Length];
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                // This is a grid of individual models, not one camera view. A single
                // full-screen flashlight would hide 12 of the 16 tiles by design.
                BodycamDarknessSettings.BodycamEnabled = false;
                camera.enabled = false;
                camera.targetTexture = rt;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = Color.black;
                camera.cullingMask = 1 << 2;
                camera.orthographic = true;
                camera.orthographicSize = 2 * span;
                camera.nearClipPlane = .05f;
                camera.farClipPlane = 20;
                var origin = Vector3.up * 100;
                camera.transform.position = origin + Vector3.forward * 10;
                camera.transform.LookAt(origin);
                camera.Render();
                for (int i = 0; i < ids.Length; i++)
                {
                    var figure = figures[i] = new EchoFigure();
                    Assert.True(figure.Prepare());
                    Assert.True(figure.Sample(ids[i], phases[i], out var local));
                    var view = Matrix4x4.Rotate(Quaternion.Euler(8, i % 2 == 0 ? -24 : 22, 0));
                    var projected = view * local;
                    var vertices = figure.Geometry.vertices;
                    var bounds = new Bounds(projected.MultiplyPoint3x4(vertices[0]), Vector3.zero);
                    foreach (var v in vertices) bounds.Encapsulate(projected.MultiplyPoint3x4(v));
                    float scale = Mathf.Min(1.25f, .85f * span / Mathf.Max(bounds.size.x,bounds.size.y));
                    Vector3 centre = origin + span * new Vector3(1.5f - i % 4, 1.5f - i / 4, 0);
                    var basis = Matrix4x4.TRS(centre - scale * bounds.center, Quaternion.identity, Vector3.one * scale) * view;
                    Assert.True(figure.Draw(camera, basis, ids[i], phases[i]));
                }
                camera.Render();
                RenderTexture.active = rt;
                image.ReadPixels(new Rect(0, 0, size, size), 0, 0);
                image.Apply();
                File.WriteAllBytes(output, image.EncodeToPNG());
                var pixels = image.GetPixels32();
                var counts = new int[ids.Length];
                for (int y = 0; y < size; ++y)
                for (int x = 0; x < size; ++x)
                {
                    var pixel = pixels[y * size + x];
                    if (pixel.g > 35 && pixel.b > 35) counts[(3 - y / cell) * 4 + x / cell]++;
                }
                for (int i = 0; i < ids.Length; ++i)
                    Assert.Greater(counts[i], 500, "Missing figure A" + ids[i]);
                // Independently test a normal portrait view with gameplay grading enabled.
                BodycamDarknessSettings.BodycamEnabled = true;
                camera.orthographic = false;
                camera.fieldOfView = 60;
                camera.aspect = 9f / 16;
                camera.transform.position = origin + Vector3.forward * 2.65f;
                var placement = Matrix4x4.TRS(origin + new Vector3(.43f,-.78f,0),Quaternion.identity,Vector3.one*.68f);
                Assert.True(figures[0].Draw(camera, placement, 226, .62f));
                camera.Render();
                RenderTexture.active = rt;
                image.ReadPixels(new Rect(0, 0, size, size), 0, 0);
                image.Apply();
                int lit = 0;
                foreach (var c in image.GetPixels32()) if (c.g > 70 && c.b > 70) lit++;
                Assert.Greater(lit, 1000, "No clear apparition through gameplay grading");
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = async;
                BodycamDarknessSettings.BodycamEnabled = bodycam;
                RenderTexture.active = previous;
                camera.targetTexture = null;
                Object.DestroyImmediate(camera.gameObject);
                foreach (var figure in figures) figure?.Dispose();
                Object.DestroyImmediate(image);
                Object.DestroyImmediate(rt);
            }
        }
    }
}
