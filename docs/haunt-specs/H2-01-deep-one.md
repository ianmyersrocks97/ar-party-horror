# H2-01 Deep One Elder "What the light reads" · SPEC (Wave 15) · slug `deep-one`

**Status:** engine built (`gameplay-dev/minotaur/deep-one-haunt.js`), pacing measured with bots (section 8); not playtested on phones; includes the fixes for engine reviews r1 (section 14) and r2 (engine v3, section 16). The first spec draft is kept beside it as `.v1.md`. **Tags:** SOURCE (cited line), LOCKED (owner), RULING (overseer, WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without a SOURCE / LOCKED / RULING tag is DESIGN DRAFT, including flow steps in sections 3-6; reasons are inline or in section 9.

**Scenario id** `H2-01.deep-one-name` (DESIGN DRAFT: no slice exists). **Definition** `campaign.tribute-is-due.draft` (DESIGN DRAFT: sibling H2-02 uses it).

**Evidence:** ROSTER.md row H2-01 and section 3; L02:291 (Deep One elder is an H2 alternate), L02:292 (ritual, name card, reset), L02:293 (stun does not advance the ritual), L02:297 (roles), L02:298 (solo); `sol-next-haunt-source-selection.json` H2-01 (5 s lit circle / true name at mirror, wrong name = tier, break resets, providers missing).

**What the source does not give:** any Deep One behaviour, attack, round flow, timer or name data. L02:292 and 295-296 describe the Shoggoth; only the shared ritual is reused.

**Core loop:** one player reads the name by light, a different player says it. Read three glyphs off a surfacing elder, relay them out loud, then hold light, circle and mirror together.

## 1. Fiction (flavor only)

Something old and wet keeps surfacing in the dark parts of the house. Its name is written on its scales and only a steady light shows it. The one who reads is not the one who may say it. Fictional modern horror skin only (L02:291); no real belief is a monster.

## 2. Roles, private info, nodes

| Role | What they do | Tag |
|---|---|---|
| Light-holder | holds light on the surfaced elder; moving too fast (gyro) breaks it | SOURCE DRAFT L02:297 |
| Speaker | at the mirror, taps a name card and holds 5 s | SOURCE L02:292, 297 (Caller) |
| Circle holders | hands in view at the circle, 5 s ritual hold | SOURCE L02:292, 297 |
| Reader | first hero to finish a reading; only they finish later readings and see glyphs; the role lapses (20000 ms, from 3 seats) | DESIGN DRAFT: makes the light/speaker split an information split |

- Anyone without a hold fights husks and revives. The source Watcher / Husk Decoy is not built (O-6).
- **Nodes:** circle `hall`, mirror `spine` (DESIGN DRAFT: sibling slice anchors). Elder pools, in public rotation: `mouth` → `corner-b` → `tribute-door` (DESIGN DRAFT: all one hop from the mirror, so one solo body can light and speak). Husks spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **Private:** the true name, and the glyphs read so far (Reader's `you` only).
- **Public:** 8 name cards once naming opens, who is Reader, reading count, pool, tide, tells, tier, holds by player.
- No items. Pickup/drop answer `ITEM_UNAVAILABLE`.

**Name (DESIGN DRAFT):** three glyph slots, two candidate glyphs per slot, one seeded truth per slot. The 8 cards are every 2×2×2 combination, so the cards leak nothing and all three readings are needed. Each glyph is a fictional shape with a short spoken label.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (SOURCE L02:298)

The same player is light-holder and speaker (SOURCE L02:298). DESIGN DRAFT adaptations: readings need no lure; the finale is one combined 5 s hold at `spine` with a card tap (light + circle + mirror, after the L02:320 H4 solo mirror hold precedent); the elder dives 35000 ms (party 22000). The Reader never lapses solo or in a duo.

| Retained seats now (solo is fixed at `begin`) | Reading needs | Finale simultaneous holds | Boss HP (fixed at `begin`) |
|---|---|---|---|
| 1 | light | 1 combined (exempt from the 2-role rule) | 100 LOCKED |
| 2 | light + 1 circle | light (any non-speaker) + mirror (never a seat that has been Reader of this name); the light also counts as the circle | 200 LOCKED |
| 3 | light + at least 1 circle | mirror (not the Reader) + light (any non-speaker) + 1 circle (everybody) | 200 LOCKED |
| 4-8 | light + at least 1 circle | mirror (not the Reader) + light (any non-speaker) + N−3 circle (one seat may be missing) | 200 LOCKED |

**One spare seat from 4 up (DESIGN DRAFT; departs from the source line "all players in the circle", L02:292):** one silent, blinking or hostile seat must not block the finale (WAVE15 rule). **2 and 3 seats still need everybody** because there are three roles (light, speaker, and at 3 a circle that lets the Reader not speak): with a seat fewer there is nobody to fill one. So at 2-3 seats a silent seat does block, and only its expiry (3 → 2) frees the party. Quotas are re-read live, so a party of 3+ that expires down to 2 uses the duo row (never an empty circle quota). The duo merge and quotas are DESIGN DRAFT (two bodies cannot fill three roles). Never converted to solo; retained seats below 2 after expiry = `INSUFFICIENT_ROSTER`. A downed seat is not a quota discount.

## 3. Round flow

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over (RULING).

- **R1 (DESIGN DRAFT: teaches strike and sidestep).** 3 husks. Clear = all dead.
- **R2 (DESIGN DRAFT: teaches the reading).** 2 husks, then 2 more. At +8000 ms the elder surfaces at `mouth` with a practice glyph and stays until one practice reading is done (same lure rule as R3; no Undertow, no Tide, no strikes on the elder). Practice holds give no protection; nothing (Reader, readings) carries into R3. Clear = 4 husks dead and one practice reading done.
- **R3.**
  1. **Surface.** At +8000 ms the elder surfaces at the first pool and stays until read.
  2. **Reading** (`beginLight` at the pool or an adjacent node). 5000 credited ms (SOURCE 5 s, borrowed from the ritual hold). In multiplayer credit accrues only while at least one OTHER hero holds the circle (the circle is the lure). Concurrent light holds are allowed; before a Reader exists, the first to finish becomes Reader. `finishLight` records glyph k for the Reader; the elder dives (the dive timer runs from this moment), then surfaces at the next pool.
  3. **Naming opens** after 3 readings, at the next surfacing.
  4. **Finale.** The elder stays surfaced. Circle quota held, a light hold live on the elder, speaker `beginMirror{attemptId, cardId}` at `spine`. `finishMirror` at 5000 credited ms, everything live at receipt, judges the card (rules below).
- **Wrong card** (SOURCE L02:297 "boss gains a tier"; the limit is DESIGN DRAFT). Public `wrongNames` counter, never reset by a break, stop or resume:
  - 1st: tier +1 (cap 2), that card is struck (public), attempt id advances, elder dives. Name and readings are kept; the Reader still sees the glyphs.
  - That speaker may not speak again while another non-Reader seat exists (`SPEAKER_SPENT`, public `ritual.spentSpeakerId`; kept across breaks), so one seat cannot burn both cards. A duo has one possible speaker and is not locked out.
  - 2nd: **loss `DEEP_ONE_NAME_SPENT`**, at once.
  - Pure guessing therefore wins at most 2 of 8 = **25%** (a break in between draws a new name and lowers it to 23.4%). One honest misread still wins.
- **Broken circle** (SOURCE L02:292 reset): a break of the final hold (rules below). Tier +1, elder dives, new name, struck cards cleared, readings 0, Reader and `ritual.readByIds` cleared (reset to the R2 ritual state, more intense). `wrongNames` is kept. A hold released before the final hold starts costs nothing.
- **Speaker who breaks the rite (DESIGN DRAFT):** if a rite breaks while the speaker's own mirror hold is missing (they let go and did not get back), or with the hold already full (they never tapped finish), that seat is remembered (public `ritual.brokeSpeakerId`, kept across breaks until another speaker does the same). From 4 seats it may not start the mirror again while two other seats could speak (`SPEAKER_SPENT`). "Could speak" = seated, not this seat, not the Reader, not the spent wrong-card seat, not in `readByIds`; connection state is ignored so a blink cannot change it. At 2-3 seats there is no lock-out.
- **Former Reader (DESIGN DRAFT):** `ritual.readByIds` lists every seat that has been Reader of the current name. Such a seat answers `READER_CANNOT_SPEAK` while enough seats that could speak (same definition) exist: **one at 3 seats, two from 4**. With fewer it may speak, so one wrong card, one role change and one idle seat cannot deadlock the party. In a duo the Reader role never moves, so the Reader can never speak.
- **Reader leaves (from 3 seats):** a disconnect keeps the role (a reconnect cannot shed it and let the Reader speak). It passes only when, while they are away, another hero finishes a reading or (all 3 read) has a `beginLight` accepted; that hero sees all read glyphs. Seat expiry clears it. A downed Reader stays Reader until revived or lapsed. **In a duo the role never moves.**
- **Reader lapse (DESIGN DRAFT, 3+ seats):** 20000 ms after a surfacing with no new reading the Reader is cleared (readings kept) and the next to finish becomes Reader; checked again every 20000 ms while the elder stays up. Once all 3 are read, a Reader who holds the light survives the first check only; the second (40000 ms) clears them anyway. When a lapse clears the Reader at naming, a seat already holding the light (not in `readByIds`, first by id) takes over at once, so the glyphs do not leave every screen. Never solo or duo, never during the final hold; the timer stands still while the roster is unsettled. A checkpoint with no timer gets a fresh 20000 ms at restore.
- Safety stop / host loss: no penalty; final-hold credit and grace are cleared.

### Final hold (the rite) · DESIGN DRAFT unless tagged

Steps `idle` → `mirror`. Accepted `beginMirror` starts step `mirror`; until then nothing here costs anything. Credit (`rite.creditMs`, target 5000 ms, SOURCE 5 s) accrues only while every required hold is live, the elder/boss is not suppressed and no seat is unsettled. Light and circle caps do not run during step `mirror`.

- **Grace (answers shoggoth-r2 P2-4).** A required hold, the speaker's included, ended by `hands-out-of-view`, `tracking-lost`, `lease-expired` or `disconnected` does not break at once. Credit is kept and pauses, `rite.graceUntil = now + 5000 ms`. A **lifted finger** (`cancel`) is graced the same way. The seat re-begins after its 3000 ms cooldown with the same `attemptId` (the speaker also with the same `cardId`, else `INVALID_COMMAND`). Further graced drops while the window is open share it (two phones lapsing together cost one grace; the window never moves). All required holds live again before `graceUntil`: credit continues. Otherwise break at `graceUntil`. **One grace per attempt**; a graced drop after the window closed breaks at once. It cannot be farmed: credit is paused throughout and the 3000 ms cooldown is still paid. The speaker is immune only while their mirror hold is live. `graceUntil` is a kit timer edge, is checkpointed, and slides while the roster is unsettled.
- **Immediate break (no grace):** `move`, down, the mirror cap, a Tide douse of a required hold (in solo, a flood of `spine`).
- **No-penalty end** (attempt id advances, credit 0, no cooldown, no break): suppression, ALL-STOP, host loss.
- The tapped card is public while it is being spoken (`ritual.spokenCardId`, null otherwise) so the party can catch a slip (ALL-STOP ends the attempt free). It is the speaker's tap only, nothing derived from the true name.
- A short `finishMirror` answers `HOLD_TOO_SHORT` and changes nothing.

### Solo finale, exact

One player, one channel, so it fits the kit's one-channel-per-actor rule with no exemption.

| Item | Value |
|---|---|
| Preconditions | R3, 3 readings done, elder surfaced, `spine` not flooded, not suppressed |
| Start | `beginMirror{attemptId, cardId}` at `spine` → `{channelId, durationMs:5000}` |
| Keep alive | `holdAck{channelId}` every 500 ms (lease 1500 ms) |
| Finish | `finishMirror{attemptId, channelId}` with 5000 credited ms → `{completed}` or `{wrongName:true}` |
| Cap | 13000 ms per mirror hold |
| `beginMirror` errors | `PLAYER_DOWNED`, `WRONG_PHASE`, `STALE_ATTEMPT`, `WRONG_NODE`, `NODE_FLOODED`, `INVALID_COMMAND` (unknown or struck card), `RITUAL_BLOCKED`, `HOLD_COOLDOWN`, `ALREADY_CHANNELLING` |
| `finishMirror` errors | `PLAYER_DOWNED`, `WRONG_PHASE`, `STALE_ATTEMPT`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `HOLD_TOO_SHORT`, `RITUAL_BLOCKED`, `ROSTER_UNSETTLED` |
| Reset rule | the Final hold rules above: a lifted finger, stillness, tracking or lease drop uses the one 5000 ms grace (re-begin after 3000 ms, same card, credit kept); move or a flood of `spine` breaks at once |

`beginCircle` in solo R3 answers `RITUAL_BLOCKED`; no circle is needed. A solo down is `PARTY_WIPED`.

### Tier (cap 2, DESIGN DRAFT)

| Tier | Undertow every (party / solo) | Live husk cap |
|---|---|---|
| 0 | 22000 / 30000 ms | N |
| 1 | 20000 / 25000 ms | 2N |
| 2 | 18000 / 20000 ms | 3N |

N = party at start. On a tier gain one husk per player spawns at once (SOURCE DRAFT L02:292 "one extra shadow per player"). Husks refill to the cap every 30000 ms, no catch-up (DESIGN DRAFT: shared R3 cadence).

### No dead state (solo and duo walk; 3-8 follow the duo rows)

| State | Legal move | Way out if nobody acts |
|---|---|---|
| LOBBY, PREP | `begin` / `start`, `move` | no clock, no dead end |
| R1, R2 | `move`, `strike`, this round's holds | `ROUND_TIME_UP` 300000 ms |
| Breathers | `move`, `skipBreather` | next round after 45000 ms |
| R3 live | `move`, `strike`, holds | `ROUND_TIME_UP` (360000 ms, never gated) |
| Solo, hero down | none | `PARTY_WIPED` at once |
| Duo, one down | the other revives (at most one hop) | `ROUND_TIME_UP` (360000 ms, never gated) or R1/R2 limit |
| Duo, both down | none | `PARTY_WIPED` at once |
| Duo, one disconnected or tracking lost | the other moves and fights | reconnect, expiry (`INSUFFICIENT_ROSTER`) or the round clock |
| Solo disconnected | reconnect | host expiry batch empties the roster: session cleanup, no seat left to strand |
| STOPPED / host lost | host `resume` / reconnect or promotion | frozen by design |

## 4. Pressure and combat

**Boss attack: Undertow** (DESIGN DRAFT shape; damage 20 LOCKED). From +7000 ms of R3; R3 only. Public 1500 ms tell naming one **node**: the node of a picked hero (rotate; the same hero is not picked twice running when another is eligible; never a seat in the final mirror hold). Everyone at that node at impact takes 20. Leave the node, or sidestep in the last 500 ms. A holder cannot sidestep while holding: take the hit (the hold survives) or release (3000 ms re-begin cooldown). Solo uses the slower interval in the tier table (every tell aims at the only hero).

**Room pressure: the Tide** (DESIGN DRAFT: a timing puzzle no sibling has). R3 only. From +15000 ms, every 20000 ms, alternating `hall` then `spine`: 6000 ms public warning, then flooded 6000 ms. Light and circle holds at a flooded node end (`doused`, 3000 ms cooldown) and cannot begin there. No damage; movement unchanged (LOCKED no speed change). A douse during the final hold is a break; the warning is the fair notice. The schedule is fixed and public: views carry `tide.nextWarningInMs` and `tide.nextNodeId` so a party can time the 5 s finale.

**Holds.** Lease 1500 ms (kit). Positive HP damage does not cancel a light or circle hold (RULING). The speaker's final mirror hold is the only committed channel: immune, never targeted, capped at 13000 ms (covers one grace). Circle and light holds cap at 20000 ms, then end. Every hold its holder ended (the Shoggoth `HOLD_COOLDOWN_REASONS` plus `disconnected` and `doused`) starts a 3000 ms re-begin cooldown for that actor (RULING); holds ended by the game do not. Stillness: two `reportMotion{isStill:false}` samples at most 500 ms apart, both after the hold began, cancel it (light flicker SOURCE DRAFT L02:297; hands-in-view approximation DESIGN DRAFT).

**Husks** (swarm 20 HP / 10 damage LOCKED): shared movement and tell rules; first attack at spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 ms (RULING stagger). A hero whose tracking drops is still targeted at the last known node until immune at 2500 ms (RULING).

**Strikes and stun.** The elder is strikable only while surfaced, range 1 hop. 20 sword / 10 punch, 1000 ms cooldown (LOCKED). 50 damage in 5000 ms (LOCKED) = 12000 ms suppression (RULING). **In a party (start of 2+) those hits must come from at least two different seats** (DESIGN DRAFT, Kraken's two-striker rule: one seat cannot walk the party into the 3rd-recovery loss); solo one seat is enough. Undertow and Tide are **delayed, not skipped** (an open tell or flood warning is dropped and restarts in full at recovery; later beats slide),  husks frozen, no reading or finale credit, `beginMirror` refused, a live final hold ends with no penalty and no cooldown. Recovery SETS HP to 50% of max; the 3rd recovery loses (RULING). HP floors at 1; never a kill win. The stun is for walking into place and talking (L02:293 "buys the Caller time").

**Revive** 3000 ms, 50 HP, 0 Sanity (LOCKED). Several heroes may revive one target side by side; the first to finish wins and the rest are dropped with no error (DESIGN DRAFT: nobody can squat the revive; overrides the shared text's "no other revive on that target"). Sanity has no further effect here (DESIGN DRAFT: damage is the threat).

**Unsettled roster** (a seat past grace, not expired): reading and finale credit, dive timer, Tide schedule and grace window pause; objective commands answer `ROSTER_UNSETTLED`; no tier or break (RULING). Of the scenario losses only X3 may resolve, through `judgeUnsettled`, when no roster loss is pending; `ROUND_TIME_UP` is never gated. Movement stays legal and the host expiry batch ends the unsettled state.

## 5. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `DEEP_ONE_BANISHED` | `finishMirror` accepted with the true card | last |
| `ROUND_TIME_UP` | 300000 ms in R1 or R2; 360000 ms in R3 (DESIGN DRAFT: room for one full reset) | 1 |
| `PARTY_WIPED` | zero living seats in a non-empty roster | 2 |
| `INSUFFICIENT_ROSTER` | retained seats below 2 (multiplayer), after expiry | 3 |
| `DEEP_ONE_NAME_SPENT` | 2nd wrong card (`finishMirror`) | 4 |
| `DEEP_ONE_RECOVERED_X3` | 3rd recovery | 5 |

## 6. Commands

All carry `commandId` + `stopGeneration`; envelope errors come from the kit. Error order: `PLAYER_DOWNED`, then phase, attempt, node, state.

| Command | Phase | Effect | Errors |
|---|---|---|---|
| `begin` (host) | LOBBY | declares mode | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` / `skipBreather` / `resume` (host) | kit | | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED |
| `allStop`, `trackingState`, `holdAck`, `cancel` | any | kit | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `move{toNodeId}` | PREP..R3 | one edge; cancels hold/revive | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem` / `dropItem` | kit | no items | ITEM_UNAVAILABLE |
| `strike{targetId, weapon?}` | R1-R3 | husk or `deep-one` | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, NOT_SURFACED, DEEP_ONE_SUPPRESSED |
| `sidestep` | R1-R3 | evades | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}` / `cancelRevive` | R1-R3 | 3 s | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_CHANNELLING, NO_ACTIVE_REVIVE |
| `beginCircle` | R2, R3 | at `hall` | WRONG_NODE, NODE_FLOODED, HOLD_COOLDOWN, ALREADY_CHANNELLING |
| `beginLight{attemptId}` | R2, R3 | pool or adjacent, elder surfaced. Solo finale uses `beginMirror` only | STALE_ATTEMPT, NOT_SURFACED, WRONG_NODE, NODE_FLOODED, HOLD_COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishLight{attemptId, channelId}` | R2, R3 | records a reading (the finale light hold has no finish) | STALE_ATTEMPT, STALE_CHANNEL, HOLD_TOO_SHORT, NOT_READER, RITUAL_BLOCKED, ROSTER_UNSETTLED |
| `beginMirror{attemptId, cardId}` | R3 | at `spine` | STALE_ATTEMPT, WRONG_NODE, NODE_FLOODED (solo only), INVALID_COMMAND (unknown or struck card), RITUAL_BLOCKED (elder not surfaced, naming closed, circle or light missing, suppressed), READER_CANNOT_SPEAK (the Reader; or a former Reader, see section 3), SPEAKER_SPENT (spent wrong-card seat; or, from 4 seats, the seat that let go and broke the rite), HOLD_COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishMirror{attemptId, channelId}` | R3 | `{completed}` or `{wrongName:true}` (2nd one ends the run) | STALE_ATTEMPT, NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, RITUAL_BLOCKED, ROSTER_UNSETTLED |
| `reportMotion{isStill}` | telemetry | freshness by engine time at arrival | INVALID_COMMAND |

Replay key `[pid, commandId]`. A delayed command carries an old `attemptId` and never breaks or penalises a newer attempt.

## 7. Privacy

The true name and glyphs exist only in the Reader's `you`, the Director snapshot, private log and checkpoint. `finishMirror` answers only right or wrong; the public view then shows the struck card and `wrongNames`. Runs with different nonces and identical public history are byte-identical to every other viewer until a card result is public. Cards are shown in a fixed public order, never derived from the truth. HP, Sanity, hold ids and motion are self-view only.

## 8. Pacing and reachability (targets, then measured)

- Party floor: 8 s + four 5 s holds (3 readings + finale) + three 22 s dives = **94 s**; ordinary play expected 100-160 s (target 90-180).
- Solo floor: 8 + 4×5 + 3×35 = **133 s**; expected 133-190 s (target 90-180 median). Same Undertow, no partner to revive.
- Duo path: partner lures at `hall`, Reader reads three times; partner walks `hall` → `hall-fork` → `spine`; Reader lights, partner speaks. No step needs a third body.
- Solo path: work from `spine` (in range of all pools), step out for the tide on `spine` and light from the pool itself, re-hold.
- The engine must prove both with full-run bots and show finale HP damage above zero.

Measured (engine v3, 100 seeds per cell; won / median R3 s of winners / mean HP damage). Gate: ordinary ≥ 90%, medians 90-180 s. Sloppy is reported, not tuned for.

Builder bots:

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 1 | 100% / 133.5 / 11 | 96% / 133.5 / 46 | 70% / 134.5 / 77 |
| 2 | 100% / 99 / 27 | 98% / 104.5 / 50 | 87% / 116.5 / 118 |
| 3 | 100% / 112.5 / 15 | 99% / 112.5 / 62 | 75% / 120 / 202 |
| 4 | 100% / 112.5 / 17 | 97% / 112.5 / 71 | 66% / 152.5 / 297 |
| 5 | 100% / 112.5 / 29 | 96% / 112.5 / 97 | 74% / 140 / 323 |
| 6 | 100% / 112.5 / 39 | 97% / 112.5 / 108 | 71% / 232.5 / 407 |
| 7 | 100% / 112.5 / 44 | 99% / 112.5 / 129 | 76% / 156 / 462 |
| 8 | 100% / 112.5 / 47 | 98% / 112.5 / 138 | 64% / 153.5 / 559 |

Reviewer r1 bots (harsher; wary of a spent speaker):

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 1 | 100% / 133.5 / 9 | 99% / 134.25 / 40 | 86% / 147.5 / 66 |
| 2 | 100% / 104.25 / 42 | 98% / 107.25 / 58 | 81% / 134.75 / 128 |
| 3 | 100% / 112.75 / 32 | 96% / 114 / 64 | 75% / 134 / 175 |
| 4 | 100% / 112.75 / 29 | 99% / 113.5 / 88 | 88% / 134.5 / 185 |
| 5 | 100% / 112.75 / 30 | 95% / 113.75 / 102 | 85% / 134.25 / 285 |
| 6 | 100% / 112.75 / 38 | 100% / 113.75 / 134 | 81% / 120.75 / 393 |
| 7 | 100% / 112.75 / 35 | 96% / 114 / 199 | 65% / 136.75 / 617 |
| 8 | 100% / 112.75 / 42 | 96% / 114 / 274 | 75% / 135.75 / 666 |

Reviewer r2 bots (delayed views, late taps, four slip kinds; "half" is sloppy play that notices half of the flood warnings):

| Seats | careful | ordinary | half | sloppy |
|---|---|---|---|---|
| 1 | 100% / 136.75 / 6 | 94% / 142.25 / 57 | 62% / 148.5 / 81 | 50% / 150.25 / 83 |
| 2 | 100% / 101 / 52 | 96% / 108.75 / 91 | 62% / 142.75 / 191 | 49% / 147.25 / 200 |
| 3 | 100% / 113 / 35 | 96% / 115 / 81 | 51% / 153.75 / 254 | 18% / 140.5 / 345 |
| 4 | 100% / 112.75 / 34 | 99% / 114.5 / 79 | 63% / 154.25 / 290 | 18% / 176 / 444 |
| 5 | 100% / 113 / 38 | 98% / 115 / 124 | 53% / 154.5 / 421 | 18% / 296.25 / 548 |
| 6 | 100% / 113 / 39 | 100% / 114.75 / 154 | 57% / 154.75 / 540 | 17% / 276.25 / 718 |
| 7 | 100% / 113 / 41 | 97% / 114.5 / 198 | 47% / 155.25 / 695 | 29% / 156.75 / 826 |
| 8 | 100% / 113 / 51 | 98% / 115 / 236 | 37% / 171.75 / 951 | 26% / 157.5 / 1011 |

Readings settled at build time (winnable reading picked):
- `beginCircle` also answers `ROSTER_UNSETTLED`.
- A required hold dropping while the roster is unsettled ends the attempt with no tier and no break.
- Striking `deep-one` outside R3 answers `WRONG_PHASE`.
- A husk bite aimed at a hero who becomes the speaker is dropped; an open Undertow node tell stays.
- R2 practice holds take `attemptId` like R3.
- `finishLight` / `finishMirror` answer `ROSTER_UNSETTLED` before `HOLD_TOO_SHORT`.
- The Tide never douses a party speaker (solo mirror only).

## 9. DESIGN DRAFT register

| Choice | Value | Reason |
|---|---|---|
| Scenario id / definition | above | no slice exists |
| Anchors and pools | hall, spine; mouth/corner-b/tribute-door | pools one hop from the mirror keep solo possible |
| Reader rule; Reader cannot speak | multiplayer | forces the split the source roles imply |
| Name shape | 3 slots × 2 glyphs, 8 cards | a wrong name must be possible and cards must not leak it |
| Readings | 3 | pacing |
| Lure (circle during reading) | 1 other hero | no passive or solo carry |
| Dive | 22000 / 35000 ms | pacing floors; solo longer (a 30000 dive opened naming inside the `spine` flood) |
| First surface / Undertow / Tide | 8000 / 7000 / 15000 ms | staggered openings |
| Tide period, warning, flood | 20000 / 6000 / 6000 ms | 14 s dry window; the warning is longer than the 5 s finale, so a hold started with no warning showing is not flooded |
| Undertow | 1500 ms tell, node area, tier table | dodge by walking, unlike H2-03 |
| Husk stagger | 1500 × (serial mod 3) | RULING requires stagger; value is ours |
| Caps and cooldown | circle/light 20000, mirror 13000, re-begin 3000 | RULING shape; values ours |
| Suppression | 12000 ms | RULING precedent |
| Tier cap | 2 | sibling precedent |
| Wrong-card limit | 2nd wrong card loses | bounds guessing at 25%, forgives one misread |
| Spare circle seat | 1, from 4 seats | one seat cannot block the finale |
| Reader lapse | 20000 ms | an exclusive role needs a cap |
| Stun strikers | 2 seats in a party | one seat cannot lose the game |
| Final-hold grace | 5000 ms, once per attempt | one twitch must not wipe three readings; 3000 cooldown still paid |
| Mirror cap | 13000 ms | 8000 (5 s hold plus slack) plus one grace |
| R3 limit | 360000 ms | one full reset stays winnable |
| Duo light counts as circle | yes | two bodies |

## 10. Open owner questions (default is what gets built)

- **O-1** Do alternates get the Chosen / Curer layer (L02:292, 297)? **Default: no.** It is H2-02's core loop.
- **O-2** Is a name-card choice right for "wrong name = tier"? **Default: yes**, 8 cards from 3 relayed glyphs.
- **O-3** May the stun pause ritual credit, given L02:293 "buys the Caller time"? **Default: yes** (RULING); it buys walking and talking time only.
- **O-4** Should a broken circle wipe the readings (new name)? **Default: yes.**
- **O-5** Duo: may the light-holder count as the circle? **Default: yes.**
- **O-6** Watcher / Husk Decoy and Static Mind lies? **Default: not built** (lies are H2-02's).
- **O-7** Keep Reader-cannot-speak for a party that cannot talk (accessibility)? **Default: keep;** players can point or sign; no phone-to-phone hint.

## 11. Kit gaps (local to the engine)

Overlapping leased holds with paused credit, per-actor re-begin cooldown, hold caps, node flood, private per-viewer glyphs, tracking-blip-safe targeting.

## 12. Tests (add to the shared list below)

- Full winning runs: solo, duo, 3 and 8 seats; a solo and duo win after exactly one wrong card.
- 2nd wrong card = `DEEP_ONE_NAME_SPENT`, also with a break between the two; a script trying every card never wins on the 3rd; replayed `finishMirror` counts once.
- Guess-win rate over 2000 seeds within 25% ± 3.
- Solo finale: every error code in the table; grace used and recovered; second twitch breaks; flood of `spine` breaks; suppression ends it free.
- Grace: each involuntary reason on circle, light and speaker; expiry at 4999/5000; no grace for release, move, down, douse; checkpoint/restore and chunked = coarse mid-grace.
- Party of 3 expiring to 2 can still finish; Reader disconnect, down and expiry at each reading count.
- Disconnect + reconnect inside an open Undertow or husk tell still takes the hit and the 3000 ms cooldown.
- Suppression over a due Undertow / Tide: it fires after recovery, none lost.
- Every loss code reached; bot walk of solo and duo finds no state without a legal command before an outcome.

## 13. Shoggoth reuse and template flaws

- **Reuse** from `shoggoth-haunt.js`: `circleComplete`, `bankCredit`, `unsettledBefore`, `pauseObjectiveTimers`, `newAttempt`, `breakRite` and `riteCheck` (add the grace branch and this haunt's break effects; drop the possession calls), `onHoldCancelled`, `suppressGhost`/`expireSuppression`, `timers`, `retelegraph`, `requireOwnHold`, `startHold`. Do **not** copy `pickChosen`, `beginPossession`, `repossess`, `takeHero`, touch/yield or lies.
- **P2-1 (pick takes the last reviver): does not apply.** No rule here takes a hero or removes their ability to strike, revive or hold.
- **P2-2 (reconnect dodge): fixed.** Add `disconnected` to `HOLD_COOLDOWN_REASONS`. A tell opened while the hero was connected stays on them / their node through a disconnect and lands at impact if the seat is retained, standing and not tracking-immune; reconnect never drops it. This overrides the shared text's "connected" condition. New tells still pick connected heroes only.
- **P2-4 (one twitch wipes progress): fixed** by the Final hold grace.
- **P2-6 (stun skips the attack): fixed.** Undertow and Tide are delayed to recovery, never skipped.

## Shared replacement text for all four engines · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with sections 1-11 above, the sections above win: objective holds are not cancelled by HP damage; light, lamp and circle holds are concurrent, not exclusive; seats are not moved to hall at round start; hold caps, cooldowns and timer pauses apply as stated above.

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

## 14. Changes after engine review r1

| Number or rule | v1 | v2 |
|---|---|---|
| Undertow every, party, tier 0/1/2 (ms) | 11000 / 9000 / 7000 | 22000 / 20000 / 18000 |
| Undertow every, solo, tier 0/1/2 (ms) | 20000 / 16000 / 13000 | 30000 / 25000 / 20000 |
| Solo dive (ms) | 30000 | 35000 |
| Circle holders at 4 / 5 / 6 / 7 / 8 | 2 / 3 / 4 / 5 / 6 | 1 / 2 / 3 / 4 / 5 |
| Reader | exclusive, cleared by disconnect | lapses after 20000 ms; kept through a disconnect |
| Stun in a party | any one seat | two different seats |
| Lifted finger in the final hold | breaks at once | opens the 5000 ms grace |
| Second drop inside an open grace | breaks | shares the window |
| Second wrong-card speaker | same seat allowed | `SPEAKER_SPENT` |
| Revive of one target | one reviver (`ALREADY_REVIVING`) | side by side, first wins |
| View | — | `ritual.spokenCardId`, `ritual.spentSpeakerId` |

Husk count still follows the starting party when it shrinks (review P2-7, left as is).

## 15. Known limits (not fixed)

- 2 and 3 seats need every seat, so a silent or blinking seat blocks the finale there.
- ALL-STOP is free and unlimited: one seat that keeps pressing it blocks every finale (a safety stop must stay free).
- A hostile seat that takes a required hold, or wins the race for the mirror, and lets go still breaks the rite; from 4 seats it costs the party one break at the mirror, then that seat is locked out. A hostile seat that keeps the mirror to the cap and never finishes can do the same once, which ordinary parties feel badly (they are under husk and Tide pressure for the whole cap). After the never-finished rule, 40 seeds against an ordinary party: that griefer leaves 63 / 83 / 75% wins at 4 / 6 / 8 seats (53 / 53 / 48% before it).
- A former Reader may speak when too few other seats could (after a wrong card or a second role change). Closing that brings back a deadlock.
- **A host who blinks every 4 s blocks every finale** at any size: the kit pauses the game each time the host drops. Accepted, like ALL-STOP: a kit or owner decision, no engine change.
- A speaker who holds to full credit but never taps finish still breaks at the 13000 ms cap; the phone needs a clear "tap now" cue.

## 16. Changes after engine review r2

| Number or rule | v2 | v3 |
|---|---|---|
| Speaker who lets go and breaks the rite | may take the mirror again | from 4 seats `SPEAKER_SPENT` while two others could speak |
| Former Reader | may speak | `READER_CANNOT_SPEAK` while enough others could (1 at 3 seats, 2 from 4) |
| Duo Reader | role passes on lapse or absence | never moves |
| Lit Reader at naming | keeps the role for good | cleared at the second check (40000 ms) |
| Lapse at naming with another light held | glyphs on no screen until a new `beginLight` | that holder takes over |
| Older checkpoint without a Reader timer | never lapses | fresh 20000 ms |
| Tide warning (ms) | 3000 | 6000 |
| View | `spentSpeakerId` | also `ritual.brokeSpeakerId` (id or null), `ritual.readByIds` (array of ids) |
