'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const ROOT = 'C:/AR-Party-Horror';
const dir = path.join(ROOT, 'gameplay-dev/minotaur-scene/sandbox/content');
const { ContentRuntime } = require(path.join(dir, 'runtime.cjs'));
const C = require(path.join(dir, 'catalog.cjs'));
const P = require(path.join(dir, 'progression.cjs'));
const S = require(path.join(dir, 'storage.cjs'));
const Faith = require(path.join(dir, 'profession-faith-leader-runtime.cjs'));
const Module = require(path.join(dir, 'profession-faith-leader.cjs'));
const Checkpoint = require(path.join(dir, 'session-checkpoints.cjs'));
const Room = require(path.join(dir, '../contract.cjs'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'ops/haunt-build/test_runs/p010-root-repair-20261128/recheck-candidate-v2.json')));
const hashes = () => Object.fromEntries(Object.keys(manifest.files).map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex')]));
assert.deepEqual(hashes(), manifest.files, 'candidate must match frozen manifest');
const row = fs.readFileSync(path.join(ROOT, 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8').split(/\r?\n/)[1080];
assert.equal(crypto.createHash('sha256').update(row).digest('hex'), '73bf77df239d2fbfea5aff8e7aacf4df99920006356dd4f676f34efb941bb7ae');
console.log(JSON.stringify({ kind: 'frozen-candidate', hashes: hashes(), sourceRow: row }));
const results = [];
function probe(name, fn) {
  try { const evidence = fn(); results.push({ name, status: 'observed', evidence }); }
  catch (e) { results.push({ name, status: 'probe-error', error: e.stack }); process.exitCode = 1; }
  console.log(JSON.stringify(results.at(-1)));
}
function error(fn) { try { fn(); return null; } catch (e) { return e.message; } }
function rig(tier = 1, room = Room.layouts[0]) {
  let at = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => at });
  for (const id of ['a', 'b', 'c']) rt.join(id);
  const cmd = (type, payload = {}, commandId = `cmd-${++serial}`, actor = 'a') => ({ actor, commandId, generation: rt.state.generation, type, payload });
  const send = (type, payload, id, actor) => rt.command(cmd(type, payload, id, actor));
  // Catalog selection/profile-level use real commands. Unpublished tiers use
  // the real progression primitive and an explicit selected-tier fixture,
  // matching the bounded candidate tests; UI/tier publication is out of scope.
  send('class', { classId: 'profession-91' });
  send('profile-level', { level: 10 });
  for (let n = 2; n <= tier; n++) rt.state.players.a.progression = P.unlockTier(rt.state.players.a.progression, 'profession-91', n);
  send('start', { scenarioId: rt.state.scenarioId });
  rt.state.players.a.professionTier = tier;
  rt.state.players.b.sanity = 40;
  const h = { holdId: 'hold-1', seq: 1 };
  const begin = (target = 'b', hold = h, id = 'begin') => send('begin', { role: `pastoral-care:${target}`, ...hold }, id);
  const advance = end => { while (at < end) { at = Math.min(end, at + 1000); send('renew', h); } };
  return { rt, cmd, send, begin, advance, h, set: value => { at = value; }, get now() { return at; },
    complete() { begin(); advance(4000); send('confirm', h, 'paid'); },
    entry() { return { runtime: rt, opened: 1000, tokens: new Map(['a', 'b', 'c'].map((actor, i) => [String(i + 1).repeat(48), { actor, epoch: 1, lastSeen: at }])) }; } };
}
assert.equal(C.professions.some(p => p.id === 'profession-91'), false);
const fixture = { ...P.DATA.professions.find(p => p.id === 'profession-91'), availableTiers: [1, 2, 3] };
C.professions.push(fixture);
try {
  probe('invalid self-target begin native cleanup', () => {
    const x = rig(); const failure = error(() => x.begin('a'));
    assert.ok(failure); assert.equal(x.rt.state.players.b.sanity, 40);
    const after = structuredClone(x.rt.state.objective.holds);
    const retryFailure = error(() => x.begin('b', x.h, 'valid-same-seq'));
    const freshFailure = error(() => x.begin('b', { holdId: 'fresh', seq: 2 }, 'valid-fresh'));
    return { failure, holdsAfterRejection: after, watermarkAfterRejection: 1, watermarkAfterFresh: x.rt.inputWatermarks.a, beginLedgered: x.rt.seen.has('a:begin'), retryFailure, freshFailure };
  });
  probe('invalid foreign-room begin native cleanup', () => {
    const x = rig(); x.rt.state.players.b.physicalRoomId = 'foreign';
    const failure = error(() => x.begin());
    return { failure, holdsAfterRejection: structuredClone(x.rt.state.objective.holds), watermark: x.rt.inputWatermarks.a, receipts: x.rt.state.professionFaithLeader?.receipts };
  });
  probe('canonical same-anchor alias through real native command', () => {
    let found;
    for (const room of Room.layouts) for (const from of C.roles) for (const to of C.roles) {
      if (from === to) continue;
      const copy = structuredClone(room); copy.placements[to] = copy.placements[from];
      if (!error(() => Room.validateRoom(copy, room))) { found = { copy, from, to }; break; }
      if (found) break;
    }
    assert.ok(found, 'find an approved alias mapping');
    const x = rig(1, found.copy); x.rt.state.players.a.nodeRole = found.from; x.rt.state.players.b.nodeRole = found.to;
    const failure = error(() => x.begin());
    Module.setup(x.rt);
    const hold = { actor: 'a', role: 'pastoral-care:b', nodeRole: found.from, ...x.h, startedAt: 1000, lastAt: 1000 };
    x.rt.state.objective.holds.a = hold;
    const token = Module.begin(x.rt, { actorId: 'a', targetId: 'b', ...x.h });
    for (const at of [2000, 3000, 4000]) { x.set(at); hold.lastAt = at; assert.equal(Module.observe(x.rt, token), true); }
    const moduleResult = Module.confirm(x.rt, token);
    assert.equal(moduleResult.committed, true);
    return { roles: [found.from, found.to], positions: [Room.resolvePlacement(x.rt.room, found.from), Room.resolvePlacement(x.rt.room, found.to)], failure, directModuleCommitted: moduleResult.committed, directModuleSanity: x.rt.state.players.b.sanity };
  });
  probe('clock replacement of retry ledger during confirm', () => {
    const x = rig(); x.begin(); x.advance(4000); let once = false;
    x.rt.now = () => { if (!once) { once = true; x.rt.seen = new Map(); } return 4000; };
    const failure = error(() => x.send('confirm', x.h, 'paid'));
    const savedFailure = error(() => Checkpoint.validate(Checkpoint.pack(x.entry())));
    return { failure, sanity: x.rt.state.players.b.sanity, receiptCount: x.rt.state.professionFaithLeader.receipts.length, ledger: [...x.rt.seen], savedFailure };
  });
  probe('clock deletion of paid begin signature during confirm', () => {
    const x = rig(); x.begin(); x.advance(4000); let once = false;
    x.rt.now = () => { if (!once) { once = true; x.rt.seen.delete('a:begin'); } return 4000; };
    const failure = error(() => x.send('confirm', x.h, 'paid'));
    return { failure, sanity: x.rt.state.players.b.sanity, beginLedgered: x.rt.seen.has('a:begin'), paidLedgered: x.rt.seen.has('a:paid'), savedFailure: error(() => Checkpoint.pack(x.entry())) };
  });
  probe('retry ledger write exception at paid confirm', () => {
    const x = rig(); x.begin(); x.advance(4000);
    const set = x.rt.seen.set.bind(x.rt.seen);
    x.rt.seen.set = (key, value) => { if (key === 'a:paid') throw Error('injected ledger write failure'); return set(key, value); };
    const failure = error(() => x.send('confirm', x.h, 'paid'));
    const afterFailure = { sanity: x.rt.state.players.b.sanity, paidLedgered: x.rt.seen.has('a:paid'), savedFailure: error(() => Checkpoint.pack(x.entry())) };
    delete x.rt.seen.set;
    const retryFailure = error(() => x.send('confirm', x.h, 'paid'));
    return { failure, afterFailure, retryFailure, sanity: x.rt.state.players.b.sanity, receiptCount: x.rt.state.professionFaithLeader.receipts.length, paidLedgered: x.rt.seen.has('a:paid'), savedFailure: error(() => Checkpoint.pack(x.entry())) };
  });
  probe('clock mutation of input watermark during paid confirm', () => {
    const x = rig(); x.begin(); x.advance(4000); let once = false;
    x.rt.now = () => { if (!once) { once = true; delete x.rt.inputWatermarks.a; } return 4000; };
    const failure = error(() => x.send('confirm', x.h, 'paid'));
    x.rt.now = () => 4000;
    const reusedSequenceFailure = error(() => x.begin('b', { holdId: 'fresh', seq: 1 }, 'reused-seq'));
    return { failure, sanity: x.rt.state.players.b.sanity, reusedSequenceFailure, holds: structuredClone(x.rt.state.objective.holds), savedFailure: error(() => Checkpoint.pack(x.entry())) };
  });
  probe('readonly recipient and store stay atomic through adapter', () => {
    const evidence = [];
    for (const mode of ['sanity', 'statuses']) {
      const x = rig(3); x.begin(); x.advance(4000);
      x.rt.state.statusCleanseItems ??= { statuses: [] };
      x.rt.state.statusCleanseItems.statuses = [{ type: 'curse', subjectType: 'player', subjectId: 'b', phaseId: x.rt.state.id, expiresAt: 20000 }];
      if (mode === 'sanity') Object.defineProperty(x.rt.state.players.b, 'sanity', { writable: false });
      else Object.defineProperty(x.rt.state.statusCleanseItems, 'statuses', { writable: false });
      const failure = error(() => x.send('confirm', x.h, 'paid'));
      assert.equal(x.rt.state.players.b.sanity, 40);
      assert.equal(x.rt.state.statusCleanseItems.statuses.length, 1);
      assert.equal(x.rt.state.professionFaithLeader.receipts.length, 0);
      evidence.push({ mode, failure, sanity: 40, statusCount: 1, receiptCount: 0 });
    }
    return evidence;
  });
  probe('real T3 status completion exact-one and privacy', () => {
    const x = rig(3); x.begin(); x.advance(4000);
    const statuses = [{ type: 'fear', subjectType: 'player', subjectId: 'b', phaseId: x.rt.state.id, expiresAt: 20000 }, { type: 'curse', subjectType: 'player', subjectId: 'b', phaseId: x.rt.state.id, expiresAt: 20000 }, { type: 'panic', subjectType: 'player', subjectId: 'b', phaseId: x.rt.state.id, expiresAt: 20000 }];
    x.rt.state.worldEffects.statuses = statuses;
    x.send('confirm', x.h, 'paid');
    assert.equal(x.rt.state.players.b.sanity, 70);
    assert.deepEqual(x.rt.state.worldEffects.statuses.map(s => s.type), ['curse', 'panic']);
    for (const viewer of [null, 'c']) assert.equal(JSON.stringify(x.rt.snapshot(viewer)).includes('clearedType'), false);
    return { sanity: 70, remaining: ['curse', 'panic'], actorResults: x.rt.snapshot('a').players.a.faithLeader.results.length, recipientResults: x.rt.snapshot('b').players.b.faithLeader.results.length, checkpointFailure: error(() => Checkpoint.validate(Checkpoint.pack(x.entry()))) };
  });
  probe('phase change after first incomplete begin', () => {
    const x = rig(); x.begin(); x.rt.state.phaseId = 'phase-2'; x.rt.tick();
    const freshBeginFailure = error(() => x.begin('b', { holdId: 'phase-2', seq: 2 }, 'phase-2-begin'));
    return { freshBeginFailure, ledgerPhase: x.rt.state.professionFaithLeader.phaseId, currentPhase: x.rt.state.phaseId, checkpointFailure: error(() => Checkpoint.pack(x.entry())), sanity: x.rt.state.players.b.sanity };
  });
  probe('raw World player statuses disclose recipient affliction and clear to peer and anonymous snapshots', () => {
    const x = rig(3);
    x.send('world', { action: 'apply-status', data: { durationMs: 10000, subjectId: 'b', subjectType: 'player', type: 'fear' } });
    const before = [null, 'c'].map(viewer => ({ viewer, statuses: structuredClone(x.rt.snapshot(viewer).worldEffects.statuses) }));
    assert.ok(before.every(view => view.statuses.some(s => s.subjectId === 'b' && s.type === 'fear')));
    x.complete();
    const after = [null, 'c'].map(viewer => ({ viewer, statuses: structuredClone(x.rt.snapshot(viewer).worldEffects.statuses) }));
    assert.ok(after.every(view => !view.statuses.some(s => s.subjectId === 'b' && s.type === 'fear')));
    return { before, after, rawP010LedgerHidden: x.rt.snapshot('c').professionFaithLeader === undefined, recipientSanity: x.rt.state.players.b.sanity };
  });
  probe('phase change after paid completion', () => {
    const x = rig(); x.complete(); x.rt.state.phaseId = 'phase-2'; x.rt.tick(); Faith.clearPending(x.rt);
    const freshBeginFailure = error(() => x.begin('b', { holdId: 'phase-2', seq: 2 }, 'phase-2-begin'));
    return { freshBeginFailure, ledgerPhase: x.rt.state.professionFaithLeader.phaseId, currentPhase: x.rt.state.phaseId, checkpointFailure: error(() => Checkpoint.pack(x.entry())), receiptCount: x.rt.state.professionFaithLeader.receipts.length, sanity: x.rt.state.players.b.sanity };
  });
  probe('saved completion historical stats and exact provenance', () => {
    const x = rig(); x.complete(); x.rt.state.players.b.sanity = 12;
    const saved = Checkpoint.pack(x.entry()); Checkpoint.validate(saved);
    const restored = Checkpoint.unpack(saved, { now: () => 4000 }).runtime;
    for (const id of ['a', 'b', 'c']) restored.join(id);
    restored.command(x.cmd('confirm', x.h, 'paid'));
    assert.equal(restored.state.players.b.sanity, 12);
    const tampering = [r => { r.faithLeader.completed[0].confirm.commandId = 'different'; }, r => { r.faithLeader.watermarks.a = 0; }, r => { r.faithLeader.completed[0].begin.generation += 1; }];
    return { restoredSanity: 12, holds: restored.state.objective.holds, tamperRejections: tampering.map(change => { const r = structuredClone(saved); change(r); return error(() => Checkpoint.validate(r)); }) };
  });
  probe('observed actor eligibility and native role failures stay invalid after return', () => {
    return ['class', 'tier', 'role', 'hold-copy', 'negative-time', 'future-time', 'rollback'].map(mode => {
      const x = rig(); x.begin();
      const p = x.rt.state.players.a, h = x.rt.state.objective.holds.a;
      if (mode === 'class') { p.classId = 'profession-1'; x.rt.tick(); p.classId = 'profession-91'; }
      if (mode === 'tier') { p.professionTier = 2; x.rt.tick(); p.professionTier = 1; }
      if (mode === 'role') { h.role = 'unrelated'; x.rt.tick(); h.role = 'pastoral-care:b'; }
      if (mode === 'hold-copy') { x.rt.state.objective.holds.a = { ...h }; x.rt.tick(); x.rt.state.objective.holds.a = h; }
      if (mode === 'negative-time') { h.lastAt = -1; x.rt.tick(); h.lastAt = 1000; }
      if (mode === 'future-time') { h.lastAt = 1001; x.rt.tick(); h.lastAt = 1000; }
      if (mode === 'rollback') { x.set(999); x.rt.tick(); x.set(1000); }
      x.advance(4000); const failure = error(() => x.send('confirm', x.h, 'paid'));
      assert.equal(x.rt.state.players.b.sanity, 40);
      assert.equal(x.rt.state.professionFaithLeader.receipts.length, 0);
      return { mode, failure, sanity: 40, receiptCount: 0 };
    });
  });
} finally { C.professions.splice(C.professions.indexOf(fixture), 1); }
assert.deepEqual(hashes(), manifest.files, 'review must not change candidate');
fs.writeFileSync(path.join(__dirname, 'probe-results.json'), JSON.stringify({ at: new Date().toISOString(), hashes: hashes(), results }, null, 2));

