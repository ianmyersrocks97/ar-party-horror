# B2-09 overseer — Haunt Recipe Run — Minotaur

Lane folder: `sim/part2/b2-09-minotaur`. Spec module only.
Source: `Part-2-Build-Branches-Update-20261110.md`, section B2-09 (lines 342–381), plus the standard at lines 59–84.
Pack status: DRAFT. A number is DRAFT unless that pack marks it USER-LOCKED.
This note encodes the haunt in that section. It does not edit a master. It does not claim a sim pass or a live PASS.
No line below is a graded result.

CODE NOT REVIEWED

## 1. Acceptance checks

A person grades the branch deliverable in this folder. Pass or fail each line. No partial credit inside a line.

1. **Identity.** PASS if the deliverable exports title "The Tribute Is Due", Genre Monster/Leviathan index 7, Archetype A8 Race/Treasure, Game Scavenger Hunt, No Traitor, monster the Minotaur. FAIL if any of those fields differ, a traitor is added, or the title is renamed.
2. **Distinct from H0-1.** PASS if the deliverable names H0-1 "The Labyrinth Has Teeth" as the other haunt: same monster, same charge weakness, different game, different win. FAIL if the two haunts are treated as one haunt, the monster is changed, or H0-1's unread file body is filled in.
3. **Worked math.** PASS if G=755 is an example only, and the example shows Genre 7, Archetype A8, Game Scavenger Hunt, with P4 and P5 left DRAFT and unstated. FAIL if G=755 is locked as the only legal party, the arithmetic disagrees with the V2 formula, or P4 or P5 is given a value or marked locked.
4. **Mechanics.** PASS if there are exactly three mechanics, one source each: Tribute Circuit from M-02, Labyrinth Memory from M-23, Tribute Doors from M-40. FAIL if a mechanic name is a licensed title, a fourth mechanic is added, or two mechanics come from the same source.
5. **Rounds.** PASS if the structure is Prep, R1 LEARN with two deliveries, R2 WAVES/PRESSURE with five to seven deliveries under waves, and R3 BOSS/TEAMWORK with the remaining deliveries inside a delivery window, and that structure is marked USER-LOCKED. FAIL if a round is missing, a delivery count is outside those ranges, or the structure is marked DRAFT.
6. **Win text.** PASS if the win is 10 tribute offerings to the door anchor, each with a witness, plus Ariadne's Thread at the exit. FAIL if the win is killing the boss, or felling him is exported as the win.
7. **Fell window.** PASS if `fellWindowDecision` is null and both the 10s proposal and the 1s boss CC cap stay OPEN. FAIL if the field is missing, or if 10s or 1s is stored as the decision.
8. **Recipe steps.** PASS if step count 7 is labeled PROPOSED, the 6-step alternative stays OPEN, and unread step names are left empty. FAIL if 7 is marked USER-LOCKED, the 6-step side is deleted, or step names are written as if the recipe files were read.
9. **Counters.** PASS if the counter list is the ids in the table below, exported as ids only, with no new effects. D107 is the Airline Route Chart. The Pentagram is D117 and is not in this counter list. FAIL if an effect is added, an id is dropped or added, or D107 is called the Pentagram.
10. **Tests.** PASS if the tests assert all three: `fellWindowDecision` is null; `licensedNamesAbsent`; the win is delivery. FAIL if any assertion is missing, or if a test asserts the win is "kill the boss".
11. **Blockers.** PASS if every question in section 2 is still OPEN. FAIL if any question is picked, closed, or removed.
12. **Bounds.** PASS if the deliverable stays in this lane folder, leaves the masters unedited, and does not claim a live PASS. FAIL if it edits a master or claims that PASS.
13. **Missing inputs.** PASS if every item in section 4 is marked MISSING and left empty. FAIL if the story sentence, the lose text, recipe step names, P4 or P5 values, counter effects, the compatibility body, the mashup line, or the H0-1 file body are filled in as if those files were read.

## 2. Blockers (all OPEN)

Copied from B2-09. None is picked. `fellWindowDecision` stays null.

- Recipe step count. The mechanics file says 6 steps. The pipeline file says 7. L07 recommends 7. Which is canonical? OPEN.
- Fell window, merge C10. BLOCKED. L07 proposes a 10s fell window, because a 2s stun cannot cover a 3s delivery channel. The locked boss rule caps movement-locking CC at 1s. The fell is written as a knockdown/delivery window. On a boss it reads as CC. Is the fell a distinct state (10s window) or a stun (capped at 1s)? OPEN. Do not pick.
- Delivery pay. PROPOSED at 10 coins. A 20-coin pay times 10 deliveries breaks the locked 260/haunt co-op anchor. Tribute count 10 against the myth's 14. OPEN.
- Offering form. The written count is 10. The myth's count is 7+7=14. Are the offerings AR overlays on scanned real objects, pure-AR, or D-numbered items? OPEN.
- Shared weakness. Two Minotaur haunts use one charge weakness. Is that acceptable, or does this haunt need a distinct weakness? OPEN.
- Solo identity. Solo reaches Genre 7 and rarely reaches A8 and Scavenger Hunt together. OPEN.
- False offerings planted by the Director. In or out? OPEN.
- Felling him 3 times. Also a win, or delivery-only? OPEN. The exported win text stays the delivery win while this stays OPEN.
- E08 Athena Owl as a counter. Its effect was not verified. OPEN. Do not add E08 to the counter list.
- A frayed thread. Does it reset Labyrinth Memory? OPEN.
- Universal throw. Does it cover a non-weapon like thread? OPEN.
- The 3s delivery hold-tap. Shortened by use-speed, or exempt like bag-open and revive? OPEN.
- R2 charge passes. One per wave is the written line. Can R2 stuns accumulate toward a fell? OPEN.
- The drafted no-charge (pacifist) win. Is it wanted? OPEN.
- Recipe reading. Does the recipe require the Betrayal catalogue text, or is citing the mechanics and pipeline files enough? OPEN.
- Centre room. The tribute-door room is drafted in Prep, the room with the most anchors, or the Director's pick? OPEN.
- TV room as the centre room. OPEN. "Tribute door not in the TV room" stays PROPOSED beside this question.
- ×10 scope. Do durations and noise metres fall under the ×10 rule? OPEN.
- §3E conflicts named on this branch: D13, D94, E07, and D196's 15 damage. OPEN.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

- V2 haunt math. G is the sum of all players' x+y+z. Genre = G mod 11. Archetype = (G div 11) mod 12. Game = (G div 132) mod 11. V1 is superseded.
- Three-round structure. Prep, then R1 LEARN, R2 WAVES/PRESSURE, R3 BOSS/TEAMWORK.
- R1 is solo-survivable and has two deliveries. R2 is teamwork: five to seven deliveries under waves, one Minotaur charge pass per wave. R3 is the remaining one to three deliveries, and those deliveries sit inside a delivery window. The window length is the OPEN fell-window blocker.
- Boss damage 20. Boss HP 200. Solo boss HP 100. Stun is 50 damage in 5s = 2s stun.
- Boss break-free caps movement-locking CC at 1s on bosses. That lock does not decide the fell-window blocker.
- Co-op anchor 80 coins per round and 260 coins per haunt. Shop prices 50/30/40/60/20.
- Crafting table is usable in any phase. Channels are 2s, 1s, 10s, and 3s (19s total). Haunt files do not place the table. Between rounds, the TV room is the shop. The mystery-box mechanic is locked. Its price is not.
- Damage tiers follow weapon level. L1 Basic 100%. L2 Mythology 130%. L3 Belief 150%, or 180% on a religious match. Tier first, then affinity, multiplicative, exact.
- Uses and durability are different tracks. Affinity is L1 +10%, L2 +20%, L3 +30%.
- Combo multipliers, Reading A: same-sect 200%, other-sect 170%, myth/crime 150%. Final, pre-affinity. Combos are item+item and item+context.
- Multi-use formula on every item: primary use, contextual uses, state changes, universal THROW, universal PAWN, and one HIDDEN SLOT.
- ×10 rule for base magnitudes. Affinity may produce a non-multiple. Sound stun 3s and Freeze spell 3s are the locked exceptions. Whether other durations and noise metres are inside this rule stays OPEN.
- Movement-speed ban. No player move-speed increase or decrease.
- No animated or CG hands. No hand model, no hand rig, no first-person arms mesh.
- Visual framing. Equipped items lose their bottom 25%. An item maxes at 50% of screen phone height.
- All-digital AR. Real house objects are scanned anchor types. Only the AR overlay moves.
- Mythology anchoring. The adaptation rule renames a mechanic and rewires it. A licensed name is not a mechanic name.
- Satire rule. No sacred text is quoted or paraphrased. No prayer text is written.
- Bag: 3s channel, fixed, no quick-draw, no use-speed exemption. That exemption is the bag's. The delivery hold-tap question stays OPEN.
- Safety boundary: no real harm, no real unsafe eating, no leaving the house, no-go zones, ALL-STOP.
- Names stay verbatim: "The Tribute Is Due", Tribute Circuit, Labyrinth Memory, Tribute Doors, Ariadne's Thread, the Minotaur.

### The worked example

G=755 is an example. It is not a locked party.

| Step | Arithmetic | Result |
|---|---|---|
| Genre | 755 mod 11 = 7 | Monster/Leviathan, index 7 |
| Archetype | (755 div 11) mod 12 = 68 mod 12 = 8 | A8 Race/Treasure |
| Game | (755 div 132) mod 11 = 5 | The section names this result Scavenger Hunt |

P4 and P5 stay DRAFT. The section flags them as illustrative and does not print their values.

### Stated in B2-09 scope (not marked USER-LOCKED)

Export these as written. Do not promote them to USER-LOCKED.

- Title "The Tribute Is Due". Genre Monster/Leviathan, index 7. Archetype A8 Race/Treasure. Game Scavenger Hunt. No Traitor. Monster: the Minotaur.
- Distinct from H0-1 "The Labyrinth Has Teeth". Same monster. Same charge weakness. Different game. Different win. The H0-1 file body is MISSING.
- Win text: deliver 10 tribute offerings to the Minotaur's door anchor, each with a witness. The Director witnesses a solo delivery. Lay Ariadne's Thread at the exit door.
- Felling him buys a delivery window. The length of that window is BLOCKED. `fellWindowDecision` is null.
- Weakness is learned in R1 by doing. A file that skips that doing is not a ready haunt. Which weakness is legal to share with H0-1 stays OPEN.
- Tribute Circuit, from M-02: a vibration-ping tribute circuit. The Leviathan's hearing is low. The sourced name Sigil Circuits is the pre-rename label.
- Labyrinth Memory, from M-23: thread-route memory. The sourced search budget is 2 nodes / 15s, kept as written. The ×10-scope question stays OPEN beside 15s.
- Tribute Doors, from M-40: a Prep door draft, 3 choose 1. The Steps-only cost is PROPOSED.
- Reskin rule, as the section states it: same mechanics, different skin.
- Each delivery in the drafted line is a 3s hold-tap plus a same-node witness. The use-speed question on that 3s stays OPEN.
- Drafted offering line: 10 tribute offerings as AR overlays on scanned real objects, 2 of 10 false, and a wrong delivery wakes the monster. The form question and the false-offering question stay OPEN.
- Ariadne's Thread is laid node-to-node from the tribute door to the exit door. The Starting Hall as that exit is PROPOSED.
- Between rounds, the TV room is used for the shop at the locked prices and for the mystery box. The tribute door is PROPOSED outside the TV room. The centre-room questions stay OPEN.
- D11 Ganesh Statue is the named signature item for the multi-use note. Further signature items are not named in the section.

### PROPOSED or DRAFT

- Recipe step count 7. L07's recommendation. The 6-step count stays the other side of the OPEN question.
- P4 and P5. Illustrative DRAFT. Values unstated.
- Tribute Doors cost: Steps only.
- Mystery box: 40 coins per use. The mechanic is locked. This price is not.
- Delivery pay: 10 coins. The 20-coin sketch stays inside the OPEN pay question.
- Fell window of 10s. L07's proposal only. The 1s cap stays the other side. Decision null.
- Tribute door placed outside the TV room.
- Starting Hall as the exit door for Ariadne's Thread.
- The drafted 2-of-10 false offerings. The in-or-out question stays OPEN.

### Counter ids

Ids only. No new effects. The two names below are the only names the section gives for this list.

| Id | Name this section gives | Effect |
|---|---|---|
| D11 | Ganesh Statue | none |
| D61 | none | none |
| D01 | none | none |
| D02 | none | none |
| D23 | none | none |
| D04 | none | none |
| D15 | none | none |
| D13 | none | none |
| D31 | none | none |
| D32 | none | none |
| D190 | none | none |
| D50 | none | none |
| D76 | none | none |
| D94 | none | none |
| D107 | Airline Route Chart, Flat Earther | none |
| D116 | none | none |
| D177 | none | none |
| D196 | none | none |
| E07 | none | none |

D117 is the Pentagram. D117 is not a counter on this list. E08 is not a counter on this list.

## 4. MISSING (`hidden_files/` is not on this machine)

Do not invent these. Leave them empty.

- `hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md`.
- `hidden_files/haunt-recipe-minotaur-20261110.md` (514 lines).
- The mechanics-to-haunt-types file named in the section (M-01–M-50, the 6-step recipe). The section does not print its filename.
- `hidden_files/build/h0-slasher`. H0-1 "The Labyrinth Has Teeth" beyond the distinction in section 3.
- `hidden_files/mythology-anchored-haunts-20261109.md`.
- `hidden_files/item-haunt-mapping-20261110.md`.
- The one-sentence story from the old source.
- The lose text.
- The names of the 6 recipe steps and the names of the 7 recipe steps.
- P4 and P5 values.
- Effects for every counter id, including D11 beyond the name Ganesh Statue.
- E08 Athena Owl's effect.
- The compatibility-check body and the mashup line.
- Multi-use notes for any signature item other than the name D11 Ganesh Statue.
- The Betrayal catalogue text. Whether the recipe requires it stays OPEN.
- Any URL, any new item, any new D-number, and any physical kit.

## 5. Review limit

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` were not graded in this round.
