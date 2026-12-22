# H1-03 Spitter "Make it step in its own mess" · SPEC (Wave 15) · slug `spitter`

**Status:** engine built (`gameplay-dev/minotaur/spitter-haunt.js`); numbers below match it, pacing in §16. **Tags:** SOURCE (cited line), LOCKED (owner), OWNER-A (PROPOSALS.md §3 Proposal A plus its shared rules, approved 21 Dec 2026), RULING (WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without another tag is DESIGN DRAFT, flow steps included.

**Scenario id** `H1-03.own-mess` (DESIGN DRAFT: no slice exists). **Definition** the shared `campaign.tribute-is-due.draft` (the lifecycle module rejects unknown ids). **Source:** L02:280 (spitter/plague boss that sends waves), L02:286-287 (waves 1 per player).

**Core loop:** one player draws a spit to make a puddle, another rings a bell to walk the Spitter into it. Three fresh puddles dissolve it.

**Owner shared rules (PROPOSALS.md, approved):** Boss Health 200 party / 100 solo; hits do 20; downed friend 3 s revive (locks). Where Health does not win the fight it is only a progress bar. Every boss attack is warned about 1.5 s ahead and attacks are staggered. Everyone down = loss, plus this haunt's listed loss. With 2+ players, winning always needs two people doing different jobs. Solo is announced as "solo: hard" before the start. All use `haunt-kit.js`: phases, held buttons, revive, private per-phone screens, ALL-STOP.

## 1. Fiction (flavor only)

It spits something that eats floors. It is not careful where it walks.

## 2. Roles, rooms, info

| Role | What they do | Tag |
|---|---|---|
| Bait | `takeBait` draws the next spit onto their room | OWNER-A |
| Caller | `ringBell` sets the noise the Spitter walks to | OWNER-A |
| Swatters | kill small zombies; a zombie in the Caller's room muffles the bell | OWNER-A; muffle DESIGN DRAFT (real job) |

Roles are per action, not fixed seats. In multiplayer a puddle scores only if the bell that walked the Spitter in was rung by a **different seat** from the one who baited it.

- Spitter starts at `mouth`. Zombies spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **No private secrets.** Own HP and hold ids only.

**Puddle states:** *fresh* (can hurt the Spitter) → *crust* (harmless to it, room still fouled) → gone. A puddle from an **unbaited** spit is **sour** (public): it fouls the room for the party fresh + crust time but never scores.

| | Fresh | Crust after that | After being stepped in |
|---|---|---|---|
| Party | 20000 ms | 12000 ms | gone 10000 ms later |
| Solo (OWNER-A: lasts longer) | 35000 ms | 12000 ms | gone 10000 ms later |

**Fouled room** = a room with any puddle. It is **never closed to movement**. It is acid:

- entering it costs 10, then 10 every 5000 ms while inside; acid never takes a hero below 1 HP;
- `takeBait`, `ringBell` and `dropBell` cannot be done while standing in one (strike, sidestep, revive can).

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (OWNER-A)

The player drops a timed bell (`dropBell`, rings 8000 ms later), then baits. Ringer may equal baiter. Puddles stay fresh 35 s.

## 3. Scaling, 1 to 8 players

| N at begin | Progress bar | Zombies per wave (1 per player, OWNER-A) | Live cap (2N) | Spitter step | Fresh time | Roles needed |
|---|---|---|---|---|---|---|
| 1 | 100 LOCKED | 1 | 2 | 5000 ms | 35000 ms | one, in sequence |
| 2 | 200 LOCKED | 2 | 4 | 4000 ms | 20000 ms | Bait + Caller |
| 3 | 200 | 3 | 6 | 4000 | 20000 | + 1 Swatter |
| 4 | 200 | 4 | 8 | 4000 | 20000 | + 2 |
| 5 | 200 | 5 | 10 | 4000 | 20000 | + 3 |
| 6 | 200 | 6 | 12 | 4000 | 20000 | + 4 |
| 7 | 200 | 7 | 14 | 4000 | 20000 | + 5 |
| 8 | 200 | 8 | 16 | 4000 | 20000 | + 6 |

Bar falls by 67, 67, 66 (solo 34, 33, 33). Spit and gag 20 (LOCKED boss hit); zombie 10 damage, 20 HP (LOCKED swarm). Waves every 30000 ms (OWNER-A).

## 4. Round flow

Kit phases as standard; positions carry over (RULING).

- **R1:** 3 zombies. Clear = all dead.
- **R2** (teaches the lure): 2 zombies then 2 more, and the Spitter. Clear = zombies dead and **one practice step** into a fresh puddle. The house-cut loss is off in R2; all puddles are removed at round end.
- **R3:**
  1. **t+0:** Spitter at `mouth`, no noise, no puddles, step count 0; first zombie wave. First gag no earlier than t+7000.
  2. Bait → puddle. Caller rings → Spitter walks. Fresh step → count +1 (unless its hide is hardened).
  3. **Third scoring step = it dissolves (win)** (OWNER-A).

## 5. Spit, bell, walking

- **`takeBait`:** 1000 ms later a public 1500 ms spit tell names the Bait's room (locked at tell start). At impact: hero(es) in that room take 20 (dodge: sidestep in the last 500 ms, or leave the room) and the room gets a fresh puddle. The puddle lands either way. One spit in flight at a time; 10000 ms global cooldown from impact. Range is unlimited.
- The room must be unfouled: `ROOM_FOULED`. The phone shows "THIS WOULD CUT THE HOUSE" (`you.wouldCut`) when the new puddle would trigger §6. **Solo:** the command is still allowed (it is the loss). **Party, R3 (ruling after review 1):** it is refused, `WOULD_CUT`.
- **The aim in a party** (bait wind-up or mark) never follows a hero INTO a cutting room; it stays on the last safe one. The public `cutWarning` flag is up while the pending mark sits in a cutting room. In solo the aim follows the hero anywhere (`cutWarning` covers the pending spit too).
- A Bait who goes down or disconnects before impact: the spit still lands.
- **Unbaited spit (R3).** After a quiet time with no spit impact, it **marks** one able hero (public; rotation, never the same hero twice running if another is eligible). **6000 ms** later the normal 1500 ms spit tell locks the room that hero is in. Quiet time before the mark, at 0 / 1 / 2 scoring steps: party 15500 / 12500 / 9500 ms, solo 24000 / 18500 / 14500 ms. The first mark is at t+5000. Its puddle is **sour**, so a marked hero who does nothing never feeds a teammate's score. Any spit (baited or not) that lands on a fouled room only restarts that puddle's life clock: it never re-freshens crust, a spent or a sour puddle, and never loses. A `takeBait` during the mark is accepted whatever the cooldown and replaces it: the volunteer becomes the baiter, the tell starts 1000 ms later and the puddle is a normal fresh one. The marked phone shows `wouldCut` live. A volunteer replacing a mark is judged against the mark's saved rooms (§6). Solo only: if the marked hero's tracking is lost when the tell would start and the room would cut, the mark is re-armed for a fresh 6000 ms (and again until tracking returns). If the hero goes down, disconnects or loses tracking, the spit uses their last node. ALL-STOP, host loss and an unsettled roster freeze the mark.
- **`ringBell{nodeId}`:** own room or an adjacent one (a fouled target room is fine, so a leaf like `mouth` stays usable). Sets the noise at `nodeId` immediately, ringer recorded. 4000 ms global cooldown, plus **8000 ms per seat** (party; `you.bellReadyInMs` is the larger of the two) so one seat cannot take every ring. Refused `BELL_MUFFLED` if a live zombie shares the ringer's room.
- **`dropBell{nodeId}`** (solo only): same target rule; rings after 8000 ms; one armed bell at a time; muffle checked at drop only.
- **Walking:** the Spitter takes one shortest-path hop toward the latest noise each step period (ordinal-first tie), first hop one full period after a ring arrives when idle; a new ring re-aims without resetting the hop clock. At the noise room it waits. Its next hop is public.
- **Scoring:** on **entering** a room with a fresh, unspent puddle, in multiplayer only if somebody other than the baiter rang that room for this walk (ringing the same room again during a walk keeps the earlier ringers, so a re-ring never spoils a score). A fresh puddle that does not score logs a public `no-score {nodeId, reason: same-seat|hardened}`. Then that puddle is spent (crust, gone in 10000 ms). Already standing where a puddle lands does not count: ring it out and back. A non-scoring entry leaves the puddle fresh. **Hardened hide:** after scoring steps 1 and 2 its hide hardens for **55000 ms** (solo **45000 ms**; public countdown): entering a fresh puddle does nothing and leaves it unspent. It still walks, gags and spits.
- **Pressure, gag cloud** (boss attack, R3 only): armed at t+7000, then again 12000 ms (solo 36000 ms) after each tell starts; it fires as soon as an able hero shares its room: a 1500 ms public tell then 20 to everyone there; it does not hop during the tell. Never in the same 1000 ms as a spit impact (gag is delayed).
- **Zombies:** shared movement and tells; first attack spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 (RULING stagger). Missed waves do not accumulate; spawns stop at the live cap.
- **Spitter is immune to strikes:** `BOSS_IMMUNE` (OWNER-A "can only be hurt by itself"). No stun, no recovery.
- **Solo step heal** (DESIGN DRAFT: nobody can revive a solo hero): each scoring step heals the hero by 75, up to 100.
- **Revive** 3000 ms, 50 HP (LOCKED). Downed heroes take no acid damage.
- **Order at one millisecond:** puddle expiry, spit impact and cut check, bell ring, then hop and scoring.
- **Room tells** (spit and gag: `nodeIds` = the locked room; zombie attacks stay targeted). A room tell is one attack record `{id, kind, nodeIds, hitAt, evaded:[]}` with no `targetId`. Any able hero in a named node may `sidestep` in the last 500 ms; that adds them to `evaded` for that attack only and never cancels it for others. At impact it hits every standing, not tracking-immune hero in a named node who is not in `evaded`, including one who disconnected during the tell (reconnecting never dodges; past the 60 s grace the haunt clock is frozen). In a seat's own snapshot, a room tell naming that seat's node also carries `targetId: <that seat>`, so the host's existing physical-sidestep check (`unified-haunt.ts` ~2399-2426, reads `attacks[].targetId` / `hitInMs`) works unchanged. Public views never carry that field.
- This haunt has **no holds** except revive.

## 6. "The house is cut in two"

Checked in R3 only when a spit fouls a **previously unfouled** room. Restarting an existing puddle never loses. In a party only an unbaited (marked) spit can cut: a cutting volunteer is refused. The room must cut **both** with the puddles wet at impact **and** with the rooms fouled when the mark or bait started (a volunteer inherits the mark's list), so a puddle drying in between never turns a safe room into a loss. `wouldCut` and `cutWarning` use this same rule, counting puddles that will have dried by the impact. A cut is:

1. **4 rooms** are fouled at once; or
2. the unfouled rooms split into **two or more groups of at least 2 rooms each** (edges from `fixture.js`), and they were **not** already split that way just before this puddle. (A puddle drying can split the house by itself, e.g. `corner-a` + `corner-b` + `hall-fork` when `corner-a` dries; that never loses, then or at the next spit.)

A single isolated room (e.g. `mouth` when `spine` is fouled) is not a cut. Example that loses with two puddles: `hall-fork` + `corner-b` leaves {hall, corner-a} and {tribute-door, spine, mouth}. Rule 1 (4 rooms) is reachable in solo only: in a party at most 2 earlier puddles can still be wet at any impact. A marked hero always has 6000 ms and a public warning to pick the room, a fouled room is always a safe answer, and from any unlost layout one is at most 2 hops away.

## 7. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `SPITTER_DISSOLVED` | third scoring step | last |
| `ROUND_TIME_UP` | 300000 ms R1/R2; R3 360000 party, 420000 solo (stall backstop) | 1 |
| `PARTY_WIPED` | zero living seats | 2 |
| `INSUFFICIENT_ROSTER` | retained below 2 (multiplayer) after expiry | 3 |
| `HOUSE_CUT` | §6 | 4 |

A spit impact that downs the last hero and cuts the house reports `PARTY_WIPED`.

## 8. Commands

All carry `commandId` + `stopGeneration`; kit envelope errors apply. Order: `PLAYER_DOWNED`, phase, mode, node, state.

| Command (payload) | Phase | Errors |
|---|---|---|
| `begin` (host) | LOBBY | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` / `skipBreather` / `resume` (host) | kit | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED |
| `allStop`, `trackingState{state}` | any | INVALID_COMMAND, STALE_GENERATION |
| `holdAck` / `cancel` | any | NO_ACTIVE_HOLD (no holds here) |
| `pickupItem` / `dropItem` | any | ITEM_UNAVAILABLE (no items here) |
| `move{toNodeId}` | PREP..R3 | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE (never refused for a puddle) |
| `strike{targetId, weapon?}` | R1-R3 | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, BOSS_IMMUNE |
| `sidestep{}` | R1-R3 | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}` / `cancelRevive{}` | R1-R3 | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_REVIVING, NO_ACTIVE_REVIVE |
| `takeBait{}` | R2, R3 | WOULD_CUT (party R3), ROOM_FOULED, SPIT_PENDING, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `ringBell{nodeId}` | R2, R3 multiplayer | SOLO_USES_DROP, UNKNOWN_NODE, OUT_OF_RANGE, ROOM_FOULED (own room), BELL_MUFFLED, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `dropBell{nodeId}` | R2, R3 solo | NOT_SOLO, BELL_ARMED, and the ringBell errors |

## 9. Views

| Viewer | Sees |
|---|---|
| Public / TV | phase, roster, Spitter node, next hop, noise room and ringer, armed bell and its time, `cutWarning`, every puddle (room, fresh/sour/crust/spent, time left, baiter), mark and its time, hide countdown, fouled count, tells, scoring count, progress bar, zombies |
| Own `you` | + own HP, hold/revive ids, `wouldCut` for the current room (live, also while marked), `bellReadyInMs` (own, including the per-seat cooldown) |

No hidden information; no nonce, RNG state or checkpoint in any view.

## 10. Seat loss, reconnect, ALL-STOP, tracking

- **Disconnect:** revives end; a locked spit still lands; a ring already made still walks the Spitter. Reconnect restores state.
- **Unsettled roster:** Spitter steps, puddle clocks, wave clock, armed bell and spit freeze; `takeBait`/`ringBell`/`dropBell` answer `ROSTER_UNSETTLED`. `judgeUnsettled` resolves only the round timeout; `PARTY_WIPED` and `INSUFFICIENT_ROSTER` wait for reconnect or the expiry batch.
- **Expiry:** remove seat; counts stay at N; a puddle whose baiter left can be scored by anyone's ring. Below 2 retained = loss.
- **ALL-STOP / host loss:** all clocks freeze (puddle life, acid ticks, armed bell, cooldowns); open tells re-telegraph in full on resume with the same locked room. No penalty.
- **Tracking lost:** no new spit or gag targets that seat (`takeBait`/bell answer `TRACKING_LOST`); an open tell still hits the last room until immunity at 2500 ms (RULING); acid does not tick while immune; a pending spit still makes its puddle.

## 11. Why nobody is trapped and nothing sticks

- **Exit:** movement is never refused because of a puddle and acid stops at 1 HP, so from every room every graph edge stays a legal, non-lethal move. No pocket, no soft lock, and the phone's real position never disagrees with the game.
- **Loss path:** every play phase has a round timer. The round clock pauses only for ALL-STOP, host loss or an empty roster. It keeps running while a roster is unsettled, and `ROUND_TIME_UP` can still fire then. Pauses end by resume, reconnect or expiry batch.
- **Hide:** a hardened hide always ends by itself (55000 ms of running time, solo 45000).
- **Progress:** if a room is unfouled, a hero can walk there and bait (at most 3 rooms are fouled while the run lives, so at least 4 are not). With 3 rooms fouled another bait would cut: wait at most one puddle life for one to dry. The Spitter is immune to fouling and can reach every room. A ring from a neighbouring unfouled room can target the puddle itself. A puddle with no unfouled neighbour (`mouth` with `spine` fouled) cannot be targeted, but it dries in at most 32 s (47 s solo) and the team can bait somewhere else meanwhile.
- **Muffled bell:** kill the zombie (2 punches or 1 sword hit) or walk to another room.
- **Multiplayer with one hero up:** cannot score alone; they revive the other (downed players lie still, acid cannot hurt them), or the timer / wipe ends it.
- **Solo timing:** drop bell in the chosen room, bait there, spit lands at 2500 ms, walk out, bell rings at 8000 ms; at most 3 hops × 5000 ms = 15000 ms later the Spitter enters, inside 35000 ms.
- **Party timing:** at most 3 hops × 4000 ms = 12000 ms, inside 20000 ms.

## 12. Contradictions settled

1. **"Rooms closed" vs "a puddle must never trap a player".** Fouled rooms are not walls; they are acid rooms that count toward the cut. The loss stays, the trap is impossible.
2. **Literal "cut in two"** would lose instantly on one spit in `spine` (it isolates `mouth`). A cut needs two pieces of at least 2 rooms, or 4 fouled rooms.
3. **Shared "Hits do 20" vs "can only be hurt by itself":** strikes are immune; Health is a progress bar (allowed by the shared rule). RULING stun/recovery not applicable.
4. **"Boss walks toward the last noise" vs solo "drop a timed bell":** `ringBell` multiplayer, `dropBell` solo.
5. **Shared text "R3 refills to N live every 30 s" vs OWNER-A "1 per player every 30 s":** N arrive each wave, capped at 2N live.

6. **Renewal vs "unbaited puddles never score":** an unbaited spit on a puddle extends its life only (strict reading of "unbaited puddles never score").
7. **"Every 9000 ms if a hero shares its room"** read as armed-until-someone-is-there, so a camera blip on the beat cannot skip the gag.
8. **Shared text "positive damage interrupts" vs "acid damage does not interrupt":** spit, gag and zombie hits cancel a revive, acid does not.

## 13. Reuse

`haunt-kit.js`: `createHauntKit` (`rosterGate:true`, `judgeUnsettled`), `retelegraph`, `setTrackingState`, `validateLayout`, `freshNonce`, `rosterStatus`, checkpoint helpers. `darkness-haunt.js` (walking boss and shamblers, spawn cycle, stagger), `hunter-haunt.js` (noise ping and ordinal tie-break, `currentPing`), `leviathan-haunt.js` (room-state map, sidestep window), `brute-haunt.js` (`runRevive`, `judgeUnsettled`).

## 14. Tests

1. Exit property: for every subset of ≤3 fouled rooms and every room, every graph neighbour is an accepted `move`; acid never downs.
2. Cut table over all subsets of size ≤4 against §6: of the pairs only `hall-fork`+`corner-b` and `hall`+`spine` lose; a set of 3 loses only if it contains one of them; `spine` alone does not. Drying into a split, then renewing a puddle or fouling one more room: no split loss.
3. Scoring: fresh vs crust vs spent; same seat ring does not score (N≥2); standing under the spit does not score; three score = win.
4. Full wins N=1, 2, 3, 8 with damage above zero; every loss code; spit that both wipes and cuts → `PARTY_WIPED`.
5. Every command error; muffle; solo/party command swap.
6. Duo: one seat's commands alone never score.
7. Puddle lifetimes at 19999/20000 (35000 solo), crust end, spent +10000.
8. Disconnect with spit in flight; baiter expiry; unsettled freeze; ALL-STOP mid-tell, with armed bell; host drop.
9. Tracking blip during spit tell still hits. Unbaited spit: timing per step, sour never scores (duo with one idle seat cannot score), volunteer replaces the mark, renewal; hide 1 ms either side of its end (55000, solo 45000); same-millisecond order.
10. Chunked vs coarse over 50+ seeds (`SPITTER_EQUIV_N`); restore mid-R3.
11. Six hand mutants, each killed.

## 15. Open owner questions (default is what gets built)

- **O-5** (narrowed loss, ruled after review 1; tell the owner) In a party only an ignored mark can cut the house; solo keeps "you can do it to yourself".
- **O-6** A duo partner who only stands and presses the bell 3-4 times is enough to win (meets the letter of the two-jobs rule). Not fixed: it needs a design change. **Default: accept.**
- **O-4** Spitter pressure numbers (acid, crust, quiet times, gag period, solo heal) were tuned with bots, not phones. **Default: as written.**
- **O-1** Walkable acid rooms instead of sealed rooms? **Default: yes.**
- **O-2** Is baiter ≠ ringer acceptable as the "two jobs" proof, given they act one after the other? **Default: yes;** the Swatter and dodge windows overlap them.
- **O-3** May the bell be thrown one room? **Default: yes** (leaf rooms).

## 16. Pacing (R3 only; tuned after review 1)

Two bot sets that drive only public views and their own `you`: **builder** (`spitter-haunt.test.js`, `SPITTER_PACING_LOG=1`) and **reviewer** (`_scratch/review-spitter/bots.js`, copied to `_scratch/spitter-fix/`). Careful / ordinary / sloppy as before. **200 seeds per cell** (the test runs careful and ordinary on 40, sloppy on 200, because a cell near 90% passes or fails by chance on 40). Cell = win %, median win time, median R3 damage taken by the whole team.

| Seats | builder careful | builder ordinary | builder sloppy | reviewer careful | reviewer ordinary | reviewer sloppy |
|---|---|---|---|---|---|---|
| 1 | 100%, 142 s, 80 | 91.5%, 153 s, 120 | 66%, 185 s, 160 | 100%, 139 s, 20 | 98.5%, 160 s, 40 | 82.5%, 192 s, 120 |
| 2 | 100%, 130 s, 90 | 99.5%, 143 s, 150 | 70%, 206 s, 270 | 100%, 134 s, 50 | 98.5%, 152 s, 120 | 61%, 178 s, 250 |
| 3 | 100%, 127 s, 80 | 98.5%, 140 s, 140 | 86%, 191 s, 359 | 100%, 134 s, 90 | 97.5%, 143 s, 130 | 85.5%, 176 s, 370 |
| 4 | 100%, 124 s, 80 | 98.5%, 137 s, 150 | 89%, 185 s, 410 | 100%, 132 s, 70 | 96.5%, 141 s, 140 | 84.5%, 176 s, 458 |
| 5 | 100%, 123 s, 80 | 99.5%, 137 s, 160 | 89.5%, 183 s, 469 | 100%, 133 s, 110 | 97.5%, 141 s, 190 | 81.5%, 175 s, 588 |
| 6 | 100%, 122 s, 70 | 98%, 135 s, 170 | 89%, 183 s, 499 | 100%, 132 s, 110 | 100%, 140 s, 210 | 85%, 177 s, 689 |
| 7 | 100%, 122 s, 70 | 98.5%, 135 s, 170 | 85%, 181 s, 520 | 100%, 130 s, 130 | 99.5%, 138 s, 240 | 87.5%, 185 s, 827 |
| 8 | 100%, 121 s, 80 | 99%, 134 s, 170 | 81%, 181 s, 570 | 100%, 131 s, 120 | 98.5%, 139 s, 260 | 89%, 177 s, 908 |

Ordinary medians are all inside 90-180 s. Sloppy win times are 175-206 s. Sloppy 2-seat reviewer (61%) and sloppy 4-6 builder (89-89.5%) sit near the edges of 60-90%. Other seed sets put the builder's sloppy bots at up to 92% (review 2), so read the band as about 60-92%. On the test's first 40 seeds some careful/ordinary medians differ by a few seconds.

## 17. Changes after review 1 (all DESIGN DRAFT unless ruled)

| What | Before | After |
|---|---|---|
| Cut judged (ruling) | puddles at impact | wet at impact AND fouled when mark/bait started |
| Party volunteer in a cutting room (ruling) | accepted, loses | `WOULD_CUT`; aim never follows a hero into one; public `cutWarning` |
| Solo marked, tracking lost, cutting room | mark lands | mark re-arms for 6000 ms; also restarts in full when tracking returns (review 2) |
| Seat gone before a room tell starts (review 2) | hit | not hit; dropping during the tell still is |
| `WOULD_CUT` with nothing pending (review 2) | ignored a puddle about to dry | counts it as dry |
| Ring the same room again during a walk | replaces the ringer | keeps earlier ringers; `no-score` event |
| Bell cooldown | 4000 global | 4000 global + 8000 per seat (party) |
| Disconnect during a tell | dodges it | still hit |
| Acid tick at 1 HP | no public `damage` line | same line as any tick |
| Solo step heal | 100 | 75 |
| Solo quiet before a mark | 30000 / 26000 / 22000 | 24000 / 18500 / 14500 |
| Solo gag period | 24000 | 36000 |
| Party quiet before a mark | 16000 / 13000 / 10000 | 15500 / 12500 / 9500 |
| Hardened hide | 45000 | party 55000, solo 45000 |

The heal alone could not meet "sloppy solo 60-85%": at 50 the builder bot won 77% and the reviewer bot 97%. So the heal went to 75 and solo pressure (quiet, gag) was retuned with it. At these numbers the heal value matters little above 75.

Known and not changed: a standing, button-pressing duo partner is enough (O-6); any seat spamming ALL-STOP or a host reconnecting in a loop cancels danger and can time the round out (shared kit safety behaviour); a seat can duck marks by reporting tracking lost before they open.

## Shared replacement text (wave shared rules) · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with the sections above, sections 1-15 above win: seats are not moved to hall; the boss cannot be struck or stunned; N zombies arrive per wave with a 2N cap; acid damage does not interrupt anything; round timers are those in section 7.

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
