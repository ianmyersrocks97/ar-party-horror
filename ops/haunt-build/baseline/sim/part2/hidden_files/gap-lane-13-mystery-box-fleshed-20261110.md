# Mystery Box — Fleshed Spec (Lane L13, gap-filling wave)

**Date:** 2026-11-10. **Status: DRAFT — nothing in this file is user-locked unless marked LOCKED with its source.** Lane L13 fleshes the seven open questions (OQ-MB-01–07) from `mystery-box-20261110.md` into a build-ready spec. It does NOT edit any master file. Every number is marked **LOCKED** (cite file + section) or **PROPOSED** (this file's recommendation, with reasoning). Conflicts are recorded in the OPEN QUESTIONS section at the end, not silently picked.

**Sources read in full:** `mystery-box-20261110.md` (10 sections, OQ-MB-01–07); `numbers-economy-fleshed-20261110.md` (§1–§2, economy anchor + shop prices + pawn formula); `religion-levels-affinity-shop-20261109.md` (shop rotation, 3× rule, BAAL-lance/Hacker access); `common-items-catalogue-20261109.md` (COM-01–COM-84, E31–E66); `weapons-master-20261109.md` (40 belief weapons, all L3); `item-buff-table-full-200-20261109.md` (D01–D200 + D294); `item-combining-crafting-20261110.md` (§6.1, §10 OQ-C08); `haunts-combat-stats-rules-20261109.md` (§6.5 channels, L127 inventory); `multi-use-items-combos-20261110.md` (§3e hidden slot, §3i pawn); `tv-app-postgame-20261110.md` (§3 merchant shelf, shop window, alien lines); `decisions-20261110-user-locks.md` (§Z).

**Locked rules honoured (not re-decided here):** ×10 rule; damage tiers C-14 (Basic 100% / Mythology 130% / Religious 150% / 180% on religious match, tier follows weapon level); combos Reading A (same-sect 200%, other-sect 170%, myth/crime 150% LOCKED); crafting spec §10 all 25 questions RESOLVED; uses ≠ durability (buff-table uses base 1–3 +1/level; weapons-master durability 10/20/30); sound stun 3s LOCKED; Freeze spell 3s LOCKED; NO animated/CG hands; NO move-speed change ever (C-13); NO physical items; NO prayer texts; reading-only sacred texts never weapons; satire rule; shop prices 50/30/40/60/20 LOCKED, off-class 3× single LOCKED, pawn formula 50% rounded down to nearest 10 + spent 10 flat + gold +10 LOCKED; XP scale C6/roguelite with gates Level 5/10 LOCKED; gun/boss damage 20 LOCKED; boss HP 200/solo 100 LOCKED; stun 50 dmg in 5s = 2s LOCKED; tier × affinity tier-first then affinity multiplicative exact LOCKED; Health/Sanity 100 LOCKED; L2/L3 affinity +20%/+30% LOCKED; TV-room layout USER-LOCKED (box left, shop corner, table right, L-formation); box mechanic USER-LOCKED, cost 40 PROPOSED.

---

## §0. Verification log — four corrections to `mystery-box-20261110.md`

These are errors or gaps in the source file, stated first so nothing downstream re-inherits them.

- **V-01 — The pool is NOT ~130 items (weapons ~90, items ~40).** The weapons master contains **40 rows** (01M–20P, 20 beliefs × melee + projectile), and **every one of them is a Level 3 belief weapon** (weapons-master L10: "Every weapon in this file is belief-owned, therefore Level 3"). The box pool excludes L3 belief weapons (mystery-box §2), so the weapons-master contribution to the pool is **zero**, not ~90. The real weapon pool is the COM weapons only. Recomputed pool (§1): **75 items** (40 weapons + 35 items), not ~130. The "~90 weapons" figure has no source anywhere in the files and is discarded.
- **V-02 — The EV math is wrong with it.** "Hitting one specific off-class L2 weapon ~1 in 130 per use, ~5,200 coins expected" (mystery-box §5) becomes **~1 in 75 per use, 3,000 coins expected** on the recomputed pool (§2). The conclusion (flat 40, no 3×) survives the correction — the box is still ~17× the shop price for a targeted weapon — but the numbers in §5 are superseded.
- **V-03 — §2 contradicts itself on own-religion weapons.** Mystery-box §2 says both "ALL weapons in the weapons master EXCEPT Level 3 belief weapons" AND "Own-religion weapons CAN come out of the box — that is the best outcome (your own weapon for 40 instead of 60)." A player's own-religion weapon IS a Level 3 belief weapon (weapons-master L10). Both sentences cannot be true. §4 keeps the L3 exclusion and strikes the second sentence as written, with a Level-10 option that would make it true later (see OPEN Q-03).
- **V-04 — The "L3 weapons are earned by leveling" rationale has no locked source.** No file gates weapon *ownership* by player level. The C6 Level 5/10 gates (LOCKED, numbers file §3.3) gate affinity/uses and L3 weapon-*combo recipes*, not the weapons themselves, and the shop rotation pool is ANY weapon (LOCKED, shop file L9) with no level gate on the rotating spot. The weapons-master "alternative unlock reading" (weapon levels unlock by beating a genre 3 rounds in a row) is explicitly NOT implemented. The L3 exclusion therefore rests on **price** grounds (40 vs 180 off-class), not on a level gate. §4 says so plainly.
- **V-05 — New finding: the money-item loop.** COM-20 Satchel of Gold Coins and Jewels pays **+50 coins** (catalogue §(b)). If money items are in the box pool, a 40-coin box use can return a +50-coin item — a repeatable +10-coin profit per cycle, i.e. a money printer. COM-17 (+20) and COM-18 (+30 over a haunt) are net losses and COM-19 is debt (+30 now, repay 40), so only COM-20 breaks the economy, but the clean rule is to exclude all four money items (§1). This exclusion is new in this file (PROPOSED).
- **V-06 — New finding: COM-weapon pawn values are undefined.** The pawn-first mitigation in mystery-box §3 ("a 60 weapon pawns for 30") only prices shop-slot weapons (numbers file §2.4 computes pawn for the 5 shop slots + combined items). COM weapons have no shop price anywhere, so the locked pawn formula (50% of shop price, rounded down to nearest 10) cannot be computed for them. Until COM shop prices exist, a box-drawn COM weapon has no defined pawn value. See OPEN Q-06.

---

## §1. The pool, recomputed (PROPOSED — replaces mystery-box §2 counts)

Uniform random draw by the Director (host authoritative), from one combined pool. Counts are taken from the files, not estimated.

### 1.1 Weapons in the pool: 40

| Source | Count | What |
|---|---|---|
| COM-21–COM-29 (historical myth weapons, L2 Mythology 130%) | 9 | Khopesh, Gladius, Katana, War Hammer, Macuahuitl, Kanabo, Dory Spear, Pilum, Trident |
| COM-30–COM-31 (basic guns, L1 Basic 100%) | 2 | Regular Glock, Basic 5-Shot Revolver |
| COM-32–COM-39 (basic melee, L1 Basic 100%) | 8 | Hammer, Baseball Bat, Kitchen Knife, Crowbar, Wrench, Frying Pan, Wooden Plank, Screwdriver |
| COM-44–COM-63 (more basic weapons, L1 Basic 100%) | 20 | Poker through Glass Bottle (broken) |
| COM-84 Fire Torch (10 damage as a burning stick) | 1 | Counted as a **weapon** for pool purposes (damage-first item; it is also the fire source for the Fire Hammer, crafting C15). Its light effect does not make it a light item for the exclusion below. |
| Weapons master (01M–20P) | **0** | All 40 are L3 belief weapons — excluded in full (§4). |
| **Total weapons** | **40** | 9 × L2 Mythology + 31 × L1 Basic |

### 1.2 Useful items in the pool: 35

| Source | Count | Exclusions applied |
|---|---|---|
| COM-01–COM-16 (consumables) | 14 of 16 | Excluded as light: COM-02 Battery, COM-16 Candle (light — found in the world, never sold; mystery-box §2, shop file §2.3). |
| COM-17–COM-20 (money items) | **0 of 4** | Excluded in full (V-05): COM-20 is a +50-coin money printer at a 40-coin box price; the other three are net-loss/debt items that should never be a "prize". |
| COM-40–COM-43 (basic items) | 2 of 4 | Excluded as light: COM-40 Flashlight, COM-41 Glow Stick. Kept: COM-42 Notebook & Pen, COM-43 Earplugs. |
| COM-64–COM-83 (more basic useful items) | 19 of 20 | Excluded as light: COM-66 Plug-in Nightlight, COM-70 Matches. COM-84 is counted as a weapon above, not here. |
| **Total useful items** | **35** | |

### 1.3 What is NOT in the pool

- **All 40 weapons-master belief weapons (L3)** — §4.
- **The Block Glock (21P)** — L3 belief gun (weapons-master L272; LOCKED Level 3, never crime-tied). Excluded with the other L3 weapons; §4 gives the Level-10 option.
- **Light items** (COM-02, COM-16, COM-40, COM-41, COM-66, COM-70) — found in the world, never sold (shop file §2.3; mystery-box §2).
- **Money items** (COM-17–COM-20) — V-05.
- **Spent items (0 uses)** — never given (mystery-box §2).
- **Pantheon E-items (E31–E66, 36 items)** — NOT in the pool as written. The mystery-box §2 pool is "weapons + useful/common items" and its "~40 useful items" matches the COM useful count (§1.2), so E-items were never counted in it. Whether E-items should enter the pool is OPEN Q-02 (§2.5).
- **D-items (belief items, D01–D294)** — NOT in the pool as written. They are belief items, not common items, and the 40 that are weapons are already excluded as L3. The non-weapon D-items (casting items, medallions, liquids) are not "common items" and do not enter. Flagged in OPEN Q-02 alongside E-items.
- **Any weapon the player already carries** (loadout + bag) — the box never gives a duplicate weapon (mystery-box §2, unchanged). The Director excludes carried weapons from the draw before picking, so there is no re-roll and no wasted use. Items may duplicate (two bandages is fine).
- **COM-50 spray** — the fire-extinguisher spray is a separate effect with no item row yet (catalogue §(g), USER-LOCKED split; effect/name TBD by the user). It cannot enter the pool until it has a row. Noted, not invented.

### 1.4 Pool totals

| Pool | Count | Share of a uniform draw |
|---|---|---|
| Weapons | 40 | 53.3% |
| Useful items | 35 | 46.7% |
| **Total** | **75** | 100% |

The pool shrinks slightly as the player carries weapons (carried weapons are excluded): a player carrying 3 weapons draws from 72, not 75. The effect on any single probability is under 0.1 percentage points and is ignored in the headline EV (§2) — the exact per-draw pool size is computed by the host at draw time.

---

## §2. OQ-MB-01 — Off-class rule: flat 40, no 3× (PROPOSED — recommendation CONFIRMED, numbers CORRECTED)

**Recommendation: the box does NOT respect the shop's 3× off-class rule. Flat 40 coins, regardless of what comes out.** This confirms mystery-box §5's recommendation; only its arithmetic is corrected (V-02).

### 2.1 The corrected expected-value math (pool 75, uniform draw, cost 40/use)

| Quantity | Value | How |
|---|---|---|
| P(one specific item per use) | 1/75 ≈ **1.33%** | Uniform over 75 |
| Expected uses to hit one specific item | 75 | 1 ÷ (1/75) |
| **Expected gross cost to hit one specific item** | **75 × 40 = 3,000 coins** | |
| In co-op rounds (80/round, LOCKED anchor) | 3,000 ÷ 80 = **37.5 rounds ≈ 12.5 haunts** | |
| In solo rounds (130/round, PROPOSED) | 3,000 ÷ 130 ≈ **23.1 rounds ≈ 7.7 haunts** | |
| In traitor-hero rounds (70/round, PROPOSED) | 3,000 ÷ 70 ≈ **42.9 rounds ≈ 14.3 haunts** | |
| Shop price of the same weapon, off-class 3× (LOCKED) | **180 coins = 2.25 co-op rounds** | 60 × 3 |
| **Box-vs-shop ratio for a targeted weapon** | **3,000 ÷ 180 ≈ 16.7×** | |
| P(any L2 myth weapon per use) | 9/75 = **12%** | 9 myth weapons in pool |
| Expected cost to hit ANY L2 myth weapon | 8.33 uses × 40 ≈ **333 coins** | |
| P(any weapon per use) | 40/75 ≈ **53.3%** | |
| P(any useful item per use) | 35/75 ≈ **46.7%** | |

### 2.2 Why flat 40 still holds after the correction

1. **The correction makes the box cheaper, not dearer — and the conclusion survives.** The source file overstated the targeting cost (5,200 coins); the true cost is 3,000. But 3,000 coins is still **~12.5 co-op haunts** of saving for one targeted weapon, against **2.25 rounds** in the shop at 180. No player can *rely* on the box for an off-class weapon: the targeting path takes multiple party nights (a night is 3 haunts in the C6 framing; 12.5 haunts is 4+ nights of box-only saving, and the currency resets every night — coins persist only within the party night, numbers file §3.1 — so the 3,000-coin expectation cannot even be saved toward across nights; it must be spent as earned, which makes targeting strictly harder than the headline number suggests).
2. **The swap cost dominates the coin cost.** Every use risks the held weapon (mystery-box §3: occupied slot → swap, old weapon TAKEN, gone). Across ~75 expected uses to target one weapon, the player churns ~75 held weapons. The coin cost (3,000) is the smaller half of the price; the weapon churn is the larger half. The 3× rule exists to stop players *relying* on the shop for off-class power (numbers file §2.2); the box cannot be relied on — it is a gamble that eats your weapon each time.
3. **The L3 exclusion (§4) is what closes the worst exploit, not the 3× rule.** The most expensive thing the shop sells is an off-class L3 weapon at 180. The box cannot give any L3 weapon at all, so there is no 180-coin item for the flat 40 to undercut. The best box weapon is an L2 myth weapon (130% tier) — and hitting *any* L2 costs ~333 coins in expectation, against 180 in the shop for a *chosen* L2 off-class weapon. The shop still wins for anyone who knows what they want.
4. **The rejected alternative stays rejected.** Charging 3× after the reveal (off-class result costs an extra 120 coins, or is forfeited) punishes the player after the gamble resolves and makes the box's price unknowable before paying (mystery-box §5). It also breaks the two-tap confirm pattern the shop uses (TV app §3.3: confirm shows name, price, effect — no hidden cost). Flat 40 is knowable before paying; that is the whole point of the price.

### 2.3 What flat 40 does NOT do

- It does not make the box the cheap way to get a *specific* weapon: 3,000 expected vs 180 in the shop.
- It does not stack with the Hacker discount by default — see §3.4 (Hacker discount on the box is a separate PROPOSED call).
- It does not change if the player is BAAL-lance (full price during a round, §3.3).

### 2.4 If E-items enter the pool (sensitivity, for OPEN Q-02)

If the 36 E-items (E31–E66) were added, the pool becomes 111: P(one specific item) = 1/111 ≈ 0.90%, expected cost 4,440 coins (55.5 co-op rounds, ~18.5 haunts). The flat-40 conclusion gets *stronger*, not weaker. The E-item question changes the pool size, not the off-class answer.

### 2.5 Pool-scope note (feeds OPEN Q-02)

The 75-count assumes the pool is COM-only plus the L3 exclusion. If the user wants E-items and/or non-weapon D-items in the pool, the EV table in §2.1 must be recomputed with the new total before any lock — the formula is the same (expected cost = pool size × 40).

---

## §3. OQ-MB-02 — Access rules: box + table follow the shop, exactly (PROPOSED)

**Recommendation: the Mystery Box and the crafting table both follow the shop's access rules, with no separate access regime.** This resolves OQ-MB-02 and, by the same rule, the identical open flag on the table in crafting spec §10 OQ-C08 ("does table access follow the shop's access rules?").

### 3.1 The access rule (built from locked sources)

| Who | Between rounds (shop window) | During a round |
|---|---|---|
| **Everyone** | Box + table + shop open. Shop window 2–3 minutes between rounds (TV app L123, DRAFT — host may extend once by 60s, DRAFT). | Box + table + shop **closed**. |
| **BAAL-lance (belief #17)** | Open, as everyone. | **Open at full price** — merchant access during a round, full price (TV app §3.4, LOCKED structure; class file L444). Box costs the flat 40; table channels run as normal. |
| **Hacker / Computer Scientist (profession)** | Open, as everyone. | **Open by hacking** — can hack the merchant during a round (TV app §3.4; class file L445). Takes time, leaves them open/vulnerable (cannot hide, move, or defend while hacking; phone glows / makes noise in-game). Discount LOCKED 1% per second, cap 30% (max 30s for 30%) — see §3.4 for how it applies to the box. |

**Why one rule for all three anchors:** the three anchors are one merchant station (the MyR5 alien's shop, crate, and table in a single L-formation). Three different access regimes for three anchors ten feet apart in AR would be unlearnable, and the table's whole purpose is "the shop is right there to buy replacements" (crafting spec §10 OQ-C08) — a table the player can use when the shop is closed, but for a different price regime, breaks the fill-empty-slots loop the user locked the layout for. The pawn rule already follows this pattern: "the pawn action follows the same access rules as buying" (multi-use §3i).

**The TV room is not safe during a round** (TV-room rule, LOCKED 2026-11-10). Access is not safety: a BAAL-lance or Hacker using the box mid-round is standing at the TV anchor, exposed, while the round runs. The access rule grants the *transaction*, not cover.

### 3.2 What the player sees when they cannot use the box (PROPOSED)

| Situation | Phone | TV | Log / charge |
|---|---|---|---|
| Mid-round, not BAAL-lance / Hacker | Box renders shut/locked. Tap → **"Locked — the merchant opens between rounds."** (DRAFT wording.) No channel starts. | Nothing. The alien does not react. | Nothing logged; nothing charged. Locked taps are not trigger-log events — logging them would spam the log every time someone brushes the anchor. |
| Mid-round, BAAL-lance | Box open, normal use at flat 40. | TV does NOT switch to the shop — the dashboard stays up (TV app §3.4 DRAFT). Trigger log shows a public line so the group knows someone is shopping without seeing what they buy. | Logged (see §3.5). Charged 40 on a completed channel. |
| Mid-round, Hacker (not yet hacking) | Box shows a hack prompt, not a price. Tap → hack starts (see §3.4). | Same as BAAL-lance: dashboard stays up. | Hack attempt logged on completion only, not on start. |
| Mid-round, Hacker (hacking) | Hack progress shows; phone glows / makes noise in-world (TV app §3.4). Cannot hide, move, or defend while hacking. Interrupted hack = fail, cooldown, may alert the hunter (class file L445). | Dashboard stays up. | As above. |
| Shop window, bag full, no weapon held | Box locked with the bag-full message (§5.3). | Nothing. | Nothing charged. |
| Shop window, cap of 3 active and reached | Phone → **"Sold out for this window."** Alien line on TV (see §6.3). | Alien reacts (sold-out line). | Logged as a cap hit, not a use. |

**Wording rule:** locked messages state the *condition*, never the *class* as a taunt. "Locked — the merchant opens between rounds" is a fact; the box never tells a player they are the wrong belief or profession. This follows the TV app's failed-purchase rule (TV app §3.3: the alien does NOT mock a player for being poor) and the satire rule (never punish a player for their real belief).

### 3.3 BAAL-lance during a round (PROPOSED detail)

- Full price, always: box 40, table channels as normal, shop items at their listed prices (TV app §3.4 LOCKED structure).
- The box result goes to the player's **current** inventory (not next-round inventory) — the TV app §3.3 buying rule already states merchant-during-round purchases land "to current inventory with a delay". The same delay applies to a box result (PROPOSED: the delay is the 3s channel itself; no extra delay is invented).
- The 3s box channel still applies (mystery-box §6, PROPOSED pickup class). Interrupt = move away or take a hit (standard channel rules).

### 3.4 Hacker during a round (PROPOSED detail — two parts, one open)

- **Access (PROPOSED):** tapping the box starts a hack, not a purchase. The hack runs at the LOCKED merchant rate (1% per second, cap 30%, max 30s). While hacking, the player cannot hide, move, or defend, and the phone glows / makes noise (TV app §3.4; class file L445). Interrupted hack = fail, cooldown, may alert the hunter (class file L445 — cooldown length is not stated anywhere; see OPEN Q-05).
- **Discount (PROPOSED):** the Hacker discount applies to the box price the same way it applies to shop prices, because the box is the merchant's crate: 40 coins minus 1% per second hacked, floor 28 coins at the 30s cap (40 × 70% = 28). The hack's cost is time + exposure, not the price — a 30s hack mid-round is 30s standing at the TV anchor, glowing, while the house is not paused.
- **Alternative recorded (for OPEN Q-05):** hack unlocks access only, box stays 40. The discount reading is recommended because the discount is a *merchant* discount (LOCKED) and the box is the merchant's — but if the user wants the box to stay a flat 40 for everyone including Hackers, the access-only reading is the fallback. Either way the hack time and exposure apply.
- **Between rounds, the Hacker pays 40 like everyone else.** The hack is a during-a-round ability; there is nothing to hack when the merchant is already open. (This mirrors the shop: the discount is the price of mid-round access, not a permanent markdown.)

### 3.5 Trigger-log lines (PROPOSED, DRAFT wording)

- Box opened (between rounds): result logged in the trigger log (mystery-box §6, unchanged).
- Box opened mid-round (BAAL-lance / Hacker): the TV shows the public line **"Merchant called"** (TV app §3.4 DRAFT wording, reused) plus the box result line in the trigger log. The TV never shows the cycle or the result — the cycle is on the phone only (mystery-box §6).
- Locked taps: not logged (§3.2).

---

## §4. OQ-MB-03 — L3 exclusion: keep it, on price grounds (PROPOSED)

**Recommendation: Level 3 belief weapons stay excluded from the box — including the Block Glock — for every player below player Level 10. At player Level 10, a player's OWN-religion L3 weapons enter that player's pool only (see §4.3). Off-class L3 weapons never enter.**

### 4.1 The exploit the exclusion closes (verified)

Without the exclusion, the box would be the cheapest source of the strongest weapons in the game:

| Weapon | Shop price, own-class | Shop price, off-class 3× (LOCKED) | Box price without exclusion | Undercut |
|---|---|---|---|---|
| Own-religion L3 weapon (e.g. base 20 → 30 at 150%, 36 at 180% match) | 60 | — | 40 | 20 coins (33%) |
| Off-class L3 weapon | — | 180 | 40 | 140 coins (78%) |
| The Block Glock (30 base → 45 at 150%, 54 at 180% for Hood) | 60 (Hood) | 180 (non-Hood) | 40 | 20–140 coins |

The worst case is the off-class one: a 180-coin weapon — priced at 3× precisely so it is a splurge reachable inside one haunt (numbers file §2.2: 180 = 0.69 haunts) — for 40 coins, 0.5 co-op rounds. The exclusion also closes the repeat-roll path: without it, a rich player could burn a full haunt's 260 coins on 6 box uses hunting one specific L3 weapon, and the swap cost would not deter them if they pawn first (§4.4). With the exclusion, the best box weapon is an L2 myth weapon (130% tier, e.g. Katana COM-23 base 30 → 39), and §2.1 shows even *any* L2 costs ~333 coins in expectation.

### 4.2 What the exclusion does NOT close (honest scope)

- It does not stop a player targeting a specific **L2** weapon (expected 3,000 coins, §2.1) — but §2 shows that path is ~17× the shop price, so it is self-deterring, not an exploit.
- It does not stop the **COM-20 money loop** — that is closed by the money-item exclusion (§1.2, V-05), not by the L3 exclusion.
- It does not rest on a level gate. Per V-04, no file gates weapon ownership by player level, and the shop rotation pool is ANY weapon (LOCKED) with no level gate. The exclusion is a **price** rule, and it should be locked as one — not described as "earned by leveling" unless the user also locks a level gate on the shop's rotating spot (see OPEN Q-03).

### 4.3 The Level-10 option (PROPOSED — reconciles the §2 contradiction)

Mystery-box §2's sentence "Own-religion weapons CAN come out of the box" is false as written for every player below Level 10 (V-03). The Level-10 option makes it true where it matters:

- **Below player Level 10:** no L3 weapon of any religion in the box pool. The §2 sentence is struck for these players.
- **At player Level 10** (the LOCKED C6 L3 gate, numbers file §3.3 — belief L3 at player Level 10): the player's **own-religion** L3 weapons enter **that player's** box pool only. A Hindu player at Level 10 can box-roll Hindu L3 weapons; they cannot box-roll Catholic L3 weapons. The Block Glock follows the same rule (Hood players at Level 10 only).
- **Off-class L3 weapons never enter**, at any level. The 3× shop price remains the only route to another religion's L3 weapon.
- **Why Level 10:** it is the already-locked L3 gate (numbers file §3.3). By Level 10 the player has earned L3 affinity (+30% LOCKED) and the L3 weapon-combo recipes (crafting spec); letting their own L3 weapons enter the box at that point is a reward for the grind, not a bypass of it. The pacing cost is real (Level 10 takes ~24 haunts / ~7 nights at 225 XP/haunt, numbers file §3.3) — nobody reaches it by accident in a single night.
- **Effect on the EV math at Level 10:** adding 2 own-religion L3 weapons (melee + projectile) grows the pool from 75 to 77 for that player; P(one specific own L3) = 1/77 ≈ 1.30%, expected 3,080 coins. The box remains a bad way to target even your own L3 — the shop (60, seen before you buy) still wins. The option is a flavour reward, not an economy break.

### 4.4 The pawn-first loop (flagged, feeds OPEN Q-06)

Mystery-box §3's mitigation ("pawn the old weapon first") assumes a 60-coin weapon pawns for 30. That is true only for shop-slot weapons (numbers file §2.4). Box-drawn COM weapons have no defined pawn value (V-06), so the pawn-first loop cannot be priced for the weapons the box actually gives. Until COM shop prices exist, the mitigation is: pawn-first works for shop-bought weapons only; a box-drawn COM weapon that the player wants rid of is dropped (if their profession allows dropping — Karen cannot, §5.4) or kept. This does not weaken the L3 exclusion — it weakens the §3 mitigation, and it is recorded in OPEN Q-06 rather than papered over.

---

## §5. OQ-MB-04 — Bag capacity: capacity is checked before payment (PROPOSED)

**Recommendation: the host checks bag capacity BEFORE the 3s channel starts and BEFORE any coins are charged. A full bag never wastes a 40-coin use.**

### 5.1 The capacity rules this reconciles with

- **Equipment slots: start 2, cap 5, +1 per haunt completed + level up, Karen +1 on top — all PROPOSED, user to lock** (combat file L127; roguelite file; items-haunts-shop-standardization §7). Necklace is JUST an equipment slot, not separate (combat file L127). Slot 1 and Slot 2 are the haunt-start math slots (x and z, class file L372–374) — fixed at haunt start; **box results never retroactively change the haunt math**.
- **Hidden slot: worn clothing holds 1 extra item, separate from the slot count — PROPOSED** (multi-use §3e). A hidden-slot item cannot be stolen by the traitor or a goblin (multi-use §3e).
- **Weapon equip: tap an inventory slot to equip (1s); unequipping is instant** (combat file L129).
- **Bag-open: 3s channel, USER-LOCKED**, rotate to landscape AND drag the handle up together; use-speed never shortens it (numbers file §5.3; combat file L127).

### 5.2 The decision table (build-ready)

| Bag state when the player taps the box | What happens | Price | What the player sees (PROPOSED wording) |
|---|---|---|---|
| ≥1 free equipment slot | **Normal draw** (weapons + items, pool 75). Weapon result → weapon slot: fills if empty, swaps if occupied (old weapon TAKEN, gone — mystery-box §3). Item result → the free slot. | 40 | Normal box UI; cycle runs. |
| Bag full AND player holds a weapon | **Weapons-only draw.** The Director restricts the draw to the 40-weapon sub-pool. A swap keeps the slot count unchanged (old weapon leaves, new weapon enters, net 0 slots), so a full bag can always take a weapon this way. | 40 | Before paying: **"Bag full — weapons only."** The restriction is shown up front, never discovered after the reveal. |
| Bag full AND player holds NO weapon | **Box locked.** No draw, no channel, no charge. | 0 | **"Bag full — make space first."** |
| Any state, hidden slot empty | **No automatic routing.** A box item never goes straight into the hidden slot. | — | After the draw, the player may move the item to the hidden slot via the normal bag-open channel (3s, USER-LOCKED). The hidden slot is the player's choice, and auto-hiding a box item would hide it without consent. |

### 5.3 Release valves (what "make space" means)

A player with a full bag can make space, in the TV room, without leaving the L-formation:

1. **Pawn at the merchant** — pawn is instant at the merchant (PROPOSED, numbers file §2.4: "proposed instant at the merchant"; the pawn-details policy itself stays OPEN). Spent items pawn for 10 flat (LOCKED formula). Note the V-06 limit: COM weapons have no defined pawn value yet.
2. **Use / consume an item** — drink, eat, or activate a bag item (3s use channel, numbers file §5.3).
3. **Combine at the table** — combining consumes two items and returns one (crafting spec §10 C09, LOCKED: both items consumed), net −1 slot. The table is right there by design (crafting spec §10 OQ-C08).
4. **Drop an item** — unless the player's profession forbids it (§5.4).

### 5.4 Karen interaction (PROPOSED note)

Karen's passive is hoarder: **cannot put items down once picked up** (class file L364). Karen's release valves are therefore pawn / use / combine only — no dropping. Counterbalance: Karen starts with +1 equipment slot (3 instead of 2, PROPOSED — combat file L127; the old "2 → 4" rule is superseded, roguelite file), so she hits full less often. If Karen is full-bagged with no weapon held, the box is locked for her until she pawns, uses, or combines — the same table as everyone else (§5.2), with one fewer valve.

### 5.5 What the box never does to capacity

- It never overfills the bag (no 6th item in a 5-slot bag).
- It never forces a mid-channel inventory decision: the capacity check happens before the channel, and the weapons-only restriction is declared before payment. Forcing a drop/swap choice inside the 3s channel would collide with the bag-open rule (bag-open is a separate 3s channel, USER-LOCKED) and with the interrupt rule (move away or take a hit).
- It never gives a spent item (mystery-box §2), so no 0-use item ever occupies a slot from the box.

---

## §6. OQ-MB-05 — Per-shop-window cap of 3: trigger, effect, reset (PROPOSED fallback)

**Recommendation: the cap stays OFF by default. It is a playtest fallback with a quantitative trigger, a defined effect, and a per-window reset. It is not locked on.**

### 6.1 Trigger (PROPOSED — all three conditions are playtest observations, not guesses)

The cap turns ON for subsequent playtest sessions when **any one** of these is observed:

| # | Trigger | Threshold | Why this threshold |
|---|---|---|---|
| T-1 | Median box uses per player per shop window | **4+ uses in a single window, in two consecutive playtest sessions** | 4 uses = 160 coins in one 2–3-minute window — more than two co-op rounds' pay (80/round) burned on the gamble in a single breather. Two consecutive sessions rules out one rich night. |
| T-2 | Single-player maximum | **6+ uses by one player in one window** | 6 uses = 240 coins — a full co-op haunt's 260-coin earnings (LOCKED anchor) burned in one window. One observation is enough: it is the whole haunt, gambled at once. |
| T-3 | Host judgment override | Host enables the cap manually for a night (host tool toggle, logged) | Covers the qualitative case the numbers miss — e.g. box use crowding out shop use (no player buys from the 5 shop slots in a window where the box was heavily used). The toggle is the host's call, and it is logged so it is visible in the playtest record. |

The trigger is deliberately set **above** the cap (4+ observed to justify a cap of 3): the cap should only exist if play shows the box being used past it.

### 6.2 Effect when ON (PROPOSED)

- **3 uses per player per shop window.** The count is per player (coins are per-player, numbers file §3.1), per window (not per haunt, not per night).
- **The 4th tap is refused:** phone shows **"Sold out for this window."** (DRAFT wording); the TV alien delivers the sold-out line (see §6.3). Nothing is charged; no channel starts.
- **Maximum box spend under the cap: 120 coins per window** (3 × 40). A player can still burn a full haunt's earnings on the box — but only across two windows, not one.
- **The cap counts uses, not coins.** A Hacker-discounted use (28 coins at cap, §3.4) still counts as one use.
- **The cap counts across BOTH boxes combined** (TV-room box + second-box variant, §8). Two boxes do not mean 3 uses each; the cap is per player per window, not per box.
- **The cap does not change the price, the pool, or the swap rule**, and it does not cap the shop. It is a throttle on one anchor, not a re-price.

### 6.3 Reset + messaging (PROPOSED)

- **Reset:** the count resets at the start of every shop window. It does not carry across windows, rounds, or haunts.
- **Sold-out line:** reuse the TV app's existing sold-out alien line — **"Gone. Next round."** (TV app §3.3, DRAFT wording) — rather than inventing a new one. The alien's voice stays consistent across the shelf and the box.
- **Visibility:** the box shows the remaining uses in the window on the phone before the player pays (PROPOSED: "2 uses left this window" — DRAFT wording). A cap the player discovers by hitting it is a punishment; a cap the player can see is a rule.

### 6.4 What does NOT trigger the cap

- A player using the box 3 times in a window (that is the cap, not spam).
- A player using the box 6 times across a whole haunt (2 per window — normal play, and the swap cost already prices it).
- One player being rich. The cap is about *window* behaviour, not wealth: a solo player earns 130/round (PROPOSED) and can afford 3 uses a window without any exploit.

---

## §7. OQ-MB-06 — In-fiction skin: the alien's crate (PROPOSED — B2-06 owns the final skin)

**Recommendation: the box is the MyR5 alien's crate — the merchant's own shipping crate, sitting left of the shop. This lane proposes the skin; the TV branch (B2-06) owns the final skin, and nothing here overrides it.**

### 7.1 The skin (PROPOSED)

- **What it is:** a battered shipping crate — the alien's crate, next to the alien's shop. Not a claw machine, not a slot machine, not a Black Ops asset: the mechanic is adapted (Black Ops Zombies style, renamed and rewired to the anchor graph / noise / phone + Director + TV — mystery-box §0), and no Black Ops art, text, or names are copied. "Mystery Box" is the user's word for it, so the name stands (mystery-box §0).
- **Visual style:** the same visual style as the game — film grain / haze, realistic not perfectly HD, monster shown as late as possible (game-context style lock). The alien is the shopkeeper in that style, "not a clean cartoon" (TV app §3.1). The crate matches the shop shelf's TV-side dressing; the exact dressing (markings, wear, colour) is B2-06's call.
- **Where the alien lives:** on the TV only, never an AR overlay itself (TV app §3.2 DRAFT) — it is visible to the whole room at once. The box cycle plays on the phone only (mystery-box §6); the TV never shows the cycle.
- **Result presentation:** shader + message — the same result language as combining (mystery-box §6). KIRIKO voice line later (not written here — no voice lines beyond the short DRAFT alien lines below).

### 7.2 Alien lines for the box (PROPOSED — DRAFT wording, user to approve or replace)

Short, joking, handler-style — the alien's established voice (TV app §3.1: "You died twice. Buy this." / "This one saves you. Maybe."):

| Moment | Line (DRAFT) |
|---|---|
| Box opened (any use) | **"Good luck. You'll need it."** (carried from mystery-box §6, DRAFT wording) |
| Weapon result | **"Sharp. Maybe."** (DRAFT — mirrors the shop's "Good choice. Maybe.") |
| Item result | **"Useful. Probably."** (DRAFT) |
| Cap reached (§6) | **"Gone. Next round."** (reused from TV app §3.3 — not a new line) |

**Satire-rule check:** none of these lines mocks a player's belief, their luck, or their poverty. The failed-purchase rule applies by extension (TV app §3.3: the alien does NOT mock a player for being poor) — there is no box line for "not enough coins"; the phone shows "Not enough coins" + the player's balance, and the TV does not change (same rule as a failed shop purchase, TV app §3.3).

### 7.3 What B2-06 still owns (not decided here)

- The crate's final visual dressing and the alien's on-screen position relative to the box anchor.
- Whether the alien's box reactions are distinct animations or reused purchase reactions.
- The trigger-log line format for box results (this file proposes the lines in §3.5; B2-06 owns the TV-side implementation).

---

## §8. OQ-MB-07 — Haunt-file second-box variant (PROPOSED)

**Recommendation: a haunt file may place ONE second box per haunt as a haunt fixture. The TV-room box stays fixed regardless.**

### 8.1 When and where (PROPOSED)

- **When:** the haunt file places it. One second box maximum per haunt (two boxes total: TV-room box + one fixture). The haunt file states which rounds it is present in; default is all three rounds (present from Prep). A haunt file that places no second box changes nothing.
- **Where:** at a named anchor in a named room, **anywhere except the TV room**. The TV room already has its box; a second box there would crowd the USER-LOCKED L-formation. Placement follows the chest precedent: "the haunt file defines the instances" (multi-use §3 — chests are placed by the haunt file: which chest, where, which key, what is inside). The second box is placed the same way: which room, which anchor.
- **It never moves.** Like the TV-room box (mystery-box §7: the box STAYS FIXED), the fixture box is fixed at its anchor for the whole haunt. No teddy-bear relocation, no dud, no joke move (mystery-box §0).

### 8.2 What changes vs the TV-room box (PROPOSED)

| Aspect | TV-room box | Second (fixture) box |
|---|---|---|
| Cost | Flat 40 (PROPOSED) | Same flat 40 by default. The haunt file may set a different price — it must be a multiple of 10 (×10 rule). A different price is a documented haunt variant, not a quiet change. |
| Pool | 75 (§1) | Identical by default. The haunt file may restrict it to a named subset — weapons only, or items only — as a documented variant. It may not *add* to the pool (no L3, no light, no money, no E/D-items) without a separate lock. |
| Access | §3 (shop window; BAAL-lance/Hacker mid-round) | Same access by default. **Exception:** the haunt file may flag it as a **round fixture**, in which case anyone may use it during the round at that anchor. That is the haunt's gimmick — the risk is standing at the anchor mid-round, in a room that is not safe, while the 3s channel runs. A round fixture does not change the TV-room box's access. |
| Swap / fill | Mystery-box §3, unchanged | Identical. A weapon result fills an empty weapon slot or swaps (old weapon TAKEN). |
| Bag capacity | §5, unchanged | Identical decision table. The "weapons-only when full" restriction and the "bag full, no weapon" lock apply at either box. |
| Cap of 3 (§6) | Counts per player per window | **Counts across BOTH boxes combined.** Two boxes do not mean 3 uses each. |
| Alien on the TV | Reacts (TV app §3.3; §7.2) | **No alien reaction.** The alien is at the shop, not at the fixture. The result is narrated on the phone only (shader + message, mystery-box §6). |
| Trigger log | Result logged (mystery-box §6) | Result logged **with its anchor name** (e.g. "Box opened — cellar anchor"), so the log distinguishes the two boxes. |
| Cycle | On the phone only | On the phone only. The TV never shows either box's cycle. |

### 8.3 Why a second box exists (design reason, PROPOSED)

The TV-room box is a between-rounds anchor: you go to the TV room, watch the reel, shop, and move on. A fixture box is a *mid-haunt* gamble — it puts the Black Ops decision ("do I risk my held weapon for a random one?") inside a play room, under pressure, instead of only in the breather. That is the only reason to place one; a haunt file that places a second box without a reason (a room that is already loot-heavy, a round with no pressure) should not place one. The haunt file states the reason in one line when it places the box — same discipline as the chest rule (haunt file defines the instance).

---

## §9. Interaction recap (no changes — confirms mystery-box §6 against the fleshed rules)

- **Channel:** walk up, tap, hold **3s** (pickup class — PROPOSED, mystery-box §6; 3s matches pickup and bag-open, numbers file §5.3). Interrupt = move away or take a hit (standard channel rules). Use-speed applies — only bag-open and revive are exempt (numbers file §4.3) — so at Agility 5 (+10%) the box channel is 2.7s; it never goes below half its base time (50% cap, numbers file §4.3).
- **Cycle:** during the channel the box cycles through weapons on the player's phone (AR — lid opens, weapons flash by). Result lands with shader + message (same result language as combining).
- **Authority:** the Director picks the random item on the host PC, not the phone (mystery-box §6). The host also enforces capacity (§5), the cap (§6), and the pool exclusions (§1) — the phone never decides a result.
- **Confirm:** the price (40, or the Hacker-discounted price mid-round, §3.4) is shown before the channel starts, with the player's balance — no hidden cost, per the shop's two-tap confirm pattern (TV app §3.3). A failed use (not enough coins) shows "Not enough coins" + balance on the phone; the TV does not change.

---

## §10. What changes if locked (list only — no other file edited)

- **Crafting spec** (`item-combining-crafting-20261110.md`): §6.1 / §10 OQ-C08 — table access follows the shop's access rules (§3 resolves the OQ-C08 open flag by the same rule as the box).
- **TV app file** (`tv-app-postgame-20261110.md`): B2-06 follow-up — box skin (§7, B2-06 owns the final), alien box lines (§7.2, DRAFT wording), trigger-log lines (§3.5), sold-out reuse (§6.3), second-box logging with anchor name (§8.2). NOT edited here.
- **Shop file** (`religion-levels-affinity-shop-20261109.md`): box cost 40 + pool 75 + flat-40 off-class rule (§1–§2) + access rule (§3) join the shop economy once locked.
- **Combat file** (`haunts-combat-stats-rules-20261109.md`): box-open channel 3s joins the §6.5 channel table (§9) once locked; inventory decision table (§5) joins the capacity rules once the slot proposal itself is locked.
- **Haunt files** (all 34): second-box placement is opt-in per haunt file (§8) — no haunt file is changed by locking this spec; a haunt file that places a second box follows §8.1–§8.2.
- **Decisions log** (`decisions-20261110-user-locks.md`): new section for the OQ-MB-01–07 locks.

---

## OPEN QUESTIONS

| # | Question | Status / proposal in this file |
|---|---|---|
| Q-01 | **Off-class rule (OQ-MB-01)** — flat 40, no 3×? | PROPOSED: flat 40 (§2). EV corrected to 1-in-75 / 3,000 coins. User to lock. |
| Q-02 | **Pool scope** — do E-items (E31–E66, 36) and/or non-weapon D-items enter the box pool? | OPEN. This file's pool is COM-only (75). If E-items enter, the pool becomes 111 and the EV table (§2.1) must be recomputed (expected targeting cost 4,440 coins). If non-weapon D-items enter, the pool needs a full recount — D201–D293 rows are missing from the buff table (surfaced gap, 2026-11-10). The flat-40 conclusion holds under either addition (§2.4), but the headline numbers change. User to lock the pool scope. |
| Q-03 | **L3 exclusion (OQ-MB-03)** — keep it, and on what grounds? | PROPOSED: keep the exclusion on **price** grounds (§4.1), with the Level-10 option for own-religion L3 (§4.3). CONFLICT recorded: the "earned by leveling" rationale has no locked source (V-04) — no file gates weapon ownership by level. If the user wants the rationale to be a level gate, that means locking a level gate on the shop's rotating spot (ANY weapon pool, LOCKED) as well — a separate lock, not smuggled in here. User to lock (a) the exclusion, (b) the Level-10 option, (c) whether the rationale is price or level-gate. |
| Q-04 | **Access rules (OQ-MB-02)** — box + table follow the shop exactly? | PROPOSED: yes (§3). This also resolves the crafting OQ-C08 open flag the same way. The mid-round TV behaviour (dashboard stays up, "Merchant called" line) is DRAFT wording from the TV app file. User to lock. |
| Q-05 | **Hacker on the box (OQ-MB-02 detail)** — does the 1%/s discount (cap 30%, floor 28 coins) apply to the box price mid-round, or does the hack unlock access only at flat 40? | PROPOSED: discount applies (§3.4). Alternative recorded: access only, box stays 40. Also OPEN inside this question: the interrupted-hack cooldown length is not stated anywhere (class file L445 says "cooldown" with no number) — the Hacker lane owns that number, not this file. User to lock the discount reading. |
| Q-06 | **COM-weapon pawn values** — what does a box-drawn COM weapon pawn for? | OPEN, surfaced by this lane (V-06). The locked pawn formula needs a shop price; COM weapons have none. Until COM shop prices exist, the mystery-box §3 pawn-first mitigation works for shop-bought weapons only. This blocks pricing the pawn-first box loop, not the box itself. Needs a COM-pricing lock (numbers/shop lane), not a box lock. |
| Q-07 | **Bag capacity (OQ-MB-04)** — is the §5 decision table right? | PROPOSED: capacity checked before payment; weapons-only draw when full-with-weapon; locked when full-without-weapon; no auto-routing to the hidden slot (§5). Depends on the equipment-slot proposal itself (start 2 / cap 5 / Karen +1 — PROPOSED, user to lock, combat file L127). If the slot proposal changes, §5.2's thresholds follow it. User to lock. |
| Q-08 | **Cap of 3 (OQ-MB-05)** — trigger thresholds and effect? | PROPOSED fallback, not locked (§6): trigger T-1 (median 4+ uses/window in two consecutive sessions) / T-2 (one player 6+ in a window) / T-3 (host toggle, logged); effect 3 uses per player per window, reset each window, counts across both boxes. User to lock the trigger and the effect — or to reject the cap outright and keep the box uncapped beyond coins. |
| Q-09 | **Skin (OQ-MB-06)** — the alien's crate + the four DRAFT alien lines? | PROPOSED (§7). B2-06 owns the final skin; the lines are DRAFT wording for the user to approve or replace. User to lock (via B2-06). |
| Q-10 | **Second box (OQ-MB-07)** — one fixture box per haunt, haunt-file placed, round-fixture exception? | PROPOSED (§8). The round-fixture exception (anyone may use it mid-round at that anchor) is the most consequential part — it is the only place in this spec where a non-BAAL-lance, non-Hacker player can transact mid-round. User to lock, including whether the round-fixture exception stands. |
| Q-11 | **COM-84 Fire Torch** — weapon or item in the pool? | PROPOSED: counted as a weapon (§1.1) because it deals 10 damage as a burning stick. The total pool (75) is the same either way; only the weapon:item split (40/35 vs 39/36) changes. User to confirm the classification. |
| Q-12 | **COM-50 spray** — enters the pool when it gets a row? | OPEN, not decided here. The spray has no item row yet (catalogue §(g), effect/name TBD by the user). When it gets one, the pool recounts. Noted only. |
