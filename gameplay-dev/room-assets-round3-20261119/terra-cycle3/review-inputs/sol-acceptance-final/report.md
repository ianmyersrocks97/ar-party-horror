# Independent Sol Round 3 acceptance — root-cycle2

Verdict: **CHANGES REQUIRED**. Two independently reproduced product defects block acceptance: the 390px author panel expands for a Downloads model's long credit/identity, and same-page dressing recovery can save revision-1 dressing while rendering revision-0 room geometry. Grok's PASS remains attributable review evidence; it is not this acceptance.

This is the fresh independent acceptance worker, not the earlier Sol spec/diagnosis worker. No subagents were used. The parent owns the next bounded repair gate; this report does not authorize source writes, activation or publication. Corrective cycles 1 and 2 were already used; the parent has identified the remaining work as cycle 3 of the maximum 3.

## Binding and preservation

First executed tools confirmed actual cwd `D:/AR-Party-Horror`, dirty `master`, HEAD `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no remote. The accepted input to this task is frozen `root-cycle2`, interface `haunt-room-dressing/1`. Persistent scene `:3222`, mapper `:61469`, and alternate `:3223` were not opened or restarted by this worker. Only owned port-0 servers and temporary roots were used.

Independent SHA256 walks, recorded in `hashes-before.json` at 2026-11-20T02:28:18.955Z and `hashes-after.json` at 2026-11-20T02:35:03.051Z, both pass:

- 16 live source files = frozen snapshot = source manifest.
- All 107 protected baseline files match their original hashes.
- All 7 pinned inputs match their frozen hashes.

The evidence includes each path and expected/live/snapshot hashes, rather than only totals. This worker wrote only within `sol-acceptance-final/`. No source, original/new product test, seal, input, asset, dependency, user data, Git, process lock, or persistent-service change was made. Temporary browser/server/data resources were closed and removed in `finally` paths, including failed probe attempts.

## F1 — P2: real imported identity expands the 390px author panel

**Required correction:** keep the entire author panel, credit and all critical controls inside the viewport for a real Downloads model, in valid and invalid states, after its asynchronous credit has populated. Preserve readable wrapped text and full controls; clipping the overflow is not a fix.

Independent repro, executed against the actual HTTP app and Chromium:

1. Open `/sandbox/content?room=minotaur-room-a`, select Author preview.
2. Search `clay-style`, select `sha256:9b0a91b19e00547383701b4ed0ff7c369f39cc71bdfe91518b248383a6f84a39`, displayed as `clay-style+robot+3d+model`.
3. Add asset; set role `corner-a`, offsets X `.9`, Z `.3`, yaw `23` degrees, longest dimension `.6`; Apply and Save.
4. Select that instance so the actual loaded Downloads credit and full SHA identity appear.
5. Use a 390×844 viewport and scroll the actions into view. The same overflow occurs in the valid saved state and after size `3` is rejected.

Measured valid-state and invalid-state document width: **507px for a 390px viewport**. `main` is 390px but its computed single track is 498.797px. `aside` and `#dressingPanel` are each 498.796875px wide, from x=8 to x=506.796875. Their computed minimum width is `auto`. `#dressingCredit` has `overflow-wrap: normal`, `word-break: normal`, and width 476.796875px. Its long SHA identity contributes an unbroken intrinsic width.

Critical bounds in `validMobileA.elements` and `mobileA.elements`:

| Control | Left | Right | Width |
| --- | ---: | ---: | ---: |
| Apply | 19 | 495.796875 | 476.796875 |
| Duplicate | 19 | 254.890625 | 235.890625 |
| Remove | 259.890625 | 495.796875 | 235.90625 |
| Review | 19 | 254.890625 | 235.890625 |
| Save | 259.890625 | 495.796875 | 235.90625 |
| Reload | 19 | 495.796875 | 476.796875 |

Save/Remove centers are still within the viewport, so this is **partial clipping and loss of full labels/control presentation**, not a claim that every button is wholly untappable. The screenshot visibly cuts off the right side. Horizontal scrolling is needed to see the complete panel. The normal eight-fixture B panel fits at 390px, which explains why only fixture-centered captures missed the defect.

Evidence: `valid-panel-390-A.png`, `invalid-panel-390-A.png`, `attempt2/invalid-panel-390-A.png`, and full exact rectangles/computed layout in `probe-output.json`. Attempt2 contains the original failing no-horizontal-overflow assertion and failure log, preserved unchanged. This violates RA-03 narrow-screen author accessibility and RA-07 desktop/390px presentation, with RA-10 evidence coverage implications.

**Bounded source/test mapping:** `sandbox/content/style.css`, and a strengthened NEW `dressing/dressing.browser.test.cjs` case. Inspect the mobile grid's intrinsic minimums and long-credit wrapping. Constrain the actual grid/children and wrap the credit/identity; verify all action rectangles, readable text, document/panel width and real actions after a loaded long Downloads identity. Existing protected tests remain immutable. The parent must explicitly include this CSS surface in cycle-3 ownership because the earlier diagnosis's repair list did not include it.

## F2 — P1: same-page recovery saves against the new room but displays the old room

**Required correction:** dressing reload/review must refresh the Author room snapshot transactionally with the dressing intake. Author geometry, role resolution, metric bounds, diagnostics and the stated current revision must all refer to the current room that the server validates. Keep the existing Active run's original room/dressing/catalog frozen. Preserve saved role-relative offsets; do not rebase them or migrate protected item storage.

This is a real geometry discrepancy, beyond the inaccurate revision sentence. It reproduces with the original eight fixtures alone, independently of F1 or a newly imported model. Clean scoped reproduction: `recovery-repro.cjs`; raw result `recovery-repro-output.json`; raw console `recovery-repro.log`, exit 0. The zero exit proves the repro assertions confirm the defect; it is not a product PASS.

Exact sequence:

1. Open A on room revision 0; select Author; save canonical dressing as revision 1/roomRevision 0.
2. While that page stays open, advance the original room through the actual room store in this worker's temporary root: hall anchor x=2 → 2.2, room revision 0 → 1. This is the other-editor condition, not a product source change.
3. Click **Reload saved dressing**. HTTP `/api/room` reports revision 1. Dressing intake reports `stale:true`, `currentRoomRevision:1`; unchanged sidecar remains revision 1/roomRevision 0 and the read writes no sidecar bytes.
4. Click **Review current room revision**. The browser draft becomes `roomRevision:1`, and the real validate request uses revision 1. Validation succeeds, but the UI says **“Reviewed against room rev 0. All placements are valid. You can save this dressing.”**
5. Click Save. Actual PUT returns **200**, saving dressing revision 2/roomRevision 1 with the **same object offsets**. The Author cat still renders at **[1,0,1]**, world min X **0.9224983697420379**. Current-room resolution is **[1.2000000000000002,0,1]**, conservative min X **1.1224983995443605**. The error is 0.2m.
6. Reload the whole page. The same saved object now renders at **[1.2000000000000002,0,1]**, observed min X **1.1224983637815737**. The small measured/conservative difference is numeric normalization; the earlier 0.2m mismatch is not.

The broader independent probe confirms the same behavior with an additional Downloads placement and confirms the old run metadata remains frozen. Its A current-room transform after an owned server restart is correct, while the same-page pre-restart Author transform is stale. Thus persistence writes valid data; the local room snapshot used for Author rendering is wrong.

Source inspection matches the repro: `client.mjs`'s `dressingReload` calls `loadRoom(room.roomId, room)` with the previously cached `room`. That child function fetches dressing/revalidation but retains this supplied room snapshot. Review assigns the newer revalidation revision to the draft while its message, subsequent revalidation bookkeeping and render transforms continue to use cached `room.revision`/anchors. Merely changing the success sentence will not repair the geometry.

Evidence: `recovery-repro-output.json` records pre-edit room/intake/live data, authoritative current room, stale intake/message/draft/live data, actual validation/PUT payloads, Save status/body, current expected bounds, and post-page-reload meshes. `recovery-repro-stale-author.png` and `review-current-room-stale-geometry.png` capture the page. `probe-output.json` additionally records unchanged old-run metadata, recovered sidecar and post-server-restart transforms.

This violates the recovery amendment's review against the current room and RA-03 actual metric author preview, RA-04 diagnostics/geometry agreement, and RA-05 persistence/recovery meaning. It must not be treated as an optional copy issue.

**Bounded source/test mapping:** `sandbox/content/app.mjs` and `dressing/client.mjs`, plus a NEW browser regression. Reuse/coordinate the existing guarded parent `loadRoom` transaction so a dressing reload obtains the current base room and independently obtains dressing even if the protected item layer fails. Commit only under the current room/load/edit epochs; do not publish obsolete responses or change `runRoom`/`runLayout`/`runDressing`. Preserve unsaved-confirmation/conflict behavior, multi-object repairs and STOP. Test a room edit after the page is already open, click the actual dressing Reload → Review → Save controls, assert current revision text and actual Author transforms/bounds before and after Save, unchanged offsets, and agreement after a full reload. In the same retained run, assert exact original Active geometry/catalog and reconnect remain frozen. Do not change the protected original schemas/storage or add durable run storage.

## Independently executed acceptance

`acceptance-probe.cjs` uses installed Node and `D:/coach-live/node_modules/playwright`, actual app routes and `createSceneServer({port:0,sandboxDataRoot:<owned-temp>})`. It does not install a framework or edit product assertions. Final execution 2026-11-20T02:33:22.453Z–02:33:36.131Z produced **13 completed check groups**, verdict CHANGES REQUIRED, process exit 1 because F1 is confirmed. The finding observations are preserved rather than masked. These groups are not 13 extra product-suite tests.

1. Eight exact A model identities actually load lazily (eight source requests), finite measured source bounds agree with frozen metadata, meshes render, floor error <1mm.
2. Three real browser participants join one run and start the cooperative objective. Eight props, 30 item markers, three actors and objective-role markers have the expected floor blobs.
3. A real Downloads odd-pivot model is added, given role/offset/yaw/size, applied, picked in the scene, duplicated with a unique ID, removed and saved; local-use rights and transform credit are shown.
4. Browser reload restores exact actual A transformed models.
5. Invalid size Apply restores committed geometry; Save refuses the pending invalid candidate and preserves exact saved bytes. The 390px defect is captured separately.
6. Actual HTTP route candidate rejects with reason `route clearance`, blocker `hall → hall-fork`, and full object identity. Unknown keys/path field, arbitrary asset URL, frame mismatch, nonzero vertical offset, invalid yaw, forbidden role and stale revision reject without changing saved bytes.
7. B renders all eight grounded fixtures at distinct arrangements; a meaningful cat position/yaw/size edit saves; dim scene and 390px normal-fixture controls are captured. Returning to A restores exact isolated saved transforms.
8. Original Active A geometry/catalog stays pinned after A/B author edits; a fresh run takes saved A. Actual decorative coin and pouch scene picks issue zero gameplay commands and leave currency/inventory/items/objective state unchanged.
9. Actual browser reload resumes the retained participant/token into the old run and restores exact original models.
10. Stale sidecar intake preserves bytes, explicit Review permits a revision-1 Save, unchanged offsets persist and old-run metadata remains frozen. F2's wrong copy/geometry are recorded.
11. STOP remains actionable after author recovery and reconnect.
12. Closing and restarting only the owned ephemeral server against the same temporary root preserves both sidecars. B's exact browser transforms survive; A resolves correctly against the revised current room after restart, exposing the same-page defect.
13. Explicit disposal clears live models/templates, removes the canvas and leaves no resource ownership in that component.

The separate clean recovery repro completed 2026-11-20T02:34 UTC (exact timestamps in its JSON), exit 0, confirming F2 with only original fixtures.

Earlier own probe attempts are retained in `attempt1/` through `attempt4/`. Attempt1 had a harness selection assumption after Remove (the selection correctly reset to the cat before the Downloads-credit assertion); attempt3 had an unguarded JSON parse before the state had loaded; these are probe-development errors, not product findings. Attempt2 is the genuine overflow assertion failure. Attempt4 timed out waiting for the required revision-1 success text and led to F2, subsequently confirmed with the focused clean reproduction. No product tests or source were changed to get a green result.

## Original RA matrix and attributable evidence

| Original requirement | Independent result and remaining limit |
| --- | --- |
| RA-01 Preservation | Executed before/after 16/107/7 hash walks pass; only owned evidence writes and ephemeral resources. Product source remains frozen. |
| RA-02 Asset truth | Executed all eight meshes in both rooms, exact measured source identities/bounds in A, metric grounding in A/B, Downloads odd-pivot placement and credit. Full catalog technical qualification remains pinned historical evidence, not rerun here. Rights are separate from technical readiness. |
| RA-03 Useful author journey | Executed add/select/role/offset/yaw/size/Apply/duplicate/remove/save/reload, B meaningful edit and A isolation. **Blocked by F1 and F2.** Empty/32 boundary remains attributable final browser test17 evidence, inspected rather than independently rerun. |
| RA-04 Invalid placement | Executed actual browser invalid-size preservation and HTTP route/strict-input cases. F2 exposes geometry/validation disagreement. Broader wall/furniture/doorway/anchor/rotated/overlap coverage is attributable final browser tests18/29/32/33 and prior placement API evidence. Floor/ceiling invariants remain bounded by 2.4m size cap versus >=2.8m ceiling; no invented reachable ceiling case. |
| RA-05 Persistence/boundaries | Executed two sidecars, owned restart, byte preservation, stale revision and same-page recovery. **Blocked by F2** despite valid persisted data. Delayed callbacks, body/method/atomic failures and multi-repair cases remain attributable source/test evidence, not all repeated here. |
| RA-06 Pinned run | Executed three-client run, Author/Active separation, fresh-run metadata, retained participant reconnect, coin/pouch no-command/no-mutation and STOP. Old-run metadata remains frozen during recovery. Final repair must preserve exact Active geometry while refreshing only Author. |
| RA-07 Grounding | Executed A/B prop grounding, item/player/role floor-blob counts/projections, dim B view and screenshots. **390px presentation blocked by F1.** Effect/blob movement/removal and repeated GPU stability remain attributable final tests11/21/38, not independently repeated here. |
| RA-08 Lifecycle/resources | Executed lazy selected/placed loading, redraws/run/room switches and explicit disposal/no canvas/templates. Inspected scheduler/resource ownership code and final40 TAP for held-success/failure, parse gate, coalescing, budget/robot and shared-disposal cases. No new full callback Cartesian-product claim. |
| RA-09 Existing behavior | All 107 protected files remain byte-identical. Inspected prior full227 result (52+14+21+140) and current final dressing browser40/40. Neither is relabeled as an independent full regression on this source. Fresh root complete integration on the final accepted seal remains pending and mandatory. |
| RA-10 Review package | This report, actual independent probes/logs/JSON/screenshots, per-file before/after hashes and explicit limitations are supplied. Existing Grok review/full-diff coverage is separately attributed. This acceptance is blocked by actual findings. |

## Inspection, prior evidence and limits

Read original SOL-SPEC obligations, CONTRACT, RECOVERY-AMENDMENT, TEST-OWNERSHIP, Sol/root review clarifications, frozen cycle2 locator/contract, approved Sol diagnosis sections, source manifest, current handwritten runtime app/client/routes/storage/budget, full manifest and generator, HTML/CSS, relevant browser setup/assertions, current raw40 TAP and prior full227 results. Generated catalog is metadata/hash/count evidence, not a new visual qualification. The recorded original attached orchestration/design material is represented by the frozen spec/contract in this acceptance; no new interpretation of design locks was made.

The full handwritten baseline patch and all test bodies were **not exhaustively re-walked by this acceptance worker** after the executed blocking defects were established. Grok's report separately records that full coverage. This report does not claim to substitute its targeted inspection for a second exhaustive review. Final repaired acceptance must retain the whole original RA matrix and independently close both repros; no limited-source PASS is being issued here.

The inspected current browser run is 40/40, exit0, 2026-11-20T02:08:03.952Z–02:09:38.824Z. It covers the final two message waits and A/B restart transform assertions, but its screens/cases did not catch these two current workflows. Prior full227 on terra-cycle1 remains historical, not current hash qualification. The original engine trailer and body are one52-check run, not a second run. Symlink EPERM remains an internal unexecuted subcase despite TAP skip0. Largest/robot/client concurrency/server stream cases are attributed to existing evidence, not newly executed in this acceptance. Source96MiB, active512MiB and client parse/server stream limits remain independent; no cap, robot eligibility, schema or asset admission change is requested.

No phone, measured physical AR alignment, live activation, publication, commercial clearance for Downloads, full-haunt completion, full B2-20, or new646 redraw is claimed. No original Minotaur/gameplay test assertion may be weakened. No fourth corrective cycle is authorized by this report. Root must finish the approved cycle3 process, obtain the required review/acceptance gates and run fresh full integration/hash before considering section completion; release authority remains separate.

Rollback remains an owned-file operation only: preserve a verified backup, restore the explicitly authorized source paths from the parent-frozen pre-round/cycle snapshot selected by root, and preserve unrelated dirty files, all original room/item data, assets, old seals and evidence. This worker performed no rollback.
