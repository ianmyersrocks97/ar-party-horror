# Sol section-vision verification — PASS

Recorded 2026-11-18. Section: metric room authoring and existing B2-09 Minotaur R1_LEARN portability. Contract: haunt-metric-sandbox/1. Corrective cycles: 1 of maximum 3. This is section acceptance for Astra integration, not a claim of activation, physical AR qualification or full-haunt completion.

## Provenance and role gates

Repository D:/AR-Party-Horror; baseline dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76; no remote established. The auditable delivery is terra-cycle1-sealed/source-manifest.json plus source/, source-diff.patch, repair-diff.patch and evidence/. There is no new implementation commit claimed. Sol independently recalculated the 16 manifest file hashes: 16 matched, zero differences after review. The manifest records 85 protected files and zero protected changes; Astra independently verified those protected hashes as well. Do not mistake the baseline commit for a commit containing this section.

Read CONTRACT.md with Ian's amendments: Nemotron is reviewer; during Grok's HTTP402 availability gap, a separate Astra diagnostic agent was explicitly authorized. astra-diagnosis-worker1/diagnosis.md is that separate diagnosis; Terra cycle1 implements D1-D6; nemotron-review2/review.md returns PASS. Sol now independently accepts section fit. Stale original-role wording elsewhere in the contract is superseded by its dated user amendments. No Grok diagnosis or verdict is claimed. No automatic fourth repair cycle, payment or availability retry is authorized here.

## Independent checks and section fit

Sol read the actual contract, authored layouts, browser/server resolver paths, lifecycle guards, storage, session ownership and original gameplay integration; read the original and corrective test sources and sealed TAP evidence; inspected desktop and 390px screenshot artifacts. The useful result is tangible: the existing scene links to /sandbox; the sandbox visibly supplies a room, named role selection, finite XYZ editing, Apply, Save, Reload and arrangement selection, while the unchanged authoritative gameplay controls remain available in an iframe.

The two layouts share engine/graph/round behavior and differ in graph placement and furniture arrangement. Both contain authored 12m floor geometry, 2.8m walls with doorway gaps, furniture, separate collision/occlusion lists, and scale references. Runtime placement uses the role-to-anchor map, including nonidentity binding and elevation. Saved data has dedicated storage, immutable frame metadata, optimistic revisions and atomic publication. Geometry queries/validation remain debug and placement checks; no invented creature behavior or new full-haunt rules were introduced.

Sol independently executed, against the reviewed current source, from gameplay-dev/minotaur-scene:

```
C:/Program Files/nodejs/node.exe --test --test-reporter=tap --test-concurrency=1 sandbox/contract.test.cjs sandbox/storage.test.cjs sandbox/portability.test.cjs
```

Result: exit 0, 8 passed, zero failures/skips/cancellations/todos. Raw output sol-contract-tests.tap.

```
C:/Program Files/nodejs/node.exe --test --test-reporter=tap --test-concurrency=1 --test-name-pattern="actual meshes follow rebound elevated roles across rebuild and save" sandbox/terra-cycle1.test.cjs
```

Result: exit 0, 1 passed, zero failures/skips/cancellations/todos. Raw output sol-browser-tests.tap. This independently exercised real Chromium/Three.js, elevated rebound placement, actual attached player/creature/offering meshes, repeated rebuilds, author edits, Save and Reload on an ephemeral server with private temporary data. It did not use or restart live processes. Sol's 9 checks are overlapping independent verification, not 9 additional unique tests to add to the 87 total.

## Requirements matrix

| ID | Result | Actual implementation and evidence |
|---|---|---|
| MS-01 | PASS | Existing Three.js bridge, original engine/controls and reconstruction/phone boundaries preserved. Contract/cjs layouts declare meters, axes, frame, origin, matrix convention and null roomToARWorld. 16 reviewed source hashes match; protected files unchanged. |
| MS-02 | PASS | Authored room geometry with doorway gaps and furniture; independent visual/collision/occlusion arrays; reference cube/2m markers; names, graph routes, forbidden roles, collision/occlusion and LOS overlays; simulated pose and authoritative state. Corrective Chromium tests inspect actual meshes and XYZ positions in both layouts. |
| MS-03 | PASS | Browser and server resolve named roles; nonidentity rebound/elevation regression in both layouts; original graph and engine unchanged. Existing browser.test.cjs performs actual two-client R1 delivery journeys in B then A. |
| MS-04 | PASS | Structured missing/invalid mapping errors, finite query checks, rejected-save preservation, STOP latch, session-generation guards, single-flight fresh creation and disposal. Original engine/scene tests plus sandbox/terra-cycle1.test.cjs delayed-response and rebuild regressions. |
| MS-05 | PASS for section gate | Separate approved Astra diagnosis, Terra cycle1, Nemotron PASS, sealed diff/hash/evidence package and this independent Sol acceptance. Astra integration and local activation remain subsequent gates. |
| B2-09-R1 | PASS within frozen slice | Same 2-delivery R1_LEARN, real held 3-second channel, uninterrupted same-node witness, creature graph rules and terminal STOP. Engine/fixture/controls unchanged; original 52-check suite and two-layout browser journey provide evidence. No full-haunt win claimed. |
| AUTHOR-01 | PASS | Role XYZ Apply/Save/Reload works through actual HTTP/Chromium; dedicated JSON data root, revision conflict feedback and invalid-save preservation; source and independent Sol browser verification support this directly. |

## Corrected evidence attribution

Sealed evidence reports 87 unique passing checks: engine-full.tap 52, scene.tap 14, all-sandbox-final.tap 21; each suite has zero failures, cancellations, skips or todos and corresponding exit 0. These are executed Terra evidence read by Sol, not a claim that Sol reran all 87. Astra must run integration separately.

- The 52 original gameplay checks cover engine/transport/hold/browser gameplay rules. Sandbox HTTP mapping errors, actual rebuilt meshes, delayed poll/layout/save/init responses, fresh-session generation and sandbox disposal regressions belong to sandbox/terra-cycle1.test.cjs and the 21-check sandbox suite, not the engine suite.
- The 14 original scene checks cover the original bridge and original Three.js scene; they are behavioral regression evidence. Historical prepared-hash mismatch behavior in the old qualify.cjs remains intentionally preserved. Do not label that old hash-qualified runner PASS after authorized routing edits.
- Nemotron's contract.cjs:284/300 and similar ranges do not exist in these compact files; those citations are clerical errors. This acceptance relies on actual function/source/test inspection, not those ranges.
- The session cap is eight pending-plus-ready sessions. Twelve simultaneous creation attempts admit eight slots and reject four with 503; they cannot produce twelve 201 responses plus four 503 responses. The deterministic regression also forces readiness failure/shutdown to verify cleanup, so do not describe every admitted request there as eventually successful.
- D6's pre-repair pending-backend registration after shutdown was a real lifecycle defect demonstrated with controlled scheduling. Controlled scheduling describes the evidence method, not a reason to dismiss the defect. The corrected ownership/cap/close behavior and regression now satisfy this section; full real-socket stress testing is not claimed.
- Screenshots support visual inspection and 390px responsive layout, not physical touch or phone AR qualification. The mobile artifact was captured before connected gameplay; the full R1 journey runs at desktop viewport. The original scene has its own separate 390px rendering checks.

## Limitations and prerequisites for integration

This is a local development sandbox. Movement is discrete authoritative node movement; collision queries validate placements/routes, not a physical-character controller. LOS is a debug probe, not new detection behavior. Geometry is authored primitive geometry and is fixed per layout; UI authors named placements, not arbitrary walls/furniture or new haunt logic. The scope is existing R1_LEARN development pacing, not the unresolved full ten-offering/thread/R2/R3/combat/economy design.

roomToARWorld remains null and tracking simulated. No real-world dimensions, relocalization, GPS, phone alignment, two-phone STOP latency, native touch or device performance is proven. On 390px the panel is stacked above the scene and some labels/room edges are cropped; orbiting provides inspection, but this is not a mobile gameplay usability qualification. Authoring saves are local and layout-wide; concurrent editing uses revision conflict feedback. Fresh sessions retain old sessions until creation-time one-hour expiry or shutdown, with an eight-session cap; exhaustion returns explicit failure while keeping the usable session. Client controls use loopback URLs, so this delivery is for the PC, not a phone-accessible LAN application.

Astra must verify the reviewed source hashes again, execute its required 87-check integration against that exact source, preserve baseline/dirty work and saved sandbox data, and verify original scene/mapper/house paths before activation. Existing local targets are scene :3222, mapper :61469/map and separate house :3000; Sol did not restart them and does not claim /sandbox is live at :3222. Activate only the identified scene process through a controlled restart after integration; do not restart mapper/house or alter original sessions without need. Verify actual navigation, Save/Reload and original scene health on the activated URL before saying live.

Rollback: preserve sandbox/data first; restore only the reviewed bounded server.cjs/index.html/PREPARED.md changes from orchestration baseline and remove or disable the new sandbox route/assets using the recorded diff. Do not reset/clean the dirty repository, rewrite the old hash baseline, or remove mapping/phone/assets work. If source changes after this acceptance, reassess affected tests/review before promotion.

ASTRA ACTION REQUEST: integrate this sealed section after mandatory integration tests; then activate the local scene and verify the real URL. No additional implementation defect requiring a return to Terra was found in Sol's section-vision check.
