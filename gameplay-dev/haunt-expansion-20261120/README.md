# Two more playable finales

Target: `D:/AR-Party-Horror`, `master`, base `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`.
Development route: `http://127.0.0.1:3222/sandbox/content/`.
The persistent preview still serves old source; this work does not restart it or publish an APK.

The existing content catalog now contains five playable objective finales:

- H6-02 Light the Ritual (existing).
- H7-01 Three Seals (existing).
- H9-01 Name and Wards (existing).
- H3-02 No More Hiding (new): one living participant continuously holds the mirror at `spine`; a different participant at `mouth` tags the visible hunter three times. Release, movement, damage, disconnect or lease expiry hides it. Retried commands never award duplicate tags. The role locations are development room bindings, not source-mandated physical distances.
- H8-03 The Flood (new): the high room is computed from graph distance from `hall`. All living participants must reach it and have a sealed entrance before the deadline. The source draft uses 180 seconds multiplayer / 240 solo, a 2-second seal, 50 seal Health and 10 damage per rise. A DEV rise button exercises break/reseal; no automatic rise cadence is invented. Disconnection does not remove a living player from the quorum. Timeout produces a terminal failure. STOP and fresh isolated replay are available.

The source is `sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md`, H3 lines 302–308 and H8 lines 358–364. All added definitions remain DESIGN DRAFT. The existing Locksmith multiplier applies to the individual Flood seal (1.8 seconds). Group requirements are unchanged.

The page includes an objective guide, live tag/visibility and flood/quorum/seal/timer feedback, a hunter role marker that appears while revealed, and pointer or Enter/Space hold controls. Losing keyboard focus releases the hold.

These are complete **finale objective loops**, not full haunts: R1/R2, monster AI, physical gestures, Watchman private warnings, automatic flooding, Unity integration and physical-phone alignment remain unfinished. Public release metadata still identifies the v6 location-test APK and `fullHauntIntegrationComplete:false`.

## Checks

`node --test gameplay-dev/minotaur-scene/sandbox/content/extra-haunts.test.cjs`

`node --test gameplay-dev/minotaur-scene/sandbox/content/extra-haunts.browser.test.cjs`

`node tools/haunt-regression.cjs`

The source manifest records the successor to the accepted room-dressing source. The previous source archive and seven pinned inputs remain checked and unchanged. `before/` preserves every existing file edited in this pass; never restore unrelated dirty workspace files. Final executed results are recorded separately in `RESULT.json`.
