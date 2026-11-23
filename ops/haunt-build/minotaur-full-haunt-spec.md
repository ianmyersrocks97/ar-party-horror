# Minotaur full-haunt spec: "The Tribute Is Due" (monster brain v1 + haunt loop)

Tags: L07 = sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md; L01 = gap-lane-01 (roguelite); L02 = gap-lane-02 (bosses); CTRL = sim/part2/CONTROL.md; ENG = gameplay-dev/minotaur/engine.js; CAMP = gameplay-dev/minotaur-scene/sandbox/content/campaign-lifecycle.cjs; TR = .../tribute-rounds.cjs. LOCKED = user lock, DRAFT/PROPOSED = source number not locked. OPEN = source undefined, do not invent.

## 1. Haunt loop

States (reuse CAMP phases list, campaign-definitions.json `phases`): PREP, R1, BREATHER_1, R2, BREATHER_2, R3, DEBRIEF, COMPLETE, FAILED, STOPPED.

1. PREP: doors closed, no monster, no death (L07:535-547). Players stage at least 3 offerings (PROPOSED, L07:543). Ends when the final room is opened or the Haunt Roll fires (L07:539); the roll trigger is OPEN. Existing: CAMP.createCampaign, TR.createRound.
2. Setup: 10 offerings, 2 of them false (PROPOSED, L07:97-113). Spawn 3 Starting Hall + 3/2/2 across rooms (PROPOSED, L07:90-94). Thread spawns at a corner anchor in R1 (L07:146). Players 1-8 (existing: runtime.cjs join cap 8). Solo: Director is the witness (DRAFT, L07:127).
3. R1: 2 deliveries target (5 calves solo, 2 per player otherwise, DRAFT, L07:549-570); calf hp 20, dmg 10 (LOCKED, L07:517). Existing: TR.createRound(1), beginCalfCharge, resolveCalfSidestep (TOO_EARLY turn, LAST_MOMENT stumble 2s, TOO_LATE hit 10). R1 clear predicate: OPEN (campaign-definitions R1CompletionPredicate).
4. R2: 3 waves of 10 (solo 15 = 10+5), one Minotaur charge pass per wave, he cannot be felled, stuns buy 2s, no stun banking toward R3 (L07:575-606). 5-7 of 10 deliveries here (PROPOSED). Existing: TR.createRound(2), markMinotaurPass, recordR2MinotaurHit (50 dmg/5s = 2s, LOCKED), advanceWave. R2 clear predicate: OPEN.
5. Breather: 30-60s, Director does not attack, shop open (DRAFT, L07:522-525). Exact seconds OPEN (campaign-definitions breatherDurationMs null). Existing: CAMP.advanceBreather (host only).
6. R3 finale trigger: CAMP.advanceBreather from BREATHER_2; house locks, no reshuffle (L07:607-612). Boss hp 200 (solo 100), dmg 20 (LOCKED); charge hit 50 only with a sidestep window (DRAFT, L02 3.3); 1 supporting creature per player, hp 20, dmg 10 (DRAFT scaling). Boss cannot turn fast, chains up to 2 charges (DRAFT).
7. Fell: 50 damage in 5s (LOCKED). Down time 2s generic (LOCKED) vs 10s haunt exception (PROPOSED, L07:178-202; OQ-L07-07). One delivery OR one thread-lay per fell window (L07:200). 3-falls win is NOT in this haunt (PROPOSED, L07:501-512).
8. WIN: 10 true tributes delivered, each with a same-node witness for the full 3s channel (3s PROPOSED), AND thread laid at the exit door (5s hold PROPOSED; 3s per anchor PROPOSED). He is sated and walks off; no kill (L07:62-70).
9. LOSE: all living players downed (L01:187; L07:421-423). Timer-based lose: A8 template has "timer ends" but the value is OPEN. Downed-but-not-all: dead players flip to the haunt side (L01:187), flip behaviour OPEN here.
10. Reset: no source rule. Existing: CAMP terminal phases + runtime.newSession/reset; ENG has no reset. Spec: reset = discard engine + campaign objects, zero shared state (see test T4).
11. Safety: ALL-STOP is latched, no local resume (ENG README; ENG:531-550 `doAllStop`; CAMP.allStop to STOPPED). Server STOP cancels channels, bumps stopGeneration, freezes creature.
12. Reconnect: ENG:175-193 `setConnected` cancels channels, drops carried offering, voids unwitnessed channels. Scene routes already expose join/resume/disconnect/checkpoint (routes.cjs, session-checkpoints.cjs, 1h max age).

## 2. Monster brain v1

Pure module, state is plain JSON (so checkpoints and replay work), seeded, advanced only by the runtime clock (`advanceTo(ms)`; no Date.now, no Math.random). RNG: reuse the LCG in CAMP.nextRandom / TR.nextRandom (1664525, 1013904223) seeded from campaign seed.

States (superset of ENG:25): Patrol, Investigate, Chase, Attack(charge), Search, Lose, Stunned, Down(fell), Stopped. Moves only on the node graph (existing: ENG buildGraph, forbidden tags no-go/stairs/outside/locked, BFS `nextHop`).

1. Patrol: step every 1200 ms (ENG cfg.stepMs, DEV); never backtrack unless dead end (existing ENG:340 `patrolStep`); NEW: tie-break among equal neighbours by seeded RNG instead of `pool[0]`. Patrol route is OPEN; recommend random non-backtrack walk.
2. Hearing: Monster/Leviathan = LOW hearing, senses vibration and movement (L07:133, 434-440). Noise sources and numbers per source:
   - Tribute delivery: vibration ping ~5m (DRAFT, L07:132-134); the source's 4s aura is not carried.
   - Room draft and Reshuffle Door Token: ~5m (DRAFT, L07:399, 408).
   - Player movement: emits noise, no radius defined (existing: world-effects.cjs emitMovementNoise; ENG:456). Radius OPEN.
   - D116 Goat Horn pulls him to the lure player's node; D177 horn: he investigates the horn's node, whole-house (L07:135-143, 806). D196 plate throw: whole-house noise (L07:807).
   - Scream: attracts only after the pre-haunt fade (L07:915-917); scream XP is 0 (LOCKED).
   - Fake noise may Investigate but must not Chase (sim/monster-graph/index.js:174-190).
   Radius to nodes: use layout position distance in minotaur-room-a/b (contract.cjs `layouts`), so the rooms really differ.
3. Investigate: noise sets lastKnown (fades, ttl 8000 ms DEV, ENG cfg.noiseTtlMs); walk to it; investigate 4000 ms (DRAFT 3-5s, ENG cfg.investigateMs). Then Search: 2 nodes / 15 s, then Lose (L07:350-351, LOCKED-as-written carry), Lose 5000 ms (DRAFT) then Patrol (existing: ENG:287-310).
4. Chase: entered when a player is at his node's neighbour line or a real noise lands in his node. Exit after 5 s with no fresh input (DRAFT, sim/monster-graph/index.js:217-221). Grace 10 s after a chase: quiet noises do not re-trigger Chase, loud ones do (DRAFT, L07:640-641). ALL-STOP clears the chase.
5. Attack: straight-line charge along named node lane, cannot turn fast (L07:553-560). Sidestep behind door/corner anchor: TOO_EARLY turns, LAST_MOMENT stumble 2 s, TOO_LATE hit (existing: TR.resolveCalfSidestep, generalize from calf to Minotaur). Damage: calf 10; Minotaur 20 LOCKED; charge 50 DRAFT only when the sidestep window existed. Telegraph precedes hit by at least 1 s (L02 3.4 floor). Heavy Steps audible ~10 m before the first charge (L07:569).
6. Stun/Down: 50 damage in 5 s triggers stun (existing: TR.recordR2MinotaurHit; stuns do not stack, longest wins). R3 only: stun length per item 7 above. Thrown item: 2 s stun (LOCKED, universal throw). Stun applies on arrival of a committed charge (PROPOSED, L02 H0).
7. Registry hooks this unlocks (profession-tiers*.json `requires`): Patrol-return hook (prof 68, 74), patrol-node preview (80), next-node prediction and last-known-node query (57), investigate-node hook and fake noise ping (87), decoy-node lure and distraction (73, 74, 9), chase/attention state (9), target tracking and last-known state (3), target-drop (68), ignore-player (82), supporting-monster targeting/ignore and tame follower (50, 30), monster stun hook and node displacement (60), scold pushback (7), grapple break (53), weak-point hit/marker (49, 84), weakness reveal (54), monster health query (17), dodge/attack-resolution hook (96), noise-radius modifier (3, 63), room noise filter (25), noise real/fake query (45), movement-noise suppression (19), ping persistence/map state (27, 16). Barricade and door-seal hooks (33, 35, 55, 59, 93) wait for R2 board-up (not in v1).
8. Hook bridge to reuse: world-runtime.cjs `monsterDistraction`, `monsterCanTarget`, `trackNode`, `monsterCanCross` (wards), movement-quiet and vanish statuses; DEV stimuli monster-fixture / monster-target / monster-cross stay as test overrides, validated by `isAdjacent` against room.graph.edges.

## 3. Reuse vs new

Reuse unchanged: ENG (graph, offerings, hold/witness/3 s channel, ALL-STOP, reconnect, snapshot, events), gameplay-dev/minotaur/server.js + public UI + transport tests, fixture.js (same 11-node graph as scene contract.cjs), CAMP (phase machine, replayCampaign, allStop, failCampaign, seeded rng), TR (calf, sidestep, wave, R2 stun), room layouts minotaur-room-a/b, session-checkpoints.cjs, runtime.cjs command/damage/stop.

No Minotaur AI beyond ENG's Patrol/Investigate/Search/Lose exists; there is no Chase, Attack, damage, or lose-state in ENG, and no autonomous monster in the scene runtime (monster moves only by DEV stimuli).

New (minimal), all in gameplay-dev/minotaur/:
- `brain.js` (monster brain v1, section 2)
- `haunt.js` (loop director, section 1; wraps ENG + CAMP + TR + brain; player HP, downed, lose check, fell window, thread, false offerings)
- `haunt.test.js` (section 4)
Edit once: `engine.js` gains an optional `options.brain` hook replacing `stepCreature`/`noteNoise` when supplied (default behaviour unchanged so its 52 qualification checks stay green).

## 4. Acceptance tests (`node --test`, injected clock, fixed seeds)

- T1 Win A and B: seed S1 on minotaur-room-a, same on minotaur-room-b; scripted party of 3 (bearer, witness, striker). PREP, R1 (2 deliveries), BREATHER_1, R2 (3 waves, 3 passes), BREATHER_2, R3 (remaining deliveries inside fell windows, thread laid) to COMPLETE. Assert phase order, 10 true deliveries, thread laid, no kill, event log hash identical across two runs.
- T2 Lose: same seeds, party never fells and takes charge hits until all downed; assert FAILED via CAMP.failCampaign, no further deliveries accepted.
- T3 ALL-STOP mid-chase: during Chase state, allStop; assert STOPPED, creature frozen, channel cancelled, stopGeneration +1, old-generation commands rejected, no resume.
- T4 Reconnect mid-round: disconnect the bearer during a hold; assert channel cancelled, offering dropped, round state kept, reconnect restores without a duplicate delivery. Plus checkpoint save/load round-trip equals live state.
- T5 Reset: after WIN, LOSE and STOP, new run from the same seed equals a fresh run; scan for leftover timers, channels, offerings, stun windows, noise memory (assert deep-equal to initial snapshot).
- T6 Brain unit: seeded patrol determinism, fake noise never Chases, Search budget 2 nodes/15 s, Lose 5 s, forbidden nodes never entered.

## 5. Build steps (3 lanes, exclusive files)

1. Lane A (brain): `brain.js` + `brain.test.js`; no engine edits. Done when T6 passes.
2. Lane B (engine seam): `engine.js` brain hook only, plus engine.test.js additions; re-run `node qualify.cjs` (52 checks). Starts after A's interface is fixed (state shape + `advanceTo`/`noise` signatures); can run in parallel against a stub.
3. Lane C (loop): `haunt.js` + `haunt.test.js`: HP/downed/lose, fell window, thread, false offerings, phase wiring via CAMP/TR. Starts after A and B merge; owns T1-T5.
4. Integration pass: run T1-T5 on both rooms; then wire `server.js` snapshot to show phase, tributes left, fell countdown (small edit, lane C after tests pass).

## 6. Questions for Ian (source OPEN, haunt not playable without)

1. Fell down time: lock 10 s (haunt exception) or keep the generic 2 s? Default: 10 s (a 2 s stun cannot cover a 3 s delivery; L07:178-202).
2. Round clear rules: R1 clears at 2 deliveries or when calves are dead? R2 clears when each wave is dead or by delivery count? Default: R1 = 2 deliveries, R2 = 3 waves cleared, breather 45 s.
3. False offerings: in, 2 of 10; wrong lay wakes him into an immediate charge? Default: yes (L07:97-113), plus 2 replacement true offerings so 10 true remain reachable.
4. Noise radius: movement radius and mapping of ~5 m to graph distance. Default: all noise ~5 m by layout position distance; delivery and horns as listed in 2.2.
5. Lose by timer: is there a haunt clock, or only "all living players downed"? Default: no timer, lose only when all are downed.
