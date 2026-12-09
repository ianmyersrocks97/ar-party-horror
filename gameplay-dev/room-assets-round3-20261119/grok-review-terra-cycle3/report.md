# Grok 4.7 review — terra-cycle3

Verdict: **PASS**

This accepts the sealed terra-cycle3 source for the original RA-01–RA-10 obligations and for both defects in `sol-acceptance-final/report.md`. It does not replace independent Sol acceptance or a fresh root full integration and hash. It does not authorize activation or publication. Corrective cycle 3 of 3 is the source under review. No fourth repair cycle is requested.

Binding, executed first with no directory change: cwd `D:\AR-Party-Horror`, git root `D:/AR-Party-Horror`, branch `master`, HEAD `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`. `CONTRACT.md` line 1 is `# Frozen Round3 contract`. Proof was queued to [Haunt — round 2 repair continuation](t3-thread://v2/50b34497-15f3-472e-bf5c-62b0014ba111/mcp:launch:2755c00d8ddf3d73ad4daaa412d47b64ccac27a0560293ed31fbb517eab1b455).

Historical verdicts stay in force for their own seals. `grok-review-root-cycle2/report.md` is a PASS of root-cycle2 and is not final acceptance. `sol-acceptance-final/report.md` is CHANGES REQUIRED on that older seal. Terra cites that Sol report as SHA256 `4241f7d484dbc0f484125b70a4a51cc9430e589b8532346ee9eef20d042160ef`. Terra's cycle3 report is 7290 bytes, SHA256 `f5bf8b9c0d0cb36a9d73c9a21ad331ab045457e6f715e53aa333795c94256233`, matching the frozen locator.

## Seal

Independent walk in `hash-verify.json` at the time recorded there. Passed.

| Check | Result |
| --- | --- |
| Live source = snapshot = `source-manifest.json` | 17/17, zero drift |
| Protected baseline files outside the owned set | 107/107, zero drift |
| Pinned inputs | 7/7, zero drift |
| Old snapshot self-check | luna-sealed 15, terra-cycle1 16, root-cycle2 16, each zero snapshot drift |
| Evidence manifest | 86/86 hashes and sizes |
| Root `root-hash-check.json` | passed, 17/107/7, UTF-16 file |
| `root-cycle3-preseal-check.json` | passed |

Bytes that differ from root-cycle2 are only:

| Path | Bytes | SHA256 |
| --- | ---: | --- |
| `sandbox/content/app.mjs` | 22063 | `2b4cdd920b3233d2f10d0b8cb412e6da772738710bd84dda7d95e99b98dbcfe9` |
| `sandbox/content/dressing/client.mjs` | 28374 | `fae8e59c84ddbbf137b45b5eb63e39188a8869fa54a1dd887644e6e4797f2cd3` |
| `sandbox/content/dressing/cycle3.browser.test.cjs` | 13903 | `bccd27f8670832d67989b8f6df5210228ba0dde07e08c7564e3faa738f819df1` |
| `sandbox/content/style.css` | 2678 | `8f19ce1c465cb8ac640024c061666d82767f95f7ed64823fd58fef3c1072295c` |

The other 12 sealed handwritten files match root-cycle2. `catalog.private.json` is generated: 1020697 bytes, SHA256 `c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f`. Schema `haunt-local-catalog/1`. Counts: readyGlb 646, requiresConversion 1, quarantined 0. Top keys `builtAt`, `counts`, `entries`, `input`, `schemaVersion`. That hash is the catalog review. It is not a new 646-model visual qualification.

`handwritten-full-diff.patch` is 245110 bytes, SHA256 `4b990f362a2d16ad4ebb32c26a69392b45551bcda7b342624cf2ec77b5d82ec0`. Its 16 file headers are exactly the handwritten review index. Catalog is absent from that patch. `cycle3-delta.patch` is 39109 bytes, SHA256 `35c22f8a123d50ac1c27050ca5caad47a57a928a955ee624f718586bc7f3ec3b`, and its four headers are the four files above. The complete cycle3 delta was read. The baseline patch was inventoried file by file; its pre-cycle3 hunks are the bytes still identical to the root-cycle2 seal.

## F1 — 390px Downloads credit

Closed.

`style.css` sets `min-width:0` on `main`, `aside`, `section`, `label`, and `.xz`; `overflow-wrap:anywhere` on `#dressingCredit`; `min-width:0; max-width:100%` on inputs, selects, and buttons; and at `max-width:760px` replaces the grid with `minmax(0,1fr)`. No overflow hiding was added. The earlier `1fr` mobile rule remains in the file and is overridden by this later rule.

Independent port-0 Chromium probe, viewport 390×844, real asset `sha256:9b0a91b19e00547383701b4ed0ff7c369f39cc71bdfe91518b248383a6f84a39`, GLB response held until the credit text contained that id. Valid size 0.6 and rejected size 3:

- `documentElement.scrollWidth` 390. Sol measured 507.
- `#dressingPanel` left 8, right 382, width 374. Sol measured about 498.8.
- `#dressingCredit` left 19, right 371, height about 123, `overflow-wrap` `anywhere`, `overflow` `visible`, full SHA present.
- Apply, Duplicate, Remove, Review, Save, and Reload each lie inside 0–390 and `elementFromPoint` at the control center hits that control.
- Invalid size leaves the same bounds and shows `Invalid size`.

Raw rectangles: `probe-output.json`. Frames: `probe-f1-valid-390.png`, `probe-f1-invalid-390.png`. Sealed writer frames `repair-evidence/downloads-valid-390.png` and `downloads-invalid-390.png` show the same wrapped SHA and the six labels inside the viewport. The sealed content TAP records `ok 39 - long Downloads identity wraps at 390px and every author action remains clickable`.

## F2 — same-page room advance

Closed.

Reload calls the parent `loadRoom`, which fetches `/api/room` and passes that room into dressing intake. Commit is fenced on load epoch and dressing edit epoch. Save and form edits increment the edit epoch, so a late reload cannot replace a newer edit. `runRoom`, `runLayout`, and `runDressing` are still assigned only in `newRun`.

Independent probe on a private port-0 server and a temporary root, original eight fixtures, hall anchor x moved from 2 to 2.2 after the page was open:

- Reload message: `Saved dressing needs review: saved room rev 0, current room rev 1. 1 placement diagnostic(s); no data was changed.` Sidecar bytes unchanged.
- Author cat position before Save: `[1.2000000000000002, 0, 1]`. World min X `1.1224983637815737` against storage bounds min X `1.1224983995443605`. The gap is under 0.001 and matches the numeric normalization Sol already described.
- Review message: `Reviewed against room rev 1. All placements are valid. You can save this dressing.`
- PUT status 200. Saved `roomRevision` 1, dressing `revision` 2. Offsets unchanged.
- Active run cat stays at x 1. Run dressing and dressing catalog deep-equal the pre-edit run. Reconnect of the same run restores that active geometry.
- After a full page reload, Author geometry deep-equals the pre-reload Author geometry.

Sealed content TAP `ok 38` is the same journey. `ok 40`–`ok 42` fence obsolete success and error room responses and an edit during a held reload. `ok 43` commits Author dressing when item intake fails and leaves STOP enabled. Those four were inspected in the sealed test and TAP, and were not re-executed here.

## Header revision

Accepted as disclosed.

While Author review is current, the measured status is:

`READY | minotaur-room-a | room rev 0 | item rev 0 | dressing rev 1 | Author preview minotaur-room-a | dressing draft rev 1 |` plus the room `frameId`.

The leading `room rev` is `state.roomRevision` of the pinned run. RA-06 requires that value to stay 0. Active view confirms it: `dressing rev 0 | Active run`. The author room revision is stated by the reload and review messages, which say current room rev 1. The long `a` suffix is the fixture frame id, 64 a's, from `${room.frameId}`. It is not clipped credit text. The desktop full-page writer shot can also stitch the sticky header; that artifact is not a second viewport.

Residual, not a failed requirement: after the full page reload, the default Active view writes `8 visual props · minotaur-room-a · saved rev 0 (pinned run)`. `drawStage` fills `#dressingMessage` only when that element is empty, so selecting Author leaves the sentence in place. At that moment the header says Author preview and dressing draft rev 2, and the cat is at the current-room position. The recovery transaction's own messages stay correct. This retention predates the cycle3 hunk that changed reload. It does not reopen the stale-room snapshot.

## Original RA matrix

| Requirement | Result |
| --- | --- |
| RA-01 Preservation | Executed 17/107/7 and old-seal snapshot checks. Review writes stayed under `grok-review-terra-cycle3/`. Probe server was port 0 and its temp root was removed. Persistent 3222, 61469, and 3223 were not opened. |
| RA-02 Asset truth | Inspected the eight-asset manifest, credits, metric bounds, and catalog hash/counts. Probe loaded the real Downloads clay-style mesh before measuring its credit, and the canonical cat in F2. No new 646 redraw. |
| RA-03 Useful author journey | Executed F2 Reload, Review, Save and F1 long-credit Apply plus invalid size at 390, with control hit tests. Add, duplicate, remove, and save clicks are `ok 39` in the sealed content TAP. Empty and 32-object cases remain the existing browser tests, inspected by title, not rerun. |
| RA-04 Invalid placement | Inspected `storage.cjs` validate: schema, role, offset, yaw, size, room bounds, fixed geometry, route clearance, anchor, doorway, overlap. Executed invalid size 3 at 390 and current-room review success. Route and multi-object cases remain the existing placement and browser tests. |
| RA-05 Persistence/boundaries | Executed stale intake with unchanged sidecar bytes, explicit review, Save 200, unchanged offsets, and agreement after page reload. `routes.cjs` still uses structural author read plus strict save. Restart of two sidecars remains the existing browser test, not rerun. No durable run store was added. |
| RA-06 Pinned run | Executed unchanged active geometry, run dressing, run catalog, and reconnect. Author geometry updated on the same page. Item-failure STOP remains sealed `ok 43`. |
| RA-07 Grounding | Executed 390px panel, credit, and control bounds with overflow visible. Cat min Y is 0 in the F2 bounds. Desktop and dim screenshots in the seal were inspected as frames. No phone and no physical AR claim. |
| RA-08 Lifecycle/resources | Inspected scheduler caps: 96 MiB source, 512 MiB swap, two permits, one heavy source above 32 MiB. Inspected edit-epoch fencing in the new reload path. Sealed `ok 40`–`ok 42` cover late room responses and an intervening edit. Dispose was inspected, not re-executed. |
| RA-09 Existing behavior | Sealed gate and `terra-cycle3-isolated-gate` are 233/233, exit 0: engine 52, scene 14, prior sandbox 21, content 146. `engine.tap` is the 52-test trailer (`1..52`), not a second run. Unique total 233. Protected files are unchanged, so original assertions are unchanged. This review did not rerun the suite. |
| RA-10 Review package | This report, `hash-verify.json`, `probe-output.json`, probe frames, and the sealed TAP, screenshots, and diffs. Executed checks are separated from inspection above. |

Attribution of the 233: 170 original + 17 Luna-new + 40 Terra-cycle1-new + 6 cycle3-new. The six cycle3 checks are content TAP ok 38–43. Focused attempt TAP files are UTF-16 and are a subset rerun, not six more unique tests. Content TAP contains one line: `# symlink case skipped by OS: EPERM`. TAP skip count is 0. That subcase remains unexecuted.

## What was read

Read complete: sealed `app.mjs`, `style.css`, `index.html`, `budget.mjs`, `storage.cjs`, `manifest.json`, `cycle3-delta.patch`, and the cycle3 browser test inside that patch. Read `client.mjs` draw, budget gate, validate, load, save, review, reload, scene-view switch, and dispose. Read the dressing routes in `routes.cjs`. Read every dressing test title in the sealed catalog, placement, scheduler, cycle3, and browser test files. Read Terra's report, the frozen locator, the review contract, Sol's acceptance report, the recovery amendment, and the RA-01–RA-10 text in SOL-SPEC.

The 245110-byte baseline patch was hashed and split into its 16 file hunks. Its body beyond the cycle3 delta was not re-read line by line in this sitting; those resulting files match the root-cycle2 hashes except the four files read here. Generated catalog entries were not read as prose.

## Limits

- Sol acceptance on this exact seal is still required.
- Fresh root full integration and hash on this seal are still required.
- No phone, live activation, publication, full-haunt, B2-20, or new commercial clearance.
- The 646 catalog count stays the historical technical preflight.
- View-switch message retention is the residual described above.
- No source, test, seal, input, Git, dependency, asset, or user-data change was made by this review.

Rollback of cycle3, if root later requires it, is the root-cycle2 bytes of `app.mjs`, `client.mjs`, and `style.css`, and removal of the new cycle3 test only. Old seals stay as they are.
