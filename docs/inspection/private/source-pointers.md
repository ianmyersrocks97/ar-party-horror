---
visibility: internal
title: Source pointers (private)
---
# Source pointers (private)

Paths are relative to the host repository except in the native phone section. Keep this index in the private bundle. Use the host’s lobby registry to establish support. An engine file alone does not establish LAN availability.

## Source pointers

**Haunt runtime and LAN finales**

- Start with `host/src/unified-haunt.ts` for `HAUNT_SCENARIOS`, command validation, session expiry, lobby replacement and pose handling. Compare the selection and telemetry in `host/src/unified-panel.mjs`.
- See `gameplay-dev/minotaur/haunt.js`, `engine.js`, `brain.js`, `game-types.js` and the direct `server.js`. The original loop also has `ops/haunt-build/minotaur-full-haunt-spec.md`, `Start Minotaur Haunt.cmd` and `gameplay-dev/minotaur/haunt-safety-a2.test.js`.
- Wave 13 uses `gameplay-dev/minotaur/haunt-kit.js` with `guardian-haunt.js`, `flood-haunt.js`, `brute-haunt.js` and `sage-haunt.js`. Check sibling engine tests for clock ordering, filtered public views, expired holds, save recovery and solo or group play.
- Review `gameplay-dev/minotaur/legacy-seat-expiry.js`, `legacy-expiry.test.js` and `legacy-channels.test.js` alongside the individual encounter files. Cerberus, Fairy, Demon and Troll have encounter-specific cleanup.

**Phone and host**

- **LAN and room package** `shared/room-package-v2.schema.json`, `host/src/unified-haunt.ts`, `host/src/room-package-v2.ts`, `host/src/spatial-node-resolver.ts`, `host/src/lan-discovery.ts`, `host/src/location-alignment.ts`, `host/src/location-routes.ts`, `host/src/room-localizer.ts`, `host/src/server.ts`, `host/src/socket.ts`, `host/test/unified-lan-server.test.mjs`, `host/test/room-package-v2.test.mjs`, `host/test/coordinate-alignment.test.mjs`.
- Use `host/test/unified-wave13.test.mjs`, `unified-flood-campaign.test.mjs`, `unified-sage-campaign.test.mjs`, `unified-wave15.test.mjs` (with `support/wave15-room.mjs`), `unified-wave15b.test.mjs` (with `support/wave15b-room.mjs`), `unified-wave15c.test.mjs` (with `support/wave15c-room.mjs`), `unified-wave15d.test.mjs` (with `support/wave15d-room.mjs`) and `support/wave13-room.mjs` for live socket campaigns.
- Review `host/test/unified-empty-lobby.test.mjs`, `unified-legacy-promotion.test.mjs`, `unified-troll-expiry.test.mjs`, `unified-legacy-channels.test.mjs`, `unified-hit-authority.test.mjs`, `unified-vote-timing.test.mjs`, `desktop-unified-ui.test.mjs`, `unified-console.browser.test.mjs` and `unified-console-phone.browser.test.mjs` (both built on `support/unified-console.mjs`).
- The compiled phone replay is in `tools/haunt-phone-contract/run.ps1` and `tools/haunt-phone-contract/Wire.cs`.
- **Reconstruction and CPU benchmarks** `reconstruction/room_package_v2.py`, `reconstruction/coordinate_frames.py`, `reconstruction/room_landmarks.py`, `reconstruction/room_objects.py`, `reconstruction/localize_room.py`, `reconstruction/tracked_scan.py`, `reconstruction/migrate_room_package_v2.py`, `reconstruction/benchmark_a4_cpu.py`, `reconstruction/test_a4_real_room_cpu.py`, `reconstruction/test_room_landmarks_and_a4.py`, `gameplay-dev/reconstruction-overseer-20261117/license-audit.json`.

**Scene lab and operations**

- **Content runtime** `gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs`, `routes.cjs`, `catalog.cjs`, `campaign-lifecycle.cjs`, `tribute-rounds.cjs`, `session-checkpoints.cjs`, `storage.cjs`, `wave4-integration.test.cjs`, `roster-http.test.cjs`, `campaign-definitions.json`.
- Compare `gameplay-dev/minotaur-scene/sandbox/content/app.mjs`, `startup-race.test.cjs`, `roster-controls.browser.test.cjs`, `wave6-integration.test.cjs` and `live-producers.cjs`. Shared browser loading is in `gameplay-dev/test-playwright.cjs`.
- **Professions** `gameplay-dev/minotaur-scene/sandbox/content/professions.cjs`, `profession-registry.cjs`, `profession-actions.cjs`, `profession-action-runtime.cjs`, `profession-event-hooks.cjs`, `tier-runtime.cjs`, `progression.cjs`, `profession-wave4.cjs`, `profession-wave4.json`, `profession-wave4.test.cjs`, per-profession `profession-*.cjs`.
- **Items and effects** `gameplay-dev/minotaur-scene/sandbox/content/item-effects.cjs`, `world-effects.cjs`, `world-runtime.cjs`, `ward-items.cjs`, `spatial-items.cjs`, `player-support-items.cjs`, `status-cleanse-items.cjs`, `truth-reveal-items.cjs`, `garment-ward-*.cjs`, `crossing-ward-*.cjs`, `monster-control-items.cjs`, `combat-and-meal-items.cjs`, `tactical-ward-items.cjs`, `arsenal-items.cjs`, `lure-ceasefire-items.cjs`, `bond-utility-items.cjs`, `sacred-ward-items.cjs`, `relic-counter-items.cjs`, `folk-arsenal-items.cjs`, `ritual-blessing-items.cjs`, `mystic-charm-items.cjs`.
- **Lab finales** `gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.cjs`, `haunt-finales.cjs`, `haunt-finales-wave2.cjs`, `flood-rise-warning-runtime.cjs`, `extra-haunts.cjs`, `robot-haunts.cjs`, `web-haunts.cjs`, `catalog.cjs`, `ops/haunt-build/catalog_manifest.json`.
- **Build operations** `ops/haunt-build/continuation.json`, `ops/haunt-build/campaign.py`, `ops/haunt-build/progress.md`, `ops/haunt-build/CURRENT_STATE.md`, `tools/haunt-dev.cjs`, `tools/haunt-regression.cjs`, `tools/inspection/`.

## Native phone in the sibling Unity working tree

- Use the dedicated URP project for current work. The older phone copy in the host repository is a separate baseline. Historical P2 evidence is in the host repository’s `docs/build/HAUNT_CHECKPOINT.md`.
- Check `phone/Packages/manifest.json`, `phone/Assets/XR/Settings/ARCoreSettings.asset`, `phone/Assets/Editor/UrpP3AssetSetup.cs`, `phone/Assets/Editor/HorrorApkBuild.cs` and `build-p3.cmd` for editor setup and the Android build.
- Under `phone/Assets/Scripts/`, inspect `Network/MinotaurClient.cs`, `Network/LanBeaconDiscovery.cs`, `Runtime/HauntP3Bootstrap.cs`, `Runtime/RoomLocationTracker.cs` and `Runtime/RoomLocationPoseSource.cs` for session and room changes.
- Under `phone/Assets/Scripts/Gameplay/` start with `HostRoundControls.cs`, `P3JoinFallbackController.cs`, `HauntArHudBands.cs`, `GuardianWakesArPresenter.cs`, `FloodArPresenter.cs`, `BruteArPresenter.cs` and `SageArPresenter.cs`.
- Under `phone/Assets/Tests/EditMode/Editor/` compare `Wave13RoutingTests.cs`, `Wave13AlignmentTests.cs`, `Wave13SharedHudTests.cs`, presenter tests, `ResumeReconnectTests.cs`, `JoinedRoomPairTests.cs`, `RoomExchangeTests.cs` and `TrackingResumeTests.cs`.
- Spatial and presentation references include `phone/Assets/Scripts/Spatial/` with `RoomPackageV2.cs`, `CoordinateFrameMath.cs`, `Se3PoseFilter.cs`, `PreHauntSweepCoach.cs` and `LandmarkEditorController.cs`. See also `phone/Assets/Scripts/Rendering/BodycamDarknessFeature.cs`, `phone/Assets/Scripts/Rendering/Core/BodycamDarknessSettings.cs`, `phone/Assets/Shaders/BodycamDarkness.shader`, `phone/Assets/Scripts/Audio/AmbientLaneMixer.cs` and `phone/Assets/Scripts/UI/RecHudOverlay.cs`.
