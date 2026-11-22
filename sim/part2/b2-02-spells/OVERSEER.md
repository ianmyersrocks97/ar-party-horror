# B2-02 overseer — 8-Spell List

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-02-spells`
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-02 (lines 145–168) and register items 4, 24, and 30.
Present source: `hidden_files/gap-lane-16-spells-open-locks-20261110.md`.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.

CODE NOT REVIEWED

No live PASS. No sim PASS. A later person marks each check PASS or FAIL.

`spells-fleshed-20261110.md` is absent. Its §1 cost table, skin tables, and prayer slots are not on this machine. L16 cites that file. L16 does not paste the other six spells' costs. A number that exists only as "as recorded" in the absent file is not an export.

## 1. Acceptance checks

Score only the three deliverable files in this folder. The module is data. A prose write-up in place of exports is a FAIL.

| ID | PASS | FAIL |
|---|---|---|
| A1 | `names` is the eight strings in §2, in that order, byte for byte. | A name is shortened, reordered, translated, or joined with a ninth spell. |
| A2 | `freezeSec` is `3` and `bossBreakFreeSec` is `1`. Both are status LOCKED. Affinity L1, L2, and L3 leave both values unchanged. | Either value is missing, changed, marked PROPOSED, or returned as `3.3`, `3.6`, `3.9`, `1.1`, `1.2`, or `1.3`. |
| A3 | `allEightOnceSanity` is `110` and `sanityMeter` is `100`. The meter stays `100`. | The sum is edited so it fits the meter, or the meter is raised to `110`. |
| A4 | Heal and Bargain store only the §4 figures, each with status PROPOSED. | Either block is marked LOCKED, a figure is replaced, or an affinity-scaled heal or bargain product is stored. |
| A5 | Ward, Banish, Reveal, Lure/Decoy, and Bless/Buff have no Sanity cost, cooldown, or duration. Freeze/Hold has no Sanity cost and no cooldown. | Any of those fields is filled. Filling them so the six plus Heal `10` plus Bargain `20` equal `110` is still a FAIL. |
| A6 | `flaskOnCast`, `dianeticsCasting`, and `roundLength` are `null`. | Any of the three is a string, a number, an option letter, or a boolean. |
| A7 | `prayersWritten` is `0`. No prayer body, quote, paraphrase, or `[USER TO RECORD]` slot is stored. | The counter is above `0`, or any prayer text is present. |
| A8 | `skinsWritten` is `0`. No per-belief skin row is stored. | The counter is above `0`, or a 26-belief or 208-row skin table is present. |
| A9 | The six questions in §6 stay OPEN. Each `selected` is `null`. | An option letter is stored, a recommendation is stamped LOCKED, or register items 24 or 30 are marked resolved. |
| A10 | Writes stay in this folder. | `phone/`, `host/`, a master, or another lane is edited. A live PASS is claimed. |

`test.js` asserts A1 through A9. A missing assertion is a FAIL of that check.

Coder files are outside this round even if they appear later. This round does not pass them and does not fail them.

CODE NOT REVIEWED

## 2. Eight names

Verbatim, in pack order. IDs are labels. The name string is the check.

| ID | Name |
|---|---|
| S-01 | Ward |
| S-02 | Banish |
| S-03 | Reveal |
| S-04 | Heal/Cleanse |
| S-05 | Lure/Decoy |
| S-06 | Freeze/Hold |
| S-07 | Bless/Buff |
| S-08 | Bargain/Trickster |

Required export: `names` equals that list in that order.

## 3. USER-LOCKED

Facts the module carries. Do not re-derive them.

| Field | Value | Status |
|---|---|---|
| freezeSec | 3 | LOCKED |
| bossBreakFreeSec | 1 | LOCKED |
| allEightOnceSanity | 110 | LOCKED |
| sanityMeter | 100 | LOCKED |

Freeze `3` is the ×10 exception from register item 4. Boss break-free `1` is the hard cap on that freeze. Affinity does not scale either field. The ladder L1 `+10%` / L2 `+20%` / L3 `+30%` stays a pack fact and is not applied to these two fields.

`110` is the cost of casting all eight spells once. `100` is the Sanity meter. The meter is the spell budget. The sum sits over the meter. The module reports both. It does not spend `110` against a meter of `100`, and it does not split `110` into per-spell costs.

L16 §4 records a numbers-file reading that a normal-monster freeze scales to `3.3` / `3.6` / `3.9`. The numbers file and `spells-fleshed-20261110.md` are absent. Those three products are not exports.

Sound stun `3` and catchphrase Q15 `10` / `20` / `30` are other mechanics. They are not `freezeSec`.

## 4. PROPOSED

Heal and Bargain only. Source is L16 §1 and §4. Status on every figure is PROPOSED. Shipping one as LOCKED is an A4 FAIL.

Heal/Cleanse, L16 §1:

| Field | Value |
|---|---|
| health | 30 |
| sanityGain | 20 |
| cursesCleared | 1 |
| uses | 1 |
| sanityCost | 10 |
| cooldownSec | 20 |

Bargain/Trickster, L16 §1 and §4:

| Field | Value |
|---|---|
| uses | 1 |
| sanityCost | 20 |
| coins | 10 |
| passageSec | 10 |
| twistSec | 5 |

`twistSec` stays `5` at every affinity. A scaled twist (`5.5`, `6`, `6.5`) is an invented number.

L16 also prints affinity products for the heal (`+33/+22`, `+36/+24`, `+39/+26`) and for the passage (`11` / `12` / `13`). This sheet does not export them. Storing them is an A4 FAIL.

L16's "10–30s per spell", the "10s-cooldown Ward", and the "30s caps Banish/Bargain" line are not a cost table. They are not exports.

## 5. Null fields

| Field | Value |
|---|---|
| flaskOnCast | null |
| dianeticsCasting | null |
| roundLength | null |

`null` means no option is applied. The cast result does not add the flask trade. Dianetics Book Token is neither a casting item nor a non-casting item in this module. Round length has no minute count and no end-condition enum.

## 6. OPEN

Copied from B2-02 and from L16. Status stays OPEN. `selected` stays `null`. Do not pick one.

| ID | Question | Options left open | Module field |
|---|---|---|---|
| O1 | Flask Heal (L16 OQ-S-27, Q-02) | A spell numbers win on cast and the flask trade stays item-only. B flask trade applies on every Heal cast. C reassign Belief 22 Heal to an item the user names. | flaskOnCast |
| O2 | D145 Dianetics Book Token (L16 OQ-S-37, Q-04, register 24) | A keep D145, add an offering exception, provisional name "Audit Bargain". B reassign the cast to D142, provisional name "Audit Bargain". C name "Dianetics Bargain" and keep D145. D keep "Bridge Bargain". The item call comes before the name. | dianeticsCasting |
| O3 | Round length (L16 OQ-S-21, Q-05, register 30) | A event-defined, length measured. B nominal clock plus objective end. C redefine Bless duration. No minute count is proposed. | roundLength |
| O4 | Spell vs catchphrase stacking (L16 OQ-01, Q-07) | Stacking allowed at two costs. One-or-the-other. | spellVsCatchphrase.selected |
| O5 | Reveal audience (L16 OQ-08) | Caster-only. Party-wide. | revealAudience.selected |
| O6 | Freeze palm vs shield palm (L16 OQ-12, Q-08) | UI mitigation, gestures kept. Gesture change. | freezePalm.selected |

O4, O5, and O6 export `selected: null` and the option labels. They do not export a chosen label as the live rule.

The flask item row cited inside O1 is `+20` Sanity and `−10` Health. That row is the tension's item side. It is not `flaskOnCast`. D218's stale `2` uses against the uses rule `3 + 1/level` stays unpicked with O1.

## 7. Counters

| Field | Value |
|---|---|
| prayersWritten | 0 |
| skinsWritten | 0 |

The pack's `208` prayers and `208` skins (32 exact fits, 16 nearest fits for Beliefs 21–26) describe the absent fleshed file. They are not a quota. Zero means zero rows. An empty placeholder row still counts as a row.

No sacred text is quoted or paraphrased. Quran, Guru Granth, Torah, the Dianetics Book, and the Emo self-harm boundary have no generated lines in this module.

## 8. MISSING

Checked `sim/part2/hidden_files/` on 2026-11-11. These B2-02 inputs are absent. Do not reconstruct them.

- `hidden_files/spells-fleshed-20261110.md` (pack says 862 lines)
- `hidden_files/spells-list-20261110.md` (pack says 544 lines)
- `hidden_files/catchphrases-master-20261109.md`
- `hidden_files/haunts-combat-stats-rules-20261109.md`
- `hidden_files/class-system-beliefs-professions-haunt-math.md`
- `hidden_files/numbers-economy-fleshed-20261110.md`

Present and usable: the B2-02 section, register items 4, 24, and 30, and gap-lane 16.

Because the fleshed file is absent, the module also leaves unset: Ward, Banish, Reveal, Lure/Decoy, and Bless/Buff costs, cooldowns, and durations; Freeze Sanity cost and cooldown; the 26-belief skin tables; the KIRIKO packet; gesture assignments; casting-item ids for the eight spells; the unlock path L1 / Level 5 / Level 10. L16's CONFIRM lines that depend on those tables are not exports. Writing them is an A5 or A8 FAIL.

## 9. Bounds

This file is the only overseer write. Do not write `index.js`, `test.js`, or `STATUS.json` in this round.

Out of bounds: `phone/`, `host/`, masters, other lanes, resolving O1–O6, inventing a spell cost, writing a prayer, writing a skin, claiming a live PASS.

Pack scope that stays outside the module until the fleshed file is present: one effect per spell, one use of the casting item per cast, and the learning-curve and satire rules. This sheet does not turn those sentences into new numbers.

## 10. Review state

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` were not graded in this round. This sheet does not say they pass. A sim result is not a live PASS.
