# H10-02 Android mimic "3rd call" · SPEC (Wave 15) · slug `mimic`

**Status:** engine built (`mimic-haunt.js`); numbers tuned with engine bots (§12). Round 1 and 2 review fixes applied 21 Dec 2026; **party tuning needs a real playtest**. **Tags:** SOURCE (cited line), OWNER (approved PROPOSALS.md H10-02 B + shared rules, 21 Dec 2026), LOCKED (owner lock), RULING (overseer, WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without a SOURCE / OWNER / LOCKED / RULING tag is DESIGN DRAFT, including flow steps.

**Scenario id** `H10-02.third-call` (DESIGN DRAFT). **Definition** `campaign.tribute-is-due.draft` (DESIGN DRAFT: sibling precedent).

**Evidence:** L02:380-387 (bait call, vent cut, capture + core pull while down, simultaneous hold, returns faster after each stun, solo copies you); ROSTER.md row H10-02; PROPOSALS.md section 5 B; `robot-haunt-definitions.json` `finale:H10-02` (no vent duration, no call lore; node roles marked not source-mapped); `robot-haunts.cjs:129-231` (sandbox producer steps).

**Core loop:** the android walks to whatever it hears. Call twice to pull it close. Call a third time so its path crosses the vent, and cut the power while it is on it. Capture, pull the core, hold together.

**CAPTURE is an on-screen button held 1500 ms (OWNER). No Volume Down key, no photo, no audio, no capture receipt.** It proves place and timing only.

## 1. Fiction (flavor only)

A house android learned your voices and uses them badly. It goes to whoever calls. It never falls for the same room twice.

## 2. Roles, private info, nodes

| Role | What they do | Tag |
|---|---|---|
| Bait | holds CALL in a room; the android walks there and rushes them | SOURCE, OWNER |
| Vent-cutter | holds the breaker at the vent and releases as it arrives | SOURCE; 3 s OWNER |
| Proof-taker | CAPTURE, then pulls the core while it is down | SOURCE, OWNER |
| Guards | anyone free: kill sparks, which jam the breaker | DESIGN DRAFT: a real job |

- **Vent = `spine`** (DESIGN DRAFT). **Den = `mouth`** (where the android starts and returns). **Call rooms:** `hall`, `hall-fork`, `tribute-door`, `corner-a`, `corner-b`, `mouth`. The vent room is too loud to call from, so the android never stops there. Sparks spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **The sandbox places vent-cut at `corner-a`** and labels that placement not source-mapped. It is not used: `corner-a` is on too few paths.
- **Private:** own HP, hold ids, cooldowns. There are no hidden puzzle secrets. Rush picks are not secret either: they are a fixed rotation by seat id and the engine draws no random numbers.
- **Public:** android node, its path and next step time, used rooms, call number, failed third calls, down/core state, tells, tier.
- No items. Pickup/drop answer `ITEM_UNAVAILABLE`.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (OWNER)

A third call is **delayed**: you set it in a room, and it sounds 12000 ms later from that room while you run to the vent. You then cut, capture, pull and hold alone. "It copies your route" (OWNER) is shown as a public echo replaying your last 3 moves; it has **no rules effect** (letting it follow you to the vent would make solo the easiest mode).

| Seats at begin | Boss HP | Spark cap (tier 0/1/2) | Who may cut / capture | Final hold |
|---|---|---|---|---|
| 1 | 100 LOCKED | 1/2/3 | you / you | you, 5000 ms |
| 2 | 200 LOCKED | 2/3/4 | not the third caller / either | both |
| 3 | 200 | 3/4/4 | not the caller / either | all but one non-idle seat, at least 2 (DESIGN DRAFT) |
| 4-8 | 200 | 4/4/4 | not the caller / neither caller nor cutter | same |

The capture limit and the final-hold count follow the seats **currently retained**, not the count at begin: a party of 4 that loses a seat gets the 3-seat rules.

A rush names one node at every party size.

Rush and arc 20 damage LOCKED; spark 20 HP / 10 damage LOCKED; sword 20, punch 10 LOCKED. Nothing else scales. Never converted to solo. A downed seat is not a quota discount.

"Caller/cutter" restrictions apply to the seats of that third call. A restriction is waived only when **no other retained seat** could take the step, so only after expiry. A disconnect or a down never hands a step back (a partner who really drops before touching the breaker fails that try).

**Final-hold rule (DESIGN DRAFT).** From 3 retained seats the shutdown hold needs all but one of the non-idle seats, and never fewer than two, so one seat that keeps acting but never joins (or has weak tracking or connection) cannot lose the run for everyone. The view field `shutdown.required` is that number. Cost: at 3 seats two people can do everything.

**Idle seats (3 or more retained seats).** A seat with no accepted action for 45000 ms of R3 play is **idle** until its next accepted action. An idle seat (a) no longer blocks the **capture** restriction (4 or more retained seats): if every seat that is neither caller nor cutter is idle, the caller or cutter may capture and pull; (b) is not counted in the shutdown hold, which still needs at least 2 holders. "Caller cannot cut" never forgets idle seats, so two different active seats are always needed. Not counted toward the 45000 ms: stops, host drops, time downed. Not actions: `reportMotion`, `trackingState`, `cancel`, refused and replayed commands. A disconnected seat does accrue. With 2 seats nothing changes. DESIGN DRAFT.

## 3. Calls, walking, and the vent

**Call.** `beginCall` in a call room, hold 2000 ms, `finishCall` (the hold is cut off after 5000 ms so one seat cannot squat the call). Only a finished call uses the room. A cancelled call uses nothing. Several seats may hold CALL at once; the first finished call wins and the other call holds end with no cooldown. A pending solo call blocks another (`CALL_IN_PROGRESS`). The android must be idle. Used rooms stay used for the whole R3, shared by all players.

**Numbering.** Calls 1 and 2 are **pulls**. Every later call is a **third call** (public label "3rd call, try 1/2/3").

**Call 2 rule (DESIGN DRAFT, public):** only `hall-fork`, `tribute-door` or `corner-b`. The second call has to leave it next to the vent. Others answer `NOT_A_SECOND_ROOM`.

**Walk.** Shortest path to the call room, one hop every H ms; ties go to the ordinal-first next node id (so from `tribute-door` to `corner-a` it goes by `hall-fork`, and from `corner-a` to `tribute-door` by `corner-b`, `spine`). The full path is public when the call finishes. It stops in the call room and stays. Attacks never move it. `beginCall` in the room it is already in is refused (`ANDROID_ALREADY_HERE`). In R3, after it arrives from call 1 or call 2 it **searches** that room for 20000 ms (public countdown, state `SEARCHING`): it hears no call (`ANDROID_BUSY`), rushes continue, and it can be struck. The countdown keeps running while it is suppressed (calls are refused then anyway, so a stun never shortens the wait).

| Tier (= min(2, stuns recovered + failed third calls)) | H, one hop | Rush every |
|---|---|---|
| 0 | 8000 ms | 30000 ms |
| 1 | 7500 ms | 27000 ms |
| 2 | 7000 ms | 24000 ms |

Solo rush period is 1.5 times the party period (45000 / 40500 / 36000 ms).

**Cut.** `beginCut` at `spine` at any time in R3 (also before the call sounds). `finishCut` is accepted from 3000 ms (OWNER) to 4500 ms of holding; after 4500 ms the breaker trips (hold ends, `CUT_OVERLOADED`, 3000 ms cooldown). It **lands** only if, at receipt, a third call is walking and the android is on `spine`. Otherwise it fizzles: cooldown, no failed call counted. A pull never can be cut. Several seats may hold the breaker at once; the first landed cut wins and the other cut holds end with no cooldown. H ≥ 7000 > 3000, so even a cut started up to 1000 ms after it arrives can land. A live spark at `spine` jams the breaker (`BREAKER_JAMMED`; a live hold ends).

**Failed third call.** The android reaches the call room with no landed cut, or the down window (below) expires. `failedCalls` +1 and tier +1 (max 2). It drops into the vents and reappears at the den `mouth` after 5000 ms (no path walked, cannot be cut). The 3rd failure loses.

### Proof: call 3 is always winnable

A third call wins only if the path crosses `spine`. From each resting room, the call rooms that do (from the graph and tie rule):

| Android at | Rooms that drag it over the vent |
|---|---|
| `hall-fork` | `corner-b`, `mouth` |
| `tribute-door` | `corner-b`, `mouth` |
| `corner-b` | `hall-fork`, `tribute-door`, `mouth` |
| `mouth` | `hall`, `hall-fork`, `tribute-door`, `corner-a`, `corner-b` |

1. **First third call.** The call-2 rule puts it at `hall-fork`, `tribute-door` or `corner-b`. Used rooms are two: that one (not in its own row) and call 1. Each row has at least 2 rooms, call 1 takes at most one, so **at least one remains**, for every choice of calls 1 and 2.
2. **Try 2.** A failure sends it to `mouth`: 5 winning rooms. Used non-`mouth` rooms are at most 3 (calls 1, 2, try 1), so **at least 2 remain**.
3. **Try 3.** At most 4 used non-`mouth` rooms, so **at least 1 remains**.
4. There is no try 4: the third failure ends the run. Every third call ends in a win path or a counted failure, including a lapsed down window, so rooms can never run out first.
5. Safety stop, host loss and unsettled roster either resume the same walk or void the try; a voided try restores exactly the state before it, so the bounds above hold. ∎

A player can still pick a losing room. That is the puzzle. The engine must not warn or block it.

**Interrupted third walk.** ALL-STOP, host loss or an unsettled roster freezes a walking third call. When play resumes:
- if its path crosses `spine`, it **has not yet left `spine`** and **a cut could still have landed at that instant** (a live cut hold reaches 3000 ms before it leaves `spine`, or some allowed seat that is connected (or is the host) and not downed still has more than 3000 ms, cooldown included; tracking is ignored here, so the outcome cannot reveal a partner's private tracking state; a stunned android always qualifies, because its hop restarts), the try is **void (no failure)**: the android is back where the walk began, that room is unused again, the try number stays, and it searches for 20000 ms before it can hear a call;
- otherwise (the path never crosses the vent, it is already past it, or no cut can be finished any more) the walk simply resumes, so a safety stop cannot take back a bad room or a lost try. An unsettled roster is judged once, at the moment it unsettles, and hold cooldowns freeze with the other timers while it lasts, so a later ALL-STOP cannot turn a lost try into a free one. A stop made while a cut is still possible is still a redo (accepted residual, about 30 s of round clock).

A live cutter's disconnect voids the try under the same condition, at most once per run. Losing tracking never voids: the cut ends, the walk goes on, and any eligible seat may start a new cut. Pulls, searches and a pending solo delay simply freeze and continue with the time they had left.

## 4. The finish

1. **Down.** Cut lands: android is down at `spine` for a 20000 ms window. No rush while down.
2. **CAPTURE.** At `spine`, phone still, hold 1500 ms (OWNER), `finishCapture` (cut off after 4500 ms). Needs a fresh `reportMotion{isStill:true}` (≤500 ms old at finish). One `isStill:false` sample during the hold passes; a second within 1500 ms of it cancels.
3. **Core pull.** Several seats may hold CAPTURE or the core at once; the first finish wins and the others end with no cooldown. The captor has 8000 ms after capture to itself; after that, or if the captor is not able, any eligible seat (a silent captor cannot block). At `spine`, hold 3000 ms (cut off after 6000 ms). Must finish inside the window. Once pulled, the window is gone and it stays down.
4. **Window lapses** first: capture is cleared, failed third call (section 3).
5. **Shutdown hold.** Seats at `spine` hold (solo: you; duo: both; 3+: all but one non-idle seat, at least 2, DESIGN DRAFT; §2). Credit accrues only while that many are live (SOURCE "pauses, never auto-completes"), 5000 ms (SOURCE). `finishDefuse` by any holder wins.

The vent cut and the bait call are two people at once; the final hold is (nearly) everyone who is playing.

## 5. Round flow

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over (RULING).

- **R1.** 3 sparks. Clear = all dead. Limit 300000 ms.
- **R2 (teaches calling).** 2 sparks then 2 more; one practice call makes a harmless copy walk from `mouth`. A practice cut may be tried; it has no effect. No rooms are used up. Clear = 4 sparks dead and one practice call. Limit 300000 ms.
- **R3.** Android at `mouth`, no rooms used. Limit 360000 ms.

## 6. Pressure and combat

- **Rush** (OWNER): from R3 +12000 ms, public 1500 ms tell naming a node: the last third/pull caller while their call is walking, otherwise a rotating able hero (never twice running if another is eligible). One node at every size. All there at impact take 20. Move, or `sidestep` in the last 500 ms. Holders are hit and keep the hold.
- **Arc** (DESIGN DRAFT, so the finish is not free): while down, every 20000 ms from 3000 ms after it drops, a 1500 ms tell on `spine`; 20 damage.
- **Room tells** (rush and arc: `nodeIds` = the named node(s); spark attacks stay targeted). A room tell is one attack record `{id, kind, nodeIds, hitAt, evaded:[]}` with no `targetId`. Any able hero in a named node may `sidestep` in the last 500 ms; that adds them to `evaded` for that attack only and never cancels it for others. At impact it hits every damageable hero in a named node who is not in `evaded`, including a seat that disconnected during the tell (a drop no longer than the tell dodges nothing; same for spark attacks). In a seat's own snapshot, a room tell naming that seat's node also carries `targetId: <that seat>`, so the host's existing physical-sidestep check (`unified-haunt.ts` ~2399-2426, reads `attacks[].targetId` / `hitInMs`) works unchanged. Public views never carry that field.
- **Stun:** strike the android within 1 hop, 1000 ms cooldown; 50 damage in 5000 ms = 12000 ms suppression (RULING); **with 2+ seats at begin the damage must come from two different strikers** (DESIGN DRAFT: one seat could otherwise lose the run alone): it stops walking (on recovery the interrupted hop starts over at the new tier's H, so a stun on the vent can never leave too little time to cut), no rush, sparks frozen, `beginCall` and `beginCut` answer `ANDROID_STUNNED`, live call and cut holds end with no cooldown. Recovery SETS HP to 50% (RULING) and tier +1 (SOURCE "faster after each stun"; values DRAFT). The 3rd recovery loses (RULING). Not strikable while down or in the vents. Stunning is never needed.
- **Sparks:** hop every 4000 ms; first attack at spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 ms; 1000 ms tell; refill every 30000 ms to the cap.
- **Holds:** lease 1500 ms, holdAck every 500 ms; HP damage does not cancel (RULING); 3000 ms re-begin cooldown after an objective hold the holder loses or gives up (not after ALL-STOP, host loss, a stun, a voided try, a failed call or a successful finish); shutdown holds cap at 20000 ms, core 6000, capture 4500, call 5000, cut 4500.
- **Revive** 3000 ms to 50 HP (LOCKED). Revives of one target run side by side; the first to finish wins and the rest are dropped silently.

## 7. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `ROUND_TIME_UP` | 300000 ms R1/R2; 360000 ms R3 | 1 |
| `PARTY_WIPED` | zero living seats, non-empty roster | 2 |
| `INSUFFICIENT_ROSTER` | retained seats < 2 in multiplayer, after expiry | 3 |
| `THIRD_CALL_FAILED_X3` | 3rd failed third call (OWNER) | 4 |
| `ANDROID_RECOVERED_X3` | 3rd recovery (RULING) | 5 |
| `MIMIC_SHUT_DOWN` | `finishDefuse` accepted | last |

## 8. Commands

All carry `commandId` + `stopGeneration`. Kit envelope errors everywhere: `INVALID_COMMAND, UNKNOWN_PLAYER, NOT_CONNECTED, STALE_GENERATION, HOST_PAUSED, STOPPED, TRACKING_LOST`. Order after envelope: `PLAYER_DOWNED`, phase, `STALE_ATTEMPT`, node, state. `attemptId` is an integer that advances on every finished call and every failure.

| Command and payload | Phase | Effect / reply | Errors |
|---|---|---|---|
| `begin{}` (host) | LOBBY | mode declared | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start{}`, `skipBreather{}`, `resume{}` (host) | kit | | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED, HAUNT_OVER |
| `allStop{}`, `trackingState{state}`, `holdAck{channelId}`, `cancel{channelId}` | any | kit | HAUNT_OVER, INVALID_TRACKING_STATE, NO_ACTIVE_HOLD, STALE_CHANNEL |
| `move{toNodeId}` | PREP..R3 | one edge, cancels own hold/revive | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem{itemId}`, `dropItem{itemId}` | any | none | ITEM_UNAVAILABLE |
| `strike{targetId, weapon?}` | R1-R3 | spark id or `android` | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, ANDROID_SUPPRESSED |
| `sidestep{}` | R1-R3 | evade | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}`, `cancelRevive{}` | R1-R3 | 3000 ms | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_CHANNELLING, NO_ACTIVE_REVIVE |
| `reportMotion{isStill}` | telemetry | engine time at arrival | INVALID_COMMAND |
| `beginCall{attemptId}` | R2, R3 | call hold at own node → `{channelId,…}` | WRONG_PHASE, STALE_ATTEMPT, NOT_A_CALL_ROOM, ROOM_USED, NOT_A_SECOND_ROOM, ANDROID_ALREADY_HERE, CALL_IN_PROGRESS, ANDROID_BUSY (walking, searching, down, vents), ANDROID_STUNNED, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishCall{attemptId, channelId}` | R2, R3 | `{callNumber, path}`; solo third call `{soundsAt}` | STALE_ATTEMPT, NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, ROSTER_UNSETTLED |
| `beginCut{}` | R2, R3 | breaker hold | WRONG_NODE, BREAKER_JAMMED, CALLER_CANNOT_CUT, ANDROID_STUNNED, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishCut{channelId}` | R2, R3 | `{landed:true}` or `{landed:false}` | NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, CUT_OVERLOADED, ROSTER_UNSETTLED |
| `beginCapture{attemptId}` / `finishCapture{attemptId, channelId}` | R3 | capture | STALE_ATTEMPT, NOT_DOWN, WRONG_NODE, NOT_STILL, ROLE_CONFLICT, ALREADY_DONE, COOLDOWN, ALREADY_CHANNELLING, HOLD_TOO_SHORT, STALE_CHANNEL, ROSTER_UNSETTLED |
| `beginCore{attemptId}` / `finishCore{attemptId, channelId}` | R3 | core out | as capture, plus NO_PROOF (no `NOT_STILL`) |
| `beginDefuse{}` / `finishDefuse{channelId}` | R3 | shutdown hold | NOT_READY (core in), WRONG_NODE, COOLDOWN, ALREADY_CHANNELLING, HOLD_TOO_SHORT, STALE_CHANNEL, DEFUSE_INCOMPLETE, ROSTER_UNSETTLED |

`beginDefuse` and `beginCut` carry no `attemptId` because their predicates are rechecked live. Replay key `[pid, commandId]`.

## 9. Views and privacy

**Public:** phase, round clock, roster (name, node, connected, down, role of live hold), android node / path / `nextStepAt` / state (`IDLE, WALKING, SEARCHING, VENTS, DOWN, CORE_OUT, SUPPRESSED`), search countdown, HP, tier, call number, used rooms, failed count, pending solo `soundsAt`, breaker held (`heldBy` names one holder; others may hold too) / jammed, shutdown `required` (holders needed right now), down-window deadline, capture done, shutdown credit and holder count, sparks, tells, echo.

**Private `you`:** HP, channel ids, leases, cooldowns, motion state.

**Server only:** nonce, replay keys. No channel ids in public logs.

## 10. Seat loss, tracking, stop and resume

- **Disconnect (non-host):** own holds and revive cancel; a finished call stays made. Cutter drop may void a walking third call once per run (section 3). Within 60000 ms the seat is living. Past grace and unexpired: objective commands answer `ROSTER_UNSETTLED`; walk, solo delay, down window and shutdown credit pause; no failed call, no new attacks. **The round clock runs**. `judgeUnsettled` resolves only the round timeout and the scenario X3 codes; `PARTY_WIPED` and `INSUFFICIENT_ROSTER` wait for reconnect or the expiry batch.
- **Expiry:** retained headcount drops; final quota follows the remaining seats (section 2); caller/cutter restrictions lapse when no other retained seat can take the step; a multiplayer run below 2 fails. Caps stay as at `begin`.
- **Reconnect:** same seat, node, HP; no automatic re-hold.
- **Tracking lost:** holds cancel; immune to new targeting after 2500 ms; an open tell still hits the last known node. A pending solo call still sounds.
- **ALL-STOP:** any seat; holds cancel; walk, delay, down window, clocks freeze. **Resume:** rush/arc tells re-issued at full 1500 ms; a walking third call is voided or resumed (section 3); every stop or host drop that hit a down window which could still be finished (time left > capture + core still needed, less the live hold's progress) tops it up to at least 8000 ms; a window already beyond saving is not extended. Host loss freezes the same way.
- **PREP expiry:** fresh lobby, new nonce.

## 11. No dead states

- **LOBBY / PREP:** host `begin` / `start`. **BREATHER:** ends at 45000 ms.
- **Any play round:** the round clock runs even when the roster is unsettled, so a loss always approaches.
- **Android idle:** a call is legal. Before call 2, unused second rooms exist (3 of them, call 1 takes at most one). After call 2, section 3 proves an unused winning room.
- **Android walking / in vents:** ends by itself in ≤ 3 hops or 5000 ms. **Searching:** 20000 ms. **Solo delay:** 12000 ms.
- **Stunned:** 12000 ms. **Jammed:** kill the spark (one hit; refills 30000 ms apart).
- **Down:** wins the core pull or lapses in 20000 ms into a counted failure.
- **Core out:** nothing expires but the round clock; the shutdown hold can be retried freely.
- **Heroes down:** revive (graph connected) or `PARTY_WIPED`.
- **STOPPED / host paused:** a declared freeze, ended by resume, return, or expiry and promotion. Empty roster: session cleanup.

## 12. Pacing and reachability (measured with engine bots)

Call 2 s + walk ≤ 18 s, a 20 s search after each pull, three calls, finish about 15 s. Targets: ordinary party 90-180 s, solo 120-240 s, real damage, a careful team can win. **If ordinary R3 runs under 90 s, raise the search time first.**

Bots play R3 through public commands (`mimic-haunt.test.js`, 40 seeds per cell; human delays, walking speed, sidestep skill 85/65/40 % and wrong-room picks are guesses, and they never stun on purpose). Median R3 seconds of won runs, damage per hero in R3:

| Seats | careful: win, median, damage | ordinary | sloppy |
|---|---|---|---|
| 1 | 40/40, 121 s, 30 | 40/40, 145 s, 43 | 27/40, 161 s, 64 |
| 2 | 40/40, 109 s, 16 | 39/40, 127 s, 22 | 26/40, 153 s, 43 |
| 3 | 40/40, 110 s, 9 | 40/40, 129 s, 20 | 35/40, 151 s, 36 |
| 4 | 40/40, 109 s, 9 | 40/40, 129 s, 14 | 29/40, 182 s, 49 |
| 5 | 40/40, 112 s, 7 | 40/40, 128 s, 15 | 37/40, 154 s, 44 |
| 6 | 40/40, 110 s, 7 | 40/40, 129 s, 15 | 35/40, 157 s, 41 |
| 7 | 40/40, 113 s, 6 | 40/40, 132 s, 16 | 36/40, 160 s, 43 |
| 8 | 40/40, 110 s, 5 | 39/40, 129 s, 14 | 34/40, 187 s, 53 |

Damage here is per hero in won runs. At 100 seeds: ordinary 97-100 %, sloppy 63-78 %.

**Tune after a real playtest.** A second, independently written bot set (the round 2 reviewer's, 60 seeds, seats 1, 2, 3, 4, 6, 8) agrees on careful and ordinary (60/60; ordinary 117-130 s) but wins 52-60 of 60 with sloppy parties, with damage at 6 and 8 seats low. The sloppy target (60-90 %) is met on the first bot set only; sloppy teams of 2+ may be too easy.

Round 1 changes: hops 6/5/4 s to 8/7.5/7 s, rush 22/18/15 s to 30/27/24 s (solo x1.5), arc 10 s to 20 s, spark cap min(12, seats x (tier+1)) to min(4, seats + tier), second rush node from 5 seats removed.

## 13. Tests (`mimic-haunt.test.js`)

1. Full wins: solo, duo, 3, 8.
2. **Exhaustive proof:** every legal call 1 × call 2 × every failed-try room order; assert an unused crossing room exists before each try, using the engine's own `nextHop`.
3. The winning-rooms table is recomputed from the fixture graph (a layout change fails the test).
4. Every loss code, each also with a seat past grace.
5. Cut at 2999/3000/4500/4501 ms; cut while off vent, during a pull, jammed, stunned; cut before the call sounds.
6. Room used only on finish; cancel, lapse, stale `attemptId`, duplicate ids, 1499/1500 ack.
7. Down window: capture then lapse counts one failure; core at the boundary; timeout/failure tie order.
8. Capture: motion break, stale still sample, wrong node, role conflict at 4+, lapse of restriction on expiry.
9. Shutdown hold: all but one from 3 seats, never fewer than two; a drop below that pauses, never completes; arc damage does not cancel.
9a. Round 1 regressions: concurrent holds; top-up on every late stop/host drop; no waiver on drop or down; no void of a lost try; idle seats (45 s, pauses, solo carry); 1 ms reconnect; lone striker; one stray moving sample; side-by-side revives.
9b. Round 2 regressions: final hold with one seat refusing at 3, 4, 6, 8; capture limit from 4 current seats; empty cancel; host drop with the host as only cutter; partner tracking does not change the give-back; cooldowns freeze with the roster; credit frozen past grace; idle edge on a coarse clock.
10. Stop/host drop/unsettled during a third walk that has not left `spine` voids and spends nothing; on a non-crossing or already-past walk it resumes and still fails; cutter disconnect voids once per run only; tracking loss never voids.
11. Stun freezes walk; tier (stuns + failed calls) changes H; 3rd recovery. `ANDROID_ALREADY_HERE`, the 20000 ms search, restriction holds until expiry.
12. No Volume Down, photo, sound or receipt field exists in any schema.
13. Chunked vs coarse over 50+ seeds (`MIMIC_EQUIV_N`); checkpoint/restore mid-walk; privacy of channel ids.
14. Six hand mutants killed: call-2 rule removed; used rooms reset on failure; no den return; cut lands off vent; lapse not counted; caller may cut.

## 14. Reuse

- `haunt-kit.js`: `createHauntKit`, `createMulberry32`, `freshNonce`, `floorMs`, `validateLayout`, `damageWindow`, `newHold`, `holdResult`, `requireHold`, `holdAck`, `cancelCommand`, `cancelHold`, `expireHolds`, `down`, `revive`, `retelegraph`, `rosterStatus`, `dispatch`, `expireSeats`, `checkpointCore`, `restoreCore`.
- `flood-haunt.js` `nextHop` (confirm its tie-break is ordinal-first, else write the 10 lines locally); `sage-haunt.js` `distMap`, add attacks, suppression, revives; `brute-haunt.js` `judgeUnsettled`.
- `robot-haunts.cjs`: **step order only** (call → arrival → vent cut → proof → core pull, `createTrustedProducer`). Do not import it: it needs a Volume Down receipt, three players, and is not on the kit.
- Host: add `mimic` to the `sage` / `llorona` / `hunter` / `hanged` condition in the `poseUpdate` handler that dispatches `reportMotion` (`host/src/unified-haunt.ts:2323`, find by name); clients may not send it, so leave `reportMotion` out of the mimic client command schema.

## 15. DESIGN DRAFT register

| Choice | Value |
|---|---|
| Vent / den / call rooms | spine / mouth / the other six |
| Call-2 rooms | hall-fork, tribute-door, corner-b |
| Call hold; solo delay | 2000; 12000 ms |
| Cut max hold | 4500 ms (min 3000 OWNER) |
| Hop H by tier | 8000, 7500, 7000 ms |
| Search after a pull | 20000 ms |
| Vent return | 5000 ms |
| Down window; minimum after resume | 20000; 8000 ms |
| Core pull | 3000 ms |
| Arc first / period | 3000 / 20000 ms |
| Rush start / tell / periods | 12000 / 1500 (OWNER ~1.5 s) / 30000, 27000, 24000 ms; solo x1.5; one node |
| Call / capture / core hold cap; captor head start on the core | 5000 / 4500 / 6000 ms; 8000 ms |
| Spark step / attack / refill / cap | 4000 / 6000+1500×(serial mod 3), 6000 / 30000 ms / 4 (solo tier+1) |
| Re-begin; shutdown hold cap | 3000; 20000 ms |
| Round limits | 300000 / 300000 / 360000 ms |
| Idle seat (3+ seats) | 45000 ms |
| Final hold at 3+ seats | all but one non-idle seat, at least 2 |
| Capture limit (neither caller nor cutter) | from 4 retained seats |
| Strikers needed to stun with 2+ seats | 2 |
| Stray moving samples that pass | 1 per 1500 ms |

## 16. Open owner questions (default is what gets built)

- **O-1** Call-2 restricted to three rooms so no team can strand itself. **Default: yes.**
- **O-2** Failed third call sends it to the den. **Default: yes** (needed for the proof).
- **O-3** Does a lapsed down window count as a failed third call? **Default: yes.**
- **O-4** Add the 3rd-recovery loss, not listed in the proposal? **Default: yes** (RULING).
- **O-5** Should "copies your route" do more than an echo in solo? **Default: no.**
- **O-6** Vent at `spine` and not the sandbox `corner-a`. **Default: yes.**

## 17. Kit gaps (local to the engine)

Walking boss with pause/void, search countdown, hold with minimum and maximum length, delayed noise, paused overlap credit, per-actor cooldown.

## Shared replacement text (copied from H2-01) · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with the numbered sections above, the sections above win: objective holds are not cancelled by HP damage; call, breaker, capture, core and shutdown holds are all concurrent (first finish wins; §3, §4), as are revives; seats are not moved to hall at round start; hold caps, cooldowns and timer pauses apply as stated above.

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
