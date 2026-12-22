# H4-01 La Llorona / Yurei weeping woman · "The Weeping Woman" (Ghost Curse, seance Stage 3) · slug `llorona`

**Status** — Wave 14 worker spec, written BEFORE the engine. New engine, no draft existed. Everything not in the source is DESIGN DRAFT with a one-line reason. Overseer rulings (WAVE14-BRIEF.md) and owner locks stand.

**Evidence** — L02 313-320 (H4 section), ROSTER.md line 67 (§1 locks, §3 blocks), slice `H4-01.seance-banish` in `gameplay-dev/minotaur-scene/sandbox/content/haunt-definitions.json` (roles circle=hall, mirror-caller=spine, durationMs 5000, actions `h4-present-keepsake` / `h4-speak-true-name`, minPlayers 2, "Solo adaptation ... outside this slice"), `haunt-handlers.cjs` 12-20, 42-70, 151-164 (the sandbox rule: stage-3, keepsake, name, circle, then reset to stage-2). Patterns copied: sage-haunt.js (private views, attempt ids, credit hold, timers), demon-haunt.js `speakTrueName` (a tap, the name string is never stored or sent), haunt-kit.js inventory helper. Scenario id is taken from the slice: `H4-01.seance-banish`.

## 1. Fiction (flavor only)

A grieving ghost weeps through the house. She is folklore, so she is treated with respect: she is a sorrow to be laid down, not a villain to be mocked. She never harms the keepsake she wants back. She lies to the living because grief lies (a voice that is not a teammate, a knock where nobody stands, a name nobody here has), and the party must trust each other over her. Nobody wins by killing her. The seance (Stage 1 Contact, Stage 2 Intense, Stage 3 Banish) ends when the circle holds, the keepsake is returned at the mirror, her true name is spoken and the light is held until she bows and fades. No real name of worship or prayer is used anywhere. The "true name" is spoken by the player aloud; the phone only records that the speaker tapped "I said it" (no microphone, no string, no text is stored or sent).

## 2. Setup, roles and private information

- Scenario id `H4-01.seance-banish`, definition `campaign.tribute-is-due.draft`, lobby default game type is a compatible default only. Playable nodes only (the seven kit nodes). Layout validated at `begin` (INVALID_LAYOUT).
- Nodes used: **circle = `hall`**, **mirror = `spine`** (both from the slice), **keepsake staged at `corner-a`** (DESIGN DRAFT: one hop from the circle, two hops from the mirror via `corner-b`, so a carrier must leave the circle area), **ghost at `mouth`** (DESIGN DRAFT: one hop from the mirror, never chases), shadows spawn in repeating `corner-a`, `corner-b`, `spine` order (shared rule).
- Roles are simultaneous and public: **circle holder(s)** (a live circle hold at `hall`) and the **caller** (the player who presented the keepsake; they carry it, say the name and hold the light at `spine`). The caller is never a circle holder.
- **Private information**: only lies. Each hero may receive false private hints in their own `you.lies` (section 6). Nothing about a lie is in any public view, log, error or id. The true name is never stored. There is no other secret.
- Min seats 1, max 8. Host `begin` locks 1-8 seats, all connected. Retained seats fall below the minimum after expiry -> `INSUFFICIENT_ROSTER` (never converted to solo).

### Solo rule (declared at lobby and at `begin`, before the haunt starts)

`soloNotice: "solo: hard"`, `soloHard: true`. One seat has 100 boss HP (vestigial), 100 HP, 100 Sanity. **Solo DESIGN DRAFT (L02:320, "user to lock")**: there is no second player for the circle, so the circle quota is 0 and the caller's own 5000 ms light hold-down at the mirror stands as the circle. That mirror hold is subject to the circle rules (Sanity drain, hands in view). Multiplayer never uses this shortcut: **no solo carry**, every multiplayer win needs the caller AND at least one other seat holding the circle at the same time (2+ simultaneous roles); a dropped role breaks the attempt, it never auto-completes.

| Seats at begin | Circle holders needed | Minimum retained seats |
|---|---|---|
| 1 | 0 (mirror hold is the circle) | 1 |
| 2-8 | every retained seat except the caller (downed seats count: revive them) | 2 |

Retained seat count changes only through expiry batches. A downed seat is never a quota discount.

## 3. Round flow

Phases: LOBBY -> begin -> PREP -> start -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED. Each play round starts at the seat's current node (positions carry over, no logical teleport), 100 HP, 100 Sanity. Breathers 45000 ms or host `skipBreather`, no attacks. Anti-stall backstop 300000 ms per round (`ROUND_TIME_UP`, announced). Time frozen while hostPaused / stopped / roster empty.

- **R1 (Stage 1, Contact)**: 3 shadows spawn at round start. The first shadow death sends ONE tutorial lie to the killer, labelled `tutorial: true` in their private view only (so players learn what a lie looks like). Clear when all 3 are dead and the tutorial lie was sent.
- **R2 (Stage 2, Intense)**: wave one = 2 shadows; when dead, wave two = 2 shadows and ONE real lie beat. Circle holds are available as free practice (no effect on clearing, **no Sanity drain**: the drain is R3 only). Clear when all 4 are dead and the lie beat was sent. Practice state, lies and circle are reset at BREATHER_2.
- **R3 (Stage 3, Banish)**: the keepsake is staged at `corner-a` (it is only in play in R3: `pickupItem` before R3 answers `ITEM_UNAVAILABLE`). N shadows spawn on entry (N = **living seats** at that moment: not down, and connected or still inside the reconnect grace; every R3 count and the grasp gap below use the current N, at least 1). Every 15000 ms (`BEAT_MS`, no catch-up) the shadows refill to `N x (1 + intensity)` and a lie beat sends `1 + intensity` lies to distinct able heroes. Every 3000 ms each hero in the circle loses 1 Sanity (= -20 per minute, SOURCE DRAFT; solo: 3 per tick for the whole verse, carry through light). Her grasp attacks throughout (section 4). The ritual is **five verses** (solo six), each verse being steps 1-6:
  1. `pickupItem keepsake-1` at `corner-a`; the carrier walks to `spine`.
  2. `presentKeepsake{attemptId}` at `spine` (carrier only): step `present`, stage becomes `stage-3`.
  3. `speakTrueName{attemptId}` at `spine` (same player, no string): step `named`.
  4. Every other retained seat holds the circle at `hall` (`beginCircle`, heartbeat `holdAck`).
  5. `beginLight{attemptId}` at `spine` (needs the circle complete): step `light`, a 5000 ms light hold. Credit accrues only while the light hold is live AND the circle is complete AND she is not suppressed.
  6. `finishLight{attemptId, channelId}` with 5000 credited ms, circle complete at receipt: the verse is done; the last verse wins.
  - **Verse done (not the last)**: the keepsake returns to `corner-a` under a new attempt id, the verse number rises and a surge of `min(3N+1, 8)` shadows (+1 solo: 5) rises at once. `beginLight` stays `RITUAL_BLOCKED` while any surge shadow lives. Public log `VERSE_DONE {playerId, verse, of, surge}`.
  - **Re-hold cooldown**: a circle hold its own holder ended (release, cancel, move, lapse, hands out of view, tracking loss, disconnect) counts as part of the circle only from 3000 ms after that end. `beginCircle` still succeeds; until then `circle.complete` is false and `beginLight` is `RITUAL_BLOCKED`. Reconnecting does not skip it. The wait is shown: `you.readyInMs` (the viewer's own seat, 0 when none) and public `circle.readyInMs` (the longest wait among current holders other than the caller), so phone and host can show \"circle forming, 2 s\".
  - **Break** (only from step `light`): the light hold or the circle is lost for any reason (release, move, down, disconnect, tracking loss, lapse, hands out of view, keepsake gone). The attempt id advances, the stage returns to `stage-2`, intensity +1 (cap 2): one extra shadow per player spawns at once, and every later beat sends one more lie. The keepsake returns to `corner-a`; the carrier must fetch it again and present again. Credit is cleared. The party also **drops back one verse** (never below 1).
  - **Abandon** (steps `present` / `named`, no penalty): the caller leaves `spine`, goes down, disconnects, loses tracking, drops the keepsake, or idles 15000 ms. The attempt id advances, the keepsake returns to `corner-a`, no intensity change; the verse is kept.
  - Safety stop / host loss: no attempt penalty. A running `light` step drops back to `named`; credit is cleared and everyone re-holds on resume.

### Win and loss codes

| Code | Trigger |
|---|---|
| WIN `LLORONA_BANISHED` | `finishLight` accepted on the last verse (section 5). Then COMPLETE. Never a kill win at zero HP. |
| LOSS `PARTY_WIPED` | zero living seats in a non-empty roster |
| LOSS `INSUFFICIENT_ROSTER` | retained seats below the minimum after an expiry batch |
| LOSS `LLORONA_RECOVERED_X3` | the ghost recovers from suppression a 3rd time (overseer ruling) |
| LOSS `ROUND_TIME_UP` | 300000 ms without clearing the round |

Order after the round timeout at a tie: PARTY_WIPED, INSUFFICIENT_ROSTER, LLORONA_RECOVERED_X3, then any win.

**Unsettled roster (kit `judgeUnsettled`)**: while a seat is past the 60000 ms grace but the host has not yet expired it, only `LLORONA_RECOVERED_X3` may resolve, and only if a roster loss is not pending: with zero living seats, or (multiplayer) fewer settled seats than the minimum, the verdict is left to the expiry batch, which ranks PARTY_WIPED and INSUFFICIENT_ROSTER above X3. `ROUND_TIME_UP` is never gated.

## 4. Combat, suppression, shadows (shared rules apply; scenario specifics)

- Boss 200 HP party / 100 solo, vestigial (never lethal, never the win). Strike 20 (`weapon:"sword"`, default) or punch 10 (`weapon:"punch"`), range <= 1 hop, 1000 ms per-actor cooldown. The ghost can be struck only in R3.
- Threshold: 50 damage in (now-5000, now] suppresses the ghost for 12000 ms (DESIGN DRAFT, golem/troll/demon/sage precedent). The crossing hit owns the Striker. Suppression ends every lie currently shown (each vanishes only from its own viewer's private view) and skips the beat, the lie beat, the Sanity drain and shadow refills (never banked, no catch-up). Damage while suppressed is rejected. Recovery fires exactly once and SETS boss HP to 50% of max. Third recovery loses. It does not advance the seance.
- Shadows (swarm): 20 HP, 10 damage, move one shortest hop every 4000 ms toward the nearest able hero, first attack check at spawn+6000, every 6000 ms, 1000 ms public tell, one sidestep in the last 500 ms evades. Death or stun cancels attacks. **Target rule (brute re-board lesson, DESIGN DRAFT)**: a hero in an active light hold is never a valid shadow target (the light holds the shadows off), so a hold can never be the only valid target of an unavoidable hit. A **circle holder takes the hit as Sanity damage only (10 Sanity), no HP, no interruption** (the circle protects the body, the grief takes the mind; matches "the main damage is Sanity"). All other heroes take 10 HP, which interrupts their channel as usual. With no valid target the check is skipped.
- **Her grasp** (R3 only, attacker id `llorona` in the ordinary attack tells): first 8000 ms after R3 entry, then one every `floor(55000 / N)` ms (N = living seats when the next one is scheduled), one open at a time, rotating over every living, connected seat that is not tracking-immune (a short tracking blip does not skip it), circle holders and the caller included. 1500 ms public tell, 20 HP. Sidestep (last 500 ms) or leaving the node beats it. A hit is damage only: it never cancels a hold or revive (reaching 0 HP downs the hero, which does). Only the final verse's light hold is immune. Suppression cancels an open grasp and skips the next (`llorona-grasp-skipped`, never banked). A stop/resume re-announces it for the full 1500 ms.
- **Sanity** (R3): every living connected hero who is not holding regains 5 per second (solo: "holding" is the whole verse). At 0 Sanity a circle hold (solo: the mirror light) is cancelled with public reason `sanity-broken`; `beginCircle` answers `SANITY_BROKEN` (solo `beginLight`: `RITUAL_BLOCKED`) until Sanity is above 0.
- Revive 3000 ms, restores 50 HP and 0 Sanity. Zero Sanity never downs a hero.
- Hands in view: no hand tracking exists. DESIGN DRAFT approximation: while a hero is in the circle (circle hold, or the solo mirror hold) two consecutive `reportMotion{isStill:false}` samples <= 500 ms apart cancel that hold (`hands-out-of-view`). Only samples sent at or after the hold starts (`beginCircle`, or the solo `beginLight`) count: a moving sample from before the hold is discarded at the hold start. Missing telemetry is treated as still (the 1500 ms lease already proves the phone is held). The producer is host-forwarded pose-derived stillness; clients never send totals.

## 5. Commands (all carry commandId + stopGeneration; envelope errors come from the kit)

Common error order for actions: `PLAYER_DOWNED` (you are down), phase / node / state errors below. Item errors are generic.

| Command | Phase | Behaviour and errors |
|---|---|---|
| `begin` (host) | LOBBY | `NOT_HOST`, `WRONG_PHASE`, `INVALID_PARTY` (not 1-8 seats), `SEATS_NOT_CONNECTED`, `INVALID_LAYOUT`. Returns soloNotice, quotas, roundLimitMs. |
| `start` (host) | PREP | `NOT_HOST`, `WRONG_PHASE`, `SEATS_NOT_CONNECTED`. |
| `skipBreather` / `allStop` / `resume` / `trackingState` / `holdAck` / `cancel` | | kit behaviour; `holdAck` and `cancel` require `channelId` when a hold exists (`INVALID_COMMAND`). |
| `move{toNodeId}` | PREP..R3 | one legal edge. `INVALID_COMMAND`, `UNKNOWN_NODE`, `FORBIDDEN_NODE`, `NOT_ADJACENT`, `NOT_STARTED`, `HAUNT_OVER`, `WRONG_PHASE`. Cancels the hold and revive. |
| `pickupItem{itemId}` / `dropItem{itemId}` | kit | capacity 1. Any unknown/not-staged/wrong-node/foreign item answers `ITEM_UNAVAILABLE` for BOTH pickup and drop (never reveals who holds what; a drop of an item you do not carry is the same answer). Before R3 every pickup answers `ITEM_UNAVAILABLE` (the keepsake is only in play in R3; it is re-staged at `corner-a` when R3 starts). `ALREADY_CHANNELLING` while busy. |
| `strike{targetId, weapon?}` | R1-R3 | targets `shadow-N` or `llorona` (R3 only). `WRONG_PHASE`, `INVALID_COMMAND`, `NOT_FOUND`, `OUT_OF_RANGE`, `COOLDOWN`, `ALREADY_CHANNELLING`, `LLORONA_SUPPRESSED`, `ALREADY_COMPLETED`. |
| `sidestep` | R1-R3 | `NO_CHARGE`, `TOO_EARLY`, `ALREADY_CHANNELLING`, `WRONG_PHASE`. |
| `revive{targetId}` / `cancelRevive` | R1-R3 | as sage: `NOT_DOWNED`, `NOT_CONNECTED`, `WRONG_NODE`, `ALREADY_CHANNELLING`, `NO_ACTIVE_REVIVE`. Several seats may revive one target side by side: the first to finish wins and the other revives are dropped. |
| `beginCircle` | R2, R3 | at `hall`. `WRONG_PHASE`, `WRONG_NODE`, `NOT_REQUIRED` (solo: the mirror hold is the circle), `SANITY_BROKEN` (R3, your Sanity is 0), `ALREADY_CHANNELLING`. Returns `channelId`. Leased, no elapsed completion. |
| `finishCircle{channelId}` | R2, R3 | releases. `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `INVALID_COMMAND` (no channelId). Releasing while step `light` is a break. |
| `presentKeepsake{attemptId}` | R3 | at `spine`, the carrier of `keepsake-1`, step idle. `WRONG_PHASE`, `INVALID_COMMAND` (attemptId), `STALE_ATTEMPT` (not the current public attempt id, no mutation), `WRONG_NODE`, `RITUAL_BLOCKED` (not carrying, step not idle, already completed). |
| `speakTrueName{attemptId}` | R3 | the caller, at `spine`, step `present`. Same errors; no string accepted or stored. |
| `beginLight{attemptId}` | R3 | the caller, at `spine`, step `named`, circle complete, no surge shadow alive, not busy (solo: Sanity above 0). Returns `channelId` and `durationMs`. Errors as above plus `ALREADY_CHANNELLING`. |
| `finishLight{attemptId, channelId}` | R3 | needs >= 5000 credited ms, circle complete AT RECEIPT, roster settled, caller still carrying at `spine`. Otherwise `RITUAL_BLOCKED` (caller only, never a hint of which part failed), `STALE_ATTEMPT`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`. Success: `LLORONA_BANISHED`. A refused early finish does not cancel the hold. On a non-final verse the success reply is `{completed:false, verseDone:true, verse, of, surge, attemptId, nodeId}` (`attemptId` is the NEW one). |
| `reportMotion{isStill}` | telemetry | `INVALID_COMMAND` unless boolean. Bypasses the replay table. |

Replay: kit tuple `[pid, commandId]`; a replay returns a clone with `replayed:true` and runs nothing. A delayed ritual command always carries an old `attemptId` and gets `STALE_ATTEMPT` with no break and no claim.

## 6. Lies (private reveal, DESIGN DRAFT)

- A lie is a false private hint to ONE viewer: `{id, kind, claimNodeId, claimPlayerId, label, tutorial, remainingMs}` with `kind` in `fake-voice` (a teammate calls from a node they are NOT at: the claimed node is drawn from the playable nodes minus that teammate's real, public node; **solo has no teammate**, so its voice is a stranger, `claimPlayerId: null`, calling from a node other than the viewer's own), `fake-knock` (a knock at a node; it makes no claim about any seat), `false-name` (a nonsense label no seat uses; pool VEK, ZOL, MIV, RUX, PEL, KAV, TOV, NIX). A lie is false when it is issued (a teammate may later walk to the claimed node: the 10 s lie is not re-checked). The public roster always shows where everyone really is, so a lie is checkable and never changes the real win rule (overseer default). Every kind consumes the same number of draws, so the hidden stream never shifts with positions. Lies carry no command, no answer, no penalty.
- Schedule, targets and content come ONLY from seed, matchNonce, round, beat number and the public roster (hidden-schedule rule). Per beat: `1 + intensity` lies to distinct able heroes chosen by a seeded draw over sorted ids; if fewer able heroes exist, fewer lies. Draws use an independent stream per beat and never read a player answer. Ids are `lie-r<round>-b<beat>-<k>` (public counters only).
- Visible for 10000 ms (`LIE_SHOW_MS`) in the target's `you.lies` only. The public log gets one `GHOST_WHISPERS {beat, lies: count}` line per beat (count = the quota `1 + intensity` capped by the PUBLIC roster, i.e. connected and not down seats; it never follows private tracking state, so it can exceed the number of lies actually delivered); who, what and where are never public. Full lie records live in the Director snapshot and the private log only.

## 7. Privacy rules

Public state from an allowlist: roster id/name/node/connected/downed/public roles, ritual stage/step/attempt id/caller id/credit/verse/stages/surge count/intensity/circle count, enemies, tells, suppression, wave. Never public: HP and Sanity of any hero, inventory, lies, lie counts per viewer, replay keys, hold ids of others, raw motion, seeds, nonce. `you` carries only the viewer's own meters, inventory, hold and lies. Kit hold-cancelled public lines carry no ids. Unauthorized views, logs and error payloads are byte-identical across different seeds/nonces over identical public histories until a viewer is the target of a lie. Checkpoints are server-private.

## 8. Kit use and gaps

Uses `createHauntKit` (clock, phases, ALL-STOP, seats, holds, replay, judge gate, checkpoint core), `kit.pickupItem/dropItem/inventoryOf`, `damageWindow`, `retelegraph`, `validateLayout`, `rebuildLobby` + `freshNonce`, `restoreCore(c, defaults, realNow)`. Kit gaps implemented locally: credit-based overlapping hold (same as sage), private-lie store.

## 9. DESIGN DRAFT table (every number or rule not in the source)

| Choice | Value | Why |
|---|---|---|
| MIN_PLAYERS | 1 (solo hard) | L02:320 allows solo; slice says 2 (open question O-1) |
| Solo circle | mirror hold is the circle | L02:320 "user to lock" |
| Circle quota | every retained seat except the caller | slice "other living participants"; shared "downs never a quota discount" |
| Keepsake node / ghost node | `corner-a` / `mouth` | forces a carry route; ghost one hop off the mirror |
| Carry penalty (+50% channel) | NOT applied, light stays 5000 ms | slice durationMs 5000 is the sourced number (O-3) |
| `RITE_IDLE_MS` | 15000 | sage Namer idle precedent |
| Break returns keepsake | to `corner-a` | makes a break cost a re-carry |
| `INTENSITY_CAP` | 2 | sage tier-cap precedent; bounds "one extra shadow per player" |
| Extra shadows per intensity | +N at once, cap `N x (1+intensity)` | L02 "one extra shadow per player" |
| `BEAT_MS` | 15000 | the refill and lie beat must occur during an R3 of minutes (was 30000) |
| `LIGHT_STAGES` / `SOLO_STAGES_EXTRA` | 5 / 1 | pacing: one light was a ~18 s R3 |
| `VERSE_RETURNS_KEEPSAKE` | true | each verse costs a re-carry |
| `SURGE_PER_SEAT` / `SURGE_FLAT` / `SURGE_CAP` / `SOLO_SURGE_EXTRA` | 3 / 1 / 8 / 1 | holders must break off and fight; big parties are not buried |
| `BREAK_BACK_VERSES` | 1 | a break costs progress without restarting the chain |
| `GRASP_TELL_MS` / `GRASP_DAMAGE` | 1500 / 20 | brief ruling: public-tell boss attack that can hit holders |
| `GRASP_SEAT_MS` / `GRASP_FIRST_MS` | 55000 / 8000 | about one grasp per seat per minute; 40-seed bot grid |
| `REGEN_SANITY` / `REGEN_EVERY_MS` | 5 / 1000 | a broken holder can re-hold |
| `SOLO_DRAIN_SANITY` | 3 | solo only held for 5 s per verse, so Sanity was free |
| `DRAIN_EVERY_MS` / `DRAIN_SANITY` | 3000 / 1 | L02 -20 Sanity per minute |
| Circle holder shadow hit | Sanity 10, no HP | brute re-board lesson plus "main damage is Sanity" |
| Lit caller untargetable | yes | same lesson; objective never impossible solo or duo |
| `CIRCLE_BREAK_SAMPLES` / `POSE_GAP_MS` | 2 / 500 | approximates hands-in-view with trusted stillness |
| `LIE_SHOW_MS` | 10000 | readable, bounded |
| `SUPPRESSED_DURATION_MS` | 12000 | shared 12 s suppression |
| `ROUND_LIMIT_MS` | 300000 | shared anti-stall backstop |
| `HOLD_COOLDOWN_MS` | 3000 | a release, sidestep, re-hold cannot be free; matches the other engines, without a new error code |
| R3 N | living seats, not party at start | departures must not leave a full-party surge |
| Third recovery loses | `LLORONA_RECOVERED_X3` | overseer ruling |
| Solo voice lie | stranger voice, no teammate, node != viewer's | a lie must be false with no teammate to name |
| Drain scope | R3 only | spec R3 list; R2 circle is free practice |
| Punch 10 | `weapon:"punch"` | overseer ruling / LOCKS section R |
| Item capacity | 1 | only one carried item exists |

## 10. Open owner questions (default implemented)

- **O-1** The slice says `minPlayers: 2`; L02 allows solo hard. Default: allow solo (`MIN_PLAYERS = 1`), declared "solo: hard". Set it to 2 for an impossible-solo declaration.
- **O-2** Should lies ever carry a real hint (e.g. a true shadow warning mixed in)? Default: lies are only false, the public state is the truth.
- **O-3** Keep the C-13 "+50% channel while carrying the keepsake" rule (light 7500 ms)? Default: no, 5000 ms.
- **O-4** Should a break also cost every circle holder Sanity? Default: no.
- **O-5** Zero Sanity breaks a hold (ruled; section 4).

### Pacing (48 seeds per cell, review bots A / B; wins / R3 median s / median HP lost per hero)

| Policy | Bot | 1 | 2 | 3 | 4 | 6 | 8 |
|---|---|---|---|---|---|---|---|
| ordinary | A | 48/163/20 | 48/116/20 | 48/115/17 | 48/114/18 | 48/113/22 | 48/115/22 |
| ordinary | B | 48/132/20 | 48/100/12 | 48/98/8 | 48/97/15 | 48/96/17 | 48/96/19 |
| careful | A | 48/159/0 | 48/131/20 | 48/137/13 | 48/138/25 | 48/154/30 | 48/199/45 |
| careful | B | 48/118/0 | 48/98/20 | 48/98/13 | 48/97/20 | 48/97/20 | 48/98/20 |
| sloppy | A | 29/206/70 | 47/162/30 | 40/170/47 | 20/266/69 | 13/300/83 | 3/300/80 |
| sloppy | B | 45/160/40 | 48/132/20 | 46/137/22 | 46/172/31 | 30/188/43 | 20/242/78 |

Targets: party 90-180 s, solo 120-240 s. Measured on the finished engine (no surge stagger). Known risks: sloppy parties of 6+ often lose (bot A from 4 seats); a skilled caller can still carry a duo whose partner only holds (201/240, review r4).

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
- During play revive{targetId} requires another connected downed hero ≤1 hop away (several revivers may work on one target; the first to finish wins). As in Demon this is a kit-busy timed revive, outside the hold map, auto-resolving after 3000 uninterrupted ms to 50 HP and 0 Sanity. cancelRevive takes no target. Recheck range and state. No use-speed adjustment. Clamp meters to 0–100. Zero Sanity alone never downs a hero.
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
