#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.ARFoundation;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class RoomLightTests
    {
        private static AtmosphereOverride Scare(float flicker, float black) =>
            new AtmosphereOverride { id = 1, flickerIntensity = flicker, blackoutFactor = black, startsAtMs = 10000, durationMs = 4000, seed = 77 };

        [Test]
        public void ReadsWhatTheHostSends()
        {
            var m = JsonConvert.DeserializeObject<AtmosphereMessage>("{\"serverTimeMs\":1798000000123,\"roomBaseline\":0.42,\"roomColorTempK\":3100,\"fogDensity\":0.09," +
                "\"override\":{\"id\":4,\"effect\":\"blackout\",\"flickerIntensity\":0,\"blackoutFactor\":0.2,\"durationMs\":4000,\"startsAtMs\":1798000000373,\"seed\":2147483646}}");
            Assert.AreEqual(0.2f, m.effect.blackoutFactor);
            Assert.AreEqual(1798000000373d, m.effect.startsAtMs);
            Assert.IsNull(JsonConvert.DeserializeObject<AtmosphereMessage>("{\"override\":null}").effect);
        }

        [Test]
        public void TwoPhonesWithDifferentClocksAndLagShowTheSameLight()
        {
            var a = new HostClock();
            var b = new HostClock();
            Assert.IsFalse(a.TryNow(0, out _));
            for (int i = 0; i < 30; i++)
            {
                double host = 5000 + i * 500;
                a.Observe(host, host - 900000 + 4 + i * 7 % 60);     // this phone's clock is 900 s behind, 4..63 ms lag
                b.Observe(host, host + 123456 + 6 + i * 11 % 90);
            }
            Assert.IsTrue(a.TryNow(12000 - 900000, out double nowA));
            Assert.IsTrue(b.TryNow(12000 + 123456, out double nowB));
            Assert.AreEqual(12000, nowA, 10);
            Assert.AreEqual(nowA, nowB, 10);
            var o = Scare(0.35f, 1f);
            Assert.AreEqual(RoomLightLogic.Override(o, nowA, false), RoomLightLogic.Override(o, nowB, false), 0.03f);
        }

        [Test]
        public void ScaresFadeAndNeverGoFullyBlackOrFlash()
        {
            var blackout = Scare(0f, 0.2f);
            Assert.AreEqual(1f, RoomLightLogic.Override(null, 12000, false));
            Assert.AreEqual(1f, RoomLightLogic.Override(blackout, 9999, false));
            Assert.AreEqual(0.2f, RoomLightLogic.Override(blackout, 12000, false), 0.001f);
            Assert.AreEqual(0.6f, RoomLightLogic.Override(blackout, 12000, true), 0.001f);
            Assert.AreEqual(1f, RoomLightLogic.Override(blackout, 14001, false));
            foreach (bool kid in new[] { false, true })
            {
                var flicker = Scare(0.35f, 0.55f);
                int turns = 0;
                float last = 1f, way = 0f;
                for (int ms = 0; ms <= 4000; ms += 10)
                {
                    float now = RoomLightLogic.Override(flicker, 10000 + ms, kid);
                    Assert.GreaterOrEqual(now, 0.15f);
                    float step = now - last;
                    if (Mathf.Abs(step) > 0.0005f && Mathf.Sign(step) != way) { way = Mathf.Sign(step); turns++; }
                    last = now;
                }
                Assert.LessOrEqual(turns, 4 * 3 + 2, "three light changes a second at most");
            }
        }

        [Test]
        public void LevelAndColourWorkInBothPhoneModes()
        {
            Assert.IsNull(RoomLightLogic.Level(default));
            Assert.AreEqual(0.3f, RoomLightLogic.Level(new ARLightEstimationData { averageBrightness = 0.3f }));
            float? Probe(float glow)
            {
                var sh = new SphericalHarmonicsL2();
                for (int c = 0; c < 3; c++) sh[c, 0] = glow;
                return RoomLightLogic.Level(new ARLightEstimationData { ambientSphericalHarmonics = sh });
            }
            Assert.Less(Probe(0.02f).Value, 0.1f);
            Assert.Greater(Probe(1f).Value, 0.5f);
            Assert.AreEqual(6500f, RoomLightLogic.KelvinOf(Color.white).Value, 150f);
            Assert.Less(RoomLightLogic.KelvinOf(new Color(1f, 0.6f, 0.25f)).Value, 3600f);
            Assert.IsNull(RoomLightLogic.KelvinOf(Color.black));
        }

        [Test]
        public void MonstersFollowTheRoomButStayVisible()
        {
            Color normal = RoomLightLogic.MonsterLight(0.5f, RoomLightLogic.NeutralKelvin, 1f);
            Assert.AreEqual(1f, normal.g, 0.001f, "an ordinary room leaves the painted look alone");
            Assert.Less(RoomLightLogic.MonsterLight(0f, 5000f, 1f).g, 0.7f);
            Assert.Greater(RoomLightLogic.MonsterLight(0f, 5000f, 1f).g, 0.5f);
            Color warm = RoomLightLogic.MonsterLight(0.5f, 2700f, 1f);
            Assert.Greater(warm.r / warm.b, normal.r / normal.b);
        }

        [Test]
        public void TheMarkerPictureShips()
        {
            var picture = new Texture2D(2, 2);
            Assert.IsTrue(picture.LoadImage(Resources.Load<TextAsset>("room-marker").bytes));
            Assert.AreEqual(1024, picture.width);
            Object.DestroyImmediate(picture);
        }
    }
}
#endif
