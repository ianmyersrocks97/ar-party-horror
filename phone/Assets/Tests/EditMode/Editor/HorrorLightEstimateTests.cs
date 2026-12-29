using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.ARFoundation;

public class HorrorLightEstimateTests
{
    [Test]
    public void EveryAmbientCoefficientIsDimmedOnceWithoutChangingTheHostMeasurement()
    {
        var original = new SphericalHarmonicsL2();
        for (int c = 0; c < 3; c++)
            for (int i = 0; i < 9; i++)
                original[c, i] = (c + 1) * (1 - i * .25f);
        var dimmed = HorrorLightEstimate.Dim(original);
        for (int c = 0; c < 3; c++)
            for (int i = 0; i < 9; i++)
                Assert.AreEqual(.15f * original[c, i], dimmed[c, i], .00001f);
        Assert.AreEqual(3f, original[2, 0]);
        original[1, 3] = float.NaN;
        Assert.AreEqual(0f, HorrorLightEstimate.Dim(original)[1, 3]);
    }

    [Test]
    public void TintUsesHarmonicsFirstAndKeepsWetReflectionsOffWithoutAProbe()
    {
        var sh = new SphericalHarmonicsL2();
        sh[0, 0] = 5;
        sh[1, 0] = .6f;
        sh[2, 0] = -.1f;
        var data = new ARLightEstimationData { ambientSphericalHarmonics = sh, averageBrightness = 1 };
        var tint = HorrorLightEstimate.RoomTint(data);
        Assert.AreEqual(.15f, tint.x);
        Assert.AreEqual(.09f, tint.y, .00001f);
        Assert.AreEqual(0f, tint.z);
        Assert.AreEqual(0f, tint.w);
        data.ambientSphericalHarmonics = null;
        data.averageBrightness = .5f;
        data.colorCorrection = Color.blue;
        Assert.AreEqual(new Vector4(0, 0, .075f, 0), HorrorLightEstimate.RoomTint(data));
        Assert.AreEqual(Vector4.zero, HorrorLightEstimate.RoomTint(default));
    }

    [Test]
    public void RequestsDirectionalHdrAndPlainAmbientFallbackTogether()
    {
        var flags = HorrorLightEstimate.Requested;
        foreach (var flag in new[] {LightEstimation.AmbientColor, LightEstimation.AmbientIntensity,
            LightEstimation.AmbientSphericalHarmonics, LightEstimation.MainLightDirection, LightEstimation.MainLightIntensity})
            Assert.AreEqual(flag, flags & flag);
    }
}
