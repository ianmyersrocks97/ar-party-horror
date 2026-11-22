'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('./campaign-lifecycle.cjs');
const definitionId = 'campaign.tribute-is-due.draft';
const reporters = {
  prep: C.createPhaseReporter(definitionId, 'PREP', e => e?.pass === 'prep'),
  r1: C.createPhaseReporter(definitionId, 'R1', e => e?.pass === 'r1'),
  r2: C.createPhaseReporter(definitionId, 'R2', e => e?.pass === 'r2'),
  r3: C.createPhaseReporter(definitionId, 'R3', e => e?.pass === 'r3'),
  dev: C.createPhaseReporter(definitionId, 'DEV_FINALE', e => e?.pass === 'dev'),
  failPrep: C.createPhaseReporter(definitionId, 'PREP', e => e?.failure === true)
};
function initial(mode = 'PROGRESSIVE', options = {}) {
  return C.createCampaign(definitionId, mode, {
    runId: options.runId || 'run-1', hostActorId: 'host', partyAtStart: ['host', 'guest'],
    seed: options.seed ?? 42, now: options.now ?? 10, layoutId: options.layoutId || 'room-a',
    initialPerHauntState: options.initialPerHauntState || { tattooPool: { host: 10 }, discoveries: ['item-a'], coins: 5 }
  });
}
function completeRun(mode = 'PROGRESSIVE', layoutId = 'room-a') {
  const trace = [
    { type: 'phase', reporter: 'prep', evidence: { pass: 'prep' }, now: 20 },
    { type: 'phase', reporter: 'r1', evidence: { pass: 'r1' }, now: 30 },
    { type: 'breather', actorId: 'host', now: 100000 },
    { type: 'phase', reporter: 'r2', evidence: { pass: 'r2' }, now: 100010 },
    { type: 'breather', actorId: 'host', now: 200000 },
    { type: 'phase', reporter: 'r3', evidence: { pass: 'r3' }, now: 200010 },
    { type: 'debrief', now: 200020 }
  ];
  return { trace, result: C.replayCampaign(initial(mode, { layoutId }), trace, reporters) };
}

test('campaign follows ordered Prep/R1/breather/R2/breather/R3/Debrief path and records source hashes', () => {
  const { result } = completeRun();
  assert.equal(result.phase, 'COMPLETE');
  assert.equal(result.runId, 'run-1');
  assert.equal(result.phaseId, 'run-1:COMPLETE');
  assert.deepEqual(result.completedRounds.map(x => x.round), [1, 2, 3]);
  assert.ok(result.completedRounds.every(x => x.sourceHashes.every(h => /^[A-F0-9]{64}$/.test(h.sha256))));
  assert.equal(result.debriefReceipt.eligibleProgressive, true);
  assert.equal(result.debriefReceipt.completedRounds.length, 3);
  assert.deepEqual(result.debriefReceipt.awards, { xp: null, earnedCurrency: null });
  assert.equal(result.processedReceiptIds.length, 1);
  assert.equal(result.pendingOutcome, null);
});

test('round completion requires the active handler capability and a passed source predicate', () => {
  const s = initial();
  assert.throws(() => C.reportPhaseOutcome(s, {}, { pass: 'prep' }, 20), /registered content-handler/);
  assert.throws(() => C.reportPhaseOutcome(s, reporters.r1, { pass: 'r1' }, 20), /does not own/);
  assert.throws(() => C.reportPhaseOutcome(s, reporters.prep, { pass: 'wrong' }, 20), /predicate was not satisfied/);
  assert.equal(s.phase, 'PREP');
  assert.deepEqual(s.completedRounds, []);
});

test('per-haunt state persists while per-round state resets only on next round start', () => {
  let s = C.reportPhaseOutcome(initial(), reporters.prep, { pass: 'prep' }, 20);
  s.perRoundState.effects.streamerPaid = true;
  s.perHauntState.athleteRecovery = { host: true };
  const r1Key = s.roundKey;
  const r1PhaseId = s.phaseId;
  s = C.reportPhaseOutcome(s, reporters.r1, { pass: 'r1' }, 30);
  assert.equal(s.phase, 'BREATHER_1');
  assert.equal(s.runId, 'run-1');
  assert.equal(s.phaseId, 'run-1:BREATHER_1');
  assert.equal(s.perRoundState.effects.streamerPaid, true);
  assert.equal(s.perHauntState.tattooPool.host, 10);
  s = C.advanceBreather(s, { actorId: 'host', now: 99999 });
  assert.equal(s.phase, 'R2');
  assert.equal(s.phaseId, 'run-1:R2');
  assert.notEqual(s.phaseId, r1PhaseId);
  assert.notEqual(s.roundKey, r1Key);
  assert.deepEqual(s.perRoundState.effects, {});
  assert.equal(s.perHauntState.athleteRecovery.host, true);
  assert.equal(s.perHauntState.coins, 5);
});

test('breather is host-advanced with no invented duration endpoint', () => {
  let s = C.reportPhaseOutcome(C.reportPhaseOutcome(initial(), reporters.prep, { pass: 'prep' }, 20), reporters.r1, { pass: 'r1' }, 30);
  assert.equal(s.phase, 'BREATHER_1');
  assert.throws(() => C.advanceBreather(s, { actorId: 'guest', now: 30 }), /Only the host/);
  s = C.advanceBreather(s, { actorId: 'host', now: 900000 });
  assert.equal(s.phase, 'R2');
  assert.equal(C.definitions[0].parameters.breatherDurationMs.value, null);
  assert.match(C.definitions[0].parameters.breatherDurationMs.status, /SPEC_BLOCKED/);
});

test('progressive receipt is once-only; one-shot and DEV finale cannot earn it', () => {
  const progressive = completeRun().result;
  const duplicate = C.finishDebrief(progressive, 300000);
  assert.equal(duplicate.debriefReceipt.receiptId, progressive.debriefReceipt.receiptId);
  assert.equal(duplicate.processedReceiptIds.length, 1);

  const oneShot = completeRun('ONE_SHOT').result;
  assert.equal(oneShot.phase, 'COMPLETE');
  assert.equal(oneShot.debriefReceipt, null);
  assert.deepEqual(oneShot.processedReceiptIds, []);

  let dev = initial('DEV_FINALE');
  dev = C.reportPhaseOutcome(dev, reporters.dev, { pass: 'dev' }, 11);
  assert.equal(dev.phase, 'COMPLETE');
  assert.equal(dev.completionKind, 'DEV_FINALE');
  assert.equal(dev.completedRounds.length, 0);
  assert.equal(dev.debriefReceipt, null);
  assert.deepEqual(dev.processedReceiptIds, []);
  assert.equal(C.finishDebrief(dev, 12).debriefReceipt, null);
});

test('ALL-STOP and handler failure clear temporary/per-round state and produce no receipt', () => {
  let stopped = C.reportPhaseOutcome(initial(), reporters.prep, { pass: 'prep' }, 20);
  stopped.temporaryEffects.push({ type: 'round-only' });
  stopped.perRoundState.effects.light = true;
  stopped = C.allStop(stopped, 'guest', 21);
  assert.equal(stopped.phase, 'STOPPED');
  assert.deepEqual(stopped.temporaryEffects, []);
  assert.deepEqual(stopped.perRoundState.effects, {});
  assert.equal(stopped.perHauntState.tattooPool.host, 10);
  assert.equal(stopped.debriefReceipt, null);
  assert.throws(() => C.allStop(stopped, 'host', 22), /already terminal/);

  const failed = C.failCampaign(initial(), reporters.failPrep, { failure: true, reason: 'source-backed' }, 22);
  assert.equal(failed.phase, 'FAILED');
  assert.equal(failed.failure.reason, 'source-backed');
  assert.equal(failed.debriefReceipt, null);
});

test('snapshot restore validates schema, phase order, source identity and JSON safety', () => {
  const good = C.reportPhaseOutcome(initial(), reporters.prep, { pass: 'prep' }, 20);
  assert.equal(good.phaseId, 'run-1:R1');
  const restored = C.restoreCampaign(C.serializeCampaign(good));
  assert.deepEqual(restored, good);
  const badOrder = { ...good, completedRounds: [{ round: 2, sourceHashes: [C.definitions[0].roundSourceRefs.R1[0]] }] };
  assert.throws(() => C.restoreCampaign(badOrder), /round order/);
  assert.throws(() => C.restoreCampaign({ ...good, sourceHauntName: 'invented' }), /source identity/);
  assert.throws(() => C.restoreCampaign({ ...good, surprise: true }), /unknown or missing/);
  assert.throws(() => C.restoreCampaign({ ...good, phaseId: 'run-1:R2' }), /phase id/);
  assert.throws(() => C.serializeCampaign({ ...good, perHauntState: { bad: Number.NaN } }), /Invalid campaign snapshot/);
  const completed = completeRun().result;
  const falsified = structuredClone(completed);
  falsified.completedRounds[0].sourceHashes[0].sha256 = 'A'.repeat(64);
  assert.throws(() => C.restoreCampaign(falsified), /source hashes do not match/);
});

test('seeded replay is deterministic across two room identifiers and advances only through named handlers', () => {
  const { trace, result } = completeRun();
  const otherLayout = C.replayCampaign(initial('PROGRESSIVE', { runId: 'run-1', layoutId: 'room-b' }), trace, reporters);
  assert.equal(otherLayout.layoutId, 'room-b');
  assert.deepEqual(otherLayout.completedRounds, result.completedRounds);
  assert.deepEqual(otherLayout.debriefReceipt, result.debriefReceipt);
  const a = initial('PROGRESSIVE', { seed: 123 }), b = initial('PROGRESSIVE', { seed: 123 });
  assert.equal(C.nextRandom(a), C.nextRandom(b));
  assert.equal(a.rngState, b.rngState);
  assert.throws(() => C.reportPhaseOutcome(result, reporters.r3, { pass: 'r3' }, 200030), /does not own/);
});
