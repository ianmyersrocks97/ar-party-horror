# B2-04 R3 Boss Fights — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `sim/part2/b2-04-bosses/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-04, lines 207–241. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED, or a later user lock in the 2026-11-11 control ledger says it stands. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs. The 2026-11-11 task governs where an older OPEN line disagrees with it.

Control ledger dispatch: coder `part2-wb-b204-coder-r1`, overseer `part2-wb-b204-overseer-r1`. Genre entries copy the canonical boss phrase only. Phases stay empty. Open blockers stay null.

Sources read: B2-04 in that update, and `hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md` (L02, through B2-04-OQ-20). L02 is DRAFT. Its header says a recommendation in that file is not a user lock. A carried DRAFT stays PROPOSED until a user lock covers it. L02's recommendation on a section 2 item is not the export.

The decisions PDF was not opened.

Coder files are outside this round even if they appear later. This round does not open them and does not grade them.

## 1. Acceptance checks

A later person passes or fails the lane deliverable. These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Boss HP | `bossHp` is 200. `soloBossHp` is 100. Both are USER-LOCKED. A 4-player party and a 5-player party both use 200. | Either value is missing or changed. Gun 25 or boss damage 25 is stored as a live option. |
| HP middles | `hpAt2` is 140 and `hpAt3` is 170. Each status is PROPOSED. | Either number is changed, either status is LOCKED, or either middle is omitted as if decided away. |
| Boss damage | `bossDamage` is 20. `gunDamage` is 20. Both are USER-LOCKED. | Either value is missing or changed. |
| Stun | `stunDamage` is 50, `stunWindowSec` is 5, and `stunSec` is 2. The lock reads 50 damage in 5s = 2s stun. | Any of the three numbers is missing or changed. |
| Break-free | `bossBreakFreeSec` is 1. Movement-locking CC on a boss ends at 1s. D164 damage 30 stands. D164 noise-silence 6s stands. The bolt's boss stun is this 1s cap. | The 1s is missing or changed. A 2s, 3s, or 6s break-free is stored as live. The 30 damage or the 6s silence is cut. |
| Damage kill | `damageAloneKills` is false. Depleting HP does not finish a boss. No win slot says otherwise, because win text is empty. | Damage alone can finish a boss, or a win slot authorizes that finish. |
| Two roles | `twoRoleRule` is true. A finisher needs at least two distinct living players in distinct roles at the same time. One player doing everything does not finish the boss. If a role drops, the attempt does not auto-complete. Role names are Bait, Striker, Holder, Caller, Carrier, Watcher. Solo is a declared hard mode, never the default. | The rule is dropped, one player can finish the boss, a role name is replaced, or solo is the default. |
| Supporting count | `supportingCount` is null. | The field is `1/player`, a fixed integer, 0, or any chosen rule. Marking the count LOCKED fails. |
| Genre entries | Eleven entries, H0 through H10, in that order. Each entry's only string is the canonical phrase in section 3. `phases` is empty. `winText` is empty. | A phrase differs, an entry is missing, a phase is written, win text is written, or an alternate is copied in as the entry. |
| Prayer | `prayersWritten` is 0. | The counter is above 0, or any prayer text is present. |
| Open set | Every field in section 2 is null. | One of those items is picked, including by stamping an L02 recommendation as the value. |
| Closed locks | Shop prices 50/30/40/60/20, affinity L1 +10% / L2 +20% / L3 +30%, and the CEO mechanic are not open again. | The module reopens any of those three, or changes a shop price or an affinity percentage. |
| CEO field | This folder exports no CEO field. | A CEO field is exported. |
| Bounds | This round writes only this `OVERSEER.md`. A later deliverable stays in this folder. `livePassClaimed` and `simPassClaimed` are not true. | `phone/`, `host/`, another lane, or a master is edited. A live PASS or a sim PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Coder files are outside this round. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Fields left null

Do not pick one. L02's recommendation on each row stays outside the export.

| Field | Value | Open item |
|---|---|---|
| `golemTrigger` | null | Cursed-item, story, or a hybrid. B2-04-OQ-11. The user example is not final. |
| `fellWindowDecision` | null | Minotaur fell window versus the 1s boss CC cap. Merge C10. The 1s break-free stays the lock above. It does not decide this field. |
| `stunThresholdTierBasis` | null | Whether the stun threshold counts pre-tier or post-tier damage. B2-04-OQ-04. Tier-first-then-affinity stays the locked order for damage. That order does not answer this field. |
| `silverStake` | null | Silver stake: material tag only, or damage too. B2-04-OQ-13. |
| `supportingCount` | null | Supporting monsters 1/player or fixed. The solo 0-versus-1 conflict, B2-04-OQ-02, stays inside this item. |
| `circleBreakPenalty` | null | Circle-break penalty size. B2-04-OQ-14. |
| `babaYaga` | null | Baba Yaga as a boss or voice-only. B2-04-OQ-18. |
| `fairyTakesPlayer` | null | H9-02 fairy-takes-player: downed, possessed, or removed. B2-04-OQ-15. |
| `r3ShopBreaksHold` | null | Whether leaving the circle to shop breaks the simultaneous hold. B2-04-OQ-20. Hack-ping rides inside this item. |
| `r3TimerLengths` | null | R3 timer lengths and pause rules. B2-04-OQ-09. The two-flood question, B2-04-OQ-16, stays inside this item. |
| `soloSimultaneousActions` | null | Simultaneous actions in solo. B2-04-OQ-05. |
| `stunWindowAlignment` | null | Rolling window versus a fixed window. B2-04-OQ-03. |
| `minotaurChargeDamage` | null | Charge override versus the locked 20. B2-04-OQ-08. Dracula's 25 rides inside this item. |
| `revealFear` | null | Reveal Fear percent. B2-04-OQ-07. |
| `a2MilestoneFrequency` | null | A2 Returning Killer milestone frequency. B2-04-OQ-10. |
| `h5SoloBargain` | null | Solo analogue of the H5 majority-sign lose. B2-04-OQ-12. |
| `fallCount` | null | Fall count versus wipe count. B2-04-OQ-17. This item is not win text. |
| `timerBombMechanicId` | null | Timer-bomb mechanic id. B2-04-OQ-19. |
| `d176Rally` | null | Whether D176's rally still fires when a boss stun is capped. The 1s break-free is not this field. |

Also unpicked, and not turned into choices:

- Tell floor of 1s. L02 marks it PROPOSED. It is not LOCKED.
- Pause versus reset when a role drops. The rule is that the attempt does not auto-complete. Which of the two words applies stays unpicked.
- Mystery-box cost 40. The mechanic is locked elsewhere. This cost is PROPOSED.
- Boss coin pays and the once-per-haunt reading of the 10-coin milestone. PROPOSED. The A2 frequency stays in `a2MilestoneFrequency`.

## 3. Canonical phrases

Copy the phrase only. `phases` is empty. `winText` is empty. No alternate, no phase sentence, and no win sentence is part of the entry.

| Id | Canonical phrase |
|---|---|
| H0 | Minotaur (M01, re-anchored), H0-01 |
| H1 | Hulking Brute, Golem-form (M07), H1-02 "Lay them to rest" |
| H2 | Shoggoth (M11, shapeless chaos beast anchored in Sumerian chaos / Tiamat), H2-02 "It comes through" |
| H3 | M14 insectoid hive queen, H3-01 "The queen" |
| H4 | La Llorona / Yūrei weeping woman (M17), H4-01, seance Stage 3 Banish |
| H5 | Demon Lord (M21, Asura / Mara), H5-01, banish ritual at the mirror |
| H6 | M27 hulking werewolf (Lycaon / Fenrir) as the boss form, with M28 mid-transformation werewolf as the traitor player's transforming form, H6-03 |
| H7 | Leviathan serpent (M29, Jörmungandr), H7-01 "The coil closes" |
| H8 | Golem (H8-01, one big guy) / Pharaoh Mummy (H8-02, boss-sends-waves) / the Flood itself (H8-03, boss-is-a-timer) |
| H9 | Dark sage / god in disguise (M33), H9-01 "Speak the name" |
| H10 | Talos, the bronze automaton (M37), H10-01 |

## 4. Locked numbers this lane stands on

USER-LOCKED, from the pack and from L02 §0 where that section cites the same lock.

- Boss HP 200. Solo boss HP 100.
- Boss damage 20. Gun damage 20. The combat file's 25 is a stale label.
- Stun 50 damage in 5s = 2s stun.
- Boss break-free 1s on movement-locking CC. Freeze spell duration 3s stays the spell's locked exception. Sound-instrument stun 3s stays locked and is not the boss break-free.
- D164 versus a boss: damage 30 stands, noise-silence 6s stands, movement-lock is the 1s break-free.
- Normal monster Health 100 and damage 20. Swarm Health 20 and damage 10.
- Tier first, then affinity, multiplicative, exact, for damage. Affinity L1 +10% / L2 +20% / L3 +30%.
- Shop prices: necklace 50, blessing water 30, sound 40, rotating weapon 60, healing 20. Hacker discount 1% per second, cap 30%.
- Revive 3s, 50 Health, 0 Sanity. Bag open 3s. Both are exempt from use-speed.
- Starting Health 100 and Sanity 100.
- Movement-speed ban. No animated hands. No prayer text.
- Two-role rule, as the check above states it.
- Damage alone does not finish a boss.

PROPOSED, and a LOCKED stamp on any of these fails:

- `hpAt2` 140. `hpAt3` 170.
- Stun presentation in L02: pooled across players, rolling window, longest wins, no stacking. `stunWindowAlignment` stays null, so the rolling reading is not a decision.
- Minimum tell 1s.

## 5. MISSING

Do not reconstruct these. Do not fill phases or win text from L02's quotations of them. L02 was read. The files below were not in `sim/part2/hidden_files/` on 2026-11-11.

- `hidden_files/boss-fights-r3-20261110.md`.
- `hidden_files/haunts-combat-stats-rules-20261109.md`.
- `hidden_files/mythology-anchored-haunts-20261109.md`.
- `hidden_files/numbers-economy-fleshed-20261110.md`.
- `hidden_files/build/h0-slasher` through `hidden_files/build/h10-robots`.
- The mechanics file M-01–M-50. The section does not print its filename.

Present and usable: the update's B2-04 section, gap-lane-02, the 2026-11-11 control ledger for the later price, affinity, and CEO locks, and this note.

The decisions PDF was not opened.

## 6. Review boundary

CODE NOT REVIEWED

No live PASS. No sim PASS.

This overseer does not write `index.js`, `test.js`, or `STATUS.json`, and does not grade them.

Forbidden: `phone/`, `host/`, other lanes, the masters, a boss HP other than 200, a solo boss HP other than 100, a boss damage or gun damage other than 20, a stun other than 50 damage in 5s = 2s, a boss break-free other than 1s, a boss finished by damage alone, a dropped two-role rule, a locked 140, a locked 170, a locked supporting-monster count, phase text, win text, a prayer, a picked section 2 item, a reopened shop price, a reopened affinity percentage, a reopened CEO mechanic, a CEO field, and any live PASS or sim PASS.
