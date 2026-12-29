using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class BloodDecalTests
    {
        [Test]
        public void FiftyVolumesOverwriteOldestAndExpireWithoutLeaking()
        {
            using (var pool = new ARBloodDecalPool())
            {
                for (int i=0; i<50; ++i) pool.Stamp(Vector3.right*i, Vector3.up, 10);
                Assert.AreEqual(50, pool.ActiveCount);
                pool.Tick(12);
                for (int i=0; i<7; ++i) pool.Stamp(Vector3.forward, Vector3.back, 1);
                Assert.AreEqual(50, pool.ActiveCount);
                pool.Tick(12);
                Assert.AreEqual(7, pool.ActiveCount);
                pool.Tick(12);
                Assert.AreEqual(0, pool.ActiveCount);
                for (int i=0; i<256; ++i) pool.Stamp(Vector3.zero, Vector3.up, 20);
                Assert.AreEqual(50, pool.ActiveCount);
                pool.Clear();
                Assert.AreEqual(0, pool.ActiveCount);
                pool.Stamp(Vector3.zero, Vector3.left, 15);
                Assert.AreEqual(1, pool.ActiveCount);
                pool.Dispose();
                pool.Stamp(Vector3.zero, Vector3.up, 1);
                Assert.AreEqual(0, pool.ActiveCount);
            }
        }

        [Test]
        public void InvalidImpactCannotPoisonAWorldTransform()
        {
            using (var pool = new ARBloodDecalPool())
            {
                pool.Stamp(Vector3.zero, Vector3.zero, 1);
                pool.Stamp(new Vector3(float.NaN,0,0), Vector3.up, 1);
                pool.Stamp(Vector3.zero, new Vector3(0,float.PositiveInfinity,0), 1);
                pool.Stamp(Vector3.zero, Vector3.up, float.NaN);
                pool.Stamp(Vector3.zero, Vector3.up, -10);
                Assert.Zero(pool.ActiveCount);
            }
        }

        [Test]
        public void RoomDepthIsCopiedBeforeTransparentProjection()
        {
            using (var urp = new SerializedObject(AssetDatabase.LoadMainAssetAtPath("Assets/Settings/HauntP3_URPAsset.asset")))
            using (var renderer = new SerializedObject(AssetDatabase.LoadMainAssetAtPath("Assets/Settings/HauntP3_UniversalRenderer.asset")))
            {
                Assert.True(urp.FindProperty("m_RequireDepthTexture").boolValue);
                Assert.AreEqual(0, renderer.FindProperty("m_CopyDepthMode").intValue, "Must copy after opaques");
            }
        }

        [Test]
        public void CurrentDepthWrapsStepRejectsForegroundAndBackWallAndAllowsEmptyPixelFallback()
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            const int w=800, h=400;
            var cam = new GameObject("Blood depth probe").AddComponent<Camera>();
            var scene = new GameObject("Receivers");
            var white = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            var rt = new RenderTexture(w,h,24);
            var image = new Texture2D(w,h,TextureFormat.RGB24,false);
            var old = RenderTexture.active;
            bool async = ShaderUtil.allowAsyncCompilation;
            bool bodycam = BodycamDarknessSettings.BodycamEnabled;
            try
            {
                ShaderUtil.allowAsyncCompilation = false;
                BodycamDarknessSettings.BodycamEnabled = false;
                cam.enabled = false;
                cam.targetTexture = rt;
                cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = Color.gray;
                cam.cullingMask = 1 << 2;
                cam.fieldOfView = 28;
                cam.aspect = (float)w/h;
                cam.farClipPlane = 50;
                void Receiver(float x, float depth, float width)
                {
                    var panel = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    panel.transform.SetParent(scene.transform);
                    panel.layer = 2;
                    panel.transform.position = new Vector3(x,0,depth+.01f);
                    panel.transform.localScale = new Vector3(width,1,.02f);
                    panel.GetComponent<MeshRenderer>().sharedMaterial = white;
                }
                // A step straddles the first impact. The camera looks straight along +Z.
                Receiver(-.855f, 1.98f, .21f);
                Receiver(-.645f, 2.02f, .21f);
                Receiver(-.2f, 1.6f, .32f);
                Receiver(.3f, 2.4f, .48f);
                using (var pool = new ARBloodDecalPool { Camera = cam })
                {
                    for(int i=0; i<4; i++)
                        pool.Stamp(new Vector3(-.75f+i*.5f,0,2), Vector3.back, 14);
                    cam.Render();
                    pool.Tick(2f);
                    cam.Render();
                    RenderTexture.active = rt;
                    image.ReadPixels(new Rect(0,0,w,h),0,0);
                    string output = System.Environment.GetEnvironmentVariable("HAUNT_BLOOD_CAPTURE");
                    if (!string.IsNullOrEmpty(output)) System.IO.File.WriteAllBytes(output,image.EncodeToPNG());
                    bool Red(float x)
                    {
                        var uv = cam.WorldToViewportPoint(new Vector3(x,0,2));
                        var c = image.GetPixel((int)(uv.x*w),(int)(uv.y*h));
                        return c.r > c.g+.06f;
                    }
                    Assert.True(Red(-.777f) && Red(-.723f), "Impact did not span the step");
                    Assert.False(Red(-.25f), "Projected onto a foreground object");
                    Assert.False(Red(.25f), "Projected beyond the volume");
                    Assert.True(Red(.75f), "Missing fallback for an unmeasured pixel");
                }
            }
            finally
            {
                RenderTexture.active = old;
                BodycamDarknessSettings.BodycamEnabled = bodycam;
                ShaderUtil.allowAsyncCompilation = async;
                cam.targetTexture = null;
                Object.DestroyImmediate(cam.gameObject);
                Object.DestroyImmediate(scene);
                Object.DestroyImmediate(white);
                Object.DestroyImmediate(rt);
                Object.DestroyImmediate(image);
            }
        }
    }
}
