# Class locks — affinity status overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score. `simPassClaimed` is false. `livePassClaimed` is false.

Lane folder: `D:\AR-Party-Horror\sim\class-locks`. This file is the only write. `index.js` and `test.js` already sit in the folder. This round does not grade them.

Spec read: `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md` section 4 (lines 114–119) and the open register item 9 (line 418); `D:\AR-Party-Horror\sim\part2\hidden_files\decisions-20261110-user-locks.md` §P uses restatement and §R numbers lock. Ian already locked the affinity percents. §R locks L2/L3 affinity at +20%/+30% with L1 +10% already locked. This sheet locks status only.

The outline line that still calls L2 and L3 DRAFT is stale. It is section 4: "Affinity ladder — L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT". Open register item 9, "L2 +20% / L3 +30% affinity percentages (DRAFT)", is the same stale label. The "percentages stay DRAFT" clause on the level-orders bullet in that section is stale for these three percents. This note does not edit the outline.

`phone/` and `host/` stay untouched. This round is a sim contract. It is not a phone build.

## 1. Acceptance checks

A later person passes or fails the lane deliverable (`index.js`, `test.js`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Review line | This note contains the line CODE NOT REVIEWED. `livePassClaimed` is false. `simPassClaimed` is false. | That line is missing, or this round grades coder files, or either claim is true. |
| L0 | `AFFINITY.L0.status` is `OPEN`. `AFFINITY.L0.percent` is 0. | L0 is closed, or its percent is not 0. |
| L1 | `AFFINITY.L1.percent` is 10. `AFFINITY.L1.status` is `LOCKED`. | The percent moves off 10, or the status leaves `LOCKED`. |
| L2 | `AFFINITY.L2.percent` is 20. `AFFINITY.L2.status` is `LOCKED`. | The percent moves off 20, or the status is still `DRAFT` or anything other than `LOCKED`. |
| L3 | `AFFINITY.L3.percent` is 30. `AFFINITY.L3.status` is `LOCKED`. | The percent moves off 30, or the status is still `DRAFT` or anything other than `LOCKED`. |
| Uses | `USE_LEVELS` is L0 3, L1 4, L2 5, L3 6, all integers. | A use count changes, or a use count is not an integer. |
| Percent scope | The percent applies to duration and to damage. | The percent changes a use count, or a movement speed. |
| Standing rows | Karen purse and hoarder stay as they are. | Purse or hoarder is rewritten. |
| Uninvented | Belief level orders, XP thresholds, and the CEO mechanic are absent from this sheet. | This sheet lists a belief order, an XP threshold, or a CEO mechanic. |
| Bounds | Writes from this round stay this `OVERSEER.md`. | `index.js`, `test.js`, `phone/`, `host/`, or any other folder is edited. A commit is made. |

Required later assertions, exact names: `AFFINITY.L2.status === 'LOCKED'`; `AFFINITY.L3.status === 'LOCKED'`; percents stay 10, 20, 30; L0 status stays `'OPEN'`; `USE_LEVELS` stay 3, 4, 5, 6; `simPassClaimed` and `livePassClaimed` stay false.

## 2. Status lock

Percents stay the numbers Ian already locked. L2 and L3 status become `LOCKED`. L1 status stays `LOCKED`. L0 stays `OPEN` at 0%.

| Level | percent | status | What this sheet does |
|---|---|---|---|
| L0 | 0 | `OPEN` | Stays open. Percent stays 0. |
| L1 | 10 | `LOCKED` | Stays +10% `LOCKED`. |
| L2 | 20 | `LOCKED` | Stays +20%. Status becomes `LOCKED`. |
| L3 | 30 | `LOCKED` | Stays +30%. Status becomes `LOCKED`. |

`AFFINITY.L0.percent` is 0. `AFFINITY.L0.status` is `OPEN`. `AFFINITY.L1.percent` is 10. `AFFINITY.L1.status` is `LOCKED`. `AFFINITY.L2.percent` is 20. `AFFINITY.L2.status` is `LOCKED`. `AFFINITY.L3.percent` is 30. `AFFINITY.L3.status` is `LOCKED`.

## 3. Uses

Uses stay the 2026-11-10 integers. The affinity percent does not change them.

| Level | `USE_LEVELS` |
|---|---|
| L0 | 3 |
| L1 | 4 |
| L2 | 5 |
| L3 | 6 |

`USE_LEVELS.L0` is 3. `USE_LEVELS.L1` is 4. `USE_LEVELS.L2` is 5. `USE_LEVELS.L3` is 6. Each value is an integer.

## 4. Where the percent applies

The percent applies to duration and to damage. The percent applies to use counts never. A +10%, +20%, or +30% does not add a use and does not make a use fractional.

This sheet adds no movement-speed buff. The percent does not change player movement speed.

## 5. Left as they are

Karen purse and hoarder stay as they are. The standing example in section 4 of the outline stays the standing example: always carrying purse, 2 inventory slots to 4, hoarder, cannot put items down once picked up. This sheet does not rewrite that example.

This sheet does not invent belief level orders. Orders already locked elsewhere stay where they are. This sheet does not copy them and does not add one.

This sheet does not invent XP thresholds. Thresholds stay outside this folder.

This sheet does not invent the CEO mechanic. The CEO line stays the user's words in the outline. The concrete mechanic stays outside this folder.

## 6. Locked contract fields

| Field | Value |
|---|---|
| `AFFINITY.L0.percent` | 0 |
| `AFFINITY.L0.status` | `OPEN` |
| `AFFINITY.L1.percent` | 10 |
| `AFFINITY.L1.status` | `LOCKED` |
| `AFFINITY.L2.percent` | 20 |
| `AFFINITY.L2.status` | `LOCKED` |
| `AFFINITY.L3.percent` | 30 |
| `AFFINITY.L3.status` | `LOCKED` |
| `USE_LEVELS.L0` | 3 |
| `USE_LEVELS.L1` | 4 |
| `USE_LEVELS.L2` | 5 |
| `USE_LEVELS.L3` | 6 |
| `simPassClaimed` | false |
| `livePassClaimed` | false |

## 7. Bounds

This round writes only `D:\AR-Party-Horror\sim\class-locks\OVERSEER.md`. No commit. `index.js` and `test.js` stay ungraded. `phone/`, `host/`, masters, CONTROL.md, and other folders stay untouched.

CODE NOT REVIEWED
