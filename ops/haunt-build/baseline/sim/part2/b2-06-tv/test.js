const assert = require('node:assert/strict');
const facts = require('./index.js');

const ok = (actual, expected, msg) => {
  assert.strictEqual(actual, expected, msg);
};

const okNull = (actual, msg) => {
  assert.strictEqual(actual, null, msg);
};

// --- Locked game facts ---

// 1. tvInOneOfThreeRoomsOrStartingHall true
ok(facts.tvInOneOfThreeRoomsOrStartingHall, true, 'tvInOneOfThreeRoomsOrStartingHall should be true');

// 2. tvRoomSafeByDefault false
ok(facts.tvRoomSafeByDefault, false, 'tvRoomSafeByDefault should be false');

// 3. anchors: mysteryBox "left", shop "corner", craftingTable "right", formation "L", layoutLocked true
ok(facts.anchors.mysteryBox, 'left', 'anchors.mysteryBox should be left');
ok(facts.anchors.shop, 'corner', 'anchors.shop should be corner');
ok(facts.anchors.craftingTable, 'right', 'anchors.craftingTable should be right');
ok(facts.anchors.formation, 'L', 'anchors.formation should be L');
ok(facts.anchors.layoutLocked, true, 'anchors.layoutLocked should be true');

// 4. reelLayout "sideBySideVertical", reelLayoutLocked true
ok(facts.reelLayout, 'sideBySideVertical', 'reelLayout should be sideBySideVertical');
ok(facts.reelLayoutLocked, true, 'reelLayoutLocked should be true');

// 5. optOutShowsFace false. optOutAudioOnly true. optOutFace null
ok(facts.optOutShowsFace, false, 'optOutShowsFace should be false');
ok(facts.optOutAudioOnly, true, 'optOutAudioOnly should be true');
okNull(facts.optOutFace, 'optOutFace should be null');

// 6. captureWindows: eventBeforeSec 3, eventAfterSec 5, deathBeforeSec 5, deathAfterSec 5, peakVolumeWindowSec 8, scarePeak "tagOnly"
ok(facts.captureWindows.eventBeforeSec, 3, 'captureWindows.eventBeforeSec should be 3');
ok(facts.captureWindows.eventAfterSec, 5, 'captureWindows.eventAfterSec should be 5');
ok(facts.captureWindows.deathBeforeSec, 5, 'captureWindows.deathBeforeSec should be 5');
ok(facts.captureWindows.deathAfterSec, 5, 'captureWindows.deathAfterSec should be 5');
ok(facts.captureWindows.peakVolumeWindowSec, 8, 'captureWindows.peakVolumeWindowSec should be 8');
ok(facts.captureWindows.scarePeak, 'tagOnly', 'captureWindows.scarePeak should be tagOnly');

// 7. deathReelSlice null
okNull(facts.deathReelSlice, 'deathReelSlice should be null');

// 8. shopSlots 5. shopPrices necklace 50, blessingWater 30, sound 40, weapon 60, healing 20. pricesLocked true
ok(facts.shopSlots, 5, 'shopSlots should be 5');
ok(facts.shopPrices.necklace, 50, 'shopPrices.necklace should be 50');
ok(facts.shopPrices.blessingWater, 30, 'shopPrices.blessingWater should be 30');
ok(facts.shopPrices.sound, 40, 'shopPrices.sound should be 40');
ok(facts.shopPrices.weapon, 60, 'shopPrices.weapon should be 60');
ok(facts.shopPrices.healing, 20, 'shopPrices.healing should be 20');
ok(facts.pricesLocked, true, 'pricesLocked should be true');

// 9. coinsPersistOnlyWithinNight true
ok(facts.coinsPersistOnlyWithinNight, true, 'coinsPersistOnlyWithinNight should be true');

// 10. allStopOverlayEveryState true
ok(facts.allStopOverlayEveryState, true, 'allStopOverlayEveryState should be true');

// 11. allStopPhoneBoundSec 2
ok(facts.allStopPhoneBoundSec, 2, 'allStopPhoneBoundSec should be 2');

// 12. tvIsAllStopSource null
okNull(facts.tvIsAllStopSource, 'tvIsAllStopSource should be null');

// 13. allStopClearOwner null
okNull(facts.allStopClearOwner, 'allStopClearOwner should be null');

// 14. xpAtDebrief true
ok(facts.xpAtDebrief, true, 'xpAtDebrief should be true');

// 15. tvRoundEndXpAward null
okNull(facts.tvRoundEndXpAward, 'tvRoundEndXpAward should be null');

// 16. syncDelaySec 30 with syncDelayStatus "PROPOSED"
ok(facts.syncDelaySec, 30, 'syncDelaySec should be 30');
ok(facts.syncDelayStatus, 'PROPOSED', 'syncDelayStatus should be PROPOSED');

// 17. reelSectionCapSec 100 with reelSectionCapStatus "PROPOSED"
ok(facts.reelSectionCapSec, 100, 'reelSectionCapSec should be 100');
ok(facts.reelSectionCapStatus, 'PROPOSED', 'reelSectionCapStatus should be PROPOSED');

// 18. tableAccess null
okNull(facts.tableAccess, 'tableAccess should be null');

// 19. boxMidRoundAccess null
okNull(facts.boxMidRoundAccess, 'boxMidRoundAccess should be null');

// 20. storageLocal true, lanSyncAfterRound true, deleteAfterNight true
ok(facts.storageLocal, true, 'storageLocal should be true');
ok(facts.lanSyncAfterRound, true, 'lanSyncAfterRound should be true');
ok(facts.deleteAfterNight, true, 'deleteAfterNight should be true');

// 21. noSecretRecording true
ok(facts.noSecretRecording, true, 'noSecretRecording should be true');

// 22. noLiveGps true
ok(facts.noLiveGps, true, 'noLiveGps should be true');

// 23. mysteryBoxCost 40 with mysteryBoxCostStatus "PROPOSED". Do not write a 75-row pool.
ok(facts.mysteryBoxCost, 40, 'mysteryBoxCost should be 40');
ok(facts.mysteryBoxCostStatus, 'PROPOSED', 'mysteryBoxCostStatus should be PROPOSED');

// 24. platform null
okNull(facts.platform, 'platform should be null');

// 25. screamMeterLayout null
okNull(facts.screamMeterLayout, 'screamMeterLayout should be null');

// 26. hostMaySkipReel null
okNull(facts.hostMaySkipReel, 'hostMaySkipReel should be null');

// 27. alienLines [] and alienLinesStatus "PROPOSED". Do not invent alien dialogue.
ok(Array.isArray(facts.alienLines), true, 'alienLines should be an array');
ok(facts.alienLines.length, 0, 'alienLines should be empty');
ok(facts.alienLinesStatus, 'PROPOSED', 'alienLinesStatus should be PROPOSED');

// 28. simPassClaimed false and livePassClaimed false inside STATUS.json, not as locked game facts.
ok(facts.simPassClaimed, false, 'simPassClaimed should be false');
ok(facts.livePassClaimed, false, 'livePassClaimed should be false');

// 29. State order LOBBY, DASHBOARD, REEL, SHOP, NIGHT END stays PROPOSED. Do not lock it.
okDeep(facts.stateOrder, ['LOBBY', 'DASHBOARD', 'REEL', 'SHOP', 'NIGHT END'], 'stateOrder should be [LOBBY, DASHBOARD, REEL, SHOP, NIGHT END]');

function okDeep(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
}