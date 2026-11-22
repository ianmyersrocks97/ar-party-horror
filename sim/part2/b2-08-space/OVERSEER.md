# B2-08 Space Axis Links — overseer

CODE NOT REVIEWED

Lane folder: `sim/part2/b2-08-space/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-08 (lines 309–340) and the standard near the top of that file. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs.

Branch map: B2-08 Space Axis Links. Depends on NONE. Wave A. Goal of the section: wire the Ancient Astronaut Bridge so the five space-adjacent beliefs have a defined job in Alien haunts, myth haunts, and regular haunts.

Checked 2026-11-11: `hidden_files/` was absent at `D:\AR-Party-Horror\hidden_files`, `D:\hidden_files`, `C:\Users\ianmy\workspace\goals\ar-party-horror-game-design\hidden_files`, and `D:\workspace\goals\ar-party-horror-game-design\hidden_files`. Per-item rows from those inputs are not on this machine.

This round does not grade `index.js`, `test.js`, or `STATUS.json`. Do not pass them. Do not fail them. A sim result is not a live PASS. This note claims no PASS.

## 1. Acceptance checks

A person passes or fails these from the branch deliverable. They are the contract. They are not a grade of this round.

| Check | PASS | FAIL |
|---|---|---|
| Identity | Names B2-08, dependency NONE, Wave A, and the Ancient Astronaut Bridge. | The deliverable builds a different branch, replaces the previous Part 2, or edits a master. |
| Count | `statedCount` is `"49+1"`. The text states 49 items plus the Men in Black mechanic as the 50th entry. | Any other count. The mechanic is dropped to force 49, or given a form so it can be counted as an item. |
| Rows | `linkRowCount` is `0`. No per-item link table. Alien, myth, and regular columns are not filled. | A 50-row table, any invented link row, or a non-zero `linkRowCount`. |
| Bridge | Exports the section's bridge rule: Anunnaki is the bridge; same mechanic, different skin. The four skins below are in that export. | The bridge is missing, Anunnaki is given a different job, or a skin is invented. |
| Combo | Exports: combos are item+item AND item+context. | The deliverable carries "item × context, NOT item-item", or keeps only one of the two combo kinds. |
| Un-drop | `unDropDecision` is `null`. The proposal and its costs may be quoted. | `both`, `one`, `neither`, or any other choice. D144 or D148 is restored or rejected as a decision. |
| Xenu | `xenuIsMonster` is `null`. Xenu is not written as a monster. | `true`, `false`, or any monster role, stat block, or haunt casting for Xenu. |
| 180% | The recommended reading is present and labeled PROPOSED. The blocker stays OPEN. | The reading is marked locked or USER-LOCKED, GM-only is set to 180%, or the recommendation is deleted. |
| Missing | `STATUS.missing` names `gap-lane-06` and `space-axis-links`. | Either token is absent, or rows from those files are filled in. |
| Blockers | Every blocker in §2 is copied as OPEN. No option is selected. | A blocker is resolved, omitted, or reduced to one option. |
| Tests | `test.js` asserts `unDropDecision` is `null`, `xenuIsMonster` is `null`, `linkRowCount` is `0`, and `statedCount` is `"49+1"`. | A test expects a decision, a row count above 0, or a different `statedCount`. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, this round grades the coder, or a live PASS is claimed. |
| Bounds | Overseer writes stay in this file. No E-number or effect is invented for Enlil or Ishtar. No URL and no physical item is invented. | A master is edited. A blocker is resolved. Numbers are locked. User names or mechanisms are renamed. |

## 2. Blockers

Copied from B2-08. Status stays OPEN. Not resolved. No option picked.

1. OPEN. **180% trigger reading.** The DRAFT reading is 180% only when the item is haunt-specific or answers the Alien genre's signature move; genre-match-only stays 150%. Needs confirmation. The recommended reading is recorded under PROPOSED. It is not confirmed here.
2. OPEN. **Xenu as a monster vs the living-faith respect rule.** Living faiths are counters, not monsters, so this needs the user's call. L06 presents the case both ways with a clean three-decision frame (rated-v2 R3 TV-shadow monster vs the respect rule). NOT decided. `xenuIsMonster` stays `null`. This note does not make Xenu a monster.
3. OPEN. **D144/D148 un-drop (both / one / neither).** If it locks, the Scientology renames "Audit Freeze" and "Recommend Bargain" re-open (merge C19). Decide the un-drop before locking the renames. This note decides neither the un-drop nor the renames. `unDropDecision` stays `null`.
4. OPEN. **Enlil/Ishtar E-numbers + effects.** Do not invent them.
5. OPEN. **Men in Black form (monster / Director event / cut).** The mechanic remains the +1 entry. Its form is not chosen.
6. OPEN. **H2-B/C and H10-2/3** were not re-verified in this lane. Re-check before coding. They are not treated as verified here.
7. OPEN. **D110 row unread.** No link claimed. The row is not filled.
8. OPEN. **Whether myth/curse/fire/mind mechanics work on machines.** H10-1 says fire doesn't work on metal. That sentence is not widened into a rule here.
9. OPEN. **Ea Jar vs the Holy Water fire-out rule.**
10. OPEN. **Truth Megaphone vs the hive** ("does not work on the swarm").
11. OPEN. **Dome Keeper L3 vs D105 stacking.**
12. OPEN. **D124's undefined power shift.**
13. OPEN. **D130's missing Director-side rule.**
14. OPEN. **Sound-instrument monster scope.** All say "demon" in the sound boxes. Scope is not chosen.
15. OPEN. **Ice-Wall Warden (build / skin / cut).**
16. OPEN. **H3-3 has zero HAUNT-SPECIFIC D-items.** The D144 proposal would partly cure it. The proposal is not a decision.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

Copied from the standard and from B2-08's locked rules. Not re-derived. Not applied so as to close an OPEN blocker.

- Mythology anchoring. Haunts are anchored in religion or ancient myth, never pure fictional horror. Living faiths are player identity and counters, not monsters. Ancient pantheons and folklore can be monsters.
- Adaptation rule. Take the mechanic, rename it, rewire it to the anchor graph/noise/phone+Director+TV. Never copy art, text, or exact ability names.
- Same mechanic, different skin.
- V2 haunt math. G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11. V1 is superseded.
- Damage tiers. L1 Basic 100%, L2 Mythology 130%, L3 Belief 150% (180% on religious match). Tier first, then affinity, multiplicative, exact.
- Uses ≠ durability, and affinity L1 +10% / L2 +20% / L3 +30%, as the standard states them.
- Combo multipliers Reading A. Same-sect 200%, other-sect 170%, myth/crime 150%. Final, pre-affinity.
- Combos are item+item (crafting, locked) AND item+context (multi-use). Both exist.
- Satire rule. Satirize the institution or stereotype. Never punish a player for their real belief. No sacred text is quoted or paraphrased.

The locked 180% magnitude is the tier rule above. It does not confirm the space-axis trigger reading. That reading stays PROPOSED and OPEN.

The living-faith rule does not decide Xenu. `xenuIsMonster` stays `null`.

### PROPOSED

Recommendations only. Not locked. Not selected over an OPEN option.

- **180% trigger.** Recommended reading: 180% only when the item is haunt-specific or answers the Alien genre's signature move. GM-only links stay 150%. A D147 mind-block amendment is flagged and is not adopted.
- **Un-drop proposal.** Un-drop D144 Bridge Chart and D148 Thetan Token as Alien counters. Costs stated in the section: 192→194 active items, D144 archetype plus the Taken-identity ruling, D148 downed-whisper rulings. The proposal dies if the user says no. `unDropDecision` stays `null`.
- Clear Bell. Truth Megaphone. Zodiac Chime.
- Enlil Wind Token and Ishtar Star. No E-number and no effect are in the files. None are invented.
- Men in Black mechanic, as a proposal. Form stays OPEN (blocker 5).

### Stated in the section (not a lock, not a proposal, not a new total)

- **Count reconciliation.** 49 items plus the Men in Black mechanic as the 50th entry. `statedCount` is `"49+1"`. The 49-vs-50 count is closed by that statement. Do not add the groups up into a different total.
- Group labels, as written, with no per-item rows: Anunnaki pantheon 5 (E49–E51 + Enlil Wind Token + Ishtar Star); Scientology 9 (D141–D150 + Clear Bell); Conspiracy 11 (D151–D160 + Truth Megaphone + Men in Black mechanic as proposal); Flat Earther 10 (D101–D110, D110 unverified, no link claimed); Astrology 11 (D121–D130 + Zodiac Chime; "star chart" = D127 Star Map + D122 Birth Chart, no separate item); bonus Atheism space trio D131/D138/D140.
- **Dropped-count correction.** The links file's dropped count is 6 others besides D144/D148, not 7 (decisions §A9: 8 dropped total). This does not un-drop D144 or D148.
- **Bridge rule to export.** Anunnaki is the bridge itself. The same sky god is a god in Fantasy haunts, an elder god in Lovecraft, a god-in-the-machine in Robots, and an alien in Alien haunts. The gods were aliens; the aliens were gods. Same mechanic, different skin. One mechanic across the five space beliefs.
- Alien haunts named in the section: H3-1 The Hive Wakes, H3-2 (no title in this section; do not invent one), H3-3 Sky God.
- Strongest Alien counters named in the section, as names only, not as link rows: D151, D158, D105, D106, D140, D147, D141, D142, D155, D159, D122, D160, E49. Their haunt columns stay missing.
- Row labels the missing inputs would have used: HS (haunt-specific), GM (genre-match), E-INF (infill), PROPOSAL. No row carrying those labels is emitted here.
- **Combo line to carry.** Combos are item+item AND item+context. Do not carry "item × context, NOT item-item".

## 4. MISSING

`hidden_files/` is not on this machine. These stay MISSING. Do not reconstruct them. The per-item rows live in the missing inputs. `linkRowCount` stays 0.

`STATUS.missing` must name both `gap-lane-06` and `space-axis-links`.

- `hidden_files/gap-lane-06-space-axis-fleshed-20261110.md` (492 lines). The section says to read it first.
- `hidden_files/space-axis-links-20261110.md` (225 lines).
- `hidden_files/item-haunt-mapping-20261110.md`. Named in the section as the haunt-row source. Its rows are not here.
- `hidden_files/mythology-anchored-haunts-20261109.md`.
- `hidden_files/class-system-beliefs-professions-haunt-math.md`. Named as the source for Anunnaki pantheon items E49–E51, Enlil, and Ishtar. Effects and missing E-numbers are not invented.
- `hidden_files/common-items-catalogue-20261109.md`.

Also missing, so they stay unfilled: D110's row; Enlil and Ishtar effects; H2-B/C and H10-2/3 re-verification; every Alien / myth / regular cell for the 49 items.

Present and usable: this update's B2-08 section, the standard at the top of that file, and this note.

## 5. Review boundary

CODE NOT REVIEWED

The four test facts are the contract, not a result: `unDropDecision` is `null`; `xenuIsMonster` is `null`; `linkRowCount` is `0`; `statedCount` is `"49+1"`.

This round does not read the coder's files to pass or fail them. It does not decide the D144/D148 un-drop. It does not make Xenu a monster. It does not lock the 180% trigger. It does not emit a link table.
