#if HAUNT_VISUAL_SUITE_AR_FOUNDATION
using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;

namespace Haunt.VisualSuite.ARFoundation
{
    /// <summary>Optional binding for a camera created by Haunt's runtime AR rig.</summary>
    public sealed class HauntSpellcraftSession : IDisposable
    {
        public WizardActions Actions { get; private set; }
        public VisualEffects Effects { get; private set; }
        public SpellcraftControls Controls { get; private set; }
        public WizardArPlaneProvider Planes { get; private set; }
        GameObject container;

        HauntSpellcraftSession() { }

        /// <summary>Call once after building the rig. Neither the XR origin nor the camera is moved.</summary>
        public static HauntSpellcraftSession Attach(Camera view, ARRaycastManager raycasts, Transform virtualAvatar = null)
        {
            if (!view) throw new ArgumentNullException(nameof(view));
            if (view.TryGetComponent<VisualEffects>(out _))
                throw new InvalidOperationException("This camera already has VisualEffects. Use the existing binding.");
            var session = new HauntSpellcraftSession();
            try
            {
                session.container = new GameObject("Haunt Spellcraft");
                session.container.SetActive(false);
                session.container.transform.SetParent(view.transform, false);
                session.Effects = view.gameObject.AddComponent<VisualEffects>();
                session.Effects.ProtectCameraFeed = true;
                session.Effects.Quality = VisualEffectsQuality.Low;
                session.Planes = session.container.AddComponent<WizardArPlaneProvider>();
                session.Planes.RaycastManager = raycasts;
                session.Actions = session.container.AddComponent<WizardActions>();
                session.Actions.ViewCamera = view;
                session.Actions.TrackedView = true;
                session.Actions.AllowUntrackedCameraPunch = false;
                session.Actions.Avatar = virtualAvatar;
                session.Actions.SurfaceProvider = session.Planes;
                session.Actions.BuildEnabled = session.Actions.SpellsEnabled = session.Actions.FlashStepEnabled = false;
                session.Controls = session.container.AddComponent<SpellcraftControls>();
                session.Controls.Configure(session.Actions, session.Effects);
                session.Controls.DestinationResolver = session.TryLanding;
                session.Controls.PanelVisible = false;
                session.Controls.ShowDesktopLauncher = true;
                session.container.SetActive(true);
                return session;
            }
            catch
            {
                session.Dispose();
                throw;
            }
        }

        // A valid landing is on top of a tracked plane. The host may replace
        // DestinationResolver with its own gameplay or navigation rules.
        bool TryLanding(Ray ray, out Vector3 destination)
        {
            destination = default;
            if (!Planes || !Planes.TryRaycast(ray, 6f, out WizardSurfaceHit hit) || hit.Normal.y < .75f)
                return false;
            destination = hit.Point;
            return true;
        }

        public void Dispose()
        {
            if (container)
            {
                container.SetActive(false);
                Release(container);
            }
            if (Effects)
            {
                Effects.enabled = false;
                Release(Effects);
            }
            container = null;
            Controls = null;
            Effects = null;
            Planes = null;
            Actions = null;
        }

        static void Release(UnityEngine.Object item)
        {
            if (Application.isPlaying) UnityEngine.Object.Destroy(item);
            else UnityEngine.Object.DestroyImmediate(item);
        }
    }
}
#endif
