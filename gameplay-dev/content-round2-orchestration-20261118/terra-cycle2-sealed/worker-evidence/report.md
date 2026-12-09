# Terra cycle 2 repair report

Target: D:/AR-Party-Horror, dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, no remote. Existing :3222 service was not touched. This is a DEV objective slice, not physical-phone or full-haunt qualification.

- Runtime retains the 4096 gameplay retry cap and validates shape, generation, participant, payload and both retry maps before dispatch. Authenticated STOP and release use a separate 64-entry FIFO terminal retry map; gameplay entries are never evicted. An evicted release cannot cancel a newer hold: its sequence has already advanced the actor watermark and newer holds require a larger sequence and matching identity. Terminal map clears with a new session.
- Placement editor now has Active run (default) and Author preview. The latter draws author room/layout markers only, while the former retains pinned run positions, actors, effects and revisions. View toggles rebuild the existing world group and retain lifecycle/session identity.
- Fences suppress disposed or superseded load, save, command, join, fresh and resume continuations, and rejected command responses cannot write contact feedback. Current failures remain visible. Save operation IDs fence older saves and load epochs fence superseded author rooms.
- Browser evidence paths now point to terra-cycle2. Tests add real 4096-command saturation, terminal bounds, duplicate cross-map rejection, full-cache HTTP auth, both-room READY/RUNNING preview positions and pinned return, disposed load/save/command/join/fresh, superseded load/save, and active failure visibility. Existing six cooperative journeys are retained.

Source and tests frozen before content suite; parent captured the gate-start manifest. Original 87 and independent integration are assigned to parent, not duplicated here.

Artifact-only residue: an empty directory was accidentally created at D:/AR-Party-Horror/gameplay-dev/minotaur-scene/gameplay-dev/content-round2-orchestration-20261118/evidence/terra-cycle2. The automatic approval policy rejected the cleanup command; it was left untouched. No source edits are in that directory.

The test matrix samples asynchronous orderings; it does not exhaust every possible network schedule. No public deployment, live restart, physical AR, or independent acceptance is claimed.

Full frozen content gate: `node --test --test-reporter=tap --test-concurrency=1 sandbox/content/browser.test.cjs sandbox/content/http.test.cjs sandbox/content/runtime.test.cjs sandbox/content/storage.test.cjs sandbox/content/repair.test.cjs` from gameplay-dev/minotaur-scene, Node C:/Program Files/nodejs/node.exe. Result: 83 passed, 0 failed, exit 0; raw output `content.tap` and `content.exit`. Includes all six multi-client journeys. Parent owns final manifest comparison and remaining integration gates.
