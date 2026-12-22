# H0-04 Scarecrow "Don't look away" · SPEC (Wave 15) · slug `scarecrow`

**Status:** engine built (`gameplay-dev/minotaur/scarecrow-haunt.js` + test); host wiring and two-phone check open. **Tags:** SOURCE (cited line), LOCKED (owner), OWNER-A (PROPOSALS.md §2 Proposal A plus its shared rules, approved 21 Dec 2026), RULING (WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number or rule without another tag is DESIGN DRAFT, flow steps included.

**Scenario id** `H0-04.dont-look-away` (DESIGN DRAFT: no slice exists). **Definition** `campaign.tribute-is-due.draft` (the shared infrastructure definition every haunt uses; `campaign.scarecrow.draft` does not exist). **Source:** L02:269, name only.

**Core loop:** someone keeps the camera on it so it cannot move; eyes last 8 s, so the watch is passed on; others cut three knots and pull the straw heart.

**Owner shared rules (PROPOSALS.md, approved):** Boss Health 200 party / 100 solo; hits do 20; downed friend 3 s revive (locks). Where Health does not win the fight it is only a progress bar. Every boss attack is warned about 1.5 s ahead and attacks are staggered. Everyone down = loss, plus this haunt's listed loss. With 2+ players, winning always needs two people doing different jobs. Solo is announced as "solo: hard" before the start. All use `haunt-kit.js`: phases, held buttons, revive, private per-phone screens, ALL-STOP.

## 1. Fiction (flavor only)

A harvest scarecrow wants to reach the field gate. It only moves when nobody is looking.

## 2. Roles, nodes, info

| Role | What they do | Tag |
|---|---|---|
| Watcher | the one seat whose phone currently holds the watch | OWNER-A |
| Reapers | `cut` the three knots at the scarecrow's room | OWNER-A |
| Crow-shooers | any spare seat strikes crows | OWNER-A |

Roles are not fixed; a seat is whatever it is doing now.

- **Scarecrow path:** starts `mouth` → `spine` → `hall-fork` → `hall` (**field gate**). **Crows** spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`; every playable node needs a bound position (`setPositions`), else `INVALID_LAYOUT`.
- **No secrets.** Each seat's `you` adds its own eye time, gaze-on-target flag, HP and hold ids. Gaze pose is never public.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (OWNER-A)

After the player's watch of at least 4000 ms (held time) ends, the scarecrow stays **rooted** 6000 ms; rooted counts as watched for cutting and pulling. Dash, cut, look back.

## 3. Gaze (host-derived, never client-claimed)

### Pose contract (read from the phone and host code, 21 Dec 2026)

**Sender (exists today).** `native-urp/phone/Assets/Scripts/Network/MinotaurClient.cs:1553-1581` `PumpPose` emits socket event `poseUpdate` `{frameId, position:[x,y,z], rotation:[x,y,z,w], trackingState:"tracking", timestampMs}`.

- **Rate:** checked every 100 ms (`poseIntervalSeconds`, :242). Sent when the phone moved more than 2 cm or turned more than 1° since the last send, so about 10 per second while it is moving. A phone held still sends only the **1000 ms heartbeat** (:243-244, `PoseHeartbeat` :1548-1551; Scarecrow is not in its 250 ms list, and no phone change is needed).
- Sent only while joined, a room package is held, tracking is `tracking` and the room is aligned. **No phase gate on the phone.** While tracking is lost or limited the phone sends no pose; it sends the `trackingState` command instead (:1555).

**Host.** `host/src/unified-haunt.ts:2147` `socket.on('poseUpdate')` accepts it from a joined seat in any phase (strict schema :575-581; a wrong `frameId` answers `FRAME_MISMATCH`, :2158-2167). It moves the seat's node in PREP, R1, BREATHER_1, R2, BREATHER_2, R3 (`moving`, :2267) and calls `haunt.reportPose` only in R1-R3 (:2320). Line numbers are from today's working tree, which another lane is editing: find by name.

**Frame and forward.** `rotation` is already in the room-package frame: right-handed, +X right, +Y up, camera forward = local **-Z**. The phone does the Unity (left-handed, +Z forward) conversion itself (`Runtime/RoomLocationPoseSource.cs:146-180`, `Spatial/RoomPackageV2.cs:305-326`), so the host must not flip or convert anything. With `q = (x,y,z,w)`, reject a length outside 0.9-1.1, else normalise, then

`forward = ( -2(xz + wy), -2(yz - wx), -(1 - 2(x² + y²)) )`

(identity looks along -Z; +90° about +Y looks along -X). **Do not copy the host's sidestep vector** at :2215-2216: it is +Z (backward) and only harmless there because it takes an absolute value. `positions[nodeId]` is `[x,y,z]` in the same frame (`positionsFromPackage`, :594-600).

**Smallest host change** (owner of `host/`, not the engine coder; the usual new-haunt registration is separate and includes being a `WAVE13_COMMANDS` haunt whose view exposes `attacks`): insert between the end of the `if (moving && !haunt.isHostPaused())` node-move block (:2307) and `const isStill` (:2309), outside `isPlayPhase`:

```ts
if (hauntType === 'scarecrow' && moving && !haunt.isHostPaused()) {
  haunt.reportPose(entry.playerId, { position: sample.position, rotation: sample.rotation, trackingState: sample.trackingState }, t);
}
```

Nothing changes in the non-tracking early return (:2178-2186): it and the `trackingState` command both reach the kit's `setTrackingState`. The engine clears that seat's gaze sample and watch in `onSeatStateChanged(p, ctx)` when `ctx.change === 'tracking'` and `p.trackingState !== 'tracking'` (the host also calls `setTrackingState('tracking')` on every good sample; that must not clear), and on disconnect and ALL-STOP.

**Engine input:** `reportPose(pid, {position, rotation, trackingState}, serverArrivalMs)`. No `reportGaze` or `reportMotion` verb exists for this haunt; client timestamps are ignored (RULING).

**Only a real phone can confirm:** that `forward` points where the real camera points once the room is aligned (no mirrored or swapped axis on that device and `LastFrameConvention`); how large the alignment's heading error is against the 25° cone; that the AR camera is found (without one the phone sends a valid position with an identity rotation, :146-180, i.e. always looking -Z); how often a hand-held "still" phone actually sends; and how the cone feels in a real room.

`angle` = horizontal (XZ) angle between `forward` and the vector from the phone to the scarecrow node's bound position. The phone draws the scarecrow exactly at that position, so what the player aims at is what the host tests.

A sample is **on target** when all hold (DESIGN DRAFT; the constants are calibration knobs for the two-phone test):

- `trackingState === 'tracking'` and `rotation` present;
- phone's logical node is the scarecrow's node or 1 hop from it;
- `|forward.y| <= 0.7` (not floor or ceiling). Within 1.5 m horizontal distance the **downward** limit is skipped (positions are at floor height, so aiming at its feet from 1.4 m high must count); the angle test still applies, so looking away, or at the ceiling, never counts;
- `angle <= 25°` to take the watch, `<= 32°` to keep it. Both are half-angles. Under 0.75 m horizontal distance both become 60°; under 0.30 m the angle test is skipped.

A seat **qualifies** when: last sample on target and at most **1500 ms** old (`GAZE_STALE_MS`; it must exceed the phone's 1000 ms still heartbeat or a steady watcher flickers), able (connected, up, tracking), not busy (no cut, pull or revive), not blinded and not owing a look away.

### The watch and the 8 s handover

- Exactly one seat holds the watch. While holding, `eyeMs` grows. Other seats looking do not burn eye time.
- **Total watching counts too:** once a seat has watched for **8000 ms in all since its last real turn**, it owes the same turn, even if its eyes rested in between (a propped phone cannot be rested by ALL-STOP, a blip or a teammate taking the watch).
- A **blinded seat must really turn its camera once**: a later pose at least **32°** (any direction, tilt included) from where the camera pointed when the eyes gave out. A missing, late, stale, bad or wiped pose, a reconnect, a tracking blip, ALL-STOP or the scarecrow leaving the cone is **not** a look away, so a propped phone cannot be an eternal Watcher (DESIGN DRAFT). The flag resets only at a round start.
- Poses are forgotten at every round start and safety freeze: virtual time stands still there, so an old sample would look fresh. A bad sample replaces a good one.
- The holder keeps it until they stop qualifying. At that same millisecond it passes to the qualifying seat that has been on target longest (tie: lowest pid). If none, the scarecrow is **unwatched**.
- **At `eyeMs == 8000`** (OWNER-A) the holder is **blinded** that millisecond. If a successor already qualifies, the handover is at that same ms with no gap and no creak.
- `eyeMs` resets to 0 and blinding clears only after **4000 ms** continuous not holding the watch. Looking away for less does not refill it.
- **Taking the watch costs 1000 ms** of eye time at once, which also pays for its first 1000 ms: `eyeMs` = eye time before this watch + max(1000, time held). Eight quick glances blind a seat.
- A cut, pull, shoo-strike: cut and pull make a seat busy (drops the watch); a strike or sidestep does not.
- Timers: the engine schedules both the 8000 ms expiry and each sample's 1500 ms staleness, so chunked and coarse advance agree. At a tie, expiry runs before the incoming sample.

## 4. Scaling, 1 to 8 players

| N at begin | Progress bar | Crows per volley (`max(1, min(3, N-2))`) | Volley every | Knot cut | Heart pull | People needed at once |
|---|---|---|---|---|---|---|
| 1 | 100 LOCKED (-25 per step) | 1 | 16000 ms | 4000 ms OWNER-A | 4000 ms | 1 (rooted) |
| 2 | 200 LOCKED (-50) | 1 | 12000 ms | 4000 | 5000 | 2: watch + cut/pull |
| 3 | 200 | 1 | 12000 | 4000 | 5000 | 2 + 1 shooer |
| 4 | 200 | 2 | 12000 | 4000 | 5000 | 2 + 2 |
| 5-8 | 200 | 3 | 12000 | 4000 | 5000 | 2 + rest |

Pacing numbers by size (DESIGN DRAFT, tuned with engine bots):

| N | Knot lock | Shriek blind | Hop impact to next creak | Broken hold keeps its credit |
|---|---|---|---|---|
| 1 | 24000 ms | 1400 ms | 1000 ms | no |
| 2 | 24000 | 1400 | 6000 | **yes** (knot and heart) |
| 3-8 | 31000 | 4400 | 1500 | no |

**Too many eyes (R3 only, review r1 ruling): two may stare; a third pair of eyes makes it lash out.** While 3 or more seats are on target (the Watcher plus seats that could take the watch), that time adds up. After **7500 ms** in total (**5000 ms** for 6 or more seats) it lashes: a public 1500 ms room tell (`kind: 'lash'`) for every hero in the scarecrow's room or one hop from it, 20 damage, sidestep in the last 500 ms; pull is immune. It does not move the scarecrow, does not end a cut, cannot be cancelled by watching, and the total restarts. The total waits while fewer than 3 stare or the roster is unsettled, and restarts each round. Solo and duo cannot trigger it.

Damage does not scale: scythe 20 (LOCKED), crow 10 damage / 20 HP (LOCKED swarm). Spare seats may cut at the same time (first finish wins) or queue to relieve the Watcher.

## 5. Round flow

Kit phases as standard; positions carry over (RULING). `start` needs gaze-ready seats (at least one tracking pose with a valid `rotation` since `begin`): 1 in solo, 2 in multiplayer, else `NO_GAZE_POSE` (the message says how many are ready; PREP has no clock, so a late phone can still join in). Only `start` checks this. The lobby shows which phones are gaze-ready. Other seats can cut, pull and shoo but never hold the watch.

- **R1** (teaches strike, sidestep): 3 crows. Clear = all dead.
- **R2** (teaches the watch): 4 crows (2 then 2) and the scarecrow, rooted 8000 ms at entry, with **one practice knot**. Reaching the gate only sends it back to `mouth`. Clear = crows dead and practice knot cut.
- **R3:**
  1. **t+0** scarecrow at `mouth`, rooted 8000 ms grace. Gate count 0, knots 0.
  2. Cut knot 1, 2, 3. Each: `beginCut` at its node, 4000 **credited** ms; credit accrues only while watched (or solo rooted) and pauses otherwise. A finished knot is permanent.
  3. **Heart:** after knot 3, `beginPull`, same watched-credit rule. `finishPull` wins.
  4. **Shriek** (R3 only). When a knot is cut, every root ends and every seat is blinded (1400 ms solo and duo, 4400 ms for 3+). The blinding neither adds nor resets eye time (the 4000 ms not-holding refill keeps running). With 1400 ms a phone still held on target cancels the creak; with 4400 ms one hop always follows and a second is stopped only by phones on target when eyes open.
  5. **Tight knots** (R3 only). The next knot, or the heart after knot 3, unlocks **24000 ms** (solo, duo) or **31000 ms** (3+) after the last cut (public countdown; `beginCut` / `beginPull` answer `KNOT_LOCKED`). DESIGN DRAFT, tuned by sim.

## 6. Movement, attacks, pressure

- **Creak and hop:** the instant it is unwatched (after any grace/root), a public 1500 ms creak (OWNER-A warning, 1.5 s shared rule) naming the next node. Watched before impact → cancelled, nothing happens (OWNER-A: cannot move while watched); the next creak is a fresh 1500 ms. At impact it moves one node and **scythes**: every hero in the node it left or the node it entered takes 20. Sidestep in the last 500 ms evades; leaving both nodes evades. While still unwatched the next creak starts 1000 / 6000 / 1500 ms after impact (solo / duo / 3+).
- A hop ends every cut and pull (the target left) and advances the attempt id. In a duo only, the knot (or heart) stays frayed: the next hold starts with the best credit banked (`frayedMs`), reset at each cut.
- **Gate:** entering `hall` adds 1 to the gate count. It returns to `mouth`, rooted 5000 ms. Knots stay cut. **Third time loses** (OWNER-A).
- **Crows** (OWNER-A: peck the Watcher): a volley dives at the current Watcher (if none, rotate the **public roster** of connected, standing seats, not the same twice running; a dive at a seat that is not tracking is told like any other but cannot hurt, so targets never show who lost tracking. Immunity no longer withdraws a dive already told). Each crow has a public 1500 ms dive tell, staggered 700 ms apart (first volley 8000 ms into R3; R1/R2 crows dive 2000 ms after spawn); hit = 10 if the target has not sidestepped. The volley's own dive is the first peck; each crow's 6000 ms clock starts at its first impact. A crow lives until struck (20 damage once or punch twice), pecking again every 6000 ms; live cap = volley size. Any hero within 1 hop of the crow's target may strike it. Crows do not break the watch by damage (RULING: damage cancels no hold).
- **Scarecrow cannot be struck:** `BOSS_IMMUNE`. No stun, no recovery (see §12).
- **Holds:** cut cap 20000 ms, pull cap 8000 ms, lease 1500 ms, 3000 ms re-begin cooldown after any end. The cooldown does not start when a hold ends because of ALL-STOP, host loss or an unsettled roster. Cut is damageable and survives damage. Pull is the committed channel: immune to scythe and crows.
- **All-blind safety:** if no connected living seat has tracking, no new creak, hop, volley or peck starts, and the knot-lock countdown waits. A creak or dive already open still resolves against last known nodes until immunity at 2500 ms.
- **Room tells** (the scythe: `nodeIds` = the node left and the node entered; crows stay targeted). A room tell is one attack record `{id, kind, nodeIds, hitAt, evaded:[]}` with no `targetId`. Any able hero in a named node may `sidestep` in the last 500 ms; that adds them to `evaded` for that attack only and never cancels it for others. At impact it hits every damageable hero in a named node who is not in `evaded`. In a seat's own snapshot, a room tell naming that seat's node also carries `targetId: <that seat>`, so the host's existing physical-sidestep check (`unified-haunt.ts` ~2399-2426, reads `attacks[].targetId` / `hitInMs`) works unchanged. Public views never carry that field.
- **Revive** 3000 ms, 50 HP (LOCKED).

## 7. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `SCARECROW_UNSTUFFED` | `finishPull` accepted | last |
| `ROUND_TIME_UP` | 300000 ms R1/R2; R3 300000 party, 360000 solo (stall backstop) | 1 |
| `PARTY_WIPED` | zero living seats | 2 |
| `INSUFFICIENT_ROSTER` | retained below 2 (multiplayer) after expiry | 3 |
| `SCARECROW_AT_GATE_X3` | third gate arrival | 4 |

## 8. Commands

All carry `commandId` + `stopGeneration`; kit envelope errors apply. Order: `PLAYER_DOWNED`, phase, attempt, node, state.

| Command (payload) | Phase | Errors |
|---|---|---|
| `begin` (host) | LOBBY | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start` / `skipBreather` / `resume` (host) | kit | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED, NO_GAZE_POSE |
| `allStop`, `trackingState{state}`, `holdAck{channelId}`, `cancel{channelId}` | any | INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION |
| `move{toNodeId}` | PREP..R3 | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem` / `dropItem` | kit | ITEM_UNAVAILABLE (no items) |
| `strike{targetId, weapon?}` | R1-R3 | NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING, BOSS_IMMUNE |
| `sidestep{}` | R1-R3 | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}` / `cancelRevive{}` | R1-R3 | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_CHANNELLING, NO_ACTIVE_REVIVE |
| `beginCut{attemptId}` | R2, R3 | STALE_ATTEMPT, WRONG_NODE, KNOTS_DONE, KNOT_LOCKED, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishCut{attemptId, channelId}` | R2, R3 | STALE_ATTEMPT, STALE_CHANNEL, HOLD_TOO_SHORT, ROSTER_UNSETTLED |
| `beginPull{attemptId}` | R3 | as beginCut (incl. KNOT_LOCKED), plus KNOTS_REMAIN |
| `finishPull{attemptId, channelId}` | R3 | as finishCut |

Revives of one friend run side by side (no `ALREADY_REVIVING`): the first to finish wins and the others are dropped with no error and no second revive, so one seat cannot squat a revive. This overrides the shared text's "no other revive on that target". Attempt ids keep counting across rounds and never repeat within a run.

`finish*` requires credit ≥ duration; being watched at the finish instant is not also required. A cut that finishes advances the attempt id and ends other cuts.

## 9. Views

| Viewer | Sees |
|---|---|
| Public / TV | phase, roster, scarecrow node, watched/unwatched/rooted, Watcher id, the Watcher's remaining eye time (`eyeLeftMs`, null with no Watcher), `crowded`, `lashInMs`, lash tells, creak and dive tells, knots, knot-lock countdown, gaze-ready seats, progress bar, gate count, crows, holds by player |
| Watcher and others, own `you` | + own `eyeMs`, blinded, `lookAway`, rest remaining, `onTarget`, `watching`, HP, hold ids and credit |

No hidden information exists. Raw pose, position and rotation never appear in any view or log.

## 10. Seat loss, reconnect, ALL-STOP, tracking

- **Disconnect:** holds end and the watch passes at that ms. Reconnect keeps identity and `eyeMs`/blinded (rest accrues while away); needs a fresh pose sample to qualify.
- **Unsettled roster:** scarecrow, crows, cut/pull credit and eye timers freeze; objective commands answer `ROSTER_UNSETTLED`; no gate count. `judgeUnsettled` resolves only the round timeout and `SCARECROW_AT_GATE_X3`; `PARTY_WIPED` and `INSUFFICIENT_ROSTER` wait for reconnect or the expiry batch.
- **Expiry:** remove seat; crow and volley sizes stay at N. Below 2 retained = loss.
- **ALL-STOP / host loss:** watch cleared, poses forgotten, holds cancelled, `eyeMs` frozen. An open creak or lash is **kept** and, on resume or thaw (reconnect or promotion), told again for the full 1500 ms **once per attack**; a later pause of the same attack leaves only the time it had left. Neither is a way to stop a hop. After ALL-STOP the crow dives are told again too. With no creak open, the scarecrow is rooted 3000 ms so phones can re-aim (not solo-only). (Changed by the review r1 ruling; before, the creak was cancelled and it was always rooted.)
- **Tracking lost/limited:** that seat drops the watch and holds at once (a creak may follow); immune to damage after 2500 ms; an open tell still hits the last node before that (RULING).

## 11. Why nothing can stick

- **Loss path:** every play phase has a round timer. The round clock pauses only for ALL-STOP, host loss or an empty roster. It keeps running while a roster is unsettled, and `ROUND_TIME_UP` can still fire then. Pauses end by resume, reconnect or expiry batch. All-blind stops new attacks but **not** the round timer, so tracking that never recovers ends in `ROUND_TIME_UP`.
- **Legal move:** an able hero can always move; the scarecrow is at one of 4 path nodes, all connected; no move is refused.
- **Cutting is always possible:** multiplayer needs two able seats; if only one is able they revive (or the run ends by timer, wipe or gate). With two able seats, A watches and B cuts for 4 s; A's 8 s covers it; then they swap while the other rests 4 s. Worst gap at handover is zero when the successor is already aiming.
- **Duo eye arithmetic:** A watches 8 s, B takes over; A cuts while B watches; no seat is ever required to watch while blinded.
- **Solo:** watch ≥4000 ms → root 6000 ms → cut 4000 ms; 2000 ms spare. The player at `corner-*` can still walk to the path. Eyes rest during the root and cut, so they refill.
- **No solo carry** (multiplayer): a watcher cannot cut, a cutter cannot watch, and there is no root.

## 12. Contradictions settled

1. **Shared "Hits do 20 / stun 50 in 5 s" vs a boss beaten only by knots.** The proposal's shared rule allows Health as a progress bar, so the bar moves only by knots and heart; strikes answer `BOSS_IMMUNE`. A stun would root it without a Watcher.
2. **"Cannot move while watched" vs "every attack is warned 1.5 s".** The creak is the warning and watching cancels it.
3. **RULING recovery-X3:** not applicable (no stun). The loss is OWNER-A's three gate arrivals.
4. **Shared text's 2+1500 ms support spawns and N-refill:** replaced by crow volleys (OWNER-A crows).

## 13. Reuse

`haunt-kit.js`: `createHauntKit` (`rosterGate:true`, `judgeUnsettled`), `newHold / requireHold / cancelHold / holdAck`, `retelegraph`, `setTrackingState`, `validateLayout`, `freshNonce`, checkpoint helpers. `setPositions` (as `golem-haunt.js:2119`); engine `reportPose` with a 1500 ms gap rule (pattern only: (`hunter-haunt.js:323-345`, `brute-haunt.js:321`)); `runRevive` and `judgeUnsettled` (`brute-haunt.js`). Host: the one branch in §3.

## 14. Tests

1. Gaze math table: angles 24/26/31/33°, the 60° ring at 0.30-0.75 m, the skip under 0.30 m, pitch limit, 2 hops away, missing or bad-length rotation, identity and +90° yaw forward vectors, 1499/1501 ms staleness; a 1000 ms-heartbeat stream holds the watch without a gap.
2. Eye limit: watched at 7999, blinded at 8000; handover same ms with successor (no creak); creak without; 3999 ms rest does not refill, 4000 does; blink does not refill; the 1000 ms take charge (8 glances blind); shriek; `KNOT_LOCKED` at 23999/24000 (solo, duo) and 30999/31000 (3+); `NO_GAZE_POSE` solo/multi with one phone lacking rotation; all-blind lets an open creak resolve.
3. Creak cancelled by watch; hop damage on both nodes; sidestep.
4. Knot credit pauses unwatched, resumes; 3999 finish refused.
5. Full wins N=1, 2, 3, 8 with damage above zero; every loss code.
6. Duo: one seat's inputs alone never cut a knot.
7. Every command error; client cannot send any gaze verb.
8. Disconnect/expiry of Watcher and cutter; unsettled freeze; ALL-STOP and host drop mid-creak (told again); all-blind freeze.
9. Crows: target follows watch; shoo; punch twice.
10. No raw pose in any view or log.
11. Chunked vs coarse over 50+ seeds with pose stream (`SCARECROW_EQUIV_N`); restore mid-R3 keeps eye and credit state.
12. Six hand mutants, each killed.

**Host test:** a `poseUpdate` in PREP makes the seat gaze-ready and `start` succeeds.
13. Device check (manual, two real phones): the "only a real phone" list in §3. Do not offer this haunt live until it passes.

## 15. Open owner questions (default is what gets built)

- **O-1** Is a 25° cone right? **Default: yes**, tune on device.
- **O-2** May one look through walls from the next room? **Default: yes** (1 hop).
- **O-3** A player who cannot aim a phone (accessibility)? **Default: they reap and shoo; no alternative watch.**

## 16. Pacing (engine bots)

The tables below the line are the older abstract sim, kept for comparison.

After review r1, 100 seeds per cell: wins, R3 median, R3 damage per hero. Engine `scarecrow-haunt.js`, bots in `wave15/_scratch/scarecrow-fix/` (`bots.cjs`, `mine.js`; both now read the live revive list before starting a revive, or every spare seat starts the same revive in one tick).

**Builder bots, relay (one watcher, one called backup)**

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 1 | 100%, 115 s, 8 | 99%, 123 s, 19 | 79%, 129 s, 53 |
| 2 | 100%, 98 s, 0 | 100%, 102 s, 5 | 75%, 131 s, 90 |
| 3 | 100%, 113 s, 3 | 100%, 117 s, 24 | 66%, 130 s, 80 |
| 4 | 100%, 113 s, 3 | 100%, 116 s, 25 | 86%, 130 s, 83 |
| 5 | 100%, 113 s, 3 | 100%, 116 s, 23 | 87%, 128 s, 82 |
| 6 | 100%, 113 s, 3 | 100%, 117 s, 24 | 89%, 129 s, 84 |
| 7 | 100%, 113 s, 3 | 100%, 117 s, 25 | 93%, 127 s, 80 |
| 8 | 100%, 113 s, 3 | 100%, 117 s, 25 | 88%, 128 s, 76 |

**Builder bots, crowd (every free phone stays on the scarecrow)**

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 1 | 100%, 115 s, 8 | 99%, 123 s, 19 | 79%, 129 s, 53 |
| 2 | 100%, 99 s, 0 | 100%, 105 s, 7 | 92%, 132 s, 74 |
| 3 | 100%, 113 s, 8 | 100%, 116 s, 67 | 82%, 122 s, 103 |
| 4 | 100%, 113 s, 14 | 97%, 117 s, 111 | 74%, 122 s, 160 |
| 5 | 100%, 113 s, 15 | 100%, 117 s, 116 | 83%, 124 s, 184 |
| 6 | 100%, 113 s, 28 | 98%, 121 s, 173 | 85%, 131 s, 249 |
| 7 | 100%, 113 s, 27 | 98%, 125 s, 178 | 87%, 131 s, 246 |
| 8 | 100%, 113 s, 27 | 100%, 122 s, 174 | 90%, 135 s, 239 |

**Reviewer bots, relay**

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 1 | 99%, 111 s, 12 | 99%, 116 s, 25 | 64%, 114 s, 65 |
| 2 | 100%, 97 s, 5 | 100%, 107 s, 20 | 61%, 135 s, 93 |
| 3 | 100%, 113 s, 3 | 100%, 115 s, 25 | 57%, 133 s, 89 |
| 4 | 100%, 113 s, 3 | 100%, 115 s, 25 | 59%, 128 s, 92 |
| 5 | 100%, 113 s, 3 | 100%, 116 s, 26 | 62%, 129 s, 93 |
| 6 | 100%, 113 s, 4 | 100%, 115 s, 26 | 61%, 130 s, 89 |
| 7 | 100%, 113 s, 4 | 100%, 115 s, 26 | 67%, 129 s, 84 |
| 8 | 100%, 113 s, 3 | 100%, 115 s, 29 | 68%, 124 s, 83 |

**Reviewer bots, crowd**

| Seats | careful | ordinary | sloppy |
|---|---|---|---|
| 2 | 100%, 98 s, 5 | 100%, 106 s, 20 | 74%, 129 s, 75 |
| 3 | 100%, 113 s, 9 | 99%, 115 s, 65 | 86%, 122 s, 92 |
| 4 | 100%, 113 s, 17 | 95%, 115 s, 109 | 70%, 121 s, 148 |
| 5 | 100%, 113 s, 16 | 93%, 115 s, 118 | 75%, 122 s, 174 |
| 6 | 100%, 113 s, 25 | 94%, 116 s, 159 | 81%, 122 s, 234 |
| 7 | 100%, 113 s, 25 | 97%, 116 s, 166 | 84%, 124 s, 251 |
| 8 | 100%, 113 s, 24 | 100%, 116 s, 168 | 90%, 123 s, 261 |

**Numbers changed after review r1:** crowd lash added at 6500 ms (review's figure) and raised to **7500 ms** for 3-5 seats (at 6500 the reviewer's ordinary crowd won 84 of 100 at 5 seats); 5000 ms for 6+. Pitch limit skipped downward within **1.5 m**. No other number changed.

**Outside the target:** a sloppy **duo** crowd wins 92% with the builder bots (the lash needs 3 seats; 74% with the reviewer's). Sloppy relay is 93% at 7 seats with the builder bots and 57% at 3 with the reviewer's (relay was not to be made harder). Sloppy crowds of 3-8 are 70-90%. A crowd that never learns takes heavy damage at 6-8 seats (about 170 ordinary, 245 sloppy, with revives); how real parties hold phones is a playtest question.

---

### Older abstract sim (pre-engine)

`wave15/_scratch/spec-edit/scarecrow.cjs`, 200 seeds; hero walking, reaction and attention are guesses; crows are not modelled. The engine's bots must confirm.

| Seats | careful: win, median | ordinary | sloppy | scythe damage per hero |
|---|---|---|---|---|
| 1 | 200/200, 120 s | 200/200, 134 s | 194/200, 150 s | 29-37 |
| 2 | 200/200, 92 s | 196/200, 93 s | 139/200, 118 s | 30-40 |
| 3-8 | 200/200, 92 s | 200/200, 93 s | 200/200, 95 s | about 30 |

The duo is the fragile size: it rests on handing the watch over before a cut.

## Shared replacement text (wave shared rules) · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with the sections above, sections 1-15 above win: cut and pull holds are not cancelled by HP damage; cuts are concurrent; seats are not moved to hall; the boss cannot be struck or stunned; crow volleys replace swarm spawning; round timers are those in section 7.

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
