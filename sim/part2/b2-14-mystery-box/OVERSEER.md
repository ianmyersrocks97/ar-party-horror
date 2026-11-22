# B2-14 Mystery Box — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `sim/part2/b2-14-mystery-box/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-14, lines 516–545. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs.

Branch map (line 103): B2-14 Mystery Box (NEW). Depends on B2-01 for the economy anchor. B2-06 owns the final skin. Wave B (line 109). Control ledger coder request: `part2-wb-b214-coder-r1`. Overseer request: `part2-wb-b214-overseer-r1`.

Sources read: B2-14 in that update, and `hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md`. L13 is DRAFT. A recommendation in L13 is not a user lock. Register item 23 and L19 §1–§2 are cited only for the open access split and the 28-coin flag.

The catalogue and the weapons master are absent. Checked 2026-11-11: `hidden_files/common-items-catalogue-20261109.md` and `hidden_files/weapons-master-20261109.md` are not files on this machine. `hidden_files/mystery-box-20261110.md` is absent too. A 75-row invented list fails. The stated count is 75. `poolListed` is false.

`index.js`, `test.js`, and `STATUS.json` are already in this folder. This round does not grade them and does not edit them.

## 1. Acceptance checks

A later person passes or fails the lane deliverable. These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Mechanic | Random weapon/item, Black Ops Zombies style, is marked USER-LOCKED (2026-11-10 21:54). The gamble is what comes out. | The mechanic is marked PROPOSED, or a teddy or a dud is part of the mechanic. |
| Layout | The box sits left of the shop, and that placement is marked USER-LOCKED. | The box is placed anywhere else, or left-of-shop is marked PROPOSED. |
| Cost and no-3× | Cost 40 and the no-3× exception are both marked PROPOSED. The shop's off-class multiplier stays 3 and is not applied inside the box as a locked box rule. | 40 is marked locked, no-3× is marked locked, the box price is another number, or the shop 3× is changed. |
| Pool count | The stated count is 75. `poolListed` is false. | The count is not 75, `poolListed` is true, or any 75-row list is written. |
| Exclusions | Money items, L3 belief weapons, the Block Glock, the light ids, a teddy, and a dud are excluded. | Any of those is in the pool or in the mechanic. |
| Table access | `tableAccess` is null. | `tableAccess` is true, false, or a chosen rule sentence. |
| Level 10 | `level10OwnReligion` is null. | The field is true or false, or own-religion L3 weapons are added to a pool. |
| Hacker price | A full 30s hack is 28 coins (`40 × 0.70`). 28 is not silently rounded. | 28 is stored as 30, or as any other rounded substitute, with the question closed. |
| Cap | The cap of 3 is marked PROPOSED. | The cap is marked locked, or the cap number is not 3. |
| Open set | Every item in section 2 stays OPEN. No option is selected. | One of those items is picked. |
| Bounds | This round writes only this `OVERSEER.md`. A later deliverable stays in this folder. | `phone/`, `host/`, or another lane is edited. A live PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Coder files are outside this round even though they are present. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. OPEN

Do not pick one.

- OPEN. Flat-40 lock. Cost 40 stays PROPOSED. 40 is half of the locked co-op 80 per round. That scale does not lock the price.
- OPEN. No-3× lock. The box exception to the shop's locked 3× stays PROPOSED. The shop multiplier stays 3.
- OPEN. Level-10 option. Own-religion L3 weapons would enter that player's pool only. `level10OwnReligion` is null. Off-class L3 weapons are not added by this option while it stays open.
- OPEN. Cap of 3. L13's playtest fallback stays PROPOSED: off by default; median 4+ uses in one window across two sessions, or one player at 6+ in a window. The triggers are not a lock.
- OPEN. Hacker rounding. L19-OQ-07: charge the exact 28, or round (L19's example is nearest 10, which would be 30). Not picked. The figure on the sheet stays 28. Do not silently round.
- OPEN. Alien-crate skin. PROPOSED. B2-06 owns the final skin. Draft lines in L13 are not approved here.
- OPEN. Second box. One per haunt, haunt-file placed, never in the TV room, stays PROPOSED. This lane does not place one.
- OPEN. Table-versus-shop access (merge C1). L13 says the box and the table both follow shop access. L19 says the box does and the table does not. Both lanes' box sentence is a recommendation, not a user lock. `tableAccess` is null.

Also unpicked, and not turned into rows: L13 Q-02 (whether E-items or non-weapon D-items enter), Q-11 (COM-84 Fire Torch as weapon or item; L13 says the 75 count is the same either way), Q-12 (COM-50 spray has no row). None of these fills the pool.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

Facts the update or `decisions-20261110-user-locks.md` §Z marks USER-LOCKED. This note adds no lock.

- Mystery-box mechanic: a random weapon or item, Black Ops Zombies style. User lock 2026-11-10 21:54. No teddy. No dud. The gamble is what you get.
- TV-room layout: mystery box on the left, shop in the corner, crafting table on the right in an L. This lane carries the box fact. It does not build the room.
- Shop prices 50 / 30 / 40 / 60 / 20. Shop off-class multiplier 3×. The box's flat 40 and its no-3× exception are outside this lock.
- Hacker rate: 1% per second, cap 30%, max 30 seconds. Applying that rate to the box, and rounding 28, are outside this lock.
- BAAL-lance has merchant access during a round at full price. Binding that sentence onto the box is still inside the open access item.
- Co-op anchor: 80 coins per round, 260 per haunt. Used as the pack's scale for the proposed 40. It is not a box price lock.
- Bag open is a 3-second channel, with no quick-draw. L13's pre-payment capacity check sits beside that lock. This note does not add a bag rule.
- ×10 rule. V2 math. No animated hands. Visual framing.
- The Block Glock is Level 3 and is never crime-tied. It stays out with the other L3 belief weapons. The open Level-10 option does not put it in.

### PROPOSED

Left PROPOSED. Not locked.

- Cost 40.
- No 3× inside the box.
- Stated pool count 75. L13's split is 40 COM weapons plus 35 useful items. The weapons master's contribution is 0, because L13 says all of its rows are Level 3. The rows are not on this machine. `poolListed` is false.
- Headline illustration: 1 in 75, and 75 × 40 = 3,000 coins, for one specific item. L13 says this replaces the absent file's 1-in-130 / 5,200. The illustration is not a lock. Pool scope stays at Q-02.
- Cap of 3 uses per player per shop window. L13 leaves it off until a playtest trigger. It would count uses, not coins. A 28-coin hacked use would still be one use. Not locked now.
- Swap versus fill, a 3-second hold, a cycle on the phone, and the Director picking. Named in the branch text. Not locked by this note.
- Alien-crate skin, and the second-box variant.

## 4. Exclusions

These names are the refuse-list. They are not a pool. Do not expand them into the other rows. The catalogue that would name the kept rows is absent, so a 75-row list fails.

- Money items: COM-17, COM-18, COM-19, COM-20. L13 V-05: COM-20 pays +50 coins, which prints money against a 40-coin use. All four stay out.
- L3 belief weapons. L13 states the weapons master is 40 rows, all Level 3, and contributes 0. Those rows are not copied here.
- Block Glock, 21P.
- Light ids: COM-02, COM-16, COM-40, COM-41, COM-66, COM-70. COM-84 is not in this light list. Its weapon-versus-item class is Q-11 and stays open.
- Teddy. Not a result, and not a relocation.
- Dud. A use still yields an item. No joke move.

Spent items (0 uses) are also out in L13 §1.3 and in the B2-14 done-when line. They have no ids on this machine. The catalogue is absent.

## 5. MISSING

Do not reconstruct these. Do not invent the 75 rows.

- `hidden_files/common-items-catalogue-20261109.md` (COM-01–COM-84). Absent. A listed pool fails.
- `hidden_files/weapons-master-20261109.md`. Absent. L13's "40 rows, all L3" is a count statement, not a licence to write the rows.
- `hidden_files/mystery-box-20261110.md` (OQ-MB-01–07). Absent. L13 and the update are the box text this lane has.
- `hidden_files/item-combining-crafting-20261110.md`. Absent.
- `hidden_files/numbers-economy-fleshed-20261110.md`. Absent. The 80-per-round and 260-per-haunt anchors are taken from the update.

Present and usable: the update's B2-14 section, gap-lane-13, the access split in gap-lane-19 §1–§2, the 28-coin flag at L19-OQ-07, `decisions-20261110-user-locks.md` §Z, and this note.

## 6. Review boundary

CODE NOT REVIEWED.

No live PASS.

This overseer does not write `index.js`, `test.js`, or `STATUS.json`, and does not grade the copies already in the folder.

Forbidden: `phone/`, `host/`, other lanes, the masters, a 75-row invented list, locking any item in section 2, and any live PASS.
