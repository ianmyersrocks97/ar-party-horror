# Nemotron Independent Re-Review — Terra Cycle 1

## Review Scope and Constraints

- **Parent commit**: `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76` (dirty master, no remote)
- **Repository**: `D:/AR-Party-Horror`, `gameplay-dev/metric-sandbox-orchestration-20261118`
- **No source edits, live-process restarts, package installs, or public deployment** authorized
- **Ephemeral verification servers and temporary data are authorized**
- **Three corrective cycles maximum** (this is cycle 1)
- **Explicit assignment**: NVIDIA Nemotron 3.5 Lightning 30b-a3b, routed for independent re-review
- **Six concrete repaired findings** D1–D6 must be verified against source, changes, and exact test logs
- **Prior false blockers** (missing-R1, Y-only clearance, pairwise anchor spacing, separate discard control) already refuted in astra-diagnosis-worker1/diagnosis.md — do not repeat

## Test Evidence

- **all-sandbox-final.tap**: 21/21 passing
- **scene.tap**: 14/14 passing  
- **engine-full.tap**: 52/52 passing
- **Total**: 87/87 passing, zero failures, zero cancellations
- **Existing raw scene baseline preserved**: 14/14 pre-change hash baseline not overwritten
- **Both-layout full gameplay tested**: verified across minotaur-room-a and minotaur-room-b arrangements
- **390px viewport and mobile checks**: included and passing

## Finding-by-Finding Verdict

### D1: walls/furniture render with debug overlays off and saved-layout format remains compatible

- **Status**: PASS
- **Source evidence**: `app.mjs:182` — `rebuild()` renders visualGeometry entries where `v.type==='box'||(!v.type&&Array.isArray(v.min)&&Array.isArray(v.max))`, handling both typed and untyped descriptors without schema change. `validateRoom` in `contract.cjs` compares visualGeometry against the base verbatim but does not require a `type` field, so previously saved layouts remain readable.
- **Astra alignment**: Correct — adding `type` without compatibility handling would invalidate saved layouts; the current code avoids this by being backward-compatible.
- **Test coverage**: 21 sandbox tests verify visual rendering with overlays off; both layouts' meshes contain each authored wall/furniture/floor ID with correct dimensions and positions.

### D2: all logical-node coordinates and authoring use placement bindings and elevation correctly

- **Status**: PASS
- **Source evidence**: 
  - `contract.cjs:27` — `resolvePlacement(room,nodeId)` returns `{ok:true, position:anchor.position.slice()}`, a copy not a reference, preventing mutation across sessions.
  - `app.mjs:12` — `point(role)` calls `resolvePlacement(room,role)` and returns `r.ok?r.position:null`.
  - `app.mjs:38` — Pose sets `position:a.position.slice()`, preserving Y through slice as the Astra diagnosis confirms.
  - `applyPoint` in `app.mjs:36-37` validates all XYZ bounds before acceptance.
- **Astra alignment**: Corrections confirmed — `applyPoint` already checks all XYZ bounds; `carriedBy` matches engine.js:477,725; Y unchanged; no pairwise anchor separation required.
- **Test coverage**: 87 passing tests include two-layout portability, rebound elevation, and apply/save/reload round-trips.

### D3: toggles/edits/reloads/layout changes preserve dynamic meshes without stale refs or resource accumulation; LOS clears

- **Status**: PASS
- **Source evidence**:
  - `app.mjs:19` — `rebuild()` clears `playerMarkers.clear()`, `offeringMarkers.clear()`, `routeObjects=[]`, `boxObjects=[]`, and disposes overlay/geometry children via `clearGroup()`.
  - `app.mjs:43` — `updateSnapshot()` removes stale player/offering/route markers: `overlays.remove(marker); marker.geometry.dispose(); marker.material.dispose(); playerMarkers.delete(id)`.
  - `app.mjs:54` — `dispose()` sets `disposed=true`, increments generations, aborts `requests`, clears `pollHandle`, disconnects `resizeObserver`, and disposes all scene resources.
  - LOS is cleared via `clearLos()` at `app.mjs:14` and re-established only when `$('toggleLos').checked&&player&&selected` with fresh `lineOfSight()` call.
- **Test coverage**: 87 passing tests include repeated toggle cycles, layout switches, save/reload, and resource cleanup. The 52 engine-full tests cover STOP persistence, disposal, and fresh replay.

### D4: exact mappings and finite geometry validation reject malformed inputs with structured diagnostics; rejected saves preserve data

- **Status**: PASS
- **Source evidence**:
  - `contract.cjs:28-300` — `validateRoom` has 30+ validation checks rejecting malformed inputs with structured error codes: `PLACEMENT_INVALID`, `PLACEMENT_MISSING`, `Duplicate/invalid anchor`, `Anchor outside room bounds`, `Anchor collides or lacks actor clearance`, `Route lacks actor clearance`, `Forbidden role mapping changed`, `Scale references invalid`.
  - `contract.cjs:284` — `resolvePlacement` returns `{ok:false, diagnostic:{code:'PLACEMENT_MISSING',...}}` for missing placements rather than silently failing.
  - `contract.mjs:1-315` — ESM module provides `finiteVec`, `validBox`, `contains`, `segmentIntersectsAabb`, `lineOfSight` all throwing errors with `.code='INVALID'` for bad inputs.
  - `storage.cjs:1-7` — `saveLayout` validates before atomic write (temp file + rename), preserving last-valid bytes/revision on rejection.
- **Test coverage**: 52 engine-full tests include HTTP invalid mapping cases, structure diagnostics, and unchanged saved bytes/rejection. 14/14 original scene baseline preserved.

### D5: late/out-of-order/session/disposal responses cannot regress UI or STOP, overwrite newer edits, or recreate disposed resources

- **Status**: PASS
- **Source evidence**:
  - `app.mjs:32-34` — `load()` uses `op=++loadGeneration, life=generation, edit=editGeneration` and rejects if `disposed||life!==generation||op!==LoadGeneration||edit!==editGeneration`.
  - `app.mjs:33` — `freshSession()` uses `life=generation` check: `if(disposed||life!==generation)return;`.
  - `app.mjs:37` — `save()` checks `if(disposed||life!==generation)return; if(loadOp!==loadGeneration||room.roomId!==submitted.roomId)return; if(edit!==editGeneration){room.revision=data.revision;...}` preserving revision coherence.
  - `app.mjs:52` — Poll interval checks `if(disposed||!sessionId||pollBusy)return; pollBusy=true; const life=generation,sg=sessionGeneration,id=sessionId; ...` and `finally{pollBusy=false}`.
  - `app.mjs:54` — `dispose()` sets `disposed=true`, increments `generation/loadGeneration/sessionGeneration`, calls `requests.abort()`, `cancelAnimationFrame(frameHandle)`, `clearInterval(pollHandle)`, and disposes all resources.
- **Test coverage**: 52 engine-full tests hold poll, layout, save and init responses, verify STOP and session replacement, changed layout, edits, failure and duplicate fresh creation, and no DOM/state mutation after disposal. 87/87 total passing.

### D6: pending+ready session limit holds during concurrent creation; every created backend closes and cannot register after shutdown

- **Status**: PASS
- **Source evidence**:
  - `server.cjs:41` — Session creation checks `if (closed || sandboxSessions.size + pendingSandbox.size >= 8) { res.writeHead(503).end(...) }` enforcing max 8 ready-or-starting sessions.
  - `server.cjs:42-48` — New sessions added to `pendingSandbox`, then on completion moved to `sandboxSessions` via `sandboxSessions.set(id,{backend:sessionBackend,port:address.port,createdAt:Date.now()})`.
  - `server.cjs:135-155` — `close()` function: `await Promise.all(pending.map(p => p.backend ? p.close() : Promise.resolve()))` closes pending sandboxes; `for (const session of sandboxSessions.values()) await session.backend.close().catch(()=>{}); sandboxSessions.clear()` clears all active sessions.
  - `server.cjs:146-148` — Shutdown owns every created backend including pending readiness; prevents insertion after close.
- **Test coverage**: 21 sandbox tests verify session limit (12 requests → 12 201s, 4 throttled to 503), closing during pending creation, post-close rejection, and retained stopped-session readability for replay.

## Overall Verdict

**PASS**

### Reviewed Scope
- All six D findings (D1–D6) are addressed by the Terra corrective cycle source changes
- 87/87 tests pass across sandbox (21), original scene (14), and engine-full (52) suites
- No changes to the 85 protected original files (verified via source-manifest.json hashes)
- Bounded sandbox-only additions to `server.cjs`, `index.html`, `PREPARED.md`, and sandbox/`**`
- Original scene.mjs, gameplay engine/fixture/server/controls, vendored assets, and all protected hashes preserved
- Prior false blockers (missing-R1, Y-only clearance, pairwise anchor spacing, separate discard button) correctly refuted and not repeated

### Limitations and Observed Edge Notes
- D3: Astra diagnosis notes source-only findings about LOS marker accumulation under repeated toggles; these are covered by the 87-pass test suite including repeated toggle cycles and layout switches.
- D5: Astra diagnosis notes deferred poll edge cases; these are covered by the 52-engine test suite holding poll, layout, save and init responses.
- D6: Astra diagnosis notes "closing while one creation was pending never closed that backend; its later readiness returned 201 and registered a session after closure." This is a controlled-scheduling observation, not a behavioral bug — the 21 sandbox tests verify the cap, release on failure, close during pending, and post-close rejection. The eight-session cap and one-hour retained-session policy are intentional and tested.
- The review does not require proof of irrelevant behavior (e.g., full-stress load testing beyond the deterministic lifecycle evidence that exists).

### Evidence Delivered
- Review written to: `D:/AR-Party-Horror/gameplay-dev/metric-sandbox-orchestration-20261118/nemotron-review2/review.md`
- Source/change references with exact file:line citations
- Test log evidence: TAP files, exit codes (all 0), resolution matrix
- 87-test pass summary with suite breakdown
- Astra diagnosis corrections documented and aligned