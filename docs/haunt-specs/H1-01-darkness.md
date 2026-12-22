# H1-01 The Darkness "Burn the Darkness" (Runner-form boss that sends waves)

Engine slug: `darkness` (file `gameplay-dev/minotaur/darkness-haunt.js`, scenario id = the slice id `H1-01.burn-the-darkness`, `FIN/extra-haunts.cjs:7,18`). Research spec, Wave 14. Roster row ROSTER.md line 58, rank 6, status PARTIAL.

Citation key: `L02` = `ops/haunt-build/baseline/sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md`; `FIN` = `gameplay-dev/minotaur-scene/sandbox/content`; `ENG` = `gameplay-dev/minotaur`. Uncited = **DESIGN DRAFT** (every such rule says why it exists). Evidence: L02 280-287 (H1 behaviour, roles, solo rule), L02 15-42 (owner locks), L02 161-181 (no solo carry), `FIN/extra-haunts.cjs` 7, 18-19, 24, 43-45, 77-85, 97-100 (the slice), `FIN/burn-haunt.test.cjs` 47 ("multiplayer tags remain tracked without invented loss"), ROSTER §§1, 3, `ENG/haunt-kit.js` header 3-134, KIT-MIGRATION, WAVE14-BRIEF overseer rulings, `brute-haunt.js` as the pattern reference.

## Overseer rulings (round 2, binding; they change §2, §6, §7, §11 and §14 below)

- **R-1 The Watcher has a real job (P1 duo carry).** (a) Shambler attack beats are staggered: each shambler's first check is `spawn + 6000 + 1000 * (1 + (serial - 1) % 5)` and then every 6000 ms, so a shambler tell never shares the Darkness's 6000 ms beat and always lands inside a 5 s hold. (b) In R3 shamblers walk toward the active burner (nearest burner by path, node id, hero id), else the nearest able hero. (c) A live shambler on the burner's node PAUSES burn credit (no reset, nothing lost; the hold's earliest finish slides by the paused time and resumes when the node is clear). The Watcher's job is to strike shamblers off the burner. A shambler tell on the burner is avoidable **for a Watcher already standing with the burner (on the burner's node: every shambler that can tell the burner is then within strike range), or by the burner cancelling** (round-3 rewording: a Watcher one hop away needs a real walk of seconds to step onto the burner's node, so "always avoidable by a Watcher one hop away" over-claimed; the phone shows `watcherHint`, R-10).
- **R-2 Camera-cover dodge (this engine only; shared kit untouched).** A hero whose tracking went lost less than `trackingImmunityDelayMs` (2500 ms) ago is still selected by a NEW tell at their last known node. Roles (burner, Watcher, strike, revive) still need `able`. At 2500 ms the immunity activates and the hero is neither targeted nor hit.
- **R-3 Privacy.** The public burn-reset reason is generic (`interrupted`, never `watcher-lost`, never anything naming tracking). The public log carries no per-hero damage amount (`damage {playerId, source}`); exact HP stays in the self view and the Director log. The public `roles.watcher` flag no longer depends on tracking state.
- **R-4 Untouchable Darkness stays** pending the owner answer (open question O-1).

## Overseer rulings r2 (round 3, binding; they change §1, §2, §6, §7, §9, §11, §14 and §15)

Source of the shape: review `darkness-r2.md` P1-1 (pacing). L02:281/286 says "burn out all 5 anchor nodes (each extinguished once)... hold-tap 5 s DRAFT per node... Watchers (hold off waves)"; the 5 s hold and the wave rate are DRAFT, "extinguished once" is kept. Everything below is **DESIGN DRAFT** with that reason.

- **R-5 Three burn stages.** In R3 each anchor needs `ANCHOR_STAGES = 3` stages, each the existing 5000 ms kit hold (`BURN_MS`). The anchor is still extinguished ONCE: a finished stage is progress (public `stage`/`stages` on the anchor row, public log `anchor-dimmed {nodeId, stage, stages}`, `finishBurn` answers `completed:false`), the third stage is the extinguish (`anchor-burned`, the Darkness meter drops). A stage is a normal hold: a Watcher is needed, a tag or a leave interrupts it, an abandoned hold banks nothing. Stage progress belongs to the anchor, not the hero (any burner may take the next stage); it is in the checkpoint. The R2 rehearsal anchor stays ONE stage (`REHEARSAL_STAGES = 1`: a rehearsal, not a 15 s trial).
- **R-6 The Darkness relights.** When the Darkness steps ONTO an anchor with banked stages that is not extinguished, its stage progress goes back to 0 (public log `anchor-relit {nodeId}`). It never touches an extinguished anchor and shamblers never relight. The Darkness hunts the nearest able hero, so a Watcher (or anyone) standing nearer the Darkness than the burner's anchor is a lure: that is the Watcher's second real job beside striking shamblers. It also closes O-2 (a burner who pre-clears the wave still needs a Watcher AND now needs the lure).
- **R-7 One burn at a time.** At most one burn hold exists in the room across the whole party (`beginBurn` is `ANCHOR_BUSY` while any burn runs, same node or not). A big party can no longer parallelise R3 away.
- **R-8 Solo.** A lone hero has the same three stages, one burn at a time. Solo knob (DESIGN DRAFT, documented): each EXTINGUISHED anchor forgives ONE of the lone hero's tags (log `tag-forgiven`; dimming forgives nothing; the third tag still ends the run; parties never get it, their third tag downs). Reason: a bare 3 stages gave the human-model bot only 10-11/40 solo wins; 2 stages was too short (96 s) and still only 17/40; a slower Darkness changed nothing (the Darkness is already on the lone hero). With forgiveness solo is the hardest mode and still winnable.
- **R-9 Skip missed beats.** When a late tick finds an enemy overdue (a roster-unsettled window, a coarse step), it takes ONE check/step and then returns to its own grid (`nextBeat`: add whole periods until past now); it never re-bases to `now + period`, so the R-1a stagger cannot collapse onto one beat after a late seat expiry. Applies to attack checks, steps and the 30 s refill. In normal play now equals the deadline and nothing changes.
- **R-10 Avoidability wording + phone hint.** The public view carries `haunt.watcherHint` ("stand with the burner, strike what comes, draw the dark away") while a party burn runs (null solo and when nobody burns); it is derived from public burns only and is the same for every viewer.

Pacing (ordinary-play human-model bot, 40 seeded runs per party size, the harness the reviewer used, now a regression test: R3 duration of winning runs, damage = HP lost by the whole party in R3):

| party | r2 R3 median s | r2 wins | r2 dmg median | r3 R3 median s (p10-p90) | r3 wins | r3 dmg median | r3 zero-damage wins |
|---|---|---|---|---|---|---|---|
| solo | 60.3 | 30/40 | 20 | **138.4** (126-169) | 24/40 (60%) | 60 | 2 |
| duo | 59.9 | 39/40 | 20 | **131.7** (120-150) | 38/40 | 40 | 1 |
| trio | 41.8 | 40/40 | 20 | **114.3** (102-132) | 40/40 | 40 | 4 |
| five | 29.5 | 40/40 | 0 | **102.2** (96-108) | 40/40 | 40 | 5 |

Brief target: ~90-180 s party, ~120-240 s solo, real damage taken, solo harder than parties: met at every size.

## 1. Fiction (flavor only, DESIGN DRAFT from L02:280, 284)

The lights in the house are going out one by one. The thing doing it is not slow: it runs, low and fast, and wherever it has been the dead get up and walk toward whoever is still lit. Five old fixtures hold the last of the light. Each one burns out only if someone stays with it three times over, five long seconds each, and a hand that is touched by the dark lets go; if the dark walks over a half-burned fixture it lights again. First sense is sound and cold; the Darkness is seen last, as a shape that moves too fast for the grain.

Respect rule (L02:223): the dead are generic folk-horror; no real religion, rite or living-faith figure is a monster, and "burn" is a lamp-oil joke, not a ritual from a living tradition.

## 2. Roles and secret / private information

No hidden-role layer. Tasks, not seats (L02:286 "simultaneous"):

| Task | Where | Source |
|---|---|---|
| Burner (hold an anchor, 5 s per stage, 3 stages in R3, R-5) | one of the five anchors | L02:286 "Burners for H1-01 (hold-tap 5 s)"; slice; stages DESIGN DRAFT |
| Watcher (keep waves off the burner; lure the Darkness off a half-burned anchor, R-6) | the burner's node or one hop away | L02:286 "Watchers (hold off waves)"; DESIGN DRAFT definition below |
| Hunted | whoever the Darkness is nearest to | L02:287 "the Director is the Darkness" |

Watcher (DESIGN DRAFT, reason: L02 names the role but gives no test for it, and the no-solo-carry rule needs a checkable second role): an able hero other than the burner, with no hold and no revive running, standing on the burner's node or on a node one edge away. Its job (ruling R-1): strike the shamblers that come for the burner, because a shambler on the burner's node pauses the burn and a shambler tell mid-hold interrupts it. The public `roles.watcher` flag is derived from connection, down state, busy state and position only (ruling R-3).

Private information: nothing decisive is secret. Private per viewer: exact HP and Sanity, the viewer's own hold id and lease, tracking state. Server-private: seed, match nonce, replay keys, the private log. There is no hidden schedule: every cadence below is deterministic and public.

## 3. Solo rules (declared before start)

Source: "possible but really difficult, boss HP 100, waves 1/player ... the player must burn out 5 nodes before being tagged 3 times (DRAFT). Game must say 'solo: hard' before the haunt starts" (L02:287, L02:68). Slice `minPlayers` is 1 (`FIN/extra-haunts.cjs:18`).

- `begin` and the lobby snapshot with exactly one seat answer `solo: hard` plus `soloRule: "burn all 5 anchors before the third tag; each anchor you burn out forgives one tag, and losing all your HP also ends the run"`, boss HP 100, before R1. The flag is fixed at `begin` (N = seats at start); a disconnect never changes it, the HP scale, the wave size or the clock.
- Solo has no Watcher requirement: the second role is the **Darkness itself** (L02:287 "the Director is the Darkness"), which hunts the lone burner. DESIGN DRAFT, reason: the no-solo-carry rule is a multiplayer rule (L02:161); the Darkness is the source's own solo counterpart.
- Solo losses: the third un-forgiven tag (R-8) lands on the lone hero -> `DARKNESS_THREE_TAGS` (SOURCE count, DRAFT in source), or HP reaches 0 -> `PARTY_WIPED` (the more common one in bot runs). The declared rule says both.
- Multiplayer (N >= 2): see §7. Retained seats below two after a seat expires -> `INSUFFICIENT_ROSTER`; a multiplayer run never turns into a solo run.

## 4. Suggested host game type

`zombie_lava` (DESIGN DRAFT, reason: solo-legal in `ENG/game-types.js`, matches the dead-walk-toward-you fiction; `hide_and_seek` is already Brute's, so avoid a repeat). Suggestion only; a directly selected scenario ignores it.

## 5. The five anchors (the choice the task asked to justify)

The playable nodes are exactly seven: `hall`, `hall-fork`, `tribute-door`, `spine`, `corner-a`, `corner-b`, `mouth`. Edges: hall-hall-fork, hall-corner-a, hall-fork-tribute-door, hall-fork-spine, tribute-door-spine, spine-corner-b, spine-mouth, corner-a-corner-b.

**Anchors = `hall`, `hall-fork`, `corner-a`, `corner-b`, `tribute-door`** (burn-1 .. burn-5). Left out: `spine` and `mouth`.

1. SOURCE: this is exactly the slice's development binding (`FIN/extra-haunts.cjs:19`, "development choices, not physical measurements"), so the sandbox, its tests and this engine agree. It is not new invention.
2. `mouth` is a leaf (one exit, `spine`): a burner there cannot "evade tag" by moving, so the verb would be dead on that anchor. It is also the Darkness's lair: the Runner spawns there.
3. `spine` is the 4-way hub (every route to `mouth` and the `corner-b` link crosses it). Keeping it anchor-free leaves a transit node where nobody is pinned for 5 s, and it is the node a Watcher uses to stay one hop from several anchors.
4. Every chosen anchor has at least two exits (`hall` 2, `hall-fork` 3, `tribute-door` 2, `corner-a` 2, `corner-b` 2), so a burner always has somewhere to run.
5. The five anchors lie on one simple path `tribute-door - hall-fork - hall - corner-a - corner-b`; the unused `spine` closes the loop. Solo reachability is therefore a timing problem, not a geometry problem (§6 proves the win path).
6. Anchors burn in any order, each extinguished once per round (SOURCE: "each extinguished once", L02:281; in R3 that one extinguish takes three 5 s stages, R-5). A burned anchor stays burned for the rest of the round.

## 6. Flow

Phases: `LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED | STOPPED` via the kit. Breathers 45 s, full heal in place, no attacks. Positions carry over between phases; the kit `homeNode` stays null; nothing teleports (overseer ruling). PREP has no quota; movement is allowed. L02 gives no R1/R2 text: both are **DESIGN DRAFT** on the shipped convention (R1 three small monsters, R2 two waves of two plus the boss).

The Darkness cannot be struck. Its displayed health is the burn meter: `hp = maxHp * (5 - burned) / 5` (maxHp 200 party, 100 solo; integral). It reaches 0 only with the fifth anchor and is a display, never a separate win route. DESIGN DRAFT, reason: L02:282 says the H1-01 win is "the node-burn, not HP depletion" and H1-01 has no fall or stun, so the Striker/suppression/recovery rulings have nothing to attach to (see §14, OQ-1).

### R1 "Lights out" (DESIGN DRAFT)
- Three shamblers (swarm: 20 HP, 10 damage, LOCKED), spawned corner-a, corner-b, spine. 1 s public tell (LOCKED minimum). No Darkness, no anchors yet (a burn command answers `WRONG_PHASE`).
- Clear: all three dead.

### R2 "The first flame" (DESIGN DRAFT)
- Wave 1: two shamblers. Wave 2, immediately after wave 1 is all dead: two more shamblers and the Darkness appears at `mouth` and hunts, with the same hunt/tag rules as R3 (so the verb is learned with real teeth).
- Rehearsal burn: any one of the five anchors must be burned (5 s hold, the full multiplayer Watcher rule applies).
- Clear: all four shamblers dead AND at least one anchor burned this round. No automatic anything. The rehearsal burn does not carry to R3; R3 starts with all five anchors alight.

### R3 "Burn the Darkness" (SOURCE L02:281-287, DRAFT numbers)
- Starts fresh at the heroes' current nodes, 5 anchors alight, 0 tags each, boss at `mouth`, N shamblers (N = party at start, the "1 per player", L02:287). Every 30000 ms refill the live shamblers back up to N (L02:281 "1/player every 30 s"); missed refills never accumulate. Spawn order corner-a, corner-b, spine.
- **The Darkness hunts.** It is the one enemy that is a Runner: it takes one shortest legal hop toward the nearest targetable hero (§11) every 2000 ms (DESIGN DRAFT, reason: "Runner-form" must be faster than a shambler's 4000 ms; only enemies change speed, never players). Distance ties break by node id, then hero id.
- **Shambler beat (ruling R-1a).** The Darkness's checks run on the plain 6000 ms beat. Each shambler's first check is `spawn + 6000 + 1000 * (1 + (serial - 1) % 5)` (7000..11000 ms after its spawn) and then every 6000 ms: the five phases (1000..5000 ms off the Darkness beat) are distinct and none is 0. Constants `SHAMBLER_PHASE_STEP_MS = 1000`, `SHAMBLER_PHASE_SLOTS = 5`. Deterministic and public. Replaces the shared "first check at spawn+6000" for shamblers.
- **Shambler walk (ruling R-1b).** In R3 a shambler's hop (every 4000 ms) goes toward the nearest active burner (path distance, then node id, then hero id); with no burner it goes toward the nearest targetable hero. R1 and R2 use the same nearest-targetable walk. Attack targets stay "nearest targetable hero within 1 hop".
- **Tag.** The Darkness's first attack check is at spawn + 6000 ms and every 6000 ms after (shared default). If an able hero is on its node or one hop away it locks that hero and node, publishes a 1000 ms tell, and then hits for 20 (LOCKED boss hit) only if the hero is still there. A hit is a **tag**: interrupts the target's hold or revive, 20 damage, tag counter +1. One sidestep in the last 500 ms of the tell evades it; so does leaving the node before impact. A burner is busy, so a burner evades by `cancel` (the progress is lost either way) and then `sidestep` or `move`.
- **Burning (R-5, R-6, R-7).** `beginBurn` at an anchor opens a 5000 ms kit hold (ONE stage); `finishBurn` after 5000 ms of heartbeats banks the stage (`completed:false`, public `stage`) and the third stage of an R3 anchor extinguishes it (R2 rehearsal: one stage). Only one burn hold exists in the room at a time (`ANCHOR_BUSY`). The Darkness stepping onto a partly burned anchor resets its stages to 0 (R-6); solo forgives one tag per extinguished anchor (R-8). Abandoning a hold banks nothing. A tag or a shambler hit on the burner interrupts the hold ("a tag interrupts your hold", slice `instructions`). **Pause (ruling R-1c):** while any live shambler stands on the burner's node the hold's credit does not grow: its earliest finish slides by the paused time, `finishBurn` is `HOLD_TOO_SHORT` until 5000 ms of un-paused heartbeats exist, the lease keeps running (the burner still sends `holdAck`), nothing is reset or lost, and the public anchor row shows `paused: true` with `progressMs` frozen.
- **Win:** all five anchors extinguished -> `DARKNESS_BURNED_OUT`.

### Win-path reachability (the brute re-board lesson, checked)
The overseer ruling says a hero in an active objective hold is never the only valid target of an unavoidable boss hit if that would make the objective impossible. Here the hit is avoidable and the objective is possible:
- Darkness tags exist only at attack checks on its fixed 6000 ms beat; the hold is 5000 ms. A hold started within 1000 ms after a Darkness check, from a node that is not within one hop of the Darkness at that check, finishes before the next one. No unavoidable Darkness hit can land inside it.
- Shambler checks sit on their own staggered beats (R-1a), so a shambler within one hop of the burner can always tell inside a hold. That hit is avoidable **for a Watcher already standing with the burner** (every shambler that can tell the burner is then in strike range: the Watcher strikes it during its 1000 ms tell, a one-hit kill, and `enemy-dead` cancels the tell) **or by the burner cancelling**. A Watcher only one hop away must first walk onto the node (seconds on a real floor), so the engine does not promise that case; the phone hint says "stand with the burner" (R-10).
- **Re-begin cooldown (DESIGN DRAFT, `BURN_COOLDOWN_MS = 3000`; reason: the one burn slot (R-7) could be squatted by begin/cancel, and "no free dodges").** A burn ended by its own burner (`cancel`, a move away, a lapsed lease, tracking loss) starts a 3000 ms cooldown for that seat only: `beginBurn` answers `BURN_COOLDOWN`, the self view carries `burnReadyInMs`. A burn ended by anything else (a hit, a lost Watcher, all-stop, a finished stage, a round end) costs nothing. Cleared at every round start; in the checkpoint. A shambler already on the node only pauses the burn until struck.
- Source behaviour is kept: a tag **can** interrupt a hold (slice text), so a burner is a valid target; there is no immunity rule.
- 20 HP means one strike removes a shambler; the Watcher (or the lone hero between holds) clears them. Solo keeps its counterpart: the lone hero strikes the one shambler between burns (N = 1, 30 s refill) and dodges the Darkness.
- The proof is a test: full solo, duo and trio winning runs through the public commands only, with the Darkness tagging at least once on the way (the test leader ignores the first runner tell), plus the carry probe: a Watcher who only walks no longer wins R3 for a non-striking burner (ROUND_TIME_UP), the old rhythm-only solo (never striking) fails, and the pacing regression (R-5..R-8: three stages, relight, one burn at a time) holds R3 at ~100-140 s of ordinary play at every party size.

## 7. Multiplayer tag consequence (DESIGN DRAFT, the open gap in the source)

The source (L02:287) defines only the solo loss; the slice says "Multiplayer tag consequences are unspecified" and its tests say tags "remain tracked without invented loss". This spec defines one, consistent with "downs are revivable, never a quota discount":

- Each hero has a tag counter (public). It resets to 0 at every round start, at round clear and when the hero is revived. It is not shared.
- In multiplayer the **third tag downs that hero** (source of the down: `darkness-tags`). A downed hero is revivable like any other down (3000 ms, 50 HP, 0 Sanity, LOCKED), and the revive resets their tag counter. A tag that also takes their HP to 0 is the same single down.
- Nothing about a down lowers a requirement (**no quota discount**): all five anchors are still required; a burn still needs a free Watcher, so a downed Watcher blocks burning until revived or replaced; the wave size stays N; the roster minimum stays two retained seats; a disconnect does not change any of these.
- The party loses only when no hero is left standing (`PARTY_WIPED`, every seat downed or expired). There is no team tag total and no multiplayer `DARKNESS_THREE_TAGS`.
- Why: it makes the hunt matter to a team (a tagged-out hero is a role lost until a teammate pays 3 s to revive them while the Darkness runs), uses only locked numbers (3 tags from L02:287, revive from L02:28) and does not invent a party-wide counter the source never had.

No solo carry (L02:161, overseer): in multiplayer a burn needs two simultaneous roles. `beginBurn` is refused `NO_WATCHER` without a Watcher, `finishBurn` re-checks the Watcher, and the moment the Watcher is lost (moves out of range, goes down, disconnects, loses tracking, starts a hold or a revive, expires) every burn that depended on it is **reset** (cancelled, nothing banked, public reason `interrupted`: generic, it never names the Watcher or tracking, ruling R-3). It never auto-completes and never pauses silently. A dropped Watcher during a host-pause freeze does not erase a burn whose Watcher is valid again at thaw, because no virtual time passed without it.

## 8. Win and loss codes

| Code | Meaning | Source |
|---|---|---|
| `DARKNESS_BURNED_OUT` | all five anchors burned in R3 | win SOURCE L02:281; code DRAFT |
| `DARKNESS_THREE_TAGS` | solo only: the lone hero is tagged three times in a round | SOURCE L02:287 (3, DRAFT); code DRAFT |
| `PARTY_WIPED` | every seat downed (a solo hero at 0 HP too) | convention |
| `INSUFFICIENT_ROSTER` | multiplayer below two retained seats | shared rules |
| `ROUND_TIME_UP` | 300000 ms per active round (announced, frozen by stop/pause) | shared rules, DESIGN DRAFT backstop |
| `HAUNT_STOPPED`, `HOST_LOST` | host-level codes; the engine never emits them | kit |

Precedence at one instant: round timeout, then `PARTY_WIPED`, `INSUFFICIENT_ROSTER`, `DARKNESS_THREE_TAGS`, then the win. A hit or expiry at the same instant as `finishBurn` beats the finish.

## 9. Player commands

Every command carries `commandId` and `stopGeneration` (kit envelope). Errors below are in check order after the envelope.

| Command | Args | Errors | Effect |
|---|---|---|---|
| `begin` | none | `NOT_HOST`, `WRONG_PHASE`, `INVALID_LAYOUT`, `NOT_ENOUGH_PLAYERS`, `SEATS_NOT_CONNECTED` | host only, lobby only; fixes N and solo |
| `start` | none | `NOT_HOST`, `WRONG_PHASE`, `SEATS_NOT_CONNECTED` | PREP -> R1 |
| `move` | `toNodeId` | `PLAYER_DOWNED`, `NOT_STARTED`, `HAUNT_OVER`, `WRONG_PHASE`, `INVALID_COMMAND`, `UNKNOWN_NODE`, `FORBIDDEN_NODE`, `NOT_ADJACENT` | one edge; interrupts the actor's hold/revive |
| `beginBurn` | none (the anchor is the actor's node; a live shambler on the node pauses the burn, R-1c; `ANCHOR_BUSY` while ANY burn runs, R-7) | `PLAYER_DOWNED`, `WRONG_PHASE`, `ALREADY_CHANNELLING`, `NOT_ABLE`, `NOT_AT_ANCHOR`, `ALREADY_BURNED`, `BURN_COOLDOWN`, `ANCHOR_BUSY`, `NO_WATCHER` | opens a 5000 ms `burn` hold (one stage); returns `channelId` |
| `finishBurn` | `channelId` | `PLAYER_DOWNED`, `WRONG_PHASE`, `INVALID_COMMAND`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `STALE_GENERATION`, `HOLD_TOO_SHORT`, `ROSTER_UNSETTLED`, `HOLD_INTERRUPTED` | banks a stage (`completed:false, stage, stages`); the last stage extinguishes the anchor (`completed:true`); in R3 the fifth anchor ends the haunt |
| `strike` | `targetId` (a shambler id) | `PLAYER_DOWNED`, `INVALID_COMMAND` (any `amount`/`damage`/`hp` field or no target), `WRONG_PHASE`, `ALREADY_CHANNELLING`, `NOT_ABLE`, `COOLDOWN`, `DARKNESS_UNTOUCHABLE`, `NOT_IN_WAVE`, `TARGET_DEAD`, `OUT_OF_RANGE` | server damage 20; 1000 ms cooldown; range 1 hop |
| `sidestep` | none | `PLAYER_DOWNED`, `ALREADY_CHANNELLING`, `NO_CHARGE`, `SIDESTEP_TOO_EARLY` | evades every tell aimed at you landing within 500 ms |
| `holdAck` | `channelId` | `PLAYER_DOWNED`, `INVALID_COMMAND`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `STALE_GENERATION` | the only thing that renews the 1500 ms lease |
| `cancel` | `channelId` | `INVALID_COMMAND`, `STALE_CHANNEL` | drops the hold |
| `revive` / `cancelRevive` | `targetId` / none | `PLAYER_DOWNED`, `WRONG_PHASE`, `NOT_DOWNED`, `NOT_CONNECTED`, `NOT_ABLE`, `WRONG_NODE`, `ALREADY_CHANNELLING`, `NO_ACTIVE_REVIVE` | 3000 ms, +50 HP, 0 Sanity, tags reset; range 1 hop Revives of one target are concurrent: first to finish wins, the others are dropped. |
| `skipBreather`, `begin`, `resume`, `allStop`, `trackingState` | | kit codes | kit |

There are no prompt or answer commands in this haunt, so no attempt/offer ids exist to replay (the sage lesson is vacuously satisfied; `beginBurn` returns the hold id and every confirmation must match it). There are no items: `pickupItem`, `dropItem`, `useItem`, `hitDarkness{amount}` and every other verb answer `UNKNOWN_COMMAND`. Host and phone wiring needs two new verbs (`beginBurn`, `finishBurn`); the shared schema has neither.

## 10. Room nodes used

| Node | Role |
|---|---|
| `hall` | anchor burn-1; wave and hero position |
| `hall-fork` | anchor burn-2 |
| `corner-a` | anchor burn-3; wave spawn |
| `corner-b` | anchor burn-4; wave spawn |
| `tribute-door` | anchor burn-5 |
| `spine` | wave spawn; transit hub, never an anchor |
| `mouth` | the Darkness's lair and spawn; never an anchor |

`kit.validateLayout` runs in `begin`. Never `cellar-mouth`, `stairwell`, `yard`, `sealed`.

## 11. Privacy rules

- Public: roster (id, name, node, connected, down, public tag count, roles), every anchor with its burned flag, banked `stage`/`stages` and live burn progress, the `watcherHint` string (R-10), the Darkness (node, derived HP, public tell, `nextStepInMs` / `nextCheckInMs`: its beats are deterministic and public), enemies, tells, revives, wave countdown, round deadline. Everything is deterministic, so nothing here forecasts a secret.
- Self view only: exact HP, Sanity, tracking state, own hold (id, lease), strike readiness, `burnReadyInMs`. The public log carries no damage amount and no tracking state; the public `watcher` flag and every burn-reset reason are tracking-free (ruling R-3). Honest limit: every attack kind has a fixed public damage (Darkness 20, shambler 10) and every landed hit is public (`attack-resolved outcome hit`), so a patient observer can reconstruct a hero's HP from public hits; the amount is not published, and nothing secret or random is behind it. A burn that resets with no visible cause is a public trace of a Watcher's lost tracking.
- Movement and tracking: enemies walk toward the same set their tells select (connected, living, tracking or lost for under 2500 ms), so a short blip changes nothing public. **Accepted residual:** after 2500 ms a lost hero drops out of both, so the walk can reveal that loss. Walking to untracked heroes instead would make a covered camera a permanent harmless lure, which is worse.
- Never in any snapshot, log, error or director view: seed, match nonce, replay keys, `commandId`. Public logs carry no `channelId`/`itemId`/`commandId`. The private log is Director-only.
- Privacy tests must be non-vacuous: assert the secret is present in the authorised self view and absent from every other view, and compare unauthorised views and logs byte for byte across different seeds and nonces over identical histories.

## 12. Wave 12 lessons and overseer rulings applied

| Item | Applied as |
|---|---|
| 17 bug classes (ENGINE-BRIEF) | each has a named test; the ones that matter most here: lease only by `holdAck`; a burn banks nothing when abandoned; floors; no phantom tag from a dead/stopped Darkness; expiry order independence (watcher validation is computed before any cancel); host-pause freezes the cadence; replay keys by tuple |
| Positions carry over, no teleport, `homeNode` null | yes |
| R3 threshold stun, 12000 ms suppression, recovery SETS 50%, 3 recoveries lose | **not applicable**, no stun or fall exists in the H1-01 source; recorded as OQ-1, the engine has no stun path to misapply |
| Boss 200/100, 20 per hit, strike 20, punch 10, no speed change | boss HP is a derived burn meter; Darkness hit 20; strike 20 (punch 10 needs the weapon table, which this slice does not have); players never change speed |
| No solo carry | the Watcher rule (§7) |
| Solo rule declared before start | `begin` and lobby snapshot |
| Win path reachable solo and duo | §6 proof + full-run tests |
| Prompt/answer ids | none exist |
| Item errors generic | no items; item verbs are `UNKNOWN_COMMAND` for everyone |

## 13. Reuse map

| Need | Reuse |
|---|---|
| Kit skeleton, holds, seats, judgement gate, checkpoint core | `ENG/haunt-kit.js` |
| Tells, shambler stepping, refill, revive, sidestep, tracking immunity, snapshot/checkpoint skeleton | `ENG/brute-haunt.js` |
| Slice, anchor bindings, 5 s, 3 tags | `FIN/extra-haunts.cjs` H1-01 |
| Old uncommitted solo-only draft `darkness-haunt.js` (12 tests) | kept: scenario/definition ids, the five anchors, `BURN_MS`, `TAG_LIMIT`, `WAVE_MS`; rewritten: everything else (it refused multiplayer, had no Watcher, no waves refill, one hero field, no spec) |

## 14. Open owner questions (each with the DESIGN DRAFT default implemented)

| # | Question | Default implemented |
|---|---|---|
| **O-1** (OQ-1) | **OWNER QUESTION, pending.** Can the Darkness be struck and stunned (so the threshold-stun/12000 ms/recovery rulings apply)? Is a Darkness with no hits acceptable against the boss locks (200/100 HP, 20 per hit, stun = 50 in 5 s)? Winnability is unaffected: the burn is the only win (L02:282). | No. HP is the burn meter; `strike` at it answers `DARKNESS_UNTOUCHABLE`. |
| OQ-2 | Multiplayer tag consequence | Third tag downs that hero (revivable, tags reset, no quota discount, §7) |
| OQ-3 | Which five of seven nodes | `hall, hall-fork, corner-a, corner-b, tribute-door` (§5) |
| OQ-4 | R1/R2 content (no source text) | R1 three shamblers; R2 two waves + Darkness + one rehearsal burn |
| OQ-5 | What exactly is a Watcher; do thrown items (L02:286 "2 s stun") exist here | free able hero within 1 hop; no items |
| OQ-6 | Tag counter scope | per hero, per round, reset on revive |
| OQ-7 | "Waves" = refill to N live or N new every 30 s | refill to N live, never accumulating (shared rule) |
| OQ-8 | Runner pace, check cadence | 2000 ms step, 6000 ms checks, 1000 ms tell: phone-test calibration knobs |
| OQ-9 | Game type | `zombie_lava` |

### Open items after round 2 (logged, not fixed)

| # | Item | Why it is open |
|---|---|---|
| O-2 | (round 3: closed in practice by R-5..R-7, the carry probe now costs the burner ~70% more time and several downs; kept for the record.) A burner who ALSO strikes the shamblers between holds can still carry with a Watcher who only walks (carry probe at round 2: 41.8 s of R3 with the Watcher's 0 strikes). The staggered shamblers and the pause make the Watcher necessary only when a shambler is present during a hold; the burner can pre-clear the wave because shambler count and the 30 s refill are SOURCE numbers (L02:281, 287). | Fixing it needs a source-number change (more or faster waves) or a rule that stops pre-clearing. Owner/overseer call; the overseer's reproduced probe (burner never strikes) is fixed. |
| O-3 | A connected Watcher with lost tracking (phone in a pocket) stalls a duo until ROUND_TIME_UP (review P2-11): NO_WATCHER, no down, no roster loss. | Not a softlock (the 300 s backstop fires); a banner or a shorter pressure rule is the owner's call. |
| O-4 | `judgeUnsettled` is provided (it judges the solo three-tag loss and leaves roster losses to the expiry batch), but the solo three-tag loss can never meet an unsettled seat (a tag only grows on a landed hit, a hit needs a connected target, and it is judged in the same step). It is a hook, not a reachable path; the round clock (`ROUND_TIME_UP`) is the independent deadline that is tested while a seat is past grace. | Matches the brute reference; no code change needed. |
| O-5 | The shambler phase slots repeat after five serials, so N >= 6 can have two shamblers on one phase. | Parties of six or more are rare; the refill serial keeps rotating the phases. |

## 15. Test acceptance

Full solo, duo and trio winning runs through public commands; every loss code; every command happy path and error; Watcher loss resets a burn; burn banking impossible; tags (solo loss, multiplayer down, revive reset); privacy non-vacuous; chunked equals coarse advance over 50+ seeds (`DARKNESS_EQUIV_N`) with seat expiry and active holds; checkpoint/restore mid-R3 (mid-stage and mid-relight too) continues identically; a seeded pacing regression for parties 1/2/3/5 (R3 median in band, median damage > 0, solo 50-80% wins); skip-missed-beats after a late seat expiry; `restore(cp, realNow)` rebases; six hand mutants each killed.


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

### Darkness overrides of the shared text (scenario rules take precedence)

- The shared "R1/R2/R3 spawn", "every 4000 ms" and "threshold" paragraphs apply as written except: shamblers' first attack check is `spawn + 6000 + 1000 * (1 + (serial - 1) % 5)` (ruling R-1a) and in R3 they walk toward the active burner (R-1b); a hero whose tracking went lost less than 2500 ms ago is still selected by a new tell (R-2); the Darkness steps every 2000 ms; it cannot be struck, so the threshold, suppression and recovery sentences have nothing to act on; R2 clears on all four dead plus one rehearsal burn; R3 has no kill clear and ends only on the fifth anchor or a loss.
- A hero cannot sidestep while holding or reviving (shared), so a burner evades a tell by `cancel` then `sidestep` or `move`.
- Public logs are projected through the kit; this engine adds no private field to a public line.

## r3 P2s (reviews/darkness-r3.md), closed 20-21 Dec
- P2-1 slot squat: **closed** by the 3 s re-begin cooldown (§6). In the 60 s griefer test the honest burner now banks 3+ stages (was 0).
- P2-2 solo rule text: **closed** (§3).
- P2-3 tracking leak through movement: **narrowed, residual accepted** (§11). Blips under 2500 ms no longer move anything.
- P2-4 beats: **closed** (`nextStepInMs`, `nextCheckInMs`).
- P2-5 hint: **closed** (R-10 string names the lure).
- P2-6 test gaps: **closed**: `tags > 0` and exact-beat `nextBeat` mutants killed, a 300-seed chunk test that completes stages, relights and forgives, and the N04 comment corrected (equivalent mutant: a tag is judged in the step it lands).
- The pacing table above predates the cooldown; the suite's pacing regression (band, damage, solo win rate) still passes with a bot that respects it.
