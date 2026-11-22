# Gap Lane 10 — Weapon-Gap Items Fleshed (B2-12) — DRAFT 2026-11-10

**Status: DESIGN DRAFT, NOT user-locked. Nothing in this file is folded into any master, catalogue, buff table, mapping file, or the weapons master. No other file was edited.**
**Scope:** D289 Maccabee Hammer (stands); D290 Communion Wafers, D291 Golden Tablets, D292 Pocket Fentanyl, D293 Used Needle, D294 Spicy Pocket Sand (verify spec, tier, role vs weapons master + buff table); thin-genre draft D261–D286 (verify tiers, x/z, monster-named items, rated-v2 overlaps, Goat Bell D281 vs Goat Horn D116); PROPOSE the fold into the masters — do NOT fold.
**Rule for this file:** every number is marked **LOCKED** (with file + section citation) or **PROPOSED** (with reasoning). No invented prices, URLs, or prayer texts. No downloads. No physical items.

## Sources read in full first

- `weapon-gap-items-20261110.md` (D287/D288/D289 drafts + Belief 22 gap-closed note)
- `thin-genre-new-items-20261110.md` (D261–D286 draft)
- `weapons-master-20261109.md` (belief weapons 01–20 table rows; Beliefs 21/25/26 cross-references only; 05P/06P/07M REMOVED rows)
- `item-buff-table-full-200-20261109.md` (202 rows: D01–D200 + D294 only)
- `new-beliefs-master-20261109.md` (Belief 22 Weapons subsection; Beliefs 21–26 items D201–D260)
- `class-system-beliefs-professions-haunt-math.md` (Belief 4 Sikh item 11 = D294; no D289–D293 anywhere in the file)
- `item-combining-crafting-20261110.md` (§3A combo rows 04P/05P/06P/07M, §3B Belief 22 rows, §5.1–§5.5 new projectiles, §10 all 25 OQ-C RESOLVED)
- `crafting-open-questions-resolved-20261110.md` (§C04, §C15, §C20)
- `decisions-20261110-user-locks.md` (§§I, K, N, O, Z; §75/§111 thin-genre tier record)
- `mystery-box-20261110.md` (§2 pool, §5 flat-40 no-3×)
- `religion-levels-affinity-shop-20261109.md` (shop prices 50/30/40/60/20; rotating weapon spot; pawn formula)
- `common-items-catalogue-20261109.md` (E-lane rule; "no god as both monster and pocket item" rule, line 26; C-14 level rule)
- `item-haunt-mapping-20261110.md` (§0 scope: D01–D200 only; D201–D260 out of scope)
- `rated-master-list-v2-20261109.md` (Hephaestus Hammer repair sketch; Fenrir/Gleipnir mechanic; Talos/Fenrir monster rows)
- `multi-use-followups-20261110.md` (material tags D261–D286, lines 491–516; genre groups G6/G7/G9/G10)
- `numbers-economy-fleshed-20261110.md` (economy anchor 80/round, 260/haunt co-op; exact-value rule §2.3 correction)
- `tripo-prompts-all-assets.md` (grep: no prompt for D262, D289, D290–D294, Goat Bell, Gleipnir, Emet)

## Verification headline (before the detail)

| Item | Where its spec lives today | In weapons master? | In buff table? | In class / new-beliefs file? | Verdict |
|---|---|---|---|---|---|
| D289 Maccabee Hammer | weapon-gap file + crafting §3A/§5.3 | NO — 07M still REMOVED | NO | NO | Spec complete in draft; unfoldered. §1 |
| D290 Communion Wafers | crafting §5.1 + §3A only | NO — 05P still REMOVED | NO | NO | Thin spec (damage only); gaps filled as PROPOSED in §2 |
| D291 Golden Tablets | crafting §5.2 + §3A only | NO — 06P still REMOVED | NO | NO | Thin spec (damage only); gaps filled as PROPOSED in §3 |
| D292 Pocket Fentanyl | new-beliefs Belief 22 + crafting §3B/§5.5 | NO (Beliefs 21–26 are cross-ref only) | NO | YES (new-beliefs) | Mechanics LOCKED, numbers DRAFT. §4 |
| D293 Used Needle | new-beliefs Belief 22 + crafting §3B/§5.5 | NO (cross-ref only) | NO | YES (new-beliefs) | Item LOCKED, ability DRAFT. §5 |
| D294 Spicy Pocket Sand | weapons master 04P + buff table + class file Belief 4 | YES (04P row) | YES (row after D200) | YES (class file item 11) | Fully folded; 2 open flags remain. §6 |
| D261–D286 thin-genre | thin-genre draft + multi-use tags only | NO | NO | NO | Draft verified; fold plan in §9 |
| D287 Offering Plate | weapon-gap file (history) | NO — SUPERSEDED by D290 | NO | NO | Retired number; never reuse. |
| D288 Green Jell-O Mold | weapon-gap file (history) | NO — SUPERSEDED by D291 | NO | NO | Retired number; never reuse. |

**The buff-table gap is bigger than this lane:** the table covers D01–D200 + D294 only (202 rows). D201–D293 rows are missing entirely (decisions log §Z, "PRE-EXISTING GAP SURFACED"). The fold for D261–D294 must ride the same append pass that fills D201–D260, in numeric order — see §9.

**Tier arithmetic used throughout (LOCKED):** C-14 level rule — tier follows weapon level: L1 Basic 100% / L2 Mythology 130% / L3 Belief 150%, 180% on religious match (buff table §C-14 note; decisions log §I; thin-genre file header). Tier × affinity order: tier-first, then affinity, multiplicative, exact values, no rounding (lane brief locked rule; cf. numbers file §2.3 correction — 36 × 110% = 39.6, not 40). Affinity ladder: L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT (new-beliefs master Belief 22 §3-level order; decisions log §O). Uses: base 3, +1 per affinity level (L0 3 / L1 4 / L2 5 / L3 6) LOCKED (buff table header note); uses ≠ durability (weapons-master durability 10/20/30 swings/throws is a different quantity; both stand — buff table header note, uses-mismatch lock). That lock RESOLVES weapon-gap OQ-01: the answer is "both" — uses govern how many times the item's effect fires, durability governs how many swings/throws before the weapon breaks.

---

## §1. D289 Maccabee Hammer — STANDS (verify + flesh)

**Slot:** 07M Jewish melee. **Status:** draft STANDS per crafting spec §5.3 and decisions log §K ("Maccabee Hammer D289 STANDS unless the user says otherwise"). It is the only one of the three weapon-gap drafts not superseded.

### §1.1 Spec as written (weapon-gap file) — verified consistent

- **Type:** Melee. **Level:** L3 Belief — Religious 150%, 180% on religious match (LOCKED level rule; Jewish-owned). **Base damage 20** (×10 rule LOCKED).
- **Tiered (LOCKED-rule arithmetic, pre-affinity):** 20 × 1.5 = **30**; on religious match 20 × 1.8 = **36**. With affinity, tier-first multiplicative exact: L1 affinity 33 / 39.6; L2 affinity 36 / 43.2; L3 affinity 39 / 46.8. (39.6 is exact — do not round to 40; numbers file §2.3 correction.)
- **Effect (primary):** overhead swing, 20 damage in melee range (~1m). **Secondary (rededication):** a hit on a cursed anchor purifies it — clears the curse (Maccabees cleansed/rededicated the Temple). Must strike in melee range, unlike Holy Water's thrown splash.
- **Strong vs:** curse/desecration monsters (Demon, Ghost Curse) and cursed anchors. **Weak vs:** fast/flying monsters.
- **Uses:** 3, +1 per affinity level (L0 3 / L1 4 / L2 5 / L3 6) — LOCKED uses rule.
- **Gesture:** fist grip, overhead swing — existing gesture-taxonomy heavy swing (Pioneer Handcart Wheel D57, Singing Bowl D72). No new gesture invented. No animated/CG hands — the fist is the player's real hand (LOCKED).
- **Learning-curve:** "Maccabee means hammer" — Judah the Hammer retook the Temple at Hanukkah; the hammer that takes a cursed room back is the Hanukkah story itself.
- **Multi-use (as specced in the weapon-gap file):** contextual = the rededication purify itself (item × cursed-anchor context); state change DRAFT — after purifying, the hammerhead glows with oil-light for 10s (cosmetic, Hanukkah oil); universal throw — even spent, thrown as generic stun, monster stunned 2s (LOCKED sound/throw stun is 3s for sound; the 2s generic-throw stun is the multi-use spec's locked value — kept as written, see OQ-L10-09); universal pawn (formula LOCKED, §1.3); hidden slot OPEN — hammer too large for worn clothing (see weapon-gap OQ-06, carried to §10); material tag DRAFT — IRON/STEEL (hammer head; matches multi-use audit tag for crowbar/pipe/wrench/poker/Kara D31).

### §1.2 Gaps filled as PROPOSED (nothing in the draft states these)

- **Durability — PROPOSED: 20 swings.** Reasoning: the surviving heavy-swing melee rows in the weapons master are 20 swings (06M Handcart Wheel D57, 08M Singing Bowl D72 — the exact gesture precedents the draft cites); the only 10-swing melee is 05M Worship Guitar (PROPOSED, no D-number, two-handed). A heavy overhead hammer follows the 20-swing pattern, not the 10-swing one. User to lock.
- **Sanity — PROPOSED: 0 (weapon).** Reasoning: buff-table convention — pure weapons carry sanity 0 (e.g. D271/D272/D274/D282 in the thin-genre draft; D293 needle's row carries no sanity cost); utility effects carry 10. The hammer's purify is a weapon secondary, not a sanity effect. User to lock.
- **Range — PROPOSED: ~1m (arm's reach).** Reasoning: same as 06M/08M melee rows. User to lock.
- **Cooldown — PROPOSED: none stated; no cooldown invented.** The draft gives no cooldown and none is proposed here — the swing is gated by uses + durability only. Flagged, not filled.
- **Combo — LOCKED (Reading A):** Maccabee Hammer D289 + Menorah Candle D65 → Oil-Lit Hammer, 200% same-sect (crafting spec §3A row 07M). The hammer's purify now also lights the anchor — a safe light circle for one phase (the menorah's light). Combo name/effect as written in the crafting spec; not re-derived here.

### §1.3 Shop / pawn / mystery box

- **Shop slot:** OPEN (same open lock as all beliefs — two weapon slots vs rotating slot vs projectile found-only; weapon-gap OQ-09). The weapons-master 07 shop-slot note currently says the Dreidel D63 (07P) is the only Jewish weapon left and 07M is REMOVED — the fold must update that note, not just restore the row. The shop weapon price, if D289 takes a weapon slot, is the DRAFT 60 coins (religion-levels file §7; prices DEFERRED LOCKED until average earnings known — do not re-price).
- **Pawn — LOCKED formula, conditional value:** pawn = 50% of shop price rounded down to nearest 10 (religion-levels file; lane brief LOCKED). IF priced at the DRAFT 60, pawn = **30** (PROPOSED conditional — the 60 itself is DRAFT/deferred, so the 30 inherits that status).
- **Mystery box:** D289 is L3 — EXCLUDED from the box pool under the PROPOSED L3 exclusion (mystery-box §2, OQ-MB-03). No action needed beyond the exclusion holding at fold.

### §1.4 Conflicts checked (not silently picked)

- **Two hammers (D262 vs D289):** Hephaestus Hammer D262 (thin-genre draft, Greek myth, L2, 20 base → 26 tiered, weak-point double 40 on Talos's ankle) vs Maccabee Hammer D289 (Jewish, L3, 20 base → 30/36, purify secondary). Different tier, different belief, different secondary, different fiction. **PROPOSED: keep both.** The 3D-asset lane already checked the Hephaestus Hammer free model — RESOLVED NOT USABLE (paid Store; `3d-assets-gap-fill-20261109.md` §78; `build-outlines-20261110.md`). D262's 3D path at fold is a Tripo prompt, not a free-model search. No Tripo prompt exists yet for either hammer (grep of `tripo-prompts-all-assets.md`: no hits for Hephaestus or Maccabee). See §10 OQ-L10-05.
- **Purify overlap (D289 vs Holy Water D02):** both purify an anchor; D289 is a melee strike, D02 a thrown splash, different beliefs. "Dupes are fine" (A6, cited in weapon-gap OQ-04). **PROPOSED: keep both.** User to confirm — §10 OQ-L10-04.
- **Tier × affinity order (weapon-gap OQ-08):** RESOLVED by the locked tier-first-then-affinity multiplicative exact rule (lane brief). The tiered numbers above use it. No further action.

---

## §2. D290 Communion Wafers — Mega Church projectile (verify + flesh)

**Slot:** 05P. **Status:** PROPOSED new D-number in crafting spec §5.1; SUPERSEDES weapon-gap draft D287 Offering Plate (crafting §5.4; decisions log §K). The plate draft is kept as history in the weapon-gap file, not deleted. D287's number is retired — never reuse.

### §2.1 Spec as written (crafting spec §5.1 + §3A) — verified

- **Item:** Communion Wafers — the player throws communion wafers as projectiles. **Base damage 10** (×10 rule, DRAFT — matches the other belief projectiles). That is the ENTIRE base spec in the crafting file: no uses, tier, gesture, range, sanity, cooldown, secondary, multi-use, or material tag is stated there.
- **Learning-curve (crafting §5.1):** everyone knows a communion wafer is a small flat disc you receive — throwing the disc is the obvious projectile. Satire is the institution (the wafer as ammunition), not the player.
- **Combo — LOCKED (Reading A):** Communion Wafers D290 + Offering Envelope D47 → Tithe Wafers, 200% same-sect (crafting §3A row 05P). A wafer that hits a monster also buys a 20s ceasefire (the envelope's tithe) — damage + grace.
- **Level/tier (derived, LOCKED rule):** belief-owned → L3 Belief, Religious 150%, 180% on religious match. Tiered pre-affinity: 10 → **15** / match **18**. With affinity tier-first exact: L1 16.5 / 19.8; L2 18 / 21.6; L3 19.5 / 23.4.

### §2.2 Gaps filled as PROPOSED (reasoning given; user to lock each)

- **Uses — PROPOSED: 3, +1 per affinity level** (LOCKED uses rule; standard for items without a stated value — buff table header note: "all new items D292/D293/D294 were specced at 3"). A wafer is a consumable handful; 3 uses matches every other belief projectile.
- **Durability — PROPOSED: 20 throws.** Reasoning: the surviving 10-damage projectile rows are 20 throws (07P Dreidel D63, 08P Prayer Flag D75). Wafers are reusable-as-a-weapon in the same sense (a thrown disc, not a consumed powder). Contrast D292/D294 powder (durability OPEN, §4.2/§6.2).
- **Gesture — PROPOSED: fist forward, flat discus throw.** Reasoning: the superseded D287 Offering Plate draft used exactly this gesture (the Khanda Chakram D38 throw taxonomy), and the crafting spec says the wafer IS the disc the church hands out — the plate's throw transfers to the wafer. No new gesture invented.
- **Range — PROPOSED: 2 nodes.** Reasoning: same as Dreidel/Prayer Flag projectile rows.
- **Sanity — PROPOSED: 0 (weapon).** Reasoning: pure-weapon convention (§1.2).
- **Secondary — PROPOSED: none at base.** The crafting spec gives no secondary and none is invented here. D290 is a pure 10-damage throw at base; its ceasefire lives in the Tithe Wafers combo only. If the user wants a base secondary, that is a new call — §10 OQ-L10-06.
- **Material tag — PROPOSED: UNTAGGED.** Reasoning: precedent — D10 Communion Wafer Token is listed UNTAGGED in multi-use-followups ("Edible wafer; no food tag"). The multi-use audit has no FOOD tag (weapon-gap OQ-07, still open for the superseded Jell-O; moot for the projectile now). Do NOT invent a FOOD tag here.
- **Hidden slot — PROPOSED: fits.** Reasoning: wafers are small flat discs; unlike the plate/hammer oversized question (weapon-gap OQ-06), a wafer fits a pocket / hidden slot in worn clothing by size. User to confirm.
- **State change / contextual use — PROPOSED: none specced.** No contextual or state-change effect is invented. The multi-use formula's remaining elements stand: universal throw (2s stun even spent) + universal pawn (see §2.3).

### §2.3 Shop / pawn / mystery box / name collision

- **Shop slot:** OPEN (same lock as §1.3). The weapons-master 05 shop-slot note currently names the Worship Guitar (05M, PROPOSED, no D-number) as the Mega Church weapon and 05P as REMOVED — the fold must update both the row and the note. Price, if it takes a weapon slot, is the DRAFT 60 (deferred — do not re-price).
- **Pawn — LOCKED formula, conditional value:** IF priced at DRAFT 60, pawn = **30** (PROPOSED conditional, same caveat as §1.3).
- **Mystery box:** L3 — EXCLUDED under the PROPOSED L3 exclusion (mystery-box §2).
- **Name near-collision — FLAG, not a verdict:** D10 Communion Wafer Token (Catholic, sanctuary light — place on an anchor to make a safe node, uses 1, buff table row 42) vs D290 Communion Wafers (Mega Church, projectile). Same sacred object, two beliefs, two effects, singular "Wafer Token" vs plural "Wafers". The names are already distinct as written, but a player holding both will see two communion-wafer items with unrelated effects. **PROPOSED: keep both names as written** (renaming a Eucharist item risks worse confusion), and let the fold owner add a one-line disambiguation in each row's "why" text. User to confirm — §10 OQ-L10-07. Respect check: D10's fiction (the host as Christ's body, most sacred thing in the church) is untouched; D290's satire targets the Mega Church institution (wafers as ammunition), not the Catholic Eucharist and not the player — consistent with the satire rule as the crafting spec states it.

---

## §3. D291 Golden Tablets — Mormon projectile (verify + flesh)

**Slot:** 06P. **Status:** PROPOSED new D-number in crafting spec §5.2; SUPERSEDES weapon-gap draft D288 Green Jell-O Mold (crafting §5.4; decisions log §K). The Jell-O vs Missionary Pamphlet open question (weapon-gap OQ-02) is now MOOT for the Mormon projectile. D288's number is retired — never reuse. The Jell-O Mold may survive as a non-weapon item only if the user separately calls for it (crafting §5.4) — not this lane's call.

### §3.1 Spec as written (crafting spec §5.2 + §3A) — verified

- **Item:** Golden Tablets — the player throws the golden tablets as projectiles. **Base damage 10** (DRAFT). That is the entire base spec: no uses, tier, gesture, range, sanity, cooldown, secondary, multi-use, or material tag is stated.
- **User-locked satire (crafting §5.2, recorded as the user gave it):** the tablets are **"really not gold and they're hollow"** — the plates are hollow, not gold. The player just throws them as projectiles. The joke is the claim (golden plates) against the object (hollow, not gold).
- **Combo — LOCKED (Reading A):** Golden Tablets D291 + Family History Chart D54 → Tablets of the Record, 200% same-sect (crafting §3A row 06P). A tablet that hits a monster also reveals which rooms the monster has already visited (the chart's trace).
- **Level/tier (derived, LOCKED rule):** belief-owned → L3 Belief, Religious 150%, 180% on religious match. Tiered pre-affinity: 10 → **15** / match **18**. Affinity exact: L1 16.5 / 19.8; L2 18 / 21.6; L3 19.5 / 23.4.
- **Sacred-text rule honored:** the Book of Mormon Token D52 stays reading-only, never a weapon. The tablets are a thrown object, not a text — no sacred text is weaponized or quoted here. No prayer text is involved.

### §3.2 Gaps filled as PROPOSED

- **Uses — PROPOSED: 3, +1 per affinity level** (same reasoning as §2.2).
- **Durability — PROPOSED: 20 throws.** Reasoning: same Dreidel/Prayer Flag projectile pattern as §2.2. The tablets are thrown and (per the fiction) return to the hand like other reusable thrown weapons; nothing in the spec says they are consumed.
- **Gesture — PROPOSED: fist forward, throw.** Reasoning: standard projectile throw; no new gesture. (The superseded Jell-O draft used an underhand toss; the tablets are flat plates, so the flat discus/overhand throw fits better than the underhand toss — but the gesture is PROPOSED either way, user to lock.)
- **Range — PROPOSED: 2 nodes.** Reasoning: same as §2.2.
- **Sanity — PROPOSED: 0 (weapon).** Reasoning: pure-weapon convention.
- **Secondary — PROPOSED: none at base.** Same as §2.2 — no secondary invented; the room-trace lives in the Tablets of the Record combo only. User to confirm — §10 OQ-L10-06.
- **"Hollow" mechanic — PROPOSED: fiction only, no mechanic.** The hollow/not-gold satire is a joke about the claim, not a stat. No weight, float, or fragility mechanic is invented. If the user wants "hollow" to do something (e.g. the tablet rings, or shatters), that is a new call — §10 OQ-L10-08.
- **Material tag — OPEN, not proposed.** The tablets are "really not gold" and hollow, and their actual material is unstated. Candidates would be METAL (if brass/plate) or UNTAGGED (if the material is deliberately unspecified). **Do not guess** — the fold owner must ask. Carried to §10 OQ-L10-08. Note the contrast: D290's UNTAGGED has a precedent (D10); D291 has none.
- **Hidden slot — OPEN, not proposed.** Tablets are flat plates; size is unstated (palm-sized vs dinner-plate-sized changes the answer). The fold owner must ask. Carried to §10 OQ-L10-08.
- **State change / contextual use — PROPOSED: none specced.** Same as §2.2. Universal throw (2s stun even spent) + universal pawn stand.

### §3.3 Shop / pawn / mystery box

- **Shop slot:** OPEN (same lock as §1.3). The weapons-master 06 shop-slot note currently names the Pioneer Handcart Wheel D57 (06M) as the Mormon weapon and 06P as REMOVED — the fold must update both. Price, if it takes a weapon slot, is the DRAFT 60 (deferred — do not re-price).
- **Pawn — LOCKED formula, conditional value:** IF priced at DRAFT 60, pawn = **30** (PROPOSED conditional).
- **Mystery box:** L3 — EXCLUDED under the PROPOSED L3 exclusion (mystery-box §2).
- **Name check:** no collision — greps for "Golden Tablet" return only the crafting spec and decisions log. Near-miss, NOT a collision: E49 Marduk — Tablet of Destinies (Babylonian, rewrites a Director lie) — a different object, different lane (E), different effect. No rename needed.

---

## §4. D292 Pocket Fentanyl — Belief 22 projectile (verify)

**Slot:** 22P Homeless projectile. **Status:** USER-LOCKED item (user named it — decisions log §O, 2026-11-10 16:17 PST). Full spec in new-beliefs master, Belief 22 Weapons subsection; combos in crafting spec §3B; gap-closed note in weapon-gap file.

### §4.1 Spec as written — verified consistent across all three files

- **Mechanics — USER-LOCKED:** thrown; acts like a SHOTGUN SPREAD + DAMAGE OVER TIME. No DoT mechanic existed in the files before this — it is new (decisions log §O). Spread precedent: 19P Sex Toys basket ("spread them across targets or pile them on one").
- **Spread (DRAFT numbers):** the throw hits up to **3 monsters** in the room in camera view — pellets spread across targets, or pile onto one monster.
- **DoT (DRAFT numbers):** after the hit, the dosed monster takes **10 damage per tick, 3 ticks over 30s** (10s per tick, ×10 rule). **Total per target if all ticks land: 10 hit + 30 DoT = 40** (new-beliefs master; crafting resolution §C20; decisions log §O — all three agree).
- **Damage/uses (DRAFT):** 10 base, 15 tiered (L3), 18 on religious match; 3 uses +1 per affinity level. Affinity exact: L1 16.5 / 19.8; L2 18 / 21.6; L3 19.5 / 23.4.
- **Level/tier (LOCKED rule):** L3 Belief — Religious 150%, 180% on religious match (both Belief 22 weapons).
- **Gesture:** throw — fist forward, phone-forward throwing motion. **Learning-curve:** you throw a pocketful of powder and it spreads like shot — and the dose keeps working after the hit.
- **Multi-use (new-beliefs master):** primary spread + DoT; universal throw (2s stun, even spent) + pawn. **No state change defined** — recorded as a gap, not filled here.
- **Combo — LOCKED (Reading A):** Pocket Fentanyl D292 + Cardboard Sign D211 → Unnoticed Dose, 200% same-sect (crafting §3B). The dosed monster ignores the thrower for the DoT's duration (the sign's unnoticed + the dose).
- **Satire (new-beliefs master, recorded as designed):** played in the same dark-satire register as D218 The Flask and S107 Someone Else's Prescription Bottle — the joke is at the situation, never at the player; recorded as designed, not softened.
- **Art:** Belief 22 art is user-made — the D292/D293 icons are user-made, not AI-generated (decisions log §Z-adjacent AI-assets note; lane brief: Belief 22 art is user-made). AI generation of the two icons stays parked.

### §4.2 Open points on D292 (carried, not resolved)

- **Name reading — OPEN:** dictation said "Pocket Fent (nyal)" — read as Pocket Fentanyl; the user can correct the name if they meant something else (decisions log §O; new-beliefs master). Nothing in this lane changes the reading.
- **DoT numbers — DRAFT, user to lock:** 10/tick × 3 ticks over 30s. See §4.3 for the two scaling questions the files do not answer.
- **Durability — OPEN, recommendation PROPOSED: 10 throws.** Reasoning: the powder is consumed per throw (unlike the reusable Dreidel/Flag discs at 20 throws), and its paired melee D293 is specced at 10 stabs (§5.1) — a 10-count fits the small pocket-carried consumable fiction. BUT the already-folded D294 row (§6.1) puts "3 uses +1/level" in the weapons-master Durability/Ammo column instead of a throw count, so the fold must pick ONE convention for the powder pair (D292/D294): either 10 throws for both, or uses-in-the-column for both. Do not mix them. Carried to §10 OQ-L10-10.
- **Shop slot — OPEN:** which of D219 Dumpster Lid / D292 / D293 sits in the shop weapon slot follows the same open lock as the other beliefs (new-beliefs master Belief 22 shop note; decisions log §O). The weapons master has no Belief 22 table rows — Beliefs 21–26 are cross-references only (§9 step 3).

### §4.3 DoT scaling — two questions the files do not answer (OPEN)

1. **Does tier/affinity scale the DoT ticks, or only the hit?** The files give tiered values for the 10 hit (15/18) and flat 10/tick for the DoT, with no statement linking them. Reading 1 (hit only): religious-match total per target = 18 hit + 30 DoT = **48**. Reading 2 (hit + ticks scale): match total = 18 + 3×18 = **72** per target. No reading is picked here — §10 OQ-L10-11. Note the stakes: at 3 targets, Reading 1 caps a throw at 144 pre-affinity-equivalent damage; Reading 2 caps it at 216 — above the LOCKED boss HP 200 (solo 100). That is why this is a lock question, not a footnote.
2. **Does piling onto one monster multiply the dose?** The 19P precedent says the spread can "pile onto one monster," but no file says whether 3 piled doses mean 3× DoT (90 + 30 hit = 120 on one target, pre-tier) or one dose regardless. §10 OQ-L10-11.

---

## §5. D293 Used Needle — Belief 22 melee (verify)

**Slot:** 22M Homeless melee. **Status:** USER-LOCKED item (user named it — decisions log §O). Full spec in new-beliefs master, Belief 22 Weapons subsection; combo in crafting spec §3B.

### §5.1 Spec as written — verified consistent

- **Type:** Melee. **Damage/uses (DRAFT):** **10 damage, 10 stabs** (the COM-34 Kitchen Knife dagger pattern), **3 uses +1 per affinity level** (LOCKED uses rule). The 10 stabs is the durability figure, stated in the new-beliefs master — uses ≠ durability, both stand (§0).
- **Level/tier (LOCKED rule):** L3 Belief — Religious 150%, 180% on religious match. Tiered: 10 → **15** / match **18**. Affinity exact: L1 16.5 / 19.8; L2 18 / 21.6; L3 19.5 / 23.4.
- **Gesture:** stab forward — phone-forward punching motion, needle held like a knife (the knife rule: super small weapons follow the real hand). No animated/CG hands (LOCKED).
- **Special ability (DRAFT, proposed — the user named the item, not the ability):** **armor-piercing** — the needle is so small and sharp it slips past armor and plate (the bat "bounces off plate"; the needle does not). Learning-curve: a needle is the sharpest thing you own and the smallest — it finds the gap in anything, even plate.
- **Dagger-class: YES** per the multi-use spec's gesture test (vertical thrust/stab, held like a knife) — so it can be a chest key and a lockpick. The lockpick use means inserting a used needle into a lock, which the user can cut (new-beliefs master, recorded as the user's call to make).
- **Multi-use (new-beliefs master):** primary stab; contextual lockpick + chest key; universal throw (2s stun, even spent) + pawn. **No state change defined; hidden slot not stated** — a needle fits a hidden slot by size, but that is PROPOSED here, not specced anywhere: **PROPOSED: fits hidden slot** (smallest weapon in the game). User to confirm.
- **Combo — LOCKED (Reading A):** Used Needle D293 + The Flask D218 → Steady Hand, 200% same-sect (crafting §3B). The flask steadies the hand — the armor-piercing stab cannot miss (the flask's steady hands).
- **Shop slot — OPEN:** D219 vs D292 vs D293 (§4.2). **Art:** user-made (§4.1).

### §5.2 Consistency checks

- **10 damage melee vs 20 damage melee standard:** most belief melee weapons are 20 base (weapons master pattern). D293 is 10 — the same as the belief projectiles. That is as specced (user-named item, DRAFT numbers); the armor-piercing special is what makes a 10-damage melee worth carrying. No change proposed. If the user locks armor-piercing OFF, the 10 damage should be re-checked — §10 OQ-L10-12.
- **Needle as chest key / lockpick vs "no god as pocket item" rule:** not applicable — no god is involved. The dagger-class rule is the multi-use spec's gesture test, applied as written.
- **Satire:** same register note as D292 (§4.1). No softening proposed.

---

## §6. D294 Spicy Pocket Sand — Sikh projectile (verify — the folded one)

**Slot:** 04P. **Status:** USER-LOCKED 2026-11-10, third option — neither Chakram nor Bowl (decisions log §Z LOCK 2; crafting §C20; class file Belief 4 item 11; weapons-master 04P row; buff-table D294 row). The ONLY one of D289–D294 already folded into all three masters.

### §6.1 Spec — verified identical across weapons master, buff table, class file

- **Item:** thrown powder — cayenne pepper + paprika + salt + sand. Acting like the Pocket Fent (D292): shotgun spread (up to 3 monsters in the room in camera view) + DoT (10/tick, 3 ticks over 30s; 40 total per target). **Numbers DRAFT, mirroring D292** (all three files say so).
- **Damage/uses:** 10 base, 15 tiered, 18 on religious match, 3 uses +1/level. Affinity exact: L1 16.5 / 19.8; L2 18 / 21.6; L3 19.5 / 23.4.
- **Level/tier:** L3 Belief (Sikh-owned). **Gesture:** fist forward, throw the powder. **Range:** 2 nodes (weapons-master row). **Cooldown:** 15s (buff-table row: "DoT 30s / 15s cooldown"). **Sanity:** 10 (buff-table row).
- **Strong vs:** grouped monsters (spread hits up to 3) and anything that keeps fighting after the hit (DoT). **Weak vs:** single armored monsters — powder does not crack plate (weapons-master row). Note the contrast with D293: the needle pierces plate, the powder does not — consistent, both as written.
- **Combo — LOCKED (Reading A):** Spicy Pocket Sand D294 + Kara D31 → Spiced Steel, 200% same-sect (crafting §3A row 04P). The powder coats the Kara's steel — spread still hits up to 3, DoT still ticks 10 × 3 over 30s, and the dosed monsters are silenced for the DoT's duration. Combo name/effect DRAFT (derived from the pattern; user to confirm the name).
- **Dispositions (LOCKED):** Khanda Chakram D38 is no longer the 04P projectile — D38 stays as the Khanda Emblem (truth-cut reveal, found item). Langar Bowl D37 stays as-is (shared-meal heal, found item; buff-table effect kept). Kirpan D32 stays the 04M melee and the Sikh shop weapon (weapons-master shop-slot note: KEPT).
- **Buff-table placement:** D294 row sits after D200 (the table's D201–D293 gap is untouched — §9 step 1 must not strand D294 out of order; see §9).

### §6.2 Remaining flags on D294 (carried, not resolved)

- **Salt vs M-01 — OPEN:** the powder contains salt; salt has a material tag + the M-01 rule (salt + weapon → purifying aspect). Whether the powder's salt triggers M-01 is flagged, not resolved (crafting §C20; decisions log §Z). This is the same family as the D279 Salt Circle question (§7.4). §10 OQ-L10-13.
- **Mapping rows — OPEN:** D294 needs mapping rows (genre-match) via the mapping generator — follow-up, not hand-edited (crafting §C20; decisions log §Z). Same generator pass as D261–D293 (§9 step 5).
- **Durability-column convention — OPEN:** the weapons-master 04P row puts "3 uses +1/level" in the Durability/Ammo column, where every other projectile row carries a throw count (20 throws). Either the row is an accepted exception (powder is consumed, uses ARE the ammo) or it needs a throw count (see §4.2 recommendation: 10 throws). The fold owner decides once, for D292 and D294 together. §10 OQ-L10-10.
- **DoT scaling questions — OPEN:** §4.3 applies identically to D294 (same mechanics, same DRAFT numbers). One lock covers both items.
- **Sanity 10 vs weapon convention — NOTED, not flagged as a break:** D294 carries sanity 10 in the buff table while pure weapons are proposed at 0 (§1.2/§2.2). The 10 is as-written in the buff table; the fold must not silently change it. If the user wants a single convention, that is a separate lock — §10 OQ-L10-14.

---

## §7. Thin-genre draft D261–D286 — verification

**Status of the draft:** DRAFT proposal, NOT folded into any master, catalogue, buff table, or mapping file (thin-genre file header; decisions log §75). All numbers DRAFT tunables. This section verifies the draft against the locked rules and the masters; it does not re-decide anything.

### §7.1 Counts — VERIFIED

Existing per-genre counts were re-checked against the buff table (each existing D-number found exactly once):

| Genre | Before | Existing (verified in buff table) | New | After |
|---|---|---|---|---|
| Robots Future | 1 | D135 | 9 (D261–D269) | **10** |
| Vampire / Werewolves | 2 | D13, D124 | 8 (D270–D277) | **10** |
| Fantasy Magic | 5 | D17, D30, D63, D88, D118 | 5 (D278–D282) | **10** |
| Monster / Leviathan | 6 | D06, D11, D57, D99, D190, D199 | 4 (D283–D286) | **10** |

Total 26 new items. No genre left short of 10. **D-number range D261–D286 verified free** (highest before the draft was D260; no collisions with D01–D200, D201–D260, or D287–D294). **No name collides** with an existing D-item, E-item, or common item (thin-genre file's grep check; re-confirmed here for Jonah, Excalibur, Chronos, Hephaestus — no hits outside the draft and the 3D-asset lane's Hephaestus note).

### §7.2 Tier check — ALL 26 PASS the level rule (C-14)

Tier follows weapon level, not D-number (LOCKED, decisions log §I; recorded per-item in decisions log §111). Checked item by item against the draft's Tier column:

- **L3 Belief 150% / 180% on match (6 items — belief-owned):** D261 Golem Emet Scroll (Jewish), D265 Astrolabe (Muslim), D266 Geiger Counter (Atheism/Science), D267 Circuit Breaker (Atheism/Science), D268 Faraday Cage Token (Atheism/Science), D285 Jonah's Prayer (Catholic/Jewish shared). All correct as drafted. The draft's earlier "tier conflict" open lock is RESOLVED (thin-genre OQ-01 → decisions log §I).
- **L2 Mythology 130% (9 items — ancient-myth, no living-belief owner):** D262 Hephaestus Hammer, D263 Talos Bronze Nail, D264 Archimedes Mirror, D269 Hourglass of Chronos, D274 Helios Sun Disk, D275 Gleipnir Chain, D282 Excalibur Token, D284 Thor's Ox-Head Bait, D286 Athena's Shuttle. All correct as drafted.
- **L1 Basic 100% (11 items — plain folk, no belief or myth owner):** D270 Garlic Braid, D271 Wooden Stake, D272 Silver Bullet, D273 Wolfsbane Sprig, D276 Rooster Crow Token, D277 Spilled Seeds Pouch, D278 Cold Iron Nail, D279 Salt Circle, D280 Glass Slipper, D281 Goat Bell, D283 Harpoon. All correct as drafted.
- **Tiered damage (LOCKED-rule arithmetic, pre-affinity):** L2 20 base → 26 (D262, D274, D282); L2 10 base → 13 (D263); L1 30 base → 30 (D271, D283); L1 20 base → 20 (D273, D278); L1 10 base → 10 (D272). No tiered value is stated in the draft for the non-damage items (wards/reveals/lures) — correct, they deal no damage.

### §7.3 ×10 rule + uses check

- **×10 rule (LOCKED):** all damage, durations, cooldowns, sanity, and healing in the draft are multiples of 10 (10/20/30, 1 phase). No 3s/5s/15s numbers introduced; where a haunt win step has its own number (e.g. H10-3's 3s core hold, H7-3's 3s word-removal hold), it is quoted as the haunt's number, not the item's. PASS.
- **Uses (LOCKED standard: base 3, +1/level):** 20 items at base 3. **Exceptions, all stated with a reason in the draft:** base 1 — D263 Talos Bronze Nail (one nail, one Talos), D269 Hourglass of Chronos (stopping time once per haunt is the point), D271 Wooden Stake (one stake, consumed on use), D272 Silver Bullet (one bullet, consumed on use), D285 Jonah's Prayer (one deliverance per haunt); base 2 — D283 Harpoon (two harpoons, thrown weapon, limited stock). Whether the +1/level ladder applies to 1-use and 2-use items is still OPEN (thin-genre OQ-07) — §10 OQ-L10-15. Precedent in the masters: D116 Goat Horn has base uses 2 (buff table), and D94/D164/D176 have base uses 2 with the ladder applied (L0 2 / L1 3 / L2 4 / L3 5 — buff table header note). So a base-2 item WITH the ladder is precedented; a base-1 item with the ladder is not. The fold owner should not assume either way for D263/D269/D271/D272/D285.
- **Sanity:** 10 on utility items, 0 on pure weapons, 20 on D269 Hourglass (once-per-haunt timer stop). All ×10. PASS. Note D269's 20 is the highest sanity figure in the draft — it is the cost of stopping a haunt timer, as drafted.

### §7.4 Item-by-item flags (verification notes, not redesigns)

- **D261 Golem Emet Scroll (Jewish, L3):** command-word shutdown — wipe the word off a machine's forehead/core, one drone or mech shuts down 10s; in H10-3, used on the stunned mech's glowing core, it counts as the win step of removing the core word. NOT a spirit banish (banish does not work on machines — H10-1 rule). **Flag:** the item IS the win step for two haunts (H10-3, H7-3). If a party can enter H10-3/H7-3 without the scroll, the win must still be reachable (the haunt files' own forehead-wipe gesture is the fallback — H7-3's win is "wipe forehead / rub hand above head, 3s hold while down," mapping file §32-adjacent H7-3 intro). The fold owner must confirm with the haunt files that the scroll is a shortcut, not a requirement. §10 OQ-L10-16.
- **D262 Hephaestus Hammer (Greek, L2, 20 dmg → 26):** smash one drone/mech; hit on Talos's ankle pin deals double (40) under the haunt's weak-point rule. **Rated-v2 overlap (thin-genre OQ-05a):** rated v2 sketches this name as "repairs broken door/anchor, restoring 1 phase" — the draft uses it as 20 damage instead. Pick one effect at lock. **PROPOSED: keep the draft's damage effect** (the genre needs a damage weapon; the repair job is not otherwise missing — no haunt win requires a repair), but the repair sketch is the rated-v2 record and must be explicitly superseded, not silently dropped. §10 OQ-L10-17. 3D path: free model NOT USABLE (paid) — Tripo prompt at fold (§1.4).
- **D263 Talos Bronze Nail (Greek, L2, 10 dmg → 13):** pull the pin — Talos cannot charge 10s, takes 10 damage as ichor leaks. Uses 1. See §7.5 (monster-named rule).
- **D264 Archimedes Mirror (Greek, L2):** dazzle — drone blinded, cannot move or target 10s. Light, NOT fire (fire-based counters do not work on metal — H10-1 rule). Correctly drafted around the haunt rule.
- **D265 Astrolabe (Muslim, L3):** reveal — shows the machine core's node in AR for 10s. **Ownership note:** the astrolabe is also a generic medieval instrument; the draft assigns it to Muslim ownership. That assignment is the draft's choice and stands unless the user reassigns it — but if reassigned to folk/myth, its tier changes (L3 → L1/L2). Flagged for the lock, not changed. §10 OQ-L10-18.
- **D266 Geiger Counter (Atheism/Science, L3):** test — clicks tell the group whether a machine is real or a Mimic fake. **Built for H10-2, which is PROVISIONAL (premise unverified)** — thin-genre OQ-06. If H10-2 is rewritten, D266 needs a new home (nearest fit: testing any Director fake, same job as Chemtrail Sample D158). Do not lock D266 against H10-2 yet. §10 OQ-L10-19.
- **D267 Circuit Breaker (Atheism/Science, L3):** cut power to one room — every drone in that room freezes 10s. Room-wide freeze; the draft's cut list records Big Red Button and EMP Pulse as duplicates of this job (first reserves, not added). Correctly deduplicated.
- **D268 Faraday Cage Token (Atheism/Science, L3):** ward — stand inside the cage for one phase, drones cannot sense you. Sanity 0 (worn gear). A ward, not a weapon — tier L3 follows ownership, not damage (it deals none). Correct per the level rule.
- **D269 Hourglass of Chronos (Greek, L2):** freeze the haunt's countdown — timer stops 10s. Uses 1, once per haunt, sanity 20. **Flag:** a timer-stop is the strongest effect in the draft; the once-per-haunt cap is the balance. The haunt-timer rules live in the haunt files/combat file — the fold owner must confirm no haunt rule forbids pausing its timer. §10 OQ-L10-16.
- **D270 Garlic Braid (folk, L1):** ward — vampire cannot enter that room, or bite the wearer, for one phase. Oldest vampire rule; correctly L1.
- **D271 Wooden Stake (folk, L1, 30 dmg):** drive the stake into a vampire — 30 damage, uses 1, consumed on use. **Balance note:** 30 is the highest single-hit damage among the thin-genre items (tied with D283) and above the LOCKED gun/boss damage 20 — but 20 is the gun figure, not a cap on all weapons: the weapons master already has 30-damage items (D138 Rocket Token 30; D164 Storm Lightning re-base 30 DRAFT). 30 is precedented, not a break. Playtest flag, not a lock question. Uses-1 + ladder question applies (§7.3).
- **D272 Silver Bullet (folk, L1, 10 dmg + 10s stun):** silver-stun — werewolf stunned 10s, takes 10 damage. Feeds the H6-C restraint win directly (silver-stun, then hold). **Consistency note:** a 10s stun is longer than the LOCKED sound stun (3s) and the combat stun rule (50 dmg in 5s = 2s) — but those are different mechanics (sound instruments; stun-from-damage), and the H6-C haunt file itself names silver-stun as the win step. Not a break; the fold owner should confirm the 10s duration against the haunt file at fold. §10 OQ-L10-20.
- **D273 Wolfsbane Sprig (folk, L1, 20 dmg):** throw at a werewolf — 20 damage, flees one node. Clean.
- **D274 Helios Sun Disk (Greek, L2, 20 dmg → 26):** flash of sunlight — vampire takes 20 damage, flees one node. Feeds "survive to dawn" (H6-A) and the light win (H6-B). Clean.
- **D275 Gleipnir Chain (Norse, L2):** bind — werewolf held still 10s so teammates can restrain it (feeds H6-C restraint win). **Rated-v2 overlap (thin-genre OQ-05b):** rated v2's Fenrir mechanic has a teammate CUTTING the Gleipnir chain to free a dragged player, while D275 has the player USING the chain to bind the werewolf. Both can coexist (chain binds the wolf; cutting it frees a victim) — the draft's position, accepted here as PROPOSED. Confirm the shared fiction at lock. **Material-tag flag:** multi-use-followups files D275 as IRON/STEEL ("filed as a chain per the draft name; myth says a silken ribbon — flagged §10 NQ-06"). The ribbon-vs-chain filing is the follow-ups lane's open question, not this lane's — carried. §10 OQ-L10-17.
- **D276 Rooster Crow Token (folk, L1):** crow — bat-vampire flees one node, all vampires back off 10s. Clean.
- **D277 Spilled Seeds Pouch (folk, L1):** scatter — vampire must stop and count every seed, frozen 10s. Dracula's counting compulsion (H6-A double). Clean.
- **D278 Cold Iron Nail (folk, L1, 20 dmg):** touch a fairy/changeling with cold iron — 20 damage, true form shows 10s. **Overlap noted in the draft:** the haunt file already names cold iron as the counter via Kara D31 / Kirpan D32; D278 is the dedicated cold-iron item. Intended duplication ("dupes are fine"), not an accident. Clean.
- **D279 Salt Circle (folk, L1):** ward — pour a salt circle at a door, fairy/wizard cannot cross for one phase. Material tag SALT (multi-use-followups line 509). **Flag:** M-01 is "salt + weapon → purifying aspect." D279 IS salt, not salt + weapon — but the fold owner must confirm whether pouring the circle counts as the salt item itself (no M-01 trigger) or as a salt combination (M-01 trigger). Same family as the D294 salt question (§6.2). §10 OQ-L10-13.
- **D280 Glass Slipper (folk, L1):** reveal — slipper only fits the true player; try it on a suspected changeling; if it does not fit, the changeling is exposed to the whole group for 10s. A second, independent changeling test beside Bagua Mirror D81 (the mirror test). Intended duplication. Clean.
- **D281 Goat Bell (folk, L1):** lure — ring the bell, the bridge troll comes looking for goats and leaves your node for one phase. See §7.6 (Goat Bell vs Goat Horn — verdict: keep both).
- **D282 Excalibur Token (Arthurian, L2, 20 dmg → 26):** cut — 20 damage to a magical monster, or cut one spell/binding off a teammate. Clean. Material tag IRON/STEEL (multi-use-followups line 512).
- **D283 Harpoon (folk, L1, 30 dmg):** throw at a sea monster — 30 damage. Strike at the BASE of a tentacle (H7-2 rule — a tip cut regrows in 10s). Uses 2. Same 30-damage note as D271 (§7.4). Material tags IRON/STEEL + WOOD (multi-use-followups line 513).
- **D284 Thor's Ox-Head Bait (Norse, L2):** lure — hang the bait at your anchor; the Leviathan comes to your node for one phase, leaves the floodgates alone. Material tag UNTAGGED ("Bait (meat); no food tag" — multi-use-followups line 514), consistent with the no-FOOD-tag precedent (§2.2). See §7.5 (monster-named rule — the bait is an ox head, not Jormungandr).
- **D285 Jonah's Prayer (Catholic/Jewish shared, L3):** survive — if the Leviathan grabs or swallows you, you are spat out unharmed once. Uses 1, once per haunt. **No prayer text is written anywhere for it** (the thin-genre file gives an effect only) — compliant with the no-prayer-texts rule; the 208 prayers are [USER TO RECORD] via KIRIKO and this item is not one of them. Material tag UNTAGGED ("A prayer; abstract, no object" — multi-use-followups line 515). **Flag:** shared Catholic/Jewish ownership — which belief counts as a "religious match" for the 180%? Both (either player's religion matches), or is one the owner? The draft does not say. §10 OQ-L10-21.
- **D286 Athena's Shuttle (Greek, L2):** unweave — cut one anchor-web free, or unweave one trap off a teammate. Serves the H7-3 win step (cut 3 anchor-webs) directly. Clean.

### §7.5 Monster-named items vs the "no god as both monster and pocket item" rule

**The rule (common-items catalogue line 26, LOCKED as a catalogue rule):** "Gods used as monsters in the game (Camazotz, Fenrir, Jörmungandr, Apep, Tiamat, Minotaur, Golem, Talos) are NOT reused here as items — a god cannot be both the monster and the pocket item in the same haunt."

**What the draft does:** four items touch a monster's name — D261 Golem Emet Scroll (Golem is the H8 monster; H10-3's win is the forehead-wipe rewired to a machine), D263 Talos Bronze Nail (Talos is M37/M32), D275 Gleipnir Chain (Fenrir is M27/M28), D284 Thor's Ox-Head Bait (Jormungandr is M29, the World Serpent Thor fished for). The draft's position (thin-genre OQ-04): these are the monster's *counter / weak point*, not the monster as a pocket item, so the principle is not broken.

**Verification:** the distinction holds item by item — none of the four IS the monster: D261 is the command word (EMET), not the Golem; D263 is the nail sealing Talos's ankle vein (his weak point), not Talos; D275 is the chain that bound Fenrir, not Fenrir; D284 is an ox head (Thor's bait), not Jormungandr. In each case the player holds the thing that *defeats* the monster, which is the normal shape of a counter-item (cf. D278 Cold Iron Nail vs the Sidhe; the stake vs Dracula). **PROPOSED: accept the draft's reading — the four stand — with the rule reworded at fold to say what it means:** "a god used as a monster is not reused as a *playable* item (you do not carry the monster); its counter, weak point, or binding may be an item." The rewording is PROPOSED, not locked — the user should confirm, since the same argument could be read the other way (thin-genre OQ-04's own caveat). **One boundary:** the rewording must NOT extend to the monster itself as a summon or ally — nothing in this draft does that, and nothing should. §10 OQ-L10-22.

**Rated-v2 cross-check:** Talos appears as M32 (stone guardian) and M37 (android); Fenrir as M27/M28; Jormungandr as M29 (rated v2 lines 471, 533, 538). The draft's haunt assignments (D263 → H10-1/H7-3; D275 → H6-C; D284 → H7-1; D261 → H10-1/H10-3/H7-3) match the monsters' haunts. No mismatch found.

### §7.6 Goat Bell D281 vs Goat Horn D116 — VERDICT: KEEP BOTH (PROPOSED)

- **D116 Goat Horn (Satanism, buff table row 148):** lure — blow the horn, a loud call pulls the monster **TO your node**, away from your teammates. Uses 2, Instant, CD 20s, sanity **15** (see note below). Genre Slasher Killer/Demon, A1/A2. Roaming monster.
- **D281 Goat Bell (folk, L1, thin-genre draft):** lure — ring the bell, the bridge troll comes looking for goats and **LEAVES your node** for one phase. Uses 3, 1 phase / 20s, sanity 10. Haunt H9-3 (bridge troll, double).
- **Differences (four, not one):** (1) **Direction is opposite** — the Horn pulls the monster onto the blower (self-risk, tanking); the Bell sends the troll away from the ringer (safe lure, misdirection). The thin-genre file's "different sound, different fiction" understates this: they are opposite tactical moves. (2) **Target scope** — Horn: any roaming monster; Bell: the H9-3 bridge troll specifically (goats fiction). (3) **Belief** — Horn is Satanism-owned (L3); Bell is folk (L1). (4) **Fiction** — horn blast vs dinner bell / Three Billy Goats Gruff trip-trap.
- **PROPOSED: keep both.** The overlap is the word "goat" and the lure family, not the effect. Cutting D281 would remove H9-3's only dedicated troll lure; cutting D116 would remove the game's self-sacrifice lure. If the user wants less similarity, the cheaper fix is a D281 rename (e.g. "Billy Goats' Bell" — PROPOSED as an option only, not applied), not a cut.
- **Pre-existing anomaly flagged for the fold owner (do NOT change here):** D116's sanity is **15**, a non-×10 value in the buff table. It predates this lane and is out of scope to change. When the fold reconciles D281 (sanity 10), verify whether D116's 15 stands as a grandfathered value or gets corrected — do not silently "fix" it in the fold pass. §10 OQ-L10-23.

### §7.7 x/z values — NOT SET for D261–D286 (same gap as D201–D260)

No haunt-math x (item) or z (second item) values are set for any of D261–D286 (thin-genre OQ-03). Same open lock as D201–D260 in the new-beliefs master. No new item can roll a haunt until values are assigned. **PROPOSED: the math owner assigns them, or confirms a rule (e.g. sequential values continuing from D260)** — the thin-genre file's own suggestion, carried forward. This gates the mapping fold (§9 step 5), not the buff-table fold. §10 OQ-L10-24.

### §7.8 E-lane question — CORRECTION to the draft's suggestion

Thin-genre OQ-02 asks whether the 9 myth-anchored D-items (D262, D263, D264, D269, D274, D275, D282, D284, D286) stay on D-numbers or move to the E-lane "E31+" when that lane opens. **Correction:** E31–E66 are already taken — the catalogue's Part 1 counts are "36 gods added, E31–E66, 3 per pantheon × 12 pantheons. Zero dupes with E01–E30" (common-items-catalogue line 67). There is no free E31+ range; any move would be E67+, and renumbering would break the multi-use tag rows (multi-use-followups lines 491–516) and genre groups (G6/G7/G9/G10) that already cite the D-numbers, plus the decisions-log tier record (§111). **PROPOSED: keep all 9 on their D-numbers.** The D-number is the item's identity; the E-lane is the pantheon pool, and these 9 are genre items that happen to be myth-anchored, not pantheon-pool items. User to lock. §10 OQ-L10-25.

### §7.9 What the multi-use follow-ups lane already did (do not redo)

Material tags for ALL 26 thin-genre items are already assigned in multi-use-followups lines 491–516: D261 PAPER, D262 IRON/STEEL, D263 METAL (bronze = metal, not iron/steel), D264 GLASS, D265 METAL, D266 UNTAGGED (electronic, mixed materials), D267 UNTAGGED (electrical, mixed), D268 METAL, D269 GLASS, D270 HERB, D271 WOOD, D272 SILVER, D273 HERB, D274 METAL, D275 IRON/STEEL (flagged NQ-06: myth says silken ribbon), D276 UNTAGGED (a crow is a sound, no object), D277 HERB + CLOTH, D278 IRON/STEEL, D279 SALT, D280 GLASS, D281 METAL, D282 IRON/STEEL, D283 IRON/STEEL + WOOD, D284 UNTAGGED (bait/meat, no food tag), D285 UNTAGGED (abstract), D286 WOOD. The fold must NOT re-tag them — it must carry these tags forward and resolve only the flagged NQ-06 (D275 ribbon vs chain). **Check item for the fold owner:** the genre-group lists in the same file (G6/G7/G9/G10, lines 640–644) omit 7 thin-genre items — D263, D264, D266, D269 absent from G10 Robots; D275, D276, D277 absent from G6 Vampire — while G7 Leviathan and G9 Fantasy list all of theirs. Verify whether those lists are capped examples or omissions before the fold treats them as complete. (Not resolved here — the lists are not this lane's file.)

### §7.10 3D assets — no prompts, one known dead end

- **No Tripo prompt exists** for any of D261–D286, D289, D290–D294 (grep of `tripo-prompts-all-assets.md`: no hits). Same sequencing as D201–D260 — prompts and model search come after the list locks, not in this file (thin-genre OQ-09). The 504 Tripo prompts are canonical for 3D; free models are variations (lane brief).
- **Hephaestus Hammer D262:** the free-model path is already closed — RESOLVED NOT USABLE, paid Store (`3d-assets-gap-fill-20261109.md`). Tripo prompt is the path at fold.
- **AI horror assets are PARKED** (lane brief) — do not generate, buy, or bundle. Belief 22 art (D292/D293 icons) is user-made, the one exception.

---

## §8. Mystery-box and shop consequences of the fold

- **L3 exclusion (PROPOSED, mystery-box §2, OQ-MB-03):** D289, D290, D291, D292, D293, D294 are all L3 belief weapons — ALL EXCLUDED from the box pool. The thin-genre L3 items are likewise excluded: D261, D265, D266, D267, D268, D285 (6 items). Nothing in this lane changes the exclusion proposal; the fold must apply it mechanically.
- **Thin-genre L1/L2 items ENTER the pool if folded:** the box pool is (a) ALL weapons except L3 (+ except Block Glock, L3) and (b) ALL useful items except light/spent. The 20 L1/L2 thin-genre items split across (a) and (b) by whether they are weapons (D262, D271, D272, D273, D274, D278, D282, D283 are weapons; the wards/reveals/lures/binds fall in (b) as useful items — the fold owner must classify each, not assume). **The mystery-box file's pool counts ("weapons ~90, useful items ~40") predate this fold and will be wrong after it — PROPOSED: the fold owner recomputes the counts and updates mystery-box §2.** The 40-coin cost (PROPOSED, 0.5 co-op rounds at the 80/round anchor) is unaffected — the cost is per use, not per pool size.
- **Shop rotation pool:** the rotating weapon spot draws from ANY weapon (religion-levels file, LOCKED rotation pool). Once D289–D291 enter the weapons master, they enter the rotation pool automatically — including appearing off-class at the 3× single multiplier (LOCKED). The fold owner must confirm that is intended for the three restored rows (it follows from the locked pool rule; no separate lock needed unless the user objects).
- **Pawn values (LOCKED formula, conditional on DRAFT prices):** any of D289–D294 priced at the DRAFT weapon 60 pawns for 30 (50% rounded down to nearest 10). Thin-genre weapons have no shop price set (they are found/genre items, not shop loadout items, unless the user puts one in the shop) — no pawn value is proposed for them here.

---

## §9. FOLD PLAN (proposed — do NOT fold; this file folds nothing)

Order matters. Each step lists what must be checked FIRST; a step does not start until its checks pass.

### Step 0 — Locks first (user; gates everything below)
Lock the §10 questions marked GATE: OQ-L10-17 (Hephaestus repair vs damage), OQ-L10-22 (monster-named rule rewording), OQ-L10-25 (E-lane: keep D-numbers), OQ-L10-15 (affinity ladder on 1-/2-use items), OQ-L10-11 (DoT tier scaling + pile-on). Everything else in the fold can proceed as DRAFT, but a fold that bakes in the wrong answer on any of these five has to be re-done. The remaining §10 questions can ride the fold as flagged items.

### Step 1 — Buff table (`item-buff-table-full-200-20261109.md`) — FIRST file, numeric order
1. **Check first:** the D201–D260 append pass (new-beliefs items) — it owns the same file and the same numeric gap. Coordinate so the appends land in ONE numeric sequence: D201–D260, then D261–D286, then D289–D294. D287/D288 are SKIPPED (retired numbers — never reuse, never renumber around them). D294's existing row (after D200) must be MOVED into numeric position, not duplicated — the table currently has D294 out of order because it was appended before the gap was filled.
2. **Rows to add (33):** D261–D286 (26 rows, draft effects verbatim — tier column in C-14 level terms L1/L2/L3, uses base 3 with the §7.3 exceptions stated, sanity as drafted, material tag carried from multi-use-followups §7.9); D289 (row from §1: 20 dmg, purify secondary, uses 3+1/level, sanity 0 PROPOSED); D290 (row from §2: 10 dmg, no secondary, uses 3+1/level, sanity 0 PROPOSED, UNTAGGED); D291 (row from §3: 10 dmg, no secondary, uses 3+1/level, sanity 0 PROPOSED, material tag OPEN — leave the tag cell OPEN, do not guess); D292 (row from §4: spread + DoT, uses 3+1/level); D293 (row from §5: 10 dmg, 10 stabs, armor-piercing DRAFT, dagger-class YES).
3. **Do NOT add:** D287/D288 (retired); any Tripo prompt; any price.
4. **Verify after:** row count 202 + 33 = 235 rows (200 + D294 moved + 33 new — recount, do not trust this arithmetic blindly); every D-number D201–D294 appears exactly once except retired D287/D288, which appear nowhere as live rows.

### Step 2 — Weapons master (`weapons-master-20261109.md`) — SECOND
1. **Check first:** the open-lock list (§10 of the weapons master) — the fold must not silently resolve any open lock except by carrying the §10 questions forward.
2. **Restore three rows in place (do not delete the REMOVED history — replace the REMOVED row content, keeping a one-line history note):** 05P ← D290 Communion Wafers (20 throws PROPOSED, 2 nodes, fist-forward flat discus throw, 10 dmg, no secondary); 06P ← D291 Golden Tablets (20 throws PROPOSED, 2 nodes, fist-forward throw, 10 dmg, no secondary); 07M ← D289 Maccabee Hammer (20 swings PROPOSED, ~1m, fist-grip overhead swing, 20 dmg + purify secondary). Each row carries its §3A combo in the combo column (Tithe Wafers / Tablets of the Record / Oil-Lit Hammer — crafting spec §11 already lists the combo column as a weapons-master change).
3. **Update the three shop-slot notes** (05: Worship Guitar stays the shop weapon OR D290 takes it — the open slot lock decides; 06: Handcart Wheel stays OR D291 takes it; 07: Dreidel stays OR D289 takes it). Do not pick a winner in the fold — carry the open lock.
4. **Add a Belief 22 cross-reference section** (NOT table rows — Beliefs 21–26 are cross-references only, per the master's existing §§260/267 pattern): 22M D293 (10 dmg, 10 stabs, armor-piercing DRAFT, dagger-class YES), 22P D292 (spread + DoT DRAFT numbers). Point to the new-beliefs master as the spec home.
5. **Decide the D292/D294 durability-column convention once** (OQ-L10-10): either 10 throws for both powder weapons, or uses-in-the-column for both. Update the 04P row to match.
6. **Verify after:** active belief weapons 37 → 40 (05P/06P/07M restored); no ID dupes; the REMOVED-row history for D43/D59/D60/D64 is preserved.

### Step 3 — Class file + new-beliefs master — THIRD (thin-genre items do NOT go here)
1. **Check first:** the class file holds Beliefs 1–20 (D01–D200); the new-beliefs master holds Beliefs 21–26 (D201–D260). D261–D286 are GENRE items, not belief items (except the 6 L3-owned ones, which are belief-owned but slotless — they have no M/P weapon slot and no belief section to join). **PROPOSED: do not add D261–D286 to either file's belief sections.** Their homes are the buff table (Step 1), the mapping (Step 5), and the catalogue genre groups (Step 4). The 6 L3-owned thin-genre items keep their belief attribution in the buff-table row only.
2. **Class file:** add D294's Belief 4 item 11 — ALREADY DONE (class file line 56). No further class-file change in this fold. D289–D291 need no class-file rows (their belief sections' item lists D41–D70 are the buff-table items, and the weapons master is the weapon home — the class file's weapon discussion lives in the weapons master).
3. **New-beliefs master:** no change — Belief 22's spec is already complete there. (If the fold owner finds the Belief 22 shop-sketch note stale after Step 2's cross-reference, update the pointer only.)

### Step 4 — Common-items catalogue genre groups + multi-use follow-ups — FOURTH
1. **Check first:** multi-use tags are already assigned (§7.9) — carry, do not re-tag. Resolve only NQ-06 (D275 ribbon vs chain).
2. **Catalogue:** add D261–D286 to the genre-group lists the catalogue uses for thin-genre counts (Robots/Vampire/Fantasy/Leviathan), so the "10 per genre" counts are verifiable in the catalogue itself. D289–D294 do not join genre groups (they are belief weapons).
3. **Verify the G6/G10 omissions** (§7.9) before treating the multi-use genre lists as complete — capped examples or omissions, one answer, recorded in the fold note.

### Step 5 — Mapping (`item-haunt-mapping-20261110.md` + generator) — FIFTH, gated on x/z
1. **Check first:** x/z values must exist (OQ-L10-24) — the math owner assigns them or confirms the sequential rule. WITHOUT x/z, no item can roll a haunt; do not hand-write mapping rows to work around missing x/z.
2. **Generator pass (not hand-edited):** D261–D286 genre-match rows (using the draft's Haunt(s) column as the seed — HAUNT-SPECIFIC where the haunt file names the mechanic, e.g. D261/H10-3 word-removal, D263/H10-1 ankle pin, D272/H6-C silver-stun, D275/H6-C restraint, D286/H7-3 anchor-webs; GENRE-MATCH elsewhere, labelled as inference per the mapping file §0.3); D289–D294 genre-match rows (D294's are already flagged as a generator follow-up in crafting §C20 — same pass). D292/D293 need genre attribution for the match — Belief 22's genre column in the new-beliefs master is the source; if it is blank, the math/mapping owner asks, the fold does not guess.
3. **H10-2 caveat:** D266's rows against H10-2 stay PROVISIONAL (OQ-L10-19) until H10-2 is verified.
4. **Verify after:** the mapping file's scope note (§0.1) is updated — D201–D294 are no longer "out of scope" once this pass lands; the 34-haunt count (mapping §0.2 correction) is unchanged by this fold.

### Step 6 — Shop / mystery-box / TV files — LAST, smallest touch
1. **Shop file (`religion-levels-affinity-shop-20261109.md`):** add D289–D291 to the rotating-weapon-pool note (they enter the ANY-weapon pool automatically — confirm, don't re-decide); record the Belief 22 shop-slot open lock (D219 vs D292 vs D293) if not already there. NO price changes (prices DEFERRED LOCKED).
2. **Mystery-box file:** recompute pool counts (§8) after Steps 1–2 land; confirm the L3 exclusion covers D261/D265/D266/D267/D268/D285 + D289–D294. No mechanic change.
3. **TV app file:** no change in this fold (B2-06 owns the TV-room layout; the three anchors are already locked).
4. **Tripo prompts (`tripo-prompts-all-assets.md`):** AFTER the list locks — prompts for D261–D286, D289, D290, D291 (D292/D293 icons are user-made; D294 needs a prompt too — no prompt found for it either). Free-model search is NOT the path for D262 (paid/NOT USABLE). This step is sequenced after lock, not in the fold pass (thin-genre OQ-09).

---

## §10. OPEN QUESTIONS

- **OQ-L10-01 — D290/D291 shop slots (GATE for Step 2 §3):** do D290/D291/D289 take their belief's shop weapon slot (05P/06P/07M as the shop weapon), the rotating weapon spot, or are projectiles/melee found-only? Same open lock as the other beliefs (weapon-gap OQ-09; new-beliefs Belief 22 note). The fold must not pick a winner.
- **OQ-L10-02 — D292/D293 shop slot:** which of D219 Dumpster Lid / D292 / D293 sits in Belief 22's shop weapon slot? (New-beliefs master; decisions log §O.)
- **OQ-L10-03 — D290/D291 durability (PROPOSED 20 throws):** confirm 20 throws, or a different count? The 20-throw pattern is the Dreidel/Prayer Flag precedent (§2.2/§3.2).
- **OQ-L10-04 — Hammer purify vs Holy Water purify:** D289's rededication purify overlaps Holy Water D02's purify-one-anchor. Keep both under "dupes are fine" (different range: melee strike vs thrown splash, different belief), or give D289 a different secondary? (Weapon-gap OQ-04, carried.)
- **OQ-L10-05 — Two hammers:** Hephaestus D262 (L2, 20 dmg, weak-point double) vs Maccabee D289 (L3, 20 dmg, purify). PROPOSED keep both (§1.4). Confirm at lock, and confirm the Tripo-prompt path for both (no prompts exist; D262's free model is paid/NOT USABLE).
- **OQ-L10-06 — D290/D291 base secondary:** none specced (pure 10-damage throws at base; ceasefire/room-trace live in the combos only). Confirm pure-damage, or add a base secondary for one or both?
- **OQ-L10-07 — D290 vs D10 name collision:** Communion Wafers D290 (Mega Church projectile) vs Communion Wafer Token D10 (Catholic sanctuary light). PROPOSED keep both names with a disambiguation line in each row (§2.3). Confirm, or rename one?
- **OQ-L10-08 — D291 material + hidden slot + "hollow":** what are the tablets made of (material tag — METAL or UNTAGGED)? What size are they (hidden slot — fits or not)? Does "hollow" do anything mechanical, or is it fiction only (PROPOSED: fiction only)? All three unstated in the crafting spec.
- **OQ-L10-09 — Generic-throw stun 2s vs sound stun 3s:** the multi-use spec's universal throw stuns 2s (even spent); the LOCKED sound stun is 3s. Both values are as-written in their files and are different mechanics (thrown item vs sound instrument) — confirm no harmonisation is wanted, or lock one number for both.
- **OQ-L10-10 — Powder durability convention (GATE for Step 2 §5):** D292/D294 — 10 throws each (PROPOSED, §4.2), or keep D294's existing "3 uses +1/level" in the Durability/Ammo column and mirror it for D292? One convention for both; do not mix.
- **OQ-L10-11 — DoT scaling + pile-on (GATE):** does tier/affinity scale the D292/D294 DoT ticks or only the hit (48 vs 72 per target on religious match)? Does piling all 3 doses onto one monster multiply the DoT (up to 120 pre-tier on one target)? One lock covers both powder items. Note the boss-HP stakes (§4.3).
- **OQ-L10-12 — D293 armor-piercing:** the user named the item, not the ability — lock armor-piercing ON or OFF? If OFF, re-check the 10-damage melee (below the 20-damage melee standard).
- **OQ-L10-13 — Salt vs M-01 (D294 + D279):** does the salt in Spicy Pocket Sand D294 trigger the M-01 rule (salt + weapon → purifying aspect)? Does pouring a Salt Circle D279 trigger M-01 on itself? One ruling for the salt family, or two (powder vs circle)?
- **OQ-L10-14 — Sanity convention for weapons:** D294 carries sanity 10 in the buff table; pure weapons are proposed at 0 in this lane (§1.2/§2.2). Does D294's 10 stand as written, or is there one convention? Do not silently change D294 in the fold.
- **OQ-L10-15 — Affinity ladder on 1-/2-use items (GATE):** does +1/level apply to D263/D269/D271/D272/D285 (base 1) and D283 (base 2)? Base-2 WITH the ladder is precedented (D94/D164/D176; D116); base-1 with the ladder is not. (Thin-genre OQ-07, carried.)
- **OQ-L10-16 — Win-step items (D261/D269):** D261 is the H10-3/H7-3 win step (word removal); D269 stops the H10-3 countdown. Confirm the haunt files let a party win WITHOUT these items (gesture fallback / timer rules), so they are shortcuts, not requirements.
- **OQ-L10-17 — Rated-v2 overlaps (GATE):** (a) Hephaestus Hammer D262 — draft's 20 damage vs rated v2's "repairs broken door/anchor, restoring 1 phase." Pick one; PROPOSED damage (§7.4). (b) Gleipnir D275 — bind-the-wolf vs rated v2's cut-the-chain-to-free-a-victim. PROPOSED both coexist (§7.4). Also resolve the multi-use NQ-06 filing (silken ribbon vs IRON/STEEL chain).
- **OQ-L10-18 — D265 Astrolabe ownership:** the draft assigns the astrolabe to Muslim (L3). Confirm the assignment, or reassign to folk/myth (which changes its tier to L1/L2).
- **OQ-L10-19 — D266 Geiger Counter vs provisional H10-2:** H10-2 (Mimic machine #85) is premise-unverified. Do not lock D266 against it yet; confirm its fallback home (any Director fake, same job as Chemtrail Sample D158) if H10-2 is rewritten. (Thin-genre OQ-06, carried.)
- **OQ-L10-20 — D272 Silver Bullet 10s stun:** confirm the 10s stun against the haunt file (H6-C names silver-stun as the win step) and against the 3s sound stun / 2s damage stun — same family as OQ-L10-09, different item.
- **OQ-L10-21 — D285 Jonah's Prayer shared ownership:** Catholic/Jewish shared — which belief counts as a religious match for the 180%? Both, or one owner? Also confirm D285 is not one of the 208 [USER TO RECORD] prayers (no prayer text is written for it anywhere — effect only).
- **OQ-L10-22 — Monster-named rule rewording (GATE):** accept the draft's "counter/weak point, not the monster" reading for D261/D263/D275/D284 and reword the catalogue rule to say so (PROPOSED rewording in §7.5), or hold the rule as written (which would cut all four)? The user confirms; the fold does not.
- **OQ-L10-23 — D116 Goat Horn sanity 15:** pre-existing non-×10 value in the buff table. Confirm it stands grandfathered, or correct it — when the fold reconciles D281. Do not silently change it.
- **OQ-L10-24 — Haunt-math x/z values (GATE for Step 5):** none set for D261–D294 (same gap as D201–D260). Math owner assigns them, or confirms a rule (e.g. sequential from D260). Who assigns, and when?
- **OQ-L10-25 — E-lane (GATE):** keep the 9 myth-anchored thin-genre items on D-numbers (PROPOSED, §7.8 — E31–E66 are already taken, so "E31+" is not a free range), or move them to E67+? User to lock.
- **OQ-L10-26 — Oversized hidden slot (weapon-gap OQ-06, carried):** Offering Plate (superseded, moot) and Maccabee Hammer D289 likely do not fit a hidden slot in worn clothing. Are oversized weapons exempt from the hidden slot, or does the hidden slot only ever hold small items by definition? D290 (PROPOSED fits) and D293 (PROPOSED fits) assume small items fit; D291 is OPEN pending size (OQ-L10-08).
- **OQ-L10-27 — Affinity on L1/L2 items:** the affinity ladder is stated per belief level. L1 folk and L2 myth items have no belief owner — does any affinity apply to them, and if so, whose level (the holder's own belief level)? The draft gives tiered values only, no affinity values, for all 20 L1/L2 items. The fold owner must ask before computing affinity-adjusted damage for D262/D271/D274/D278/D282/D283 and the rest.
- **OQ-L10-28 — D290/D291 Tripo + D294 prompt:** no Tripo prompt exists for D261–D294. After lock, who authors them (same sequencing as D201–D260)? D292/D293 icons are user-made and need no prompt.
