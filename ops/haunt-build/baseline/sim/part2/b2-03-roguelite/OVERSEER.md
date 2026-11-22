# B2-03 overseer — Roguelite Layer

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-03-roguelite`
Requests: coder `part2-wb-b203-coder-r1`, overseer `part2-wb-b203-overseer-r1`. Wave B. Dependency B2-01 is the XP scale, already resolved by §R. This lane does not wait on that scale.
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-03 (lines 172–202) and register items 6, 31, and 33.
Read: that section, and `hidden_files/gap-lane-01-roguelite-fleshed-20261110.md`. The decisions PDF was not opened.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.

CODE NOT REVIEWED

No live PASS. No sim PASS. A later person marks each check PASS or FAIL.

The folder had no `index.js`, `test.js`, or `STATUS.json` when this sheet was written. Coder files stay outside this round even if they appear later. This round does not pass them and does not fail them.

## 1. Acceptance checks

Score only the three deliverable files in this folder. The module is data and functions. A prose write-up in place of exports is a FAIL.

| ID | PASS | FAIL |
|---|---|---|
| A1 | One-shot mode persists nothing. After a one-shot night, XP, EC, unlocks, memories, scares, and boss buildup are unchanged. `oneShotPersistsNothing` is `true`. | A one-shot night writes any of those, or the flag is missing or `false`. |
| A2 | Roguelite persists XP and owned unlocks. It does not persist a coin stockpile. `roguelitePersistsXp` is `true`, `roguelitePersistsUnlocks` is `true`, and `coinStockpilePersists` is `false`. | XP or owned unlocks reset at Lobby, or in-night coins or found items remain after Lobby. |
| A3 | `performanceCapPerHaunt` is `200`. It caps performance lines P-01–P-10 only. | The cap is missing, or it is any number other than `200`. |
| A4 | `traitorCapT04PerHaunt` is `50`. T-04 pays `10` per qualifying R2/R3 action, and five actions fill the cap. The value `200` is not a traitor cap. | `200` is stored as the traitor cap, T-04 is missing, or a sixth action still pays. |
| A5 | `heroMaxPerHaunt` is `525` and `traitorMaxPerHaunt` is `475`. The gap is `50`. | Either ceiling is `200`, `425`, `625`, or any other number. |
| A6 | EC unlocks are `500` at level `1`, `1500` at level `5`, and `3000` at level `10`. | A tier cost is missing, swapped, or replaced. |
| A7 | `currencyName` is `null`. | The field is `"Nightmares"`, `"EC"`, `"Scares"`, or any other string. |
| A8 | Memories and scares do not change stats. `memoriesChangeStats` is `false` and `scaresChangeStats` is `false`. | Either flag is `true`, or a memory or scare changes Health, damage, move speed, Sanity, uses, or affinity. |
| A9 | `draculaStarterException` is `null`. | The field is `"A"`, `"B"`, `true`, `false`, or a haunt id. |
| A10 | The six questions in §6 stay OPEN. Each `selected` is `null`. | An option is stored, or a recommendation is stamped LOCKED. |
| A11 | Shop prices, affinity percentages, and the CEO mechanic are not open questions. This folder has no CEO field. | Any of the three is listed as OPEN, or a CEO skim, denomination, or interest is exported. |
| A12 | Writes stay in this folder. | `phone/`, `host/`, a master, or another lane is edited. A live PASS is claimed. |

`test.js` asserts A1 through A11. A missing assertion is a FAIL of that check.

CODE NOT REVIEWED

## 2. Modes

The mode is a Lobby choice made before Scan. Both modes play the same haunt. What differs is what persists.

One-shot (Jackbox) records nothing across nights. No XP. No EC. No memories. No scares. No boss buildup. No unlocks earned. The Debrief may play once and is then gone. A one-shot night does not add to a progressive profile and does not subtract from it.

In-night coins exist during the night in both modes and reset at Lobby. That reset is not persistence. Mystery-box cost `40` is PROPOSED. Do not lock it.

Roguelite keeps XP and owned unlocks on the per-player profile. Found items do not carry. In-night coins do not carry. `coinStockpilePersists` stays `false`. An unnamed EC wallet may exist only as the spendable that buys unlocks. It is not a pile of shop coins, and it has no player-facing name.

## 3. XP ceilings

The C6/roguelite scale is the scale. Sim per-stop XP is not a live scale. Gates are player Level `5` and Level `10`. The old gates `100` / `400` / `1,000` are not live. XP is awarded at Debrief. No XP before the Haunt begins. No XP for a run ended by ALL-STOP. Scream XP is `0`.

Base lines are the C6 draft amounts on that locked scale (gap-lane-01 §2.1). Do not mark the line amounts LOCKED.

| Source | XP | Status |
|---|---|---|
| Complete a haunt (reach Debrief) | 100 | DRAFT |
| Survive a round | 25 per round | DRAFT |
| Win, hero or traitor | 50, same band | DRAFT |
| Complete a ritual / proof | 50 | DRAFT |
| Teamwork action | 25, cap 50 per haunt | DRAFT |
| First time in a new genre | 100, once per player per genre | DRAFT |
| Full night (3 haunts) | 100 | DRAFT |

Performance cap `200` is LOCKED and applies to P-01–P-10. P-line amounts in gap-lane-01 §2.3 stay PROPOSED. Their uncapped sum is not the cap. Performance lines pay XP only, not EC.

T-04 is the only per-haunt traitor cap: `10` per action, cap `50`, at most five qualifying R2/R3 secret actions that change the round. There is no traitor cap of `200`. T-line amounts other than that cap stay PROPOSED. Whether the `200` performance cap also covers T-lines is not decided. Do not pick it. Do not store `200` as a traitor cap while leaving it open.

Ceilings, as the update states them:

- Hero max `525` = complete `100` + survive `75` + win `50` + ritual `50` + teamwork `50` + performance cap `200`.
- Traitor max `475` = complete `100` + survive `75` + win `50` + T-03 `50` + T-04 `50` + T-05 `50` + ritual `50` + teamwork `50`.
- `525 - 475` is `50`. A perfect traitor earns `50` XP less than a perfect hero. The win band stays `50` for both.

`425` (ordinary `225` plus the performance cap) is a pacing row, not `heroMaxPerHaunt`. The first-time genre `100` sits outside both ceilings. Storing `625` as the hero max is a FAIL. Gap-lane-01's partial examples `325` and `305` are not the ceilings.

Level curve amounts through L10 stay as quoted: L5 `1400`, L10 `5400`. L11 `5500` is the quoted figure. Do not correct it.

Ordinary pacing on the locked scale stays the approximate: Level 5 ≈ 6 haunts / 2 nights, Level 10 ≈ 24 haunts / 7 nights, at `225` XP per ordinary winning haunt. Do not replace the approximates.

## 4. Memories and scares

Five memory kinds: M-01 weakness, M-02 counter, M-03 room, M-04 boss, M-05 traitor.
Five scare kinds: S-01 death, S-02 down, S-03 panic, S-04 possession, S-05 betrayal.

They are hints and taunts only. They do not change Health, damage, move speed, Sanity maximum, hit chance, dodge, crit, use counts, or affinity percentages. They do not grant an item, fill a slot, or change boss Health `200` or boss damage `20`. Knowing a spell without its casting item is a hint, not a cast. Memory text is never a prayer. `prayersWritten` is `0`.

Caps of `40` memories and `10` death scares are DRAFT. Do not lock them.

## 5. EC and the name

Unlock costs are LOCKED. Which gate binds is not.

| Tier | EC | Level gate |
|---|---|---|
| 1 | 500 | 1 |
| 2 | 1500 | 5 |
| 3 | 3000 | 10 |

EC and in-night coins do not convert. Performance lines and traitor lines do not pay EC.

`currencyName` is `null`. The options table may list N-01 Scares, N-02 Nightmares, N-03 Ectoplasm, N-04 Soul Coins, N-05 Hauntings, N-06 MOM Bucks, N-07 Courage, and N-08 Keep EC. N-01 collides with the scare mechanic and is not a legal pick. N-02 is a recommendation, not a selection. Writing the recommendation into `currencyName` is an A7 FAIL.

## 6. OPEN — do not pick

Each `selected` is `null`. A recommendation is not a resolution.

| ID | Question | `selected` |
|---|---|---|
| Q1 | Currency name (N-01 through N-08, or another word). | `null` (`currencyName`) |
| Q2 | EC versus level binding (merge C8). Which win rate the design targets. At a win rate, Level 10 binds for Tier 3. At a no-win rate, EC binds. | `null` (`ecVsLevelBinding`) |
| Q3 | Dracula starter exception. A: starter-haunt exception, H6-A only. B: no exception, Tier 2. Also open inside this question: whether Option A pays the first-time genre bonus, and whether the exception covers Golem and Mummy. | `null` (`draculaStarterException`) |
| Q4 | Permadeath. A death that wipes XP, EC, slots, or memories would pick yes. Storing `false` would pick no. | `null` (`permadeath`) |
| Q5 | Scare-clear count: one win, two wins, or never. | `null` (`scareClearCount`) |
| Q6 | One XP pool or separate XP pools. | `null` (`xpPools`) |

These other B2-03 blockers stay OPEN too. Do not store a selected option for any of them: full-collection horizon, the missing EC split for 10 of the 12 supporting rows, Karen's starter-only equipment slot, guest first-time bonuses, mode-switching free or limited, traitor XP diminishing, flipped dead players earning XP, a nightly XP cap, reshuffle-token carry, traitor assignment weighting, mid-haunt level-ups, hidden slot empty or remembered, and party boss tier (highest, average, or host).

Do not invent the 10 missing supporting-row prices. Do not lock `151000` as the full-collection cost. Starter roster rows in gap-lane-20 §4 are DRAFT counts and names (5 beliefs, 20 professions, 3 genres, 2 pantheons, SUPP-01). Do not mark that roster LOCKED, and do not add Dracula to it by resolving Q3.

Boss buildup names Stranger, Recognised, Hunted, and Nemesis are PROPOSED. Buildup does not change boss Health or boss damage. The tier-2 `+10` supporters and the tier-3 stun threshold `50` to `60` are PROPOSED. Do not lock them.

## 7. Not open again

`Build-Outlines-20261110.md` still lists these as open. That listing is stale. Do not copy it into this lane's open table.

| Topic | Standing |
|---|---|
| Shop prices | USER-LOCKED `50` / `30` / `40` / `60` / `20`. This lane does not rebuild the shop. |
| Affinity percentages | USER-LOCKED L1 `+10%`, L2 `+20%`, L3 `+30%`. Memories and scares do not change them. |
| CEO mechanic | Settled outside this lane. Not an open question here. Export no CEO field, skim, salary, denomination, or interest. |

XP scale and the Level `5` / `10` gates are already resolved. They are not questions.

## 8. Missing

These update inputs are not in `sim/part2/hidden_files/`. Do not invent their rows.

- `roguelite-layer-20261110.md`
- `class-system-beliefs-professions-haunt-math.md`
- `religion-levels-affinity-shop-20261109.md`
- `player-card-landscape.md`
- `numbers-economy-fleshed-20261110.md`

`gap-lane-01-roguelite-fleshed-20261110.md` is the file this sheet read. `gap-lane-20-economy-progression-20261110.md` is on disk. This sheet does not grade it and does not treat its recommendations as locks.

## 9. Forbidden

`phone/`, `host/`, masters, and every other lane. This overseer writes only this file. No commit. No merge. No APK.

CODE NOT REVIEWED

No live PASS.
