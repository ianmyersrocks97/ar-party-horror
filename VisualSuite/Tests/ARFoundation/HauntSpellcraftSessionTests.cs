#if HAUNT_VISUAL_SUITE_AR_FOUNDATION
using System;
using Haunt.VisualSuite.ARFoundation;
using NUnit.Framework;
using UnityEngine;

namespace Haunt.VisualSuite.Tests
{
    public sealed class HauntSpellcraftSessionTests
    {
        [Test]
        public void AttachStartsIdleProtectsTheRigAndOnlyRemovesOwnedComponents()
        {
            var root = new GameObject("AR origin");
            var camera = new GameObject("Live camera").AddComponent<Camera>();
            camera.transform.SetParent(root.transform);
            camera.transform.localPosition = new Vector3(1.5f, 1.7f, 3f);
            var position = camera.transform.position;
            var fov = camera.fieldOfView;
            try
            {
                var session = HauntSpellcraftSession.Attach(camera, null, root.transform);
                try
                {
                    Assert.That(session.Effects.ProtectCameraFeed, Is.True);
                    Assert.That(session.Actions.TrackedView, Is.True);
                    Assert.That(session.Actions.AllowUntrackedCameraPunch, Is.False);
                    Assert.That(session.Actions.SurfaceProvider, Is.SameAs(session.Planes));
                    Assert.That(session.Controls.PanelVisible, Is.False);
                    foreach (SpellcraftModule module in Enum.GetValues(typeof(SpellcraftModule)))
                        Assert.That(session.Controls.IsModuleEnabled(module), Is.False);
                    Assert.Throws<InvalidOperationException>(() => HauntSpellcraftSession.Attach(camera, null));
                    session.Controls.SetModule(SpellcraftModule.FlashStep, true);
                    Assert.That(session.Controls.Execute(SpellcraftCommand.FlashStep), Is.False);
                    Assert.That(session.Actions.FlashStep(new Vector3(2, 0, 5)), Is.True);
                    Assert.That(camera.transform.position, Is.EqualTo(position));
                    Assert.That(camera.fieldOfView, Is.EqualTo(fov));
                }
                finally
                {
                    session.Dispose();
                    session.Dispose();
                }
                Assert.That(camera.GetComponent<VisualEffects>() == null, Is.True);
                Assert.That(root.GetComponentInChildren<WizardActions>(true) == null, Is.True);
                Assert.That(camera && camera.enabled, Is.True);
            }
            finally { UnityEngine.Object.DestroyImmediate(root); }
        }
    }
}
#endif
