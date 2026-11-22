# B2-15 Buff-Table Additions D201–D293 — overseer

CODE NOT REVIEWED.

Lane folder: `sim/part2/b2-15-buff-fold/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-15, lines 549–576. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs.

Branch map (line 104): B2-15 Buff-Table Additions D201–D293 (NEW). Depends on B2-01 (numbers for the PROPOSED cells) and B2-12 (fold order). Wave A (line 108). Control ledger coder request: `part2-wa-b215-coder-r1`. Overseer request: `part2-wa-b215-overseer-r1`.

The buff table and the weapons master are not on this machine. This lane does not invent the 93 buff rows or the 15 weapons-master rows. `fold()` returns `{ok:false, reason:"MISSING_MASTERS"}` and writes nothing else. `rowsWritten` is 0.

Checked 2026-11-11: those input filenames were absent under `D:\AR-Party-Horror`, `D:\workspace`, `C:\workspace`, `C:\Users\ianmy\workspace`, and `C:\Users\ianmy\workspace\goals\ar-party-horror-game-design\hidden_files`. No `hidden_files` directory was present at those roots. The lane folder listing showed no `index.js`, `test.js`, or `STATUS.json` when this note was written. If those files appear, this round still does not grade them.

## 1. Acceptance checks

A person passes or fails the lane deliverable (`index.js`, `test.js`, `STATUS.json`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table to the coder.

| Check | PASS | FAIL |
|---|---|---|
| Missing masters | `fold()` returns `{ok:false, reason:"MISSING_MASTERS"}` and writes nothing else. `rowsWritten` is 0. No buff-table file and no weapons-master file is created. | `fold().ok` is true, the reason is anything else, the return carries a folded table, any master or row file is written, or `rowsWritten` is not 0. |
| No invented rows | The deliverable contains no stand-in for the 93 buff rows D201–D293 and no stand-in for the 15 weapons-master rows. | Any of those rows, cell values, or column bodies is invented. |
| Tests | The tests require `fold().ok` false and `rowsWritten` 0. | A test expects a successful fold, a non-zero row count, or a written master. |
| Prohibitions exported | The deliverable exports all six prohibitions in section 3. | One prohibition is missing, or one is carried out as an edit to a master. |
| Proposed cells | D290, D291, D292, and D293 proposed cells stay marked PROPOSED. | Any of those cells is marked locked, or a final number is chosen for one. |
| Blockers | Every blocker in section 2 stays OPEN. No option is selected. | A blocker is marked resolved, or one option is picked. |
| Bounds | Coder files stay `index.js`, `test.js`, and `STATUS.json` in this folder. Status does not claim a live PASS. | `phone/`, `host/`, a master, or another lane is edited. A live PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Coder files are outside this round even if they appear later. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Blockers

Copied from B2-15 and from the register items that name this lane. Status stays OPEN. Not resolved. No option picked.

- OPEN. OQ-01. Uses-vs-durability for the new weapons.
- OPEN. OQ-02. Shop weapon-slot structure for Beliefs 21–26.
- OPEN. OQ-03. Haunt-math x/z values are still unset for all of D201–D293. Folding does not set them.
- OPEN. OQ-04/05/06. The PROPOSED cells for D290, D291, D292, D293, and D289.
- OPEN. OQ-08. D224/D229 sanity cost 10, copied verbatim. Verify. Do not silently fix.
- OPEN. OQ-09. Belief 24 Numb passive stacking with D231's hood and halving the sanity heals.
- OPEN. OQ-11. Whether the +1/level ladder applies to 1-use items.
- OPEN. OQ-14. No archetypes assigned to any of D261–D286.
- OPEN. OQ-19. Whether the nine myth-anchored items stay D-numbers or move to the E-lane. The pack's "keep D-numbers" line stays a recommendation.
- OPEN. L19-OQ. D294 fractional-damage rounding. Other-sect L1 computes to 18.7.
- OPEN. D294's unlisted durability.
- OPEN. The D294 rows' filing.
- OPEN. Register 29. D292/D294 DoT tier-scaling / pile-on (merge C16). Match total 48 vs 72 per target — above solo boss HP 100 if scaled and piled. Blocks B2-12, B2-15. The same merge's gates stay open with it: DoT tier-scaling, pile-on, Hephaestus repair-vs-damage, the monster-named rule rewording for D261/D263/D275/D284, the E-lane keep-D-numbers call, and the affinity ladder on 1-/2-use items. None of those gates is picked.
- OPEN. Register 37. D294 salt vs M-01 (merge C25). L19 recommends the salt in Spicy Pocket Sand does not trigger M-01 (M-01 requires a performed COM-08 + weapon combination). L11 carries the same question for its pose table. Blocks B2-12, B2-13, B2-15. The recommendation stays a recommendation.

Register item 38, buff-table header fix (merge C17), is not a user decision in the pack. It is not picked and it is not performed. "Every D-item is L3" is wrong after D261–D286 (mixed tiers). The fold-time note is a header correction. It is not a re-tier. The buff table is missing, so the header is not edited.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

These are facts the update marks USER-LOCKED, or fold prohibitions the branch text already forbids. This note adds no lock.

- Uses ≠ durability. Buff-table uses = base 1–3 +1/level (standard 3 +1/level). Weapons-master durability = 10/20/30 swings/throws. Throws consume durability only. Item uses are spent by standalone item activations. How that split lands on the new weapons is OQ-01 and stays OPEN.
- Damage tiers follow weapon level (C-14): L1 Basic 100%, L2 Mythology 130%, L3 Belief 150% (180% on religious match). Tier first, then affinity, multiplicative, exact.
- Affinity L1 +10% / L2 +20% / L3 +30%.
- Combo multipliers Reading A: same-sect 200%, other-sect 170%, myth/crime 150%, final, pre-affinity.
- ×10 rule binds the branch. Affinity may produce non-×10 results. Sound stun 3s and Freeze spell 3s are the locked exceptions.
- V2 haunt math. V1 is superseded. Folding does not set x/z for D201–D293.
- D287 Offering Plate and D288 Green Jell-O Mold are SUPERSEDED. They are history only and are never reused. Register item 9 is already RESOLVED in the pack. This lane does not revive them.
- D289 Maccabee Hammer stands. Its proposed cells stay in OQ-04/05/06.
- D290 Communion Wafers and D291 Golden Tablets replace those two drafts. The replacement is locked. Their proposed cells are not locked.
- D292 Pocket Fentanyl and D293 Used Needle are Belief 22 weapons, USER-LOCKED. Art is user-made. Their proposed cells are not locked.
- D294 Spicy Pocket Sand is the USER-LOCKED Sikh projectile and is already present (buff table and weapons-master 04P, as the pack states). No second D294 row is written. This machine cannot move the existing row.
- Sacred texts are never weapons. No sacred text is quoted or paraphrased. No prayer texts are written.
- Movement-speed ban. No animated/CG hands. Visual framing: equipped items lose their bottom 25%; an item maxes at 50% of screen phone height.
- AI-generated horror assets stay PARKED.

Pack-wide shop, economy, boss, Health/Sanity, bag, hacker, crafting, and TV-room locks stay in the update's standard. This lane does not re-derive them and does not use them to fill a missing cell.

### PROPOSED

Left PROPOSED. Not locked.

- D290's five cells, taken in the pack from the thrown-item pattern. The crafting spec has damage-10 + combo only, and that spec is not on this machine.
- D291's five cells, same pattern.
- D292's numbers.
- D293's numbers.
- D289's cells named inside OQ-04/05/06.
- The 21M chain's door-bar secondary. The pack calls it the only invented effect in the additions file, marked PROPOSED, pattern cited, and explicitly cuttable. The effect body is not in this pack.
- D251/D252: the new-beliefs master states "20 swings" / "10 sprays" in the Uses column. The branch reads those as durability under the uses-mismatch lock and proposes buff uses 3 (+1/level), durability carried in Part B. That reading stays a proposal under OQ-01.
- D224/D229 sanity cost 10 stays the copied verbatim flag (OQ-08), not a silent fix and not a new lock.
- D294 mapping package in the branch text: Spiced Steel spread + DoT + 30s silence (the Sikh mirror of Unnoticed Dose), computed damage 80 same-sect / 68 other-sect, pawn 40/100 via C17 on a shop price 60. The branch marks this PROPOSED. Fractional 18.7 stays L19-OQ.
- OQ-19's "keep D-numbers" recommendation.
- Register 37's recommendation that D294's salt does not trigger M-01.

### Prohibitions the deliverable exports

1. No Source column in a master. The additions file's Source column is audit-only and is never folded.
2. No second D294 row.
3. D287 and D288 are history only.
4. Folding does not set x/z.
5. Mapping rows are generator-only. They are never hand-edited.
6. The header note "every D-item is L3" is stale after D261–D286. That note must not be fixed by re-tiering those rows. The pack's verified thin-genre split is 6 L3 / 9 L2 / 11 L1. This lane does not change those tiers. The replacement header sentence is not in the pack, so none is written.

## 4. MISSING

`hidden_files/` is not on this machine. These stay MISSING. Do not reconstruct them. Do not invent the 93 rows.

- `hidden_files/gap-lane-14-buff-table-additions-20261110.md` (507 lines). The fold body.
- `hidden_files/new-beliefs-master-20261109.md`. Beliefs 21–26 items D201–D260, plus D261–D294.
- `hidden_files/item-buff-table-full-200-20261109.md`. D01–D200 only. The buff-table target, including its real header note and the existing D294 row.
- `hidden_files/weapons-master-20261109.md`. The weapons-master target, including 04P.
- `hidden_files/gap-lane-10-weapon-gap-items-fleshed-20261110.md` (410 lines). Fold plan.
- `hidden_files/gap-lane-19-tv-room-shop-access-flags-20261110.md`. D294 mapping rows.
- `hidden_files/item-haunt-mapping-20261110.md`. 1,512 rows, 1,523 with D294, as the pack states. The rows themselves are absent.
- Also named by the weapon-gap section and absent with the same roots: `hidden_files/weapon-gap-items-20261110.md`, `hidden_files/thin-genre-new-items-20261110.md`, `hidden_files/class-system-beliefs-professions-haunt-math.md`, `hidden_files/item-combining-crafting-20261110.md`.

Also missing, because those files are missing:

- All 93 buff-table row bodies (D201–D293, each D-number once) and all 15 weapons-master row bodies (12 new Belief 21–26 pairs + 3 replacements for the removed 05P/06P/07M rows).
- Both masters' column formats, and the audit-only Source cells.
- The on-disk D294 row, so the numeric-position move is not performed.
- Generator output. The pack's cited A1 haunt list and the 1512 → 1523 totals are pack statements, not a mapping file this lane may write.
- The fold log (one line per row: D-number, source in the new-beliefs master, any PROPOSED cell marked).
- The replacement text for the stale "every D-item is L3" header.
- Per-row open-question attachments that exist only inside gap-lane 14.

Present and usable: this update's B2-15 section, the standard at the top of that file, the §1 locks, register items 9, 29, 37, and 38, the fold-order sentence printed in this same pack (locks → buff table → weapons master → class/new-beliefs → catalogue/multi-use → mapping via generator → shop/box/TV), and this note.

The fold order is not run. Step 1 has open locks. Steps 2 and 3 have no masters. Later steps are other files this lane does not hold.

## 5. Review boundary

CODE NOT REVIEWED.

The coder owns `index.js`, `test.js`, and `STATUS.json` in this folder. This overseer does not write them and does not grade them.

Out of bounds: `phone/`, `host/`, masters (`*-master-*`, class file, buff table, catalogue, weapons master), other lanes, resolving a blocker, inventing rows, locking D290/D291/D292/D293 proposed cells, claiming a live PASS.
