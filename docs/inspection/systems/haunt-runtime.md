---
visibility: public
title: Haunt runtime
system_id: haunt-runtime
---
# Haunt runtime (Minotaur)

**Purpose:** run complete authoritative multi-round haunts — Minotaur (with breather shop, coins & starter professions), Dracula H6-01 Mirror Banish (`dracula-haunt.js`), The Queen H3-01 Vent Seal (`queen-haunt.js`), and Talos H10-01 Defuse (`talos-haunt.js`) — exposed through the multi-haunt unified Socket.IO LAN server v2 (for native Unity phones) and the browser simulator.

**Interfaces**
- Commands from phones: join, rejoin (10-minute TTL with per-seat secret), begin, start, move, pickup, deliver (hold), holdAck, finishDelivery, cancel (with channel bookkeeping), sidestep, hitMinotaur, strike, revive, cancelRevive, pickThread, layThread, selectProfession, shopBuy, useItem, skipBreather, Dracula commands (`pickupItem`, `dropItem`, `placeGarlic`, `finishGarlic`, `applyHolyWater`, `beginCrucifixHold`, `finishCrucifixHold`, `hitDracula`), Queen commands (`beginSeal`, `finishSeal`, `thawTouch`, `cancelThaw`, `cutWeb`, `hitQueen`), Talos commands (`hitTalos`, `strikeAnkle`, `useEmp`, `beginDefuse`, `finishDefuse`), trackingState (`tracking`/`limited`/`lost`), allStop, and resume (host-only). Commands carry identity and the current stop generation; strict schemas reject unknown fields.
- Snapshots to phones: scenarioId, phase, round, nodes, offerings/items, creatures/enemies, wards/mirror/seals/thaws/boss, revives, breather timer, shop catalog, player coins/professions/loadout/webbed, host pause state, tracking immunity state, and the phone's own channel progress.
- Safety & pause rules: single ALL-STOP latches the haunt and propagates across active host parties and map jobs; resume requires the active host and current stop generation. Host disconnect freezes the play clock (`hostPaused`) until host reconnect or seat-expiry handover (including during breathers). Tracking loss blocks outgoing actions immediately and delays damage immunity by 2.5 s (anti-cheat).
- Spatial bindings: graph node positions update dynamically from RoomPackage v2 bindings (up to 11 Minotaur nodes: 7 playable and 4 forbidden with >= 1.0 m radius).
- Brain: pure function of state and runtime clock (`advanceTo(ms)`), seeded RNG. No wall clock, no unseeded randomness.
- Haunt loop phases: LOBBY, PREP, R1, BREATHER_1, R2, BREATHER_2, R3, DEBRIEF, COMPLETE, FAILED, STOPPED.

**Dependencies:** unified LAN host (`express`, `socket.io`, `zod`), content runtime (campaign lifecycle, tribute rounds, checkpoints), `ws`.

**Evidence:** Minotaur core and safety A2 suites (engine, brain, haunt, hold/cancel protocol, 10-minute rejoin, host-drop pause/handover, tracking-loss anti-cheat delay, transport) are covered under `minotaur-core` in `TEST_RESULTS.json`. Browser safety checks run separately via Playwright.

**Limitations:** see KNOWN_ISSUES 1–5. Physical two-phone Android/Pixel play and round-three support creatures remain pending.

**Next:** Unity `BuildP3` and physical two-phone Android/Pixel verification ([NEXT_WORK_ITEM](../NEXT_WORK_ITEM.md)).
