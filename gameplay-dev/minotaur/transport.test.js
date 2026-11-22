'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('../../host/node_modules/ws');
const { createDevServer } = require('./server.js');

function attachClient(ws) {
  const messages = [];
  const waiters = [];
  let holdAckInterval = null;
  let holdAckCommandId = 0;
  let currentChannelId = null;
  let lastSnapshot = null;

  ws.on('message', (data) => {
    let message;
    try {
      message = JSON.parse(String(data));
    } catch (_) {
      return;
    }
    const index = messages.length;
    if (message.type === 'snapshot') lastSnapshot = message;
    messages.push(message);
    for (const waiter of waiters.slice()) {
      if (waiter.from !== undefined && index < waiter.from) continue;
      if (!waiter.predicate(message)) continue;
      waiters.splice(waiters.indexOf(waiter), 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    }
  });

  function sendHoldAck(stopGeneration) {
    holdAckCommandId += 1;
    ws.send(JSON.stringify({
      type: lastSnapshot?.you?.channel?.id === currentChannelId && lastSnapshot.you.channel.progress >= 1 ? 'finishDelivery' : 'holdAck',
      commandId: 'ack-' + holdAckCommandId,
      stopGeneration,
      channelId: currentChannelId,
    }));
  }

  return {
    ws,
    mark() {
      return messages.length;
    },
    send(payload) {
      if (payload.type === 'deliver') currentChannelId = payload.commandId;
      if (payload.type === 'cancel') payload = { ...payload, channelId: currentChannelId };
      ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    },
    count() {
      return messages.length;
    },
    waitFor(predicate, from, timeoutMs, label) {
      const limit = typeof from === 'number' ? from : 0;
      for (let i = limit; i < messages.length; i += 1) {
        if (predicate(messages[i])) return Promise.resolve(messages[i]);
      }
      return new Promise((resolve, reject) => {
        const waiter = { predicate, from: limit };
        waiter.timer = setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          reject(new Error(`timeout waiting for ${label || 'message'}`));
        }, timeoutMs || 8000);
        waiter.resolve = resolve;
        waiters.push(waiter);
      });
    },
    snapshot(predicate, from, timeoutMs) {
      return this.waitFor(
        (m) => m.type === 'snapshot' && (!predicate || predicate(m)),
        from,
        timeoutMs,
        'snapshot'
      );
    },
    startHoldAck(stopGeneration) {
      if (holdAckInterval) return;
      sendHoldAck(stopGeneration);
      holdAckInterval = setInterval(() => sendHoldAck(stopGeneration), 250);
    },
    stopHoldAck() {
      if (holdAckInterval) {
        clearInterval(holdAckInterval);
        holdAckInterval = null;
      }
    },
    close() {
      this.stopHoldAck();
      try {
        ws.close();
      } catch (_) {
        // ignore
      }
    },
  };
}

function connect(port, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const client = attachClient(ws);
    const timer = setTimeout(() => reject(new Error('connect timeout')), 5000);
    ws.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    ws.once('open', () => {
      clearTimeout(timer);
      client.send({ type: 'join', name });
      resolve(client);
    });
  });
}

function httpGet(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
  });
}

function toDoor(client, commandIdBase) {
  client.send({ type: 'move', commandId: commandIdBase + '-1', stopGeneration: 0, toNodeId: 'hall-fork' });
  client.send({ type: 'move', commandId: commandIdBase + '-2', stopGeneration: 0, toNodeId: 'tribute-door' });
}

test('two real clients drive the R1 LEARN journey and ALL-STOP', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => {
    await dev.close();
  });

  const address = await dev.whenReady;
  assert.equal(address.address, '127.0.0.1');
  assert.ok(address.port > 0);
  const port = address.port;

  const a = await connect(port, 'Alice');
  const b = await connect(port, 'Bob');
  t.after(() => {
    a.close();
    b.close();
  });

  const joinedA = await a.waitFor((m) => m.type === 'joined', 0, 5000, 'A joined');
  const joinedB = await b.waitFor((m) => m.type === 'joined', 0, 5000, 'B joined');
  assert.notEqual(joinedA.playerId, joinedB.playerId);

  let mark = a.mark();
  await a.snapshot((s) => s.you && s.you.nodeId === 'hall' && s.round.state === 'R1_LEARN', mark);
  await b.snapshot((s) => s.you && s.you.nodeId === 'hall', b.mark());

  mark = a.mark();
  a.send({ type: 'pickup', commandId: 'a-pick-1', stopGeneration: 0, offeringId: 'off-01' });
  await a.snapshot((s) => s.you.carryingOfferingId === 'off-01', mark);

  mark = a.mark();
  a.send({ type: 'move', commandId: 'a-move-1', stopGeneration: 0, toNodeId: 'hall-fork' });
  await a.snapshot((s) => s.you.nodeId === 'hall-fork', mark);

  mark = b.mark();
  b.send({ type: 'move', commandId: 'b-move-1', stopGeneration: 0, toNodeId: 'hall-fork' });
  await b.snapshot((s) => s.you.nodeId === 'hall-fork', mark);

  mark = a.mark();
  a.send({ type: 'move', commandId: 'a-move-2', stopGeneration: 0, toNodeId: 'tribute-door' });
  await a.snapshot((s) => s.you.nodeId === 'tribute-door', mark);

  mark = b.mark();
  b.send({ type: 'move', commandId: 'b-move-2', stopGeneration: 0, toNodeId: 'tribute-door' });
  await b.snapshot((s) => s.you.nodeId === 'tribute-door', mark);

  mark = a.mark();
  a.send({ type: 'deliver', commandId: 'a-deliver-1', stopGeneration: 0, offeringId: 'off-01' });
  a.startHoldAck(0);
  const delivered = await a.snapshot((s) => s.round.deliveries === 1, mark, 10000);
  a.stopHoldAck();
  assert.equal(delivered.offerings.find((o) => o.id === 'off-01').state, 'DELIVERED');
  assert.ok(delivered.recentEvents.some((e) => e.type === 'delivery-completed'));
  assert.equal(delivered.round.complete, false);

  const stopMarkA = a.mark();
  mark = b.mark();
  b.send({ type: 'allStop', commandId: 'b-stop-1', stopGeneration: 0 });
  const stoppedB = await b.snapshot((s) => s.stop.stopped === true, mark);
  assert.equal(stoppedB.stop.generation, 1);
  const stoppedA = await a.snapshot((s) => s.stop.stopped === true, stopMarkA);
  assert.equal(stoppedA.round.state, 'STOPPED');

  mark = a.mark();
  a.send({ type: 'move', commandId: 'a-stale-1', stopGeneration: 0, toNodeId: 'spine' });
  const stale = await a.waitFor((m) => m.type === 'error', mark, 5000, 'stale error');
  assert.equal(stale.code, 'STALE_GENERATION');

  const before = a.count();
  a.send('{not json');
  const bad = await a.waitFor((m) => m.type === 'error', before, 5000, 'bad message error');
  assert.equal(bad.code, 'BAD_MESSAGE');
  assert.equal(a.ws.readyState, 1, 'malformed JSON must not close the socket');

  assert.equal(await httpGet(port, '/health'), 200);
  assert.equal(await httpGet(port, '/nope'), 404);
});

test('two distinct deliveries reach the same R1_COMPLETE; a duplicate command cannot double count', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => {
    await dev.close();
  });

  const port = (await dev.whenReady).port;
  const a = await connect(port, 'Alice');
  const b = await connect(port, 'Bob');
  t.after(() => {
    a.close();
    b.close();
  });

  const joinedA = await a.waitFor((m) => m.type === 'joined', 0, 5000);
  const joinedB = await b.waitFor((m) => m.type === 'joined', 0, 5000);
  assert.notEqual(joinedA.playerId, joinedB.playerId);

  a.send({ type: 'pickup', commandId: 'a-pick-1', stopGeneration: 0, offeringId: 'off-01' });
  await a.snapshot((s) => s.you.carryingOfferingId === 'off-01', 0, 5000);
  toDoor(a, 'a-first');
  toDoor(b, 'b-first');
  await a.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);
  await b.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);

  const deliverId = 'a-deliver-1';
  a.send({ type: 'deliver', commandId: deliverId, stopGeneration: 0, offeringId: 'off-01' });
  a.startHoldAck(0);
  const first = await a.snapshot((s) => s.round.deliveries === 1, 0, 10000);
  a.stopHoldAck();
  assert.equal(first.offerings.find((o) => o.id === 'off-01').state, 'DELIVERED');
  assert.equal(first.round.complete, false);
  const firstB = await b.snapshot((s) => s.round.deliveries === 1, 0, 10000);
  assert.equal(firstB.round.deliveries, 1, 'both clients observe the same authoritative delivery count');

  const beforeDup = a.count();
  a.send({ type: 'deliver', commandId: deliverId, stopGeneration: 0, offeringId: 'off-01' });
  const replayed = await a.waitFor((m) => m.type === 'command-replayed' && m.commandId === deliverId, beforeDup, 5000, 'replay');
  assert.equal(replayed.commandId, deliverId);
  assert.equal(dev.engine._state.deliveries, 1, 'duplicate command did not double progress');

  let markA = a.mark();
  a.send({ type: 'move', commandId: 'a-back-1', stopGeneration: 0, toNodeId: 'hall-fork' });
  a.send({ type: 'move', commandId: 'a-back-2', stopGeneration: 0, toNodeId: 'hall' });
  await a.snapshot((s) => s.you.nodeId === 'hall', markA, 5000);
  markA = a.mark();
  a.send({ type: 'pickup', commandId: 'a-pick-2', stopGeneration: 0, offeringId: 'off-02' });
  await a.snapshot((s) => s.you.carryingOfferingId === 'off-02', markA, 5000);
  markA = a.mark();
  toDoor(a, 'a-second');
  await a.snapshot((s) => s.you.nodeId === 'tribute-door', markA, 5000);

  markA = a.mark();
  const completeMarkB = b.mark();
  a.send({ type: 'deliver', commandId: 'a-deliver-2', stopGeneration: 0, offeringId: 'off-02' });
  a.startHoldAck(0);
  const complete = await a.snapshot((s) => s.round.state === 'R1_COMPLETE', markA, 10000);
  a.stopHoldAck();
  assert.equal(complete.round.state, 'R1_COMPLETE');
  assert.equal(complete.round.complete, true);
  assert.equal(complete.round.deliveries, 2);
  assert.equal(complete.offerings.find((o) => o.id === 'off-01').state, 'DELIVERED');
  assert.equal(complete.offerings.find((o) => o.id === 'off-02').state, 'DELIVERED');

  const completeB = await b.snapshot((s) => s.round.state === 'R1_COMPLETE', completeMarkB, 10000);
  assert.equal(completeB.round.state, 'R1_COMPLETE');
  assert.equal(completeB.round.deliveries, 2);
  assert.ok(completeB.recentEvents.some((e) => e.type === 'round-complete'));

  markA = a.mark();
  a.send({ type: 'move', commandId: 'a-after', stopGeneration: 0, toNodeId: 'spine' });
  const after = await a.waitFor((m) => m.type === 'error', markA, 5000, 'post-complete error');
  assert.equal(after.code, 'ROUND_COMPLETE');
});

test('early release cancels a channel without consuming; a retry then succeeds', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => {
    await dev.close();
  });

  const port = (await dev.whenReady).port;
  const a = await connect(port, 'Alice');
  const b = await connect(port, 'Bob');
  t.after(() => {
    a.close();
    b.close();
  });

  await a.waitFor((m) => m.type === 'joined', 0, 5000);
  await b.waitFor((m) => m.type === 'joined', 0, 5000);

  a.send({ type: 'move', commandId: 'a-tofork', stopGeneration: 0, toNodeId: 'hall-fork' });
  await a.snapshot((s) => s.you.nodeId === 'hall-fork', 0, 5000);
  a.send({ type: 'pickup', commandId: 'a-pick-3', stopGeneration: 0, offeringId: 'off-03' });
  await a.snapshot((s) => s.you.carryingOfferingId === 'off-03', 0, 5000);
  b.send({ type: 'move', commandId: 'b-tofork', stopGeneration: 0, toNodeId: 'hall-fork' });
  b.send({ type: 'move', commandId: 'b-to-door', stopGeneration: 0, toNodeId: 'tribute-door' });
  a.send({ type: 'move', commandId: 'a-to-door', stopGeneration: 0, toNodeId: 'tribute-door' });
  await a.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);
  await b.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);

  a.send({ type: 'deliver', commandId: 'a-deliver-release', stopGeneration: 0, offeringId: 'off-03' });
  a.startHoldAck(0);
  await a.snapshot((s) => s.you && s.you.channel && s.you.channel.offeringId === 'off-03', 0, 5000);
  assert.equal(dev.engine._state.channels.size, 1);
  assert.equal(dev.engine._state.deliveries, 0);

  let markA = a.mark();
  a.send({ type: 'cancel', commandId: 'a-cancel-release', stopGeneration: 0 });
  a.stopHoldAck();
  const cancelled = await a.snapshot((s) => s.you && !s.you.channel &&
    s.recentEvents.some(e => e.type === 'channel-cancelled' && e.playerId === s.you.id && e.reason === 'cancel'), markA, 5000);
  assert.equal(cancelled.round.deliveries, 0);
  assert.equal(cancelled.offerings.find(o => o.id === 'off-03').state, 'CARRIED');
  assert.equal(dev.engine._state.channels.size, 0, 'channel cancelled on release');
  assert.equal(dev.engine._state.deliveries, 0, 'no consumption on release');
  assert.equal(dev.engine._state.offerings.get('off-03').state, 'CARRIED');

  markA = a.mark();
  a.send({ type: 'deliver', commandId: 'a-deliver-retry', stopGeneration: 0, offeringId: 'off-03' });
  a.startHoldAck(0);
  const done = await a.snapshot((s) => s.round.deliveries === 1, markA, 10000);
  a.stopHoldAck();
  assert.equal(done.round.deliveries, 1);
  assert.equal(done.offerings.find((o) => o.id === 'off-03').state, 'DELIVERED');
});

test('STOP persists across reconnect; a fresh participant cannot escape a stopped session', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => {
    await dev.close();
  });

  const port = (await dev.whenReady).port;
  const a = await connect(port, 'Alice');
  const b = await connect(port, 'Bob');
  t.after(() => {
    a.close();
    b.close();
  });

  const joinedA = await a.waitFor((m) => m.type === 'joined', 0, 5000);
  const joinedB = await b.waitFor((m) => m.type === 'joined', 0, 5000);
  const playerB = joinedB.playerId;
  const initial = await a.snapshot((s) => Boolean(s.creature), 0, 5000);

  a.send({ type: 'pickup', commandId: 'a-pick', stopGeneration: 0, offeringId: 'off-01' });
  await a.snapshot((s) => s.you.carryingOfferingId === 'off-01', 0, 5000);
  toDoor(a, 'a-to-door');
  toDoor(b, 'b-to-door');
  await a.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);
  await b.snapshot((s) => s.you.nodeId === 'tribute-door', 0, 5000);

  let markA = a.mark();
  const movedCreature = await a.snapshot((s) => s.creature.nodeId !== initial.creature.nodeId, markA, 5000);
  assert.notEqual(movedCreature.creature.nodeId, initial.creature.nodeId, 'the creature actually moved before STOP');
  markA = a.mark();
  a.send({ type: 'deliver', commandId: 'a-deliver-active', stopGeneration: 0, offeringId: 'off-01' });
  const active = await a.snapshot((s) => s.you && s.you.channel && s.you.channel.offeringId === 'off-01', markA, 5000);
  assert.equal(dev.engine._state.channels.size, 1, 'channel is active');

  markA = a.mark();
  a.send({ type: 'move', commandId: 'a-away', stopGeneration: 0, toNodeId: 'hall-fork' });
  await a.snapshot((s) => s.you.nodeId === 'hall-fork' && !s.you.channel, markA, 5000);
  assert.equal(dev.engine._state.channels.size, 0, 'bearer move cancelled the active channel');

  assert.equal(dev.engine._state.players.get(playerB).nodeId, 'tribute-door');
  markA = a.mark();
  a.send({ type: 'move', commandId: 'a-back', stopGeneration: 0, toNodeId: 'tribute-door' });
  await a.snapshot((s) => s.you.nodeId === 'tribute-door' && !s.you.channel, markA, 5000);
  markA = a.mark();
  a.send({ type: 'deliver', commandId: 'a-deliver-active-2', stopGeneration: 0, offeringId: 'off-01' });
  const restarted = await a.snapshot((s) => s.you && s.you.channel && s.you.channel.offeringId === 'off-01' &&
    s.you.channel.startedAt >= active.you.channel.startedAt, markA, 5000);
  assert.equal(restarted.stop.stopped, false);
  assert.equal(dev.engine._state.channels.size, 1, 'channel is active again');

  markA = a.mark();
  const markB = b.mark();
  b.send({ type: 'allStop', commandId: 'b-stop', stopGeneration: 0 });
  const stoppedB = await b.snapshot((s) => s.stop.stopped === true, markB, 5000);
  assert.equal(stoppedB.stop.generation, 1);
  const stoppedA = await a.snapshot((s) => s.stop.stopped === true && !s.you.channel, markA, 5000);
  assert.equal(stoppedA.stop.generation, 1);
  assert.equal(dev.engine._state.stopped, true);
  assert.equal(dev.engine._state.stopGeneration, 1);
  assert.equal(dev.engine._state.channels.size, 0, 'channel gone after stop');

  markA = a.mark();
  a.send({ type: 'move', commandId: 'a-stale', stopGeneration: 0, toNodeId: 'spine' });
  const staleErr = await a.waitFor((m) => m.type === 'error', markA, 5000, 'stale error');
  assert.equal(staleErr.code, 'STALE_GENERATION');

  const later = await a.snapshot((s) => s.at >= stoppedA.at + stoppedA.round.channelMs + 100, a.mark(), 5000);
  assert.equal(later.round.deliveries, 0, 'later server ticks did not consume an offering');
  assert.equal(later.you.channel, null);
  assert.deepEqual(later.creature, stoppedA.creature, 'the creature remains frozen after STOP');
  assert.equal(dev.engine._state.deliveries, 0, 'ticks after stop did not complete the channel');
  assert.equal(dev.engine._state.roundState, 'STOPPED');

  a.close();
  const a2 = await connect(port, 'Alice-reconnect');
  t.after(() => a2.close());
  await a2.waitFor((m) => m.type === 'joined', 0, 5000);
  const afterReconnect = await a2.snapshot((s) => s.stop.stopped === true, 0, 5000);
  assert.equal(afterReconnect.stop.stopped, true, 'stopped state persists across reconnect');
  assert.equal(afterReconnect.stop.generation, 1);
  assert.equal(afterReconnect.round.state, 'STOPPED');

  const reconnectMark = a2.mark();
  a2.send({ type: 'move', commandId: 'a2-move', stopGeneration: 1, toNodeId: 'spine' });
  const blocked = await a2.waitFor((m) => m.type === 'error', reconnectMark, 5000, 'fresh participant blocked');
  assert.equal(blocked.code, 'STOPPED');
});

test('malformed and unknown commands do not mutate ownership, crash the server, or close a valid client', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => {
    await dev.close();
  });

  const port = (await dev.whenReady).port;
  const a = await connect(port, 'Alice');
  const b = await connect(port, 'Bob');
  t.after(() => {
    a.close();
    b.close();
  });

  await a.waitFor((m) => m.type === 'joined', 0, 5000);
  await b.waitFor((m) => m.type === 'joined', 0, 5000);

  let before = a.count();
  a.send('{not json');
  await a.waitFor((m) => m.type === 'error', before, 5000, 'bad json error');
  assert.equal(a.ws.readyState, 1, 'socket stays open after malformed JSON');

  before = a.count();
  a.send({ type: 'frobnicate', commandId: 'x-1', stopGeneration: 0 });
  await a.waitFor((m) => m.type === 'error', before, 5000, 'unknown command error');
  assert.equal(a.ws.readyState, 1, 'socket stays open after unknown command');

  for (const payload of [
    { type: 'holdAck' },
    { type: 'cancel' },
    { type: 'finishDelivery', channelId: 7 },
    { type: 'holdAck', channelId: 'foreign', unexpected: true },
  ]) {
    before = a.mark();
    a.send({ commandId: 'bad-' + before, stopGeneration: 0, ...payload });
    const invalid = await a.waitFor(m => m.type === 'error', before, 5000, 'invalid hold envelope');
    assert.equal(invalid.code, 'BAD_COMMAND');
    assert.equal(a.ws.readyState, 1);
  }

  a.send({ type: 'move', commandId: 'a-ok', stopGeneration: 0, toNodeId: 'hall-fork' });
  await a.snapshot((s) => s.you.nodeId === 'hall-fork', 0, 5000);
  assert.equal(dev.engine._state.deliveries, 0);

  assert.equal(await httpGet(port, '/health'), 200);
});
