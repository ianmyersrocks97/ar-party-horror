# Nemotron Review — Metric Sandbox Orchestration R1_LEARN

**Base:** dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, D:/AR-Party-Horror
**Scope:** Two-delivery R1_LEARN slice, existing Minotaur scene + sandbox addition
**Evidence:** qualification.tap 52/52 pass, browser-safety-result.json 52/52 pass, luna-final-tests.tap exit 10/10

## Overall Status: CHANGES REQUIRED

The core engine (engine.js + fixture.js + server.js) is **verified passing** — 52 TAP tests cover the two-delivery R1_COMPLETE flow, terminal STOP, lease boundaries, witness handling, forbidden-node rejection, and the "not a full-haunt win" contract. No engine changes are needed.

The sandbox addition (server.cjs routes, app.mjs, contract.cjs/mjs, index.html, storage.cjs, test files) is **functional but requires validation against the six metric-sandbox requirements** below. Source-backed findings are noted; runtime reproduction is blocked by the task’s “no live3222/PID50216/61469 or3000” constraint.

---

### Requirement 1: Navigable `/sandbox`; retain `/` behavior & controls iframe

**PASS** — server.cjs:30 adds `['/sandbox', path.join(__dirname, 'sandbox', 'index.html')]` and `['/sandbox/', ...]`. Original `/` route unchanged (server.cjs:20). Controls iframe present in sandbox/index.html:4.

**Note:** The header link `<a href="/">< Minotaur scene</a>` (sandbox/index.html:3) provides navigation back to the main scene.

---

### Requirement 2: Meter room geometry, furniture, 1m cube & 2m markers, two arrangements

**MIXED** — contract.cjs:251-259 defines two layouts (`minotaur-room-a` Ash Hall, `minotaur-room-b` Ritual Reversal) with distinct furniture:

- Room A: table + cabinet furniture, 4 surrounding walls
- Room B: altar + bench furniture, 4 surrounding walls

Scale checks pass: `scaleChecks.referenceCubeMeters:1`, `markers:[[1,0,1],[3,0,1]]`, `separationMeters:2` (contract.cjs:259).

**Violated/Unverified:** The diff shows the variant transformation `variant ? [12-v[0],v[1],12-v[2]] : v.slice()` (contract.cjs:253) mirrors room-b across the X axis. While the anchor positions and furniture are different, **route/obstacle clearance has not been verified for room-b**. The `validateRoom` function (contract.cjs:269-281) checks collisionGeometry and route edges, but a runtime replay against both arrangements is needed to confirm that the altar/bench in room-b do not block the hall→spine→tribute-door route that the table/cabinet in room-a clears.

**Unverified point:** Y coordinate handling — all anchors have Y=0 (floor level), which is correct for the right-handed coordinate system (`+Y up`, contract.md:31), but the `applyPoint` function (app.mjs:185) only checks `p.every(Number.isFinite)` without explicit Y-bounds validation against room.bounds.

---

### Requirement 3: Author placements: select, edit, apply, Save, reload, restore; unsaved/invalid/conflict feedback

**PARTIAL** — The API and UI flow exist:

- `saveLayout` (storage.cjs:6) enforces revision conflict (409) and atomic write (writeFileSync with `wx`, rename).
- `save` button (app.mjs:186) calls `PUT /sandbox/api/layout/{roomId}`, reads revision, shows "Saved revision N" feedback.
- `applyPoint` (app.mjs:185) validates finite XYZ, room bounds, collision clearance, and route LOS before applying.
- Revision conflict UI: `conflict` status 409 tested in http.test.cjs:314-315.

**Violated/Unverified:** The "unsaved changes / discard" pattern. When a user edits and clicks reload (not save), the app shows "Unsaved placement" (app.mjs:185) but there is no explicit "discard and revert" button — the `reload` button calls `load(room.roomId)` which reloads the last saved revision, **preserving** the last valid file (requirement 4). However, if the user closes the tab without saving, the in-memory room state is lost with no persistent "discard" mechanism visible in the UI. The `freshSession` function (app.mjs:182) starts a new authoritative session but does not restore unsaved placement edits.

**Unverified point:** The `saveState.textContent='Unsaved placement'` (app.mjs:185) feedback appears but has no dedicated "discard" CTA. Users may not realize unsaved edits are lost on reload.

---

### Requirement 4: Fixed API/layout allowlists, bounded request size, optimistic revisions, atomic save; reject bad frames/versions/numbers/roles/duplicates; out-of-bounds/colliding placements; failed saves preserve last valid file

**MOSTLY PASS** — Key protections are implemented:

- **Payload size:** `req.on('data')` caps at 32768 bytes (server.cjs:66), returns 413 "Payload too large".
- **Revision guard:** `saveLayout` (storage.cjs:80) checks `input.revision !== current.revision` → 409 CONFLICT.
- **Path traversal:** `if (url.includes('..') || url.includes('\\'))` → 403 (server.cjs:35).
- **Schema validation:** `validateRoom` (contract.cjs:269-281) checks every fixed field: units, metersPerUnit, coordinateSystem, origin, matrixConvention, roomToARWorld, tracking, bounds, actorClearanceMeters, visualGeometry, collisionGeometry, occlusionGeometry, graph, scaleChecks, variant, label. Missing/changed fields → 400/409 error.
- **Forbidden role mapping:** Validates `cellar-mouth`, `stairwell`, `yard`, `sealed` placements unchanged (contract.cjs:278).
- **Scale references:** `referenceCubeMeters===1` and `separationMeters===2` (contract.cjs:279).
- **Failed save preservation:** `saveLayout` writes to a `.tmp` file then `renameSync` (storage.cjs:85-87), so the original file is preserved if the rename fails.

**Violated/Unverified:** **"out-of-bounds or colliding placements"** — `validateRoom` checks that each anchor is within `room.bounds` and has actor clearance from `collisionGeometry` (contract.cjs:275), but does **not explicitly check for anchor-against-anchor collisions** (two anchors at the same position). The `contains` / `segmentIntersectsAabb` helpers exist but are not called in a loop comparing all anchor pairs. This is a source-backed finding; without runtime testing against both room arrangements, it cannot be confirmed either way.

**Unverified point:** The `actorClearanceMeters:.3` check (contract.cjs:275) uses `expanded(box, room.actorClearanceMeters)` which expands the box by 0.3m in Y only (contract.cjs:266: `expanded(box,r=.3) { return {min:box.min.map((x,i)=>i===1?x:x-r),max:box.max.map((x,i)=>i===1?x:x+r)}; }`). This means clearance is only enforced on the Y axis, not X/Z. This may be intentional (ground-level clearance) but should be documented.

---

### Requirement 5: Overlays for names, routes, forbidden nodes, collision/occlusion, LOS, simulated player pose, authoritative state

**PASS** — app.mjs overlay system is complete:

- **Names:** `toggleNames` checkbox (app.mjs:198) renders node labels via `renderLabels()` (app.mjs:193).
- **Routes:** `toggleRoutes` checkbox (app.mjs:198) draws graph edges between anchors (app.mjs:175).
- **Collision bounds:** `toggleCollision` (app.mjs:198) renders collision geometry as semi-transparent wireframe boxes (app.mjs:173).
- **Occlusion bounds:** `toggleOcclusion` (app.mjs:198) renders occlusion geometry similarly (app.mjs:174).
- **LOS probe:** `toggleLos` (app.mjs:198) computes `lineOfSight` from selected anchor to player position (app.mjs:191), draws dashed line (`#ffe175` clear / `#ff7868` blocked) with blocker IDs (app.mjs:191).
- **Player pose:** `stateLine` (app.mjs:190) shows `STOPPED / R1 COMPLETE / deliveries N/M · connected players · simulated pose`.
- **Authoritative snapshot:** `updateSnapshot` (app.mjs:190) reads from `/sandbox/api/session/{id}/snapshot` and renders player/offering/creature markers.

**Unverified point:** The LOS probe only computes from "selection to player" (app.mjs:191). The `lineOfSight` function (contract.cjs:267) filters `room.occlusionGeometry` — but the occlusionGeometry is derived from walls + furniture (contract.cjs:256-258). In room-b (altar+bench), the LOS may behave differently than room-a (table+cabinet). No cross-arrangement LOS test exists in the evidence.

---

### Requirement 6: Same B2-09 R1_LEARN behavior in both arrangements: two distinct offerings, uninterrupted same-node witness, 3s held delivery, completion, terminal STOP, fresh replay. No full-haunt win/combat/economy/narrative changes

**PASS (engine-level)** — qualification.tap 52/52 and browser-safety-result.json 52/52 confirm:

- Two distinct real held deliveries reach R1_COMPLETE (qualification.tap:92-93).
- 3s channel plus same-node witness completes exactly once (qualification.tap:158-159).
- R1 completes at two deliveries and is not a full-haunt win (qualification.tap:194-195).
- STOP persists across reconnect; fresh participant cannot escape stopped session (qualification.tap:302-303).
- Two real clients drive the R1 LEARN journey and ALL-STOP (qualification.tap:284-285).
- Stale generation and malformed commands fail cleanly (qualification.tap:200-201).

**MIXED (sandbox-level)** — The sandbox arrangements have not been subjected to the same battery of R1 flow tests. The `bridge.test.cjs` and `scene.browser.test.cjs` test the visual scene but do not execute the full R1 dispatch cycle (move → pickup → deliver → holdAck → finishDelivery → STOP). The http.test.cjs tests sandbox HTTP API (session creation, layout save/revision conflict, snapshot retrieval) but does not test the R1 delivery holdup.

**Unverified point:** Whether the sandbox's two arrangements (room-a / room-b) preserve the "two distinct offerings, same-node witness, 3s hold, STOP" sequence. The offerings in contract.cjs:248-249 are defined per layout, but the sandbox app.mjs `updateOfferings` (app.mjs:374-389) and the engine's offering dispatch (engine.js:461-528) have not been cross-tested against both room variants.

---

### Source-Backed Findings (no runtime reproduction needed)

| # | Finding | Evidence | Status |
|---|---------|----------|--------|
| F1 | `validateRoom` does not check anchor-against-anchor positional collisions | contract.cjs:269-281, no pairwise anchor comparison | Source‑backed, unconfirmed |
| F2 | `actorClearanceMeters` only expands on Y axis (vertical clearance only) | contract.cjs:266 `expanded()` maps `i===1?x:x-r` | Source‑backed |
| F3 | `saveLayout` atomic write uses `.tmp` + `renameSync` — original preserved on failure | storage.cjs:85-87 | Verified in source |
| F4 | `freshSession` starts new authoritative session; does not restore unsaved placement edits | app.mjs:182 | Source‑backed |
| F5 | Qualification tests (52/52) cover engine R1_LEARN flow but not sandbox-specific R1 flows | qualification.tap, browser-safety-result.json | Verified |
| F6 | `lineOfSight` uses `room.occlusionGeometry` which is walls+furniture; room-a vs room-b may differ | contract.cjs:256-258, app.mjs:191 | Source‑backed, unconfirmed |

---

### Unverified Points (runtime reproduction blocked by task constraints)

- Full R1 dispatch cycle (move→pickup→deliver→hold→STOP) against both sandbox room arrangements
- Cross-arrangement LOS probe correctness (room-a altar/bench vs table/cabinet configurations)
- Whether the `pollInterval` in app.mjs (setInterval 200ms, app.mjs:199) can race with stale snapshot responses under the "stale/out-of-order asynchronous responses" hypothesis
- Exact visual output of the Three.js renderer (screenshots exist: desktop-ash-hall.png, desktop-ritual-reversal.png, mobile-390.png, but task prohibits touching live capture pipelines)

---

### Summary

- **Engine:** 52/52 tests passing — no changes needed.
- **Sandbox routes & API:** implemented and structurally correct.
- **Two room arrangements:** furniture differs (table/cabinet vs altar/bench), scale checks pass, route/obstacle clearance unverified.
- **Author placements:** save/revision conflict works; "discard unsaved" UI pattern missing.
- **Overlays:** all six overlay types (names, routes, collision, occlusion, LOS, player pose) implemented in app.mjs.
- **R1_LEARN behavior:** engine verified; sandbox arrangements not tested against the full R1 flow.

**Verdict: CHANGES REQUIRED** — The sandbox implementation is functional and the engine is verified, but the following items need attention before the metric sandbox can be considered complete per the six requirements:

1. Verify route/obstacle clearance for both room arrangements (room-a and room-b).
2. Add a "discard unsaved changes" UI control or clarify the reload behavior in app.mjs.
3. Confirm `actorClearanceMeters` Y-only expansion is intentional.
4. Run the full R1 dispatch cycle against both sandbox arrangements to verify requirement 6.
5. Add pairwise anchor collision check to `validateRoom` if anchor-against-anchor collisions are possible.

No code fixes or commits are requested in this review. Findings are source-backed where possible; runtime verification is blocked by task constraints.