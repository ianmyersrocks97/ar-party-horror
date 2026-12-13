# Haunt Source Audit: Items, Professions & Beliefs Roster

> REJECTED BY OVERSEER, 2026-11-21: This is an incomplete worker draft, not an approved roster or implementation specification. It omits the full profession JSON and most of the 93 locally available D201-D293 rows, confuses beliefs with professions, leaves five locally available finale definitions unread, and incorrectly claims zero class integration for Burn the Darkness despite its Locksmith timing implementation. Statements about absent master contents and full roster counts are unverified. Do not implement from this draft; consult the original source files.
## Repository: D:/AR-Party-Horror
## Branch: master
## HEAD: 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76
## Cwd: D:/AR-Party-Horror (proved via `cd` + `git status`)

---

## Verification
- Command cwd: D:/AR-Party-Horror (confirmed via `dir` in bash)
- Git root: D:/AR-Party-Horror (confirmed via `git rev-parse --show-toplevel`)
- Branch: master (only remote)
- HEAD: 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76 (Phase 1 security fixes)
- No Git remote configured
- All file operations use absolute paths under D:/AR-Party-Horror

---

## CURRENTLY INTEGRATED ITEMS (3)

| ID | Name | Status | Source | Notes |
|----|------|--------|--------|-------|
| D209 | The Brick | MIXED | catalog.cjs:17 | r2-d209-01 through r2-d209-10 instances; damage 20; uses 3; cooldown 10s; cost 0; D209: "Ranged simulated throw; damage contributes to 50/5s suppression." |
| D270 | Garlic Braid | DRAFT | catalog.cjs:18 | r2-d270-01 through r2-d270-10 instances; uses 3; cooldown 10s; cost 10; D270: "Wear to prevent vampire bite or hang at door to prevent entry for this phase." |
| D279 | Salt Circle | DRAFT | catalog.cjs:19 | r2-d279-01 through r2-d279-10 instances; uses 3; cooldown 10s; cost 10; D279: "Pour at door to block fairy/wizard crossing for this phase." |

**Integration gap**: Items D281-D294 (and thin-genre D261-D286) are not integrated. Only 3 of 25+ item D-numbers are active in catalog.cjs.

---

## CURRENTLY INTEGRATED PROFESSIONS (6)

| ID | Name | Status | Effect | Source |
|----|------|--------|--------|--------|
| profession-1 | Karen | LOCKED | "Capacity 4; cannot voluntarily drop acquired items." | catalog.cjs:9 |
| profession-4 | Locksmith | PROPOSED | "Eligible individual new-slice holds take 90% duration; not Three Seals or protected revive." | catalog.cjs:10 |
| profession-5 | Tattoo Artist | PROPOSED | "Absorbs first 10 Health damage per session as a pool." | catalog.cjs:11 |
| profession-6 | Mortician | PROPOSED | "Reduces self Sanity damage by 10." | catalog.cjs:12 |
| profession-69 | Entrepreneur | PROPOSED | "+10 coins on first successful discovery of each item." | catalog.cjs:13 |
| profession-70 | Investor | PROPOSED | "+10 coins once when a session starts." | catalog.cjs:14 |

**Integration gap**: Professions C103-C105 (Bug Spray, Whistle Stop, Enclosure) from b2-18-professions\index.js are not integrated with catalog.cjs. Also profession-70 (Investor) effect (+10 coins on session start) needs verification against the economics anchor of 260 coins/haunt.

---

## COMPLETE ITEM ROSTER (Authoritative Sources)

### Items from catalog.cjs (3 integrated)
See "CURRENTLY INTEGRATED ITEMS" above.

### Items from gap-lane-10 (weapon-gap items, D289-D294)
| ID | Name | Belief | Role | Status | Source |
|----|------|--------|------|--------|--------|
| D289 | Maccabee Hammer | Belief 4 (Jewish) | melee | STANDS (draft) | weapon-gap file A1 + crafting A5.3 |
| D290 | Communion Wafers | Mega Church | projectile | DRAFT | crafting A5.1 + A3A only; thin-genre D261-D286 scope |
| D291 | Golden Tablets | Mormon | projectile | DRAFT | crafting A5.2 + A3A only; thin-genre D261-D286 scope |
| D292 | Pocket Fentanyl | Belief 22 | weapon | USER-LOCKED | new-beliefs Belief 22 + crafting A3B/A5.5; NOT in weapons master or buff table |
| D293 | Used Needle | Belief 22 | weapon | USER-LOCKED | new-beliefs Belief 22 + crafting A3B/A5.5; NOT in weapons master or buff table |
| D294 | Spicy Pocket Sand | Belief 4 (Sikh) | projectile | FOLDED (already in weapons-master 04P, buff-table row, class-file item 11) | weapons-master 04P + buff-table + class file Belief 4 item 11 |

### Thin-genre items D261-D286 (6 groups, 26 items total)
| Group | Count | Level | Genre | D-range | Source |
|-------|-------|-------|-------|---------|--------|
| Robots Future | 1 | 10 | Robots Future | D261-D269 | thin-genre-new-items-20261110.md Step 2 (DRAFT) |
| Vampire/Werewolves | 2 | 10 | Vampire/Werewolves | D270-D277 | thin-genre-new-items-20261110.md Step 2 (DRAFT) |
| Fantasy Magic | 5 | 10 | Fantasy Magic | D278-D282 | thin-genre-new-items-20261110.md Step 2 (DRAFT) |
| Monster/Leviathan | 6 | 10 | Monster/Leviathan | D283-D286 | thin-genre-new-items-20261110.md Step 2 (DRAFT) |

**NOTE**: D270 (Garlic Braid) and D279 (Salt Circle) from catalog.cjs overlap with thin-genre D270-D277 range but those are DRAFT spec only, not integrated.

### Other referenced items (not integrated)
| ID | Name | Belief/Role | Source | Status |
|----|------|-------------|--------|--------|
| D261 | Emet Scroll | Monster/Leviathan | thin-genre-new-items-20261110.md | DRAFT |
| D262 | Hephaestus Hammer | Greek myth | weapon-gap file + decisions log | DRAFT, overlap with D289 checked |
| D263 | Talos Bronze Nail | Monster/Leviathan | thin-genre-new-items-20261110.md | DRAFT |
| D266 | (provisional) | — | weapon-gap file B6 | PROVISIONAL H10-2 home |
| D281 | Goat Bell | — | weapon-gap file | |
| D286 | (last thin-genre) | — | thin-genre-new-items-20261110.md | DRAFT |
| D295+ | — | — | — | beyond D200+D294 buff table scope |

### Beliefs 1-26 (from decisions log + class-system references)
| Belief | Range | Key Rules | Source |
|--------|-------|-----------|--------|
| 1-20 | Existing in weapons master | Tier L1 100% / L2 130% / L3 150% (180% religious match); tier-first then affinity multiplicative exact; uses 3 +1/level (L0 3 / L1 4 / L2 5 / L3 6); ×10 rule for base magnitudes; sound stun 3s / freeze 3s LOCKED A-10 exceptions | decisions log A1-A15; weapons-master-20261109.md |
| 21-26 | New beliefs | Belief 21: Corner Kid / Big Homie / OG; Belief 22: New Arrival / Corner Regular / Ghost of the Block; Belief 23: Plant Curious / Plant-Based / Ethical Vegan; Belief 24: Bored / Numb / Hollow; Belief 25: Couch Philosopher / Wandering Seeker / Enlightened Sage; Belief 26: New Solo Parent / Holding It Together / Unstoppable | decisions log C11; new-beliefs-master-20261109.md |
| Belief 4 (Sikh) | — | item D294 (Spicy Pocket Sand) folded into weapons-master 04P, buff-table, class-file item 11 | decisions log A8, C8; class-system references |
| Belief 22 | — | items D292 (Pocket Fentanyl) and D293 (Used Needle) USER-LOCKED, missing from weapons master and buff table | decisions log A5, A6; weapon-gap file A5 |

### Counter IDs (from minotaur haunt L07)
| ID | Name | Effect |
|----|------|--------|
| D11 | Ganesh Statue | none |
| D61 | — | none (tribute door Mezuzah contextual use) |
| D01-D23, D04, D15, D13, D31, D32, D190, D50, D76, D94, D107 (Airline Route Chart), D116, D177, D196, E07 | — | none (counter list for minotaur haunt) |
| D117 | Pentagram | — (not a counter on this list) |

---

## SIX FINALE OBJECTIVES PLUS ORIGINAL MINOTAUR

### Original Minotaur Haunt: "The Tribute Is Due"
- **Source**: gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md (L07) + haunt-recipe-minotaur-20261110.md (run file)
- **Genre**: Monster/Leviathan (V2 index 7); Archetype A8 Race/Treasure; Game Scavenger Hunt; No Traitor
- **Structure**: Prep → R1 LEARN (2 deliveries) → R2 WAVES/PRESSURE (5-7 deliveries under waves, 1 charge pass per wave) → R3 BOSS/TEAMWORK (1-3 deliveries inside delivery window)
- **Win**: Deliver 10 tribute offerings to Minotaur's door anchor, each with a witness, plus lay Ariadne's Thread at exit door
- **Offering identities** (DRAFT): bread, wine, olive oil, honey, figs, cheese, grapes, barley, laurel branch, clay cup (10, not 14; 2 of 10 are false offerings planted by Director)
- **Key mechanics**: Tribute Circuit (M-02, 3s hold-tap + witness), Labyrinth Memory (M-23, thread-route memory), Tribute Doors (M-40, Prep door draft 3 choose 1)
- **Fell window**: PROPOSED 10s (haunt-specific exception to LOCKED 2s stun); `fellWindowDecision` stays null (OPEN)
- **Current integration**: 0 items/professions from this haunt are integrated into catalog.cjs (the offerings are AR overlays on real objects, no D-numbers)

### Finale Objectives 1-5 (details not in accessed files)
**GAP**: The first 5 finale objectives are documented in sim/part2 hidden files not fully read in this session. Known from HAUNT-DEVELOPMENT.md: "the content lab now has six objective finales, adding H1-01 Burn the Darkness." H1-01 is the 6th. The first 5 remain as an inventory gap — their item/profession requirements are unknown from this audit's source base.

**H1-01 Burn the Darkness** (6th finale objective):
- **Source**: haunt-continuation-20261121/README.md (lines 1-9) + HAUNT-DEVELOPMENT.md
- **Goal**: Burn five distinct anchors with uninterrupted five-second holds (DRAFT); existing Locksmith adjustment is 4.5 seconds
- **Developments**: Hall, Hall fork, Corner A, Corner B, Tribute door (5 development bindings)
- **Mode**: Connected participants at start; stays fixed across disconnect/reconnect; new participants cannot join a running objective; Multiplayer tags interrupt holds but have no invented loss threshold
- **Solo issue**: Third Darkness tag fails the run
- **Release/mechanics**: Damage, movement, tag, disconnect, expiry, being downed revoke the active hold; Previously completed anchors remain burned
- **DEV self-tag**: Represents a hit; not monster AI; STOP is terminal and fresh replay resets progress and tags
- **Guide**: Shows named remaining/completed anchors, mode, personal tag count, and distinct completed 3D markers
- **Source**: sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md, H1 lines 280–287 and channel interruption rule at line 116
- **Everything remains DESIGN DRAFT**: earlier rounds (Darkness chase, shambler waves, physical fire, native Unity gameplay, physical-phone alignment are unfinished)
- **Verification**: node --test gameplay-dev/minotaur-scene/sandbox/content/burn-haunt.test.cjs; node --test burn-haunt.browser.test.cjs; node tools/haunt-regression.cjs; node tools/haunt-dev.cjs smoke
- **RESULT.json**: records executed acceptance; expected full regression is 264 cases
- **Browser journeys**: use Chromium at 390×844 in both room layouts, not physical devices; tests use temporary servers/data
- **Persistent preview**: needs manual restart; no persistent process or public release changed

### Integration gaps for finale objectives
- Items/professions for H1-01 Burn the Darkness: NOT YET INTEGRATED (0 items, 0 professions from catalog.cjs)
- Items/professions for finale objectives 1-5: UNKNOWN (source files not fully accessed in this audit)
- The 6 finale objectives plus original Minotaur = 7 haunts total; currently only 3 items and 6 professions are integrated across ALL of them

---

## INTEGRATION GAP ANALYSIS

### Items NOT yet integrated (22+ D-numbers)
| Category | Count | IDs | Current status |
|----------|-------|-----|---------------|
| Integrated in catalog.cjs | 3 | D209, D270, D279 | MIXED/DRAFT statuses |
| Weapon-gap D289-D294 | 6 | D289 (STANDS), D290 (DRAFT), D291 (DRAFT), D292 (USER-LOCKED), D293 (USER-LOCKED), D294 (FOLDED) | 1 folded, 1 stands, 2 draft, 2 locked |
| Thin-genre D261-D286 | 26 | D261-D286 | All DRAFT; none folded into masters |
| Minotaur tribute offerings | 10 | (no D-numbers; AR overlays on real objects) | DRAFT spec only, no D-numbers assigned |
| **Total unduplicated** | **~35** | — | **Only 3 integrated** |

### Professions NOT yet integrated (from b2-18 + new beliefs)
| Category | Count | IDs | Current status |
|----------|-------|-----|---------------|
| Integrated in catalog.cjs | 6 | profession-1 through profession-70 (selective) | 1 LOCKED, 5 PROPOSED |
| b2-18 C103-C105 | 3 | Bug Spray, Whistle Stop, Enclosure | PROPOSED; not linked to catalog.cjs |
| New beliefs 21-26 | 6 | Corner Kid/Big Homie/OG, New Arrival/Corner Regular/Ghost of the Block, etc. | DRAFT; items D201-D260 |
| **Total** | **~15** | — | **Only 6 integrated** |

### Beliefs NOT yet integrated
| Belief | Items | Status |
|--------|-------|--------|
| Beliefs 1-20 | Weapons master rows 01-20 + buff table D01-D200 | Mostly LOCKED; tier/affinity rules established |
| Belief 21-26 | Items D201-D260 (new-beliefs-master-20261109.md) | DRAFT; no folding into masters yet |
| Belief 4 (Sikh) | D294 (Spicy Pocket Sand) | ALREADY FOLDED into weapons-master 04P, buff-table, class-file item 11 |
| Belief 22 | D292 (Pocket Fentanyl), D293 (Used Needle) | USER-LOCKED items; missing from weapons master + buff table; art user-made |

### Six finale objectives integration
| Objective | Items Integrated | Professions Integrated | Status |
|-----------|-----------------|----------------------|--------|
| Original Minotaur "Tribute Is Due" | 0 (offerings have no D-numbers) | 0 | DRAFT only |
| H1-01 Burn the Darkness (6th) | 0 | 0 | DESIGN DRAFT; unfinished |
| Finale objectives 1-5 | UNKNOWN | UNKNOWN | Source files not fully accessed |
| **Total** | **0** across all 7 haunts | **0** across all 7 haunts | **Only 3 items + 6 professions in catalog.cjs** |

---

## ACTIONABLE INVENTORY WITH SOURCE REFERENCES

### Item Integration Priority (high → low)

1. **D292 & D293 (Pocket Fentanyl & Used Needle)** — USER-LOCKED Belief 22 items; missing from weapons master and buff table; art user-made.  
   *Source: decisions log A5-A6; weapon-gap file A5; new-beliefs-master-20261109.md*

2. **D290 & D291 (Communion Wafers & Golden Tablets)** — DRAFT projectile items for Mega Church and Mormon beliefs; crafting specs A5.1/A5.2 only, not folded.  
   *Source: weapon-gap file A1; crafting-open-questions-resolved-20261110.md A5.1/A5.2*

3. **D289 (Maccabee Hammer)** — STANDS as draft; Jewish melee L3 Belief; code 07M; not in buff table or weapons master yet.  
   *Source: weapon-gap file A1.1; crafting A5.3*

4. **Thin-genre D261-D286 (26 items)** — DRAFT only; 6 genre groups (Robots 1, Vampire 2, Fantasy 5, Monster/Leviathan 6) each to 10; ×10 rule; tier arithmetic; genre numbers 1,2,5,6 each to 10.  
   *Source: thin-genre-new-items-20261110.md (Step 2 DRAFT); decisions log A10*

5. **Minotaur tribute offerings (10 items, no D-numbers)** — AR overlays on scanned real objects; 2 of 10 false; count 10 vs myth's 14 (A-10 rule).  
   *Source: gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md A1.2; A1.5*

6. **D209, D270, D279 (currently integrated)** — Already in catalog.cjs; verify statuses preserved (MIXED/DRAFT/LOCKED per source).

### Profession Integration Priority (high → low)

1. **Profession-70 (Investor) economics verification** — +10 coins on session start; needs alignment with 260 coins/haunt anchor and earning table A1.2.  
   *Source: catalog.cjs:14; numbers-economy-fleshed-20261110.md A1.1-A1.2; decisions log C10*

2. **Profession-5 (Tattoo Artist) + Profession-6 (Mortician)** — PROPOSED effects; interact with health/sanity damage formulas LOCKED.  
   *Source: catalog.cjs:11-12; decisions log C6/C7; numbers-economy-fleshed-20261110.md*

3. **Profession-4 (Locksmith)** — PROPOSED; 90% duration on new-slice holds; not Three Seals or protected revive.  
   *Source: catalog.cjs:10; HAUNT-DEVELOPMENT.md*

4. **b2-18 professions C103-C105 (Bug Spray, Whistle Stop, Enclosure)** — PROPOSED; passive abilities; not linked to catalog.cjs.  
   *Source: b2-18-professions\index.js; decisions log C6*

5. **Profession-1 (Karen) — LOCKED** — Capacity 4; cannot voluntarily drop acquired items. Already integrated; preserve status.  
   *Source: catalog.cjs:9*

6. **Professions 21-26 (new beliefs)** — DRAFT; map to beliefs 21-26; items D201-D260.  
   *Source: new-beliefs-master-20261109.md; decisions log A10/F10*

### Belief Integration Priority (high → low)

1. **Fold D292 (Pocket Fentanyl) and D293 (Used Needle) into weapons master + buff table** — USER-LOCKED; Belief 22 items; art user-made.  
   *Source: decisions log A5-A6; weapon-gap file A5; new-beliefs-master-20261109.md*

2. **Fold D289 (Maccabee Hammer) into weapons master + buff table** — STANDS as draft; Jewish melee; code 07M.  
   *Source: weapon-gap file A1.1; crafting A5.3*

3. **Complete thin-genre D261-D286 folding** — 26 items across 4 genre groups; ×10 rule; tier arithmetic; genre numbers 1,2,5,6 each to 10; x/z unset.  
   *Source: thin-genre-new-items-20261110.md; decisions log A10*

4. **Resolve Belief 21-26 item D-numbers D201-D260** — new-beliefs-master-20261109.md; 26 items across 6 beliefs; tier L1/L2/L3; uses 3+1/level.  
   *Source: new-beliefs-master-20261109.md; decisions log C11*

5. **Verify Belief 4 (Sikh) D294 folding** — Already folded into weapons-master 04P, buff-table row, class-file item 11; confirm all three masters agree.  
   *Source: decisions log A8; class-system-beliefs-professions-haunt-math.md references; weapon-gap file A6*

6. **Verify ×10 rule and affinity ladder across all items** — LOCKED base magnitudes; affinity L1 +10% / L2 +20% / L3 +30% DRAFT; tier-first then affinity multiplicative exact.  
   *Source: decisions log A6-A7; numbers-economy-fleshed-20261110.md A2.3; buff-table header*

---

## SOURCE RULES SUMMARY (do not invent)

### Tier Arithmetic (LOCKED)
- L1 Basic 100% / L2 Mythology 130% / L3 Belief 150%, 180% on religious match
- Tier first, then affinity, multiplicative, exact values; no rounding (e.g., 39.6 stays 39.6)
- Affinity: L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT (not locked)
- Uses: 3 normal, +1 per affinity level (L0 3 / L1 4 / L2 5 / L3 6) — LOCKED
- Uses ≠ durability; buff-table uses base 1–3, standard 3+1/level; weapons-master durability 10/20/30

### ×10 Rule (LOCKED)
- Base magnitudes are multiples of 10; affinity/tier true percentages may produce non-×10 results
- Sound stun 3s and Freeze spell 3s are the LOCKED A-10 exceptions ("divisible by 3")
- Whether other durations and noise metres are inside this rule — OPEN

### V2 Haunt Math (LOCKED 2026-11-10)
- G = sum of all players' x+y+z
- Genre = G mod 11
- Archetype = (G div 11) mod 12
- Game = (G div 132) mod 11
- V1 superseded; history only

### Channel Rules (LOCKED / PROPOSED / DRAFT)
- Bag open: 3s channel, fixed, no quick-draw, no use-speed exemption (LOCKED)
- Delivery hold-tap: 3s PROPOSED (not locked); use-speed question OPEN
- Sound stun: 3s LOCKED exception to ×10 rule
- Freeze spell: 3s LOCKED exception to ×10 rule
- Boss break-free: caps movement-locking CC at 1s on bosses (LOCKED)

### Shop Prices (USER-LOCKED)
- 50 / 30 / 40 / 60 / 20 (necklace / blessing water / sound / rotating weapon / healing)
- Off-class 3A- single
- pawn = 50% of shop price rounded DOWN to nearest 10 + spent 10 flat + gold +10

### No physical items (LOCKED)
- Everything AR / digital; real house objects are scanned anchor types; only the AR overlay moves
- NO animated/CG hands; fist is the player's REAL hand, rear-camera tracked
- NO move-speed change ever (C-13); speed effects are channel / use speed only
- NO prayer texts written; 208 prayers are [USER TO RECORD] via KIRIKO
- Sacred texts (Quran, Torah, Guru Granth / Gutka) never weapons; no sacred text quoted/paraphrased

### V2 Haunt Math (LOCKED 2026-11-10)
- G = sum of all players' x+y+z
- Genre = G mod 11
- Archetype = (G div 11) mod 12
- Game = (G div 132) mod 11
- Walk rules: archetype+genre+game + genre-by-game Best/Works/No table + player-count filtering

### Counter list (from minotaur haunt L07)
- IDs: D11, D61, D01-D23, D04, D15, D13, D31, D32, D190, D50, D76, D94, D107, D116, D177, D196, E07
- D117 = Pentagram (not on this list)
- E08 = not a counter on this list
- No new effects; ids only

### Names stay verbatim (LOCKED)
- "The Tribute Is Due", "Tribute Circuit", "Labyrinth Memory", "Tribute Doors", "Ariadne's Thread", "the Minotaur"
- No renamed items, no URL inventions, no prayer texts

---

## AUDIT METADATA
- **Generated**: 2026-11-21
- **Auditor**: Research sub-agent (OpenCode, nvidia/nvidia/nemotron-3.5-lightning-30b-a3b)
- **Task**: Read-only Haunt source audit — items, professions, beliefs roster
- **Bounded duration**: 25 minutes; reported partial if blocked
- **No source changes**: write-only to D:/AR-Party-Horror/gameplay-dev/items-classes-20261121/source-audit.md
- **No children, servers**: read-only across local filesystem
- **Machine-readable roster**: source-audit.md above; JSON version not produced (avoid giant asset JSON per task constraints)

---
*End of audit*
