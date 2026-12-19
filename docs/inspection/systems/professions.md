---
visibility: public
title: Professions
system_id: professions
---
# Professions

**Purpose:** player classes with tiered passives, active abilities, and progression.

**Current coverage (2026-12-18 Wave 3):** 103 selectable professions in Content Lab (+ Faith Leader `profession-91` in its dedicated authenticated runtime + CEO `profession-61` kept SPEC_BLOCKED pending owner tier-scaling confirmation = 100% of all 105 professions across Waves 4, 5, 6B, and 6C), wired into active runtime abilities, passives, world targeting/tracking/containment guards, per-viewer snapshot redaction, and session checkpoints.

**Interfaces**
- Registry: separates source entries from executable profession definitions and tracks tier status (implemented, partial, blocked, pending a named hook, or spec-blocked).
- Active abilities and hold commands: exposed via ability specs and executed through runtime commands with cadence, cooldown, ward-respecting displacement, and checkpoint persistence.
- Event hooks: producers emit capture, scare, damage, crossing, and reveal events consumed by profession passives, with private reveal events filtered per viewer.

**Dependencies:** content runtime; world effects; event producers.

**Evidence:** covered by the `content-runtime` suite (including Wave 4, Wave 5, Wave 6B, and Wave 6C profession unit and integration tests).

**Limitations:** CEO (`profession-61`) tier scaling remains SPEC_BLOCKED pending owner confirmation, and several exported passive hooks (attack hit-chance, dodge, weak-point, item-sale coins, battery duration, drawer/table search, noise ping persistence, and House Event early warning) await external runtime or physical producers and independent source acceptance.

**Next:** connect remaining physical/world event producers and complete independent acceptance for the expanded roster.
