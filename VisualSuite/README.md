# Spellcraft for Haunt

This optional Unity package adds construction, hand-driven spells, impact frames and flash-step, mesh clouds, torn paper and structural ASCII. Each effect has a separate switch. Flash-step and impact can be enabled independently.

## Install the package

1. In Package Manager, choose **Install package from tarball** and select the supplied `.tgz`. For local development choose **Install package from disk** and select `VisualSuite/package.json`.
2. On a copy of the project's Universal Renderer Data asset, use **Add Renderer Feature** and choose **Visual Effects Feature** from Haunt. Use that renderer on the intended URP base game camera. Keep the project's XR background and depth occlusion features in place. Enable the pipeline depth texture.
3. For a tracked Haunt camera, use the [AR Foundation binding](Integrations/ARFoundation/README.md). For an ordinary scene, add `VisualEffects` to the camera and `WizardActions` and `SpellcraftControls` to a host object. Assign the view, avatar and the two control references. Provide a `DestinationResolver` that accepts only valid landings. The sample in `VisualLab` shows a desktop first-person rig.
4. Open **Spellcraft** or press **F7**. **Actions** contains the tools. **Looks** switches each module, quality, palette and type projection. See the [controls](Runtime/Controls/Controls.md) and [actions](Runtime/Actions/README.md).

There is no startup hook into Haunt. Installing the package alone leaves existing scenes untouched. The renderer feature ignores Scene view, overlay cameras and cameras without active settings. Switch off the binding or dispose of the optional session to release its objects.

## Runtime contract

- `WizardActions.InputLandmarks` takes 21 normalized points and a monotonic timestamp in seconds. The optional [Homuler adapter](Integrations/MediaPipe/README.md) accepts plugin callbacks in milliseconds. Its plugin binaries, camera provider and task model belong to the host project.
- A held index, middle and ring sign raises an orbit of boulders. Pinch the index or middle fingertip to the thumb. Extend rapidly to launch a boulder or the glowing orb. The controls also work without a camera. A lost tracking sample expires the tracked pose.
- Surface changes are local overlays. Grid spacing is 0.25 m for objects and 0.5 m for finish patches. Build off hides placed pieces and their colliders. Build on restores them. Undo retains 24 edits. Reset All clears this session and restores the captured settings. Disabling the action component also releases its generated meshes.
- Send heavy hits and parries to `VisualEffects.TriggerImpact(worldPoint)`. Bind the simulation to `IsFrozen` for the two to four rendered frames, or use `WizardActions.HitStop(seconds)` for the action rig. The controller leaves global time scale alone. The local 12° camera kick is opt-in for untracked perspective views. Tracked cameras never receive a transform or projection override.
- The render pass uses Unity 6 Render Graph or the Unity 2022.3 URP 14 execution path. Cloud banks have three mesh profiles, packed vertex thickness and occlusion, forward scattering, a depth fade and a downsampled light-shaft mask. Low, Medium and High use quarter, third and half resolution cloud buffers. `VisualCloud` can anchor a bank to an existing object.
- `DepthBands` selects five to eight paper layers. Automatic selects five, six or eight with quality. `PaperDepthRange` is in scene units. The 2–5 pixel torn rim and directional shadow use depth and normal discontinuities. `SetPalette(cream, light, mid, dark, ink)` replaces the five colors without relighting. The AR binding restricts paper to visible virtual geometry. Impact is an optional full-screen flash and clouds are an optional virtual overlay.

## Semantic type

The two engines use the same 300-row catalog and 8 by 12 bitmap atlas. Material and object names are matched against canonical names and aliases, longest phrase first. A `SemanticSurface` can set `CatalogNumber` or per-slot `MaterialNumbers` in the range 1–300. Zero selects automatic matching. `PreserveTexture` forces an exclusion. Assigned maps, renderer texture overrides, transparent draws and the Haunt depth-only occluder are skipped. Refresh immediately after a material change with `InvalidateAsciiRenderers()`. The fallback rescan runs at half-second intervals while the pass is active.

The local ID is (catalog number − 1) modulo 200. The second bank contains entries 201–300. An 8-bit lossless data target stores local ID plus one, bank and octahedral normal. A cleared red channel means no glyph. World coordinates come from sample depth and the inverse view-projection matrix. Pattern phase, normal and curvature select a glyph. Scene lighting colors the strokes. **Type grid** fixes the text to the pixel grid. **Wrap type** projects the bitmap along the material plane. Both use the same semantic data. The cloud mask receives entry 89.

**Looks → Mix** sets the percentage of cells that use a material’s own glyphs. At 0% every tagged surface uses its original Symbols family. At 100% every tagged surface uses its dedicated pattern. Between those values a stable surface coordinate chooses one alphabet per cell. This keeps individual strokes crisp in both projections. Set `VisualEffects.StructuralMix` to a fraction between 0 and 1 for finer control.

The web Symbols renderer and this package share all 300 assignments, six alphabets, 16 pattern rules and the bitmap atlas. The generated catalog also carries the four outline strokes for each family. Unmatched Unity draws and real-world camera pixels stay outside the type effect.

## Compatibility and checks

The companion village targets Unity 6000.6.8f1 with URP 17.6.0. The optional plugin also targets the separate Haunt baseline on Unity 2022.3.62f3, URP 14.0.12 and AR Foundation 5.2.0. AR Foundation and MediaPipe compile in separate, version-gated assemblies. A project that references the binding from its own assembly definition should add `Haunt.VisualSuite` and `Haunt.VisualSuite.ARFoundation` to that definition. Add `online.mominc.haunt.visual-suite` to the lab manifest's `testables` list to run the package Edit Mode tests.

The shared catalog is generated by `client/tools/build-materials.py` in the web branch. The font license travels with [the catalog](Third%20Party%20Notices.md).
