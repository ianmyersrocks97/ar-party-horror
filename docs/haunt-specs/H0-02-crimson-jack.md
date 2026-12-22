# H0-02 Crimson Jack "Lay him right" · SPEC (Wave 15) · slug `crimson-jack`

**Status:** review edits applied (five-specs-opus.md, v1 kept as H0-02-crimson-jack.v1.md); engine review r1 fixes applied (reviews/crimson-jack-r1.md, conductor rulings); engine `gameplay-dev/minotaur/crimson-jack-haunt.js`. **Tags:** SOURCE (cited line), LOCKED (owner), OWNER-A (PROPOSALS.md §1 Proposal A plus its shared rules, approved 21 Dec 2026), RULING (WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without another tag is DESIGN DRAFT, flow steps included.

**Scenario id** `H0-02.lay-him-right` (DESIGN DRAFT: no slice exists). **Definition** `campaign.tribute-is-due.draft` (the shared infrastructure definition every engine uses; a new id is unknown to campaign-lifecycle.cjs).

**Source:** L02:269 (returning killer, one tier higher per wrong rest), L02:276 (solo Heir, no traitor, no vote, door + rite). Everything else is OWNER-A or DESIGN DRAFT.

**Core loop:** pool private burial clues, carry the right gift to the right grave, knock Jack down, hold the rite while a friend holds the door.

**Owner shared rules (PROPOSALS.md, approved):** Boss Health 200 party / 100 solo; hits do 20; downed friend 3 s revive (locks). Where Health does not win the fight it is only a progress bar. Every boss attack is warned about 1.5 s ahead and attacks are staggered. Everyone down = loss, plus this haunt's listed loss. With 2+ players, winning always needs two people doing different jobs. Solo is announced as "solo: hard" before the start. All use `haunt-kit.js`: phases, held buttons, revive, private per-phone screens, ALL-STOP.

## 1. Fiction (flavor only)

Crimson Jack has been buried badly before and walked home each time. The mourners each remember one thing about how it must not be done.

## 2. Roles, private info, nodes

| Role | What they do | Tag |
|---|---|---|
| Heir | carries the gift and holds the rite. One public seat, seeded pick at `begin`; the role can pass (§9) | OWNER-A; passing is RULING |
| Mourners | every seat holds private clues, Heir included | OWNER-A; Heir holding some is DESIGN DRAFT (needed for duo) |
| Doorkeeper | any non-Heir seat currently holding the door (not a fixed seat, so no deadlock) | OWNER-A role; DESIGN DRAFT assignment |

- **Door:** `hall-fork`. **Grave spots:** `corner-a`, `corner-b`, `mouth`, `tribute-door`. **Gifts:** ring, bread, coin, lantern: four kit items STAGED at `hall`, carry capacity 1, and only the Heir can pick one up (else one seat could walk off with the right gift). **Facings:** hearth, door, window, stair (a tap choice, not phone heading). All DESIGN DRAFT.
- **Jack spawns** at `mouth`. **Husks** spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **Answer:** one spot × one gift × one facing, each uniform and independent from the kit RNG = 64 combinations.
- **Clues:** nine negations, three per category ("not the ring", "he does not face the hearth"), naming every wrong option once.
- **Deal (N ≥ 2):** list the nine clues in category order (spot, gift, facing; order inside a category seeded). Clue `i` goes to seat `i mod N` in sorted seat order. Result: N=2 → 5/4 clues, never all three of one category on one phone; N=3 → one per category each; N=4..8 → every seat at least one, none holds two of one category (N=4: 3/2/2/2; N=8: 2 then 1 ×7).
- **Late copy (N ≥ 3, RULING):** 60000 ms after a clue surfaces it also appears on the next retained seat's phone (sorted order, wrapping), so one silent seat cannot sink the party. N=2 never copies.
- **Solo:** no deal. Three mourning stones: spot clues at `corner-a`, gift clues at `spine`, facing clues at `corner-b`. `readStone` at the node adds those three to the Heir's `you` until the next reshuffle.
- **Private:** the answer (server only), each seat's clues. **Public:** Heir, Jack's node, tier (= wrong rests), down/up state, Jack Health bar, door state, tells, carried gifts, holds by player.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (OWNER-A)

The player is the Heir, gets all clues by walking to the stones, and does door then rite one after the other: a completed door hold **bars** the door for 30000 ms.

## 3. Scaling, 1 to 8 players

| N at begin | Clues per seat | Jack HP | R3 husks live cap (`ceil(N/2)`) | Door | Holds needed together |
|---|---|---|---|---|---|
| 1 | 9 (at stones) | 100 LOCKED | 1 | bar 3000 ms → barred 30000 ms | rite only |
| 2 | 5,4 | 200 LOCKED | 1 | held | door + rite |
| 3 | 3,3,3 | 200 | 2 | held | door + rite |
| 4 | 3,2,2,2 | 200 | 2 | held | door + rite |
| 5 | 2,2,2,2,1 | 200 | 3 | held | door + rite |
| 6 | 2,2,2,1,1,1 | 200 | 3 | held | door + rite |
| 7 | 2,2,1,1,1,1,1 | 200 | 4 | held | door + rite |
| 8 | 2,1,1,1,1,1,1,1 | 200 | 4 | held | door + rite |

Damage does not scale: Jack 20 (LOCKED), husk 10 with 20 HP (LOCKED). N and solo are fixed at `begin`.

## 4. Round flow

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over (RULING).

- **R1** (teaches strike and sidestep): 3 husks. Clear = all dead.
- **R2:** 2 husks, then 2 more when the first two die. Clear = all 4 dead.
- **R3:**
  1. **t+0:** answer drawn, attempt id 1. Clues surface by category: spot at t+0, gift at t+40000, facing at t+80000, each to the seats given by the §2 deal (copies 60000 ms later, §2). In solo each stone becomes readable at its category's time (`STONE_DARK` before), and the solo times are t+0, t+40000 and t+80000 (DESIGN DRAFT, pacing). After a wrong rest all nine arrive at once. Gifts at `hall`.
  2. **t+8000:** Jack rises at `mouth` and starts stalking. Husks spawn at t+0 and refill to the cap every 30000 ms.
  3. Team talks; Heir picks up one gift and walks to one spot.
  4. **Knock him down:** 50 damage in 5000 ms (LOCKED) = down 12000 ms (RULING suppression).
  5. **Rite:** (in solo, a safety stop that ends the rite also tops the bar up to at least 13000 ms so the second start is not lost) `beginRite{attemptId, facing}` must start while he is down (OWNER-A: "a stun drops him long enough to start the rite"), Heir at a grave spot carrying a gift, door held or barred. 5000 credited ms (OWNER-A 5 s). An accepted `beginRite` wakes him: his down time now ends at min(current end, now + 1500 ms). Credit accrues only from the moment he is up. While the rite is live he does not walk. On rising, and again each time his swing cooldown clears, he hurls a heavy swing at the door: 1500 ms public tell on `hall-fork`, 20 to everyone there (a door hold survives the hit). In solo it strikes the barred door and does no damage. If ALL-STOP, host loss, an unsettled roster, the Heir's tracking loss or a lapsed `holdAck` lease ended the rite, he is down again with 8000 ms left when play resumes, with no lockout and no cooldown. **Once per earned knock-down** (RULING): the next knock-down or a wrong rest re-arms it. A second interruption in the same knock-down leaves Jack as he is (a tracking loss or lapse then costs the normal cooldown; a safety stop still costs none).
  6. **`finishRite`:** the server compares (Heir node, carried gift, facing). All three right = win. Otherwise **wrong rest**: no hint about which part was wrong.
- **Wrong rest (1st and 2nd):** tier +1, attempt id +1, new answer, new deal, read stones cleared, gift returns to `hall`, door hold and bar end, Jack is up at `mouth` with full HP, moves and swings again after 8000 ms. **3rd:** loss.

### Tier

| Tier (wrong rests) | Jack moves one room every | Swing cooldown |
|---|---|---|
| 0 | 5000 ms | 6000 ms |
| 1 | 4000 ms | 5000 ms |
| 2 | 3000 ms | 4000 ms |

This is boss pace; player movement speed never changes (LOCKED).

## 5. Pressure and combat

- **Stalk:** shortest path to the Heir, ordinal-first tie. If the Heir is downed, disconnected, or tracking-lost, he goes to the nearest other able hero. With no valid target he stands still. First hop is one full step after he rises or gets up.
- **Heavy swing** (boss attack): when an able hero other than a rite holder shares his node and the cooldown is clear. 1500 ms public tell naming the node (LOCKED-shape shared rule). Everyone there at impact takes 20. Leave the node or sidestep in the last 500 ms.
- **Room tells.** A room tell is one attack record `{id, kind, nodeIds, hitAt, evaded:[]}` with no `targetId`. Any able hero in a named node may `sidestep` in the last 500 ms; that adds them to `evaded` for that attack only and never cancels it for others. At impact it hits every damageable hero in a named node who is not in `evaded`. In a seat's own snapshot, a room tell naming that seat's node also carries `targetId: <that seat>`, so the host's existing physical-sidestep check works unchanged. Public views never carry that field. A door holder may sidestep without letting go (engine reading of the brief: an objective holder must have a way to avoid a hit). He does not move during a tell. The swing cooldown runs from impact and starts clear. A knock-down cancels an open swing. The swing cooldown is 10000 ms longer at every tier in solo and 4000 ms longer with two seats (N at begin) (DESIGN DRAFT, pacing and survival). A hero whose tracking drops during an open tell is still hit at the last node until tracking immunity at 2500 ms (RULING). Going offline during a tell is not a dodge either, for swings and husk hits; a seat that was already offline when the tell began is not a target.
- **Strikes:** `strike{targetId:'jack'}` same or adjacent node, 20 sword / 10 punch, 1000 ms cooldown (LOCKED). HP floors at 1; never a kill win. The knock-down window counts each accepted hit at its nominal value (sword 20, punch 10), even when the floor reduces or removes the HP loss. While down, strikes answer `JACK_DOWN`; no swing, no movement.
- **Getting up:** HP is SET to 50% of max (RULING), damage window cleared. There is **no** recovery count and no recovery loss (see §11). After any get-up, hits add nothing to the knock-down window for 20000 ms (public "HE IS BRACED"; hits still move the bar). A wrong rest clears this lockout. DESIGN DRAFT: replaces the recovery-loss ruling.
- **Husks:** first attack at spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 ms, 1000 ms tell, 4000 ms per hop (shared rules; stagger RULING).
- **Door hold:** leased, concurrent (any number of non-Heirs), cap 20000 ms, not immune; damage does not cancel it (RULING); 3000 ms re-begin cooldown after any end. The cooldown does not start when a hold ends because of ALL-STOP, host loss or an unsettled roster.
- **Rite hold:** Heir only, the committed channel: immune, never targeted, cap 10000 ms, 3000 ms re-begin cooldown. The cooldown does not start when a hold ends because of ALL-STOP, host loss or an unsettled roster. Credit accrues only while the door condition holds. Releasing it early is free of penalty and reveals nothing.
- **Solo door:** `beginDoor` + 3000 ms + `finishDoor` = barred 30000 ms. `beginRite` needs at least 5000 ms of bar left; once begun the bar condition stays satisfied for that rite.
- **Stillness:** no rule here.
- **Revive** 3000 ms, 50 HP, 0 Sanity (LOCKED). Revives of one target run side by side and the first to finish wins, so no seat can hold the revive (RULING). A revive keeps running if the downed player's phone drops; it cannot be started while they are offline (review r2).

## 6. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `JACK_LAID_TO_REST` | `finishRite` with correct spot, gift, facing | last |
| `ROUND_TIME_UP` | 300000 ms in R1/R2; R3 420000 ms party, 480000 ms solo (stall backstop) | 1 |
| `PARTY_WIPED` | zero living seats in a non-empty roster | 2 |
| `INSUFFICIENT_ROSTER` | retained seats below 2 (multiplayer) after expiry | 3 |
| `JACK_RISEN_X3` | third wrong rest (OWNER-A) | 4 |

## 7. Commands

All carry `commandId` + `stopGeneration`; envelope errors come from the kit (`INVALID_COMMAND`, `STALE_GENERATION`, `HOST_PAUSED`, `STOPPED`, `TRACKING_LOST`). Error order: `PLAYER_DOWNED`, phase, attempt, role, node, state.

| Command (payload) | Phase | Effect | Errors |
|---|---|---|---|
| `begin` (host) | LOBBY | lock seats, declare mode | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` / `skipBreather` / `resume` (host) | kit | | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED |
| `allStop{}`, `trackingState{state}`, `holdAck{channelId}`, `cancel{channelId}` | any | kit | NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `move{toNodeId}` | PREP..R3 | one edge; ends own hold | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem{itemId}` / `dropItem{itemId}` | PREP..R3 (R3 meaningful) | kit inventory, capacity 1 | ITEM_UNAVAILABLE, ALREADY_CHANNELLING |
| `strike{targetId, weapon?}` | R1-R3 | husk or `jack` | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, JACK_DOWN, ROSTER_UNSETTLED (`jack` only) |
| `sidestep{}` | R1-R3 | evade (a door holder keeps the hold) | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}` / `cancelRevive{}` | R1-R3 | 3 s | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_CHANNELLING, NO_ACTIVE_REVIVE |
| `readStone{}` | R3 solo | shows this node's three clues | NOT_SOLO, WRONG_NODE, STONE_DARK, ALREADY_CHANNELLING |
| `beginDoor{}` | R3 | at `hall-fork` | HEIR_CANNOT_HOLD (multiplayer), WRONG_NODE, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishDoor{channelId}` | R3 solo | bars the door | NOT_SOLO, STALE_CHANNEL, HOLD_TOO_SHORT, ROSTER_UNSETTLED |
| `beginRite{attemptId, facing}` | R3 | starts the rite; gift = the carried item, spot = current node | STALE_ATTEMPT, NOT_HEIR, INVALID_COMMAND (facing), WRONG_NODE (not a spot), NO_GIFT, RITUAL_BLOCKED (Jack up, door not held/barred), COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishRite{attemptId, channelId}` | R3 | `{completed}` or `{wrongRest:true, tier}` | STALE_ATTEMPT, STALE_CHANNEL, HOLD_TOO_SHORT, RITUAL_BLOCKED, ROSTER_UNSETTLED |

Replay key `[pid, commandId]`. A stale `attemptId` never costs a wrong rest.

## 8. Views and privacy

| Viewer | Sees |
|---|---|
| Public / TV / spectator | phase, roster (node, down, connected), Heir id, `heirPassInMs` (null until the last 10000 ms before the role passes), Jack node/up/down/HP/tier, door held-by or barred, tells, husks, carried gift names, attempt id, holds by player |
| Seat `you` (multiplayer) | public + own HP, inventory, hold ids, **own clues only** |
| Solo Heir `you` | public + own + clues from stones read since the last reshuffle |
| Director / checkpoint | answer, all clues |

Never public: the answer, any clue, per-category correctness. Two runs with different nonces and the same public history are byte-identical to every unauthorised viewer until a rite result. `finishRite` errors never depend on the answer. After COMPLETE or FAILED the debrief still omits clues.

## 9. Seat loss, reconnect, ALL-STOP, tracking

- **Disconnect:** that seat's holds end at once; a door drop pauses rite credit. Within 60 s grace the seat keeps identity, clues and (unless the role passes, below) gift and Heir role. Reconnect restores what it kept; no automatic re-hold.
- **Unsettled roster** (past grace, not expired): Jack, husks, rite credit and door bar timer freeze their objective clocks; objective commands answer `ROSTER_UNSETTLED`; no wrong rest. Losses only through `judgeUnsettled`.
- **Expiry:** carried gift returns to the node (kit); the seat's clues are re-dealt with the same answer by the §2 rule over retained seats; if the Heir expired, the role passes at once by rule 6 below (else to the first retained seat). Below 2 retained = loss. Never converts to solo.
- **Heir down:** stays Heir, keeps the gift; revive. The clocks below keep running, so a downed Heir nobody can reach also passes.

### The Heir role passes (RULING)

1. **Scope.** R3, 2+ seats. All clocks count play time only: ALL-STOP, host loss and breathers stop them, and an unsettled roster slides them.
2. **Idle: 45000 ms.** From the latest of: all nine clues out (or a wrong rest), this seat became Heir, or the Heir's last accepted `move`, `pickupItem`, `dropItem`, `strike`, `sidestep`, `revive` or `beginRite`. `holdAck`, `cancel`, `cancelRevive`, `trackingState`, `allStop`, rejected or replayed commands and reconnecting do not reset it.
3. **Stall: 120000 ms.** From the latest of: all clues out (or a wrong rest) or became Heir. Only a finished rite or a new Heir resets it.
4. **Gone: 5000 ms offline** (counted from R3 entry if already offline), or at once on seat expiry. A Heir who is also the host passes only at expiry (play is frozen).
5. **Never mid-rite.** Idle and stall wait while a rite is live or Jack is down, then act at once. Gone does not wait (a disconnect already ended the rite).
6. **Who.** The next seat in id order after the old Heir, wrapping, that is connected and not downed. Tracking is never read. If nobody qualifies the role stays and passes as soon as someone does.
7. **Gift** drops in the old Heir's room.
8. **Clues**, answer, `attemptId` and wrong rests do not change. The old Heir's late `beginRite` gets `NOT_HEIR` and costs nothing.
9. **New Heir:** their door hold ends (`now-heir`); both clocks restart.
10. **Jack** is untouched: position, clocks, brace and any open swing stay.
11. **Public:** `heir-changed {playerId, reason: 'idle' | 'left'}` and the last-10-s countdown `heirPassInMs`.
- **ALL-STOP:** any seat (re-down of Jack once per earned knock-down, §4). Holds cancelled, tells re-telegraphed in full on resume (`kit.retelegraph`), down timer, bar and all clocks frozen. No wrong rest. Host loss freezes the same way.
- **Tracking:** lost tracking ends that seat's holds; immune after 2500 ms; Jack does not newly target them. Clues stay visible on screen. If the Heir's tracking is lost the team waits or protects; the round timer keeps running.

## 10. Why nothing can stick, and why guessing fails

**Every live state has a legal move and a path to a loss.**
- Loss path: every play phase has a round timer (`ROUND_TIME_UP`); The round clock pauses only for ALL-STOP, host loss or an empty roster. It keeps running while a roster is unsettled, and `ROUND_TIME_UP` can still fire then.
- A living, able hero can always `move` along at least one edge: no move in this haunt is ever refused for game state.
- Jack is always reachable and, when up, always strikable from 1 hop; 3 sword hits in 5 s fit the 1000 ms cooldown, so a solo player can always open a rite window.
- Gifts are never consumed: dropped ones stay in a playable room, a wrong rest or an expiry puts them back in reach.
- Door: any living non-Heir can hold it (multiplayer needs at least one living non-Heir; if none is up, revive one, or wipe). Solo bars it alone.
- Heir downed: revive (several seats may try at once). Heir idle, stalling or gone: the role passes (§9).
- Clues: every clue is on a connected phone or a reachable stone. A disconnected holder returns or expires within the grace deadline, then it is re-dealt.

**Solvable at every size:** the nine clues eliminate exactly the three wrong options in each category, and the §2 deal puts all nine on retained seats. **No single clue can be skipped:** missing any one leaves two candidates.

**Brute force:** at most 3 rites exist, each against a freshly drawn answer, so nothing learned carries over. No information at all: 1/64 per rite, about 4.6% over three. A player who refuses to listen and uses only their own phone: worst case N=2, 5 clues, 12 candidates, about 23% over three. N≥3 is 27 candidates or more until the late copies arrive; after them N=3 gives one phone 6 of the 9 clues, two per category, 8 candidates, about 33% over three (1 − (7/8)³). That is the price of a silent seat not blocking the team. Each rite also costs a stun, so guesses cannot be spammed.

## 11. Contradictions settled

1. **RULING "3 recoveries lose" vs OWNER-A "Loss: third wrong rest".** OWNER-A lists only the third wrong rest, so there is no recovery loss. The 20000 ms lockout stops stun-locking instead.
2. **WAVE14 lesson "no objective credit while the boss is stunned" vs OWNER-A "a stun drops him long enough to start the rite".** OWNER-A sets when the rite may start (he must be down). The ruling sets when it counts (only once he is up).
3. **Shared text "R3 refills N support enemies" vs a proposal that lists none.** `ceil(N/2)` husks, so the Doorkeeper has a threat without burying eight players.
4. **Shared text "start each round at hall" vs RULING positions carry over:** carry over.

## 12. Reuse

`haunt-kit.js`: `createHauntKit` (`rosterGate:true`, hooks `timers, playStep, runCommand, judge, judgeUnsettled`), `newHold / requireHold / holdResult / cancelHold / holdAck`, `pickupItem / dropItem / inventoryOf / releaseCarriedItems`, `damageWindow.create/record/suppressed/recover/clear`, `retelegraph`, `validateLayout`, `freshNonce`, `checkpointCore / restoreCore`, `stopView / holdView`. Patterns: `brute-haunt.js` (suppression, `judgeUnsettled` line 410, `runRevive`), `demon-haunt.js` (private per-seat view), `sage-haunt.js` (attempt ids), `darkness-haunt.js` (spawn cycle, walking enemies, tells).

## 13. Tests

1. Deal property for N=1..8 over 200 seeds: nine distinct clues, union leaves exactly one combination, removing any clue leaves two, no seat has 3 of a category (N≥2).
2. Full winning runs, N=1, 2, 3, 8, ordinary play, with damage taken above zero.
3. Each loss code reached: timer, wipe, roster, third wrong rest.
4. Each command error in §7, including `STALE_ATTEMPT` after a wrong rest costing nothing.
5. Rite: begin refused while Jack up; wakes him; no credit until he is up; door swing on rising; pauses without door; 4999 ms finish refused; cap 10000; immune Heir.
6. Solo bar: 4999 ms left refuses `beginRite`; 5000 accepts.

Review r1 adds: the §9 Heir rule, the silent seat, side-by-side revives, one re-down per knock-down, that a wrong rest never reveals which part was right, tier speed-up, stalking the Heir, offline-is-not-a-dodge, husk cap and damage.
7. Wrong rest reshuffles answer, clues, stones, gift, HP, position.
8. A lone phone never has all nine clues (two or more candidates at N=2, eight or more at N≥3).
9. Heir disconnect/reconnect/expiry; holder expiry re-deal; gift returns.
10. ALL-STOP twice + resume mid-tell, mid-down, mid-rite (he is down again with 8000 ms, no cooldown); host drop.
11. Tracking blip during a swing tell still hits.
12. Privacy byte-equality across nonces (other seat, TV, host, spectator, errors, checkpoint restore).
13. Chunked vs coarse advance over 50+ seeds with expiry and holds (`CRIMSON_JACK_EQUIV_N`); restore mid-R3.
14. Hand mutants, each killed except the two that change nothing observable (`judgeUnsettled` for a third wrong rest, rite credit while unsettled).

## 14. Open owner questions (default is what gets built)

- **O-1** Should a wrong rest say which part was wrong? **Default: no** (it would allow brute force).
- **O-2** May the rite overlap the down time (§11.2)? **Default: yes.**
- **O-3** Facing by tap or by real phone heading? **Default: tap** (no heading calibration needed).

## Shared replacement text (wave shared rules) · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with the sections above, sections 1-14 above win: door and rite holds are not cancelled by HP damage; door holds are concurrent; seats are not moved to hall; no recovery loss; round timers are those in section 6.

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

## 15. Engine results (crimson-jack-haunt.js)

Reviewer's bots (own screens only; hop 3 / 4 / 5 s; sidestep 85 / 45 / 15 %; wrong-value chance 2 / 12 / 35 %). 100 seeds per cell, R3 only. Win rate, median winning seconds, median party damage.

| Seats | Careful | Ordinary | Sloppy |
|---|---|---|---|
| 1 | 100%, 113 s, 0 | 94%, 120 s, 50 | 29%, 129 s, 100 |
| 2 | 100%, 95 s, 40 | 100%, 101 s, 120 | 77%, 138 s, 260 |
| 3 | 100%, 93 s, 60 | 97%, 98 s, 260 | 63%, 132 s, 480 |
| 4 | 100%, 92 s, 80 | 99%, 97 s, 340 | 90%, 130 s, 620 |
| 6 | 100%, 92 s, 120 | 100%, 97 s, 500 | 93%, 129 s, 860 |
| 8 | 100%, 92 s, 180 | 99%, 97 s, 680 | 89%, 131 s, 1120 |

Gates (conductor): ordinary ≥ 90% (solo ≥ 75%) with median 90-180 s; sloppy 60-90% where possible (solo ≥ 25%). Six-seat sloppy sits just above the band.

Simulated guessing over three rites (20000 trials, before late copies): no information 4.8%, one lone phone 23.0% (N=2), 11.1% (N=3), 7.8-10.8% (N=4-8).

### Number changes after review r1 (all DESIGN DRAFT or RULING)

| Name | Was | Now | Why |
|---|---|---|---|
| Clue interval `CLUE_EVERY_MS` | 30000 | 40000 | ordinary teams finished under 90 s |
| Solo extra swing cooldown | 6000 | 10000 | sloppy solo 18% → 29% |
| Duo extra swing cooldown | none | 4000 | ordinary duo 83% → 100% at the 40 s interval |
| Clue late copy (N ≥ 3) | none | 60000 | silent seat |
| Heir gone / idle / stall / countdown | none | 5000 / 45000 / 120000 / 10000 | idle or stalling Heir |
| Safety re-down | every interruption | once per earned knock-down; now also tracking loss and lapsed lease | ALL-STOP stun-lock, tracking blips |

Open: any seat can still block every rite by pressing ALL-STOP (kit-wide question for the owner); husks do almost nothing in R3; the husk cap counts seats at begin, not retained seats; a connection drop (not a tracking blip) still costs the Heir the rite.
