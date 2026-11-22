# Gap Lane L12 — Numbers Leftovers (B2-01 remainder)

**Date:** 2026-11-10. **Status: DRAFT — nothing in this file is user-locked unless marked LOCKED with its source.** This file works the rows of `numbers-economy-fleshed-20261110.md` §6 that the 2026-11-10 numbers lock left open. It does NOT edit any master file and does NOT regenerate the PDF.

**How to read this file.** Every number is marked **LOCKED** (user-locked, with the lock cited) or **PROPOSED** (this lane's recommendation, for the user to lock, change, or reject). Where a genuine choice exists, the options are labelled **Option A / B / C** and the recommendation is stated explicitly — nothing is picked silently. Where a percentage applies, the multiplication is shown. The ×10 rule governs: base magnitudes are multiples of 10; affinity/tier true percentages may produce non-×10 results.

**Sources read in full:** `numbers-economy-fleshed-20261110.md` (§6 in full, plus §1–§5 as cited); `numbers-economy-sim-20261110.md` (OQ-01–OQ-18); `roguelite-layer-20261110.md` (traitor lines T-01–T-07, performance cap); `multi-use-items-combos-20261110.md` (steal mechanic, hidden slot).

## §0. Locked anchors this lane stands on (do not re-decide)

| Anchor | Value | Source |
|---|---|---|
| Co-op economy | 80 coins/round, 260/haunt (4-player) | USER-LOCKED 2026-11-10, numbers §1.1 |
| Solo economy | 130/round, 390/haunt | PROPOSED (numbers §1.1) — see §7 |
| Shop prices (own-class) | Necklace 50 / Blessing water 30 / Sound 40 / Weapon 60 / Healing item 20; full loadout 200 = 2.5 co-op rounds | USER-LOCKED 2026-11-10, numbers §2.1 |
| Off-class multiplier | 3× single | USER-LOCKED 2026-11-10, numbers §2.2 |
| Pawn formula | 50% of shop price, rounded DOWN to nearest 10; spent 10 flat; gold +10 | USER-LOCKED 2026-11-10, numbers §2.4 |
| Hacker discount | 1% per second, cap 30%, max 30s | LOCKED (shop file L10, sim L60) — see §4 |
| XP scale + gates | C6/roguelite scale; belief L2 at player Level 5, L3 at player Level 10; L5 = 1,400 XP, L10 = 5,400 XP | USER-LOCKED 2026-11-10, numbers §3.2–§3.3 |
| EC tiers | Tier 1 500 EC / L1; Tier 2 1,500 EC / L5; Tier 3 3,000 EC / L10; per night 400–700 EC | USER-LOCKED 2026-11-10, numbers §3.4 |
| Damage tiers C-14 | Basic 100% / Mythology 130% / Religious 150% / 180% on religious match; tier follows weapon level | LOCKED |
| Affinity ladder | L1 +10% (LOCKED); L2 +20% / L3 +30% | USER-LOCKED 2026-11-10, numbers §5.2 |
| Uses | Normal uses 3, +1 per affinity level (L0 3, L1 4, L2 5, L3 6), integers only | USER-LOCKED 2026-11-10, numbers §5.1 |
| Health / Sanity | 100 / 100 | USER-LOCKED 2026-11-10, numbers §4.1 |
| Boss baseline | HP 200 (solo 100), damage 20, stun 50 damage in 5s = 2s | USER-LOCKED 2026-11-10, numbers §4.2/§4.5 |
| Earning lines | Stop 10 (weakness 20); objective step 20 EACH player; survival 20 EACH; boss milestone 10 EACH; boss defeated 50 EACH; Prep pickup 10; traitor secret objective 20/round R1/R2, 0 in R3 | PROPOSED (sim table, numbers §1.2) |
| Performance / traitor caps | Performance max 200 XP/haunt/player; T-04 cap 50/haunt | USER-LOCKED 2026-11-10, numbers §3.5 |
| ×10 rule | Base magnitudes multiples of 10 | LOCKED |

---

## §1. Blessing water vs healing item — one item or two (numbers §6 O-05 / sim OQ-13)

**Status: OPEN. Recommendation: TWO items (Option A).**

**The readings.** The shop has two slots and two locked prices: blessing water 30 and healing item 20 (USER-LOCKED 2026-11-10, numbers §2.1). The standard liquid effect — +30 Health, +20 Sanity, clear one curse/affliction, 1 use (spells file S-04, combat file C4 §3) — is the blessing water's effect. The healing item's distinct effect is defined nowhere.

**Option A — Two items (RECOMMENDED).** Blessing water stays 30 with the standard liquid effect. Healing item stays 20 with a distinct, weaker, PROPOSED effect: **+30 Health only, 1 use, no Sanity, no curse cleanse.** The 10-coin price gap (30 − 20 = 10) buys the +20 Sanity and the cleanse. Loadout stays 200 (50 + 30 + 40 + 60 + 20), 2.5 co-op rounds. Nothing in the locked shop table changes; only the healing item's effect is newly defined, and it is marked PROPOSED. The two liquids then teach two different lessons: blessing water is the panic/curse answer, the healing item is the cheap Health top-up.

**Option B — One item (merge).** The two slots are the same liquid. Consequences, all of which break locked numbers unless the user re-locks them:
- If the 20 survives: loadout 200 → **170** (50 + 40 + 60 + 20); 170 ÷ 80 = **2.1 rounds**, not 2.5.
- If the 30 survives: loadout 200 → **180** (50 + 30 + 40 + 60); 180 ÷ 80 = **2.3 rounds**, not 2.5.
- Either way the shop drops to 4 slots unless a new occupant is invented for the empty slot — and no candidate item exists in any file. The "2.5 rounds" lock (numbers §1.3) would need re-locking.

**Why A over B.** B saves nothing and costs a locked loadout total, a locked pacing statement, and a shop slot. A costs one PROPOSED effect line (healing item = +30 Health only) and leaves every locked number untouched. **What changes under each reading:** under A, loadout and shop prices are unchanged; under B, the loadout total, the rounds-to-loadout, and the shop's slot count all change and must be re-locked.

---

## §2. Haunts per night (numbers §6 O-06 / sim OQ-02)

**Status: OPEN. Recommendation: THREE haunts per night (Option A).**

**The readings.** Currency persists only within a party night. 1 haunt/night banks at most 260 per co-op player; 3 haunts/night banks 3 × 260 = **780**.

**Option A — 3 haunts per night (RECOMMENDED).** This is the number the already-locked XP/EC economy is built on:
- EC per night "win every haunt" = 3 × 200 + 100 = **700** (numbers §3.4) — the 3 is in the formula.
- C6 full-night line is "Full night (3 haunts) 100" XP (numbers §3.2).
- Pacing: Level 5 (1,400 XP) at 225 XP/haunt takes 1,400 ÷ 225 = **6.2 haunts ≈ 2 nights**; Level 10 (5,400 XP) takes 5,400 ÷ 225 = **24 haunts ≈ 7–8 nights** — the "≈2 / ≈7 nights" pacing in numbers §3.3 assumes 3 haunts/night.
- At 780 banked per night, a 5× off-class weapon (300) would have been a save-up goal — but 5× is superseded by the locked 3×, so this no longer decides the multiplier. At 3×, an off-class weapon (180) is 180 ÷ 260 = **0.69 haunts** either way.

**Option B — 1 haunt per night.** A night is one haunt and the party re-lobbies. Consequences: the EC "700 per night" line becomes 1 × 200 + 100 = **300**; the full-night XP line (100) pays after every haunt, i.e. per-haunt XP rises 225 → **325**; Level 5 takes 1,400 ÷ 325 = **4.3 haunts ≈ 4–5 nights** instead of ~2. Every per-night figure in numbers §3.2–§3.4 would need re-locking. Shorter sessions, slower meta-progression.

**Option C — 2 haunts per night.** Banks 2 × 260 = **520**; EC win-every-haunt = 2 × 200 + 100 = **500**; Level 5 takes 6.2 haunts ≈ **3 nights**. A middle session length, but it matches no number already in the files — every per-night figure would need re-locking, same as B, for less benefit than A.

**Why A over B/C.** A is the only option that leaves the locked XP/EC numbers standing. B and C are legitimate session-length choices, but each one re-opens the EC-per-night, full-night-XP, and level-pacing locks. **Interaction with L3 pacing:** at 3 haunts/night, L3 (player Level 10, 24 haunts) is ~8 nights in — the slow meta-progression the C6 scale intends. If the user wants L3 reachable in a single night, the level curve — not the haunts-per-night — is the thing to cut (numbers §3.3).

---

## §3. Coin split — per-player or party pool (numbers §6 O-07 / sim OQ-01)

**Status: OPEN. Recommendation: PER-PLAYER split (Option A).**

**The readings.** (A) Shared awards (objective 20, survival 20, boss 50) pay EACH player in full; kill coins pay the killer only (sim A4). (B) ALL coins go into a single party pool, split evenly at the shop.

**Option A — Per-player split (RECOMMENDED).** This is what the sim's arithmetic — and therefore the locked 80/round, 260/haunt anchor — is built on. It preserves the killer's advantage (a stop pays its stopper 10/20) and the traitor's ability to out-earn by fighting. No new arithmetic is needed.

**Option B — Party pool, split evenly.** The ×10 rule kills this option arithmetically. A boss-defeat award of 50 split 4 ways is 50 ÷ 4 = **12.5 coins per player** — not a multiple of 10, not even a whole coin. An objective step of 20 split 4 ways is 20 ÷ 4 = **5** — a whole coin, but not ×10. A 3-player split is worse (50 ÷ 3 = 16.67). To make a pool split work, every shared award would have to be re-priced to a multiple of the player count (e.g. boss 40 or 80 in 4-player, different again in 3-player) — the earning table would stop being one table and become a per-party-size table. The pool also removes the killer's advantage and the traitor's out-earn path, which are the two behavioural levers the economy uses.

**Why A over B.** A keeps the locked anchor and the ×10 rule intact. B breaks ×10 on the two largest shared awards and forces per-party-size pricing. **Recommendation: lock the per-player split as stated in numbers §1.2.**

---

## §4. Hacker discount on off-class prices — scope (numbers §6 O-04 / sim L476, shop file L96)

**Status: OPEN. Recommendation: YES, the discount cuts the off-class price (Option A).**

**Locked:** the discount itself — 1% per second, cap 30%, max 30s (shop file L10, sim L60). **Open:** whether it applies to a price already multiplied 3× off-class.

**Option A — Yes, discount applies to the final (multiplied) price (RECOMMENDED).** The discount is a percentage off the price the player actually pays, applied after the multiplier. Arithmetic (exact, ×10 inputs; the discounted results need not be ×10 — they are percentage results, like affinity):

| Item | Full price | 10s hack (−10%) | 20s hack (−20%) | 30s hack, cap (−30%) | Saved at cap |
|---|---|---|---|---|---|
| Weapon, off-class 3× | 180 | 180 × 90% = **162** | 180 × 80% = **144** | 180 × 70% = **126** | 54 |
| Necklace, off-class 3× | 150 | 150 × 90% = **135** | 150 × 80% = **120** | 150 × 70% = **105** | 45 |
| Sound, off-class 3× | 120 | 120 × 90% = **108** | 120 × 80% = **96** | 120 × 70% = **84** | 36 |
| Blessing water, off-class 3× | 90 | 90 × 90% = **81** | 90 × 80% = **72** | 90 × 70% = **63** | 27 |

At the cap, an off-class weapon drops 180 → **126**, still 126 ÷ 260 = **0.48 haunts** — still a splurge, still not a routine loadout. The prohibitive rule survives: the discount shaves the splurge, it does not dissolve it. The cost is real: 30s standing at the TV merchant, loud, while the house is not paused (during-round) or while the breather timer runs (between rounds).

**Option B — No, discount applies only to own-class prices.** An off-class weapon stays 180 no matter how long the Hacker hacks. The Hacker's discount then saves at most 60 × 30% = **18** (own weapon 60 → 42) and the class's signature move does nothing on the purchase where it would matter most. The 3× rule becomes Hacker-proof, which is a defensible purity reading — but it strands the Hacker discount as an own-class-only coupon.

**Why A over B.** A keeps the Hacker meaningful on the biggest purchase in the game while the 3× rule still does its job (126 is still nearly half a haunt). B makes the discount irrelevant exactly where a player would most want it. **Scope note:** this recommendation covers shop prices only. Whether the discount applies to the mystery box's flat 40 (PROPOSED, numbers §2.2 / mystery-box file) is a separate sub-question — this lane recommends NO (the box is a flat gamble, not a priced item), but it is flagged OPEN in §14 rather than decided here, because the box file is not this lane's to amend.

---

## §5. L2 myth multiplier — do L2 myth D-items take the off-class 3×? (numbers §6 O-03 / sim OQ-12, C4 shop spec)

**Status: OPEN. Recommendation: YES, they take the multiplier (Option A).**

**Option A — Yes (RECOMMENDED).** The rule's wording is "any mythical (pantheon E01–E66) or religious (Level 3 belief D-items) item that is NOT the buying player's own religion costs 3–5×" (shop file L25) — with the multiplier now locked at 3× single. An L2 myth D-item in the rotating weapon spot costs 60 × 3 = **180** off-class, same as any off-class weapon. The L2 tier (130% damage) is a damage tier, not a price exemption: tier and price are different axes, and nothing in the tier lock (C-14) touches price.

**Option B — No, myth items are exempt.** An L2 myth weapon costs 60 off-class — the same as own-class. Myth then becomes the cheap way to gear outside your religion: every player buys myth, nobody pays the prohibitive price, and the 3× rule leaks through its largest hole. The rule would survive only for L3 belief weapons, which are the rarest items in the shop.

**Why A over B.** B guts the rule it excepts. A keeps one rule with no carve-outs. **Recommendation: lock YES — L2 myth D-items take the off-class 3×.**

---

## §6. One XP pool or two (numbers §6 O-11 / sim OQ-11)

**Status: OPEN. Recommendation: ONE XP pool (Option A).**

**Option A — One pool for belief levels and profession tiers (RECOMMENDED).** All XP — C6 lines, performance lines (cap 200/haunt), traitor lines — lands in a single cumulative pool, and both ladders (belief affinity levels, profession tiers) read player Level off that pool. Level 5 (1,400 XP) takes 1,400 ÷ 225 = **6.2 haunts**; Level 10 (5,400 XP) takes 5,400 ÷ 225 = **24 haunts**. Both ladders advance together, which is exactly what the locked gates assume: belief L2/L3 and profession T2/T3 all ride player Levels 5/10 (numbers §3.3).

**Option B — Separate pools (belief XP vs profession XP).** Each ladder needs its own 1,400 / 5,400 XP. If XP is split between the pools, haunts-to-Level-5 doubles: 6.2 → **~12 haunts per ladder** (and a player must choose which ladder each haunt feeds, or each haunt pays half to each). If XP is duplicated to both pools, the pools are one pool with extra bookkeeping. Either way the locked pacing ("L5 ≈ 6 haunts, L10 ≈ 24 haunts") breaks for at least one ladder.

**Why A over B.** The locked gates already assume one level. Two pools either double the grind or duplicate the accounting. **Recommendation: lock one XP pool.** (EC stays a separate currency — never mix XP and EC, numbers §3.1 — and coins stay in-night only. One pool means one *XP* pool, not one currency.)

---

## §7. Solo premium — solo 130/round vs co-op 80 (numbers §6 O-23 / sim OQ-04)

**Status: OPEN. Recommendation: KEEP the premium (Option A).**

**Option A — Keep 130/round, 390/haunt (RECOMMENDED).** The premium is 130 − 80 = **50** per round, and 390 − 260 = **130** per haunt; solo earns 390 ÷ 260 = **1.5×** co-op. It is the solo compensation for R3 being hard alone, and it is earned, not gifted: solo faces 5 enemies in R1 (vs 2 per player in co-op) and 15 in R2 (vs 6 per player) — 2.5× the stops per player — and a 100-HP solo boss with no teammates to revive them, share objectives, or split the room. Pacing under A: full loadout 200 ÷ 130 = **1.5 rounds** (vs 2.5 co-op); an off-class weapon 180 ÷ 130 = **1.4 rounds**. Solo gears faster because solo *fights* more per round; the shop prices do not change.

**Option B — Cut solo to party pace (80/round, 260/haunt).** Two ways to do it, both with costs: (i) pay solo stops less (e.g. stop 10 → 10 is already the floor; a cut would need non-×10 values or fewer paid stops); (ii) cut solo spawns to the co-op rate (2/6 per player instead of 5/15), which makes solo R1/R2 emptier and removes the very pressure the solo premium compensates for. Either way the solo haunt stops being a solo haunt and becomes a co-op haunt with one player — and R3 alone at co-op pay is the hardest version of the game at the lowest pay.

**Option C — Raise the premium.** No evidence supports it: 1.5× already matches the 2.5× stop load once the missing teammates' shared awards (objective 20, survival 20, boss 50 — all paid EACH player in co-op, and paid once to the solo player) are accounted for. Solo's per-round 130 already includes every shared award once; co-op's 80 includes them once per player. There is no gap left to close.

**Why A over B/C.** A matches pay to the work solo actually does. B either breaks ×10 or empties the solo haunt. **Recommendation: lock the solo premium as proposed in numbers §1.1.**

---

## §8. Traitor steal amounts (numbers §6 O-24 / sim OQ-08)

**Status: OPEN. Recommendation: steal moves 20 coins; item-steal win stays 3 items; hidden slot blocks 1 steal per haunt; traitor stops pay the traitor only; haunt-side win pays 50.**

**What is already fixed.** The steal mechanic exists (multi-use spec §3d, verified): the traitor may steal an item by standing at the same node as a player for **5s** silently (DRAFT); the victim's phone shows the item fading — they know something is there, not what. The traitor wins by stealing **3 items** (DRAFT). A hidden-slot item cannot be stolen. The traitor's extra income is a **20-coin** secret objective per round in R1/R2, **0 in R3** (numbers §1.2). Steals MOVE coins rather than creating them (sim OQ-08). Performance cap 200 XP/haunt and T-04 cap 50/haunt are LOCKED (numbers §3.5).

**Sub-question 1 — How many coins does a traitor steal per successful steal?**
- **Option A — 20 coins (RECOMMENDED).** One objective-step value (20), ×10, and exactly the traitor's secret-objective rate — a steal is worth one secret objective. The victim loses 20, the traitor gains 20; no coins are created. Three coin-steals (3 × 20 = **60**) equal one own-class weapon (60) — a meaningful haul, not a bankroll.
- **Option B — 10 coins.** One stop value. Three steals = 30 — barely a blessing water. Too small to matter against the 5s exposure (standing at the victim's node, silently, while the house is live).
- **Option C — 50 coins.** One boss-defeat value. Three steals = 150 — more than half a haunt's pay, for standing still. Too large; it would make stealing, not fighting, the traitor's best income.

**Sub-question 2 — Does the hidden slot block 1 steal per haunt or 1 per round?**
- **Option A — 1 steal per haunt (RECOMMENDED).** The hidden slot holds one item (multi-use spec: one hidden slot in worn clothing); it protects that item once per haunt — after the traitor's blocked attempt, the slot's protection is spent for the haunt (the item stays hidden, but the traitor knows where it is). Per-round blocking would make one hidden item near-immunity across a 3-round haunt.
- **Option B — 1 steal per round.** The same item re-protects every round. Stronger, but it turns the hidden slot into a permanent safe for the game's most stealable item.

**Sub-question 3 — Does a haunt-side win pay the flipped traitor coins?**
- **Option A — Yes, 50 (RECOMMENDED).** Symmetry with the hero win: boss defeated / finishing move pays **50 to EACH surviving player** (numbers §1.2). A flipped traitor on the winning haunt side receives 50, the same as a hero on a winning hero side. It is ×10, it uses an existing line, and it gives the flipped traitor a reason to play the haunt side rather than idle after the flip.
- **Option B — No, winning is its own reward.** The flipped traitor earns 0 for the haunt-side win (their R3 pay is already 0 by the locked structure). Cheaper, but it leaves the flipped traitor with no coin reason to help the haunt win — and a traitor who has flipped has already lost their secret-objective income.

**Sub-question 4 — Traitor stop share: ÷4 or traitor-only?**
- **Option A — Traitor-only (RECOMMENDED).** A traitor's stop pays the traitor 10 (weakness 20), exactly like a hero's stop pays its stopper. The ÷4 reading is arithmetically dead: 10 ÷ 4 = **2.5 coins** — not ×10, not even a whole coin. There is no ÷4 split that survives the ×10 rule.
- **Option B — ÷4.** Rejected on the arithmetic above; included only so the rejection is on the record.

**Net traitor economy under the recommendations:** R1/R2 secret objective 20/round + stops at 10/20 (traitor-only) + up to 3 item-steals toward the win condition + coin-steals moving 20 per success + haunt-side win 50 if the haunt side wins. R3 pay stays 0 for secret objectives (locked structure); the traitor is richer going into R3 and poorer coming out of it (numbers §1.1).

---

## §9. Roamer earnings (numbers §6 O-25 / sim OQ-05)

**Status: OPEN. Recommendation: MATCH swarm pay with one extra R2 objective step (Option A).**

**The gap.** A roamer/killer haunt's R2 is 1 roamer + supporting in waves, not 6 swarm per player. R2 stops fall from ~14 to ~6–8 per party, which is **−40 to −60 party ÷ 4 = −10 to −15 per player in R2** (sim §9). The roamer is a normal-monster 100 HP (DRAFT, per-haunt override) paying the same 10/20 per stop, and objective/survival pay does not change — so the shortfall is the whole gap, roughly −4% to −6% of a haunt.

**Option A — Add one objective step in R2, paying 20 to EACH player (RECOMMENDED).** A roamer haunt's R2 carries one extra objective step on the existing earning line (objective step 20 EACH player, numbers §1.2). Net per player: −10 to −15 (lost stops) + 20 (extra step) = **+5 to +10 vs a swarm haunt** — a slight overpay of 5–10 coins, accepted as the price of using an existing line instead of inventing a new one. No new mechanic, no new price, ×10 throughout. The extra step should be a roamer-flavoured objective (e.g. find the killer's lair, cut the phone line) — the haunt file names it; this lane only prices it.

**Option B — Accept the shortfall (earning less is the price of a quieter haunt).** A roamer haunt pays 260 − 10 to 15 = **245–250 per player per haunt**, and the average round falls 80 → ~77. Nothing breaks: every own-class item stays under one round's pay (weapon 60 < 77). The cost is feel, not arithmetic — slasher players gear ~5% slower for a haunt that is already scarier per minute, and the shop's "2.5 rounds to a loadout" becomes ~2.6 rounds on roamer haunts only.

**Why A over B.** The gap is small enough that either works, but A keeps one economy: every haunt pays ~260, and no haunt type needs its own pacing footnote. B creates a two-speed economy over 10–15 coins. **Recommendation: lock Option A.** (If the user prefers B, the only change is deleting this section's extra step — the rest of the economy is untouched.)

---

## §10. Draft resources — Steps / Keys / Sigils (numbers §6 O-28 / sim OQ-09, A10)

**Status: OPEN. Recommendation: CUT all three as currencies (Option A).**

**The readings.** The Blue Prince adaptation proposes Steps (1 per new room), Keys (open a locked door), Sigils (draft a rare/haunted room), Coins, and Sanity as the horror dial. The sim assumes none of them are currency (sim A10).

**Option A — Cut Steps, Keys, and Sigils as currencies (RECOMMENDED).** None of the three exists as a spendable resource. Doors, keys, and rare rooms — if a haunt file needs them — are handled by found items and haunt rules (the same way the Reshuffle Door Token is found, not bought — see §12), not by a second currency column. Consequences: the shop keeps its single price list; movement between rooms is never a coin sink; earnings never have to rise to match a movement tax. The token's DRAFT cost of "1 use + 1 Step + noise" (sim OQ-17) becomes **1 use + noise** if Steps are cut — see §12.

**Option B — Keep Keys/Sigils as found items, cut Steps.** Keys open locked doors and Sigils draft rare rooms, but both are found in the world, never bought, never counted as currency. Steps (1 per new room) are cut entirely — the game has no step budget. This keeps the Blue Prince flavour without a second economy. Cost: two more found-item types for haunt files to place and the Director to track.

**Option C — Make Keys/Sigils buyable with coins.** The shop needs a second price list, and every price on it must be ×10 and must not break the 80/round anchor (a Key at 20 = 0.25 rounds; a Sigil at 30–40 = 0.38–0.5 rounds — both PROPOSED here only to show the shape, not recommended). If Steps are buyable, movement becomes a coin sink and the §1 earning table must rise to match — the whole economy re-opens.

**Why A over B/C.** The game already has three currencies (coins in-night, XP persistent, EC persistent — numbers §3.1) and a full shop, pawn, and crafting economy. A fourth, fifth, and sixth resource buy complexity the sim's arithmetic never needed. B is the fallback if a haunt file genuinely needs a locked door; C re-opens the economy. **Recommendation: lock Option A; if a future haunt file needs a locked door, revisit as Option B for that haunt only.**

---

## §11. Kid/family tier pricing (numbers §6 O-29 / sim OQ-14)

**Status: OPEN. Recommendation: ONE price for all tiers (Option A).**

**The readings.** The sim is priced at max intensity (adult tier). Kid/family tiers have fewer enemies and a gentler boss, so their earnings fall. Do their shop prices fall with them, or does one price hold for all tiers?

**Option A — One price for all tiers (RECOMMENDED).** Necklace 50 / blessing water 30 / sound 40 / weapon 60 / healing item 20, every tier (USER-LOCKED prices, numbers §2.1). Kid/family players simply earn slower and buy slower — which fits a gentler tier: the economy difference *is* part of the difficulty difference. Worked: if a kid-tier R2 pays ~50 instead of 100 (fewer enemies, same 10/20 per stop), a full loadout (200) takes 200 ÷ ~65 ≈ **3 rounds** instead of 2.5 — slower, not unreachable. No table is re-priced, no tier needs its own shop.

**Option B — Tiered prices (kid/family cheaper).** The ×10 rule blocks the natural version of this: halving the prices gives 25 / 15 / 20 / 30 / 10 — and **25 and 15 are not multiples of 10**. A tiered table that respects ×10 would need a different scale (e.g. −10 per item: 40 / 20 / 30 / 50 / 10 — all ×10, but an arbitrary −10 with no basis in the earnings gap). Any tiered table is a second locked price list to maintain, and the kid tier's earnings gap is not a fixed ratio — it varies by haunt — so no single discount tracks it.

**Why A over B.** B's obvious form breaks the locked ×10 rule, and its ×10-compliant form is arbitrary. A keeps one shop and lets slower earnings do the work. **Recommendation: lock one price for all tiers.** (If kid-tier earnings ever fall so far that a loadout is unreachable in a night, the fix is a kid-tier earning floor — e.g. objective steps pay the same 20 in every tier — not a second price list. That floor is PROPOSED here as the fallback, not the rule.)

---

## §12. Reshuffle Door Token price (numbers §6 O-30 / sim OQ-17)

**Status: OPEN. Recommendation: FOUND, not bought — 0 coins (Option A).**

**The readings.** The token costs 1 use + 1 Step (DRAFT) + noise. The sim assumes the token is FOUND, not bought. Sim OQ-17 floats 20–30 coins as a hypothetical buy price.

**Option A — Found, not bought: 0 coins (RECOMMENDED).** The token is found in the world (like light, which is found, not sold — numbers §2.3). Its cost stays 1 use + noise (+ 1 Step only if Steps survive §10 — under this lane's §10 recommendation they do not, so the cost is 1 use + noise). A found token is a roguelite gift, not a purchase decision, and it costs the shop nothing: no new slot, no new price, no interaction with the 80/round anchor.

**Option B — Buy at the shop for 20.** One healing item's price (20 = 0.25 co-op rounds). A real roguelite decision: re-roll a bad room vs save for a weapon. Cost: a sixth shop slot or a rotating token spot, and the token becomes a coin sink that competes with the healing item at the same price.

**Option C — Buy at the shop for 30.** One blessing water's price (30 = 0.38 co-op rounds). A heavier decision than B — the token now competes with the Sanity/cleanse answer. Same structural cost as B (new slot/spot), steeper price.

**Why A over B/C.** The token's job is to fix a bad draft, and a bad draft is already a punishment — charging 20–30 coins for the fix taxes the unlucky. If the user wants a coin sink for re-rolls, B (20) is the price to lock, not C: 20 is the cheapest shop line and the smallest distortion. **Recommendation: lock Option A (found, 0 coins).**

---

## §13. O-18 build rule + level-up (numbers §6 O-18 / §4.1 — Health/Sanity and sanity rates LOCKED; build rule + level-up still PROPOSED)

**Status: PROPOSED. Recommendation: LOCK as proposed below.**

**What is already locked (numbers §4.1, USER-LOCKED 2026-11-10):** Health 100, Sanity 100, Might/Agility/Knowledge party mean 5, sanity rates darkness −10 per 30s / light +10 per 30s. **What is still PROPOSED:** the build rule and the level-up. This section recommends locking both as written in numbers §4.1, with one flag (see below).

**Build rule (PROPOSED — recommend LOCK):** base **4** in each stat for every player, then **+2** to the stat your Profession favours, **+1** to the stat your Belief favours, **−1** to the stat your Profession is bad at (never below 2). Worked examples (numbers §4.1):
- Lawyer: Knowledge 4 + 2 = **6**; Agility 4 − 1 = **3**; Might 4 (+ belief +1 if applicable) = **4–5**.
- Hacker: Knowledge 4 + 2 = **6**; Might 4 − 1 = **3**.
- Gymbro / Personal Trainer: Might 4 + 2 = **6**; Agility 4 + 1 = **5**.
- A player's three stats total 4 + 4 + 4 + 2 + 1 − 1 = **14**; party mean 14 ÷ 3 = **4.67**, rounding to the stated mean of 5 — the build rule and the mean-5 statement are consistent within rounding. Starting range: favoured stat 6, weak stat 3, everything else 4–5 — inside the stated 2–10 range, typical start 3–7.

**Level-up (PROPOSED — recommend LOCK):** **+1 to one stat, chosen by the player, max 10.** Stats reset each party night; XP / memories persist (numbers §4.1). A +1 per level-up is a single ×10-adjacent step on a 2–10 integer scale — no fractional stats ever arise. At max 10, the strongest a stat can get is 10; the +2% melee hit per Might point (numbers §4.3) caps at +20%, inside the 5–95% clamp.

**FLAG — Karen example needs a fix (not a lock, a correction).** Numbers §4.1 writes "Karen = Health +2, Might +1". Health is flat 100, not a 2–10 stat — a +2 to Health has no meaning on the stat scale. The example as written cannot be built. PROPOSED fix, for the user or the class lane to confirm: Karen = **Might +2, Agility +1** (the stay-at-home-mum who carries everything) — or name a different +2 stat. Do not lock the Karen line until the +2 stat is named. This does not block locking the build rule itself.

---

## §14. O-32–O-34 — file fixes (list them exactly; none is a user lock)

These are corrections to files, not decisions for the user. Listed exactly as in numbers §6.

- **O-32 — C6 curve L11 typo.** Roguelite file L90: L10 **5,400** → L11 **5,500** (+100) → L12 **6,600** (+1,100). Every other step from L5 on is +1,100–+1,700; the L10→L11 step of +100 breaks the pattern. **Fix:** verify with the roguelite lane; probable value **6,500** (5,400 + 1,100). Not a user lock — a file fix. **Effect if uncorrected:** Level 11 costs 100 XP after Level 10 — a free level that breaks the pacing in numbers §3.3 (L10 ≈ 24 haunts; L11 would be ≈ 24.4 haunts instead of ≈ 29).
- **O-33 — Shop-file stale wording.** The shop file still writes the affinity boost as "+10% duration and uses (LOCKED)" / "+20%/+30% duration and uses (DRAFT)" in its summary table (L31–L33) and every per-religion table, and Part B L357 still poses the "L1 +10% on 2 uses = 2.2 uses — round up, round down, or track fractions?" question as open. Both contradict the locked integer-uses rule (numbers §5.1: uses 3, +1 per affinity level; the % applies to duration and damage, never to uses). **Fix:** sweep the wording when the shop file is next edited — "duration and uses" → "duration and damage", and close the Part B L357 question as answered by the lock. Not a user lock — a file fix.
- **O-34 — Hacker discount label.** LOCKED in the shop file (L10) and the sim (L60) — 1% per second, cap 30%, max 30s — but labelled DRAFT in the boss file (L34). **Fix:** the lock stands; the boss file's label is stale and should read LOCKED when the boss file is next edited. Not a user lock — a file fix.

---

## Appendix — §6 leftovers not in the lane brief, worked so §6 has no unaddressed row

### A-1. Haunt-complete bonus coins (numbers §6 O-08 — XP 100 LOCKED, coins 0 still OPEN)

**Recommendation: KEEP coins 0 (Option A).** The boss-defeat 50 IS the completion pay (numbers §1.2); a separate bonus double-counts the win. **Option B — pay 50 coins on completion:** a haunt rises 260 → **310** (+19.2%), the average round rises 80 → 310 ÷ 3 = **103.3**, and the loadout (200) falls 2.5 → **1.9 rounds**. Every §1.3 ratio moves ~20%. The 0-coin reading keeps the locked anchor exact; 50 coins is a legitimate "win feels rewarding" choice, but it is a re-price of the anchor, not a bonus on top of it. **Recommendation: lock coins 0.**

### A-2. Currency name (numbers §6 O-22)

**Recommendation: N-02 "Nightmares" — do NOT lock here (the roguelite lane's call).** Carried from numbers §3.1: N-02 is horror-flavoured, unused elsewhere, short, instantly understood. N-01 Scares is ruled out (collides with the scare mechanic). The other options (N-03 Ectoplasm; N-04 Soul Coins; N-05 Hauntings; N-06 MOM Bucks; N-07 Courage; N-08 keep EC) stay open alternatives. This lane repeats the recommendation only; the lock belongs to the roguelite lane.

### A-3. Objective steps per round (numbers §6 O-26 / sim OQ-06)

**Recommendation: 3 pieces of evidence = 3 steps at 20 each = 60 (Option A).** The sim assumes 1 objective step per round in R1/R2 (A5). A Ritual/Banish/Proof haunt needing 3 pieces of evidence is three steps of work, so it pays three steps: 3 × 20 = **60 coins to EACH player** across the haunt (vs 20 for a single-objective haunt). **Option B — 1 haunt objective at 20 total:** the three pieces together pay 20 — each piece is worth 20 ÷ 3 = **6.67 coins**, which breaks ×10 and underpays a longer objective. **Why A:** A uses the existing line at its existing value; B invents a fractional split. The answer moves R1/R2 pay by up to 40 coins per player (60 − 20 = 40) — the largest single swing in this file, which is why it is stated plainly. **Recommendation: lock Option A.**

### A-4. Profession passive income (numbers §6 O-27 / sim OQ-07)

**Recommendation: NO profession passive pays coins (Option A).** The sim excludes ALL passive income, and this lane recommends keeping that exclusion. Cashier, Accountant, Investor, and CEO stay non-monetary passives. The CEO mechanic ("eats from all other professions") is OPEN and is **not invented here** — no mechanic, no number, no earning line. **Option B — some passives pay coins:** any passive that pays coins needs its own earning line in numbers §1.2, and the line must be ×10 and must not stack with the killer's advantage (a passive that pays while the player hides would pay for not playing). Until the CEO mechanic is specified by the user, there is nothing to price. **Recommendation: lock Option A (no passive coin income).**

### A-5. Boss milestone frequency (numbers §6 O-31 / sim OQ-18)

**Recommendation: ONCE per haunt, first drop only (Option A).** The milestone — 50 damage in 5s = 2s stun, paying **10 coins to EACH player** (numbers §1.2) — pays once per haunt, in R3. **Option B — every drop pays 10:** if a boss can be dropped more than once (A2 Returning Killer: every return faster/louder, one tier higher), each drop pays 10. Two drops = 20, three = 30 — a boss that keeps returning becomes a coin farm, and the milestone stops being a milestone. **Why A:** the milestone is a once-per-haunt line by construction; repeat drops are already rewarded by the stops and the win. **Recommendation: lock Option A.**

---

## OPEN QUESTIONS

Everything below is a decision for the user. Nothing here is locked by this file.

1. **O-05 — Blessing water vs healing item:** one item or two? This lane recommends TWO (§1, Option A), with the healing item defined as +30 Health only, 1 use, 20 coins (PROPOSED effect). If the user merges them, state which price survives (20 → loadout 170; 30 → loadout 180) and what occupies the freed shop slot.
2. **O-06 — Haunts per night:** 1, 2, or 3? This lane recommends 3 (§2, Option A) — the number the locked XP/EC economy is already built on. A 1- or 2-haunt night re-opens the EC-per-night (700), full-night XP (100), and level-pacing (≈2 / ≈7 nights) locks.
3. **O-07 — Coin split:** per-player or party pool? This lane recommends per-player (§3, Option A). A pool split pays 50 ÷ 4 = 12.5 on the boss award and breaks the ×10 rule.
4. **O-04 — Hacker discount scope:** does the 1%/s (cap 30%) discount cut the 3× off-class price? This lane recommends YES (§4, Option A): off-class weapon 180 × 70% = 126 at the 30s cap. Sub-question: does the discount apply to the mystery box's flat 40? This lane suggests NO but does not decide it.
5. **O-03 — L2 myth multiplier:** do L2 myth D-items take the off-class 3×? This lane recommends YES (§5, Option A): off-class myth weapon 60 × 3 = 180.
6. **O-11 — XP pools:** one pool or two? This lane recommends ONE (§6, Option A). Separate pools double haunts-to-Level-5 (6.2 → ~12 per ladder).
7. **O-23 — Solo premium:** keep 130/round (390/haunt, 1.5× co-op) or cut to party pace? This lane recommends KEEP (§7, Option A).
8. **O-24 — Traitor economy:** (a) coin-steal amount — this lane recommends 20 (§8, Option A); (b) hidden slot blocks 1 steal per haunt or per round — recommends per haunt; (c) haunt-side win pay for the flipped traitor — recommends 50; (d) traitor stop share — recommends traitor-only (÷4 pays 10 ÷ 4 = 2.5, which breaks ×10).
9. **O-25 — Roamer earnings:** match swarm pay with one extra R2 objective step (+20 EACH player) or accept the −10 to −15 shortfall? This lane recommends MATCH (§9, Option A).
10. **O-28 — Draft resources:** cut Steps/Keys/Sigils as currencies, keep as found items, or make buyable? This lane recommends CUT all three as currencies (§10, Option A). If Steps are cut, the token's DRAFT cost becomes 1 use + noise.
11. **O-29 — Kid/family pricing:** one price for all tiers or tiered prices? This lane recommends ONE price (§11, Option A). Halving the prices gives 25/15, which breaks the ×10 rule.
12. **O-30 — Reshuffle Door Token:** found (0 coins) or bought at 20 or 30? This lane recommends FOUND (§12, Option A).
13. **O-18 — Build rule + level-up:** lock base 4 +2/+1/−1 and level-up +1 (max 10) as proposed (§13)? And what is Karen's +2 stat — the numbers §4.1 example writes "Health +2", but Health is flat 100, so the +2 stat needs naming before that example can be locked.
14. **O-08 — Haunt-complete bonus coins:** keep 0 or pay 50 (haunt 260 → 310, loadout 2.5 → 1.9 rounds)? This lane recommends 0 (Appendix A-1).
15. **O-22 — Currency name:** N-02 "Nightmares" or another option? Recommendation carried (Appendix A-2); the lock belongs to the roguelite lane.
16. **O-26 — Objective steps:** 3 pieces of evidence = 3 steps at 20 each (60) or 1 objective at 20 total? This lane recommends 3 × 20 = 60 (Appendix A-3).
17. **O-27 — Profession passive income:** any passive pays coins? This lane recommends NONE (Appendix A-4). The CEO mechanic stays OPEN and uninvented.
18. **O-31 — Boss milestone frequency:** once per haunt or every drop? This lane recommends once per haunt, first drop only (Appendix A-5).
19. **O-32–O-34 — File fixes (not user locks):** C6 curve L11 probable typo 5,500 → 6,500 (verify with roguelite lane); shop-file "duration and uses" wording sweep + close Part B L357; boss-file Hacker-discount label DRAFT → LOCKED. Listed exactly in §14.
20. **Re-run trigger (carried, not a question):** the Pixel 10 playtest. No rate in this file is measured — stop rates, weakness share, and hit rate are DRAFT assumptions. Replace them with measured rates and re-run the §1 economy tables; the shop prices hold as long as every own-class item stays under one round's pay.

## File history

- 2026-11-10: written as gap lane L12 (numbers leftovers) in the gap-filling wave. Works numbers-economy-fleshed-20261110.md §6 rows left open by the 2026-11-10 numbers lock (O-03–O-07, O-11, O-23–O-31, O-18 build rule + level-up, O-32–O-34), plus appendix coverage of O-08, O-22, O-26, O-27, O-31 so no §6 row is unaddressed. No masters edited. No PDF regenerated. All recommendations PROPOSED; all user locks cited to their source file and section.
