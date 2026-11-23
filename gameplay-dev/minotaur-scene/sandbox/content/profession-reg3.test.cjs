'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const batch = require('./profession-tiers-batch3.json');

const IDS = [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 40, 41, 42, 43, 44, 45].map(n => `profession-${n}`);

function sourceSection(heading) {
  const text = fs.readFileSync(path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8');
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `source heading missing: ${heading}`);
  const next = text.slice(start + heading.length).search(/^## \d+\./m);
  return next < 0 ? text.slice(start) : text.slice(start, start + heading.length + next);
}

test('P-REG-3 batch has exactly the 16 assigned professions and 48 tiers', () => {
  assert.deepEqual(batch.professions.map(p => p.id), IDS);
  assert.equal(batch.professions.reduce((n, p) => n + p.tiers.length, 0), 48);
  for (const p of batch.professions) assert.deepEqual(p.tiers.map(t => t.tier), [1, 2, 3]);
});

test('hashes match source sections and sourceText is verbatim', () => {
  for (const p of batch.professions) {
    const section = sourceSection(p.source.heading);
    assert.equal(crypto.createHash('sha256').update(section, 'utf8').digest('hex'), p.source.sha256, p.id);
    for (const t of p.tiers) assert.ok(section.includes(t.sourceText), `${p.id} T${t.tier} sourceText`);
  }
});

test('no tier is claimed implemented without a runtime behavior assertion; others declare requires', () => {
  // No runtime consumer exists for any P-REG-3 effect key yet, so none may be implemented.
  for (const p of batch.professions) {
    for (const t of p.tiers) {
      assert.ok(['PENDING_DEPENDENCY', 'SPEC_BLOCKED'].includes(t.status), `${p.id} T${t.tier} ${t.status}`);
      assert.ok(Array.isArray(t.requires) && t.requires.length > 0 && t.requires.every(r => r.trim()), `${p.id} T${t.tier} requires`);
      assert.ok(Object.keys(t.effects).length > 0, `${p.id} T${t.tier} effects`);
    }
  }
});

test('profession-registry loads with these 16 registered and no duplicates', () => {
  const registry = require('./profession-registry.cjs');
  const ids = registry.professions.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of IDS) assert.ok(ids.includes(id), id);
});
