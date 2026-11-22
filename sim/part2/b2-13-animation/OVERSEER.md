# B2-13 overseer — Animation Authoring (UPDATED)

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-13-animation`
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-13 (lines 481–514) and the standard at the top of that file.
Branch map: B2-13, depends on NONE, Wave A.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.

CODE NOT REVIEWED

No live PASS. No sim PASS. A later person marks each check PASS or FAIL. This round does not run the tests and does not grade the coder.

The 452 pose rows stay out of this folder. They live in the missing lane file. This machine exports the section's counts and an empty `poseRows` array.

## 1. Acceptance checks

Score only the three deliverable files in this folder. A prose write-up in place of the exports below is a FAIL. Filling `poseRows` is a FAIL.

| ID | PASS | FAIL |
|---|---|---|
| A1 | `index.js` exports `animatedHands` as `false` and `handMesh` as `false`. `test.js` asserts `animatedHands === false`. | Either flag is `true`, a hand mesh or hand rig is exported, or the `animatedHands` assertion is missing. |
| A2 | `poseRows` is an empty array. `test.js` asserts `poseRows.length === 0`, so a length other than 0 fails the test. | `poseRows` is missing, is not an array, or contains any row. A test skips, warns, or still passes when the length is not 0. |
| A3 | Count exports are `authored` `452`, `remaining` `26`, `noPose` `8`. The remaining reason is E01–E30 unmapped. | The authored count is `479`, the remaining count is `30`, rows are invented to reach `452`, or a D-number is assigned to Block Glock or Skateboard. |
| A4 | `d13ReturnSec` is `10`. `test.js` asserts `d13ReturnSec === 10`. | The return is any other duration, or the assertion is missing. |
| A5 | D164 exports damage `30`, stun `6` seconds, and silences noise sense. `bossMovementLockCapSec` is `1` on its own field. | D164's stun is rewritten to `1`, the silence flag is dropped, or the boss cap is stored in the D164 stun field. |
| A6 | D176 exports damage `10`, stun `10` seconds, and rally. | Any of those three is missing or changed. |
| A7 | Framing exports bottom cut `25` percent and item max `50` percent of screen height. Flourishes are ambient inspections. `flourishAttackMotion` is `false`. | An attack, a strike, a shot, a thrust, or a punch is stored as a flourish. The cut or the max height is a different percent. A rendered hand is required in frame. |
| A8 | Flourish duration `2` seconds, if exported, has status PROPOSED. Register item 40 stays OPEN, and right-palm-up shield is not locked text. | Duration `2` is marked USER-LOCKED, or right-palm-up shield is stored as locked text. |
| A9 | Every blocker in §2 is OPEN in `STATUS.json`. No option is selected. | Any blocker is resolved, or one side of an open pair is shipped as the decision. |
| A10 | Missing inputs in §4 stay listed. No pose row, flourish row, gesture-family body, template-field name, or D01 example is written. | Any of those bodies is reconstructed. A new framing code is added beyond the eight names in the section. A URL is invented. |
| A11 | Writes stay inside this folder. | `phone/`, `host/`, a master, or another lane is edited. A live PASS is claimed. |
| A12 | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades the coder. |

Required test assertions, exact names: `animatedHands === false`; `poseRows.length === 0`; `d13ReturnSec === 10`.

Export names a person looks up:

| Name | Value |
|---|---|
| `animatedHands` | `false` |
| `handMesh` | `false` |
| `poseRows` | `[]` |
| `authored` | `452` |
| `remaining` | `26` |
| `noPose` | `8` |
| `d13ReturnSec` | `10` |
| `d164Damage` | `30` |
| `d164StunSec` | `6` |
| `d164SilencesNoiseSense` | `true` |
| `d176Damage` | `10` |
| `d176StunSec` | `10` |
| `d176Rally` | `true` |
| `bossMovementLockCapSec` | `1` |
| `bottomCutPercent` | `25` |
| `itemMaxScreenHeightPercent` | `50` |
| `flourishAttackMotion` | `false` |

`remaining` carries the reason E01–E30 unmapped. The section's pose arithmetic is `452` authored + `26` remaining + `8` no-pose. The parent file's `479` remaining figure did not close. It is not an export.

Section breakdown, checked only when the deliverable includes it. The parts are `40` COM weapons (including the COM-33b bat-shank break state), `13` new-belief weapons/headliners, `36` pantheon E31–E66, `45` COM useful items, `132` remaining D-items, `56` new-belief D201–D260, `130` sarcastic S-items. Those seven parts sum to `452`. A different split is a FAIL. Omitting the split is allowed. Block Glock and Skateboard sit inside the `452` as PROPOSED items with no D-number.

The eight framing-code names in the section are F-GENERAL, F-BOTTLE, F-BLADE, F-MAG, F-SMALL, F-WORN, F-FLAT, F-HEAVY. Their field definitions are missing with the template. Copying the eight names is allowed. Defining a ninth code, or filling poses under these codes, is a FAIL.

## 2. Blockers

Copied from B2-13 and from the register items that name this lane. Status stays OPEN. Not resolved. No option picked.

| ID | OPEN question |
|---|---|
| B1 | Flourish duration. Research §4.5 says 0.3–1.0s. An inspection needs ~2s. DRAFT 2s is proposed. One lock would settle all 512 poses. Register item 34. |
| B2 | Flourish trigger. Idle-3s auto, and tap-to-inspect, are both proposed. |
| B3 | E01–E30 ID mapping. It lives in class-file Part 1B and was not guessed in L11. |
| B4 | Thin-genre D261–D286 count basis (OQ-L8). |
| B5 | D294 Spicy Pocket Sand versus the M-01 salt rule (OQ-L2, merge C25). Register item 37. Same question as B2-12 and B2-15. |
| B6 | Eight no-model items. D236 The Long Sigh is the section's example: a breath/sound performance with no AR model. Tracker-only, with no Tripo prompt, is PROPOSED. |
| B7 | HOLD-OUT rename. The Hold terminology collision. Same decision as B2-11. Register item 17. |
| B8 | Worn-item inspect versus worn effect. |
| B9 | Bottle framing conflict: general versus fire-out equipped. |
| B10 | Pose authoring location: Blender versus Unity. |
| B11 | Crane/Eagle feather near-duplicate. The section's note "same family, different VFX/audio" is a recommendation sitting inside this open question. |
| B12 | Sex Toys Basket explicitness boundary, and its two-object pose. The section's note "kept non-explicit" is a recommendation sitting inside this open question. |
| B13 | Red Cap inspect versus the card rule. |
| B14 | "Right-palm-up shield" source (merge C13). Register item 40. No verbatim line was found in the files L05 read. Do not cite it as locked text until the source is located. Blocks citing it as locked (B2-07, B2-13). |

Register item 12 (animation re-base) is already RESOLVED in the pack by the §3E lock. It is not an open question. The three §3E values stay the A4–A6 exports. This note does not re-decide them.

## 3. USER-LOCKED versus PROPOSED

USER-LOCKED facts this lane carries. They are the pack's marks. They are not re-derived.

- No animated hands and no hand mesh. No hand model, no hand rig, and no first-person arms mesh is rendered. The real hand holds the item. Flourishes and poses are item-only motion. The fist is the real hand in a fist grip. Hands are never needed in frame.
- Visual framing. Equipped items lose their bottom 25 percent under the phone framing. An item maxes at 50 percent of screen phone height. A bottle shows its top 75 percent. A sword does not show its handle. A magnifying glass does not show the bottom 50 percent of its handle.
- Flourish direction. Ambient inspections: rotate the item left and right, hold it sideways a little, examined up close, first person. Water bottles and weapons use different interaction types. The pack does not spell those two motions out. Attack motion stays out of a flourish.
- Movement-speed ban. No player move-speed increase or decrease. Speed effects are channel and item-use speed only.
- ×10 rule binds the branch. D164's locked 6s stun stays 6s. It is not snapped to a multiple of 10.
- §3E, locked to export. D13 Arrow of Rama return 10s. D164 Storm Lightning 30 damage, 6s stun, silences noise sense. The 6s is E07's value inherited via the reskin claim. D176 Patriot Eagle 10 damage, stun 10s, plus rally.
- Boss movement-lock cap. Boss break-free caps movement-locking control at 1s on a boss. That cap is a separate rule. It leaves D164's 6s as 6s.

The section names these as locked gestures: katana overhead strike, gun vertical fist, bow pull-down, spear push/pull/shake Reading A, punch fist-forward, crucifix/candle vertical fist grip. Their verbatim source lines are in the missing animation files. This lane may copy those six names. It does not author their clips. Shield RIGHT PALM UP is the seventh name in that same sentence and is B14. It is not locked text.

PROPOSED recommendations. None of these is a lock. Shipping one as locked behavior is an A8 or A9 FAIL.

- Flourish duration ~2s (B1). The research range 0.3–1.0s is also unresolved.
- Flourish trigger: idle-3s auto, or tap-to-inspect (B2).
- Selection rule: 37 active belief weapons + 23 highest-priority non-weapon canonicals = top 60. The section marks this DRAFT.
- Block Glock and Skateboard are inside the 452 count, with no D-number.
- Eight no-model items as tracker-only, with no Tripo prompt (B6). D236 is the example, not a completed roster of eight.
- Crane/Eagle feather as the same family with different VFX/audio (B11).
- Sex Toys Basket kept non-explicit, with a two-object pose (B12).
- Named references, with no URLs in the pack: Quaternius UAL, CMU retarget, Kevin Iglesias FREE, CuiGames first-person viewmodels, Rokoko Vision free tier.

Pack-wide USER-LOCKED rules still bind this branch and are not an animation spec to expand: V2 haunt math, damage tiers, uses ≠ durability, affinity, combo Reading A, crafting, shop prices, bag, hacker discount, economy and boss anchors, Health/Sanity, multi-use formula, chest placement, TV-room L-formation. Mystery-box numbers stay PROPOSED in the pack. AI-generated horror assets stay PARKED. This lane does not build those systems.

## 4. MISSING

`hidden_files/` is not on this machine. Checked 2026-11-11, these paths were absent: `D:\AR-Party-Horror\hidden_files`, `D:\workspace\goals\ar-party-horror-game-design\hidden_files`, `C:\Users\ianmy\workspace\goals\ar-party-horror-game-design\hidden_files`, `C:\workspace\goals\ar-party-horror-game-design\hidden_files`.

These stay MISSING. Do not reconstruct them.

- `hidden_files/gap-lane-11-animation-authoring-fleshed-20261110.md` (632 lines). The 452 pose rows, the 60 flourish rows, and the 60 anchor poses.
- `hidden_files/animation-authoring-20261110.md` (248 lines). The 10-field template, the worked D01 Crucifix example, and the parent F-04/F-31/F-33 rows.
- `hidden_files/first-person-animations-research-20261110.md`. The G01–G26 map, the ~32 base clips, the uniqueness system, open locks §8, and research §4.5.
- `hidden_files/multi-use-items-combos-20261110.md`. Framing detail beyond the standard's 25 percent / 50 percent rules.
- `hidden_files/weapon-conflicts-resolved-20261110.md`. The L32, L132, and L146 citations. The §3E values are in this update. The citation file is not here, so this round does not re-verify those lines.
- Class-file Part 1B. The E01–E30 ID mapping (B3).
- The 10 template field names. The section says every row uses them. It does not list them.
- The eight dropped D-item identities behind `noPose` `8`. The count is in the section. The identities are not, except that the section records them as NO POSE.
- Which four IDs inside E01–E30 are outside the 26 remaining poses. The section states both facts and does not list the split.
- `hidden_files/part-2-build-branches-20261110.md` and `hidden_files/merge-report-20261110-gap-wave.md`, including the C13 table. The update names C13. It does not paste C13's source line.
- The verbatim right-palm-up line L05 did not find (B14).

Present and usable: this update's B2-13 section, the standard, register items 12, 17, 34, 37, and 40, and this note.

The 26 gesture families are a section claim that the map exists in the lane file. The family bodies stay MISSING. A count of 26 families may be stated as that claim. Invented family rows are a FAIL. The 26 families and the 26 remaining poses are separate facts.

## 5. Review boundary

CODE NOT REVIEWED

Coder files in this folder are outside this round, whether they are present, partial, or still being written. Do not pass them. Do not fail them.

Out of bounds: `phone/`, `host/`, masters (`*-master-*`, the class file, the buff table, the catalogue, the weapons master), other lanes, resolving a blocker, authoring pose rows, claiming a live PASS.
