'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('./spitter-haunt.js');
const { createMulberry32 } = require('./haunt-kit.js');

const ROOMS = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
const code = (r) => (r && r.error && r.error.code) || null;
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

// ------------------------------------------------------------ harness
function mk(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = E.createSpitterHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const m = {
    h,
    ids,
    now: () => now,
    cmd: (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `c${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now),
    adv: (ms) => { now += ms; h.advanceTo(now); },
    snap: (pid) => h.getSnapshot(pid || ids[0]),
    pub: () => h.getSnapshot(ids[0]).haunt,
    me: (pid) => h.getSnapshot(pid).you,
    cp: () => h.checkpoint(),
    tweak: (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); return cp; },
    place: (pid, nodeId) => m.tweak((cp) => { cp.players.find((p) => p.id === pid).nodeId = nodeId; }),
    hp: (pid) => m.me(pid).hp,
    puddle: (nodeId) => m.pub().puddles.find((p) => p.nodeId === nodeId) || null,
  };
  m.start = () => { good(m.cmd(ids[0], 'begin')); good(m.cmd(ids[0], 'start')); };
  m.killAll = () => { m.tweak((cp) => { for (const z of cp.zombies) z.status = 'DEAD'; cp.attacks = []; }); m.cmd(ids[0], 'skipBreather'); };
  m.toR2 = () => { m.start(); m.killAll(); assert.equal(h.getPhase(), 'BREATHER_1'); good(m.cmd(ids[0], 'skipBreather')); assert.equal(h.getPhase(), 'R2'); };
  m.toR3 = () => {
    m.toR2();
    m.killAll(); // wave one
    m.tweak((cp) => { cp.round.practiced = true; });
    m.killAll(); // wave two
    assert.equal(h.getPhase(), 'BREATHER_2');
    good(m.cmd(ids[0], 'skipBreather'));
    assert.equal(h.getPhase(), 'R3');
  };
  // R3 with no zombies, no waves, no gag and no unbaited spit: scripted scenarios stay deterministic.
  m.quiet = (cp) => {
    cp.zombies = [];
    cp.round.nextRefillAt = cp.ht + 1e9;
    cp.round.endsAt = cp.vt + 1e9;
    cp.boss.gagAt = null;
    cp.lastImpactAt = cp.ht + 1e9;
  };
  m.r3 = () => { m.toR3(); m.tweak(m.quiet); };
  // Put a puddle down directly.
  m.foul = (nodeId, extra = {}) => m.tweak((cp) => {
    const fresh = extra.sour ? 0 : (cp.run.solo ? 35000 : 20000);
    cp.puddles[nodeId] = Object.assign({ baiter: ids[0], sour: false, freshUntil: cp.ht + fresh, goneAt: cp.ht + (cp.run.solo ? 55000 : 40000), spent: false }, extra);
  });
  // A real bait: the hero at `nodeId` baits, the spit lands 2500 ms later.
  m.bait = (pid, nodeId) => { m.place(pid, nodeId); good(m.cmd(pid, 'takeBait')); m.adv(2500); };
  return m;
}

// ------------------------------------------------------------ bots: public snapshot + own view only
const GRAPH = E.createSpitterHaunt({}).getGraph();
const NBR = Object.fromEntries(ROOMS.map((r) => [r, GRAPH.get(r).connections.filter((n) => !GRAPH.get(n).forbidden)]));
const DIST = Object.fromEntries(ROOMS.map((a) => {
  const d = { [a]: 0 };
  const q = [a];
  while (q.length) { const c = q.shift(); for (const n of NBR[c]) if (d[n] === undefined) { d[n] = d[c] + 1; q.push(n); } }
  return [a, d];
}));
const split = (set) => {
  const seen = new Set(set);
  let big = 0;
  for (const s of ROOMS) {
    if (seen.has(s)) continue;
    const q = [s];
    seen.add(s);
    let n = 0;
    while (q.length) { const c = q.shift(); n += 1; for (const x of NBR[c]) if (!seen.has(x)) { seen.add(x); q.push(x); } }
    if (n >= 2) big += 1;
  }
  return big >= 2;
};
const cuts = (fouled, room) => !fouled.includes(room) && (fouled.length >= 3 || (split([...fouled, room]) && !split(fouled)));

// walk: ms per hop; react: ms to notice a tell; think: ms of talking before a new job; dodge / heed: chance to dodge a tell / to act
// on a mark; check: chance to think about the cut before baiting.
const PROFILES = {
  careful: { walk: [1800, 2600], react: [250, 500], think: [300, 1500], dodge: 0.95, heed: 1, check: 1 },
  ordinary: { walk: [2500, 3500], react: [400, 800], think: [2000, 6000], dodge: 0.75, heed: 0.95, check: 0.98 },
  sloppy: { walk: [3500, 4500], react: [700, 1200], think: [5000, 12000], dodge: 0.4, heed: 0.6, check: 0.8 },
};

function play(n, profile, seed, hooks = {}) {
  const P = PROFILES[profile];
  const rng = createMulberry32(seed * 7919 + n, 3);
  const R = () => rng.next();
  const between = ([a, b]) => a + R() * (b - a);
  const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const m = mk({ players: ids });
  m.toR3();
  for (const id of ids) m.place(id, ROOMS[Math.floor(R() * 6)]);
  const bot = Object.fromEntries(ids.map((id) => [id, { walk: between(P.walk), react: between(P.react), nextStep: 0, seen: new Map(), nextAct: 0 }]));
  let thinkUntil = 0;
  let lastJob = '';
  let markPlan = null;
  const t0 = m.now();
  for (let i = 0; i < 4400 && m.h.getPhase() === 'R3'; i += 1) {
    const S = m.snap(ids[0]);
    const H = S.haunt;
    const vt = S.at;
    const fouled = H.puddles.map((q) => q.nodeId);
    const pos = Object.fromEntries(S.players.map((p) => [p.id, p]));
    const up = ids.filter((id) => !pos[id].downed);
    const zrooms = H.enemies.map((e) => e.nodeId);
    // cheapest path: a fouled room costs three hops of detour
    const stepTo = (from, to) => {
      const cost = { [to]: 0 };
      for (let k = 0; k < ROOMS.length; k += 1) {
        for (const r of ROOMS) {
          if (r === to) continue;
          const best = Math.min(...NBR[r].map((x) => (cost[x] ?? Infinity) + 1 + (fouled.includes(x) ? 3 : 0)));
          if (best < (cost[r] ?? Infinity)) cost[r] = best;
        }
      }
      const c = (x) => cost[x] + (fouled.includes(x) ? 3 : 0);
      return NBR[from].slice().sort((a, b) => c(a) - c(b) || (a < b ? -1 : 1))[0];
    };
    const goal = {};
    const idle = hooks.idle || [];
    const workers = up.filter((id) => !idle.includes(id));

    // one bait/bell job at a time, announced after a think
    const baitable = () => ROOMS.filter((r) => !fouled.includes(r) && r !== H.spitter.nodeId && (R() > P.check || !cuts(fouled, r)));
    const target = H.puddles.filter((q) => q.state === 'fresh' && q.nodeId !== H.spitter.nodeId &&
      q.freshInMs > DIST[H.spitter.nodeId][q.nodeId] * 4000 + (n === 1 ? 8000 : 0) &&
      DIST[H.spitter.nodeId][q.nodeId] * 4000 >= H.spitter.hardenedInMs)
      .sort((a, b) => DIST[H.spitter.nodeId][a.nodeId] - DIST[H.spitter.nodeId][b.nodeId])[0];
    const walking = H.spitter.nextHopNodeId !== null || H.bell !== null;
    const jobKey = `${H.score}:${target ? `ring:${target.nodeId}` : 'bait'}`;
    if (jobKey !== lastJob) { lastJob = jobKey; thinkUntil = vt + between(P.think); }

    // the marked hero picks a safe room
    if (H.mark) {
      if (!markPlan || markPlan.at !== H.mark.playerId + H.score + fouled.length) {
        const me = pos[H.mark.playerId].nodeId;
        const safe = ROOMS.filter((r) => !cuts(fouled, r) && r !== target?.nodeId && DIST[me][r] * 3200 < H.mark.tellInMs + 800)
          .sort((a, b) => (fouled.includes(b) - fouled.includes(a)) || (DIST[me][a] - DIST[me][b]) || (a < b ? -1 : 1))[0];
        markPlan = { at: H.mark.playerId + H.score + fouled.length, pid: H.mark.playerId, room: R() < P.heed ? safe : null };
      }
      if (markPlan.room) goal[markPlan.pid] = markPlan.room;
    } else markPlan = null;

    let baiter = null;
    let ringer = null;
    if (vt >= thinkUntil && workers.length) {
      if (target && !walking && H.bellReadyInMs === 0) {
        const spots = [target.nodeId, ...NBR[target.nodeId]].filter((r) => !fouled.includes(r));
        const near = (id) => Math.min(...spots.map((r) => DIST[pos[id].nodeId][r]));
        const cands = workers.filter((id) => (n === 1 || id !== target.baiterId || hooks.idle) && !goal[id] && !idle.includes(id))
          .sort((a, b) => near(a) - near(b) || (a < b ? -1 : 1));
        ringer = cands[0] || null;
        if (ringer && spots.length) {
          const me = pos[ringer].nodeId;
          if (spots.includes(me) && !zrooms.includes(me)) {
            m.cmd(ringer, n === 1 ? 'dropBell' : 'ringBell', { nodeId: target.nodeId });
          } else if (!spots.includes(me) || zrooms.includes(me)) goal[ringer] = spots.slice().sort((a, b) => DIST[me][a] - DIST[me][b])[0];
        }
      } else if (!target && !walking && !H.spit && H.spitReadyInMs === 0 && H.spitter.hardenedInMs < 16000) {
        const rooms = baitable();
        const cands = workers.filter((id) => !goal[id] && !(H.mark && H.mark.playerId === id));
        const pairs = [];
        for (const id of cands) for (const r of rooms) pairs.push([DIST[pos[id].nodeId][r] * 10 + DIST[H.spitter.nodeId][r], id, r]);
        pairs.sort((a, b) => a[0] - b[0] || (a[1] + a[2] < b[1] + b[2] ? -1 : 1));
        if (pairs.length) {
          const [, id, r] = pairs[0];
          baiter = id;
          if (pos[id].nodeId === r) m.cmd(id, 'takeBait');
          else goal[id] = r;
        }
      }
    }

    for (const id of up) {
      if (idle.includes(id) && !hooks.idleSurvives) continue;
      const b = bot[id];
      const me = m.me(id);
      if (me.downed) continue;
      // tells aimed at me
      const mine = H.attacks.filter((a) => (a.nodeIds ? a.nodeIds.includes(me.nodeId) : a.targetId === id));
      let busy = false;
      for (const a of mine) {
        if (!b.seen.has(a.id)) b.seen.set(a.id, { at: vt, dodge: R() < P.dodge });
        const s = b.seen.get(a.id);
        if (vt - s.at < b.react || !s.dodge) continue;
        if (a.kind === 'spit' && !goal[id]) goal[id] = NBR[me.nodeId].find((r) => !fouled.includes(r)); // step out of the way
        if (a.hitInMs <= 450) { m.cmd(id, 'sidestep'); busy = true; }
      }
      if (busy || vt < b.nextAct) continue;
      if (me.revive) continue;
      if (me.strikeTargets.length && me.strikeReadyInMs === 0 && !idle.includes(id)) {
        if (m.cmd(id, 'strike', { targetId: me.strikeTargets[0] }).ok) { b.nextAct = vt + b.react; continue; }
      }
      const down = ids.find((x) => pos[x].downed && DIST[pos[x].nodeId][me.nodeId] <= 1 && !H.revives.some((r) => r.targetId === x));
      if (down && !idle.includes(id)) { if (m.cmd(id, 'revive', { targetId: down }).ok) continue; }
      if (idle.includes(id)) continue;
      let to = goal[id] || null;
      if (!to && id !== baiter && id !== ringer) {
        const hurt = ids.find((x) => pos[x].downed);
        if (hurt) to = pos[hurt].nodeId;
        else if (fouled.includes(me.nodeId)) to = NBR[me.nodeId].find((r) => !fouled.includes(r)) || NBR[me.nodeId][0];
        else if (H.enemies.length) to = zrooms.slice().sort((x, y) => DIST[me.nodeId][x] - DIST[me.nodeId][y] || (x < y ? -1 : 1))[0];
        if (to && !hurt && DIST[me.nodeId][to] <= 1) to = fouled.includes(me.nodeId) ? to : null;
      }
      if (!to || to === me.nodeId) { b.walkFrom = undefined; continue; }
      if (b.walkFrom === undefined) b.walkFrom = vt;
      if (vt - b.walkFrom >= b.walk) { if (m.cmd(id, 'move', { toNodeId: stepTo(me.nodeId, to) }).ok) b.walkFrom = undefined; }
    }
    m.adv(100);
  }
  const dir = m.h.getDirectorSnapshot();
  const dmg = dir.director.privateLog.filter((e) => e.type === 'damage' && e.phase === 'R3').reduce((a, e) => a + e.amount, 0);
  return { outcome: dir.haunt.outcome || m.h.getPhase(), s: (m.now() - t0) / 1000, dmg, score: dir.haunt.score, downs: m.h.getLog().filter((e) => e.type === 'downed' && e.phase === 'R3').length, m };
}

const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
function table(sizes, seedsFor) {
  const rows = [];
  for (const n of sizes) {
    for (const profile of Object.keys(PROFILES)) {
      const seeds = seedsFor(profile);
      const runs = Array.from({ length: seeds }, (_, k) => play(n, profile, k + 1));
      const wins = runs.filter((r) => r.outcome === E.DISSOLVED_OUTCOME);
      const losses = {};
      for (const r of runs) if (r.outcome !== E.DISSOLVED_OUTCOME) losses[r.outcome] = (losses[r.outcome] || 0) + 1;
      rows.push({ n, profile, wins: wins.length, of: seeds, medS: median(wins.map((r) => r.s)), medDmg: median(runs.map((r) => r.dmg)), downs: runs.reduce((a, r) => a + r.downs, 0), losses });
    }
  }
  return rows;
}


// ============================================================ 0. exports, locks, layout
test('exports: engine surface and owner locks', () => {
  assert.equal(E.SCENARIO_ID, 'H1-03.own-mess');
  assert.equal(E.createHaunt, E.createSpitterHaunt);
  assert.deepEqual([E.BOSS_HP_PARTY, E.BOSS_HP_SOLO, E.SPIT_DAMAGE, E.GAG_DAMAGE, E.ZOMBIE_DAMAGE, E.ZOMBIE_HP, E.STRIKE_DAMAGE, E.PUNCH_DAMAGE, E.REVIVE_MS, E.REVIVE_HP],
    [200, 100, 20, 20, 10, 20, 20, 10, 3000, 50]);
  assert.equal(E.BAR_PARTY.reduce((a, x) => a + x), 200);
  assert.equal(E.BAR_SOLO.reduce((a, x) => a + x), 100);
  const h = E.createSpitterHaunt({});
  for (const fn of ['join', 'leave', 'advanceTo', 'command', 'snapshot', 'checkpoint', 'restore', 'expireSeat', 'expireSeats', 'phase', 'setConnected', 'setTrackingState', 'forceAllStop', 'getLog']) {
    assert.equal(typeof h[fn], 'function', fn);
  }
  assert.throws(() => E.createSpitterHaunt({ roomId: 'nowhere' }), TypeError);
});

test('begin: host only, all connected, layout validated, solo declared in lobby and at begin', () => {
  const s = mk({ players: ['p1'] });
  assert.equal(s.pub().soloNotice, 'solo: hard');
  assert.equal(s.pub().spitter.maxHp, 100);
  const r = good(s.cmd('p1', 'begin'));
  assert.equal(r.soloNotice, 'solo: hard');
  assert.equal(r.soloRule, E.SOLO_RULE);
  assert.equal(code(s.cmd('p1', 'begin')), 'WRONG_PHASE');

  const m = mk();
  assert.equal(m.pub().soloNotice, null);
  assert.equal(code(m.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(code(m.cmd('p2', 'start')), 'NOT_HOST');
  assert.equal(code(m.cmd('p1', 'start')), 'WRONG_PHASE');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  m.h.getGraph().get('spine').forbidden = true;
  assert.equal(code(m.cmd('p1', 'begin')), 'INVALID_LAYOUT');
});

// ============================================================ 1. exits and acid
const subsets = (max) => {
  const out = [[]];
  for (const r of ROOMS) for (const s of out.slice()) if (s.length < max) out.push([...s, r]);
  return out;
};

test('exit property: under every set of up to 3 puddles, every graph edge from every room is a legal, non-lethal move', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  const base = m.cp();
  let moves = 0;
  for (const set of subsets(3)) {
    for (const from of ROOMS) {
      for (const to of NBR[from]) {
        const cp = JSON.parse(JSON.stringify(base));
        cp.players[0].nodeId = from;
        cp.players[0].hp = 1;
        for (const n of set) cp.puddles[n] = { baiter: 'p1', sour: true, freshUntil: cp.ht, goneAt: cp.ht + 1e8, spent: false };
        m.h.restore(cp);
        good(m.cmd('p1', 'move', { toNodeId: to }));
        assert.equal(m.hp('p1'), 1);
        moves += 1;
      }
    }
  }
  assert.ok(moves > 800);
});

test('acid: 10 on entry, 10 every interval, never below 1 HP, never downs, stops on leaving', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  m.foul('corner-a', { sour: true, goneAt: 1e9 });
  good(m.cmd('p1', 'move', { toNodeId: 'corner-a' }));
  assert.equal(m.hp('p1'), 90);
  m.adv(E.ACID_EVERY_MS - 1);
  assert.equal(m.hp('p1'), 90);
  m.adv(1);
  assert.equal(m.hp('p1'), 80);
  m.adv(E.ACID_EVERY_MS * 40);
  assert.equal(m.hp('p1'), 1);
  assert.equal(m.me('p1').downed, false);
  assert.equal(m.h.getPhase(), 'R3');
  good(m.cmd('p1', 'move', { toNodeId: 'hall' }));
  m.tweak((cp) => { cp.players[0].hp = 50; });
  m.adv(E.ACID_EVERY_MS * 3);
  assert.equal(m.hp('p1'), 50);
});

test('nobody volunteers: unbaited spits still shrink the map, never score, and acid never downs', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  m.tweak((cp) => { cp.zombies = []; cp.round.nextRefillAt = 1e9; cp.boss.gagAt = null; });
  m.place('p1', 'corner-a'); m.place('p2', 'mouth'); m.place('p3', 'tribute-door');
  let most = 0;
  for (let i = 0; i < 1800 && m.h.getPhase() === 'R3'; i += 1) {
    m.tweak((cp) => { for (const p of cp.players) p.hp = Math.max(p.hp, 25); }); // only acid and spit can hurt here
    m.adv(200);
    most = Math.max(most, m.pub().fouledCount);
  }
  const log = m.h.getLog();
  assert.ok(!log.some((e) => e.type === 'downed' && e.source === 'acid'));
  assert.ok(most >= 2, `map shrank to ${most} fouled rooms`);
  assert.equal(m.pub().score, 0);
  assert.ok(log.some((e) => e.type === 'puddle' && e.sour));
  assert.ok(!log.some((e) => e.type === 'bait'));
});

// ============================================================ 2. the cut
test('cut table: of the pairs only hall-fork+corner-b and hall+spine lose; a losing triple contains one; 4 rooms always lose', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  const base = m.cp();
  const spitOn = (set, room) => { // add `room` to `set` through a real spit impact
    const cp = JSON.parse(JSON.stringify(base));
    for (const n of set) cp.puddles[n] = { baiter: 'p1', sour: false, freshUntil: cp.ht, goneAt: cp.ht + 1e8, spent: false };
    cp.players[0].nodeId = room;
    m.h.restore(cp);
    const r = good(m.cmd('p1', 'takeBait'));
    assert.equal(r.wouldCut, m.me('p1').wouldCut);
    m.adv(2500);
    const lost = m.h.getPhase() === 'FAILED';
    assert.equal(lost, r.wouldCut, `${set}+${room}`);
    if (lost) assert.equal(m.pub().outcome, 'HOUSE_CUT');
    return lost;
  };
  assert.equal(spitOn([], 'spine'), false, 'spine alone isolates only the mouth');
  const lostPairs = new Set();
  for (const a of ROOMS) for (const b of ROOMS) if (a !== b && spitOn([a], b)) lostPairs.add([a, b].sort().join('+'));
  assert.deepEqual([...lostPairs].sort(), ['corner-b+hall-fork', 'hall+spine']);
  const bad = (t) => (t.includes('hall-fork') && t.includes('corner-b')) || (t.includes('hall') && t.includes('spine'));
  for (const pair of subsets(2).filter((s) => s.length === 2 && !bad(s))) {
    for (const r of ROOMS.filter((x) => !pair.includes(x))) if (spitOn(pair, r)) assert.ok(bad([...pair, r]), `${pair}+${r}`);
  }
  for (const triple of subsets(3).filter((s) => s.length === 3 && !split(s))) {
    for (const r of ROOMS.filter((x) => !triple.includes(x))) assert.equal(spitOn(triple, r), true, `4 rooms: ${triple}+${r}`);
  }
});

test('a puddle drying never causes a loss: drying into a split, then renewing or fouling one more room, does not lose', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  m.foul('corner-a');
  for (const n of ['corner-b', 'hall-fork']) m.foul(n, { freshUntil: 0, goneAt: 1e9 });
  assert.ok(!split(['corner-a', 'corner-b', 'hall-fork']));
  m.tweak((cp) => { cp.puddles['corner-a'].goneAt = cp.ht + 100; });
  m.adv(200);
  assert.deepEqual(m.pub().puddles.map((q) => q.nodeId), ['hall-fork', 'corner-b']);
  assert.ok(split(['hall-fork', 'corner-b']));
  assert.equal(m.h.getPhase(), 'R3');
  m.tweak((cp) => { cp.players[0].nodeId = 'corner-b'; cp.lastImpactAt = cp.ht - 1e6; });
  m.adv(1); // the overdue mark is noticed on the next step
  m.adv(E.MARK_MS + E.SPIT_TELL_MS + 9);
  assert.ok(m.h.getLog().some((e) => e.type === 'puddle-renewed'));
  assert.equal(m.h.getPhase(), 'R3');
  m.tweak((cp) => { cp.lastImpactAt = cp.ht + 1e9; cp.spitReadyAt = 0; cp.players[0].hp = 100; });
  m.bait('p1', 'tribute-door');
  assert.equal(m.pub().fouledCount, 3);
  assert.equal(m.h.getPhase(), 'R3');
});

// ============================================================ 3. scoring, two jobs, the hide
test('the loop: bait, another seat rings, the Spitter walks and steps; the puddle is spent; three scoring steps win', () => {
  const m = mk();
  m.r3();
  const step = (baiter, ringer, room, from, bellFrom) => {
    m.tweak((cp) => { cp.boss.nodeId = from; cp.boss.hopAt = null; cp.hardUntil = 0; cp.spitReadyAt = 0; cp.bellReadyAt = 0; cp.puddles = {}; });
    m.bait(baiter, room);
    good(m.cmd(baiter, 'move', { toNodeId: NBR[room][0] }));
    m.place(ringer, bellFrom);
    good(m.cmd(ringer, 'ringBell', { nodeId: room }));
    assert.equal(m.pub().spitter.nextHopNodeId, room);
    m.adv(E.STEP_PARTY_MS - 1);
    assert.equal(m.pub().spitter.nodeId, from);
    m.adv(1);
  };
  step('p1', 'p2', 'spine', 'mouth', 'mouth');
  assert.equal(m.pub().score, 1);
  assert.equal(m.pub().spitter.hp, 133);
  assert.equal(m.puddle('spine').state, 'spent');
  m.adv(E.SPENT_LINGER_MS);
  assert.equal(m.puddle('spine'), null);
  step('p2', 'p1', 'mouth', 'spine', 'spine');
  assert.equal(m.pub().score, 2);
  assert.equal(m.pub().spitter.hp, 66);
  step('p1', 'p2', 'corner-b', 'spine', 'spine');
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.pub().outcome, 'SPITTER_DISSOLVED');
  assert.equal(m.pub().spitter.hp, 0);
});

// boss at mouth, one puddle on spine baited by p1, `ringer` rings from mouth
function ringIn(players, ringer, extra = {}) {
  const m = mk({ players });
  m.r3();
  m.foul('spine', extra);
  m.place(ringer, 'mouth');
  good(m.cmd(ringer, players.length === 1 ? 'dropBell' : 'ringBell', { nodeId: 'spine' }));
  m.adv(players.length === 1 ? E.DROP_BELL_MS + E.STEP_SOLO_MS : E.STEP_PARTY_MS);
  return m;
}

test('scoring rules: own ring never scores in multiplayer, sour and crust never score, solo may ring its own', () => {
  assert.equal(ringIn(['p1', 'p2'], 'p2').pub().score, 1);
  const own = ringIn(['p1', 'p2'], 'p1');
  assert.equal(own.pub().score, 0);
  assert.equal(own.puddle('spine').state, 'fresh');
  assert.equal(ringIn(['p1', 'p2'], 'p2', { sour: true, baiter: null }).pub().score, 0);
  assert.equal(ringIn(['p1', 'p2'], 'p2', { freshUntil: 0 }).pub().score, 0);
  assert.equal(ringIn(['p1'], 'p1').pub().score, 1);
});

test('a real unbaited spit leaves a puddle that no ring can ever score', () => {
  for (const players of [['p1', 'p2'], ['p1']]) {
    const m = mk({ players });
    m.r3();
    m.place(players[0], 'spine');
    m.tweak((cp) => { cp.mark = { pid: 'p1', nodeId: 'spine', tellAt: cp.ht + 1 }; });
    m.adv(1 + E.SPIT_TELL_MS);
    assert.equal(m.puddle('spine').state, 'sour');
    good(m.cmd('p1', 'move', { toNodeId: 'mouth' }));
    const last = players[players.length - 1];
    m.place(last, 'mouth');
    m.tweak((cp) => { cp.boss.nodeId = 'corner-b'; });
    good(m.cmd(last, players.length === 1 ? 'dropBell' : 'ringBell', { nodeId: 'spine' }));
    m.adv(E.DROP_BELL_MS + E.STEP_SOLO_MS);
    assert.equal(m.pub().spitter.nodeId, 'spine');
    assert.equal(m.pub().score, 0);
  }
});

test('standing under the spit does not score; ringing it out and back does', () => {
  const m = mk();
  m.r3();
  m.bait('p1', 'mouth');
  assert.equal(m.pub().score, 0);
  good(m.cmd('p1', 'move', { toNodeId: 'spine' }));
  m.place('p2', 'spine');
  good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
  m.adv(E.BELL_SEAT_COOLDOWN_MS);
  good(m.cmd('p2', 'ringBell', { nodeId: 'mouth' }));
  m.adv(E.STEP_PARTY_MS);
  assert.equal(m.pub().score, 1);
});

test('duo: with an idle partner one seat never scores, however well it plays', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const r = play(2, 'careful', seed, { idle: ['p2'] });
    assert.equal(r.score, 0, `seed ${seed}`);
    assert.notEqual(r.outcome, 'SPITTER_DISSOLVED');
    assert.ok(r.m.h.getLog().some((e) => e.type === 'bait' && e.playerId === 'p1'), 'the active seat really played');
    if (seed === 1) assert.ok(r.m.h.getLog().some((e) => e.type === 'bell' && e.ringer === 'p1' && e.phase === 'R3'), 'it rang its own puddle too');
  }
});

test('hardened hide: 1 ms before it ends a fresh puddle does nothing and stays unspent; at its end it scores (party 55000, solo 45000)', () => {
  for (const [hideLeft, score] of [[E.STEP_PARTY_MS + 1, 1], [E.STEP_PARTY_MS, 2]]) {
    const m = mk();
    m.r3();
    m.tweak((cp) => { cp.round.score = 1; cp.hardUntil = cp.ht + hideLeft; });
    m.foul('spine', { freshUntil: 1e9, goneAt: 2e9 });
    m.place('p2', 'mouth');
    good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
    m.adv(E.STEP_PARTY_MS);
    assert.equal(m.pub().score, score);
    assert.equal(m.puddle('spine').state, score === 1 ? 'fresh' : 'spent');
  }
  assert.deepEqual([E.HARDEN_MS, E.HARDEN_SOLO_MS], [55000, 45000]);
  assert.equal(ringIn(['p1'], 'p1').pub().spitter.hardenedInMs, E.HARDEN_SOLO_MS);
  const m = ringIn(['p1', 'p2'], 'p2');
  assert.equal(m.pub().spitter.hardenedInMs, E.HARDEN_MS);
});

test('puddle lifetimes: party fresh 20000 (solo 35000) to the millisecond, then crust, then gone', () => {
  for (const [players, fresh] of [[['p1', 'p2'], 20000], [['p1'], 35000]]) {
    const m = mk({ players });
    m.r3();
    m.bait('p1', 'corner-a');
    m.tweak((cp) => { cp.lastImpactAt = cp.ht + 1e9; });
    m.adv(fresh - 1);
    assert.equal(m.puddle('corner-a').state, 'fresh');
    m.adv(1);
    assert.equal(m.puddle('corner-a').state, 'crust');
    m.adv(E.CRUST_MS - 1);
    assert.equal(m.puddle('corner-a').state, 'crust');
    m.adv(1);
    assert.equal(m.puddle('corner-a'), null);
  }
});

// ============================================================ 4. spit, tells, sidestep, mark
test('bait: 1000 ms wind then a public 1500 ms tell locked on the baiter room; 20 damage; sidestep or leaving dodges; cooldown', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p1', 'hall'); m.place('p2', 'corner-a'); m.place('p3', 'corner-a');
  good(m.cmd('p1', 'takeBait'));
  assert.equal(m.pub().spit.roomId, null);
  good(m.cmd('p1', 'move', { toNodeId: 'corner-a' })); // the room locks at tell start, not at the bait
  m.adv(E.BAIT_DELAY_MS);
  assert.equal(m.pub().spit.roomId, 'corner-a');
  assert.equal(code(m.cmd('p2', 'takeBait')), 'SPIT_PENDING');
  assert.equal(m.snap('p2').haunt.attacks[0].targetId, 'p2');
  assert.equal(m.h.getSnapshot(null).haunt.attacks[0].targetId, undefined, 'public view names no target of a room tell');
  assert.equal(code(m.cmd('p2', 'sidestep')), 'TOO_EARLY');
  m.adv(1000);
  good(m.cmd('p2', 'sidestep'));
  assert.equal(code(m.cmd('p2', 'sidestep')), 'NO_CHARGE');
  good(m.cmd('p1', 'move', { toNodeId: 'hall' }));
  m.adv(500);
  assert.deepEqual([m.hp('p1'), m.hp('p2'), m.hp('p3')], [100, 100, 80]);
  assert.ok(m.puddle('corner-a'));
  assert.equal(code(m.cmd('p1', 'takeBait')), 'COOLDOWN');
  m.adv(E.SPIT_COOLDOWN_MS);
  good(m.cmd('p1', 'takeBait'));
});

test('a baiter who disconnects before impact still gets spat on their last room', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p2', 'corner-b');
  good(m.cmd('p2', 'takeBait'));
  m.h.setConnected('p2', false, m.now());
  m.adv(2500);
  assert.equal(m.puddle('corner-b').state, 'fresh');
});

test('unbaited spit: timing per scoring step, rotation, sour, follows the marked hero, volunteer replaces the mark', () => {
  for (const [score, quiet] of E.QUIET_PARTY_MS.entries()) {
    const m = mk();
    m.r3();
    m.tweak((cp) => { cp.round.score = score; cp.lastImpactAt = cp.ht; });
    m.adv(quiet - 1);
    assert.equal(m.pub().mark, null);
    m.adv(1);
    assert.deepEqual(m.pub().mark, { playerId: 'p1', tellInMs: E.MARK_MS });
  }
  const m = mk();
  m.toR3();
  m.tweak((cp) => { cp.zombies = []; cp.round.nextRefillAt = 1e9; cp.boss.gagAt = null; });
  m.adv(E.FIRST_MARK_MS - 1);
  assert.equal(m.pub().mark, null);
  m.adv(1);
  assert.equal(m.pub().mark.playerId, 'p1');
  good(m.cmd('p1', 'allStop'));
  m.adv(60000);
  good(m.cmd('p1', 'resume'));
  assert.equal(m.pub().mark.tellInMs, E.MARK_MS);
  good(m.cmd('p1', 'move', { toNodeId: 'corner-a' }));
  m.adv(E.MARK_MS);
  assert.equal(m.pub().spit.roomId, 'corner-a');
  m.adv(E.SPIT_TELL_MS);
  assert.equal(m.puddle('corner-a').state, 'sour');
  assert.equal(m.puddle('corner-a').baiterId, null);
  m.adv(E.QUIET_PARTY_MS[0]);
  assert.equal(m.pub().mark.playerId, 'p2', 'never the same hero twice running');
  m.tweak((cp) => { cp.spitReadyAt = cp.ht + 99999; });
  good(m.cmd('p1', 'move', { toNodeId: 'hall' }));
  good(m.cmd('p1', 'takeBait'));
  assert.equal(m.pub().mark, null);
  m.adv(2500);
  assert.equal(m.puddle('hall').state, 'fresh');
});

test('an unbaited spit on a puddle restarts its clock only: it never makes crust fresh', () => {
  const m = mk();
  m.r3();
  m.foul('hall', { freshUntil: 0, goneAt: 1e9 });
  m.tweak((cp) => { cp.lastImpactAt = -1e9; });
  m.adv(1);
  m.adv(E.MARK_MS + E.SPIT_TELL_MS + 9);
  assert.equal(m.puddle('hall').state, 'crust');
  assert.equal(m.puddle('hall').goneInMs, E.FRESH_PARTY_MS + E.CRUST_MS - 9);
});

// ============================================================ 5. bell, strike, gag, zombies
const zombie = (cp, nodeId) => ({ id: 'zombie-900', serial: 900, nodeId, hp: 20, status: 'ALIVE', nextMoveAt: cp.ht + 1e9, nextAttackAt: cp.ht + 1e9 });

test('bell: range, muffle, cooldown, fouled own room, fouled target fine; solo swaps to the timed bell', () => {
  const m = mk();
  m.r3();
  m.place('p1', 'mouth');
  assert.equal(code(m.cmd('p1', 'dropBell', { nodeId: 'mouth' })), 'NOT_SOLO');
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'attic' })), 'UNKNOWN_NODE');
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'hall' })), 'OUT_OF_RANGE');
  m.foul('spine');
  good(m.cmd('p1', 'ringBell', { nodeId: 'spine' }));
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'mouth' })), 'COOLDOWN');
  m.place('p2', 'spine');
  assert.equal(code(m.cmd('p2', 'ringBell', { nodeId: 'mouth' })), 'ROOM_FOULED');
  assert.equal(code(m.cmd('p2', 'takeBait')), 'ROOM_FOULED');
  m.adv(E.BELL_SEAT_COOLDOWN_MS);
  m.tweak((cp) => { cp.zombies = [zombie(cp, 'mouth')]; });
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'mouth' })), 'BELL_MUFFLED');
  good(m.cmd('p1', 'strike', { targetId: 'zombie-900', weapon: 'punch' }));
  m.adv(1000);
  good(m.cmd('p1', 'strike', { targetId: 'zombie-900', weapon: 'punch' }));
  good(m.cmd('p1', 'ringBell', { nodeId: 'mouth' }));

  const s = mk({ players: ['p1'] });
  s.r3();
  s.place('p1', 'mouth');
  assert.equal(code(s.cmd('p1', 'ringBell', { nodeId: 'mouth' })), 'SOLO_USES_DROP');
  good(s.cmd('p1', 'dropBell', { nodeId: 'spine' }));
  assert.equal(code(s.cmd('p1', 'dropBell', { nodeId: 'spine' })), 'BELL_ARMED');
  s.adv(E.DROP_BELL_MS - 1);
  assert.equal(s.pub().noise, null);
  s.adv(1);
  assert.equal(s.pub().noise.nodeId, 'spine');
});

test('strike: the Spitter is immune; unknown, out of range, cooldown, bad payload', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'spitter' })), 'BOSS_IMMUNE');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-999' })), 'NOT_FOUND');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-001', damage: 99 })), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-001', weapon: 'gun' })), 'INVALID_COMMAND');
  m.place('p1', 'mouth');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-001' })), 'OUT_OF_RANGE');
  m.place('p1', 'corner-a');
  good(m.cmd('p1', 'strike', { targetId: 'zombie-001' }));
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-002' })), 'COOLDOWN');
});

function gagSetup() {
  const m = mk();
  m.toR3();
  m.tweak((cp) => { cp.zombies = []; cp.round.nextRefillAt = 1e9; cp.lastImpactAt = 1e9; });
  m.place('p1', 'mouth');
  return m;
}

test('gag cloud: first at t+7000, 1500 ms tell, 20 damage, no hop during it, never lands with a spit', () => {
  const m = gagSetup();
  m.adv(E.GAG_FIRST_MS - 1);
  assert.equal(m.pub().attacks.length, 0);
  m.adv(1);
  assert.equal(m.pub().attacks[0].kind, 'gag');
  m.tweak((cp) => { cp.noise = { nodeId: 'spine', ringer: 'p2' }; cp.boss.hopAt = cp.ht + 100; });
  m.adv(E.GAG_TELL_MS - 1);
  assert.equal(m.pub().spitter.nodeId, 'mouth');
  m.adv(1);
  assert.equal(m.hp('p1'), 80);
  assert.equal(m.pub().spitter.nodeId, 'spine');

  const s = gagSetup();
  s.adv(E.GAG_FIRST_MS - 2500);
  s.place('p2', 'hall');
  good(s.cmd('p2', 'takeBait')); // lands at t+7000
  s.tweak((cp) => { cp.boss.gagAt = cp.ht + 1000; }); // its impact would be t+7000 too
  s.adv(1000);
  assert.deepEqual(s.pub().attacks.map((a) => a.kind), ['spit']);
  s.adv(1000);
  const gag = s.pub().attacks.find((a) => a.kind === 'gag');
  assert.ok(gag, 'delayed, not skipped');
  assert.ok(Math.abs(gag.hitInMs - s.pub().spit.impactInMs) >= E.GAG_CLEAR_MS);
});

test('zombies: staggered targeted tells, 10 damage, a tracking blip does not skip the attack', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.place('p1', 'corner-a');
  m.tweak((cp) => { cp.zombies = [cp.zombies[0]]; cp.zombies[0].nodeId = 'corner-a'; cp.zombies[0].nextMoveAt = 1e9; });
  m.adv(E.ZOMBIE_FIRST_MS);
  assert.equal(m.pub().attacks.length, 0, 'serial 1 is staggered by one slot');
  m.adv(E.ZOMBIE_STAGGER_MS);
  assert.equal(m.pub().attacks[0].targetId, 'p1');
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(E.ZOMBIE_TELL_MS);
  assert.equal(m.hp('p1'), 90);
});

// ============================================================ 6. rounds and losses
test('R1 clears on the dead wave; R2 needs both waves dead and one practice step, then puddles vanish', () => {
  const m = mk();
  m.start();
  assert.equal(m.pub().enemies.length, 3);
  m.killAll();
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  good(m.cmd('p1', 'skipBreather'));
  assert.equal(m.pub().enemies.length, 2);
  assert.equal(m.pub().spitter.present, true);
  m.killAll();
  assert.equal(m.pub().enemies.length, 2);
  m.killAll();
  assert.equal(m.h.getPhase(), 'R2', 'no practice step yet');
  m.foul('spine');
  m.place('p2', 'mouth');
  good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
  m.adv(E.STEP_PARTY_MS);
  assert.equal(m.h.getPhase(), 'BREATHER_2');
  assert.equal(m.pub().puddles.length, 0);
  good(m.cmd('p1', 'skipBreather'));
  assert.equal(m.pub().score, 0);
  assert.equal(m.pub().enemies.length, 2);
});

test('R2 has no house cut', () => {
  const m = mk({ players: ['p1'] });
  m.toR2();
  m.foul('hall-fork');
  m.bait('p1', 'corner-b');
  assert.equal(m.h.getPhase(), 'R2');
});

test('R3 waves: N per wave every 30 s, capped at 2N live', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  m.tweak((cp) => { cp.boss.gagAt = null; cp.lastImpactAt = 1e9; for (const z of cp.zombies) { z.nextMoveAt = 1e9; z.nextAttackAt = 1e9; } });
  assert.equal(m.pub().enemies.length, 3);
  m.adv(30000);
  assert.equal(m.pub().enemies.length, 6);
  m.adv(30000);
  assert.equal(m.pub().enemies.length, 6);
});

test('losses: round time (R3 360 s party / 420 s solo), PARTY_WIPED beats HOUSE_CUT, INSUFFICIENT_ROSTER', () => {
  const r1 = mk();
  r1.start();
  r1.tweak((cp) => { for (const z of cp.zombies) z.nextAttackAt = 1e9; });
  r1.adv(E.ROUND_TIME_LIMIT_MS);
  assert.equal(r1.pub().outcome, 'ROUND_TIME_UP');
  for (const [players, limit] of [[['p1', 'p2'], E.R3_TIME_PARTY_MS], [['p1'], E.R3_TIME_SOLO_MS]]) {
    const m = mk({ players });
    m.toR3();
    m.tweak((cp) => { cp.zombies = []; cp.round.nextRefillAt = 1e9; cp.boss.gagAt = null; cp.lastImpactAt = 1e9; });
    m.adv(limit - 1);
    assert.equal(m.h.getPhase(), 'R3');
    m.adv(1);
    assert.equal(m.pub().outcome, 'ROUND_TIME_UP');
  }
  const w = mk({ players: ['p1'] });
  w.r3();
  w.foul('hall-fork');
  w.place('p1', 'corner-b');
  w.tweak((cp) => { cp.players[0].hp = 20; });
  good(w.cmd('p1', 'takeBait'));
  w.adv(2500);
  assert.equal(w.pub().outcome, 'PARTY_WIPED');
  assert.ok(w.pub().puddles.some((q) => q.nodeId === 'corner-b'));

  const q = mk();
  q.r3();
  q.h.setConnected('p2', false, q.now());
  q.adv(60000);
  assert.equal(q.h.getPhase(), 'R3', 'roster verdicts wait for the expiry batch');
  q.h.expireSeat('p2', q.now());
  assert.equal(q.pub().outcome, 'INSUFFICIENT_ROSTER');
});

test('revive: 3 s to 50 HP, errors; a hit interrupts it and acid does not', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  assert.equal(code(m.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
  m.tweak((cp) => { const p = cp.players[1]; p.downed = true; p.hp = 0; p.nodeId = 'mouth'; });
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'WRONG_NODE');
  assert.equal(code(m.cmd('p2', 'move', { toNodeId: 'spine' })), 'PLAYER_DOWNED');
  m.place('p1', 'spine');
  m.place('p3', 'spine');
  m.foul('spine', { sour: true, goneAt: 1e9 });
  m.tweak((cp) => { cp.players[0].acidAt = cp.ht + 1000; });
  good(m.cmd('p1', 'revive', { targetId: 'p2' }));
  assert.equal(code(m.cmd('p3', 'revive', { targetId: 'p2' })), 'ALREADY_REVIVING');
  assert.equal(code(m.cmd('p1', 'takeBait')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
  m.adv(3000);
  assert.equal(m.me('p2').downed, false);
  assert.equal(m.hp('p2'), 50);
  assert.equal(m.hp('p1'), 90);
  m.tweak((cp) => { cp.players[1].downed = true; cp.players[1].hp = 0; });
  good(m.cmd('p3', 'revive', { targetId: 'p2' }));
  m.tweak((cp) => { cp.attacks.push({ id: 'atk-x', kind: 'gag', sourceId: 'spitter', nodeIds: ['spine'], evaded: [], tellMs: 1500, startedAt: cp.ht, hitAt: cp.ht + 1000, gen: 0 }); });
  m.adv(1000);
  assert.equal(m.pub().revives.length, 0);
});

test('command errors: phases, unknown, items, holds, generation', () => {
  const m = mk();
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'NOT_STARTED');
  good(m.cmd('p1', 'begin'));
  assert.equal(code(m.cmd('p1', 'takeBait')), 'WRONG_PHASE');
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'hall' })), 'WRONG_PHASE');
  assert.equal(code(m.cmd('p1', 'sidestep')), 'WRONG_PHASE');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'zombie-001' })), 'WRONG_PHASE');
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'WRONG_PHASE');
  good(m.cmd('p1', 'move', { toNodeId: 'corner-a' }));
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'mouth' })), 'NOT_ADJACENT');
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'yard' })), 'FORBIDDEN_NODE');
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'attic' })), 'UNKNOWN_NODE');
  assert.equal(code(m.cmd('p1', 'pickupItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(code(m.cmd('p1', 'dropItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: 'h' })), 'NO_ACTIVE_HOLD');
  assert.equal(code(m.cmd('p1', 'cancel', { channelId: 'h' })), 'NO_ACTIVE_HOLD');
  assert.equal(code(m.cmd('p1', 'dance')), 'UNKNOWN_COMMAND');
  assert.equal(code(m.cmd('p1', 'resume')), 'NOT_STOPPED');
  assert.equal(code(m.h.command('p1', { type: 'takeBait', commandId: 'z', stopGeneration: 7 }, m.now())), 'STALE_GENERATION');
});

// ============================================================ 7. roster, stops, tracking
test('unsettled roster freezes puddles and hops and refuses bait and bell; expiry lets anyone score the leaver\'s puddle', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p3', 'hall');
  m.h.setConnected('p3', false, m.now());
  m.adv(60000 - 1);
  m.foul('spine', { baiter: 'p3' });
  m.tweak((cp) => { cp.puddles.spine.freshUntil = cp.ht + 5000; cp.puddles.spine.goneAt = cp.ht + 6000; });
  m.adv(1);
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'takeBait')), 'ROSTER_UNSETTLED');
  assert.equal(code(m.cmd('p2', 'ringBell', { nodeId: 'spine' })), 'ROSTER_UNSETTLED');
  m.adv(120000);
  assert.equal(m.puddle('spine').state, 'fresh');
  m.h.expireSeat('p3', m.now());
  good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
  m.adv(E.STEP_PARTY_MS);
  assert.equal(m.pub().score, 1);
});

test('ALL-STOP and host drop freeze clocks and re-telegraph the same room in full', () => {
  const m = mk();
  m.r3();
  m.place('p2', 'corner-a');
  good(m.cmd('p2', 'takeBait'));
  m.adv(2000);
  good(m.cmd('p2', 'allStop'));
  good(m.cmd('p2', 'allStop'));
  assert.equal(code(m.cmd('p2', 'takeBait')), 'STOPPED');
  assert.equal(code(m.cmd('p2', 'resume')), 'NOT_HOST');
  m.adv(100000);
  good(m.cmd('p1', 'resume'));
  assert.deepEqual([m.pub().spit.roomId, m.pub().spit.impactInMs], ['corner-a', E.SPIT_TELL_MS]);
  m.adv(E.SPIT_TELL_MS);
  assert.equal(m.hp('p2'), 80);

  const h = mk();
  h.r3();
  h.place('p2', 'corner-a');
  good(h.cmd('p2', 'takeBait'));
  h.adv(2000);
  h.h.setConnected('p1', false, h.now());
  h.adv(30000);
  h.h.setConnected('p1', true, h.now());
  assert.equal(h.pub().spit.impactInMs, E.SPIT_TELL_MS);
});

test('an armed solo bell freezes under ALL-STOP', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  good(m.cmd('p1', 'dropBell', { nodeId: 'hall' }));
  m.adv(5000);
  good(m.cmd('p1', 'allStop'));
  m.adv(50000);
  good(m.cmd('p1', 'resume'));
  assert.equal(m.pub().bell.ringsInMs, E.DROP_BELL_MS - 5000);
});

test('tracking blip during an open spit tell still hits; a long loss is immune to acid; new bait refused', () => {
  const m = mk();
  m.r3();
  m.place('p2', 'corner-a');
  good(m.cmd('p2', 'takeBait'));
  m.adv(1500);
  m.h.setTrackingState('p2', 'lost', m.now());
  assert.equal(code(m.cmd('p2', 'takeBait')), 'TRACKING_LOST');
  m.adv(1000);
  assert.equal(m.hp('p2'), 80);
  m.adv(E.ACID_EVERY_MS * 3);
  assert.equal(m.hp('p2'), 80);
});

// ============================================================ 8. privacy, determinism, restore
test('privacy: HP only in your own view; no damage amounts, nonce or private fields in public data', () => {
  const m = mk();
  m.r3();
  m.place('p2', 'hall');
  good(m.cmd('p2', 'takeBait'));
  m.adv(2500);
  assert.equal(m.hp('p2'), 80);
  const pub = JSON.stringify([m.h.getSnapshot(null), m.h.getLog()]);
  const other = m.h.getSnapshot('p1');
  assert.ok(!JSON.stringify([other.players, other.haunt]).includes('"hp":80'));
  for (const bad of ['"amount"', 'matchNonce', 'privateLog', 'acidAt', '"hp":80']) assert.ok(!pub.includes(bad), bad);
  assert.ok(m.h.getPrivateLog().some((e) => e.amount === 20), 'the secret exists in the director log');
});

test('restore mid-R3 continues identically; restore(cp, realNow) rebases', () => {
  const a = mk();
  a.toR3();
  a.adv(9000);
  const cp = JSON.stringify(a.cp());
  const b = E.createSpitterHaunt({ checkpoint: cp });
  const c = E.createSpitterHaunt({});
  c.restore(cp, 9999999);
  a.adv(20000);
  b.advanceTo(a.now());
  c.advanceTo(9999999 + 20000);
  assert.deepEqual(b.getSnapshot('p1'), a.h.getSnapshot('p1'));
  assert.deepEqual(c.getSnapshot('p1'), a.h.getSnapshot('p1'));
});

const EQUIV_N = Number(process.env.SPITTER_EQUIV_N) || 50;
test(`chunked advance equals one big advance over ${EQUIV_N} seeded scripts with stops, drops and seat expiry`, () => {
  let expired = 0;
  let spits = 0;
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const players = seed % 5 === 0 ? ['p1'] : ['p1', 'p2', 'p3'];
    const a = mk({ players });
    const b = mk({ players });
    a.toR3(); b.toR3();
    const R = createMulberry32(seed, 7);
    for (let step = 0; step < 50; step += 1) {
      const dt = 1 + R.int(seed % 7 === 0 ? 70000 : 6000);
      a.adv(dt);
      for (let left = dt; left > 0;) { const x = Math.min(left, 1 + R.int(700)); b.adv(x); left -= x; }
      const pid = players[R.int(players.length)];
      const me = a.me(pid);
      const kind = R.int(10);
      if (!me) continue;
      const near = NBR[me.nodeId][R.int(NBR[me.nodeId].length)];
      const both = (fn) => assert.deepEqual(fn(a), fn(b), `seed ${seed} step ${step}`);
      if (kind === 0) both((m) => m.cmd(pid, 'takeBait'));
      else if (kind === 1) both((m) => m.cmd(pid, players.length === 1 ? 'dropBell' : 'ringBell', { nodeId: near }));
      else if (kind === 2) both((m) => m.cmd(pid, 'sidestep'));
      else if (kind === 3 && me.strikeTargets.length) both((m) => m.cmd(pid, 'strike', { targetId: me.strikeTargets[0] }));
      else if (kind === 4) both((m) => m.h.setConnected(pid, !me.connected, m.now()));
      else if (kind === 5) { both((m) => m.cmd(players[0], 'allStop')); both((m) => m.cmd(players[0], 'resume')); }
      else if (kind === 6 && !me.connected) { both((m) => m.h.expireSeat(pid, m.now())); expired += 1; }
      else if (kind === 7) both((m) => m.cmd(pid, 'revive', { targetId: players[(players.indexOf(pid) + 1) % players.length] }));
      else both((m) => m.cmd(pid, 'move', { toNodeId: near }));
      both((m) => m.h.getSnapshot(players[players.length - 1]));
    }
    assert.deepEqual(a.h.getLog(), b.h.getLog(), `seed ${seed}`);
    spits += a.h.getLog().filter((e) => e.type === 'puddle').length;
  }
  assert.ok(expired > 0 && spits > EQUIV_N, `the scripts exercised expiry (${expired}) and puddles (${spits})`);
});

// ============================================================ 9. regressions from review round 1
const DRY = (nodeId, ms) => (cp) => { cp.puddles[nodeId].goneAt = cp.ht + ms; };

test('P1-1: a puddle drying while a bait, a mark or a volunteer is pending never turns a safe room into a loss', () => {
  for (const via of ['bait', 'mark', 'volunteer']) {
    for (const players of [['p1'], ['p1', 'p2']]) {
      const m = mk({ players });
      m.r3();
      m.foul('corner-a');
      m.foul('corner-b');
      m.place('p1', 'hall-fork');
      assert.equal(m.me('p1').wouldCut, false, 'safe with both puddles down');
      if (via === 'bait') assert.equal(good(m.cmd('p1', 'takeBait')).wouldCut, false);
      else m.tweak((cp) => { cp.lastImpactAt = -1e9; });
      if (via !== 'bait') m.adv(1);
      m.tweak(DRY('corner-a', 500));
      if (via === 'volunteer') { m.adv(600); assert.equal(good(m.cmd('p1', 'takeBait')).wouldCut, false, 'the mark\'s saved rooms carry over'); }
      assert.equal(m.pub().cutWarning, false);
      m.adv(E.MARK_MS + E.SPIT_TELL_MS);
      assert.ok(m.puddle('hall-fork'), `${via} ${players.length}: it landed`);
      assert.equal(m.h.getPhase(), 'R3', `${via} ${players.length}`);
    }
  }
});

test('P1-1: the phone flag counts a puddle that will have dried by the impact', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  m.foul('corner-b', { goneAt: 1e9 });
  m.place('p1', 'hall-fork');
  assert.equal(m.me('p1').wouldCut, true);
  m.tweak(DRY('corner-b', E.BAIT_DELAY_MS + E.SPIT_TELL_MS));
  assert.equal(m.me('p1').wouldCut, false, 'gone by the time a bait taken now lands');
  assert.equal(good(m.cmd('p1', 'takeBait')).wouldCut, false);
  m.adv(2500);
  assert.equal(m.h.getPhase(), 'R3');
});

test('P1-2: in a party a cutting room cannot be baited and the aim never follows a hero into one', () => {
  const m = mk();
  m.r3();
  m.foul('corner-b', { goneAt: 1e9 });
  m.place('p1', 'hall-fork');
  assert.equal(code(m.cmd('p1', 'takeBait')), 'WOULD_CUT');
  assert.equal(m.pub().spit, null);
  m.place('p1', 'hall');
  good(m.cmd('p1', 'takeBait'));
  good(m.cmd('p1', 'move', { toNodeId: 'hall-fork' })); // during the wind-up
  assert.equal(m.pub().cutWarning, false);
  m.adv(2500);
  assert.equal(m.h.getPhase(), 'R3');
  assert.ok(m.puddle('hall') && !m.puddle('hall-fork'), 'it stayed on the last safe room');

  const k = mk();
  k.r3();
  k.foul('corner-b', { goneAt: 1e9 });
  k.place('p1', 'hall');
  k.tweak((cp) => { cp.lastImpactAt = -1e9; });
  k.adv(1);
  good(k.cmd('p1', 'move', { toNodeId: 'hall-fork' })); // during the mark
  assert.equal(k.pub().cutWarning, false);
  k.adv(E.MARK_MS + E.SPIT_TELL_MS);
  assert.equal(k.h.getPhase(), 'R3');
  assert.ok(k.puddle('hall'));
});

test('P1-2: a mark already standing in a cutting room raises the public warning; a teammate can take it, ignoring it loses', () => {
  for (const rescue of [true, false]) {
    const m = mk();
    m.r3();
    m.foul('corner-b', { goneAt: 1e9 });
    m.place('p1', 'hall-fork');
    m.place('p2', 'hall');
    m.tweak((cp) => { cp.lastImpactAt = -1e9; });
    m.adv(1);
    assert.equal(m.h.getSnapshot(null).haunt.cutWarning, true);
    if (rescue) { good(m.cmd('p2', 'takeBait')); assert.equal(m.pub().cutWarning, false); }
    m.adv(E.MARK_MS + E.SPIT_TELL_MS);
    assert.equal(m.h.getPhase(), rescue ? 'R3' : 'FAILED');
    if (!rescue) assert.equal(m.pub().outcome, 'HOUSE_CUT');
  }
});

test('P2-3: a solo hero whose camera dropped is not cut down by a mark they cannot walk away from', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  m.foul('corner-b', { goneAt: 1e9 });
  m.place('p1', 'hall-fork');
  m.tweak((cp) => { cp.lastImpactAt = -1e9; });
  m.adv(1);
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(E.MARK_MS * 3 + E.SPIT_TELL_MS);
  assert.equal(m.h.getPhase(), 'R3');
  m.h.setTrackingState('p1', 'tracking', m.now());
  assert.ok(m.pub().mark.tellInMs > 0);
  good(m.cmd('p1', 'move', { toNodeId: 'hall' }));
  m.adv(E.MARK_MS + E.SPIT_TELL_MS);
  assert.equal(m.h.getPhase(), 'R3');
});

test('P2-1: the baiter ringing the same room again during the walk does not spoil the teammate\'s score; a refusal to score is logged', () => {
  const m = mk();
  m.r3();
  m.foul('spine');
  m.tweak((cp) => { cp.boss.nodeId = 'hall'; });
  m.place('p1', 'mouth');
  m.place('p2', 'mouth');
  good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
  m.adv(E.BELL_COOLDOWN_MS);
  good(m.cmd('p1', 'ringBell', { nodeId: 'spine' }));
  for (let i = 0; i < 4 && m.pub().score === 0; i += 1) m.adv(E.STEP_PARTY_MS);
  assert.equal(m.pub().score, 1);
  assert.equal(m.h.getLog().find((e) => e.type === 'stepped').ringer, 'p2');
  const own = ringIn(['p1', 'p2'], 'p1');
  assert.ok(own.h.getLog().some((e) => e.type === 'no-score' && e.reason === 'same-seat'));
});

test('P2-4: a solo scoring step heals a set amount, capped at full', () => {
  assert.equal(E.SOLO_STEP_HEAL, 75);
  for (const [hp, after] of [[10, 85], [60, 100]]) {
    const m = mk({ players: ['p1'] });
    m.r3();
    m.foul('spine');
    m.place('p1', 'mouth');
    good(m.cmd('p1', 'dropBell', { nodeId: 'spine' }));
    m.tweak((cp) => { cp.players[0].hp = hp; });
    m.adv(E.DROP_BELL_MS + E.STEP_SOLO_MS);
    assert.equal(m.pub().score, 1);
    assert.equal(m.hp('p1'), after);
  }
});

test('P2-5: one seat cannot take every ring', () => {
  const m = mk();
  m.r3();
  good(m.cmd('p1', 'ringBell', { nodeId: 'hall' }));
  m.adv(E.BELL_COOLDOWN_MS);
  assert.equal(code(m.cmd('p1', 'ringBell', { nodeId: 'hall' })), 'COOLDOWN');
  assert.equal(m.me('p1').bellReadyInMs, E.BELL_SEAT_COOLDOWN_MS - E.BELL_COOLDOWN_MS);
  assert.equal(m.me('p2').bellReadyInMs, 0);
  good(m.cmd('p2', 'ringBell', { nodeId: 'hall' }));
});

test('r2: a solo camera that returns late in a mark gets a fresh full warning', () => {
  const m = mk({ players: ['p1'] });
  m.r3();
  m.foul('corner-b', { goneAt: 1e9 });
  m.place('p1', 'hall-fork');
  m.tweak((cp) => { cp.lastImpactAt = -1e9; });
  m.adv(1);
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(m.pub().mark.tellInMs - 1000);
  m.h.setTrackingState('p1', 'tracking', m.now());
  assert.equal(m.pub().mark.tellInMs, E.MARK_MS);
});

test('r2: a save from before the ringer list still scores, and the same room can be rung again', () => {
  for (const again of [false, true]) {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3();
    m.foul('spine');
    m.place('p1', 'mouth');
    m.place('p2', 'mouth');
    good(m.cmd('p2', 'ringBell', { nodeId: 'spine' }));
    m.tweak((cp) => { delete cp.noise.by; cp.bellReadyAt = 0; });
    if (again) good(m.cmd('p1', 'ringBell', { nodeId: 'spine' }));
    m.adv(4000);
    assert.equal(m.pub().score, 1);
  }
});

test('r2: a seat gone before the tell began is not hit by it', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p2', 'corner-b');
  m.place('p3', 'corner-b');
  m.h.setConnected('p3', false, m.now());
  m.adv(5000);
  good(m.cmd('p2', 'takeBait'));
  m.adv(2500);
  assert.equal(m.hp('p2'), 80);
  assert.equal(m.hp('p3'), 100);
});

test('r2: the bell also has a short cooldown shared by every seat', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3();
  m.place('p1', 'mouth');
  m.place('p2', 'mouth');
  good(m.cmd('p1', 'ringBell', { nodeId: 'spine' }));
  m.adv(3999);
  assert.equal(code(m.cmd('p2', 'ringBell', { nodeId: 'mouth' })), 'COOLDOWN');
  m.adv(1);
  good(m.cmd('p2', 'ringBell', { nodeId: 'mouth' }));
});

test('P2-6: dropping the connection across the impact does not dodge a locked spit', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p2', 'corner-b');
  good(m.cmd('p2', 'takeBait'));
  m.adv(2499);
  m.h.setConnected('p2', false, m.now());
  m.adv(2);
  m.h.setConnected('p2', true, m.now());
  assert.equal(m.hp('p2'), 80);
});

test('P2-8: an acid tick at 1 HP writes the same public line as any other', () => {
  const lines = [50, 1].map((hp) => {
    const m = mk();
    m.r3();
    m.foul('corner-a', { sour: true, goneAt: 1e9 });
    m.tweak((cp) => { cp.players[0].hp = hp; });
    good(m.cmd('p1', 'move', { toNodeId: 'corner-a' }));
    return m.h.getLog().filter((e) => e.type === 'damage').length;
  });
  assert.deepEqual(lines, [1, 1]);
});

// kills the mutants the review found surviving
test('gag stays clear of a re-telegraphed spit after ALL-STOP; solo gags half as often', () => {
  const m = gagSetup();
  m.adv(E.GAG_FIRST_MS - 100);
  m.place('p2', 'hall');
  m.tweak((cp) => { cp.boss.gagAt = cp.ht + 100; });
  m.adv(100);
  good(m.cmd('p2', 'takeBait'));
  m.adv(E.BAIT_DELAY_MS);
  assert.deepEqual(m.pub().attacks.map((a) => a.kind).sort(), ['gag', 'spit']);
  good(m.cmd('p2', 'allStop'));
  good(m.cmd('p1', 'resume'));
  const [gag, spit] = ['gag', 'spit'].map((k) => m.pub().attacks.find((a) => a.kind === k).hitInMs);
  assert.ok(Math.abs(gag - spit) >= E.GAG_CLEAR_MS, `${gag} ${spit}`);

  const s = mk({ players: ['p1'] });
  s.toR3();
  s.tweak((cp) => { cp.zombies = []; cp.round.nextRefillAt = 1e9; cp.lastImpactAt = 1e9; });
  s.place('p1', 'mouth');
  s.adv(E.GAG_FIRST_MS);
  assert.equal(E.GAG_EVERY_SOLO_MS, 36000);
  s.adv(E.GAG_EVERY_SOLO_MS - 1);
  assert.equal(s.pub().attacks.length, 0);
  s.adv(1);
  assert.equal(s.pub().attacks[0].kind, 'gag');
});

test('a new ring re-aims without resetting the hop clock; a tracking-lost hero is never marked', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3();
  m.place('p1', 'spine');
  m.place('p2', 'spine');
  good(m.cmd('p1', 'ringBell', { nodeId: 'hall-fork' }));
  m.adv(E.BELL_COOLDOWN_MS - 1);
  m.tweak((cp) => { cp.bellReadyAt = 0; cp.boss.hopAt = cp.ht + 1; });
  good(m.cmd('p2', 'ringBell', { nodeId: 'tribute-door' }));
  assert.equal(m.pub().spitter.nextHopInMs, 1);
  m.h.setTrackingState('p1', 'lost', m.now());
  m.tweak((cp) => { cp.lastImpactAt = -1e9; });
  m.adv(1);
  assert.equal(m.pub().mark.playerId, 'p2');
});

// ============================================================ 10. pacing with engine bots
test('pacing per party size: ordinary wins 90%+ in 90-180 s with damage, sloppy wins 60-90% (200 runs), careful wins', () => {
  // sloppy sits near the 90% cap, so 40 runs would pass or fail by chance: it gets 200
  const rows = table([1, 2, 3, 4, 5, 6, 7, 8], (profile) => (profile === 'sloppy' ? 200 : 40));
  if (process.env.SPITTER_PACING_LOG) console.log(rows.map((r) => JSON.stringify(r)).join('\n'));
  for (const r of rows) {
    const label = JSON.stringify(r);
    assert.ok(r.medDmg > 0, label);
    if (r.profile === 'ordinary') {
      assert.ok(r.wins >= 36, label);
      assert.ok(r.medS >= 90 && r.medS <= 180, label);
    }
    if (r.profile === 'sloppy') assert.ok(r.wins >= r.of * 0.6 && r.wins <= r.of * 0.9, label);
    if (r.profile === 'careful') assert.ok(r.wins >= 38, label);
  }
});

module.exports = { play, table };
