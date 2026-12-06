---
visibility: public
title: Haunt runtime
system_id: haunt-runtime
---
# Haunt runtime (Minotaur)

**Purpose:** run one complete haunt: the Minotaur engine, the monster brain and the haunt loop, served through the browser simulator. The native product connects through Socket.IO; its gameplay adapter still awaits the physical P2 gate.

**Interfaces**
- Commands from phones: join, resume, move, pick up, deliver (hold), witness, stop. Commands carry an identity and the current stop generation. Unknown fields are rejected.
- Snapshots to phones: phase, round, nodes, offerings, creatures, the phone's own channel progress.
- Brain: pure function of state and runtime clock (`advanceTo(ms)`), seeded RNG. No wall clock, no unseeded randomness.
- Haunt loop phases: PREP, R1, BREATHER_1, R2, BREATHER_2, R3, DEBRIEF, COMPLETE, FAILED, STOPPED.

**Dependencies:** content runtime (campaign lifecycle, tribute rounds, checkpoints); `ws`, `socket.io`, `zod`.

**Evidence:** Minotaur core suites (engine, brain, haunt, hold protocol, rejoin, transport) are in `ops/inspection/evidence/tests.json` as suite `minotaur-core`. Seeded replays are kept with the build's test runs. Browser safety test needs Playwright and is not in the recorded suites.

**Limitations:** see KNOWN_ISSUES 1–4. Not yet played on physical phones.

**Next:** native P2 physical-phone checklist ([NEXT_WORK_ITEM](../NEXT_WORK_ITEM.md)).
