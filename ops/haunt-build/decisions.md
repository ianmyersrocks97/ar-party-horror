# HAUNT build decisions

The current machine-readable source and integration decisions are in [source-decisions-20261122.json](source-decisions-20261122.json). Contract revisions are recorded in [contracts-v2.md](contracts-v2.md) and [queue-acceptance-contract.md](queue-acceptance-contract.md).

Ian cannot switch the runtime. Continue this confirmed branch with exclusive file ownership and serialized root integration. Grok unavailability does not permit fabricated acceptance; evidence gates remain closed. Registry presence never implies playable, source-complete or system-verified content. Named anchors remain positions within a physical room.

## 2026-11-22 Claude takeover decisions

- **Single writer.** GPT scheduler `haunt-full-roster-continuation-20261121` disabled; GPT WIP snapshot `refs/takeover/gpt-wip-20261122` (634fe78).
- **P010 Faith Leader escalated (3-repair rule).** Author → repair → repair-v2 → Sol retest still CHANGES_REQUESTED (4 P1 families, all from clock callbacks that re-enter and mutate state mid-call). Architecture fix instead of a 4th patch: read the injected clock **once at each entry point**, before capturing any authority, then compute purely; `observe` never moves the native renewal basis (`lastAt` only advances on native renew; gap >=1500ms revokes). Keep Sol's existing probes as the acceptance suite.
- **Registry completeness before bespoke modules.** 55 source professions (165 tiers) were missing from `profession-registry.cjs`. Lanes P-REG-3/4/5 register them from verbatim source with honest per-tier status; `implemented` only where an existing runtime hook consumes the effect and a behavior test proves the number. Missing hooks are named, so later batches build one hook per family (capture, scare, whisper, round charges...) rather than one module per profession.
- Professions 101–105 (Bodycam plan file) were already in the registry; registry now equals manifest 105/315.
