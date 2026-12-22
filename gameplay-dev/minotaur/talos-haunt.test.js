'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const T = require('./talos-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = T.createTalosHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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

  function walkTo(pid, targetNodeId) {
    const snap = h.getSnapshot(pid);
    const cur = snap.you.nodeId;
    for (const step of shortestPath(cur, targetNodeId)) {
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

function parkTalosAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  cp.nextTalosShockAt = cp.vt + 60000;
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
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? T.BOSS_HP_SOLO : T.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 staged items are picked up
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up defuse-kit at hall, then emp-disruptor at corner-a
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'defuse-kit' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'emp-disruptor' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'arc-wrench' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupWrench !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'arc-wrench' }).ok, true);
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
    g.walkTo(fighterId, fresh.nodeId);
    const res = g.cmd(fighterId, 'strike', { targetId: fresh.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) {
      g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
}

function completeDefuseHold(g, pid, startFields = {}) {
  const started = g.cmd(pid, 'beginDefuse', startFields);
  assert.equal(started.ok, true, `beginDefuse failed: ${JSON.stringify(started)}`);
  const { channelId } = started;
  // 5000ms hold with 1500ms lease -> heartbeat every 1000ms (4 heartbeats + final 1000ms)
  for (let i = 0; i < 4; i += 1) {
    g.advance(1000);
    const ack = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(ack.ok, true, `holdAck #${i + 1} failed: ${JSON.stringify(ack)}`);
  }
  g.advance(1000);
  const finished = g.cmd(pid, 'finishDefuse', { channelId });
  assert.equal(finished.ok, true, `finishDefuse failed: ${JSON.stringify(finished)}`);
  return finished;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkTalosAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < T.R2_WAVES; w += 1) {
    parkTalosAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function playPartySuppressionWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });

  // R1: 3 Scout Drones spawn and patrol; clear all 3 with strike
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.scenarioId, 'H10-01.talos');
  assert.equal(r1Snap.talos.species, 'talos');
  assert.deepEqual(r1Snap.creature, r1Snap.talos);
  assert.equal(r1Snap.haunt.boss.hp, T.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.boss.maxHp, T.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.boss.defuseNodeId, 'spine');
  assert.equal(r1Snap.haunt.boss.ankleNodeId, 'tribute-door');
  assert.equal(r1Snap.haunt.enemies.length, T.R1_SCOUT_COUNT);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'scout-drone' && e.alive));

  // Verify Scout Drone deterministic patrol
  parkTalosAt(g.h, 'mouth');
  g.advance(T.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'scout drones should patrol deterministically');

  // Clear all 3 Scout Drones -> BREATHER_1
  parkTalosAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // BREATHER_1: guest cannot skip; host skips to enter R2
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: hitTalos stun (50 dmg within 5s -> 2s stun), R3 boss HP remains intact in R2
  const tNode = g.h.getSnapshot('p1').talos.nodeId;
  g.walkTo('p1', tNode);
  const h1 = g.cmd('p1', 'hitTalos', { amount: 25 });
  assert.equal(h1.ok, true);
  assert.equal(h1.stunned, false);
  assert.equal(h1.hp, T.BOSS_HP_PARTY);
  const h2 = g.cmd('p1', 'hitTalos', { amount: 25 });
  assert.equal(h2.ok, true);
  assert.equal(h2.stunned, true);
  assert.equal(h2.talosState, 'Stunned');
  g.advance(T.STUN_DURATION_MS);
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stunned');

  // R2: clear 2 Security Waves x 3 Shock Drones
  for (let w = 1; w <= T.R2_WAVES; w += 1) {
    assert.equal(g.h.getSnapshot('p1').haunt.wave.index, w);
    assert.equal(g.h.getSnapshot('p1').haunt.wave.total, T.R2_WAVES);
    parkTalosAt(g.h, 'corner-a');
    assert.equal(g.h.getSnapshot('p1').haunt.enemies.length, T.SHOCK_DRONES_PER_WAVE);
    assert.ok(g.h.getSnapshot('p1').haunt.enemies.every((e) => e.kind === 'shock-drone'));
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance via 45s timer into R3
  const vtBreather = g.h.getNow();
  g.advance(T.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: 200 HP Talos -> p2 strikes ankle at tribute-door with Arc Wrench (+60 each -> 180 dmg + stun),
  // p1 finishes with hitTalos (20 dmg) -> HP = 0 -> 12s Suppressed window -> p1 completes 5s defuse at spine!
  parkTalosAt(g.h, 'spine');
  g.walkTo('p2', T.ANKLE_NODE);
  g.walkTo('p1', T.DEFUSE_NODE);

  const a1 = g.cmd('p2', 'strikeAnkle');
  assert.equal(a1.ok, true);
  assert.equal(a1.amount, 60);
  assert.equal(a1.wrenchUsed, true);
  assert.equal(a1.wrenchUsesRemaining, 2);
  assert.equal(a1.stunned, true, '60 ankle damage >= 50 stun threshold');
  assert.equal(a1.hp, 140);

  const a2 = g.cmd('p2', 'strikeAnkle');
  assert.equal(a2.ok, true);
  assert.equal(a2.amount, 60);
  assert.equal(a2.hp, 80);

  const a3 = g.cmd('p2', 'strikeAnkle');
  assert.equal(a3.ok, true);
  assert.equal(a3.amount, 60);
  assert.equal(a3.wrenchUsesRemaining, 0);
  assert.equal(a3.hp, 20);
  assert.equal(a3.suppressed, false);

  // p1 at spine is within 1 hop of Talos (at spine) -> hitTalos 20 drops HP to 0 -> Suppressed!
  const finishHit = g.cmd('p1', 'hitTalos', { amount: 20 });
  assert.equal(finishHit.ok, true);
  assert.equal(finishHit.hp, 0);
  assert.equal(finishHit.suppressed, true);
  assert.equal(finishHit.defuseAvailable, true);
  assert.equal(finishHit.talosState, 'Down');

  const supSnap = g.h.getSnapshot('p1');
  assert.equal(supSnap.haunt.boss.suppressed, true);
  assert.equal(supSnap.haunt.boss.suppressedRemainingMs, T.SUPPRESSED_DURATION_MS);
  assert.equal(supSnap.haunt.boss.defuseAvailable, true);
  assert.equal(supSnap.talos.frozen, true);

  // Complete 5s defuse hold at spine with defuse-kit
  const defRes = completeDefuseHold(g, 'p1');
  assert.equal(defRes.completed, true);
  assert.equal(defRes.outcome, T.DEFUSE_OUTCOME);
  assert.equal(defRes.usesRemaining, 1, 'defuse-kit is reusable and never consumed');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.scenarioId, 'H10-01.talos');
  assert.equal(finalSnap.round.state, 'COMPLETE');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.boss.outcome, 'TALOS_DEFUSED');
  assert.equal(g.h.getCampaign().completedRounds.length, 3);
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
  return g;
}

// ---------------------------------------------------------------- 1. Purity, constants & exports parity
test('purity and exports parity: zero Date.now/Math.random, exact robot-haunt constants and API surface', () => {
  const src = fs.readFileSync(path.join(__dirname, 'talos-haunt.js'), 'utf8');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'talos-haunt.js must not call Date.now()');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'talos-haunt.js must not call Math.random()');

  assert.equal(T.createHaunt, T.createTalosHaunt);
  assert.equal(T.SCENARIO_ID, 'H10-01.talos');
  assert.equal(T.DEFUSE_NODE, 'spine');
  assert.equal(T.ANKLE_NODE, 'tribute-door');
  assert.equal(T.DEFUSE_DURATION_MS, 5000);
  assert.equal(T.HOLD_LEASE_MS, 1500);
  assert.equal(T.STUN_DAMAGE, 50);
  assert.equal(T.STUN_WINDOW_MS, 5000);
  assert.equal(T.STUN_DURATION_MS, 2000);
  assert.equal(T.EMP_SHUTDOWN_MS, 10000);
  assert.equal(T.BOSS_HP_PARTY, 200);
  assert.equal(T.BOSS_HP_SOLO, 100);
  assert.equal(T.DEFUSE_OUTCOME, 'TALOS_DEFUSED');
  assert.ok(T.ROBOT_CONFIG && Array.isArray(T.ROBOT_CONFIG.scenarios));
  assert.ok(Array.isArray(T.ITEMS) && T.ITEMS.length === 3);

  const h = T.createTalosHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  const requiredMethods = [
    'addPlayer', 'setConnected', 'setTrackingState', 'dispatch', 'forceAllStop',
    'expireSeat', 'advanceTo', 'getSnapshot', 'checkpoint', 'restore', 'reset',
    'getPhase', 'getLog', 'getRecentLog', 'getNow', 'getHost', 'getStopGeneration',
    'getBrain', 'getCampaign', 'getGraph', 'isHostPaused', 'setPositions',
  ];
  for (const m of requiredMethods) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  assert.ok(h.layout && h.layout.roomId === 'minotaur-room-a');
});

// ---------------------------------------------------------------- 2. Party 200-HP ankle+hit suppression -> 5s defuse win on minotaur-room-a
test('party 200-HP ankle+hit suppression -> 5s defuse win on minotaur-room-a', () => {
  playPartySuppressionWin('minotaur-room-a', 42);
});

// ---------------------------------------------------------------- 3. Solo 100-HP win on minotaur-room-b
test('solo 100-HP win on minotaur-room-b', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-b', seed: 77, players: ['p1'] });
  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.boss.maxHp, T.BOSS_HP_SOLO);
  assert.equal(r3Snap.haunt.boss.hp, T.BOSS_HP_SOLO);

  parkTalosAt(g.h, 'spine');
  // Solo p1 walks to tribute-door, uses Arc Wrench ankle strike (60 dmg -> 40 HP) + second ankle strike (60 -> 0 HP, Suppressed!)
  g.walkTo('p1', T.ANKLE_NODE);
  const s1 = g.cmd('p1', 'strikeAnkle');
  assert.equal(s1.ok, true);
  assert.equal(s1.hp, 40);
  assert.equal(s1.suppressed, false);

  const s2 = g.cmd('p1', 'strikeAnkle');
  assert.equal(s2.ok, true);
  assert.equal(s2.hp, 0);
  assert.equal(s2.suppressed, true);

  // Solo p1 walks 1 hop to spine and completes 5s defuse well within the 12s suppression window
  g.walkTo('p1', T.DEFUSE_NODE);
  const done = completeDefuseHold(g, 'p1');
  assert.equal(done.completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.boss.outcome, 'TALOS_DEFUSED');
});

// ---------------------------------------------------------------- 4. D261 EMP 10s shutdown shortcut -> 5s defuse win + sanity/cooldown/uses enforcement
test('D261 EMP 10s shutdown shortcut -> 5s defuse win and sanity/cooldown/uses enforcement', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 19, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);

  // p2 does not carry D261
  assert.equal(g.cmd('p2', 'useEmp').error.code, 'ITEM_NOT_CARRIED');

  // Use 1 of 3: costs 10 sanity, opens 10s EMP shutdown even at full 200 HP, sets 20s cooldown
  const e1 = g.cmd('p1', 'useEmp');
  assert.equal(e1.ok, true);
  assert.equal(e1.empShutdown, true);
  assert.equal(e1.empRemainingMs, T.EMP_SHUTDOWN_MS);
  assert.equal(e1.defuseAvailable, true);
  assert.equal(e1.sanity, T.PLAYER_SANITY - 10);
  assert.equal(e1.usesRemaining, 2);
  assert.equal(e1.talosState, 'Down');
  assert.equal(g.h.getSnapshot('p1').haunt.boss.hp, T.BOSS_HP_PARTY);

  // Immediate reuse hits 20s cooldown
  assert.equal(g.cmd('p1', 'useEmp').error.code, 'ITEM_ON_COOLDOWN');

  // After 10s, EMP shutdown ends cleanly; still on cooldown until 20s
  g.advance(T.EMP_SHUTDOWN_MS);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.empShutdown, false);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.defuseAvailable, false);
  assert.equal(g.cmd('p1', 'useEmp').error.code, 'ITEM_ON_COOLDOWN');

  // Wait remaining 10s of cooldown; drop p1 sanity below 10 -> INSUFFICIENT_SANITY
  g.advance(10000);
  const cpLowSan = g.h.checkpoint();
  cpLowSan.players.find((p) => p.id === 'p1').sanity = 5;
  g.h.restore(cpLowSan);
  assert.equal(g.cmd('p1', 'useEmp').error.code, 'INSUFFICIENT_SANITY');

  // Restore sanity to 50 and burn uses 2 and 3
  const cpFixSan = g.h.checkpoint();
  cpFixSan.players.find((p) => p.id === 'p1').sanity = 50;
  g.h.restore(cpFixSan);
  parkTalosAt(g.h, 'corner-a');

  const e2 = g.cmd('p1', 'useEmp');
  assert.equal(e2.ok, true);
  assert.equal(e2.usesRemaining, 1);
  assert.equal(e2.sanity, 40);

  g.advance(20000);
  parkTalosAt(g.h, 'corner-a');
  const e3 = g.cmd('p1', 'useEmp');
  assert.equal(e3.ok, true);
  assert.equal(e3.usesRemaining, 0);
  assert.equal(e3.sanity, 30);

  // 4th attempt after cooldown -> ITEM_SPENT (tested on cloned checkpoint before defusing)
  const cpBeforeDefuse = g.h.checkpoint();
  const hSpent = T.createTalosHaunt({ roomId: 'minotaur-room-a', seed: 19, checkpoint: cpBeforeDefuse });
  hSpent.advanceTo(g.getNow() + 20000);
  const spentRes = hSpent.dispatch('p1', {
    type: 'useEmp',
    commandId: 'emp-spent-check',
    stopGeneration: hSpent.getStopGeneration(),
  }, g.getNow() + 20000);
  assert.equal(spentRes.error.code, 'ITEM_SPENT');

  // Complete 5s defuse during the 10s EMP shutdown window -> COMPLETE (full 200 HP untouched!)
  const done = completeDefuseHold(g, 'p1');
  assert.equal(done.completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.boss.hp, T.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.outcome, 'TALOS_DEFUSED');
});

// ---------------------------------------------------------------- 5. Talos reboot if suppression expires without defuse
test('Talos reboots to 40% HP if 12s suppression window expires without defuse, allowing re-suppression without soft-lock', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 23, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);

  // Suppress 200-HP Talos in one hit
  const sup = g.cmd('p1', 'hitTalos', { amount: 200 });
  assert.equal(sup.ok, true);
  assert.equal(sup.hp, 0);
  assert.equal(sup.suppressed, true);

  // Wait 9s, then start defuse (needs 5s -> window will expire after 3s!)
  g.advance(9000);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.suppressedRemainingMs, 3000);
  const started = g.cmd('p1', 'beginDefuse');
  assert.equal(started.ok, true);

  // Heartbeat through 2s; still active at 2999ms
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);
  g.advance(999);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  // Exact 12s boundary -> Talos reboots to 40% of 200 (80 HP), defuse hold cancelled, defuse-kit NOT consumed!
  g.advance(1);
  const rebootSnap = g.h.getSnapshot('p1');
  assert.equal(rebootSnap.haunt.boss.suppressed, false);
  assert.equal(rebootSnap.haunt.boss.hp, 80);
  assert.equal(rebootSnap.haunt.boss.defuseAvailable, false);
  assert.equal(rebootSnap.haunt.holds.length, 0);
  const kit = rebootSnap.items.find((i) => i.id === 'defuse-kit');
  assert.equal(kit.uses, 1);
  assert.equal(kit.spent, false);
  assert.ok(g.h.getLog().some((e) => e.type === 'talos-rebooted' && e.hp === 80));

  // Re-suppress the 80-HP rebooted Talos and finish defuse cleanly
  parkTalosAt(g.h, 'spine');
  const resup = g.cmd('p1', 'hitTalos', { amount: 80 });
  assert.equal(resup.ok, true);
  assert.equal(resup.hp, 0);
  assert.equal(resup.suppressed, true);
  const done = completeDefuseHold(g, 'p1');
  assert.equal(done.completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 6. Party wipe -> FAILED
test('party wipe transitions cleanly to FAILED and halts Talos', () => {
  const g = setupPrepAndStartR1({ seed: 31, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').hp = 10;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.attacks.push({
    id: 'atk-lethal',
    kind: 'scout-shock-charge',
    creatureId: cp.scouts[0].id,
    targetId: 'p1',
    damage: 10,
    startedAt: cp.vt,
    hitAt: cp.vt + 500,
    gen: cp.stopGeneration,
  });
  g.h.restore(cp);

  g.advance(500);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.round.complete, true);
  assert.equal(snap.talos.state, 'Stopped');
  assert.equal(snap.talos.frozen, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- 7. R3 5s defuse hold invariants
test('R3 5s defuse hold invariants: TALOS_NOT_SUPPRESSED, 1500ms lease expiry, no auto-confirm, cancel on move/damage/drop/ALL-STOP without consuming defuse-kit', () => {
  const g = fastForwardToR3({ seed: 37, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'corner-a');

  // Away from spine -> WRONG_NODE
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'beginDefuse').error.code, 'WRONG_NODE');

  // At spine while Talos active -> TALOS_NOT_SUPPRESSED
  g.walkTo('p1', T.DEFUSE_NODE);
  assert.equal(g.cmd('p1', 'beginDefuse').error.code, 'TALOS_NOT_SUPPRESSED');

  // Suppress Talos
  parkTalosAt(g.h, 'spine');
  assert.equal(g.cmd('p1', 'hitTalos', { amount: 200 }).suppressed, true);

  // p2 at spine without defuse-kit -> ITEM_NOT_CARRIED
  g.walkTo('p2', T.DEFUSE_NODE);
  assert.equal(g.cmd('p2', 'beginDefuse').error.code, 'ITEM_NOT_CARRIED');

  // 1) Lease expiry at 1500ms without holdAck cancels hold, never consumes kit
  const h1 = g.cmd('p1', 'beginDefuse');
  assert.equal(h1.ok, true);
  g.advance(T.HOLD_LEASE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'finishDefuse', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');

  // 2) Cancel on move
  const h2 = g.cmd('p1', 'beginDefuse');
  assert.equal(h2.ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.walkTo('p1', T.DEFUSE_NODE);

  // 3) Cancel on damage (simulated shock-charge landing mid-hold)
  const h3 = g.cmd('p1', 'beginDefuse');
  assert.equal(h3.ok, true);
  const cpDmg = g.h.checkpoint();
  cpDmg.attacks.push({
    id: 'atk-interrupt',
    kind: 'shock-drone-charge',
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
  assert.equal(g.h.getSnapshot('p1').you.hp, T.PLAYER_HP - 10);

  // 4) Cancel on ALL-STOP (and suppression window stays frozen while STOPPED!)
  const h4 = g.cmd('p1', 'beginDefuse');
  assert.equal(h4.ok, true);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'resume').ok, true);

  // 5) HOLD_TOO_SHORT before 5000ms AND no auto-confirm at 5000ms
  // Refresh suppression via EMP so we have fresh 10s
  assert.equal(g.cmd('p1', 'useEmp').ok, true);
  const h5 = g.cmd('p1', 'beginDefuse');
  assert.equal(h5.ok, true);
  for (let i = 0; i < 4; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: h5.channelId }).ok, true);
  }
  g.advance(999);
  assert.equal(g.cmd('p1', 'finishDefuse', { channelId: h5.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  // At exact 5000ms, NOT auto-confirmed: still R3!
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  // Explicit cancel works cleanly without consuming defuse-kit
  assert.equal(g.cmd('p1', 'cancel', { channelId: h5.channelId }).cancelled, true);
  assert.equal(g.h.getPhase(), 'R3');
  const kit = g.h.getSnapshot('p1').items.find((i) => i.id === 'defuse-kit');
  assert.equal(kit.uses, 1);
  assert.equal(kit.spent, false);
});

// ---------------------------------------------------------------- 8. ALL-STOP + host-only resume + STALE_GENERATION
test('ALL-STOP (even downed/tracking-lost/host-paused), forceAllStop, host-only resume, and STALE_GENERATION enforcement', () => {
  const g = fastForwardToR3({ seed: 47, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);
  assert.equal(g.cmd('p1', 'hitTalos', { amount: 200 }).suppressed, true);
  const supRemBefore = g.h.getSnapshot('p1').haunt.boss.suppressedRemainingMs;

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
  const stale = g.h.dispatch('p1', { type: 'move', toNodeId: 'hall-fork', commandId: 'stale-1', stopGeneration: 0 }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Non-host cannot resume
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');

  // Gameplay blocked while STOPPED
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'STOPPED');

  // Host resumes cleanly; suppression window preserved untouched!
  const res = g.cmd('p1', 'resume');
  assert.equal(res.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.boss.suppressedRemainingMs, supRemBefore);

  // forceAllStop increments stopGeneration again
  const forced = g.h.forceAllStop('server', g.getNow());
  assert.equal(forced.ok, true);
  assert.equal(forced.stopGeneration, 2);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

// ---------------------------------------------------------------- 9. Host-drop pause/freeze + expireSeat handover
test('host disconnect pauses & freezes clock/breather/suppression/revives, and expireSeat returns items & promotes lowest-ID connected player', () => {
  const g = fastForwardToR3({ seed: 53, players: ['p1', 'p2', 'p3'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);
  assert.equal(g.cmd('p1', 'hitTalos', { amount: 200 }).suppressed, true);

  const vtBefore = g.h.getNow();
  const supBefore = g.h.getSnapshot('p1').haunt.boss.suppressedRemainingMs;

  // Host p1 disconnects -> match pauses
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');

  // Advancing 30s while hostPaused freezes vt and suppression window
  g.advance(30000);
  assert.equal(g.h.getNow(), vtBefore);
  assert.equal(g.h.getSnapshot('p2').haunt.boss.suppressedRemainingMs, supBefore);

  // Expire p1's seat -> carried items (defuse-kit, emp-disruptor) drop at spine; p2 promoted host & match resumes!
  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);

  const afterSnap = g.h.getSnapshot('p2');
  const kit = afterSnap.items.find((i) => i.id === 'defuse-kit');
  assert.equal(kit.state, 'STAGED');
  assert.equal(kit.nodeId, T.DEFUSE_NODE);

  // p2 can walk to spine, pick up dropped defuse-kit, and complete defuse!
  g.walkTo('p2', T.DEFUSE_NODE);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'defuse-kit' }).ok, true);
  assert.equal(completeDefuseHold(g, 'p2').completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 10. 2.5s tracking-loss immunity delay
test('2500ms tracking-loss immunity delay: actions blocked immediately, damage before 2.5s lands, damage at >= 2.5s blocked', () => {
  assert.equal(T.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = setupPrepAndStartR1({ seed: 55, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500 });
  parkTalosAt(g.h, 'mouth');
  const hp0 = g.h.getSnapshot('p2').you.hp;

  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');

  // Case A: Attack at +1000ms (before 2500ms) lands even during coarse +4000ms advance
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-pre-2500',
    kind: 'scout-shock-charge',
    creatureId: cp1.scouts[0].id,
    targetId: 'p2',
    damage: 10,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1000,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(4000);
  const afterA = g.h.getSnapshot('p2');
  assert.equal(afterA.you.hp, hp0 - 10);
  assert.equal(afterA.you.trackingImmune, true);

  // Case B: Attack at exact +2500ms boundary is blocked
  const hpAfterA = afterA.you.hp;
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-exact-2500',
    kind: 'scout-shock-charge',
    creatureId: cp2.scouts[0].id,
    targetId: 'p2',
    damage: 10,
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

// ---------------------------------------------------------------- 11. revive & cancelRevive
test('revive (3s) and cancelRevive allowed under tracking loss and host pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'mouth');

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
  g.advance(T.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, T.REVIVE_HP);
});

// ---------------------------------------------------------------- 12. sidestep timing & strikeAnkle validation
test('sidestep timing (TOO_EARLY vs LAST_MOMENT stumble) and strikeAnkle base vs WRENCH bonus validation', () => {
  const g = fastForwardToR3({ seed: 67, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);

  // strikeAnkle away from tribute-door -> WRONG_NODE
  assert.equal(g.cmd('p1', 'strikeAnkle').error.code, 'WRONG_NODE');

  // p1 (no wrench) at tribute-door deals base 40 ankle damage (no stun yet since 40 < 50)
  g.walkTo('p1', T.ANKLE_NODE);
  const baseHit = g.cmd('p1', 'strikeAnkle');
  assert.equal(baseHit.ok, true);
  assert.equal(baseHit.amount, 40);
  assert.equal(baseHit.wrenchUsed, false);
  assert.equal(baseHit.stunned, false);
  assert.equal(baseHit.hp, 160);

  // Second base ankle hit within 5s -> 80 >= 50 -> stuns Talos!
  const baseHit2 = g.cmd('p1', 'strikeAnkle');
  assert.equal(baseHit2.ok, true);
  assert.equal(baseHit2.amount, 40);
  assert.equal(baseHit2.stunned, true);
  assert.equal(baseHit2.hp, 120);

  // Wait for 2s stun to end so Talos can telegraph shock-charges again
  g.advance(T.STUN_DURATION_MS);
  parkTalosAt(g.h, 'spine');

  // Test sidestep TOO_EARLY (< 500ms) and LAST_MOMENT (>= 500ms)
  const cpAtk = g.h.checkpoint();
  cpAtk.attacks.push({
    id: 'atk-early',
    kind: 'talos-shock-charge',
    creatureId: 'talos',
    targetId: 'p1',
    damage: 15,
    startedAt: cpAtk.vt,
    hitAt: cpAtk.vt + 1500,
    gen: cpAtk.stopGeneration,
  });
  g.h.restore(cpAtk);
  g.advance(200);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');

  const cpLate = g.h.checkpoint();
  cpLate.attacks.push({
    id: 'atk-late',
    kind: 'talos-shock-charge',
    creatureId: 'talos',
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
});

// ---------------------------------------------------------------- 13. getRecentLog, setPositions, reset, idempotency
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
  assert.equal(g.h.getSnapshot('p1').haunt.boss.hp, T.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.outcome, null);
});

// ---------------------------------------------------------------- 14. Seeded determinism
test('seeded determinism: two identical runs produce byte-identical snapshots, logs, and checkpoints', () => {
  const g1 = playPartySuppressionWin('minotaur-room-a', 12345);
  const g2 = playPartySuppressionWin('minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

// ---------------------------------------------------------------- 15. Mid-defuse checkpoint() / restore() byte-identical continuation
test('mid-defuse checkpoint/restore produces byte-for-byte identical continuation to COMPLETE', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 999, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);

  // Suppress Talos and begin 5s defuse hold
  assert.equal(g.cmd('p1', 'hitTalos', { amount: 200 }).suppressed, true);
  const started = g.cmd('p1', 'beginDefuse');
  assert.equal(started.ok, true);

  // Advance 2000ms with 2 heartbeats -> checkpoint MID-DEFUSE!
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);

  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = T.createTalosHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpJson });
  assert.deepEqual(restored.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(restored.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(restored.getSnapshot('p1').haunt.boss.suppressed, true);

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

  for (let i = 0; i < 2; i += 1) {
    bothAdv(1000);
    const acks = bothCmd('p1', 'holdAck', { channelId: started.channelId });
    assert.deepEqual(acks.map((r) => r.ok), [true, true]);
  }
  bothAdv(1000);
  const finishes = bothCmd('p1', 'finishDefuse', { channelId: started.channelId });
  assert.deepEqual(finishes.map((r) => r.ok), [true, true]);
  assert.deepEqual(pair.map((i) => i.getPhase()), ['COMPLETE', 'COMPLETE']);

  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].checkpoint()), hash(pair[1].checkpoint()));
});

// ---------------------------------------------------------------- 16. Wave 8 regression: strikeAnkle while suppressed does not burn WRENCH
test('strikeAnkle while Talos is suppressed fails with TALOS_ALREADY_SUPPRESSED and does not consume a WRENCH use', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 101, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);
  g.walkTo('p2', T.ANKLE_NODE);

  // p1 suppresses Talos to 0 HP
  const sup = g.cmd('p1', 'hitTalos', { amount: T.BOSS_HP_PARTY });
  assert.equal(sup.ok, true);
  assert.equal(sup.suppressed, true);
  assert.equal(sup.hp, 0);

  const wrenchBefore = g.h.getSnapshot('p2').items.find((i) => i.id === 'arc-wrench');
  assert.equal(wrenchBefore.uses, 3);
  assert.equal(wrenchBefore.spent, false);

  // p2 attempting strikeAnkle (auto-detect and explicit itemId) must fail without consuming WRENCH charges
  const r1 = g.cmd('p2', 'strikeAnkle');
  assert.equal(r1.ok, false);
  assert.equal(r1.error.code, 'TALOS_ALREADY_SUPPRESSED');

  const r2 = g.cmd('p2', 'strikeAnkle', { itemId: 'arc-wrench' });
  assert.equal(r2.ok, false);
  assert.equal(r2.error.code, 'TALOS_ALREADY_SUPPRESSED');

  const wrenchAfter = g.h.getSnapshot('p2').items.find((i) => i.id === 'arc-wrench');
  assert.equal(wrenchAfter.uses, 3, 'WRENCH uses must remain intact when Talos is already suppressed');
  assert.equal(wrenchAfter.spent, false);

  // Once suppression expires and Talos reboots to 40% HP (80), strikeAnkle succeeds and spends 1 WRENCH use
  g.advance(T.SUPPRESSED_DURATION_MS);
  assert.equal(g.h.getSnapshot('p2').haunt.boss.suppressed, false);
  assert.equal(g.h.getSnapshot('p2').haunt.boss.hp, 80);

  const r3 = g.cmd('p2', 'strikeAnkle');
  assert.equal(r3.ok, true);
  assert.equal(r3.amount, 60);
  assert.equal(r3.wrenchUsed, true);
  assert.equal(r3.wrenchUsesRemaining, 2);
  assert.equal(r3.hp, 20);
});

// ---------------------------------------------------------------- 17. Wave 8 regression: EMP shutdown window freezes during hostPaused
test('EMP shutdown 10s window freezes while hostPaused is active and resumes with full remaining time after host reconnects', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 103, players: ['p1', 'p2'] });
  parkTalosAt(g.h, 'spine');
  g.walkTo('p1', T.DEFUSE_NODE);

  // p1 triggers 10s D261 EMP shutdown, then advances 3s -> 7s remaining
  const emp = g.cmd('p1', 'useEmp');
  assert.equal(emp.ok, true);
  assert.equal(emp.empShutdown, true);
  assert.equal(emp.empRemainingMs, T.EMP_SHUTDOWN_MS);

  g.advance(3000);
  const beforePause = g.h.getSnapshot('p1');
  assert.equal(beforePause.haunt.boss.empShutdown, true);
  assert.equal(beforePause.haunt.boss.empRemainingMs, 7000);
  assert.equal(beforePause.haunt.boss.defuseAvailable, true);
  const vtBeforePause = g.h.getNow();

  // Host disconnects -> match pauses; advancing 25s real time must freeze EMP window completely
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(25000);
  assert.equal(g.h.getNow(), vtBeforePause, 'virtual clock frozen during host pause');
  const duringPause = g.h.getSnapshot('p2');
  assert.equal(duringPause.haunt.hostPaused, true);
  assert.equal(duringPause.haunt.boss.empShutdown, true);
  assert.equal(duringPause.haunt.boss.empRemainingMs, 7000, 'EMP remaining time must not drain while hostPaused');
  assert.equal(duringPause.haunt.boss.defuseAvailable, true);

  // Host reconnects -> full 7000ms remaining resumes cleanly
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  const afterReconnect = g.h.getSnapshot('p1');
  assert.equal(afterReconnect.haunt.boss.empShutdown, true);
  assert.equal(afterReconnect.haunt.boss.empRemainingMs, 7000);

  // Fork checkpoint to verify p1 can still complete full 5s defuse within the preserved 7s window
  const resumedDefuse = T.createTalosHaunt({
    roomId: 'minotaur-room-a',
    seed: 103,
    checkpoint: g.h.checkpoint(),
  });
  let tNow = g.getNow();
  const started = resumedDefuse.dispatch('p1', {
    type: 'beginDefuse',
    commandId: 'emp-resume-begin',
    stopGeneration: resumedDefuse.getStopGeneration(),
  }, tNow);
  assert.equal(started.ok, true);
  for (let i = 0; i < 4; i += 1) {
    tNow += 1000;
    resumedDefuse.advanceTo(tNow);
    assert.equal(resumedDefuse.dispatch('p1', {
      type: 'holdAck',
      commandId: `emp-resume-ack-${i}`,
      stopGeneration: resumedDefuse.getStopGeneration(),
      channelId: started.channelId,
    }, tNow).ok, true);
  }
  tNow += 1000;
  resumedDefuse.advanceTo(tNow);
  const fin = resumedDefuse.dispatch('p1', {
    type: 'finishDefuse',
    commandId: 'emp-resume-fin',
    stopGeneration: resumedDefuse.getStopGeneration(),
    channelId: started.channelId,
  }, tNow);
  assert.equal(fin.ok, true);
  assert.equal(resumedDefuse.getPhase(), 'COMPLETE');

  // On original instance, verify exact boundary: still active at +6999ms, expires at +7000ms
  g.advance(6999);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.empShutdown, true);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.empRemainingMs, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.empShutdown, false);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.empRemainingMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.boss.defuseAvailable, false);
  assert.ok(g.h.getLog().some((e) => e.type === 'emp-shutdown-ended'));
});

test('objective holds and revives reserve only the acting seat', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3', 'p4'] });
  parkTalosAt(g.h, 'corner-a');
  const node = T.DEFUSE_NODE;
  g.walkTo('p1', node);
  assert.equal(g.cmd('p1', 'useEmp').ok, true);
  const cp = g.h.checkpoint();
  for (const player of cp.players) {
    player.nodeId = node;
    if (player.id === 'p2' || player.id === 'p3') {
      player.downed = true;
      player.hp = 0;
    }
  }
  g.h.restore(cp);

  const beginHold = () => g.cmd('p1', 'beginDefuse');
  const revive = (actor, targetId) => g.cmd(actor, 'revive', { targetId });
  const firstHold = beginHold();
  assert.equal(firstHold.ok, true);
  assert.equal(revive('p1', 'p2').error.code, 'ALREADY_CHANNELLING');
  assert.equal(revive('p4', 'p3').ok, true);
  assert.equal(g.cmd('p1', 'cancel', { channelId: firstHold.channelId }).ok, true);
  assert.equal(revive('p1', 'p2').ok, true);
  assert.equal(beginHold().error.code, 'CHANNEL_BUSY');
  assert.equal(g.cmd('p4', 'cancelRevive').ok, true);
  assert.equal(revive('p1', 'p3').error.code, 'CHANNEL_BUSY');
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);

  const expiringHold = beginHold();
  assert.equal(expiringHold.ok, true);
  g.advance(T.HOLD_LEASE_MS - 1);
  assert.equal(revive('p1', 'p2').error.code, 'ALREADY_CHANNELLING');
  g.advance(1);
  assert.equal(revive('p1', 'p2').ok, true);
  g.advance(T.REVIVE_MS - 1);
  assert.equal(beginHold().error.code, 'CHANNEL_BUSY');
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(beginHold().ok, true);

  const legacy = g.h.checkpoint();
  legacy.revives.push({
    reviverId: 'p1', targetId: 'p3', startedAt: legacy.vt, completeAt: legacy.vt + T.REVIVE_MS,
  });
  g.h.restore(legacy);
  const { holds, revives } = g.h.getSnapshot('p1').haunt;
  assert.equal(holds.length, 0);
  assert.equal(revives.length, 0);
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkTalosAt(g.h, 'mouth');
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
