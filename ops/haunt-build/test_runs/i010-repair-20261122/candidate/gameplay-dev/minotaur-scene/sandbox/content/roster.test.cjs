'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const contentDir = __dirname;
const builder = path.resolve(contentDir, '../../../full-roster-20261121/build-roster.cjs');
const rosterPath = path.join(contentDir, 'full-roster.json');
const verified = require(path.resolve(contentDir, '../../../items-classes-20261121/verified-source-roster.json'));

test('source roster rebuilds with audited family and rule coverage', () => {
  execFileSync(process.execPath, [builder], { stdio: 'ignore' });
  const roster = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
  const ids = roster.items.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(roster.summary.headlineBreakdown, { D: 266, S: 130, E: 66, COM: 84 });
  assert.equal(roster.summary.headlineCount, 546);
  assert.equal(roster.summary.headlineIncludesDropped, 8);
  assert.equal(roster.summary.activeHeadlineIdCount, 538);
  assert.equal(roster.summary.activeHeadlineNamedCount, 535);
  assert.equal(roster.summary.itemRuleRows, 201);
  assert.equal(roster.summary.verifiedItemRuleRows, 93);
  assert.equal(roster.summary.totalDetailedRuleRows, 294);
  assert.equal(roster.items.filter(row => row.rules).length, 294);
  assert.equal(roster.summary.professionBlocks, 100);
  assert.equal(roster.summary.professionTierRows, 300);
  assert.equal(roster.beliefs.length, 26);
  assert.equal(roster.professions.filter(row => !row.scope).length, 100);
  assert.equal(roster.professions.filter(row => row.scope === 'expansion').length, 5);
  for (const id of roster.summary.droppedIds) {
    const row = roster.items.find(item => item.id === id);
    assert.equal(row.designStatus, 'DROPPED');
    assert.equal(row.scope, 'dropped');
    assert.doesNotMatch(row.name, /DROPPED/i);
  }
  for (const id of ['E28', 'E29', 'E30']) assert.equal(roster.items.find(row => row.id === id).name, null);
  assert.equal(roster.items.filter(row => row.scope === 'supplemental').length, 26);
  assert.equal(roster.items.filter(row => row.scope === 'superseded').length, 2);
  assert.equal(roster.items.find(row => row.id === 'D287').name, 'Offering Plate');
  assert.equal(roster.items.find(row => row.id === 'D287').rules.name, 'Offering Plate');
  assert.equal(roster.items.find(row => row.id === 'D287').rules.status, 'SUPERSEDED');
  assert.ok(roster.items.find(row => row.id === 'D270').rules);
  const verifiedRows = verified.itemRows.filter(row => /^D(?:20[1-9]|2[1-8][0-9]|29[0-3])$/.test(row.id));
  assert.equal(verifiedRows.length, 93);
  for (const sourceRow of verifiedRows) {
    const target = roster.items.find(row => row.id === sourceRow.id);
    assert.equal(target.rules.primaryEffect, sourceRow.effect);
    assert.deepEqual(target.rules.source, { file: sourceRow.sourceFile, line: sourceRow.sourceLine });
  }
  assert.equal(roster.items.find(row => row.id === 'D01').rules.primaryEffect, 'Banish — hold up vertical 2s, drive a ghost/demon/spirit out of the room.');
  assert.equal(roster.professions.find(row => row.id === 'profession-61').tiers.length, 3);
  assert.match(roster.professions.find(row => row.id === 'profession-61').tiers[0].effect, /single money denomination per minute automatically/);
  assert.match(roster.unresolvedSourceNotes.find(row => row.name === 'The Block Glock').gaps[0], /do not invent/);
});
