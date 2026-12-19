---
visibility: public
title: Roadmap
---
# Roadmap

## Milestone 1 — Native Minotaur & Unified LAN v2 (current)

- [x] Seeded monster brain, complete simulator haunt loop, and browser win/lose/reset and STOP journeys
- [x] Unified Socket.IO LAN server v2: single ALL-STOP + host-only resume, 10-min reconnect, host-drop pause/handover, 2.5 s tracking-loss anti-cheat delay, pose relay, LAN discovery, hardened desktop API
- [x] Markerless RoomPackage v2 schema/validators, `det(R)=+1` OpenCV-to-Unity alignment with portrait parity, CPU structural landmarks, Florence-2/XFeat A4 adapters + license audit, real-room v1-to-v2 migration CLI, and CPU-only relocalization benchmark
- [x] Native Unity URP 14.0.12 client code (markerless spatial v2, Socket.IO Minotaur client, bodycam darkness renderer, REC HUD, ambient audio mixer, `BuildP3` target)
- [ ] Unity 2022.3.62f3 URP asset import, shader compile, and `BuildP3` Android APK build (gated on Genie OS GPU/RAM headroom)
- [ ] Physical two-phone Android/Pixel LAN verification (camera, ARCore tracking, markerless relocalization, portrait/landscape orientation parity, host-drop pause, ALL-STOP/resume)
- [ ] Remaining round-three support creatures and owner decisions on open design defaults

## Milestone 2 — Roster depth

- [x] Content Lab expansion to 210 playable item types (237 instances) and 50 playable professions with Wave 4 abilities, per-viewer redaction, and checkpoints
- [ ] Wire remaining blocked profession tiers and missing producers (physical doors/vents, noise ping, Director Q&A, monster ignore/decoy)
- [ ] Effect text for about 280 unclassified source item IDs

## Milestone 3 — More haunts

- [x] 27 source-grounded finale scenarios playable as Content Lab slices
- [ ] Bring a second haunt onto the full multi-round haunt loop after the Minotaur physical playtest

## Engineering

- [x] Inspection generator
- [ ] Re-record test evidence after Wave 2 integration and publish updated inspection content after owner approval
- [ ] Private source access for authorized reviewers
- [ ] Automatic regeneration on each integration commit
