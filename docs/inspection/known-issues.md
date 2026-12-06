---
visibility: public
title: Known issues
---
# Known issues

1. Native P2 still needs physical-phone verification of camera permission, tracking, marker drift, boundary pause, background/resume, reset and host connection.
2. The native Minotaur gameplay adapter is not built. It follows the physical Phase 0/1 gate; browser-on-phone play is only a browser-device result.
3. Graph nodes do not yet map to physical room positions. Round-three support creatures and sidestep door/corner anchors remain open.
4. Several design values remain provisional, including attack timing, reach, down time, deliveries, breathers, reconnect grace, boundary radius and drift warning threshold.
5. About 280 item IDs lack effect text in the design masters.
6. Many profession tiers wait on missing hooks such as doors/vents, reveal markers, monster behavior, noise and Director Q&A.
7. Older native edits remain in the simulator checkout. Native P2 was recovered into its own branch; the two working trees must not be conflated.
8. Private source access for outside reviewers is not configured.
9. Recorded test result at revision fe4f869 (full tree, sparse checkout disabled, `host` rebuilt with `npm ci --ignore-scripts`): `minotaur-core` 120 of 120 passed; `content-runtime` 1045 of 1047 passed, 2 failed, so the suite is recorded as failed (see `ops/inspection/evidence/tests.json`). The earlier failures at fe5bd75 (5 of 109 and 37 of 884, 21 test files crashed on load) were caused by that run using a sparse checkout that omitted `host/node_modules` and tracked provenance inputs, not by confirmed behaviour faults. One of the two current failures is the `bridge.test.cjs` asset-lab test (404 for prepared GLB and license routes, see item 10). The second, `unauthenticated STOP cannot bypass a full retry cache` in `sandbox/content/http.test.cjs` (400 instead of 200), appeared in both runs through the inspection harness but not in two direct `node --test` runs of the same files (1046 of 1047, only the bridge failure) and passes alone; its cause is not found.
10. The bridge failure comes from three asset-lab files that are not tracked: two GLB models and `licenses/line-art-MIT.txt`. The models are claimed as Polyfork starter assets under CC BY 4.0 in `asset-lab/assets/CREDITS.txt`, with sha256 pins in `asset-lab/preparation.json`; the owner's canonical copies were hashed read-only and all eight GLBs match their pins. `line-art-MIT.txt` is the upstream MIT licence text. Whether to commit them awaits the owner's choice. Limits: `host/node_modules` is ignored by git and was rebuilt from the lockfile with `--ignore-scripts`; Node and npm versions were not recorded in the evidence (this run used Node 24.19.0 and npm 11.17.0). `ws` is not a direct dependency of the host package; it arrives through `socket.io` and tests reach it by a hard-coded path. Making the suites self-sufficient is open and needs the owner's go.

11. `unauthenticated STOP cannot bypass a full retry cache` (`gameplay-dev/minotaur-scene/sandbox/content/http.test.cjs:12`) is non-deterministic under the parallel `node --test` harness: it failed in 3 of 5 observed full-suite runs (400 instead of 200 on the final authenticated STOP) and passes when its file runs alone. It queues 4,096 commands in a loop before the HTTP calls, so a timing or load dependence is the leading hypothesis; the cause is unconfirmed and no product behavior failure is established. Recorded counts can therefore vary by one between runs; `tests.json` records the run actually observed.
