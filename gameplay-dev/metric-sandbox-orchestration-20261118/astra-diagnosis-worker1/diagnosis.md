# Separate Astra diagnosis — actionable handoff to Terra

Verified 2026-11-18 against `D:/AR-Party-Horror`, dirty `master`, HEAD `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no remote. Latest CONTRACT amendments govern. This is independent diagnosis, not implementation approval or Sol acceptance. Zero corrective cycles used. No production source edits, downloads, installs, commits, or existing live-process changes.

## Evidence and corrections to the preliminary packet

Three file-based probes completed with exit 0. `pure-results.json`, `browser-results.json`, `browser.log`, `session-results.json`, and `source-hashes.json` are colocated. Run from repository root with `C:/Program Files/nodejs/node.exe` and the full path to `probe.cjs`, then `browser-probe.cjs`, then `session-probe.cjs` in this directory. Browser probe used real Chromium/Three.js and the real scene server on ephemeral port 53156, private `browser-data/`, intercepted snapshot responses and a read-only diagnostic appendix to the served app module. It did not edit the module on disk or test authoritative gameplay. Session probe evaluated exact server source with deferred backend readiness and stub network surfaces; its concurrency/shutdown results are deterministic controlled scheduling evidence, not real-socket load testing. All created real server/browser resources were closed. Source hashes capture reviewed files.

Existing evidence remains valid: 52 engine + 14 original scene + 10 sandbox checks passed. Reading `sandbox/browser.test.cjs` confirms actual two-client, two-delivery, 3.2-second held delivery execution in B and again A, plus STOP and fresh isolated replay. Do not describe that coverage as missing or rerun broad discovery. These checks do not prove the scene markers remain attached.

Correct Nemotron's record: clearance expands X/Z, leaving Y unchanged; `applyPoint` already checks all XYZ bounds; no contract requires pairwise anchor separation or a separate discard button; `carriedBy` matches engine.js:477,725. Ephemeral test servers are permitted. Its reported source line numbers and missing sandbox gameplay coverage are inaccurate. Preserve the original review unchanged and attach these corrections.

Two corrections to root's preliminary repair packet: adding `type` to fixed layout metadata without compatibility handling would invalidate previously saved layouts, because `validateRoom` compares visualGeometry to the base verbatim. Recognizing existing box descriptors in the renderer is the smallest compatible fix. Also, identity-bound pose data already preserves Y through `position.slice()`; it is rendered markers/routes/labels/LOS that discard Y, while pose becomes wrong under nonidentity binding. `losLabel` is an internal diagnostic string, not currently visible DOM text.

## D1 — authored walls and furniture do not render

**Verified:** `contract.cjs:9` box helper emits `{id,min,max,kind}`; `app.mjs:16` draws only `type==='box'`. Both layouts omit eight of nine authored visuals. Actual Three geometry contained only floor, grid and reference cube. `missing-visuals-overlays-off.png` records the scene with debug overlays disabled.

**Smallest fix:** render every approved AABB primitive using the existing descriptor shape, or add an explicit backward-compatible normalization. Keep independent collision/occlusion arrays and doorway gaps. Do not make existing saved placement files unreadable merely to add a type tag.

**Regression:** both layouts' actual scene meshes must contain each authored wall/furniture/floor ID with correct dimensions and positions while overlays are off; reference cube and 2m markers remain. Save with the pre-fix descriptor schema, then load successfully after repair. Scene instrumentation may expose actual meshes; no substitute renderer.

## D2 — runtime bypasses placement bindings and visual elevation

**Verified:** routes, form/edit selection, players, creature, offerings, pose lookup and LOS directly search anchor ID by graph node ID in `app.mjs` (`rebuild`, `fillForm`, `applyPoint`, `updateSnapshot`). Browser contract has no resolver. Swapping hall/hall-fork anchor IDs AND their bindings preserves route geometry; raising the bound hall to Y=.4 validates in both arrangements. Fixture is `valid-rebound-room.json`. In Chromium, expected hall point `[2,.4,2]` became form/pose `[5,0,2]`, player `[5,1,2]`, creature `[5,.75,2]`, offering `[5.34,.55,2.3]`.

**Smallest fix:** one equivalent browser/server resolver contract for every logical-role lookup, returning copied metric positions or room/frame/role diagnostic; no fallback coordinates. Form role selection and Apply edit the bound anchor. Selection styling and forbidden-role labels follow role bindings. Preserve XYZ and add explicit visual height offsets relative to anchor Y; route/LOS endpoints and labels must also follow it. Keep authoritative gameplay untouched and retain `carriedBy`.

**Regression:** accepted nonidentity fixture in both layouts; assert actual player/creature/offering mesh and route/LOS endpoint coordinates, pose, correct selected form, Apply/Save/reload changes to the bound anchor only. Include an identity-bound nonzero-Y case so elevation is tested independently of rebinding.

## D3 — rebuild retains references to removed/disposed meshes

**Verified:** `rebuild` clears/disposes `overlays` but retains marker maps, creatureMarker and losLine. `updateSnapshot` then reuses detached objects. Chromium showed player/creature/offering `attached:true` before a collision toggle and all `false` afterward; routeObjects grew 12→24. LOS diagnostic remained `clear` after disabling. When a player becomes unavailable, updateSnapshot also has no branch removing an old LOS line (source-only finding).

**Smallest fix:** reset all refs when clearing, or keep dynamic meshes in a separate owned group. Rebuild immediately from current snapshot, remove obsolete offerings, clear route refs, dispose owned resources once. Clear line and diagnostic when disabled, player/selection unavailable, fresh session starts or snapshot is unusable.

**Regression:** real scene membership, visibility and positions before/after toggles, role selection, Apply, Save/reload and layout switch; repeated rebuild must not accumulate refs. Include disconnect/empty snapshot and disposal ownership checks.

## D4 — mapping validation occurs too late; malformed geometry queries succeed

**Verified:** `validateRoom` traverses routes before validating required mappings: missing hall throws raw TypeError; unknown `placements.invented` is accepted. Geometry helpers accept malformed points: `contains(bounds,[])===true`, LOS with NaN reports clear. `contract.mjs` duplicates those unchecked helpers. Storage validates before atomic write, so its basic preservation/revision design is sound.

**Smallest fix:** validate the mapping container and exact own role keys, string known-anchor values and fixed forbidden bindings before route resolution. Return structured stable codes; do not access `.position` on failed resolver results. Reject malformed/nonfinite vectors and malformed/inverted boxes consistently in exposed pure query APIs. Preserve permitted shared anchor bindings and existing clearance semantics; no invented pairwise separation rule.

**Regression:** missing/unknown/invalid mappings through pure and HTTP save paths, structured diagnostics and unchanged last-valid bytes/revision on rejection; keep stale revision/traversal/size protections. Matching CJS/ESM malformed and finite boundary/intersection/LOS cases.

## D5 — asynchronous results outlive their operation/session/disposal

**Verified in Chromium with deferred responses:** overlapping interval polls applied older non-STOP snapshot at=2 after STOP at=3; a response requested for the old session applied after successful fresh-session replacement; a delayed snapshot mutated state after dispose. `load`, `save`, `init` and `freshSession` likewise have no post-await generation/disposal checks (those paths are source-only conclusions). Late save can replace newer edits or a new selected layout. Source has no terminal STOP latch.

**Smallest fix:** operation/session generations with disposal invalidation and cancellation; serialize polling or enforce request order. Check ownership after awaited fetch AND body parsing before state/DOM/scene mutation. Protect layout/edit generation from late load/save responses, while handling a successfully committed save's revision coherently (do not silently overwrite later edits or cause avoidable revision conflicts). Single-flight fresh session; retain existing usable session on failure and surface errors. STOP remains latched for its authoritative session across layout changes and only a successfully created new session resets it. Disposal cancels work/listeners/observer/timer/RAF and cannot recreate scene resources.

**Regression:** deterministic delayed old-session response, out-of-order STOP/non-STOP, delayed load after newer choice, delayed save after newer edit/layout, duplicate fresh action, failure during fresh creation, delayed init/load/save/poll after dispose. Assert state and actual scene/DOM, not only RAF count. Retain full R1 two-layout test and terminal STOP/fresh replay semantics.

## D6 — pending session creation escapes cap and shutdown

**Verified with controlled server-source scheduling:** POST checks ready Map size then asynchronously inserts. Twelve requests before readiness produced twelve 201 sessions, no limit response. Closing while one creation was pending never closed that backend; its later readiness returned 201 and registered a session after closure (snapshot handler then returned 200).

**Smallest fix:** reserve and own pending+ready slots before creating backends; total ≤8, release reservation on failure, reject new work once closing. Track and close every created backend including pending readiness, prevent insertion after close, and await shutdown completion. Keep changes confined to sandbox lifecycle. Existing retained sessions have an hour age policy and eight-session cap: retaining old stopped sessions is compatible and existing replay tests expect them readable. Client deletion/retirement is not mandatory; clearly report the limit and document lifetime without deleting another client's witness session.

**Regression:** concurrent creates with delayed readiness, rejection/cleanup on readiness failure, close during pending creation and post-close requests; verify created backend close counts and no late registration. Retain stopped-session readability after fresh replay.

## Ownership and verification handoff

Terra owns `sandbox/**` plus bounded sandbox-only additions in `server.cjs`, navigation `index.html`, and `PREPARED.md` if needed. Preserve original engine/fixture/controls/scene/tests/assets/vendor/host/phone/reconstruction and the 85 protected hashes. No existing :3222/:61469/:3000 restart. Add only bounded sandbox documentation needed to explain meters/axes, simulated pose, save/reload and session lifetime; no framework/dependency/assets.

After repairs, run targeted regressions then the CONTRACT commands: minotaur qualify; original bridge and scene browser tests; all sandbox tests (including new files). Preserve raw TAP/exit codes/screenshots and a D1–D6 resolution/diff report under sandbox/evidence/terra-cycle1. Do not overwrite the old original-scene prepared-hash baseline: authorized routing changes cause its known mismatch, which must be distinguished from behavioral test failures. Parent packages hashes/diff and invokes Nemotron re-review then independent Sol acceptance before Astra integration. Maximum three corrective cycles. This diagnosis authorizes that existing handoff only; it does not mark the section accepted or live.
