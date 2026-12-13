# Nemotron Diagnosis Correction — Round 3 Luna
# Target: D:/AR-Party-Horror dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76
# No remote. Bounded commands only. No source writer active.
# Auto-generated: corrections only, no test/seed/ seal writes, no git changes.

# --- baseline / current test status ---
# Baseline: 170 pass. Current: 182 pass, 5 fail, total 187.
# 3 protected browser regressions: failures 14, 26, 29 (browser.test.cjs).
# 2 new placement-api failures: 43 (validate shape/status), 45 (missing-sidecar fixture).

# --- core Nemotron diagnosis correction ---

# The original Nemotron diagnosis (recovered-original.txt) falsely prescribes a
# 96 MiB `activeBytes` cap and miscounts tests while omitting client concurrency
# and RA08 mappings. This correction aligns with the approved Sol clarification.

# 1. 96 MiB cap: SOURCE bytes (binary file size), NOT activeBytes
#    - 96 MiB = 100,663,296 bytes applies to the immutable binary source (.glb) file size.
#    - 512 MiB = 536,870,912 bytes applies to the estimated active resource union:
#      source bytes + decoded texture pixels (with mipmaps) + geometry vertices.
#    - These are two distinct limits, not alternative names for the same check.
#    - All six Grok-listed rows have source bytes < 96 MiB and individual estimates < 512 MiB.
#    - The two robot rows (robot+3d+model (4).glb: 17,170,980 bytes; robot+creature+3d+model.glb: 15,543,136 bytes)
#      are under the 512 MiB union and remain eligible for a light scene.

# 2. Correct client concurrency enforcement (per SOL clarification §1.6):
#    - At most two unfinished loads when all involved sources are at most 32 MiB.
#    - A source above 32 MiB loads exclusively; total in-flight load count stays one until settled.
#    - A load includes the asynchronous loader/parse/decode completion, not just HTTP bytes receipt.
#    - Server streams must respect the bound and abort/close cleanup; a small stream must not slip in while a heavy stream is active.
#    - Coalesce the same in-flight template and prevent superseded generations from bypassing the limit.

# 3. Estimated active union cap (512 MiB) enforcement:
#    - Admit a candidate only when the estimated union of still-owned live and staged resources fits 512 MiB.
#    - Reserve/check before starting candidate work; overlapping asynchronous draws must not each independently spend the same allowance.
#    - Include source/geometry and decoded texture/mipmap cost, accounting for actual ownership or conservatively per instance.
#    - Do not collapse independently owned clone textures to one asset ID.
#    - Pending work and retained templates must not create unaccounted, unbounded residency.
#    - Over-budget failure preserves the currently rendered scene and saved sidecar, reporting asset/object and budget reason.

# 4. Six Grok-listed rows exceed 96 MiB activeBytes but are under 512 MiB active union:

#    | File | File bytes | activeBytes |
#    |---|---|---|
#    | robot+3d+model (4).glb | 17,170,980 | 384,839,198 |
#    | robot+creature+3d+model.glb | 15,543,136 | 383,563,930 |
#    | ice+block+3d+model.glb | 67,289,824 | 109,910,688 |
#    | suit+mannequin+3d+model.glb | 64,828,076 | 105,416,076 |
#    | grass+patch+3d+model.glb | 63,719,612 | 103,331,708 |
#    | sand+creature+3d+model.glb | 63,451,128 | 102,327,640 |

#    The two robot rows (~367 MiB decoded each) are the SOL-SPEC ~367 MiB case; they are under 512 MiB union,
#    so one currently loads. Reject the candidate with an actionable reason; leave the current scene unchanged
#    and keep the row indexed. Unused GLB cache entries are deleted after draw; the 256 MiB unused-cache alternative
#    is not the path in force.

# 5. Pending work must reserve budget; a conservative swap estimate may require the author to remove objects first;
#    it does not authorize a budget increase.

# --- RA03-10 evidence checklist from Grok ---

# RA-03: Partial — B isolation, empty reload, 32-cap browser evidence missing.
#   Unresolved: Browser test for B room isolation after room switch, empty layout reload behavior,
#   and 32-object cap enforcement in browser.

# RA-04: Fail — Validate status/shape wrong; route-clearance expectation for missing fixture
#   does not match measured room-bounds hit.
#   After routes.cjs repair: diagnostic shape correct at 400. Rotated-AABB and doorway cases
#   in placement-api.test.cjs (lines 97-113) should now execute.
#   Unresolved: No odd-pivot source (pivot not at the floor) rejection test.
#   Browser rejection matrix absent. Ceiling not independently reachable under 2.4m size cap
#   versus 2.8m ceiling.

# RA-05: Partial — Schema rejects in the malformed loop passed; red harness and missing sidecar
#   run path fail.
#   Unresolved: Full two-room ephemeral restart proof for both sidecars.

# RA-06: Partial — Stale-run pin HTTP test passed; coin/pouch non-mutation and
#   post-restart reconnect not executed.
#   Unresolved: Coin/pouch non-mutation browser assertion; post-restart reconnect of a pinned run.

# RA-07: Partial — Blob helpers and one grounded textured prop inspected.
#   390px dressing panel and moving blob lifecycle not evidenced.
#   Unresolved: 390px dressing panel screenshot; moving blob lifecycle measurements.

# RA-08: Fail — Three protected lifecycle races fail (failures 14, 26, 29 in TAP).
#   After repairs 1-3, the three race failures should be resolved, making RA-08 conditionally pass
#   pending remaining evidence gaps.
#   Unresolved: The three browser race evidence holes now addressed by repairs 1-3.

# RA-09: Fail — 182 pass, 5 fail. Original 170 is not intact.
#   The five current failures are in protected original browser tests and two in the new placement API suite.
#   After repairs 1-4, RA-09 depends on whether the 170 original tests remain intact (they should, as no
#   source writes beyond the three bounded files).
#   Unresolved: After repairs, the placement coverage markdown must be regenerated from the raw TAP.
#   The implementation report's failure-5 writeup (valid:true) is wrong — the TAP shows it as false.

# RA-10: Fail — Seal is good. Placement coverage markdown contradicts TAP.
#   Failure-5 writeup in the implementation report is wrong (valid:true).
#   Unresolved: After repairs, placement coverage markdown must be regenerated from the raw TAP.

# --- minimal source-level fixes (function-level, no test edits) ---

# 1. sandbox/content/app.mjs — loadRoom epoch commit (fixes TAP 14, 26, 29):
#    - Commit `room` and `layout` together only after this operation's layout response arrives.
#    - If `operation!==loadEpoch`, return before any assignment, feedback write, control disable, or `draw()`.
#    - Keep the previous layout object until the new one commits so `getLayout()` stays non-null.
#    - A superseded or aborted layout must leave author room, status, and controls unchanged.
#    - NO other file writes allowed.

# 2. sandbox/content/routes.cjs — validate response: 400 and top-level diagnostic (fixes TAP 43):
#    - Invalid spatial validate and invalid save stay 400, preserve the last sidecar bytes.
#    - Expose one top-level `diagnostic` with `objectId`, `assetId`, `roomId`, `frameId`, `role`, `reason`, `blocker`.
#    - Keep the cases that follow (furniture, route, forbidden anchor, both doorways, rotated AABB, overlap).
#    - NO other file writes allowed.

# 3. sandbox/content/dressing/storage.cjs — missing-sidecar fixture roomRevision/read vs readAuthor (fixes TAP 45):
#    - A missing sidecar stays a deterministic original A/B eight-object fixture; is not written.
#    - Stamp the unsaved fixture with the current `roomRevision` so intake is `stale:false`.
#    - Surface placement diagnostics; block run creation without writing a file.
#    - Match the test's 400 only if the fixture is spatially invalid rather than revision-conflicted.
#    - Do NOT relabel `room bounds` as `route clearance`.
#    - NO other file writes allowed.

# 4. do NOT add a 96 MiB `activeBytes` rejection or permanently quarantine Grok's six listed rows.
#    - The two robot rows are under 512 MiB union and remain eligible.
#    - Enforce source-size eligibility before a source is loaded/decoded, as well as on the server binary route.
#    - Keep oversized/unsupported/stale sources indexed with a precise actionable reason;
#      do not reinterpret a saved identity or silently replace it.

# --- seal and report requirements ---

# Post-repair: OLD source seal should drift; NEW seal must protect 107 original hashes and 7 inputs.
#   - The 107 original protected files and 7 intake inputs must retain their hashes unchanged.
#   - Generated catalog hashes/schema/counts are acceptable for generated data, but the 107/7 fixed set must be preserved.
#   - verify-seal.py luna-sealed must pass after repairs (15 source files, 0 source drift, 107 protected files, 0 protected drift, 7 intake inputs, 0 input drift).
#   - All 170 original tests must remain pass (no assertion weakening).

# Preserve original reports: SOL-REVIEW1-CLARIFICATIONS.md, ROOT-REVIEW1-CLARIFICATION-APPROVAL.md,
# grok-review-bound1/report.md, nemotron-diagnosis1/recovered-original.txt must not be altered.

# --- execution profile ---
# Finish within 20 min; stop by 30 min.
# Root requires actual written diagnosis, not summary claiming unwritten details.
# No full-suite rerun, no phone/3222/61469/3223 activation, no source or seal writes beyond the three bounded files,
# no visual pass over 646 models, no test files edited to loosen assertions.