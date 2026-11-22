# Part 2 control ledger

Control: this Grok thread. Spec attached 2026-11-11.

## What was attached

- Governing pack: `sim/part2/Part-2-Build-Branches-Update-20261110.md` (124711 bytes).
- The attached PDF is the same update, not the 758-page decisions PDF. Decisions PDF stays out of every lane.
- This pack builds on the previous Part 2. It does not replace it. Where they disagree, this update governs.
- `hidden_files/` is not on this machine. Lanes may use only this pack. Missing inputs stay MISSING. No invented rows, URLs, or numbers.

## Routing

- Ruflo `hooks_route`: testing-task, complexity high.
- Ruflo `hooks_model-route`: opus. Claude is not authenticated. Not used.
- Actual, roster lock 2026-11-11: Grok mini-overseers (`grok` / `grok-4.7-build-fast`, reasoning medium). NVIDIA coders (`opencode` / `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`, variant low, agent build).

## Ownership

- `phone/`, `host/`, `shared/`, `builds/`, and every pre-existing `sim/` folder are out of bounds.
- One lane, one folder. Overseer writes only `OVERSEER.md`. Coder writes only `index.js`, `test.js`, `STATUS.json`.
- No commit, no merge, no APK. A sim pass is not a Phase 1 live PASS.
- Wave B and Wave C are not started.

## Wave A

All started 2026-11-11, status running at dispatch. clientRequestId is the retry key.

| Lane | Folder | Coder request | Overseer request |
|---|---|---|---|
| B2-01 | b2-01-numbers | part2-wa-b201-coder-r1 | part2-wa-b201-overseer-r1 |
| B2-05 | b2-05-host | part2-wa-b205-coder-r1 | part2-wa-b205-overseer-r1 |
| B2-07 | b2-07-accessibility | none | part2-wa-b207-overseer-r1 |
| B2-08 | b2-08-space | part2-wa-b208-coder-r1 | part2-wa-b208-overseer-r1 |
| B2-09 | b2-09-minotaur | part2-wa-b209-coder-r1 | part2-wa-b209-overseer-r1 |
| B2-10 | b2-10-altars | part2-wa-b210-coder-r1 | part2-wa-b210-overseer-r1 |
| B2-12 | b2-12-weapons | part2-wa-b212-coder-r1 | part2-wa-b212-overseer-r1 |
| B2-13 | b2-13-animation | part2-wa-b213-coder-r1 | part2-wa-b213-overseer-r1 |
| B2-15 | b2-15-buff-fold | part2-wa-b215-coder-r1 | part2-wa-b215-overseer-r1 |
| B2-17 | b2-17-gates | part2-wa-b217-coder-r1 | part2-wa-b217-overseer-r1 |

## CEO lock 2026-11-11

Ian said: the CEO steals a single money denomination per minute automatically from others and makes 20% interest on everyone's money pooled together that is playing every 5 minutes.

This replaces take-all in `sim/ceo-steal`. It also replaces the interest clause in `hidden_files/gap-lane-17-small-locks-bundle-20261110.md`, which said 20% on the CEO's own money. Denomination size stays PROPOSED at 10. Tier scaling stays open. B2-01 still does not implement CEO.

## Gap-lane pack

Extracted to `sim/part2/hidden_files/`. The decisions PDF was not in this zip. `decisions-20261110-user-locks.md` is a text lock list, not the 758-page PDF.

## Sources filed 2026-11-11

- Working outlines: `sim/part2/Build-Outlines-20261110.md`. Build order is sections 1–12. Sections 1–2 block any merge. Sections 3–12 stay isolated sims until a Phase 1 live PASS on a `4e9c21f` APK.
- Decisions record: `sim/part2/decisions/AR-Party-Horror-Game-Decisions-20261110.pdf` (19,993,769 bytes). Do not paste it into a coder prompt. Cite a part, do not load the file.
- The outlines say one NVIDIA coder at a time. That rule starts after the mystery-box coder already in flight.
- Later user locks override stale OPEN lines in the outlines: shop prices 50/30/40/60/20, affinity L2 +20% / L3 +30%, and the CEO minute-tick. The outline still lists those as open. Do not revert them.

## Wave B start

Ruflo model route was not available (server timed out). Coders stay on OpenCode `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`, variant low, agent build. Overseers stay on Grok `grok-4.7-build-fast`.

This batch, three lanes, to avoid another 429: B2-07 accessibility (source now present), B2-02 spells, B2-14 mystery box. B2-03 and B2-06 wait. Wave C waits.

| Lane | Coder request | Overseer request |
|---|---|---|
| B2-07 | part2-wa-b207-coder-r1 | part2-wa-b207-overseer-r2 |
| B2-02 | part2-wb-b202-coder-r1 | part2-wb-b202-overseer-r1 |
| B2-14 | part2-wb-b214-coder-r1 | part2-wb-b214-overseer-r1 |
| B2-03 | part2-wb-b203-coder-r1 | part2-wb-b203-overseer-r1 |

B2-07, B2-02, and B2-14 `node --test` passed on 2026-11-11. Summaries were fragments. Not a live PASS.

## Flag

Shop prices 50/30/40/60/20 stay USER-LOCKED. The older `sim/shop` lane is not edited.
B2-15 `node --test` fails: `fold()` omits `rowsWritten: 0` on the missing-masters path, and `test.js` calls `process.exit(0)`.
B2-17 coder r2 closed with a fragment summary. `node --test sim/part2/b2-17-gates/test.js` passed: baseline 4e9c21f, selectedC2 null, livePassClaimed false, packetEdited false, case c has no digits. Reading B and the three ALL-STOP blockers are not exported. Not a live PASS.
CEO coder r1 returned HTTP 429 after writing tickCeo.js. Take-all is removed. node --test sim/ceo-steal/test.js passed on 2026-11-11: minute-5 fixture ends CEO 108, interest 18. Denomination 10 stays PROPOSED. Code is not a live PASS.
B2-15 fix is part2-wa-b215-coder-r2.

## Wave B sheets read 2026-11-11

B2-07 r2, B2-02 r1, and B2-14 r1 overseers completed. Each wrote only its OVERSEER.md. CODE NOT REVIEWED. No live PASS.

- B2-07: gap-lane file present. SOURCE MISSING and NO CODE AUTHORIZED are gone. Code is authorized for locked rules only. Register item 40 stays open.
- B2-02: invented Ward, Banish, Reveal, Lure, or Bless costs fail, and any prayer fails. Freeze 3s and boss break-free 1s stay locked and unscaled. Heal and Bargain stay PROPOSED. flaskOnCast, dianeticsCasting, and roundLength stay null.
- B2-14: a 75-row list fails. Stated count 75, poolListed false. Cost 40 and no-3× stay PROPOSED. Hacker price stays 28. tableAccess and level10OwnReligion stay null. Cap of 3 stays PROPOSED.

When those three were read, B2-03 coder `part2-wb-b203-coder-r1` and overseer `part2-wb-b203-overseer-r1` were still running. No second NVIDIA coder was started. B2-06 waits.

## B2-03 coder r1 read 2026-11-11

Coder summary was a fragment: "The directory exists. Now I'll create the three files." Files were already on disk. `node --test sim/part2/b2-03-roguelite/test.js` passed 31, failed 0. Not a live PASS. CODE NOT REVIEWED.

The pass does not meet the sheet. Empty tests cover one-shot persistence, coin reset, and `process.exit`. Missing exports: `oneShotPersistsNothing`, `roguelitePersistsXp`, `roguelitePersistsUnlocks`, `coinStockpilePersists`, `ecVsLevelBinding`, `permadeath`, `scareClearCount`, `xpPools`, and `t04Xp`. The clearing prose states a one-win scare clear. That count stays open.

Coder r2 is `part2-wb-b203-coder-r2`. It patches the three coder files only. B2-06 waits until that test is checked.

## B2-03 coder r2 read 2026-11-11

Coder summary was a fragment: "Now I have a clear picture of the current state. Let me make the required edits to all three files." `node --test sim/part2/b2-03-roguelite/test.js` passed 38, failed 0. Not a live PASS. CODE NOT REVIEWED.

Exports now present: `oneShotPersistsNothing` true, `roguelitePersistsXp` true, `roguelitePersistsUnlocks` true, `coinStockpilePersists` false, `t04PayPerAction` 10, `t04MaxActions` 5, `t04Xp(6)` 50, `ecVsLevelBinding` null, `permadeath` null, `scareClearCount` null, `xpPools` null, `prayersWritten` 0, six open questions each `selected` null. STATUS `simPassClaimed` false and `livePassClaimed` false.

Residual: the one-shot test still checks the mode label only. `persist.clearing` still says a scare clears on one win. `scareClearCount` stays null, so that sentence is not a pick. `t04Xp` does not floor a negative count.

## B2-06 start

One NVIDIA coder: `part2-wb-b206-coder-r1` in `sim/part2/b2-06-tv`. Overseer `part2-wb-b206-overseer-r1` writes only OVERSEER.md. Source is gap-lane-04. `tv-app-postgame-20261110.md` is absent. Router still unavailable. Not a live PASS.

## B2-06 coder r1 read 2026-11-11

Coder summary matched the files. `node --test sim/part2/b2-06-tv/test.js` passed 1, failed 0. The file has no `node:test` cases. The 29 asserts ran inside that one file. Not a live PASS. CODE NOT REVIEWED. The B2-06 overseer was still running when this was read.

Locked values present: TV room is not safe, L-formation box left / shop corner / table right, side-by-side vertical reel, opt-out face hidden, capture windows event −3/+5 and death −5/+5, peak 8s, scare peak tag-only, shop 50/30/40/60/20, coins only within the night, ALL-STOP overlay, phone bound 2s, XP at Debrief. Nulls present: death-reel slice, TV as ALL-STOP source, who clears ALL-STOP, round-end XP, table access, box mid-round, platform, scream-meter layout, host skip reel, opt-out face choice. Alien lines empty. Mystery-box cost 40 stays PROPOSED. Sync 30s and reel cap 100s stay PROPOSED.

Residual: `stateOrder` is stored with no PROPOSED flag. `simPassClaimed` and `livePassClaimed` sit on the module as false.

B2-06 overseer `part2-wb-b206-overseer-r1` completed. Only `OVERSEER.md` was written. CODE NOT REVIEWED. No live PASS. No sim PASS. `tv-app-postgame-20261110.md` is marked MISSING. The sheet does not grade the JavaScript.

## B2-04 start

One NVIDIA coder: `part2-wb-b204-coder-r1` in `sim/part2/b2-04-bosses`. Overseer `part2-wb-b204-overseer-r1` writes only OVERSEER.md. Source is gap-lane-02. Genre entries copy the canonical boss phrase only. Phases stay empty. Open blockers stay null. Not a live PASS.

## B2-04 sheet and coder r1 read 2026-11-11

Overseer `part2-wb-b204-overseer-r1` completed. Only `OVERSEER.md` was written. CODE NOT REVIEWED. No live PASS. No sim PASS. The sheet does not grade the JavaScript.

Coder r1 summary was a fragment: "Let me read more of the gap-lane-02 file to get all 11 genre entries." The files were already on disk. `node --test sim/part2/b2-04-bosses/test.js` passed 32, failed 0. Locked numbers and the ten nulls match the sheet. Phases are empty. HP middles stay PROPOSED.

H6 is trimmed. The module stops at "M27 hulking werewolf (Lycaon / Fenrir), H6-03". The sheet and gap-lane-02 keep the M28 transforming-form clause. The test only checks that the phrase is non-empty. Coder r2 is `part2-wb-b204-coder-r2`. It fixes that string and asserts all eleven phrases. B2-11 waits.

## B2-04 coder r2 read 2026-11-11

Coder summary was a fragment: "Let me look at the OVERSEER.md to find the canonical phrases for H0-H10." The H6 phrase on disk includes the M28 transforming-form clause. `node --test sim/part2/b2-04-bosses/test.js` passed 32, failed 0. The eleven phrases match the sheet. Phases stay empty. Not a live PASS. CODE NOT REVIEWED.

## B2-11 start

One NVIDIA coder: `part2-wb-b211-coder-r1` in `sim/part2/b2-11-multi-use`. Overseer `part2-wb-b211-overseer-r1` writes only OVERSEER.md. Source is gap-lane-09. The 435-row tag table is not on disk. `tagRows` stays empty. Recommendations stay PROPOSED. Not a live PASS.

## B2-11 coder r1 read 2026-11-11

Coder summary was a fragment: "Looking at the task requirements, I need to create three files." The files were already on disk. `node --test sim/part2/b2-11-multi-use/test.js` passed 1, failed 0. The file has no `node:test` cases and uses `import` against a CommonJS module. The asserts inside it held. Not a live PASS. CODE NOT REVIEWED. The overseer was still running.

`tagRows` is empty. Stated counts are 435, 301, 134, and 133. Throw stun is 2s. Pickup and revive channels are 3000 ms. Revive is 50 Health and 0 Sanity. The eight open fields are null. STATUS claims no sim pass and no live pass.

Missing: `retagD229` to HERB, status PROPOSED. The proposed booleans have no status string, so they can be read as locks. Coder r2 is `part2-wb-b211-coder-r2`. It adds that one item and the status strings, and rewrites the test as CommonJS. B2-16 waits.

B2-11 overseer `part2-wb-b211-overseer-r1` completed. Only `OVERSEER.md` was written. CODE NOT REVIEWED. No live PASS. No sim PASS. The six masters are marked MISSING. Gap-lane 09 does not hold the 435-row table.

The sheet's export names differ from the module. Sheet: `statedCount`, `taggedCount`, `untaggedCount`, `remainingUntagged`, `d229ToHerb`, `holdOut`, `clothesReadingB`, `karaNotMedallionClass`, `moonMedicineReviveSanity`, `chestCoinsVersusAnchor`. Module: `statedItemCount`, `statedTagged`, `statedUntagged`, `statedRemainUntagged`, `holdOutRename`, `oneTimeClothesReading`, `karaMedallionClass`, `moonMedicineException`, `chestCoinsVsAnchor`. R2 was already running when the sheet landed. It was told to add `retagD229`, not `d229ToHerb`. Do not start a second coder to rename until r2 is checked.

## B2-11 coder r2 read 2026-11-11

Coder summary was a fragment: "Let me edit index.js to add the new properties." `retagD229` is `{ id: "D229", tag: "HERB", status: "PROPOSED" }`. The nine status strings are `"PROPOSED"`. `tagRows` is still empty. `test.js` is CommonJS. `node --test` passed 1, failed 0. The file requires `node:test` and does not call `describe` or `it`. Not a live PASS. CODE NOT REVIEWED.

The sheet names are still absent. `kirpanDaggerClass` and `thrownRetrievable` are still booleans, and the sheet requires the string `PROPOSED`. Coder r3 is `part2-wb-b211-coder-r3`. It adds the sheet names and keeps the yes under separate booleans. B2-16 waits.

## B2-11 coder r3 read 2026-11-11

Coder summary was a fragment: "The describe and it need to be imported from node:test." `node --test sim/part2/b2-11-multi-use/test.js` passed 49, failed 0. Not a live PASS. CODE NOT REVIEWED.

Landed: `statedCount` 435, `taggedCount` 301, `untaggedCount` 134, `remainingUntagged` 133, `kirpanDaggerClass` `"PROPOSED"`, `thrownRetrievable` `"PROPOSED"`, `kirpanDaggerClassYes` true, `thrownRetrievableYes` true, `moonMedicineReviveSanity` null. `tagRows` is still empty.

Still absent: `d229ToHerb`, `holdOut`, `clothesReadingB`, `karaNotMedallionClass`, `chestCoinsVersusAnchor`. Coder r4 is `part2-wb-b211-coder-r4`. It adds only those five. B2-16 waits.

## B2-11 coder r4 read 2026-11-11

Coder summary was a fragment: "Now I'll add the five new exports." The five names are on disk. `d229ToHerb`, `holdOut`, `clothesReadingB`, and `karaNotMedallionClass` are `"PROPOSED"`. `chestCoinsVersusAnchor` is null. `tagRows` is still empty. `node --test sim/part2/b2-11-multi-use/test.js` passed 54, failed 0. Not a live PASS. CODE NOT REVIEWED.

## B2-16 start

One NVIDIA coder: `part2-wc-b216-coder-r1` in `sim/part2/b2-16-l-formation`. Overseer `part2-wc-b216-overseer-r1` writes only OVERSEER.md. Sources on disk: gap-lane-19, gap-lane-13, gap-lane-04, gap-lane-08. The mystery-box file, the crafting file, and the TV app file are absent. No spacing number. Merge C1 and merge C9 stay null. Not a live PASS.

## B2-16 coder r1 read 2026-11-11

Coder summary was a fragment: "Let me start by reading the referenced documents." The files were already on disk. `node --test sim/part2/b2-16-l-formation/test.js` passed 30, failed 0. Not a live PASS. CODE NOT REVIEWED. The overseer was still running.

Locked layout is present: box left, shop corner, table right, formation L. Haunt files do not place the table. The TV room is not safe. Shop prices are 50/30/40/60/20. Table channels are 2/1/10/3, total 19. `anchorSpacingNumber` is null. `tableFollowsShopAccess`, `boxFollowsShopAccess`, and `altarInTvRoomByDefault` are null. `secondBoxInTvRoom` is false and `secondBoxConfirm` is null. The 120–180s shop window stays PROPOSED. STATUS claims no sim pass and no live pass.

No next NVIDIA coder was started. B2-16 was the last new branch in the wave table.

B2-16 overseer `part2-wc-b216-overseer-r1` completed. Only `OVERSEER.md` was written. CODE NOT REVIEWED. No live PASS. No sim PASS. The mystery-box file, the crafting file, and the TV app file are marked MISSING.

The sheet's null names differ from the module. Sheet: `tableAccess`, `boxFollowsShop`, `altarInTvRoom`, `secondBoxBanConfirmed`. Module: `tableFollowsShopAccess`, `boxFollowsShopAccess`, `altarInTvRoomByDefault`, `secondBoxConfirm`. All eight are null. No rename coder was started.

## Parallel fix wave 2026-11-11

Part 2 modules B2-01 through B2-17 are on disk. This wave does not restart them. phone/ stays untouched. One NVIDIA coder per folder. Model: OpenCode `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`, variant low, agent build. Claude is unauthenticated. The user asked for the maximum disjoint lanes.

| Lane | Folder | Request |
|---|---|---|
| Phase 0 host gaps | host/ | arph-p0-host-gaps-r1 |
| Shop prices | sim/shop-structure | arph-shop-structure-prices-r1 |
| Party prices | sim/party-economy | arph-party-economy-prices-r1 |
| Merchant prices | sim/merchant-access | arph-merchant-access-prices-r1 |
| Haunt asserts | sim/haunt-math | arph-haunt-math-assert-r1 |
| Weapon asserts | sim/weapon-tier | arph-weapon-tier-assert-r1 |
| Monster refuse | sim/monster-graph | arph-monster-graph-refuse-r1 |

STATUS.json added for b2-13, b2-15, and sim/ceo-steal. simPassClaimed false. livePassClaimed false. Not a live PASS.

Shop structure and party economy were witnessed 2026-11-11. `node --test` on both files passed. Prices are 50/30/40/60/20, status LOCKED. Shop keeps blessing effect and max liquids as DRAFT. Party carry() is unchanged. The party key `blessing_water` was renamed to `blessingWater` to match the shop slot. Not a live PASS.

Merchant, haunt-math, weapon-tier, and monster-graph were witnessed the same day. Merchant shelf prices are LOCKED and `blessingWater` matches the shop slot. Off-class cut and hack time stay OPEN. Haunt-math `console.assert` is now `assert.ok`. Weapon-tier checks live in `test/tierMultiplier.test.mjs`; importing `tierMultiplier.js` no longer asserts. Monster `moveTo` no longer forces Patrol. `sim/monster-graph/test.js` calls `moveTo` on stairs, outside, no-go, and locked. Not a live PASS. The host gap coder was checked after the four sim lanes. `npx tsc` and `node --test test/phase0.test.mjs` from `host/` passed, 2 tests. Those two tests cover the room snapshot strip and safeParse. They do not exercise the audit chain.

Read on the nine gaps: join broadcast strips `frontCameraOptIn`. Genesis `prevHash` is stored as `""`. Tamper updates the payload and leaves the hash. ALL_STOP bumps `socketGeneration` and emits the room's real phase. The five handlers validate before the session check. `POST /party/create` uses `CreateRoomRequestSchema`. `verifyAuditChain` reads every audit row, with no row cap. `incrementPartyGeneration` runs on ALL_STOP and on ALL_READY. RESET still has no socket sender. Not a live PASS. `phone/` was not edited.

## User locks 2026-11-11 evening

Ian said the spear is COM-27. The CEO steals every 2 minutes. Piles scale 3, 6, and 9 coins by the money item picked up. Hand tracking A covers every action except card picking. Card picking is a center-frame ID scan and marks that player as having no motion and a brokie.

`arph-com27-spear-r1` was witnessed. COM-27 is Dory Spear, status LOCKED, needsConfirm false. COM-26 stays Kanabo. A tie does not change damage, tier, or price. `node --test` on `sim/crime-ties/test.js` passed 9. The test title now says needsConfirm false. Not a live PASS.

`arph-hand-card-scan-r1` was witnessed. Hand tracking mode A is locked for a tracked hand and for a missing hand. The missing-hand warning, `silentFallback: false`, and `screenTapAllowed: false` stay. Card pick is `center-frame-id-scan`, with no hand tracking and no screen tap, and that result is `havingNoMotion` and `brokie`. A hand-tracking result is neither. `node --test` on `sim/fail-loud/test.js` passed. Not a live PASS. Hand tracking is not proven on a phone.

`arph-ceo-piles-r1` was witnessed. The CEO steals one pile on positive even minutes. COM-18 is 3, COM-17 is 6, COM-20 is 9. COM-19 and a player with no money item are not stolen from. A pile larger than `heldMoney` is not partially taken. Interest stays 20% of the playing pool on multiples of 5, paid to the CEO only. The denomination of 10 is superseded. `node --test` on `sim/ceo-steal/test.js` is the witness. Not a live PASS. Take-all stays false. Pile map sent to the CEO coder, smallest catalogue payout to largest: COM-18 Jar of Coins 3, COM-17 Birthday Card with Cash 6, COM-20 Satchel 9. COM-19 Credit Card stays debt, not a pile. The 20% interest every 5 minutes was not reopened. Not a live PASS.

## Outline remainder dispatch 2026-11-12

Sections 1 and 2 stay blocked on a Phase 1 live PASS. Phone stays frozen. The Best/Works/No table source `genre-game-pipeline-20261109.md` is not on disk, so that table was not invented. Four disjoint lanes were sent, each with a Grok mini-overseer (`grok-4.7-build-fast`, reasoning medium, OVERSEER.md only) and an NVIDIA coder (OpenCode `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`, variant low, agent build). Isolation shared. Not witnessed yet. Not a live PASS.

| Lane | Folder | Overseer | Coder |
|---|---|---|---|
| Channel progress L8 | sim/channel-progress | arph-channel-progress-overseer-r1 | arph-channel-progress-coder-r1 |
| Bag handles, 14 OPEN | sim/bag-handles | arph-bag-handles-overseer-r1 | arph-bag-handles-coder-r1 |
| Scream-meter flip log | sim/scream-meter | arph-scream-meter-overseer-r1 | arph-scream-meter-coder-r1 |
| Bodycam sheet align | sim/part2/b2-19-bodycam | arph-b219-align-overseer-r2 | arph-b219-align-coder-r1 |

`arph-bag-handles-coder-r1` was witnessed. Fourteen descriptors stay OPEN with `matchedInterior` null. `cosmeticOnly` and `unlockSeparately` are true. Borderline rows flag BI-17 and BI-22 with `assigned` false, and `lookup` does not copy those codes into `matchedInterior`. `node --test` on `sim/bag-handles/test.js` passed 12 after a name-order check was added. `simPassClaimed` and `livePassClaimed` stay false. Not a live PASS. The bag-handles overseer sheet was not part of this witness.

`arph-b219-align-overseer-r2` was witnessed as a sheet append only. [OVERSEER.md](D:\AR-Party-Horror\sim\part2\b2-19-bodycam\OVERSEER.md) still says CODE NOT REVIEWED, then the Round 2 paragraph. `index.js`, `test.js`, and `STATUS.json` were not graded. Not a sim PASS. Not a live PASS. The bodycam coder was not part of this witness.

`arph-bag-handles-overseer-r1` wrote only `sim/bag-handles/OVERSEER.md`. The sheet says CODE NOT REVIEWED and does not grade the JavaScript. It matches the witnessed module: 14 OPEN descriptors, `matchedInterior` null, cosmetic only, unlock separately, BI-17 and BI-22 flagged and not assigned. The variation source files are marked absent. Not a live PASS.

`arph-channel-progress-coder-r1` was witnessed. `progress` emits haptics, sound, and light together at 0.5 and at 1. Before 50% the cue list is empty. A cancelled channel and a duration of 0 emit nothing. `quickDraw` and `screenTapFallback` stay false. Kid haptics are gentle and still include sound and light. `lockedDuration` is 3000 LOCKED for revive and bag-open, and DRAFT with no seconds for any other name. `node --test` on `sim/channel-progress/test.js` passed 14, including an exact-duration check. `simPassClaimed` and `livePassClaimed` stay false. Not a live PASS.

`arph-channel-progress-overseer-r1` wrote only `sim/channel-progress/OVERSEER.md`. The sheet says CODE NOT REVIEWED and does not grade the JavaScript. It records the same L8 contract. `HACK_TIME_S`, interrupt rules, and use-speed stacking stay unpicked. Not a live PASS.

`arph-scream-meter-coder-r1` was witnessed after a head fix. The first suite did not run: `beforeEach` was not imported. Safe steps were also a string range, so a near name such as `S-011` counted as safe. Safe steps are now the eight ids S-01 through S-08. Pre-Haunt does not attract. S-09 and S-10 attract, announce nothing, and append a log row. Kid tier stays Mom only, does not fade, and does not log. `preHauntLength` and `fadeMinutes` stay null. `node --test` on `sim/scream-meter/test.js` passed 10. `simPassClaimed` and `livePassClaimed` stay false. Not a live PASS. `sim/ambient-fade`, `sim/tutorial-scares`, and `sim/noise-event` were not edited.

`arph-scream-meter-overseer-r1` wrote only `sim/scream-meter/OVERSEER.md`. The sheet says CODE NOT REVIEWED and does not grade the JavaScript. Pre-Haunt length, fade minutes, Mom lines, and fade-every-run stay unset. Not a live PASS.

## Next lanes 2026-11-12

Three lanes sent. Not witnessed. Not a live PASS. Phone and host were not given to these coders. Claude stays unauthenticated, so the route stays Grok overseers and NVIDIA coders.

| Lane | Folder | Overseer | Coder |
|---|---|---|---|
| Affinity L2/L3 status | sim/class-locks | arph-affinity-lock-overseer-r1 | arph-affinity-lock-coder-r1 |
| Attack audit row | sim/action-audit | arph-action-audit-overseer-r1 | arph-action-audit-coder-r1 |
| Live evidence form | sim/live-witness | arph-live-witness-overseer-r1 | arph-live-witness-coder-r1 |

`arph-affinity-lock-coder-r1` was witnessed. L2 is +20% LOCKED. L3 is +30% LOCKED. L1 stays +10% LOCKED. L0 stays 0% OPEN. Uses stay 3, 4, 5, 6. Karen, the movement-speed ban, and the 3 second revive were not changed. `node --test` on `sim/class-locks/test.js` passed 28 checks and exits 1 if any check fails. Not a live PASS. The affinity overseer sheet was not part of that coder witness.

`arph-affinity-lock-overseer-r1` wrote only `sim/class-locks/OVERSEER.md`. The sheet says CODE NOT REVIEWED and matches the witnessed module: L1 +10%, L2 +20%, L3 +30%, all LOCKED, L0 OPEN at 0%, uses 3/4/5/6. Not a live PASS.

`arph-action-audit-overseer-r1` wrote only `sim/action-audit/OVERSEER.md`. The sheet says CODE NOT REVIEWED. It locks gun 20, punch 10, spear 20, trident 20, cattle prod 10, bow short 10, sword 20, and axe 20. Cooldown and sanity cost stay null and DRAFT.

The action-audit module was already on disk with that sheet. `node --test` on `sim/action-audit/test.js` passed 16. An unknown action returns OPEN and `damage` null. A payload tamper fails `verify()`. The host audit log was not written. `simPassClaimed` and `livePassClaimed` stay false. Not a live PASS.

`arph-live-witness-overseer-r1` wrote only `sim/live-witness/OVERSEER.md`. The sheet says CODE NOT REVIEWED. A complete form is still not a live PASS. The named APK is `horror-phase01-pixel10-4e9c21f-20261103-v2.apk`, versionCode 2, commit `4e9c21f`. Naming it is not a pass.

VersionCode 3 rebuild, 2026-11-11. Unity 2022.3.62f3 wrote [horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk](D:\AR-Party-Horror\builds\android\horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk). On-disk size 32274102 bytes. `aapt` reports package `com.horror.party.test`, versionCode 3, versionName 3, minSdk 24, targetSdk 34, native-code arm64-v8a, label Horror Test. SHA256 differs from the v2 file. The build log says `BUILD_OK` and `CONFIG` versionCode=3, IL2CPP, ARM64, dev=True, aab=False. Base commit is still `4e9c21f` and the tree was dirty. Not a live PASS. Not installed on a phone.

`arph-live-witness-coder-r1` was witnessed after a head fix. The first form accepted an editor flag, a false cloud-grep, an empty centimeter list, and any APK name. Those now fail the shape. `livePass` stays false even when the v2 shape is complete. `node --test` on `sim/live-witness/test.js` passed 6. Not a live PASS. `phone/` and `host/` were not edited.

`arph-b219-align-coder-r1` was witnessed. The module matches the existing sheet: plan stays PROPOSED, grain is animated and time-seeded, one fullscreen pass, REC HUD is UI, the phone is the camera, fake shake is false, micro-lag target is the weapon, no CG hands and no animated hand mesh, music and blur stay off, desktop chase flags stay off, style and genre tint stay null, AR shake is not verified. `week1Steps` is the seven data rows and every `unityFile` is null. `missing` names the bodycam research report and `visual-style-recording-tv-vending.md` and does not summarize them. `node --test` on `sim/part2/b2-19-bodycam/test.js` passed 7. `simPassClaimed` and `livePassClaimed` stay false. `unityFilesWritten` is 0. Not a live PASS. `phone/` and `host/` were not edited. OVERSEER.md was not rewritten by this witness.
