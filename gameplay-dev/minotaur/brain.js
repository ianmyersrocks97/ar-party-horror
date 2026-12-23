'use strict';

/*
 * Minotaur monster brain v1 (spec: ops/haunt-build/minotaur-full-haunt-spec.md s2).
 *
 * Pure, dependency-free apart from engine.js graph helpers. State is plain JSON
 * (toJSON/restoreBrain). The only clock is advanceTo(now); no timers, no
 * Date.now, no Math.random. Events are queued in state.outbox and returned by
 * advanceTo()/drainEvents().
 *
 * Timings (CREATURE_DEFAULTS) and the BFS hop (bfsNextHop) are imported from
 * engine.js. The Patrol/Investigate/Search/Lose transitions are closure state
 * inside createEngine there, so they are mirrored here in the same order.
 */

const { buildGraph, bfsNextHop, CREATURE_DEFAULTS } = require('./engine.js');

// ---- tunable constants (DRAFT unless noted) --------------------------------
const NOISE_RADIUS_M = 5;          // DRAFT L07:132-134, layout-position distance
const HOP_METERS_FALLBACK = 3;     // used only when no layout positions are given
const CHASE_STEP_MS = 800;         // OPEN: chase move cadence, no source number
const CHASE_LOSE_MS = 5000;        // DRAFT sim/monster-graph/index.js:217-221
const CHASE_GRACE_MS = 10000;      // DRAFT L07:640-641
const ATTACK_TELEGRAPH_MS = 1000;  // spec s2.5, L02 3.4 floor (>= 1 s)
const ATTACK_COOLDOWN_MS = 2000;   // OPEN: attack cadence has no source number
const MINOTAUR_DAMAGE = 20;        // LOCKED (L07)
const STUN_THROWN_MS = 2000;       // LOCKED universal throw stun
const FELL_DOWN_MS = 10000;        // OPEN/PROPOSED haunt exception (OQ-L07-07); generic is 2000
// OPEN: charge hit 50 (DRAFT, needs a sidestep window) is a haunt-loop concern, not melee.

const STATES = ['Patrol', 'Investigate', 'Search', 'Lose', 'Chase', 'Attack', 'Stunned', 'Down', 'Stopped'];

// ponytail: same LCG as campaign-lifecycle.cjs nextRandom (1664525, 1013904223);
// that function is bound to a campaign object, so the two lines are repeated here.
function nextRandom(s) {
  s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
  return s.rng / 0x100000000;
}

function clone(x) { return JSON.parse(JSON.stringify(x)); }

/** nodeId -> [x,y,z] from a scene layout (contract.cjs layouts[i]). */
function positionsFromLayout(layout) {
  const out = {};
  for (const [nodeId, anchorId] of Object.entries(layout.placements || {})) {
    const a = (layout.anchors || []).find((x) => x.id === anchorId);
    if (a) out[nodeId] = a.position.slice();
  }
  return out;
}

function createBrain(options = {}) {
  const nodes = options.graph instanceof Map ? options.graph : buildGraph(options.graph);
  const positions = options.positions || null;
  const startAt = Number.isInteger(options.startAt) ? options.startAt : 0;

  let s;
  if (options.state) {
    s = clone(typeof options.state === 'string' ? JSON.parse(options.state) : options.state);
    for (const id of [s.nodeId, s.prevNodeId].filter(Boolean)) {
      if (!nodes.has(id)) throw new TypeError(`restored node ${id} not in graph`);
    }
  } else {
    let start = options.startNodeId;
    if (start === undefined) {
      for (const n of nodes.values()) { if (!n.forbidden) { start = n.id; break; } }
    }
    if (!nodes.has(start) || nodes.get(start).forbidden) throw new TypeError('startNodeId must be an allowed node');
    const config = clone(options.config || {});
    s = {
      config,
      rng: (Number.isInteger(options.seed) ? options.seed : 0) >>> 0,
      now: startAt,
      nodeId: start,
      prevNodeId: null,
      state: 'Patrol',
      lastKnown: null,
      nextStepAt: startAt + Object.assign({}, CREATURE_DEFAULTS, config).stepMs,
      investigateUntil: 0,
      searchUntil: 0,
      searchVisits: 0,
      loseUntil: 0,
      stunUntil: 0,
      downUntil: 0,
      graceUntil: 0,
      chase: null,          // { targetId, lastInputAt, nextAttackAt }
      attack: null,         // { targetId, nodeId, telegraphAt, hitAt }
      ignored: {},          // playerId -> untilMs | null (forever)
      players: [],          // [{ id, nodeId, connected, downed }]
      outbox: [],
    };
  }
  const cfg = Object.assign({}, CREATURE_DEFAULTS, s.config);

  const emit = (type, data) => { s.outbox.push(Object.assign({ type, at: s.now }, data || {})); };

  // ------------------------------------------------------------ queries
  function isIgnored(id) {
    if (!(id in s.ignored)) return false;
    const until = s.ignored[id];
    return until === null || s.now < until;
  }
  const eligible = (p) => p.connected !== false && !p.downed && !isIgnored(p.id) &&
    nodes.has(p.nodeId) && !nodes.get(p.nodeId).forbidden;

  const isBlocked = (nodeId) => Boolean(s.blocked && s.blocked[nodeId] > s.now); // a ward from the bag stands there
  const isQuiet = (id) => Boolean(s.quiet && s.quiet[id] > s.now);

  function dist(a, b) {
    if (a === b) return 0;
    if (positions && positions[a] && positions[b]) {
      return Math.hypot(...positions[a].map((v, i) => v - positions[b][i]));
    }
    const seen = new Map([[a, 0]]);
    const q = [a];
    while (q.length) {
      const cur = q.shift();
      for (const n of nodes.get(cur).connections) {
        if (seen.has(n)) continue;
        seen.set(n, seen.get(cur) + 1);
        if (n === b) return seen.get(n) * HOP_METERS_FALLBACK;
        q.push(n);
      }
    }
    return Infinity;
  }

  // Closest eligible player on my node or a neighbour node (players sorted by id).
  function pickTarget() {
    const near = nodes.get(s.nodeId).connections;
    let best = null;
    for (const p of s.players) {
      if (!eligible(p)) continue;
      const d = p.nodeId === s.nodeId ? 0 : near.includes(p.nodeId) ? 1 : -1;
      if (d < 0) continue;
      if (!best || d < best.d) best = { d, p };
    }
    return best ? best.p : null;
  }
  const playerById = (id) => s.players.find((p) => p.id === id) || null;

  // ------------------------------------------------------------ transitions
  function setLastKnown(nodeId, real) {
    s.lastKnown = { nodeId, at: s.now, ttlMs: cfg.noiseTtlMs, realOrFake: real ? 'real' : 'fake' };
  }
  function enterInvestigate() { s.state = 'Investigate'; s.investigateUntil = s.now + cfg.investigateMs; }
  function enterSearch() { s.state = 'Search'; s.searchVisits = 0; s.searchUntil = s.now + cfg.searchMaxMs; }
  function enterLose() { s.state = 'Lose'; s.loseUntil = s.now + cfg.loseMs; s.lastKnown = null; s.chase = null; s.attack = null; }
  function enterPatrol() { s.state = 'Patrol'; s.lastKnown = null; s.searchVisits = 0; }
  function enterChase(target) {
    s.state = 'Chase';
    s.chase = { targetId: target.id, lastInputAt: s.now, nextAttackAt: s.chase ? s.chase.nextAttackAt : 0 };
    setLastKnown(target.nodeId, true);
    s.nextStepAt = s.now + CHASE_STEP_MS;
    emit('chase-start', { targetId: target.id, nodeId: s.nodeId });
  }
  function exitChase() {
    s.graceUntil = s.now + CHASE_GRACE_MS;
    s.chase = null;
    if (s.lastKnown) { s.lastKnown.at = s.now; enterSearch(); } else enterLose();
    emit('chase-end', { nodeId: s.nodeId });
  }
  function move(nodeId) {
    const target = nodes.get(nodeId);
    if (!target || target.forbidden || isBlocked(nodeId) || !nodes.get(s.nodeId).connections.includes(nodeId)) return false;
    s.prevNodeId = s.nodeId;
    s.nodeId = nodeId;
    emit('moved', { nodeId });
    return true;
  }
  function patrolStep() {
    const opts = nodes.get(s.nodeId).connections.filter((id) => !nodes.get(id).forbidden && !isBlocked(id));
    if (!opts.length) return;
    const nonBack = opts.filter((id) => id !== s.prevNodeId);
    const pool = nonBack.length ? nonBack : opts;
    move(pool.length > 1 ? pool[Math.floor(nextRandom(s) * pool.length)] : pool[0]);
  }

  // ------------------------------------------------------------ clock
  function wakeAt() {
    switch (s.state) {
      case 'Patrol': return s.nextStepAt;
      case 'Investigate':
      case 'Search': {
        const lk = s.lastKnown ? s.lastKnown.at + s.lastKnown.ttlMs : Infinity;
        return Math.min(s.nextStepAt, lk, s.state === 'Search' ? s.searchUntil : s.investigateUntil);
      }
      case 'Lose': return s.loseUntil;
      case 'Chase': return Math.min(s.nextStepAt, s.chase.lastInputAt + CHASE_LOSE_MS);
      case 'Attack': return s.attack.hitAt;
      case 'Stunned': return s.stunUntil;
      case 'Down': return s.downUntil;
      default: return Infinity;
    }
  }

  function step(t) {
    s.now = t;
    if (s.state === 'Stunned') {
      emit('stun-end', {});
      const p = pickTarget();
      if (p) enterChase(p); else enterLose();
      return;
    }
    if (s.state === 'Down') { emit('down-end', {}); enterLose(); return; }
    if (s.state === 'Attack') {
      const a = s.attack;
      const p = playerById(a.targetId);
      s.attack = null;
      s.state = 'Chase';
      s.chase.nextAttackAt = t + ATTACK_COOLDOWN_MS;
      s.nextStepAt = t + CHASE_STEP_MS;
      if (p && eligible(p) && p.nodeId === a.nodeId) {
        s.chase.lastInputAt = t;
        emit('attack', { targetId: p.id, nodeId: a.nodeId, damage: MINOTAUR_DAMAGE, source: 'minotaur-melee' });
      } else {
        emit('attack-miss', { targetId: a.targetId, nodeId: a.nodeId });
      }
      return;
    }
    if (s.state === 'Chase') {
      if (t - s.chase.lastInputAt >= CHASE_LOSE_MS) { exitChase(); return; }
      if (t < s.nextStepAt) return;
      s.nextStepAt = t + CHASE_STEP_MS;
      const p = playerById(s.chase.targetId);
      const near = p && eligible(p) &&
        (p.nodeId === s.nodeId || nodes.get(s.nodeId).connections.includes(p.nodeId));
      if (near) { s.chase.lastInputAt = t; setLastKnown(p.nodeId, true); }
      if (near && p.nodeId === s.nodeId) {
        if (t >= s.chase.nextAttackAt) {
          s.state = 'Attack';
          s.attack = { targetId: p.id, nodeId: s.nodeId, telegraphAt: t, hitAt: t + ATTACK_TELEGRAPH_MS };
          emit('attack-telegraph', { targetId: p.id, nodeId: s.nodeId, hitAt: s.attack.hitAt });
        }
        return;
      }
      const goal = s.lastKnown && s.lastKnown.nodeId;
      const hop = goal && goal !== s.nodeId ? bfsNextHop(nodes, s.nodeId, goal) : null;
      if (hop) move(hop);
      return;
    }
    // Investigate / Search / Lose / Patrol: same order as engine.js stepCreature.
    if (s.lastKnown && (s.state === 'Investigate' || s.state === 'Search') &&
        t - s.lastKnown.at >= s.lastKnown.ttlMs) enterLose();
    if (s.state === 'Investigate' && t >= s.investigateUntil) enterSearch();
    if (s.state === 'Search' && (t >= s.searchUntil || s.searchVisits >= cfg.searchMaxNodes)) enterLose();
    if (s.state === 'Lose') {
      if (t < s.loseUntil) return;
      enterPatrol();
    }
    if (t < s.nextStepAt) return;
    s.nextStepAt = t + cfg.stepMs;
    const target = pickTarget();
    if (target) { enterChase(target); return; }
    if ((s.state === 'Investigate' || s.state === 'Search') && s.lastKnown) {
      if (s.nodeId === s.lastKnown.nodeId) return; // dwell; timers drive the exit
      const hop = bfsNextHop(nodes, s.nodeId, s.lastKnown.nodeId);
      if (!hop) { enterLose(); return; }
      if (move(hop) && s.state === 'Search') s.searchVisits += 1;
      return;
    }
    if (s.state === 'Patrol') patrolStep();
  }

  function drainEvents() { const out = s.outbox; s.outbox = []; return out; }

  /** Advance the injected clock; returns the events emitted since the last drain, or null if now is not finite/backwards. */
  function advanceTo(now) {
    if (!Number.isFinite(now) || now < s.now) return null;
    for (let n = 0, t; (t = wakeAt()) <= now; n += 1) {
      if (n > 100000) throw new Error('brain advanceTo did not converge');
      step(Math.max(t, s.now));
    }
    s.now = now;
    return drainEvents();
  }

  // ------------------------------------------------------------ inputs
  function setPlayers(list) {
    s.players = (list || []).map((p) => ({
      id: p.id, nodeId: p.nodeId, connected: p.connected !== false, downed: !!p.downed,
    })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  /**
   * noise(nodeId, radius, source): radius in meters (undefined = NOISE_RADIUS_M,
   * null/Infinity = whole house); source = { realOrFake, sourcePlayerId, loud }.
   */
  function noise(nodeId, radius, source) {
    const src = source || {};
    const node = nodes.get(nodeId);
    if (!node || node.forbidden) return { heard: false, reason: 'bad-node' };
    if (['Stopped', 'Stunned', 'Down', 'Attack'].includes(s.state)) return { heard: false, reason: 'busy' };
    if (src.sourcePlayerId && isIgnored(src.sourcePlayerId)) return { heard: false, reason: 'ignored' };
    if (src.sourcePlayerId && isQuiet(src.sourcePlayerId)) return { heard: false, reason: 'quiet' };
    const r = radius === undefined ? NOISE_RADIUS_M : radius === null ? Infinity : radius;
    if (dist(s.nodeId, nodeId) > r) return { heard: false, reason: 'out-of-radius' };
    const real = src.realOrFake !== 'fake';
    if (s.state === 'Chase') {
      if (real) { s.chase.lastInputAt = s.now; setLastKnown(nodeId, true); }
      return { heard: real, reason: real ? null : 'fake-in-chase' };
    }
    setLastKnown(nodeId, real);
    emit('noise-heard', { nodeId, realOrFake: real ? 'real' : 'fake', sourcePlayerId: src.sourcePlayerId || null });
    if (real && nodeId === s.nodeId && (src.loud || s.now >= s.graceUntil)) {
      const named = src.sourcePlayerId && playerById(src.sourcePlayerId);
      const here = s.players.find((p) => eligible(p) && p.nodeId === nodeId);
      const target = named && eligible(named) && named.nodeId === nodeId ? named : here;
      if (target) { enterChase(target); return { heard: true, reason: null, chase: true }; }
    }
    if (s.state === 'Patrol' || s.state === 'Lose') enterInvestigate();
    return { heard: true, reason: null };
  }

  // ------------------------------------------------------------ class/item hooks
  function stun(ms = STUN_THROWN_MS) {
    if (s.state === 'Stopped' || s.state === 'Down') return false;
    s.attack = null;
    const until = s.now + ms;
    if (s.state === 'Stunned') { s.stunUntil = Math.max(s.stunUntil, until); return true; } // no stacking, longest wins
    s.state = 'Stunned';
    s.stunUntil = until;
    emit('stun-start', { untilMs: until });
    return true;
  }
  function fell(ms = FELL_DOWN_MS) {
    if (s.state === 'Stopped') return false;
    s.attack = null; s.chase = null;
    s.state = 'Down';
    s.downUntil = s.now + ms;
    emit('down-start', { untilMs: s.downUntil });
    return true;
  }
  function decoy(nodeId) {
    const node = nodes.get(nodeId);
    if (!node || node.forbidden || ['Stopped', 'Stunned', 'Down'].includes(s.state)) return false;
    s.chase = null; s.attack = null;
    setLastKnown(nodeId, true);
    enterInvestigate();
    emit('decoy', { nodeId });
    return true;
  }
  function dropTarget() {
    if (s.state !== 'Chase' && s.state !== 'Attack') return false;
    s.attack = null;
    exitChase();
    return true;
  }
  function ignorePlayer(id, untilMs = null) { s.ignored[id] = untilMs; }
  function unignorePlayer(id) { delete s.ignored[id]; }
  // ---- the bag (haunt-bag.js). Both maps are absent until an item is used, so old checkpoints read the same.
  function block(nodeId, untilMs) { (s.blocked = s.blocked || {})[nodeId] = untilMs; }
  function hush(id, untilMs) { (s.quiet = s.quiet || {})[id] = untilMs; }
  /** Moves one step away from where it stands (never into a ward) and stays put for ms. */
  function push(ms) {
    if (s.state === 'Stopped') return null;
    const to = nodes.get(s.nodeId).connections.filter((id) => !nodes.get(id).forbidden && !isBlocked(id))
      .sort((a, b) => s.players.filter((p) => p.nodeId === a).length - s.players.filter((p) => p.nodeId === b).length)[0];
    if (!to || !move(to)) return null;
    stun(ms);
    return to;
  }
  /** The true next place it goes if nobody does anything, or null if it stays for the next `ms`. Runs a copy, changes nothing. */
  function foresee(ms = 20000) {
    const twin = createBrain({ graph: nodes, positions, state: Object.assign(clone(s), { outbox: [] }) });
    for (let t = s.now + 250; t <= s.now + ms; t += 250) {
      twin.advanceTo(t);
      if (twin.getNodeId() !== s.nodeId) return twin.getNodeId();
    }
    return null;
  }
  function stop() {
    s.state = 'Stopped'; s.chase = null; s.attack = null; s.lastKnown = null;
    emit('stopped', {});
  }

  return {
    advanceTo, noise, setPlayers, drainEvents,
    stun, fell, decoy, dropTarget, ignorePlayer, unignorePlayer, stop, block, hush, push, foresee,
    getState: () => clone(s),
    toJSON: () => clone(s),
    getNodeId: () => s.nodeId,
    getCreatureState: () => s.state,
    getNow: () => s.now,
  };
}

function restoreBrain(json, options) {
  return createBrain(Object.assign({}, options, { state: json }));
}

module.exports = {
  createBrain, restoreBrain, positionsFromLayout,
  NOISE_RADIUS_M, HOP_METERS_FALLBACK, CHASE_STEP_MS, CHASE_LOSE_MS, CHASE_GRACE_MS,
  ATTACK_TELEGRAPH_MS, ATTACK_COOLDOWN_MS, MINOTAUR_DAMAGE, STUN_THROWN_MS, FELL_DOWN_MS, STATES,
};
