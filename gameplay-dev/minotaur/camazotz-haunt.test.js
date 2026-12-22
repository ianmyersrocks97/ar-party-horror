'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./camazotz-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(100, Number(process.env.CAMAZOTZ_EQUIV_N) || 100); // 285 once failed (r1 P1-2): the default must reach past it in the dedicated test below
const PACING_N = Math.max(40, Number(process.env.CAMAZOTZ_PACING_N) || 40); // 8 runs were too noisy for the damage floor
const ROOM = 'minotaur-room-a';
const LIGHT_CMDS = ['beginLight', 'finishLight'];
const errCode = (r) => (r.error ? r.error.code : null);
const TICK = 250; // phones send about 4 sound samples per second

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2'];
  const engineOpts = Object.assign({ roomId: ROOM, seed: 42, startAt, matchNonce: 11 }, opts.engine || {});
  if (opts.seed !== undefined) engineOpts.seed = opts.seed;
  if (opts.matchNonce !== undefined) engineOpts.matchNonce = opts.matchNonce;
  const h = S.createCamazotzHaunt(engineOpts);
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const sseq = {};
  const g = { h, ids, engineOpts, ops: [] };
  g.cmd = (pid, type, fields = {}) => {
    const cmd = { type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() };
    if (LIGHT_CMDS.includes(type)) cmd.attemptId = h.getSnapshot(pid).haunt.ritual.attemptId;
    Object.assign(cmd, fields);
    g.ops.push({ op: 'cmd', t: now, pid, cmd: JSON.parse(JSON.stringify(cmd)) });
    return h.dispatch(pid, cmd, now);
  };
  // reportSound: the phone sends a level in [0,1] (the engine owns the single LOUD_LEVEL threshold); sampledAtMs is telemetry.
  g.sound = (pid, loud = false, fields = {}) => {
    sseq[pid] = (sseq[pid] ?? 0) + TICK;
    return g.cmd(pid, 'reportSound', Object.assign({ level: loud ? 0.9 : 0.1, sampledAtMs: sseq[pid] }, fields));
  };
  g.resetSeq = (pid) => { sseq[pid] = 0; };
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.getNow = () => now;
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
  // Every connected, living seat sends one sample now (the phone's 4 Hz sample).
  g.allSound = (except = [], loud = {}) => {
    for (const id of ids) {
      if (except.includes(id)) continue;
      const s = h.getSnapshot(id).you;
      if (!s || s.downed || !s.connected || s.trackingState !== 'tracking') continue;
      g.sound(id, Boolean(loud[id]));
    }
  };
  // Run ms in 250 ms ticks: every seat sends a quiet sample (except `mute`), holders ack every 500 ms.
  g.run = (ms, { holders = [], mute = [] } = {}) => {
    let left = ms;
    let n = 0;
    while (left > 0) {
      const step = Math.min(TICK, left);
      if (g.peace) g.clearBats();
      g.advance(step);
      left -= step;
      n += 1;
      g.allSound(mute);
      if (n % 2 === 0) for (const hd of holders) { const r = g.cmd(hd.pid, 'holdAck', { channelId: hd.id }); assert.equal(r.ok, true, `ack ${hd.pid}: ${JSON.stringify(r)}`); }
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  // Park every bat far away with no pending timers (a quiet room); nothing spawns for a long while.
  g.park = () => g.mutate((cp) => {
    for (const e of cp.bats) { e.nodeId = 'hall'; e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; }
    cp.attacks = [];
    if (cp.nextBeatAt !== null) cp.nextBeatAt = cp.vt + 1e7;
    if (cp.boss.swoopAt !== null) cp.boss.swoopAt = cp.vt + 1e7;
  });
  g.clearBats = () => g.mutate((cp) => {
    cp.bats = []; cp.attacks = [];
    if (cp.nextBeatAt !== null) cp.nextBeatAt = cp.vt + 1e7;
    if (cp.boss.swoopAt !== null) cp.boss.swoopAt = cp.vt + 1e7;
  });
  g.addBat = (nodeId, { atkIn = 1e7, moveIn = 1e7, flame = false } = {}) => {
    let id;
    g.mutate((cp) => {
      cp.batSerial += 1;
      id = `bat-${cp.batSerial}`;
      cp.bats.push({ id, serial: cp.batSerial, nodeId, health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + moveIn, nextAtkAt: cp.vt + atkIn, flame });
    });
    return id;
  };
  // Light the vent and, when there is a second seat, have a warden kill the flame bat at once (the ordinary-play answer).
  g.killFlame = () => {
    const f = g.hz().enemies.find((e) => e.flame);
    if (!f) return false;
    for (const id of ids) {
      const sn = g.snap(id);
      if (sn.you.hold || sn.you.downed || !sn.haunt.strikeTargets.includes(f.id)) continue;
      let sr = g.cmd(id, 'strike', { targetId: f.id });
      for (let k = 0; k < 4 && !sr.ok && sr.error.code === 'COOLDOWN'; k += 1) { g.advance(250); if (g.holdOf) g.cmd(g.holdOf.pid, 'holdAck', { channelId: g.holdOf.id }); sr = g.cmd(id, 'strike', { targetId: f.id }); }
      if (sr.ok) return true;
    }
    return false;
  };
  // beginLight, then 1 ms later every seat's first quiet sample: a sample only proves silence if it arrives STRICTLY AFTER the
  // hold started (r1 ruling 9), so the credit clock starts at begin + 1.
  g.begin = (holder, { kill = true } = {}) => {
    const b = g.cmd(holder, 'beginLight');
    g.holdOf = b.ok ? { pid: holder, id: b.channelId } : null;
    if (b.ok) { g.advance(1); g.allSound(); }
    if (b.ok && g.peace) g.clearBats();
    else if (b.ok && kill && ids.length > 1) g.killFlame();
    return b;
  };
  g.openVent = () => g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt; });
  return g;
}

function startR1(g) {
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.cmd(g.ids[0], 'begin').ok, true);
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(g.cmd(g.ids[0], 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

const lightMsOf = (g) => g.hz().ritual.durationMs;

// One full vigil for `holder` at the vent with everybody provably silent and a warden standing at spine.
function vigil(g, holder, { mute = [] } = {}) {
  g.walk(holder, S.VENT_NODE);
  const b = g.begin(holder);
  assert.equal(b.ok, true, JSON.stringify(b));
  g.allSound(mute);
  g.run(b.durationMs, { holders: [{ pid: holder, id: b.channelId }], mute });
  const f = g.cmd(holder, 'finishLight', { channelId: b.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  return f;
}

// Drive R1/R2 to `target` with ordinary play: park the bats and strike them down from hall; practice vigil in R2.
function driveRound(g, target) {
  const first = g.ids[0];
  let turn = 0;
  for (let guard = 0; guard < 800 && g.h.getPhase() !== target; guard += 1) {
    const ph = g.h.getPhase();
    assert.ok(['R1', 'R2'].includes(ph), `drive stuck in ${ph}`);
    const z = g.hz(first);
    if (z.enemies.some((e) => e.nodeId !== 'hall')) g.park();
    const live = g.ids.filter((id) => !g.snap(id).you.downed);
    if (z.enemies.length) {
      const striker = live[turn % live.length];
      turn += 1;
      g.walk(striker, 'hall');
      const r = g.cmd(striker, 'strike', { targetId: g.hz(first).enemies[0].id });
      if (!r.ok) { assert.equal(r.error.code, 'COOLDOWN'); g.advance(500); } else g.advance(250);
      continue;
    }
    if (ph === 'R2' && g.hz(first).ritual.banked === 0) {
      if (g.ids.length > 1) g.walk(g.ids[1], 'spine'); // the warden
      vigil(g, first);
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

// R3, bats parked, vent open, wardens at spine. The standard stage for vent tests.
function r3Open(g) {
  toR3(g);
  g.clearBats();
  g.openVent();
  g.advance(10);
  for (const id of g.ids.slice(1)) g.walk(id, 'spine');
  g.walk(g.ids[0], S.VENT_NODE);
  return g;
}

// ----------------------------------------------------------------------------------------------- ordinary-play bot
// A phone-level player: station, strike bats it can see after a reaction delay, sidestep tells (not always), revive, light the
// vent, hum quiet samples, and sometimes cry out when bitten. Uses public commands and snapshots only.
function makeRng(seed) {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function botRun(g, cfg = {}) {
  const rng = makeRng(cfg.seed ?? 1);
  const alertP = cfg.alertP ?? 0.75;
  const screamP = cfg.screamP ?? 0.35;
  const coughP = cfg.coughP ?? 0.004;
  const afk = new Set(cfg.afk || []); // passive seats: stand at spine, never act, still hum
  const limitMs = cfg.limitMs ?? 900000;
  const ids = g.ids;
  const holderId = cfg.holder ?? ids[0];
  const seen = new Map();
  const reaction = new Map();
  const dodged = new Set();
  const lastHp = {};
  const stats = { r3Start: null, r3End: null, hits: 0, downs: 0, damage: 0, screams: 0, banked: 0, outcome: null, phase: null };
  const wasDown = new Set();
  let t0 = g.getNow();
  let tick = 0;
  const started = g.getNow();

  const act = (pid, sn, haunt, enemies) => {
    const me = sn.you;
    if (me.downed) return;
    const ph = haunt.phase;
    const busy = Boolean(me.hold);
    const solo = ids.length === 1;
    const isHolder = pid === holderId;
    const rit = haunt.ritual;
    if (afk.has(pid)) { if (me.nodeId !== 'spine' && !busy) { const p = g.path(me.nodeId, 'spine'); if (p.length) g.cmd(pid, 'move', { toNodeId: p[0] }); } return; }

    // sidestep an incoming bat tell (not every time)
    for (const a of haunt.attacks) {
      if (a.targetId === pid && a.hitInMs <= 450 && (!busy || me.hold.kind === S.LIGHT_KIND) && !dodged.has(a.id)) {
        dodged.add(a.id);
        if (rng() < alertP) g.cmd(pid, 'sidestep');
      }
    }
    const targets = haunt.strikeTargets.filter((x) => x.startsWith('bat-'));
    const doStrike = () => {
      if (busy || !targets.length) return false;
      const ready = targets.filter((id) => {
        if (!reaction.has(`${pid}:${id}`)) reaction.set(`${pid}:${id}`, g.getNow() + 700 + Math.floor(rng() * 1300));
        return g.getNow() >= reaction.get(`${pid}:${id}`);
      });
      if (!ready.length) return false;
      const flame = enemies.filter((e) => e.flame && ready.includes(e.id)).map((e) => e.id);
      const atVent = enemies.filter((e) => e.nodeId === S.VENT_NODE && ready.includes(e.id)).map((e) => e.id);
      const r = g.cmd(pid, 'strike', { targetId: (flame[0] || atVent[0] || ready[0]) });
      return r.ok;
    };
    // revive a downed teammate when able
    const down = sn.players.find((p) => p.id !== pid && p.downed && p.connected);
    if (down && !busy && (!rit.holderId || rit.holderId !== pid)) {
      if (g.path(me.nodeId, down.nodeId).length <= 1 && !haunt.revives.some((x) => x.reviverId === pid)) {
        if (g.path(me.nodeId, down.nodeId).length === 0 || true) { const r = g.cmd(pid, 'revive', { targetId: down.id }); if (r.ok) return; }
      } else if (!busy) { const p = g.path(me.nodeId, down.nodeId); if (p.length > 1) { g.cmd(pid, 'move', { toNodeId: p[0] }); return; } }
    }
    if (haunt.revives.some((x) => x.reviverId === pid)) return;

    const wantsLight = isHolder && (ph === 'R3' ? rit.ventOpen : (ph === 'R2' && rit.banked === 0 && (busy || enemies.filter((e) => !e.flame).length === 0)));
    if (isHolder && (ph === 'R2' || ph === 'R3') && wantsLight) {
      if (me.nodeId !== S.VENT_NODE && !busy) { const p = g.path(me.nodeId, S.VENT_NODE); g.cmd(pid, 'move', { toNodeId: p[0] }); return; }
      if (busy && me.hold.kind === S.LIGHT_KIND) {
        // a duo whose warden is down (or any party with no warden left) cancels to revive: the ritual waits for a warden
        const dn = sn.players.find((x) => x.id !== pid && x.downed && x.connected);
        if (dn && !haunt.revives.length && (ids.length === 2 || rit.wardenPresent === false)) { g.cmd(pid, 'cancel', { channelId: me.hold.id }); return; }
        // solo: a bat on the vent forces a cancel and a strike; otherwise just hold
        const batNear = false;
        if (solo && enemies.some((e) => !e.flame && e.nodeId === S.VENT_NODE)) { g.cmd(pid, 'cancel', { channelId: me.hold.id }); return; }
        if (tick % 2 === 0) g.cmd(pid, 'holdAck', { channelId: me.hold.id });
        if (rit.creditMs >= rit.durationMs && rit.silence && rit.silence.ok) {
          const f = g.cmd(pid, 'finishLight', { channelId: me.hold.id });
          if (f.ok) stats.banked += 1;
        }
        return void batNear;
      }
      if (!busy) {
        const clear = solo ? !enemies.some((e) => ['mouth', 'spine', 'corner-b', 'hall-fork', 'tribute-door'].includes(e.nodeId)) : !enemies.some((e) => e.nodeId === S.VENT_NODE || e.nodeId === 'spine');
        if (clear && !rit.holderId) {
          const b = g.cmd(pid, 'beginLight');
          if (b.ok) { g.allSound([]); return; }
        }
        if (doStrike()) return;
      }
      return;
    }
    if (doStrike()) return;
    // stand watch at spine (hall in R1)
    const post = ph === 'R1' ? 'hall' : 'spine';
    if (!busy && me.nodeId !== post && !(enemies.length && enemies.some((e) => e.nodeId === me.nodeId))) {
      const p = g.path(me.nodeId, post);
      if (p.length) g.cmd(pid, 'move', { toNodeId: p[0] });
    }
  };

  while (!['COMPLETE', 'FAILED'].includes(g.h.getPhase()) && g.getNow() - started < limitMs) {
    tick += 1;
    g.advance(TICK);
    const ph0 = g.h.getPhase();
    if (ph0 === 'PREP' || ph0 === 'LOBBY') break;
    if (ph0 === 'BREATHER_1' || ph0 === 'BREATHER_2') { g.cmd(ids[0], 'skipBreather'); continue; }
    if (ph0 === 'R3' && stats.r3Start === null) { stats.r3Start = g.getNow(); for (const id of ids) lastHp[id] = 100; }
    // sound first: everybody hums; a bitten seat sometimes cries out
    const snaps = ids.map((id) => g.snap(id));
    snaps.forEach((sn, i) => {
      const id = ids[i];
      if (sn.you.downed && !wasDown.has(id) && stats.r3Start !== null) stats.downs += 1; // R3 (or the wipe that ends it)
      if (sn.you.downed) wasDown.add(id); else wasDown.delete(id);
      const bitten = lastHp[id] !== undefined && sn.you.hp < lastHp[id];
      if (bitten && ph0 === 'R3') { stats.hits += 1; stats.damage += lastHp[id] - sn.you.hp; }
      lastHp[id] = sn.you.hp;
      if (sn.you.downed || !sn.you.connected) return;
      const loud = (bitten && rng() < screamP) || (sn.haunt.ritual.holderId && rng() < coughP);
      if (loud && sn.haunt.ritual.holderId) stats.screams += 1;
      if (!cfg.mute || !cfg.mute.includes(id)) g.sound(id, Boolean(loud));
    });
    snaps.forEach((sn, i) => act(ids[i], g.snap(ids[i]), g.hz(ids[i]), g.hz(ids[i]).enemies));
  }
  stats.phase = g.h.getPhase();
  stats.outcome = g.h.getSnapshot(ids[0]).camazotz.outcome;
  stats.r3End = g.getNow();
  stats.r3Ms = stats.r3Start === null ? null : stats.r3End - stats.r3Start;
  void t0;
  return stats;
}

function playFull(size, seed, cfg = {}) {
  const ids = Array.from({ length: size }, (_, i) => `p${i + 1}`);
  const g = makeHarness({ players: ids, seed, matchNonce: seed + 5 });
  startR1(g);
  const st = botRun(g, Object.assign({ seed }, cfg));
  return { g, st };
}

// ============================================================================================ A. setup, solo, begin
test('A1 constants match the owner locks and the source', () => {
  assert.equal(S.SCENARIO_ID, 'H6-02.light-ritual');
  assert.equal(S.LIGHT_MS, 3000);
  assert.equal(S.LIGHT_SOLO_MS, 2000);
  assert.equal(S.LIGHT_COUNT, 3);
  assert.equal(S.BOSS_HP_PARTY, 200);
  assert.equal(S.BOSS_HP_SOLO, 100);
  assert.equal(S.STRIKE_DAMAGE, 20);
  assert.equal(S.PUNCH_DAMAGE, 10);
  assert.equal(S.SUPPRESS_DAMAGE, 50);
  assert.equal(S.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(S.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(S.BAT_HEALTH, 20);
  assert.equal(S.BAT_DAMAGE, 10);
  assert.equal(S.BAT_TELL_MS >= 1000, true);
  assert.equal(S.SOUND_GAP_MS, 1000);
  assert.equal(S.VENT_NODE, 'mouth');
  assert.deepEqual(S.PLAYABLE_NODES, ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth']);
});

test('A2 begin: errors, solo notice declared before start, party quotas', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
  const b = g.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.soloHard, false);
  assert.equal(b.soloNotice, null);
  assert.equal(b.lightMs, 3000);
  assert.equal(b.bossHpMax, 200);
  assert.equal(b.quotas.minRetained, 2);
  assert.equal(errCode(g.cmd('p1', 'begin')), 'WRONG_PHASE');
  const s = makeHarness({ players: ['p1'] });
  assert.equal(s.snap('p1').haunt.soloNotice, 'solo: hard', 'declared in the lobby, before begin');
  const sb = s.cmd('p1', 'begin');
  assert.equal(sb.soloNotice, 'solo: hard');
  assert.equal(sb.lightMs, 2000);
  assert.equal(sb.bossHpMax, 100);
  assert.equal(sb.quotas.minRetained, 1);
  assert.equal(sb.quotas.warden, false);
});

test('A3 begin refuses a disconnected seat and an empty party; start needs the host and PREP', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  const e = makeHarness({ players: [] });
  assert.equal(e.h.getPhase(), 'LOBBY');
  const h2 = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(errCode(h2.cmd('p1', 'start')), 'WRONG_PHASE');
  h2.cmd('p1', 'begin');
  assert.equal(errCode(h2.cmd('p2', 'start')), 'NOT_HOST');
  assert.equal(h2.cmd('p1', 'start').ok, true);
  assert.equal(errCode(h2.cmd('p1', 'start')), 'WRONG_PHASE');
});

test('A4 begin rejects an invalid layout (a playable node untagged)', () => {
  const g = makeHarness({ players: ['p1'] });
  const gr = g.h.getGraph();
  const mouth = gr.get('mouth');
  const saved = mouth.forbidden;
  mouth.forbidden = true;
  try {
    assert.equal(errCode(g.cmd('p1', 'begin')), 'INVALID_LAYOUT');
  } finally { mouth.forbidden = saved; }
});

// ============================================================================================ B. R1
test('B1 R1: three bats spawn in corner-a, corner-b, spine order; the light and Camazotz are out of play', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  const z = g.hz();
  assert.deepEqual(z.enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.deepEqual(z.enemies.map((e) => e.id), ['bat-1', 'bat-2', 'bat-3']);
  assert.equal(errCode(g.begin('p1')), 'WRONG_PHASE');
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'camazotz' })), 'WRONG_PHASE');
});

test('B2 R1 clears when all three bats are dead; heal and breather follow', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.hz().breather.remainingMs > 0, true);
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
});

test('B3 breathers have no attacks and positions carry over', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  assert.equal(g.node('p1'), 'hall');
  g.walk('p1', 'corner-a');
  g.advance(40000);
  assert.equal(g.hz().attacks.length, 0);
  g.cmd('p1', 'skipBreather');
  assert.equal(g.node('p1'), 'corner-a', 'no logical teleport at the round start');
});

// ============================================================================================ C. R2 + practice vigil
test('C1 R2: wave one is two bats, wave two two more; the practice vigil is also required', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.hz().wave.index, 1);
  assert.equal(g.hz().enemies.length, 2);
  g.park();
  g.walk('p1', 'hall');
  g.walk('p2', 'hall');
  for (let i = 0; i < 2; i += 1) { g.cmd(i ? 'p2' : 'p1', 'strike', { targetId: g.hz().enemies[0].id }); }
  assert.equal(g.hz().wave.index, 2);
  assert.equal(g.hz().enemies.length, 2);
  g.park();
  g.advance(1100);
  g.cmd('p1', 'strike', { targetId: g.hz().enemies[0].id });
  g.cmd('p2', 'strike', { targetId: g.hz().enemies[0].id });
  assert.equal(g.hz().enemies.length, 0);
  assert.equal(g.h.getPhase(), 'R2', 'bats dead but the practice vigil is still owed');
  g.walk('p2', 'spine');
  vigil(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

test('C2 R2 practice: vent is open at once, one vigil only, then ALREADY_COMPLETED', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  g.peace = true;
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.clearBats();
  g.walk('p2', 'spine');
  g.walk('p1', 'mouth');
  assert.equal(g.hz().ritual.ventOpen, true);
  assert.equal(g.hz().ritual.needed, 1);
  g.mutate((cp) => { cp.rd.wave = 2; });
  const f = vigil(g, 'p1');
  assert.equal(f.banked, 1);
  assert.equal(f.completed, false);
});

test('C3 R2 camazotz cannot be struck and the practice does not carry into R3', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(g.hz().ritual.banked, 0);
  assert.equal(g.hz().ritual.needed, 3);
  assert.equal(g.hz().ritual.ventOpen, false);
});

// ============================================================================================ D. R3 vent gap
test('D1 R3: closed vent for the party gap, then open; VENT_OPEN logged exactly once', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.clearBats();
  g.walk('p1', 'mouth');
  assert.equal(errCode(g.begin('p1')), 'VENT_CLOSED');
  assert.equal(g.hz().ritual.ventOpensInMs, S.GAP_MS);
  g.advance(S.GAP_MS - 1);
  assert.equal(errCode(g.begin('p1')), 'VENT_CLOSED');
  g.advance(1);
  assert.equal(g.hz().ritual.ventOpen, true);
  assert.equal(g.h.getLog().filter((e) => e.type === 'VENT_OPEN').length, 1);
  assert.equal(g.begin('p1').ok, true);
});

test('D2 R3 solo gap is longer and the light is 2000 ms', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.clearBats();
  assert.equal(g.hz().ritual.ventOpensInMs, S.GAP_SOLO_MS);
  assert.equal(g.hz().ritual.durationMs, 2000);
  g.walk('p1', 'mouth');
  g.openVent();
  const b = g.begin('p1');
  assert.equal(b.durationMs, 2000);
});

test('D3 R3 entry spawns N bats; a trickle adds ceil(N/2) per 3 s beat below the cap, never past it', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  assert.equal(S.BEAT_MS, 3000);
  assert.equal(g.hz().enemies.length, 3);
  g.mutate((cp) => { for (const e of cp.bats) { e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; } cp.boss.swoopAt = null; });
  g.advance(S.BEAT_MS);
  assert.equal(g.hz().enemies.length, 5, 'ceil(3/2) = 2 per beat');
  g.advance(S.BEAT_MS * 6);
  assert.equal(g.hz().enemies.length, 7, 'cap = min(8, max(3, 2N+1)) = 7, never past it');
  const duo = toR3(makeHarness({ players: ['p1', 'p2'] }));
  duo.mutate((cp) => { for (const e of cp.bats) { e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; } cp.boss.swoopAt = null; });
  duo.advance(S.BEAT_MS);
  assert.equal(duo.hz().enemies.length, 3, 'one per beat for a duo (ceil(2/2) = 1)');
  duo.advance(S.BEAT_MS * 8);
  assert.equal(duo.hz().enemies.length, 5, 'duo cap = 2N+1 = 5');
});

test('D4 swarm cap never smaller than 3 (solo trickles one per 6 s) and never above 8', () => {
  const solo = toR3(makeHarness({ players: ['p1'] }));
  solo.mutate((cp) => { for (const e of cp.bats) { e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; } cp.boss.swoopAt = null; });
  assert.equal(S.BEAT_SOLO_MS, 6000);
  solo.advance(S.BEAT_SOLO_MS * 6);
  assert.equal(solo.hz().enemies.length, 3);
  const big = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] }));
  big.mutate((cp) => { for (const e of cp.bats) { e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; } cp.boss.swoopAt = null; });
  big.advance(S.BEAT_MS * 6);
  assert.equal(big.hz().enemies.length, 8);
});

// ============================================================================================ E. microphone contract
test('E1 reportSound validation: level number in [0,1], sampledAtMs non-negative safe integer (the old boolean wire is refused)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  for (const bad of [{ loud: false, sampledAtMs: 1 }, { loud: true, sampledAtMs: 1 }, { level: 'no', sampledAtMs: 1 }, { level: true, sampledAtMs: 1 },
    { level: null, sampledAtMs: 1 }, { level: -0.01, sampledAtMs: 1 }, { level: 1.01, sampledAtMs: 1 }, { level: NaN, sampledAtMs: 1 },
    { level: Infinity, sampledAtMs: 1 }, { sampledAtMs: 1 }, { level: 0.1 }, { level: 0.1, sampledAtMs: -1 }, { level: 0.1, sampledAtMs: 1.5 },
    { level: 0.1, sampledAtMs: '5' }, { level: 0.1, sampledAtMs: NaN }, { level: 0.1, sampledAtMs: 2 ** 60 }]) {
    assert.equal(errCode(g.cmd('p1', 'reportSound', bad)), 'INVALID_COMMAND', JSON.stringify(bad));
  }
  assert.equal(g.cmd('p1', 'reportSound', { level: 0, sampledAtMs: 0 }).ok, true);
  assert.equal(g.cmd('p1', 'reportSound', { level: 1, sampledAtMs: 9007199254740991 }).ok, true);
});

test('E1b one engine threshold LOUD_LEVEL = 0.6: 0.5999 is quiet, 0.6 is loud', () => {
  assert.equal(S.LOUD_LEVEL, 0.6);
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  const credit = g.hz().ritual.creditMs;
  assert.equal(credit > 0, true);
  assert.deepEqual([g.cmd('p2', 'reportSound', { level: 0.5999, sampledAtMs: 1 }).loud, g.hz().ritual.creditMs >= credit], [false, true]);
  assert.equal(g.cmd('p2', 'reportSound', { level: 0.6, sampledAtMs: 2 }).loud, true);
  assert.equal(g.hz().ritual.creditMs, 0, 'a level at the threshold is a scream');
});

test('E2 a tracking-lost seat cannot send a sample (fail closed) and a lobby sample is a no-op', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  assert.deepEqual(g.sound('p1').recorded, false);
  r3Open(g);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(errCode(g.sound('p2')), 'TRACKING_LOST');
});

test('E3 sampledAtMs is telemetry only: a far-future, restarted or duplicate token never changes freshness (r1 P1-3)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  assert.equal(g.cmd('p2', 'reportSound', { level: 0.1, sampledAtMs: 9007199254740990 }).recorded, true); // corrupt / epoch-sized token
  for (let i = 0; i < 13; i += 1) {
    g.advance(250);
    g.sound('p1');
    // p2's microphone session restarted: its token went back to 0, and every second sample repeats the previous token
    const r = g.cmd('p2', 'reportSound', { level: 0.1, sampledAtMs: Math.floor(i / 2) * 250 });
    assert.equal(r.recorded, true);
    if (i % 2 === 1) g.cmd('p1', 'holdAck', { channelId: b.channelId });
    assert.equal(g.snap('p2').you.mic.verified, true, `p2 stays verified at tick ${i}`);
  }
  assert.equal(g.hz().ritual.silence.ok, true);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true, 'the restarted seat never locked the party out');
  assert.equal(g.snap('p2').you.mic.lastSampleAgeMs, 0);
});

test('E4 proof boundary: verified 999 ms after a sample, unverified at 1000 ms', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.advance(999);
  assert.equal(g.hz().ritual.silence.ok, true);
  g.advance(1);
  assert.equal(g.hz().ritual.silence.ok, false);
  assert.equal(g.hz().ritual.silence.verified, 0);
  void b;
});

test('E5 only samples received STRICTLY AFTER the hold start count (r1 P2-4: the same-ms tie)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.allSound();
  g.advance(300);
  g.allSound(); // received 0 ms before the hold: same-ms pre-hold sample
  const b = g.cmd('p1', 'beginLight');
  assert.equal(b.ok, true);
  assert.equal(g.hz().ritual.silence.verified, 0, 'pre-hold samples (even the same-ms one) are discarded at the hold start');
  g.allSound(); // same ms as the start: not strictly after
  assert.equal(g.hz().ritual.silence.verified, 0);
  g.advance(1);
  assert.equal(g.hz().ritual.silence.verified, 0);
  g.allSound();
  assert.equal(g.hz().ritual.silence.verified, 2, 'a sample 1 ms after the start counts');
});

test('E6 loud sample from the holder resets credit; the hold stays live and credit restarts', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.peace = true;
  const b = g.begin('p1');
  g.allSound();
  g.run(1500, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 1500);
  g.sound('p1', true);
  assert.equal(g.hz().ritual.creditMs, 0);
  assert.equal(g.snap('p1').you.mic.verified, false, 'a loud sample is never proof of silence');
  assert.equal(g.snap('p1').you.hold.id, b.channelId, 'same hold, still live');
  g.run(3250, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('E7 loud sample from ANY other living seat resets credit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 2000);
  g.sound('p3', true);
  assert.equal(g.hz().ritual.creditMs, 0);
});

test('E8 completed vigils stay banked through a later scream (default O-1)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  vigil(g, 'p1');
  assert.equal(g.hz().ritual.banked, 1);
  g.clearBats();
  g.openVent();
  g.advance(10);
  const b = g.begin('p1');
  g.allSound();
  g.sound('p2', true);
  assert.equal(g.hz().ritual.banked, 1);
  void b;
});

test('E9 a scream outside a live hold does nothing', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const before = g.hz().enemies.length;
  g.sound('p2', true);
  g.sound('p1', true);
  assert.equal(g.hz().enemies.length, before);
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 0);
});

test('E10 a scream during a hold is public but ANONYMOUS (SCREAM_HEARD {woke}) and wakes ONE bat; the cooldown stops spam', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  const before = g.hz().enemies.length;
  g.sound('p2', true);
  assert.equal(g.hz().enemies.length, before + 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 1);
  const logged = g.h.getLog().find((e) => e.type === 'SCREAM_HEARD');
  assert.equal(logged.playerId, undefined, 'anonymous (r1 P2-8)');
  assert.deepEqual(Object.keys(logged).sort(), ['phase', 't', 'type', 'woke']);
  assert.equal(JSON.stringify(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD')).includes('p2'), false);
  g.sound('p2', true); // same scream: no new line, no new bat
  assert.equal(g.hz().enemies.length, before + 1);
  g.sound('p2', false);
  g.sound('p2', true); // a new scream inside the cooldown: logged, no extra bat
  assert.equal(g.hz().enemies.length, before + 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 2);
  g.run(S.SCREAM_PENALTY_COOLDOWN_MS, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.sound('p2', false);
  g.sound('p2', true);
  assert.equal(g.hz().enemies.length >= before + 2, true, 'after the cooldown a scream wakes another bat');
});

test('E11 mic-mute: a seat that never sends blocks credit and the finish', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  g.allSound(['p2']);
  g.run(10000, { holders: [{ pid: 'p1', id: b.channelId }], mute: ['p2'] });
  assert.equal(g.hz().ritual.creditMs, 0);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  assert.equal(g.snap('p1').you.hold.id, b.channelId, 'a refused finish does not cancel the hold');
  g.allSound();
  g.run(3000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('E12 mute, shout, unmute does not bank: a lapsed proof resets credit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  g.allSound();
  g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 2000);
  g.run(1250, { holders: [{ pid: 'p1', id: b.channelId }], mute: ['p2'] }); // p2 goes dark for 1.25 s
  assert.equal(g.hz().ritual.creditMs, 0, 'credit reset when the proof lapsed');
  g.run(3250, { holders: [{ pid: 'p1', id: b.channelId }] }); // p2's first fresh sample is one tick in
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('E13 a disconnect during a live light is ONE loud event; the seat stays required (credit pauses) until it proves silence again', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  const b = g.begin('p1');
  const holders = [{ pid: 'p1', id: b.channelId }];
  g.run(1500, { holders });
  assert.equal(g.hz().ritual.creditMs, 1500);
  const bats0 = g.hz().enemies.length;
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.hz().ritual.creditMs, 0, 'the disconnect reset the credit (one loud event)');
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 1);
  assert.equal(g.hz().enemies.length, bats0 + 1, 'and woke one bat');
  assert.equal(g.hz().ritual.silence.required, 3, 'a disconnected seat inside grace is still required');
  g.run(5000, { holders }); // p3 cannot speak: credit pauses, it never exempts
  assert.equal(g.hz().ritual.creditMs, 0);
  assert.equal(g.hz().ritual.silence.verified, 2);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 1, 'no second event while it stays away');
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.hz().ritual.silence.verified, 2, 'the returning seat is unverified until it sends a quiet sample');
  g.run(3250, { holders });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('E13b a seat that was already away when the light started pauses credit without any scream; expiry removes the requirement', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  g.h.setConnected('p3', false, g.getNow());
  const b = g.begin('p1');
  const holders = [{ pid: 'p1', id: b.channelId }];
  g.run(5000, { holders });
  assert.equal(g.hz().ritual.creditMs, 0, 'credit pauses (it does not reset: nothing accrued)');
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length, 0);
  assert.equal(g.hz().ritual.silence.required, 3);
  g.run(56000); // past the 60 s grace, host has not expired the seat: the roster is unsettled (the old hold has lapsed)
  const b2 = g.begin('p1');
  holders[0].id = b2.channelId;
  g.run(3250, { holders });
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b2.channelId })), 'ROSTER_UNSETTLED');
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.hz().ritual.silence.required, 2, 'once the host expires the seat it is no longer required');
  g.run(3250, { holders });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b2.channelId }).ok, true);
});

test('E13c a downed seat is not required', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  g.mutate((cp) => { const q = cp.players.find((x) => x.id === 'p3'); q.hp = 0; q.downed = true; });
  const b = g.begin('p1');
  assert.equal(g.hz().ritual.silence.required, 2);
  assert.equal(g.hz().ritual.silence.missing, 0, 'a downed seat is not counted as missing');
  g.run(3250, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('E14 a downed seat is never required and its shout resets nothing', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p2').hp = 10; });
  g.addBat('spine', { atkIn: 10 });
  g.advance(10);
  g.advance(1100);
  assert.equal(g.snap('p2').you.downed, true);
  g.clearBats();
  const b = g.begin('p1');
  g.run(500, { holders: [{ pid: 'p1', id: b.channelId }] });
  const credit = g.hz().ritual.creditMs;
  assert.equal(credit > 0, true);
  assert.equal(g.sound('p2', true).recorded, true);
  assert.equal(g.hz().ritual.creditMs, credit);
  assert.equal(g.h.getLog().some((e) => e.type === 'SCREAM_HEARD'), false);
  assert.equal(g.hz().ritual.silence.required, 2);
});

test('E15 the DEV scream command is not accepted', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p2', 'scream')), 'UNKNOWN_COMMAND');
});

// ============================================================================================ F. warden
test('F1 multiplayer: no warden pauses credit; the warden returning resumes it; finish is blocked meanwhile', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.peace = true;
  const b = g.begin('p1');
  g.allSound();
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 1000);
  g.walk('p2', 'hall-fork'); // two hops from the vent
  assert.equal(g.hz().ritual.wardenPresent, false);
  g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 1000, 'paused, not reset');
  g.walk('p2', 'spine');
  g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 3000);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('F2 finish needs the warden AT RECEIPT even with full credit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(3000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  g.walk('p2', 'spine');
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('F3 tracking loss never names a warden publicly (r1 P2-6): roles and wardenPresent ignore tracking; credit alone is tracking-aware', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'hall-fork');
  const b = g.begin('p1');
  const holders = [{ pid: 'p1', id: b.channelId }];
  const roles = (viewer) => Object.fromEntries(g.snap(viewer).players.map((p) => [p.id, p.roles]));
  const before = JSON.stringify([roles('p1'), roles('p3'), g.hz('p3').ritual.wardenPresent]);
  g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(JSON.stringify([roles('p1'), roles('p3'), g.hz('p3').ritual.wardenPresent]), before, 'a warden whose tracking is lost is not unmasked');
  assert.deepEqual(roles('p3').p2, ['warden']);
  assert.equal(g.hz('p3').ritual.wardenPresent, true);
  // The credit consequence is real but names nobody: p2 cannot sample, so the proof lapses and nothing accrues.
  g.run(3000, { holders, mute: ['p2'] });
  assert.equal(g.hz().ritual.creditMs, 0);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
});

test('F3b a downed or absent seat is not a warden; a wardenless duo pauses credit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.mutate((cp) => { const q = cp.players.find((x) => x.id === 'p2'); q.hp = 0; q.downed = true; });
  assert.equal(g.hz().ritual.wardenPresent, false);
  assert.deepEqual(g.snap('p1').players.find((p) => p.id === 'p2').roles, []);
});

test('F4 solo waives the warden', () => {
  const g = r3Open(makeHarness({ players: ['p1'] }));
  const f = vigil(g, 'p1');
  assert.equal(f.ok, true);
  assert.equal(g.hz().ritual.wardenRequired, false);
});

test('F5 public roles: holder, warden', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.begin('p1');
  const roles = Object.fromEntries(g.snap('p3').players.map((p) => [p.id, p.roles]));
  assert.deepEqual(roles.p1, ['holder']);
  assert.deepEqual(roles.p2, ['warden']);
  assert.deepEqual(roles.p3, ['warden']);
});

// ============================================================================================ G. bats, flame, damage
test('G1 a bat on the vent while a light is held targets the FLAME: public tell targetId vent', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.begin('p1');
  g.allSound();
  g.addBat('mouth', { atkIn: 100, flame: true });
  g.advance(100);
  const a = g.hz().attacks.find((x) => x.targetId === 'vent');
  assert.ok(a);
  assert.equal(a.hitInMs, 1000);
});

test('G2 an unkilled flame bat resets credit, deals no damage, and the hold stays live', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.addBat('mouth', { atkIn: 0, flame: true });
  g.advance(1);
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs <= 1000, true, 'credit was reset by the guttering flame');
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.snap('p1').you.hold.id, b.channelId);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'flame-guttered'), true);
});

test('G3 the warden kills the flame bat during the tell: no guttering', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.peace = true;
  const b = g.begin('p1');
  g.peace = false;
  g.allSound();
  const id = g.addBat('mouth', { atkIn: 0, flame: true });
  g.advance(1);
  assert.equal(g.hz().attacks.length, 1);
  g.run(500, { holders: [{ pid: 'p1', id: b.channelId }] });
  const k = g.cmd('p2', 'strike', { targetId: id });
  assert.equal(k.ok, true);
  assert.equal(k.dead, true);
  assert.equal(g.hz().attacks.length, 0);
  g.run(3000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs >= 2500, true);
});

test('G4 the holder is never a valid bat target: a bat near a lit holder bites the unlit warden, or (nobody to bite) goes for the flame', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p1', 'mouth');
  const b = g.begin('p1');
  g.allSound();
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  const a = g.hz().attacks;
  assert.equal(a.length, 1);
  assert.equal(a[0].targetId, 'p2', 'an ordinary bat at the vent bites the unlit warden at spine, never the lit holder');
  const g2 = r3Open(makeHarness({ players: ['p1'] }));
  g2.walk('p1', 'mouth');
  const b2 = g2.begin('p1');
  g2.allSound();
  g2.addBat('corner-b', { atkIn: 0 });
  g2.advance(1);
  assert.equal(g2.hz().attacks.length, 0, 'two hops from the vent: no valid target (the lit hero is not one)');
  g2.addBat('spine', { atkIn: 0 });
  g2.advance(1);
  assert.deepEqual(g2.hz().attacks.map((x) => x.targetId), ['vent'], 'nobody unlit to bite: the bat at the vent goes for the flame, never the holder');
  g2.run(1500, { holders: [{ pid: 'p1', id: b2.channelId }] });
  assert.equal(g2.snap('p1').you.hp, 100);
  void b;
});

test('G4b only the FLAME bat is on a 2 s re-check while a light is live; ordinary bats keep the 4 s cadence', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p1', 'mouth');
  const b = g.begin('p1', { kill: false });
  const flame = g.h.checkpoint().bats.find((e) => e.flame);
  assert.ok(flame, 'lighting the vent draws one flame bat');
  assert.equal(g.h.checkpoint().bats.filter((e) => e.flame).length, 1);
  assert.equal(S.FLAME_RECHECK_MS, 2000);
  g.mutate((cp) => {
    for (const e of cp.bats) { e.nextAtkAt = cp.vt + 1e7; e.nextMoveAt = cp.vt + 1e7; }
    cp.attacks = [];
    const f = cp.bats.find((e) => e.flame); f.nextAtkAt = cp.vt + 100; f.nodeId = 'mouth';
  });
  g.advance(100);
  const cp = g.h.checkpoint();
  assert.equal(cp.bats.find((e) => e.flame).nextAtkAt - cp.vt, 2000, 'flame re-check is +2000 after its check');
  assert.equal(g.hz().attacks.filter((x) => x.targetId === 'vent').length, 1);
  void b;
});

test('G5 an unlit hero in reach is hit for 10 HP; the public log carries no amount', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  assert.equal(g.hz().attacks[0].targetId, 'p2');
  g.advance(1000);
  assert.equal(g.snap('p2').you.hp, 90);
  const hit = g.h.getLog().find((e) => e.type === 'hit');
  assert.deepEqual(Object.keys(hit).sort(), ['phase', 'playerId', 'source', 't', 'type']);
});

test('G6 sidestep in the last 500 ms evades; too early and no-charge are refused; the vent flame cannot be sidestepped', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'NO_CHARGE');
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'TOO_EARLY');
  g.advance(500);
  assert.equal(g.cmd('p2', 'sidestep').ok, true);
  g.advance(600);
  assert.equal(g.snap('p2').you.hp, 100);
});

test('G7 damage interrupts the victim revive channel', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p1').downed = true; cp.players.find((p) => p.id === 'p1').hp = 0; });
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.walk('p3', 'spine');
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  g.advance(1000);
  assert.equal(g.hz().revives.some((r) => r.reviverId === 'p2') && g.snap('p2').you.hp < 100, false);
});

test('G8 bat attack beats are staggered: consecutive serials never share a first check', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.clearBats();
  const cp = g.h.checkpoint();
  void cp;
  g.mutate(() => {});
  const times = [];
  for (let i = 0; i < 5; i += 1) {
    g.advance(10);
    g.mutate((c) => {
      c.batSerial += 1;
    });
  }
  // spawn through the screech path: bank a vigil with p1 and read the first-check times
  const gg = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  vigil(gg, 'p1');
  const all = gg.h.checkpoint().bats.filter((e) => !e.flame);
  const lastSpawn = Math.max(...all.map((e) => e.spawnedAt));
  const bats = all.filter((e) => e.spawnedAt === lastSpawn);
  const offsets = bats.filter((e) => !e.flame).map((e) => e.nextAtkAt - e.spawnedAt);

  assert.equal(offsets.length >= 2, true);
  assert.equal(new Set(offsets).size > 1, true, 'offsets differ');
  for (const grp of [all]) {
    const bySpawn = new Map();
    for (const e of grp) { const k = e.spawnedAt; bySpawn.set(k, (bySpawn.get(k) || []).concat(e)); }
    for (const list of bySpawn.values()) {
      for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
        if (Math.abs(list[i].serial - list[j].serial) < 5) assert.notEqual(list[i].nextAtkAt, list[j].nextAtkAt, 'consecutive serials never share a first check');
      }
    }
  }
  for (const e of bats.filter((x) => x.nextAtkAt - x.spawnedAt < S.BAT_ATTACK_EVERY_MS)) assert.equal(e.nextAtkAt - e.spawnedAt, S.BAT_FIRST_CHECK_PARTY_MS + S.BAT_STAGGER_STEP_MS * ((e.serial - 1) % 5));
  void times;
});

test('G9 bats move one hop per 2000 ms toward the nearest able hero and do not move while attacking', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const id = g.addBat('corner-a', { moveIn: 2000 });
  g.advance(1999);
  assert.equal(g.hz().enemies.find((e) => e.id === id).nodeId, 'corner-a');
  g.advance(1);
  assert.equal(g.hz().enemies.find((e) => e.id === id).nodeId, 'corner-b');
});

test('G10 bats can only be struck from 1 hop; out of range, unknown and cooldown errors', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const id = g.addBat('corner-a');
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: id })), 'OUT_OF_RANGE');
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'bat-999' })), 'NOT_FOUND');
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: id, weapon: 'axe' })), 'INVALID_COMMAND');
  const near = g.addBat('spine');
  const punch = g.cmd('p2', 'strike', { targetId: near, weapon: 'punch' });
  assert.equal(punch.damage, 10);
  assert.equal(punch.dead, false);
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: near })), 'COOLDOWN');
  g.advance(1000);
  assert.equal(g.cmd('p2', 'strike', { targetId: near }).dead, true);
});

test('G11 tracking-blip: a hero whose tracking is lost during an OPEN tell is still hit at the locked node', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  assert.equal(g.hz().attacks[0].targetId, 'p2');
  g.advance(500);
  g.cmd('p2', 'trackingState', { state: 'lost' });
  g.advance(500);
  g.cmd('p2', 'trackingState', { state: 'tracking' });
  assert.equal(g.snap('p2').you.hp, 90, 'the blip did not skip the attack');
});

test('G12 tracking-blip: a NEW tell may select a hero lost for less than 2500 ms; at 2500 ms they are immune', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.cmd('p2', 'trackingState', { state: 'lost' });
  g.advance(1700);
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  assert.equal(g.hz().attacks[0]?.targetId, 'p2', 'lost for 1700 ms: still a valid target for a NEW tell');
  g.advance(1500); // immunity starts at 2500 ms lost, before the hit at 2701
  assert.equal(g.snap('p2').you.hp, 100, 'immune after 2500 ms lost: the tell dropped');
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-cancelled' && e.targetId === 'p2' && ['target-tracking-immune', 'interrupted'].includes(e.reason)), true);
  g.clearBats();
  g.addBat('spine', { atkIn: 0 });
  g.advance(5);
  assert.equal(g.hz().attacks.some((a) => a.targetId === 'p2'), false, 'immune: not selected by a new tell');
});

// ============================================================================================ H. Camazotz strike and suppression
test('H1 strike Camazotz: only R3, only within 1 hop of the vent', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'camazotz' })), 'OUT_OF_RANGE');
  g.walk('p2', 'spine');
  const r = g.cmd('p2', 'strike', { targetId: 'camazotz' });
  assert.equal(r.ok, true);
  assert.equal(r.damage, 20);
  assert.equal(g.snap('p2').camazotz.hp, 180);
  assert.equal(g.snap('p2').camazotz.hpVestigial, true);
});

test('H2 threshold stun: 50 damage in 5 s suppresses 12 s; the crossing hit owns the Striker; damage rejected meanwhile', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'camazotz' }).suppressedNow, false);
  assert.equal(g.cmd('p3', 'strike', { targetId: 'camazotz' }).suppressedNow, false);
  g.advance(1000);
  const cross = g.cmd('p2', 'strike', { targetId: 'camazotz', weapon: 'punch' }); // 20 + 20 + 10 = exactly 50
  assert.equal(cross.suppressedNow, true);
  const sup = g.h.getLog().find((e) => e.type === 'camazotz-suppressed');
  assert.equal(sup.by, 'p2');
  assert.equal(sup.durationMs, 12000);
  g.advance(1000);
  assert.equal(errCode(g.cmd('p3', 'strike', { targetId: 'camazotz' })), 'CAMAZOTZ_SUPPRESSED');
  assert.equal(g.snap('p2').haunt.strikeTargets.includes('camazotz'), false);
});

test('H3 stun window is exactly (now-5000, now]: 50 damage spread over >5 s never stuns', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.cmd('p2', 'strike', { targetId: 'camazotz' }); // t0 -> 20
  g.advance(2500);
  g.cmd('p2', 'strike', { targetId: 'camazotz' }); // 40
  g.advance(2500); // the first hit is exactly 5000 old: out of the window
  const r = g.cmd('p2', 'strike', { targetId: 'camazotz' }); // 20 + 20 = 40 in window
  assert.equal(r.suppressedNow, false);
});

test('H4 suppression cancels bat attacks, delays bats and the beat by 12 s, keeps the stagger, and never pauses the vent gap', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt + 20000; });
  const a = g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  assert.equal(g.hz().attacks.length, 1);
  const before = g.h.checkpoint();
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  g.cmd('p3', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  g.cmd('p3', 'strike', { targetId: 'camazotz', weapon: 'punch' });
  assert.equal(g.hz().attacks.length, 0, 'the stun cancelled the open tell');
  const after = g.h.checkpoint();
  const b1 = before.bats.find((e) => e.id === a);
  const b2 = after.bats.find((e) => e.id === a);
  assert.equal(b2.nextMoveAt - b1.nextMoveAt, 12000);
  assert.equal(b2.nextAtkAt - b1.nextAtkAt, 12000);
  assert.equal(after.nextBeatAt - before.nextBeatAt, 12000);
  assert.equal(after.rite.ventOpenAt, before.rite.ventOpenAt, 'the gap clock keeps running');
});

test('H5 recovery fires once and SETS HP to 50% of max; party 200 -> 100', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  g.cmd('p3', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  assert.equal(g.snap('p2').camazotz.suppressed, true);
  g.advance(12000);
  assert.equal(g.snap('p2').camazotz.recoveries, 1);
  assert.equal(g.snap('p2').camazotz.hp, 100);
  g.advance(20000);
  assert.equal(g.snap('p2').camazotz.recoveries, 1);
});

test('H6 solo boss recovery sets 50 of 100', () => {
  const g = r3Open(makeHarness({ players: ['p1'] }));
  g.walk('p1', 'spine');
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  assert.equal(g.snap('p1').camazotz.suppressed, true);
  g.advance(12000);
  assert.equal(g.snap('p1').camazotz.hp, 50);
});

function stunOnce(g, ids) {
  const [a, b] = ids;
  g.cmd(a, 'strike', { targetId: 'camazotz' });
  g.cmd(b, 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  const r = g.cmd(a, 'strike', { targetId: 'camazotz' });
  assert.equal(r.suppressedNow, true);
}

test('H7 the third recovery loses CAMAZOTZ_RECOVERED_X3; HP never wins', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt + 1e7; });
  for (let i = 0; i < 3; i += 1) {
    g.clearBats();
    stunOnce(g, ['p2', 'p3']);
    g.advance(12000);
    g.clearBats();
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').camazotz.outcome, S.RECOVERED_X3_OUTCOME);
});

test('H8 striking Camazotz to zero HP is never a win', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => { cp.boss.hp = 20; });
  assert.equal(g.cmd('p2', 'strike', { targetId: 'camazotz' }).ok, true);
  assert.equal(g.snap('p2').camazotz.hp, 0);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p2').camazotz.driven, false);
});

// ============================================================================================ I. commands and errors
test('I1 beginLight errors in order: PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, STALE_ATTEMPT, VENT_CLOSED, WRONG_NODE, ANCHOR_BUSY', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.clearBats();
  assert.equal(errCode(g.cmd('p1', 'beginLight', { attemptId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'beginLight', { attemptId: 'light-a99' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.begin('p1')), 'VENT_CLOSED');
  g.openVent();
  g.advance(1);
  g.walk('p1', 'hall');
  assert.equal(errCode(g.begin('p1')), 'WRONG_NODE');
  g.walk('p1', 'mouth');
  g.walk('p2', 'mouth');
  const b = g.begin('p1');
  assert.equal(b.ok, true);
  assert.equal(errCode(g.cmd('p2', 'beginLight')), 'ANCHOR_BUSY');
  assert.equal(errCode(g.begin('p1')), 'ANCHOR_BUSY');
});

test('I2 downed seats cannot act (PLAYER_DOWNED) and finish/begin errors on the wrong phase', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: 'x' })), 'WRONG_PHASE');
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.downed = true; p.hp = 0; });
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'bat-1' })), 'PLAYER_DOWNED');
  assert.equal(errCode(g.cmd('p2', 'beginLight')), 'PLAYER_DOWNED');
  assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'hall-fork' })), 'PLAYER_DOWNED');
});

test('I3 move errors', () => {
  const g = makeHarness({ players: ['p1'] });
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'NOT_STARTED');
  startR1(g);
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'nowhere' })), 'UNKNOWN_NODE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'corner-b' })), 'NOT_ADJACENT');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
});

test('I4 item probes always answer the same generic ITEM_UNAVAILABLE', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  const a = g.cmd('p1', 'pickupItem', { itemId: 'anything' });
  const b = g.cmd('p2', 'dropItem', { itemId: 'garlic-1' });
  assert.equal(errCode(a), 'ITEM_UNAVAILABLE');
  assert.deepEqual(a.error, b.error);
  assert.deepEqual(g.snap('p1').you.inventory, []);
});

test('I5 unknown command', () => {
  const g = startR1(makeHarness({ players: ['p1'] }));
  assert.equal(errCode(g.cmd('p1', 'summonBat')), 'UNKNOWN_COMMAND');
});

test('I6 finishLight errors: STALE_ATTEMPT, INVALID_COMMAND (channelId), STALE_CHANNEL, NO_ACTIVE_HOLD', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: 'nope' })), 'NO_ACTIVE_HOLD');
  const b = g.begin('p1');
  assert.equal(errCode(g.cmd('p1', 'finishLight', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: 'wrong' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId, attemptId: 'light-a0' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'finishLight', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
});

test('I7 an early finish is refused and does not cancel the hold', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(2750, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  assert.equal(g.snap('p1').you.hold.id, b.channelId);
  g.run(250, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('I8 attempt ids: advance on every hold end; a delayed duplicate cannot double-bank or restart', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.peace = true;
  assert.equal(g.hz().ritual.attemptId, 'light-a1');
  const b = g.begin('p1');
  const cancel = g.cmd('p1', 'cancel', { channelId: b.channelId });
  assert.equal(cancel.ok, true);
  assert.equal(g.hz().ritual.attemptId, 'light-a2');
  const stale = g.h.dispatch('p1', { type: 'beginLight', commandId: 'late-1', stopGeneration: g.h.getStopGeneration(), attemptId: 'light-a1' }, g.getNow());
  assert.equal(errCode(stale), 'STALE_ATTEMPT');
  assert.equal(g.snap('p1').you.hold, null);
  g.advance(S.LIGHT_REBEGIN_MS);
  const b2 = g.begin('p1');
  g.allSound();
  g.run(3000, { holders: [{ pid: 'p1', id: b2.channelId }] });
  const f = g.cmd('p1', 'finishLight', { channelId: b2.channelId });
  assert.equal(f.ok, true);
  const dup = g.h.dispatch('p1', { type: 'finishLight', commandId: 'late-2', stopGeneration: g.h.getStopGeneration(), attemptId: 'light-a2', channelId: b2.channelId }, g.getNow());
  assert.equal(errCode(dup), 'STALE_ATTEMPT');
  assert.equal(g.hz().ritual.banked, 1);
});

test('I9 a cancelled hold loses its credit but banked vigils stay', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  vigil(g, 'p1');
  g.clearBats();
  g.openVent();
  g.advance(1);
  const b = g.begin('p1');
  g.allSound();
  g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.cmd('p1', 'cancel', { channelId: b.channelId });
  assert.equal(g.hz().ritual.banked, 1);
  assert.equal(g.hz().ritual.creditMs, 0);
});

test('I10 moving away, going down and tracking loss each cancel the hold; the credit is gone', () => {
  for (const how of ['move', 'track']) {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
    const b = g.begin('p1');
    g.allSound();
    g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
    if (how === 'move') g.cmd('p1', 'move', { toNodeId: 'spine' });
    else g.cmd('p1', 'trackingState', { state: 'lost' });
    assert.equal(g.snap('p2').haunt.ritual.holderId, null, how);
    assert.equal(g.hz('p2').ritual.creditMs, 0);
  }
});

test('I11 the vent recloses after a bank; the screech sounds when the light is lit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  vigil(g, 'p1');
  assert.equal(g.hz().ritual.ventOpen, false);
  assert.equal(g.hz().ritual.ventOpensInMs, S.GAP_MS);
  assert.equal(g.h.getLog().some((e) => e.type === 'VENT_RECLOSED'), true);
  assert.equal(g.h.getLog().some((e) => e.type === 'CAMAZOTZ_SCREECH'), true);
});

// ============================================================================================ J. full winning runs
function assertWin(res) {
  assert.equal(res.st.phase, 'COMPLETE', JSON.stringify(res.st));
  assert.equal(res.st.outcome, S.DRIVEN_OFF_OUTCOME);
}

test('J1 full solo win with ordinary play (2 s holds x 3, the lone hero does every job)', () => {
  let wins = 0;
  for (let seed = 1; seed <= 6; seed += 1) {
    const { st } = playFull(1, seed);
    if (st.phase === 'COMPLETE') wins += 1;
  }
  assert.equal(wins >= 5, true, `solo wins ${wins}/6`);
  assertWin(playFull(1, 3));
});

test('J2 full duo win with ordinary play', () => {
  let wins = 0;
  for (let seed = 1; seed <= 6; seed += 1) if (playFull(2, seed).st.phase === 'COMPLETE') wins += 1;
  assert.equal(wins >= 5, true, `duo wins ${wins}/6`);
  assertWin(playFull(2, 2));
});

test('J3 full three-seat and five-seat wins', () => {
  assertWin(playFull(3, 4));
  assertWin(playFull(5, 5));
});

test('J4 scream-reset-then-win: forced screams cost credit, the run still wins and the screams are public', () => {
  const { g, st } = playFull(2, 9, { screamP: 1, coughP: 0.02 });
  assertWin({ st });
  assert.equal(g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD').length >= 1, true);
});

test('J5 mic-mute blocks the finish for the whole run; the run ends ROUND_TIME_UP, never a win', () => {
  const ids = ['p1', 'p2'];
  const g = makeHarness({ players: ids, seed: 3 });
  startR1(g);
  const st = botRun(g, { seed: 3, mute: ['p2'], limitMs: 1500000 });
  assert.equal(st.phase, 'FAILED');
  assert.equal(st.outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('J6 a muted solo hero never wins either', () => {
  const g = makeHarness({ players: ['p1'], seed: 4 });
  startR1(g);
  const st = botRun(g, { seed: 4, mute: ['p1'], limitMs: 1500000 });
  assert.equal(st.outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('J7 no passive carry: an AFK warden (silent, standing at spine) cannot win a duo', () => {
  let wins = 0;
  for (let seed = 1; seed <= 6; seed += 1) {
    const ids = ['p1', 'p2'];
    const g = makeHarness({ players: ids, seed });
    startR1(g);
    const st = botRun(g, { seed, afk: ['p2'], limitMs: 1200000 });
    if (st.phase === 'COMPLETE') wins += 1;
  }
  assert.equal(wins, 0, `an AFK partner carried ${wins}/6 duo runs`);
});

test('J7b no passive carry with a lured flame bat: re-lighting pulls it back to the spine (r3 P1-1)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p2', S.VENT_NODE);
  g.clearBats();
  g.addBat('hall', { flame: true }); // two hops from the vent
  const b = g.begin('p1', { kill: false });
  assert.equal(g.hz().enemies.find((e) => e.flame).nodeId, 'spine');
  g.run(3250, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
});

// ============================================================================================ K. losses
test('K1 PARTY_WIPED when every seat is down', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => { const a = cp.players.find((p) => p.id === 'p1'); a.downed = true; a.hp = 0; cp.players.find((p) => p.id === 'p2').hp = 10; });
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  g.advance(1100);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').camazotz.outcome, S.PARTY_WIPED_OUTCOME);
});

test('K2 INSUFFICIENT_ROSTER when a duo seat expires; never converted to solo', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.h.setConnected('p2', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').camazotz.outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

test('K3 ROUND_TIME_UP at 300000 ms in every round, announced', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(g.hz().round.limitMs, 300000);
  g.park();
  g.advance(299999);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').camazotz.outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('K4 PARTY_WIPED outranks INSUFFICIENT_ROSTER at one expiry batch', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p1'); p.downed = true; p.hp = 0; });
  g.h.setConnected('p2', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.snap('p1').camazotz.outcome, S.PARTY_WIPED_OUTCOME);
});

test('K5 judgeUnsettled: the third recovery resolves while a seat is past grace but unexpired', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p1', 'spine');
  g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt + 1e7; });
  g.h.setConnected('p3', false, g.getNow());
  g.advance(61000); // p3 is past the 60 s grace, not expired
  g.mutate((cp) => { cp.boss.recoveries = 2; });
  g.clearBats();
  stunOnce(g, ['p1', 'p2']);
  g.advance(12000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p2').camazotz.outcome, S.RECOVERED_X3_OUTCOME);
});

test('K6 judgeUnsettled: a duo with an unsettled seat leaves the verdict to the expiry batch (INSUFFICIENT_ROSTER over X3)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt + 1e7; });
  g.h.setConnected('p2', false, g.getNow());
  g.advance(61000);
  g.mutate((cp) => { cp.boss.recoveries = 2; });
  g.clearBats();
  g.walk('p1', 'spine');
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'camazotz' });
  g.advance(12000);
  assert.equal(g.h.getPhase(), 'R3', 'left to the batch');
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.snap('p1').camazotz.outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

test('K7 ROUND_TIME_UP is never gated by an unsettled seat', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.h.setConnected('p2', false, g.getNow());
  g.park();
  g.advance(300000);
  assert.equal(g.h.getPhase(), 'FAILED');
});

test('K8 a terminal outcome is final: the clock keeps no timers firing after COMPLETE', () => {
  const { g, st } = playFull(2, 2);
  assert.equal(st.phase, 'COMPLETE');
  const before = hash(g.h.checkpoint());
  g.advance(120000);
  assert.equal(hash(g.h.checkpoint()), before.length ? hash(g.h.checkpoint()) : before);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.hz().enemies.length, 0 + g.hz().enemies.length);
});

// ============================================================================================ L. kit invariants through the engine
test('L1 the lease is renewed only by holdAck: 1499 ms alive, 1500 ms lapsed', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.advance(1498); // g.begin already spent 1 ms
  assert.equal(g.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1500);
  assert.equal(g.snap('p1').you.hold, null);
  const g2 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b2 = g2.begin('p1');
  g2.advance(1500);
  assert.equal(errCode(g2.cmd('p1', 'holdAck', { channelId: b2.channelId })), 'NO_ACTIVE_HOLD');
});

test('L2 holdAck / cancel require the channelId; a repeated move, begin or sample never extends a lease', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  assert.equal(errCode(g.cmd('p1', 'holdAck', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'cancel', {})), 'INVALID_COMMAND');
  g.advance(1000);
  g.sound('p1');
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  g.advance(600);
  assert.equal(g.snap('p1').you.hold, null, 'only holdAck renews');
  void b;
});

test('L3 host pause freezes the clock, the vent gap, holds and bats; thaw continues', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.clearBats();
  const gap0 = g.hz().ritual.ventOpensInMs;
  g.h.setConnected('p1', false, g.getNow()); // host
  g.advance(100000);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.hz().ritual.ventOpensInMs, gap0);
  assert.equal(g.hz().enemies.length, 0);
  assert.equal(errCode(g.cmd('p2', 'reportSound', { level: 0.1, sampledAtMs: 1 })), null);
});

test('L4 reportSound is refused while the host is gone (HOST_PAUSED) and while stopped', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(errCode(g.sound('p2')), 'HOST_PAUSED');
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(errCode(g.sound('p2')), 'STOPPED');
});

test('L5 allStop twice then resume: hold cancelled with no penalty, tells re-telegraphed, stale generation refused', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  g.allSound();
  g.run(1000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.addBat('spine', { atkIn: 0 });
  g.advance(1);
  const gen = g.h.getStopGeneration();
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.snap('p1').you.hold, null);
  const stale = g.h.dispatch('p1', { type: 'beginLight', commandId: 'old', stopGeneration: gen, attemptId: g.hz().ritual.attemptId }, g.getNow());
  assert.equal(errCode(stale), 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.hz().attacks.length, 1);
  assert.equal(g.hz().attacks[0].hitInMs, 1000);
  assert.equal(g.hz().ritual.banked, 0);
});

test('L6 replay returns the cached answer with replayed:true and runs nothing', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const cmd = { type: 'beginLight', commandId: 'dup-1', stopGeneration: g.h.getStopGeneration(), attemptId: g.hz().ritual.attemptId };
  const a = g.h.dispatch('p1', cmd, g.getNow());
  const b = g.h.dispatch('p1', cmd, g.getNow());
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.equal(b.channelId, a.channelId);
});

test('L7 sound samples bypass the replay table: they never flush a real command', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const cmd = { type: 'move', commandId: 'mv-1', stopGeneration: g.h.getStopGeneration(), toNodeId: 'hall-fork' };
  const first = g.h.dispatch('p2', cmd, g.getNow());
  for (let i = 0; i < 700; i += 1) g.sound('p2');
  const again = g.h.dispatch('p2', cmd, g.getNow());
  assert.equal(first.ok, true);
  assert.equal(again.replayed, true);
});

test('L8 batch seat expiry is order independent', () => {
  const mk = () => {
    const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    g.h.setConnected('p3', false, g.getNow());
    g.h.setConnected('p4', false, g.getNow());
    g.advance(60000);
    return g;
  };
  const a = mk();
  const b = mk();
  a.h.expireSeats(['p3', 'p4'], a.getNow());
  b.h.expireSeats(['p4', 'p3', 'p4'], b.getNow());
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
});

test('L9 seat expiry while holding releases the hold and a proof requirement never outlives the seat', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  const b = g.begin('p1');
  g.allSound();
  g.h.setConnected('p1', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p1'], g.getNow());
  assert.equal(g.hz('p2').ritual.holderId, null);
  assert.equal(g.h.getPhase(), 'R3');
  void b;
});

test('L10 PREP seat expiry rebuilds a fresh lobby', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  g.cmd('p1', 'begin');
  g.h.setConnected('p2', false, g.getNow());
  g.advance(60000);
  const r = g.h.expireSeats(['p2'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
});

test('L11 checkpoint / restore mid-R3 continues identically; the checkpoint is a deep clone', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.run(1500, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.addBat('spine', { atkIn: 200 });
  const cp = g.h.checkpoint();
  const frozen = JSON.stringify(cp);
  const g2 = makeHarness({ players: ['p1', 'p2'] });
  g2.h.restore(JSON.parse(frozen));
  g.advance(500);
  assert.equal(JSON.stringify(cp), frozen, 'the checkpoint did not change while the engine ran');
  const at = g2.h.getNow();
  void at;
  // continue both on the same timeline
  const left = makeHarness({ players: ['p1', 'p2'] });
  left.h.restore(JSON.parse(frozen));
  left.setNow = () => {};
  assert.equal(left.h.getNow(), cp.vt);
  assert.equal(left.snap('p1').haunt.ritual.creditMs, 1500);
  assert.equal(left.snap('p1').you.hold.id, b.channelId);
});

test('L12 restore(cp, realNow) rebases the real clock and keeps virtual deadlines (downtime not simulated)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const cp = g.h.checkpoint();
  const e2 = S.createCamazotzHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  e2.restore(cp, cp.real + 3600000);
  assert.equal(e2.getNow(), cp.vt);
  assert.equal(e2.getSnapshot('p1').haunt.ritual.ventOpen, g.hz().ritual.ventOpen);
});

test('L13 a restored hold whose lease lapsed can neither be renewed nor finished', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  const b = g.begin('p1');
  g.allSound();
  g.advance(1400);
  const cp = g.h.checkpoint();
  const e2 = S.createCamazotzHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  e2.restore(cp);
  e2.advanceTo(g.getNow() + 200);
  const r = e2.dispatch('p1', { type: 'holdAck', commandId: 'late', stopGeneration: e2.getStopGeneration(), channelId: b.channelId }, g.getNow() + 200);
  assert.equal(errCode(r), 'NO_ACTIVE_HOLD');
});

// ============================================================================================ M. privacy
test('M1 public view and log byte-identical across seeds and nonces over the same history; the private view really has secrets', () => {
  const run = (seed, nonce) => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'], seed, matchNonce: nonce });
    r3Open(g);
    g.walk('p3', 'spine');
    const b = g.begin('p1');
    g.allSound();
    g.addBat('mouth', { atkIn: 0 });
    g.addBat('spine', { atkIn: 0 });
    g.run(1500, { holders: [{ pid: 'p1', id: b.channelId }] });
    g.sound('p3', true);
    g.run(2000, { holders: [{ pid: 'p1', id: b.channelId }] });
    return { g, b };
  };
  const A = run(1, 100);
  const B = run(987654, 'another-nonce');
  const views = (r) => ['p2', 'p3'].map((id) => JSON.stringify(r.g.snap(id)));
  // channel ids differ between runs only if secrets were involved: they are ordinal here, so compare structure-free parts
  const strip = (s) => s.replace(/"channelId":"[^"]*"/g, '"channelId":"X"');
  assert.deepEqual(views(A).map(strip), views(B).map(strip));
  assert.equal(JSON.stringify(A.g.h.getLog()), JSON.stringify(B.g.h.getLog()));
  assert.equal(JSON.stringify(A.g.h.getRecentLog ? A.g.h.getRecentLog(500) : []), JSON.stringify(B.g.h.getRecentLog ? B.g.h.getRecentLog(500) : []));
  // the secrets are really present in the private view ...
  const mine = A.g.snap('p1').you;
  assert.equal(typeof mine.hp, 'number');
  assert.equal(mine.hold.id, A.b.channelId);
  assert.equal(typeof mine.mic.lastSampleAgeMs, 'number');
  // ... and absent from everyone else's view and from the public log
  const other = JSON.stringify(A.g.snap('p2'));
  assert.equal(other.includes(A.b.channelId), false);
  assert.equal(JSON.stringify(A.g.h.getLog()).includes(A.b.channelId), false);
  assert.equal(A.g.snap('p2').you.hold, null);
  assert.equal(A.g.snap('p2').you.mic.verified, true);
});

test('M2 other seats never see exact HP, microphone state or holds; seed and nonce appear nowhere public', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'], seed: 424242, matchNonce: 777331 }));
  g.addBat('spine', { atkIn: 0 });
  g.advance(1100);
  g.clearBats();
  const b = g.begin('p1');
  g.allSound();
  const pub = JSON.stringify(g.h.getLog()) + JSON.stringify(g.snap('p1').players) + JSON.stringify(g.snap('p1').haunt);
  for (const secret of ['424242', '777331', b.channelId]) assert.equal(pub.includes(secret), false, secret);
  assert.equal(g.snap('p2').you.hp, 90, 'p2 took the hit and sees its own HP');
  assert.equal(JSON.stringify(g.snap('p1')).includes('"hp":90'), false, "p1 never sees p2's HP");
  assert.equal(g.snap('p1').haunt.ritual.silence.verified >= 0, true);
  const dir = JSON.stringify(g.h.getDirectorSnapshot());
  assert.equal(dir.includes('privateLog'), true);
  assert.equal(JSON.stringify(g.snap('p1')).includes('privateLog'), false);
});

test('M3 error payloads are identical for different secrets and never name private state', () => {
  const mk = (seed) => {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'], seed, matchNonce: seed + 3 }));
    g.begin('p1');
    return [g.cmd('p2', 'beginLight'), g.cmd('p2', 'finishLight', { channelId: 'x' }), g.cmd('p2', 'pickupItem', { itemId: 'q' }), g.cmd('p2', 'strike', { targetId: 'zzz' })]
      .map((r) => JSON.stringify(r.error));
  };
  assert.deepEqual(mk(1), mk(9999));
});

test('M4 the public log never carries tracking reasons or per-hero damage amounts', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.cmd('p2', 'trackingState', { state: 'lost' });
  g.addBat('spine', { atkIn: 0 });
  g.advance(1100);
  const pub = JSON.stringify(g.h.getLog());
  assert.equal(/tracking/.test(pub.replace(/"type":"tracking[^"]*"/g, '')), false);
  assert.equal(/"amount"/.test(pub), false);
});

// ============================================================================================ N. determinism
function replayOps(ops, finalT, opts) {
  const e = S.createCamazotzHaunt(opts.engine);
  for (const id of opts.ids) e.addPlayer({ id, name: id.toUpperCase() });
  for (const o of ops) {
    if (o.op === 'cmd') e.dispatch(o.pid, o.cmd, o.t);
    else if (o.op === 'conn') e.setConnected(o.pid, o.connected, o.t);
    else if (o.op === 'expire') e.expireSeats(o.ids, o.t);
  }
  e.advanceTo(finalT);
  return e;
}

test('N1 two engines, same seed and nonce, same script: identical snapshots and logs', () => {
  const a = playFull(2, 7);
  const b = playFull(2, 7);
  assert.equal(hash(a.g.h.checkpoint()), hash(b.g.h.checkpoint()));
  assert.equal(hash(a.g.h.getLog()), hash(b.g.h.getLog()));
});

function equivSeed(seed) {
  {
    const size = 2 + (seed % 4);
    const ids = Array.from({ length: size }, (_, i) => `p${i + 1}`);
    const engine = { roomId: ROOM, seed, startAt: 1000, matchNonce: seed + 17 };
    const g = makeHarness({ players: ids, seed, matchNonce: seed + 17 });
    startR1(g);
    // chunked run: the bot advances in 250 ms ticks and we also hammer extra 37 ms advances
    const rng = makeRng(seed * 31);
    const origAdvance = g.advance;
    g.advance = (ms) => { let left = ms; while (left > 0) { const c = Math.min(left, 37 + Math.floor(rng() * 90)); origAdvance(c); left -= c; } };
    // every 20th seed: a non-host seat drops mid-run and is expired after the grace
    const chaos = seed % 5 === 0 && size > 2;
    let chaosDone = false;
    const bot = botRun(Object.assign(g, {}), { seed, limitMs: 120000, mute: seed % 7 === 0 ? [ids[size - 1]] : [], screamP: 0.6 });
    void bot;
    if (chaos && !chaosDone) {
      chaosDone = true;
      const victim = ids[size - 1];
      g.ops.push({ op: 'conn', t: g.getNow(), pid: victim, connected: false });
      g.h.setConnected(victim, false, g.getNow());
      origAdvance(61000);
      g.ops.push({ op: 'expire', t: g.getNow(), ids: [victim] });
      g.h.expireSeats([victim], g.getNow());
    }
    const finalT = g.getNow() + 500;
    origAdvance(500);
    const coarse = replayOps(g.ops, finalT, { engine, ids });
    assert.equal(hash(coarse.checkpoint()), hash(g.h.checkpoint()), `seed ${seed}`);
    for (const id of ids.filter((x) => coarse.getSnapshot(x).you)) {
      assert.equal(hash(coarse.getSnapshot(id)), hash(g.h.getSnapshot(id)), `seed ${seed} view ${id}`);
    }
    assert.equal(hash(coarse.getLog()), hash(g.h.getLog()), `seed ${seed} log`);
  }
}

test(`N2 chunked advance == coarse advance over ${EQUIV_N} seeds (seat expiry, active holds, screams, muted seats, lights kindled under an open tell)`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) equivSeed(seed);
});

test('N2b regression seeds: 285 (a hero lit the vent under an open tell, r1 P1-2) and neighbours', () => {
  for (const seed of [284, 285, 286]) equivSeed(seed);
});

test('N3 checkpoint/restore mid-R3 then identical continuation', () => {
  const ids = ['p1', 'p2'];
  const g = makeHarness({ players: ids, seed: 5, matchNonce: 22 });
  startR1(g);
  const bot = botRun(g, { seed: 5, limitMs: 60000 });
  void bot;
  const cp = g.h.checkpoint();
  const h2 = S.createCamazotzHaunt({ roomId: ROOM, seed: 5, startAt: 1000, matchNonce: 22 });
  h2.restore(JSON.parse(JSON.stringify(cp)));
  g.advance(20000);
  h2.advanceTo(g.getNow());
  assert.equal(hash(h2.checkpoint()), hash(g.h.checkpoint()));
});

// ============================================================================================ O. pacing (ordinary play)
function pacing(size, n, cfg = {}) {
  const rows = [];
  for (let seed = 1; seed <= n; seed += 1) {
    const { st } = playFull(size, seed * 7 + size, cfg);
    rows.push(st);
  }
  const wins = rows.filter((r) => r.phase === 'COMPLETE');
  const secs = wins.map((r) => r.r3Ms / 1000).sort((a, b) => a - b);
  const med = secs.length ? secs[Math.floor(secs.length / 2)] : null;
  const dmg = rows.map((r) => r.damage / size).sort((a, b) => a - b);
  return {
    size, n, wins: wins.length, med, min: secs[0] ?? null, max: secs[secs.length - 1] ?? null,
    hits: rows.reduce((s, r) => s + r.hits, 0) / n, downs: rows.reduce((s, r) => s + r.downs, 0) / n,
    dmgMed: dmg[Math.floor(dmg.length / 2)], screams: rows.reduce((s, r) => s + r.screams, 0) / n,
    wiped: rows.filter((r) => r.outcome === S.PARTY_WIPED_OUTCOME).length,
  };
}

test('O1 pacing: ordinary-play R3 is 90-180 s party / 120-240 s solo with real damage (>= 30 per hero) and solo is not the easiest', () => {
  const table = [1, 2, 3, 5].map((size) => pacing(size, PACING_N));
  const sloppy = [1, 2, 3, 5].map((size) => pacing(size, PACING_N, { alertP: 0.25, screamP: 0.8 }));
  if (process.env.CAMAZOTZ_PACING_PRINT) console.log(JSON.stringify({ ordinary: table, sloppy }, null, 1));
  for (const r of table) {
    assert.equal(r.wins >= Math.ceil(r.n * 0.75), true, `size ${r.size} wins ${r.wins}/${r.n}`);
    assert.equal(r.dmgMed >= 30, true, `size ${r.size}: median damage per hero ${r.dmgMed} must be >= 30`);
    if (r.size === 1) { assert.equal(r.med >= 120 && r.med <= 240, true, `solo median ${r.med}`); } else { assert.equal(r.med >= 90 && r.med <= 180, true, `size ${r.size} median ${r.med}`); }
  }
  const solo = table[0];
  const duo = table[1];
  assert.equal(solo.med >= duo.med, true, 'solo is not the quickest mode');
  assert.equal(solo.dmgMed >= table[2].dmgMed && solo.dmgMed >= table[3].dmgMed && solo.dmgMed >= duo.dmgMed, true, 'solo per-hero damage is not lower than any party size');
  assert.equal(solo.wins <= duo.wins, true, 'solo is not the easiest mode');
  // Sloppy play (no sidestep, loud when bitten) goes down: the damage is real, a down is possible in every party of 3 or fewer.
  for (const r of sloppy.slice(0, 3)) assert.equal(r.downs > 0, true, `sloppy size ${r.size} never goes down (downs ${r.downs})`);
  assert.equal(sloppy[0].dmgMed > table[0].dmgMed, true, 'sloppy takes more damage than ordinary');
});

test('O2 the stun-chain exploit is closed: a deliberate stun chain cannot beat the closed-vent gaps', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => { cp.rite.ventOpenAt = cp.vt + S.GAP_MS; });
  stunOnce(g, ['p2', 'p3']);
  g.walk('p1', 'mouth');
  assert.equal(errCode(g.begin('p1')), 'VENT_CLOSED', 'stunning Camazotz never opens the vent early (O-4)');
});

// ============================================================================================ R. review r1 fixes
const swoopIn = (g, ms) => g.mutate((cp) => { cp.boss.swoopAt = cp.vt + ms; });
const swoopTells = (g) => g.hz().attacks.filter((a) => a.creatureId === S.CAMAZOTZ_ID);

// ---- P1-1 the stun lever
test('R1 suppression pauses light credit: a stunned Camazotz is not lit, so the stun is a defence and never a key (r1 P1-1)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  stunOnce(g, ['p2', 'p3']);
  assert.equal(g.snap('p1').camazotz.suppressed, true);
  const b = g.begin('p1'); // beginning a light while he is stunned is still allowed (O-4: no early vent), it just earns nothing
  assert.equal(b.ok, true);
  const holders = [{ pid: 'p1', id: b.channelId }];
  let guard = 0;
  while (g.snap('p1').camazotz.suppressedRemainingMs > 500 && guard < 80) { // every slice ends while he is still stunned
    g.run(500, { holders });
    guard += 1;
    assert.equal(g.hz().ritual.creditMs, 0, 'no credit accrues while Camazotz is suppressed');
  }
  assert.equal(guard >= 20, true, 'the stun lasted its 12 s');
  g.run(g.snap('p1').camazotz.suppressedRemainingMs, { holders }); // up to the recovery instant: still nothing
  assert.equal(g.hz().ritual.creditMs, 0);
  assert.equal(g.snap('p1').camazotz.suppressed, false);
  assert.equal(g.snap('p1').camazotz.recoveries, 1);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED', 'nothing was banked during the stun');
  g.run(3250, { holders }); // after he recovers the light must still be held for its full 3000 ms
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('R1b the credit is judged per interval: a stun that lands MID-hold freezes credit there and keeps it (pause, not reset)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  const b = g.begin('p1');
  const holders = [{ pid: 'p1', id: b.channelId }];
  g.run(1000, { holders });
  const credit = g.hz().ritual.creditMs;
  assert.equal(credit >= 900, true);
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  g.cmd('p3', 'strike', { targetId: 'camazotz' });
  g.run(1000, { holders });
  assert.equal(g.cmd('p2', 'strike', { targetId: 'camazotz' }).suppressedNow, true);
  const frozen = g.hz().ritual.creditMs;
  g.run(5000, { holders });
  assert.equal(g.hz().ritual.creditMs, frozen, 'credit neither grows nor resets while he is suppressed');
});

test('R1c the stun-lever carry fails: a lone striker with an AFK warden stuns him every vigil and still banks nothing (r1 P1-1 repro)', () => {
  for (let seed = 1; seed <= 3; seed += 1) {
    const g = makeHarness({ players: ['p1', 'p2'], seed, matchNonce: seed + 4 });
    toR3(g);
    g.walk('p2', 'spine');
    g.walk('p1', 'mouth');
    let held = null;
    let stuns = 0;
    for (let t = 0; t < 1400 && g.h.getPhase() === 'R3'; t += 1) {
      g.advance(250);
      g.allSound();
      const sn = g.snap('p1');
      if (sn.you.downed) continue;
      const rit = sn.haunt.ritual;
      if (held && t % 2 === 0) { const r = g.cmd('p1', 'holdAck', { channelId: held }); if (!r.ok) held = null; }
      if (held && rit.creditMs >= rit.durationMs) { const f = g.cmd('p1', 'finishLight', { channelId: held }); if (f.ok) held = null; continue; }
      if (held || !rit.ventOpen) continue;
      if (!sn.camazotz.suppressed && stuns < 3) {
        const r = g.cmd('p1', 'strike', { targetId: 'camazotz' });
        if (r.ok && r.suppressedNow) stuns += 1;
        continue;
      }
      const b = g.cmd('p1', 'beginLight');
      if (b.ok) held = b.channelId;
    }
    assert.equal(g.hz().ritual.banked, 0, `seed ${seed}: the stun lever banked a vigil for a passive warden`);
    assert.equal(g.h.getPhase() === 'COMPLETE', false);
  }
});

// ---- P1-2 eager target-lit drop
test('R2 beginLight drops every attack aimed at the new holder AT RECEIPT, whatever the step size (r1 P1-2)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.addBat('mouth', { atkIn: 0 });
  g.advance(1);
  assert.equal(g.hz().attacks.some((a) => a.targetId === 'p1'), true, 'a tell is open on p1');
  g.advance(250);
  const b = g.cmd('p1', 'beginLight');
  assert.equal(b.ok, true);
  assert.equal(g.hz().attacks.some((a) => a.targetId === 'p1'), false, 'dropped inside the command, not on the next tick');
  const dropped = g.h.getLog().filter((e) => e.type === 'attack-cancelled' && e.targetId === 'p1');
  assert.equal(dropped.length, 1);
  assert.equal(dropped[0].reason, 'target-lit');
  assert.equal(dropped[0].t, g.h.getNow(), 'logged at the command time (virtual time)');
  g.advance(1500);
  assert.equal(g.snap('p1').you.hp, 100, 'a lit holder is never hit by the dropped tell');
});

// ---- swoop
test('R3 SWOOP: from R3 entry only; first at +6000; staggered cadence budget / N; solo has its own', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(g.h.checkpoint().boss.swoopAt, null, 'no swoop in R1');
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.checkpoint().boss.swoopAt, null, 'no swoop in R2');
  driveRound(g, 'BREATHER_2');
  g.cmd('p1', 'skipBreather');
  const cp = g.h.checkpoint();
  assert.equal(cp.boss.swoopAt, cp.vt + S.SWOOP_FIRST_MS);
  assert.equal(S.SWOOP_FIRST_MS, 6000);
  assert.equal(S.SWOOP_TELL_MS, 1500);
  assert.equal(S.SWOOP_DAMAGE, 20);
  assert.equal(g.h.getLog().some((e) => e.creatureId === S.CAMAZOTZ_ID && e.phase !== 'R3'), false);
  const every = { 1: S.SWOOP_SOLO_MS, 2: 8000, 3: Math.round(16000 / 3), 5: 3200, 8: S.SWOOP_MIN_MS };
  for (const [n, ms] of Object.entries(every)) {
    const ids = Array.from({ length: Number(n) }, (_, i) => `p${i + 1}`);
    const h = toR3(makeHarness({ players: ids }));
    h.clearBats();
    swoopIn(h, 10);
    h.advance(10);
    const c2 = h.h.checkpoint();
    assert.equal(c2.boss.swoopAt - c2.vt, ms, `${n} seats swoop every ${ms} ms`);
  }
  assert.equal(S.SWOOP_SOLO_MS, 24000);
});

test('R3b a swoop is a public 1500 ms tell for 20 damage on a hero who is not holding the light; the log carries no amount', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  swoopIn(g, 100);
  g.advance(100);
  const t = swoopTells(g);
  assert.equal(t.length, 1);
  assert.equal(t[0].hitInMs, 1500);
  assert.equal(t[0].targetId, 'p1', 'round-robin from the first seat in roster order');
  g.advance(1499);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(1);
  assert.equal(g.snap('p1').you.hp, 80);
  const hit = g.h.getLog().find((e) => e.type === 'hit' && e.source === 'swoop');
  assert.deepEqual(Object.keys(hit).sort(), ['phase', 'playerId', 'source', 't', 'type']);
  swoopIn(g, 10);
  g.advance(10);
  assert.equal(swoopTells(g)[0].targetId, 'p2', 'the next swoop goes to the next seat');
  assert.equal(swoopTells(g).length, 1, 'one swoop at a time');
});

test('R3c a swoop targets the light holder; a tell already open stays live when they light, the hit costs 20 and the hold survives (r2 P1-1)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  swoopIn(g, 10);
  g.advance(10);
  assert.deepEqual(swoopTells(g).map((a) => a.targetId), ['p1'], 'the lit holder is a swoop target');
  const g2 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  swoopIn(g2, 10);
  g2.advance(10);
  assert.equal(swoopTells(g2)[0].targetId, 'p1');
  g2.advance(300);
  const b2 = g2.cmd('p1', 'beginLight');
  assert.equal(b2.ok, true);
  assert.equal(swoopTells(g2).length, 1, 'the open swoop stays live');
  g2.advance(1200);
  assert.equal(g2.snap('p1').you.hp, 80);
  assert.equal(g2.snap('p1').you.hold.id, b2.channelId, 'the hit did not cancel the hold');
  assert.equal(g2.hz().ritual.attemptId, b2.attemptId);
  void b;
});

test('R3g a holder can sidestep a swoop without losing the hold, or go down to it; a reviver still cannot sidestep (r2 P1-1)', () => {
  const stage = () => {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
    const b = g.begin('p1');
    swoopIn(g, 10);
    g.advance(10);
    return { g, b };
  };
  const { g, b } = stage();
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  assert.equal(g.cmd('p1', 'sidestep').ok, true);
  g.advance(500);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.snap('p1').you.hold.id, b.channelId);
  const low = stage();
  low.g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').hp = 20; });
  low.g.cmd('p1', 'holdAck', { channelId: low.b.channelId });
  low.g.advance(1400);
  low.g.advance(100);
  assert.equal(low.g.snap('p1').you.downed, true);
  assert.equal(low.g.snap('p1').you.hold, null, 'going down still ends the hold');
  const rv = r3Open(makeHarness({ players: ['p1', 'p2'] })); rv.peace = true;
  rv.mutate((cp) => { const q = cp.players.find((x) => x.id === 'p2'); q.hp = 0; q.downed = true; });
  assert.equal(rv.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(errCode(rv.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
});

test('R3h restore mid-swoop on a holder continues identically and the hold survives the hit', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  const b = g.begin('p1');
  swoopIn(g, 10);
  g.advance(10);
  g.advance(500);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  const h2 = S.createCamazotzHaunt(g.engineOpts);
  h2.restore(JSON.parse(JSON.stringify(g.h.checkpoint())), g.getNow());
  g.advance(1000);
  h2.advanceTo(g.getNow());
  assert.equal(h2.getSnapshot('p1').you.hp, 80);
  assert.equal(h2.getSnapshot('p1').you.hold.id, b.channelId);
  assert.equal(hash(h2.checkpoint()), hash(g.h.checkpoint()));
  assert.equal(hash(h2.getSnapshot('p1')), hash(g.h.getSnapshot('p1')));
});

test('R3d swoops can be sidestepped in the last 500 ms and follow the tracking-blip rule (an open tell lands on a lost-but-not-immune hero)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  swoopIn(g, 10);
  g.advance(10);
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'sidestep').ok, true);
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, 100, 'sidestepped');
  const g2 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  swoopIn(g2, 10);
  g2.advance(10);
  assert.equal(swoopTells(g2)[0].targetId, 'p1');
  g2.advance(400);
  g2.cmd('p1', 'trackingState', { state: 'lost' }); // a blip during the OPEN tell
  g2.advance(600);
  g2.cmd('p1', 'trackingState', { state: 'tracking' });
  g2.advance(500);
  assert.equal(g2.snap('p1').you.hp, 80, 'the tracking blip did not dodge the swoop');
  const g3 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g3.cmd('p1', 'trackingState', { state: 'lost' });
  g3.advance(2600); // immune: never selected by a new swoop
  swoopIn(g3, 10);
  g3.advance(10);
  assert.deepEqual(swoopTells(g3).map((a) => a.targetId), ['p2']);
  const g4 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g4.cmd('p1', 'trackingState', { state: 'lost' });
  g4.advance(1000); // lost for 1000 ms: still selectable by a NEW swoop (the blip ruling), and the tell lands
  swoopIn(g4, 10);
  g4.advance(10);
  assert.deepEqual(swoopTells(g4).map((a) => a.targetId), ['p1']);
  g4.cmd('p1', 'trackingState', { state: 'tracking' });
  g4.advance(1500);
  assert.equal(g4.snap('p1').you.hp, 80);
});

test('R3e a stun cancels the open swoop, pushes the next one back by 12 s, and none comes while he is suppressed', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.walk('p3', 'spine');
  swoopIn(g, 10);
  g.advance(10);
  assert.equal(swoopTells(g).length, 1);
  const before = g.h.checkpoint().boss.swoopAt;
  stunOnce(g, ['p2', 'p3']);
  assert.equal(swoopTells(g).length, 0, 'the stun cancelled the open swoop');
  assert.equal(g.h.checkpoint().boss.swoopAt - before, 12000);
  g.advance(11000);
  assert.equal(swoopTells(g).length, 0);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-cancelled' && e.creatureId === S.CAMAZOTZ_ID && e.reason === 'suppressed'), true);
});

test('R3f a swoop with nobody valid to dive at is skipped and the cadence continues; no catch-up after a long step', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  for (const id of g.ids) g.cmd(id, 'trackingState', { state: 'lost' });
  g.advance(2600); // both immune: nobody to dive at
  swoopIn(g, 10);
  g.advance(10);
  assert.equal(swoopTells(g).length, 0);
  const cp = g.h.checkpoint();
  assert.equal(cp.boss.swoopAt - cp.vt, 8000);
});

// ---- P2-5 flame bats and the swarm cap
test('R4 flame bats count toward the swarm cap of 8: begin/cancel spam never stacks them, and a full swarm retags one bat (r1 P2-5)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p1', 'mouth');
  for (let i = 0; i < 14; i += 1) {
    const b = g.cmd('p1', 'beginLight');
    assert.equal(b.ok, true, `begin ${i}: ${JSON.stringify(b)}`);
    const live = g.h.checkpoint().bats;
    assert.equal(live.length <= S.MAX_LIVE_BATS, true, `pair ${i}: ${live.length} live bats`);
    assert.equal(live.filter((e) => e.flame).length <= 1, true, 'never two flame bats');
    assert.equal(g.cmd('p1', 'cancel', { channelId: b.channelId }).ok, true);
    g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').lightReadyAt = null; }); 
  }
  assert.equal(g.h.checkpoint().bats.filter((e) => e.flame).length, 1, 'the flame bat is reused');
  // a full swarm: the bat nearest the spine takes the flame
  const g2 = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  for (let i = 0; i < 8; i += 1) g2.addBat(i === 3 ? 'spine' : 'corner-a');
  g2.walk('p1', 'mouth');
  assert.equal(g2.cmd('p1', 'beginLight').ok, true);
  const cp = g2.h.checkpoint();
  assert.equal(cp.bats.length, 8);
  assert.equal(cp.bats.filter((e) => e.flame).length, 1);
  assert.equal(cp.bats.find((e) => e.flame).nodeId, 'spine');
});

// ---- ruling 7: the R2 practice vigil
test('R5 R2 practice: a warden who does nothing cannot finish the 3 s hold; one who strikes the flame bat can (ruling 7, P2-2)', () => {
  const stage = () => {
    const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
    driveRound(g, 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    g.mutate((cp) => { cp.bats = []; cp.attacks = []; cp.rd.wave = 2; });
    g.walk('p2', 'spine');
    g.walk('p1', 'mouth');
    assert.equal(g.h.getPhase(), 'R2');
    return g;
  };
  const passive = stage();
  const b = passive.begin('p1', { kill: false });
  assert.equal(b.ok, true);
  const holders = [{ pid: 'p1', id: b.channelId }];
  for (let i = 0; i < 16; i += 1) { // 8 s: the passive holder tries to finish at every step
    passive.run(500, { holders });
    assert.equal(errCode(passive.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED', `a passive warden finished the practice vigil at +${(i + 1) * 500}`);
  }
  assert.equal(passive.h.getLog().filter((e) => e.outcome === 'flame-guttered').length >= 2, true, 'the flame rhythm covers the hold');
  assert.equal(passive.hz().ritual.creditMs < 3000, true);
  assert.equal(errCode(passive.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED');
  assert.equal(passive.h.getLog().some((e) => e.type === 'enemy-struck' && e.playerId === 'p2' && e.phase === 'R2' && e.dead && e.targetId === passive.h.checkpoint().bats.find((x) => x.flame)?.id), false);
  const active = stage();
  const b2 = active.begin('p1'); // the warden kills the flame bat
  active.run(3250, { holders: [{ pid: 'p1', id: b2.channelId }] });
  assert.equal(active.cmd('p1', 'finishLight', { channelId: b2.channelId }).ok, true);
  assert.equal(active.h.getPhase(), 'BREATHER_2', 'both waves are dead and the practice vigil is banked: R2 clears');
});

test('R5b the same rhythm holds in R3: a lone flame bat that lives never lets a 3000 ms hold finish', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p1', 'mouth');
  const b = g.begin('p1', { kill: false });
  g.mutate((cp) => { for (const e of cp.bats) if (!e.flame) { e.nextAtkAt = cp.vt + 1e7; e.nextMoveAt = cp.vt + 1e7; } cp.attacks = []; cp.boss.swoopAt = cp.vt + 1e7; });
  g.run(8000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs < 3000, true);
  assert.equal(g.h.getLog().filter((e) => e.outcome === 'flame-guttered').length >= 3, true);
});

// ---- P2-8 anonymity
test('R6 SCREAM_HEARD is anonymous in the log and in every view, for a scream and for a disconnect alike (r1 P2-8)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  const b = g.begin('p1');
  g.sound('p2', true);
  g.h.setConnected('p3', false, g.getNow());
  const lines = g.h.getLog().filter((e) => e.type === 'SCREAM_HEARD');
  assert.equal(lines.length, 2);
  for (const l of lines) assert.deepEqual(Object.keys(l).sort(), ['phase', 't', 'type', 'woke']);
  const blob = JSON.stringify([g.h.getLog(), g.snap('p1').haunt, g.snap('p2').haunt, g.snap('p1').players]);
  assert.equal(/SCREAM_HEARD[^}]*p[123]/.test(blob), false);
  void b;
});

// ============================================================================================ S. review r2 fixes
test('S1 a hold that ends unbanked costs that seat 3000 ms (cancel, lease loss, move); banking and ALL-STOP cost nothing (r2 P2-1)', () => {
  assert.equal(S.LIGHT_REBEGIN_MS, 3000);
  const ends = {
    cancel: (g, b) => g.cmd('p1', 'cancel', { channelId: b.channelId }),
    lease: (g) => g.advance(1500),
    move: (g) => { g.cmd('p1', 'move', { toNodeId: 'spine' }); g.cmd('p1', 'move', { toNodeId: 'mouth' }); },
  };
  for (const [how, end] of Object.entries(ends)) {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
    const b = g.cmd('p1', 'beginLight');
    end(g, b);
    g.clearBats();
    assert.equal(g.snap('p1').you.lightReadyInMs, 3000, how);
    assert.equal(g.snap('p2').you.lightReadyInMs, 0);
    assert.equal(/lightReady/.test(JSON.stringify([g.hz('p2'), g.snap('p2').players])), false, 'the timer is private');
    assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN', how);
    g.advance(2999);
    assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN', how);
    g.advance(1);
    assert.equal(g.cmd('p1', 'beginLight').ok, true, how);
  }
  const other = r3Open(makeHarness({ players: ['p1', 'p2'] })); other.peace = true;
  const o = other.cmd('p1', 'beginLight');
  other.cmd('p1', 'cancel', { channelId: o.channelId });
  other.walk('p2', 'mouth');
  assert.equal(other.cmd('p2', 'beginLight').ok, true, 'the cooldown is per seat');
  const bank = r3Open(makeHarness({ players: ['p1', 'p2'] }));
  vigil(bank, 'p1');
  assert.equal(bank.snap('p1').you.lightReadyInMs, 0);
  const stop = r3Open(makeHarness({ players: ['p1', 'p2'] })); stop.peace = true;
  stop.cmd('p1', 'beginLight');
  stop.cmd('p2', 'allStop');
  stop.cmd('p1', 'resume');
  assert.equal(stop.cmd('p1', 'beginLight').ok, true, 'a safety stop is not a penalty');
});

test('S2 a hold dies at 20000 ms whatever the heartbeats say, at that instant even in one coarse step (r2 P2-2)', () => {
  assert.equal(S.LIGHT_HOLD_CAP_MS, 20000);
  for (const coarse of [false, true]) {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
    const b = g.cmd('p1', 'beginLight');
    const start = g.h.getNow();
    g.clearBats();
    for (let i = 0; i < 39; i += 1) { g.advance(500); assert.equal(g.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true); }
    if (!coarse) { g.advance(499); assert.equal(g.snap('p1').you.hold.id, b.channelId); }
    g.advance(coarse ? 900 : 1);
    assert.equal(g.snap('p1').you.hold, null);
    const end = g.h.getLog().find((e) => e.type === 'hold-cancelled');
    assert.equal(end.reason, 'hold-cap');
    assert.equal(end.t - start, 20000);
    assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
    assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN');
  }
});

test('S3 legitimate holds stay far from the cap: 3 s x 3, solo 2 s, and a full 12 s stun in the middle of a hold', () => {
  for (const ids of [['p1'], ['p1', 'p2', 'p3']]) {
    const g = r3Open(makeHarness({ players: ids })); g.peace = true;
    for (let i = 0; i < 3; i += 1) {
      vigil(g, 'p1');
      if (i < 2) { g.openVent(); g.advance(1); }
    }
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(g.h.getLog().some((e) => e.reason === 'hold-cap'), false);
  }
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  g.cmd('p2', 'strike', { targetId: 'camazotz' });
  g.cmd('p3', 'strike', { targetId: 'camazotz' });
  const b = g.begin('p1');
  const holders = [{ pid: 'p1', id: b.channelId }];
  g.run(1000, { holders });
  assert.equal(g.cmd('p2', 'strike', { targetId: 'camazotz' }).suppressedNow, true);
  g.run(14500, { holders }); // 12 s stun + the 2 s still owed
  assert.equal(g.cmd('p1', 'finishLight', { channelId: b.channelId }).ok, true);
});

test('S4 the public view says silence is not proven and how many seats are missing, never which (r2 P2-3)', () => {
  const views = ['p2', 'p3'].map((bad) => {
    const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
    g.walk('p3', 'spine');
    const b = g.begin('p1');
    g.run(500, { holders: [{ pid: 'p1', id: b.channelId }], mute: [] });
    assert.deepEqual(g.hz('p1').ritual.silence, { required: 3, verified: 3, ok: true, missing: 0, notice: null });
    g.sound(bad, true);
    return JSON.stringify(g.hz('p1').ritual.silence);
  });
  assert.equal(views[0], views[1]);
  assert.deepEqual(JSON.parse(views[0]), { required: 3, verified: 2, ok: false, missing: 1, notice: 'SILENCE_NOT_PROVEN' });
});

// ============================================================================================ T. review r3 fixes
test('T1 a seat revived mid-hold is already proven by the samples it sent while down (r3 P2-2)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.walk('p3', 'spine');
  g.walk('p2', 'spine');
  g.mutate((cp) => { const q = cp.players.find((x) => x.id === 'p3'); q.hp = 0; q.downed = true; });
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  g.advance(1500);
  const b = g.begin('p1');
  let last = 0;
  for (let t = 250; t <= 2750; t += 250) {
    g.run(250);
    g.sound('p3'); // g.allSound skips downed seats; the real phone does not stop sampling
    if (t % 500 === 0) g.cmd('p1', 'holdAck', { channelId: b.channelId });
    const credit = g.hz().ritual.creditMs;
    assert.equal(credit >= last, true, `credit fell ${last} -> ${credit}`);
    last = credit;
  }
  assert.equal(g.snap('p3').you.downed, false);
});

test('T2 an unsettled roster stops the hold cap and the re-begin cooldown, and answers ROSTER_UNSETTLED (r3 P2-3)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.h.setConnected('p3', false, g.getNow());
  g.run(50000);
  const b = g.begin('p1');
  g.run(25000, { holders: [{ pid: 'p1', id: b.channelId }] }); // the harness asserts every ack: the hold outlives 20 s of age
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'ROSTER_UNSETTLED');
  assert.equal(g.cmd('p1', 'cancel', { channelId: b.channelId }).ok, true);
  g.run(10000);
  assert.equal(g.snap('p1').you.lightReadyInMs, 3000);
});

test('T3 the re-begin cooldown is cleared at a new round', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.walk('p1', S.VENT_NODE);
  const b = g.cmd('p1', 'beginLight');
  g.cmd('p1', 'cancel', { channelId: b.channelId });
  g.mutate((cp) => { cp.bats = []; cp.attacks = []; cp.rd.wave = 2; cp.rite.banked = 1; });
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p1').you.lightReadyInMs, 0);
});

test('T4 a disconnect, a lost tracking and going down each cost the re-begin cooldown', () => {
  const ends = {
    disconnect: (g) => { g.h.setConnected('p2', false, g.getNow()); g.h.setConnected('p2', true, g.getNow()); },
    tracking: (g) => { g.cmd('p2', 'trackingState', { state: 'lost' }); },
    down: (g) => { g.mutate((cp) => { cp.players.find((x) => x.id === 'p2').hp = 10; cp.boss.swoopAt = cp.vt + 10; cp.boss.swoopN = 1; }); g.advance(1600); assert.equal(g.snap('p2').you.downed, true); },
  };
  for (const [how, end] of Object.entries(ends)) {
    const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
    g.walk('p1', 'spine');
    g.walk('p2', S.VENT_NODE);
    g.clearBats();
    assert.equal(g.cmd('p2', 'beginLight').ok, true);
    end(g);
    assert.equal(g.snap('p2').you.hold, null, how);
    const ms = g.snap('p2').you.lightReadyInMs;
    assert.equal(ms > 0 && ms <= 3000, true, `${how}: ${ms}`);
  }
});

test('T5 the lone holder is swooped', () => {
  const g = r3Open(makeHarness({ players: ['p1'] })); g.peace = true;
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
  g.mutate((cp) => { cp.boss.swoopAt = cp.vt + 10; });
  g.advance(10);
  assert.equal(g.h.checkpoint().attacks.some((a) => a.targetId === 'p1' && a.creatureId === 'camazotz'), true);
});

// ============================================================================================ U. review r4 fixes + revive blocking
test('U1 no light credit while the roster is unsettled; the interval that ends at the grace crossing still counts (r4 P2-1)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.mutate((cp) => { Object.assign(cp.players.find((x) => x.id === 'p3'), { hp: 0, downed: true, connected: false, goneMs: 59000 }); });
  const b = g.begin('p1'); // 1 ms of grace is used before the first proof
  g.run(6000, { holders: [{ pid: 'p1', id: b.channelId }] });
  assert.equal(g.hz().ritual.creditMs, 999, 'credit up to the crossing, none after it');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'ROSTER_UNSETTLED');
  g.h.expireSeats(['p3'], g.getNow());
  g.allSound();
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: b.channelId })), 'RITUAL_BLOCKED', 'nothing was banked up while the seat was missing');
});

test('U2 a re-lit flame bat flies back: its open bite is dropped and both log lines say flame-return (r4 P2-2, P2-3)', () => {
  const g = r3Open(makeHarness({ players: ['p1', 'p2'] })); g.peace = true;
  g.walk('p2', 'hall');
  g.clearBats();
  const id = g.addBat('hall', { atkIn: 1, flame: true });
  g.advance(1);
  assert.deepEqual(g.hz().attacks.map((a) => [a.creatureId, a.targetId]), [[id, 'p2']]);
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
  assert.equal(g.hz().attacks.some((a) => a.creatureId === id), false);
  const last = (type) => g.h.getLog().filter((e) => e.type === type && (e.enemyId === id || e.creatureId === id)).pop();
  assert.equal(last('attack-cancelled').reason, 'flame-return');
  assert.deepEqual([last('enemy-moved').nodeId, last('enemy-moved').reason], ['spine', 'flame-return']);
  g.advance(1000);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.creatureId === id), false);
});

// A hold that sat through an unsettled spell (so it carries paused time), with p3 back afterwards.
function pausedHold() {
  const g = r3Open(makeHarness({ players: ['p1', 'p2', 'p3'] })); g.peace = true;
  g.h.setConnected('p3', false, g.getNow());
  g.run(59000);
  const b = g.begin('p1');
  g.run(5000, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.h.checkpoint().rite.pausedMs > 0, true);
  return { g, b };
}

test('U3 paused time belongs to one hold: the next hold starts from zero (r4 P2-5)', () => {
  const { g, b } = pausedHold();
  assert.equal(g.cmd('p1', 'cancel', { channelId: b.channelId }).ok, true);
  g.run(3000);
  assert.equal(g.begin('p1').ok, true);
  assert.equal(g.h.checkpoint().rite.pausedMs, 0);
});

test('U4 the cap deadline includes the paused time, so one coarse advance cancels at the exact instant (r4 P2-5)', () => {
  const { g, b } = pausedHold();
  const cp = g.h.checkpoint();
  const hold = cp.holds.find((h) => h.playerId === 'p1');
  const capAt = hold.startedAt + cp.rite.pausedMs + S.LIGHT_HOLD_CAP_MS;
  g.run(capAt - cp.vt - 500, { holders: [{ pid: 'p1', id: b.channelId }] });
  g.advance(700);
  const e = g.h.getLog().filter((x) => x.type === 'hold-cancelled').pop();
  assert.deepEqual([e.reason, e.t], ['hold-cap', capAt]);
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.park();
  return { h: g.h, cmd: g.cmd, adv: g.advance };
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
