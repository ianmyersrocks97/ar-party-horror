---
visibility: public
title: Professions
system_id: professions
---
# Professions

**Purpose:** player classes with tiered passives, active abilities, and progression.

**Current coverage (2026-12-18 Wave 2):** 70 playable professions in Content Lab, including 12 Wave 4 professions and 20 Wave 5 trades/emergency/civic professions wired into active runtime abilities, passives, per-viewer snapshot redaction, and session checkpoints. Incomplete source classes remain excluded from live selection.

**Interfaces**
- Registry: separates source entries from executable profession definitions and tracks tier status (implemented, partial, blocked, pending a named hook, or spec-blocked).
- Active abilities and hold commands: exposed via ability specs and executed through runtime commands with cadence, cooldown, ward-respecting displacement, and checkpoint persistence.
- Event hooks: producers emit capture, scare, damage, crossing, and reveal events consumed by profession passives, with private reveal events filtered per viewer.

**Dependencies:** content runtime; world effects; event producers.

**Evidence:** covered by the `content-runtime` suite (including Wave 4 and Wave 5 profession unit and integration tests).

**Limitations:** remaining unimplemented professions and several Wave 5 passive hooks (attack hit-chance, dodge, weak-point, item-sale coins, battery duration, drawer/table search, noise ping persistence, House Event early warning) still wait on external runtime or physical producers and independent source acceptance.

**Next:** connect remaining physical/world event producers and complete independent acceptance for the expanded roster.
