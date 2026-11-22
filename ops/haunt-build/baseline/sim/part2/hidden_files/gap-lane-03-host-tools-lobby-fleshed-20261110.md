# Host Tools + Lobby — FLESHED (Lane L03, Gap-Filling Wave)
Date: 2026-11-10. Status: DESIGN DRAFT only — NOT Phase 2 code, NOT user-locked.
Lane: B2-05 host tools + lobby, fleshed from `host-tools-lobby-20261110.md` (the base file).
Do NOT edit any master file. The user folds this file in after locking.

## 0. How to read this file

- **LOCKED** = user-locked, with file + section cited. **PROPOSED** = this lane's
  recommendation, with reasoning, awaiting the user's lock. **OPEN** = a question
  for the user, listed in §9. Nothing else in this file is a lock.
- **×10 rule:** base magnitudes are multiples of 10. Affinity / tier true
  percentages may produce non-×10 results. The only non-×10 numbers here are
  ones already USER-LOCKED elsewhere and cited as such (bag-open 3s, sound
  stun 3s, Freeze 3s, room code 4–6 chars, 5 anchors, ALL-STOP 2s, capture
  windows −3s/+5s and −5s/+5s, Hacker 1%/s up to 30%).
- **Scope:** everything in this file is design for Phase 2+ unless it is
  explicitly marked **IN 0/1** (already in the Phase 0/1 constitution).
  Phase 0 = lobby + QR + ALL-STOP only. Phase 1 = one room, 5 anchors,
  relocalize in the dark only. No shop, Director, monsters, items, or TV
  vending in Phase 0/1 code — `phase0-phase1-nemotron-overseer-spec.md` §2–§3.
- **Sources read in full:** `host-tools-lobby-20261110.md` (base, all 35 OQs),
  `phase0-phase1-nemotron-overseer-spec.md` (§2 constitution, §3 Phase 0,
  §4 gates, §5 Phase 1), `mom-inc-pre-haunt-tutorial-jumpscares-20261109.md`
  (T-01–T-12, S-01–S-10), `ghost-hunter-mom-waller-persona.md` (Mom → Waller
  arc, tier mapping), `visual-style-recording-tv-vending.md` (§2 recording,
  §3 TV jobs, §5 locked merchant rules, §6 framing), `decisions-20261110-user-locks.md`
  (§A–K), `mystery-box-20261110.md`, `item-combining-crafting-20261110.md`
  (§6 table, §10), `numbers-economy-fleshed-20261110.md` (§1–§3),
  `haunt-levels-roguelite-three-rounds-20261109.md` (§3 rounds, boss rows).

### 0.1 Locks carried in (do not re-litigate here)

| Lock | Value | Source |
|---|---|---|
| Haunt math V2 | G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11 | `decisions-20261110-user-locks.md` §E1 |
| Damage tiers C-14 | Basic 100% / Mythology 130% / Religious 150% / 180% on religious match; tier follows weapon level | `decisions-20261110-user-locks.md` §I |
| Combo Reading A | Same-sect 200%, other-sect 170%, myth/crime 150% | `item-combining-crafting-20261110.md` §0; task brief |
| Crafting §10 | All 25 questions RESOLVED (50% fail both destroyed, no un-combining, nailed-bat pull-out 10s, both items consumed, material combos L1, no guessing below L3, fire-hammer burn 10 total/10s, salt split, COM-84 Fire Torch, combined keeps base uses, combined pawn = locked formula on base + 20, Block Glock chain-fed 10s, recipe learning by watching/clue item, table channels 2s/1s/10s/3s, table in any phase, no second combination, Director decides unlisted pairs) | `item-combining-crafting-20261110.md` §10; `crafting-open-questions-resolved-20261110.md` |
| Crafting table placement | Next to the shop, to the RIGHT, L-formation; shop at the corner; mystery box LEFT | `item-combining-crafting-20261110.md` §6; `mystery-box-20261110.md` §0 |
| Sikh projectile | Spicy Pocket Sand D294 | `decisions-20261110-user-locks.md` §X (per task brief) |
| Uses ≠ durability | Uses = base 3 +1/level (L0 3, L1 4, L2 5, L3 6); durability = 10/20/30 swings/throws (weapons-master) | `decisions-20261110-user-locks.md` §C6; task brief |
| Sound stun | 3s | `decisions-20261110-user-locks.md` §C10 |
| Freeze spell | 3s | Task brief; `spells-fleshed-20261110.md` OQ-02 (locked by the numbers file) |
| No animated/CG hands | Never rendered; the fist is the player's REAL hand | `decisions-20261110-user-locks.md` §J |
| No move-speed change | Ever (C-13) | `decisions-20261110-user-locks.md` §G.12 / §C12 |
| No physical items | Everything AR/digital | `phase0-phase1-nemotron-overseer-spec.md` §2 |
| No prayer texts | 208 prayers are [USER TO RECORD] via KIRIKO; reading-only sacred texts (Quran, Torah, Guru Granth/Gutka) never weapons, never quoted/paraphrased | Task brief; `spells-fleshed-20261110.md` |
| Satire rule | Satirize the institution/stereotype, never punish a player for their real belief | `ghost-hunter-mom-waller-persona.md`; base file §0 |
| Shop prices | Necklace 50 / blessing water 30 / sound 40 / rotating weapon 60 / healing item 20 | `numbers-economy-fleshed-20261110.md` §1.3, §2 (see OQ-L03-01: decisions log §A15 earlier said DEFERRED) |
| Off-class 3× | Single rule: off-class shop price = 3× listed price | `numbers-economy-fleshed-20261110.md` §2.4; `religion-levels-affinity-shop-20261109.md` |
| Pawn formula | 50% rounded down to nearest 10 + spent 10 flat + gold +10 | `numbers-economy-fleshed-20261110.md` §2.4 |
| XP scale / gates | C6/roguelite scale; belief L2 at player Level 5, L3 at player Level 10 | `numbers-economy-fleshed-20261110.md` §3.2; `roguelite-layer-20261110.md` L207–208 |
| Gun / boss damage | 20 | Task brief (see OQ-L03-03: source file labels this a proposal) |
| Boss HP | 200 / solo 100 | Task brief (see OQ-L03-03: source file labels these DRAFT) |
| Stun milestone | 50 damage in 5s = 2s stun | Task brief; `boss-fights-r3-20261110.md` |
| Tier × affinity order | Tier-first, then affinity multiplicative, exact | Task brief |
| Health / Sanity | 100 each | Task brief |
| Affinity L2/L3 | +20% / +30% | Task brief (see OQ-L03-02: decisions log §C11 says percentages stay DRAFT) |
| Affinity L1 | +10% | `decisions-20261110-user-locks.md` §C6/§E |
| Mystery box cost | 40 — PROPOSED, not locked | `mystery-box-20261110.md` §1 |
| Mystery box pool | Excludes L3 belief weapons and Block Glock — PROPOSED | `mystery-box-20261110.md` §2–§3 (per task brief; base file says pool excludes L3 belief weapons) |
| Mystery box off-class | Flat 40, NO 3× rule — PROPOSED | `mystery-box-20261110.md` §5 |
| TV room | TV is in ONE OF THE 3 ROOMS or the STARTING HALL | `decisions-20261110-user-locks.md` §C3 |
| Currency | Persists only within the party night | `visual-style-recording-tv-vending.md` §5 |
| Hacker discount | 1% per second, up to 30% cap (max 30s); hack duration itself OPEN | `decisions-20261110-user-locks.md` §A14 |
| Merchant during round | Corporate Capitalist BAAL-lance Worshiper (full price); Hacker / Computer Scientist (hack, discount, vulnerable while hacking) | `visual-style-recording-tv-vending.md` §5 |
| Bag | Visual only; opens by rotate-to-landscape AND drag handle up, 3s channel, no quick-draw, no use-speed exemption | `decisions-20261110-user-locks.md` §B1 |
| Rounds | 3 rounds: Learn / Waves / Boss | `haunt-levels-roguelite-three-rounds-20261109.md` §3 |
| ALL-STOP availability | From every state | `phase0-phase1-nemotron-overseer-spec.md` §2, §3 task 3, §4 gate 7 |

---

## 1. ALL-STOP — the exact wording, as a proposal for the user to confirm

This is the headline open item of this lane. The Phase 0/1 spec already
contains the wording as spec text; the alignment synthesis flags it as
**not yet user-confirmed as a locked gate wording**. This section presents
the exact wording, the two readings it can bear, and the consequences of
each — so the user can lock one line, not a paragraph.

### 1.1 The exact proposed wording (PROPOSED — user to confirm as the lock)

> **ALL-STOP is a top-level XState transition, available from EVERY state
> (lobby, scan, tutorial, fade, haunt, reel, shop, debrief). Pressing it
> stops the host actor, and stopping the actor stops ALL outbound
> broadcasts within 2 seconds. An "ended" state merely reachable from all
> states does NOT satisfy this gate.**

Source of each clause:
- "Top-level transition from every state" — LOCKED, `phase0-phase1-nemotron-overseer-spec.md`
  §2 (Safety) and §3 task 3.
- "Stopping the actor must also stop all outbound broadcasts" — spec text,
  `phase0-phase1-nemotron-overseer-spec.md` §3 task 3. **Not yet confirmed
  as a user lock** (synthesis flag; base file §3.1 / OQ-06).
- "Within 2s" — LOCKED timing, Phase 0 PASS: "press on host, all 4 phones
  stop within 2s. Press on a phone, host + other 3 phones stop within 2s"
  (`phase0-phase1-nemotron-overseer-spec.md` §3).
- "Ended state reachable from all states does NOT satisfy" — LOCKED
  distinction, carried in the base file §3.1 from the scaffold-check
  elaboration.

### 1.2 Reading A vs Reading B — what changes

| | Reading A — transition only | Reading B — transition + broadcast stop (the proposed wording) |
|---|---|---|
| **What the gate checks** | The XState machine has a top-level `ALL_STOP` transition from every state; pressing it moves every client to the STOPPED screen. | Everything in A, PLUS: after the press, no outbound broadcast (state snapshot, Director event, trigger, reel frame, shop update) leaves the host for more than 2s; the socket actor itself is stopped, not merely flagged. |
| **What it catches that the other misses** | A machine that has the transition but keeps a stale socket actor alive, re-broadcasting the pre-stop state or a queued Director event after the stop. Under A, that machine PASSES the gate while still scaring a player after they pressed stop. | That machine FAILS the gate. The broadcast-stop clause is the only part of the wording that catches a live socket after a dead machine. |
| **What it costs the coder** | A transition table + a STOPPED screen. | Generation fencing on the invoked socket actor (`phase0-phase1-nemotron-overseer-spec.md` §3 task 3: "Sockets live in an invoked actor with generation fencing. No new socket listener per state entry"), plus a test that asserts zero outbound frames after the stop. |
| **Failure mode if the user locks the WRONG reading** | If A is locked and a later phase adds the Director, a vetoed or queued Director event can fire after ALL-STOP, because nothing in the gate forbids a broadcast after the transition. The safety promise ("pressing stop stops everything") would be false in exactly the phase where it matters most. | If B is locked, the only cost is a stricter test. There is no gameplay cost: no legitimate broadcast needs to leave the host after a stop, because the STOPPED screen is itself delivered as the final snapshot before the actor stops (see §1.3). |
| **Interaction with reconnect** | Under A, a reconnecting phone can re-receive a stale pre-stop snapshot and re-enter the haunt. | Under B, the reconnect path must re-send ONLY the STOPPED state until the host resumes (Phase 0 PASS: "repeat after a reconnect: stop must still work, no duplicate broadcasts, no ghost events"). |

**Recommendation (PROPOSED): lock Reading B, verbatim as §1.1.** Reasoning:
the 2s timing is already locked, so the broadcast clause adds no new
number; it only makes the already-locked timing testable against the
actual failure (a scare firing after a stop). Reading A leaves the most
dangerous failure mode untestable. The user locks it by confirming the
§1.1 wording — see OQ-L03-04.

### 1.3 What ALL-STOP does, state by state (fleshed from base file §3.2)

The table below is the same for every phase; the only thing that changes
is what is on screen when the press lands. All rows are IN 0/1 for the
lobby/scan rows and LATER (DRAFT) for the haunt rows.

| Effect | What happens | Timing | Status |
|---|---|---|---|
| Phones freeze | Every phone shows the STOPPED screen; any jumpscare in progress stops immediately, including a T-01–T-12 tutorial jumpscare mid-play | Within 2s of the press (LOCKED) | IN 0/1 (freeze); LATER (jumpscare cut) |
| Broadcasts stop | Host actor stops; no outbound broadcast after 2s; no duplicate broadcasts; no ghost events | Within 2s (PROPOSED lock, §1.1) | IN 0/1 as spec text; lock pending |
| AR overlays clear | Test marker / overlay freezes, then clears to a plain safe screen; in later phases monster / haunt overlays clear, fog / grain / flicker cut to the safe grade | With the freeze | IN 0/1 (marker); LATER (haunt overlays) |
| Audio cuts | Room tone cuts (see OQ-L03-05: silence vs one low room-tone layer — the ambient file says one room-tone layer always remains, `mom-inc-pre-haunt-tutorial-jumpscares-20261109.md` S-01; whether that applies to STOPPED is OPEN) | With the freeze | PROPOSED silence; OPEN |
| TV freezes | QR/lobby screen freezes on STOPPED; in later phases reel / shop / merchant freeze and the TV shows STOPPED, not the reel | With the freeze | IN 0/1 (lobby); LATER (reel/shop) |
| Audit log | ALL-STOP logged with seq + hash (append-only, hash-chained; `audit.ts` verify() names the first broken seq) | At the press | IN 0/1 |
| Director proposals | Discarded, not queued | At the press | LATER (DRAFT) — see §2 |
| Scream meter | Stops redirecting the monster | At the press | LATER (DRAFT) |

### 1.4 Who can press it, and how (fleshed)

- **Host:** one large on-screen button, top of screen, always on top, always
  tappable/clickable, in every state (IN 0/1). Keyboard shortcut PROPOSED:
  no shortcut is named in any source file; the base file §3.3 proposes
  Spacebar and flags it OPEN (base OQ-09) because Spacebar is hit while
  typing a room code. **This lane's recommendation (PROPOSED): do not bind
  a keyboard shortcut until the host dashboard has a dedicated key that is
  never a typing key — the on-screen button is the control; a shortcut is
  a convenience, not a safety requirement.** Reasoning: the safety
  requirement is availability from every state, which the button already
  satisfies; a mistyped shortcut that fires ALL-STOP mid-haunt is a
  false stop, and a shortcut the host cannot hit by accident while typing
  does not exist on a standard keyboard except keys (e.g. F-keys) the host
  cannot find in the dark. See OQ-L03-06.
- **Every phone:** one large on-screen button, pinned to a screen corner in
  portrait play, reachable in every scene (Lobby / Scan / Play, and later
  every haunt scene), WITHOUT opening the bag — the bag-open is a 3s
  channel (LOCKED, `decisions-20261110-user-locks.md` §B1) and ALL-STOP
  must never be behind it. One tap, no confirm dialog, no second tap, no
  hold. A confirm dialog on a safety stop is a failure mode (base file §3.3).
- **Shouted STOP:** the host welcome (§4.1) tells players they can shout
  STOP and the host stops it. That is a human promise, not a voice command:
  no file locks a voice-triggered ALL-STOP, and this lane does NOT propose
  one — a mic-triggered stop would false-fire on a scream, which is the
  one sound the game is designed to produce. The host's ear is the trigger.
  Recorded here so a later reader does not invent a voice command from the
  welcome line. See OQ-L03-07.
- **T-11 teaches it:** the tutorial jumpscare T-11 ("BANG!" + balloon pops
  on TV, Mom says "All stop, sweetie.") is the second press — the first
  press is a calm test-press in the lobby (§4.2 step 1), so every player
  has pressed ALL-STOP twice, once calm and once scared, before the real
  haunt starts. Source: base file §3.3, §6.4; tutorial file T-11 row.

### 1.5 Resume after ALL-STOP (fleshed)

- **Default (PROPOSED): resume-to-lobby only.** The host resumes from the
  STOPPED screen back to the lobby; the party re-readies with a fast
  re-ready (PROPOSED: one tap per player, no re-scan of the QR, no re-pick
  of character — base OQ-10). Reasoning: resuming a haunt mid-scare after
  a stop is a new scare the players did not consent to in that moment, and
  the fade (§5.8) cannot be re-entered mid-way without re-running its
  strips, which would announce the fade — the one thing the fade must
  never do. Resume-where-stopped is NOT proposed; see OQ-L03-08.
- **Accidental press cost (PROPOSED): free.** No currency lost, no XP lost,
  no badge progress lost (base OQ-11). Reasoning: punishing a safety press
  trains players not to press it. The audit log still records the press,
  so a pattern of accidental presses is visible to the host without any
  player being charged for it.
- **Resume after a Director-era stop (LATER, DRAFT):** the Director's
  discarded proposals are not re-proposed; the next round starts from a
  fresh Director beat, not from the interrupted one. The fade does not
  resume mid-way; a resumed night re-runs the tutorial only for players
  who missed it (see §4.6).

### 1.6 ALL-STOP vs the safety boundary

ALL-STOP is the enforcement for the real-physical boundary (LOCKED,
`phase0-phase1-nemotron-overseer-spec.md` §2): no real harm, no real unsafe
eating, no leaving the house, no stairs / no-go zones, no running. A
jumpscare never cues a player to run or to go to a no-go node. No-go
enforcement is by the RULE GATE, not by the Director / LLM (LOCKED, gate 11):
the Director never routes a player, a monster, a noise cue, or a
scream-meter lure toward a noGo anchor, a stair, or outside — even if a
player screams there. The host's no-go marks are rules, not suggestions.
The host cannot override a no-go mark from the Director panel (§2.4).

---

## 2. Director override — DRAFT, Phase 2+ only

Everything in this section is Phase 2+ design. None of it is in Phase 0/1
code, none of it is locked, and none of it may be merged until the live
Phase 1 PASS. The question it answers: when the AI Director proposes
something, what can the human host do about it?

### 2.1 Why it is deferred (not a dodge — the reasons are in the constitution)

1. **No Director exists in Phase 0/1.** The Phase 0/1 spec's scope gate
   (gate 2) rejects any Director code in 0/1, and its PASS list states
   "No physical items, no shop, no Director, no monsters in Phase 0 code.
   If present, REJECT as out of scope" (`phase0-phase1-nemotron-overseer-spec.md`
   §3). An override panel for a Director that does not exist yet would be
   untestable UI.
2. **The Director's output channel is not built yet.** Director proposals
   must pass through the secret-view stripper (`views.ts`, gate 3: "No
   outbound snapshot contains another player's private state, traitor
   context, or full G. Director JSON (later phases) must also pass through
   the stripper"). The override panel is only meaningful once a proposal
   has a defined shape to veto — that shape is a Phase 2 design decision,
   not a Phase 0/1 one.
3. **The rule gate comes first.** Gate 11 (safety) and the no-go rule are
   enforced by rules, not by the Director and not by the host. The override
   panel's hard limits (§2.4) only make sense once the rule gate exists in
   code; until then they are words, not enforcement.
4. **The host's Phase 0/1 job is already full:** room, QR, ready check,
   scan, anchors, no-go marks, ALL-STOP, audit. Adding a proposal queue
   to that screen before the scan PASS is witnessed would split the host's
   attention during the one test that gates everything else.

### 2.2 The split (DRAFT)

- **Director proposes, host disposes.** The Director (AI model doing the
  watching) proposes events, scares, whispers, and haunt beats, per player
  and per anchor, asymmetrically — different messages to people in
  different rooms. The host sees each proposal in the trigger log before
  it fires.
- **Lead time (PROPOSED): 10s.** Reasoning: 10s is a ×10 magnitude, it is
  long enough for a host to read a one-line proposal and tap veto in a dim
  room, and short enough that the Director's beat still lands close to the
  moment it was written for. A longer lead time (20s, 30s) would let the
  house state drift — players move rooms in 10s — and the proposal would
  go stale. A shorter lead time (5s) is not enough to read and decide.
  This is PROPOSED, not locked; see OQ-L03-09 (base OQ-12).
- **Auto-fire (PROPOSED): yes, a proposal auto-fires if the host does
  nothing.** Reasoning: the host is also a person in a dark house watching
  a party, not a full-time operator. A default-deny panel (every event
  waits for host approval) would stall the haunt every 10s and make the
  host the bottleneck for every scare. The host's power is the veto, not
  the approval — silence is consent, and ALL-STOP is always available if
  silence was the wrong call. This is the single most consequential choice
  in this section; it is PROPOSED precisely so the user can reverse it.
  See OQ-L03-09.

### 2.3 Host powers, in increasing strength (DRAFT)

| # | Power | What it does | PROPOSED detail |
|---|---|---|---|
| 1 | Let it run | Do nothing; the proposal fires as written | Default. No tap needed. |
| 2 | Veto one event | That event does not fire; the Director proposes a replacement | Replacement within 10s (PROPOSED — same ×10 lead time as §2.2; the Director should not need longer to re-plan one beat than it had to plan the first). The host CAN veto the replacement too — there is no veto budget in any source file, and inventing one would let the Director out-stubborn the host. But: three vetoes in a row on the same beat is a signal the beat itself is wrong, and the host should use power 3 (skip the beat) instead. See OQ-L03-10 (base OQ-13). |
| 3 | Skip the beat | Skip the current Director beat entirely, move to the next one | Used when a beat lands badly (e.g. two scares back-to-back — the tutorial rule "never back-to-back" applies here too; tutorial file: "Never back-to-back, never max volume twice in a row"). Skipping does not rewind the fade or the round; it moves forward only. |
| 4 | Soften one player | Drop one player to Mom-only views without stopping the group | Carried from the persona file's per-player opt-out: that player stops receiving Waller / bomb-threat content; the group continues. **PROPOSED: the softened player IS told, quietly, on their own phone** ("Mom's looking after you now." — a Mom Phase 1 line, 2–4 words, in the persona's own register). Reasoning: silently changing what one player sees while the group continues is the same shape as the Mom→Waller betrayal the game is built on — doing it to a player without telling them, even kindly, teaches them the handler lies about care. The other players are NOT told (their game is unchanged). See OQ-L03-11 (base OQ-14). |
| 5 | Force the fade | Jump the fade (S-01–S-10) forward, or skip it | **Forward only, never backward** (PROPOSED, carried from base §4.1). Reasoning: re-adding goofiness after the fade has started would read as a bug, not a joke — the players would notice the switch, which is the one thing the fade exists to prevent (`mom-inc-pre-haunt-tutorial-jumpscares-20261109.md`: "Do NOT tell players the fade is happening… the lull IS the scare"). Skipping the fade entirely jumps straight to the genre reveal; the host should only do this if the fade is misfiring (e.g. a player is already overwhelmed before S-05). See OQ-L03-12 (base OQ-15). |
| 6 | ALL-STOP | §1. Always available, overrides everything above | LOCKED availability. |

### 2.4 What the host CANNOT do (DRAFT — confirm)

- **Cannot write a custom Director event in free text mid-round.**
  PROPOSED ban, carried from base §4.1. Reasoning: free-text mid-round
  input is a prompt-injection and pacing risk — the host would be typing
  into the same model that is running the haunt, in the dark, under time
  pressure, with no review step. The host picks from Director proposals,
  not authors new ones. If the user wants host-authored content, the place
  for it is a pre-written line bank the host picks from before the night,
  not a live text box. See OQ-L03-13 (base OQ-16).
- **Cannot reveal the genre, the traitor, or another player's private
  state to any player.** The host's preview (§3.3) is host-only. This is
  gate 3 (secret-view gate) applied to the human: the stripper that stops
  Player A's snapshot containing Player B's private field also stops the
  host from forwarding it. The host screen shows it; the host's mouth
  must not.
- **Cannot move a player, a monster, or a noise cue to a noGo anchor.**
  No-go is a rule gate (gate 11), not a host override. The host marks
  no-go during the scan (§3.2); the host cannot un-mark one mid-round to
  make a scare work.
- **Cannot change haunt math mid-round.** G is computed at haunt start
  from the players' x+y+z (LOCKED, V2). Changing a loadout mid-haunt does
  not recompute the haunt; loadout changes are between rounds only, except
  merchant / hack access (`visual-style-recording-tv-vending.md` §5).
- **Cannot enable Waller content in Kid tier.** The tier locks the panel,
  not the other way round (PROPOSED, base §4.2). Kid tier = Mom only,
  never shifts, no bomb threat, no expendable language (persona file tier
  mapping). The override panel in Kid tier shows only powers 1–3 and 6;
  powers 4–5 are hidden, not greyed out — a greyed-out Waller button is
  still a promise that Waller exists in this tier. See OQ-L03-14 (base OQ-18).
- **Cannot change the intensity tier mid-night.** The tier is picked once
  per night (§3.1 step 2). A tier change mid-night would re-skin the fade
  and the debrief mid-arc. PROPOSED; see OQ-L03-15 (base OQ-19).

### 2.5 Director override in the tutorial + fade (DRAFT)

- **During T-01–T-12**, the host can skip a single tutorial jumpscare
  (e.g. a player is already overwhelmed by T-05 — skip T-06). **PROPOSED:
  a skipped lesson IS re-taught, by a quiet text card on that player's
  phone after the tutorial, before the fade starts** — not during the fade,
  not during the haunt (base §6.4). Reasoning: the tutorial's lessons are
  safety lessons (walk-only, ALL-STOP, no-go) as well as mechanics; marking
  a safety lesson "taught anyway" when the player never saw it leaves a
  player in the haunt without the rule that keeps them safe. The card is
  quiet text, not a second jumpscare — the player already showed they
  could not take another scare. See OQ-L03-16 (base OQ-17).
- **During the fade S-01–S-10**, the host sees the fade step but cannot
  announce it to players. The fade is never announced. The host's only
  fade control is §2.3 power 5.
- **The host does not re-order T-01–T-12 mid-run** (PROPOSED, base OQ-25).
  Reasoning: each lesson builds on the last (look → look up → open →
  noise → freeze → walk → real-vs-fake → card → search → hide → ALL-STOP
  → badge). Re-ordering would teach "hide" before "walk, don't run" and
  "ALL-STOP" before "look at an anchor". The order is the curriculum.
  See OQ-L03-17.

### 2.6 What the host sees while the Director runs (DRAFT)

The during-round host view (base §2.4) fleshed into a reading order — the
host reads top to bottom, and the top is what kills a player if it is missed:

1. **ALL-STOP button** (always on top, §1.4).
2. **House map** — the anchor node graph (5 anchors in Phase 1; more rooms
   later — 3 rooms besides the starting hall, one of which must include
   the TV, per the 2026-11-09 pipeline; TV-room reading LOCKED §C3). Each
   node shows which player(s) are at it (public position only — never a
   player's private objective, traitor status, or Director prompt).
3. **Proposal queue** — the next Director proposal, its 10s lead-time
   countdown, and the veto / skip buttons. One proposal visible at a time;
   a queue of pending proposals would invite the host to pre-veto a scare
   for a room the players have not reached yet.
4. **Per-player live strip** — name, alive / dead / haunt-side (public),
   noise level (whisper ~3m / talk ~6m / scream whole house — DRAFT radii
   from the noise spec, to lock at the real Pixel test), scream-meter level.
   Sanity / health visibility: PROPOSED host-visible, because the host is
   the safety operator and a player at 10 Health / 10 Sanity is a player
   the host may need to soften (§2.3 power 4) — but this is a user call,
   not a lock. See OQ-L03-18 (base OQ-04).
5. **Trigger log** — Director trigger times in order, with the anchor, the
   player(s) affected, and the capture window it opened (event −3s to +5s;
   death −5s to +5s — LOCKED presentation rule from the visual/TV file §2).
   This log is what makes the between-rounds reel editable without watching
   hours of footage.
6. **Ambient status** — grain / fog / flicker level, TV loop state (cartoon
   loop vs static/grain), fade step (S-01–S-10).
7. **No live video feed from any phone on the host screen during a round**
   (PROPOSED default: NO — base §2.4, OQ-05). Reasoning: live peeking
   would spoil asymmetric views and break the "different messages to
   different rooms" core. The host watches the map, the meters, and the
   log — not the players' cameras. See OQ-L03-19.

---

## 3. Lobby flow — the whole night, step by step

### 3.1 Session map (LOCKED order, fleshed)

```
HOST SETUP → FILM HOUSE (SCAN) → LOBBY OPENS (QR) → PHONES SIGN IN
  → CHARACTER PICK → CAMERA / MIC OPT-IN → TUTORIAL (T-01–T-12)
  → FADE (S-01–S-10) → GENRE REVEAL → HAUNT (R1 Learn / R2 Waves / R3 Boss)
  → REEL → SHOP (+ MYSTERY BOX + CRAFTING TABLE, TV room)
  → NEXT ROUND (or DEBRIEF → END NIGHT)
```

- Pre-Haunt is NOT the haunt. No genre is revealed yet. No traitor is
  chosen yet. No one can die yet (Betrayal rule: no death before the Haunt).
- A party night chains multiple rounds back-to-back without resetting:
  currency persists across rounds in one party night (LOCKED); shop
  currency does NOT persist across parties (LOCKED).
- Round structure (LOCKED): 3 rounds — R1 Learn, R2 Waves, R3 Boss
  (`haunt-levels-roguelite-three-rounds-20261109.md` §3). R1 teaches the
  weakness; R2 tests it under pressure (3× as many enemies as R1 — DRAFT
  multiplier, user example 10 → 30); R3 tests it against the boss with
  teamwork. Boss HP 200 / solo 100 (per task brief; see OQ-L03-03).

### 3.2 Step 1 — Host setup (before anyone arrives)

1. Host opens the host dashboard on the PC, creates the room. Room code
   (4–6 chars, LOCKED) + QR appear (512 SVG, LOCKED — QR encodes host LAN
   URL + room code ONLY, NO player token in the QR). The room is LAN-only;
   there is no public list, no cloud matchmaking.
2. Host picks the intensity tier for the night (PROPOSED tier set, carried
   from the persona file + ambient file): Kid / Family (easiest, Mom only)
   → Teen → Standard → Intense → No Holds Barred (hardest, full Mom→Waller
   arc, mandatory debrief). The persona file's tier mapping is the source:
   Kid/Family Mom only; Teen Mom cracks slightly, no bomb threat; Standard
   Mom cracks, Handler slips once, quick reveal; Intense full arc, bomb
   threat in-game, reveal at end; No Holds Barred full arc, longest Mom
   phase, sharpest Waller turn, mandatory debrief. **PROPOSED: the tier is
   picked once per night, not per round** (§2.4). Tier names/count are OPEN
   — see OQ-L03-15 (base OQ-19).
3. Host picks goofy-tutorial on / off (PROPOSED default: ON — carried from
   the pre-haunt file: "Goofy tutorial on / off" is a lobby opt-out; if OFF,
   players go straight to a quiet tutorial: text + anchor taps, no
   jumpscares).
4. Host picks the TV / starting-hall room (TV in ONE OF THE 3 ROOMS or the
   STARTING HALL — LOCKED §C3) and confirms the house is walk-only, lights
   controllable, and the no-go zones are known before filming.
5. Host hardware (PROPOSED, base §1.3): one PC/laptop on the same LAN as
   the phones, with a screen readable at arm's length in a dim room; one
   TV / large screen per party for the between-rounds reel + shop. Host PC
   and TV may be the same machine in a small party, or two screens in a
   larger one. The host dashboard and the TV app share state but never
   share a private view — the TV shows only public / party-agreed content,
   the host dashboard shows the full control view. Minimum host PC spec is
   OPEN (base OQ-01) — no floor is stated in any source file, and this
   lane invents none.

### 3.3 Step 2 — Host films the house (Scan, IN Phase 1)

- Lights ON. **PROPOSED: the scan is done on the host's phone or a
  designated scanning phone, NOT on every player's phone** (base OQ-20).
  Reasoning: the anchor map is host-authoritative and built once; scanning
  on every phone would produce 4 conflicting maps and 4 chances to miss
  the same anchor. One scanner, one map, host saves it. See OQ-L03-20.
- The scanner walks ONE room, plane detection + tap-to-anchor, tags
  5 anchors (LOCKED, Phase 1 PASS). Each anchor: archetype (door | drawer |
  shelf | box | rocking-chair | mirror | corner | table — LOCKED contract
  values), pose, size, confidence, noGo flag. Anchor ID = Map Trackable
  name (ETSI pattern). Save as anchor JSON to host SQLite — NOT as a full
  textured mesh / splat / cloud (LOCKED).
- Host marks no-go anchors / zones during the scan (stairs, exits, fragile
  objects, rooms not in play). Marking is a tap, not a paragraph.
- Phase 1 PASS (LOCKED): 5 anchors, one room, lights-on scan, saved as
  anchor JSON (show the JSON, show the 5 ids); at least one noGo anchor is
  marked and the Play scene refuses to place an overlay on it (log the
  refusal); lights-off relocalize ≤10cm per anchor per phone, ≥30fps on the
  weakest phone, sustained; re-scan / re-load still ≤10cm; ALL-STOP still
  works from Scan and Play within 2s.
- **Re-scan threshold (PROPOSED): 2 failed relocalizes in a row on the same
  anchor = re-scan that anchor** (base OQ-21). Reasoning: one failure is
  noise (a phone moved, a light changed); two in a row on the same anchor
  is a map problem, not a phone problem. Per anchor, not per room — a room
  re-scan throws away 4 good anchors to fix 1 bad one. See OQ-L03-21.

### 3.4 Step 3 — Phones sign in (IN Phase 0)

1. Player opens the app → Lobby scene → scans the host QR (ZXing.Net,
   background thread ~10fps max, QR_CODE format only — LOCKED) inside the
   game app, not the camera app. Host QR encodes the host's LAN address,
   not localhost (pixel10 spec, user-approved).
2. Manual fallback: type the room code (4–6 chars), no QR (LOCKED PASS item).
3. Player types a name → claims a slot → host accepts. Token is issued
   after name entry + host accept — never in the QR.
4. **Host accept (PROPOSED): one tap per player; no auto-accept mode in
   Phase 0/1** (base OQ-02). Reasoning: the accept tap is the moment the
   host checks the name is a real person in the room and not a duplicate —
   auto-accept would let a neighbour on the same LAN join a party they
   were not invited to, and LAN-only is not access control. A trusted-house
   auto-accept can be a Phase 2+ setting; it is not proposed for 0/1.
   See OQ-L03-22.
5. **Duplicate names (PROPOSED):** if two players type the same name, the
   host screen flags it and the second player is asked to pick another name
   before they can ready up. No two players share a roster name. Reasoning:
   the reel, the trigger log, and the debrief all address players by name —
   a duplicate name makes "who screamed" unanswerable after the night.
6. Ready check = card ready + front-camera opt-in status (LOCKED). Host
   sees consent before start.
7. Phase 0 PASS (LOCKED): 4 phones scan QR and join in <30s total, from
   first scan to all 4 showing "ready" on host.
8. Reconnect (LOCKED): kill a phone app, reopen, rejoin by room code +
   token; host re-sends ONLY that player's private view. No full state is
   ever sent to any phone. Secret-view test: Player B's private field does
   not appear in Player A's snapshot (log the snapshot, show the strip).
9. Invalid events (LOCKED): a malformed join / allStop JSON is rejected,
   logged, and does not crash the host (Zod safeParse at the boundary,
   before the XState actor sees it; one schema per event).

### 3.5 Step 4 — Character pick: Belief + Profession (LATER design, IN lobby flow)

- Character = Belief + Background / Profession (user, 2026-11-02).
  26 beliefs in the current count (20 original + 6 new — the base file's
  "20 Beliefs" is the pre-expansion count; the task brief for this wave
  states 26 beliefs, and the new-beliefs master lists beliefs 21–26).
  ~100 Professions in v1 (target 100–200, max ~100 in v1, including
  non-paid identities).
- **Pick order (PROPOSED): Belief first, then Profession** (base OQ-22).
  Reasoning: Belief is the bigger visual change (shirt/jacket), so picking
  it first makes the card change in front of the player and teaches the
  system by showing it. Then Profession (passive + accessory), then Slot 1
  item + Slot 2 item, then head shape + selfie. See OQ-L03-23.
- **Belief pick:** shown as clothes, not as text alone — the player taps a
  shirt/jacket and sees it on the bust instantly. Belief = shirt/jacket
  area ONLY, never headwear (LOCKED correction: Sikh = kurta, no turban;
  MAGA = patriotic shirt, no red cap; hats/head things allowed ONLY for
  professions, NOT beliefs). Belief gives: starting item + affinity bonus
  (L1 +10% LOCKED; L2 +20% / L3 +30% per task brief — see OQ-L03-02) +
  level ladder (L1 Basic 100% / L2 Mythology 130% / L3 Belief 150%, 180%
  on religious match — LOCKED). Satire rule applies at pick time.
- **Profession pick:** ~100 professions, shown as a facial / head accessory
  + below-neck accessory (purse strap, stethoscope, apron, hair — readable
  from the face / chest alone, even at small size on TV). Profession =
  permanent passive, 3 tiers. All 300 profession passives APPROVED
  2026-11-10 conditional on NO movement / player-speed buffs (speed buffs
  must be use speed). Professions do NOT get weapon sets (LOCKED §C8).
  Non-negotiable professions include mother (renamed Karen 2026-11-09),
  basement boy, absent father, mailman, influencers under 10k / over 100k,
  barista, bud tender, bar tender, plumber, electrician, lawyer, CEO,
  non-profit CEO.
- **Slot 1 + Slot 2 pick:** Slot 1 item (x) + Profession (y) + Slot 2 item
  (z) → haunt genre (A, 11) + game type (B, 11). The card shows the two
  slots; tapping a slot swaps the item from owned items. Loadout changes
  update x+y+z for the NEXT haunt start — never mid-haunt.
- **Head shape + selfie:** one of the 69 coach head shapes (reuse, do not
  build 69 new heads); selfie stretched over the front of the face only
  (front-face projection, not full wrap); bust framing = head + neck +
  shoulders + upper chest, with empty space above the head for haunt tags /
  effects. If the selfie is poor light / no face detected, use a neutral
  grain face / silhouette and prompt to retake — do not block sign-in.
  If the player does not want their real face, they can use a captured
  in-game image instead, or a coach default face.
- **Back of card (Betrayal-style):** belief items + level / stats of the
  selected class. Front: bust + name + badge + belief + profession + level
  badge + loadout slots. Back: belief items, level details, stats + buffs,
  personal-effects strip at the bottom (personal effects are flavour /
  identity, at most a tiny clearly-labelled bonus — they must NOT replace
  belief / shop items).
- **Denomination change:** tap the clothes on the card → denomination
  picker opens → tap a new denomination → clothes change instantly, belief
  changes with it (starting items, affinity, haunt math for the next round
  update). Allowed at card creation, lobby, and between rounds — NOT
  mid-haunt.
- **Haunt-math preview (PROPOSED): the host sees "Haunt locked — reveal at
  genre reveal", NOT the genre name** (base OQ-03 / OQ-31). Reasoning: the
  host is also a person in the room, and a host who knows the genre will
  leak it — in their face, in a joke, in a warning. The G total is host
  state for the audit log, not host knowledge for the party. The players
  see nothing of the math (see §4.3). See OQ-L03-24.
- **Timing (PROPOSED): 10 min for a full party of first-timers picking
  together; 10s per returning player re-confirming a saved character**
  (base §5.5, ×10 magnitudes). The 10-min figure is a lobby budget, not a
  timer — no player is cut off mid-pick. See OQ-L03-25 for the saved-character
  question.

### 3.6 Step 5 — Front-camera + mic opt-in (IN Phase 0, LOCKED shape)

- Asked at lobby, in plain words, before any recording (LOCKED): front
  camera opt-in / opt-out, mic / scream-meter opt-in / opt-out.
- Opt-out = blurred / audio only: no face video on the TV reel, reaction
  meter + audio only, face blurred or replaced by avatar in the reel. The
  game must work with the reaction meter off (LOCKED constitution).
- Dual-camera policy (LOCKED): back camera full-rate AR always; front
  camera in short bursts or off. Unity does NOT support multiple
  simultaneous WebCamTextures on Android — do not design around it. Front
  camera only in Lobby/card scene and in short reaction bursts (later
  phases, not Phase 1). If a phone cannot do dual camera, Phase 1 must
  still pass — front camera is not required for relocalization.
- Mic baseline (DRAFT, from the ambient file): loudness measured against a
  per-player lobby-calibrated baseline; no audio stored for the meter, only
  the loudness level. Crossing the loud/scream tier during a hunt sends a
  noise event to the Director, redirecting the monster toward that player's
  anchor — never toward stairs / no-go / outside.
- What the player is told (DRAFT wording — see §4 for the full onboarding
  script): "We film your face when you scream, so we can watch it on the
  TV after. Only if you say yes. If you say no, we use sound only, and
  your face stays blurred." No secret recording, no footage kept after the
  night, no public upload by default (private to the party; public/social
  sharing is opt-in per clip, per player, after the round, never automatic).
- **Consent duration (PROPOSED): re-asked every night** (base OQ-24).
  Reasoning: the party and the tier may have changed, and a consent given
  for a Family-tier night is not a consent for a No Holds Barred night.
  The re-ask is one tap for a returning player (§4.6), not a re-explanation.
  See OQ-L03-26.

### 3.7 Step 6 — Tutorial jumpscares T-01–T-12 (LATER, DRAFT)

Full per-jumpscare table is in §4.4. The lobby-flow facts:

- Order and lessons carried verbatim from the pre-haunt file; timing
  PROPOSED 5–8 min total, 1 jumpscare every 30–45s (existing DRAFT, user
  to lock — see OQ-L03-27, base OQ-32). Never back-to-back, never max
  volume twice in a row.
- Scream meter in Pre-Haunt: screaming is SAFE. It does not attract the
  monster, it does not ping. Mom laughs at screams. That is the priming.
- Front camera records faces at each jumpscare (opt-in) for TV playback
  later. In Pre-Haunt, playback is goofy — laughing faces, cartoon overlays.
- Host controls during the tutorial: skip one jumpscare (§2.5), ALL-STOP
  (§1), and nothing else. The host does not re-order T-01–T-12 mid-run
  (§2.5).
- If goofy-tutorial is OFF: quiet tutorial instead — text + anchor taps, no
  jumpscares. **PROPOSED: the quiet tutorial teaches all 12 lessons**
  (base OQ-26), because the lessons are safety lessons as well as
  mechanics (§2.5) — cutting lessons from the quiet path would leave the
  opt-out players less safe than the goofy-path players, which inverts the
  purpose of an opt-out. The quiet version teaches each lesson with a text
  card + an anchor tap instead of a scare. See OQ-L03-28.

### 3.8 Step 7 — Fade S-01–S-10 + genre reveal (LATER, DRAFT)

- Fade (PROPOSED 3–5 min, 1 strip per 20–30s — existing DRAFT, user to
  lock; see OQ-L03-27): S-01 Mom's laugh shortens, then stops → silence /
  low room tone. S-02 Colours desaturate → grain rises, vignette deepens.
  S-03 Loud stingers quieten, then stop → low rumble / heartbeat. S-04
  Mom's sentences shorten, then colder → "Stay still." / "Don't move."
  S-05 Cartoon monsters stop → real silhouettes in haze, late reveal only.
  S-06 Fog thickens, lights dim → flashlight is the only reliable light.
  S-07 Whispers replace Mom → binaural whispers, different per player.
  S-08 TV cartoon loop stops → TV static / grain, genre-skinned broadcast.
  S-09 Scream meter flips → screaming now DOES attract the monster. No
  announcement. Players discover it when the monster turns. S-10 Mom is
  gone → Waller phase begins at the haunt reveal.
- The fade is per-player and per-anchor (asymmetric): one player may still
  hear Mom laughing while another already hears whispers. The Director logs
  who heard what, for the debrief. Do NOT tell players the fade is happening.
  Do NOT put "now it gets real" on screen.
- **Fade per round (PROPOSED): full fade on the first run of a party night;
  shorter fade on later runs** (carried as an open decision from the
  pre-haunt file). Reasoning: returning players already know the trick, and
  a full 3–5 min fade every round would eat the night — but the later runs
  still need a fade, because the scream-meter flip (S-09) is what makes
  Round 2+ dangerous, and skipping it would leave players screaming safely
  in a round where screaming kills. What "shorter" means (which strips are
  kept) is OPEN. See OQ-L03-27.
- **Kid tier fade (PROPOSED): Kid tier never fades.** The goofy tutorial IS
  the game at Kid tier (carried from the pre-haunt file; persona file: "Kid
  tier: Mom only, never shifts"). No Waller, no flip, no debrief about a
  betrayal that never happened. See OQ-L03-29 (base OQ-33).
- Genre reveal is QUIET, not loud: a single sound (creak, whisper,
  heartbeat), a single shadow in haze, then the monster's name / genre on
  the phone in plain text. The first real jumpscare in the Haunt is quiet,
  close, and late — the monster appears at a mirror / vent node when no one
  is looking at that node, for 2–3s, then cuts.

### 3.9 Step 8 — Haunt → reel → shop → next round / debrief (LATER, DRAFT)

- Haunt runs on the V2 math + the 12 mechanic archetypes A1–A12 + the
  genre-by-game Best / Works / No table. No death before the Haunt. No genre
  revealed before the fade completes.
- Round ends → phones sync clips to host over LAN → host builds the reel →
  reel plays on TV (death / scare / reveal / score, vertical feeds side by
  side, synced by event timestamp; if one phone's clip is shorter it holds
  its last frame until the row ends — LOCKED presentation rule from the
  visual/TV file §2) → shop opens → players walk up to the TV, buy with
  phone (AR shelf over the TV, or plain phone list as fallback — shop must
  work without perfect AR tracking) → next round starts with new items in
  inventory.
- **Shop window (PROPOSED): 2–3 min** (carried DRAFT from the visual/TV
  file §3; host-controlled open/close — the host opens the merchant and
  closes it, because the host is the only one who can see all four players'
  balances and whether anyone is still mid-purchase). The window is
  PROPOSED, not locked; see OQ-L03-30 (base OQ-27). The 2–3 min figure is
  a ×10-adjacent DRAFT carried from the source file, not a new invention —
  but it is NOT a ×10 magnitude (2–3 min), which is why it is flagged here
  rather than silently rounded to a cleaner number.
- **TV-room anchors between rounds (LOCKED layout):** mystery box (left),
  shop (corner), crafting table (right, L-formation) — three AR anchors
  around the TV. The box costs 40 (PROPOSED), flat, no 3× rule (PROPOSED),
  pool excludes L3 belief weapons and Block Glock (PROPOSED); the shop
  prices are 50/30/40/60/20 with the off-class 3× single rule (per §0.1);
  the table is where two items combine (crafting §10 rules, §6 channels
  2s/1s/10s/3s). The table next to the shop lets a player fill empty
  inventory slots after combining (combining consumes both items — LOCKED)
  by buying replacements right there. Host's job in this window: watch the
  5 shop slots and their rotation (rotation EACH ROUND — LOCKED §A13;
  rotation pool = ANY weapon, own-religion weapon NOT guaranteed), see who
  bought what, see currency balances (party-night only). The host does not
  set prices and does not set the Hacker discount — the rule does (1%/s up
  to 30%, LOCKED §A14).
- **Merchant-during-round requests:** if a Corporate Capitalist BAAL-lance
  Worshiper calls the merchant mid-round, or a Hacker / Computer Scientist
  starts a hack, the host sees the request, the timer, and the discount
  ticking. The host does not approve or deny the request — the class ability
  is the approval. The host's job is to watch the timer because a hacking
  player cannot hide, move, or defend while hacking, and the hunter /
  traitor can find them (visual/TV file §5).
- Debrief (mandatory at the highest tier, available at any tier): host
  shows it was a fictional handler, players were never in real danger,
  the Mom→Waller arc was a designed betrayal, not a real person abandoning
  them. Side-by-side asymmetric views + the scream-meter flip log. Debrief
  script is in §4.7.
- End of night: currency does NOT carry to the next party. **Clip deletion
  (PROPOSED): delete at end of night unless every opted-in player agrees
  to keep a clip** (base OQ-28). Reasoning: the clips are faces at scream
  peak — the most sensitive footage the game produces — and the default
  must be deletion, with keeping as a unanimous opt-in, not a host decision.
  Who agrees: every player IN the clip, not just the player filmed — a
  scare reel shows a face next to an AR view, and the AR view may show
  another player's room. See OQ-L03-31.

---

## 4. First-time onboarding — the full script

This is the onboarding script, not a manual. Mom teaches through
jumpscares; the host + the lobby teach the safety rules BEFORE any scare.
Order matters: safety first, then looking, then noise, then the card, then
the joke. A player who has not heard §4.1–§4.2 does not enter the tutorial.

**Mom's lines below are DRAFT examples in the user's Mom style, not locked
lines** (pre-haunt file open decision; base OQ-35). The persona file's
examples are the source for every line quoted. Message-length rule
(persona file): never more than 4 words at Phase 1–2, never more than
3 words at Phase 3–4. The "three-letter" vs "three-word" question is OPEN
(see §7 / OQ-L03-32) — this file follows the persona file's reading
(three-word style short sentences) and does not lock the literal reading.

### 4.1 Before anything — the host's 60-second welcome (DRAFT script, host reads it aloud)

> "This is a game. It is scary on purpose. Nothing in it can hurt you.
> You stay in this house. You walk, you never run. If you want it to stop,
> you press the big red button on your phone, or you shout STOP, and the
> host stops it. That button works from everywhere, all the time.
> Your face is only filmed if you said yes. If you said no, we use sound only."

- Timing: 60s for the welcome (×10). The host reads it, Mom does not —
  Mom is the game, the host is the real person, and a first-timer must be
  able to tell them apart before the game starts.
- **PROPOSED: host first, Mom does not repeat it** (base OQ-29). Reasoning:
  consent must come from a real person, and a Mom voice line repeating a
  safety promise would blur the exact line the welcome exists to draw
  (host = real, Mom = game). If the user wants a Mom repeat, it belongs
  after T-12, as a joke, not before T-01 as a promise. See OQ-L03-33.

### 4.2 Safety rules — told in this order, before the QR is scanned (DRAFT)

1. **ALL-STOP.** "This button stops everything. It works from every screen.
   You do not need to ask. You do not need a reason." Player taps it once
   in the lobby to see the STOPPED screen, then the host resumes — so the
   first time they press it is not during a scare. (Learning-curve rule:
   the button is big, red, and in the same corner on every screen. No
   hunting for it in the dark.)
2. **Walk, don't run.** "You walk in this house. Running is loud, and loud
   brings the monster." (T-06 re-teaches it with a joke; the lobby states
   it plainly first.)
3. **Stay in the house / stay out of no-go.** "These rooms are in the game.
   Those rooms are not. The stairs are not. Outside is not. The game will
   never send you there, and you don't go there." The host points at the
   no-go zones on the map while saying this — the player sees them, not
   just hears about them.
4. **Nothing is real.** "No real food, no real drinks, no real danger.
   If the game tells you to eat something, drink something, or hurt
   someone — that is not the game, that is a mistake. Press ALL-STOP."
   **PROPOSED: keep this line verbatim** (base OQ-30). Reasoning: the
   constitution's boundary ("no real unsafe eating") is a design rule, not
   a player instruction — a player who has never read the constitution
   needs the boundary stated as an instruction, in the moment, before the
   game starts telling them things. The line costs 10 seconds and covers
   the one failure mode (a hallucinated Director instruction) that no
   other rule covers. See OQ-L03-34.
5. **Your face / your voice.** The opt-in choice from §3.6, in the player's
   own words back to the host: "Yes, film my face" or "No, sound only."
   The host confirms it on the roster before START is enabled.

### 4.3 Character pick — taught by showing, not by explaining (DRAFT)

- The picker shows, it does not lecture. Tap a shirt → the bust wears it.
  Tap a hat → the head wears it. Tap an item → the item appears in the slot.
  The player learns Belief = shirt, Profession = hat/hair + accessory,
  Slot 1 + Slot 2 = the two things they carry, by doing it, not by reading it.
- Mom's onboarding lines during the pick (DRAFT, Mom Phase 1 voice —
  2–4 words, warm, simple; final lines user to lock):
  "Pick a shirt." / "Pick a job." / "Pick two things." / "That's you."
  / "Good job, baby."
  Source register: persona file Phase 1 ("It's okay, sweetie." /
  "Mommy's here now." / "You're safe here."). The pick lines above are
  this lane's DRAFT in that register — they are not persona-file lines.
- What is NOT explained at pick time (DRAFT — deliberately withheld):
  the V2 haunt math (G, mod 11, div 11, div 132) is never shown to a
  first-timer. The player picks what they like; the math runs silently;
  the genre reveal explains the result ("Your crew picked a Vampire
  haunt") without showing the sum. A first-timer who is shown the formula
  will try to game it instead of picking a character they like. The host
  sees "Haunt locked" only (§3.5).
- Returning players skip this: they re-confirm a saved character in one
  tap (DRAFT fast path — see §4.6 / OQ-L03-25).

### 4.4 Tutorial — Mom teaches through jumpscares (T-01–T-12)

Each row: the jumpscare, the lesson, what the player does, Mom's line
(DRAFT, persona-file register), and what the host watches for. Order is
fixed (§2.5). Timing PROPOSED 5–8 min total, 1 jumpscare every 30–45s.

| # | Jumpscare (cheesy) | Lesson | Player does | Mom says (DRAFT) | Host watches |
|---|---|---|---|---|---|
| T-01 | Mom pops up in a mirror, yells "BOO!" with a cartoon face | Look at an anchor | Walk to mirror anchor, hold phone up | "Boo, sweetie." | Every phone reaches the mirror anchor; no one walks past it into a no-go zone |
| T-02 | A cartoon ghost drops from a vent, squeaks | Look up / check vents | Look up at vent anchor | "Look up, baby." | Phones tilt up; vent anchor registered |
| T-03 | A door slams open, a clown nose honks | Open a real door / door draft | Tap to open the door anchor | "Open it, baby." | Door anchor tapped; confetti + honk play |
| T-04 | Mom whispers "shhh!" very loudly, then laughs | Whisper / talk noise | Whisper into mic / phone | "Shh, it's fine." | Whisper registers at ~3m; talk at ~6m; no scream yet |
| T-05 | A rubber spider drops on your phone screen | Freeze / hold still | Hold still 3s | "Freeze, baby." | Hold-still 3s completes (tutorial's own 3s — not a new lock); spider crawls off |
| T-06 | A cartoon zombie shuffles to you, trips over its own feet | Walk, don't run | Walk to the node, do not run | "Walk, don't run." | No running detected (~10m noise radius, DRAFT); zombie trips, Mom laughs |
| T-07 | A fake monster footstep, then Mom pops up: "Gotcha!" | Real vs fake footsteps | Listen, then see it was fake | "Gotcha, baby." | Players hear the fake footstep and do not flee the node |
| T-08 | Your selfie face turns into a cartoon monster on your player card | Player card / selfie | Look at their card | "That's you, baby." | Card renders; opt-out players see coach-default / silhouette face, same line |
| T-09 | A treasure chest at a corner anchor, "Ooh! Shiny!" | Search / anchor tap + item pickup | Tap the chest at the corner anchor | "Ooh! Shiny!" | Chest tapped; a coin / item lands in inventory |
| T-10 | Mom says "Hide!" and a cartoon curtain drops over your phone | Hide / corner node | Crouch / hold still at a corner | "Hide, baby." | Players reach a corner node; curtain drops; monster walks past |
| T-11 | A loud "BANG!" and a balloon pops on TV | ALL-STOP + TV | Press ALL-STOP (second press — first was the calm lobby test-press, §4.2 step 1) | "All stop, sweetie." | EVERY player presses ALL-STOP; host sees all 4 STOPPED screens; host resumes to lobby, party re-readies (fast re-ready, §1.5) |
| T-12 | Mom gives you a "Ghost Hunter Badge" on your card, with a fanfare | Badge / profile / XP | Look at their card | "Good job, baby." | Badge appears on every card; fanfare plays |

- Scream meter in Pre-Haunt: screaming is SAFE. It does not attract the
  monster, it does not ping. Mom laughs at screams. That is the priming.
- Front camera records faces at each jumpscare (opt-in) for TV playback
  later. In Pre-Haunt, playback is goofy — laughing faces, cartoon overlays.
- **Missed lesson (PROPOSED, §2.5):** if a player misses a lesson (looking
  away, phone lost tracking, host skipped a jumpscare), the lesson is
  re-taught by a quiet text card on their phone after the tutorial, before
  the fade starts — not during the fade, not during the haunt.
- **T-08 opt-out note:** if a player opted out, T-08 shows the
  coach-default / silhouette face instead, and Mom says the same line —
  the lesson is the card, not the face.
- **Host cue card (PROPOSED):** during the tutorial the host screen shows
  one line per jumpscare — the lesson name and the anchor — so the host
  can see what the players are supposed to be learning without watching
  their phones. The host does not see the jumpscare itself (asymmetric
  views; the host seeing the scare would spoil the players' reactions in
  the reel).

### 4.5 The fade — what a first-timer is NOT told (DRAFT, deliberate)

- Nothing. The fade is never announced, never explained, never previewed.
  The onboarding script ends at T-12 ("Good job, baby." + badge fanfare).
  The next thing the player notices is that Mom's laugh is shorter, the
  colours are duller, and the whispers have started — and by then the
  tutorial is over and the haunt has begun.
- Mom's voice across the fade (persona file, Phase 2 "Mom Cracks"):
  "Stay put now." / "Don't move yet." / "Do what I say." / "I said stay."
  / "Mom knows best." — the word "baby" remains but the comfort is gone;
  that mismatch is intentional and uncanny.
- The debrief AFTER the night is where the fade is explained: "Mom laughed
  less on purpose. Your screams were funny at first, then they brought the
  monster. Here is when it flipped for you." The log proves it; the player
  does not need to be warned about it in advance for it to be fair — the
  fairness is ALL-STOP + the lobby safety rules + the debrief, not a
  pre-warning that would spoil the lull.
- Kid tier exception: Kid tier never fades (§3.8).

### 4.6 After the first night — returning-player onboarding (DRAFT, 10s)

- Returning player: "Same character?" → one tap to confirm → "Same camera
  choice?" → one tap to confirm (or change) → ready. No re-scan of the QR
  if the room code is saved.
- **Saved character (PROPOSED): stored phone-local only, never on the host**
  (base OQ-23). Reasoning: the character (belief, profession, selfie,
  loadout) is the player's private state; the host holds the party state,
  not the players' identities. Phone-local storage also means a returning
  player can re-confirm before the host has even created the room. What is
  stored: belief + profession + slot loadout + head shape + selfie (or the
  choice to use a coach default face) + the player's name. What is NOT
  stored: camera consent (re-asked every night, §3.6), currency (party-night
  only, LOCKED), or the room code beyond the current night — the player
  re-scans the QR or re-types the code each night, because the room code is
  per-night and the host is a different LAN each time. How long it is kept:
  until the player deletes it or reinstalls — no expiry is proposed, because
  an expiry would delete a character the player expects to keep. See
  OQ-L03-25.
- The tutorial is skipped on later rounds of the SAME night (first run =
  full fade, later runs = shorter fade — §3.8). On a NEW night, the
  first-timer path runs again only for players who were not there last
  night; returning players get the 10s fast path.
- The badge (T-12) persists as profile / XP across rounds in the roguelite
  meta (DRAFT — the badge is a Ghost Hunter badge, not shop currency;
  currency is party-night only, the badge/profile is the thing that carries).

### 4.7 Debrief script (DRAFT — host reads it aloud after the final round)

The debrief is mandatory at the highest tier (No Holds Barred) and
available at any tier. It is the only place the trick is explained.

> "That was a game. Mom was never real — one handler, one voice, the
> whole night. Here is what she told you at the start, and here is what
> she told you at the end — same voice. Your screams were funny at first.
> Then they brought the monster. Here is the exact moment it flipped for
> you. Nobody was ever in danger. Nothing you did was wrong. You were
> bait in a story, not in real life."

- The host shows, side by side: Phase 1 Mom messages next to Phase 4
  Handler messages, same sender ID (persona file reveal mechanic); the
  asymmetric views ("This is what the house showed you"); the scream-meter
  flip log (when screaming stopped being safe and started attracting the
  monster).
- Waller-phase lines shown in the debrief are persona-file lines
  ("It was never Mom." / "I never cared." / "You were bait.") — quoted as
  the game's own lines, not as new writing.
- Kid tier: no debrief about a betrayal that never happened. The debrief
  at Kid tier is the badge, the fanfare, and "Good job, baby." again.

---

## 5. Host screen — fleshed panel list (what the host sees, per phase)

Layout is DRAFT; the information on it is the spec. Panels are listed in
reading order (top to bottom). A panel that is not usable in the current
phase is hidden, not greyed out — a greyed-out control is still a promise.

### 5.1 Always visible (every phase, including ALL-STOP)

| Panel | Contents | Source / rule |
|---|---|---|
| ALL-STOP button | One large button, top of screen, always on top, always tappable/clickable, in every state | Phase 0/1 constitution, §1 |
| Party roster | Every joined player: name, slot number, ready / not-ready, front-camera consent (opt-in / blurred-audio-only), connection (connected / reconnecting / dropped) | Phase 0 ready check = card ready + front-camera opt-in status |
| Phase banner | Current phase in plain words: LOBBY / SCAN / TUTORIAL / FADE / HAUNT / REEL / SHOP / DEBRIEF / STOPPED | Phones receive state snapshots, never the machine |
| Room code + QR | Room code (4–6 chars, LOCKED) + QR (512 SVG, LOCKED) encoding host LAN URL + room code ONLY — NO player token in the QR | Phase 0/1 spec §3 task 1 |
| Audit strip | Last 10 audit entries (room create, join, ready, ALL-STOP, scan save, anchor save, relocalize result) with sequence number | Hash-chained append-only log (`audit.ts`); verify() names the first broken seq. Phones never write it. |

### 5.2 Lobby view (IN 0/1)

- QR + room code large, centred, readable from across the room.
- Roster with per-player: name (as typed), card-ready tick, camera consent
  tick, mic check tick (PROPOSED: mic baseline calibrated in lobby — the
  per-player loudness baseline the scream meter measures against; without
  it, a quiet room and a loud room would score the same scream differently).
- Host-only START button, greyed out until every joined player is ready.
  A phone cannot start the party (LOCKED guard).
- Host accept / reject per join (§3.4 step 4). Duplicate-name flag (§3.4 step 5).
- Player-count display + haunt-math preview: host sees "Haunt locked —
  reveal at genre reveal" only (§3.5).

### 5.3 Scan view (IN Phase 1)

- Live anchor list: 5 slots, one per anchor, each showing id (anchor UUID),
  archetype (LOCKED contract values), pose, size, confidence, noGo flag.
- Scan progress: anchors found / 5, with the current anchor highlighted.
- No-go marking: the host taps an anchor (or a zone on the map) to mark
  noGo = true. The Play scene refuses to place an overlay on a noGo anchor
  and logs the refusal (LOCKED Phase 1 PASS item).
- Anchor JSON preview: the exact JSON that will be sent to phones
  (partyId, roomId, anchors[] — LOCKED contract §5 of the Phase 0/1 spec),
  shown read-only, with a "Save to host" button.
- Relocalize report (IN Phase 1): per phone, per anchor — phone model,
  anchor id, overlay error in cm (must be ≤10cm), fps (must be ≥30fps
  sustained on the weakest phone). Failures are red, with the anchor id
  and the measured error, not a vague "tracking lost".

### 5.4 During a round — Director / live view (LATER, DRAFT)

See §2.6 for the reading order (ALL-STOP → map → proposal queue → live
strip → trigger log → ambient status → no live video).

### 5.5 Between rounds — reel + shop view (LATER, DRAFT)

- Reel controls: play / pause / skip per reel (death reel, scare reel,
  reveal reel, score). Feeds are vertical, 2–4 side by side, synced by
  event timestamp; if one phone's clip is shorter it holds its last frame
  until the row ends (LOCKED presentation rule, visual/TV file §2).
- Shop controls: open / close the merchant, see the 5 shop slots and their
  current rotation (rotation EACH ROUND — LOCKED), see who bought what, see
  currency balances (party-night only — LOCKED). The host opens and closes
  the 2–3 min shop window (PROPOSED, §3.9).
- TV-room anchor status: the host sees the three TV-room anchors (mystery
  box left, shop corner, crafting table right) and whether each is tracked
  — if the box or table loses tracking, the host sees it before a player
  walks up to a dead anchor. Fallback is the plain phone list (shop must
  work without perfect AR tracking — visual/TV file §4).
- Merchant-during-round requests: host sees the request, the timer, and the
  discount ticking (§3.9).
- Debrief view: side-by-side asymmetric views, the Mom→Waller reveal (same
  sender ID, Phase 1 Mom lines next to Phase 4 Handler lines), and the
  scream-meter flip log. Debrief is mandatory at the highest tier; host can
  run it at any tier.

---

## 6. Who enforces what — host vs phone (fleshed)

| Rule | Enforced by | Why that side |
|---|---|---|
| Game state, phases, ALL-STOP, anchor map | Host PC (authoritative) | LOCKED, Phase 0/1 spec §2. Phones are clients + private views + AR rendering. Phone saves are cache only, never authoritative. |
| Private views (secret-view stripper) | Host (`views.ts` playerView) | LOCKED, gate 3. No outbound snapshot contains another player's private state, traitor context, or full G. Director JSON (later phases) also passes through the stripper. |
| Event validation | Host (Zod safeParse at the boundary, before the XState actor sees it) | LOCKED, gate 6. Invalid = reject + log, never crash. |
| Audit log | Host only (`audit.ts`, hash-chained, append-only) | LOCKED. Phones never write it. |
| AR rendering, anchor relocalization, overlay lock | Phone (Unity + AR Foundation) | Phone holds the cameras; the host never renders AR. Relocalize ≤10cm, ≥30fps on the weakest phone (LOCKED Phase 1 PASS). |
| ALL-STOP press | Either side can initiate; host enforces the stop | LOCKED. Press on host → all phones stop within 2s; press on a phone → host + all other phones stop within 2s. |
| No-go enforcement | Rule gate (host-side), not the Director | LOCKED, gate 11. The Play scene refuses to place an overlay on a noGo anchor and logs the refusal. |
| Front-camera capture / opt-out | Phone (capture) + host (roster shows consent before START) | LOCKED shape: opt-in at lobby; opt-out = blurred / audio only; game works with the reaction meter off. |
| Clip storage during a round | Phone (local only) | Visual/TV file §2: no live upload, no bandwidth hit, no spoilers. Sync to host over LAN only after the round ends. |
| Currency balances | Host | Currency is party-night only and the shop deducts on the host (`visual-style-recording-tv-vending.md` §4: "currency deducted on host"). A phone's balance display is a snapshot, not the ledger. |
| Shop rotation | Host | Rotation EACH ROUND (LOCKED §A13); the host opens/closes the merchant (§3.9). |
| Hacker discount ticking | Host (the rule), phone (the channel) | 1%/s up to 30% (LOCKED §A14); the host shows the timer ticking, it does not set the discount. |
| Crafting-table channels (2s/1s/10s/3s) | Phone (the gesture/channel) + host (the result) | Crafting §10 LOCKED; the table is an AR anchor, the combine result is host state. |
| Mystery box draw | Host (Director picks) + phone (hold 3s, cycle on phone) | `mystery-box-20261110.md`: hold 3s, cycle on phone, Director picks, box stays FIXED. |

### 6.1 What happens if the host drops (fleshed)

No source file states a host-drop procedure. This is the gap this section
fills, as PROPOSED, from the locked rules — not from a new mechanism:

- **The party stops safely (ALL-STOP state). It does NOT fail over to the
  internet.** Source: base file §1.2 ("If the LAN drops, the party stops
  safely (ALL-STOP state), it does not fail over to the internet") and the
  constitution (LAN only, no cloud matchmaking). A host drop is therefore
  an ALL-STOP by loss of authority, not a new state — the phones show the
  STOPPED screen, overlays clear, audio cuts (§1.3).
- **Phones keep their local state as cache only.** Clips recorded during
  the round stay on the phones (visual/TV file §2: "If a phone leaves, its
  clips stay local until it reconnects — no clip is lost, no clip is
  forced"). Nothing is uploaded, nothing is deleted on a host drop.
- **Reconnect:** when the host comes back, phones rejoin by room code +
  token (the Phase 0 reconnect path, LOCKED); the host re-sends ONLY each
  player's private view. The party resumes to the lobby (§1.5), not
  mid-haunt — a host drop is a stop, and a stop resumes to lobby.
- **No host, no new round.** The host-only START guard (LOCKED) means a
  party cannot start or continue a round without the host. A phone cannot
  promote itself to host. If the host PC is dead for the night, the night
  is over — the host says so, the clips are deleted per §3.9, and the
  currency (party-night only) dies with the night.
- **Host-drop vs phone-drop:** a single phone dropping is NOT an ALL-STOP.
  The roster shows it as "dropped" / "reconnecting"; the round continues
  for the others; the dropped phone rejoins by room code + token and gets
  only its own private view. The distinction matters: a phone drop is a
  player problem, a host drop is a party problem, and only the second stops
  everyone. This distinction is PROPOSED — no source file states it — see
  OQ-L03-35.

### 6.2 What happens if a phone drops mid-round (PROPOSED)

- The roster flags it; the Director does not route scares to a dropped
  phone's anchor (it cannot see them, and a scare for an absent player is
  a scare for nobody). The player's character is treated as absent, not
  dead — no death is recorded for a disconnect, because a disconnect is not
  a haunt event. On rejoin, the player re-enters at their last anchor with
  their inventory intact (host-authoritative state, phone cache only).
  All PROPOSED; see OQ-L03-35.

---

## 7. Terminology + conflicts carried in (do not resolve by invention)

- **"Hold" collision — OPEN (decisions log §L, OQ-11 there).** The combat
  file's Hold (hold down on the screen, a timed channel) vs the new HOLD
  (item held out as a projectile, ready state for the throw). Proposed
  rename: HOLD-OUT for the item-held-out mode. This file uses HOLD-OUT for
  the projectile-ready state and "hold-down channel" for the timed channel,
  and does NOT lock the rename — the user locks it.
- **Bag-open in the lobby (OPEN).** The bag is VISUAL ONLY with a 3s channel
  (LOCKED) and no quick-draw. The decisions log flags that the lobby /
  between-rounds simpler fallback was marked REJECTED under the same lock,
  and asks the user to confirm the lock extends beyond mid-scare. This file
  does NOT assume a lobby shortcut exists: in the lobby the card still opens
  by rotate-to-landscape AND drag-the-handle-up, 3s channel. If the user
  confirms a lobby fallback, this section is updated — it is not pre-empted
  here. See OQ-L03-36 (base OQ-34).
- **Fist-grip vs no-hand-in-frame — RESOLVED 2026-11-10 (carried).** No
  animated/CG hand is ever rendered; the "fist" is the player's REAL hand
  in a fist grip, rear-camera tracked. "No hand in frame" means no CG hand
  is drawn and a hand need never be shown.
- **TV room — RESOLVED 2026-11-10 §C3 (carried).** TV is in ONE OF THE
  3 ROOMS or the STARTING HALL.
- **Hacker discount — LOCKED 1%/s up to 30%; hack duration OPEN.** This file
  does not set HACK_TIME_S. The host screen shows the timer ticking; it
  does not set the cap.
- **Belief count — 26, not 20.** The base file says "20 Beliefs" (§5.5);
  the task brief for this wave states 26 beliefs, and the new-beliefs master
  lists beliefs 21–26 (Corner Kid, New Arrival, Plant Curious, Bored,
  Couch Philosopher, New Solo Parent). This file uses 26. The base file's
  "20" is the pre-expansion count, not a competing lock — flagged here so
  a reader does not "correct" it back.
- **"Three-letter" vs "three-word" Mom sentences — OPEN (persona file).**
  The persona file reads "three-letter sentences" as three-word style short
  sentences and flags it to confirm. This file follows the persona file
  (2–4 words, Phase 1–2; ≤3 words, Phase 3–4) and does not lock the literal
  reading. See OQ-L03-32.
- **Mom lines in §4 — DRAFT, not locked.** Every Mom line quoted in §4.3–
  §4.4 that is not marked as a persona-file line is this lane's DRAFT in
  the persona register. Final lines are the user's to lock (base OQ-35).
- **Shop-price lock source — flagged, see OQ-L03-01.** The decisions log
  §A15 (2026-11-10) says shop prices are DEFERRED until average earnings
  per round are known. The numbers-economy file (§1.3, §2) treats the
  50/30/40/60/20 prices as locked ("why §2's prices are now locked") and
  the task brief for this wave lists them as LOCKED. This file records
  them as LOCKED per the later sources and flags the §A15 contradiction
  in §9 rather than silently picking a side.

---

## 8. Host checklist — one page, per night (DRAFT, fleshed from base §8)

Pre-night (host only):
- [ ] Room created, QR + room code up, LAN confirmed, no cloud in the path.
- [ ] Tier picked (Kid / Teen / Standard / Intense / No Holds Barred).
- [ ] Goofy tutorial on / off picked.
- [ ] TV room / starting hall confirmed; no-go zones known.
- [ ] House filmed (Scan): 5 anchors, ≥1 noGo marked, anchor JSON saved.
- [ ] Relocalize checked: ≤10cm per anchor per phone, ≥30fps weakest phone.
- [ ] Welcome script (§4.1) ready; ALL-STOP test-pressed once in lobby
      (every player presses it calm, §4.2 step 1).
- [ ] Mic baseline calibrated per player in lobby (§5.2).
- [ ] TV-room anchors checked: mystery box (left), shop (corner), crafting
      table (right) tracked; fallback phone-list shop confirmed working.

During the night (host):
- [ ] Every join accepted by name; no duplicate names; consent visible
      before START is enabled.
- [ ] Character picks complete; loadouts locked for the round; host sees
      "Haunt locked" only, not the genre.
- [ ] Tutorial watched (T-01–T-12, or quiet tutorial if OFF); T-11 seen —
      every player pressed ALL-STOP a second time, during a scare.
- [ ] Fade watched, not announced; genre reveal quiet.
- [ ] Reel + shop between rounds; shop window opened/closed by host;
      currency party-night only; mystery box / table anchors tracked.
- [ ] Debrief run (mandatory at the highest tier).

End of night (host):
- [ ] Clips deleted (or kept only with every opted-in player's agreement —
      every player in the clip, §3.9).
- [ ] Currency reset (does not carry to the next party).
- [ ] Audit log verified (verify() walks the chain, names the first broken
      seq if tampered — test by tampering a COPY, not the live log).
- [ ] Host-drop / phone-drop log reviewed: any drop that was not a clean
      reconnect is noted for the next night's scan check (§6.1–§6.2).

---

## 9. OPEN QUESTIONS

Carried forward from the base file (base OQ number in brackets) plus new
questions raised by this fleshing. Nothing in this section is decided.

**Lock-source conflicts (new — raised by this lane, answer first):**

- **OQ-L03-01 — Shop-price lock vs decisions log §A15.** The decisions log
  §A15 says shop prices are DEFERRED until average earnings per round are
  known; the numbers-economy file (§1.3, §2) and this wave's brief list
  50/30/40/60/20 as LOCKED. Which source governs? Was there a later user
  lock after §A15 that the decisions log does not record, or is the
  numbers file's "now locked" an agent inference? This file records the
  prices as LOCKED per the later sources.
- **OQ-L03-02 — Affinity L2/L3 percentages vs decisions log §C11.** The
  task brief lists L2 +20% / L3 +30% as LOCKED; decisions log §C11 says
  the percentages stay DRAFT (orders approved, percentages NOT locked).
  Same question as OQ-L03-01: later lock, or agent inference? This file
  records them as LOCKED per the brief and flags the contradiction.
- **OQ-L03-03 — Gun/boss damage 20 and boss HP 200/solo 100 vs source
  labels.** The task brief lists both as LOCKED. The numbers-economy file
  (§C-0.4) says the "20" gun/boss reading is the boss branch's PROPOSAL
  (boss file L17, L461) and recommends 20 — it does not call it locked;
  the roguelite file labels boss HP 200 / solo 100 DRAFT
  (`haunt-levels-roguelite-three-rounds-20261109.md` §3). Was there a later
  user lock? If not, both revert to PROPOSED (20 recommended, HP as drafted).

**ALL-STOP (the headline question):**

- **OQ-L03-04 — ALL-STOP wording [base OQ-06].** Confirm the exact locked
  wording in §1.1 — top-level transition from every state + stops outbound
  broadcasts within 2s — as the user wants it locked, or amend it before it
  is used as a gate. Reading A (transition only) vs Reading B (transition +
  broadcast stop): §1.2 lays out the consequences. This lane recommends
  Reading B.
- **OQ-L03-05 — ALL-STOP audio [base OQ-07].** On ALL-STOP, does audio cut
  to silence, or to a single low room-tone layer? The ambient rule says one
  room-tone layer always remains — does that apply to the STOPPED screen too?
- **OQ-L03-06 — Host ALL-STOP key [base OQ-09].** Which keyboard shortcut
  fires ALL-STOP on the host, and how is an accidental press prevented while
  the host is typing? This lane recommends NO shortcut (on-screen button only)
  until a non-typing key is named.
- **OQ-L03-07 — Shouted STOP.** The welcome tells players they can shout
  STOP and the host stops it. Is that a human promise only, or does the user
  want a mic-triggered stop? This lane recommends human-only (a mic trigger
  would false-fire on screams).
- **OQ-L03-08 — Resume after ALL-STOP [base OQ-08].** Resume-to-lobby only
  (safe default in this file), or can the host resume where the party stopped?
  If resume-where-stopped exists, does it re-run the fade / re-warn players first?
- **OQ-L03-09 — Director lead time + auto-fire [base OQ-12].** How much lead
  time does the host get on a Director proposal (PROPOSED 10s), and does a
  proposal auto-fire if the host does nothing (PROPOSED yes)?
- **OQ-L03-10 — Veto replacement [base OQ-13].** When the host vetoes one
  Director event, how fast does the replacement arrive (PROPOSED within 10s),
  and can the host veto the replacement too (PROPOSED yes, no veto budget)?
- **OQ-L03-11 — Soften one player [base OQ-14].** When the host drops one
  player to Mom-only views mid-round, is that player told (PROPOSED yes,
  quietly, on their own phone)? Are the other players told (PROPOSED no)?

**Director override:**

- **OQ-L03-12 — Force the fade [base OQ-15].** Can the host move the fade
  forward / skip it, and can the fade ever go backward (PROPOSED: forward
  only, never backward)?
- **OQ-L03-13 — Host-authored events [base OQ-16].** Can the host write a
  custom Director event in free text mid-round (PROPOSED: no — pick from
  proposals only), or is there a pre-written line bank the host picks from?
- **OQ-L03-14 — Kid-tier override lock [base OQ-18].** Can the host enable
  Waller content in Kid tier from the override panel (PROPOSED: no — the
  tier locks the panel; powers 4–5 hidden, not greyed out)?
- **OQ-L03-15 — Tier names/count + timing [base OQ-19].** Lock the intensity
  tier names and count (Kid / Family → Teen → Standard → Intense → No Holds
  Barred as drafted here, or a different set)? Is the tier picked once per
  night or per round (PROPOSED: once per night)?
- **OQ-L03-16 — Skipped tutorial lesson [base OQ-17].** If a jumpscare is
  skipped (host skip) or a player misses a lesson, is it re-taught by a quiet
  text card before the fade (PROPOSED yes), or marked as taught anyway?
- **OQ-L03-17 — Tutorial order [base OQ-25].** Is the T-01–T-12 order fixed
  (PROPOSED yes — each lesson builds on the last), or can the host re-order
  it mid-run?

**Lobby flow:**

- **OQ-L03-18 — Live stats [base OQ-04].** Which live stats are public to
  the host during a round (sanity / health / noise / scream level — PROPOSED:
  all host-visible, host is the safety operator), and which stay private to
  the player?
- **OQ-L03-19 — Host live view [base OQ-05].** Is there ANY host live-view
  exception (e.g. a safety-only low-rate thumbnail), or is the host limited
  to map + meters + log, with no live video from any phone during a round?
  Default in this file: NO.
- **OQ-L03-20 — Who films the house [base OQ-20].** Host phone, a designated
  scanning phone, or the host PC itself (PROPOSED: host's phone or a
  designated scanning phone, not every player's phone)? Does every player's
  phone also scan, or only the scanner's?
- **OQ-L03-21 — Re-scan threshold [base OQ-21].** How many failed relocalizes
  trigger a re-scan of an anchor (PROPOSED: 2 in a row, per anchor)? Is it
  per anchor or per room (PROPOSED: per anchor)?
- **OQ-L03-22 — Host accept [base OQ-02].** One tap per player (PROPOSED,
  no auto-accept in Phase 0/1), or is there an auto-accept mode for a trusted
  house party? If auto-accept exists, can the host still reject one player
  after auto-accept?
- **OQ-L03-23 — Pick order [base OQ-22].** Belief first then Profession
  (PROPOSED here), or Profession first? Does the order change the card the
  player sees?
- **OQ-L03-24 — Haunt-math visibility [base OQ-03 / OQ-31].** Does the host
  see the V2 math while players do not (PROPOSED: host sees "Haunt locked"
  only, not the genre name), or is the math hidden from the host too until
  the reveal?
- **OQ-L03-25 — Returning-player fast path [base OQ-23].** Is there a saved
  character (PROPOSED: yes, phone-local only, belief + profession + loadout +
  head shape + selfie/name; consent NOT stored, currency NOT stored, room
  code NOT carried across nights), what does it store, where, and for how
  long (PROPOSED: until the player deletes it or reinstalls)? Does the QR /
  room code need re-scanning on a new night (PROPOSED: yes)?
- **OQ-L03-26 — Consent duration [base OQ-24].** Is front-camera / mic
  consent re-asked every night (PROPOSED: yes — the party and tier may have
  changed), or does it carry across nights for a returning player?
- **OQ-L03-27 — Pre-Haunt / fade timings + fade per round [base OQ-32].**
  Lock Pre-Haunt length (DRAFT 5–8 min, 1 jumpscare per 30–45s) and fade
  length (DRAFT 3–5 min, 1 strip per 20–30s)? Does the fade run in full
  every round, or only the first run of a party night (PROPOSED: full first
  run, shorter later runs — which strips are kept in a shorter fade is OPEN)?
- **OQ-L03-28 — Quiet tutorial scope [base OQ-26].** When goofy-tutorial is
  OFF, does the quiet tutorial teach all 12 lessons (PROPOSED: yes, text +
  anchor taps), or a shorter set? Which lessons survive the cut?
- **OQ-L03-29 — Kid-tier fade [base OQ-33].** Does Kid tier get the fade at
  all (PROPOSED: no — Kid stays goofy the whole night), or stay goofy?
- **OQ-L03-30 — Shop window [base OQ-27].** Lock the between-rounds shop
  window (DRAFT 2–3 min carried from the visual/TV file)? Does the host
  control it (PROPOSED: yes — host opens/closes), or is it fixed?
- **OQ-L03-31 — Clip deletion [base OQ-28].** At end of night, delete
  immediately (PROPOSED: delete unless every opted-in player agrees to keep
  a clip), or keep until the host confirms deletion? Who can agree to keep a
  clip — every player in it (PROPOSED), or just the player filmed?
- **OQ-L03-32 — "Three-letter" vs "three-word" [base OQ-35, §7].** Confirm
  whether Mom's short sentences are literally three-letter words or
  three-word style sentences. This file follows the persona file's reading
  (three-word style, 2–4 words Phase 1–2, ≤3 words Phase 3–4).
- **OQ-L03-33 — Welcome voice [base OQ-29].** Is the 60-second welcome read
  by the host (PROPOSED: host only, Mom does not repeat it), played as a Mom
  voice line, or both (host first, Mom repeats it in-game)?
- **OQ-L03-34 — "Nothing is real" line [base OQ-30].** Does the user want
  the §4.2 item 4 line ("If the game tells you to eat something… press
  ALL-STOP") verbatim (PROPOSED: keep it), or is the boundary covered well
  enough by the host welcome + the constitution?
- **OQ-L03-35 — Host-drop vs phone-drop (new).** Is a single phone dropping
  mid-round NOT an ALL-STOP (PROPOSED: round continues, player rejoins as
  absent-not-dead, inventory intact), while a host drop IS an ALL-STOP with
  resume-to-lobby (PROPOSED: §6.1)? Confirm the distinction.
- **OQ-L03-36 — Lobby bag fallback [base OQ-34].** Does the LOCKED 3s bag
  channel (no quick-draw, no use-speed exemption) extend to the lobby /
  between rounds, or is there a simpler lobby fallback? (Flagged in the
  decisions log §G.12; this file assumes no lobby shortcut exists.)
- **OQ-L03-37 — Host PC floor [base OQ-01].** Is there a minimum host PC spec
  (RAM / CPU), or does Phase 0/1 run on any laptop? What is the weakest host
  the user wants supported? No floor is stated anywhere; this lane invents none.
- **OQ-L03-38 — Mom lines [base OQ-35].** Which Mom onboarding / tutorial
  lines are locked as final lines? The lines in §4.3–§4.4 are DRAFT examples
  in the user's Mom style, not locked lines.
