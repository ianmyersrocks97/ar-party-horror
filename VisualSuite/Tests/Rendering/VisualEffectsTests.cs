using System;
using System.Collections.Generic;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Haunt.VisualSuite.Tests
{
    public sealed class VisualEffectsTests
    {
        GameObject cameraObject;
        VisualEffects effects;

        [SetUp]
        public void SetUp()
        {
            cameraObject = new GameObject("Visual Effects Test Camera");
            effects = cameraObject.AddComponent<VisualEffects>();
        }

        [TearDown]
        public void TearDown()
        {
            Object.DestroyImmediate(cameraObject);
        }

        [Test]
        public void VisualEffectsAreOptInOnEachCamera()
        {
            Assert.That(effects.GetComponent<Camera>(), Is.Not.Null);
            Assert.That(effects.Impact || effects.Clouds || effects.Paper || effects.Ascii, Is.False);
            effects.TriggerImpact(Vector3.forward);
            Assert.That(effects.IsFrozen, Is.False);
            Assert.That(effects.ImpactFrame, Is.Zero);
        }

        [TestCase(1, 2)]
        [TestCase(2, 2)]
        [TestCase(3, 3)]
        [TestCase(4, 4)]
        [TestCase(6, 4)]
        public void ImpactFrameCountTracksTheClampedHitstop(int requested, int duration)
        {
            effects.Impact = true;
            effects.ImpactFrames = requested;
            int first = Time.frameCount;
            effects.TriggerImpact(Vector3.forward);
            Assert.That(effects.IsFrozen, Is.True);

            // Verify individual phases, including the second frame used by the shader's inversion,
            // without relying on the editor to render at a fixed cadence.
            MethodInfo frameAt = typeof(VisualEffects).GetMethod("FrameAt", BindingFlags.Instance | BindingFlags.NonPublic);
            Assert.That(frameAt, Is.Not.Null);
            Assert.That(frameAt.Invoke(effects, new object[] { first - 1 }), Is.EqualTo(0));
            for (int frame = 0; frame < duration; frame++)
                Assert.That(frameAt.Invoke(effects, new object[] { first + frame }), Is.EqualTo(frame + 1));
            Assert.That(frameAt.Invoke(effects, new object[] { first + duration }), Is.EqualTo(0));

            effects.enabled = false;
            Assert.That(effects.IsFrozen, Is.False);
        }

        [Test]
        public void PaletteCanSwapAllFiveColorsAtRuntime()
        {
            PaperPalette replacement = PaperPalette.Midnight;
            effects.SetPalette(replacement.Cream, replacement.Light, replacement.Mid, replacement.Dark, replacement.Ink);
            Assert.That(effects.Palette.Cream, Is.EqualTo(replacement.Cream));
            Assert.That(effects.Palette.Light, Is.EqualTo(replacement.Light));
            Assert.That(effects.Palette.Mid, Is.EqualTo(replacement.Mid));
            Assert.That(effects.Palette.Dark, Is.EqualTo(replacement.Dark));
            Assert.That(effects.Palette.Ink, Is.EqualTo(replacement.Ink));
        }

        [Test]
        public void CatalogCoversAllSixSymbolsFamiliesAndBothMaterialBanks()
        {
            var families = new HashSet<int>();
            for (int i = 0; i < SemanticCatalog.Count; i++)
            {
                var entry = SemanticCatalog.At(i);
                Assert.That(entry.family, Is.InRange(0, 5), entry.name);
                families.Add(entry.family);
            }
            CollectionAssert.AreEquivalent(new[] { 0, 1, 2, 3, 4, 5 }, families);
            int[] examples = { 0, 80, 60, 4, 20, 84 };
            for (int i = 0; i < examples.Length; i++)
                Assert.That(SemanticCatalog.At(examples[i]).family, Is.EqualTo(i));
            Assert.That(SemanticCatalog.At(299).family, Is.EqualTo(4));
            Assert.That(SemanticCatalog.Patterns.width, Is.EqualTo(32));
            Assert.That(SemanticCatalog.Patterns.height, Is.EqualTo(300));
            Assert.That(SemanticCatalog.Patterns.filterMode, Is.EqualTo(FilterMode.Point));
        }

        [Test]
        public void EveryCatalogNameResolvesToItsUniqueSurfaceRow()
        {
            Assert.That(SemanticCatalog.Count, Is.EqualTo(300));
            var canonical = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Shader lit = Shader.Find("Universal Render Pipeline/Lit");
            Assert.That(lit, Is.Not.Null);
            var material = new Material(lit);
            var renderer = cameraObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            try
            {
                for (int row = 0; row < SemanticCatalog.Count; row++)
                {
                    SemanticCatalog.Entry entry = SemanticCatalog.At(row);
                    Assert.That(canonical.Add(entry.name.Trim()), Is.True, entry.name);
                    Assert.That(SemanticCatalog.Match(entry.name), Is.EqualTo(row), entry.name);
                    Assert.That(SemanticCatalog.Match(entry.name.ToUpperInvariant()), Is.EqualTo(row), entry.name);
                    material.name = "Imported_" + entry.name.Replace(' ', '_') + "_Instance";
                    Assert.That(SemanticCatalog.Resolve(renderer, 0), Is.EqualTo(row), material.name);
                }
                Assert.That(canonical.Count, Is.EqualTo(300));
            }
            finally
            {
                Object.DestroyImmediate(material);
            }
        }

        [Test]
        public void MaterialMapsAndPerSlotTextureOverridesAlwaysProtectAuthoredArt()
        {
            var lit = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = "red brick" };
            var renderer = cameraObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterials = new[] { lit, lit };
            var overrideTag = cameraObject.AddComponent<SemanticSurface>();
            overrideTag.MaterialNumbers = new[] { 1, 300 };
            try
            {
                Assert.That(SemanticCatalog.Resolve(renderer, 1), Is.EqualTo(299));
                lit.SetTexture("_OcclusionMap", Texture2D.whiteTexture);
                Assert.That(SemanticCatalog.Resolve(renderer, 1), Is.EqualTo(-1));
                lit.SetTexture("_OcclusionMap", null);
                var block = new MaterialPropertyBlock();
                block.SetTexture("_BaseMap", Texture2D.blackTexture);
                renderer.SetPropertyBlock(block, 1);
                Assert.That(SemanticCatalog.Resolve(renderer, 1), Is.EqualTo(-1));
                Assert.That(SemanticCatalog.Resolve(renderer, 0), Is.EqualTo(0));
                renderer.SetPropertyBlock(null, 1);
                renderer.SetPropertyBlock(block);
                Assert.That(SemanticCatalog.Resolve(renderer, 0), Is.EqualTo(-1));
                renderer.SetPropertyBlock(null);
                Assert.That(SemanticCatalog.Resolve(renderer, 1), Is.EqualTo(299));
                overrideTag.PreserveTexture = true;
                Assert.That(SemanticCatalog.Resolve(renderer, 0), Is.EqualTo(-1));
            }
            finally { Object.DestroyImmediate(lit); }
        }

        [TestCase("HauntVisualComposite")]
        [TestCase("HauntVisualGeometry")]
        public void ShaderResourcesAreAvailableWithoutSceneReferences(string name)
        {
            Assert.That(Resources.Load<Shader>(name), Is.Not.Null);
        }
    }
}
