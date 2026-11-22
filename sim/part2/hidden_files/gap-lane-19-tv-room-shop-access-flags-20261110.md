# Gap Lane L19 — TV-Room + Shop Access Flags

**Date:** 2026-11-10. **Lane:** L19 (TV-room + shop access flags). **Status:** DRAFT throughout — nothing in this file is locked. The user locks it. **Do NOT edit any master file.** This file proposes resolutions and rows; the owning files are edited only when the user locks them (see §7).

## Sources read in full
- `hidden_files/item-combining-crafting-20261110.md` (§6.1, §10 OQ-C08, §11) — table placement, all 25 resolved questions, M-01 salt rule, Spiced Steel DRAFT row.
- `hidden_files/mystery-box-20261110.md` (OQ-MB-01–07) — box cost/pool/swap/off-class/access flag.
- `hidden_files/religion-levels-affinity-shop-20261109.md` — shop structure, prices, off-class rule, merchant access (via class file + outlines, below).
- `hidden_files/tv-app-postgame-20261110.md` — TV states, shop window, merchant-during-round behaviour, TV-room rule.
- `hidden_files/item-haunt-mapping-20261110.md` (§0.1–§0.8 generator rules + §36 summary-row format) — D294 rows proposed in §4.
- Supporting (for grounding only, not edited): `item-buff-table-full-200-20261109.md` (D294 row, D36/D166/D31 cross-checks), `weapons-master-20261109.md` (04P row), `multi-use-items-combos-20261110.md` (§3i pawn/access), `numbers-economy-fleshed-20261110.md` (§2.4 pawn values), `class-system-beliefs-professions-haunt-math.md` (§444–445 merchant access), `build-outlines-20261110.md` (§9 merchant access), `crafting-open-questions-resolved-20261110.md` (§C20), `decisions-20261110-user-locks.md` (§X/§Z).

## §0. Locked rules this lane stands on (cite file + section)
- **TV-room layout (USER-LOCKED 2026-11-10):** mystery box (left), shop (corner), crafting table (right, L-formation) — crafting spec §6.1 / §10 OQ-C08; mystery-box file §0.
- **TV-room rule (LOCKED 2026-11-10):** the TV is in one of the 3 rooms or the starting hall; the TV room is a play room, NOT safe by default; monsters can enter it — TV file §1.2.
- **Shop (structure LOCKED 2026-11-10):** 5 slots — necklace, blessing water, sound item, rotating weapon spot, healing item; weapon spot rotates EACH ROUND; rotation pool = ANY weapon; own-religion weapon NOT guaranteed in rotation — shop file (summary §7 + open locks); TV file §3.4.
- **Shop prices (USER-LOCKED 2026-11-10):** necklace 50 / blessing water 30 / sound 40 / weapon 60 / healing 20; off-class 3× single; pawn formula 50% of shop price rounded down to nearest 10 + spent 10 flat + gold +10 — numbers file §2.4 / §468 lock list.
- **Merchant access during a round (LOCKED):** Corporate Capitalist BAAL-lance Worshiper (belief 17) gets merchant access during a round, FULL PRICE; Hacker / Computer Scientist can hack the merchant during a round — takes time, leaves them open/vulnerable (cannot hide/move/defend while hacking; phone glows / makes noise), discount **1% per second, cap 30% (max 30s for 30%)** — class file §444–445; outlines §9; TV file §3.4. **All other players: merchant only between rounds** (TV file §3.4).
- **Shop window (source):** 2–3 minutes between rounds (120–180s) — TV file §3.3.
- **Table channels (USER-LOCKED 2026-11-10, crafting §10 OQ-C22):** shake 2s, pick up 1s, hold together 10s, dust 3s (total 19s incl. 3s bag-open). Interrupt = move away or take a hit.
- **Table usable in any phase (USER-LOCKED 2026-11-10, crafting §10 OQ-C23):** no phase lock. The 19s channel + interrupt rule is the throttle, not a phase ban. The stricter between-rounds-only reading is SUPERSEDED — its rationale in the resolution file is that barring the table from R1–R3 "defeats the user-locked gap-filling purpose (most urgent in R1)".
- **Pawn follows shop access (USER-LOCKED, multi-use §3i L216):** "the pawn action follows the same access rules as buying" — pawning happens at the merchant; BAAL-lance mid-round, Hacker via hack, everyone else between rounds. This is the files' own precedent for a merchant-adjacent action inheriting shop access.
- **M-01 salt rule (USER-LOCKED 2026-11-10, crafting §4.1 / §10 OQ-C13):** SALT (COM-08 Salt Bag) + any weapon at the table → Purified weapon: weak spirits IGNORE you; full ghosts/demons become ALLIES for 30s (Director picks their target). Duration 30s = the salt line's 30s (COM-08). The salt is consumed; the weapon returns to normal after 30s.
- **D294 Spicy Pocket Sand (USER-LOCKED 2026-11-10, crafting §10 OQ-C20):** Sikh projectile (04P), thrown powder of cayenne + paprika + salt + sand, acting like Pocket Fent D292: shotgun spread up to 3 monsters in camera view (10 damage on the hit) + DoT 10/tick, 3 ticks over 30s (40 total per target). Numbers DRAFT, mirroring D292 (10 base, 15 tiered, 18 on religious match, 3 uses +1/level — class file Belief 4 item 11; buff table D294 row). Buff-table genre/archetype: **Any / A1 Powerful Roamer**; uses 3 (+1/level); DoT 30s / 15s cooldown.
- **Combos Reading A (USER-LOCKED 2026-11-10, crafting §0/§2):** same-sect 200%, other-sect 170%, myth/crime 150% — final multipliers, pre-affinity. Tier × affinity order: tier-first, then affinity multiplicative exact (LOCKED, numbers file §468).
- **Combined items (USER-LOCKED, crafting §10):** both items consumed (C09); no un-combining (C06); no second combination (C24); combined weapon keeps the base weapon's REMAINING uses (C16); combined shop price = base weapon's shop price + 20; pawn = locked formula on that price — own-class 80 → pawn 40, off-class 200 → pawn 100 (C17); recipes L3-gated for own class, other-sect learned by watching or clue item (C11/C21, crafting §9).
- **Uses ≠ durability (USER-LOCKED 2026-11-10):** buff-table uses = base 1–3 +1/level; weapons-master durability = 10/20/30 swings/throws. Both stand.
- **Mystery box (PROPOSED, not locked — mystery-box file §§1–7):** cost 40 coins/use; pool = all weapons EXCEPT L3 belief weapons and Block Glock + all useful items except light/spent; no duplicate weapons; swap (old weapon taken) or fill if slot empty; flat 40, NO 3× off-class rule; hold 3s; box stays FIXED.

---

## §1. Q1 — Table access vs shop access

**The flag (crafting §10 OQ-C08, open):** the table sits next to the shop — does table access follow the shop's access rules (BAAL-lance merchant access during a round; Hacker hack)?

### Option A — Table does NOT follow shop access (RECOMMENDED)
Anyone may use the table in any phase (already LOCKED by C23); the 19s channel + interrupt is the only throttle. Shop-access rules govern **buying and pawning only** — the merchant's transactions — not the crafting anchor.

**Grounding:**
1. **C23 already locks the table open in-round.** "Usable in any phase — no phase lock" (crafting §10 OQ-C23). Restricting mid-round table use to BAAL-lance/Hacker would re-impose, for 24 of 26 beliefs, the exact R1–R3 exclusion C23's rationale rejected ("bar the table from R1–R3 entirely, which defeats the user-locked gap-filling purpose (most urgent in R1)").
2. **Crafting is not a merchant transaction.** The table sells nothing and moves no coins. The files' own access-inheritance precedent (multi-use §3i L216) is explicitly about merchant transactions: "the pawn action follows the same access rules as buying." Pawn inherits because pawn IS buying/selling. Crafting is a player action at an anchor, in the same class as opening a chest — chests require no merchant access.
3. **No new mechanic is needed.** Option A uses only rules already locked (C23 phases + C22 channels + standard interrupt). The Hacker hack is defined as hacking *the merchant* for a discount (class file §445; TV file §3.4) — there is no defined "hack the table" mechanic, so Option B would have to invent one.
4. **The TV-room risk is already the price.** The TV room is NOT safe by default (TV file §1.2). A 19s channel, interrupted by moving away or taking a hit, in a room monsters can enter, is the cost of mid-round crafting — the same way a chest run mid-round is paid for in exposure, not in access rights.

### Option B — Table follows shop access
Mid-round table use requires BAAL-lance merchant access (full price — no price applies, the access itself is the ability) or a Hacker hack; between rounds anyone may use it.

**Grounding (for):** the table is physically part of the shop workflow — C08's purpose (b) is that combining leaves empty slots and "the shop is right there to buy replacements"; one L-formation workstation, one access rule, is simpler to explain than two. It also caps mid-round power spikes: a player could otherwise combine into a 200% weapon mid-round while the merchant is closed to them.
**Grounding (against):** conflicts with C23's rationale (see Option A, point 1); requires inventing a hack-the-table rule (the hack's discount has nothing to discount at the table); and the "power spike" it prevents is already throttled by the 19s channel, the L3 recipe gate, and the fact that combining consumes two items.

### Recommendation
**Lock Option A.** State the rule as: *"Shop-access rules govern coin transactions at the merchant (buying, pawning, mystery box). The crafting table is not a coin transaction; it is open to any player in any phase, throttled by its 19s channel + interrupt (C22/C23)."* If the user picks Option B instead, the hack-the-table mechanic and its channel must be specced as new work — it does not exist in any file today.

---

## §2. Q2 — Mystery-box access

**The flag (mystery-box file OQ-MB-02, open; same flag as OQ-C08):** does the box follow the shop's access rules (BAAL-lance merchant access during a round; Hacker hack)? Box window PROPOSED as the shop window (between rounds, 2–3 min).

### Option A — Box follows shop access (RECOMMENDED)
The box is a merchant transaction, so it inherits shop access exactly like buying and pawning:
- **Between rounds (shop window, 2–3 min):** anyone may use the box at flat 40 coins (PROPOSED cost).
- **During a round:** BAAL-lance only, flat 40 (full price — BAAL-lance pays full price, LOCKED). Hacker only via hack: 1% per second up to 30% off (LOCKED discount), phone glows / makes noise, cannot hide/move/defend while hacking (LOCKED hack conditions).
- **All other players mid-round:** no box access — same as the shop.

**Grounding:**
1. **The box IS the merchant.** "The MyR5 alien runs the box (PROPOSED) — it is the alien's crate, sitting next to the alien's shop" (mystery-box file §0). Paying 40 coins to the alien's crate is paying the merchant. The pawn precedent (multi-use §3i L216 — merchant-adjacent transactions follow shop access) applies directly.
2. **Option B would gut the BAAL-lance ability.** Merchant access during a round is BAAL-lance's class fantasy (class file §444). If anyone could buy a random weapon mid-round for 40, the ability's value collapses to "buy a KNOWN weapon mid-round" — and the box (40) undercuts the shop weapon (60) precisely when the round is running.
3. **The box's own file already proposes the shop window.** OQ-MB-02 records "box window proposed as the shop window (between rounds, 2–3 min)" — Option A is that proposal, extended to the two locked mid-round exceptions.
4. **The TV-room risk still applies.** The box stays FIXED left of the shop (mystery-box file §7) in a room that is NOT safe during a round (TV file §1.2) — a mid-round BAAL-lance/Hacker box run is paid for in exposure plus the 3s hold channel (interrupt = move away or take a hit, mystery-box file §6).

### Option B — Box open to all in any phase
Anyone may use the box at any time; the 3s hold channel + the swap cost (losing the held weapon) is the throttle.

**Grounding (for):** the box is a gamble anchor, not the shop shelf; its balancing price is randomness + swap, not access (mystery-box file §5 makes this exact argument for the flat-40/no-3× rule). **Against:** it lets any player buy a weapon mid-round for 40 coins, undercutting both the shop's between-rounds structure and the BAAL-lance ability (see Option A, point 2); and it contradicts the box file's own proposed shop window.

### Recommendation
**Lock Option A.** State the rule as: *"The mystery box is a merchant transaction. It follows shop access: shop window for all; mid-round for BAAL-lance (flat 40) and Hacker (hack discount) only."*

### Hacker discount on the box — computed consequence (PROPOSED, flag it)
Flat 40 at the LOCKED hack rate: 1% per second, cap 30% → **40 × (1 − 0.30) = 28 coins at a full 30s hack**. 28 is not ×10 — but it is a true-percentage result, the same class as affinity math (20 damage at L1 +10% = 22, mapping file §0.6), so it does not break the ×10 rule, which governs base magnitudes. Per-second values are 40, 39.6, 39.2 … — fractional coins mid-hack. **Open sub-question (L19-OQ-07):** does the box price round (e.g. to the nearest 10 → 30 at max hack), or is the exact 28 charged? The shop's own hack discount has the same question for its prices (50/30/40/60/20 at 1%/s) and is still OPEN in the shop file ("whether it can cut a prohibitive off-class price is still an OPEN lock") — this lane does not invent a rounding rule; the two questions should be locked together.

---

## §3. Q3 — Salt in Spicy Pocket Sand D294 vs the M-01 salt rule

**The flag (crafting §10 OQ-C20, open):** the powder contains salt — salt has a material tag + the M-01 rule (salt + weapon → purifying aspect); whether the powder's salt triggers M-01 is flagged, not resolved.

### Option A — The powder's salt does NOT trigger M-01 (RECOMMENDED)
D294 is a damage weapon (spread + DoT). Its salt is a recipe ingredient inside the item's fiction, not a performed combination. M-01 applies only when a player combines COM-08 Salt Bag with a weapon at the table.

**Grounding:**
1. **M-01 is a performed combination, not an ingredient list.** The rule as locked is "SALT (COM-08 Salt Bag) + any weapon" at the table, "the salt is consumed" (crafting §4.1 M-01). D294's salt was never combined by the player — it arrives inside the item, the same way a sandwich arrives with salt in it. The material-combo table (§4.2) names COM-08 Salt Bag as the verified ingredient for the SALT tag; no other salt source is listed.
2. **The effects contradict.** M-01 makes full ghosts/demons your ALLIES for 30s; D294's DoT deals 10/tick × 3 to the monsters it hits. A throw that both wounds a demon and befriends it for 30s is incoherent — the dose and the alliance would fight each other on the same target, and the Director would have to pick which one wins. The files give no tie-break.
3. **It would make the salt bag pointless for Sikh players.** If every D294 throw carried a free 30s purify, the M-01 combination (which costs a salt bag + a table trip + both items' opportunity) would be strictly worse than throwing the powder the player already carries. The salt bag stays the only salt source.
4. **The combo row already accounts for the powder's job.** Spiced Steel (Sand + Kara) enhances spread + DoT + silence (§5) — the powder's identity is damage + dosing, not purifying. Adding M-01 would give one item two unrelated jobs.

### Option B — The powder's salt DOES trigger M-01
Every D294 throw also applies the 30s purify to the monsters it hits: weak spirits ignore the thrower; full ghosts/demons become allies for 30s (Director picks their target).

**Grounding (for):** salt is salt — the material-tag system (§4.2) is tag-driven, and D294 is a weapon containing salt; a player who knows salt stops spirits would reasonably expect the salty powder to do something spiritual. **Against:** the contradiction in point 2 above (DoT vs ally on the same target); it would need a new tie-break rule (does the DoT still tick on an allied demon? does the ally effect replace the damage?) that no file provides; and it hands Sikh players a free M-01 on every throw.

### Recommendation
**Lock Option A.** State the rule as: *"M-01 triggers only on a performed table combination of COM-08 Salt Bag + a weapon. Salt inside an item's recipe (D294's cayenne + paprika + salt + sand) does not trigger it."* If the user picks Option B instead, the DoT-vs-ally tie-break must be specced as new work — this lane does not invent it. **Dependency:** §4's D294 mapping rows are written on Option A. If Option B is locked, the rows need a purify note added (mapping-file owner).

---

## §4. Q4 — D294 mapping rows (PROPOSED, generator-derived, not hand-edited into the mapping file)

**Generator rules applied (mapping file §0.4–§0.6):**
- GENRE-MATCH when (a) one of the item's buff-table genres names the haunt's genre, OR (b) one of the item's buff-table archetypes intersects the haunt's archetype set (primary + stated alternates; secondary archetypes count, basis stated).
- **"Any" genre items match via archetype only** (§0.4). D294's buff-table row is genre **Any / A1 Powerful Roamer** — so D294 matches exactly the haunts whose archetype set includes A1.
- Round assignment for GENRE-MATCH rows comes from the archetype→round table (§0.5, USER-LOCKED, no recompute): **A1 → R1–R3** ("roamer pressure all rounds; boss R3").
- Use text = the buff-table effect, applied by the match — **no new effect invented** (§0.3). Uses column = buff-table uses, pre-affinity, do not recompute (§0.6).
- HAUNT-SPECIFIC wins over GENRE-MATCH (§0.4). **No HAUNT-SPECIFIC rows:** no haunt file names D294 / Spicy Pocket Sand (verified by grep over `build/` — zero hits; the mapping file's scope is D01–D200, so D294 was never mapped).

**Cross-check (generator verified, not assumed):** the two other "Any / A1" items in the buff table — D36 Turban Wrap and D166 Balanced Ledger — each appear in exactly the same 11 haunts in the mapping file (per-haunt rows; the 12th grep hit for D36 is the §36 summary row, not a haunt row). D294's 11 haunts below are the identical set.

### The 11 proposed GENRE-MATCH rows (mapping-file format, ready to paste — do NOT paste without the user's lock)

| D# | Item | Use in this haunt | Kind | Uses (pre-affinity) |
|---|---|---|---|---|
| D294 | Spicy Pocket Sand | Buff-table effect: Thrown powder — shotgun spread across up to 3 monsters in camera view (10 damage on the hit) + damage over time (10/tick, 3 ticks over 30s; 40 total per target). Counters: Grouped monsters. (GENRE-MATCH via archetype; rounds R1–R3 (roamer pressure all rounds) — inference, not haunt-file fact.) Rounds: R1–R3. | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |
| D294 | Spicy Pocket Sand | (same row text) | GENRE-MATCH | 3 (+1/level) |

One row per haunt (identical text — the generator's rule is that the Use text is the buff-table effect, applied by the match):

| Haunt | Genre / Archetype | Match basis |
|---|---|---|
| §10 H2-C — "It Watches When You Don't" | Lovecraft / A1 | A1 primary |
| §17 H5-1 — "The Bargain at the Threshold" | Demon / A1 | A1 primary |
| §18 H5-2 — "Smoke Through the Vent" | Demon / A6, A1 | A1 alternate (§0.4 lists H5-2 as "A6 primary, A1 alternate") |
| §19 H5-3 — "Cerberus at the Gate" | Demon / A1 | A1 primary |
| §20 H6-A — "Tomb of Dracula" | Vampire/Werewolves / A1 | A1 primary |
| §21 H6-B — "Camazotz, the Death Bat" | Vampire/Werewolves / A1 | A1 primary |
| §22 H6-C — "The Full Moon" | Vampire/Werewolves / A1 | A1 primary |
| §23 H7-1 — "The Flood in the Walls" | Monster/Leviathan / A1 | A1 primary |
| §25 H7-3 — "Arachne's House" | Monster/Leviathan / A5, A1 | A1 alternate for the R3 golem (§0.4) |
| §26 H8-01 — "The Golem Wakes" | Historical / A1 | A1 primary |
| §29 H9-1 — "The Dark Sage's Bargain" | Fantasy Magic / A1 | A1 primary |

**Section-count updates (PROPOSED arithmetic for the mapping-file owner):** each of the 11 sections gains +1 mapped item (e.g. H2-C 27 → 28 — the owner recomputes from the file; this lane does not assert the new per-section totals beyond +1 each). **Totals:** 1512 total mappings + 11 = **1523** (PROPOSED arithmetic). **Scope note:** the mapping file's scope is D01–D200 (192 active items); D294 sits outside that scope, as do D201–D293 (see L19-OQ-08). The owner decides whether D294 rows extend the file's scope or live in a D201+ addendum — this lane proposes the rows, not the filing.

**Proposed §36 summary row (mapping-file §36 format):**
`| D294 | Spicy Pocket Sand | Sikh | H2-C (GM), H5-1 (GM), H5-2 (GM), H5-3 (GM), H6-A (GM), H6-B (GM), H6-C (GM), H7-1 (GM), H7-3 (GM), H8-01 (GM), H9-1 (GM) | Thrown powder — shotgun spread across up to 3 monsters in camera view (10 damage on the hit) + damage over time (10/tick, 3 ticks over 30s; 40 total per target). |`

**Tier note (LOCKED rule, applied):** D294 is a belief-owned weapon (Sikh 04P) — L3 Religious tier 150%, 180% on Sikh (religion) match (C-14; mapping file §0.6 tier rule). Tier is not repeated in the rows, per the file's convention.

---

## §5. Q5 — Spiced Steel combo: name + effect (DRAFT → PROPOSED final)

**Current DRAFT (crafting §3A 04P row):** Spicy Pocket Sand D294 + Kara D31 → **Spiced Steel**, 200% same-sect; "the powder coats the Kara's steel — the spread still hits up to 3 monsters and the DoT still ticks 10 × 3 over 30s, and the dosed monsters are silenced for the DoT's duration (their noise sense is dead — they cannot call or hunt by sound)." Name/effect DRAFT, user to confirm.

**What the second item brings:** Kara D31 — "Steel-circle protection — block one hit (one curse grab or one physical hit, DRAFT)" (buff table / mapping-file §36 summary row). The §2.1 Callie model says the special effect enhances the weapon's existing ability and, in the §3 pattern, grafts the second item's effect onto the weapon.

### Option A — Keep "Spiced Steel" + the DRAFT effect as final (RECOMMENDED)
Name: **Spiced Steel**. Effect: spread up to 3 monsters + DoT 10/tick × 3 over 30s, and the dosed monsters are **silenced for the DoT's duration (30s)** — their noise sense is dead; they cannot call or hunt by sound.

**Grounding:**
1. **The name follows the §3 pattern.** Two-word result names built from the ingredients: "Kali's Trident", "Justice Blade", "Steel Truth" (the superseded predecessor). "Spiced Steel" = the spice (sand) + the steel (Kara) — instantly relatable, no lore needed (learning-curve rule).
2. **The silence is the powder's own enhancement, in the family's own idiom.** The direct parallel is 22P: Pocket Fent D292 + Cardboard Sign D211 → **Unnoticed Dose** — "the dosed monster ignores the thrower for the DoT's duration (the sign's unnoticed + the dose)". Spiced Steel is the Sikh mirror of that row: a dosed monster that cannot call or hunt by sound for the DoT's duration. Spice in the eyes and nose killing the noise sense is the same "dose changes the monster's senses" logic, and it is the DRAFT the files already carry — keeping it changes nothing downstream.
3. **The Kara's block is not lost, it is spent.** The Kara is consumed into the result (C09 LOCKED) — its steel becomes the carrier for the powder. The DRAFT effect is honest about that: the steel carries the spice; the block does not survive as a separate effect. (Option B below is the alternative that keeps the block.)

### Option B — Re-graft the Kara: keep the name, change the effect to the block
Name: **Spiced Steel**. Effect: spread up to 3 + DoT 10/tick × 3 over 30s, and the coated steel **blocks one curse grab on the thrower** (the Kara's block, carried into the combo — the superseded "Steel Truth" row had exactly this: "the disc blocked one curse grab on return").

**Grounding (for):** follows the §2.1 graft strictly — the second item's effect survives in the result. **Against:** the block's timing is unclear (the item is thrown and consumed — does the block sit on the thrower while the powder is in the air? for how long?); it drops the silence, which is the DRAFT's distinctive effect and the parallel to Unnoticed Dose; and it makes Spiced Steel a worse Unnoticed Dose (a block instead of a silence) rather than its mirror.

### Option C — Rename to foreground the silence
Name: **Silent Steel** (or "Silenced Kara"). Effect: as Option A.

**Grounding (for):** the name would say what the item does (silence), which is the learning-curve rule at its strongest. **Against:** "Spiced Steel" already names both ingredients (spice + steel), which is the §3 naming pattern; "Silent Steel" names only the effect and hides the Sikh spice identity; and the name is already carried as DRAFT in three files (crafting spec §3A, resolution file §C20, decisions log §X) — renaming now churns all three for no mechanical gain.

### Recommendation
**Lock Option A — name "Spiced Steel", effect as DRAFT-written.** If the user wants the Kara's block preserved, Option B is the fallback — but it needs a block-duration rule this lane does not invent (see L19-OQ-06).

### Computed numbers (PROPOSED derivations from locked rules — not locked numbers)
D294 base (DRAFT, mirroring D292): 10 hit + 10/tick × 3 over 30s = **40 total per target**. Combo percentages are final multipliers, pre-affinity (Reading A LOCKED); affinity applies after, tier-first then affinity multiplicative exact (LOCKED).

| Case | Multiplier | Hit | DoT | Total per target |
|---|---|---|---|---|
| Same-sect (Sikh player) | 200% (LOCKED) | 20 | 20/tick × 3 = 60 | 80 |
| Other-sect | 170% (LOCKED) | 17 | 17/tick × 3 = 51 | 68 |
| Same-sect, L1 affinity +10% (LOCKED L1) | 200% × 1.10 | 22 | 22/tick × 3 = 66 | 88 |
| Other-sect, L1 affinity +10% | 170% × 1.10 | 18.7 | 18.7/tick | 74.8 — **fractional; needs a rounding rule (L19-OQ-05)** |

Silence duration: the DoT's duration = **30s** (DRAFT, from the DRAFT effect text — the silence lasts as long as the dose). Uses: combined weapon keeps the base weapon's REMAINING uses (C16 LOCKED) — D294's uses are 3 +1/level, so Spiced Steel's uses = whatever D294 had left at combine time. Gates: own-class recipe locked until L3; other-sect learned by watching or clue item (crafting §9, C11/C21 LOCKED). One combination per weapon (C24 LOCKED) — Spiced Steel cannot be combined again.

### Pawn derivation (PROPOSED — follows the locked C17 formula)
D294 has no listed shop price (the Sikh shop weapon slot is Kirpan D32). But the rotating weapon spot sells **ANY weapon at the standard 60** (shop file; TV file §3.4), so D294's shop price when it rotates in is **60 own-class / 180 off-class (3×)** — PROPOSED derivation, not a locked price. Then by C17 (combined shop price = base + 20; pawn = locked formula): Spiced Steel shop price **80 own-class / 200 off-class** → pawn **40 own-class / 100 off-class** (gold +10 if gold-tagged — D294 is not gold-tagged; spent 10 flat). These pawn values match C17's own worked example exactly (80 → 40; 200 → 100), which is why the 60-price derivation is preferred over inventing a separate price. **Open sub-question (L19-OQ-04):** confirm D294 prices at the standard 60 in the rotating weapon spot.

---

## §6. The coin rule (PROPOSED organizing principle — for the user to lock or reject)

The three access answers above reduce to one rule: **anything that moves coins follows shop access; anything that does not, does not.**
- Buying — shop access (LOCKED).
- Pawning — shop access (LOCKED, multi-use §3i L216).
- Mystery box — shop access (PROPOSED, §2 Option A).
- Crafting table — open to all, any phase (PROPOSED, §1 Option A; C23 already locks the phase half).

This is offered as a single lockable sentence because it lets every future TV-room anchor be classified without a new flag: if it takes or pays coins, it is the merchant; if it does not, it is an anchor. If the user rejects it, §§1–2 stand as separate answers.

---

## §7. What changes if locked (list only — no other file edited)

- **Crafting spec** (`item-combining-crafting-20261110.md`): §10 OQ-C08 — append the access flag resolution (table: §1 Option A; box pointer to §2); §3A 04P row — Spiced Steel name/effect moves from DRAFT to locked (§5 Option A); §11 — add the L19 follow-ups.
- **Mystery-box file** (`mystery-box-20261110.md`): §9 OQ-MB-02 — resolved per §2 Option A; §5 — box window = shop window, mid-round exceptions added.
- **Mapping file** (`item-haunt-mapping-20261110.md`): add the 11 D294 GENRE-MATCH rows (§4) to §§10, 17–23, 25, 26, 29; add the D294 summary row to §36; totals 1512 → 1523. **Do NOT hand-edit** — the rows are proposed here for the mapping owner to apply.
- **Buff table** (`item-buff-table-full-200-20261109.md`): add Spiced Steel as a combined-result row (effect per §5); add D294's pawn derivation only if L19-OQ-04 locks the 60 price. D201–D293 rows still missing (L19-OQ-08) — not this lane's work.
- **Shop file** (`religion-levels-affinity-shop-20261109.md`): add the box to the merchant-access rules (§2 Option A) and the §6 coin rule if locked.
- **TV app file** (`tv-app-postgame-20261110.md`): B2-06 follow-up — mid-round box call: TV logs "Merchant called" (same as §3.4 mid-round merchant call) or stays silent (L19-OQ-03); table use needs no TV line (not a merchant call). NOT edited here.
- **Weapons master** (`weapons-master-20261109.md`): 04P combo column — Spiced Steel locked per §5; D294 durability still unlisted (L19-OQ-09).
- **Decisions log** (`decisions-20261110-user-locks.md`): addendum for this lane's locks.

---

## OPEN QUESTIONS

| # | Question | Status / proposal |
|---|---|---|
| L19-OQ-01 | **Table access (Q1):** does the crafting table follow shop access, or is it open to all in any phase? | PROPOSED §1 Option A (open; C23 + 19s channel is the throttle). User to lock. If Option B, a hack-the-table mechanic must be specced as new work. |
| L19-OQ-02 | **Mystery-box access (Q2):** does the box follow shop access? | PROPOSED §2 Option A (yes — box is a merchant transaction; BAAL-lance flat 40 mid-round, Hacker via hack). User to lock. |
| L19-OQ-03 | **Mid-round box call on TV:** when a BAAL-lance/Hacker uses the box mid-round, does the TV log "Merchant called" (TV file §3.4's mid-round merchant-call line) or stay silent? | OPEN — TV branch (B2-06) owns the trigger-log line. No proposal beyond: treat it like a merchant call, since §2 classifies the box as one. |
| L19-OQ-04 | **D294 shop price:** does Spicy Pocket Sand price at the standard 60 (own-class) / 180 (off-class) when it rotates into the weapon spot, grounding Spiced Steel's pawn at 40/100 via C17? | PROPOSED §5 (yes — rotating spot sells ANY weapon at 60). User to lock. |
| L19-OQ-05 | **Fractional damage rounding:** other-sect Spiced Steel at L1 affinity computes to 18.7 hit / 18.7 per tick (170% × 1.10). Uses are integers (LOCKED); damage rounding is not ruled anywhere. Round down, round to nearest, or keep fractions? | OPEN — needs a general rounding rule, not a Spiced-Steel-only fix. Applies anywhere tier × affinity lands on a fraction. |
| L19-OQ-06 | **Kara's block in Spiced Steel:** if the user prefers §5 Option B (block instead of silence), how long does the block sit on the thrower, and does it survive the throw? | OPEN only if Option B is picked. Option A (recommended) has no block to time. |
| L19-OQ-07 | **Hacker-discount rounding on the box (and the shop):** a full 30s hack on the 40-coin box is 28 coins; mid-hack values are fractional (39.6, 39.2 …). Round to nearest 10, charge exact, or round up? | OPEN — should be locked together with the shop file's open question on whether the hack discount can cut a prohibitive off-class price. This lane invents no rounding rule. |
| L19-OQ-08 | **Buff-table gap (surfaced, not this lane's):** the buff table covers D01–D200 only; D201–D293 rows are missing (decisions log §X). D294's row exists; D292/D293 (Belief 22) have no buff-table rows, so D292 gets no mapping rows either. | OPEN — owned by the buff-table / new-beliefs lanes. Flagged here because §4's rows assume the D294 row (which exists) and nothing else. |
| L19-OQ-09 | **D294 durability:** uses are 3 +1/level (LOCKED standard); the weapons-master durability (throws before break) is unlisted for D294. Uses ≠ durability, so the durability number is still owed. | OPEN — weapons-master owner. |
| L19-OQ-10 | **Salt question (Q3):** does the powder's salt trigger M-01? | PROPOSED §3 Option A (no — M-01 needs a performed COM-08 + weapon combination). User to lock. If Option B, the DoT-vs-ally tie-break must be specced as new work. |
| L19-OQ-11 | **Spiced Steel name/effect (Q5):** lock "Spiced Steel" + spread/DoT/silence-30s (§5 Option A), or pick Option B (Kara block) or C (rename)? | PROPOSED Option A. User to lock. |
| L19-OQ-12 | **D294 mapping rows (Q4):** apply the 11 proposed GENRE-MATCH rows + §36 summary row to the mapping file (totals 1512 → 1523)? | PROPOSED §4. Mapping-file owner applies on lock. Filing question: does D294 extend the file's D01–D200 scope or live in a D201+ addendum? |
