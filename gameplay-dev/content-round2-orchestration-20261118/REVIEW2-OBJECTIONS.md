# Objections to Nemotron round 2 re-review

The review at nemotron-review2/report/probes/review.md states CHANGES REQUIRED but reproduces the historical Sol/Astra pre-repair report. It does not establish that F1-F5 persist in Terra's sealed cycle. Preserve the report as historical reviewer output; do not repair current code merely to satisfy stale citations. A fresh independent review is required, and must remain free to find real current defects.

Observed current-source contradictions (paths below are gameplay-dev/minotaur-scene/sandbox/content):

- **F1:** app.mjs:29 assigns `activeInput=input` before awaiting begin. The continuation returns if that identity is no longer active. app.mjs:28 releases matching holdId/seq. runtime.cjs:18-20 implements input identities/cancel watermark; renew calls tick before refreshing; runtime.cjs:29-31 has explicit confirm. The report's assertion that no input identity or finish handshake exists describes Luna's source.
- **F2:** current H9 accumulation belongs to the current hold, and completion is in confirm at runtime.cjs:31. finish at runtime.cjs:40 guards RUNNING and returns otherwise. The two historical completion branches cited at line27 are not the repaired completion implementation. Assess the current H9 pause/cancel/confirmation regressions, not the saved historical pure-results.json.
- **F3:** runtime.cjs:37 sets `wearer:id`; line38 requires `i.effect.wearer===id&&i.owner===id` for worn-bite protection. The global non-wearer assertion omits the actual repaired predicate.
- **F4:** runtime.cjs:17 now sets `a=old,b=nodeRole` and compares those logical role IDs to graph edges. It no longer compares placement anchor IDs. The report also contradicts its own expected movement result.
- **F5:** app.mjs:10 iterates **all** world.children, removes each and disposes geometry/material before rebuild. app.mjs:34 owns poll/observer/listener/request/renderer disposal. Historical 39-to-57 counts were captured before these edits; they are not a new reproduction.

The report's 14 reviewed hashes and 113 checks are the initial Luna evidence. Current sealed cycle1 has **15** reviewed source files, **70** content plus **87** original checks (**157** total), and **98** protected files unchanged. Parent compared all15 gate-start hashes with final source before sealing. Correct final receipts are evidence/terra-cycle1/*-refrozen.tap and matching .exit; source is terra-cycle1-sealed/source/, manifest and repair-diff.patch. Earlier overlapping run logs are not the final gate.

Do not claim the old diagnostic probes freshly reproduced current bugs unless you ran them against the repaired protocol and saved current outputs/exit status. Old probes can now fail schema validation; that failure alone proves neither repair success nor continued failure. Review actual current source and adapted meaningful tests; independently probe a concrete concern where needed.

Required next review: read current files FIRST (app.mjs, runtime.cjs, routes.cjs, storage.cjs, catalog.cjs and tests), verify the15-file manifest, then the repair report/requirements. Read historical diagnoses only as requirements and regression targets. Give a fresh supported PASS or CHANGES REQUIRED. No source edits, no new repair cycle for these stale assertions, no expansion of scope.
