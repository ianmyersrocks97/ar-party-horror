# Metric sandbox section — Astra/Sol contract v1

## User-approved diagnostic substitution — 2026-11-18

Latest clarification: Ian said "In four hours I will have grok usage and until then you can assume it's role" then "No a separate Astra agent can don't over load your context".
Use a SEPARATE Astra diagnostic agent during this temporary availability gap, not the root coordinator.
Root's astra-diagnosis1.md is a preliminary packet for that agent to independently verify and finalize before Terra starts.
At four hours, recheck Grok availability for subsequent diagnostic work; do not interrupt an already productive diagnostic task merely to switch models.

Grok diagnosis failed before execution with HTTP 402: Grok Build usage balance exhausted.
Ian answered "Yes" to: "May I handle diagnosis as Astra, then have Terra repair and Nemotron re-review?"
Astra now owns the bounded written diagnostic specification. Terra implements it, tests run,
Nemotron independently re-reviews, Sol independently accepts the section, then Astra integrates.
This supersedes only the unavailable Grok diagnostic assignment. No credit purchase or Grok retry.
Preserve all remaining gates, ownership, three-cycle limit, and original game/mapping work.

## User-directed role amendment — 2026-11-18

Ian said: "Let's switch nemotron and grok for positions. The review is taking quite sometime and I think it will lag out".
This supersedes the reviewer/diagnostician assignments below and in the
original attachment. New sequence: Sol -> Luna -> NVIDIA Nemotron independent
review; on substantive findings Grok 4.7 diagnoses -> Terra repairs -> tests
-> Nemotron re-review -> Sol acceptance -> Astra integration. The three-cycle
limit, test requirements, source contract and ownership remain in force.
The pending Grok review was cancelled by task_cancel before replacement.
No Grok verdict was present when cancellation was requested.
Use a bounded review brief; the existing 76 passing checks are evidence, not
a substitute for inspecting actual code. Ruflo returned generic/heuristic
routing; Ian's explicit role selection governs. Configured NVIDIA Nemotron
3.5 Lightning is selected for the first replacement review.

Approved by Astra after Sol discovery, 2026-11-18. Source brief: Ian's attached AR_Horror_Haunt_Development_Multi_Agent_Orchestration.md. This is the metric sandbox and portable existing Minotaur R1_LEARN slice, not full haunt or physical AR completion.

## Target and ownership

Existing dirty master at 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, D:/AR-Party-Horror, no remote. Existing local scene http://127.0.0.1:3222, mapper http://127.0.0.1:61469/map, separate house http://192.168.0.7:3000. Preserve existing processes and dirty work. Controlled sequential handoff: Luna implementation, Grok review, only upon findings Nemotron diagnosis then Terra correction, Grok re-review, Sol acceptance, Astra integration. Maximum 3 repair cycles per finding group. No unrelated edits, installs, asset downloads or public deployment.

Luna owns new gameplay-dev/minotaur-scene/sandbox/** and bounded additive edits to minotaur-scene/server.cjs (routes/storage), index.html (navigation), PREPARED.md (new ownership). This explicitly supersedes older PREPARED ownership for those edits only. Existing scene.mjs, bridge.test.cjs, scene.browser.test.cjs, qualify.cjs remain unchanged. All minotaur engine/fixture/server/controls, assets/vendor, host, reconstruction and phone remain unchanged. Parent owns this evidence directory. Tests may emit their own result files.

## Frozen additive contract

Schema `haunt-metric-sandbox/1` is an adapter envelope, not a replacement for reconstruction/room_package.py RoomPackage `1.0`.

- roomId: safe stable ID; frameId: 64 lowercase hex immutable frame identity; revision: nonnegative safe integer.
- units: `meters`; metersPerUnit: 1; coordinateSystem: `right-handed; +X right; +Y up; -Z forward`; origin [0,0,0] at documented floor reference.
- matrixConvention: row-major nested 4x4, column vectors, left multiplication; roomToARWorld: null. Scale validation means authored dimensions only. tracking.readiness: simulated.
- visualGeometry primitive descriptors, independent collisionGeometry and occlusionGeometry AABBs; explicit bounds and actor clearance.
- anchors [{id,label,position:[x,y,z]}]; placements map existing graph node ID to anchor ID.
- resolvePlacement(room,nodeId): copied metric point or structured room/frame/role diagnostic, never fallback coordinates.
- Simulated pose: frameId, source simulated-node, playerId, sequence, sampledAtMs, position, quaternion rotation, status. Resolve authoritative snapshot node IDs; no independent gameplay state or extra socket. Discrete movement and existing same-node witness rules remain unchanged.
- Lifecycle validate/load -> ready -> running -> completed/stopped -> disposed. STOP terminal; replay requires fresh authoritative session. Layout change must not clear terminal STOP. Release listeners/resources on dispose.
- Pure finite geometry queries for contains, segment intersection, LOS. Validate allowed spawn/anchor clearances and graph routes. Debug LOS must not change creature detection rules.
- No estimated reconstruction relabeled meters, no AR identity transform, no physical scale/alignment/geolocation claims.

## Required result

1. Add navigable `/sandbox` to existing Minotaur scene; retain original `/` behavior and visible authoritative controls iframe.
2. Original authored meter room: floor, walls with real doorway gap, furniture obstacle, distinct visual/collision/occlusion collections, 1m reference cube and two markers exactly 2m apart. Two genuinely different arrangements preserving existing graph and behavior; validate route/obstacle clearance.
3. Author placements: select named point, finite XYZ edit, visibly apply, Save, reload, restore same point. Show unsaved, invalid and revision conflict feedback. Dedicated sandbox data directory; no map output writes.
4. Fixed API/layout allowlists, bounded request size, optimistic revisions, atomic save. Reject bad frames/versions/numbers/roles/duplicates, out-of-bounds or colliding placements, traversal. Failed saves preserve last valid file.
5. Overlays for names, routes, forbidden nodes, collision/occlusion, LOS, actual simulated player pose and authoritative state.
6. Same existing B2-09 R1_LEARN behavior in both arrangements: two distinct offerings, uninterrupted same-node witness, actual 3-second held delivery, completion, terminal STOP, fresh replay. No new full-haunt win, combat, economy or narrative changes.

## Sources and acceptance IDs

- MS-01: attached brief 0.1–6, section 3/Gate A: preserve architecture/mapping and metric frame.
- MS-02: section 3: room geometry, pose, overlays and scale checks.
- MS-03: sections 4/6: named placements and two-arrangement portability.
- MS-04: section 6/Gate B: diagnostics, replay and executed tests.
- MS-05: sections 0.7–15/5/Gates C–E: gates, ownership, versioned evidence.
- B2-09-R1: sim/part2/b2-09-minotaur/index.js, existing gameplay-dev/minotaur/engine.js + fixture.js + tests; preserve 2-delivery development slice. sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md remains a draft; do not turn open designs into locked rules. Creature source sim/monster-graph/index.js.
- AUTHOR-01: user asks for 3D space to place and structure things; saved editable placements are required.

## Verification and evidence

Node is C:/Program Files/nodejs/node.exe. Reuse D:/coach-live/node_modules/playwright. No e2e framework/config exists; preserve existing exact browser tests. Use a dedicated test data root and ephemeral test ports, never live saved sessions. Save raw TAP logs, exit codes, timestamps and source hashes. Run:

```
cd gameplay-dev/minotaur
node qualify.cjs
cd ../minotaur-scene
node --test --test-reporter=tap --test-concurrency=1 bridge.test.cjs scene.browser.test.cjs
node --test --test-reporter=tap --test-concurrency=1 sandbox/contract.test.cjs sandbox/storage.test.cjs sandbox/portability.test.cjs sandbox/browser.test.cjs
```

Cover actual HTTP/Chromium save-reload, two layouts, missing/bad placements, scale, boundary/clearance collisions and LOS, stale revisions, STOP, fresh replay, cleanup, desktop and 390px. Existing raw scene baseline passed 14/14 before changes. Old qualify.cjs intentionally retains historical prepared-hash mismatch detection; don't overwrite its baseline or claim it passes after authorized routing edits. Record authorized differences separately and preserve protected original behavior/asset hashes.

Deliver actual diff against preserved baseline, source hashes, requirement matrix, test commands/logs, rollback, limitations. Review receives source requirements and code, never just a coder narrative. No promotion until Grok PASS and independent Sol acceptance.

## Licensing decision

Use original primitive geometry (no third-party room or model acquisition). Reuse vendored Three.js MIT and existing licensed assets only with current notices/attribution intact. Local Three.js, camera-helper and motion-source MIT texts and Polyfork CC BY 4.0 credits inspected by Astra. No new dependency. Reconstruction/license selection remains untouched.

## Availability and routing evidence

Astra active. Native Sol gpt-6.1-sol successfully completed discovery. Luna gpt-6-luna and Terra gpt-6.1-terra are exposed native models, still require actual invocation. T3 Grok provider enabled and local model cache advertises grok-4.7; actual review invocation remains required. OpenCode config lists NVIDIA nemotron-3.5-lightning-30b-a3b and nemotron-3.5-super-vl-120b-a12b; diagnosis invocation only if review fails. Ruflo hooks_route returned unmatched generic coder suggestion; hooks_model_route suggested sonnet heuristically. Explicit user model pipeline overrides generic recommendation; no silent model substitution.
