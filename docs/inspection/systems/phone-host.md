---
visibility: public
title: Phone and host
system_id: phone-host
---
# Phone and host

**Purpose:** the native Unity 2022.3.62f3 (URP 14.0.12 + AR Foundation 5.2, optional ARCore depth) phone client, the unified TypeScript Socket.IO LAN host, and the markerless RoomPackage v2 spatial pipeline. The browser runtime remains a separate simulator.

**Track A — Unified LAN host & spatial v2 (built & CPU-verified):**
- Single 4-haunt unified Socket.IO LAN server bridging Minotaur (breather shop/professions), Dracula H6-01 Mirror Banish, The Queen H3-01 Vent Seal, and Talos H10-01 Defuse with host-only LOBBY `POST /api/unified/switch-haunt`, party pose relay, UDP LAN discovery beacon, versioned RoomPackage v2 HTTP routes (`If-Match` ETag concurrency on package PUTs, `expectedRevision` on landmark PUTs, 2 MB JSON cap separate from the 4 KB gameplay frame limit), host-only `POST /api/unified/action`, and Desktop Operator Console v6 (4-haunt LOBBY switcher, pure-DOM 2D SVG live floorplan with Dracula, Queen & Talos overlays, `[WEBBED]` badge, host match controls, breather/economy badges, XSS-safe event feed, ALL-STOP, host-only resume, and RoomPackage v2 inspector/upload).
- Safety and session contract: single ALL-STOP propagating across active host parties and map jobs, strictly host-only resume, 10-minute reconnect TTL with host-drop pause and seat-expiry host handover, and 2.5 s anti-cheat tracking-loss immunity delay.
- Markerless RoomPackage v2 and A4 pipeline: canonical schema with TypeScript and Python validators, proper `det(R)=+1` OpenCV-to-Unity coordinate alignment (with portrait orientation parity), per-player localizer queue, optional-depth tracked scans, CPU structural landmarks, Florence-2/XFeat A4 adapters with commercial license audit, real-room v1-to-v2 migration CLI, and CPU-only relocalization benchmark.

**Track B — Native Unity URP markerless v2 client (code & `build-p3.cmd` committed, build license-gated):**
- Separate native branch adds URP 14.0.12 package configuration, automated `UrpP3AssetSetup` Editor tool, markerless spatial v2 (`RoomPackageV2`, coordinate frame math, SE(3) pose filter, pre-haunt sweep coach, landmark editor), reusable HIVE spatial engine interfaces and pure-C# confidence gate, EditMode NUnit test suites, 4-haunt Socket.IO client (`MinotaurClient` with Minotaur + shop + Dracula + Queen + Talos commands) and LAN discovery, AR world presenter, R1–R3 support creature AR presenter, `BreatherShopController`, `DraculaMirrorArPresenter`, `QueenVentSealArPresenter`, `TalosDefuseArPresenter`, offering/tribute interaction controller with 3 s hold-to-revive, runtime `RoomOcclusionMeshLoader`, QR/manual URL join fallback, depth-only occlusion shader/generator, bodycam darkness render feature/shader and REC HUD, ambient lane audio mixer, P3 bootstrap, `build-p3.cmd` pipeline script, and Android `BuildP3` target.

**Evidence & limitations:** host typecheck, unified LAN tests, portrait/alignment parity tests, and CPU A4 migration/benchmark tests are verified on CPU. Unity 2022.3.62f3 batch execution is gated on local Unity Hub license activation (and Genie OS GPU/RAM headroom). No physical Android/Pixel two-phone LAN or pixel-orientation verification is recorded, and the public APK on mominc.online has not been updated.

**Next:** refresh the Unity Hub license and run `build-p3.cmd` (`UrpP3AssetSetup`, EditMode tests, `BuildP3`), then complete physical two-phone Android/Pixel LAN and orientation verification.
