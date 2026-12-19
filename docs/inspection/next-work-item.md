---
visibility: public
title: Next work item
---
# Next work item

**Gate 1 (Environment-gated):** run Unity 2022.3.62f3 URP 14.0.12 asset import, shader compilation, and `BuildP3` Android APK generation on the native URP branch once Genie OS GPU/RAM headroom permits.

**Gate 2 (Hardware-gated):** run a physical two-phone Android/Pixel LAN verification against the unified Socket.IO LAN server v2 and record results against the `BuildP3` APK identity.

**Physical checklist:** camera deny/retry/allow; ARCore tracking (optional depth) and frame timing; markerless RoomPackage v2 pre-haunt sweep and relocalization drift; portrait and landscape pixel-orientation alignment parity; pose relay and node resolution; 10-minute reconnect and host-drop pause/handover; 2.5 s tracking-loss anti-cheat delay; single ALL-STOP and strictly host-only resume; session reset.

**Done when:** the `BuildP3` APK compiles cleanly and those physical two-phone Android/Pixel results are recorded against its build identity. CPU, browser, and emulator checks cannot satisfy either gate.

**Parallel CPU-safe work:** finish Wave 2 hardening across unified LAN, A4 migration/benchmark, and Content Lab suites, then re-record automated test evidence for the integrated revision.

**Constraints:** keep single ALL-STOP latched with strictly host-only resume, preserve the authoritative server, seeded determinism, and `det(R)=+1` coordinate alignment, retain the item roles `usable`, `ambiance`, and `hazard-cover`, and do not update the public APK on mominc.online without owner approval.
