# H6-02 Camazotz bat-vampire · "Light the Ritual" (Vampire, silence ritual) · slug `camazotz`

**Status** — Wave 14 worker spec, written BEFORE the engine. New engine, no draft existed. Everything not in the source is DESIGN DRAFT with a one-line reason. Overseer rulings (WAVE14-BRIEF.md) and owner locks stand. **r1 fixes applied**: see "Overseer rulings r1" (before "Shared replacement text"); sections 3-7, 9 and 10 below are updated to match the engine. **r2 fixes applied**: see "Review r2 fixes" (after the r1 rulings).

**Evidence** — L02 336, 338, 341-342 (H6 section: "Camazotz variant (H6-02): light ritual at the vent — one player holds light on him 3s × 3, while teammates stay silent (any scream resets the count — logged) and hold off bat swarms"; "silence is the arena rule for H6-02: whisper ~3m / talk ~6m / scream whole house — a scream resets the light count"; "H6-02 solo: light holds are 2s × 3"; "Game must say 'solo: hard'"), ROSTER.md line 74 (§1 locks, §3 blocks), slice `H6-02.light-ritual` in `gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs:4` (`durationMs: 3000`, `roles: {vent: 'mouth'}`, `swarmAI: false`, status DESIGN DRAFT), `runtime.cjs:70` (the client-asserted DEV `scream` command: NOT used here). Patterns copied: llorona-haunt.js (credit hold, attempt ids, damage window, judgeUnsettled, stillness proof), darkness-haunt.js (tracking-blip ruling, staggered beats). Scenario id is the slice id: `H6-02.light-ritual`.

## 1. Fiction (flavor only)

A bat-vampire hangs in the vent of the house and the dark around him is full of wings. He is folklore, treated as a monster of the old stories and not as a god to be mocked: the "light ritual" in this game is invented for play and is not any real rite, prayer or practice, and no real belief is punished. The party kindles a small light under him three times. He hates the light and he hears everything. A shout fills the house, the flame gutters and the swarm wakes; so the party keeps still, keeps the light alive and keeps the bats off the vent. Nobody wins by killing him.

## 2. Setup, roles and private information

- Scenario id `H6-02.light-ritual`, definition `campaign.tribute-is-due.draft`; the lobby default game type is a compatible default only. Playable nodes only (the seven kit nodes). Layout validated at `begin` (INVALID_LAYOUT).
- Nodes used: **vent = `mouth`** (slice `roles.vent`; Camazotz hangs here and never moves), bats spawn in repeating `corner-a`, `corner-b`, `spine` order (shared rule). `mouth` is a leaf whose only exit is `spine`: the vent is guarded from `spine` (one hop) or from `mouth` itself.
- Roles are simultaneous and public: **light holder** (one live light hold at `mouth`), **warden** (an able hero other than the holder at `mouth` or `spine`, the bat hunter), **silent team** (every living connected seat, holder included, whose microphone proof is current). Roles are tasks, not seats.
- **Private information**: only each viewer's own meters (HP, Sanity), inventory (always empty), hold id and lease, and microphone proof state (`you.mic`). There are NO hidden roles, lies or schedules: every cadence is deterministic and public, and seed and nonce only name the run. Nothing about another seat's microphone proof beyond the public aggregate is shown.
- Min seats 1, max 8. Host `begin` locks 1-8 seats, all connected. Retained seats below the minimum after expiry -> `INSUFFICIENT_ROSTER` (never converted to solo).

### Solo rule (declared at lobby and at `begin`, before the haunt starts)

`soloNotice: "solo: hard"`, `soloHard: true`. One seat: boss HP 100 (vestigial), 100 HP, 100 Sanity, **light holds are 2000 ms x 3** (L02:342). The lone hero is holder, warden and silent team at once: the warden requirement is waived solo (there is no second seat), and the swarm is never smaller than 3 live bats, so per hero the pressure is the highest of any party size; the vent gap is longer (section 4). Multiplayer never uses these shortcuts: **no solo carry**, every multiplayer win needs the holder AND at least one other seat acting as warden while ALL seats prove silence (2+ simultaneous roles); a dropped role pauses or resets credit, it never auto-completes.

| Seats at begin | Light hold | Warden needed | Min retained seats |
|---|---|---|---|
| 1 | 2000 ms x 3 | no (the lone hero) | 1 |
| 2-8 | 3000 ms x 3 | yes: an able non-holder within 1 hop of `mouth` | 2 |

## 3. Microphone contract (`reportSound`, DESIGN DRAFT, overseer ruling)

The microphone producer is **Track B follow-up work**; the engine only defines the verb. The phone measures RMS loudness locally and sends about 4 samples per second: `reportSound{commandId, stopGeneration, level, sampledAtMs}`, `level` a finite number in [0,1], `sampledAtMs` a non-negative safe integer (telemetry only).

- **Trust the phone.** Like `reportMotion`, `reportSound` is client-asserted. The server cannot hear anything; it only enforces what the phone says and, above all, demands PROOF of silence. A phone that lies (always `level` 0) cannot be detected. The engine applies ONE threshold, `LOUD_LEVEL = 0.6` (DESIGN DRAFT): `level >= 0.6` is loud. All freshness is judged on the server's receipt time (virtual `vt`); `sampledAtMs` is never an ordering token or a clock.
- Telemetry rules: bypasses the replay table (kit telemetry list, own per-player window); `INVALID_COMMAND` unless `level` is a finite number in [0,1] and `sampledAtMs` is a non-negative safe integer. A tracking-lost seat is refused by the kit envelope (`TRACKING_LOST`) like every other action, so it cannot refresh its proof (fail closed: covering the camera never exempts a seat). Returns `{recorded, loud}` (`recorded:false` only when there is no campaign). A downed seat's samples are kept (so a revive mid-hold finds it already proven); its loud samples reset nothing and wake nothing.
- Required seats for a hold: every living (not downed) seat, the holder included. A **disconnected seat still inside grace is required and counts as unverified**, so it blocks the finish; credit pauses (not resets) while it is gone. A disconnect during a live light counts as ONE loud event (credit to 0, scream penalty rules). Once the host expires the seat it is no longer required. A downed seat is not required.
- **Loud sample** (`level >= 0.6`): always applies. From any required seat during a LIVE light hold it resets that hold's CREDIT to 0 at once (the hold itself stays live). It also clears that seat's proof until its next quiet sample (a loud sample is never proof). Completed holds stay banked (default, O-1). It counts as a scream for the penalty below.
- **Quiet sample** (`level < 0.6`): proves the seat for 1000 ms from its receipt vt. There is no ordering and no staleness test: a delayed, replayed or reordered `sampledAtMs` can neither refresh nor lock out a seat.
- **Proof of silence**: a seat is *verified* at time `t` iff it delivered a quiet sample at receipt time `s` with `s` strictly greater than the hold's start and `t - s < 1000` (`SOUND_GAP_MS`; 999 ms after it the seat is verified, 1000 ms after it the seat is unverified). Every seat starts unverified at `beginLight`; a sample in the same ms as the hold start does not count. **Credit accrues only across time when every required seat is verified, and the moment any required seat becomes unverified credit resets to 0** (a missing proof is treated like a scream). `finishLight` additionally needs every required seat verified AT RECEIPT. Muting the microphone blocks the finish; it never helps.
- **Scream penalty beyond reset (DESIGN DRAFT)**: the first loud sample of a scream during a live hold logs an ANONYMOUS public `SCREAM_HEARD {woke}` line (no player id; owner opt-in O-7) and the echo wakes the swarm: ONE extra bat spawns at once (cap 8, flame bats counted), at most once per `SCREAM_PENALTY_COOLDOWN_MS` 6000. Screams outside a live hold do nothing. A scream deals no HP or Sanity damage.
- A seat's sound state (`soundAt`, `sampledAtMs`, scream flag) is cleared on every connection change.
- The DEV `scream` command of the content runtime is NOT used and not accepted.

## 4. Round flow

Phases: LOBBY -> begin -> PREP -> start -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED. Positions carry over (no logical teleport, kit `homeNode` null). Each play round starts with 100 HP and 100 Sanity. Breathers 45000 ms or host `skipBreather`, no attacks. Anti-stall backstop 300000 ms per round (`ROUND_TIME_UP`, announced). Time is frozen while hostPaused / stopped / roster empty.

- **R1 "Dusk" (DESIGN DRAFT, shipped convention)**: 3 bats spawn at round start (`corner-a`, `corner-b`, `spine`). No Camazotz, no light (`beginLight` answers `WRONG_PHASE`). Clear when all 3 are dead.
- **R2 "The first flame" (DESIGN DRAFT)**: wave one = 2 bats; when dead, wave two = 2 bats. The vent is open from the start: a **practice vigil** (one full light hold with the same silence and warden rules, 1 of 3 counting) is required. Camazotz cannot be struck in R2. Clear: all 4 bats dead AND the practice vigil completed. The practice needs an active warden (the flame re-check every 2000 ms defeats a passive one). The practice does not carry to R3, and the practice proves the microphone path before R3.
- **R3 "Light the Ritual" (SOURCE L02:341-342, DRAFT numbers)**: Camazotz hangs at `mouth`; N bats spawn at entry. The vent is **closed** until `ventOpenAt`: `beginLight` answers `VENT_CLOSED` before it. Three vigils are needed. A vigil is: a holder at `mouth` calls `beginLight`, holds 3000 ms of CREDIT (solo 2000) while the team is provably silent and a warden is present, then `finishLight`. Each time a light is kindled (R3 `beginLight`) Camazotz **screeches** (public `CAMAZOTZ_SCREECH`): one flame bat appears at `spine` and the swarm refills to its cap at once. After each completed vigil but the last the vent recloses (public `VENT_RECLOSED`) for the next gap. The gap before each vigil (entry, and after each of the first two) is 30000 ms party, 45000 ms solo (`GAP_MS`, `GAP_SOLO_MS`; DESIGN DRAFT: a bat-vampire circles and returns; pacing floor). Bats trickle in during a gap (below). Win: the third `finishLight`.
  - **Credit** accrues only across time when the light hold is live AND every required seat is verified silent AND (multiplayer) a warden is present AND Camazotz is not suppressed. A missing warden or a suppressed Camazotz PAUSES credit (never auto-completed, never banked); a missing proof, a loud sample or a disconnect RESETS it. Holds can be released with `cancel` (credit lost, attempt advances); completed vigils stay banked.
  - **Re-begin cooldown**: when a hold ends without banking (cancel, move, lease loss, cap, disconnect, tracking loss, down), that seat cannot `beginLight` again for 3000 ms (`LIGHT_REBEGIN_MS`); the viewer's own timer is `you.lightReadyInMs`. A safety stop (all-stop, host loss) costs nothing. Cleared at each round start. Stands still while the roster is unsettled.
  - **Hold cap**: a hold ends at 20000 ms of age (`LIGHT_HOLD_CAP_MS`, reason `hold-cap`, normal cancel path, cooldown applies); `holdAck` cannot extend it. Time while the roster is unsettled does not count toward the 20000 ms. A clean hold is about 3 s (solo 2 s) and one full 12 s stun makes it about 15 s; only two stuns back to back or repeated resets reach the cap.
  - **Exclusive vent**: one light hold at a time (`ANCHOR_BUSY`).
  - **Attempt ids**: the public attempt id (`light-a<N>`) advances every time a light hold ends (banked, cancelled for any reason, invalidated). `beginLight` and `finishLight` carry it; a delayed or replayed command with an older id answers `STALE_ATTEMPT` with no mutation, so it can never apply to a different attempt or double-bank.

### Win and loss codes

| Code | Trigger |
|---|---|
| WIN `CAMAZOTZ_DRIVEN_OFF` | the third `finishLight` accepted in R3 (section 7). Then COMPLETE. Never a kill win at zero HP. |
| LOSS `PARTY_WIPED` | zero living seats in a non-empty roster |
| LOSS `INSUFFICIENT_ROSTER` | retained seats below the minimum after an expiry batch |
| LOSS `CAMAZOTZ_RECOVERED_X3` | Camazotz recovers from suppression a 3rd time (overseer ruling) |
| LOSS `ROUND_TIME_UP` | 300000 ms without clearing the round |

Order after the round timeout at a tie: PARTY_WIPED, INSUFFICIENT_ROSTER, CAMAZOTZ_RECOVERED_X3, then any win.

**Unsettled roster (kit `judgeUnsettled`)**: while a seat is past the 60000 ms grace but the host has not yet expired it, only `CAMAZOTZ_RECOVERED_X3` may resolve, and only if a roster loss is not pending: with zero living seats, or (multiplayer) fewer settled seats than the minimum, the verdict is left to the expiry batch, which ranks PARTY_WIPED and INSUFFICIENT_ROSTER above X3. `ROUND_TIME_UP` is never gated. While unsettled, the light earns no credit (judged at the start of each interval, so time up to the grace crossing still counts), the hold cap and the re-begin cooldowns stand still and `finishLight` answers `ROSTER_UNSETTLED`.

## 5. Bats, combat and suppression (shared rules apply; scenario specifics)

- **Bats (swarm)**: 20 HP, 10 damage (LOCKED swarm). A bat is a flyer: it moves one shortest hop every 2000 ms toward the nearest able hero (DESIGN DRAFT: wings; players' movement speed is unchanged), does not move while attacking or co-located. While a light is live every bat flies toward the vent instead of the nearest hero. First attack check at `spawn + 500 (party) / 1500 (solo) + 700 * ((serial-1) % 5)` (DESIGN DRAFT stagger so consecutive bats never share a beat; overseer lesson), then every 4000 ms. Every tell is public for 1000 ms (LOCKED minimum). Death or Camazotz suppression cancels outstanding attacks. Spawn serials are public and independent of everything private.
- **Swarm size (DESIGN DRAFT)**: live cap = `min(8, max(3, 2N+1))` (solo 3, duo 5, 3 seats 7, 4+ seats 8; flame bats count). R3 entry spawns N bats. Every `BEAT_MS` (3000 party / 6000 solo, no catch-up, skipped while suppressed) `ceil(N/2)` bats join while the live count is below the cap (the trickle). `beginLight` refills to the cap at once (the screech, R3 only; R2 spawns just the flame bat).
- **Bat targets** (one hit per attack, locked pid/node or the vent, 1000 ms public tell):
  1. A bat on `mouth` or within 1 hop of it while a light hold is LIVE targets the **flame** (`targetId: "vent"`) when it is the flame bat, or when it has no unlit hero to bite. If it is still alive when the tell resolves the light gutters: credit resets to 0, the hold stays live, nobody takes damage. Killing the bat during the tell (strike) cancels it: this is the warden's job. The flame bat (reused or retagged by `beginLight`, never stacked, counted in the cap; a reused or retagged bat is moved back to `spine` in one step, so luring it away cannot free a hold from it: the public `enemy-moved` carries `reason: 'flame-return'` (the renderer shows a fast flight, not a teleport) and any bite it had open is dropped first with a public `attack-cancelled` `reason: 'flame-return'`) re-checks every 2000 ms while a light is live, so a passive partner loses the flame well inside 3000 ms; solo 2000 ms holds are shorter than the first solo flame check window.
  2. Otherwise a bat targets the nearest targetable hero within 1 hop (path distance, then node id, then pid), **never a hero in a live light hold** (the light holds the bats off: the holder is never the only valid target of an unavoidable hit, the brute re-board lesson). A hit is 10 HP and interrupts a revive channel (bats never reach the holder); one sidestep in the last 500 ms evades all currently targeted attacks resolving within 500 ms.
  3. With no valid target the check is skipped (the next check is still +4000 ms).
- **Tracking-blip ruling (darkness R-2, engine-local)**: a hero whose tracking went lost less than `trackingImmunityDelayMs` (2500 ms) ago is still selectable by a NEW tell; an OPEN tell stays on its locked node and still lands on a connected, living hero who is not yet immune. At 2500 ms lost the hero becomes tracking-immune: they are neither targeted nor hit and open tells aimed at them drop.
- **Camazotz (boss)**: HP 200 party / 100 solo, VESTIGIAL (never lethal, never the win). He can be struck only in R3 from `mouth` or `spine` (<= 1 hop): `strike{targetId:"camazotz", weapon?}`, sword 20 (default) or punch 10, 1000 ms per-actor cooldown (DESIGN DRAFT, owner question O-3: strikable, so the owner locks have a place). His personal attack is the SWOOP (R3 only, from entry +6000 ms): public tell 1500 ms, 20 damage on any targetable hero, the light holder included, staggered round-robin. A swoop already open stays live when its target begins a hold; a hit does NOT cancel the hold (going down does); the holder may sidestep it and keep the hold. Threshold: 50 damage in (now-5000, now] suppresses him for 12000 ms (kit damage window; the crossing hit owns the Striker). **Suppression**: every open bat attack is cancelled, every bat's move/attack timer and the swarm beat are pushed back by the full 12000 ms (stagger preserved, nothing fires at once on recovery), damage while suppressed is rejected (`CAMAZOTZ_SUPPRESSED`); the vent gap and any light hold are NOT paused, but NO light credit accrues while he is suppressed (credit pauses, never resets or banks) and the next swoop is delayed 12000 ms. Recovery fires exactly once and SETS boss HP to 50% of max; the third recovery loses. Suppression does not light, open or advance anything: it is a defensive lever (relief from bats and swoops), not progress.
- Revive 3000 ms, restores 50 HP and 0 Sanity (kit-busy channel, outside the hold map). Several seats may revive one target side by side: the first to finish wins and the others are dropped without a second revive (`revive-cancelled` `invalidated`). Zero Sanity never downs a hero; this haunt applies no Sanity drain (DESIGN DRAFT: its pressure is HP and silence).
- Pacing (DESIGN DRAFT targets): ordinary-play R3 about 90-180 s party and 120-240 s solo, with real bat damage taken (median at least 30 per hero for ordinary play); solo is never the easiest mode. Before/after table in "Overseer rulings r1".

## 6. Commands (all carry commandId + stopGeneration; envelope errors come from the kit)

Common error order for actions: `PLAYER_DOWNED` (you are down), phase / node / state errors below. Item errors are generic.

| Command | Phase | Behaviour and errors |
|---|---|---|
| `begin` (host) | LOBBY | `NOT_HOST`, `WRONG_PHASE`, `INVALID_PARTY` (not 1-8 seats), `SEATS_NOT_CONNECTED`, `INVALID_LAYOUT`. Returns soloNotice, lightMs, lightCount, roundLimitMs. |
| `start` (host) | PREP | `NOT_HOST`, `WRONG_PHASE`, `SEATS_NOT_CONNECTED`. |
| `skipBreather` / `allStop` / `resume` / `trackingState` / `holdAck` / `cancel` | | kit behaviour; `holdAck` and `cancel` require `channelId` when a hold exists (`INVALID_COMMAND`). |
| `move{toNodeId}` | PREP..R3 | one legal edge. `INVALID_COMMAND`, `UNKNOWN_NODE`, `FORBIDDEN_NODE`, `NOT_ADJACENT`, `NOT_STARTED`, `HAUNT_OVER`, `WRONG_PHASE`. Cancels the hold and revive. |
| `pickupItem` / `dropItem` | | no items exist in this haunt: always `ITEM_UNAVAILABLE` (generic, after `PLAYER_DOWNED`; never reveals anything). |
| `strike{targetId, weapon?}` | R1-R3 | targets `bat-N` or `camazotz` (R3 only). `WRONG_PHASE`, `INVALID_COMMAND`, `NOT_FOUND`, `OUT_OF_RANGE`, `COOLDOWN`, `ALREADY_CHANNELLING`, `CAMAZOTZ_SUPPRESSED`, `ALREADY_COMPLETED`. |
| `sidestep` | R1-R3 | `NO_CHARGE`, `TOO_EARLY`, `ALREADY_CHANNELLING` (reviving only: a light holder may sidestep and keeps the hold), `WRONG_PHASE`. Only for attacks aimed at you (never the vent). |
| `revive{targetId}` / `cancelRevive` | R1-R3 | `NOT_DOWNED`, `NOT_CONNECTED`, `WRONG_NODE`, `ALREADY_CHANNELLING`, `NO_ACTIVE_REVIVE`. |
| `beginLight{attemptId}` | R2, R3 | at `mouth`, not busy. `WRONG_PHASE` (not R2/R3), `INVALID_COMMAND` (attemptId), `STALE_ATTEMPT` (not the current public attempt id), `ALREADY_COMPLETED` (practice done in R2, or the haunt is won), `VENT_CLOSED` (R3 gap), `WRONG_NODE`, `LIGHT_COOLDOWN` (your own 3000 ms re-begin timer), `ANCHOR_BUSY` (another light hold is live), `ALREADY_CHANNELLING`. Drops every open BAT attack aimed at the new holder inside the command (an open swoop stays). Returns `channelId`, `durationMs` (3000 / solo 2000), `attemptId`. Leased (1500 ms, renewed only by `holdAck`); no elapsed completion. |
| `finishLight{attemptId, channelId}` | R2, R3 | needs `durationMs` of CREDIT, every required seat verified AT RECEIPT, a warden present (multiplayer), roster settled, holder still at `mouth`. An unsettled roster answers `ROSTER_UNSETTLED`. Otherwise `RITUAL_BLOCKED` (holder only, never a hint of which part failed), `STALE_ATTEMPT`, `NO_ACTIVE_HOLD`, `STALE_CHANNEL`, `INVALID_COMMAND`. A refused early finish does not cancel the hold. Success banks one vigil; the third R3 vigil wins `CAMAZOTZ_DRIVEN_OFF`. |
| `reportSound{level, sampledAtMs}` | any started phase | telemetry (section 3). `INVALID_COMMAND` unless `level` is a finite number in [0,1] and `sampledAtMs` a non-negative safe integer. Returns `{recorded, loud}`; never reveals other seats. Bypasses the replay table. |

Replay: kit tuple `[pid, commandId]`; a replay returns a clone with `replayed:true` and runs nothing. A delayed ritual command always carries an old `attemptId` and gets `STALE_ATTEMPT` with no cancel and no claim.

## 7. Privacy rules

Public state from an allowlist: roster id/name/node/connected/downed/public roles (`holder`, `warden`), ritual attempt id, banked count, credit, `ventOpen` / `ventOpensInMs`, holder id, silence aggregate (`required`, `verified`, `ok`, `missing`, `notice`: `SILENCE_NOT_PROVEN` or null; a count, never which seat), warden present, bats, tells, suppression, wave, Camazotz node/HP (vestigial). Never public: HP and Sanity of any hero, inventory, per-seat microphone proof, hold ids of others, replay keys, seeds, nonce. `you` carries only the viewer's own meters, inventory, hold and `mic` proof state. The public log carries an anonymous `SCREAM_HEARD {woke}` (the source says screams are logged; no player id, owner opt-in O-7), no per-hero damage amount (`hit {playerId, source}`), no tracking-derived reason (kit `privateTracking`), and kit hold-cancelled lines carry no ids. Unauthorized views, logs and error payloads are byte-identical across different seeds/nonces over identical histories (there is no hidden schedule to leak). Checkpoints are server-private.

## 8. Kit use and gaps

Uses `createHauntKit` (clock, phases, ALL-STOP, seats, holds, replay, judge gate, checkpoint core, `rosterGate`, `telemetryCommands: ['reportSound']`), `damageWindow`, `retelegraph`, `validateLayout`, `rebuildLobby` + `freshNonce`, `restoreCore(c, defaults, realNow)`. Kit gaps implemented locally: credit-based overlapping hold (same as llorona), the tracking-blip targeting ruling (kit promotion queued), per-seat microphone proof. Possible kit promotion: `reportSound` in `TELEMETRY_CMDS` (so hosts need no per-engine list).

## 9. DESIGN DRAFT table (every number or rule not in the source)

| Choice | Value | Why |
|---|---|---|
| MIN_PLAYERS | 1 (solo hard) | L02:342 declares a solo variant; slice has no `minPlayers` |
| Vent / Camazotz node | `mouth` | slice `roles.vent` |
| Light hold | 3000 ms party / 2000 ms solo x 3 | SOURCE (slice durationMs 3000, L02:342) |
| `SOUND_GAP_MS` | 1000 | overseer ruling (silence must be provable) |
| Loud sample resets | current credit only | overseer: banked stay banked unless the spec says otherwise (O-1) |
| Scream penalty | +1 bat, 6000 ms cooldown, public `SCREAM_HEARD` | source says screams are logged; ties silence to the swarm |
| Unverified resets credit | yes | stops "mute, shout, unmute" cheating |
| Warden | non-holder within 1 hop of `mouth`; missing = pause | no solo carry; solo waived |
| `GAP_MS` / `GAP_SOLO_MS` | 30000 / 45000 | pacing floor: 3 gaps + 3 holds |
| Bat move / attack | 2000 ms hop / 4000 ms cadence, first check +500 party (+1500 solo) + 700 stagger, flame bat +1400 party (+2000 solo), flame re-check 2000 ms | flyers; staggered beats lesson; flame rhythm needs a striking warden |
| Swarm cap | `min(8, max(3, 2N+1))`, flame bats count | solo never gets the smallest swarm |
| `BEAT_MS` | 3000 party / 6000 solo, `ceil(N/2)` bats per beat | trickle keeps the vent under pressure |
| Flame target | bat within 1 hop of `mouth` vs a live hold: credit reset, no damage | gives wardens a real job; holder never a victim |
| Lit holder and HP hits | bats never; the swoop yes (dodgeable, keeps the hold) | overseer r2 ruling |
| `LIGHT_REBEGIN_MS` | 3000, per seat, not after a safety stop | no free dodges |
| `LIGHT_HOLD_CAP_MS` | 20000 | heartbeats cannot squat the vent |
| Camazotz strikable | yes, vestigial HP, suppression = defensive lever | owner locks need a place (O-3) |
| Suppression effect | cancels attacks, delays bats and beat 12 s | relief without skipping the ritual |
| `SUPPRESSED_DURATION_MS` | 12000 | shared 12 s suppression |
| `ROUND_LIMIT_MS` | 300000 | shared anti-stall backstop |
| Third recovery loses | `CAMAZOTZ_RECOVERED_X3` | overseer ruling |
| R2 practice vigil | required; a passive warden cannot finish it (flame re-check 2000 ms) | proves the microphone path and a real warden before R3 |
| `LOUD_LEVEL` | 0.6 (`level >= 0.6` is loud) | single engine threshold; phones send a level, not a boolean |
| Proof of silence | quiet sample vt within 1000 ms, strictly after hold start | no ordering token to replay or lock out |
| Disconnect inside grace | required, unverified, credit pauses; counts as one loud event | stops "unplug to skip silence" |
| Stun / suppression | no credit accrues, credit pauses | a stun is relief, not progress |
| Camazotz SWOOP | R3 from entry +6000 ms; party every `max(3000, 16000/N)`, solo 24000 ms; tell 1500 ms, 20 damage, targetable heroes (holder included) round-robin | real damage pressure, wardens can be hit |
| Item capacity | none (no items) | none in the slice |

## 10. Open owner questions (default implemented)

- **O-1** Source wording: "any scream resets the count". Should a scream reset ALL banked vigils (the count of 3), or only the current hold? Default: only the current hold's credit; banked vigils stay banked (a real microphone makes full resets brutal).
- **O-2** Microphone permission denied or no microphone? Default: the seat can never be verified, so no vigil can finish and the run ends at `ROUND_TIME_UP`. A host option to declare a seat "mic off" (house-rule, trust only) is NOT built.
- **O-3** Is Camazotz strikable at all (the Darkness precedent is "untouchable")? Default: strikable, vestigial HP, 50-in-5 s suppression, 3rd recovery loses.
- **O-4** Should a stunned Camazotz open the vent early (skip the gap)? Default: no (it would make a stun chain a ~45 s win).
- **O-5** Should a tracking-lost or pocketed phone (cannot send samples) be excluded from the required set? Default: no (fail closed, it stalls the ritual until it re-tracks or expires).
- **O-6** Solo gap 45000 ms is a pacing choice; a shorter gap makes solo faster than the party. Default as table.
- **O-7** SCREAM_HEARD is anonymous (ruling 8). Should a named line be an owner opt-in later (a "who screamed" shame mechanic)? Default: anonymous, no id anywhere.
- **O-8** Per-seat noise floor and host "mic off" house rule (P2-7). Default: neither; a noisy room stalls the vigil until `ROUND_TIME_UP`. The public view does show `SILENCE_NOT_PROVEN` and the missing count.
- **O-9** Host and Track B wiring of `reportSound{level}` (`host/src/unified-haunt.ts`), a host-mic whole-house channel and a per-seat calibrated floor are not built. `LOUD_LEVEL` 0.6 is a DESIGN DRAFT until real phone microphones are measured.
- **O-10** Swoop numbers (`SWOOP_BUDGET_MS` 16000, `SWOOP_SOLO_MS` 24000, 20 damage, tell 1500 ms) and the bat constants are DESIGN DRAFT. Party R3 sits on the 99.5 s `GAP_MS` floor; shorten `GAP_MS` if the owner wants faster party runs.
- **O-11** One seat that stays muted or keeps shouting can hold the ritual at zero until `ROUND_TIME_UP` (trust-the-phone, every seat must prove silence). Should the host get a mic-failure or grief fallback (exempt a seat, majority silence)? Default: keep the rule; show publicly that silence is not proven and how many seats are missing, without naming them. No fallback is built.

## Overseer rulings r1 (review r1 fixes, applied after the first engine)

Source: `C:/haunt-work/wave14/reviews/camazotz-r1.md`. Every ruling below is implemented in `camazotz-haunt.js` and has tests in `camazotz-haunt.test.js` (section R "review r1 fixes", plus the updated D/E/F/G/L/N/O series). Numbers marked DRAFT are tunable (section 9).

### Rulings

1. **Stun carry (P1).** No light credit accrues while Camazotz is stunned or suppressed, and a stun mid-hold freezes (pauses) credit; it never resets and never banks. The reviewer's solo-striker bot (`carry2.js`, p2 doing the minimum in R1/R2) now loses 0/10 runs that it used to win. The old claim "a stun lever is worth two safe uses" is removed: a stun is relief from bats, not progress.
2. **Chunked/coarse equivalence (P1).** `beginLight` drops every open attack aimed at the new holder inside the command (`target-lit`), so the result no longer depends on how time is chunked. `CAMAZOTZ_EQUIV_N=300` is green (seed 285 fixed; seeds 284-286 are kept as permanent regression cases, N2b). The default `EQUIV_N` is 100.
3. **Mic lockout (P1).** The `sampledAtMs` ordering rule and staleness check are gone. A seat is verified iff it delivered a QUIET sample within the last 1000 ms of virtual time at arrival, and only samples received strictly after the hold start count (ruling 9). `sampledAtMs` stays in the schema (non-negative safe integer) for telemetry only; a replayed or reordered value can no longer lock a seat out.
4. **Wire change.** Phones send `reportSound{commandId, stopGeneration, level, sampledAtMs}`; `level` is a finite number in [0, 1]. The engine applies one threshold, `LOUD_LEVEL = 0.6` (DESIGN DRAFT; `level >= 0.6` is loud, so 0.6 is loud and 0.59 is quiet). A bad shape answers `INVALID_COMMAND`. Returns `{recorded, loud}`. A loud sample also clears that seat's proof until its next quiet sample (small extra fix).
5. **Disconnect.** A disconnected seat still inside grace is required and unverified, so it blocks the finish. Credit pauses; it does not reset. A disconnect during an active light counts as ONE loud event (credit to 0, scream penalty rules apply, cooldown and cap respected). Once the host expires the seat it is no longer required.
6. **Pacing.** See the before/after table. Changes: faster trickle (beat 3000 ms party / 6000 ms solo, `ceil(N/2)` bats per beat, first check 500 ms party), swarm cap `min(8, max(3, 2N+1))`, bats bite wardens during holds (a bat within 1 hop of the vent bites the nearest unlit hero; with none in reach it goes for the flame), a flame bat re-checks every 2000 ms (solo 2000 ms first check, party 1400 ms), and the Camazotz **SWOOP**: from R3 entry, staggered round-robin over unlit targetable heroes, public tell 1500 ms, 20 damage, creature id `camazotz`, source `swoop`. It can hit wardens, never the lit holder, obeys the tracking-blip rule (new swoops may still pick a hero lost under 2500 ms, an open one lands unless the hero is immune), is cancelled and delayed 12000 ms by suppression, and is skipped when nobody is valid. Cadence `swoopEveryMs = solo ? 24000 : max(3000, round(16000 / N))` after the first at +6000 ms (no catch-up).
7. **R2 practice (simplest option).** The 3 s party hold cannot finish with a passive warden: the flame bat re-checks every 2000 ms while a light is live, so an idle warden loses the flame before 3000 ms. The warden must strike (or sidestep the rhythm). Tests R5 (passive fails, active passes, polled every 500 ms) and R5b (the same in R3).
8. **SCREAM_HEARD is anonymous.** No player id in any public view or log. Owner opt-in for a named line is open question O-7.
9. **Small fixes.** The public warden role and `wardenPresent` are computed without tracking (F3). Only samples with vt strictly greater than the hold start count. Flame bats count toward the swarm cap of 8 and begin/cancel spam reuses the live flame bat (no stacking; `flamespam.js` shows 5 live bats vs 15 before).
10. **Other P2s** are fixed or documented in the table below.

### Per-finding fix and test

| Finding | Fix | Tests |
|---|---|---|
| P1-1 stun carry | credit pauses while suppressed (bank and lapse); R3 vent unchanged | R1, R1b, R1c |
| P1-2 chunked != coarse | eager `target-lit` drop in `beginLight` | R2, R3c, N2 (default 100, 300 green), N2b (284-286) |
| P1-3 mic lockout | verification = quiet sample vt within 1000 ms; ordering removed | E1, E1b, E3 |
| P2-1 pacing | constants + swoop + bat bites (ruling 6) | O1, G1-G4, R3-R3f |
| P2-2 passive warden finishes R2 | flame re-check 2000 ms (ruling 7) | R5, R5b, G4b |
| P2-3 disconnect blocks/escapes | ruling 5 | E13, E13b, E13c |
| P2-4 same-ms sample counts | strictly greater than hold start | E5, O1 |
| P2-5 flame bats ignore cap / stack | `kindleFlameBat` reuses or retags; cap 8 | R4 |
| P2-6 role leak through tracking | `isPublicWarden` has no tracking | F3 |
| P2-8 SCREAM_HEARD names the seat | anonymous | E10, R6 |
| P2-10 weak test coverage | J7 with stun (R1c), strengthened O1 (wins, damage, sloppy downs), E3/E5 rewritten, N2 100 + dedicated seeds | O1, R1c, E3, E5, N2, N2b |

### Not fixed (documented)

- **P2-7 design risks.** Per-seat noise floor (a noisy room makes a seat unverifiable), a host "mic off" house rule, and a public "silence blocked" state are not built. Reason: owner-level design calls (O-2, O-5, O-8); the default fails closed and never leaks per-seat proof.
- **P2-9 host wiring.** Thresholding now happens in the engine via `level`, but the host and Track B wiring (`host/src/unified-haunt.ts`), a host-mic whole-house channel and a per-seat calibrated floor are NOT built. Reason: outside the three files this lane may edit (O-9).
- **M16 (equivalent mutant).** Resetting credit on a disconnected seat's lapse is unobservable because the disconnect event already zeroes credit; no test can distinguish it.

### Pacing, before and after (40 runs per size; wins / R3 median seconds / damage per hero median / downs per run)

Before (r1 measurements; both bots won 40/40 at every size with zero downs):

| Size | Builder bot R3 median | Builder hits/run | Reviewer bot R3 median | Reviewer hits/hero |
|---|---|---|---|---|
| 1 | 153 s | 1.5 | 143.5 s | 1.13 |
| 2 | 102 s | 0.35 | 99.5 s | 0.41 |
| 3 | 103 s | 0.30 | 100.75 s | 0.32 |
| 5 | 100 s | 0.33 | 99.5 s | 0.04 |
| 8 | - | - | 101 s | 0.01 |

After, builder bot (O1), ordinary play:

| Size | Wins | R3 median | Damage per hero (median) | Downs/run | Wiped |
|---|---|---|---|---|---|
| 1 | 37/40 | 154.3 s | 50 | 0.07 | 3 |
| 2 | 39/40 | 103.3 s | 40 | 0.05 | 1 |
| 3 | 40/40 | 102.8 s | 37 | 0.05 | 0 |
| 5 | 40/40 | 103.8 s | 32 | 0.07 | 0 |

After, reviewer bot (`rbot.js`), ordinary play:

| Size | Wins | R3 median | Damage per hero (median) | Downs/run | Wiped |
|---|---|---|---|---|---|
| 1 | 31/40 (6 time-up, 3 wiped) | 143.5 s | 70 | 0 | 3 |
| 2 | 35/40 | 99.75 s | 70 | 0.47 | 5 |
| 3 | 40/40 | 100.5 s | 60 | 0.42 | 0 |
| 5 | 40/40 | 100.75 s | 52 | 0.28 | 0 |
| 8 | 40/40 | 101.75 s | 35 | 0.05 | 0 |

Sloppy play (alertP 0.25, screams 0.8 builder / dodge 0.25 reviewer):

| Size | Builder wins | Builder downs/run | Builder dmg/hero | Reviewer wins | Reviewer downs/run | Reviewer dmg/hero |
|---|---|---|---|---|---|---|
| 1 | 0/40 | 1.0 | 90 | 10/40 | 0 | 80 |
| 2 | 12/40 | 2.65 | 120 | 21/40 | 1.6 | 95 |
| 3 | 16/40 | 3.67 | 110 | 35/40 | 2.2 | 90 |
| 5 | 38/40 | 4.1 | 104 | 40/40 | 2.67 | 80 |

Reading: party R3 is 99.5-115 s (the 3 x 30 s gap floor is about 99.5 s, so party time is bounded below by `GAP_MS`; a `GAP_MS` lever remains, O-10), median damage per hero is at least 30 at every size for ordinary play (32-70), solo takes 143-154 s and takes the most damage per hero in the builder run, solo wins no more often than a duo, sloppy play goes down. The solo damage per hero is 50 vs 32-40 party, so solo is not the easiest mode.

### Mutants (hand mutants on COPIES in `_scratch/camazotz-fix/mutants/`, all killed unless noted)

| Mutant | Killed by |
|---|---|
| M01 stun pays credit | R1, R1b |
| M02 no eager lit-drop | N2, R2, R3c |
| M03 ordering token restored | E3 |
| M04 disconnected seat exempt | E13, E13b |
| M05 same-ms sample counts | E5, O1 |
| M06 scream names the seat | E10, R6 |
| M07 public warden uses tracking | F3 |
| M08 flame ignores cap | R4 |
| M09 flame recheck 4 s | G4b, R5, R5b |
| M10 swoop hits the lit holder | R3c, R3f |
| M11 threshold `>` instead of `>=` | E1b |
| M12 loud sample still proof | E6 |
| M13 swoop not delayed by stun | R3e |
| M14 disconnect not loud | E13, R6 |
| M15 flame bats stack | R4 |
| M16 lapse-reset on disconnected seat | SURVIVES: equivalent (see above) |
| M17 swoop ignores tracking blip | R3d (case "lost 1000 ms still selectable by a new swoop" added) |
| M18 no warden needed | F1, F2 |

Totals at hand-back: `camazotz-haunt.test.js` 122+ tests green, including `CAMAZOTZ_EQUIV_N=300`. Full engine suite (command in the brief): 2443 tests, 2413 pass, 29 fail, 1 skipped; every failure is in other lanes (llorona 9, moult 19, shoggoth file-level, 15 alone), not touched here.


## Review r2 fixes (`reviews/camazotz-r2.md`)

Where the r1 text above says a swoop never hits the lit holder (ruling 6, mutant M10), r2 replaces it.

| Finding | Fix | Tests |
|---|---|---|
| P1-1 swoop cannot hit a holder | swoop targets holders, open tell survives `beginLight`, hit keeps the hold, holder may sidestep; bats still never bite holders | R3c, R3g, R3h |
| P2-1 no re-begin cooldown | `LIGHT_REBEGIN_MS` 3000 | S1 |
| P2-2 hold kept open forever | `LIGHT_HOLD_CAP_MS` 20000 with a timer edge | S2, S3 |
| P2-3 silent grief | public `missing` + `SILENCE_NOT_PROVEN`; O-11 | S4 |

Test changes: R3c rewritten; R3f, R4, I8, E13b adjusted to the new rules; `CAMAZOTZ_PACING_N` default and floor raised to 40 (8 runs were too noisy for the damage floor); the pacing bot's holder now sidesteps.

Mutants (run on copies in `_scratch/camazotz-fix3`, all killed): swoop skips holder; `beginLight` drops the swoop; swoop dropped at resolve; hit cancels hold; holder cannot sidestep; reviver may sidestep; no cooldown; safety stop penalised; no cap; cap without timer edge; missing count zeroed; no notice; bats bite the holder.

Pacing, 40 ordinary-play runs (wins / R3 median s / damage per hero median / downs per run):

| Seats | Before r2 | After r2 |
|---|---|---|
| 1 | 37/40, 154.25, 50, 0.08 | 37/40, 154.25, 50, 0.08 |
| 2 | 39/40, 103.25, 40, 0.05 | 40/40, 103.5, 40, 0 |
| 3 | 40/40, 102.75, 37, 0.05 | 40/40, 102.75, 37, 0 |
| 5 | 40/40, 103.75, 32, 0.08 | 40/40, 103.75, 32, 0.08 |
| 8 | 40/40, 104, 20, 0 | 40/40, 104, 20, 0 |

No retune: every size stays in range. 8 seats takes 20 damage per hero, under the 30 floor O1 applies to 1/2/3/5, unchanged by r2 (swoop cadence is floored at 3 s).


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
- During play revive{targetId} requires another connected downed hero ≤1 hop away (other revives on the same target may run side by side; the first to finish wins). As in Demon this is a kit-busy timed revive, outside the hold map, auto-resolving after 3000 uninterrupted ms to 50 HP and 0 Sanity. cancelRevive takes no target. Recheck range and state. No use-speed adjustment. Clamp meters to 0–100. Zero Sanity alone never downs a hero.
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

## Review r3 fixes

| Finding | Fix | Test |
|---|---|---|
| P1-1 lured flame bat lets a duo hold with a passive partner | `beginLight` moves a reused/retagged flame bat back to `spine` | J7b |
| P2-2 revive mid-hold wiped credit | downed seats' samples are recorded | T1, E14 |
| P2-3 unsettled roster | hold cap and cooldown paused; `ROSTER_UNSETTLED` | T2, E13b |
| P2-5 surviving mutants | T3 (cooldown per round), T4 (disconnect / tracking / down cost the cooldown), T5 (lone holder swooped), E13c (`missing` skips downed) |

The "host disconnect is penalised" mutant cannot be killed: a `host-disconnected` / `host-expired` hold cancel never finds a live hold (a disconnecting holder is cancelled with `disconnected` first, and a connected holder is preferred as the new host).

**Lobby microphone check (r3 P2-1, built, owner approved).** In LOBBY and PREP the phone says in one line why it needs the microphone and asks only after the player taps **Test microphone**. The player shouts; a live bar shows the level, and crossing the phone's own loud line shows "Microphone works". Other results: "Blocked: open Settings", "No microphone found", "No sound heard, try again" (8 s, also a hardware mute). It can be repeated. The microphone is off in LOBBY and PREP except during a test (the phone no longer sends `reportSound` in PREP), and a test ends on pass, timeout, background, ALL-STOP, host pause, haunt change or leaving.
Only a status word leaves the phone: `micStatus{commandId, stopGeneration, status}` with `status` one of `untested|ok|blocked|silent|none`. The host accepts it for the sender's own seat, only for Camazotz in LOBBY or PREP (`WRONG_HAUNT`, `WRONG_PHASE`, `BAD_COMMAND` for any other value or field, `RATE_LIMITED` under 500 ms), keeps it per seat outside the engine and publishes it as `players[].micStatus` in LOBBY and PREP (owner ruling: each seat's readiness word is public). It is cleared on a haunt change, disconnect or leave; the phone sends it again. A phone that never sends it is `untested`.
Console and phones show "mic ready", "mic not tested" or "mic blocked". When a connected seat is not ready, the host's Start (console or host phone) first names them and offers **Start anyway**. The server never blocks Start.

**Left open:** P2-4 (ALL-STOP then resume skips the cooldown; deliberate).

## Review r4 fixes and revive blocking

| Finding | Fix | Test |
|---|---|---|
| P2-1 light earned credit with an unsettled roster | `bankCredit` returns while the roster was unsettled at the start of the interval | U1 |
| P2-2 flame bat's return silently missed its open bite | the bite is dropped, `attack-cancelled` `flame-return` | U2 |
| P2-3 the return looked like a teleport | `enemy-moved` carries `reason: 'flame-return'` | U2 |
| P2-5 surviving mutants | public move line, `pausedMs` reset per hold, cap deadline includes the pause | U2, U3, U4 |
| one revive blocked all others on a target | `ALREADY_REVIVING` removed | two NO SQUATTING tests |

**Left open:** P2-4 (microphone notes).
