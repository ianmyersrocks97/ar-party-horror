# Round2 cycle2 independent review brief

Target: `D:/AR-Party-Horror`, dirty `master`, base `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no remote. No git mutations, dependency changes, live activation, or protected source edits. Review is read-only except the reviewer's assigned new evidence directory.

Review the final cycle2 seal when the parent dispatches this brief. This document does not assert that the seal or tests already exist. The authoritative scope is `CONTRACT.md` and `SOL-ROUND2-SPEC.md`: three DEV objective slices, six T1 classes, thirty stable instances in each of two rooms.

Current defect basis is `sol-acceptance-cycle1.md` and `grok-diagnosis2/report.md`, with executed probes alongside them. Historical pre-repair F1-F5 claims were repaired in cycle1; do not copy old review2 conclusions. `astra-diagnosis1/diagnosis.md` and `evidence/terra-cycle1/report.md` describe guarantees to preserve.

Review the actual sealed source and `repair-diff.patch`, check file hashes, then inspect executed cycle2 tests. Give exact current file references, concrete failure paths and reproduction evidence for findings. Distinguish an observed failure from an untested concern. Do not infer a verdict from old pass counts.

Required checks:

- At 4096 legitimate accepted gameplay commands, new gameplay stays bounded while authenticated STOP and matching release succeed. Auth, epoch, generation, schema, duplicate mismatch, input identity and bounded retry storage remain enforced. Terminal retries or cache eviction must not permit gameplay replay or cancel a newer unrelated hold. STOP clears holds/effects and stays terminal.
- Active-run rendering stays pinned by default. Explicit author preview shows actual authored Three marker positions in READY and RUNNING sessions, both rooms, after Apply/Save/Reload and author-room changes. Frame labels match the rendered preview. Returning to the run preserves actors, revisions, run identity and STOP state. Preview does not mix another room's run actors/effects into draft geometry; repeated toggles remain bounded.
- Disposed or superseded load/save/command/join/fresh/resume/contact continuations cannot write DOM, state, credentials or resources. Check failure paths as well as successes. Still-current errors remain visible. Preserve current hold cancellation, delayed-response guards and newer-draft behavior.
- Preserve all source-defined timing, class/item effects, authentic multi-client completion journeys and prior protected source. H7 uses a common 5000ms interval; H9 individual Banish uses 2000ms or Locksmith 1800ms. Distinguish test count from protected-file count.

Reviewer returns PASS or CHANGES REQUIRED with scoped findings and limitations. Root then requests independent Sol acceptance, followed by parent integration. No review verdict itself authorizes live activation or claims physical-phone qualification.
