'use strict';

// Wave 14 mirror of wave13-contract.test.js for La Llorona. It exercises the same public API that
// host/src/unified-haunt.ts uses. Only the server sees checkpoints. The private state here is the lie
// store and the keepsake inventory. Her "true name" is a tap: no name string is ever stored or sent.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const T = 1000;
const options = { roomId: 'minotaur-room-a', seed: 42, matchNonce: 804760351, startAt: T };
// Five players keep the two-seat quorum intact after a two-seat expiry.
const seats = ['p1', 'p2', 'p3', 'p4', 'p5'];
let serial = 0;

function packet(h, type, fields) {
  return { type, commandId: 'wire-private-' + ++serial, stopGeneration: h.getStopGeneration(), ...fields };
}

function accepted(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
}

function denied(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
}

function send(h, pid, at, type, fields) {
  return accepted(h.dispatch(pid, packet(h, type, fields), at));
}

function projection(h, viewers = seats) {
  const log = h.getLog();
  assert.deepEqual(h.getRecentLog(12), log.slice(-12));
  const frames = [null, ...viewers].map((pid) => h.getSnapshot(pid));
  assert.equal(frames[0].you, null);
  assert.equal(frames[0].at, h.getNow());
  assert.equal(frames[0].round.state, h.getPhase());
  assert.equal(frames[0].stopGeneration, h.getStopGeneration());
  return { frames, log };
}

const { createHaunt, createLloronaHaunt, SCENARIO_ID, MIN_PLAYERS } = require('./llorona-haunt.js');

function make(extra = {}, ids = seats) {
  const h = createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

function prep(extra) {
  const h = make(extra);
  send(h, 'p1', T, 'begin');
  assert.equal(h.getPhase(), 'PREP');
  send(h, 'p1', T, 'move', { toNodeId: 'hall-fork' });
  send(h, 'p3', T, 'move', { toNodeId: 'corner-a' });
  return h;
}

function active(extra) {
  const h = prep(extra);
  send(h, 'p1', T, 'start');
  assert.equal(h.getPhase(), 'R1');
  assert.equal(h.getSnapshot('p1').you.nodeId, 'hall-fork');
  assert.equal(h.getSnapshot('p3').you.nodeId, 'corner-a');
  return h;
}

test('llorona | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(createHaunt, createLloronaHaunt);
  assert.equal(SCENARIO_ID, 'H4-01.seance-banish');
  assert.equal(MIN_PLAYERS, 1);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof make({}, ['p1'])[name], 'function', name);
  }
});

test('llorona | an expiry at the first attack check judges the roster before sending fresh tells', () => {
  function expire(size) {
    const h = make({}, seats.slice(0, size));
    send(h, 'p1', T, 'begin');
    send(h, 'p1', T, 'start');
    accepted(h.setConnected('p2', false, T));
    accepted(h.expireSeats(['p2'], T + 6000));
    const tells = () => h.getLog().filter((e) => e.type === 'attack-started');
    if (size === 2) {
      assert.equal(h.getPhase(), 'FAILED');
      assert.equal(h.getLog().find((e) => e.type === 'failed').outcome, 'INSUFFICIENT_ROSTER');
      assert.deepEqual(tells(), []);
    } else {
      assert.equal(h.getPhase(), 'R1');
      assert.equal(tells().length, 3);
      assert.ok(tells().every((e) => e.t === 6000 && e.targetId !== 'p2'));
      h.advanceTo(T + 6001);
      assert.equal(tells().length, 3);
    }
  }
  expire(2);
  expire(5);
});

test('llorona | tracking details belong to the affected player and Director even after restore', () => {
  function observe(state) {
    const h = active();
    send(h, 'p2', T, 'trackingState', { state });
    h.advanceTo(T + 2501);
    const cp = h.checkpoint();
    cp.log.push({ phase: 'R1', t: cp.vt, type: 'tracking-lost', state, playerId: 'p2' });
    cp.log.push({ phase: 'R1', t: cp.vt, type: 'hold-cancelled', reason: 'tracking-lost', playerId: 'p2' });
    h.restore(JSON.parse(JSON.stringify(cp)));
    assert.equal(h.getSnapshot('p2').you.trackingState, state);
    const peer = h.getSnapshot('p1');
    const result = [h.getSnapshot(null), peer.haunt, peer.players, h.getRecentLog(), h.getLog()];
    assert.doesNotMatch(JSON.stringify(result), /tracking|"limited"|"lost"/i);
    return result;
  }
  assert.deepEqual(observe('limited'), observe('lost'));
});

// The first shadow death sends ONE tutorial lie to the killer. Everything the killer does is public,
// so two matches with different nonces share a public history and differ only in the lie itself.
function tutorialRun(matchNonce) {
  const h = make({ matchNonce });
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  for (let step = 0, at = T; h.getSnapshot('p4').haunt.enemies.length === 3 && step < 40; step += 1) {
    const e = h.getSnapshot('p4').haunt.enemies[0];
    // Walk the striker next to the first shadow, then strike until it dies.
    const graph = h.getGraph();
    const path = (from, to) => {
      const prev = new Map([[from, null]]);
      const q = [from];
      while (q.length) {
        const c = q.shift();
        for (const n of graph.get(c).connections) {
          if (graph.get(n).forbidden || prev.has(n)) continue;
          prev.set(n, c);
          q.push(n);
        }
      }
      const out = [];
      for (let k = to; k !== from; k = prev.get(k)) out.unshift(k);
      return out;
    };
    for (const hop of path(h.getSnapshot('p4').you.nodeId, e.nodeId)) send(h, 'p4', at, 'move', { toNodeId: hop });
    for (let i = 0; i < 2 && h.getSnapshot('p4').haunt.enemies.some((x) => x.id === e.id); i += 1) {
      at += 1000;
      h.advanceTo(at);
      h.dispatch('p4', packet(h, 'strike', { targetId: e.id }), at);
    }
  }
  return h;
}

test('llorona | full bystander frames and public events conceal the private lie store and nonce', () => {
  const nonceA = options.matchNonce;
  const nonceB = 1234567;
  const a = tutorialRun(nonceA);
  const b = tutorialRun(nonceB);
  for (const h of [a, b]) {
    assert.equal(h.getSnapshot('p4').you.lies.length, 1, 'the killer gets the tutorial lie');
    assert.equal(h.getSnapshot('p4').you.lies[0].tutorial, true);
    for (const pid of ['p1', 'p2', 'p3', 'p5']) assert.deepEqual(h.getSnapshot(pid).you.lies, []);
  }
  const bystanders = ['p1', 'p2', 'p3', 'p5'];
  function observe(h, nonce) {
    const out = projection(h, bystanders);
    const lie = h.getSnapshot('p4').you.lies[0];
    const wire = JSON.stringify(out);
    // A lie can name a seat or a node that is public anyway. Its own identifier is the part that must stay private.
    assert.ok(!wire.includes(JSON.stringify(lie.id)), 'lie id leaked');
    assert.ok(!wire.includes(String(nonce)), 'private nonce leaked');
    // A bystander's own `you` is theirs to see. Everything else a bystander or the TV gets must hold no private key.
    const shared = JSON.stringify({ frames: out.frames.map((f) => ({ ...f, you: undefined })), log: out.log });
    assert.ok(!/wire-private-|"(matchNonce|privateLog|director|commandId|channelId|claimNodeId|claimPlayerId|sanity|inventory|nearbyItems)":|"lies":\[/.test(shared),
      'private key in a shared view');
    // Her own hp is public. A hero's meters are not.
    for (const f of out.frames) assert.ok(!/"(hp|sanity)":/.test(JSON.stringify(f.players)), 'hero meter in the public roster');
    for (const frame of out.frames.slice(1)) assert.deepEqual(frame.you.lies, []);
    // The Director store is server-private: only the Director snapshot has it, never a player or the TV.
    assert.ok(!('director' in h.getSnapshot(null)));
    assert.ok(h.getDirectorSnapshot().director.lies.length >= 1);
    assert.ok(h.getPrivateLog().some((e) => e.type === 'lie-issued'));
    return out;
  }
  // Identical public history and only the secret differs: every unauthorized view is byte-identical.
  assert.deepEqual(observe(a, nonceA), observe(b, nonceB));
  // The public log says only that she whispered. No target, kind, node or label.
  const whisper = a.getLog().find((e) => e.type === 'GHOST_WHISPERS');
  assert.deepEqual(Object.keys(whisper).sort(), ['beat', 'lies', 'phase', 't', 'tutorial', 'type']);
  assert.equal(whisper.lies, 1);
});

test('llorona | the keepsake is not available before the finale and an unavailable probe reveals nothing', () => {
  const h = prep();
  for (const pid of ['p3', 'p5']) {
    const answer = h.dispatch(pid, packet(h, 'pickupItem', { itemId: 'keepsake-1' }), T);
    denied(answer, 'ITEM_UNAVAILABLE');
    denied(h.dispatch(pid, packet(h, 'dropItem', { itemId: 'keepsake-1' }), T), 'ITEM_UNAVAILABLE');
    denied(h.dispatch(pid, packet(h, 'pickupItem', { itemId: 'no-such-item' }), T), 'ITEM_UNAVAILABLE');
    assert.deepEqual(h.getSnapshot(pid).you.inventory, []);
  }
  // The answers are the same for an item nobody can see as for the keepsake.
  assert.equal(JSON.stringify(h.dispatch('p3', packet(h, 'pickupItem', { itemId: 'keepsake-1' }), T).error),
    JSON.stringify(h.dispatch('p3', packet(h, 'pickupItem', { itemId: 'zzz' }), T).error));
});

test('llorona | disconnect and all-stop gates precede replay, only host resume thaws play', () => {
  const h = active();
  const move = packet(h, 'move', { toNodeId: 'hall-fork' });
  const first = accepted(h.dispatch('p2', move, T + 299.9));
  assert.equal(h.getNow(), 299);
  assert.equal(h.advanceTo(T + 298), false);
  send(h, 'p2', T + 300, 'trackingState', { state: 'lost' });
  denied(h.dispatch('p2', move, T + 300), 'TRACKING_LOST');
  send(h, 'p2', T + 300, 'trackingState', { state: 'tracking' });
  accepted(h.setConnected('p2', false, T + 300));
  denied(h.dispatch('p2', move, T + 300), 'NOT_CONNECTED');
  accepted(h.setConnected('p2', true, T + 300));
  assert.deepEqual(h.dispatch('p2', move, T + 300), { ...first, replayed: true });
  accepted(h.setConnected('p1', false, T + 300));
  assert.equal(h.isHostPaused(), true);
  const paused = projection(h);
  accepted(h.setConnected('p1', false, T + 500));
  denied(h.dispatch('p2', move, T + 5000), 'HOST_PAUSED');
  assert.deepEqual(projection(h), paused);

  const stop = packet(h, 'allStop');
  accepted(h.dispatch('p3', stop, T + 5000));
  assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
  assert.equal(send(h, 'p4', T + 6000, 'allStop').alreadyStopped, true);
  accepted(h.setConnected('p1', true, T + 7000));
  assert.equal(h.isHostPaused(), false);
  assert.equal(h.getPhase(), 'STOPPED');
  denied(h.dispatch('p2', packet(h, 'move', { toNodeId: 'hall' }), T + 8000), 'STOPPED');
  denied(h.dispatch('p3', packet(h, 'resume'), T + 8000), 'NOT_HOST');
  send(h, 'p1', T + 9000, 'resume');
  assert.equal(h.getPhase(), 'R1');
  assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
  assert.equal(h.getNow(), 300);
  assert.equal(h.getSnapshot('p2').you.nodeId, 'hall-fork');
  denied(h.dispatch('p2', move, T + 9000), 'STALE_GENERATION');
  denied(h.dispatch('p3', stop, T + 9000), 'STALE_GENERATION');
  const fresh = packet(h, 'move', { toNodeId: 'hall' });
  const reply = accepted(h.dispatch('p2', fresh, T + 9001));
  assert.equal(h.getNow(), 301);
  const after = projection(h);
  assert.deepEqual(h.dispatch('p2', fresh, T + 9001), { ...reply, replayed: true });
  assert.deepEqual(projection(h), after);
});

test('llorona | expiry over stopped PREP rebuilds a fresh connected-only lobby', () => {
  const h = prep();
  const nonce = h.checkpoint().opts.matchNonce;
  const move = packet(h, 'move', { toNodeId: 'hall-fork' });
  accepted(h.dispatch('p2', move, T));
  send(h, 'p4', T, 'allStop');
  const late = packet(h, 'allStop');
  for (const pid of ['p1', 'p3']) accepted(h.setConnected(pid, false, T));
  // p3 is absent but not up for expiry. p4 is in the batch but still connected.
  assert.equal(accepted(h.expireSeats(['p4', 'p1'], T + 30000)).lobbyReset, true);
  assert.equal(h.getPhase(), 'LOBBY');
  assert.equal(h.getHost(), 'p2');
  assert.equal(h.getStopGeneration(), late.stopGeneration + 1);
  assert.notEqual(h.checkpoint().opts.matchNonce, nonce);
  assert.deepEqual(h.getLog().map((ev) => ev.type), ['lobby-reset']);
  assert.deepEqual(h.getSnapshot(null).players.map((p) => [p.id, p.name, p.nodeId, p.connected]),
    [['p2', 'Seat p2', 'hall-fork', true], ['p4', 'Seat p4', 'hall', true], ['p5', 'Seat p5', 'hall', true]]);
  denied(h.dispatch('p4', late, T + 30000), 'STALE_GENERATION');
  send(h, 'p2', T + 30000, 'begin');
  // The new match can reuse the same command id without replaying the old move.
  send(h, 'p2', T + 30000, 'move', { commandId: move.commandId, toNodeId: 'spine' });
  assert.equal(h.getSnapshot('p2').you.nodeId, 'spine');
});

test('llorona | active restore skips downtime and preserves exact views across simultaneous expiry', () => {
  const live = active();
  const at = T + 3179;
  const move = packet(live, 'move', { toNodeId: 'corner-a' });
  const first = accepted(live.dispatch('p5', move, T + 400));
  live.advanceTo(at);
  assert.equal(live.getPhase(), 'R1');
  assert.equal(live.getNow(), at - T);
  const copy = createHaunt(options);
  const later = at + 86400000;
  copy.restore(JSON.parse(JSON.stringify(live.checkpoint())), later);
  assert.deepEqual(copy.dispatch('p5', move, later), { ...first, replayed: true });
  assert.deepEqual(projection(copy), projection(live));
  function expire(h, now, batch) {
    accepted(h.setConnected('p1', false, now + 1));
    accepted(h.setConnected('p3', false, now + 1));
    const result = accepted(h.expireSeats(batch, now + 30001));
    assert.equal(result.promotedHost, 'p2');
    assert.equal(result.hostResumed, true);
    assert.equal(h.getNow(), at - T + 1);
    assert.deepEqual(h.getSnapshot(null).players.map((p) => p.id), ['p2', 'p4', 'p5']);
    for (const id of ['p1', 'p3']) assert.deepEqual(h.getSnapshot(id), h.getSnapshot(null));
    return result;
  }
  assert.deepEqual(expire(live, at, ['p1', 'p3']), expire(copy, later, ['p3', 'p2', 'p1', 'p3']));
  assert.deepEqual(projection(copy), projection(live));
  live.advanceTo(at + 35001);
  for (const dt of [1, 99, 1000, 3217, 5000]) copy.advanceTo(later + 30001 + dt);
  assert.equal(live.getNow(), at - T + 5001);
  assert.deepEqual(projection(copy), projection(live));
});

test('llorona | a restored checkpoint keeps the lie store, which stays out of every other view', () => {
  const h = tutorialRun(options.matchNonce);
  const before = h.getSnapshot('p4').you.lies;
  assert.equal(before.length, 1);
  const copy = createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(copy.getSnapshot('p4').you.lies, before);
  assert.deepEqual(copy.getSnapshot(null), h.getSnapshot(null));
  for (const pid of ['p1', 'p2', 'p3', 'p5']) assert.deepEqual(copy.getSnapshot(pid).you.lies, []);
  assert.doesNotMatch(JSON.stringify([copy.getSnapshot(null), copy.getRecentLog(12)]), /lie-r1|"lies":\[\{/);
});
