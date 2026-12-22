# H5-02 "Smoke in the Lamp" · SPEC (Wave 15) · slug `lamp`

**Status:** engine `gameplay-dev/minotaur/lamp-haunt.js`, round 2 (after review lamp-r1). **Tags:** SOURCE (cited line), OWNER (approved PROPOSALS.md H5-02 A + shared rules, 21 Dec 2026), LOCKED (owner lock), RULING (overseer, WAVE14-BRIEF.md), DESIGN DRAFT (invented here). Any number, word or rule without a SOURCE / OWNER / LOCKED / RULING tag is DESIGN DRAFT, including every flow step, all tile text and every twist line.

**Scenario id** `H5-02.lamp-wish` (DESIGN DRAFT: no slice exists). **Definition** `campaign.tribute-is-due.draft` (DESIGN DRAFT: sibling precedent).

**Evidence:** ROSTER.md row H5-02 and section 1 (respect rule); L02:324-331 (H5 alternate, wish bargain, private whisper view, majority-sign loss is Demon Lord's); PROPOSALS.md section 4 A.

**What the source does not give:** any wish, any loophole, any ending. All of it below comes from the approved proposal or is DESIGN DRAFT.

**Core loop:** the Smoke twists wishes. Every phone holds a few words that would go wrong. Pool them out loud, build one airtight sentence, then one player holds the lamp open while another reads the sentence in.

## 0. Respect rule (binding, OWNER)

- No player-visible string may contain `djinn`, `jinn`, `genie` or `demon`, in any case or inside another word. This covers UI text, audio captions, haunt type, scenario id, boss id, command names, event types, error codes and messages, view field names, TV, debrief and Haunt Roll.
- Public names: haunt **"Smoke in the Lamp"**, type `lamp`, boss id `smoke` ("the Smoke"), adds `wisp`.
- **Host trap:** Haunt Math V2 labels genre 5 with a forbidden word. Haunt Roll and any genre chip must show "Smoke in the Lamp" or nothing for this id, never the genre label. Do not route through `type === 'demon'`, `hitDemon`, `speakTrueName` or Demon log types.
- No scripture, religious words or symbols; no real-world lamp iconography beyond a plain storybook lamp. The ending is sealed or freed. Nothing kills or even strikes it.

## 1. Fiction (flavor only)

A storybook wish spirit leaks out of an old lamp. It grants exactly what you say and nothing you meant.

**Player line (phones and TV):** "The Smoke cannot be fought, only out-worded."

## 2. Roles, private info, nodes

| Role | What they do | Tag |
|---|---|---|
| Wisher | picks 4 words and an ending, holds 5 s at `spine` | OWNER |
| Lamp-holder | holds the lamp open at `hall` while the Wisher reads | OWNER; node DESIGN DRAFT |
| Scribes | every seat: privately sees trap words, warns by talking | OWNER |
| Guards | anyone free: kills wisps, which smother the lamp | OWNER role; smother rule DESIGN DRAFT |

- Roles are what a player is doing; anyone may switch. In multiplayer the Wisher and Lamp-holder are necessarily different players.
- **Nodes:** lamp `hall`, wish desk `spine`, solo pages `corner-a`, `tribute-door`, `mouth`, Smoke looms at `spine`, wisps spawn `corner-a`, `corner-b`, `spine`. `validateLayout` at `begin`.
- **Reading the wish aloud is flavour.** No microphone; the hold is the act (shared rules).
- No items. Pickup/drop answer `ITEM_UNAVAILABLE`.

### Solo rule (declared in lobby, at `begin` and at Haunt Roll): "solo: hard" (OWNER)

The trap words sit on three pages in the house. Standing at a page node in R3 adds that page to your notebook (kept for the run). There is no second player, so the finale is one `beginWish` at `spine` with no lamp hold.

| Seats at begin | Boss HP | Trap words per seat | Lunge nodes per tell | Wisp cap (tier 0/1/2) | Finale |
|---|---|---|---|---|---|
| 1 | 100 LOCKED | 12, on 3 pages | 1 | 1/2/3 | wish only |
| 2 | 200 LOCKED | 6,6 | 1 | 2/4/6 | lamp + wish |
| 3 | 200 | 8,8,8 | 1 | 3/6/9 | lamp + wish |
| 4 | 200 | 6 each | 1 | 4/8/12 | lamp + wish |
| 5 | 200 | 5,6,5,4,4 | 2 | 5/10/12 | lamp + wish |
| 6 | 200 | 4 each | 2 | 6/12/12 | lamp + wish |
| 7 | 200 | 3,4,4,4,4,3,2 | 2 | 7/12/12 | lamp + wish |
| 8 | 200 | 3,4,4,4,3,2,2,2 | 2 | 8/12/12 | lamp + wish |

Damage per hit never scales: lunge 20 LOCKED, wisp 10 LOCKED. Sword 20, punch 10 LOCKED (against wisps; the Smoke cannot be struck). The boss HP above is shown only and never moves: do not draw it as a bar that invites hits. Fixed at `begin`; never converted to solo. A downed seat is not a quota discount. Retained seats below 2 after expiry = `INSUFFICIENT_ROSTER`.

## 3. The puzzle

**Sentence:** `Let the Smoke [S1 how] [S2 where] [S3 when] [S4 terms], and {ending}.`

**Endings** (public, the Wisher's choice, both accepted): `seal` = "rest there sealed" · `free` = "go free, owing nothing".

**Secret draw, server only.** At R3 entry: pick one set of four (RNG), then for **each slot independently** pick 1 of its 4 words as true. The other 3 are traps. So every set has 4^4 = 256 possible answers, 1024 across sets. **No answer list is authored, shipped or sent**, so memorising past games gives nothing. No word is "the careful one": all four in a slot must read equally sensible. This is the proposal's "server holds the answer list", with the list drawn per match.

**Traps dealing.** The 12 trap words are split into 3 pages of 4, **one trap from each slot per page** (seeded). Solo: pages at `corner-a`, `tribute-door`, `mouth` (seeded assignment). The pages surface at t+0, t+40000 and t+82000 (engine tuning; 30000/60000 gave an ordinary R3 of 83 s and 35000/70000 gave 84-88 s with the reviewer's bots). Party: each page's words are dealt round-robin over seats in ordinal order, continuing from the last seat dealt; at exactly 3 seats in slot order, so every seat misses one word per slot. **With 3 or more retained seats every trap word goes to two different seats**, so one silent seat cannot bury it; with 2, to one. Solo: page k can be read only from its time; its node is public.

**Twist.** A wrong sentence: the server picks one wrong word uniformly at random and publishes it with its twist line. Then the Smoke changes its mind: a new true word is drawn for every slot (same set, accepted lookalikes stay false and listed), and the old trap words are wiped from every notebook. **The page timer keeps its schedule** (throwing a wish away never brings a page forward): pages already due are dealt again at once, the rest at their original times. After 76000 ms that is all 12 (solo: walk the open pages again). The published word says nothing about the new sentence.

**Brute force:** each wish faces a fresh draw. Three tries win 1.2% with no information, 3.7% with one page and 17.6% with two. A duo Wisher using only their own phone wins about 9.5%. With two-copy dealing a lone phone in a bigger party knows more: 2 seats 10.0%, 3 seats 17.6% (slot-order deal; 24.5% without it), 4 seats 8.7%, 6 seats 3.8%, 8 seats 3.9% (measured, 2000 runs each). Accepted trade for P1-3. Nothing but `finishWish` evaluates words.

### Sweet words (offers)

From R3 +20000 ms, then every 30000 ms, one able hero, picked at random from the engine's seeded RNG (never the last one asked when 3 or more are able; in a duo the partner can always tell), privately gets an offer for 8000 ms: **"Let me mend you."** `takeOffer` heals that hero by 40 (max 100), raises the public tier by 1 for the rest of the run, and adds one **lookalike** of a random word (chosen with no regard to truth) to that slot's public list. The lookalike is always wrong. Its text goes into the taker's private notebook. This is **not a real secret**: the public list visibly grows by the new word, and the pairs are fixed data, so anyone watching or remembering can tell which of the two is the Smoke's. It costs nothing in the answer: a lookalike is only a tile nobody should pick. Who took it is not published. Max 2 per run. Declining is ignoring it. Lookalike twist line, for all: "That was my word, not yours."

### Word sets (data)

Column order: word / lookalike / twist line.

**Set A, "The Old Lamp"**

| Slot | Word | Lookalike | Twist |
|---|---|---|---|
| S1 | drift home | drift along | It drifts, and the whole house drifts with it. |
| S1 | return softly | return slowly | So softly you will never know it came back. |
| S1 | fold itself | roll itself | It folds, with your hallway folded inside. |
| S1 | go unseen | go unheard | Unseen, yes. Still here. |
| S2 | into the brass lamp | into the glass lamp | A brass lamp! It chose the one on your neighbour's shelf. |
| S2 | below the lid | below the lip | The lid of the soup pot. Dinner is spoiled. |
| S2 | where it first woke | where it last woke | It woke in your dreams, so back it goes. |
| S2 | inside its own flame | inside its own shade | Now the flame walks around the room. |
| S3 | before dawn | before noon | Before dawn. Some dawn. Not this year's. |
| S3 | at this very breath | at this very blink | You were still breathing out. So was it. |
| S3 | when the clock next strikes | when the clock last strikes | Your clock does not strike. |
| S3 | while we are watching | while we are waiting | You blinked. |
| S4 | carrying nothing of ours | carrying nothing of yours | It carries nothing, and drops your shoes out of the window. |
| S4 | leaving all as it was | leaving all as it is | As it was: a hundred years ago. Mind the dust. |
| S4 | granting no more wishes | granting no new wishes | No more wishes. The old ones all come due. |
| S4 | with no door left open | with no drawer left open | Every door shuts, with you on the wrong side. |

**Set B, "The Full House"**

| Slot | Word | Lookalike | Twist |
|---|---|---|---|
| S1 | pour back | pour out | It pours, and fills your boots. |
| S1 | curl up | curl round | It curls up in your bed. |
| S1 | slip away | slip aside | Away from you, into your friend. |
| S1 | gather itself | tidy itself | It gathers itself and every sock you own. |
| S2 | to the bottom of the lamp | to the back of the lamp | A lamp with no bottom. It is still falling past you. |
| S2 | behind the spout | behind the spoon | It hides behind the spout and whistles all night. |
| S2 | to its own small room | to its own spare room | Your room is small. Now it is its. |
| S2 | past the curtain of its smoke | past the curtain of your smoke | Past your curtains, which are now smoke. |
| S3 | within this minute | within this month | It picked the longest minute it could find. |
| S3 | as the last candle dims | as the last candle drips | Someone lights another candle. |
| S3 | the moment we say so | the moment we say no | You said so twice. It only counts odd ones. |
| S3 | ahead of the morning | ahead of the evening | It goes early and comes back on time. |
| S4 | owing us no favour | owing us no flavour | Owing nothing, it takes payment in advance. |
| S4 | with every crumb of itself | with every scrap of itself | Every crumb, and every crumb in your kitchen. |
| S4 | changing no one here | charging no one here | No one here changes. You are not quite "here". |
| S4 | and speaking no louder | and singing no louder | No louder than now. It was already shouting inside your head. |

**Set C, "The Borrowed Night"**

| Slot | Word | Lookalike | Twist |
|---|---|---|---|
| S1 | sink down | sink deep | It sinks. So does the floor. |
| S1 | wind itself back | wind itself up | Wound back like thread, around your ankles. |
| S1 | steal away | steam away | It steals away, with the kettle. |
| S1 | settle whole | settle still | Whole: all of it, and every shadow too. |
| S2 | within the lamp we hold | within the lamp we found | You are not holding it right now. |
| S2 | beneath the wick | beneath the wax | It sits under the wick and blows it out. |
| S2 | to the dark it came from | to the dark it comes from | It came from under your stairs. |
| S2 | behind its painted door | behind its printed door | It paints a door on your wall and sits behind it. |
| S3 | ere the night turns | ere the light turns | The night turns in place, forever nearly over. |
| S3 | on the third knock | on the third cough | Nobody is allowed to knock. Someone knocks. |
| S3 | as these words end | as these words bend | Your words never quite ended. You paused. |
| S3 | and not one hour later | and not one hour sooner | Not one later. Three earlier, to unpack your things. |
| S4 | keeping none of our voices | keeping none of our vases | It keeps no voices. It only rents yours. |
| S4 | with its promises spent | with its promises bent | Spent, on a very large and very damp surprise. |
| S4 | taking no shape again | taking no shade again | No shape, so it becomes the smell. |
| S4 | and waking for no one | and waiting for no one | It will not wake. It sleeps loudly on your sofa. |

**Set D, "The Last Cup"**

| Slot | Word | Lookalike | Twist |
|---|---|---|---|
| S1 | swirl inward | swirl onward | Inward, into the teacup you are drinking from. |
| S1 | shrink small | shrink thin | Small as a sneeze. You feel one coming. |
| S1 | bow out | bow low | It bows. The bow takes all night. |
| S1 | make its way | make its bed | It makes its way, and keeps the way. |
| S2 | under the lamp's own lid | under the lamp's own lip | The lamp grows a second lid. It takes the other one. |
| S2 | to the place we name: this lamp | to the place we name: that lamp | "This lamp," it agrees, and names your porch light Lamp. |
| S2 | down the narrow neck | down the narrow nook | It stops halfway and waves. |
| S2 | among its own cushions | among its own curtains | It takes your cushions so it has some. |
| S3 | before anyone leaves | before anyone laughs | Nobody may leave until it is ready. It is not ready. |
| S3 | by the count of five | by the count of nine | It counts in its own numbers. |
| S3 | now and not after | now and not often | Now. And then again, every now. |
| S3 | while the lamp is warm | while the lamp is worn | It warms the lamp itself and takes its time. |
| S4 | harming nothing on the way | harming nothing in the way | On the way, nothing. On arrival, your teapot. |
| S4 | with no twin left behind | with no twin left beside | No twin. A cousin. |
| S4 | holding no grudge | holding no grapes | No grudge. Just a very long list. |
| S4 | and hearing no new wish | and heeding no new wish | It hears none, and guesses. |

## 4. Round flow

Kit phases LOBBY → PREP → R1 → BREATHER_1 → R2 → BREATHER_2 → R3 → COMPLETE | FAILED. Positions carry over (RULING).

- **R1.** 3 wisps. Clear = all dead. Limit 300000 ms.
- **R2 (teaches the finale).** 2 wisps, then 2 more. A 2-slot practice sentence (`Let the Smoke [P1] [P2].`): P1 "sit down" or "stand up" (public trap: "stand up"), P2 "on the chair" or "on the roof" (public trap: "on the roof"); no ending; complete one practice wish (lamp + wish, or solo wish). A wrong practice wish only shows a twist line. Nothing carries into R3. Clear = 4 wisps dead and one practice wish. Limit 300000 ms.
- **R3.** At entry: draw, deal, `attemptId = 1`. Limit 360000 ms.
  1. Pool traps by talking (or walk the pages).
  2. Lamp-holder `beginOpen{attemptId}` at `hall`.
  3. Wisher `beginWish{attemptId, words, ending}` at `spine`. The lamp hold must stay live (see below). Credit pauses while a wisp is at `hall`. Solo: no wisp at `spine`.
  4. `finishWish` at 5000 credited ms, everything live at receipt, judges. Right = win. Wrong = twisted +1, `attemptId` +1, new draw and deal, both holds end with the 3000 ms cooldown.
  5. **Another voice (R3):** while 3 or more seats are able, the seat that read the last twisted sentence cannot read the very next one (`VOICE_SPENT`). It can still hold the lamp. It lifts when fewer than 3 are able. The lamp-holder may also let go while the wrong name shows: no wish is spent, and **the voice passes on**: the dropped Wisher cannot re-read next (while 3+ are able). This is only for a deliberate release or walking off; a hold cap, a down or a tracking blip passes nothing on.
- **Lamp dropped mid-wish:** the wish hold is cancelled. No twist, no attempt change, nothing revealed (DESIGN DRAFT: only a judged sentence costs).
- **Wisher cannot hold both** (one channel per actor).

### Tier = min(2, twisted + offers taken)

| Tier | Lunge every | Wisp cap |
|---|---|---|
| 0 | 11000 ms | N |
| 1 | 9000 ms | min(2N, 12) |
| 2 | 7000 ms | min(3N, 12) |

Whenever the tier rises (twist or accepted offer), spawn up to the new cap, at most N at once. The tier change is public; who took the offer stays private. Refill every 30000 ms, no catch-up.

## 5. Pressure and combat

- **Smoke lunge** (OWNER "dodge"): from R3 +7000 ms, then at the tier period, doubled for solo and ×1.4 for a duo (solo 22000/18000/14000, duo 15400/12600/9800 ms). Public 1500 ms tell naming a node (two different nodes for N ≥ 5, when two are occupied): the node of a picked able hero, rotating, never the same hero twice running if another is eligible, never the seat in a wish hold. All there at impact take 20. Move away, or `sidestep` in the last 500 ms. A lamp-holder cannot sidestep while holding: take the hit (hold survives) or release.
- **Room tells.** A room tell is one attack record `{id, kind, nodeIds, hitAt, evaded:[]}` with no `targetId`. Any able hero in a named node may `sidestep` in the last 500 ms; that adds them to `evaded` for that attack only and never cancels it for others. At impact it hits every damageable hero in a named node who is not in `evaded`. In a seat's own snapshot, a room tell naming that seat's node also carries `targetId: <that seat>`, so the host's existing physical-sidestep check works unchanged. Public views never carry that field.
- **Holds:** lease 1500 ms, holdAck every 500 ms. Damage does not cancel a hold (RULING). Lamp hold cap 20000 ms. Wish hold is the committed final channel: immune, cap 8000 ms total elapsed (paused time included). Every ended lamp or wish hold: 3000 ms re-begin cooldown for that actor. The cooldown does not start when a hold ends because of ALL-STOP, host loss or an unsettled roster.
- **Wisps** (20 HP / 10 dmg LOCKED): move one hop every 4000 ms; first attack at spawn + 6000 + 1500 × (serial mod 3) ms, then every 6000 ms; 1000 ms tell. A wisp at `hall` (solo: `spine`) smothers: wish credit pauses.
- **The Smoke cannot be struck** (conductor ruling, round 2). It is never in `strikeTargets`; `strike{targetId:'smoke'}` answers `SMOKE_UNTOUCHABLE` ("the Smoke cannot be fought, only out-worded") and changes nothing. There is no stun, suppression or recovery loss.
- **Revive** 3000 ms to 50 HP (LOCKED).

## 6. Win and loss codes

| Code | Trigger | Order |
|---|---|---|
| `ROUND_TIME_UP` | 300000 ms R1/R2; 360000 ms R3 | 1 |
| `PARTY_WIPED` | zero living seats, non-empty roster | 2 |
| `INSUFFICIENT_ROSTER` | retained seats < 2 in multiplayer, after expiry | 3 |
| `LAMP_WISH_TWISTED_X3` | 3rd wrong `finishWish` (OWNER) | 4 |
| `LAMP_SEALED` | true words, ending `seal` | last |
| `LAMP_FREED` | true words, ending `free` | last |

## 7. Commands

All carry `commandId` (non-empty string) + `stopGeneration` (integer). Kit envelope errors on every command: `INVALID_COMMAND, UNKNOWN_PLAYER, NOT_CONNECTED, STALE_GENERATION, HOST_PAUSED, STOPPED, TRACKING_LOST`. Error order after envelope: `PLAYER_DOWNED`, phase, `STALE_ATTEMPT`, node, state.

| Command and payload | Phase | Effect / reply | Errors |
|---|---|---|---|
| `begin{}` (host) | LOBBY | mode declared | NOT_HOST, WRONG_PHASE, INVALID_PARTY, SEATS_NOT_CONNECTED, INVALID_LAYOUT |
| `start{}`, `skipBreather{}`, `resume{}` (host) | kit | | NOT_HOST, WRONG_PHASE, NOT_STOPPED, SEATS_NOT_CONNECTED, HAUNT_OVER |
| `allStop{}`, `trackingState{state}`, `holdAck{channelId}`, `cancel{channelId}` | any | kit | HAUNT_OVER, INVALID_TRACKING_STATE, NO_ACTIVE_HOLD, STALE_CHANNEL |
| `move{toNodeId}` | PREP..R3 | one edge, cancels own hold/revive | UNKNOWN_NODE, FORBIDDEN_NODE, NOT_ADJACENT, WRONG_PHASE |
| `pickupItem{itemId}`, `dropItem{itemId}` | any | none | ITEM_UNAVAILABLE |
| `strike{targetId, weapon?}` | R1-R3 | wisp id (`smoke` is always refused) | SMOKE_UNTOUCHABLE, NOT_FOUND, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING |
| `sidestep{}` | R1-R3 | evade | NO_CHARGE, TOO_EARLY, ALREADY_CHANNELLING |
| `revive{targetId}`, `cancelRevive{}` | R1-R3 | 3000 ms | NOT_DOWNED, NOT_CONNECTED, WRONG_NODE, ALREADY_CHANNELLING, NO_ACTIVE_REVIVE |
| `beginOpen{attemptId}` | R2, R3, multiplayer | lamp hold → `{channelId, completeAt, leaseExpiresAt}` | WRONG_PHASE, STALE_ATTEMPT, WRONG_NODE, LAMP_TAKEN, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `beginWish{attemptId, words:[s1,s2,s3,s4], ending:'seal'\|'free'}` | R2 (2 words), R3 | wish hold → `{channelId,…}`; reply identical for right and wrong words | WRONG_PHASE, STALE_ATTEMPT, WRONG_NODE, INVALID_COMMAND, UNKNOWN_WORD (not in that slot's public list), LAMP_CLOSED, WISH_TAKEN, VOICE_SPENT, COOLDOWN, ALREADY_CHANNELLING, ROSTER_UNSETTLED |
| `finishWish{attemptId, channelId}` | R2, R3 | `{granted:true, ending}` or `{granted:false, twisted:n, word, line}` (R2 practice: `{granted:true, practice:true}` / `twisted:0`) | STALE_ATTEMPT, NO_ACTIVE_HOLD, STALE_CHANNEL, HOLD_TOO_SHORT, LAMP_CLOSED, ROSTER_UNSETTLED |
| `takeOffer{offerId}` | R3 | heal 40, tier +1, add lookalike → `{word}` to sender | OFFER_STALE (unknown, expired, not yours, cap reached: one code), ROSTER_UNSETTLED |

Any other command type answers `UNKNOWN_COMMAND`. Engine error messages never repeat client text. Revives of one target run side by side: the first to finish wins and the others are dropped without an error.

Words are sent as their exact display strings. Replay key `[pid, commandId]`. An old `attemptId` never judges or penalises.

## 8. Views and privacy

**Public (TV, all phones):** phase, round clock, roster (name, node, connected, down, holding lamp/wish), Smoke HP (constant), wisps, lunge tells, tier, the four slot word lists (alphabetical) including any lookalikes, the two ending texts, `attemptId`, twisted count, each twisted word and line, lamp open yes/no, wish progress ms.

**Private `you`:** own HP, hold ids and cooldowns, `notebook.traps` (your trap words with slot), `notebook.sweet` (lookalikes you accepted), `offer {offerId, expiresAt}` when yours, `voiceSpent` (true: another seat must read). Solo `notebook.traps` holds only pages visited.

**Never outside server state, checkpoint and Director log:** true words, chosen set before R3 entry, page contents (in solo the node and surfacing time of page k are public), future offer order, who took an offer. The chosen words of a `beginWish` in progress are self-view only. After a terminal result the debrief may show the true sentence.

Tests must show byte-identical unauthorized payloads, lengths, ids and send times for two different truth draws over identical public history, up to the first `finishWish` result.

## 9. Seat loss, tracking, stop and resume

- **Disconnect (non-host):** that seat's holds and revive cancel. Within 60000 ms grace it stays living, traps stay with it. Past grace and unexpired: `ROSTER_UNSETTLED` for `beginOpen/beginWish/finishWish/takeOffer`, wish credit, offer timer and lunge schedule for new targets pause, no twist. **The round clock does not pause**; `judgeUnsettled` resolves only the round timeout and the third twist. `PARTY_WIPED` and `INSUFFICIENT_ROSTER` wait for reconnect or the expiry batch.
- **Expiry:** all its trap words, any page still to surface, and its sweet-word notes are dealt round-robin to remaining seats in ordinal order (no knowledge is ever lost). A trap word is re-dealt only until two remaining seats hold it (one, if only two remain), never twice to one seat. Lunge node count stays as fixed at `begin`; wisp cap uses N at `begin`.
- **Reconnect:** same seat, node, HP, notebook; no automatic re-hold.
- **Tracking lost:** holds cancel, outgoing actions refused; immune and not newly targeted after 2500 ms; an already open tell still hits the last known node. An open offer keeps running.
- **ALL-STOP:** any seat. Holds cancel (no twist), clocks freeze, offer and lunge tell are kept. **Resume:** same generation; tells re-issued with full 1500 ms (kit `retelegraph`); an open offer gets its full 8000 ms again. Host loss freezes the same way until reconnect or promotion.
- **PREP expiry:** fresh lobby, new nonce, so a new draw.

## 10. No dead states

Every non-terminal state has a legal move toward the win, a running loss clock, or is a declared freeze that ends by resume, reconnect or expiry.

- **LOBBY / PREP:** host can `begin` / `start`; players can move. No clock, by shared rule.
- **BREATHER:** ends itself at 45000 ms.
- **R1/R2/R3:** the round clock always runs, so `ROUND_TIME_UP` bounds every state, including unsettled roster.
- **Some hero down:** a living hero can move and revive (graph connected). None living: `PARTY_WIPED`.
- **All living heroes tracking-lost or disconnected:** round clock still runs.
- **Cooldowns (3000 ms):** finite. **Another voice:** applies only with 3+ able, so someone else can always read.
- **Smothered:** wisps have 20 HP, one hit; refill is 30000 ms apart, so a clear window exists.
- **R3 win always open:** exactly one true sentence exists in the public lists (lookalikes only add wrong words), both endings accepted, all traps are held by retained seats or readable pages (at 3+ seats by two of them), and with 2+ retained seats lamp and wish can be held together.
- **STOPPED / host paused:** frozen on purpose; host resume, host return, or 60000 ms expiry and promotion. Empty roster: kit freezes, session cleanup.

## 11. Pacing targets (measured)

Floor 5 s plus walking. Gate (round 2), 40+ seeds, builder and reviewer bots: ordinary wins at least 90% (solo 75%) with median R3 90-180 s; sloppy 60-90% (solo at least 25%).

**Measured (40 seeds).** See the round 2 table below.

| Seats | Builder ordinary | Builder sloppy | Reviewer ordinary | Reviewer sloppy |
|---|---|---|---|---|
| 1 | 32/40, 103.5 s | 11/40, 107 s | 40/40, 95.2 s | 29/40, 104.2 s |
| 2 | 37/40, 101.5 s | 32/40, 113.5 s | 40/40, 90.8 s | 25/40, 101.8 s |
| 3 | 40/40, 102.5 s | 32/40, 114 s | 40/40, 90.6 s | 37/40, 102.2 s |
| 4 | 39/40, 102.5 s | 33/40, 202.5 s | 40/40, 90.6 s | 37/40, 97.2 s |
| 6 | 38/40, 103 s | 36/40, 122 s | 40/40, 90.6 s | 37/40, 102.6 s |
| 8 | 39/40, 102.5 s | 36/40, 209 s | 40/40, 90.6 s | 37/40, 110 s |

Wins, median R3 of won runs. **One miss:** the reviewer's sloppy bots win 37/40 (92.5%) at 3, 4, 6 and 8 seats, above the 90% ceiling (39/40 before round 2 at 4 seats). Their losses are all third twists from mis-heard words, which no timing number reaches. Sloppy medians are not gated; builder 4 and 8 sit near 200 s.

Numbers changed in round 2: page times 0/35000/70000 → 0/38000/76000 ms; lunge period doubled for solo and ×1.4 for a duo (new). After the round 2 re-check: page times 0/40000/82000 ms (solo with a waiting bot was 85.8 s) and the slot-order deal at 3 seats; the table above was measured before both. Final engine: builder bots, 200 seeds, ordinary 81% solo and 96.5-99% at 2-8 seats (medians 107-110 s), sloppy 36% solo and 70.5-87.5% at 2-8. Reviewer bots, 100 seeds, ordinary 100% everywhere (medians 91.5-101.5 s), sloppy 100% solo and 87-93% at 2-8.

### Engine readings (DESIGN DRAFT, settled while building)

- `attemptId` is a string: `practice-1` in R2, `wish-1`, `wish-2`… in R3.
- A tier rise from an offer spawns wisps exactly like a twist.
- The offer cap counts accepted offers (2 per run).
- A wisp on the smother node at `finishWish` receipt answers `LAMP_CLOSED`.
- **Safety-stop residual:** any seat can ALL-STOP during every wish and so block the finale (accepted, as in other haunts).
- Being disconnected at impact avoids a hit; re-joining before impact does not (Pharaoh r2 ruling).
- The cooldown exemption for an unsettled roster applies to a hold that reaches its cap while the roster is unsettled.

## 12. Tests (`lamp-haunt.test.js`)

1. Full wins: solo, duo, 4, 8; both endings.
2. Every loss code; timeout and the third twist also while a seat is past grace and unexpired (wipe and roster wait for the expiry batch).
3. Draw: true word per slot is uniform over seeds; no answer constant in source data; `finishWish` is the only path that evaluates.
4. Brute-force bot with no notebook that conditions on the published twist word: win rate over 20000 seeds below 2%. A duo Wisher bot using only its own notebook stays near 9.5%.
5. Twist names a word that is in the sentence and wrong; random among wrong slots; identical for equal wrong sets.
6. Trap split: every page has one trap per slot; party union is all 12; still 12 after any expiry order.
7. Lamp dropped, lapsed lease, stale `channelId`/`attemptId`, 1499/1500 ms ack, duplicate ids, `finishWish` at 4999/5000 ms.
8. Offer: heal, lookalike added, cap 2, expiry, double take, not yours.
9. Striking the Smoke changes nothing; one regression test per round 2 fix (page timer, two-copy deal, random offers, another voice, fixed error text, side-by-side revives).
10. Privacy (section 8) across TV, host, promoted host, reconnect, debrief, restore, errors.
11. **Respect scan:** regex `/djinn|jinn|genie|demon/i` over every word, line, id, event type and error, every engine view and public log, **and every host frame, public status, TV and console text for haunt type `lamp`, with the genre forced to index 5**: zero hits.
12. Chunked vs coarse over 50+ seeds (`LAMP_EQUIV_N`); checkpoint/restore mid-wish; `restore(cp, realNow)`.
13. Six hand mutants killed: lamp not required; wisp smother removed; twist picks first wrong slot; traps not redealt on expiry; lookalike accepted as true; third twist not losing.

## 13. Reuse

- `haunt-kit.js`: `createHauntKit`, `createMulberry32`, `freshNonce`, `floorMs`, `validateLayout`, `damageWindow`, `newHold`, `holdResult`, `requireHold`, `holdAck`, `cancelCommand`, `cancelHold`, `expireHolds`, `down`, `revive`, `retelegraph`, `rosterStatus`, `dispatch`, `expireSeats`, `checkpointCore`, `restoreCore`, `judgeUnsettled` hook.
- `sage-haunt.js`: `distMap`, attempt ids (`nextAttempt`), add movement/attack (`moveImp`, `startImpAttack`, `resolveDueAttacks`), suppression (`suppressSage`, `expireSuppression`), `completeRevives`.
- `brute-haunt.js`: `judgeUnsettled` pattern. `demon-haunt.js`: private-view and neutral offer-error **pattern only**, none of its names.

## 14. DESIGN DRAFT register

| Choice | Value |
|---|---|
| Nodes: lamp / desk / pages | hall / spine / corner-a, tribute-door, mouth |
| Slots, words per slot, sets | 4, 4, 4 |
| Trap pages | 3 × 4, surfacing at 0 / 40000 / 82000 ms |
| Wish hold / cap; lamp cap; re-begin | 5000 (SOURCE-like, borrowed from H5 rituals) / 8000; 20000; 3000 ms |
| Offer first / period / open / cap | 20000 / 30000 / 8000 ms / 2; heals 40, tier +1 |
| Lunge start / tell / periods | 7000 / 1500 (OWNER ~1.5 s) / 11000, 9000, 7000 ms; solo ×2, duo ×1.4 |
| Two lunge nodes from | 5 seats |
| Wisp step / first attack / period / refill / cap | 4000 / 6000+1500×(serial mod 3) / 6000 / 30000 ms / 12 |
| Round limits | 300000 / 300000 / 360000 ms |
| Trap copies | 2 at 3+ retained seats, else 1 |
| Another voice | from 3 able seats, R3 only |

## 15. Open owner questions (default is what gets built)

- **O-1** Is a per-match random answer (no authored answer list) acceptable? **Default: yes.**
- **O-2** Ending chosen by the Wisher, both valid? **Default: yes.**
- **O-3** Dropped in round 2: the Smoke cannot be struck, so there is no recovery loss.
- **O-7** Boss HP 200/100 (LOCKED) is now display-only. Keep showing it, or drop it from the views? **Default: keep in data, do not draw a bar.**
- **O-4** **Settled in review:** 40 HP, one lookalike and one tier.
- **O-5** Should solo notebook pages vanish when you walk away (memory test)? **Default: no, kept.**
- **O-6** Words are English only and rely on talk. **Default: keep;** players may point.

## 16. Kit gaps (local to the engine)

Two concurrent keyed holds with paused credit, per-actor re-begin cooldown, hold caps, private per-viewer notebook, redeal on expiry.

## Shared replacement text (copied from H2-01) · DESIGN DRAFT

Copied verbatim from the reviewed specs. Where it conflicts with the numbered sections above, the sections above win: objective holds are not cancelled by HP damage; one lamp hold and one wish hold may be live at once, each exclusive; seats are not moved to hall at round start; hold caps, cooldowns and timer pauses apply as stated above. The boss strike, stun and threshold rules below do not apply: the Smoke cannot be struck.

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
- During play revive{targetId} requires another connected downed hero ≤1 hop away (side-by-side revives of one target are allowed here). As in Demon this is a kit-busy timed revive, outside the hold map, auto-resolving after 3000 uninterrupted ms to 50 HP and 0 Sanity. cancelRevive takes no target. Recheck range and state. No use-speed adjustment. Clamp meters to 0–100. Zero Sanity alone never downs a hero.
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
