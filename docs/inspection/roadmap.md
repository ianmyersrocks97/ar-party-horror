---
visibility: public
title: Roadmap
---
# Roadmap

## Milestone 1 — Native Minotaur & Unified LAN v2 (current)

- [x] Seeded monster brain, complete simulator haunt loop, and browser win/lose/reset and STOP journeys
- [x] Unified Socket.IO LAN server v2: single ALL-STOP + host-only resume, 10-min reconnect, host-drop pause/handover, 2.5 s tracking-loss anti-cheat delay, pose relay, LAN discovery, hardened desktop API
- [x] Markerless RoomPackage v2 schema/validators, `det(R)=+1` OpenCV-to-Unity alignment with portrait parity, CPU structural landmarks, Florence-2/XFeat A4 adapters + license audit, real-room v1-to-v2 migration CLI, and CPU-only relocalization benchmark
- [x] Native Unity URP 14.0.12 client code (markerless spatial v2, HIVE spatial engine & EditMode tests, AR world presenter, offering interactions, QR fallback, occlusion shader, Socket.IO Minotaur client, bodycam darkness renderer, REC HUD, ambient audio mixer, `build-p3.cmd`, `BuildP3` target)
- [ ] Unity 2022.3.62f3 URP asset import, EditMode tests, shader compile, and `BuildP3` Android APK build (gated on Unity Hub license activation & GPU/RAM headroom)
- [ ] Physical two-phone Android/Pixel LAN verification (camera, ARCore tracking, markerless relocalization, portrait/landscape orientation parity, host-drop pause, ALL-STOP/resume)
- [x] Authoritative opt-in Round-3 support creatures (`r3SupportCreatures`), server `cancelRevive` hold-cancel, Minotaur breather shop/coins/professions, host-only Desktop match controls & 2D SVG live room map, and Track B `RoomOcclusionMeshLoader` + `SupportCreatureArPresenter` + `BreatherShopController`
- [ ] Owner decisions on open design defaults (attack/down/breather/drift thresholds and enabling R3 support creatures by default)

## Milestone 2 — Roster depth

- [x] Content Lab expansion to 266 playable item types (293 instances; 100% of all 286 non-dropped detailed-rule items) and 103 selectable professions (+ Faith Leader separate + CEO SPEC_BLOCKED = 100% of all 105 professions) with Wave 7 live producers (`damage-cause` spray/acid, `mind-event`, `director-record`, `grapple`, `curse-grab`, `shop-tx`), per-viewer redaction, and checkpoints
- [ ] Owner lock on CEO tier scaling and connect remaining physical-room producers (doors/vents, noise ping persistence, device sensors)
- [ ] Effect text for about 280 unclassified source item IDs

## Milestone 3 — More haunts

- [x] 27 source-grounded finale scenarios playable as Content Lab slices
- [x] Second full multi-round authoritative haunt (`dracula-haunt.js`, H6-01 Mirror Banish) wired end-to-end across Unified LAN host (`switch-haunt`), Desktop Console v4 2D SVG overlay, and Track B Unity `DraculaMirrorArPresenter`
- [x] Third full multi-round authoritative haunt (`queen-haunt.js`, H3-01 The Queen: Vent Seal) wired end-to-end across Unified LAN host (`switch-haunt`), Desktop Console v5 2D SVG overlay, and Track B Unity `QueenVentSealArPresenter`
- [x] Fourth full multi-round authoritative haunt (`talos-haunt.js`, H10-01 Talos Defuse) wired end-to-end across Unified LAN host (`switch-haunt`), Desktop Console v6 2D SVG overlay, and Track B Unity `TalosDefuseArPresenter`
- [x] Fifth & sixth full multi-round authoritative haunts (`golem-haunt.js` H8-01 Fall and Wipe; `drowned-haunt.js` H4-03 Salt, Pour, and Carry) plus all 11 locked game types (`B0`–`B10`) & Haunt Math V2 (`game-types.js`) wired end-to-end across Unified LAN host, Desktop Console v7, and Track B Unity hands-free spatial AR (`SpatialArHandsFreeController`, `GameTypeArOverlayPresenter`, `GolemWipeArPresenter`, `DrownedSealArPresenter`)
- [x] Seventh & eighth full multi-round authoritative haunts (`clown-haunt.js` H0-03 Tell and Strike; `werewolf-haunt.js` H6-03 Silver-Stun and Restraint) wired end-to-end across 8-haunt Unified LAN host, Desktop Console v8, and Track B Unity (`ClownStrikeArPresenter`, `WerewolfRestraintArPresenter`), plus hands-free spatial AR retrofitted across Minotaur, Dracula, The Queen, and Talos
- [x] Ninth & tenth full multi-round authoritative haunts (`cerberus-haunt.js` H5-03 Gate Passage & True-Name Mirror Banish; `fairy-haunt.js` H9-02 Sidhe Fairy Queen Circle Vote & Dual-Node Ward/Banish) wired end-to-end across 10-haunt Unified LAN host, Desktop Console v9, and Track B Unity (`CerberusGateArPresenter`, `FairyVoteArPresenter`, plus `MinotaurArWorldPresenter` non-Minotaur visual polish keeping shared revive beacons across all 10 haunts)
- [x] Eleventh & twelfth full multi-round authoritative haunts (`demon-haunt.js` H5-01 Demon Lord Loophole & Banish with private per-round whisper bargain; `troll-haunt.js` H9-03 Jotunn Troll Pay the Toll with ordered 3-part riddle, stone/bless-stone, Sigil Circuit and Ward-held crossing) wired across 12-haunt Unified LAN host, Desktop Console v10, and Track B Unity (`DemonBanishArPresenter`, `TrollTollArPresenter`); Troll engine committed c16e167, riddle move a90dd0c, Demon engine 670bab0, host lane bdbe297, Track B committed a1bbac9
- [ ] Physical playtest tuning and additional source-locked multi-round haunts once owner locks remaining design clauses

## Engineering

- [x] Inspection generator
- [ ] Re-record test evidence for Wave 12 (`minotaur-core` and `content-runtime`) locally
- [ ] Publish updated inspection content to mominc.online after owner approval
- [ ] Private source access for authorized reviewers
- [ ] Automatic regeneration on each integration commit
