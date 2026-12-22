'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const G = require('./golem-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = G.createGolemHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;

  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({
    type,
    commandId: `cmd-${++seq}`,
    stopGeneration: h.getStopGeneration(),
  }, fields), now);

  const advance = (ms) => {
    now += ms;
    h.advanceTo(now);
  };

  function shortestPath(fromId, toId) {
    if (fromId === toId) return [];
    const g = h.getGraph();
    const prev = new Map([[fromId, null]]);
    const q = [fromId];
    while (q.length) {
      const cur = q.shift();
      for (const nxt of g.get(cur).connections) {
        if (g.get(nxt).forbidden || prev.has(nxt)) continue;
        prev.set(nxt, cur);
        if (nxt === toId) {
          const out = [];
          let k = toId;
          while (k !== fromId) {
            out.unshift(k);
            k = prev.get(k);
          }
          return out;
        }
        q.push(nxt);
      }
    }
    throw new Error(`No path from ${fromId} to ${toId}`);
  }

  function walkTo(pid, targetNodeId, { respectRedLight = false } = {}) {
    const snap = h.getSnapshot(pid);
    const cur = snap.you.nodeId;
    for (const step of shortestPath(cur, targetNodeId)) {
      if (respectRedLight) {
        const s = h.getSnapshot(pid);
        if (s.haunt.golem.lightState === 'RED') {
          advance(s.haunt.golem.lightRemainingMs);
        }
      }
      const res = cmd(pid, 'move', { toNodeId: step });
      assert.equal(res.ok, true, `move ${pid} -> ${step} failed: ${JSON.stringify(res)}`);
    }
  }

  function phaseOrder(log) {
    const out = [];
    for (const e of log) {
      if (out[out.length - 1] !== e.phase) out.push(e.phase);
    }
    return out;
  }

  return {
    h,
    cmd,
    advance,
    walkTo,
    shortestPath,
    phaseOrder,
    getNow: () => now,
    setNow: (t) => { now = t; },
  };
}

function parkGolemAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  cp.nextGolemChargeAt = cp.vt + 60000;
  h.restore(cp);
}

function setupPrepAndStartR1(opts = {}) {
  const g = makeHarness(opts);
  const players = opts.players || ['p1', 'p2'];
  assert.equal(g.h.getPhase(), 'LOBBY');
  if (players.includes('p2')) {
    assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  }
  const beginRes = g.cmd('p1', 'begin');
  assert.equal(beginRes.ok, true);
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? G.BOSS_HP_SOLO : G.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 clay-ward/weapon items are picked up
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up iron-chisel at hall, then mezuzah-ward at corner-a
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'iron-chisel' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'mezuzah-ward' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'clay-mallet' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupMallet !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'clay-mallet' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
  } else {
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 2);
  }

  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function clearActiveEnemies(g, fighterId = 'p1') {
  const startPhase = g.h.getPhase();
  const startWave = g.h.getSnapshot(fighterId).haunt.wave ? g.h.getSnapshot(fighterId).haunt.wave.index : null;
  while (true) {
    if (g.h.getPhase() !== startPhase) break;
    const snap = g.h.getSnapshot(fighterId);
    const curWave = snap.haunt.wave ? snap.haunt.wave.index : null;
    if (curWave !== startWave) break;
    const alive = snap.haunt.enemies.filter((e) => e.alive);
    if (!alive.length) break;
    const target = alive[0];
    const incoming = snap.haunt.attacks.find((a) => a.targetId === fighterId);
    if (incoming) {
      g.cmd(fighterId, 'sidestep');
    }
    const fresh = g.h.getSnapshot(fighterId).haunt.enemies.find((e) => e.id === target.id);
    if (!fresh || !fresh.alive) continue;
    g.walkTo(fighterId, fresh.nodeId, { respectRedLight: true });
    const res = g.cmd(fighterId, 'strike', { targetId: fresh.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(G.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) {
      g.advance(G.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
}

function completeWipeHold(g, pid, startFields = {}) {
  const started = g.cmd(pid, 'beginWipe', startFields);
  assert.equal(started.ok, true, `beginWipe failed: ${JSON.stringify(started)}`);
  const { channelId } = started;
  // 3000ms hold with 1500ms lease -> heartbeat every 1000ms (2 heartbeats + final 1000ms)
  for (let i = 0; i < 2; i += 1) {
    g.advance(1000);
    const ack = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(ack.ok, true, `holdAck #${i + 1} failed: ${JSON.stringify(ack)}`);
  }
  g.advance(1000);
  const finished = g.cmd(pid, 'finishWipe', { channelId });
  assert.equal(finished.ok, true, `finishWipe failed: ${JSON.stringify(finished)}`);
  return finished;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkGolemAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < G.R2_WAVES; w += 1) {
    parkGolemAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function playPartyWipeWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });

  // R1: 3 Clay Sentinels spawn and patrol; clear all 3 with strike
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.scenarioId, 'H8-01.golem-wipe');
  assert.equal(r1Snap.golem.species, 'golem');
  assert.deepEqual(r1Snap.creature, r1Snap.golem);
  assert.deepEqual(r1Snap.haunt.boss, r1Snap.haunt.golem);
  assert.equal(r1Snap.haunt.golem.hp, G.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.golem.maxHp, G.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.golem.wipeNodeId, 'mouth');
  assert.equal(r1Snap.haunt.golem.suppressionThreshold, 50);
  assert.equal(r1Snap.haunt.golem.maxRecoveries, 3);
  assert.equal(r1Snap.haunt.enemies.length, G.R1_SENTINEL_COUNT);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'clay-sentinel' && e.alive));

  // Verify Clay Sentinels patrol deterministically
  parkGolemAt(g.h, 'mouth');
  g.advance(G.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'clay sentinels should patrol deterministically');

  // Clear all 3 Clay Sentinels -> BREATHER_1
  parkGolemAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // BREATHER_1: guest cannot skip; host skips to enter R2
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: Red-Light Scan is active; clear 2 waves x 2 Stone Wardens
  const r2StartSnap = g.h.getSnapshot('p1');
  assert.equal(r2StartSnap.haunt.golem.lightState, 'GREEN');
  assert.equal(r2StartSnap.haunt.golem.lightRemainingMs, G.LIGHT_DURATIONS_MS.GREEN);
  for (let w = 1; w <= G.R2_WAVES; w += 1) {
    assert.equal(g.h.getSnapshot('p1').haunt.wave.index, w);
    assert.equal(g.h.getSnapshot('p1').haunt.wave.total, G.R2_WAVES);
    parkGolemAt(g.h, 'corner-a');
    assert.equal(g.h.getSnapshot('p1').haunt.enemies.length, G.WARDENS_PER_WAVE);
    assert.ok(g.h.getSnapshot('p1').haunt.enemies.every((e) => e.kind === 'stone-warden'));
    clearActiveEnemies(g, 'p2');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance via 45s timer into R3, verifying play clock freezes during breather
  const vtBreather = g.h.getNow();
  g.advance(G.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: Golem at mouth -> p1 raises Mezuzah (+35) + base strike 'golem' (+20) = 55 >= 50 -> suppressed for 12s!
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  const mz = g.cmd('p1', 'useMezuzah');
  assert.equal(mz.ok, true);
  assert.equal(mz.amount, 35);
  assert.equal(mz.suppressed, false);
  assert.equal(mz.suppressionWindowDamage, 35);
  assert.equal(mz.hp, G.BOSS_HP_PARTY - 35);

  const st = g.cmd('p1', 'strike', { targetId: 'golem' });
  assert.equal(st.ok, true);
  assert.equal(st.damage, 20);
  assert.equal(st.suppressed, true);
  assert.equal(st.suppressedNow, true);
  assert.equal(st.wipeAvailable, true);
  assert.equal(st.golemState, 'Down');
  assert.equal(st.hp, G.BOSS_HP_PARTY - 55);

  const supSnap = g.h.getSnapshot('p1');
  assert.equal(supSnap.haunt.golem.suppressed, true);
  assert.equal(supSnap.haunt.golem.suppressedRemainingMs, G.SUPPRESSED_DURATION_MS);
  assert.equal(supSnap.haunt.golem.wipeAvailable, true);
  assert.equal(supSnap.golem.frozen, true);

  // Complete 3s forehead wipe at mouth
  const wipeRes = completeWipeHold(g, 'p1');
  assert.equal(wipeRes.completed, true);
  assert.equal(wipeRes.outcome, 'GOLEM_WIPED');
  assert.equal(wipeRes.itemId, 'iron-chisel');
  assert.equal(wipeRes.usesRemaining, 1, 'iron-chisel is reusable and never consumed');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.scenarioId, 'H8-01.golem-wipe');
  assert.equal(finalSnap.round.state, 'COMPLETE');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.golem.outcome, 'GOLEM_WIPED');
  assert.equal(finalSnap.haunt.boss.outcome, 'GOLEM_WIPED');
  assert.equal(g.h.getCampaign().completedRounds.length, 3);
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
  return g;
}

// ---------------------------------------------------------------- 1. Purity, constants & exports parity
test('purity and exports parity: zero Date.now/Math.random, exact H8-01 constants, snapshot schema, and API surface', () => {
  const src = fs.readFileSync(path.join(__dirname, 'golem-haunt.js'), 'utf8');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'golem-haunt.js must not call Date.now()');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'golem-haunt.js must not call Math.random()');

  assert.equal(G.createHaunt, G.createGolemHaunt);
  assert.equal(G.SCENARIO_ID, 'H8-01.golem-wipe');
  assert.equal(G.WIPE_NODE, 'mouth');
  assert.equal(G.WIPE_DURATION_MS, 3000);
  assert.equal(G.MAX_RECOVERIES, 3);
  assert.equal(G.BOSS_HP_PARTY, 200);
  assert.equal(G.BOSS_HP_SOLO, 100);
  assert.equal(G.SUPPRESS_DAMAGE, 50);
  assert.equal(G.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(G.SUPPRESSED_DURATION_MS, 12000);
  assert.ok(G.ATTACK_CONFIG && G.ATTACK_CONFIG.CHARGE_TELEGRAPH_MS === 1500);
  assert.ok(Array.isArray(G.ITEMS) && G.ITEMS.length === 3);

  const h = G.createGolemHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  const requiredMethods = [
    'addPlayer', 'setConnected', 'setTrackingState', 'setPositions', 'dispatch',
    'advanceTo', 'getSnapshot', 'getPhase', 'getHost', 'getLog', 'getRecentLog',
    'isHostPaused', 'forceAllStop', 'expireSeat', 'getGraph', 'getStopGeneration',
    'getBrain', 'checkpoint', 'restore', 'reset', 'getNow', 'getCampaign',
  ];
  for (const m of requiredMethods) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  assert.ok(h.layout && h.layout.roomId === 'minotaur-room-a');

  // Verify haunt.golem & haunt.boss snapshot contract keys
  const snap = h.getSnapshot('none');
  const expectedKeys = [
    'hp', 'maxHp', 'suppressed', 'suppressedRemainingMs', 'suppressionWindowDamage',
    'suppressionThreshold', 'recoveries', 'maxRecoveries', 'wipeAvailable',
    'wipeNodeId', 'lightState', 'lightRemainingMs', 'outcome',
  ];
  for (const k of expectedKeys) {
    assert.ok(k in snap.haunt.golem, `missing haunt.golem.${k}`);
    assert.ok(k in snap.haunt.boss, `missing haunt.boss.${k}`);
  }
});

// ---------------------------------------------------------------- 2. Full multiplayer win flow
test('multiplayer 200-HP full win flow (LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> suppress -> 3s wipe -> GOLEM_WIPED)', () => {
  playPartyWipeWin('minotaur-room-a', 42);
});

// ---------------------------------------------------------------- 3. Full solo win flow with hands-free reportMotion wipe dwell
test('solo 100-HP full win flow on minotaur-room-b using clay-mallet strike + hands-free reportMotion gaze dwell wipe', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-b', seed: 77, players: ['p1'] });
  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.golem.maxHp, G.BOSS_HP_SOLO);
  assert.equal(r3Snap.haunt.golem.hp, G.BOSS_HP_SOLO);

  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  // p1 carries clay-mallet -> strike 'golem' deals 40 dmg; after 1s cooldown second strike deals 40 -> 80 >= 50 -> suppressed!
  const s1 = g.cmd('p1', 'strike', { targetId: 'golem' });
  assert.equal(s1.ok, true);
  assert.equal(s1.damage, 40);
  assert.equal(s1.malletBonus, 20);
  assert.equal(s1.hp, 60);
  assert.equal(s1.suppressed, false);

  g.advance(G.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  const s2 = g.cmd('p1', 'strike', { targetId: 'golem' });
  assert.equal(s2.ok, true);
  assert.equal(s2.hp, 20);
  assert.equal(s2.suppressed, true);
  assert.equal(s2.wipeAvailable, true);

  // Hands-free AR gaze dwell at mouth via reportMotion: auto-starts, refreshes lease, auto-completes at 3000ms
  const m0 = g.cmd('p1', 'reportMotion', { moving: false, speedMps: 0.02, gazingAtMouth: true });
  assert.equal(m0.ok, true);
  assert.equal(m0.wipe.status, 'started');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  g.advance(1000);
  const m1 = g.cmd('p1', 'reportMotion', { moving: false, speedMps: 0.01, gazingAtMouth: true });
  assert.equal(m1.ok, true);
  assert.equal(m1.wipe.status, 'holding');
  assert.equal(m1.wipe.remainingMs, 2000);

  g.advance(1000);
  const m2 = g.cmd('p1', 'reportMotion', { moving: false, speedMps: 0.03, gazingAtMouth: true });
  assert.equal(m2.ok, true);
  assert.equal(m2.wipe.status, 'holding');
  assert.equal(m2.wipe.remainingMs, 1000);

  g.advance(1000);
  const m3 = g.cmd('p1', 'reportMotion', { moving: false, speedMps: 0.01, gazingAtMouth: true });
  assert.equal(m3.ok, true);
  assert.equal(m3.wipe.status, 'completed');
  assert.equal(m3.wipe.outcome, 'GOLEM_WIPED');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.outcome, 'GOLEM_WIPED');
});

// ---------------------------------------------------------------- 4. 3-recovery failure (GOLEM_RECOVERED_X3) + 50% HP recovery heal
test('3 recoveries without wipe fail the haunt with GOLEM_RECOVERED_X3 and heal Golem to 50% HP on recovery', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 23, players: ['p1', 'p2'] });
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  // Recovery 1: knock Golem all the way to 0 HP (200 dmg), let 12s expire -> heals to 50% (100 HP), recoveries = 1
  const k1 = g.cmd('p1', 'hitGolem', { amount: 200 });
  assert.equal(k1.ok, true);
  assert.equal(k1.hp, 0);
  assert.equal(k1.suppressed, true);

  g.advance(G.SUPPRESSED_DURATION_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.recoveries, 0);
  g.advance(1);

  const afterR1 = g.h.getSnapshot('p1');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(afterR1.haunt.golem.suppressed, false);
  assert.equal(afterR1.haunt.golem.recoveries, 1);
  assert.equal(afterR1.haunt.golem.hp, 100, 'Golem heals to 50% of 200 maxHp');
  assert.equal(afterR1.haunt.golem.wipeAvailable, false);

  // Recovery 2: deal 80 dmg (hp -> 20), let 12s expire -> heals back to 100 HP, recoveries = 2
  parkGolemAt(g.h, G.WIPE_NODE);
  const k2 = g.cmd('p1', 'hitGolem', { amount: 80 });
  assert.equal(k2.ok, true);
  assert.equal(k2.suppressed, true);
  assert.equal(k2.hp, 20);
  g.advance(G.SUPPRESSED_DURATION_MS);

  const afterR2 = g.h.getSnapshot('p1');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(afterR2.haunt.golem.recoveries, 2);
  assert.equal(afterR2.haunt.golem.hp, 100);

  // Recovery 3: deal 50 dmg, let 12s expire -> recoveries === 3 -> FAILED GOLEM_RECOVERED_X3!
  parkGolemAt(g.h, G.WIPE_NODE);
  const k3 = g.cmd('p1', 'hitGolem', { amount: 50 });
  assert.equal(k3.ok, true);
  assert.equal(k3.suppressed, true);
  g.advance(G.SUPPRESSED_DURATION_MS);

  assert.equal(g.h.getPhase(), 'FAILED');
  const failedSnap = g.h.getSnapshot('p1');
  assert.equal(failedSnap.round.complete, true);
  assert.equal(failedSnap.haunt.golem.recoveries, 3);
  assert.equal(failedSnap.haunt.golem.outcome, 'GOLEM_RECOVERED_X3');
  assert.equal(failedSnap.haunt.boss.outcome, 'GOLEM_RECOVERED_X3');
  assert.equal(failedSnap.golem.state, 'Stopped');
  assert.equal(failedSnap.golem.frozen, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'HAUNT_OVER');
});

// ---------------------------------------------------------------- 5. 5-second suppression window decay
test('suppression requires 50 damage within 5000ms; stale damage decays cleanly', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 29, players: ['p1', 'p2'] });
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  // Deal 30 dmg at t=0 -> window damage = 30, not suppressed
  const h1 = g.cmd('p1', 'hitGolem', { amount: 30 });
  assert.equal(h1.ok, true);
  assert.equal(h1.suppressed, false);
  assert.equal(h1.suppressionWindowDamage, 30);

  // Advance 5001ms -> first hit decays out of 5s window
  g.advance(G.SUPPRESS_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.suppressionWindowDamage, 0);

  // Deal 30 dmg -> only 30 in window, still not suppressed
  parkGolemAt(g.h, G.WIPE_NODE);
  const h2 = g.cmd('p1', 'hitGolem', { amount: 30 });
  assert.equal(h2.ok, true);
  assert.equal(h2.suppressed, false);
  assert.equal(h2.suppressionWindowDamage, 30);

  // Deal 20 dmg 2000ms later (within 5s) -> 50 >= 50 -> suppressed!
  g.advance(2000);
  parkGolemAt(g.h, G.WIPE_NODE);
  const h3 = g.cmd('p1', 'hitGolem', { amount: 20 });
  assert.equal(h3.ok, true);
  assert.equal(h3.suppressed, true);
  assert.equal(h3.suppressedNow, true);
  assert.equal(h3.wipeAvailable, true);
});

// ---------------------------------------------------------------- 6. Mezuzah Ward (D61) boost, disruption, guard, cooldown, sanity, uses
test('Mezuzah Ward (D61): +35 suppression boost, RED-light disruption, suppressed guard, sanity/cooldown/uses enforcement', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 19, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');
  g.walkTo('p1', 'hall', { respectRedLight: true });

  // Non-bearer rejected
  assert.equal(g.cmd('p2', 'useMezuzah').error.code, 'ITEM_NOT_CARRIED');

  // Out of range (hall -> mouth is 3 hops > 1)
  assert.equal(g.cmd('p1', 'useMezuzah').error.code, 'OUT_OF_RANGE');

  // Move adjacent to Golem (spine is 1 hop from mouth) and advance into RED light
  g.walkTo('p1', 'spine', { respectRedLight: true });
  const toRed = g.h.getSnapshot('p1').haunt.golem.lightRemainingMs + G.LIGHT_DURATIONS_MS.YELLOW;
  g.advance(toRed);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'RED');

  // Use 1 of 3: deals +35, costs 10 sanity, sets 15s cooldown, disrupts RED light back to GREEN!
  parkGolemAt(g.h, 'mouth');
  const m1 = g.cmd('p1', 'useMezuzah');
  assert.equal(m1.ok, true);
  assert.equal(m1.amount, 35);
  assert.equal(m1.sanity, G.PLAYER_SANITY - 10);
  assert.equal(m1.usesRemaining, 2);
  assert.equal(m1.lightDisrupted, true);
  assert.equal(m1.lightState, 'GREEN');

  // Immediate reuse hits 15s cooldown
  assert.equal(g.cmd('p1', 'useMezuzah').error.code, 'ITEM_ON_COOLDOWN');

  // Finish suppression with 15 dmg -> while Golem is suppressed, useMezuzah is guarded (GOLEM_ALREADY_SUPPRESSED)
  // even after cooldown expires (tested via checkpoint manipulation of readyAt)
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 15 }).suppressed, true);
  const cpReady = g.h.checkpoint();
  cpReady.items.find((i) => i.id === 'mezuzah-ward').readyAt = 0;
  g.h.restore(cpReady);
  const guarded = g.cmd('p1', 'useMezuzah');
  assert.equal(guarded.ok, false);
  assert.equal(guarded.error.code, 'GOLEM_ALREADY_SUPPRESSED');
  assert.equal(g.h.getSnapshot('p1').items.find((i) => i.id === 'mezuzah-ward').uses, 2, 'must not burn Mezuzah charge while suppressed');
  assert.equal(g.h.getSnapshot('p1').you.sanity, G.PLAYER_SANITY - 10, 'must not burn sanity while suppressed');

  // Let Golem recover (12s) + cooldown clear; test low sanity rejection
  g.advance(G.SUPPRESSED_DURATION_MS);
  const cpLowSan = g.h.checkpoint();
  cpLowSan.players.find((p) => p.id === 'p1').sanity = 5;
  g.h.restore(cpLowSan);
  parkGolemAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'useMezuzah').error.code, 'INSUFFICIENT_SANITY');

  // Restore sanity and spend uses 2 and 3; 4th attempt returns ITEM_SPENT
  const cpFixSan = g.h.checkpoint();
  cpFixSan.players.find((p) => p.id === 'p1').sanity = 50;
  g.h.restore(cpFixSan);
  parkGolemAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'useMezuzah').usesRemaining, 1);

  g.advance(15000);
  parkGolemAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'useMezuzah').usesRemaining, 0);

  g.advance(15000);
  parkGolemAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'useMezuzah').error.code, 'ITEM_SPENT');
});

// ---------------------------------------------------------------- 7. Clay Mallet (+20 melee bonus vs Sentinels & Golem)
test('clay-mallet adds +20 melee bonus vs Clay Sentinels and Golem without consuming uses', () => {
  const g = setupPrepAndStartR1({ roomId: 'minotaur-room-a', seed: 11, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');

  // p1 (no mallet) deals 20 dmg to a 40-HP Clay Sentinel -> survives with 20 HP
  const s1 = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', s1.nodeId);
  const baseStrike = g.cmd('p1', 'strike', { targetId: s1.id });
  assert.equal(baseStrike.ok, true);
  assert.equal(baseStrike.damage, 20);
  assert.equal(baseStrike.malletBonus, 0);
  assert.equal(baseStrike.remainingHealth, 20);
  assert.equal(baseStrike.dead, false);

  // p2 (carries clay-mallet) deals 40 dmg to a full 40-HP Clay Sentinel -> instant kill!
  const s2 = g.h.getSnapshot('p2').haunt.enemies[1];
  g.walkTo('p2', s2.nodeId);
  const malletStrike = g.cmd('p2', 'strike', { targetId: s2.id });
  assert.equal(malletStrike.ok, true);
  assert.equal(malletStrike.damage, 40);
  assert.equal(malletStrike.malletBonus, 20);
  assert.equal(malletStrike.remainingHealth, 0);
  assert.equal(malletStrike.dead, true);

  const mallet = g.h.getSnapshot('p2').items.find((i) => i.id === 'clay-mallet');
  assert.equal(mallet.uses, 1);
  assert.equal(mallet.spent, false);
});

// ---------------------------------------------------------------- 8. Straight-line charge hit vs sidestep dodge & stumble
test('straight-line charges: un-dodged hit deals damage; physical sidestep dodges (TOO_EARLY vs LAST_MOMENT stumble) and reportMotion sidestep works', () => {
  const g = setupPrepAndStartR1({ seed: 67, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');
  const sentinelId = g.h.getSnapshot('p1').haunt.enemies[0].id;

  // 1) Un-dodged Clay Sentinel charge hits for 15 HP
  const hp0 = g.h.getSnapshot('p1').you.hp;
  const cpHit = g.h.checkpoint();
  cpHit.attacks.push({
    id: 'atk-sentinel-hit',
    kind: 'sentinel-charge',
    creatureId: sentinelId,
    targetId: 'p1',
    damage: G.ATTACK_CONFIG.SENTINEL_DAMAGE,
    startedAt: cpHit.vt,
    hitAt: cpHit.vt + G.ATTACK_CONFIG.CHARGE_TELEGRAPH_MS,
    gen: cpHit.stopGeneration,
  });
  g.h.restore(cpHit);
  g.advance(G.ATTACK_CONFIG.CHARGE_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, hp0 - G.ATTACK_CONFIG.SENTINEL_DAMAGE);

  // 2) Sidestep TOO_EARLY (< 500ms) avoids damage without stumbling
  const cpEarly = g.h.checkpoint();
  cpEarly.attacks.push({
    id: 'atk-early',
    kind: 'sentinel-charge',
    creatureId: sentinelId,
    targetId: 'p1',
    damage: 15,
    startedAt: cpEarly.vt,
    hitAt: cpEarly.vt + 1500,
    gen: cpEarly.stopGeneration,
  });
  g.h.restore(cpEarly);
  g.advance(200);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');
  assert.equal(early.outcome, 'turned');
  assert.equal(g.h.getSnapshot('p1').you.hp, hp0 - G.ATTACK_CONFIG.SENTINEL_DAMAGE);

  // 3) Sidestep LAST_MOMENT (>= 500ms) stumbles Sentinel for 2000ms
  const cpLate = g.h.checkpoint();
  cpLate.attacks.push({
    id: 'atk-late',
    kind: 'sentinel-charge',
    creatureId: sentinelId,
    targetId: 'p1',
    damage: 15,
    startedAt: cpLate.vt,
    hitAt: cpLate.vt + 1500,
    gen: cpLate.stopGeneration,
  });
  g.h.restore(cpLate);
  g.advance(600);
  const late = g.cmd('p1', 'sidestep');
  assert.equal(late.ok, true);
  assert.equal(late.timing, 'LAST_MOMENT');
  assert.equal(late.outcome, 'stumble');
  const tumbled = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === sentinelId);
  assert.equal(tumbled.stumbledUntil, g.h.getNow() + G.ATTACK_CONFIG.STUMBLE_MS);

  // 4) Hands-free reportMotion({ sidestep: true }) dodges a Golem charge and stumbles Golem!
  const cpGolem = g.h.checkpoint();
  cpGolem.attacks.push({
    id: 'atk-golem-charge',
    kind: 'golem-charge',
    creatureId: 'golem',
    targetId: 'p1',
    damage: G.ATTACK_CONFIG.GOLEM_CHARGE_DAMAGE,
    startedAt: cpGolem.vt,
    hitAt: cpGolem.vt + 1500,
    gen: cpGolem.stopGeneration,
  });
  g.h.restore(cpGolem);
  g.advance(700);
  const motionDodge = g.cmd('p1', 'reportMotion', { moving: true, sidestep: true });
  assert.equal(motionDodge.ok, true);
  assert.equal(motionDodge.sidestep.timing, 'LAST_MOMENT');
  assert.equal(motionDodge.sidestep.outcome, 'stumble');
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');
});

// ---------------------------------------------------------------- 9. Red-Light Scan rhythm: movement penalty vs physical stillness immunity
test('Red-Light Scan (GREEN 7s -> YELLOW 2s -> RED 4s): moving during RED deals 20 HP golem-gaze-hit; standing still avoids it completely', () => {
  const g = setupPrepAndStartR1({ seed: 41, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // Starts GREEN for 7000ms
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'GREEN');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightRemainingMs, 7000);

  // Walk to hall-fork during GREEN so adjacent moves to hall & spine are deterministic
  g.walkTo('p1', 'hall-fork');
  const hpStart = g.h.getSnapshot('p1').you.hp;
  const moveGreen = g.cmd('p1', 'move', { toNodeId: 'hall' });
  assert.equal(moveGreen.ok, true);
  assert.equal(moveGreen.gazeHit, false);
  assert.equal(g.h.getSnapshot('p1').you.hp, hpStart);

  // Exact boundary GREEN -> YELLOW at +7000ms
  g.advance(6999);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'GREEN');
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'YELLOW');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightRemainingMs, 2000);

  // Moving during YELLOW deals 0 gaze damage
  const moveYellow = g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  assert.equal(moveYellow.ok, true);
  assert.equal(moveYellow.gazeHit, false);
  assert.equal(g.h.getSnapshot('p1').you.hp, hpStart);

  // Exact boundary YELLOW -> RED at +2000ms
  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'RED');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightRemainingMs, 4000);

  // Standing physically still during RED avoids gaze hit completely!
  const stillRes = g.cmd('p1', 'reportMotion', { moving: false, speedMps: 0.05 });
  assert.equal(stillRes.ok, true);
  assert.equal(stillRes.still, true);
  assert.equal(stillRes.gazeHit, false);
  assert.equal(g.h.getSnapshot('p1').you.hp, hpStart);

  // Physically moving between nodes during RED triggers golem-gaze-hit for 20 HP!
  const moveRed = g.cmd('p1', 'move', { toNodeId: 'hall' });
  assert.equal(moveRed.ok, true);
  assert.equal(moveRed.gazeHit, true);
  assert.equal(g.h.getSnapshot('p1').you.hp, hpStart - 20);
  assert.ok(g.h.getLog().some((e) => e.type === 'golem-gaze-hit' && e.playerId === 'p1' && e.amount === 20));

  // Reporting motion above threshold during RED on p2 also triggers golem-gaze-hit for 20 HP!
  const p2Hp0 = g.h.getSnapshot('p2').you.hp;
  const motionRed = g.cmd('p2', 'reportMotion', { speedMps: 1.1 });
  assert.equal(motionRed.ok, true);
  assert.equal(motionRed.moving, true);
  assert.equal(motionRed.gazeHit, true);
  assert.equal(g.h.getSnapshot('p2').you.hp, p2Hp0 - 20);

  // After 4000ms RED returns to GREEN (7000ms)
  g.advance(4000);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'GREEN');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightRemainingMs, 7000);
});

// ---------------------------------------------------------------- 10. R3 3s wipe hold invariants
test('R3 3s wipe hold invariants: GOLEM_NOT_SUPPRESSED, lease expiry, walk-away cancel, damage cancel, Golem recovery cancel, no auto-confirm', () => {
  const g = fastForwardToR3({ seed: 37, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'corner-a');

  // Away from mouth -> WRONG_NODE
  g.walkTo('p1', 'hall', { respectRedLight: true });
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WRONG_NODE');

  // At mouth while Golem active -> GOLEM_NOT_SUPPRESSED
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'GOLEM_NOT_SUPPRESSED');

  // Suppress Golem
  parkGolemAt(g.h, G.WIPE_NODE);
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);

  // 1) Lease expiry at 1500ms without holdAck cancels hold, never consumes iron-chisel
  const h1 = g.cmd('p1', 'beginWipe');
  assert.equal(h1.ok, true);
  g.advance(G.HOLD_LEASE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');

  // 2) Cancel on walking away from mouth
  const h2 = g.cmd('p1', 'beginWipe');
  assert.equal(h2.ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.walkTo('p1', G.WIPE_NODE);

  // 3) Cancel on damage mid-hold
  const h3 = g.cmd('p1', 'beginWipe');
  assert.equal(h3.ok, true);
  const cpDmg = g.h.checkpoint();
  cpDmg.attacks.push({
    id: 'atk-interrupt',
    kind: 'warden-charge',
    creatureId: null,
    targetId: 'p1',
    damage: 10,
    startedAt: cpDmg.vt,
    hitAt: cpDmg.vt + 400,
    gen: cpDmg.stopGeneration,
  });
  g.h.restore(cpDmg);
  g.advance(400);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.h.getSnapshot('p1').you.hp, G.PLAYER_HP - 10);

  // 4) Cancel on Golem recovering when 12s suppression window expires
  const rem = g.h.getSnapshot('p1').haunt.golem.suppressedRemainingMs;
  g.advance(rem - 1000);
  const hRec = g.cmd('p1', 'beginWipe');
  assert.equal(hRec.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.suppressed, false);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.recoveries, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'golem-recovered'));

  // 5) Re-suppress: HOLD_TOO_SHORT before 3000ms AND no auto-confirm at 3000ms on explicit beginWipe; cancel works
  parkGolemAt(g.h, G.WIPE_NODE);
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);
  const h5 = g.cmd('p1', 'beginWipe');
  assert.equal(h5.ok, true);
  for (let i = 0; i < 2; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: h5.channelId }).ok, true);
  }
  g.advance(999);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: h5.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3', 'explicit wipe must not silently auto-confirm');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(g.cmd('p1', 'cancel', { channelId: h5.channelId }).cancelled, true);

  // 6) Hands-free reportMotion({ gazingAtMouth: false }) cancels active wipe cleanly
  const mStart = g.cmd('p1', 'reportMotion', { gazingAtMouth: true });
  assert.equal(mStart.wipe.status, 'started');
  const mStop = g.cmd('p1', 'reportMotion', { gazingAtMouth: false });
  assert.equal(mStop.wipe.status, 'cancelled');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);

  // Reusable iron-chisel untouched
  const chisel = g.h.getSnapshot('p1').items.find((i) => i.id === 'iron-chisel');
  assert.equal(chisel.uses, 1);
  assert.equal(chisel.spent, false);
});

function openWipe(downed = []) {
  const players = ['p1', 'p2', ...downed];
  const g = fastForwardToR3({ players });
  parkGolemAt(g.h, G.WIPE_NODE);
  for (const id of players) g.walkTo(id, G.WIPE_NODE, { respectRedLight: true });
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);
  if (downed.length) {
    const cp = g.h.checkpoint();
    for (const p of cp.players) {
      if (downed.includes(p.id)) Object.assign(p, { hp: 0, downed: true });
    }
    g.h.restore(cp);
  }
  return g;
}

// GolemWipeArPresenter sends gazeNodeId + gazeLocked. The unified host sets gazingAtMouth.
const mouthGaze = {
  speedMps: 0.01, isStill: true, steadyMs: 800, lateralImpulse: 0, verticalDipM: 0,
  gazeNodeId: G.WIPE_NODE, gazeLocked: true, gazeDwellMs: 750, gazingAtMouth: true,
};

test('wipe lease accepts only its owner and channel or live mouth gaze, never generic pose telemetry', () => {
  const g = openWipe();
  const first = g.cmd('p1', 'beginWipe');
  g.advance(1000);
  const body = { speedMps: 0.01, isStill: true, steadyMs: 60000, lateralImpulse: 0, verticalDipM: 0 };
  assert.equal(g.cmd('p1', 'reportMotion', body).wipe, null);
  assert.equal(g.cmd('p2', 'reportMotion', mouthGaze).wipe.error.code, 'WIPE_IN_PROGRESS');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: first.channelId }).error.code, 'NO_ACTIVE_HOLD');
  for (const channelId of [undefined, '', 'wrong']) {
    assert.equal(g.cmd('p1', 'holdAck', { channelId }).error.code, 'STALE_CHANNEL');
    assert.equal(g.cmd('p1', 'cancel', { channelId }).error.code, 'STALE_CHANNEL');
  }
  assert.equal(g.h.getSnapshot('p1').you.hold.leaseExpiresAt, first.leaseExpiresAt);
  g.advance(500);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: first.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const next = g.cmd('p1', 'reportMotion', mouthGaze).wipe;
  assert.equal(next.status, 'started');
  assert.notEqual(next.channelId, first.channelId);
  assert.equal(next.completeAt, g.h.getNow() + G.WIPE_DURATION_MS);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: first.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'cancel', { channelId: first.channelId }).error.code, 'STALE_CHANNEL');
});

test('wipe lease allows native gaze and 400 ms ACKs to cooperate, with a single finish', () => {
  for (const viaMotion of [true, false]) {
    const g = openWipe();
    const start = viaMotion ? g.cmd('p1', 'reportMotion', mouthGaze).wipe : g.cmd('p1', 'beginWipe');
    const { channelId } = start;
    assert.ok(channelId);
    for (let i = 1; i <= 7; i += 1) {
      g.advance(400);
      const renewal = i % 2 === 0
        ? g.cmd('p1', 'reportMotion', mouthGaze).wipe
        : g.cmd('p1', 'holdAck', { channelId });
      assert.equal(renewal.channelId, channelId);
      assert.equal(renewal.leaseExpiresAt, g.h.getNow() + G.HOLD_LEASE_MS);
    }
    assert.equal(g.cmd('p1', 'finishWipe', { channelId }).error.code, 'HOLD_TOO_SHORT');
    g.advance(200);
    assert.equal(g.cmd('p1', 'finishWipe').error.code, 'STALE_CHANNEL');
    assert.equal(g.cmd('p1', 'finishWipe', { channelId: 'old' }).error.code, 'STALE_CHANNEL');
    if (viaMotion) assert.equal(g.cmd('p1', 'finishWipe', { channelId }).completed, true);
    else assert.equal(g.cmd('p1', 'reportMotion', mouthGaze).wipe.status, 'completed');
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(g.h.getLog().filter((e) => e.type === 'golem-wiped').length, 1);
  }
});

test('wipe lease cannot be extended by replayed motion or replayed holdAck', () => {
  for (const viaMotion of [true, false]) {
    const g = openWipe();
    const { channelId } = g.cmd('p1', 'beginWipe');
    const renewal = () => g.cmd('p1', viaMotion ? 'reportMotion' : 'holdAck',
      { commandId: 'repeat', ...(viaMotion ? mouthGaze : { channelId }) });
    g.advance(1000);
    assert.equal(renewal().ok, true);
    g.advance(1000);
    assert.equal(renewal().replayed, true);
    g.advance(1000);
    assert.equal(g.cmd('p1', 'finishWipe', { channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getPhase(), 'R3');
  }
});

test('wipe lease stays capped after the 3 s duration and fresh gaze starts from zero at expiry', () => {
  const g = openWipe();
  const start = g.cmd('p1', 'beginWipe');
  for (const dt of [1499, 1499, 1001]) {
    g.advance(dt);
    const ack = g.cmd('p1', 'holdAck', { channelId: start.channelId });
    assert.equal(ack.leaseExpiresAt, Math.min(g.h.getNow(), start.completeAt) + G.HOLD_LEASE_MS);
  }
  g.advance(501);
  assert.equal(g.h.getNow(), start.completeAt + G.HOLD_LEASE_MS);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: start.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const next = g.cmd('p1', 'reportMotion', { ...mouthGaze, gazeDwellMs: 600000 }).wipe;
  assert.equal(next.status, 'started');
  assert.notEqual(next.channelId, start.channelId);
  assert.equal(next.completeAt, g.h.getNow() + G.WIPE_DURATION_MS);
});

test('wipe creation and renewal replies survive another player evicting the command cache and a restore', () => {
  for (const restore of [false, true]) {
    const g = openWipe();
    const startFields = { ...mouthGaze, commandId: 'start-gaze' };
    const start = g.cmd('p1', 'reportMotion', startFields);
    const { channelId } = start.wipe;
    const ackFields = { channelId, commandId: 'ack' };
    const gazeFields = { ...mouthGaze, commandId: 'renew-gaze' };

    g.advance(900);
    const ack = g.cmd('p1', 'holdAck', ackFields);
    assert.equal(ack.leaseExpiresAt, g.h.getNow() + G.HOLD_LEASE_MS);
    g.advance(100);
    const gaze = g.cmd('p1', 'reportMotion', gazeFields);
    assert.equal(gaze.wipe.status, 'holding');
    assert.equal(gaze.wipe.leaseExpiresAt, g.h.getNow() + G.HOLD_LEASE_MS);
    assert.equal(g.cmd('p1', 'holdAck', { commandId: 'invalid-ack' }).error.code, 'STALE_CHANNEL');
    for (let i = 0; i < 501; i += 1) g.cmd('p2', 'reportMotion');
    const cp = g.h.checkpoint();
    assert.ok(cp.seen.every(([key]) => key.startsWith('p2:')));
    if (restore) g.h.restore(JSON.stringify(cp));

    g.advance(1000);
    assert.deepEqual(g.cmd('p1', 'reportMotion', startFields), { ...start, replayed: true });
    assert.deepEqual(g.cmd('p1', 'holdAck', ackFields), { ...ack, replayed: true });
    assert.deepEqual(g.cmd('p1', 'reportMotion', gazeFields), { ...gaze, replayed: true });
    assert.equal(g.h.getSnapshot('p1').you.hold.leaseExpiresAt, gaze.wipe.leaseExpiresAt);
    assert.equal(JSON.stringify(g.h.getSnapshot('p2')).includes('renew-gaze'), false);
    g.advance(499);
    assert.equal(g.h.getSnapshot('p1').you.hold.id, channelId);
    g.advance(1);
    assert.equal(g.h.getSnapshot('p1').you.hold, null);
    g.advance(500);
    assert.equal(g.cmd('p1', 'finishWipe', { channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getPhase(), 'R3');

    const replacement = g.cmd('p1', 'reportMotion', startFields);
    assert.equal(replacement.wipe.status, 'started');
    assert.notEqual(replacement.wipe.channelId, channelId);
    g.advance(100);
    const fresh = g.cmd('p1', 'holdAck', {
      channelId: replacement.wipe.channelId, commandId: 'invalid-ack',
    });
    assert.equal(fresh.leaseExpiresAt, g.h.getNow() + G.HOLD_LEASE_MS);
  }
});

test('empty roster freezes the haunt clock after the last seat expires, including after restore', () => {
  const g = openWipe();
  const { real } = g.h.checkpoint();
  g.h.setConnected('p1', false, real);
  g.h.setConnected('p2', false, real);
  assert.equal(g.h.expireSeats(['p1', 'p2'], real + 1000).expired, true);
  const empty = g.h.checkpoint();
  assert.equal(empty.players.length, 0);
  assert.equal(empty.lastReal, real + 1000);

  g.h.advanceTo(real + 60_000);
  assert.deepEqual(g.h.checkpoint(), { ...empty, real: real + 60_000, lastReal: real + 60_000 });
  const restored = G.createGolemHaunt({
    roomId: empty.opts.roomId, checkpoint: JSON.stringify(g.h.checkpoint()),
  });
  restored.advanceTo(real + 120_000);
  assert.deepEqual(restored.checkpoint(), { ...empty, real: real + 120_000, lastReal: real + 120_000 });
});

test('wipe lease cannot carry through host disconnect, handoff or tracking loss', () => {
  const g = openWipe();
  const first = g.cmd('p2', 'reportMotion', mouthGaze).wipe;
  g.advance(1000);
  g.h.setConnected('p1', false, g.getNow());
  const frozen = g.h.getNow();
  g.advance(600001);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: first.channelId }).error.code, 'HOST_PAUSED');
  assert.equal(g.h.expireSeats(['p1'], g.getNow()).promotedHost, 'p2');
  assert.equal(g.h.getNow(), frozen);
  const second = g.cmd('p2', 'beginWipe');
  assert.equal(second.completeAt, frozen + G.WIPE_DURATION_MS);
  for (const type of ['holdAck', 'finishWipe', 'cancel']) {
    assert.equal(g.cmd('p2', type, { channelId: first.channelId }).error.code, 'STALE_CHANNEL');
  }
  assert.equal(g.h.getSnapshot('p2').you.hold.id, second.channelId);
  g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(g.cmd('p2', 'reportMotion', mouthGaze).error.code, 'TRACKING_LOST');
  g.cmd('p2', 'trackingState', { state: 'tracking' });
  assert.equal(g.cmd('p2', 'holdAck', { channelId: second.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('wipe lease rejects stale saved credit before a same-tick finish, renewal or gaze', () => {
  const g = openWipe();
  const { channelId } = g.cmd('p1', 'beginWipe');
  const cp = g.h.checkpoint();
  const hold = cp.holds[0];
  g.h.restore({ ...cp, holds: [{ ...hold, completeAt: hold.startedAt }] });
  assert.equal(g.cmd('p1', 'finishWipe', { channelId }).error.code, 'NO_ACTIVE_HOLD');
  cp.vt = hold.completeAt;
  cp.real += G.WIPE_DURATION_MS;
  cp.lastReal = cp.real;
  g.setNow(cp.real);
  for (const change of [
    { leaseExpiresAt: cp.vt, holdAcknowledgedAt: cp.vt - G.HOLD_LEASE_MS },
    { leaseExpiresAt: cp.vt + G.HOLD_LEASE_MS, holdAcknowledgedAt: hold.startedAt },
    { leaseExpiresAt: cp.vt + G.HOLD_LEASE_MS, holdAcknowledgedAt: cp.vt + 1 },
    { leaseExpiresAt: null, holdAcknowledgedAt: cp.vt - 1 },
  ]) {
    g.h.restore({ ...cp, holds: [{ ...hold, ...change }] });
    assert.equal(g.cmd('p1', 'finishWipe', { channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.cmd('p1', 'holdAck', { channelId }).error.code, 'NO_ACTIVE_HOLD');
    const restarted = g.cmd('p1', 'reportMotion', mouthGaze).wipe;
    assert.equal(restarted.status, 'started');
    assert.notEqual(restarted.channelId, channelId);
    assert.equal(restarted.completeAt, cp.vt + G.WIPE_DURATION_MS);
  }
});

test('timed actions allow one per actor and concurrent revivers per target, including a gaze-initiated wipe', () => {
  const g = openWipe(['p3', 'p4']);
  const revive = (id, targetId) => g.cmd(id, 'revive', { targetId });
  assert.equal(revive('p1', 'p3').ok, true);
  assert.equal(revive('p1', 'p4').error.code, 'ALREADY_CHANNELLING');
  assert.equal(revive('p2', 'p3').ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p2', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'reportMotion', mouthGaze).wipe.error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'cancelRevive').targetId, 'p3');
  const gaze = g.cmd('p1', 'reportMotion', mouthGaze).wipe;
  assert.equal(gaze.status, 'started');
  assert.equal(revive('p1', 'p4').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'reportMotion', { gazeLocked: false, gazingAtMouth: false }).wipe.status, 'cancelled');
  assert.equal(revive('p1', 'p3').ok, true);
  assert.equal(revive('p2', 'p4').ok, true);
  g.advance(G.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p3').you.hp, G.REVIVE_HP);
  assert.equal(g.h.getSnapshot('p4').you.hp, G.REVIVE_HP);
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
});

test('timed actions allow a different player to revive while the wipe continues', () => {
  const g = openWipe(['p3']);
  const { channelId } = g.cmd('p1', 'beginWipe');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  for (let i = 0; i < 2; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId }).ok, true);
  }
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p3').you.hp, G.REVIVE_HP);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId }).completed, true);
});

test('timed actions remove conflicting revives from legacy saves before the next completion', () => {
  const g = openWipe(['p3', 'p4', 'p5']);
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  const cp = g.h.checkpoint();
  cp.revives.push({ ...cp.revives[0], reviverId: 'p1', targetId: 'p4' }, { ...cp.revives[0], targetId: 'p5' });
  g.h.restore(cp);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  g.advance(G.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p3').you.hp, G.REVIVE_HP);
  assert.equal(g.h.getSnapshot('p4').you.downed, true);
  assert.equal(g.h.getSnapshot('p5').you.downed, true);
});

// ---------------------------------------------------------------- 11. Party wipe -> FAILED
test('party wipe transitions cleanly to FAILED and halts Golem', () => {
  const g = setupPrepAndStartR1({ seed: 31, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').hp = 15;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.attacks.push({
    id: 'atk-lethal',
    kind: 'sentinel-charge',
    creatureId: cp.sentinels[0].id,
    targetId: 'p1',
    damage: 15,
    startedAt: cp.vt,
    hitAt: cp.vt + 500,
    gen: cp.stopGeneration,
  });
  g.h.restore(cp);

  g.advance(500);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.round.complete, true);
  assert.equal(snap.golem.state, 'Stopped');
  assert.equal(snap.golem.frozen, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- 12. ALL-STOP + host-only resume + STALE_GENERATION
test('ALL-STOP (even downed/tracking-lost/host-paused), forceAllStop, host-only resume, and STALE_GENERATION enforcement', () => {
  const g = fastForwardToR3({ seed: 47, players: ['p1', 'p2'] });
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);
  const supRemBefore = g.h.getSnapshot('p1').haunt.golem.suppressedRemainingMs;

  // Down p2, set p2 tracking lost, AND disconnect host p1 (hostPaused) -> p2 can STILL trigger allStop!
  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  g.h.restore(cp);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(stopRes.stopGeneration, 1);
  assert.equal(g.h.getPhase(), 'STOPPED');

  // Reconnect host; advancing time while STOPPED freezes virtual clock & suppression window
  g.h.setConnected('p1', true, g.getNow());
  const vtStopped = g.h.getNow();
  g.advance(20000);
  assert.equal(g.h.getNow(), vtStopped);

  // Old stopGeneration rejected with STALE_GENERATION
  const stale = g.h.dispatch('p1', { type: 'move', toNodeId: 'spine', commandId: 'stale-1', stopGeneration: 0 }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Non-host cannot resume
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');

  // Gameplay blocked while STOPPED
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'STOPPED');

  // Host resumes cleanly; suppression window preserved untouched!
  const res = g.cmd('p1', 'resume');
  assert.equal(res.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.golem.suppressedRemainingMs, supRemBefore);

  // forceAllStop increments stopGeneration again
  const forced = g.h.forceAllStop('server', g.getNow());
  assert.equal(forced.ok, true);
  assert.equal(forced.stopGeneration, 2);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

// ---------------------------------------------------------------- 13. Host-drop pause freezes suppression AND Red-Light clocks + expireSeat handover
test('host disconnect pauses & freezes suppression and Red-Light clocks, and expireSeat drops items & promotes lowest-ID connected host', () => {
  const g = fastForwardToR3({ seed: 53, players: ['p1', 'p2', 'p3'] });
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  // Advance into RED light (7s GREEN + 2s YELLOW + 1s into RED -> 3000ms remaining)
  const remToRed = g.h.getSnapshot('p1').haunt.golem.lightRemainingMs + G.LIGHT_DURATIONS_MS.YELLOW + 1000;
  g.advance(remToRed);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.lightState, 'RED');
  const redRemBefore = g.h.getSnapshot('p1').haunt.golem.lightRemainingMs;
  const vtBeforeRedPause = g.h.getNow();

  // Host disconnects -> freezes play clock AND Red-Light clock!
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');
  g.advance(30000);
  assert.equal(g.h.getNow(), vtBeforeRedPause);
  assert.equal(g.h.getSnapshot('p2').haunt.golem.lightState, 'RED');
  assert.equal(g.h.getSnapshot('p2').haunt.golem.lightRemainingMs, redRemBefore);

  // Reconnect host, suppress Golem, then disconnect host again to verify suppression freeze + expireSeat handover
  g.h.setConnected('p1', true, g.getNow());
  parkGolemAt(g.h, G.WIPE_NODE);
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);
  g.advance(2000);
  const supBefore = g.h.getSnapshot('p1').haunt.golem.suppressedRemainingMs;
  assert.equal(supBefore, G.SUPPRESSED_DURATION_MS - 2000);

  g.h.setConnected('p1', false, g.getNow());
  g.advance(25000);
  assert.equal(g.h.getSnapshot('p2').haunt.golem.suppressedRemainingMs, supBefore);

  // Expire p1's seat -> carried items drop at mouth; p2 promoted host & match resumes!
  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);

  const chisel = g.h.getSnapshot('p2').items.find((i) => i.id === 'iron-chisel');
  assert.equal(chisel.state, 'STAGED');
  assert.equal(chisel.nodeId, G.WIPE_NODE);

  // p2 walks to mouth, picks up dropped iron-chisel, and completes 3s wipe!
  g.walkTo('p2', G.WIPE_NODE);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'iron-chisel' }).ok, true);
  assert.equal(completeWipeHold(g, 'p2').completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 14. 2.5s tracking-loss anti-cheat immunity delay
test('2500ms tracking-loss immunity delay: actions blocked immediately, damage before 2.5s lands, damage at >= 2.5s blocked', () => {
  assert.equal(G.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = setupPrepAndStartR1({ seed: 55, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500 });
  parkGolemAt(g.h, 'mouth');
  const hp0 = g.h.getSnapshot('p2').you.hp;

  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');

  // Case A: Attack at +1000ms (before 2500ms) lands even during coarse +4000ms advance
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-pre-2500',
    kind: 'sentinel-charge',
    creatureId: cp1.sentinels[0].id,
    targetId: 'p2',
    damage: 15,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1000,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(4000);
  const afterA = g.h.getSnapshot('p2');
  assert.equal(afterA.you.hp, hp0 - 15);
  assert.equal(afterA.you.trackingImmune, true);

  // Case B: Attack at exact +2500ms boundary is blocked
  const hpAfterA = afterA.you.hp;
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-exact-2500',
    kind: 'sentinel-charge',
    creatureId: cp2.sentinels[0].id,
    targetId: 'p2',
    damage: 15,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 2500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(3000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, true);

  // Recovering tracking clears immunity and re-enables actions
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
});

// ---------------------------------------------------------------- 15. revive & cancelRevive
test('revive (3s) and cancelRevive allowed under tracking loss and host pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2'] });
  parkGolemAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').nodeId = 'corner-a';
  g.h.restore(cp);

  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);

  // Allowed under tracking loss
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);

  // Allowed under host pause
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.cmd('p2', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  g.h.setConnected('p1', true, g.getNow());

  // Rejected when STOPPED
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'STOPPED');
  assert.equal(g.cmd('p1', 'resume').ok, true);

  // Full 3s revive succeeds
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(G.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, G.REVIVE_HP);
});

// ---------------------------------------------------------------- 16. getRecentLog, setPositions, reset, commandId idempotency
test('getRecentLog(n), setPositions, reset() cleanliness, and commandId idempotency', () => {
  const g = setupPrepAndStartR1({ seed: 71, players: ['p1', 'p2'] });
  g.h.setPositions({ hall: [0, 0, 0] });

  // Idempotent commandId replay
  const first = g.h.dispatch('p1', { type: 'move', toNodeId: 'hall', commandId: 'idem-1', stopGeneration: 0 }, g.getNow());
  assert.equal(first.ok, true);
  const replay = g.h.dispatch('p1', { type: 'move', toNodeId: 'hall', commandId: 'idem-1', stopGeneration: 0 }, g.getNow());
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);

  const fullLog = g.h.getLog();
  assert.ok(fullLog.length >= 4);
  assert.deepEqual(g.h.getRecentLog(2), fullLog.slice(-2));
  assert.deepEqual(g.h.getRecentLog(0), []);
  assert.deepEqual(g.h.getRecentLog(), fullLog.slice(-12));

  // Mutating returned log does not mutate internal state
  const r = g.h.getRecentLog(2);
  r[0].type = 'MUTATED';
  assert.notEqual(g.h.getLog()[fullLog.length - 2].type, 'MUTATED');

  // Reset wipes all state cleanly back to LOBBY
  g.cmd('p1', 'allStop');
  assert.equal(g.h.getStopGeneration(), 1);
  g.h.reset();
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.h.getHost(), null);
  assert.equal(g.h.getNow(), 0);
  assert.equal(g.h.getStopGeneration(), 0);
  assert.equal(g.h.getLog().length, 0);
  assert.equal(g.h.getSnapshot('p1').players.length, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.hp, G.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.recoveries, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.golem.outcome, null);
});

// ---------------------------------------------------------------- 17. Seeded determinism
test('seeded determinism: two identical runs produce byte-identical snapshots, logs, and checkpoints', () => {
  const g1 = playPartyWipeWin('minotaur-room-a', 12345);
  const g2 = playPartyWipeWin('minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

// ---------------------------------------------------------------- 18. Mid-wipe checkpoint() / restore() byte-identical continuation
test('mid-wipe checkpoint/restore produces byte-for-byte identical continuation to COMPLETE', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 999, players: ['p1', 'p2'] });
  parkGolemAt(g.h, G.WIPE_NODE);
  g.walkTo('p1', G.WIPE_NODE, { respectRedLight: true });

  // Suppress Golem and begin 3s wipe hold
  assert.equal(g.cmd('p1', 'hitGolem', { amount: 50 }).suppressed, true);
  const started = g.cmd('p1', 'beginWipe');
  assert.equal(started.ok, true);

  // Advance 1000ms with heartbeat -> checkpoint MID-WIPE!
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);

  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = G.createGolemHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpJson });
  assert.deepEqual(restored.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(restored.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(restored.getSnapshot('p1').haunt.golem.suppressed, true);

  // Continue identically on both original and restored instances
  const pair = [g.h, restored];
  let now = g.getNow();
  let seq = 9000;
  const bothAdv = (ms) => {
    now += ms;
    for (const inst of pair) inst.advanceTo(now);
  };
  const bothCmd = (pid, type, fields = {}) => {
    const cid = `sync-${++seq}`;
    return pair.map((inst) => inst.dispatch(pid, Object.assign({
      type,
      commandId: cid,
      stopGeneration: inst.getStopGeneration(),
    }, fields), now));
  };

  bothAdv(1000);
  const acks = bothCmd('p1', 'holdAck', { channelId: started.channelId });
  assert.deepEqual(acks.map((r) => r.ok), [true, true]);

  bothAdv(1000);
  const finishes = bothCmd('p1', 'finishWipe', { channelId: started.channelId });
  assert.deepEqual(finishes.map((r) => r.ok), [true, true]);
  assert.deepEqual(pair.map((i) => i.getPhase()), ['COMPLETE', 'COMPLETE']);

  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].checkpoint()), hash(pair[1].checkpoint()));
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkGolemAt(g.h, 'mouth');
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
