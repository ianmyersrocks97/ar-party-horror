# Round 2 source and requirement resolution

Implementation is an additive `horror-content/1` DEV adapter under `gameplay-dev/minotaur-scene/sandbox/content/`. Existing Minotaur engine/session remains unchanged. Status labels preserve source status: scenario DEV slices are DESIGN DRAFT; professions retain LOCKED only where Karen is locked and otherwise PROPOSED; D270/D279 remain DRAFT.

| Acceptance | Source and implemented resolution | Verification/evidence |
|---|---|---|
| R2-S1 H6-02.light-ritual | S-BOSS H6. Participant at DEV-bound `vent`/existing `mouth` holds actual renewable input for 3s (Locksmith 2.7s), three completed holds. Scream stimulus resets progress and active holds; swarm AI is explicitly out of scope. | `runtime.test.cjs` H6 clock/reset case; `browser.test.cjs` H6 real cooperative journeys in both rooms; `light-ritual-*.png` |
| R2-S2 H7-01.three-seals | S-BOSS H7. Three connected, distinct participants at existing bound nodes hold all seals simultaneously for an uninterrupted common 5s; Locksmith does not shorten it; release/movement/lease loss breaks the interval. | `runtime.test.cjs` concurrent and Locksmith timing cases; `browser.test.cjs` H7 journeys in both rooms; `three-seals-*.png` |
| R2-S3 H9-01.name-and-wards | S-BOSS H9, S-SPELL S-01/S-02. In-world fragment discovery, ordered DEV token names, wrong-order tier/event, correct retry, then two human Wards held by distinct participants while a third holds the 2s Banish (1.8s Locksmith); dropping a Ward pauses. | `runtime.test.cjs` wrong/correct name, Ward pause and Locksmith tests; `browser.test.cjs` H9 journeys in both rooms; `name-and-wards-*.png` |
| R2-C01 Karen | S-PROF + S-LOCKS. Server capacity 4 and voluntary drop rejection. | `runtime.test.cjs` capacity/drop; six-profession two-frame case |
| R2-C04 Locksmith | S-PASS section 3 #4; eligible H6/H9 holds x0.9, never H7/revive. | exact deadline cases and six-profession two-frame case |
| R2-C05 Tattoo Artist | S-PASS section 3 #5. 10 Health pool absorbed across hits, replenished per new session. | 20+20 Health and new-session tests, both room frames |
| R2-C06 Mortician | S-PASS section 3 #6. Self-only 10 point Sanity reduction; Health unaffected. | 20 Sanity ->10, Health control, both room frames |
| R2-C69 Entrepreneur | S-PASS section 1 #69. +10 coins on first successful discovery per instance, not retries or repickup. | pickup/drop/reacquire test and two-frame test |
| R2-C70 Investor | S-PASS section 1 #70. +10 coins once at round start. | start/reconnect/fresh-session and two-frame tests |
| R2-I30 / R2-PORT | S-ITEM D209/D270/D279, S-NUM, S-GRAPH. Same 30 stable IDs and exact 10/10/10 distribution on each saved frame; D209 source damage/suppression; Garlic bite/door protection; Salt named wizard-door crossing; costs, cooldowns, uses and unsupported-target errors are authoritative. | `storage.test.cjs`, `runtime.test.cjs` both frame loops, actual Three authoring render and six real browser journeys; marker evidence screenshots |
| R2-AUTH | Versioned isolated per-room item layouts. Named graph role + finite meter offsets; Apply checks bounds/collision, Save uses revision/frame guards and atomic separate files, Reload restores persisted marker transforms. | `storage.test.cjs`, `http.test.cjs`; `browser.test.cjs` checks the drawn marker transform equals saved anchor+offset, Save/Reload, 30 IDs, desktop/phone viewport and rendered scene screenshots |
| R2-SAFE | Runtime owns identity, commands, hold leases, effects and lifecycle. Authentication binds token to participant, stale/terminal/duplicate commands rejected, STOP clears holds/effects, fresh replay has a new session; HTTP payload and session limits are bounded. | Runtime/HTTP/storage tests, 6 multi-client journeys, prior 87 regression TAPs; protected baseline check in source manifest |

The six Chromium journeys are actual independent-page participant sessions, with held-pointer inputs, scenario-specific interruption/failure followed by completion, STOP during active work and a fresh replay, in both saved room frames. Visual screenshots are saved at viewport position or directly from the rendered stage; they are not reconstructed state snapshots.

## Regression and new-suite logs

- `prior-engine.tap` / `.exit`: 52/52, exit 0.
- `prior-scene.tap` / `.exit`: 14/14, exit 0.
- `prior-sandbox.tap` / `.exit`: 21/21, exit 0.
- `round2-content.tap` / `.exit`: 26/26 new-content tests, exit 0 (runtime 15, storage 2, HTTP 2, Chromium browser 7; 6 are cooperative room journeys and 1 is authoring/viewport). Parent corrected the runtime subtotal from 16 to 15 against the 26 TAP subtest headings; no source or test changes.
- `round2-content-initial-fail.tap` / `.exit`: initial 22/23 run; the collision test's originally chosen point was outside expanded geometry. The fixture was corrected to test a real collision within the one-meter bound and passes in the final run.

Limits: DEV scenario slices are not full original boss campaigns/AI; true names and physical AR tracking are not supplied; screenshots use Chromium emulation, not physical-phone qualification. No live service restart, public deployment, activation, or full catalog claim is made.

Exact commands (all from `D:\AR-Party-Horror`, with Node `C:\Program Files\nodejs\node.exe`):

- Prior 52: `node --test --test-reporter=tap gameplay-dev/minotaur/engine.test.js gameplay-dev/minotaur/hold-protocol.test.js gameplay-dev/minotaur/transport.test.js gameplay-dev/minotaur/browser-safety.test.js` — exit 0.
- Prior 14: `node --test --test-reporter=tap gameplay-dev/minotaur-scene/bridge.test.cjs gameplay-dev/minotaur-scene/scene.browser.test.cjs` — exit 0.
- Prior 21: `node --test --test-reporter=tap gameplay-dev/minotaur-scene/sandbox/contract.test.cjs gameplay-dev/minotaur-scene/sandbox/storage.test.cjs gameplay-dev/minotaur-scene/sandbox/http.test.cjs gameplay-dev/minotaur-scene/sandbox/portability.test.cjs gameplay-dev/minotaur-scene/sandbox/browser.test.cjs gameplay-dev/minotaur-scene/sandbox/terra-cycle1.test.cjs` — exit 0.
- New 26: `node --test --test-reporter=tap gameplay-dev/minotaur-scene/sandbox/content/runtime.test.cjs gameplay-dev/minotaur-scene/sandbox/content/storage.test.cjs gameplay-dev/minotaur-scene/sandbox/content/http.test.cjs gameplay-dev/minotaur-scene/sandbox/content/browser.test.cjs` — exit 0.

Frozen source hashes and bounded patch are in `gameplay-dev/content-round2-orchestration-20261118/source-manifest.json` and `source-diff.patch`; protected baseline check reports 98 files checked, zero changes. Six room/scenario screenshot pairs and viewport/scene screenshots are alongside the raw TAP logs here.
