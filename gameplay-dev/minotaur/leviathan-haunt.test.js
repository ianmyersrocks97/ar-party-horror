'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLeviathanHaunt, ANCHORS } = require('./leviathan-haunt.js');

function game(count = 3) {
  const h = createLeviathanHaunt();
  let real = 0;
  let seq = 0;
  const ids = Array.from({ length: count }, (_, i) => 'p' + i);
  for (const id of ids) assert.equal(h.addPlayer({ id }).ok, true);
  const command = (id, type, fields) => h.dispatch(id, {
    commandId: String(++seq), stopGeneration: h.getStopGeneration(), type, ...fields,
  }, real);
  const send = (id, type, fields) => {
    const result = command(id, type, fields);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
  };
  const tick = (ms) => { real += ms; h.advanceTo(real); };
  const move = (id, ...path) => { for (const toNodeId of path) send(id, 'move', { toNodeId }); };
  const ack = (id, channelId) => send(id, 'holdAck', { channelId });
  const hold = (id, type = 'beginSeal') => send(id, type).channelId;
  const connect = (id, connected) => h.setConnected(id, connected, real);
  return { h, ids, command, send, tick, move, ack, hold, connect, real: () => real };
}

function finale(count) {
  const g = game(count);
  const { h, send, command, move, tick, hold, ack } = g;
  send('p0', 'begin');
  send('p0', 'start');
  send('p0', 'strike', { targetId: 'flood-spawn-1' });
  assert.equal(h.phase(), 'BREATHER_1');
  move('p0', 'hall-fork');
  send('p0', 'skipBreather');
  assert.equal(h.phase(), 'R2');
  assert.equal(command('p0', 'move', { toNodeId: 'tribute-door' }).error.code, 'NODE_DENIED');
  const clear = hold('p0', 'beginClear');
  tick(1000);
  ack('p0', clear);
  tick(1000);
  assert.equal(h.phase(), 'BREATHER_2');
  move('p1', 'corner-a', 'corner-b');
  move('p2', 'hall-fork');
  send('p0', 'skipBreather');
  assert.equal(h.phase(), 'R3');
  assert.equal(h.getSnapshot().haunt.floodSpawn.length, g.ids.length);
  assert.equal(h.getRecentLog().some((event) => event.type === 'roar' && event.scope === 'whole-house'), true);
  const door = hold('p2', 'beginClear');
  tick(1000);
  ack('p2', door);
  tick(1000);
  move('p2', 'tribute-door');
  return g;
}

function trio(g) {
  return Object.fromEntries(g.ids.slice(0, 3).map((id) => [id, g.hold(id)]));
}

function keep(g, channels, ms) {
  while (ms > 0) {
    const step = Math.min(ms, 1000);
    g.tick(step);
    ms -= step;
    if (g.h.phase() !== 'R3') break;
    for (const [id, channel] of Object.entries(channels)) g.ack(id, channel);
  }
}

test('lobby declares three required and enforces the eight-seat cap', () => {
  const g = game(1);
  assert.equal(g.h.getSnapshot().haunt.minPlayers, 3);
  assert.equal(g.h.getSnapshot().haunt.soloAvailable, false);
  assert.equal(g.command('p0', 'begin').error.code, 'MIN_PLAYERS');
  assert.equal(g.h.phase(), 'LOBBY');
  const { h } = game(8);
  assert.equal(h.addPlayer({ id: 'ninth' }).error.code, 'FULL');
});

for (const count of [3, 8]) {
  test('full kill-free victory with ' + count + ' seats and staggered starts', () => {
    const g = finale(count);
    assert.deepEqual(g.ids.slice(0, 3).map((id) => g.h.getSnapshot(id).you.nodeId), ANCHORS);
    const channels = { p0: g.hold('p0'), p1: g.hold('p1') };
    keep(g, channels, 700);
    channels.p2 = g.hold('p2');
    keep(g, channels, 4999);
    assert.equal(g.h.phase(), 'R3');
    assert.equal(g.h.getSnapshot().haunt.overlapRemainingMs, 1);
    g.tick(1);
    assert.equal(g.h.phase(), 'COMPLETE');
    assert.equal(g.h.getSnapshot().haunt.outcome, 'LEVIATHAN_THREE_SEALS');
    assert.equal(g.h.getLog().some((event) => event.type === 'serpent-withdrew'), false);
  });
}

test('sequential channels do not accumulate and wrong or expired leases cannot contribute', () => {
  const g = finale();
  const p0 = g.hold('p0');
  assert.equal(g.command('p0', 'holdAck').error.code, 'INVALID_COMMAND');
  assert.equal(g.command('p0', 'holdAck', { channelId: 'wrong' }).error.code, 'STALE_CHANNEL');
  keep(g, { p0 }, 5000);
  g.send('p0', 'cancel', { channelId: p0 });
  const p1 = g.hold('p1');
  const p2 = g.hold('p2');
  g.tick(1500);
  assert.equal(g.command('p1', 'holdAck', { channelId: p1 }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.command('p2', 'holdAck', { channelId: p2 }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.phase(), 'R3');
  assert.equal(g.h.getSnapshot().haunt.overlapRemainingMs, null);
});

for (const interrupt of ['disconnect', 'tracking', 'move', 'host', 'stop']) {
  test(interrupt + ' breaks the overlap before completion', () => {
    const g = finale();
    const channels = trio(g);
    keep(g, channels, 4000);
    if (interrupt === 'disconnect') {
      g.connect('p2', false);
      g.tick(200);
      g.connect('p2', true);
    } else if (interrupt === 'tracking') {
      g.send('p2', 'trackingState', { state: 'lost' });
      g.send('p2', 'trackingState', { state: 'tracking' });
    } else if (interrupt === 'move') {
      g.move('p2', 'hall-fork');
      g.move('p2', 'tribute-door');
    } else {
      const before = g.h.getNow();
      if (interrupt === 'host') g.connect('p0', false);
      else g.send('p1', 'allStop');
      g.tick(30000);
      assert.equal(g.h.getNow(), before);
      if (interrupt === 'host') g.connect('p0', true);
      else g.send('p0', 'resume');
    }
    assert.equal(g.command('p2', 'holdAck', { channelId: channels.p2 }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getSnapshot().haunt.overlapRemainingMs, null);
    g.tick(1000);
    assert.equal(g.h.phase(), 'R3');
  });
}

test('public and peer outputs redact leases, and restore breaks live contact', () => {
  const g = finale();
  const channels = trio(g);
  keep(g, channels, 4000);
  assert.equal(g.h.getSnapshot('p0').you.hold.id, channels.p0);
  for (const output of [g.h.getSnapshot(), g.h.getSnapshot('p1'), g.h.getLog()]) {
    assert.equal(JSON.stringify(output).includes(channels.p0), false);
  }
  const cp = g.h.checkpoint();
  assert.equal(JSON.stringify(cp).includes(channels.p0), true);
  g.h.restore(JSON.stringify(cp), g.real() + 50000);
  assert.equal(g.h.getSnapshot().haunt.overlapRemainingMs, null);
  assert.equal(g.h.getSnapshot('p0').you.hold, null);
  assert.equal(g.h.getPrivateLog().some((event) => event.channelId === channels.p0), true);
  assert.equal(JSON.stringify(g.h.getRecentLog()).includes(channels.p0), false);
  g.h.advanceTo(g.real() + 51000);
  assert.equal(g.h.phase(), 'R3');
});

test('waiting outside the anchors loses to the coil deadline', () => {
  const g = finale();
  g.move('p0', 'hall');
  g.move('p1', 'corner-a');
  g.move('p2', 'hall-fork', 'hall');
  g.tick(90000);
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.h.getSnapshot().haunt.outcome, 'COIL_CLOSED');
});

test('expiry of a required seat loses after roster reconciliation', () => {
  const g = finale();
  g.connect('p2', false);
  g.h.expireSeat('p2', g.real());
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.h.getSnapshot().haunt.outcome, 'INSUFFICIENT_ROSTER');
});

test('coil tell warns the whole house and movement escapes its hit', () => {
  const g = finale(4);
  g.move('p3', 'hall-fork', 'tribute-door');
  g.tick(12000);
  assert.equal(g.h.getSnapshot().haunt.deniedNode, 'tribute-door');
  assert.equal(g.h.getSnapshot().haunt.attacks.some((attack) => attack.kind === 'coil'), true);
  g.move('p2', 'spine');
  const before = g.h.getSnapshot('p3').you.hp;
  const escaped = g.h.getSnapshot('p2').you.hp;
  g.tick(3500);
  assert.equal(g.h.getSnapshot('p3').you.hp, before - 20);
  assert.equal(g.h.getSnapshot('p2').you.hp, escaped);
});

test('three timed sword strikes withdraw the serpent without awarding victory', () => {
  const g = finale();
  assert.equal(g.send('p0', 'strike', { targetId: 'leviathan' }).withdrawn, false);
  assert.equal(g.command('p0', 'strike', { targetId: 'leviathan' }).error.code, 'COOLDOWN');
  assert.equal(g.send('p2', 'strike', { targetId: 'leviathan' }).withdrawn, false);
  g.tick(1000);
  assert.equal(g.send('p0', 'strike', { targetId: 'leviathan' }).withdrawn, true);
  assert.equal(g.command('p2', 'strike', { targetId: 'leviathan' }).error.code, 'TARGET_UNAVAILABLE');
  g.tick(2000);
  assert.equal(g.send('p2', 'strike', { targetId: 'leviathan' }).withdrawn, false);
  assert.equal(g.h.phase(), 'R3');
});
