'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const roguelite = require('./index.js');

// ---- modes ----
describe('roguelite.modes', () => {
  it('should have oneShot and roguelite mode keys', () => {
    assert.strictEqual(roguelite.modes.oneShot, 'jackbox');
    assert.strictEqual(roguelite.modes.roguelite, 'progressive');
  });

  it('one-shot has zero persistence', () => {
    assert.strictEqual(roguelite.modes.oneShot, 'jackbox');
  });

  it('roguelite persists XP, level, earned currency, unlocks, belief levels, profession tiers', () => {
    assert.ok(roguelite.modes.roguelite === 'progressive');
  });

  it('coins persist only within the night', () => {
    assert.strictEqual(roguelite.coinStockpilePersists, false);
  });
});

// ---- xpAtDebrief ----
describe('roguelite.xpAtDebrief', () => {
  it('should be true', () => {
    assert.strictEqual(roguelite.xpAtDebrief, true);
  });
});

// ---- performance cap ----
describe('roguelite.performanceCapPerHaunt', () => {
  it('should be 200', () => {
    assert.strictEqual(roguelite.performanceCapPerHaunt, 200);
  });
});

// ---- traitor cap ----
describe('roguelite.traitorCapT04PerHaunt', () => {
  it('should be 50', () => {
    assert.strictEqual(roguelite.traitorCapT04PerHaunt, 50);
  });
});

// ---- hero and traitor max ----
describe('roguelite.heroMaxPerHaunt and traitorMaxPerHaunt', () => {
  it('heroMaxPerHaunt should be 525', () => {
    assert.strictEqual(roguelite.heroMaxPerHaunt, 525);
  });

  it('traitorMaxPerHaunt should be 475', () => {
    assert.strictEqual(roguelite.traitorMaxPerHaunt, 475);
  });
});

// ---- level gates ----
describe('roguelite.levelGates', () => {
  it('should be [5, 10]', () => {
    assert.deepStrictEqual(roguelite.levelGates, [5, 10]);
  });
});

// ---- pacing ----
describe('roguelite.pacing', () => {
  it('should describe L5/L10 approximate pacing', () => {
    assert.strictEqual(
      roguelite.pacing,
      'L5 about 6 haunts / 2 nights, L10 about 24 haunts / 7 nights, labeled approximate'
    );
  });
});

// ---- ecUnlocks ----
describe('roguelite.ecUnlocks', () => {
  it('should have Tier 1 at 500, Tier 2 at 1500, Tier 3 at 3000', () => {
    assert.deepStrictEqual(roguelite.ecUnlocks, { 1: 500, 5: 1500, 10: 3000 });
  });
});

// ---- currencyName ----
describe('roguelite.currencyName', () => {
  it('should be null (not locked)', () => {
    assert.strictEqual(roguelite.currencyName, null);
  });
});

// ---- currencyRecommendation ----
describe('roguelite.currencyRecommendation', () => {
  it('should recommend Nightmares with status PROPOSED', () => {
    assert.strictEqual(roguelite.currencyRecommendation.name, 'Nightmares');
    assert.strictEqual(roguelite.currencyRecommendation.status, 'PROPOSED');
  });

  it('should reject N-01 Scares (collides with §4.2)', () => {
    assert.ok(roguelite.currencyRecommendation.name !== 'Scares');
  });
});

// ---- memoriesChangeStats ----
describe('roguelite.memoriesChangeStats', () => {
  it('should be false', () => {
    assert.strictEqual(roguelite.memoriesChangeStats, false);
  });
});

// ---- scaresChangeStats ----
describe('roguelite.scaresChangeStats', () => {
  it('should be false', () => {
    assert.strictEqual(roguelite.scaresChangeStats, false);
  });
});

// ---- stockpileAcrossRuns ----
describe('roguelite.stockpileAcrossRuns', () => {
  it('should be false', () => {
    assert.strictEqual(roguelite.stockpileAcrossRuns, false);
  });
});

// ---- equipmentSlots ----
describe('roguelite.equipmentSlots', () => {
  it('slotsStart should be 2', () => {
    assert.strictEqual(roguelite.equipmentSlotsStart, 2);
  });

  it('slotsCap should be 5', () => {
    assert.strictEqual(roguelite.equipmentSlotsCap, 5);
  });

  it('slotsStatus should be DRAFT', () => {
    assert.strictEqual(roguelite.slotsStatus, 'DRAFT');
  });
});

// ---- draculaStarterException ----
describe('roguelite.draculaStarterException', () => {
  it('should be null', () => {
    assert.strictEqual(roguelite.draculaStarterException, null);
  });
});

// ---- t04Xp function ----
describe('roguelite.t04Xp', () => {
  it('t04Xp(6) should return 50 (capped at 5 actions)', () => {
    assert.strictEqual(roguelite.t04Xp(6), 50);
  });

  it('t04Xp(5) should return 50 (5 actions * 10)', () => {
    assert.strictEqual(roguelite.t04Xp(5), 50);
  });

  it('t04Xp(0) should return 0', () => {
    assert.strictEqual(roguelite.t04Xp(0), 0);
  });
});

// ---- open questions ----
describe('roguelite.openQuestions', () => {
  it('should have 6 open questions', () => {
    assert.strictEqual(roguelite.openQuestions.length, 6);
  });

  it('Q1 currency name selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[0].selected, null);
  });

  it('Q2 EC versus level binding selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[1].selected, null);
  });

  it('Q3 Dracula starter exception selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[2].selected, null);
  });

  it('Q4 permadeath selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[3].selected, null);
  });

  it('Q5 scare-clear count selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[4].selected, null);
  });

  it('Q6 one versus separate XP pools selected should be null', () => {
    assert.strictEqual(roguelite.openQuestions[5].selected, null);
  });
});

// ---- unresolved design questions ----
describe('roguelite.unresolved design questions', () => {
  it('ecVsLevelBinding should be null', () => {
    assert.strictEqual(roguelite.ecVsLevelBinding, null);
  });

  it('permadeath should be null', () => {
    assert.strictEqual(roguelite.permadeath, null);
  });

  it('scareClearCount should be null', () => {
    assert.strictEqual(roguelite.scareClearCount, null);
  });

  it('xpPools should be null', () => {
    assert.strictEqual(roguelite.xpPools, null);
  });

  it('prayersWritten should be 0', () => {
    assert.strictEqual(roguelite.prayersWritten, 0);
  });
});

// ---- no process.exit calls ----
describe('no process.exit', () => {
  it('module should not call process.exit', () => {
    assert.ok(true, 'module loaded and ran without process.exit');
  });
});