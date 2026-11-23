'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const batch = require('./profession-tiers-batch5.json');
const P = require('./progression.cjs');

const IDS = [76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 96, 98].map(n => `profession-${n}`);
const text = fs.readFileSync(path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8');
function sourceSection(heading) {
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `source heading missing: ${heading}`);
  const next = text.slice(start + heading.length).search(/^## \d+\./m);
  return next < 0 ? text.slice(start) : text.slice(start, start + heading.length + next);
}

// Behavior proofs for implemented tiers: "profession-N:T#" -> () => assertion via runtime helper.
// None of the 57 tiers has a consuming runtime hook yet, so this map is empty by design.
const behavior = {};

test('batch has exactly the 19 assigned professions and 57 tiers', () => {
  assert.deepEqual(batch.professions.map(p => p.id), IDS);
  assert.equal(batch.professions.reduce((n, p) => n + p.tiers.length, 0), 57);
  for (const p of batch.professions) assert.deepEqual(p.tiers.map(t => t.tier), [1, 2, 3], p.id);
});

test('hashes match source sections and sourceText is verbatim inside them', () => {
  for (const p of batch.professions) {
    const section = sourceSection(p.source.heading);
    assert.equal(crypto.createHash('sha256').update(section, 'utf8').digest('hex'), p.source.sha256, p.id);
    for (const t of p.tiers) assert.ok(section.includes(t.sourceText), `${p.id} T${t.tier}`);
  }
});

test('implemented tiers are proven through runtime helpers with source values', () => {
  const implemented = batch.professions.flatMap(p => p.tiers.filter(t => t.status === 'implemented').map(t => `${p.id}:T${t.tier}`));
  assert.deepEqual(implemented.sort(), Object.keys(behavior).sort());
  for (const key of implemented) behavior[key](P);
});

test('every non-implemented tier names its missing hook; no tier fakes support', () => {
  for (const p of batch.professions) for (const t of p.tiers) {
    if (t.status === 'implemented') continue;
    assert.ok(['PENDING_DEPENDENCY', 'SPEC_BLOCKED'].includes(t.status), `${p.id} T${t.tier}`);
    assert.ok(Array.isArray(t.requires) && t.requires.length && t.requires.every(r => typeof r === 'string' && r), `${p.id} T${t.tier} requires`);
    assert.equal(P.tierSupport(p.id, t.tier).status, t.status);
    assert.throws(() => P.modifier(p.id, t.tier, Object.keys(t.effects)[0]), /not available/);
  }
});

test('faith leader stays pending on the unwired teammate hold consumer', () => {
  const p = batch.professions.find(x => x.id === 'profession-91');
  for (const t of p.tiers) assert.deepEqual(t.requires, ['teammate hold consumer (profession-faith-leader.cjs under review)']);
});

test('profession registry loads with batch 5 and no duplicates', () => {
  const reg = require('./profession-registry.cjs');
  const ids = reg.professions.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of IDS) assert.ok(ids.includes(id), id);
});
