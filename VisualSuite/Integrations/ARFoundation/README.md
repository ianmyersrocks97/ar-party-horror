# AR Foundation plane placement

## Runtime camera

After the host builds the AR rig, keep a session reference for the lifetime of the view. The rendering camera needs the Visual Effects renderer feature on its active URP renderer.

```csharp
using Haunt.VisualSuite.ARFoundation;

// Use the camera and raycaster the bootstrap already owns.
var session = HauntSpellcraftSession.Attach(rig.CameraManager.GetComponent<Camera>(), rig.Raycasts);
// On rig teardown, before replacing the camera
session.Dispose();
```

Call the two operations during setup and teardown respectively. The session starts collapsed with every module off and Low quality selected. It creates no camera, AR session or input manager. It refuses to replace an existing VisualEffects component. A third argument can supply a separate virtual avatar. A flash-step without an avatar moves the effect origin. The view and any ancestor that owns it remain tracked. The default landing resolver accepts upward-facing plane hits within six metres. Replace it with the host's navigation policy where needed. With no raycaster the component can still use colliders for building and rejects tracked-plane steps.

## Inspector setup

This assembly activates with AR Foundation 5.2 or newer. Add **Haunt > Visual Suite > AR Plane Provider** to an XR Origin carrying an `ARRaycastManager`, or assign the manager explicitly. The scene also needs an active AR session, the platform's XR provider, and an `ARPlaneManager` configured for the surfaces you want to build on.

Assign the provider component to **Surface Provider Component** on `WizardActions`, keep **Tracked View** enabled, and assign the XR camera. The adapter intersects tracked plane polygons using the world-space aim ray. It returns the closest hit in range, its upward plane normal, and the plane's transform so placed objects follow tracking updates. `WizardActions` uses Physics raycasts against its surface mask if the provider cannot resolve a hit.

Projectile impacts use Physics sweeps. If real walls and floors should stop projectiles, give the relevant AR plane prefabs colliders and include their layer in `ProjectileLayers`.
