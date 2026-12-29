using NUnit.Framework;
using UnityEngine;

namespace Haunt.VisualSuite.Tests
{
    public sealed class SpellcraftControlsTests
    {
        private GameObject scene, actor;
        private WizardActions actions;
        private VisualEffects effects;
        private SpellcraftControls controls;
        private Camera view;

        [SetUp]
        public void SetUp()
        {
            scene = new GameObject("Spellcraft control tests");
            actor = new GameObject("Virtual actor");
            view = scene.AddComponent<Camera>();
            effects = scene.AddComponent<VisualEffects>();
            effects.Impact = true;
            effects.Paper = true;
            actions = scene.AddComponent<WizardActions>();
            actions.ViewCamera = view;
            actions.Avatar = actor.transform;
            controls = scene.AddComponent<SpellcraftControls>();
            controls.Configure(actions, effects);
        }

        [TearDown]
        public void TearDown()
        {
            controls.enabled = false;
            actions.enabled = false;
            Object.DestroyImmediate(scene);
            Object.DestroyImmediate(actor);
        }

        [Test]
        public void ModuleSwitchesRestoreCapturedSettingsIndependently()
        {
            Assert.That(controls.SetModule(SpellcraftModule.Spells, false), Is.True);
            Assert.That(controls.SetModule(SpellcraftModule.Paper, false), Is.True);
            Assert.That(controls.SetModule(SpellcraftModule.Ascii, true), Is.True);
            Assert.That(actions.SpellsEnabled, Is.False);
            Assert.That(actions.BuildEnabled, Is.True);
            Assert.That(effects.Paper, Is.False);
            Assert.That(effects.Ascii, Is.True);

            controls.SetQuality(VisualEffectsQuality.High);
            controls.SetPalette(PaperPalette.Midnight);
            controls.ResetAll();

            Assert.That(actions.SpellsEnabled, Is.True);
            Assert.That(actions.Quality, Is.EqualTo(WizardQuality.Mobile));
            Assert.That(effects.Paper, Is.True);
            Assert.That(effects.Ascii, Is.False);
            Assert.That(effects.Quality, Is.EqualTo(VisualEffectsQuality.Medium));
            Assert.That(effects.Palette.Cream, Is.EqualTo(PaperPalette.Cutout.Cream));
        }

        [Test]
        public void PatternMixCyclesInBothProjectionsAndRestoresTheHostsFraction()
        {
            controls.Configure(actions, null);
            effects.StructuralMix = .63f;
            controls.Configure(actions, effects);
            Assert.That(controls.SetModule(SpellcraftModule.Ascii, true), Is.True);
            bool initialGrid = effects.ScreenAlignedGlyphs;
            foreach (float mix in new[] { .5f, .25f, 0f, 1f, .75f })
            {
                Assert.That(controls.Execute(SpellcraftCommand.CyclePatternMix), Is.True);
                Assert.That(effects.StructuralMix, Is.EqualTo(mix));
                Assert.That(controls.Execute(SpellcraftCommand.ToggleGlyphProjection), Is.True);
                Assert.That(effects.StructuralMix, Is.EqualTo(mix));
                Assert.That(effects.Ascii, Is.True);
            }
            controls.ResetAll();
            Assert.That(effects.ScreenAlignedGlyphs, Is.EqualTo(initialGrid));
            Assert.That(effects.StructuralMix, Is.EqualTo(.63f));
            Assert.That(effects.Ascii, Is.False);
        }

        [Test]
        public void FlashStepRequiresHostApprovalAndKeepsTheTrackedCameraInPlace()
        {
            Vector3 cameraPosition = view.transform.position;
            Assert.That(controls.Execute(SpellcraftCommand.FlashStep), Is.False);
            Assert.That(actor.transform.position, Is.EqualTo(Vector3.zero));

            controls.DestinationResolver = Reject;
            Assert.That(controls.Execute(SpellcraftCommand.FlashStep), Is.False);
            Assert.That(actor.transform.position, Is.EqualTo(Vector3.zero));

            controls.DestinationResolver = Resolve;
            Assert.That(controls.Execute(SpellcraftCommand.FlashStep), Is.True);
            Assert.That(actor.transform.position, Is.EqualTo(new Vector3(2f, 0f, 3f)));
            Assert.That(view.transform.position, Is.EqualTo(cameraPosition));
            Assert.That(effects.IsImpactPlaying, Is.True);
        }

        [Test]
        public void ImpactToggleControlsOnlyTheScopedFreezeAndImpactRenderer()
        {
            float globalScale = Time.timeScale;
            float localPause = actions.ImpactHitStopSeconds;
            Assert.That(controls.SetModule(SpellcraftModule.Impact, false), Is.True);
            Assert.That(actions.ImpactHitStopSeconds, Is.Zero);
            Assert.That(controls.Execute(SpellcraftCommand.TestImpact), Is.False);

            Assert.That(controls.SetModule(SpellcraftModule.Impact, true), Is.True);
            Assert.That(actions.ImpactHitStopSeconds, Is.EqualTo(localPause));
            Assert.That(controls.Execute(SpellcraftCommand.TestImpact), Is.True);
            Assert.That(actions.Frozen, Is.True);
            Assert.That(Time.timeScale, Is.EqualTo(globalScale));
            Assert.That(effects.IsImpactPlaying, Is.True);
        }

        [Test]
        public void ShortcutsChangeToolsAndPanelWithoutChangingTrackedState()
        {
            Assert.That(controls.HandleShortcut(KeyCode.Alpha2), Is.True);
            Assert.That(actions.Tool, Is.EqualTo(WizardTool.Wand));
            Assert.That(controls.HandleShortcut(KeyCode.F7), Is.True);
            Assert.That(controls.PanelVisible, Is.False);
            Assert.That(actions.TrackedView, Is.True);

            controls.InputEnabled = false;
            Assert.That(controls.HandleShortcut(KeyCode.Alpha1), Is.False);
            Assert.That(controls.Execute(SpellcraftCommand.Palm), Is.True);
            Assert.That(actions.Tool, Is.EqualTo(WizardTool.Palm));
        }

        private static bool Reject(Ray aim, out Vector3 destination)
        {
            destination = new Vector3(200f, 0f, 300f);
            return false;
        }

        private static bool Resolve(Ray aim, out Vector3 destination)
        {
            destination = new Vector3(2f, 0f, 3f);
            return true;
        }
    }
}
