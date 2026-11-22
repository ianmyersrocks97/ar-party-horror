# Bag handles — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score. `simPassClaimed` is false. `livePassClaimed` is false.

Lane folder: `D:\AR-Party-Horror\sim\bag-handles`. This file is the only write. `index.js`, `test.js`, and `STATUS.json` already sit in the folder. This round does not open them and does not grade them.

Spec read: `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md`, section 7, the handles / interiors bullet (line 225), and `D:\AR-Party-Horror\sim\part2\hidden_files\decisions-20261110-user-locks.md` rows C1 and C2. Section 7 lock for this lane: handles and interiors unlock separately, and both are cosmetic only. The fourteen descriptors stay OPEN. This note does not pick a closest interior. This note does not invent bag interior rows.

`phone/` and `host/` stay untouched. `sim/bag-open` stays untouched. This round is a sim contract. It is not a phone build.

## 1. Acceptance checks

A later person passes or fails the lane deliverable (`index.js`, `test.js`, `STATUS.json`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Review line | This note contains the line CODE NOT REVIEWED. `livePassClaimed` is false. `simPassClaimed` is false. | That line is missing, or this round grades coder files, or either claim is true. |
| Separate unlock | `unlockSeparately` is true. Handles and interiors unlock separately. | One unlock grants the other. |
| Cosmetic | `cosmeticOnly` is true. Handles and interiors change appearance only. | A handle or an interior changes stats, slots, damage, noise, channel time, or open rules. |
| Fourteen | `descriptors.length` is 14. Names and order match section 2. | A name is missing, added, renamed, or reordered. |
| Unmatched | Every descriptor has `status` `OPEN` and `matchedInterior` null. | Any descriptor is closed, or any `matchedInterior` is set. |
| No closest pick | No closest interior is chosen for any of the fourteen. | A closest interior is written onto a descriptor. |
| No invented interiors | The module ships no bag-interior catalogue rows. | Interior bodies, BI rows, or a reconciliation table are invented. |
| Borderline | `single-pocket` is flagged `BI-17` with `assigned` false. `coin-purse pocket` is flagged `BI-22` with `assigned` false. | Either flag is copied into `matchedInterior`, or `assigned` is true. |
| Unknown | An unknown descriptor stays `OPEN` with `matchedInterior` null, and is not appended. | An unknown name is matched, closed, or added to `descriptors`. |
| Bounds | Writes from this round stay this `OVERSEER.md`. A later deliverable stays in this folder. | `phone/`, `host/`, `sim/bag-open`, a master, CONTROL.md, or another lane is edited. |

Required later assertions, exact names: `descriptors.length === 14`; every `matchedInterior === null`; `cosmeticOnly === true`; `unlockSeparately === true`; the two borderline rows have `assigned === false`; `simPassClaimed === false`; `livePassClaimed === false`.

## 2. Fourteen descriptors

Order is the outline order. Each row is a handle descriptor. Each row stays unmatched. `matchedInterior` is null. Status is `OPEN`.

| Order | name | status | matchedInterior |
|---|---|---|---|
| 1 | `flat document-sleeve` | OPEN | null |
| 2 | `heavy-load compartment` | OPEN | null |
| 3 | `soft-lined pocket` | OPEN | null |
| 4 | `waterproof sea-chest` | OPEN | null |
| 5 | `open basket-weave` | OPEN | null |
| 6 | `natural-fibre` | OPEN | null |
| 7 | `rolling-case` | OPEN | null |
| 8 | `overgrown/vine-lined` | OPEN | null |
| 9 | `feather-lined` | OPEN | null |
| 10 | `evidence-pocket` | OPEN | null |
| 11 | `umbrella-pocket` | OPEN | null |
| 12 | `shell-lined pocket` | OPEN | null |
| 13 | `gambler's pocket` | OPEN | null |
| 14 | `paint-splattered work` | OPEN | null |

`descriptors` is that table. `descriptors.length` is 14.

## 3. Locked contract fields

| Field | Value |
|---|---|
| `unlockSeparately` | true |
| `cosmeticOnly` | true |
| `descriptors.length` | 14 |
| every `status` | `OPEN` |
| every `matchedInterior` | null |
| `simPassClaimed` | false |
| `livePassClaimed` | false |

`unlockSeparately` true means a handle unlock does not unlock an interior, and an interior unlock does not unlock a handle. `cosmeticOnly` true means neither changes stats, slots, damage, noise, the bag-open channel, or whether the bag opens.

## 4. Borderline flags

These two names are outside the fourteen. A flag is a mark for the user. It is not an assignment. `assigned` is false on both. Neither flag is copied into `matchedInterior`. This note does not describe what BI-17 or BI-22 look like.

| name | flaggedInterior | assigned | matchedInterior |
|---|---|---|---|
| `single-pocket` | `BI-17` | false | null |
| `coin-purse pocket` | `BI-22` | false | null |

## 5. Unknown descriptor

A name that is not one of the fourteen, and not one of the two borderline names, stays `OPEN` with `matchedInterior` null. It is not appended to `descriptors`. `descriptors.length` stays 14.

## 6. Closest interior

Outline section 7 and decisions C1 name a closest-match rule, and they leave the fourteen OPEN for the user to pick a closest interior or leave them unmatched. This contract leaves them unmatched. No closest interior is picked. No interior id is written onto any descriptor.

## 7. Sources

Checked 2026-11-11 by filename under `D:\AR-Party-Horror`. No file matched `bag-*-variations-20261110.md`. None were in `D:\AR-Party-Horror\sim\part2\hidden_files`.

| Input the outline names | Status |
|---|---|
| `hidden_files/bag-handles-variations-20261110.md` | MISSING |
| `hidden_files/bag-insides-variations-20261110.md` | MISSING |

Those files are the outline's handle table and interior table. They are not on disk, so this note does not copy a reconciliation table, does not summarize interior rows, and does not invent BI bodies. The fourteen names above are the names printed in section 7 and in decisions C1. They are descriptors only.

The bag-open channel, the AND-rule, and the fixed 3s open live in section 7 and in `sim/bag-open`. They are outside this folder.

## 8. Bounds

This round writes only `D:\AR-Party-Horror\sim\bag-handles\OVERSEER.md`. No commit. `index.js`, `test.js`, and `STATUS.json` stay ungraded. `sim/bag-open`, `phone/`, `host/`, masters, CONTROL.md, and other lanes stay untouched.

CODE NOT REVIEWED
