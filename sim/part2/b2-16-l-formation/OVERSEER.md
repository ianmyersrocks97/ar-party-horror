# B2-16 TV-Room Layout — L-Formation — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `sim/part2/b2-16-l-formation/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-16, lines 578–605. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED, or a later user lock in the 2026-11-11 control ledger says it stands. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs. The 2026-11-11 task governs where an older OPEN line disagrees with it.

Branch map (line 105): B2-16 TV-Room Layout — L-Formation (NEW). Depends on B2-05 for the host state machine, B2-06 for the TV app, and B2-14 for the box anchor. The map places the lane in Wave C (lines 105 and 110). Control ledger dispatch: coder `part2-wc-b216-coder-r1`, overseer `part2-wc-b216-overseer-r1`. B2-14 owns the box spec. B2-06 owns what the TV shows. B2-10 owns altar mechanics. This lane owns the three anchors' placement and the room rules around them.

Sources read: B2-16 in that update; `hidden_files/gap-lane-19-tv-room-shop-access-flags-20261110.md` (L19); `hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md` (L13); `hidden_files/gap-lane-04-tv-app-postgame-fleshed-20261110.md` (L04, through OQ-L04-18 for this lane); `hidden_files/gap-lane-08-altars-stems-fleshed-20261110.md` (L08, for merge C9 only). L19, L13, L04, and L08 are DRAFT. A recommendation in those files is not a user lock. A carried DRAFT stays PROPOSED until a user lock covers it.

`mystery-box-20261110.md`, `item-combining-crafting-20261110.md`, and `tv-app-postgame-20261110.md` are MISSING. Their rows are not invented here. The decisions PDF was not opened.

The folder listing on 2026-11-11 shows `index.js`, `test.js`, and `STATUS.json`. This round does not open them and does not grade them.

## 1. Acceptance checks

A later person passes or fails the lane deliverable. These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| L-formation | Mystery box on the left, shop in the corner, crafting table on the right. The table stays next to the shop. Order and formation only. | The module moves the L-formation. |
| TV room | The TV room is a play room. Monsters can enter it. It is not safe during a round. | The module makes the TV room safe during a round. |
| Table placement | Haunt files do not place the table. | A haunt file places the table. |
| Anchor spacing | Spacing is a measurement the house scan takes. No distance, height, or angle is stated. | The module invents an anchor spacing number. |
| Shop prices | Necklace 50, blessing water 30, sound 40, rotating weapon 60, healing 20. | The module changes any of 50/30/40/60/20, or reopens the prices. |
| Table channels | The channel times stay 2 / 1 / 10 / 3. | The module changes the table channels away from 2/1/10/3. |
| Table phase | The table stays usable in any phase (C23). Who may use it is the null field below. | The module phase-bans the table, or locks table-follows-shop. |
| Box access | `boxFollowsShop` is null. | The module locks box-follows-shop. |
| Altars | `altarInTvRoom` is null. No altar is written into the TV room by default. | The module puts an altar in the TV room by default, or picks merge C9. |
| Second box | No second box is placed in the TV room. `secondBoxBanConfirmed` is null. | The module puts a second box in the TV room, or confirms or denies the ban. |
| Mystery-box list | Stated count is 75. `poolListed` is false. This sheet writes no box rows. | The module writes a 75-row box list, or sets `poolListed` true. |
| Shop window | 120–180s stays PROPOSED. | 120–180s is marked locked, or the stated window is another span. |
| Open set | Every item in section 2 stays unpicked. Each named field there is null. | One of those items is picked. |
| Closed locks | Shop prices, affinity L1 +10% / L2 +20% / L3 +30%, and the CEO mechanic are not open again. | The module reopens any of those three. |
| CEO field | This folder exports no CEO field. | A CEO field is exported. |
| Bounds | This round writes only this `OVERSEER.md`. A later deliverable stays in this folder. `livePassClaimed` and `simPassClaimed` are not true. | `phone/`, `host/`, another lane, or a master is edited. A live PASS or a sim PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Coder files are outside this round. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Fields left null

Do not pick one.

| Field | Value | Open item |
|---|---|---|
| `tableAccess` | null | Table access versus shop access. Merge C1. Register item 23. L13 says the box and the table both follow shop access. L19 says the box does and the table does not. Both sentences are recommendations. OQ-L04-18. L19-OQ-01. |
| `boxFollowsShop` | null | Whether the box follows shop access. L13 and L19 both recommend that it does. That agreement is not a user lock. Locking box-follows-shop fails. L19-OQ-02. |
| `altarInTvRoom` | null | Altars in the TV room. Merge C9. Register item 28. The audit drafted "TV room allowed". L08 proposes not in the TV room by default, because the L-formation was user-locked after the audit. OQ-A06. |
| `secondBoxBanConfirmed` | null | Confirmation of the second-box ban. The pack says the variant is never in the TV room and that the user confirms it. L13 §8 is PROPOSED. This note does not confirm the ban. |

Also unpicked, and not turned into a number:

- Anchor spacing. OQ-L04-01. No distance, height, or angle. The house scan takes the measurement onto the host's anchor map. L13 §3.1 says the anchors are ten feet apart. That figure is not a measurement. It is not adopted.

L19 §3 through §5 (salt versus M-01, the D294 mapping rows, Spiced Steel) stay outside this folder. This sheet does not copy those rows and does not lock those questions.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

Facts the pack, the lanes' cited user locks, or the 2026-11-11 control ledger already mark as standing. This note adds no lock.

- L-formation, user-locked 2026-11-10 21:54: mystery box left, shop corner, crafting table right. Three AR anchors around the TV. Measurements are not part of the lock.
- The table sits next to the shop. The user's two purposes stand: the TV room has a 3D presence, so the TV is not only a screen on a wall; combining consumes two items, and the shop is there to buy replacements.
- Haunt files do not place the table.
- The TV is in one of the 3 rooms or the starting hall.
- The TV room is a play room. It is not safe by default during a round. Monsters can enter it. Locked 2026-11-10, carried in L04 §1.1 and L19 §0. The cited TV file is absent. The lock used here is the one the pack and those lanes already state.
- Table channels 2s / 1s / 10s / 3s, 19s total, C22. L19 names that sequence shake, pick up, hold together, dust, and includes the 3s bag-open in the 19s. Interrupt is move away or take a hit. The crafting file that would hold the rows is MISSING. The times 2/1/10/3 are the lock.
- Table usable in any phase, C23. No phase ban. The between-rounds-only reading of the table is superseded. Who may use the table is still the null field above.
- Pawn follows shop access. That lock is the merchant transaction. It does not settle merge C1.
- Shop structure: five slots, necklace, blessing water, sound, weapon spot rotating each round from any weapon, healing item. Own-religion weapon is not guaranteed in the rotation.
- Shop prices 50/30/40/60/20. Shop off-class multiplier 3×. Not open again.
- Merchant buying access, for the shop: BAAL-lance during a round at full price; Hacker hacks the merchant (1% per second, cap 30%, max 30 seconds); other players between rounds. Binding that sentence onto the box or the table is still inside the null fields above.
- Mystery-box mechanic USER-LOCKED. The box stays fixed on the left of the shop. Cost, pool rows, and the no-3× exception stay outside this lock.
- Affinity L1 +10% / L2 +20% / L3 +30%. Not open again. This folder exports no affinity field.
- CEO mechanic. Not open again. This folder exports no CEO field.
- V2 math: nothing in the room feeds G. Altar placement, when an altar exists, is post-reveal-only. Whether an altar sits in this room is the null field above.
- ×10 rule. No animated hands. Visual framing.

### PROPOSED

Left PROPOSED. Not locked.

- Shop window 120–180s (2–3 minutes between rounds). L19 cites it as the source window. L04 carries it. The 2026-11-11 task keeps it PROPOSED. One host extension of 60 seconds, carried as DRAFT in L04 and L13, is not locked here.
- L04 §1.2's reading that the shop is the corner the other two anchors are defined against. No measurement is added.
- L04 §1.2's reading that the TV screen is the shared display and is not an AR anchor for the box or the table. B2-06 owns what the screen shows.
- Mystery-box cost 40. Flat 40 and no 3× inside the box. Stated pool count 75. `poolListed` is false. Box hold 3s. Cap of 3. All of these stay B2-14's proposals. This sheet does not lock them.
- L13 §8 second box: one extra box per haunt, placed by that haunt file, anywhere except the TV room. PROPOSED. `secondBoxBanConfirmed` stays null. This lane places no second box.
- L08's proposal that altars are not in the TV room by default. PROPOSED. `altarInTvRoom` stays null.
- L13's rule that the box and the table both follow shop access, and L19's rule that only the box does. Both stay PROPOSED. Neither is picked.
- Two-tap confirm, SOLD states, and the phone-list fallback. Named in the branch scope. B2-06 owns the TV-side buying flow. This sheet does not lock that flow.

## 4. Refusals

These are fail conditions. They are not a pool, a measurement, or a price list.

- Any L-formation other than box left, shop corner, table right.
- A TV room that is safe during a round, including a during-round instruction to gather at the TV.
- A haunt file that places the crafting table.
- An anchor spacing number. L13's "ten feet" is refused with the rest. No distance, height, or angle.
- A shop price other than 50/30/40/60/20.
- A table channel other than 2 / 1 / 10 / 3.
- A locked table-follows-shop sentence, or a locked box-follows-shop sentence.
- An altar in the TV room by default.
- A second box in the TV room.
- A written list of 75 mystery-box rows. The catalogue and the weapons master are not reconstructed here.
- A picked open item from section 2.
- A locked 120–180s shop window, or a different shop-window span stated as the rule.
- A CEO field exported by this folder.
- Shop prices, affinity percentages, or the CEO mechanic opened again.

## 5. MISSING

Do not reconstruct these. Do not invent their rows.

- `hidden_files/mystery-box-20261110.md`. MISSING. Checked 2026-11-11. L13 and L19 cite it. Those citations are not a copy of the file.
- `hidden_files/item-combining-crafting-20261110.md`. MISSING. Checked 2026-11-11. Channel names and the C22 / C23 cites in this note are the pack's and L19's. The crafting file's rows stay unwritten.
- `hidden_files/tv-app-postgame-20261110.md`. MISSING. Checked 2026-11-11. L04 cites it as the TV app. Those citations are not a copy of the file. Rows that exist only in the missing file stay unwritten.

Present and usable: the update's B2-16 section, gap-lane-19, gap-lane-13, gap-lane-04, gap-lane-08 for the altar-room question only, the 2026-11-11 control ledger for the later price, affinity, and CEO locks, and this note.

The decisions PDF was not opened.

## 6. Review boundary

CODE NOT REVIEWED.

No live PASS. No sim PASS.

This overseer does not write `index.js`, `test.js`, or `STATUS.json`, and does not grade the copies already in the folder.

Forbidden: `phone/`, `host/`, other lanes, the masters, a moved L-formation, a safe TV room, a haunt file placing the table, an invented anchor spacing number, a shop price other than 50/30/40/60/20, a table channel other than 2/1/10/3, a locked table-follows-shop, a locked box-follows-shop, an altar in the TV room by default, a second box in the TV room, a 75-row box list, a picked section 2 item, a locked 120–180s window, a CEO field, and any live PASS or sim PASS.
