'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEngine, buildGraph, FORBIDDEN_TAGS } = require('./engine.js');
const fixture = require('./fixture.js');

let commandCounter = 0;

function make(overrides) {
  const config = fixture.config();
  return createEngine(Object.assign(config, {
    startAt: 1000,
    players: [
      { id: 'a', name: 'A', nodeId: 'hall' },
      { id: 'b', name: 'B', nodeId: 'hall' },
    ],
  }, overrides || {}));
}

function cmd(engine, type, extra) {
  commandCounter += 1;
  return Object.assign({
    type,
    commandId: `c-${commandCounter}`,
    stopGeneration: engine._state.stopGeneration,
  }, type === 'cancel' ? { channelId: engine._state.channels.get('a')?.id || 'inactive' } : {}, extra || {});
}

function move(engine, playerId, toNodeId, at) {
  return engine.dispatch(playerId, cmd(engine, 'move', { toNodeId }), at);
}

function movePath(engine, playerId, path, at) {
  let result = { ok: true };
  for (const nodeId of path) result = move(engine, playerId, nodeId, at);
  return result;
}

function pickup(engine, playerId, offeringId, at) {
  return engine.dispatch(playerId, cmd(engine, 'pickup', { offeringId }), at);
}

function deliver(engine, playerId, offeringId, at) {
  return engine.dispatch(playerId, cmd(engine, 'deliver', { offeringId }), at);
}

function holdAck(engine, playerId, at) {
  return engine.dispatch(playerId, cmd(engine, 'holdAck', { channelId: engine._state.channels.get(playerId)?.id || 'inactive' }), at);
}

function toDoor(engine, playerId, at) {
  return movePath(engine, playerId, ['hall-fork', 'tribute-door'], at);
}

function armFirstDelivery(engine, at) {
  assert.equal(pickup(engine, 'a', 'off-01', at).ok, true);
  assert.equal(movePath(engine, 'a', ['hall-fork', 'tribute-door'], at).ok, true);
  assert.equal(movePath(engine, 'b', ['hall-fork', 'tribute-door'], at).ok, true);
}

function completeDeliveryWithHeartbeats(engine, playerId, startAt) {
  // Send heartbeats every 500ms until completeAt (3000ms after start)
  for (let t = startAt + 500; t < startAt + 3000; t += 500) {
    holdAck(engine, playerId, t);
  }
  // Final confirmation at completeAt
  engine.dispatch(playerId, cmd(engine, 'finishDelivery', { channelId: engine._state.channels.get(playerId).id }), startAt + 3000);
  // Advance past completeAt to trigger tick
  engine.advanceTo(startAt + 3001);
}

test('graph rejects unknown connections and duplicate ids', () => {
  assert.throws(() => buildGraph([
    { id: 'x', connections: ['missing'] },
  ]), /unknown node/);
  assert.throws(() => buildGraph([
    { id: 'x', connections: [] },
    { id: 'x', connections: [] },
  ]), /duplicate node id/);
  assert.throws(() => buildGraph([{ id: 'x', connections: ['x'] }]), /itself/);
});

test('fixture tags the four forbidden kinds and keeps door on an allowed node', () => {
  const engine = make();
  const graph = engine.getGraph();
  assert.deepEqual(
    Array.from(FORBIDDEN_TAGS).sort(),
    ['locked', 'no-go', 'outside', 'stairs']
  );
  for (const [id, node] of graph) {
    if (node.tags.some((tag) => FORBIDDEN_TAGS.has(tag))) assert.equal(node.forbidden, true, id);
  }
  assert.equal(graph.get(engine.getRound().doorNodeId).forbidden, false);
});

test('creature never steps onto a forbidden node while patrolling', () => {
  const engine = make();
  const graph = engine.getGraph();
  for (let t = 1000; t <= 120000; t += 1200) {
    engine.noteNoise('spine', { realOrFake: 'real', at: t });
    engine.advanceTo(t);
    const node = graph.get(engine._state.creature.nodeId);
    assert.equal(node.forbidden, false, `creature entered ${node.id}`);
  }
});

test('fake lure to a forbidden node is ignored (regression)', () => {
  const engine = make();
  assert.equal(engine.noteNoise('cellar-mouth', { realOrFake: 'fake', at: 1000 }), false);
  assert.equal(engine._state.creature.lastKnown, null);
  assert.equal(engine._state.creature.state, 'Patrol');
  engine.advanceTo(20000);
  assert.equal(engine.getGraph().get(engine._state.creature.nodeId).forbidden, false);
});

test('a noise trail fades: last-known confidence reaches zero and the creature loses it', () => {
  const engine = make();
  engine.noteNoise('spine', { realOrFake: 'real', at: 1000 });
  assert.equal(engine.getSnapshot('a').creature.lastKnown.confidence, 1);
  engine.advanceTo(5000);
  const mid = engine.getSnapshot('a').creature.lastKnown.confidence;
  assert.ok(mid > 0 && mid < 1);
  engine.advanceTo(9001);
  assert.equal(engine.getSnapshot('a').creature.lastKnown, null);
  assert.equal(engine._state.creature.state, 'Lose');
  engine.advanceTo(14001);
  engine.advanceTo(15201);
  assert.equal(engine._state.creature.state, 'Patrol');
});

test('move rejects non-adjacent and forbidden nodes, accepts adjacency', () => {
  const engine = make();
  assert.equal(move(engine, 'a', 'spine', 1000).error.code, 'NOT_ADJACENT');
  assert.equal(move(engine, 'a', 'yard', 1000).error.code, 'FORBIDDEN_NODE');
  assert.equal(move(engine, 'a', 'nowhere', 1000).error.code, 'UNKNOWN_NODE');
  assert.equal(move(engine, 'a', 'stairwell', 1000).error.code, 'FORBIDDEN_NODE');
  assert.equal(movePath(engine, 'a', ['hall-fork', 'spine'], 1000).ok, true);
  const result = move(engine, 'a', 'stairwell', 1100);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'FORBIDDEN_NODE');
});

test('pickup is single-owner and wrong-node safe', () => {
  const engine = make();
  assert.equal(pickup(engine, 'a', 'off-06', 1000).error.code, 'WRONG_NODE');
  assert.equal(pickup(engine, 'a', 'off-01', 1000).ok, true);
  const conflict = pickup(engine, 'b', 'off-01', 1001);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'OFFERING_NOT_STAGED');
  assert.equal(pickup(engine, 'a', 'off-02', 1002).error.code, 'PLAYER_CARRYING');
  assert.equal(engine._state.offerings.get('off-01').carriedBy, 'a');
});

test('pickup command is idempotent and cannot duplicate ownership', () => {
  const engine = make();
  const command = cmd(engine, 'pickup', { offeringId: 'off-01' });
  const first = engine.dispatch('a', command, 1000);
  const replay = engine.dispatch('a', command, 1100);
  assert.equal(first.ok, true);
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(engine._state.offerings.get('off-01').carriedBy, 'a');
});

test('delivery without a second player at the door is refused', () => {
  const engine = make();
  assert.equal(pickup(engine, 'a', 'off-01', 1000).ok, true);
  assert.equal(movePath(engine, 'a', ['hall-fork', 'tribute-door'], 1000).ok, true);
  const result = deliver(engine, 'a', 'off-01', 1500);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'NO_WITNESS');
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
  assert.equal(engine._state.deliveries, 0);
});

test('3s channel plus same-node witness completes exactly once', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  const started = deliver(engine, 'a', 'off-01', 2000);
  assert.equal(started.ok, true);
  assert.equal(started.completeAt, 5000);
  // Verify pre-completion state before lease expiry (1000ms after start)
  engine.advanceTo(2999);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
  assert.equal(engine._state.channels.size, 1);
  completeDeliveryWithHeartbeats(engine, 'a', 2000);
  assert.equal(engine._state.deliveries, 1);
  assert.equal(engine._state.offerings.get('off-01').state, 'DELIVERED');
  assert.equal(engine._state.players.get('a').carryingOfferingId, null);
  assert.equal(engine._state.roundState, 'R1_LEARN');
  const delivered = engine.getEvents(0).filter((e) => e.type === 'delivery-completed');
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].witnessId, 'b');
});

test('duplicate deliver command does not start two channels or double progress', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  const command = cmd(engine, 'deliver', { offeringId: 'off-01' });
  const first = engine.dispatch('a', command, 2000);
  const replay = engine.dispatch('a', command, 2100);
  assert.equal(first.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(engine._state.channels.size, 1);
  completeDeliveryWithHeartbeats(engine, 'a', 2000);
  assert.equal(engine._state.deliveries, 1);
});

test('bearer moving interrupts the channel without consuming the offering', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  assert.equal(move(engine, 'a', 'spine', 2500).ok, true);
  assert.equal(engine._state.channels.size, 0);
  engine.advanceTo(9000);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
  assert.equal(engine._state.players.get('a').carryingOfferingId, 'off-01');
});

test('witness leaving mid-channel cancels; a late arrival cannot rescue it', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  assert.equal(move(engine, 'b', 'spine', 2600).ok, true);
  const added = engine.addPlayer({ id: 'late', name: 'Late', nodeId: 'hall' });
  assert.equal(added.ok, true);
  assert.equal(movePath(engine, 'late', ['hall-fork', 'tribute-door'], 2700).ok, true);
  engine.advanceTo(5000);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
  const cancelled = engine.getEvents(0).filter((e) => e.type === 'channel-cancelled');
  assert.equal(cancelled.at(-1).reason, 'witness-moved');
  assert.equal(engine._state.channels.size, 0);
});

test('disconnecting the witness cancels the channel and drops their carried offering', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  assert.equal(engine.setConnected('b', false).ok, true);
  assert.equal(engine._state.channels.size, 0);
  engine.advanceTo(5000);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');

  assert.equal(pickup(engine, 'b', 'off-02', 5100).ok, false);
  assert.equal(engine.setConnected('b', true).ok, true);
  assert.equal(move(engine, 'b', 'spine', 5200).ok, true);
  assert.equal(pickup(engine, 'b', 'off-08', 5300).ok, true);
  engine.setConnected('b', false);
  const dropped = engine._state.offerings.get('off-08');
  assert.equal(dropped.state, 'STAGED');
  assert.equal(dropped.nodeId, 'spine');
  assert.equal(dropped.carriedBy, null);
});

test('ALL-STOP latches, increments generation, and rejects stale commands', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  const stopped = engine.dispatch('b', cmd(engine, 'allStop'), 2200);
  assert.equal(stopped.ok, true);
  assert.equal(stopped.stopGeneration, 1);
  assert.equal(engine._state.stopped, true);
  assert.equal(engine._state.roundState, 'STOPPED');
  assert.equal(engine._state.channels.size, 0);
  assert.equal(engine._state.creature.state, 'Stopped');

  const oldCommand = { type: 'move', toNodeId: 'spine', commandId: 'stale-1', stopGeneration: 0 };
  assert.equal(engine.dispatch('a', oldCommand, 2300).error.code, 'STALE_GENERATION');
  const freshCommand = { type: 'move', toNodeId: 'spine', commandId: 'stale-2', stopGeneration: 1 };
  assert.equal(engine.dispatch('a', freshCommand, 2300).error.code, 'STOPPED');

  const again = engine.dispatch('b', cmd(engine, 'allStop'), 2400);
  assert.equal(again.ok, true);
  assert.equal(again.alreadyStopped, true);
  assert.equal(engine._state.stopGeneration, 1);
  engine.advanceTo(20000);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
});

test('R1 completes at two deliveries and is not a full-haunt win', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  completeDeliveryWithHeartbeats(engine, 'a', 2000);

  assert.equal(movePath(engine, 'a', ['hall-fork', 'hall'], 5000).ok, true);
  assert.equal(pickup(engine, 'a', 'off-02', 5100).ok, true);
  assert.equal(movePath(engine, 'a', ['hall-fork', 'tribute-door'], 5200).ok, true);
  assert.equal(deliver(engine, 'a', 'off-02', 6000).ok, true);
  completeDeliveryWithHeartbeats(engine, 'a', 6000);

  assert.equal(engine._state.deliveries, 2);
  assert.equal(engine._state.roundState, 'R1_COMPLETE');
  const snapshot = engine.getSnapshot('a');
  assert.equal(snapshot.round.complete, true);
  assert.equal(snapshot.round.state, 'R1_COMPLETE');
  assert.ok(snapshot.recentEvents.some((e) => e.type === 'round-complete'));
  assert.match(snapshot.recentEvents.find((e) => e.type === 'round-complete').note, /not implement a full-haunt win/);

  const afterComplete = engine.dispatch('a', cmd(engine, 'move', { toNodeId: 'spine' }), 9100);
  assert.equal(afterComplete.error.code, 'ROUND_COMPLETE');
});

test('stale generation and malformed commands fail cleanly', () => {
  const engine = make();
  const stale = { type: 'move', toNodeId: 'hall-fork', commandId: 'x-1', stopGeneration: 99 };
  assert.equal(engine.dispatch('a', stale, 1000).error.code, 'STALE_GENERATION');
  assert.equal(engine.dispatch('a', { type: 'move', toNodeId: 'hall-fork' }, 1000).error.code, 'INVALID_COMMAND');
  assert.equal(engine.dispatch('a', cmd(engine, 'teleport', {}), 1000).error.code, 'UNKNOWN_COMMAND');
  assert.equal(engine.dispatch('ghost', cmd(engine, 'move', { toNodeId: 'hall-fork' }), 1000).error.code, 'UNKNOWN_PLAYER');
  assert.equal(move(engine, 'a', 'no-such-node', 1000).error.code, 'UNKNOWN_NODE');
  assert.equal(move(engine, 'a', 'hall-fork', 1000).ok, true);
});

test('snapshots expose the caller channel only and no credential fields', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  const forA = engine.getSnapshot('a');
  const forB = engine.getSnapshot('b');
  assert.equal(forA.you.channel.offeringId, 'off-01');
  assert.equal(forB.you.channel, null);
  assert.ok(Array.isArray(forB.players));
  for (const player of forB.players) {
    assert.equal(Object.prototype.hasOwnProperty.call(player, 'channel'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(player, 'token'), false);
  }
  const serialized = JSON.stringify(forA);
  assert.equal(serialized.includes('token'), false);
  assert.equal(serialized.includes('credential'), false);
});

test('noise only becomes a fading last-known node, never a player position feed', () => {
  const engine = make();
  move(engine, 'a', 'hall-fork', 1000);
  const creature = engine.getSnapshot('b').creature;
  assert.equal(creature.lastKnown.nodeId, 'hall-fork');
  assert.equal(Object.prototype.hasOwnProperty.call(creature, 'targetPlayerId'), false);
  assert.deepEqual(Object.keys(creature.lastKnown).sort(), ['confidence', 'nodeId', 'realOrFake']);
});

test('cancel command cancels a channel without consuming the offering and is idempotent', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  assert.equal(engine._state.channels.size, 1);
  const cancelled = engine.dispatch('a', cmd(engine, 'cancel'), 2500);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.cancelled, true);
  assert.equal(engine._state.channels.size, 0);
  engine.advanceTo(5000);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');
  assert.equal(engine._state.players.get('a').carryingOfferingId, 'off-01');

  const again = engine.dispatch('a', cmd(engine, 'cancel'), 2600);
  assert.equal(again.ok, true);
  assert.equal(again.cancelled, false);

  // retry succeeds with the same carried offering (channel cancelled, not consumed)
  assert.equal(deliver(engine, 'a', 'off-01', 5100).ok, true);
  completeDeliveryWithHeartbeats(engine, 'a', 5100);
  assert.equal(engine._state.deliveries, 1);
  assert.equal(engine._state.offerings.get('off-01').state, 'DELIVERED');
});

test('cancel respects stop generation and is a safe no-op after all-stop', () => {
  const engine = make();
  armFirstDelivery(engine, 1000);
  assert.equal(deliver(engine, 'a', 'off-01', 2000).ok, true);
  const stopped = engine.dispatch('b', cmd(engine, 'allStop'), 2200);
  assert.equal(stopped.ok, true);
  assert.equal(engine._state.channels.size, 0);
  const cancelled = engine.dispatch('a', cmd(engine, 'cancel'), 2300);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.cancelled, false);
  const stale = { type: 'cancel', commandId: 'stale-cancel', stopGeneration: 0 };
  assert.equal(engine.dispatch('a', stale, 2400).error.code, 'STALE_GENERATION');
});

test('continuous witness: departure of all initial witnesses cancels; re-entry does not revive', () => {
  const engine = make();
  assert.equal(engine.addPlayer({ id: 'c', name: 'C', nodeId: 'hall' }).ok, true);
  assert.equal(pickup(engine, 'a', 'off-01', 1000).ok, true);
  assert.equal(movePath(engine, 'a', ['hall-fork', 'tribute-door'], 2000).ok, true);
  assert.equal(movePath(engine, 'b', ['hall-fork', 'tribute-door'], 2000).ok, true);
  assert.equal(movePath(engine, 'c', ['hall-fork', 'tribute-door'], 2000).ok, true);
  assert.equal(deliver(engine, 'a', 'off-01', 3000).ok, true);
  const channel = engine._state.channels.get('a');
  assert.deepEqual(channel.validWitnessIds.sort(), ['b', 'c']);
  // Send heartbeats to keep lease alive while testing witness behavior
  holdAck(engine, 'a', 3500);
  holdAck(engine, 'a', 4000);
  engine.advanceTo(4500);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.channels.size, 1);

  assert.equal(engine.setConnected('b', false).ok, true);
  holdAck(engine, 'a', 4600);
  engine.advanceTo(4700);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.channels.size, 1);

  assert.equal(engine.setConnected('c', false).ok, true);
  // Last witness left - channel should be cancelled by witness loss, not lease expiry
  assert.equal(engine._state.channels.size, 0);
  assert.equal(engine._state.deliveries, 0);
  assert.equal(engine._state.offerings.get('off-01').state, 'CARRIED');

  assert.equal(engine.setConnected('b', true).ok, true);
  assert.equal(engine.setConnected('c', true).ok, true);
  assert.equal(deliver(engine, 'a', 'off-01', 7000).ok, true);
  completeDeliveryWithHeartbeats(engine, 'a', 7000);
  assert.equal(engine._state.deliveries, 1);
  assert.equal(engine._state.offerings.get('off-01').state, 'DELIVERED');
});

test('creature moves to last-known node, dwells, then loses on noise decay and returns to patrol; allowed edges only', () => {
  const engine = make();
  const graph = engine.getGraph();
  engine.noteNoise('spine', { realOrFake: 'real', at: 1000 });
  assert.equal(engine._state.creature.state, 'Investigate');
  assert.equal(engine._state.creature.nodeId, 'mouth');
  assert.equal(graph.get(engine._state.creature.nodeId).forbidden, false);

  engine.advanceTo(2200);
  assert.equal(engine._state.creature.nodeId, 'spine');
  assert.equal(engine._state.creature.state, 'Investigate');
  assert.equal(graph.get(engine._state.creature.nodeId).forbidden, false);

  engine.advanceTo(5000);
  assert.equal(engine._state.creature.state, 'Search');
  assert.equal(graph.get(engine._state.creature.nodeId).forbidden, false);

  engine.advanceTo(9000);
  assert.equal(engine._state.creature.state, 'Lose');
  assert.equal(graph.get(engine._state.creature.nodeId).forbidden, false);

  engine.advanceTo(14000);
  assert.equal(engine._state.creature.state, 'Patrol');
  assert.equal(graph.get(engine._state.creature.nodeId).forbidden, false);
});

// ---------------------------------------------------------------- brain seam

function makeWithBrain(startNodeId, extra) {
  const { createBrain } = require('./brain.js');
  const brain = createBrain({ graph: fixture.config().graph, seed: 1, startNodeId, startAt: 1000 });
  const engine = make(Object.assign({ brain, creature: { startNodeId } }, extra || {}));
  return { engine, brain };
}

test('brain seam: no brain passed means getBrain() is null and the built-in creature runs', () => {
  const engine = make();
  assert.equal(engine.getBrain(), null);
  engine.advanceTo(2200);
  assert.notEqual(engine._state.creature.nodeId, undefined);
});

test('brain seam: engine mirrors brain state and routes attacks to creature-attack events', () => {
  const { engine, brain } = makeWithBrain('hall-fork');
  assert.equal(engine.getBrain(), brain);
  assert.equal(engine.getSnapshot('a').creature.nodeId, 'hall-fork');
  for (let t = 1100; t <= 12000; t += 100) engine.advanceTo(t);
  const attacks = engine.getEvents(-1).filter((e) => e.type === 'creature-attack');
  assert.ok(attacks.length >= 1);
  assert.equal(attacks[0].damage, 20);
  assert.equal(attacks[0].nodeId, 'hall');
  assert.equal(engine._state.creature.nodeId, brain.getNodeId());
  assert.equal(engine._state.creature.state, brain.getCreatureState());
});

test('brain seam: noteNoise honours radius, whole-house noise investigates', () => {
  const { engine } = makeWithBrain('mouth');
  assert.equal(engine.noteNoise('hall', { realOrFake: 'real' }), false);
  assert.equal(engine._state.creature.state, 'Patrol');
  assert.equal(engine.noteNoise('spine', { realOrFake: 'real', radius: null }), true);
  assert.equal(engine._state.creature.state, 'Investigate');
  assert.equal(engine._state.creature.lastKnown.nodeId, 'spine');
});

test('brain seam: all-stop freezes the brain and no later tick moves it', () => {
  const { engine, brain } = makeWithBrain('mouth');
  const stopped = engine.dispatch('b', cmd(engine, 'allStop'), 1500);
  assert.equal(stopped.ok, true);
  assert.equal(brain.getCreatureState(), 'Stopped');
  assert.equal(engine._state.creature.state, 'Stopped');
  engine.advanceTo(30000);
  assert.equal(brain.getNodeId(), 'mouth');
});
