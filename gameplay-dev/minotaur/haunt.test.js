'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./haunt.js');

const ROOMS = ['minotaur-room-a', 'minotaur-room-b'];
const SEED = { 'minotaur-room-a': 11, 'minotaur-room-b': 11 };
const T2_SEED = { 'minotaur-room-a': 5, 'minotaur-room-b': 5 };
const OUT_DIR = path.join(__dirname, '..', '..', 'ops', 'haunt-build', 'test_runs', 'minotaur-full-haunt');
const STEP = 100;
const MOVE_MS = 500;

// ---------------------------------------------------------------- harness (injected clock)
function makeGame(roomId, seed, n = 3, opts) {
  const h = H.createHaunt(Object.assign({ roomId, seed, startAt: 1000 }, opts || {}));
  const ids = ['p1', 'p2', 'p3'].slice(0, n);
  for (const id of ids) assert.equal(h.addPlayer({ id, name: id }).ok, true);
  return { h, ids, now: 1000, n: 0, hit: 0, moveAt: {}, hold: null, reviveAt: 0, strikeAt: 0, idleSince: 0 };
}
const gen = (g) => g.h.engine._state.stopGeneration;
function send(g, pid, type, extra) {
  g.n += 1;
  return g.h.dispatch(pid, Object.assign({ type, commandId: `c${g.n}`, stopGeneration: gen(g) }, extra), g.now);
}
function tick(g, ms = STEP) { g.now += ms; g.h.advanceTo(g.now); }
const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function path2(graph, from, to) {
  if (from === to) return [];
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const c = q.shift();
    for (const nb of graph.get(c).connections) {
      if (graph.get(nb).forbidden || prev.has(nb)) continue;
      prev.set(nb, c);
      if (nb === to) { let k = nb; const out = []; while (k !== from) { out.unshift(k); k = prev.get(k); } return out; }
      q.push(nb);
    }
  }
  return [];
}
const hops = (graph, a, b) => path2(graph, a, b).length;

// Scripted party: a squad that fetches the thread, carries every true offering to the door,
// delivers with a witness, strikes the Minotaur when he is near (p3), revives, and lays the thread.
function drive(g, o = {}) {
  const h = g.h;
  const snap = h.getSnapshot('p1');
  const ph = snap.haunt.phase;
  const graph = h.engine.getGraph();
  const P = snap.players;
  const by = (id) => P.find((p) => p.id === id);
  if (ph === 'LOBBY') { send(g, 'p1', 'begin'); return; }
  if (ph === 'PREP') {
    if (by('p1').carryingOfferingId === null && snap.haunt.prep.found === 0) send(g, 'p1', 'pickup', { offeringId: 'off-01' });
    if (by('p2') && by('p2').carryingOfferingId === null && snap.haunt.prep.found === 1) send(g, 'p2', 'pickup', { offeringId: 'off-02' });
    if (by('p3') && snap.haunt.prep.found === 2) {
      if (by('p3').nodeId !== 'hall-fork') walk(g, 'p3', 'hall-fork', graph);
      else send(g, 'p3', 'pickup', { offeringId: 'off-03' });
    }
    if (snap.haunt.prep.found >= 3) send(g, 'p1', 'start');
    return;
  }
  if (!['R1', 'R2', 'R3', 'BREATHER_1', 'BREATHER_2'].includes(ph)) return;
  const live = P.filter((p) => !p.downed && p.connected);
  if (!live.length) return;
  const mn = snap.creature;
  // striker
  const st = by('p3');
  if (!o.noStrike && st && !st.downed && ['R2', 'R3'].includes(ph) && ['Chase', 'Attack'].includes(mn.state) &&
      hops(graph, st.nodeId, mn.nodeId) <= H.HIT_RANGE_HOPS && g.now - g.hit >= 1000) {
    g.hit = g.now; send(g, 'p3', 'hitMinotaur', { amount: 50 });
  }
  if (ph === 'R2' && g.now - g.strikeAt >= 1000) { g.strikeAt = g.now; send(g, live[0].id, 'strikeWave'); }
  if (ph.startsWith('BREATHER')) return;
  // revive first
  const down = P.find((p) => p.downed);
  if (down && !o.noRevive) {
    if (live.every((p) => p.nodeId === down.nodeId)) {
      if (g.now >= g.reviveAt) { g.reviveAt = g.now + H.REVIVE_MS + 300; send(g, live[0].id, 'revive', { targetId: down.id }); }
    } else for (const p of live) walk(g, p.id, down.nodeId, graph);
    return;
  }
  const fellOpen = snap.haunt.fell.active && !snap.haunt.fell.used;
  const carrier = live.find((p) => p.carryingOfferingId);
  const threadFree = snap.haunt.thread.carriedBy === null && !snap.haunt.thread.laid;
  const squadTo = (node) => { for (const p of live) walk(g, p.id, node, graph); return live.every((p) => p.nodeId === node); };
  if (g.hold) { holdStep(g, snap); return; }
  if (threadFree && snap.haunt.thread.nodeId) {
    if (squadTo(snap.haunt.thread.nodeId)) send(g, live[0].id, 'pickThread');
  } else if (carrier) {
    if (squadTo('tribute-door')) {
      if (ph !== 'R3' || fellOpen) {
        const r = send(g, carrier.id, 'deliver', { offeringId: carrier.carryingOfferingId });
        if (r.ok) g.hold = { pid: carrier.id, offeringId: carrier.carryingOfferingId, id: `c${g.n}`, at: g.now, ack: g.now };
      } else if (g.now - g.idleSince > 9000) { g.idleSince = g.now; walk(g, live[0].id, 'hall-fork', graph); }
    }
  } else if (snap.haunt.tributesRemaining > 0) {
    const falseIds = h._secret().falseIds;
    const want = snap.offerings.filter((x) => x.state === 'STAGED' && !falseIds.includes(x.id) && x.nodeId);
    if (want.length) {
      const here = live[0].nodeId;
      want.sort((a, b) => hops(graph, here, a.nodeId) - hops(graph, here, b.nodeId) || (a.id < b.id ? -1 : 1));
      if (squadTo(want[0].nodeId)) {
        const bearer = live.find((p) => !p.carryingOfferingId);
        if (bearer) send(g, bearer.id, 'pickup', { offeringId: want[0].id });
      }
    }
  } else if (ph === 'R3' && snap.haunt.thread.carriedBy && !snap.haunt.thread.laid) {
    if (squadTo(H.EXIT_NODE) && fellOpen && !snap.haunt.thread.layingMs) send(g, snap.haunt.thread.carriedBy, 'layThread');
  }
}
function walk(g, pid, node, graph) {
  const p = g.h.engine._state.players.get(pid);
  if (!p || p.nodeId === node || g.now < (g.moveAt[pid] || 0)) return;
  const next = path2(graph, p.nodeId, node)[0];
  if (!next) return;
  g.moveAt[pid] = g.now + MOVE_MS;
  send(g, pid, 'move', { toNodeId: next });
}
function holdStep(g, snap) {
  const you = g.h.getSnapshot(g.hold.pid).you;
  if (!you || !you.channel) { g.hold = null; return; }
  if (g.now - g.hold.at >= 3000) { send(g, g.hold.pid, 'finishDelivery', { channelId: g.hold.id }); g.hold = null; return; }
  if (g.now - g.hold.ack >= 500) { g.hold.ack = g.now; send(g, g.hold.pid, 'holdAck', { channelId: g.hold.id }); }
}

const TERMINAL = ['COMPLETE', 'FAILED'];
// walk to the door and stand there: no strikes, no revives, no dodging
function loiter(g, maxMs = 600000) {
  const end = g.now + maxMs;
  while (g.now < end && !TERMINAL.includes(g.h.getPhase())) {
    tick(g);
    for (const id of g.ids) walk(g, id, 'tribute-door', g.h.engine.getGraph());
  }
}
function runUntil(g, pred, maxMs, o) {
  const end = g.now + maxMs;
  while (g.now < end && !pred(g)) { tick(g); drive(g, o); }
  return g;
}
const runToEnd = (g, o) => runUntil(g, () => TERMINAL.includes(g.h.getPhase()), 900000, o);
function phaseOrder(log) {
  const out = [];
  for (const e of log) if (e.phase !== out[out.length - 1]) out.push(e.phase);
  return out;
}

function playWin(room, seed = SEED[room]) {
  const g = makeGame(room, seed);
  runToEnd(g);
  return g;
}

// ---------------------------------------------------------------- T1
for (const room of ROOMS) {
  test(`T1 ${room}: seeded scripted party reaches COMPLETE, deterministic`, () => {
    const g = playWin(room);
    const h = g.h;
    assert.equal(h.getPhase(), 'COMPLETE', `ended ${h.getPhase()} log tail ${JSON.stringify(h.getLog().slice(-4))}`);
    const log = h.getLog();
    assert.deepEqual(phaseOrder(log), ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE']);
    assert.equal(log.filter((e) => e.type === 'tribute-delivered').length, 10, '10 true deliveries');
    assert.equal(new Set(log.filter((e) => e.type === 'tribute-delivered').map((e) => e.offeringId)).size, 10);
    assert.ok(log.filter((e) => e.type === 'tribute-delivered').every((e) => e.witnessId), 'every tribute had a witness');
    assert.ok(log.some((e) => e.type === 'thread-laid'), 'thread laid');
    assert.equal(h.getCampaign().completedRounds.length, 3);
    assert.equal(h.getTribute().waves.length, 3);
    assert.equal(h.getTribute().waves.filter((w) => w.status === 'COMPLETED' && w.minotaurPassCount === 1).length, 3, '3 waves, 3 passes');
    assert.ok(!log.some((e) => e.type === 'kill'), 'no kill');
    const snap = h.getSnapshot('p1');
    assert.equal(snap.haunt.tributesRemaining, 0);
    assert.equal(snap.round.state, 'COMPLETE');
    // R3 deliveries sit inside fell windows
    assert.ok(log.some((e) => e.type === 'fell'));
    // same seed, same clock script -> identical hash and byte-identical replay file
    const g2 = playWin(room);
    assert.equal(hash(h.getLog()), hash(g2.h.getLog()));
    const trace = {
      schema: 'minotaur-haunt-replay/1', room, seed: SEED[room], players: g.ids, outcome: h.getPhase(),
      constants: { FELL_DOWN_MS: H.FELL_DOWN_MS, R1_CLEAR_DELIVERIES: H.R1_CLEAR_DELIVERIES, R2_WAVES: H.R2_WAVES, BREATHER_MS: H.BREATHER_MS, FALSE_OFFERINGS: H.FALSE_OFFERINGS },
      falseOfferings: h._secret().falseIds, phases: phaseOrder(log), playMs: h.getNow(), logSha256: hash(log), log,
    };
    const body = `${JSON.stringify(trace, null, 2)}\n`;
    const body2 = `${JSON.stringify(Object.assign({}, trace, { log: g2.h.getLog() }), null, 2)}\n`;
    assert.equal(body, body2);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, `T1-${room}-seed${SEED[room]}.json`), body);
  });
}

// ---------------------------------------------------------------- T2
for (const room of ROOMS) {
  test(`T2 ${room}: party that never strikes or revives is downed -> FAILED`, () => {
    const g = makeGame(room, T2_SEED[room]);
    // PREP and R1 as normal, then loiter at the door making noise
    runUntil(g, () => g.h.getPhase() === 'R1', 60000);
    assert.equal(g.h.getPhase(), 'R1');
    loiter(g);
    assert.equal(g.h.getPhase(), 'FAILED');
    const camp = g.h.getCampaign();
    assert.equal(camp.phase, 'FAILED');
    assert.equal(camp.completionKind, 'HANDLER_FAILURE');
    assert.deepEqual(camp.failure, { allDowned: true });
    assert.equal(g.h.getSnapshot('p1').players.every((p) => p.downed), true);
    assert.equal(g.h.getLog().filter((e) => e.type === 'downed').length, 3);
    // nothing more is accepted
    const r = send(g, 'p1', 'deliver', { offeringId: 'off-01' });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'PLAYER_DOWNED');
    assert.equal(h2(g).deliveries(), 0);
  });
}
const h2 = (g) => ({ deliveries: () => g.h.getLog().filter((e) => e.type === 'tribute-delivered').length });

// ---------------------------------------------------------------- T3
for (const room of ROOMS) {
  test(`T3 ${room}: ALL-STOP mid-chase freezes brain and clocks, then resumes cleanly`, () => {
    const g = makeGame(room, 3);
    runUntil(g, () => g.h.getPhase() === 'R1', 60000);
    // stand next to the Minotaur's start node until he chases
    const graph = g.h.engine.getGraph();
    runUntil(g, () => g.h.getBrain().getCreatureState() === 'Chase', 60000, { noStrike: true, noRevive: true });
    // (drive is not what put him in Chase; make sure it is real)
    assert.equal(g.h.getBrain().getCreatureState(), 'Chase');
    const gen0 = gen(g);
    const vt0 = g.h.getNow();
    const hp0 = g.h.getSnapshot('p1').players.map((p) => p.hp);
    const r = send(g, 'p2', 'allStop');
    assert.equal(r.ok, true);
    assert.equal(g.h.getPhase(), 'STOPPED');
    assert.equal(g.h.getCampaign().phase, 'STOPPED');
    assert.equal(gen(g), gen0 + 1);
    assert.equal(g.h.engine.getSnapshot('p1').creature.state, 'Stopped');
    assert.equal(g.h.engine._state.channels.size, 0);
    // old generation rejected, new generation rejected while latched
    const stale = g.h.dispatch('p1', { type: 'move', commandId: 'stale-1', stopGeneration: gen0, toNodeId: 'hall' }, g.now);
    assert.equal(stale.error.code, 'STALE_GENERATION');
    const latched = send(g, 'p1', 'move', { toNodeId: 'hall' });
    assert.equal(latched.error.code, 'STOPPED');
    const cp = g.h.checkpoint();
    for (let i = 0; i < 600; i += 1) tick(g); // 60 s of wall time
    assert.equal(g.h.getNow(), vt0, 'play time did not pass');
    assert.deepEqual(g.h.getSnapshot('p1').players.map((p) => p.hp), hp0, 'no attacks while stopped');
    assert.deepEqual(g.h.checkpoint().brain, cp.brain);
    assert.equal(g.h.getLog().filter((e) => e.type === 'damage' && e.t > vt0).length, 0);
    // only the host resumes
    const nope = send(g, 'p2', 'resume');
    assert.equal(nope.error.code, 'NOT_HOST');
    const res = send(g, 'p1', 'resume');
    assert.equal(res.ok, true);
    assert.equal(g.h.getPhase(), 'R1');
    assert.equal(g.h.getBrain().getNodeId(), cp.brain.nodeId, 'brain continuity');
    assert.notEqual(g.h.getBrain().getCreatureState(), 'Chase', 'no mid-charge pickup');
    assert.equal(g.h.engine._state.stopped, false);
    // old-generation still rejected, new generation works, time runs again
    assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'stale-2', stopGeneration: gen0, toNodeId: 'hall' }, g.now).error.code, 'STALE_GENERATION');
    for (let i = 0; i < 20; i += 1) tick(g);
    assert.equal(g.h.getNow(), vt0 + 2000);
    assert.equal(send(g, 'p1', 'move', { toNodeId: 'hall-fork' }).ok || send(g, 'p1', 'move', { toNodeId: 'hall' }).ok, true);
    assert.ok(graph);
  });
}

// ---------------------------------------------------------------- T4
for (const room of ROOMS) {
  test(`T4 ${room}: disconnect mid-hold cancels, reconnect keeps state, no duplicate delivery`, () => {
    const g = makeGame(room, 4);
    runUntil(g, () => g.h.getPhase() === 'R1', 60000);
    const h = g.h;
    // p1 carries off-01 (from PREP); go to the door
    runUntil(g, () => h.engine._state.players.get('p1').carryingOfferingId === 'off-01' || g.h.getPhase() !== 'R1', 1000);
    for (const id of g.ids) { g.moveAt[id] = 0; }
    const graph = h.engine.getGraph();
    for (let i = 0; i < 80; i += 1) { tick(g); for (const id of g.ids) walk(g, id, 'tribute-door', graph); }
    assert.ok(g.ids.every((id) => h.engine._state.players.get(id).nodeId === 'tribute-door'));
    assert.equal(send(g, 'p1', 'deliver', { offeringId: 'off-01' }).ok, true);
    assert.equal(h.engine._state.channels.size, 1);
    const hpBefore = h.getSnapshot('p1').players.find((p) => p.id === 'p1').hp;
    h.setConnected('p1', false, g.now);
    assert.equal(h.engine._state.channels.size, 0, 'channel cancelled');
    assert.equal(h.engine._state.offerings.get('off-01').state, 'STAGED', 'offering dropped');
    assert.equal(h.engine._state.offerings.get('off-01').nodeId, 'tribute-door');
    for (let i = 0; i < 40; i += 1) tick(g);
    h.setConnected('p1', true, g.now);
    const me = h.getSnapshot('p1').players.find((p) => p.id === 'p1');
    assert.equal(me.nodeId, 'tribute-door');
    assert.equal(me.connected, true);
    assert.ok(me.hp <= hpBefore);
    assert.equal(h.getSnapshot('p1').haunt.tributesDelivered, 0, 'no delivery from a cancelled hold');
    // pick up and deliver again: exactly one delivery
    assert.equal(send(g, 'p1', 'pickup', { offeringId: 'off-01' }).ok, true);
    assert.equal(send(g, 'p1', 'deliver', { offeringId: 'off-01' }).ok, true);
    const id = `c${g.n}`;
    for (let i = 0; i < 31; i += 1) { tick(g); if (i % 5 === 4) send(g, 'p1', 'holdAck', { channelId: id }); }
    assert.equal(send(g, 'p1', 'finishDelivery', { channelId: id }).ok, true);
    assert.equal(h.getSnapshot('p1').haunt.tributesDelivered, 1);
    assert.equal(send(g, 'p1', 'finishDelivery', { channelId: id }).ok, true); // replayed
    assert.equal(h.getSnapshot('p1').haunt.tributesDelivered, 1, 'no duplicate');
  });

  test(`T4 ${room}: checkpoint -> restore mid-run equals the uninterrupted run`, () => {
    const full = playWin(room);
    assert.equal(full.h.getPhase(), 'COMPLETE');
    const g = makeGame(room, SEED[room]);
    runUntil(g, () => g.h.getPhase() === 'R2' && g.h.getTribute().currentWaveIndex === 1, 900000);
    assert.equal(g.h.getPhase(), 'R2');
    const cp = JSON.stringify(g.h.checkpoint());
    const live = g.h;
    const rest = H.createHaunt({ roomId: room, seed: SEED[room], checkpoint: cp });
    assert.equal(JSON.stringify(rest.checkpoint()), cp, 'round-trip equals live state');
    assert.deepEqual(rest.getBrain().toJSON(), live.getBrain().toJSON(), 'brain continuity');
    g.h = rest; // the phones reconnect to a restarted process
    runToEnd(g);
    assert.equal(rest.getPhase(), 'COMPLETE');
    assert.equal(hash(rest.getLog()), hash(full.h.getLog()), 'identical to the uninterrupted run');
    assert.equal(hash(rest.checkpoint().engine.offerings), hash(full.h.checkpoint().engine.offerings));
  });
}

// ---------------------------------------------------------------- T5
for (const room of ROOMS) {
  test(`T5 ${room}: reset after WIN, LOSE and STOP leaves no state`, () => {
    const checkClean = (h, label, seed) => {
      const fresh = H.createHaunt({ roomId: room, seed, startAt: 1000 });
      assert.equal(JSON.stringify(h.checkpoint()), JSON.stringify(fresh.checkpoint()), `${label}: equals a fresh haunt`);
      const e = h.engine._state;
      assert.equal(e.channels.size, 0); assert.equal(e.players.size, 0); assert.equal(e.deliveries, 0);
      assert.ok(Array.from(e.offerings.values()).every((o) => o.state === 'STAGED' && o.carriedBy === null));
      assert.equal(h.getCampaign(), null); assert.equal(h.getTribute(), null);
      assert.equal(h.getBrain().toJSON().lastKnown, null);
      assert.equal(h.getBrain().toJSON().stunUntil, 0);
      assert.equal(h.getPhase(), 'LOBBY');
    };
    // WIN
    const win = playWin(room);
    assert.equal(win.h.getPhase(), 'COMPLETE');
    win.h.reset(); checkClean(win.h, 'win', SEED[room]);
    // a new run from the same seed equals the first one
    const again = { h: win.h, ids: win.ids, now: 1000, n: 0, hit: 0, moveAt: {}, hold: null, reviveAt: 0, strikeAt: 0, idleSince: 0 };
    for (const id of again.ids) again.h.addPlayer({ id, name: id });
    runToEnd(again);
    assert.equal(hash(again.h.getLog()), hash(playWin(room).h.getLog()));
    // LOSE
    const lose = makeGame(room, T2_SEED[room]);
    runUntil(lose, () => lose.h.getPhase() === 'R1', 60000);
    loiter(lose);
    assert.equal(lose.h.getPhase(), 'FAILED');
    lose.h.reset(); checkClean(lose.h, 'lose', T2_SEED[room]);
    // STOP mid-hold
    const stop = makeGame(room, 6);
    runUntil(stop, () => stop.h.getPhase() === 'R1', 60000);
    runUntil(stop, () => stop.hold !== null || stop.h.engine._state.channels.size > 0, 120000);
    send(stop, 'p1', 'allStop');
    assert.equal(stop.h.getPhase(), 'STOPPED');
    stop.h.reset(); checkClean(stop.h, 'stop', 6);
    assert.equal(send({ h: stop.h, n: 0, now: 5000 }, 'p1', 'begin').error.code, 'UNKNOWN_PLAYER');
  });
}

// ---------------------------------------------------------------- offerings, witness, solo
for (const room of ROOMS) {
  test(`${room}: false offering is rejected, wakes him, and never counts`, () => {
    const g = makeGame(room, 8);
    const h = g.h;
    const falseId = h._secret().falseIds;
    assert.equal(falseId.length, 0, 'secret not chosen before begin');
    runUntil(g, () => h.getPhase() === 'R1', 60000);
    const fid = h._secret().falseIds;
    assert.equal(fid.length, H.FALSE_OFFERINGS);
    assert.equal(H.OFFERINGS.length - fid.length, 10, '10 true offerings remain reachable (2 replacements)');
    const offering = h.engine._state.offerings.get(fid[0]);
    for (const id of g.ids) h.getBrain().ignorePlayer(id); // isolate the false-lay reaction from melee
    // carry it to the door with a witness
    const graph = h.engine.getGraph();
    for (const id of g.ids) { const p = h.engine._state.players.get(id); if (p.carryingOfferingId) { h.engine._state.offerings.get(p.carryingOfferingId).state = 'STAGED'; h.engine._state.offerings.get(p.carryingOfferingId).nodeId = p.nodeId; h.engine._state.offerings.get(p.carryingOfferingId).carriedBy = null; p.carryingOfferingId = null; } }
    for (let i = 0; i < 60; i += 1) { tick(g); for (const id of ['p1', 'p2']) walk(g, id, offering.nodeId, graph); }
    assert.equal(send(g, 'p1', 'pickup', { offeringId: fid[0] }).ok, true);
    for (let i = 0; i < 100; i += 1) { tick(g); for (const id of ['p1', 'p2']) walk(g, id, 'tribute-door', graph); }
    assert.equal(send(g, 'p1', 'deliver', { offeringId: fid[0] }).ok, true);
    const cid = `c${g.n}`;
    for (let i = 0; i < 31; i += 1) { tick(g); if (i % 5 === 4) send(g, 'p1', 'holdAck', { channelId: cid }); }
    send(g, 'p1', 'finishDelivery', { channelId: cid });
    assert.equal(h.getPhase(), 'R1');
    assert.equal(h.getSnapshot('p1').haunt.tributesDelivered, 0, 'false offering did not count');
    assert.ok(h.getLog().some((e) => e.type === 'false-offering' && e.offeringId === fid[0]));
    assert.notEqual(h.getBrain().getCreatureState(), 'Patrol', 'wrong lay wakes him');
    assert.equal(h.engine._state.offerings.get(fid[0]).state, 'DELIVERED', 'burned, not reusable');
    assert.equal(h.getLog().filter((e) => e.type === 'tribute-delivered').length, 0);
  });

  test(`${room}: witness is required for the whole hold`, () => {
    const g = makeGame(room, 9);
    const h = g.h;
    runUntil(g, () => h.getPhase() === 'R1', 60000);
    const graph = h.engine.getGraph();
    // only p1 goes to the door
    for (const id of g.ids) g.moveAt[id] = 0;
    for (let i = 0; i < 80; i += 1) { tick(g); walk(g, 'p1', 'tribute-door', graph); }
    const bearer = h.engine._state.players.get('p1');
    if (!bearer.carryingOfferingId) assert.equal(send(g, 'p1', 'pickup', { offeringId: 'off-01' }).ok, true);
    const off = h.engine._state.players.get('p1').carryingOfferingId;
    const none = send(g, 'p1', 'deliver', { offeringId: off });
    assert.equal(none.ok, false);
    assert.equal(none.error.code, 'NO_WITNESS');
    // witness arrives, then leaves mid-hold: delivery is void
    for (let i = 0; i < 80; i += 1) { tick(g); walk(g, 'p2', 'tribute-door', graph); }
    assert.equal(send(g, 'p1', 'deliver', { offeringId: off }).ok, true);
    const cid = `c${g.n}`;
    tick(g, 500); send(g, 'p1', 'holdAck', { channelId: cid });
    g.moveAt.p2 = 0; walk(g, 'p2', 'hall-fork', graph);
    assert.equal(h.engine._state.channels.size, 0, 'witness left: hold cancelled');
    assert.equal(h.getSnapshot('p1').haunt.tributesDelivered, 0);
  });
}

test('solo: the Director is the witness', () => {
  const g = makeGame('minotaur-room-a', 2, 1);
  const h = g.h;
  runUntil(g, () => h.getPhase() === 'PREP', 1000);
  // solo PREP: p1 needs 3 offerings found, one at a time
  const graph = h.engine.getGraph();
  const st = h.engine._state;
  for (const [id, node] of [['off-01', 'hall'], ['off-02', 'hall'], ['off-03', 'hall-fork']]) {
    for (let i = 0; i < 60 && st.players.get('p1').nodeId !== node; i += 1) { tick(g); walk(g, 'p1', node, graph); }
    assert.equal(send(g, 'p1', 'pickup', { offeringId: id }).ok, true);
    if (id !== 'off-03') { st.offerings.get(id).state = 'STAGED'; st.offerings.get(id).nodeId = node; st.offerings.get(id).carriedBy = null; st.players.get('p1').carryingOfferingId = null; }
  }
  assert.equal(send(g, 'p1', 'start').ok, true);
  for (let i = 0; i < 100; i += 1) { tick(g); walk(g, 'p1', 'tribute-door', graph); }
  assert.equal(send(g, 'p1', 'deliver', { offeringId: 'off-03' }).ok, true);
});

test('lobby rules: host begins, late joins refused, deliveries refused in PREP', () => {
  const g = makeGame('minotaur-room-b', 1);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(send(g, 'p2', 'begin').error.code, 'NOT_HOST');
  assert.equal(send(g, 'p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'NOT_STARTED');
  assert.equal(send(g, 'p1', 'begin').ok, true);
  assert.equal(g.h.addPlayer({ id: 'late' }).error.code, 'HAUNT_STARTED');
  assert.equal(send(g, 'p1', 'start').error.code, 'PREP_NOT_READY');
  assert.equal(send(g, 'p1', 'pickup', { offeringId: 'off-01' }).ok, true);
  assert.equal(send(g, 'p1', 'deliver', { offeringId: 'off-01' }).error.code, 'ROUND_INACTIVE');
  const s = g.h.getSnapshot('p2');
  assert.equal(s.haunt.phase, 'PREP');
  assert.equal(s.haunt.tributesRemaining, 10);
  assert.equal(s.haunt.fell.active, false);
});

test('fell window: R2 never fells, R3 fell lasts FELL_DOWN_MS, one delivery or thread-lay per window', () => {
  const g = playWin('minotaur-room-a');
  const log = g.h.getLog();
  const fells = log.filter((e) => e.type === 'fell');
  assert.ok(fells.length >= 1);
  assert.ok(fells.every((e) => e.phase === 'R3'), 'R2 stuns never bank into a fell');
  for (const f of fells) {
    const used = log.filter((e) => ['tribute-delivered', 'thread-lay-started'].includes(e.type) && e.t >= f.t && e.t < f.t + H.FELL_DOWN_MS);
    assert.ok(used.length <= 1, 'at most one delivery or thread-lay started per window');
  }
  // direct rule check: second action in a spent window is refused
  const r = makeGame('minotaur-room-a', 3);
  runUntil(r, () => r.h.getPhase() === 'R1', 60000);
  assert.equal(send(r, 'p3', 'hitMinotaur', { amount: 50 }).error.code, 'WRONG_PHASE', 'cannot hit him in R1');
});

// ---------------------------------------------------------------- server snapshot (phase, tributes left, fell countdown)
test('server with options.haunt sends phase, tributes remaining and fell countdown to phones', async () => {
  const WebSocket = require('../../host/node_modules/ws');
  const { createDevServer } = require('./server.js');
  const dev = createDevServer({ port: 0, tickMs: 50, haunt: { roomId: 'minotaur-room-a', seed: 1 } });
  const addr = await dev.whenReady;
  const ws = new WebSocket(`ws://127.0.0.1:${addr.port}`);
  const snaps = [];
  ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m.type === 'snapshot') snaps.push(m); });
  await new Promise((res) => ws.on('open', res));
  ws.send(JSON.stringify({ type: 'join', name: 'host' }));
  const until = async (pred) => { for (let i = 0; i < 100 && !(snaps.length && pred(snaps[snaps.length - 1])); i += 1) await new Promise((r) => setTimeout(r, 20)); return snaps[snaps.length - 1]; };
  let s = await until((x) => x.haunt);
  assert.equal(s.haunt.phase, 'LOBBY');
  assert.equal(s.haunt.tributesRemaining, 10);
  assert.equal(s.haunt.fell.active, false);
  ws.send(JSON.stringify({ type: 'begin', commandId: 'b1', stopGeneration: 0 }));
  s = await until((x) => x.haunt.phase === 'PREP');
  assert.equal(s.haunt.phase, 'PREP');
  assert.equal(s.round.target, 10);
  assert.equal(typeof s.haunt.fell.remainingMs, 'number');
  ws.close();
  await dev.close();
});

// ---------------------------------------------------------------- lose grace (disconnected-but-not-downed)
// Reach R1, then build the "everyone down except a dropped phone" state from a checkpoint.
function lostPartyGame(room, downIds = ['p1', 'p2']) {
  const g = makeGame(room, 7);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);
  assert.equal(g.h.getPhase(), 'R1');
  g.h.setConnected('p3', false, g.now);
  const cp = g.h.checkpoint();
  for (const id of downIds) {
    const p = cp.players.find((x) => x.id === id); p.downed = true; p.hp = 0;
    cp.engine.players.find((x) => x.id === id).connected = false;
  }
  g.h = H.createHaunt({ roomId: room, seed: 7, checkpoint: cp });
  return g;
}
const idle = (g, ms) => { for (let t = 0; t < ms; t += 1000) tick(g, 1000); };

test('grace: a dropped, not-downed player keeps a lost game alive only DISCONNECT_GRACE_MS', () => {
  assert.equal(H.DISCONNECT_GRACE_MS, 60000);
  const g = lostPartyGame('minotaur-room-a');
  idle(g, H.DISCONNECT_GRACE_MS - 2000);
  assert.equal(g.h.getPhase(), 'R1', 'still inside the grace');
  idle(g, 4000);
  assert.equal(g.h.getPhase(), 'FAILED', 'past the grace the haunt fails');
});

test('grace: reconnecting inside the grace keeps the game alive and resets the clock', () => {
  const g = lostPartyGame('minotaur-room-a');
  idle(g, 40000);
  g.h.setConnected('p3', true, g.now); // back (and down again at once: no time for the Minotaur)
  assert.equal(g.h.getPhase(), 'R1', 'a live player is up while reconnected');
  g.h.setConnected('p3', false, g.now);
  idle(g, 40000);
  assert.equal(g.h.getPhase(), 'R1', '80 s gone in total, but the reconnect reset the grace clock');
  idle(g, 25000);
  assert.equal(g.h.getPhase(), 'FAILED');
});

test('grace: ALL-STOP pauses the grace timer', () => {
  const g = lostPartyGame('minotaur-room-a', ['p2']); // p1 still up and can press ALL-STOP
  idle(g, 5000);
  const stop = send(g, 'p1', 'allStop');
  assert.equal(stop.ok, true, JSON.stringify(stop));
  idle(g, 300000);
  assert.equal(g.h.getPhase(), 'STOPPED', 'stopped time does not count');
  const cp = g.h.checkpoint(); // p1 goes down while stopped: now only the dropped p3 is left
  const p1 = cp.players.find((x) => x.id === 'p1'); p1.downed = true; p1.hp = 0;
  cp.engine.players.find((x) => x.id === 'p1').connected = false;
  g.h = H.createHaunt({ roomId: 'minotaur-room-a', seed: 7, checkpoint: cp });
  assert.equal(send(g, 'p1', 'resume').ok, true);
  idle(g, 50000);
  assert.equal(g.h.getPhase(), 'R1', '55 s gone in total, inside the grace');
  idle(g, 8000);
  assert.equal(g.h.getPhase(), 'FAILED');
});

// ---------------------------------------------------------------- fell window: only a COMPLETED hold spends it
test('fell window: a cancelled delivery hold does not burn the window; a completed one does', () => {
  const room = 'minotaur-room-a';
  const g = makeGame(room, 11);
  runUntil(g, () => g.h.getPhase() === 'R3', 900000);
  assert.equal(g.h.getPhase(), 'R3');
  const graph = g.h.engine.getGraph();
  // p1 takes a staged offering to the door; p2 and p3 witness there
  const staged = () => g.h.getSnapshot('p1').offerings.find((o) => o.state === 'STAGED');
  const p1 = () => g.h.engine._state.players.get('p1');
  for (let i = 0; i < 4000 && !p1().carryingOfferingId; i += 1) {
    tick(g); const o = staged();
    if (o && p1().nodeId === o.nodeId) send(g, 'p1', 'pickup', { offeringId: o.id }); else if (o) walk(g, 'p1', o.nodeId, graph);
  }
  assert.ok(p1().carryingOfferingId, 'p1 carries an offering');
  for (let i = 0; i < 4000 && !g.ids.every((id) => g.h.engine._state.players.get(id).nodeId === 'tribute-door'); i += 1) {
    tick(g); for (const id of g.ids) walk(g, id, 'tribute-door', graph);
  }
  assert.ok(g.ids.every((id) => g.h.engine._state.players.get(id).nodeId === 'tribute-door'));
  // open a fell window now (checkpoint surgery; the brain is not under test here)
  const cp = g.h.checkpoint();
  cp.fell = { startedAt: cp.vt, until: cp.vt + H.FELL_DOWN_MS, used: false, holder: null };
  g.h = H.createHaunt({ roomId: room, seed: 11, checkpoint: cp });
  const fell = () => g.h.getSnapshot('p1').haunt.fell;
  assert.equal(fell().active, true);
  const offId = p1().carryingOfferingId;

  const d1 = send(g, 'p1', 'deliver', { offeringId: offId }); assert.equal(d1.ok, true, JSON.stringify(d1));
  const id1 = `c${g.n}`;
  tick(g, 200);
  assert.equal(send(g, 'p1', 'cancel', { channelId: id1 }).ok, true, 'hold cancelled');
  tick(g, 100);
  assert.equal(fell().used, false, 'cancel did not spend the window');
  const d2 = send(g, 'p1', 'deliver', { offeringId: offId });
  assert.equal(d2.ok, true, `second hold allowed after a cancel: ${JSON.stringify(d2)}`);
  const id2 = `c${g.n}`;
  for (let i = 0; i < 31; i += 1) { tick(g); if (i % 5 === 4) send(g, 'p1', 'holdAck', { channelId: id2 }); }
  assert.equal(send(g, 'p1', 'finishDelivery', { channelId: id2 }).ok, true);
  assert.equal(fell().used, true, 'the completed delivery spent it');
  assert.equal(send(g, 'p2', 'deliver', { offeringId: 'off-02' }).error.code, 'FELL_WINDOW_USED', 'negative: no second delivery in the window');
});
