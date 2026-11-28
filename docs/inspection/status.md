---
visibility: public
title: Status
---
# Status

The [Tests](../tests/) page records each automated result with its tested revision. This page describes the current implementation and hardware gate.

## Current focus

One Minotaur haunt playable end to end in the native Unity product. The browser build is its simulator and test harness. The next gate is native P2 on a physical phone.

## Built

- Seeded Minotaur brain and complete simulated haunt loop, from lobby through win/lose and reset.
- Rejoin, disconnect grace, creature attacks and validated strike commands.
- Browser win/lose/reset and STOP journeys.
- Socket.IO bridge to the existing authoritative Minotaur server.
- Recovered native project and Android P2 diagnostics APK.

## Not yet done

- Physical camera, tracking, drift, pause/resume and host-connection verification.
- Native Minotaur gameplay adapter and graph-to-room mapping.
- Round-three support creatures and several provisional design values.
- Remaining full-roster items and profession hooks.

## Gates

- Browser-device and emulator results are not native Phase 0/1 acceptance.
- No physical native acceptance is recorded.
- The public release has not been updated by this work.
