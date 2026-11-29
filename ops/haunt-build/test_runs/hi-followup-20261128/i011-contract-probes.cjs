'use strict';
const { test, after } = require('node:test');
const A = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const content = path.join(root, 'gameplay-dev/minotaur-scene/sandbox/content');
const M = require(path.join(content, 'monster-control-items.cjs'));
const Room = require(path.join(content, '../contract.cjs'));
const C = require(path.join(content, 'catalog.cjs'));
const observations = {};
const copy = structuredClone;
function rig(sourceId = 'D227', at = 0, room = Room.layouts[0]) {
  let time = at, callback;
  const state = {
    id: 'sol-i011', scenarioId: 'isolated-contract', generation: 1, lifecycle: 'RUNNING',
    roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    anchorIds: [...C.roles], extensions: { campaign: { runId: 'sol-run', phaseId: 'one' } },
    players: {
      a: { id: 'a', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: ['i'] },
      b: { id: 'b', connected: true, health: 100, sanity: 100, nodeRole: 'spine', inventory: [] }
    },
    items: { i: { id: 'i', typeId: sourceId, owner: 'a', uses: sourceId === 'D213' ? 3 : 2 } },
    monsters: {
      x: { id: 'x', nodeRole: 'hall', targetId: 'a', chasingActorId: 'a' },
      y: { id: 'y', nodeRole: 'spine', targetId: 'b' }
    }
  };
  const rt = { state, room: copy(room), now() { const fn = callback; callback = undefined; if (fn) fn(); return time; } };
  const req = { actorId: 'a', itemId: 'i', target: 'monster:x', commandId: 'cmd-1', signature: 'signed-payload-1' };
  return { rt, state, req, time: v => { time = v; }, callback: fn => { callback = fn; } };
}
function paid(source = 'D227', at = 0, room) { const r = rig(source, at, room); r.token = M.prepare(r.rt, r.req); r.result = M.commit(r.rt, r.token, r.req); return r; }
function wire(r) { return JSON.stringify(r.rt.state); }
function move(r, id = 'x', at = 1) { return M.canMoveNode(r.rt, { monsterId: id, fromNode: r.rt.state.monsters[id].nodeRole, toNode: 'mouth', at }); }
function obs(name, value) { observations[name] = value; return value; }
after(() => fs.writeFileSync(path.join(__dirname, 'observations.json'), JSON.stringify(observations, null, 2) + '\n'));

test('zero-based clock, optional physical fields, exact payment and expiry in both rooms', () => {
  for (const room of Room.layouts) for (const source of ['D213', 'D227']) {
    const r = paid(source, 0, room), before = wire(r);
    A.equal(r.state.players.a.sanity, 90);
    A.equal(r.state.items.i.uses, source === 'D213' ? 2 : 1);
    A.equal(r.state.items.i.readyAt, source === 'D213' ? 20000 : 30000);
    A.equal(r.result.receipt.expiresAt, 10000);
    if (source === 'D213') {
      A.equal(r.state.monsters.x.targetId, null);
      A.equal(M.losesNode(r.rt, 'x', 'a', { at: 9999 }), true);
      A.equal(M.canTarget(r.rt, 'x', 'b', { at: 9999 }), true);
      A.equal(M.canTarget(r.rt, 'y', 'a', { at: 9999 }), true);
      A.equal(M.losesNode(r.rt, 'x', 'a', { at: 10000 }), false);
    } else {
      A.equal(move(r, 'x', 9999), false); A.equal(move(r, 'x', 10000), true);
      A.equal(M.canTarget(r.rt, 'x', 'a', { at: 9999 }), true);
      A.equal(r.state.monsters.x.targetId, 'a');
    }
    A.equal(wire(r), before);
  }
});
test('D213 rejects absent lock and preserves unrelated chasing pointer', () => {
  const r = rig('D213'); r.state.monsters.x.targetId = 'b'; const before = wire(r);
  A.throws(() => M.prepare(r.rt, r.req)); A.equal(wire(r), before);
  r.state.monsters.x.targetId = 'a'; r.state.monsters.x.chasingActorId = 'b';
  M.use(r.rt, r.req); A.equal(r.state.monsters.x.chasingActorId, 'b');
});
test('opaque token rejects clones and foreign runtime without consuming original authority', () => {
  const r = rig(), token = M.prepare(r.rt, r.req);
  A.equal(JSON.stringify(token), '{}'); A.equal(Object.isFrozen(token), true);
  A.throws(() => M.commit(r.rt, copy(token), r.req));
  A.throws(() => M.commit(rig().rt, token, r.req));
  A.equal(M.commit(r.rt, token, r.req).committed, true);
});
for (const part of ['actor', 'item', 'monster', 'players', 'items', 'monsters', 'state', 'room', 'store']) {
  test(`replaced ${part} between prepare and commit rejects no additional payment`, () => {
    const r = rig(), token = M.prepare(r.rt, r.req);
    const replace = () => {
      if (part === 'actor') r.rt.state.players.a = copy(r.rt.state.players.a);
      else if (part === 'item') r.rt.state.items.i = copy(r.rt.state.items.i);
      else if (part === 'monster') r.rt.state.monsters.x = copy(r.rt.state.monsters.x);
      else if (part === 'room') r.rt.room = copy(r.rt.room);
      else if (part === 'state') r.rt.state = copy(r.rt.state);
      else if (part === 'store') r.rt.state[M.STORE_KEY] = {};
      else r.rt.state[part] = { ...r.rt.state[part] };
    };
    replace(); const before = wire(r); A.throws(() => M.commit(r.rt, token, r.req)); A.equal(wire(r), before);
  });
  test(`clock callback replaces ${part} and throws: no module payment`, () => {
    const r = rig(), token = M.prepare(r.rt, r.req);
    r.callback(() => {
      if (part === 'actor') r.rt.state.players.a = copy(r.rt.state.players.a);
      else if (part === 'item') r.rt.state.items.i = copy(r.rt.state.items.i);
      else if (part === 'monster') r.rt.state.monsters.x = copy(r.rt.state.monsters.x);
      else if (part === 'room') r.rt.room = copy(r.rt.room);
      else if (part === 'state') r.rt.state = copy(r.rt.state);
      else if (part === 'store') r.rt.state[M.STORE_KEY] = {};
      else r.rt.state[part] = { ...r.rt.state[part] };
      throw Error('intentional callback error');
    });
    A.throws(() => M.commit(r.rt, token, r.req));
    A.equal(r.rt.state.players.a.sanity, 100); A.equal(r.rt.state.items.i.uses, 2);
  });
}
test('clock callback reset during prepare revokes in-flight authority', () => {
  const r = rig(); r.callback(() => M.reset(r.rt)); let result, error;
  try { result = M.commit(r.rt, M.prepare(r.rt, r.req), r.req); } catch (e) { error = e.message; }
  obs('reset-during-prepare', { result, error, sanity: r.state.players.a.sanity, uses: r.state.items.i.uses });
  A.equal(r.state.players.a.sanity, 100, 'reset inside prepare clock must prevent later debit');
});
test('clock callback reset during commit rejects no payment', () => {
  const r = rig(), token = M.prepare(r.rt, r.req); r.callback(() => M.reset(r.rt));
  A.throws(() => M.commit(r.rt, token, r.req)); A.equal(r.state.players.a.sanity, 100);
});
test('reentrant same token rejects and outer commit pays exactly once', () => {
  const r = rig(), token = M.prepare(r.rt, r.req); let error;
  r.callback(() => { try { M.commit(r.rt, token, r.req); } catch (e) { error = e.message; } });
  M.commit(r.rt, token, r.req); A.match(error, /consumed/); A.equal(r.state.players.a.sanity, 90);
  A.equal(r.state[M.STORE_KEY].receipts.length, 1);
});
test('reentrant different token payment survives throwing outer callback without second debit', () => {
  const r = rig(), one = M.prepare(r.rt, r.req), two = M.prepare(r.rt, r.req);
  r.callback(() => { M.commit(r.rt, two, { ...r.req, commandId: 'nested' }); throw Error('after valid nested payment'); });
  A.throws(() => M.commit(r.rt, one, r.req)); A.equal(r.state.players.a.sanity, 90);
  A.equal(r.state[M.STORE_KEY].receipts.length, 1);
});
test('invalid negative, backward, fractional, unsafe and overflowing clocks reject before payment', () => {
  for (const time of [-1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER - 100]) {
    const r = rig(), token = M.prepare(r.rt, r.req); r.time(time);
    A.throws(() => M.commit(r.rt, token, r.req)); A.equal(r.state.players.a.sanity, 100);
  }
  const r = rig('D227', 10), token = M.prepare(r.rt, r.req); r.time(9); A.throws(() => M.commit(r.rt, token, r.req));
});
test('readonly payment fields reject atomically', () => {
  for (const [part, key] of [['actor','sanity'],['item','uses'],['item','spent'],['item','readyAt'],['monster','controlInstanceId'],['state',M.STORE_KEY]]) {
    const r = rig(), token = M.prepare(r.rt, r.req);
    const object = part === 'actor' ? r.state.players.a : part === 'item' ? r.state.items.i : part === 'monster' ? r.state.monsters.x : r.state;
    Object.defineProperty(object, key, { value: object[key], writable: false, enumerable: true, configurable: true });
    const before = wire(r); A.throws(() => M.commit(r.rt, token, r.req)); A.equal(wire(r), before);
  }
});
test('paid token exact retries are immutable and mismatching signature rejects', () => {
  const r = paid(), before = wire(r), duplicate = M.commit(r.rt, r.token, r.req);
  A.equal(duplicate.duplicate, true); A.equal(Object.isFrozen(duplicate.receipt), true);
  A.deepEqual(duplicate.receipt, r.result.receipt);
  A.throws(() => M.commit(r.rt, r.token, { ...r.req, signature: 'different-payload' })); A.equal(wire(r), before);
});
test('fresh plan duplicate command after cooldown returns old receipt with no new debit', () => {
  const r = paid(); r.time(30000); const before = wire(r);
  const result = M.commit(r.rt, M.prepare(r.rt, r.req), r.req);
  A.equal(result.duplicate, true); A.equal(wire(r), before);
  const changed = { ...r.req, signature: 'different-payload' };
  A.throws(() => M.commit(r.rt, M.prepare(r.rt, changed), changed)); A.equal(wire(r), before);
});
test('token that recognized prior paid command remains exact-retryable', () => {
  const r = paid(); r.time(30000); const token = M.prepare(r.rt, r.req);
  A.equal(M.commit(r.rt, token, r.req).duplicate, true);
  let result, error; try { result = M.commit(r.rt, token, r.req); } catch (e) { error = e.message; }
  obs('repeated-deduplicated-token', { result, error }); A.equal(result?.duplicate, true);
});
test('paid effects survive item drop/transfer and D213 actor movement', () => {
  for (const source of ['D213', 'D227']) {
    const r = paid(source); r.state.items.i.owner = 'b'; r.state.players.a.inventory = []; r.state.players.b.inventory = ['i'];
    r.state.players.a.nodeRole = 'mouth';
    A.equal(M.validateState(r.rt, r.state[M.STORE_KEY], 1), true);
    if (source === 'D213') { A.equal(M.losesNode(r.rt, 'x', 'a', { at: 1 }), true); A.equal(M.losesNode(r.rt, 'x', 'b', { at: 1 }), false); }
    else A.equal(move(r), false);
  }
});
test('same-ID cloned marker does not inherit paid monster effect', () => {
  const r = paid(); r.state.monsters.x = copy(r.state.monsters.x); A.equal(move(r), true);
  A.equal(move(r, 'y'), true);
});
test('fresh same-ID monster replacement must not suppress unrelated targets or nodes', () => {
  const r = paid(); r.state.monsters.x = { id: 'x', nodeRole: 'hall', targetId: 'a' };
  const actual = obs('fresh-replacement-global-poison', { newMonsterCanMove: move(r), unrelatedCanMove: move(r, 'y'), unrelatedCanTarget: M.canTarget(r.rt, 'y', 'b', { at: 1 }), unrelatedLosesNode: M.losesNode(r.rt, 'y', 'b', { at: 1 }) });
  A.equal(actual.unrelatedCanTarget, true); A.equal(actual.unrelatedCanMove, true); A.equal(actual.unrelatedLosesNode, false);
});
test('expired replaced monster record does not permanently block unrelated queries', () => {
  const r = paid(); r.state.monsters.x = { id: 'x', nodeRole: 'hall' }; r.time(40000); M.tick(r.rt);
  const actual = obs('expired-replacement', { remainingEffects: r.state[M.STORE_KEY].effects.length, unrelatedCanTarget: M.canTarget(r.rt, 'y', 'b', { at: 40000 }), unrelatedCanMove: move(r, 'y', 40000) });
  A.equal(actual.unrelatedCanMove, true);
});
test('pure queries and checkpoint validation never read clock, mutate state, or advance clock highwater', () => {
  const r = paid(), before = wire(r); let reads = 0; r.rt.now = () => { reads++; return 30000; };
  M.canTarget(r.rt, 'x', 'a', { at: 1 }); M.losesNode(r.rt, 'x', 'a', { at: 1 }); move(r);
  M.snapshot(r.rt, 'a', { at: 1 }); A.equal(M.validateState(r.rt, copy(r.state[M.STORE_KEY]), 9000000), true);
  A.equal(reads, 0); A.equal(wire(r), before); A.equal(M.prepare(r.rt, { ...r.req, commandId: 'two' }) !== null, true);
});
test('savedAt exact start/expiry, source tamper, duplicate IDs, missing receipt reject without side effects', () => {
  const r = paid('D227', 100), store = r.state[M.STORE_KEY], before = wire(r);
  A.equal(M.validateState(r.rt, store, 99), false); A.equal(M.validateState(r.rt, store, 100), true);
  A.equal(M.validateState(r.rt, store, 10100), true);
  A.equal(M.validateState(r.rt, store), false);
  for (const mutate of [s => { s.effects[0].sourceRowSha256 = '0'.repeat(64); }, s => { s.receipts = []; }, s => { s.effects.push(copy(s.effects[0])); }, s => { s.receipts.push(copy(s.receipts[0])); }, s => { s.nextId = 1; }, s => { s.effects[0].expiresAt++; }, s => { s.receipts[0].readyAt++; }]) {
    const s = copy(store); mutate(s); A.equal(M.validateState(r.rt, s, 100), false);
  }
  A.equal(wire(r), before);
});
test('saved resource refill and cooldown erasure must fail paid receipt consistency', () => {
  const r = paid(); const store = copy(r.state[M.STORE_KEY]); r.state.items.i.uses = 2; r.state.items.i.readyAt = 0;
  const accepted = obs('restored-resources-refilled', { accepted: M.validateState(r.rt, store, 1), item: copy(r.state.items.i), receipt: store.receipts[0] });
  A.equal(accepted.accepted, false);
});
test('historical paid receipt must reject an unknown monster ID', () => {
  const r = paid(); M.reset(r.rt); const store = copy(r.state[M.STORE_KEY]); store.receipts[0].monsterId = 'does-not-exist';
  const accepted = M.validateState(r.rt, store, 1); obs('unknown-receipt-monster', { accepted }); A.equal(accepted, false);
});
test('detached restored effects need trusted binding; exact remaining interval survives restore', () => {
  const r = paid(), rt = { state: copy(r.state), room: copy(r.rt.room), now: () => 4000 };
  A.equal(M.validateState(rt, rt.state[M.STORE_KEY], 4000), true);
  A.equal(M.canMoveNode(rt, { monsterId: 'x', fromNode: 'hall', toNode: 'mouth', at: 4000 }), true);
  A.equal(M.bindRestored(rt, 4000), true);
  A.equal(M.canMoveNode(rt, { monsterId: 'x', fromNode: 'hall', toNode: 'mouth', at: 9999 }), false);
  A.equal(M.canMoveNode(rt, { monsterId: 'x', fromNode: 'hall', toNode: 'mouth', at: 10000 }), true);
});
test('reset preserves resources/history and revokes existing pending and completed plans', () => {
  const r = paid(), paidToken = r.token; r.time(30000); const pending = M.prepare(r.rt, r.req);
  A.equal(M.reset(r.rt), true); const before = wire(r);
  A.throws(() => M.commit(r.rt, pending, r.req)); A.throws(() => M.commit(r.rt, paidToken, r.req)); A.equal(wire(r), before);
  A.equal(r.state.items.i.uses, 1); A.equal(r.state.items.i.readyAt, 30000); A.equal(r.state[M.STORE_KEY].receipts.length, 1);
});
test('overlapping copies pin until last absolute expiry without adding durations', () => {
  const r = paid(); r.state.items.j = { id: 'j', typeId: 'D227', owner: 'a', uses: 2 }; r.state.players.a.inventory.push('j'); r.time(2000);
  M.use(r.rt, { ...r.req, itemId: 'j', commandId: 'cmd-j', signature: 'signed-j' });
  A.equal(move(r, 'x', 10000), false); A.equal(move(r, 'x', 12000), true);
  A.equal(r.state[M.STORE_KEY].effects.length, 2); A.equal(r.state.players.a.sanity, 80);
});
test('actor/item/target admission matrix rejects invalid contexts without mutation', () => {
  for (const change of [
    r => { r.state.players.a.connected = false; }, r => { r.state.players.a.health = 0; },
    r => { r.state.players.a.sanity = 9; }, r => { r.state.players.a.roomId = 'wrong'; },
    r => { r.state.players.a.physicalRoomId = 'wrong'; }, r => { r.state.players.a.inventory = []; },
    r => { r.state.items.i.owner = 'b'; }, r => { r.state.items.i.typeId = 'D1'; },
    r => { r.state.items.i.uses = 0; }, r => { r.state.items.i.uses = 0.5; },
    r => { r.state.items.i.spent = true; }, r => { r.state.items.i.readyAt = 1; },
    r => { r.state.monsters.x.roomId = 'wrong'; }, r => { r.state.monsters.x.nodeRole = 'wrong'; },
    r => { r.req.target = 'x'; }, r => { r.req.target = 'monster:does-not-exist'; }
  ]) { const r = rig(); change(r); const before = wire(r); A.throws(() => M.prepare(r.rt, r.req)); A.equal(wire(r), before); }
});
test('optional monster HP, activity, species, gaze, and actor node are not invented admission limits', () => {
  const r = rig(); r.state.monsters.x.health = 0; r.state.monsters.x.active = false; r.state.monsters.x.species = 'unknown';
  delete r.state.players.a.nodeRole; A.equal(M.use(r.rt, r.req).committed, true);
});
test('all callback authority replacements without throws reject at prepare and commit', () => {
  for (const stage of ['prepare', 'commit']) for (const part of ['actor','item','monster','players','items','monsters','room','state']) {
    const r = rig(), token = stage === 'commit' ? M.prepare(r.rt, r.req) : null;
    r.callback(() => {
      if (part === 'actor') r.rt.state.players.a = copy(r.rt.state.players.a);
      else if (part === 'item') r.rt.state.items.i = copy(r.rt.state.items.i);
      else if (part === 'monster') r.rt.state.monsters.x = copy(r.rt.state.monsters.x);
      else if (part === 'room') r.rt.room = copy(r.rt.room);
      else if (part === 'state') r.rt.state = copy(r.rt.state);
      else r.rt.state[part] = { ...r.rt.state[part] };
    });
    A.throws(() => stage === 'commit' ? M.commit(r.rt, token, r.req) : M.prepare(r.rt, r.req));
    A.equal(r.rt.state.players.a.sanity, 100); A.equal(r.rt.state.items.i.uses, 2);
  }
});
test('prepare callbacks that throw, including reset, cannot produce a token or payment', () => {
  const r = rig(); r.callback(() => { M.reset(r.rt); throw Error('prepare callback error'); });
  A.throws(() => M.prepare(r.rt, r.req)); A.equal(r.state.players.a.sanity, 100); A.equal(r.state[M.STORE_KEY], undefined);
});
test('effect provenance rejects unknown actor, item, monster, mismatched paid receipt and future times', () => {
  const r = paid('D227', 100), original = r.state[M.STORE_KEY];
  for (const mutate of [
    s => { s.effects[0].actorId = 'unknown'; }, s => { s.effects[0].itemId = 'unknown'; },
    s => { s.effects[0].monsterId = 'unknown'; }, s => { s.receipts[0].actorId = 'b'; },
    s => { s.receipts[0].monsterInstanceId = 'wrong'; }, s => { s.effects[0].sourceId = 'D213'; },
    s => { s.effects[0].startedAt = s.receipts[0].startedAt = 101; s.effects[0].expiresAt = s.receipts[0].expiresAt = 10101; s.receipts[0].readyAt = 30101; },
    s => { s.effects[0].phaseId = 'wrong'; }
  ]) { const s = copy(original); mutate(s); A.equal(M.validateState(r.rt, s, 100), false); }
});
test('checkpoint actor and monster physical room mismatches must reject', () => {
  const actual = {};
  for (const part of ['actor','monster']) {
    const r = paid(); (part === 'actor' ? r.state.players.a : r.state.monsters.x).physicalRoomId = 'another-room';
    actual[part] = M.validateState(r.rt, copy(r.state[M.STORE_KEY]), 1);
  }
  obs('checkpoint-entity-room-mismatch', actual); A.equal(actual.actor, false); A.equal(actual.monster, false);
});
test('zero-stock checkpoint cannot remain unspent against its paid receipt', () => {
  const r = paid(); r.time(30000); M.use(r.rt, { ...r.req, commandId: 'cmd-last', signature: 'last' });
  A.equal(r.state.items.i.uses, 0); A.equal(r.state.items.i.spent, true);
  r.state.items.i.spent = false;
  const accepted = M.validateState(r.rt, copy(r.state[M.STORE_KEY]), 30000);
  obs('checkpoint-unspent-zero-stock', { accepted }); A.equal(accepted, false);
});
test('Web actor FREE rule is enforced before payment without inventing a provider bridge', () => {
  for (const status of ['FREE', 'CAPTURED', 'TRAPPED']) {
    const r = rig(); r.state.scenarioId = 'H3-01.the-queen';
    r.state.extensions.webHaunts = { scenarioId: r.state.scenarioId, status: 'ACTIVE', participants: { a: { status } } };
    if (status === 'FREE') A.equal(M.use(r.rt, r.req).committed, true);
    else { const before = wire(r); A.throws(() => M.prepare(r.rt, r.req)); A.equal(wire(r), before); }
  }
});
test('phase cleanup preserves paid history without preventing eligible later-phase use', () => {
  const r = paid(); M.reset(r.rt); r.state.extensions.campaign.phaseId = 'two'; r.time(30000);
  let result, error;
  try { result = M.use(r.rt, { ...r.req, commandId: 'phase-two-use', signature: 'phase-two-signed' }); }
  catch (e) { error = e.message; }
  obs('phase-cleanup-reuse', { result, error, sanity: r.state.players.a.sanity, uses: r.state.items.i.uses, receipts: r.state[M.STORE_KEY].receipts.length });
  A.equal(result?.committed, true, 'retained old receipts must not invalidate the new phase store');
});
