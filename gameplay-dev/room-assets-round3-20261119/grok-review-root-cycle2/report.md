# Grok 4.7 final review — root-cycle2

Verdict: **PASS**

Findings: **none**.

This PASS accepts the sealed root-cycle2 source for the Round 3 dressing section under the original SOL-SPEC RA-01–RA-10 obligations, the recovery amendment, and the approved clarifications. It does not accept the section for Sol, does not replace a fresh root integration and hash, and does not authorize publication or live activation.

Reviewer: Grok 4.7, independent, read-only. Owned output is only this directory. No source, test, seal, input, git, dependency, asset, process, lock, or port change was made. No subagent was started. No private port 0 probe was required.

## Binding

Recorded before this report, with no `chdir`:

- cwd: `D:/AR-Party-Horror`
- git root: `D:/AR-Party-Horror`
- HEAD: `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76` (`master`, no remote)
- Repo-root `CONTRACT.md` is absent. Round 3 contract line 1, from `gameplay-dev/room-assets-round3-20261119/CONTRACT.md`, is `# Frozen Round3 contract`.
- `source-manifest.json` `baseCommit` is the same HEAD. `interfaceVersion` is `haunt-room-dressing/1`.

Parent thread: [Haunt — round 2 repair continuation](t3-thread://v2/50b34497-15f3-472e-bf5c-62b0014ba111/mcp:launch:2755c00d8ddf3d73ad4daaa412d47b64ccac27a0560293ed31fbb517eab1b455).

## Prior finding

The terra-cycle1 review (`root-cycle2/prior-grok-report.md`, 18414 bytes, SHA256 `530298aefa480373d5b6d3df7359ef694d9d3c02102fad6fe0d1553fc9b01602`) returned CHANGES REQUIRED for one success-copy defect: after Review validation cleared `recovery`, the message still said save stayed blocked. The required change was that one sentence plus two browser waits.

Closed on this seal:

- Sealed and live `client.mjs` line 119 sets `recovery=false` only after `validateDraft(draft.objects)` resolves inside the room and edit epoch, then sets the message to `Reviewed against room rev ${room.revision}. All placements are valid. You can save this dressing.`
- The failure branch still sets `recovery=true` and the repair-draft message. `save()` still returns while `recovery` is true.
- Live `client.mjs` does not contain `Save will remain blocked`.
- `dressing.browser.test.cjs` contains that full valid sentence twice and `!text.includes('Save will remain blocked')` twice. Existing save assertions remain (revision 2, PUT 200, retained offsets).
- `cycle2-delta.patch` is that replacement against terra-cycle1. `handwritten-full-diff.patch` contains the corrected sentence in the final client hunk and the two waits in the final browser hunk.

## Seal and delta

Independent recompute in this review, comparing live tree, `root-cycle2/source`, and `source-manifest.json`:

| Set | Count | Result |
| --- | ---: | --- |
| Source files | 16 | live = snapshot = manifest, 0 drift |
| Protected baseline files outside the seal | 107 of 113 | live SHA256 = `baseline-manifest.json`, 0 drift, 0 missing |
| Pinned inputs | 7 | live SHA256 = `intake-input-hashes.json`, 0 drift |
| Delta versus terra-cycle1 snapshots | 2 | only the two files below |
| `old-snapshot-check.json` | — | `passed: true`, `oldSnapshotDrift: []` at `2026-11-20T02:10:16.5248845Z` |

`verify-seal.py` was read earlier in this review and was not executed. The table above is a separate hash walk, not that script's stdout.

Cycle2 versus terra-cycle1:

| File | root-cycle2 bytes / SHA256 | terra-cycle1 SHA256 | bytes |
| --- | --- | --- | ---: |
| `sandbox/content/dressing/client.mjs` | 28242 / `069496b1743f7c054e58185b6682a67637dfad39e8b0f6c55355a8bcf974fbdc` | `c14bb7b040ed7d28e5decac1b0d5cc8b0a214428524d739481b25e98319a29fe` | 28244 |
| `sandbox/content/dressing/dressing.browser.test.cjs` | 81161 / `8545987343dfaf154bcccbdc72c6d7da2f46b473b8a59283aba8ab3e397174b8` | `0c29c1ac2a0baf2796d7ee0bb08438b143317c612216af21e72ea757b8b576ef` | 80912 |

The other 14 seal files are byte-identical to terra-cycle1. Six of the 16 already existed in the 113-file baseline (`PREPARED.md`, `app.mjs`, `index.html`, `routes.cjs`, `style.css`, `server.cjs`). The other ten are new dressing files and are outside the 107 protected set.

`handwritten-full-diff.patch`: 230470 bytes, 1307 lines, SHA256 `b04d735915796461c40895bff030bdd8484ecb75cf8219aac3f2e2e8b1e2a4ff`. Fifteen `+++` headers, all handwritten. `catalog.private.json` is not a header. This review read the patch through line 1307.

`cycle2-delta.patch`: 14740 bytes, SHA256 `1fa832833b68eb013de15d6e4889586b3f2c3ddf88dd40b7a81c0f715e130422`. Read in full. It is the one client sentence and the two browser waits.

`source-diff.patch`: 1357227 bytes, SHA256 `27c0e473f707493d8f15077e1f09766008e33f9f8572af3bcb0aeaea7406cc91`. Not read line by line. It includes the generated catalog. Catalog evidence is the schema, counts, and hash below.

## Attributable browser run

`repair-evidence/browser-run.json` (346 bytes, SHA256 `89116b01fb5a375ab70a174caa6b8009dc7311ac8cd44d51857c486e91fe81ef`):

- command: `node.exe --test --test-reporter=tap --test-concurrency=1 sandbox/content/dressing/dressing.browser.test.cjs`
- cwd: `D:\AR-Party-Horror\gameplay-dev\minotaur-scene`
- start `2026-11-20T02:08:03.9521773Z`, finish `2026-11-20T02:09:38.8244645Z`, exit 0

Live mtimes of the two changed files are `2026-11-20T02:08:03.666080+00:00` and `2026-11-20T02:08:03.666594+00:00`, about 286 ms before that start. Live bytes equal the seal, so the run is on this source.

`repair-evidence/browser.tap` (8859 bytes, SHA256 `8be13750367974b93c46e0f008cecc6e71cb55c35288b88e3238c9a825e5c109`): `1..40`, pass 40, fail 0, cancelled 0, skipped 0, todo 0, `duration_ms` 94745.838. This review read all 40 names. Tests 5 and 28 are the stale-repair and multi-repair journeys that wait on the new sentence. This review did not re-execute the suite.

The prior 227 gate stays on terra-cycle1 (`package.json` `priorFullGate`). This review did not re-run it and did not re-count its trailers. Unique accounting given by the frozen contract is 52 engine + 14 scene + 21 prior-sandbox + 140 content = 227. Adding an engine trailer to the engine body to make 279 is rejected by that contract. The browser file hashed in that older gate is neither the terra-cycle1 hash nor the root-cycle2 hash.

## Catalog and manifest

Generated `catalog.private.json` only, by schema, count, and hash. Unchanged versus terra-cycle1 and the seal: 1020697 bytes, SHA256 `c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f`.

Recomputed here from the sealed JSON:

- `schemaVersion` `haunt-local-catalog/1`, `builtAt` `2026-11-19T19:58:12.363Z`
- counts `readyGlb` 646, `requiresConversion` 1, `quarantined` 0; entries 647
- readiness `ready-local` 646, `requires-conversion` 1; format GLB 646, OBJ 1
- source bytes over 100663296: 0
- ready-local source bytes over 33554432: 40
- ready-local `activeBytes` over 100663296: 6
- ready-local `activeBytes` over 536870912: 0
- largest source: id `sha256:a34454bf5bdbf233c33bf6fde622022bc2d2b13ee841b82585148010231d6e9b`, 67289824 source bytes, `activeBytes` 109910688, ready-local
- named heavy robots still ready-local: `sha256:e071276d…` 17170980 / `activeBytes` 384839198, and `sha256:dff54df8…` 15543136 / `activeBytes` 383563930

`manifest.json` was read in full as the sealed file and as the handwritten hunk. 7899 bytes, SHA256 `66470b0bc7c4ef9f83360edacdc966c21bfd499b228028bce68012fdf27f5a3a`. `schemaVersion` `haunt-room-dressing/1`, CC BY 4.0, transform notice, eight Polyfork assets. Source bytes match the spec rows: cat 1847100 `8575f454…`, cauldron 108764, headstone 51600, lantern 95680, coffin 83048, pouch 40484, coin 50928 `57fb6d16…`, skeleton 161176 `dd402d59…`. Each `sourceBounds` object is present. Cat source min Y is near 0 and is not a floor-centered pivot. Skeleton source X is not symmetric. Those shapes are why the off-center and rotated-footprint tests exist.

## Original obligations

Labels and obligations are the SOL-SPEC RA-01–RA-10 rows, plus the recovery amendment and the approved clarification. The terra-cycle1 report's relabeled rows are not reused.

### RA-01 Preservation

Protected source and asset hashes match the parent baseline. The product diff is confined to the owned seal. Old room and content behavior stays on the unchanged protected files. No persistent service or process change, public deployment, or saved production room write was made. Dressing tests use their own temporary root and close the browser and server.

Evidence: 107/107 protected hashes, 16/16 seal identity, empty old-snapshot drift, two-file cycle delta. Browser tests call `mkdtemp`, bind port 0, and close the browser and server (source inspection plus the 40 passing tests). This review did not restart `:3222`, `:61469`, or touch `:3223`.

Met for this review. Promotion still waits on Sol and a fresh root hash.

### RA-02 Asset truth

Each of the eight exact local GLBs loads and produces rendered meshes in both rooms. Original file hashes stay unchanged. Source local bounds and authored width, height, and depth are finite and metric. Credits, source URLs, license, and the browser transform notice are reachable. There is no unlicensed network fetch, silent fallback, or D-item or boss substitution. Tests check source-byte identity and the loaded model, not only labels.

Evidence: manifest rows above; protected GLB hashes inside the 107; browser tests 2 and 3 (`ok 2`, `ok 3`) render eight meshes in room A and room B with source-bounds tolerance `1e-9`, Polyfork, CC BY, and the transform notice. Test 4 checks a Downloads textured model and an off-center X origin. `generate-registry.cjs` throws unless ready-local is 646 and the inventory file count is 639 (638 GLB + 1 OBJ), inspected. Public catalog responses strip source paths (`routes.cjs`, inspected).

Met by the attributable 40 and by inspection. This review did not redraw all 646 models.

### RA-03 Useful author journey

Chromium can add a model, select it from the scene, change role, offset, yaw, and size, Apply, duplicate with a new id, remove, save, reload, and check measured world transforms and persisted fields. An edit in B does not leak into A. Remove-all and the 32-object boundary behave. Seeded A and B each render all eight at distinct valid arrangements. Normalization is uniformly grounded. Dimension readouts agree with rendered bounds within the documented epsilon.

Evidence: tests 2, 3, 4, 17, and 20 in the 40. `index.html` exposes the author controls and the visual-only hint. `client.mjs` grounds with `model.position.y = -src.box.min.y`, group Y 0, and `groundError = abs(box.min.y)`. Floor footprints sit at y=0.008 and blobs at y=0.004. Apply is refused until validation, and invalid Apply restores committed geometry (test 18).

Met by those executed tests and by inspection.

### RA-04 Invalid placement

Unit and browser paths reject center-valid, footprint-invalid wall overlap, floor and ceiling, room bounds, the doorway strip, allowed-route clearance, forbidden role and anchor clearance, overlapping props, and invalid size, yaw, offset, missing role, schema, and frame. Diagnostics name the object and the blocker. Failed Apply and Save keep the last valid file and geometry. Coverage includes a rotated wide footprint and a model whose source pivot is not floor-centered.

Evidence: `placement-api.test.cjs` hunk (patch lines 912–1139) lists the schema and spatial rejects, failed PUT byte preservation, floor min Y 0, and max Y at most 2.4 under the size cap, below a room ceiling of at least 2.8. Browser tests 18, 29, 32, and 33 cover invalid Apply, the route candidate, the eight spatial blockers (room bounds, west wall, table, route, stairwell, both doorways, rotated AABB), and overlap, yaw, and offset. The hall `[1,0,1]` cat case is room bounds, as clarified, and is asserted that way in the missing-fixture API test and browser test 34.

Recovery amendment: Save stays blocked until the whole candidate validates; multiple repairs keep earlier edits (browser test 28, which also waits on the new success sentence, then PUT 200 and offsets -1.7 and -2.3).

The placement API file was inspected from the complete handwritten hunk. It was not re-executed in this review. The browser spatial cases were executed inside the attributable 40.

Met on that split.

### RA-05 Persistence and boundaries

Payload allowlists reject traversal and arbitrary asset URLs, malformed and oversized bodies, stale room and dressing revisions, and concurrent saves. Wrong HTTP methods are rejected. The two rooms have separate paths. Save failure is atomic. A save through HTTP, an ephemeral server close, a new server on the same temporary root, and a browser reload keep both sidecars and the rendered transforms. A missing sidecar does not rewrite old room or item files. A newer draft survives a late save. A delayed room-A result cannot alter B.

Clarifications applied: 96 MiB means 100663296 source bytes; 512 MiB means 536870912 active bytes; the missing fixture stamps the current `roomRevision` and does not write; the restart obligation is the ephemeral server plus the same temp root, not a durable service.

Evidence: `storage.cjs` stamps `room.revision`, validates before the temp-file rename, caps objects at 32, requires offset Y 0 and horizontal offset within ±3, size 0.02–2.4, and yaw in [-π, π]. `routes.cjs` returns 405 for the wrong dressing methods, 413 for the oversized body, 409 for stale, and 400 with a top-level diagnostic otherwise. Browser tests 4, 5, 8, 16, 23, 24, 28, 34, 36, and 37 cover restart persistence, stale repair, both sidecars, delayed saves, A-B-A isolation, the new success sentence, the missing fixture at revision 1 with no write, and late intake after A-B-A. API missing-fixture expectations were inspected in the placement hunk: valid false, stale false, `roomRevision` 1, blocker room, run 400, room and item bytes unchanged.

Met on that split.

### RA-06 Pinned run

A cooperative run keeps its saved dressing while authoring continues. Editing, saving, reloading, and switching the author room leave the original run connected. Active-run models keep the original room, frame, revision, and transforms. Author shows the new draft. A fresh run takes the new dressing. Reconnect keeps the frozen version. Coin and pouch clicks do not change currency, items, or objectives. Existing gameplay lifecycle, auth, generation, hold, and STOP stay, including retry-cap STOP and release, with no terminal resurrection.

Clarification applied: reconnect is the retained in-memory run, not a durable run service.

Evidence: `routes.cjs` pins `dressing` and `dressingCatalog` from `D.read` onto the in-memory run; state GET returns that pin. `app.mjs` fences `newRun` with `roomPending`, pins `runRoom`, `runLayout`, and `runDressing`, and refuses a terminal resurrection while lifecycle is RUNNING. Browser tests 2, 3, 8, 12, 21, 22, and 35 cover frozen props in both rooms, sidecar survival with the retained run, no coin or pouch commands, the effect blob disappearing on STOP, reconnect after a fresh run has taken the edited dressing, and a legacy run with no dressing metadata rendering no props. Desktop and 390px screenshot checks sit in tests 2 and 3.

The original 170 and the 227 integration gate were not re-run on this hash. See limits. The dressing journeys above were executed in the 40.

Met for the dressing pin and lifecycle fences that this seal's 40 and the inspected source cover. The untouched gameplay suites remain the prior gate's evidence plus the still-open root integration.

### RA-07 Grounding

Rendered models and blobs for all eight props in A and B, and the content item, player, role, and effect objects in a representative run, sit on the floor rule. Imported minimum Y is at the floor. Blob centers follow the floor projection and the footprint, size, and yaw. Blobs exist in the dim and outside-lit harness views, follow movement, and are removed once when the visual disappears. Screenshots at desktop and 390px show no z-fighting or UI-obscuring overlay. No full B2-20 or physical-device claim is made.

Evidence: tests 2, 3, 11, 20, and 21. `app.mjs` and `client.mjs` place item, player, role, effect, and dressing blobs at y=0.004. `style.css` wraps the header, uses `overflow-wrap: anywhere`, and gives `#dressingPanel` `scroll-margin-top: 150px` at the 390px and 420px breakpoints. Viewport meta is in `index.html`.

Met inside the harness limits. No phone and no full B2-20.

### RA-08 Lifecycle and resources

A held GLB response, a room switch, and dispose release both successful and failed responses. Stale models, UI, errors, credits, and leaked resources do not remain. Repeated render, poll, save, and run switches keep live object, blob, and GPU geometry counts stable. Cached originals are not disposed early. Dispose removes handlers, observers, and the canvas and stops new work. Reduced motion stays static. STOP stays actionable during pending loads and failure.

Approved diagnosis constraints, confirmed in the source and not re-opened: do not dispose shared geometry or images on clone removal; the server refuses a new load when `heavyAssetLoads > 0` or `activeAssetLoads` is already at the small limit of 2 (1 when the request is heavy); every success and failure checks closed and epoch; the scene-view listener is removed.

Evidence: `budget.mjs` charges `estimate(id) * count` for visible instances and the positive staged delta, with union cap 536870912. Heavy means source bytes greater than 33554432. `routes.cjs` uses the predicate above, aborts on close, and decrements in `finally`. `client.mjs` `dispose` and `app.mjs` `dispose` drop listeners, abort, dispose world meshes, call `renderer.dispose`, and remove the canvas. Clone removal does not dispose shared geometry. No `AnimationMixer`. Browser tests 6, 7, 9, 10, 11, 13, 14, 15, 19, 25, 26, 27, 30, 31, 38, 39, and 40 cover in-flight dispose, STOP when the item layer fails, one robot admitted and the second refused, permit held through parse, coalesced redraw, stable GPU counts, late success and failure fences, shared geometry released once, both load-order isolations, failed-load retry, form-validation fences, stable counts, listener detach, and STOP after a current load failure.

Reduced motion is inspection: no animation mixer and a static rest pose. There is no `prefers-reduced-motion` media-query test.

Met on that evidence.

### RA-09 Existing behavior

The contract requires the existing checks to keep their original assertions, and new dressing tests on real HTTP and Chromium, with installed Node and Playwright and no new dependencies. A missing mandatory suite blocks promotion.

Evidence split:

- Attributed to this source, not re-run here: dressing browser 40/40, exit 0, hashes and mtimes above.
- Prior source, not this hash: terra-cycle1 full gate recorded as 227/227. This review did not re-execute or re-count it.
- Inspected, not executed here: `catalog-api.test.cjs`, `placement-api.test.cjs`, `scheduler.test.cjs`. Their assertions are still present in the handwritten patch, including the 96 MiB source boundary separate from `activeBytes`, heavy isolation, and drain after failure.
- Symlink subcase in `catalog-api.test.cjs` catches `EPERM`, `EACCES`, and `ENOTSUP` and emits a diagnostic. The frozen contract treats `EPERM` as an internal unexecuted subcase even when TAP skip count is 0.

This RA does not fail the review, because the frozen cycle2 instructions keep the 227 separately attributed and say the full suite need not be duplicated. It does block promotion until the fresh root integration passes on this hash.

### RA-10 Review package

The packet has baseline and after hashes, the actual diffs, the requirement matrix in this report, timestamped TAP and the exit code, A/B desktop and 390px checks inside tests 2 and 3, source bounds on the manifest, the API and sidecar notes above, the omissions below, and rollback by restoring terra-cycle1 for these two files (or luna-sealed for the historical submission). Implementation claims are separated from executed checks.

`PREPARED.md` is still the sealed historical handoff. It records an older 182 pass / 5 fail note and says review was outstanding. That text was not part of the authorized cycle2 edit. It is a stale note inside an otherwise hash-stable file, not a new defect.

Met as this report plus the sealed packet. The digest of this report is computed after the file is written and is reported outside the file.

## Executed versus inspected

Executed by this review:

- Live, snapshot, and manifest SHA256 for all 16 source files.
- Live SHA256 for all 107 protected baseline files.
- Live SHA256 for all 7 pinned inputs.
- Terra-cycle1 byte compare that isolates the two-file delta.
- String checks for the success sentence and the absent blocked sentence.
- Catalog schema, counts, readiness, format, and the source and active-byte thresholds.
- Patch byte sizes and SHA256. Full read of `cycle2-delta.patch`. Full read of `handwritten-full-diff.patch` (1307 lines).
- UTC conversion of the two changed-file mtimes against the browser-run start.

Inspected executed evidence, not re-run here:

- `browser.tap` 40 names and the 40/40 trailer.
- `browser-run.json`, `package.json`, `hash-check.json`, `old-snapshot-check.json`, `repair-evidence/report.md`.

Inspected source and contracts:

- All 15 handwritten seal files as source, and `catalog.private.json` by schema, count, and hash only.
- Complete handwritten baseline diff.
- `SOL-SPEC.md`, `CONTRACT.md`, `RECOVERY-AMENDMENT.md`, `SOL-REVIEW1-CLARIFICATIONS.md`, `ROOT-REVIEW1-CLARIFICATION-APPROVAL.md`, `ROOT-CYCLE2-REVIEW-CONTRACT.md`, `ROOT-CYCLE2-FROZEN-REVIEW.md`.
- `sol-diagnosis1/report.md` through its closing attribution section (file ends at that section). D1–D7 and the Terra ownership list govern. Rejected advice (dispose shared geometry on every clone; the claim that the server incremented before the admission check) was not re-opened. The implemented predicate matches the approved one.
- `prior-grok-report.md`, used only to identify the single prior finding. Its relabeled RA rows were not adopted.

Not executed and not claimed:

- `verify-seal.py` process.
- Dressing browser suite, placement API, catalog API, scheduler tests, engine, scene, content, or the 227 gate.
- Phone, live `:3222` / `:61469` / `:3223`, full B2-20, 646-model redraw, commercial clearance of Downloads models.
- Line-by-line read of `source-diff.patch`.

## Reviewed file hashes

### Seal source (live = snapshot = manifest)

| Bytes | SHA256 | Path |
| ---: | --- | --- |
| 5147 | `ddcdfbceac44cd6a418c834bb78f71e9f4ef1171519ddc67480b93037cd1931a` | `gameplay-dev/minotaur-scene/PREPARED.md` |
| 21970 | `8cb6a8aa32ca19108cb78fe1883d8d7e7ec3ed03c70f7c163364ed2f98f3ca34` | `gameplay-dev/minotaur-scene/sandbox/content/app.mjs` |
| 1567 | `50881404e692a5292b77f3de396beb0040d746ea6add0055ec2cff0a114fa7a9` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/budget.mjs` |
| 13835 | `1ab3b989435c33f863b86fc0cf05a48f12d490acf8c0181ccd8b1b38ec7024d9` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog-api.test.cjs` |
| 1020697 | `c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog.private.json` |
| 28242 | `069496b1743f7c054e58185b6682a67637dfad39e8b0f6c55355a8bcf974fbdc` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/client.mjs` |
| 81161 | `8545987343dfaf154bcccbdc72c6d7da2f46b473b8a59283aba8ab3e397174b8` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/dressing.browser.test.cjs` |
| 6441 | `2178ef1b90d1b3c5a21cb502e75d4565e0cd73a233beb22b8249492b191c8753` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/generate-registry.cjs` |
| 7899 | `66470b0bc7c4ef9f83360edacdc966c21bfd499b228028bce68012fdf27f5a3a` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/manifest.json` |
| 14014 | `ff5223545a1fc87a1394c00b4764b731fff3ea5650ebfb00468b4396d103d47e` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/placement-api.test.cjs` |
| 2664 | `26c85269f347a9cc3790be398ca5e34889db43634bfdf360b07c6665ec82aa32` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/scheduler.test.cjs` |
| 11191 | `9fb2ada2199e4d3f77ea1ed7c281adb2b6c1953c9f015c6d7ffb6720d94b1557` | `gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs` |
| 4768 | `7edd7f9f75b297f87f22368d805205d50010d40d507736fd60efea45c2d7ca3b` | `gameplay-dev/minotaur-scene/sandbox/content/index.html` |
| 12570 | `69c72e3d78c1686754d8c62e2a6a54633e63e3c83252f0a2621eda40e079a51c` | `gameplay-dev/minotaur-scene/sandbox/content/routes.cjs` |
| 2400 | `895d886d604871cbb3ed3d70111d065f0f6a7659f3e8a87e3ce53907df091039` | `gameplay-dev/minotaur-scene/sandbox/content/style.css` |
| 11991 | `a2743c6bd2c629d3ed56a44b9835c1a307eef12ca06966ea3fc0edc5b11f90f1` | `gameplay-dev/minotaur-scene/server.cjs` |

### Pinned inputs

| Bytes | SHA256 | Path under `gameplay-dev/room-assets-round3-20261119/` |
| ---: | --- | --- |
| 36507 | `b384b8ba49189297bc10f36be4643590f5ecc01f9b4d8ff7e0237a7ae35eff50` | `SOL-SPEC.md` |
| 3089 | `921bcaa77a81af6222a941c170238a873fd24259403774cac079502ad993e6de` | `CONTRACT.md` |
| 3194 | `946a466f99397d7504e0e221392da8fcbf8332bea490d3ff55149d6abf5ac689` | `RECOVERY-AMENDMENT.md` |
| 1359747 | `7a1ce1e5396a6d2f40f060936b15e29b937d9fc8b75e43638dd5b317b7c03417` | `inventory/local-library.json` |
| 509784 | `aa283b32dba2e99522db37ce981a581253ed05c91504cb0771473c629dfdfbbd` | `library-preflight.json` |
| 6006 | `929e36df01b1b78ff0b5f96ca43eb0bd87425934c2d298d6503091034fb9ab39` | `measure-library.cjs` |
| 1548 | `0bccaa438b339acee2a6809061b3ce60425a7f2597f693267fe74704c2e0e7ec` | `TEST-OWNERSHIP.md` |

### Review inputs and packet files read or hashed

| Bytes | SHA256 | Path under `gameplay-dev/room-assets-round3-20261119/` |
| ---: | --- | --- |
| 3656 | `dd71eb046e16b907b2c2abade07c4cd7fd961f45cde0968918e8efabf61a5d36` | `ROOT-CYCLE2-REVIEW-CONTRACT.md` (copy inside `root-cycle2/` matches) |
| 2783 | `ce94265ab1e54778b73582bea886142bafda90204497ef242584b6bd28b665f6` | `ROOT-CYCLE2-FROZEN-REVIEW.md` (copy inside `root-cycle2/` matches) |
| 12559 | `b0411c546c28b97e0f178834a7157dd37840a7b8cdef75a3d041b6483cddb1f5` | `SOL-REVIEW1-CLARIFICATIONS.md` |
| 1623 | `dc5a7114982ac9e2e2564a8ac79fb09137ab620d6cdd196dd922e8150cea74cf` | `ROOT-REVIEW1-CLARIFICATION-APPROVAL.md` |
| 35349 | `371b8dacbed37f877f344d60a2c3eef32524625a297382e034d9b30a50832d58` | `sol-diagnosis1/report.md` |
| 3502 | `9567e043049564b7a291063e0c485af981ff1d33f18c1bdaa21bf18a552d5090` | `root-cycle2/source-manifest.json` |
| 133 | `9138e3c898c9339313d096c756ed831016b05a63a8a6cccbe94db539c2bfc1e3` | `root-cycle2/old-snapshot-check.json` |
| 236 | `3aaa6360414a503b687d10f4abec18b7aec900f5aec7a7e8f8bc978e8303ae56` | `root-cycle2/hash-check.json` |
| 951 | `ca03fe58061c946ca48768eace2ff0da3b101bc5b60371c250d8dfe1f8d95d95` | `root-cycle2/package.json` |
| 230470 | `b04d735915796461c40895bff030bdd8484ecb75cf8219aac3f2e2e8b1e2a4ff` | `root-cycle2/handwritten-full-diff.patch` |
| 14740 | `1fa832833b68eb013de15d6e4889586b3f2c3ddf88dd40b7a81c0f715e130422` | `root-cycle2/cycle2-delta.patch` |
| 1357227 | `27c0e473f707493d8f15077e1f09766008e33f9f8572af3bcb0aeaea7406cc91` | `root-cycle2/source-diff.patch` (hashed, not read line by line) |
| 8859 | `8be13750367974b93c46e0f008cecc6e71cb55c35288b88e3238c9a825e5c109` | `root-cycle2/repair-evidence/browser.tap` |
| 346 | `89116b01fb5a375ab70a174caa6b8009dc7311ac8cd44d51857c486e91fe81ef` | `root-cycle2/repair-evidence/browser-run.json` |
| 2868 | `a50623bb017dab54039d267273e23d406a1f4ec15d34f9f994cdf70b6b1ef3e2` | `root-cycle2/repair-evidence/report.md` |
| 18414 | `530298aefa480373d5b6d3df7359ef694d9d3c02102fad6fe0d1553fc9b01602` | `root-cycle2/prior-grok-report.md` |

The 107 protected paths are the baseline-manifest files that are not in the 16-file seal. Each live SHA256 matched. They are not reprinted row by row.

## Limits

- Sol acceptance of the whole section is still required.
- A fresh root full integration and hash on this source is still required. The 227 result is terra-cycle1 evidence.
- Callback Cartesian product is incomplete relative to every timer and socket interleaving. The executed fences are the ones named in the 40.
- Symlink `EPERM` remains an unexecuted internal subcase.
- No phone, no live activation, no full B2-20, no 646 redraw, no new commercial-clearance finding for Downloads models.
- Reduced motion was inspected, not driven through a media query.
- `PREPARED.md` still carries the historical 182/5 handoff sentence.
- Focused reruns are not extra unique tests.
- This PASS is not publication and not a release.

Rollback of the cycle2 copy fix is the terra-cycle1 bytes of `client.mjs` and `dressing.browser.test.cjs`. luna-sealed stays the historical submission and was not rewritten.
