# Gap Lane 01 — Roguelite Layer Fleshed (B2-03)

**Date:** 2026-11-10. **Status: DRAFT — all work in this file is DRAFT. Nothing here is user-locked unless marked LOCKED with its source cited.** This file fleshes out the roguelite layer. It does NOT edit any master file, cost table, or build spec. It does NOT regenerate the PDF. The user folds it in after locking.

**Lane:** L01 (roguelite layer), gap-filling wave, 2026-11-10.

**Sources read in full:** `roguelite-layer-20261110.md` (466 lines, B2-03 base); `numbers-economy-fleshed-20261110.md` (B2-01, the numbers reference, including the 2026-11-10 NUMBERS LOCK). No other files were read; anything this file needs from C5/C6/haunt files is quoted through those two sources, not re-derived.

**How to read this file.** Every number is marked **LOCKED** (user-locked 2026-11-10, with the file + section cited) or **PROPOSED** (this file's recommendation, with reasoning, for the user to lock, change, or reject). Where a proposed number replaces or corrects a number in a source file, the old reading is quoted and the change is stated — nothing is silently overwritten. Conflicts are listed in §9 OPEN QUESTIONS, not silently picked.

**Game context (carried, not re-decided):** Betrayal × Jackbox AR party horror; host PC AR-maps the house, phones sign in after; front camera = reactions, back = AR; Director is an AI model; 3 rounds (Learn / Waves / Boss); TV is one of the 3 rooms or the starting hall; TV room has 3 AR anchors — mystery box (left), shop (corner), crafting table (right, L-formation); shop currency persists only within the party night; 34 haunts, 26 beliefs, 12 archetypes, 11 genres, 11 game types; 504 Tripo prompts canonical for 3D, free models are variations; AI horror assets PARKED (do not generate/buy/bundle; Belief 22 art is user-made). Visual style: film grain/filter, realistic not perfectly HD, monster shown as late as possible (Sinister, Outlast, Content Warning). Architecture: local-only, zero-knowledge; assets offline and bundled, nothing fetched at runtime.

---

## §0. Corrections carried into this file (read first)

These are corrections the numbers file already established. This file inherits them so the roguelite layer does not re-inherit the errors.

- **C-0.2 — There is NO "traitor XP cap 200/haunt".** The 200/haunt cap is the **performance** XP cap (roguelite §2.2: P-01–P-10 pay at most 200 XP per haunt per player on top of the C6 lines — USER-LOCKED 2026-11-10, numbers file §3.5). The only per-haunt traitor cap is **T-04 (betrayal under pressure): 10 per action, cap 50 per haunt** — USER-LOCKED 2026-11-10 (numbers file §3.5). §3 of this file records the correct caps.
- **C-0.8 — The C6 level curve has a likely typo at L11.** Roguelite §2.1 / numbers file §3.3 quote the curve verbatim: L10 5,400, **L11 5,500** (+100), L12 6,600 (+1,100). Every other step from L5 on is +1,100–+1,700; the L10→L11 step of +100 breaks the pattern (numbers file suggests probably 6,500). This file flags it again in §9 OQ-G01 and does NOT re-price the curve. Note the knock-on: if L11 is corrected to 6,500, then L12 6,600 is itself only +100 — so the fix is not a single number, it is the L10–L12 stretch. **Pacing in §2 is unaffected:** it only uses L5 (1,400) and L10 (5,400), both below the suspect stretch.
- **Freeze / gun / boss baselines are settled and are not roguelite numbers.** Spell Freeze 3s (boss breaks free 1s), sound stun 3s, gun 20, boss damage 20, boss HP 200/solo 100, stun 50 damage in 5s = 2s — all USER-LOCKED 2026-11-10 (numbers file §4.2, §4.5, §4.7). This file uses them as fixed inputs (notably the boss baseline in §5) and does not re-open them.

---

## §1. Two modes — one-shot (Jackbox) vs progressive (roguelite)

The mode is a **Lobby choice, made before Scan** (roguelite §1). It is not a mid-run switch. Both modes play the same haunt — same math V2, same 3 rounds, same rooms, same Director. What differs is only what persists. The in-night economy is identical in both modes: shop prices 50/30/40/60/20 USER-LOCKED 2026-11-10 (numbers file §2.1), off-class 3× USER-LOCKED 2026-11-10 (numbers file §2.2), pawn formula USER-LOCKED 2026-11-10 (numbers file §2.4), in-night coins earned and spent inside the night only, reset at Lobby (numbers file §3.1).

### 1.1 One-shot party mode (Jackbox mode)

- **Who it is for:** a party here for one night, friends who may never play again, a first-time group, a Halloween night (roguelite §1.1).
- **Character:** pick any Belief + Profession the **HOST owns** (host-unlocks party pool, C6 §6.1 — DRAFT rule in the roguelite file, user to lock). No XP, no EC, no level, no equipment-slot growth is recorded for anyone. The player card shows the character as picked, nothing more.
- **What persists:** NOTHING across nights. No XP. No EC. No memories, no scares, no boss buildup. No unlocks earned. The Debrief still plays (playback reel, deaths, event triggers) because the reel is the night's memory, not a persistent record — it is shown once, then gone.
- **What it keeps within the night:** everything in the night itself — Prep drafts, items found, shop purchases with in-night currency, equipment slots the player STARTS with (2 DRAFT, Karen +1 DRAFT — same start as progressive, §7), the Haunt Roll, all 3 rounds, breathers, the boss. A one-shot night is a complete game, not a demo.
- **Mystery box:** available in one-shot exactly as in progressive — it is an in-night anchor, not a persistent system. Cost 40 PROPOSED (not locked), pool excludes L3 belief weapons and Block Glock PROPOSED, flat 40 with no 3× rule PROPOSED (task brief, 2026-11-10). The box takes in-night coins, which exist in both modes.
- **Haunt Roll / unlock walk:** the host-unlocks walk (C6 §6.2) still applies — a one-shot party can only roll a haunt the host owns. A locked haunt walks to the next owned haunt and logs it.
- **Boss:** the boss is the base boss for that haunt (boss buildup §5 does NOT apply). The boss does not remember anyone, because there is no one to remember.
- **Why it exists:** Jackbox is the reference — anyone can join, play one game, and leave with nothing owed. No grind, no account, no "you should have played last week."

### 1.2 Progressive roguelite mode

- **Who it is for:** the same group coming back, a solo player building a character over weeks, anyone who wants the house to remember them (roguelite §1.2).
- **Character:** a persistent per-player profile (C6 §7 `PlayerProfile`: `playerId`, `xp`, `level`, `earnedCurrency`, `owned`, `transactions`). The profile lives on the player's phone (cache) with the host's hash-chained SQLite as authority for the party (C6 §7 — final store is a C1 lock, OPEN).
- **What persists:** XP (§2), earned currency (§6), level + affinity levels (§7), equipment slots (§7), owned unlocks (C6), memories and scares (§4), boss buildup (§5), real-case tie reveals (C6 §1.6 — earned by completing a full haunt R1+R2+R3 in ANY genre, per-player, persistent).
- **What resets every run:** everything found in the run — items, in-night currency, room drafts, the Haunt Roll result, the boss's in-run state, board-ups, reshuffle tokens spent. The next run re-drafts from Scan/Prep; rooms, items, and haunt re-roll from the new inventory snapshot (C5 §1 state 13).
- **Mode switch:** a player can play one-shot one night and progressive the next. One-shot nights earn NOTHING toward the progressive profile — no XP, no EC, no memories. The profile does not go backwards either: a one-shot night cannot lose XP, EC, slots, or memories. Switching modes is free and unlimited (DRAFT — roguelite §1.2; whether a progressive character can ever be "retired" into one-shot is §9 OQ-G02).

### 1.3 Mode comparison table

| Feature | One-shot (Jackbox) | Progressive (roguelite) |
|---|---|---|
| Character pick | Host's owned Beliefs/Professions | Player's own owned Beliefs/Professions (solo/hosting) or host pool (in a host party) |
| XP earned | None | §2, at Debrief |
| Earned currency earned | None | §6, at Debrief |
| Level / affinity level | Not recorded | Persists, gates affinity boost + unlock tiers |
| Equipment slots | Start 2 (DRAFT), no growth | Start 2, +1 per haunt completion + level-up, cap 5 (DRAFT) |
| Memories & scares | None | §4 — persists |
| Boss buildup | Base boss only | §5 — boss remembers you across runs |
| Unlocks earned | None | EC buys unlocks in the Lobby store (C6) |
| In-night currency (coins) | Earned + spent in-night only, resets at Lobby | Same |
| Mystery box (40, PROPOSED) | Yes, in-night only | Yes, in-night only |
| Room shuffle / reshuffle | Yes, in-night only | Yes, in-night only; draft knowledge is a memory (§4.1 M-03), not a room |
| Debrief reel | Yes, shown once | Yes, shown once; deaths also feed memories (§4.2) |
| ALL-STOP / safety | Identical in both modes | Identical in both modes |
| Kid / family tier | Identical in both modes | Identical in both modes; Adult-only unlocks hidden in Kid tier (C6 §5, DRAFT) |

### 1.4 Per-mode rules that are NOT symmetric (PROPOSED — stated explicitly because the asymmetry is the point)

- **A one-shot night cannot dodge a boss buildup tier for free.** Playing one-shot against a boss you are Nemesis against faces the BASE boss (no buildup applies in one-shot), but earns nothing. The dodge costs the night's XP/EC. Whether that dodge should be prevented at all is §9 OQ-G02 (roguelite OQ-01).
- **A progressive player in a one-shot party earns nothing, and the party's progressive profiles are untouched.** The host's unlock pool still governs the Haunt Roll in one-shot; the guests' profiles are simply not written to.
- **A progressive character's memories do not leak into a one-shot night.** A player who knows the mummy weakness from progressive play still knows it in their head — the game cannot and does not erase that — but the game shows no hint card, no boss memory line, and no scare taunts in one-shot. The in-game record is blank; the player's own memory is theirs. This is a presentation rule, not an enforcement rule, and it is stated as such so nobody builds a system to police it.
- **Memories/scares within a single one-shot night:** PROPOSED none, even within the night (roguelite OQ-20 default: progressive-only). A within-night hint ("you died to this last haunt in this same night") is not persistence across nights, but it is a memory system, and one-shot is defined as "nothing persists." User call — §9 OQ-G03.

---

## §2. XP pacing on the locked C6 scale

### 2.1 The locked scale (USER-LOCKED 2026-11-10 — numbers file §3.2, §3.3)

The C6/roguelite scale is the single XP scale (USER-LOCKED 2026-11-10). The TV app's 10-XP lines and the sim's per-stop XP lines are superseded (numbers file §3.2 conversion tables). XP is awarded at **Debrief** (USER-LOCKED 2026-11-10, numbers file §3.5) — never at round end, never before the Haunt begins, never for a run ended by ALL-STOP.

**Base C6 lines (carried over unchanged, DRAFT values — the scale is locked, the line values are the C6 DRAFT values the lock adopted):**

| Source | XP |
|---|---|
| Complete a haunt (reach Debrief) | 100 |
| Survive a round (R1 / R2 / R3) | 25 per round |
| Win — hero / survivor | 50 |
| Win — traitor / hidden traitor | 50 (same band as hero — do not make one side farm faster) |
| Complete a ritual / proof | 50 |
| First time in a new genre (per player, once) | 100 |
| Teamwork action (revive, hold circle, board-up save) | 25 per action, cap 50 per haunt |
| Full night (3 haunts back-to-back) | 100 |

**Ordinary winning haunt (base lines only):** 100 complete + 75 survive-all-3 + 50 win = **225 XP per haunt**. **Ordinary winning night (3 haunts):** 3 × 225 + 100 night bonus = **~775 XP per night** (numbers file §3.2; roguelite §2.1).

**Level curve (C6 §5, DRAFT values, quoted verbatim — numbers file §3.3):** L1 0, L2 200, L3 500, L4 900, L5 1,400, L6 2,000, L7 2,700, L8 3,500, L9 4,400, L10 5,400, L11 5,500, L12 6,600, L13 7,800, L14 9,100, L15 10,500, L16 12,000, L17 13,600, L18 15,300, L19 17,100, L20 19,000 (cumulative XP).

**Gates (USER-LOCKED 2026-11-10 — numbers file §3.3):** belief L2 / profession T2 at **player Level 5**; belief L3 / profession T3 at **player Level 10**. L1 at player Level 1 (no gate — every belief owned starts at L1 once the player has played one haunt as it, DRAFT, roguelite §3.4). Unlock tiers ride the same levels: Tier 2 1,500 EC at Level 5, Tier 3 3,000 EC at Level 10.

### 2.2 Pacing — the headline numbers (PROPOSED arithmetic on locked inputs)

| Pace | XP per haunt | XP per night (3 haunts) | Haunts to L5 (1,400) | Nights to L5 | Haunts to L10 (5,400) | Nights to L10 |
|---|---|---|---|---|---|---|
| Ordinary winning run (base lines only) | 225 | ~775 | 6.2 | ~2 | 24 | ~7 |
| Perfect run (base + performance cap 200) | 425 | ~1,375 | 3.3 | ~1.1 | 12.7 | ~4.2 |
| Solo winning run (base + solo clear P-06 100) | 325 | ~1,075 | 4.3 | ~1.4 | 16.6 | ~5.4 |
| Completing but never winning (100 + 75, no win 50) | 175 | ~625 | 8 | ~2.7 | 30.9 | ~10.3 |

Arithmetic shown so it can be checked: perfect per haunt = 225 + 200 (performance cap, LOCKED, §3.1) = 425; perfect night = 3 × 425 + 100 = 1,375. Solo per haunt = 225 + 100 (P-06, within the 200 performance cap) = 325; solo night = 3 × 325 + 100 = 1,075. Non-winning night = 3 × 175 + 100 = 625.

**What the pacing means (PROPOSED reading):** the C6 scale is a slow meta-progression — weeks, matching the unlock tiers' "~8–10 nights" for Tier 3 (numbers file §3.3). Level 5 in ~2 ordinary nights and Level 10 in ~7 ordinary nights is the locked pacing. A perfect player reaches L10 in ~4 nights; a player who completes but never wins reaches L10 in ~10 nights. The gap between a good night and a great night is real but not runaway — that is exactly what the 200 performance cap is for (roguelite §2.2).

### 2.3 Performance XP lines (PROPOSED values, cap LOCKED)

Performance lines P-01–P-10 pay XP only, never EC (roguelite §2.2, §5.3; numbers file §3.4). Values are PROPOSED as written in the roguelite file; the cap is LOCKED.

| # | Performance line | XP (PROPOSED) | When |
|---|---|---|---|
| P-01 | Weakness taught — first use of the haunt's weakness in R1 | 50 | The moment the weakness lands by doing; first player only |
| P-02 | Weakness applied in R2 under pressure | 10 per stop, cap 50/haunt | Each time the weakness stops a wave enemy in R2 |
| P-03 | Boss finishing move | 50 | The player who performs the R3 finishing move |
| P-04 | Boss damage share — top damage dealer | 30 | At Debrief, most boss damage in R3 (host combat log) |
| P-05 | No-down run (personal) | 50 | At Debrief, never downed in any round |
| P-06 | Solo clear | 100 | At Debrief, solo player completes the haunt |
| P-07 | First-time weakness (per haunt, per player, once) | 50 | First time that player uses that haunt's weakness successfully |
| P-08 | Room drafted well — first room draft that yields a weakness counter | 20 | At the moment the counter item is picked up in a drafted room |
| P-09 | Noise discipline — quietest player | 30 | At Debrief, lowest noise total in a stealth haunt (Hide/Prop, Slasher) |
| P-10 | Decoy / misdirection — fake noise used to save a teammate | 30, capped 30/haunt | When a decoy draws the monster away from a downed teammate |

**Performance cap (USER-LOCKED 2026-11-10): performance lines pay at most 200 XP per haunt per player on top of the C6 lines** (numbers file §3.5; roguelite §2.2). A perfect night reaches ~1,375 XP vs an ordinary winning night ~775 XP. Whether 200 is the right cap is the single most tunable number in this layer — §9 OQ-G04 (roguelite OQ-18).

**What performance XP never pays for (USER-LOCKED 2026-11-10):** screaming, being scared, jump-scare reactions, front-camera scream-meter readings, idling, opening doors, picking up items, in-night shop purchases. Scream XP is **0** (numbers file §3.5, O-19 — paying for screams would farm the scream meter). No XP before the Haunt begins. No XP for a run ended by ALL-STOP.

### 2.4 XP anti-farm (carried from C6, PROPOSED as written in the roguelite file)

- Repeat the same haunt back-to-back in one night: **100% / 50% / 25%** for the 1st / 2nd / 3rd+ completion that night (C6 §5). Applies to completion XP and performance XP (P-01–P-10) alike.
- Minimum haunt length for completion XP/EC: DRAFT **5 minutes**. A haunt ending faster awards round XP/EC only, if earned.
- No separate nightly XP cap is proposed (roguelite §2.4). Whether one is needed on top of diminishing is §9 OQ-G05 (roguelite OQ-04).
- **First-time bonuses are once ever, per player:** first-time genre 100 (once per genre), first-time weakness P-07 50 (once per haunt). They cannot be farmed by definition.

### 2.5 EC pacing alongside XP (PROPOSED arithmetic on C6 lines — the two economies share the same nights)

EC is paid only on the C6 lines (roguelite §5.3; numbers file §3.4): complete a haunt 100, survive all 3 rounds 50, win 50, first time in a new genre 100, full night 100. Performance lines and traitor lines pay **XP only, not EC** — EC is steady and predictable, not spiky with performance.

| EC pace | EC per night | Nights to Tier 1 (500 EC) | Nights to Tier 2 (1,500 EC) | Nights to Tier 3 (3,000 EC) |
|---|---|---|---|---|
| Win every haunt | 700 (3 × 200 + 100) | ~1 | ~2.1 | ~4.3 |
| Complete but do not win | ~400 | ~1.3 | ~3.8 | ~7.5 |

**The gate-crossing (PROPOSED reading — the finding that matters for the lock):** Tier 3 costs 3,000 EC **and** gates at player Level 10. At the win-every-haunt rate (700/night) the EC is ready in ~4.3 nights but Level 10 takes ~7 ordinary nights — **the level gate binds, EC waits**. At the complete-but-not-win rate (~400/night) the EC takes ~7.5 nights and Level 10 takes ~10.3 nights — **the level gate still binds, barely**. At the perfect-play rate the gap widens further (EC in ~4 nights, L10 in ~4.2 nights — nearly tied). Net: on the locked numbers, **Level 10 is the binding gate for Tier 3 in every pace except the slowest**, and Tier 2 shows the same pattern (EC ready ~2.1 nights at win rate, L5 at ~2 nights — nearly tied; at no-win rate EC ~3.8 nights vs L5 ~2.7 nights — EC binds). The two gates cross each other between Tier 2 and Tier 3. If the user wants EC to be the binding constraint (C6 §5: "the level gate should not be the binding constraint; the EC cost should be" — roguelite §2.1), the numbers as locked do the opposite at Tier 3. That contradiction is §9 OQ-G06 — it is a choice between raising Tier 3 EC, lowering the L10 XP threshold, or accepting that the level gate binds at the top tier. This file does not pick; it shows the crossing.

**One pool or separate pools (PROPOSED — numbers file §3.3, O-11):** one XP pool for belief levels and profession tiers. If the pools are separate, the haunts-to-level double for the second ladder. Not in the 2026-11-10 lock list; user to lock — §9 OQ-G07 (roguelite OQ-07).

---

## §3. Traitor XP fleshed

### 3.1 The band rule (LOCKED structure)

Traitor XP is the same band as hero XP: traitor win 50, same as hero win 50 (C6 §2.2 — do not make one side farm faster). Traitor survival pays the same as hero survival (25 per round). The traitor lines below extend that rule so the traitor's PLAY, not just the traitor's win, is paid — because a traitor who loses well still played a good evil game, and a traitor who wins by doing nothing should not be paid like a traitor who hunted (roguelite §2.3).

### 3.2 Traitor lines (PROPOSED values as written in the roguelite file)

| # | Traitor line | XP (PROPOSED) | When |
|---|---|---|---|
| T-01 | Traitor win | 50 | At Debrief, if the traitor / hidden-traitor win condition is met |
| T-02 | Traitor survive — traitor survives all 3 rounds | 25 per round survived | At Debrief (same as hero survival) |
| T-03 | First betrayal — first successful secret action | 50 | The moment the traitor's first secret action lands (a steal, a lure, a false prompt followed, a door left open for the monster — per haunt file); first secret action per haunt only |
| T-04 | Betrayal under pressure — secret action in R2/R3 that changes the round | 10 per action, **cap 50 per haunt** | Each qualifying action in R2/R3 |
| T-05 | Traitor finishing move — the traitor lands the final down / final betrayal that ends the haunt | 50 | At Debrief, if the traitor's action is the haunt-ending action |
| T-06 | Traitor loss — traitor loses but survives to Debrief | 30 | At Debrief, if the traitor's side loses and the traitor was not exposed before R3 (exposure = heroes correctly naming the traitor, per haunt file, host's call from the audit log) |
| T-07 | Traitor exposed early — no payout | 0 | Being caught in R1 pays nothing. Stated so T-06 is not misread as "losing pays." |

**Caps (LOCKED — numbers file §3.5, §6):**
- **T-04 cap 50 per haunt — USER-LOCKED 2026-11-10.** This is the ONLY per-haunt traitor cap. There is no 200/haunt traitor cap (see §0 C-0.2).
- **Performance cap 200 per haunt per player — USER-LOCKED 2026-11-10.** It applies to P-01–P-10. Whether traitor lines sit inside or outside that 200 cap is NOT decided anywhere in the sources: the roguelite file caps "performance lines P-01–P-10" and lists traitor lines separately. PROPOSED reading: traitor lines are their own band and are NOT inside the 200 performance cap, because the cap text names P-01–P-10 only — but a traitor who also earns performance lines (a traitor can land P-02-style weakness play only as a hero; as traitor their play is T-lines) rarely double-dips in practice. The clean statement for the user is §9 OQ-G08: does the 200 cap cover T-lines too, or only P-lines?

**Traitor XP worked example (PROPOSED arithmetic):** a traitor who wins, survives all 3 rounds, lands a first betrayal, and performs 3 qualifying R2/R3 actions earns 100 (complete) + 75 (survive) + 50 (T-01 win) + 50 (T-03) + 30 (T-04, 3 × 10) = **305 XP for the haunt** before first-time/teamwork lines. A hero who wins the same haunt with a first weakness and a finishing move earns 100 + 75 + 50 + 50 (P-01) + 50 (P-03) = **325 XP**. The bands are within 20 of each other by construction — that is the "same band" rule working. A traitor who is exposed in R1 and loses earns 100 + 75 + 0 = **175 XP** (completion + survival only, no T-lines) — exposure is the traitor's failure and it pays nothing extra.

### 3.3 Traitor anti-farm (PROPOSED — roguelite §2.3, not locked)

A player who is the traitor in two haunts back-to-back in one night earns traitor lines at the diminishing rate **100% / 50% / 25%** (C6 §5 anti-farm). The diminishing applies to the TRAITOR lines (T-01–T-06), not to the base completion/survival lines. Reason: the traitor role is assigned by Betrayal rules, not chosen — a player should not be punished for being picked twice, but the game should not let one player farm the evil side all night while heroes earn less. Whether the diminishing should apply at all, since the player does not choose to be traitor, is §9 OQ-G09 (roguelite OQ-02).

### 3.4 Flipped dead players (LOCKED in part, PROPOSED in part)

When SOME players are dead, dead players flip to haunt side for the remainder of that haunt (Betrayal rule, C5 §1; C4 owns the flip mechanics). When ALL players are downed, the haunt is lost.

- **LOCKED (numbers file §3.5, O-20):** flipped dead players earn **no further survival XP** for rounds after their death. Dying is content (the flip teaches the haunt side), but it is not the same as surviving — and a dead player on a winning hero side does not bank the win bonus. The TV app's +10 death/flip XP is superseded.
- **PROPOSED (roguelite §2.3):** flipped players keep any XP already earned that haunt (completion/survival for rounds survived, performance lines already landed); they earn haunt-side XP at the traitor rate for haunt-side actions (T-03/T-04 lines, capped the same way) if the haunt file defines haunt-side actions for flipped players. They do NOT earn the win bonus unless their side (now the haunt side) wins.
- **OPEN (roguelite OQ-03):** whether flipped dead players should earn XP at all, or whether death should end their earnings for that haunt — §9 OQ-G10.

---

## §4. "Memories and scares" — hints and taunts only, never stats

The user's rule: cross-run items are mostly **"memories and scares."** This section defines exactly what that means, what persists, and what it can and cannot do — so the phrase is a mechanic, not a slogan (roguelite §4).

### 4.1 Memories — what the CHARACTER remembers (persists, helps the player)

A memory is a short plain line the game records when the player learns something **by doing**. It is shown on the player card (back of card, like Betrayal — the card already shows belief items + level/stats) and in the Lobby before a haunt. It is knowledge, not an item: it cannot be stolen, pawned, thrown, or lost. It does not occupy an equipment slot.

| # | Memory kind | How it is earned | What it does next run | Cap (PROPOSED) |
|---|---|---|---|---|
| M-01 | Weakness memory | Land the haunt's weakness by doing in R1 (P-01) | The weakness is shown as a hint on the card before the haunt ("Fire kills mummy rats in 1 hit"). The hint is a reminder, not a spoiler for a first-time player — it only appears if YOU earned it. | One per haunt per player. Max 40 memories total (DRAFT — 11 genres × ~3 haunts + a few extra; the cap is a UI cap, not a power cap) |
| M-02 | Counter memory | Use a belief item as a counter successfully (e.g. Ganesh clears a labyrinth block, Mezuzah blocks a golem) | The counter is listed on the card as a known counter for that haunt. It does NOT give you the item — you still have to find it in the run. It tells you what to look for. | One per haunt per player |
| M-03 | Room memory | Draft a room and find a weakness counter in it (P-08) | The Lobby shows "last time, the [room type] had a [counter]" as a draft hint. The room is NOT guaranteed to have it again — the draft re-rolls. The hint is a nudge, not a promise. | One per haunt per player |
| M-04 | Boss memory | Perform the R3 finishing move (P-03) or fell the boss | The boss's finishing move is listed on the card ("Wipe the forehead while he is down"). Same rule as M-01: a reminder for you, not a spoiler for others. | One per haunt per player |
| M-05 | Traitor memory | Be the traitor and survive to Debrief without being exposed before R3 (T-06) | The card notes "You have played traitor in [haunt] and stayed hidden." It does NOT tell other players. It is private — only you see your traitor memories. | One per haunt per player. Private by default. |

**Memories are per-player, not per-party.** A player who learned the mummy weakness keeps that memory in any party. A player who has never played the mummy haunt sees no hint. The host-unlocks walk (C6 §6.2) still governs which haunts are playable; a memory does not unlock a haunt.

**Memories never grant items.** A counter memory tells you to look for Ganesh; it does not put Ganesh in your inventory. A weakness memory tells you fire works; it does not give you fire. This is the line that keeps memories from becoming a stockpile.

### 4.2 Scares — what the HOUSE remembers about the player (persists, hurts the player)

A scare is the house's memory of what scared you, killed you, or broke you. It is the roguelite's difficulty memory: the house learns your fears and uses them against you next run. It is also the game's way of making death matter without permadeath — there is no permadeath in this game (DRAFT — roguelite OQ-09; user to confirm, §9 OQ-G11).

| # | Scare kind | How it is earned | What it does next run | Cap (PROPOSED) |
|---|---|---|---|---|
| S-01 | Death scare | Downed / killed by a specific monster in a haunt | That monster's taunts in the next run of that haunt name the death ("I got you last time" — per haunt file, taunt lines are DRAFT). The monster does NOT get stronger from a death scare alone — the scare is a taunt, not a stat buff. The stat change is boss buildup (§5), which is separate. | One per haunt per player. Max 10 death scares (DRAFT — one per genre + spare) |
| S-02 | Down scare | Downed (not killed) in a round | The Director's fake footsteps in the next run of that haunt are more likely to target the room where you were downed (fake-noise targeting, logged, pre-briefed — the fake-footsteps rules from the class file still apply: never luring to a no-go, cooldown so players do not learn to ignore real footsteps). | One per haunt per player |
| S-03 | Panic scare | Panicked (Sanity broken / panic state, per C4) in a haunt | The next run of that haunt starts with one extra ambient scare in R1 (a whisper, a flicker — ambient lanes from the ambient file, genre-independent). DRAFT: one extra ambient event, not a stat change. | One per haunt per player |
| S-04 | Possession scare | Possessed by a demon / trickster in a haunt (H5 possession, or equivalent) | The next run of that haunt, the possession prompt comes earlier (R1 instead of R2, DRAFT) — the demon remembers you were easy to possess. Kid tier: no possession, so no possession scare in Kid tier. | One per haunt per player |
| S-05 | Betrayal scare | Betrayed by a traitor (the traitor's action downed you or cost the haunt) | The next run, the Director's asymmetric prompts are more suspicious toward you (a private prompt that says "someone is lying" — DRAFT, per haunt file). It does NOT name the traitor. It makes you paranoid, which is the point. | One per haunt per player |

**Scares are per-player, not per-party.** The house remembers YOU. A new player in the same party has no scares. The Director applies a scare only to the player who earned it — other players see their own scares, or none.

### 4.3 What memories and scares can and cannot do (the hard line)

**They CAN do (hints and taunts only):**
- Show a hint line on the player's own card / Lobby screen (memories M-01–M-05).
- Change taunt lines to name the player's past death (S-01).
- Retarget fake footsteps toward the room where the player was downed (S-02).
- Add one extra ambient event in R1 (S-03).
- Move a possession prompt earlier, R2 → R1 (S-04).
- Make the Director's asymmetric prompts more suspicious toward the player, without naming the traitor (S-05).

**They can NEVER do (PROPOSED hard line, grounded in the roguelite file's own rules):**
- Grant an item, a weapon, a tool, light, a key, or a token. A memory tells you what to look for; it never puts it in your hand.
- Change Health, damage, move speed, Sanity maximum, hit chance, dodge chance, or crit chance. No stat ever moves because of a memory or a scare. (Move speed is doubly barred: NO move-speed change ever, C-13.)
- Change use counts, durability, or affinity percentages. Uses are integers (3 +1/level, LOCKED — numbers file §5.1); affinity is L1 +10% LOCKED, L2 +20% / L3 +30% LOCKED (numbers file §5.2).
- Unlock a haunt, a belief, a profession, a genre, or a room. Unlocks are bought with EC in the Lobby store (C6).
- Fill an equipment slot or the hidden clothing slot. Slots persist (§7); what fills them is found fresh each run.
- Change the boss's Health (200 / solo 100 LOCKED), boss damage (20 LOCKED), or the stun threshold (50 damage in 5s = 2s LOCKED). The only cross-run stat-adjacent change is boss buildup (§5), and it is capped, visible, and behaviour-first.
- Be visible to other players. Memories and scares are visible to the player only. A traitor memory (M-05) in particular must never be visible to the party, or it would give the traitor away before the haunt starts.

**The one-line test (PROPOSED):** if a cross-run effect would still work when read aloud as a sentence on the back of the player card, it is a memory or a scare. If it needs a number, an item, or a slot to work, it is a stockpile and it is banned.

### 4.4 How they persist (mechanics, PROPOSED)

- **Store:** per-player profile fields `memories: Memory[]` and `scares: Scare[]` (roguelite §3.3 DRAFT schema — `id`, `kind`, `hauntId`, `genre`, `text`, `earnedAt`). The profile lives on the player's phone (cache) with the host's hash-chained SQLite as authority for the party (C6 §7 — final store is a C1 lock, OPEN). Memories and scares are written at Debrief, alongside XP/EC — never mid-haunt, never before the Haunt begins, never for a run ended by ALL-STOP.
- **Text:** each memory/scare is one short plain line, no numbers (e.g. "Fire kills mummy rats in 1 hit"; "Died to the Minotaur charge in R3"). The text is the mechanic — there is no hidden numeric payload behind it. A memory that needs a number to function is not a memory.
- **Earning is by doing only:** every M-01–M-05 and S-01–S-05 is earned by an action inside a completed haunt (landing the weakness, using a counter, drafting well, performing the finishing move, staying hidden as traitor, being downed, panicking, being possessed, being betrayed). Nothing is earned in the Lobby, in the shop, or by idling.
- **Caps:** one memory of each kind per haunt per player; one scare of each kind per haunt per player. Max 40 memories total and max 10 death scares (both DRAFT, roguelite §4.1–§4.2 — the caps are UI caps, not power caps). When the cap is hit, the oldest memory of that kind is replaced, PROPOSED — the newest lesson is the one worth keeping. Whether the cap replaces or blocks is §9 OQ-G12.
- **Clearing (PROPOSED — roguelite §4.2 default):** a scare is cleared when the player WINS the haunt it belongs to. Win the mummy haunt, and the mummy death scare is gone — you beat the thing that killed you, and the house forgets. The memory (M-01–M-05) stays; the scare goes. This is the roguelite's redemption loop: die, remember, come back, win, clear it. Whether a scare clears on one win, only after two wins, or never, is §9 OQ-G13 (roguelite OQ-10). Memories are never cleared by winning — knowledge is not punished.
- **Kid tier presentation:** scares are shown as "the house remembers" in Mom's voice, without gore or personal taunts. The scare MECHANIC is the same; the presentation is packaged down (horror-intensity rule). No possession scare exists in Kid tier (no possession in Kid tier).

### 4.5 What does NOT persist (the stockpile ban — roguelite §4.3, carried over)

Items (weapons, tools, necklaces, liquids, light, keys); in-night currency (resets at Lobby); Reshuffle Door Tokens found in a run (see §9 OQ-G14); equipment-slot contents (the slots persist, what fills them is found fresh); board-ups / barricades / room drafts; traitor assignment (fresh every haunt); boss Health / position / in-run state (rebuilt every run; only buildup §5 persists); pawned-item value / merchant credit (pawn pays in-night currency, which resets); hidden-slot contents (the hidden slot starts empty every run — PROPOSED, roguelite OQ-11; §9 OQ-G15).

---

## §5. Boss buildup across runs — 4 tiers, behaviour only

### 5.1 The idea

The boss remembers you. Every time you fight the same boss, the next fight is different — not because the boss got stronger in a vacuum, but because the boss learned how you beat it last time, and you learned how it hunts. This is the roguelite's long arc: the first Minotaur is a stranger; the fifth Minotaur knows you sidestep at corners, so it charges differently; the fifth time, you know it charges differently, so you bait it differently. The buildup is a conversation across runs, not a stat tax (roguelite §6.1).

### 5.2 Buildup tiers (PROPOSED names and behaviours; baselines LOCKED)

Buildup is per haunt, per player (the boss remembers YOU, not the party). It is stored in `BossMemory.buildupTier` (roguelite §3.3). It moves by OUTCOME, not by time: win the haunt, buildup goes UP (the boss respects you more and hunts you harder); lose the haunt, buildup goes DOWN by one tier (the boss got you, it relaxes) — but never below 0.

**Locked baselines the tiers sit on (numbers file §4.5):** boss Health 200 (solo 100) USER-LOCKED 2026-11-10; boss damage 20 USER-LOCKED 2026-11-10; stun threshold 50 damage in 5s = 2s USER-LOCKED 2026-11-10. Normal monster 100/20, swarm 20/10 — same lock.

| Buildup tier | Name (PROPOSED — user to lock the names) | How it is reached | What changes (PROPOSED) |
|---|---|---|---|
| 0 | **Stranger** | Default. No wins against this boss yet. | Base boss. No buildup changes. |
| 1 | **Recognised** | 1 win against this boss | The boss's taunts name the player (taunt lines per haunt file, DRAFT). The boss checks the player's last hiding spot first (Hunter Memory, M-23 — already in H0-1). No stat change. |
| 2 | **Hunted** | 2 wins in a row against this boss (consecutive — a loss resets the streak, see §5.3) | The boss gains ONE counter to the player's favourite tactic: it checks the player's most-used hiding node type first (Hunter Memory, expanded — DRAFT), and its R2 supporting count goes up by 10 (e.g. 8 → 18 for 4 players, DRAFT — the supporting count is per-haunt, so the +10 is a flat add, not a multiplier, and it is ×10-compliant). No Health / damage change. |
| 3 | **Nemesis** | 3 wins in a row against this boss | The boss gains a second counter AND a visible change: a new variation (a different skin / tint / ambient, same movement and win — variations are visual/story only, per H5 §10-slot template rule). The boss's R3 stun threshold goes UP by 10 (e.g. 50 damage in 5s → 60 damage in 5s, DRAFT — the threshold is per-haunt, so the +10 is a flat add). The boss's taunts are personal (name, belief, item — H5 taunt rule, R3). No Health / damage change. |

**What buildup NEVER does (PROPOSED hard line, grounded in the locked baselines):** it never increases the boss's Health, damage, or move speed. Health 200 / damage 20 are locked (numbers file §4.5); buildup changes BEHAVIOUR (which node it checks first, how many supporters it brings, how much damage it takes to stun), not stats. Reason: a stat tax would make the boss unwinnable for a veteran, which is the opposite of a roguelite — a veteran should face a smarter boss, not a bigger number. It never changes the win condition, the finishing move, or the weakness. The weakness learned in R1 still works in R3 at every tier — it just takes more teamwork to apply (C5 §5.3).

**Why the two numeric changes are ×10-compliant:** the tier-2 supporting-count change is +10 (a flat add, multiple of 10); the tier-3 stun-threshold change is +10 (50 → 60, both multiples of 10). No other buildup number exists. The ×10 rule (base magnitudes multiples of 10; affinity/tier true percentages may produce non-×10 results) is not broken by either change.

### 5.3 Streaks, resets, and the boss's memory (PROPOSED — roguelite §6.3)

- **Win streak:** buildup tier = consecutive wins against that boss. Win once → tier 1. Win twice in a row → tier 2. Win three times in a row → tier 3 (max). A loss against that boss drops the tier by 1 (not to 0 — a loss is a setback, not a wipe). A win after a loss climbs back by 1.
- **Max tier:** 3. There is no tier 4. At tier 3, further wins keep the boss at tier 3 and pay the normal XP/EC (§2/§6) — the boss does not get harder forever, or the game would become unwinnable.
- **Per-haunt, per-player:** winning the Minotaur three times does not make the Mummy harder. Each haunt has its own boss memory. A player who is a Minotaur Nemesis is a Mummy Stranger.
- **Solo vs party:** buildup is earned per player, whether solo or in a party. A solo win counts the same as a party win for the streak (and pays the solo-clear bonus P-06, §2.3). The party's fight tier is the HIGHEST tier among the players (§5.4) — a solo Nemesis fighting alone faces a tier-3 boss; a Nemesis in a party of Strangers faces a tier-3 boss, and the Strangers face it too (announced at Haunt Roll).
- **Boss variations:** a variation is a different skin / tint / ambient for the same monster, same movement, same win, same lose (H5 §10-slot template rule). Buildup tier 3 unlocks a variation for that boss — the variation is VISUAL/STORY ONLY, and it is shown on the Debrief reel so the party sees the boss change. The variation is picked from the haunt file's existing pool (H0-1 lists V1/V2; H5-1 lists V1/V2) — PROPOSED, roguelite §6.3. Whether tier-3 variations should be new prompts or only the haunt file's existing pool is §9 OQ-G16 (roguelite OQ-14). AI horror assets are PARKED — no new assets are generated, bought, or bundled for this.

### 5.4 Party tier rule (PROPOSED — roguelite §6.2)

The boss that spawns in a party uses the **HIGHEST buildup tier among the players in the party** (so a veteran does not get a baby boss because a new player joined, and a new player does not get a max-tier boss alone — the party's highest tier is the fight's tier, and it is announced at Haunt Roll so the party knows). Whether the party tier should be the highest, the average, or the host's is §9 OQ-G17 (roguelite OQ-13).

### 5.5 Boss buildup visibility (PROPOSED — roguelite §6.4)

- The boss's buildup tier is shown at Haunt Roll / reveal, before the haunt starts: "The Minotaur remembers you. Nemesis." (DRAFT wording). The party knows what tier they are facing before R1. A haunt that is impossible solo must be declared before the haunt starts (C5 §1) — the same rule applies to buildup: a tier-3 boss in a solo run must be declared as "solo: hard" (or impossible, if the haunt file says so) before the haunt starts, not after R3 begins.
- The buildup tier is shown on the player card (back of card, with memories/scares §4.4) as a short line per haunt: "Minotaur — Nemesis (3 wins in a row)."
- Kid tier: boss buildup is packaged down — the boss's taunts stay Mom-only, no personal taunts, no "it remembers you" dread. The BEHAVIOUR changes (which node it checks first, supporting count) still apply in Kid tier, because they are gameplay, not horror — but the presentation is Mom's voice, not the boss's. Whether boss buildup should apply at all in Kid tier, or whether Kid tier should always be tier 0, is §9 OQ-G18 (roguelite OQ-15).

### 5.6 Boss buildup worked example (PROPOSED numbers — roguelite §6.5, carried over)

Player A fights the Minotaur (H0-1) five nights in a row, solo, and wins the first three, loses the fourth, wins the fifth.

| Night | Outcome | Buildup tier before | Buildup tier after | What the boss did differently |
|---|---|---|---|---|
| 1 | Win | 0 Stranger | 1 Recognised | Base boss. Player learns the sidestep (P-01, +50 XP). |
| 2 | Win | 1 Recognised | 2 Hunted | Boss checks the player's last hiding spot first (Hunter Memory). Taunts name the player. |
| 3 | Win | 2 Hunted | 3 Nemesis | Boss brings +10 supporters in R2 (DRAFT). Stun threshold 50 → 60 damage in 5s (DRAFT). New variation skin. |
| 4 | Lose | 3 Nemesis | 2 Hunted | Boss stays tier 3 for the fight (the fight tier is set at Haunt Roll). After the loss, tier drops to 2. Death scare S-01 earned (the Minotaur killed the player). |
| 5 | Win | 2 Hunted | 3 Nemesis | Boss is tier 2 for the fight (supporters +10, no stun-threshold change). After the win, tier climbs back to 3. Death scare S-01 cleared (win clears the scare, §4.4). |

---

## §6. Earned currency — name options, costs, and the decision path

### 6.1 The currency (C6 working name EC — real name NOT locked)

C6 §3 calls it `earnedCurrency` / EC (working name — user to lock the real name). This file does NOT lock a name. It presents the 8 options, recommends one, and lays out what would decide it (§6.3).

**Name options (options only — do not lock):**

| # | Proposed name | Why it fits | Risk / note |
|---|---|---|---|
| N-01 | **Scares** | The game is about scares; you earn them by surviving them. "That haunt cost me 500 Scares" reads as the game's own currency. | **Ruled out by collision:** "Scares" is also the name of the §4.2 house-memory mechanic (S-01–S-05). Using it for the currency too would collide — the currency would be confused with the scare records. Do not pick N-01 without renaming one of the two. |
| N-02 | **Nightmares** | You earn them by surviving nights. "Nightmares" is instantly relatable, horror-flavoured, and not used anywhere else in the design. | None in the design; the word is common in horror games, so it is not distinctive. |
| N-03 | **Ectoplasm** | Ghost-hunting currency — ectoplasm is what ghosts leave behind, and the Ghost Hunters collect it. Fits the Ghost Hunter persona (MOM INC Suicide Squad). | "Ectoplasm" is a Ghostbusters-adjacent word; it may read as a reference rather than the game's own word. It is also long for a shop price ("1,500 Ectoplasm"). |
| N-04 | **Soul Coins** | Coins you earn by risking your soul in the house. "Soul" is a horror word everyone knows; "Coins" is a shop word everyone knows. | "Soul Coins" is used in several other games; not distinctive, but instantly understood. |
| N-05 | **Hauntings** | You earn Hauntings by completing haunts. The word is the game's own subject matter. | Awkward as a count noun ("500 Hauntings") and close to "haunt" the verb, which the design uses constantly — "haunt" would be doing three jobs. |
| N-06 | **MOM Bucks** | MOM INC is the in-fiction company (Mom gives the tutorial, runs the vending machine, becomes Waller). A company scrip named after Mom is satire that fits: the company pays you in its own money. | Ties the currency to MOM INC, which is the user's company — the satire is affectionate, but the user should confirm the company name belongs on the currency. |
| N-07 | **Courage** | You earn Courage by surviving. It is the most learning-curve-friendly option: everyone knows what courage is, and "spend Courage to unlock a belief" reads as a joke about bravery being a currency. | "Courage" as a spendable currency is odd — you spend the thing you need to play. The joke may confuse new players ("if I spend my Courage, am I less brave?"). |
| N-08 | **Keep EC** | The working name `EC` / `earnedCurrency` is already in C6 §7 (`earnedCurrency`, `ecCost`, `ecBefore`, `ecAfter`). Keeping it avoids renaming every field in C6. | "EC" means nothing to a player. It is a code name, not a game name. The user would need to accept a code name as the player-facing name. |

**Recommendation (not a lock): N-02 Nightmares** is the cleanest — horror-flavoured, unused elsewhere in the design, short, instantly understood, and it does not collide with any mechanic name. N-06 MOM Bucks is the most characterful, but it needs the user's confirm that the company name belongs on the currency. N-01 Scares is ruled out by the collision with §4.2 unless the scare mechanic is renamed — do not pick N-01 without renaming one of the two. The numbers file (§3.1, O-22) records the same recommendation and does not lock it; this lane owns the call and also does not lock it here.

### 6.2 Unlock costs and EC earning (carried over unchanged — C6 cost table, tiers LOCKED)

| Tier | Meaning | EC cost | Level gate | Nights to afford |
|---|---|---|---|---|
| Tier 0 | Starter / free | 0 | Level 1 (none) | 0 — owned from the start |
| Tier 1 | Early / cheap | **500** | Level 1 (none) | ~1 night |
| Tier 2 | Mid | **1,500** | Level 5 | ~3–4 nights |
| Tier 3 | Late / expensive | **3,000** | Level 10 | ~8–10 nights |

Tier costs 500/1,500/3,000 and gates Level 1/5/10 are **USER-LOCKED 2026-11-10** (numbers file §3.4). Tier counts (C6 §2–§4, DRAFT): Beliefs — Starter 5, Tier 1: 7, Tier 2: 5, Tier 3: 3 (20 total). Professions — Starter 20, Tier 1: 34, Tier 2: 34, Tier 3: 12 (100 total). Genres — Starter 3, Tier 1: 2, Tier 2: 3, Tier 3: 3 (11 total). Pantheons — Starter 2, Tier 1: 4, Tier 2: 3, Tier 3: 2 (11 total). Total unlockables: 154 rows (C6 §6).

EC earning (C6 cost table §5, DRAFT values — the earning lines are not in the lock list; the tiers are): complete a haunt 100, survive all 3 rounds 50, win 50, first time in a new genre 100, full night (3 haunts) 100. Per night: **700 EC** if the player wins every haunt (3 × 200 + 100); **~400 EC** if the player completes but does not win every haunt. See §2.5 for the pacing and the gate-crossing finding.

EC spending rules (C6 §3.3, carried over): spend EC ONLY in the unlock store (Lobby → Unlocks tab, phone, vertical). One purchase = one unlockable, permanent, account-bound (per-player profile). No consumable EC purchases. No EC refunds in this spec (proposal — user to lock refund policy; default: no refunds, purchase is final, confirm dialog required). Buying an unlock never removes content already owned. The store must show, before purchase: what the unlock contains, its EC cost, its level gate (if any), current EC, and current level. After purchase: the unlock is immediately usable in the next Lobby character select, and the transaction is logged. The TV app may BROWSE unlocks read-only (proposal — C6 §9 open lock 11); it must NOT sell them. The in-night shop (C4, TV merchant) must NOT sell unlocks. Never spend EC in the in-night shop. Never spend in-night currency in the unlock store. EC and XP are separate economies — never mix them, never convert one into the other (numbers file §3.1).

### 6.3 The currency-name decision path (PROPOSED — what would decide it)

The name is player-facing in the Lobby store, on every price, and in C6 §7 (`earnedCurrency`, `ecCost`). Picking it renames the field's display name, not the code — the code fields can stay `earnedCurrency`/`ecCost` whatever the player-facing name is. That separation is what makes the decision cheap to reverse and cheap to delay: the name can be locked after the economy is locked, because no number depends on it.

**The decision path, in order:**

1. **Collision check (eliminates N-01).** Does the name collide with any mechanic, currency, or system already named in the design? N-01 Scares collides with the §4.2 scare mechanic. N-05 Hauntings collides with "haunt" the verb/noun used constantly. A name that fails this check is out unless the collided mechanic is renamed first — and renaming the scare mechanic to save a currency name is backwards.
2. **Say-it-in-a-sentence test (ranks the survivors).** Say the name in the three sentences a player will actually hear: "You earned 500 ___", "That belief costs 1,500 ___", "You have 700 ___." N-02 Nightmares and N-04 Soul Coins pass cleanly. N-03 Ectoplasm is long on a price tag. N-07 Courage fails the third sentence in spirit ("You have 700 Courage" reads as a stat, not a wallet — and Courage-as-spendable confuses "spend the thing you need to play").
3. **Company-name confirm (gates N-06).** N-06 MOM Bucks is the most characterful option, but it puts the user's company name on the currency. It needs an explicit user confirm that MOM INC belongs on the money — the satire is affectionate, but it is the user's company, and the call is theirs, not this file's.
4. **Code-name acceptance (gates N-08).** N-08 Keep EC costs nothing in code, but it asks the player to accept a code name as the player-facing name. The user would need to accept "EC" as what players see — if they want a game word, N-08 is out.
5. **User pick.** After steps 1–4, the remaining names are N-02, N-03, N-04, and (if confirmed) N-06. The recommendation is N-02 Nightmares. The user picks one, or names another — the pick is a single-word lock with no numeric consequences, so it can be made at any time before the Lobby store is built.

**What would change the recommendation:** if the user confirms MOM INC belongs on the currency, N-06 becomes the recommendation (it is the only option with in-fiction character). If the user wants the currency to read as a stat rather than a wallet, N-07 moves up — but that reading contradicts the "spend it in a store" use, so it would need the store copy rewritten to match. Nothing else in this file depends on the name.

---

## §7. Persistent characters and stats — the consolidated ledger

### 7.1 What carries over (per-player profile, persistent across nights)

| Carries over | What it is | Where it lives |
|---|---|---|
| XP + Level | Cumulative XP, never spent; Level derived from the level curve (C6 §5, Levels 1–20 DRAFT) | `PlayerProfile.xp`, `.level` (C6 §7) |
| Earned currency (EC — name DRAFT, §6) | Spendable only in the unlock store; never bought with real money | `PlayerProfile.earnedCurrency` (C6 §7) |
| Owned unlocks | Beliefs, professions, genres, pantheons, supporting groups, rooms, item sets (C6 §1; 154 rows total in the cost table) | `PlayerProfile.owned` (C6 §7) |
| Belief levels (affinity levels) | L1 / L2 / L3 per belief, with the level ORDER locked per belief (religion file) and the affinity boost L1 +10% LOCKED, L2 +20% / L3 +30% LOCKED (numbers file §5.2). A level gates the affinity boost for THAT belief. | Per-belief level on the profile (DRAFT schema — §7.3) |
| Profession tiers | A profession's permanent passive has 3 tiers that improve as layers level up (class file). The profession's tier on the profile is the tier the player has reached for THAT profession. | Per-profession tier on the profile (DRAFT schema — §7.3) |
| Equipment slots | Start 2, +1 per haunt completion + level-up, cap 5 (DRAFT — C5 §3 / haunt-levels §1, proposal user to lock). Karen passive: +1 on top (starts 3, caps 5 — DRAFT, user to lock). | Profile slot count (DRAFT schema — §7.3) |
| Memories & scares | §4 — what the character remembers, what the house remembers | §4 schema |
| Boss buildup | §5 — the boss's memory of the player, per haunt | §5 schema |
| Real-case tie reveals | C6 §1.6 — the 5 surviving Level-2 ties (COM-21/23/24/25/27), revealed by completing a full haunt R1+R2+R3 in ANY genre. Per-player, persistent, costs no EC/XP. | `PlayerProfile.unlockedTies: string[]` (C6 §7) |
| Player-card visual tier | The card's shirt-complexity tiers L1 simple / L2 detailed / L3 ornate map directly onto belief levels L1/L2/L3 (religion file). The card shows what the player has earned — it is not a second progression system. | Player card (C7) |

**How belief levels and profession tiers are earned (PROPOSED — roguelite §3.4):** Belief L1 at player Level 1 (no gate — every belief owned starts at L1 once the player has played one haunt as it, DRAFT); Belief L2 at player Level 5 (DRAFT); Belief L3 at player Level 10 (DRAFT). Profession T1 at first haunt played as that profession (DRAFT); T2 at player Level 5 (DRAFT); T3 at player Level 10 (DRAFT). The thresholds match the C6 unlock tier gates deliberately — one level curve, two uses. **What a level/tier does:** the affinity boost for that belief (L1 +10% LOCKED, L2 +20% / L3 +30% LOCKED — duration and damage, never use counts; uses are integers: L0 3, L1 4, L2 5, L3 6, USER-LOCKED 2026-11-10, numbers file §5.1) and the profession passive's next tier (user to lock the passives). A level NEVER grants an extra equipment slot by itself, extra Health, extra Sanity, or a stat above the starter cap (C6 §4 not-pay-to-win checklist). Equipment slots come from haunt completion + level-up, NOT from belief/profession levels. **Level-up moment:** levels are awarded at Debrief / Lobby return (C5 §1 state 13). The player sees the level-up on the Lobby screen, not mid-haunt. A mid-haunt level-up would change the affinity boost mid-fight; that is not proposed here (roguelite OQ-08 — §9 OQ-G19).

**L3 and combos (LOCKED context, not a roguelite rule):** reaching L3 unlocks the class's weapon-combo recipes (crafting spec, via numbers file §3.3). Combo multipliers are LOCKED, Reading A: same-sect religious 200%, other-sect 170%, myth/crime 150% (task brief, 2026-11-10). This file does not re-decide combos; it records that L3 is the gate where the combo system opens, so the L10 pacing in §2.2 is also the pacing to the combo recipes.

### 7.2 What resets every run

| Resets | Why |
|---|---|
| All items found in the run (weapons, tools, necklaces, liquids, light, keys, tokens) | Items are found per run (spawn pacing C5 §5.6). A stockpile would break the pacing and the "basics first" rule. |
| In-night currency | C6 §0: persists ONLY within that party night, resets at Lobby. Never converts to EC, never converts from EC. |
| Room drafts + room types | The house re-drafts every run (C5 §1 state 13). Draft KNOWLEDGE is a memory (§4.1 M-03), not a room — you remember the thread path, you do not keep the room. |
| Haunt Roll result (Genre / Archetype / Game) | Re-rolled every run from the new inventory snapshot (math V2). |
| Boss in-run state (Health, position, stun) | Rebuilt every run; only the buildup (§5) persists. |
| Board-ups, barricade Health, ceiling holes | Per-run, per-room. Gone at Debrief. |
| Reshuffle tokens spent | Spent in the run; a new run starts with whatever tokens the run's spawn gives, not a saved pile. Whether a player can carry one token across runs is §9 OQ-G14. |
| Downed / panicked / sanity state | Every run starts at full Health / Sanity (Health 100 / Sanity 100 USER-LOCKED 2026-11-10, numbers file §4.1). |
| Traitor / hidden-traitor assignment | Chosen fresh every haunt by Betrayal rules (omen + room), not by math, not carried over. A player who was traitor last night is not more or less likely to be traitor tonight (DRAFT — roguelite §3.2; whether the game weights it is §9 OQ-G20). |

### 7.3 Profile schema — additions to C6 §7 (PROPOSED — roguelite §3.3)

C6 §7 defines `PlayerProfile` with `playerId`, `xp`, `level`, `earnedCurrency`, `owned`, `transactions`. This layer adds the following fields (DRAFT — C1 owns the store, C6 owns the unlock fields, this file proposes the roguelite fields; the final store is a C1 lock, OPEN):

```ts
// Additions proposed by the roguelite layer (DRAFT — not in C6 §7 yet)
PlayerProfile += {
  beliefLevels: Record<string, 0 | 1 | 2 | 3>,   // belief ID (BEL-01..BEL-20) -> affinity level reached
  professionTiers: Record<string, 0 | 1 | 2 | 3>, // profession ID (PROF-001..PROF-100) -> passive tier reached
  equipmentSlots: number,                          // start 2, +1 per haunt completion + level-up, cap 5 (DRAFT)
  memories: Memory[],                              // §4.1 — what the character remembers
  scares: Scare[],                                  // §4.2 — what the house remembers about the player
  bossBuildup: Record<string, BossMemory>,          // §5 — haunt ID -> boss memory
  unlockedTies: string[],                           // C6 §1.6 — already in C6 §7, repeated here so the profile is complete in one place
}
Memory = {
  id: string, kind: "weakness" | "counter" | "room" | "boss" | "traitor",
  hauntId: string, genre: number, text: string,    // text is a short plain line, e.g. "Fire kills mummy rats in 1 hit"
  earnedAt: string,                                 // timestamp / night ID
}
Scare = {
  id: string, kind: "death" | "down" | "panic" | "possession" | "betrayal",
  hauntId: string, genre: number, text: string,    // e.g. "Died to the Minotaur charge in R3"
  earnedAt: string,
}
BossMemory = {
  hauntId: string, falls: number,                   // times the player has felled this boss
  defeats: number,                                  // times this boss has downed the player
  lastOutcome: "win" | "lose",
  buildupTier: 0 | 1 | 2 | 3,                       // §5 — 0 base, 3 max
}
```

**Memories & scares on the player card (PROPOSED — roguelite §4.4):** the back of the player card (which already shows belief items + level/stats, per the card spec) gains two short lists: **Memories** (M-01–M-05, what you know) and **Scares** (S-01–S-05, what the house knows about you). Each is one line per haunt, plain language, no numbers. The front of the card is unchanged. Memories are visible to the player only. Scares are visible to the player only. Neither list is shown to other players.

### 7.4 Room shuffling — the run-to-run shuffle (carried over, roguelite §7)

The physical house is fixed (real rooms / doors / anchors from the host scan); the draft layer changes each run. Draft (Prep, free, pick 1 of 3 room types per closed door), Reshuffle (Reshuffle Door Token, 1 use + 1 Step DRAFT + noise ~5m DRAFT, not in R3, one re-roll per door per run — PROPOSED), Re-draft (next run, whole house re-drafts from Scan/Prep). A reshuffled room uses the CURRENT round's spawn mix, not the Prep mix (C5 §5.6). The TV room is re-assigned every run at Scan (one of the 3 rooms, or the Starting Hall). The Haunt Roll re-rolls every run from the new inventory snapshot (math V2). The only thing that carries over about rooms is a room MEMORY (§4.1 M-03): a hint, not a promise. This file does not re-price draft resources (Steps / Keys / Sigils — OPEN, numbers file O-28) and does not set the draft pool or weights (user to lock).

---

## §8. Conflicts found while fleshing (recorded here, decided in §9)

1. **The "traitor XP cap 200/haunt" misattribution.** The task brief's own phrasing ("traitor XP (cap T-04 50/haunt, performance cap 200/haunt)") is correct, but the inherited summary the numbers file corrected (C-0.2) had attributed the 200 cap to traitor XP. This file uses the corrected reading: 200 is the performance cap (P-lines), 50 is the T-04 cap. No conflict remains once the correction is applied — recorded so the misattribution does not recur.
2. **C6 §5 ("the level gate should not be the binding constraint; the EC cost should be") vs the locked Tier 3 numbers.** At the win rate, Tier 3 EC is ready in ~4.3 nights but Level 10 takes ~7 ordinary nights — the level gate binds (§2.5). The locked numbers do the opposite of the stated C6 principle at Tier 3. Carried to §9 OQ-G06.
3. **L11 curve step (+100) vs the rest of the curve (+1,100–+1,700).** Quoted verbatim; the fix is not a single number (correcting L11 to 6,500 makes L12 6,600 the +100 step). Carried to §9 OQ-G01.
4. **Performance cap scope: P-lines only, or P-lines + T-lines?** The cap text names P-01–P-10 only; traitor lines are listed separately in the roguelite file. A traitor rarely double-dips in practice, but the scope is undecided. Carried to §9 OQ-G08.
5. **One-shot mode vs boss buildup dodge.** One-shot faces the base boss and earns nothing — a progressive Nemesis can dodge a tier-3 fight by playing one-shot, at the cost of the night's XP/EC. The roguelite file defaults to free switching. Carried to §9 OQ-G02.

---

## §9. OPEN QUESTIONS

| # | Question | Why it matters | Default in this file (PROPOSED unless noted) |
|---|---|---|---|
| OQ-G01 | C6 level curve: is L11 5,500 a typo (probably 6,500), and if so, what are L12+ — since correcting L11 alone makes L12 6,600 the +100 step? | The curve is the XP pacing backbone (§2). A fix to one step moves every step above it. L5/L10 pacing is unaffected. | Quoted verbatim; no fix proposed. File fix, not a user lock (numbers file O-32). |
| OQ-G02 | Can a progressive character ever be "retired" into one-shot (play a night that earns nothing, on purpose), or is mode-switching always free and unlimited? (roguelite OQ-01) | If switching is free, a player could dodge a boss buildup tier by playing one-shot — but one-shot earns nothing, so the dodge costs the night's XP/EC. | Free and unlimited (PROPOSED). |
| OQ-G03 | Do memories/scares apply in one-shot mode at all (e.g. as a within-night hint, "you died to this last haunt in this same night"), or are they progressive-only? (roguelite OQ-20) | One-shot is defined as "nothing persists." A within-night memory is not persistence across nights, but it is a memory — the line needs the user's call. | Progressive-only; one-shot has no memories/scares (PROPOSED). |
| OQ-G04 | Performance XP cap: is 200 XP per haunt per player (on top of C6 lines) the right cap, or should it be higher/lower? (roguelite OQ-18) | The cap is the number that decides whether a perfect night (~1,375 XP) feels rewarding or runaway vs an ordinary winning night (~775 XP). It is the single most tunable number in §2. | 200 XP per haunt (LOCKED 2026-11-10 — the value is locked; the question is whether the user wants to re-open it). |
| OQ-G05 | Is a nightly XP cap needed on top of the repeat-haunt diminishing (100% / 50% / 25%)? (roguelite OQ-04) | The diminishing already slows farming. A nightly cap would stop a player who plays 5 haunts in one night from out-levelling a player who plays 3. | No separate nightly cap (PROPOSED). |
| OQ-G06 | Tier 3 gate conflict: C6 §5 says the EC cost should be the binding constraint, but the locked numbers make Level 10 the binding gate for Tier 3 (~4.3 nights EC vs ~7 nights L10 at win rate). Raise Tier 3 EC, lower the L10 XP threshold, or accept that the level gate binds at the top tier? | Decides whether Tier 3 is an EC grind or a level grind. The two gates cross between Tier 2 and Tier 3 (§2.5). | No pick made here — user call. |
| OQ-G07 | Belief levels: global (one player level gates all belief levels) or per-religion (a separate XP pool per belief)? (roguelite OQ-07; numbers file O-11) | A separate pool per belief means 20 XP bars; a global pool means one level gates everything. Separate pools double the haunts-to-level for the second ladder. | Global — one player level gates all belief levels; one XP pool for belief levels + profession tiers (PROPOSED). |
| OQ-G08 | Does the 200 XP/haunt performance cap cover traitor lines (T-01–T-07) too, or only performance lines (P-01–P-10)? | The cap text names P-lines only. A traitor who also earns P-lines could otherwise stack both bands past 200. | T-lines outside the 200 cap (PROPOSED reading — the cap text names P-01–P-10 only). |
| OQ-G09 | Should the traitor XP diminishing rule (100% / 50% / 25% for back-to-back traitor haunts) apply at all, since the player does not choose to be traitor? (roguelite OQ-02) | The traitor role is assigned by Betrayal rules, not chosen. Punishing a player for being picked twice feels unfair; not diminishing it lets one player farm the evil side. | Diminishing applies to traitor lines only (PROPOSED). |
| OQ-G10 | Should flipped dead players earn XP for haunt-side actions, or should death end their earnings for that haunt? (roguelite OQ-03) | Death should matter, but a flipped player is still playing. Earning nothing after death makes the flip feel like a punishment; earning full XP makes death feel free. | Flipped players keep earned XP and earn traitor-rate XP for haunt-side actions; no further survival XP after death (LOCKED part, numbers file O-20) (PROPOSED for the haunt-side part). |
| OQ-G11 | Is there permadeath — does a character ever die permanently, losing XP, EC, slots, or memories? (roguelite OQ-09) | The roguelite genre often has permadeath. This file assumes NO permadeath (scares + boss buildup are the death consequence instead). | No permadeath (PROPOSED). |
| OQ-G12 | Memory cap: when the 40-memory cap is hit, is the oldest memory replaced, or is the new memory blocked? | The cap is a UI cap, not a power cap — but the replacement rule decides whether old lessons survive. | Oldest replaced (PROPOSED). |
| OQ-G13 | Does a scare clear when the player WINS the haunt it belongs to, or only after two wins, or never? (roguelite OQ-10) | Clearing on a win is the redemption loop (die, remember, come back, win, clear it). Never clearing makes scares accumulate forever. Two wins makes the redemption harder. | Clears on one win (PROPOSED). |
| OQ-G14 | Are Reshuffle Door Tokens found per run only, or can a player carry one token across runs? (roguelite OQ-05) | Carrying a token across runs is a stockpile (banned in §4.5). But a token is a single re-roll, not an arsenal — the user may want one to carry. | Found per run only; no carry-over (PROPOSED). |
| OQ-G15 | Does the hidden slot (clothes as hidden storage, multi-use formula) start empty every run, or with one remembered item? (roguelite OQ-11) | Starting it with a remembered item is a stockpile (banned in §4.5) — but it is one item, hidden, not an arsenal. | Starts empty every run (PROPOSED). |
| OQ-G16 | Tier-3 boss variations: new Tripo prompts, or only the haunt file's existing variation pool (e.g. H0-1 V1/V2, H5-1 V1/V2)? (roguelite OQ-14) | New prompts mean new assets to author; the existing pool means the variation is already written. The variation is visual/story only either way. AI horror assets are PARKED. | Existing pool only (PROPOSED). |
| OQ-G17 | Boss buildup in a party: is the fight tier the HIGHEST tier among the players, the AVERAGE, or the HOST's? (roguelite OQ-13) | Highest means a veteran drags the party into a hard fight; average means a veteran's buildup is diluted; host's means the host's history decides for everyone. | Highest tier among the players (PROPOSED). |
| OQ-G18 | Does boss buildup apply in Kid tier, or is Kid tier always tier 0 (base boss)? (roguelite OQ-15) | Kid tier is packaged down (Mom only, no personal taunts). The behaviour changes are gameplay, not horror — but the user may want Kid tier to be always base. | Buildup applies, presentation packaged down (PROPOSED). |
| OQ-G19 | Should a level-up ever apply mid-haunt, or only at Debrief / Lobby? (roguelite OQ-08) | A mid-haunt level-up would change the affinity boost mid-fight (duration/damage), which is a balance change in the middle of a haunt. | Debrief / Lobby only (PROPOSED). |
| OQ-G20 | Is traitor assignment purely fresh every haunt, or does the game weight it (e.g. a player who has never been traitor is more likely to be picked)? (roguelite OQ-06) | A weighting would make sure everyone gets a turn as traitor; a pure random pick could leave a player never picked. The weighting would need to be visible, or it would feel rigged. | Purely fresh, no weighting (PROPOSED). |
| OQ-G21 | Should any performance line ever pay EC (e.g. a solo clear paying EC), or is EC only ever paid on the C6 lines (complete / survive-all / win / first-time / full night)? (roguelite OQ-12) | EC buys unlocks and should be steady (400–700/night). Paying EC for performance makes EC spiky and makes unlocks arrive faster for skilled players. | XP only for performance lines; EC only on C6 lines (PROPOSED). |
| OQ-G22 | **Currency name:** which of N-01–N-08 (or a new name) is the earned currency's real name? (roguelite OQ-16; numbers file O-22) | The name is player-facing in the Lobby store, on every price, and in C6 §7. Picking it renames the display name, not the code. | No pick made here — options only. Recommendation (not a lock): N-02 Nightmares. Decision path in §6.3. |
| OQ-G23 | Equipment slots: start 2, +1 per haunt completion + level-up, cap 5 — is the cap 5, and does Karen start 3 / cap 5? (roguelite OQ-19) | The slot count is the roguelite's permanent power growth. A higher cap means more loadout freedom; a lower cap means harder choices. Karen's +1 is the only profession that touches slots. | Start 2, cap 5, Karen +1 (PROPOSED, carried from C5). |
| OQ-G24 | Mystery box: cost 40, pool excludes L3 belief weapons and Block Glock, flat 40 with no 3× rule — all PROPOSED, not locked. Lock as proposed, or change the cost / pool / multiplier? | The box is the TV room's third anchor (left, L-formation). Its cost is paid in in-night coins in both modes, so it touches the §1.3 loadout pacing (40 = 0.5 co-op rounds). | 40 flat, pool as stated (PROPOSED). |

---

## §10. What this file does NOT do

- Does not re-price any C6 unlock cost, XP award, EC award, or level-curve number. Those live in `c6-cost-table.md` and `c6-unlock-spec.md`; this file repeats them for readability and extends them with pacing arithmetic (§2) and the decision path (§6.3).
- Does not lock the earned currency's real name (§6.1 — options only, N-02 recommended, not locked), any PROPOSED number, or any OPEN question in §9.
- Does not change the loop (C5), the haunt files (H0–H10), the shop (C4), the Director (C3), or the player card (C7). It proposes additions to the player profile (§7.3) and the card back (§4.4/§7.3) for C1/C7 to build.
- Does not set starting stats beyond the locked Health/Sanity 100 (numbers file §4.1) — stats, build rule, and level-up stay as cited, not re-decided here.
- Does not invent a cloud account system. Profiles are local-first (host SQLite authority for the party, phone copy as cache — C6 §7; final store is a C1 lock).
- Does not generate, buy, or bundle any AI horror assets (PARKED). Does not write any prayer texts (208 prayers are [USER TO RECORD] via KIRIKO). Does not invent physical items, cards, kits, or purchases — everything is software / digital AR.

---

## §11. Sources & cross-references

| This file's section | Source |
|---|---|
| §1 modes | `roguelite-layer-20261110.md` §1; `numbers-economy-fleshed-20261110.md` §2 (shop prices), §3.1 (three currencies) |
| §2 XP pacing | `numbers-economy-fleshed-20261110.md` §3.2–§3.5 (locked C6 scale, gates L5/L10, caps); `roguelite-layer-20261110.md` §2.1–§2.2 |
| §3 traitor XP | `roguelite-layer-20261110.md` §2.3; `numbers-economy-fleshed-20261110.md` §3.5 (T-04 cap 50 LOCKED, performance cap 200 LOCKED, death/flip O-20 LOCKED), §0 C-0.2 |
| §4 memories & scares | `roguelite-layer-20261110.md` §4.1–§4.4, §3.3 schema |
| §5 boss buildup | `roguelite-layer-20261110.md` §6.1–§6.5; `numbers-economy-fleshed-20261110.md` §4.5 (boss baseline LOCKED) |
| §6 currency name | `roguelite-layer-20261110.md` §5.1–§5.4; `numbers-economy-fleshed-20261110.md` §3.1, §3.4, §6 O-22 |
| §7 persistence ledger | `roguelite-layer-20261110.md` §3.1–§3.4; `numbers-economy-fleshed-20261110.md` §5.1–§5.2 (uses, affinity) |
| §9 open questions | `roguelite-layer-20261110.md` §8 OQ-01–OQ-20; `numbers-economy-fleshed-20261110.md` §6 O-11, O-22, O-32 |

## File history

- 2026-11-10: written as gap lane L01 (roguelite layer fleshed, B2-03) in the gap-filling wave. Sources read in full: `roguelite-layer-20261110.md`, `numbers-economy-fleshed-20261110.md`. No masters edited. No PDF regenerated. All work DRAFT unless marked LOCKED with its source.
