---
visibility: public
title: Items and effects
system_id: items-effects
---
# Items and effects

**Purpose:** items players find, carry, and use in Content Lab and the world effects they apply to players, rooms, and creatures.

**Current coverage (2026-12-18 Wave 3):** 266 playable item types (293 fixture instances) wired into the catalog, world effects, runtime commands (including live `damage-cause` spray/acid and `mind-event` producers), per-viewer snapshot redaction, and session checkpoints — reaching 100% of all 286 non-dropped detailed-rule source items (20 legacy-reserved IDs stay implemented in their isolated modules and uncataloged to preserve prior suite invariants).

**Interfaces**
- Item records carry a role: `usable`, `ambiance`, or `hazard-cover`.
- Implemented item families: wards (anchor, garment, crossing, sacred, tactical), spatial items, player support, status cleanse, truth reveal, monster-control items, combat/meal and arsenal/folk counters, lure and ceasefire items, bond and utility items, relic and anti-machine counters, ritual blessings, mystic charms, occult/astral items, science/fringe items, and community/everyday items.
- World effects apply item results to rooms and creatures with pure read-only ward repel checks, rollback guards, and per-viewer redaction of private item intel.
- Dropped or incomplete source IDs stay excluded from live item spawns and catalog selection.

**Dependencies:** content runtime; world effects; haunt definitions.

**Evidence:** covered by the `content-runtime` suite (including per-family unit suites and Wave 4, Wave 5, and Wave 6 integration tests).

**Limitations:** about 280 unclassified source item IDs still lack effect text in the design masters and remain spec-blocked; while spray/acid `damage-cause` (D133) and `mind-event` (D151/D232/D125) are now live sandbox commands, other exported Wave 5/Wave 6 hooks (grapple/curse-grab producers, Director Q&A ledger feeds, and monster tier/speed consumers) are unit-tested and ready for native/physical producers.

**Next:** author effect text for remaining spec-blocked IDs and connect physical-room producers once native playtesting advances.
