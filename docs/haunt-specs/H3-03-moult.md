# H3-03 The Moult · DESIGN DRAFT (spec written before the engine)

**Status** — Source is PARTIAL (ROSTER row 10: thaw duration `SPEC_BLOCKED_DRAFT_NO_DURATION`, phase predicates `null`). Every number or rule not in the source is DESIGN DRAFT with a one-line reason. Engine: `gameplay-dev/minotaur/moult-haunt.js` (+ `.test.js`). Scenario id `H3-03.the-moult` (multiplayer, web slice) and `H3-03.the-moult.solo-no-traitor` (solo branch, same engine). Definition `campaign.tribute-is-due.draft`. Slug `moult`.

**Evidence** — L02 303 (phase 3: the grey moults into M16, stops pretending, beam lock 2 s; win = all 3 evidence, name the Taken, speak the true name at the mirror with all free players present while one holds the beast off and the rest thaw), L02 306 (damage is suppression, not the win), L02 309 (solo = No-Traitor: Director is the caller, no Hidden Traitor vote, win is proof + banish only; state the solo rule before the haunt starts). Slices: `web-haunt-definitions.json` `H3-03.the-moult` (roles vent-seal `mouth`, mirror-caller `spine`, webreel-free `mouth`; sealDurationMs 5000; evidenceCount 3; freezeLockMs 2000 `DRAFT_POST_MOULT`; wrongTakenTierGain 1 `DRAFT`; webReelThawDurationMs null; phaseCompletionPredicates null) and `H3-03.the-moult.solo-no-traitor` (soloDirectorCaller true, wrongTakenTierGain `DRAFT_NOT_USED_NO_TRAITOR`); `haunt-definitions.json` `H3-03.the-moult` (minPlayers 1, mirror-caller `spine`, actions h3-collect-evidence-1..3, h3-name-taken, h3-speak-true-name; dependency "web-reel/free status"). Dev fixture evidence sits at `hall`, `corner-a`, `corner-b`. Kit: `haunt-kit.js` (hardened), `KIT-MIGRATION.md`. Patterns copied from `sage-haunt.js` (attempt ids, generic item errors, restore), `guardian-haunt.js` (a different player finishes the hold the Striker opened), `brute-haunt.js` (a holder is never the sole valid target).

## 1. Fiction (flavor only)

A Grey has been standing with the party all night, polite and wrong. Past midnight it moults: the skin splits, an M16 parasite beast steps out at the vent (`mouth`) and stops pretending. One of the party was Taken in the dark; the beast still talks through them. The party must gather proof, name who was Taken, and say the beast's true name at the mirror while it is held off, without leaving anyone frozen behind. Nobody wins by killing it. No real name of worship is used (respect rule).

## 2. Roles and private information

- **Party** (N = 1..8 seats). Every seat is a normal hero (100 HP, 100 Sanity).
- **The Taken** (N >= 2 only): ONE seat chosen at `begin` by a private seeded draw over the sorted seat ids (DESIGN DRAFT: seed + matchNonce only, never fed by a player answer). The Taken's identity is a SERVER-ONLY SECRET: it appears only in the Taken's own `you.taken === true`, the Director snapshot, the private log (`plog`) and the server checkpoint. It is NEVER in a public log line, public view, another viewer's view, an error payload or a replay record before the party names it (§5). After a correct naming the identity is public and the Taken is an ordinary teammate again. The Taken is a VICTIM, not a traitor: they win or lose with the party, can never be the Caller, and once named they are no longer required at the mirror (Overseer rulings r1).
- **Clues** (private, collector only): collecting an evidence piece gives the collector one private clue `{pieceId, kind:'cleared', playerId}` = "this player is NOT the Taken". Candidates are seats other than the collector and the Taken, not publicly cleared, not already cleared for this collector. A clue is given only while the collector still has >= 3 uncleared other seats (so a clue never identifies the Taken outright; N = 2..3 get no clue, N >= 4 get clues). The pick is a seeded draw per piece index over the sorted candidates. Whether a clue appears depends on public counts only, so its presence never separates the Taken from an innocent. The Taken receives true clues too; their weapon is verbal lying.
- **Roles in R3** (no fixed assignment, public while held): **Collector** (evidence hold), **Voter**, **Striker** (every seat that dealt damage inside the window that opened the stun), **Caller** (true-name hold at the mirror), **Thawer** (thaw hold on a frozen teammate). Every objective hold and revive is CONCURRENT: any number of seats may hold the same objective, the first to finish wins, and one holder's cancel ends only their own hold.

## 3. Solo rule (declared before start) · DESIGN DRAFT where noted

`solo = (N == 1)` for the whole run, recorded at `begin`. Lobby and `begin` show "solo: hard" and the adaptation: **No-Traitor** (source). There is no Taken, no vote, no clue and no wrong-naming tier; the Director is the caller and does not wait: the name step is satisfied the instant the proof is complete (public line `DIRECTOR_CALLED`). Win = proof (3 evidence) + a true-name banish hold at the mirror while the beast is suppressed (a solo stuns alone and may be both Striker and Caller; the two-striker and pooled-Caller rules apply only in multiplayer). Boss HP 100. A beam freeze thaws itself after 10000 ms (DESIGN DRAFT: nobody else can thaw a solo). Solo is possible but hard: one greyling at a time, a 30 s evidence hold and a 45 s beam beat (§12.1); proved by a full-run test.

Multiplayer minimum retained humans after a seat expiry: 2 (a multiplayer run is never converted to solo; below 2 fails `INSUFFICIENT_ROSTER`).

## 4. Flow

Phases are the kit's: LOBBY -> begin -> PREP -> host start -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED (STOPPED is the resumable latch). Positions carry over between phases (no regroup, homeNode null). Start of each round: 100 HP, 100 Sanity heal on clear; breather 45000 ms or host `skipBreather`. Anti-stall backstop per active round 300000 ms -> `ROUND_TIME_UP` (DESIGN DRAFT, announced).

**Phase completion predicates (source: null, so DESIGN DRAFT):**
- R1 clears when all 3 greylings are dead AND the tutorial beam (started by the first greyling death) has resolved or been skipped. The tutorial freeze thaws itself after 5000 ms and can never trigger `MOULT_ALL_FROZEN`.
- R2 (two waves of two greylings; wave two starts one REAL beam) clears when all four are dead, the beam is resolved or skipped, and no CONNECTED hero is frozen. Thawing is therefore rehearsed before R3. Evidence and naming do not appear in R2.
- R3 (the finale) wins only through `finishTrueName` (below).

**Greylings** (swarm, 20 HP / 10 damage): one shortest hop toward the nearest hero every 4000 ms; repeat attack check every 6000 ms; target locked and telegraphed 1000 ms; one `sidestep` in the last 500 ms evades. R1 three at start and R2 two + two spawn on the cycle corner-a, corner-b, spine and first attack at spawn + 6000 ms. **R3 greylings spawn at the still-uncollected evidence nodes**, first attack at spawn + `atkMs` (party-size row, §12.1) plus a 0/600/1200 ms stagger, `greys` of them at entry, refilled to that number on their OWN clock (first at entry + 10000 ms, then every `refillMs`; skipped while the beast is suppressed, never caught up). **Holding something does not protect**: collectors and thawers are targeted and hit, and the hit does not cancel their hold. Only a Caller's true-name hold that was already running when the tell opened is immune.

**The beam (freeze)**: a public telegraph `MOULT_BEAM {beamId, targetIds, resolveInMs: 2000}` (freezeLockMs 2000, source DRAFT_POST_MOULT). Fires at the first greyling death (tutorial, R1), at wave two (R2), in R3 first at entry + 6000 ms and then every `beatMs`, and every non-final evidence piece "angers the beast" (one beam + a refill wave; not while the beast is suppressed). A skipped (suppressed) beat is never caught up. **Valid target = connected, not down, not frozen, not tracking-protected (>= 2500 ms lost); holding, thawing or reviving does not exempt.** Order: seats the previous beam chose go last (re-picks rotate), then graph hops from `mouth`, node id, player id (public data only). Count: `1 + wrongNamings`, capped at N - 1 and at (valid heroes - 1) so someone can always thaw (solo: 1); tiers past the N - 1 cap shorten the beat instead (`beatMs / (1 + excess)`). A tracking blip never removes a hero and never dodges an open tell. A hold begun after the tell opened never dodges it; only a Caller hold already running is immune (public `beam-fizzled`). At resolve each still-valid target is FROZEN. No movement-speed change, ever.

**Frozen**: stays living and stationary; cannot act except `allStop`, `trackingState` and `voteTaken` (voting is a tap); cannot be targeted by greylings or the beam; loses its own hold and revive. Thaw = a free teammate at the SAME node holds `beginThaw` for 2000 ms (DESIGN DRAFT: thaw duration is SPEC_BLOCKED in the source). Several teammates may thaw at once; the first finish wins.

### R3 steps (multiplayer)

1. **Evidence.** Three pieces on playable nodes: `hall`, `corner-a`, `corner-b` (dev-fixture placement). `beginEvidence` at a node with an uncollected piece starts a hold of `holdMs` (party-size row, §12.1). Any number of heroes may hold any staged piece; the first `finishEvidence` collects it, gives that collector the private clue and cancels the other holds on it. A hold the seat lets go of (cancel, lapsed lease, walking off, tracking loss, disconnect) costs that seat a 3000 ms re-begin cooldown (`HOLD_COOLDOWN`). Extra pieces (any hold begun after a wrong naming) take 8000 ms instead of `holdMs`: beams come faster per tier and the full length no longer fits between two beams on a seat. Clients must take the length from the hold reply (`completeAt`) or `you.hold.remainingMs`, never from the party size.
2. **Name the Taken** (vote), open only after all required evidence is collected. `voteTaken{targetId, attemptId}` from any elector (downed and frozen seats included). The electorate is FROZEN when the vote opens = every seat not yet expired; tracking, downs and disconnects never change it, only a host expiry batch removes a seat. Ballots are public and changeable; no self-vote; publicly cleared seats cannot be named. A target X is NAMED **at once** when every elector other than X ballots for X; otherwise a strict majority of the electorate other than X names X when the 40000 ms window ends (two candidates: higher count, then the majority formed first). With no majority at window end the vote just closes (`VOTE_SPLIT`: no naming, no tier); 10000 ms later the first ballot calls a new one (`VOTE_CALLED`). Nothing is tallied while a seat is past grace and unexpired (ballots are kept; the tally runs after the host expires or the seat returns). In a duo the first ballot is already unanimous, so a Taken who ballots first costs a tier.
   - **Correct** (X is the Taken): public `TAKEN_NAMED {playerId}`; the Taken is released and plays on as a normal teammate; the true-name step unlocks.
   - **Wrong**: the wrong-naming tier rises by 1 (slice `wrongTakenTierGain` 1): X becomes publicly CLEARED (`NAME_WRONG {playerId, tier}`), ONE extra evidence piece appears (nodes in order `spine`, `tribute-door`, `hall-fork`) and must be collected before the next vote, and the beam freezes one more hero per cast (`1 + tier`). The tier NEVER changes speed. At tier 3 the moult completes: loss `MOULT_COMPLETE`.
   - Each resolution (or an extra piece appearing) advances the public attempt id `vote-a<n>`; a delayed ballot for an older attempt is `STALE_ATTEMPT` with no effect.
   - If the Taken's seat expires before the naming, in ANY phase, the beast takes them: public `TAKEN_LOST {playerId}` (disclosure only when it occurs) and the name step is satisfied for the rest of the run (No-Traitor mode, Overseer rulings r1): evidence is still required, the vote never opens, the true-name rules are unchanged.
3. **Hold the beast off.** `strike{targetId:'beast'}` from the mouth or one hop away (spine, corner-b), 20 per hit, 1000 ms cooldown per actor. 50 damage in (now-5000, now] suppresses the beast for 12000 ms (DESIGN DRAFT shared precedent; includes the 2 s stun). **In multiplayer the window must hold hits from at least two distinct seats**: one hero alone never stuns, so a traitor alone cannot force a recovery. The rule depends on party size only. A pending beam is cancelled; R3 beam and refill beats are skipped while suppressed. On expiry the beast RECOVERS exactly once: HP is SET to 50% of max and the recovery counter rises; a THIRD recovery loses `MOULT_RECOVERED_X3` (overseer ruling).
4. **Speak the true name** (win). `beginTrueName` at the mirror (`spine`) opens a 5000 ms hold (slice sealDurationMs); several Callers may hold at once and the first valid `finishTrueName` wins. It may START only when: R3; the name step is satisfied (correct naming, TAKEN_LOST, or solo); all required evidence is collected; the beast is suppressed with more than 5000 ms left; no connected hero is frozen (a disconnected one cannot be thawed and does not block; a frozen seat that drops stops blocking until it is frozen again); every able hero is at the mirror; and, in multiplayer, the seats OTHER than the Caller dealt >= 40 damage between them inside the stun window and at least one of them is still able (else `striker-gone`). The same predicate is re-validated on every state change and suppression timer: the hold is CANCELLED (never paused, never banked) if the beast recovers, a hero is frozen during it (a seat frozen before the hold began cannot cancel it by reconnecting), an able hero is away from the mirror, the Caller is hurt, moves, or loses the lease. `finishTrueName{channelId}` needs >= 5000 ms elapsed AND the full predicate at receipt; success is `MOULT_NAMED` (win). A hold, hit or expiry at the same instant beats the finish. Frozen heroes do not walk, so they must be thawed before the gather.

## 5. Win and loss codes

| Code | Meaning | Where judged |
|---|---|---|
| `MOULT_NAMED` (win, COMPLETE) | true name spoken, predicate held | `finishTrueName` |
| `PARTY_WIPED` | zero living seats in a non-empty roster | judge |
| `INSUFFICIENT_ROSTER` | retained seats below minimum (solo 1, multiplayer 2) | judge |
| `MOULT_COMPLETE` | tier 3 (third wrong naming) | judge |
| `MOULT_RECOVERED_X3` | third beast recovery | judge |
| `MOULT_ALL_FROZEN` | every living hero frozen with no pending thaw (tutorial freeze and solo timed thaw never count; zero living is PARTY_WIPED) | judge |
| `ROUND_TIME_UP` | round deadline | first thing in the play step |

Loss order after the timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, MOULT_COMPLETE, MOULT_RECOVERED_X3, MOULT_ALL_FROZEN, then win.

## 6. Commands (every command: envelope = commandId, stopGeneration, connected seat; kit errors `STALE_GENERATION HOST_PAUSED STOPPED TRACKING_LOST INVALID_COMMAND UNKNOWN_PLAYER NOT_CONNECTED` always apply)

| Command | Who / when | Errors (in order) |
|---|---|---|
| `begin` | host, LOBBY | NOT_HOST, WRONG_PHASE, INVALID_PARTY (1..8), SEATS_NOT_CONNECTED, INVALID_LAYOUT. Returns solo notice, boss HP, minRetained. Draws the Taken (N >= 2) privately. |
| `start` | host, PREP | NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED |
| `skipBreather` | host, breather | kit |
| `allStop` / `resume` | any connected seat / host | kit (`HAUNT_OVER` after COMPLETE or FAILED) |
| `trackingState{state}` | seat | kit |
| `move{toNodeId}` | seat, any moving phase | PLAYER_DOWNED, PLAYER_FROZEN, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT. Moving cancels the actor's hold and revive. |
| `pickupItem` / `dropItem{itemId}` | seat | kit codes; probes of unknown/remote/held items all answer `ITEM_UNAVAILABLE` |
| `reportMotion` / `reportPose` | seat | accepted, no effect (this haunt has no stillness rule) |
| `beginEvidence` | able hero, R3, at a node with an uncollected piece | PLAYER_*, WRONG_PHASE, ALREADY_CHANNELLING, NO_EVIDENCE_HERE, HOLD_COOLDOWN. Returns channelId. |
| `finishEvidence{channelId}` | holder | NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_TOO_SHORT, HOLD_INTERRUPTED |
| `voteTaken{targetId, attemptId}` | any elector (connected, tracking; downed or frozen allowed), R3, solo refused | WRONG_PHASE, SOLO_NO_VOTE, INVALID_COMMAND, STALE_ATTEMPT, RITUAL_BLOCKED (evidence incomplete, vote closed, split cooldown, or not an elector), UNKNOWN_PLAYER, SELF_VOTE, NAME_CLEARED |
| `beginThaw{targetId}` | able hero | PLAYER_*, WRONG_PHASE, ALREADY_CHANNELLING, INVALID_COMMAND, UNKNOWN_PLAYER, CANNOT_THAW_SELF, NOT_FROZEN, NOT_CONNECTED, WRONG_NODE, HOLD_COOLDOWN. Returns channelId. |
| `finishThaw{channelId}` | thawer | hold errors, HOLD_INTERRUPTED (target no longer frozen / moved / disconnected) |
| `beginTrueName` | able hero at the mirror | PLAYER_*, WRONG_PHASE, ALREADY_COMPLETED, ALREADY_CHANNELLING, WRONG_NODE, HOLD_COOLDOWN, RITUAL_BLOCKED (any start predicate unmet; one generic code so nothing leaks) |
| `finishTrueName{channelId}` | Caller | hold errors, ROSTER_UNSETTLED (a seat past grace and not expired; the hold survives), RITUAL_BLOCKED |
| `holdAck{channelId}` / `cancel{channelId}` | holder | NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, INVALID_COMMAND (channelId required) |
| `strike{targetId}` | able hero, play | PLAYER_*, WRONG_PHASE, INVALID_COMMAND, ALREADY_CHANNELLING, COOLDOWN, NOT_FOUND, OUT_OF_RANGE, BEAST_SUPPRESSED, ALREADY_COMPLETED. Target `beast` is R3 only. |
| `sidestep` | able, non-busy hero | PLAYER_*, WRONG_PHASE, ALREADY_CHANNELLING, NO_CHARGE (nothing aimed at you), TOO_EARLY (> 500 ms) |
| `revive{targetId}` / `cancelRevive` | able hero | kit-busy timed revive 3000 ms, 50 HP, 0 Sanity (shared rule). Several revivers per target; first to finish wins; `cancelRevive` ends only the caller's own. |

Only the sender receives its `commandId` (success, rejection, replay). Prompt commands carry the public attempt id; `voteTaken` is the only prompt-answer command.

**Host requirement (r4 P2-3):** the host MUST expire a disconnected seat of this haunt at 60000 ms (`expireSeats`), as for the other Wave 13 haunt types. With a longer lifetime (the current 600000 ms default) one player leaving blocks the vote tally and `finishTrueName` until `ROUND_TIME_UP`.

## 7. Nodes used (playable only)

`hall`, `corner-a`, `corner-b` (evidence 1..3), `spine` (the mirror and first extra evidence), `mouth` (the beast), `tribute-door`, `hall-fork` (extra evidence 2..3). Never `cellar-mouth`, `stairwell`, `yard`, `sealed`. `begin` calls `kit.validateLayout`.

## 8. Privacy rules

- Public view and public log carry: evidence pieces (id, node, state), counts, public ballots, public cleared list, tier, attempt id, `namedTakenId` only after TAKEN_NAMED/TAKEN_LOST, beast suppression, beam telegraph, holds' public roles.
- Never public: the Taken's identity before naming, clues, the private draws, the nonce, `channelId`/`itemId` on kit logs (the kit already strips them).
- `you.taken` is `true` only for the Taken (own view, own error payloads). Every other viewer, the host, a promoted host, a reconnecting seat and every error payload must be byte-identical across different seeds/nonces (so different Takens) over an identical history until the specified public disclosure.
- Item errors are `ITEM_UNAVAILABLE`; evidence errors do not say who holds or collected what beyond public events.
- Checkpoint = server-private (Taken, clues, RNG-independent state). Snapshots are per viewer; `getDirectorSnapshot` is host/Director-only.

## 9. DESIGN DRAFT list (each is implemented as a named constant)

| Constant | Value | Reason |
|---|---|---|
| `THAW_MS` | 2000 | source thaw duration is null (SPEC_BLOCKED); bless/thaw precedent |
| `R3_BY_N` | §12.1 | source has no collect duration or crowd; tuned by bot per party size |
| `TRUE_NAME_MS` | 5000 | slice `sealDurationMs` (SOURCE value, DRAFT binding to the Caller hold) |
| `BEAM_TELL_MS` | 2000 | slice freezeLockMs `DRAFT_POST_MOULT` |
| `R3_FIRST_BEAM_MS` | 6000 | first beam soon after entry |
| `R3_REFILL_FIRST_MS` | 10000 | offset from the first beam |
| `R3_GREY_STAGGER_MS` | 600 | a wave is never one volley |
| `NAME_WINDOW_MS` | 40000 | majority fallback only; unanimity resolves at once, solo has no window |
| `VOTE_SPLIT_COOLDOWN_MS` | 10000 | overseer r2 |
| `HOLD_REBEGIN_COOLDOWN_MS` | 3000 | overseer r2: no begin/cancel dodge |
| `STRIKER_POOL_DAMAGE` | 40 | overseer r2: pooled, the Caller cannot carry |
| distinct strikers per stun (multiplayer) | 2 | a traitor alone can never force a loss |
| `TUTORIAL_FREEZE_MS` / `SOLO_THAW_MS` | 5000 / 10000 | sage precedent |
| `SUPPRESSED_DURATION_MS` | 12000 | overseer ruling (includes the 2 s stun) |
| `WRONG_CAP` | 3 | tier cap, loss `MOULT_COMPLETE` |
| `RECOVERY_LOSS` | 3 | overseer ruling |
| `CLUE_MIN_OTHERS` | 3 | a clue must never identify the Taken |
| `MIN_RETAINED_MULTI` | 2 | no solo carry; never convert multiplayer to solo |
| `ROUND_LIMIT_MS` | 300000 | shared anti-stall backstop |
| phase predicates (R1/R2/R3) | see §4 | source null |

## 10. Open owner questions (the DESIGN DRAFT default is what the engine does)

1. Thaw duration (source null). Default 2000 ms, at the frozen hero's own node (not `mouth`).
2. Phase completion predicates (source null). Default as §4.
3. Does the Taken have an active power? Default: none; private knowledge, honest clues and verbal lying only (keeps public state independent of the secret).
4. Wrong-naming consequence. Default: +1 tier = one more evidence piece AND one more frozen hero per beam (capped at N - 1, then a shorter beat); tier 3 loses. (Source only says "beast gains a tier".)
5. Solo auto-thaw 10000 ms each freeze. Default yes (a solo cannot be thawed by anyone).
6. Taken seat expires before naming. Default: the beast takes them, `TAKEN_LOST` is public and the name step is satisfied.
7. Should a hold shield from attacks? Ruled NO (r2); only a Caller hold already running when the tell opened is immune.
8. Are 3 recoveries counted across the whole of R3 (default) or only after the Taken is named?
9. A duo partner (the Taken or anyone) who refuses to thaw, strike or gather, or who leaves, ends the run (`ROUND_TIME_UP` / `INSUFFICIENT_ROSTER`): a multiplayer win needs two people. Default: accept.
10. With 3 seats an idle innocent plus the Taken can keep every vote split. Default: accept (ruled: a split vote just closes).
11. The solo evidence hold is 30 s. Default: keep; the alternative is a new solo task.


## 11. Shared rules (copied from the reviewed Wave 13 specs, H9-01 Speak the Name; scenario rules above take precedence)

The following defaults apply unless the scenario above specifies a narrower rule. Owner locks and the six overseer rulings stand. L02 means the cited boss lane. LOCKS means decisions-20261110-user-locks.md. Code references describe the local working tree at review, including the in-progress kit. These are requirements for builders, not claims that the kit already implements them.

### Match and roster

- Preserve LOCKS §E V2 selection and walk. The suggested game type is a compatible lobby default for a directly selected scenario only. Use the seven playable roles in the authoritative room graph. Exclude no-go, stairs, outside and locked nodes from every path. Require connected roles and reachable interactions at setup. Reject unsupported layouts before begin. Never trust a client-supplied location, duration, hit amount or role.
- Follow kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE or FAILED. Host begin locks 1–8 seats, all connected. No late joins. Record N = partyAtStart.length and solo = N == 1 for the entire run. Show “solo: hard” and adaptations in lobby and at begin, before start. Host start needs PREP and all reserved seats connected. No mandatory find quota in these four drafts. If a seat expires in PREP, rebuild a fresh lobby for remaining connected seats, including an empty lobby if none remain, with a fresh nonce and no old replay cache.
- Start each play round at 100 HP and 100 Sanity. On clear cancel channels and attacks, reset transient statuses, noise, waves, cooldowns on strikes and round timers, and heal (Moult: no regroup, positions carry over). Retain spent charges, item cooldown deadlines and specified objectives. Breathers last 45000 ms or until host skipBreather, with no attacks. No time limit in PREP. DESIGN DRAFT anti-stall backstop for active rounds without a shorter deadline is 300000 ms per round, then ROUND_TIME_UP. Announce this deadline. Pause clocks as below.
- Living = retained non-downed hero, including a disconnected reservation through the reconnect grace period. Able = living, connected, tracking, not stone. Only able actors fill active roles or initiate gameplay. Follow Demon tracking protection after 2500 ms of lost tracking. Before that, outstanding attacks may still hit a connected, living, non-stone target at its locked node. New attacks only select able actors. A disconnect never changes solo mode, quota, HP scale, spawn budget or clock. Non-host disconnect immediately invalidates that actor’s channels, dependent roles and revives involving them. Reconnect restores the same identity, state and position, with no automatic re-hold. Host drop instead freezes play per kit. Release expired seats together at the host’s 60000 ms reconnect deadline via expireSeats, return portable items at their node, promote once, then judge once. Apply the kit’s virtual seatLive cutoff for living counts. Only a host expiry batch removes reservations or changes retained headcount. If the cutoff and host batch differ, block quorum changes and roster-driven wins or losses until the batch or reconnect settles. No action on an empty roster except session cleanup. If retained seats fall below the scenario’s required human count after expiry, fail INSUFFICIENT_ROSTER. Never convert multiplayer to solo. Downs are revivable, never a quota discount.
- ANY connected seat may allStop, including downed, stone or tracking-lost players. STOPPED is a resumable latch. Bump generation once, invalidate channels, revives and pending attacks. No attempt penalty from stop cleanup. Host resume restores the logical phase and remaining timers. Re-telegraph interrupted attacks for their full tell without duplicating them. A safety stop never rerolls an announced target. Host loss freezes virtual time, leases, attacks and judgement in place until reconnect or promotion. A frozen hold only survives if still valid on thaw. Reconcile expired seats first. Neither host loss nor allStop automatically produces HOST_LOST or HAUNT_STOPPED. Respect explicit outer-session abort separately.

### Commands, clock and ties

- Bind pid to the authenticated connection. Require commandId and stopGeneration. Advance authoritative virtual time to receipt before evaluating commands. Use kit envelope, replay by [pid,commandId] after validation, echo commandId only to sender on success/error. No repeated effects. Reject old generations, wrong phases and post-terminal play. Resolve commands at identical times in server receipt order. Emit one terminal transition at most.
- Accrue only the preceding valid interval. Split coarse ticks at each deadline, including private deadlines. At a tie process phase timeout first, then lease/window expiry, due attacks/hazards and status changes, invalidations, valid revive completions, roster and loss checks, then objective clear and incoming actions. Defer all terminal decisions until a simultaneous batch settles. Loss order after timeout is PARTY_WIPED (zero living in nonempty roster), INSUFFICIENT_ROSTER, scenario loss, then win. An expiry or hit at finish beats finish. Check after every clock step, command, reconnect, expiry batch and resume. No judgement while frozen.
- One channel per actor, including revive. Reject competing starts with ALREADY_CHANNELLING. Moult: objective holds are concurrent, never exclusive (§2). Return channelId on begin. Require the current actor, kind, generation and matching channelId on holdAck, cancel and finish for these holds, even if the shared schema permits omission. Stale id cannot affect a replacement. Initial lease [begin,begin+1500 ms), renewed only by a fresh holdAck before expiry to now+1500 ms. Send every 500 ms while pressed. completeAt is an earliest finish, never a lease. Require an explicit finish for finite holds at elapsed ≥ duration and recheck all predicates. Reject short finishes without renewal or mutation. Release sends cancel. No progress while paused by a missing dependency.
- Accepted move{toNodeId} advances one legal edge, including host pose hops. Leaving an anchor, positive HP damage (Moult: not for evidence or thaw holds), down, tracking loss, stone, invalid target, cancellation, disconnect or lapse interrupts the actor’s channel immediately. Sanity-only changes do not. An illegal move has no effect. No strike, pickup, item use, sidestep or other objective action while busy. Allow movement and item pickup/drop in PREP, play and breathers. Item pickup requires a free slot and same-node unowned instance. Drop requires ownership. Use Demon capacity rules. Charge only successful validated effects.
- During play revive{targetId} requires another connected downed hero ≤1 hop away (Moult: concurrent revivers allowed). As in Demon this is a kit-busy timed revive, outside the hold map, auto-resolving after 3000 uninterrupted ms to 50 HP and 0 Sanity. cancelRevive takes no target. Recheck range and state. No use-speed adjustment. Clamp meters to 0–100. Zero Sanity alone never downs a hero.
- Use phone touch at a validated node for taps and holds. No speech recognition, physical prop, hand tracking, animated hands or vertical-item inference. Wire host strict schemas, phone controls and the public TV allowlist for new verbs and states. Existing unified-haunt.ts only forwards engine motion reports to Golem and gates spatial sidestep by haunt. Extend routing where required. Touch sidestep is available during a targeted dodgeable tell. No microphone dependency.

### Combat and deterministic scheduling

- Use Demon’s strike{targetId}, same or adjacent, 1000 ms cooldown per actor, base 20 for the default sword strike. No arbitrary damage command. Keep LOCKS §R weapon values (punch 10), exact tier then affinity, integer charges, and separate throw durability under §Y. No movement-speed modifiers. No named game selection changes these combat rules. Dodge rolls, if specified, are independent server draws per legal strike, consume cooldown and deal zero on dodge. No dodge otherwise. All bosses have 200 HP, solo 100, 20 per damaging hit. Normal secondary 100/20, swarm 20/10. None of these bosses grants a kill win at zero HP.
- R1 spawns three swarm at round start. R2 spawns two at start and two immediately after wave one clears. No replacement until the next specified wave. Unless overridden, clear on all scheduled enemies dead. R3 support spawns at entry and refills without accumulating missed waves (Moult R3 numbers and spawn nodes: §4). R1/R2 spawn in repeating corner-a, corner-b, spine order, skipping blocked nodes. Give enemies stable public spawn serials independent of private draws. Every 4000 ms take one shortest legal hop toward nearest able hero unless attacking or co-located. Use shortest path distance, then target node and pid in ordinal order. Pick the ordinal-first legal next hop among shortest paths. First attack check at spawn+6000 ms (Moult R3: §4), repeat every 6000 ms. Target nearest able hero ≤1 hop away, lock pid and node, telegraph publicly 1000 ms, then hit only if still damageable there and in range. One hit per attack. One sidestep in the last 500 ms before impact evades all currently targeted dodgeable attacks resolving within 500 ms. Death or stun cancels outstanding attacks. Public audio always has a visual equivalent.
- Threshold uses summed successful server damage across actors in (now−5000 ms, now]. The hit crossing 50 owns the stun (Moult multiplayer: two distinct seats required in the window). Clear history on trigger, recovery and phase change. Retain 2 s ordinary stun where applicable. For an eligible R3 boss use the overseer’s 12000 ms suppression including that stun, never 14000 ms. Boss damage while suppressed is rejected. No threshold stacking. Freeze (3 s, boss 1 s), sound stun (3 s) and a spent-item stun (2 s) never independently open a wipe. Use only mechanics enabled in the scenario. Add strict host and phone bindings for each scenario verb absent from the shared schema. No raw sandbox action or authority-bearing client payload.

### Privacy, verification and shared kit requests

- Build public state from an allowlist. Public roster fields are display identity, node, connectivity, down/stone status and named public roles. Public combat includes visible enemies, resolved hits and active tells. Keep exact hero meters, inventory, pending commands, channel details, lease, item ids, replay keys and raw motion in authenticated self views or server state. Expose only declared objective progress, never raw holdView or kit log payloads. In particular haunt-kit.js cancelHold logs itemId and channelId. Project before recent-event slicing and counting. No command echoes in public logs.
- No nonce, random state, unrevealed selections, private timers or private payloads in public/debug TV, debrief, reconnect, spectator, host-player, error, metrics or replay views. Host promotion grants no additional viewer privileges. Kit plog is a single Director log, not a per-player inbox. Use separate server-only checkpoint data, viewer-local sequences and independent public ids/RNG streams. Avoid private-dependent broadcast timing, revisions, event gaps, truncation, change flags, audio, hold identifiers or target hints. Private changes can update the authorized view on a fixed cadence. Never broadcast a reference player’s you block. A public consequence may disclose its specified result only when it occurs.
- Persist virtual deadlines, outstanding tells, channels, leases, overlap credit, generations, per-viewer cursors, replay state, all scenario flags and isolated RNG states in the server checkpoint. Restore with a fresh real-time baseline and no new draws or duplicate effects. Compare two runs with identical public history and different secrets at identical sample times. Require identical unauthorized payloads, lengths, ids, event counts and send times until authorized disclosure. Include another phone, TV, host, spectator, promoted host, reconnect, errors, checkpoint restore and debrief.
- For each scenario test 1499/1500 ms acknowledgement, duplicate ids, stale finishes, simultaneous expiry and damage, revive contention, host freeze/promotion, allStop twice plus resume, expired PREP, reconnect while down, batch removal, one coarse tick versus many small ticks and a complete solo and multiplayer path. Verify from phone inputs through host projections. These are acceptance criteria, not test results.
- Shared kit requests across Wave 13 include a stable roster/quorum helper, exclusive keyed anchors, ordered answers with attempt ownership, timed private reveals, independent viewer sequences, public log projection, overlapping leased holds with paused credit, a rolling attributed damage window, once-only recovery, scheduled waves and hazards, BFS and stable tie breaks, noise/stillness selection, incapacitation and same-node cures, replay-safe item costs and checkpointable deadlines. Keep scenario win rules in each engine.


## 12. Overseer rulings (r1 and r2, final; folded into the sections above)

| Finding | Ruling as implemented | Test(s) (prefix) |
|---|---|---|
| r1 P1-1 | `TAKEN_LOST` at any time = No-Traitor for the rest: name step satisfied, evidence still required, attempt id rotates | `r1 P1-1` |
| r1 P1-2 | a tracking blip never dodges an open beam tell | `r1 P1-2` |
| r1 P1-3 | electorate frozen at vote open (widened by r2 P2-5) | `r1 P1-3` |
| r1 P1-4 | scenario losses judged while a seat is past grace; roster losses wait for expiry | `r1 P1-4`, `r1 mutant A` |
| r2 P1-1 | evidence holds concurrent | `r2 P1-1` |
| r2 P1-2 | Caller holds concurrent | `r2 P1-2` |
| r2 rulings | thaw holds and revives concurrent too | `r2 concurrency` |
| r2 P2-1 | holders are hittable; R3 greylings spawn at staged evidence | `r2 P2-1`, `r1 mutant D` |
| r2 P2-2 | unanimous electorate resolves at once; solo does not wait | `r2 P2-2`, `solo:` |
| r2 P2-3 | pooled non-Caller damage >= 40; plus two distinct strikers per party stun (a lone traitor could otherwise force `MOULT_RECOVERED_X3`) | `r1 P2 Striker`, `r2 P2-3` |
| r2 P2-4 | a hold begun mid-tell never dodges | `r2 P2-4` |
| r2 P2-5 | downed, frozen and disconnected seats are electors | `r2 P2-5` |
| r2 P2-6 | split vote closes; new vote after 10 s | `r2 P2-6` |
| r2 P2-7 | party beam never targets everyone | `r2 P2-7` |

### 12.1 R3 by party size and pacing

| N | greys | holdMs | beatMs | atkMs | refillMs |
|---|---|---|---|---|---|
| 1 | 1 | 30000 | 45000 | 7000 | 30000 |
| 2 | 2 | 21000 | 14000 | 5000 | 20000 |
| 3 | 3 | 24000 | 15000 | 3500 | 15000 |
| 4 | 6 | 28000 | 15000 | 2000 | 15000 |
| 5 | 7 | 24000 | 10000 | 2000 | 15000 |
| 6+ | 8 (+1 per seat over 6) | 25000 | 10000 | 2000 | 15000 |

All rows are the r4 recommendation (`v-rec2.js`). DESIGN DRAFT.

Bot run on the finished engine, 200 seeds (1-200) per cell; 3 s per hop, 300-900 ms reaction, sidestep 0.6, innocents 80% right. "Scripted" = positions as the R1/R2 script leaves them; "random" = every seat on a random node at R3 entry.

| N | scripted: median s / win % | losses | random: median s / win % | losses | damage per hero (scripted / random) |
|---|---|---|---|---|---|
| 1 | 144 / 77 | 46 wiped | 144 / 77 | 46 wiped | 80 / 80 |
| 2 | **86.8** / 100 | - | 99.8 / 95 | 9 all-frozen, 1 wiped | 45 / 50 |
| 3 | 115 / 100 | - | 100.3 / 98.5 | 3 all-frozen | 36.7 / 40 |
| 4 | 131 / 99 | 2 time-up | 106.5 / 97.5 | 3 time-up, 2 all-frozen | 62.5 / 62.5 |
| 5 | 100 / 99 | 2 time-up | 99.9 / 99.5 | 1 time-up | 22 / 24 |
| 6 | 99.8 / 99.5 | 1 time-up | 91.5 / 99 | 2 time-up | 13.3 / 13.3 |
| 7 | 99.8 / 99 | 2 time-up | 99.5 / 99.5 | 1 time-up | 10 / 10 |
| 8 | 99.5 / 100 | - | 95.5 / 100 | - | 8.8 / 8.8 |

Targets: party 90-180 s, solo 120-240 s. **The duo from the scripted start is not reliably over 90 s:** its median is bimodal, 86.5-86.8 s on seed blocks 1-200 and 401-600, 94.5-94.8 s on blocks 201-400, 601-800 and 801-1000. The pacing test runs 40 seeds by default (duo 94.8 s there; 12 seeds was too noisy), floor 90 s at every party size including 4. Thinnest passing margins at 40 seeds: N=8 random 91.5 s, N=4 random 92.9 s; solo random win 67.5% (floor 60%; 77% at 200 seeds). 5+ seats take little greyling damage. Bot numbers only, no human playtest.

### 12.2 Kit gaps (NOT changed here; haunt-kit.js is out of scope)

- **K1 (r1 P2-8)** nothing is judged outside PLAY, so a roster loss in a breather waits for the breather timer.
- **K2 (r1 P2-9)** `expireSeats` accepts a seat still inside its 60 s grace; the outer session owns the deadline.

### 12.3 Not changed

- "Stuns must not carry" (20 Dec lesson): evidence can still be collected while the beast is suppressed. Not among the rulings for this pass; suppression is bounded by the two-recovery budget.

## 13. Review r3 fixes

| Finding | Fix | Test |
|---|---|---|
| P1-1 extra evidence uncollectable | 8000 ms hold for extra pieces (`EXTRA_HOLD_MS`, DESIGN DRAFT) | `r3 P1-1` |
| P1-2 flapping frozen seat blocks the win | only connected frozen seats block the true name and the R2 clear | `r3 P1-2` |
| P2-3 suppressed proof fired a beam and wave | skipped | `r3 P2-3` |
| P2-4 / P2-8 cooldown skipped by a blip; untested reasons | `tracking-lost`, `disconnected` cost the cooldown | `r3 P2-4/P2-8` |
| P2-5 wrong naming while unsettled | tally waits | `r1 P1-4: MOULT_COMPLETE` (rewritten: this spec's r1 P1-4 judged the naming while unsettled; the Wave 14 ruling "no tier while unsettled" wins) |

Split votes (review section 2): the table cannot be stalled without a loss; unchanged.

**Open.** P2-1 kit-level host pause. P2-2 beam rotation covers two seats at tier 0: least-recently-targeted was tried and dropped, it cut the N=5 median from 99.5 s to 64.5 s. P2-6 pacing: N=4 R3 median 77 s and N=2 84 s (80 seeds; 87 s at 40) are under the 90 s floor; the pacing test now includes N=4 with a 70 s floor. P2-7 duo `MOULT_ALL_FROZEN` and solo wipes: owner tuning. Trio at tier 2: the seat nearest the beast is hit every 6 s and cannot finish even the 8 s hold; the other two can.

## 14. Review r4 (PASS) finishing round

| Finding | Change | Test |
|---|---|---|
| Pacing (§3) | `R3_BY_N` = the recommended rows (§12.1) | `pacing` |
| P2-1 scripted flapping frozen seat | a frozen seat that drops (not the host) stops blocking the true name until it is frozen again | `r4 P2-1` |
| P2-3 seat lifetime | host requirement written under §6 | none (host wiring) |
| P2-5 one start layout | pacing test covers scripted and random starts, 1-8 seats; 4-seat floor back to 90 s | `pacing` |
| P2-7 error code | `finishTrueName` answers `ROSTER_UNSETTLED` while the roster is unsettled | `r1 mutant A` |

§13 "Open" is superseded for P2-6 pacing by §12.1.

**Known limits (not changed):**
- **P2-2** dropping the connection is a free dodge: a target gone through the beam resolve is not frozen; frozen seats that blink off once no longer block the Caller, with no thaw. The P2-1 fix makes the second part slightly easier: one blink is enough for the rest of that freeze.
- **P2-4** a tracking blip discards the whole evidence hold (r4 measured solo win 78% falling to 44% at one blip a minute, on the old numbers).
- **P2-6** 1-2% of N=5..8 runs time out because the same seat near the beast keeps being frozen; another player can take the hold.
- A passive Taken who only votes: the duo cannot win; the trio wins less often than before the new numbers (sidestep 0.6, no wrong naming: 52%, was 65%), N=4 to 6 win as often or more.
