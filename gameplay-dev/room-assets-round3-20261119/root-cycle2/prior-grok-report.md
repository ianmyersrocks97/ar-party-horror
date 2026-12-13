# Grok 4.7 terra-cycle1 review

Verdict: **CHANGES REQUIRED**

One user-visible defect. The terra-cycle1 seal, the 227/227 isolated gate, the later test-only restart assertion, and the RA-01–RA-10 behavior otherwise hold. This review does not authorize Sol acceptance, root integration, a phone pass, or a live server.

Reviewer: Grok 4.7. Binding: cwd `D:\AR-Party-Horror` equals git root `D:/AR-Party-Horror` (slash style only). HEAD `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, branch `master`, no remote. No chdir. Proof: `grok-review-terra-cycle1/health.txt`. Parent binding send already delivered to [Haunt — round 2 repair continuation](t3-thread://v2/50b34497-15f3-472e-bf5c-62b0014ba111/mcp:launch:2755c00d8ddf3d73ad4daaa412d47b64ccac27a0560293ed31fbb517eab1b455).

Owned directory only: `gameplay-dev/room-assets-round3-20261119/grok-review-terra-cycle1/`. No source, test, seal, input, git, asset, service, lock, or process changes. No suite rerun. No subagents.

## Finding

### 1. P2 — Review success text says Save stays blocked after validation has already cleared it

- File: `gameplay-dev/minotaur-scene/sandbox/content/dressing/client.mjs` line 119
- Seal SHA256: `c14bb7b040ed7d28e5decac1b0d5cc8b0a214428524d739481b25e98319a29fe` (28244 bytes). Live file matches the seal snapshot.
- Success branch of `$('dressingReview').onclick`, after `validateDraft(draft.objects)` resolves:

```js
recovery=false;
revalidation={stale:false,valid:true,currentRoomRevision:room.revision,diagnostics:[]};
$('dressingMessage').textContent=`Reviewed against room rev ${room.revision}. Save will remain blocked until all placements validate.`;
```

- `save()` on line 106 returns early only while `recovery` is true: `if(recovery){$('dressingMessage').textContent='Review the current room revision and resolve every footprint diagnostic before saving.';return;}`. After the success branch, `recovery` is false, so Save posts the draft.
- The failure branch on the same line is consistent: it keeps `recovery=true` and says `repair draft`.
- Server `revalidate` (`storage.cjs`) treats a draft as stale only when `input.roomRevision !== room.revision`. Review stamps `draft.roomRevision` to the current room revision before `validateDraft`. A valid candidate is therefore not a 409.
- Tests prove the button works and do not check the false clause:
  - `dressing.browser.test.cjs` line 58 waits only for `Reviewed against room rev 1`, then line 59 clicks Save and waits for `Saved dressing revision 2`.
  - Line 151 does the same prefix wait, then issues `PUT /api/dressing`.
  - Neither assertion contains `Save will remain blocked`.
- An author who follows the status line on the recovery path the amendment centers on will treat a validated draft as still unsavable.

Required change:

1. On that success assignment only, say the draft was reviewed against the current room revision, every placement validated, and Save is allowed. Leave the failure sentence and the `recovery` flag behavior as they are.
2. In `dressing.browser.test.cjs` at the line 58 and line 151 success waits, require the corrected sentence and reject `Save will remain blocked`, and keep the existing save assertions.
3. Reseal. Parent integration must rerun the sealed browser file. This review must not, and did not.

No other source change is required by this verdict.

## Seal

Independent check `grok-review-terra-cycle1/hash-verify.json` at `2026-11-20T01:44:23.025092+00:00`. `passed: true`.

| Set | Result |
| --- | --- |
| Source | 16 files. `sourceDrift` empty. Live bytes equal seal snapshots equal `source-manifest.json`. |
| Protected | 107 of 113 baseline files. Owned paths excluded. `protectedDrift` empty. |
| Inputs | 7: `SOL-SPEC.md`, `CONTRACT.md`, `RECOVERY-AMENDMENT.md`, `inventory/local-library.json`, `library-preflight.json`, `measure-library.cjs`, `TEST-OWNERSHIP.md`. `inputDrift` empty. |
| Terra report | `evidence/terra-cycle1/report.md` 10684 bytes, SHA256 `f50fad94223cc9984cc08676b8a6f39eb2080795a3c42596f81ce8812e71f824`. Matches the frozen locator. |
| Luna | 15 historical files. Hash-differ list is exactly the 10 paths below. `onlyTerra` is `scheduler.test.cjs`. `onlyLuna` empty. `luna-sealed` was not rewritten. |

`baseCommit` in the source manifest matches HEAD.

Changed versus luna-sealed:

| Path | SHA256 | Bytes |
| --- | --- | --- |
| `gameplay-dev/minotaur-scene/sandbox/content/app.mjs` | `8cb6a8aa32ca19108cb78fe1883d8d7e7ec3ed03c70f7c163364ed2f98f3ca34` | 21970 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/budget.mjs` | `50881404e692a5292b77f3de396beb0040d746ea6add0055ec2cff0a114fa7a9` | 1567 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog-api.test.cjs` | `1ab3b989435c33f863b86fc0cf05a48f12d490acf8c0181ccd8b1b38ec7024d9` | 13835 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/client.mjs` | `c14bb7b040ed7d28e5decac1b0d5cc8b0a214428524d739481b25e98319a29fe` | 28244 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/dressing.browser.test.cjs` | `0c29c1ac2a0baf2796d7ee0bb08438b143317c612216af21e72ea757b8b576ef` | 80912 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/placement-api.test.cjs` | `ff5223545a1fc87a1394c00b4764b731fff3ea5650ebfb00468b4396d103d47e` | 14014 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/scheduler.test.cjs` | `26c85269f347a9cc3790be398ca5e34889db43634bfdf360b07c6665ec82aa32` | 2664 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs` | `9fb2ada2199e4d3f77ea1ed7c281adb2b6c1953c9f015c6d7ffb6720d94b1557` | 11191 |
| `gameplay-dev/minotaur-scene/sandbox/content/routes.cjs` | `69c72e3d78c1686754d8c62e2a6a54633e63e3c83252f0a2621eda40e079a51c` | 12570 |
| `gameplay-dev/minotaur-scene/sandbox/content/style.css` | `895d886d604871cbb3ed3d70111d065f0f6a7659f3e8a87e3ce53907df091039` | 2400 |

Unchanged versus luna-sealed, still inside the 16:

| Path | SHA256 | Bytes |
| --- | --- | --- |
| `gameplay-dev/minotaur-scene/PREPARED.md` | `ddcdfbceac44cd6a418c834bb78f71e9f4ef1171519ddc67480b93037cd1931a` | 5147 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog.private.json` | `c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f` | 1020697 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/generate-registry.cjs` | `2178ef1b90d1b3c5a21cb502e75d4565e0cd73a233beb22b8249492b191c8753` | 6441 |
| `gameplay-dev/minotaur-scene/sandbox/content/dressing/manifest.json` | `66470b0bc7c4ef9f83360edacdc966c21bfd499b228028bce68012fdf27f5a3a` | 7899 |
| `gameplay-dev/minotaur-scene/sandbox/content/index.html` | `7edd7f9f75b297f87f22368d805205d50010d40d507736fd60efea45c2d7ca3b` | 4768 |
| `gameplay-dev/minotaur-scene/server.cjs` | `a2743c6bd2c629d3ed56a44b9835c1a307eef12ca06966ea3fc0edc5b11f90f1` | 11991 |

Post-gate freeze: the only writer hash that moved after the gate is `dressing.browser.test.cjs`, from `ec0830aa77a0f934f25c5fb3e69eae645c99a64732545b8ecb873cfdb45725dc` (80351 bytes, the hash the gate ran) to `0c29c1ac2a0baf2796d7ee0bb08438b143317c612216af21e72ea757b8b576ef` (80912 bytes). The other nine writer hashes are identical across `source-final-freeze.json` and `source-post-assertion-freeze.json`. `restart-assertion-diff.patch` is 8020 bytes, 16 lines, SHA256 `041f96f190899b4455dfc16006674c32f1c293020cb40a46c0e37dbee6b3bc7f`, and adds a test-only visual compare of id, assetId, position, size, worldBounds, sourceBounds, footprintSize, groundError, meshes, and skinnedMeshes. It does not add a 228th gate test.

## Gate

`evidence/terra-cycle1/isolated-gate-command.log` decoded as 1694 characters. One command per suite, all exit 0:

| Suite | Pass | Window |
| --- | --- | --- |
| engine, `node qualify.cjs` | 52 | 2026-11-20T01:30:27.842Z to 01:31:28.819Z |
| scene | 14 | 01:31:28.821Z to 01:31:58.475Z |
| prior-sandbox | 21 | 01:31:58.475Z to 01:32:33.540Z |
| content | 140 | 01:32:33.541Z to 01:37:17.356Z |

Unique total: 52 + 14 + 21 + 140 = **227**. Fail 0. Skipped 0. Content includes the pre-strengthening `dressing.browser.test.cjs`.

`engine.tap` is a 128-byte UTF-8 trailer stub (`# tests 52`, `# pass 52`, `# fail 0`, `# skipped 0`, `duration_ms 60817.3998`). `engine-full.tap` is the TAP body, 10982 bytes. They are one qualify.cjs run. `tap-rescan.json` `gatePass` 279 adds the stub's 52 to `engine-full.tap`'s 52. Use 227.

`two-room-transform-final.tap` is the post-strengthening run: UTF-16, tests 1, pass 1, fail 0, skipped 0. It is outside the 227.

`tap-rescan.json` `focusedPass` 228 is the sum of pass counts across 69 historical and final focused logs. It is not a suite size. `focusedFail` 14 and `focusedMissingTrailer` empty. Failed files are historical attempts and stay labeled historical: `browser-attempt1`, `browser-attempt3`, `catalog-attempt1`, `coin-attempt1`, `dressing-combined-attempt1` (not ok 30, reconnect), `invalid-apply-attempt1`, `missing-browser-attempt1`, `ownership-attempt2`, `panel-attempt3`, `parse-attempt1`, `reconnect-attempt1`, `stop-held-attempt1`. Finals that are absent from that failed list include `dressing-combined-attempt2` (57/57), `robot-attempt1` (1/1), `client-orders-attempt1` (2/2), `coin-attempt2`, `two-room-attempt2`, and `two-room-transform-final`.

UTF-8 `ok ` scans undercount UTF-16 TAP and spec-reporter logs. Trailers and the command log are the count.

## Catalog

Executed this review: `grok-review-terra-cycle1/catalog-spot.json`. Generated file, schema and counts only. Body lines were not read.

- Schema `haunt-local-catalog/1`. Entries 647. `readyGlb` 646, `requiresConversion` 1, `quarantined` 0. Readiness `ready-local` 646, `requires-conversion` 1.
- Source bytes over 96 MiB (100663296): 0. Source bytes over 32 MiB: 40. Ready-local rows whose `activeBytes` exceed 96 MiB: 6. Those stay eligible. Quarantine is on source bytes, not `activeBytes`.
- Largest source: `sha256:a34454bf5bdbf233c33bf6fde622022bc2d2b13ee841b82585148010231d6e9b` `ice+block+3d+model`, bytes 67289824, activeBytes 109910688, ready-local.
- Second-instance robots, both ready-local: `sha256:e071276d7a74f1166d63f7c1138527b5b4b3efe273402ea04530a5f8d808316c` `robot+3d+model (4)`, bytes 17170980, activeBytes 384839198; `sha256:dff54df8e950ab19f7e3acb86e71d3fdbf8eb5843477de26abfdf6426ada0864` `robot+creature+3d+model`, bytes 15543136, activeBytes 383563930.
- `swapBudget` charges `estimate(id) * count` for visible instances and only the positive count delta for staged. One robot stays under the 512 MiB union (536870912). A second different robot is refused. The robot test requires the first to render and the second to hit budget exceeded with the live scene and missing sidecar unchanged. Per-instance charging of two copies is the approved conservative reading. The comment that a template is charged once is slightly misleading for duplicates. Behavior matches the diagnosis. Residual only.

## Requirements checked

User-approved Sol diagnosis supersedes the rejected Nemotron dispose-on-every-clone advice. Shared geometry, textures, and images are disposed once while clones still own them (`dressing.browser.test.cjs` dispose-once case).

| ID | Assessed result | Evidence class |
| --- | --- | --- |
| RA-01 eight Polyfork assets, both rooms, credits | Met in sealed browser tests and `manifest.json` schema `haunt-room-dressing/1`. Cat sourceSha256 prefix `8575f454`, bytes 1847100. | Inspected source and tests. Gate executed the suite. |
| RA-02 local ready GLB, caps 96 MiB source and 512 MiB active union, heavy above 32 MiB | Met. Largest source is under 96 MiB and ready-local. One decoded heavy robot eligible; a second different robot refused. Client scheduler: 2 small or 1 exclusive heavy, both orders, permit held through parse/decode. | Inspected `budget.mjs`, `scheduler.test.cjs`, catalog spot check. |
| RA-03 server stream cap independent of the client scheduler | Met. `routes.cjs` admits with `heavyAssetLoads>0 \|\| activeAssetLoads>=(heavy?1:2)` before the synchronous increment, aborts on close when the response is not finished, and decrements once in `finally`. Heavy then small is rejected. | Inspected patch hunk and full `routes.cjs`. |
| RA-04 placement, hall bounds, route clearance, saved-stale 409 | Met. Missing canonical fixture stamps current `room.revision`, keeps original offsets, and does not write on GET. Hall anchor `[1,0,1]` yields room bounds for the cat. Separate route case remains hall offset `[1.5,0,0]`, size `.55`, blocker hall to hall-fork. Saved-stale recovery stays 409 until explicit review and a valid save. Validate returns 200, 409 when stale, otherwise 400, with `error` / `code` / `diagnostic`. | Inspected `storage.cjs`, `routes.cjs`, placement and browser tests. |
| RA-05 restart | Met as an ephemeral test server plus the same temp root, both sidecars. Strengthened visual compare executed afterward, 1/1, and is outside the 227. | Inspected diff. TAP inspected. |
| RA-06 reconnect | Met as the retained in-memory manager. A fresh run is a different case and is tested separately. | Inspected tests. Historical `dressing-combined-attempt1` failure is not the final. |
| RA-07 390px author panel, credits, floor error | Met in tests (`scrollWidth`, `groundError<.001`) and in three opened screenshots: `author-panel-top-390-ash-hall.png` (header wraps the long frame id), `author-panel-actions-390-ash-hall.png` (credits, floor error `0.0000m`, Apply/Duplicate/Remove/Review/Save/Reload visible), `dim-grounding-ash-hall.png` (0.1 scene, models, floor, legend visible). CSS delta is the approved mobile header wrap, `overflow-wrap:anywhere`, and `#dressingPanel` `scroll-margin-top:150px`. Native select truncation is the control's own text clip. | Screenshots inspected. Remaining PNGs not opened. |
| RA-08 STOP, epoch, late success and failure | Required pairs are in the sealed tests: held GLB success and failure after STOP plus room switch; success during in-flight dispose; late failure after dispose; stale intake, validation, and save, both outcomes; STOP while held and after the current load fails. Terra's note that the cartesian product is incomplete is an honest residual. | Inspected tests and final TAP trailers. |
| RA-09 dispose unused, keep shared GPU resources | Met. Dispose-unused drops cache entries the live set no longer references. Shared geometry, texture, and image close run once. Nemotron's geometry dispose on every clone stays rejected. | Inspected `client.mjs` and the dispose-once test. |
| RA-10 original five failures | The historical Luna result remains 182 pass / 5 fail: protected browser 14/26/29 and new placement API 43/45. Those are repaired in this seal's tests and included in the 140 content passes. Original protected tests were not edited. | Inspected. Gate log is the execution record. |

`?.25` and `?.18` beside a digit are ternaries (`? .25`), not optional chaining.

## What was read

Executed:

- Binding command recorded in `health.txt`.
- `hash-verify.py` → `hash-verify.json` (16/107/7, report hash, luna differ, isolated-gate `ok` 227).
- `tap-rescan.py` → `tap-rescan.json` (UTF-16 and UTF-8 trailers).
- `catalog-spot.json` (counts, largest, the two robots, gate-log decode, review-assertion lines).
- No test process, no port 0 probe, no 3222/61469/3223, no install.

Inspected, complete current sealed files:

- `app.mjs` (38 lines), `routes.cjs` (52), `style.css` (4), `storage.cjs` (42), `client.mjs` (134), `budget.mjs` (12), `catalog-api.test.cjs` (215), `placement-api.test.cjs` (225), `dressing.browser.test.cjs` (192), `scheduler.test.cjs` (17).
- Unchanged sealed context, full file: `PREPARED.md` (86), `index.html` (11), `generate-registry.cjs` (14), `server.cjs` (181).
- `manifest.json`: schema and cat asset through the first 40 lines. Remainder not printed. The file is hash-equal to luna and to the seal.

Handwritten diffs:

- `evidence/terra-cycle1/handwritten-diff-final.patch`, 172868 bytes, 547 lines, SHA256 `e35ae050a9865cd31c9256c677a079e805c529a0ff06c56e44302439c6795983`. Hunks walked for `app.mjs`, `routes.cjs`, `style.css`, `storage.cjs`, and `budget.mjs`.
- `client.mjs` and the three test files plus new `scheduler.test.cjs` were reviewed as the complete sealed results. Their hunks inside that patch (from the client hunk near line 98 through the new-file hunk at line 528) were not walked as patch text.
- `handwritten-diff.patch`, 172307 bytes, SHA256 `e03f1ef7b669e499ed8e21c26ab976723c039c5023895251f54e125c9f84d507`, is the pre-assertion sibling. The assertion delta was read from `restart-assertion-diff.patch` in full.
- `terra-cycle1/source-diff.patch`, 1356980 bytes, 37056 lines, SHA256 `a639bd6bdb867539028903123322be20842c2cffb66cc199bbd85258036c55d5`. Only the opening `PREPARED.md` hunk was read. The rest is dominated by the generated catalog, which was checked by hash, schema, and counts.

## Residuals that are not findings

- `evidence/terra-cycle1/report.md` title still says the gate result is pending. The body and `isolated-gate-command.log` record 227/227. Clerical. The frozen locator already accepts it.
- `PREPARED.md` still records the historical Luna handoff, 182 pass / 5 fail, and that Sol and the parent seal were outstanding. It is the old note inside an unchanged sealed file.
- Windows file-symlink subcase emits EPERM as a diagnostic. Junction coverage still runs.
- 646 WebGL preflight was not redrawn. Loader, `generate-registry.cjs`, and the catalog were not changed. Client scheduling and dispose did change. Executed draws this cycle are the eight seeds, the largest source, textured clay, cat skins, and the two robots. The other ready-local models were not re-drawn. RA-02 does not require a new 646 run.
- Physical phone, AR, and ports 3222, 61469, and 3223 were not started.
- Not every PNG under `terra-cycle1/dressing-evidence/` was opened. Bounds JSON was not opened.
- RA-08 combinations outside the pairs listed above were not executed as a new matrix.
- `panel-attempt3.tap` failed historically. The same 390 assertions live in the sealed browser file and passed inside the 140 content gate.

## After this verdict

Terra fixes finding 1 only, reseals, and the parent reruns the sealed browser file. Separate native Sol acceptance and a fresh root integration hash remain mandatory. A later PASS of that reseal is still not release authorization.

This review did not edit `client.mjs`, the browser test, or any seal.
