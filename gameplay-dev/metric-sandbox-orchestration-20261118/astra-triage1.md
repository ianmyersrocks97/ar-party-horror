# Astra reconciliation for Grok diagnosis

Target: D:/AR-Party-Horror, existing dirty master base 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76. No remote/public deploy. Current local scene :3222 is NOT updated. Do not restart live processes. CONTRACT.md governs; current role amendment: Nemotron reviews, Grok diagnoses, Terra repairs. No implementation promotion yet.

## Correct the review record

Nemotron returned CHANGES REQUIRED. Its report is preserved unchanged at nemotron-review1/review.md, but several claims are unsupported or incorrect:

- Both-layout full R1 browser execution ALREADY passed. Read sandbox/browser.test.cjs and luna-final-tests.tap: two actual clients, pickups, movement, real 3.2s pointer holds, two deliveries in B and again A, STOP and fresh isolated session. Engine 52 + original scene 14 + new sandbox 10 = 76 passing checks. These do not prove rendering or race correctness.
- expanded(box,r) leaves Y unchanged and expands X/Z, opposite the review assertion.
- Ephemeral test ports and temporary data were authorized; only existing live processes were protected.
- Frozen contract requires reload/restore feedback, not a separate discard button. Do not invent a new blocking UI requirement.
- Review line ranges do not match these compact source files. Cite actual source functions/real lines.
- Engine offering field is carriedBy (verified engine.js:477,725), so current use is correct; do not change to carrierId.

## Verified root probe

Run node triage-probe.cjs in this directory (already executed exit0); raw output triage-probe.json.

1. contract.cjs box() omits type. app.mjs rebuild only draws type==='box'. Eight of nine authored visuals (all walls/furniture) are skipped. Collision/occlusion debug wireframes mask missing visual geometry. Fix descriptors/renderer coherently and assert actual scene geometry, including overlays disabled.
2. Missing placements.hall produces raw TypeError before structured validation, because route checking dereferences unresolved position before validating mappings. Unknown role key is accepted. Validate complete allowlisted mappings before any route resolution; preserve atomic-save/revision behavior.

## Source-backed defects requiring your diagnosis and regression plan

3. app.mjs ignores placements map: routes, player/creature/offering markers, pose, LOS and author form find anchors directly by graph node ID. Contract resolvePlacement supports rebinding. Make a VALID nonidentity binding fixture (for example swap two allowed anchor IDs together with corresponding mapping to preserve geometry); ensure rendered positions and author edits follow resolved anchors, honor all XYZ coordinates. Current simple hall->hall-fork probe is rejected for route clearance, so it is NOT runtime proof of valid rebinding.
4. rebuild clears/disposes overlays but retains playerMarkers, creatureMarker and offeringMarkers references. updateSnapshot repositions detached disposed meshes and does not re-add them. Toggles, author edits, layout changes therefore lose live markers. routeObjects array also accumulates removed refs. Inspect and require actual scene membership/visibility regression.
5. Async setInterval fetch has no session generation, monotonic ordering, STOP latch or disposal guard after awaits. Old session response can overwrite fresh session/STOP, overlapping responses can regress state, and pending init/load/save can mutate after dispose. Diagnose minimal bounded guards and deterministic deferred-response tests. Do not change original authoritative engine.
6. LOS selection updates can leave stale labels/line; pure geometry APIs do not validate finite inputs. Confirm relevant contract gaps before prescribing scope.

Deliver concise root cause, exact repair scope, targeted tests, and dispositions of reviewer claims. Do not re-run broad discovery or the entire 76-test suite for diagnosis; existing evidence is available. No source edits. Write grok-diagnosis1/diagnosis.md. Terra will implement after your report. Max three corrective cycles, currently zero.

Ownership for future Terra: sandbox/** and bounded additive server.cjs/index.html/PREPARED.md only. Original minotaur engine, scene.mjs, bridge tests, assets/vendor, host, phone and reconstruction protected (85 hashes). Parent owns this evidence directory. Node C:/Program Files/nodejs/node.exe; Playwright D:/coach-live/node_modules/playwright.
