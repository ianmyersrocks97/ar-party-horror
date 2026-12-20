---
visibility: public
title: Content runtime
system_id: content-runtime
---
# Content runtime

The scene lab is a browser environment for testing layouts, items, professions and finale objectives. Its HTTP sessions and saves are separate from the [16 LAN campaigns](haunts-finales.md).

## Catalog and interactions

- The lab has 27 finale scenarios, 266 playable item types, 293 placed instances per room and 103 selectable professions. The dedicated Faith Leader flow runs separately. CEO remains unavailable pending a rules decision.
- The searchable roster distinguishes playable entries, unimplemented rules, missing rules and dropped or superseded entries. Results show up to 50 entries per page. Playable class badges identify the implemented tiers. Expanding a rules card does not select it.
- The simulator supplies damage causes, mental effects, recorded observations, grabs and shop transactions for testing. Read-only checks of world effects leave the run unchanged. A simulated event does not establish that a device sensor can produce it.

## Run startup and recovery

The interface publishes readiness only after loading the model, committing the active run and resuming a saved participant when needed. Replay can replace a pending join. Late joins and polls from an earlier run cannot replace current state. A failed replacement restores the previous run, and Join can retry an initial load failure.

The server issues a new connection generation on resume and rejects requests from older connections. An idle disconnect cancels the player’s active hold. Each viewer receives a filtered snapshot that excludes other players’ private item and profession information.

## Persistence and checks

Room edits use revision checks. Reading an older supported layout can append defaults in memory without overwriting the saved room. Session checkpoints preserve item, profession, encounter and campaign state. Restore validates participants, enemies and item references before accepting a save.

Content checks cover roster consistency, startup races, reconnects, effects, redaction and saved state. Browser checks separately exercise controls and narrow layouts. The persistent preview can still serve older content until explicitly restarted. Neither kind of check establishes physical phone acceptance.
