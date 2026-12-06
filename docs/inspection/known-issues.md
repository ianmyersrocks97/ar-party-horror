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
9. Test record at revision 77371d6 (full tracked tree, `host/node_modules` restored from the lockfile with `npm ci --ignore-scripts`): `minotaur-core` 120/120 and `content-runtime` 1047/1047 passed, `tree_dirty` false. Earlier failures (5/109 and 37/884 at fe5bd75; 1045/1047 at fe4f869) came from a sparse checkout that omitted `host/`, source docs and asset-lab files, plus the two items below. Limits: `host/node_modules` is gitignored and rebuilt from the lockfile, and the recorder does not store Node/npm versions (recorded run used Node 24.19.0, npm 11.17.0).
10. The eight asset-lab GLBs (unmodified Polyfork downloads, CC BY 4.0, sha256 pinned in `preparation.json`), `assets/CREDITS.txt`, the three MIT notices under `licenses/` and `vendor/three/LICENSE` were untracked in the canonical tree and are now tracked on this branch (77371d6). Canonical remains unchanged and still shows them untracked.
11. `unauthenticated STOP cannot bypass a full retry cache` was flaky (3 of 5 full runs, 400 instead of 200): the 5 s participant lease in `sandbox/content/routes.cjs:60` expired while the test's 4,096-command setup ran. Confirmed by a deterministic repro (a 5.1 s delay gives 400) and by 12/12 failures under load; the test now refreshes the lease after setup, assertions unchanged (4/4 pass under the same load). This was a test timing assumption, not a product defect.
12. Portal publication is still a separate step: this record is local, generated with no private source, and nothing has been published.
