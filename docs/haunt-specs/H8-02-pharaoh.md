# H8-02 Pharaoh mummy "Burn Together" · SPEC (Wave 14) · engine slug `pharaoh`

**Scenario id** H8-02.pharaoh-burn (slice `haunt-finales-wave2.json`). **Definition** campaign.tribute-is-due.draft. **Status of every number** (r1 fixes applied, see "Overseer rulings r1" at the end): SOURCE, LOCKED (owner/overseer) or DESIGN DRAFT with a one-line reason. Anything not tagged is a DESIGN DRAFT mechanic implied by the sentence it sits in.

**Evidence** — ROSTER.md row H8-02 (line 80, 121, 147), L02 357-364 (gap-lane-02: Pharaoh phases, mummies 1 per player every 30 s, fire x2 / normal x0.5, 3 burners at once, solo 2-fire rule DRAFT), L02 161-181 (no-solo-carry), `haunt-finales-wave2.json` slice H8-02.pharaoh-burn (roles pharaoh-fire-1/2/3 at `mouth`, burnDurationMs 3000, "simultaneous 3s fire holds"), `pharaoh-fire-contact.cjs/.json/.test.cjs` (the existing simultaneous-contact rule: one sample instant, three distinct eligible actors, each with a current valid fire action on the same Pharaoh; two actors insufficient; no solo adaptation; burn duration / overlap tolerance / cooldown all `null`; real COM-84 producer absent), Wave 14 brief overseer rulings, haunt-kit.js header, reviewed Wave 13 specs H8-03 and H1-02, Wave 14 specs H7-01 (collective overlap, hold shield, pacing) and r1 reviews leviathan/darkness/llorona.

**What the source does NOT give** (all DESIGN DRAFT below): the fire producer (COM-84 is missing: overseer ruling = the engine defines it), the torch burn duration, the "at once" window, R1/R2, the Pharaoh's own attack, any timer, the duo/solo variant. The source module `pharaoh-fire-contact.cjs` is a simulated-fixture authority; this engine re-implements its predicate (see §3) on engine-owned torch items, it does not call the module.

## 1. Fiction (flavor only; no rule lives here)

The Pharaoh sits in his chamber at the end of the house, slow and unbothered, and sends his own dead to do the walking. The wrappings are old and dry. Three torches, held together, and the whole house will smell of toast. Respect rule: satire of the monster genre only; no real belief is a monster.

## 2. Roles, private info, nodes

- **Burner** (exactly 3 slots, SOURCE roles `pharaoh-fire-1/2/3`): a seat with a live `beginBurn` hold at `mouth`. Public.
- **Light-bearer**: any seat carrying a lit torch (public flame, see §8). **Lighter**: a seat with a live `beginLight` hold at the brazier.
- **Striker**: the player whose hit crossed the 50-in-5 s threshold (LOCKED). Public while the Pharaoh is staggered.
- **Mummy-holder**: no assigned role; it is what a player is doing (kill or block mummies near the burners and near the brazier).
- No hidden seats, no hidden roles. **Private info (server side)**: the Pharaoh's swing schedule (a seeded jitter on each swing time), exact hero HP and Sanity, inventories, channel ids and leases. Both the swing time and the target become public only when the 1500 ms tell opens.
- **Nodes used**: `mouth` (the Pharaoh, the three burn slots), `hall` (the brazier; every seat starts here), `spine` (the only link to `mouth`; mummy spawn), `corner-a`, `corner-b` (mummy spawn, torch stock), `hall-fork`, `tribute-door` (torch stock, routes). Never cellar-mouth, stairwell, yard, sealed. `validateLayout` runs in `begin`. Distances (BFS, playable): hall->mouth 3 hops (hall, hall-fork, spine, mouth), tribute-door->mouth 2, spine->mouth 1. `mouth` touches only `spine` among playable nodes, so everything that reaches the burners passes `spine`.

## 3. The fire producer (overseer ruling: the engine defines it) · DESIGN DRAFT

- **Torches are kit inventory items** (`S.items`, typeId `TORCH`, bag capacity 2, kit `pickupItem`/`dropItem`/`inventoryOf`). `N + 1` torches are staged at `begin` on playable nodes (cycle corner-a, corner-b, tribute-door, hall-fork, spine; never on the brazier node). A torch is never consumed.
- **Lighting**: `beginLight{itemId}` at the brazier node (`hall`) starts a 1500 ms hold backed by that carried torch (SPEC gap: DRAFT `LIGHT_MS`). `finishLight` sets the torch to **lit until now + 24000 ms** (DRAFT `TORCH_BURN_MS`, overseer ruling r1; a per-house calibration `opts.torchBurnMs` is clamped to 15000..40000, see "Overseer rulings r1"; owner question OQ-2). Relighting a lit torch refreshes it to a full burn. A torch burns whether carried or lying on the floor; it goes out at its deadline (public `torch-out`) and cannot be used for fire until relit. All torches go out at every round clear and at R3 entry (round-scoped fire).
- **A fire contact** is a `beginBurn` hold: a seat, able, standing at `mouth`, carrying a lit torch, while the Pharaoh is staggered (§4). The hold is backed by its brightest carried lit torch; it ends (cancelled `torch-out`) at the exact instant that torch goes out, and (`item-dropped`, kit) if that torch is dropped.
- **AT ONCE**: three distinct seats' burn holds are all valid at the same time for **3000 ms** continuously (SOURCE slice: "simultaneous 3s fire holds"; the brief's example 2000 ms is not used, OQ-3). The overlap clock is `max(startedAt)` of the three holds. It restarts whenever any holder moves, is hit, goes down, loses tracking, disconnects, cancels, drops the torch, lets the lease lapse or has the torch go out; a replacement hold starts a new overlap. A dropped role resets; it never banks and never auto-completes. This is the same predicate as `pharaoh-fire-contact.json`: one sample instant, at least three distinct eligible (living, connected) actors each with a current valid fire action on the same Pharaoh in the same chamber; two actors never suffice. The module's "current action / provider-owned resource authority" is the engine's torch item + live hold.
- Exactly three burn slots: a fourth `beginBurn` is refused `BURN_FULL` (a seat in a slot is also a seat that cannot strike; extras do other jobs, §4).
- **Damage model**: the striker's base is the owner-lock value (sword 20, punch 10). **Fire** (the striker carries a lit torch) multiplies by **2**, **normal** by **0.5** (L02 357-364; integers by construction): sword fire 40 / normal 10, punch fire 20 / normal 5. The same table applies to mummies (20 HP: sword fire 1 hit, normal 2 hits = SOURCE "fire 1 hit, normal 2 hits") and to the Pharaoh. Post-modifier damage is what the 50-in-5 s window counts (L02: "the modifiers are damage modifiers; post-tier damage counts"). Two fire sword hits (80) or five normal sword hits (50) inside 5 s stagger him.

## 4. Solo rule (declared before start) · DESIGN DRAFT

**Chosen: impossible-solo, and impossible-duo. `MIN_PLAYERS = 3`.** The source says three simultaneous burners "cannot be emulated by one actor" and 2 actors are insufficient in the module (`twoActors: "insufficient"`, `soloAdaptation: null`). The roster row only marks a "2-fire rule" as DRAFT for solo; it is not a locked rule. Order applied: (1) a sequential-with-longer-timer variant is not offered by the source (the source makes simultaneity the win), so (2) impossible. **Declared before start**: the lobby view carries `haunt.solo = { impossible: true, notice: 'solo: impossible, the Pharaoh needs three burners' }` while fewer than 3 seats are seated, and `begin` with fewer than 3 seats is refused `NOT_ENOUGH_PLAYERS` with that notice. Nothing about this is ever decided after R3 begins. The 100-HP solo value (LOCKED) therefore never applies (`BOSS_HP_SOLO` is exported for the lock record only). N is fixed at `begin` (3 to 8) and never converted by a roster change; retained seats below 3 after expiry fail INSUFFICIENT_ROSTER.

| Party N | Mode | Burners required | Pharaoh HP | Procession target | Deadline |
|---|---|---|---|---|---|
| 1-2 | impossible, refused at begin | - | - | - | - |
| 3-8 | party | 3 simultaneous (K = 3 always) | 200 | 4 x N mummies | 300000 ms |

Extras (N >= 4) are never required for the win but each has a real job (§6): mummy-holders keep the burners uninterrupted, Strikers (any seat) trigger the stagger so the burners can stay lit and in place, and torch runners ferry lit torches (a lit torch lying at `mouth` is picked up like any item).

## 5. Rounds

Kit phases LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED. Positions carry over between phases (kit `homeNode` null, no logical teleport); every seat starts the haunt at hall. Round start sets HP 100 and Sanity 100 for every living seat. Breathers 45000 ms (kit). No time limit in PREP (move, pick torches up, drop them).

**Mummy (the swarm unit)**: 20 HP, 10 damage (LOCKED swarm), stable public serial ids `mummy-001`... (run-wide: R2 continues the count R1 left, so ids never repeat), spawn nodes cycle corner-a, corner-b, spine. Every 3000 ms one shortest-path hop toward the nearest able hero (unless attacking or co-located). **Staggered attack beats (Wave 14 lesson)**: first attack check at spawn + 2000 ms + `((serial-1) mod 6) x 900` ms (public serials, so no secret and no shared beat), then every 3500 ms. Target = nearest *targetable* hero <= 1 hop (shortest path, then node, then pid), locks pid and node, public tell 1000 ms, hits only if the locked target is still damageable at the locked node and in range. One sidestep in the last 500 ms evades every attack aimed at the actor landing within 500 ms. A mummy's hit interrupts a hold (positive HP damage). **Mummies are NOT shielded from holders**: that is the "mummy hold-off" producer (§3 of the roster row): a burner cannot sidestep (busy), so the other seats must kill or block the mummy during its 1000 ms tell (a dead mummy drops its attack `enemy-dead`).

**R1 (DESIGN DRAFT, absent in source: teaches strike, sidestep and fire).** Three mummies at round start. Clear = all dead. Torches may be lit and used. Limit 300000 ms, ROUND_TIME_UP.

**R2 (DESIGN DRAFT: teaches the brazier).** Wave one: two mummies at round start. When wave one is dead, wave two: two mummies. Clear = all four dead AND at least one torch has been lit at the brazier this round. Limit 300000 ms, ROUND_TIME_UP. The Pharaoh is not present in R2. On every clear all torches go out, nothing carries into R3 except where items lie.

**R3 (the fight).** Starts at virtual time T with the Pharaoh at **mouth** (DESIGN DRAFT: SOURCE slice puts all three fire roles at mouth), all torches out, N mummies at entry, refill up to N live every 30000 ms (never accumulates missed refills; skipped while the roster is unsettled or the host is paused).
- **Phase 1, the send (SOURCE phase name; the gate is DESIGN DRAFT for pacing)**: the Pharaoh is **shrouded**: `strike` on him is refused `PHARAOH_SHROUDED` until the party has slain `4 x N` mummies in R3 (public `procession: {slain, needed}`). Reason: without a gate a pre-positioned party with torches could finish the haunt in ~15 s (Wave 14 pacing lesson); the source phases the fight as send, then burn. Any seat's kill counts.
- **Phase 2, the burn**: once unshrouded the Pharaoh can be struck. Damage uses the §3 table; active HP floors at 1 (HP is vestigial, none of these bosses grants a kill win). Every successful strike on him goes into the LOCKED window: 50 post-modifier damage in (now-5000, now], the crossing hit owns the **Striker**, **stagger/suppression 12000 ms** (DESIGN DRAFT overseer ruling, includes the 2 s stun). While staggered boss damage is refused `PHARAOH_STAGGERED`, the pending swing is cancelled and the swing cadence pauses. **Only while staggered can `beginBurn` start and the burn complete.** If the three holds overlap 3000 ms before the window ends, any holder's `finishBurn` wins. If the window ends first the Pharaoh **recovers** exactly once: HP SET to floor(50% of max) = 100 (never healed +50%), history cleared, every burn hold cancelled `pharaoh-recovered`, recoveries + 1, swing cadence restarts. **Three recoveries lose** (PHARAOH_RECOVERED_X3). A window in which the burn completes is a win, not a recovery. Recovery fires at `now >= endsAt` before any command at that instant, so expiry beats finish.
- **The Pharaoh's swing (DESIGN DRAFT)**: at `mouth`, base cadence 6000 ms plus a private seeded jitter of 0..3000 ms **at N=3, the whole delay scaled by 3/N** (N=8: 2250 + 0..1125; DESIGN DRAFT r1, so the pressure per seat does not dilute as extras are added), first swing after R3 entry, re-drawn after every recovery; public tell 1500 ms, 20 damage (LOCKED boss hit). **Reach is TWO hops (r1 ruling)**: target = nearest targetable hero <= 2 hops from mouth (mouth, spine, hall-fork, tribute-door, corner-b); locks pid and node, and the hit lands if the locked seat is still on the locked node within 2 hops. **No eligible hero -> the swing sends ONE mummy at spine instead** (see "The Pharaoh sends mummies"); nothing is queued. **Overseer rule (brute re-board lesson): a burner is never the only valid target of an unavoidable boss hit.** This holds by construction, not by a special case: a burn hold exists only while the Pharaoh is staggered, a stagger drops every pending swing (`attack-cancelled`, reason `pharaoh-staggered`) and disarms the swing clock, and the clock re-arms (a fresh private draw) only at recovery, which also cancels every burn hold. So no swing tell can be open while any seat burns. Mummy attacks are avoidable (the tell is public, a teammate can kill the mummy, a non-holder can sidestep) and are therefore NOT shielded (§3 of the roster row, the mummy hold-off).
- **The Pharaoh sends mummies (r1 ruling P2-1 (b) + (c); DESIGN DRAFT numbers marked)**:
  - **While staggered** he sends `floor((N-3)/2)+1` mummies at `spine` (N=3,4: 1; N=5,6: 2; N=7,8: 3). The first comes **1000 ms** into the stagger (DESIGN DRAFT: the ruling says "one every 3000 ms"; with the first at +3000 a burn begun inside 1.5 s ends before the mummy can land: 0 interrupted holds in 160 measured runs), then one every **3000 ms**. A sent mummy has the normal stats and a public run-wide serial id, its first attack check is **500 ms** after it appears, then the usual 3500 ms beat; it is spaced 3000 ms from the next send, so beats are phase-shifted by construction. The allowance restarts with each stagger and the unsent rest is void at the recovery. A send that comes due while the roster is unsettled or the host is paused is delayed, never banked or consumed.
  - **Idle swing**: a swing that finds nobody within 2 hops sends one mummy at spine (same stats, same 500 ms first check). Skipped while 2 x N mummies are already alive (DESIGN DRAFT cap, so an AFK party is not buried). The send itself is the public disclosure of that beat (like a tell).
  - This is what makes the mummy hold-off the extras' real job: a sent mummy picks the nearest hero within one hop of spine (spine first, then the adjacent nodes, ties by node and pid), so extras that stand at spine absorb it, extras at mouth must kill it inside its 1500 ms (appear + check + tell), and at N=3 the seat that burns last kills it before it joins the burn.
- **Tracking-blip ruling (Wave 14, darkness r1 / leviathan r1)**: a NEW swing or mummy tell may target a connected, living hero whose tracking is lost but whose anti-cheat delay (2500 ms) has not elapsed (last known node), so a few ms of lost tracking at the check beat never skips an attack. After the delay the seat is immune and tells aimed at it drop. Roles (burner, lighter, striker, revive) still require *able* (tracking). A tell already open still resolves against the locked node. **A disconnect does not cancel an open tell (r1 P2-3)**: it resolves at the locked node if the seat is connected again by `hitAt`, otherwise it is missed (`attack-resolved` `missed`); only seat expiry drops it.
- Deadline: ROUND_TIME_UP at T + 300000 ms (shared anti-stall backstop; no shorter timer exists in the source). Public countdown. Frozen only by stop and host pause. Timeout beats a same-time finish.

## 6. Jobs: nobody is a passive carry (Wave 14 lesson)

| Job | Who | What it does that nobody else can do at that moment |
|---|---|---|
| Burner x3 | 3 distinct seats | their 3 simultaneous holds ARE the win; fewer than 3 never counts |
| Striker | any seat(s) | 50 damage in 5 s opens the window; two fire hits do it. A burner cannot strike while holding, so either strikers or burners-before-holding must do it |
| Mummy-holder | any seat | the Pharaoh sends mummies at spine while he is staggered (and when an idle swing finds nobody): a busy burner cannot strike, so another seat must kill the mummy inside its tell or stand nearer to it (spine absorbs it); at N=3 the last burner is the hold-off until the mummy is dead. Measured: in ordinary play a mummy interrupts a burn hold in most runs where the extras are at mouth (see the pacing tables) |
| Lighter / torch runner | any seat | torches only light at `hall`, 3 hops from `mouth`, and burn out in 24 s: a seat that lights two torches and drops them at `mouth` keeps burners lit and in place |
| Reviver | any seat | 3000 ms kit revive |

N = 3: all three seats do every job in sequence (kill the procession, prepare torches, strike, burn). N >= 4: the extras take the mummy-holder and runner jobs so the burners can hold.

## 7. Win and loss codes

| Code | Meaning | Precedence |
|---|---|---|
| PHARAOH_BURNED | R3 win: three distinct seats' burn holds overlapped 3000 ms while he was staggered | last, only if nothing above fired |
| ROUND_TIME_UP | 300000 ms backstop in R1, R2 or R3 | 1 (timeout, beats a same-time finish) |
| PARTY_WIPED | zero living seats in a non-empty, settled roster | 2 |
| INSUFFICIENT_ROSTER | retained seats < 3 after expiry (never converts to solo) | 3 |
| PHARAOH_RECOVERED_X3 | third recovery | 4 |

Loss order after timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss, then win. Terminal states are final (kit HAUNT_OVER). `judgeUnsettled` is wired to the same verdict (Wave 14 llorona lesson): while a seat is past its 60 s grace but not yet expired, the timeout is judged immediately, and the third recovery is judged immediately **unless the pending expiry could produce INSUFFICIENT_ROSTER** (retained seats minus the unsettled ones below 3: exactly the N=3 case), in which case the verdict is deferred to the reconnect (RECOVERED_X3) or the expiry batch (INSUFFICIENT_ROSTER, which wins the precedence), as the brute reference does. While deferred the displayed recoveries are clamped at 3 (the internal counter may pass it). No judgement while frozen, stopped, or with an unsettled roster batch.

## 8. Privacy rules

- Public state is built from an allowlist: roster = id, name, nodeId, connected, downed, `lit` (carrying a lit torch: a flame is visible to everyone and the party must coordinate on it; the item ids, the unlit inventory and the bag contents stay private), `burning`, `lighting`; mummies (id, nodeId, health); tells (id, kind, sourceId, targetId, nodeId, hitInMs); floor torches per node (count and lit count, no ids); brazier node; burn slots (holder ids, overlap progress); Pharaoh (state, hp, maxHp, shrouded, strikerId, stagger remaining, recoveries, procession); deadline; log through a public projection. Exact hero HP, Sanity, hold channelId and lease, inventory item ids and tracking stay in the owner's `you`. The public `haunt.revives` list (reviverId, targetId, remainingMs) is public, as in the brute reference (r1 P2-5 (a): the earlier text said revive detail stayed private).
- **Torch lines (r1 P2-4)**: a public `torch-out` / `torch-lit` line names a holder / lighter **only when that seat's public `lit` flag flips**. A spare lit torch burning out while another stays lit logs `torch-out` with no holder and no node (the holder goes to the private log); relighting while already lit logs `torch-lit` without a player. Two torches of one bag going out in the same instant: only the line for the last one (the flip) names the holder. A floor torch keeps its node (the floor count is public).
- The swing schedule (next swing time, jitter draw counter) exists only in the Director snapshot, the private log and the server checkpoint. Two runs with identical public history and different seed or `matchNonce` produce byte-identical unauthorized views, logs and errors until the first swing tell opens (the tell itself is the authorized disclosure).
- Kit public `hold-cancelled` carries `{kind, playerId, nodeId, reason}` only. `channelId` and item ids go to the private log.
- **Item errors are generic** (brief ruling): `pickupItem`/`dropItem`/`beginLight` on an unknown, held-by-someone-else, wrong-node, not-carried or over-capacity item all answer `ITEM_UNAVAILABLE`; nothing reveals who holds what. No command echoes in public logs. Host promotion grants no extra privilege.

## 9. Commands (every command, every error)

Envelope errors (kit, before anything runs): INVALID_COMMAND (not an object, commandId or integer stopGeneration missing), UNKNOWN_PLAYER, NOT_CONNECTED, STALE_GENERATION, HOST_PAUSED, STOPPED, TRACKING_LOST. Every reply (ok or error) echoes `commandId` to the sender only. Replay by tuple `[pid, commandId]` returns the stored reply with `replayed: true`.

| Command | Fields | Success | Errors |
|---|---|---|---|
| `begin` | host only | `{phase, bossHpMax, soloHard:false, burnersRequired:3, torches}` | NOT_HOST, WRONG_PHASE, NOT_ENOUGH_PLAYERS (impossible solo/duo, notice text), SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` | host only | `{phase}` | NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED |
| `skipBreather` | host only | `{phase}` | NOT_HOST, WRONG_PHASE |
| `allStop` | any connected seat | `{stopGeneration}` (idempotent) | HAUNT_OVER |
| `resume` | host only | `{stopGeneration}` | NOT_HOST, NOT_STOPPED, HAUNT_OVER |
| `trackingState` | `state` | `{state, trackingImmune}` | INVALID_TRACKING_STATE |
| `move` | `toNodeId` | `{nodeId}`; cancels the mover's hold and revive | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT |
| `pickupItem` | `itemId` (ids come from the seat's own `you.nearbyItems` = staged torches at its node, and `you.inventory`) | `{itemId}` | PLAYER_DOWNED, NOT_STARTED, HAUNT_OVER, WRONG_PHASE, INVALID_COMMAND, ALREADY_CHANNELLING, ITEM_UNAVAILABLE (generic) |
| `dropItem` | `itemId` | `{itemId, nodeId}`; dropping the backing torch cancels the hold `item-dropped` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, ITEM_UNAVAILABLE (generic). A busy seat may drop (it is the way out of a hold) |
| `strike` | `targetId`, optional `weapon` = `sword` (20, default) or `punch` (10) | `{targetId, damage, fire, ...}`; Pharaoh: `{fell, windowDamage}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (targetId/weapon), ALREADY_CHANNELLING, UNKNOWN_TARGET, TARGET_DEAD, NOT_IN_PLAY (no Pharaoh in R1/R2), PHARAOH_SHROUDED, PHARAOH_STAGGERED, OUT_OF_RANGE (> 1 hop), COOLDOWN (1000 ms per actor) |
| `sidestep` | none | `{dodged}` evades every attack aimed at you resolving within 500 ms | PLAYER_DOWNED, WRONG_PHASE, ALREADY_CHANNELLING, NO_CHARGE, SIDESTEP_TOO_EARLY |
| `beginLight` | `itemId` (a torch you carry) | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE (play rounds), INVALID_COMMAND, ALREADY_CHANNELLING, NOT_AT_BRAZIER, ITEM_UNAVAILABLE (generic) |
| `finishLight` | `channelId` | `{completed, litForMs}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (channelId), NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_TOO_SHORT (1500 ms, no mutation, no renewal), HOLD_INTERRUPTED |
| `beginBurn` | none | `{channelId, kind, nodeId, completeAt, leaseExpiresAt}` | PLAYER_DOWNED, WRONG_PHASE (R3 only), ALREADY_CHANNELLING, NOT_ABLE, NOT_AT_PHARAOH (not at mouth), PHARAOH_NOT_STAGGERED, NO_LIT_TORCH, BURN_FULL (three slots taken) |
| `finishBurn` | `channelId` | win `{completed, outcome}` | PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND (channelId), NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, HOLD_TOO_SHORT (overlap < 3000 ms; no mutation, no renewal), PARTNERS_NOT_READY (fewer than three valid holds; the hold continues), HOLD_INTERRUPTED (predicate false, hold cancelled), ROSTER_UNSETTLED |
| `holdAck` | `channelId` (required while holding) | `{acked, leaseExpiresAt}` | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `cancel` | `channelId` (required while holding) | `{cancelled}` | INVALID_COMMAND, STALE_CHANNEL |
| `revive` | `targetId` | `{completeAt}` (3000 ms, 50 HP, 0 Sanity, kit-busy, outside the hold map) | PLAYER_DOWNED, WRONG_PHASE, NOT_DOWNED, NOT_CONNECTED, ALREADY_CHANNELLING, WRONG_NODE (> 1 hop) Revives of one target are concurrent: first to finish wins, the others are dropped. |
| `cancelRevive` | none | `{cancelled, targetId}` | NO_ACTIVE_REVIVE |

Prompt/answer commands: none exist in this haunt, so no attempt id is needed. The equivalent protections are the required `channelId` on holdAck/cancel/finish and the kit's tuple replay key. A delayed `finishBurn`/`finishLight` for an older hold returns STALE_CHANNEL and never applies to a replacement. `reportMotion`/`reportPose` are kit telemetry and answer UNKNOWN_COMMAND (no motion dependency).

## 10. DESIGN DRAFT register (constants as implemented)

| Constant | Value | One-line reason |
|---|---|---|
| MIN_PLAYERS | 3 | source: 3 burners, "cannot be emulated by one actor"; 2 actors insufficient |
| Solo / duo | impossible, declared at lobby and refused at begin | no sequential variant in the source |
| BURN_SLOTS | 3 | SOURCE roles pharaoh-fire-1/2/3 |
| BURN_OVERLAP_MS | 3000 | SOURCE slice "simultaneous 3s fire holds" |
| LIGHT_MS | 1500 | short hold, same scale as Kraken clear 2000 / lease 1500 |
| TORCH_BURN_MS | 24000 (calibration `opts.torchBurnMs` clamped 15000..40000) | overseer ruling r1: the walk is a property of the house; 3 hops of 4.5 s + 3 s overlap + latency still fit |
| Torch count | N + 1 | one per burner plus one spare |
| BRAZIER_NODE | hall | spawn node, 3 hops from mouth |
| PHARAOH_NODE | mouth | SOURCE slice roles |
| Fire / normal multiplier | x2 / x0.5 | L02 357-364 (damage modifiers; post-modifier counts toward the 50) |
| PHARAOH_HP | 200 party | LOCKED (100 solo is unreachable) |
| SUPPRESS | 50 in 5000 ms, 12000 ms | LOCKED threshold, overseer duration |
| MAX_RECOVERIES | 3, HP SET to floor(50% max) | overseer rulings |
| PROCESSIONS | 4 (slain target 4 x N) | pacing: R3 ~90-180 s; the 4th procession spawns at T + 90 s |
| SWING | 6000 + jitter 0..3000 ms at N=3, delay x 3/N, tell 1500, 20, reach 2 hops | private jitter staggers it from the public mummy beats; reach and 3/N scaling are the r1 pressure fixes |
| Sends | floor((N-3)/2)+1 per stagger, first at +1000 then every 3000, first check 500, node spine; idle swing sends 1, cap 2 x N alive | overseer ruling r1 (b)+(c); first-send offset and cap are DESIGN DRAFT |
| Burner shield | structural: no swing exists while a burn hold exists | overseer re-board lesson; mummies deliberately unshielded |
| Mummy | 20 HP, 10 dmg, move 3000, first attack 2000 + stagger, repeat 3500, tell 1000, refill 30000 | pacing table (the shared 4000 / 6000 / 6000 lets an ordinary party kill every mummy before it attacks: zero damage); stagger = ((serial-1) mod 6) x 900 |
| ROUND_LIMIT_MS | 300000 (R1, R2, R3) | shared anti-stall backstop |
| R1 / R2 shape | 3 mummies / 2 + 2 mummies + one torch lit | shared shape; R2 rehearses the brazier |
| Punch | 10 base | LOCKED weapon value, optional `weapon: "punch"` |

## 11. Open owner questions (the DESIGN DRAFT default in brackets is what the engine does)

- **OQ-1** Duo and solo: the roster row names a "2-fire rule" for solo as DRAFT, but the source module says two actors are insufficient and no solo adaptation exists. Should a 2-fire duo/solo variant exist (e.g. N = 2 needs two torches at once for longer, solo needs two sequential holds as the slice instructions say)? [no: impossible-solo and impossible-duo, declared in the lobby and refused at begin; the variant is NOT built]
- **OQ-2** Torch burn duration (the source leaves `burnDurationMs` null for the fire resource). [24000 ms default, `opts.torchBurnMs` 15000..40000 per house; relight at the brazier]
- **OQ-3** The "at once" window: the source JSON leaves `overlapToleranceMs` null; the slice says 3 s. [3000 ms continuous overlap, no tolerance; the brief example 2000 ms was not used]
- **OQ-4** Should the stagger gate the burn, or can three burners finish a shrouded or un-staggered Pharaoh? [the burn only opens while staggered, the Pharaoh is struck-shrouded until 4 x N mummies fall; both are pacing gates]
- **OQ-5** The Pharaoh swing (20, 1500 ms tell, ~7.5 s) is not in the source ("the danger is the mummies, not the Pharaoh's hit"). [implemented as a slow boss hit so the strikers take real damage]
- **OQ-6** Fire/normal for the Pharaoh's HP and R1/R2 shape: the source only gives the modifiers. [implemented as in §3, §5]
- **OQ-7** Should a lit flame be public (who carries fire)? [yes, a flame is visible; item ids and unlit contents stay private]
- **O-1 (open, r1)** At N=8 a mummy interrupts a burn hold in only ~2.5% of ordinary-play runs (1/40): five extras kill every sent mummy inside its 1500 ms. N=3: 95%, N=4: ~48%, N=5: ~25%. Options: more sends per stagger at N>=7, sent mummies preferring the nearest burner, or accept that a big party buys safety with bodies. [implemented: the ruled formula; the pacing test asserts the >=25% interrupted share for N=3,4,5 only]
- **OQ-8** Mummy Sanity damage / Fear save from the roster text. [not implemented, needs the shared Sanity-save lane]

## 12. Acceptance (what the tests prove)

3-seat, 5-seat and 8-seat winning runs through R1, R2 and R3 with ordinary play; a torch burning out mid-overlap, relight, then win; every loss code (ROUND_TIME_UP, PARTY_WIPED, INSUFFICIENT_ROSTER, PHARAOH_RECOVERED_X3); each command's happy path and every error; no overlap banking (a holder drops at 2999 ms, resets to 0); no solo carry (2 holders never win; a 4th is BURN_FULL); 1499/1500 ms lease; suppression boundary; recovery HP set to 50%; fire x2 / normal x0.5 table; privacy differential over two nonces/seeds (swing schedule); chunked vs coarse advance over 50+ seeds with seat expiry and active holds; checkpoint/restore mid-R3 and `restore(cp, realNow)` rebase; host freeze and promotion; allStop twice plus resume; judgeUnsettled; tracking-blip; staggered beats; pacing table (R3 duration, damage per seat, zero-damage runs and interrupted burn holds over PHARAOH_PACING_N runs per party size at 3-4.5 s per hop, 600-1500 ms latency, 70% react: see "Overseer rulings r1" for the before/after tables: median R3 112-118 s, median damage 27-30 per seat); hand mutants (the builder's 24 plus the r1 reviewer's R01-R12 and 19 new r1 mutants N01-N19) each killed by a non-pacing unit test, R05 excepted (equivalent).

## 13. Kit gaps (implemented locally)

- Collective overlap holds (three simultaneous holds, shared clock, reset on any drop) have no kit helper; the overlap is derived from the three holds' `startedAt`, leases and predicates (no extra checkpoint field).
- A "hold shield" predicate for boss-attack target selection (local).
- Tracking-blip targeting (new tells may pick a recently-lost hero) is engine-local, promotion to the kit queued by the overseer.
- Counter-based hidden streams (`mixSeed32` over salt + ordinal) are local.
- Lit-torch state lives on the item (`litUntil`); the kit inventory helper does not know it (the helper changes state only, which is what the engine needs).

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


## Overseer rulings r1 (Wave 14 review pharaoh-r1, all findings fixed)

Engine: `gameplay-dev/minotaur/pharaoh-haunt.js`; tests: `pharaoh-haunt.test.js` (121 tests). Snapshot before the fixes: `snapshots/pharaoh-v1`.

| Finding | Ruling | Fix | Tests |
|---|---|---|---|
| P1-1 torch cliff | Torch must last long enough to walk | `TORCH_BURN_MS` 24000. `opts.torchBurnMs` per-house calibration, clamped 15000..40000 (non-numbers and negatives fall back to 24000, floored), kept in `S.opts` so checkpoint, restore, reset and lobby rebuild keep it; public `haunt.torchBurnMs` and the `finishLight` reply (`litForMs`) report it. Engine header text fixed (it said 15000). | `P1-1 TORCH CALIBRATION`, `P1-1 WALKABLE`, `P1-1 REACHABLE` (full runs at 3.5, 4.0 and 4.5 s per hop, N=3 and 5), and the pacing test walks 3.0, 3.5, 4.0, 4.5 s per hop |
| P2-1 pressure | Combine (b) sends while staggered and (c) wider swing reach, scaled by party size; REFILL_MS 30000 (source lock); PROCESSIONS 4 unless R3 > 180 s | (b) a stagger sends `floor((N-3)/2)+1` mummies at spine (public `boss.sendsLeft`), first at +1000 ms (DESIGN DRAFT, see below), then every 3000 ms, 500 ms first check, then 3500 ms beats, spawn cursor untouched; delayed (not banked) while the roster is unsettled. (c) the swing reaches 2 hops (spine, hall-fork, tribute-door, corner-b), same 1500 ms tell; a swing that finds nobody sends one mummy instead (cap 2 x N alive). Swing delay scaled by 3/N (DESIGN DRAFT). PROCESSIONS stays 4 (R3 median 112-118 s). | `P2-1(b)` x7, `P2-1(c)` x5, `P2-1 swing cadence scales 3/N`, the chunked-vs-coarse property now includes a stagger send, the equivalence-base non-vacuity test, and the new PACING test |
| P2-2 judgeUnsettled | Keep the brute behaviour (defer when the pending expiry could produce INSUFFICIENT_ROSTER); reword §7; N=3 test; clamp displayed recoveries | §7 reworded. Displayed recoveries (`boss.recoveries`, the `pharaoh-recovered` and `failed` log lines) clamp at 3. | `P2-2 judgeUnsettled (N=4)` (judged at once), `(N=3)` deferred + clamp + reconnect gives RECOVERED_X3, `(N=3)` expiry gives INSUFFICIENT_ROSTER (the old test was renamed). Kills R01. |
| P2-3 disconnect dodge | A disconnect keeps an open tell; it resolves at the locked node if the seat is connected again by hitAt, otherwise a miss | `onSeatDisconnect` no longer calls `dropAttacksAimedAt`; `resolveAttack` already requires a connected target. Seat expiry still drops the tell. | three `P2-3` tests (swing, mummy, expiry). Kills R07 (re-adding the drop). |
| P2-4 torch lines | Name the holder only when that seat's public `lit` flips; otherwise log without a holder | `torch-out`: holder + node only for the torch whose expiry flips the flame (last line of that seat in the instant); a spare names nobody, no node (private log keeps the holder). `torch-lit`: lighter named only when the flame flips on. | three `P2-4` tests. Kills N11, N12, N17. |
| P2-5 text | (a)-(d) | (a) §8 revive detail: public as in brute. (b) header 24000. (c) §12 "real damage" now cites the measured table. (d) §6 mummy-holder row rewritten for the sends. | spec only |
| P2-6 test gaps | Tests for R10 and R11; re-check kills do not rest on the pacing test | R10: `P2-6 R10` (downed seat and expired seat, refill still tops up to N). R11: `P2-6 R11` (a seat disconnected through the breather, quota still 4 x N). Every mutant run skips the PACING, FULL LIVE and REACHABLE (bot-based) tests, so each kill below is by a unit test. | see the mutant table |
| P2-7 AFK seat at N=3 | Document only | see "Known limitations" | none |

### DESIGN DRAFT calls made while fixing (not in the rulings, all documented above)

- **First send at +1000 ms**, then every 3000 ms (ruling: "one every 3000 ms"). Measured: with the first send at +3000 ms, 0 of 160 ordinary-play runs had a burn hold interrupted by a mummy, because a burn begun within 1.5 s of the stagger completes before the mummy's tell lands (+3000 spawn, +3500 check, +4500 hit).
- **Swing delay scaled by 3/N.** Measured without it: median damage per seat 22.5 / 16 / 10 at N=4 / 5 / 8, below the ruled floor of 20 (N=5, 8). With it: 27.5 / 28 / 30.
- **Idle-swing send cap, 2 x N mummies alive.** Without a cap an AFK party would face up to ~40 extra mummies in 300 s.
- **N=3 send count stays 1** and was not reduced: the N=3 bot (last burner is the hold-off) wins 35/40 at 3-4.5 s per hop and every run has the burn interrupted at least once (38/40), so no reduction was needed.
- **The idle-swing send discloses the swing beat** (like the tell does). The privacy differential test compares until the first swing tell or send; nothing earlier differs.

### Pacing tables

Bot: the reviewer's ordinary-play bot adapted (`humanRun` in the test file): public view only, 3.0 / 3.5 / 4.0 / 4.5 s per hop (cycling per run), 600-1500 ms latency, a mummy is noticed only after that latency, 70% of last-500-ms sidesteps caught, burners p1-p3, extras either block at spine (even runs) or pack at mouth (odd runs), at N=3 the last burner kills a sent mummy before burning. "Interrupted" = a burn hold cancelled `bearer-damaged` by a mummy. Damage is party total in R3 divided by N.

**Before (reviewer's r1 table, v1 engine, reviewer's bot, 40 runs, 3 s per hop, extras waiting out of reach)**

| N | wins | median R3 | median party damage | zero-damage runs | interrupted burn holds |
|---|---|---|---|---|---|
| 3 | 40/40 | 120.5 s | 0 (0 per seat) | 30/40 | 0 of 120 |
| 4 | 40/40 | 112 s | 60 (15) | 2/40 | 0 of 120 |
| 5 | 40/40 | 112 s | 10 (2) | 16/40 | 0 of 120 |
| 8 | 40/40 | 112.25 s | 20 (2.5) | 10/40 | 0 of 120 |

Same bot, v1 engine at 4.0 / 4.5 s per hop: 0/20 wins at N=3 and N=8 (the torch cliff).

**Before, same new bot on the v1 snapshot (40 runs, walk mix)**: wins 20/19/20/20 of 40 (the 4.0 and 4.5 s runs lose to the torch), median R3 117/118/115/114.5 s, median damage per seat 16.7/40/26/20 (inflated by 300 s timeouts), zero-damage runs 5/1/2/0, interrupted 0/0/0/0.

**After (v2 engine, 40 runs per N, `PHARAOH_PACING_N=40`)**

| N | wins | median R3 (min-max) | median damage per seat | zero-damage runs | runs with an interrupted burn hold | median sent mummies | median swing hits |
|---|---|---|---|---|---|---|---|
| 3 | 35/40 | 112.2 s (104-133) | 30 | 0 | 38/40 | 5 | 3 |
| 4 | 39/40 | 117.8 s (105-152) | 27.5 | 0 | 19/40 | 2 | 5 |
| 5 | 40/40 | 117.8 s (110-201) | 28 | 0 | 10/40 | 4 | 6 |
| 8 | 39/40 | 116.2 s (110-185) | 30 | 0 | **1/40** | 3 | 11 |

At `PHARAOH_PACING_N=8`: N=3 8/8 (23.3 per seat, 8/8 interrupted), N=4 7/8 (30, 3/8), N=5 8/8 (36, 3/8), N=8 7/8 (42.5, 1/8). No run ended with zero damage; the structural shield invariant (a burn hold and an open swing tell never coexist) held on every step.

The test asserts, per N: wins >= 70% (60% at N=3), median R3 90-180 s, no run under 60 s, zero-damage runs <= 10%, median damage per seat >= 20, interrupted runs >= 25% (N=3, 4, 5), shield violations 0. **N=8 interrupted share is NOT asserted: the ruled >= 25% is not met (1/40, see O-1).**

### Mutants (run on in-memory copies of the engine; bot-based tests skipped)

R01-R12 (r1 reviewer): all killed except **R05** (holdPriority inverted), which is equivalent: one hold per seat, and the invalidation order has no observable effect. R07 is run as "restore the old drop on disconnect". New: N01 one send whatever N, N02 first send at +3000, N03 send at hall, N04 first check 2000, N05 reach 1 hop, N06 idle swing sends nothing, N07 no live cap, N08 sends ignore an unsettled roster, N09 constant instead of the calibration, N10 no top clamp, N11 torch-out always names the holder, N12 torch-lit always names the lighter, N13 recoveries unclamped, N14 swing not scaled, N15 sends never run out, N16 boss tell resolves at 1 hop, N17 spare torch-out keeps the node, N18 delayed send consumed, N19 no bottom clamp: **all killed** by unit tests (log: `_scratch/pharaoh-fix/mutants-run1.log`).

### Known limitations (P2-7, documented only)

A connected seat that is tracking-lost forever (AFK) at N=3 leaves no way to burn (it needs three able seats) and nothing ends the run before ROUND_TIME_UP at 300 s. Not a softlock (the backstop holds) and it is the shared anti-cheat design. Candidate later fix: a public "a burner is missing" notice, or an earlier INSUFFICIENT_ROSTER-style check on able seats lost for > 60 s.
