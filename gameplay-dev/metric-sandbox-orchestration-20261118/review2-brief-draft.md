# Nemotron re-review brief — Terra cycle 1 sealed

Submission: terra-cycle1-sealed/source-manifest.json hashes 16 files with ZERO changes to 85 protected original files. source-diff.patch is whole section vs pre-Luna baseline; repair-diff.patch is Terra vs frozen Luna. Source snapshot under terra-cycle1-sealed/source; live matching source under gameplay-dev/minotaur-scene. Evidence under terra-cycle1-sealed/evidence: all-sandbox-final.tap 21/21, scene.tap 14/14, engine-full.tap 52/52; total 87. Resolution matrix and screenshots included. Code is frozen. Native Terra expanded tests to cover previous matrix gaps; use final matrix. User approved separate Astra temporary diagnosis after Grok HTTP402; separate agent report is astra-diagnosis-worker1/diagnosis.md. Corrective cycle1, max3. No review PASS or Sol acceptance exists yet.

Review only the repaired metric sandbox against CONTRACT.md and astra-diagnosis-worker1/diagnosis.md. Independent verdict must be based on source, actual changes and exact test logs. No source edits, live-process restarts, package installs or public deployment. Ephemeral verification servers and temporary data are authorized.

Prior review corrections are documented in astra-triage1.md and the separate Astra diagnosis: two full R1 cycles across both arrangements were actually tested; X/Z clearance expansion is correct; carriedBy is the correct engine field; separate discard control and pairwise anchor spacing are not frozen requirements. Do not repeat those false blockers. Review actual mesh membership and mapped coordinates, not canvas presence alone. Do not substitute source inspection for executed test evidence.

D1: walls/furniture render with debug overlays off and saved-layout format remains compatible.
D2: all logical-node coordinates and authoring use placement bindings and elevation correctly.
D3: toggles/edits/reloads/layout changes preserve dynamic meshes without stale refs or resource accumulation; LOS clears.
D4: exact mappings and finite geometry validation reject malformed inputs with structured diagnostics; rejected saves preserve data.
D5: late/out-of-order/session/disposal responses cannot regress UI or STOP, overwrite newer edits, or recreate disposed resources.
D6: pending+ready session limit holds during concurrent creation; every created backend closes and cannot register after shutdown.

Retain original two-client gameplay and scene regression coverage. Review should give PASS, CHANGES REQUIRED or BLOCKED, exact real source locations, reproduction, severity and minimal required corrections. If a check was not run, say unverified; do not invent a runtime blocker when isolated tests are allowed. Limit scope to this additive section.

Deliver review to nemotron-review2/review.md; report actual verdict and concrete source-backed findings. Parent will verify it then request Sol acceptance if PASS. Existing title filename is retained for provenance; this is now the submitted brief.
