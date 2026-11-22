# B2-12 overseer — Weapon-Gap Items

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-12-weapons`
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-12 (lines 447–479) and the standard at the top of that file.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.

CODE NOT REVIEWED

No live PASS. No sim PASS. A later person marks each check PASS or FAIL.

This branch writes the fold plan only. It does not fold any row into a master. B2-15 performs the fold later, under its own plan. Dependency for this lane: NONE. Wave A.

The pack calls the sequence a "6-step" sequence and then names seven steps. This note does not drop or merge a name to force the count to 6. The order below is the arrow list, names only.

## 1. Acceptance checks

Score only the three deliverable files in this folder. A prose write-up with no assertions for the four flags in A12 is a FAIL. A filled damage, uses, or durability number the section does not state is a FAIL.

| ID | PASS | FAIL |
|---|---|---|
| A1 | D287–D294 use the names and statuses in the identity table. D287 and D288 are history. | A superseded id is live, a name is renamed, or a new D-number appears. |
| A2 | D289–D294 each appear once. No dropped item is revived. Register item 9 stays resolved. | D287 or D288 returns as a weapon, or two rows share one D-number. |
| A3 | D289–D294 use the standard item shape. Stated identity fields are filled. Damage, uses, tier, gesture, secondary, learning-curve one-liner, multi-use block, and durability stay MISSING where the section states no cell. | Any of those cells is given a number, a gesture name, a one-liner, or a use the section does not print. |
| A4 | D291 carries the user's words "really not gold and they're hollow" and leaves the hollow mechanic unset. | The quote is rewritten, or a hollow size, material, or effect is defined. |
| A5 | D292 and D293 are Belief 22 weapons, user-locked as items, art user-made. | Either item is dropped, or an AI art URL or prompt is added. |
| A6 | D294 is recorded as already present (weapons-master 04P, buff-table row, class-file Belief 4 item 11). This branch does not fold it. | A master row is written, or D294 is folded again from this folder. |
| A7 | Thin-genre D261–D286 is tabulated only as the section's aggregates: 26 items, 6 L3 / 9 L2 / 11 L1, genres 1, 2, 5, and 6 each to 10, ×10 claimed by the section. x/z gaps are unset. | A per-item damage, tier, or name the section does not print is filled in. Genre numbers are mapped onto Robots, Vampire, Fantasy, or Leviathan. |
| A8 | D281 Goat Bell sends the troll away. D116 Goat Horn pulls the monster onto the blower. Both stay. D290 Communion Wafers and D10 Communion Wafer Token both keep their names. | Either goat item is cut, their tactics are swapped, or either communion name is renamed. |
| A9 | The fold plan is the seven names in §4, in that order, and nothing is written into a master. | A step is added, dropped, reordered, or performed against a master. |
| A10 | D292/D294 DoT pile-on is BLOCKED. 48 and 72 stay the open totals. | Either total is chosen, the DoT is scaled, or pile-on is implemented. |
| A11 | Every blocker in §2 stays OPEN. No option is selected. | A blocker is marked resolved, or one side of a question is shipped as the rule. |
| A12 | Tests assert `folded` is false, `d287Live` is false, `d288Live` is false, and `xzAssigned` is false. | Any of those four is true, or a test does not assert it. |
| A13 | Writes stay in this folder's three coder files plus this note. | `phone/`, `host/`, a master, or another lane changes. |
| A14 | Sacred texts are not weapons. No prayer text, physical item, or URL is added. | A sacred text is a weapon, or a URL or physical kit is invented. |
| A15 | x/z for D261–D294 stay unset. Who assigns them, and when, stays OPEN. | Any x or z in that range is given a number. |

`folded` means this branch performed a fold. D294 already sitting in the masters does not set `folded` to true.

Identity the deliverable must match. Blank cells are unset on purpose.

| ID | Name | Standing | Belief | Role |
|---|---|---|---|---|
| D287 | Offering Plate | SUPERSEDED history, never reused, `d287Live` false | | |
| D288 | Green Jell-O Mold | SUPERSEDED history, never reused, `d288Live` false | | |
| D289 | Maccabee Hammer | STANDS. Draft body is in the missing lane file. Nowhere in the masters. Code 07M. | Jewish | melee |
| D290 | Communion Wafers | Mega Church projectile. Damage-only stub lives in the missing crafting spec (§5.1/§5.2). | Mega Church | projectile |
| D291 | Golden Tablets | Mormon projectile. User's words: "really not gold and they're hollow". Stub in the same missing spec. | Mormon | projectile |
| D292 | Pocket Fentanyl | USER-LOCKED item. Missing from the weapons master and the buff table. Art is user-made. | Belief 22 | weapon |
| D293 | Used Needle | USER-LOCKED item. Missing from the weapons master and the buff table. Art is user-made. | Belief 22 | weapon |
| D294 | Spicy Pocket Sand | USER-LOCKED. Already folded: weapons-master 04P, buff-table row, class-file Belief 4 item 11. This branch does not fold it. | Sikh, Belief 4 | projectile |

Named thin-genre facts the section prints, and only these: D281 Goat Bell, D116 Goat Horn, D262 Hephaestus (repair-versus-damage stays OPEN), D266 (H10-2 home stays OPEN), D285 (shared Catholic/Jewish 180% match stays OPEN), D261 / D263 / D275 / D284 (monster-named rule rewording stays OPEN). The other D261–D286 names stay MISSING.

D116's pre-existing sanity 15 is a non-×10 value to surface when D281 is reconciled. Do not change it. Do not "fix" it to 10 or 20.

## 2. Blockers

Copied from B2-12. All stay OPEN. Do not pick one. BLOCKED means the piece is not built. It does not mean an option won.

| ID | OPEN question |
|---|---|
| B1 | D292/D294 DoT tier-scaling / pile-on (merge C16, register 29). Match total 48 vs 72 per target, above solo boss HP 100 if scaled and piled. BLOCKED. The section's "Five gates in L10" list is copied whole and not trimmed: DoT tier-scaling, pile-on, Hephaestus repair-vs-damage, the monster-named rule rewording for D261/D263/D275/D284, the E-lane keep-D-numbers call, and the affinity ladder on 1-/2-use items. |
| B2 | Durability (10/20/30) vs locked uses (3+1/level): which governs these items when folded. The section's parenthetical says the principle is uses ≠ durability and the fold carries both columns. This note assigns neither column as the only governor and fills no cell. |
| B3 | D291's unstated material, size, and "hollow" mechanic. |
| B4 | D292/D294 durability-column convention. No 10, 20, or 30 is assigned. |
| B5 | D285's shared Catholic/Jewish 180% match. |
| B6 | D266's provisional H10-2 home. |
| B7 | Pre-existing D116 sanity 15, non-×10. Verify when reconciling D281. Do not silently fix. |
| B8 | D290 vs D10 name near-collision: Communion Wafers vs Communion Wafer Token. Catholic sanctuary light vs Mega Church projectile. |
| B9 | Two hammers, Hephaestus D262 and Maccabee D289. The section asks "fine?" and does not answer. |
| B10 | Hidden-slot exemption for oversized weapons. |
| B11 | FOOD material tag for D288. The section says superseded, so the tag is moot. Tagged vs untagged is still not picked. |
| B12 | Tier × affinity order, as this section still lists it. See §3 for the pack standard. This note does not close the bullet. |
| B13 | Do these items take the belief weapon slot or the rotating weapon spot. |
| B14 | Haunt-math x/z for D261–D294 are unset. Who assigns them, and when. |
| B15 | Register 37, D294 salt vs M-01 (merge C25). The register says this blocks B2-12. L19's recommendation is copied here and is not adopted. |

Register item 9 (Jell-O vs Missionary Pamphlet) is RESOLVED by the user lock. It is not reopened. D287 and D288 stay history.

## 3. USER-LOCKED

Facts this lane carries. Do not re-derive them. Do not turn a draft body from a missing file into a lock.

- D287 Offering Plate and D288 Green Jell-O Mold are SUPERSEDED history. Never reused. `d287Live` is false. `d288Live` is false.
- D289 Maccabee Hammer stands. Jewish melee. Code 07M. The draft spec body is not in this pack.
- D290 Communion Wafers is the Mega Church projectile. D291 Golden Tablets is the Mormon projectile. They replace D287 and D288. The user's words for D291 are "really not gold and they're hollow".
- D292 Pocket Fentanyl and D293 Used Needle are Belief 22 weapons, user-locked as items. Art is user-made, not AI-generated.
- D294 Spicy Pocket Sand is user-locked, a Sikh projectile, and already folded in the three places named in A6.
- User's names stay verbatim. Sacred texts are never weapons. No sacred text is quoted or paraphrased. No prayer text is written.
- No physical items. All-digital AR. Belief 22 art stays user-made. AI-generated horror assets stay parked.
- ×10 rule. Affinity may produce a non-×10 result. Sound stun 3s and Freeze 3s are the locked exceptions named in the standard. D116 sanity 15 is not "fixed" by this lane.
- Tiers follow weapon level: L1 100%, L2 130%, L3 150% (180% on religious match). Pack standard: tier first, then affinity, multiplicative, exact. B12 stays OPEN on this section's list.
- Uses ≠ durability. Buff-table uses are base 1–3, standard 3+1/level. Weapons-master durability bands are 10/20/30. Throws consume durability only. This section assigns none of those bands to D289–D294.
- Existing gestures only. This section names no gesture for these items.
- Satire satirizes the institution or stereotype. It does not punish a player for a real belief.
- V2 haunt math is the live formula. V1 is not a live option. x/z for D261–D294 are unset, so this lane does not compute a Genre, Archetype, or Game from them.
- No player move-speed change. No animated or CG hands. Visual framing: bottom 25% lost, item max 50% of screen phone height.
- Shop structure and prices 50/30/40/60/20 stay the pack lock. Whether these weapons take the belief slot or the rotating spot is B13, still OPEN.

## 4. PROPOSED

One recommendation is marked PROPOSED in the B2-12 section. It is not locked. The gate that contains it stays OPEN (B1).

| ID | Recommendation |
|---|---|
| P1 | Keep D-numbers for the thin-genre draft. E31–E66 are already taken, so a move would be E67 or higher. |

No other B2-12 cell is a recommendation this note will adopt. 48 vs 72, hollow, FOOD, two hammers, hidden-slot, slot choice, durability convention, D285's double match, D266's home, and salt vs M-01 are open questions, not proposals this lane ships.

## 5. Fold plan

Names only, in this order. Gate: x/z unset for D261–D294. `xzAssigned` is false. `folded` is false.

1. locks
2. buff table
3. weapons master
4. class/new-beliefs
5. catalogue/multi-use
6. mapping via generator
7. shop/box/TV

Writing these names in the lane deliverable is the plan. Editing a buff table, weapons master, class file, catalogue, mapping file, shop, box, or TV file is a fold, and it is a FAIL.

## 6. MISSING

`hidden_files/` is not on this machine. These stay MISSING. Do not reconstruct them.

- `hidden_files/gap-lane-10-weapon-gap-items-fleshed-20261110.md` (410 lines)
- `hidden_files/weapon-gap-items-20261110.md` (118 lines)
- `hidden_files/thin-genre-new-items-20261110.md` (D261–D286, DRAFT)
- `hidden_files/gap-lane-14-buff-table-additions-20261110.md` (rows to fold; B2-15's file)
- `hidden_files/weapons-master-20261109.md`
- `hidden_files/item-buff-table-full-200-20261109.md`
- `hidden_files/class-system-beliefs-professions-haunt-math.md`
- `hidden_files/item-combining-crafting-20261110.md` (§5.1/§5.2 D290/D291 stubs)

Also missing, so the deliverable must not invent them: D289's draft-spec body; D290 and D291 stub numbers; D292 and D293 belief-spec bodies; the unlisted D261–D286 names and rows; the material-tag strings the section says are already assigned; per-item damage, uses, durability, tier, gesture, secondary, learning-curve one-liner, and multi-use block; x and z values; who assigns x/z.

Numbers printed only in another branch's section are not this lane's cells.

## 7. Review state

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` were not graded in this round. This sheet does not say they pass. A sim result on a later run would still not be a live PASS.

Out of bounds: `phone/`, `host/`, masters, other lanes, resolving a blocker, folding a row, claiming a live PASS.
