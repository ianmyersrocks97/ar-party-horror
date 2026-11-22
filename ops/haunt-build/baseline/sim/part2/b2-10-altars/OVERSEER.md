# B2-10 — Altars + Intensity Stems — Overseer

Review checklist for this folder only. Source: `Part-2-Build-Branches-Update-20261110.md`, section B2-10 (lines 383–410), under the standard at the top of that file. The update is DRAFT. A fact is USER-LOCKED only when this note says so. This note records no result.

CODE NOT REVIEWED

No live PASS. index.js, test.js, and STATUS.json are the coder's files. This round does not grade them.

Lane fence: this folder only. phone/, host/, other lanes, and the masters stay untouched. Blockers stay OPEN. No new systems, items, URLs, or locked numbers.

## Mechanisms (names verbatim)

1. Blood Altar
2. Altar of Sacrifice
3. Intensity Stems

## 1. Acceptance checks

A later person marks each line PASS or FAIL from the branch deliverable in this folder. This round leaves every line unscored.

### Three mechanisms present

- A1. The deliverable uses the names Blood Altar, Altar of Sacrifice, and Intensity Stems verbatim.
- A2. Each mechanism has what it is, placement, trigger + gesture, cost, effect, Director use, and an event schema, plus the audit carried forward.
- A3. A person can place, trigger, pay for, and resolve each mechanism from the spec alone, except rows marked MISSING or BLOCKED in this note. Filling a MISSING row to look complete is a FAIL.
- A4. These stay neighbours, not substitutes and not renames: D163 Baal Altar Token, D118 Altar Chalice, D161 Baal Idol, Moloch, Tecpatl, T10 thread, seance Stage intensity, tier intensity, Director intensity 0–1, and the 12 ambient lanes as lanes. Altar of Sacrifice uses the T10 thread as its body. The thread is not the mechanism's name.

### Audit carried forward (counts from B2-10 only)

- A5. Blood Altar 2 hits, Altar of Sacrifice 2 hits, Intensity Stems 2 hits, each name-preservation only.
- A6. Variant sweeps: bare "altar" 90 lines, "sacrifice" 24, "intensity" 24, whole-word "stem(s)" 7, none of them a mechanic.

### Blood Altar

- A7. Cost keeps three labeled alternatives: 10 Sanity (recommended, so PROPOSED), Health, and item. Health and item are still present. 10 Sanity is not marked USER-LOCKED.
- A8. Ritual is a 10s ritual-class hold. The gesture is the real fist, weapon in view. No hand model, no hand rig, no first-person arms mesh.
- A9. Effect is +10 damage on the next 3 hits, added AFTER the tier × affinity product. Worked examples are present as written: L1 30/hit, L3 40/hit, matched L3 46/hit.
- A10. Charges are 3 per haunt, shared. The charge count stays unlabeled as a lock.
- A11. Noise is 10m. The monster Investigates the node. One stem goes +1. The stem is the Director's choice.

### Altar of Sacrifice

- A12. Anchor is a door. Standing tribute: the door opens 1 phase / 30s.
- A13. Director demands: max 1/round, R2–R3 only, never during a breather.
- A14. Cost is 1 item or 30 coins. Spent items count. The item is gone for the night. 30 is written as 0.375 of the USER-LOCKED co-op anchor 80 coins/round. 30 coins is not marked USER-LOCKED.
- A15. Gesture is a cupped-hand 3s use/activate offering, after the USER-LOCKED 3s bag-open.
- A16. Witness rule is present as written: a player in the room, or the TV; the TV is the solo witness.
- A17. Wrong tribute is refused and is not consumed. The monster hunts the sacrificer first for 10s.
- A18. The altar is silent: 0m noise.

### Intensity Stems

- A19. There are 12 faders, 1:1 with the 12 ambient lanes. Each fader level is an integer from 0 through 10, single steps.
- A20. Ramps are present as written: R1 2–4, R2 4–7, R3 6–10, breather drop to 1–2.
- A21. Tier caps Kid 3 / Standard 7 / Max 10 are marked DRAFT.
- A22. Event bands are marked PROPOSED: 1 / 2 / 3 lane-events per round per stem at levels 1–3 / 4–7 / 8–10.
- A23. `stemChangesMoveSpeed` is false.
- A24. `stemChangesDamage` is false.
- A25. A stem change leaves Health unchanged.
- A26. A stem change leaves V2 math unchanged.
- A27. S12 keeps the locked safe→attracting flip, announced on TV. No other stem is given a name in this note.

### G and the TV room

- A28. `altarFeedsG` is false. Stems do not feed G either.
- A29. `tvRoomDefault` is null.
- A30. TV-room placement stays BLOCKED (merge C9). A29 is the blocked default. A29 does not close C9. No altar is in the TV room by default.

### The four tests

A person passes or fails these from the deliverable. All four must be present with these values:

- `stemChangesMoveSpeed` is false
- `stemChangesDamage` is false
- `altarFeedsG` is false
- `tvRoomDefault` is null

A missing assertion, a true flag, or a non-null TV-room default is a FAIL on that line.

### Bounds

- A31. The deliverable does not edit a master, phone/, host/, or another lane.
- A32. The deliverable does not mark a blocker resolved and does not drop either side of an OPEN choice.
- A33. The deliverable does not claim a live PASS.
- A34. The deliverable invents no URL, physical item, stem name, event-schema field, or gap-lane row.

## 2. Blockers

Copied from B2-10. Each one is OPEN. This note picks none.

- OPEN. **Altars in the TV room (merge C9):** the audit drafted "TV room allowed"; L08 proposes NOT in the TV room by default because the L-formation was user-locked after the audit. User call, or accept L08's reasoning (placement post-reveal-only so nothing feeds G). While this stays OPEN, `tvRoomDefault` is null.
- OPEN. One altar or two (pay-for-power vs pay-to-stop)?; Prep vs post-reveal only (drives the V2-math interaction); blood price (Sanity / Health / item)?; empowerment shape (+10×3 hits vs +1 tier)?; stem count (12 vs fewer)?; whether stems may touch monster aggression or stay presentation-only?; whether altars exist at all in the kid/family tier?; charges, placement/TV-room, tribute specifics (witness, wrong tribute, hidden slot, coins 30), interrupted channel, stem deltas, card record, demand frequency, loud/silent noise split; the audit file's empowerment arithmetic (OQ-A21 — after-tier stacking order proposed here).

Both mechanisms stay in the spec while "one altar or two" is OPEN. The +10 × next 3 hits line stays in the spec, added after tier × affinity, while "+10×3 hits vs +1 tier" is OPEN. The +1 tier alternative stays labeled.

## 3. USER-LOCKED vs PROPOSED

### USER-LOCKED

- Names: Blood Altar, Altar of Sacrifice, Intensity Stems. No renames.
- Do not lock numbers. The update locks a fact only where it is marked USER-LOCKED.
- ×10 rule. Base magnitudes are multiples of 10. Affinity applies true percentages and may produce non-×10 results. Locked exceptions named in the standard: sound stun 3s, Freeze spell 3s.
- V2 haunt math. G = sum of all players' x+y+z. Genre = G mod 11. Archetype = (G div 11) mod 12. Game = (G div 132) mod 11. V1 is superseded. Altars never feed G. Stems never feed G.
- Damage tiers (C-14). L1 Basic 100%, L2 Mythology 130%, L3 Belief 150% (180% on religious match). Tier × affinity: tier first, then affinity, multiplicative, exact.
- Affinity. L1 +10%, L2 +20%, L3 +30%.
- Uses ≠ durability. Buff-table uses = base 1–3 +1/level (standard 3 +1/level). Weapons-master durability = 10/20/30 swings/throws. Throws consume durability only.
- Combo multipliers Reading A. Same-sect 200%, other-sect 170%, myth/crime 150%. Final, pre-affinity. Combos are item+item and item+context.
- Movement-speed ban. No player move-speed increase or decrease. Channel speed and item-use speed are the speed effects that exist. Stems never change move speed.
- No animated/CG hands. The Blood Altar hold is the real fist.
- Visual framing. Equipped items lose their bottom 25% under the phone framing. An item maxes at 50% of screen phone height.
- All-digital AR. Real house objects are scanned anchor types. Only the AR overlay moves.
- Learning-curve rule. Satire rule. No sacred text quoted or paraphrased. No prayer texts written.
- Build scary first, then package down. Kid/family is the packaged-down end. Whether altars exist in that tier is still OPEN.
- Health/Sanity 100/100. Stats mean 5. Darkness −10/30s. Light +10/30s. Stems never change Health.
- Bag. Opens by both rotate-to-landscape and drag the bag handle up. 3s channel, fixed, no quick-draw. The sacrifice offering is after that 3s bag-open.
- Multi-use formula applies to offered items. Primary use, contextual uses, state changes, universal THROW, universal PAWN, HIDDEN SLOT.
- Co-op anchor 80 coins/round is locked. The section's 30-coin tribute is 0.375 of that anchor. The 30 is not a new lock.
- TV-room layout lock is three anchors: mystery box (left), shop (corner), crafting table (right, L-formation). An altar is not one of those three.
- S12 keeps its locked safe→attracting flip, announced on TV.
- Stems never change damage, Health, move speed, or V2 math.
- AI-generated horror assets stay PARKED. Free-model URLs only if a source states them. This lane's references name no external game and no URL.
- Dependencies: NONE. This lane does not wait on another branch and does not edit one.

### PROPOSED / DRAFT

Fleshed in B2-10. Still not a user lock. Where a blocker names the same choice, the blocker stays OPEN and both labels stay.

- Blood cost 10 Sanity, recommended. Health and item remain labeled alternatives.
- 10s ritual-class hold. Real fist. Weapon in view.
- +10 damage on the next 3 hits, added AFTER tier × affinity. Worked examples: L1 30/hit, L3 40/hit, matched L3 46/hit. The +1 tier alternative stays labeled. OQ-A21 stays OPEN.
- 3 shared charges per haunt.
- Loud: 10m noise, monster Investigates the node, one stem +1, Director's choice.
- Altar of Sacrifice: door anchor. Standing tribute opens the door 1 phase/30s. Director demands max 1/round, R2–R3 only, never breather.
- Sacrifice cost: 1 item (spent items count, gone for the night) or 30 coins.
- Cupped-hand 3s use/activate offering after the locked 3s bag-open.
- Witness: room player or TV; TV as solo witness.
- Wrong tribute refused, not consumed. Monster hunts the sacrificer first for 10s.
- Silent: 0m noise.
- Post-reveal-only placement for both altars, so the fixtures do not feed G. Prep vs post-reveal stays OPEN.
- 12 named faders, levels 0–10, single steps, 1:1 with the 12 ambient lanes. "12 vs fewer" stays OPEN. The names themselves are MISSING.
- Ramps: R1 2–4 / R2 4–7 / R3 6–10 / breather drop to 1–2.
- Tier caps Kid 3 / Standard 7 / Max 10. DRAFT.
- Event bands: 1/2/3 lane-events per round per stem at levels 1–3/4–7/8–10. PROPOSED.
- Presentation + event-frequency is the fleshed stem proposal. Whether a stem may touch monster aggression stays OPEN. That open question does not allow a stem to change damage, Health, move speed, or V2 math.
- DRAFT C3-style event schema. The field list is not in B2-10.

## 4. MISSING

`hidden_files/` is not on this machine. Checked absent: `D:\AR-Party-Horror\hidden_files`, `D:\AR-Party-Horror\sim\part2\hidden_files`, `D:\workspace\goals\ar-party-horror-game-design\hidden_files`, `C:\Users\ianmy\workspace\goals\ar-party-horror-game-design\hidden_files`.

These INPUTS stay unread. Their contents stay MISSING:

- `hidden_files/gap-lane-08-altars-stems-fleshed-20261110.md` (972 lines)
- `hidden_files/altars-intensity-stems-20261110.md` (826 lines — audit §1 + DRAFT spec §4–§6)
- `hidden_files/ambient-horror-always-on-20261108.md` (12 ambient lanes)
- `hidden_files/multi-use-items-combos-20261110.md`
- `hidden_files/haunts-combat-stats-rules-20261109.md` (timed interactions)

A row stays blank when B2-10 does not already state it:

- The 12 stem names. B2-10 gives the count 12 and the S12 flip. It does not name the other stems.
- The ambient-lane bodies those faders mirror.
- Line citations behind the 2/2/2 hits and the 90/24/24/7 sweeps.
- The two contradicting empowerment examples inside the audit file (OQ-A21). B2-10 says they contradict. This machine does not have them. Do not reconstruct them. The section's own examples stand as L1 30/hit, L3 40/hit, matched L3 46/hit, with +10 after tier × affinity.
- C3-style event-schema fields.
- What an interrupted channel does.
- The card-record format.
- Room-by-room placement beyond the door anchor, the post-reveal proposal, and `tvRoomDefault` null.
- Timed-interaction rows from the combat file.
- Offered-item edges beyond the locked multi-use formula.
- Any URL or asset row from those files.

## 5. This round

CODE NOT REVIEWED
