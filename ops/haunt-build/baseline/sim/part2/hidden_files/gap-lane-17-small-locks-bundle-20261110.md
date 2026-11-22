# Gap Lane L17 — Small Locks Bundle (DRAFT)

**Date:** 2026-11-10. **Lane:** L17 (small locks bundle), gap-filling wave.
**Status:** DRAFT — nothing in this file is user-locked. Every number below is marked
**LOCKED** (with file + section citation) or **PROPOSED** (with reasoning). No master file
was edited. No prayer texts are written anywhere in this file. No numbers, URLs, or
prices are invented; proposed numbers are derived from the ×10 rule and from analogues
already in the files, and are labelled as proposals for the user to lock.

**Files read in full before writing:**
`class-system-beliefs-professions-haunt-math.md`,
`profession-passives-master-20261109.md`, `catchphrases-master-20261109.md`,
`new-beliefs-master-20261109.md`, `item-buff-table-full-200-20261109.md`,
`item-haunt-mapping-20261110.md`, `decisions-20261110-user-locks.md`.
Also consulted for verification only (items 5–6): `common-items-catalogue-20261109.md`
(COM-26 / COM-27 / COM-50 / COM-84 rows) and `haunts-combat-stats-rules-20261109.md`
(A5 House Events — a room burns).

**Rules honoured:** ×10 rule — base magnitudes are multiples of 10 (damage/healing/
sanity/coins 10/20/30, durations 10s/20s/30s, percentages 10%/20%/30%)
(`profession-passives-master-20261109.md`, Rules locked); affinity/tier true percentages
may produce non-×10 computed results (affinity rounding rule, USER-LOCKED 2026-11-09).
Uses ≠ durability (buff-table uses = base 1–3 +1/level; weapons-master durability =
10/20/30 swings/throws) — decisions log §Y. Uses standard 3 +1/level (L0 3, L1 4, L2 5,
L3 6) — decisions log §C6. Sound stun 3s LOCKED (×10 exception, reason: divisible by 3)
— decisions log §C10. NO animated/CG hands ever; NO move-speed change ever (C-13);
NO physical items (everything AR/digital); reading-only sacred texts never weapons;
satire rule (satirize the institution/stereotype, never punish a player for their real
belief). Shop prices 50/30/40/60/20 LOCKED, off-class 3× single LOCKED, pawn formula
50% rounded down to nearest 10 + spent 10 flat + gold +10 LOCKED — decisions log §R.
Damage tiers C-14 (Basic 100% / Mythology 130% / Religious 150% / 180% on religious
match, tier follows weapon level) — decisions log §I. Combos Reading A (same-sect 200%,
other-sect 170%, myth/crime 150% LOCKED) — decisions log §N.

---

## §1. CEO mechanic — "eats from all other professions"

### What is LOCKED (do not re-open)
- The user's words, verbatim: **"CEO should just eat from all other professions"**
  (`profession-passives-master-20261109.md` §61; decisions log §C13).
- The old salary-list version is **SUPERSEDED** and no longer stands: gain every minute /
  take every third minute from sub-$50k professions, 10/20/30 coins
  (`profession-passives-master-20261109.md` §61 note; decisions log §C13). The sub-$50k
  profession list is closed as moot — it no longer blocks anything.
- **CONCRETE MECHANIC USER-LOCKED 2026-11-11 (user's words, verbatim): "CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money."** This supersedes the Executive Cut proposal below (Option A) and the sim/ceo-steal behaviour (takes ALL money the other living players are holding — that behaviour no longer stands; the sim on the user's PC needs replacing with this line). OPEN DETAILS (proposed, not locked): denomination = 10 coins (the ×10 base unit, smallest coin unit); the steal takes one denomination per minute from EACH other living player; the 20% interest applies per minute to the CEO's own held money, in parallel with the steal. Tier scaling is OPEN — the user's line does not say whether T1/T2/T3 scale the denomination and interest; do not invent it.
- CEO is Profession #61 (`class-system-beliefs-professions-haunt-math.md` Part 2, #61:
  "Delegates everything; talks vision; corner office"). Tiers must scale the SAME
  mechanic T1 → T2 → T3 (`profession-passives-master-20261109.md`, Rules locked).
- The class file's standing note on the old version still applies in spirit: a
  money-taking mechanic "must be telegraphed before the run starts, with an opt-out /
  balance toggle, so a player is not surprised by a teammate taking their coins"
  (`class-system-beliefs-professions-haunt-math.md` Part 2B, Hindu CEO note). Any option
  below needs that telegraph + toggle at the lobby.

### What "eats from" can draw on (grounded inventory — no new systems)
The only coin-generating profession passives in the passives master are:
- #17 Cashier — Exact Change: +10 / +20 / +30 coins on top of every sale to the TV
  merchant (T1/T2/T3).
- #69 Entrepreneur — Hustle: +10 / +20 / +30 coins every time you find an item at an
  anchor.
- #70 Investor — Dividends: +10 / +20 / +30 coins at the start of each round.
- #75 Streamer — Content Creator: +10 / +20 / +30 coins the first time you take Sanity
  damage each round.
- #98 Unemployed — Free Time: +10 / +20 / +30 coins per room searched.
- #65 Banker — Line of Credit: borrows 10 / 20 / 30 coins per round (a loan, not a gain;
  T3 repays on time → +10 coins interest paid to the Banker).
- Discounts, not gains: #11 Retiree T3 (10 coins off every shop purchase), #64
  Accountant — Balanced Books (10 / 20 coins cheaper, one item per round). These are
  price cuts, not coin gains — the CEO cannot "eat" a discount that was never coins.
- Everything else a profession earns is round earnings (co-op 80/round, 260/haunt —
  PROPOSED anchor, decisions log §P/§R), not profession output.

### RECOMMENDATION — Option A (skim the passive coin gains) — SUPERSEDED 2026-11-11 by the user's lock (see above); kept as history
**Option A — SUPERSEDED: "Executive Cut."** Whenever another player in the party gains
coins *from their profession passive* (the six gain passives above — Cashier, Entrepreneur,
Investor, Streamer, Unemployed, and the Banker's T3 +10 interest only), the CEO takes a
cut of that gain and the teammate keeps the rest:
- T1: CEO takes **10%** of the gain (PROPOSED).
- T2: CEO takes **20%** (PROPOSED).
- T3: CEO takes **30%** (PROPOSED).
- Percentages 10%/20%/30% follow the ×10 rule's percentage ladder and match the
  T1/T2/T3 scaling used across the passives master. Computed coin amounts are used
  exact (e.g. 10% of a 10-coin gain = 1 coin; 20% of 30 = 6 coins) — non-×10 results
  from a true percentage, same treatment as the affinity rounding rule.
- The cut applies only to profession-passive coin gains, never to round/haunt earnings
  (80/round), never to shop purchases, never to pawn sales, and never to discounts.
  The teammate is never left with less than they had — the CEO only ever takes a share
  of new passive income.
- **Why this is the concept, not a different one:** the user said the CEO eats from
  *professions*, not from players. The professions' output is exactly these passive
  coin gains; skimming them is eating from the professions. The superseded version
  ate from players by salary band; this version eats from professions by output.
- **Honest limitation (flagged, not hidden):** in a party where no teammate has a
  coin-generating profession passive, the CEO gains nothing all night. That is the
  price of tying the mechanic to professions rather than to players. If the user
  wants the CEO to always earn, Option B is the alternative.

### Option B — flat tithe from every other player (NOT recommended)
At the start of each round, the CEO takes **10 coins** (T1) / **20 coins** (T2) /
**30 coins** (T3) from *each other player in the party*, taken from their coin purse
(PROPOSED numbers — the ×10 coin ladder, same magnitudes as the superseded version,
but the source is now every player, not sub-$50k professions).
- Always fires, in every party composition — no dead nights.
- **Why not recommended:** it eats from *players' round earnings*, not from
  professions — it is the superseded mechanic with the salary filter removed, so it
  re-introduces the griefing the telegraph/opt-out note was written to guard against
  (a solo-adjacent CEO taxing teammates' 80/round). It also taxes players whose
  profession has no coin output at all, which is not "eating from professions."
- If the user picks B, the lobby telegraph + opt-out/balance toggle from the class
  file note becomes mandatory, not advisory.

### Option C — skim the shop instead (NOT recommended)
The CEO takes **10 / 20 / 30 coins** (T1/T2/T3, PROPOSED) from the TV merchant's till
at the start of each round — i.e. the CEO's cut comes from the house, not from any
player or profession.
- **Why not recommended:** it does not eat from any profession at all — it is a
  different concept (a shop tax), and it invents a merchant-till economy that does not
  exist in any file. Recorded only so the user can see it was considered and set aside.

### What the user locks (one pick)
- **Option A (recommended), B, or C** — and, for A, whether the Banker's T3 +10 interest
  counts as a skimmable gain (PROPOSED: yes, it is a passive coin gain; the borrowed
  principal itself is never skimmed).
- Whether the lobby telegraph + opt-out/balance toggle is required for the picked
  option (PROPOSED: required for B; recommended for A as good practice).

---

## §2. Mala D71 — specific assignment

### What is LOCKED (do not re-open)
- D71 Mala Prayer Beads (Buddhist) is **KEPT** and is to be made **SPECIFIC** — its
  specific haunt/archetype assignment is **OPEN (user to name it; do not invent the
  assignment)** (`item-buff-table-full-200-20261109.md` header; decisions log §A9, §G1;
  `item-haunt-mapping-20261110.md` §0.8, §36(a), §37 lock 11).
- Buff-table effect (DRAFT, as written — no numbers changed here): count the beads while
  walking calmly — restore **+10 Sanity per 10s** while walking (stops if you run or are
  chased); also the Buddhist necklace (standardized **+20 max Sanity**, first scare
  **−50%** sanity, C4 §3) (`item-buff-table-full-200-20261109.md`, D71 row).
- Buff-table genre/archetype today: **Any / —** (no genre, no archetype) — the only
  remaining "Any"-with-no-archetype active item (mapping file §0.4). It has **no mapping
  rows** and is not counted as an orphan (mapping file §0.8: 191/192 mapped; D71 is the
  one unmapped).
- D-number canonical: Mala = **D71**, Singing Bowl = **D72** (USER-LOCKED 2026-11-10,
  class file wins; decisions log §A11). D78 is Buddha Statue Token, D79 is Dharma Wheel
  — the old haunt-file "D78/D79" Mala/Singing Bowl numbers were wrong and are corrected,
  not live.

### Candidate evidence (from the mapping file — candidate notes only, NOT mappings)
The haunt files name "Singing Bowl / Mala" (corrected to D72/D71) as candidate notes
under these haunts; the mapping file explicitly does **not** promote any of them to a
HAUNT-SPECIFIC row until the assignment lands (mapping file §0.7 item 4, §37 lock 11):
- **H2 (Zombies) A/B/C:** "calms a hungry ghost, sanity recovery in a boarded room;
  holds a shambler still 5s" (mapping file §H2 candidate notes). Note: the "holds a
  shambler still 5s" clause is **not** in D71's buff-table effect — it belongs to the
  Singing Bowl half of the joint note, not to Mala.
- **H4 (Ghost Curse) 1/2/3:** "counting beads: Sanity recovery, focus — holder spots a
  lie in Stage 2 with +Knowledge" (H4-1 note, DRAFT); "Sanity recovery" (H4-2, H4-3
  notes); H4-1 haunt file effect: **+10 Sanity to all players in the room, 1 use**.
  H4 archetypes: A6 primary (H4-1), A4 primary (H4-2), A5 primary (H4-3).
- **H5-2 (Demon):** "sanity recovery" (candidate note).
- **H7-3 (Monster/Leviathan):** "sanity recovery after a full reveal" (candidate note).
- **H10 (Robots Future) 1/2/3:** "sanity recovery after a static scare" (candidate
  notes, H10-1/2/3).
- **H0-1 / H0-2 / H8 (spawn-pool / mechanics notes):** "Rosary (D04) / Mala / Misbaha"
  in the mechanics §3 "All" necklace row, without individual D-numbers — a necklace-slot
  mention, not a haunt assignment.

### Reasoning from the buff-table effect itself
- D71's effect is **walking-calm sanity recovery** (+10 Sanity per 10s while walking,
  stops if you run or are chased). That pattern — slow movement, no chase, sanity drain
  as the pressure — is the Ghost Curse / A6 Ritual/Banish/Proof pattern (proof phase
  R1 + banish R3, mapping file §0.5 round table), not a swarm-wave or timer pattern.
- The closest sibling item already assigned proves the family fit: **D14 Lotus Mala
  (Hindu)** — counting beads, restore **+20 Sanity** while walking calmly (not running)
  — is GENRE-MATCHed to **Ghost Curse / A6** (mapping file §35 index: D14 → H2-B, H4-1,
  H4-2, H4-3, H5-2, all GENRE-MATCH via Ghost/A6). D21 Misbaha is its reskin with the
  same effect. D71 is the Buddhist member of the same counting-beads family; giving it
  the same genre/archetype as its siblings is consistency, not invention of a new role.
- The H4-1 candidate note is the only one that states a **distinct Mala effect**
  (+10 Sanity to all players in the room, 1 use) rather than a generic "sanity
  recovery" — but that effect is a haunt-file note, not the buff-table effect, so it
  cannot be adopted without the user locking it.

### RECOMMENDATION — Option A (Ghost Curse / A6)
**Option A — RECOMMENDED: assign D71 to Genre Ghost Curse, Archetype A6
(Ritual / Banish / Proof), primary haunts H4-1 / H4-2 / H4-3.**
- Follows the counting-beads siblings (D14/D21 → Ghost/A6). Matches the buff-table
  effect's play pattern (walk calmly, recover sanity; running/chase breaks it).
  Supported by candidate notes in all three H4 haunts — the densest candidate evidence
  of any genre (three haunts, versus one-line notes elsewhere).
- Effect if locked: D71 gains GENRE-MATCH rows to H4-1, H4-2, H4-3 (and any other
  Ghost/A6 haunt the generator picks up), rounds R1 (proof) + R3 (banish) per the
  mapping file §0.5 round table (USER-LOCKED as-is, decisions log §A12). No buff-table
  numbers change. The H4-1 "+10 Sanity to all players in the room, 1 use" note is
  **not** adopted unless the user separately locks it — it conflicts with the
  buff-table's per-10s walking restore and must not be silently merged.

### Option B — Zombies / A3 Swarm (H2-A/B/C)
Assign D71 to Genre Zombies, Archetype A3, primary haunts H2-A/B/C, on the strength of
the three H2 candidate notes ("calms a hungry ghost, sanity recovery in a boarded
room").
- **Why not recommended:** the "holds a shambler still 5s" clause in the H2 note is not
  D71's effect, so the H2 evidence is thinner than it looks; and a swarm-wave haunt
  (R2–R3 waves, mapping file §0.5) is the worst fit for an effect that *stops working
  when you run or are chased* — the player would almost never be walking calmly in H2.

### Option C — Robots Future (H10-1/2/3, sanity recovery after a static scare)
Assign D71 on the H10 candidate notes alone.
- **Why not recommended:** a single repeated one-line note ("sanity recovery after a
  static scare") with no archetype signal and no fit to the walking-calm effect;
  Robots Future is a timer/countdown genre, the opposite of slow calm walking.

### Option D — leave unassigned (status quo)
Keep D71 as **Any / —** with no haunt/archetype, unmapped, not counted as an orphan.
- **Why not recommended as the end state:** the user already locked "KEPT, to be made
  SPECIFIC" — leaving it Any leaves the lock unfulfilled and keeps the mapping at
  191/192. Viable only as a deliberate deferral ("assign later, after playtest"), not
  as a resolution.

### What the user locks (one pick: A, B, C, or D)
- The genre/archetype assignment (A recommended), and whether the H4-1 "+10 Sanity to
  all players in the room, 1 use" note is adopted, rejected, or left as a candidate note.

---

## §3. Professions #4–#6 — Locksmith, Tattoo Artist, Mortician (PROPOSED)

### Status
- **PROPOSED — user to lock.** The three replacements are PROPOSED in both home files:
  `class-system-beliefs-professions-haunt-math.md` Part 2 (#4–#6, "PROPOSED") and
  `profession-passives-master-20261109.md` (header rule + §4–§6, "[PROPOSED]").
- What they replaced (USER-LOCKED 2026-11-09 direction): Stay-at-Home Daughter,
  Single Dad, Single Mom are **removed**; IDs 4/5/6 are kept, so haunt-math y values
  (y = 4, 5, 6) and C6 tiers do not shift (class file Part 2 note; passives master
  header rule). Belief 26 Single Parent is a belief, not a profession, and is unchanged
  (same sources; new-beliefs master consolidated lock 19).
- The all-300-passives approval (decisions log §C12: approved, conditional on NO
  movement/player-speed buffs) does **not** lock these three — the replacements
  themselves remain PROPOSED and the user locks them. The C12 verification (grep for
  move/speed/sprint/walk/faster/slower/quick) found no movement/player-speed buff in any
  passive; the three rows below comply: Locksmith speeds **Hold actions** (use speed,
  not movement speed — the C12 condition explicitly allows use speed), Tattoo Artist
  and Mortician touch damage/sanity only.
- Tiers strictly improve the SAME mechanic T1 → T2 → T3; no new downsides beyond
  Karen's locked hoarder downside (passives master, Rules locked).

### #4 Locksmith — "Fast Hands" [PROPOSED — recommend LOCK as written, with the chest amendment folded in]
Traits (class file Part 2, #4): picks locks for fun; carries a pick set everywhere;
never met a door he couldn't open. Direction: faster timed interactions (Hold actions),
lockpicking.
- **T1 Fast Hands:** all Hold actions (pick up, open doors, barricade, revive) complete
  **10% faster** (PROPOSED).
- **T2 Fast Hands:** all Hold actions complete **20% faster** (PROPOSED).
- **T3 Fast Hands:** all Hold actions complete **30% faster**, and you can pick a locked
  door without a key item (you still do the Hold) (PROPOSED).
- **Locksmith amendment (USER-LOCKED 2026-11-10, decisions log §L):** chests ARE Hold
  actions — the same percentages apply to chest-opening; T3 picks a locked door **OR**
  a locked chest without a key item (still does the Hold). The profession itself remains
  PROPOSED; the amendment is locked and must be folded into the row when the profession
  is locked.
- **Case for:** the most instantly relatable of the three — everyone knows a locksmith
  opens things fast. Distinct from Janitor #28 (opens locked doors free, no Hold,
  count-limited 1/2/3 per haunt): the Locksmith still does the Hold, just faster, and
  at T3 trades the key item for time. Distinct from Lawyer #59 (reopens a locked/closed
  door by objection, 10s/20s/30s no-relock): the Locksmith never reopens a door the
  haunt locked — he picks locks that need keys.
- **Watch item (flagged, not a blocker):** "10%/20%/30% faster" is a true percentage on
  Hold durations (e.g. a 10s channel at T3 = 7s) — computed exact, no rounding, same
  treatment as the affinity rounding rule. The multi-use spec's DRAFT chest-open 10s /
  dagger-lockpick 10s channels are the numbers this percentage would apply to.

### #5 Tattoo Artist — "Thick Skin" [PROPOSED — recommend LOCK as written]
Traits (class file Part 2, #5): covered in ink; sits still for hours; needles don't
scare him. Direction: pain tolerance, damage absorbed by ink.
- **T1 Thick Skin:** the first **10 damage** you take in a haunt is absorbed by your ink
  (PROPOSED).
- **T2 Thick Skin:** the first **20 damage** you take in a haunt is absorbed by your ink
  (PROPOSED).
- **T3 Thick Skin:** the first **30 damage** you take in a haunt is absorbed by your ink,
  and your tattoos glow when the monster is within one node (warning) (PROPOSED).
- **Case for:** pain tolerance is the one thing everyone already knows about tattooed
  people ("needles don't scare him"), so the passive needs no explanation. Distinct from
  Karen #1 T3 (purse absorbs ONE hit up to 30 damage): Thick Skin absorbs a POOL of
  10/20/30 across hits, not a single hit. Distinct from Mortician #6 (below): Thick Skin
  absorbs Health damage of any kind; Seen Worse reduces Sanity/scare damage only.
- **Watch item (flagged, not a blocker):** the T3 glow warning overlaps the
  monster-proximity warnings other passives give (e.g. Security Guard ping retention,
  Hunter tracking) — it is a personal one-node warning, not a map ping, so no rule
  conflict; playtest to confirm it is not redundant in parties that already track the
  monster.

### #6 Mortician — "Seen Worse" [PROPOSED — recommend LOCK as written]
Traits (class file Part 2, #6): handles the dead daily; calm around corpses; knows how
things died. Direction: unbothered by death, scare / Sanity damage reduced.
- **T1 Seen Worse:** scare / Sanity damage you take is reduced by **10** (flat, per
  scare) (PROPOSED).
- **T2 Seen Worse:** scare / Sanity damage you take is reduced by **20** (flat, per
  scare) (PROPOSED).
- **T3 Seen Worse:** scare / Sanity damage you take is reduced by **30** (flat, per
  scare) (PROPOSED).
- **Case for:** the calm-around-corpses trait maps directly onto the game's scare/Sanity
  economy with no lore needed — a mortician is the one person a ghost screaming in his
  face does not rattle. Distinct from Emo Belief 24's Numb passive (different layer:
  Emo starts at 50 Sanity with −50% both ways; Mortician just takes less scare damage
  from a full 100 Sanity start) and from Bud Tender #14 (room-wide % reduction for
  everyone; Mortician is self-only, flat).
- **Watch item (flagged, not a blocker):** a flat −30 per scare at T3 zeroes out small
  scares entirely (e.g. a 10-Sanity scare deals 0). That is the intended payoff of the
  tier, but the scare-damage floor (minimum 0 vs minimum 1) is not defined anywhere —
  if the user locks this row, confirm scares can deal 0 Sanity at T3, or set a floor of
  1 (PROPOSED question, not a change to the numbers).

### What the user locks
- Lock #4, #5, #6 **as written** (recommended), lock with changes, or replace any of
  the three. The Locksmith row, if locked, must include the USER-LOCKED chest amendment
  (chests are Hold actions; T3 picks a locked door OR a locked chest without a key item).

---

## §4. Q21–Q25 catchphrase level-name divergence

### What governs (LOCKED)
- **The new-beliefs master governs.** All six new-belief 3-level orders are
  **USER-LOCKED 2026-11-10** (order locked; L2 +20% / L3 +30% percentages stay DRAFT;
  L1 +10% affinity USER-LOCKED) — decisions log §C11; `new-beliefs-master-20261109.md`
  (each belief's "3-level order" section + consolidated lock 5).
- The catchphrases file's Q21–Q25 level lines **differ** from the locked orders and are
  **flagged per line as DIVERGENCE, NOT locked** (`catchphrases-master-20261109.md`,
  Q21–Q25 sections + open lock 16; decisions log §G9). The catchphrases file itself
  states the new-beliefs master governs and the lines are to be reconciled, not treated
  as locked.
- Q26 does **not** diverge (control case — see below).

### The five divergences, line by line
| Q | Belief | Catchphrases file (DIVERGENT — NOT locked) | New-beliefs master (USER-LOCKED 2026-11-10) | What differs |
|---|---|---|---|---|
| Q21 | Cartel / Hood Brotherhood | Prospect → Soldier → OG | **Corner Kid → Big Homie → OG** | L1 and L2 differ; L3 (OG) matches |
| Q22 | Homeless / Addict | Drifter → Regular → Ghost | **New Arrival → Corner Regular → Ghost of the Block** | All three differ ("Regular" ≈ "Corner Regular"; "Ghost" ≈ "Ghost of the Block" — close but not the locked wording) |
| Q23 | Vegan | New Vegan → Vegan → Activist | **Plant Curious → Plant-Based → Ethical Vegan** | All three differ |
| Q24 | Emo / Depressed / Apathetic | Sad Kid → Numb → Hollow | **Bored → Numb → Hollow** | L1 only ("Sad Kid" vs "Bored"); L2/L3 match. Alternative L3 "The Void" is SUPERSEDED (new-beliefs master, Belief 24) |
| Q25 | Stoner / Philosophy | Seeker → Thinker → Sage | **Couch Philosopher → Wandering Seeker → Enlightened Sage** | All three differ |

### RECOMMENDATION — lock the new-beliefs-master lines (already LOCKED; reconcile the catchphrases file to them)
The locked lines to carry into the catchphrases file's Q21–Q25 stage labels are:
- **Q21:** L1 **Corner Kid**, L2 **Big Homie**, L3 **OG** (USER-LOCKED 2026-11-10).
- **Q22:** L1 **New Arrival**, L2 **Corner Regular**, L3 **Ghost of the Block**
  (USER-LOCKED 2026-11-10; alternative L3 "The Unseen" SUPERSEDED).
- **Q23:** L1 **Plant Curious**, L2 **Plant-Based**, L3 **Ethical Vegan**
  (USER-LOCKED 2026-11-10; alternative ladder New Vegan → Seasoned Vegan → Vegan Elder
  SUPERSEDED).
- **Q24:** L1 **Bored**, L2 **Numb**, L3 **Hollow** (USER-LOCKED 2026-11-10; alternative
  L3 "The Void" SUPERSEDED).
- **Q25:** L1 **Couch Philosopher**, L2 **Wandering Seeker**, L3 **Enlightened Sage**
  (USER-LOCKED 2026-11-10).
- **Q26 (no change):** L1 **New Solo Parent**, L2 **Holding It Together**, L3
  **Unstoppable** — identical in both files, already USER-LOCKED 2026-11-10
  (catchphrases file Q26; new-beliefs master Belief 26).
- Only the **stage labels** change. The catchphrase effects, phrases, stage numbers
  (10/20/30, 10s/20s/30s — all DRAFT), cooldowns, and Sanity costs in Q21–Q25 are
  untouched by this reconciliation. Percentages stay as locked elsewhere: L1 +10%
  LOCKED; L2 +20% / L3 +30% DRAFT.
- **Consequence to record:** if a level name changes later, that religion's stage labels
  change with it (catchphrases file, open lock 16). The Q21–Q25 DIVERGENCE flags in the
  catchphrases file are cleared by this reconciliation; the file itself is not edited
  here (this lane writes a new file only).

### What the user locks
- Confirm the reconciliation above (recommended — it only applies the already-locked
  orders), or pick a divergent line instead, in which case the new-beliefs-master lock
  for that belief must be explicitly re-opened by the user (the two files cannot hold
  different locked orders).

---

## §5. Fire extinguisher spray — name and effect

### What is LOCKED (do not re-open)
- The spray is **SPLIT** from the COM-50 bash weapon into a separate effect / separate
  useful item (USER-LOCKED 2026-11-10; decisions log §A8; `common-items-catalogue-20261109.md`
  COM-50 row + spray note, L191/L206). It is NOT "no second effect." The COM-50 row is
  the bash weapon only (20 damage, 10 swings — DRAFT numbers, catalogue); the spray does
  not use the bash stats.
- Effect and name were **TBD — user to name it; needs its own item row**
  (catalogue spray note). This section proposes both, as PROPOSED options for the user
  to lock. The catalogue note says "do not invent a name or an effect here" — that
  instruction binds the catalogue file; this lane file is the proposal the user asked
  for, and nothing here is locked.
- **Proposed item number: COM-85** (PROPOSED, derived not invented: the catalogue counts
  **84 common items, COM-01–COM-84**, with COM-84 Fire Torch the last row —
  catalogue L234/L236; a whole-tree grep finds no COM-85 anywhere in the tree). If the
  user prefers a different numbering, COM-85 is the only claim this proposal makes.

### Why the effect below is the right job (grounded, not invented)
- **AR fire exists in the game.** A5 Curse/Environment House Events: "a room burns (AR
  fire on a wall, no real fire). House Events fire on a timer"
  (`haunts-combat-stats-rules-20261109.md`, A5). The Sailor #43 Weather Eye passive warns
  of House Events (flood / fire / freeze) — fire is one of the three named events.
- **Fire-dousing already has precedent items, none of which is a dedicated tool:**
  E33 Tlaloc Rain Jar ("Pour the rain: douse fire/hellfire in the room", 2 uses);
  the holy-water contextual interaction (shake the bottle over AR fire, puts the fire
  out — decisions log §L, multi-use spec); COM-84 Fire Torch is a fire *source*, not
  a fire *extinguisher*. A dedicated extinguisher spray fills a real gap: a common,
  non-belief tool anyone can pick up that answers a timed House Event.
- **Learning-curve rule:** everyone knows what a fire extinguisher does — point it at
  fire, fire goes out. No new vocabulary.

### RECOMMENDATION — Option A: "Extinguisher Spray" (douse fire)
- **Name (PROPOSED): Extinguisher Spray** — plain descriptive, using the catalogue's own
  wording ("fire-extinguisher spray"). It telegraphs the job with no lore.
- **Effect (PROPOSED):** point and spray at one burning AR anchor (burning door, burning
  wall, burning House Event fire) — the fire is **doused instantly** (the anchor stops
  burning; the House Event fire on that anchor ends). **No damage to monsters** — it is
  foam, not a weapon. That is the point of the split: the bash (COM-50) is the weapon,
  the spray is the tool.
- **Numbers (PROPOSED, ×10 rule):** **2 uses** (analogue: COM-73 UV Light, 2 uses;
  most single-purpose useful items in the catalogue are 2 uses); **20s cooldown**
  (×10, matches the common 20s cooldown on useful items); **Sanity cost 0** (analogue:
  COM-73, 0 — a non-weapon useful item, not a spell); **instant** effect on use.
- **Scope (PROPOSED):** one anchor per use; does not douse a whole room; does not put
  out the COM-84 Fire Torch's wielder-light (that is a held light, not a House Event
  fire) — if the user wants the spray to also snuff a lit torch, that is a separate call.

### Option B: "Foam Blast" (drive a monster back) — NOT recommended as the primary
- **Name (PROPOSED alternative): Foam Blast.** **Effect (PROPOSED alternative):** spray
  in a monster's face — the monster is **driven back one node** (the blast pushes it),
  **10s** blind/stagger is NOT included (one primary effect only, per the ONE THING rule).
- **Why not recommended:** it duplicates jobs that already exist — sound instruments
  already drive a monster one node away (standard sound effect, stun 3s LOCKED or drive
  one node), and the Goat Horn / Rally Air Horn already lure/drive by noise. A second
  drive-back tool adds no new capability, while a fire-dousing tool answers a House
  Event nothing else in the common set answers. Option B is viable only if the user
  wants the spray to be a combat tool rather than a fire tool.

### Option C: combine both (douse fire AND drive back) — NOT recommended
- One item doing both would break the ONE THING rule (each item defines ONE primary
  effect — buff-table rules) and would make the spray strictly better than the sound
  instruments at their own job. Recorded only so the user can see it was considered
  and set aside.

### What the user locks
- Name: **Extinguisher Spray (A, recommended)** or **Foam Blast (B)** or a name of the
  user's own (the catalogue note reserves naming to the user).
- Effect: **douse fire (A, recommended)** or **drive back (B)**; the COM-85 number;
  the 2 uses / 20s cooldown / 0 Sanity numbers.

---

## §6. Dory spear — COM-27 numbering CONFIRM

### Verification (checked against the catalogue, not the brief)
The brief for this lock said "COM-26 dory spear." That is **wrong**. The catalogue's
own rows say:
- **COM-26 = Kanabo** — Japanese, oni myth (**WITH-MYTH, USER-LOCKED 2026-11-10**),
  **30 damage, 20 swings**, vertical overhead smash (two-handed), arm's reach (~1m),
  strong vs brutes/barricades, weak vs fast swarmers
  (`common-items-catalogue-20261109.md`, COM-26 row). Its Clydach 1999 crime tie is
  **REMOVED** (USER-LOCKED 2026-11-10 — kanabo is WITH-MYTH, oni; catalogue L19, L252,
  L262, L276; decisions log §A3).
- **COM-27 = Dory Spear** — Greek, **20 damage, 20 thrusts**, vertical thrust (push
  forward), ~2m reach (one extra step), strong vs roamers/chargers, weak vs swarms
  (catalogue, COM-27 row). Level 2 Mythology tier 130% (catalogue L18, L116: the nine
  COM-21–COM-29 weapons are Mythology 130%). One of the **5 surviving crime ties**
  (COM-21 khopesh, COM-23 katana, COM-24 war hammer, COM-25 macuahuitl, **COM-27 dory
  spear**) — catalogue L19, L252 ("Total surviving: 5"), L264 (COM-27 listed under "NO
  associated myth — Mythology tier, culture/history only"), L274 (tie row: Adam Crespo,
  2019, Hallandale Beach, Florida).
- The kanabo cannot be both WITH-MYTH and crime-tied, so COM-26 cannot be the dory
  spear — COM-27 is the only consistent reading (decisions log §A5, numbering note).
- Cross-check: COM-29 Trident is a different spear-type weapon (Poseidon, WITH-MYTH,
  tie removed; user correction "Poseidon not poison" — decisions log §A4). The dory
  spear is not the trident.

### CONFIRM (for the user to lock as a verification, no change needed)
- **CONFIRMED: Dory Spear = COM-27.** No renumbering, no file change. Any reference
  to "COM-26 dory spear" in a brief or summary is an error to correct on sight; the
  catalogue, the weapons master, the C6 unlock spec, and the decisions log (§A5) all
  already read COM-27.
- Numbers above (COM-26: 30/20; COM-27: 20/20) are DRAFT catalogue numbers, not locked
  — only the **numbering** (COM-27 = Dory Spear) is confirmed here.

---

## OPEN QUESTIONS

**OQ-L17-01 — CEO mechanic (pick one).** Option A (skim 10%/20%/30% of teammates'
profession-passive coin gains — RECOMMENDED), Option B (flat 10/20/30-coin tithe from
each other player per round), or Option C (shop till skim — not recommended). For A:
does the Banker's T3 +10 interest count as skimmable? Is the lobby telegraph +
opt-out/balance toggle required for the picked option?

**OQ-L17-02 — Mala D71 assignment (pick one).** Option A (Ghost Curse / A6, H4-1/2/3 —
RECOMMENDED), Option B (Zombies / A3, H2-A/B/C), Option C (Robots Future, H10-1/2/3),
or Option D (leave Any / —, defer). If A: is the H4-1 "+10 Sanity to all players in
the room, 1 use" note adopted, rejected, or left as a candidate note?

**OQ-L17-03 — Professions #4–#6 lock.** Lock Locksmith / Tattoo Artist / Mortician as
written (RECOMMENDED — Locksmith row to include the USER-LOCKED chest amendment), lock
with changes, or replace any of the three? Mortician sub-question: can a T3 scare deal
0 Sanity, or is there a floor of 1?

**OQ-L17-04 — Q21–Q25 reconciliation.** Confirm the new-beliefs-master locked orders
are carried into the catchphrases file's Q21–Q25 stage labels (RECOMMENDED), or re-open
a divergent line — in which case the corresponding new-beliefs-master lock must be
explicitly re-opened by the user.

**OQ-L17-05 — Fire extinguisher spray.** Name (Extinguisher Spray — RECOMMENDED — or
Foam Blast, or the user's own), effect (douse AR fire — RECOMMENDED — or drive a
monster back one node), COM-85 number, and the 2 uses / 20s cooldown / 0 Sanity
numbers. Does the spray also snuff a lit COM-84 Fire Torch?

**OQ-L17-06 — Dory spear numbering.** Confirm COM-27 = Dory Spear (verification, no
change needed). Any surviving "COM-26 dory spear" reference is an error to correct on
sight.

**OQ-L17-07 — CEO + mystery box / shop access (carried flag, not decided here).**
If the CEO's cut is taken from Cashier sales at the TV merchant, does it interact
with the shop-access rules (BAAL-lance merchant access during a round; Hacker hack;
mystery-box flat-40 rule, PROPOSED)? Flagged for the shop/economy lane — no proposal
made here.
