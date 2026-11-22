# B2-06 TV App + Post-Game — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `sim/part2/b2-06-tv/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`, section B2-06, lines 275–305. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED, or a later user lock in the 2026-11-11 control ledger says it stands. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs. The 2026-11-11 task governs where an older OPEN line disagrees with it.

Branch map (line 95): B2-06 TV App + Post-Game (UPDATED). Depends on B2-05 for the host state machine and B2-03 for XP awards. The map places the lane in Wave C (lines 95 and 110). Control ledger dispatch: coder `part2-wb-b206-coder-r1`, overseer `part2-wb-b206-overseer-r1`. B2-14 owns the box spec. This lane owns what the TV shows, and the box's final skin, which stays unpicked below.

Sources read: B2-06 in that update, and `hidden_files/gap-lane-04-tv-app-postgame-fleshed-20261110.md` (L04, through its last open question, OQ-L04-32). L04 is DRAFT. Its header says a recommendation in that file is not a user lock. A carried DRAFT stays PROPOSED until a user lock covers it.

`tv-app-postgame-20261110.md` is MISSING. Its rows are not invented here. The decisions PDF was not opened.

The folder listing on 2026-11-11 shows `index.js` and `STATUS.json`. This round does not open them and does not grade them.

## 1. Acceptance checks

A later person passes or fails the lane deliverable. These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| TV room | The TV room is a play room. Monsters can enter it. The TV never tells players to gather there during a round. | The module treats the TV room as safe. |
| L-formation | Mystery box on the left, shop in the corner, crafting table on the right. Order and formation only. Spacing stays open. | The module moves the L-formation. |
| Opt-out face | An opted-out player's face is withheld. Reel fallback stays inside the locked blurred-or-avatar rule. `avatarVersusBlur` is null. | The module shows an opted-out face, or picks avatar versus blur. |
| Capture windows | Event trigger −3s to +5s. Death −5s to +5s. Peak volume is an 8-second window. Scare peak is a tag only, at trigger time. | The module changes those verified windows. |
| Shop prices | Necklace 50, blessing water 30, sound 40, rotating weapon 60, healing 20. | The module changes any of 50/30/40/60/20, or reopens the prices. |
| Coins | Shop coins persist across rounds inside one party night and end with that night. | The module lets coins persist past the night. |
| ALL-STOP | An ALL-STOP overlay is present in every TV state. | The module hides ALL-STOP. |
| ALL-STOP questions | `tvAllStopSource` is null. `allStopClearAuthority` is null. | Either field is true, false, or a chosen rule. |
| XP | XP is counted once, at Debrief. That timing is the lock. `tvRoundEndAward` stays unresolved. Level-up thresholds stay unset. | The module awards XP at round end, resolves the TV round-end award, or sets a threshold. |
| Mystery-box list | Stated count is 75. `poolListed` is false. | The module writes a 75-row mystery-box list, or sets `poolListed` true. |
| Alien lines | This sheet writes no alien lines. L04's DRAFT reactions stay PROPOSED and unapproved. | The module invents alien dialogue. |
| Box cost | Mystery-box cost 40 stays PROPOSED. | 40 is marked locked, or the stated cost is another number. |
| Reel timing | Sync delay 30s stays PROPOSED. Reel-section cap 100s stays PROPOSED. | Either number is marked locked, or either number is changed. |
| Open set | Every item in section 2 stays unpicked. Each named field there is null, except `tvRoundEndAward`, which stays unresolved. | One of those items is picked. |
| Closed locks | Shop prices, affinity L2 +20% / L3 +30%, and the CEO mechanic are not open again. | The module reopens any of those three. |
| CEO field | This folder exports no CEO field. | A CEO field is exported. |
| Bounds | This round writes only this `OVERSEER.md`. A later deliverable stays in this folder. | `phone/`, `host/`, another lane, or a master is edited. A live PASS or a sim PASS is claimed. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |

Coder files are outside this round. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Fields left null

Do not pick one. `tvRoundEndAward` is unresolved. It is not null, and it is not a chosen side.

| Field | Value | Open item |
|---|---|---|
| `deathReelWhich8Seconds` | null | Death reel "8 sec each" against the 10s death window (−5s to +5s). Which 8 seconds. OQ-L04-08. Merge item in the B2-06 blockers. |
| `tvAllStopSource` | null | Whether the TV is a valid ALL-STOP source. OQ-L04-04. |
| `allStopClearAuthority` | null | Who clears ALL-STOP. OQ-L04-04. L04's host-only clear stays DRAFT. |
| `tableAccess` | null | Table access, merge C1. OQ-L04-18. |
| `boxMidRoundAccess` | null | Box mid-round access. The box-follows-shop-access sentence is a recommendation. OQ-L04-18. |
| `avatarVersusBlur` | null | Opt-out face replacement: avatar versus blur, and who picks. OQ-L04-06. |
| `audioOptInSeparate` | null | Whether audio opt-in is separate from video opt-in. Same open item, OQ-L04-06. |
| `hostSkipReel` | null | Host skip of a reel section, vote-skip, and skip at max tier. OQ-L04-03. L04's host-only skip stays PROPOSED. |
| `platform` | null | TV app platform. The pack marks it DRAFT. |
| `screamMeterLayout` | null | Scream-meter layout on the TV and on the phone. OQ-L04-27 stays inside this item for kid-tier visibility. |
| `blessingWaterVersusHealing` | null | Blessing water versus healing item. OQ-L04-11. The two prices stay 30 and 20. |
| `coinBalancesPublic` | null | Exact coin balances public on the TV or private. OQ-L04-02. |
| `traitorStatsAtNightEnd` | null | Traitor stats at night end, and whether locked history names an unrevealed traitor. OQ-L04-23. |
| `tvRoundEndAward` | unresolved | TV round-end award versus the Debrief lock. Merge C20. OQ-L04-21's display form stays inside this item. |

Also unpicked, and not turned into choices:

- Anchor spacing. OQ-L04-01. No distance, height, or angle.
- Reel wait-for-all-phones versus a fixed timer. OQ-L04-05. The 30s figure stays PROPOSED beside this question.
- Keeping a player's own clips, and whether a shared-row face is included. OQ-L04-07.
- Alien name and design, and the mystery-box final skin. OQ-L04-09 and OQ-L04-15. This lane owns the skin. The skin is not chosen.
- One unit per shop slot versus one unit per player. OQ-L04-10.
- Contextual uses listed in the shop versus discovered in play. OQ-L04-12.
- Shelf marker corner, and QR versus ArUco versus both. OQ-L04-13.
- What a mid-round merchant call shows on the TV. OQ-L04-14.
- Box result publicity, including whether a swapped weapon is named on the TV. OQ-L04-17.
- Box off-class rule. Flat 40 and no 3× stay PROPOSED. OQ-L04-16.
- Failed-combination log line. OQ-L04-19.
- Night length. OQ-L04-20.
- Night's best-moment replay. OQ-L04-22.
- Bag empty between nights, keepsake, and Health/Sanity reset per round or per night. OQ-L04-24.
- Unsafe-clip cut versus a debrief teaching play. OQ-L04-25.
- Kid-tier gore-peak replacement versus skipping the scare reel. OQ-L04-26.
- Mystery-box bag capacity. OQ-L04-28. Owned elsewhere.
- Per-window box cap of 3. PROPOSED fallback. OQ-L04-29.
- A second box outside the TV room. PROPOSED. The TV-room box stays fixed. OQ-L04-30.
- XP level-up thresholds. OQ-L04-31. Unset.

OQ-L04-32, the shop-price re-check, is not open. Prices are not open again.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

Facts the pack, L04's cited user locks, or the 2026-11-11 control ledger already mark as standing. This note adds no lock.

- TV room is a play room. It is not safe by default. Locked 2026-11-10, carried in L04 §1.1.
- L-formation: mystery box left, shop corner, crafting table right. User-locked layout. Measurements are not part of the lock.
- Side-by-side vertical feeds. Locked 2026-11-09. This is the reel layout. It is not the scream-meter layout.
- Front-camera recording is opt-in. Opt-out withholds the face. The replacement is blurred or avatar, plus audio-only handling. Which replacement is the null field above.
- Verified capture windows: event −3s to +5s, death −5s to +5s, peak volume 8 seconds, scare peak tag-only. The visual file that L04 quotes is absent. These four are the verified set. This sheet adds no window.
- Shop structure: necklace, blessing water, sound, weapon spot rotating each round from any weapon, healing item. Own-religion weapon is not guaranteed in the rotation.
- Shop prices 50/30/40/60/20. Shop off-class multiplier 3×. Healing 20 is inside the locked five. Older deferred-price lines do not reopen them.
- Shop currency persists only inside the party night.
- Hacker discount: 1% per second, cap 30%, max 30 seconds. Applying it to the box is outside this lock.
- ALL-STOP overlay in every TV state. Phone ALL-STOP within 2 seconds is the phone lock. The same 2-second bound on the TV overlay stays PROPOSED in L04 §2.1.
- XP counted once at Debrief. The C6 scale is the scale other XP figures must trace to. Thresholds are unset.
- Affinity L2 +20% / L3 +30%. Not open again. This folder exports no affinity field.
- CEO mechanic. Not open again. This folder exports no CEO field.
- Clips, reels, and front-camera video are deleted after the party night. Locked history is text. L04's longer deletion procedure stays PROPOSED.
- No secret recording. No live GPS. No opted-out face on the TV.

### PROPOSED

Left PROPOSED. Not locked.

- Sync delay 30 seconds after round end.
- Reel-section cap 100 seconds.
- Mystery-box cost 40. No 3× inside the box. Stated pool count 75. `poolListed` is false.
- Host state order LOBBY, DASHBOARD, REEL, SHOP, then later rounds, then NIGHT END. L04 §2.1. Host skip stays the null field above.
- Deaths-first sync order. Top-5 scare count. Four-part reel order death, scare, reveal, score.
- Per-action XP figures carried in L04 §9.3: survival +10, death or flip +10, peak scream +10, evidence +10, objective +10, group haunt win +20, first genre +30. None of these is locked by this note. They are not a licence to award XP at round end.
- Alien reactions and trigger-log wording in L04 §5.2 and §7.4. DRAFT. Not approved. Not copied into this sheet.
- Shop window length, one host extension of 60 seconds, max 2 liquids per round, phone-list fallback, and two-tap buy. Carried as DRAFT in L04.
- Debrief available at every tier and mandatory at max tier, as the pack's night-end scope. The debrief script is not written here. The persona file is absent.

## 4. Refusals

These are fail conditions. They are not a pool, a script, or a price list.

- A safe TV room, including a during-round instruction to gather at the TV.
- Any L-formation other than box left, shop corner, table right.
- An opted-out face on the TV or in the reel.
- A capture window other than the verified four.
- A shop price other than 50/30/40/60/20.
- Coins that survive the end of the party night. XP persisting across nights is a different currency and is not this coin rule.
- A TV state with no ALL-STOP overlay.
- An XP award at round end.
- A written list of 75 mystery-box rows. The catalogue and the weapons master are not reconstructed here.
- Alien lines this sheet does not already refuse. New alien dialogue fails. The missing TV app file is not a source of extra lines.
- A picked open item from section 2.
- A CEO field, or an affinity field, exported by this folder.

## 5. MISSING

Do not reconstruct these. Do not invent their rows.

- `hidden_files/tv-app-postgame-20261110.md`. MISSING. Checked 2026-11-11. L04 cites it as "TV app". Those citations are not a copy of the file. Rows that exist only in the missing file stay unwritten.
- `hidden_files/visual-style-recording-tv-vending.md`. Absent. Capture windows in this note are the four the pack and L04 §3.1 already state.
- `hidden_files/ghost-hunter-mom-waller-persona.md`. Absent. No Mom or Waller lines are written here.
- `hidden_files/host-tools-lobby-20261110.md`. Absent. The host state machine is cited from the pack and from L04 §2.1.
- `hidden_files/mystery-box-20261110.md`. Absent. Box facts used here are the pack, L04, and the present gap-lane-13 file. The 75 rows are not in this note.

Present and usable: the update's B2-06 section, gap-lane-04, gap-lane-13 for the box citation only, the 2026-11-11 control ledger for the later price, affinity, and CEO locks, and this note.

The decisions PDF was not opened.

## 6. Review boundary

CODE NOT REVIEWED.

No live PASS. No sim PASS.

This overseer does not write `index.js`, `test.js`, or `STATUS.json`, and does not grade the copies already in the folder.

Forbidden: `phone/`, `host/`, other lanes, the masters, a 75-row list, invented alien dialogue, a moved L-formation, a safe TV room, an opted-out face, a changed capture window, a shop price other than 50/30/40/60/20, coins past the night, a hidden ALL-STOP, XP awarded at round end, a resolved TV round-end award, a locked 30s sync delay, a locked 100s reel-section cap, a locked mystery-box cost, a picked section 2 item, a CEO field, an affinity field, and any live PASS or sim PASS.
