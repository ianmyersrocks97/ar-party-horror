'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const P = require('./progression.cjs');
const S = require('./storage.cjs');
const Faith = require('./profession-faith-leader-runtime.cjs');
const Checkpoint = require('./session-checkpoints.cjs');
const { layouts } = require('../contract.cjs');

// Only the test fixture opens the unpublished server tier gate. Production
// registration stays unavailable pending UI, browser and independent review.
function enabled(fn) {
  const fixture = { ...P.DATA.professions.find(x => x.id === 'profession-91'), availableTiers: [1, 2, 3] };
  C.professions.push(fixture);
  try { return fn(); } finally { C.professions.splice(C.professions.indexOf(fixture), 1); }
}
function rig(room = layouts[0], tier = 1) {
  let at = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => at });
  for (const id of ['a', 'b', 'c']) rt.join(id);
  rt.start('a');
  const leader = rt.state.players.a;
  leader.classId = 'profession-91';
  leader.professionTier = tier;
  leader.progression.playerLevel = 10;
  for (let n = 2; n <= tier; n++) leader.progression = P.unlockTier(leader.progression, leader.classId, n);
  rt.state.players.b.sanity = 40;
  const cmd = (type, payload, id = `command-${++serial}`, actor = 'a') => ({ actor, commandId: id, generation: rt.state.generation, type, payload });
  return { rt, cmd, send: (type, payload = {}, id, actor) => rt.command(cmd(type, payload, id, actor)),
    set: value => { at = value; }, get now() { return at; }, h: { holdId: 'hold-1', seq: 1 } };
}
function begin(x, id = 'begin') { return x.send('begin', { role: 'pastoral-care:b', ...x.h }, id); }
function advance(x, end) {
  while (x.now < end) { x.set(Math.min(end, x.now + 1000)); x.send('renew', x.h); }
}
function complete(x) { begin(x); advance(x, 4000); x.send('confirm', x.h, 'paid'); }
function entry(rt) { return { runtime: rt, opened: 1000, tokens: new Map(Object.keys(rt.state.players).map((id, i) => [String(i + 1).repeat(48), { actor: id, epoch: 1, lastSeen: 1000 }])) }; }

test('unpublished Faith Leader tiers reject authenticated begin without changing native hold', () => {
  const x = rig();
  assert.equal(C.professions.find(p => p.id === 'profession-91'), undefined);
  assert.throws(() => begin(x), /unavailable/);
  assert.deepEqual(x.rt.state.objective.holds, {});
  assert.equal(x.rt.state.professionFaithLeader, undefined);
  assert.equal(x.rt.snapshot('a').players.a.faithLeader.available, false);
  assert.deepEqual(x.rt.snapshot('a').players.a.faithLeader.targets, []);
});

for (const room of layouts) test(`private native care chooser, progress and restored input floor: ${room.roomId}`, () => enabled(() => {
  const x = rig(room, 3), p = x.rt.state.players;
  p.b.health = 0;
  let view = x.rt.snapshot('a').players.a.faithLeader;
  assert.equal(view.available, true);
  assert.deepEqual(view.availableTiers, [1, 2, 3]);
  assert.equal(view.targets.some(t => t.id === 'b'), true);
  assert.equal(view.targets.some(t => t.id === 'a'), false);
  assert.equal(x.rt.snapshot().players.a.faithLeader, undefined);
  assert.equal(x.rt.snapshot('c').players.a.faithLeader, undefined);
  begin(x); advance(x, 2500);
  view = x.rt.snapshot('a').players.a.faithLeader;
  assert.deepEqual(view.active, { targetId: 'b', elapsedMs: 1500, durationMs: 3000 });
  assert.equal(view.inputSeq, 1);
  assert.equal(x.rt.snapshot('b').players.b.faithLeader.active, null);
  advance(x, 4000); x.send('confirm', x.h, 'paid');
  const restored = Checkpoint.unpack(Checkpoint.pack(entry(x.rt)), { now: () => 4000 }).runtime;
  restored.join('a'); restored.join('b');
  view = restored.snapshot('a').players.a.faithLeader;
  assert.equal(view.inputSeq, 1);
  assert.equal(view.active, null);
  assert.equal(view.results.length, 1);
  assert.equal(view.targets.some(t => t.id === 'b'), true);
  restored.disconnect('b');
  assert.equal(restored.snapshot('a').players.a.faithLeader.targets.some(t => t.id === 'b'), false);
}));

for (const room of layouts) for (const tier of [1, 2, 3]) test(`authenticated 2999/3000ms T${tier}, ${room.roomId}`, () => enabled(() => {
  const x = rig(room, tier), p = x.rt.state.players;
  p.b.health = 0; // A downed connected recipient is source-eligible.
  begin(x); advance(x, 3999); x.send('confirm', x.h, 'early');
  assert.equal(p.b.sanity, 40);
  x.set(4000); x.send('confirm', x.h, 'paid');
  assert.equal(p.b.sanity, 40 + 10 * tier);
  assert.equal(p.b.health, 0);
  assert.equal(p.a.sanity, 100);
  assert.equal(x.rt.state.objective.holds.a, undefined);
  x.send('confirm', x.h, 'paid');
  assert.equal(p.b.sanity, 40 + 10 * tier);
  assert.throws(() => x.send('confirm', { ...x.h, seq: 2 }, 'paid'), /mismatch/);
}));

test('authenticated gate also requires the server progression tier', () => enabled(() => {
  const x = rig(layouts[0], 1); x.rt.state.players.a.professionTier = 3;
  assert.throws(() => begin(x), /unavailable/);
  assert.deepEqual(x.rt.state.objective.holds, {});
}));

test('native begin cannot bypass command authentication', () => enabled(() => {
  const x = rig();
  assert.throws(() => x.rt.begin('a', 'pastoral-care:b', x.h), /Authenticated/);
  assert.deepEqual(x.rt.state.objective.holds, {});
}));

for (const delay of [1499, 1500]) test(`native lease boundary ${delay}ms`, () => enabled(() => {
  const x = rig(); begin(x); x.set(1000 + delay); x.send('renew', x.h);
  advance(x, 4000); x.send('confirm', x.h);
  assert.equal(x.rt.state.players.b.sanity, delay === 1499 ? 50 : 40);
}));

for (const mode of ['release', 'move-actor', 'move-target', 'damage-actor', 'damage-target', 'disconnect', 'phase', 'stop'])
  test(`interruption cannot resume: ${mode}`, () => enabled(() => {
    const x = rig(); begin(x);
    if (mode === 'release') x.send('release', x.h);
    if (mode.startsWith('move-')) {
      const who = mode === 'move-actor' ? 'a' : 'b';
      const edge = x.rt.room.graph.edges.find(e => e.includes('hall')), to = edge.find(n => n !== 'hall');
      x.send('move', { nodeRole: to }, undefined, who); x.send('move', { nodeRole: 'hall' }, undefined, who);
    }
    if (mode.startsWith('damage-')) x.send('damage', { amount: 20, kind: 'health' }, undefined, mode === 'damage-actor' ? 'a' : 'b');
    if (mode === 'disconnect') { x.rt.disconnect('b'); x.rt.join('b'); }
    if (mode === 'phase') { x.rt.state.phaseId = 'next'; x.rt.tick(); delete x.rt.state.phaseId; }
    if (mode === 'stop') x.send('stop');
    advance(x, 4000); x.send('confirm', x.h);
    assert.equal(x.rt.state.players.b.sanity, 40);
  }));

test('target unrelated hold and polling do not cancel; leaders may share a recipient', () => enabled(() => {
  const x = rig();
  const c = x.rt.state.players.c;
  c.classId = 'profession-91';
  begin(x);
  x.send('begin', { role: 'pastoral-care:b', holdId: 'c-hold', seq: 1 }, undefined, 'c');
  x.rt.state.objective.roles = { harmless: 'hall' };
  x.send('begin', { role: 'harmless', holdId: 'b-hold', seq: 1 }, undefined, 'b');
  for (const at of [2000, 3000, 4000]) {
    x.set(at); x.send('renew', x.h); x.send('renew', { holdId: 'c-hold', seq: 1 }, undefined, 'c');
    x.rt.snapshot('a'); x.rt.snapshot('b');
  }
  x.send('confirm', x.h); x.send('confirm', { holdId: 'c-hold', seq: 1 }, undefined, 'c');
  assert.equal(x.rt.state.players.b.sanity, 60);
}));

test('lost begin and completion response are recorded before snapshots', () => enabled(() => {
  const x = rig(), snapshot = x.rt.snapshot;
  x.rt.snapshot = () => { throw Error('response lost'); };
  assert.throws(() => begin(x), /response lost/);
  assert.ok(x.rt.seen.has('a:begin'));
  x.rt.snapshot = snapshot; begin(x); advance(x, 4000);
  x.rt.snapshot = () => { throw Error('response lost'); };
  assert.throws(() => x.send('confirm', x.h, 'paid'), /response lost/);
  assert.equal(x.rt.state.players.b.sanity, 50); assert.ok(x.rt.seen.has('a:paid'));
  x.rt.snapshot = snapshot; x.send('confirm', x.h, 'paid');
  assert.equal(x.rt.state.players.b.sanity, 50);
}));

for (const kind of ['state', 'room', 'actor', 'target', 'phase', 'health', 'sanity', 'clock', 'reset'])
  test(`first clock cannot substitute ${kind}`, () => enabled(() => {
    const x = rig(); let once = false;
    x.rt.now = () => {
      if (!once) {
        once = true;
        if (kind === 'state') x.rt.state = structuredClone(x.rt.state);
        if (kind === 'room') x.rt.room = structuredClone(x.rt.room);
        if (kind === 'actor') x.rt.state.players.a = { ...x.rt.state.players.a };
        if (kind === 'target') x.rt.state.players.b = { ...x.rt.state.players.b };
        if (kind === 'phase') x.rt.state.phaseId = 'changed';
        if (kind === 'health') x.rt.state.players.b.health -= 1;
        if (kind === 'sanity') x.rt.state.players.b.sanity -= 1;
        if (kind === 'clock') x.rt.now = () => 1000;
        if (kind === 'reset') Faith.reset(x.rt);
      }
      return 1000;
    };
    assert.throws(() => begin(x), /context changed/);
    assert.equal(x.rt.state.professionFaithLeader?.receipts.length || 0, 0);
    assert.equal(x.rt.state.players.b.sanity, kind === 'sanity' ? 39 : 40);
  }));

test('public projection excludes raw receipts and peer gestures/results', () => enabled(() => {
  const x = rig(); begin(x);
  assert.equal(x.rt.snapshot().objective.holds.a, undefined);
  assert.equal(x.rt.snapshot('c').objective.holds.a, undefined);
  assert.ok(x.rt.snapshot('b').objective.holds.a);
  advance(x, 4000); x.send('confirm', x.h, 'paid');
  for (const id of [null, 'a', 'b', 'c']) {
    const view = x.rt.snapshot(id); assert.equal(view.professionFaithLeader, undefined);
    assert.equal(view.players.a.faithLeader?.results.length || 0, id === 'a' ? 1 : 0);
    assert.equal(view.players.b.faithLeader?.results.length || 0, id === 'b' ? 1 : 0);
    if (id === 'c') assert.deepEqual(view.players.c.faithLeader.results, []);
  }
}));

for (const room of layouts) test(`checkpoint restores receipts and watermarks, never active holds: ${room.roomId}`, () => enabled(() => {
  const x = rig(room); complete(x);
  x.h = { holdId: 'second', seq: 2 }; begin(x, 'second-begin');
  const saved = Checkpoint.pack(entry(x.rt)); Checkpoint.validate(saved);
  const rt = Checkpoint.unpack(saved, { now: () => 4000 }).runtime;
  for (const id of ['a', 'b', 'c']) rt.join(id);
  assert.deepEqual(rt.state.objective.holds, {}); assert.equal(rt.inputWatermarks.a, 2);
  rt.command(x.cmd('confirm', { holdId: 'hold-1', seq: 1 }, 'paid'));
  assert.equal(rt.state.players.b.sanity, 50);
  assert.throws(() => rt.command(x.cmd('begin', { role: 'pastoral-care:b', ...x.h }, 'reused')), /Stale input/);
  for (const change of [r => { delete r.faithLeader; }, r => { r.faithLeader.completed[0].begin.payload.role = 'pastoral-care:c'; },
    r => { r.seen = r.seen.filter(([key]) => key !== 'a:paid'); }, r => { r.state.professionFaithLeader.receipts[0].completedAt = r.savedAt + 1; },
    r => { r.faithLeader.completed.push(r.faithLeader.completed[0]); }]) {
    const bad = structuredClone(saved); change(bad); assert.throws(() => Checkpoint.validate(bad));
  }
}));

test('STOP retains completed saved provenance while reset removes it', () => enabled(() => {
  const x = rig(); complete(x); x.send('stop');
  Checkpoint.validate(Checkpoint.pack(entry(x.rt)));
  assert.equal(x.rt.snapshot('a').players.a.faithLeader.results.length, 1);
  x.rt.newSession(); assert.equal(x.rt.state.professionFaithLeader, undefined);
}));

test('fresh care repeats with no invented budget and caps at 100', () => enabled(() => {
  const x = rig(layouts[0], 3); x.rt.state.players.b.sanity = 80;
  complete(x); assert.equal(x.rt.state.players.b.sanity, 100);
  x.h = { holdId: 'fresh', seq: 2 }; begin(x, 'fresh-begin'); advance(x, 7000);
  x.send('confirm', x.h, 'fresh-paid');
  assert.equal(x.rt.state.professionFaithLeader.receipts.length, 2);
  assert.equal(x.rt.state.professionFaithLeader.receipts[1].sanityRestored, 0);
  assert.equal(x.rt.state.players.a.sanity, 100);
}));

test('direct world-style damage observed at tick invalidates recipient gesture', () => enabled(() => {
  const x = rig(); begin(x); x.rt.state.players.b.sanity -= 10; x.rt.tick();
  x.rt.state.players.b.sanity += 10;
  advance(x, 4000); x.send('confirm', x.h);
  assert.equal(x.rt.state.players.b.sanity, 40);
}));

test('unexpected provenance without a module ledger fails closed', () => {
  const x = rig();
  assert.throws(() => Faith.validateCheckpoint(x.rt.state, x.rt.room, { version: 1, completed: [], watermarks: {} }, x.rt.seen, 1000));
});

test('R1 player status privacy before and after care retains recipient and public anchor records', () => enabled(() => {
  const x = rig(layouts[0], 3);
  x.send('world', { action: 'apply-status', data: { durationMs: 10000, subjectId: 'b', subjectType: 'player', type: 'fear' } });
  x.rt.state.worldEffects.statuses.push({ type: 'curse', subjectType: 'anchor', subjectId: 'hall', phaseId: x.rt.state.id, expiresAt: 20000 });
  for (const viewer of [null, 'a', 'c']) {
    const projected = x.rt.snapshot(viewer).worldEffects.statuses;
    assert.equal(projected.some(s => s.subjectType === 'player' && s.subjectId === 'b'), false);
    assert.equal(projected.some(s => s.subjectType === 'anchor'), true);
  }
  assert.equal(x.rt.snapshot('b').worldEffects.statuses.some(s => s.subjectId === 'b'), true);
  assert.equal(x.rt.state.worldEffects.statuses.some(s => s.subjectId === 'b'), true);
  complete(x);
  for (const viewer of [null, 'c']) {
    const projected = x.rt.snapshot(viewer);
    assert.equal(projected.worldEffects.statuses.some(s => s.subjectId === 'b'), false);
    assert.equal(JSON.stringify(projected).includes('clearedType'), false);
  }
  assert.equal(x.rt.snapshot('a').players.a.faithLeader.results[0].clearedType, 'fear');
  assert.equal(x.rt.snapshot('b').players.b.faithLeader.results[0].clearedType, 'fear');
}));

for (const kind of ['ledger-replace', 'begin-delete', 'watermark-delete', 'watermarks-replace'])
  test(`R2 callback cannot remove command authority: ${kind}`, () => enabled(() => {
    const x = rig(layouts[0], 3); begin(x); advance(x, 4000);
    x.rt.state.worldEffects.statuses.push({ type: 'fear', subjectType: 'player', subjectId: 'b', phaseId: x.rt.state.id, expiresAt: 20000 });
    let once = false;
    x.rt.now = () => {
      if (!once) {
        once = true;
        if (kind === 'ledger-replace') x.rt.seen = new Map();
        if (kind === 'begin-delete') x.rt.seen.delete('a:begin');
        if (kind === 'watermark-delete') delete x.rt.inputWatermarks.a;
        if (kind === 'watermarks-replace') x.rt.inputWatermarks = { a: 1 };
      }
      return 4000;
    };
    assert.throws(() => x.send('confirm', x.h, 'paid'), /context changed/);
    assert.equal(x.rt.state.players.b.sanity, 40);
    assert.equal(x.rt.state.worldEffects.statuses.length, 1);
    assert.equal(x.rt.state.professionFaithLeader.receipts.length, 0);
    assert.equal(x.rt.seen.has('a:paid'), false);
    x.rt.now = () => 4000;
    if (kind.startsWith('watermark')) {
      assert.throws(() => x.send('begin', { role: 'pastoral-care:b', holdId: 'reuse', seq: 1 }), /Stale input/);
      const saved = Checkpoint.pack(entry(x.rt));
      assert.equal(saved.faithLeader.watermarks.a, 1);
    }
  }));

test('R2 overridden ledger writer cannot leave a paid receipt unbound', () => enabled(() => {
  const x = rig(); begin(x); advance(x, 4000);
  const nativeSet = x.rt.seen.set.bind(x.rt.seen);
  x.rt.seen.set = (key, value) => { if (key === 'a:paid') throw Error('injected writer failure'); return nativeSet(key, value); };
  assert.throws(() => x.send('confirm', x.h, 'paid'), /injected writer failure/);
  assert.equal(x.rt.state.players.b.sanity, 50);
  assert.equal(x.rt.seen.has('a:begin'), true);
  assert.equal(x.rt.seen.has('a:paid'), true);
  Checkpoint.validate(Checkpoint.pack(entry(x.rt)));
  delete x.rt.seen.set; x.send('confirm', x.h, 'paid');
  assert.equal(x.rt.state.players.b.sanity, 50);
}));

for (const room of layouts) test(`R3 validated same-anchor roles work through native commands: ${room.roomId}`, () => enabled(() => {
  const Room = require('../contract.cjs');
  let alias;
  for (const from of C.roles) {
    for (const to of C.roles) {
      if (from === to) continue;
      const copy = structuredClone(room); copy.placements[to] = copy.placements[from];
      try { Room.validateRoom(copy, room); alias = { copy, from, to }; break; } catch {}
    }
    if (alias) break;
  }
  assert.ok(alias);
  const x = rig(alias.copy);
  x.rt.state.players.a.nodeRole = alias.from; x.rt.state.players.b.nodeRole = alias.to;
  complete(x); assert.equal(x.rt.state.players.b.sanity, 50);
}));

for (const mode of ['self', 'foreign-room', 'distinct-position', 'disconnected', 'downed-actor'])
  test(`R4 invalid begin does not install a new hold: ${mode}`, () => enabled(() => {
    const x = rig();
    if (mode === 'foreign-room') x.rt.state.players.b.physicalRoomId = 'foreign';
    if (mode === 'distinct-position') x.rt.state.players.b.nodeRole = 'mouth';
    if (mode === 'disconnected') x.rt.state.players.b.connected = false;
    if (mode === 'downed-actor') x.rt.state.players.a.health = 0;
    assert.throws(() => x.send('begin', { role: `pastoral-care:${mode === 'self' ? 'a' : 'b'}`, ...x.h }, 'rejected'));
    assert.equal(x.rt.state.objective.holds.a, undefined);
    assert.equal(x.rt.seen.has('a:rejected'), false);
    assert.equal(x.rt.state.players.b.sanity, 40);
    delete x.rt.state.players.b.physicalRoomId;
    x.rt.state.players.b.nodeRole = 'hall'; x.rt.state.players.b.connected = true; x.rt.state.players.a.health = 100;
    x.h = { holdId: 'fresh', seq: 2 }; begin(x); advance(x, 4000); x.send('confirm', x.h);
    assert.equal(x.rt.state.players.b.sanity, 50);
  }));

for (const mode of ['setup', 'clock']) test(`R4 provisional hold cleanup after ${mode} failure`, () => enabled(() => {
  const x = rig(), Module = require('./profession-faith-leader.cjs'), setup = Module.setup;
  if (mode === 'setup') Module.setup = () => { throw Error('setup failure'); };
  else x.rt.now = () => { if (x.rt.state.objective.holds.a) throw Error('clock failure'); return 1000; };
  try { assert.throws(() => begin(x), /failure/); }
  finally { Module.setup = setup; x.rt.now = () => x.now; }
  assert.equal(x.rt.state.objective.holds.a, undefined);
  assert.equal(x.rt.state.players.b.sanity, 40);
  assert.equal(x.rt.inputWatermarks.a, 1);
  assert.equal(x.rt.seen.has('a:begin'), false);
  x.h = { holdId: 'fresh', seq: 2 }; begin(x); advance(x, 4000); x.send('confirm', x.h);
  assert.equal(x.rt.state.players.b.sanity, 50);
}));

for (const room of layouts) test(`R1 shared item targets retain only public eligibility fields: ${room.roomId}`, () => enabled(() => {
  const x = rig(room);
  for (const type of ['fear', 'curse', 'panic']) x.send('world', {
    action: 'apply-status', data: { subjectType: 'player', subjectId: 'b', type, durationMs: 10000 }
  });
  const original = JSON.stringify(x.rt.state.worldEffects.statuses);
  assert.deepEqual(x.rt.snapshot('b').worldEffects.statuses, JSON.parse(original));
  for (const viewer of [null, 'a', 'c']) {
    const state = x.rt.snapshot(viewer);
    assert.deepEqual(state.worldEffects.statuses, ['curse', 'panic'].map(type => ({ subjectType: 'player', subjectId: 'b', type })));
    assert.equal(state.events.some(e => e.subjectId === 'b' && e.action === 'apply-status'), false);
  }
  assert.equal(JSON.stringify(x.rt.state.worldEffects.statuses), original);
}));

for (const room of layouts) for (const mode of ['setup', 'construction-clock'])
  test(`R2 first rejected input floor survives save and restore: ${room.roomId}/${mode}`, () => enabled(() => {
    const x = rig(room), Module = require('./profession-faith-leader.cjs'), setup = Module.setup;
    if (mode === 'setup') Module.setup = () => { throw Error('first setup failure'); };
    else x.rt.now = () => { if (x.rt.inputWatermarks.a === 1) throw Error('construction clock failure'); return 1000; };
    try { assert.throws(() => begin(x), /failure/); }
    finally { Module.setup = setup; x.rt.now = () => x.now; }
    assert.equal(x.rt.state.professionFaithLeader, undefined);
    assert.equal(x.rt.state.objective.holds.a, undefined);
    assert.equal(x.rt.state.players.b.sanity, 40);
    assert.equal(x.rt.inputWatermarks.a, 1);
    assert.throws(() => x.send('begin', { role: 'pastoral-care:b', holdId: 'live-reuse', seq: 1 }, 'live-reuse'), /Stale input/);
    // A later observed native watermark rollback cannot lower the private floor.
    delete x.rt.inputWatermarks.a;
    const saved = Checkpoint.pack(entry(x.rt)); Checkpoint.validate(saved);
    assert.equal(saved.state.professionFaithLeader, undefined);
    assert.deepEqual(saved.faithLeader, { version: 1, completed: [], watermarks: { a: 1 } });
    x.rt = Checkpoint.unpack(saved, { now: () => x.now }).runtime;
    for (const id of ['a', 'b', 'c']) x.rt.join(id);
    const send = (type, payload, commandId) => x.rt.command({ actor: 'a', commandId, generation: x.rt.state.generation, type, payload });
    assert.equal(x.rt.inputWatermarks.a, 1);
    assert.throws(() => send('begin', { role: 'pastoral-care:b', holdId: 'restored-reuse', seq: 1 }, 'restored-reuse'), /Stale input/);
    assert.equal(x.rt.state.objective.holds.a, undefined);
    const h = { holdId: 'fresh-after-restore', seq: 2 };
    send('begin', { role: 'pastoral-care:b', ...h }, 'fresh-after-restore');
    for (const at of [2000, 3000, 4000]) { x.set(at); send('renew', h, `renew-${at}`); }
    send('confirm', h, 'paid-after-restore');
    assert.equal(x.rt.state.players.b.sanity, 50);
    assert.equal(x.rt.state.professionFaithLeader.receipts.length, 1);
  }));

test('R2 watermark-only checkpoints reject forged receipt and watermark data', () => enabled(() => {
  const x = rig(), Module = require('./profession-faith-leader.cjs'), setup = Module.setup;
  Module.setup = () => { throw Error('setup failure'); };
  try { assert.throws(() => begin(x), /failure/); } finally { Module.setup = setup; }
  const saved = Checkpoint.pack(entry(x.rt));
  for (const mutate of [r => { r.faithLeader.watermarks.a = -1; }, r => { r.faithLeader.watermarks.unknown = 1; },
    r => { r.faithLeader.watermarks.a = Number.MAX_SAFE_INTEGER + 1; }, r => { r.faithLeader.completed.push({ receiptId: 'invented' }); },
    r => { r.faithLeader.extra = true; }]) {
    const copy = structuredClone(saved); mutate(copy); assert.throws(() => Checkpoint.validate(copy));
  }
}));
