using NUnit.Framework;
using UnityEngine;

namespace Haunt.VisualSuite.Tests
{
    public sealed class WizardActionsTests
    {
        private GameObject rig;
        private GameObject separateAvatar;
        private WizardActions actions;
        private Camera camera;

        private sealed class SlopedSurface : IWizardSurfaceProvider
        {
            public bool TryRaycast(Ray ray, float maxDistance, out WizardSurfaceHit hit)
            {
                hit = new WizardSurfaceHit(ray.GetPoint(2f), new Vector3(.1f, .96f, 0f));
                return true;
            }
        }

        [SetUp]
        public void SetUp()
        {
            rig = new GameObject("Wizard tests");
            actions = rig.AddComponent<WizardActions>();
            actions.ImpactHitStopSeconds = 0f;
            camera = new GameObject("Tracked camera").AddComponent<Camera>();
            camera.transform.SetParent(rig.transform, false);
            camera.transform.localPosition = new Vector3(0f, 1.62f, 0f);
            actions.ViewCamera = camera;
        }

        [TearDown]
        public void TearDown()
        {
            if (actions)
            {
                actions.enabled = false;
                Object.DestroyImmediate(rig);
            }
            if (separateAvatar)
                Object.DestroyImmediate(separateAvatar);
        }

        [Test]
        public void TrackedViewPreventsMovingAnAvatarThatOwnsTheCamera()
        {
            actions.Avatar = rig.transform;
            actions.AllowUntrackedCameraPunch = true;
            Vector3 position = camera.transform.position;
            Quaternion rotation = camera.transform.rotation;
            float fov = camera.fieldOfView;
            Vector3 destination = new Vector3(2f, 0f, 2f);
            Vector3 impact = Vector3.zero;
            actions.Impact += point => impact = point;

            Assert.That(actions.FlashStep(destination), Is.True);
            Assert.That(camera.transform.position, Is.EqualTo(position));
            Assert.That(camera.transform.rotation, Is.EqualTo(rotation));
            Assert.That(camera.fieldOfView, Is.EqualTo(fov));
            Assert.That(impact, Is.EqualTo(destination));
        }

        [Test]
        public void SeparateAvatarMovesWithoutMutatingTheTrackedView()
        {
            separateAvatar = new GameObject("Virtual avatar");
            actions.Avatar = separateAvatar.transform;
            Vector3 position = camera.transform.position;
            Vector3 destination = new Vector3(4f, 0f, 3f);
            Assert.That(actions.FlashStep(destination), Is.True);
            Assert.That(separateAvatar.transform.position, Is.EqualTo(destination));
            Assert.That(camera.transform.position, Is.EqualTo(position));
        }

        [Test]
        public void BuildUsesInjectedSurfaceAndKeepsUndoOrdered()
        {
            actions.SurfaceProvider = new SlopedSurface();
            var ray = new Ray(new Vector3(0f, 2f, 0f), Vector3.down);
            Assert.That(actions.SelectSurface(ray), Is.True);
            Assert.That(actions.SelectedSurface.Value.Normal.magnitude, Is.EqualTo(1f).Within(.0001f));
            Assert.That(actions.ApplySurface(WizardStructure.Timber), Is.True);
            Assert.That(actions.ApplySurface(WizardStructure.KingPostTruss), Is.True);
            Assert.That(actions.PreviewPlacement(WizardPlacement.CurvedStairs), Is.True);
            Assert.That(actions.ConfirmPlacement(), Is.True);
            Assert.That(actions.Undo(), Is.True);
            Assert.That(actions.Undo(), Is.True);
            Assert.That(actions.Undo(), Is.True);
            Assert.That(actions.Undo(), Is.False);
        }

        [Test]
        public void TogglingBuildPreservesPlacedObjectsAndUndoEvenWhenAllModulesAreOff()
        {
            actions.SurfaceProvider = new SlopedSurface();
            actions.SetAimRay(new Ray(new Vector3(0f, 2f, 0f), Vector3.down));
            Assert.That(actions.ApplySurface(WizardStructure.Plaster), Is.True);
            Assert.That(actions.PreviewPlacement(WizardPlacement.Table), Is.True);
            Assert.That(actions.ConfirmPlacement(), Is.True);
            Transform table = GameObject.Find("Placed Table").transform;
            actions.BuildEnabled = actions.SpellsEnabled = actions.FlashStepEnabled = false;
            Assert.That(table.gameObject.activeInHierarchy, Is.False);
            Assert.That(actions.UndoCount, Is.EqualTo(2));
            Assert.That(actions.Undo(), Is.False);
            actions.BuildEnabled = true;
            Assert.That(table.gameObject.activeInHierarchy, Is.True);
            Assert.That(actions.Undo(), Is.True);
            Assert.That(actions.UndoCount, Is.EqualTo(1));
            actions.BuildEnabled = false;
            actions.ClearConstruction();
            actions.BuildEnabled = true;
            Assert.That(actions.UndoCount, Is.Zero);
            Assert.That(actions.Undo(), Is.False);
        }

        [Test]
        public void StepEdgeOnlySnapsToTheSamePaverWithinTenCentimetres()
        {
            var paver = GameObject.CreatePrimitive(PrimitiveType.Cube);
            paver.transform.SetParent(rig.transform);
            paver.transform.position = new Vector3(20f, 0f, 20f);
            paver.transform.localScale = new Vector3(2f, .08f, 2f);
            Physics.SyncTransforms();
            actions.SetAimRay(new Ray(new Vector3(20f, 0f, 17f), Vector3.forward));
            Assert.That(actions.PreviewPlacement(WizardPlacement.Chair), Is.True);
            Assert.That(actions.ConfirmPlacement(), Is.True);
            Assert.That(GameObject.Find("Placed Chair").transform.position.y, Is.EqualTo(.04f).Within(.001f));
            Assert.That(actions.Undo(), Is.True);
            paver.transform.localScale = new Vector3(2f, 1f, 2f);
            Physics.SyncTransforms();
            Assert.That(actions.PreviewPlacement(WizardPlacement.Chair), Is.True);
            Assert.That(actions.ConfirmPlacement(), Is.False);
            Assert.That(actions.PreviewPlacement(WizardPlacement.Wall), Is.True);
            Assert.That(actions.ConfirmPlacement(), Is.True);
        }

        [Test]
        public void DisablingSpellsClearsOrbitAndChargeWithoutDisablingBuild()
        {
            actions.SurfaceProvider = new SlopedSurface();
            Assert.That(actions.Levitate(), Is.True);
            Assert.That(actions.OrbitingBoulderCount, Is.EqualTo(5));
            Assert.That(actions.ToggleCharge(), Is.True);
            Assert.That(actions.IsCharging, Is.True);
            Assert.That(actions.Launch(), Is.True);
            Assert.That(actions.ActiveProjectileCount, Is.EqualTo(1));

            actions.SpellsEnabled = false;
            Assert.That(actions.OrbitingBoulderCount, Is.Zero);
            Assert.That(actions.ActiveProjectileCount, Is.Zero);
            Assert.That(actions.IsCharging, Is.False);
            Assert.That(actions.Levitate(), Is.False);
            Assert.That(actions.PreviewPlacement(WizardPlacement.Chair), Is.True);
        }

        [Test]
        public void HitStopPausesActionsWhileLeavingGlobalTimeScaleAlone()
        {
            float globalTimeScale = Time.timeScale;
            actions.HitStop(.12f);
            Assert.That(actions.Frozen, Is.True);
            Assert.That(actions.PreviewPlacement(WizardPlacement.Wall), Is.False);
            Assert.That(Time.timeScale, Is.EqualTo(globalTimeScale));
        }
    }
}
