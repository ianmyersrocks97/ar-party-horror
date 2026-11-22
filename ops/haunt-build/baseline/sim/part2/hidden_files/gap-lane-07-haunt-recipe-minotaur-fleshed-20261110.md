# Gap Lane L07 — "The Tribute Is Due" (Minotaur Haunt Recipe, Fleshed) — B2-09

**Date:** 2026-11-10. **Status: DESIGN DRAFT only — NOT Phase 2 code, NOT user-locked.**
**Lane:** L07 (Minotaur haunt recipe, fleshed). **Source run:** `haunt-recipe-minotaur-20261110.md`
("The Tribute Is Due", first recipe run). This file fleshes that run out; it does not edit any
master file and does not change the run file. Every number below is marked **LOCKED** (with
file + section cited) or **PROPOSED** (with reasoning). Nothing here is user-locked.

## Sources read in full before writing
- `haunt-recipe-minotaur-20261110.md` — the run being fleshed (§1–§14, OQ-01–OQ-15).
- `mechanics-to-haunt-types-20261108.md` — 6-step recipe (§"How to make a new haunt",
  steps 1–6); M-02 / M-23 / M-40 rows; per-genre kits.
- `genre-game-pipeline-20261109.md` — 7-step recipe (§"What changes in the recipe",
  6 steps → 7 steps); V2 math; A8 Race/Treasure; walk rules.
- `mythology-anchored-haunts-20261109.md` — Minotaur test; threads T1 Labyrinth/Maze and
  T10 Sacrifice/Tribute; Genre 8 Monster/Leviathan anchor table.
- `item-haunt-mapping-20261110.md` — §1 H0-1 "The Labyrinth Has Teeth" (27 mapped items);
  §0.8 note that the file contains **34 haunt variations, not 37**.
- `haunt-levels-roguelite-three-rounds-20261109.md` — 3-round template; §8 Minotaur sketch
  (R1 little minotaurs, R2 30 labyrinth creatures in waves, R3 Minotaur big guy).
- `boss-fights-r3-20261110.md` — §0 R3 house rules; H0 Slasher boss (Minotaur M01) phases,
  teamwork roles, 3-falls-or-thread win.
- `noise-detection-monster-ai-spec-20261106.md` — hearing profiles; Monster/Leviathan =
  LOW hearing, senses vibration/movement; signature move = node denial.
- `numbers-economy-fleshed-20261110.md` — coin anchor 80/round co-op, 260/haunt
  (USER-LOCKED 2026-11-10); earning table; boss numbers (§4.5); channels (§5.3).
- `decisions-20261110-user-locks.md` — V2 math lock (§E); uses 3 +1/level (§C6);
  sound stun 3s (§C10); hands rule (§J); Reading A combos (§N); thin-genre items (§F/§I).
- `item-combining-crafting-20261110.md` — §6 table (next to shop, L-formation);
  §10 OQ-C08/C17/C22/C23/C25 resolutions; §3A combo rows.
- `crafting-open-questions-resolved-20261110.md` — all 25 crafting questions RESOLVED
  2026-11-10 (C08 table next to shop; C22 channels 2s/1s/10s/3s; C23 table in any phase).
- `mystery-box-20261110.md` — box left of shop, 40 coins PROPOSED, pool excludes L3
  belief weapons and Block Glock PROPOSED, flat 40 no 3× PROPOSED.
- `tv-app-postgame-20261110.md` — shop window 2–3 min between rounds; reel; merchant shelf.
- `thin-genre-new-items-20261110.md` — Monster/Leviathan items D283–D286 (DRAFT).
- `multi-use-items-combos-20261110.md` — multi-use formula; universal throw 2s stun;
  universal pawn; hidden slot in worn clothing.

## §0. Identity (carried from the run, unchanged)
- **Haunt:** "The Tribute Is Due" (DRAFT name, agent-drafted, user to lock or replace).
- **Genre:** Monster / Leviathan (V2 index 7). **Archetype:** A8 Race / Treasure.
  **Game:** Scavenger Hunt (V2 index 5). **Structure:** No Traitor — all players co-op
  vs the house / monster; the Director is the enemy.
- **Monster:** the Minotaur (Greek myth: Theseus + Ariadne; the maze, the tribute, the thread).
- **Boss variant:** (a) one big guy — the Minotaur himself in R3
  (`haunt-levels-roguelite-three-rounds-20261109.md` §3.1; run file §2).
- **Story threads:** T1 Labyrinth / Maze + T10 Sacrifice / Tribute
  (`mythology-anchored-haunts-20261109.md`). Athens owes tribute to the Minotaur.
  The house IS the labyrinth. The players are the tribute-bearers.
- **V2 math worked example (LOCKED math, run file §3):** G = 755 → Genre 755 mod 11 = 7
  (Monster / Leviathan); Archetype (755 div 11) mod 12 = 68 mod 12 = 8 (A8);
  Game (755 div 132) mod 11 = 5 (Scavenger Hunt). V2 math USER-LOCKED 2026-11-10
  (`decisions-20261110-user-locks.md` §E1). A8 allowed genres include Monster / Leviathan,
  so no walk; Scavenger Hunt is Best for Monster / Leviathan with no player-count gate,
  so no walk (run file §3).

---

## §1. The full recipe run — "The Tribute Is Due", fleshed

### 1.1 The win, in one paragraph
Deliver **10 tribute offerings** to the Minotaur's door anchor (the tribute door), each
delivery made with a **witness** present at the same node, **and** lay **Ariadne's Thread**
at the exit door anchor. Felling the Minotaur is NOT a win by itself — it only buys a
**10s delivery window** (PROPOSED — see §1.5 for the conflict with the LOCKED 2s stun and
why 10s is proposed anyway). When the 10th tribute is delivered and the thread is laid,
the Minotaur does NOT die — he is sated, the tribute is paid, and he turns and walks back
into the centre room (Theseus walks out). The haunt ends on delivery, not on a kill
(run file §9 R3 finishing move, DRAFT). Monster is stun-only, per Betrayal
(`mechanics-to-haunt-types-20261108.md`, "What is NOT ours yet").

### 1.2 The 10 tribute offerings (what they are, as game objects)
- **Identities (DRAFT, from the run file §9 Prep):** bread, wine, olive oil, honey, figs,
  cheese, grapes, barley, a laurel branch, a clay cup. All instantly relatable, all
  Greek-myth-plausible, none locked. User to lock, cut, or replace the list.
- **Object type (PROPOSED, following the run file §9 + §14):** each offering is an **AR
  overlay on a scanned real house object** — a real cup, a real plate, a real bottle the
  house already owns. The object is the anchor; the overlay is the offering. The player
  carries the REAL object (or its AR overlay) in their real hand. No physical item is
  invented or bought; the offerings take **no D-numbers** unless the user says otherwise
  (run file §14). This is the same treatment as the Ariadne Thread (no D-number, run
  file §10 / mapping file §1 candidate notes).
- **Count — 10, not 14 (PROPOSED, ×10 rule):** the myth's tribute is 7 youths + 7 maidens
  = 14 (`mythology-anchored-haunts-20261109.md` T10). The run file keeps 10 under the
  ×10 rule and flags the 14-vs-10 tension as its OQ-08. **Recommendation: keep 10.**
  Reasoning: the ×10 rule is the standing magnitude rule for counts (5 objectives in
  M-02 became 10 tributes in this haunt for the same reason); 14 breaks it with no
  gameplay gain — 10 deliveries already fill R1–R3 (see §4 pacing), and 14 would force
  either more deliveries per round or a thinner R1. The myth number survives as fiction,
  not as count: the Director's opening line can name the 14 Athenian youths and maidens
  while the players carry 10 offerings. Flagged in OPEN QUESTIONS (OQ-L07-01) for the
  user to confirm.
- **Spawn (DRAFT, run file §9 Prep):** the 10 offerings spawn across the 3 play rooms +
  Starting Hall, found in Prep. **PROPOSED distribution:** 3 in the Starting Hall
  (the easy first finds, teaching pickup), then 2–3 per play room (7 across 3 rooms:
  3 + 2 + 2). Reasoning: the Starting Hall finds teach the carry mechanic before any
  pressure; the rooms then force the maze crossings that M-23 feeds on. Exact split is
  PROPOSED; the Director may re-balance if a room has too few anchors.
- **False offerings (PROPOSED — in, 2 of 10):** the mythology file's T10 row states the
  rule outright — "Players must deliver the correct item to a door anchor with a witness,
  or the monster hunts. **Wrong delivery wakes the monster.**" That is a source-file
  rule, not an invention, so false offerings are IN. **PROPOSED: 2 of the 10 offerings
  are false** (planted by the Director). Laying a false offering wakes the Minotaur
  into an immediate charge at the tribute door (run file §4 M-02). A player cannot tell
  a false offering from a true one before laying it, EXCEPT: a tribute laid at a door
  marked by D61 Mezuzah is revealed as false before it wakes him (run file §11 D61
  contextual use, DRAFT). A correctly identified false offering, discarded rather than
  laid, does NOT count toward the 10 — the player must still find and deliver 10 true
  offerings, so a false offering found early is a clue, not progress. The 2-of-10 count
  is PROPOSED (20% — one wrong delivery per ~5 attempts is enough to make players
  check, not so many that the haunt becomes a guessing game). User to lock (OPEN
  QUESTIONS OQ-L07-02; resolves run file OQ-06).

### 1.3 The delivery (M-02 Tribute Circuit, fleshed — §2.1 below)
Each delivery is a three-part action, all at the tribute door anchor:
1. **Carry** — the bearer walks the offering through the maze to the tribute door.
   Carrying is a body action: the offering is in the bearer's real hand, rear-camera
   tracked. No move-speed change ever (C-13, `decisions-20261110-user-locks.md` §C12).
2. **Hold-tap** — at the tribute door anchor, hold the phone out, hold-tap to lay the
   tribute down. Channel **3s PROPOSED** (run file §4 M-02, same channel family as
   Anchor Snare 3s; NOT the bag-open 3s — bag rules do not apply here; run file OQ-13
   carried to OPEN QUESTIONS OQ-L07-03). Interrupt = move away or take a hit
   (standard channel rules, `boss-fights-r3-20261110.md` §0.2).
3. **Witness** — a second player must be at the same node as WITNESS when the tribute
   is laid (T10: "deliver the correct item to a door anchor with a witness",
   `mythology-anchored-haunts-20261109.md`). Solo version: the Director is the witness
   (DRAFT, run file §4/§9/§13). The witness must be at the node for the full 3s
   channel — a witness who leaves mid-channel voids the delivery (PROPOSED; otherwise
   the witness rule is unenforceable and the co-op point of the haunt evaporates).
   The witness earns the same delivery pay as the bearer (see §1.6 economy).
- **Cost of delivery:** each delivery makes a **vibration ping the Minotaur senses
  (~5m, DRAFT — run file §4)**. Vibration, not sound: Monster/Leviathan is LOW hearing
  and senses vibration/movement (`noise-detection-monster-ai-spec-20261106.md`).
  Laying a tribute also lights the bearer's phone (M-02 source row: "Each circuit makes
  noise (~5m / 4s) and lights your phone", `mechanics-to-haunt-types-20261108.md` M-02).
  The light is the tell other players can see; the vibration is what the Minotaur feels.
- **Delivery under pressure:** each delivery can pull a wave to the tribute door (run
  file §9 R2). Teammates use lures — D116 Goat Horn (pulls the monster to the lure
  player's node) or D177 Rally Air Horn (monster investigates the horn's node, not the
  player) — at a far anchor to pull him away from the tribute door (run file §4 M-02
  counterplay).

### 1.4 Ariadne's Thread (the exit path)
- **What it is:** a generic thread item, **no D-number** (mapping file §1 candidate
  notes; run file §10/§11). Spawns at a **corner anchor in R1** (same spawn as H0-1).
- **Primary use:** lay the exit path, node to node, from the tribute door to the exit
  door. The thread IS the win path together with the 10 tributes (run file §10).
- **How it is laid (PROPOSED):** tap-trail at anchors — the thread-layer walks the
  route and taps each anchor to lay thread along it. The boss file's H0 table gives a
  **5s DRAFT** hold-tap at the door anchor for laying thread
  (`boss-fights-r3-20261110.md` H0, Thread-layer role); the run file does not give a
  thread-lay channel. **PROPOSED: 3s per anchor tap** (pickup/use class, matching the
  3s delivery channel), with the final lay at the exit door anchor a **5s hold-tap**
  (boss file H0 reading, DRAFT). The two numbers coexist because they are different
  actions: laying along the route (3s per node) vs sealing the thread at the exit door
  (5s). User to lock (OPEN QUESTIONS OQ-L07-04).
- **Contextual uses (DRAFT, run file §11):** (a) thread across a door anchor as a
  trip line — when the Minotaur crosses it, the group gets a ping; (b) thread tied to
  a downed teammate as a guide line back to the Starting Hall.
- **State change (DRAFT, run file §11):** thread frays after **3 crossings** — the laid
  path goes faint. Whether a frayed path counts as unused for M-23 Labyrinth Memory is
  run file OQ-11, carried to OPEN QUESTIONS (OQ-L07-05). **Recommendation: the Minotaur
  remembers the NODE PATH regardless of the thread's state** — only a genuinely
  different route is safe. Reasoning: M-23 as written in the mechanics file is about
  the monster learning where players hide ("checks that node type first"), i.e. it
  learns places, not thread condition; letting a frayed thread erase his memory makes
  the memory mechanic trivially defeatable by waiting for 3 crossings. User to lock.
- **Universal throw on the thread (DRAFT reading, run file OQ-12):** the multi-use
  formula says ANY inventory item can be thrown for a 2s stun, even spent
  (USER-LOCKED, `decisions-20261110-user-locks.md` §L). The run file drafts that a
  thrown coil of thread still stuns 2s — "the stun is the throw, not the thread."
  **Recommendation: keep the universal throw for the thread.** Reasoning: carving the
  thread out would require a per-item exception list, and the fiction already covers
  it (the throw is the stun). The thread is a coil — it is a throwable object in the
  player's real hand. User to lock (OPEN QUESTIONS OQ-L07-06).

### 1.5 Felling him buys a 10s delivery window (the R3 fell rule, fleshed)
- **Fell threshold (LOCKED):** **50 damage in 5s = 2s stun**
  (`numbers-economy-fleshed-20261110.md` §4.5, USER-LOCKED 2026-11-10; consistent in
  every file). Boss Health **200 (solo 100) LOCKED**; boss damage **20 LOCKED**
  (same source, §4.5 — the template's 25 is NOT ×10 and is NOT used).
- **The conflict, stated plainly:** the run file drafts the fell as "50 damage within
  10s (window widened from the Golem template's 5s to 10s)" with the Minotaur down for
  **10s**, during which one tribute can be delivered safely or one player can lay the
  thread. That 10s-down reading conflicts with the LOCKED generic stun (2s). A 2s stun
  cannot cover a 3s delivery channel — the bearer would be interrupted mid-channel
  every time, and the fell would buy nothing. **PROPOSED resolution (haunt-specific
  fell rule):** in THIS haunt, dealing 50 damage within 5s (the LOCKED threshold and
  the LOCKED window) makes the Minotaur **fall and stay down 10s** (PROPOSED, haunt-
  specific exception to the generic 2s stun). The threshold and window stay LOCKED;
  only the down duration is haunt-specific, because the haunt's win is delivery, not
  damage, and delivery needs a channel-length window. During the 10s down, exactly
  ONE tribute can be delivered safely at the tribute door, OR one player can lay the
  thread at the exit door — not both (run file §9 R3). Then he rises and charges again.
  The Director calls the window on the TV ("He is down. Deliver NOW.") and counts it
  down (run file §12 beat 4). **This is PROPOSED, not locked** — it is a deliberate
  exception to a LOCKED generic rule and needs the user's explicit lock
  (OPEN QUESTIONS OQ-L07-07). The alternative — keep the generic 2s stun and let the
  fell buy only a 2s interrupt — would make the R3 delivery win unplayable, which is
  why the exception is recommended rather than the generic rule.
- **What a fell does NOT do:** it does not damage the win condition, it does not kill
  him, and it does not count toward a "fell him 3 times" alternate win (see §3 — H0-1
  keeps that; this haunt does not).
- **Damage toward the fell (LOCKED tiers + PROPOSED arithmetic):** tier follows weapon
  level — L1 Basic 100% / L2 Mythology 130% / L3 Belief 150%, 180% on religious match
  (USER-LOCKED, `decisions-20261110-user-locks.md` §I); affinity L1 +10% LOCKED,
  L2 +20% / L3 +30% LOCKED 2026-11-10 (`numbers-economy-fleshed-20261110.md` §5.2);
  tier first, then affinity, multiplicative, exact (USER-LOCKED, same file §4.4).
  Worked (PROPOSED arithmetic on LOCKED bases): a katana base 20 at L3 Belief 150% =
  30; at L1 affinity +10% = 33. Two such hits (66) inside 5s clear the 50 threshold.
  A gun base 20 (LOCKED, `numbers-economy-fleshed-20261110.md` §4.2) needs 3 hits
  (60) in 5s. A dagger base 10 needs 5 hits in 5s — not practical alone; daggers are
  for the thread-cut and chest-key roles, not for felling him. A crit katana at L3
  (30 × 2 = 60) clears the threshold in a single weak-point hit
  (`numbers-economy-fleshed-20261110.md` §4.3, crit ×2, DRAFT).

### 1.6 Economy of a tribute run (PROPOSED arithmetic on LOCKED anchors)
- **Coin anchor (LOCKED):** 80 coins/round co-op, 260/haunt
  (`numbers-economy-fleshed-20261110.md` §1.1, USER-LOCKED 2026-11-10).
- **Earning table (PROPOSED, numbers file §1.2):** objective step (proof piece, clue,
  ritual step, rescue/revive) = **20 coins to EACH player**; round survived = 20 to
  each surviving player; small-enemy stop = 10 (20 if by the haunt weakness); boss
  damage milestone (50 in 5s, once per haunt) = 10 to each player; boss defeated /
  finishing move = 50 to each surviving player.
- **The delivery-pay problem, flagged:** if each of the 10 tribute deliveries pays the
  full 20-coin objective-step award to EACH player, deliveries alone pay 200 per player
  — plus 60 survival (20 × 3 rounds) that is already 260 before a single kill, which
  breaks the 260/haunt anchor. **PROPOSED: each tribute delivery pays 10 coins to
  EACH player** (bearer and witness alike — the witness shares the pay, which is what
  makes witnessing worth doing instead of wandering off). 10 deliveries × 10 = 100 per
  player across the haunt; the remaining ~160 of the 260 anchor comes from kills
  (weakness stops at 20), survival, and the boss milestone/finisher. 10 is ×10-
  compliant and is half an objective step — a delivery is half the haunt's objective,
  the thread-lay is the other half. **This is PROPOSED, not locked** — it changes a
  numbers-file earning line for this haunt only, and needs the user's lock
  (OPEN QUESTIONS OQ-L07-08). Alternative recorded: keep 20 per delivery and accept
  that this haunt pays above the anchor (a tribute-heavy haunt is richer); rejected
  in the recommendation because it would make the shop trivial in this haunt alone.
- **What a full haunt buys (LOCKED prices):** shop 50/30/40/60/20 (necklace / blessing
  water / sound / weapon / healing), off-class 3× single
  (`numbers-economy-fleshed-20261110.md` §2, USER-LOCKED 2026-11-10). A co-op player
  who delivers all 10 tributes (100) + survives all 3 rounds (60) + boss finisher
  (50) banks 210 before kills — enough for the full own-class loadout (200) with 10
  spare. That is the intended feel: the tribute-bearer earns the loadout by doing the
  haunt's job, not by farming kills.
- **XP (LOCKED scale, numbers file §3.2):** C6/roguelite scale. Lines that pay in this
  haunt (PROPOSED mapping onto LOCKED lines): P-01 Weakness taught 50 (first player to
  sidestep a charge in R1); P-02 Weakness applied in R2, 10 per stop, cap 50/haunt;
  P-03 Boss finishing move 50 (the final delivery + thread-lay); survival 25/round;
  win 50; complete a haunt 100. Scream XP is 0 (USER-LOCKED, numbers file §3.5).

---

## §2. The recipe-step conflict — 6 steps or 7? (RECOMMENDATION)

### 2.1 The two versions, quoted
- **Mechanics file, 6 steps** (`mechanics-to-haunt-types-20261108.md`, "How to make a new
  haunt from this"): (1) pick genre + game + structure (x+y+z); (2) pick 3 mechanics —
  1 DbD, 1 Alien/Phasmophobia, 1 Betrayal/Blue Prince/Jackbox, never 3 from the same
  source game; (3) rename each mechanic, change trigger to an anchor action, cost to
  noise/light/sanity, counterplay to a body action; (4) check compatibility with the
  genre's hearing profile + player count (solo must reach every genre); (5) [sic —
  the file numbers compatibility as step 4 and player count within it; the run file
  maps its steps 4–5 onto 7-step steps 5–6]; (6) write the haunt as a mashup.
- **Pipeline file, 7 steps** (`genre-game-pipeline-20261109.md`, "What changes in the
  recipe (updated, 6 steps → 7 steps)"): (1) Scan the house (Starting Hall + 3 rooms,
  one TV room; if it fails, refuse / offer a smaller haunt); (2) pick Genre + Archetype
  + Game + Structure from V2 math + Betrayal traitor rules; (3) pick 3 mechanics (same
  1+1+1 rule); (4) reskin the archetype into the computed genre (Dracula rule); (5)
  check hearing-profile compatibility + player count; (6) check room fit (no invented
  rooms/anchors); (7) write the haunt as a mashup.

### 2.2 Recommendation: the 7-step version is canonical
**RECOMMENDED — 7 steps canonical, 6 steps superseded as a compressed subset.**
Reasoning, in order:
1. **Newer file wins.** The pipeline file is dated 2026-11-09; the mechanics file is
   dated 2026-11-08. The pipeline file explicitly announces the change ("updated, 6
   steps → 7 steps") — it is a revision, not a rival.
2. **The two added steps do load-bearing work the 6-step version cannot do.**
   Step 1 (house scan) is the only place the TV-room rule and the refuse-or-shrink
   rule live — without it, a haunt can be written for a house that cannot host it.
   Step 6 (room fit) is the only place the no-invented-rooms rule is enforced at
   recipe level — and this haunt's centre-door problem (see §5) is exactly a step-6
   problem. A recipe without those two steps cannot produce this haunt correctly.
3. **Nothing is lost.** Every 6-step step maps onto a 7-step step (run file traceability
   table): 6-step 1–2 = 7-step 2–3; 6-step 3 (rename/rewire) = 7-step 4 + §4 rewiring;
   6-step 4–5 = 7-step 5–6; 6-step 6 = 7-step 7. The 7-step version is a strict
   superset — no 6-step content is dropped, only two checks are added.
4. **This run already followed the 7-step version** (run file traceability table) and
   produced a complete haunt; the 6-step version was never run against this haunt.
- **What should change (PROPOSED, for the user to lock):** the mechanics file's recipe
  section should be updated to the 7-step version on its next edit, with the 6-step
  text kept as history (superseded, not deleted). Until then, the pipeline file owns
  the canonical recipe. This file does NOT edit either file — the change is listed
  here and in OPEN QUESTIONS (OQ-L07-09) so the user can lock it.
- **The 7 steps, as run for this haunt (traceability, carried from the run file):**

| Step (7-step) | Where it lands in this haunt |
|---|---|
| 1 — Scan the house (Starting Hall + 3 rooms, one TV room) | §5 Anchor placement |
| 2 — Genre + Archetype + Game + Structure from V2 math + Betrayal traitor rules | §0 Identity; G = 755 worked example |
| 3 — Pick 3 mechanics (1 DbD, 1 Alien/Phasmophobia, 1 Betrayal/Blue Prince/Jackbox) | §2.3–§2.5 (M-02 / M-23 / M-40) |
| 4 — Reskin the archetype into the computed genre (Dracula rule) | §2.6 Reskin |
| 5 — Hearing-profile compatibility + player count | §2.7 Compatibility checks |
| 6 — Room fit (no invented rooms/anchors) | §5 Anchor placement |
| 7 — Write the haunt as a mashup | §2.8 Mashup line + §1/§4 full haunt |

---

## §2.3–2.5 Mechanics — one per source family (M-02 / M-23 / M-40, fleshed)

### M-02 Sigil Circuits (DbD Generators) → "Tribute Circuit" (ours)
- **Source row** (`mechanics-to-haunt-types-20261108.md` M-02): DbD Generators — 5
  objectives before escape; "5 anchor nodes must be tapped / held to power the exit
  door. Each circuit makes noise (~5m / 4s) and lights your phone." Structures: No
  Traitor, One Traitor.
- **Our count — 10, not 5 (PROPOSED, ×10 rule):** the source game's 5 is its count,
  not ours. This haunt needs 10 tribute stations, one per offering. 10 is the ×10
  step above 5 and matches the 10-delivery win. (Run file §4 M-02.)
- **Trigger (anchor action):** walk to the tribute door anchor, hold the phone out,
  hold-tap 3s PROPOSED to lay the tribute down (§1.3). A second player at the same
  node witnesses (§1.3).
- **Cost (noise / light / sanity):** a **vibration ping (~5m, DRAFT)** the Minotaur
  senses, plus the bearer's phone lights. Vibration, not sound — the Monster/Leviathan
  low-hearing profile (`noise-detection-monster-ai-spec-20261106.md`) means he feels
  the floor, not whispers. The ~5m figure is carried from the M-02 source row
  ("~5m / 4s"); the 4s duration is NOT carried — the ping is the delivery moment,
  not a 4s aura (PROPOSED; the source's 4s is a generator-hum duration with no
  equivalent in a lay-down action).
- **Counterplay (body action):** deliver, then sidestep behind the door/corner anchor
  and hold still; or have a teammate blow a lure (D116 Goat Horn, D177 Rally Air Horn)
  at a far anchor to pull him away from the tribute door (run file §4 M-02).
- **Failure mode:** laying a false offering wakes the Minotaur into an immediate charge
  at the tribute door (§1.2). A false offering laid at a D61-marked door is revealed
  before it wakes him.
- **How it plays across rounds:** R1 — first 1–2 deliveries under no real pressure,
  learning the hold-tap + witness rule and that delivery vibrates the floor. R2 —
  the remaining deliveries under wave pressure; each delivery can pull a wave to the
  tribute door. R3 — deliveries happen ONLY inside the 10s fell windows (§1.5), one
  per fell. See §4 pacing.
- **Interaction with the crafting table:** a player who combined items and lost their
  weapon can refill the empty slot at the shop (right next to the table) between
  rounds — the table's user-locked purpose (`crafting-open-questions-resolved-20261110.md`
  §C08). The tribute circuit itself never needs the table.

### M-23 Hunter Memory (Alien: Isolation learning AI) → "Labyrinth Memory" (ours)
- **Source row** (`mechanics-to-haunt-types-20261108.md` M-23): Alien: Isolation —
  learning AI; "If players hide in the same node type repeatedly, the monster checks
  that node type first on its next Search. Search budget: 2 nodes / 15s, then Lose."
  Structures: All, esp. Slasher, Alien.
- **Our version:** the Minotaur remembers the thread route. If players lay the thread
  along the SAME node path twice in one haunt, he waits at the end of it — he has
  learned the way out (run file §4 M-23).
- **Trigger:** thread laid along an already-used node path. The game tracks the path;
  players see the old thread glowing faintly in AR (run file §4 M-23). The faint glow
  is the tell — the mechanic is fair because the players can SEE the used path.
- **Cost:** a learned path costs safety — the Minotaur ambushes at its end
  (Corner Crouch-style wait, M-11 family, but the mechanic cited is M-23, not M-11 —
  run file §4 M-23).
- **Counterplay (body action):** lay a NEW path through different nodes; or cut the
  old thread (any blade item, phone-forward punch/stab per the knife rule) and re-lay
  it. Thread is cheap; the route is the resource (run file §4 M-23).
- **Search budget (carried from M-23, NOT user-locked):** after a failed ambush he
  searches **2 nodes / 15s, then Loses**. The 15s is DRAFT in the run file (not ×10).
  **PROPOSED: keep 2 nodes / 15s as written in the M-23 source row.** Reasoning: it is
  a verbatim carry from the mechanics file, not a new number — changing it to 10s or
  20s for ×10 would be inventing a change to a sourced value with no gameplay reason.
  The ×10 rule's scope over durations is an open question in the run file (OQ-07) and
  is carried to OPEN QUESTIONS (OQ-L07-10); until the user rules that durations follow
  ×10, sourced durations stand as written. Note the parallel: the sound stun 3s and
  the Freeze spell 3s are both LOCKED ×10 exceptions ("divisible by 3"), so durations
  already have precedent for NOT following ×10.
- **How it plays across rounds:** R1 — the first thread-lay teaches the route; laying
  the SAME path twice later triggers the memory. R2 — Labyrinth Memory bites: players
  who re-use their R1 thread path find the Minotaur waiting at its end; re-lay a new
  path or cut the old thread. R3 — the thread must already be laid (boss file H0:
  "the thread must already be laid, the bait must already be in position"); a
  re-lay in R3 is done under boss pressure, inside a fell window if possible.
- **Compatibility with the hearing profile:** M-23 is a memory/ambush mechanic, not a
  noise-chase mechanic, so it does not fight the low-hearing profile (run file §6).
  It also reinforces the profile: he does not hear where you are, he remembers where
  you were.

### M-40 Door Draft (Blue Prince door draft 3 choose 1) → "Tribute Doors" (ours)
- **Source row** (`mechanics-to-haunt-types-20261108.md` M-40): Blue Prince — door
  draft 3 choose 1, knowledge persists; "Open a real door, choose 1 of 3 drafted
  rooms. Steps / Keys / Sigils are resources. Knowledge persists across runs, rooms
  do not." Structures: Draft phase, roguelite.
- **Our version:** at a closed door, the game offers 3 room types on the phone
  (vertical, tap in real space to select). You pick 1, that real room becomes that
  room type for this run. The other 2 are gone for this door, this run. The tribute
  door itself is drafted in Prep: one of the 3 drafted rooms becomes the centre room
  holding the Minotaur's door anchor (run file §4 M-40).
- **Trigger (anchor action):** walk to a closed door anchor, tap in real space to draft.
- **Cost (resources — DRAFT, not locked):** Steps (1 per new room, backtracking costs)
  + Keys / Sigils for rare rooms. The 3-round template leaves Steps / Keys / Sigils /
  Coins / Sanity open for the user to lock which stay (run file §4 M-40). Drafting a
  room is also a noise ping (~5m, DRAFT — run file §4 M-40). **PROPOSED: keep Steps
  as the only cost in this haunt** (1 Step per new room, backtracking costs 1 Step) and
  drop Keys/Sigils here — reasoning: this haunt's resource pressure is already the
  tribute count and the thread route; adding two more currencies to a race haunt
  dilutes the race. Keys/Sigils stay available to other haunts. User to lock
  (OPEN QUESTIONS OQ-L07-11).
- **Counterplay (body action):** **Reshuffle Door Token** (USER-LOCKED intent, name
  PROPOSED — run file §4 M-40): exit a room, close the door, use the token on that
  closed door (tap in real space, hold 2s, DRAFT). The room becomes a NEW room type
  with NEW items. Cost: 1 use + 1 Step (DRAFT) + noise (~5m, DRAFT). Cannot reshuffle
  while a monster is in that room, cannot reshuffle the Starting Hall door, cannot
  reshuffle during R3 (house locks in R3 — `boss-fights-r3-20261110.md` §0.2).
- **Knowledge persists across runs, rooms do not** (Blue Prince rule, carried over —
  run file §4 M-40). In roguelite terms: the player remembers which room types exist
  and what they hold; the house re-drafts fresh each run.
- **How it plays across rounds:** Prep — rooms are drafted, one becomes the centre
  room (tribute door). R1–R2 — reshuffle available (not in R3). R3 — house locks, no
  reshuffle, no new draft; the boss comes to your room.

### 2.6 Reskin (Step 4, Dracula rule)
Archetype A8 Race / Treasure reskinned into Monster / Leviathan (run file §5).
- **What STAYS from A8:** race to find / deliver the right item; monster is a pressure /
  timer, not a chaser, in R1–R2; win = first to the goal / correct delivery; lose =
  timer ends or all downed before delivery is done (here co-op, so lose = all living
  players downed before the win is complete).
- **What CHANGES:** the treasure is 10 tribute offerings; the goal is the Minotaur's
  door; the pressure is a bull in a maze; the ambient is stone / dust / torchlight;
  the item affinity is Greek-myth + belief counters (Ganesh clears the path, Mezuzah
  marks the door). A8 Best games are Scavenger Hunt, Hide and Seek, Obstacle Trap —
  Scavenger Hunt is Best (run file §5). Betrayal base for A8: #50 Treasure Hunt
  (pipeline file A8 list); this haunt is #50's race mechanic wearing a Minotaur skin —
  NOT a copy of #50's text, which was not read (run file OQ-01, carried to OPEN
  QUESTIONS OQ-L07-12).

### 2.7 Compatibility checks (Step 5)
- **Hearing profile** (`noise-detection-monster-ai-spec-20261106.md`): Monster/Leviathan
  = LOW hearing; senses vibration/movement. Signature move = node denial (a node
  becomes unusable until cleared). COMPATIBLE with M-02: the tribute delivery cost is
  therefore a VIBRATION ping, not a fine sound ping. The Minotaur does not hear
  whispers; he feels the floor. Loud noises still draw him, but only as vibration — a
  scream at a far node does NOT pull him the way it pulls a werewolf. This is the
  profile working as written, not a new rule (run file §6).
- **M-23:** compatible — memory/ambush, not noise-chase (§2.4).
- **M-40:** compatible — room mechanic, profile-neutral (run file §6).
- **Player count:** Scavenger Hunt has no player-count gate in the pipeline file
  (gates listed: Mafia 4+, Sardines 3+, Duck Duck Goose 4+, Freeze Tag 3+, Tag 2+).
  Solo allowed — see §4.5. Solo CAN reach Genre 7 Monster/Leviathan (change Slot 2 by
  1, cycle G mod 11); the archetype/game it lands on will usually differ from
  A8/Scavenger Hunt (run file §3/§13). Whether the solo run keeps the same haunt name
  when archetype/game differ is run file OQ-05, carried to OPEN QUESTIONS (OQ-L07-13).
- **Movement-speed ban:** NO player move-speed increase/decrease anywhere in this haunt
  (C-13). The Minotaur's charge speed is the MONSTER's speed, not a player effect.
  Speed effects here are channel/item-use speed only (run file §6).
- **No animated/CG hands ever** (USER-LOCKED, `decisions-20261110-user-locks.md` §J):
  items are held in the player's REAL hand, rear-camera tracked. Equipped items lose
  their bottom 25%, max 50% of screen height; a bottle shows its top 75% (same source
  §D1–D2). The tribute offerings are AR overlays on scanned real house objects — the
  player carries the REAL object in their real hand. Nothing physical is invented.

### 2.8 Mashup line (Step 7)
"This haunt is Betrayal #50 Treasure Hunt + Scavenger Hunt + M-02 Tribute Circuit +
M-23 Labyrinth Memory + M-40 Tribute Doors, Archetype A8, in our house, in Monster /
Leviathan." (Betrayal #50 cited from the pipeline file's A8 list; text not read —
run file OQ-01 / OQ-L07-12.)

---

## §3. How this haunt differs from H0-1 "The Labyrinth Has Teeth" (same monster, different haunt)

H0-1 is the existing Minotaur haunt (`item-haunt-mapping-20261110.md` §1). The two haunts
share the monster, the weakness, and most counters — deliberately, because the monster's
movement truth does not change between haunts. Everything else differs.

| Dimension | H0-1 "The Labyrinth Has Teeth" | "The Tribute Is Due" (this haunt) |
|---|---|---|
| Genre / Archetype / Game | Slasher Killer / A2 Returning Killer / Hide and Seek / Prop Hunt | Monster / Leviathan / A8 Race / Treasure / Scavenger Hunt |
| Structure | No Traitor | No Traitor (same) |
| Monster | M01 masked stalker / Minotaur | The Minotaur (same monster) |
| Win | ALL living players reach the exit door with the thread laid, OR fell the Minotaur 3 times and lay the thread on the third fall | Deliver all 10 tributes to the tribute door, each with a witness, AND lay the thread at the exit door. Felling buys a 10s delivery window only — never a win |
| Non-combat win | Hide the whole haunt — reach the exit door with the thread laid without ever being tagged | Deliver all 10 + lay the thread without ever being charged (DRAFT, run file §8 — mirrors H0-1; user to lock, OQ-L07-14) |
| Weakness | He cannot turn fast — sidestep behind a door/corner anchor breaks the charge; overshoots, stumbles, stunned 2s | SAME weakness (same monster, same movement truth) |
| What the thread does | The thread IS the win path (reach the exit with it laid) | The thread is HALF the win (exit path) — the tributes are the other half |
| Core mechanic | Hide / evade a returning killer; thread as escape | Race / deliver; thread as exit route + M-23 memory trap |
| Mechanics (M-##) | Not a recipe-run haunt (mapping-file haunt); roamer rules apply | M-02 Tribute Circuit + M-23 Labyrinth Memory + M-40 Tribute Doors |
| R2 Minotaur | One roamer, returning faster/stronger + supporting waves (H0 shared rules, mapping file §1 header: "R2 is NOT 30 killers") | ONE charge pass per wave (3 total, DRAFT — run file §9 R2); he cannot be felled in R2, stuns only buy 2s |
| R3 Minotaur | 3 falls win, or thread + all living players through the exit door (boss file H0) | One big guy; fells buy 10s delivery windows (PROPOSED, §1.5); win is delivery, not falls |
| Counters | 27 mapped items (6 HAUNT-SPECIFIC, 21 GENRE-MATCH) | Same HAUNT-SPECIFIC core (D11, D01, D02, D23, D04, D61, thread) + this haunt's additions (§6) |
| Feel | Evasion horror — do not be caught | Race horror — the clock is the tribute count, the bull is the deadline |

- **Shared weakness — acceptable or not? (run file OQ-04, carried to OPEN QUESTIONS
  OQ-L07-15). Recommendation: acceptable, and the shared weakness is the POINT.** The
  mythology file's Minotaur test says the story explains "how the monster moves, hunts,
  and can be beaten" — the charge-and-cannot-turn is the Minotaur's movement truth, not
  a per-haunt gimmick. Two haunts with the same monster SHOULD share the movement truth;
  what differs is the skill being tested: H0-1 tests evasion (sidestep and survive),
  this haunt tests delivery under pressure (sidestep, then carry on while he recovers).
  The distinct skill is the tribute race + witness + thread-route memory, not a second
  weakness. If the user wants a distinct weakness anyway, the candidate is the tribute
  pressure itself (he is sated by tribute — the win is feeding him, not dodging him).
- **Shared counters — reuse, not duplication.** The HAUNT-SPECIFIC counters (D11 Ganesh,
  D01/D02/D23 waters, D04 Rosary, D61 Mezuzah, Ariadne Thread) are reused because the
  monster is the same; a rule for future runs would help (run file recipe-check notes).
  **PROPOSED rule:** counters attach to the MONSTER, not the haunt — any haunt with the
  same monster inherits that monster's HAUNT-SPECIFIC counters, and each haunt adds its
  own GENRE-MATCH layer. User to lock (OPEN QUESTIONS OQ-L07-16).
- **Fell-him-3-times alternate win — NOT in this haunt (PROPOSED).** H0-1 allows felling
  the Minotaur 3 times as an alternate win. This haunt's win is delivery-only.
  **Recommendation: do NOT add the 3-falls win here** — it would collapse the difference
  between the two Minotaur haunts (run file OQ-09). A party that fells him 3 times in
  this haunt has bought three 10s delivery windows; if they spent those windows
  delivering, they are close to winning by delivery anyway. User to lock
  (OPEN QUESTIONS OQ-L07-17).

---

## §4. R1 / R2 / R3 pacing, anchor placement, and the TV room

### 4.1 Round structure (LOCKED structure, DRAFT counts)
- **Counts (PROPOSED, from the 3-round template via the numbers file §4.6):** R1 = 2
  creatures per player (solo 5); R2 = 6 per player in waves of 10 (solo 15, waves of
  10 + 5); R3 = 1 boss + 1 supporting monster per player. Health 20 / damage 10 for
  small creatures (LOCKED, numbers file §4.5); boss 200 / solo 100, damage 20
  (LOCKED, same source).
- **Breather between rounds: 30–60s DRAFT** (run file §9; boss file §0.1), in the
  Starting Hall or a safe room. Shop access on TV between rounds (not during a round,
  unless belief/profession gated — run file §9). The Director does NOT attack during
  the breather — that is the contract (run file §9).
- **Board-up / hunker down (R2):** close the door, hold your REAL hand out (open palm,
  in view, in light) at the door/window/opening, hold 2s (DRAFT), boards go back into
  place in AR. Barricade Health 50 (DRAFT); a creature hit does 10 damage, so a
  barricade lasts ~5 hits. Re-board by holding your hand out again — same gesture,
  same 2s hold. Creatures come through windows/openings, or a ceiling hole bursts in
  AR (announced first — "Something is coming through the ceiling") if a room has no
  openings (run file §9 R2). Hunkering down buys time; it does not win — R3 locks the
  house and the boss comes to you.

### 4.2 Prep Phase (before R1)
- Doors closed. Players draft rooms (M-40 Tribute Doors), find tribute offerings, lay
  the first thread. One drafted room becomes the centre room (tribute door). No genre,
  no traitor, no death, no monster in Prep. Prep ends when the final room is opened or
  the Haunt Roll fires (Omen count) (run file §1).
- Spawn mix in Prep is heavily basic: 80% Basic / 10% Mythology / 10% Religious
  (DRAFT per the template, run file §9 Prep).
- **Prep delivery target (PROPOSED):** players should find and stage (not yet deliver)
  at least 3 offerings in Prep — the 3 Starting Hall spawns (§1.2). Deliveries begin
  in R1. Reasoning: Prep has no monster, so delivering in Prep would be free progress;
  staging teaches carry + hold-tap without pressure and keeps the race in the rounds.
  The Director's Prep beat: "Something is breathing behind the centre door." (No
  monster yet — dread only. Run file §12 beat 1.)

### 4.3 Round 1 — LEARN (solo-survivable)
- **Enemies:** 10 labyrinth calves at 5 players (2 per player; 5 solo) — DRAFT name,
  young bulls, small Minotaurs. Health 20, damage 10, speed slow (×10 rule). 1–2 hits
  to stop them (run file §9 R1).
- **What R1 teaches (by DOING, or the haunt is NOT ready):** calves charge in straight
  lines, slow to turn — sidestep behind a door/corner anchor → calf overshoots,
  stumbles, stunned 2s. A blocked path appears; a player uses Ganesh (D11) or the
  thread to clear it. The game shows "Sidestep works" / "Ganesh clears the path" in AR
  when it happens (run file §8 weakness). All three teaching elements are present:
  the thread clue, the calf, Ganesh (template §3.2 — at least one must be present).
- **Deliveries in R1 (PROPOSED pacing): 2 of 10.** First tribute deliveries happen
  here under no real pressure: deliver 1–2 tributes, learn the hold-tap + witness rule,
  learn that delivery vibrates the floor (run file §9 R1). **Recommendation: exactly 2
  is the target, not a cap** — a fast party may deliver a 3rd in R1, but the R2 wave
  pressure is designed around ~8 remaining, and the R3 fell windows around 1–3
  remaining (see §4.4). The Director should not force a cap; the pacing below is the
  design target.
- **Thread in R1:** Ariadne Thread spawns at a corner anchor in R1 (same spawn as H0-1).
  First thread-lay teaches the route; laying the SAME path twice later triggers
  Labyrinth Memory (§2.4).
- **Director beat:** R1 first charge is telegraphed by Heavy Steps (M-31 family) —
  footsteps audible at ~10m in spatial audio — then the sidestep lesson lands
  (run file §12 beat 2).
- **Solo (5 calves):** survivable by being slow and careful; the Director is the
  delivery witness (DRAFT, run file §9 R1).

### 4.4 Round 2 — WAVES / PRESSURE (teamwork)
- **Enemies:** 30 labyrinth creatures in 3 waves of 10 (6 per player at 5 players; 15
  solo, waves of 10 + 5, DRAFT). Health 20, damage 10, speed normal. Rushing the rooms,
  zombie style (run file §9 R2).
- **The Minotaur in R2 (DRAFT, run file §9 R2):** he makes **ONE charge pass per wave**
  (3 total). He enters at a door node, charges one straight line across a room, and
  leaves. He **cannot be felled in R2** — stuns only buy 2s. This is the roamer rule:
  R2 is NOT 30 Minotaurs; it is one Minotaur returning faster + supporting creatures
  in waves (mapping file §1 H0 shared rules). **PROPOSED: R2 stuns do NOT accumulate
  toward a fell** — falling only exists in R3. Reasoning: if R2 stun damage banked
  toward a fell, a party could pre-damage him into R3 and skip the R3 teamwork loop;
  the fell is an R3 mechanic. User to lock (OPEN QUESTIONS OQ-L07-18; resolves run
  file OQ-14).
- **Deliveries in R2 (PROPOSED pacing): 5–7 of 10.** The remaining tributes must be
  delivered while waves run — the bulk of the race. Each delivery vibrates the floor
  (~5m, DRAFT) and can pull a wave to the tribute door. Teammates use lures (D116,
  D177) to pull waves away from the delivery (run file §9 R2). Labyrinth Memory bites
  here: players who re-use their R1 thread path find the Minotaur waiting at its end;
  re-lay a new path or cut the old thread.
- **Reshuffle Door Token:** may be used in R2 (not in R3). The house locks in R3
  (run file §4 M-40; boss file §0.2).
- **Director beat:** R2 wave 2 — the Minotaur's first charge pass, announced ("The
  floor shakes. He is coming through.") before he enters, so players can move, not be
  ambushed unfairly (run file §12 beat 3).
- **Delivery pacing check (PROPOSED arithmetic):** R1 2 + R2 5–7 leaves 1–3 tributes
  for R3. Each R3 fell buys ONE delivery (§1.5), so 1–3 remaining tributes need 1–3
  fells. A party that enters R3 with 4+ tributes remaining needs 4+ fells — possible
  but punishing, which is the intended pressure for dawdling in R2. A party that
  enters R3 with 0 remaining only needs the thread laid — one fell window (or a
  thread-lay during a 2s sidestep stun, if they dare). This is the race's difficulty
  curve, and it is why the R2 delivery target matters.

### 4.5 Round 3 — BOSS / TEAMWORK (one big guy)
- **Boss:** the Minotaur. Health 200 (solo 100), damage 20, speed fast in a straight
  line, slow to turn — all LOCKED/×10 (numbers file §4.5; run file §9 R3 uses 20,
  rejecting the template's 25 as NOT ×10).
- **Supporting monsters:** 1 labyrinth creature per player (DRAFT scaling), Health 20,
  damage 10 — they rush players while the boss charges (run file §9 R3).
- **Boss phases (PROPOSED, from boss file H0, adapted to the delivery win):**
  - **Phase 1 — The charge.** He charges in a straight line down a hallway/node line,
    fast, loud, cannot turn fast. Dread Field (M-01) + Heavy Steps (M-31) give the
    tell: you hear the charge before you see the horns. Hunter Memory (M-23) — he
    checks the node type you hid in last time first. One charge, then he recovers at
    the end of the line (boss file H0 Phase 1).
  - **Phase 2 — Chained charges.** He chains up to 2 charges in a row (DRAFT) with a
    shorter recovery between them. Watcher's Tier (M-10) — if he watches a player
    silently for 10s he gains a tier: faster charge, larger Dread Field. The
    counterplay is the same as R1, only the timing is tighter: the thread must already
    be laid, the bait must already be in position (boss file H0 Phase 2).
  - **Phase 3 — The narrowing (finisher window).** After the second chained charge he
    is stunned by his own impact if he hits a wall/barricade node — that is the
    finisher window (boss file H0 Phase 3). In THIS haunt the finisher window is the
    delivery window: the 10s down (§1.5) is when the tribute is delivered or the
    thread is laid.
- **Teamwork roles (all simultaneous — boss file §0.3 teamwork rule; adapted):**
  | Role | Player does | Channel / cost |
  |---|---|---|
  | Bait | Stands in the charge lane, sidesteps at the last moment | No channel — body action; sidestep too early and he turns, too late and he hits (20 damage LOCKED) |
  | Striker | Strikes while he is stunned / recovering — katana 20, gun 20, dagger 10 (LOCKED bases); damage toward the 50-in-5s fell threshold | Per weapon gesture; crit on weak point ×2 (DRAFT) |
  | Carrier | Carries the tribute to the tribute door and delivers inside the 10s fell window | 3s hold-tap PROPOSED (§1.3); witness at the same node |
  | Thread-layer | Lays Ariadne's thread to the exit door (tap trail at anchors) | 3s per anchor PROPOSED; 5s hold-tap at the exit door (boss file H0 DRAFT) |
  | Watcher | Holds off supporting monsters / decoys him with a thrown item at a far node | Universal THROW — any item, even spent, 2s stun (USER-LOCKED) |
  If a role drops (channel interrupted, player downed), the attempt pauses or resets —
  it never auto-completes (boss file §0.3).
- **Dread Curve (M-33):** after each chase, a forced Relax beat. Grace window 10s
  (DRAFT, run file §9 R3) where quiet noises do not re-trigger Chase. Loud noises
  still break grace.
- **Solo R3:** boss Health 100 (DRAFT, per the template), still hard, 1 supporting
  creature. Possible but hard — the game must say so before the haunt starts (boss
  file §0.1). If a haunt is impossible solo it is not a solo haunt — this one is
  possible solo, hard (run file §9 R3).
- **Shop in R3:** NOT available mid-R3. Merchant access during a round is a class
  ability only (Corporate Capitalist BAAL-lance Worshiper; Hacker/Computer Scientist
  can hack the merchant during a round — takes time, leaves them open/vulnerable,
  gets a discount of 1% per second up to 30%, USER-LOCKED — run file §9 R3).

### 4.6 Anchor placement (Step 1 + Step 6, fleshed)
- **Zones:** Starting Hall + 3 play rooms, one of the 3 rooms is the TV room (TV-room
  rule, user-locked 2026-11-09; confirmed 2026-11-10 as TV in one of the 3 rooms OR
  the Starting Hall — `decisions-20261110-user-locks.md` §C3). Total zones = 4.
  Minimum 5 anchors across the house (door, window, mirror, vent, corner, distributed
  across rooms). Doors are choke points between rooms — the Minotaur moving room-to-
  room must pass a door node, so players can hear it / block it / trap it (run file §1).
- **The tribute door (centre room):** the CENTRE room (one of the 3 play rooms) holds
  the Minotaur's door anchor: the tribute door. It is a real door in the real house,
  chosen in Prep by Door Draft (M-40). It is NOT invented — if the house has no
  suitable centre door, the Director offers a smaller haunt, never an invented room
  (run file §1).
- **PROPOSED — which room is the centre room:** drafted in Prep via M-40 (the run
  file's DRAFT, §4 M-40 + OQ-03). The players draft rooms; one drafted room becomes
  the centre room. **PROPOSED tie-break:** if two drafted rooms could both be the
  centre room, the Director picks the one with the most anchors (more anchors = more
  tribute-door approaches = fairer deliveries). The TV room is NOT eligible to be the
  centre room — see §4.7 for why. User to lock (OPEN QUESTIONS OQ-L07-19; resolves
  run file OQ-03).
- **The exit door (PROPOSED):** the **Starting Hall door** is the exit door anchor —
  the way out of the labyrinth, where Theseus walks out. Reasoning: the Starting Hall
  is the breather/safe base between rounds, so the exit is the place players already
  know best; the thread route then runs from the tribute door (centre room) back
  through the maze to the hall, which is the myth's shape (into the labyrinth, out
  again). The exit door must be a DIFFERENT door from the tribute door — if the
  tribute door and the exit door were the same anchor, the thread-lay and the final
  delivery would collapse into one action at one node and M-23's route memory would
  have no route to remember. User to lock (OPEN QUESTIONS OQ-L07-20).
- **Thread route nodes (PROPOSED):** the thread is laid node-to-node from the tribute
  door to the exit door, passing through at least one anchor in EACH play room
  (minimum 3 intermediate nodes: one per room). Reasoning: a 1-node thread would make
  M-23 meaningless (no route to re-use or vary); a per-room minimum forces the maze
  crossings the haunt is about. The exact nodes are the thread-layer's choice each
  time — that choice IS the M-23 gameplay.
- **Room-fit failure:** if the house fails the room check (fewer than 3 play rooms, or
  no TV room), the Director refuses the full haunt and offers (a) a 1-room Phase 1
  test only, or (b) a smaller haunt in the rooms that do exist, with the missing rooms
  marked no-go (run file §1).

### 4.7 How the TV room (shop / table / box) is used — and NOT used — in this haunt
- **Layout (USER-LOCKED 2026-11-10):** mystery box LEFT of the shop, shop at the CORNER,
  crafting table RIGHT of the shop in an L-formation — three AR anchors around the TV
  (`item-combining-crafting-20261110.md` §6; `mystery-box-20261110.md` §0;
  `crafting-open-questions-resolved-20261110.md` §C08). The TV room is a play room,
  NOT safe by default; monsters can enter it (run file §1).
- **Shop — between rounds ONLY in this haunt.** Shop window 2–3 minutes between rounds
  (120–180s, ×10 — `tv-app-postgame-20261110.md` §3); host can extend once by 60s
  (DRAFT). 5 slots: necklace 50, blessing water 30, sound 40, rotating weapon 60,
  healing item 20 (LOCKED prices); rotation EACH ROUND, pool ANY weapon, own-religion
  weapon NOT guaranteed (USER-LOCKED, decisions log §A13). The shop is where a player
  fills an empty slot after combining consumed their weapon — the table's user-locked
  purpose (§C08). In this haunt the shop matters most after R1 (first earnings: 70
  banked co-op after R1 + Prep — enough for a healing item + blessing water at 50, or
  a necklace at 50, but not a weapon at 60 — numbers file §1.3) and after R2 (170
  banked — weapon + sound + healing at 120, with 50 left).
- **Shop during a round — class ability only.** BAAL-lance gets merchant access during
  a round at full price; Hacker/Computer Scientist can hack the merchant during a
  round (takes time, leaves them open/vulnerable, 1% per second up to 30% discount,
  USER-LOCKED). Nobody else shops mid-round in this haunt — the race does not pause
  for shopping (run file §9 R3).
- **Mystery box — between rounds ONLY in this haunt (PROPOSED).** Cost **40 coins
  PROPOSED** (`mystery-box-20261110.md` §1 — 0.5 co-op rounds; a random unseen item
  vs the shop weapon's known 60). Pool: ALL weapons EXCEPT Level 3 belief weapons
  and the Block Glock, plus useful items except light/spent (PROPOSED); no duplicate
  weapons; swap (old weapon taken by the box) or fill if the slot is empty; flat 40
  with NO 3× off-class rule (PROPOSED). Hold 3s to open (PROPOSED, pickup class).
  **Why between rounds only here:** the box's access rule is OPEN (OQ-MB-02 — does
  the box follow the shop's access rules?). **PROPOSED for this haunt: the box follows
  the shop window** (between rounds, 2–3 min) — reasoning: the box is a gamble on a
  weapon, and a mid-round gamble that swaps away the weapon a player needs for the
  next fell would sabotage the R3 delivery loop; the gamble belongs in the breather,
  where losing a weapon can be fixed at the shop next to it. The box STAYS FIXED on
  the left of the shop (`mystery-box-20261110.md` §7) — no second box in this haunt
  (the §7 haunt-file second-box variant is PROPOSED, not locked, and is NOT used
  here — the tribute door is already the haunt's second fixture, and a second box
  would split the party's attention between two gambles). User to lock the
  between-rounds-only box rule (OPEN QUESTIONS OQ-L07-21).
- **Crafting table — usable in ANY phase (USER-LOCKED, OQ-C23), but the risk is the
  throttle.** Table channels LOCKED 2026-11-10: shake 2s, pick up 1s, hold together
  10s, dust 3s (total 19s); bag-open 3s LOCKED first; use-speed shortens the table
  channels (only bag-open and revive are exempt); interrupt = move away or take a hit
  (`crafting-open-questions-resolved-20261110.md` §C22/C23). **How that plays in this
  haunt (PROPOSED guidance, not a phase ban — a ban would contradict the lock):**
  - **Prep / Explore:** the safe window — combine before the Haunt Roll, no pressure.
  - **R1:** usable, and the most urgent window — a player whose sect weapon never
    spawned can combine a gap-filler here (the user-locked purpose of combining).
    The 19s channel + interrupt rule is the throttle; R1 calves are slow, so a
    covered table use is feasible.
  - **R2:** usable but self-limiting — waves of 10 + a Minotaur charge pass per wave
    make a 19s uninterrupted channel a team effort (someone must hold the room).
  - **R3:** usable in law, nearly unusable in practice — the house locks, the boss
    comes to your room, and a 19s channel inside a 10s fell window does not fit.
    A player combining in R3 is choosing to miss a delivery window. That is the
    player's call, not a rule.
  - **Table access vs shop access (OPEN FLAG, §C08):** whether table access follows
    the shop's access rules (BAAL-lance/Hacker) is flagged, not resolved — the same
    flag applies to the box (OQ-MB-02). Carried to OPEN QUESTIONS (OQ-L07-22).
- **PROPOSED — the TV room is NOT the centre room.** The tribute door must be in a
  NON-TV play room. Reasoning: the TV room is the between-rounds hub (reel + shop +
  table + box). Putting the win objective (the tribute door) in the hub would collapse
  the breather into the objective — players would deliver tributes where they shop,
  the Director's "no attack during breather" contract would collide with the
  delivery vibration pings pulling the Minotaur to the shop, and the L-formation
  anchors would compete with the tribute door anchor for the same floor space. The
  tribute door belongs in a maze room; the TV room belongs to the party. User to lock
  (OPEN QUESTIONS OQ-L07-19, same question as the centre-room pick).
- **TV as Director hub during the haunt:** the TV is the Director hub, shop shelf, and
  playback reel between rounds (run file §1). During R3 the Director calls each fell
  window on the TV ("He is down. Deliver NOW.") with a countdown (run file §12 beat 4).
  The scream reel plays on the TV between rounds (front camera records at peak volume,
  opt-in at lobby, opt-out = blurred/audio only — run file §12 M-39). The TV does NOT
  show the mystery-box cycle (phone only — `mystery-box-20261110.md` §6).
- **What the TV room is NOT in this haunt:** not a safe room (monsters can enter it —
  run file §1); not the tribute door's room (PROPOSED, above); not a second-box site
  (PROPOSED, above); not a crafting-table alternative site (the table is next to the
  shop, LOCKED — there is one table, in the TV room).

---

## §5. Counters for this haunt (cite D/E-numbers)

Uses are pre-affinity base uses. **Uses rule (LOCKED):** normal uses = 3, +1 per affinity
level (L0 3, L1 4, L2 5, L3 6) — `decisions-20261110-user-locks.md` §C6. Uses ≠ durability:
buff-table uses are uses; weapons-master 10/20/30 swings/throws are durability
(task brief; `crafting-open-questions-resolved-20261110.md` uses-vs-durability lock).
Damage tiers follow weapon level: L1 Basic 100% / L2 Mythology 130% / L3 Belief 150%
(180% on religious match) — USER-LOCKED (`decisions-20261110-user-locks.md` §I).
Affinity L1 +10% LOCKED; L2 +20% / L3 +30% LOCKED 2026-11-10
(`numbers-economy-fleshed-20261110.md` §5.2). Tier first, then affinity, multiplicative,
exact (USER-LOCKED, same file §4.4).

### 5.1 HAUNT-SPECIFIC core (inherited from H0-1 — same monster, §3 PROPOSED rule)
| D/E# | Item | Use in this haunt | Uses (pre-affinity) |
|---|---|---|---|
| D11 | Ganesh Statue | Clears a labyrinth block / charge path free (1 use per haunt). The signature counter — a Hindu player already knows Ganesh removes obstacles, so they already know Ganesh clears a labyrinth. Rounds R1–R3. | 1 per haunt |
| — | Ariadne Thread (no D-number) | Lays the exit path to the door; the thread IS half the win path (with the 10 tributes). Spawns at a corner anchor in R1. NOT a D-item. Rounds R1–R3. | DRAFT (see §1.4) |
| D61 | Mezuzah | Marks a doorpost — the Minotaur cannot charge through a marked door (1 use, DRAFT). At the tribute door, marks the delivery as blessed — a false offering laid at a marked door is revealed before it wakes him (DRAFT). Rounds R1–R3. | 2 |
| D01 | Crucifix | Does NOT banish the Minotaur (he is not a demon) — stuns him 2s on a hit, same as a sidestep. Rounds R1–R3. | 2 |
| D02 | Holy Water | Same as D01: stuns him 2s on a hit, does NOT banish him. Rounds R1–R3. | 2 |
| D23 | Zamzam Water | Same as D02 (reskin): stuns the Minotaur 2s on a hit, does NOT banish him. Rounds R1–R3. | 2 |
| D04 | Rosary | Necklace — occupies one equipment slot (necklace is just an equipment slot, USER-LOCKED): +20 max Sanity, first scare −50% sanity damage. Not a banish. Rounds R1–R3. | 3 (decades) |

### 5.2 GENRE-MATCH (from the run file §10, carried)
| D/E# | Item | Use in this haunt | Uses |
|---|---|---|---|
| D15 | Trishul of Shiva | Three-pronged strike — pin the Minotaur to one anchor for 3s (DRAFT) and deal 20 damage (DRAFT). Holds him for a delivery window. Rounds R1–R3. | 2 |
| D13 | Arrow of Rama | Projectile — golden arrow. Damage toward the 50-in-5s fell threshold. Rounds R1–R3. **CONFLICT — see §5.4.** | 3 |
| D31 | Kara Bracelet | Steel-circle protection at a door (H8-01 part). Hold the door while a teammate delivers. Rounds R1–R3. | 2 |
| D32 | Kirpan | Binding-cut (H8-02 part): cuts a binding / snare on a teammate. General counter only — no snare mechanic is in this haunt, so this is a fallback, not a signature. Rounds R1–R3. | 2 |
| D190 | Community Center Key | Tool: unlock one locked door or blocked path free, no key or ritual needed. Clears a labyrinth block. Rounds R1–R3. | 2 |
| D50 | Fog Machine Puff | Release stage fog in one room: thick AR fog hides everyone inside from the monster for 20s, and hides the monster from them too. Counters sight-hunting. Rounds R1–R3. | 2 |
| D76 | Incense Stick | Burn the incense: fill the room with smoke that hides all players inside from sight-hunting monsters for 20s. Rounds R1–R3. | 2 |
| D94 | Bone Dice | Reveal: cast the bones — they point to the monster's current node in AR. Rounds R2–R3. **CONFLICT — see §5.4** (10s/20s doubles, USER-LOCKED 2026-11-10 §3E, vs run file's 8s). | 2 |
| D107 | Airline Route Chart | Reveal: the chart shows the monster's true route — predict the next node it will move to. Rounds R2–R3. | 2 |
| D116 | Goat Horn | Lure: blow the horn — a loud call pulls the monster to your node, away from your teammates (and away from the tribute door). Rounds R2–R3. | 2 |
| D177 | Rally Air Horn | Lure (Decoy): blast the horn at a far anchor — the monster investigates the horn's node, not you; whole-house noise. Rounds R2–R3. | 2 |
| D196 | PR Plate | Weapon: throw the plate — 15 damage and the monster staggers 3s, but it is loud (whole-house noise). Damage toward the fell threshold. Rounds R1–R3. **Note:** 15 damage is NOT ×10 — it is the buff-table reading as written; the ×10 re-base of this item is an open lock elsewhere, not decided here. | 2 |
| E07 | Zeus Lightning Token | Thrown bolt stuns monster 6s, silences noise sense (rated v2). Greek-pantheon counter for a Greek monster — the sky god's bolt stops the bull. Generic pantheon pool, 1–3 uses. Rounds R2–R3. **Note:** the 6s stun conflicts with the weapons-master re-base (10s) and the buff-table reading (2s) — see §5.4. | 1–3 (pantheon pool) |
| E08 | Athena Owl | CANDIDATE ONLY — effect NOT verified in the files read (run file §10). NOT listed as a counter. See OPEN QUESTIONS OQ-L07-23 (run file OQ-10). | — |

### 5.3 Monster / Leviathan thin-genre additions (D283–D286, DRAFT file)
These four items were drafted to bring Monster/Leviathan from 6 to 10 touching items
(`thin-genre-new-items-20261110.md` §4; `decisions-20261110-user-locks.md` §F). The file
is DRAFT, not folded into any master — so every row below is DRAFT, and none of these
items is a LOCKED counter in this haunt. They are the natural additions because this
haunt IS the Monster/Leviathan Minotaur haunt:
| D# | Item | Use in this haunt (PROPOSED) | Uses / Tier |
|---|---|---|---|
| D283 | Harpoon | Weapon: throw the harpoon — 30 damage. A thrown weapon toward the 50-in-5s fell threshold (2 harpoons = 60, clears it). The sea-monster fiction (Moby Dick) does not fit a bull — **PROPOSED reading: the harpoon is a thrown spear here**, and the "strike at the BASE of a tentacle" rule has no target in this haunt. If the user wants fiction-fit, the harpoon stays a generic thrown weapon in this haunt, not a signature. | 2 / L1 Basic 100% |
| D284 | Thor's Ox-Head Bait | Lure: hang the bait at your anchor; the Leviathan comes to your node for one phase. **PROPOSED for this haunt: the bait pulls the Minotaur to the bait node** — the Bait role's tool (§4.5). Thor fishing for the World Serpent with an ox head is the most famous sea-monster story in Norse myth; an ox head for a bull is the joke that writes itself, and it is the right lure for a bull. | 3 / L2 Mythology 130% |
| D285 | Jonah's Prayer | Survive: if the Leviathan grabs or swallows you, you are spat out unharmed once. **PROPOSED for this haunt: the prayer saves a player the Minotaur's charge pins/grabs** — one deliverance per haunt, no damage, no drag. The Minotaur does not swallow, so the "spat out" fiction is adapted to "thrown clear" — the deliverance, not the swallowing, is the mechanic. | 1 per haunt / L3 Belief 150% (180% on match) |
| D286 | Athena's Shuttle | Unweave: cut one anchor-web free, or unweave one trap off a teammate. **WEAK FIT in this haunt (PROPOSED):** the Minotaur webs nothing and sets no anchor-webs, so the shuttle has no target here unless the Director's node-denial (his signature move — a node becomes unusable until cleared) counts as a "web" to cut. **PROPOSED: the shuttle CAN clear one node-denial** (webbed/blocked node) — that gives it a job in this haunt without inventing a web mechanic. If the user rejects that reading, D286 is NOT a counter here. | 3 / L2 Mythology 130% |

### 5.4 File conflicts carried, not resolved
- **D13 Arrow of Rama (§3E, `decisions-20261110-user-locks.md` §M FLAG 3):** weapons
  master says 20 damage / 10s return / pin; buff table says 25 damage / 5s reload /
  unlimited ammo. The run file uses the buff-table reading (25 damage, 5s). The
  crafting spec's §3 tables use the weapons-master reading ("the weapons master is
  the weapon file"). **Recommendation: use the weapons-master reading (20 damage,
  10s return, pin) in this haunt** — it is ×10-compliant (20) and follows the
  crafting spec's stated convention. At 20 damage, 3 arrows in 5s (60) still clear
  the fell threshold, so the haunt math survives the change. User to lock the §3E row
  (OPEN QUESTIONS OQ-L07-24).
- **D94 Bone Dice (§3E):** buff table says point to the node 8s; the mapping file's
  H0-1 row (USER-LOCKED 2026-11-10 §3E) says 10s, doubles 20s. Use the mapping-file
  reading (10s / doubles 20s) — it is the locked one.
- **E07 Zeus Lightning Token stun:** rated v2 says 6s; buff table says 2s; weapons-
  master re-base says 10s (DRAFT). The run file lists 6s (rated v2). **Recommendation:
  keep 6s as the DRAFT reading for this haunt** (it is the rated-v2 line the run file
  cites) and flag the three-way conflict for the §3E lock (OPEN QUESTIONS OQ-L07-24).
- **D196 PR Plate 15 damage:** NOT ×10 as written. Flagged, not re-based here — the
  re-base belongs to the weapons-master/buff-table reconciliation, not to this haunt.

### 5.5 Combos that matter in this haunt (Reading A, LOCKED)
Combo multipliers are FINAL, not multiplicative: same-sect religious 200%, other-sect
170%, myth/crime 150% (USER-LOCKED 2026-11-10, `decisions-20261110-user-locks.md` §N).
- **D12 Blade of Kali + D15 Trishul of Shiva → Kali's Trident (200% same-sect):** the
  worked example in the crafting spec — the blade cuts ghosts others cannot cut; after
  the combo it does triple damage via its special effect (destroy a weak spirit
  outright), NOT via a 300% multiplier (Reading A, §N). In this haunt it is the
  Hindu player's fell weapon: base 20 → tiered L3 30 → combo 200% = 60 in one hit,
  clearing the 50-in-5s threshold alone (PROPOSED arithmetic on LOCKED multipliers).
  L3-gated: the player must reach L3 to unlock their class's weapon-combo recipes
  (crafting spec §9; gates Level 5/10 LOCKED, numbers file §3.3).
- **Myth/crime combos at 150% (LOCKED, §N / §M):** a combined myth weapon ties an
  uncombined religious weapon (150%) — the balance point. In this haunt that matters
  for the thin-genre myth items (D284, D286 at L2 130% → combined 150%).
- **Basic combos at +10 damage PROPOSED** (one ×10 step, with a drawback — e.g. the
  nailed bat, 1 use, gets stuck, pull-out 10s LOCKED per crafting §10). A nailed bat
  in this haunt is a 30-damage (20 + 10) one-use fell contributor that gets stuck in
  the Minotaur — the bearer must pull it out (10s) or abandon it.
- **Salt (M-01 material combo):** SALT (COM-08) + a weapon → purifying aspect.
  D294 Spicy Pocket Sand contains salt — whether the powder triggers the M-01 salt
  rule is undecided (crafting resolution §C20 open flag). In this haunt, a salted
  weapon against the Minotaur is a PROPOSED material combo only; it does not change
  the tribute win. Flagged (OPEN QUESTIONS OQ-L07-25).

### 5.6 Multi-use formula on the signature items (carried from run file §11)
Formula: primary use + contextual uses + state changes + universal throw (2s stun, even
spent) + universal pawn + hidden slot in worn clothing. A combo is item × context, not
item-item crafting (run file §11; multi-use spec).
- **D11 Ganesh Statue:** primary — clear one labyrinth block / charge path free (1 use
  per haunt). Contextual — at a blocked DOOR anchor, clears it; at a webbed/tentacled
  node, clears the denial. State change — spent (0 uses) but still throwable/pawnable.
  Throw — 2s stun even spent. Pawn — LOCKED formula: 50% of shop price rounded down
  to nearest 10; spent 10 flat; gold +10 (numbers file §2.4). Hidden slot — small
  statue fits in a glove/sleeve pocket, hidden from other players' inventory view,
  protected vs verified steal mechanics.
- **Ariadne Thread:** primary — lay the exit path node to node. Contextual — trip line
  across a door anchor (ping when he crosses, DRAFT); guide line tied to a downed
  teammate back to the Starting Hall (DRAFT). State change — frays after 3 crossings
  (DRAFT); frayed-vs-memory question at OQ-L07-05. Throw — 2s stun (PROPOSED, §1.4).
  Pawn — pawnable; value DRAFT (generic items have no shop price yet — prices
  deferred for non-shop items). Hidden slot — coils in a sleeve/glove.
- **D61 Mezuzah:** primary — mark a doorpost, the Minotaur cannot charge through a
  marked door (1 use, DRAFT). Contextual — at the tribute door, a false offering is
  revealed before it wakes him (DRAFT, §1.2). State change — after the Minotaur tests
  the marked door once, the mark is spent (DRAFT). Throw — 2s stun even spent. Pawn —
  LOCKED formula. Hidden slot — flat case fits in a pocket/sleeve.

---

## §6. Director events (Two Brains — Director chooses WHEN, Hunter chooses WHERE)
- **M-22 Two Brains:** the Director watches stress/pacing and chooses WHEN a scare
  fires; the Hunter (Minotaur AI) watches noise/vibration and chooses WHERE. The
  Director never moves the monster directly; the Hunter never chooses the scare timing
  (run file §12).
- **M-33 Dread Curve:** after a chase, force a Relax beat. Grace window 10s (DRAFT)
  where quiet noises do not re-trigger Chase. Loud noises still break grace.
- **M-50 House Events:** random house events fire more often at Max tier, even when
  the Minotaur is far away — the house itself feels alive (walls groan, torches gutter
  in AR, a distant roar). No real fog, no infrasound, no strobe, no live GPS, no
  secret recording (run file §12).
- **M-39 Scream Reel:** front camera records at peak volume (scream meter, opt-in at
  lobby, opt-out = blurred / audio only). Playback on TV between rounds. The scream
  meter flips from safe to attracting the monster after the pre-haunt fade (run file §12).
- **Pre-haunt (locked ambient layer, referenced not re-specced):** Mom Inc cheesy
  jumpscares T-01 to T-12 (each teaches a mechanic), then the 10-step fade S-01 to S-10
  (Mom's laugh stops, colours desaturate, stingers stop, whispers replace Mom, scream
  meter flips from safe to attracting the monster), then a quiet genre reveal. Kid tier
  stays Mom only, never shifts to the Waller handler (run file §12).
- **Director event beats (DRAFT timing, to lock at playtest — run file §12):**
  1. Prep: "Something is breathing behind the centre door." (No monster yet — dread only.)
  2. R1 first charge: the calf's charge is telegraphed by Heavy Steps (M-31 family) —
     footsteps audible at ~10m in spatial audio — then the sidestep lesson lands.
  3. R2 wave 2: the Minotaur's first charge pass — announced ("The floor shakes. He is
     coming through.") before he enters, so players can move, not be ambushed unfairly.
  4. R3: on each fell (50 damage in 5s), the Director calls the 10s delivery window on
     the TV ("He is down. Deliver NOW.") and counts it down.
  5. False-offering reveal (if OQ-L07-02 locks false offerings in): the Director shows
     the false offering glowing wrong in AR only AFTER it is laid — the scare is the
     reveal, not a pre-warning.
- **Visual style (locked context):** film grain/filter, realistic not perfectly HD,
  monster shown as late as possible (Sinister, Outlast, Content Warning). Late reveal
  all the way through R3: sound → shadow in haze → silhouette → partial in grain →
  full reveal 2–3s at peak (boss file §0.2). The Minotaur's full form is shown as late
  as possible, even in R3 — the charge is heard (Heavy Steps) before the horns are seen.

---

## §7. Solo version
- Solo CAN reach Genre 7 Monster/Leviathan (change Slot 2 by 1, cycle G mod 11). The
  archetype/game it lands on will usually differ from A8/Scavenger Hunt (run file §3).
- Solo run of THIS haunt (when the math lands here): R1 5 calves, R2 15 creatures in
  waves of 10 + 5, R3 boss Health 100 (DRAFT, per the template), 1 supporting creature.
  The Director is the delivery witness. 10 tributes, same win. Hard, not impossible —
  the game must say so before the haunt starts (run file §13; boss file §0.1).
- Solo pacing problem, flagged (PROPOSED): a solo player is bearer AND witness — with
  the Director as witness (§1.3), the witness rule is satisfied by the Director, but
  the solo player must still carry all 10 offerings alone through R2 waves of 10 + 5
  while also being the Bait, Striker, Carrier, and Thread-layer in R3. The R3 solo
  loop (fell him → deliver in the 10s window → fell him again) is the hard part, and
  the 10s window is what makes it possible at all — with a 2s generic stun it would
  be impossible solo, which is a second reason the 10s fell window (§1.5) is proposed.
  If a future solo run lands on Genre 7 with a different archetype/game, it is a
  different haunt, not this one — the recipe produces one haunt per (genre, archetype,
  game) triple (run file §13).
- Solo economy (PROPOSED, numbers file §1.1): solo pays 130/round, 390/haunt — the solo
  premium compensates for R3 being hard alone; the solo premium stays OPEN (numbers
  file O-23, not part of the 2026-11-10 lock). A solo player delivering all 10
  tributes at 10 coins each (PROPOSED, §1.6) banks 100 from deliveries alone.

---

## §8. What this file did NOT do (scope guard)
- No Phase 2 code, no repo changes, no master-file edits. This file is new only.
- No new D-numbers assigned. Ariadne Thread stays no-D-number; the 10 tribute offerings
  are AR overlays on scanned real objects, not items, so they take no D-numbers unless
  the user says otherwise (run file §14).
- No locked values invented: every number not sourced from a user lock is marked DRAFT
  or PROPOSED with its source and reasoning.
- No physical items, cards, kits, or purchases invented. Real house objects are scanned
  anchor types; only their AR overlay moves.
- No prayer texts. No downloads. No invented URLs or prices. AI horror assets stay
  PARKED — the Minotaur model comes from the 504 Tripo prompts canonical set / free-model
  variations when that lane runs; nothing is generated, bought, or bundled here.
- The Betrayal catalogue text was not read (run file OQ-01 / OQ-L07-12) — Betrayal #50
  is cited from the pipeline file's A8 list only.

---

## OPEN QUESTIONS

- **OQ-L07-01 — Tribute count: 10 or 14?** The myth's tribute is 7 youths + 7 maidens
  = 14 (mythology file T10); the ×10 rule says 10. Recommendation in §1.2: keep 10,
  myth number survives as fiction. User to confirm (resolves run file OQ-08).
- **OQ-L07-02 — False offerings: in, and how many?** Recommendation in §1.2: IN, 2 of
  10 false, wrong delivery wakes the Minotaur, D61-marked door reveals a false offering
  before it wakes him, a discarded false offering does not count toward the 10. User
  to lock (resolves run file OQ-06).
- **OQ-L07-03 — Tribute delivery channel: 3s?** The 3s delivery hold-tap shares a
  number with the 3s bag-open channel but is a different action (run file OQ-13).
  Proposed 3s (Anchor Snare class). Is it shortened by use-speed effects, or exempt
  like bag-open and revive? Recommendation: use-speed applies (only bag-open and
  revive are exempt — numbers file §4.3). User to lock.
- **OQ-L07-04 — Thread-lay channels: 3s per anchor + 5s at the exit door?** Proposed
  in §1.4 (3s per node, 5s hold-tap at the exit door per boss file H0 DRAFT). The run
  file gives no thread-lay channel. User to lock.
- **OQ-L07-05 — Frayed thread vs Labyrinth Memory.** Run file OQ-11: a frayed thread
  (after 3 crossings) counts as unused for M-23, so re-laying over a frayed path is
  safe. Recommendation in §1.4: NO — the Minotaur remembers the NODE PATH regardless
  of the thread's state; only a genuinely different route is safe. User to lock.
- **OQ-L07-06 — Universal throw on the thread.** Run file OQ-12: does the universal
  throw (any item, even spent, 2s stun) cover the Ariadne Thread? Recommendation in
  §1.4: yes — the stun is the throw, not the item. If excluded, the throw rule needs
  a carve-out. User to lock.
- **OQ-L07-07 — The 10s fell window vs the LOCKED 2s stun.** Proposed in §1.5: in
  this haunt, 50 damage in 5s (LOCKED threshold/window) puts the Minotaur down for
  10s (PROPOSED haunt-specific exception), because a 2s stun cannot cover a 3s
  delivery channel. This is a deliberate exception to a LOCKED generic rule and needs
  the user's explicit lock. Alternative: keep the generic 2s stun and accept that a
  fell buys only a 2s interrupt (which would make the R3 delivery win unplayable).
- **OQ-L07-08 — Delivery pay: 10 or 20 coins?** Proposed in §1.6: 10 coins to EACH
  player per delivery (bearer and witness alike), because 20 per delivery × 10
  deliveries = 200 breaks the LOCKED 260/haunt anchor before any kills. User to lock.
- **OQ-L07-09 — Recipe step count: is 7-step canonical?** Recommendation in §2.2:
  yes — pipeline file (2026-11-09) supersedes the mechanics file (2026-11-08); the
  mechanics file's recipe section should be updated on its next edit, history kept.
  User to lock (resolves run file OQ-02).
- **OQ-L07-10 — Does ×10 cover durations?** Run file OQ-07: the template's boss damage
  25 is NOT ×10 (resolved — 20 LOCKED), but M-23's search budget is 15s and the Golem
  fell window is 5s. Recommendation in §2.4: sourced durations stand as written until
  the user rules durations follow ×10; the 3s sound stun and 3s Freeze are already
  LOCKED ×10 exceptions. User to rule.
- **OQ-L07-11 — M-40 resources in this haunt: Steps only?** Proposed in §2.5: keep
  Steps (1 per new room, backtracking costs) and drop Keys/Sigils here — the race
  already has enough resource pressure. User to lock which resources stay.
- **OQ-L07-12 — Betrayal catalogue not directly read.** Run file OQ-01: the 152-haunt
  catalogue artifact was not openable from this workspace; Betrayal #50 Treasure Hunt
  is cited from the pipeline file's A8 list, H0-1's details from the mapping file.
  Should the recipe require the catalogue text to be read before a run, or is citing
  the mechanics/pipeline files' Betrayal numbers enough?
- **OQ-L07-13 — Solo haunt identity.** Run file OQ-05: when solo lands on Genre 7 +
  a different archetype/game, is that a different haunt (recommendation: yes — one
  haunt per triple), or is "The Tribute Is Due" the solo Genre-7 haunt regardless of
  archetype/game? User to lock.
- **OQ-L07-14 — Non-combat win.** Run file OQ-15: deliver all 10 + lay the thread
  without ever being charged (mirrors H0-1's no-tag win). Is a pacifist/no-charge win
  wanted in this haunt, or does the tribute race require at least one charge survived?
  User to lock.
- **OQ-L07-15 — Two Minotaur haunts, one weakness.** Run file OQ-04: H0-1 and this
  haunt share the monster and the sidestep-the-charge weakness. Recommendation in §3:
  acceptable — the weakness is the monster's movement truth; the distinct skill is
  the tribute race. If the user wants a distinct weakness, the candidate is the
  tribute pressure itself. User to lock.
- **OQ-L07-16 — Counter inheritance rule.** Proposed in §3: counters attach to the
  MONSTER, not the haunt — any haunt with the same monster inherits that monster's
  HAUNT-SPECIFIC counters, plus its own GENRE-MATCH layer. User to lock.
- **OQ-L07-17 — Alternate win: fell him 3 times?** Run file OQ-09. Recommendation in
  §3: NO — it would collapse the difference between the two Minotaur haunts. User to
  lock.
- **OQ-L07-18 — R2 stuns: do they accumulate toward a fell?** Proposed in §4.4: NO —
  falling only exists in R3; R2 stuns buy 2s only. User to lock (resolves run file
  OQ-14, which also asked whether one charge pass per wave is right — proposed yes, 3 total).
- **OQ-L07-19 — Which room is the centre room, and can the TV room be it?**
  Run file OQ-03. Proposed in §4.6/§4.7: drafted in Prep via M-40; tie-break = most
  anchors; the TV room is NOT eligible to be the centre room (it is the between-rounds
  hub — putting the win objective there collapses the breather into the objective).
  User to lock.
- **OQ-L07-20 — Is the exit door the Starting Hall door?** Proposed in §4.6: yes —
  the way out is the hall the players already know best, and the thread route then runs
  centre room → maze → hall. The exit door must differ from the tribute door. User to lock.
- **OQ-L07-21 — Mystery box in this haunt: between rounds only?** Proposed in §4.7:
  the box follows the shop window (between rounds, 2–3 min); no second box in this
  haunt. The box's access rule is OPEN in its own file (OQ-MB-02). User to lock.
- **OQ-L07-22 — Table access vs shop access.** Open flag from crafting §C08, same flag
  as OQ-MB-02: does table access follow the shop's access rules (BAAL-lance merchant
  access during a round; Hacker hack)? The table itself is usable in any phase (LOCKED,
  OQ-C23) — the question is whether the class-gated shop access extends to the table.
  User to lock.
- **OQ-L07-23 — E08 Athena Owl: counter or not?** Run file OQ-10: Athena (craft/wisdom)
  fits the labyrinth thematically, but no effect for E08 was verified in the files read.
  Is it a counter in this haunt (and with what effect), or is it left out? Same question
  in general: do pantheon E-items need a verified buff-table-style effect before they can
  be listed as counters, or is a rated-v2 line enough?
- **OQ-L07-24 — §3E conflicts touching this haunt.** D13 Arrow of Rama (weapons master
  20 dmg/10s return/pin vs buff table 25 dmg/5s reload/unlimited — recommendation:
  weapons-master reading); D94 Bone Dice (mapping-file 10s/doubles 20s LOCKED vs buff
  table 8s — use the locked reading); E07 Zeus Lightning Token stun (rated v2 6s vs
  buff table 2s vs weapons-master re-base 10s DRAFT — recommendation: keep 6s DRAFT).
  D196 PR Plate 15 damage is NOT ×10 as written — re-base belongs to the
  weapons-master/buff-table reconciliation. User to lock each §3E row.
- **OQ-L07-25 — D294 Spicy Pocket Sand salt trigger.** The powder contains salt; salt
  has a material tag + the M-01 rule (salt + weapon → purifying aspect). Whether the
  powder's salt triggers M-01 is undecided (crafting resolution §C20 open flag). User
  to rule.
