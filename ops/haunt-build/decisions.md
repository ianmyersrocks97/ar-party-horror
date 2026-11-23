# HAUNT build decisions

The current machine-readable source and integration decisions are in [source-decisions-20261122.json](source-decisions-20261122.json). Contract revisions are recorded in [contracts-v2.md](contracts-v2.md) and [queue-acceptance-contract.md](queue-acceptance-contract.md).

Ian cannot switch the runtime. Continue this confirmed branch with exclusive file ownership and serialized root integration. Grok unavailability does not permit fabricated acceptance; evidence gates remain closed. Registry presence never implies playable, source-complete or system-verified content. Named anchors remain positions within a physical room.

## 2026-11-22 Claude takeover decisions

- **Single writer.** GPT scheduler `haunt-full-roster-continuation-20261121` disabled; GPT WIP snapshot `refs/takeover/gpt-wip-20261122` (634fe78).
- **P010 Faith Leader.** Sol retest (02:00 PST) found 4 P1 residuals; GPT applied a further repair at 02:04 (module sha f96906…). At takeover all 73 checks incl. Sol's unchanged residual probes PASS (probes copied + hashed in test_runs/p010-arch-baseline). No rewrite; needs a fresh independent re-review, then a runtime consumer.
- **Registry completeness before bespoke modules.** 55 source professions (165 tiers) were missing from `profession-registry.cjs`. Lanes P-REG-3/4/5 register them from verbatim source with honest per-tier status; `implemented` only where an existing runtime hook consumes the effect and a behavior test proves the number. Missing hooks are named, so later batches build one hook per family (capture, scare, whisper, round charges...) rather than one module per profession.
- Professions 101–105 (Bodycam plan file) were already in the registry; registry now equals manifest 105/315.

## 2026-11-22 Ian: not every "item" is a player item (USER DIRECTION)

Ian said: "not all items are items some are pieces to place around as ambiance and to cover objects that are hazards".
- Item records get a `role`: `usable` (picked up / used, has an effect), `ambiance` (placed on anchors as set dressing; no effect text needed), `hazard-cover` (placed over a real-world hazard in the scanned room so players see and avoid it).
- An `ambiance` or `hazard-cover` record is NOT blocked for missing effect text. It needs a model, a placement rule and anchors instead.
- Safety (proposed, needs Ian's OK): hazard-cover pieces sit on anchors the host marks as hazards in the room package. They always render, ignore darkness/filters, are never moved or hidden by the monster or Director, and stay visible during ALL-STOP.
- Which IDs take which role is NOT in the design files: Horror Assets Full List §5 describes S01–S130 as items "each with a positive and a negative effect", and §6/§7 describe E/COM as "anyone can use". Roles stay `unclassified` until Ian names them; nothing is guessed.
