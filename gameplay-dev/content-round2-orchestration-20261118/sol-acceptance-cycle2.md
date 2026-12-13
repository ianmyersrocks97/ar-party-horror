# Sol independent cycle2 acceptance — ACCEPTED

Recorded 2026-11-19. Actual workspace `D:/AR-Party-Horror`, dirty `master`, base `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no remote. Reviewed interface `horror-content/1` over unchanged `haunt-metric-sandbox/1`. This accepts the bounded development section for parent integration: three new DEV objective slices, six functional T1 classes, thirty stable placement IDs in each of two saved rooms. It does not activate a live service or qualify full haunts or physical-phone AR.

No current blocking finding was reproduced. The three cycle1 return findings are corrected in the current sealed source. Acceptance is based on independent executed boundary probes and current source/test inspection, together with clearly identified historical regression evidence; it is not inferred from Nemotron's verdict or test counts.

## Frozen target and evidence integrity

Read the contract/specification, cycle1 acceptance and its pure/browser results, Grok cycle2 diagnosis and probe dispositions, cycle2 review brief, source manifest/repair diff, Terra's cycle2 report and raw TAP/exit, and Nemotron's preserved response plus parent accounting note. Inspected current runtime, browser app/HTML, routes, catalog, storage, relevant repair/HTTP tests and actual browser journey helpers/assertions.

Independently recalculated all 15 sealed file hashes: 15 matched, 0 changed. Independently reconstructed the protected set from `baseline-manifest.json`: 85 original files plus 13 prior accepted files after excluding the three contract-authorized integration edits, totaling 98; all 98 hashes matched. This verification uses actual baseline hashes, not the cycle2 manifest's protected-count summary. A second 15-file seal comparison after browser/supplemental probes again matched all 15. Detailed expected/actual hashes are in `sol-acceptance-cycle2/pure-results.json`; final seal matches are in `supplemental-results.json`.

No source, dependency, git, seal, old evidence or live-process mutation was performed. Only this report and new artifacts beneath `sol-acceptance-cycle2/` were written. Probes used Node `C:/Program Files/nodejs/node.exe`, existing Playwright `D:/coach-live/node_modules/playwright`, private `port:0` servers and private temporary data. Browser/server resources closed and temporary data were removed in `finally`. The independent browser harness clears its own ephemeral manager between isolated cases to avoid exhausting its intentional 16-run cap; it never touches a live manager.

## C1-01 — corrected: bounded terminal safety at gameplay saturation

Current implementation: `sandbox/content/runtime.cjs:5-9,20,39-41`; authenticated route dispatch remains `routes.cjs:16`.

`pure-probe.cjs` executes 4096 legitimate, successfully accepted commands (two real begin commands plus 4094 contacts); it does not seed or directly enlarge a retry map. It verifies:

- New gameplay is rejected with `Command retry capacity reached`, while matching release and STOP are admitted.
- Stale generation, foreign/disconnected actor, malformed payload and duplicate mismatch still fail; an exact cached gameplay retry does not replace/cancel a newer hold.
- Reusing a gameplay command ID as terminal, or a terminal ID as gameplay, produces `Duplicate command mismatch` while that ID remains cached.
- Terminal storage remains bounded at 64 while gameplay storage stays 4096. After genuine FIFO eviction, replaying the old release with `holdId=old-input,seq=1` leaves the newer `new-input,seq=2` hold alive and its watermark at 2. Matching release then cancels that newer hold at the full gameplay cap.
- Repeated STOP remains STOPPED. A fresh runtime session clears both retry maps.
- Through real HTTP dispatch at a full cache, missing bearer, wrong connection epoch and another participant's token each return 401 and leave RUNNING. Correct credentials return 200 and STOPPED.

`supplemental-probe.cjs` independently constructs real worn Garlic, deployed doorway Garlic, a 60-damage Brick suppression window, and a live hold through runtime APIs. It then executes 4096 legitimate contacts and dispatcher STOP. Observed result: `STOPPED`, empty holds, null worn effect, and exactly `{suppressionUntil:0}` for effects, with deployment and damage-window state removed. Setup uses direct runtime APIs to isolate lifecycle admission; saturation itself uses accepted typed commands.

The intentionally bounded terminal map means sufficiently old terminal IDs can be retried after eviction. This is the diagnosed, accepted policy: gameplay signatures are not evicted, STOP is idempotent, and release requires matching input identity to cancel a hold. The probe exercises the newer-unrelated-hold safety case rather than asserting unlimited terminal-ID retention.

## C1-02 — corrected: visible author preview with pinned return

Current implementation: `app.mjs:10,12,14,23,32`; `index.html:1` provides Scene view / Active run / Author preview.

Independent Chromium `browser-probe.cjs`, successful run2, executes four cases: READY and RUNNING in each saved room. Each uses real UI Apply, explicit Author preview, Save, a completed Reload response, author-room switch, and return to Active run. Assertions read the actual Three mesh transforms via the existing debug observer; they do not inject runtime snapshots or completed objectives.

All four cases verified 30 actual markers, the expected resolved placement plus existing 0.38m mesh lift, the correct full room frame ID in the visible status, no run actor/objective/deployment objects in author view, and correct geometry after switching to the other room. Returning to the run preserved all marker transforms, actor/objective transforms, run URL/identity, pinned revision status and serialized participant/lifecycle state. Six repeated preview/run toggle pairs kept world children bounded at 40 in READY and 42 with two actors RUNNING. In both RUNNING cases STOP survived another preview/run return.

Observed independent moves were A `[1.9,.53,2.25] -> [1.98,.53,2.25]` and B `[1.9,.53,10.25] -> [1.98,.53,10.25]` in READY; later RUNNING sessions pinned saved revision 1 and previewed revision 2 at X 2.06 while the active run retained X 1.98. These different values intentionally demonstrate real saved revision pinning across the independent cases.

The supplemental visual probe also executes the exact diagnosis example in a fresh private room: X offset +0.08 produces actual marker `[2.08,.53,2.25]`, with 348 rendered triangles. `author-preview-actual-stage.png` was visually inspected and shows rendered metric room geometry and item markers. The four other screenshots capture terminal/READY controls after UI scrolling; they are supporting state evidence, not substitutes for this actual stage image or transform assertions.

## C1-03 — corrected: failure continuations respect lifecycle fences

Current implementation: `app.mjs:12,16-17,24,30-32,34-35`.

Independent browser run2 defers load, save, command, join, fresh, contact and resume requests, calls actual `__contentDebug.dispose()`, then releases the deferred failure. All seven cases keep status, feedback, serialized state, sessionStorage credentials, run URL, draft layout, marker/object lists and resource counts unchanged from the disposed observation; world children remain zero. This exercises the shared AbortController abort and late error behavior. Resume specifically preserves the existing stored token after disposal.

Separate deferred HTTP 503 failures prove four superseded operations remain quiet: older author load after a newer load, older save after a newer save, and older command/join after adopting a fresh run. Newer visible results remain identical after the old failures arrive. Current READY damage rejection still visibly reports `Terminal scenario cannot change`; a current failed save visibly reports `Storage temporarily unavailable`.

Fresh is single-flight, so the probe does not invent an independently superseding second fresh operation. Existing current-source test coverage preserves failed/duplicate fresh behavior and deferred successful command/poll guards. This matrix samples meaningful network schedules; it does not claim exhaustive concurrency qualification.

## Original F1–F5 and all fifteen dispositions preserved

These are current source-fit dispositions carried from the corrected cycle1 acceptance. Historical executions are identified rather than recast as new Sol cycle2 runs.

| Disposition | Cycle2 assessment |
|---|---|
| F1 pending begin / held identity | Remains resolved. Input intent, matching IDs/watermarks and final confirmation stay present. Cycle1 Sol real early-release probe and Terra cycle2 retained cancellation matrix are historical executed evidence. |
| F2 H9 canceled cast / completion | Remains resolved. Elapsed Banish time belongs to its hold; current code keeps exactly-once finish. H9 is 2000/1800ms, H7 common interval is 5000ms. |
| F3 worn/deployed Garlic/Salt | Remains resolved. Wearer/owner matching and distinct doorway deployment remain; supplemental saturated STOP freshly clears worn and deployed effects. |
| F4 logical role / anchor topology | Remains resolved. Movement uses logical graph roles; metric placement resolves each room's bindings. Cycle1 rebound probe and retained two-frame tests remain evidence. |
| F5 resource ownership | Original accumulation remains resolved; fresh toggle checks keep 40/42 children bounded and disposal clears objects. C1-03 residual now corrected. |
| Typed commands / dedup / admission / layout root | Exact validation and bounded gameplay map remain. C1-01 terminal saturation residual now corrected with independent cache/auth/replay checks. |
| Live hold expiry / final confirmation | Lease expiry and explicit matching confirmations remain; no timer-only completion accepted by this review. |
| Async run / STOP / fresh / disposal | Epoch/run/actor/revision guards, terminal latch and single-flight fresh remain. C1-03 errors now quiet after disposal/supersession. |
| Manager ownership | Per-server manager, close fencing, 16-run cap and one-hour pruning remain; no backend expansion requested. |
| Authenticated resume / disconnect | Token and connection epoch checks remain. Fresh wrong-epoch HTTP probe fails401; disposed resume preserves credentials. Native background delivery remains unqualified. |
| Pinned configuration / B-only share link | Pinning remains. C1-02 now provides explicit author preview; independent both-room returns preserve run identity/configuration. Existing B-only test remains historical evidence. |
| Actor / objective / item / effect transforms | Actual primitive objects remain in active view and are omitted from preview. Independent RUNNING returns retain two actors and pinned transforms. |
| Six classes / three item UI effects, two rooms | Existing actual UI effect checks and six real cooperative journeys retained in current source and passed Terra cycle2; no obsolete selector-only criticism is reinstated. |
| Provenance / DEV omissions | Source DRAFT/PROPOSED statuses, D209 mixed provenance, and H6/H7/H9 omitted full-haunt systems remain explicit. No new user locks. |
| Atomic candidate Apply / exact layout roots | Validation precedes mutation; exact schema/frame/room checks and atomic separate-room persistence remain. Preview repair does not relax these constraints. |

Scope inspection and supplemental catalog assertions confirm exactly H6-02.light-ritual, H7-01.three-seals, H9-01.name-and-wards; profession source IDs 1/4/5/6/69/70; 30 stable IDs reused across both room documents, ten each D209/D270/D279. This is three objective slices, not three complete original campaigns, and thirty instances per room, not thirty item types or sixty independent IDs.

## Execution accounting and handoff

Fresh Sol executions from repository root:

1. `node gameplay-dev/content-round2-orchestration-20261118/sol-acceptance-cycle2/pure-probe.cjs` — exit0, observations in `pure-results.json`.
2. `node gameplay-dev/content-round2-orchestration-20261118/sol-acceptance-cycle2/browser-probe.cjs` — corrected harness run2 exit0; four preview, seven disposed-failure, four superseded-failure cases plus current-error checks. `browser-results-run2.json`, `browser-run2.log`, `browser-run2.exit`.
3. `node gameplay-dev/content-round2-orchestration-20261118/sol-acceptance-cycle2/supplemental-probe.cjs` — exit0. Saturated all-effects STOP, exact preview/render evidence, scope assertions and final 15-file seal check; `supplemental-results.json`, `supplemental-run.log`, `supplemental.exit`, stage PNG.

The initial browser harness stopped before any case because the server lazily creates `contentManager` on its first API request. This was a probe startup error, corrected with optional access before the first case. Its original `browser-run.log`, `browser.exit` and empty initial results remain preserved. It is not counted as a passing run or a product failure.

Historical frozen Terra cycle2 content gate was inspected directly: 83 passed, 0 failed, exit0, including six real multi-client scenario/room completion journeys. Those helpers actually perform press/hold/release, movement, item use, the relevant failure, STOP during active input, fresh replay and completion. They do not inject completed state. These journeys were not rerun by Sol. Original 87 last passed cycle1; current parent integration is still required. Do not combine this independent diagnostic matrix with the suite counts to invent a new total.

Nemotron's cycle2 PASS remains its real independent source-review verdict. Its requested report is missing and its attempted probe failed imports; its response is not fresh behavioral execution, and its protected-hash claim is replaced here by the explicit independent baseline comparison. Parent's accounting note remains authoritative for that review provenance.

ASTRA ACTION: proceed with final parent integration against this unchanged seal, including the required original 87 regressions and the frozen content gate as assigned. Independent Sol section acceptance is complete. No permission for live restart/public deployment is inferred; automatic activation policy, physical-phone testing and full-haunt qualification remain separate limits.
