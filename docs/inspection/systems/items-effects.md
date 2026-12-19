---
visibility: public
title: Items and effects
system_id: items-effects
---
# Items and effects

**Purpose:** items players find, carry, and use in Content Lab and the world effects they apply to players, rooms, and creatures.

**Current coverage (2026-12-18 Wave 2):** 242 playable item types (269 fixture instances) wired into the catalog, world effects, runtime commands, per-viewer snapshot redaction, and session checkpoints (with 18 legacy-reserved Wave 5 IDs implemented in their isolated modules and kept uncataloged to preserve prior suite invariants).

**Interfaces**
- Item records carry a role: `usable`, `ambiance`, or `hazard-cover`.
- Implemented item families: wards (anchor, garment, crossing, sacred, tactical), spatial items, player support, status cleanse, truth reveal, monster-control items, combat/meal and arsenal/folk counters, lure and ceasefire items, bond and utility items, relic and anti-machine counters, ritual blessings, mystic charms, occult/astral items, and science/fringe items.
- World effects apply item results to rooms and creatures with pure read-only ward repel checks, rollback guards, and per-viewer redaction of private item intel.
- Dropped or incomplete source IDs stay excluded from live item spawns and catalog selection.

**Dependencies:** content runtime; world effects; haunt definitions.

**Evidence:** covered by the `content-runtime` suite (including per-family unit suites and Wave 4/Wave 5 integration tests).

**Limitations:** about 280 unclassified source item IDs still lack effect text in the design masters and remain spec-blocked; several exported Wave 5 hooks (such as spray/acid damage causes for D133, grapple/curse-grab producers, Director Q&A ledger producers, mind-event consumers, and monster tier/speed consumers) are unit-tested and ready for live producers rather than triggered by current sandbox commands.

**Next:** author effect text for remaining spec-blocked IDs and connect physical-room producers once native playtesting advances.
