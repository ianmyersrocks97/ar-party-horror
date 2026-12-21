# H7-02 Kraken "The head comes up" · SPEC (Wave 14) · engine slug `kraken`

**Scenario id** H7-02.kraken-head (slice `haunt-finales-wave2.json`, roles `kraken-light-a` mouth, `kraken-light-b` mouth, `kraken-clear` hall-fork, `clearDurationMs` 2000, `minPlayers` 3). **Definition** campaign.tribute-is-due.draft. **Status of every number**: SOURCE, LOCKED (owner/overseer) or DESIGN DRAFT with a one-line reason. Anything not tagged is a DESIGN DRAFT mechanic implied by the sentence it sits in.

**Evidence** — ROSTER.md row H7-02 (line 77), L02 346–353 (R3 H7 behaviour: "the head comes up (Kraken): Kraken head at the largest window + remaining tentacles 1/player + the Hidden Traitor … may sabotage one seal (Director-logged, shown in debrief)"; "Tentacles are stun-only, not killable"; "Tentacle Denial: that node is unusable until cleared by a teammate hold-tap"; roles "2 light-holders + 1 blessed-water thrower, Node-clearers"), L02 161–181 (no-solo-carry), catalog slice instructions ("clear the tentacle-denied hall-fork node, then two distinct teammates hold kraken-light-a / kraken-light-b at mouth while a third throws blessed water at mouth"), `ward-items.json` D02/D19/D23 (one canonical Holy Water), Wave 14 brief overseer rulings, haunt-kit.js header, reviewed Wave 13 specs and reviews (guardian, flood, brute, sage), the H7-01 Leviathan sibling spec.

**PARTIAL in the roster** (what this spec had to invent): no stated completion line, no water-hit count, no light-hold duration, no traitor mechanics, no R1/R2, no coil-style timer. All are DESIGN DRAFT below and listed in section 10 with the default the engine uses.

## 1. Fiction (flavor only; no rule lives here)

The floor shakes, a tentacle crushes the hall-fork door shut, a roar rolls through every room. The head of the thing under the house comes up at the largest window, the mouth. It cannot be killed. It can be lit by two steady lights, and blessed water thrown into the light burns it back down. One of the party may be quietly working against the others. Respect rule: satire of the monster genre only; no real belief is a monster and no real faith is the traitor's cover.

## 2. Roles, private info, nodes

- **Light-holders** (two or more at once): anyone holding a live light hold at the window. Public role labels `kraken-light-a`, `kraken-light-b` (SOURCE slice roles) are the first two live holders by start order; a third, fourth … holder is a **spare** (DESIGN DRAFT: spares are what makes a squatter or a sabotaged light harmless).
- **Thrower**: any able player at the window who is not in a hold and carries blessed water. Distinct from the light-holders automatically: a hold is a busy channel.
- **Clearer**: anyone idle at a node adjacent to the denied node holding the clear hold (SOURCE "node clear (2 s)").
- **Striker**: the player whose hit crossed the 50-in-5 s threshold (LOCKED). Public while the head is withdrawn.
- **Traitor** (DESIGN DRAFT, only when the party at start is 4 or more): one seated player chosen at `begin` from seed + matchNonce only (never from player answers). Server-only secret: only the traitor's own `you` view says `role: "traitor"`. Everyone else's `you` says `role: "honest"`. Public views, other players' views, errors, logs and the public checkpoint projection never carry it before the debrief.
- **Private info (server-side)**: the traitor id, the head's dodge draws, per-seat HP/Sanity/hold ids. The only public information that depends on a secret is the debrief at the terminal phase.
- **Public info**: positions, connectivity, down status, who holds a light or the clear, denied node, telegraphs, head state, suppression, recoveries, water hits, lit overlap, a guttered light (who is dimmed, never who dimmed it), deadline, floor items by node and count.
- **Window node** (the "largest window", DESIGN DRAFT mapping): `mouth` (the slice puts both lights and the water at mouth). **Denied node**: `hall-fork` (the slice's kraken-clear node). hall-fork has three neighbours and the graph stays connected without it (hall – corner-a – corner-b – spine), so a denial can never cut the window off.
- **Nodes used**: hall (spawn, flask stock), hall-fork (denied node), tribute-door, spine (the only route to the window; patrol node), corner-a, corner-b, mouth (the window and the head). Never cellar-mouth, stairwell, yard, sealed. `validateLayout` is called in `begin`.

## 3. Solo rule (declared before start) · DESIGN DRAFT

**IMPOSSIBLE SOLO.** The source slice requires 3 players (two light-holders and a thrower must be different bodies) and the no-solo-carry lock needs at least two simultaneous roles. The engine declares it in the lobby snapshot (`haunt.impossibleSolo: true`, `haunt.soloNotice: "impossible solo: ..."`, `minPlayers: 3`), refuses `begin` below 3 seats with `NOT_ENOUGH_PLAYERS` (+ `impossibleSolo: true`) and never converts a party: seats retained below 3 after expiry fail `INSUFFICIENT_ROSTER`. Solo boss HP (100) is moot and not shown; the party value 200 is used for every legal party (3–8).

| Party N | Mode | Traitor | Roles needed at once | R3 limit | Boss HP |
|---|---|---|---|---|---|
| 1–2 | impossible-solo, refused at begin | – | – | – | – |
| 3 | party, no traitor | none (`traitorMode: "none"`) | 2 lights + 1 thrower | 300000 ms | 200 |
| 4–8 | party | one hidden (`traitorMode: "hidden"`) | 2 lights + 1 thrower (+ spares) | 300000 ms | 200 |

Reason for "traitor only from N = 4": at N = 3 all three bodies are required roles, so a seat that refuses to play (traitor or AFK) would make the haunt unwinnable for the honest majority. From N = 4 three honest seats always exist, flasks are never hoardable down to zero (section 6) and a spare light covers a sabotaged light. `traitorMode` is derived from N alone, so it is public and leaks nothing.

## 4. Rounds

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over between phases (kit `homeNode` null, no logical teleport); every seat starts at hall. Round start sets HP 100 and Sanity 100 for every living seat.

**Blessed water** (items, DESIGN DRAFT): at `begin` N + 2 flasks `water-1 …` of type BLESSED_WATER are staged at hall. Players pick them up in PREP, breathers or play with the kit `pickupItem` (capacity **3** per player). One flask is one throw. If fewer than 3 flasks exist (staged or carried) a new flask appears at hall every 10000 ms while the shortage lasts (never starves the win; deterministic from public state).

**Swarm unit**: `tentacle-tip` (R1, R2): 20 HP, 10 damage (LOCKED swarm), killable. `tentacle` (R3): 1 per player at R3 entry, 10 damage, **stun-only, never killable** (SOURCE): a legal strike stuns it for 2000 ms (cancels its pending attack, it neither moves nor attacks while stunned); striking a stunned tentacle is `ALREADY_STUNNED`. Stable public ids `tentacle-tip-N` / `tentacle-N`; spawn nodes cycle corner-a, corner-b, spine, restarting at corner-a each round. Every 4000 ms one shortest-path hop toward the nearest able hero; first attack check at spawn + 6000 ms then every 6000 ms; target = nearest able hero ≤ 1 hop **not in a live hold**; locked pid and node; public tell 1000 ms; hit only if the locked target is still damageable, still at the locked node and the source still in range.

**R1 (DESIGN DRAFT: teaches strike and sidestep).** Three tentacle-tips at round start. Clear = all three dead. Limit 300000 ms → ROUND_TIME_UP. No head.

**R2 (DESIGN DRAFT: teaches node denial and clear).** Wave one: two tips. When wave one is dead, wave two starts immediately: two tips plus a **rehearsal crush** of hall-fork (public roar, 3500 ms telegraph, then hall-fork is denied; occupants not in a hold take 20). Clear = all four tips dead AND the denial cleared by a clear hold. Limit 300000 ms. No head in R2. On R2 clear the denial, telegraph and counters are erased.

**R3 (the fight).** Starts at virtual time T, no denial, no water hits, no lit overlap, sabotage unused.
- Deadline D = T + 300000 ms (DESIGN DRAFT r1: ordinary play now takes ~90-180 s, so the limit is only the anti-stall backstop; was 180000). At now ≥ D fail KRAKEN_TIME_UP before a same-time finish; never extended, only frozen by stop and host pause.
- The head is present at **mouth** and never moves. N tentacles spawn at entry (no refill: they cannot die). A **crush** of hall-fork starts at entry: public roar + 3500 ms telegraph, then hall-fork is denied. Until it is cleared the water is refused (`NODE_DENIED`, SOURCE slice "Clear the denied hall-fork node first"). A denied node cannot be entered, only left. There is exactly one denial per R3 (and no hidden crush schedule: the path to the win is fully public).
- **Lash**: every 8000 ms the head picks the nearest able hero ≤ 1 hop from mouth (mouth or spine) that is not in a live hold, locks pid and node, opens a public 1500 ms tell, hits 20 (LOCKED). No eligible hero → skipped, nothing queued.
- **Hold shield (overseer re-board lesson)**: a hero in a live light or clear hold is never selected by the head or a tentacle and an attack already locked on them resolves `shielded` (no damage, no interrupt). Reason: with N = 3 both lights are in holds, so an unavoidable hit on a light would make the objective impossible. The thrower is not in a hold, so sidestep always applies to them.
- **Suppression** (LOCKED 50 damage in (now−5000, now], crossing hit owns the Striker; 12000 ms DESIGN DRAFT overseer ruling that includes the 2 s stun): the head **sinks**. Strikes on the head are `KRAKEN_WITHDRAWN`. Its lash is cancelled, tentacle attacks are cancelled and tentacles freeze (the whole coil recoils: the safe window to clear, revive and restock); a standing denial stays; the crush telegraph in flight continues. Water is refused while the head is down and the lit overlap and banked water hits **reset** (no head to light). Light holds themselves survive. When the 12000 ms elapse the head **recovers** exactly once: HP is SET to floor(50% of max) (never +50%), history cleared, recoveries + 1, lash and tentacle cadence restart from now. **Three recoveries lose** (KRAKEN_RECOVERED_X3). A window in which the banish lands is a win, not a recovery.
- Head HP floors at 1 while active (HP is vestigial: L02 "cannot be killed"); no HP-only fall or win. Head dodge 10% per legal strike, independent server draw, a dodge still spends the cooldown (L02 "Dodge 10%" DRAFT).

**Lights.** `beginLight` at the window starts a 5000 ms hold (DESIGN DRAFT: the source gives none; matches the 5 s seal of the sibling) with the normal kit lease (1500 ms, renewed only by holdAck). Any number of players may hold (no slot is exclusive, so a squatter cannot lock the others out). The **lit overlap** runs while **two or more distinct** light holds are simultaneously valid (connected, tracking, upright, at mouth, leased, not guttered) and the head is up. The overlap clock starts when the second hold becomes valid and **resets to zero (and the water hits with it)** the moment fewer than two valid holds remain; a replacement hold starts a new overlap; a spare covering a dropped light means the count never fell, so nothing resets. A dropped role resets; it never auto-completes and never banks progress.

**Water.** `throwWater` by a non-holding able player at the window, carrying a flask, with the node cleared, the head up and the lights lit: consumes the flask and adds one **water hit** (needed: **3**, DESIGN DRAFT: the source gives no count; three matches the 3-recoveries / 3-falls motif and needs one sustained overlap). 1000 ms cooldown per thrower (DESIGN DRAFT, matches strike). Hits are banked only inside the current overlap.

**The thrower role rotates (DESIGN DRAFT, r2 P2-1; reason: at 3 seats one player did all the carrying and took all the damage).** Every seat that threw in the overlap that was just burned **rests** for the next burn: `throwWater` answers `THROWER_RESTING`. The list is public (`water.resting`), replaced at each burn, cleared at round start, kept in the checkpoint, and never depends on the traitor. The new thrower drops its light and the resting seat can take it. It only forbids throwing twice running, so a trio may alternate two throwers.

**Completion line (DESIGN DRAFT, r1: five burns).** A **burn** is: the lit overlap has run ≥ 5000 ms **and** 3 water hits landed inside it **and** the denial is cleared; a light-holder then confirms with `finishLight` (explicit finish, all predicates rechecked). The first four burns sink the head for 20000 ms (state `BURNED`: no lash, no strikes, no water, no overlap; light holds survive; the lit overlap restarts when it rises), add one more tentacle to the coil and make the head **re-crush hall-fork at once** (roar, 3500 ms tell, the denial must be cleared AGAIN before the next burn can finish; the thrower also has to ferry fresh flasks from hall). The fifth burn is the win: KRAKEN_BANISHED. A burn is not a recovery and never counts toward the three recoveries. This needs at least 3 simultaneous roles (2 lights + a thrower): no solo or duo carry.

**Traitor sabotage (DESIGN DRAFT).** The traitor has ONE `sabotage` per R3. Effect: **gutter** one live light hold other than their own for 4000 ms. The target hold is not cancelled and its holder is not hurt, moved or slowed (movement speed never changes); the hold simply stops counting toward the lit overlap for GUTTER_MS. If that leaves fewer than two valid lights the overlap and water hits reset (a bounded delay: ≤ 4000 ms + one fresh overlap); if a spare light is held the count never drops and nothing is lost. Preconditions the traitor sees precise errors for: R3, unused, within one hop of the window, a target that is another live light holder. **Revealed** only in the debrief: the private Director log records `sabotage {traitorId, targetId}` and the public terminal snapshot carries `debrief {traitorId, sabotage}`. **Countered** by waiting out the gutter, by a spare light, and by social deduction: the dimming is a public event with the target but no source, and sabotage is only possible from the window or the spine, which positions are public. The gutter belongs to the **seat** for GUTTER_MS (r1): cancelling and re-lighting does not escape it, and a new light by the same seat does not count until it ends. The traitor can never make the haunt unwinnable: one use, fixed delay, no HP, speed or flask effect, and the honest seats alone can always field 2 lights + a thrower (section 3).

## 5. Win and loss codes

| Code | Meaning | Precedence |
|---|---|---|
| KRAKEN_BANISHED | R3 win | last, only if nothing above fired |
| ROUND_TIME_UP | R1 or R2 300000 ms backstop | 1 (timeout) |
| KRAKEN_TIME_UP | R3 deadline D reached | 1 (timeout, beats same-time finish) |
| PARTY_WIPED | zero living seats in a non-empty roster | 2 |
| INSUFFICIENT_ROSTER | retained seats < 3 after expiry; never converts to anything smaller | 3 |
| KRAKEN_RECOVERED_X3 | third recovery | 4 |

Loss order after timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss, then win. Terminal states are final (kit HAUNT_OVER). No judgement while frozen, stopped, or with an unsettled roster batch.

## 6. Hidden state (the only private mechanics)

- Traitor index: `floor(u × N)` over the sorted party, `u` from a counter-based stream `mixSeed32(mixSeed32(seed, matchNonce) ^ SALT_TRAITOR, 0)`. Head dodge draws: `SALT_DODGE`, counter = legal head strikes. Nothing is ever derived from player answers or timing.
- A paired run with identical public history and different nonces gives byte-identical unauthorized views, logs and errors, **including a different traitor** (the sabotage is public without its source). Only `you.role` / `you.sabotage` of the viewer, the Director snapshot and the debrief differ.
- A non-traitor's `sabotage` is always `SABOTAGE_UNAVAILABLE`, whatever the phase, target or state; the traitor gets the precise error. Nothing is logged publicly for a refused sabotage.
- Flask hoarding cannot starve the win: N + 2 flasks, capacity 3, N ≥ 4 whenever a traitor exists, so ≥ N − 1 ≥ 3 flasks stay with the others. The restock counts FLOOR stock only (flasks lying at hall), one per 10000 ms while it is below 3 and fewer than N + 3 flasks are in play, so the honest seats can always reach 3 usable flasks (a hoard holds at most 3 of at most N + 3).

## 7. Commands (every command, every error)

Envelope errors (kit, before anything runs): INVALID_COMMAND (not an object, commandId or integer stopGeneration missing), UNKNOWN_PLAYER, NOT_CONNECTED, STALE_GENERATION, HOST_PAUSED, STOPPED, TRACKING_LOST. Every reply echoes `commandId` to the sender only. Replay by tuple `[pid, commandId]` returns the stored reply with `replayed: true`.

| Command | Fields | Success | Errors |
|---|---|---|---|
| `begin` | host only | `{phase, bossHpMax, impossibleSolo, minPlayers, traitorMode, lightsRequired, waterHits, lightMs}` | NOT_HOST, WRONG_PHASE, NOT_ENOUGH_PLAYERS (+`impossibleSolo`), SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` | host only | `{phase}` | NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED |
| `skipBreather` | host only | `{phase}` | NOT_HOST, WRONG_PHASE |
| `allStop` | any connected seat | `{stopGeneration}` (idempotent) | HAUNT_OVER |
| `resume` | host only | `{stopGeneration}` | NOT_HOST, NOT_STOPPED, HAUNT_OVER |
| `trackingState` | `state` | `{state, trackingImmune}` | INVALID_TRACKING_STATE |
| `move` | `toNodeId` | `{nodeId}`; cancels the mover's hold and revive | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, NODE_DENIED |
| `pickupItem` / `dropItem` | `itemId` | `{itemId, inventory}` | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, ITEM_UNAVAILABLE (generic: unknown, not staged, wrong node, bag full, not carried — never reveals who holds what) |
| `strike` | `targetId`, optional `weapon` = `sword` (20, default) or `punch` (10) | tentacle-tip `{damage, dead, remainingHealth}`; tentacle `{stunned, stunnedMs}`; head `{damage, dodged, fell, windowDamage}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (targetId/weapon), ALREADY_CHANNELLING, UNKNOWN_TARGET, TARGET_DEAD, ALREADY_STUNNED, NOT_IN_PLAY (no head in R1/R2), OUT_OF_RANGE (> 1 hop), KRAKEN_WITHDRAWN, COOLDOWN (1000 ms per actor) |
| `sidestep` | none | `{dodged}` evades every attack aimed at you resolving within 500 ms | PLAYER_DOWNED, WRONG_PHASE, ALREADY_CHANNELLING, NO_CHARGE, SIDESTEP_TOO_EARLY |
| `beginClear` | `nodeId` (the denied node) | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE (R2/R3), INVALID_COMMAND, ALREADY_CHANNELLING, NOT_DENIED, NOT_NEAR_DENIAL (idle at an adjacent node, never inside). Clears are CONCURRENT: there is no CLEAR_RESERVED (r1) |
| `finishClear` | `channelId` | `{completed, nodeId}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (channelId), NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_TOO_SHORT (< 2000 ms; no mutation, no renewal), HOLD_INTERRUPTED |
| `beginLight` | none | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE (R3 only), ALREADY_CHANNELLING, NOT_AT_WINDOW (not at mouth) |
| `finishLight` | `channelId` | `{completed, outcome}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (channelId), NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_INTERRUPTED (own predicate false, hold cancelled), ROSTER_UNSETTLED, LIGHTS_NOT_LIT (fewer than 2 valid lights, or head down), HOLD_TOO_SHORT (overlap < 5000 ms), WATER_MISSING (hits < 3), NODE_DENIED. None of the refusals mutates or renews |
| `throwWater` | optional `itemId` (a carried flask; default = lowest carried id) | `{hits, needed}` | PLAYER_DOWNED, WRONG_PHASE (R3 only), INVALID_COMMAND (itemId), ALREADY_CHANNELLING, ITEM_UNAVAILABLE (no such carried flask), NOT_AT_WINDOW, KRAKEN_WITHDRAWN, NODE_DENIED (not cleared yet), THROWER_RESTING (threw in the last burn), LIGHTS_NOT_LIT, WATER_ENOUGH (3 hits already banked: finish instead; nothing consumed), COOLDOWN |
| `sabotage` | `targetId` | traitor only `{guttered, targetId, durationMs}` | non-traitor: SABOTAGE_UNAVAILABLE always. Traitor: PLAYER_DOWNED, WRONG_PHASE, SABOTAGE_USED, NOT_NEAR_WINDOW, INVALID_COMMAND, NO_LIGHT_TARGET |
| `reportMotion` | `isStill` boolean (host: pose-derived) | `{}`; `isStill: false` from a live light holder cancels that light (`light-unsteady`) | INVALID_COMMAND |
| `holdAck` | `channelId` (required while holding) | `{acked, leaseExpiresAt}` | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `cancel` | `channelId` (required while holding) | `{cancelled}` | INVALID_COMMAND, STALE_CHANNEL |
| `revive` | `targetId` | `{completeAt}` (3000 ms, 50 HP, 0 Sanity, kit-busy) | PLAYER_DOWNED, WRONG_PHASE, NOT_DOWNED, NOT_CONNECTED, ALREADY_CHANNELLING, WRONG_NODE (> 1 hop). Revives are CONCURRENT: there is no ALREADY_REVIVING (r1) |
| `cancelRevive` | none | `{cancelled, targetId}` | NO_ACTIVE_REVIVE |

Prompt/answer commands: none exist in this haunt, so no attempt id is needed. The equivalent protections are the required `channelId` on holdAck/cancel/finish and the kit's tuple replay key. A delayed `finishLight`/`finishClear` for an older hold returns STALE_CHANNEL and never applies to a replacement; a replayed `throwWater` returns the stored reply and consumes nothing twice.

## 8. Privacy rules

- Public state is built from an allowlist: roster = id, name, nodeId, connected, downed; enemies (id, kind, nodeId, health, stunnedMs); window (lights by holder id, guttered flag + remaining ms, overlap, hits, floor items by node and count); head (state, hp, maxHp, strikerId, suppression remaining, recoveries, deadline); tells; log through a public projection. Exact hero HP, Sanity, hold channelId/lease, revive detail, inventory ids, nearby item ids, traitor role and sabotage state stay in the owner's `you`.
- Traitor id, dodge stream index and the matchNonce exist only in the Director snapshot, the private log and the server checkpoint. After the terminal phase the public view adds `debrief {traitorId, sabotage}` (authorized disclosure; nothing before).
- Kit public `hold-cancelled` carries `{kind, playerId, nodeId, reason}` only. `channelId` and item ids go to the private log.
- Item errors are generic (ITEM_UNAVAILABLE). No command echoes in public logs. Host promotion grants no extra privilege.

## 9. DESIGN DRAFT register (constants as implemented)

| Constant | Value | One-line reason |
|---|---|---|
| Solo rule | impossible-solo, MIN_PLAYERS 3 | source slice min 3; lights + thrower are three bodies |
| WINDOW_NODE | mouth | slice role node of both lights and the water |
| DENIED_NODE | hall-fork | slice kraken-clear node; graph stays connected without it |
| CLEAR_MS | 2000 | SOURCE slice clearDurationMs |
| LIGHT_MS | 5000 | no source value; matches the sibling's 5 s seal |
| WATER_HITS | 3 | no source count; matches 3 recoveries / 3 falls |
| THROW_COOLDOWN_MS | 1000 | same as the strike cooldown |
| FLASKS | N + 2 at hall, capacity 3, restock 1 per 10000 ms while FLOOR stock at hall < 3 and flasks in play < N + 3 | r1: carried flasks never count, so a hoard cannot starve the floor; the cap keeps a hoard from growing forever |
| BURNS_REQUIRED / BURN_DOWN_MS | 5 / 20000 | r1 pacing: five burns, head sunk 20 s after each |
| MIN_DISTINCT_STRIKERS | 2 (only when 4+ seats) | r1: one hidden seat can never sink the head alone |
| TENTACLE_STUN_MS | 2000 | LOCKED 2 s stun class; SOURCE "stun-only" |
| TRAITOR_MIN_PARTY | 4 | honest seats alone can always field 2 lights + a thrower |
| GUTTER_MS | 4000 | bounded one-shot delay, shorter than a fresh overlap |
| SABOTAGE_RANGE | 1 hop of mouth | the saboteur is visibly near the window |
| KRAKEN_LIMIT_MS | 300000 | r1: backstop above ordinary play of ~90-180 s (was 180000) |
| ROUND_LIMIT_MS (R1, R2) | 300000 | shared anti-stall backstop |
| CRUSH_TELL_MS / CRUSH_RETRY_MS | 3500 / 5000 | roar is the warning; retry while the roster is unsettled |
| LASH_EVERY_MS / LASH_TELL_MS | 8000 / 1500 | Talos cycle precedent |
| BOSS_DODGE | 0.10 | L02 R3 H7 "Dodge 10%" |
| SUPPRESS | 50 in 5000 ms, 12000 ms | LOCKED threshold, overseer duration |
| RECOVERY | HP set to floor(50% max), 3 recoveries lose | overseer rulings |
| Hold shield | live hold = never targeted, locked attacks `shielded` | overseer re-board lesson |
| Withdrawal freezes tentacles | yes | gives suppression a purpose (safe window) |
| R1 / R2 shape | 3 tips / 2+2 tips + rehearsal crush | shared shape |
| Swarm numbers | 20 HP, 10 dmg, move 4000, first attack 6000, repeat 6000, tell 1000 | shared rules |

## 10. Open owner questions (the DESIGN DRAFT default in brackets is what the engine does)

- **OQ-1** Completion line: is "2 lights ≥ 5 s with 3 water hits inside the overlap, then a holder confirms" the intended banish? [yes]
- **OQ-2** How many water hits? [3]
- **OQ-3** Light-hold duration? [5000 ms continuous overlap of two lights]
- **OQ-4** What can the traitor sabotage and how is it revealed/countered? [one 4000 ms gutter of another's light per R3; revealed in the debrief; countered by a spare light, the wait, and public positions]
- **OQ-5** Should a traitor exist at N = 3? [no: all three bodies are required roles; traitor from N = 4]
- **OQ-6** Should the traitor have a win/loss of their own (the source only logs it in the debrief)? [no: shared outcome]
- **OQ-7** Tentacle-holders (a hold that pins one tentacle) are in the L02 role list. [not implemented: strike-stun + hold shield cover the need; add if the owner wants a pin role]
- **OQ-8** Should withdrawal be good for the party at all given three recoveries lose? [yes: it freezes the coil for 12 s, so a safe clear/revive/restock window; cost = recovery counter]
- **OQ-9** D283 Harpoon and the 30% Fear save are listed for H7. [not implemented: no ranged damage item in this engine; Fear needs the shared Sanity-save lane]
- **OQ-10** Steady-light flicker (gyro): the host must forward a pose-derived `reportMotion {isStill}`. [engine cancels a light on `isStill:false`; host wiring only]

## 11. Acceptance (what the tests prove)

3-seat, 5-seat and 8-seat wins with every hostile mechanic live; traitor sabotage then recovery win (4 seats, spare light and no-spare variants); every loss code (ROUND_TIME_UP, KRAKEN_TIME_UP, PARTY_WIPED, INSUFFICIENT_ROSTER, KRAKEN_RECOVERED_X3); every command's happy path and every error; no overlap banking (a light drops at 4999 ms, resets); no solo/duo carry; sabotage never changes speed or kills the win; spare light covers a sabotage; 1499/1500 ms lease; suppression boundary; recovery HP set to 50%; privacy differential across different nonces **and different traitors**; chunked vs coarse advance over 50+ seeds with seat expiry and active holds; checkpoint/restore mid-R3 and `restore(cp, realNow)` rebase; host freeze and promotion; allStop twice plus resume; six hand mutants each killed.

## 12. Kit gaps (implemented locally)

- Collective overlap holds with spares (≥ 2 of M simultaneous holds, shared clock, reset when the count drops) have no kit helper; the overlap clock `S.lit` is kept locally, updated at every hold exit (`onHoldCancelled`), start, gutter edge and withdrawal edge, and checkpointed.
- A "hold shield" predicate for attack target selection has no kit helper (local).
- Counter-based hidden streams (`mixSeed32` over salt + ordinal) are local.
- Item restock deadline (a deterministic public timer) is local.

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

## 13. Overseer rulings r1 (Wave 14 kraken-r1 FAIL: 3 P1 + 5 P2)

Binding. Each ruling names the test that proves it (kraken-haunt.test.js).

1. **No exclusive hold can be squatted (general rule for traitor haunts).** Clear holds and revives are CONCURRENT: any eligible seat may start one while another is in progress; the first to complete wins; one holder's cancel or blip ends only their own. A clear holder is still shielded; when a clear completes, every other clear hold ends with `node-cleared`. When a revive completes, the other revivers of that target are dropped. CLEAR_RESERVED and ALREADY_REVIVING no longer exist. Tests: `NO SQUATTING (r1 P1-1)` x2 (clear forever; revive cancelled at 2999 ms).
2. **Lone striker (P1-2).** With a traitor possible (4+ seats, `traitorMode: "hidden"`) the head stun needs the same 50 in 5000 ms from **at least two distinct strikers** (same pooled rule as H10-03 mech; the crossing hit owns the Striker). At 3 seats (no traitor) the plain rule stands. Test: `POOLED STUN (r1 P1-2)` (45 s and 130 s of lone strikes never withdraw the head; two strikers do; the 3-seat rule is unchanged).
3. **Flask starvation (P1-3).** Restock counts FLOOR stock (flasks lying at hall), 1 per 10000 ms while floor stock < 3, with a global cap: flasks in play (floor + bags) ≤ N + 3. A traitor who hoards 3 holds at most 3 of at most N + 3 flasks, so the honest seats can always reach 3 usable flasks, including after wasted throws. Test: `restock counts FLOOR stock only (r1 P1-3)` (traitor bags 3, two throws wasted by a gutter, floor refills exactly once per 10000 ms, the honest seats win).
4. **Pacing (P2-1).** Target ordinary R3 ~90-180 s with real damage at 3/5/8 seats. Implemented as: five burns (section 4 completion line); the head re-crushes hall-fork after every burn; each burn adds a tentacle; R3 tentacle checks sit on a 24-slot beat grid (see r2 below; the entry coil is spread evenly, `6000 * i / N`); KRAKEN_LIMIT_MS 300000. The thrower cannot count as a light in the overlap it threw in: a re-lit hold of a seat that already threw in this overlap never counts and never shields (the cancel -> throw -> re-light instant trick buys nothing); the throwers list resets with the overlap. Light holders stay shielded (the brute re-board lesson); the lash and the tentacles pick the nearest unshielded targetable seat, so damage spreads over the thrower, the clearer, the ferrier and spares as they move. Tests: `BURNS` x2, `THROWER IS NOT A LIGHT`, `R3 tentacles never share one attack beat`, `lash and tentacle SELECTION never picks a light holder`.
5. **Tracking blip at a beat (P2-2).** Lash and tentacle selection use connected, upright, not-tracking-immune seats (not `tracking`): a blip at a beat is still targeted at the last known node. Test: `TRACKING BLIP (r1 P2-2)`.
6. **Gutter escape (P2-3).** The gutter belongs to the seat for 4000 ms. Test: `GUTTER belongs to the SEAT for 4000 ms`.
7. **Recovery counter (P2-5).** The public counter and the log never read past MAX_RECOVERIES; the roster loss still outranks the third recovery while a seat is unsettled and the batch owns it. Tests: `RECOVERY COUNTER (r1 P2-5)`, `JUDGE WHILE UNSETTLED`.
8. **Tests (P2-4).** The sabotage privacy test now hashes public bytes at R1 and R3 attempts; the five surviving mutants (holder targeting for lash and tentacle, open-tell tracking loss, judgeUnsettled, finishLight roster gate) each have a killing test (mutant table in the Wave 14 kraken-r1 fix report).

## r2 P2s (reviews/kraken-r2.md), closed 20-21 Dec
- **P2-1 role imbalance: closed** by the thrower rotation (§4).
- **P2-2 late thrower down: closed by stating the counter.** While a downed, connected seat has `SURROUND_TENTACLES = 3` live unstunned tentacles within one hop, the head is up and a recovery can still be spent (`recoveries < 2`), the public snapshot carries `haunt.hint {code: SINK_THE_HEAD, targetId, tentacles, text}`: strike the head down, the coil freezes 12 s, revive inside the freeze. Derived from public positions only. A revive in place is still cut by the coil (DESIGN DRAFT: the counter costs one recovery on purpose). The phone/TV host must show `hint.text`.
- **P2-3 beats re-sync: closed.** Each R3 tentacle owns one of 24 slots (250 ms apart) anchored at the R3 start. The entry coil is spread evenly; a burn's new tentacle takes the middle of the widest free gap; recoveries and late ticks keep every tentacle on its own slot. No two tentacle tells start in the same ms.
- **P2-4 test gaps: closed.** q07 (burn end is a timer edge), q03 (throwers reset) and q04 (only hall flasks are floor stock) are killed; the chunked property now runs through burns (`KRAKEN_EQUIV_N`).

### Pacing, 40 seeded bot runs per cell (R3; hop = walking time per edge, miss = missed sidesteps)
Before = `0b056d0`, after = this change. Damage columns: party median HP lost, then each seat's share of all honest damage (p1, p2, ...; median largest single-seat share in brackets).

| bot | N | wins before → after | median s | damage median | per-seat share before | per-seat share after |
|---|---|---|---|---|---|---|
| hop 2 s, miss 25% | 3 | 40 → 40 | 130 → 130 | 30 → 30 | 100/0/0 (100) | 60/40/0 (75) |
| | 5 | 40 → 40 | 123 → 123 | 60 → 60 | 46/0/0/54/0 (67) | 13/14/0/73/0 (75) |
| | 8 | 40 → 40 | 116 → 116 | 70 → 90 | 38/0/0/61/1/0/0/0 (63) | 16/13/0/69/2/0/0/0 (67) |
| hop 3 s, miss 40% | 3 | 21 → 39 | 147 → 147 | 90 → 80 | 100/0/0 (100) | 64/36/0 (67) |
| | 5 | 36 → 40 | 135 → 135 | 260 → 220 | 27/0/0/46/26 (48) | 14/9/0/58/19 (59) |
| | 8 | 40 → 40 | 123 → 123 | 250 → 220 | 34/0/0/56/9/0/0/0 (57) | 22/13/0/59/7/0/0/0 (59) |
| hop 5 s, miss 40% | 3 | 35 → 40 | 137 → 139 | 120 → 110 | 63/20/17 (64) | 32/50/18 (50) |
| | 5 | 36 → 40 | 137 → 139 | 260 → 280 | 30/9/8/40/13 (45) | 16/18/7/39/20 (40) |
| | 8 | 40 → 40 | 138 → 139 | 320 → 300 | 31/7/6/44/8/2/1/1 (45) | 15/20/7/51/7/0/0/0 (52) |

The bot passes the role to the lowest-numbered rested seat, so p3 stays a light. A trio that passes it round-robin gets 32/46/23 (fast), 30/51/19 (mid), 18/51/31 (slow), all 40/40. At 5 and 8 seats the free spare (p4) still takes most of the damage: that is the spare's job, not the rotation's.
