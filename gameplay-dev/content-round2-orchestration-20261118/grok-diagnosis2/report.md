# Terra cycle 2 repair contract — Sol C1-01..C1-03

Recorded 2026-11-19. Diagnostician: Grok. Repository `D:/AR-Party-Horror`, dirty master `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no remote. Current source `gameplay-dev/minotaur-scene/sandbox/content/**`. This contract repairs only the three current residuals. Original F1–F5 stay closed. Do not reopen review2 claims.

Scope stays 3 DEV objectives (`H6-02.light-ritual`, `H7-01.three-seals`, `H9-01.name-and-wards`), 6 T1 classes, 30 stable instances in each of 2 rooms. No full haunt, no new locks, no physical-phone claim, no live activation. `3222` stays untouched. Ephemeral `port: 0` servers only.

Sealed cycle1 manifest: 15/15 file hashes matched at the start of this diagnosis and again after this report was written. See `probes/source-hash-check.json`. No source, git, dependency, or live-process change was made.

## C1-01 — gameplay retry cap blocks STOP and release

Priority 1. `runtime.cjs:41`.

`command()` accepts a signature into `this.seen` only after a successful dispatch, and `newSession()` clears that map (`runtime.cjs:5`, `:6`). The cap check is:

`if (this.seen.size >= 4096) throw Error('Command retry capacity reached')`

That check runs after shape, stale generation, connected-participant, payload schema, value, and duplicate checks, and before `tick()` and the `switch`. `stop` and `release` are ordinary arms of that switch. There is no client `cancel` type. `cancel()` (`runtime.cjs:21`) is internal. `release()` (`runtime.cjs:20`) calls it only after the command has entered the switch. `disconnect()` (`runtime.cjs:14`) calls `cancel()` directly and does not consult `seen`.

`routes.cjs:16` authenticates the bearer token, actor, and connection epoch, then calls `entry.runtime.command(input)`. A bad credential returns 401 before the runtime. The cap is not enforced a second time in the route.

Executed pure probe `probes/c1-01-pure.cjs` → `probes/c1-01-results.json`:

- One cached `begin` plus 4095 distinct `boss-contact` commands fills `seen` to 4096 while a hold is live.
- The next contact, `stop`, and `release` each throw `Command retry capacity reached`. `seen` stays 4096. Lifecycle stays `RUNNING`. Hold stays `hold-1`. Watermark stays 1. The rejected commands are not inserted.
- The same saturated runtime still returns `Stale generation`, `Connected participant required`, `Duplicate command mismatch`, and `Invalid payload shape` for those cases. An exact duplicate still returns the current snapshot.
- Calling `release()` and `stop()` directly, bypassing `command()`, cancels the hold and stops the run. `disconnect()` still clears the hold and leaves lifecycle `RUNNING`. The methods are fine. The dispatcher gate is the defect.
- Because the throw happens before `tick()`, a rejected release does not expire the hold as a side effect. The client STOP button (`app.mjs:30`) calls `release()` and then `command('stop')`, so both server commands fail at the cap. Local `activeInput` is cleared. The server hold remains until a later `tick()` or `disconnect()`.

### Repair

Keep the 4096 cap and the current check order for gameplay commands. After the duplicate check, apply the cap only when `type` is not `stop` or `release`.

Store terminal signatures in a second `Map`, `terminalSeen`, maximum 64 entries. Lookup a duplicate in `seen` and then `terminalSeen`. On a terminal insert at 64, delete the oldest `terminalSeen` key only, then set the new signature. Never delete a `seen` entry to make room. `newSession()` clears both maps. A thrown dispatch still does not insert.

`stop()` and `release()` stay the implementations that run after admission. `cancel()`, `disconnect()`, and tick expiry stay outside the cache. Do not add an unauthenticated stop path. Do not admit `confirm`, `begin`, `renew`, `move`, `contact`, or any other gameplay type at the cap. Keep the gameplay error string `Command retry capacity reached`.

The residual bound: a terminal `commandId` evicted from the 64-slot map can be submitted again. `stop` replay is idempotent once `STOPPED`. A replayed `release` is still schema-checked and can only raise the watermark or cancel a matching hold. Gameplay dedup is unchanged.

### Preservation

- Shape, stale generation, connected actor, payload schema, exact-duplicate snapshot, and mismatch rejection stay ahead of the cap. The probe table above is the regression matrix.
- `seen.size` never exceeds 4096. `terminalSeen.size` never exceeds 64.
- `disconnect()` at a full gameplay cache still cancels the hold without stopping the run.
- HTTP 401 for a missing, foreign, or wrong-epoch credential still happens before `command()`, including when `seen` is full.
- Filling the cache requires legitimate accepted commands. Do not seed `seen` by hand in the acceptance test.

### Acceptance

Add a runtime test that fills 4096 legitimate commands, then asserts the matrix in the probe: gameplay rejected, `stop` reaches `STOPPED` and clears holds and item/deployed effects, a second stop is harmless, `release` at the cap clears the matching hold and updates the watermark, and stale, foreign, disconnected, malformed, duplicate, and mismatch cases keep their current errors. Assert both map sizes. Add one HTTP check that a wrong-epoch or missing bearer stop stays 401 and does not stop a full cache. Run the existing content tests plus the original 87. Do not treat this diagnosis as that run.

## C1-02 — Apply / Save / Reload never reach the canvas

Priority 1. `app.mjs:10`, `:17`, `:20`, `:32`, and `content/index.html`.

`draw()` always chooses `runRoom || room` and `runLayout || layout`. `init()` loads the author room and then `newRun()`, which pins `runRoom` and `runLayout` from the new READY run. From that moment the only `#stage` canvas is the pinned run. Apply mutates the author `layout` instance and calls `draw()`. Save and Reload update the author layout. The canvas rebuilds from the pinned objects, so the marker does not move.

The status string says `author preview rev N` while showing the pinned scene (`app.mjs:14`). That text is not a second view. `index.html` has Apply, Save, and Reload and no scene selector. The control inventory is in `probes/c1-02-03-results.json`.

Executed headless Chromium probe `probes/c1-02-03-browser.cjs` on a private `port: 0` server:

- READY, room A, `r2-d209-01` marker stays `[1.9, 0.53, 2.25]` after Apply, Save, and Reload. Draft offset becomes `[0.08, 0.15, 0.25]`. Feedback reads `Applied: 2.08, 0.15, 2.25m`. Status becomes `item rev 0 | author preview rev 1`.
- Switching the author room to B changes `getLayout().roomId` to `minotaur-room-b` and leaves `getRoom().roomId` and the marker on room A.
- After two clients join and Start, lifecycle is `RUNNING` and the same Apply leaves the marker at `[1.9, 0.53, 2.25]` while feedback again reports `2.08, 0.15, 2.25m`.

The pinned-run behavior is what `browser.test.cjs` line 21 already requires: Apply and Save leave the marker, and Fresh isolated replay then shows the saved placement. Keep that default.

### Repair

Add one select in the placement editor, `#sceneView`, default `run`, options `Active run` and `Author preview`. Reuse the existing label/select styling.

`draw()` in `run` mode keeps today's sources, owner/drop role resolution, actors, deployed effects, and objective markers. `draw()` in `author` mode uses the author `room` and `layout` only. Place each of the 30 instances at the authored role plus offset plus the existing `+0.38` mesh lift. Do not apply runtime owner positions. Do not draw run actors, effects, or objective cones into the preview, so a room B draft cannot show room A participants.

Apply, Save, Reload, author room change, and the view select call the same `draw()`. Apply still validates and commits the draft before drawing. Save still writes the author layout and still refuses to copy it into `runLayout` / `runRoom`. Reload still loads the saved author room. Changing `#sceneView` only redraws. It does not change `runId`, `state`, `terminal`, actor, token, or pinned revisions.

Pinned status stops calling the pinned canvas an author preview. Author mode status names the author room, draft revision, and `frameId`, and still shows the run lifecycle so STOP remains visible. Keep the substrings existing tests match: `READY`, `RUNNING`, `Applied:`, and `Saved revision`.

`getRoom()` continues to return the pinned room when a run exists. `getMarkers()` continues to return whatever the current view drew. Default remains Active run, so current marker assertions stay on the pinned scene.

### Preservation

- Active run on READY and RUNNING keeps pinned transforms, actors, revisions, and terminal lifecycle across Apply, Save, Reload, and author room changes.
- Fresh isolated replay still builds the next run from the saved layout, which is why its marker changes today.
- B-only `?run=` links still resolve the pinned B room.
- One `world` group. A toggle disposes and rebuilds through the existing `draw()` cleanup. Counts stay bounded. No second renderer and no retained preview meshes.
- Author Apply collision, bounds, and newer-draft save behavior stay as they are.

### Acceptance

On READY and on RUNNING, in both rooms, with Active run selected: Apply and author room change leave pinned marker positions, run id, item revision, and lifecycle unchanged. Select Author preview: the `r2-d209-01` marker for offset `[0.08, 0.15, 0.25]` on room A renders `[2.08, 0.53, 2.25]`. Save and Reload show that saved point. Switching the author room shows that room's resolved markers and frame, distinct from the pinned room where the anchors differ. Toggle back to Active run: the original pinned transforms, participants, revisions, and a STOPPED lifecycle are still there. Assert mesh positions and the frame label, not only feedback text. Run this beside the existing line 21 test without pointing new screenshots at `evidence/terra-cycle1/`.

## C1-03 — disposed and superseded failures still write the page

Priority 2. `app.mjs` continuations. `dispose()` (`:34`) sets `alive = false`, increments `epoch`, and aborts the shared controller. Success paths already use that fence. Several error paths do not.

Executed aborts in `probes/c1-02-03-results.json`:

- Held author GET for room B, then `dispose`: status changes from the READY label to `signal is aborted without reason`.
- Held author PUT, then `dispose`: `#feedback` changes from the Apply line to `signal is aborted without reason`. Status stays.
- Held joined `damage` command, then `dispose`: status changes to `signal is aborted without reason`.

Source inventory, same file:

| Site | Current fence | Required |
|---|---|---|
| `loadRoom` success `:12` | `alive` and `loadEpoch` | Keep. On failure, rethrow only when that same operation is still current. |
| Room `onchange` catch `:22` | none | Writes status only if `loadRoom` rethrows a current failure. |
| Reload catch `:32` | none | Same load fence. Current failure still reaches `#feedback`. |
| Save success `:32` | `alive`, author room, `loadEpoch` | Keep, including the newer-draft revision merge. |
| Save catch `:32` | none | Suppress when disposed, room changed, or a newer save exists. Current failure still sets `#feedback`. |
| Join success `:24` | `alive`, run id, `epoch` | Keep. |
| Join catch `:24` | none | Use the same run id and `epoch`. Declare them where the catch can read them. |
| `command()` success `:16` | `accept()` | Keep. Return no state when `accept` rejects. |
| Command catches `:25–27`, `:30`, `:31` | none | `command()` rethrows only when `alive`, `epoch`, run id, and actor still match. Current failures still set status. |
| Contact `.then` `:31` | none | Write the blocked/allowed line only when `accept` returned the state and the page is still that run. |
| Fresh caller `:30` | none | Set status only while `alive`. |
| Resume catch inside `newRun` `:17` | none | `sessionStorage.removeItem` only while `alive`. A disposed abort must leave the stored token. |
| Poll `:33` | empty catch, `accept` on success | Leave it. |
| Hold begin/renew `:29` | `activeInput === input` | Leave it. `dispose` calls `release()` before abort, so this catch already stays quiet. |
| `init` catch `:35` | `alive` | Leave it. |
| Release command catch `:28` | swallows | Leave it. |

A superseded room load is the same class: `loadRoom` increments `loadEpoch` and the older success returns, but the older failure still reaches the `:22` catch. The operation check above covers that. Two overlapping saves need a monotonic save id so an older failure cannot replace a newer save's feedback.

### Preservation

- A live invalid Apply, a live failed move, and a live failed save still show their messages.
- Late successful poll, command, join, load, and fresh responses still cannot replace a newer run, undo STOP, or rebuild a disposed scene. Tests at `browser.test.cjs` lines 27 and 29 cover the success side and stay in force.
- `dispose` still cancels the observer, poll, listeners, requests, and renderer, and still clears world meshes.
- Abort is cleanup. The `alive` / epoch / operation checks are the correctness fence.

### Acceptance

Defer and then abort, after `dispose`, one load, one save, one command, one join, and one fresh request. Status, feedback, `#state`, sessionStorage, run id, and world child count stay at the pre-abort observation. Separately, fail an older room load after a newer load has rendered, and abort an older save after an author room change: the visible newer result stays. A failed command on the still-active run still writes a useful status. Hold-release and poll behavior stay as covered by the existing cancellation tests.

## Files Terra may change

- `gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs`
- `gameplay-dev/minotaur-scene/sandbox/content/app.mjs`
- `gameplay-dev/minotaur-scene/sandbox/content/index.html`
- Focused cases in `repair.test.cjs`, `runtime.test.cjs`, `http.test.cjs`, and `browser.test.cjs`
- `style.css` only when the existing label styles do not cover the new select

Do not change `routes.cjs`, `server.cjs`, catalog, storage, the metric contract, sealed manifests, or the original protected files. Do not write new artifacts into `sol-acceptance-cycle1/`, `terra-cycle1-sealed/`, or `evidence/terra-cycle1/`.

## Non-findings

F1–F5 and the other twelve cycle1 dispositions stay as Sol recorded them in `sol-acceptance-cycle1.md`. This probe saw 40 world children on the READY page. That count is not a new leak finding and does not reopen the mesh-accumulation repair. Nemotron review3 PASS stays its own verdict.

## Evidence and limits

- Pure C1-01, including release, direct method bypass, and disconnect: `grok-diagnosis2/probes/c1-01-pure.cjs`, `c1-01-results.json`. Exit 0.
- Route auth slice: `probes/extract-routes.cjs`, `routes-command-slice.txt`.
- Continuation line scan: `probes/continuation-scan.cjs`, `continuation-scan.json`. The scan flags a whole line. Save, join, and `newRun` share a line with a guarded success path; the catch clauses themselves are the unguarded parts named above.
- Browser C1-02 READY, room change, RUNNING, and C1-03 load/save/command aborts: `probes/c1-02-03-browser.cjs`, `c1-02-03-results.json`. Exit 0. Private temp directory removed in `finally`.
- Existing pinned-preview assertions extracted for preservation: `probes/browser-test-21-slices.txt`.
- Hash check: `probes/hash-check.cjs`, `source-hash-check.json`. 15 matched, 0 changed.

Not executed here: the 157-test suite, join and fresh aborts in a browser, a hold abort in a browser, and a STOP that also clears a worn or deployed effect through the saturated dispatcher. Those join, fresh, hold, and effect cases are specified above from current source and remain Terra's acceptance work. No repair was applied. No phone, public deploy, `3222` listener, or process kill was used.
