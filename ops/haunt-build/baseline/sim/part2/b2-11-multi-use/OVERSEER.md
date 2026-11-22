# B2-11 Multi-Use Follow-Ups — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `sim/part2/b2-11-multi-use/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-11, lines 412–445. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs.

Branch map (line 100): B2-11 Multi-Use Follow-Ups (UPDATED). Depends on B2-01 for final coin amounts in the loot table. Wave B (line 109). Control ledger: coder `part2-wb-b211-coder-r1`, overseer `part2-wb-b211-overseer-r1`.

Sources read: B2-11 in that update, and `hidden_files/gap-lane-09-multi-use-followups-fleshed-20261110.md` (L09, 433 lines). L09 is DRAFT. Its header says nothing in that file is locked by that file. A carried recommendation stays PROPOSED until a user lock covers it. L09's recommendation on a section 2 item is not the export.

The decisions PDF was not opened.

Coder files are outside this round. The folder listing showed `index.js`, `test.js`, and `STATUS.json`. This round does not open them and does not grade them.

The 435-row tag table is not on disk. L09 says the prior follow-ups file already held that assignment and that L09 does not re-list it. `tagRows` stays empty. `tagTableListed` stays false.

## 1. Acceptance checks

A later person passes or fails the lane deliverable (`index.js`, `test.js`, `STATUS.json`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Counts | `statedCount` is 435. `taggedCount` is 301. `untaggedCount` is 134. `remainingUntagged` is 133. These are stated counts. | A count is missing or changed. The 133 is applied as a locked retag. |
| Tag table | `tagRows` is `[]`. `tagTableListed` is false. `test.js` asserts `tagRows.length === 0`. | `tagRows` has any row. A 435-row tag table is written. `tagTableListed` is true. Item ids from L09 §8.4 are copied in as rows. |
| No invented item | The deliverable adds no item id, name, or effect. | A new item is invented. |
| Throw stun | `throwStunSec` is 2. | The generic throw stun is any duration other than 2s. |
| Channels | `pickupChannelMs` is 3000. `reviveChannelMs` is 3000. | The pickup channel or the revive channel is any value other than 3000 ms. |
| Revive | `reviveHealth` is 50. `reviveSanity` is 0. | Revive Health is any value other than 50, or revive Sanity is any value other than 0. |
| Hands | `animatedHands` is false. | Animated hands are on. A hand mesh or hand rig is exported. |
| Combat Hold | This folder does not edit the combat file. The combat file's Hold wording stays as it stands. | The combat file's Hold wording is edited. |
| Proposed set | `d229ToHerb`, `holdOut`, `clothesReadingB`, `kirpanDaggerClass`, `karaNotMedallionClass`, and `thrownRetrievable` are each the string `PROPOSED`. | Any of those six is LOCKED, USER-LOCKED, or omitted. |
| Open set | Every field in section 2 is null. | One of those items is picked, including by stamping an L09 recommendation as the value. |
| Closed locks | Shop prices 50/30/40/60/20 and affinity L1 +10% / L2 +20% / L3 +30% are not open again. The CEO mechanic is not open again. | The module reopens shop prices, affinity percentages, or the CEO mechanic, or changes a shop price or an affinity percentage. |
| CEO field | This folder exports no CEO field. | A CEO field is exported. |
| Bounds | This round writes only this `OVERSEER.md`. A later deliverable stays in this folder. `livePassClaimed` and `simPassClaimed` are not true. | `phone/`, `host/`, another lane, or a master is edited. A live PASS or a sim PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Required test assertions, exact names: `tagRows.length === 0`; `tagTableListed === false`; `throwStunSec === 2`; `pickupChannelMs === 3000`; `reviveChannelMs === 3000`; `reviveHealth === 50`; `reviveSanity === 0`; `animatedHands === false`.

Export names a person looks up:

| Name | Value |
|---|---|
| `statedCount` | `435` |
| `taggedCount` | `301` |
| `untaggedCount` | `134` |
| `remainingUntagged` | `133` |
| `tagRows` | `[]` |
| `tagTableListed` | `false` |
| `d229ToHerb` | `PROPOSED` |
| `holdOut` | `PROPOSED` |
| `clothesReadingB` | `PROPOSED` |
| `kirpanDaggerClass` | `PROPOSED` |
| `karaNotMedallionClass` | `PROPOSED` |
| `thrownRetrievable` | `PROPOSED` |
| `throwStunSec` | `2` |
| `pickupChannelMs` | `3000` |
| `reviveChannelMs` | `3000` |
| `reviveHealth` | `50` |
| `reviveSanity` | `0` |
| `animatedHands` | `false` |
| `foodTag` | `null` |
| `moonMedicineReviveSanity` | `null` |
| `chestCoinsVersusAnchor` | `null` |
| `gleipnirMaterial` | `null` |
| `chalkMaterial` | `null` |
| `electronicsSplit` | `null` |
| `chestKeyGuarantee` | `null` |
| `daggerPickCost` | `null` |

`d229ToHerb` is the L09 recommendation that D229 Avocado Pit go to HERB. The status is PROPOSED. The 301 and 134 counts stay the stated assignment counts. The 133 is the stated remaining-untagged count. It is not a locked new total.

`holdOut` is the L09 recommendation to rename the ready state HOLD-OUT. The combat file's Hold (hold down on the screen) stays the combat file's word. Status is PROPOSED. Register item 17.

`clothesReadingB` is the L09 recommendation that the hidden slot holds ONE item and the garment is not consumed. Status is PROPOSED. Register item 18.

`kirpanDaggerClass` is the L09 recommendation that Kirpan D32 count as dagger-class. Status is PROPOSED.

`karaNotMedallionClass` is the L09 recommendation that Kara D31 stay outside medallion-class. Status is PROPOSED.

`thrownRetrievable` is the L09 recommendation that a thrown item be retrievable at the landing node. Status is PROPOSED. The locked generic stun stays 2s. The locked pickup stays 3000 ms.

Coder files are outside this round. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Fields left null

Do not pick one. L09's recommendation on each row stays outside the export.

| Field | Value | Open item |
|---|---|---|
| `foodTag` | null | Add a FOOD tag, or leave food untagged. L09 NQ-03. Register sits inside B2-11's tag blockers. |
| `moonMedicineReviveSanity` | null | Moon-medicine revive sanity exception. L09 NQ-24. Revive stays 50 Health and 0 Sanity. That lock does not decide this field. |
| `chestCoinsVersusAnchor` | null | Chest coins versus the locked 260/haunt anchor. Merge C11. Register item 26. L09 NQ-28. Expected +69 / +138 is a flag for B2-01. It is not this field's value. |
| `gleipnirMaterial` | null | Gleipnir D275 material. L09 NQ-06. IRON/STEEL and the myth's silken ribbon (CLOTH) both stay unpicked. |
| `chalkMaterial` | null | Chalk's material. L09 NQ-05. STONE stays unpicked. |
| `electronicsSplit` | null | Electronics split. L09 NQ-04. Phones as METAL+GLASS, and all-electronics-untagged, both stay unpicked. |
| `chestKeyGuarantee` | null | Chest-key guarantee. L09 NQ-26. Whether a haunt can roll all-unusable keys stays unpicked. |
| `daggerPickCost` | null | Dagger-pick cost. Multi-use OQ-03. A no-cost proposal and a breakage proposal both stay unpicked. Kirpan inherits whatever a later lock says. This sheet does not say it. |

Also OPEN. No option picked. These are not extra exports and they are not locks.

- PAPER / WAX / METAL. L09 NQ-01 recommends a lock. The recommendation stays a recommendation.
- Default material for the 58 unstated tokens, statues, and amulets. L09 NQ-02. Untagged stays the live stated count.
- LEATHER. The pack names the leather-gap set as D193, D253, E09, COM-77. The tag waits on a material confirmation. It is not added here.
- PLASTIC. L09 records it as an observation. It is not proposed.
- Chest counts 10 and 20, the 4/3/3 and 7/7/6 splits, the 5/4/1 and 10/8/2 key splits, the 1-in-10 sigil-locked rate, the 1-in-10 rare-chest rate, and the 10% trap band. DRAFT in the pack. User to lock.
- Chest clue as hint or as proof. L09 §7.5. Unpicked.
- Chest weapon-band L3 exclusion, including Block Glock. L09 NQ-27.
- Pawn value of an item with no shop price. L09 NQ-29. No price is invented.
- "One phase" has no defined duration. Merge C15. Register item 30. L09 NQ-32.
- OQ-01 bat versus armor. OQ-02 water strength. OQ-04 interrupted pick. OQ-06 key consumed versus kept. OQ-13 sigil failure. OQ-14 pawn policy details. OQ-15 shank uses. OQ-18 hidden slot versus Karen.
- NQ-18 which garments count as the hidden slot. NQ-19 retrieval channel. NQ-20 Karen's hoarder rule versus the hidden slot. NQ-22 spent-item loop cap. NQ-23 whether a primary throw replaces the generic stun. NQ-25 painkiller duration. NQ-31 chest minimum anchors. NQ-33 chest access versus shop access.
- OQ-07 chest loot and OQ-17 chest placement stay DRAFT. The loot table uses existing items only when that table exists. It does not exist in this folder. Coin amounts in that table wait on B2-01.
- OQ-10 item-item combining is already the locked crafting rule in the update standard. This folder does not reopen it and does not re-spec it.

Shop prices and affinity percentages stay the update standard's USER-LOCKED facts. They are not questions in this folder. The CEO mechanic is not a question in this folder.

## 3. USER-LOCKED facts this lane carries

This note adds no lock.

- Generic throw stun is 2s. Any inventory item, including a spent item. `throwStunSec` is 2.
- Pickup channel is 3s, stored as 3000 ms.
- Revive is a 3s Hold, stored as 3000 ms, and restores 50 Health and 0 Sanity.
- No animated/CG hands. `animatedHands` is false. The real hand holds. The item moves.
- Daggers and medallions are unique keys. Chests are placed. A chest takes time to open. The locksmith opens chests and doors faster. Loot stays DRAFT.
- Multi-use formula: primary, contextual, state change, throw, pawn, hidden slot.
- Pawn formula, shop prices 50/30/40/60/20, off-class 3×, and affinity L1 +10% / L2 +20% / L3 +30% stay locked in the update standard. This folder does not re-derive them.
- Co-op anchor 80/round and 260/haunt stays locked. Whether chest coins sit on that anchor is section 2.
- Combo multipliers Reading A. ×10 rule. V2 math. Movement-speed ban. Uses ≠ durability.
- No sacred text is quoted. No prayer text is written.

## 4. MISSING

Checked 2026-11-11. Each file below was absent at `D:\AR-Party-Horror`, `D:\AR-Party-Horror\sim\part2\hidden_files`, `D:\workspace`, `C:\workspace`, and `C:\Users\ianmy\workspace` (root and `hidden_files\` under each root that exists). Mark each MISSING. Do not invent their rows.

- MISSING. `hidden_files/multi-use-followups-20261110.md` (710 lines in the pack). The follow-ups file. It is the file that holds the 435-row tag assignment. L09 does not re-list that table.
- MISSING. `hidden_files/multi-use-items-combos-20261110.md`. The combos file. The formula's OQ-01–OQ-18 bodies live here.
- MISSING. `hidden_files/item-buff-table-full-200-20261109.md`. The buff table.
- MISSING. `hidden_files/common-items-catalogue-20261109.md`. The common-items catalogue.
- MISSING. `hidden_files/new-beliefs-master-20261109.md`. The beliefs master.
- MISSING. `hidden_files/thin-genre-new-items-20261110.md`. The thin-genre items file (D261–D286, DRAFT).

Also missing, because those files are missing:

- The 435 item rows, one per id, with a tag or an untagged reason.
- Catalogue rows, buff-table rows, belief-master rows, and thin-genre item bodies.
- The per-genre chest placement table and the genre loot weightings L09 says it carried forward by reference.
- Combat-file Hold sentences. This folder does not supply replacement wording.

Present and usable: this update's B2-11 section, the standard at the top of that file, register items 17, 18, 26, and 30, L09 as a DESIGN DRAFT (433 lines, on disk), and this note. L09's grouped disposition is a draft argument. It is not a tag table this folder may emit.

## 5. Review boundary

CODE NOT REVIEWED.

The coder owns `index.js`, `test.js`, and `STATUS.json` in this folder. This overseer does not write them and does not grade them.

Out of bounds: `phone/`, `host/`, masters (beliefs master, buff table, catalogue, weapons master, class file), other lanes, the decisions PDF, resolving a blocker, writing a 435-row tag table, inventing an item, locking HOLD-OUT, locking Kirpan as dagger-class, locking clothes reading (b), locking thrown-retrievable, picking a section 2 item, exporting a CEO field, claiming a live PASS, claiming a sim PASS.
