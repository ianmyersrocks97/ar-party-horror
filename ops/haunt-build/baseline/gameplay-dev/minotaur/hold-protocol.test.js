'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('./engine');
const fixture = require('./fixture');

function ready() {
  const e = createEngine({ ...fixture.config(), startAt: 1000,
    players: [{ id: 'a', nodeId: 'hall' }, { id: 'b', nodeId: 'hall' }] });
  let seq = 0;
  const send = (type, at, extra = {}, player = 'a') => e.dispatch(player, {
    type, commandId: `hold-${++seq}`, stopGeneration: e._state.stopGeneration, ...extra,
  }, at);
  send('pickup', 1000, { offeringId: 'off-01' });
  for (const p of ['a', 'b']) for (const toNodeId of ['hall-fork', 'tribute-door']) send('move', 1000, { toNodeId }, p);
  const start = (at) => send('deliver', at, { offeringId: 'off-01' }).channelId;
  return { e, send, start };
}

test('zero heartbeats expires at the exact lease boundary and never consumes', () => {
  const { e, start } = ready(); start(1000);
  e.advanceTo(1999); assert.equal(e._state.channels.size, 1);
  e.advanceTo(2000); assert.equal(e._state.channels.size, 0);
  e.advanceTo(10000); assert.equal(e._state.deliveries, 0);
  assert.equal(e._state.offerings.get('off-01').state, 'CARRIED');
});

test('late heartbeat between ticks cannot revive an expired lease', () => {
  const { e, send, start } = ready(); const channelId = start(1000);
  send('holdAck', 2000, { channelId });
  assert.equal(e._state.channels.size, 0);
  send('finishDelivery', 4000, { channelId });
  assert.equal(e._state.deliveries, 0);
});

test('old hold heartbeat, cancel, and finish cannot affect an immediate retry', () => {
  const { e, send, start } = ready(); const old = start(1000);
  send('cancel', 1100, { channelId: old });
  const current = start(1101); const lease = e._state.channels.get('a').leaseExpiresAt;
  for (const type of ['holdAck', 'cancel', 'finishDelivery']) {
    const result = send(type, 1200, { channelId: old });
    assert.equal(result.error.code, 'STALE_CHANNEL');
    assert.equal(e._state.channels.get('a').id, current);
    assert.equal(e._state.channels.get('a').leaseExpiresAt, lease);
  }
});

test('early or foreign final confirmation cannot consume or shorten the hold', () => {
  const { e, send, start } = ready(); const channelId = start(1000);
  assert.equal(send('finishDelivery', 1500, { channelId }).error.code, 'HOLD_TOO_SHORT');
  send('finishDelivery', 1501, { channelId }, 'b');
  assert.equal(e._state.deliveries, 0);
  assert.equal(e._state.channels.get('a').id, channelId);
});

test('heartbeats through the deadline without final confirmation never auto-consume', () => {
  const { e, send, start } = ready(); const channelId = start(1000);
  for (let at = 1250; at < 5000; at += 250) {
    send('holdAck', at, { channelId }); e.advanceTo(at);
    assert.equal(e._state.deliveries, 0);
  }
  e.advanceTo(5000);
  assert.equal(e._state.channels.size, 0);
  send('finishDelivery', 5001, { channelId });
  assert.equal(e._state.deliveries, 0);
});

test('matching final confirmation at the deadline completes once under a live lease', () => {
  const { e, send, start } = ready(); const channelId = start(1000);
  for (let at = 1500; at <= 3500; at += 500) send('holdAck', at, { channelId });
  send('finishDelivery', 4000, { channelId, commandId: 'finish-once' });
  assert.equal(e._state.deliveries, 1);
  assert.equal(send('finishDelivery', 4001, { channelId, commandId: 'finish-once' }).replayed, true);
  assert.equal(e._state.deliveries, 1);
});

test('STOP before final confirmation cannot be escaped by fresh or stale generations', () => {
  const { e, send, start } = ready(); const channelId = start(1000);
  send('holdAck', 1500, { channelId }); send('allStop', 1600, {}, 'b');
  assert.equal(send('finishDelivery', 4000, { channelId }).error.code, 'STOPPED');
  assert.equal(send('holdAck', 4001, { channelId, stopGeneration: 0 }).error.code, 'STALE_GENERATION');
  assert.equal(e._state.channels.size, 0); assert.equal(e._state.deliveries, 0);
});
