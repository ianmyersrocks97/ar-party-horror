'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createHaunt, ANCHOR_NODES, HOLD_LEASE_MS, BREATHER_MS,
  WIN, TAGGED_OUT, PARTY_WIPED, HOST_LOST,
} = require('./darkness-haunt.js');

function session(opts) {
  let real = 0;
  let id = 0;
  let h = createHaunt(opts);
  function send(type, fields = {}, pid = 'p') {
    return h.command(pid, { type, commandId: String(++id), stopGeneration: h.getStopGeneration(), ...fields }, real);
  }
  function yes(type, fields) {
    const result = send(type, fields);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
  }
  function no(type, fields, code) {
    assert.equal(send(type, fields).error?.code, code);
  }
  function tick(dt) {
    real += dt;
    assert.equal(h.advanceTo(real), true);
  }
  function beginBurn() {
    return yes('beginBurn', { round: h.phase(), nodeId: h.snapshot('p').you.nodeId });
  }
  function burn() {
    const { channelId } = beginBurn();
    for (let sequence = 1; sequence <= 5; sequence += 1) {
      tick(1000);
      yes('holdAck', { channelId, sequence });
    }
    return yes('finishBurn', { channelId });
  }
  function move(...nodes) {
    for (const toNodeId of nodes) yes('move', { toNodeId });
  }
  function start() {
    assert.equal(yes('begin').soloNotice, 'solo: hard');
    yes('start');
  }
  function r3() {
    start();
    burn();
    yes('skipBreather');
    move('hall-fork');
    yes('strike', { round: 'R2', targetId: 'shambler-1', amount: 0 });
    burn();
    move('hall', 'corner-a');
    burn();
    yes('skipBreather');
    assert.equal(h.snapshot('p').you.nodeId, 'corner-a');
  }
  function restore() {
    real += 80000;
    h = createHaunt({ checkpoint: JSON.stringify(h.checkpoint()), startAt: real });
  }
  assert.equal(h.join({ id: 'p' }).ok, true);
  return { get h() { return h; }, get real() { return real; }, yes, no, send, tick, start, r3, beginBurn, burn, move, restore };
}

test('command-only campaign wins with all five distinct R3 burns and no regroup', () => {
  const s = session();
  s.r3();
  s.move('hall', 'hall-fork', 'tribute-door');
  s.burn();
  s.no('beginBurn', { round: 'R3', nodeId: 'tribute-door' }, 'ALREADY_BURNED');
  for (const node of ['hall-fork', 'hall', 'corner-a', 'corner-b']) {
    s.move(node);
    s.burn();
  }
  assert.equal(s.h.phase(), 'COMPLETE');
  assert.equal(s.h.snapshot().haunt.outcome, WIN);
  assert.deepEqual(new Set(s.h.snapshot().haunt.burned), new Set(ANCHOR_NODES));
  s.no('move', { toNodeId: 'spine' }, 'WRONG_PHASE');
  s.no('allStop', {}, 'HAUNT_OVER');
});

test('solo gate, layout/adjacency guards, and round binding', () => {
  const s = session();
  s.h.join({ id: 'other' });
  assert.equal(s.send('begin', {}, 'other').error.code, 'NOT_HOST');
  s.no('begin', {}, 'MULTIPLAYER_PENDING');
  s.h.leave('other');
  s.no('begin', {}, 'MULTIPLAYER_PENDING');
  assert.equal(s.h.expireSeats(['other', 'other']).expired, true);
  s.yes('begin');
  s.move('corner-a');
  s.yes('start');
  assert.equal(s.h.snapshot('p').you.nodeId, 'corner-a');
  s.no('move', { toNodeId: 'tribute-door' }, 'NOT_ADJACENT');
  s.no('move', { toNodeId: 'sealed' }, 'FORBIDDEN_NODE');
  s.no('beginBurn', { round: 'R1', nodeId: 'hall' }, 'NOT_AT_ANCHOR');
  s.move('hall');
  s.no('beginBurn', { round: 'R2', nodeId: 'hall' }, 'STALE_ROUND');
  s.no('darkness-tag', { amount: 3 }, 'UNKNOWN_COMMAND');
});

test('only fresh heartbeats renew leases and only a live, mature, explicit finish burns', () => {
  const s = session();
  s.start();
  const { channelId } = s.beginBurn();
  s.tick(1000);
  s.no('beginBurn', { round: 'R1', nodeId: 'hall' }, 'ALREADY_CHANNELLING');
  s.no('finishBurn', { channelId }, 'HOLD_TOO_SHORT');
  s.yes('holdAck', { channelId, sequence: 1 });
  s.tick(1000);
  s.no('holdAck', { channelId, sequence: 1 }, 'STALE_HEARTBEAT');
  s.tick(HOLD_LEASE_MS - 1000);
  s.no('finishBurn', { channelId }, 'NO_ACTIVE_HOLD');
  assert.deepEqual(s.h.snapshot().haunt.burned, []);

  const next = s.beginBurn().channelId;
  s.no('cancel', { channelId }, 'STALE_CHANNEL');
  s.no('holdAck', { channelId, sequence: 2 }, 'STALE_CHANNEL');
  s.no('finishBurn', { channelId }, 'STALE_CHANNEL');
  s.no('finishBurn', {}, 'INVALID_COMMAND');
  for (let sequence = 1; sequence <= 5; sequence += 1) {
    s.tick(1000);
    s.yes('holdAck', { channelId: next, sequence });
  }
  assert.deepEqual(s.h.snapshot().haunt.burned, []);
  const fields = { channelId: next, commandId: 'finish' };
  s.yes('finishBurn', fields);
  assert.equal(s.yes('finishBurn', fields).replayed, true);
  assert.equal(s.h.phase(), 'BREATHER_1');
  s.tick(BREATHER_MS);
  assert.equal(s.h.phase(), 'R2');
});

test('movement, tracking loss, explicit cancel, and ALL-STOP discard progress', () => {
  const s = session();
  s.start();
  for (const interrupt of [
    () => s.yes('cancel', { channelId: s.h.snapshot('p').you.hold.id }),
    () => s.move('hall-fork', 'hall'),
    () => { s.yes('trackingState', { state: 'lost' }); s.no('move', { toNodeId: 'corner-a' }, 'TRACKING_LOST'); s.yes('trackingState', { state: 'tracking' }); },
    () => { s.yes('allStop'); s.no('finishBurn', { stopGeneration: 0 }, 'STALE_GENERATION'); s.yes('resume'); },
  ]) {
    const { channelId } = s.beginBurn();
    s.tick(900);
    interrupt();
    s.no('finishBurn', { channelId }, 'NO_ACTIVE_HOLD');
  }
  assert.equal(s.beginBurn().completeAt - s.h.getNow(), 5000);
});

test('Runner follows legal edges, warns privately, interrupts a burn and defeats on exactly three tags', () => {
  const s = session();
  s.r3();
  s.move('corner-b');
  s.tick(14000);
  assert.equal(s.h.snapshot().haunt.enemies[0].nodeId, 'corner-b');
  assert.equal(s.h.snapshot('p').you.threats[0].enemyId, 'runner');
  assert.equal(s.h.snapshot('p').you.tags, 0);
  assert.equal(s.h.snapshot('observer').you, null);
  assert.equal(JSON.stringify(s.h.snapshot()).includes('hitInMs'), false);
  assert.equal(JSON.stringify(s.h.snapshot('p')).includes('waveAt'), false);
  assert.equal(JSON.stringify(s.h.snapshot('p')).includes('nextAt'), false);
  const { channelId } = s.beginBurn();
  s.tick(1000);
  s.yes('holdAck', { channelId, sequence: 1 });
  s.tick(1000);
  s.no('finishBurn', { channelId }, 'NO_ACTIVE_HOLD');
  assert.equal(s.h.snapshot('p').you.tags, 1);
  s.tick(7000);
  assert.equal(s.h.phase(), 'R3');
  assert.equal(s.h.snapshot('p').you.tags, 2);
  s.tick(7000);
  assert.equal(s.h.snapshot('p').you.tags, 3);
  assert.equal(s.h.snapshot().haunt.outcome, TAGGED_OUT);
});

test('waves start at 30s and a telegraph can be evaded by adjacent movement', () => {
  const s = session();
  s.r3();
  s.move('corner-b');
  s.tick(14000);
  assert.equal(s.h.snapshot('p').you.threats.length, 1);
  s.move('corner-a');
  s.tick(2000);
  assert.equal(s.h.snapshot('p').you.tags, 0);
  s.tick(13999);
  assert.equal(s.h.snapshot().haunt.enemies.length, 1);
  s.tick(1);
  assert.equal(s.h.snapshot().haunt.enemies[1].kind, 'shambler');
  s.yes('trackingState', { state: 'lost' });
  s.tick(29999);
  assert.equal(s.h.snapshot().haunt.enemies.length, 2);
  s.tick(1);
  assert.equal(s.h.snapshot().haunt.enemies[2].kind, 'shambler');
});

test('training shambler can wipe the solo player, and strikes use server damage', () => {
  const s = session();
  s.start();
  s.burn();
  s.yes('skipBreather');
  s.no('strike', { round: 'R2', targetId: 'shambler-1', amount: 999 }, 'TARGET_UNAVAILABLE');
  s.move('hall-fork');
  assert.equal(s.yes('strike', { round: 'R2', targetId: 'shambler-1', amount: 999 }).damage, 20);
  s.tick(70000);
  assert.equal(s.h.snapshot('p').you.hp, 100);

  const t = session();
  t.start();
  t.burn();
  t.yes('skipBreather');
  t.move('hall-fork');
  t.tick(70000);
  assert.equal(t.h.snapshot().haunt.outcome, PARTY_WIPED);
  assert.equal(t.h.phase(), 'FAILED');
});

test('host pause and server restore preserve a leased R3 burn without advancing during downtime', () => {
  const s = session();
  s.r3();
  const { channelId } = s.beginBurn();
  s.tick(1000.75);
  s.yes('holdAck', { channelId, sequence: 1 });
  s.h.leave('p', s.real);
  const before = s.h.snapshot('p');
  s.tick(50000);
  s.restore();
  assert.deepEqual(s.h.snapshot('p'), before);
  s.h.setConnected('p', true, s.real);
  s.no('holdAck', { channelId, sequence: 1 }, 'STALE_HEARTBEAT');
  for (let sequence = 2; sequence <= 5; sequence += 1) {
    s.tick(1000);
    s.yes('holdAck', { channelId, sequence });
  }
  s.yes('finishBurn', { channelId });
  assert.deepEqual(s.h.snapshot().haunt.burned, ['corner-a']);
});

test('host expiration fails active rounds and breathers, and resets empty PREP', () => {
  for (const breather of [false, true]) {
    const s = session();
    s.start();
    if (breather) s.burn();
    s.h.leave('p', s.real);
    assert.equal(s.h.expireSeats(['unknown', 'p', 'p'], s.real).expired, true);
    assert.equal(s.h.phase(), 'FAILED');
    assert.equal(s.h.snapshot().haunt.outcome, HOST_LOST);
  }
  const s = session();
  s.yes('begin');
  const nonce = s.h.checkpoint().opts.matchNonce;
  s.h.leave('p');
  assert.equal(s.h.expireSeat('p').lobbyReset, true);
  assert.equal(s.h.phase(), 'LOBBY');
  assert.notEqual(s.h.checkpoint().opts.matchNonce, nonce);
});

test('ALL-STOP freezes private tells and resume retelegraphs them exactly once', () => {
  const s = session();
  s.r3();
  s.move('corner-b');
  s.tick(15000);
  assert.equal(s.h.snapshot('p').you.threats[0].hitInMs, 1000);
  s.yes('allStop');
  s.tick(60000);
  assert.equal(s.h.snapshot('p').you.tags, 0);
  s.yes('resume');
  assert.equal(s.h.snapshot('p').you.threats[0].hitInMs, 2000);
  s.tick(2000);
  assert.equal(s.h.snapshot('p').you.tags, 1);
});

test('same seeded command stream and different clock slices produce identical checkpoints', () => {
  const count = Number(process.env.DARKNESS_EQUIV_N) || 50;
  for (let seed = 0; seed < count; seed += 1) {
    const a = session({ seed, matchNonce: 23 });
    const b = session({ seed, matchNonce: 23 });
    a.r3();
    b.r3();
    assert.deepEqual(a.h.checkpoint(), b.h.checkpoint());
    a.tick(65000);
    for (let elapsed = 0; elapsed < 65000;) {
      const dt = Math.min(65000 - elapsed, 1 + ((elapsed * 17 + seed) % 1733));
      b.tick(dt);
      elapsed += dt;
    }
    assert.deepEqual(a.h.checkpoint(), b.h.checkpoint(), `seed ${seed}`);
  }
});
