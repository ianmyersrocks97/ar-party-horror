'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const Control = require('../../../../gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs');
const Room = require('../../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
const C = require('../../../../gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs');

const sourcePath = 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md';

function rig({ room = Room.layouts[0], sourceId = 'D213', now = 1000 } = {}) {
  const state = {
    id: 'run-i011-1', scenarioId: 'dev-monster-control', generation: 1, lifecycle: 'RUNNING',
    roomId: room.roomId, physicalRoomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    anchorIds: C.roles.slice(), extensions: { campaign: { runId: 'run-i011', phaseId: 'phase-1' } },
    players: {
      p1: { id: 'p1', connected: true, health: 100, sanity: 100, nodeRole: 'hall', roomId: room.roomId,
        inventory: ['item-1'] },
      p2: { id: 'p2', connected: true, health: 100, sanity: 80, nodeRole: 'corner-a', roomId: room.roomId, inventory: [] }
    },
    items: { 'item-1': { id: 'item-1', typeId: sourceId, owner: 'p1', uses: sourceId === 'D213' ? 3 : 2, spent: false, readyAt: 0 } },
    monsters: {
      m1: { id: 'm1', kind: 'normal', species: 'minotaur', nodeRole: 'hall', previousNode: 'spine', nextNode: 'mouth',
        targetId: 'p1', chasingActorId: 'p1', roomId: room.roomId },
      m2: { id: 'm2', kind: 'normal', species: 'minotaur', nodeRole: 'hall', targetId: 'p2', roomId: room.roomId }
    }
  };
  let time = now, callback = null;
  const rt = { state, room: structuredClone(room), now: () => { if (callback) { const fn = callback; callback = null; fn(); } return time; } };
  const r = { rt, state, setNow: value => { time = value; }, get now() { return time; }, onNow: fn => { callback = fn; } };
  return r;
}

function request(sourceId = 'D213') {
  return { actorId: 'p1', itemId: 'item-1', target: 'monster:m1', commandId: `cmd-${sourceId}-1`, signature: `sig-${sourceId}-signed` };
}

test('reset during the first prepare clock revokes its authority before any payment', () => {
  for (const throws of [false, true]) {
    const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
    r.onNow(() => { Control.reset(r.rt); if (throws) throw Error('clock failed after reset'); });
    assert.throws(() => Control.prepare(r.rt, req), /Authority changed|Stale or invalid/);
    assert.equal(r.state.players.p1.sanity, 100);
    assert.equal(r.state.items['item-1'].uses, 2);
    assert.equal(r.state[Control.STORE_KEY], undefined);
    assert.equal(Control.use(r.rt, req).committed, true);
  }
});

test('a fresh token recognizing a paid command remains exact-retryable and reset-bound', () => {
  const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
  const paid = Control.use(r.rt, req);
  r.setNow(30000);
  const token = Control.prepare(r.rt, req), before = JSON.stringify(r.state);
  for (let n = 0; n < 3; n++) {
    const reply = Control.commit(r.rt, token, req);
    assert.equal(reply.duplicate, true);
    assert.equal(Object.isFrozen(reply.receipt), true);
    assert.deepEqual(reply.receipt, paid.receipt);
    assert.equal(JSON.stringify(r.state), before);
  }
  assert.throws(() => Control.commit(r.rt, token, { ...req, signature: 'conflict' }), /Paid retry/);
  Control.reset(r.rt);
  assert.throws(() => Control.commit(r.rt, token, req), /Paid retry/);
  assert.equal(r.state.players.p1.sanity, 90);
  assert.equal(r.state.items['item-1'].uses, 1);
});

test('D213 and D227 preserve exact DRAFT source rows, hashes and source parameters', () => {
  const rows = fs.readFileSync(sourcePath, 'utf8').split('\n');
  const sourceFile = fs.readFileSync(sourcePath);
  assert.equal(crypto.createHash('sha256').update(sourceFile).digest('hex'), Control.DATA.source.sha256);
  assert.equal(Control.DATA.source.sha256, '57b6e81f25e720a9e7d17fe9c9fca53da9d2324a989ae861e4236188fec7184b');
  assert.equal(Control.DATA.available, false);
  for (const row of Control.DATA.source.items) {
    const source = rows[row.source.line - 1];
    assert.equal(source, row.source.text);
    assert.equal(crypto.createHash('sha256').update(source, 'utf8').digest('hex'), row.source.rowSha256);
    assert.equal(Control.validateDefinition(row), true);
  }
  assert.deepEqual(Control.DATA.source.items.map(x => [x.id, x.uses, x.sanityCost, x.durationMs, x.cooldownMs]), [
    ['D213', 3, 10, 10000, 20000], ['D227', 2, 10, 10000, 30000]
  ]);
});

test('D213 atomically pays, clears only the selected lock, and forgets only that actor-monster pair for 10s in both rooms', () => {
  for (const room of Room.layouts) {
    const r = rig({ room });
    const req = request('D213'), plan = Control.prepare(r.rt, req);
    r.setNow(1250);
    const result = Control.commit(r.rt, plan, req);
    assert.equal(result.committed, true);
    assert.equal(result.receipt.sanityBefore, 100);
    assert.equal(result.receipt.sanityAfter, 90);
    assert.equal(r.state.players.p1.sanity, 90);
    assert.equal(r.state.items['item-1'].uses, 2);
    assert.equal(r.state.items['item-1'].readyAt, 21250);
    assert.equal(r.state.monsters.m1.targetId, null);
    assert.equal(r.state.monsters.m1.chasingActorId, null);
    assert.equal(r.state.monsters.m2.targetId, 'p2', 'unselected monster stays unchanged');
    assert.equal(Control.losesNode(r.rt, 'm1', 'p1', { at: 11249 }), true);
    assert.equal(Control.canTarget(r.rt, 'm1', 'p1', { at: 11249 }), false);
    assert.equal(Control.canTarget(r.rt, 'm1', 'p2', { at: 11249 }), true);
    assert.equal(Control.canTarget(r.rt, 'm2', 'p1', { at: 11249 }), true);
    assert.equal(Control.losesNode(r.rt, 'm1', 'p1', { at: 11250 }), false, 'effect ends at the inclusive 10000ms boundary');
    assert.equal(Control.canTarget(r.rt, 'm1', 'p1', { at: 11250 }), true);
    assert.equal(r.state.monsters.m1.targetId, null, 'expiry does not restore a stale target');
  }
});

test('D227 pins the same monster instance node but leaves same-node bookkeeping possible', () => {
  for (const room of Room.layouts) {
    const r = rig({ room, sourceId: 'D227' }), req = request('D227'), plan = Control.prepare(r.rt, req);
    r.setNow(1300);
    const result = Control.commit(r.rt, plan, req);
    assert.equal(result.receipt.expiresAt, 11300);
    assert.equal(r.state.players.p1.sanity, 90);
    assert.equal(r.state.items['item-1'].uses, 1);
    assert.equal(r.state.items['item-1'].readyAt, 31300);
    assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'corner-a', at: 11299 }), false);
    assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'hall', at: 11299 }), true);
    assert.equal(Control.canTarget(r.rt, 'm1', 'p1', { at: 11299 }), true, 'D227 does not suppress targeting');
    assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'corner-a', at: 11300 }), true);
    assert.equal(r.state.monsters.m1.nodeRole, 'hall', 'expiry does not teleport or replay movement');
    r.setNow(11300);
    assert.equal(Control.tick(r.rt), 1);
    assert.equal(Control.tick(r.rt), 0);
  }
});

test('bad actor, item, lock, target, cooldown, and stale-plan changes reject without partial payment', () => {
  const noLock = rig();
  noLock.state.monsters.m1.targetId = 'p2';
  assert.throws(() => Control.prepare(noLock.rt, request('D213')), /lock/i);
  assert.equal(noLock.state.players.p1.sanity, 100);

  const lowSanity = rig();
  lowSanity.state.players.p1.sanity = 9;
  assert.throws(() => Control.prepare(lowSanity.rt, request('D213')));

  const disconnected = rig();
  disconnected.state.players.p1.connected = false;
  assert.throws(() => Control.prepare(disconnected.rt, request('D213')));

  const cooldown = rig();
  cooldown.state.items['item-1'].readyAt = 2000;
  assert.throws(() => Control.prepare(cooldown.rt, request('D213')), /cooling/i);

  for (const change of [
    r => { r.state.monsters.m1.targetId = 'p2'; },
    r => { r.state.items['item-1'].uses = 2; },
    r => { r.state.players.p1.sanity = 90; },
    r => { r.state.monsters = { ...r.state.monsters }; }
  ]) {
    const r = rig(), req = request(), plan = Control.prepare(r.rt, req);
    change(r);
    const sanityBefore = r.state.players.p1.sanity;
    assert.throws(() => Control.commit(r.rt, plan, req));
    assert.equal(r.state.players.p1.sanity, sanityBefore, 'stale plan cannot add a debit');
  }
});

test('opaque capability rejects tamper, foreign runtime, and invalid exact retry without charging twice', () => {
  const r = rig(), req = request(), plan = Control.prepare(r.rt, req);
  assert.deepEqual(Object.keys(plan), []);
  assert.equal(JSON.stringify(plan), '{}');
  assert.throws(() => Control.commit(r.rt, Object.freeze(Object.create(null)), req));
  assert.throws(() => Control.commit(rig().rt, plan, req));
  r.setNow(1100);
  const first = Control.commit(r.rt, plan, req);
  const second = Control.commit(r.rt, plan, req);
  assert.equal(second.committed, false);
  assert.equal(second.duplicate, true);
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first.receipt), true);
  assert.equal(Object.isFrozen(first.event.data), true);
  assert.deepEqual(second.receipt, first.receipt);
  assert.equal(r.state.players.p1.sanity, 90);
  assert.equal(r.state.items['item-1'].uses, 2);
  assert.throws(() => Control.commit(r.rt, plan, { ...req, signature: 'different-signature' }));
});

test('clock callbacks cannot replace authority, and backward/unsafe time rejects before payment', () => {
  const prep = rig();
  prep.onNow(() => { prep.state.generation++; });
  assert.throws(() => Control.prepare(prep.rt, request()));
  assert.equal(prep.state.players.p1.sanity, 100);

  const commit = rig(), req = request(), token = Control.prepare(commit.rt, req);
  commit.onNow(() => { commit.state.monsters = { ...commit.state.monsters }; });
  assert.throws(() => Control.commit(commit.rt, token, req));
  assert.equal(commit.state.players.p1.sanity, 100);

  const backward = rig(), bReq = request(), bToken = Control.prepare(backward.rt, bReq);
  backward.setNow(999);
  assert.throws(() => Control.commit(backward.rt, bToken, bReq));
  assert.equal(backward.state.players.p1.sanity, 100);

  const backwardsPrepare = rig();
  Control.prepare(backwardsPrepare.rt, request());
  backwardsPrepare.setNow(999);
  assert.throws(() => Control.prepare(backwardsPrepare.rt, request('D213')));
  assert.equal(backwardsPrepare.state.players.p1.sanity, 100);
});

test('effects persist through item transfer, checkpoint validation is pure, and restored binds require exact entity instance', () => {
  const r = rig({ sourceId: 'D227' }), req = request('D227'), plan = Control.prepare(r.rt, req);
  r.setNow(1100);
  Control.commit(r.rt, plan, req);
  const current = r.state.monsterControlItemsI011;
  let clockReads = 0;
  const savedNow = r.rt.now;
  r.rt.now = () => { clockReads++; return savedNow(); };
  assert.equal(Control.validateState(r.rt, current, 1500), true);
  assert.equal(current.effects[0].sourceSha256, Control.DATA.source.sha256);
  assert.equal(current.effects[0].sourceRowSha256, Control.DATA.source.items[1].source.rowSha256);
  assert.equal(current.effects[0].monsterProvider, 'state.monsters');
  assert.equal(current.receipts[0].sourceRowSha256, Control.DATA.source.items[1].source.rowSha256);
  assert.equal(current.receipts[0].monsterInstanceId, current.effects[0].monsterInstanceId);
  assert.equal(clockReads, 0, 'savedAt validation does not sample or mutate clock');
  r.state.items['item-1'].owner = 'p2';
  r.state.players.p1.inventory = [];
  assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 2000 }), false,
    'drop/transfer does not cancel the paid monster effect');
  assert.equal(Control.validateState(r.rt, current, 1500), true);

  const restoredState = structuredClone(r.state), restored = { state: restoredState, room: structuredClone(r.rt.room), now: () => 1500 };
  assert.equal(Control.validateState(restored, restoredState.monsterControlItemsI011, 1500), true);
  assert.equal(Control.bindRestored(restored, 1500), true);
  assert.equal(Control.canMoveNode(restored, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 2000 }), false);

  const replaced = { state: structuredClone(r.state), room: structuredClone(r.rt.room), now: () => 1500 };
  replaced.state.monsters.m1 = { ...replaced.state.monsters.m1 };
  assert.equal(Control.bindRestored(replaced, 1500), true);
  assert.equal(Control.canMoveNode(replaced, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 2000 }), false,
    'trusted restore binds current entity, while live replacement on original runtime is checked separately');

  const originalMonster = r.state.monsters.m1;
  r.state.monsters.m1 = { ...originalMonster };
  assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 2000 }), true,
    'same string ID and copied marker cannot inherit an in-process entity binding');
});

test('detached saved validation rejects forged provenance, future time, and moved active binds without clock or mutation', () => {
  const r = rig({ sourceId: 'D227' }), req = request('D227'), plan = Control.prepare(r.rt, req);
  r.setNow(1100);
  Control.commit(r.rt, plan, req);
  let clockReads = 0;
  r.rt.now = () => { clockReads++; return 1100; };
  const original = structuredClone(r.state[Control.STORE_KEY]);
  for (const mutate of [
    candidate => { candidate.effects[0].sourceRowSha256 = '0'.repeat(64); },
    candidate => { candidate.effects[0].startedAt = 1101; candidate.effects[0].expiresAt = 11101; },
    candidate => { candidate.receipts[0].readyAt = Number.MAX_SAFE_INTEGER; },
    candidate => { candidate.receipts[0].stateId = 'other-run'; }
  ]) {
    const candidate = structuredClone(original);
    mutate(candidate);
    assert.equal(Control.validateState(r.rt, candidate, 1200), false);
  }
  const moved = { ...r.state.monsters.m1, nodeRole: 'mouth' };
  r.state.monsters.m1 = moved;
  assert.equal(Control.validateState(r.rt, original, 1200), false, 'active D227 checkpoint must retain its pinned node');
  assert.equal(clockReads, 0, 'pure detached validation never samples or advances the runtime clock');
  assert.equal(r.state[Control.STORE_KEY].effects.length, 1, 'validation leaves live state unchanged');
});

test('public item metadata and projections remain explicitly gated', () => {
  assert.equal(Control.DATA.available, false);
  assert.equal(Control.DATA.integrationStatus, 'PENDING_ROOT_CONSUMER_WIRING');
  assert.equal(Object.isFrozen(Control.DATA), true);
  assert.equal(Object.isFrozen(Control.DATA.source.items[0].source), true);
  const r = rig();
  assert.deepEqual(Control.snapshot(r.rt, 'p1', { at: r.now }), { available: false, activeEffects: [] });
});

test('reset clears only active temporary effects and keeps spent stock/cooldown/receipts', () => {
  const r = rig({ sourceId: 'D227' }), req = request('D227'), plan = Control.prepare(r.rt, req);
  r.setNow(1100);
  Control.commit(r.rt, plan, req);
  assert.equal(Control.reset(r.rt), true);
  assert.equal(r.state.items['item-1'].uses, 1);
  assert.equal(r.state.items['item-1'].readyAt, 31100);
  assert.equal(r.state.monsterControlItemsI011.effects.length, 0);
  assert.equal(r.state.monsterControlItemsI011.receipts.length, 1);
  assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 1200 }), true);
});

test('read-only payment destinations reject without a partial charge', () => {
  const r = rig(), req = request(), plan = Control.prepare(r.rt, req);
  Object.defineProperty(r.state.items['item-1'], 'readyAt', { value: 0, writable: false, enumerable: true, configurable: false });
  r.setNow(1100);
  assert.throws(() => Control.commit(r.rt, plan, req), /destination/i);
  assert.equal(r.state.players.p1.sanity, 100);
  assert.equal(r.state.items['item-1'].uses, 3);
  assert.equal(r.state.monsters.m1.targetId, 'p1');
  assert.equal(r.state.monsterControlItemsI011, undefined);
});

test('replacement retires only the privately bound instance and detached validation remains strict', () => {
  const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
  Control.use(r.rt, req);
  const paid = structuredClone(r.state[Control.STORE_KEY]);
  r.state.monsters.m1 = { id: 'm1', nodeRole: 'hall', roomId: r.rt.room.roomId };
  assert.equal(Control.validateState(r.rt, paid, 1), false);
  assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm1', fromNode: 'hall', toNode: 'mouth', at: 1 }), true);
  assert.equal(Control.canMoveNode(r.rt, { monsterId: 'm2', fromNode: 'hall', toNode: 'mouth', at: 1 }), true);
  assert.equal(Control.canTarget(r.rt, 'm2', 'p2', { at: 1 }), true);
  r.setNow(40000);
  assert.equal(Control.tick(r.rt), 1);
  assert.equal(Control.validateState(r.rt, r.state[Control.STORE_KEY], 40000), true);
  assert.equal(r.state.items['item-1'].uses, 1);
  assert.equal(r.state[Control.STORE_KEY].receipts.length, 1);
});

test('cleanup on either side of phase advancement archives paid authority and revokes tokens', () => {
  for (const advanceFirst of [false, true]) {
    const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
    const paid = Control.use(r.rt, req);
    r.setNow(30000);
    const pending = Control.prepare(r.rt, req);
    if (advanceFirst) r.state.extensions.campaign.phaseId = 'phase-2';
    assert.equal(Control.reset(r.rt), true);
    if (!advanceFirst) {
      const restoredClosed = { state: structuredClone(r.state), room: structuredClone(r.rt.room), now: () => 30000 };
      assert.equal(Control.validateState(restoredClosed, restoredClosed.state[Control.STORE_KEY], 30000), true);
      restoredClosed.state.extensions.campaign.phaseId = 'phase-2';
      assert.equal(Control.transitionPhase(restoredClosed), true);
      assert.deepEqual(Control.retryPaid(restoredClosed, req, { at: 30000 }).receipt, paid.receipt);
    }
    if (!advanceFirst) r.state.extensions.campaign.phaseId = 'phase-2';
    assert.equal(Control.transitionPhase(r.rt), true);
    assert.throws(() => Control.commit(r.rt, pending, req));
    assert.deepEqual(Control.retryPaid(r.rt, req, { at: 30000 }).receipt, paid.receipt);
    assert.throws(() => Control.retryPaid(r.rt, { ...req, signature: 'different' }, { at: 30000 }));
    const next = { ...req, commandId: 'phase-two', signature: 'signed-two' };
    assert.equal(Control.use(r.rt, next).committed, true);
    assert.equal(r.state.items['item-1'].uses, 0);
    assert.equal(r.state[Control.STORE_KEY].receipts.length, 2);
    assert.deepEqual(r.state[Control.STORE_KEY].archivedPhases, ['phase-1']);
    const restored = { state: structuredClone(r.state), room: structuredClone(r.rt.room), now: () => 30000 };
    assert.equal(Control.validateState(restored, restored.state[Control.STORE_KEY], 30000), true);
    assert.equal(Control.bindRestored(restored, 30000), true);
    assert.deepEqual(Control.retryPaid(restored, req, { at: 30000 }).receipt, paid.receipt);
  }
});

test('detached validation enforces paid resource bounds and structural historical references', () => {
  const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
  Control.use(r.rt, req);
  const check = mutate => {
    const copy = { state: structuredClone(r.state), room: structuredClone(r.rt.room) };
    mutate(copy.state);
    return Control.validateState(copy, copy.state[Control.STORE_KEY], 1);
  };
  assert.equal(check(s => { s.items['item-1'].uses = 2; }), false);
  assert.equal(check(s => { s.items['item-1'].readyAt = 0; }), false);
  assert.equal(check(s => { s.items['item-1'].uses = 0; s.items['item-1'].spent = false; }), false);
  assert.equal(check(s => { s.players.p1.physicalRoomId = 'elsewhere'; }), false);
  assert.equal(check(s => { s.monsters.m1.physicalRoomId = 'elsewhere'; }), false);
  assert.equal(check(s => { s.monsters.m1.nodeRole = 'invalid'; }), false);
  assert.equal(check(s => { s.items['item-1'].owner = 'p2'; s.players.p1.connected = false; s.players.p1.sanity = 100; s.items['item-1'].uses = 0; s.items['item-1'].spent = true; }), true);
  Control.reset(r.rt);
  assert.equal(check(s => { s[Control.STORE_KEY].receipts[0].monsterId = 'invented'; }), false);
  assert.equal(check(s => { delete s.monsters.m1; }), true, 'recorded historical identity survives retirement');
});


test('staged phase prepare is pure, including throwing clocks, and preserves pending authority', () => {
  const r = rig({ sourceId: 'D227', now: 0 }), req = request('D227');
  Control.use(r.rt, req); Control.reset(r.rt);
  r.state.extensions.campaign.phaseId = 'phase-2'; r.setNow(30000);
  const store = r.state[Control.STORE_KEY], before = JSON.stringify(r.state);
  const plan = Control.prepare(r.rt, req);
  assert.equal(r.state[Control.STORE_KEY], store); assert.equal(JSON.stringify(r.state), before);
  r.onNow(() => { throw Error('clock failure'); });
  assert.throws(() => Control.prepare(r.rt, req), /clock failure/);
  assert.equal(r.state[Control.STORE_KEY], store); assert.equal(JSON.stringify(r.state), before);
  const result = Control.commit(r.rt, plan, { ...req, commandId: 'new-phase', signature: 'new-sig' });
  assert.equal(result.committed, true); assert.deepEqual(r.state[Control.STORE_KEY].archivedPhases, ['phase-1']);
  assert.equal(Control.commit(r.rt, plan, { ...req, commandId: 'new-phase', signature: 'new-sig' }).duplicate, true);
});

test('receipt stock follows sequence while allowing intervening consumption and reordered arrays', () => {
  const r = rig({ sourceId: 'D213', now: 0 }), req = request();
  Control.use(r.rt, req); r.state.items['item-1'].uses = 1; r.setNow(20000);
  r.state.monsters.m1.targetId = 'p1';
  Control.use(r.rt, { ...req, commandId: 'second', signature: 'second-sig' });
  Control.reset(r.rt);
  const ledger = structuredClone(r.state[Control.STORE_KEY]); ledger.receipts.reverse();
  assert.equal(Control.validateState(r.rt, ledger, 20000), true);
  ledger.receipts[0].usesAfter = 2;
  assert.equal(Control.validateState(r.rt, ledger, 20000), false);
});
