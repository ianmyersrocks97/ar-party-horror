'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const B = require('./brute-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pad3 = (v) => String(v).padStart(3, '0');
const HOST_PLAYERS = ['p1', 'p2'];

// ------------------------------------------------------------ harness
function mk(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = B.createBruteHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts));
  const ids = opts.players || HOST_PLAYERS;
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
    hpOf: (pid) => m.snap(pid).you.hp,
  };
  m.begin = () => m.cmd(m.host, 'begin');
  m.start = () => { m.begin(); return m.cmd(m.host, 'start'); };
  // hold a channel for `ms`, heartbeating every 500 ms
  m.hold = (pid, channelId, ms) => {
    for (let t = 0; t < ms; t += 500) { m.adv(500); const r = m.cmd(pid, 'holdAck', { channelId }); assert.equal(r.ok, true, JSON.stringify(r)); }
  };
  // kill every shambler (legally dead state), then let the engine see it
  m.killAll = () => { m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; }); m.cmd(m.host, 'cancel'); };
  m.toR2 = () => { m.start(); m.killAll(); assert.equal(h.getPhase(), 'BREATHER_1'); m.cmd(m.host, 'skipBreather'); assert.equal(h.getPhase(), 'R2'); };
  m.toWave2 = () => { m.toR2(); m.killAll(); };
  m.toR3 = () => {
    m.toWave2();
    m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.repairDone = true; });
    m.cmd(m.host, 'cancel');
    assert.equal(h.getPhase(), 'BREATHER_2');
    m.cmd(m.host, 'skipBreather');
    assert.equal(h.getPhase(), 'R3');
  };
  // R3 with the shamblers removed, refill + swing cycle parked far away: scripted scenarios stay deterministic
  m.calm = () => m.tweak((cp) => {
    cp.shamblers = [];
    cp.round.nextRefillAt = cp.vt + 1e9;
    cp.brute.cycleAt = cp.vt + 1e9;
  });
  m.r3Calm = () => { m.toR3(); m.calm(); };
  // three strikes (cooldown 1000) from `pid` at `nodeId`: the third crosses 50-in-5s and drops the brute
  m.knockDown = (pid, nodeId = 'spine') => {
    m.place(pid, nodeId);
    const r1 = m.cmd(pid, 'strike', { targetId: 'brute' }); assert.equal(r1.ok, true, JSON.stringify(r1));
    m.adv(1000);
    const r2 = m.cmd(pid, 'strike', { targetId: 'brute' }); assert.equal(r2.ok, true, JSON.stringify(r2));
    m.adv(1000);
    const r3 = m.cmd(pid, 'strike', { targetId: 'brute' }); assert.equal(r3.ok, true, JSON.stringify(r3));
    assert.equal(r3.fallen, true);
  };
  m.mkShambler = (cp, serial, nodeId, extra = {}) => {
    const e = Object.assign({
      id: `shambler-${pad3(serial)}`, serial, wave: 1, nodeId, hp: 20, status: 'ALIVE', stunnedUntil: 0, spawnedAt: cp.vt,
      nextMoveAt: cp.vt + 4000, nextAttackAt: cp.vt + 6000, role: null, markId: null,
    }, extra);
    cp.shamblers.push(e);
    cp.shamblerN = Math.max(cp.shamblerN, serial);
    return e;
  };
  m.pub = (pid) => { const s = m.snap(pid); return s.haunt; };
  return m;
}

const code = (r) => (r && r.error && r.error.code) || null;
const failedFalls = (m) => m.snap().haunt.brute.failedFalls;
const logTypes = (m) => m.h.getLog().map((e) => e.type);

// ============================================================ 0. exports and owner locks
test('exports: engine API matches the demon surface and the owner locks are the constants', () => {
  assert.equal(B.SCENARIO_ID, 'H1-02.lay-them-to-rest');
  assert.equal(B.createHaunt, B.createBruteHaunt);
  assert.equal(B.BOSS_HP_PARTY, 200);
  assert.equal(B.BOSS_HP_SOLO, 100);
  assert.equal(B.BRUTE_HIT_DAMAGE, 20);
  assert.equal(B.SUPPRESS_DAMAGE, 50);
  assert.equal(B.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(B.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(B.WIPE_DURATION_MS, 3000);
  assert.equal(B.REBOARD_DURATION_MS, 10000);
  assert.equal(B.BARRICADE_MAX_HP, 50);
  assert.equal(B.BARRICADE_NODE, 'tribute-door');
  assert.equal(B.WIPE_NODE, 'mouth');
  assert.equal(B.MIN_PLAYERS, 1);
  assert.equal(B.MAX_FAILED_FALLS, 3);
  const h = B.createBruteHaunt({ roomId: 'minotaur-room-a' });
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

// ============================================================ 1. setup / solo rules (spec §Setup, solo)
test('begin: host-only, lobby-only, every seat connected; solo says "solo: hard" with boss HP 100', () => {
  const m = mk({ players: ['p1'] });
  assert.equal(m.snap().haunt.soloNotice, 'solo: hard'); // declared in the lobby, before begin
  const lobby = m.snap().haunt;
  assert.equal(lobby.soloHard, true);
  const r = m.begin();
  assert.equal(r.ok, true);
  assert.equal(r.soloHard, true);
  assert.equal(r.soloNotice, 'solo: hard');
  assert.equal(r.bossHpMax, 100);
  assert.equal(code(m.cmd('p1', 'begin')), 'WRONG_PHASE');
  assert.equal(m.snap().haunt.brute.maxHp, 100);
});

test('begin: multiplayer boss HP 200, no solo notice, NOT_HOST for a non-host, SEATS_NOT_CONNECTED when a seat is offline', () => {
  const m = mk();
  assert.equal(code(m.cmd('p2', 'begin')), 'NOT_HOST');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  const r = m.begin();
  assert.equal(r.ok, true);
  assert.equal(r.bossHpMax, 200);
  assert.equal(r.soloNotice, null);
  assert.equal(m.snap().haunt.soloNotice, null);
});

test('no late joins and the party is capped at eight', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.h.addPlayer({ id: 'late' })), 'HAUNT_STARTED');
  const full = B.createBruteHaunt({ roomId: 'minotaur-room-a' });
  for (let i = 1; i <= 8; i += 1) assert.equal(full.addPlayer({ id: `q${i}` }).ok, true);
  assert.equal(code(full.addPlayer({ id: 'q9' })), 'FULL');
});

test('begin places N uniquely identified spent throwables at hall (N = party size) and nothing else', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.begin();
  const floor = m.pub().floorItems;
  assert.deepEqual(floor, [{ nodeId: 'hall', typeId: 'SPENT_THROWABLE', count: 3 }]);
  assert.deepEqual(m.me('p1').nearbyItems, ['throwable-1', 'throwable-2', 'throwable-3']);
});

test('start: host only, PREP only, every reserved seat connected; PREP has no find quota', () => {
  const m = mk();
  m.begin();
  assert.equal(code(m.cmd('p2', 'start')), 'NOT_HOST');
  m.h.setConnected('p2', false, m.now());
  assert.equal(code(m.cmd('p1', 'start')), 'SEATS_NOT_CONNECTED');
  m.h.setConnected('p2', true, m.now());
  assert.equal(m.cmd('p1', 'start').ok, true); // started without picking anything up
  assert.equal(m.h.getPhase(), 'R1');
  assert.equal(code(m.cmd('p1', 'start')), 'WRONG_PHASE');
});

test('retired and invented verbs are not commands: hitBrute / hitDemon / throwItem are UNKNOWN_COMMAND; strike never takes an amount', () => {
  const m = mk();
  m.r3Calm();
  for (const t of ['hitBrute', 'hitDemon', 'throwItem']) assert.equal(code(m.cmd('p1', t, { amount: 200, targetId: 'brute' })), 'UNKNOWN_COMMAND');
  m.place('p1', 'spine');
  for (const k of ['amount', 'damage', 'hp']) {
    assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute', [k]: 999 })), 'INVALID_COMMAND', k);
  }
  assert.equal(m.snap().haunt.brute.hp, 100 + 100); // untouched (party boss, nothing landed)
});

// ============================================================ 2. R1 "They hear you"
test('R1: three shamblers spawn corner-a, corner-b, spine with stable public serial ids', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  assert.deepEqual(m.pub().enemies.map((e) => [e.id, e.nodeId]), [['shambler-001', 'corner-a'], ['shambler-002', 'corner-b'], ['shambler-003', 'spine']]);
  assert.equal(m.pub().brute.present, false);
});

test('R1: every 4000 ms a shambler takes one shortest legal hop toward the nearest able hero', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.adv(3999);
  assert.deepEqual(m.pub().enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  m.adv(1);
  assert.deepEqual(m.pub().enemies.map((e) => e.nodeId), ['hall', 'corner-a', 'hall-fork']);
});

test('R1: first attack check at spawn+6000, a 1000 ms public tell, then exactly one 10-damage hit on the locked target', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.adv(5999);
  assert.equal(m.pub().attacks.length, 0);
  m.adv(1);
  const tells = m.pub().attacks;
  assert.ok(tells.length >= 1);
  const t = tells.find((a) => a.sourceId === 'shambler-001');
  assert.equal(t.kind, 'shambler');
  assert.equal(t.targetId, 'p1');
  assert.equal(t.hitInMs, 1000);
  assert.equal(m.hpOf('p1'), 100);
  m.adv(999);
  assert.equal(m.hpOf('p1'), 100);
  m.adv(1);
  assert.ok(m.hpOf('p1') <= 90);
  assert.equal(m.pub().attacks.find((a) => a.id === t.id), undefined);
});

test('sidestep: only the last 500 ms of a tell evades; earlier is SIDESTEP_TOO_EARLY; none is NO_CHARGE', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  assert.equal(code(m.cmd('p1', 'sidestep')), 'NO_CHARGE');
  m.adv(6000);
  const before = m.pub().attacks.length;
  assert.ok(before >= 1);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'SIDESTEP_TOO_EARLY'); // 1000 ms left
  m.adv(499);
  assert.equal(code(m.cmd('p1', 'sidestep')), 'SIDESTEP_TOO_EARLY'); // 501 ms left
  m.adv(1);
  const r = m.cmd('p1', 'sidestep'); // 500 ms left
  assert.equal(r.ok, true);
  assert.equal(r.dodged, before); // ONE sidestep evades every attack landing within 500 ms
  m.adv(2000);
  assert.equal(m.hpOf('p1'), 100);
});

test('phantom hits: a shambler that dies or is stunned during its tell never lands it', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; m.mkShambler(cp, 1, 'hall'); cp.shamblers[0].nextAttackAt = cp.vt; });
  m.adv(1); // attack check fires
  assert.equal(m.pub().attacks.length, 1);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'shambler-001' }).dead, true);
  assert.equal(m.pub().attacks.length, 0);
  m.adv(2000);
  assert.equal(m.hpOf('p1'), 100);
  assert.ok(logTypes(m).includes('attack-cancelled'));
});

test('R1 clear: all three dead -> BREATHER_1, full heal in place, 45 s breather with no attacks', () => {
  const m = mk();
  m.start();
  m.tweak((cp) => { cp.players[0].hp = 10; cp.players[0].nodeId = 'spine'; cp.players[1].downed = true; cp.players[1].hp = 0; });
  m.killAll();
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  assert.equal(m.hpOf('p1'), 100);
  assert.deepEqual(m.snap('p1').players.map((p) => [p.nodeId, p.downed]), [['spine', false], ['hall', false]]);
  assert.equal(m.pub().enemies.length, 0);
  assert.equal(m.pub().breather.remainingMs, 45000);
  m.adv(44999);
  assert.equal(m.h.getPhase(), 'BREATHER_1');
  m.adv(1);
  assert.equal(m.h.getPhase(), 'R2');
  assert.equal(m.me('p1').nodeId, 'spine');
});

test('AR positions survive PREP, round clear and a skipped breather', () => {
  const m = mk();
  assert.equal(m.begin().ok, true);
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'corner-a' }).ok, true);
  assert.equal(m.cmd('p1', 'start').ok, true);
  assert.equal(m.me('p1').nodeId, 'corner-a');
  m.killAll();
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'corner-b' }).ok, true);
  assert.equal(m.cmd('p1', 'skipBreather').phase, 'R2');
  assert.equal(m.me('p1').nodeId, 'corner-b');
});

test('skipBreather is host-only and only inside a breather', () => {
  const m = mk();
  m.start();
  assert.equal(code(m.cmd('p1', 'skipBreather')), 'WRONG_PHASE');
  m.killAll();
  assert.equal(code(m.cmd('p2', 'skipBreather')), 'NOT_HOST');
  assert.equal(m.cmd('p1', 'skipBreather').ok, true);
  assert.equal(m.h.getPhase(), 'R2');
});

test('ROUND_TIME_UP: 300000 ms per active round, announced in the snapshot, frozen by pause/stop', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  assert.equal(m.pub().roundDeadlineInMs, 300000);
  m.tweak((cp) => { for (const e of cp.shamblers) e.nextAttackAt = cp.vt + 1e9; });
  m.cmd('p1', 'allStop');
  m.adv(400000); // stopped: no virtual time passes
  assert.equal(m.h.getPhase(), 'STOPPED');
  assert.equal(m.pub().roundDeadlineInMs, 300000);
  m.cmd('p1', 'resume');
  m.adv(299999);
  assert.equal(m.h.getPhase(), 'R1');
  m.adv(1);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'ROUND_TIME_UP');
});

// ============================================================ 3. R2 "The door"
test('R2: barricade starts at 50, two shamblers, no brute yet; the wave-one clear spawns wave two and the invulnerable brute', () => {
  const m = mk();
  m.toR2();
  assert.equal(m.pub().barricade.hp, 50);
  assert.equal(m.pub().enemies.length, 2);
  assert.equal(m.pub().brute.present, false);
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'WRONG_PHASE'); // nothing to board against before wave two
  m.killAll();
  const b = m.pub().brute;
  assert.equal(b.present, true);
  assert.equal(b.state, 'blocking');
  assert.equal(b.nodeId, 'tribute-door');
  assert.equal(b.invulnerable, true);
  assert.equal(m.pub().enemies.length, 2);
  assert.equal(m.pub().enemies.every((e) => e.id >= 'shambler-003'), true); // wave-two serials continue
});

test('R2: the brute is invulnerable: strikes are rejected, no HP, no threshold, no cooldown consumed', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { cp.shamblers = []; cp.brute.cycleAt = cp.vt + 1e9; });
  m.place('p1', 'spine');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute' })), 'BRUTE_INVULNERABLE');
  m.adv(10);
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute' })), 'BRUTE_INVULNERABLE'); // no cooldown was consumed
  assert.equal(m.pub().brute.hp, 200);
  assert.equal(m.pub().brute.fall, null);
});

test('R2: the brute swings every 6000 ms: BRUTE_WINDUP is public 1500 ms ahead, then 20 off the barricade', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  const base = m.now();
  m.adv(4499);
  assert.equal(m.pub().brute.windup, null);
  m.adv(1); // 6000 - 1500
  const w = m.pub().brute.windup;
  assert.equal(w.kind, 'brute-board');
  assert.equal(w.hitInMs, 1500);
  m.adv(1499);
  assert.equal(m.pub().barricade.hp, 50);
  m.adv(1);
  assert.equal(m.pub().barricade.hp, 30);
  assert.equal(m.pub().brute.windup, null);
  m.adv(4500);
  assert.equal(m.pub().brute.windup.hitInMs, 1500);
  m.adv(1500);
  assert.equal(m.pub().barricade.hp, 10);
  assert.equal(m.now() - base, 12000);
});

test('R2: a third swing breaks the boards and the brute comes inside at hall-fork; broken boards can always be repaired', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  m.adv(18000);
  assert.equal(m.pub().barricade.hp, 0);
  assert.equal(m.pub().barricade.broken, true);
  assert.equal(m.pub().brute.state, 'inside');
  assert.equal(m.pub().brute.nodeId, 'hall-fork');
  m.place('p1', 'spine');
  const r = m.cmd('p1', 'beginBoard');
  assert.equal(r.ok, true);
});

test('beginBoard: spine only, HP < 50, one boarder, one channel; every error code', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.hp = 30; cp.brute.cycleAt = cp.vt + 1e9; });
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'WRONG_NODE'); // hall
  m.place('p1', 'tribute-door');
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'WRONG_NODE'); // no front-of-door pose; the door itself is not the safe side
  m.place('p1', 'spine');
  m.place('p2', 'spine');
  m.tweak((cp) => { cp.barricade.hp = 50; });
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'BARRICADE_INTACT');
  m.tweak((cp) => { cp.barricade.hp = 0; });
  const a = m.cmd('p1', 'beginBoard');
  assert.equal(a.ok, true);
  assert.equal(a.kind, 'board');
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'ALREADY_CHANNELLING');
  assert.equal(code(m.cmd('p2', 'beginBoard')), 'BOARD_IN_PROGRESS');
  assert.equal(m.pub().barricade.repair.boarderId, 'p1');
});

test('board hold: 10000 ms of heartbeats then finishBoard restores 50 and sets the repair flag; early finish mutates nothing', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.hp = 10; cp.brute.cycleAt = cp.vt + 1e9; });
  m.place('p1', 'spine');
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.hold('p1', channelId, 9500);
  const early = m.cmd('p1', 'finishBoard', { channelId });
  assert.equal(code(early), 'HOLD_TOO_SHORT');
  assert.equal(m.pub().barricade.hp, 10);
  assert.equal(m.pub().barricade.repair.progressMs, 9500);
  m.hold('p1', channelId, 500);
  const done = m.cmd('p1', 'finishBoard', { channelId });
  assert.equal(done.ok, true);
  assert.equal(m.pub().barricade.hp, 50);
  assert.equal(m.pub().barricade.repairedThisRound, true);
  assert.equal(m.pub().barricade.repair, null);
});

test('board hold survives board damage but a positive HP hit on the boarder interrupts it', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.hp = 30; });
  m.place('p1', 'spine');
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.tweak((cp) => { cp.brute.cycleAt = cp.vt + 1500; cp.brute.windupStarted = false; });
  m.adv(750);
  m.cmd('p1', 'holdAck', { channelId });
  m.adv(750); // swing lands on the boards (30 -> 10)
  assert.equal(m.pub().barricade.hp, 10);
  assert.equal(m.me('p1').hold.id, channelId); // board damage alone never interrupts the boarder
  m.tweak((cp) => { m.mkShambler(cp, 9, 'spine'); cp.shamblers.at(-1).nextAttackAt = cp.vt; cp.brute.cycleAt = cp.vt + 1e9; });
  m.cmd('p1', 'holdAck', { channelId });
  m.adv(1000); // shambler tell lands: 10 damage
  assert.equal(m.me('p1').hold, null);
  assert.ok(m.hpOf('p1') < 100);
});

test('R2 clear needs all four shamblers dead AND one manual repair; killing the fourth before the first swing keeps swings going', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  m.cmd('p1', 'cancel'); // engine sees all four dead...
  assert.equal(m.h.getPhase(), 'R2'); // ...but no repair yet
  assert.equal(m.pub().barricade.repairedThisRound, false);
  m.adv(1500 + 4500); // first swing lands: swings continue
  assert.equal(m.pub().barricade.hp, 30);
  assert.equal(m.h.getPhase(), 'R2');
  m.place('p1', 'spine');
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.hold('p1', channelId, 10000);
  assert.equal(m.cmd('p1', 'finishBoard', { channelId }).ok, true);
  assert.equal(m.h.getPhase(), 'BREATHER_2');
});

test('R2: there is no automatic restoration before the clear', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  m.adv(18000);
  assert.equal(m.pub().barricade.hp, 0);
  m.place('p1', 'mouth');
  m.place('p2', 'mouth'); // out of the brute's reach
  m.adv(60000);
  assert.equal(m.pub().barricade.hp, 0);
  assert.equal(m.h.getPhase(), 'R2');
});

test('broken boards: the brute inside at hall-fork swings at the nearest able hero within one hop, dodgeable, never redirected', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.hp = 0; cp.brute.state = 'inside'; cp.brute.nodeId = 'hall-fork'; cp.brute.cycleAt = cp.vt + 6000; });
  m.place('p1', 'hall');
  m.place('p2', 'spine');
  m.adv(4500);
  const w = m.pub().brute.windup;
  assert.equal(w.kind, 'brute-hero');
  assert.equal(w.targetId, 'p1'); // same distance (1 hop): ordinal pid
  m.place('p2', 'hall-fork'); // a closer hero appears AFTER the announcement: no redirect
  m.adv(1000);
  const r = m.cmd('p1', 'sidestep');
  assert.equal(r.ok, true);
  m.adv(600);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(m.hpOf('p2'), 100);
});

test('a repair started during a committed hero swing protects the boarder at impact', () => {
  const m = mk({ players: ['p1'] });
  m.toWave2();
  m.tweak((cp) => {
    cp.barricade.hp = 0;
    cp.brute.state = 'inside';
    cp.brute.nodeId = 'hall-fork';
    cp.brute.cycleAt = cp.vt + 6000;
  });
  m.place('p1', 'spine');
  m.adv(4500);
  assert.equal(m.pub().brute.windup.targetId, 'p1');
  m.adv(500);
  const board = m.cmd('p1', 'beginBoard');
  assert.equal(board.ok, true);
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 100);
  assert.equal(m.me('p1').hold.id, board.channelId);
  assert.equal(m.h.getLog().find((e) => e.type === 'attack-resolved' && e.kind === 'brute-hero').outcome, 'missed');
});

test('broken boards with nobody within one hop: the swing is skipped (no phantom hit)', () => {
  const m = mk({ players: ['p1'] });
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.barricade.hp = 0; cp.brute.state = 'inside'; cp.brute.nodeId = 'hall-fork'; cp.brute.cycleAt = cp.vt + 6000; });
  m.place('p1', 'mouth'); // two hops from hall-fork
  m.adv(5900);
  assert.equal(m.pub().brute.windup, null);
  m.adv(30000);
  assert.equal(m.hpOf('p1'), 100);
});

test('repair while blocking resets the entire swing cycle, even if the door never broke', () => {
  const m = mk();
  m.toR3();
  m.tweak((cp) => { cp.shamblers = []; });
  m.adv(6000);
  assert.equal(m.pub().barricade.hp, 30);
  m.place('p1', 'spine');
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.hold('p1', channelId, 10000);
  assert.equal(m.pub().barricade.hp, 10);
  assert.equal(m.cmd('p1', 'finishBoard', { channelId }).hp, 50);
  m.adv(4499);
  assert.equal(m.pub().brute.windup, null);
  assert.equal(m.pub().barricade.hp, 50);
  m.adv(1);
  assert.equal(m.pub().brute.windup.hitInMs, 1500);
  m.adv(1500);
  assert.equal(m.pub().barricade.hp, 30);
});

test('repair returns an upright brute to the door, cancels its pending hero swing and restarts the cycle', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => {
    for (const e of cp.shamblers) e.status = 'DEAD';
    const far = m.mkShambler(cp, 20, 'mouth', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); // keeps R2 open
    assert.ok(far);
    cp.barricade.hp = 0; cp.brute.state = 'inside'; cp.brute.nodeId = 'hall-fork'; cp.brute.cycleAt = cp.vt + 1500;
  });
  m.place('p1', 'spine');
  m.place('p2', 'hall');
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.adv(0);
  m.tweak((cp) => { cp.brute.windupStarted = false; });
  m.adv(1);
  m.hold('p1', channelId, 500);
  const before = m.pub().brute.windup;
  assert.equal(before.kind, 'brute-hero');
  assert.equal(before.targetId, 'p2'); // p1 is occupied with the repair
  m.tweak((cp) => { cp.holds[0].completeAt = cp.vt; });
  const done = m.cmd('p1', 'finishBoard', { channelId });
  assert.equal(done.ok, true);
  const b = m.pub().brute;
  assert.equal(b.state, 'blocking');
  assert.equal(b.nodeId, 'tribute-door');
  assert.equal(b.windup, null);
  m.adv(4499);
  assert.equal(m.pub().brute.windup, null); // cycle restarted: 6000 - 1500
  m.adv(1);
  assert.equal(m.pub().brute.windup.kind, 'brute-board');
});

test('the tribute door is closed to entry while the brute is present, even after the break; exit stays open', () => {
  const m = mk();
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.brute.cycleAt = cp.vt + 1e9; });
  m.place('p1', 'spine');
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'tribute-door' })), 'DOOR_BLOCKED');
  m.place('p1', 'tribute-door'); // someone already inside when the brute arrived
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'spine' }).ok, true);
  m.tweak((cp) => { cp.brute.cycleAt = cp.vt + 6000; });
  m.adv(18000);
  assert.equal(m.pub().brute.nodeId, 'hall-fork');
  assert.equal(code(m.cmd('p1', 'move', { toNodeId: 'tribute-door' })), 'DOOR_BLOCKED');
  m.place('p1', 'tribute-door');
  assert.equal(m.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
});

// ============================================================ 4. R3 "Lay them to rest": start, refill, threshold, fall
const craftTell = (cp, o) => {
  const a = Object.assign({ id: `atk-${900 + cp.atkN++}`, startedAt: cp.vt, hitAt: cp.vt + (o.inMs ?? 1000), gen: cp.stopGeneration, tellMs: 1000, damage: 10 }, o);
  delete a.inMs;
  cp.attacks.push(a);
  return a;
};

test('R3 starts fresh: barricade 50, repair flag cleared, brute at tribute-door, N shamblers, zero failed falls', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toR3();
  const h = m.pub();
  assert.equal(h.barricade.hp, 50);
  assert.equal(h.barricade.repairedThisRound, false);
  assert.equal(h.brute.state, 'blocking');
  assert.equal(h.brute.nodeId, 'tribute-door');
  assert.equal(h.brute.invulnerable, false);
  assert.equal(h.brute.maxHp, 200);
  assert.equal(h.brute.failedFalls, 0);
  assert.equal(h.enemies.length, 3);
  assert.equal(h.roundDeadlineInMs, 300000);
});

test('R3 solo: boss HP 100 and exactly one shambler (1 per player)', () => {
  const m = mk({ players: ['p1'] });
  m.toR3();
  assert.equal(m.pub().brute.maxHp, 100);
  assert.equal(m.pub().enemies.length, 1);
});

test('R3 refill: every 30000 ms back up to N live, never accumulating missed refills, even during a fall', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.toR3();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.brute.cycleAt = cp.vt + 1e9; });
  m.place('p1', 'mouth'); m.place('p2', 'mouth');
  m.adv(29999);
  assert.equal(m.pub().enemies.length, 0);
  m.adv(1);
  assert.equal(m.pub().enemies.length, 2);
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; });
  m.adv(60000); // two periods missed: one batch each, never 4 at once
  assert.ok(m.pub().enemies.length <= 2);
  // during a fall
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.round.nextRefillAt = cp.vt + 2500; cp.brute.cycleAt = cp.vt + 1e9; });
  m.knockDown('p1', 'spine'); // 2 s of strikes
  assert.equal(m.pub().brute.state, 'fallen');
  m.adv(500);
  assert.ok(m.pub().enemies.length >= 1); // the refill went ahead while the brute was down
});

test('threshold: 50 damage inside 5000 ms drops the brute for 12000 ms; the crossing hit owns the Striker role', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.place('p1', 'spine'); m.place('p2', 'hall-fork');
  assert.equal(m.cmd('p2', 'strike', { targetId: 'brute' }).fallen, false);
  m.adv(500);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'brute' }).fallen, false);
  m.adv(1000);
  const cross = m.cmd('p2', 'strike', { targetId: 'brute' });
  assert.equal(cross.fallen, true);
  const f = m.pub().brute.fall;
  assert.equal(f.strikerId, 'p2'); // summed across actors; the crossing hit owns it
  assert.equal(f.remainingMs, 12000);
  assert.equal(m.pub().brute.state, 'fallen');
  assert.equal(m.snap().players.find((p) => p.id === 'p2').roles.striker, true);
  assert.equal(m.snap().players.find((p) => p.id === 'p1').roles.striker, false);
});

test('threshold window is (now-5000, now]: a hit exactly 5000 ms old no longer counts, 4999 still does', () => {
  const a = mk({ players: ['p1'] });
  a.r3Calm(); a.place('p1', 'spine');
  a.cmd('p1', 'strike', { targetId: 'brute' }); a.adv(1000);
  a.cmd('p1', 'strike', { targetId: 'brute' }); a.adv(4000); // third hit exactly 5000 after the first
  assert.equal(a.cmd('p1', 'strike', { targetId: 'brute' }).fallen, false);
  const b = mk({ players: ['p1'] });
  b.r3Calm(); b.place('p1', 'spine');
  b.cmd('p1', 'strike', { targetId: 'brute' }); b.adv(1000);
  b.cmd('p1', 'strike', { targetId: 'brute' }); b.adv(3999);
  assert.equal(b.cmd('p1', 'strike', { targetId: 'brute' }).fallen, true);
});

test('strike rules: 1000 ms cooldown, one hop range, brute hit is 20, active HP floors at 1 (no HP-only fall or win)', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'hall');
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute' })), 'OUT_OF_RANGE'); // hall is two hops from the door
  m.place('p1', 'hall-fork');
  const r = m.cmd('p1', 'strike', { targetId: 'brute' });
  assert.equal(r.damage, 20);
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute' })), 'COOLDOWN');
  assert.equal(m.pub().brute.hp, 80);
  m.tweak((cp) => { cp.brute.hp = 10; });
  m.adv(1000);
  m.cmd('p1', 'strike', { targetId: 'brute' });
  assert.equal(m.pub().brute.hp, 1); // floored, not zero
  assert.equal(m.h.getPhase(), 'R3');
  assert.equal(m.pub().brute.state, 'blocking');
});

test('a fallen brute rejects further hits, never pins or extends the deadline; the window ends exclusively at +12000', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.knockDown('p1');
  m.adv(1000);
  assert.equal(code(m.cmd('p1', 'strike', { targetId: 'brute' })), 'BRUTE_FALLEN');
  assert.equal(m.pub().brute.fall.remainingMs, 11000);
  m.adv(10999);
  assert.equal(m.pub().brute.state, 'fallen');
  assert.equal(m.pub().brute.failedFalls, 0);
  m.adv(1);
  assert.equal(m.pub().brute.state, 'blocking'); // exclusive end: recovered at +12000
  assert.equal(m.pub().brute.failedFalls, 1);
});

test('an expired unused fall is ONE recovery: window closed, history cleared, exactly 50% max HP, cadence restarted, positioned by boards', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  assert.equal(m.pub().brute.hp, 140);
  m.adv(12000);
  const b = m.pub().brute;
  assert.equal(b.failedFalls, 1);
  assert.equal(b.fall, null);
  assert.equal(b.hp, 100); // 50% of the party maximum, even if it fell from a higher HP
  assert.equal(b.state, 'blocking');
  assert.equal(b.nodeId, 'tribute-door');
  assert.equal(b.windup, null);
  m.adv(4499); assert.equal(m.pub().brute.windup, null);
  m.adv(1); assert.equal(m.pub().brute.windup.hitInMs, 1500); // boss cadence restarted 6000 - 1500
  m.adv(1500);
  m.adv(1000);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'brute' }).windowDamage, 20); // history cleared
});

test('recovery with the boards down puts the brute inside at hall-fork', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 0; cp.brute.state = 'inside'; cp.brute.nodeId = 'hall-fork'; });
  m.knockDown('p1');
  assert.equal(m.pub().brute.nodeId, 'hall-fork'); // fallen where it stood
  m.adv(12000);
  assert.equal(m.pub().brute.state, 'inside');
  assert.equal(m.pub().brute.nodeId, 'hall-fork');
  assert.equal(m.pub().brute.hp, 50);
});

// ============================================================ 5. the wipe (the ONLY win)
// Play every phase through the public command surface. No checkpoint edits or helper kills.
for (const players of [['p1'], ['p1', 'p2']]) {
  test(`complete ${players.length === 1 ? 'solo' : 'duo'} run: break first, rebuild under pressure, finish by wipe`, () => {
    const m = mk({ players });
    function act(pid, type, fields) {
      const result = m.cmd(pid, type, fields);
      assert.equal(result.ok, true, JSON.stringify({ pid, type, fields, result }));
      return result;
    }
    const move = (pid, toNodeId) => act(pid, 'move', { toNodeId });
    const strike = (targetId) => act('p1', 'strike', { targetId });
    act('p1', 'begin');
    act('p1', 'start');
    move('p1', 'corner-a');
    strike('shambler-001');
    m.adv(1000);
    strike('shambler-002');
    move('p1', 'corner-b');
    m.adv(1000);
    strike('shambler-003');
    assert.equal(m.h.getPhase(), 'BREATHER_1');
    act('p1', 'skipBreather');
    for (let i = 1; i <= 4; i += 1) {
      if (i > 1) m.adv(1000);
      strike('shambler-' + pad3(i));
    }
    move('p1', 'spine');
    m.adv(16000); // 18 s after wave two, including the third swing
    assert.equal(m.h.getPhase(), 'R2');
    assert.equal(m.pub().barricade.broken, true);
    assert.equal(m.pub().brute.nodeId, 'hall-fork');
    const board = act('p1', 'beginBoard');
    m.hold('p1', board.channelId, 10000);
    assert.equal(m.hpOf('p1'), 100);
    const swings = m.h.getLog().filter((e) => e.type === 'attack-started' && e.kind === 'brute-hero');
    assert.deepEqual(swings.map((e) => e.targetId), players.length === 1 ? [] : ['p2']);
    act('p1', 'finishBoard', { channelId: board.channelId });
    assert.equal(m.h.getPhase(), 'BREATHER_2');
    act('p1', 'skipBreather');
    move('p1', 'corner-b');
    strike('shambler-001');
    if (players.length === 2) {
      m.adv(1000);
      strike('shambler-002');
      move('p2', 'hall-fork');
      move('p2', 'spine');
    }
    move('p1', 'spine');
    for (let i = 0; i < 3; i += 1) { m.adv(1000); strike('brute'); }
    assert.equal(m.pub().brute.fall.strikerId, 'p1');
    const wiper = players.at(-1);
    move(wiper, 'mouth');
    const wipe = act(wiper, 'beginWipe');
    m.hold(wiper, wipe.channelId, 3000);
    assert.equal(act(wiper, 'finishWipe', { channelId: wipe.channelId }).outcome, 'BRUTE_LAID_TO_REST');
    assert.equal(m.h.getPhase(), 'COMPLETE');
    assert.equal(code(m.cmd('p1', 'allStop')), 'HAUNT_OVER');
    assert.equal(m.pub().outcome, 'BRUTE_LAID_TO_REST');
    assert.equal(m.h.getLog().filter((e) => e.type === 'complete').length, 1);
  });
}

test('WIN solo: threshold, mouth, 3000 ms wipe inside the window with the barricade up -> BRUTE_LAID_TO_REST / COMPLETE', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p1', 'mouth');
  const w = m.cmd('p1', 'beginWipe');
  assert.equal(w.ok, true);
  assert.equal(w.kind, 'wipe');
  assert.equal(m.pub().brute.fall.wipe.durationMs, 3000);
  m.hold('p1', w.channelId, 2500);
  assert.equal(code(m.cmd('p1', 'finishWipe', { channelId: w.channelId })), 'HOLD_TOO_SHORT');
  assert.equal(m.h.getPhase(), 'R3');
  m.hold('p1', w.channelId, 500);
  const done = m.cmd('p1', 'finishWipe', { channelId: w.channelId });
  assert.equal(done.ok, true);
  assert.equal(done.outcome, 'BRUTE_LAID_TO_REST');
  assert.equal(m.h.getPhase(), 'COMPLETE');
  assert.equal(m.pub().outcome, 'BRUTE_LAID_TO_REST');
  assert.ok(logTypes(m).includes('complete'));
  // resolved outcomes are final: a delayed duplicate or late command changes nothing
  const dup = m.h.dispatch('p1', { type: 'finishWipe', commandId: 'c-dup', stopGeneration: 0, channelId: w.channelId }, m.now());
  assert.equal(dup.ok, false);
  assert.equal(m.h.getPhase(), 'COMPLETE');
  m.adv(60000);
  assert.equal(m.h.getPhase(), 'COMPLETE');
});

test('WIN multiplayer: Striker keeps the fall while a different player wipes', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  m.hold('p2', w.channelId, 3000);
  assert.equal(m.cmd('p2', 'finishWipe', { channelId: w.channelId }).outcome, 'BRUTE_LAID_TO_REST');
  assert.equal(m.h.getPhase(), 'COMPLETE');
});

test('no solo carry: in multiplayer the Striker can never also be the wiper (SAME_STRIKER); solo alone waives distinctness', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p1', 'mouth');
  assert.equal(code(m.cmd('p1', 'beginWipe')), 'SAME_STRIKER');
  assert.equal(failedFalls(m), 0); // an idle failed begin never costs a recovery
  const s = mk({ players: ['p1'] });
  s.r3Calm(); s.knockDown('p1'); s.place('p1', 'mouth');
  assert.equal(s.cmd('p1', 'beginWipe').ok, true);
});

test('a partner who dropped cannot be replaced by the lone survivor: SAME_STRIKER, never an auto-complete', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.h.setConnected('p2', false, m.now());
  m.knockDown('p1');
  m.place('p1', 'mouth');
  assert.equal(code(m.cmd('p1', 'beginWipe')), 'SAME_STRIKER');
  m.adv(20000);
  assert.equal(m.h.getPhase(), 'R3');
});

test('beginWipe error codes: WRONG_PHASE, NOT_AT_WIPE_NODE, BRUTE_NOT_DOWN, BARRICADE_DOWN, WIPE_IN_PROGRESS, STRIKER_BUSY', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.toWave2();
  m.tweak((cp) => { for (const e of cp.shamblers) e.status = 'DEAD'; cp.brute.cycleAt = cp.vt + 1e9; });
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'WRONG_PHASE'); // R2
  m.tweak((cp) => { cp.barricade.repairDone = true; });
  m.cmd('p1', 'cancel');
  m.cmd('p1', 'skipBreather');
  assert.equal(m.h.getPhase(), 'R3');
  m.calm();
  m.place('p2', 'spine');
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'NOT_AT_WIPE_NODE');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'BRUTE_NOT_DOWN');
  m.tweak((cp) => { cp.barricade.hp = 40; });
  m.knockDown('p1');
  m.tweak((cp) => { cp.barricade.hp = 0; });
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'BARRICADE_DOWN');
  m.tweak((cp) => { cp.barricade.hp = 40; });
  // STRIKER_BUSY: p1 (Striker) starts boarding, then p2 cannot start the wipe
  m.place('p1', 'spine');
  assert.equal(m.cmd('p1', 'beginBoard').ok, true);
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'STRIKER_BUSY');
  m.cmd('p1', 'cancel', { channelId: m.me('p1').hold.id });
  // a clean claim race: p2 wins, p3 sees WIPE_IN_PROGRESS
  m.place('p3', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  assert.equal(code(m.cmd('p3', 'beginWipe')), 'WIPE_IN_PROGRESS');
  assert.equal(failedFalls(m), 0);
});

test('WINDOW_TOO_SHORT is strict: > 3000 ms must remain (3000 left is refused, 3001 left is accepted)', () => {
  const a = mk({ players: ['p1', 'p2'] });
  a.r3Calm(); a.knockDown('p1'); a.place('p2', 'mouth');
  a.adv(9000); // 3000 left
  assert.equal(code(a.cmd('p2', 'beginWipe')), 'WINDOW_TOO_SHORT');
  const b = mk({ players: ['p1', 'p2'] });
  b.r3Calm(); b.knockDown('p1'); b.place('p2', 'mouth');
  b.adv(8999); // 3001 left
  const w = b.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  b.hold('p2', w.channelId, 3000);
  assert.equal(b.cmd('p2', 'finishWipe', { channelId: w.channelId }).ok, true); // 3000 credited strictly before the end
});

test('a wipe not finished before the window ends is cancelled by the expiry: ONE recovery, finish is NO_ACTIVE_HOLD', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm(); m.knockDown('p1'); m.place('p2', 'mouth');
  m.adv(8999);
  const w = m.cmd('p2', 'beginWipe');
  m.hold('p2', w.channelId, 3000);
  m.adv(1); // exactly the exclusive end
  assert.equal(code(m.cmd('p2', 'finishWipe', { channelId: w.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(failedFalls(m), 1);
});

test('a hit on the wiper interrupts the wipe: ONE recovery, attempt resets, and the retry wins', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm(); m.knockDown('p1'); m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  m.hold('p2', w.channelId, 1000);
  m.tweak((cp) => { m.mkShambler(cp, 1, 'mouth', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p2', nodeId: 'mouth', inMs: 100 }); });
  m.adv(100);
  assert.equal(m.me('p2').hold, null);
  assert.equal(failedFalls(m), 1);
  assert.equal(m.pub().brute.fall, null);
  assert.equal(m.pub().brute.state, 'blocking');
  assert.equal(code(m.cmd('p2', 'finishWipe', { channelId: w.channelId })), 'NO_ACTIVE_HOLD');
  // retry: remove the shambler, knock the brute down again, wipe, win
  m.tweak((cp) => { cp.shamblers = []; cp.brute.cycleAt = cp.vt + 1e9; });
  m.adv(1000);
  m.knockDown('p1');
  const w2 = m.cmd('p2', 'beginWipe');
  assert.equal(w2.ok, true);
  m.hold('p2', w2.channelId, 3000);
  assert.equal(m.cmd('p2', 'finishWipe', { channelId: w2.channelId }).outcome, 'BRUTE_LAID_TO_REST');
});

test('each way a wipe can be interrupted counts exactly once: cancel, node departure, disconnect, missed heartbeat, tracking loss, striker lost', () => {
  const run = (interrupt) => {
    const m = mk({ players: ['p0', 'p1', 'p2'] }); // p0 hosts: dropping the Striker must not be a host drop
    m.r3Calm(); m.knockDown('p1'); m.place('p2', 'mouth');
    const w = m.cmd('p2', 'beginWipe');
    m.hold('p2', w.channelId, 500);
    interrupt(m, w.channelId);
    return m;
  };
  const cases = {
    cancel: (m, id) => m.cmd('p2', 'cancel', { channelId: id }),
    move: (m) => m.cmd('p2', 'move', { toNodeId: 'spine' }),
    disconnect: (m) => m.h.setConnected('p2', false, m.now()),
    lease: (m) => m.adv(1500),
    tracking: (m) => m.cmd('p2', 'trackingState', { state: 'lost' }),
    striker: (m) => m.h.setConnected('p1', false, m.now()),
  };
  for (const [name, fn] of Object.entries(cases)) {
    const m = run(fn);
    assert.equal(failedFalls(m), 1, name);
    assert.equal(m.pub().brute.fall, null, name);
    m.adv(20000); // the expiry that would have followed adds nothing
    assert.equal(failedFalls(m), 1, name);
  }
});

test('Striker lost BEFORE a wipe starts changes nothing: the timer simply runs, no reassignment', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm(); m.knockDown('p1'); m.place('p2', 'mouth');
  m.h.setConnected('p1', false, m.now());
  assert.equal(failedFalls(m), 0);
  assert.equal(m.pub().brute.fall.strikerId, 'p1');
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'STRIKER_LOST');
  m.adv(11999);
  assert.equal(failedFalls(m), 0);
  m.adv(1);
  assert.equal(failedFalls(m), 1);
});

test('three failed falls -> FAILED BRUTE_RECOVERED_X3 (and recovery #3 is the terminal one)', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  for (let i = 1; i <= 3; i += 1) {
    m.knockDown('p1');
    m.adv(12000);
    if (i < 3) { assert.equal(failedFalls(m), i); assert.equal(m.h.getPhase(), 'R3'); m.tweak((cp) => { cp.brute.cycleAt = cp.vt + 1e9; }); m.adv(1000); }
  }
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'BRUTE_RECOVERED_X3');
  assert.equal(m.pub().brute.failedFalls, 3);
});

test('the failed-fall counter starts at zero each R3', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.knockDown('p1'); m.adv(12000);
  assert.equal(m.h.checkpoint().brute.failedFalls, 1);
  const fresh = mk({ players: ['p1'] });
  fresh.toR3();
  assert.equal(fresh.h.checkpoint().brute.failedFalls, 0);
});

// ---- barricade damage during the fall (saboteur) ----
test('mid-wipe break: boards at 10, the saboteur breaks them during the wipe -> the wipe is cancelled and recovers ONCE', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 10; m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.place('p2', 'mouth');
  m.knockDown('p1');
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  assert.equal(m.pub().attacks.some((a) => a.kind === 'sabotage'), true); // checked immediately on the fall
  m.adv(1000);
  assert.equal(m.pub().barricade.hp, 0);
  assert.equal(m.me('p2').hold, null);
  assert.equal(failedFalls(m), 1);
  assert.equal(m.pub().brute.nodeId, 'hall-fork'); // positioned by the current (broken) boards
  assert.equal(m.pub().brute.state, 'inside');
  assert.equal(code(m.cmd('p2', 'finishWipe', { channelId: w.channelId })), 'NO_ACTIVE_HOLD');
  m.adv(30000);
  assert.equal(failedFalls(m), 1);
});

test('simultaneous lease expiry and a board break in one instant still count ONE failure', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 10; m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.place('p2', 'mouth');
  m.knockDown('p1');
  m.tweak((cp) => { for (const a of cp.attacks) a.hitAt = cp.vt + 1e9; }); // park the natural sabotage
  m.cmd('p2', 'beginWipe');
  m.tweak((cp) => { craftTell(cp, { kind: 'sabotage', sourceId: 'shambler-001', nodeId: 'tribute-door', inMs: 1500 }); });
  m.adv(1500); // lease lapses at exactly the instant the sabotage lands
  assert.equal(failedFalls(m), 1);
  assert.equal(m.me('p2').hold, null);
});

test('a fall expiring in the same instant as a break is one recovery, not two', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 10; m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.knockDown('p1');
  m.tweak((cp) => { cp.attacks = []; cp.fall.nextSabotageCheckAt = cp.vt + 1e9; craftTell(cp, { kind: 'sabotage', sourceId: 'shambler-001', nodeId: 'tribute-door', inMs: 12000 }); });
  m.adv(12000);
  assert.equal(failedFalls(m), 1);
});

test('a break BEFORE the wipe starts only blocks the start; repairing during the fall never extends the clock', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 0; cp.brute.state = 'inside'; cp.brute.nodeId = 'hall-fork'; });
  m.place('p3', 'spine');
  const b = m.cmd('p3', 'beginBoard'); // the board hold is already running when the fall happens
  assert.equal(b.ok, true);
  m.place('p1', 'spine');
  const strike = () => assert.equal(m.cmd('p1', 'strike', { targetId: 'brute' }).ok, true);
  strike(); m.hold('p3', b.channelId, 1000); strike(); m.hold('p3', b.channelId, 1000); strike(); // fall at +2000 of the hold
  assert.equal(m.pub().brute.state, 'fallen');
  m.place('p2', 'mouth');
  assert.equal(code(m.cmd('p2', 'beginWipe')), 'BARRICADE_DOWN');
  assert.equal(failedFalls(m), 0);
  const remainingBefore = m.pub().brute.fall.remainingMs;
  m.hold('p3', b.channelId, 3000);
  assert.equal(m.pub().brute.fall.remainingMs, remainingBefore - 3000); // the clock ran on regardless
  m.hold('p3', b.channelId, 5000);
  assert.equal(m.cmd('p3', 'finishBoard', { channelId: b.channelId }).ok, true);
  assert.equal(m.pub().barricade.hp, 50);
  assert.equal(m.pub().brute.state, 'fallen'); // still frozen where it fell
  const w = m.cmd('p2', 'beginWipe'); // boards up again with > 3000 ms left
  assert.equal(w.ok, true);
  m.hold('p2', w.channelId, 3000);
  assert.equal(m.cmd('p2', 'finishWipe', { channelId: w.channelId }).outcome, 'BRUTE_LAID_TO_REST');
});

test('saboteur: the lowest-id live unstunned shambler, advances toward the door on its usual steps, skips ordinary attacks', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => {
    m.mkShambler(cp, 1, 'corner-a', { nextAttackAt: cp.vt + 1e9 });
    m.mkShambler(cp, 2, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 });
  });
  m.knockDown('p1', 'spine'); // fall; shambler-001 is the saboteur although it is far from the door
  const before = m.h.checkpoint();
  assert.equal(before.fall.saboteurId, 'shambler-001');
  assert.equal(before.shamblers[0].role, 'saboteur');
  assert.equal(before.shamblers[1].role, null);
  assert.equal(m.pub().attacks.some((a) => a.kind === 'sabotage'), false); // too far to telegraph yet
  assert.equal(before.shamblers[0].nodeId, 'corner-a');
  m.adv(2000); // its 4000 ms step is due 2000 ms after the knock-down began
  const after = m.h.checkpoint();
  assert.notEqual(after.shamblers[0].nodeId, 'corner-a'); // took its step toward tribute-door
});

test('saboteur work: a 1000 ms tell then 10 off the boards while the brute is down', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.tweak((cp) => { m.mkShambler(cp, 1, 'hall-fork', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.knockDown('p1', 'spine');
  const tell = m.pub().attacks.find((a) => a.kind === 'sabotage');
  assert.equal(tell.hitInMs, 1000);
  m.adv(999); assert.equal(m.pub().barricade.hp, 50);
  m.adv(1); assert.equal(m.pub().barricade.hp, 40);
});

test('an existing hero tell finishes first: no concurrent sabotage, then the 4000 ms check picks the work up', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.tweak((cp) => { m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p1', nodeId: 'spine', inMs: 3000 }); });
  m.knockDown('p1', 'spine'); // the hero tell has 1000 ms left at the fall instant
  assert.equal(m.pub().attacks.filter((a) => a.kind === 'sabotage').length, 0);
  assert.equal(m.pub().attacks.filter((a) => a.kind === 'shambler').length, 1);
  m.adv(1000); // it finishes first
  assert.equal(m.hpOf('p1'), 90);
  assert.deepEqual(m.pub().tags, [{ victimId: 'p1', remainingMs: 5000 }]);
  m.adv(2999);
  assert.equal(m.pub().attacks.filter((a) => a.kind === 'sabotage').length, 0);
  m.adv(1); // the 4000 ms check
  assert.equal(m.pub().attacks.filter((a) => a.kind === 'sabotage').length, 1);
  m.adv(1000);
  assert.equal(m.pub().barricade.hp, 40);
});

test('each sabotage check reassigns the lowest eligible id once its stun ends', () => {
  const m = mk();
  m.r3Calm();
  m.tweak((cp) => {
    for (const id of [1, 2]) m.mkShambler(cp, id, 'hall-fork', {
      stunnedUntil: id === 1 ? cp.vt + 3000 : 0, nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9,
    });
  });
  m.knockDown('p1');
  assert.equal(m.h.checkpoint().fall.saboteurId, 'shambler-002');
  m.adv(3999);
  assert.equal(m.pub().barricade.hp, 40);
  m.adv(1);
  const cp = m.h.checkpoint();
  assert.equal(cp.fall.saboteurId, 'shambler-001');
  assert.deepEqual(cp.shamblers.map((e) => e.role), ['saboteur', null]);
  assert.deepEqual(m.pub().attacks.map((a) => a.sourceId), ['shambler-001']);
});

test('ordinary tell before assignment survives recovery, tags and takes precedence over sabotage', () => {
  for (const recoverFirst of [false, true]) {
    const m = mk();
    m.r3Calm();
    m.place('p2', 'mouth');
    m.tweak((cp) => {
      m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 });
      craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p1', nodeId: 'spine', inMs: 3000 });
    });
    m.knockDown('p1');
    assert.equal(m.h.checkpoint().fall.saboteurId, 'shambler-001');
    if (recoverFirst) {
      const { channelId } = m.cmd('p2', 'beginWipe');
      assert.equal(m.cmd('p2', 'cancel', { channelId }).cancelled, true);
      assert.equal(failedFalls(m), 1);
      assert.equal(m.pub().attacks[0].kind, 'shambler');
    }
    m.adv(1000);
    assert.equal(m.hpOf('p1'), 90);
    assert.deepEqual(m.pub().tags, [{ victimId: 'p1', remainingMs: 5000 }]);
    assert.equal(m.h.checkpoint().shamblers[0].role, 'pursuer');
    if (!recoverFirst) assert.equal(m.h.checkpoint().fall.saboteurId, null);
    m.adv(4000);
    assert.deepEqual(m.pub().attacks.map((a) => [a.kind, a.targetId]),
      recoverFirst ? [['brute-board', null], ['chain', 'p2']] : [['chain', 'p2']]);
    m.adv(1000);
    assert.equal(m.hpOf('p2'), 90);
    assert.equal(m.pub().barricade.hp, recoverFirst ? 30 : 50);
    assert.deepEqual(m.pub().tags, []);
  }
});

test('sabotage is cancelled by the saboteur dying, by a stun, and by recovery', () => {
  const setup = () => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.tweak((cp) => { m.mkShambler(cp, 1, 'hall-fork', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
    m.knockDown('p1', 'spine');
    m.place('p2', 'spine');
    assert.ok(m.pub().attacks.some((a) => a.kind === 'sabotage'));
    return m;
  };
  const dead = setup();
  assert.equal(dead.cmd('p2', 'strike', { targetId: 'shambler-001' }).dead, true);
  assert.equal(dead.pub().attacks.some((a) => a.kind === 'sabotage'), false);
  assert.equal(dead.h.checkpoint().fall.saboteurId, null);
  const stunned = setup();
  stunned.tweak((cp) => { const it = cp.items.find((i) => i.id === 'throwable-1'); it.state = 'CARRIED'; it.carriedBy = 'p2'; it.nodeId = null; });
  assert.equal(stunned.cmd('p2', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' }).ok, true);
  assert.equal(stunned.pub().attacks.some((a) => a.kind === 'sabotage'), false);
  stunned.adv(1200);
  assert.equal(stunned.pub().barricade.hp, 50);
  const rec = setup();
  rec.tweak((cp) => { cp.fall.endsAt = cp.vt + 500; });
  rec.adv(500);
  assert.equal(failedFalls(rec), 1);
  assert.equal(rec.h.checkpoint().shamblers[0].role, null);
  assert.equal(rec.pub().attacks.some((a) => a.kind === 'sabotage'), false);
});

test('stop the saboteur with a throw, then win on the retry', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.tweak((cp) => { m.mkShambler(cp, 1, 'hall-fork', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 }); });
  m.place('p3', 'hall-fork');
  assert.equal(code(m.cmd('p3', 'pickupItem', { itemId: 'throwable-1' })), 'ITEM_UNAVAILABLE'); // throwables wait at hall
  m.place('p3', 'hall');
  assert.equal(m.cmd('p3', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  m.place('p3', 'hall-fork');
  m.knockDown('p1', 'spine');
  assert.ok(m.pub().attacks.some((a) => a.kind === 'sabotage'));
  assert.equal(m.cmd('p3', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' }).ok, true);
  m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  m.hold('p2', w.channelId, 3000);
  assert.equal(m.pub().barricade.hp, 50); // never touched
  assert.equal(m.cmd('p2', 'finishWipe', { channelId: w.channelId }).outcome, 'BRUTE_LAID_TO_REST');
});

test('the Striker stays committed during the wipe: no board, no revive, no second wipe; it may still defend', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.tweak((cp) => { cp.barricade.hp = 30; });
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  m.tweak((cp) => {
    m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 1e9 });
    const p3 = cp.players.find((p) => p.id === 'p3');
    p3.downed = true; p3.hp = 0; p3.nodeId = 'spine';
  });
  assert.equal(code(m.cmd('p1', 'beginBoard')), 'STRIKER_COMMITTED');
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p3' })), 'STRIKER_COMMITTED');
  assert.equal(code(m.cmd('p1', 'beginWipe')), 'STRIKER_COMMITTED');
  m.hold('p2', w.channelId, 1000);
  assert.equal(m.cmd('p1', 'strike', { targetId: 'shambler-001' }).dead, true); // defending is allowed
  assert.equal(m.me('p2').hold.id, w.channelId);
});

test('the win is never HP-driven: dealing damage far past the boss HP does not win or fall by itself', () => {
  const m = mk({ players: ['p1', 'p2', 'p3', 'p4'] });
  m.r3Calm();
  m.tweak((cp) => { cp.brute.hp = 1; });
  m.place('p1', 'spine');
  m.cmd('p1', 'strike', { targetId: 'brute' });
  assert.equal(m.h.getPhase(), 'R3');
  assert.equal(m.pub().brute.hp, 1);
});

// ---- throwables ----
test('throwables: pickup then useItem stuns a live shambler for 2000 ms with ZERO damage; each instance is spent exactly once', () => {
  const m = mk({ players: ['p1'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; m.mkShambler(cp, 1, 'hall', { nextAttackAt: cp.vt + 1e9, nextMoveAt: cp.vt + 4000 }); });
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.deepEqual(m.me('p1').inventory, ['throwable-1']);
  const r = m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' });
  assert.equal(r.ok, true);
  assert.equal(r.damage, 0);
  assert.equal(m.pub().enemies[0].stunnedMs, 2000);
  assert.equal(m.h.checkpoint().shamblers[0].hp, 20);
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' })), 'ITEM_NOT_OWNED'); // consumed once
  assert.deepEqual(m.me('p1').inventory, []);
  m.adv(4000); // a stunned shambler does not take its step
  assert.equal(m.pub().enemies[0].nodeId, 'hall');
  m.adv(2000);
});

test('throw validation: brute targets, owned instance, range, dead / already-stunned targets, bag capacity, busy actors', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'brute' })), 'ITEM_NOT_OWNED'); // not carried yet
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
  m.place('p1', 'spine');
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'brute' })), 'INVALID_TARGET'); // reject brute targets
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'nobody' })), 'NOT_IN_WAVE');
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1' })), 'INVALID_COMMAND');
  m.tweak((cp) => { m.mkShambler(cp, 1, 'mouth'); m.mkShambler(cp, 2, 'corner-a'); });
  m.place('p1', 'hall-fork');
  assert.equal(code(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' })), 'OUT_OF_RANGE');
  m.place('p1', 'spine');
  assert.equal(m.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' }).ok, true);
  // capacity is two
  const c = mk({ players: ['p1', 'p2', 'p3'] });
  c.begin();
  assert.equal(c.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.equal(c.cmd('p1', 'pickupItem', { itemId: 'throwable-2' }).ok, true);
  assert.equal(code(c.cmd('p1', 'pickupItem', { itemId: 'throwable-3' })), 'BAG_FULL');
  assert.equal(code(c.cmd('p2', 'pickupItem', { itemId: 'throwable-1' })), 'ITEM_UNAVAILABLE');
  assert.equal(c.cmd('p1', 'dropItem', { itemId: 'throwable-1' }).ok, true);
  assert.equal(code(c.cmd('p2', 'dropItem', { itemId: 'throwable-2' })), 'ITEM_NOT_CARRIED');
  assert.equal(c.cmd('p2', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
});

// ============================================================ 6. Chain Tag
function chainWorld(players = ['p1', 'p2', 'p3'], victimNode = 'hall', extra = {}) {
  const m = mk({ players });
  m.start();
  m.tweak((cp) => {
    cp.shamblers = [];
    m.mkShambler(cp, 1, extra.shamblerNode || victimNode, { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 });
    craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p1', nodeId: victimNode, inMs: 1000 });
    const at = { p1: victimNode, p2: 'corner-a', p3: 'corner-b' };
    for (const p of cp.players) p.nodeId = at[p.id] || 'hall';
  });
  return m;
}

test('Chain Tag: a damaging shambler hit marks the victim 5000 ms; the mark alone is public until the chain tell commits', () => {
  const m = chainWorld();
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 90);
  assert.deepEqual(m.pub().tags, [{ victimId: 'p1', remainingMs: 5000 }]); // mark only: neither target nor node yet
  assert.equal(m.h.checkpoint().marks[0].targetId, 'p2'); // selected at impact (private until the tell)
  assert.equal(m.h.checkpoint().shamblers[0].role, 'pursuer');
});

test('Chain Tag selection: ONE different able hero exactly one edge from the victim, lowest pid; two edges away is never chosen', () => {
  const m = chainWorld(['p1', 'p2', 'p3', 'p4']);
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p4').nodeId = 'hall-fork'; }); // also one edge from hall
  m.adv(1000);
  const mark = m.h.checkpoint().marks[0];
  assert.equal(mark.targetId, 'p2'); // p2 (corner-a) and p4 (hall-fork) both qualify -> ordinal pid
  assert.equal(mark.nodeId, 'corner-a');
});

test('Chain Tag: at +4000 the tell publishes both ids and the destination; at +5000 the chain hit deals 10 and never tags again', () => {
  const m = chainWorld();
  m.adv(1000);
  m.adv(4000);
  const tag = m.pub().tags[0];
  assert.deepEqual(tag, { victimId: 'p1', remainingMs: 1000, targetId: 'p2', nodeId: 'corner-a' });
  const tell = m.pub().attacks.find((a) => a.kind === 'chain');
  assert.equal(tell.targetId, 'p2');
  assert.equal(tell.hitInMs, 1000);
  assert.equal(m.hpOf('p2'), 100);
  m.adv(1000);
  assert.equal(m.hpOf('p2'), 90);
  assert.equal(m.hpOf('p1'), 90);
  assert.deepEqual(m.pub().tags, []); // no recursive tag on p2, no lingering mark
  assert.equal(m.h.checkpoint().shamblers[0].role, null); // the shambler is released after its one pursuit
});

test('Chain Tag: a sidestep in the last 500 ms, or the target leaving the marked node, means no chain damage', () => {
  const a = chainWorld();
  a.adv(1000); a.adv(4500);
  assert.equal(a.cmd('p2', 'sidestep').ok, true);
  a.adv(600);
  assert.equal(a.hpOf('p2'), 100);
  const b = chainWorld();
  b.adv(1000); b.adv(4200);
  b.cmd('p2', 'move', { toNodeId: 'hall' });
  b.adv(1000);
  assert.equal(b.hpOf('p2'), 100);
});

test('a disconnected, untracked or departed chain target is never announced, regardless of tick size', () => {
  function run(interrupt, pieces) {
    const m = chainWorld();
    m.adv(1000);
    assert.equal(m.h.checkpoint().marks[0].targetId, 'p2');
    interrupt(m);
    for (const ms of pieces) m.adv(ms);
    assert.equal(m.hpOf('p2'), 100);
    assert.deepEqual(m.pub().tags, []);
    assert.equal(m.h.getLog().some((e) => e.kind === 'chain'), false);
    return m.h.checkpoint();
  }
  for (const interrupt of [
    (m) => m.h.setConnected('p2', false),
    (m) => m.h.setTrackingState('p2', 'lost'),
    (m) => assert.equal(m.cmd('p2', 'move', { toNodeId: 'hall' }).ok, true),
  ]) assert.deepEqual(run(interrupt, [5000]), run(interrupt, [4000, 1, 999]));
});

test('expiring a marked victim during a host freeze cancels only its committed chain hit', () => {
  const m = chainWorld();
  m.adv(5000);
  const chain = m.pub().attacks.find((a) => a.kind === 'chain');
  assert.equal(chain.targetId, 'p2');
  m.h.setConnected('p1', false);
  assert.equal(m.h.isHostPaused(), true);
  m.adv(60000);
  const promoted = m.h.expireSeat('p1');
  assert.equal(promoted.promotedHost, 'p2');
  assert.deepEqual(m.pub('p2').tags, []);
  assert.deepEqual(m.pub('p2').attacks, []);
  assert.ok(m.h.getLog().some((e) => e.type === 'attack-cancelled' && e.id === chain.id));
  m.adv(1000);
  assert.equal(m.hpOf('p2'), 100);
});

test('Chain Tag: no other hero one edge away -> the mark alone shows and expires at +5000, with no pursuit', () => {
  const m = chainWorld(['p1']);
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 90);
  assert.deepEqual(m.pub().tags, [{ victimId: 'p1', remainingMs: 5000 }]);
  assert.equal(m.h.checkpoint().shamblers[0].role, null); // not reserved
  m.adv(3999);
  assert.equal(m.pub().tags[0].targetId, undefined);
  assert.equal(m.pub().attacks.some((a) => a.kind === 'chain'), false);
  m.adv(1001);
  assert.deepEqual(m.pub().tags, []);
});

test('Chain Tag: no duplicate active mark on one victim; the second hit still damages', () => {
  const m = chainWorld();
  m.tweak((cp) => { m.mkShambler(cp, 2, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-002', targetId: 'p1', nodeId: 'hall', inMs: 1000 }); });
  m.adv(1000);
  assert.equal(m.hpOf('p1'), 80);
  assert.equal(m.pub().tags.length, 1);
  assert.equal(m.h.checkpoint().shamblers[1].role, null); // the second shambler was not reserved
});

test('Chain Tag: the attacker dying or being stunned clears the mark and ends the pursuit', () => {
  const dead = chainWorld();
  dead.adv(1000); dead.adv(1000);
  assert.equal(dead.cmd('p1', 'strike', { targetId: 'shambler-001' }).dead, true);
  assert.deepEqual(dead.pub().tags, []);
  dead.adv(5000);
  assert.equal(dead.hpOf('p2'), 100);
  const stunned = chainWorld();
  stunned.adv(1000); stunned.adv(1000);
  stunned.tweak((cp) => { const it = cp.items.find((i) => i.id === 'throwable-1'); it.state = 'CARRIED'; it.carriedBy = 'p1'; it.nodeId = null; });
  assert.equal(stunned.cmd('p1', 'useItem', { itemId: 'throwable-1', targetId: 'shambler-001' }).ok, true);
  assert.deepEqual(stunned.pub().tags, []);
  stunned.adv(5000);
  assert.equal(stunned.hpOf('p2'), 100);
});

test('a pursuing shambler steps to the victim node at once and is excluded from sabotage', () => {
  const m = chainWorld(['p1', 'p2', 'p3'], 'hall', { shamblerNode: 'hall-fork' }); // 1 hop from the victim
  m.adv(1000);
  assert.equal(m.h.checkpoint().shamblers[0].nodeId, 'hall'); // stepped to the victim's node immediately
  const r3 = mk({ players: ['p1'] });
  r3.r3Calm();
  r3.tweak((cp) => { m.mkShambler(cp, 1, 'spine', { role: 'pursuer', nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); m.mkShambler(cp, 2, 'spine', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); });
  r3.knockDown('p1', 'spine');
  assert.equal(r3.h.checkpoint().fall.saboteurId, 'shambler-002');
});

// ============================================================ 7. noise: private ping, stillness, ties
function noiseWorld(noisy) {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.tweak((cp) => {
    cp.shamblers = [];
    m.mkShambler(cp, 1, 'spine', { nextAttackAt: cp.vt + 1e9 });
    const at = { p1: 'hall', p2: 'mouth' };
    for (const p of cp.players) p.nodeId = at[p.id];
  });
  if (noisy) assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true); // noise at hall
  return m;
}

test('shamblers path toward the latest ping node, not the nearest hero (and nearest when there is no ping)', () => {
  const quiet = noiseWorld(false);
  quiet.adv(4000);
  assert.equal(quiet.pub().enemies[0].nodeId, 'mouth'); // nearest able hero: p2 at mouth (1 hop)
  const loud = noiseWorld(true);
  loud.adv(4000);
  assert.equal(loud.pub().enemies[0].nodeId, 'hall-fork'); // toward p1's noise at hall
});

test('a ping is valid in (now-10000, now]: still there at 9999 ms, gone at exactly 10000 ms', () => {
  const m = noiseWorld(true);
  m.adv(9999);
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1');
  m.adv(1);
  assert.equal(m.h.getDirectorSnapshot().director.ping, null);
});

test('attack checks prefer the ping emitter when in range, otherwise the nearest able hero', () => {
  const setup = (noisy) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.start();
    m.tweak((cp) => {
      cp.shamblers = [];
      m.mkShambler(cp, 1, 'hall-fork', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 3000 });
      cp.players.find((p) => p.id === 'p1').nodeId = 'hall';
      cp.players.find((p) => p.id === 'p2').nodeId = 'spine';
      const it = cp.items.find((i) => i.id === 'throwable-1'); it.nodeId = 'spine';
    });
    if (noisy) assert.equal(m.cmd('p2', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
    m.adv(3000);
    return m.pub().attacks.find((a) => a.kind === 'shambler').targetId;
  };
  assert.equal(setup(false), 'p1'); // equal distance: node then pid ordinal
  assert.equal(setup(true), 'p2'); // the emitter of the latest noise
});

test('only accepted strike / sidestep / pickup / revive / hold-start make noise; failed commands, heartbeats and moves do not', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  const noise = () => m.h.getDirectorSnapshot().director.noise.length;
  m.tweak((cp) => { cp.shamblers = []; });
  assert.equal(noise(), 0);
  m.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  m.cmd('p1', 'strike', { targetId: 'shambler-404' }); // fails
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }); // fails: wrong node
  m.cmd('p1', 'holdAck', { channelId: 'hold-1' }); // fails
  assert.equal(noise(), 0);
  m.place('p1', 'hall');
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.equal(noise(), 1);
  const replay = m.h.dispatch('p1', { type: 'pickupItem', commandId: 'rep', stopGeneration: 0, itemId: 'throwable-2' }, m.now());
  assert.equal(replay.ok, true);
  assert.equal(noise(), 1); // still one record per actor
});

test('simultaneous noises are broken by ORDINAL player id, never a seeded draw: p1 on every nonce, however time is sliced', () => {
  const pick = (nonce, slices) => {
    const m = mk({ players: ['p1', 'p2'], matchNonce: nonce, seed: nonce * 7 });
    m.start();
    m.tweak((cp) => { cp.shamblers = []; });
    assert.equal(m.cmd('p2', 'pickupItem', { itemId: 'throwable-2' }).ok, true);
    assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
    for (let i = 0; i < slices; i += 1) m.adv(Math.floor(5000 / slices));
    return m.h.getDirectorSnapshot().director.ping.pid;
  };
  for (let n = 1; n <= 24; n += 1) {
    assert.equal(pick(n, 1), 'p1', `nonce ${n}`);
    assert.equal(pick(n, 5), 'p1', `nonce ${n} sliced`);
  }
});

// hunter r1 P1-1 class: shamblers follow the (private) ping, so a seeded tie-break leaked the seed/nonce into public tells/moves.
test('privacy (differential): 16 seeds/nonces, two simultaneous noises, identical public history -> byte-identical public logs, views and errors', () => {
  const hashes = new Set();
  for (let n = 1; n <= 16; n += 1) {
    const m = mk({ players: ['p1', 'p2'], seed: n * 13, matchNonce: n });
    m.start();
    const it = m.me('p1').nearbyItems;
    assert.equal(m.cmd('p1', 'pickupItem', { itemId: it[0] }).ok, true);
    assert.equal(m.cmd('p2', 'pickupItem', { itemId: it[1] }).ok, true); // both noises at the SAME virtual ms
    const trace = [];
    for (let i = 0; i < 28; i += 1) {
      m.adv(500);
      trace.push(JSON.stringify({
        views: [null, 'spectator', 'p1', 'p2'].map((pid) => m.h.getSnapshot(pid)),
        log: m.h.getLog(),
        errors: [m.cmd('p1', 'strike', { targetId: 'shambler-404' }), m.cmd('p2', 'tagHunter', {})].map((r) => ({ ...r, commandId: 0 })),
      }));
    }
    assert.ok(m.h.getLog().some((e) => e.type === 'attack-started' && String(e.sourceId).startsWith('shambler')), 'shambler tells exist (non-vacuous)');
    hashes.add(hash(trace));
  }
  assert.equal(hashes.size, 1, `${hashes.size} distinct public histories over 16 seeds`);
});

test('a downed or disconnected emitter is discarded: the previous valid noise takes over', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
  m.adv(1000);
  m.cmd('p2', 'pickupItem', { itemId: 'throwable-2' });
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p2');
  m.h.setConnected('p2', false, m.now());
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1');
});

test('stillness: 2000 ms of host-observed still samples (<= 500 ms apart) silences the actor and clears the ping', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  assert.equal(m.h.reportPose('p1', { still: true }, m.now()).ok, true);
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
  for (let i = 1; i <= 3; i += 1) { m.adv(500); m.h.reportPose('p1', { still: true }, m.now()); }
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1'); // 1500 ms of stillness
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  assert.equal(m.h.getDirectorSnapshot().director.ping, null); // 2000 ms: silent
  // a fresh action always registers again, even from a stationary actor
  m.cmd('p1', 'dropItem', { itemId: 'throwable-1' });
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1');
});

test('stillness never accepts a client total, and a sampling gap, movement or a fresh action all reset it', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
  m.adv(2500);
  m.h.reportPose('p1', { still: true, steadyMs: 99999 }, m.now()); // a client-claimed total is ignored: this is one sample
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1');
  m.adv(600); // a gap > 500 ms: the count restarts
  m.h.reportPose('p1', { still: true }, m.now());
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  m.adv(400); m.h.reportPose('p1', { still: true }, m.now());
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1'); // 1400 ms since the gap restart
  m.cmd('p1', 'move', { toNodeId: 'hall-fork' }); // movement resets
  m.cmd('p1', 'move', { toNodeId: 'hall' });
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  m.adv(500); m.h.reportPose('p1', { still: true }, m.now());
  assert.equal(m.h.getDirectorSnapshot().director.ping.pid, 'p1');
  assert.equal(code(m.h.reportPose('p1', { still: 'yes' }, m.now())), 'INVALID_COMMAND');
});

test('without pose delivery a ping simply ages out after 10000 ms', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
  m.adv(9999);
  assert.ok(m.h.getDirectorSnapshot().director.ping);
  m.adv(1);
  assert.equal(m.h.getDirectorSnapshot().director.ping, null);
});

test('pose reports are ignored while the host is gone or the session is stopped (no phantom state)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.tweak((cp) => { cp.shamblers = []; });
  m.cmd('p2', 'pickupItem', { itemId: 'throwable-1' });
  m.h.setConnected('p1', false, m.now()); // host drop
  assert.equal(m.h.reportPose('p2', { still: true }, m.now()).ignored, true);
  assert.equal(m.h.checkpoint().players.find((p) => p.id === 'p2').pose.lastSampleAt, null);
});

// ============================================================ 8. kit invariants through the engine
function wipeWorld(players = ['p0', 'p1', 'p2']) { // p0 hosts, p1 is the Striker, p2 wipes
  const m = mk({ players });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  return m;
}

test('replaying the +1000 heartbeat at +2000 cannot keep the wipe alive through +3000', () => {
  const m = wipeWorld();
  const { channelId } = m.cmd('p2', 'beginWipe');
  const ack = { channelId, commandId: 'wipe-ack' };
  m.adv(1000);
  const first = m.cmd('p2', 'holdAck', ack);
  assert.equal(first.ok, true);
  m.h.restore(m.h.checkpoint());
  m.adv(1000);
  assert.deepEqual(m.cmd('p2', 'holdAck', ack), { ...first, replayed: true });
  m.adv(1000);
  assert.equal(code(m.cmd('p2', 'finishWipe', { channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(failedFalls(m), 1);
  assert.equal(m.h.getPhase(), 'R3');
});

test('lease: only holdAck renews it; other accepted commands do not; 1499 ms survives, 1500 ms lapses', () => {
  const m = wipeWorld();
  const w = m.cmd('p2', 'beginWipe');
  m.adv(1000);
  m.cmd('p2', 'sidestep'); // any other command, accepted or refused, is never a heartbeat
  m.cmd('p0', 'skipBreather'); // unrelated command by another seat
  m.adv(499);
  assert.equal(m.me('p2').hold.id, w.channelId); // 1499 ms since begin: alive
  m.adv(1);
  assert.equal(m.me('p2').hold, null); // 1500 ms with no holdAck: lapsed
  assert.equal(failedFalls(m), 1);
  const ack = mk({ players: ['p0', 'p1', 'p2'] });
  ack.r3Calm(); ack.knockDown('p1'); ack.place('p2', 'mouth');
  const w2 = ack.cmd('p2', 'beginWipe');
  ack.adv(1499);
  assert.equal(ack.cmd('p2', 'holdAck', { channelId: w2.channelId }).ok, true);
  ack.adv(1499);
  assert.equal(ack.me('p2').hold.id, w2.channelId); // renewed from the ack, not from the begin
  assert.equal(code(ack.cmd('p2', 'holdAck', { channelId: 'hold-nope' })), 'STALE_CHANNEL');
});

test('one channel per actor (ALREADY_CHANNELLING) across board, wipe, strike, revive, throw and a second begin', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  m.tweak((cp) => { cp.barricade.hp = 10; const q = cp.players.find((p) => p.id === 'p0'); q.hp = 0; q.downed = true; q.nodeId = 'mouth'; });
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  for (const [type, f] of [['beginWipe'], ['beginBoard'], ['strike', { targetId: 'brute' }], ['revive', { targetId: 'p0' }], ['pickupItem', { itemId: 'throwable-1' }]]) {
    assert.equal(code(m.cmd('p2', type, f || {})), 'ALREADY_CHANNELLING', type);
  }
  // board then wipe / board again
  const b = mk({ players: ['p0', 'p1', 'p2'] });
  b.r3Calm(); b.tweak((cp) => { cp.barricade.hp = 10; });
  b.place('p2', 'spine');
  assert.equal(b.cmd('p2', 'beginBoard').ok, true);
  assert.equal(code(b.cmd('p2', 'beginBoard')), 'ALREADY_CHANNELLING');
  assert.equal(code(b.cmd('p2', 'beginWipe')), 'ALREADY_CHANNELLING');
  // revive then board
  const r = mk({ players: ['p0', 'p1', 'p2'] });
  r.r3Calm(); r.tweak((cp) => { cp.barricade.hp = 10; cp.players.find((p) => p.id === 'p0').hp = 0; cp.players.find((p) => p.id === 'p0').downed = true; });
  r.place('p2', 'spine'); r.place('p0', 'spine');
  assert.equal(r.cmd('p2', 'revive', { targetId: 'p0' }).ok, true);
  assert.equal(code(r.cmd('p2', 'beginBoard')), 'ALREADY_CHANNELLING');
  assert.equal(code(r.cmd('p2', 'revive', { targetId: 'p0' })), 'ALREADY_CHANNELLING');
});

test('finishWipe / finishBoard re-check generation and lease before confirming (a stale or lapsed hold never completes)', () => {
  const lapsed = wipeWorld();
  const w = lapsed.cmd('p2', 'beginWipe');
  lapsed.hold('p2', w.channelId, 3000);
  lapsed.tweak((cp) => { cp.holds[0].leaseExpiresAt = cp.vt; }); // the lease is spent at this instant
  const r = lapsed.cmd('p2', 'finishWipe', { channelId: w.channelId });
  assert.equal(code(r), 'NO_ACTIVE_HOLD');
  assert.equal(lapsed.h.getPhase(), 'R3');
  assert.equal(failedFalls(lapsed), 1);
  const stale = wipeWorld();
  const w2 = stale.cmd('p2', 'beginWipe');
  stale.hold('p2', w2.channelId, 3000);
  stale.tweak((cp) => { cp.holds[0].stopGeneration = cp.stopGeneration - 1; });
  assert.equal(code(stale.cmd('p2', 'finishWipe', { channelId: w2.channelId })), 'STALE_GENERATION');
  assert.equal(stale.h.getPhase(), 'R3');
  const board = mk({ players: ['p1'] });
  board.r3Calm(); board.tweak((cp) => { cp.barricade.hp = 0; }); board.place('p1', 'spine');
  const b = board.cmd('p1', 'beginBoard');
  board.hold('p1', b.channelId, 10000);
  board.tweak((cp) => { cp.holds[0].stopGeneration = cp.stopGeneration - 1; });
  assert.equal(code(board.cmd('p1', 'finishBoard', { channelId: b.channelId })), 'STALE_GENERATION');
  assert.equal(board.pub().barricade.hp, 0);
});

test('a restored expired board lease cannot be resurrected with a heartbeat at the same virtual instant', () => {
  const m = mk({ players: ['p1'] });
  m.r3Calm();
  m.place('p1', 'spine');
  m.tweak((cp) => { cp.barricade.hp = 10; });
  const { channelId } = m.cmd('p1', 'beginBoard');
  m.hold('p1', channelId, 10000);
  m.tweak((cp) => { cp.holds[0].leaseExpiresAt = cp.vt; });
  assert.equal(code(m.cmd('p1', 'holdAck', { channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(code(m.cmd('p1', 'finishBoard', { channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(m.pub().barricade.hp, 10);
  assert.equal(m.pub().barricade.repair, null);
});

test('allStop cancels EVERY hold through the kit (one hold-cancelled per hold, checkpoint holds empty), costs no failed fall, bumps the generation once', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  m.tweak((cp) => { cp.barricade.hp = 10; cp.players.find((p) => p.id === 'p0').nodeId = 'spine'; });
  assert.equal(m.cmd('p2', 'beginWipe').ok, true);
  assert.equal(m.cmd('p0', 'beginBoard').ok, true);
  assert.equal(m.h.checkpoint().holds.length, 2);
  const g = m.h.getStopGeneration();
  assert.equal(m.cmd('p0', 'allStop').ok, true);
  assert.equal(m.h.getStopGeneration(), g + 1);
  const cancelled = m.h.getLog().filter((e) => e.type === 'hold-cancelled');
  assert.equal(cancelled.length, 2);
  assert.deepEqual(cancelled.map((e) => e.reason), ['all-stop', 'all-stop']);
  assert.equal(m.h.checkpoint().holds.length, 0);
  assert.equal(failedFalls(m), 0);
  assert.equal(m.h.getStopGeneration(), g + 1);
});

test('allStop twice is idempotent; resume keeps the generation; stale-generation commands are refused', () => {
  const m = mk({ players: ['p0', 'p1'] });
  m.start();
  const g = m.h.getStopGeneration();
  assert.equal(m.h.dispatch('p0', { type: 'allStop', commandId: 'a1', stopGeneration: g }, m.now()).ok, true);
  const again = m.h.dispatch('p1', { type: 'allStop', commandId: 'a2', stopGeneration: g + 1 }, m.now());
  assert.equal(again.alreadyStopped, true);
  assert.equal(m.h.getStopGeneration(), g + 1);
  assert.equal(code(m.h.dispatch('p1', { type: 'resume', commandId: 'a3', stopGeneration: g + 1 }, m.now())), 'NOT_HOST');
  assert.equal(m.h.dispatch('p0', { type: 'resume', commandId: 'a4', stopGeneration: g + 1 }, m.now()).ok, true);
  assert.equal(m.h.getStopGeneration(), g + 1);
  assert.equal(code(m.h.dispatch('p0', { type: 'move', commandId: 'a5', stopGeneration: g, toNodeId: 'hall-fork' }, m.now())), 'STALE_GENERATION');
  assert.equal(code(m.h.dispatch('p0', { type: 'resume', commandId: 'a6', stopGeneration: g + 1 }, m.now())), 'NOT_STOPPED');
});

test('while stopped nothing advances; on resume tells come back at their FULL length and a fresh wipe fits only in the remaining window', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.tweak((cp) => { m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p0', nodeId: 'hall', inMs: 400 }); cp.players.find((p) => p.id === 'p0').nodeId = 'hall'; });
  const hp = m.hpOf('p0');
  m.cmd('p0', 'allStop');
  m.adv(60000); // a long freeze
  assert.equal(m.hpOf('p0'), hp);
  const before = m.pub().brute.fall.remainingMs;
  m.cmd('p0', 'resume');
  assert.equal(m.pub().attacks.find((a) => a.kind === 'shambler').hitInMs, 1000); // full tell again
  assert.equal(m.pub().brute.fall.remainingMs, before);
  m.place('p2', 'mouth');
  assert.equal(m.cmd('p2', 'beginWipe').ok, before > 3000);
});

test('three host-targeted tells survive either ordering of ALL-STOP and host drop', () => {
  for (const stopFirst of [true, false]) {
    const m = mk();
    m.start();
    m.adv(6500);
    const before = m.pub().attacks;
    assert.equal(before.length, 3);
    assert.ok(before.every((a) => a.targetId === 'p1' && a.hitInMs === 500));
    if (stopFirst) assert.equal(m.cmd('p2', 'allStop').ok, true);
    m.h.setConnected('p1', false);
    if (!stopFirst) assert.equal(m.cmd('p2', 'allStop').ok, true);
    m.h.setConnected('p1', true);
    assert.equal(m.cmd('p1', 'resume').ok, true);
    const after = m.pub().attacks;
    assert.deepEqual(after.map((a) => a.id), before.map((a) => a.id));
    assert.ok(after.every((a) => a.targetId === 'p1' && a.hitInMs === 1000));
    m.adv(999);
    assert.equal(m.hpOf('p1'), 100);
    m.adv(1);
    assert.equal(m.hpOf('p1'), 70);
  }
});

test('host drop freezes the whole match: no spawns, moves, falls or verdicts; commands are HOST_PAUSED; a wipe hold survives and the host return thaws it', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  m.hold('p2', w.channelId, 1000);
  const fallBefore = m.pub().brute.fall.remainingMs;
  m.h.setConnected('p0', false, m.now());
  assert.equal(m.h.isHostPaused(), true);
  m.adv(120000);
  assert.equal(m.h.getPhase(), 'R3');
  assert.equal(m.pub().brute.fall.remainingMs, fallBefore);
  assert.equal(failedFalls(m), 0);
  assert.equal(code(m.cmd('p2', 'move', { toNodeId: 'spine' })), 'HOST_PAUSED');
  assert.equal(m.me('p2').hold.id, w.channelId); // the hold is kept
  m.h.setConnected('p0', true, m.now());
  assert.equal(m.h.isHostPaused(), false);
  assert.equal(m.cmd('p2', 'holdAck', { channelId: w.channelId }).ok, true);
});

test('tracking loss through the direct API invalidates the Striker immediately, even on same-time recovery', () => {
  const run = (pieces) => {
    const m = wipeWorld();
    const { channelId } = m.cmd('p2', 'beginWipe');
    m.hold('p2', channelId, 1000);
    const lostAt = m.h.getNow();
    m.h.setTrackingState('p1', 'lost', m.now());
    assert.equal(failedFalls(m), 1);
    assert.equal(m.me('p2').hold, null);
    assert.equal(m.h.getLog().find((e) => e.type === 'brute-recovered').t, lostAt);
    for (const dt of pieces) m.adv(dt);
    m.h.setTrackingState('p1', 'tracking', m.now());
    assert.equal(code(m.cmd('p2', 'finishWipe', { channelId })), 'NO_ACTIVE_HOLD');
    return m.h.checkpoint();
  };
  run([]);
  assert.deepEqual(run([1000]), run([1, 999]));
  const m = wipeWorld();
  m.tweak((cp) => { cp.brute.failedFalls = 2; });
  assert.equal(m.cmd('p2', 'beginWipe').ok, true);
  m.h.setTrackingState('p2', 'limited');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'BRUTE_RECOVERED_X3');
  assert.equal(code(m.cmd('p0', 'allStop')), 'HAUNT_OVER');
});

test('a broken Striker or wiper during the host pause settles once on reconnect or promotion', () => {
  for (const promote of [false, true]) for (const id of ['p1', 'p2']) for (const tracking of [false, true]) {
    const m = wipeWorld();
    const { channelId } = m.cmd('p2', 'beginWipe');
    m.hold('p2', channelId, 1000);
    m.h.setConnected('p0', false);
    if (tracking) {
      m.h.setTrackingState(id, 'lost');
      m.h.setTrackingState(id, 'tracking');
    } else {
      m.h.setConnected(id, false);
      m.h.setConnected(id, true);
    }
    m.adv(60000);
    assert.equal(failedFalls(m), 0);
    assert.equal(m.pub().brute.state, 'fallen');
    m.h.restore(m.h.checkpoint());
    if (promote) m.h.expireSeat('p0');
    else m.h.setConnected('p0', true);
    assert.equal(m.h.isHostPaused(), false);
    assert.equal(failedFalls(m), 1);
    assert.equal(m.me('p2').hold, null);
    assert.equal(code(m.cmd('p2', 'finishWipe', { channelId })), 'NO_ACTIVE_HOLD');
    m.adv(12000);
    assert.equal(failedFalls(m), 1);
  }
});

test('ALL-STOP during host freeze preserves a prior wipe interruption through restore', () => {
  for (const interrupted of [false, true]) {
    const m = wipeWorld();
    for (let i = 0; i < 2; i += 1) {
      m.adv(12000);
      m.knockDown('p1');
    }
    assert.equal(failedFalls(m), 2);
    assert.equal(m.cmd('p2', 'beginWipe').ok, true);
    m.h.setConnected('p0', false);
    if (interrupted) {
      m.h.setConnected('p1', false);
      m.h.setConnected('p1', true);
    }
    assert.equal(m.cmd('p2', 'allStop').ok, true);
    m.h.restore(m.h.checkpoint());
    m.h.setConnected('p0', true);
    assert.equal(failedFalls(m), 2);
    assert.equal(m.cmd('p0', 'resume').ok, true);
    assert.equal(failedFalls(m), interrupted ? 3 : 2);
    assert.equal(m.h.getPhase(), interrupted ? 'FAILED' : 'R3');
    assert.equal(m.pub().brute.outcome, interrupted ? 'BRUTE_RECOVERED_X3' : null);
    assert.equal(m.me('p2').hold, null);
    if (interrupted) {
      m.adv(12000);
      assert.equal(logTypes(m).filter((type) => type === 'brute-recovered').length, 3);
    }
  }
});

test('a third wipe cancelled at the grace boundary fails even when expireSeats is delayed', () => {
  const m = mk({ players: ['p0', 'p1', 'p2', 'p3'] });
  m.r3Calm();
  m.h.setConnected('p3', false, m.now());
  for (let i = 0; i < 2; i += 1) {
    m.knockDown('p1');
    m.adv(12000);
    m.calm();
  }
  assert.equal(failedFalls(m), 2);
  m.adv(29999);
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const { channelId } = m.cmd('p2', 'beginWipe');
  assert.ok(channelId);
  m.adv(1);
  assert.equal(m.h.checkpoint().players.find((p) => p.id === 'p3').goneMs, 60000);
  assert.equal(m.cmd('p2', 'cancel', { channelId }).cancelled, true);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().brute.outcome, 'BRUTE_RECOVERED_X3');
  assert.equal(m.cmd('p1', 'strike', { targetId: 'brute' }).ok, false);
  assert.equal(m.cmd('p2', 'finishWipe', { channelId }).ok, false);
  assert.equal(logTypes(m).filter((type) => type === 'brute-fallen').length, 3);
  assert.equal(logTypes(m).includes('brute-laid-to-rest'), false);
});

test('R1 expiry at the first shambler tell suppresses new attacks, but never earlier movement or due hits', () => {
  function run(expireAt, timeoutAt) {
    const m = mk();
    m.start();
    if (timeoutAt) m.tweak((cp) => { cp.round.endsAt = cp.vt + timeoutAt; });
    m.h.setConnected('p2', false, m.now());
    m.h.expireSeats(['p2'], m.now() + expireAt);
    assert.equal(m.pub().outcome, timeoutAt ? 'ROUND_TIME_UP' : 'INSUFFICIENT_ROSTER');
    const log = m.h.getLog();
    assert.ok(log.some((e) => e.type === 'enemy-moved' && e.t === 4000));
    return log;
  }
  assert.equal(run(6000).some((e) => e.type === 'attack-started'), false);
  assert.equal(run(6000, 6000).some((e) => e.type === 'attack-started'), false);
  assert.ok(run(6001).some((e) => e.type === 'attack-started' && e.t === 6000));
  assert.ok(run(7000).some((e) => e.type === 'attack-resolved' && e.t === 7000 && e.outcome === 'hit'));
});

test('R1 at the full 60s grace boundary defers tells until the roster survives reconciliation', () => {
  for (const survivors of [['p1'], ['p1', 'p2']]) {
    const m = mk({ players: [...survivors, 'gone'] });
    m.start();
    m.h.setConnected('gone', false);
    // The phones regain tracking in time for the 60s attack, without taking earlier hits.
    for (const id of survivors) m.h.setTrackingState(id, 'lost');
    m.adv(59000);
    for (const id of survivors) m.h.setTrackingState(id, 'tracking');
    m.adv(1000);
    assert.deepEqual(m.pub().attacks, []);
    assert.equal(m.h.expireSeat('gone', m.now()).expired, true);
    if (survivors.length === 1) {
      assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
      assert.ok(!logTypes(m).includes('attack-started'));
      continue;
    }
    const tells = m.pub().attacks;
    assert.ok(tells.length > 0);
    assert.ok(tells.every((a) => survivors.includes(a.targetId) && a.hitInMs === B.SHAMBLER_TELL_MS));
    m.cmd('p1', 'cancel');
    assert.equal(logTypes(m).filter((t) => t === 'attack-started').length, tells.length);
    m.adv(B.SHAMBLER_TELL_MS);
    assert.equal(logTypes(m).filter((t) => t === 'attack-resolved').length, tells.length);
  }
});

test('R3 delayed reconciliation defers refill and swing without consuming the windup', () => {
  for (const players of [['p1', 'p2'], ['p1', 'p2', 'p3']]) {
    const m = mk({ players });
    m.r3Calm();
    const gone = players.at(-1);
    m.h.setConnected(gone, false);
    m.adv(59000);
    m.tweak((cp) => {
      cp.round.nextRefillAt = cp.vt + 1000;
      cp.brute.cycleAt = cp.vt + 1000 + B.BRUTE_WINDUP_MS;
    });
    const before = m.h.getLog().length;
    m.adv(3000); // The original impact instant passes while waiting for seat removal.
    assert.equal(m.pub().brute.windup, null);
    assert.equal(m.pub().enemies.length, 0);
    m.h.expireSeat(gone, m.now());
    if (players.length === 2) {
      assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
      assert.ok(!m.h.getLog().slice(before).some((e) => ['enemy-spawned', 'attack-started'].includes(e.type)));
    } else {
      assert.equal(m.pub().enemies.length, players.length);
      assert.equal(m.pub().brute.windup.hitInMs, B.BRUTE_WINDUP_MS);
      m.adv(B.BRUTE_WINDUP_MS - 1);
      assert.equal(m.pub().barricade.hp, 50);
      m.adv(1);
      assert.equal(m.pub().barricade.hp, 30);
    }
  }
});

test('Chain Tag stays private during expiry and never shortens a warning to fit a late decision', () => {
  for (const delay of [0, 1]) {
    const m = chainWorld();
    m.adv(1000);
    m.h.setConnected('p3', false);
    m.tweak((cp) => { cp.players.find((p) => p.id === 'p3').goneMs = 56000; });
    m.adv(4000 + delay);
    assert.equal(m.pub().tags[0].targetId, undefined);
    assert.deepEqual(m.pub().attacks, []);
    m.h.expireSeat('p3', m.now());
    if (!delay) assert.equal(m.pub().attacks[0].hitInMs, B.CHAIN_TELL_MS);
    else assert.equal(m.pub().tags[0].targetId, undefined);
    m.adv(1000 - delay);
    assert.deepEqual(m.pub().tags, []);
    assert.equal(m.hpOf('p2'), delay ? 100 : 100 - B.CHAIN_DAMAGE);
  }
});

test('sabotage already announced resolves before roster loss, but no new tell starts at the expiry instant', () => {
  const m = mk();
  m.r3Calm();
  m.tweak((cp) => m.mkShambler(cp, 1, 'spine', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }));
  m.knockDown('p1');
  assert.equal(m.pub().attacks[0].kind, 'sabotage');
  m.h.setConnected('p2', false);
  m.h.expireSeat('p2', m.now() + B.SABOTAGE_CHECK_MS);
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(m.pub().barricade.hp, 50 - B.SABOTAGE_DAMAGE);
  assert.equal(m.h.getLog().filter((e) => e.type === 'attack-started' && e.kind === 'sabotage').length, 1);
});

test('an empty roster freezes every R3 deadline, including the next Brute swing', () => {
  const m = mk();
  m.toR3();
  for (const id of m.ids) m.h.setConnected(id, false);
  assert.equal(m.h.expireSeats(m.ids).expired, true);
  const before = m.h.getSnapshot();
  assert.equal(before.players.length, 0);
  m.adv(300000);
  assert.deepEqual(m.h.getSnapshot(), before);
});

test('losing a multiplayer seat in a breather settles on timed entry before the first R2 tick', () => {
  function run(pieces) {
    const m = mk();
    m.start(); m.killAll();
    m.h.setConnected('p2', false);
    m.h.expireSeat('p2');
    for (const dt of pieces) m.adv(dt);
    assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
    assert.equal(m.h.getLog().find((e) => e.type === 'failed').t, 0);
    return m.h.checkpoint();
  }
  assert.deepEqual(run([51000]), run([45000, 1, 5999]));
});

test('batch expireSeats is order independent (host + wipe holder + Striker), one promotion, one judgement', () => {
  const run = (order) => {
    const m = mk({ players: ['p0', 'p1', 'p2', 'p3'], seed: 7 });
    m.r3Calm();
    m.knockDown('p1');
    m.place('p2', 'mouth');
    const w = m.cmd('p2', 'beginWipe');
    m.hold('p2', w.channelId, 500);
    for (const id of ['p0', 'p1', 'p2']) m.h.setConnected(id, false, m.now());
    m.h.expireSeats(order, m.now());
    return { cp: JSON.stringify(m.h.checkpoint()), snap: JSON.stringify(m.snap('p3')), phase: m.h.getPhase(), host: m.h.getHost() };
  };
  const a = run(['p0', 'p1', 'p2']);
  const b = run(['p2', 'p0', 'p1']);
  const c = run(['p1', 'p2', 'p0']);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a.host, 'p3');
});

test('PREP seat expiry rebuilds a fresh lobby: fresh nonce, empty replay cache, an empty lobby is allowed', () => {
  const m = mk({ players: ['p0', 'p1'] });
  m.begin();
  assert.equal(m.h.getPhase(), 'PREP');
  const nonce = m.h.checkpoint().opts.matchNonce;
  m.h.setConnected('p1', false, m.now());
  m.h.expireSeats(['p1'], m.now());
  assert.equal(m.h.getPhase(), 'LOBBY');
  const cp = m.h.checkpoint();
  assert.notEqual(cp.opts.matchNonce, nonce);
  assert.equal(cp.players.length, 1);
  assert.equal(m.cmd('p0', 'begin').ok, true); // the old begin commandId space is gone: a fresh lobby can begin again
  m.h.setConnected('p0', false, m.now());
  m.h.expireSeats(['p0'], m.now());
  assert.equal(m.h.getPhase(), 'LOBBY');
  assert.equal(m.h.checkpoint().players.length, 0);
});

test('dispatch and command echo IDs only to the sender on success, error and replay', () => {
  const m = mk();
  m.start();
  for (const [type, fields, expected] of [
    ['pickupItem', { itemId: 'throwable-1' }, null],
    ['sidestep', {}, 'NO_CHARGE'],
  ]) {
    const commandId = 'private-request-' + type;
    const cmd = { type, ...fields, commandId, stopGeneration: 0 };
    const first = m.h.dispatch('p1', cmd, m.now());
    assert.equal(first.ok, expected === null);
    assert.equal(code(first), expected);
    assert.equal(first.commandId, commandId);
    assert.deepEqual(m.h.command('p1', cmd, m.now()), { ...first, replayed: true });
    assert.ok(!JSON.stringify([m.snap('p1'), m.snap('p2'), m.h.getSnapshot(), m.h.getLog()]).includes(commandId));
  }
  const stale = m.cmd('p1', 'cancel', { commandId: 'old-generation', stopGeneration: 9 });
  assert.equal(code(stale), 'STALE_GENERATION');
  assert.equal(stale.commandId, 'old-generation');
  assert.equal(Object.hasOwn(m.h.dispatch('p1', null, m.now()), 'commandId'), false);
});

test('replay: the same (player, commandId) returns the cached result and never re-executes', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  m.place('p1', 'hall');
  const cmd = { type: 'pickupItem', commandId: 'same', stopGeneration: 0, itemId: 'throwable-1' };
  const a = m.h.dispatch('p1', cmd, m.now());
  const b = m.h.dispatch('p1', cmd, m.now());
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.deepEqual(Object.assign({}, b, { replayed: undefined }), Object.assign({}, a, { replayed: undefined })); // the same cached answer
  assert.equal(m.me('p1').inventory.length, 1); // taken once
  const other = m.h.dispatch('p2', Object.assign({}, cmd), m.now());
  assert.notEqual(other, a); // another seat is a different tuple key: it executes on its own
});

test('restore(cp, realNow) and checkpoint constructor rebase downtime without spending the wipe lease or fall', () => {
  const m = wipeWorld();
  const { channelId } = m.cmd('p2', 'beginWipe');
  m.hold('p2', channelId, 1000);
  const cp = m.h.checkpoint();
  const startAt = cp.lastReal + 60000;
  for (const h of [
    B.createBruteHaunt({ roomId: cp.opts.roomId }).restore(cp, startAt),
    B.createBruteHaunt({ roomId: cp.opts.roomId, checkpoint: cp, startAt }),
  ]) {
    h.advanceTo(startAt);
    assert.equal(h.getNow(), cp.vt);
    assert.equal(h.getSnapshot('p2').you.hold.id, channelId);
    assert.equal(h.getSnapshot('p2').haunt.brute.failedFalls, 0);
    for (let t = 500; t <= 2000; t += 500) {
      assert.equal(h.command('p2', { type: 'holdAck', channelId, commandId: 'rebased-' + t, stopGeneration: 0 }, startAt + t).ok, true);
    }
    assert.equal(h.command('p2', { type: 'finishWipe', channelId, commandId: 'rebased-finish', stopGeneration: 0 }, startAt + 2000).outcome, 'BRUTE_LAID_TO_REST');
  }
});

test('checkpoint/restore round trip mid-R3 mid-wipe: JSON string input, identical continuation', () => {
  const build = () => {
    const m = wipeWorld();
    const w = m.cmd('p2', 'beginWipe');
    m.hold('p2', w.channelId, 1500);
    return { m, w };
  };
  const { m: a, w } = build();
  const { m: b } = build();
  const cp = JSON.stringify(a.h.checkpoint());
  const restored = B.createBruteHaunt({ roomId: 'minotaur-room-a', seed: 42, startAt: 1000, matchNonce: 11 });
  restored.restore(cp); // a JSON string is accepted
  assert.equal(JSON.stringify(restored.checkpoint()), cp);
  const t0 = a.now();
  a.hold('p2', w.channelId, 1500);
  b.hold('p2', w.channelId, 1500);
  let t = t0;
  for (let i = 0; i < 3; i += 1) { t += 500; restored.advanceTo(t); assert.equal(restored.dispatch('p2', { type: 'holdAck', commandId: `r${i}`, stopGeneration: 0, channelId: w.channelId }, t).ok, true); }
  const done = restored.dispatch('p2', { type: 'finishWipe', commandId: 'rf', stopGeneration: 0, channelId: w.channelId }, t);
  assert.equal(done.outcome, 'BRUTE_LAID_TO_REST');
  assert.equal(a.cmd('p2', 'finishWipe', { channelId: w.channelId }).outcome, 'BRUTE_LAID_TO_REST');
  assert.equal(b.cmd('p2', 'finishWipe', { channelId: w.channelId }).outcome, 'BRUTE_LAID_TO_REST');
  assert.deepEqual(restored.getSnapshot('p2').haunt, a.snap('p2').haunt);
});

test('checkpoint is a deep clone: it does not change when the engine keeps running, and editing it does not touch the engine', () => {
  const m = wipeWorld();
  const w = m.cmd('p2', 'beginWipe');
  const cp = m.h.checkpoint();
  const frozen = JSON.stringify(cp);
  m.hold('p2', w.channelId, 1500);
  m.cmd('p1', 'strike', { targetId: 'brute' });
  m.adv(8000);
  assert.equal(JSON.stringify(cp), frozen);
  const live = JSON.stringify(m.h.checkpoint());
  cp.holds.length = 0; cp.players[0].hp = 1; cp.log.length = 0; cp.brute.hp = 5;
  assert.equal(JSON.stringify(m.h.checkpoint()), live);
});

test('per-seat state is never shared: after restore, mutating one seat leaves every other seat alone', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.start();
  const cp = m.h.checkpoint();
  for (const p of cp.players) assert.ok(p.pose && typeof p.pose === 'object');
  assert.equal(new Set(cp.players.map((p) => p.pose)).size, 3);
  m.h.restore(JSON.stringify(m.h.checkpoint()));
  m.h.reportPose('p1', { still: true }, m.now());
  const after = m.h.checkpoint();
  assert.notEqual(after.players[0].pose.lastSampleAt, null);
  assert.equal(after.players[1].pose.lastSampleAt, null);
  assert.equal(after.players[2].pose.lastSampleAt, null);
  const light = B.createBruteHaunt({ roomId: 'minotaur-room-a', seed: 1, startAt: 0 });
  light.addPlayer({ id: 'a', name: 'A' }); light.addPlayer({ id: 'b', name: 'B' });
  const raw = light.checkpoint();
  delete raw.players[0].pose; delete raw.players[1].pose; // an older checkpoint without pose objects
  light.restore(raw);
  light.reportPose('a', { still: true }, 0);
  assert.equal(light.checkpoint().players[1].pose.lastSampleAt, null);
});

test('simultaneous lapses are cancelled in priority order: wipe before board, then by player id, then hold id', () => {
  const m = mk({ players: ['p0', 'p1', 'p2', 'p3'] });
  m.r3Calm();
  m.knockDown('p1');
  m.tweak((cp) => { cp.barricade.hp = 10; });
  m.place('p2', 'mouth');
  m.place('p3', 'spine');
  assert.equal(m.cmd('p3', 'beginBoard').ok, true);
  assert.equal(m.cmd('p2', 'beginWipe').ok, true);
  m.adv(1500); // both leases lapse at the same instant
  const lapses = m.h.getLog().filter((e) => e.type === 'hold-cancelled');
  assert.deepEqual(lapses.map((e) => e.kind), ['wipe', 'board']);
  assert.equal(failedFalls(m), 1);
});

// ============================================================ 9. roster, judge, revive, tracking
test('PARTY_WIPED: every hero downed -> FAILED, checked before everything else', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { for (const p of cp.players) { p.hp = 0; p.downed = true; } });
  m.cmd('p1', 'cancel');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_WIPED');
});

test('INSUFFICIENT_ROSTER: a multiplayer party that drops below two seated heroes fails; a solo run never does', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  for (const id of ['p1', 'p2']) m.h.setConnected(id, false, m.now());
  m.h.expireSeats(['p1', 'p2'], m.now());
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
  const solo = mk({ players: ['p1'] });
  solo.r3Calm();
  solo.adv(100000);
  assert.equal(solo.h.getPhase(), 'R3');
  assert.equal(solo.pub().brute.maxHp, 100);
});

test('a disconnect never changes the solo flag, boss HP or the spawn budget', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  const before = JSON.stringify([m.pub().soloHard, m.pub().brute.maxHp, m.h.checkpoint().run]);
  m.h.setConnected('p2', false, m.now());
  assert.equal(JSON.stringify([m.pub().soloHard, m.pub().brute.maxHp, m.h.checkpoint().run]), before);
});

test('PARTY_WIPED wins over INSUFFICIENT_ROSTER when both are true', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.tweak((cp) => { cp.players.find((p) => p.id === 'p0').hp = 0; cp.players.find((p) => p.id === 'p0').downed = true; });
  for (const id of ['p1', 'p2']) m.h.setConnected(id, false, m.now());
  m.h.expireSeats(['p1', 'p2'], m.now());
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'PARTY_WIPED');
});

test('a roster change made while stopped is judged on resume, once', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.cmd('p0', 'allStop');
  for (const id of ['p1', 'p2']) m.h.setConnected(id, false, m.now());
  m.h.expireSeats(['p1', 'p2'], m.now());
  assert.equal(m.h.getPhase(), 'STOPPED');
  m.cmd('p0', 'resume');
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.pub().outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(m.h.getLog().filter((e) => e.type === 'failed').length, 1);
});

test('revive: 3000 ms beside a downed hero gives 50 HP and sanity 0; concurrent revivers; cancelRevive; the reviver being hit cancels', () => {
  const setup = () => {
    const m = mk({ players: ['p1', 'p2', 'p3'] });
    m.r3Calm();
    m.tweak((cp) => { const d = cp.players.find((p) => p.id === 'p3'); d.hp = 0; d.downed = true; d.nodeId = 'hall'; cp.players.find((p) => p.id === 'p1').nodeId = 'hall'; cp.players.find((p) => p.id === 'p2').nodeId = 'hall-fork'; });
    return m;
  };
  const m = setup();
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  assert.equal(m.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(m.cmd('p2', 'revive', { targetId: 'p3' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(m.cmd('p2', 'cancelRevive').ok, true);
  m.adv(2999);
  assert.equal(m.me('p3').downed, true);
  m.adv(1);
  assert.equal(m.me('p3').downed, false);
  assert.equal(m.hpOf('p3'), 50);
  const c = setup();
  c.cmd('p1', 'revive', { targetId: 'p3' });
  assert.equal(c.cmd('p1', 'cancelRevive').ok, true);
  c.adv(5000);
  assert.equal(c.me('p3').downed, true);
  const hit = setup();
  hit.cmd('p1', 'revive', { targetId: 'p3' });
  hit.adv(500);
  hit.tweak((cp) => { craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p1', nodeId: 'hall', inMs: 100 }); m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); });
  hit.adv(100);
  hit.adv(5000);
  assert.equal(hit.me('p3').downed, true); // the damaged reviver's channel was cancelled
});

test('revive range is one hop only', () => {
  const m = mk({ players: ['p1', 'p2', 'p3'] });
  m.r3Calm();
  m.tweak((cp) => { const d = cp.players.find((p) => p.id === 'p3'); d.hp = 0; d.downed = true; d.nodeId = 'hall'; cp.players.find((p) => p.id === 'p1').nodeId = 'mouth'; });
  assert.equal(code(m.cmd('p1', 'revive', { targetId: 'p3' })), 'WRONG_NODE');
});

test('tracking loss cancels a wipe hold (one recovery); after the 2500 ms delay a tracking-lost hero is immune and tells on them drop', () => {
  const m = mk({ players: ['p0', 'p1', 'p2'] });
  m.r3Calm();
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const w = m.cmd('p2', 'beginWipe');
  m.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(m.me('p2').hold, null);
  assert.equal(failedFalls(m), 1);
  const hp = m.hpOf('p2');
  m.tweak((cp) => { m.mkShambler(cp, 1, 'mouth', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p2', nodeId: 'mouth', inMs: 2600 }); });
  m.adv(2499);
  assert.equal(m.me('p2').trackingImmune, false);
  m.adv(1);
  assert.equal(m.me('p2').trackingImmune, true);
  assert.equal(m.pub().attacks.length, 0); // the tell on the immune hero was dropped
  m.adv(500);
  assert.equal(m.hpOf('p2'), hp);
  assert.equal(w.ok, true);
  assert.equal(m.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(m.me('p2').trackingImmune, false);
});

test('a damaging hit strictly before the anti-cheat delay resolves still lands (hit at +2499 hurts, hit at +2500 is blocked)', () => {
  const run = (inMs) => {
    const m = mk({ players: ['p1', 'p2'] });
    m.r3Calm();
    m.place('p1', 'hall');
    m.cmd('p1', 'trackingState', { state: 'lost' });
    m.tweak((cp) => { m.mkShambler(cp, 1, 'hall', { nextMoveAt: cp.vt + 1e9, nextAttackAt: cp.vt + 1e9 }); craftTell(cp, { kind: 'shambler', sourceId: 'shambler-001', targetId: 'p1', nodeId: 'hall', inMs }); });
    m.adv(3000);
    return m.hpOf('p1');
  };
  assert.equal(run(2499), 90);
  assert.equal(run(2500), 100);
});

// ============================================================ 10. privacy per viewer
function privateWipe() {
  const m = wipeWorld();
  const w = m.cmd('p2', 'beginWipe');
  assert.equal(w.ok, true);
  for (const toNodeId of ['hall-fork', 'hall']) assert.equal(m.cmd('p1', 'move', { toNodeId }).ok, true);
  assert.equal(m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' }).ok, true);
  assert.deepEqual(m.me('p1').inventory, ['throwable-1']);
  return { m, w };
}

test('privacy: only the owner sees their own inventory, meters and active hold', () => {
  const { m, w } = privateWipe();
  const viewer = m.snap('p0');
  assert.equal(viewer.you.hp, 100);
  assert.equal(viewer.you.hold, null);
  assert.deepEqual(viewer.you.inventory, []);
  assert.equal(m.me('p2').hold.id, w.channelId);
  assert.ok(m.h.getDirectorSnapshot().director.noise.length > 0);
  for (const s of [viewer, m.h.getSnapshot(), m.h.getSnapshot('unknown')]) {
    for (const p of s.players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles']);
    const publicText = JSON.stringify({ ...s, you: null });
    for (const bad of ['matchNonce', 'nonce', 'noise', 'ping', 'leaseExpiresAt', 'lease', 'seed', w.channelId, 'throwable-']) {
      assert.equal(publicText.includes(bad), false, bad);
    }
    assert.equal(JSON.stringify(s).includes('throwable-1'), false);
  }
});

test('privacy: the public log drops channel / item / command / hold ids while the private log keeps them', () => {
  const { m, w } = privateWipe();
  assert.equal(m.cmd('p2', 'cancel', { channelId: w.channelId }).cancelled, true);
  for (const rows of [m.h.getLog(), m.h.getRecentLog(), m.h.checkpoint().log]) {
    const pub = JSON.stringify(rows);
    assert.ok(rows.some((e) => e.type === 'hold-cancelled'));
    for (const bad of ['channelId', 'itemId', 'commandId', 'holdId', w.channelId, 'throwable-1']) assert.equal(pub.includes(bad), false, bad);
  }
  const cancellation = m.h.checkpoint().privateLog.find((e) => e.type === 'hold-cancelled');
  assert.equal(cancellation.channelId, w.channelId);
});

test('privacy: identical unauthorized payloads and errors for different carried vs consumed items, private meters and nonce', () => {
  function run(spent, seed, matchNonce) {
    const m = mk({ players: ['p0', 'p1', 'p2', 'p3'], seed, matchNonce });
    m.begin();
    for (const itemId of ['throwable-1', 'throwable-2']) assert.equal(m.cmd('p2', 'pickupItem', { itemId }).ok, true);
    assert.equal(m.cmd('p0', 'start').ok, true);
    assert.equal(m.cmd('p2', 'useItem', { itemId: spent, targetId: 'shambler-001' }).ok, true);
    m.tweak((cp) => {
      const secret = cp.players.find((p) => p.id === 'p2');
      secret.hp = seed;
      secret.sanity = 100 - seed;
    });
    m.h.reportPose('p2', { still: seed > 50 }, m.now());
    const own = m.me('p2');
    assert.equal(own.inventory.length, 1);
    assert.ok(!own.inventory.includes(spent));
    assert.equal(own.hp, seed);
    const trace = [];
    const sample = () => {
      const tries = ['pickupItem', 'dropItem', 'useItem'].map((type) => m.cmd('p1', type, { itemId: 'throwable-1', targetId: 'shambler-001' }));
      assert.equal(code(tries[0]), 'ITEM_UNAVAILABLE');
      assert.equal(code(tries[1]), 'ITEM_NOT_CARRIED');
      assert.equal(code(tries[2]), 'ITEM_NOT_OWNED');
      trace.push(JSON.stringify({
        viewers: [null, 'spectator', 'p0', 'p1', 'p3'].map((pid) => m.h.getSnapshot(pid)),
        log: m.h.getLog(), recent: m.h.getRecentLog(), tries,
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
    return trace;
  }
  assert.deepEqual(run('throwable-1', 11, 1), run('throwable-2', 89, 12345));
});

// ============================================================ 11. clock: determinism, floors, clamp, chunk equivalence
test('a remote pickup probe is identical for staged, carried and unknown throwable ids', () => {
  const replies = ['throwable-1', 'throwable-2'].map((picked) => {
    const m = mk();
    m.begin();
    m.place('p1', 'corner-a');
    assert.equal(m.cmd('p2', 'pickupItem', { itemId: picked }).ok, true);
    const log = m.h.getLog().find((e) => e.type === 'item-picked-up');
    assert.equal(log.itemId, undefined);
    assert.equal(log.playerId, undefined);
    const reply = m.cmd('p1', 'pickupItem', { itemId: 'throwable-1' });
    assert.equal(code(reply), 'ITEM_UNAVAILABLE');
    const unknown = m.cmd('p1', 'pickupItem', { itemId: 'throwable-99' });
    assert.notEqual(unknown.commandId, reply.commandId);
    assert.deepEqual(unknown, { ...reply, commandId: unknown.commandId });
    return reply;
  });
  assert.deepEqual(replies[0], replies[1]);
});

test('determinism: two engines, same seed and nonce, same command script, identical snapshots and checkpoints', () => {
  const play = () => {
    const m = mk({ players: ['p0', 'p1', 'p2'], seed: 5, matchNonce: 77 });
    m.r3Calm();
    m.knockDown('p1');
    m.place('p2', 'mouth');
    const w = m.cmd('p2', 'beginWipe');
    m.hold('p2', w.channelId, 1000);
    m.cmd('p0', 'strike', { targetId: 'brute' });
    m.adv(20000);
    return [JSON.stringify(m.h.checkpoint()), JSON.stringify(m.snap('p1')), JSON.stringify(m.h.getLog())];
  };
  assert.deepEqual(play(), play());
});

test('fractional real-time inputs are floored to integer virtual ms everywhere (startAt, trackingImmunityDelayMs, advanceTo, dispatch)', () => {
  const h = B.createBruteHaunt({ roomId: 'minotaur-room-a', seed: 3, startAt: 1000.7, trackingImmunityDelayMs: 2500.9, matchNonce: 1 });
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

const { createMulberry32 } = require('./haunt-kit.js');
const EQUIV_N = Number(process.env.BRUTE_EQUIV_N) || 50;
const EQUIV_NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];

test(`chunked advance equals one big advance: ${EQUIV_N} seeded scripts (BRUTE_EQUIV_N raises it)`, () => {
  const kinds = new Set();
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const rng = createMulberry32(seed, 99);
    const slicer = createMulberry32(seed, 7);
    const mkRun = () => mk({ players: ['p0', 'p1', 'p2'], seed, matchNonce: seed * 31 });
    const A = mkRun(); const C = mkRun();
    for (const x of [A, C]) { x.toR3(); }
    if (seed % 2 === 0) { for (const x of [A, C]) x.tweak((cp) => { cp.brute.cycleAt = cp.vt + 1e9; for (const p of cp.players) p.hp = 400; }); }
    for (let step = 0; step < 40; step += 1) {
      const dt = 1 + rng.int(2500);
      A.adv(dt);
      let left = dt;
      while (left > 0) { const piece = Math.min(left, 1 + slicer.int(700)); C.adv(piece); left -= piece; }
      const pid = ['p0', 'p1', 'p2'][rng.int(3)];
      const pick = rng.int(9);
      const hold = A.snap(pid).you && A.snap(pid).you.hold;
      const to = EQUIV_NODES[rng.int(EQUIV_NODES.length)];
      const script = [
        ['move', { toNodeId: to }], ['strike', { targetId: 'brute' }], ['strike', { targetId: `shambler-${pad3(1 + rng.int(4))}` }],
        ['sidestep'], ['beginBoard'], ['beginWipe'], ['pickupItem', { itemId: `throwable-${1 + rng.int(3)}` }],
        [hold ? 'holdAck' : 'beginWipe', hold ? { channelId: hold.id } : {}], [hold && rng.int(2) ? 'finishWipe' : 'revive', hold ? { channelId: hold.id } : { targetId: 'p1' }],
      ][pick];
      const ra = A.cmd(pid, script[0], script[1] || {});
      const rc = C.cmd(pid, script[0], script[1] || {});
      assert.deepEqual(rc, ra, `seed ${seed} step ${step} ${script[0]}`);
      if (ra.ok) kinds.add(script[0]);
      if (['COMPLETE', 'FAILED'].includes(A.h.getPhase())) break;
    }
    assert.equal(JSON.stringify(C.h.checkpoint()), JSON.stringify(A.h.checkpoint()), `seed ${seed}`);
    assert.equal(JSON.stringify(C.h.getLog()), JSON.stringify(A.h.getLog()), `seed ${seed} log`);
  }
  assert.ok(kinds.size >= 4, `scripts only exercised ${Array.from(kinds)}`); // the property is not vacuous
});

// ============================================================ 12. remaining Wave 12 classes (2, 10, 14, 17)
test('class 2: abandoning a hold banks nothing: a fresh begin restarts the 3000 ms wipe and the 10000 ms board from zero', () => {
  const m = wipeWorld();
  const w = m.cmd('p2', 'beginWipe');
  m.hold('p2', w.channelId, 2500);
  assert.equal(m.cmd('p2', 'cancel', { channelId: w.channelId }).ok, true);
  assert.equal(m.pub().brute.fall, null); // the fall is spent with the abandoned wipe: nothing carries over
  assert.equal(failedFalls(m), 1);
  m.adv(1000);
  m.knockDown('p1');
  m.place('p2', 'mouth');
  const w2 = m.cmd('p2', 'beginWipe');
  assert.equal(w2.ok, true);
  assert.notEqual(w2.channelId, w.channelId);
  assert.equal(code(m.cmd('p2', 'finishWipe', { channelId: w2.channelId })), 'HOLD_TOO_SHORT');
  const b = mk({ players: ['p1'] });
  b.r3Calm(); b.tweak((cp) => { cp.barricade.hp = 0; }); b.place('p1', 'spine');
  const b1 = b.cmd('p1', 'beginBoard');
  b.hold('p1', b1.channelId, 9500);
  b.cmd('p1', 'cancel', { channelId: b1.channelId });
  const b2 = b.cmd('p1', 'beginBoard');
  assert.equal(code(b.cmd('p1', 'finishBoard', { channelId: b2.channelId })), 'HOLD_TOO_SHORT');
  assert.equal(b.pub().barricade.hp, 0);
});

test('class 10: replay keys never collide on string concatenation (a:b + c vs a + b:c are different commands)', () => {
  const m = mk({ players: ['p1', 'p2'] });
  m.start();
  const a = m.h.dispatch('p1', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now());
  const b = m.h.dispatch('p2', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now());
  assert.equal(a.replayed, undefined);
  assert.equal(b.replayed, undefined);
  const again = m.h.dispatch('p1', { type: 'sidestep', commandId: 'a:b', stopGeneration: 0 }, m.now());
  assert.equal(again.replayed, true);
});

test('class 14: while stopped, every gameplay command is refused and nothing moves; reading and resuming still work', () => {
  const m = mk({ players: ['p0', 'p1'] });
  m.r3Calm();
  m.cmd('p0', 'allStop');
  const before = JSON.stringify(m.h.checkpoint().players);
  for (const [t, f] of [['move', { toNodeId: 'spine' }], ['strike', { targetId: 'brute' }], ['sidestep', {}], ['beginBoard', {}], ['beginWipe', {}], ['pickupItem', { itemId: 'throwable-1' }], ['revive', { targetId: 'p1' }]]) {
    const r = m.cmd('p1', t, f);
    assert.equal(r.ok, false, t);
    assert.equal(code(r), 'STOPPED', t);
  }
  assert.equal(JSON.stringify(m.h.checkpoint().players), before);
  assert.ok(m.snap('p1').stop.stopped);
});

test('class 17: refusals contain only the error, sender command ID and optional replay marker', () => {
  const m = mk({ players: ['p0', 'p1'] });
  m.start();
  const refusals = [
    m.cmd('p1', 'begin'), m.cmd('p0', 'strike'), m.cmd('p0', 'strike', { targetId: 'brute' }), m.cmd('p0', 'beginWipe'), m.cmd('p0', 'finishWipe', { channelId: 'x' }),
    m.cmd('p0', 'holdAck', { channelId: 'x' }), m.cmd('p0', 'move', { toNodeId: 'yard' }), m.cmd('p0', 'nonsense'), m.cmd('p0', 'useItem', { itemId: 'throwable-1', targetId: 'p1' }),
    m.h.dispatch('p0', { type: 'move', toNodeId: 'hall' }, m.now()), m.h.dispatch('p0', null, m.now()), m.h.dispatch('ghost', { type: 'cancel', commandId: 'g', stopGeneration: 0 }, m.now()),
  ];
  for (const r of refusals) {
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(typeof r.error.code, 'string');
    assert.equal(typeof r.error.message, 'string');
    assert.deepEqual(Object.keys(r).sort().filter((k) => !['ok', 'error', 'commandId', 'replayed'].includes(k)), [], JSON.stringify(r));
  }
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
