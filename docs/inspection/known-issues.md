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
9. The recorded test suites fail at revision fe5bd75: `minotaur-core` 5 of 109 and `content-runtime` 37 of 884 (see `ops/inspection/evidence/tests.json`, status failed, kept as recorded). Causes found so far are missing inputs, not confirmed behaviour faults: the tests load `ws` and other packages from `host/node_modules`, which is not present in the reduced checkout used for the run, and several tests read tracked provenance documents (item and profession tables, gap-lane notes, the verified roster JSON) that the reduced checkout did not contain; three asset-lab files (two GLB models and one license text) used by one bridge test are not tracked at all. Twenty-one test files crashed on load, so behaviour covered by those files is unverified at this revision.
10. Diagnosis-only rerun in a scratch copy with `host/node_modules` and the missing tracked and untracked inputs supplied: `minotaur-core` 120 of 120 passed; `content-runtime` 1047 of 1047 passed after also supplying the three untracked asset-lab files (the first complete-input run had 1046 pass, 1 fail, from those files). Nothing in the scratch run is recorded as evidence. `ws` is not a direct dependency of the host package; it arrives through `socket.io` and tests reach it by a hard-coded path. Making the recorded suites self-sufficient (declaring or tracking the inputs) is open and needs the owner's go.
