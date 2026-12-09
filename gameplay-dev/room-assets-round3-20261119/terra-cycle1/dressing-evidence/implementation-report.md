# Round 3 dressing implementation report

Date: 2026-11-19. This is a frozen implementation handoff for independent review. The feature is **not activated** on the persistent `:3222` service; the parent verified that service still returns 404 for the new dressing routes and client.

## Change and ownership

The additive editor, room sidecar storage, local catalog, diagnostics, asset stream, and run pinning live under `sandbox/content/dressing/`. The content app and server have additive wiring only. `ContentRuntime`, original geometry, item identity, and gameplay schema were not intentionally changed. Ian explicitly confirmed that the Downloads library is the intended source. The original eight GLBs remain the default fixture; the searchable local catalog indexes the parent-approved 638 Downloads GLBs and one nonselectable OBJ without copying assets or asserting commercial clearance. Public catalog/asset APIs accept asset IDs, not client paths or URLs.

The renderer uses the frozen preflight source bounds and precise `Box3.setFromObject(object,true)` measurements, grounds clones at the floor, uses conservative server-shared rotated footprints, stages scene swaps, and budgets the live/staged union. Skinned clones get independent skeletons. Stale-room recovery preserves canonical role-relative offsets and requires explicit review. Disposal tears down live clones and pending late loads. The parent owns the final baseline/hash and diff seal.

## Executed checks

The standalone new Chromium suite passed **7/7** with `node --test --test-concurrency=1 sandbox/content/dressing/dressing.browser.test.cjs` from `gameplay-dev/minotaur-scene`. It covers both rooms' eight real props, measured bounds/grounding, author/run separation, a skinned cat duplicate with unique skeletons, a textured Downloads asset add/transform/ray-pick/duplicate/remove, save and reload after a fresh ephemeral server starts on the same temporary root, canonical stale-sidecar review, component disposal during a delayed GLB request, a synthetic staged-budget boundary, and STOP-button availability while a selected room's item layout fails. The textured asset is a representative 16M-pixel texture model; this does not qualify every catalog entry through the author save/run flow.

The parent integration harness was run once after implementation:

```text
node gameplay-dev/room-assets-round3-20261119/integration-check.cjs pre-review-tests
```

Its raw timestamped group TAP and exit records are in `gameplay-dev/room-assets-round3-20261119/pre-review-tests/`. Engine passed 52/52, scene passed 14/14, and prior sandbox passed 21/21. Content completed with **95 passed, 5 failed** (100 total); overall **182 passed, 5 failed**, so the regression gate is not clean. The five failures are:

1. `late join and room load cannot replace newer run or author room; dispose fences responses` — predicate read `roomId` from a temporarily null debug room.
2. `superseded author failures stay quiet and current failures remain visible` — the final status named Author preview room B while the app room remained A.
3. `older save failure cannot overwrite a newer room or save result` — predicate read `roomId` from a temporarily null debug room.
4. `strict schema and spatial validation rejects exact invalid cases before changing the saved sidecar` — the invalid-validation endpoint returned 422 where this existing test expects 400.
5. `missing-sidecar canonical fixture stays inspectable when current geometry invalidates it; no run starts` — revalidation returned `valid:true` where the test expects `false`.

These are substantive; they are explicitly handed to the required independent review/diagnosis/repair sequence. Historical tests and worker-owned API tests were not edited. The catalog worker reported its focused catalog/API tests passing, including a large binary stream and hash-drift checks. Its exact OS junction/symlink subcase could not run because Windows denied junction creation (EPERM).

## Requirement evidence matrix

| Requirement | Evidence recorded | Status at handoff |
|---|---|---|
| RA-01 preservation | Parent-owned baseline/diff/hash seal still required; no persistent service launch, production room write, or dependency install was made by this implementation | Parent verification pending |
| RA-02 asset truth | `actual-browser-bounds-ash-hall.json`, `actual-browser-bounds-ritual-reversal.json`, matching author/scene screenshots; independent `library-preflight.json` records 646/646 GLBs parsed and rendered | Original eight exercised in both rooms; full technical preflight passed. Human identity, phone limits, and commercial rights are not established |
| RA-03 author journey | `dressing.browser.test.cjs`; desktop screenshots `author-*.png` and `scene-*.png`; textured model transform/pick/duplicate/remove/save/restart/reload | Core journey executed. Missing: meaningful B edit-and-return isolation, empty-room remove-all/reload, and real 32-object boundary browser evidence |
| RA-04 placement diagnostics | `placement-api.test.cjs` and storage validation; test run is in `content.tap` | Fails as listed above. Missing full browser rejection matrix and direct odd-pivot footprint rejection proof |
| RA-05 persistence/boundaries | API suites plus textured A-room close/restart/reload journey | Partial; full test gate failed; two-room restart verification, exhaustive atomic failure evidence, and delayed A-to-B success/error draft-race proof are absent |
| RA-06 pinned run | A/B browser journeys verify frozen run keeps eight while Author has seven; server run response includes frozen entry metadata | Partial; post-restart run pin/reconnect and explicit coin/pouch no-gameplay-mutation browser assertions are not present |
| RA-07 grounding/blobs | Original eight mesh bounds/ground error in both rooms; production contact-blob code; desktop screenshots and 390px no-horizontal-overflow check | Grounding and desktop visuals executed. Missing mobile screenshot and complete moving player/objective/effect blob lifecycle measurements |
| RA-08 lifecycle/resources | Synthetic 512 MiB staged-union case; delayed-fetch component-disposal test; selected-room item-layer failure proves STOP remains enabled | Partial; actual STOP during a held dressing response, failed held response, repeated GPU resource stability, and stale room/save race behavior are not cleanly proven. Related old races fail in the full harness |
| RA-09 existing behavior | Parent harness `results.json` and raw group TAP | **Fail**: 182 pass, 5 fail across 187 checks; no promotion claim |
| RA-10 review package | This report, frozen source/evidence, raw harness logs, source-bound JSON, desktop screenshots | Partial; independent review and parent hash/diff seal remain outstanding; no 390px capture |

## Source files and compatibility

Implementation modules are `sandbox/content/dressing/{client.mjs,storage.cjs,routes.cjs,manifest.json,catalog.private.json,budget.mjs,generate-registry.cjs}` plus additive content-app, route, server, HTML and CSS wiring. `catalog-api.test.cjs` and `placement-api.test.cjs` are owned by the API test worker. Existing room/item files remain the storage compatibility boundary; dressing writes a separate revisioned sidecar. The run records frozen dressing objects and catalog metadata separately from mutable author state.

## Remaining review work

Fix the three old-browser room/save race failures and the two placement API expectation failures without changing protected tests; rerun the full harness; complete any RA evidence the reviewers require; then obtain Grok review, conditional Nemotron diagnosis/Terra repair, and Sol acceptance. The existing `:3222` process remains unactivated. No publication, phone/AR qualification, or rollback/cleanup is included in this handoff.
