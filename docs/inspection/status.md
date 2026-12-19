---
visibility: public
title: Status
---
# Status

The [Tests](../tests/) page records each automated result with its tested revision. This page distinguishes what is built and CPU-verified on the 2026-12-18 Wave 2 baseline from what remains environment- or hardware-gated.

## Current focus

End-to-end markerless LAN Minotaur haunt running on the unified Socket.IO server v2 and the native Unity URP 14.0.12 client, alongside the expanded Content Lab roster. The browser build remains the simulator and test harness.

## Built and CPU-verified (2026-12-18 Wave 2 baseline)

- **Unified Socket.IO LAN server v2 & Desktop Operator Console:** single ALL-STOP propagating across active host parties and map jobs with strictly host-only resume, 10-minute reconnect TTL, host-drop pause with seat-expiry handover, 2.5 s anti-cheat tracking-loss immunity delay, pose relay, LAN discovery beacon, channel-cancel bookkeeping, `If-Match` ETag optimistic concurrency on RoomPackage v2 PUTs, live round/tribute status, and the desktop Unified Haunt Operator Console UI.
- **Markerless RoomPackage v2 and A4 pipeline:** canonical schema with TypeScript and Python validators, proper `det(R)=+1` OpenCV-to-Unity alignment with portrait orientation parity, per-player localizer queue, optional-depth tracked scans, CPU structural landmarks, Florence-2/XFeat A4 adapters with commercial license audit, real-room v1-to-v2 migration CLI, and CPU-only relocalization benchmark.
- **Content Lab roster:** 242 playable item types (269 instances, including Wave 5 occult/astral and science/fringe slices), 70 playable professions (including Wave 4 and Wave 5 trades/emergency/civic slices with per-viewer private-intel redaction and checkpoint persistence), and 27 source-grounded finale scenarios.
- **Native Unity Track B client code (separate branch):** URP 14.0.12 package config, automated `UrpP3AssetSetup` Editor tool, markerless spatial v2, reusable HIVE spatial engine interfaces & pure-C# confidence gate, Socket.IO Minotaur client and LAN discovery, AR world presenter, offering/tribute interaction controller, QR/manual URL join fallback, depth-only occlusion shader/generator, bodycam darkness render feature/shader and REC HUD, ambient lane audio mixer, EditMode NUnit test suites, P3 bootstrap, and Android `BuildP3` build entry point.

## Environment- and hardware-gated (not yet verified)

- **Unity URP import and BuildP3 APK:** Unity 2022.3.62f3 URP 14.0.12 asset import, shader compilation, and Android `BuildP3` APK generation are gated on Genie OS GPU/RAM headroom.
- **Physical Android/Pixel two-phone verification:** camera permissions, ARCore tracking (optional depth), markerless relocalization drift, portrait/landscape pixel-orientation parity on device, pause/resume, host-drop handover, and two-phone LAN play remain pending on hardware.
- **Remaining content and design items:** round-three support creatures, GPU-backed ML inference, about 280 source item IDs lacking effect text, and provisional design defaults.

## Gates

- CPU, browser, and emulator checks do not satisfy Unity build or physical-phone acceptance.
- No physical Android/Pixel native acceptance is recorded.
- The public APK on mominc.online has not been updated by this work.
