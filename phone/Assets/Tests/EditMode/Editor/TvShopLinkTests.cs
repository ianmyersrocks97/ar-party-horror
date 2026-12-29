using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TvShopLinkTests
    {
        [Test]
        public void CooldownRequiresHealthySamplesAndNeverTreatsUnknownAsCold()
        {
            var budget = new TvThermalBudget();
            Assert.IsTrue(budget.Record(0, 0, .25f));
            Assert.IsFalse(budget.Record(11, 2, .5f));
            Assert.IsFalse(budget.Record(22, 0, .3f));
            Assert.IsTrue(budget.Record(44, 1, .5f));
            Assert.IsTrue(budget.Record(55, 0, float.NaN));
            Assert.IsFalse(budget.Record(66, 1, float.NaN));
            Assert.IsFalse(budget.Record(99, 1, .86f));
            Assert.IsFalse(budget.Record(150, -1, 0));
        }

        [TestCase("BREATHER_1")]
        [TestCase("BREATHER_2")]
        public void CanFinishAlignmentDuringBreakButCannotRescanOrOverrideStop(string phase)
        {
            Assert.IsTrue(RoomSetup.MayStay(true, false, phase, true, 0));
            Assert.IsFalse(RoomSetup.MayStay(true, false, phase, false, 0));
            Assert.IsFalse(RoomSetup.MayStay(true, true, phase, true, 0));
        }

        [Test]
        public void RenderCounterWhenCaptureRequested()
        {
            var output = System.Environment.GetEnvironmentVariable("HAUNT_TV_CAPTURE");
            if (string.IsNullOrEmpty(output) || SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null) return;
            var camera = new GameObject("Preview").AddComponent<Camera>();
            var rt = new RenderTexture(640, 540, 24);
            var image = new Texture2D(640, 540, TextureFormat.RGB24, false);
            var previous = RenderTexture.active;
            bool asyncShaders = UnityEditor.ShaderUtil.allowAsyncCompilation;
            try
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = false;
                camera.transform.position = new Vector3(.1f, .065f, -.49f);
                camera.transform.LookAt(new Vector3(0, 0, -.05f));
                camera.nearClipPlane = .01f;
                camera.fieldOfView = 36f;
                camera.cullingMask = 1 << 2;
                camera.clearFlags = CameraClearFlags.SolidColor;
                camera.backgroundColor = Color.black;
                camera.targetTexture = rt;
                using (var kiosk = new TvShopKiosk(Resources.Load<Shader>("HauntTvKiosk")))
                {
                    kiosk.Place(Matrix4x4.Rotate(Quaternion.LookRotation(Vector3.up, Vector3.back)), "D209");
                    camera.Render();
                    camera.Render();
                    RenderTexture.active = rt;
                    image.ReadPixels(new Rect(0,0,640,540),0,0);
                    image.Apply();
                    System.IO.File.WriteAllBytes(output, image.EncodeToPNG());
                    Assert.Greater(System.Array.FindAll(image.GetPixels32(), x => x.r > 80).Length, 4000);
                }
            }
            finally
            {
                UnityEditor.ShaderUtil.allowAsyncCompilation = asyncShaders;
                RenderTexture.active = previous;
                Object.DestroyImmediate(camera.gameObject);
                Object.DestroyImmediate(image);
                Object.DestroyImmediate(rt);
            }
        }
    }
}
