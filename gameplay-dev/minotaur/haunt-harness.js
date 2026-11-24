'use strict';

// Shared scripted-party harness for haunt.test.js and haunt-p1.test.js (injected clock, no timers).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const H = require('./haunt.js');

const ROOMS = ['minotaur-room-a', 'minotaur-room-b'];
const SEED = { 'minotaur-room-a': 11, 'minotaur-room-b': 11 };
const T2_SEED = { 'minotaur-room-a': 5, 'minotaur-room-b': 5 };
const STEP = 100;
const MOVE_MS = 500;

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
  const allLive = P.filter((p) => !p.downed && p.connected);
  if (!allLive.length) return;
  const live = allLive;
  const mn = snap.creature;
  // striker
  const st = by('p3');
  if (!o.noStrike && st && !st.downed && ['R2', 'R3'].includes(ph) && ['Chase', 'Attack'].includes(mn.state) &&
      hops(graph, st.nodeId, mn.nodeId) <= H.HIT_RANGE_HOPS && g.now - g.hit >= 1000) {
    g.hit = g.now; send(g, 'p3', 'hitMinotaur', { amount: 50 });
  }
  // dodge: answer every charge aimed at a live player once the sidestep window is open (LAST_MOMENT)
  for (const a of snap.haunt.attacks) {
    if (a.hitInMs <= H.ATTACK_CONFIG.CHARGE_TELEGRAPH_MS - H.ATTACK_CONFIG.SIDESTEP_EARLY_MS && live.some((p) => p.id === a.targetId)) send(g, a.targetId, 'sidestep');
  }
  // striker (p3) hunts the current R2 wave: walk to the nearest live creature, strike it
  const hunting = ph === 'R2' && !o.noStrike && st && !st.downed && snap.haunt.creatures.some((c) => c.alive);
  if (hunting) {
    const prey = snap.haunt.creatures.filter((c) => c.alive).sort((a, b) => hops(graph, st.nodeId, a.nodeId) - hops(graph, st.nodeId, b.nodeId) || (a.id < b.id ? -1 : 1))[0];
    if (hops(graph, st.nodeId, prey.nodeId) <= H.ATTACK_CONFIG.STRIKE_RANGE_HOPS) {
      if (g.now - g.strikeAt >= H.ATTACK_CONFIG.STRIKE_COOLDOWN_MS) { g.strikeAt = g.now; send(g, 'p3', 'strike', { targetId: prey.id }); }
    } else walk(g, 'p3', prey.nodeId, graph);
  }
  if (ph.startsWith('BREATHER')) return;
  // revive first
  const down = P.find((p) => p.downed);
  if (down && !o.noRevive) {
    if (live.every((p) => p.nodeId === down.nodeId)) {
      if (g.now >= g.reviveAt) { g.reviveAt = g.now + H.REVIVE_MS + 300; send(g, live[0].id, 'revive', { targetId: down.id }); }
    } else for (const p of live) walk(g, p.id, down.nodeId, graph);
    return;
  }
  const squad = hunting ? allLive.filter((p) => p.id !== 'p3') : allLive;
  if (!squad.length) return;
  const fellOpen = snap.haunt.fell.active && !snap.haunt.fell.used;
  const carrier = allLive.find((p) => p.carryingOfferingId);
  const threadFree = snap.haunt.thread.carriedBy === null && !snap.haunt.thread.laid;
  const squadTo = (node) => { for (const p of squad) walk(g, p.id, node, graph); return squad.every((p) => p.nodeId === node); };
  if (g.hold) { holdStep(g, snap); return; }
  if (threadFree && snap.haunt.thread.nodeId) {
    if (squadTo(snap.haunt.thread.nodeId)) send(g, squad[0].id, 'pickThread');
  } else if (carrier) {
    if (squadTo('tribute-door')) {
      if (ph !== 'R3' || fellOpen) {
        const r = send(g, carrier.id, 'deliver', { offeringId: carrier.carryingOfferingId });
        if (r.ok) g.hold = { pid: carrier.id, offeringId: carrier.carryingOfferingId, id: `c${g.n}`, at: g.now, ack: g.now };
      } else if (g.now - g.idleSince > 9000) { g.idleSince = g.now; walk(g, squad[0].id, 'hall-fork', graph); }
    }
  } else if (snap.haunt.tributesRemaining > 0) {
    const falseIds = h._secret().falseIds;
    const want = snap.offerings.filter((x) => x.state === 'STAGED' && !falseIds.includes(x.id) && x.nodeId);
    if (want.length) {
      const here = squad[0].nodeId;
      want.sort((a, b) => hops(graph, here, a.nodeId) - hops(graph, here, b.nodeId) || (a.id < b.id ? -1 : 1));
      if (squadTo(want[0].nodeId)) {
        const bearer = squad.find((p) => !p.carryingOfferingId);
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


module.exports = { H, ROOMS, SEED, T2_SEED, STEP, MOVE_MS, makeGame, gen, send, tick, hash, path2, hops, drive, walk, holdStep, TERMINAL, loiter, runUntil, runToEnd, phaseOrder, playWin };
