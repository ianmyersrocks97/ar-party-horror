# Grok 4.7 frozen review — room assets round 3

Verdict: **CHANGES REQUIRED**

Reviewer: independent Grok 4.7. No subagents. Source was not modified.

Workspace checked: `D:\AR-Party-Horror`, git root `D:/AR-Party-Horror`, branch `master`, HEAD `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, dirty, no remote.

Frozen target: `gameplay-dev/room-assets-round3-20261119/luna-sealed/`.

`verify-seal.py luna-sealed` at 2026-11-19T23:39:33Z: passed. 15 source files, 0 source drift, 107 protected files, 0 protected drift, 7 intake inputs, 0 input drift.

Harness in `luna-sealed/tests/results.json` (2026-11-19T20:33:56Z–20:39:30Z):

| Group | Pass | Fail | Exit |
|---|---:|---:|---:|
| engine | 52 | 0 | 0 |
| scene | 14 | 0 | 0 |
| prior-sandbox | 21 | 0 | 0 |
| content | 95 | 5 | 1 |
| Total | 182 | 5 | |

Original baseline was 170/170. Content TAP is 100 tests, 95 pass, 5 fail. The 3 failures in protected `browser.test.cjs` are regressions. The 2 failures are in new `placement-api.test.cjs`. Do not edit the protected browser tests. Do not weaken the new assertions to get green.

## P0 — fix these before any PASS

### 1. Superseded room loads publish a null layout and a stale author room

File: `gameplay-dev/minotaur-scene/sandbox/content/app.mjs` `loadRoom`.

Current order: bump `loadEpoch`, await dressing load, then assign `room` and set `layout=null`, then await the item-layout request. `draw()` runs after the try/catch with no epoch check. The catch also disables run/item controls with no epoch check. Status text changes only inside `draw()`.

`__contentDebug.getLayout` is `structuredClone(layout)`. After `layout=null`, that returns null, and the protected predicate throws `Cannot read properties of null (reading 'roomId')` instead of waiting.

Executed failures in `luna-sealed/tests/content.tap`:

- `not ok 14` `browser.test.cjs:27` — `late join and room load cannot replace newer run or author room`. Wait is `getLayout().roomId==='minotaur-room-a'` while room B's layout response is held.
- `not ok 29` `browser.test.cjs:40` — `older save failure cannot overwrite a newer room or save result`. Same predicate for room B after a held PUT.
- `not ok 26` `browser.test.cjs:36` — `superseded author failures stay quiet`. The test waits until status contains `Author preview minotaur-room-a`, stores that string, then aborts the held room-B layout. Expected status stays on A / frame `aaa…`. Actual becomes `Author preview minotaur-room-b` / frame `bbb…` while `state.roomId` stays `minotaur-room-a`. Status still said A because `draw()` had not run since `room` was set to B. The aborted B load then calls `draw()` and publishes B.

Repair target: commit `room` and `layout` together only after this operation's layout response arrives; if `operation!==loadEpoch`, return before any assignment, feedback write, control disable, or `draw()`. Keep the previous layout object until the new one commits so `getLayout()` stays non-null. A superseded or aborted layout must leave author room, status, and controls unchanged.

### 2. Spatial validate returns 422 and the wrong body

File: `sandbox/content/routes.cjs` POST `/sandbox/content/api/dressing/validate`.

The handler calls `D.revalidate` and sends `200` or `422` with the envelope `{stale,currentRoomRevision,valid,diagnostics,objects}`.

Executed failure: `not ok 43` `placement-api.test.cjs:62`, assertion at line 109. First spatial case `wall/full footprint`. Actual status 422. Expected 400. Body already contains the right blocker, nested:

`diagnostics[0].diagnostic.reason = "fixed geometry"`, `blocker = "west"`, object `dress-arched-black-cat-407cf6`.

The test reads `result.json.diagnostic.reason` and `.blocker` at the top level. Changing only 422 to 400 still fails the shape check. The malformed loop above this case already passed at 400, because `structural()` throws and the route catch uses `e.status||400`. Spatial rejects do not throw; they return the envelope.

Repair target: invalid spatial validate and invalid save stay 400, preserve the last sidecar bytes, and expose one top-level `diagnostic` with `objectId`, `assetId`, `roomId`, `frameId`, `role`, `reason`, `blocker`. Keep the cases that follow (furniture, route, forbidden anchor, both doorways, rotated AABB, overlap). Those lines did not run.

### 3. Missing-sidecar fixture is reported as a stale save, then the run conflicts

Files: `sandbox/content/dressing/storage.cjs` `fixture`, `revalidate`, `read`; run POST in `routes.cjs`.

Executed failure: `not ok 45` `placement-api.test.cjs:184`, assertion at line 196. The implementation report says `valid:true`. That is wrong. Line 195 `revalidation.valid === false` passed. Line 196 expects `stale === false` and got `true`.

Narrow ephemeral probe, port 0, temp root, server closed, temp removed. PUT room A with hall anchor `[1,0,1]` returns revision 1. GET dressing with no sidecar returns:

- 8 objects, `roomRevision` 0, no dressing file written
- `stale: true`, `valid: false`
- `diagnostics[0]` is `STALE` with `diagnostic: null` (`saved revision 0` vs current `1`)
- `diagnostics[1]` is `dress-arched-black-cat-407cf6`, reason `room bounds`, blocker `room`
- POST run returns **409** `Saved room revision changed; reload dressing`, not the test's expected **400**

`fixture()` keeps the original contract offsets and stamps `roomRevision` from the original layout (0), not the current room. `read()` on ENOENT runs `validate(fixture)` with the revision check, so a missing file becomes CONFLICT. `revalidate` pushes STALE before the footprint diagnostic, so `diagnostics[0].diagnostic` is null. The test's next assertion, line 197, expects `diagnostics[0].diagnostic.reason === 'route clearance'`. Bounds are tested before collision and routes in `validate`, and this hall move is outside the room, so the honest spatial reason is `room bounds`.

Repair target: a missing sidecar stays a deterministic original A/B eight-object fixture, is not written, and is not a stale saved revision. Stamp the unsaved fixture with the current `roomRevision` so intake is `stale:false`, then surface placement diagnostics. Block run creation without writing a file. Match the test's 400 only if the fixture is spatially invalid rather than revision-conflicted. Do not relabel `room bounds` as `route clearance`. Line 197's expected reason does not match this anchor move; take that mismatch to Sol with the probe JSON above instead of weakening the assertion or inventing a route hit.

## P1 — requirement gaps that still block acceptance after the five tests are green

### Per-source 96MiB cap is not enforced

CONTRACT caps: 96MiB per source, 512MiB active union, dispose-unused or else 256MiB unused cache, at most 2 loads and only 1 load for a source above 32MiB. Estimates include source, geometry, and decoded texture pixels with mipmaps.

Present and checked:

- `generate-registry.cjs` sets `activeBytes = file bytes + ceil(texturePixels * 5.4) + vertices * 32`. 5.4 is a mipmap-scale RGBA estimate.
- `client.mjs` rejects a staged+visible union above 536870912 (512MiB) before swapping the live scene. `budget.mjs` only sums `activeBytes`.
- `routes.cjs` asset streaming: `activeAssetLoads >= (heavy ? 1 : 2)` with `heavy = bytes > 32MiB`, status 503. Catalog test `large stream concurrency` passed inside the content TAP. Coverage note: direct file-symlink creation got Windows EPERM and was skipped; the outside-root junction case ran and passed. That matches `ROOT-REVIEW-NOTES.md`.

Absent: no 96MiB check on add/select/load. Six `ready-local` rows exceed 96MiB `activeBytes` and stay selectable:

| File | File bytes | activeBytes |
|---|---:|---:|
| robot+3d+model (4).glb | 17,170,980 | 384,839,198 |
| robot+creature+3d+model.glb | 15,543,136 | 383,563,930 |
| ice+block+3d+model.glb | 67,289,824 | 109,910,688 |
| suit+mannequin+3d+model.glb | 64,828,076 | 105,416,076 |
| grass+patch+3d+model.glb | 63,719,612 | 103,331,708 |
| sand+creature+3d+model.glb | 63,451,128 | 102,327,640 |

The two robot rows are the 67,108,864-pixel case from SOL-SPEC (~367MiB). They are under the 512MiB union, so one of them currently loads. Reject that candidate with the actionable reason, leave the current scene unchanged, and keep the row indexed. Unused GLB cache entries are deleted after draw, so the 256MiB unused-cache alternative is not the path in force.

Client GLTF loads have no concurrency cap. The tested cap is the server byte stream.

### Mandatory RA evidence still missing

`dressing-evidence/placement-api/coverage.md` says 10 tests passed, 0 failed, and cites placement test SHA-256 `67ed23d3…`, the same hash as the sealed failing test. `content.tap` is the post-freeze execution and records failures 43 and 45. Do not use that coverage markdown as a pass. Regenerate it from the raw TAP after the repair.

`dressing-evidence/implementation-report.md` is right that the gate is red, and wrong on failure 5 (`valid:true`). Use the TAP line numbers above.

Inspected gaps against SOL-SPEC RA-03..RA-08 and RA-10, recovery amendment, and the lighting handoff:

- RA-03: no executed meaningful room-B edit that is still isolated after returning to A; no remove-all empty reload; no browser 32-object boundary. Author UI for add/duplicate/remove/save exists and the textured Downloads journey passed in the dressing browser tests.
- RA-04: rotated-AABB and doorway cases are in the failing test and did not run. No odd-pivot source (pivot not at the floor) rejection test. Browser rejection matrix is absent. Ceiling is not independently reachable under the 2.4m size cap versus a 2.8m ceiling; that limit is already documented in the placement coverage note.
- RA-05: full two-room ephemeral restart of both sidecars is not in the red harness as a dedicated proof. Delayed room-A success/error must not alter B; the protected tests that cover the sibling race are the three red browser tests.
- RA-06: coin/pouch clicks are specified to select dressing only and to leave coins, items, and objectives unchanged. No executed browser assertion for that. Post-restart reconnect of a pinned run is not in the sealed evidence set.
- RA-07: B2-20 in `D:/temp/haunt-handoff-20261119/lighting.txt` requires a dark floor ellipse under every virtual object, including elevated markers. `app.mjs` `blobAt` is called for item, player, role, and effect markers. `client.mjs` puts a `CircleGeometry` blob on each dressing prop. Ash Hall bounds show eight fixtures and ground error about 0 (cat min Y is ~1e-17). Moving-player / deployed-effect blob add-and-remove counts were not measured. `authoring-390.png` in `luna-sealed/tests/current-browser-evidence/` is a new capture (hash differs from `prior-browser-evidence`) of the Active run top of the page at 390px. Status reads `READY | minotaur-room-b | room rev 0 | item rev 1 | dressing rev 0 | Active run`. The dressing editor is below that shot. It is not a 390px dressing-panel screenshot. Desktop `author-ash-hall.png` shows the editor, eight fixture names, CC BY credit, W/H/D, and floor error 0.
- RA-08: synthetic 512MiB union and one delayed-GLB dispose test passed. No executed proof of STOP during a held dressing response, a failed held response, or stable GPU counts across repeated poll/save/run switches. The three red browser races are the lifecycle failures that did execute.
- RA-10: parent seal now exists and matches. Placement coverage contradicts TAP. No dressing-panel 390px capture.

## What holds

Catalog private registry, counted from the sealed/live file after the seal match: 647 entries, 646 `ready-local`, 1 `requires-conversion`. Counts field matches. All 8 original fixture ids are present. 639 `sha256:` ids = 638 Downloads GLBs + `floating-hand.obj` (`OBJ conversion is outside this section`). `manifest.json` assets length is 8. Public catalog APIs take ids. `generate-registry.cjs` does not assign gameplay item or boss ids. `USER-CONFIRMATION.md` confirms this Downloads library.

Author GET for a structurally valid stale sidecar is covered by passing test `stale dressing remains inspectable` (`placement-api.test.cjs` ok 44 in the TAP): objects and offsets kept, save/run 409 until an explicit roomRevision acknowledgement, old run payload unchanged, a second editor and a later room edit still conflict. `dressingReview` is labeled `Review current room revision` and assigns only `draft.roomRevision` before revalidation. Recovery Apply validates the edited object while leaving the other objects in the draft.

Ash Hall measured bounds: eight original ids, cat grounded, file `luna-sealed/dressing-evidence/actual-browser-bounds-ash-hall.json` verifiedAt 2026-11-19T20:39:09Z. Ritual Reversal bounds file is present (8905 bytes) and was not re-listed asset by asset. `textured-downloads-prop.png` shows one non-original textured model on the floor with a contact ellipse. Preflight claim of 646/646 drawn GLBs was not re-executed here; `library-preflight.json` is a pinned input and its hash matched the seal.

Engine 52, scene 14, and prior sandbox 21 passed on this tree. No persistent :3222 activation was attempted. Routes live in `sandbox/content/routes.cjs`. There is no `dressing/routes.cjs`.

## RA matrix

| ID | Result |
|---|---|
| RA-01 | Seal passed this review: 15/107/7, no drift. No service restart, publish, or dependency install by this review. |
| RA-02 | Eight-fixture bounds and credits inspected for Ash Hall. Full-library render preflight not re-run. 96MiB admission missing for 6 rows. |
| RA-03 | Partial. Textured add/transform/pick/duplicate/remove/save passed. B isolation, empty reload, and 32-cap browser evidence missing. |
| RA-04 | Fail. Validate status/shape wrong. Route-clearance expectation for the missing fixture does not match the measured room-bounds hit. |
| RA-05 | Partial. Schema rejects in the malformed loop passed. Red harness and missing sidecar run path fail. |
| RA-06 | Partial. Stale-run pin HTTP test passed. Coin/pouch non-mutation and post-restart reconnect not executed. |
| RA-07 | Partial. Blob helpers and one grounded textured prop inspected. 390px dressing panel and moving blob lifecycle not evidenced. |
| RA-08 | Fail. Three protected lifecycle races fail. Some newer dispose/STOP tests passed. |
| RA-09 | Fail. 182 pass, 5 fail. Original 170 is not intact. |
| RA-10 | Fail. Seal is good. Placement coverage markdown contradicts TAP. Failure-5 writeup in the implementation report is wrong. |

## Nemotron diagnosis order

1. `app.mjs` `loadRoom` epoch commit, for TAP 14, 26, and 29. No edits to `browser.test.cjs`.
2. `routes.cjs` validate response: 400 and top-level `diagnostic`, for TAP 43. Then rerun the rest of that test's spatial cases.
3. `storage.cjs` missing-sidecar `roomRevision` / `read` vs `readAuthor`, for TAP 45 line 196 and the 409 run. Stop before rewriting line 197's reason; the probe shows `room bounds`.
4. Enforce 96MiB `activeBytes` on the candidate without clearing the live scene. The six files are listed above.
5. After those repairs, rerun the parent integration harness once. Replace `placement-api/coverage.md` from that TAP. Then fill the RA-03/06/07/08 evidence holes that are still empty. This review did not rerun the 187-check suite.

## Executed versus inspected

Executed this review: cwd/git/CONTRACT head; `verify-seal.py`; node counts of the private catalog; in-process `fixture`/`revalidate`; one port-0 HTTP missing-sidecar probe; SHA-256 compare of the ten prior/current browser PNGs (all differ).

Inspected: CONTRACT, SOL-SPEC, RECOVERY-AMENDMENT, TEST-OWNERSHIP, USER-CONFIRMATION, ROOT-REVIEW-NOTES, COORDINATOR-HANDOFF, implementation report, both API coverage notes, source manifest, results JSON, content TAP failure blocks, sealed `app.mjs` / `routes.cjs` / `storage.cjs` / `client.mjs` / `budget.mjs` / `generate-registry.cjs` slices, placement and catalog tests, Ash Hall bounds JSON, four PNGs, lighting.txt blob rules. The 1.2MB diff and the 462KB review packet were not read. Giant catalog JSON was counted, not printed.

Limits: no full suite, no phone, no :3222 or :61469, no source or seal writes, no visual pass over 646 models, Ritual Reversal bounds not enumerated, brain packet was stale relative to this contract and was not used as authority.
