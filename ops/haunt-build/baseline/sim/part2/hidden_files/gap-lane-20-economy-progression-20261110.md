# Gap Lane L20 — Roguelite-Adjacent Economy + Progression

**Date:** 2026-11-10. **Status: DRAFT — all numbers proposed unless marked LOCKED with file + section cited.** Gap-filling lane for the AR party horror game. This file does NOT edit any master file. It fleshes out the roguelite-adjacent economy and progression on top of the two files read in full: `roguelite-layer-20261110.md` and `numbers-economy-fleshed-20261110.md`. Where a third file is needed to ground a fact (starter rosters, the Dracula exception, Mom's line), it is cited by file + section and quoted, not silently absorbed.

**How to read this file.** Every number is marked **LOCKED** (user-locked, with the lock cited) or **PROPOSED** (this lane's recommendation, for the user to lock, change, or reject). Genuine choices are presented as labeled options; this file does NOT pick silently. No invented numbers, URLs, or prices. No prayer texts. No downloads.

**Sources read in full:** `roguelite-layer-20261110.md` (466 lines, all DRAFT); `numbers-economy-fleshed-20261110.md` (B2-01, §0–§6 + file history). **Sources consulted for grounding only (read, not edited):** `build/c6-unlock/c6-cost-table.md` (§2 beliefs, §3 professions, §4 genres/pantheons/supporting); `build/c6-unlock/c6-unlock-spec.md` (§2 XP, §6 host-unlocks walk, §9 open locks); `build/h6-vampire-werewolves/h6-haunts.md` (Dracula exception options); `ghost-hunter-mom-waller-persona.md` (Mom's short sentences); `haunt-escalation-taunts-seance-packs-20261109.md` (BASE PACK proposal).

**Rules this file follows (from the task + the standard):**
- ×10 rule: base magnitudes are multiples of 10; affinity/tier true percentages may produce non-×10 results.
- Damage tiers C-14 LOCKED: Basic 100% / Mythology 130% / Religious 150% / 180% on religious match, tier follows weapon level.
- Combos Reading A LOCKED (2026-11-10): same-sect 200%, other-sect 170%, myth/crime 150%.
- Uses ≠ durability: buff-table uses = base 3 +1/level (L0 3, L1 4, L2 5, L3 6) LOCKED; weapons-master durability = 10/20/30 swings/throws.
- Sound stun 3s LOCKED; Freeze spell 3s LOCKED (boss breaks free at 1s).
- NO animated/CG hands ever (the fist is the player's real hand). NO move-speed change ever (C-13). NO physical items (everything AR/digital). NO prayer texts (208 prayers are [USER TO RECORD] via KIRIKO). Reading-only sacred texts (Quran, Torah, Guru Granth/Gutka) are never weapons; no sacred text quoted or paraphrased. Satire rule: satirize the institution/stereotype, never punish a player for their real belief.
- Shop prices 50/30/40/60/20 LOCKED; off-class 3× single LOCKED; pawn formula 50% rounded down to nearest 10 + spent 10 flat + gold +10 LOCKED. XP scale C6/roguelite LOCKED; gates Level 5/10 LOCKED; gun/boss damage 20 LOCKED; boss HP 200/solo 100 LOCKED; stun 50 dmg in 5s = 2s LOCKED; tier × affinity tier-first then affinity multiplicative exact LOCKED; Health/Sanity 100 LOCKED; L2/L3 affinity +20%/+30% LOCKED. Mystery box cost 40 PROPOSED (not locked), pool excludes L3 belief weapons and Block Glock PROPOSED, flat 40 no 3× rule PROPOSED.
- The three currencies never mix: in-night coins (reset at Lobby), XP (never spent, gates levels), EC/earned currency (persistent unlock money, never bought with real money). Coins never convert to EC and EC never converts to coins (numbers §3.1, roguelite §5.3).
- All XP is awarded at Debrief LOCKED (numbers §3.5, O-21), never before the Haunt begins, never for a run ended by ALL-STOP.

---

## §1. The two per-haunt XP caps — what they are, and the correction that matters

### 1.1 The correction (numbers §0 C-0.2, LOCKED context)

There is **NO "traitor XP cap 200/haunt."** The 200/haunt cap is the **performance** XP cap (roguelite §2.2: P-01–P-10 pay at most 200 XP per haunt per player on top of the C6 lines). The only per-haunt traitor cap is **T-04 (betrayal under pressure): 10 per action, cap 50 per haunt** — LOCKED 2026-11-10 (numbers §3.5, §6). Any file, table, or summary that writes "traitor cap 200" is repeating the misattribution the numbers file corrected; do not re-inherit it.

The two caps are different instruments for different sides:

| Cap | Value | Status | Applies to | Does NOT apply to |
|---|---|---|---|---|
| Performance cap | 200 XP per haunt per player | **USER-LOCKED 2026-11-10** (numbers §3.5; roguelite §2.2) | P-01–P-10 performance lines only | C6 base lines (§1.2), traitor lines T-01–T-07, EC (never) |
| Traitor cap T-04 | 50 XP per haunt per player (10 per action, max 5 actions) | **USER-LOCKED 2026-11-10** (numbers §3.5, §6) | T-04 betrayal-under-pressure actions only | All other traitor lines (T-01, T-02, T-03, T-05, T-06), C6 base lines, EC (never) |

### 1.2 What sits OUTSIDE both caps (C6 base lines — LOCKED scale, numbers §3.2)

These pay in full, uncapped by either cap, on the LOCKED C6/roguelite scale. They are the floor every haunt pays; the caps only limit the *extra* lines on top.

| C6 base line | XP | When |
|---|---|---|
| Complete a haunt (reach Debrief) | 100 | At Debrief |
| Survive a round (R1 / R2 / R3) | 25 per round | At Debrief |
| Win — hero / survivor | 50 | At Debrief |
| Win — traitor / hidden traitor | 50 (same band as hero — do not make one side farm faster) | At Debrief |
| Complete a ritual / proof | 50 | When the ritual/proof completes |
| First time in a new genre (per player, once, ever) | 100 | At Debrief |
| Teamwork action (revive, hold circle, board-up save) | 25 per action, cap 50 per haunt | When the action completes |
| Full night (3 haunts back-to-back) | 100 | At Lobby after the 3rd Debrief |

**Base-line maximum per haunt (no first-time bonus):** 100 complete + 75 survive-all-3 + 50 win + 50 ritual + 50 teamwork-cap = **325 XP**. With a first-time genre bonus (once per genre per player, ever): **425 XP**. These numbers are arithmetic on the LOCKED lines, not new awards.

### 1.3 Performance cap 200/haunt — how it is earned, what counts, what does not

**The performance lines (roguelite §2.2, all PROPOSED as written):**

| # | Performance line | XP | When / how |
|---|---|---|---|
| P-01 | Weakness taught — first use of the haunt's weakness in R1 | 50 | The moment the weakness lands by doing. Only the FIRST player to land it per haunt gets it. |
| P-02 | Weakness applied in R2 under pressure | 10 per stop, cap 50/haunt | Each time the weakness stops a wave enemy in R2. |
| P-03 | Boss finishing move | 50 | The player who performs the R3 finishing move (wipe the forehead, banish, break the anchor, defuse — per haunt). One player, one payout. |
| P-04 | Boss damage share — top damage dealer | 30 | At Debrief, to the player who dealt the most boss damage in R3 (host's combat log, not self-report). |
| P-05 | No-down run (personal) | 50 | At Debrief, if the player was never downed in any round. A downed-then-revived player still gets the 75 survival XP, not the 50. |
| P-06 | Solo clear | 100 | At Debrief, if a solo player completes the haunt. Stacks on completion + survival + win: a solo win is 100 + 75 + 50 + 100 = 325 before other lines. |
| P-07 | First-time weakness (per haunt, per player, once ever) | 50 | First time that player uses that haunt's weakness successfully. Once per haunt per player, ever — not once per night. |
| P-08 | Room drafted well — first room draft that yields a weakness counter | 20 | At the moment the counter item is picked up in a drafted room. Only the first such pickup per haunt pays. |
| P-09 | Noise discipline — quietest player | 30 | At Debrief, to the player with the lowest noise total in a stealth haunt (Hide/Prop, Slasher) only. Director's noise log is the measure. |
| P-10 | Decoy / misdirection — fake noise used to save a teammate | 30 | When a fake-noise or decoy action draws the monster away from a downed teammate. Capped 30 per haunt (one payout). |

**What counts toward the 200 cap:** exactly the P-01–P-10 lines above, and nothing else. The cap is a sum cap, not a per-line cap (except where a line has its own sub-cap: P-02 caps at 50, P-10 at 30). A player who lands P-01 (50) + P-03 (50) + P-05 (50) + P-04 (30) + P-08 (20) has earned 200 and is capped — a further P-02 stop that haunt pays 0 performance XP (the stop still pays in-night coins per the coin table; XP and coins are separate economies).

**What does NOT count toward the 200 cap (and is not reduced by it):**
- All C6 base lines in §1.2 (complete, survival, win, ritual, first-time genre, teamwork, night bonus). These pay in full on top of the capped 200.
- Traitor lines T-01–T-07 (§1.4) — a separate system with its own cap (T-04 only).
- EC — performance lines pay **XP only, never EC** (roguelite §5.3; numbers §3.4). EC is steady and predictable (400–700/night); XP is the spiky one.
- Anything the game never pays for: screaming / being scared / jump-scare reactions / front-camera scream-meter readings — **0 XP, LOCKED** (numbers §3.5, O-19: paying for screams farms the scream meter). Idling, opening doors, picking up items, in-night shop purchases — 0 XP (roguelite §2.2). Death/flip: **no further survival XP after death** — roguelite reading LOCKED (numbers §3.5, O-20).

**Maximum XP per haunt, hero side (arithmetic on LOCKED base + PROPOSED performance, capped):** base 325 + performance 200 = **525 XP** (625 XP if it is also a first-time genre for that player). A perfect night (3 haunts, all won, performance capped every haunt): 3 × 525 + 100 night bonus = **1,675 XP** — the numbers file's worked example says "~1,375 XP per perfect night vs ~775 XP per ordinary winning night" (numbers §3.5), because its perfect-night figure counts 225 base (complete + survive + win) rather than the 325 that includes ritual + teamwork caps. Both figures are correct under different assumptions; the 1,675 figure is the absolute ceiling with ritual + teamwork maxed every haunt, the 1,375 figure is the realistic perfect night. **This lane recommends the 1,375 figure stay the headline** (it is the numbers file's stated calibration) and the 1,675 ceiling be recorded as the theoretical max, not the tuning target. (PROPOSED — user to confirm which figure tunes the cap.)

**Repeat-haunt diminishing and the cap (roguelite §2.4, DRAFT):** repeating the same haunt back-to-back in one night pays 100% / 50% / 25% for the 1st / 2nd / 3rd+ completion, and the diminishing applies to completion XP **and** performance XP alike. The performance cap therefore shrinks in practice on repeats: 2nd run of the same haunt same night, the effective performance ceiling is 100 XP; 3rd+, 50 XP. Minimum haunt length for completion XP/EC is DRAFT 5 minutes (roguelite §2.4) — a haunt ending faster awards round XP/EC only, if earned.

### 1.4 Traitor cap T-04 50/haunt — how it is earned, what counts, what does not

**The traitor lines (roguelite §2.3, all PROPOSED as written):**

| # | Traitor line | XP | When / how |
|---|---|---|---|
| T-01 | Traitor win | 50 | At Debrief, if the traitor / hidden-traitor win condition is met. C6 base line, carried over. Same band as hero win (50). |
| T-02 | Traitor survive — traitor survives all 3 rounds | 25 per round | At Debrief. A traitor is a player; survival pays the same either side. |
| T-03 | First betrayal — first successful secret action | 50 | The moment the traitor's first secret action lands (a steal, a lure, a false prompt followed, a door left open for the monster — per haunt file). Only the first secret action per haunt pays. |
| T-04 | Betrayal under pressure — secret action in R2/R3 that changes the round | **10 per action, cap 50 per haunt (LOCKED)** | Each qualifying action in R2/R3. Max 5 qualifying actions per haunt. |
| T-05 | Traitor finishing move — the traitor lands the final down / final betrayal that ends the haunt | 50 | At Debrief, if the traitor's action is the haunt-ending action. One player, one payout. |
| T-06 | Traitor loss — traitor loses but survives to Debrief | 30 | At Debrief, if the traitor's side loses and the traitor was not exposed before R3. "Not exposed" is the host's call from the audit log (exposure = heroes correctly naming the traitor, per haunt file). |
| T-07 | Traitor exposed early — no payout | 0 | Being caught in R1 pays nothing. Stated so T-06 is not misread as "losing pays." |

**What counts as a T-04 action (PROPOSED reading of the roguelite line):** a secret action in R2 or R3 that **changes the round** — the round's outcome, a player's state, or the monster's behaviour is different because the traitor acted. The haunt file defines the secret actions for that haunt (steal, lure, false prompt followed, door left open for the monster). Three tests, all three must pass: (1) it is in R2 or R3 (R1 secret actions are T-03 territory, first only); (2) it is secret — the heroes did not know it was the traitor at the time (an action performed after exposure is not a secret action); (3) it changed the round — a steal that took an item the heroes then needed, a lure that moved the monster onto a hero, a false prompt a hero followed into danger, a door left open that let the monster through. An action that does none of those (a steal of an item nobody needed, a lure nobody followed, a door left open in a room nobody entered) pays 0 — it is noise, not betrayal.

**What does NOT count toward T-04:**
- R1 secret actions — those are T-03 (first only, 50 XP). A traitor who does three secret actions in R1 earns 50 (T-03), not 50 + 20.
- The first secret action of the haunt, whenever it happens — T-03 pays it once; T-04 pays the *subsequent* qualifying actions in R2/R3.
- Secret actions after the traitor is exposed — exposure ends the secret-action economy for that haunt (PROPOSED; the roguelite file does not state this explicitly — see §7 OQ-L20-01).
- Actions that do not change the round (see the three tests above).
- A 6th qualifying action in the same haunt — the cap is 50 (5 actions). The 6th pays 0 XP (the action still happens in the fiction; the XP does not).
- EC — traitor lines pay XP only, never EC (same rule as performance lines).

**Traitor-line maximum per haunt (arithmetic, PROPOSED lines):** the traitor's *extra* lines (beyond the shared C6 base) cap out at T-03 50 + T-04 50 + T-05 50 = **150 XP** on a traitor win, or T-03 50 + T-04 50 + T-06 30 = **130 XP** on a traitor loss where the traitor stayed hidden. T-01 (50) and T-02 (75 max) are the shared base lines, not traitor extras. Full traitor-win haunt maximum: complete 100 + survive 75 + win 50 + T-03 50 + T-04 50 + T-05 50 = **375 XP**, plus ritual 50 and teamwork 50 if earned = **475 XP**. Compare the hero-side maximum of 525 XP (§1.3): **the traitor's ceiling is 50 XP lower than the hero's ceiling on a winning haunt**, because the hero has a 200 XP performance pool and the traitor has a 150 XP extra pool. This is a finding, not a lock: the C6 rule is "do not make one side farm faster" (same 50 win band), and the extra-line gap means a traitor who plays perfectly still earns less than a hero who plays perfectly. (See §7 OQ-L20-02: should the traitor extra pool be raised to 200 to match, or is the gap intentional because the traitor also earns in-night coins from secret objectives?)

**Traitor anti-farm (roguelite §2.3, DRAFT):** a player who is the traitor in two haunts back-to-back in one night earns traitor lines at the diminishing rate 100% / 50% / 25%. The diminishing applies to the **traitor lines (T-01–T-06), not to the base completion/survival lines.** Whether the diminishing should apply at all is OPEN (roguelite OQ-02) — the player does not choose to be traitor, so punishing a player for being picked twice feels unfair; not diminishing it lets one player farm the evil side. This lane does not decide it.

**Flipped dead players (roguelite §2.3, DRAFT; death/flip reading LOCKED per numbers O-20):** a dead player who flips to haunt side keeps any XP already earned that haunt (completion/survival for rounds survived, performance lines already landed); earns **no further survival XP** for rounds after their death; earns haunt-side XP at the traitor rate for haunt-side actions (T-03/T-04 lines, capped the same way) if the haunt file defines haunt-side actions for flipped players; and does **not** earn the win bonus unless their side (now the haunt side) wins. Whether flipped dead players should earn XP at all is OPEN (roguelite OQ-03).

---

## §2. EC tiers 500 / 1,500 / 3,000 at Levels 1 / 5 / 10 — what each tier unlocks, and the pacing

### 2.1 The tiers (LOCKED 2026-11-10 — numbers §3.4; roguelite §5.2)

| Tier | EC cost | Level gate | Status |
|---|---|---|---|
| Tier 0 — Starter / free | 0 | Level 1 (none) | LOCKED (cost + gate) |
| Tier 1 — Early / cheap | 500 | Level 1 (none) | **USER-LOCKED 2026-11-10** |
| Tier 2 — Mid | 1,500 | Level 5 | **USER-LOCKED 2026-11-10** |
| Tier 3 — Late / expensive | 3,000 | Level 10 | **USER-LOCKED 2026-11-10** |

Tier is NOT power (C6 cost table §2 rationale, DRAFT): tiers are recognisability / demand, not strength. A Tier 3 belief is not stronger than a Tier 1 belief — it is more specialised / more satirical edge. This matters for the whole unlock path: buying a Tier 3 unlock is buying *variety*, not an advantage, which is what keeps the system out of pay-to-win territory (there is no real-money purchase at all — §6).

### 2.2 What each tier unlocks (counts from C6 cost table, all DRAFT prices inside the LOCKED tier structure)

| Category | Tier 0 (free) | Tier 1 (500 EC) | Tier 2 (1,500 EC) | Tier 3 (3,000 EC) | Total |
|---|---|---|---|---|---|
| Beliefs (BEL-01–20) | 5 | 7 | 5 | 3 | 20 |
| Professions (PROF-001–100) | 20 | 34 | 34 | 12 | 100 |
| Genres (GENRE-00–10) | 3 | 2 | 3 | 3 | 11 |
| Pantheons (PANT-01–11) | 2 | 4 | 3 | 2 | 11 |
| Supporting / rooms / item sets | 1 (SUPP-01 Creepy Ghosts/Shadows) | — | — | — | 12 groups total (C6 §4; full per-tier split not verified in the files read — see §7 OQ-L20-03) |
| **Total unlockables** | **31** | **47** | **45** | **20** | **154 rows (C6 §6)** |

Tier 1 unlocks are the "most widely recognisable / most requested next" (C6 rationale, DRAFT). Tier 2 are "niche but familiar." Tier 3 are "most specialised / most satirical edge." The full per-row lists live in the C6 cost table (§2–§4); this lane does not re-list all 154 rows, it records the counts and the starter set (§4).

**What a tier purchase buys (C6 §3.3, carried over):** one unlockable, permanent, account-bound (per-player profile). No consumable EC purchases. No EC refunds in this spec (proposal — user to lock refund policy; default: no refunds, purchase is final, confirm dialog required). Buying an unlock never removes content already owned. The store must show, before purchase: what the unlock contains, its EC cost, its level gate (if any), the player's current EC, and current level. After purchase: immediately usable in the next Lobby character select, transaction logged. The TV app may BROWSE unlocks read-only (proposal — C6 §9 open lock 11); it must NOT sell them. The in-night shop must NOT sell unlocks. Never spend EC in the in-night shop. Never spend in-night currency in the unlock store.

### 2.3 EC earning (LOCKED structure — numbers §3.4; roguelite §5.3)

| EC source | EC |
|---|---|
| Complete a haunt | 100 |
| Survive all 3 rounds | 50 |
| Win — hero or traitor | 50 |
| First time in a new genre (per player, once) | 100 |
| Full night (3 haunts) | 100 |
| **Per night, win every haunt** | **700** (3 × 200 + 100) |
| **Per night, complete but do not win** | **~400** |

Performance lines (P-01–P-10) and traitor lines (T-01–T-07) pay **XP only, never EC**. Whether any performance line should ever pay EC (e.g. a solo clear paying EC) is OPEN (roguelite OQ-12); the default in both source files is no.

### 2.4 Pacing in haunts and nights, on the LOCKED C6 scale

The level curve (cumulative XP, roguelite §2.1 / numbers §3.3, DRAFT — quoted verbatim): L1 0, L2 200, L3 500, L4 900, L5 1,400, L6 2,000, L7 2,700, L8 3,500, L9 4,400, L10 5,400, L11 5,500, L12 6,600, L13 7,800, L14 9,100, L15 10,500, L16 12,000, L17 13,600, L18 15,300, L19 17,100, L20 19,000. **Flag (numbers C-0.8):** the L10→L11 step is +100 while every other step from L5 on is +1,100–+1,700 — likely a typo for 6,500, for the roguelite lane to verify. The pacing below uses L5 and L10, which are unaffected by the typo either way.

| Tier | EC cost | Level gate | Haunts to reach the level gate (at 225 XP/haunt base, no performance) | Nights to reach the level gate (at ~775 XP/night) | Nights to afford the EC (at 400/night no-win → 700/night win-all) | Binding constraint |
|---|---|---|---|---|---|---|
| Tier 1 | 500 | L1 (none) | 0 — no gate | 0 | **~1 night** (1.25 at 400/night; 0.7 at 700/night) | EC only |
| Tier 2 | 1,500 | L5 (1,400 XP) | **~6 haunts** (6.2) | **~2 nights** | **~3–4 nights** (3.75 at 400/night; 2.1 at 700/night) | **EC** — the player reaches Level 5 about a night before they can afford the purchase |
| Tier 3 | 3,000 | L10 (5,400 XP) | **~24 haunts** | **~7 nights** | **~8–10 nights** (7.5 at 400/night; 4.3 at 700/night) | **EC** — at the no-win rate the player reaches Level 10 about a night before affording the purchase; at the win-all rate the level gate binds instead |

**Reading:** EC is the binding constraint at every tier at the no-win earning rate, which is exactly the C6 design intent ("the level gate should not be the binding constraint; the EC cost should be" — roguelite §2.1). A player who wins every haunt reaches Tier 3's level gate (7 nights) after they could already afford it (4.3 nights) — for strong players the level gate binds, for average players the EC binds. That split is the system working as designed, not a defect: the two constraints trade off by skill.

**Pacing with performance XP:** a player who caps performance every haunt earns up to 525 XP/haunt (base 325 + performance 200), reaching Level 5 in ~3 haunts and Level 10 in ~11 haunts — roughly twice as fast as the base rate. The EC rate does not change (performance pays no EC), so for a strong player the level gates stop binding entirely and EC alone paces unlocks. This is a deliberate consequence of "EC is steady, XP is spiky" (roguelite §5.3): skill accelerates levels, never unlock purchases.

**Full-collection horizon (arithmetic, PROPOSED finding — user to confirm intent):** buying every unlockable in the four fully-priced categories costs 20,000 (beliefs: 7×500 + 5×1,500 + 3×3,000) + 104,000 (professions: 34×500 + 34×1,500 + 12×3,000) + 14,500 (genres: 2×500 + 3×1,500 + 3×3,000) + 12,500 (pantheons: 4×500 + 3×1,500 + 2×3,000) = **151,000 EC**, before the 12 supporting/rooms/item-set rows (costs not verified in the files read — §7 OQ-L20-03). At ~400–700 EC/night that is **~216–378 nights** to own everything. The professions alone (104,000 EC) are ~150–260 nights. This lane does not propose cutting it — a completionist horizon of years is normal for a Rainbow Six-style unlock system — but the user should see the number before locking: if the intent is "a dedicated player owns most things in a season," the profession prices (34 Tier 2 professions at 1,500 EC each) are the lever, not the tier structure. (See §7 OQ-L20-04.)

---

## §3. "Memories and scares" persistence — hints and taunts only, never stats

### 3.1 The rule (roguelite §4, carried over and extended here)

Cross-run items are mostly **"memories and scares."** A memory is what the CHARACTER remembers (helps the player). A scare is what the HOUSE remembers about the player (hurts the player, as taunts and targeting — never as stats). Neither is an item, a stat, a slot, or a currency. Both are per-player, not per-party. Both are progressive-mode only: one-shot (Jackbox) mode earns and keeps nothing across nights (roguelite §1.1, §1.2; whether a within-night memory should exist in one-shot mode is OPEN, roguelite OQ-20).

### 3.2 Memories — what persists, and what a memory can do in a later run

| # | Memory kind | How it is earned | What it does in a later run | Cap (DRAFT, roguelite §4.1) |
|---|---|---|---|---|
| M-01 | Weakness memory | Land the haunt's weakness by doing in R1 (P-01) | The weakness is shown as a hint on the card before the haunt ("Fire kills mummy rats in 1 hit"). A reminder for you, not a spoiler for others — it only appears if YOU earned it. | One per haunt per player. Max 40 memories total (DRAFT — UI cap, not a power cap). |
| M-02 | Counter memory | Use a belief item as a counter successfully (e.g. Ganesh clears a labyrinth block, Mezuzah blocks a golem) | The counter is listed on the card as a known counter for that haunt. It does NOT give you the item — you still have to find it in the run. It tells you what to look for. | One per haunt per player. |
| M-03 | Room memory | Draft a room and find a weakness counter in it (P-08) | The Lobby shows "last time, the [room type] had a [counter]" as a draft hint. The room is NOT guaranteed to have it again — the draft re-rolls. The hint is a nudge, not a promise. | One per haunt per player. |
| M-04 | Boss memory | Perform the R3 finishing move (P-03) or fell the boss | The boss's finishing move is listed on the card ("Wipe the forehead while he is down"). Same rule as M-01. | One per haunt per player. |
| M-05 | Traitor memory | Be the traitor and survive to Debrief without being exposed before R3 (T-06) | The card notes "You have played traitor in [haunt] and stayed hidden." Private — only you see your traitor memories. It must never be visible to the party, or it would give the traitor away before the haunt starts. | One per haunt per player. Private by default. |

**What a memory can do in a later run (the complete list — nothing else):**
1. Show a hint line on the player card (back of card) or in the Lobby before a haunt.
2. Tell the player what to look for (a counter item, a room type, a finishing move) — knowledge that changes the player's *decisions*, never the game's *numbers*.
3. Nothing else. A memory cannot grant an item, a use, a slot, Health, Sanity, damage, a discount, a free reshuffle, or a boss weakness bypass. It cannot unlock a haunt (the host-unlocks walk still governs which haunts are playable — roguelite §4.1). It cannot be stolen, pawned, thrown, or lost. It does not occupy an equipment slot.

**Memories on the player card (roguelite §4.4, DRAFT):** the back of the card (which already shows belief items + level/stats) gains two short lists: Memories (M-01–M-05, what you know) and Scares (S-01–S-05, what the house knows about you). Each is one line per haunt, plain language, no numbers. The front of the card is unchanged. Memories and scares are visible to the player only — never to other players.

### 3.3 Scares — what the house remembers, and what it can do in a later run

| # | Scare kind | How it is earned | What it does in a later run | Cap (DRAFT, roguelite §4.2) |
|---|---|---|---|---|
| S-01 | Death scare | Downed / killed by a specific monster in a haunt | That monster's taunts in the next run of that haunt name the death ("I got you last time" — per haunt file, taunt lines DRAFT). The monster does NOT get stronger from a death scare alone — the scare is a taunt, not a stat buff. The stat change is boss buildup (§6 of the roguelite file), which is separate. | One per haunt per player. Max 10 death scares (DRAFT). |
| S-02 | Down scare | Downed (not killed) in a round | The Director's fake footsteps in the next run of that haunt are more likely to target the room where you were downed (fake-noise targeting, logged, pre-briefed — fake-footsteps rules still apply: never luring to a no-go, cooldown so players do not learn to ignore real footsteps). | One per haunt per player. |
| S-03 | Panic scare | Panicked (Sanity broken / panic state, per C4) in a haunt | The next run of that haunt starts with one extra ambient scare in R1 (a whisper, a flicker — ambient lanes, genre-independent). DRAFT: one extra ambient event, not a stat change. | One per haunt per player. |
| S-04 | Possession scare | Possessed by a demon / trickster in a haunt | The next run of that haunt, the possession prompt comes earlier (R1 instead of R2, DRAFT). Kid tier: no possession, so no possession scare in Kid tier. | One per haunt per player. |
| S-05 | Betrayal scare | Betrayed by a traitor (the traitor's action downed you or cost the haunt) | The next run, the Director's asymmetric prompts are more suspicious toward you (a private prompt that says "someone is lying" — DRAFT, per haunt file). It does NOT name the traitor. It makes you paranoid, which is the point. | One per haunt per player. |

**Scares never change stats directly.** A scare changes taunts, fake-noise targeting, ambient events, and prompt timing — never Health, damage, speed, or Sanity max. The only cross-run stat-adjacent change is boss buildup (roguelite §6), and it is capped at tier 3, visible at Haunt Roll, and never touches boss Health, damage, or move speed. This keeps scares scary without making the game unwinnable for a player who died a lot.

**Scares can be cleared (DRAFT, roguelite §4.2):** a scare is cleared when the player WINS the haunt it belongs to. Win the mummy haunt, and the mummy death scare is gone — you beat the thing that killed you, and the house forgets. The memory (M-01–M-05) stays; the scare goes. This is the roguelite's redemption loop: die, remember, come back, win, clear it. Whether a scare should clear on one win, two wins, or never is OPEN (roguelite OQ-10).

**No permadeath (DRAFT, roguelite OQ-09):** there is no permadeath in this game — a character never dies permanently, losing XP, EC, slots, or memories. Scares + boss buildup are the death consequence instead. The user should confirm.

### 3.4 The stockpile ban — what does NOT persist, and why

| Does NOT persist | Why not |
|---|---|
| Items (weapons, tools, necklaces, liquids, light, keys) | Spawn pacing (C5 §5.6: Prep 80% Basic / 10% Mythology / 10% Religious, shifting to R3 25% / 35% / 40%) and the shop's prohibitive off-class rule both assume you start each run from basics. A saved arsenal breaks both. |
| In-night currency | C6 §0: in-night only, resets at Lobby. Never converts to EC, never converts from EC. |
| Reshuffle Door Tokens (found) | Per-run item (C5 §8). Whether a player can carry one token across runs is OPEN (roguelite OQ-05). Default in the roguelite file: found per run only, no carry-over. |
| Equipment-slot contents (what is IN the slots) | The slots persist; what fills them is found fresh each run. Slot 1/2 at Haunt start are whatever was equipped in Prep that run — that is the haunt-math input. |
| Board-ups / barricades / room drafts | Per-run, per-room. |
| Traitor assignment | Fresh every haunt (Betrayal rules). |
| Boss Health / position / in-run state | Rebuilt every run; only buildup persists. |
| Pawned-item value / merchant credit | Pawn pays in-night currency, which resets. No merchant credit carries over. |
| Hidden-slot contents (clothes as hidden storage) | The hidden slot is a per-run hiding place. What was hidden last run is gone; the slot itself (the clothing) persists as part of the card/loadout, but it starts empty every run. Whether it should start with one remembered item is OPEN (roguelite OQ-11). Default: starts empty. |

### 3.5 The spell rule — knowing a spell without the casting item is a hint, not a cast

This is the stockpile ban applied to spells, and it is the sharpest edge of "memories and scares":

- **A spell is never owned.** Spells (S-01–S-08, spells file) are cast from a **casting item** — a belief item the player is holding in that run. Every cast pays all three: 1 use of the casting item + Sanity cost + cooldown; a failed cast costs nothing (spells file shared rules). A memory can record *that* a spell worked ("Freeze held the golem for 3s"), but the memory is not the item, not the use, and not the Sanity.
- **Knowing ≠ casting.** A player with an M-02 counter memory that says "Freeze works on the golem" but no Freeze casting item in hand this run cannot cast Freeze. The memory tells them what to look for in the draft and the shop; it does not put the item in their inventory. If they find the casting item, the memory's hint becomes actionable — that is the whole mechanic.
- **The memory text is a hint line, never a prayer.** Spells are cast with prayers; the 208 prayers are [USER TO RECORD] via KIRIKO and no prayer text is written anywhere in the design files. A memory must never contain, quote, or paraphrase a prayer, a sacred text, or a casting phrase. Memory text is plain description ("Freeze held the golem") — the *words* that cast it are the player's, recorded by the user, and are not game data.
- **Reading-only texts stay out entirely.** The Quran, Torah, and Guru Granth/Gutka are reading-only sacred texts, never weapons, never casting items, never memory content. A memory about a haunt whose counter involves a reading-only text records the *counter action* (e.g. "the ward held"), not the text.
- **What a spell memory can do in a later run:** (1) remind the player which spell worked on which monster/haunt; (2) tell the player which casting item to look for in the draft/shop; (3) remind the player of the spell's cost and cooldown as recorded on the card (Sanity cost, cooldown — numbers, not words). It cannot reduce the Sanity cost, skip the cooldown, grant a use, or cast without the item.
- **Boss buildup does not change this.** A tier-3 Nemesis boss still falls to the same weakness learned in R1 (roguelite §6.2) — the weakness works at every tier, it just takes more teamwork to apply. A memory of the weakness is still only a hint; the casting item still has to be found.

---

## §4. The starter roster — what a new player starts with

### 4.1 Starter beliefs — 5 (C6 cost table §2, Tier 0, DRAFT)

| ID | Belief | Notes |
|---|---|---|
| BEL-01 | Catholic | Starter. The 5 starters are the 5 largest / most recognisable (haunt-escalation file BASE PACK proposal: "the 5 largest / most recognizable, user to lock"). |
| BEL-02 | Hindu | Starter. |
| BEL-03 | Muslim | Starter. |
| BEL-07 | Jewish | Starter. |
| BEL-08 | Buddhist | Starter. |

All 5 are owned from the start at 0 EC, no level gate. Every other belief (15) is bought: Tier 1 (500 EC, Level 1): Sikh, Taoist, Witch Doctor / Folk Healer, Astrology, Atheism / Science, LGBTQ+, Gymbro. Tier 2 (1,500 EC, Level 5): Mega Church, Mormon, Flat Earther, Conspiracy Theorist, MAGA. Tier 3 (3,000 EC, Level 10): Satanism, Scientology, Corporate Capitalist BAAL-lance Worshiper. (C6 cost table §2, DRAFT.)

### 4.2 Starter professions — 20 (C6 cost table §3a, Tier 0, DRAFT)

PROF-001 Karen, PROF-002 Basement Boy, PROF-003 Absent Father, PROF-018 Mailman, PROF-013 Barista, PROF-014 Bud Tender, PROF-015 Bar Tender, PROF-031 Plumber, PROF-032 Electrician, PROF-059 Lawyer, PROF-061 CEO, PROF-062 Non-Profit CEO, PROF-073 Influencer Under 10k, PROF-074 Influencer Over 100k, PROF-089 Teacher, PROF-046 Doctor, PROF-021 Chef, PROF-025 Librarian, PROF-027 Security Guard, PROF-096 Gamer.

All 14 user non-negotiables are in this set (per the C6 table's own note), plus Teacher, Doctor, Chef, Librarian, Security Guard, Gamer — the extra 6 are a proposal, user to lock. The other 80 professions are bought: Tier 1 (500 EC, Level 1): 34; Tier 2 (1,500 EC, Level 5): 34; Tier 3 (3,000 EC, Level 10): 12. (C6 cost table §3b–§3d, DRAFT.) **Karen note:** Karen's passive is +1 equipment slot (starts 3, caps 5 — DRAFT, roguelite §3.1); she is the only profession that touches slots, and she is a starter — so a new player can start with 3 slots by picking Karen, while everyone else starts with 2. Whether that is intended (a starter profession with the only slot advantage) is flagged in §7 OQ-L20-05.

### 4.3 Starter genres — 3 (C6 cost table §4, Tier 0, DRAFT)

| ID | Genre | Notes |
|---|---|---|
| GENRE-00 | Slasher Killer | Starter. H0 haunts playable without unlocks (H0 file: "Slasher is a starter genre (proposal)"). |
| GENRE-04 | Ghost Curse | Starter. |
| GENRE-05 | Demon | Starter. H5 file: "Demon is a starter genre (proposal…). H5-1/2/3 are starter haunts in that proposal." |

The other 8 genres are bought: Tier 1 (500 EC, Level 1): Zombies, Historical / Real Events. Tier 2 (1,500 EC, Level 5): Lovecraft, Alien, Vampire / Werewolves. Tier 3 (3,000 EC, Level 10): Monster / Leviathan, Fantasy Magic, Robots Future. Unlocking a genre unlocks its haunts + its monsters for play, NOT a power increase (build-plan file, DRAFT).

### 4.4 Starter pantheons, supporting set, and what a new profile holds

- **Starter pantheons — 2 (C6 cost table §4, Tier 0, DRAFT):** PANT-01 Greek, PANT-03 Egyptian. The other 9 pantheons are bought (Tier 1: Roman, Norse, Chinese, Japanese; Tier 2: Aztec, Mayan, Thai; Tier 3: Native pan-tribal generic only, Babylonian / Anunnaki).
- **Starter supporting set — 1 (C6 cost table §4, Tier 0, DRAFT):** SUPP-01 Creepy Ghosts / Shadows. The other 11 supporting/rooms/item-set groups are bought (per-tier split not verified in the files read — §7 OQ-L20-03).
- **A brand-new profile holds:** 5 beliefs, 20 professions, 3 genres, 2 pantheons, 1 supporting set, Level 1, 0 XP, 0 EC, 2 equipment slots (3 if Karen), belief level L1 on every owned belief (roguelite §3.4 DRAFT: every belief owned starts at L1 once the player has played one haunt as it), profession tier T1 on first haunt played as that profession (DRAFT), no memories, no scares, no boss buildup. Everything else — items, in-night currency, room drafts, the Haunt Roll — is found or rolled fresh in the first run.
- **First-night path (PROPOSED, arithmetic on the LOCKED tables):** a new player plays starter genres only (Ghost Curse / Demon / Slasher Killer), earns ~400 EC for completing 3 haunts without winning (or ~700 winning all 3), and can afford their first Tier 1 unlock (500 EC) after ~1 night. The first unlock is the player's first real choice in the game — see §6.3 for the order options.

---

## §5. The Dracula starter-genre exception — what it is and how it works

### 5.1 The inconsistency that creates it (C6 unlock spec §9 open lock, quoted in substance)

The BASE PACK proposal (haunt-escalation file) names **3 starter haunts: Dracula, Golem, Mummy** — "the 3 worked examples in this thread." But the starter genres are Ghost Curse, Demon, Slasher Killer, and Dracula is GENRE-06 Vampire / Werewolves (Tier 2, 1,500 EC, Level 5), while Golem and Mummy are GENRE-08 Historical / Real Events (Tier 1, 500 EC, Level 1). The C6 unlock spec states the problem plainly: **"if Dracula is a starter haunt, either GENRE-06 Vampire/Werewolves is starter, or Dracula is available as a starter haunt without its full genre. This spec does NOT resolve it — it flags it in §9 and proposes, as the default for sim, that the 3 starter haunts are playable as starter haunts, and GENRE-06 unlocks the rest of the Vampire/Werewolves haunts. User to lock."**

The same inconsistency touches Golem and Mummy: they are GENRE-08, which is Tier 1, not starter. The C6 spec's default covers "the 3 starter haunts" as a set, so the exception as proposed would cover all three — but the H6 file only writes options for Dracula. This lane records the Dracula options as written and flags the Golem/Mummy gap (§7 OQ-L20-06).

### 5.2 The two options (H6 haunts file — PROPOSED, not locked; this lane does NOT pick)

**Option A — Starter-haunt exception (H6 proposal):** Dracula (H6-A only) is playable as the single starter Genre 6 haunt, as the intro roamer haunt, while the rest of Genre 6 stays locked behind the Genre 6 unlock (1,500 EC, Level 5). How it works in the machine:
- The haunt math walks to Dracula only when the party has no Genre 6 unlock and the host has the starter exception enabled. (H6 sim test H6-SIM-14: "Starter exception (Option A) — same party, starter exception ENABLED → Dracula (H6-A only) plays as the single starter Genre 6 haunt; H6-B and H6-C still walk to owned haunts. Logged.")
- Dracula is the canonical A1 Powerful Roamer (Betrayal #29 Tomb of Dracula) — mist form through a door, charm a player, bat swarm at a vent — so it is the intro roamer haunt: the mechanic every other roamer reskins (the Dracula rule, genre-game-pipeline §6: same mechanic, different genre).
- Buying GENRE-06 later unlocks the rest of the Vampire/Werewolves haunts (H6-B Camazotz, H6-C Full Moon / Lycaon-Fenrir, and the rest of the pool). Dracula itself does not need to be re-bought — it was already playable.
- The exception is host-gated: it applies when the host has it enabled. In a host party, the host's unlocks govern the party (C6 §6 walk).
- Consequence for the unlock path: a new player gets a Tier 2 genre's flagship haunt for free, which weakens the Tier 2 purchase (1,500 EC buys "the rest of Vampire/Werewolves" rather than "Vampire/Werewolves"). That is the trade-off the user is being asked to accept.

**Option B — No exception (H6 proposal):** Dracula unlocks with Genre 6, and the "starter haunt" label moves to a Ghost Curse or Demon haunt. Dracula is then a Tier 2 unlock haunt (1,500 EC, Level 5, ~3–4 nights). How it works in the machine:
- No special case in the walk. If the math computes Genre 6 for a party that has not unlocked it, the walk moves Genre +1 mod 11 to the next owned haunt and logs `UNLOCK_WALK`, exactly like every other locked genre.
- The starter-haunt set becomes 3 haunts drawn from the starter genres (Ghost Curse / Demon / Slasher Killer) — which haunt replaces Dracula is a new choice, not made in any file read.
- Consequence for the unlock path: the tier structure stays clean — every Tier 2 genre is fully locked until bought, and "unlock Vampire/Werewolves" means what it says. The cost is losing Dracula as the intro roamer haunt: the game's most recognisable monster (and the canonical A1 example) is behind a ~3–4 night gate.

**This lane's note (PROPOSED, not a pick):** Option A is the better *teaching* choice (Dracula is the A1 mechanic every reskin is built from, and a first-night player meeting the game's most famous monster is the strongest possible first night); Option B is the better *economy* choice (no free Tier 2 flagship, no special case in the walk, no "what does buying Genre 6 actually buy?" confusion). The user has to choose which one matters more. Do not implement both — an exception that is sometimes on is not an exception, it is a bug.

### 5.3 How the exception interacts with the rest of the system (either option)

- **Haunt math V2 is unchanged:** G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11 (LOCKED). The exception lives in the *walk* after the math, not in the math.
- **The walk (C6 §6):** if the computed haunt is not owned, walk Genre +1 mod 11 to the next owned haunt and log `UNLOCK_WALK`. If no owned haunt can be found after a full cycle (all 11 genres walked), the Director refuses the haunt and offers a 1-room test or a starter haunt the host DOES own, and logs `UNLOCK_WALK_EXHAUSTED`. It never invents a haunt and never unlocks content silently.
- **First-time genre XP:** completing Dracula under Option A — does it pay the first-time-in-a-new-genre bonus (100 XP, 100 EC) for GENRE-06? The files do not say. If it does, a starter player earns a Tier 2 genre's first-time bonus without owning the genre; if it does not, the bonus waits until the genre is bought and a *different* Genre 6 haunt is completed. (See §7 OQ-L20-07.)
- **Memories and boss buildup:** either way, a Dracula win earns a boss memory (M-04) and boss buildup for the Dracula boss (roguelite §6), and a Dracula death earns a death scare (S-01). The exception does not change persistence — it only changes availability.

---

## §6. The unlock path — Rainbow Six-style, no real-money packs

### 6.1 The model (C6 §3–§4, roguelite §5; all DRAFT except the tier costs/gates, which are LOCKED)

Rainbow Six Siege-style: play earns a persistent currency (EC — name NOT locked; the numbers file recommends N-02 "Nightmares," the roguelite lane's call, and this lane does not re-decide it), the currency buys operators — here, beliefs, professions, genres, pantheons, supporting sets — in a Lobby store, and XP gates the tiers. There are **no real-money packs**: no purchase with real money exists anywhere in the design, EC is never bought, and no unlock is sold for money. The shop (in-night, TV merchant, coins) and the unlock store (Lobby, EC) are separate systems that never exchange currency (§2.2, §3.1 of the numbers file).

### 6.2 Costs, gates, and order — the full path

| Step | What | Cost | Gate | What it unlocks in play |
|---|---|---|---|---|
| 0 | Starter roster (§4) | 0 EC | Level 1 | 5 beliefs, 20 professions, 3 genres, 2 pantheons, 1 supporting set — enough to play full nights from night one. |
| 1 | Any Tier 1 unlock | 500 EC | Level 1 | A new belief (7 to choose from), profession (34), genre (Zombies, Historical/Real Events), pantheon (Roman, Norse, Chinese, Japanese), or supporting set. Reachable after ~1 night. |
| 2 | Any Tier 2 unlock | 1,500 EC | Level 5 (~6 haunts / ~2 nights) | A new belief (5), profession (34), genre (Lovecraft, Alien, Vampire/Werewolves), or pantheon (Aztec, Mayan, Thai). Reachable after ~3–4 nights. |
| 3 | Any Tier 3 unlock | 3,000 EC | Level 10 (~24 haunts / ~7 nights) | A new belief (3), profession (12), genre (Monster/Leviathan, Fantasy Magic, Robots Future), or pantheon (Native, Babylonian/Anunnaki). Reachable after ~8–10 nights. |
| 4 | Belief level L2 / profession tier T2 | 0 EC (XP-gated, not bought) | Player Level 5 | Affinity +20% (LOCKED) and +1 use (5 total) for that belief; profession passive tier 2. Levels are earned by XP, never bought. |
| 5 | Belief level L3 / profession tier T3 | 0 EC (XP-gated, not bought) | Player Level 10 | Affinity +30% (LOCKED) and +1 use (6 total) for that belief; profession passive tier 3; L3 unlocks the class's weapon-combo recipes (crafting spec). |
| 6 | Real-case tie reveals (5 surviving Level-2 ties: COM-21/23/24/25/27) | 0 EC, 0 XP | Complete a full haunt R1+R2+R3 in ANY genre | The tie is revealed per-player, persistent. Ties are per-player, not per-host — the host-unlocks walk does NOT walk ties and does NOT grant them (C6 §1.6). |

**One XP pool (PROPOSED, numbers §3.3 O-11):** belief levels and profession tiers ride one XP pool (the player level), not separate pools per belief. If the pools were separate, the haunts-to-level would double for the second ladder. The user has not locked this (O-11 was flagged, not in the lock list) — see §7 OQ-L20-08.

**Order within a tier (PROPOSED options — the user directs the order; this lane does not pick):**

- **Option 1 — Genre-first:** spend the first Tier 1 EC on a genre (Zombies or Historical/Real Events, 500 EC), because a new genre is new haunts, new monsters, and new first-time bonuses (100 XP + 100 EC per new genre, once per player). Fastest path to more content per EC.
- **Option 2 — Belief-first:** spend the first Tier 1 EC on a belief (500 EC), because a new belief is a new character — new starting item, new affinity, new spells — and character variety is what a returning player feels first. Fastest path to more *ways to play*.
- **Option 3 — Profession-first:** spend the first Tier 1 EC on a profession (500 EC), because there are 34 of them and each is a new passive and a new card. Cheapest breadth, but the shallowest change per purchase (a passive, not a haunt or a belief).
- **Option 4 — Save for Tier 2:** bank the first 500 EC and keep playing starter content until Level 5, then buy straight into Tier 2 (1,500 EC). Slowest first purchase (~3–4 nights), but the first purchase is a bigger jump (Lovecraft, Alien, or Vampire/Werewolves). The game must not punish this — there is no interest, no bonus, and no penalty for saving; EC does not expire.

**What the store must never do:** sell power. Tier is NOT power (§2.1). No unlock grants extra Health, extra Sanity, extra damage, extra slots (except Karen's passive, which is a starter profession, not a purchase), or a stat above the starter cap. Equipment slots come from haunt completion + level-up (start 2, +1 per haunt completion + level-up, cap 5 — DRAFT, roguelite §3.1), NOT from purchases. A player who has bought nothing can beat a haunt a player who has bought everything can beat — the difference is variety, not strength.

### 6.3 The host-unlocks party pool (C6 §6, DRAFT)

- In a host party, the **host's owned unlocks govern which haunts are playable** for the whole party (roguelite §1.1: "pick any Belief + Profession the HOST owns (host-unlocks party pool)"). A guest who owns a genre the host does not cannot force that genre's haunt in the host's party.
- Character pick in a host party: any Belief + Profession the host owns. In solo play or when hosting, the player's own owned Beliefs/Professions.
- The walk (§5.3) applies the same way in both modes. One-shot mode uses the host pool too — a one-shot party can only roll a haunt the host owns.
- **Guest progress in a host party:** a guest in progressive mode earns their own XP/EC/memories for haunts played in the host's party (the profile is per-player). The host's unlocks gate *what* is played, not *whether the guest earns*. Whether a guest earns first-time genre XP/EC for a genre they do not own (because the host owns it) is not stated in the files read — see §7 OQ-L20-09.

---

## §7. OPEN QUESTIONS

| # | Question | Why it matters | Default in this file (DRAFT) |
|---|---|---|---|
| OQ-L20-01 | Do secret actions performed AFTER the traitor is exposed count toward T-04? | Exposure ends the secret. If post-exposure actions still pay T-04, the traitor is rewarded for acting openly after being caught, which breaks the "secret action" definition. If they do not pay, the exposed traitor's only remaining XP is survival + win. | No — exposure ends the secret-action economy for that haunt (PROPOSED). |
| OQ-L20-02 | Should the traitor extra-XP pool match the hero performance pool (200 XP/haunt), or is the 150-vs-200 gap intentional? | The traitor's extra ceiling (T-03 50 + T-04 50 + T-05 50 = 150) is 50 XP below the hero's performance ceiling (200). The C6 rule is "do not make one side farm faster" — the gap means a perfect traitor earns less than a perfect hero. The counter-argument: the traitor also earns in-night coins from secret objectives (20/round R1/R2), which heroes do not. | No pick made — options only: (a) raise the traitor extra pool to 200 (e.g. T-04 cap 50 → 100, or a new T-08 line worth 50); (b) keep the gap as the price of the traitor's coin advantage; (c) lower the hero performance cap to 150 to match. |
| OQ-L20-03 | What are the EC costs and tier splits for the 12 supporting / rooms / item-set groups (C6 §4)? | The 154-row total (20 + 100 + 11 + 11 + 12) is verified, but only SUPP-01 (starter, 0 EC) and SUPP-02 (Goblins, Tier 1, 500 EC) were visible in the files read. Without the other 10 rows, the full-collection EC total (§2.4) is incomplete and the store cannot be built. | Not priced here — needs the C6 §4 table read in full. |
| OQ-L20-04 | Is the full-collection horizon (~151,000 EC for the four priced categories, ~216–378 nights) intended? | At 400–700 EC/night, owning everything takes years. That is normal for a Rainbow Six-style system, but if the intent is "a dedicated player owns most things in a season," the profession prices (34 Tier 2 professions at 1,500 EC each = 51,000 EC) are the lever. | No pick made — flag for the user. Options: (a) keep as-is (years-long collection); (b) cut Tier 2 profession prices; (c) add an EC bonus for owning a full tier/category. |
| OQ-L20-05 | Karen is a starter profession with the only equipment-slot advantage (+1 slot, starts 3, caps 5 — DRAFT). Is that intended? | Every other player starts with 2 slots; a Karen player starts with 3. A starter profession holding the only slot advantage means the slot system is partly paywalled behind a character pick, not behind play. | No pick made — flag for the user. Options: (a) keep (Karen is the slot character); (b) move Karen's +1 to a level reward instead; (c) give every profession a slot-relevant trade-off. |
| OQ-L20-06 | Does the starter-haunt exception cover Golem and Mummy too, or only Dracula? | Golem and Mummy are GENRE-08 (Tier 1, 500 EC, Level 1), not starter genres — the same inconsistency as Dracula, one tier lower. The C6 spec's default covers "the 3 starter haunts" as a set, but the H6 file only writes options for Dracula. | No pick made — flag for the user. Options: (a) all three are starter haunts (GENRE-08 effectively starter for Golem/Mummy only, GENRE-06 for Dracula only); (b) only Dracula gets the exception, Golem/Mummy wait for a GENRE-08 purchase; (c) no exceptions at all (Option B for all three). |
| OQ-L20-07 | Under Option A (Dracula exception), does completing Dracula pay the first-time-in-a-new-genre bonus (100 XP + 100 EC) for GENRE-06? | If yes, a starter player earns a Tier 2 genre's first-time bonus without owning the genre. If no, the bonus waits until the genre is bought and a different Genre 6 haunt is completed — and the player may never get a first-time bonus for the genre they first met. | No pick made — options: (a) yes, the haunt counts as the genre's first time; (b) no, the bonus requires owning the genre; (c) yes for XP, no for EC (or vice versa). |
| OQ-L20-08 | One XP pool or separate pools for belief levels vs profession tiers? | One pool (numbers §3.3 O-11, PROPOSED): one player level gates everything. Separate pools would mean 20 belief XP bars + 100 profession XP bars, and the haunts-to-level doubles for the second ladder. The user has not locked this. | One pool (PROPOSED, numbers file's recommendation). |
| OQ-L20-09 | Does a guest in a host party earn first-time genre XP/EC for a genre the host owns but the guest does not? | The host's unlocks gate what is played; the guest's profile records what they earn. If the guest earns the bonus, they are paid for content they do not own; if they do not, the guest's progression stalls in a generous host's party. | No pick made — options: (a) yes, the guest earns it (the experience is theirs); (b) no, first-time bonuses require owning the genre; (c) the guest earns the XP but not the EC. |
| OQ-L20-10 | Should there be an overall per-haunt cap on traitor XP (mirroring the 200 performance cap), or is T-04's 50 cap enough? | The numbers file (C-0.2) records that the only per-haunt traitor cap is T-04 50. The traitor's total per haunt is bounded by the line values (max 475 XP on a win, §1.4), but there is no single cap number to tune — unlike the hero side, where 200 is the tuning dial. | No pick made — options: (a) no overall cap (line values are the bound); (b) an overall traitor cap of 200 XP/haunt on the extra lines (T-03+T-04+T-05+T-06), matching the hero performance cap; (c) an overall cap of 150, locking the current ceiling in. |
| OQ-L20-11 | Performance cap tuning: is 200 XP/haunt (LOCKED) the right number, or should it move after the first playtest? | The cap is the single most tunable number in the XP system (roguelite OQ-18): it decides whether a perfect night (~1,375 XP) feels rewarding or runaway vs an ordinary winning night (~775 XP). No Pixel test data exists; every rate is a DRAFT assumption. | 200 XP/haunt (LOCKED) — re-tune only on measured playtest data, not on theory. |
| OQ-L20-12 | Currency name: which of N-01–N-08 (or a new name) is the earned currency's real name? | Player-facing in the Lobby store, on every price, and in C6 §7 (`earnedCurrency`, `ecCost`). The numbers file recommends N-02 "Nightmares"; N-01 Scares is ruled out (collides with the §3.3 scare mechanic). The roguelite lane's call; this lane does not re-decide it. | No pick made — recommendation carried: N-02 Nightmares. |
| OQ-L20-13 | C6 level-curve L11 typo: L10 5,400 → L11 5,500 (+100) → L12 6,600 (+1,100). Is L11 6,500? | Every other step from L5 on is +1,100–+1,700. The +100 step breaks the pattern (numbers C-0.8). L5/L10 pacing is unaffected, but any pacing past Level 10 is wrong until this is fixed. | Flagged for the roguelite lane to verify (probably 6,500). Not a user lock — a file fix. |
| OQ-L20-14 | Should any performance line ever pay EC (e.g. a solo clear paying EC)? | EC buys unlocks and should be steady (400–700/night). Paying EC for performance makes EC spiky and makes unlocks arrive faster for skilled players — a soft skill-to-win gap, not pay-to-win, but still a gap. (Roguelite OQ-12.) | XP only for performance lines; EC only on C6 lines (DRAFT default from both source files). |
| OQ-L20-15 | Does the traitor diminishing rule (100% / 50% / 25% for back-to-back traitor haunts) apply at all, since the player does not choose to be traitor? | The traitor role is assigned by Betrayal rules, not chosen. Punishing a player for being picked twice feels unfair; not diminishing it lets one player farm the evil side. (Roguelite OQ-02.) | Diminishing applies to traitor lines only (DRAFT). |

---

## §8. Mom's line — "three-letter vs three-word" (presented, NOT decided)

The user said "three-letter" (per the alignment synthesis and MEMORY: "the user said three-letter — flag to confirm"). The persona file (`ghost-hunter-mom-waller-persona.md`, L5) already flagged it: *"All handler messages are extremely simple and short. I read 'three-letter sentences' as three-word style short sentences — short, plain, no jargon. Flag: confirm if you meant literally three-letter words, or three-word sentences. Examples below use 2-4 words, all instantly readable in the dark on a phone."* This lane presents the readings. It does NOT decide — the user decides.

### Reading A — Three-WORD sentences (the persona file's reading)

Mom speaks in extremely short sentences of roughly three words: "It's okay, sweetie." / "Mommy's here now." / "Don't cry, baby." / "You're safe here." / "Hold my hand." / "Stay with Mom." / "It can't hurt you." Phase 2 (Mom cracks) shortens further: "Stay put now." / "Don't move yet." / "Do what I say." / "I said stay." The file's stated length rule (L79): **never more than 4 words at Phase 1–2, never more than 3 words at Phase 3–4.** Short sentences read fast in darkness, under stress, on a small phone screen; long explanations kill dread. Warm, simple, maternal, present tense, cliches on purpose — every player has heard these from a mom, so they trust them instantly, and that trust is the setup for the Waller reveal.

- What it is: a **word-count** rule (2–4 words, tightening to ≤3 words as intensity rises).
- What it is not: a letter-count rule. "Mommy's" is 7 letters, "sweetie" is 7, "Don't" is 5 — all appear in the file's own examples.
- Consequence: the handler's lines are writable in normal English. The Director can generate them, Mom can say them, and the player can read them at a glance.

### Reading B — Three-LETTER words, literally

Every word Mom says is exactly three letters long: "Run. Now." / "Mom is…" — no. "Mom" is three letters; "is" is two; "here" is four; "now" is three; "cry" is three; "run" is three. A literal three-letter-words rule would ban "Mommy's," "sweetie," "Don't," "safe," "here," "baby" (four letters), "hold," "hand" (four), "stay" (four), "with" (four) — nearly every word in the file's own example lines. The vocabulary collapses to a tiny set (mom, run, now, cry, see, say, bad, go, no, yes, get, hid, die, lie, win, war, god, sin, ask, try, cut, hit, end, out, off, all, one, two, six, ten, red, hot, cold is four — no). Two consequences follow: (1) Mom could barely form a sentence ("Mom see you" is 3+3+3, but "you" is three letters — "Mom see you" works; "Mom is here" fails on "is" and "here"); (2) the constraint itself becomes the horror — a handler who can only speak in three-letter words sounds broken, inhuman, wrong, which fits the Waller reveal (she was never really Mom) but destroys the Phase 1 trust-building (a mom who talks like a telegram is not comforting, she is uncanny from the first line).

- What it is: a **letter-count** rule (every word exactly 3 letters).
- What it is not: what the persona file's examples do. Adopting it means rewriting every example line in the persona file.
- Consequence: Phase 1 (warm, trusting Mom) becomes nearly unwritable; Phase 3–4 (Waller, cold, ordering) becomes the natural home of the constraint — the reveal could BE the moment Mom's language breaks into three-letter words. That is a design idea, not a reading of the user's words, and it is offered here only as a consequence to consider, not a proposal.

### Reading C — Three-letter sentences as a mishearing of "three-word sentences" (the likely intent)

The user said "three-letter" and meant "three-word" — a slip of the tongue, in a thread where the user corrects himself bluntly ("I misspoke — Karen doesn't get a catch phrase", "Poseidon not poison") and expects corrections carried through without re-arguing. The persona file already adopted this reading and flagged it for confirmation. Under this reading there is nothing to change: the file's examples and its ≤4/≤3-word length rule already implement it.

### What this lane does NOT decide

- It does not pick Reading A, B, or C. The user picks.
- It does not rewrite the persona file's examples under Reading B. If the user picks B, the persona file needs a full rewrite of every example line, and Phase 1 needs a new trust-building mechanism (a three-letter-words Mom cannot say "Mommy's here now").
- It does not change the handler's arc (Mom → cracks → Waller), which is the same under all three readings. Only the language constraint changes.
- **One question for the user, in one line:** did you mean three-word sentences (Reading A/C — the file as written), or literally three-letter words (Reading B — a full rewrite, and possibly the reveal itself)?

---

## §9. What this file does NOT do

- Does not edit any master file. Does not re-price any C6 unlock cost, XP award, EC award, or level-curve number. Does not change the loop (C5), the haunt files (H0–H10), the shop (C4), the Director (C3), or the player card (C7).
- Does not lock the earned currency's real name (§6.1 — options carried, recommendation N-02 Nightmares, roguelite lane's call).
- Does not lock the Dracula exception (§5 — Options A/B presented, user to lock), the traitor diminishing rule, the scare-clear rule, the hidden-slot rule, or any OPEN question in §7.
- Does not decide Mom's three-letter vs three-word line (§8 — readings presented, user to decide).
- Does not set starting stats beyond what the numbers file locked (Health/Sanity 100, stats mean 5 — numbers §4.1, O-18). Does not invent a cloud account system — profiles are local-first (host SQLite authority for the party, phone copy as cache — C6 §7; final store is a C1 lock).
- Does not generate, buy, or bundle AI horror assets (PARKED). Does not invent physical items, cards, kits, or purchases. Does not write prayer texts.
- No Pixel test data exists. Every rate in the source files (stop rates, hit rate ~60%) is a DRAFT assumption, not a measurement. The first re-run trigger is the Pixel 10 playtest.

---

## §10. Sources & cross-references

| This file's section | Source file |
|---|---|
| §1 caps, base lines, traitor lines | `roguelite-layer-20261110.md` §2.2–§2.4; `numbers-economy-fleshed-20261110.md` §0 C-0.2, §3.2, §3.5, §6 (O-19, O-20, O-21) |
| §2 EC tiers, pacing | `numbers-economy-fleshed-20261110.md` §3.3–§3.4, §6; `roguelite-layer-20261110.md` §5.2–§5.4; `build/c6-unlock/c6-cost-table.md` §2–§4 |
| §3 memories & scares, stockpile ban, spell rule | `roguelite-layer-20261110.md` §4; `numbers-economy-fleshed-20261110.md` §4.8 (spell costs); spells file shared rules (via numbers §4.8) |
| §4 starter roster | `build/c6-unlock/c6-cost-table.md` §2, §3a, §4; `haunt-escalation-taunts-seance-packs-20261109.md` (BASE PACK proposal) |
| §5 Dracula exception | `build/c6-unlock/c6-unlock-spec.md` §6, §9; `build/h6-vampire-werewolves/h6-haunts.md` (Options A/B); `genre-game-pipeline-20261109.md` §6 (Dracula rule) |
| §6 unlock path | `build/c6-unlock/c6-unlock-spec.md` §2–§3, §6; `roguelite-layer-20261110.md` §5; `numbers-economy-fleshed-20261110.md` §3.1, §3.4 |
| §8 Mom's line | `ghost-hunter-mom-waller-persona.md` L5, L79; alignment synthesis (user said three-letter — flag to confirm) |
