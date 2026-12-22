'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('./darkness-haunt.js');
const { createMulberry32 } = require('./haunt-kit.js');

const pad3 = (v) => String(v).padStart(3, '0');
const code = (r) => (r && r.error && r.error.code) || null;
const logTypes = (m) => m.h.getLog().map((e) => e.type);

// ------------------------------------------------------------ harness
function mk(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = D.createDarknessHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const m = {
    h,
    ids,
    host: ids[0],
    now: () => now,
    cmd: (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `c${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now),
    adv: (ms) => { now += ms; h.advanceTo(now); },
    snap: (pid) => h.getSnapshot(pid || ids[0]),
    tweak: (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); return cp; },
    place: (pid, nodeId) => m.tweak((cp) => { cp.players.find((p) => p.id === pid).nodeId = nodeId; }),
    me: (pid) => m.snap(pid).you,
    pub: (pid) => m.snap(pid).haunt,
    hpOf: (pid) => m.snap(pid).you.hp,
  };
  m.begin = () => m.cmd(m.host, 'begin');
  m.start = () => { m.begin(); return m.cmd(m.host, 'start'); };
  // heartbeat a channel for `ms` (every 500 ms)
  m.hold = (pid, channelId, ms) => {
    for (let t = 0; t < ms; t += 500) { m.adv(500); const r = m.cmd(pid, 'holdAck', { channelId }); assert.equal(r.ok, true, JSON.stringify(r)); }
  };
  // kill every shambler (legal dead state), then let the engine see it
  m.killAll = () => { m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; }); m.cmd(m.host, 'cancel'); };
  m.toR2 = () => { m.start(); m.killAll(); assert.equal(h.getPhase(), 'BREATHER_1'); m.cmd(m.host, 'skipBreather'); assert.equal(h.getPhase(), 'R2'); };
  m.toWave2 = () => { m.toR2(); m.killAll(); };
  m.toR3 = () => {
    m.toWave2();
    m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.burned = ['hall']; });
    m.cmd(m.host, 'cancel');
    assert.equal(h.getPhase(), 'BREATHER_2');
    m.cmd(m.host, 'skipBreather');
    assert.equal(h.getPhase(), 'R3');
  };
  // R3 with the shamblers removed and the Darkness / refill parked far away: scripted scenarios stay deterministic
  m.calm = () => m.tweak((cp) => {
    cp.shamblers = [];
    cp.round.nextRefillAt = cp.vt + 1e9;
    cp.darkness.nextMoveAt = cp.vt + 1e9;
    cp.darkness.nextAttackAt = cp.vt + 1e9;
  });
  m.r3Calm = () => { m.toR3(); m.calm(); };
  m.mkShambler = (cp, serial, nodeId, extra = {}) => {
    const e = Object.assign({
      id: `shambler-${pad3(serial)}`, serial, wave: 1, nodeId, hp: 20, status: 'ALIVE', spawnedAt: cp.vt,
      nextMoveAt: cp.vt + 4000, nextAttackAt: cp.vt + 6000,
    }, extra);
    cp.shamblers.push(e);
    cp.shamblerN = Math.max(cp.shamblerN, serial);
    return e;
  };
  // begin ONE burn stage (a 5000 ms hold), heartbeat, finish: the anchor goes out only when the last stage completes
  m.burnStage = (pid) => {
    const b = m.cmd(pid, 'beginBurn');
    assert.equal(b.ok, true, JSON.stringify(b));
    m.hold(pid, b.channelId, 5000);
    const f = m.cmd(pid, 'finishBurn', { channelId: b.channelId });
    assert.equal(f.ok, true, JSON.stringify(f));
    return f;
  };
  // burn the anchor at the hero's node out completely (all its stages); returns the final finishBurn result
  m.burn = (pid) => {
    for (let i = 0; i < 10; i += 1) { const f = m.burnStage(pid); if (f.completed) return f; }
    throw new Error('anchor never went out');
  };
  return m;
}

const stageOfAnchor = (m, nodeId) => m.pub().anchors.find((a) => a.nodeId === nodeId).stage;
const tagsOf = (m, pid) => m.snap().players.find((p) => p.id === pid).tags;

// ============================================================ 0. exports, owner locks, source bindings
test('exports: engine API matches the demon surface and the owner locks are the constants', () => {
  assert.equal(D.SCENARIO_ID, 'H1-01.burn-the-darkness');
  assert.equal(D.createHaunt, D.createDarknessHaunt);
  assert.equal(D.BOSS_HP_PARTY, 200);
  assert.equal(D.BOSS_HP_SOLO, 100);
  assert.equal(D.RUNNER_DAMAGE, 20);
  assert.equal(D.SHAMBLER_HP, 20);
  assert.equal(D.SHAMBLER_DAMAGE, 10);
  assert.equal(D.STRIKE_DAMAGE, 20);
  assert.equal(D.BURN_MS, 5000);
  assert.equal(D.TAG_LIMIT, 3);
  assert.equal(D.REFILL_EVERY_MS, 30000);
  assert.equal(D.TELL_MS, 1000);
  assert.equal(D.MIN_PLAYERS, 1);
  assert.equal(D.REVIVE_MS, 3000);
  assert.equal(D.REVIVE_HP, 50);
  assert.equal(D.REVIVE_SANITY, 0);
  assert.equal(D.MULTI_MIN_HUMANS, 2);
  const h = D.createDarknessHaunt({ roomId: 'minotaur-room-a' });
  for (const fn of ['addPlayer', 'join', 'setConnected', 'leave', 'advanceTo', 'dispatch', 'command', 'getSnapshot', 'snapshot', 'checkpoint',
    'restore', 'expireSeat', 'expireSeats', 'phase', 'getPhase', 'setTrackingState', 'forceAllStop', 'getLog', 'getRecentLog']) {
    assert.equal(typeof h[fn], 'function', fn);
  }
  assert.throws(() => D.createDarknessHaunt({ roomId: 'nowhere' }), TypeError);
});

test('the five anchors are exactly the finale slice bindings; spine and mouth are never anchors', () => {
  const X = require('../minotaur-scene/sandbox/content/extra-haunts.cjs');
  const slice = X.scenarios.find((s) => s.id === X.DARKNESS);
  assert.equal(slice.id, D.SCENARIO_ID);
  assert.deepEqual(D.ANCHOR_NODES, ['burn-1', 'burn-2', 'burn-3', 'burn-4', 'burn-5'].map((r) => slice.roles[r]));
  assert.equal(slice.durationMs, D.BURN_MS);
  assert.equal(slice.minPlayers, D.MIN_PLAYERS);
  assert.equal(new Set(D.ANCHOR_NODES).size, 5);
  assert.ok(!D.ANCHOR_NODES.includes('spine') && !D.ANCHOR_NODES.includes('mouth'));
  const m = mk({ players: ['p1'] });
  const g = m.h.getGraph();
  for (const a of D.ANCHOR_NODES) assert.ok(g.get(a).connections.filter((n) => !g.get(n).forbidden).length >= 2, `${a} has two exits`);
  assert.equal(g.get('mouth').connections.filter((n) => !g.get(n).forbidden).length, 1); // the leaf the anchors avoid
  assert.deepEqual(m.snap().haunt.anchors.map((a) => a.nodeId), D.ANCHOR_NODES);
});

test('playable nodes only: no snapshot, enemy or move ever touches a forbidden node', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  const forbidden = new Set(m.snap().nodes.filter((n) => n.forbidden).map((n) => n.id));
  assert.ok(forbidden.has('cellar-mouth') && forbidden.has('stairwell') && forbidden.has('yard') && forbidden.has('sealed'));
  for (const to of forbidden) {
    m.place('p1', 'spine');
    assert.equal(code(m.cmd('p1', 'move', { toNodeId: to })), 'FORBIDDEN_NODE');
  }
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'nowhere' })), 'UNKNOWN_NODE');
  for (let i = 0; i < 60; i += 1) {
    m.adv(1000);
    for (const e of m.pub().enemies) assert.ok(!forbidden.has(e.nodeId), e.nodeId);
    if (m.pub().darkness.nodeId) assert.ok(!forbidden.has(m.pub().darkness.nodeId));
  }
});

test('begin rejects a layout with a disabled required room, an extra playable room or unreachable rooms', () => {
  for (const change of [
    (g) => { g.get('spine').forbidden = true; },
    (g) => { g.get('cellar-mouth').forbidden = false; g.get('cellar-mouth').tags = []; },
    (g) => { g.get('hall').connections = []; },
  ]) {
    const m = mk({ players: ['p1'] });
    change(m.h.getGraph());
    assert.equal(code(m.begin()), 'INVALID_LAYOUT');
    assert.equal(m.h.getPhase(), 'LOBBY');
  }
});

// ============================================================ 1. setup and the solo rule (declared before start)
test('solo: hard is declared in the lobby and at begin, with boss HP 100 and the three-tag rule', () => {
  const m = mk({ players: ['p1'] });
  const lobby = m.snap().haunt;
  assert.equal(lobby.soloHard, true);
  assert.equal(lobby.soloNotice, 'solo: hard');
  assert.equal(lobby.soloRule, D.SOLO_RULE);
  // r3 P2-2: the rule declared before start is the REAL rule: tag forgiveness, and HP (not tags) ends most solo runs
  assert.match(lobby.soloRule, /^burn all 5 anchors before the third tag/);
  assert.match(lobby.soloRule, /each anchor you burn out forgives one tag/);
  assert.match(lobby.soloRule, /losing all your HP also ends the run/);
  assert.equal(lobby.tagLimit, 3);
  const r = m.begin();
  assert.equal(r.ok, true);
  assert.equal(r.soloNotice, 'solo: hard');
  assert.equal(r.soloRule, D.SOLO_RULE);
  assert.equal(r.bossHpMax, 100);
  assert.equal(m.snap().haunt.darkness.maxHp, 100);
  assert.equal(code(m.cmd('p1', 'begin')), 'WRONG_PHASE');
});

test('begin: multiplayer boss HP 200, no solo notice, NOT_HOST, SEATS_NOT_CONNECTED, NOT_ENOUGH_PLAYERS', () => {
  const m = mk();
  assert.equal(m.snap().haunt.soloNotice, null);
  assert.equal(code(m.cmd('p2', 'begin')), 'NOT_HOST');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  const r = m.begin();
  assert.equal(r.ok, true);
  assert.equal(r.bossHpMax, 200);
  assert.equal(r.soloNotice, null);
  assert.equal(r.soloRule, null);
  const empty = D.createDarknessHaunt({ roomId: 'minotaur-room-a' });
  assert.equal(code(empty.dispatch('nobody', { type: 'begin', commandId: 'x', stopGeneration: 0 }, 0)), 'UNKNOWN_PLAYER');
});

test('no late joins and the party is capped at eight', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.h.addPlayer({ id: 'late' })), 'HAUNT_STARTED');
  const full = D.createDarknessHaunt({ roomId: 'minotaur-room-a' });
  for (let i = 1; i <= 8; i += 1) assert.equal(full.addPlayer({ id: `q${i}` }).ok, true);
  assert.equal(code(full.addPlayer({ id: 'q9' })), 'FULL');
});

test('start: host only, PREP only, every reserved seat connected; PREP has no quota and allows movement', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.cmd('p2', 'start')), 'NOT_HOST');
  assert.equal(m.cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true); // PREP movement
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'start')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  assert.equal(m.cmd('p1', 'start').ok, true);
  assert.equal(m.h.getPhase(), 'R1');
  assert.equal(code(m.cmd('p1', 'start')), 'WRONG_PHASE');
  assert.equal(m.me('p2').nodeId, 'hall-fork'); // positions carry over: no teleport to hall
});

test('retired and invented verbs are not commands; strike never takes an amount; items do not exist', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  for (const t of ['hitDarkness', 'pickupItem', 'dropItem', 'useItem', 'throwItem', 'reportMotion', 'beginWipe']) {
    assert.equal(code(m.cmd('p1', t, { amount: 200, targetId: 'darkness', itemId: 'x' })), 'UNKNOWN_COMMAND', t);
  }
  m.tweak((cp) => { m.mkShambler(cp, 1, 'hall'); });
  for (const k of ['amount', 'damage', 'hp']) {
    assert.equal(code(m.cmd('p1', 'strike', { targetId: 'shambler-001', [k]: 999 })), 'INVALID_COMMAND', k);
  }
  assert.equal(code(m.cmd('p1', 'strike')), 'INVALID_COMMAND');
});

// ============================================================ 2. R1 "Lights out"
test('R1: three shamblers spawn corner-a, corner-b, spine with stable public serial ids; no Darkness; anchors closed', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  const pub = m.pub();
  assert.deepEqual(pub.enemies.map((e) => [e.id, e.nodeId]), [['shambler-001', 'corner-a'], ['shambler-002', 'corner-b'], ['shambler-003', 'spine']]);
  assert.equal(pub.darkness.present, false);
  assert.equal(pub.anchorsActive, false);
  assert.equal(pub.roundDeadlineInMs, 300000);
  m.place('p1', 'hall');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'WRONG_PHASE');
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: 'x' })), 'WRONG_PHASE');
});

test('shambler cadence: a hop toward the nearest able hero every 4000 ms, first attack check at spawn+6000 with a 1000 ms tell, then 10', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.shamblers = []; m.mkShambler(cp, 1, 'corner-a'); cp.shamblerN = 3; });
  m.adv(3999);
  assert.equal(m.pub().enemies[0].nodeId, 'corner-a');
  m.adv(1);
  assert.equal(m.pub().enemies[0].nodeId, 'hall'); // hop at +4000
  m.adv(1999);
  assert.deepEqual(m.pub().attacks, []);
  m.adv(1);
  assert.equal(m.pub().attacks.length, 1); // check at +6000
  assert.equal(m.pub().attacks[0].hitInMs, 1000);
  assert.equal(m.pub().attacks[0].kind, 'shambler');
  m.adv(999);
  assert.equal(m.hpOf('p1'), 100);
  m.adv(1);
  assert.equal(m.hpOf('p1'), 90);
  assert.equal(tagsOf(m, 'p1'), 0); // shambler hits are not tags
});

test('sidestep: only the last 500 ms of a tell evades; earlier is SIDESTEP_TOO_EARLY; none is NO_CHARGE', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.shamblers = []; m.mkShambler(cp, 1, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); });
  assert.equal(code(m.cmd('p1', 'sidestep')), 'NO_CHARGE');
  m.adv(100);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'SIDESTEP_TOO_EARLY');
  m.adv(499);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'SIDESTEP_TOO_EARLY'); // 501 ms left
  m.adv(1);
  assert.equal(m.cmd('p1', 'sidestep').dodged, 1);
  m.adv(2000);
  assert.equal(m.hpOf('p1'), 100);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'dodged'));
});

test('phantom hits: a shambler that dies during its tell never lands it', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.shamblers = []; m.mkShambler(cp, 1, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); });
  m.adv(100);
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'shambler-001' }).dead, true);
  assert.deepEqual(m.pub().attacks, []);
  m.adv(2000);
  assert.equal(m.hpOf('p1'), 100);
});

test('R1 clear: all three dead -> BREATHER_1, full heal in place, 45 s breather with no attacks, positions kept', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.tweak((cp) => { cp.players[0].hp = 40; cp.players[0].tags = 2; cp.players[0].nodeId = 'corner-b'; });
  m.killAll();
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(tagsOf(m, 'p1'), 0);
  assert.equal(m.me('p1').nodeId, 'corner-b');
  assert.equal(m.pub().breather.remainingMs, 45000);
  m.adv(44999);
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  assert.deepEqual(m.pub().attacks, []);
  m.adv(1);
  assert.equal(m.h.getPhase(), 'R2');
  assert.equal(m.me('p1').nodeId, 'corner-b'); // the timed breather end never teleports either
});

test('skipBreather is host-only and only inside a breather', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p1', 'skipBreather')), 'WRONG_PHASE');
  m.killAll();
  assert.equal(code(m.cmd('p2', 'skipBreather')), 'NOT_HOST');
  assert.equal(m.cmd('p1', 'skipBreather').ok, true);
});

test('ROUND_TIME_UP: 300000 ms per active round, announced in the snapshot, frozen by pause and stop', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  m.adv(1);
  m.adv(100000);
  assert.equal(m.pub().roundDeadlineInMs, 199999);
  m.cmd('p1', 'allStop');
  m.adv(500000);
  assert.equal(m.pub().roundDeadlineInMs, 199999);
  m.cmd('p1', 'resume');
  m.adv(199998);
  assert.equal(m.h.getPhase(), 'R1');
  m.adv(1);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'ROUND_TIME_UP');
});

// ============================================================ 3. R2 "The first flame"
test('R2: two shamblers, no Darkness; the wave-one clear spawns wave two and the Darkness at mouth; anchors open', () => {
  const m = mk({ players: ['p1'] });
  m.toR2();
  assert.deepEqual(m.pub().enemies.map((e) => e.id), ['shambler-001', 'shambler-002']);
  assert.equal(m.pub().darkness.present, false);
  assert.equal(m.pub().anchorsActive, true);
  assert.equal(m.pub().rehearsalDone, false);
  m.killAll();
  assert.deepEqual(m.pub().enemies.map((e) => [e.id, e.nodeId]), [['shambler-003', 'spine'], ['shambler-004', 'corner-a']]);
  assert.equal(m.pub().darkness.present, true);
  assert.equal(m.pub().darkness.nodeId, 'mouth');
  assert.ok(logTypes(m).includes('wave-cleared'));
});

test('R2 clear needs all four dead AND one rehearsal burn; killing the fourth first keeps the round open', () => {
  const m = mk({ players: ['p1'] });
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'R2'); // all four dead, no burn: still open
  m.calm();
  m.place('p1', 'hall');
  m.burn('p1');
  assert.equal(m.h.getPhase(), 'BREATHER_2');
  assert.ok(logTypes(m).includes('round-cleared'));
});

test('the rehearsal burn does not carry: R3 starts with all five anchors alight and zero tags', () => {
  const m = mk({ players: ['p1'] });
  m.toR3();
  assert.equal(m.pub().burnedCount, 0);
  assert.ok(m.pub().anchors.every((a) => !a.burned));
  assert.equal(m.pub().anchorsRequired, 5);
  assert.equal(tagsOf(m, 'p1'), 0);
  assert.equal(m.pub().darkness.hp, 100);
});

test('R2: the Darkness hunts and tags exactly as in R3 (the verb is learned with teeth)', () => {
  const m = mk({ players: ['p1'] });
  m.toWave2();
  m.tweak((cp) => { cp.shamblers = []; cp.players[0].nodeId = 'hall-fork'; cp.darkness.nodeId = 'spine'; cp.darkness.nextAttackAt = cp.vt + 100; cp.darkness.nextMoveAt = cp.vt + 1e9; });
  m.adv(100);
  assert.equal(m.pub().attacks[0].kind, 'runner');
  m.adv(1000);
  assert.equal(tagsOf(m, 'p1'), 1);
});

// ============================================================ 4. the Darkness hunts
test('R3 starts fresh: the Darkness at mouth, N shamblers (solo 1, trio 3), nothing teleported, zero tags', () => {
  const solo = mk({ players: ['p1'] });
  solo.toR3();
  assert.equal(solo.pub().darkness.nodeId, 'mouth');
  assert.equal(solo.pub().enemies.length, 1);
  assert.equal(solo.pub().enemies[0].nodeId, 'corner-a');
  const trio = mk({ players: ['p1', 'p2', 'p3'] });
  trio.toR3();
  assert.deepEqual(trio.pub().enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(trio.pub().darkness.maxHp, 200);
});

test('the Darkness hops every 2000 ms along the shortest path toward the nearest able hero (ordinal ties)', () => {
  const m = mk({ players: ['p1'] });
  m.toR3();
  m.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; });
  m.place('p1', 'hall');
  const trail = [];
  for (let i = 0; i < 4; i += 1) { m.adv(1000); trail.push(m.pub().darkness.nodeId); }
  assert.deepEqual(trail, ['mouth', 'spine', 'spine', 'hall-fork']); // hops at +2000 and +4000
  // two heroes at equal distance: the lower node id wins the tie, then the lower hero id
  const t = mk({ players: ['p1', 'p2'] });
  t.toR3();
  t.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.darkness.nodeId = 'spine'; cp.darkness.nextMoveAt = cp.vt + 1; cp.darkness.nextAttackAt = cp.vt + 1e9; });
  t.place('p1', 'tribute-door');
  t.place('p2', 'corner-b');
  t.adv(1);
  assert.equal(t.pub().darkness.nodeId, 'corner-b'); // corner-b < tribute-door
});

test('the Darkness is untouchable: DARKNESS_UNTOUCHABLE, HP is the burn meter (100/80/60/40/20/0 solo, 200/160 party)', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'mouth');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'darkness' })), 'DARKNESS_UNTOUCHABLE');
  assert.equal(m.pub().darkness.untouchable, true);
  const hps = [m.pub().darkness.hp];
  for (const node of ['hall', 'hall-fork', 'corner-a', 'corner-b']) {
    m.place('p1', node);
    m.burn('p1');
    hps.push(m.pub().darkness.hp);
  }
  assert.deepEqual(hps, [100, 80, 60, 40, 20]);
  m.place('p1', 'tribute-door');
  const last = m.burn('p1');
  assert.equal(last.outcome, 'DARKNESS_BURNED_OUT');
  assert.equal(m.pub().darkness.hp, 0); // derived from the fifth anchor, never a separate win route
  const party = mk({ players: ['p1', 'p2'] });
  party.r3Calm();
  assert.equal(party.pub().darkness.hp, 200);
  party.place('p2', 'hall-fork');
  party.place('p1', 'hall');
  party.burn('p1');
  assert.equal(party.pub().darkness.hp, 160);
});

test('the tag: first check at spawn+6000, a 1000 ms public tell, then exactly 20 damage, one tag, and the hold is interrupted', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 1000; });
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(b.ok, true);
  m.hold('p1', b.channelId, 1000);
  assert.equal(m.pub().attacks[0].kind, 'runner');
  assert.equal(m.pub().attacks[0].hitInMs, 1000);
  assert.equal(m.pub().darkness.windup.targetId, 'p1');
  m.hold('p1', b.channelId, 500);
  assert.equal(m.hpOf('p1'), 100);
  m.adv(499); // 1 ms before impact (the 1500 ms lease still holds)
  assert.equal(m.hpOf('p1'), 100);
  m.adv(1);
  assert.equal(m.hpOf('p1'), 80);
  assert.equal(tagsOf(m, 'p1'), 1);
  assert.equal(m.me('p1').hold, null); // interrupted
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(m.pub().burnedCount, 0);
});

test('a tell locks the hero AND the node: leaving the node before impact means no hit and no tag', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
  m.adv(100);
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'corner-a' }).ok, true);
  m.adv(1500);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(tagsOf(m, 'p1'), 0);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'missed'));
});

test('r2 P2-5: the node lock is its own rule (range alone does not explain it): the hero steps onto the Darkness and the tell still misses', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
  m.adv(100);
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.pub().attacks[0].targetId, 'p1');
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true); // 0 hops from the Darkness: in range, wrong node
  m.adv(1500);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(tagsOf(m, 'p1'), 0);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'missed'));
  assert.ok(!m.h.getLog().some((e) => e.type === 'tagged'));
});

test('a sidestep evades a tag; a burner cannot sidestep (ALREADY_CHANNELLING) but may cancel and then sidestep', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
  const b = m.cmd('p1', 'beginBurn');
  m.adv(100);
  m.adv(600);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
  assert.equal(m.cmd('p1', 'cancel', { channelId: b.channelId }).cancelled, true);
  assert.equal(m.cmd('p1', 'sidestep').dodged, 1);
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(tagsOf(m, 'p1'), 0);
});

test('the Darkness targets only able heroes within one hop (nearest first); two hops away means no tell', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'corner-b');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; cp.darkness.nextMoveAt = cp.vt + 1e9; });
  m.adv(100);
  assert.equal(m.pub().attacks[0].targetId, 'p1'); // p2 is two hops away
  m.adv(1000);
  assert.equal(m.hpOf('p2'), 100);
  const far = mk({ players: ['p1'] });
  far.r3Calm();
  far.place('p1', 'corner-a');
  far.tweak((cp) => { cp.darkness.nodeId = 'spine'; cp.darkness.nextAttackAt = cp.vt + 100; cp.darkness.nextMoveAt = cp.vt + 1e9; });
  far.adv(100);
  assert.deepEqual(far.pub().attacks, []);
});

test('R3 refill: N live every 30000 ms, never accumulating missed refills, solo N = 1', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  m.tweak((cp) => { cp.darkness.nextMoveAt = cp.vt + 1e9; cp.darkness.nextAttackAt = cp.vt + 1e9; for (const e of cp.shamblers) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } });
  m.tweak((cp) => { cp.shamblers[0].status = 'DEAD'; cp.shamblers[1].status = 'DEAD'; });
  m.adv(29999);
  assert.equal(m.pub().enemies.length, 1);
  m.adv(1);
  assert.equal(m.pub().enemies.length, 3); // back to N, not N + missed
  assert.equal(m.pub().nextRefillInMs, 30000);
  m.tweak((cp) => { for (const e of cp.shamblers) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } });
  m.adv(65000); // two refill instants pass with nobody dying: nothing added
  assert.equal(m.pub().enemies.length, 3);
  const solo = mk({ players: ['p1'] });
  solo.toR3();
  assert.equal(solo.pub().enemies.length, 1);
});

// ============================================================ 5. burning: the five-second hold
test('beginBurn: every error code in order (WRONG_PHASE, NOT_AT_ANCHOR, ALREADY_BURNED, ANCHOR_BUSY, ALREADY_CHANNELLING)', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  for (const node of ['spine', 'mouth']) {
    m.place('p1', node);
    assert.equal(code(m.cmd('p1', 'beginBurn')), 'NOT_AT_ANCHOR', node);
  }
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.place('p3', 'hall');
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(b.ok, true);
  assert.equal(b.kind, 'burn');
  assert.equal(b.nodeId, 'hall');
  assert.equal(b.completeAt - m.h.getNow(), 5000);
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'ANCHOR_BUSY');
  m.hold('p1', b.channelId, 5000);
  const stage1 = m.cmd('p1', 'finishBurn', { channelId: b.channelId });
  assert.deepEqual([stage1.ok, stage1.completed, stage1.stage, stage1.stages], [true, false, 1, 3]); // one stage of three: the anchor is NOT out
  m.burn('p1'); // stages two and three
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'ALREADY_BURNED');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'ALREADY_BURNED');
});

test('beginBurn on a downed hero is PLAYER_DOWNED; finishBurn with no hold is NO_ACTIVE_HOLD; a missing channelId while holding is INVALID_COMMAND', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: 'x' })), 'NO_ACTIVE_HOLD');
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(code(m.cmd('p1', 'finishBurn')), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'holdAck')), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'cancel')), 'INVALID_COMMAND');
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: 'wrong' })), 'STALE_CHANNEL');
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: 'wrong' })), 'STALE_CHANNEL');
  assert.equal(code(m.cmd('p2', 'finishBurn', { channelId: b.channelId })), 'NO_ACTIVE_HOLD'); // another seat can never finish it
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p2').downed = true; });
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'PLAYER_DOWNED');
});

test('burn hold: 5000 ms of heartbeats then finishBurn; 4999 ms is HOLD_TOO_SHORT and mutates nothing', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'corner-a');
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 4500);
  m.adv(499);
  assert.equal(m.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  assert.equal(m.pub().burnedCount, 0);
  assert.ok(m.me('p1').hold);
  m.adv(1);
  const s1 = m.cmd('p1', 'finishBurn', { channelId: b.channelId });
  assert.deepEqual([s1.ok, s1.completed, s1.stage, s1.stages, s1.count, s1.nodeId], [true, false, 1, 3, 0, 'corner-a']);
  assert.equal(m.me('p1').hold, null);
  assert.deepEqual(m.pub().anchors.find((a) => a.nodeId === 'corner-a'), { nodeId: 'corner-a', burned: false, stage: 1, stages: 3, burn: null });
  const f = m.burn('p1'); // stages two and three
  assert.equal(f.completed, true);
  assert.equal(f.count, 1);
  assert.equal(f.nodeId, 'corner-a');
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'corner-a').burned, true);
});

test('every one of the five anchors burns, in any order, each exactly once; the fifth ends the haunt', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  for (const [i, node] of ['tribute-door', 'corner-b', 'hall', 'corner-a', 'hall-fork'].entries()) {
    m.place('p1', node);
    const f = m.burn('p1');
    assert.equal(f.count, i + 1);
    assert.equal(code(m.cmd('p1', 'beginBurn')), i === 4 ? 'WRONG_PHASE' : 'ALREADY_BURNED');
  }
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.pub().outcome, 'DARKNESS_BURNED_OUT');
  assert.equal(m.h.getLog().filter((e) => e.type === 'complete').length, 1);
  // resolved outcomes are final
  assert.equal(code(m.cmd('p1', 'allStop')), 'HAUNT_OVER');
  const late = m.h.dispatch('p1', { type: 'finishBurn', commandId: 'late', stopGeneration: 0, channelId: 'hold-1' }, m.now());
  assert.equal(late.ok, false);
  m.adv(60000);
  assert.equal(m.h.getPhase(), 'COMPLETE');
});

test('lease: only holdAck renews it; other accepted commands do not; 1499 ms survives, 1500 ms lapses', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  const a = m.cmd('p1', 'beginBurn');
  m.adv(1000);
  assert.equal(m.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true); // accepted, not a heartbeat
  assert.equal(code(m.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING'); // refused, not a heartbeat
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'shambler-001' })), 'ALREADY_CHANNELLING');
  m.adv(500);
  assert.equal(m.me('p1').hold, null); // lapsed at 1500
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: a.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'BURN_COOLDOWN'); // r3 P2-1: a lapsed lease is the burner's own ending
  m.adv(3000);
  const b = m.cmd('p1', 'beginBurn');
  m.adv(1499);
  const r = m.cmd('p1', 'holdAck', { channelId: b.channelId });
  assert.equal(r.ok, true);
  assert.equal(r.leaseExpiresAt, m.h.getNow() + 1500);
  m.adv(1499);
  assert.equal(m.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  m.adv(1500);
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
});

test('class 2: abandoning a hold banks nothing; a fresh begin restarts the 5000 ms from zero', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  const a = m.cmd('p1', 'beginBurn');
  m.hold('p1', a.channelId, 4500);
  assert.equal(m.cmd('p1', 'cancel', { channelId: a.channelId }).cancelled, true);
  m.adv(3000); // r3 P2-1: the burner's own cancel costs a 3000 ms re-begin cooldown
  const b = m.cmd('p1', 'beginBurn');
  assert.notEqual(b.channelId, a.channelId);
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  m.hold('p1', b.channelId, 4000);
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  assert.equal(m.pub().burnedCount, 0);
  // moving away and back also banks nothing
  m.cmd('p1', 'cancel', { channelId: b.channelId });
  m.cmd('p1', 'move', { toNodeId: 'corner-a' });
  m.cmd('p1', 'move', { toNodeId: 'hall' });
  m.adv(3000);
  const c = m.cmd('p1', 'beginBurn');
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: c.channelId })), 'HOLD_TOO_SHORT');
});

test('a burn is interrupted by a shambler hit, a move, a revive, a disconnect, tracking loss and a stale channel id', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  // shambler hit
  let b = m.cmd('p1', 'beginBurn');
  m.tweak((cp) => { m.mkShambler(cp, 9, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); });
  m.hold('p1', b.channelId, 1000);
  m.adv(100); // the hit lands at +1100 and interrupts the hold
  assert.equal(m.hpOf('p1'), 90);
  assert.equal(m.me('p1').hold, null);
  m.tweak((cp) => { cp.shamblers = []; });
  // move
  b = m.cmd('p1', 'beginBurn');
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'corner-a' }).ok, true);
  assert.equal(m.me('p1').hold, null);
  m.cmd('p1', 'move', { toNodeId: 'hall' });
  // tracking loss
  b = m.cmd('p1', 'beginBurn');
  m.h.setTrackingState('p1', 'lost', m.now());
  assert.equal(m.me('p1').hold, null);
  m.h.setTrackingState('p1', 'tracking', m.now());
  // a NON-host disconnect: the hold is gone and reconnect restores no hold (a host drop freezes instead, see the host-pause test)
  const t = mk({ players: ['p0', 'p1', 'p2'] });
  t.r3Calm();
  t.place('p1', 'hall');
  t.place('p2', 'hall');
  b = t.cmd('p1', 'beginBurn');
  t.h.setConnected('p1', false, t.now());
  t.h.setConnected('p1', true, t.now());
  assert.equal(t.me('p1').hold, null);
  assert.equal(code(t.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
});

// ============================================================ 6. multiplayer: the Watcher (no solo carry) and tags
test('multiplayer beginBurn needs a free Watcher: same node or one hop; two hops, busy, downed or tracking-lost does not count', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'corner-b'); // hall -> corner-a -> corner-b: two hops
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'NO_WATCHER');
  m.place('p2', 'corner-a'); // one hop
  const a = m.cmd('p1', 'beginBurn');
  assert.equal(a.ok, true);
  m.cmd('p1', 'cancel', { channelId: a.channelId });
  m.adv(3000); // past the r3 P2-1 re-begin cooldown
  m.place('p2', 'hall'); // same node
  assert.equal(m.cmd('p1', 'beginBurn').ok, true);
  // the solo hero needs none
  const solo = mk({ players: ['p1'] });
  solo.r3Calm();
  solo.place('p1', 'hall');
  assert.equal(solo.cmd('p1', 'beginBurn').ok, true);
  assert.equal(solo.snap().players[0].roles.watcher, false);
});

test('one burn in the room at a time (ANCHOR_BUSY across anchors), and a burner never watches: a cancelled burner is a Watcher again', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'corner-a');
  m.place('p3', 'hall');
  assert.equal(m.cmd('p1', 'beginBurn').ok, true);
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'ANCHOR_BUSY'); // r2 ruling: one burn in the room at a time, even with a free Watcher
  assert.equal(m.pub().anchors.filter((a) => a.burn).length, 1);
  const d = mk({ players: ['p1', 'p2'] });
  d.r3Calm();
  d.place('p1', 'hall');
  d.place('p2', 'corner-a');
  assert.equal(d.cmd('p1', 'beginBurn').ok, true);
  assert.equal(code(d.cmd('p2', 'beginBurn')), 'ANCHOR_BUSY'); // one at a time wins the check order; p1 would not be a Watcher anyway
  d.cmd('p1', 'cancel', { channelId: d.me('p1').hold.id });
  assert.equal(d.cmd('p2', 'beginBurn').ok, true); // p1 cancelled: it is a free Watcher one hop away (hall - corner-a) and the room is free
});

test('losing the Watcher RESETS the burn with a GENERIC public reason (never watcher-lost / tracking): leaving range, going down, disconnecting, tracking loss, expiry', () => {
  const reasons = [];
  let m0Log = [];
  const cases = {
    'moves away': (m) => m.cmd('p2', 'move', { toNodeId: 'hall-fork' }), // hall-fork is one hop from hall: still ok -> go on
    'two hops away': (m) => { m.place('p2', 'corner-b'); m.cmd('p2', 'cancel'); },
    'starts a burn of his own': null,
    'disconnects': (m) => m.h.setConnected('p2', false, m.now()),
    'loses tracking': (m) => m.h.setTrackingState('p2', 'lost', m.now()),
    'expires': (m) => { m.h.setConnected('p2', false, m.now()); m.h.expireSeat('p2', m.now() + 60000); },
  };
  for (const [name, act] of Object.entries(cases)) {
    if (!act) continue;
    const m = mk({ players: ['p1', 'p2', 'p3'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.place('p2', 'corner-a');
    m.place('p3', 'corner-b'); // too far to help
    const b = m.cmd('p1', 'beginBurn');
    assert.equal(b.ok, true, name);
    m.hold('p1', b.channelId, 2000);
    act(m);
    if (name === 'moves away') { assert.ok(m.me('p1').hold, 'one hop still watches'); continue; }
    assert.equal(m.me('p1').hold, null, name);
    reasons.push(m.h.getLog().filter((e) => e.type === 'hold-cancelled').map((e) => e.reason).pop());
    m0Log = m0Log.concat(m.h.getLog());
    assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'NO_ACTIVE_HOLD', name);
    assert.equal(m.pub().burnedCount, 0, name);
  }
  assert.ok(reasons.every((r) => ['interrupted', 'invalidated'].includes(r)), reasons.join());
  assert.ok(reasons.includes('interrupted'));
  assert.ok(!JSON.stringify(m0Log).includes('watcher-lost'));
});

test('a revive started by the only Watcher resets the burn; a Watcher that moves out of range resets it; nothing ever auto-completes', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  m.place('p3', 'hall-fork');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').downed = true; });
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 3000);
  assert.equal(m.cmd('p2', 'revive', { targetId: 'p3' }).ok, true); // the Watcher turns to something else
  assert.equal(m.me('p1').hold, null);
  assert.equal(m.h.getLog().filter((e) => e.type === 'hold-cancelled').pop().reason, 'interrupted');
  // with the watcher busy a fresh burn is refused, then allowed once the revive lands
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'NO_WATCHER');
  m.adv(3000);
  assert.equal(m.snap('p3').you.downed, false);
  assert.equal(m.cmd('p1', 'beginBurn').ok, true);
  m.hold('p1', m.me('p1').hold.id, 5000);
  // a Watcher that wanders off for the last second also loses the burn
  m.place('p3', 'corner-b');
  m.cmd('p2', 'move', { toNodeId: 'tribute-door' });
  assert.equal(m.me('p1').hold, null);
});

test('no solo carry: a duo cannot finish the fifth anchor without a Watcher; one revive later it can', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { cp.round.burned = ['hall', 'hall-fork', 'corner-a', 'corner-b']; });
  m.place('p1', 'tribute-door');
  m.place('p2', 'hall-fork');
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 5000);
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p2').downed = true; }); // the partner dropped
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_INTERRUPTED');
  assert.equal(m.h.getPhase(), 'R3');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'NO_WATCHER');
  m.adv(5000);
  assert.equal(m.h.getPhase(), 'R3'); // never auto-completes
  assert.equal(m.pub().burnedCount, 4);
});

test('watcher validation is order independent: a burn that loses ALL its helpers is reset whatever the ids, and a burner never becomes its own Watcher', () => {
  const run = (a, b) => {
    const m = mk({ players: ['p0', a, b, 'p9'] });
    m.r3Calm();
    m.place(a, 'hall');
    m.place(b, 'hall'); // b is a free hero on the burner's node: the Watcher
    m.place('p0', 'hall-fork');
    m.place('p9', 'hall-fork');
    const x = m.cmd(a, 'beginBurn');
    assert.equal(x.ok, true);
    assert.equal(code(m.cmd(b, 'beginBurn')), 'ANCHOR_BUSY');
    m.hold(a, x.channelId, 500);
    m.tweak((cp) => { for (const id of ['p0', 'p9', b]) cp.players.find((p) => p.id === id).downed = true; });
    m.cmd('p0', 'cancel');
    return [m.me(a).hold, m.pub().anchors.filter((q) => q.burn).length];
  };
  assert.deepEqual(run('p1', 'p2'), [null, 0]);
  assert.deepEqual(run('p2', 'p1'), [null, 0]);
});

test('tags: SOLO third tag -> FAILED DARKNESS_THREE_TAGS (not a down); the count is public', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  for (let i = 1; i <= 3; i += 1) {
    m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
    m.adv(100);
    m.adv(1000);
    if (i < 3) { assert.equal(tagsOf(m, 'p1'), i); assert.equal(m.h.getPhase(), 'R3'); assert.equal(m.snap('p1').you.downed, false); }
  }
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'DARKNESS_THREE_TAGS');
  assert.equal(tagsOf(m, 'p1'), 3);
  assert.equal(m.snap('p1').you.downed, false);
  assert.ok(m.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'DARKNESS_THREE_TAGS'));
});

test('tags: MULTIPLAYER third tag DOWNS that hero (revivable); the party continues; the revive resets tags and restores 50 HP / 0 Sanity', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'corner-a');
  for (let i = 1; i <= 3; i += 1) {
    m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; cp.darkness.nextMoveAt = cp.vt + 1e9; });
    m.adv(100);
    m.adv(1000);
  }
  assert.equal(tagsOf(m, 'p1'), 3);
  assert.equal(m.snap('p1').you.downed, true);
  assert.equal(m.h.getPhase(), 'R3'); // no multiplayer DARKNESS_THREE_TAGS
  assert.equal(m.h.getLog().filter((e) => e.type === 'downed').pop().source, 'darkness-tags');
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'PLAYER_DOWNED');
  assert.equal(m.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  m.adv(3000);
  const me = m.snap('p1').you;
  assert.equal(me.downed, false);
  assert.equal(me.hp, 50);
  assert.equal(me.sanity, 0);
  assert.equal(me.tags, 0);
  assert.ok(m.h.getLog().some((e) => e.type === 'revived'));
});

test('no quota discount: a down changes no requirement (five anchors, wave size, Watcher need, roster minimum)', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').downed = true; });
  const pub = m.pub();
  assert.equal(pub.anchorsRequired, 5);
  assert.equal(pub.darkness.maxHp, 200);
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.nextRefillAt = cp.vt + 1000; });
  m.adv(1000);
  assert.equal(m.pub().enemies.length, 3); // the refill is still N = 3 with one hero down
  m.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.darkness.nextMoveAt = cp.vt + 1e9; cp.darkness.nextAttackAt = cp.vt + 1e9; });
  m.place('p1', 'hall');
  m.place('p2', 'tribute-door'); // two hops from hall
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'NO_WATCHER'); // the downed hero cannot watch
});

test('tag counters reset at every round start and clear (per hero, per round)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.toR2();
  m.tweak((cp) => { cp.players[0].tags = 2; cp.players[1].tags = 1; });
  m.killAll();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.burned = ['hall']; });
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'BREATHER_2');
  assert.deepEqual(m.snap().players.map((p) => p.tags), [0, 0]);
});

// ============================================================ 7. loss codes and precedence
test('PARTY_WIPED: every hero downed -> FAILED, checked before the other roster losses', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { for (const p of cp.players) { p.hp = 10; } });
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.tweak((cp) => { m.mkShambler(cp, 5, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); m.mkShambler(cp, 6, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); });
  m.adv(100);
  m.tweak((cp) => { for (const a of cp.attacks) a.targetId = 'p1'; });
  m.adv(1000);
  assert.equal(m.snap('p1').you.downed, true);
  assert.equal(m.h.getPhase(), 'R3');
  m.tweak((cp) => { m.mkShambler(cp, 7, 'hall', { nextAttackAt: cp.vt + 100, nextMoveAt: cp.vt + 1e9 }); });
  m.adv(100);
  m.adv(1000);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_WIPED');
});

test('INSUFFICIENT_ROSTER: a multiplayer party that drops below two seated heroes fails; a solo run never does', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.h.setConnected('p2', false, m.now());
  assert.equal(m.h.getPhase(), 'R3');
  m.adv(60000);
  m.h.expireSeat('p2', m.now());
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
  const solo = mk({ players: ['p1'] });
  solo.r3Calm();
  solo.adv(100000);
  assert.equal(solo.h.getPhase(), 'R3');
});

test('ROUND_TIME_UP in R3, and PARTY_WIPED wins over INSUFFICIENT_ROSTER when both hold', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.adv(299999);
  assert.equal(m.h.getPhase(), 'R3');
  m.adv(1);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'ROUND_TIME_UP');
  // p1 downed, p2 disconnects and then expires: BOTH PARTY_WIPED (0 living) and INSUFFICIENT_ROSTER (1 retained seat) hold at the batch.
  const both = mk({ players: ['p1', 'p2'] });
  both.r3Calm();
  both.tweak((cp) => { cp.players[0].downed = true; });
  both.h.setConnected('p2', false, both.now());
  both.adv(60000);
  assert.equal(both.h.getPhase(), 'R3', 'past grace but not expired: roster verdicts wait for the batch');
  both.h.expireSeat('p2', both.now());
  assert.equal(both.h.getPhase(), 'FAILED');
  assert.equal(both.pub().outcome, 'PARTY_WIPED');
});

test('a disconnect never changes the solo flag, boss HP or the wave size', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  m.h.setConnected('p3', false, m.now());
  assert.equal(m.pub().soloHard, false);
  assert.equal(m.pub().darkness.maxHp, 200);
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.nextRefillAt = cp.vt + 100; });
  m.adv(100);
  assert.equal(m.pub().enemies.length, 3);
});

// ============================================================ 8. complete winning runs through ordinary play (public commands only)
const dist = (m, a, b) => {
  const g = m.h.getGraph();
  const seen = new Map([[a, 0]]);
  const q = [a];
  while (q.length) {
    const c = q.shift();
    for (const n of g.get(c).connections) if (!g.get(n).forbidden && !seen.has(n)) { seen.set(n, seen.get(c) + 1); q.push(n); }
  }
  return seen.has(b) ? seen.get(b) : Infinity;
};
const neighbours = (m, a) => m.h.getGraph().get(a).connections.filter((n) => !m.h.getGraph().get(n).forbidden).sort();
const stepTo = (m, from, to) => neighbours(m, from).sort((x, y) => dist(m, x, to) - dist(m, y, to) || (x < y ? -1 : 1))[0];

// One tick (500 ms) of an ordinary player. The leader burns anchors; helpers kill waves and stay free near the leader.
function playTick(m, pid, leaderId) {
  const s = m.snap(pid);
  const me = s.you;
  const hv = s.haunt;
  if (me.downed) return;
  const ph = hv.phase;
  if (ph.startsWith('BREATHER')) { if (pid === m.host) m.cmd(pid, 'skipBreather'); return; }
  if (!['R1', 'R2', 'R3'].includes(ph)) return;
  const sources = (a) => (a.sourceId === 'darkness' ? hv.darkness.nodeId : (hv.enemies.find((e) => e.id === a.sourceId) || {}).nodeId);
  const threats = hv.attacks.filter((a) => a.targetId === pid);
  // m.sloppy: the leader ignores the FIRST Darkness tell aimed at him, so the full run really takes a tag (spec s6) and recovers from it
  if (m.sloppy && pid === leaderId && !m.h.getLog().some((e) => e.type === 'tagged') && threats.some((a) => a.kind === 'runner')) return;
  if (me.hold && me.hold.remainingMs === 0) { m.cmd(pid, 'finishBurn', { channelId: me.hold.id }); return; } // a finished hold beats a tell that has not landed
  if (me.hold && threats.length && me.hold.remainingMs <= Math.min(...threats.map((a) => a.hitInMs)) - 500) { m.cmd(pid, 'holdAck', { channelId: me.hold.id }); return; }
  if (threats.length) {
    if (me.hold) m.cmd(pid, 'cancel', { channelId: me.hold.id });
    const from = threats.map(sources).filter(Boolean);
    const best = neighbours(m, me.nodeId).sort((x, y) => Math.min(...from.map((f) => dist(m, y, f))) - Math.min(...from.map((f) => dist(m, x, f))) || (x < y ? -1 : 1))[0];
    if (best && Math.min(...from.map((f) => dist(m, best, f))) >= 2) { m.cmd(pid, 'move', { toNodeId: best }); return; }
    if (Math.min(...threats.map((a) => a.hitInMs)) <= 500) m.cmd(pid, 'sidestep');
    return;
  }
  const strikeNow = () => {
    if (!me.hold && me.strikeTargets.length && me.strikeReadyInMs === 0) { m.cmd(pid, 'strike', { targetId: me.strikeTargets[0] }); return true; }
    return false;
  };
  if (pid !== leaderId) { // helper: kill what is in reach, then stay one hop from the leader and stay free
    if (strikeNow()) return;
    const lead = s.players.find((p) => p.id === leaderId);
    for (let i = 0; i < 3 && dist(m, m.snap(pid).you.nodeId, lead.nodeId) > 1; i += 1) m.cmd(pid, 'move', { toNodeId: stepTo(m, m.snap(pid).you.nodeId, lead.nodeId) });
    return;
  }
  if (me.hold) {
    m.cmd(pid, 'holdAck', { channelId: me.hold.id });
    if (me.hold.remainingMs === 0) m.cmd(pid, 'finishBurn', { channelId: me.hold.id });
    return;
  }
  if (strikeNow()) return;
  const wantBurn = (ph === 'R3' && hv.burnedCount < 5) || (ph === 'R2' && hv.burnedCount < 1);
  if (wantBurn) {
    const arrived = m.h.getLog().filter((e) => e.type === 'darkness-arrived').pop();
    const nextCheck = arrived ? arrived.t + 6000 * Math.floor((s.at - arrived.t) / 6000 + 1) : Infinity;
    const open = hv.anchors.filter((a) => !a.burned).map((a) => a.nodeId);
    if (open.includes(me.nodeId)) {
      if (nextCheck - s.at >= 5000) m.cmd(pid, 'beginBurn');
      return;
    }
    const dn = hv.darkness.nodeId;
    const goal = open.sort((x, y) => (dn ? dist(m, y, dn) - dist(m, x, dn) : 0) || dist(m, me.nodeId, x) - dist(m, me.nodeId, y))[0];
    for (let i = 0; i < 3 && m.snap(pid).you.nodeId !== goal; i += 1) m.cmd(pid, 'move', { toNodeId: stepTo(m, m.snap(pid).you.nodeId, goal) });
    return;
  }
  const live = hv.enemies.slice().sort((x, y) => dist(m, me.nodeId, x.nodeId) - dist(m, me.nodeId, y.nodeId))[0];
  if (live && dist(m, me.nodeId, live.nodeId) > 1) m.cmd(pid, 'move', { toNodeId: stepTo(m, me.nodeId, live.nodeId) });
}

function playToEnd(m, leaderId, maxMs = 900000) {
  m.begin();
  m.cmd(m.host, 'start');
  for (let t = 0; t < maxMs && !['COMPLETE', 'FAILED'].includes(m.h.getPhase()); t += 500) {
    for (const pid of m.ids.filter((x) => x !== leaderId).concat(leaderId)) playTick(m, pid, leaderId);
    m.adv(500);
  }
  return m;
}

for (const players of [['p1'], ['p1', 'p2'], ['p1', 'p2', 'p3']]) {
  const name = players.length === 1 ? 'solo' : players.length === 2 ? 'duo' : 'trio';
  test(`complete ${name} run: R1, R2 rehearsal, R3 five anchors under a hunting Darkness, ordinary commands only`, () => {
    const m = mk({ players });
    m.sloppy = true;
    playToEnd(m, 'p1');
    assert.equal(m.h.getPhase(), 'COMPLETE', JSON.stringify(m.pub().outcome));
    assert.equal(m.pub().outcome, 'DARKNESS_BURNED_OUT');
    const log = m.h.getLog();
    assert.equal(log.filter((e) => e.type === 'anchor-burned').length >= 6, true); // one rehearsal + five (or more after resets)
    assert.equal(log.filter((e) => e.type === 'anchor-burned' && e.phase === 'R3').length, 5);
    assert.deepEqual(m.pub().anchors.map((a) => a.burned), [true, true, true, true, true]);
    assert.ok(log.some((e) => e.type === 'attack-started' && e.kind === 'runner'), 'the Darkness actually hunted');
    assert.ok(log.some((e) => e.type === 'tagged'), 'the Darkness tagged at least once on the way (spec s6)');
    assert.ok(log.some((e) => e.type === 'enemy-struck'), 'the party really fought the waves');
    assert.equal(log.filter((e) => e.type === 'complete').length, 1);
    assert.ok(!log.some((e) => e.type === 'failed'));
  });
}

test('duo run: the burns really are held by one hero while a different hero is the Watcher (two simultaneous roles)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  const b = m.cmd('p1', 'beginBurn');
  const snap = m.snap('p2');
  assert.deepEqual(snap.players.map((p) => [p.id, p.roles.burner, p.roles.watcher]), [['p1', true, false], ['p2', false, true]]);
  assert.equal(snap.haunt.anchors.find((a) => a.nodeId === 'hall').burn.burnerId, 'p1');
  m.hold('p1', b.channelId, 5000);
  assert.equal(m.cmd('p1', 'finishBurn', { channelId: b.channelId }).ok, true);
});

// ============================================================ 9. kit invariants through this engine
test('one channel per actor: a burn blocks strike, sidestep, revive, a second burn and a revive blocks a burn', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.place('p3', 'hall');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').downed = true; m.mkShambler(cp, 4, 'hall', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.cmd('p1', 'beginBurn');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'shambler-004' })), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p3' })), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'ALREADY_CHANNELLING');
  assert.equal(m.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p2', 'revive', { targetId: 'p3' })), 'ALREADY_CHANNELLING');
});

test('allStop cancels the burn hold through the kit (one hold-cancelled), bumps the generation once, costs nothing', () => {
  const m = mk({ players: ['p1', 'p2', 'p3', 'p4'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  m.place('p3', 'tribute-door');
  m.place('p4', 'tribute-door');
  assert.equal(m.cmd('p1', 'beginBurn').ok, true);
  assert.equal(code(m.cmd('p3', 'beginBurn')), 'ANCHOR_BUSY'); // one burn in the room
  assert.equal(m.cmd('p2', 'allStop').ok, true);
  assert.equal(m.h.getStopGeneration(), 1);
  assert.equal(m.h.getLog().filter((e) => e.type === 'hold-cancelled' && e.reason === 'all-stop').length, 1);
  assert.deepEqual(m.h.checkpoint().holds, []);
  assert.equal(m.cmd('p2', 'allStop').alreadyStopped, true);
  assert.equal(m.h.getStopGeneration(), 1);
  assert.equal(m.pub().burnedCount, 0);
  assert.equal(code(m.h.dispatch('p1', { type: 'beginBurn', commandId: 'stale', stopGeneration: 0 }, m.now())), 'STALE_GENERATION');
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'STOPPED');
});

test('while stopped nothing advances; on resume tells come back at their FULL length and no hit is double counted', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
  m.adv(100);
  m.adv(600);
  m.cmd('p1', 'allStop');
  m.adv(120000);
  assert.equal(m.hpOf('p1'), 100);
  m.cmd('p1', 'resume');
  assert.equal(m.pub().attacks[0].hitInMs, 1000);
  assert.equal(m.pub().attacks.length, 1); // same id, no duplicate
  m.adv(999);
  assert.equal(m.hpOf('p1'), 100);
  m.adv(1);
  assert.equal(m.hpOf('p1'), 80);
  assert.equal(tagsOf(m, 'p1'), 1);
});

test('host drop freezes the whole match: no spawns, hops, tells or verdicts; commands are HOST_PAUSED; a burn survives the thaw', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.toR3();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.tweak((cp) => { for (const e of cp.shamblers) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.darkness.nextMoveAt = cp.vt + 1e9; cp.darkness.nextAttackAt = cp.vt + 1e9; cp.round.nextRefillAt = cp.vt + 1e9; });
  const b = m.cmd('p2', 'beginBurn');
  m.hold('p2', b.channelId, 2000);
  const before = JSON.stringify(m.h.checkpoint().shamblers) + m.h.getNow();
  m.h.setConnected('p1', false, m.now());
  assert.equal(m.h.isHostPaused(), true);
  m.adv(90000);
  assert.equal(JSON.stringify(m.h.checkpoint().shamblers) + m.h.getNow(), before);
  assert.equal(code(m.cmd('p2', 'beginBurn')), 'HOST_PAUSED');
  assert.ok(m.me('p2').hold, 'the frozen hold stays');
  m.h.setConnected('p1', true, m.now());
  assert.equal(m.h.isHostPaused(), false);
  assert.ok(m.me('p2').hold);
  assert.equal(m.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
});

test('batch expireSeats is order independent (host + burner + Watcher), one promotion, one judgement', () => {
  const run = (order) => {
    const m = mk({ players: ['p1', 'p2', 'p3', 'p4'] });
    m.r3Calm();
    m.place('p2', 'hall');
    m.place('p3', 'hall-fork');
    m.place('p4', 'hall-fork');
    const b = m.cmd('p2', 'beginBurn');
    assert.equal(b.ok, true);
    for (const id of ['p1', 'p2', 'p3']) m.h.setConnected(id, false, m.now());
    m.adv(60000);
    const r = m.h.expireSeats(order, m.now());
    return [r.expired, r.promotedHost, m.h.getHost(), m.h.getPhase(), m.pub().outcome, JSON.stringify(m.h.checkpoint().holds)];
  };
  const a = run(['p1', 'p2', 'p3']);
  assert.deepEqual(run(['p3', 'p1', 'p2', 'p3']), a);
  assert.equal(a[1], 'p4');
  assert.equal(a[3], 'FAILED'); // one retained seat is below the multiplayer minimum
  assert.equal(a[4], 'INSUFFICIENT_ROSTER');
});

test('PREP seat expiry rebuilds a fresh lobby: fresh nonce, empty replay cache, an empty lobby is allowed', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.begin();
  const before = m.h.checkpoint().opts.matchNonce;
  m.h.setConnected('p2', false, m.now());
  m.adv(60000);
  const r = m.h.expireSeat('p2', m.now());
  assert.equal(r.lobbyReset, true);
  assert.equal(m.h.getPhase(), 'LOBBY');
  assert.notEqual(m.h.checkpoint().opts.matchNonce, before);
  assert.deepEqual(m.h.checkpoint().seen, []);
  assert.deepEqual(m.snap('p1').players.map((p) => p.id), ['p1']);
  assert.equal(m.snap('p1').haunt.soloHard, true);
  m.h.setConnected('p1', false, m.now());
  m.adv(60000);
  assert.equal(m.h.expireSeat('p1', m.now()).expired, true);
  assert.equal(m.h.getSnapshot().players.length, 0);
});

test('dispatch echoes the command id only to the sender, on success, error and replay', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  const ok = m.cmd('p1', 'move', { toNodeId: 'corner-a' });
  const err = m.cmd('p1', 'move', { toNodeId: 'yard' });
  assert.equal(ok.ok, true);
  assert.equal(err.ok, false);
  assert.ok(ok.commandId && err.commandId && ok.commandId !== err.commandId);
  const a = m.h.dispatch('p2', { type: 'move', commandId: 'same', stopGeneration: 0, toNodeId: 'corner-a' }, m.now());
  const b = m.h.dispatch('p2', { type: 'move', commandId: 'same', stopGeneration: 0, toNodeId: 'corner-a' }, m.now());
  assert.equal(a.commandId, 'same');
  assert.equal(b.replayed, true);
  assert.equal(b.commandId, 'same');
  assert.ok(!JSON.stringify(m.h.getLog()).includes('commandId'));
  assert.ok(!JSON.stringify(m.snap('p2')).includes('same'));
});

test('replay: the same (player, commandId) returns the cached result and never re-executes', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.place('p1', 'corner-a');
  const send = () => m.h.dispatch('p1', { type: 'strike', commandId: 'dup', stopGeneration: 0, targetId: 'shambler-001' }, m.now());
  const first = send();
  assert.equal(first.dead, true);
  m.adv(2000);
  const second = send();
  assert.equal(second.replayed, true);
  assert.equal(second.dead, true);
  assert.equal(m.h.getLog().filter((e) => e.type === 'enemy-struck').length, 1);
});

test('class 10: replay keys never collide on string concatenation', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  const a = m.h.dispatch('p1', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now());
  const b = m.h.dispatch('p2', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now());
  assert.equal(a.replayed, undefined);
  assert.equal(b.replayed, undefined);
  assert.equal(m.h.dispatch('p1', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now()).replayed, true);
});

test('class 14: while stopped every gameplay command is refused and nothing moves', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.cmd('p1', 'allStop');
  const before = JSON.stringify(m.h.checkpoint().players);
  for (const [t, f] of [['move', { toNodeId: 'spine' }], ['strike', { targetId: 'shambler-001' }], ['sidestep', {}], ['beginBurn', {}], ['revive', { targetId: 'p1' }]]) {
    assert.equal(code(m.cmd('p2', t, f)), 'STOPPED', t);
  }
  assert.equal(JSON.stringify(m.h.checkpoint().players), before);
  assert.ok(m.snap('p2').stop.stopped);
});

test('class 17: refusals contain only the error, the sender command id and the replay marker', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  const refusals = [
    m.cmd('p2', 'begin'), m.cmd('p1', 'strike'), m.cmd('p1', 'beginBurn'), m.cmd('p1', 'finishBurn', { channelId: 'x' }), m.cmd('p1', 'holdAck', { channelId: 'x' }),
    m.cmd('p1', 'move', { toNodeId: 'yard' }), m.cmd('p1', 'nonsense'), m.cmd('p1', 'revive', { targetId: 'p2' }),
    m.h.dispatch('p1', { type: 'move', toNodeId: 'hall' }, m.now()), m.h.dispatch('p1', null, m.now()), m.h.dispatch('ghost', { type: 'cancel', commandId: 'g', stopGeneration: 0 }, m.now()),
  ];
  for (const r of refusals) {
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(typeof r.error.code, 'string');
    assert.deepEqual(Object.keys(r).sort().filter((k) => !['ok', 'error', 'commandId', 'replayed'].includes(k)), [], JSON.stringify(r));
  }
});

// ============================================================ 10. checkpoint / restore
test('checkpoint/restore round trip mid-R3 mid-burn: JSON string input, identical continuation', () => {
  const play = (restoreMidway) => {
    const m = mk({ players: ['p1', 'p2'], seed: 5, matchNonce: 77 });
    m.toR3();
    m.place('p1', 'hall');
    m.place('p2', 'hall-fork');
    m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
    const b = m.cmd('p1', 'beginBurn');
    m.hold('p1', b.channelId, 3000);
    if (restoreMidway) m.h.restore(JSON.stringify(m.h.checkpoint()));
    m.hold('p1', b.channelId, 2000);
    const f = m.cmd('p1', 'finishBurn', { channelId: b.channelId });
    m.adv(20000);
    return [f.ok, JSON.stringify(m.h.checkpoint()), JSON.stringify(m.snap('p2')), JSON.stringify(m.h.getLog())];
  };
  assert.deepEqual(play(true), play(false));
  assert.equal(play(true)[0], true);
});

test('restore(cp, realNow) rebases the real clock: a long outage spends neither the burn lease nor the tell', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 1000);
  const cp = m.h.checkpoint();
  m.h.restore(cp, m.now() + 3600000);
  assert.equal(m.h.getNow(), cp.vt); // the hour is not simulated
  assert.ok(m.h.getSnapshot('p1').you.hold);
  const remaining = m.h.getSnapshot('p1').you.hold.remainingMs;
  const later = m.now() + 3600000;
  assert.equal(m.h.dispatch('p1', { type: 'holdAck', commandId: 'late', stopGeneration: 0, channelId: b.channelId }, later + 500).ok, true);
  const ctor = D.createDarknessHaunt({ checkpoint: cp, startAt: 9999999 });
  assert.equal(ctor.getNow(), cp.vt);
  assert.equal(ctor.getSnapshot('p1').you.hold.remainingMs, remaining);
  assert.throws(() => m.h.restore({ v: 2 }), TypeError);
});

test('a restored lapsed lease can be neither renewed nor finished at the same virtual instant', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  const b = m.cmd('p1', 'beginBurn');
  m.adv(1499);
  const cp = m.h.checkpoint();
  cp.holds[0].leaseExpiresAt = cp.vt;
  m.h.restore(cp);
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
});

test('checkpoint is a deep clone and per-seat state is never shared after restore', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  const cp = m.h.checkpoint();
  cp.players[0].hp = 1;
  cp.round.burned.push('hall');
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(m.pub().burnedCount, 0);
  m.h.restore(m.h.checkpoint());
  m.tweak((c) => { c.players[0].tags = 2; });
  assert.equal(tagsOf(m, 'p2'), 0);
  assert.equal(tagsOf(m, 'p1'), 2);
});

// ============================================================ 11. privacy per viewer
test('privacy: only the owner sees their own meters and hold; nothing else leaks', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p1').hp = 77; cp.players.find((p) => p.id === 'p1').sanity = 63; });
  const b = m.cmd('p1', 'beginBurn');
  const own = m.snap('p1').you;
  assert.equal(own.hp, 77);
  assert.equal(own.sanity, 63);
  assert.equal(own.hold.id, b.channelId);
  assert.ok(own.hold.leaseExpiresAt);
  for (const viewer of [m.snap('p0'), m.snap('p2'), m.h.getSnapshot(), m.h.getSnapshot('unknown')]) {
    const pubText = JSON.stringify({ ...viewer, you: null });
    for (const bad of ['matchNonce', 'nonce', 'leaseExpiresAt', 'lease', 'seed', 'commandId', b.channelId, '"hp":77', '"sanity":63']) assert.equal(pubText.includes(bad), false, bad);
    for (const p of viewer.players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles', 'tags']);
    assert.equal(viewer.you === null || viewer.you.id !== 'p1' || viewer.you.hold !== undefined, true);
  }
  assert.equal(m.snap('p0').you.hp, 100);
  assert.equal(m.snap('p0').you.hold, null);
  assert.ok(m.h.getDirectorSnapshot().director.privateLog.length >= 0);
});

test('privacy: the public log drops channel / item / command / hold ids while the private log keeps them', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(m.cmd('p1', 'cancel', { channelId: b.channelId }).cancelled, true);
  for (const rows of [m.h.getLog(), m.h.getRecentLog(), m.h.checkpoint().log]) {
    const pub = JSON.stringify(rows);
    assert.ok(rows.some((e) => e.type === 'hold-cancelled'));
    for (const bad of ['channelId', 'itemId', 'commandId', 'holdId', b.channelId]) assert.equal(pub.includes(bad), false, bad);
  }
  const cancellation = m.h.checkpoint().privateLog.find((e) => e.type === 'hold-cancelled');
  assert.equal(cancellation.channelId, b.channelId);
});

test('privacy: identical unauthorized payloads, errors and logs for different seeds, nonces and private meters over identical histories', () => {
  function run(seed, matchNonce, hp) {
    const m = mk({ players: ['p0', 'p1', 'p2', 'p3'], seed, matchNonce });
    m.r3Calm();
    m.place('p2', 'hall');
    m.place('p3', 'hall-fork');
    m.tweak((cp) => { const secret = cp.players.find((p) => p.id === 'p2'); secret.hp = hp; secret.sanity = 100 - hp; });
    const b = m.cmd('p2', 'beginBurn');
    const own = m.me('p2');
    assert.equal(own.hp, hp); // the secret IS present in the authorised view
    assert.equal(own.hold.id, b.channelId);
    const trace = [];
    const sample = () => {
      const tries = [m.cmd('p1', 'finishBurn', { channelId: b.channelId }), m.cmd('p1', 'holdAck', { channelId: b.channelId }), m.cmd('p1', 'cancel', { channelId: b.channelId })];
      assert.equal(code(tries[0]), 'NO_ACTIVE_HOLD');
      trace.push(JSON.stringify({
        viewers: [null, 'spectator', 'p0', 'p1', 'p3'].map((pid) => m.h.getSnapshot(pid)),
        log: m.h.getLog(), recent: m.h.getRecentLog(), tries: tries.map((t) => ({ ...t, commandId: undefined })),
      }));
    };
    sample();
    m.h.setConnected('p3', false);
    m.h.setConnected('p3', true);
    m.h.restore(m.h.checkpoint());
    sample();
    m.h.setConnected('p0', false);
    assert.equal(m.h.expireSeat('p0').promotedHost, 'p1');
    sample();
    return trace.map((t) => t.replaceAll(b.channelId, 'CH'));
  }
  const a = run(11, 1, 77);
  const b = run(89, 12345, 63);
  assert.deepEqual(a, b);
  assert.ok(a.length === 3 && a.every((t) => t.length > 1000)); // non-vacuous: real traces were compared
});

// ============================================================ 12. clock: determinism, floors, clamp, chunk equivalence
test('determinism: two engines, same seed and nonce, same command script, identical snapshots and checkpoints', () => {
  const play = () => {
    const m = mk({ players: ['p0', 'p1', 'p2'], seed: 5, matchNonce: 77 });
    m.toR3();
    m.place('p1', 'hall');
    m.place('p2', 'corner-a');
    m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
    const b = m.cmd('p1', 'beginBurn');
    m.hold('p1', b.channelId, 1000);
    m.cmd('p0', 'strike', { targetId: 'shambler-001' });
    m.adv(40000);
    return [JSON.stringify(m.h.checkpoint()), JSON.stringify(m.snap('p1')), JSON.stringify(m.h.getLog())];
  };
  assert.deepEqual(play(), play());
});

test('the seed and nonce change nothing observable: there is no hidden draw in this haunt', () => {
  const play = (seed, matchNonce) => {
    const m = mk({ players: ['p1', 'p2'], seed, matchNonce });
    m.toR3();
    m.adv(70000);
    return JSON.stringify([m.snap('p1'), m.h.getLog()]);
  };
  assert.equal(play(1, 2), play(99, 123456));
});

test('fractional real-time inputs are floored to integer virtual ms everywhere', () => {
  const h = D.createDarknessHaunt({ roomId: 'minotaur-room-a', seed: 3, startAt: 1000.7, trackingImmunityDelayMs: 2500.9, matchNonce: 1 });
  h.addPlayer({ id: 'p1', name: 'P1' });
  h.dispatch('p1', { type: 'begin', commandId: 'b', stopGeneration: 0 }, 1500.9);
  h.dispatch('p1', { type: 'start', commandId: 's', stopGeneration: 0 }, 1750.3);
  h.advanceTo(9000.6);
  const walk = (v) => { if (typeof v === 'number') assert.equal(Number.isInteger(v), true, String(v)); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(h.checkpoint());
  assert.equal(h.checkpoint().opts.trackingImmunityDelayMs, 2500);
});

test('a long sleep is clamped to 900000 ms of catch-up with a clock-jump-clamped log, never a runaway', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.adv(10 * 3600 * 1000);
  const clamp = m.h.getLog().find((e) => e.type === 'clock-jump-clamped');
  assert.ok(clamp);
  assert.equal(clamp.simulatedMs, 900000);
});

test('class 9: nothing spawns, hops, tells or fails while hostPaused or with an empty roster', () => {
  const m = mk({ players: ['p1'] });
  m.toR3();
  m.h.setConnected('p1', false, m.now());
  const before = JSON.stringify(m.h.checkpoint().shamblers) + JSON.stringify(m.h.checkpoint().darkness) + m.h.getNow();
  m.adv(500000);
  assert.equal(JSON.stringify(m.h.checkpoint().shamblers) + JSON.stringify(m.h.checkpoint().darkness) + m.h.getNow(), before);
  assert.equal(m.h.getPhase(), 'R3');
  const e = mk({ players: ['p1', 'p2'] });
  e.toR3();
  e.h.setConnected('p1', false, e.now());
  e.h.setConnected('p2', false, e.now());
  e.h.expireSeats(['p1', 'p2'], e.now() + 60000);
  const stamp = e.h.getNow();
  e.adv(400000);
  assert.equal(e.h.getNow(), stamp);
  assert.equal(e.h.getPhase(), 'R3'); // an empty roster is frozen, not failed
});

test('tracking loss: attacks drop after the 2500 ms immunity delay; a hit one ms before it still lands', () => {
  const run = (wait) => {
    const m = mk({ players: ['p1'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
    m.adv(100);
    m.h.setTrackingState('p1', 'lost', m.now());
    m.adv(wait);
    return [m.hpOf('p1'), tagsOf(m, 'p1')];
  };
  assert.deepEqual(run(1000), [80, 1]); // the tell resolves inside the delay window
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(2500);
  assert.equal(m.snap('p1').you.trackingImmune, true);
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 100; });
  m.adv(2000);
  assert.deepEqual([m.hpOf('p1'), tagsOf(m, 'p1')], [100, 0]);
});

// ============================================================ 10. round 2 review fixes (darkness-r1)
const P3 = ['p1', 'p2', 'p3'];
const parked = { nextAttackAt: 0, nextMoveAt: 0 }; // placeholder: callers pass absolute times through mkShambler extras

test('r2 P1(a): shambler checks are staggered off the Darkness beat: first check spawn + 6000 + 1000 * (1 + (serial - 1) % 5), then every 6000', () => {
  for (let s = 1; s <= 5; s += 1) {
    const off = D.ATTACK_EVERY_MS + D.SHAMBLER_PHASE_STEP_MS * (1 + ((s - 1) % D.SHAMBLER_PHASE_SLOTS));
    assert.notEqual(off % D.ATTACK_EVERY_MS, 0, 'never on the Darkness grid');
  }
  assert.deepEqual([1, 2, 3, 4, 5].map((s) => (D.SHAMBLER_PHASE_STEP_MS * (1 + ((s - 1) % D.SHAMBLER_PHASE_SLOTS))) % D.ATTACK_EVERY_MS), [1000, 2000, 3000, 4000, 5000]);
  const m = mk({ players: P3 });
  m.toR3();
  const cp = m.h.checkpoint();
  assert.deepEqual(cp.shamblers.map((e) => e.nextAttackAt - e.spawnedAt), [7000, 8000, 9000]);
  assert.equal(cp.darkness.nextAttackAt - cp.darkness.spawnedAt, 6000); // the Darkness keeps the plain 6000 beat
  // behaviour: a lone serial-1 shambler beside a solo hero tells at spawn+7000 (not +6000), and again 6000 later
  const solo = mk({ players: ['p1'] });
  solo.r3Calm();
  solo.place('p1', 'hall');
  solo.tweak((cp2) => { m.mkShambler(cp2, 1, 'hall', { spawnedAt: cp2.vt, nextMoveAt: cp2.vt + 1e9, nextAttackAt: cp2.vt + 6000 + 1000 }); });
  solo.adv(6999);
  assert.deepEqual(solo.pub().attacks, []);
  solo.adv(1);
  assert.equal(solo.pub().attacks.length, 1);
  assert.equal(solo.pub().attacks[0].kind, 'shambler');
  solo.adv(1000);
  assert.equal(solo.hpOf('p1'), 90);
  solo.adv(4999);
  assert.deepEqual(solo.pub().attacks, []);
  solo.adv(1);
  assert.equal(solo.pub().attacks.length, 1); // the second check is 6000 after the first (+13000)
  // spawn through the engine itself: a refill-spawned serial takes ITS serial's phase
  const r = mk({ players: ['p1'] });
  r.toR3();
  r.tweak((cp2) => { for (const e of cp2.shamblers) e.status = 'DEAD'; cp2.round.nextRefillAt = cp2.vt + 100; });
  r.adv(100);
  const fresh = r.h.checkpoint().shamblers.find((e) => e.status === 'ALIVE');
  assert.equal(fresh.nextAttackAt - fresh.spawnedAt, 6000 + 1000 * (1 + ((fresh.serial - 1) % 5)));
});

test('r2 P1(b): in R3 shamblers walk toward the active burner, not the nearest hero (and toward the nearest hero when nobody burns)', () => {
  const run = (burn) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall-fork'); // the burner
    m.place('p2', 'hall'); // the Watcher, equally near the shambler but earlier in node order
    if (burn) assert.equal(m.cmd('p1', 'beginBurn').ok, true);
    m.tweak((cp) => { m.mkShambler(cp, 9, 'corner-b', { nextMoveAt: cp.vt + 100, nextAttackAt: cp.vt + 1e9 }); });
    m.adv(100);
    return m.pub().enemies.find((e) => e.id === 'shambler-009').nodeId;
  };
  assert.equal(run(true), 'spine'); // toward hall-fork, the burner
  assert.equal(run(false), 'corner-a'); // toward hall (nearest hero, node order)
});

test('r2 P1(c): a live shambler on the burner\'s node PAUSES the burn (no reset, nothing lost); it resumes when the node is clear', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 2000);
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'hall').burn.progressMs, 2000);
  m.tweak((cp) => { m.mkShambler(cp, 9, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); });
  m.hold('p1', b.channelId, 3000); // five seconds of hold time in all, three of them paused
  const paused = m.pub().anchors.find((a) => a.nodeId === 'hall').burn;
  assert.deepEqual([paused.progressMs, paused.paused], [2000, true]);
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  assert.ok(m.me('p1').hold, 'not reset');
  assert.equal(m.cmd('p2', 'strike', { targetId: 'shambler-009' }).ok, true); // the Watcher clears the node
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'hall').burn.paused, false);
  m.hold('p1', b.channelId, 2500);
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'hall').burn.progressMs, 4500);
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  m.hold('p1', b.channelId, 500);
  assert.equal(m.cmd('p1', 'finishBurn', { channelId: b.channelId }).ok, true); // stage one of three
  assert.ok(!m.h.getLog().some((e) => e.type === 'hold-cancelled'));
  assert.equal(stageOfAnchor(m, 'hall'), 1);
  assert.equal(m.pub().burnedCount, 0);
});

test('r2 P1(c): the burner is never the sole victim of an unavoidable hit: the Watcher steps to the burner\'s node and strikes the shambler during its tell', () => {
  const run = (watcherActs) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.place('p2', 'hall-fork'); // two hops from corner-a: NOT in the shambler's reach yet
    const b = m.cmd('p1', 'beginBurn');
    m.hold('p1', b.channelId, 1000);
    m.tweak((cp) => { m.mkShambler(cp, 9, 'corner-a', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 100 }); });
    m.adv(100);
    const tell = m.pub().attacks;
    assert.equal(tell.length, 1);
    assert.equal(tell[0].targetId, 'p1'); // aimed at the burner
    if (watcherActs) {
      assert.equal(m.cmd('p2', 'move', { toNodeId: 'hall' }).ok, true); // still a Watcher: on the burner's node
      assert.equal(m.cmd('p2', 'strike', { targetId: 'shambler-009' }).ok, true);
      assert.ok(m.h.getLog().some((e) => e.type === 'attack-cancelled' && e.reason === 'enemy-dead'));
    }
    if (watcherActs) m.hold('p1', b.channelId, 1500);
    else m.adv(1500);
    return m;
  };
  const good = run(true);
  assert.equal(good.hpOf('p1'), 100);
  assert.ok(good.me('p1').hold, 'the hold survived');
  good.hold('p1', good.me('p1').hold.id, 2500);
  assert.equal(good.cmd('p1', 'finishBurn', { channelId: good.me('p1').hold.id }).ok, true);
  const bad = run(false); // an idle Watcher: the hit lands and the hold is interrupted
  assert.equal(bad.hpOf('p1'), 90);
  assert.equal(bad.me('p1').hold, null);
});

// A compact bot for the carry probe: p1 burns on the solo rhythm (never strikes unless asked), p2 is the Watcher.
function carryRun(watcher, p1Strikes, players = ['p1', 'p2']) {
  const m = mk({ players });
  m.toR3();
  const t0 = m.now();
  const arrived = m.h.getLog().filter((e) => e.type === 'darkness-arrived').pop().t;
  const ROUTE = ['hall', 'hall-fork', 'tribute-door', 'hall-fork', 'hall', 'corner-a', 'corner-b'];
  let ri = 0;
  let lastMove = -1e9;
  let lastMove2 = -1e9;
  for (let i = 0; i < 3000 && m.h.getPhase() === 'R3'; i += 1) {
    const s = m.snap('p1');
    const me = s.you;
    const hv = s.haunt;
    const vt = s.at;
    const mine = hv.attacks.filter((a) => a.targetId === 'p1');
    const nextCheck = arrived + 6000 * (Math.floor((vt - arrived) / 6000) + 1);
    const partner = players.length > 1 ? s.players.find((p) => p.id === 'p2') : null;
    if (!me.downed) {
      if (me.hold) {
        const paused = hv.anchors.find((a) => a.nodeId === me.nodeId).burn.paused;
        if (me.hold.remainingMs === 0 && !paused) m.cmd('p1', 'finishBurn', { channelId: me.hold.id });
        else if (mine.length && Math.min(...mine.map((a) => a.hitInMs)) <= 600) m.cmd('p1', 'cancel', { channelId: me.hold.id });
        else if (vt % 500 === 0) m.cmd('p1', 'holdAck', { channelId: me.hold.id });
      } else if (mine.length) {
        if (Math.min(...mine.map((a) => a.hitInMs)) <= 400) m.cmd('p1', 'sidestep');
      } else if (p1Strikes && me.strikeTargets.length && me.strikeReadyInMs === 0) {
        m.cmd('p1', 'strike', { targetId: me.strikeTargets[0] });
      } else if (partner && partner.downed) {
        if (nextCheck - vt >= 3100) m.cmd('p1', 'revive', { targetId: 'p2' });
      } else {
        const open = hv.anchors.filter((a) => !a.burned).map((a) => a.nodeId);
        if (open.includes(me.nodeId)) { if (nextCheck - vt >= 5100) m.cmd('p1', 'beginBurn'); } else if (vt - lastMove >= 1500) {
          while (ri < ROUTE.length - 1 && ROUTE[ri] !== me.nodeId) ri += 1;
          const nxt = ROUTE[ri + 1];
          if (nxt && m.cmd('p1', 'move', { toNodeId: nxt }).ok) { lastMove = vt; ri += 1; }
        }
      }
    }
    if (partner && !partner.downed) {
      const w = m.snap('p2').you;
      const mine2 = m.snap('p2').haunt.attacks.filter((a) => a.targetId === 'p2');
      if (watcher === 'active' && mine2.length && Math.min(...mine2.map((a) => a.hitInMs)) <= 400) m.cmd('p2', 'sidestep');
      else if (watcher === 'active' && w.strikeTargets.length && w.strikeReadyInMs === 0) {
        const aim = hv.attacks.filter((a) => a.kind === 'shambler' && a.targetId === 'p1').map((a) => a.sourceId).filter((id) => w.strikeTargets.includes(id));
        m.cmd('p2', 'strike', { targetId: aim[0] || w.strikeTargets[0] });
      } else if (vt - lastMove2 >= 1500 && dist(m, w.nodeId, me.nodeId) > (watcher === 'active' ? 0 : 1)) {
        if (m.cmd('p2', 'move', { toNodeId: stepTo(m, w.nodeId, me.nodeId) }).ok) lastMove2 = vt;
      }
    }
    m.adv(100);
  }
  return { m, ms: m.now() - t0, phase: m.h.getPhase(), outcome: m.pub().outcome, burned: m.pub().burnedCount };
}

test('r2 P1 carry probe: a Watcher who only walks no longer carries R3 for a non-striking burner; an active Watcher wins the duo in reasonable time', () => {
  const passive = carryRun('passive', false);
  assert.equal(passive.phase, 'FAILED', 'a presence-only Watcher must not win');
  assert.equal(passive.outcome, 'ROUND_TIME_UP');
  assert.ok(passive.burned < 5);
  const active = carryRun('active', false);
  assert.equal(active.phase, 'COMPLETE');
  assert.equal(active.outcome, 'DARKNESS_BURNED_OUT');
  assert.ok(active.ms <= 120000, `active duo took ${active.ms} ms`);
  const strikes = active.m.h.getLog().filter((e) => e.type === 'enemy-struck' && e.playerId === 'p2').length;
  assert.ok(strikes >= 1, 'the Watcher really struck shamblers');
});

test('r2 P1 solo stays winnable with real play (strike the wave between burns, dodge the Darkness)', () => {
  const solo = carryRun(null, true, ['p1']);
  assert.equal(solo.phase, 'COMPLETE');
  assert.equal(solo.outcome, 'DARKNESS_BURNED_OUT');
  assert.ok(solo.ms <= 120000, `solo took ${solo.ms} ms`);
  const noStrike = carryRun(null, false, ['p1']); // the old rhythm-only exploit is gone
  assert.equal(noStrike.phase, 'FAILED');
});

test('r2 P2-2: a tracking blip at the check beat cannot skip the tell: a hero whose loss is younger than the delay is still targeted', () => {
  const setup = () => {
    const m = mk({ players: ['p1'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 1000; });
    return m;
  };
  const m = setup();
  m.adv(999); // C - 1
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(2); // C + 1: the check ran while tracking was lost
  m.h.setTrackingState('p1', 'tracking', m.now());
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.pub().attacks[0].targetId, 'p1');
  assert.equal(m.pub().attacks[0].kind, 'runner');
  m.adv(1000);
  assert.deepEqual([m.hpOf('p1'), tagsOf(m, 'p1')], [80, 1]); // it lands
  // and it is still a normal tell: a sidestep in the last 500 ms evades
  const d = setup();
  d.adv(999);
  d.h.setTrackingState('p1', 'lost', d.now());
  d.adv(2);
  d.h.setTrackingState('p1', 'tracking', d.now());
  d.adv(600);
  assert.equal(d.cmd('p1', 'sidestep').ok, true);
  d.adv(1000);
  assert.deepEqual([d.hpOf('p1'), tagsOf(d, 'p1')], [100, 0]);
  // boundary: 2499 ms of loss is still targeted at the check, 2500 ms is immunity (no tell)
  for (const [lostFor, tells] of [[2499, 1], [2500, 0]]) {
    const x = setup();
    x.tweak((cp) => { cp.darkness.nextAttackAt = cp.vt + lostFor; });
    x.h.setTrackingState('p1', 'lost', x.now());
    x.adv(lostFor);
    assert.equal(x.pub().attacks.length, tells, `lost for ${lostFor} ms`);
  }
});

test('r2 P2-3/P2-4: no tracking state and no per-hero damage amount in any public output; the Director log keeps the amounts', () => {
  const m = mk({ players: P3 });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  m.place('p3', 'hall-fork');
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 1000);
  const before = m.snap('p3').players.find((p) => p.id === 'p2').roles.watcher;
  m.h.setTrackingState('p2', 'lost', m.now()); // p3 still covers: the burn goes on
  assert.ok(m.me('p1').hold);
  assert.equal(before, true);
  assert.equal(m.snap('p3').players.find((p) => p.id === 'p2').roles.watcher, true, 'public watcher must not depend on tracking state');
  assert.ok(!JSON.stringify(m.snap('p3').players).includes('tracking'));
  // damage: a hit shows no amount publicly; the Director log has it; self HP is still in the self view
  m.tweak((cp) => { m.mkShambler(cp, 9, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 100 }); });
  m.adv(1100);
  const pub = m.h.getLog().filter((e) => e.type === 'damage');
  assert.ok(pub.length >= 1);
  assert.ok(pub.every((e) => !('amount' in e)), JSON.stringify(pub));
  assert.ok(!m.h.getLog().some((e) => e.type === 'damage-blocked-tracking-loss' && 'amount' in e));
  assert.ok(m.h.getDirectorSnapshot().director.privateLog.some((e) => e.type === 'damage' && Number.isInteger(e.amount)));
  assert.equal(m.snap('p1').you.hp < 100, true);
  assert.ok(!('hp' in m.snap('p2').players.find((p) => p.id === 'p1')));
});

test('r2 P2-7: finishBurn is refused ROSTER_UNSETTLED while a seat is past grace but not expired, and nothing is burned', () => {
  const m = mk({ players: P3 });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  m.place('p3', 'corner-b');
  m.h.setConnected('p3', false, m.now());
  m.adv(56000);
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(b.ok, true);
  m.hold('p1', b.channelId, 5000); // the third seat crosses the 60000 ms grace during the hold
  assert.equal(m.h.getPhase(), 'R3');
  assert.equal(code(m.cmd('p1', 'finishBurn', { channelId: b.channelId })), 'ROSTER_UNSETTLED');
  assert.equal(stageOfAnchor(m, 'hall'), 0); // nothing credited
  assert.ok(m.me('p1').hold, 'the hold is kept');
  m.h.expireSeat('p3', m.now()); // the batch settles the roster
  assert.equal(m.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  assert.equal(m.cmd('p1', 'finishBurn', { channelId: b.channelId }).ok, true);
  assert.equal(stageOfAnchor(m, 'hall'), 1);
});

test('r2 P2-8: a host drop does not cancel a revive running on the host; it survives the freeze and finishes after the thaw', () => {
  const m = mk({ players: P3 });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p1').downed = true; });
  assert.equal(m.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  m.adv(1000);
  m.h.setConnected('p1', false, m.now()); // p1 is the host
  assert.equal(m.h.isHostPaused(), true);
  assert.equal(m.pub().revives.length, 1, 'the revive is frozen, not cancelled');
  assert.ok(!m.h.getLog().some((e) => e.type === 'revive-cancelled'));
  m.adv(30000);
  m.h.setConnected('p1', true, m.now());
  assert.equal(m.pub().revives.length, 1);
  m.adv(2000);
  assert.equal(m.snap('p1').you.downed, false);
  assert.equal(m.snap('p1').you.hp, 50);
});

test('r2 judgeUnsettled hook: a multiplayer third tag resolves (a down, not a loss) inside the unsettled window, the round clock fires with a seat past grace, roster verdicts wait for the expiry batch', () => {
  assert.equal(typeof D.createDarknessHaunt, 'function');
  // The kit provides the hook (the engine registers judgeUnsettled, the one door for a loss while the roster is unsettled).
  // A solo third tag can never meet an unsettled roster. Not because a gone solo seat freezes the match (it only does with the default
  // pauseOnHostDisconnect; the option is supported), but because a tag only grows on a LANDED hit, a hit needs a connected target, and it
  // lands inside kit.batch where judgeRun runs in the same step: judgeUnsettled can never see a new third tag (mutant N04 is equivalent).
  // In a party the third tag DOWNS and never fails the run, whatever the roster state.
  const party = mk({ players: P3 });
  party.r3Calm();
  party.place('p1', 'hall');
  party.h.setConnected('p3', false, party.now());
  party.adv(58500);
  party.tweak((cp) => { cp.players[0].tags = 2; cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + 1000; cp.darkness.nextMoveAt = cp.vt + 1e9; });
  party.adv(2200); // the tell opens at 59500 and lands at 60500: after p3 went past grace at 60000, before any expiry
  assert.equal(party.snap('p1').you.downed, true); // the third tag, resolved inside the unsettled window
  assert.equal(party.h.getPhase(), 'R3');
  // the round clock is an independent deadline: it fires with a seat past grace
  const clock = mk({ players: ['p1', 'p2'] });
  clock.r3Calm();
  clock.h.setConnected('p2', false, clock.now());
  clock.adv(299999);
  assert.equal(clock.h.getPhase(), 'R3');
  clock.adv(1);
  assert.equal(clock.pub().outcome, 'ROUND_TIME_UP');
  // roster verdicts (PARTY_WIPED / INSUFFICIENT_ROSTER) wait for the expiry batch, then are judged once
  const wait = mk({ players: ['p1', 'p2'] });
  wait.r3Calm();
  wait.h.setConnected('p2', false, wait.now());
  wait.adv(61000);
  assert.equal(wait.h.getPhase(), 'R3');
  wait.h.expireSeat('p2', wait.now());
  assert.equal(wait.pub().outcome, 'INSUFFICIENT_ROSTER');
});

test('r2 P2-9: the refill deadline is its own clock edge: a coarse advance and sliced advances agree when only a refill is due', () => {
  const run = (slices) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.tweak((cp) => { cp.round.nextRefillAt = cp.vt + 7777; });
    for (const dt of slices) m.adv(dt);
    return m;
  };
  const coarse = run([20000]);
  const sliced = run(Array.from({ length: 200 }, () => 100));
  assert.equal(JSON.stringify(sliced.h.checkpoint()), JSON.stringify(coarse.h.checkpoint()));
  assert.equal(JSON.stringify(sliced.h.getLog()), JSON.stringify(coarse.h.getLog()));
  const spawned = coarse.h.getLog().filter((e) => e.type === 'enemy-spawned' && e.t > 0);
  assert.ok(spawned.length >= 2, 'the refill happened');
  assert.equal(spawned[0].t - coarse.h.getLog().find((e) => e.type === 'round-started').t, 7777); // at the deadline, not at the end of the slice
});

// ============================================================ 11. round 3 fixes (darkness-r2 review, overseer rulings r2)
// P1 pacing: three 5 s stages per anchor, the Darkness relights a partly burned anchor, one burn in the room at a time.
const parkDarkness = (cp) => { cp.darkness.nextMoveAt = cp.vt + 1e9; cp.darkness.nextAttackAt = cp.vt + 1e9; };

test('r3 P1 stages: an R3 anchor needs THREE 5 s stages; progress is public; only the third extinguishes; the R2 rehearsal is one stage', () => {
  assert.equal(D.ANCHOR_STAGES, 3);
  assert.equal(D.REHEARSAL_STAGES, 1);
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall-fork');
  assert.deepEqual(m.pub().anchors.map((a) => [a.stage, a.stages]), [0, 1, 2, 3, 4].map(() => [0, 3]));
  const s1 = m.burnStage('p1');
  assert.deepEqual([s1.completed, s1.stage, s1.stages, s1.count, s1.outcome], [false, 1, 3, 0, null]);
  assert.deepEqual([m.pub().burnedCount, stageOfAnchor(m, 'hall'), m.pub().darkness.hp], [0, 1, 200]); // dimmed, not out: the meter is untouched
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'hall').burned, false);
  // the stage is progress on the ANCHOR: another hero may take the next stage, and a stage ending frees the room for the next burn
  m.place('p1', 'hall-fork');
  m.place('p2', 'hall');
  const s2 = m.burnStage('p2');
  assert.deepEqual([s2.completed, s2.stage], [false, 2]);
  m.place('p1', 'hall'); // a second hero on the node, p2 watches from the same node
  const s3 = m.burnStage('p1');
  assert.deepEqual([s3.completed, s3.count, s3.stage, s3.stages], [true, 1, 3, 3]);
  assert.deepEqual([m.pub().burnedCount, m.pub().darkness.hp, stageOfAnchor(m, 'hall'), m.pub().anchors.find((a) => a.nodeId === 'hall').burned], [1, 160, 0, true]);
  const log = m.h.getLog();
  assert.deepEqual(log.filter((e) => e.type === 'anchor-dimmed').map((e) => [e.nodeId, e.stage, e.stages]), [['hall', 1, 3], ['hall', 2, 3]]);
  assert.equal(log.filter((e) => e.type === 'anchor-burned' && e.phase === 'R3').length, 1); // "extinguished once"
  for (const e of log.filter((x) => x.type === 'anchor-dimmed')) assert.ok(!('channelId' in e) && !('commandId' in e));
  // R2 rehearsal: ONE stage
  const r = mk({ players: ['p1', 'p2'] });
  r.toR2();
  r.tweak((cp) => { for (const e of cp.shamblers) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } });
  r.place('p1', 'hall');
  r.place('p2', 'hall');
  const rf = r.burnStage('p1');
  assert.deepEqual([rf.completed, rf.count, rf.stages], [true, 1, 1]);
});

test('r3 P1 stages: dimmed progress survives a checkpoint/restore mid-stage and a mid-relight, identical continuation', () => {
  const play = (restoreAt) => {
    const m = mk({ players: ['p1', 'p2'], seed: 9, matchNonce: 3 });
    m.r3Calm();
    m.place('p1', 'hall');
    m.place('p2', 'hall-fork');
    m.burnStage('p1'); // stage 1 banked
    const b = m.cmd('p1', 'beginBurn'); // stage 2 in progress
    m.hold('p1', b.channelId, 2000);
    if (restoreAt === 'mid-stage') m.h.restore(JSON.stringify(m.h.checkpoint()));
    m.hold('p1', b.channelId, 3000);
    const f = m.cmd('p1', 'finishBurn', { channelId: b.channelId });
    assert.deepEqual([f.ok, f.stage], [true, 2]);
    // a relight pending: the Darkness is one step from the half-burned anchor and steps in 500 ms
    m.tweak((cp) => { cp.darkness.nodeId = 'corner-a'; cp.darkness.nextMoveAt = cp.vt + 500; });
    if (restoreAt === 'mid-relight') m.h.restore(m.h.checkpoint());
    m.adv(500);
    const out = [stageOfAnchor(m, 'hall'), m.h.getLog().filter((e) => e.type === 'anchor-relit').length];
    m.adv(20000);
    return [out, JSON.stringify(m.h.checkpoint()), JSON.stringify(m.snap('p2')), JSON.stringify(m.h.getLog())];
  };
  const base = play(null);
  assert.deepEqual(base[0], [0, 1]); // stage 2 relit away
  assert.deepEqual(play('mid-stage'), base);
  assert.deepEqual(play('mid-relight'), base);
});

test('r3 P1 relight: the Darkness relights a PARTLY burned anchor it steps onto (progress back to 0), never an extinguished one, never from a shambler', () => {
  const setup = (staged) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.place('p2', 'hall-fork');
    if (staged) m.tweak((cp) => { cp.round.stages = { hall: 2, 'corner-a': 1 }; });
    m.tweak((cp) => { cp.darkness.nodeId = 'corner-b'; cp.darkness.nextMoveAt = cp.vt + 2000; });
    return m;
  };
  const m = setup(true);
  m.adv(2000); // corner-b -> corner-a (toward p1 at hall, ties by node id): corner-a is half burned (stage 1)
  assert.equal(m.pub().darkness.nodeId, 'corner-a');
  assert.deepEqual([stageOfAnchor(m, 'corner-a'), stageOfAnchor(m, 'hall')], [0, 2]);
  assert.deepEqual(m.h.getLog().filter((e) => e.type === 'anchor-relit').map((e) => e.nodeId), ['corner-a']);
  m.adv(2000); // corner-a -> hall: stage 2 goes dark again
  assert.deepEqual([m.pub().darkness.nodeId, stageOfAnchor(m, 'hall')], ['hall', 0]);
  assert.deepEqual(m.h.getLog().filter((e) => e.type === 'anchor-relit').map((e) => e.nodeId), ['corner-a', 'hall']);
  assert.equal(m.pub().burnedCount, 0);
  // an EXTINGUISHED anchor stays out
  const x = setup(false);
  x.tweak((cp) => { cp.round.burned = ['corner-a']; });
  x.adv(2000);
  assert.deepEqual([x.pub().darkness.nodeId, x.pub().anchors.find((a) => a.nodeId === 'corner-a').burned], ['corner-a', true]);
  assert.ok(!x.h.getLog().some((e) => e.type === 'anchor-relit'));
  // a SHAMBLER stepping onto a half-burned anchor does nothing to it
  const s = setup(true);
  s.tweak((cp) => { parkDarkness(cp); cp.darkness.nodeId = 'mouth'; s.mkShambler(cp, 9, 'corner-b', { nextMoveAt: cp.vt + 100, nextAttackAt: cp.vt + 1e9 }); });
  s.adv(100);
  assert.equal(s.pub().enemies.find((e) => e.id === 'shambler-009').nodeId, 'corner-a');
  assert.deepEqual([stageOfAnchor(s, 'corner-a'), s.h.getLog().some((e) => e.type === 'anchor-relit')], [1, false]);
});

test('r3 P1 lure: a Watcher standing nearer the Darkness pulls its hunt off the half-burned anchor; without the lure it relights', () => {
  const run = (watcherNode) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.place('p2', watcherNode);
    m.tweak((cp) => { cp.round.stages = { hall: 2 }; cp.darkness.nodeId = 'corner-b'; cp.darkness.nextMoveAt = cp.vt + 2000; });
    m.adv(8000);
    return [m.pub().darkness.nodeId, stageOfAnchor(m, 'hall')];
  };
  assert.deepEqual(run('hall-fork'), ['hall', 0]); // equally near, hall sorts first: the Darkness walks over the anchor
  assert.deepEqual(run('spine'), ['spine', 2]); // the Watcher is nearer: the Darkness goes for the lure and the anchor keeps its stages
});

test('r3 P1 one burn at a time: any second burn is ANCHOR_BUSY while a hold runs, at any party size; the room frees when the hold ends', () => {
  const m = mk({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  m.r3Calm();
  const at = { p1: 'hall', p2: 'hall-fork', p3: 'corner-a', p4: 'corner-b', p5: 'tribute-door' };
  for (const [id, n] of Object.entries(at)) m.place(id, n);
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(b.ok, true);
  for (const id of ['p2', 'p3', 'p4', 'p5']) assert.equal(code(m.cmd(id, 'beginBurn')), 'ANCHOR_BUSY', id);
  assert.equal(m.pub().anchors.filter((a) => a.burn).length, 1);
  assert.equal(m.cmd('p1', 'cancel', { channelId: b.channelId }).ok, true);
  assert.equal(m.cmd('p3', 'beginBurn').ok, true); // free again
  for (const id of ['p2', 'p4', 'p5']) assert.equal(code(m.cmd(id, 'beginBurn')), 'ANCHOR_BUSY', id);
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'BURN_COOLDOWN'); // p1 ended its own burn a moment ago (r3 P2-1)
});

test('r3 P1 solo knob: each extinguished anchor forgives ONE tag of the lone hero (never in a party); the third tag still ends it', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { cp.players[0].tags = 2; });
  m.burnStage('p1');
  m.burnStage('p1');
  assert.equal(tagsOf(m, 'p1'), 2); // dimming forgives nothing
  const f = m.burnStage('p1');
  assert.equal(f.completed, true);
  assert.equal(tagsOf(m, 'p1'), 1);
  assert.deepEqual(m.h.getLog().filter((e) => e.type === 'tag-forgiven').map((e) => [e.playerId, e.count]), [['p1', 1]]);
  m.tweak((cp) => { cp.players[0].tags = 3; });
  m.adv(1);
  assert.equal(m.pub().outcome, 'DARKNESS_THREE_TAGS'); // forgiveness never rescues a lost run
  const party = mk({ players: ['p1', 'p2'] });
  party.r3Calm();
  party.place('p1', 'hall');
  party.place('p2', 'hall');
  party.tweak((cp) => { cp.players[0].tags = 2; });
  party.burn('p1');
  assert.equal(tagsOf(party, 'p1'), 2);
  // r3 P2-6 (mutant R5): forgiveness needs a tag to forgive. A clean solo hero who extinguishes an anchor stays at 0, never -1.
  const clean = mk({ players: ['p1'] });
  clean.r3Calm();
  clean.place('p1', 'hall');
  assert.equal(clean.burn('p1').completed, true);
  assert.equal(tagsOf(clean, 'p1'), 0);
  assert.equal(clean.me('p1').tags, 0);
  assert.equal(clean.h.getLog().filter((e) => e.type === 'tag-forgiven').length, 0);
});

test('r3 P2-2 hint: a public watcherHint appears while a party burn runs ("stand with the burner"), never solo, and names no private state', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  assert.equal(m.pub().watcherHint, null);
  const b = m.cmd('p1', 'beginBurn');
  assert.equal(m.pub().watcherHint, D.WATCHER_HINT);
  assert.match(D.WATCHER_HINT, /stand with the burner/);
  assert.match(D.WATCHER_HINT, /draw the dark away/); // r3 P2-5: the lure job is in the hint
  assert.equal(JSON.stringify(m.snap('p2').haunt.watcherHint), JSON.stringify(m.snap('p1').haunt.watcherHint)); // the same for every viewer
  m.cmd('p1', 'cancel', { channelId: b.channelId });
  assert.equal(m.pub().watcherHint, null);
  const solo = mk({ players: ['p1'] });
  solo.r3Calm();
  solo.place('p1', 'hall');
  solo.cmd('p1', 'beginBurn');
  assert.equal(solo.pub().watcherHint, null);
});

// P2-1: a late expiry batch must not collapse the stagger onto one beat.
test('r3 P2-1 skip missed beats: after a roster-unsettled window every enemy stays on its OWN grid (no re-base onto one beat)', () => {
  const m = mk({ players: P3 });
  m.toR3();
  const t0 = m.h.getNow();
  const start = m.h.checkpoint().round.startedAt;
  assert.equal(start, t0);
  const grid = () => {
    const cp = m.h.checkpoint();
    return {
      attack: [cp.darkness.nextAttackAt, ...cp.shamblers.map((e) => e.nextAttackAt)].map((v) => (v - start) % 6000),
      move: [(cp.darkness.nextMoveAt - start) % 2000, ...cp.shamblers.map((e) => (e.nextMoveAt - start) % 4000)],
      refill: (cp.round.nextRefillAt - start) % 30000,
    };
  };
  const before = grid();
  assert.deepEqual(before.attack, [0, 1000, 2000, 3000]); // Darkness on the beat, the three shamblers 1/2/3 s off it
  // p1 and p2 lose tracking (camera cover) so the hunt cannot wipe them while the 60 s grace runs; the grid is what is under test
  m.h.setTrackingState('p1', 'lost', m.now());
  m.h.setTrackingState('p2', 'lost', m.now());
  m.h.setConnected('p3', false, m.now());
  m.adv(60000 + 8500); // p3 is past grace for 8.5 s before the host expires it: nothing steps in the window (8500 is on NO enemy grid)
  assert.equal(m.h.getPhase(), 'R3');
  m.h.expireSeat('p3', m.now());
  const settled = m.h.checkpoint();
  const vt = m.h.getNow(); // virtual time (the harness clock `m.now()` is real time, 1000 ms ahead)
  for (const e of [settled.darkness, ...settled.shamblers]) assert.ok(e.nextAttackAt > vt && e.nextMoveAt > vt, 'no overdue beat is left to replay');
  assert.ok(settled.round.nextRefillAt > vt);
  const after = grid();
  assert.deepEqual(after.attack, [0, 1000, 2000, 3000], 'the stagger is intact after the late expiry');
  assert.deepEqual(after.move, before.move);
  assert.equal(after.refill, 0);
  // and it keeps its own grid on the next beats too
  m.h.setTrackingState('p1', 'tracking', m.now());
  m.h.setTrackingState('p2', 'tracking', m.now());
  m.adv(1500);
  assert.deepEqual(grid().attack, [0, 1000, 2000, 3000]);
  // the missed beats were SKIPPED, not replayed: at most one tell per source is open right after the settle
  const bySource = new Map();
  for (const a of m.pub().attacks) bySource.set(a.sourceId, (bySource.get(a.sourceId) || 0) + 1);
  for (const n of bySource.values()) assert.equal(n, 1);
});

test('r3 P2-3 N02: a five-player party fills ALL five phase slots (first checks spawn + 7000..11000), none on the Darkness beat', () => {
  const m = mk({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  m.toR3();
  const cp = m.h.checkpoint();
  assert.deepEqual(cp.shamblers.map((e) => e.nextAttackAt - e.spawnedAt), [7000, 8000, 9000, 10000, 11000]);
  assert.deepEqual(cp.shamblers.map((e) => (e.nextAttackAt - cp.darkness.spawnedAt) % D.ATTACK_EVERY_MS), [1000, 2000, 3000, 4000, 5000]);
  assert.deepEqual([6, 7].map((s) => (D.SHAMBLER_PHASE_STEP_MS * (1 + ((s - 1) % D.SHAMBLER_PHASE_SLOTS)))), [1000, 2000]); // serial 6 wraps to slot 1
});

test('r3 P2-3 N01: a shambler merely ADJACENT to the burner does not pause the burn (only one ON the node does)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.place('p2', 'hall');
  m.tweak((cp) => { m.mkShambler(cp, 9, 'hall-fork', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); });
  const b = m.cmd('p1', 'beginBurn');
  m.hold('p1', b.channelId, 5000);
  assert.equal(m.pub().anchors.find((a) => a.nodeId === 'hall').burn.paused, false);
  assert.equal(m.cmd('p1', 'finishBurn', { channelId: b.channelId }).ok, true); // on time: nothing slid
  assert.equal(stageOfAnchor(m, 'hall'), 1);
});

test('r3 P2-3 N09: in R2 shamblers keep the nearest-hero walk even while someone burns (the burner walk is R3 only)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.toWave2();
  m.place('p1', 'hall-fork'); // the burner
  m.place('p2', 'hall'); // the nearest hero to the shambler (hall sorts before hall-fork)
  m.tweak((cp) => {
    cp.shamblers = [];
    parkDarkness(cp);
    m.mkShambler(cp, 9, 'corner-b', { nextMoveAt: cp.vt + 100, nextAttackAt: cp.vt + 1e9 });
  });
  assert.equal(m.cmd('p1', 'beginBurn').ok, true);
  m.adv(100);
  assert.equal(m.pub().enemies.find((e) => e.id === 'shambler-009').nodeId, 'corner-a'); // toward p2 at hall, not toward the burner via spine
});

test('r3 P2-3 N10: the camera-cover dodge covers SHAMBLER tells too (a hero lost 1 ms before the check is still targeted)', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  m.tweak((cp) => { m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1000 }); });
  m.adv(999);
  m.h.setTrackingState('p1', 'lost', m.now());
  m.adv(2);
  const a = m.pub().attacks;
  assert.deepEqual(a.map((x) => [x.kind, x.targetId]), [['shambler', 'p1']]);
  m.h.setTrackingState('p1', 'tracking', m.now());
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 90);
});

test('r3 P2-3 N03: the immunity boundary is exact through the public tell: lost 2499 ms ago is targeted, 2500 ms is not (strict <, both kinds of enemy)', () => {
  for (const kind of ['runner', 'shambler']) {
    for (const [lostFor, tells] of [[2499, 1], [2500, 0], [2501, 0]]) {
      const m = mk({ players: ['p1'] });
      m.r3Calm();
      m.place('p1', 'hall');
      m.tweak((cp) => {
        if (kind === 'runner') { cp.darkness.nodeId = 'hall-fork'; cp.darkness.nextAttackAt = cp.vt + lostFor; } else m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + lostFor });
      });
      m.h.setTrackingState('p1', 'lost', m.now());
      m.adv(lostFor);
      assert.equal(m.pub().attacks.length, tells, `${kind} lost for ${lostFor} ms`);
    }
  }
});

// ------------------------------------------------------------ pacing regression (P1): a seeded human-model bot, ordinary play
// Each hero (seeded per run): walks 2-4 s per edge (+-0.4 s), reacts in 200-600 ms, dodges 75-95% of tells, heartbeats every 500 ms,
// starts a burn when the Darkness is 3+ hops away or just after its beat, and as a Watcher stays within 1 hop of the burner and strikes
// what threatens it. Starts are randomised. Only public commands and snapshots are used.
function botRng(s) {
  return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function pacingRun(n, seed) {
  const R = botRng(seed * 7919 + n);
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5'].slice(0, n);
  const NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b'];
  const m = mk({ players: ids });
  m.toR3();
  for (const id of ids) m.place(id, R() < 0.5 ? 'hall' : NODES[Math.floor(R() * NODES.length)]);
  const g = m.h.getGraph();
  const nbr = (x) => g.get(x).connections.filter((y) => !g.get(y).forbidden);
  const D0 = {};
  for (const x of [...NODES, 'mouth']) {
    const d = new Map([[x, 0]]);
    const q = [x];
    while (q.length) { const c = q.shift(); for (const y of nbr(c)) if (!d.has(y)) { d.set(y, d.get(c) + 1); q.push(y); } }
    D0[x] = d;
  }
  const dist = (a, b) => D0[a].get(b);
  const stepTo = (a, b) => nbr(a).sort((x, y) => dist(x, b) - dist(y, b) || (x < y ? -1 : 1))[0];
  const P = {};
  for (const id of ids) P[id] = { walk: 2000 + R() * 2000, react: 200 + R() * 400, skill: 0.75 + R() * 0.2, seen: new Map(), dodgeRoll: new Map(), slop: R() * 800, nextAct: 0 };
  const arrived = m.h.getLog().filter((e) => e.type === 'darkness-arrived').pop().t;
  const t0 = m.now();
  for (let i = 0; i < 3000 && m.h.getPhase() === 'R3'; i += 1) {
    const S = m.snap(ids[0]);
    const H = S.haunt;
    const vt = S.at;
    const sinceBeat = (vt - arrived) % 6000;
    const pub = Object.fromEntries(S.players.map((p) => [p.id, p]));
    const burners = S.players.filter((p) => p.roles.burner).map((p) => p.id);
    const burnNodes = burners.map((b) => pub[b].nodeId);
    const open = H.anchors.filter((a) => !a.burned && !a.burn).map((a) => a.nodeId);
    const free = ids.filter((id) => !pub[id].downed && !burners.includes(id));
    for (const id of ids) {
      const me = m.snap(id).you;
      const pp = P[id];
      if (me.downed) continue;
      for (const a of H.attacks) if (!pp.seen.has(a.id)) { pp.seen.set(a.id, vt); pp.dodgeRoll.set(a.id, R() < pp.skill); }
      const mine = H.attacks.filter((a) => a.targetId === id && vt - pp.seen.get(a.id) >= pp.react);
      const soonest = mine.length ? Math.min(...mine.map((a) => a.hitInMs)) : Infinity;
      const willDodge = mine.some((a) => pp.dodgeRoll.get(a.id));
      if (me.hold) {
        const an = H.anchors.find((a) => a.nodeId === me.nodeId).burn;
        const threat = mine.filter((a) => a.kind === 'runner' || !free.some((w) => dist(pub[w].nodeId, me.nodeId) <= 1));
        if ((threat.length && soonest <= 700) || (mine.length && soonest <= 300)) {
          if (willDodge) { m.cmd(id, 'cancel', { channelId: me.hold.id }); if (soonest <= 500) m.cmd(id, 'sidestep'); }
          continue;
        }
        if (an.progressMs >= 5000 && !an.paused) { if (pp.ready === undefined) pp.ready = vt + pp.react; if (vt >= pp.ready) { m.cmd(id, 'finishBurn', { channelId: me.hold.id }); pp.ready = undefined; } }
        if (vt % 500 === 0) m.cmd(id, 'holdAck', { channelId: me.hold.id });
        continue;
      }
      if (mine.length && soonest <= 450) { if (willDodge) m.cmd(id, 'sidestep'); continue; }
      if (vt < pp.nextAct) continue;
      if (me.strikeTargets.length && me.strikeReadyInMs === 0) {
        const en = Object.fromEntries(H.enemies.map((e) => [e.id, e]));
        const score = (sid) => (H.attacks.some((a) => a.sourceId === sid && burners.includes(a.targetId)) ? 0 : burnNodes.includes(en[sid].nodeId) ? 1 : burnNodes.some((b) => dist(b, en[sid].nodeId) <= 1) ? 2 : 3);
        const t = me.strikeTargets.slice().sort((a, b) => score(a) - score(b))[0];
        if (m.cmd(id, 'strike', { targetId: t }).ok) { pp.nextAct = vt + pp.react; continue; }
      }
      const downed = ids.find((x) => pub[x].downed && dist(pub[x].nodeId, me.nodeId) <= 1 && !H.revives.some((r) => r.targetId === x));
      if (downed && !H.attacks.some((a) => a.targetId === id)) { if (m.cmd(id, 'revive', { targetId: downed }).ok) continue; }
      const watching = burnNodes.filter((b) => dist(b, me.nodeId) <= 1);
      if (watching.some((b) => free.filter((w) => w !== id && dist(pub[w].nodeId, b) <= 1).length === 0)) continue;
      const lead = free[0];
      const isBurnerRole = id === lead || (n >= 3 && id === free[1]);
      const watcherHere = n === 1 || free.some((w) => w !== id && dist(pub[w].nodeId, me.nodeId) <= 1);
      const dHops = H.darkness.nodeId ? dist(H.darkness.nodeId, me.nodeId) : 9;
      // r3 P2-1: a burn the burner cancels costs a 3000 ms re-begin cooldown, so a human starts a stage only when no tell is aimed at them and
      // the next check (public cadence) is far enough away for the 5 s stage to finish first; a late starter (slop) takes the hit instead.
      const tellOnMe = H.attacks.some((a) => a.targetId === id && a.kind === 'runner');
      const beatSafe = dHops >= 3 || (!tellOnMe && 6000 - sinceBeat >= 4400 + pp.slop * 0.5);
      const shamblerNear = H.enemies.some((e) => dist(e.nodeId, me.nodeId) <= 1);
      if (isBurnerRole && open.includes(me.nodeId) && watcherHere && beatSafe && !(n === 1 && shamblerNear)) {
        if (m.cmd(id, 'beginBurn').ok) { pp.nextAct = vt + pp.react; continue; }
      }
      let goal = null;
      if (isBurnerRole) {
        if (!open.includes(me.nodeId)) goal = open.slice().sort((a, b) => dist(me.nodeId, a) - dist(me.nodeId, b) || (a < b ? -1 : 1))[0] || null;
      } else {
        const tgt = burners.length ? pub[burners[0]].nodeId : pub[lead] ? pub[lead].nodeId : null;
        if (tgt && dist(me.nodeId, tgt) > (H.enemies.some((e) => dist(e.nodeId, tgt) <= 1) ? 0 : 1)) goal = tgt;
      }
      if (!goal || goal === me.nodeId) { pp.walkStart = undefined; continue; }
      if (pp.walkStart === undefined) { pp.walkStart = vt; pp.walkNeed = pp.walk + (R() - 0.5) * 800; }
      if (vt - pp.walkStart >= pp.walkNeed) { if (m.cmd(id, 'move', { toNodeId: stepTo(me.nodeId, goal) }).ok) pp.walkStart = undefined; }
    }
    m.adv(100);
  }
  const outcome = m.snap(ids[0]).haunt.outcome || m.h.getPhase();
  const dmg = m.h.getDirectorSnapshot().director.privateLog.filter((e) => e.type === 'damage' && e.phase === 'R3').reduce((a, e) => a + e.amount, 0);
  return { outcome, s: (m.now() - t0) / 1000, dmg };
}
const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };

test('r3 P1 pacing regression: 40 seeded human-model runs per party size land inside the brief band with real damage taken, and solo is the hard mode', () => {
  const band = { 1: [120, 240], 2: [90, 180], 3: [90, 180], 5: [90, 180] };
  const rows = {};
  for (const n of [1, 2, 3, 5]) {
    const runs = Array.from({ length: 40 }, (_, k) => pacingRun(n, k + 1));
    const wins = runs.filter((r) => r.outcome === 'DARKNESS_BURNED_OUT');
    rows[n] = { wins: wins.length, med: median(wins.map((r) => r.s)), dmg: median(wins.map((r) => r.dmg)) };
    assert.ok(rows[n].med >= band[n][0] && rows[n].med <= band[n][1], `party ${n}: R3 median ${rows[n].med} s outside ${band[n]}`);
    assert.ok(rows[n].dmg > 0, `party ${n}: median damage must be > 0`);
  }
  if (process.env.DARKNESS_PACING_LOG) console.log(JSON.stringify(rows)); // table for the review report
  assert.ok(rows[1].wins >= 20 && rows[1].wins <= 32, `solo ordinary win rate ${rows[1].wins}/40 should be roughly 50-80%`);
  assert.ok(rows[2].wins >= 32 && rows[3].wins >= 36 && rows[5].wins >= 36, JSON.stringify(rows)); // parties are not punished into a coin flip
  assert.ok(rows[5].med >= rows[2].med * 0.7, 'big parties must not finish far faster than a duo (single-burn rule)');
  assert.ok(rows[1].wins < rows[2].wins, 'solo stays the hardest mode');
});

const EQUIV_N = Number(process.env.DARKNESS_EQUIV_N) || 50;
const EQUIV_NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];

test(`chunked advance equals one big advance: ${EQUIV_N} seeded scripts with seat expiry and active holds (DARKNESS_EQUIV_N raises it)`, () => {
  const kinds = new Set();
  let burned = 0;
  let expired = 0;
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const rng = createMulberry32(seed, 99);
    const slicer = createMulberry32(seed, 7);
    const mkRun = () => mk({ players: ['p0', 'p1', 'p2'], seed, matchNonce: seed * 31 });
    const A = mkRun();
    const C = mkRun();
    for (const x of [A, C]) x.toR3();
    for (const x of [A, C]) {
      if (seed % 3 === 0) x.tweak((cp) => { cp.darkness.nextAttackAt = cp.vt + 1e9; for (const p of cp.players) p.hp = 400; });
      x.place('p1', 'hall');
      x.place('p2', 'hall-fork');
    }
    const advance = (dt) => {
      A.adv(dt);
      let left = dt;
      while (left > 0) { const piece = Math.min(left, 1 + slicer.int(700)); C.adv(piece); left -= piece; }
    };
    for (let step = 0; step < 36; step += 1) {
      advance(1 + rng.int(2500));
      if (step === 12) for (const x of [A, C]) x.h.setConnected('p2', false, x.now());
      if (step === 24 && seed % 2 === 0) { // seat expiry: both engines reach the same instant (one coarse, one in slices)
        const target = A.now() + 60000;
        const dt = target - A.now();
        advance(dt);
        const ra = A.h.expireSeat('p2', A.now());
        const rc = C.h.expireSeat('p2', C.now());
        assert.deepEqual(rc, ra, `seed ${seed} expiry`);
        if (ra.expired) expired += 1;
      }
      const pid = ['p0', 'p1', 'p2'][rng.int(3)];
      const hold = A.snap(pid).you && A.snap(pid).you.hold;
      const to = EQUIV_NODES[rng.int(EQUIV_NODES.length)];
      const pick = rng.int(8);
      const script = [
        ['move', { toNodeId: to }], ['strike', { targetId: `shambler-${pad3(1 + rng.int(4))}` }], ['sidestep'], ['beginBurn'],
        [hold ? 'holdAck' : 'beginBurn', hold ? { channelId: hold.id } : {}], [hold ? 'finishBurn' : 'revive', hold ? { channelId: hold.id } : { targetId: 'p1' }],
        ['cancel', hold ? { channelId: hold.id } : {}], ['beginBurn'],
      ][pick];
      const ra = A.cmd(pid, script[0], script[1] || {});
      const rc = C.cmd(pid, script[0], script[1] || {});
      assert.deepEqual(rc, ra, `seed ${seed} step ${step} ${script[0]}`);
      if (ra.ok) kinds.add(script[0]);
      if (ra.ok && script[0] === 'finishBurn') burned += 1;
      if (['COMPLETE', 'FAILED'].includes(A.h.getPhase())) break;
    }
    assert.equal(JSON.stringify(C.h.checkpoint()), JSON.stringify(A.h.checkpoint()), `seed ${seed}`);
    assert.equal(JSON.stringify(C.h.getLog()), JSON.stringify(A.h.getLog()), `seed ${seed} log`);
  }
  assert.ok(kinds.size >= 4, `scripts only exercised ${Array.from(kinds)}`); // the property is not vacuous
  assert.ok(kinds.has('beginBurn'), 'holds were started');
  assert.ok(expired >= 1, 'seat expiry happened');
  void burned;
});

// ============================================================ 20 Dec P2 polish (reviews/darkness-r3.md)
// P2-1: a burn its own burner ends starts a 3000 ms re-begin cooldown for that seat (the "no free dodges" lesson).
test('p2 polish P2-1: the griefer squat is closed: begin / ack / cancel loops no longer starve the honest burner', () => {
  const m = mk({ players: P3 });
  m.r3Calm();
  m.place('p1', 'hall'); m.place('p2', 'hall'); m.place('p3', 'hall-fork'); // griefer p3 next to two free teammates
  const held = { p1: null, p3: null };
  let griefBegins = 0; let griefCooldowns = 0; let honestBegins = 0; let stages = 0;
  for (let t = 0; t < 60000; t += 500) { // the griefer acts FIRST each tick (worst case for the honest player)
    m.adv(500);
    const g = held.p3;
    if (g) { if (m.cmd('p3', 'holdAck', { channelId: g.id }).ok && m.h.getNow() - g.at >= 4500) { m.cmd('p3', 'cancel', { channelId: g.id }); held.p3 = null; } else if (!m.me('p3').hold) held.p3 = null; }
    else {
      const r = m.cmd('p3', 'beginBurn');
      if (r.ok) { griefBegins += 1; held.p3 = { id: r.channelId, at: m.h.getNow() }; } else if (code(r) === 'BURN_COOLDOWN') griefCooldowns += 1;
    }
    const h = held.p1;
    if (h) {
      if (!m.me('p1').hold) held.p1 = null;
      else if (m.h.getNow() - h.at >= 5000) { if (m.cmd('p1', 'finishBurn', { channelId: h.id }).ok) stages += 1; held.p1 = null; } else m.cmd('p1', 'holdAck', { channelId: h.id });
    } else {
      const r = m.cmd('p1', 'beginBurn');
      if (r.ok) { honestBegins += 1; held.p1 = { id: r.channelId, at: m.h.getNow() }; }
    }
  }
  assert.ok(griefCooldowns > 0, 'the griefer ran into its own cooldown');
  assert.ok(griefBegins <= 7, `the griefer got ${griefBegins} begins in 60 s (was 12, with the honest player at 0)`);
  assert.ok(honestBegins >= 3 && stages >= 3, `honest begins ${honestBegins}, stages banked ${stages}`);
});

test('p2 polish P2-1: the cooldown is exactly 3000 ms, per seat, public to its owner only, and survives a restore', () => {
  const m = mk({ players: P3 });
  m.r3Calm();
  m.place('p1', 'hall'); m.place('p2', 'hall'); m.place('p3', 'corner-a');
  assert.equal(m.me('p1').burnReadyInMs, 0);
  const a = m.cmd('p1', 'beginBurn');
  m.adv(700);
  assert.equal(m.cmd('p1', 'cancel', { channelId: a.channelId }).ok, true);
  assert.equal(m.me('p1').burnReadyInMs, 3000);
  const err = m.cmd('p1', 'beginBurn');
  assert.equal(code(err), 'BURN_COOLDOWN');
  assert.match(err.error.message, /3000 ms/);
  assert.equal(m.me('p2').burnReadyInMs, 0); // per seat: p2 and p3 are not slowed
  m.place('p3', 'hall-fork');
  m.adv(1500);
  m.tweak(() => {}); // checkpoint + restore mid-cooldown
  assert.equal(m.me('p1').burnReadyInMs, 1500);
  m.adv(1499);
  assert.equal(code(m.cmd('p1', 'beginBurn')), 'BURN_COOLDOWN'); // 2999 ms: still cooling
  assert.equal(m.me('p1').burnReadyInMs, 1);
  m.adv(1);
  assert.equal(m.cmd('p1', 'beginBurn').ok, true); // 3000 ms
  // privacy: the meter is in the owner's own view only, never in the public player list or another seat's view
  assert.equal(JSON.stringify(m.snap('p2').players).includes('burnReady'), false);
  assert.equal(JSON.stringify(m.snap('p2').haunt).includes('burnReady'), false);
  assert.equal(m.snap('p3').you.burnReadyInMs, 0);
  // a new round clears it
  const b = mk({ players: ['p1', 'p2'] });
  b.toWave2();
  b.place('p1', 'hall'); b.place('p2', 'hall');
  b.tweak((cp) => { cp.players[0].burnCdUntil = cp.vt + 99000; });
  assert.ok(b.me('p1').burnReadyInMs > 0);
  b.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.burned = ['hall']; });
  b.cmd('p1', 'cancel');
  b.cmd('p1', 'skipBreather');
  assert.equal(b.h.getPhase(), 'R3');
  assert.equal(b.me('p1').burnReadyInMs, 0);
});

test('p2 polish P2-1: which endings cost the cooldown: cancel, a move away, a lapsed lease, tracking loss do; a hit, a lost Watcher, an all-stop, a finished stage do not', () => {
  const setup = () => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall'); m.place('p2', 'hall');
    const b = m.cmd('p1', 'beginBurn');
    assert.equal(b.ok, true);
    return { m, ch: b.channelId };
  };
  const costs = {
    cancel: ({ m, ch }) => m.cmd('p1', 'cancel', { channelId: ch }),
    move: ({ m }) => m.cmd('p1', 'move', { toNodeId: 'corner-a' }),
    lease: ({ m }) => m.adv(1500),
    tracking: ({ m }) => m.cmd('p1', 'trackingState', { state: 'lost' }),
  };
  for (const [name, act] of Object.entries(costs)) {
    const s = setup();
    act(s);
    assert.equal(s.m.me('p1').hold, null, name);
    assert.equal(s.m.me('p1').burnReadyInMs, 3000, `${name} costs the cooldown`);
  }
  const free = {
    watcherLost: ({ m }) => m.cmd('p2', 'move', { toNodeId: 'corner-b' }) && m.cmd('p2', 'move', { toNodeId: 'corner-a' }) && m.cmd('p2', 'move', { toNodeId: 'corner-b' }),
    allStop: ({ m }) => m.cmd('p1', 'allStop'),
    hit: ({ m }) => {
      m.tweak((cp) => { m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 100 }); });
      for (let t = 0; t < 1100; t += 500) { m.adv(500); m.cmd('p1', 'holdAck'); }
      m.adv(100);
    },
  };
  for (const [name, act] of Object.entries(free)) {
    const s = setup();
    act(s);
    assert.equal(s.m.me('p1').hold, null, `${name} ended the burn`);
    assert.equal(s.m.me('p1').burnReadyInMs, 0, `${name} costs nothing`);
  }
  const done = mk({ players: ['p1'] });
  done.r3Calm();
  done.place('p1', 'hall');
  done.burnStage('p1');
  assert.equal(done.me('p1').burnReadyInMs, 0); // a finished stage is not a cancel: the burner may start the next one at once
  assert.equal(done.cmd('p1', 'beginBurn').ok, true);
});

// P2-4: the Darkness's cadence is public by design.
test('p2 polish P2-4: nextStepInMs / nextCheckInMs are public, identical for every viewer, null until it arrives, and name the real beats', () => {
  const m = mk({ players: P3 });
  m.start();
  assert.equal(m.pub().darkness.nextStepInMs, null);
  assert.equal(m.pub().darkness.nextCheckInMs, null);
  m.toR3();
  const d = m.pub().darkness;
  assert.equal(d.nextStepInMs, D.RUNNER_STEP_MS);
  assert.equal(d.nextCheckInMs, D.ATTACK_EVERY_MS);
  for (const v of ['p2', 'p3', undefined]) assert.equal(JSON.stringify(m.snap(v).haunt.darkness), JSON.stringify(m.snap('p1').haunt.darkness));
  m.adv(500);
  assert.equal(m.pub().darkness.nextStepInMs, 1500);
  assert.equal(m.pub().darkness.nextCheckInMs, 5500);
  // the numbers are the truth: the hop lands exactly when nextStepInMs says, the tell opens exactly when nextCheckInMs says
  m.tweak((cp) => { cp.darkness.nodeId = 'hall-fork'; for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.nextRefillAt = cp.vt + 1e9; });
  m.place('p1', 'hall'); m.place('p2', 'hall'); m.place('p3', 'hall');
  const step = m.pub().darkness.nextStepInMs;
  const check = m.pub().darkness.nextCheckInMs;
  const t0 = m.h.getNow();
  m.adv(step - 1);
  assert.equal(m.h.getLog().filter((e) => e.type === 'enemy-moved' && e.enemyId === 'darkness' && e.t > t0).length, 0);
  assert.equal(m.pub().darkness.nextStepInMs, 1);
  m.adv(1);
  assert.equal(m.h.getLog().filter((e) => e.type === 'enemy-moved' && e.enemyId === 'darkness' && e.t > t0).length, 1);
  assert.equal(m.pub().darkness.nextStepInMs, D.RUNNER_STEP_MS);
  assert.equal(m.pub().darkness.windup, null);
  m.adv(check - step - 1);
  assert.equal(m.pub().darkness.windup, null);
  m.adv(1);
  assert.ok(m.pub().darkness.windup, 'the check opened a tell exactly on the public beat');
  assert.equal(m.pub().darkness.nextCheckInMs, D.ATTACK_EVERY_MS);
  // coarse and sliced advances agree on the published beat
  const c = mk({ players: P3 });
  const f = mk({ players: P3 });
  c.toR3(); f.toR3();
  c.adv(7777);
  for (let i = 0; i < 7777; i += 37) f.adv(Math.min(37, 7777 - i));
  assert.equal(JSON.stringify(c.pub().darkness), JSON.stringify(f.pub().darkness));
});

// P2-6 (mutant R7): the exact-beat boundary of nextBeat. A late tick that lands EXACTLY on a later beat must hop ONCE, not twice at one instant.
test('p2 polish P2-6 N-R7: a late settle that lands exactly on a Darkness beat hops once and stays on its 2000 ms grid', () => {
  const m = mk({ players: P3 });
  m.toR3();
  m.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.darkness.nextAttackAt = cp.vt + 1e9; });
  for (const id of P3) m.place(id, 'corner-a');
  const start = m.h.checkpoint().round.startedAt;
  m.h.setConnected('p3', false, m.now());
  const vt0 = m.h.getNow();
  const next = m.h.checkpoint().darkness.nextMoveAt;
  const target = next + 2000 * Math.ceil((vt0 + 60000 - next) / 2000) + 4000; // an exact multiple of 2000 from the grid, well after p3's grace
  m.adv(61000);
  for (const [to] of [['hall'], ['hall-fork'], ['tribute-door']]) for (const id of ['p1', 'p2']) m.cmd(id, 'move', { toNodeId: to });
  m.adv(target - m.h.getNow());
  assert.equal(m.h.getNow(), target);
  assert.equal((target - start) % 2000, 0);
  m.h.expireSeat('p3', m.now());
  const hopsAtSettle = m.h.getLog().filter((e) => e.type === 'enemy-moved' && e.enemyId === 'darkness' && e.t === target);
  assert.ok(hopsAtSettle.length <= 1, `the Darkness hopped ${hopsAtSettle.length}x at one instant`);
  const cp = m.h.checkpoint();
  assert.ok(cp.darkness.nextMoveAt > target, 'no beat is left overdue');
  assert.equal((cp.darkness.nextMoveAt - start) % 2000, 0);
  assert.equal(cp.darkness.nextMoveAt, target + 2000);
});

// P2-6: the 300-seed property must reach the r3 state: burn stages, relight, forgiveness.
const STAGE_EQUIV_N = Number(process.env.DARKNESS_EQUIV_N) || 50;
test(`p2 polish P2-6: chunked advance equals one big advance THROUGH burn stages, relight and forgiveness: ${STAGE_EQUIV_N} seeds (DARKNESS_EQUIV_N raises it)`, () => {
  const seen = { stage: 0, burned: 0, relit: 0, forgiven: 0 };
  for (let seed = 1; seed <= STAGE_EQUIV_N; seed += 1) {
    const rng = createMulberry32(seed, 1234);
    const slicer = createMulberry32(seed, 4321);
    const mkRun = () => mk({ players: ['p1'], seed, matchNonce: seed * 17 });
    const A = mkRun();
    const C = mkRun();
    for (const x of [A, C]) {
      x.toR3();
      x.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.players[0].tags = 2; cp.players[0].hp = 400; cp.darkness.nodeId = 'mouth'; cp.darkness.nextAttackAt = cp.vt + 1e9; cp.darkness.nextMoveAt = cp.vt + 1e9; });
      x.place('p1', 'hall');
    }
    const advance = (dt) => { A.adv(dt); let left = dt; while (left > 0) { const piece = Math.min(left, 1 + slicer.int(333)); C.adv(piece); left -= piece; } };
    const both = (type, f = {}) => { const ra = A.cmd('p1', type, f); const rc = C.cmd('p1', type, f); assert.deepEqual(rc, ra, `seed ${seed} ${type}`); return ra; };
    const both2 = (fn) => { fn(A); fn(C); };
    // one stage with a seeded heartbeat cadence (lease is 1500 ms)
    const stage = () => {
      const b = both('beginBurn');
      if (!b.ok) { advance(500 + rng.int(3000)); return null; }
      const beat = 300 + rng.int(1100);
      let held = 0;
      while (held < 5000) { const d = Math.min(beat, 5000 - held); advance(d); held += d; if (held < 5000) both('holdAck', { channelId: b.channelId }); }
      advance(rng.int(200));
      return both('finishBurn', { channelId: b.channelId });
    };
    // phase 1: three stages at the hall with 2 tags in hand: the third stage extinguishes and forgives one tag
    for (let i = 0; i < 3; i += 1) { const f = stage(); if (f && f.ok) { seen.stage += 1; if (f.completed) seen.burned += 1; } }
    // phase 2: dim hall-fork once, walk to the (burned) hall; the Darkness is parked behind at spine and hunts through the dimmed anchor
    both2((x) => { x.place('p1', 'hall-fork'); x.tweak((cp) => { cp.darkness.nodeId = 'spine'; }); });
    const f2 = stage();
    if (f2 && f2.ok) seen.stage += 1;
    both2((x) => { x.place('p1', 'hall'); x.tweak((cp) => { cp.darkness.nextMoveAt = cp.vt + 1000 + 500 * (seed % 5); }); });
    advance(6000 + rng.int(4000));
    both('trackingState', { state: seed % 2 ? 'lost' : 'tracking' });
    advance(2500 + rng.int(3000));
    assert.equal(JSON.stringify(C.h.checkpoint()), JSON.stringify(A.h.checkpoint()), `seed ${seed}`);
    assert.equal(JSON.stringify(C.h.getLog()), JSON.stringify(A.h.getLog()), `seed ${seed} log`);
    const types = A.h.getLog().map((e) => e.type);
    seen.relit += types.filter((t) => t === 'anchor-relit').length > 0 ? 1 : 0;
    seen.forgiven += types.filter((t) => t === 'tag-forgiven').length > 0 ? 1 : 0;
  }
  // the property is not vacuous: stages complete, anchors go out, tags are forgiven and the Darkness relights, in many seeds
  assert.ok(seen.stage >= STAGE_EQUIV_N, JSON.stringify(seen));
  assert.ok(seen.burned >= STAGE_EQUIV_N * 0.5, JSON.stringify(seen));
  assert.ok(seen.forgiven >= STAGE_EQUIV_N * 0.5, JSON.stringify(seen));
  assert.ok(seen.relit >= 1, JSON.stringify(seen));
});

// P2-3: public movement must not flip the instant another hero's camera is covered (the reviewer's repro).
test('p2 polish P2-3: a tracking blip never changes where the Darkness or a shambler walks; past the immunity delay it drops the hero (spec §11)', () => {
  const hop = (lost, waitMs) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.toR3();
    m.tweak((cp) => { cp.shamblers = []; cp.round.nextRefillAt = cp.vt + 1e9; cp.darkness.nodeId = 'spine'; cp.darkness.nextMoveAt = cp.vt + waitMs; cp.darkness.nextAttackAt = cp.vt + 1e9; m.mkShambler(cp, 1, 'spine', { nextMoveAt: cp.vt + waitMs, nextAttackAt: cp.vt + 1e9 }); });
    m.place('p1', 'hall-fork'); m.place('p2', 'corner-a'); // p1 is nearer the enemies
    if (lost) assert.equal(m.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
    m.adv(waitMs);
    return [m.pub().darkness.nodeId, m.h.checkpoint().shamblers[0].nodeId];
  };
  assert.deepEqual(hop(false, 500), ['hall-fork', 'hall-fork']);
  assert.deepEqual(hop(true, 500), ['hall-fork', 'hall-fork']);
  assert.deepEqual(hop(true, 2499), ['hall-fork', 'hall-fork']);
  for (const to of hop(true, 2500)) assert.notEqual(to, 'hall-fork'); // a covered camera is no permanent harmless lure either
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
