# B2-07 Accessibility — overseer

Round 2. CARRY-FORWARD. SOURCE PRESENT. CODE AUTHORIZED FOR THE LOCKED RULES ONLY.

CODE NOT REVIEWED.

Lane folder: `sim/part2/b2-07-accessibility/`. This file is the only overseer write. Pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md`. The pack is DRAFT. Nothing in it is locked unless that pack marks it USER-LOCKED. This update builds on the previous Part 2 and does not replace it. Where they disagree, this update governs. This update has no B2-07 section, so it prints no disagreement text for this lane.

Branch map (line 96): B2-07 Accessibility. Depends on NONE. CARRIES FORWARD UNCHANGED from the previous Part 2. Wave A (line 108), parallel with the other Wave A lanes. Closing line of the pack: one branch carried forward unchanged (B2-07). Source index (line 695): `gap-lane-05-accessibility-fleshed-20261110.md` (594 lines) is the carry-forward body.

Checked 2026-11-11: that gap-lane file is present at `sim/part2/hidden_files/gap-lane-05-accessibility-fleshed-20261110.md`. It ends on the OQ-L05-30 line, line 594, matching the source index. Its header says DESIGN DRAFT only. It is not Phase 2 code and it is not user-locked as a document. The lane folder also holds `index.js`, `test.js`, and `STATUS.json`. This round does not write them and does not grade them.

A person passes or fails the lane folder. These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind.

## 1. Acceptance checks

| Check | PASS | FAIL |
|---|---|---|
| Identity | The deliverable names B2-07, dependency NONE, Wave A, and CARRY-FORWARD. It states this update has no B2-07 section. | The deliverable treats the update as a new accessibility build section, or as a replacement of the previous Part 2. |
| Color | No game-critical meaning is carried by color alone. Sanity and Health stay readable from the HUD number, bar, or text. | A critical cue can be told apart only by color. Grain or color is the only Sanity or Health signal. |
| Greyscale | The greyscale test is required. A cue that cannot be told apart after the game's grain, vignette, and desaturation grade is converted to greyscale fails. The game does not ship a greyscale mode. | The test is dropped, or a greyscale mode is shipped. |
| Hands | No animated hands and no CG hands. Cues are HUD or AR overlays. | A drawn hand, a hand mesh, or a hand rig is delivered. |
| Move speed | Accessibility never changes move speed. | Any accessibility setting changes how fast a player moves. |
| ALL-STOP | ALL-STOP cannot be delayed, hidden, or PIN-locked. No setting changes it. It remains a top-level stop from every state, within 2s, from host or phone, and it stops outbound broadcasts. | ALL-STOP is delayed, hidden, PIN-locked, gated, or altered by a setting. |
| Volume | Volume up is battery swap. Volume down is capture. One button is one job. The mapping does not change mid-haunt. | The two jobs are swapped, shared, or remapped as a lock. |
| Bag | The bag channel is 3000 ms. The file's 3s channel is that same duration. Use-speed does not shorten it. The bag opens only by landscape and handle-up together. There is no quick-draw. | The channel is any other duration, use-speed shortens it, one gesture opens it, or a quick-draw exists. |
| Prayer | No prayer text. No sacred-text quotation. No paraphrase. | Any prayer, quotation, or paraphrase is written. |
| Palm | Right-palm-up shield is not locked text. Register item 40 stays OPEN. | The phrase is stored or cited as locked text, or a shield gesture is built from it. |
| Palettes | The three presentation palettes stay PROPOSED. | Any palette is marked locked or USER-LOCKED, or is shipped as a locked rule. |
| Authorization | Code is authorized for the locked rules in §2 only. | PROPOSED rows, DRAFT carried values, or an open question are implemented as locks. |
| Review line | This note contains the line CODE NOT REVIEWED. | That line is missing, or this round grades coder files. |
| Blocker | Register item 40 is copied below with status OPEN. No option is selected. | The item is marked resolved, an option is picked, or its phrase is used as locked text. |
| Bounds | Writes stay in this folder. | `phone/`, `host/`, masters, or another lane are edited. A live PASS is claimed. |

Coder files are outside this round even if they appear later. Do not pass them. Do not fail them. CODE NOT REVIEWED.

## 2. Locked rules authorized for code

The gap-lane file's own header stays DESIGN DRAFT. Code is authorized only for the rules that file marks LOCKED and that this checklist keeps. Each rule below is quoted from that file. A coder may put only these rules into `index.js`, `test.js`, and `STATUS.json` in this lane folder. This overseer does not write those files.

1. **No critical meaning by color alone.** Locked principle, gap-lane §1.1, from base file §1.1: no game-critical meaning is carried by color alone. The greyscale test in that same section is the required check. It is a design check. OQ-L05-01 stays OPEN on whether the test is also a pack-wide gate at every style-lock review and at the Pixel test. Shipping a greyscale mode is outside this authorization.
2. **Sanity and Health stay on the HUD.** Locked rule 1: Health / Sanity 100. Feedback is readable from the HUD number, bar, or text, never from grain or color alone. The words CALM, SHAKEN, RATTLED, and PANICKED are PROPOSED in §1.6 and are not authorized.
3. **No animated hands.** Locked rule 6: no animated or CG hands. The fist is the player's real hand. Cues are HUD or AR overlays.
4. **Accessibility never changes move speed.** Locked rule 7, C-13. Accessibility may change channel time, item-use speed, information, and sensory load. It never changes how fast a player's legs move.
5. **ALL-STOP cannot be delayed, hidden, or PIN-locked.** Locked rule 13, restated in §3.10 and §4.4.2. No setting changes it, delays it, hides it, or PIN-locks it. It is a top-level transition from every state, stops outbound broadcasts, within 2s, from host or phone.
6. **Volume up is battery swap. Volume down is capture.** Locked rule 14. One button is one job, always. The mapping is shown on the lobby screen and does not change mid-haunt. On-screen battery and capture buttons in §5.3 are PROPOSED and are not authorized.
7. **Bag channel is 3000 ms.** Locked rule 15. The file states a 3s channel, which is 3000 ms. Inventory opens only by rotating the phone to horizontal and dragging the bag handle up together. Use-speed does not shorten it. There is no quick-draw. Revive stays a fixed 3s in the same rule. A lobby or between-rounds bag fallback is OQ-L05-24 and is not authorized.
8. **No prayer text.** Locked rule 9. The 208 prayers are user-to-record. Code writes no prayer, no sacred-text quotation, and no paraphrase.

Pack-wide USER-LOCKED facts still bind this lane as constraints. They are not an accessibility feature list, and this lane does not recode them. Accessibility settings do not change them. They are: V2 haunt math (V1 superseded); damage tiers L1 100% / L2 130% / L3 150% (180% on religious match); tier then affinity, multiplicative, exact; uses ≠ durability; affinity L1 +10% / L2 +20% / L3 +30%; combo multipliers Reading A (same-sect 200%, other-sect 170%, myth/crime 150%, final, pre-affinity); crafting, all 25 OQ-C; movement-speed ban; no animated/CG hands; visual framing (bottom 25% lost, item max 50% of screen phone height); shop structure and prices 50/30/40/60/20; bag open (landscape and handle-up, 3s channel, no quick-draw); hacker discount 1%/s up to 30%; the economy, boss, and Health/Sanity anchors printed in the standard; multi-use formula; chest placement; TV-room L-formation. Mystery-box mechanic is USER-LOCKED and its numbers are PROPOSED in the pack. AI-generated horror assets stay PARKED.

The gap file also marks these as LOCKED and unchanged by any accessibility setting: sound stun 3s, freeze spell 3s, no physical items, reading-only sacred texts never weapons, the satire rule, off-class 3×, the pawn formula, XP gates, gun/boss damage 20, boss HP 200 / solo 100, stun 50 damage in 5s = 2s. The gun-damage 20 versus the haunts file's draft 25 is OQ-L05-30 and stays OPEN. This lane does not pick it.

## 3. PROPOSED, and not authorized

The three presentation palettes in gap-lane §1.2 stay PROPOSED. Their names in that section are Standard, Red–green safe ("No red–green"), and Blue–purple / low-saturation safe ("High contrast"). No per-deficiency palette menu is proposed there. None of that is locked. Code for a palette is not authorized.

Also not authorized, because the gap file marks them PROPOSED or DRAFT carried, or leaves them open: the meaning-by-meaning color table (§1.3), the expanded never-list (§1.4), Sound pictures layout and labels (§2), motion-toggle amounts (§3), the parent PIN length and PIN lists beyond the ALL-STOP ban (§4.4), gesture remaps and on-screen substitutes (§5.3), text-size steps and contrast floors (§6), and the lobby wording in §7. Fog Light/Off and its compensation stay OPEN (OQ-L05-12). Every OQ-01 through OQ-20 and every OQ-L05-01 through OQ-L05-30 stays OPEN. No option is selected.

## 4. Blockers

Copied from the update register. Status stays OPEN. Not resolved. No option picked.

40. OPEN. **"Right-palm-up shield" source (merge C13).** No verbatim line was found in the files L05 read. Do not cite it as locked text until the source is located. Blocks citing it as locked (B2-07, B2-13).

The merge report is now present. Its C13 line agrees: no verbatim "right-palm-up shield" line was found in the files L05 read, and the phrase is not locked text until the source is located. Gap-lane §5.2, §8 item 2, and OQ-L05-23 record that the lane task brief supplied the phrase and that this lane's read found no verbatim file source. That row is not adopted. Right-palm-up shield is not locked text. This note does not locate a source, does not supply a verbatim line, and does not turn the phrase into a gesture, a pose, or a shield rule.

## 5. MISSING

These stay MISSING. Do not reconstruct them.

- `hidden_files/accessibility-20261110.md`. The base file the gap-lane fleshes. It is not in `sim/part2/hidden_files/`.
- `hidden_files/part-2-build-branches-20261110.md`. Previous Part 2, including the B2-07 section this map points at. The `files/` copy is also absent.
- The verbatim source for right-palm-up shield. Item 40 stays open. The line is not supplied here.

Present and read this round: the gap-lane file, the update's branch-map row, Wave A line, source-index pointer, register item 40, merge-report C13, and the pack-wide standard.

## 6. Review boundary

CODE NOT REVIEWED.

CODE AUTHORIZED FOR THE LOCKED RULES ONLY. The locked rules are §2. This overseer does not write `index.js`, `test.js`, or `STATUS.json`. A later round may read them. This round does not grade them.

Out of bounds: `phone/`, `host/`, masters (`*-master-*`, class file, buff table, catalogue, weapons master), other lanes, resolving a blocker, implementing a PROPOSED palette, citing right-palm-up shield as locked text, writing prayer text, and claiming a live PASS.
