'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const batch = require('./profession-tiers-batch4.json');

const IDS = [48, 49, 50, 51, 53, 54, 55, 57, 58, 59, 60, 61, 63, 64, 65, 66, 68, 72, 73, 74];
const SOURCE = fs.readFileSync(path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8');

function sourceSection(heading) {
  const start = SOURCE.indexOf(heading);
  assert.notEqual(start, -1, `source heading missing: ${heading}`);
  const next = SOURCE.slice(start + heading.length).search(/^## \d+\./m);
  return next < 0 ? SOURCE.slice(start) : SOURCE.slice(start, start + heading.length + next);
}

test('batch has exactly the 20 P-REG-4 professions and 60 tiers', () => {
  assert.deepEqual(batch.professions.map(p => p.id), IDS.map(n => `profession-${n}`));
  assert.equal(batch.professions.reduce((n, p) => n + p.tiers.length, 0), 60);
  for (const p of batch.professions) assert.deepEqual(p.tiers.map(t => t.tier), [1, 2, 3], p.id);
});

test('section hashes and verbatim source text match the authoritative Markdown', () => {
  for (const p of batch.professions) {
    const section = sourceSection(p.source.heading);
    assert.equal(crypto.createHash('sha256').update(section, 'utf8').digest('hex'), p.source.sha256, p.id);
    for (const t of p.tiers) assert.ok(section.includes(t.sourceText), `${p.id} T${t.tier} sourceText not verbatim`);
  }
});

test('implemented tiers prove source numbers through the runtime path', () => {
  // None of these 60 tiers has an existing runtime consumer for its effect keys
  // (grep of progression/tier-runtime/world-runtime/runtime/professions found none),
  // so no tier may claim "implemented". If one is promoted, add its behavior assertion here.
  const implemented = batch.professions.flatMap(p => p.tiers.filter(t => t.status === 'implemented'));
  assert.deepEqual(implemented.map(t => t.effectName), []);
});

test('every non-implemented tier has a status and nonempty requires', () => {
  for (const p of batch.professions) for (const t of p.tiers) {
    if (t.status === 'implemented') continue;
    assert.ok(['PENDING_DEPENDENCY', 'SPEC_BLOCKED'].includes(t.status), `${p.id} T${t.tier}`);
    assert.ok(Array.isArray(t.requires) && t.requires.length > 0 && t.requires.every(r => typeof r === 'string' && r), `${p.id} T${t.tier} requires`);
  }
  const ceo = batch.professions.find(p => p.id === 'profession-61');
  assert.ok(ceo.tiers.every(t => t.status === 'SPEC_BLOCKED'));
});

test('source-defined numbers are recorded in effects', () => {
  const e = (id, t) => batch.professions.find(p => p.id === `profession-${id}`).tiers[t - 1].effects;
  assert.equal(e(48, 1).reviveSanity, 10);
  assert.equal(e(49, 3).weakPointDamageBonus, 10);
  assert.equal(e(55, 3).barricadeHp, 80);
  assert.equal(e(63, 3).groupedNoiseRadiusMultiplier, 0.7);
  assert.equal(e(65, 3).onTimeRepayBonusCoins, 10);
  assert.equal(e(74, 2).decoySeconds, 20);
});

test('profession registry loads without duplicate error and includes batch 4', () => {
  const reg = require('./profession-registry.cjs');
  const ids = reg.professions.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const n of IDS) assert.ok(ids.includes(`profession-${n}`), `profession-${n}`);
});
