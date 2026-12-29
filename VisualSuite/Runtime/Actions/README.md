# Wizard actions

Add `WizardActions` to a scene GameObject and assign `ViewCamera`. The controller creates its own action objects in the same scene. `BuildEnabled`, `SpellsEnabled`, and `FlashStepEnabled` independently control their scene objects and transient effects. Switching Build off hides completed edits and their colliders while preserving undo. Call `ClearConstruction()` or use Reset All to discard them. Disabling the component releases its meshes and materials.

## Aiming and hand tracking

Feed `InputLandmarks(points, timeSeconds)` from the main thread. Each array contains exactly 21 MediaPipe landmarks in the standard wrist-to-pinky order, with normalized X right, Y down, and signed relative Z. Supply monotonically increasing timestamps in seconds and orient the input coordinates to match the camera presentation, including any front-camera mirror. If the hand disappears, stop feeding. The controller drops tracking after 200 ms and returns to the idle palm or the manual aim ray.

`SetAimRay(Ray)` supplies manual aiming when tracking is inactive. `ClearAimRay()` restores camera-center aiming. The ribbon uses a procedural additive shader with scrolling noise, camera-facing geometry, and a cyan, violet, and white core. The hand has articulated joints, a lagged palm, and interchangeable wand and hammer models through `SetTool(WizardTool)`.

## Construction

Assign an `IWizardSurfaceProvider` to `SurfaceProvider` for tracked real-world planes. The provider returns a world-space `WizardSurfaceHit` with point, normal, and an optional surface transform. For an AR Foundation project, adapt its existing ray or screen-point plane intersection and use the returned pose's position and up direction. Surface colliders on `SurfaceLayers` provide the fallback. `SelectSurface(Ray)` exposes `SelectedSurface` for a contextual UI.

- `ApplySurface(WizardStructure)` places a king-post truss, timber panel, plaster panel, or stone patch at the selected surface. A new patch on the same snapped cell replaces the previous patch. Placement leaves the underlying tracked surface intact and uses a local expanding sparkle wave.
- `PreviewPlacement(WizardPlacement)` shows a ghost of curved stairs, a chair, a table or a wall. Stairs and furniture require a sufficiently upward-facing hit. The ghost follows aim with quarter-meter position snapping and 15-degree floor placement increments. `ConfirmPlacement()` creates the object and emits a burst. `CancelPlacement()` discards the ghost.
- `Undo()` reverts the last placement or surface application. The most recent 24 actions are reversible. Objects follow the supplied surface Transform when present.

## Spells and flash-step

Extend index, middle, and ring with thumb and pinky tucked to summon a ring of outlined basalt boulders over a fracture decal. Pinch thumb to index or middle to grow an orb. Quickly open the pinch or move the hand sharply to launch the orb or an orbiting boulder. A slow pinch release lets the orb dissipate. `Levitate()`, `ToggleCharge()`, and `Launch()` provide manual equivalents. Projectiles sweep against `ProjectileLayers` and emit a fracture, pressure ring, and sparkle burst at contact. Use colliders for physical targets, including tracked planes that should stop projectiles.

`FlashStep(destination)` moves a separate virtual `Avatar` or emits effects at a virtual destination if no safe avatar is assigned. It leaves an origin silhouette, a directional streak and dust wave, and an arrival pressure ring. Keep `TrackedView` enabled for AR or VR. A virtual flat-screen rig can opt into a damped camera whip and a +12-degree field-of-view punch over 150 ms through `AllowUntrackedCameraPunch` after disabling `TrackedView`. The controller skips the camera punch for stereo and orthographic views.

`Impact` reports the point of projectile contact, confirmed construction, surface changes, and flash-step arrival. `ImpactHitStopSeconds` sets the impact pause. `HitStop(seconds)` pauses the component's simulation directly, and `Frozen` exposes its state. Unity time scale and other game objects keep running. `WizardQuality.Mobile` reduces ribbon samples, sparkles, and boulders. `High` adds detail without changing targeting, snapping, or gesture thresholds.
