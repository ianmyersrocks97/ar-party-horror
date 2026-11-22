'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run } = require('./haunt-room-plan.cjs');

const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-room-plan-'));
try {
  const candidate = path.join(parent, 'candidate');
  const report = run(candidate);
  assert.equal(report.rooms.length, 2);
  assert.equal(report.roomsIndependent, true);
  assert.equal(report.sourceEvidence.assets.length, 14);
  assert.equal(report.sourceEvidence.inputHashesAllMatch, false);
  assert.ok(report.sourceEvidence.inputs.some(input => input.file.endsWith('content/dressing/storage.cjs') && !input.matches));
  assert.equal(report.sourceEvidence.assetHashesAllMatch, true);
  for (const room of report.rooms) {
    assert.equal(room.objectCount, 12);
    assert.equal(room.originalEightRetainedExactly, true);
    assert.equal(room.readbackMatchesSaved, true);
    assert.equal(room.staleDressingRejected, true);
    assert.equal(room.staleLayoutRejected, true);
    assert.equal(room.invalidDressingRejected, true);
    assert.equal(room.rejectedSavesPreservedBytes, true);
  }
  assert.throws(() => run(candidate), /must not already exist/);
  assert.throws(() => run(path.join(__dirname, '..', 'outside-candidate')), /must be under owned room-plan artifacts/);
  const invalidParent = path.join(parent, 'not-a-directory');
  fs.writeFileSync(invalidParent, 'preserve');
  assert.throws(() => run(path.join(invalidParent, 'candidate')));
  assert.equal(fs.readFileSync(invalidParent, 'utf8'), 'preserve');
  process.stdout.write('room plan rehearsal passed\n');
} finally {
  fs.rmSync(parent, { recursive: true, force: true });
}
