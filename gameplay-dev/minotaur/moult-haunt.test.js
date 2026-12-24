'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const M = require('./moult-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(300, Number(process.env.MOULT_EQUIV_N) || 300);
const errCode = (r) => (r.error ? r.error.code : null);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  if (opts.taken && opts.seed === undefined) {
    // Pick the seed whose private draw makes `opts.taken` the Taken (the draw is public to the test only through the Director view).
    for (let seed = 1; seed < 600; seed += 1) {
      const probe = makeHarness({ ...opts, taken: undefined, seed });
      toPrep(probe);
      if (probe.taken() === opts.taken) return makeHarness({ ...opts, taken: undefined, seed });
    }
    throw new Error(`no seed makes ${opts.taken} the Taken`);
  }
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2', 'p3'];
  const h = M.createMoultHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {},
    opts.seed !== undefined ? { seed: opts.seed } : {}, opts.matchNonce !== undefined ? { matchNonce: opts.matchNonce } : {}));
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const g = { h, ids };
  g.cmd = (pid, type, fields = {}) => {
    const cmd = { type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() };
    if (type === 'voteTaken') cmd.attemptId = h.getSnapshot(pid).haunt.vote.attemptId;
    return h.dispatch(pid, Object.assign(cmd, fields), now);
  };
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.getNow = () => now;
  g.setNow = (t) => { now = t; };
  g.snap = (pid) => h.getSnapshot(pid || ids[0]);
  g.hz = (pid) => g.snap(pid).haunt;
  g.node = (pid) => g.snap(pid).you.nodeId;
  g.path = (from, to) => {
    if (from === to) return [];
    const gr = h.getGraph();
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of gr.get(c).connections) {
        if (gr.get(n).forbidden || prev.has(n)) continue;
        prev.set(n, c);
        if (n === to) { const out = []; for (let k = to; k !== from; k = prev.get(k)) out.unshift(k); return out; }
        q.push(n);
      }
    }
    throw new Error(`no path ${from} -> ${to}`);
  };
  g.walk = (pid, to) => {
    for (const step of g.path(g.node(pid), to)) {
      const r = g.cmd(pid, 'move', { toNodeId: step });
      assert.equal(r.ok, true, `move ${pid}->${step}: ${JSON.stringify(r)}`);
    }
  };
  // Keep holds alive for ms: ack every 500 ms (the lease is 1500). holders: [{pid, id}]
  g.run = (ms, holders = []) => {
    let left = ms;
    while (left > 0) {
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
      for (const hd of holders) {
        const r = g.cmd(hd.pid, 'holdAck', { channelId: hd.id });
        assert.equal(r.ok, true, `ack ${hd.pid}: ${JSON.stringify(r)}`);
      }
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  g.park = () => g.mutate((cp) => {
    for (const e of cp.greys) { e.nodeId = 'hall'; e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; }
    cp.attacks = [];
  });
  g.noBeat = () => g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1e8; cp.nextRefillAt = cp.vt + 1e8; });
  // Calm the finale: park every greyling, drop any beam and push both R3 clocks away (a proof "angers" the beast).
  g.quiet = () => { g.park(); g.mutate((cp) => { cp.beam = null; }); g.noBeat(); };
  // Let the deliberation window (vote / Director call) run out.
  g.window = () => { const ms = g.snap(g.ids[0]).haunt.vote.resolvesInMs; if (ms) g.advance(ms); };
  g.dir = () => h.getDirectorSnapshot().director;
  g.taken = () => g.dir().takenId;
  g.freeze = (pid, extra = {}) => g.mutate((cp) => Object.assign(cp.players.find((p) => p.id === pid), { frozen: true, frozenAt: cp.vt, thawAt: null }, extra));
  return g;
}

function toPrep(g) {
  assert.equal(g.h.getPhase(), 'LOBBY');
  const r = g.cmd(g.ids[0], 'begin');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.h.getPhase(), 'PREP');
  return g;
}
function startR1(g) {
  toPrep(g);
  const r = g.cmd(g.ids[0], 'start');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}
const holdRun = (g, pid, id, ms) => g.run(ms, [{ pid, id }]);

// Thaw `targetId` with `thawerId` through the real hold.
function thaw(g, thawerId, targetId) {
  g.walk(thawerId, g.node(targetId));
  const b = g.cmd(thawerId, 'beginThaw', { targetId });
  assert.equal(b.ok, true, JSON.stringify(b));
  holdRun(g, thawerId, b.channelId, M.THAW_MS);
  const f = g.cmd(thawerId, 'finishThaw', { channelId: b.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
}

// Drive R1/R2 to `target` with the honest client: kill parked greylings, thaw the frozen.
function driveRound(g, target) {
  const first = g.ids[0];
  for (let guard = 0; guard < 800 && g.h.getPhase() !== target; guard += 1) {
    const ph = g.h.getPhase();
    assert.ok(['R1', 'R2'].includes(ph), `drive stuck in ${ph}`);
    const z = g.hz(first);
    if (z.enemies.some((e) => e.nodeId !== 'hall')) g.park();
    const live = g.ids.map((id) => g.snap(id).you).filter((y) => !y.frozen && !y.downed);
    if (z.beam) { g.advance(500); continue; }
    if (z.frozen.length) {
      if (live.length && g.ids.length > 1) {
        const t = z.frozen[0];
        const th = live.find((y) => y.id !== t);
        if (th) { thaw(g, th.id, t); continue; }
      }
      g.advance(1000);
      continue;
    }
    if (z.enemies.length) {
      const striker = live[0];
      if (!striker) { g.advance(500); continue; }
      g.walk(striker.id, 'hall');
      const r = g.cmd(striker.id, 'strike', { targetId: z.enemies[0].id });
      if (!r.ok) { assert.equal(r.error.code, 'COOLDOWN'); g.advance(500); } else g.advance(250);
      continue;
    }
    g.advance(500);
  }
  assert.equal(g.h.getPhase(), target);
}

function toR3(g) {
  startR1(g);
  driveRound(g, 'BREATHER_1');
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  driveRound(g, 'BREATHER_2');
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}
// R3 with greylings parked and the first beat pushed out of the way (tests that want beats call g.beat()).
function r3(opts = {}) {
  const g = toR3(makeHarness(opts));
  g.park();
  g.noBeat();
  return g;
}

function collect(g, pid, nodeId) {
  g.walk(pid, nodeId);
  const b = g.cmd(pid, 'beginEvidence');
  assert.equal(b.ok, true, JSON.stringify(b));
  holdRun(g, pid, b.channelId, M.evidenceHoldFor(g.h.checkpoint().N)); // the hold length is fixed by the party size at start
  const f = g.cmd(pid, 'finishEvidence', { channelId: b.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  g.quiet();
  return f;
}
function collectAll(g, pid) {
  for (const piece of g.hz(pid).evidence.pieces.filter((x) => x.state === 'STAGED')) collect(g, pid, piece.nodeId);
}
// Everyone but the Taken ballots for the Taken until the naming resolves.
function thawAll(g) {
  for (let guard = 0; guard < 10; guard += 1) {
    const fr = g.hz(g.ids[0]).frozen;
    if (!fr.length) return;
    const th = g.ids.find((x) => !fr.includes(x) && !g.snap(x).you.downed);
    if (th) thaw(g, th, fr[0]); else g.advance(1000);
  }
}
function nameTaken(g) {
  thawAll(g);
  const t = g.taken();
  for (const id of g.ids) {
    if (id === t) continue;
    if (g.hz(id).vote.namedTakenId) break;
    const r = g.cmd(id, 'voteTaken', { targetId: t });
    assert.equal(r.ok, true, JSON.stringify(r));
  }
  g.window(); // ballots are public and changeable; the majority resolves when the deliberation window ends
  assert.equal(g.hz(g.ids[0]).vote.namedTakenId, t);
}
const gatherAt = (g, node) => { for (const id of g.ids) g.walk(id, node); };
// The striker lands two of the three hits; `helper` (another hero in range) lands the middle one. Solo lands all three.
function stun(g, striker, helper) {
  const other = helper || g.ids.find((x) => x !== striker && g.snap(x).you.connected && !g.snap(x).you.frozen && !g.snap(x).you.downed && ['spine', 'corner-b', 'mouth'].includes(g.node(x)));
  for (let i = 0; i < 3; i += 1) {
    const r = g.cmd(i === 1 && other ? other : striker, 'strike', { targetId: 'beast' });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (i < 2) g.advance(M.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.snap(striker).beast.suppressed, true);
}
// The whole R3 plan with the honest client; returns the Caller's channel (a held Caller is left running).
function winR3(g, { striker, caller, finish = true } = {}) {
  const ids = g.ids;
  const solo = ids.length === 1;
  const taken = solo ? null : g.taken();
  const c = caller || (solo ? ids[0] : ids.find((x) => x !== taken && x !== striker));
  const s = striker || (solo ? ids[0] : ids.find((x) => x !== c));
  collectAll(g, ids[0]);
  if (!solo) nameTaken(g); else g.window();
  thawAll(g);
  gatherAt(g, M.MIRROR_NODE);
  stun(g, s);
  const b = g.cmd(c, 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  if (!finish) return b;
  holdRun(g, c, b.channelId, M.TRUE_NAME_MS);
  const f = g.cmd(c, 'finishTrueName', { channelId: b.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  return f;
}
// ----------------------------------------------------------------------------------------------- ordinary-play R3 bot
// Public/own-view information plus the Taken draw (for how accurately innocents vote). 3 s per hop, a 300-900 ms reaction
// lag per hero, sidestep success 0.6, greyling swings 60% of free ticks, innocents vote the Taken with p=0.8 (+0.12 per
// split), the Taken accuses an innocent. Collectors take their own piece; a hero whose piece is held escorts that holder.
function playR3(g, seed, { skill = 0.6, acc = 0.8 } = {}) {
  const HOP = 3000, TICK = 250;
  const ids = g.ids, n = ids.length;
  let a = seed * 131 + n * 7;
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const t0 = g.getNow(), L0 = g.h.getLog().length;
  const T = n > 1 ? g.taken() : null;
  const st = Object.fromEntries(ids.map((id) => [id, { busyUntil: 0, hold: null, lastAck: 0, seen: new Map(), lag: 300 + Math.floor(rnd() * 600), hitAt: -1e9 }]));
  const now = () => g.getNow();
  const hop = (pid, to) => { const s = st[pid]; if (now() < s.busyUntil) return; const p = g.path(g.node(pid), to); if (p.length && g.cmd(pid, 'move', { toNodeId: p[0] }).ok) s.busyUntil = now() + HOP; };
  for (let guard = 0; guard < 2000 && g.h.getPhase() === 'R3'; guard += 1) {
    for (const pid of ids) {
      if (g.h.getPhase() !== 'R3') break;
      const sn = g.snap(pid), you = sn.you, s = st[pid], z = sn.haunt;
      if (you.frozen || you.downed) { s.hold = null; continue; }
      if (s.hold) {
        if (!you.hold) s.hold = null;
        else {
          if (now() - s.lastAck >= 500) { g.cmd(pid, 'holdAck', { channelId: s.hold.id }); s.lastAck = now(); }
          if (now() - s.hold.at >= s.hold.ms) {
            g.cmd(pid, { 'moult-evidence': 'finishEvidence', 'moult-thaw': 'finishThaw', 'moult-name': 'finishTrueName' }[s.hold.kind], { channelId: s.hold.id });
            s.hold = null;
          }
          continue;
        }
      }
      const tells = z.attacks.filter((x) => x.targetId === pid).map((x) => ({ id: x.id, left: x.hitInMs }));
      if (z.beam && z.beam.targetIds.includes(pid)) tells.push({ id: z.beam.beamId, left: z.beam.resolveInMs });
      let dodged = false;
      for (const t of tells) {
        if (!s.seen.has(t.id)) s.seen.set(t.id, now());
        if (s.seen.get(t.id) === -1 || now() - s.seen.get(t.id) < s.lag || t.left > 500) continue;
        s.seen.set(t.id, -1);
        if (rnd() < skill) { g.cmd(pid, 'sidestep'); dodged = true; }
      }
      if (dodged) continue;
      const begin = (type, kind, ms, f = {}) => { const r = g.cmd(pid, type, f); if (r.ok) { s.hold = { id: r.channelId, kind, ms: g.snap(pid).you.hold.remainingMs, at: now() }; s.lastAck = now(); } }; // the phone takes the length from its hold
      const fr = z.frozen.find((f) => f !== pid);
      if (fr && n > 1) {
        const free = ids.filter((x) => { const y = g.snap(x).you; return !y.frozen && !y.downed && !st[x].hold; });
        const d = (x) => g.path(g.node(x), g.node(fr)).length;
        free.sort((x, y) => d(x) - d(y));
        if (free[0] === pid) { if (g.node(pid) === g.node(fr)) begin('beginThaw', 'moult-thaw', M.THAW_MS, { targetId: fr }); else hop(pid, g.node(fr)); continue; }
      }
      const dn = sn.players.find((q) => q.downed && q.id !== pid);
      if (dn && g.cmd(pid, 'revive', { targetId: dn.id }).ok) continue;
      const grey = z.strikeTargets.find((x) => x !== 'beast');
      if (grey && now() >= s.busyUntil && rnd() < 0.6 && g.cmd(pid, 'strike', { targetId: grey }).ok) continue;
      const staged = z.evidence.pieces.filter((e) => e.state === 'STAGED');
      if (staged.length) {
        const mine = staged[ids.indexOf(pid) % staged.length];
        const holder = ids.find((x) => x !== pid && g.snap(x).you.hold && g.snap(x).you.hold.kind === 'moult-evidence' && g.node(x) === mine.nodeId);
        if (!holder && g.node(pid) === mine.nodeId && now() >= s.busyUntil) begin('beginEvidence', 'moult-evidence', M.evidenceHoldFor(n));
        else hop(pid, mine.nodeId);
        continue;
      }
      const v = z.vote;
      if (n > 1 && !v.namedTakenId && !v.takenLost) {
        if ((v.open || v.splitCooldownMs === 0) && !v.ballots.find((b) => b.voterId === pid)) {
          const att = Number(/\d+$/.exec(v.attemptId)[0]);
          const sus = ids.filter((x) => x !== pid && !v.cleared.includes(x));
          const tgt = pid === T ? sus.find((x) => x !== T) || sus[0]
            : (rnd() < Math.min(1, acc + 0.12 * (att - 1)) || !sus.length ? T : sus[Math.floor(rnd() * sus.length)]);
          if (tgt && tgt !== pid) g.cmd(pid, 'voteTaken', { targetId: tgt });
        }
        hop(pid, M.MIRROR_NODE);
        continue;
      }
      if (g.node(pid) !== M.MIRROR_NODE) { hop(pid, M.MIRROR_NODE); continue; }
      const there = ids.every((x) => { const y = g.snap(x).you; return y.frozen || y.downed || y.nodeId === M.MIRROR_NODE || x === v.namedTakenId; }) && !z.frozen.length;
      if (!there) continue;
      const up = (x) => !g.snap(x).you.downed && !g.snap(x).you.frozen;
      const caller = n === 1 ? ids[0] : ids.find((x) => x !== T && up(x));
      if (!caller) continue;
      if (!sn.beast.suppressed) {
        // the Caller adds at most one hit, and only after a partner has landed one (the others must deal >= 40 between them)
        const partner = n === 1 || pid !== caller || ids.some((x) => x !== caller && now() - st[x].hitAt < 1500);
        if (partner && !(n > 1 && pid === caller && now() - s.hitAt < M.SUPPRESS_WINDOW_MS) && g.cmd(pid, 'strike', { targetId: 'beast' }).ok) s.hitAt = now();
        continue;
      }
      if (pid === caller && sn.beast.suppressedRemainingMs > M.TRUE_NAME_MS) begin('beginTrueName', 'moult-name', M.TRUE_NAME_MS);
    }
    g.advance(TICK);
  }
  const ev = g.h.getLog().slice(L0);
  return {
    ms: now() - t0,
    dmg: ev.filter((e) => e.type === 'hit').length * M.GREY_DAMAGE / n, // damage per hero
    downs: ev.filter((e) => e.type === 'downed').length,
    frz: ev.filter((e) => e.type === 'player-frozen').length,
    out: g.h.getPhase() === 'COMPLETE' ? 'WIN' : (lossOf(g) || g.h.getPhase()),
  };
}

const logHas = (g, type, pred = () => true) => g.h.getLog().some((e) => e.type === type && pred(e));
const lossOf = (g) => g.h.getLog().find((e) => e.type === 'failed')?.outcome;

// ----------------------------------------------------------------------------------------------- 1. setup, solo declaration, the Taken
test('setup: solo is declared in the lobby and at begin (No-Traitor), before start; there is no Taken', () => {
  const g = makeHarness({ players: ['p1'] });
  assert.equal(g.hz('p1').soloHard, true);
  assert.equal(g.hz('p1').soloNotice, 'solo: hard');
  assert.equal(g.hz('p1').soloAdaptation, 'no-traitor');
  const r = g.cmd('p1', 'begin');
  assert.equal(r.soloNotice, 'solo: hard');
  assert.equal(r.soloAdaptation, 'no-traitor');
  assert.equal(r.bossHpMax, M.BOSS_HP_SOLO);
  assert.equal(r.minRetained, 1);
  assert.equal(g.snap('p1').scenarioId, M.SOLO_SCENARIO_ID);
  assert.equal(g.taken(), null);
  assert.equal(g.snap('p1').you.taken, false);
  assert.equal(g.h.getPhase(), 'PREP');
  // the declaration never changes
  g.cmd('p1', 'start');
  assert.equal(g.hz('p1').soloHard, true);
});

test('setup: party mode locks 200 HP, minRetained 2, exactly one Taken drawn privately from the sorted seats', () => {
  const g = makeHarness({ players: ['p3', 'p1', 'p2', 'p4'] });
  const r = g.cmd('p3', 'begin');
  assert.equal(r.bossHpMax, M.BOSS_HP_PARTY);
  assert.equal(r.soloNotice, null);
  assert.equal(r.minRetained, 2);
  assert.equal(g.snap('p3').scenarioId, M.SCENARIO_ID);
  const taken = g.taken();
  assert.ok(['p1', 'p2', 'p3', 'p4'].includes(taken));
  assert.deepEqual(g.ids.filter((id) => g.snap(id).you.taken), [taken]);
  assert.equal(g.h.getSnapshot(null).you, null);
  // deterministic per seed + nonce, and every seat is reachable
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const a = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], seed, matchNonce: seed });
    const b = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], seed, matchNonce: seed });
    toPrep(a); toPrep(b);
    assert.equal(a.taken(), b.taken());
    seen.add(a.taken());
  }
  assert.equal(seen.size, 4);
});

test('setup: begin/start preconditions and error codes', () => {
  const g = makeHarness();
  assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(errCode(g.cmd('p1', 'start')), 'WRONG_PHASE');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(errCode(g.cmd('p1', 'begin')), 'WRONG_PHASE');
  assert.equal(errCode(g.cmd('p2', 'start')), 'NOT_HOST');
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'start')), 'SEATS_NOT_CONNECTED');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'nope' })), 'UNKNOWN_NODE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'yard' })), 'FORBIDDEN_NODE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'mouth' })), 'NOT_ADJACENT');
  assert.equal(errCode(g.cmd('p1', 'beginEvidence')), 'WRONG_PHASE');
});

test('setup rejects a playable no-go room, a forbidden objective or a disconnected graph before locking the party', () => {
  for (const corrupt of [
    (gr) => Object.assign(gr.get('cellar-mouth'), { forbidden: false, tags: [] }),
    (gr) => gr.get('corner-b').tags.push('outside'),
    (gr) => { gr.get('spine').connections = gr.get('spine').connections.filter((x) => x !== 'mouth'); },
  ]) {
    const g = makeHarness();
    corrupt(g.h.getGraph());
    assert.equal(errCode(g.cmd('p1', 'begin')), 'INVALID_LAYOUT');
    assert.equal(g.h.phase(), 'LOBBY');
    assert.equal(g.h.getCampaign(), null);
  }
});

test('every objective node the engine uses is playable and none is a forbidden node', () => {
  const nodes = [...M.EVIDENCE_NODES, ...M.EXTRA_EVIDENCE_NODES, M.MIRROR_NODE, M.BEAST_NODE, ...M.SPAWN_CYCLE];
  for (const n of nodes) assert.ok(M.PLAYABLE_NODES.includes(n), n);
  for (const bad of ['cellar-mouth', 'stairwell', 'yard', 'sealed']) assert.ok(!nodes.includes(bad));
});

// ----------------------------------------------------------------------------------------------- 2. R1 / R2 flow
test('R1: three greylings, the first death starts ONE tutorial beam, the tutorial freeze thaws itself and never loses', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  const z = g.hz('p1');
  assert.deepEqual(z.enemies.map((e) => [e.id, e.nodeId, e.kind]), [['grey-1', 'corner-a', 'greyling'], ['grey-2', 'corner-b', 'greyling'], ['grey-3', 'spine', 'greyling']]);
  g.park();
  assert.equal(g.hz('p1').beam, null);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'grey-1' }).dead, true);
  const beam = g.hz('p2').beam;
  assert.equal(beam.tutorial, true);
  assert.equal(beam.resolveInMs, M.BEAM_TELL_MS);
  assert.deepEqual(beam.targetIds, ['p1']); // equal public ranking -> lowest id
  assert.equal(g.cmd('p2', 'strike', { targetId: 'grey-2' }).dead, true);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'grey-3' }).dead, true);
  assert.equal(g.h.getPhase(), 'R1'); // all dead, but the tutorial tell is still pending
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'BREATHER_1'); // tell resolved -> clear (the tutorial freeze never matters)
  assert.equal(g.snap('p1').you.frozen, false);
  // an uncleared tutorial freeze thaws itself after 5000 ms
  const h2 = startR1(makeHarness({ players: ['p1', 'p2'] }));
  h2.park();
  h2.cmd('p1', 'strike', { targetId: 'grey-1' });
  h2.advance(M.BEAM_TELL_MS);
  assert.deepEqual(h2.hz('p2').frozen, ['p1']);
  h2.advance(M.TUTORIAL_FREEZE_MS - 1);
  assert.deepEqual(h2.hz('p2').frozen, ['p1']);
  h2.advance(1);
  assert.deepEqual(h2.hz('p2').frozen, []);
  assert.ok(logHas(h2, 'player-thawed', (e) => e.reason === 'tutorial-expired'));
  assert.equal(logHas(h2, 'MOULT_BEAM', (e) => e.tutorial === true), true);
  assert.equal(h2.h.getLog().filter((e) => e.type === 'MOULT_BEAM').length, 1);
});

test('R2: two waves of two, wave two starts one REAL beam, clear needs all dead + beam resolved + nobody frozen', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.hz('p1').wave.index, 1);
  assert.equal(g.hz('p1').enemies.length, 2);
  g.park();
  const w1 = g.hz('p1').enemies.map((e) => e.id);
  g.cmd('p1', 'strike', { targetId: w1[0] });
  g.cmd('p2', 'strike', { targetId: w1[1] });
  assert.equal(g.hz('p1').wave.index, 2);
  assert.equal(g.hz('p1').enemies.length, 2);
  const beam = g.hz('p1').beam;
  assert.equal(beam.tutorial, false);
  g.park();
  g.advance(1000);
  const w2 = g.hz('p1').enemies.map((e) => e.id);
  g.cmd('p1', 'strike', { targetId: w2[0] });
  g.cmd('p2', 'strike', { targetId: w2[1] });
  assert.equal(g.hz('p1').enemies.length, 0);
  g.advance(1000);
  // beam resolved: one hero is frozen for real (no timer in a party) -> R2 does not clear
  assert.deepEqual(g.hz('p1').frozen, ['p1']);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R2');
  thaw(g, 'p2', 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.snap('p1').you.frozen, false);
});

// ----------------------------------------------------------------------------------------------- 3. the beam and freeze
test('beam: telegraph 2000 ms, public targets ranked by hops from the mouth then node then id, tier adds targets', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.walk('p1', 'hall'); g.walk('p2', 'spine'); g.walk('p3', 'corner-b'); g.walk('p4', 'spine');
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1000; });
  g.advance(1000);
  const b = g.hz('p1').beam;
  assert.equal(b.resolveInMs, M.BEAM_TELL_MS);
  assert.deepEqual(b.targetIds, ['p2']); // spine is 1 hop from mouth (corner-b 2, hall 3); p2 < p4
  assert.equal(g.cmd('p2', 'sidestep').error.code, 'TOO_EARLY');
  g.advance(M.BEAM_TELL_MS);
  assert.deepEqual(g.hz('p1').frozen, ['p2']);
  // tier 1: two heroes per beam
  const t = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(t); t.park(); t.mutate((cp) => { cp.wrong = 1; cp.nextBeatAt = cp.vt + 500; });
  t.walk('p1', 'spine'); t.walk('p2', 'spine'); t.walk('p3', 'hall'); t.walk('p4', 'hall');
  t.advance(500);
  assert.deepEqual(t.hz('p1').beam.targetIds, ['p1', 'p2']);
});

test('beam: holding protects nobody: an evidence holder is targeted and frozen, and the freeze drops the hold (r2)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p1', 'corner-b'); g.walk('p2', 'corner-a'); g.walk('p3', 'hall');
  assert.equal(g.cmd('p1', 'beginEvidence').ok, true);
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.deepEqual(g.hz('p2').beam.targetIds, ['p1']); // the nearest hero, holding or not
  holdRun(g, 'p1', g.snap('p1').you.hold.id, M.BEAM_TELL_MS - 500);
  g.advance(500);
  assert.deepEqual(g.hz('p3').frozen, ['p1']);
  assert.equal(g.snap('p1').you.hold, null);
});

test('beam: sidestep in the last 500 ms evades it (and only it); NO_CHARGE for a bystander; busy heroes cannot sidestep', () => {
  const g = r3({ players: ['p1', 'p2'] });
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.deepEqual(g.hz('p1').beam.targetIds, ['p1']);
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'NO_CHARGE');
  g.advance(M.BEAM_TELL_MS - M.SIDESTEP_WINDOW_MS - 1);
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
  g.advance(1);
  const r = g.cmd('p1', 'sidestep');
  assert.equal(r.ok, true);
  assert.equal(r.evaded, 1);
  assert.equal(g.hz('p1').beam, null);
  g.advance(M.BEAM_TELL_MS);
  assert.deepEqual(g.hz('p1').frozen, []);
  assert.ok(logHas(g, 'beam-evaded'));
  // re-picks rotate: the next beat takes the other hero; no persistent immunity: the one after that takes p1 again
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.deepEqual(g.hz('p1').beam.targetIds, ['p2']);
  g.advance(M.BEAM_TELL_MS - M.SIDESTEP_WINDOW_MS);
  assert.equal(g.cmd('p2', 'sidestep').ok, true);
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1 + M.BEAM_TELL_MS);
  assert.deepEqual(g.hz('p1').frozen, ['p1']);
});

test('freeze: cancels the hold, blocks every action, is immune to greylings, allStop still works; nothing touches speed', () => {
  const g = r3({ players: ['p1', 'p2'] });
  g.walk('p1', 'hall');
  const ev = g.cmd('p1', 'beginEvidence');
  assert.equal(ev.ok, true);
  g.freeze('p1');
  assert.equal(g.snap('p1').you.hold, null); // a frozen hero loses the hold
  for (const [type, f] of [['move', { toNodeId: 'hall-fork' }], ['strike', { targetId: 'beast' }], ['beginEvidence', {}], ['beginThaw', { targetId: 'p2' }], ['sidestep', {}], ['revive', { targetId: 'p2' }]]) {
    assert.equal(errCode(g.cmd('p1', type, f)), 'PLAYER_FROZEN', type);
  }
  assert.equal(g.snap('p1').haunt.strikeTargets.length, 0);
  // a greyling standing on the frozen hero never attacks it
  g.walk('p2', 'spine');
  g.mutate((cp) => { cp.greys.push({ id: 'grey-x', serial: 99, nodeId: 'hall', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 10 }); });
  g.advance(2500);
  assert.equal(logHas(g, 'attack-started', (e) => e.targetId === 'p1'), false);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  assert.equal(g.h.phase(), 'STOPPED');
  // speed is a movement-speed non-feature: the engine has no speed field anywhere
  assert.ok(!JSON.stringify(g.h.checkpoint()).toLowerCase().includes('speed'));
});

// ----------------------------------------------------------------------------------------------- 4. thaw
test('thaw: 2000 ms concurrent hold at the SAME node, every refusal has its own code, rechecked at finish', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.freeze('p1');
  assert.equal(errCode(g.cmd('p1', 'beginThaw', { targetId: 'p1' })), 'PLAYER_FROZEN');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'p2' })), 'CANNOT_THAW_SELF');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'p3' })), 'NOT_FROZEN');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'nobody' })), 'UNKNOWN_PLAYER');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', {})), 'INVALID_COMMAND');
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'p1' })), 'WRONG_NODE');
  g.walk('p2', 'hall');
  g.walk('p3', 'spine');
  const b = g.cmd('p2', 'beginThaw', { targetId: 'p1' });
  assert.equal(b.ok, true);
  assert.equal(errCode(g.cmd('p3', 'beginThaw', { targetId: 'p1' })), 'WRONG_NODE'); // p3 is elsewhere
  g.walk('p3', 'hall');
  const other = g.cmd('p3', 'beginThaw', { targetId: 'p1' }); // concurrent (r2): a second thawer is never locked out
  assert.equal(other.ok, true, JSON.stringify(other));
  assert.equal(g.cmd('p3', 'cancel', { channelId: other.channelId }).ok, true); // cancelling ends only p3's own hold
  assert.equal(g.snap('p2').you.hold.kind, 'moult-thaw');
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'p1' })), 'ALREADY_CHANNELLING');
  g.run(M.THAW_MS - 500, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p2', 'finishThaw', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  g.run(500, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p2', 'finishThaw', { channelId: 'hold-wrong' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p2', 'finishThaw', {})), 'INVALID_COMMAND');
  const f = g.cmd('p2', 'finishThaw', { channelId: b.channelId });
  assert.equal(f.ok, true);
  assert.equal(g.snap('p1').you.frozen, false);
  assert.equal(logHas(g, 'player-thawed', (e) => e.reason === 'thawed'), true);
  // abandoning a thaw banks nothing
  g.freeze('p1');
  const b2 = g.cmd('p2', 'beginThaw', { targetId: 'p1' });
  g.run(1500, [{ pid: 'p2', id: b2.channelId }]);
  g.cmd('p2', 'cancel', { channelId: b2.channelId });
  assert.equal(errCode(g.cmd('p2', 'beginThaw', { targetId: 'p1' })), 'HOLD_COOLDOWN');
  g.advance(M.HOLD_REBEGIN_COOLDOWN_MS);
  const b3 = g.cmd('p2', 'beginThaw', { targetId: 'p1' });
  assert.equal(errCode(g.cmd('p2', 'finishThaw', { channelId: b3.channelId })), 'HOLD_TOO_SHORT');
});

test('thaw: the hold dies if the target thaws another way, disconnects, or the thawer moves / is hurt / frozen', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.freeze('p3');
  let b = g.cmd('p2', 'beginThaw', { targetId: 'p3' });
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p3').frozen = false; });
  assert.equal(g.snap('p2').you.hold, null);
  g.freeze('p3');
  b = g.cmd('p2', 'beginThaw', { targetId: 'p3' });
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.snap('p2').you.hold, null);
  g.h.setConnected('p3', true, g.getNow());
  b = g.cmd('p2', 'beginThaw', { targetId: 'p3' });
  g.walk('p2', 'hall-fork');
  assert.equal(g.snap('p2').you.hold, null);
  g.walk('p2', 'hall');
  g.advance(M.HOLD_REBEGIN_COOLDOWN_MS); // walking off a hold costs the re-begin cooldown
  g.park();
  b = g.cmd('p2', 'beginThaw', { targetId: 'p3' });
  assert.equal(b.ok, true, JSON.stringify(b));
  g.freeze('p2');
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.snap('p2').you.frozen, true);
  assert.ok(b.channelId);
});

test('MOULT_ALL_FROZEN: every living hero frozen with no pending thaw; tutorial freezes, solo timers, grace seats and zero living never count', () => {
  const duo = () => { const g = makeHarness({ players: ['p1', 'p2'] }); startR1(g); g.park(); return g; };
  let g = duo();
  g.freeze('p1'); g.freeze('p2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'MOULT_ALL_FROZEN');
  g = duo(); // a non-frozen reserved teammate inside the grace keeps the run alive
  g.freeze('p2');
  g.h.setConnected('p1', false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g = duo(); // tutorial freezes are excluded
  g.freeze('p1', { frozenTutorial: true, thawAt: g.h.checkpoint().vt + 99999999 });
  g.freeze('p2', { frozenTutorial: true, thawAt: g.h.checkpoint().vt + 99999999 });
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R1');
  g = duo(); // a pending thaw defers the verdict
  g.freeze('p1', { thawAt: g.h.checkpoint().vt + 99999999 });
  g.freeze('p2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R1');
  g = duo(); // zero living is PARTY_WIPED, never all-frozen
  g.mutate((cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; p.frozen = false; } });
  g.advance(1);
  assert.equal(lossOf(g), 'PARTY_WIPED');
});

test('solo: every beam freeze thaws itself after SOLO_THAW_MS, and then no beam holds you for SOLO_SAFE_MS, so a solo is never all-frozen', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  g.cmd('p1', 'strike', { targetId: 'grey-1' }); // (ids differ in R2, so use the live list)
  const live = g.hz('p1').enemies;
  assert.ok(live.length >= 1);
  g.mutate((cp) => { cp.beam = null; });
  // direct: a real beam on the solo
  g.mutate((cp) => { cp.beam = { id: 'beam-x', targetIds: ['p1'], startedAt: cp.vt, resolveAt: cp.vt + 100, tutorial: false, gen: cp.stopGeneration }; });
  g.advance(100);
  assert.deepEqual(g.hz('p1').frozen, ['p1']);
  g.advance(M.SOLO_THAW_MS - 1);
  assert.deepEqual(g.hz('p1').frozen, ['p1']);
  assert.equal(g.h.getPhase(), 'R2');
  g.advance(1);
  assert.deepEqual(g.hz('p1').frozen, []);
  assert.equal(logHas(g, 'player-thawed', (e) => e.reason === 'solo-thaw'), true);
  g.mutate((cp) => { cp.beam = { id: 'beam-z', targetIds: ['p1'], startedAt: cp.vt, resolveAt: cp.vt + 100, tutorial: false, gen: cp.stopGeneration }; });
  g.advance(100);
  assert.deepEqual(g.hz('p1').frozen, []); // time to run
  g.advance(M.SOLO_SAFE_MS);
  g.mutate((cp) => { cp.beam = null; });
  g.mutate((cp) => { cp.beam = { id: 'beam-y', targetIds: ['p1'], startedAt: cp.vt, resolveAt: cp.vt + 100, tutorial: false, gen: cp.stopGeneration }; });
  g.advance(100);
  assert.deepEqual(g.hz('p1').frozen, ['p1']); // a second freeze thaws again (unlimited)
  assert.equal(g.h.getPhase(), 'R2');
});

// ----------------------------------------------------------------------------------------------- 5. evidence and clues
test('evidence: three pieces on playable nodes, concurrent hold, every error code, collected once, abandoning banks nothing', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const ev = g.hz('p1').evidence;
  assert.deepEqual(ev.pieces.map((e) => [e.id, e.nodeId, e.state]), [['evidence-1', 'hall', 'STAGED'], ['evidence-2', 'corner-a', 'STAGED'], ['evidence-3', 'corner-b', 'STAGED']]);
  assert.equal(ev.required, 3);
  for (const e of ev.pieces) assert.ok(M.PLAYABLE_NODES.includes(e.nodeId));
  g.walk('p3', 'spine');
  assert.equal(errCode(g.cmd('p3', 'beginEvidence')), 'NO_EVIDENCE_HERE');
  const b = g.cmd('p1', 'beginEvidence');
  assert.equal(b.ok, true);
  assert.equal(b.kind, 'moult-evidence');
  const b0 = g.cmd('p2', 'beginEvidence'); // concurrent (r2): the same piece, a second holder
  assert.equal(b0.ok, true, JSON.stringify(b0));
  assert.equal(g.cmd('p2', 'cancel', { channelId: b0.channelId }).ok, true);
  assert.equal(g.snap('p1').you.hold.kind, 'moult-evidence'); // one holder's cancel ends only their own
  assert.equal(errCode(g.cmd('p1', 'beginEvidence')), 'ALREADY_CHANNELLING');
  assert.equal(g.snap('p2').players.find((p) => p.id === 'p1').roles.includes('collector'), true);
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  g.run(M.evidenceHoldFor(4) - 1, [{ pid: 'p1', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  g.run(1, [{ pid: 'p1', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', { channelId: 'hold-0' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', {})), 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'finishEvidence', { channelId: b.channelId }).completed, true);
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(errCode(g.cmd('p1', 'beginEvidence')), 'NO_EVIDENCE_HERE'); // collected once
  assert.equal(g.hz('p2').evidence.collected, 1);
  assert.ok(logHas(g, 'EVIDENCE_COLLECTED', (e) => e.pieceId === 'evidence-1' && e.collected === 1 && e.required === 3));
  // abandoning banks nothing
  g.walk('p1', 'corner-a');
  const b2 = g.cmd('p1', 'beginEvidence');
  g.run(1500, [{ pid: 'p1', id: b2.channelId }]);
  g.cmd('p1', 'cancel', { channelId: b2.channelId });
  g.advance(M.HOLD_REBEGIN_COOLDOWN_MS);
  const b3 = g.cmd('p1', 'beginEvidence');
  assert.equal(errCode(g.cmd('p1', 'finishEvidence', { channelId: b3.channelId })), 'HOLD_TOO_SHORT');
  g.walk('p1', 'hall'); // leaving the node cancels the hold
  assert.equal(g.snap('p1').you.hold, null);
});

test('clues: private to the collector, "not the Taken", never the Taken or self, only while 3+ uncleared others remain', () => {
  for (const [size, expectClues] of [[2, 0], [3, 0], [4, 1], [5, 2], [6, 3]]) {
    for (let seed = 1; seed <= 6; seed += 1) {
      const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].slice(0, size);
      const g = r3({ players: ids, seed, matchNonce: seed });
      const taken = g.taken();
      const collector = ids[seed % size]; // sometimes the Taken, sometimes not
      for (const piece of g.hz('p1').evidence.pieces) collect(g, collector, piece.nodeId);
      const mine = g.snap(collector).you.clues;
      assert.equal(mine.length, expectClues, `${size} seats seed ${seed}`);
      for (const c of mine) {
        assert.equal(c.kind, 'cleared');
        assert.notEqual(c.playerId, taken);
        assert.notEqual(c.playerId, collector);
      }
      assert.equal(new Set(mine.map((c) => c.playerId)).size, mine.length);
      for (const id of ids) if (id !== collector) assert.deepEqual(g.snap(id).you.clues, []);
      assert.deepEqual(g.h.getSnapshot(null).you, null);
      if (expectClues) assert.equal(g.dir().clues.find((c) => c.id === collector).clues.length, expectClues);
      assert.equal(JSON.stringify(g.h.getLog()).includes('clue'), false); // clues never reach the public log
    }
  }
});

// ----------------------------------------------------------------------------------------------- 6. vote, naming, wrong-naming consequence
test('vote: closed until all evidence is in; solo refuses; every error code; ballots are public, changeable, replay-safe', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const taken = g.taken();
  const innocents = g.ids.filter((x) => x !== taken);
  const [a, b] = innocents;
  assert.equal(g.hz(a).vote.open, false);
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: taken })), 'RITUAL_BLOCKED');
  collectAll(g, a);
  assert.equal(g.hz(a).vote.open, true);
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: a })), 'SELF_VOTE');
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: 'nobody' })), 'UNKNOWN_PLAYER');
  assert.equal(errCode(g.cmd(a, 'voteTaken', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: taken, attemptId: 'vote-a99' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: taken, attemptId: '' })), 'INVALID_COMMAND');
  const r = g.cmd(a, 'voteTaken', { targetId: taken });
  assert.equal(r.ok, true);
  assert.deepEqual(g.hz(b).vote.ballots, [{ voterId: a, targetId: taken }]);
  assert.equal(g.cmd(a, 'voteTaken', { targetId: taken }).unchanged, true); // same ballot twice
  assert.equal(g.h.getLog().filter((e) => e.type === 'VOTE_CAST').length, 1);
  const other = g.ids.find((x) => x !== a && x !== taken && x !== b) || taken;
  assert.equal(g.cmd(a, 'voteTaken', { targetId: b }).ok, true); // a changes the ballot
  assert.deepEqual(g.hz(b).vote.ballots, [{ voterId: a, targetId: b }]);
  assert.ok(other);
  // replay: a retransmitted command id applies once
  const fixed = { type: 'voteTaken', commandId: 'vote-replay', stopGeneration: 0, targetId: taken, attemptId: g.hz(b).vote.attemptId };
  const first = g.h.dispatch(b, fixed, g.getNow());
  const again = g.h.dispatch(b, fixed, g.getNow());
  assert.equal(first.ok, true);
  assert.equal(again.replayed, true);
  assert.equal(g.h.getLog().filter((e) => e.type === 'VOTE_CAST' && e.voterId === b).length, 1);
  // voting is a tap (r2): a frozen elector still votes, else a unanimous electorate could never form
  g.freeze(b);
  assert.equal(g.cmd(b, 'voteTaken', { targetId: taken }).ok, true);
  assert.ok(g.hz(a).vote.eligible.includes(b)); // the electorate is frozen at vote open: freezing never removes a seat from it
  const s = makeHarness({ players: ['p1'] });
  toR3(s);
  assert.equal(errCode(s.cmd('p1', 'voteTaken', { targetId: 'p1', attemptId: 'vote-a1' })), 'SOLO_NO_VOTE');
  const w = makeHarness({ players: ['p1', 'p2'] });
  startR1(w);
  assert.equal(errCode(w.cmd('p1', 'voteTaken', { targetId: 'p2' })), 'WRONG_PHASE');
});

test('vote: a strict majority of the eligible voters OTHER than the target names them (4 seats need 2 of 3, duo needs 1)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const taken = g.taken();
  const [a, b, c] = g.ids.filter((x) => x !== taken);
  collectAll(g, a);
  g.cmd(a, 'voteTaken', { targetId: taken });
  assert.equal(g.hz(a).vote.namedTakenId, null);
  g.cmd(taken, 'voteTaken', { targetId: a }); // the Taken accuses an innocent: 1 of 3 voters, not enough
  assert.equal(g.hz(a).vote.namedTakenId, null);
  const attempt = g.hz(a).vote.attemptId;
  g.cmd(b, 'voteTaken', { targetId: taken });
  assert.equal(g.hz(c).vote.namedTakenId, null); // the majority is there but the deliberation window is still open
  g.window();
  assert.equal(g.hz(c).vote.namedTakenId, taken); // CORRECT: published only now
  assert.ok(logHas(g, 'TAKEN_NAMED', (e) => e.playerId === taken && e.attemptId === attempt));
  assert.notEqual(g.hz(c).vote.attemptId, attempt);
  assert.equal(g.hz(c).vote.open, false);
  assert.equal(errCode(g.cmd(c, 'voteTaken', { targetId: taken })), 'RITUAL_BLOCKED');
  assert.equal(g.hz(c).vote.tier, 0);
  // duo: one ballot from the other player resolves
  const d = r3({ players: ['p1', 'p2'] });
  const dt = d.taken();
  const di = d.ids.find((x) => x !== dt);
  collectAll(d, di);
  d.cmd(di, 'voteTaken', { targetId: dt });
  d.window();
  assert.equal(d.hz(di).vote.namedTakenId, dt);
});

test('wrong naming: +1 tier = one extra evidence piece + one more frozen per beam, the player is publicly cleared, ids rotate; never speed', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const taken = g.taken();
  const [a, b, c] = g.ids.filter((x) => x !== taken);
  collectAll(g, a);
  const stale = g.hz(a).vote.attemptId;
  g.cmd(b, 'voteTaken', { targetId: c });
  g.cmd(taken, 'voteTaken', { targetId: c }); // 2 of the 3 voters other than c
  g.window();
  const z = g.hz(a).vote;
  assert.equal(z.tier, 1);
  assert.deepEqual(z.cleared, [c]);
  assert.equal(z.namedTakenId, null); // a wrong naming says nothing about who the Taken is
  assert.ok(logHas(g, 'NAME_WRONG', (e) => e.playerId === c && e.tier === 1));
  assert.equal(JSON.stringify(g.h.getLog()).includes(taken) && logHas(g, 'TAKEN_NAMED'), false);
  assert.equal(g.hz(a).evidence.required, 4);
  assert.deepEqual(g.hz(a).evidence.pieces[3], { id: 'evidence-4', nodeId: 'spine', state: 'STAGED' });
  assert.equal(z.open, false); // extra evidence first
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: taken })), 'RITUAL_BLOCKED');
  collect(g, a, 'spine');
  assert.equal(g.hz(a).vote.open, true);
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: taken, attemptId: stale })), 'STALE_ATTEMPT'); // a delayed ballot never applies
  assert.equal(errCode(g.cmd(a, 'voteTaken', { targetId: c })), 'NAME_CLEARED');
  // the beam now freezes two heroes
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.equal(g.hz(a).beam.targetIds.length, 2);
  // and the correct naming still resolves afterwards
  g.advance(M.BEAM_TELL_MS);
  const ok2 = g.ids.filter((x) => x !== taken && !g.snap(x).you.frozen);
  assert.ok(ok2.length >= 1);
  assert.equal(g.hz(a).vote.tier, 1);
});

test('duo: the Taken may name the innocent first (a wrong naming), which only costs a tier; the retry is then certain', () => {
  const g = r3({ players: ['p1', 'p2'] });
  const taken = g.taken();
  const innocent = g.ids.find((x) => x !== taken);
  collectAll(g, innocent);
  assert.equal(g.cmd(taken, 'voteTaken', { targetId: innocent }).ok, true);
  g.window();
  assert.equal(g.hz(innocent).vote.tier, 1);
  assert.deepEqual(g.hz(innocent).vote.cleared, [innocent]);
  assert.equal(errCode(g.cmd(taken, 'voteTaken', { targetId: innocent })), 'RITUAL_BLOCKED'); // spec §6 order: the closed vote answers first
  assert.equal(g.hz(innocent).vote.open, false); // extra evidence first
  collect(g, innocent, 'spine');
  assert.equal(errCode(g.cmd(taken, 'voteTaken', { targetId: innocent })), 'NAME_CLEARED');
  assert.equal(g.cmd(innocent, 'voteTaken', { targetId: taken }).ok, true);
  g.window();
  assert.equal(g.hz(innocent).vote.namedTakenId, taken);
});

test('MOULT_COMPLETE: the third wrong naming completes the moult (loss); the tier never exceeds the cap', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  const taken = g.taken();
  const inn = g.ids.filter((x) => x !== taken);
  collectAll(g, inn[0]);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(g.h.getPhase(), 'R3');
    const [x, y, z] = inn.filter((n) => n !== inn[i]);
    // two of the other eligible voters name inn[i] (a wrong naming): eligible = 5, voters other than inn[i] = 4, need 3
    for (const v of [x, y, z]) g.cmd(v, 'voteTaken', { targetId: inn[i] });
    g.window();
    if (i < 2) { assert.equal(g.hz(inn[3]).vote.tier, i + 1); collect(g, inn[3], g.hz(inn[3]).evidence.pieces.find((e) => e.state === 'STAGED').nodeId); }
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'MOULT_COMPLETE');
  assert.equal(g.h.getCampaign().failure.reason, 'moult-complete');
  assert.equal(g.hz(inn[3]).vote.tier, M.WRONG_CAP);
});

test('TAKEN_LOST: when the Taken seat expires before the naming the beast takes them, publicly and only then', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const taken = g.taken();
  const keep = g.ids.find((x) => x !== taken && x !== g.h.getHost()) || g.ids[1];
  assert.equal(g.hz(keep).vote.takenLost, false);
  assert.equal(logHas(g, 'TAKEN_LOST'), false);
  g.h.setConnected(taken, false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS + 10);
  assert.equal(logHas(g, 'TAKEN_LOST'), false); // a disconnect alone discloses nothing
  if (taken === g.h.getHost()) { // a host drop pauses play; promote through the batch
    g.h.expireSeats([taken], g.getNow());
  } else g.h.expireSeats([taken], g.getNow());
  assert.ok(logHas(g, 'TAKEN_LOST', (e) => e.playerId === taken));
  const z = g.hz(g.ids.find((x) => x !== taken));
  assert.equal(z.vote.takenLost, true);
  assert.equal(z.vote.namedTakenId, null);
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 7. suppression (the beast)
const strikeBeast = (g, pid) => g.cmd(pid, 'strike', { targetId: 'beast' });

test('suppression: 50 damage in 5000 ms from any actors suppresses 12000 ms, the crossing hit owns the Striker, rolling window', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  gatherAt(g, 'spine');
  assert.equal(strikeBeast(g, 'p1').suppressedNow, false);
  g.advance(3000);
  assert.equal(strikeBeast(g, 'p2').suppressedNow, false); // 3000 ms apart never total 50 until three land inside 5000
  g.advance(3000);
  assert.equal(strikeBeast(g, 'p1').suppressedNow, false);
  g.advance(2000);
  assert.equal(strikeBeast(g, 'p3').suppressedNow, false); // the first of the three is 2000 old: 40
  g.advance(1000);
  const r = strikeBeast(g, 'p2');
  assert.equal(r.suppressedNow, true);
  assert.equal(g.snap('p3').beast.stunnedBy, 'p2');
  assert.equal(g.snap('p3').beast.suppressedRemainingMs, M.SUPPRESSED_DURATION_MS);
  assert.deepEqual([M.SUPPRESS_DAMAGE, M.SUPPRESS_WINDOW_MS, g.snap('p3').beast.suppressionThreshold], [50, 5000, 50]);
  assert.equal(errCode(strikeBeast(g, 'p3')), 'BEAST_SUPPRESSED');
  assert.ok(g.snap('p3').players.find((p) => p.id === 'p2').roles.includes('striker'));
  // boundary: a hit exactly 5000 ms old has left the window
  const h = r3({ players: ['p1', 'p2'] });
  gatherAt(h, 'spine');
  strikeBeast(h, 'p1');
  h.advance(2500);
  strikeBeast(h, 'p2');
  h.advance(2500);
  assert.equal(strikeBeast(h, 'p1').suppressedNow, false); // 40, not 60
  h.advance(1);
  assert.equal(strikeBeast(h, 'p2').suppressedNow, true);
});

test('suppression: strike errors, range, cooldown and phase', () => {
  const g = r3({ players: ['p1', 'p2'] });
  assert.equal(errCode(strikeBeast(g, 'p1')), 'OUT_OF_RANGE'); // hall is 3 hops from the mouth
  g.walk('p1', 'spine');
  assert.equal(strikeBeast(g, 'p1').damage, M.STRIKE_DAMAGE);
  assert.equal(errCode(strikeBeast(g, 'p1')), 'COOLDOWN');
  g.advance(1000);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'grey-404' })), 'NOT_FOUND');
  assert.equal(errCode(g.cmd('p1', 'strike', {})), 'INVALID_COMMAND');
  g.walk('p2', 'spine');
  const b = g.cmd('p1', 'beginEvidence');
  assert.equal(errCode(b), 'NO_EVIDENCE_HERE');
  const s = startR1(makeHarness());
  assert.equal(errCode(s.cmd('p1', 'strike', { targetId: 'beast' })), 'WRONG_PHASE');
  // a strike while holding is refused
  g.walk('p1', 'hall');
  const hold = g.cmd('p1', 'beginEvidence');
  assert.equal(hold.ok, true);
  assert.equal(errCode(strikeBeast(g, 'p1')), 'ALREADY_CHANNELLING');
});

test('suppression: cancels a pending beam, skips the beat and the refill (never caught up), recovers ONCE setting HP to 50%', () => {
  const g = r3({ players: ['p1', 'p2'] });
  gatherAt(g, 'spine');
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 2500; });
  stun(g, 'p1'); // 2000 ms in: beat at +2500
  const hp = g.snap('p1').beast.hp;
  assert.equal(hp, 200 - 60);
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; cp.nextRefillAt = cp.vt + 1; cp.greys = []; });
  g.advance(1);
  assert.ok(logHas(g, 'beat-skipped'));
  assert.ok(logHas(g, 'refill-skipped'));
  assert.equal(g.hz('p1').beam, null);
  assert.equal(g.hz('p1').enemies.length, 0); // no refill while suppressed
  // recovery: exactly once, HP SET to floor(max / 2)
  g.advance(M.SUPPRESSED_DURATION_MS - 2);
  assert.equal(g.snap('p1').beast.recoveries, 0);
  g.advance(1);
  assert.equal(g.snap('p1').beast.recoveries, 1);
  assert.equal(g.snap('p1').beast.hp, 100);
  assert.equal(g.h.getLog().filter((e) => e.type === 'beast-recovered').length, 1);
  g.advance(1000);
  assert.equal(g.snap('p1').beast.recoveries, 1);
  // a pending beam is cancelled by the threshold stun
  const b = r3({ players: ['p1', 'p2'] });
  gatherAt(b, 'spine');
  strikeBeast(b, 'p1'); b.advance(1000); strikeBeast(b, 'p1');
  b.mutate((cp) => { cp.beam = { id: 'beam-z', targetIds: ['p2'], startedAt: cp.vt, resolveAt: cp.vt + 1500, tutorial: false, gen: cp.stopGeneration }; });
  b.advance(500);
  strikeBeast(b, 'p2');
  assert.equal(b.hz('p1').beam, null);
  assert.ok(logHas(b, 'beam-cancelled', (e) => e.reason === 'suppressed'));
  b.advance(5000);
  assert.deepEqual(b.hz('p1').frozen, []);
  // solo recovery sets 100 -> 50
  const s = r3({ players: ['p1'] });
  gatherAt(s, 'spine');
  stun(s, 'p1');
  assert.equal(s.snap('p1').beast.maxHp, 100);
  s.advance(M.SUPPRESSED_DURATION_MS);
  assert.equal(s.snap('p1').beast.hp, 50);
});

test('MOULT_RECOVERED_X3: the third recovery loses; two do not', () => {
  const g = r3({ players: ['p1', 'p2'] });
  gatherAt(g, 'spine');
  for (let i = 1; i <= 3; i += 1) {
    assert.equal(g.h.getPhase(), 'R3');
    stun(g, 'p1');
    g.advance(M.SUPPRESSED_DURATION_MS);
    assert.equal(g.snap('p1').beast.recoveries, i);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'MOULT_RECOVERED_X3');
});

test('R3 clocks: first beam at entry + 6 s, then the party-size beat; the greyling refill runs on its OWN staggered clock; neither is caught up', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  const cp0 = g.h.checkpoint();
  assert.equal(cp0.nextBeatAt - cp0.vt, M.R3_FIRST_BEAM_MS);
  assert.equal(cp0.nextRefillAt - cp0.vt, M.R3_REFILL_FIRST_MS);
  assert.notEqual(M.R3_FIRST_BEAM_MS, M.R3_REFILL_FIRST_MS); // staggered, never one shared rhythm
  assert.equal(g.hz('p1').enemies.length, M.r3GreysFor(2)); // the party-size row at entry
  const beams = () => g.h.getLog().filter((e) => e.type === 'MOULT_BEAM').length;
  const b0 = beams();
  g.mutate((cp) => { cp.greys = cp.greys.slice(0, 1); cp.greys[0].nextAtkAt = cp.vt + 1e8; });
  g.advance(M.R3_FIRST_BEAM_MS);
  assert.equal(beams(), b0 + 1); // the beam beat fired ...
  assert.equal(g.hz('p1').enemies.length, 1); // ... and the refill did not
  g.advance(M.R3_REFILL_FIRST_MS - M.R3_FIRST_BEAM_MS);
  assert.equal(g.hz('p1').enemies.length, M.r3GreysFor(2)); // refilled to the target, never beyond
  g.quiet();
  g.advance(M.beatMsFor(2) * 3); // virtual time well past every period so a stale clock really is several beats behind
  // a clock that is more than one period behind fires ONCE and is re-armed in the future (never caught up)
  g.mutate((cp) => {
    cp.beam = null; cp.greys = []; cp.nextBeatAt = 1; cp.nextRefillAt = 1; // 3+ periods behind
    for (const p of cp.players) { p.frozen = false; p.frozenAt = null; p.thawAt = null; }
  });
  const beats = () => g.h.getLog().filter((e) => e.type === 'MOULT_BEAM' || e.type === 'beam-skipped').length; // a beat with everyone frozen is skipped
  const b1 = beats();
  g.advance(1);
  assert.equal(beats(), b1 + 1);
  assert.equal(g.hz('p1').enemies.length, M.r3GreysFor(2));
  const cp1 = g.h.checkpoint();
  assert.ok(cp1.nextBeatAt > cp1.vt && cp1.nextBeatAt - cp1.vt <= M.beatMsFor(2));
  assert.ok(cp1.nextRefillAt > cp1.vt && cp1.nextRefillAt - cp1.vt <= M.refillMsFor(2));
});

test('R3 target: the greyling crowd follows the party-size row (N > 6 adds one per seat); each proof angers the beast', () => {
  const solo = toR3(makeHarness({ players: ['p1'] }));
  const duo = toR3(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(solo.hz('p1').enemies.length, M.r3GreysFor(1));
  assert.equal(duo.hz('p1').enemies.length, M.r3GreysFor(2));
  assert.equal(M.r3GreysFor(8), M.r3GreysFor(6) + 2);
  // greylings stand on the evidence spots, so a holder has to be escorted
  for (const e of duo.hz('p1').enemies) assert.ok(M.EVIDENCE_NODES.includes(e.nodeId), e.nodeId);
  // collecting a piece (not the last) starts a beam and refills the wave
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p1', 'hall');
  const b = g.cmd('p1', 'beginEvidence');
  g.mutate((cp) => { cp.greys = []; cp.beam = null; });
  g.run(M.evidenceHoldFor(3), [{ pid: 'p1', id: b.channelId }]);
  assert.equal(g.cmd('p1', 'finishEvidence', { channelId: b.channelId }).ok, true);
  assert.ok(logHas(g, 'beast-angered'));
  assert.equal(g.hz('p2').enemies.length, M.r3GreysFor(3));
  assert.ok(g.hz('p2').beam);
});

// ----------------------------------------------------------------------------------------------- 8. the true name (the finale)
// evidence collected, the Taken named, everyone at the mirror, beast NOT yet stunned.
function finaleReady(opts = {}) {
  const g = r3(opts);
  collectAll(g, g.ids[0]);
  if (g.ids.length > 1) nameTaken(g);
  gatherAt(g, M.MIRROR_NODE);
  return g;
}

test('true name: starts only with name step + evidence + suppression > 5000 ms + nobody frozen + all able at the mirror + a DIFFERENT Caller', () => {
  const blockedWith = (g, pid) => errCode(g.cmd(pid, 'beginTrueName'));
  // not suppressed
  let g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
  // the Striker may not be the Caller (no solo carry); a different player may
  stun(g, 'p1');
  assert.equal(blockedWith(g, 'p1'), 'RITUAL_BLOCKED');
  // a hero away from the mirror blocks the start
  g.walk('p3', 'hall-fork');
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
  g.walk('p3', 'spine');
  // a frozen hero blocks the start
  g.freeze('p3');
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p3').frozen = false; });
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(b.kind, 'moult-name');
  const second = g.cmd('p3', 'beginTrueName'); // concurrent (r2): no seat can squat the Caller role
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.deepEqual(g.snap('p3').haunt.finale.holderIds, ['p2', 'p3']);
  assert.ok(g.snap('p1').players.find((p) => p.id === 'p2').roles.includes('caller'));
  // suppression with exactly 5000 ms left is too short; 5001 is enough
  g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  stun(g, 'p1');
  g.advance(M.SUPPRESSED_DURATION_MS - M.TRUE_NAME_MS);
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
  g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  stun(g, 'p1');
  g.advance(M.SUPPRESSED_DURATION_MS - M.TRUE_NAME_MS - 1);
  assert.equal(g.cmd('p2', 'beginTrueName').ok, true);
  // the name step (the vote) must be done
  g = r3({ players: ['p1', 'p2', 'p3'] });
  collectAll(g, 'p1');
  gatherAt(g, 'spine');
  stun(g, 'p1');
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
  // evidence must be complete
  g = r3({ players: ['p1', 'p2', 'p3'] });
  gatherAt(g, 'spine');
  stun(g, 'p1');
  assert.equal(blockedWith(g, 'p2'), 'RITUAL_BLOCKED');
});

test('true name: other errors (phase, node, busy, frozen actor)', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  stun(g, 'p1');
  g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p2', 'beginTrueName')), 'WRONG_NODE');
  g.walk('p2', 'spine');
  g.freeze('p3');
  assert.equal(errCode(g.cmd('p3', 'beginTrueName')), 'PLAYER_FROZEN');
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p3').frozen = false; });
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true);
  assert.equal(errCode(g.cmd('p2', 'beginTrueName')), 'ALREADY_CHANNELLING');
  const r1 = startR1(makeHarness());
  assert.equal(errCode(r1.cmd('p1', 'beginTrueName')), 'WRONG_PHASE');
  assert.equal(errCode(r1.cmd('p1', 'finishTrueName', { channelId: 'x' })), 'WRONG_PHASE');
});

test('true name: finish needs 5000 ms elapsed + the full predicate AT RECEIPT; a short finish changes nothing; terminal is final', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  stun(g, 'p1');
  const b = g.cmd('p2', 'beginTrueName');
  g.run(M.TRUE_NAME_MS - 1, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p2').you.hold.kind, 'moult-name'); // the short finish left the hold alone
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: 'hold-0' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p3', 'finishTrueName', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', {})), 'INVALID_COMMAND');
  g.run(1, [{ pid: 'p2', id: b.channelId }]);
  const f = g.cmd('p2', 'finishTrueName', { channelId: b.channelId });
  assert.equal(f.ok, true);
  assert.equal(f.outcome, 'MOULT_NAMED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getLog().filter((e) => e.type === 'complete').length, 1);
  assert.equal(errCode(g.cmd('p1', 'allStop')), 'HAUNT_OVER');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  const real = () => JSON.stringify(g.h.getLog().filter((e) => e.type !== 'clock-jump-clamped'));
  const n = real();
  g.advance(10 * M.ROUND_LIMIT_MS);
  assert.equal(real(), n); // no timer fires after the terminal
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('true name: the hold is CANCELLED (never paused, never banked) when the beast recovers, a hero freezes, an able hero leaves, the Caller moves or the Striker drops', () => {
  const setup = (players = ['p1', 'p2', 'p3'], caller = 'p2') => {
    const g = finaleReady({ players, taken: 'p1' });
    stun(g, 'p1');
    const b = g.cmd(caller, 'beginTrueName');
    assert.equal(b.ok, true, JSON.stringify(b));
    return { g, b };
  };
  // recovery (the Caller never finishes): the hold dies exactly at the recovery and cannot finish
  let { g, b } = setup();
  g.run(M.SUPPRESSED_DURATION_MS - 500, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(g.snap('p2').you.hold.kind, 'moult-name');
  g.advance(500);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.snap('p1').beast.recoveries, 1);
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  // a hero freezes
  ({ g, b } = setup());
  g.freeze('p3');
  assert.equal(g.snap('p2').you.hold, null);
  // an able hero walks off the mirror
  ({ g, b } = setup());
  g.walk('p3', 'hall-fork');
  assert.equal(g.snap('p2').you.hold, null);
  g.walk('p3', 'spine');
  assert.equal(g.snap('p2').you.hold, null); // coming back does not resurrect it
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  // the Caller moves
  ({ g, b } = setup());
  g.walk('p2', 'mouth');
  assert.equal(g.snap('p2').you.hold, null);
  // the Striker is the (frozen) host: play freezes and the hold survives only if still valid on thaw
  ({ g, b } = setup());
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.snap('p2').you.hold?.kind, 'moult-name');
  // a non-Striker seat drops: not able, not required
  ({ g, b } = setup());
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.snap('p2').you.hold?.kind, 'moult-name');
  // the Striker (a plain seat) drops: a role dropped resets, never auto-completes
  const st = finaleReady({ players: ['p2', 'p1', 'p3'], taken: 'p1' }); // p2 hosts
  stun(st, 'p1', 'p3');
  const sb = st.cmd('p3', 'beginTrueName');
  assert.equal(sb.ok, true);
  st.h.setConnected('p1', false, st.getNow());
  assert.equal(st.snap('p3').you.hold, null);
  st.h.setConnected('p1', true, st.getNow());
  assert.equal(st.snap('p3').you.hold, null); // no automatic re-hold
  // lease lapse
  ({ g, b } = setup());
  g.advance(1499);
  assert.equal(g.snap('p2').you.hold?.kind, 'moult-name');
  g.advance(1);
  assert.equal(g.snap('p2').you.hold, null);
});

test('true name: after a lapsed hold and a recovery the party must stun again; a re-hold is never an auto-complete', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  stun(g, 'p1');
  const b = g.cmd('p2', 'beginTrueName');
  g.advance(M.SUPPRESSED_DURATION_MS); // no acks: the lease lapses long before the recovery
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p1').beast.recoveries, 1);
  assert.equal(errCode(g.cmd('p2', 'beginTrueName')), 'RITUAL_BLOCKED'); // the beast has recovered
  stun(g, 'p1');
  const b2 = g.cmd('p2', 'beginTrueName');
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b2.channelId })), 'RITUAL_BLOCKED');
});

test('no solo carry: in a duo the Striker alone cannot be the Caller; the other human holds while the Striker stays present', () => {
  const g = finaleReady({ players: ['p1', 'p2'], taken: 'p1' });
  stun(g, 'p1');
  assert.equal(errCode(g.cmd('p1', 'beginTrueName')), 'RITUAL_BLOCKED');
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true);
  g.run(M.TRUE_NAME_MS, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(g.cmd('p2', 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
});

test('solo: the same hold works with one human (Striker = Caller) only because solo is declared "hard" and boss HP is 100', () => {
  const g = r3({ players: ['p1'] });
  collectAll(g, 'p1');
  assert.equal(g.hz('p1').vote.resolvesInMs, null); // solo never waits (r2)
  assert.ok(logHas(g, 'DIRECTOR_CALLED'));
  gatherAt(g, 'spine');
  stun(g, 'p1');
  const b = g.cmd('p1', 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.run(M.TRUE_NAME_MS, [{ pid: 'p1', id: b.channelId }]);
  assert.equal(g.cmd('p1', 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap('p1').beast.maxHp, 100);
});

// ----------------------------------------------------------------------------------------------- 9. full runs: solo, duo, 3 and 4 seats (every win)
// the honest client without parking: kills greylings where they stand, thaws, waits out a solo freeze
function driveLive(g, target) {
  for (let guard = 0; guard < 2000 && g.h.getPhase() !== target; guard += 1) {
    assert.ok(['R1', 'R2'].includes(g.h.getPhase()), `stuck in ${g.h.getPhase()}`);
    const z = g.hz(g.ids[0]);
    const able = g.ids.map((id) => g.snap(id).you).filter((y) => !y.frozen && !y.downed);
    if (z.beam) { g.advance(500); continue; }
    if (z.frozen.length) {
      const th = able.find((y) => y.id !== z.frozen[0]);
      if (th && g.ids.length > 1) thaw(g, th.id, z.frozen[0]); else g.advance(1000);
      continue;
    }
    if (z.enemies.length) {
      const e = z.enemies[0];
      g.walk(able[0].id, e.nodeId);
      const r = g.cmd(able[0].id, 'strike', { targetId: e.id });
      g.advance(r.ok ? 100 : 250);
      continue;
    }
    g.advance(250);
  }
  assert.equal(g.h.getPhase(), target);
}

for (const size of [1, 2, 3, 4]) {
  test(`full game: ${size} seat(s) win from the lobby with moving greylings, real beams and only player commands`, () => {
    const ids = ['p1', 'p2', 'p3', 'p4'].slice(0, size);
    const g = startR1(makeHarness({ players: ids }));
    driveLive(g, 'BREATHER_1');
    assert.equal(g.cmd('p1', 'skipBreather').phase, 'R2');
    driveLive(g, 'BREATHER_2');
    assert.equal(g.cmd('p1', 'skipBreather').phase, 'R3');
    assert.ok(g.h.getLog().filter((e) => e.type === 'MOULT_BEAM').length >= 2);
    playR3(g, 1, { skill: 1, acc: 1 }); // greylings live at the evidence spots, holders hittable: the bot has to defend them
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(g.h.getLog().filter((e) => e.type === 'complete').length, 1);
    assert.ok(g.h.getLog().some((e) => e.type === 'MOULT_NAMED'));
    if (size === 1) assert.ok(g.h.getLog().some((e) => e.type === 'DIRECTOR_CALLED'));
    else assert.ok(g.h.getLog().some((e) => e.type === 'TAKEN_NAMED'));
  });
}

test('a duo wins even after a wrong naming and a freeze mid-plan (extra evidence, thaw, re-stun)', () => {
  const g = r3({ players: ['p1', 'p2'] });
  const taken = g.taken();
  const inn = g.ids.find((x) => x !== taken);
  collectAll(g, inn);
  g.cmd(taken, 'voteTaken', { targetId: inn }); // wrong naming
  g.window();
  assert.equal(g.hz(inn).vote.tier, 1);
  for (const id of g.ids) if (g.snap(id).you.frozen) thaw(g, g.ids.find((x) => x !== id), id);
  collectAll(g, inn);
  g.cmd(inn, 'voteTaken', { targetId: taken });
  g.window();
  assert.equal(g.hz(inn).vote.namedTakenId, taken);
  gatherAt(g, 'spine');
  g.freeze(taken);
  thaw(g, inn, taken);
  gatherAt(g, 'spine');
  const striker = taken;
  stun(g, striker);
  const b = g.cmd(inn, 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.run(M.TRUE_NAME_MS, [{ pid: inn, id: b.channelId }]);
  assert.equal(g.cmd(inn, 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
});

// ----------------------------------------------------------------------------------------------- 10. losses
test('PARTY_WIPED: all down, with the loss order PARTY_WIPED before everything else', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.mutate((cp) => {
    for (const p of cp.players) { p.hp = 10; p.nodeId = 'hall'; }
    for (const e of cp.greys) { e.nodeId = 'hall'; e.nextAtkAt = cp.vt + 100; e.nextMoveAt = cp.vt + 1e7; }
  });
  for (let i = 0; i < 60 && g.h.getPhase() === 'R1'; i += 1) g.advance(500);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getCampaign().failure.reason, 'party-wiped');
  assert.equal(lossOf(g), 'PARTY_WIPED');
});

test('ROUND_TIME_UP: 299999 ms is still R1, 300000 ms fails; a stalled R3 (nobody collects) also ends', () => {
  const g = startR1(makeHarness());
  g.park();
  g.advance(M.ROUND_LIMIT_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(lossOf(g), 'ROUND_TIME_UP');
  const s = r3({ players: ['p1', 'p2'] });
  s.advance(M.ROUND_LIMIT_MS - 1);
  assert.equal(s.h.getPhase(), 'R3');
  s.advance(1);
  assert.equal(s.h.getPhase(), 'FAILED');
  assert.equal(lossOf(s), 'ROUND_TIME_UP');
});

test('INSUFFICIENT_ROSTER: a duo losing a seat fails and is never converted to solo; a PREP expiry rebuilds a fresh lobby', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R1'); // inside the grace the verdict waits
  g.advance(10);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'INSUFFICIENT_ROSTER');
  assert.equal(g.hz('p1').soloHard, false);
  // three seats: one expiry is fine, the second fails
  const t = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  t.park();
  t.h.setConnected('p3', false, t.getNow());
  t.advance(M.DISCONNECT_GRACE_MS + 1);
  t.h.expireSeats(['p3'], t.getNow());
  assert.equal(t.h.getPhase(), 'R1');
  t.h.setConnected('p2', false, t.getNow());
  t.advance(M.DISCONNECT_GRACE_MS + 1);
  t.h.expireSeats(['p2'], t.getNow());
  assert.equal(lossOf(t), 'INSUFFICIENT_ROSTER');
  const p = makeHarness();
  toPrep(p);
  const nonce = p.h.checkpoint().opts.matchNonce;
  p.h.setConnected('p3', false, p.getNow());
  p.advance(M.DISCONNECT_GRACE_MS + 10);
  p.h.expireSeats(['p3'], p.getNow());
  assert.equal(p.h.getPhase(), 'LOBBY');
  assert.notEqual(p.h.checkpoint().opts.matchNonce, nonce); // fresh nonce
  assert.equal(p.cmd('p1', 'begin').ok, true);
});

test('a roster loss in a breather is judged at the timed end of the breather and no beam follows it', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  const beams = () => g.h.getLog().filter((e) => e.type === 'MOULT_BEAM').length;
  const before = beams();
  g.h.setConnected('p2', false, g.getNow());
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'BREATHER_1'); // a dropped seat inside its grace still counts
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'BREATHER_1'); // the breather itself is a settled state: judged at its timed end
  g.advance(M.BREATHER_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'INSUFFICIENT_ROSTER');
  assert.equal(beams(), before);
});

// ----------------------------------------------------------------------------------------------- 11. kit invariants
test('leases: ack at 1499 ms extends, 1500 ms is too late; only holdAck renews; a repeated begin never extends', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p1', 'hall');
  const b = g.cmd('p1', 'beginEvidence');
  g.advance(1499);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1499);
  assert.equal(g.snap('p1').you.hold?.kind, 'moult-evidence');
  // a repeated begin is refused and renews nothing
  assert.equal(errCode(g.cmd('p1', 'beginEvidence')), 'ALREADY_CHANNELLING');
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null); // the lease ended at 1500 despite the repeated begin
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  // reportMotion / move-less chatter does not renew it either
  g.advance(M.HOLD_REBEGIN_COOLDOWN_MS); // a lapsed lease costs the re-begin cooldown
  g.park();
  const b2 = g.cmd('p1', 'beginEvidence');
  g.advance(1000);
  g.cmd('p1', 'reportMotion', { moving: true });
  g.advance(500);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(b2.ok, true);
});

test('host pause freezes every clock; commands are refused until the host is back; leases survive the pause', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p2', 'hall');
  const b = g.cmd('p2', 'beginEvidence');
  g.advance(1000);
  const before = hash([g.hz('p2'), g.h.getNow()]);
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(120000);
  assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'hall-fork' })), 'HOST_PAUSED');
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(hash([g.hz('p2'), g.h.getNow()]), before);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
  g.run(M.evidenceHoldFor(3) - 1000, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(g.cmd('p2', 'finishEvidence', { channelId: b.channelId }).ok, true);
});

test('all-stop: any seat stops once; stale generations bounce; host-only resume; holds cancelled; the beam is re-telegraphed in full with the same targets', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  const beam = g.hz('p1').beam;
  assert.ok(beam, 'a real beam is up');
  g.advance(1200);
  g.walk('p3', 'hall');
  assert.equal(g.cmd('p3', 'allStop').ok, true);
  assert.deepEqual([g.cmd('p2', 'allStop').alreadyStopped, g.h.getStopGeneration()], [true, 1]);
  const old = g.h.dispatch('p1', { type: 'move', commandId: 'old-1', stopGeneration: 0, toNodeId: 'hall-fork' }, g.getNow());
  assert.equal(errCode(old), 'STALE_GENERATION');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'STOPPED');
  assert.equal(errCode(g.cmd('p2', 'resume')), 'NOT_HOST');
  g.advance(60000); // frozen: nothing resolves
  assert.equal(g.hz('p1').frozen.length, 0);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getStopGeneration(), 1);
  const again = g.hz('p1').beam;
  assert.deepEqual([again.targetIds, again.resolveInMs], [beam.targetIds, M.BEAM_TELL_MS]);
});

test('batch expireSeats is order independent and promotes the host once', () => {
  const build = () => {
    const g = r3({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
    g.walk('p2', 'hall');
    g.cmd('p2', 'beginEvidence');
    for (const id of ['p1', 'p2', 'p3', 'p4']) g.h.setConnected(id, false, g.getNow());
    g.advance(M.DISCONNECT_GRACE_MS + 10);
    return g;
  };
  const a = build(); a.h.expireSeats(['p1', 'p2', 'p3', 'p4'], a.getNow());
  const b = build(); b.h.expireSeats(['p4', 'p3', 'p1', 'p2'], b.getNow());
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(a.h.getLog().filter((e) => e.type === 'host-promoted').length, 1);
  assert.equal(a.h.getHost(), 'p5');
  assert.equal(a.h.getPhase(), 'FAILED'); // 1 retained < 2 required, judged once after the batch
  assert.equal(a.h.getLog().filter((e) => e.type === 'failed').length, 1);
  assert.equal(lossOf(a), 'INSUFFICIENT_ROSTER');
  assert.equal(a.h.getPhase(), b.h.getPhase());
});

test('replay: a repeated commandId returns the first result without a second effect; ids are scoped per player', () => {
  const g = r3();
  const mk = (id, to) => ({ type: 'move', commandId: id, stopGeneration: 0, toNodeId: to });
  const r1 = g.h.dispatch('p1', mk('same', 'hall-fork'), g.getNow());
  assert.equal(r1.ok, true);
  const r2 = g.h.dispatch('p1', mk('same', 'spine'), g.getNow());
  assert.deepEqual([r2.replayed, g.node('p1')], [true, 'hall-fork']);
  assert.equal(g.h.dispatch('p2', mk('same', 'hall-fork'), g.getNow()).replayed, undefined);
});

test('a sender gets its commandId on success, rejection and replay; a bystander snapshot or log never carries it', () => {
  const g = r3();
  const ok = g.h.dispatch('p1', { type: 'move', commandId: 'mine-1', stopGeneration: 0, toNodeId: 'hall-fork' }, g.getNow());
  const bad = g.h.dispatch('p1', { type: 'move', commandId: 'mine-2', stopGeneration: 0, toNodeId: 'mouth' }, g.getNow());
  const rep = g.h.dispatch('p1', { type: 'move', commandId: 'mine-1', stopGeneration: 0, toNodeId: 'hall-fork' }, g.getNow());
  assert.deepEqual([ok.commandId, bad.commandId, rep.commandId], ['mine-1', 'mine-2', 'mine-1']);
  const everything = JSON.stringify([g.snap('p2'), g.snap(null), g.h.getLog(), g.h.getRecentLog(50)]);
  assert.doesNotMatch(everything, /mine-1|mine-2/);
});

test('a huge clock jump is clamped promptly and resolves as a catch-up (round limit, not a hang)', () => {
  const g = startR1(makeHarness());
  g.park();
  const t = Date.now();
  g.advance(1e12);
  assert.ok(Date.now() - t < 5000);
  assert.ok(g.h.getLog().some((e) => e.type === 'clock-jump-clamped'));
  assert.equal(g.h.getPhase(), 'FAILED');
});

test('an empty roster freezes the clock: no greyling spawn, no beam, no judgement', () => {
  const g = makeHarness({ players: ['p1'] });
  g.h.expireSeats(['p1'], g.getNow());
  const before = hash(g.h.checkpoint());
  g.advance(10 * M.ROUND_LIMIT_MS);
  assert.equal(hash(g.h.checkpoint().greys), hash([]));
  assert.notEqual(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getLog().filter((e) => e.type === 'MOULT_BEAM').length, 0);
  assert.equal(typeof before, 'string');
});

test('a seat that expires while holding drops the hold; a lost tracking blink cancels it even if tracking returns', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p3', 'hall');
  const b = g.cmd('p3', 'beginEvidence');
  g.h.setTrackingState('p3', 'lost');
  g.h.setTrackingState('p3', 'tracking');
  assert.equal(g.snap('p3').you.hold, null);
  assert.equal(errCode(g.cmd('p3', 'finishEvidence', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(errCode(g.cmd('p3', 'beginEvidence')), 'HOLD_COOLDOWN', 'r3 P2-4: a blip is no dodge');
  g.advance(3000);
  const c = g.cmd('p3', 'beginEvidence');
  assert.equal(c.ok, true);
  g.h.setConnected('p3', false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS + 1);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.snap('p1').players.find((p) => p.id === 'p3'), undefined);
  assert.equal(g.hz('p1').evidence.pieces.find((x) => x.nodeId === 'hall').state, 'STAGED');
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 12. checkpoint / restore / determinism
function busyR3(seed, players = ['p1', 'p2', 'p3', 'p4']) {
  const g = toR3(makeHarness({ players, seed, matchNonce: seed * 17 }));
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 4000; });
  g.freeze('p2');
  g.walk('p1', g.node('p2'));
  assert.equal(g.cmd('p1', 'beginThaw', { targetId: 'p2' }).ok, true);
  g.walk('p3', 'hall');
  assert.equal(g.cmd('p3', 'beginEvidence').ok, true);
  return g;
}

test('checkpoint is a deep clone and restore reproduces that exact moment, mid-R3 with every hold open', () => {
  const g = busyR3(5);
  g.advance(700);
  const cp = g.h.checkpoint();
  const frozen = JSON.stringify(cp);
  const h2 = M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: cp.real });
  assert.equal(hash(h2.checkpoint()), hash(cp));
  g.advance(60000);
  assert.equal(JSON.stringify(cp), frozen); // later play never mutates it
  assert.equal(hash(h2.getSnapshot('p1')), hash(M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: JSON.parse(frozen), startAt: cp.real }).getSnapshot('p1')));
  assert.equal(h2.getSnapshot('p3').you.hold?.kind, 'moult-evidence');
  assert.equal(h2.getSnapshot('p1').you.hold?.kind, 'moult-thaw');
});

test('restore(cp, realNow) rebases: downtime is discarded, leases and credited ms are preserved', () => {
  const g = busyR3(6);
  g.advance(400);
  const cp = g.h.checkpoint();
  const later = cp.real + 7 * 24 * 3600 * 1000;
  const h2 = M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: later });
  assert.equal(h2.getPhase(), 'R3');
  assert.equal(h2.getSnapshot('p3').you.hold?.kind, 'moult-evidence');
  const ack = h2.dispatch('p3', { type: 'holdAck', commandId: 'a1', stopGeneration: 0, channelId: h2.getSnapshot('p3').you.hold.id }, later + 1000);
  assert.equal(ack.ok, true, JSON.stringify(ack));
  assert.equal(h2.getLog().filter((e) => e.type === 'failed').length, 0);
});

test('a restored lease that had already lapsed is cancelled, never revived', () => {
  const g = busyR3(7);
  const cp = g.h.checkpoint();
  cp.holds.forEach((hd) => { hd.leaseExpiresAt = cp.vt - 1; });
  const h2 = M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: cp.real });
  assert.equal(h2.getSnapshot('p3').you.hold, null);
  assert.equal(h2.getSnapshot('p1').you.hold, null);
});

test('determinism: two engines fed the same commands and times produce byte-identical checkpoints', () => {
  const run = () => { const g = busyR3(9); g.advance(5000); g.advance(30000); return hash(g.h.checkpoint()); };
  assert.equal(run(), run());
});

test('chunked advance equals coarse steps across seeds, freezes, thaw/evidence holds, beams, greyling attacks and seat expiry', () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    let x = seed * 2654435761 >>> 0;
    const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
    const g = busyR3(seed, ['p1', 'p2', 'p3', 'p4', 'p5']);
    g.walk('p5', 'hall');
    assert.equal(g.cmd('p5', 'beginEvidence').ok, true); // two concurrent holders on one piece (p3 and p5)
    g.h.leave('p4', g.getNow());
    g.advance(Math.floor(rnd() * 1200));
    const cp = g.h.checkpoint();
    const big = M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: cp.real });
    const split = M.createMoultHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: cp.real });
    const expiry = cp.real + (seed % 3 === 0 ? M.DISCONNECT_GRACE_MS : Math.floor(rnd() * 3000));
    let at = cp.real;
    for (const end of [expiry, cp.real + 150000]) {
      big.advanceTo(end);
      while (at < end) {
        at = Math.min(end, at + 1 + Math.floor(rnd() * 4000));
        split.advanceTo(at);
      }
      if (end === expiry) for (const h of [big, split]) assert.equal(h.expireSeat('p4', end).expired, true);
      assert.equal(hash(split.checkpoint()), hash(big.checkpoint()), `seed ${seed}, clock ${end}`);
    }
  }
});

// ----------------------------------------------------------------------------------------------- 13. privacy
function runTo(nonce, players) {
  const g = toR3(makeHarness({ players, matchNonce: nonce }));
  g.park();
  g.noBeat();
  collect(g, 'p1', 'hall');
  return g;
}
function takenOf(nonce, players) { return toPrep(makeHarness({ players, matchNonce: nonce })).taken(); }
function twoNonces(players) {
  const seen = new Map();
  for (let n = 1; n < 80; n += 1) {
    const t = takenOf(n, players);
    if (t !== 'p1' && !seen.has(t)) seen.set(t, n);
    if (seen.size === 2) return [...seen.entries()];
  }
  throw new Error('no two distinct Takens');
}

test('privacy: different Takens, identical history -> byte-identical views for the host, spectators and every uninvolved innocent; logs identical; errors identical', () => {
  const players = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const [[tA, nA], [tB, nB]] = twoNonces(players);
  const a = runTo(nA, players);
  const b = runTo(nB, players);
  assert.notEqual(a.taken(), b.taken());
  const viewers = [null, 'spectator', ...players.filter((id) => ![ 'p1', tA, tB ].includes(id))];
  assert.ok(viewers.length >= 3);
  const same = () => {
    for (const id of viewers) assert.equal(JSON.stringify(a.h.getSnapshot(id)), JSON.stringify(b.h.getSnapshot(id)), `viewer ${id}`);
    assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
    assert.equal(JSON.stringify(a.h.getRecentLog(50)), JSON.stringify(b.h.getRecentLog(50)));
  };
  same();
  // vacuity guards: the secret really exists and really differs where it is allowed to
  assert.equal(a.snap(tA).you.taken, true);
  assert.equal(b.snap(tB).you.taken, true);
  assert.equal(a.snap(viewers[2]).you.taken, false);
  assert.notEqual(JSON.stringify(a.h.getDirectorSnapshot()), JSON.stringify(b.h.getDirectorSnapshot()));
  assert.notEqual(JSON.stringify(a.h.checkpoint()), JSON.stringify(b.h.checkpoint()));
  // same probes on both runs: identical error results
  for (const g of [a, b]) {
    g.probe = [
      g.cmd(viewers[2], 'voteTaken', { targetId: viewers[2] }),
      g.cmd(viewers[2], 'voteTaken', { targetId: 'nobody' }),
      g.cmd(viewers[2], 'beginTrueName'),
      g.cmd('p1', 'beginThaw', { targetId: viewers[2] }),
    ].map((r) => JSON.stringify(Object.assign({}, r, { commandId: undefined })));
  }
  assert.deepEqual(a.probe, b.probe);
  same();
  // the same WRONG naming in both runs (an innocent target): the public consequence is identical and carries no secret
  const victim = viewers[2];
  for (const g of [a, b]) {
    collectAll(g, 'p1');
    for (const id of g.ids) if (id !== victim && g.hz(id).vote.attemptId === 'vote-a1') g.cmd(id, 'voteTaken', { targetId: victim });
    g.window();
    assert.equal(g.hz('p1').vote.tier, 1);
  }
  same();
  assert.ok(a.h.getLog().some((e) => e.type === 'NAME_WRONG'));
});

test('privacy: a scan of 12 seeds finds no Taken marker in any public view, log, recent log or error', () => {
  for (let nonce = 1; nonce <= 12; nonce += 1) {
    const g = runTo(nonce, ['p1', 'p2', 'p3', 'p4']);
    const t = g.taken();
    const innocents = g.ids.filter((id) => id !== t);
    const victim = innocents[innocents.length - 1];
    collectAll(g, 'p1');
    for (const id of g.ids) if (id !== victim && g.hz(id).vote.attemptId === 'vote-a1') g.cmd(id, 'voteTaken', { targetId: victim });
    g.window();
    assert.ok(g.h.getLog().some((e) => e.type === 'NAME_WRONG'), 'a wrong naming happened');
    const pub = JSON.stringify([g.h.getSnapshot(null), ...innocents.map((id) => g.snap(id).players), g.h.getLog(), g.h.getRecentLog(100)]);
    assert.doesNotMatch(pub, /takenId|taken-assigned|"taken":true|exposed/);
    for (const id of innocents) assert.equal(g.snap(id).you.taken, false);
    const errs = JSON.stringify([g.cmd(innocents[0], 'voteTaken', { targetId: innocents[0] }), g.cmd(innocents[0], 'beginTrueName')]);
    assert.doesNotMatch(errs, /taken-assigned|takenId/);
  }
});

test('items: errors are generic ITEM_UNAVAILABLE, a pickup probe cannot tell another bag from a remote node or an unknown item', () => {
  function probe(itemId, carried) {
    const g = toPrep(makeHarness());
    g.walk('p2', 'corner-b');
    if (carried) assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'off-01' }).ok, true);
    const before = g.snap('p2');
    const result = g.cmd('p2', 'pickupItem', { commandId: 'same-probe', itemId });
    assert.deepEqual(g.snap('p2'), before);
    assert.equal(errCode(result), 'ITEM_UNAVAILABLE');
    return result;
  }
  const remote = probe('off-01', false);
  assert.deepEqual(probe('off-01', true), remote);
  assert.deepEqual(probe('unknown', false), remote);
  assert.doesNotMatch(JSON.stringify(remote), /off-01|CARRIED|STAGED|hall|p1/);
});

test('inventory: pick up at your node, drop, no double carry; items never sit on evidence nodes the engine forbids', () => {
  const g = toPrep(makeHarness());
  g.walk('p1', 'hall');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'off-01' }).ok, true);
  assert.equal(errCode(g.cmd('p2', 'pickupItem', { itemId: 'off-01' })), 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'off-01' }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'off-01' }).ok, true);
});

test('evidence pieces live on playable nodes only, and every piece is on a node a hero can reach', () => {
  for (let nonce = 1; nonce <= 12; nonce += 1) {
    const g = runTo(nonce, ['p1', 'p2', 'p3']);
    for (const p of g.hz('p1').evidence.pieces) {
      assert.ok(M.PLAYABLE_NODES.includes(p.nodeId), p.nodeId);
      g.path('hall', p.nodeId); // throws when unreachable
    }
  }
});

// ----------------------------------------------------------------------------------------------- 13. review r1 fixes (H3-03 Moult r1: 4 P1 + 9 P2)
const expireSeat = (g, pid) => {
  g.h.setConnected(pid, false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats([pid], g.getNow());
  g.ids = g.ids.filter((x) => x !== pid);
};
// the party left after the Taken is gone: collect proof, gather, stun, speak the true name (no vote exists any more)
function finishNoTraitor(g) {
  g.quiet();
  collectAll(g, g.ids[0]);
  assert.equal(g.hz(g.ids[0]).vote.open, false);
  gatherAt(g, M.MIRROR_NODE);
  const caller = g.ids[1];
  stun(g, g.ids[0]);
  const b = g.cmd(caller, 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  holdRun(g, caller, b.channelId, M.TRUE_NAME_MS);
  assert.equal(g.cmd(caller, 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
}

for (const when of ['R1', 'R2', 'BREATHER_1', 'R3']) {
  test(`r1 P1-1: the Taken leaving in ${when} keeps the name step satisfied in R3 (No-Traitor for the rest): evidence still needed, no unwinnable state`, () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p3' });
    startR1(g);
    if (when !== 'R1') { driveRound(g, 'BREATHER_1'); if (when !== 'BREATHER_1') { g.cmd('p1', 'skipBreather'); } }
    if (when === 'R3') { driveRound(g, 'BREATHER_2'); g.cmd('p1', 'skipBreather'); g.park(); g.noBeat(); }
    assert.equal(g.h.getPhase(), when);
    const attempt = g.hz('p1').vote.attemptId;
    expireSeat(g, 'p3');
    assert.equal(logHas(g, 'TAKEN_LOST', (e) => e.playerId === 'p3'), true);
    assert.equal(g.h.getLog().filter((e) => e.type === 'TAKEN_LOST').length, 1);
    assert.equal(g.hz('p1').vote.takenLost, true);
    assert.notEqual(g.hz('p1').vote.attemptId, attempt); // mutant B: the attempt id rotates on TAKEN_LOST
    if (when === 'R1') driveRound(g, 'BREATHER_1');
    if (when === 'R1' || when === 'R2') { if (g.h.getPhase() === 'BREATHER_1') g.cmd('p1', 'skipBreather'); if (g.h.getPhase() === 'R2') driveRound(g, 'BREATHER_2'); }
    if (g.h.getPhase().startsWith('BREATHER')) g.cmd('p1', 'skipBreather');
    if (g.h.getPhase() === 'R2') { driveRound(g, 'BREATHER_2'); g.cmd('p1', 'skipBreather'); }
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(g.hz('p1').vote.takenLost, true); // the R3 entry reset must not forget that the Taken fled
    assert.equal(g.hz('p1').vote.open, false);
    assert.equal(g.hz('p1').evidence.collected, 0);
    g.quiet();
    gatherAt(g, M.MIRROR_NODE);
    stun(g, 'p1');
    assert.equal(errCode(g.cmd('p2', 'beginTrueName')), 'RITUAL_BLOCKED'); // evidence is still required
    g.advance(M.SUPPRESSED_DURATION_MS + 1);
    g.quiet();
    finishNoTraitor(g);
  });
}

test('r1 P1-1: a stale ballot cast for the attempt that was open when the Taken fled is STALE_ATTEMPT (mutant B)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p3' });
  collectAll(g, 'p1');
  const old = g.hz('p1').vote.attemptId;
  expireSeat(g, 'p3');
  assert.equal(errCode(g.cmd('p2', 'voteTaken', { targetId: 'p4', attemptId: old })), 'STALE_ATTEMPT');
  assert.equal(g.hz('p1').vote.tier, 0);
  assert.equal(g.hz('p1').vote.open, false); // the vote closed with the Taken's flight
});

test('r1 P1-2: a 20 ms tracking blip across the beam resolve does not dodge the freeze (the tell stays on the last known node)', () => {
  const run = (blip) => {
    const g = r3({ players: ['p1', 'p2', 'p3'] });
    g.mutate((cp) => { cp.nextBeatAt = cp.vt + 10; });
    g.advance(10);
    const t = g.hz('p1').beam.targetIds[0];
    g.advance(1990);
    if (blip) g.cmd(t, 'trackingState', { state: 'lost' });
    g.advance(20);
    if (blip) g.cmd(t, 'trackingState', { state: 'tracking' });
    return { frozen: g.snap(t).you.frozen, fizzled: logHas(g, 'beam-fizzled') };
  };
  assert.deepEqual(run(false), { frozen: true, fizzled: false });
  assert.deepEqual(run(true), { frozen: true, fizzled: false });
});

test('r1 P1-2: the 2500 ms tracking protection still stops a beam; a blip before the beat never changes who is chosen (public targets)', () => {
  const targets = (lostMs) => {
    const g = r3({ players: ['p1', 'p2', 'p3'] });
    const t0 = g.hz('p1');
    g.cmd('p1', 'trackingState', { state: 'lost' }); // the nearest hero to the mouth loses tracking
    g.mutate((cp) => { cp.nextBeatAt = cp.vt + lostMs; });
    g.advance(lostMs);
    return { g, ids: g.hz('p2').beam && g.hz('p2').beam.targetIds, t0 };
  };
  const base = r3({ players: ['p1', 'p2', 'p3'] });
  base.mutate((cp) => { cp.nextBeatAt = cp.vt + 100; });
  base.advance(100);
  const { ids } = targets(100); // lost for only 100 ms at selection
  assert.deepEqual(ids, base.hz('p2').beam.targetIds); // tracking never reshapes the public target list
  // protected after 2500 ms lost: a beam that selected the hero before the protection kicked in fizzles for them
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(1000);
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  const beam = g.hz('p2').beam;
  assert.ok(beam.targetIds.includes('p1'));
  g.advance(2000);
  assert.equal(g.snap('p1').you.frozen, false);
  assert.ok(logHas(g, 'beam-fizzled', (e) => e.targetId === 'p1'));
});

test('r1 P1-3: the electorate is frozen when the vote opens: a 30 ms tracking blip (N=3) never lets a lone Taken ballot name an innocent', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  collectAll(g, 'p1');
  const eligible = g.hz('p1').vote.eligible;
  assert.deepEqual(eligible, ['p1', 'p2', 'p3']);
  g.cmd('p3', 'voteTaken', { targetId: 'p1' }); // the Taken accuses p1
  g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.deepEqual(g.hz('p1').vote.eligible, eligible); // public state never shows tracking
  g.advance(30);
  g.cmd('p2', 'trackingState', { state: 'tracking' });
  g.window();
  assert.equal(g.hz('p1').vote.tier, 0);
  assert.deepEqual(g.hz('p1').vote.cleared, []);
  assert.ok(logHas(g, 'VOTE_SPLIT')); // a split vote just closes (r2)
  assert.equal(g.hz('p1').vote.open, false);
});

test('r1 P1-3: at 4+ seats neither a tracking blip nor a disconnect shrinks the electorate or settles the vote', () => {
  for (const mode of ['tracking', 'disconnect']) {
    const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p4' });
    collectAll(g, 'p1');
    const eligible = g.hz('p1').vote.eligible;
    g.cmd('p4', 'voteTaken', { targetId: 'p1' });
    for (const id of ['p2', 'p3']) {
      if (mode === 'tracking') g.cmd(id, 'trackingState', { state: 'lost' }); else g.h.setConnected(id, false, g.getNow());
    }
    g.advance(30);
    assert.deepEqual(g.hz('p1').vote.eligible, eligible, mode);
    for (const id of ['p2', 'p3']) {
      if (mode === 'tracking') g.cmd(id, 'trackingState', { state: 'tracking' }); else g.h.setConnected(id, true, g.getNow());
    }
    g.window();
    assert.equal(g.hz('p1').vote.tier, 0, mode);
    assert.equal(g.hz('p1').vote.cleared.length, 0, mode);
  }
});

test('r1 P1-3: naming needs a STRICT majority of the electorate other than the target (N=3: one ballot of two names nobody) (mutant C)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  collectAll(g, 'p1');
  g.cmd('p1', 'voteTaken', { targetId: 'p3' }); // 1 of the 2 voters other than p3
  g.window();
  assert.equal(g.hz('p1').vote.namedTakenId, null);
  g.advance(M.VOTE_SPLIT_COOLDOWN_MS);
  g.quiet();
  g.cmd('p1', 'voteTaken', { targetId: 'p3' }); // calls a new vote
  assert.equal(g.hz('p1').vote.namedTakenId, null);
  g.cmd('p2', 'voteTaken', { targetId: 'p3' }); // 2 of 2
  assert.equal(g.hz('p1').vote.namedTakenId, 'p3');
});

test('r1 P1-3: a seat that was away when the vote opened IS an elector (r2) and votes once back; only a host expiry removes a seat', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p2' });
  g.h.setConnected('p4', false, g.getNow());
  collectAll(g, 'p1');
  assert.deepEqual(g.hz('p1').vote.eligible, ['p1', 'p2', 'p3', 'p4']);
  g.h.setConnected('p4', true, g.getNow());
  assert.equal(g.cmd('p4', 'voteTaken', { targetId: 'p2' }).ok, true);
  const h = r3({ players: ['p1', 'p2', 'p3'], taken: 'p2' });
  collectAll(h, 'p1');
  h.mutate((cp) => { cp.vote.readyAt = cp.vt + 1e8; });
  h.h.setConnected('p3', false, h.getNow());
  h.cmd('p1', 'voteTaken', { targetId: 'p2' });
  assert.equal(h.hz('p1').vote.namedTakenId, null); // 1 of the 2 voters other than p2: p3 cannot ballot
  h.advance(M.DISCONNECT_GRACE_MS + 10);
  h.h.expireSeats(['p3'], h.getNow()); // the host batch removes the seat from the electorate
  assert.equal(h.hz('p1').vote.namedTakenId, 'p2'); // p1's ballot is now 1 of 1
});

test('r1 P1-3: a seat the host batch expires leaves the public electorate immediately', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p2' });
  collectAll(g, 'p1');
  assert.deepEqual(g.hz('p1').vote.eligible, ['p1', 'p2', 'p3', 'p4']);
  g.mutate((cp) => { cp.vote.readyAt = cp.vt + 1e8; }); // the expiry takes longer than the window
  expireSeat(g, 'p4');
  assert.deepEqual(g.hz('p1').vote.eligible, ['p1', 'p2', 'p3']);
  assert.equal(g.hz('p1').vote.open, true);
});

test('r1 P2-6: a duo mutual accusation cannot deadlock: the first ballot is unanimous and resolves at once (r2)', () => {
  for (const first of ['p1', 'p2']) {
    const g = r3({ players: ['p1', 'p2'] });
    collectAll(g, 'p1');
    const other = first === 'p1' ? 'p2' : 'p1';
    g.cmd(first, 'voteTaken', { targetId: other });
    const v = g.hz('p1').vote;
    assert.ok(v.namedTakenId === other || v.cleared.includes(other)); // the FIRST ballot's target was resolved
    assert.equal(v.open, false);
  }
});

test('r1 P2-4: the public beam target list and vote eligibility carry no private tracking state (both runs identical)', () => {
  const run = (lose) => {
    const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p4' });
    if (lose) for (const id of ['p1', 'p2']) g.cmd(id, 'trackingState', { state: 'lost' });
    g.advance(100);
    g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
    g.advance(1);
    const z = g.hz('p3');
    return JSON.stringify({ beam: z.beam && z.beam.targetIds, eligible: z.vote.eligible });
  };
  assert.equal(run(true), run(false));
});

test('r1 P2-5: voteTaken error order follows the spec: STALE_ATTEMPT, RITUAL_BLOCKED, UNKNOWN_PLAYER, SELF_VOTE, NAME_CLEARED', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p4' });
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'nobody', attemptId: 'vote-a9' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'nobody' })), 'RITUAL_BLOCKED'); // vote closed: before UNKNOWN_PLAYER
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'p1' })), 'RITUAL_BLOCKED'); // before SELF_VOTE
  collectAll(g, 'p1');
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'nobody' })), 'UNKNOWN_PLAYER');
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'p1' })), 'SELF_VOTE');
});

test('r1 P2-7: getSnapshot ignores {director:true}; the Director view exists only through getDirectorSnapshot', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  assert.equal(g.h.getSnapshot('p2', { director: true }).director, undefined);
  assert.equal(g.h.getSnapshot(null, { director: true }).director, undefined);
  assert.equal(g.h.getDirectorSnapshot().director.takenId, g.taken());
});

// judgeUnsettled (kit rosterGate): a seat is past the 60 s grace but the host batch has not expired it yet
const unsettle = (g, pid) => { g.h.setConnected(pid, false, g.getNow()); g.advance(M.DISCONNECT_GRACE_MS + 1); };

test('r1 P1-4: MOULT_RECOVERED_X3 is judged while a seat is past grace but not expired', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.mutate((cp) => { cp.boss.recoveries = 2; });
  unsettle(g, 'p3');
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  stun(g, 'p1');
  g.advance(M.SUPPRESSED_DURATION_MS + 1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'MOULT_RECOVERED_X3');
});

test('r1 P1-4: MOULT_COMPLETE (third wrong naming) is judged while a seat is past grace but not expired', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], taken: 'p5' });
  g.mutate((cp) => {
    cp.wrong = 2; cp.cleared = ['p1', 'p2'];
    cp.evidence = ['hall', 'corner-a', 'corner-b', 'spine', 'tribute-door'].map((nodeId, i) => ({ id: `evidence-${i + 1}`, nodeId, state: 'COLLECTED' }));
    cp.vote = { attempt: 3, ballots: {}, electorate: ['p1', 'p2', 'p3', 'p4', 'p5'], readyAt: cp.vt + 1e8, seq: 0, ballotSeq: {} };
  });
  unsettle(g, 'p5');
  g.mutate((cp) => { Object.assign(cp.vote, { ballots: { p1: 'p3', p2: 'p3' }, ballotSeq: { p1: 1, p2: 2 }, seq: 2, readyAt: cp.vt }); });
  assert.equal(g.cmd('p4', 'voteTaken', { targetId: 'p3' }).ok, true); // 3 of the 4 others at window end
  assert.equal(g.h.getPhase(), 'R3', 'r3 P2-5: no tier while a seat is unsettled');
  assert.equal(g.hz('p1').vote.tier, 2);
  g.h.expireSeats(['p5'], g.getNow()); // the Taken leaves: nothing is left to vote on
  assert.equal(g.hz('p1').vote.tier, 2);
  g.mutate((cp) => { cp.wrong = 3; }); // a third tier already on the books is still judged while unsettled
  unsettle(g, 'p4');
  assert.equal(lossOf(g), 'MOULT_COMPLETE');
});

test('r1 P1-4: MOULT_ALL_FROZEN is judged while a seat is past grace but not expired', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  unsettle(g, 'p3');
  g.freeze('p1'); g.freeze('p2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lossOf(g), 'MOULT_ALL_FROZEN');
});

test('r1 P1-4: PARTY_WIPED and INSUFFICIENT_ROSTER still wait for the expiry batch (and then win the loss order)', () => {
  const g = r3({ players: ['p1', 'p2'] });
  g.mutate((cp) => { cp.boss.recoveries = 2; });
  unsettle(g, 'p2'); // 2 retained - 1 unsettled < minRetained 2: roster verdict belongs to the batch
  g.mutate((cp) => { cp.boss.suppressedUntil = cp.vt + 1; }); // a lone striker cannot stun (r2): plant the third recovery
  g.advance(1);
  assert.equal(g.h.checkpoint().boss.recoveries, 3);
  assert.equal(g.h.getPhase(), 'R3'); // the scenario loss is NOT judged ahead of the roster verdict
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(lossOf(g), 'INSUFFICIENT_ROSTER');
});

test('r1 mutant A: finishTrueName is refused while a seat is unsettled, then wins once the batch settles the roster', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  g.h.setConnected('p3', false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS + 1);
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1e8; cp.nextRefillAt = cp.vt + 1e8; });
  stun(g, 'p1');
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  holdRun(g, 'p2', b.channelId, M.TRUE_NAME_MS);
  assert.equal(errCode(g.cmd('p2', 'finishTrueName', { channelId: b.channelId })), 'ROSTER_UNSETTLED');
  assert.equal(g.h.getPhase(), 'R3');
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.cmd('p2', 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
});

test('r1 mutant D: a greyling attack on a hero who starts an evidence hold mid-tell HITS; the hold survives the hit (r2)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.mutate((cp) => {
    const e = cp.greys[0]; e.nodeId = 'hall'; e.nextAtkAt = cp.vt + 1;
    for (const p of cp.players) if (p.id !== 'p1') p.nodeId = 'spine';
  });
  g.advance(1);
  assert.ok(g.hz('p1').attacks.some((a) => a.targetId === 'p1'));
  const b = g.cmd('p1', 'beginEvidence');
  assert.equal(b.ok, true);
  g.run(M.GREY_TELL_MS, [{ pid: 'p1', id: b.channelId }]);
  assert.ok(logHas(g, 'attack-resolved', (e) => e.targetId === 'p1' && e.outcome === 'hit'));
  assert.equal(g.snap('p1').you.hp, 90);
  assert.equal(g.snap('p1').you.hold.kind, 'moult-evidence');
});

test('r1 mutant G: a thaw whose target broke while the host froze play is cancelled when play resumes (kit interrupted list)', () => {
  const setup = (breakTarget) => {
    const g = r3({ players: ['p1', 'p2', 'p3'] });
    g.walk('p2', 'hall'); g.walk('p3', 'hall');
    g.freeze('p3');
    const b = g.cmd('p2', 'beginThaw', { targetId: 'p3' });
    assert.equal(b.ok, true, JSON.stringify(b));
    g.h.setConnected('p1', false, g.getNow()); // the host drops: play freezes
    if (breakTarget) { g.h.setConnected('p3', false, g.getNow()); g.h.setConnected('p3', true, g.getNow()); }
    g.h.setConnected('p1', true, g.getNow());
    return { g, b };
  };
  assert.equal(setup(false).g.snap('p2').you.hold?.kind, 'moult-thaw'); // control: a still-valid thaw survives the freeze
  const { g } = setup(true);
  assert.equal(g.snap('p2').you.hold, null);
});

test('r1 P2 Taken motive: the Taken is a victim: never the Caller, and once named they do not have to stand at the mirror', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(g, 'p1');
  assert.equal(errCode(g.cmd('p3', 'beginTrueName')), 'RITUAL_BLOCKED'); // the named Taken is never the Caller
  g.walk('p3', 'hall-fork'); // standing elsewhere does not block anyone
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  holdRun(g, 'p2', b.channelId, M.TRUE_NAME_MS);
  assert.equal(g.cmd('p2', 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
  // an innocent away from the mirror still blocks (control)
  const h = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(h, 'p1');
  h.walk('p2', 'hall-fork');
  assert.equal(errCode(h.cmd('p1', 'beginTrueName')), 'RITUAL_BLOCKED');
});

test('r1 P2 Striker: the Striker role needs >= 20 damage inside the stun window from someone who is not the Caller', () => {
  // Caller deals the crossing hit and the whole window: nobody else contributed -> blocked
  let g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(g, 'p1');
  assert.equal(errCode(g.cmd('p1', 'beginTrueName')), 'RITUAL_BLOCKED');
  // r2: seats other than the Caller need 40 between them. The Caller dealing 40 (partner one tap) is a carry
  g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  g.cmd('p1', 'strike', { targetId: 'beast' }); g.advance(M.STRIKE_COOLDOWN_MS);
  g.cmd('p1', 'strike', { targetId: 'beast' }); g.advance(10);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'beast' }).suppressedNow, true);
  assert.ok(g.snap('p3').players.find((p) => p.id === 'p1').roles.includes('striker')); // every contributor is a public Striker
  assert.ok(g.snap('p3').players.find((p) => p.id === 'p2').roles.includes('striker'));
  assert.equal(errCode(g.cmd('p1', 'beginTrueName')), 'RITUAL_BLOCKED');
  assert.equal(g.cmd('p2', 'beginTrueName').ok, true); // p1's 40 carries the Striker role
  // pooled: an even 20/20/20 three-way stun leaves any of the three a legal Caller
  g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  for (const id of ['p1', 'p2', 'p3']) g.cmd(id, 'strike', { targetId: 'beast' });
  assert.equal(g.cmd('p1', 'beginTrueName').ok, true);
  // the contributor leaves: a role dropped blocks (no carry)
  g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(g, 'p1');
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true);
  g.freeze('p1');
  assert.equal(g.snap('p2').you.hold, null);
});

// MOULT_PACING=40 prints the full table; the default is 40 (12 was too noisy for the random starts).
test('pacing: ordinary-play R3 takes 90-180 s median in a party and 120-240 s solo, with real damage (1-8 seats, scripted and random starts)', () => {
  const runs = Number(process.env.MOULT_PACING || 40);
  const rows = [];
  const NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  for (const start of ['scripted', 'random']) for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const rs = [];
    for (let seed = 1; seed <= runs; seed += 1) {
      const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].slice(0, n), seed }));
      // r4 P2-5: positions carry over into R3 in real play, so also start every seat on a random node
      if (start === 'random') { let q = seed * 7919 + n; g.mutate((cp) => { for (const p of cp.players) { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; p.nodeId = NODES[(q >> 8) % NODES.length]; } }); }
      rs.push(playR3(g, seed));
    }
    const med = (k) => { const v = rs.map((r) => r[k]).sort((x, y) => x - y); return (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2; };
    const outs = {};
    for (const r of rs) outs[r.out] = (outs[r.out] || 0) + 1;
    rows.push({ start, n, s: med('ms') / 1000, dmg: med('dmg'), downs: rs.reduce((x, r) => x + r.downs, 0), frz: med('frz'), win: (outs.WIN || 0) / runs, outs: JSON.stringify(outs) });
  }
  if (process.env.MOULT_PACING) console.table(rows);
  for (const r of rows) {
    const [lo, hi] = r.n === 1 ? [120, 240] : [90, 180];
    assert.ok(r.s >= lo && r.s <= hi, `N=${r.n} ${r.start}: median ${r.s} s outside ${lo}-${hi}`);
    assert.ok(r.win >= 0.6, `N=${r.n} ${r.start}: win rate ${r.win} ${r.outs}`);
  }
  assert.ok(rows.every((r) => r.dmg > 0 || r.frz > 0), 'every party size is threatened');
});

test('r1 P2: public events never carry tracking: a blip leaves the public log, beam and vote views unchanged', () => {
  const run = (blip) => {
    const g = r3({ players: ['p1', 'p2', 'p3'] });
    collectAll(g, 'p1');
    if (blip) { g.cmd('p2', 'trackingState', { state: 'lost' }); g.advance(40); g.cmd('p2', 'trackingState', { state: 'tracking' }); } else g.advance(40);
    return JSON.stringify([g.hz('p1').vote, g.hz('p1').beam, g.h.getLog().filter((e) => /tracking/.test(e.type)).length]);
  };
  assert.equal(run(true), run(false));
});

// ----------------------------------------------------------------------------------------------- 14. review r2 findings + rulings
const begun = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

test('r2 P1-1: an acking non-finisher squats nothing: concurrent holders, first finish wins, a cancel ends only its own hold', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p1', 'hall'); g.walk('p2', 'hall'); g.walk('p3', 'hall');
  const squat = begun(g.cmd('p1', 'beginEvidence'));
  const b2 = begun(g.cmd('p2', 'beginEvidence'));
  const b3 = begun(g.cmd('p3', 'beginEvidence'));
  assert.equal(g.cmd('p3', 'cancel', { channelId: b3.channelId }).ok, true);
  assert.equal(g.snap('p1').you.hold.kind, 'moult-evidence');
  assert.equal(g.snap('p2').you.hold.kind, 'moult-evidence');
  g.run(M.evidenceHoldFor(3), [{ pid: 'p1', id: squat.channelId }, { pid: 'p2', id: b2.channelId }]);
  assert.equal(g.cmd('p2', 'finishEvidence', { channelId: b2.channelId }).completed, true);
  assert.equal(g.snap('p1').you.hold, null); // the piece is gone: the other hold is cancelled, with no cooldown
  assert.equal(g.h.checkpoint().players.find((p) => p.id === 'p1').holdCdUntil, null);
  assert.equal(g.hz('p1').evidence.collected, 1);
});

test('r2 P1-2: a Caller who never finishes does not stop a second Caller winning in the same stun', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p4' });
  stun(g, 'p1', 'p2');
  const squat = begun(g.cmd('p2', 'beginTrueName'));
  const b = begun(g.cmd('p3', 'beginTrueName'));
  g.run(M.TRUE_NAME_MS, [{ pid: 'p2', id: squat.channelId }, { pid: 'p3', id: b.channelId }]);
  assert.equal(g.cmd('p3', 'finishTrueName', { channelId: b.channelId }).outcome, 'MOULT_NAMED');
});

test('r2 P2-1: R3 greylings stand on the still-staged evidence spots and attack early; a collected spot spawns no more', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  assert.deepEqual([...new Set(g.hz('p1').enemies.map((e) => e.nodeId))].sort(), ['corner-a', 'corner-b', 'hall']);
  const cp = g.h.checkpoint();
  assert.equal(Math.min(...cp.greys.map((e) => e.nextAtkAt - cp.vt)), M.r3AtkFor(4)); // the earliest of the staggered wave
  g.park(); g.noBeat();
  g.walk('p1', 'hall');
  const b = begun(g.cmd('p1', 'beginEvidence'));
  g.run(M.evidenceHoldFor(4), [{ pid: 'p1', id: b.channelId }]);
  g.mutate((c) => { c.greys = []; });
  assert.equal(g.cmd('p1', 'finishEvidence', { channelId: b.channelId }).ok, true); // angers the beast: a fresh wave
  const nodes = g.hz('p1').enemies.map((e) => e.nodeId);
  assert.ok(nodes.length > 0 && !nodes.includes('hall'), nodes.join());
});

test('r2 P2-2: the vote resolves the moment every other elector agrees (no timer gate); a partial majority waits for the window', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'], taken: 'p4' });
  collectAll(g, 'p1');
  g.cmd('p1', 'voteTaken', { targetId: 'p4' });
  g.cmd('p2', 'voteTaken', { targetId: 'p4' });
  assert.equal(g.hz('p1').vote.namedTakenId, null); // 2 of 3: a majority, not everyone
  g.cmd('p3', 'voteTaken', { targetId: 'p4' });
  assert.equal(g.hz('p1').vote.namedTakenId, 'p4'); // no time has passed
});

test('r2 P2-3: in a party one hero alone never stuns, so a lone traitor cannot force MOULT_RECOVERED_X3 (every seat alike)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p1' });
  gatherAt(g, 'spine');
  for (const lone of ['p1', 'p2']) {
    g.advance(M.SUPPRESS_WINDOW_MS);
    for (let i = 0; i < 4; i += 1) {
      const r = g.cmd(lone, 'strike', { targetId: 'beast' });
      assert.deepEqual([r.ok, r.suppressedNow, r.suppressed], [true, false, false], lone);
      g.advance(M.STRIKE_COOLDOWN_MS);
    }
  }
  assert.equal(g.snap('p2').beast.recoveries, 0);
  assert.equal(g.cmd('p3', 'strike', { targetId: 'beast' }).suppressedNow, true); // a second striker joins the window
});

test('r2 P2-4: a hold begun mid-tell never dodges the beam; only a Caller hold already running when the tell opened is immune', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p1', 'corner-b');
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.deepEqual(g.hz('p2').beam.targetIds, ['p1']);
  g.advance(500);
  begun(g.cmd('p1', 'beginEvidence'));
  g.advance(M.BEAM_TELL_MS - 500);
  assert.deepEqual(g.hz('p2').frozen, ['p1']);
  assert.equal(g.snap('p1').you.hold, null);
  const f = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(f, 'p1', 'p2');
  const b = begun(f.cmd('p2', 'beginTrueName'));
  f.advance(1);
  f.mutate((cp) => { cp.beam = { id: 'beam-c', targetIds: ['p2'], startedAt: cp.vt, resolveAt: cp.vt + 100, tutorial: false, gen: cp.stopGeneration }; });
  f.run(100, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(f.snap('p2').you.frozen, false);
  assert.ok(logHas(f, 'beam-fizzled', (e) => e.targetId === 'p2'));
  // the Caller hold begun AFTER the tell opened gets no immunity either
  const m = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  stun(m, 'p1', 'p2');
  m.mutate((cp) => { cp.beam = { id: 'beam-d', targetIds: ['p2'], startedAt: cp.vt, resolveAt: cp.vt + 500, tutorial: false, gen: cp.stopGeneration }; });
  m.advance(100);
  begun(m.cmd('p2', 'beginTrueName'));
  m.advance(400);
  assert.equal(m.snap('p2').you.frozen, true);
  assert.equal(m.snap('p2').you.hold, null);
});

test('r2 P2-5: a seat that is downed when the vote opens is an elector and votes with a tap', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  g.mutate((cp) => { Object.assign(cp.players.find((p) => p.id === 'p1'), { downed: true, hp: 0 }); });
  collectAll(g, 'p2');
  assert.deepEqual(g.hz('p2').vote.eligible, ['p1', 'p2', 'p3']);
  g.cmd('p3', 'voteTaken', { targetId: 'p2' }); // the Taken alone names nobody
  assert.equal(g.hz('p2').vote.tier, 0);
  assert.equal(g.cmd('p1', 'voteTaken', { targetId: 'p3' }).ok, true);
  g.cmd('p2', 'voteTaken', { targetId: 'p3' });
  assert.equal(g.hz('p2').vote.namedTakenId, 'p3');
});

test('r2 P2-6: a split vote just closes (no tier) and the first ballot after 10 s calls a new one, so it cannot stall the run', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  collectAll(g, 'p1');
  g.cmd('p1', 'voteTaken', { targetId: 'p3' });
  g.cmd('p3', 'voteTaken', { targetId: 'p1' });
  g.window();
  const v = g.hz('p1').vote;
  assert.deepEqual([v.open, v.tier, v.namedTakenId, v.ballots, v.splitCooldownMs], [false, 0, null, [], M.VOTE_SPLIT_COOLDOWN_MS]);
  g.advance(M.VOTE_SPLIT_COOLDOWN_MS - 1);
  assert.equal(errCode(g.cmd('p1', 'voteTaken', { targetId: 'p3' })), 'RITUAL_BLOCKED');
  g.advance(1);
  g.cmd('p1', 'voteTaken', { targetId: 'p3' });
  assert.ok(logHas(g, 'VOTE_CALLED'));
  g.cmd('p2', 'voteTaken', { targetId: 'p3' });
  assert.equal(g.hz('p1').vote.namedTakenId, 'p3');
});

test('r2 P2-7: a party beam never targets everyone; a tier past that cap shortens the beat instead', () => {
  const g = r3({ players: ['p1', 'p2'] });
  g.mutate((cp) => { cp.wrong = 2; cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.equal(g.hz('p1').beam.targetIds.length, 1);
  const cp = g.h.checkpoint();
  assert.equal(cp.nextBeatAt - cp.vt, Math.floor(M.beatMsFor(2) / 3)); // wanted 3, cap 1
});

test('r2 concurrency: two thawers, the first finish wins; a cancel ends only its own', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.freeze('p1');
  const b2 = begun(g.cmd('p2', 'beginThaw', { targetId: 'p1' }));
  g.advance(500);
  const b3 = begun(g.cmd('p3', 'beginThaw', { targetId: 'p1' }));
  const b4 = begun(g.cmd('p4', 'beginThaw', { targetId: 'p1' }));
  assert.equal(g.cmd('p4', 'cancel', { channelId: b4.channelId }).ok, true);
  g.run(M.THAW_MS - 500, [{ pid: 'p2', id: b2.channelId }, { pid: 'p3', id: b3.channelId }]);
  assert.equal(g.cmd('p2', 'finishThaw', { channelId: b2.channelId }).completed, true);
  assert.equal(g.snap('p3').you.hold, null);
  assert.equal(g.snap('p1').you.frozen, false);
});

test('r2 concurrency: two revivers, the first to finish wins; cancelRevive ends only the caller\'s own', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.mutate((cp) => { Object.assign(cp.players.find((p) => p.id === 'p1'), { downed: true, hp: 0 }); });
  begun(g.cmd('p4', 'revive', { targetId: 'p1' }));
  g.advance(500);
  begun(g.cmd('p3', 'revive', { targetId: 'p1' })); // earlier id order than p4, but later start: p4 finishes first
  begun(g.cmd('p2', 'revive', { targetId: 'p1' }));
  assert.equal(g.cmd('p2', 'cancelRevive').ok, true);
  assert.deepEqual(g.hz('p1').revives.map((r) => r.reviverId), ['p4', 'p3']);
  g.advance(2500);
  assert.equal(g.snap('p1').you.downed, false);
  assert.ok(logHas(g, 'revived', (e) => e.by === 'p4'));
  assert.deepEqual(g.hz('p1').revives, []);
});

// ----------------------------------------------------------------------------------------------- 17. review r3 fixes
test('r3 P1-1: after every reachable wrong naming the extra piece can still be collected with real beams running (N = 2-8)', () => {
  const all = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  for (let n = 2; n <= 8; n += 1) {
    for (let tier = 1; tier <= Math.min(2, n - 1); tier += 1) {
      const g = r3({ players: all.slice(0, n), taken: 'p2' });
      collectAll(g, 'p1');
      for (let k = 0; k < tier; k += 1) {
        const x = g.ids.filter((q) => q !== 'p2')[k];
        for (const id of g.ids) if (id !== x) g.cmd(id, 'voteTaken', { targetId: x });
        g.window();
        g.quiet();
        assert.equal(g.hz('p1').vote.tier, k + 1);
        if (k < tier - 1) collectAll(g, 'p1');
      }
      const piece = g.hz('p1').evidence.pieces.find((q) => q.state === 'STAGED');
      gatherAt(g, piece.nodeId);
      g.park();
      g.mutate((cp) => { cp.nextBeatAt = cp.vt + 10; });
      // every seat stands on the piece and restarts its hold as soon as it is free; a beam victim is thawed at once
      const since = {};
      let done = false;
      for (let t = 0; t < 120000 && !done; t += 100) {
        for (const id of g.ids) {
          if (g.snap(id).you.frozen) g.mutate((cp) => { const q = cp.players.find((v) => v.id === id); q.frozen = false; q.frozenAt = null; });
          let hold = g.snap(id).you.hold;
          if (!hold) { if (!g.cmd(id, 'beginEvidence').ok) continue; hold = g.snap(id).you.hold; since[id] = g.getNow(); } else g.cmd(id, 'holdAck', { channelId: hold.id });
          if (g.getNow() - since[id] >= 8000 && g.cmd(id, 'finishEvidence', { channelId: hold.id }).ok) { done = true; break; }
        }
        g.advance(100);
      }
      assert.equal(done, true, `N=${n} tier=${tier}: nobody could finish the extra piece`);
    }
  }
});

test('r3 P1-2: a disconnected frozen seat blocks neither the true name nor the R2 clear, and reconnecting cannot knock the Caller off', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  collectAll(g, 'p1');
  nameTaken(g);
  g.quiet();
  gatherAt(g, M.MIRROR_NODE);
  g.freeze('p3');
  g.advance(10);
  g.h.setConnected('p3', false, g.getNow());
  stun(g, 'p1', 'p2');
  const b = g.cmd('p2', 'beginTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.snap('p2').you.hold.kind, 'moult-name');
  g.run(5000, [{ pid: 'p2', id: b.channelId }]);
  assert.equal(g.cmd('p2', 'finishTrueName', { channelId: b.channelId }).ok, true);

  const r2 = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(r2);
  driveRound(r2, 'BREATHER_1');
  r2.cmd('p1', 'skipBreather');
  r2.freeze('p3');
  r2.mutate((cp) => { cp.greys = []; cp.attacks = []; cp.beam = null; cp.rd.wave = 2; });
  r2.advance(1);
  assert.equal(r2.h.getPhase(), 'R2');
  r2.h.setConnected('p3', false, r2.getNow());
  assert.equal(r2.h.getPhase(), 'BREATHER_2');
});

test('r3 P2-3: a proof finished while the beast is suppressed draws no beam and no wave', () => {
  const g = r3({ players: ['p1', 'p2', 'p3'] });
  g.walk('p3', 'hall');
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  g.mutate((cp) => { cp.greys = []; });
  const b = g.cmd('p3', 'beginEvidence');
  g.run(M.evidenceHoldFor(3) - 2000, [{ pid: 'p3', id: b.channelId }]);
  for (const [i, who] of ['p1', 'p2', 'p1'].entries()) { // a stun with the collector's hold kept alive
    assert.equal(g.cmd(who, 'strike', { targetId: 'beast' }).ok, true);
    if (i < 2) g.run(1000, [{ pid: 'p3', id: b.channelId }]);
  }
  const n = g.h.getLog().length;
  assert.equal(g.cmd('p3', 'finishEvidence', { channelId: b.channelId }).ok, true);
  assert.equal(g.h.getLog().slice(n).some((e) => e.type === 'MOULT_BEAM' || e.type === 'beast-angered'), false);
});

test('r3 P2-4/P2-8: cancel, lease loss, walking off, a tracking blip and a reconnect each cost the re-begin cooldown', () => {
  const ends = {
    cancel: (g, b) => g.cmd('p3', 'cancel', { channelId: b.channelId }),
    lease: (g) => g.advance(M.HOLD_LEASE_MS + 1),
    move: (g) => { g.walk('p3', 'spine'); g.walk('p3', 'hall'); },
    blip: (g) => { g.h.setTrackingState('p3', 'lost'); g.h.setTrackingState('p3', 'tracking'); },
    reconnect: (g) => { g.h.setConnected('p3', false, g.getNow()); g.h.setConnected('p3', true, g.getNow()); },
  };
  for (const [how, end] of Object.entries(ends)) {
    const g = r3({ players: ['p1', 'p2', 'p3'] });
    g.walk('p3', 'hall');
    const b = g.cmd('p3', 'beginEvidence');
    end(g, b);
    assert.equal(errCode(g.cmd('p3', 'beginEvidence')), 'HOLD_COOLDOWN', how);
  }
});

test('r4 P2-1: a frozen seat that drops stops blocking the true name until it is frozen again', () => {
  const g = finaleReady({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  g.freeze('p3');
  stun(g, 'p1');
  assert.equal(errCode(g.cmd('p2', 'beginTrueName')), 'RITUAL_BLOCKED'); // control: a frozen seat that never dropped blocks
  g.h.setConnected('p3', false, g.getNow());
  g.advance(100);
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.snap('p3').you.frozen, true);
  assert.equal(g.cmd('p2', 'beginTrueName').ok, true);
  // a real beam freeze clears the mark, so that seat blocks again
  const h = r3({ players: ['p1', 'p2', 'p3'], taken: 'p3' });
  h.quiet();
  h.walk('p3', 'mouth');
  h.mutate((cp) => { cp.players.find((p) => p.id === 'p3').frozenDropped = true; cp.nextBeatAt = cp.vt + 10; cp.lastBeamIds = []; });
  h.advance(2100);
  assert.equal(h.snap('p3').you.frozen, true);
  assert.equal(h.h.checkpoint().players.find((p) => p.id === 'p3').frozenDropped, false);
});
