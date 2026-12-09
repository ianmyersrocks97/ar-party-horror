---
visibility: public
title: Status
---
# Status

The live test results for this revision are on the [Tests](../tests/) page. This page describes the state of the work; it does not repeat test counts.

## Current focus

One haunt playable end to end: **the Minotaur haunt**, from lobby to finale, win or lose, with reset. The owner chose this over continuing the full-roster batches (22 Nov 2026).

## Built

- Minotaur monster brain v1: seeded, deterministic, replayable.
- Full Minotaur haunt loop: lobby, three rounds with breathers, finale, win/lose, reset.
- Rejoin after a dropped phone, a disconnect grace period before a lose, phone-sized controls.
- Content runtime with rooms, items, professions and finales, used by the haunt.

## Not yet done

- Not yet played on real phones. All location input so far is simulated or emulated.
- Some round actions are still simulated (a round-two strike button; calves and support creatures do not yet attack).
- The win/lose overlay has not been exercised in a browser test.
- Several design numbers are still open defaults awaiting the owner (down time, deliveries per round, breather length, disconnect grace).

## Blockers

- Real-phone playtest needs the owner on the local network.
- About 280 item IDs have no effect text in the design masters and wait for the owner or source author.

## Gates

- No system is marked fully verified on a physical device yet.
- The local preview is not a public release.
