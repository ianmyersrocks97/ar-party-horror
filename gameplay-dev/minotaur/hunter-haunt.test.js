'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const H = require('./hunter-haunt.js');
const { createMulberry32 } = require('./haunt-kit.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pad3 = (v) => String(v).padStart(3, '0');
const HOST_PLAYERS = ['p1', 'p2'];
const code = (r) => (r && r.error && r.error.code) || null;

// ------------------------------------------------------------ harness
function mk(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = H.createHunterHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts));
  const ids = opts.players || HOST_PLAYERS;
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const holds = new Map(); // pid -> channelId, heartbeated by adv()
  const still = new Set(); // pids that send a "still" pose sample every slice
  const m = {
    h,
    ids,
    host: ids[0],
    now: () => now,
    cmd: (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `c${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now),
    raw: (ms) => { now += ms; h.advanceTo(now); },
    // advance in <=500 ms slices, heartbeating every registered hold and feeding pose samples
    adv: (ms) => {
      let left = ms;
      while (left > 0) {
        const piece = Math.min(500, left);
        now += piece; h.advanceTo(now); left -= piece;
        for (const [pid, channelId] of holds) m.cmd(pid, 'holdAck', { channelId });
        for (const pid of still) m.cmd(pid, 'reportMotion', { isStill: true });
      }
    },
    keep: (pid, channelId) => holds.set(pid, channelId),
    unkeep: (pid) => holds.delete(pid),
    feed: (pid, on = true) => (on ? still.add(pid) : still.delete(pid)),
    snap: (pid) => h.getSnapshot(pid || ids[0]),
    tweak: (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); return cp; },
    place: (pid, nodeId) => m.tweak((cp) => { cp.players.find((p) => p.id === pid).nodeId = nodeId; }),
    me: (pid) => m.snap(pid).you,
    hpOf: (pid) => m.snap(pid).you.hp,
    pub: (pid) => m.snap(pid).haunt,
    hv: (pid) => m.snap(pid || ids[0]).haunt.hunter,
    dir: () => h.getDirectorSnapshot(),
  };
  m.begin = () => m.cmd(m.host, 'begin');
  m.start = () => { m.begin(); return m.cmd(m.host, 'start'); };
  m.killAll = () => { m.tweak((cp) => { for (const e of cp.hatch) e.status = 'DEAD'; }); m.cmd(m.host, 'cancel'); };
  m.toR2 = () => { m.start(); m.killAll(); assert.equal(h.getPhase(), 'BREATHER_1'); m.cmd(m.host, 'skipBreather'); assert.equal(h.getPhase(), 'R2'); };
  m.toWave2 = () => { m.toR2(); m.killAll(); };
  m.toR3 = (cold = false) => {
    m.toWave2();
    m.tweak((cp) => { for (const e of cp.hatch) e.status = 'DEAD'; cp.round.practiceDone = true; });
    m.cmd(m.host, 'cancel');
    assert.equal(h.getPhase(), 'BREATHER_2');
    m.cmd(m.host, 'skipBreather');
    assert.equal(h.getPhase(), 'R3');
    if (!cold) m.tweak((cp) => { cp.round.mirrorOpensAt = cp.vt; }); // scripted scenarios use the mirror at once; the cold gate has its own test
  };
  // R3 with no hatchlings and every cadence parked far away: scripted scenarios stay deterministic
  m.calm = () => m.tweak((cp) => {
    cp.hatch = [];
    if (cp.round) cp.round.nextRefillAt = cp.vt + 1e9;
    cp.hunter.stepAt = cp.vt + 1e9;
    cp.hunter.meleeAt = cp.vt + 1e9;
    cp.hunter.beamAt = cp.vt + 1e9;
  });
  m.r3Calm = () => { m.toR3(); m.calm(); };
  m.setHunter = (nodeId, extra = {}) => m.tweak((cp) => { cp.hunter.nodeId = nodeId; Object.assign(cp.hunter, extra); });
  m.mirror = (pid = 'p1') => {
    m.place(pid, 'spine');
    const r = m.cmd(pid, 'beginMirror');
    assert.equal(r.ok, true, JSON.stringify(r));
    m.keep(pid, r.channelId);
    return r;
  };
  // R3 calm, hunter at `at`, p1 holding the mirror at spine, p2 at mouth: the standard finale stage
  m.stage = (at = 'spine') => {
    m.r3Calm();
    m.setHunter(at);
    m.place('p2', 'mouth');
    return m.mirror('p1');
  };
  m.pinIt = (striker = 'p2') => {
    const out = [];
    for (let i = 0; i < 3; i += 1) {
      if (i) m.adv(1000);
      out.push(m.cmd(striker, 'strike', { targetId: 'hunter' }));
    }
    assert.equal(out[2].pinned, true, JSON.stringify(out));
    return out;
  };
  m.tag = (pid = 'p2', id) => m.cmd(pid, 'tagHunter', { revealId: id ?? m.hv().revealId ?? 'reveal-0' });
  m.hatch = (serial, nodeId, extra = {}) => (cp) => {
    const e = Object.assign({
      id: `hatchling-${pad3(serial)}`, serial, wave: 1, nodeId, hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt,
      nextMoveAt: cp.vt + 4000, nextAttackAt: cp.vt + 6000,
    }, extra);
    cp.hatch.push(e);
    cp.hatchN = Math.max(cp.hatchN, serial);
  };
  return m;
}

const logTypes = (m) => m.h.getLog().map((e) => e.type);

// ============================================================ 0. exports and owner locks
test('exports: engine API matches the demon surface; scenario id from the extra-haunts slice; owner locks are the constants', () => {
  assert.equal(H.SCENARIO_ID, 'H3-02.no-more-hiding');
  assert.equal(H.createHaunt, H.createHunterHaunt);
  assert.equal(H.BOSS_HP, 200);
  assert.equal(H.HUNTER_HIT_DAMAGE, 20);
  assert.equal(H.STRIKE_DAMAGE, 20);
  assert.equal(H.SUPPRESS_DAMAGE, 50);
  assert.equal(H.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(H.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(H.MAX_RECOVERIES, 3);
  assert.equal(H.TAGS_REQUIRED, 3);
  assert.equal(H.MIN_PLAYERS, 2);
  assert.equal(H.MIRROR_NODE, 'spine');
  assert.equal(H.TAG_NODE, 'mouth');
  assert.equal(H.THAW_HOLD_MS, 2000);
  assert.equal(H.BEAM_LOCK_MS, 3000);
  const h = H.createHunterHaunt({ roomId: 'minotaur-room-a' });
  for (const fn of ['addPlayer', 'join', 'setConnected', 'leave', 'advanceTo', 'dispatch', 'command', 'getSnapshot', 'snapshot', 'checkpoint',
    'restore', 'expireSeat', 'expireSeats', 'phase', 'getPhase', 'reportPose', 'setTrackingState', 'forceAllStop', 'getLog', 'getRecentLog']) {
    assert.equal(typeof h[fn], 'function', fn);
  }
});

test('playable nodes only: no snapshot, enemy, item or move ever touches a forbidden node', () => {
  const m = mk();
  m.start();
  const forbidden = new Set(m.snap().nodes.filter((n) => n.forbidden).map((n) => n.id));
  assert.ok(forbidden.has('cellar-mouth') && forbidden.has('stairwell') && forbidden.has('yard') && forbidden.has('sealed'));
  for (const to of forbidden) {
    m.place('p1', 'spine');
    assert.equal(code(m.cmd('p1', 'move', { toNodeId: to })), 'FORBIDDEN_NODE');
  }
  for (let i = 0; i < 40; i += 1) {
    m.adv(1000);
    for (const e of m.pub().enemies) assert.ok(!forbidden.has(e.nodeId), e.nodeId);
  }
  m.r3Calm();
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const x = mk({ seed });
    x.toR3();
    assert.ok(!forbidden.has(x.dir().director.hunterNodeId));
    assert.ok(H.HUNTER_SPAWN_NODES.includes(x.dir().director.hunterNodeId));
  }
});

test('begin rejects a layout with a disabled required room, an extra playable room or unreachable rooms', () => {
  for (const change of [
    (g) => { g.get('spine').forbidden = true; },
    (g) => { g.get('cellar-mouth').forbidden = false; g.get('cellar-mouth').tags = []; },
    (g) => { g.get('hall').connections = []; },
  ]) {
    const m = mk();
    change(m.h.getGraph());
    assert.equal(code(m.begin()), 'INVALID_LAYOUT');
    assert.equal(m.h.getPhase(), 'LOBBY');
    assert.deepEqual(m.pub().floorItems, []);
  }
});

// ============================================================ 1. setup / solo rule (spec sections 3, 4)
test('solo is impossible and declared BEFORE start: lobby notice, SOLO_IMPOSSIBLE, still a lobby', () => {
  const m = mk({ players: ['p1'] });
  const lobby = m.snap().haunt;
  assert.equal(lobby.soloRule, 'impossible');
  assert.equal(lobby.soloNotice, 'solo: impossible');
  assert.equal(lobby.minPlayers, 2);
  const r = m.begin();
  assert.equal(code(r), 'SOLO_IMPOSSIBLE');
  assert.equal(m.h.getPhase(), 'LOBBY');
  assert.equal(m.h.addPlayer({ id: 'p2' }).ok, true); // a second seat lifts the notice and begin works
  assert.equal(m.snap().haunt.soloNotice, null);
  assert.equal(m.begin().ok, true);
});

test('begin: host-only, lobby-only, every seat connected; boss HP 200; no solo notice', () => {
  const m = mk();
  assert.equal(code(m.cmd('p2', 'begin')), 'NOT_HOST');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  const r = m.begin();
  assert.equal(r.ok, true);
  assert.equal(r.bossHpMax, 200);
  assert.equal(r.soloNotice, null);
  assert.equal(code(m.cmd('p1', 'begin')), 'WRONG_PHASE');
  assert.equal(m.hv().maxHp, 200);
});

test('no late joins and the party is capped at eight', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.h.addPlayer({ id: 'late' })), 'HAUNT_STARTED');
  const full = H.createHunterHaunt({ roomId: 'minotaur-room-a' });
  for (let i = 1; i <= 8; i += 1) assert.equal(full.addPlayer({ id: `q${i}` }).ok, true);
  assert.equal(code(full.addPlayer({ id: 'q9' })), 'FULL');
});

test('begin places N uniquely identified spent throwables at hall and nothing else', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.begin();
  assert.deepEqual(m.pub().floorItems, [{ nodeId: 'hall', typeId: 'SPENT_THROWABLE', count: 3 }]);
  assert.deepEqual(m.me('p1').nearbyItems, ['throwable-1', 'throwable-2', 'throwable-3']);
});

test('start: host only, PREP only, every reserved seat connected; PREP has no find quota', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.cmd('p2', 'start')), 'NOT_HOST');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'start')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  assert.equal(m.cmd('p1', 'start').ok, true);
  assert.equal(m.h.getPhase(), 'R1');
  assert.equal(code(m.cmd('p1', 'start')), 'WRONG_PHASE');
});

test('invented verbs are not commands: hitHunter / throwItem / finishMirror are UNKNOWN_COMMAND; strike never takes an amount', () => {
  const m = mk();
  m.r3Calm();
  for (const t of ['hitHunter', 'throwItem', 'finishMirror', 'hitBrute']) assert.equal(code(m.cmd('p1', t, { amount: 200, targetId: 'hunter' })), 'UNKNOWN_COMMAND');
  for (const k of ['amount', 'damage', 'hp']) assert.equal(code(m.cmd('p1', 'strike', { targetId: 'hunter', [k]: 999 })), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'strike', {})), 'INVALID_COMMAND');
});

// ============================================================ 2. round flow (spec section 4)
test('R1: three hatchlings spawn corner-a, corner-b, spine with stable public serials; no hunter', () => {
  const m = mk();
  m.start();
  assert.deepEqual(m.pub().enemies.map((e) => [e.id, e.nodeId]), [['hatchling-001', 'corner-a'], ['hatchling-002', 'corner-b'], ['hatchling-003', 'spine']]);
  assert.equal(m.hv().present, false);
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'WRONG_PHASE');
});

test('R1: every 4000 ms a hatchling takes one shortest legal hop toward the nearest able hero', () => {
  const m = mk();
  m.start();
  m.raw(3999);
  assert.equal(m.pub().enemies.find((e) => e.id === 'hatchling-001').nodeId, 'corner-a');
  m.raw(1);
  assert.equal(m.pub().enemies.find((e) => e.id === 'hatchling-001').nodeId, 'hall');
});

test('R1: first attack check at spawn+6000, a 1000 ms public tell, then exactly one 10-damage hit on the locked target', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.hatch = cp.hatch.slice(0, 1); });
  m.raw(5999);
  assert.deepEqual(m.pub().attacks, []);
  m.raw(1);
  const [atk] = m.pub().attacks;
  assert.equal(atk.kind, 'hatchling');
  assert.equal(atk.targetId, 'p1');
  assert.equal(atk.hitInMs, 1000);
  m.raw(999);
  assert.equal(m.hpOf('p1'), 100);
  m.raw(1);
  assert.equal(m.hpOf('p1'), 90);
  assert.deepEqual(m.pub().attacks, []);
});

test('phantom hits: a hatchling that dies or is stunned during its tell never lands it', () => {
  for (const kill of [true, false]) {
    const m = mk();
    m.start();
    m.tweak((cp) => { cp.hatch = cp.hatch.slice(0, 1); });
    m.raw(6000);
    assert.equal(m.pub().attacks.length, 1);
    if (kill) { assert.equal(m.cmd('p1', 'strike', { targetId: 'hatchling-001' }).dead, true); } else {
      m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
      assert.equal(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'hatchling-001' }).ok, true);
    }
    assert.deepEqual(m.pub().attacks, []);
    m.raw(5000);
    assert.equal(m.hpOf('p1'), 100);
  }
});

test('sidestep: only the last 500 ms of a tell evades; earlier is SIDESTEP_TOO_EARLY; none is NO_CHARGE', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p1', 'sidestep')), 'NO_CHARGE');
  m.tweak((cp) => { cp.hatch = cp.hatch.slice(0, 1); });
  m.raw(6000);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'SIDESTEP_TOO_EARLY');
  m.raw(500);
  assert.equal(m.cmd('p1', 'sidestep').dodged, 1);
  m.raw(2000);
  assert.equal(m.hpOf('p1'), 100);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'dodged'));
});

test('R1 clear: all three dead -> BREATHER_1, full heal in place, 45 s breather with no attacks', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.players[0].hp = 10; });
  m.killAll();
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  assert.equal(m.hpOf('p1'), 100);
  assert.deepEqual(m.pub().enemies, []);
  assert.equal(m.pub().breather.remainingMs, 45000);
  m.raw(44999);
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  m.raw(1);
  assert.equal(m.h.getPhase(), 'R2');
});

test('AR positions survive PREP, round clear and a skipped breather (no logical teleport to hall)', () => {
  const m = mk();
  m.begin();
  m.cmd('p1', 'move', { toNodeId: 'corner-a' });
  m.cmd('p1', 'start');
  assert.equal(m.me('p1').nodeId, 'corner-a');
  m.killAll();
  assert.equal(m.me('p1').nodeId, 'corner-a');
  m.place('p2', 'mouth');
  m.cmd('p1', 'skipBreather');
  assert.equal(m.h.getPhase(), 'R2');
  assert.equal(m.me('p1').nodeId, 'corner-a');
  assert.equal(m.me('p2').nodeId, 'mouth');
});

test('skipBreather is host-only and only inside a breather', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p1', 'skipBreather')), 'WRONG_PHASE');
  m.killAll();
  assert.equal(code(m.cmd('p2', 'skipBreather')), 'NOT_HOST');
  assert.equal(m.cmd('p1', 'skipBreather').ok, true);
});

test('ROUND_TIME_UP: 300000 ms per active round, announced in the snapshot, frozen by pause/stop', () => {
  const m = mk();
  m.start();
  assert.equal(m.pub().roundDeadlineInMs, 300000);
  m.tweak((cp) => { cp.hatch = []; });
  m.cmd('p1', 'allStop');
  m.raw(400000);
  assert.equal(m.pub().roundDeadlineInMs, 300000); // stopped: the clock did not move
  m.cmd('p1', 'resume');
  m.raw(299999);
  assert.equal(m.h.getPhase(), 'R1');
  m.raw(1);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'ROUND_TIME_UP');
});

test('R2: two hatchlings, no hunter yet; clearing wave one spawns wave two AND the invulnerable hunter', () => {
  const m = mk();
  m.toR2();
  assert.equal(m.pub().enemies.length, 2);
  assert.equal(m.hv().present, false);
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'HUNTER_ABSENT');
  m.killAll();
  assert.equal(m.pub().enemies.length, 2);
  assert.equal(m.hv().present, true);
  assert.equal(m.hv().invulnerable, true);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.hv().nodeId, null);
  assert.ok(logTypes(m).includes('hunter-arrived'));
});

test('R2: the hunter is invulnerable: strikes are rejected and consume no cooldown', () => {
  const m = mk();
  m.toWave2();
  m.setHunter('spine');
  m.mirror('p1');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'HUNTER_INVULNERABLE');
  assert.equal(m.me('p2').strikeReadyInMs, 0);
});

test('R2 clear needs all four hatchlings dead AND one practice tag; the hunter stays after the four die', () => {
  const m = mk();
  m.toWave2();
  m.setHunter('spine');
  m.tweak((cp) => { for (const e of cp.hatch) e.status = 'DEAD'; cp.hunter.stepAt = cp.vt + 1e9; cp.hunter.meleeAt = cp.vt + 1e9; cp.hunter.beamAt = cp.vt + 1e9; });
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'R2'); // dead but no practice tag yet
  assert.equal(m.hv().present, true);
  m.place('p2', 'mouth');
  const mr = m.mirror('p1');
  const r = m.tag('p2');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.practice, true);
  assert.equal(m.h.getPhase(), 'BREATHER_2');
  assert.equal(m.hv().present, false); // cleared round removes the hunter
  assert.ok(mr.revealId);
});

test('R2 practice tag: one only (PRACTICE_DONE), no damage, no count toward R3', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 1e9; cp.hunter.meleeAt = cp.vt + 1e9; cp.hunter.beamAt = cp.vt + 1e9; cp.hatch.forEach((e) => { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; }); });
  m.setHunter('mouth');
  m.mirror('p1');
  m.place('p2', 'mouth');
  assert.equal(m.tag('p2').ok, true);
  m.adv(1000);
  assert.equal(code(m.tag('p2')), 'PRACTICE_DONE');
  assert.equal(m.hv().hp, 200);
  assert.equal(m.hv().practiceTagged, true);
});

test('R3 starts fresh: hunter present and camouflaged, N hatchlings, zero recoveries, no tags', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  assert.equal(m.hv().present, true);
  assert.equal(m.hv().invulnerable, false);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.hv().nodeId, null);
  assert.equal(m.hv().recoveries, 0);
  assert.equal(m.hv().hp, 200);
  assert.equal(m.pub().enemies.length, 3);
  assert.equal(m.hv().pinned, false);
});

test('R3 refill: every 30000 ms back up to N live, never accumulating missed refills, even during a pin', () => {
  const m = mk();
  m.toR3();
  m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 1e9; cp.hunter.meleeAt = cp.vt + 1e9; cp.hunter.beamAt = cp.vt + 1e9; cp.hatch.forEach((e) => { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; }); });
  m.killAll();
  assert.equal(m.pub().enemies.length, 0);
  m.raw(29999);
  assert.equal(m.pub().enemies.length, 0);
  m.raw(1);
  assert.equal(m.pub().enemies.length, 2);
  m.raw(60000); // two refill beats pass with the party at full strength: nothing accumulates
  assert.equal(m.pub().enemies.length, 2);
});

// ============================================================ 3. the hunter (spec section 5)
test('hunter arrival: a seeded pick among the far-side nodes, at least two hops from every living hero when one exists', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed += 1) {
    const m = mk({ seed, matchNonce: seed * 5 });
    m.toR3();
    const at = m.dir().director.hunterNodeId;
    seen.add(at);
    assert.ok(H.HUNTER_SPAWN_NODES.includes(at), at);
  }
  assert.ok(seen.size >= 2, `spawn pick never varied: ${Array.from(seen)}`);
  const wave2 = mk();
  wave2.toWave2(); // the R2 arrival is seeded and private too
  assert.ok(H.HUNTER_SPAWN_NODES.includes(wave2.dir().director.hunterNodeId));
});

test('hunter spawn skips a node a hero stands within one hop of', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const m = mk({ seed, matchNonce: seed });
    m.toWave2();
    m.tweak((cp) => { cp.players[0].nodeId = 'corner-a'; cp.players[1].nodeId = 'corner-a'; });
    // R3 entry re-spawns: advance to R3 with both heroes at corner-a (1 hop from hall, 1 from corner-b)
    m.tweak((cp) => { for (const e of cp.hatch) e.status = 'DEAD'; cp.round.practiceDone = true; });
    m.cmd('p1', 'cancel');
    m.cmd('p1', 'skipBreather');
    const at = m.dir().director.hunterNodeId;
    assert.ok(H.HUNTER_SPAWN_NODES.includes(at));
    assert.equal(at, 'tribute-door', `seed ${seed}: corner-a and corner-b are within one hop of corner-a`);
  }
});

test('hunter hunts: one hop every 3000 ms toward the nearest able hero; stays when co-located', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('corner-a', { stepAt: m.now() - 1000 + 1000 });
  m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 3000; });
  m.raw(2999);
  assert.equal(m.dir().director.hunterNodeId, 'corner-a');
  m.raw(1);
  assert.equal(m.dir().director.hunterNodeId, 'hall');
  m.raw(3000);
  assert.equal(m.dir().director.hunterNodeId, 'hall'); // co-located with the party at hall: no further move
});

test('hunter paths toward the latest ping node, not the nearest hero, and a stale ping stops steering', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p3', 'mouth');
  m.setHunter('hall-fork');
  m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 1000; });
  assert.equal(m.cmd('p2', 'sidestep').ok, false); // failed command: no noise
  m.cmd('p2', 'pickupItem', { itemId: 'throwable-1' }); // wrong node: still no noise
  assert.equal(m.dir().director.ping, null);
  m.place('p1', 'corner-a');
  m.tweak((cp) => { cp.hatch.push({ id: 'hatchling-009', serial: 9, wave: 1, nodeId: 'corner-a', hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); });
  assert.equal(m.cmd('p1', 'strike', { targetId: 'hatchling-009' }).ok, true); // a strike makes noise at corner-a
  assert.equal(m.dir().director.ping.nodeId, 'corner-a');
  m.raw(1000); // hall-fork -> hall (toward corner-a), not toward the nearer hero at mouth
  assert.equal(m.dir().director.hunterNodeId, 'hall');
});

test('hunter melee: first check at +6000, public 1500 ms tell naming source hunter and the target, then exactly 20 damage', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('hall');
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt + 6000; });
  m.raw(5999);
  assert.deepEqual(m.pub().attacks, []);
  m.raw(1);
  const [atk] = m.pub().attacks;
  assert.deepEqual([atk.kind, atk.sourceId, atk.targetId, atk.hitInMs], ['hunter-melee', 'hunter', 'p1', 1500]);
  assert.equal(JSON.stringify(m.pub().attacks).includes('hall'), false); // the tell never names the hunter's node
  m.raw(1499);
  assert.equal(m.hpOf('p1'), 100);
  m.raw(1);
  assert.equal(m.hpOf('p1'), 80);
});

test('hunter melee prefers the ping emitter in range and never targets a mirror holder (the mirror reflects it)', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'spine');
  m.place('p2', 'mouth');
  m.setHunter('spine');
  const mr = m.cmd('p1', 'beginMirror');
  m.keep('p1', mr.channelId);
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt + 1; });
  m.adv(1);
  assert.equal(m.pub().attacks[0].targetId, 'p2'); // p1 holds the mirror: skipped although it is co-located
  m.adv(1500);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(m.hpOf('p2'), 80);
});

test('a hero who starts the mirror under an already-aimed melee tell is reflected, never hit', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'spine');
  m.setHunter('spine');
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt + 1; });
  m.raw(1);
  assert.equal(m.pub().attacks[0].targetId, 'p1');
  const mr = m.cmd('p1', 'beginMirror');
  m.keep('p1', mr.channelId);
  m.adv(1500);
  assert.equal(m.hpOf('p1'), 100);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'reflected'));
});

test('hunter melee is dodgeable (last 500 ms) and a hunter does not move while an attack is in flight', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('hall');
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt + 1; cp.hunter.stepAt = cp.vt + 1200; });
  m.raw(1);
  m.raw(1000);
  assert.equal(m.cmd('p1', 'sidestep').dodged, 1);
  assert.equal(m.dir().director.hunterNodeId, 'hall');
  m.raw(2000);
  assert.equal(m.hpOf('p1'), 100);
});

test('the hunter does nothing while pinned and a pin drops its in-flight tell', () => {
  const m = mk();
  m.stage('spine');
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt + 1500; });
  const out = [m.cmd('p2', 'strike', { targetId: 'hunter' })];
  m.adv(1000);
  out.push(m.cmd('p2', 'strike', { targetId: 'hunter' }));
  m.adv(500); // the tell starts at +1500 and would land at +3000
  assert.equal(m.pub().attacks.filter((a) => a.kind === 'hunter-melee').length, 1);
  m.adv(500);
  out.push(m.cmd('p2', 'strike', { targetId: 'hunter' }));
  assert.equal(out[2].pinned, true, JSON.stringify(out));
  assert.deepEqual(m.pub().attacks, []);
  m.adv(5000);
  assert.equal(m.hpOf('p2'), 100);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-cancelled' && e.reason === 'hunter-pinned'));
});

// ============================================================ 4. mirror and reveal (spec section 6)
test('beginMirror: every error code, one exclusive holder, public revealId, noise', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toWave2();
  m.setHunter('hall');
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'WRONG_NODE');
  m.place('p1', 'spine');
  m.place('p3', 'spine');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'beginMirror')), 'WRONG_NODE');
  const r = m.cmd('p1', 'beginMirror');
  assert.equal(r.ok, true);
  assert.match(r.revealId, /^reveal-\d+$/);
  assert.equal(code(m.cmd('p3', 'beginMirror')), 'MIRROR_IN_USE');
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'ALREADY_CHANNELLING');
  assert.equal(m.pub().mirror.holderId, 'p1');
  assert.equal(m.dir().director.ping.pid, 'p1');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').downed = true; });
  assert.equal(code(m.cmd('p3', 'beginMirror')), 'PLAYER_DOWNED');
});

test('the hunter is revealed exactly while the mirror hold stands; cancel hides it immediately; a new hold has a new revealId', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('corner-b');
  assert.equal(m.hv().revealed, false);
  assert.equal(m.hv().nodeId, null);
  const a = m.mirror('p1');
  assert.equal(m.hv().revealed, true);
  assert.equal(m.hv().nodeId, 'corner-b');
  assert.equal(m.hv().revealId, a.revealId);
  assert.equal(m.hv('p2').nodeId, 'corner-b'); // every viewer, and the TV
  assert.equal(m.h.getSnapshot(null).haunt.hunter.nodeId, 'corner-b');
  m.unkeep('p1');
  assert.equal(m.cmd('p1', 'cancel', { channelId: a.channelId }).cancelled, true);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.hv().nodeId, null);
  assert.equal(m.hv().revealId, null);
  const b = m.cmd('p1', 'beginMirror');
  assert.notEqual(b.revealId, a.revealId);
  assert.ok(m.h.getLog().some((e) => e.type === 'hunter-hidden'));
});

test('mirror lease: only holdAck renews it; other accepted commands do not; 1499 ms survives, 1500 ms lapses and hides the hunter', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('spine');
  m.place('p1', 'spine');
  const a = m.cmd('p1', 'beginMirror');
  m.raw(1499);
  assert.equal(m.hv().revealed, true);
  assert.equal(m.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  m.raw(1499);
  assert.equal(m.hv().revealed, true);
  m.raw(1);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.me('p1').hold, null);
  const b = m.cmd('p1', 'beginMirror');
  for (let i = 0; i < 5; i += 1) { m.raw(300); m.cmd('p1', 'tagHunter', { revealId: 'x' }); m.cmd('p1', 'sidestep'); } // 1500 ms of non-ack traffic
  assert.equal(m.hv().revealed, false);
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
});

test('moving, damage, tracking loss, downing and disconnect all end the mirror and hide the hunter at once', () => {
  for (const how of ['move', 'damage', 'tracking', 'disconnect']) {
    const m = mk();
    m.r3Calm();
    m.setHunter('spine');
    m.mirror('p1');
    assert.equal(m.hv().revealed, true, how);
    if (how === 'move') m.cmd('p1', 'move', { toNodeId: 'mouth' });
    if (how === 'damage') {
      m.tweak((cp) => m.hatch(9, 'spine', { nextMoveAt: 1e12, nextAttackAt: cp.vt + 1 })(cp));
      m.adv(1100);
    }
    if (how === 'tracking') m.h.setTrackingState('p1', 'lost', m.now());
    if (how === 'disconnect') m.h.setConnected('p1', false, m.now());
    assert.equal(m.hv('p2').revealed, false, how);
    assert.equal(m.hv('p2').nodeId, null, how);
  }
  const m = mk(); // a downed holder: the kit cancels its hold
  m.r3Calm();
  m.setHunter('spine');
  m.mirror('p1');
  m.tweak((cp) => { cp.hatch.push({ id: 'hatchling-009', serial: 9, wave: 1, nodeId: 'spine', hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); cp.players[0].hp = 10; });
  m.unkeep('p1');
  m.tweak((cp) => { cp.hatch[0].nextAttackAt = cp.vt + 1; });
  m.adv(1100);
  assert.equal(m.me('p1').downed, true);
  assert.equal(m.hv('p2').revealed, false);
});

test('allStop hides the hunter, cancels the mirror (one hold-cancelled), bumps the generation once; resume does not restore the hold', () => {
  const m = mk();
  m.r3Calm();
  m.setHunter('spine');
  m.mirror('p1');
  assert.equal(m.cmd('p2', 'allStop').ok, true);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.h.checkpoint().holds.length, 0);
  assert.equal(m.h.getLog().filter((e) => e.type === 'hold-cancelled' && e.kind === 'mirror').length, 1);
  assert.equal(m.cmd('p1', 'resume').ok, true);
  assert.equal(m.hv().revealed, false);
  assert.equal(m.h.getStopGeneration(), 1);
});

// ============================================================ 5. strike, threshold, pin and recovery (spec section 6)
test('strike hunter errors in order: absent, invulnerable, hidden (same answer near or far), cooldown, out of range, no amount', () => {
  const m = mk();
  m.toR3();
  m.calm();
  m.place('p2', 'mouth');
  m.setHunter('hall');
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'HUNTER_HIDDEN');
  m.setHunter('mouth');
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'HUNTER_HIDDEN'); // identical near or far: no distance oracle
  m.mirror('p1');
  m.setHunter('hall');
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'OUT_OF_RANGE');
  m.setHunter('spine');
  assert.equal(m.cmd('p2', 'strike', { targetId: 'hunter' }).ok, true);
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'COOLDOWN');
  assert.equal(m.hv().hp, 180);
  assert.equal(m.me('p2').strikeReadyInMs, 1000);
  m.raw(1000);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'hunter' }).error.code, 'ALREADY_CHANNELLING'); // the mirror holder is busy
});

test('threshold: 50 damage inside 5000 ms pins the hunter for 12000 ms; the crossing hit owns the Striker', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.stage('spine');
  m.place('p3', 'mouth');
  assert.equal(m.cmd('p2', 'strike', { targetId: 'hunter' }).pinned, false);
  m.adv(1000);
  assert.equal(m.cmd('p3', 'strike', { targetId: 'hunter' }).pinned, false);
  m.adv(1000);
  const third = m.cmd('p2', 'strike', { targetId: 'hunter' });
  assert.equal(third.pinned, true);
  assert.equal(m.hv().pinned, true);
  assert.equal(m.hv().fall.strikerId, 'p2');
  assert.equal(m.hv().fall.remainingMs, 12000);
  assert.equal(m.snap('p3').players.find((p) => p.id === 'p2').roles.striker, true);
  assert.equal(m.hv().hp, 140);
});

test('threshold window is (now-5000, now]: a hit exactly 5000 ms old no longer counts, 4999 still does', () => {
  for (const [gap, pins] of [[2500, true], [2501, false]]) {
    const m = mk();
    m.stage('spine');
    m.cmd('p2', 'strike', { targetId: 'hunter' });
    m.adv(gap);
    m.cmd('p2', 'strike', { targetId: 'hunter' });
    m.adv(5000 - gap - 1 + 0);
    // first hit at t0, second at t0+gap, third at t0+4999 (inside) or t0+5000 (first hit leaves the window)
    m.adv(pins ? 0 : 1);
    const r = m.cmd('p2', 'strike', { targetId: 'hunter' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.pinned, pins, `gap ${gap}`);
  }
});

test('pinned hunter: position frozen, further damage rejected, active HP floors at 1, window ends exclusively at +12000', () => {
  const m = mk();
  m.stage('spine');
  m.tweak((cp) => { cp.hunter.hp = 30; });
  m.pinIt('p2');
  assert.equal(m.hv().hp, 1); // floored, never zero: no HP-only fall or win
  m.adv(1000);
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'HUNTER_PINNED');
  m.adv(10999);
  assert.equal(m.hv().pinned, true);
  assert.equal(m.hv().recoveries, 0);
  m.adv(1);
  assert.equal(m.hv().pinned, false);
  assert.equal(m.hv().recoveries, 1);
});

test('an expired pin is ONE recovery: window closed, tags and history cleared, HP SET to exactly 50% of max, cadence restarted', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  assert.equal(m.tag('p2').ok, true); // one tag inside the pin
  assert.equal(m.hv().fall.tags, 1);
  m.adv(12000);
  const v = m.hv();
  assert.equal(v.pinned, false);
  assert.equal(v.fall, null);
  assert.equal(v.recoveries, 1);
  assert.equal(v.hp, 100); // SET to 50% of 200, not healed by +50%
  assert.equal(m.h.getLog().filter((e) => e.type === 'hunter-recovered').length, 1);
  assert.equal(m.h.checkpoint().hitWindow.length, 0);
  const cp = m.h.checkpoint();
  const recAt = m.h.getLog().find((e) => e.type === 'hunter-recovered').t;
  assert.equal(cp.hunter.stepAt, recAt + H.HUNTER_STEP_MS);
  assert.equal(cp.hunter.meleeAt, recAt + H.HUNTER_MELEE_EVERY_MS);
  // tags do not carry over: a fresh pin starts at zero
  m.adv(1000);
  m.pinIt('p2');
  assert.equal(m.hv().fall.tags, 0);
});

test('three recoveries -> FAILED HUNTER_RECOVERED_X3, and the counter starts at zero each R3', () => {
  const m = mk();
  m.stage('spine');
  for (let i = 1; i <= 3; i += 1) {
    m.adv(1000);
    m.pinIt('p2');
    m.adv(12000);
    if (i < 3) assert.equal(m.h.getPhase(), 'R3');
    assert.equal(m.hv().recoveries, i);
  }
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'HUNTER_RECOVERED_X3');
  const fresh = mk();
  fresh.toR3();
  assert.equal(fresh.hv().recoveries, 0);
});

test('a pin ending and a mirror lapse in the same instant are still ONE recovery', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.unkeep('p1');
  m.raw(11999);
  m.raw(1); // the unrenewed mirror lease and the pin end both fall due
  assert.equal(m.hv().recoveries, 1);
  assert.equal(m.h.getLog().filter((e) => e.type === 'hunter-recovered').length, 1);
});

test('allStop mid-pin costs no recovery; resume restores the logical phase; the pin keeps only its remaining window', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(3000);
  const left = m.hv().fall.remainingMs;
  m.cmd('p1', 'allStop');
  m.raw(60000);
  m.cmd('p1', 'resume');
  assert.equal(m.hv().recoveries, 0);
  assert.equal(m.hv().fall.remainingMs, left);
  m.raw(left);
  assert.equal(m.hv().recoveries, 1);
});

// ============================================================ 6. tags and the win (spec section 6)
test('tagHunter errors: phase, revealId required, busy, not at mouth, hidden, stale reveal, range, cooldown, not pinned', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: 'reveal-1' })), 'WRONG_PHASE');
  m.r3Calm();
  m.setHunter('spine');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'tagHunter', {})), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: 'reveal-1' })), 'HUNTER_HIDDEN');
  const a = m.mirror('p1');
  assert.equal(code(m.cmd('p1', 'tagHunter', { revealId: a.revealId })), 'ALREADY_CHANNELLING'); // the holder can never tag
  m.place('p2', 'spine');
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: a.revealId })), 'NOT_AT_TAG_NODE');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: 'reveal-99' })), 'STALE_REVEAL');
  m.setHunter('hall');
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: a.revealId })), 'OUT_OF_RANGE');
  m.setHunter('spine');
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: a.revealId })), 'HUNTER_NOT_PINNED');
});

test('WIN: three tags from mouth inside one pin while a different hero holds the mirror -> COMPLETE HUNTER_EXPOSED', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  const t1 = m.tag('p2');
  assert.deepEqual([t1.ok, t1.count, t1.exposed], [true, 1, false]);
  assert.equal(code(m.tag('p2')), 'COOLDOWN');
  m.adv(1000);
  assert.equal(m.tag('p2').count, 2);
  m.adv(1000);
  const t3 = m.tag('p2');
  assert.equal(t3.exposed, true);
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.pub().outcome, 'HUNTER_EXPOSED');
  assert.equal(m.h.checkpoint().holds.length, 0);
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'WRONG_PHASE');
});

test('no solo carry: a lone survivor can neither win nor start over; tags need the mirror from a different hero', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  m.unkeep('p1');
  m.cmd('p1', 'cancel', { channelId: m.me('p1').hold.id }); // the mirror holder drops
  assert.equal(code(m.tag('p2')), 'HUNTER_HIDDEN');
  assert.equal(code(m.cmd('p2', 'beginMirror')), 'WRONG_NODE'); // p2 cannot hold the mirror and tag
  m.place('p2', 'spine');
  const own = m.cmd('p2', 'beginMirror');
  assert.equal(own.ok, true);
  m.keep('p2', own.channelId);
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: own.revealId })), 'ALREADY_CHANNELLING'); // busy holder cannot tag
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'ALREADY_CHANNELLING');
  assert.equal(m.h.getPhase(), 'R3');
});

test('a dropped mirror PAUSES tagging inside the pin; the count is kept until the window ends, then resets; never auto-completes', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  assert.equal(m.tag('p2').count, 1);
  m.unkeep('p1');
  m.cmd('p1', 'cancel', { channelId: m.me('p1').hold.id });
  m.adv(1000);
  assert.equal(code(m.tag('p2')), 'HUNTER_HIDDEN');
  m.place('p3', 'spine');
  const second = m.cmd('p3', 'beginMirror');
  m.keep('p3', second.channelId);
  assert.notEqual(second.revealId, m.hv().revealId === null ? '' : 'x');
  assert.equal(m.tag('p2').count, 2); // a different holder resumes the same pin's count
  m.adv(1000);
  const third = m.tag('p2');
  assert.equal(third.exposed, true);
});

test('tags need the pin Striker able: STRIKER_LOST pauses (no reassignment); thawing the striker resumes', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.stage('spine');
  m.place('p3', 'mouth');
  m.cmd('p3', 'strike', { targetId: 'hunter' });
  m.adv(1000);
  m.cmd('p3', 'strike', { targetId: 'hunter' });
  m.adv(1000);
  m.cmd('p3', 'strike', { targetId: 'hunter' }); // p3 is the Striker
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').frozen = { id: 'freeze-1', since: cp.vt }; cp.freezeN = 1; });
  assert.equal(code(m.tag('p2')), 'STRIKER_LOST');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').frozen = null; });
  assert.equal(m.tag('p2').ok, true);
});

test('a stale revealId is refused with no effect: a delayed tag from an earlier mirror never counts', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  const old = m.hv().revealId;
  m.unkeep('p1');
  m.cmd('p1', 'cancel', { channelId: m.me('p1').hold.id });
  const again = m.cmd('p1', 'beginMirror');
  m.keep('p1', again.channelId);
  m.adv(1000);
  assert.equal(code(m.cmd('p2', 'tagHunter', { revealId: old })), 'STALE_REVEAL');
  assert.equal(m.hv().fall.tags, 0);
  assert.equal(m.cmd('p2', 'tagHunter', { revealId: again.revealId }).ok, true);
});

test('resolved outcomes are final: replaying the winning tag, or a delayed duplicate, never undoes or repeats it', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  const id = m.hv().revealId;
  const cmdFor = (n) => ({ type: 'tagHunter', revealId: id, commandId: `tag-${n}`, stopGeneration: 0 });
  assert.equal(m.h.dispatch('p2', cmdFor(1), m.now()).count, 1);
  m.adv(1000);
  assert.equal(m.h.dispatch('p2', cmdFor(2), m.now()).count, 2);
  m.adv(1000);
  assert.equal(m.h.dispatch('p2', cmdFor(3), m.now()).exposed, true);
  const replay = m.h.dispatch('p2', cmdFor(3), m.now());
  assert.equal(replay.replayed, true);
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.h.getLog().filter((e) => e.type === 'hunter-tagged').length, 3);
});

test('R3 tag with the roster unsettled: the winning tag waits for the expiry batch (ROSTER_UNSETTLED), then wins', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.stage('spine');
  m.pinIt('p2');
  m.adv(1000);
  m.tag('p2');
  m.adv(1000);
  assert.equal(m.tag('p2').count, 2);
  m.adv(1000);
  m.tweak((cp) => { const p = cp.players.find((q) => q.id === 'p3'); p.connected = false; p.goneMs = 60000; }); // past grace, not yet expired
  assert.equal(code(m.tag('p2')), 'ROSTER_UNSETTLED');
  assert.equal(m.h.getPhase(), 'R3');
  m.h.expireSeats(['p3'], m.now());
  assert.equal(m.tag('p2').exposed, true);
  assert.equal(m.h.getPhase(), 'COMPLETE');
});

// ============================================================ 7. freeze beam, frozen heroes, thaw
const freeze = (m, pid, n = 1) => m.tweak((cp) => { cp.players.find((p) => p.id === pid).frozen = { id: `freeze-${n}`, since: cp.vt }; cp.freezeN = Math.max(cp.freezeN, n); });

// A REAL beam on `pid`: hunter beside it, stillness proven by host pose samples, tell, 3000 ms lock, impact.
function freezeLanding(m, pid) {
  m.feed(pid);
  m.adv(1000);
  m.tweak((cp) => { cp.hunter.nodeId = cp.players.find((p) => p.id === pid).nodeId; cp.hunter.beamAt = cp.vt + 500; });
  m.adv(500);
  assert.ok(m.pub().attacks.some((a) => a.kind === 'hunter-beam' && a.targetId === pid), 'beam tell started');
  m.adv(3000);
  m.feed(pid, false);
  assert.ok(m.me(pid).frozen, 'beam landed');
}

// R3 calm, hunter at spine, p2 proven still at mouth (one hop = in sight), beam check due in 1000 ms
function beamWorld(players) {
  const m = mk(players ? { players } : {});
  m.r3Calm();
  m.place('p2', 'mouth');
  m.feed('p2');
  m.adv(1000);
  m.setHunter('spine', { beamAt: m.h.checkpoint().vt + 1000 });
  return m;
}

test('beam: a hero proven still in sight is frozen exactly 3000 ms after the tell; the tell names the target, never the hunter node', () => {
  const m = beamWorld();
  m.adv(1000);
  const [atk] = m.pub().attacks;
  assert.deepEqual([atk.kind, atk.sourceId, atk.targetId, atk.hitInMs], ['hunter-beam', 'hunter', 'p2', 3000]);
  assert.equal(JSON.stringify(m.pub().attacks).includes('spine'), false);
  m.adv(2500);
  assert.equal(m.me('p2').frozen, null);
  m.adv(500);
  assert.deepEqual(m.me('p2').frozen, { freezeId: 'freeze-1' });
  assert.deepEqual(m.snap('p1').players.find((p) => p.id === 'p2').frozen, { freezeId: 'freeze-1' });
  assert.deepEqual(m.pub().attacks, []);
  assert.equal(m.me('p2').nodeId, 'mouth'); // frozen heroes keep their position
});

test('beam needs TRUSTED stillness: without pose samples it never starts; one lone sample with a huge steadyMs proves nothing', () => {
  const none = mk();
  none.r3Calm();
  none.place('p2', 'mouth');
  none.setHunter('spine', { beamAt: none.h.checkpoint().vt + 1000 });
  none.adv(12000);
  assert.equal(none.me('p2').frozen, null);
  assert.deepEqual(none.pub().attacks, []);
  const lone = mk();
  lone.r3Calm();
  lone.place('p2', 'mouth');
  lone.cmd('p2', 'reportMotion', { isStill: true, steadyMs: 600000 });
  lone.setHunter('spine', { beamAt: lone.h.checkpoint().vt + 1000 });
  lone.adv(12000);
  assert.deepEqual(lone.pub().attacks, []);
  assert.equal(lone.me('p2').frozen, null);
  assert.equal(code(lone.cmd('p2', 'reportMotion', {})), 'INVALID_COMMAND');
});

test('beam is dodged by moving: leaving the node breaks the lock even if the hero returns; a failed command changes nothing', () => {
  const m = beamWorld();
  m.adv(1000);
  assert.equal(m.pub().attacks.length, 1);
  m.adv(500);
  m.cmd('p2', 'move', { toNodeId: 'spine' });
  m.adv(500);
  m.cmd('p2', 'move', { toNodeId: 'mouth' });
  m.adv(2000);
  assert.equal(m.me('p2').frozen, null);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.kind === 'hunter-beam' && e.outcome === 'broken'));
  const n = beamWorld();
  n.adv(1000);
  assert.equal(code(n.cmd('p2', 'strike', { targetId: 'hatchling-404' })), 'NOT_IN_WAVE'); // refused: stillness untouched
  n.adv(3000);
  assert.deepEqual(n.me('p2').frozen, { freezeId: 'freeze-1' });
});

test('beam: sidestep cannot answer it (NO_CHARGE); line of sight is node adjacency, so two hops away is never targeted', () => {
  const m = beamWorld();
  m.adv(1000);
  assert.equal(code(m.cmd('p2', 'sidestep')), 'NO_CHARGE');
  const far = mk();
  far.r3Calm();
  far.place('p2', 'spine'); // hall -> hall-fork -> spine: two hops from a hunter at hall
  far.feed('p2');
  far.adv(1000);
  far.setHunter('hall', { beamAt: far.h.checkpoint().vt + 1000 });
  far.adv(12000);
  assert.deepEqual(far.pub().attacks.filter((a) => a.kind === 'hunter-beam'), []);
  assert.equal(far.me('p2').frozen, null);
});

test('a mirror holder is beam-immune; the beam picks another proven-still hero instead', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p3', 'mouth');
  m.setHunter('spine');
  m.mirror('p1');
  m.feed('p1');
  m.feed('p3');
  m.adv(1000);
  m.setHunter('spine', { beamAt: m.h.checkpoint().vt + 500 });
  m.adv(500);
  const beams = m.pub().attacks.filter((a) => a.kind === 'hunter-beam');
  assert.deepEqual(beams.map((a) => a.targetId), ['p3']);
});

test('frozen: every gameplay verb is FROZEN; trackingState and allStop still work; pose samples are ignored', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  freeze(m, 'p2');
  for (const [type, fields] of [['move', { toNodeId: 'spine' }], ['pickupItem', { itemId: 'throwable-1' }], ['dropItem', { itemId: 'throwable-1' }],
    ['useItem', { itemId: 'throwable-1', targetId: 'hatchling-001' }], ['strike', { targetId: 'hunter' }], ['sidestep', {}], ['beginMirror', {}],
    ['tagHunter', { revealId: 'reveal-1' }], ['beginThaw', { targetId: 'p3', freezeId: 'freeze-1' }], ['finishThaw', { channelId: 'hold-1' }],
    ['holdAck', { channelId: 'hold-1' }], ['revive', { targetId: 'p3' }]]) {
    assert.equal(code(m.cmd('p2', type, fields)), 'FROZEN', type);
  }
  assert.equal(m.cmd('p2', 'reportMotion', { isStill: true }).ignored, true);
  assert.equal(m.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  assert.equal(m.cmd('p2', 'allStop').ok, true);
});

test('freezing interrupts the victim open channel', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p1', 'corner-a');
  m.place('p3', 'corner-a');
  freeze(m, 'p3');
  const r = m.cmd('p1', 'beginThaw', { targetId: 'p3', freezeId: 'freeze-1' });
  assert.equal(r.ok, true);
  m.keep('p1', r.channelId);
  freezeLanding(m, 'p1');
  m.unkeep('p1');
  assert.equal(m.pub().thaws.length, 0);
  assert.ok(m.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'thaw' && e.reason === 'frozen'));
  assert.deepEqual(m.pub().attacks.filter((a) => a.targetId === 'p1'), []);
});

test('thaw: same-node touch, 2000 ms of heartbeats, finishThaw clears the freeze and grants 4000 ms of beam immunity', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p1', 'mouth');
  freeze(m, 'p2', 4);
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'p2' })), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'p3', freezeId: 'freeze-4' })), 'NOT_FROZEN');
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'nobody', freezeId: 'freeze-4' })), 'NOT_FROZEN');
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' })), 'STALE_FREEZE');
  assert.equal(code(m.cmd('p3', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-4' })), 'WRONG_NODE'); // p3 stands at hall
  const r = m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-4' });
  assert.equal(r.ok, true);
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-4' })), 'ALREADY_CHANNELLING');
  m.place('p3', 'mouth');
  assert.equal(code(m.cmd('p3', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-4' })), 'THAW_IN_PROGRESS');
  assert.equal(m.pub().thaws[0].targetId, 'p2');
  assert.equal(m.snap('p3').players.find((p) => p.id === 'p1').roles.thawer, true);
  m.keep('p1', r.channelId);
  m.adv(1500);
  assert.equal(code(m.cmd('p1', 'finishThaw', { channelId: r.channelId })), 'HOLD_TOO_SHORT');
  assert.deepEqual(m.me('p2').frozen, { freezeId: 'freeze-4' });
  m.adv(500);
  assert.equal(m.cmd('p1', 'finishThaw', { channelId: r.channelId }).completed, true);
  assert.equal(m.me('p2').frozen, null);
  assert.equal(code(m.cmd('p1', 'finishThaw', { channelId: r.channelId })), 'NO_ACTIVE_HOLD');
  m.unkeep('p1');
  // immunity: beam checks during the next 4000 ms never target the thawed hero
  m.feed('p2');
  m.adv(1000);
  m.setHunter('spine', { beamAt: m.h.checkpoint().vt + 500 });
  m.adv(500);
  assert.equal(m.pub().attacks.some((a) => a.kind === 'hunter-beam'), false);
  m.adv(2500); // 4000 ms after the thaw
  m.setHunter('spine', { beamAt: m.h.checkpoint().vt + 500 });
  m.adv(500);
  assert.equal(m.pub().attacks.some((a) => a.kind === 'hunter-beam' && a.targetId === 'p2'), true);
});

test('thaw hold is interrupted by moving, a lapsed lease, or the target leaving; a fresh begin restarts at zero', () => {
  for (const how of ['move', 'lapse', 'target-gone']) {
    const m = mk({ players: ['p1', 'p2', 'p3'] });
    m.r3Calm();
    m.place('p2', 'mouth');
    m.place('p1', 'mouth');
    freeze(m, 'p2');
    const r = m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' });
    m.keep('p1', r.channelId);
    m.adv(1000);
    if (how === 'move') m.cmd('p1', 'move', { toNodeId: 'spine' });
    if (how === 'lapse') { m.unkeep('p1'); m.raw(1500); }
    if (how === 'target-gone') m.h.setConnected('p2', false, m.now());
    assert.equal(m.me('p1').hold, null, how);
    assert.equal(m.pub().thaws.length, 0, how);
    m.unkeep('p1');
    m.place('p1', 'mouth');
    m.h.setConnected('p2', true, m.now());
    const again = m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' });
    assert.equal(again.ok, true, how);
    m.keep('p1', again.channelId);
    m.adv(1500);
    assert.equal(code(m.cmd('p1', 'finishThaw', { channelId: again.channelId })), 'HOLD_TOO_SHORT', how);
  }
});

test('a delayed beginThaw for an OLD freeze never thaws a later freeze (STALE_FREEZE); a stale channel id cannot finish', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p1', 'mouth');
  freeze(m, 'p2', 1);
  const first = m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' });
  m.keep('p1', first.channelId);
  m.adv(2000);
  assert.equal(m.cmd('p1', 'finishThaw', { channelId: first.channelId }).completed, true);
  m.unkeep('p1');
  freeze(m, 'p2', 2);
  assert.equal(code(m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' })), 'STALE_FREEZE');
  assert.deepEqual(m.me('p2').frozen, { freezeId: 'freeze-2' });
  const second = m.cmd('p1', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-2' });
  assert.equal(second.ok, true);
  assert.equal(code(m.cmd('p1', 'finishThaw', { channelId: first.channelId })), 'STALE_CHANNEL');
});

test('PARTY_FROZEN: every living seat frozen -> FAILED; a seat inside its reconnect grace is still free to thaw', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  freeze(m, 'p1');
  freeze(m, 'p2');
  m.h.setConnected('p3', false, m.now());
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'R3'); // p3 is inside the grace window: not lost yet
  m.h.setConnected('p3', true, m.now());
  freeze(m, 'p3');
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_FROZEN');
});

test('PARTY_FROZEN also fires when the last free hero is frozen by a real beam', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'mouth');
  m.place('p2', 'mouth');
  freeze(m, 'p1');
  freezeLanding(m, 'p2');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_FROZEN');
});

test('a frozen seat that disconnects and reconnects is still frozen; a round clear thaws everyone', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.start();
  freeze(m, 'p2');
  m.h.setConnected('p2', false, m.now());
  m.h.setConnected('p2', true, m.now());
  assert.deepEqual(m.me('p2').frozen, { freezeId: 'freeze-1' });
  m.killAll();
  assert.equal(m.me('p2').frozen, null);
});

// ============================================================ 8. noise and trusted stillness
// R3 calm; p1 at corner-a with a hatchling to strike (a loud, accepted action)
function noiseWorld(players) {
  const m = mk(players ? { players } : {});
  m.r3Calm();
  m.place('p1', 'corner-a');
  m.tweak(m.hatch(9, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  return m;
}
const ping = (m) => m.dir().director.ping;

test('a ping is valid in (now-10000, now]: still there at 9999 ms, gone at exactly 10000 ms', () => {
  const m = noiseWorld();
  assert.equal(m.cmd('p1', 'strike', { targetId: 'hatchling-009' }).ok, true);
  assert.equal(ping(m).nodeId, 'corner-a');
  m.raw(9999);
  assert.ok(ping(m));
  m.raw(1);
  assert.equal(ping(m), null);
});

test('only accepted actions make noise; refused commands, moves, sidesteps and pose samples do not; a heartbeat never refreshes it', () => {
  const m = noiseWorld();
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'nobody' })), 'NOT_IN_WAVE');
  assert.equal(code(m.cmd('p1', 'sidestep')), 'NO_CHARGE');
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'hall' }).ok, true);
  m.cmd('p1', 'reportMotion', { isStill: false });
  assert.equal(ping(m), null);
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.equal(ping(m).pid, 'p1');
  const mm = mk();
  mm.r3Calm();
  mm.place('p1', 'spine');
  const r = mm.cmd('p1', 'beginMirror');
  const at0 = ping(mm).at;
  mm.raw(300);
  mm.cmd('p1', 'holdAck', { channelId: r.channelId });
  assert.equal(ping(mm).at, at0);
});

test('simultaneous noises are broken by ORDINAL player id, never a seeded draw: identical across 24 nonces and over time', () => {
  for (let n = 1; n <= 24; n += 1) {
    const m = mk({ matchNonce: n, seed: n * 7 });
    m.r3Calm();
    m.place('p1', 'corner-a');
    m.place('p2', 'corner-b');
    m.tweak(m.hatch(9, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
    m.tweak(m.hatch(10, 'corner-b', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
    m.cmd('p2', 'strike', { targetId: 'hatchling-010' }); // the later id acts first: still the same virtual ms
    m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
    assert.equal(ping(m).pid, 'p1', `nonce ${n}`);
    m.raw(100);
    assert.equal(ping(m).pid, 'p1');
  }
});

// P1-1 (hunter r1): the seeded tie-break between simultaneous noises leaked the seed/nonce into PUBLIC hatchling tells.
test('P1-1 privacy (differential): 16 seeds/nonces over the same public history -> byte-identical public logs, views and errors (hatchling tells and moves)', () => {
  const hashes = new Set();
  const attackTargets = new Set();
  for (let n = 1; n <= 16; n += 1) {
    const m = mk({ seed: n * 13, matchNonce: n });
    m.start(); // R1; p1 and p2 at hall; two throwables staged there
    const it = m.me('p1').nearbyItems;
    m.cmd('p1', 'pickupItem', { itemId: it[0] });
    m.cmd('p2', 'pickupItem', { itemId: it[1] }); // both noises at the SAME virtual ms
    const trace = [];
    for (let i = 0; i < 28; i += 1) {
      m.raw(500);
      trace.push(JSON.stringify({
        views: [null, 'spectator', 'p1', 'p2'].map((pid) => m.h.getSnapshot(pid)),
        log: m.h.getLog(),
        errors: [m.cmd('p1', 'strike', { targetId: 'hunter' }), m.cmd('p2', 'tagHunter', { revealId: 'reveal-1' })].map((r) => ({ ...r, commandId: 0 })),
      }));
    }
    for (const e of m.h.getLog()) if (e.type === 'attack-started' && String(e.sourceId).startsWith('hatchling')) attackTargets.add(e.targetId);
    assert.ok(m.h.getLog().some((e) => e.type === 'attack-started'), 'the history includes hatchling tells (non-vacuous)');
    hashes.add(hash(trace));
  }
  assert.equal(hashes.size, 1, `${hashes.size} distinct public histories over 16 seeds`);
});

test('P1-1 the hunter melee tell for simultaneous pings is the same on every seed and nonce', () => {
  const targets = new Set();
  const logs = new Set();
  for (let n = 1; n <= 16; n += 1) {
    const m = mk({ seed: n * 5, matchNonce: n });
    m.r3Calm();
    m.place('p1', 'corner-a');
    m.place('p2', 'corner-a');
    m.tweak(m.hatch(9, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
    m.tweak(m.hatch(10, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
    m.setHunter('corner-a', { meleeAt: m.h.checkpoint().vt + 1000 });
    m.cmd('p2', 'strike', { targetId: 'hatchling-010' });
    m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
    m.adv(1000);
    const atk = m.pub().attacks.find((a) => a.kind === 'hunter-melee');
    assert.ok(atk);
    targets.add(atk.targetId);
    logs.add(hash(m.h.getLog()));
  }
  assert.deepEqual(Array.from(targets), ['p1']);
  assert.equal(logs.size, 1);
});

test('hatchlings chase the nearest able hero only: a far ping never pulls them off, and a ping never picks their target', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'corner-b');
  const vt = m.h.checkpoint().vt;
  m.tweak(m.hatch(9, 'hall-fork', { nextMoveAt: vt + 1000, nextAttackAt: 1e12 }));
  m.tweak(m.hatch(10, 'corner-b', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.cmd('p2', 'strike', { targetId: 'hatchling-010' }); // p2 is the loudest (latest) ping, far away
  assert.equal(ping(m).pid, 'p2');
  m.adv(1000);
  assert.equal(m.pub().enemies.find((x) => x.id === 'hatchling-009').nodeId, 'hall'); // toward the NEAREST hero, not the ping node
  // target: both heroes at hall, p2 is the ping; the tell still goes to the ordinal-nearest hero (p1)
  const n = mk();
  n.r3Calm();
  n.place('p1', 'hall');
  n.place('p2', 'hall');
  const v2 = n.h.checkpoint().vt;
  n.tweak(n.hatch(9, 'hall', { nextMoveAt: 1e12, nextAttackAt: v2 + 1000 }));
  n.tweak(n.hatch(10, 'hall', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  n.cmd('p2', 'strike', { targetId: 'hatchling-010' });
  assert.equal(ping(n).pid, 'p2');
  n.adv(1000);
  assert.equal(n.pub().attacks.find((a) => a.sourceId === 'hatchling-009').targetId, 'p1');
});

test('a disconnected emitter is discarded: the previous valid noise takes over', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'corner-a');
  m.place('p3', 'corner-b');
  m.tweak(m.hatch(9, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.tweak(m.hatch(10, 'corner-b', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.cmd('p3', 'strike', { targetId: 'hatchling-010' });
  m.raw(100);
  m.cmd('p2', 'strike', { targetId: 'hatchling-009' });
  assert.equal(ping(m).pid, 'p2');
  m.h.setConnected('p2', false, m.now());
  assert.equal(ping(m).pid, 'p3');
});

test('trusted stillness clears the ping PERMANENTLY: moving silently afterwards cannot bring the old strike back (sage P2-4)', () => {
  const m = noiseWorld();
  m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
  m.feed('p1');
  m.adv(2000);
  assert.ok(ping(m), 'not yet: 1500 ms of proven stillness');
  m.adv(500);
  assert.equal(ping(m), null);
  m.feed('p1', false);
  m.cmd('p1', 'move', { toNodeId: 'hall' }); // a silent move
  m.raw(7000);
  assert.equal(ping(m), null);
  assert.equal(m.h.checkpoint().noise.length, 0);
});

test('stillness never accepts a client total; a sampling gap, movement and fresh action each restart it; a NEW noise still registers', () => {
  const m = noiseWorld();
  m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
  for (let i = 0; i < 4; i += 1) { m.raw(700); m.cmd('p1', 'reportMotion', { isStill: true, steadyMs: 600000 }); } // gaps > 500: never proven
  assert.ok(ping(m));
  m.raw(300);
  m.cmd('p1', 'reportMotion', { isStill: false }); // movement resets it
  for (let i = 0; i < 4; i += 1) { m.raw(500); m.cmd('p1', 'reportMotion', { isStill: true }); }
  assert.ok(ping(m), 'only 1500 ms of fresh stillness');
  m.raw(500);
  m.cmd('p1', 'reportMotion', { isStill: true });
  assert.equal(ping(m), null);
  m.tweak(m.hatch(10, 'corner-a', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.raw(1000);
  m.cmd('p1', 'strike', { targetId: 'hatchling-010' });
  assert.ok(ping(m));
});

test('silencing a ping does not restart proven stillness: a beam locked before the silence still lands', () => {
  const m = mk();
  m.r3Calm();
  m.place('p2', 'mouth');
  m.tweak(m.hatch(9, 'mouth', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.cmd('p2', 'strike', { targetId: 'hatchling-009' }); // a ping at t=0 ...
  m.feed('p2');
  m.adv(1000);
  m.setHunter('spine', { beamAt: m.h.checkpoint().vt + 500 });
  m.adv(500); // ... the tell starts at 1500, the ping is silenced at 2500, the lock lands at 4500
  assert.equal(m.pub().attacks.length, 1);
  m.adv(3000);
  assert.deepEqual(m.me('p2').frozen, { freezeId: 'freeze-1' });
});

test('the api reportPose and the reportMotion command are the same trusted feed; a stopped or paused session ignores both', () => {
  const m = noiseWorld();
  m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
  for (let i = 0; i < 5; i += 1) { m.raw(500); assert.equal(m.h.reportPose('p1', { still: true }, m.now()).ok, true); }
  assert.equal(ping(m), null);
  assert.equal(code(m.h.reportPose('p1', { still: 'yes' }, m.now())), 'INVALID_COMMAND');
  assert.equal(code(m.h.reportPose('ghost', { still: true }, m.now())), 'UNKNOWN_PLAYER');
  m.cmd('p2', 'allStop');
  const before = JSON.stringify(m.h.checkpoint().players);
  assert.equal(m.h.reportPose('p1', { still: true }, m.now()).ignored, true);
  assert.equal(JSON.stringify(m.h.checkpoint().players), before);
});

test('without pose delivery a ping simply ages out after 10000 ms', () => {
  const m = noiseWorld();
  m.cmd('p1', 'strike', { targetId: 'hatchling-009' });
  m.raw(9000);
  assert.ok(ping(m));
  m.raw(1000);
  assert.equal(ping(m), null);
});

// ============================================================ 9. items, revive
test('throwables: useItem stuns a live hatchling for 2000 ms with ZERO damage; each instance is spent exactly once', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.hatch = []; });
  m.tweak(m.hatch(9, 'hall', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.deepEqual(m.me('p1').inventory, ['throwable-1']);
  const r = m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'hatchling-009' });
  assert.deepEqual([r.ok, r.damage], [true, 0]);
  assert.equal(m.pub().enemies[0].stunnedMs, 2000);
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'hatchling-009' })), 'ITEM_UNAVAILABLE');
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-2' });
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-2', targetId: 'hatchling-009' })), 'ALREADY_STUNNED');
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-2', targetId: 'hunter' })), 'INVALID_TARGET');
  m.raw(2000);
  assert.equal(m.pub().enemies[0].stunnedMs, 0);
});

test('item errors are generic: remote probes are identical for staged-elsewhere, carried and unknown ids; bag capacity is 2', () => {
  const replies = ['throwable-1', 'throwable-2'].map((picked) => {
    const m = mk({ players: ['p1', 'p2', 'p3'] });
    m.begin();
    m.place('p1', 'corner-a');
    assert.equal(m.cmd('p2', 'pickupItem', { itemId: picked }).ok, true);
    const strip = (r) => ({ ...r, commandId: 0 });
    const a = strip(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }));
    const b = strip(m.cmd('p1', 'pickupItem', { itemId: 'throwable-99' }));
    assert.equal(code(a), 'ITEM_UNAVAILABLE');
    assert.deepEqual(a, b);
    assert.equal(code(m.cmd('p1', 'dropItem', { itemId: 'throwable-1' })), 'ITEM_NOT_CARRIED');
    return a;
  });
  assert.deepEqual(replies[0], replies[1]);
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.begin();
  for (const id of ['throwable-1', 'throwable-2']) assert.equal(m.cmd('p1', 'pickupItem', { itemId: id }).ok, true);
  assert.equal(code(m.cmd('p1', 'pickupItem', { itemId: 'throwable-3' })), 'BAG_FULL');
  assert.equal(m.cmd('p1', 'dropItem', { itemId: 'throwable-1' }).ok, true);
});

test('a seat that expires puts what it carried back on the floor at its node', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.start();
  m.cmd('p3', 'pickupItem', { itemId: 'throwable-2' });
  m.h.setConnected('p3', false, m.now());
  m.h.expireSeats(['p3'], m.now());
  assert.deepEqual(m.pub().floorItems, [{ nodeId: 'hall', typeId: 'SPENT_THROWABLE', count: 3 }]);
});

test('revive: 3000 ms beside a downed hero gives 50 HP and sanity 0; concurrent revivers; cancelRevive', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.tweak((cp) => { const p = cp.players.find((q) => q.id === 'p2'); p.downed = true; p.hp = 0; });
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p3' })), 'NOT_DOWNED');
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'ghost' })), 'NOT_DOWNED');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'WRONG_NODE');
  m.place('p2', 'hall');
  assert.equal(m.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(m.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(m.cmd('p3', 'cancelRevive').ok, true);
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'ALREADY_CHANNELLING');
  m.raw(2999);
  assert.equal(m.me('p2').downed, true);
  m.raw(1);
  assert.equal(m.me('p2').downed, false);
  assert.equal(m.hpOf('p2'), 50);
  assert.equal(m.me('p2').sanity, 0);
  m.tweak((cp) => { cp.players.find((q) => q.id === 'p2').downed = true; });
  m.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(m.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(code(m.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
});

// ============================================================ 10. kit invariants through this engine
test('lease: replaying a heartbeat id later cannot keep the mirror alive; only a fresh holdAck renews', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'spine');
  const r = m.cmd('p1', 'beginMirror');
  m.raw(1000);
  const ack = { type: 'holdAck', channelId: r.channelId, commandId: 'hb-1', stopGeneration: 0 };
  assert.equal(m.h.dispatch('p1', ack, m.now()).ok, true); // lease -> 2500
  m.raw(1000);
  assert.equal(m.hv().revealed, true);
  assert.equal(m.h.dispatch('p1', ack, m.now()).replayed, true);
  m.raw(499);
  assert.equal(m.hv().revealed, true);
  m.raw(1);
  assert.equal(m.hv().revealed, false);
});

test('one channel per actor across mirror, thaw, revive, strike and a second begin (ALREADY_CHANNELLING)', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.mirror('p1');
  for (const [type, fields] of [['beginMirror', {}], ['strike', { targetId: 'hatchling-001' }], ['revive', { targetId: 'p2' }]]) {
    const c = code(m.cmd('p1', type, fields));
    assert.ok(['ALREADY_CHANNELLING', 'NOT_DOWNED'].includes(c), `${type}: ${c}`);
  }
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'hatchling-001' })), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' })), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
});

test('allStop twice is idempotent; the generation moves once; stale-generation and stopped commands are refused; resume', () => {
  const m = mk();
  m.r3Calm();
  assert.equal(m.cmd('p2', 'allStop').stopGeneration, 1);
  assert.equal(m.h.dispatch('p2', { type: 'allStop', commandId: 'again', stopGeneration: 1 }, m.now()).alreadyStopped, true);
  assert.equal(m.h.getStopGeneration(), 1);
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'hunter' })), 'STOPPED');
  assert.equal(code(m.h.dispatch('p1', { type: 'sidestep', commandId: 'old', stopGeneration: 0 }, m.now())), 'STALE_GENERATION');
  assert.equal(m.cmd('p1', 'resume').ok, true);
  assert.equal(m.h.getStopGeneration(), 1);
});

test('while stopped nothing advances; on resume a frozen tell comes back at its FULL length, once', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'hall');
  m.setHunter('hall', { meleeAt: m.h.checkpoint().vt + 1 });
  m.raw(1);
  m.raw(800);
  assert.equal(m.pub().attacks[0].hitInMs, 700);
  m.cmd('p1', 'allStop');
  m.raw(60000);
  m.cmd('p1', 'resume');
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.pub().attacks[0].hitInMs, 1500);
  assert.equal(m.hpOf('p1'), 100);
  m.raw(1500);
  assert.equal(m.hpOf(m.pub().attacks[0] ? m.pub().attacks[0].targetId : 'p1') <= 100, true);
  assert.equal(m.h.getLog().filter((e) => e.type === 'attack-resolved' && e.kind === 'hunter-melee').length, 1);
});

test('host drop freezes the whole match: no clock, no verdict; commands are HOST_PAUSED; the mirror and in-flight tells survive', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'spine');
  const r = m.cmd('p2', 'beginMirror');
  m.setHunter('spine', { meleeAt: m.h.checkpoint().vt + 1 });
  m.place('p3', 'spine');
  m.raw(1);
  assert.equal(m.pub().attacks.length, 1);
  const frozenAt = m.h.getNow();
  m.h.setConnected('p1', false, m.now());
  m.h.setConnected('p1', false, m.now()); // idempotent
  m.raw(120000);
  assert.equal(m.h.getNow(), frozenAt);
  assert.equal(code(m.cmd('p2', 'strike', { targetId: 'hunter' })), 'HOST_PAUSED');
  assert.equal(m.pub('p2').attacks.length, 1);
  assert.equal(m.hv('p2').revealed, true);
  assert.equal(m.h.reportPose('p2', { still: true }, m.now()).ignored, true);
  m.h.setConnected('p1', true, m.now());
  assert.equal(m.cmd('p2', 'holdAck', { channelId: r.channelId }).ok, true);
  assert.equal(m.h.getPhase(), 'R3');
});

test('batch expireSeats is order independent (host + mirror holder + tagger), one promotion, one judgement', () => {
  const run = (order) => {
    const m = mk({ players: ['p0', 'p1', 'p2', 'p3'], seed: 7 });
    m.r3Calm();
    m.setHunter('spine');
    m.place('p1', 'spine');
    m.place('p2', 'mouth');
    const r = m.cmd('p1', 'beginMirror');
    m.keep('p1', r.channelId);
    m.adv(500);
    for (const id of ['p0', 'p1', 'p2']) m.h.setConnected(id, false, m.now());
    m.h.expireSeats(order, m.now());
    return { cp: JSON.stringify(m.h.checkpoint()), snap: JSON.stringify(m.snap('p3')), phase: m.h.getPhase(), host: m.h.getHost() };
  };
  const a = run(['p0', 'p1', 'p2']);
  assert.deepEqual(a, run(['p2', 'p0', 'p1']));
  assert.deepEqual(a, run(['p1', 'p2', 'p0', 'p0']));
  assert.equal(a.host, 'p3');
  assert.equal(a.phase, 'FAILED'); // one retained seat < 2: INSUFFICIENT_ROSTER
});

test('PREP seat expiry rebuilds a fresh lobby: fresh nonce, an empty lobby is allowed', () => {
  const m = mk({ players: ['p0', 'p1'] });
  m.begin();
  const nonce = m.h.checkpoint().opts.matchNonce;
  m.h.setConnected('p1', false, m.now());
  m.h.expireSeats(['p1'], m.now());
  assert.equal(m.h.getPhase(), 'LOBBY');
  assert.notEqual(m.h.checkpoint().opts.matchNonce, nonce);
  assert.equal(code(m.cmd('p0', 'begin')), 'SOLO_IMPOSSIBLE');
  m.h.setConnected('p0', false, m.now());
  m.h.expireSeats(['p0'], m.now());
  assert.equal(m.h.checkpoint().players.length, 0);
});

test('replay: the same (player, commandId) returns the cached result and never re-executes; ids echo only to the sender', () => {
  const m = mk();
  m.stage('spine');
  const c = { type: 'strike', targetId: 'hunter', commandId: 'once', stopGeneration: 0 };
  const a = m.h.dispatch('p2', c, m.now());
  const b = m.h.dispatch('p2', c, m.now());
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.equal(m.hv().hp, 180);
  assert.equal(a.commandId, 'once');
  assert.equal(JSON.stringify(m.snap('p1')).includes('once'), false);
  assert.equal(JSON.stringify(m.h.getLog()).includes('once'), false);
});

test('class 10: replay keys never collide on string concatenation', () => {
  const m = mk({ players: ['p:1', 'p', 'q'] });
  m.begin();
  const one = m.h.dispatch('p', { type: 'sidestep', commandId: '1:x', stopGeneration: 0 }, m.now());
  const two = m.h.dispatch('p:1', { type: 'sidestep', commandId: 'x', stopGeneration: 0 }, m.now());
  assert.equal(one.replayed, undefined);
  assert.equal(two.replayed, undefined);
});

test('checkpoint/restore mid-pin with a live mirror and a tag: JSON string input, identical continuation', () => {
  const build = () => {
    const m = mk();
    m.stage('spine');
    m.pinIt('p2');
    m.adv(1000);
    m.tag('p2');
    return m;
  };
  const a = build();
  const b = build();
  const cp = JSON.stringify(a.h.checkpoint());
  const r = H.createHunterHaunt({ roomId: 'minotaur-room-a' });
  r.restore(cp);
  assert.equal(JSON.stringify(r.checkpoint()), cp);
  const hold = a.me('p1').hold.id;
  let t = a.now();
  for (const x of [a, b]) { x.adv(1000); }
  for (let i = 0; i < 2; i += 1) { t += 500; r.advanceTo(t); r.dispatch('p1', { type: 'holdAck', commandId: `r${i}`, stopGeneration: 0, channelId: hold }, t); }
  const rid = r.getSnapshot('p2').haunt.hunter.revealId;
  assert.equal(r.getSnapshot('p2').haunt.hunter.fall.tags, 1);
  const x = a.tag('p2');
  const y = b.tag('p2');
  assert.deepEqual([x.count, y.count], [2, 2]);
  assert.equal(r.dispatch('p2', { type: 'tagHunter', revealId: rid, commandId: 'rt', stopGeneration: 0 }, t).count, 2);
  assert.equal(JSON.stringify(r.getSnapshot('p2').haunt), JSON.stringify(a.snap('p2').haunt));
});

test('restore(cp, realNow) and the checkpoint constructor rebase downtime without spending the pin or the mirror lease', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.adv(500);
  const cp = m.h.checkpoint();
  const startAt = cp.lastReal + 60000;
  const viaRestore = H.createHunterHaunt({ roomId: cp.opts.roomId });
  viaRestore.restore(cp, startAt);
  const viaCtor = H.createHunterHaunt({ roomId: cp.opts.roomId, checkpoint: cp, startAt });
  for (const h of [viaRestore, viaCtor]) {
    h.advanceTo(startAt);
    assert.equal(h.getNow(), cp.vt);
    const v = h.getSnapshot('p2').haunt.hunter;
    assert.equal(v.recoveries, 0);
    assert.equal(v.pinned, true);
    assert.equal(h.getSnapshot('p1').you.hold.kind, 'mirror');
  }
});

test('checkpoint is a deep clone and seats never share state', () => {
  const m = mk();
  m.stage('spine');
  const cp = m.h.checkpoint();
  cp.hunter.nodeId = 'hall';
  cp.players[0].pose.stillSince = 123;
  assert.equal(m.dir().director.hunterNodeId, 'spine');
  m.h.restore(m.h.checkpoint());
  const again = m.h.checkpoint();
  assert.notEqual(again.players[0].pose, again.players[1].pose);
  const before = JSON.stringify(m.h.checkpoint());
  again.hunter.hp = 1;
  assert.equal(JSON.stringify(m.h.checkpoint()), before);
});

// ============================================================ 11. judgement: every loss code
test('PARTY_WIPED: every hero downed -> FAILED, before everything else', () => {
  const m = mk();
  m.r3Calm();
  m.tweak((cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; } });
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_WIPED');
});

test('INSUFFICIENT_ROSTER: a party that drops below two seated heroes fails (never converts to solo)', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.start();
  m.h.setConnected('p3', false, m.now());
  m.h.expireSeats(['p3'], m.now());
  assert.equal(m.h.getPhase(), 'R1');
  m.h.setConnected('p2', false, m.now());
  m.h.expireSeats(['p2'], m.now());
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
});

test('PARTY_WIPED wins over INSUFFICIENT_ROSTER when both are true', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.players[0].downed = true; cp.players[0].hp = 0; });
  m.h.setConnected('p2', false, m.now());
  m.h.expireSeats(['p2'], m.now());
  assert.equal(m.pub().outcome, 'PARTY_WIPED');
});

test('a roster change made while stopped is judged on resume, once', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.start();
  m.cmd('p1', 'allStop');
  m.h.setConnected('p3', false, m.now());
  m.h.expireSeats(['p3'], m.now());
  m.h.setConnected('p2', false, m.now());
  m.h.expireSeats(['p2'], m.now());
  assert.equal(m.h.getPhase(), 'STOPPED');
  assert.equal(m.cmd('p1', 'resume').ok, true);
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(m.h.getLog().filter((e) => e.type === 'failed').length, 1);
});

test('an empty roster freezes every deadline', () => {
  const m = mk();
  m.r3Calm();
  m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 3000; });
  for (const id of ['p1', 'p2']) m.h.setConnected(id, false, m.now());
  m.h.expireSeats(['p1', 'p2'], m.now());
  const vt = m.h.getNow();
  m.raw(600000);
  assert.equal(m.h.getNow(), vt);
});

// ============================================================ 12. privacy
test('privacy: public rows are an exact allowlist; the owner alone sees inventory, hold and channel ids', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'spine');
  const r = m.cmd('p2', 'beginMirror');
  m.cmd('p3', 'pickupItem', { itemId: 'throwable-1' });
  assert.equal(m.me('p2').hold.id, r.channelId);
  assert.deepEqual(m.me('p3').inventory, ['throwable-1']);
  assert.ok(m.dir().director.noise.length > 0);
  for (const s of [m.snap('p1'), m.h.getSnapshot(), m.h.getSnapshot('unknown')]) {
    for (const p of s.players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'frozen', 'id', 'name', 'nodeId', 'roles']);
    const text = JSON.stringify({ ...s, you: null });
    for (const bad of ['matchNonce', 'nonce', '"noise"', 'ping', 'leaseExpiresAt', 'seed', 'privateLog', 'pose', r.channelId, 'throwable-']) {
      assert.equal(text.includes(bad), false, bad);
    }
    assert.equal(s.you === null || s.you.hold === null, true);
  }
});

test('privacy: the public log drops channel / item / command ids and the hunter path; the private log keeps them', () => {
  const m = mk();
  m.r3Calm();
  m.place('p1', 'spine');
  const r = m.cmd('p1', 'beginMirror');
  m.cmd('p2', 'pickupItem', { itemId: 'throwable-1' });
  assert.equal(m.cmd('p1', 'cancel', { channelId: r.channelId }).cancelled, true);
  for (const rows of [m.h.getLog(), m.h.getRecentLog(), m.h.checkpoint().log]) {
    const pub = JSON.stringify(rows);
    assert.ok(rows.some((e) => e.type === 'hold-cancelled'));
    for (const bad of ['channelId', 'itemId', 'commandId', r.channelId, 'throwable-1', 'hunter-moved', 'hunter-spawned']) assert.equal(pub.includes(bad), false, bad);
  }
  assert.equal(m.h.getPrivateLog().find((e) => e.type === 'hold-cancelled').channelId, r.channelId);
  assert.ok(m.h.getPrivateLog().some((e) => e.type === 'hunter-spawned'));
});

// two (seed, nonce) pairs whose hunter spawns on different nodes: the only difference is the private schedule
function differingNonces() {
  const at = new Map();
  for (let n = 1; n <= 40; n += 1) {
    const m = mk({ seed: n * 3, matchNonce: n });
    m.toR3();
    at.set(n, m.dir().director.hunterNodeId);
  }
  const other = Array.from(at.entries()).find(([, node]) => node !== at.get(1));
  assert.ok(other, 'seeds produced no differing hunter spawn');
  return [1, other[0]];
}

test('privacy (differential): different seed/nonce/hunter node over IDENTICAL public histories give byte-identical unauthorized views, logs and errors', () => {
  const [na, nb] = differingNonces();
  const run = (n) => {
    const m = mk({ players: ['p0', 'p1', 'p2'], seed: n * 3, matchNonce: n });
    m.toR3();
    m.calm();
    m.tweak((cp) => { cp.hunter.stepAt = cp.vt + 3000; }); // the hidden hunter walks (privately) in the two runs
    const trace = [];
    const sample = () => trace.push(JSON.stringify({
      viewers: [null, 'spectator', 'p0', 'p1'].map((pid) => m.h.getSnapshot(pid)),
      log: m.h.getLog(), recent: m.h.getRecentLog(),
      errors: [m.cmd('p0', 'strike', { targetId: 'hunter' }), m.cmd('p1', 'tagHunter', { revealId: 'reveal-1' }), m.cmd('p0', 'beginMirror')].map((r) => ({ ...r, commandId: 0 })),
    }));
    sample();
    for (let i = 0; i < 2; i += 1) { m.raw(1000); sample(); }
    m.h.setConnected('p1', false, m.now());
    m.h.setConnected('p1', true, m.now());
    sample();
    m.h.restore(m.h.checkpoint());
    sample();
    return { trace, dir: m.dir().director, cp: JSON.stringify(m.h.checkpoint()) };
  };
  const a = run(na);
  const b = run(nb);
  assert.deepEqual(a.trace, b.trace);
  assert.notEqual(a.dir.hunterNodeId, b.dir.hunterNodeId); // non-vacuous: the secret exists and differs
  assert.notEqual(a.cp, b.cp);
  assert.ok(a.dir.privateLog.some((e) => e.type === 'hunter-spawned') && b.dir.privateLog.some((e) => e.type === 'hunter-spawned'));
});

test('privacy: the hunter node is public exactly while a valid mirror stands, and equals the Director truth', () => {
  const [na, nb] = differingNonces();
  const nodes = [na, nb].map((n) => {
    const m = mk({ seed: n * 3, matchNonce: n });
    m.r3Calm();
    m.place('p1', 'spine');
    assert.equal(m.hv('p2').nodeId, null);
    const r = m.cmd('p1', 'beginMirror');
    assert.equal(m.hv('p2').nodeId, m.dir().director.hunterNodeId);
    m.cmd('p1', 'cancel', { channelId: r.channelId });
    assert.equal(m.hv('p2').nodeId, null);
    return m.dir().director.hunterNodeId;
  });
  assert.notEqual(nodes[0], nodes[1]);
});

test('privacy: public counters derive only from public events, identical across secrets', () => {
  const [na, nb] = differingNonces();
  const ids = [na, nb].map((n) => {
    const m = mk({ seed: n * 3, matchNonce: n });
    m.r3Calm();
    m.place('p1', 'spine');
    const a = m.cmd('p1', 'beginMirror');
    m.cmd('p1', 'cancel', { channelId: a.channelId });
    const b = m.cmd('p1', 'beginMirror');
    return [a.revealId, b.revealId];
  });
  assert.deepEqual(ids[0], ids[1]);
  assert.deepEqual(ids[0], ['reveal-1', 'reveal-2']);
});

// ============================================================ 13. clock: determinism, floors, clamp, chunk equivalence
test('determinism: two engines, same seed and nonce, same command script, identical snapshots, checkpoints and logs', () => {
  const play = () => {
    const m = mk({ players: ['p0', 'p1', 'p2'], seed: 5, matchNonce: 77 });
    m.stage('spine');
    m.place('p0', 'mouth');
    m.place('p2', 'mouth');
    m.feed('p2');
    for (let i = 0; i < 6; i += 1) { m.adv(700); m.cmd('p0', 'strike', { targetId: 'hunter' }); m.cmd('p2', 'sidestep'); }
    m.adv(15000);
    return { snaps: ['p0', 'p1', 'p2'].map((p) => JSON.stringify(m.snap(p))), cp: JSON.stringify(m.h.checkpoint()), log: JSON.stringify(m.h.getLog()) };
  };
  assert.deepEqual(play(), play());
});

test('fractional real-time inputs are floored to whole virtual milliseconds', () => {
  const m = mk({ startAt: 1000.9, trackingImmunityDelayMs: 2500.8 });
  m.start();
  m.h.advanceTo(2234.7);
  assert.ok(Number.isInteger(m.h.getNow()));
  assert.equal(m.h.checkpoint().opts.trackingImmunityDelayMs, 2500);
  assert.equal(m.h.checkpoint().opts.startAt, 1000);
  assert.equal(code(m.h.dispatch('p1', { type: 'sidestep', commandId: 'f', stopGeneration: 0 }, 3000.4)), 'NO_CHARGE');
  assert.ok(Number.isInteger(m.h.getNow()));
});

test('a long sleep is clamped to 900000 ms of catch-up with a clock-jump-clamped log, never a runaway', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.hatch = []; cp.round.endsAt = cp.vt + 1e12; });
  m.raw(10 * 86400 * 1000);
  const clamp = m.h.getLog().find((e) => e.type === 'clock-jump-clamped');
  assert.equal(clamp.simulatedMs, 900000);
});

const EQUIV_N = Number(process.env.HUNTER_EQUIV_N) || 50;
const R3_COLD = require('./hunter-haunt.js').R3_MIRROR_COLD_MS;
const EQUIV_NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];

test(`chunked advance equals one big advance: ${EQUIV_N} seeded scripts with seat expiry and active holds (HUNTER_EQUIV_N raises it)`, () => {
  const kinds = new Set();
  const fates = new Set();
  let coldSeen = 0;
  let crossed = 0;
  const coldSeenAt = new Set();
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const rng = createMulberry32(seed, 99);
    const slicer = createMulberry32(seed, 7);
    const mkRun = () => mk({ players: ['p0', 'p1', 'p2', 'p3'], seed, matchNonce: seed * 31 });
    const A = mkRun();
    const C = mkRun();
    const cold = seed % 2 === 0; // r2 P2-4: half the seeds cross the real MIRROR_COLD edge inside the sliced steps
  for (const x of [A, C]) {
    x.toR3(cold);
    if (cold) x.tweak((cp) => { cp.round.mirrorOpensAt = cp.vt + 5000 + ((seed * 977) % 30000); });
    x.place('p1', 'spine'); x.place('p2', 'mouth');
  }
    const maxDt = seed % 3 === 0 ? 1400 : 2600; // under the 1500 ms lease, holds survive between steps
    for (let step = 0; step < 40; step += 1) {
      const dt = 1 + rng.int(maxDt);
      A.raw(dt);
      let left = dt;
      while (left > 0) { const piece = Math.min(left, 1 + slicer.int(700)); C.raw(piece); left -= piece; }
      if (step === 22) for (const x of [A, C]) x.h.setConnected('p3', false, x.now());
      if (step === 30) for (const x of [A, C]) x.h.expireSeats(['p3'], x.now());
      const pid = ['p0', 'p1', 'p2', 'p3'][rng.int(4)];
      const hold = A.snap(pid).you && A.snap(pid).you.hold;
      const rid = A.hv().revealId || 'reveal-1';
      const frozenId = (A.snap(pid).players.find((p) => p.frozen) || { frozen: { freezeId: 'freeze-1' } }).frozen.freezeId;
      const to = EQUIV_NODES[rng.int(EQUIV_NODES.length)];
      const script = [
        ['move', { toNodeId: to }], ['strike', { targetId: 'hunter' }], ['strike', { targetId: `hatchling-${pad3(1 + rng.int(6))}` }],
        ['sidestep', {}], ['beginMirror', {}], ['tagHunter', { revealId: rid }], ['pickupItem', { itemId: `throwable-${1 + rng.int(4)}` }],
        [hold ? 'holdAck' : 'beginMirror', hold ? { channelId: hold.id } : {}],
        ['beginThaw', { targetId: ['p0', 'p1', 'p2'][rng.int(3)], freezeId: frozenId }], ['reportMotion', { isStill: rng.int(3) > 0 }],
        ['revive', { targetId: 'p1' }], ['reportMotion', { isStill: true }],
      ][rng.int(12)];
      const ra = A.cmd(pid, script[0], script[1]);
      const rc = C.cmd(pid, script[0], script[1]);
      assert.deepEqual(rc, ra, `seed ${seed} step ${step} ${script[0]}`);
      if (ra.ok) kinds.add(script[0]);
      if (code(ra) === 'MIRROR_COLD') coldSeen += 1;
      if (cold && ra.ok && script[0] === 'beginMirror' && coldSeenAt.has(seed)) crossed += 1;
      if (code(ra) === 'MIRROR_COLD') coldSeenAt.add(seed);
      if (['COMPLETE', 'FAILED'].includes(A.h.getPhase())) break;
    }
    fates.add(A.h.getPhase());
    assert.equal(JSON.stringify(C.h.checkpoint()), JSON.stringify(A.h.checkpoint()), `seed ${seed}`);
    assert.equal(JSON.stringify(C.h.getLog()), JSON.stringify(A.h.getLog()), `seed ${seed} log`);
  }
  assert.ok(kinds.size >= 5, `scripts only exercised ${Array.from(kinds)}`); // the property is not vacuous
  assert.ok(kinds.has('beginMirror') || kinds.has('holdAck'));
  assert.ok(coldSeen > 0 && crossed > 0, `the cold edge was not crossed (cold refusals ${coldSeen}, opened after cold ${crossed})`);
});

test('class 9: nothing spawns, moves or is judged while host-paused (the clock does not run)', () => {
  const m = mk();
  m.r3Calm();
  m.tweak((cp) => { cp.round.nextRefillAt = cp.vt + 100; cp.hunter.stepAt = cp.vt + 100; });
  m.h.setConnected('p1', false, m.now());
  const strip = (cp) => JSON.stringify({ ...cp, real: 0, lastReal: 0 });
  const before = strip(m.h.checkpoint());
  m.raw(100000);
  assert.equal(strip(m.h.checkpoint()), before);
});

test('class 17: refusals contain only the error, the sender command id and an optional replay marker', () => {
  const m = mk();
  m.r3Calm();
  const r = m.cmd('p2', 'tagHunter', { revealId: 'reveal-1' });
  assert.deepEqual(Object.keys(r).sort(), ['commandId', 'error', 'ok']);
  assert.deepEqual(Object.keys(r.error).sort(), ['code', 'message']);
  assert.equal(r.ok, false);
});

// ============================================================ 14. full runs with ordinary play (every action is a real command)
// The bot: heroes chase and strike hatchlings; from R2 the mirror holder keeps the mirror at spine and the tagger waits at mouth,
// strikes the revealed hunter, then tags it inside the pin; anyone free dodges tells in their last 500 ms and revives a downed
// teammate. It never touches state directly, and never feeds the pose channel (so the beam stays dormant here).
function bot(m, { mirrorId = 'p1', tagId = 'p2', maxMs = 400000 } = {}) {
  const adj = new Map(m.snap().nodes.filter((n) => !n.forbidden).map((n) => [n.id, n.connections.filter((c) => m.snap().nodes.find((x) => x.id === c && !x.forbidden))]));
  const next = (from, to) => { // ordinal-first step on a shortest path
    if (from === to) return null;
    const dist = new Map([[to, 0]]);
    const q = [to];
    while (q.length) { const c = q.shift(); for (const n of adj.get(c)) if (!dist.has(n)) { dist.set(n, dist.get(c) + 1); q.push(n); } }
    return adj.get(from).filter((n) => dist.get(n) === dist.get(from) - 1).sort()[0] || null;
  };
  const hops = (a, b) => { let d = 0; let frontier = [a]; const seen = new Set(frontier); while (!seen.has(b) && frontier.length) { frontier = frontier.flatMap((c) => adj.get(c)).filter((n) => !seen.has(n) && (seen.add(n), true)); d += 1; } return seen.has(b) ? d : Infinity; };
  const t0 = m.now();
  while (m.now() - t0 < maxMs) {
    const ph = m.h.getPhase();
    if (ph === 'COMPLETE' || ph === 'FAILED') return;
    if (ph.startsWith('BREATHER')) { m.cmd(m.host, 'skipBreather'); continue; }
    m.adv(500);
    for (const pid of m.ids) {
      const s = m.snap(pid);
      const me = s.you;
      const pub = s.haunt;
      if (!me || me.downed || me.frozen || me.revive || !['R1', 'R2', 'R3'].includes(pub.phase)) continue;
      const aimed = pub.attacks.filter((a) => a.targetId === pid && a.hitInMs <= 500 && a.kind !== 'hunter-beam');
      if (!me.hold && aimed.length) { m.cmd(pid, 'sidestep'); continue; }
      const down = s.players.find((p) => p.id !== pid && p.downed && p.connected && hops(me.nodeId, p.nodeId) <= 1);
      if (down && !me.hold && pid !== mirrorId) { m.cmd(pid, 'revive', { targetId: down.id }); continue; }
      const finale = pub.phase !== 'R1' && pub.hunter.present;
      const hv = pub.hunter;
      if (finale && pid === mirrorId) {
        if (me.hold) { m.keep(pid, me.hold.id); continue; }
        if (me.nodeId !== 'spine') { m.cmd(pid, 'move', { toNodeId: next(me.nodeId, 'spine') }); continue; }
        const r = m.cmd(pid, 'beginMirror');
        if (r.ok) m.keep(pid, r.channelId);
        continue;
      }
      if (finale && pid === tagId) {
        const ready = me.strikeReadyInMs === 0;
        if (hv.revealed && pub.phase === 'R2' && me.nodeId === 'mouth' && !hv.practiceTagged && hops('mouth', hv.nodeId) <= 1) { m.cmd(pid, 'tagHunter', { revealId: hv.revealId }); continue; }
        if (hv.revealed && pub.phase === 'R3' && hv.pinned && me.nodeId === 'mouth' && me.tagReadyInMs === 0) { m.cmd(pid, 'tagHunter', { revealId: hv.revealId }); continue; }
        if (hv.revealed && pub.phase === 'R3' && !hv.pinned && ready && me.strikeTargets.includes('hunter')) { m.cmd(pid, 'strike', { targetId: 'hunter' }); continue; }
        const prey = me.strikeTargets.find((t) => t !== 'hunter');
        if (prey && ready) { m.cmd(pid, 'strike', { targetId: prey }); continue; }
        if (me.nodeId !== 'mouth') m.cmd(pid, 'move', { toNodeId: next(me.nodeId, 'mouth') });
        continue;
      }
      // everyone else (and everyone in R1): strike what is in reach, else chase the nearest hatchling
      const prey = me.strikeTargets.find((t) => t !== 'hunter');
      if (prey) { if (me.strikeReadyInMs === 0) m.cmd(pid, 'strike', { targetId: prey }); continue; }
      if (pub.phase === 'R3') { // the finale is fought where the hunter will come: hold the spine, swat what arrives
        if (me.nodeId !== 'spine') m.cmd(pid, 'move', { toNodeId: next(me.nodeId, 'spine') });
        continue;
      }
      const nearest = pub.enemies.slice().sort((a, b) => hops(me.nodeId, a.nodeId) - hops(me.nodeId, b.nodeId))[0];
      if (nearest && hops(me.nodeId, nearest.nodeId) > 1) m.cmd(pid, 'move', { toNodeId: next(me.nodeId, nearest.nodeId) });
    }
  }
}

const FULL_N = Number(process.env.HUNTER_FULL_N) || 6;

function fullRun(seed, players) {
  const m = mk({ players, seed, matchNonce: seed * 7 });
  assert.equal(m.begin().ok, true);
  assert.equal(m.cmd('p1', 'start').ok, true);
  bot(m);
  return m;
}

test(`FULL RUN duo (the minimum party): ordinary play R1 -> R2 -> R3 ends HUNTER_EXPOSED (${FULL_N} seeds)`, () => {
  for (let seed = 1; seed <= FULL_N; seed += 1) {
    const m = fullRun(seed, ['p1', 'p2']);
    assert.equal(m.h.getPhase(), 'COMPLETE', `seed ${seed}: ${m.pub().outcome} ${JSON.stringify(m.h.getLog().slice(-4))}`);
    assert.equal(m.pub().outcome, 'HUNTER_EXPOSED');
    const tags = m.h.getLog().filter((e) => e.type === 'hunter-tagged');
    assert.equal(tags.filter((e) => e.practice).length, 1);
    assert.equal(tags.filter((e) => !e.practice).length, 3);
    assert.deepEqual(new Set(tags.filter((e) => !e.practice).map((e) => e.mirrorHolderId)), new Set(['p1']));
  }
});

test('FULL RUN trio and a party of five: ordinary play ends HUNTER_EXPOSED', () => {
  for (const players of [['p1', 'p2', 'p3'], ['p1', 'p2', 'p3', 'p4', 'p5']]) {
    const m = fullRun(9, players);
    assert.equal(m.h.getPhase(), 'COMPLETE', `${players.length}: ${m.pub().outcome} ${JSON.stringify(m.h.getLog().slice(-3))}`);
  }
});

test('FULL RUN with the freeze beam in play: a frozen striker is thawed by the third hero and the run still wins', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'], seed: 21, matchNonce: 5 });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p3', 'mouth');
  m.setHunter('spine');
  freezeLanding(m, 'p2');
  const f = m.me('p2').frozen;
  const th = m.cmd('p3', 'beginThaw', { targetId: 'p2', freezeId: f.freezeId });
  assert.equal(th.ok, true);
  m.keep('p3', th.channelId);
  m.adv(2000);
  assert.equal(m.cmd('p3', 'finishThaw', { channelId: th.channelId }).completed, true);
  m.unkeep('p3');
  m.mirror('p1');
  m.pinIt('p2');
  m.adv(1000);
  for (let i = 0; i < 3; i += 1) { if (i) m.adv(1000); m.tag('p3'); }
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.pub().outcome, 'HUNTER_EXPOSED');
});

// ============================================================ hunter r1 review fixes (P2-1 .. P2-3)
test('P2-1 judgeUnsettled: the 3rd recovery with a 3rd seat 61 s gone and NO expiry batch fails HUNTER_RECOVERED_X3 at once', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.stage('spine');
  m.tweak((cp) => { cp.hunter.recoveries = 2; });
  m.place('p3', 'hall');
  m.h.setConnected('p3', false, m.now());
  m.adv(61000); // p3 past grace, never expired
  assert.equal(m.h.getPhase(), 'R3');
  m.pinIt('p2');
  m.adv(12500);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'HUNTER_RECOVERED_X3');
});

test('P2-1 judgeUnsettled (duo): the 3rd recovery waits for the batch -> INSUFFICIENT_ROSTER on expiry, X3 on reconnect', () => {
  for (const endWith of ['expire', 'reconnect']) {
    const m = mk();
    m.stage('spine');
    m.tweak((cp) => { cp.hunter.recoveries = 2; });
    m.pinIt('p2');
    m.h.setConnected('p2', false, m.now());
    m.tweak((cp) => { cp.fall.endsAt = cp.vt + 65000; });
    m.adv(61000);
    m.adv(5000); // the pin ends while p2 is past grace, unsettled
    assert.equal(m.h.getPhase(), 'R3');
    assert.equal(m.hv().recoveries, 3);
    if (endWith === 'expire') m.h.expireSeats(['p2'], m.now());
    else m.h.setConnected('p2', true, m.now());
    assert.equal(m.h.getPhase(), 'FAILED');
    assert.equal(m.pub().outcome, endWith === 'expire' ? 'INSUFFICIENT_ROSTER' : 'HUNTER_RECOVERED_X3');
  }
});

test('P2-1 acting breaks a beam lock: a hero who strikes during the tell is NOT frozen even though the pose feed stays still', () => {
  const m = beamWorld();
  m.tweak(m.hatch(9, 'mouth', { nextMoveAt: 1e12, nextAttackAt: 1e12 }));
  m.adv(1000);
  assert.ok(m.pub().attacks.some((a) => a.kind === 'hunter-beam'));
  m.adv(1000);
  assert.equal(m.cmd('p2', 'strike', { targetId: 'hatchling-009' }).ok, true); // an accepted action, still at the node, feed still still
  m.adv(2500);
  assert.equal(m.me('p2').frozen, null);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.kind === 'hunter-beam' && e.outcome === 'broken'));
});

test('P2-1 a fresh noise from a hero who was already proven still is NOT silenced at the next sample (acting resets stillness)', () => {
  const m = noiseWorld();
  m.feed('p1');
  m.adv(3000);
  assert.equal(ping(m), null); // nothing yet; stillness is proven for 3000 ms
  assert.equal(m.cmd('p1', 'strike', { targetId: 'hatchling-009' }).ok, true);
  assert.ok(ping(m));
  m.adv(500); // the very next still sample: only 500 ms since the action
  assert.ok(ping(m), 'the new noise survives the next sample');
  m.adv(1000);
  assert.ok(ping(m), '1500 ms after the action: not yet 2000 ms');
  m.adv(500);
  assert.equal(ping(m), null); // 2000 ms of fresh stillness silences it
});

test('P2-2 an immune mirror holder is not the hunter goal: the hunter still reaches and attacks the other hero (2+ hops away), within a bounded time', () => {
  const m = mk();
  m.toR3();
  m.tweak((cp) => { cp.hatch = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.hunter.nodeId = 'tribute-door'; });
  m.place('p2', 'hall');
  m.mirror('p1'); // p1 holds the mirror at spine; the hunter must walk to p2, not to the holder
  const nodes = new Set();
  let first = null;
  for (let i = 0; i < 240 && first === null; i += 1) {
    m.adv(500);
    nodes.add(m.dir().director.hunterNodeId);
    if (m.h.getLog().some((e) => e.type === 'attack-started' && e.sourceId === 'hunter')) first = i * 500;
  }
  assert.notEqual(first, null, `the hunter never attacked; visited ${Array.from(nodes)}`);
  assert.ok(first <= 60000, `first hunter tell at ${first} ms`);
  assert.ok(m.hpOf('p1') === 100, 'the holder is never hit by the hunter');
});

test('P2-2 the holder\'s own fresh mirror noise is not a ping for the hunter: its first step goes toward the other hero, not the spine', () => {
  const m = mk();
  m.r3Calm();
  m.place('p2', 'hall');
  m.mirror('p1'); // noise at spine is "latest", but the emitter is an immune holder
  assert.equal(ping(m).nodeId, 'spine'); // the Director still sees the noise
  m.setHunter('tribute-door', { stepAt: m.h.checkpoint().vt + 3000 });
  m.adv(3000);
  assert.equal(m.dir().director.hunterNodeId, 'hall-fork'); // toward p2 at hall (not onto spine)
});

test('P2-2 with every able hero an immune mirror holder the hunter patrols deterministically instead of parking', () => {
  const trace = (seed) => {
    const m = mk({ seed });
    m.r3Calm();
    m.place('p2', 'hall');
    freeze(m, 'p2'); // p2 is frozen: not a valid goal
    m.mirror('p1');
    m.setHunter('spine', { stepAt: m.h.checkpoint().vt + 3000 });
    const seen = [];
    for (let i = 0; i < 80; i += 1) { m.adv(500); seen.push(m.dir().director.hunterNodeId); }
    return seen;
  };
  const a = trace(1);
  const b = trace(99);
  assert.deepEqual(a, b, 'the patrol is the same on every seed');
  assert.ok(new Set(a).size >= 4, `the hunter parked: ${Array.from(new Set(a))}`);
});

test('P2-3 the winning tag ends the run: no attack, spawn or hunter tell is ever scheduled after hunter-exposed', () => {
  const m = mk();
  m.stage('spine');
  m.pinIt('p2');
  m.tweak((cp) => { cp.hunter.meleeAt = cp.vt; cp.round.nextRefillAt = cp.vt; }); // both due at the winning instant
  m.adv(1000); m.tag(); m.adv(1000); m.tag(); m.adv(1000);
  assert.equal(m.tag().exposed, true);
  assert.equal(m.h.getPhase(), 'COMPLETE');
  const log = m.h.getLog();
  const i = log.findIndex((e) => e.type === 'hunter-exposed');
  const after = log.slice(i).map((e) => e.type);
  assert.equal(after.includes('attack-started'), false, after.join(','));
  assert.equal(after.includes('enemy-spawned'), false);
  assert.deepEqual(m.pub().attacks, []);
  m.adv(30000);
  assert.deepEqual(m.h.getLog().slice(i).map((e) => e.type), after); // and nothing after it either
});

test('P2-6a finishing a thaw makes no noise of its own: the thawer ping stays at the beginThaw instant', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p2', 'mouth');
  m.place('p3', 'mouth');
  freeze(m, 'p2');
  const th = m.cmd('p3', 'beginThaw', { targetId: 'p2', freezeId: 'freeze-1' });
  assert.equal(th.ok, true);
  m.keep('p3', th.channelId);
  const at0 = ping(m).at;
  m.adv(2000);
  assert.equal(m.cmd('p3', 'finishThaw', { channelId: th.channelId }).completed, true);
  assert.equal(ping(m).at, at0);
});

test('pacing floor: the R3 mirror is cold for the first R3_MIRROR_COLD_MS (MIRROR_COLD, public countdown), then opens exactly on time; R2 is never gated', () => {
  assert.equal(H.R3_MIRROR_COLD_MS, 85000);
  const m = mk();
  m.toR3(true);
  m.calm();
  m.place('p1', 'spine');
  assert.equal(m.pub().mirrorOpensInMs, 85000);
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'MIRROR_COLD');
  assert.equal(m.pub().mirror, null); // refused: no hold, no noise, nothing revealed
  assert.equal(ping(m), null);
  m.raw(84999);
  assert.equal(m.pub().mirrorOpensInMs, 1);
  assert.equal(code(m.cmd('p1', 'beginMirror')), 'MIRROR_COLD');
  m.raw(1);
  assert.equal(m.pub().mirrorOpensInMs, null);
  assert.equal(m.cmd('p1', 'beginMirror').ok, true);
  const r2 = mk();
  r2.toWave2();
  r2.place('p1', 'spine');
  assert.equal(r2.cmd('p1', 'beginMirror').ok, true); // the R2 practice mirror is open at once
});

test('pacing floor: the cold clock follows virtual time (frozen by stop), survives checkpoint/restore, and a pin recovery never re-closes the mirror', () => {
  const m = mk();
  m.toR3(true);
  m.calm();
  m.place('p1', 'spine');
  m.raw(40000);
  m.cmd('p2', 'allStop');
  m.raw(50000); // stopped: the cold clock does not run
  assert.equal(m.pub().mirrorOpensInMs, 45000);
  m.cmd(m.host, 'resume');
  m.h.restore(m.h.checkpoint());
  assert.equal(m.pub().mirrorOpensInMs, 45000);
  m.raw(45000);
  const r = m.cmd('p1', 'beginMirror');
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('every loss code is reachable from play', () => {
  const seen = new Set();
  const a = mk(); a.stage('spine'); for (let i = 0; i < 3; i += 1) { a.adv(1000); a.pinIt('p2'); a.adv(12000); } seen.add(a.pub().outcome);
  const b = mk(); b.r3Calm(); b.place('p1', 'mouth'); b.place('p2', 'mouth'); freeze(b, 'p1'); freezeLanding(b, 'p2'); seen.add(b.pub().outcome);
  const c = mk(); c.r3Calm(); c.tweak((cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; } }); c.cmd('p1', 'cancel'); seen.add(c.pub().outcome);
  const d = mk(); d.start(); d.h.setConnected('p2', false, d.now()); d.h.expireSeats(['p2'], d.now()); seen.add(d.pub().outcome);
  const e = mk(); e.start(); e.tweak((cp) => { cp.hatch = []; }); e.raw(300000); seen.add(e.pub().outcome);
  assert.deepEqual(Array.from(seen).sort(), ['HUNTER_RECOVERED_X3', 'INSUFFICIENT_ROSTER', 'PARTY_FROZEN', 'PARTY_WIPED', 'ROUND_TIME_UP']);
});

test('r2 P2-2: a pin recovery after the cold gate opened never re-closes the mirror', () => {
  const m = mk();
  m.toR3(true);
  m.calm();
  m.setHunter('spine');
  m.place('p2', 'mouth');
  m.raw(R3_COLD);
  assert.equal(m.pub().mirrorOpensInMs, null);
  m.mirror('p1');
  m.pinIt('p2');
  assert.equal(logTypes(m).includes('hunter-pinned'), true);
  m.adv(13000);
  assert.equal(logTypes(m).includes('hunter-recovered'), true, 'the pin window expired into a recovery');
  assert.equal(m.pub().mirrorOpensInMs, null, 'the recovery leaves the mirror open');
  assert.notEqual(code(m.cmd('p1', 'beginMirror')), 'MIRROR_COLD');
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  return { h: m.h, cmd: m.cmd, adv: m.adv };
  })();
  const cp = w.h.checkpoint();
  const node = cp.players.find((p) => p.id === 'p1').nodeId;
  for (const p of cp.players) p.nodeId = node;
  Object.assign(cp.players.find((p) => p.id === 'p3'), { downed: true, hp: 0 });
  w.h.restore(cp);
  w.seat = () => w.h.checkpoint().players.find((p) => p.id === 'p3');
  w.ok = (pid, type, fields) => {
    const r = w.cmd(pid, type, fields);
    require('node:assert/strict').equal(r.ok, true, pid + ' ' + type + ' ' + JSON.stringify(r.error));
  };
  w.settled = () => {
    const a = require('node:assert/strict');
    a.equal(w.seat().downed, false);
    a.equal(w.seat().hp, 50);
    a.equal(w.h.checkpoint().revives.length, 0, 'no revive left over');
    a.equal(w.h.getLog().filter((e) => e.type === 'revived').length, 1);
    for (const pid of ['p1', 'p2']) a.equal(w.cmd(pid, 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  };
  return w;
}

test('NO SQUATTING: a revive cancelled at 2.9 s and restarted forever cannot block another reviver', () => {
  const w = squatWorld();
  const restart = () => { w.adv(2900); w.ok('p1', 'cancelRevive'); w.ok('p1', 'revive', { targetId: 'p3' }); };
  w.ok('p1', 'revive', { targetId: 'p3' });
  restart();
  restart();
  w.ok('p2', 'revive', { targetId: 'p3' });
  w.adv(2900);
  w.ok('p1', 'cancelRevive');
  w.ok('p1', 'revive', { targetId: 'p3' });
  w.adv(99);
  require('node:assert/strict').equal(w.seat().downed, true);
  w.adv(1);
  w.settled();
});

test('NO SQUATTING: two revives finishing in the same instant get the target up exactly once', () => {
  const w = squatWorld();
  w.ok('p1', 'revive', { targetId: 'p3' });
  w.ok('p2', 'revive', { targetId: 'p3' });
  w.adv(3000);
  w.settled();
  w.adv(3000);
  w.settled();
});
