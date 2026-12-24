#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    /// <summary>What lies on the camera's glass: buttons, the lens and the names in the room keep out of each other's way.</summary>
    [TestFixture]
    public sealed class GlassTests
    {
        /// <summary>Panels a player opens to read and choose from. The lens closes for them.</summary>
        private static readonly string[] Panels = { "Vote", "Next", "RoleText", "Word", "Ending", "Sabotage", "Dim", "MicT", "PrivateStrip", "RiddleFallback" };
        private static readonly (float w, float h)[] Phones = { (1080, 2424), (1080, 1920), (1440, 3120), (1536, 2048) };

        private static Rect Lens(float w, float h)
        {
            RoomScareLogic.FitLens(w, h, HauntArHudBands.LensBottom, out Vector2 c, out float r);
            var half = new Vector2(1f / w, 1f / h) * (r * RoomScareLogic.LensRim * Mathf.Min(w, h));
            return new Rect(c - half, half * 2f);
        }

        /// <summary>Nearest point of the button to the middle of the lens still lies outside its rim.</summary>
        private static bool Clear(HudBand b, float w, float h)
        {
            Rect lens = Lens(w, h);
            var near = new Vector2(Mathf.Clamp(lens.center.x, b.xMin, b.xMax), Mathf.Clamp(lens.center.y, b.yMin, b.yMax)) - lens.center;
            return new Vector2(near.x / lens.width, near.y / lens.height).magnitude * 2f >= 0.999f;
        }

        [Test]
        public void NoActionButtonLiesOnTheLens()
        {
            var bands = typeof(HauntArHudBands).GetFields(BindingFlags.Public | BindingFlags.Static).Where(f => f.FieldType == typeof(HudBand)).ToArray();
            Assert.Greater(bands.Length, 100);
            foreach (FieldInfo f in bands)
            {
                if (Panels.Any(p => f.Name.Contains(p))) continue;
                var band = (HudBand)f.GetValue(null);
                foreach (var phone in Phones) Assert.IsTrue(Clear(band, phone.w, phone.h), f.Name + " on " + phone);
            }
        }

        [Test]
        public void TheLensStaysInItsBandAndIsRound()
        {
            foreach (var phone in Phones)
            {
                Rect lens = Lens(phone.w, phone.h);
                Assert.GreaterOrEqual(lens.yMin, HauntArHudBands.LensBottom - 1e-4f);
                Assert.LessOrEqual(lens.yMax, HauntArHudBands.LensTop + 1e-4f);
                Assert.Greater(lens.width, 0.3f, "still worth looking through");
                Assert.AreEqual(lens.width * phone.w, lens.height * phone.h, 0.5f);
            }
        }

        [Test]
        public void TheGlassSitsWhereTheScreenSaysEvenWithAnOffCentreCamera()
        {
            Matrix4x4 p = Matrix4x4.Perspective(62f, 0.45f, 0.1f, 20f);
            p.m02 = 0.03f;
            p.m12 = -0.05f;
            Vector3 at = RoomScareLogic.OnGlass(p, new Vector2(0.5f, 0.53f), 0.3f);
            Vector4 clip = p * new Vector4(at.x, at.y, -at.z, 1f);   // the camera looks down -Z
            Assert.AreEqual(0.5f, clip.x / clip.w * 0.5f + 0.5f, 1e-4f);
            Assert.AreEqual(0.53f, clip.y / clip.w * 0.5f + 0.5f, 1e-4f);
            Assert.IsTrue(RoomLabelLogic.Project(p, at, out Vector2 back));
            Assert.AreEqual(0.53f, back.y, 1e-4f, "names use the same sum the other way round");
        }

        [Test]
        public void NamesOutOfSightGoToTheSideToTurnTo()
        {
            Matrix4x4 p = Matrix4x4.Perspective(62f, 0.45f, 0.1f, 20f);
            Assert.IsTrue(RoomLabelLogic.Project(p, new Vector3(0f, 0f, 3f), out _));
            Assert.IsFalse(RoomLabelLogic.Project(p, new Vector3(4f, 0f, 1f), out Vector2 at));
            Assert.AreEqual(1f, at.x);
            Assert.IsFalse(RoomLabelLogic.Project(p, new Vector3(-0.1f, 0f, -3f), out at), "behind");
            Assert.AreEqual(0f, at.x);
        }

        [Test]
        public void NamesNeverCoverEachOtherAndNeverLeaveTheFreeBand()
        {
            var placed = new List<Rect>();
            var size = new Vector2(0.4f, 0.03f);
            int shown = 0;
            for (int i = 0; i < 12; i++)
            {
                Rect box = RoomLabelLogic.Fit(new Vector2(0.5f + i * 0.01f, i % 2), size);
                if (RoomLabelLogic.Place(ref box, placed)) shown++;
            }
            Assert.AreEqual(shown, placed.Count);
            Assert.GreaterOrEqual(shown, 4);
            for (int i = 0; i < placed.Count; i++)
            {
                Assert.GreaterOrEqual(placed[i].yMin, RoomLabelLogic.Free.yMin - 1e-3f);
                Assert.LessOrEqual(placed[i].yMax, RoomLabelLogic.Free.yMax + 1e-3f);
                for (int j = 0; j < i; j++) Assert.IsFalse(placed[i].Overlaps(placed[j]));
            }
        }

        [Test]
        public void TakenWordsAreNotDrawnTwice()
        {
            var words = new GameObject("words").AddComponent<TextMesh>();
            RoomLabels.Take(words);
            RoomLabels.Take(words);
            Assert.IsTrue(words.GetComponent<MeshRenderer>().forceRenderingOff);
            Assert.IsTrue(words.GetComponent<MeshRenderer>().enabled, "the presenters' own switch is left alone");
            Object.DestroyImmediate(words.gameObject);
        }
    }
}
#endif
