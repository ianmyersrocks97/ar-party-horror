# H2-03 Star-spawn "Before the stars come right" · SPEC (Wave 15) · slug `star-spawn`

**Status:** engine built (`gameplay-dev/minotaur/star-spawn-haunt.js`) and revised after reviews r1 and r2 (§14); v3 (v1 and v2 kept beside it). **Tags:** SOURCE (cited line), LOCKED (owner), RULING (overseer, WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without a SOURCE / LOCKED / RULING tag is DESIGN DRAFT, including flow steps in sections 3-6; reasons are inline or in section 9.

**Scenario id** `H2-03.star-spawn-clock` (DESIGN DRAFT: no slice exists). **Definition** `campaign.tribute-is-due.draft` (DESIGN DRAFT: sibling precedent).

**Evidence:** ROSTER.md row H2-03 and section 3; L02:291 (star-spawn is an H2 alternate), L02:292 (ritual, name card, reset), L02:293 (stun does not advance the ritual), L02:297 (roles), L02:298 (solo hard, "H2-03 timer +2 min DRAFT in solo"); `sol-next-haunt-source-selection.json` H2-03 (no base timer in the source).

**What the source does not give:** a base timer, Star-spawn behaviour, attack or round flow. Only the shared ritual and a longer solo timer (itself a source DRAFT).

**Core loop:** keep three star-lamps burning against a countdown; each time all three burn at once, a false name falls away. Speak early and gamble, or hold the sky and be sure.

## 1. Fiction (flavor only)

A vast thing is waking above the house. When the stars come right it is fully here. Three lamps can hold a false sky, and under it the lies about its name burn off. Fictional modern horror skin only (L02:291).

## 2. Roles, private info, nodes

| Role | What they do | Tag |
|---|---|---|
| Light-holder (lamp-lighter) | 4 s still hold at a star-point; lights or refreshes it | role SOURCE L02:297; numbers DESIGN DRAFT |
| Circle holders | hands in view at the circle | SOURCE L02:292, 297 |
| Speaker | at the mirror, taps a name card and holds 5 s | SOURCE L02:292, 297 |
| Guards | anyone free: kills husks before they snuff a lamp | DESIGN DRAFT: a real job |

- Roles are what a player is doing; anyone may switch.
- **Nodes:** circle `hall`, mirror `spine` (DESIGN DRAFT: sibling anchors); star-points `corner-a`, `tribute-door`, `mouth` (DESIGN DRAFT: spread so one walker needs real time). The Star-spawn looms at `spine`. Husks spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **Private:** only the true card and the future strike order. No player has a private hint.
- **Public:** countdown, lamps and burn time, sky state, 5 name cards with struck ones greyed, alignment count, tells, tier.
- No items. Pickup/drop answer `ITEM_UNAVAILABLE`.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (SOURCE L02:298)

The same player is light-holder and speaker (SOURCE). **Solo countdown = party countdown + 120000 ms (SOURCE DRAFT L02:298).** Party countdown 270000 ms (DESIGN DRAFT: source has none; was 210000 before review r1), so solo 390000 ms. DESIGN DRAFT adaptations: lamps burn 90000 ms (party 60000); the sky darkens for 20000 ms (party 25000); the finale is one combined 5 s hold at `spine` with a card tap (L02:320 H4 solo precedent).

| Seats (countdown, burn, HP fixed at `begin`; holds by retained seats now) | Countdown | Lamp burn | Finale holds | Boss HP |
|---|---|---|---|---|
| 1 | 390000 ms | 90000 ms | 1 combined (exempt from the 2-role rule) | 100 LOCKED |
| 2 | 270000 ms | 60000 ms | mirror + 1 circle | 200 LOCKED |
| 3-8 | 270000 ms | 60000 ms | mirror + circle of (other retained seats - 1): 3 seats 1, 4 seats 2, 8 seats 6 | 200 LOCKED |

**The source's "all players' hands in view" (L02:292) is DRAFT, not an owner lock.** RULING (review r1 P1-1): from 3 retained seats the circle may be one seat short, so one idle, absent or badly tracked phone cannot block the team. Duo and solo keep the full rule. Fixed at `begin`; never converted to solo. A downed seat is not a quota discount. Retained seats below 2 after expiry = `INSUFFICIENT_ROSTER`.

## 3. Round flow

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over (RULING).

- **R1 (DESIGN DRAFT).** 3 husks. Clear = all dead.
- **R2 (DESIGN DRAFT: teaches lamps).** All lamps unlit at entry; **the sky is open for the whole of R2** (no dark, no alignment, no strikes). 2 husks, then 2 more that walk to lit lamps. Clear = all 4 dead and each lamp has been lit at least once (latched; it may be out again). No countdown, no name; practice holds give no protection.
- **R3.** The countdown starts at entry, public. Five name cards shown at once, one true (seeded).
  1. **Light** the three star-points (`beginLamp`, 4000 ms). A lamp burns for the table's time; relighting refreshes it. Lamps can be lit only while the sky is **open** (table below).
  2. **Alignment** = the `finishLamp` that takes the burning count from 2 to 3 (a refresh of an already burning lamp is not one). Alignments 1 and 2 each strike a false card (seeded order), put all lamps out and darken the sky for 25000 ms (solo 20000 ms; "dark" below means this time).
  3. **The third alignment** strikes a third card, leaving 2; the lamps stay lit and the sky stays open. Choose:
     - **Gamble:** speak now, 1 in 2.
     - **Hold the sky:** keep all three burning 20000 ms more and the last false card falls.
     From the third alignment on, **any** lamp going out (snuff or burn-out, before or after the hold-out ends) puts all three out and darkens the sky. Relighting all three is a further alignment: it strikes nothing, and restarts the 20000 ms from 0 if 2 or more cards remain. Before the third alignment a lamp going out only goes out. The hold-out clock pauses while the final hold (or its grace) is running, so a card never falls under a speaker's finger.
  4. **Finale.** All three lamps burning (the circle is "lit"), circle quota held, speaker `beginMirror{attemptId, cardId}` at `spine`. `finishMirror` at 5000 credited ms (SOURCE 5 s) judges the card.
- **Wrong card** (SOURCE L02:297 tier): tier +1 (cap 2), that card is struck, lamps out, sky dark, attempt id advances, the speaker sits out the next attempt (3+ seats; the speaker's own failure). Naming reopens when all three burn again (alignment count stays 3). An alignment or hold-out with no false card left in the order strikes nothing.
- **Broken circle** (SOURCE L02:292 reset): a break of the final hold (rules below). Tier +1, lamps out, sky dark, alignment count drops to 2 and only the first two sky strikes stay (later ones, hold-out included, return; DESIGN DRAFT: a visible reset the countdown can absorb). Cards struck by a wrong answer stay struck. A release before the final hold costs nothing.
- Safety stop / host loss: no penalty and nothing earned is taken: hold-out time, alignments and struck cards stay. The final hold ends (credit 0) unless a grace was already running (below). Snuff progress restarts at 0.

### Lamp and sky state at every change

| Moment | Lamps | Sky |
|---|---|---|
| R1, BREATHER_1 | none; `beginLamp` = `WRONG_PHASE` | none |
| R2 entry → R2 clear | unlit at entry | open throughout |
| BREATHER_2 | all out, lamp holds cancelled, R2 flags discarded | none |
| R3 entry | all unlit | dark until +8000 ms, then open |
| Alignment 1 or 2 | all out | dark 25000 ms (solo 20000) |
| Alignment 3 and later | stay lit | open |
| Lamp goes out, count < 3 | that lamp only | unchanged |
| Lamp goes out, count 3 (outside final hold) | all out | dark |
| Wrong card, or break | all out | dark |
| Dark period ends | unlit | **open automatically**; no alignment or command needed |
| Suppression | burn and snuff timers paused | state kept; a dark timer keeps running |
| Final hold (`mirror` step incl. grace) | burn timers paused; husks can still snuff | open |
| ALL-STOP, then resume; host loss | lit lamps stay lit with the same burn left; lamp holds cancelled; snuff progress restarts at 0; hold-out time kept | same state, same dark time left |
| Unsettled roster | burn and snuff paused | dark timer paused |
| COMPLETE / FAILED | frozen | `sky.state` reads `none`; the other numbers are frozen |

The moment the sky darkens, live lamp holds are cancelled by the game (no cooldown).

### Final hold (the rite) · DESIGN DRAFT unless tagged

Steps `idle` → `mirror`. Accepted `beginMirror` starts step `mirror`; until then nothing here costs anything. Credit (`rite.creditMs`, target 5000 ms, SOURCE 5 s) accrues only while the speaker's hold and the circle quota are live, the boss is not suppressed and no seat is unsettled. The circle cap does not run during step `mirror`.

- **Grace (answers shoggoth-r2 P2-4).** The speaker's hold, or a circle hold whose loss leaves the quota short, ended by `hands-out-of-view`, `tracking-lost`, `lease-expired` or `disconnected` does not break at once. Credit is kept and pauses, `rite.graceUntil = now + 5000 ms`. The seat re-begins after its 3000 ms cooldown with the same `attemptId` (the speaker also with the same `cardId`, else `INVALID_COMMAND`); any spare seat may fill the circle instead. Speaker and quota live again before `graceUntil`: credit continues. Otherwise break at `graceUntil`. **One grace per attempt**; a later involuntary drop breaks at once, but drops in the same instant count as one. A circle drop that leaves the quota met costs nothing. A seat going down during a grace breaks only if it is the speaker, or if fewer other connected, standing seats remain than the circle needs; a bystander going down leaves the grace running (RULING r2). The speaker is immune only while their mirror hold is live. `graceUntil` is a kit timer edge, is checkpointed, and slides while the roster is unsettled.
- **Interrupted grace:** a stun, ALL-STOP or host loss during a grace neither ends the attempt nor the debt: `graceUntil` restarts at the full 5000 ms (after the stun ends, for a stun), credit kept. Recovered = no penalty; not recovered = exactly one break.
- **Immediate break (no grace):** the speaker's `cancel`/release or `move` or down or mirror cap; the same (not the mirror cap) from a circle seat when it leaves the quota short; a lamp snuffed by a husk.
- **No-penalty end** (attempt id advances, credit 0, no cooldown, no break), when no grace is running: suppression, ALL-STOP, host loss. Also the speaker's seat expiring, or a would-be break while the roster is unsettled.
- **Blame (RULING r2).** Whoever's own act or lapse broke the circle takes the strike: a circle holder who releases, walks off or drops (grace not recovered, or a second drop) is struck, not the speaker. The speaker is struck only for their own failure (release, move, mirror cap, their own drop, a down that follows it, a wrong card). Nobody is struck for ALL-STOP, host loss (no break at all), a snuffed lamp or a circle holder going down. After an interrupted grace the seat that dropped still owes it. At grace expiry: circle short = the holder who dropped out of it; otherwise the speaker if not back.
- **Sit-out (3+ seats, DESIGN DRAFT shape, RULING r1/r2):** whoever was struck for the last attempt may not speak in the next; a seat that has broken the circle twice stays out for the rest of R3. Both apply only while another connected, standing seat may speak, so somebody is always allowed to. A struck seat may still hold the circle. `beginMirror` answers `SPEAKER_SITS_OUT`; `ritual.sitOutIds` is public. A duo never sits out.
- A short `finishMirror` answers `HOLD_TOO_SHORT` and changes nothing.

### Solo finale, exact

One player, one channel, so it fits the kit's one-channel-per-actor rule with no exemption.

| Item | Value |
|---|---|
| Preconditions | R3, alignment count 3, all three lamps burning, not suppressed |
| Start | `beginMirror{attemptId, cardId}` at `spine` → `{channelId, durationMs:5000}` |
| Keep alive | `holdAck{channelId}` every 500 ms (lease 1500 ms) |
| Finish | `finishMirror{attemptId, channelId}` with 5000 credited ms → `{completed}` or `{wrongName:true}` |
| Cap | 13000 ms per mirror hold |
| `beginMirror` errors | `PLAYER_DOWNED`, `WRONG_PHASE`, `STALE_ATTEMPT`, `WRONG_NODE`, `INVALID_COMMAND` (unknown or struck card), `RITUAL_BLOCKED`, `HOLD_COOLDOWN`, `ALREADY_CHANNELLING`, `ROSTER_UNSETTLED` |
| `finishMirror` errors | `PLAYER_DOWNED`, `WRONG_PHASE`, `INVALID_COMMAND`, `STALE_ATTEMPT`, `ALREADY_COMPLETED`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `STALE_GENERATION`, `HOLD_TOO_SHORT`, `RITUAL_BLOCKED`, `ROSTER_UNSETTLED` |
| Reset rule | the Final hold rules above: stillness, tracking or lease drop uses the one 5000 ms grace (re-begin after 3000 ms, same card, credit kept); release, move or a snuffed lamp breaks at once |

`beginCircle` in solo R3 answers `RITUAL_BLOCKED`; no circle is needed. A solo down is `PARTY_WIPED`.

### Tier (cap 2, DESIGN DRAFT)

| Tier | Dream Weight every | Live husk cap | Snuff time |
|---|---|---|---|
| 0 | 15000 ms | N | 7000 ms |
| 1 | 12000 ms | 2N | 6000 ms |
| 2 | 10000 ms | 3N | 5000 ms |

N = party at start. A tier gain and R3 entry spawn one husk per living (retained, not downed) hero (SOURCE DRAFT L02:292, one husk per player; RULING r2); refills every 30000 ms fill to the cap using min(N, retained seats), no catch-up, and a refill due during a stun arrives at recovery (DESIGN DRAFT). Solo Dream Weight intervals are x2.4: 36000 / 28800 / 24000 ms.

### No dead state (solo and duo walk; 3-8 follow the duo rows)

| State | Legal move | Way out if nobody acts |
|---|---|---|
| LOBBY, PREP | `begin` / `start`, `move` | no clock, no dead end |
| R1, R2 | `move`, `strike`, this round's holds | `ROUND_TIME_UP` 300000 ms |
| Breathers | `move`, `skipBreather` | next round after 45000 ms |
| R3 live | `move`, `strike`, holds | `STARS_CAME_RIGHT` (countdown) |
| Solo, hero down | none | `PARTY_WIPED` at once |
| Duo, one down | the other revives (at most one hop) | `STARS_CAME_RIGHT` (countdown) or R1/R2 limit |
| Duo, both down | none | `PARTY_WIPED` at once |
| Duo, one disconnected or tracking lost | the other moves and fights | reconnect, expiry (`INSUFFICIENT_ROSTER`) or the round clock |
| Solo disconnected | reconnect | host expiry batch empties the roster: session cleanup, no seat left to strand |
| STOPPED / host lost | host `resume` / reconnect or promotion | frozen by design |

## 4. Pressure and combat

**Boss attack: Dream Weight** (DESIGN DRAFT shape; damage 20 LOCKED). From +10000 ms of R3, then on the tier interval (**x2.4 in solo**); R3 only. Public 1500 ms tell that locks onto **heroes**, not places: `ceil(standing/3)` marks, at most 2 (RULING r2; was 3), standing = connected and not down (public facts, so private tracking never leaks). Walking away does not help; sidestep in the last 500 ms. A holder cannot sidestep while holding: take the hit (the hold survives) or release (3000 ms cooldown). Marks rotate: the longest-unmarked first. Never a seat in the final mirror hold.

**Room pressure: the Chorus** (DESIGN DRAFT: the lamps are what you defend). Husks walk to the nearest burning lamp (ties by public order), else the nearest able hero. A husk standing on a burning lamp for the snuff time puts it out; killing it resets that timer. Husks still attack heroes within one hop.

**Holds.** Lease 1500 ms (kit). Positive HP damage does not cancel a lamp or circle hold (RULING). The final mirror hold is the only committed channel: immune, never targeted, capped at 13000 ms (covers one grace). Circle cap 20000 ms. After `cancelRevive` that seat cannot start a revive for 3000 ms (`HOLD_COOLDOWN`). The host's own hold starts the cooldown on a host drop too. Every hold its holder ended (the Shoggoth `HOLD_COOLDOWN_REASONS` plus `disconnected`) starts a 3000 ms re-begin cooldown (RULING); holds ended by the game do not. Several heroes may light the same lamp at once; first to finish wins and the others end without penalty. Stillness: two `reportMotion{isStill:false}` samples at most 500 ms apart, both after the hold began, cancel it (DESIGN DRAFT for hands-in-view; light flicker SOURCE DRAFT L02:297).

**Husks** 20 HP / 10 damage (LOCKED); first attack at spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 ms (RULING stagger). A hero whose tracking drops is still targeted until immune at 2500 ms (RULING).

**Strikes and stun.** Range 1 hop of `spine`, 20 sword / 10 punch, 1000 ms cooldown (LOCKED). In a party (2+ retained seats) one seat counts for at most 40 of the threshold in a window, so a stun needs two strikers (RULING r1: one striker must not lose the haunt alone); solo is unchanged. `starSpawn.suppressionStrikers` shows 1 or 2. 50 damage in 5000 ms (LOCKED) = 12000 ms suppression (RULING): Dream Weight is **delayed, not skipped** (an open tell is dropped and restarts in full at recovery), husks frozen (no snuffing), no lamp, hold-out or finale credit, no alignment, `beginMirror` refused, a live final hold ends with no penalty (or, during a grace, waits: see Final hold). **The countdown does not stop** (L02 OQ-09 records the §2.3 proposal that a stun never pauses a boss timer). Lamp burn does pause (DESIGN DRAFT: the stun protects what you lit). Recovery SETS HP to 50%; the 3rd loses (RULING). HP floors at 1.

**Revive** 3000 ms, 50 HP, 0 Sanity (LOCKED). Sanity has no further effect (DESIGN DRAFT).

**Unsettled roster:** countdown, burn, snuff, sky-dark, hold-out, grace, hold caps and finale credit all pause (movement stays legal; the host expiry batch ends the state). `beginLamp`, `finishLamp`, `beginMirror` and `finishMirror` answer `ROSTER_UNSETTLED`; `beginCircle` is accepted (it changes nothing alone). No tier or break (RULING). The R1/R2 `ROUND_TIME_UP` still fires, and X3 may resolve via `judgeUnsettled` when no roster loss is pending.

## 5. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `STAR_SPAWN_BANISHED` | `finishMirror` accepted with the true card | last |
| `STARS_CAME_RIGHT` | R3 countdown reaches 0 (beats a same-time finish) | 1 |
| `ROUND_TIME_UP` | 300000 ms in R1 or R2 (R3 uses the countdown instead) | 1 |
| `PARTY_WIPED` | zero living seats in a non-empty roster | 2 |
| `INSUFFICIENT_ROSTER` | retained seats below 2 (multiplayer), after expiry | 3 |
| `STAR_SPAWN_RECOVERED_X3` | 3rd recovery | 4 |

## 6. Commands

All carry `commandId` + `stopGeneration`; envelope errors come from the kit. Error order: `PLAYER_DOWNED`, then phase, attempt, node, state.

| Command | Phase | Effect | Errors |
|---|---|---|---|
| `begin` (host) | LOBBY | declares mode and countdown | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` / `skipBreather` / `resume` (host) | kit | | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED |
| `allStop`, `trackingState`, `holdAck`, `cancel` | any | kit | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `move{toNodeId}` | PREP..R3 | one edge; cancels hold/revive | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem` / `dropItem` | kit | no items | ITEM_UNAVAILABLE |
| `strike{targetId, weapon?}` | R1-R3 | husk or `star-spawn` | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, STAR_SPAWN_SUPPRESSED |
| `sidestep` | R1-R3 | evades | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}` / `cancelRevive` | R1-R3 | 3 s; several seats may revive one target, first to finish wins | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, NO_ACTIVE_REVIVE, HOLD_COOLDOWN |
| `beginLamp` | R2, R3 | at a star-point, sky open | WRONG_PHASE, NOT_AT_STAR, SKY_DARK, HOLD_COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishLamp{channelId}` | R2, R3 | lights or refreshes | NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, RITUAL_BLOCKED (suppressed), ROSTER_UNSETTLED |
| `beginCircle{attemptId?}` | R3 | at `hall` | STALE_ATTEMPT (only if sent), RITUAL_BLOCKED (solo), WRONG_NODE, HOLD_COOLDOWN, ALREADY_CHANNELLING |
| `beginMirror{attemptId, cardId}` | R3 | at `spine` | STALE_ATTEMPT, WRONG_NODE, INVALID_COMMAND (unknown or struck card), RITUAL_BLOCKED (under 3 alignments, a lamp out, circle short, suppressed), SPEAKER_SITS_OUT, HOLD_COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishMirror{attemptId, channelId}` | R3 | `{completed}` or `{wrongName:true}` | STALE_ATTEMPT, NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, RITUAL_BLOCKED, ROSTER_UNSETTLED |
| `reportMotion{isStill}` | telemetry | freshness by engine time at arrival | INVALID_COMMAND |

Replay key `[pid, commandId]`. An old `attemptId` never breaks or penalises a newer attempt.

## 7. Privacy

The true card and strike order exist only in the Director snapshot, private log and checkpoint; a strike is disclosed only when it happens. The order is drawn at R3 entry from seed + matchNonce, never from player timing. Cards are shown in a fixed public order. Runs with different nonces and identical public history are byte-identical to every viewer until the first strike. HP, Sanity, hold ids and motion are self-view only.

## 8. Pacing and reachability

- Party floor with 25 s dark skies: about 75 s (gamble), 95 s (sure); ordinary bots measure 101-137 s for parties (target 90-180) and 164 s solo.
- Solo lamp route: `corner-a` → `corner-b` → `spine` → `mouth` → `spine` → `tribute-door` → `spine`: six moves and three 4 s holds, inside 90 s of burn, ending next to the mirror.
- Duo path: split the lamps, then one walks to `hall` and one to `spine`; lamps need no holder during the finale.
- Measured table: §15.

## 9. DESIGN DRAFT register

| Choice | Value | Reason |
|---|---|---|
| Scenario id / definition | above | no slice exists |
| Party countdown | 270000 ms (was 210000) | source gives only the solo +120000; slow and sloppy teams need room for one mistake |
| Star-points | corner-a, tribute-door, mouth | spread routes |
| Lamp hold / burn | 4000 ms; 60000, solo 90000 | plate-spinning; solo can reach all three |
| Sky: first open / dark | 8000 / 25000 ms, solo dark 20000 (was 35000) | a second chance fits the countdown; solo pays travel time |
| Cards / alignments / hold-out | 5 / 3 / 20000 ms | wrong name must be possible; gamble choice |
| Dream Weight | 1500 ms tell, ceil(standing/3) heroes capped at 2 (was 3), from 10000 ms, 15/12/10 s (was 12/10/8), solo x2.4 | hero-locked, unlike H2-01's area attack |
| Snuff time | 7000 / 6000 / 5000 ms (was 5/4/3 s) | gives guards a job without stalling 8-seat games |
| Husk stagger | 1500 × (serial mod 3) | RULING requires stagger; value is ours |
| Caps and cooldown | circle 20000, mirror 13000 (row below), re-begin 3000, revive re-start 3000 | RULING shape; values ours |
| Break reset | alignment count to 2 | visible reset the countdown can absorb |
| Sky open in R2 | whole round | R2 must be clearable |
| Lamp burn and hold-out in final hold | paused | no hidden race against the 5 s hold |
| Final-hold grace | 5000 ms, once per attempt | one twitch must not undo the sky; 3000 cooldown still paid |
| Mirror cap | 13000 ms | 8000 plus one grace |
| Suppression | 12000 ms; burn pauses, countdown runs | RULING + L02 §2.3 proposal |
| Tier cap | 2 | sibling precedent |
| Circle quota | 3+ seats: all others but one | RULING r1 P1-1 |
| Sit-out | last struck seat; 2 broken circles = out | RULING r1/r2; closes the mirror grabber |
| Stun needs two in a party | 40 per seat of 50 | RULING r1 P2-2 |
| House knobs | `countdownMs` 150000-600000, `burnMs` 30000-180000, clamped, shown in `quotas` | walking-speed calibration; absent = table |

## 10. Open owner questions (default is what gets built)

- **O-1** Base countdown (source has none)? **Default: 270 s party, 390 s solo.**
- **O-2** Does "+2 min" apply to the whole countdown? **Default: yes.**
- **O-3** Keep the early gamble, or name only with one card left? **Default: keep the 1-in-2 gamble.**
- **O-4** Should a stun freeze the countdown? **Default: no.**
- **O-5** Do alternates get the Chosen / Curer layer and Static Mind lies? **Default: no;** those are H2-02's identity.
- **O-6** Should a broken circle reset all alignments? **Default: only back to 2** (a full reset cannot be won inside the countdown).
- **O-7** Watcher / Husk Decoy? **Default: not built.**
- **O-8** Source says "all players' hands in view" (DRAFT, not a lock). **Default: all but one from 3 seats.**

## 11. Kit gaps (local to the engine)

Pausable timed objects (lamps, sky, countdown), overlapping leased holds with paused credit, per-actor re-begin cooldown, hold caps, hero-locked multi-mark attack, tracking-blip-safe targeting.

## 12. Tests (add to the shared list below)

- Full winning runs: solo, duo, 3 and 8 seats, both gamble and hold-the-sky; idle party loses `STARS_CAME_RIGHT`.
- R2 clears solo and duo; `beginLamp` is accepted at R2 +0 and refused at R3 +7999, accepted at +8000.
- One assertion per row of the lamp and sky table, including ALL-STOP while lit and while dark, resume, and a dark period ending with no commands.
- Lamp-out before and after the third alignment; break after the hold-out returns to exactly two sky strikes; two wrong cards then an alignment strikes nothing.
- Solo finale: every error code in the table; grace used and recovered; second twitch breaks; snuff breaks; suppression ends it free.
- Grace: each involuntary reason on circle and speaker; expiry at 4999/5000; checkpoint/restore and chunked = coarse mid-grace.
- Party of 3 expiring to 2 can still finish.
- Review r1: one regression per fix (`r1 …` tests).
- Disconnect + reconnect inside an open Dream Weight or husk tell still takes the hit and the 3000 ms cooldown.
- Suppression over a due Dream Weight: it fires after recovery, none lost.
- Every loss code reached; bot walk of solo and duo finds no state without a legal command before an outcome.

## 13. Shoggoth reuse and template flaws

- **Reuse** from `shoggoth-haunt.js`: `circleComplete`, `bankCredit`, `unsettledBefore`, `pauseObjectiveTimers`, `newAttempt`, `breakRite` and `riteCheck` (add the grace branch and this haunt's break effects; drop the possession calls), `onHoldCancelled`, `suppressGhost`/`expireSuppression`, `timers`, `retelegraph`, `requireOwnHold`, `startHold`. Do **not** copy `pickChosen`, `beginPossession`, `repossess`, `takeHero`, touch/yield or lies.
- **P2-1 (pick takes the last reviver): does not apply.** No rule here takes a hero or removes their ability to strike, revive or hold.
- **P2-2 (reconnect dodge): fixed.** Add `disconnected` to `HOLD_COOLDOWN_REASONS`. A tell opened while the hero was connected stays on them / their node through a disconnect and lands at impact if the seat is retained, standing and not tracking-immune; reconnect never drops it. This overrides the shared text's "connected" condition. New tells still pick connected heroes only.
- **P2-4 (one twitch wipes progress): fixed** by the Final hold grace.
- **P2-6 (stun skips the attack): fixed.** Dream Weight is delayed to recovery, never skipped. The countdown still runs.

## Shared replacement text for all four engines · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with sections 1-11 above or §14, those win: objective holds are not cancelled by HP damage; light, lamp and circle holds are concurrent, not exclusive; seats are not moved to hall at round start; hold caps, cooldowns and timer pauses apply as stated above.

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

## 14. As built (readings and review r1 changes; where they differ, these win)

1. **Mirror cap:** 13000 ms per mirror hold. One speaker hold can span a circle member's whole grace.
2. **Circle and attempt id:** `beginCircle{attemptId?}`: optional; if sent and stale, `STALE_ATTEMPT`.
3. **Two wrong cards cannot happen:** naming needs three sky strikes, so only one false card is ever left to name. A wrong card, then relight and hold-out strike nothing once no false card is left.
4. **Idle party:** a party that does nothing is wiped by husks and Dream Weight. One that survives but never lights the lamps loses `STARS_CAME_RIGHT`.
5. **Stun during the final hold:** reachable when a spare seat (3+) strikes with another; with no grace running the attempt ends free.
6. **R2 husk walk** and all snuffing use the tier snuff time.
7. **Replaced source DRAFT:** "all players" (L02:292) is DRAFT, not an owner lock; see §2.
8. **Not fixed (review r1):** P2-9 slow walkers in a duo (use `countdownMs`); P2-11 a break returns cards everyone has seen struck (the true card is not redrawn).
9. **Limits kept by ruling:** a duo still needs both players (an idle, badly tracked or mirror-grabbing partner blocks the win); no solo carry.
10. **Older checkpoints (r2 P1-1):** missing rite fields are filled from a fresh rite on restore.
11. **Slow duo, left alone (RULING r2):** the reviewer measured 39/40 wins at 6.5 s per hop and 30/40 at 8 s. `countdownMs` is the house calibration.
12. **Cost of the blame ruling:** a holder who releases exactly when they are the last one needed can still break attempts (struck after two, but still able to hold). A team that waits for enough other names in `circle.holderIds` before speaking is unaffected (30/30 at 3, 4, 8).
13. **Not changed (r2 P2-3, P2-5, P2-6):** a grace can be restarted by repeated ALL-STOP; two honest speakers can be struck out behind an idle third phone; the revive cooldown is only in the error text.

## 15. Measured pacing (reviewer's bots on v3, public commands only)

One hop every 3.8 / 4.3 / 5.0 s (careful / ordinary / sloppy). Seconds are the median R3 of won runs; damage is the median total.

Bot A, 100 seeds per cell:

| Seats | Careful wins | R3 s | Dmg | Ordinary wins | R3 s | Dmg | Sloppy wins | R3 s | Dmg |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 100/100 | 149 | 20 | 95/100 | 157.75 | 40 | 47/100 | 181.75 | 100 |
| 2 | 100/100 | 131.5 | 40 | 97/100 | 136.25 | 80 | 70/100 | 141.5 | 160 |
| 3 | 100/100 | 100.5 | 20 | 100/100 | 102 | 60 | 96/100 | 117.25 | 120 |
| 4 | 100/100 | 100 | 40 | 100/100 | 101.25 | 100 | 82/100 | 105.75 | 240 |
| 6 | 100/100 | 103 | 60 | 100/100 | 105 | 100 | 84/100 | 113.75 | 220 |
| 7 | 100/100 | 103.25 | 60 | 100/100 | 104.25 | 120 | 79/100 | 112.75 | 280 |
| 8 | 100/100 | 103.25 | 60 | 100/100 | 104.75 | 100 | 68/100 | 144.75 | 320 |

Bot B, 60 seeds per cell:

| Seats | Careful wins | R3 s | Dmg | Ordinary wins | R3 s | Dmg | Sloppy wins | R3 s | Dmg |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 60/60 | 149 | 20 | 57/60 | 160 | 40 | 23/60 | 178.5 | 100 |
| 2 | 60/60 | 159 | 60 | 56/60 | 163.25 | 100 | 39/60 | 176 | 200 |
| 3 | 60/60 | 96.5 | 20 | 60/60 | 98 | 40 | 57/60 | 112.75 | 100 |
| 4 | 60/60 | 99.5 | 40 | 60/60 | 101.5 | 100 | 53/60 | 123.25 | 240 |
| 6 | 60/60 | 103.5 | 60 | 60/60 | 106.5 | 80 | 50/60 | 121.25 | 240 |
| 7 | 60/60 | 103.25 | 60 | 60/60 | 104.75 | 100 | 48/60 | 122 | 260 |
| 8 | 60/60 | 103.5 | 60 | 60/60 | 105.25 | 100 | 40/60 | 116.25 | 280 |

Sloppy trios sit at the top of the 60-95% band (bot A: 96/100 and 93/100 on two seed sets; bot B: 57/60).
