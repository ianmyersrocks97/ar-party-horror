'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Control = require('./monster-control-items.cjs');
const Native = require('./monster-control-runtime.cjs');
const { layouts } = require('../contract.cjs');

// Real ContentRuntime/native command ledger, with explicitly unpublished item
// fixtures. No global catalog patch and no claim to wired HTTP/World consumers.
function rig(source = 'D227', room = layouts[0], actorId = 'a') {
  let now = 1000;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now });
  rt.join(actorId); rt.join('peer'); rt.start(actorId, 'H6-02.light-ritual');
  const itemId = `fixture-${source}`;
  rt.state.items[itemId] = { id: itemId, typeId: source, owner: actorId, uses: source === 'D213' ? 3 : 2,
    readyAt: 0, spent: false, nodeRole: 'hall' };
  rt.state.players[actorId].inventory.push(itemId);
  rt.state.monsters.selected = { id: 'selected', nodeRole: 'hall', previousNode: 'spine', nextNode: 'mouth',
    targetId: actorId, chasingActorId: actorId, roomId: room.roomId };
  const command = { actor: actorId, commandId: 'item-use', generation: rt.state.generation,
    type: 'use', payload: { itemId, target: 'monster:selected' } };
  return { rt, command, itemId, actorId, set: at => { now = at; } };
}
const stock = r => [r.rt.state.players[r.actorId].sanity, r.rt.state.items[r.itemId].uses];
const key = command => `${command.actor}:${command.commandId}`;

test('native adapter pays each source once in both actual room runtimes without opening catalog availability', () => {
  for (const room of layouts) for (const source of ['D213', 'D227']) {
    const r = rig(source, room), beforeEvents = JSON.stringify(r.rt.state.events);
    let hook = 0;
    const paid = Native.apply(r.rt, r.command, result => {
      hook++;
      assert.equal(r.rt.seen.get(key(r.command)), JSON.stringify(r.command), 'native ledger precedes hook');
      assert.equal(result.committed, true);
    });
    assert.deepEqual(stock(r), [90, source === 'D213' ? 2 : 1]);
    assert.equal(r.rt.state.items[r.itemId].readyAt, source === 'D213' ? 21000 : 31000);
    assert.equal(paid.receipt.expiresAt, 11000);
    assert.equal(Object.isFrozen(paid.receipt), true);
    assert.equal(Native.apply(r.rt, r.command, () => { hook++; }).duplicate, true);
    r.rt.command(r.command); // Actual native retry short-circuit recognizes it.
    assert.deepEqual(stock(r), [90, source === 'D213' ? 2 : 1]);
    assert.equal(hook, 1);
    assert.equal(JSON.stringify(r.rt.state.events), beforeEvents, 'no raw receipt event is published');
  }
  assert.equal(C.itemTypes.some(row => Native.own(row.id)), false);
  assert.equal(Control.DATA.available, false);
});

test('native envelope length and real UUID run identity fit bounded module receipts', () => {
  const r = rig('D227', layouts[0], 'a'.repeat(40));
  r.command.commandId = 'c'.repeat(120);
  assert.equal(key(r.command).length, 161);
  assert.match(r.rt.state.id, /^[0-9a-f-]{36}$/);
  const result = Native.apply(r.rt, r.command);
  assert.match(result.receipt.commandId, /^native:[a-f0-9]{64}$/);
  assert.match(result.receipt.signature, /^[a-f0-9]{64}$/);
  assert.equal(Native.validateCheckpoint(r.rt.state, r.rt.room, r.rt.seen, 1000), true);
});

test('post-payment hook failure is retryable without paying or invoking the hook twice', () => {
  const r = rig('D213'); let calls = 0;
  assert.throws(() => Native.apply(r.rt, r.command, () => { calls++; throw Error('downstream failed'); }), /downstream failed/);
  assert.deepEqual(stock(r), [90, 2]);
  assert.equal(r.rt.state.monsters.selected.targetId, null);
  assert.equal(r.rt.seen.get(key(r.command)), JSON.stringify(r.command));
  const paid = Native.apply(r.rt, r.command, () => { calls++; });
  assert.equal(paid.duplicate, true); assert.equal(calls, 1);
  assert.throws(() => Native.apply(r.rt, { ...r.command, payload: { ...r.command.payload, target: 'monster:other' } }), /mismatch/);
  assert.deepEqual(stock(r), [90, 2]);
});

test('native ledger insertion bypasses overridden callbacks and refuses full or inconsistent ledgers before cost', () => {
  const r = rig();
  r.rt.seen.set = () => { throw Error('must not call override between payment and ledger'); };
  Native.apply(r.rt, r.command);
  assert.equal(Map.prototype.get.call(r.rt.seen, key(r.command)), JSON.stringify(r.command));
  for (const broken of ['capacity', 'missing-receipt', 'wrong-signature', 'not-map']) {
    const x = rig();
    if (broken === 'capacity') for (let n = 0; n < 4096; n++) x.rt.seen.set(`fixture:${n}`, '{}');
    if (broken === 'missing-receipt') x.rt.seen.set(key(x.command), JSON.stringify(x.command));
    if (broken === 'wrong-signature') x.rt.seen.set(key(x.command), '{}');
    if (broken === 'not-map') x.rt.seen = {};
    assert.throws(() => Native.apply(x.rt, x.command));
    assert.deepEqual(stock(x), [100, 2]);
    assert.equal(x.rt.state[Control.STORE_KEY], undefined);
  }
});

test('clock callbacks cannot replace native ledger, command, namespace or clock before either payment sample', () => {
  const changes = [
    r => { r.rt.seen = new Map(r.rt.seen); },
    r => { r.command.commandId = 'changed'; },
    r => { r.command.payload.target = 'monster:other'; },
    r => { r.rt.room = structuredClone(r.rt.room); },
    r => { r.rt.state.generation++; },
    r => { r.rt.now = () => 1000; },
    r => { r.rt.state.monsters = { ...r.rt.state.monsters }; },
    r => { try { Native.apply(r.rt, r.command); } catch {} }
  ];
  for (const sample of [1, 2]) for (const change of changes) {
    const r = rig(); let reads = 0;
    r.rt.now = () => { if (++reads === sample) change(r); return 1000; };
    assert.throws(() => Native.apply(r.rt, r.command));
    assert.deepEqual(stock(r), [100, 2]);
    assert.equal(r.rt.state[Control.STORE_KEY], undefined);
  }
});

test('advancing clocks work; backwards, unsafe and throwing callbacks cannot partially pay', () => {
  const r = rig(); let time = 1000;
  r.rt.now = () => time++;
  const result = Native.apply(r.rt, r.command);
  assert.equal(result.receipt.startedAt, 1001);
  assert.equal(result.receipt.readyAt, 31001);
  for (const times of [[1000, 999], [NaN], [-1], [Number.MAX_SAFE_INTEGER], [Infinity]]) {
    const x = rig(); let n = 0;
    x.rt.now = () => times[Math.min(n++, times.length - 1)];
    assert.throws(() => Native.apply(x.rt, x.command));
    assert.deepEqual(stock(x), [100, 2]);
    assert.equal(x.rt.seen.size, 0);
  }
  const x = rig(); const clock = () => { throw Error('clock offline'); }; x.rt.now = clock;
  assert.throws(() => Native.apply(x.rt, x.command), /clock offline/);
  assert.equal(x.rt.now, clock); assert.deepEqual(stock(x), [100, 2]);
});

test('a downstream state replacement never receives old payment or native retry writes', () => {
  const r = rig(), original = r.rt.state, oldLedger = r.rt.seen;
  const replacement = structuredClone(original); replacement.id = 'replacement';
  const freshLedger = new Map();
  assert.throws(() => Native.apply(r.rt, r.command, () => { r.rt.state = replacement; r.rt.seen = freshLedger; }), /context changed/);
  assert.equal(original.players.a.sanity, 90);
  assert.equal(oldLedger.get(key(r.command)), JSON.stringify(r.command));
  assert.equal(replacement.players.a.sanity, 100); assert.equal(freshLedger.size, 0);
  assert.equal(replacement[Control.STORE_KEY], undefined);
});

test('caught downstream reentry invalidates the outer response but keeps one paid ledger entry', () => {
  const r = rig();
  assert.throws(() => Native.apply(r.rt, r.command, () => { try { Native.apply(r.rt, r.command); } catch {} }), /context changed/);
  assert.deepEqual(stock(r), [90, 1]); assert.equal(r.rt.seen.size, 1);
  assert.equal(Native.apply(r.rt, r.command).duplicate, true);
});

test('checkpoint validation binds every receipt to the exact native envelope and never reads the clock', () => {
  const r = rig(); Native.apply(r.rt, r.command);
  r.rt.now = () => { throw Error('validation must not read clock'); };
  const before = JSON.stringify(r.rt.state);
  assert.equal(Native.validateCheckpoint(r.rt.state, r.rt.room, r.rt.seen, 1500), true);
  for (const change of [
    (s, ledger) => ledger.clear(),
    (s, ledger) => ledger.set(key(r.command), JSON.stringify({ ...r.command, payload: { ...r.command.payload, target: 'monster:other' } })),
    s => { s[Control.STORE_KEY].receipts[0].signature = 'f'.repeat(64); },
    s => { s.items[r.itemId].uses = 2; },
    s => { s.monsters.selected.nodeRole = 'mouth'; },
    s => { delete s[Control.STORE_KEY].archivedPhases; },
    s => { delete s[Control.STORE_KEY]; },
    s => { s.lifecycle = 'STOPPED'; }
  ]) {
    const state = structuredClone(r.rt.state), ledger = new Map(r.rt.seen); change(state, ledger);
    assert.throws(() => Native.validateCheckpoint(state, r.rt.room, ledger, 1500));
  }
  assert.equal(JSON.stringify(r.rt.state), before);
});

test('trusted restore binds remaining absolute effect and exact paid retries without refund or implicit renewal', () => {
  for (const room of layouts) {
    const r = rig('D227', room); Native.apply(r.rt, r.command);
    const restored = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => 5000 });
    restored.state = structuredClone(r.rt.state); restored.seen = new Map(r.rt.seen);
    restored.state.players.a.connected = false;
    assert.equal(Native.restoreCheckpoint(restored, 1500), true);
    assert.equal(Control.canMoveNode(restored, { monsterId: 'selected', fromNode: 'hall', toNode: 'mouth', at: 10999 }), false);
    assert.equal(Control.canMoveNode(restored, { monsterId: 'selected', fromNode: 'hall', toNode: 'mouth', at: 11000 }), true);
    assert.equal(Native.apply(restored, r.command).duplicate, true);
    assert.equal(restored.state.players.a.sanity, 90); assert.equal(restored.state.items[r.itemId].uses, 1);
    assert.equal(restored.state.items[r.itemId].readyAt, 31000);
    assert.equal(restored.state.monsters.selected.nodeRole, 'hall');
  }
});

test('completed phase receipt remains native-retryable and checkpoint-valid after explicit phase transition', () => {
  const r = rig(); Native.apply(r.rt, r.command); r.set(31000);
  assert.equal(Control.reset(r.rt), true);
  r.rt.state.phaseId = 'next-phase'; assert.equal(Control.transitionPhase(r.rt), true);
  assert.equal(Native.apply(r.rt, r.command).duplicate, true);
  assert.equal(Native.validateCheckpoint(r.rt.state, r.rt.room, r.rt.seen, 31000), true);
  const next = { ...r.command, commandId: 'next-paid' };
  Native.apply(r.rt, next);
  assert.deepEqual(stock(r), [80, 0]);
  assert.equal(Native.validateCheckpoint(r.rt.state, r.rt.room, r.rt.seen, 31000), true);
});

test('legacy no-I011 checkpoints stay valid; partial old stores never silently discard paid history', () => {
  const r = rig();
  assert.equal(Native.validateCheckpoint(r.rt.state, r.rt.room, r.rt.seen, 1000), true);
  Native.apply(r.rt, r.command);
  delete r.rt.state[Control.STORE_KEY].identities;
  assert.throws(() => Native.restoreCheckpoint(r.rt, 1000), /unsupported legacy/);
  assert.deepEqual(stock(r), [90, 1]);
});

test('private clone projection strips raw ledger, instance markers, forged peer HUD and receipt events', () => {
  const r = rig('D213'); Native.apply(r.rt, r.command);
  r.rt.state.players.peer.monsterControl = { stolen: structuredClone(r.rt.state[Control.STORE_KEY]) };
  r.rt.state.events.push({ type: 'monster-control-item-committed', actorId: 'a', raw: r.rt.state[Control.STORE_KEY] });
  const before = JSON.stringify(r.rt.state);
  for (const viewer of [null, 'outsider', 'peer', 'a']) {
    const view = Native.project(r.rt, structuredClone(r.rt.state), viewer, { at: 2000 });
    assert.equal(view[Control.STORE_KEY], undefined);
    assert.equal(view.monsters.selected.controlInstanceId, undefined);
    assert.equal(view.events.some(e => e.type === 'monster-control-item-committed'), false);
    for (const [id, player] of Object.entries(view.players)) {
      if (id !== viewer) assert.equal(player.monsterControl, undefined);
      else assert.deepEqual(player.monsterControl.activeEffects,
        id === 'a' ? [{ sourceId: 'D213', monsterId: 'selected', expiresAt: 11000 }] : []);
    }
  }
  assert.equal(JSON.stringify(r.rt.state), before);
  assert.throws(() => Native.project(r.rt, r.rt.state, 'a', { at: 2000 }), /detached/);
});
