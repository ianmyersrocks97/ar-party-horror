# Grok 4.7 complete-coverage review — terra-cycle3

Verdict: **PASS**

This accepts the sealed terra-cycle3 source for the original SOL-SPEC RA-01–RA-10 obligations and for both defects in `sol-acceptance-final/report.md`. It does not replace independent Sol acceptance or a fresh root full integration and hash. It does not authorize activation or publication. Corrective cycle 3 of 3 is the source under review. No fourth repair cycle is requested.

The earlier review at `grok-review-terra-cycle3/report.md` remains unchanged: 12468 bytes, SHA256 `a4014bc54ac7ed1ba23cb867727c32a20f14dbd497a470e2d7b69846e507cf2b`. That PASS disclosed that the baseline patch body was not reread, that `client.mjs` and `routes.cjs` were sliced, and that other tests were taken by title. This review supplies the missing complete handwritten-source and complete baseline-patch coverage. Hash equality to that earlier PASS is supporting evidence. It is not the coverage this report relies on.

## Binding

Executed in this sitting, with no directory change:

- cwd: `D:\AR-Party-Horror`
- git root: `D:/AR-Party-Horror`
- branch: `master`
- HEAD: `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`
- `gameplay-dev/room-assets-round3-20261119/CONTRACT.md` line 1: `# Frozen Round3 contract`

`source-manifest.json` records the same HEAD and interface `haunt-room-dressing/1`, sealed `2026-11-20T02:51:12.877853+00:00`.

## Seal

Independent recompute in this sitting, written to `grok-review-terra-cycle3-complete/hash-verify.json`. Live bytes were hashed. Snapshot bytes were hashed. The baseline records SHA256 and does not record protected byte sizes, so the protected comparison is SHA256. Result: passed.

| Check | Result |
| --- | --- |
| Live source = snapshot = `source-manifest.json` | 17/17, zero drift |
| Protected baseline files outside the owned set | 107/107 of 113 baseline files, zero SHA256 drift |
| Pinned inputs | 7/7, zero drift |
| Old snapshot self-check | luna-sealed 15, terra-cycle1 16, root-cycle2 16, each zero snapshot drift |
| Evidence manifest | 86/86 hashes and sizes |
| Sealed `tests/*.tap` unique `ok` lines | 233, zero `not ok`, zero `# SKIP` |
| `root-hash-check.json` | passed, 17/107, recorded `2026-11-20T02:51:13.855049+00:00` (UTF-16; loaded, not trusted as this walk) |
| `root-cycle3-preseal-check.json` | passed, protected 107, inputs 7, freezeMatches 4 |

Bytes that differ from root-cycle2 are only:

| Path | Bytes | SHA256 |
| --- | ---: | --- |
| `sandbox/content/app.mjs` | 22063 | `2b4cdd920b3233d2f10d0b8cb412e6da772738710bd84dda7d95e99b98dbcfe9` |
| `sandbox/content/dressing/client.mjs` | 28374 | `fae8e59c84ddbbf137b45b5eb63e39188a8869fa54a1dd887644e6e4797f2cd3` |
| `sandbox/content/dressing/cycle3.browser.test.cjs` | 13903 | `bccd27f8670832d67989b8f6df5210228ba0dde07e08c7564e3faa738f819df1` |
| `sandbox/content/style.css` | 2678 | `8f19ce1c465cb8ac640024c061666d82767f95f7ed64823fd58fef3c1072295c` |

`cycle3.browser.test.cjs` is new. The other 13 sealed files match root-cycle2, including the generated catalog. Sol's acceptance required the CSS surface for the 390px credit defect; the cycle3 locator authorizes these four files. No protected assertion was changed.

## Generated catalog

`catalog.private.json` was not read as prose. Parsed from the sealed file:

- 1020697 bytes, SHA256 `c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f`
- `schemaVersion` `haunt-local-catalog/1`, `builtAt` `2026-11-19T19:58:12.363Z`
- counts `readyGlb` 646, `requiresConversion` 1, `quarantined` 0; entries 647
- readiness `ready-local` 646, `requires-conversion` 1; format GLB 646, OBJ 1
- source bytes over 100663296: 0
- ready-local source bytes over 33554432: 40
- ready-local `activeBytes` over 100663296: 6
- ready-local `activeBytes` over 536870912: 0
- largest ready source: `sha256:a34454bf5bdbf233c33bf6fde622022bc2d2b13ee841b82585148010231d6e9b`, 67289824 bytes, `activeBytes` 109910688
- all eight `manifest.json` asset ids are present in the catalog

This is the historical technical preflight. It is not a new 646-model visual or phone qualification. Rights remain user-local; commercial clearance is not established.

## Patch coverage

`handwritten-full-diff.patch`: 245110 bytes, 1345 lines, SHA256 `4b990f362a2d16ad4ebb32c26a69392b45551bcda7b342624cf2ec77b5d82ec0`. Sixteen `+++` headers, exactly the handwritten index. Catalog is absent. Read in nontruncated chunks covering lines 1–540, 541–740, 741–940, 941–1140, and 1141–1345. Line 1345 is the closing `]);` of the server static-route list after the `.json` mime and the dressing `client.mjs`, `budget.mjs`, and `manifest.json` routes. No unread range remains.

`cycle3-delta.patch`: 39109 bytes, 112 lines, SHA256 `35c22f8a123d50ac1c27050ca5caad47a57a928a955ee624f718586bc7f3ec3b`. Read complete. Headers are the four files in the delta table. The delta routes Reload through parent `loadRoom`, fences commit on the dressing edit version, keeps the edit epoch stable at the start of an in-flight reload, bumps it on save, and adds the 390px wrap rules plus the new browser test.

`source-diff.patch` includes the generated catalog and was hashed only as a packet file in the seal inventory. It was not used as a substitute for the handwritten patch.

## F1 — 390px Downloads credit

Closed.

`style.css` sets `min-width:0` on `main`, `aside`, `section`, `label`, and `.xz`; `overflow-wrap:anywhere` on `#dressingCredit`; `min-width:0; max-width:100%` on inputs, selects, and buttons; and at `max-width:760px` uses `minmax(0,1fr)`. No overflow hiding was added.

Existing attributable probe `grok-review-terra-cycle3/probe-output.json`, started `2026-11-20T02:58:49.279Z`, viewport 390, real asset `sha256:9b0a91b19e00547383701b4ed0ff7c369f39cc71bdfe91518b248383a6f84a39`. This review read that JSON and did not rerun the probe. Valid and invalid states both record document width 390, panel left 8 / right 382 / width 374, credit left 19 / right 371, `overflow-wrap` `anywhere`, `overflow` `visible`, and `elementFromPoint` hits on Apply, Duplicate, Remove, Review, Save, and Reload. Sol had measured document width 507 and a panel about 498.8px wide on the older seal.

This review looked at the sealed frames, which are byte-identical to `evidence/terra-cycle3/`:

| Frame | Bytes | SHA256 |
| --- | ---: | --- |
| `terra-cycle3/repair-evidence/downloads-valid-390.png` | 39873 | `e274acf2bbcc818f05a1f9a3fe32d98a288739d678fceb51444af4d8184c87df` |
| `terra-cycle3/repair-evidence/downloads-invalid-390.png` | 40759 | `92ae1a8a5cfa42fcda74e1070ea74e1bb779f012e0e3f4dd9ac490954c0b0a1f` |
| `terra-cycle3/repair-evidence/downloads-desktop.png` | 202889 | `57561d29f002104765c47b0878d33e98a2be0c98e52568162ad4d5f3e0533014` |

The 390px frames show the full clay-style SHA wrapped inside the panel, size 0.6 in the valid frame and size 3 with `Invalid size` in the invalid frame, and all six action labels inside the viewport. The desktop full-page frame includes the sticky-header stitch Terra disclosed. That stitch is a capture artifact.

`cycle3.browser.test.cjs` asserts the same document, panel, credit, control-box, and clickability conditions for valid and invalid states, and writes these screenshots. The sealed content TAP records that case among the 146 content checks. This review read the test body and did not rerun it.

## F2 — same-page room advance

Closed.

Reload calls parent `onReload`, which is `loadRoom`. `loadRoom` fetches `/api/room`, calls dressing intake with `defer`, loads the item layout independently, commits room geometry, then awaits the dressing commit. Item-layout failure still commits dressing, reports `Item layout unavailable`, and leaves STOP usable. Save and form edits increment `editEpoch`. A late room success or error is dropped when the epoch no longer matches. `runRoom`, `runLayout`, and `runDressing` are assigned only when a run is created.

The same existing probe, inspected here, records:

- reload message: saved room rev 0, current room rev 1, no data changed
- Author cat position `[1.2000000000000002, 0, 1]`, world min X `1.1224983637815737` against expected min X `1.1224983995443605` (gap under 0.001)
- review message: `Reviewed against room rev 1. All placements are valid. You can save this dressing.`
- PUT 200, saved `roomRevision` 1, dressing revision 2, offsets unchanged
- active run, run dressing, and run catalog unchanged; reconnect unchanged
- after a full page reload, Author geometry agrees with the pre-reload Author geometry

`recovered-author-desktop.png` (206757 bytes, SHA256 `cccbf8c8d08bd2a6cb23c8be9f9de53bb363a5324a621e59e7c6ef56f0d7efa1`) shows Author preview with dressing draft rev 2 and the cat still in the hall. The sealed cycle3 test asserts cat world X against the current hall at 2.2, unchanged offsets, unchanged file bytes until Review/Save, the pinned active run near x 1, obsolete room responses, an edit kept across a held reload, and dressing commit plus STOP when item layout returns 500.

## Header revision

Accepted as disclosed.

While Author review is current, the probe status is:

`READY | minotaur-room-a | room rev 0 | item rev 0 | dressing rev 1 | Author preview minotaur-room-a | dressing draft rev 1 |` plus the 64-character fixture `frameId`.

`app.mjs` `draw()` writes `state.roomRevision` in the leading `room rev` field. That is the pinned run. RA-06 requires that value to stay 0. Active view in the probe is `dressing rev 0 | Active run`. The Author transaction's own text says current room rev 1 on reload and on review. The long `a` run is the frame id.

After the full page reload, the probe records `authorMessageAfterReload`: `8 visual props · minotaur-room-a · saved rev 0 (pinned run)`, while the header says Author preview and dressing draft rev 2. The sealed desktop frame shows that same sentence. `drawStage` fills `#dressingMessage` when the element is empty, so the Active sentence remains when Author is selected. The recovery messages that the transaction itself writes stay on the current Author revision. This retention is outside the cycle3 hunk that changed reload. It does not reopen the stale-room snapshot Sol reproduced, where Author geometry stayed at `[1,0,1]` after a revision-1 save.

## Original RA matrix

Labels are the SOL-SPEC rows. The recovery amendment and the approved Sol/root clarifications apply: 96 MiB is 100663296 source bytes; 512 MiB is 536870912 estimated active bytes; missing sidecar stamps the current room revision and does not write; RA-05 restart is an ephemeral server on the same temp root; RA-06 reconnect is the in-memory run.

| Requirement | Result |
| --- | --- |
| RA-01 Preservation | Executed 17/107/7 and old-seal snapshot checks. Review writes stayed under `grok-review-terra-cycle3-complete/`. Persistent 3222, 61469, and 3223 were not opened. |
| RA-02 Asset truth | Inspected the eight-asset manifest, credits, metric bounds, generator expectations (639 Downloads files, 646 ready-local), and the catalog hash/counts. The existing probe loaded the real Downloads clay-style mesh and the canonical cat. The sealed browser tests render eight meshes in A and B with source-bounds tolerance `1e-9`. No new 646 redraw. |
| RA-03 Useful author journey | Inspected add, scene pick, role, offset, yaw, size, Apply, duplicate, remove, save, reload, B isolation, empty reload, and the 32/33 boundary in `dressing.browser.test.cjs` (full file, 192 lines) and the cycle3 test. F1 and F2 controls were executed by the existing probe and by the sealed gate. This review inspected those artifacts. |
| RA-04 Invalid placement | Inspected `storage.cjs` validate: schema, role, offset, yaw, size, room bounds, fixed geometry, route, anchor, doorway, overlap. Inspected placement-api and browser spatial cases, including hall `[1,0,1]` as room bounds/room on the cat, and the separate hall → hall-fork route case. Executed evidence for invalid size 3 is the existing F1 probe and the sealed 390 invalid frame. |
| RA-05 Persistence/boundaries | Inspected structural author read, strict save, atomic temp rename, stale 409, missing-fixture no-write, A/B independence, and ephemeral restart of both sidecars. Executed stale intake with unchanged bytes, Review, Save 200, unchanged offsets, and page-reload agreement is the existing F2 probe plus sealed `ok` coverage. No durable run store was added. |
| RA-06 Pinned run | Inspected in-memory `runs` Map, frozen dressing and catalog on the run, and `newRun` refusal while a room load is pending. The existing probe executed unchanged active geometry, run dressing, run catalog, and reconnect. Item-failure STOP is the sealed cycle3 case. |
| RA-07 Grounding | Inspected floor normalize, footprint and blob placement, and the 390px rules. The existing probe and the sealed frames show wrapped credit and controls with overflow visible. Cat min Y stays at the floor in the F2 bounds. No phone and no physical AR claim. |
| RA-08 Lifecycle/resources | Inspected scheduler caps: source over 96 MiB rejected, heavy when source bytes exceed 32 MiB and then exclusive, otherwise at most 2, 512 MiB swap before draw, close rejects queued work and lets an active permit drain. Inspected edit-epoch fencing, dispose of listeners and canvas, and shared-geometry disposal once. Sealed browser tests cover late success and failure, coalescing, robot budget, and STOP after a GLB failure. This review did not rerun them. |
| RA-09 Existing behavior | Sealed `tests/results.json` is exit 0 from `2026-11-20T02:42:14.311Z` to `2026-11-20T02:49:24.270Z`: engine 52, scene 14, prior sandbox 21, content 146. Recounted TAP `ok` lines: engine-full 52, scene 14, prior-sandbox 21, content 146. `engine.tap` is the 127-byte trailer `1..52` / pass 52, not a second run. Unique total 233. Focused attempt TAPs are a subset rerun. Protected files are unchanged. This review did not rerun the suite. |
| RA-10 Review package | This report, `hash-verify.json`, the preserved earlier probe and frames, and the sealed TAP, screenshots, and diffs. Executed checks are separated from inspection above. |

Attribution given by the frozen locator, and consistent with the 233 recount: 170 original + 17 Luna-new + 40 Terra-cycle1-new + 6 cycle3-new. Content TAP contains one diagnostic line: `# symlink case skipped by OS: EPERM`. TAP skip count is 0. `catalog-api.test.cjs` emits that diagnostic when symlink creation throws `EPERM`. The junction case is the executed escape check. The symlink subcase remains unexecuted.

`PREPARED.md` still records the historical 182 pass / 5 fail handoff and says acceptance was outstanding. The current gate is `terra-cycle3/tests/results.json`. The historical sentence is not a functional defect and was not rewritten.

## What was read

Requirements and prior reports, this sitting: `GROK-CYCLE3-COVERAGE-RECHECK.md`, `GROK-CYCLE3-REVIEW-CONTRACT.md`, `TERRA-CYCLE3-FROZEN-REVIEW.md`, SOL-SPEC RA-01–RA-10, `sol-acceptance-final/report.md` (19440 bytes, SHA256 `4241f7d484dbc0f484125b70a4a51cc9430e589b8532346ee9eef20d042160ef`), `sol-diagnosis1/report.md` findings D1–D7, ownership, and attribution, `grok-review-root-cycle2/report.md` through its limits, `grok-review-terra-cycle3/report.md` in full, and `terra-cycle3/repair-evidence/report.md` (7290 bytes, SHA256 `f5bf8b9c0d0cb36a9d73c9a21ad331ab045457e6f715e53aa333795c94256233`). CONTRACT, recovery, ownership, and the approved clarifications were read in the pre-compaction sitting of this same review and were not altered.

Handwritten sources, complete across this review: `PREPARED.md`, `app.mjs`, `budget.mjs`, `catalog-api.test.cjs`, `client.mjs`, `cycle3.browser.test.cjs`, `dressing.browser.test.cjs` (source lines 1–192; this sitting re-read lines 1–59, which the pre-compaction sitting had already seen as patch added-lines), `generate-registry.cjs`, `manifest.json`, `placement-api.test.cjs`, `scheduler.test.cjs`, `storage.cjs`, `index.html`, `routes.cjs`, `style.css`, `server.cjs`. The server patch hunk is the mime and static-route addition; the rest of `server.cjs` was read as the sealed source.

`handwritten-full-diff.patch` lines 1–1345 and complete `cycle3-delta.patch`, as chunked above. Generated catalog: schema, counts, and hash only.

## Limits

- Sol acceptance on this exact seal is still required.
- Fresh root full integration and hash on this seal are still required.
- No phone, live activation, publication, full-haunt, B2-20, or new commercial clearance.
- The 646 catalog count stays the historical technical preflight.
- The symlink `EPERM` subcase stays unexecuted. The junction case ran.
- View-switch message retention is the residual described above.
- This review did not rerun the 233 gate or the port-0 probe.
- No source, test, seal, input, prior-report, Git, dependency, asset, or user-data change was made by this review.

Rollback of cycle3, if root later requires it, is the root-cycle2 bytes of `app.mjs`, `client.mjs`, and `style.css`, and removal of the new cycle3 test only. Old seals stay as they are.

The digest of this report is `report.sha256` beside this file, computed after the report bytes were written. The reviewer message states the self-read SHA256 and byte size.
