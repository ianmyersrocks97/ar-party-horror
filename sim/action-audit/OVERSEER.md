# Action audit — Grok mini-overseer

CODE NOT REVIEWED

Lane: `D:\AR-Party-Horror\sim\action-audit` only. This round writes this file and nothing else. `index.js`, `test.js`, and `STATUS.json` are not created. No JavaScript is graded. No commit.

Source: `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md` section 6, the sim-check sentence (line 202). An attack records damage, cooldown, sanity cost, and an audit entry. This sheet is that slice. It is not a sim PASS. It is not a live PASS.

`simPassClaimed` stays false. `livePassClaimed` stays false.

The rest of that sentence (the monster stays on the anchor graph and out of no-go space; ALL-STOP is under 2s from Play) stays outside this folder. `phone/`, `host/`, and `sim/combat-gestures` stay untouched. This sim does not write the host audit log.

## Pass/fail

A later person applies this table to the lane deliverable. This round does not apply it. Any one miss fails the lane. A sim result is not a live PASS.

| Check | PASS | FAIL |
|---|---|---|
| Review line | This note contains the line CODE NOT REVIEWED. `livePassClaimed` is false. `simPassClaimed` is false. | That line is missing, this round grades coder files, or either claim is true. |
| Spear | Spear `damage` is 20 and `damageStatus` is `LOCKED`. | Spear damage is any other number, or `damageStatus` is not `LOCKED`. |
| Eight bases | The only locked base damages are gun 20, punch 10, spear 20, trident 20, cattle prod 10, bow short 10, sword 20, axe 20. Each uses `damageStatus` `LOCKED`. | A locked base is changed, added, or dropped. An older section 6 draft is copied in (gun 25, punch 15, sword 25, axe 25, bow draw-tier damages). |
| Cooldown | On each of the eight, `cooldown` is null and `cooldownStatus` is `DRAFT`. | `cooldown` is a number, or `cooldownStatus` is not `DRAFT`. |
| Sanity cost | On each of the eight, `sanityCost` is null and `sanityCostStatus` is `DRAFT`. | `sanityCost` is a number, or `sanityCostStatus` is not `DRAFT`. |
| Unknown | An unknown action returns `status` `OPEN` and has no numeric damage. | A number is invented, or `status` is `LOCKED` or `DRAFT`. |
| Audit entry | The entry has `seq`, `type`, `payload`, `prevHash`, and `hash`. | Any of those five fields is missing. |
| Tamper | After `payload` is changed, `verify()` fails. | `verify()` still treats the chain as intact. |
| Host log | This sim does not write the host audit log. | A write lands in `host/`. |
| Claims | `simPassClaimed` is false. `livePassClaimed` is false. | Either value is true. |
| Bounds | Writes from this round stay this `OVERSEER.md`. | `index.js`, `test.js`, `STATUS.json`, `phone/`, `host/`, `sim/combat-gestures`, or any other folder is edited. A commit is made. |

## Locked base damage

Order is the lock list. Damage is the pre-tier base. Cooldown and sanity cost stay draft.

| Action | damage | damageStatus | cooldown | cooldownStatus | sanityCost | sanityCostStatus |
|---|---|---|---|---|---|---|
| `gun` | 20 | LOCKED | null | DRAFT | null | DRAFT |
| `punch` | 10 | LOCKED | null | DRAFT | null | DRAFT |
| `spear` | 20 | LOCKED | null | DRAFT | null | DRAFT |
| `trident` | 20 | LOCKED | null | DRAFT | null | DRAFT |
| `cattle prod` | 10 | LOCKED | null | DRAFT | null | DRAFT |
| `bow short` | 10 | LOCKED | null | DRAFT | null | DRAFT |
| `sword` | 20 | LOCKED | null | DRAFT | null | DRAFT |
| `axe` | 20 | LOCKED | null | DRAFT | null | DRAFT |

Section 6 still prints older timing drafts (swing, recovery, cooldown seconds, gun 25, punch 15, sword/axe 25, bow draw tiers). Those seconds and those older damages stay unpicked. This sheet locks the eight bases above and leaves every cooldown and every sanity cost null with status `DRAFT`.

## Unknown action

A name outside the eight returns `status` `OPEN`. `damage` is null. No numeric damage, cooldown, or sanity cost is invented. The name is not appended to the locked table.

## Audit entry

An attack in this sim records one audit entry beside the damage, cooldown, and sanity cost. The entry has these fields:

| Field | Required |
|---|---|
| `seq` | yes |
| `type` | yes |
| `payload` | yes |
| `prevHash` | yes |
| `hash` | yes |

A tamper of `payload` breaks `verify()`. After that change, `verify()` fails. The chain is no longer intact.

This sim does not write the host audit log. The entry and the tamper stay inside this lane. `host/` is not a write target. The outline skeleton in section 1 also names `ts` and SHA-256 over canonical fields plus `prevHash`. This sheet does not add `ts` as a required field and does not grade a host-log copy.

## Required later assertions

A later test asserts these. This round does not run that test.

- Spear `damage` is 20 and `damageStatus` is `LOCKED`.
- An unknown action has no numeric damage.
- `cooldown` is null and `cooldownStatus` is `DRAFT`.
- `sanityCost` is null and `sanityCostStatus` is `DRAFT`.
- `verify()` fails after a payload tamper.
- `simPassClaimed` is false.
- `livePassClaimed` is false.

## Left outside this sheet

- Spell costs, shop prices, and every action outside the eight. Those return `OPEN` and no invented number.
- Cooldown seconds, sanity-cost amounts, bow draw tiers, gun ammo, noise radii, hit formulas, and monster health.
- Monster anchor-graph rules and the ALL-STOP timing check. Other folders own those.
- `sim/combat-gestures`. This lane does not edit it.
- The host audit log.

## Bounds

This round writes only `D:\AR-Party-Horror\sim\action-audit\OVERSEER.md`. No commit. No `index.js`. No `test.js`. No `STATUS.json`. `phone/`, `host/`, `sim/combat-gestures`, and every other folder stay untouched.

CODE NOT REVIEWED
