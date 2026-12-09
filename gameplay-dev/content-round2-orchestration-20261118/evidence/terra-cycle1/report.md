# Terra cycle 1 audit matrix

Target: D:/AR-Party-Horror, dirty master base 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, no remote. The existing scene URL remains :3222/sandbox/content. Only ephemeral test servers were used; no live activation, physical phone, staging, commit, or deployment. The 390px capture is Chromium emulation.

| Diagnosis item | Implementation and evidence |
| --- | --- |
| F1 released pending begin | Input IDs and per-actor cancel watermarks; local pointer intent is recorded before awaiting; browser deferred-begin and cancellation matrix; `repair.test.cjs` identity/lease tests. |
| F2 H9 bank/double completion | Cast elapsed belongs to its input; ward loss pauses; banisher cancellation resets; common guarded completion and all three current confirmations; `repair.test.cjs` H9 pause/cancel/expiry/confirmation and exact time tests. |
| F3 worn Garlic | Wearer and owned instance required; drop clears wear; deployed records survive item movement; reducer and both-room UI tests. |
| F4 logical movement | Adjacency uses role IDs; metric resolution uses placements; validated nonidentity room and browser transforms in both rooms. |
| F5 rebuild/dispose | All world meshes disposed before rebuild; owned observer, interval, listeners, requests and renderer have cleanup; debug exposes object/geometry/material/GPU counts; deferred-begin resource test. |
| Typed commands, stale/duplicate/join bounds | Exact envelopes and per-command payloads, bounded retry map (4096 entries, rejects new commands at cap), stale generation before dedup, mismatch rejection; `repair.test.cjs` protocol and `http.test.cjs` admission/cap tests. |
| Holds/expiry/confirmation | 1500ms hold lease, 350ms UI renewal, expiry at boundary before renewal, read-time tick; explicit current-input confirmation, H7 and H9 distinct-current-participant confirmation; timing and cancellation tests. |
| Async/STOP/fresh/dispose | Run/actor/epoch/revision guard, per-run terminal latch, single-flight fresh, failure retains current run, release on termination; async browser tests defer poll, command, join, load, save and disposal. |
| Manager | Per-scene-server lazily created content manager, 16-run cap, close fencing and independent close; HTTP tests plus original lifecycle retest. |
| Reconnect | Tab-scoped token, resume increments connection epoch, 5s DEV connection lease observed on request, heartbeat on state requests, best-effort disconnect, old epoch rejected; HTTP and actual browser reload Investor test. |
| Pinned configuration and B link | State endpoint returns pinned room/layout; active scene resolves pinned objects, author room and draft remain separate; browser B-only share and Save/fresh checks. |
| Transforms/effects | Primitive actor/objective, world/owned/dropped item, and deployed-effect objects; UI tests assert actual positions, both saved frames and valid nonidentity bindings. |
| Six classes and three items | Both-room real UI class and item test; original reducer tests cover capacity/drop, pools, discovery/re-pick, durations, cost/cooldown and suppression; six cooperative journeys each pick up and use a relevant item. |
| Provenance/omissions | D209 status explicitly distinguishes locked damage concept and DRAFT timing/uses; DEV text names H6, H7 and H9 omitted systems. |
| Candidate Apply and layout root | Candidate validates prior to draft mutation and uses room clearance; root keys exact, versioned atomic save; delayed-save and invalid-Apply browser tests plus storage tests. |

Concrete groups: (1) exact timing both rooms in `repair.test.cjs`, (2) browser cancellation matrix and reducer input IDs, (3) H9 ownership tests, (4) UI and reducer effects, (5) HTTP/reducer/storage tests, (6) deferred response browser tests, (7) pinned/transform/resource tests, (8) six cooperative journeys plus original regression commands below.

Evidence limitations for reviewer: the automated matrix includes representative delayed request and cancellation schedules, but does not exhaust every possible ordering of every command and every browser event. The three-scenario journeys and focused UI effects are local Chromium clients, not a physical AR/phone qualification. Full boss AI, physical gesture tracking, complete haunt campaigns, and a live process restart are outside the frozen scope. No independent acceptance or promotion is claimed here.

Commands from `gameplay-dev/minotaur-scene` (Node `C:/Program Files/nodejs/node.exe`):

```
node --test --test-reporter=tap --test-concurrency=1 sandbox/content/browser.test.cjs sandbox/content/http.test.cjs sandbox/content/runtime.test.cjs sandbox/content/storage.test.cjs sandbox/content/repair.test.cjs
node --test --test-reporter=tap --test-concurrency=1 bridge.test.cjs scene.browser.test.cjs
node --test --test-reporter=tap --test-concurrency=1 sandbox/browser.test.cjs sandbox/contract.test.cjs sandbox/http.test.cjs sandbox/portability.test.cjs sandbox/storage.test.cjs sandbox/terra-cycle1.test.cjs
```

From `gameplay-dev/minotaur`: `node qualify.cjs`. Logs and exit code files in this directory retain both failures and reruns. Screenshots: `authoring-1280.png`, `authoring-scene-1280.png`, `authoring-390.png`, `authoring-scene-390.png`, and six scenario-room captures.

## Final refrozen gate

Source and test edits were explicitly refrozen before these runs and were not changed afterward. Parent captured the gate-start source/protected manifest; the parent owns the final hash comparison and seal. Raw TAP and companion exit-code files:

| Gate | Raw output | Result |
| --- | --- | --- |
| Content, all current tests | `content-refrozen.tap` / `content-refrozen.exit` | 70 passed, 0 failed, exit 0 |
| Original engine | `original-engine-refrozen.tap` / `original-engine-refrozen.exit` | 52 passed, 0 failed, exit 0 |
| Original scene | `original-scene-refrozen.tap` / `original-scene-refrozen.exit` | 14 passed, 0 failed, exit 0 |
| Original sandbox | `original-sandbox-refrozen.tap` / `original-sandbox-refrozen.exit` | 21 passed, 0 failed, exit 0 |

The original total is 87/87. Earlier unsuccessful or overlapping runs remain in this directory as history, including the original VM lifecycle failure and its targeted passing retest after the lazy-manager correction. `refrozen-source-hashes.txt` is a worker observation, not the parent's seal. The final desktop capture was scrolled to the top before capture; phone-width images are emulated. No live or physical-phone result is claimed. Parent still must seal and send this frozen set to the independent re-review and acceptance gates.

