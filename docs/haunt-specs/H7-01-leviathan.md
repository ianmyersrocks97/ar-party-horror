# H7-01 Leviathan serpent "The coil closes" · SPEC (Wave 14) · engine slug `leviathan`

**Scenario id** H7-01.three-seals (catalog slice, `catalog.cjs` line 5). **Definition** campaign.tribute-is-due.draft. **Status of every number**: SOURCE, LOCKED (owner/overseer) or DESIGN DRAFT with a one-line reason. Anything not tagged is a DESIGN DRAFT mechanic implied by the sentence it sits in.

**Evidence** — ROSTER.md row H7-01 (line 76), L02 346–353 (R3 H7 behaviour, HP vestigial, solo rule), L02 161–181 (no-solo-carry §4), L02 405–412 (B2-04-OQ-05 simultaneous actions in solo), catalog.cjs line 5 (roles seal-a hall-fork, seal-b corner-b, seal-c tribute-door, durationMs 5000, collective), Wave 14 brief overseer rulings, haunt-kit.js header, reviewed Wave 13 specs H7-03 and H8-03, Wave 13 reviews guardian-r1, flood-r1, brute-r1, sage-r1.

**PARTIAL in the roster** (what this spec had to invent): the solo rule is open, the coil-close timer is unspecified, R1/R2 are absent, the duo case is absent. All four are DESIGN DRAFT below.

## 1. Fiction (flavor only; no rule lives here)

A serpent the size of the house coils around the TV room. The floor shakes, a door crushes shut, a roar rolls through every room, and the house is suddenly too small for what is in it. Three floodgate seals hold the coil open. The serpent cannot be killed; hurting it only makes it withdraw. Respect rule: satire of the monster genre only, no real belief is a monster.

## 2. Roles, private info, nodes

- **Sealers** (up to 3): each holds one anchor. Public role names `seal-a` hall-fork, `seal-b` corner-b, `seal-c` tribute-door (SOURCE slice roles). A sealer is whoever has a live seal hold at that anchor.
- **Clearer**: anyone idle at a node adjacent to a denied node, holding the clear hold.
- **Striker**: the player whose hit crossed the 50-in-5s threshold (LOCKED). Public while the serpent is withdrawn.
- No hidden seats and no hidden roles. Roles are not assigned; they are what a player is doing.
- **Private info (server-side)**: the sampled crush schedule (when the coil next crushes a door and which anchor) and the boss dodge draws. Both are derived from seed + matchNonce only and never from player answers. The crush time and target become public only when the telegraph opens. Public info: positions, connectivity, down status, who holds which anchor, denied nodes, telegraphs, boss state, suppression, recoveries, deadline, seal progress.
- Self view only: own HP, Sanity, hold channelId and lease, revive progress, tracking.
- **Nodes used**: hall (spawn, start), hall-fork (seal-a), corner-b (seal-b), tribute-door (seal-c), spine (serpent coil node, also swarm spawn), corner-a (swarm spawn), mouth (reachable, unused). Never cellar-mouth, stairwell, yard, sealed. `validateLayout` is called in `begin`.

## 3. Solo rule (declared before start) · DESIGN DRAFT

**Chosen: "solo: hard" with the source's "sequential with a longer timer" variant. Impossible-solo is NOT used.**

Order applied: (1) prefer "sequential with longer timer" if the no-solo-carry lock allows it. It does: the lock is "every R3 win needs 2+ simultaneous roles **in multiplayer**" (overseer ruling text and L02 §4.4 pattern (a), which names H7-01 as the example of the sequential-with-longer-timer solo adaptation). Solo is exempt from the multiplayer 2-role rule. (2) impossible-solo is only the fallback and is therefore unused.

Solo adaptations (shown in the lobby and in the `begin` reply, before the haunt starts, as `soloNotice: "solo: hard"`):
- Boss HP 100 (LOCKED).
- The three seals are held **one at a time**. A completed seal latches for the rest of R3 (`sealed`). Win = all three latched. DESIGN DRAFT reason: the source says exactly "seals are sequential in solo".
- The coil-close deadline is 300000 ms instead of the multiplayer 180000 ms ("longer timer"; 300000 = the shared anti-stall round limit).
- Flood-spawn count is 1 (1 per player, N = 1).
- A latched seal cannot be crushed.
- **Staged seals (r1 P2-3, DESIGN DRAFT):** seal i (0-based, in the order the player sets them) opens at `SOLO_STAGE_CLEARS = [4, 5, 6]` cleared doors. The counts are totals for the whole R3, not per latch: a hero who banks 6 clears first may set all three seals back to back (r2 P2-3).
- Everything else (locks, damage, suppression, tells) is unchanged. Solo is declared by `partyAtStart.length == 1` and never changes during the run.

**Duo adaptation (DESIGN DRAFT, open owner question OQ-1).** Three simultaneous holds are impossible with two bodies. The number of required simultaneous seals is `K = min(N, 3)` for N ≥ 2: with N = 2 the active anchors are seal-a (hall-fork) and seal-b (corner-b) and both must be held at once for 5000 ms. Reason: this keeps the no-solo-carry lock true for every multiplayer party (K ≥ 2 distinct bodies) and keeps the haunt winnable with 2 players. N is fixed at `begin` and never converted on a roster change; a roster that later falls below K retained seats fails INSUFFICIENT_ROSTER.

| Party N | Mode | Seals required | Simultaneous roles | Coil deadline | Boss HP |
|---|---|---|---|---|---|
| 1 | solo: hard | 3 sequential, latched | 1 (exempt) | 300000 ms | 100 |
| 2 | duo | 2 simultaneous | 2 | 180000 ms | 200 |
| 3–8 | party | 3 simultaneous | 3 | 180000 ms | 200 |

## 4. Rounds

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over between phases (kit `homeNode` null, no logical teleport); every seat starts the haunt at hall. Round start sets HP 100 and Sanity 100 for every living seat.

**Swarm unit (the "flood-spawn")**: 20 HP, 10 damage (LOCKED swarm), stable public serial ids `flood-spawn-N`, spawn nodes cycle corner-a, corner-b, spine (shared rule, skipping nothing: denied nodes still accept spawns because enemies traverse denial). Every 4000 ms one shortest-path hop toward the nearest able hero; first attack check at spawn + 6000 ms **+ ((serial − 1) mod 6) × 900 ms** (r1 P2-1: deterministic per-spawn phase from the PUBLIC serial, so units never share a beat; it then repeats every 6000 ms); target = nearest **targetable** hero ≤ 1 hop that is not in a live hold (targetable = connected, living, tracking-immunity not yet active: a hero whose tracking blips on the beat is still locked on their last known node; a hero lost longer than the 2500 ms anti-cheat delay is not selected); locked pid and node; public tell 1000 ms; hit only if the locked target is still damageable, still at the locked node and still in range.

**R1 (DESIGN DRAFT, absent in source: teaches strike and sidestep).** Three flood-spawn at round start. Clear = all three dead. No serpent, no seals. Limit 300000 ms, ROUND_TIME_UP.

**R2 (DESIGN DRAFT: teaches node denial and clear).** Wave one: two flood-spawn at round start. When wave one is dead, wave two starts immediately: two flood-spawn plus one **rehearsal crush**: a hidden uniform pick of one active anchor, public telegraph 3500 ms, then that node is denied (and occupants take 20). Clear = all four flood-spawn dead AND the rehearsal denial cleared by a clear hold. Limit 300000 ms, ROUND_TIME_UP. The serpent itself is not present in R2. On R2 clear the denial, telegraph and counters are erased: no rehearsal state carries into R3.

**R3 (the fight).** Starts at virtual time T with every denial erased and no sealed seal.
- Deadline D = T + 180000 ms (duo and party) or T + 300000 ms (solo). Public countdown. At now ≥ D fail COIL_CLOSED before a same-time finish. The deadline is never extended and is only frozen by stop and host pause.
- The serpent is present at **spine** (DESIGN DRAFT: spine touches hall-fork, corner-b and tribute-door, so every anchor is within one hop of the coil, and every anchor is within strike range). It never moves.
- N flood-spawn at entry; refill up to N live every 30000 ms (never accumulates missed refills; skipped while the serpent is withdrawn or while a refill cannot be scheduled).
- **Lash** (boss attack): every 8000 ms (Talos 8000 precedent) the serpent picks the nearest targetable hero (same rule as the swarm, r1 P2-2) ≤ 1 hop from spine that is not in a live hold, locks pid and node, opens a public 1500 ms tell, hits 20 (LOCKED). No eligible hero → the lash is skipped, nothing is queued.
- **Seals open only after enough crushed doors are CLEARED (r1 P2-3, DESIGN DRAFT; replaces "seals open at the first landing").** `beginSeal` is refused with SEALS_LOCKED until `clearsDone >= clearsNeeded`. Multiplayer (duo and party): `SEAL_OPEN_CLEARS = 5` cleared doors (a clear = a finished `finishClear` on an R3 denial; the R2 rehearsal does not count and R3 starts at 0). Solo: staged `[4, 5, 6]` (see §3). Reason: the first-landing gate left R3 a ~13 s (party) / ~25 s (solo) formality; the source mechanic is the Tentacle Denial loop, so the coil now has to be forced open door by door. The first landing still also opens nothing by itself, so a pre-positioned party can never finish before the coil has acted. Public `clearsDone` / `clearsNeeded` / `sealsOpen`. Crush gap after each clear stays 15000-25000 ms, so the pacing FLOOR is 4500 (first landing) + 2000 (clear) + 4 × (15000 + 3500 + 2000) = 88500 ms before the fifth clear, then 5000 ms of hold: no party win under ~93.5 s; solo no win under ~114 s (sixth door + hold).
- **Coil crush** (Tentacle Denial): a hidden schedule (see §6): after a public **roar** and a 3500 ms telegraph on one anchor, that anchor becomes **denied**. Occupants take one boss hit of 20 if still there at impact (avoid by leaving; sidestep does not apply because the crush has no hero target). A denied node cannot be entered; it can be left. At most one crush is in flight or denied at a time; the next crush is scheduled only after the denial is cleared.
- **Crush never lands on a held anchor**: selection excludes any anchor that has a live seal hold, is already denied, or (solo) is latched sealed; `beginSeal` is refused at a node with a crush telegraph (COIL_INCOMING). If no anchor is eligible the crush is skipped and re-tried 5000 ms later.
- **Hold shield (overseer re-board lesson, DESIGN DRAFT)**: a hero in a live seal or clear hold is never selected by a lash or a flood-spawn attack, and an attack already locked on them resolves as `shielded` (no damage, no interrupt). Reason: with N = 3 all three sealers are in holds, so an unavoidable hit on the only valid target would make the objective impossible.
- **Suppression** (LOCKED 50 damage in (now−5000, now], crossing hit owns the Striker; 12000 ms DESIGN DRAFT overseer ruling that includes the 2 s stun): the serpent withdraws. Boss damage is rejected while withdrawn. Pending lash and crush telegraphs are cancelled, the crush schedule and lash cadence pause, an existing denial stays. When the 12000 ms elapse the serpent **recovers** exactly once: boss HP is SET to floor(50% of max) (never healed +50%), history cleared, recoveries + 1, cadence restarts from now, a crush is rescheduled if none is denied. **Three recoveries lose** (LEVIATHAN_RECOVERED_X3). A window in which the seals close is a win, not a recovery.
- Boss HP floors at 1 while active (HP is vestigial, L02 346–353: the serpent cannot be killed); no HP-only fall or win. Boss dodge 10% per legal strike, independent server draw, dodge still consumes the cooldown (DESIGN DRAFT, L02 "Dodge 10%").

**Seals.** `beginSeal` at an active anchor starts a 5000 ms hold (SOURCE 5 s) with a normal kit lease (1500 ms, renewed only by holdAck). Exclusive holder per anchor.
- **Multiplayer (K ≥ 2)**: the coil closes when all K active anchors have a valid live hold **continuously for 5000 ms at the same time**. The overlap clock is `max(startedAt of the K holds)`; it resets to zero whenever any holder moves, is hit, goes down, loses tracking, disconnects, cancels or lets the lease lapse (a replacement hold starts a new overlap). A dropped role resets the overlap; it never auto-completes and never banks progress. When overlap ≥ 5000, any holder's `finishSeal{channelId}` closes the coil: win LEVIATHAN_THREE_SEALS. Sequential seals do not count (SOURCE).
- **Solo**: `finishSeal` after 5000 ms of that hold latches that anchor (no overlap needed). Win when three anchors are latched.
- Win requires: now < D, every K holder valid (connected, tracking, upright, at node, leased), roster settled, at least `requiredHumans` retained seats.

## 5. Win and loss codes

| Code | Meaning | Precedence |
|---|---|---|
| LEVIATHAN_THREE_SEALS | R3 win (all active seals closed; two seals in a duo) | last, only if nothing above fired |
| ROUND_TIME_UP | R1 or R2 300000 ms backstop | 1 (timeout) |
| COIL_CLOSED | R3 deadline D reached | 1 (timeout, beats same-time finish) |
| PARTY_WIPED | zero living seats in a non-empty roster | 2 |
| INSUFFICIENT_ROSTER | retained seats < requiredHumans (1 solo, K multiplayer) after expiry; never converts to solo | 3 |
| LEVIATHAN_RECOVERED_X3 | third recovery | 4 |

Loss order after timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss, then win. Terminal states are final (kit HAUNT_OVER). No judgement while frozen, stopped, or with an unsettled roster batch.

## 6. Hidden schedule (the only private mechanic)

- Sampled from a counter-based stream over `mixSeed32(mixSeed32(seed, matchNonce) ^ salt, n)`. Streams: CRUSH_TIME, CRUSH_TARGET (index = crush ordinal), BOSS_DODGE (index = strike draw counter). Nothing is ever derived from player answers or timing.
- Crush delay: first crush at R3 entry + uniform integer [1000, 4000] ms (so it lands 4500-7500 ms in; the same range is reused when a withdrawal cancelled the first telegraph); each later crush at clear time + uniform integer [15000, 25000] ms (DESIGN DRAFT: an early first denial makes a clear part of every run; the later gap of at least 15000 ms leaves room for a 5000 ms overlap, so a crush can never make the win impossible). Target: `eligible[floor(u × eligible.length)]` over eligible anchors in ascending node id (eligibility is a function of public hold/denial state).
- The coil crush time and target are absent from every public view, log and error until the telegraph opens. The roar and telegraph open at the same instant and are public.
- Director snapshot and the private log carry the schedule; the checkpoint carries it (server-private).

## 7. Commands (every command, every error)

Envelope errors (kit, before anything runs): INVALID_COMMAND (not an object, commandId or integer stopGeneration missing), UNKNOWN_PLAYER, NOT_CONNECTED, STALE_GENERATION, HOST_PAUSED, STOPPED, TRACKING_LOST. Every reply (ok or error) echoes `commandId` to the sender only. Replay by tuple `[pid, commandId]` returns the stored reply with `replayed: true`.

| Command | Fields | Success | Errors |
|---|---|---|---|
| `begin` | host only | `{phase, bossHpMax, soloHard, soloNotice, sealsRequired, sealMode}` (declares solo/duo/party before start) | NOT_HOST, WRONG_PHASE, NOT_ENOUGH_PLAYERS, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` | host only | `{phase}` | NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED |
| `skipBreather` | host only | `{phase}` | NOT_HOST, WRONG_PHASE |
| `allStop` | any connected seat | `{stopGeneration}` (idempotent) | HAUNT_OVER |
| `resume` | host only | `{stopGeneration}` | NOT_HOST, NOT_STOPPED, HAUNT_OVER |
| `trackingState` | `state` | `{state, trackingImmune}` | INVALID_TRACKING_STATE |
| `move` | `toNodeId` | `{nodeId}`; cancels the mover's hold and revive | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, NODE_DENIED |
| `pickupItem` / `dropItem` | `itemId` | (no item exists in this haunt) | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, ITEM_UNAVAILABLE (generic; never reveals who holds what) |
| `strike` | `targetId`, optional `weapon` = `sword` (20, default) or `punch` (10) | `{targetId, damage, dodged, ...}`; boss: `{fell, windowDamage}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (targetId/weapon), ALREADY_CHANNELLING, UNKNOWN_TARGET, TARGET_DEAD, NOT_IN_PLAY (no serpent in R1/R2), OUT_OF_RANGE (> 1 hop), LEVIATHAN_WITHDRAWN, COOLDOWN (1000 ms per actor) |
| `sidestep` | none | `{dodged}` evades every attack aimed at you resolving within 500 ms | PLAYER_DOWNED, WRONG_PHASE, ALREADY_CHANNELLING, NO_CHARGE, SIDESTEP_TOO_EARLY |
| `beginSeal` | none | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE (R3 only), ALREADY_CHANNELLING, NOT_AT_SEAL (not an active anchor), SEALS_LOCKED (fewer than `clearsNeeded` crushed doors cleared), NODE_DENIED, COIL_INCOMING (crush telegraph on this node), SEAL_ALREADY_SET (solo latch), ANCHOR_BUSY |
| `finishSeal` | `channelId` | multiplayer win `{completed, outcome}`; solo `{completed, sealed, remaining}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (channelId), NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_TOO_SHORT (own or overlap < 5000 ms; no mutation, no renewal), PARTNERS_NOT_READY (a required anchor has no valid hold; the hold continues), HOLD_INTERRUPTED (predicate false, hold cancelled), ROSTER_UNSETTLED |
| `beginClear` | `nodeId` (the denied node) | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, ALREADY_CHANNELLING, NOT_DENIED, NOT_NEAR_DENIAL (actor must be idle at a node adjacent to the denied node, never inside it), CLEAR_RESERVED |
| `finishClear` | `channelId` | `{completed, nodeId}` | as `finishSeal` except PARTNERS_NOT_READY / ROSTER_UNSETTLED |
| `holdAck` | `channelId` (required while holding) | `{acked, leaseExpiresAt}` | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `cancel` | `channelId` (required while holding) | `{cancelled}` | INVALID_COMMAND, STALE_CHANNEL |
| `revive` | `targetId` | `{completeAt}` (3000 ms, 50 HP, 0 Sanity, kit-busy, outside the hold map) | PLAYER_DOWNED, WRONG_PHASE, NOT_DOWNED, NOT_CONNECTED, ALREADY_CHANNELLING, WRONG_NODE (> 1 hop) Revives of one target are concurrent: first to finish wins, the others are dropped. |
| `cancelRevive` | none | `{cancelled, targetId}` | NO_ACTIVE_REVIVE |

Prompt/answer commands: none exist in this haunt, so no attempt id is needed. The equivalent protections are the required `channelId` on holdAck/cancel/finish, and the kit's tuple replay key. A delayed `finishSeal` or `finishClear` for an older hold returns STALE_CHANNEL and never applies to a replacement.

## 8. Privacy rules

- Public state is built from an allowlist: roster = id, name, nodeId, connected, downed; enemies (id, kind, nodeId, health); active tells (id, kind, sourceId, targetId, nodeId, hitInMs); seals (anchor, holder id, denied, sealed, progress); boss (state, hp, maxHp, strikerId, suppression remaining, recoveries, deadline); log through a public projection. Exact hero HP, Sanity, hold channelId/lease and tracking stay in the owner's `you`. **Amended (r1 P2-5a, same as every reference engine):** hits (`damage {playerId, amount, source}`) and revives (`haunt.revives`, `revived`) are public events, so a hero's HP is derivable by a watcher of the full log; see OQ-8.
- The crush schedule (next crush time, target, ordinal draws) and the boss dodge stream index exist only in the Director snapshot, the private log and the server checkpoint. Two runs with identical public history and different `matchNonce` produce byte-identical unauthorized views, logs and errors until a telegraph opens (and the telegraph itself is the authorized disclosure).
- Kit public `hold-cancelled` carries `{kind, playerId, nodeId, reason}` only. `channelId` and item ids go to the private log.
- Item errors are generic (ITEM_UNAVAILABLE). No command echoes in public logs. Host promotion grants no extra privilege.

## 9. DESIGN DRAFT register (constants as implemented)

| Constant | Value | One-line reason |
|---|---|---|
| Solo rule | sequential, latched seals, "solo: hard" | source solo variant; lock exempts solo |
| Duo K | min(N,3) simultaneous seals | keeps no-solo-carry and winnability with 2 |
| COIL_LIMIT party / solo | 180000 / 300000 ms | coil-close timer unspecified; flood 180/240 precedent, solo uses the 300000 backstop |
| ROUND_LIMIT_MS (R1, R2) | 300000 | shared anti-stall backstop |
| SEAL_MS | 5000 | SOURCE |
| CLEAR_MS | 2000 | H7-02 Kraken "clear denied node (2s)" precedent |
| BOSS_NODE | spine | adjacent to all three anchors |
| CRUSH_TELL_MS | 3500 | roar is the warning; wide route window (tell ≥ 1000 LOCKED) |
| CRUSH first / next | [1000,4000] / [15000,25000] ms | early first denial that opens sealing, room to seal after |
| Seals gate | SEALS_LOCKED until 5 doors cleared (party/duo), solo stages [4,5,6] | pacing: R3 median ~118 s party / ~144 s solo instead of ~14 s / ~25 s |
| Attack stagger | first beat + ((serial-1) mod 6) × 900 ms | no shared dodge rhythm (Wave 14 lesson) |
| Tell targeting | connected, living, not tracking-immune (blip-proof) | Wave 14 lesson / r1 P2-2 |
| CRUSH_RETRY_MS | 5000 | no eligible anchor |
| LASH_EVERY_MS / LASH_TELL_MS | 8000 / 1500 | Talos cycle precedent |
| BOSS_DODGE | 0.10 | L02 R3 H7 "Dodge 10%" |
| SUPPRESS | 50 in 5000 ms, 12000 ms | LOCKED threshold, overseer duration |
| RECOVERY | HP set to floor(50% max), 3 recoveries lose | overseer rulings |
| Hold shield | live hold = never targeted, locked attacks resolve `shielded` | overseer re-board lesson |
| R1 / R2 shape | 3 swarm / 2+2 swarm + rehearsal crush | shared shape; rehearses strike, sidestep, node clear |
| Punch | 10 | LOCKED §R weapon value, optional `weapon: "punch"` |
| Swarm numbers | 20 HP, 10 dmg, move 4000, first attack 6000 (+ stagger), repeat 6000, tell 1000, refill 30000 | shared rules |

## 10. Open owner questions (the DESIGN DRAFT default in brackets is what the engine does)

- **OQ-1** Duo: is `K = min(N,3)` acceptable, or should N = 2 be refused as impossible-multiplayer before start? [engine: duo plays with 2 seals]
- **OQ-2** Solo coil timer: is 300000 ms the intended "longer timer"? [300000]
- **OQ-3** Should the serpent's recovery count (3 = lose) apply to a haunt whose win is non-combat, where the stun is optional? [yes, per overseer ruling; a suppression window that ends without the coil closing is one recovery]
- **OQ-4** Should the crush be allowed to land on a node that has a live hold? [no: held anchors are excluded and holds are shielded; because that would let a pre-positioned party skip the mechanic, sealing is gated on the first landing instead]
- **OQ-5** D283 Harpoon (30 damage, ranged, 2 uses) is listed for this scenario in the catalog. [not implemented: no item exists in this engine; pickup/drop answer ITEM_UNAVAILABLE]
- **OQ-6** Flood-spawn "1 per player" source value and the serpent's 30% Fear save. [1 per player implemented; Fear/Sanity save not implemented, it needs the shared Sanity-save lane]
- **OQ-7** (r1 P2-3) Pacing: is a ~2 min party / ~2.5 min solo R3 (5 cleared doors, solo staged 4/5/6, coil deadline unchanged at 180 s / 300 s) the intended length, and should a PERFECT-reflex player (sidesteps every tell, leaves every crush telegraph) take zero damage? [engine: yes to both; an ordinary player with ~85% reaction takes median 40-60 damage and loses ~5-10% of runs; numbers in §13]
- **OQ-8** (r1 P2-5a) Public hit/revive events let a log watcher derive exact hero HP, which §8 originally kept private. [engine: same as the reference engines; amended §8; dropping `amount`/revive detail needs a shared decision]

## 11. Acceptance (what the tests prove)

Solo win (three sequential seals through a crush and clear), duo win (two simultaneous seals), party win (three), min-player run; staggered attack beats, tracking-blip lashes, the cleared-door seal gate and solo stages, terminal timers nulled, judgeUnsettled (deadline and X3 while a seat is past grace); every loss code (ROUND_TIME_UP, COIL_CLOSED, PARTY_WIPED, INSUFFICIENT_ROSTER, LEVIATHAN_RECOVERED_X3); each command's happy path and every error; no overlap banking (holder drops at 4999 ms resets to 0); no solo carry in multiplayer (one holder never wins); 1499/1500 ms lease; suppression boundary; recovery HP set to 50%; privacy differential over two nonces; chunked vs coarse advance over 50+ seeds with seat expiry and active holds; checkpoint/restore mid-R3 and `restore(cp, realNow)` rebase; host freeze and promotion; allStop twice plus resume; six hand mutants each killed.

## 12. Kit gaps (implemented locally)

- Collective overlap holds (N simultaneous holds, shared 5 s clock, reset on any drop) have no kit helper; the overlap is derived locally from the K holds' `startedAt`, leases and predicates, so it needs no extra checkpoint field.
- A "hold shield" predicate for attack target selection has no kit helper (local).
- Counter-based hidden streams (`mixSeed32` over salt + ordinal) are local.


## Shared replacement text for all four engines · DESIGN DRAFT

The following defaults apply unless the scenario above specifies a narrower rule. Owner locks and the six overseer rulings stand. L02 means the cited boss lane. LOCKS means decisions-20261110-user-locks.md. Code references describe the local working tree at review, including the in-progress kit. These are requirements for builders, not claims that the kit already implements them.

### Match and roster

- Preserve LOCKS §E V2 selection and walk. The suggested game type is a compatible lobby default for a directly selected scenario only. Use the seven playable roles in the authoritative room graph. Exclude no-go, stairs, outside and locked nodes from every path. Require connected roles and reachable interactions at setup. Reject unsupported layouts before begin. Never trust a client-supplied location, duration, hit amount or role.
- Follow kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE or FAILED. Host begin locks 1–8 seats, all connected. No late joins. Record N = partyAtStart.length and solo = N == 1 for the entire run. Show “solo: hard” and adaptations in lobby and at begin, before start. Host start needs PREP and all reserved seats connected. No mandatory find quota in these four drafts. If a seat expires in PREP, rebuild a fresh lobby for remaining connected seats, including an empty lobby if none remain, with a fresh nonce and no old replay cache.
- Start each play round at hall, 100 HP and 100 Sanity. On clear cancel channels and attacks, reset transient statuses, noise, waves, cooldowns on strikes and round timers, heal and regroup at hall. Retain spent charges, item cooldown deadlines and specified objectives. Breathers last 45000 ms or until host skipBreather, with no attacks. No time limit in PREP. DESIGN DRAFT anti-stall backstop for active rounds without a shorter deadline is 300000 ms per round, then ROUND_TIME_UP. Announce this deadline. Pause clocks as below.
- Living = retained non-downed hero, including a disconnected reservation through the reconnect grace period. Able = living, connected, tracking, not stone. Only able actors fill active roles or initiate gameplay. Follow Demon tracking protection after 2500 ms of lost tracking. Before that, outstanding attacks may still hit a connected, living, non-stone target at its locked node. New attacks only select able actors. A disconnect never changes solo mode, quota, HP scale, spawn budget or clock. Non-host disconnect immediately invalidates that actor’s channels, dependent roles and revives involving them. Reconnect restores the same identity, state and position, with no automatic re-hold. Host drop instead freezes play per kit. Release expired seats together at the host’s 60000 ms reconnect deadline via expireSeats, return portable items at their node, promote once, then judge once. Apply the kit’s virtual seatLive cutoff for living counts. Only a host expiry batch removes reservations or changes retained headcount. If the cutoff and host batch differ, block quorum changes and roster-driven wins or losses until the batch or reconnect settles. No action on an empty roster except session cleanup. If retained seats fall below the scenario’s required human count after expiry, fail INSUFFICIENT_ROSTER. Never convert multiplayer to solo. Downs are revivable, never a quota discount.
- ANY connected seat may allStop, including downed, stone or tracking-lost players. STOPPED is a resumable latch. Bump generation once, invalidate channels, revives and pending attacks. No attempt penalty from stop cleanup. Host resume restores the logical phase and remaining timers. Re-telegraph interrupted attacks for their full tell without duplicating them. A safety stop never rerolls an announced target. Host loss freezes virtual time, leases, attacks and judgement in place until reconnect or promotion. A frozen hold only survives if still valid on thaw. Reconcile expired seats first. Neither host loss nor allStop automatically produces HOST_LOST or HAUNT_STOPPED. Respect explicit outer-session abort separately.

### Commands, clock and ties

- Bind pid to the authenticated connection. Require commandId and stopGeneration. Advance authoritative virtual time to receipt before evaluating commands. Use kit envelope, replay by [pid,commandId] after validation, echo commandId only to sender on success/error. No repeated effects. Reject old generations, wrong phases and post-terminal play. Resolve commands at identical times in server receipt order. Emit one terminal transition at most.
- Accrue only the preceding valid interval. Split coarse ticks at each deadline, including private deadlines. At a tie process phase timeout first, then lease/window expiry, due attacks/hazards and status changes, invalidations, valid revive completions, roster and loss checks, then objective clear and incoming actions. Defer all terminal decisions until a simultaneous batch settles. Loss order after timeout is PARTY_WIPED (zero living in nonempty roster), INSUFFICIENT_ROSTER, scenario loss, then win. An expiry or hit at finish beats finish. Check after every clock step, command, reconnect, expiry batch and resume. No judgement while frozen.
- One channel per actor, including revive. Reject competing starts with ALREADY_CHANNELLING. One exclusive holder per objective anchor/target unless specified. Return channelId on begin. Require the current actor, kind, generation and matching channelId on holdAck, cancel and finish for these holds, even if the shared schema permits omission. Stale id cannot affect a replacement. Initial lease [begin,begin+1500 ms), renewed only by a fresh holdAck before expiry to now+1500 ms. Send every 500 ms while pressed. completeAt is an earliest finish, never a lease. Require an explicit finish for finite holds at elapsed ≥ duration and recheck all predicates. Reject short finishes without renewal or mutation. Release sends cancel. No progress while paused by a missing dependency.
- Accepted move{toNodeId} advances one legal edge, including host pose hops. Leaving an anchor, positive HP damage, down, tracking loss, stone, invalid target, cancellation, disconnect or lapse interrupts the actor’s channel immediately. Sanity-only changes do not. An illegal move has no effect. No strike, pickup, item use, sidestep or other objective action while busy. Allow movement and item pickup/drop in PREP, play and breathers. Item pickup requires a free slot and same-node unowned instance. Drop requires ownership. Use Demon capacity rules. Charge only successful validated effects.
- During play revive{targetId} requires another connected downed hero ≤1 hop away, no other revive on that target. As in Demon this is a kit-busy timed revive, outside the hold map, auto-resolving after 3000 uninterrupted ms to 50 HP and 0 Sanity. cancelRevive takes no target. Recheck range and state. No use-speed adjustment. Clamp meters to 0–100. Zero Sanity alone never downs a hero.
- Use phone touch at a validated node for taps and holds. No speech recognition, physical prop, hand tracking, animated hands or vertical-item inference. Wire host strict schemas, phone controls and the public TV allowlist for new verbs and states. Existing unified-haunt.ts only forwards engine motion reports to Golem and gates spatial sidestep by haunt. Extend routing where required. Touch sidestep is available during a targeted dodgeable tell. No microphone dependency.

### Combat and deterministic scheduling

- Use Demon’s strike{targetId}, same or adjacent, 1000 ms cooldown per actor, base 20 for the default sword strike. No arbitrary damage command. Keep LOCKS §R weapon values (punch 10), exact tier then affinity, integer charges, and separate throw durability under §Y. No movement-speed modifiers. No named game selection changes these combat rules. Dodge rolls, if specified, are independent server draws per legal strike, consume cooldown and deal zero on dodge. No dodge otherwise. All bosses have 200 HP, solo 100, 20 per damaging hit. Normal secondary 100/20, swarm 20/10. None of these bosses grants a kill win at zero HP.
- R1 spawns three swarm at round start. R2 spawns two at start and two immediately after wave one clears. No replacement until the next specified wave. Unless overridden, clear on all scheduled enemies dead. R3 support spawns at entry and refills to N live every 30000 ms, never accumulates missed waves. Spawn in repeating corner-a, corner-b, spine order, skipping blocked nodes. Give enemies stable public spawn serials independent of private draws. Every 4000 ms take one shortest legal hop toward nearest able hero unless attacking or co-located. Use shortest path distance, then target node and pid in ordinal order. Pick the ordinal-first legal next hop among shortest paths. First attack check at spawn+6000 ms, repeat every 6000 ms. Target nearest able hero ≤1 hop away, lock pid and node, telegraph publicly 1000 ms, then hit only if still damageable there and in range. One hit per attack. One sidestep in the last 500 ms before impact evades all currently targeted dodgeable attacks resolving within 500 ms. Death or stun cancels outstanding attacks. Public audio always has a visual equivalent.
- Threshold uses summed successful server damage across actors in (now−5000 ms, now]. The hit crossing 50 owns the stun. Clear history on trigger, recovery and phase change. Retain 2 s ordinary stun where applicable. For an eligible R3 boss use the overseer’s 12000 ms suppression including that stun, never 14000 ms. Boss damage while suppressed is rejected. No threshold stacking. Freeze (3 s, boss 1 s), sound stun (3 s) and a spent-item stun (2 s) never independently open a wipe. Use only mechanics enabled in the scenario. Add strict host and phone bindings for each scenario verb absent from the shared schema. No raw sandbox action or authority-bearing client payload.

### Privacy, verification and shared kit requests

- Build public state from an allowlist. Public roster fields are display identity, node, connectivity, down/stone status and named public roles. Public combat includes visible enemies, resolved hits and active tells. Keep exact hero meters, inventory, pending commands, channel details, lease, item ids, replay keys and raw motion in authenticated self views or server state. Expose only declared objective progress, never raw holdView or kit log payloads. In particular haunt-kit.js cancelHold logs itemId and channelId. Project before recent-event slicing and counting. No command echoes in public logs.
- No nonce, random state, unrevealed selections, private timers or private payloads in public/debug TV, debrief, reconnect, spectator, host-player, error, metrics or replay views. Host promotion grants no additional viewer privileges. Kit plog is a single Director log, not a per-player inbox. Use separate server-only checkpoint data, viewer-local sequences and independent public ids/RNG streams. Avoid private-dependent broadcast timing, revisions, event gaps, truncation, change flags, audio, hold identifiers or target hints. Private changes can update the authorized view on a fixed cadence. Never broadcast a reference player’s you block. A public consequence may disclose its specified result only when it occurs.
- Persist virtual deadlines, outstanding tells, channels, leases, overlap credit, generations, per-viewer cursors, replay state, all scenario flags and isolated RNG states in the server checkpoint. Restore with a fresh real-time baseline and no new draws or duplicate effects. Compare two runs with identical public history and different secrets at identical sample times. Require identical unauthorized payloads, lengths, ids, event counts and send times until authorized disclosure. Include another phone, TV, host, spectator, promoted host, reconnect, errors, checkpoint restore and debrief.
- For each scenario test 1499/1500 ms acknowledgement, duplicate ids, stale finishes, simultaneous expiry and damage, revive contention, host freeze/promotion, allStop twice plus resume, expired PREP, reconnect while down, batch removal, one coarse tick versus many small ticks and a complete solo and multiplayer path. Verify from phone inputs through host projections. These are acceptance criteria, not test results.
- Shared kit requests across Wave 13 include a stable roster/quorum helper, exclusive keyed anchors, ordered answers with attempt ownership, timed private reveals, independent viewer sequences, public log projection, overlapping leased holds with paused credit, a rolling attributed damage window, once-only recovery, scheduled waves and hazards, BFS and stable tie breaks, noise/stillness selection, incapacitation and same-node cures, replay-safe item costs and checkpointable deadlines. Keep scenario win rules in each engine.


## 13. r1 fix record (Wave 14 review round 1, 5 P2) · after-numbers

Harness: `C:/haunt-work/wave14/_scratch/leviathan-fix/play2.js` (40 seeds per party size, public commands only from R3 on; players stand on their anchor, sidestep tells in the last 500 ms, leave a crush telegraph aimed at their node, clear denials, hold/ack/finish, strike adjacent swarm units while idle; `REACT` = chance each reflex happens in time). The reviewer's `probe-play.js` predates the clear gate (its solo hero never clears a denial that is not its own anchor, so it stalls); use play2.js, but its duo and party-3 COIL_CLOSED rows are a harness revive gap, not game losses: the r2 reviewer's `_scratch/leviathan-r2/bot.js` wins 40/40 at every size (r2 P2-6). Snapshot before: `snapshots/leviathan-v1`.

| Mode | Before: R3 median (s) / dmg median / win | After, perfect reflex (react 1.0): R3 min/median/max / dmg / win | After, ordinary (react 0.85): R3 median / dmg median / win |
|---|---|---|---|
| Solo (hard) | 25.5 / 0 / 40/40 | 129 / 144 / 158 s / 20 / 40/40 | 144 s / 40 / 36/40 (4 wipes) |
| Duo | 13.75 / 0 / 40/40 | 106 / 118 / 127 s / 0 / 40/40 | 118 s / 60 / 38/40 (2 timeouts: a down was never revived by the duo script) |
| Party 3 | 13.75 / 0 / 40/40 | 106 / 118 / 127 s / 0 / 40/40 | 118 s / 60 / 38/40 |
| Party 4 | 13.75 / 0 / 40/40 | 106 / 118 / 127 s / 0 / 40/40 | 118 s / 60 / 40/40 (the spare revives) |

"Solo: hard" is now the slowest mode (144 s vs 118 s), takes the most damage per hero and has the lowest ordinary win rate. Constants chosen (DESIGN DRAFT): `SEAL_OPEN_CLEARS = 5`, `SOLO_STAGE_CLEARS = [4,5,6]`, `ENEMY_STAGGER_MS = 900` × 6 slots, crush gap [15000,25000] and deadlines 180000 / 300000 unchanged (tried 4 and [3,4,5] first: party 91 s / solo 119 s, too short). Owner locks untouched (200/100 HP, 20/10, 50 in 5 s, 12 s, recovery SETS 50%, no speed change, holders shielded).

| Finding | Fix | Tests |
|---|---|---|
| P2-1 shared beat | per-spawn first-beat phase from the public serial | `P2-1 stagger: each flood-spawn attack beat…`, `P2-1 stagger: an R3 party of 4…` |
| P2-2 tracking blip | lash and swarm select targetable heroes (blip-proof, immune after 2500 ms) | `P2-2 tracking blip` ×3 |
| P2-3 pacing | cleared-door seal gate, solo stages, public clearsDone/clearsNeeded | `P2-3 seals open only after…`, `P2-3 solo stages…`, FULL LIVE RUN floors, play2.js |
| P2-4 mutants | 10 survivors killed | `P2-4 [m05,m51]`, `[m32]`, `[m35]`, `[m52,m47]`, `[m07,m08]`, `[m33]`; m53 by `P2-2` |
| P2-5 hygiene | terminal timers nulled; disconnect reason target-disconnected; seat-expired revive log; HP-in-log amended (OQ-8) | `P2-5b`, `P2-5c` |
| judgeUnsettled | already wired (:120); added the test | `kit judgeUnsettled: the deadline and the third recovery…` |
