'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const scenarios = [
  ['Minotaur', require('./haunt.js').createHaunt, ['off-01', 'off-04']],
  ['Dracula', require('./dracula-haunt.js').createHaunt, ['garlic-1', 'crucifix']],
  ['Queen', require('./queen-haunt.js').createHaunt, ['web-cutter', 'holy-water']],
  ['Talos', require('./talos-haunt.js').createHaunt, ['defuse-kit', 'arc-wrench']],
  ['Golem', require('./golem-haunt.js').createHaunt, ['iron-chisel', 'clay-mallet']],
  ['Drowned', require('./drowned-haunt.js').createHaunt, ['sea-salt', 'blessing-flask']],
  ['Clown', require('./clown-haunt.js').createHaunt, ['sledge-prop', 'flash-bulb']],
  ['Werewolf', require('./werewolf-haunt.js').createHaunt, ['silver-bolts', 'silver-blade']],
];
const startAt = 1000;
const expiresAt = 31000;
const graceMs = 60_000;
const party = ['p1', 'p2', 'p3'];
const options = { roomId: 'minotaur-room-a', seed: 42, startAt, pauseOnHostDisconnect: true };
const refused = { ok: false, expired: false };

function items(checkpoint) {
  return checkpoint.items || checkpoint.engine.offerings;
}

function start(create, itemIds, settings = options) {
  const haunt = create(settings);
  for (const id of party) haunt.addPlayer({ id, name: id });
  let sequence = 0;
  function command(id, type, fields) {
    const result = haunt.dispatch(id, {
      type, commandId: `expiry-${++sequence}`, stopGeneration: 0, ...fields,
    }, startAt);
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  command('p1', 'begin');
  assert.equal(haunt.getPhase(), 'PREP');

  const checkpoint = haunt.checkpoint();
  const graph = (haunt.engine || haunt).getGraph();
  for (const [index, id] of ['p1', 'p2'].entries()) {
    const item = items(checkpoint).find(({ id }) => id === itemIds[index]);
    assert.ok(item, itemIds[index]);
    const player = (checkpoint.engine?.players || checkpoint.players).find((p) => p.id === id);
    const visited = new Set([player.nodeId]);
    const paths = [[player.nodeId]];
    for (const path of paths) {
      const node = path.at(-1);
      if (node === item.nodeId) {
        for (const toNodeId of path.slice(1)) command(id, 'move', { toNodeId });
        break;
      }
      for (const next of graph.get(node).connections) {
        if (graph.get(next).forbidden || visited.has(next)) continue;
        visited.add(next);
        paths.push([...path, next]);
      }
    }
    command(id, checkpoint.engine ? 'pickup' : 'pickupItem', checkpoint.engine
      ? { offeringId: item.id }
      : { itemId: item.id });
  }
  if (checkpoint.thread) {
    command('p3', 'pickup', { offeringId: 'off-02' });
    command('p1', 'start');
    assert.equal(haunt.getPhase(), 'R1');
    command('p2', 'pickThread');
    command('p2', 'move', { toNodeId: 'hall' });
  }
  return haunt;
}

function restore(create, checkpoint) {
  return create({ ...options, checkpoint: JSON.stringify(checkpoint) });
}

function unpausedRound(create, itemIds) {
  const haunt = start(create, itemIds, { ...options, pauseOnHostDisconnect: false });
  if (haunt.getPhase() === 'PREP') {
    const result = haunt.dispatch('p1', { type: 'start', commandId: 'open-r1', stopGeneration: 0 }, startAt);
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  assert.equal(haunt.getPhase(), 'R1');
  return haunt;
}

function disconnectedRound(create, itemIds, leaving = party) {
  const haunt = unpausedRound(create, itemIds);
  for (const id of leaving) assert.equal(haunt.setConnected(id, false, startAt).ok, true);
  assert.equal(haunt.checkpoint().hostPaused, false);
  return haunt;
}

function assertFrozenRound(haunt) {
  const before = haunt.checkpoint();
  assert.equal(haunt.getPhase(), 'R1');
  assert.equal(before.host, null);
  assert.deepEqual(before.players, []);
  if (before.engine) assert.deepEqual(before.engine.players, []);
  const later = before.lastReal + 12_000;
  haunt.advanceTo(later);
  assert.equal(haunt.getNow(), before.vt);
  // Include the brain, all scenario-specific enemies, combat timers and log.
  assert.deepEqual(haunt.checkpoint(), { ...before, real: later, lastReal: later });
}

function assertReleased(before, after, releasedIds, itemIds) {
  assert.deepEqual(after.players.map((p) => p.id), before.players.map((p) => p.id)
    .filter((id) => !releasedIds.includes(id)));
  if (after.engine) {
    assert.deepEqual(after.engine.players.map((p) => p.id), after.players.map((p) => p.id));
  }
  for (const id of itemIds) {
    const carried = items(before).find((item) => item.id === id);
    // Minotaur stages offerings on disconnect, before the expiry batch runs.
    if (before.engine) {
      assert.equal(carried.state, 'STAGED');
      assert.equal(carried.carriedBy, null);
    } else {
      assert.equal(carried.state, 'CARRIED');
      assert.ok(releasedIds.includes(carried.carriedBy));
    }
    const carrier = before.players.find((p) => p.id === carried.carriedBy);
    const released = items(after).find((item) => item.id === id);
    assert.deepEqual(
      { state: released.state, carriedBy: released.carriedBy, nodeId: released.nodeId },
      { state: 'STAGED', carriedBy: null, nodeId: before.engine ? carried.nodeId : carrier.nodeId },
    );
  }
}

function assertPromotion(haunt, before, successor, resumed) {
  const after = haunt.checkpoint();
  assert.equal(after.host, successor);
  assert.equal(after.camp.hostActorId, successor);
  assert.equal(after.hostPaused, !resumed);
  assert.equal(after.vt, before.vt, 'the virtual clock stays frozen through expiry');
  const promotions = haunt.getLog().slice(before.log.length).filter((event) => event.type === 'host-promoted');
  assert.deepEqual(promotions.map(({ previousHost, newHost }) => [previousHost, newHost]), [['p1', successor]]);
}

for (const [name, create, itemIds] of scenarios) {
  for (const elapsed of [graceMs - 1, graceMs]) {
    test(`${name}: final seats expiring at ${elapsed} ms leave a frozen R1 live and after reload`, () => {
      const haunt = disconnectedRound(create, itemIds);
      assert.equal(haunt.expireSeats(party, startAt + elapsed).expired, true);
      const saved = haunt.checkpoint();
      assertFrozenRound(haunt);
      const restored = restore(create, saved);
      assert.equal(restored.getNow(), saved.vt);
      assertFrozenRound(restored);
    });
  }

  test(`${name}: loading before the host disconnects preserves the unpaused clock`, () => {
    const saved = unpausedRound(create, itemIds).checkpoint();
    const haunt = restore(create, saved);
    assert.equal(haunt.setConnected('p1', false, startAt).ok, true);
    assert.equal(haunt.checkpoint().hostPaused, false);
    haunt.advanceTo(startAt + 1);
    assert.equal(haunt.getNow(), saved.vt + 1);
  });

  for (const invalidBatch of [false, true]) {
    test(`${name}: disconnected players lose at grace with ${invalidBatch ? 'no valid removals' : 'no expiry'}`, () => {
      const haunt = disconnectedRound(create, itemIds);
      haunt.advanceTo(startAt + graceMs - 1);
      assert.equal(haunt.getPhase(), 'R1');
      if (invalidBatch) {
        assert.deepEqual(haunt.expireSeats(['unknown', 'unknown', 'missing'], startAt + graceMs), refused);
      } else {
        haunt.advanceTo(startAt + graceMs);
      }
      assert.equal(haunt.getPhase(), 'FAILED');
      assert.deepEqual(haunt.checkpoint().players.map((p) => p.id), party);
    });
  }

  test(`${name}: final roster with one connected downed player loses before grace`, () => {
    const saved = disconnectedRound(create, itemIds, ['p1', 'p2']).checkpoint();
    // Isolate roster judgment from eight different combat paths. Minotaur
    // also removes a downed player's presence from its underlying engine.
    Object.assign(saved.players.find((p) => p.id === 'p3'), { hp: 0, downed: true });
    if (saved.engine) saved.engine.players.find((p) => p.id === 'p3').connected = false;
    const haunt = restore(create, saved);
    assert.equal(haunt.getPhase(), 'R1');
    assert.equal(haunt.expireSeats(party, startAt + 1).expired, true);
    assert.deepEqual(haunt.checkpoint().players.map((p) => p.id), ['p3']);
    assert.equal(haunt.getPhase(), 'FAILED');
  });

  test(`${name}: restored host and guest expire together in either order`, () => {
    const haunt = start(create, itemIds);
    const connected = haunt.checkpoint();
    haunt.setConnected('p2', false, startAt);
    haunt.setConnected('p1', false, startAt);
    const before = haunt.checkpoint();
    assert.equal(before.hostPaused, true);

    const reversed = restore(create, before);
    const forward = haunt.expireSeats(['p1', 'p2', 'p3', 'unknown', 'p1'], expiresAt);
    assert.deepEqual(forward, { ok: true, expired: true, promotedHost: 'p3', hostResumed: true });
    assert.deepEqual(reversed.expireSeats(['unknown', 'p3', 'p2', 'p1'], expiresAt), forward);
    const after = haunt.checkpoint();
    assert.deepEqual(reversed.checkpoint(), after);
    assertReleased(before, after, ['p1', 'p2'], itemIds);
    if (before.thread) {
      assert.equal(connected.thread.carriedBy, 'p2');
      assert.equal(after.thread.carriedBy, null);
      assert.equal(after.thread.nodeId, connected.engine.players.find((p) => p.id === 'p2').nodeId);
      assert.deepEqual(after.thread, before.thread);
    }
    assertPromotion(haunt, before, 'p3', true);

    assert.deepEqual(reversed.expireSeats(['p1', 'p2', 'p3', 'unknown'], expiresAt), refused);
    assert.deepEqual(reversed.checkpoint(), after, 'repeat expiry leaves state and log untouched');
  });

  test(`${name}: batch expiry skips due seats when every successor is disconnected`, () => {
    const haunt = start(create, itemIds);
    for (const id of ['p2', 'p3', 'p1']) haunt.setConnected(id, false, startAt);
    const before = haunt.checkpoint();
    assert.deepEqual(haunt.expireSeats(['p1', 'p2'], expiresAt), {
      ok: true, expired: true, promotedHost: 'p3', hostResumed: false,
    });
    assertReleased(before, haunt.checkpoint(), ['p1', 'p2'], itemIds);
    assertPromotion(haunt, before, 'p3', false);
    assert.equal(haunt.checkpoint().players[0].connected, false);
    haunt.advanceTo(expiresAt + 10);
    assert.equal(haunt.getNow(), before.vt);
    assert.equal(haunt.setConnected('p3', true, expiresAt + 10).ok, true);
    assert.equal(haunt.checkpoint().hostPaused, false);
  });

  test(`${name}: single-seat wrapper preserves refusal and guest cleanup`, () => {
    const haunt = start(create, itemIds);
    const initial = haunt.checkpoint();
    assert.deepEqual(haunt.expireSeat('p2', startAt), refused);
    assert.deepEqual(haunt.expireSeat('unknown', startAt), refused);
    assert.deepEqual(haunt.checkpoint(), initial);
    haunt.setConnected('p2', false, startAt);
    const before = haunt.checkpoint();
    assert.deepEqual(haunt.expireSeat('p2', startAt), {
      ok: true, expired: true, promotedHost: null, hostResumed: false,
    });
    const after = haunt.checkpoint();
    assertReleased(before, after, ['p2'], [itemIds[1]]);
    assert.deepEqual(items(after).find((item) => item.id === itemIds[0]),
      items(before).find((item) => item.id === itemIds[0]));
    assert.equal(after.host, 'p1');
    assert.deepEqual(haunt.expireSeat('p2', startAt), refused);
    assert.deepEqual(haunt.checkpoint(), after);
  });
}
