# Part 2 — Build Branches: Update (2026-11-10)

**Status:** DRAFT. Nothing here is locked unless marked USER-LOCKED. All numbers are DRAFT unless marked USER-LOCKED. This document BUILDS ON TOP of `part-2-build-branches-20261110.md` (the previous Part 2, 13 branches, 18-page PDF). It does NOT replace it. Where this update and the previous Part 2 disagree, this update governs — the disagreements are listed in §1 as corrections, not silently overwritten. The main decisions PDF is a separate document and is NOT touched by this pack.

## How to use this document

- **Each section is ONE branch.** Hand one section to one coding model. A branch is self-contained: it tells the model what to build, which source files to read first, which locked rules constrain it, what "done" looks like, what it depends on, and what is blocked on a user decision.
- **Branches are independent except where a dependency is stated.** The branch map below gives the build order and which branches can run in parallel.
- **The model reads the listed INPUT files first**, builds only its branch, and does not touch the masters (the `*-master-*.md` files, the class file, the buff table, the catalogue, the weapons master) or any other branch's files — except B2-15, whose whole job is the fold, and only under the fold plan in that branch.
- **Do not resolve the blockers.** Blockers are questions for the user. If a blocker stops the branch, the model builds everything except the blocked piece, marks it BLOCKED in its output, and moves on.
- **Do not invent.** No new systems, no new items, no new URLs, no locked numbers. Proposed values are marked DRAFT with their reasoning. The user's names and mechanisms stay verbatim.
- **Source files live under** `~/workspace/goals/ar-party-horror-game-design/hidden_files/` (short: `hidden_files/`). This update lives at `hidden_files/part-2-update-20261110.md` with an identical copy at `files/Part-2-Build-Branches-Update-20261110.md`. The previous Part 2 lives at `hidden_files/part-2-build-branches-20261110.md` with an identical copy at `files/Part-2-Build-Branches-20261110.md`.

## 1. What changed since the previous Part 2

A 20-lane gap-filling wave ran on 2026-11-10 (10,531 lines, one file per lane: `hidden_files/gap-lane-01` through `gap-lane-20-*-20261110.md`, merged in `hidden_files/merge-report-20261110-gap-wave.md`). Everything below comes from that wave plus the user locks that landed the same day.

### Locks that landed (USER-LOCKED 2026-11-10)

- **Numbers locked (B2-01, decisions §R, user: "I like the numbers").** Shop prices 50/30/40/60/20; full loadout 200 = 2.5 rounds; off-class multiplier single 3× (5× superseded); pawn formula 50% of shop price rounded DOWN to nearest 10 + spent 10 flat + gold +10; XP scale C6/roguelite (TV lines ×2.5–×5, sim per-stop XP dropped); gates player-Level 5/10 (sim 100/400/1,000 superseded); pacing L5 ≈ 6 haunts / 2 nights, L10 ≈ 24 haunts / 7 nights; gun 20; boss damage 20; punch 10; spear/trident 20; cattle prod 10; bow short 10; sword/axe 20; Block Glock 30 DRAFT stands; boss HP 200 / solo 100; stun 50 dmg in 5s = 2s stun; tier × affinity = tier first, then affinity, multiplicative, exact; Freeze spell 3s as a ×10 exception (boss breaks free 1s); starting Health/Sanity 100, stats mean 5, darkness −10/30s, light +10/30s; L2/L3 affinity +20%/+30%; performance cap 200/haunt; traitor cap T-04 50/haunt; EC tiers 500/1,500/3,000 at Levels 1/5/10; co-op anchor 80/round, 260/haunt. The previous Part 2's XP-scale, gun/boss-damage, belief-threshold, Freeze, off-class, and shop-price blockers are **resolved by this lock** (see the register at the end — items 1, 2, 3, 4, 14, and the shop-price half of 22).
- **Spells fleshed (B2-02).** All 8 spells with costs/cooldowns/durations/gestures/effects; 208 per-belief skins (32 exact fits, 16 nearest fits for Beliefs 21–26); unlock path PROPOSED (L1 core four / L2 +Lure/Freeze at Level 5 / L3 +Bless/Bargain at Level 10); KIRIKO recording packet: 208 prayers in 26 batches of 8, NO prayer texts written. Sanity budget finding: all 8 spells once = 110 Sanity, over the 100 meter — the meter is the spell budget, not the uses.
- **Crafting fully locked (all 25 OQ-C resolved).** Myth/crime 150%; 50% fail, both destroyed; no un-combining; nailed bat pull-out 10s; both items consumed; material combos L1; no guessing below L3; fire-hammer burn 10 total/10s + wielder's anchor lit; salt split; COM-84 Fire Torch; combined keeps base remaining uses; combined pawn = locked formula on base + 20 (own-class 40, off-class 100); Block Glock chain-fed 10s; recipe learning by watching/clue item; table channels 2s/1s/10s/3s (19s total); table usable in ANY phase; no second combination; Director decides unlisted pairs. Table placed next to the shop (see the L-formation below). Combo multipliers **Reading A LOCKED**: same-sect 200%, other-sect 170%, myth/crime 150% (final, pre-affinity).
- **Mystery box + TV-room L-formation added (USER-LOCKED layout, 2026-11-10 21:54).** Mystery box (left), shop (corner), crafting table (right, extending in an 'L' formation) — three AR anchors around the TV. The table sits next to the shop for two purposes (user's words): (a) it gives the TV a 3D room presence — the TV's room now has the shop and the table as AR anchors around it, so the TV is not just a screen on a wall; (b) it fills empty inventory slots after combining an item — combining consumes two items, the shop is right there to buy replacements. Haunt files do NOT place the table. Mystery-box mechanic USER-LOCKED; numbers PROPOSED: cost 40 coins, pool excludes L3 belief weapons and Block Glock, flat 40 with NO 3× off-class rule, no duplicate weapons, swap (old weapon taken by the box) or fill if the slot is empty, no teddy bear, no dud, box stays FIXED.
- **Uses ≠ durability resolved (USER-LOCKED).** Buff-table uses = base 1–3 +1/level; weapons-master durability = 10/20/30 swings/throws before the weapon breaks. Throws consume durability only; item uses are spent by standalone item activations. D94/D164/D176: base uses 2 (L0 2 / L1 3 / L2 4 / L3 5); durability 20 throws / 10 bolts / 10 throws.
- **§3E conflicts locked.** D13 Arrow of Rama return 10s; D164 Storm Lightning 30 dmg / 6s stun + silences noise sense (the 6s is E07's value inherited via the reskin claim); D176 Patriot Eagle 10 dmg / stun 10s + rally. The previous Part 2's animation re-base blocker (register item 12) is **resolved** — verified with file/line citations by L11.
- **New items locked / standing.** Spicy Pocket Sand D294 (Sikh projectile, USER-LOCKED); Pocket Fentanyl D292 + Used Needle D293 (Belief 22 weapons, USER-LOCKED; art is user-made, not AI-generated); Maccabee Hammer D289 stands; Communion Wafers D290 + Golden Tablets D291 replace the Offering Plate / Green Jell-O Mold drafts (D287/D288 SUPERSEDED, kept as history, never reused). Dory spear CONFIRMED as COM-27 (catalogue rows: COM-26 = Kanabo, COM-27 = Dory Spear). Previous register items 9 (Jell-O vs Pamphlet) and 21 (Dory spear) are **resolved**.
- **TV-room / shop / table rules.** Table usable in any phase (C23); table channels 2s/1s/10s/3s (C22); pawn follows shop access (multi-use §3i). Shop prices LOCKED (see above). Hacker discount 1%/s up to 30% LOCKED.

### Corrections to the previous Part 2 (the merge found these — do not carry the old lines forward)

- **The combo definition is stale.** The previous Part 2's standard said "A combo is item × context, not item-item crafting." That line is SUPERSEDED: combos are now item+item combining (crafting, locked) AND item+context (multi-use). Both exist.
- **Affinity L2/L3 are LOCKED, not DRAFT.** The previous standard said "Affinity L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT." Now: L1 +10% / L2 +20% / L3 +30% all LOCKED (§R).
- **Shop prices are LOCKED, not DRAFT/deferred.** The previous standard said "Prices DRAFT/deferred." Now: 50/30/40/60/20 LOCKED (§R). The decisions-log §A15 "DEFERRED" line and §C11 "percentages stay DRAFT" line are superseded by §R — stale labels, not live conflicts (merge report C2).
- **Pawn formula is LOCKED, not DRAFT.** 50% rounded down to nearest 10 + spent 10 flat + gold +10 (§R).
- **The haunts combat file still says gun 25 DRAFT.** The lock says 20. The combat file is a stale source-file label needing a file fix (same class as O-32–O-34). Do not present 25 as a live option.
- **Mystery-box pool math was wrong in the source file.** The pool is 75 items (40 COM weapons + 35 useful), not ~130; EV for one specific off-class L2 weapon is 1-in-75 / 3,000 coins expected, not 1-in-130 / 5,200. A COM-20 money loop (40-coin box use returning a +50-coin item) was found and closed by excluding all four money items from the pool. The own-religion-weapons vs L3-exclusion contradiction is resolved with a Level-10 option (own-religion L3 weapons enter that player's pool only at Level 10).
- **Space Axis dropped count is 6 others besides D144/D148, not 7** (decisions §A9: 8 dropped total).
- **The XP gap is NOT ~10×.** Per-line 2.5×–5×, per-haunt 4.5×, per-night ~5.2×. The numbers lock settles the scale (see above).
- **The animation "479 remaining" count didn't close.** Audited: 452 poses authored, 26 remain (E01–E30 unmapped), 8 dropped D-items are NO POSE. COM is 84 items, not 83 (COM-84 Fire Torch postdates the count); inventory 540 on that reading.
- **The traitor cap 200 is a misattribution.** 200/haunt is the LOCKED performance cap (P-01–P-10 only); the only per-haunt traitor cap is T-04 at 50.
- **EC vs Level binding gate reconciled.** At win rate, Level 10 binds for Tier 3 (EC ready ~4.3 nights vs L10 ~7 nights); at no-win rate, EC binds (~8–10 nights). C6 §5 ("EC should be the binding constraint") holds only at the no-win rate. User to confirm which rate the design targets.

### What the gap wave fleshed (DRAFT — the branches below)

- **B2-01** — numbers leftovers: every §6 row worked with a recommendation (L12).
- **B2-02** — spells open locks: 38 locks worked, Flask Heal tension, D145 re-opened, round length, affinity-never-scales-caps (L16).
- **B2-03** — roguelite: XP pacing on the locked scale, traitor-XP correction, hero max 525 / traitor max 475 XP/haunt, memories/scares redemption loop (L01).
- **B2-04** — bosses: all 11 genre bosses with late-reveal beats, sub-linear HP scaling PROPOSED, pooled stun, mechanical no-solo-carry (L02).
- **B2-05** — host/lobby: Reading B recommended for ALL-STOP, Director override deferred, auto-fire-on-silence PROPOSED (L03).
- **B2-06** — TV/post-game: L-formation anchor map, verified capture windows, reel rules, alien merchant TV-only presence, post-game flow with XP at Debrief (L04).
- **B2-08** — Space Axis: 50 items verified item-by-item (49 items + Men in Black mechanic), 180% trigger recommended, Xenu + D144/D148 still undecided (L06).
- **B2-09** — Minotaur: "The Tribute Is Due" as a full run, 7-step recipe recommended canonical, M-02/M-23/M-40 fleshed (L07).
- **B2-10** — altars/stems: Blood Altar, Altar of Sacrifice, 12 stems all fleshed with numbers (L08).
- **B2-11** — multi-use: HOLD-OUT rename, "one-time clothes" reading (b), Kirpan dagger-class, medicine combos, chests build-ready, material tags (L09).
- **B2-12** — weapon gaps: D289 stands, D290/D291 stubs, D292/D293/D294 fold plan, thin-genre D261–D286 verified (L10).
- **B2-13** — animation: 452 poses authored, re-base conflicts verified resolved, 26 gesture families mapped (L11).
- **New systems (new branches B2-14–B2-17):** mystery box (L13), buff-table additions D201–D293 (L14), TV-room layout (L19), build gates + C2 (L18). Plus 3D asset gaps closed 19 of 24 (L15) and economy/progression leftovers (L20).

## The standard (binds every branch — UPDATED)

- **×10 rule:** base magnitudes are multiples of 10. Affinity applies true percentages and may produce non-×10 results. Sound stun 3s LOCKED and Freeze spell 3s LOCKED are the locked exceptions (in the pattern of each other).
- **Learning-curve rule:** items, passives, and mechanics are instantly relatable from what the player already knows. No obscure lore.
- **All-digital AR:** everything is software. Never invent physical items, cards, kits, or purchases. Real house objects are scanned anchor types; only their AR overlay moves.
- **V2 haunt math (USER-LOCKED):** G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11. V1 is SUPERSEDED, never a live option.
- **Damage tiers follow weapon level (USER-LOCKED, C-14):** L1 Basic 100%, L2 Mythology 130%, L3 Belief 150% (180% on religious match). Tier × affinity: tier first, then affinity, multiplicative, exact (LOCKED).
- **Uses ≠ durability (USER-LOCKED):** buff-table uses = base 1–3 +1/level (standard 3 +1/level); weapons-master durability = 10/20/30 swings/throws. Throws consume durability only. **Affinity (USER-LOCKED):** L1 +10% / L2 +20% / L3 +30%.
- **Combo multipliers Reading A (USER-LOCKED):** same-sect 200%, other-sect 170%, myth/crime 150% — final, pre-affinity. Combos are item+item (crafting, locked) AND item+context (multi-use). Both exist; the previous Part 2's "item × context, NOT item-item" line is SUPERSEDED.
- **Crafting (USER-LOCKED, all 25 OQ-C resolved):** myth/crime 150%; 50% fail, both destroyed; no un-combining; nailed bat pull-out 10s; both items consumed; material combos L1; no guessing below L3; fire-hammer burn 10 total/10s; salt split; COM-84 Fire Torch; combined keeps base remaining uses; combined pawn = locked formula on base + 20; Block Glock chain-fed 10s; recipe learning by watching/clue item; table channels 2s/1s/10s/3s; table usable in ANY phase; no second combination; Director decides unlisted pairs. Table next to the shop, L-formation (see B2-16).
- **Movement-speed ban (USER-LOCKED):** no player move-speed increase or decrease, ever. Speed effects are channel/item-use speed only.
- **No animated/CG hands (USER-LOCKED):** no hand model, no hand rig, no first-person arms mesh is ever rendered. Items are held in the player's REAL hand (rear-camera tracked). The "fist" is the real hand in a fist grip.
- **Visual framing (USER-LOCKED):** equipped items lose their bottom 25% under the phone framing; an item maxes at 50% of screen phone height. A bottle shows its top 75%; a sword does not show its handle; a magnifying glass does not show the bottom 50% of its handle. Hands are never needed in frame.
- **Satire rule:** satirize the institution/stereotype, never punish a player for their real belief. Reading-only sacred texts (Quran, Torah, Guru Granth/Gutka) are never weapons. No sacred text is quoted or paraphrased. No prayer texts are written — the 208 prayers are [USER TO RECORD] via KIRIKO.
- **Build scary first, then package down:** traumatic, gory, manipulative, no holds barred at max tier; then tiered down to kid/family easiest. Only real-physical boundary: no real harm, no real unsafe eating, no leaving the house, no-go zones, ALL-STOP.
- **Shop (USER-LOCKED structure + prices):** 5 slots — necklace 50, blessing water 30, sound 40, rotating weapon spot 60, healing item 20. Rotation is EACH ROUND from ANY weapon (own-religion weapon NOT guaranteed). Off-class multiplier single 3× LOCKED. Pawn formula LOCKED: 50% of shop price rounded DOWN to nearest 10 + spent 10 flat + gold +10. Light is NOT sold (found in the world). Carried loadout (necklace + sound + weapon + healing water) is separate from the shop's 5 slots.
- **Mystery box (mechanic USER-LOCKED; numbers PROPOSED):** cost 40 coins/use; pool = all weapons except L3 belief weapons and Block Glock + all useful items except light and spent; no duplicate weapons; swap (old weapon taken) or fill if the slot is empty; flat 40, NO 3× off-class rule; hold 3s; box stays FIXED left of the shop. All four money items excluded from the pool (money-loop closure).
- **Bag (USER-LOCKED):** visual only. Opens by BOTH rotate to landscape AND drag the bag handle up. 3s channel, fixed, no quick-draw. No use-speed exemption.
- **Hacker discount (USER-LOCKED):** 1% per second, up to 30% cap.
- **Economy anchors (USER-LOCKED):** co-op 80 coins/round, 260/haunt; solo 130/round, 390/haunt (PROPOSED premium); traitor hero 70/round (PROPOSED). Performance cap 200 XP/haunt; traitor cap T-04 50/haunt. EC tiers 500/1,500/3,000 at Levels 1/5/10. XP scale C6/roguelite, gates Level 5/10. XP awarded at Debrief.
- **Boss numbers (USER-LOCKED):** gun damage 20; boss damage 20; boss HP 200 / solo 100; stun 50 dmg in 5s = 2s stun. Boss break-free caps all movement-locking CC at 1s on bosses.
- **Health/Sanity (USER-LOCKED):** 100 / 100; stats mean 5; darkness −10/30s; light +10/30s.
- **Multi-use formula (USER-LOCKED):** every item has a primary use + contextual uses + state changes + universal THROW (any inventory item, even spent, thrown with a phone-forward motion; monster stunned 2s when you look back) + universal PAWN (sell to the merchant; formula LOCKED, see Shop) + HIDDEN SLOT in worn clothing (one extra item, hidden from other players' inventory view).
- **Chests (USER-LOCKED placement; loot DRAFT):** chests are placed in the game. Daggers and medallions are unique keys — each chest takes one specific dagger or medallion. Chest takes time to open. The locksmith opens chests and doors faster. Chest loot table DRAFT (see B2-11).
- **TV-room layout (USER-LOCKED):** mystery box (left), shop (corner), crafting table (right, L-formation) — three AR anchors around the TV. The TV is one of the 3 rooms or the starting hall.
- **AI-generated horror assets PARKED.** The 10-lane research wave (2026-11-10) is retained for the future; do NOT generate, buy, or bundle anything from it until the user un-parks it. Belief 22 art is user-made. 3D assets: FREE open-source models only; URLs verbatim, never invented; license exactly as the page states (UNKNOWN if none); CC-BY-NC and paid = NOT USABLE; no downloads (URLs only). Tripo-prompted models are canonical, free models are variations.

## Branch map — build order, dependencies, parallel groups (UPDATED)

| Branch | Name | Depends on | Parallel group |
|---|---|---|---|
| B2-01 | Numbers + Economy Sim (UPDATED) | NONE (reads the existing masters) | Wave A — run first |
| B2-02 | 8-Spell List (UPDATED) | B2-01 for final costs/cooldowns (can start in parallel; lock numbers after B2-01) | Wave B |
| B2-03 | Roguelite Layer (UPDATED) | B2-01 (XP scale — RESOLVED, see blocker) | Wave B |
| B2-04 | R3 Boss Fights (UPDATED) | B2-01 (damage numbers, stun threshold — both LOCKED now) | Wave B |
| B2-05 | Host Tools + Lobby (UPDATED) | NONE (reads the Phase 0/1 packet) | Wave A |
| B2-06 | TV App + Post-Game (UPDATED) | B2-05 (host state machine), B2-03 (XP awards) | Wave C |
| B2-07 | Accessibility | NONE — CARRIES FORWARD UNCHANGED from the previous Part 2 | Wave A |
| B2-08 | Space Axis Links (UPDATED) | NONE (reads the mapping + class files) | Wave A |
| B2-09 | Haunt Recipe Run — Minotaur (UPDATED) | NONE (reads the recipe + V2 math) | Wave A |
| B2-10 | Altars + Intensity Stems (UPDATED) | NONE | Wave A |
| B2-11 | Multi-Use Follow-Ups (UPDATED) | B2-01 for final coin amounts in the loot table (can start in parallel) | Wave B |
| B2-12 | Weapon-Gap Items (UPDATED) | NONE | Wave A |
| B2-13 | Animation Authoring (UPDATED) | NONE (reads the animation research file) | Wave A |
| B2-14 | Mystery Box (NEW) | B2-01 (economy anchor); B2-06 owns the final skin | Wave B |
| B2-15 | Buff-Table Additions D201–D293 (NEW) | B2-01 (numbers for the PROPOSED cells); B2-12 (fold order) | Wave A |
| B2-16 | TV-Room Layout — L-Formation (NEW) | B2-05 (host state machine), B2-06 (TV app), B2-14 (box anchor) | Wave C |
| B2-17 | Build Gates + C2 (NEW) | NONE (reads the Phase 0/1 packet) | Wave A |

**Wave A (no Part 2 dependencies — run first, all in parallel):** B2-01, B2-05, B2-07, B2-08, B2-09, B2-10, B2-12, B2-13, B2-15, B2-17.
**Wave B (needs B2-01's numbers):** B2-02, B2-03, B2-04, B2-11, B2-14 (B2-14 needs B2-01 for the economy anchor; its final skin is B2-06's, in Wave C).
**Wave C (needs B2-05 and B2-03):** B2-06, B2-16 (needs B2-05, B2-06, and B2-14).
**The XP-scale conflict from the previous Part 2 is RESOLVED by the numbers lock (§R) — B2-02, B2-03, and B2-06 no longer wait on it. The remaining number-blockers are the L12 leftovers in B2-01.**

---

## B2-01 — Numbers + Economy Sim (UPDATED)

**GOAL.** The numbers are now USER-LOCKED (§R, 2026-11-10 16:40 PST) — this branch is no longer "produce the one number the shop has been waiting on." It is now: (a) carry the locked numbers as the single source of truth for every other branch, (b) resolve the §6 leftovers that the lock did NOT cover, each with a recommendation from L12, and (c) apply the file fixes the merge surfaced.

**SCOPE.**
- **LOCKED numbers (carry, do not re-derive):** shop prices 50/30/40/60/20; full loadout 200 = 2.5 rounds; off-class single 3×; pawn formula 50% rounded down to nearest 10 + spent 10 flat + gold +10; XP scale C6/roguelite (TV lines ×2.5–×5, sim per-stop XP dropped); gates player-Level 5/10 (sim 100/400/1,000 superseded); pacing L5 ≈ 6 haunts / 2 nights, L10 ≈ 24 haunts / 7 nights; gun 20; boss damage 20; punch 10; spear/trident 20; cattle prod 10; bow short 10; sword/axe 20; Block Glock 30 DRAFT stands; boss HP 200 / solo 100; stun 50 dmg in 5s = 2s; tier × affinity tier-first then affinity, multiplicative, exact; Freeze 3s as a ×10 exception (boss breaks free 1s); Health/Sanity 100, stats mean 5, darkness −10/30s, light +10/30s; L2/L3 affinity +20%/+30%; performance cap 200/haunt; traitor cap T-04 50/haunt; EC tiers 500/1,500/3,000 at Levels 1/5/10; co-op anchor 80/round, 260/haunt.
- **§6 leftovers with L12 recommendations (user to lock):** blessing water and healing item stay two items (healing item defined PROPOSED as +30 Health only, 20 coins); 3 haunts/night (the number the locked 700 EC/night and full-night XP figures are already built on); Hacker discount DOES cut off-class prices (180 × 70% = 126 at the 30s cap, still a splurge); L2 myth D-items take the 3×; one XP pool (separate pools double haunts-to-Level-5, 6.2 → ~12); keep the solo premium (130/round, 1.5× co-op, earned against 2.5× the stops); traitor coin-steal 20, hidden slot blocks 1 steal per haunt, haunt-side win pays 50; roamer haunts match swarm pay with one extra R2 objective step (+20 each); cut Steps/Keys/Sigils as currencies; token found, not bought (0 coins); lock the O-18 build rule (base 4 +2/+1/−1) and level-up (+1, max 10).
- **×10-rule results (carry as reasoning, not new numbers):** a party-pool coin split pays 50 ÷ 4 = 12.5 on the boss award and is arithmetically dead; a traitor stop share of ÷4 pays 10 ÷ 4 = 2.5; halving shop prices for kid/family tiers gives 25/15, which breaks ×10 — so per-player split, traitor-only stops, and one price for all tiers are recommended.
- **File fixes (apply):** C6 L11 probable typo 5,500 → 6,500 (O-32); shop-file "duration and uses" sweep + Part B L357 close-out (O-33); boss-file Hacker label DRAFT → LOCKED (O-34); haunts combat file gun 25 DRAFT → locked 20 (merge C2).
- **New flags to resolve:** the Karen build example in numbers §4.1 writes "Health +2" but Health is flat 100 — her +2 stat needs naming before that example can lock (merge C14); chest coins +69/haunt (10-chest) / +138 (20-chest) are additive on the locked 260 anchor (L09 NQ-28) — either the anchor absorbs chest coins or chests are a bonus on top (merge C11); the EC-vs-Level binding gate depends on win rate (merge C8).

**INPUTS.** `hidden_files/numbers-economy-fleshed-20261110.md` (465 lines — the locked numbers, read it first); `hidden_files/gap-lane-12-numbers-leftovers-20261110.md` (310 lines — every §6 leftover with a recommendation); `hidden_files/numbers-economy-sim-20261110.md` (561 lines — the sim, for assumptions A1–A11); `hidden_files/haunts-combat-stats-rules-20261109.md`; `hidden_files/religion-levels-affinity-shop-20261109.md`; `hidden_files/class-system-beliefs-professions-haunt-math.md`; `hidden_files/item-buff-table-full-200-20261109.md`; `hidden_files/gap-lane-09-multi-use-followups-fleshed-20261110.md` (§7.4 chest coins); `hidden_files/gap-lane-20-economy-progression-20261110.md` (EC pacing).

**LOCKED RULES THAT CONSTRAIN IT.** The §R numbers lock (above); ×10 rule; V2 haunt math; tiers L1 100% / L2 130% / L3 150% (180% match); uses 3 +1/level; affinity L1 +10% / L2 +20% / L3 +30% LOCKED; movement-speed ban; shop 5-slot structure + LOCKED prices; Hacker 1%/s cap 30%; multi-use formula (throw 2s, pawn formula LOCKED); bag 3s no quick-draw; stats reset each night, coins persist only within the night.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A tunable numbers module (tables + formulas, not prose) carrying the §R lock as the source of truth, the L12 leftover recommendations as a lock-ready list, and the file fixes applied. Done when: every locked number is traceable to §R; every leftover has exactly one labeled recommendation; no locked number is re-derived or changed; the four file fixes are listed with file + line.

**DEPENDENCIES.** NONE — this branch runs first and unblocks the others.

**BLOCKERS (user to decide — do not resolve).**
- The L12 leftovers (see SCOPE): blessing water vs healing item; haunts per night; Hacker discount on off-class prices; L2 myth D-items and the 3×; one XP pool or two; solo premium; traitor steal amounts; roamer earnings; Steps/Keys/Sigils cut; token price; O-18 build rule + level-up lock.
- Chest coins on the 260 anchor (merge C11); Karen "Health +2" (merge C14); EC-vs-Level binding rate (merge C8).
- The previous Part 2's XP-scale, gun/boss-damage, belief-threshold, Freeze, off-class, and shop-price blockers are RESOLVED by §R and are no longer blockers. Starting stats stay user-deferred only in the sense that §R locked Health/Sanity 100 and stats mean 5 — the O-18 build rule is the remaining piece.

**REFERENCES.** The game's own files listed under INPUTS. No external reference game — the numbers are built from the game's combat file, buff table, and C6 cost table.

**DO NOT.** Do not edit the masters except the four listed file fixes. Do not re-lock or change any §R number. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not present L12 recommendations as user-locked.

---

## B2-02 — 8-Spell List (UPDATED)

**GOAL.** Spec the 8 starter spells as buildable mechanics — one primary effect each, with cost, gesture, duration, cooldown, a per-belief skin for all 26 beliefs, and multi-use interactions — with the fleshed numbers from L16 and the 38 open locks worked.

**SCOPE.** All 8 spells (fleshed, costs/durations/cooldowns from `spells-fleshed-20261110.md`): S-01 Ward, S-02 Banish, S-03 Reveal, S-04 Heal/Cleanse, S-05 Lure/Decoy, S-06 Freeze/Hold, S-07 Bless/Buff, S-08 Bargain/Trickster. Each spell costs 1 use of its casting item per cast. Per-belief skin tables for all 26 beliefs (208 skins: 32 exact fits, 16 nearest fits for Beliefs 21–26). Unlock path PROPOSED: L1 core four / L2 +Lure/Freeze at Level 5 / L3 +Bless/Bargain at Level 10. KIRIKO recording packet: 208 prayers in 26 batches of 8, NO prayer texts written, respect flags for reading-only texts (Quran/Guru Granth/Torah), the Dianetics Book, and the Emo self-harm boundary. Sanity budget: all 8 spells once = 110 Sanity, over the 100 meter — the meter is the spell budget, not the uses. **Freeze 3s is now LOCKED** as a ×10 exception (boss breaks free 1s) — the previous Part 2's Freeze blocker is RESOLVED.

**INPUTS.** `hidden_files/spells-fleshed-20261110.md` (862 lines — read it first); `hidden_files/gap-lane-16-spells-open-locks-20261110.md` (the 38 locks worked, with recommendations); `hidden_files/spells-list-20261110.md` (544 lines); `hidden_files/catchphrases-master-20261109.md` (Q01–Q26, locked); `hidden_files/haunts-combat-stats-rules-20261109.md` (gestures, timed interactions); `hidden_files/class-system-beliefs-professions-haunt-math.md`.

**LOCKED RULES THAT CONSTRAIN IT.** ×10 rule (durations/cooldowns are ×10 except the LOCKED 3s Freeze and the LOCKED 3s sound stun); learning-curve rule; V2 math; tiers and uses (3 +1/level); affinity L1 +10% / L2 +20% / L3 +30% LOCKED — **affinity never scales caps or punishments** (boss 1s break-free is a hard cap; the twisted Bargain stays fixed at 5s); movement-speed ban; no animated hands (spells are cast by the real hand — open palm, fist, cupped hand, tap in real space); satire rule; no prayer texts written; reading-only sacred texts never weapons; user's names verbatim (Ward, Banish, Reveal, Heal/Cleanse, Lure/Decoy, Freeze/Hold, Bless/Buff, Bargain/Trickster).

**DELIVERABLE + ACCEPTANCE CRITERIA.** One spell table (8 rows: effect, Sanity cost, cooldown, duration, gesture, casting-item uses) plus the 26-belief skin tables, the multi-use interaction notes, and the KIRIKO packet (26 batches of 8, placeholders only). Done when: each spell does ONE thing; each skin is the same mechanic with a different skin; no spell needs a new gesture family; the 208 prayer placeholders are present and empty; the 38 locks are carried with their L16 recommendations marked PROPOSED.

**DEPENDENCIES.** B2-01 for final Sanity costs and cooldowns (can start in parallel; lock numbers after B2-01 lands).

**BLOCKERS (user to decide — do not resolve).**
- **D145 Dianetics Book Token contradiction (RE-OPENED, merge C7):** spells-list L25 says the Dianetics Book Token never casts spells; the fleshed file assigns it as the Bargain item via an "offered, never read" mitigation with no explicit exception. Four labeled options in L16 §7 Q-04; the item call must precede the name ("Audit Bargain" doesn't name its casting item). The renames "Audit Freeze" and "Recommend Bargain" are confirmed (D142/D51 live; D144/D60 drops confirmed USER-LOCKED) — but if the D144/D148 un-drop locks, both renames re-open (merge C19).
- **Flask Heal tension (L16 OQ-S-27):** recommend the spell's numbers win when casting (+30/+20, clear one curse) and the flask's +20 Sanity/−10 Health trade stays as the item-only use. Also D218's stale "2 uses" row against the LOCKED 3+1/level rule.
- **Round length unspecified anywhere** (grep confirms no round length exists in the files): L16 recommends event-defined rounds (round ends at objective completion, length measured not set) — but Bless's "one phase" duration needs that round-end event to be enforceable. "One phase has no defined duration" (26× buff table, 3× spells) is the same gap (merge C15).
- Spell vs catchphrase stacking (OQ-01, labeled options); Reveal caster-only vs party-wide; Freeze palm vs shield palm confusion (OQ-12, labeled options); can a spell be cast from the hidden slot; beliefs 21–26 casting items (OQ-17 resolved — assigned in the fleshed file); lock the 8-spell list or add/cut.
- Prayer texts: the user records them. This branch does not write them.

**REFERENCES.** The game's own catchphrase master (Q01–Q26) and gesture taxonomy. No external reference game.

**DO NOT.** Do not write prayer texts. Do not quote or paraphrase any sacred text. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-03 — Roguelite Layer (UPDATED)

**GOAL.** Flesh out the progressive side of the game — XP, persistent characters, cross-run "memories and scares," boss buildup, room shuffling, and unlock costs — while keeping the Jackbox one-shot party mode intact as the other mode. The XP scale is now LOCKED (§R) — the previous Part 2's XP-scale blocker is RESOLVED.

**SCOPE.**
- Two modes: Jackbox one-shot party mode vs progressive roguelite mode, with a comparison table.
- XP pacing on the locked C6 scale (L01): L5 ≈ 6 haunts / ~2 nights, L10 ≈ 24 haunts / ~7 nights at 225 XP/haunt (~775/night). Gates player-Level 5/10 (sim 100/400/1,000 superseded — the previous Part 2's belief-threshold blocker is RESOLVED).
- Traitor XP correction: no 200/haunt traitor cap — 200 is the LOCKED performance cap (P-01–P-10 only); the only per-haunt traitor cap is T-04 50/haunt (10/action, max 5 qualifying R2/R3 secret actions that change the round). Ceilings: hero max 525 XP/haunt, traitor max 475 — a perfect traitor earns 50 XP less than a perfect hero despite the same-band win rule.
- Persistent characters and stats: what carries over per-player profile (XP/level, earned currency, unlocks, belief levels, profession tiers, equipment slots starting at 2, cap 5 DRAFT) vs what resets every run. Profile schema additions to C6 §7 (DRAFT). How belief levels and profession tiers are earned (DRAFT).
- Cross-run items — "memories and scares": memories (5 kinds, what the character remembers — persists, helps the player) and scares (5 kinds, what the house remembers about the player — persists, hurts the player). Both are hints/taunts only, NEVER stats, with a win-clears-the-scare redemption loop. What does NOT persist (the stockpile ban). Memories and scares on the player card (DRAFT). The spell rule made explicit: knowing a spell without its casting item is a hint, not a cast, and memory text is never a prayer.
- Earned currency: 8 name options (N-01 Scares — ruled out by collision with the scare mechanic; N-02 Nightmares — recommended, not locked; N-03 Ectoplasm; N-04 Soul Coins; N-05 Hauntings; N-06 MOM Bucks; N-07 Courage; N-08 Keep EC). Unlock costs LOCKED (500/1,500/3,000 EC at Levels 1/5/10). EC pacing: ~1 / ~3–4 / ~8–10 nights; full-collection cost 151,000 EC (~216–378 nights) before the 12 supporting rows. EC (not the level gate) binds at the no-win rate; at win rate, Level 10 binds for Tier 3 (merge C8).
- Boss buildup in 4 tiers (Stranger → Recognised → Hunted → Nemesis, behaviour only). Room shuffling plus a reshuffle token.
- Starter roster grounded verbatim from the C6 table (5 beliefs, 20 professions, 3 genres, 2 pantheons, SUPP-01).

**INPUTS.** `hidden_files/gap-lane-01-roguelite-fleshed-20261110.md` (515 lines — read it first); `hidden_files/gap-lane-20-economy-progression-20261110.md` (traitor caps, EC pacing, starter roster); `hidden_files/roguelite-layer-20261110.md` (466 lines); `hidden_files/class-system-beliefs-professions-haunt-math.md`; `hidden_files/religion-levels-affinity-shop-20261109.md` (C6 cost table); `hidden_files/player-card-landscape.md`; `hidden_files/numbers-economy-fleshed-20261110.md` (§R lock).

**LOCKED RULES THAT CONSTRAIN IT.** ×10 rule; learning-curve rule; V2 math; tiers and uses; affinity L1 +10% / L2 +20% / L3 +30% LOCKED; movement-speed ban; satire rule; user's names verbatim (including "memories and scares"); shop structure + LOCKED prices; multi-use formula; coins persist only within the night, XP/memories persist across nights; XP awarded at Debrief; performance cap 200/haunt; traitor cap T-04 50/haunt.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A roguelite module: mode comparison, XP tables (base + performance + traitor, with the caps), profile schema, memories/scares tables (5 kinds each, hints/taunts only), boss buildup tiers, room-shuffle rules, currency name options table. Done when: nothing that persists changes a stat; the stockpile ban holds (no item stockpiling across runs); the one-shot mode still works with zero persistence; every XP figure traces to the locked C6 scale.

**DEPENDENCIES.** B2-01 (XP scale — RESOLVED by §R; this branch no longer waits on it).

**BLOCKERS (user to decide — do not resolve).**
- Currency name pick (8 options, N-02 Nightmares recommended, N-01 ruled out by collision).
- EC vs Level binding gate (merge C8): which win rate does the design target — at win rate L10 binds for Tier 3, at no-win rate EC binds?
- Dracula starter-genre exception (H6 Options A — starter-haunt exception, H6-A only — vs B — no exception, Tier 2), not picked; whether Dracula under Option A pays the first-time genre bonus; whether the exception covers Golem/Mummy too.
- Full-collection horizon (~151,000 EC, ~216–378 nights) — is that intended?; EC costs/tier split for 10 of the 12 supporting rows (missing); Karen's starter-only +1 equipment slot — intended?; guest first-time bonuses in a host party; one vs separate XP pools (L12 recommends one — same decision as B2-01).
- Mode-switching free/unlimited?; traitor XP diminishing; flipped dead players earn XP?; nightly XP cap; reshuffle token carry-over; traitor assignment weighting; belief levels global vs per-religion pool; mid-haunt level-ups; permadeath (assumed no); scare clears on one win vs two vs never; hidden slot starts empty vs with a remembered item; party boss tier = highest vs average vs host's.

**REFERENCES.** Jackbox (one-shot party mode) and the roguelite genre (progressive runs, persistent characters). The game's own C6 cost table and player card.

**DO NOT.** Do not pick the currency name. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not let anything persistent change a stat.

---

## B2-04 — R3 Boss Fights (UPDATED)

**GOAL.** Spec the round-3 boss fight for all 11 genres — phases, simultaneous teamwork roles, and win/lose — so R3 is a teamwork fight, not a bigger R2. Boss numbers are now LOCKED (§R) — the previous Part 2's gun/boss-damage blocker is RESOLVED.

**SCOPE.**
- R3 house rules (apply to every boss unless a genre section overrides): house locks at R3 (no reshuffle, no new room draft, no Reshuffle Door Token); boss baseline LOCKED — Health 200 (solo 100), supporting monsters 1/player, stun threshold 50 damage in 5s = 2s stun; bosses are stun-only unless the genre section says the win is a banish/ritual/seal/timer — no boss is killed by damage alone unless its Win slot says so.
- Boss damage LOCKED: 20. Gun damage LOCKED: 20. (The haunts combat file's DRAFT 25 is a stale label — see B2-01's file fixes.)
- HP scaling PROPOSED sub-linear between locked endpoints: 100 solo, 140 for 2, 170 for 3, 200 capped at 5.
- Stun threshold PROPOSED: pooled across players, rolling window, longest-wins, no stacking. Boss break-free caps all movement-locking CC at 1s on bosses (LOCKED via the Freeze lock) — D164 reconciled by scoping: its damage 30 and 6s silence stand in full; only the stun is capped to 1s on bosses.
- Late-reveal beats (all 11 bosses): sound → shadow → silhouette → partial in grain → full reveal 2–3s at peak.
- Boss tells: four-kind taxonomy (line/sweep/channel/proximity), 1s minimum tell PROPOSED.
- Teamwork rule (applies to every boss): no boss can be finished by one player doing everything. Every R3 win needs at least two simultaneous roles held at the same time (one player stuns/holds the boss, one performs the finisher, others hold off supporting monsters / hold a ward / hold light). No-solo-carry enforced mechanically: the finisher needs ≥2 distinct players in distinct roles at different anchors simultaneously. If a role drops, the attempt pauses or resets — it never auto-completes. Roles: Bait, Striker, Holder, Caller, Carrier, Watcher. Solo versions are a declared hard mode, never the default.
- One boss per genre (11), each with: canonical boss, variant (one big guy / sends waves / the house itself / a timer), phases, teamwork-role table, mechanics reused (M-## cited), R1/R2 roamer vs R3 boss contrast, win/lose, solo rule, belief-item counters.
- Channels in R3: every boss interaction is a timed channel — pickup 3s, use/activate 3s default, ritual/banish 10s default, revive 3s LOCKED, bag open 3s. Moving away or taking a hit interrupts a channel (DRAFT). Use-speed bonuses additive, capped 50% (DRAFT); revive and bag-open exempt.
- Multi-use formula in R3: a spent belief item can still be THROWN for a 2s stun to buy the Holder's channel time; a hidden-slot item is the reserve finisher when the boss steals/breaks the visible one.
- Dead players flip to the haunt side (Betrayal rule) and still play (Ghost Vote, M-45). Downed player revivable by Hold 3s or simultaneous touch; revive = 50 Health, 0 Sanity.

**INPUTS.** `hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md` (431 lines — read it first); `hidden_files/boss-fights-r3-20261110.md` (514 lines); `hidden_files/haunts-combat-stats-rules-20261109.md`; `hidden_files/mythology-anchored-haunts-20261109.md`; `hidden_files/build/h0-slasher` through `hidden_files/build/h10-robots` (haunt files); the mechanics file (M-01–M-50); `hidden_files/numbers-economy-fleshed-20261110.md` (§R lock).

**LOCKED RULES THAT CONSTRAIN IT.** ×10 rule; V2 math; tiers and uses; affinity L1 +10% / L2 +20% / L3 +30% LOCKED; movement-speed ban (boss effects that would slow a player instead slow their HANDS — channels +50% until cleared); no animated hands; visual framing; 3-round structure (R1 Learn/solo → R2 Waves → R3 Boss/teamwork, USER-LOCKED); multi-use formula; shop in R3 is between rounds only (except BAAL-lance full price and Hacker 1%/s cap 30%); safety limits (no real harm, ALL-STOP within 2s, no real fog/infrasound/strobe); build scary first, package down; boss damage 20, boss HP 200/solo 100, stun 50 in 5s = 2s — all LOCKED.

**DELIVERABLE + ACCEPTANCE CRITERIA.** Eleven genre boss specs in the same shape (phases, roles, mechanics, roamer-vs-boss, win/lose, solo rule, counters) plus the shared R3 house rules. Done when: no boss can be finished by one player; every win needs two simultaneous roles; no boss is killed by damage alone unless its Win slot says so; every M-## citation resolves to the mechanics file; every number traces to §R or is marked PROPOSED.

**DEPENDENCIES.** B2-01 (damage numbers, stun threshold — both LOCKED now; this branch no longer waits on them).

**BLOCKERS (user to decide — do not resolve).**
- Golem trigger (cursed-item vs story — the user example must not stand as final; two full cases in L02, no decision).
- Minotaur fell window 10s vs the 1s boss CC cap (merge C10 — the fell is a knockdown/delivery window, not a stun, but on a boss it reads as a 10s CC; see B2-09).
- Tier × affinity order: does the stun threshold count pre- or post-tier damage? (LOCKED tier-first-then-affinity for damage; the stun-threshold reading is still open.)
- Silver stake rule (material tag only, or damage too?); boss supporting count 1/player or fixed; circle-break penalty size; Baba Yaga as boss or voice-only; H9-02 fairy-takes-player = downed/possessed/removed; R3 shop — does leaving the circle to shop break the simultaneous-hold win?; R3 timer lengths + pause rules; simultaneous actions in solo.

**REFERENCES.** Betrayal at House on the Hill (dead players flip to the haunt side; boss as the haunt's climax) and the game's own mechanics file M-01–M-50 (adapted from Dead by Daylight, Alien: Isolation, Phasmophobia).

**DO NOT.** Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not let a boss be killed by damage alone unless its Win slot says so.

---

## B2-05 — Host Tools + Lobby (UPDATED)

**GOAL.** Spec the host computer and the whole lobby/onboarding flow — the part of the game that runs before any haunt starts, including the one control that overrides everything (ALL-STOP) — with the fleshed wording proposal from L03.

**SCOPE.**
- Host computer (LOCKED, Phase 0/1 constitution): LAN-only authoritative host; what the host is and what it is NOT; host hardware assumed (DRAFT — confirm).
- Host screen: always-visible elements in every phase (ALL-STOP, roster, consent, room code/QR); lobby view (IN Phase 0); Scan view (IN Phase 1); during-a-round Director/live view (LATER, DRAFT); between-rounds reel + shop view (LATER, DRAFT).
- ALL-STOP (LOCKED availability, PROPOSED wording): top-level transition from every state, <2s, pressable by the host or any phone, no confirm dialog. L03 recommends **Reading B** verbatim as its §1.1: transition + stops outbound broadcasts within 2s. Reading A (transition only) is the alternative. The C0-3 ruling governs: Gate 7 is checked as written in the packet (top-level + stops broadcasts + survives reconnect + no duplicates, timed <2s); the "ended state reachable alone does NOT satisfy it" sentence is raised as a QUESTION for the user to confirm, not used to silently fail a report. What ALL-STOP does in Phase 0/1 vs later. ALL-STOP vs the safety boundary. (The broadcast-stop wording is still an open lock — see blockers.)
- Director override (LATER, DRAFT, Phase 2+ only): the host-vs-Director split; override in the tutorial + fade. L03 defers it for four constitution-grounded reasons; auto-fire-on-silence PROPOSED so the host is a veto not a bottleneck.
- Lobby flow — the whole night, step by step (DRAFT order — the order is the spec): host setup (10 min DRAFT) → host films the house (Scan, IN Phase 1) → phones sign in (IN Phase 0, <30s for 4 phones) → Belief-first character pick → front-camera/mic opt-in → T-01–T-12 tutorial jumpscares (host cue table, T-11 as second ALL-STOP press) → fade S-01–S-10 → genre reveal → haunt → reel → shop → debrief.
- Host drop = ALL-STOP, resume-to-lobby, no internet failover. Single phone drop = round continues, absent-not-dead. Host-accept per player; host sees "Haunt locked" only.
- First-time onboarding script: 60s host welcome, ALL-STOP test-press, T-11 second press.

**INPUTS.** `hidden_files/gap-lane-03-host-tools-lobby-fleshed-20261110.md` (1,271 lines — read it first); `hidden_files/host-tools-lobby-20261110.md` (839 lines); `hidden_files/phase0-phase1-nemotron-overseer-spec.md` (Phase 0/1 packet — NOTE: the packet header is stale, overseer/coder roles changed; do not edit the packet); `hidden_files/player-card-landscape.md`; `hidden_files/ghost-hunter-mom-waller-persona.md`; the ambient + pre-haunt tutorial files (T-01–T-12, S-01–S-10).

**LOCKED RULES THAT CONSTRAIN IT.** Phase 0/1 gates (12 gates, no Phase 2 until live PASS); ALL-STOP <2s from every state; front-camera recording opt-in at lobby (opt-out = blurred/avatar + audio-only); host computer AR-maps the house first, phones sign in after (format lock); room rule (Starting Hall + 3 rooms, one includes the TV — TV is one of the 3 rooms or the Starting Hall); movement-speed ban; no animated hands; safety limits.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A host-tools spec (host role, screen views per phase, ALL-STOP behaviour, Director override split) plus the lobby flow as an ordered step list with timings, and the first-time onboarding script. Done when: every lobby step names its owner (host vs phone), its time, and its exit condition; ALL-STOP is reachable from every state in the spec; nothing in the lobby requires a Phase 2 system.

**DEPENDENCIES.** NONE — reads the existing Phase 0/1 packet.

**BLOCKERS (user to decide — do not resolve).**
- ALL-STOP wording: Reading B recommended (L03); the three L18 disagreements stay open (merge C3): (1) the "ended state" sentence is a question per C0-3, not a gate; (2) whether "within 2s" binds the broadcast-stop or only the phone stop; (3) what the observable broadcast-stop test is (broadcast log with zero post-stop events vs phones-stopped).
- Minimum host PC spec; host accept one-tap-per-player vs auto-accept; host haunt preview (Genre/Archetype/Game vs "Haunt locked", host-only?); which live stats are public to host vs private; any host live-view exception (default NO); ALL-STOP audio; resume-to-lobby only vs resume-where-stopped; Director proposal lead time + auto-fire; veto replacement speed; is a softened player told; can the fade go forward/skip/backward; host-authored free-text Director events vs proposals only; pick order Belief-first vs Profession-first; returning-player fast path (what is stored, where, how long); consent re-asked every night vs carried; Pre-Haunt (5–8 min) and fade (3–5 min) timings; kid-tier fade at all; does the 3s bag channel extend to lobby/between rounds; final Mom onboarding lines + "three-letter" vs "three-word" sentences (L20's three readings — three-word sentences as written; literal three-letter words, which would ban nearly every example line and break Phase 1 trust-building; likely mishearing).

**REFERENCES.** Jackbox (phones sign in after the host sets up; phone-as-controller). The game's own Phase 0/1 packet and persona file.

**DO NOT.** Do not edit the Phase 0/1 packet (stale header — do not touch without the user's go-ahead). Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-06 — TV App + Post-Game (UPDATED)

**GOAL.** Spec the TV web app and the post-game loop — the shared screen the whole party watches between rounds, and what happens when the night ends — with the L-formation anchor map and the fleshed reel/merchant rules from L04.

**SCOPE.**
- TV web app in three jobs: during-round dashboard, between-rounds playback reel, MyR5 alien merchant shelf. Platform DRAFT. App states (DRAFT). Visual style on the TV.
- TV-room anchor map (USER-LOCKED layout): mystery box (left), shop (corner), crafting table (right, L-formation) — the room's AR anchors around the TV (see B2-16 for the layout branch; this branch owns what the TV shows about them).
- Playback reel (between rounds): reel structure (death/scare/reveal/score); layout — side-by-side vertical feeds (LOCKED 2026-11-09); opt-out handling (LOCKED: blurred/avatar + audio-only); reel build (how it gets made). Cut/queue rules: deaths first, 30s PROPOSED sync delay, 100s PROPOSED reel-section cap. Capture windows VERIFIED against the visual file §2: event trigger −3s to +5s, death −5s to +5s, peak volume 8-sec window, scare peak tag-only.
- MyR5 alien merchant shelf (between rounds): the shelf (empty until a phone is over it, items float via QR/ArUco/screen code); anchoring; buying (two-tap confirm, SOLD states, phone-list fallback); what is for sale — the 5 slots (structure LOCKED, prices LOCKED 50/30/40/60/20). The alien merchant's TV-only presence with per-trigger reactions and TV-owned trigger-log lines. The mystery box's final skin is this branch's (B2-14 owns the box spec; B2-06 owns the skin).
- Scream-meter display: on the TV (DRAFT — the source does not spec the TV meter layout) and on the phone (DRAFT).
- Director warnings on the TV: public-only warnings (DRAFT layout).
- Host state machine: LOBBY → DASHBOARD → REEL → SHOP → … → NIGHT END, with an ALL-STOP overlay in every state.
- Recording pipeline: local storage, LAN sync after round, deletion after night. Capture windows verified (see above).
- Post-game loop: DRAFT stat sheet with no per-player ranking; XP awards on the LOCKED C6 scale (the previous Part 2's XP-scale blocker is RESOLVED by §R); unlocks at night end only; persistence table; night-end flow + mandatory-at-max-tier debrief. XP counted once at Debrief per the user lock.

**INPUTS.** `hidden_files/gap-lane-04-tv-app-postgame-fleshed-20261110.md` (read it first); `hidden_files/tv-app-postgame-20261110.md` (358 lines); `hidden_files/visual-style-recording-tv-vending.md` (capture windows §2, reel §2, shelf §4, scream meter §9); `hidden_files/ghost-hunter-mom-waller-persona.md`; `hidden_files/host-tools-lobby-20261110.md` (B2-05 — host state machine); `hidden_files/mystery-box-20261110.md`; `hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md` (box spec, pool 75).

**LOCKED RULES THAT CONSTRAIN IT.** TV central screen (playback reel + merchant shelf); TV-room L-formation (USER-LOCKED layout); front-camera recording opt-in (opt-out blurred/audio only); shop currency persists ONLY within the party night; shop 5-slot structure + LOCKED prices; rotation each round; Hacker 1%/s cap 30%; ALL-STOP overlay in every state; recording pipeline rules (local storage, LAN sync, deletion after night); safety limits (no secret recording, no live GPS); visual framing (for phone-side elements); XP awarded at Debrief.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A TV-app spec (three jobs, app states, reel structure, shelf + buying flow, scream-meter layouts, Director warnings, host state machine) plus the post-game loop (stat sheet, XP awards, unlocks, persistence, night-end flow). Done when: every TV state names what it shows and what input it accepts; the reel can be built from the recording pipeline alone; the shop works with and without AR (phone-list fallback); every XP figure traces to the locked C6 scale.

**DEPENDENCIES.** B2-05 (host state machine), B2-03 (XP awards for the post-game loop — RESOLVED by §R).

**BLOCKERS (user to decide — do not resolve).**
- XP timing (merge C20): TV app's round-end award vs the Debrief lock (XP counted once at Debrief). Death reel "8 sec each" vs the 10s death capture window (which 8 seconds?).
- Box/table mid-round access (merge C1 — the table-access decision; the box follows shop access in both lanes).
- XP level-up thresholds (deliberately unset here); who can clear ALL-STOP and is the TV a valid ALL-STOP source; does the bag fully empty between nights and do stats reset per round or per night; traitor stats revealed at night end; locked history never naming an unrevealed traitor; exact coin balances public on TV or private; opt-out face replacement (avatar vs blur, player- vs host-picked) and whether audio opt-in is separate; when shop prices get re-checked under the tier system; one unit per shop slot (first buyer takes it) vs one per player; blessing-water vs healing-item duplication (same decision as B2-01).

**REFERENCES.** Content Warning (record deaths + event triggers, playback between rounds like a reel). The game's own visual/TV file.

**DO NOT.** Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not record or show any player who opted out (blurred/avatar + audio-only only).

---

## B2-08 — Space Axis Links (UPDATED)

**GOAL.** Wire the Ancient Astronaut Bridge: link the 50 space items to the Alien haunts, the myth haunts, and the regular haunts, so the five space-adjacent beliefs have a defined job in every kind of haunt — using the locked "same mechanic, different skin" pipeline. All 50 entries are now verified item-by-item (L06).

**SCOPE.**
- How the bridge works (rules restated once): Anunnaki is the bridge itself — the same sky god is a god in Fantasy haunts, an elder god in Lovecraft, a god-in-the-machine in Robots, and an alien in Alien haunts. The gods were aliens; the aliens were gods.
- The Alien haunts these items bridge into: H3-1 The Hive Wakes, H3-2, H3-3 Sky God.
- 50 space items linked, each with Alien haunts, myth haunts, and regular haunts, labelled HS (haunt-specific) / GM (genre-match) / E-INF (infill) / PROPOSAL: Anunnaki pantheon 5 (E49–E51 + Enlil Wind Token + Ishtar Star — the last two have no E-number/effect in the files, marked PROPOSAL); Scientology 9 (D141–D150 + Clear Bell PROPOSED); Conspiracy 11 (D151–D160 + Truth Megaphone PROPOSED + Men in Black mechanic as PROPOSAL); Flat Earther 10 (D101–D110 — D110 unverified, no link claimed); Astrology 11 (D121–D130 + Zodiac Chime PROPOSED; "star chart" = D127 Star Map + D122 Birth Chart, no separate item); plus the bonus Atheism space trio D131/D138/D140. Count reconciliation (L06): 49 items + the Men in Black mechanic as the 50th entry — the 49-vs-50 count is closed.
- Cross-belief table (§8): same mechanic, different skin — one mechanic across the five space beliefs.
- Strongest Alien counters: D151, D158, D105, D106, D140, D147, D141, D142, D155, D159, D122, D160, E49. H3-3 has zero haunt-specific D-items (the D144 proposal would partly cure it).
- 180% trigger: recommended as haunt-specific or Alien-genre-plus-signature-move only; GM-only links stay 150% (with a flagged D147 mind-block amendment).
- PROPOSAL (do NOT decide — user to lock): un-drop D144 Bridge Chart + D148 Thetan Token as Alien counters, with full reasoning + costs (192→194 active items, D144 archetype + Taken-identity ruling, D148 downed-whisper rulings). The proposal dies if the user says no. **Corrected count:** the links file's dropped count is 6 others besides D144/D148, not 7 (decisions §A9: 8 dropped total). **Stale line corrected:** the links file's "combo is item × context, NOT item-item" line is stale against the locked item+item crafting spec — do not carry it forward.

**INPUTS.** `hidden_files/gap-lane-06-space-axis-fleshed-20261110.md` (492 lines — read it first); `hidden_files/space-axis-links-20261110.md` (225 lines); `hidden_files/item-haunt-mapping-20261110.md` (34 haunts, 1,512 rows — now 1,523 with D294, see B2-15); `hidden_files/mythology-anchored-haunts-20261109.md`; `hidden_files/class-system-beliefs-professions-haunt-math.md` (Anunnaki pantheon items E49–E51, Enlil, Ishtar); `hidden_files/common-items-catalogue-20261109.md`.

**LOCKED RULES THAT CONSTRAIN IT.** Mythology anchoring (haunts anchored in religion/ancient myth, never pure fictional horror; living faiths are player identity/counters, NOT monsters; ancient pantheons/folklore CAN be monsters); adaptation rule (take the mechanic, rename it, rewire it to the anchor graph/noise/phone+Director+TV, never copy art/text/exact ability names); same-mechanic-different-skin pipeline; V2 math; tiers and uses; combo multipliers Reading A (same-sect 200%, other-sect 170%, myth/crime 150%); satire rule (living faiths are never punished for their real belief).

**DELIVERABLE + ACCEPTANCE CRITERIA.** A link table: per space item, the Alien haunts it counters, the myth haunts it counters, and the regular haunts it works in — with the HS/GM/E-INF/PROPOSAL label on every row. Done when: all 50 items have all three haunt columns filled (or an explicit "no link claimed" with the reason); the un-drop proposal is stated as a proposal with its costs, not as a decision; the 49+1 count reconciliation is carried.

**DEPENDENCIES.** NONE.

**BLOCKERS (user to decide — do not resolve).**
- 180% trigger reading: DRAFT reading is 180% only when the item is haunt-specific or answers the Alien genre's signature move; genre-match-only stays 150%. Needs confirmation.
- Xenu as a monster vs the living-faith respect rule — living faiths are counters, not monsters, so this needs the user's call. L06 presents the case both ways with a clean three-decision frame (rated-v2 R3 TV-shadow monster vs the respect rule). NOT decided.
- The D144/D148 un-drop decision (both/one/neither). If it locks, the Scientology renames "Audit Freeze" and "Recommend Bargain" re-open (merge C19) — decide the un-drop before locking the renames.
- Enlil/Ishtar E-numbers + effects; Men in Black form (monster / Director event / cut); H2-B/C and H10-2/3 not re-verified in this lane — re-check before coding; D110 row unread; whether myth/curse/fire/mind mechanics work on machines (H10-1 says fire doesn't work on metal); Ea Jar vs the Holy Water fire-out rule; Truth Megaphone vs the hive ("does not work on the swarm"); Dome Keeper L3 vs D105 stacking; D124's undefined power shift; D130's missing Director-side rule; sound-instrument monster scope (all say "demon" in the sound boxes); Ice-Wall Warden (build / skin / cut); H3-3 having zero HAUNT-SPECIFIC D-items.

**REFERENCES.** Sumerian/Babylonian Anunnaki myth (the sky gods); Scientology doctrine as named in the files (Xenu, thetans, the Bridge); UFO/conspiracy lore (Men in Black, chemtrails); flat-earth firmament cosmology (the dome); astrology (planets as gods — Mars, Venus). All as the game's own belief/myth material, not as external sources.

**DO NOT.** Do not decide the un-drop. Do not make a living faith a monster. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not invent E-numbers or effects for Enlil/Ishtar.

---

## B2-09 — Haunt Recipe Run — Minotaur (UPDATED)

**GOAL.** Prove the haunt recipe works by running it once, end to end, on the Minotaur labyrinth — and produce one full, playable new haunt ("The Tribute Is Due") plus a note on every step that was unclear. The recipe is now fully fleshed (L07).

**SCOPE.**
- Recipe-step traceability: every section tagged with the recipe step it came from. **Recipe step count: 7-step recommended canonical over 6-step** (newer file; the added house-scan/room-fit steps do load-bearing work) — user to lock.
- Identity: Genre Monster/Leviathan (V2 index 7) + Archetype A8 Race/Treasure + Game Scavenger Hunt + No Traitor. Monster: the Minotaur. Distinct from existing H0-1 "The Labyrinth Has Teeth" (same monster + same charge weakness, different game and win).
- Worked V2 math example (G=755 → Genre 7 / A8 / Scavenger Hunt; P4/P5 values flagged illustrative DRAFT).
- Mechanics (one per source family — never 3 from the same source game, never a licensed name/likeness): M-02 Sigil Circuits (Dead by Daylight Generators) → "Tribute Circuit" (vibration-ping tribute circuit, Leviathan low hearing); M-23 Hunter Memory (Alien: Isolation learning AI) → "Labyrinth Memory" (thread-route memory, sourced 2-nodes/15s search budget kept as written); M-40 Door Draft (Blue Prince door draft, 3 choose 1) → "Tribute Doors" (Prep door draft, Steps-only cost PROPOSED).
- Reskin (Dracula rule): same mechanics, different skin.
- Compatibility checks; mashup line.
- Full haunt text: story (one sentence, old source); win/lose; weakness (must be learned in R1 by DOING, or the haunt is NOT ready). Win: deliver 10 tribute offerings to the Minotaur's door anchor, each with a witness (Director witnesses solo), plus lay Ariadne's Thread at the exit door. Felling him only buys a 10s delivery window.
- Three rounds (USER-LOCKED structure): Prep phase, R1 LEARN (solo-survivable, 2 deliveries), R2 WAVES/PRESSURE (teamwork, 5–7 deliveries under waves with one Minotaur charge pass per wave), R3 BOSS/TEAMWORK (the remaining 1–3 deliveries inside fell windows).
- 10 tribute offerings as AR overlays on scanned real objects (2 of 10 false, per mythology T10's "wrong delivery wakes the monster"), each delivered with a 3s hold-tap plus a same-node witness. Ariadne's Thread laid node-to-node from the tribute door to a PROPOSED Starting Hall exit door.
- Items that counter this haunt (cited by D/E-number): D11, D61, D01/D02/D23, D04, D15, D13, D31, D32, D190, D50, D76, D94, D107, D116, D177, D196, E07. (Note: D107 here is the Airline Route Chart, Flat Earther — verified, NOT the Pentagram D107 error; the canonical Pentagram is D117.)
- Multi-use formula on the signature items (2026-11-10 layer): D11 Ganesh Statue and the rest.
- TV room used between rounds only for shop (LOCKED prices) and the 40-coin mystery box (PROPOSED); crafting table usable in any phase per LOCKED C23 with the 19s channel as throttle; tribute door PROPOSED NOT in the TV room.

**INPUTS.** `hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md` (read it first); `hidden_files/haunt-recipe-minotaur-20261110.md` (514 lines); the mechanics-to-haunt-types file (M-01–M-50, 6-step recipe); `hidden_files/build/h0-slasher` (H0-1 "The Labyrinth Has Teeth" — the haunt this one must differ from); `hidden_files/mythology-anchored-haunts-20261109.md`; `hidden_files/item-haunt-mapping-20261110.md`.

**LOCKED RULES THAT CONSTRAIN IT.** Mythology anchoring (Minotaur and labyrinth over a goblin in a gold mine — the monster must connect to stories of old); adaptation rule (take the mechanic, rename, rewire, never copy art/text/exact ability names); V2 math; 3-round structure; tiers and uses; ×10 rule; multi-use formula; combo multipliers Reading A; satire rule; user's names verbatim; boss damage 20, boss HP 200/solo 100, stun 50 in 5s = 2s (all LOCKED).

**DELIVERABLE + ACCEPTANCE CRITERIA.** One full haunt in the standard haunt-file shape (identity, math, mechanics, reskin, compatibility, full text, three rounds, counters, multi-use notes) with every section tagged to its recipe step. Done when: the haunt is playable from the file alone; no mechanic comes from the same source game twice; no licensed name or likeness is copied; the win differs from H0-1's win.

**DEPENDENCIES.** NONE.

**BLOCKERS (user to decide — do not resolve).**
- Recipe step count: the mechanics file says 6 steps, the pipeline file says 7. L07 recommends 7. Which is canonical?
- **Fell window 10s vs the locked 2s stun / 1s boss CC cap (merge C10):** L07 proposes a deliberate 10s fell window (a 2s stun cannot cover a 3s delivery channel). L02 caps all movement-locking CC at 1s on bosses. The fell is a knockdown/delivery window, not a stun — but on a boss it reads as a 10s CC. Is the fell a distinct state (10s window) or a stun (capped at 1s)?
- Delivery pay PROPOSED at 10 coins not 20 (20 × 10 deliveries breaks the LOCKED 260/haunt anchor); tribute count 10 vs myth's 14.
- The 10 tribute offerings vs the myth's 7+7=14; are the offerings AR overlays on scanned real objects, pure-AR, or D-numbered items?
- Two Minotaur haunts sharing one weakness — acceptable, or does this one need a distinct weakness?
- Solo identity (solo reaches Genre 7 but rarely A8/Scavenger Hunt with it); false offerings planted by the Director — in or out?; should felling him 3 times also win, or stay delivery-only?; E08 Athena Owl as a counter — its effect wasn't verified; does a frayed thread reset Labyrinth Memory?; does the universal throw cover a non-weapon like thread?; is the 3s delivery hold-tap shortened by use-speed or exempt like bag-open/revive?; R2 charge passes — one per wave, can R2 stuns accumulate toward a fell?; is the drafted no-charge (pacifist) win wanted?
- Does the recipe require reading the Betrayal catalogue text, or is citing the mechanics/pipeline files enough?; which room is the centre (tribute-door) room — drafted in Prep, most anchors, or Director's pick; can the TV room be the centre room?; ×10 scope (durations? noise metres?); §3E conflicts (D13, D94, E07, D196's non-×10 15 damage).

**REFERENCES.** Betrayal at House on the Hill (the haunt catalogue the recipe mines); Dead by Daylight (Generators → Tribute Circuit); Alien: Isolation (learning AI → Labyrinth Memory); Blue Prince (door draft → Tribute Doors); Greek myth (Minotaur, labyrinth, Ariadne's Thread, tribute).

**DO NOT.** Do not copy a licensed name or likeness. Do not take 3 mechanics from the same source game. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-10 — Altars + Intensity Stems (UPDATED)

**GOAL.** Spec the three mechanisms the user named — Blood Altar, Altar of Sacrifice, Intensity Stems — which the audit proved were never specced at all (6 lines of name-preservation in the whole tree, zero mechanics). All three are now fleshed with numbers (L08).

**SCOPE.**
- Audit (already done in the lane file — do not redo it, carry it forward): Blood Altar 2 hits, Altar of Sacrifice 2 hits, Intensity Stems 2 hits — all name-preservation only. Variant sweeps tabulated (bare "altar" 90 lines, "sacrifice" 24, "intensity" 24, whole-word "stem(s)" 7 — none a mechanic). Near-neighbours that are NOT these mechanisms listed (D163 Baal Altar Token, D118 Altar Chalice, D161 Baal Idol, Moloch, Tecpatl, T10 thread, seance Stage intensity, tier intensity, Director intensity 0–1 param, 12 ambient lanes).
- Blood Altar (fleshed): pay-for-power fixture. Cost 10 Sanity (recommended; Health/item kept as labeled alternatives), via a 10s ritual-class hold (real fist, weapon in view); effect +10 damage × next 3 hits added AFTER the tier × affinity product (worked examples: L1 30/hit, L3 40/hit, matched L3 46/hit); 3 charges per haunt (shared); loud (10m noise — monster Investigates the node) plus one stem +1, Director's choice. Placement, trigger + gesture, Director use.
- Altar of Sacrifice (fleshed): pay-to-stop fixture. T10 thread body; door anchor; standing tribute (door opens 1 phase/30s) plus Director demands (max 1/round, R2–R3 only, never breather); cost 1 item (spent items count, gone for the night) or 30 coins (0.375 of the locked 80/round anchor); cupped-hand 3s use/activate offering after the locked 3s bag-open; witness rule (room player or TV; TV as solo witness); wrong tribute refused unconsumed with the monster hunting the sacrificer first for 10s; silent (0m noise). Placement, trigger (the demand), Director use.
- Intensity Stems (fleshed): the Director's scare mix as 12 named faders, 1:1 with the 12 ambient lanes; level 0–10 in single steps; R1→R3 ramp (R1 2–4 / R2 4–7 / R3 6–10, breather drop to 1–2); tier caps Kid 3 / Standard 7 / Max 10 (DRAFT); presentation + event-frequency only — PROPOSED bands: 1/2/3 lane-events per round per stem at levels 1–3/4–7/8–10 — NEVER damage, Health, move speed, or V2 math. S12 keeps its locked safe→attracting flip, announced on TV.
- Interactions: altars/stems never feed G (post-reveal-only placement for both altars); the multi-use formula applies to offered items; DRAFT C3-style event schema. The audit file's own muddled empowerment arithmetic (its two worked examples contradict each other) is flagged in L08 OQ-A21 — the after-tier stacking order is proposed here.

**INPUTS.** `hidden_files/gap-lane-08-altars-stems-fleshed-20261110.md` (972 lines — read it first); `hidden_files/altars-intensity-stems-20261110.md` (826 lines — audit §1 + DRAFT spec §4–§6); `hidden_files/ambient-horror-always-on-20261108.md` (12 ambient lanes — the stems are 1:1 with these); `hidden_files/multi-use-items-combos-20261110.md` (offered items follow the multi-use formula); `hidden_files/haunts-combat-stats-rules-20261109.md` (timed interactions).

**LOCKED RULES THAT CONSTRAIN IT.** User's names verbatim (Blood Altar, Altar of Sacrifice, Intensity Stems — no renames); ×10 rule (10s hold, +10 damage, 10m noise, 30 coins); V2 math (altars/stems never feed G); movement-speed ban (stems never touch move speed); tiers and uses; multi-use formula; combo multipliers Reading A; build scary first, package down.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A spec for all three mechanisms (what it is, placement, trigger + gesture, cost, effect, Director use, event schema) plus the audit carried forward. Done when: each mechanism can be placed, triggered, paid for, and resolved from the spec alone; no stem changes damage, Health, move speed, or V2 math; the audit's "0 of 3 specced" is closed by this branch.

**DEPENDENCIES.** NONE.

**BLOCKERS (user to decide — do not resolve).**
- **Altars in the TV room (merge C9):** the audit drafted "TV room allowed"; L08 proposes NOT in the TV room by default because the L-formation was user-locked after the audit. User call, or accept L08's reasoning (placement post-reveal-only so nothing feeds G).
- One altar or two (pay-for-power vs pay-to-stop)?; Prep vs post-reveal only (drives the V2-math interaction); blood price (Sanity / Health / item)?; empowerment shape (+10×3 hits vs +1 tier)?; stem count (12 vs fewer)?; whether stems may touch monster aggression or stay presentation-only?; whether altars exist at all in the kid/family tier?; charges, placement/TV-room, tribute specifics (witness, wrong tribute, hidden slot, coins 30), interrupted channel, stem deltas, card record, demand frequency, loud/silent noise split; the audit file's empowerment arithmetic (OQ-A21 — after-tier stacking order proposed here).

**REFERENCES.** The game's own ambient lanes (12 lanes — the stems mirror them) and the T10 thread (Altar of Sacrifice body). No external reference game.

**DO NOT.** Do not rename the mechanisms. Do not let a stem change damage, Health, move speed, or V2 math. Do not edit the masters. Do not lock numbers. Do not invent physical items. Do not invent URLs.

---

## B2-11 — Multi-Use Follow-Ups (UPDATED)

**GOAL.** Finish the material-tagging job for all 435 items, and turn the chest system from the multi-use spec into a buildable placement + loot spec — with the follow-up questions from the multi-use file now answered (L09).

**SCOPE.**
- Full material-tag assignment: 435 rows, 435 unique IDs, 0 duplicates (grep-verified). 301 tagged / 134 untagged. Three tags added (each ≥3 items): PAPER (41), WAX (7), METAL (73). Per-tag counts (DRAFT assignment): SILVER 2, GOLD 5, WOOD 33, IRON/STEEL 49, GLASS 34, CLOTH 47, BONE 3, STONE 16, OBSIDIAN 3, CRYSTAL 3, SALT 2, WATER 7, HERB 13, MEDICINE 5, BLESSED 5, PAPER 41, WAX 7, METAL 73.
- Untagged 134, with reasons: 58 tokens/statues/amulets with no stated material; 18 abstract (blessing, prayer, song, action, sound, digital effect — no physical object); 18 food/drink (no FOOD tag in the taxonomy); 17 animal parts (feather, horn, scale, tail, hair, pearl, seed/pit — no tag fits); 14 electronic/plastic devices; 4 leather-gap items (D193, D253, E09, COM-77); 5 ambiguous. 8 DROPPED items tagged for completeness and marked †.
- **Of the 134 untagged, only 1 gains a tag (L09):** D229 Avocado Pit → HERB (seed = plant matter, D277 precedent). 133 stay untagged with reasons. D61 Mezuzah corrected (scroll is parchment, not paper). PAPER/WAX/METAL recommended for lock; FOOD recommended against; LEATHER conditional on material confirmation; D275 Gleipnir re-filed CLOTH per the myth.
- **HOLD-OUT rename recommended for lock:** the combat file's Hold (hold down on the screen) vs this system's HOLD (item held out). The combat file's 19 "Hold" occurrences stay untouched; three lanes already use HOLD-OUT, so locking ratifies existing practice; exact edit list given per file in L09.
- **"One-time clothes":** both readings spelled out; recommendation is (b) holds ONE item, garment not consumed, hidden-slot class PROPOSED as any worn item (rings/gloves count; D22 Prayer Rug proves the CLOTH tag alone can't be the gate).
- **Kirpan D32 ruled YES as dagger-class:** passes the "held like a knife" test — fist grip, 04M; Sikh has no other key-class item; respect check passes since it's already the Sikh shop weapon.
- **Thrown items retrievable** at the landing node via the LOCKED 3s pickup, with glass-shatter and dispersing-powder exceptions, no use cost; spent-item loop shown self-limiting (2s stun < 3s pickup); primary-throw items (D229, D37, D294) use their primary effect, not the generic stun.
- **Medicine combos defined** around a shared field-medicine rule (spend uses during the LOCKED 3s revive Hold): painkillers as preventive dose (COM-76 "ignore the next affliction" pattern), bandage as revive boost (wake at 70 Health), first aid kit as instant kit-revive (wake at 30), moon medicine as revive-administered (wake at 50 Health + 10 Sanity) — the last flagged as a costed exception to the LOCKED "revive = 0 Sanity" line (L09 NQ-24).
- Chest placement (DRAFT, ×10 rule): 10 chests per haunt (R1, persist, 0 in the Starting Hall, 4/3/3 by distance, no chest at a vent anchor); 20 chests for A8 Race/Treasure or Free-for-All (7/7/6), cap 20; per-genre table. Keys (DRAFT): per 10-chest haunt — 5 dagger-keyed, 4 medallion-keyed, 1 sigil-locked. Chest loot table (DRAFT, ×10, existing items only): roll 1–100 per chest opened — 10% trap, 30% coins (10/20/30), 20% common item, 20% belief/pantheon item, 10% weapon, 10% clue. Rare chest 1-in-10 (no trap/clue, 50% weapon/belief, 30% 50 coins, 20% common). Chests fleshed build-ready in L09: TV anchors reserved, one chest per anchor with overflow, a key-guarantee rule, roll-at-open procedure, trap effects grounded in existing mechanics.
- Carried as unresolvable here: multi-use OQ-01–OQ-15 and OQ-18 (bat vs armor, water strength, dagger-pick cost/breakage, interrupted pick, Kirpan dagger-class — NOW RESOLVED YES, see above — key consumed vs kept, "one-time clothes" — NOW RECOMMENDED (b) — medicine combos — NOW DEFINED — item-item combining — NOW LOCKED as crafting — Hold terminology collision — NOW HOLD-OUT recommended — thrown item lost vs retrievable — NOW RETRIEVABLE — sigil failure, pawn details, shank uses, hidden slot vs Karen).

**INPUTS.** `hidden_files/gap-lane-09-multi-use-followups-fleshed-20261110.md` (433 lines — read it first); `hidden_files/multi-use-followups-20261110.md` (710 lines); `hidden_files/multi-use-items-combos-20261110.md` (the formula + OQ-01–OQ-18); `hidden_files/item-buff-table-full-200-20261109.md`; `hidden_files/common-items-catalogue-20261109.md`; `hidden_files/new-beliefs-master-20261109.md`; `hidden_files/thin-genre-new-items-20261110.md` (D261–D286, DRAFT).

**LOCKED RULES THAT CONSTRAIN IT.** Multi-use formula (primary + contextual + state change + throw 2s + pawn + hidden slot); chests + dagger/medallion unique keys (USER-LOCKED); locksmith opens chests/doors faster (USER-LOCKED); ×10 rule; V2 math; tiers and uses; combo multipliers Reading A; pawn formula LOCKED; no animated hands; visual framing; revive = 3s Hold, 50 Health, 0 Sanity (LOCKED — the moon-medicine exception is flagged, not locked).

**DELIVERABLE + ACCEPTANCE CRITERIA.** The 435-row tag table (one row per item, tag or explicit untagged reason) plus the chest placement table (per genre) and the loot table (roll bands + rare chest). Done when: every item ID appears exactly once in the tag table; every chest in a haunt has a key type assigned; the loot table uses only existing items; the HOLD-OUT rename, Kirpan ruling, "one-time clothes" reading (b), thrown-retrievable rule, and medicine combos are carried with their L09 recommendations marked PROPOSED.

**DEPENDENCIES.** B2-01 for final coin amounts in the loot table (can start in parallel; lock coin values after B2-01 lands).

**BLOCKERS (user to decide — do not resolve).**
- **Chest coins additive on the locked 260/haunt anchor (merge C11):** expected +69 coins/haunt (10-chest) / +138 (20-chest), roughly +27% if every chest is opened. The anchor was locked before chests existed — either the anchor absorbs chest coins or chests are a bonus on top. For the numbers lane (B2-01) to confirm.
- Approve PAPER/WAX/METAL tags?; default material for the 58 unstated tokens/statues or leave untagged?; add a FOOD tag (19 items) or accept food untagged?; confirm the electronics split (phones METAL+GLASS vs all-electronics-untagged)?; Chalk = STONE?; Gleipnir IRON/STEEL vs myth's silken ribbon (CLOTH)?; lock the 10/20 chest counts, the chest-key guarantee (can a haunt roll all-unusable keys?), the 1-in-10 sigil-locked and rare-chest rates, the 10% trap band, whether chest clues count as proof pieces?
- Moon-medicine revive sanity exception (NQ-24 — revive = 0 Sanity LOCKED); pawn values for items with no shop price (NQ-29); the chest L3-weapon exclusion (NQ-27); "one phase has no defined duration" (NQ-32 — merge C15); plus the multi-use open questions carried over (see SCOPE above).

**REFERENCES.** The game's own item masters and the multi-use spec (2026-11-10). No external reference game.

**DO NOT.** Do not invent new items. Do not invent new effects for tagged items (tags only, no effect changes). Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-12 — Weapon-Gap Items (UPDATED)

**GOAL.** Fill the weapon gaps the rework left — and fold the new items (D289–D294) plus the thin-genre draft (D261–D286) into the masters, in the L10 6-step order. Do NOT fold — propose the fold (this branch writes the fold plan; B2-15 performs the buff-table/weapons-master fold).

**SCOPE.** Current state (L10, verified):
- **D287 Offering Plate + D288 Green Jell-O Mold SUPERSEDED** (kept as history, never reused). The previous Part 2's Jell-O-vs-Pamphlet blocker (register item 9) is RESOLVED by the user lock: Communion Wafers D290 (Mega Church projectile) + Golden Tablets D291 (Mormon projectile — "really not gold and they're hollow") replace them.
- **D289 Maccabee Hammer STANDS** as a complete draft spec (Jewish melee, 07M) but appears nowhere in the masters.
- **D290/D291 exist only as damage-only stubs** in the crafting spec (§5.1/§5.2).
- **D292 Pocket Fentanyl + D293 Used Needle** are specced in the new-beliefs master (Belief 22 weapons, USER-LOCKED) but missing from both the weapons master and the buff table.
- **D294 Spicy Pocket Sand is folded** (weapons-master 04P row, buff-table row, class-file Belief 4 item 11).
- **Thin-genre draft D261–D286 (Robots/Vampire/Fantasy/Leviathan to 10 each) — verified:** all 26 pass the C-14 level-rule tier check (6 L3 / 9 L2 / 11 L1) and the ×10 rule; genre counts verify (1→10, 2→10, 5→10, 6→10); material tags already assigned in the multi-use follow-ups; the draft's E-lane suggestion is stale (E31–E66 already taken, so any move would be E67+; PROPOSED: keep D-numbers).
- Goat Bell D281 vs Goat Horn D116 are opposite tactics (Bell sends the troll *away*, Horn pulls the monster *onto* the blower), so both stay. D290's name nearly collides with D10 Communion Wafer Token (Catholic sanctuary light vs Mega Church projectile).
- Fold plan is a 6-step ordered sequence (locks → buff table → weapons master → class/new-beliefs → catalogue/multi-use → mapping via generator → shop/box/TV), gated on x/z values unset for all of D261–D294.

**INPUTS.** `hidden_files/gap-lane-10-weapon-gap-items-fleshed-20261110.md` (410 lines — read it first); `hidden_files/weapon-gap-items-20261110.md` (118 lines); `hidden_files/thin-genre-new-items-20261110.md` (D261–D286, DRAFT); `hidden_files/gap-lane-14-buff-table-additions-20261110.md` (the rows to fold — see B2-15); `hidden_files/weapons-master-20261109.md`; `hidden_files/item-buff-table-full-200-20261109.md`; `hidden_files/class-system-beliefs-professions-haunt-math.md`; `hidden_files/item-combining-crafting-20261110.md` (§5.1/§5.2 D290/D291 stubs).

**LOCKED RULES THAT CONSTRAIN IT.** ×10 rule; learning-curve rule; tiers follow weapon level (L3 Belief 150%/180% match); uses 3 +1/level; uses ≠ durability (weapons-master durability 10/20/30); existing gestures only; satire rule; sacred texts are never weapons; user's names verbatim; no physical items; D287/D288 never reused.

**DELIVERABLE + ACCEPTANCE CRITERIA.** Item specs in the standard item shape for D289–D294 (name, D-number, belief, role, damage, uses, tier, gesture, secondary, learning-curve one-liner, multi-use block) plus the 6-step fold plan. Done when: all six items fill their named gaps with no D-number collision and no dropped item revived; the thin-genre draft's tiers, counts, and x/z gaps are tabulated; the fold plan names the order and the gate (x/z values unset for D261–D294).

**DEPENDENCIES.** NONE.

**BLOCKERS (user to decide — do not resolve).**
- **D292/D294 DoT tier-scaling / pile-on (merge C16):** match total 48 vs 72 per target — above solo boss HP 100 if scaled and piled. Five gates in L10: DoT tier-scaling, pile-on, Hephaestus repair-vs-damage, the monster-named rule rewording for D261/D263/D275/D284, the E-lane keep-D-numbers call, and the affinity ladder on 1-/2-use items.
- Durability (10/20/30) vs locked uses (3+1/level) — which governs these items when folded in? (Resolved in principle by uses ≠ durability — the fold must carry both columns.)
- D291's unstated material/size/"hollow" mechanic; the D292/D294 durability-column convention; D285's shared Catholic/Jewish 180% match; D266's provisional H10-2 home; the pre-existing D116 sanity-15 non-×10 value to verify — not silently fix — when reconciling D281.
- D290 vs D10 name near-collision (Communion Wafers vs Communion Wafer Token); two hammers (Hephaestus D262 + Maccabee D289) — fine?; hidden-slot exemption for oversized weapons?; add a FOOD material tag for D288 (superseded — moot) or leave it untagged?; tier × affinity order; do these take the belief weapon slot / rotating weapon spot?; haunt-math x/z values for D261–D294 unset — who assigns, and when?

**REFERENCES.** The three beliefs' own traditions as the items name them: Mega Church communion wafers, Mormon golden tablets, the Maccabees' hammer, Belief 22's street items, the Sikh pocket sand. No external reference game.

**DO NOT.** Do not revive a dropped item. Do not fold these into the masters (they are proposals for the user to lock — B2-15 performs the fold under its fold plan). Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-13 — Animation Authoring (UPDATED)

**GOAL.** Author the first-person animation content — the signature flourishes and anchor poses that make every held item feel examined, not just rendered — within the locked framing rules and the no-animated-hands rule. The 479-pose follow-up is now mostly done (L11).

**SCOPE.**
- Binding rules (the lane file's rules, carried forward): item-only motion, no animated hands, no attack motion in flourishes; flourishes are ambient inspections.
- Selection rule (DRAFT): 37 active belief weapons + 23 highest-priority non-weapon canonicals = top 60.
- Anchor-pose template: 10 fields + 8 framing codes encoding the locked 25%/50% rules — F-GENERAL, F-BOTTLE, F-BLADE, F-MAG, F-SMALL, F-WORN, F-FLAT, F-HEAVY. Worked example: D01 Crucifix, in full template form (the pattern the 60 poses follow).
- Signature flourish table — top 60 (F-01–F-60): all ambient inspections (rotate/tilt left and right, held sideways a little, examined up close, first-person; item-only motion, no animated hands, no attack motion).
- First 60 anchor poses (same F-numbers, each carrying every template field).
- **452 poses authored (L11):** 449 inventory items + the Block Glock and Skateboard (PROPOSED, no D-number) + 1 break-state row (COM-33b bat shank). Breakdown: 40 COM weapons (incl. the shank state), 13 new-belief weapons/headliners, 36 pantheon E31–E66, 45 COM useful items, 132 remaining D-items, 56 new-belief D201–D260, 130 sarcastic S-items (parameter + anchor + joke flourish only, per research §5.5). Every row uses the parent file's 10-field template and one of the 8 framing codes; all flourishes are ambient inspections with item-only motion, no animated hands. Batch E states no damage/duration numbers at all (effects live in the buff table) to avoid inventing values.
- **Remaining: 26 poses** (E01–E30 unmapped) and 8 dropped D-items recorded as NO POSE. The parent file's "479 remaining" arithmetic didn't close; the audited count is 452 authored + 26 remaining + 8 no-pose.
- All 26 gesture families G01–G26 are mapped, with the seven locked gestures called out explicitly (katana overhead strike, gun vertical fist, bow pull-down, spear push/pull/shake Reading A, punch fist-forward, shield RIGHT PALM UP, crucifix/candle vertical fist grip).
- **Animation re-base conflicts VERIFIED RESOLVED by the §3E lock (L11, with file/line citations):** D13 Arrow of Rama return **10s** (`weapon-conflicts-resolved-20261110.md` L32); D164 Storm Lightning **30 dmg / 6s stun + silences noise sense** (L132; the 6s is E07's value inherited via the reskin claim); D176 Patriot Eagle **10 dmg / stun 10s + rally** (L146). Parent-file OQ-A13/A16/A17 are closed; the parent file's F-04/F-31/F-33 rows are corrected to the locked values in L11 §1 as a record. The previous Part 2's re-base blocker (register item 12) is RESOLVED.

**INPUTS.** `hidden_files/gap-lane-11-animation-authoring-fleshed-20261110.md` (632 lines — read it first); `hidden_files/animation-authoring-20261110.md` (248 lines); `hidden_files/first-person-animations-research-20261110.md` (26 gesture families G01–G26, ~32 base clips, uniqueness system, open locks §8); `hidden_files/multi-use-items-combos-20261110.md` (framing rules); `hidden_files/weapon-conflicts-resolved-20261110.md` (§3E lock).

**LOCKED RULES THAT CONSTRAIN IT.** No animated/CG hands (USER-LOCKED) — flourishes and poses are ITEM-ONLY motion; the real hand holds, the item moves. Visual framing (USER-LOCKED): bottom 25% cut, item max 50% of screen height, bottle 75% visible, sword no handle, magnifying glass no bottom 50% of handle. Flourish direction (USER-LOCKED): ambient inspections — rotate the item left and right, hold it sideways a little, like looking at it. Different interaction types for water bottles vs weapons. Movement-speed ban. ×10 rule. §3E lock values (D13 10s, D164 30 dmg/6s stun + silence, D176 10 dmg/stun 10s + rally).

**DELIVERABLE + ACCEPTANCE CRITERIA.** The 60-item flourish table (one flourish per item, all ambient inspections) + the 60 anchor poses in the 10-field template + the worked D01 example as the pattern + the 452 authored poses in the same template. Done when: every flourish is an ambient inspection (no attack motion, no animated hand); every pose carries all 10 template fields and one framing code; the 26 remaining poses are listed as follow-up with their reason (E01–E30 ID mapping lives in class-file Part 1B).

**DEPENDENCIES.** NONE.

**BLOCKERS (user to decide — do not resolve).**
- Flourish duration: research §4.5 says 0.3–1.0s but an inspection needs ~2s — DRAFT 2s proposed. One lock settles all 512 poses. Trigger: idle-3s auto vs tap-to-inspect — both proposed.
- E01–E30 ID mapping (lives in class-file Part 1B — not guessed in L11); thin-genre D261–D286 count basis (OQ-L8); D294 Spicy Pocket Sand vs the M-01 salt rule (OQ-L2 — same question as merge C25); 8 no-model items like D236 The Long Sigh whose pose is a breath/sound performance with no AR model (PROPOSED tracker-only, no Tripo prompt).
- HOLD-OUT rename (the Hold terminology collision — same decision as B2-11); worn-item inspect vs worn effect; bottle framing conflict (general vs fire-out equipped); pose authoring location (Blender vs Unity); Crane/Eagle feather near-duplicate (kept as same family, different VFX/audio); Sex Toys Basket explicitness boundary (kept non-explicit) and its two-object pose; Red Cap inspect vs card rule.
- "Right-palm-up shield" source (merge C13): no verbatim line was found in the files L05 read — do not cite it as locked text until the source is located.

**REFERENCES.** Quaternius UAL + CMU retarget + Kevin Iglesias FREE + CuiGames first-person viewmodels + Rokoko Vision free tier (the shippable spine from the animation research file). No invented references.

**DO NOT.** Do not render an animated hand. Do not put attack motion in a flourish. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs. Do not attempt the 26 remaining poses in this branch without the E01–E30 mapping — it lives in class-file Part 1B.

---

## B2-14 — Mystery Box (NEW)

**GOAL.** Turn the mystery-box mechanic (USER-LOCKED, 2026-11-10 21:54) from the mystery-box file + L13's fleshed spec into a build-ready spec — one random weapon/item draw, Black Ops Zombies style, run by the MyR5 alien (the alien's crate next to the alien's shop).

**SCOPE.**
- Mechanic (USER-LOCKED): random weapon/item, Black Ops Zombies style. Cost 40 coins PROPOSED (shop weapon 60 known vs box 40 random; 0.5 co-op rounds). Pool PROPOSED: all weapons except Level 3 belief weapons (and Block Glock) + all useful/common items except light and spent items; no duplicate weapons. Swap vs fill PROPOSED: empty weapon slot → fills it; occupied → Black Ops-style swap, old weapon TAKEN by the box (gone). Off-class PROPOSED: flat 40, NO 3× rule. No teddy bear, no dud. Box stays FIXED on the left of the shop PROPOSED. Hold 3s, cycle on phone, Director picks.
- Pool math CORRECTED (L13): the real pool is **75 items (40 COM weapons + 35 useful items), not ~130** — the weapons master is 40 rows, all Level 3 belief weapons, so the L3 exclusion zeroes its contribution. EV for one specific off-class L2 weapon: 1-in-75, 3,000 coins expected (~12.5 co-op haunts) — cheaper than the file's 1-in-130 / 5,200, but still ~17× the shop's 180-coin off-class price, so the flat-40 / no-3× recommendation stands.
- Money loop CLOSED (L13): a 40-coin box use returning a +50-coin item is a money printer. All four money items are excluded from the pool.
- Own-religion contradiction RESOLVED (L13): mystery-box §2 said own-religion weapons "can come out" while the L3 exclusion forbids them — both can't be true. Resolution: a **Level-10 option** letting own-religion L3 weapons enter that player's pool only (PROPOSED, user to lock).
- Access (L13 vs L19 — see BLOCKERS): L13 says the box AND the table both follow the shop's access rules exactly (one merchant station, one rule; resolves OQ-MB-02 and the crafting OQ-C08 flag). L19 says the BOX follows shop access but the TABLE does not. Both lanes agree on the box: shop window for all; mid-round for BAAL-lance (flat 40) and Hacker (hack discount) only. Hacker discount on the box at max hack computes to 28 coins — flagged as a rounding question (L19).
- Bag capacity checked before payment, with a weapons-only draw when full-with-weapon and a lock when full-without-weapon (L13).
- Cap of 3 per shop window (playtest fallback) defined with quantitative triggers: median 4+ uses/window in two sessions, or one player 6+ in a window; per-window reset counting across both boxes (L13).
- In-fiction skin PROPOSED: the alien's crate, with four DRAFT alien lines (B2-06 owns the final skin).
- Second-box variant defined: one per haunt, haunt-file placed, never in the TV room, optional round-fixture exception (L13).

**INPUTS.** `hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md` (read it first); `hidden_files/mystery-box-20261110.md` (OQ-MB-01–07); `hidden_files/gap-lane-19-tv-room-shop-access-flags-20261110.md` (§2 box access); `hidden_files/item-combining-crafting-20261110.md` (§10 OQ-C08); `hidden_files/common-items-catalogue-20261109.md` (COM-01–COM-84); `hidden_files/weapons-master-20261109.md` (40 rows, all L3); `hidden_files/numbers-economy-fleshed-20261110.md` (§R — 80/round, 260/haunt anchor).

**LOCKED RULES THAT CONSTRAIN IT.** Mystery-box mechanic USER-LOCKED (2026-11-10 21:54); TV-room L-formation (box left, shop corner, table right); shop prices 50/30/40/60/20 LOCKED; off-class 3× LOCKED (the box's flat-40/no-3× is a PROPOSED exception to it, not a change); BAAL-lance merchant access during a round (full price) LOCKED; Hacker 1%/s up to 30% LOCKED; bag 3s channel, no quick-draw; ×10 rule; V2 math; tiers and uses; no animated hands; visual framing.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A build-ready mystery-box spec: cost, pool (75 items, listed), draw procedure (hold 3s, cycle on phone, Director picks), swap-vs-fill, bag-capacity interaction, cap of 3 with its triggers, access rules (as decided — see BLOCKERS), the alien's-crate skin (DRAFT lines), and the second-box variant. Done when: the pool is listed item-by-item (75 rows, no money items, no L3 belief weapons, no Block Glock, no light, no spent); the EV for a targeted off-class L2 weapon is stated (1-in-75 / 3,000 coins); the access rule is stated as one sentence; the cap triggers are stated as numbers.

**DEPENDENCIES.** B2-01 (economy anchor — the 40-coin cost is 0.5 co-op rounds against the locked 80/round). B2-06 owns the final skin (this branch supplies the DRAFT lines).

**BLOCKERS (user to decide — do not resolve).**
- **Table access vs shop access (merge C1):** L13 says box + table both follow shop access; L19 says the box does, the table does not. The box's own access is agreed in both lanes — only the table is disputed. If the user picks L13, the hack-the-table mechanic does not exist and must be specced as new work.
- Lock the flat-40 cost and the no-3× rule; lock the Level-10 own-religion option; lock the cap of 3 and its quantitative triggers; Hacker-discount rounding on the box (28 coins at max hack — round to 30?); the alien's-crate skin (B2-06 owns the final); the second-box variant (one per haunt, haunt-file placed).

**REFERENCES.** Black Ops Zombies mystery box (random weapon/item, swap, no dud). The game's own mystery-box file and crafting spec.

**DO NOT.** Do not put a money item in the pool. Do not put an L3 belief weapon or the Block Glock in the pool. Do not add a teddy bear or a dud. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-15 — Buff-Table Additions D201–D293 (NEW)

**GOAL.** Fold the missing buff-table and weapons-master rows (D201–D293) into the masters, in numeric order, under the L14 fold plan. This is the one branch that DOES touch the masters — and only under the fold plan, row by row, with the audit-only Source column never folded.

**SCOPE.**
- The additions file (L14, 507 lines): **93 buff-table rows (D201–D293, each D-number exactly once) + 15 weapons-master rows** (12 new Belief 21–26 pairs + 3 replacements for the REMOVED 05P/06P/07M rows), each in its master's own column format plus an audit-only Source column never folded.
- D294 verified already present in the buff table (L233) and as weapons-master 04P (L61) — no D294 row is written; the fold moves D294's row into numeric position (L10).
- The gap was wider than framed: D201–D260 are the 60 new-belief items, but D261–D286 are thin-genre items (mixed L1/L2/L3 tiers — the one place the additions break the buff table's "every D-item is L3" header note, which the Fold Plan flags for update rather than re-tiering the rows), D287/D288 are SUPERSEDED drafts kept as history rows, D289 Maccabee Hammer stands, D290 Communion Wafers and D291 Golden Tablets exist only as damage-10 + combo in the crafting spec (five cells each are PROPOSED from the thrown-item pattern), D292/D293 are Belief 22's user-locked weapons.
- Source conflicts caught, not papered over: the new-beliefs master states "20 swings"/"10 sprays" in the Uses column for D251/D252, which under the uses-mismatch lock are durability, so the buff rows propose uses 3 (+1/level) with durability carried in Part B; D224/D229 state sanity cost 10 where the D01–D200 weapon rows usually cost 0 (copied verbatim, flagged OQ-08). The only invented effect in the whole file is the 21M chain's door-bar secondary, marked PROPOSED with its pattern cited and explicitly cuttable.
- Fold order (L10's 6-step sequence): locks → buff table → weapons master → class/new-beliefs → catalogue/multi-use → mapping via generator → shop/box/TV. Mapping rows are generated, never hand-edited — D294's rows were derived strictly from the generator (buff-table genre "Any / A1"; cross-checking the two other "Any / A1" items, D36 and D166, confirmed exactly 11 A1 haunts: H2-C, H5-1/2/3, H6-A/B/C, H7-1/3, H8-01, H9-1, all GENRE-MATCH, R1–R3, totals 1512 → 1523).
- D294 mapping (L19, for the fold): Spiced Steel is PROPOSED locked as named with spread + DoT + 30s silence (the Sikh mirror of Unnoticed Dose), computed damage 80 same-sect / 68 other-sect, pawn 40/100 via C17 on a PROPOSED 60 shop price. Fractional-damage rounding (other-sect L1 computes to 18.7) is an open question (L19-OQ).

**INPUTS.** `hidden_files/gap-lane-14-buff-table-additions-20261110.md` (507 lines — read it first, it IS the fold); `hidden_files/new-beliefs-master-20261109.md` (Beliefs 21–26 items D201–D260 + D261–D294); `hidden_files/item-buff-table-full-200-20261109.md` (covers D01–D200 only — the target); `hidden_files/weapons-master-20261109.md` (the target); `hidden_files/gap-lane-10-weapon-gap-items-fleshed-20261110.md` (fold plan, 6-step order); `hidden_files/gap-lane-19-tv-room-shop-access-flags-20261110.md` (D294 mapping rows); `hidden_files/item-haunt-mapping-20261110.md` (1,512 rows → 1,523 with D294).

**LOCKED RULES THAT CONSTRAIN IT.** Uses ≠ durability (buff-table uses = base 1–3 +1/level; weapons-master durability = 10/20/30); uses 3 +1/level standard; tiers follow weapon level (C-14); combo multipliers Reading A; ×10 rule; D287/D288 never reused (history rows only); D294 already present (no duplicate row); the buff-table header note "every D-item is L3" is updated in the same pass (merge C17), not by re-tiering rows; mapping rows come from the generator, never hand-edited.

**DELIVERABLE + ACCEPTANCE CRITERIA.** The buff table and weapons master with D201–D293 folded in numeric order, the header note corrected, and a fold log (one line per row: D-number, source in the new-beliefs master, any PROPOSED cell marked). Done when: every D-number D201–D293 appears exactly once in each master; no D294 duplicate; no D287/D288 revived as live rows; the Source column is absent from both masters; the fold log lists every open question still attached to a row.

**DEPENDENCIES.** B2-01 (numbers for the PROPOSED cells — D290/D291's five cells each, D292/D293's numbers); B2-12 (fold order — the 6-step sequence).

**BLOCKERS (user to decide — do not resolve).**
- Uses-vs-durability for the new weapons (OQ-01); shop weapon-slot structure for Beliefs 21–26 (OQ-02); haunt-math x/z values still unset for all of D201–D293 — folding does not set them (OQ-03); the PROPOSED cells for D290/D291/D292/D293/D289 (OQ-04/05/06); D224/D229 sanity cost 10 (OQ-08, copied verbatim — verify, don't silently fix); Belief 24 Numb passive stacking with D231's hood and halving the sanity heals (OQ-09); whether the +1/level ladder applies to 1-use items (OQ-11); no archetypes assigned to any of D261–D286 (OQ-14); whether the nine myth-anchored items stay D-numbers or move to the E-lane (OQ-19); D294 fractional-damage rounding (L19-OQ, other-sect L1 computes to 18.7); D294's unlisted durability; the D294 rows' filing.

**REFERENCES.** The game's own new-beliefs master (the source for every row) and the two target masters. No external reference game.

**DO NOT.** Do not fold the audit-only Source column. Do not revive D287/D288 as live rows. Do not set x/z values (folding does not set them). Do not hand-edit the mapping (generator only). Do not invent effects — the 21M door-bar secondary is the only PROPOSED effect in the file and is explicitly cuttable. Do not lock numbers.

---

## B2-16 — TV-Room Layout — L-Formation (NEW)

**GOAL.** Spec the TV room as a 3D room, not a screen on a wall: three AR anchors around the TV — mystery box (left), shop (corner), crafting table (right, extending in an 'L' formation) — with the placement, access, and between-rounds rules for each anchor.

**SCOPE.**
- Layout (USER-LOCKED 2026-11-10 21:54): mystery box (left), shop (corner), crafting table (right, L-formation). The table sits next to the shop for two purposes (user's words): (a) it gives the TV a 3D room presence — the TV's room now has the shop and the table as AR anchors around it, so the TV is not just a screen on a wall; (b) it fills empty inventory slots after combining an item — combining consumes two items, the shop is right there to buy replacements. Haunt files do NOT place the table.
- The TV is one of the 3 rooms or the starting hall (USER-LOCKED). The TV room is NOT safe by default during a round (TV file §1.2) — mid-round anchor use is paid for in exposure, not in access rights.
- Shop anchor: the 5 slots (structure LOCKED, prices LOCKED 50/30/40/60/20), rotation each round, 120–180s window between rounds, two-tap confirm, SOLD states, phone-list fallback (B2-06 owns the TV-side buying flow; this branch owns the anchor's placement and its room rules).
- Mystery-box anchor: left of the shop, FIXED (B2-14 owns the box spec; this branch owns its placement and its room rules). The second-box variant is never in the TV room (L13).
- Crafting-table anchor: right of the shop, L-formation. Table channels 2s/1s/10s/3s (19s total, C22 LOCKED); table usable in ANY phase (C23 LOCKED); interrupt = move away or take a hit. The table is usable between rounds for the fill-empty-slots loop and in-round under the 19s channel.
- Anchor spacing: no measurement is locked or invented anywhere in the files (L04) — this branch states the spacing as a measurement to take during the house scan, not as a number.
- Altars: placement post-reveal-only so nothing feeds G (B2-10); whether altars sit in the TV room by default is open (merge C9) — the audit drafted "TV room allowed"; L08 proposes NOT by default because the L-formation was user-locked after the audit.

**INPUTS.** `hidden_files/gap-lane-19-tv-room-shop-access-flags-20261110.md` (read it first — the access flags); `hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md` (box placement); `hidden_files/mystery-box-20261110.md`; `hidden_files/item-combining-crafting-20261110.md` (§6.1 / §10 OQ-C08, C22, C23); `hidden_files/tv-app-postgame-20261110.md`; `hidden_files/gap-lane-04-tv-app-postgame-fleshed-20261110.md` (L-formation anchor map); `hidden_files/gap-lane-08-altars-stems-fleshed-20261110.md` (altar placement).

**LOCKED RULES THAT CONSTRAIN IT.** TV-room layout USER-LOCKED (mystery box left, shop corner, table right, L-formation); table next to the shop (two purposes, user's words); haunt files do NOT place the table; table usable in any phase (C23); table channels 2s/1s/10s/3s (C22); pawn follows shop access (multi-use §3i); shop prices LOCKED; mystery-box mechanic USER-LOCKED; the TV room is NOT safe by default during a round; ×10 rule; V2 math (nothing in the room feeds G — placement post-reveal-only for altars); no animated hands; visual framing.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A TV-room layout spec: the three anchors with their positions relative to the TV, the room rules for each anchor (when it is usable, what it costs, what interrupts it), and the measurement procedure for anchor spacing during the house scan. Done when: each anchor has a position, a usable-when rule, and an interrupt rule; the spacing is stated as a measurement to take, not a number; the haunt files are confirmed NOT to place the table.

**DEPENDENCIES.** B2-05 (host state machine), B2-06 (TV app), B2-14 (box anchor).

**BLOCKERS (user to decide — do not resolve).**
- **Table access vs shop access (merge C1):** L13 says box + table both follow shop access; L19 says the box does, the table does not. This branch cannot be built until the user picks one — it changes the table's mid-round rule.
- Altars in the TV room (merge C9); second-box variant (never in the TV room — locked by L13, user to confirm); anchor spacing measurement (no number exists — the scan takes it).

**REFERENCES.** The game's own TV file, crafting spec, and mystery-box file. No external reference game.

**DO NOT.** Do not place the table from a haunt file. Do not invent an anchor spacing number. Do not make the TV room safe by default during a round. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## B2-17 — Build Gates + C2 (NEW)

**GOAL.** Make the Phase 0/1 gates checkable: a Phase 0 PASS evidence checklist (what evidence was never shown), a Phase 1 live PASS checklist (what the live pass must witness, with exact pass/fail criteria), and the C2 fail-loudly-vs-degradation decision as three full cases for the user — plus the ALL-STOP wording reconciliation.

**SCOPE.**
- Phase 0 PASS evidence checklist: all 10 packet §3 items outstanding. What *was* shown (the overseer's scaffold claim) is explicitly NOT a PASS per the scaffold report itself, which also flagged that the overseer's "ended state reachable from all states" wording was never verified as a top-level transition. HEAD has since moved to `4e9c21f`, so Phase 0 evidence should be gathered against the then-current HEAD, not abd0b7e.
- Phase 1 live PASS checklist: APK preconditions A1–A10, live items P1–P13 with exact pass/fail criteria per item — overlay lock ≤10cm per anchor per phone measured not eyeballed, ≥30fps sustained on the weakest phone, ALL-STOP <2s from Scan and Play plus after reconnect, 5-anchor max enforced live, no-go refusal logged, relocalize after full restart. What does NOT count as evidence: file-tree screenshots, overseer reports, Editor/sim runs, any non-`4e9c21f` APK.
- C2 fail-loudly vs graceful degradation: three full cases, no pick (the user's call) — (a) keep fail-loud, (b) logged visible degradation for the affected player only, (c) middle path (slower deliberate screen path with noise/light cost — no delay/noise/light numbers exist anywhere in the files, so none were invented). Strongest tension: (a) is the only option that leaves the screen-tap-does-not-count rule intact, while (b) and (c) both require unbuilt TV/dashboard/Director/audit machinery.
- ALL-STOP wording (reconciled with L03 in the merge): L03 recommends Reading B (transition + broadcast stop within 2s), verbatim as its §1.1 — which IS the build-plan/C2-spec wording. The C0-3 ruling governs: Gate 7 is checked as written in the packet (top-level + stops broadcasts + survives reconnect + no duplicates, timed <2s); the "ended state reachable alone does NOT satisfy it" sentence is raised as a QUESTION for the user to confirm, not used to silently fail a report. The three open points: (1) the "ended state" sentence (question, not gate); (2) whether "within 2s" binds the broadcast-stop or only the phone stop; (3) what the observable broadcast-stop test is (a broadcast log proving zero outbound events after the ALL-STOP timestamp vs merely observing that phones stopped).
- Roles: Grok = overseer, Nemotron = coder (different families, one active coder). The packet header is STALE (Nemotron/DeepSeek) — do NOT edit without user go-ahead. Two questions still owed: whether Grok already received the old packet, and whether to update the packet header or paste a corrected header.
- Pixel APK spec (locked): package `com.horror.party.test` never change; Version Code +1 every APK; IL2CPP ARM64 only; Min API 24; ARCore only; scenes Lobby/Scan/Play; Development Build ON; APK not AAB; host QR = LAN IP + room code; cleartext LAN test-only; mic NOT in Phase 0/1.

**INPUTS.** `hidden_files/gap-lane-18-build-gates-c2-20261110.md` (read it first); `hidden_files/gap-lane-03-host-tools-lobby-fleshed-20261110.md` (§1 ALL-STOP, Reading B); `hidden_files/phase0-phase1-nemotron-overseer-spec.md` (Phase 0/1 packet — NOTE: the packet header is stale; do not edit the packet); `hidden_files/build/c0-gate/c0-integration-plan.md` (§5, Conflict C0-3); `hidden_files/build/c2-phone-ar/c2-phone-spec.md` (§1 rule 3, §3.4); `hidden_files/build-plan-parallel-agents-20261109.md` (§0.3); `hidden_files/pixel10-apk-build-sideload-spec.md`.

**LOCKED RULES THAT CONSTRAIN IT.** Phase 0/1 gates (12 gates, no Phase 2 until live PASS); ALL-STOP <2s from every state; C0-3 ruling (Gate 7 checked as written in the packet; the "ended state" sentence is a question); Pixel APK spec (locked); one active coder, different families (Grok overseer, Nemotron coder); baseline commit 4e9c21f.

**DELIVERABLE + ACCEPTANCE CRITERIA.** A gate pack: the Phase 0 evidence checklist (10 items, each with what counts as evidence), the Phase 1 live PASS checklist (A1–A10 + P1–P13, each with an exact pass/fail criterion), the C2 three-case brief, and the ALL-STOP wording note (Reading B + the three open points). Done when: every checklist item names its evidence; every "does not count" is listed; the C2 cases are presented with arguments for and against each and no pick; the packet header is untouched.

**DEPENDENCIES.** NONE — reads the existing Phase 0/1 packet.

**BLOCKERS (user to decide — do not resolve).**
- C2: fail-loud (a) vs logged visible degradation for the affected player only (b) vs middle path (c) — plus numbers if (c), the adaptation role if (a), the degradation event if (b)/(c).
- ALL-STOP: the 2s-binding question and the broadcast-log test (merge C3); the 5-anchor-type subset lock; the stale packet header (update the file or paste a corrected header? has Grok already received it?).
- Phase 0 evidence: gather against 4e9c21f. Phase 1 live PASS: unwitnessed — nothing merges to main until it is witnessed.

**REFERENCES.** The game's own Phase 0/1 packet, build plan, C0 integration plan, C2 spec, and APK spec. No external reference game.

**DO NOT.** Do not edit the Phase 0/1 packet (stale header — do not touch without the user's go-ahead). Do not pick a C2 option. Do not claim an APK or a live PASS exists from code or screenshots alone. Do not edit the masters. Do not lock numbers. Do not rename the user's names or mechanisms. Do not invent physical items. Do not invent URLs.

---

## Open questions register — the user's decisions (UPDATED)

Nothing below is resolved unless marked RESOLVED. These are the decisions the branches above are waiting on, collected in one place. Each branch's BLOCKERS section has the full list for that branch; these are the headliners. Items 1–22 carry forward from the previous Part 2 with their new status; items 23–40 are new from the gap wave.

1. **XP scale. RESOLVED by §R.** C6/roguelite scale wins; TV lines ×2.5–×5; sim per-stop XP dropped; gates Level 5/10. No longer blocks B2-02, B2-03, B2-06.
2. **Gun / boss damage. RESOLVED by §R.** 20 for both, LOCKED. No longer blocks B2-01, B2-04. (File fix: the haunts combat file's DRAFT 25 → 20.)
3. **Belief-level thresholds. RESOLVED by §R.** Character level 5/10 (global pool); sim 100/400/1,000 superseded. No longer blocks B2-01, B2-03.
4. **Freeze 3s. RESOLVED by §R.** 3s LOCKED as a ×10 exception (boss breaks free 1s). No longer blocks B2-02.
5. **Xenu as a monster vs the living-faith respect rule.** Living faiths are player identity/counters, NOT monsters. Does the Space Axis's Xenu treatment cross that line? L06 presents the case both ways with a three-decision frame. Blocks B2-08.
6. **Currency name.** 8 options (N-01 Scares ruled out by collision; N-02 Nightmares recommended, not locked; N-03 Ectoplasm; N-04 Soul Coins; N-05 Hauntings; N-06 MOM Bucks; N-07 Courage; N-08 Keep EC). Blocks B2-03.
7. **D144/D148 un-drop.** Un-drop the Bridge Chart + Thetan Token as Alien counters (192→194 active items), or leave them dropped? Both/one/neither. Blocks B2-08. If it locks, the Scientology renames re-open (item 24).
8. **Golem trigger.** Cursed-item trigger vs story trigger — the user example must not stand as final. Two full cases in L02. Blocks B2-04.
9. **Jell-O vs Missionary Pamphlet. RESOLVED by user lock.** Communion Wafers D290 + Golden Tablets D291 replace the Offering Plate / Jell-O Mold drafts; D287/D288 SUPERSEDED, kept as history. No longer blocks B2-12.
10. **Recipe step count.** Mechanics file says 6 steps, pipeline file says 7. L07 recommends 7-step canonical. Which is canonical? Blocks B2-09.
11. **Space Axis 180% trigger.** 180% only when the item is haunt-specific or answers the Alien genre's signature move; genre-match-only stays 150%. L06 recommends this reading. Confirm? Blocks B2-08.
12. **Animation re-base conflicts. RESOLVED by the §3E lock, verified by L11.** D13 return 10s; D164 30 dmg / 6s stun + silences noise sense; D176 10 dmg / stun 10s + rally. No longer blocks B2-13.
13. **ALL-STOP broadcast-stop wording.** Reading B recommended (L03) — transition + stops outbound broadcasts within 2s. Three points still open (merge C3): the "ended state" sentence is a question per C0-3, not a gate; whether "within 2s" binds the broadcast-stop or only the phone stop; what the observable broadcast-stop test is. Blocks B2-05, B2-17 (and the Phase 0/1 gates).
14. **Off-class multiplier. RESOLVED by §R.** Single 3× LOCKED (5× superseded). L2 myth D-items take the 3× (L12 recommends). No longer blocks B2-01.
15. **Blessing water vs healing item.** One item or two? L12 recommends two items (healing item = +30 Health only, 20 coins). Blocks B2-01, B2-06.
16. **Haunts per night.** L12 recommends 3 (the number the locked 700 EC/night and full-night XP figures are already built on). Blocks B2-01.
17. **HOLD-OUT rename.** The combat file's Hold (hold down on the screen) vs this system's HOLD (item held out). L09 recommends locking HOLD-OUT (ratifies existing practice in three lanes). Blocks B2-11, B2-13.
18. **"One-time clothes."** Consumed after one use, or the hidden slot holds one item? L09 recommends reading (b) — holds ONE item, garment not consumed. Blocks B2-11.
19. **CEO mechanic.** The CEO "eats from all other professions" — exact mechanic still open. L17 proposes "Executive Cut" (10/20/30% skim off teammates' profession-passive coin gains only); flat-tithe and shop-skim are labeled alternatives. Blocks B2-01 (excluded from the sim).
20. **Mala D71 specific assignment.** Kept to be made specific; which haunt/archetype? L17 recommends Ghost Curse / A6. Blocks the mapping (not a Part 2 branch — carried here because it affects counters).
21. **Dory spear numbering. CONFIRMED by L17.** COM-27 (catalogue rows: COM-26 = Kanabo, COM-27 = Dory Spear). No longer open.
22. **Fire-extinguisher spray name/effect, Hacker hack duration + off-class-price question, shop prices.** Shop prices RESOLVED by §R (50/30/40/60/20 LOCKED). Spray: L17 proposes "Extinguisher Spray," COM-85, dousing one burning AR anchor instantly, 2 uses / 20s cooldown / 0 Sanity — user to lock. Hacker discount on off-class prices: L12 recommends it DOES cut (180 × 70% = 126 at the 30s cap) — user to lock.
23. **Table access vs shop access (merge C1).** L13 says box + table both follow shop access; L19 says the box does, the table does not. Both lanes agree on the box. One sentence from the user settles the only direct cross-lane contradiction. Blocks B2-14, B2-16.
24. **D145 Dianetics Book Token contradiction (merge C7, RE-OPENED).** Spells-list L25 says the token never casts spells; the fleshed file assigns it as the Bargain item via an "offered, never read" mitigation with no explicit exception. Four labeled options in L16; the item call must precede the name. Blocks B2-02.
25. **C2 fail-loudly vs graceful degradation.** (a) keep fail-loud, (b) logged visible degradation for the affected player only, (c) middle path — no pick, the user's call; numbers if (c), the adaptation role if (a), the degradation event if (b)/(c). Blocks B2-17.
26. **Chest coins on the locked 260/haunt anchor (merge C11).** Expected +69 coins/haunt (10-chest) / +138 (20-chest), roughly +27% if every chest is opened. Either the anchor absorbs chest coins or chests are a bonus on top. Blocks B2-01, B2-11.
27. **Minotaur fell window 10s vs the 1s boss CC cap (merge C10).** L07 proposes a deliberate 10s fell window (a 2s stun cannot cover a 3s delivery channel); L02 caps all movement-locking CC at 1s on bosses. Is the fell a distinct state (10s window) or a stun (capped at 1s)? Blocks B2-09, B2-04.
28. **Altars in the TV room (merge C9).** The audit drafted "TV room allowed"; L08 proposes NOT in the TV room by default because the L-formation was user-locked after the audit. Blocks B2-10, B2-16.
29. **D292/D294 DoT tier-scaling / pile-on (merge C16).** Match total 48 vs 72 per target — above solo boss HP 100 if scaled and piled. Blocks B2-12, B2-15.
30. **"One phase has no defined duration" (merge C15).** 26× in the buff table, 3× in spells, never defined. Blocks Bless's "one phase" duration and the round definition. Blocks B2-02, B2-11.
31. **Dracula starter-genre exception (H6 Options A/B).** A: starter-haunt exception, H6-A only. B: no exception, Tier 2. Not picked. Blocks B2-03.
32. **Mom "three-letter vs three-word."** Three readings (L20): three-word sentences as written; literal three-letter words, which would ban nearly every example line and break Phase 1 trust-building; likely mishearing. Blocks B2-05.
33. **EC vs Level binding gate (merge C8).** At win rate, Level 10 binds for Tier 3; at no-win rate, EC binds. Which win rate does the design target? Blocks B2-03.
34. **Flourish duration ~2s.** Research §4.5 says 0.3–1.0s but an inspection needs ~2s. One lock settles all 512 poses. Blocks B2-13.
35. **E09 + Typhon + 5 resisting 3D gaps (merge C24).** No clean-licence 3D bloody-handprint mesh (decal route only), no single free broken-mirror-with-frame (parts route stands), no standalone CC0 executioner hood, the exact Hermes sandals model exists only as an embed with no visible licence, "Calas Typhon" CC-BY but form-unverified (the actual 1905 Typhon sculpture scan is CC-BY-NC-SA, NOT USABLE). Blocks the 3D masters (not a Part 2 branch — carried here).
36. **Phase 0 PASS evidence / Phase 1 live PASS.** All 10 packet §3 items outstanding; gather against 4e9c21f. Phase 1 live PASS unwitnessed — nothing merges to main until it is witnessed. Blocks B2-17 and all Phase 2 work.
37. **D294 salt vs M-01 (merge C25).** L19 recommends the salt in Spicy Pocket Sand does NOT trigger M-01 (M-01 requires a performed COM-08 + weapon combination; a DoT that wounds a demon while befriending it is incoherent). L11 carries the same question for its pose table. Blocks B2-12, B2-13, B2-15.
38. **Buff-table header fix (merge C17).** "Every D-item is L3" is wrong after D261–D286 (mixed tiers). Fold-time fix in B2-15, not a decision.
39. **Karen "Health +2" (merge C14).** Numbers §4.1 writes "Health +2" but Health is flat 100. Her +2 stat needs naming before that example can lock. Blocks B2-01.
40. **"Right-palm-up shield" source (merge C13).** No verbatim line was found in the files L05 read. Do not cite it as locked text until the source is located. Blocks citing it as locked (B2-07, B2-13).

## Source files index (Part 2 update inputs)

All under `hidden_files/` unless noted. Branch briefs point at these; the full detail lives in them, not in this pack.

- `part-2-build-branches-20261110.md` — the previous Part 2 (13 branches; this update builds on top of it, does not replace it)
- `merge-report-20261110-gap-wave.md` — the gap-wave merge (one line per lane, contradiction table C1–C25, ranked recommendations)
- `gap-lane-01-roguelite-fleshed-20261110.md` (515 lines) — B2-03
- `gap-lane-02-boss-fights-fleshed-20261110.md` (431 lines) — B2-04
- `gap-lane-03-host-tools-lobby-fleshed-20261110.md` (1,271 lines) — B2-05, B2-17
- `gap-lane-04-tv-app-postgame-fleshed-20261110.md` — B2-06, B2-16
- `gap-lane-05-accessibility-fleshed-20261110.md` (594 lines) — B2-07 (carries forward unchanged)
- `gap-lane-06-space-axis-fleshed-20261110.md` (492 lines) — B2-08
- `gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md` — B2-09
- `gap-lane-08-altars-stems-fleshed-20261110.md` (972 lines) — B2-10
- `gap-lane-09-multi-use-followups-fleshed-20261110.md` (433 lines) — B2-11
- `gap-lane-10-weapon-gap-items-fleshed-20261110.md` (410 lines) — B2-12
- `gap-lane-11-animation-authoring-fleshed-20261110.md` (632 lines) — B2-13
- `gap-lane-12-numbers-leftovers-20261110.md` (310 lines) — B2-01
- `gap-lane-13-mystery-box-fleshed-20261110.md` — B2-14, B2-16
- `gap-lane-14-buff-table-additions-20261110.md` (507 lines) — B2-15
- `gap-lane-15-3d-asset-gaps-20261110.md` (411 lines) — 3D masters (not a Part 2 branch)
- `gap-lane-16-spells-open-locks-20261110.md` — B2-02
- `gap-lane-17-small-locks-bundle-20261110.md` — small locks (CEO, Mala, #4–#6, COM-27, COM-85)
- `gap-lane-18-build-gates-c2-20261110.md` — B2-17
- `gap-lane-19-tv-room-shop-access-flags-20261110.md` — B2-14, B2-16, D294 mapping
- `gap-lane-20-economy-progression-20261110.md` — B2-03
- `numbers-economy-fleshed-20261110.md` (465 lines) — the §R numbers lock
- `spells-fleshed-20261110.md` (862 lines) — B2-02
- `item-combining-crafting-20261110.md` (§10 all 25 resolved) — crafting lock
- `mystery-box-20261110.md` — B2-14
- `decisions-20261110-user-locks.md` — the user-locked decisions log (§§A–Z + gap-wave addendum)

*End of Part 2 — Build Branches: Update (2026-11-10). 13 updated branches (B2-01–B2-06, B2-08–B2-13), 1 branch carried forward unchanged (B2-07), 4 new branches (B2-14–B2-17). 17 branches total, all DRAFT. Hand one branch to one coding model.*
