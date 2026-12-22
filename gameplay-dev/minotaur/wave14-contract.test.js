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

// ---------------------------------------------------------------------------------------------------------------
// H7-01 Leviathan. The same public API the host uses (the host never touches the engine's private store or log).
// The hidden crush schedule (when the coil next crushes a door and which anchor) and the boss dodge draws are the
// private state. Everything below drives public commands only.
const L = require('./leviathan-haunt.js');

function leviathan(extra = {}, ids = seats) {
  const h = L.createLeviathanHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

function route(h, from, goals, blocked = []) {
  const graph = h.getGraph();
  const paths = new Map([[from, []]]);
  for (const [node, path] of paths) {
    if (goals.includes(node)) return path;
    for (const next of graph.get(node).connections) {
      if (!graph.get(next).forbidden && !blocked.includes(next) && !paths.has(next)) paths.set(next, [...path, next]);
    }
  }
  throw new Error(`no route ${from} -> ${goals}`);
}

function walkTo(h, pid, goals, at) {
  const denied = h.getSnapshot(null).haunt.deniedNode;
  for (const step of route(h, h.getSnapshot(pid).you.nodeId, [].concat(goals), denied ? [denied] : [])) {
    send(h, pid, at, 'move', { toNodeId: step });
  }
}

// Ordinary play by one seat from begin to the first moment of R3: strike every flood-spawn with a real strike,
// stay off a telegraphed door, then clear the rehearsal denial from next door.
function toLeviathanFinale(h, pid = 'p1') {
  let at = T;
  const clock = (ms) => { at += ms; h.advanceTo(at); };
  send(h, 'p1', at, 'begin');
  send(h, 'p1', at, 'start');
  const killAll = () => {
    for (let guard = 0; guard < 40; guard += 1) {
      const snap = h.getSnapshot(pid).haunt;
      if (snap.enemies.length === 0) return;
      const crush = snap.tells.find((t) => t.kind === 'coil-crush');
      if (crush && h.getSnapshot(pid).you.nodeId === crush.nodeId) walkTo(h, pid, ['hall'], at);
      const e = snap.enemies[0];
      const near = [e.nodeId, ...h.getGraph().get(e.nodeId).connections].filter((n) => !h.getGraph().get(n).forbidden);
      walkTo(h, pid, near, at);
      const r = h.dispatch(pid, packet(h, 'strike', { targetId: e.id }), at);
      if (!r.ok) assert.equal(r.error.code, 'COOLDOWN', JSON.stringify(r));
      clock(1000);
    }
    assert.fail('could not clear enemies');
  };
  killAll();
  assert.equal(h.getPhase(), 'BREATHER_1');
  send(h, 'p1', at, 'skipBreather');
  killAll();
  walkTo(h, pid, ['hall'], at);
  for (let guard = 0; guard < 80 && h.getSnapshot(null).haunt.deniedNode === null; guard += 1) clock(100);
  const denied = h.getSnapshot(null).haunt.deniedNode;
  assert.notEqual(denied, null, 'the rehearsal crush landed');
  walkTo(h, pid, h.getGraph().get(denied).connections.filter((n) => !h.getGraph().get(n).forbidden), at);
  const hold = send(h, pid, at, 'beginClear', { nodeId: denied });
  for (let ms = 0; ms < L.CLEAR_MS; ms += 500) { clock(500); if (ms + 500 < L.CLEAR_MS) send(h, pid, at, 'holdAck', { channelId: hold.channelId }); }
  send(h, pid, at, 'finishClear', { channelId: hold.channelId });
  assert.equal(h.getPhase(), 'BREATHER_2');
  send(h, 'p1', at, 'skipBreather');
  assert.equal(h.getPhase(), 'R3');
  return { at, clock };
}

test('leviathan | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(L.createHaunt, L.createLeviathanHaunt);
  assert.equal(L.SCENARIO_ID, 'H7-01.three-seals');
  assert.equal(L.MIN_PLAYERS, 1);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'getPrivateLog', 'getDirectorSnapshot', 'checkpoint', 'restore',
    'setConnected', 'expireSeats', 'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase',
    'isHostPaused', 'getGraph']) {
    assert.equal(typeof leviathan({}, ['p1'])[name], 'function', name);
  }
});

test('leviathan | solo, duo and party are declared before the haunt starts', () => {
  const declared = (n) => {
    const h = leviathan({}, seats.slice(0, n));
    const lobby = h.getSnapshot('p1').haunt;
    send(h, 'p1', T, 'begin');
    return { lobby, begun: h.getSnapshot('p1').haunt };
  };
  for (const [n, solo, required, hp, mode] of [[1, true, 3, 100, 'sequential'], [2, false, 2, 200, 'simultaneous'], [5, false, 3, 200, 'simultaneous']]) {
    const { lobby, begun } = declared(n);
    for (const view of [lobby, begun]) {
      assert.equal(view.soloHard, solo);
      assert.equal(view.soloNotice, solo ? 'solo: hard' : null);
      assert.equal(view.boss.maxHp, hp);
    }
    assert.equal(begun.sealsRequired, required);
    assert.equal(begun.seals.mode, mode);
    assert.equal(begun.anchors.filter((a) => a.active).length, required);
  }
});

test('leviathan | tracking details belong to the affected player and Director even after restore', () => {
  function observe(state) {
    const h = leviathan();
    send(h, 'p1', T, 'begin');
    send(h, 'p1', T, 'start');
    send(h, 'p2', T, 'trackingState', { state });
    h.advanceTo(T + 2501);
    const cp = h.checkpoint();
    h.restore(JSON.parse(JSON.stringify(cp)));
    assert.equal(h.getSnapshot('p2').you.trackingState, state);
    const peer = h.getSnapshot('p1');
    const result = [h.getSnapshot(null), peer.haunt, peer.players, h.getRecentLog(), h.getLog()];
    assert.doesNotMatch(JSON.stringify(result), /"(limited|lost)"|trackingState|trackingImmune/i);
    return result;
  }
  assert.deepEqual(observe('limited'), observe('lost'));
});

test('leviathan | the hidden crush schedule stays out of every shared view until its telegraph opens', () => {
  // Nonces 4 and 12 share the same public R2 history (the rehearsal door) and have different private R3 schedules.
  const run = (matchNonce) => {
    const h = leviathan({ matchNonce });
    const { at, clock } = toLeviathanFinale(h);
    return { h, abs: at, secret: h.getDirectorSnapshot().director.coil.nextAt - h.getNow() };
  };
  const runs = [run(4), run(12)];
  assert.notEqual(runs[0].secret, runs[1].secret, 'the schedules differ');
  assert.deepEqual(runs[0].h.getLog().filter((e) => e.type === 'node-crushed'), runs[1].h.getLog().filter((e) => e.type === 'node-crushed'));
  const open = Math.min(runs[0].secret, runs[1].secret);
  const bystanders = ['p2', 'p3', 'p4', 'p5'];
  let compared = 0;
  const KEYS = /"(matchNonce|privateLog|director|dodgeDraws|crush-chosen|crush-skipped|targetN|eligible|nextAt|nextLashAt|coil|channelId)":|wire-private-/;
  for (let offset = 0; offset < open; offset += 250) {
    const shared = runs.map(({ h }) => JSON.stringify({ ...projection(h, bystanders), frames: undefined, views: projection(h, bystanders).frames.map((f) => ({ ...f, you: undefined })) }));
    assert.equal(shared[0], shared[1], `shared views identical at +${offset}`);
    assert.doesNotMatch(shared[0], KEYS);
    for (const pid of bystanders) {
      assert.equal(JSON.stringify(runs[0].h.getSnapshot(pid).you), JSON.stringify(runs[1].h.getSnapshot(pid).you), `${pid} own view`);
    }
    compared += 1;
    for (const r of runs) { r.abs += 250; r.h.advanceTo(r.abs); }
  }
  assert.ok(compared >= 4, 'non-vacuous');
  // Just after the earlier telegraph the one authorized disclosure differs, and only for the earlier schedule.
  const early = runs[0].secret < runs[1].secret ? runs[0] : runs[1];
  early.abs += 500;
  early.h.advanceTo(early.abs);
  const tells = (r) => r.h.getSnapshot(null).haunt.tells.filter((t) => t.kind === 'coil-crush');
  assert.equal(tells(early).length, 1);
  assert.equal(tells(runs.find((r) => r !== early)).length, 0);
  // The Director store is server-private: only the Director snapshot and the private log carry the schedule.
  assert.ok(!('director' in early.h.getSnapshot(null)));
  assert.ok(early.h.getPrivateLog().some((e) => e.type === 'crush-chosen'));
  assert.doesNotMatch(JSON.stringify(projection(early.h, bystanders)), /crush-chosen|"eligible"|targetN/);
});

test('leviathan | a seat\'s hold id and lease never reach another seat or the shared views', () => {
  const h = leviathan();
  let { at } = toLeviathanFinale(h);
  // Wait for the first door of the finale to be crushed, then clear it from next door.
  for (let guard = 0; guard < 200 && h.getSnapshot(null).haunt.deniedNode === null; guard += 1) { at += 100; h.advanceTo(at); }
  const door = h.getSnapshot(null).haunt.deniedNode;
  assert.notEqual(door, null);
  walkTo(h, 'p1', h.getGraph().get(door).connections.filter((n) => !h.getGraph().get(n).forbidden && n !== 'spine'), at);
  const hold = send(h, 'p1', at, 'beginClear', { nodeId: door });
  const mine = JSON.stringify(h.getSnapshot('p1').you.hold);
  assert.ok(mine.includes(hold.channelId) && mine.includes('leaseExpiresAt'), 'the owner sees the hold');
  const others = [...['p2', 'p3', 'p4', 'p5'].map((p) => h.getSnapshot(p)), h.getSnapshot(null)];
  const shared = JSON.stringify([others, h.getLog(), h.getRecentLog(12)]);
  assert.ok(!shared.includes(hold.channelId), 'channel id leaked');
  assert.ok(!shared.includes('leaseExpiresAt'), 'a lease reached another seat or a shared view');
  for (const snap of others) assert.equal(snap.you?.hold ?? null, null);
  // A public cancel line carries who, where and why, but never the channel id.
  send(h, 'p1', at, 'cancel', { channelId: hold.channelId });
  const line = h.getLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.deepEqual(Object.keys(line).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
  assert.ok(h.getPrivateLog().some((e) => e.type === 'hold-cancelled' && e.channelId === hold.channelId), 'the private log keeps it');
});

test('leviathan | disconnect and all-stop gates precede replay, only host resume thaws play', () => {
  const h = leviathan();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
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
  denied(h.dispatch('p2', move, T + 5000), 'HOST_PAUSED');
  assert.deepEqual(projection(h), paused);

  const stop = packet(h, 'allStop');
  accepted(h.dispatch('p3', stop, T + 5000));
  assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
  assert.equal(send(h, 'p4', T + 6000, 'allStop').alreadyStopped, true);
  accepted(h.setConnected('p1', true, T + 7000));
  assert.equal(h.getPhase(), 'STOPPED');
  denied(h.dispatch('p2', packet(h, 'move', { toNodeId: 'hall' }), T + 8000), 'STOPPED');
  denied(h.dispatch('p3', packet(h, 'resume'), T + 8000), 'NOT_HOST');
  send(h, 'p1', T + 9000, 'resume');
  assert.equal(h.getPhase(), 'R1');
  assert.equal(h.getNow(), 300);
  denied(h.dispatch('p2', move, T + 9000), 'STALE_GENERATION');
  denied(h.dispatch('p3', stop, T + 9000), 'STALE_GENERATION');
  const fresh = packet(h, 'move', { toNodeId: 'hall' });
  const reply = accepted(h.dispatch('p2', fresh, T + 9001));
  const after = projection(h);
  assert.deepEqual(h.dispatch('p2', fresh, T + 9001), { ...reply, replayed: true });
  assert.deepEqual(projection(h), after);
});

test('leviathan | expiry over stopped PREP rebuilds a fresh connected-only lobby with a new private nonce', () => {
  const h = leviathan();
  send(h, 'p1', T, 'begin');
  const nonce = h.checkpoint().opts.matchNonce;
  send(h, 'p4', T, 'allStop');
  const late = packet(h, 'allStop');
  for (const pid of ['p1', 'p3']) accepted(h.setConnected(pid, false, T));
  assert.equal(accepted(h.expireSeats(['p4', 'p1'], T + 30000)).lobbyReset, true);
  assert.equal(h.getPhase(), 'LOBBY');
  assert.equal(h.getHost(), 'p2');
  assert.notEqual(h.checkpoint().opts.matchNonce, nonce);
  assert.deepEqual(h.getLog().map((ev) => ev.type), ['lobby-reset']);
  denied(h.dispatch('p4', late, T + 30000), 'STALE_GENERATION');
  send(h, 'p2', T + 30000, 'begin');
  assert.equal(h.getPhase(), 'PREP');
});

test('leviathan | a restored checkpoint keeps the schedule, which stays out of every other view', () => {
  const h = leviathan();
  const { at } = toLeviathanFinale(h);
  h.advanceTo(at + 600);
  const schedule = h.getDirectorSnapshot().director.coil;
  assert.equal(typeof schedule.nextAt, 'number');
  const copy = L.createLeviathanHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(copy.getDirectorSnapshot().director.coil, schedule, 'the private schedule survives a restore');
  assert.deepEqual(projection(copy), projection(h), 'every public view is identical after a restore');
  // The restored engine reaches the same telegraph at the same moment and the old one does the same.
  h.advanceTo(at + 600 + 8000);
  copy.advanceTo(5_000_000 + 8000);
  assert.deepEqual(projection(copy), projection(h));
  assert.doesNotMatch(JSON.stringify(projection(copy)), /"(nextAt|crush-chosen|privateLog|director)"/);
});

// ---------------------------------------------------------------------------------------------------------------
// H3-02 Hunter. The same public API the host uses. The private state is the hunter's node while it is camouflaged,
// the noise table with its current ping, and the match nonce. Everything the host forwards is a public command; the
// host derives stillness from the pose stream and sends `reportMotion{isStill}` only. Worlds are staged with a
// checkpoint edit (the engine's own server-side store) exactly as hunter-haunt.test.js does.
const HT = require('./hunter-haunt.js');

function hunter(extra = {}, ids = seats) {
  const h = HT.createHunterHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

function edit(h, fn) {
  const cp = h.checkpoint();
  fn(cp);
  h.restore(cp);
}

// begin -> R3 with everyone standing at `where` when the finale opens (positions carry over from the breather).
function toHunterFinale(h, { where = 'mouth', open = false } = {}) {
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const clear = (extra = () => {}) => {
    edit(h, (cp) => { for (const e of cp.hatch) e.status = 'DEAD'; extra(cp); });
    h.dispatch('p1', packet(h, 'cancel'), T); // any dispatched command lets the engine notice the clear
  };
  clear();
  assert.equal(h.getPhase(), 'BREATHER_1');
  send(h, 'p1', T, 'skipBreather');
  clear();
  clear((cp) => { cp.round.practiceDone = true; });
  assert.equal(h.getPhase(), 'BREATHER_2');
  edit(h, (cp) => { for (const p of cp.players) p.nodeId = where; });
  send(h, 'p1', T, 'skipBreather');
  assert.equal(h.getPhase(), 'R3');
  if (open) edit(h, (cp) => { cp.round.mirrorOpensAt = cp.vt; });
}

test('hunter | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(HT.createHaunt, HT.createHunterHaunt);
  assert.equal(HT.SCENARIO_ID, 'H3-02.no-more-hiding');
  assert.equal(HT.MIN_PLAYERS, 2);
  assert.equal(HT.R3_MIRROR_COLD_MS, 85000);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'getPrivateLog', 'getDirectorSnapshot', 'checkpoint', 'restore',
    'setConnected', 'expireSeats', 'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase',
    'isHostPaused', 'getGraph', 'reportPose']) {
    assert.equal(typeof hunter({}, ['p1'])[name], 'function', name);
  }
});

test('hunter | solo is impossible: declared before the haunt starts, refused at begin, and a full party is not told so', () => {
  const lone = hunter({}, ['p1']);
  const lobby = lone.getSnapshot('p1').haunt;
  assert.equal(lobby.soloRule, 'impossible');
  assert.equal(lobby.soloNotice, 'solo: impossible');
  assert.equal(lobby.hunter.maxHp, 200, 'the solo value never applies');
  denied(lone.dispatch('p1', packet(lone, 'begin'), T), 'SOLO_IMPOSSIBLE');
  assert.equal(lone.getPhase(), 'LOBBY');
  assert.equal(lone.getSnapshot('p1').haunt.soloNotice, 'solo: impossible');
  for (const n of [2, 5]) {
    const h = hunter({}, seats.slice(0, n));
    assert.equal(h.getSnapshot('p1').haunt.soloNotice, null);
    send(h, 'p1', T, 'begin');
    const begun = h.getSnapshot('p1').haunt;
    assert.equal(h.getPhase(), 'PREP');
    assert.equal(begun.soloRule, 'impossible');
    assert.equal(begun.soloNotice, null);
    assert.equal(begun.hunter.maxHp, 200);
  }
});

test('hunter | tracking details belong to the affected player and Director even after restore', () => {
  function observe(state) {
    const h = hunter();
    send(h, 'p1', T, 'begin');
    send(h, 'p1', T, 'start');
    send(h, 'p2', T, 'trackingState', { state });
    h.advanceTo(T + 2501);
    h.restore(JSON.parse(JSON.stringify(h.checkpoint())));
    assert.equal(h.getSnapshot('p2').you.trackingState, state);
    const peer = h.getSnapshot('p1');
    const result = [h.getSnapshot(null), peer.haunt, peer.players, h.getRecentLog(), h.getLog()];
    assert.doesNotMatch(JSON.stringify(result), /"(limited|lost)"|trackingState|trackingImmune/i);
    return result;
  }
  assert.deepEqual(observe('limited'), observe('lost'));
});

// Two nonces whose hidden hunters spawn on different nodes while the public history is identical.
function differingHunterNonces() {
  const spawn = (nonce) => {
    const h = hunter({ matchNonce: nonce });
    toHunterFinale(h);
    return h.getDirectorSnapshot().director.hunterNodeId;
  };
  const first = spawn(11);
  const other = [13, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((n) => spawn(n) !== first);
  assert.ok(other, 'the nonces gave no differing spawn');
  return [11, other];
}

test('hunter | the hidden hunter, the noise table and the ping stay out of every shared view until the mirror discloses it', () => {
  const [na, nb] = differingHunterNonces();
  const bystanders = ['p2', 'p3', 'p4', 'p5'];
  const run = (nonce) => {
    const h = hunter({ matchNonce: nonce });
    toHunterFinale(h, { open: true });
    // A noise record exists in both runs (an accepted public action) and the hidden hunter walks (privately).
    edit(h, (cp) => { cp.hunter.stepAt = cp.vt + 500; });
    const trace = [];
    const sample = () => {
      const out = projection(h, seats);
      const shared = JSON.stringify({ log: out.log, frames: out.frames.map((f) => ({ ...f, you: undefined })) });
      assert.doesNotMatch(shared, /"(matchNonce|privateLog|director|hunterNodeId|noise|ping|patrolIdx|beamImmuneUntil|stillSince|lastSampleAt|leaseExpiresAt)":|wire-private-|hunter-moved|hunter-spawned/);
      trace.push(JSON.stringify({
        views: [null, ...bystanders].map((pid) => ({ ...h.getSnapshot(pid), you: undefined })), log: out.log,
        errors: [h.dispatch('p2', packet(h, 'strike', { targetId: 'hunter' }), T + h.getNow()), h.dispatch('p3', packet(h, 'tagHunter', { revealId: 'reveal-1' }), T + h.getNow())]
          .map((r) => ({ ...r, commandId: 0 })),
      }));
    };
    sample();
    for (let at = T + 500; at <= T + 2500; at += 500) { h.advanceTo(at); sample(); }
    const secret = h.getDirectorSnapshot().director;
    // The one authorized disclosure: a valid mirror hold shows the node, and only for as long as it stands.
    edit(h, (cp) => { for (const p of cp.players) if (p.id === 'p1') p.nodeId = 'spine'; });
    const hold = send(h, 'p1', T + 2500, 'beginMirror');
    const shown = h.getSnapshot('p2').haunt.hunter;
    assert.equal(shown.revealed, true);
    assert.equal(shown.nodeId, h.getDirectorSnapshot().director.hunterNodeId, 'the disclosure is the Director truth');
    send(h, 'p1', T + 2500, 'cancel', { channelId: hold.channelId });
    assert.equal(h.getSnapshot('p2').haunt.hunter.nodeId, null, 'hidden again at once');
    return { trace, secret, privateLog: h.getPrivateLog() };
  };
  const a = run(na);
  const b = run(nb);
  assert.deepEqual(a.trace, b.trace, 'identical public history gives byte-identical unauthorized views, logs and errors');
  assert.ok(a.trace.length >= 6, 'non-vacuous');
  assert.ok(a.privateLog.some((e) => e.type === 'hunter-spawned') && b.privateLog.some((e) => e.type === 'hunter-spawned'));
  const spawned = (r) => r.privateLog.find((e) => e.type === 'hunter-spawned' && e.phase === 'R3').nodeId;
  assert.notEqual(spawned(a), spawned(b), 'the secrets differ');
  assert.ok(a.secret.privateLog.length > 0, 'the Director store holds the path');
});

test('hunter | simultaneous noises tie on ordinal player id for every nonce and the ping never leaves the Director', () => {
  const pings = new Set();
  for (const nonce of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const h = hunter({ matchNonce: nonce });
    toHunterFinale(h, { where: 'hall' });
    edit(h, (cp) => {
      cp.hatch = []; // two hatchlings at hall's neighbours so both heroes can strike at one instant
      for (const [i, nodeId] of [[91, 'corner-a'], [92, 'hall-fork']]) {
        cp.hatch.push({ id: `hatchling-0${i}`, serial: i, wave: 1, nodeId, hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 });
      }
      cp.hatchN = 92;
      cp.round.nextRefillAt = cp.vt + 1e9;
      cp.hunter.stepAt = cp.hunter.meleeAt = cp.hunter.beamAt = cp.vt + 1e9;
    });
    send(h, 'p4', T, 'strike', { targetId: 'hatchling-092' });
    send(h, 'p2', T, 'strike', { targetId: 'hatchling-091' });
    const { noise, ping } = h.getDirectorSnapshot().director;
    assert.deepEqual(noise.map((n) => n.id), ['p2', 'p4']);
    assert.equal(ping.pid, 'p2');
    pings.add(ping.pid);
    assert.doesNotMatch(JSON.stringify(projection(h)), /"(noise|ping|pid)"/);
  }
  assert.deepEqual([...pings], ['p2']);
});

test('hunter | stillness is the host\'s: only 2 s of continuous reportMotion samples clear a ping, and a total from a phone proves nothing', () => {
  const h = hunter();
  toHunterFinale(h, { where: 'hall' });
  edit(h, (cp) => {
    cp.hatch = [{ id: 'hatchling-091', serial: 91, wave: 1, nodeId: 'corner-a', hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }];
    cp.hatchN = 91;
    cp.round.nextRefillAt = cp.vt + 1e9;
    cp.hunter.stepAt = cp.hunter.meleeAt = cp.hunter.beamAt = cp.vt + 1e9;
  });
  const still = (at, isStill = true) => send(h, 'p2', at, 'reportMotion', { isStill });
  still(T);
  send(h, 'p2', T, 'strike', { targetId: 'hatchling-091' });
  const noise = () => h.getDirectorSnapshot().director.noise.map((n) => n.id);
  assert.deepEqual(noise(), ['p2']);
  send(h, 'p2', T, 'reportMotion', { isStill: true, steadyMs: 600000 }); // a client total is ignored
  assert.deepEqual(noise(), ['p2'], 'a client steadyMs proves nothing');
  denied(h.dispatch('p2', packet(h, 'reportMotion', { isStill: 'yes' }), T), 'INVALID_COMMAND');
  denied(h.dispatch('p2', packet(h, 'reportMotion', {}), T), 'INVALID_COMMAND');
  still(T + 500);
  still(T + 1000);
  still(T + 1500, false); // two moving samples: the 2 s start over
  still(T + 1500, false);
  still(T + 2000);
  assert.deepEqual(noise(), ['p2'], 'moving broke the stillness');
  still(T + 2500);
  still(T + 3000);
  still(T + 3500);
  assert.deepEqual(noise(), ['p2'], '1500 ms since the last movement');
  still(T + 4000);
  assert.deepEqual(noise(), [], '2000 ms of continuous host-observed stillness');
});

test('hunter | the mirror hold id and lease never reach another seat or the shared views', () => {
  const h = hunter();
  toHunterFinale(h, { open: true });
  edit(h, (cp) => { for (const p of cp.players) if (p.id === 'p1') p.nodeId = 'spine'; });
  const hold = send(h, 'p1', T, 'beginMirror');
  assert.equal(hold.revealId, 'reveal-1');
  const mine = JSON.stringify(h.getSnapshot('p1').you.hold);
  assert.ok(mine.includes(hold.channelId) && mine.includes('leaseExpiresAt'), 'the owner sees the hold');
  const others = [...['p2', 'p3', 'p4', 'p5'].map((p) => h.getSnapshot(p)), h.getSnapshot(null)];
  const shared = JSON.stringify([others, h.getLog(), h.getRecentLog(12)]);
  assert.ok(!shared.includes(hold.channelId), 'channel id leaked');
  assert.ok(!shared.includes('leaseExpiresAt'), 'a lease reached another seat or a shared view');
  assert.ok(shared.includes('reveal-1'), 'the reveal id is public by design');
  for (const snap of others) assert.equal(snap.you?.hold ?? null, null);
  send(h, 'p1', T, 'cancel', { channelId: hold.channelId });
  const line = h.getLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.ok(!('channelId' in line) && !('itemId' in line));
  assert.ok(h.getPrivateLog().some((e) => e.type === 'hold-cancelled' && e.channelId === hold.channelId), 'the private log keeps it');
});

test('hunter | disconnect and all-stop gates precede replay, only host resume thaws play', () => {
  const h = hunter();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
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
  denied(h.dispatch('p2', move, T + 5000), 'HOST_PAUSED');
  assert.deepEqual(projection(h), paused);

  const stop = packet(h, 'allStop');
  accepted(h.dispatch('p3', stop, T + 5000));
  assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
  assert.equal(send(h, 'p4', T + 6000, 'allStop').alreadyStopped, true);
  accepted(h.setConnected('p1', true, T + 7000));
  assert.equal(h.getPhase(), 'STOPPED');
  denied(h.dispatch('p2', packet(h, 'move', { toNodeId: 'hall' }), T + 8000), 'STOPPED');
  denied(h.dispatch('p3', packet(h, 'resume'), T + 8000), 'NOT_HOST');
  send(h, 'p1', T + 9000, 'resume');
  assert.equal(h.getPhase(), 'R1');
  assert.equal(h.getNow(), 300);
  denied(h.dispatch('p2', move, T + 9000), 'STALE_GENERATION');
  denied(h.dispatch('p3', stop, T + 9000), 'STALE_GENERATION');
  const fresh = packet(h, 'move', { toNodeId: 'hall' });
  const reply = accepted(h.dispatch('p2', fresh, T + 9001));
  const after = projection(h);
  assert.deepEqual(h.dispatch('p2', fresh, T + 9001), { ...reply, replayed: true });
  assert.deepEqual(projection(h), after);
});

test('hunter | expiry over stopped PREP rebuilds a fresh connected-only lobby with a new private nonce', () => {
  const h = hunter();
  send(h, 'p1', T, 'begin');
  const nonce = h.checkpoint().opts.matchNonce;
  send(h, 'p4', T, 'allStop');
  const late = packet(h, 'allStop');
  for (const pid of ['p1', 'p3']) accepted(h.setConnected(pid, false, T));
  assert.equal(accepted(h.expireSeats(['p4', 'p1'], T + 30000)).lobbyReset, true);
  assert.equal(h.getPhase(), 'LOBBY');
  assert.equal(h.getHost(), 'p2');
  assert.notEqual(h.checkpoint().opts.matchNonce, nonce);
  assert.deepEqual(h.getLog().map((ev) => ev.type), ['lobby-reset']);
  denied(h.dispatch('p4', late, T + 30000), 'STALE_GENERATION');
  send(h, 'p2', T + 30000, 'begin');
  assert.equal(h.getPhase(), 'PREP');
});

test('hunter | a restored checkpoint keeps the hidden hunter and the noise table, which stay out of every other view', () => {
  const h = hunter();
  toHunterFinale(h, { open: true });
  edit(h, (cp) => { for (const p of cp.players) if (p.id === 'p1') p.nodeId = 'spine'; });
  const hold = send(h, 'p1', T, 'beginMirror');
  send(h, 'p1', T, 'cancel', { channelId: hold.channelId });
  h.advanceTo(T + 600);
  const secret = h.getDirectorSnapshot().director;
  assert.ok(secret.noise.length > 0 && typeof secret.hunterNodeId === 'string');
  const copy = HT.createHunterHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(copy.getDirectorSnapshot().director.noise, secret.noise);
  assert.equal(copy.getDirectorSnapshot().director.hunterNodeId, secret.hunterNodeId);
  assert.deepEqual(projection(copy), projection(h), 'every public view is identical after a restore');
  h.advanceTo(T + 600 + 8000);
  copy.advanceTo(5_000_000 + 8000);
  assert.deepEqual(projection(copy), projection(h));
  assert.doesNotMatch(JSON.stringify(projection(copy)), /"(noise|ping|hunterNodeId|privateLog|director)"/);
});

// ---------------------------------------------------------------------------------------------------------------
// H1-01 The Darkness. The same public API the host uses. There is no random draw at all: the private state is the match
// nonce, the replay keys, the Director log and each seat's own hold, HP, Sanity, tracking and burn cooldown.
const DK = require('./darkness-haunt.js');

function darkness(extra = {}, ids = seats) {
  const h = DK.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

// begin -> start in R1 with the shamblers removed, p1 and p2 on hall, then the R2 clock (shamblers alive, anchors open).
function toDarknessBurn(h) {
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const cp = h.checkpoint();
  for (const e of cp.shamblers) e.status = 'DEAD';
  h.restore(cp);
  h.dispatch('p1', packet(h, 'cancel'), T); // any dispatched command lets the engine notice the clear
  assert.equal(h.getPhase(), 'BREATHER_1');
  send(h, 'p1', T, 'skipBreather');
  assert.equal(h.getPhase(), 'R2');
}

test('darkness | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(DK.createHaunt, DK.createDarknessHaunt);
  assert.equal(DK.SCENARIO_ID, 'H1-01.burn-the-darkness');
  assert.equal(DK.MIN_PLAYERS, 1);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'getPrivateLog', 'getDirectorSnapshot', 'checkpoint', 'restore',
    'setConnected', 'expireSeats', 'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase',
    'isHostPaused', 'getGraph']) {
    assert.equal(typeof darkness({}, ['p1'])[name], 'function', name);
  }
});

test('darkness | solo: hard and its rule are declared in the lobby and at begin; a party is not told so', () => {
  const lone = darkness({}, ['p1']);
  const lobby = lone.getSnapshot('p1').haunt;
  assert.equal(lobby.soloNotice, 'solo: hard');
  assert.equal(lobby.soloRule, DK.SOLO_RULE);
  const begun = send(lone, 'p1', T, 'begin');
  assert.equal(begun.soloRule, DK.SOLO_RULE);
  assert.equal(begun.bossHpMax, 100);
  const party = darkness({}, ['p1', 'p2']);
  const result = send(party, 'p1', T, 'begin');
  assert.equal(result.soloNotice, null);
  assert.equal(result.bossHpMax, 200);
});

test('darkness | tracking details belong to the affected player and Director even after restore', () => {
  function observe(state) {
    const h = darkness();
    toDarknessBurn(h);
    send(h, 'p2', T, 'trackingState', { state });
    h.advanceTo(T + 2501);
    h.restore(JSON.parse(JSON.stringify(h.checkpoint())));
    assert.equal(h.getSnapshot('p2').you.trackingState, state);
    const peer = h.getSnapshot('p1');
    const result = [h.getSnapshot(null), peer.haunt, peer.players, h.getRecentLog(), h.getLog()];
    assert.doesNotMatch(JSON.stringify(result), /"(limited|lost)"|trackingState|trackingImmune/i);
    return result;
  }
  assert.deepEqual(observe('limited'), observe('lost'));
});

test('darkness | the nonce changes no public byte; the burn hold id, lease and cooldown stay with their owner', () => {
  const run = (matchNonce) => {
    const h = darkness({ matchNonce }, ['p1', 'p2']);
    toDarknessBurn(h);
    const hold = send(h, 'p1', T, 'beginBurn');
    const mine = JSON.stringify(h.getSnapshot('p1').you.hold);
    assert.ok(mine.includes(hold.channelId) && mine.includes('leaseExpiresAt'), 'the owner sees the hold');
    const shared = JSON.stringify([h.getSnapshot('p2'), h.getSnapshot(null), h.getLog(), h.getRecentLog(12)]);
    assert.ok(!shared.includes(hold.channelId), 'channel id leaked');
    assert.doesNotMatch(shared, /leaseExpiresAt|matchNonce|privateLog|director|wire-private-/);
    send(h, 'p1', T, 'cancel', { channelId: hold.channelId });
    assert.equal(h.getSnapshot('p1').you.burnReadyInMs, 3000);
    assert.equal(h.getSnapshot('p2').you.burnReadyInMs, 0);
    h.advanceTo(T + 8000);
    return JSON.stringify(projection(h, ['p2']));
  };
  assert.equal(run(11), run(804760351));
});

test('darkness | disconnect and all-stop gates precede replay, only host resume thaws play', () => {
  const h = darkness();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const move = packet(h, 'move', { toNodeId: 'hall-fork' });
  const first = accepted(h.dispatch('p2', move, T + 299.9));
  assert.equal(h.getNow(), 299);
  accepted(h.setConnected('p2', false, T + 300));
  denied(h.dispatch('p2', move, T + 300), 'NOT_CONNECTED');
  accepted(h.setConnected('p2', true, T + 300));
  assert.deepEqual(h.dispatch('p2', move, T + 300), { ...first, replayed: true });
  accepted(h.setConnected('p1', false, T + 300));
  assert.equal(h.isHostPaused(), true);
  denied(h.dispatch('p2', move, T + 5000), 'HOST_PAUSED');

  const stop = packet(h, 'allStop');
  accepted(h.dispatch('p3', stop, T + 5000));
  assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
  accepted(h.setConnected('p1', true, T + 7000));
  assert.equal(h.getPhase(), 'STOPPED');
  denied(h.dispatch('p3', packet(h, 'resume'), T + 8000), 'NOT_HOST');
  send(h, 'p1', T + 9000, 'resume');
  assert.equal(h.getPhase(), 'R1');
  denied(h.dispatch('p2', move, T + 9000), 'STALE_GENERATION');
});

test('darkness | expiry over stopped PREP rebuilds a fresh connected-only lobby with a new private nonce', () => {
  const h = darkness();
  send(h, 'p1', T, 'begin');
  const nonce = h.checkpoint().opts.matchNonce;
  send(h, 'p4', T, 'allStop');
  for (const pid of ['p1', 'p3']) accepted(h.setConnected(pid, false, T));
  assert.equal(accepted(h.expireSeats(['p4', 'p1'], T + 30000)).lobbyReset, true);
  assert.equal(h.getPhase(), 'LOBBY');
  assert.equal(h.getHost(), 'p2');
  assert.notEqual(h.checkpoint().opts.matchNonce, nonce);
  send(h, 'p2', T + 30000, 'begin');
  assert.equal(h.getPhase(), 'PREP');
});

test('darkness | a restored checkpoint mid-burn keeps the burn and continues with the same public views', () => {
  const h = darkness({}, ['p1', 'p2']);
  toDarknessBurn(h);
  send(h, 'p1', T, 'beginBurn');
  h.advanceTo(T + 600);
  const copy = DK.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy, ['p1', 'p2']), projection(h, ['p1', 'p2']));
  h.advanceTo(T + 600 + 800);
  copy.advanceTo(5_000_000 + 800);
  assert.deepEqual(projection(copy, ['p1', 'p2']), projection(h, ['p1', 'p2']));
});

// ---------------------------------------------------------------------------------------------------------------
// H8-02 Pharaoh. The same public API the host uses.
const PH = require('./pharaoh-haunt.js');

function pharaoh(extra = {}, ids = seats) {
  const h = PH.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('pharaoh | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(PH.createHaunt, PH.createPharaohHaunt);
  assert.equal(PH.SCENARIO_ID, 'H8-02.pharaoh-burn');
  assert.equal(PH.MIN_PLAYERS, 3);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof pharaoh()[name], 'function', name);
  }
});

test('pharaoh | two seats are told it is impossible and cannot begin; the nonce changes no public byte before the tells', () => {
  const duo = pharaoh({}, ['p1', 'p2']);
  assert.match(duo.getSnapshot('p1').haunt.soloNotice, /solo: impossible/);
  denied(duo.dispatch('p1', packet(duo, 'begin'), T), 'NOT_ENOUGH_PLAYERS');
  const run = (matchNonce) => {
    const h = pharaoh({ matchNonce });
    send(h, 'p1', T, 'begin');
    send(h, 'p1', T, 'start');
    h.advanceTo(T + 6000);
    return JSON.stringify(projection(h));
  };
  assert.equal(run(11), run(804760351));
});

test('pharaoh | a restored checkpoint continues with the same public views', () => {
  const h = pharaoh();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  h.advanceTo(T + 2100);
  const copy = PH.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy), projection(h));
  h.advanceTo(T + 2100 + 4000);
  copy.advanceTo(5_000_000 + 4000);
  assert.deepEqual(projection(copy), projection(h));
});

// ---------------------------------------------------------------------------------------------------------------
// H10-03 Mech. The same public API the host uses.
const MC = require('./mech-haunt.js');

function mech(extra = {}, ids = seats) {
  const h = MC.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('mech | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(MC.createHaunt, MC.createMechHaunt);
  assert.equal(MC.SCENARIO_ID, 'finale:H10-03');
  assert.equal(MC.MIN_PLAYERS, 4);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof mech()[name], 'function', name);
  }
});

test('mech | three seats cannot begin; the traitor appears in no unauthorized view and survives restore', () => {
  const few = mech({}, ['p1', 'p2', 'p3']);
  assert.match(few.getSnapshot('p1').haunt.soloNotice, /needs 4\+/);
  denied(few.dispatch('p1', packet(few, 'begin'), T), 'NOT_ENOUGH_PLAYERS');
  const h = mech();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const traitorId = h.getDirectorSnapshot().director.traitorId;
  const holders = seats.filter((id) => h.getSnapshot(id).you.traitor);
  assert.deepEqual(holders, [traitorId]);
  const open = JSON.stringify([h.getSnapshot(null), h.getLog(), h.getRecentLog(12)]);
  assert.doesNotMatch(open, /traitorId|sabotageLeft|matchNonce|privateLog|director/);
  const copy = MC.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy), projection(h));
  assert.equal(copy.getDirectorSnapshot().director.traitorId, traitorId);
});

// ---------------------------------------------------------------------------------------------------------------
// H4-02 Hanged. The same public API the host uses.
const HG = require('./hanged-haunt.js');

function hanged(ids) {
  const h = HG.createHaunt({ ...options });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('hanged | factory aliases, one-seat minimum and the solo notice are the wired contract', () => {
  assert.equal(HG.createHaunt, HG.createHangedHaunt);
  assert.equal(HG.SCENARIO_ID, 'H4-02.noose-cut');
  assert.equal(HG.MIN_PLAYERS, 1);
  const h = hanged(['p1']);
  assert.equal(h.getSnapshot('p1').haunt.soloNotice, 'solo: hard');
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof h[name], 'function', name);
  }
});

test('hanged | stillness is a boolean sample and a checkpoint restores the same views', () => {
  const h = hanged(seats);
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  send(h, 'p1', T, 'reportMotion', { isStill: false });
  denied(h.dispatch('p1', packet(h, 'reportMotion', { isStill: 'no' }), T), 'INVALID_COMMAND');
  const copy = HG.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy), projection(h));
});

// ---------------------------------------------------------------------------------------------------------------
// H7-02 Kraken. The same public API the host uses.
const KR = require('./kraken-haunt.js');

function kraken(extra = {}, ids = ['p1', 'p2', 'p3', 'p4']) {
  const h = KR.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('kraken | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(KR.createHaunt, KR.createKrakenHaunt);
  assert.equal(KR.SCENARIO_ID, 'H7-02.kraken-head');
  assert.equal(KR.MIN_PLAYERS, 3);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof kraken()[name], 'function', name);
  }
});

test('kraken | a duo cannot begin; the traitor is in no public view and survives restore', () => {
  const duo = kraken({}, ['p1', 'p2']);
  assert.match(duo.getSnapshot('p1').haunt.soloNotice, /impossible solo/);
  denied(duo.dispatch('p1', packet(duo, 'begin'), T), 'NOT_ENOUGH_PLAYERS');
  const h = kraken();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const { traitorId } = h.getDirectorSnapshot().director;
  assert.deepEqual(['p1', 'p2', 'p3', 'p4'].filter((id) => h.getSnapshot(id).you.role === 'traitor'), [traitorId]);
  const open = JSON.stringify([h.getSnapshot(null), h.getLog(), h.getRecentLog(12)]);
  assert.doesNotMatch(open, /traitorId|matchNonce|privateLog|director|"traitor"/);
  const copy = KR.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy, ['p1', 'p2', 'p3', 'p4']), projection(h, ['p1', 'p2', 'p3', 'p4']));
  assert.equal(copy.getDirectorSnapshot().director.traitorId, traitorId);
});

// ---------------------------------------------------------------------------------------------------------------
// H2-02 Shoggoth. The same public API the host uses.
const SG = require('./shoggoth-haunt.js');

function shoggoth(ids = seats, extra = {}) {
  const h = SG.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('shoggoth | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(SG.createHaunt, SG.createShoggothHaunt);
  assert.equal(SG.SCENARIO_ID, 'H2-02.shoggoth-banish');
  assert.equal(SG.MIN_PLAYERS, 2);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof shoggoth()[name], 'function', name);
  }
});

test('shoggoth | one seat is refused and told why; stillness is a boolean sample and a checkpoint restores the same views', () => {
  const lone = shoggoth(['p1']);
  assert.equal(lone.getSnapshot('p1').haunt.soloNotice, 'impossible solo');
  denied(lone.dispatch('p1', packet(lone, 'begin'), T), 'IMPOSSIBLE_SOLO');
  const h = shoggoth();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  send(h, 'p1', T, 'reportMotion', { isStill: false });
  denied(h.dispatch('p1', packet(h, 'reportMotion', { isStill: 'no' }), T), 'INVALID_COMMAND');
  const copy = SG.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy), projection(h));
});

// ---------------------------------------------------------------------------------------------------------------
// H6-02 Camazotz. The same public API the host uses.
const CZ = require('./camazotz-haunt.js');

function camazotz(ids = seats, extra = {}) {
  const h = CZ.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('camazotz | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(CZ.createHaunt, CZ.createCamazotzHaunt);
  assert.equal(CZ.SCENARIO_ID, 'H6-02.light-ritual');
  assert.equal(CZ.MIN_PLAYERS, 1);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof camazotz()[name], 'function', name);
  }
});

test('camazotz | the two values the host lets through are quiet and loud; a sample reaches no log', () => {
  assert.ok(CZ.LOUD_LEVEL > 0 && CZ.LOUD_LEVEL <= 1, 'level 0 is quiet and level 1 is loud');
  const h = camazotz();
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const before = JSON.stringify(h.getLog());
  assert.equal(send(h, 'p1', T, 'reportSound', { level: 0, sampledAtMs: 987654321 }).loud, false);
  assert.equal(send(h, 'p2', T, 'reportSound', { level: 1, sampledAtMs: 987654321 }).loud, true);
  assert.equal(JSON.stringify(h.getLog()), before);
  assert.doesNotMatch(JSON.stringify([h.getSnapshot(null), h.getSnapshot('p1'), h.getRecentLog(12)]), /987654321|sampledAtMs|"level"/);
  const copy = CZ.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy), projection(h));
});

// ---------------------------------------------------------------------------------------------------------------
// H3-03 Moult. The same public API the host uses.
const MT = require('./moult-haunt.js');

function moult(ids = seats, extra = {}) {
  const h = MT.createHaunt({ ...options, ...extra });
  for (const id of ids) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
  return h;
}

test('moult | the factory aliases and the minimum are the wired contract', () => {
  assert.equal(MT.createHaunt, MT.createMoultHaunt);
  assert.equal(MT.SCENARIO_ID, 'H3-03.the-moult');
  assert.equal(MT.SOLO_SCENARIO_ID, MT.SCENARIO_ID + '.solo-no-traitor');
  assert.equal(MT.MIN_PLAYERS, 1);
  for (const name of ['dispatch', 'getSnapshot', 'getRecentLog', 'getLog', 'checkpoint', 'restore', 'setConnected', 'expireSeats',
    'setTrackingState', 'advanceTo', 'getNow', 'getHost', 'getStopGeneration', 'getPhase', 'isHostPaused', 'getGraph']) {
    assert.equal(typeof moult()[name], 'function', name);
  }
});

test('moult | the Taken is in one private view, in no public one, and survives restore', () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const h = moult(ids);
  send(h, 'p1', T, 'begin');
  send(h, 'p1', T, 'start');
  const { takenId } = h.getDirectorSnapshot().director;
  assert.deepEqual(ids.filter((id) => h.getSnapshot(id).you.taken), [takenId]);
  assert.doesNotMatch(JSON.stringify([h.getSnapshot(null), h.getLog(), h.getRecentLog(12)]), /takenId|"taken"|matchNonce|privateLog|director|clues/);
  const copy = MT.createHaunt(options);
  copy.restore(JSON.parse(JSON.stringify(h.checkpoint())), 5_000_000);
  assert.deepEqual(projection(copy, ids), projection(h, ids));
  assert.equal(copy.getDirectorSnapshot().director.takenId, takenId);
});
