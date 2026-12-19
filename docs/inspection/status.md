---
visibility: public
title: Status
---
# Status

The [Tests](../tests/) page records each automated result with its tested revision. This page distinguishes what is built and CPU-verified on the 2026-12-19 Wave 10 baseline from what remains environment-, license-, or hardware-gated.

## Current focus

End-to-end markerless LAN 8-haunt and 11-game-type platform (Minotaur, Dracula H6-01 Mirror Banish, The Queen H3-01 Vent Seal, Talos H10-01 Defuse, The Golem H8-01 Fall and Wipe, Drowned Ghost H4-03 Salt, Pour, and Carry, Humming Clown H0-03 Tell and Strike, and Werewolf H6-03 Silver-Stun and Restraint; plus all 11 locked game types B0–B10 and Haunt Math V2) built for location-based phone AR with minimal touchscreen input across every haunt, running on the unified Socket.IO server v2 and the native Unity URP 14.0.12 client. The browser build remains the simulator and test harness.

## Built and CPU-verified (2026-12-19 Wave 10 baseline)

- **8-Haunt & 11-Game-Type Unified Socket.IO LAN server v2 & Desktop Console v8:** live LOBBY haunt and game-type switching (`minotaur` | `dracula` | `queen` | `talos` | `golem` | `drowned` | `clown` | `werewolf`, plus `auto` Haunt Math V2 and all 11 locked game types B0–B10) via host-only `POST /api/unified/switch-haunt`, server-side physical pose-motion extraction on `poseUpdate` (stillness, windowed lateral sidestep, vertical crouch, Clown Humming Throw auto-dodge, tracking-loss pose reset, unified 0.35 m/s Red-Light threshold), per-match CSPRNG Mafia role selection with strict per-viewer privacy redaction (never exposing traitor identity or sabotage node), single ALL-STOP propagating across active host parties and map jobs with strictly host-only resume, Minotaur breather shop (`brick`/`medkit`/`snack`/`shield`), coin economy, 5 starter professions, host-only `POST /api/unified/action`, safe `recentEvents` feed, all 8 full multi-round haunts wired end-to-end, server-side `cancelRevive`, opt-in Round-3 support creatures, 10-minute reconnect TTL, host-drop pause/handover, 2.5 s anti-cheat tracking-loss immunity delay, pose relay, LAN discovery beacon, `If-Match` RoomPackage v2 concurrency, and Desktop Operator Console v8 (8-haunt + 11-game-type switcher, 2D SVG overlays for all haunts & Lava/Gas/Trap/Relic zones, live player state badges, host controls & event feed).
- **Markerless RoomPackage v2 and A4 pipeline:** canonical schema with TypeScript and Python validators, proper `det(R)=+1` OpenCV-to-Unity alignment with portrait orientation parity, per-player localizer queue, optional-depth tracked scans, CPU structural landmarks, Florence-2/XFeat A4 adapters with commercial license audit, real-room v1-to-v2 migration CLI, and CPU-only relocalization benchmark.
- **Content Lab roster & Wave 7 live producers:** 266 playable item types (293 instances, covering 100% of all 286 non-dropped detailed-rule items), 103 selectable professions (+ Faith Leader in its dedicated runtime + CEO kept SPEC_BLOCKED = 100% of all 105 professions), live `damage-cause` spray/acid, `mind-event`, `director-record`, `grapple`, `curse-grab`, and `shop-tx` producers, per-viewer private-intel redaction, checkpoint persistence, and 27 source-grounded finale scenarios.
- **Native Unity Track B client code (separate branch):** URP 14.0.12 package config, automated `UrpP3AssetSetup` Editor tool, markerless spatial v2, reusable HIVE spatial engine interfaces & pure-C# confidence gate, location-first hands-free spatial AR controller (`SpatialArHandsFreeController` — pose stillness, physical sidestep/crouch, IMU slash/poke, camera-gaze proximity auto-dwell, locked Volume UP/DOWN buttons) retrofitted across ALL 8 haunts, universal 11-game-type world-space floor ring & safe-area directive overlay (`GameTypeArOverlayPresenter`), 8-haunt Socket.IO client (`MinotaurClient`), `BreatherShopController`, `OfferingInteractionController` (all-haunt hands-free auto-revive + Minotaur auto-deliver), `DraculaMirrorArPresenter`, `QueenVentSealArPresenter`, `TalosDefuseArPresenter`, `GolemWipeArPresenter`, `DrownedSealArPresenter`, `ClownStrikeArPresenter`, `WerewolfRestraintArPresenter`, LAN discovery, AR world presenter, R1–R3 support creature AR presenter, 3 s hold-to-revive with server cancel, runtime `RoomOcclusionMeshLoader`, QR/manual URL join fallback, depth-only occlusion shader/generator, bodycam darkness render feature/shader and REC HUD, ambient lane audio mixer, EditMode NUnit test suites, P3 bootstrap, `build-p3.cmd` pipeline script, and Android `BuildP3` build entry point.

## Environment-, license-, and hardware-gated (not yet verified)

- **Unity URP import and BuildP3 APK:** Unity 2022.3.62f3 batch execution returned a local license error (no active ULF/token in Unity Hub). Once the owner refreshes the Unity Hub license (with sufficient GPU/RAM headroom), `build-p3.cmd` runs URP setup, EditMode tests, and Android `BuildP3` APK generation in one step.
- **Physical Android/Pixel two-phone verification:** camera permissions, ARCore tracking (optional depth), markerless relocalization drift, portrait/landscape pixel-orientation parity on device, pause/resume, host-drop handover, and two-phone LAN play remain pending on hardware.
- **Remaining content and design items:** round-three support creatures, GPU-backed ML inference, about 280 source item IDs lacking effect text, and provisional design defaults.

## Gates

- CPU, browser, and emulator checks do not satisfy Unity build or physical-phone acceptance.
- No physical Android/Pixel native acceptance is recorded.
- The public APK on mominc.online has not been updated by this work.
