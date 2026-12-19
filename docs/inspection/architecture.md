---
visibility: public
title: Architecture
---
# Architecture

HAUNT is built in layers. The game rules are plain JavaScript modules that run under Node with no wall clock and no unseeded randomness, so every session can be checkpointed and replayed. A unified TypeScript Socket.IO LAN host exposes those rules, room packages, and pose relay to phones over a local network, paired with a CPU-capable markerless spatial pipeline and a native Unity URP client.

## System map

| System | Role | Packet |
|---|---|---|
| Haunt runtime | Minotaur engine, monster brain, haunt loop, hold/deliver protocol, safety, rejoin | [haunt-runtime](../ai/systems/haunt-runtime.md) |
| Content runtime | Rooms, sessions, checkpoints, per-viewer redaction, rounds and campaign lifecycle | [content-runtime](../ai/systems/content-runtime.md) |
| Professions | 50 playable classes and tiers: registry, Wave 4 abilities, event hooks, progression | [professions](../ai/systems/professions.md) |
| Items and effects | 210 playable item types (237 instances), roles, wards, counters, world effects | [items-effects](../ai/systems/items-effects.md) |
| Haunts and finales | Minotaur full loop plus 27 source-grounded Content Lab finale scenarios | [haunts-finales](../ai/systems/haunts-finales.md) |
| Phone and host | Unified Socket.IO LAN host v2, RoomPackage v2 / A4 pipeline, native Unity URP client | [phone-host](../ai/systems/phone-host.md) |
| Build operations | Work queue, regression runner, dev doctor, this inspection portal | [build-ops](../ai/systems/build-ops.md) |

## Interfaces

- **Phone ↔ host (unified LAN v2):** a single Socket.IO LAN server hosts the authoritative Minotaur match, party pose relay, UDP LAN discovery beacon, and versioned RoomPackage v2 HTTP endpoints (with `ETag` / `expectedRevision` checks and a 2 MB package parser separate from the 4 KB gameplay frame cap). Commands carry identity and stop generation; strict schemas reject unknown fields.
- **Spatial & alignment (markerless v2):** canonical RoomPackage v2 schema with TypeScript and Python validators, proper `det(R)=+1` OpenCV-to-Unity coordinate alignment (with portrait orientation parity), per-player localization queue, CPU structural landmarks, and real-room v1-to-v2 migration.
- **Hold actions & safety:** held actions open a server channel with lease, heartbeat, and cancel bookkeeping. Single ALL-STOP latches the match and propagates across active host parties and map jobs; resume is strictly host-only against the current stop generation. Host disconnect pauses the play clock until host return or 10-minute seat expiry handover; tracking loss blocks outgoing actions immediately and delays damage immunity by 2.5 s (anti-cheat).
- **Checkpoints & redaction:** session state is deterministic plain JSON saved and restored through the content runtime; per-viewer snapshots strip private item and profession intel from other players.

## Dependencies

- Node.js and TypeScript (`express`, `socket.io`, `ws`, `zod`) for rules, unified LAN host, and tests.
- Python (NumPy, SciPy, OpenCV, trimesh) for CPU RoomPackage v2 migration, structural landmarks, relocalization benchmark, build-queue tooling, and this inspection generator.
- Unity 2022.3.62f3 with URP 14.0.12 and AR Foundation 5.2 (optional depth) for the native phone client.
- Playwright for browser and emulated-phone simulator tests.
