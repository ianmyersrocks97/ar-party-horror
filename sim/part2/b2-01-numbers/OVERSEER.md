# B2-01 overseer — Numbers + Economy Sim

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-01-numbers`
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-01 (lines 115–143) and the standard at the top of that file.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.

CODE NOT REVIEWED

No live PASS. No sim PASS. A later person marks each check PASS or FAIL.

## 1. Acceptance checks

Score only the three deliverable files in this folder. The module is tunable tables and functions. A prose write-up in place of exports is a FAIL.

| ID | PASS | FAIL |
|---|---|---|
| A1 | `index.js` exports the locked tables and functions in §3. | The deliverable is prose, or a locked value is missing, renamed, or recalculated into a different number. |
| A2 | `test.js` asserts every locked value in §3, including the worked `tierThenAffinity` products and `pawnBase(60) === 30`, `pawnBase(180) === 90`. | A locked value has no assertion, or a test expects own-class pawn `40` or off-class pawn `100` as the locked result. |
| A3 | `test.js` asserts the off-class hacker question is BLOCKED. | The test expects the discount to apply off-class, or expects it to be refused as a locked rule. |
| A4 | `STATUS.checks.pawnExamples` stores the computed weapon `60` / off-class `180` breakdown from §3. | The examples are the constants `40` and `100`, or the off-class example is missing. |
| A5 | `STATUS.missing` lists the four absent file fixes in §5. | A fix is marked applied, or any of those source files was created. |
| A6 | Every blocker in §2 stays OPEN. Proposed values stay labeled PROPOSED. | Code or STATUS locks a blocker, including solo `130`/`390`, off-class hacker, or Block Glock `30`. |
| A7 | `blockGlock` is exported as `30` with status DRAFT. | It is omitted, given another number, or marked LOCKED. |
| A8 | `performanceCapPerHaunt` is `200` and `traitorCapT04PerHaunt` is `50`. The value `200` is not stored as a traitor cap. | `200` is the traitor cap, or T-04 is missing. |
| A9 | Mystery-box pricing does not multiply by `offClassMultiplier`. Shop off-class price is `shopPrice * 3`. | The `3×` is applied inside the mystery box, or the shop multiplier is not `3`. |
| A10 | No CEO field, skim, salary, or percentage exists. | Any CEO money rule is implemented. |
| A11 | Nothing outside this folder is created or edited. Masters stay untouched. | A master, a source fix file, `phone/`, `host/`, or another branch file changes. |
| A12 | `hackerPercent(30)` is `30` and own-class weapon price at 30s is `42` (`60 * 0.7`), with no ×10 snap. | The 30s own-class weapon price is `40`, `60`, or any rounded substitute. |
| A13 | `tierThenAffinity` multiplies tier then affinity and does not round. | The result is floored, rounded, or snapped to a multiple of 10. |
| A14 | Co-op anchor is `80` per round and `260` per haunt. `fullLoadoutCoins` is `200`. `200 / 80` is `2.5`. | The anchor is edited to absorb chest coins, or `fullLoadoutCoins` is the four-item sum `170`. |

`tierThenAffinity` products a person can recompute:

- `tierThenAffinity(10, 1, 1, false)` = `10 * 1 * 1.1` = `11`
- `tierThenAffinity(20, 2, 2, true)` = `20 * 1.3 * 1.2` = `31.2` (match does not change tier 2)
- `tierThenAffinity(20, 3, 3, false)` = `20 * 1.5 * 1.3` = `39`
- `tierThenAffinity(20, 3, 3, true)` = `20 * 1.8 * 1.3` = `46.8`

Float noise on a product is acceptable. An integer round of any of those results is a FAIL.

`pawnBase` a person can recompute:

- `pawnBase(60)` = `floor((60 * 0.5) / 10) * 10` = `30`
- `pawnBase(180)` = `floor((180 * 0.5) / 10) * 10` = `90`
- `180` is `60 * offClassMultiplier` for the shop example

Required `STATUS.checks.pawnExamples` fields: weapon shop `60`, off-class shop `180`, pawn bases `30` and `90`, `goldBonus` `10`, `spentFlat` `10`, `combinedBonus` `20`. The terms stay separate. `40` and `100` are not stored as the locked pawn totals.

## 2. Blockers

Copied from B2-01. All stay OPEN. Do not pick one. A recommendation in §4 is not a resolution.

| ID | OPEN question |
|---|---|
| B1 | Blessing water vs healing item: one item or two. |
| B2 | Haunts per night. |
| B3 | Whether the Hacker discount cuts off-class prices. |
| B4 | Whether L2 myth D-items take the 3×. |
| B5 | One XP pool or two. |
| B6 | Solo premium. |
| B7 | Traitor steal amounts. |
| B8 | Roamer earnings. |
| B9 | Whether Steps, Keys, and Sigils are cut as currencies. |
| B10 | Token price. |
| B11 | O-18 build rule and level-up lock. |
| B12 | Chest coins on the 260 anchor (merge C11): absorb into the anchor, or bonus on top. |
| B13 | Karen "Health +2" (merge C14): Health is flat `100`; the +2 stat has no name in this pack. |
| B14 | EC-vs-Level binding rate (merge C8): which win rate the design targets. |

These previous blockers are already closed by the §R lock and are not questions: XP scale, gun and boss damage, belief threshold, Freeze duration, off-class multiplier, shop prices. The belief-threshold amount is not restated in B2-01. Do not invent one. Health `100`, Sanity `100`, and stats mean `5` are locked. O-18 is the remaining build-rule piece and stays B11.

B12, B13, and B14 have no recommendation in the section. Leave them as open options. Do not add a stat name, a chest-coin total, or a win-rate target.

## 3. USER-LOCKED

Facts the module carries. Do not re-derive them.

Shop, five slots. Sum is `200`. `fullLoadoutCoins = 200`.

| Slot | Price |
|---|---|
| necklace | 50 |
| blessing water | 30 |
| sound | 40 |
| weapon (rotating weapon spot) | 60 |
| healing | 20 |

The rotating weapon spot is filled each round from any weapon. An own-religion weapon is not guaranteed. Light has no shop price. The carried-loadout list (necklace, sound, weapon, healing water) stays a separate list from the five slots and does not replace `fullLoadoutCoins`.

Co-op anchor: `80` coins per round, `260` coins per haunt.

`offClassMultiplier = 3`. The superseded `5×` is not an export. The multiplier is a shop rule. It is not applied inside the mystery box. Mystery-box cost and pool numbers stay out of the locked exports.

Pawn terms, exported separately:

- `pawnBase(shopPrice) = floor((shopPrice * 0.5) / 10) * 10`
- `goldBonus = 10`
- `spentFlat = 10`
- `combinedBonus = 20`

Hacker, own-class only until B3 is decided: `hackerPercent(seconds) = min(30, max(0, seconds))`. That is 1% per second, capped at 30. Own-class price at 30 seconds is `price * 0.7`. Weapon `60` becomes `42`. The `42` is a true percentage and stays `42`.

Combat:

| Name | Value |
|---|---|
| gun | 20 |
| bossDamage | 20 |
| punch | 10 |
| spear | 20 |
| trident | 20 |
| cattleProd | 10 |
| bowShort | 10 |
| sword | 20 |
| axe | 20 |
| bossHp | 200 |
| bossHpSolo | 100 |
| stunDamage | 50 |
| stunWindowSec | 5 |
| stunSec | 2 |

`stunDamage 50` inside `stunWindowSec 5` produces `stunSec 2`. Gun `25` is not a live option.

`tierThenAffinity(base, tier, affinityLevel, religiousMatch)` selects the tier multiplier first, then the affinity multiplier, then multiplies. No rounding.

| Input | Multiplier |
|---|---|
| tier 1 | 1 |
| tier 2 | 1.3 |
| tier 3 | 1.5 |
| tier 3 and religiousMatch | 1.8 |
| affinityLevel 1 | 1.1 |
| affinityLevel 2 | 1.2 |
| affinityLevel 3 | 1.3 |

`religiousMatch` selects `1.8` only at tier 3. Affinity L1 `+10%`, L2 `+20%`, and L3 `+30%` are the affinity column.

`freezeSec = 3`. `bossBreakFreeSec = 1`. Freeze `3` is a ×10 exception. Boss break-free caps movement-locking control on bosses at 1 second. `health = 100`. `sanity = 100`. `statsMean = 5`. Darkness is `-10` per 30 seconds. Light is `+10` per 30 seconds. The pack does not name which meter those two rates change. Do not assign one.

`performanceCapPerHaunt = 200` for the performance cap (the pack's P-01–P-10 label). `traitorCapT04PerHaunt = 50`. T-04 is the only per-haunt traitor cap. The ten performance rows are not in this pack. Do not invent them.

`ecTiers = {1: 500, 5: 1500, 10: 3000}`. `levelGates = [5, 10]`. The old sim gates `100` / `400` / `1,000` are superseded and are not live gates. XP scale is C6/roguelite: TV lines `×2.5–×5`, sim per-stop XP dropped. Pacing stays the §R approximates: Level 5 ≈ 6 haunts / 2 nights, Level 10 ≈ 24 haunts / 7 nights. Do not replace the approximates with a new count. XP is awarded at Debrief. The per-line XP table is missing with `hidden_files/`.

Binding constraints, failed if the module contradicts them: V2 haunt math is the live formula. `G` is the sum of all players' x+y+z. Genre = `G mod 11`. Archetype = `(G div 11) mod 12`. Game = `(G div 132) mod 11`. V1 is not a live option. No player move-speed increase or decrease. Stats reset each night. Coins persist only within the night. Uses formula standard is `3 + 1/level`. Bag channel `3s` and the look-back throw stun `2s` are locked elsewhere in the standard; this lane does not build bag or throw. If a throw-stun field is exported, it is a different field from `stunSec` and its value is `2`.

## 4. PROPOSED

One recommendation each, from the B2-01 section. None of these are locked. Shipping one as locked behavior is an A6 FAIL.

| ID | Recommendation |
|---|---|
| P1 | Blessing water and the healing item stay two items. Healing-item effect: `+30` Health only. Its price is the locked `20`. |
| P2 | 3 haunts per night. The pack says the locked 700 EC/night figure and the full-night XP figures are already built on that count. Do not re-derive 700 here. |
| P3 | Hacker discount does cut off-class prices. Illustration only: `180 × 70% = 126` at the 30s cap. B3 stays OPEN, so `126` is not an export and not a test expectation. |
| P4 | L2 myth D-items take the 3×. |
| P5 | One XP pool. The pack's reason: separate pools change haunts-to-Level-5 from `6.2` to about `12`. |
| P6 | Solo premium stays proposed at `130` per round and `390` per haunt. Pack wording to keep beside it: `1.5×` co-op, earned against `2.5×` the stops. Do not reconcile those words into a new round figure. |
| P7 | Traitor coin-steal `20`, hidden slot blocks `1` steal per haunt, haunt-side win pays `50`. |
| P8 | Roamer haunts match swarm pay, plus one extra R2 objective step at `+20` each. |
| P9 | Cut Steps, Keys, and Sigils as currencies. |
| P10 | Token is found, not bought, at `0` coins. |
| P11 | O-18 build rule: base `4 +2/+1/−1`, level-up `+1`, max `10`. |
| P12 | Party-pool coin split is rejected as reasoning: `50 ÷ 4 = 12.5` is dead under the ×10 rule. Recommendation: per-player split. Not a new payout number. |
| P13 | Traitor stop share of `÷4` is rejected as reasoning: `10 ÷ 4 = 2.5`. Recommendation: traitor-only stops. Not a new payout number. |
| P14 | Halving shop prices for kid/family tiers is rejected as reasoning: `25/15` breaks ×10. Recommendation: one price for all tiers. |
| P15 | Standard economy line, separate from P7: traitor hero `70` per round. Proposed only. |

`blockGlock = 30` is DRAFT. It is not a proposed lock and not a locked combat value.

## 5. MISSING

`hidden_files/` is not on this machine. Checked paths do not exist. Missing inputs stay missing. Do not invent rows, line numbers, paths, or numbers from them.

B2-01 inputs that stay unread:

- `hidden_files/numbers-economy-fleshed-20261110.md`
- `hidden_files/gap-lane-12-numbers-leftovers-20261110.md`
- `hidden_files/numbers-economy-sim-20261110.md` (assumptions A1–A11)
- `hidden_files/haunts-combat-stats-rules-20261109.md`
- `hidden_files/religion-levels-affinity-shop-20261109.md`
- `hidden_files/class-system-beliefs-professions-haunt-math.md`
- `hidden_files/item-buff-table-full-200-20261109.md`
- `hidden_files/gap-lane-09-multi-use-followups-20261110.md` (§7.4 chest coins)
- `hidden_files/gap-lane-20-economy-progression-20261110.md` (EC pacing)

Also missing, so the module must not invent them: the per-line C6 XP table, the sim's per-stop XP, the P-01–P-10 performance rows, chest loot rows, and any filename or line number the pack does not already print.

The four file fixes go in `STATUS.missing` as source files absent. Do not create the files. Do not edit masters.

| STATUS.missing label | Pack's fix | What this lane does |
|---|---|---|
| gun 25 → 20 | Haunts combat file still says gun 25 DRAFT | Source absent. Module gun is the locked `20`. `25` is not offered. |
| O-32 | C6 L11 probable typo `5,500` → `6,500` | Source absent. Do not invent the C6 file or the line. |
| O-33 | Shop-file "duration and uses" sweep and Part B L357 close-out | Source absent. Do not invent the shop file or L357. |
| O-34 | Boss-file Hacker label DRAFT → LOCKED | Source absent. Own-class Hacker in this module is still the locked percent function. The label edit waits for the file. |

## 6. Review state

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` were not graded in this round. This sheet does not say they pass.
