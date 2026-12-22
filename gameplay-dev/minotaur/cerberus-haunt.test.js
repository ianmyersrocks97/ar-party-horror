'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const C = require('./cerberus-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = C.createCerberusHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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

function parkCerberusAt(h, nodeId, { delayMarkDashMs = 60000 } = {}) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  if (delayMarkDashMs !== null) {
    cp.nextMarkDashAt = cp.vt + delayMarkDashMs;
  }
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
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? C.BOSS_HP_SOLO : C.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 items are picked up
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up obsidian-mirror at hall-fork, then obol-01 at corner-a
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'obsidian-mirror' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'obol-01' }).ok, true);

  if (opts.pickupAllObols !== false) {
    if (players.includes('p2')) {
      g.walkTo('p2', 'corner-b');
      assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'obol-02' }).ok, true);
      g.walkTo('p2', 'mouth');
      assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'obol-03' }).ok, true);
      assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 4);
      assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
    } else {
      g.walkTo('p1', 'corner-b');
      assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'obol-02' }).ok, true);
      g.walkTo('p1', 'mouth');
      assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'obol-03' }).ok, true);
      assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 4);
    }
  } else {
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 2);
  }

  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function clearActiveEnemies(g, pid, targetPhase) {
  for (let guard = 0; guard < 40 && g.h.getPhase() !== targetPhase; guard += 1) {
    const snap = g.h.getSnapshot(pid);
    const incoming = snap.haunt.attacks.find((a) => a.targetId === pid);
    if (incoming) {
      assert.equal(g.cmd(pid, 'sidestep').ok, true);
    }
    const freshSnap = g.h.getSnapshot(pid);
    if (g.h.getPhase() === targetPhase) break;
    const alive = freshSnap.haunt.enemies.find((e) => e.alive);
    if (!alive) break;
    g.walkTo(pid, alive.nodeId);
    const res = g.cmd(pid, 'strike', { targetId: alive.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(C.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${alive.id} failed: ${JSON.stringify(res)}`);
    if (g.h.getPhase() !== targetPhase) {
      g.advance(C.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
  assert.equal(g.h.getPhase(), targetPhase);
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

// Match CerberusGateArPresenter's 400 ms heartbeat. The client must actually
// confirm the active channel before any 2 s ritual can finish.
function sustain(g, pid, channelId, ms) {
  while (ms > 400) {
    g.advance(400);
    const ack = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(ack.ok, true, JSON.stringify(ack));
    assert.equal(ack.leaseExpiresAt, g.h.getNow() + C.HOLD_LEASE_MS);
    ms -= 400;
  }
  g.advance(ms);
}

function deliverTributeHold(g, pid, itemId) {
  const started = g.cmd(pid, 'beginCerberusTribute', itemId ? { itemId } : {});
  assert.equal(started.ok, true, `beginCerberusTribute failed: ${JSON.stringify(started)}`);
  sustain(g, pid, started.channelId, C.TRIBUTE_DURATION_MS);
  const finished = g.cmd(pid, 'finishCerberusTribute', { channelId: started.channelId });
  assert.equal(finished.ok, true, `finishCerberusTribute failed: ${JSON.stringify(finished)}`);
  return finished;
}

function playMultiplayerGateWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', C.TRIBUTE_NODE);

  deliverTributeHold(g, 'p1', 'obol-01');
  deliverTributeHold(g, 'p2', 'obol-02');
  deliverTributeHold(g, 'p2', 'obol-03');

  const startGate = g.cmd('p1', 'beginGatePass');
  assert.equal(startGate.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: startGate.channelId }).ok, true);
  g.advance(1000);
  const finGate = g.cmd('p1', 'finishGatePass', { channelId: startGate.channelId });
  assert.equal(finGate.ok, true);
  assert.equal(finGate.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  return g;
}

// ---------------------------------------------------------------- 1. Source grounding, exports, API contract & purity
test('exports, source-grounded constants, API contract, snapshot aliases, and zero Date.now/Math.random', () => {
  assert.equal(C.SCENARIO_ID, 'H5-03.cerberus-gate');
  assert.equal(C.TRIBUTE_NODE, 'tribute-door');
  assert.equal(C.GATE_NODE, 'tribute-door');
  assert.equal(C.MIRROR_NODE, 'spine');
  assert.equal(C.TRIBUTE_DURATION_MS, 2000);
  assert.equal(C.GATE_DURATION_MS, 2000);
  assert.equal(C.BANISH_DURATION_MS, 2000);
  assert.equal(C.TRIBUTES_REQUIRED, 3);
  assert.equal(C.MAX_MARK_TAGS, 3);
  assert.equal(C.BOSS_HP_PARTY, 200);
  assert.equal(C.BOSS_HP_SOLO, 100);
  assert.equal(C.SUPPRESS_DAMAGE, 50);
  assert.equal(C.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(C.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(C.TRACKING_IMMUNITY_DELAY_MS, 2500);
  assert.equal(C.createHaunt, C.createCerberusHaunt);
  assert.ok(C.ATTACK_CONFIG && typeof C.ATTACK_CONFIG === 'object');
  assert.deepEqual(
    C.ITEMS.map((i) => ({ id: i.id, typeId: i.typeId, nodeId: i.nodeId, reusable: i.reusable })),
    [
      { id: 'obol-01', typeId: 'OBOL_TRIBUTE', nodeId: 'corner-a', reusable: false },
      { id: 'obol-02', typeId: 'OBOL_TRIBUTE', nodeId: 'corner-b', reusable: false },
      { id: 'obol-03', typeId: 'OBOL_TRIBUTE', nodeId: 'mouth', reusable: false },
      { id: 'obsidian-mirror', typeId: 'OBSIDIAN_MIRROR', nodeId: 'hall-fork', reusable: true },
    ],
  );

  // Pure clock & deterministic RNG check: zero Date.now or Math.random in source
  const src = fs.readFileSync(path.join(__dirname, 'cerberus-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\b/.test(src), false, 'cerberus-haunt.js must not call Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'cerberus-haunt.js must not call Math.random');

  // Verify API surface & snapshot aliases
  const h = C.createCerberusHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  const requiredMethods = [
    'addPlayer', 'setConnected', 'setTrackingState', 'setPositions', 'dispatch',
    'advanceTo', 'getSnapshot', 'getPhase', 'getHost', 'getLog', 'getRecentLog',
    'isHostPaused', 'forceAllStop', 'expireSeat', 'expireSeats', 'getGraph', 'getStopGeneration',
    'getBrain', 'checkpoint', 'restore', 'reset',
  ];
  for (const m of requiredMethods) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  h.addPlayer({ id: 'p1', name: 'P1' });
  const snap = h.getSnapshot('p1');
  assert.equal(snap.scenarioId, 'H5-03.cerberus-gate');
  assert.equal(snap.cerberus.species, 'cerberus');
  assert.deepEqual(snap.creature, snap.cerberus);
  assert.deepEqual(snap.haunt.boss, snap.haunt.cerberus);
  assert.deepEqual(snap.haunt.cerberus, {
    hp: 100,
    maxHp: 100,
    suppressed: false,
    suppressedRemainingMs: 0,
    suppressionWindowDamage: 0,
    suppressionThreshold: 50,
    tributesDelivered: 0,
    tributesRequired: 3,
    markTags: 0,
    maxMarkTags: 3,
    trueNameSpoken: false,
    gateReady: false,
    allLivingAtGate: false,
    mirrorAvailable: false,
    tributeNodeId: 'tribute-door',
    mirrorNodeId: 'spine',
    outcome: null,
  });
});

// ---------------------------------------------------------------- 2. Full Multiplayer Win Path A (200 HP)
test('full multiplayer Win Path A (200 HP): 3 witnessed tributes + all living Gate Pass -> COMPLETE CERBERUS_GATE_PASSED', () => {
  const g = setupPrepAndStartR1({ seed: 19, players: ['p1', 'p2'] });
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.haunt.cerberus.hp, C.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.cerberus.maxHp, C.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.enemies.length, 3);
  assert.deepEqual(r1Snap.haunt.enemies.map((e) => e.id), ['pup-01', 'pup-02', 'pup-03']);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'cerberus-pup' && e.health === 40 && e.alive));

  // Verify pups patrol deterministically
  parkCerberusAt(g.h, 'mouth');
  g.advance(C.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'pups should patrol deterministically');

  // Take damage in R1 to verify BREATHER_1 full heal
  const cpDmg = g.h.checkpoint();
  cpDmg.players[0].hp = 40;
  cpDmg.players[0].sanity = 55;
  g.h.restore(cpDmg);

  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);
  assert.equal(g.h.getSnapshot('p1').you.sanity, C.PLAYER_SANITY);
  assert.equal(g.h.getSnapshot('p1').haunt.breather.remainingMs, C.BREATHER_MS);

  // Let BREATHER_1 elapse naturally via 45s timer -> R2
  const vtAtBreather = g.h.getNow();
  g.advance(C.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.h.getNow(), vtAtBreather);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.getSnapshot('p1').haunt.wave.index, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.wave.total, 2);
  assert.ok(g.h.getSnapshot('p1').haunt.enemies.every((e) => e.kind === 'gate-hound' && e.health === 25));

  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', C.TRIBUTE_NODE);

  const t1 = deliverTributeHold(g, 'p1', 'obol-01');
  assert.equal(t1.tributesDelivered, 1);
  assert.equal(t1.witnessId, 'p2');
  assert.equal(t1.directorWitness, false);
  assert.equal(t1.gateReady, false);
  assert.equal(g.h.getSnapshot('p1').items.find((i) => i.id === 'obol-01').state, 'CONSUMED');

  const t2 = deliverTributeHold(g, 'p2', 'obol-02');
  assert.equal(t2.tributesDelivered, 2);
  assert.equal(t2.witnessId, 'p1');
  assert.equal(t2.gateReady, false);

  const t3 = deliverTributeHold(g, 'p2', 'obol-03');
  assert.equal(t3.tributesDelivered, 3);
  assert.equal(t3.gateReady, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.gateReady, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.allLivingAtGate, true);

  const gateStart = g.cmd('p1', 'beginGatePass');
  assert.equal(gateStart.ok, true);
  // Too short before 2000ms
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishGatePass', { channelId: gateStart.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: gateStart.channelId }).ok, true);
  g.advance(1000);
  const gateFin = g.cmd('p1', 'finishGatePass', { channelId: gateStart.channelId });
  assert.equal(gateFin.ok, true);
  assert.equal(gateFin.outcome, 'CERBERUS_GATE_PASSED');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.cerberus.tributesDelivered, 3);
  assert.equal(finalSnap.haunt.cerberus.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(finalSnap.haunt.boss.outcome, 'CERBERUS_GATE_PASSED');
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
});

// ---------------------------------------------------------------- 3. Witness enforcement in multiplayer & solo Director witness
test('witness enforcement in multiplayer (WITNESS_REQUIRED + walk-away cancel) and Director witness in solo play', () => {
  // Multiplayer: p1 alone at tribute-door cannot deliver tribute
  const g = fastForwardToR3({ seed: 23, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', 'spine');

  assert.equal(g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' }).error.code, 'WITNESS_REQUIRED');

  // p2 joins at tribute-door -> tribute hold starts, then p2 leaves -> immediately cancelled!
  g.walkTo('p2', C.TRIBUTE_NODE);
  const started = g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' });
  assert.equal(started.ok, true);
  assert.equal(started.witnessId, 'p2');
  assert.equal(started.directorWitness, false);

  g.advance(800);
  const ack = { channelId: started.channelId, commandId: 'before-witness-left' };
  assert.equal(g.cmd('p1', 'holdAck', ack).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.hold, null, 'tribute hold must cancel when witness leaves tribute-door');
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'witness-lost'));
  g.walkTo('p2', C.TRIBUTE_NODE);
  assert.equal(g.cmd('p1', 'holdAck', ack).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'finishCerberusTribute', { channelId: started.channelId }).error.code, 'NO_ACTIVE_HOLD');

  // Solo play: Director acts as witness so solo player can complete Win Path A too
  const solo = fastForwardToR3({ seed: 24, players: ['p1'] });
  parkCerberusAt(solo.h, 'mouth');
  solo.walkTo('p1', C.TRIBUTE_NODE);

  const d1 = deliverTributeHold(solo, 'p1', 'obol-01');
  assert.equal(d1.directorWitness, true);
  assert.equal(d1.witnessId, 'director');
  assert.equal(d1.tributesDelivered, 1);

  deliverTributeHold(solo, 'p1', 'obol-02');
  deliverTributeHold(solo, 'p1', 'obol-03');
  const gate = solo.cmd('p1', 'beginGatePass');
  assert.equal(gate.ok, true);
  sustain(solo, 'p1', gate.channelId, C.GATE_DURATION_MS);
  const fin = solo.cmd('p1', 'finishGatePass', { channelId: gate.channelId });
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(solo.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 4. All-living-at-gate check & walk-away cancel
test('Gate Pass requires 3 tributes, all living connected players at tribute-door (ALL_PLAYERS_AT_GATE_REQUIRED), and cancels on walk-away', () => {
  const g = fastForwardToR3({ seed: 29, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', C.TRIBUTE_NODE);

  // Cannot open gate before 3 tributes delivered
  assert.equal(g.cmd('p1', 'beginGatePass').error.code, 'TRIBUTES_INCOMPLETE');

  deliverTributeHold(g, 'p1', 'obol-01');
  deliverTributeHold(g, 'p2', 'obol-02');
  deliverTributeHold(g, 'p2', 'obol-03');

  // p2 leaves tribute-door -> beginGatePass rejected with ALL_PLAYERS_AT_GATE_REQUIRED
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.allLivingAtGate, false);
  assert.equal(g.cmd('p1', 'beginGatePass').error.code, 'ALL_PLAYERS_AT_GATE_REQUIRED');

  // p2 returns -> beginGatePass starts, then p2 walks away mid-hold -> hold immediately cancelled
  assert.equal(g.cmd('p2', 'move', { toNodeId: C.GATE_NODE }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.allLivingAtGate, true);
  const gateStart = g.cmd('p1', 'beginGatePass');
  assert.equal(gateStart.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: gateStart.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'player-left-gate'));
  assert.equal(g.cmd('p1', 'finishGatePass', { channelId: gateStart.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

// ---------------------------------------------------------------- 5. Renewable ritual leases
// Play both waves with the live brain, then earn a suppression window through
// combat. No saved-state edits or monster overrides are needed to win either way.
function liveRitual(kind, players = ['p1', 'p2']) {
  const g = setupPrepAndStartR1({ seed: 31, players });
  for (const phase of ['BREATHER_1', 'BREATHER_2']) {
    clearActiveEnemies(g, 'p1', phase);
    assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  }
  assert.equal(g.h.getPhase(), 'R3');
  g.walkTo('p1', g.h.getSnapshot('p1').cerberus.nodeId);
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: C.SUPPRESS_DAMAGE }).suppressedNow, true);
  for (const pid of players) g.walkTo(pid, kind === 'mirror' ? C.MIRROR_NODE : C.TRIBUTE_NODE);
  if (kind === 'mirror') assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  if (kind === 'gate') {
    deliverTributeHold(g, 'p1', 'obol-01');
    deliverTributeHold(g, 'p2', 'obol-02');
    deliverTributeHold(g, 'p2', 'obol-03');
  }
  return g;
}

function ritualWithReviveTargets(kind) {
  const g = liveRitual(kind, ['p1', 'p2', 'p3', 'p4']);
  // Give each living player a distinct revive target at the ritual node.
  const cp = g.h.checkpoint();
  for (const p of cp.players.slice(2)) Object.assign(p, { hp: 0, downed: true, downedBy: 'cerberus-melee' });
  g.h.restore(cp);
  return g;
}

// Compare the full checkpoint including promotions, logs, leases and the creature brain.
function expireInEitherOrder(g, ids, due = g.getNow()) {
  const before = g.h.checkpoint();
  const result = g.h.expireSeats(ids, due);
  const after = g.h.checkpoint();
  g.h.restore(before);
  assert.deepEqual(g.h.expireSeats([...ids].reverse(), due), result);
  assert.deepEqual(g.h.checkpoint(), after);
  g.setNow(due);
  return result;
}

for (const [kind, begin, finish] of [
  ['tribute', 'beginCerberusTribute', 'finishCerberusTribute'],
  ['gate', 'beginGatePass', 'finishGatePass'],
  ['mirror', 'beginMirrorBanish', 'finishMirrorBanish'],
]) {
  test(kind + ' expires at 1500 ms without a heartbeat, then a fresh channel can complete at 2000 ms', () => {
    const g = liveRitual(kind);
    const start = g.h.getNow();
    const first = g.cmd('p1', begin);
    assert.equal(first.ok, true);
    assert.equal(first.completeAt, start + 2000);
    assert.equal(first.leaseExpiresAt, start + 1500);
    const old = { channelId: first.channelId };
    g.advance(1499);
    assert.equal(g.cmd('p1', 'holdAck').error.code, 'INVALID_COMMAND');
    assert.equal(g.cmd('p2', 'holdAck', old).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getSnapshot('p1').you.hold.leaseExpiresAt, start + 1500);
    g.advance(1);
    assert.equal(g.h.getSnapshot('p1').you.hold, null);
    assert.equal(g.cmd('p1', 'holdAck', old).error.code, 'NO_ACTIVE_HOLD');
    g.advance(500);
    assert.equal(g.cmd('p1', finish, old).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getPhase(), 'R3');
    assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired' && e.t === start + 1500));

    const next = g.cmd('p1', begin);
    assert.equal(next.ok, true);
    const current = { channelId: next.channelId };
    g.advance(1499);
    assert.equal(g.cmd('p1', 'holdAck', old).error.code, 'STALE_CHANNEL');
    const ack = g.cmd('p1', 'holdAck', current);
    assert.equal(ack.leaseExpiresAt, g.h.getNow() + 1500);
    g.advance(500);
    assert.equal(g.cmd('p1', finish, current).error.code, 'HOLD_TOO_SHORT');
    g.advance(1);
    assert.equal(g.cmd('p1', finish).error.code, 'INVALID_COMMAND');
    assert.equal(g.cmd('p1', finish, old).error.code, 'STALE_CHANNEL');
    const result = g.cmd('p1', finish, current);
    assert.equal(result.ok, true);
    if (kind === 'tribute') {
      assert.equal(result.tributesDelivered, 1);
      assert.equal(result.witnessId, 'p2');
    } else {
      assert.equal(result.outcome, kind === 'gate' ? C.GATE_PASSED_OUTCOME : C.BANISHED_OUTCOME);
      assert.equal(g.h.getPhase(), 'COMPLETE');
    }
  });

  test(kind + ' cannot overlap a revive by the same player, but another player can help', () => {
    const g = ritualWithReviveTargets(kind);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
    assert.equal(g.cmd('p1', begin).error.code, 'ALREADY_CHANNELLING');
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).error.code, 'ALREADY_CHANNELLING');
    assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
    const ritual = g.cmd('p1', begin);
    assert.equal(ritual.ok, true);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
    assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
    sustain(g, 'p1', ritual.channelId, 2000);
    const snap = g.h.getSnapshot('p1');
    assert.equal(snap.haunt.revives[0].reviverId, 'p2');
    assert.equal(snap.you.hold.id, ritual.channelId);
    const completed = g.cmd('p1', finish, { channelId: ritual.channelId });
    assert.equal(completed.ok, true);
    assert.equal(g.h.getSnapshot('p1').you.hold, null);
    if (kind === 'tribute') {
      assert.equal(completed.witnessId, 'p2', 'an independent reviver can witness the tribute');
      assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true);
      assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 2);
    } else {
      assert.equal(g.h.getPhase(), 'COMPLETE');
      assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);
    }
  });

  test(kind + ' releases its owner on cancellation or lease expiry, including after a completed revive', () => {
    const g = ritualWithReviveTargets(kind);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
    g.advance(C.REVIVE_MS);
    assert.equal(g.h.getSnapshot('p3').you.hp, C.REVIVE_HP);
    const first = g.cmd('p1', begin);
    assert.equal(first.ok, true);
    assert.equal(g.cmd('p1', 'cancel', { channelId: first.channelId }).cancelled, true);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true);
    assert.equal(g.cmd('p1', 'cancelRevive').cancelled, true);
    const replacement = g.cmd('p1', begin);
    assert.equal(replacement.ok, true);
    assert.equal(g.cmd('p1', 'cancel', { channelId: first.channelId }).error.code, 'STALE_CHANNEL');
    g.advance(C.HOLD_LEASE_MS - 1);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).error.code, 'ALREADY_CHANNELLING');
    g.advance(1);
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true);
    assert.equal(g.cmd('p1', finish, { channelId: replacement.channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getSnapshot('p1').haunt.revives[0].targetId, 'p4');
  });

  test(kind + ' releases a frozen host channel and the survivor can finish with a fresh lease', () => {
    const g = liveRitual(kind, ['p1', 'p2', 'p3']);
    const old = g.cmd('p1', begin);
    assert.equal(old.ok, true);
    g.advance(400);
    const frozen = g.h.getNow();
    for (const pid of ['p1', 'p2']) g.h.setConnected(pid, false, g.getNow());
    assert.deepEqual(expireInEitherOrder(g, ['p1', 'p2'], g.getNow() + 600000),
      { ok: true, expired: true, promotedHost: 'p3', hostResumed: true });
    const cp = g.h.checkpoint();
    assert.equal(cp.vt, frozen);
    assert.equal(cp.boss.maxHp, C.BOSS_HP_PARTY, 'boss scaling is fixed when the match begins');
    assert.equal(cp.holds.length, 0);
    assert.deepEqual(cp.log.filter((e) => e.type === 'host-promoted').map((e) => e.newHost), ['p3']);
    assert.deepEqual(cp.log.filter((e) => e.type === 'seat-expired').map((e) => e.remainingPlayers), [1, 1]);
    if (kind === 'gate') {
      assert.equal(cp.items.filter((i) => i.state === 'CONSUMED').length, C.TRIBUTES_REQUIRED);
      assert.equal(cp.boss.tributeHistory.length, C.TRIBUTES_REQUIRED);
    } else {
      assert.equal(g.cmd('p3', 'pickupItem', { itemId: old.itemId }).ok, true);
    }
    const fresh = g.cmd('p3', begin);
    assert.equal(fresh.ok, true);
    assert.equal(g.cmd('p3', 'holdAck', { channelId: old.channelId }).error.code, 'STALE_CHANNEL');
    sustain(g, 'p3', fresh.channelId, fresh.completeAt - frozen);
    const completed = g.cmd('p3', finish, { channelId: fresh.channelId });
    assert.equal(completed.ok, true);
    if (kind === 'tribute') assert.equal(completed.directorWitness, true);
    else assert.equal(completed.outcome, kind === 'gate' ? C.GATE_PASSED_OUTCOME : C.BANISHED_OUTCOME);
  });
}

test('a restored legacy hold cannot reserve its owner or the tribute role beyond the last heartbeat', () => {
  const g = ritualWithReviveTargets('tribute');
  const ritual = g.cmd('p1', 'beginCerberusTribute');
  assert.equal(ritual.ok, true);
  sustain(g, 'p1', ritual.channelId, C.TRIBUTE_DURATION_MS);
  const cp = g.h.checkpoint();
  // A legacy checkpoint grants time beyond completion despite missing actual heartbeats.
  cp.holds[0].holdAcknowledgedAt = cp.holds[0].startedAt;
  cp.holds[0].leaseExpiresAt = cp.holds[0].completeAt + C.HOLD_LEASE_MS;
  for (const first of ['owner', 'teammate']) {
    g.h.restore(cp);
    const revive = () => g.cmd('p1', 'revive', { targetId: 'p3' });
    const offer = () => g.cmd('p2', 'beginCerberusTribute');
    const [a, b] = first === 'owner' ? [revive, offer] : [offer, revive];
    assert.equal(a().ok, true, first + ' should be free immediately on restore');
    assert.equal(b().ok, true);
    const snap = g.h.getSnapshot('p1');
    assert.equal(snap.you.hold, null);
    assert.equal(snap.haunt.revives[0].reviverId, 'p1');
    assert.equal(snap.haunt.holds[0].playerId, 'p2');
    assert.equal(snap.haunt.cerberus.tributesDelivered, 0);
  }
});

test('a legacy save with overlapping channels keeps the earliest live action for each owner', () => {
  const g = ritualWithReviveTargets('tribute');
  g.advance(100);
  const ritual = g.cmd('p1', 'beginCerberusTribute');
  assert.equal(ritual.ok, true);
  g.advance(100);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true);
  const before = g.h.checkpoint();
  for (const [offset, expired, keepHold] of [[-100, false, false], [0, false, true], [100, false, true], [100, true, false]]) {
    const hold = { ...before.holds[0] };
    if (expired) hold.leaseExpiresAt = before.vt;
    const startedAt = hold.startedAt + offset;
    const revive = { reviverId: 'p1', targetId: 'p3', startedAt, completeAt: startedAt + C.REVIVE_MS };
    g.setNow(before.real);
    g.h.restore({ ...before, holds: [hold], revives: [revive, ...before.revives] });
    const repaired = g.h.checkpoint();
    assert.equal(repaired.holds.length, keepHold ? 1 : 0);
    assert.deepEqual(repaired.revives, keepHold ? before.revives : [revive, ...before.revives]);
    g.h.restore(repaired);
    assert.deepEqual(g.h.checkpoint(), repaired, 'restoring a repaired save is idempotent');
    if (keepHold) {
      sustain(g, 'p1', ritual.channelId, ritual.completeAt - before.vt);
      assert.equal(g.cmd('p1', 'finishCerberusTribute', { channelId: ritual.channelId }).witnessId, 'p2');
    }
    g.advance(C.REVIVE_MS);
    assert.equal(g.h.getSnapshot('p3').you.downed, keepHold);
    assert.equal(g.h.getSnapshot('p4').you.hp, C.REVIVE_HP);
  }
});

test('an old double revive keeps only the first target and frees the other for a teammate', () => {
  const g = ritualWithReviveTargets('tribute');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  const cp = g.h.checkpoint();
  cp.revives.push({ ...cp.revives[0], targetId: 'p4' });
  g.h.restore(cp);
  assert.deepEqual(g.h.checkpoint().revives, [cp.revives[0]]);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true);
});

test('a guest can switch roles after rejoining, while a host pause preserves an ongoing revive', () => {
  const g = ritualWithReviveTargets('tribute');
  const first = g.cmd('p2', 'beginCerberusTribute');
  assert.equal(first.witnessId, 'p1');
  for (const connected of [false, true]) g.h.setConnected('p2', connected, g.getNow());
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: first.channelId }).error.code, 'NO_ACTIVE_HOLD');
  g.h.setConnected('p1', false, g.getNow());
  g.advance(C.REVIVE_MS);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.cmd('p2', 'beginCerberusTribute').error.code, 'ALREADY_CHANNELLING');
  for (const connected of [false, true]) g.h.setConnected('p2', connected, g.getNow());
  assert.equal(g.h.getSnapshot('p2').haunt.revives.length, 0);
  assert.equal(deliverTributeHold(g, 'p2').witnessId, 'p1');
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
});

for (const initial of ['tribute', 'revive']) {
  test('a lethal Mark Dash releases a ' + initial + ' so the rescued player can take the other role', () => {
    const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'] });
    for (const id of ['p1', 'p3']) g.walkTo(id, C.TRIBUTE_NODE);
    g.walkTo('p2', 'corner-a');
    const cp = g.h.checkpoint();
    cp.players[0].hp = 1;
    Object.assign(cp.players[2], { hp: 0, downed: true });
    g.h.restore(cp);
    parkCerberusAt(g.h, C.TRIBUTE_NODE, { delayMarkDashMs: 50 });
    g.advance(50);
    assert.equal(g.h.getSnapshot('p1').haunt.attacks[0].targetId, 'p1');
    g.walkTo('p2', C.TRIBUTE_NODE);
    const offer = () => g.cmd('p1', 'beginCerberusTribute');
    const revive = () => g.cmd('p1', 'revive', { targetId: 'p3' });
    const started = initial === 'tribute' ? offer() : revive();
    assert.equal(started.ok, true);
    if (initial === 'tribute') sustain(g, 'p1', started.channelId, C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
    else g.advance(C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
    const snap = g.h.getSnapshot('p1');
    assert.equal(snap.you.downed, true);
    assert.equal(snap.you.hold, null);
    assert.equal(snap.haunt.revives.length, 0);
    assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
    g.advance(C.REVIVE_MS);
    assert.equal((initial === 'tribute' ? revive() : offer()).ok, true);
  });
}

test('exact renewed expiry beats finish and heartbeat, including a delayed duplicate', () => {
  const g = liveRitual('tribute');
  const { channelId } = g.cmd('p1', 'beginCerberusTribute');
  g.advance(500);
  const ack = { channelId, commandId: 'heartbeat' };
  assert.equal(g.cmd('p1', 'holdAck', ack).ok, true);
  g.advance(1499);
  assert.equal(g.cmd('p1', 'holdAck', ack).replayed, true);
  assert.equal(g.h.getSnapshot('p1').you.hold.leaseExpiresAt, g.h.getNow() + 1);
  g.advance(1);
  assert.equal(g.cmd('p1', 'holdAck', ack).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'holdAck', { channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'finishCerberusTribute', { channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.tributesDelivered, 0);
});

for (const [kind, begin, finish, outcome] of [
  ['gate', 'beginGatePass', 'finishGatePass', C.GATE_PASSED_OUTCOME],
  ['mirror', 'beginMirrorBanish', 'finishMirrorBanish', C.BANISHED_OUTCOME],
]) {
  test(`${kind} remembers a heartbeat across cache eviction and restore`, () => {
    const g = liveRitual(kind);
    const { channelId } = g.cmd('p1', begin);
    const heartbeat = { channelId, commandId: 'accepted-heartbeat' };
    g.advance(500);
    const accepted = g.cmd('p1', 'holdAck', heartbeat);
    assert.equal(accepted.ok, true);
    g.h.restore(g.h.checkpoint());
    for (let i = 0; i < 501; i++) assert.equal(g.cmd('p2', 'cancel').ok, true);
    assert.equal(g.h.checkpoint().seen.some(([key]) => key === 'p1:accepted-heartbeat'), false);

    g.advance(C.HOLD_LEASE_MS - 1);
    const saved = g.h.checkpoint();
    g.h.restore(saved);
    for (const pid of ['p1', 'p2']) {
      assert.equal(JSON.stringify(g.h.getSnapshot(pid)).includes(heartbeat.commandId), false);
    }
    assert.equal(g.cmd('p1', 'holdAck', { ...heartbeat, channelId: 'wrong' }).error.code, 'STALE_CHANNEL');
    assert.deepEqual(g.cmd('p1', 'holdAck', heartbeat), { ...accepted, replayed: true });
    assert.deepEqual(g.h.checkpoint(), saved);

    g.advance(1);
    assert.equal(g.cmd('p1', 'holdAck', heartbeat).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.cmd('p1', finish, { channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getPhase(), 'R3');

    g.h.restore(saved);
    g.setNow(saved.real);
    assert.equal(g.cmd('p1', 'holdAck', { channelId }).leaseExpiresAt, saved.vt + C.HOLD_LEASE_MS);
    g.advance(1);
    assert.equal(g.cmd('p1', finish, { channelId }).outcome, outcome);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });
}

test('restore cannot revive an old generation or grant an unacknowledged legacy hold extra time', () => {
  const g = liveRitual('tribute');
  const { channelId } = g.cmd('p1', 'beginCerberusTribute');
  sustain(g, 'p1', channelId, 2000);
  for (const type of ['holdAck', 'finishCerberusTribute']) {
    for (const fault of ['generation', 'expired', 'legacy']) {
      const cp = g.h.checkpoint();
      const [ch] = cp.holds;
      if (fault === 'generation') cp.stopGeneration++;
      if (fault === 'expired') ch.leaseExpiresAt = cp.vt;
      if (fault === 'legacy') {
        ch.holdAcknowledgedAt = ch.startedAt;
        ch.leaseExpiresAt = ch.completeAt + C.HOLD_LEASE_MS;
      }
      const restored = C.createHaunt({ roomId: cp.opts.roomId, checkpoint: cp });
      const result = restored.dispatch('p1', { type, commandId: 'late', channelId, stopGeneration: cp.stopGeneration }, cp.real);
      assert.equal(result.error.code, fault === 'generation' ? 'STALE_GENERATION' : 'NO_ACTIVE_HOLD');
      assert.equal(restored.getSnapshot('p1').you.hold, null);
      assert.equal(restored.getSnapshot('p1').haunt.cerberus.tributesDelivered, 0);
    }
  }
});

// ---------------------------------------------------------------- 6. Full Solo (100 HP) Win Path B — True-Name Mirror Banish
test('full solo (100 HP) Win Path B: speakTrueName at spine + 50-in-5s suppression + 2s Mirror Banish -> COMPLETE CERBERUS_BANISHED', () => {
  const g = fastForwardToR3({ seed: 37, players: ['p1'], pickupAllObols: false });
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.maxHp, C.BOSS_HP_SOLO);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.hp, C.BOSS_HP_SOLO);

  // speakTrueName rejected off spine
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'WRONG_NODE');

  // Move to spine and speak true name
  g.walkTo('p1', C.MIRROR_NODE);
  const tn = g.cmd('p1', 'speakTrueName');
  assert.equal(tn.ok, true);
  assert.equal(tn.trueNameSpoken, true);
  assert.equal(tn.alreadySpoken, false);
  assert.equal(tn.mirrorAvailable, false);

  // Mirror banish rejected before Cerberus is suppressed
  assert.equal(g.cmd('p1', 'beginMirrorBanish').error.code, 'CERBERUS_NOT_SUPPRESSED');

  // Park Cerberus at spine (or adjacent mouth), deal 50 dmg in 5s: strike with obsidian-mirror (20+15=35) + hitCerberus (15)
  parkCerberusAt(g.h, 'mouth'); // 1 hop from spine
  const s1 = g.cmd('p1', 'strike', { targetId: 'cerberus' });
  assert.equal(s1.ok, true);
  assert.equal(s1.damage, 35);
  assert.equal(s1.mirrorBonus, 15);
  assert.equal(s1.suppressed, false);
  assert.equal(s1.suppressionWindowDamage, 35);

  const s2 = g.cmd('p1', 'hitCerberus', { amount: 15 });
  assert.equal(s2.ok, true);
  assert.equal(s2.suppressed, true);
  assert.equal(s2.suppressedNow, true);
  assert.equal(s2.mirrorAvailable, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.suppressedRemainingMs, C.SUPPRESSED_DURATION_MS);

  // Hold Obsidian Mirror at spine for 2s -> COMPLETE CERBERUS_BANISHED
  const bm = g.cmd('p1', 'beginMirrorBanish');
  assert.equal(bm.ok, true);
  assert.equal(bm.itemId, 'obsidian-mirror');
  assert.equal(bm.nodeId, 'spine');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: bm.channelId }).ok, true);
  g.advance(1000);
  const fm = g.cmd('p1', 'finishMirrorBanish', { channelId: bm.channelId });
  assert.equal(fm.ok, true);
  assert.equal(fm.banished, true);
  assert.equal(fm.outcome, 'CERBERUS_BANISHED');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.cerberus.trueNameSpoken, true);
  assert.equal(finalSnap.haunt.cerberus.outcome, 'CERBERUS_BANISHED');
  assert.equal(finalSnap.haunt.boss.outcome, 'CERBERUS_BANISHED');
});

// ---------------------------------------------------------------- 7. Mirror Banish guards & suppression 5s window / 12s recovery
test('Mirror Banish enforces TRUE_NAME_REQUIRED and ITEM_NOT_CARRIED; suppression window expires after 5s and recovers after 12s', () => {
  const g = fastForwardToR3({ seed: 41, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'spine');
  g.walkTo('p1', C.MIRROR_NODE);
  g.walkTo('p2', C.MIRROR_NODE);

  // 30 dmg, wait 5001ms -> window expires, next 30 dmg does NOT suppress
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: 30 }).suppressed, false);
  g.advance(C.SUPPRESS_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.suppressionWindowDamage, 0);
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: 30 }).suppressed, false);

  // Add 20 more within 5s -> suppressed!
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: 20 }).suppressed, true);

  // Cannot mirror banish before speaking true name
  assert.equal(g.cmd('p1', 'beginMirrorBanish').error.code, 'TRUE_NAME_REQUIRED');

  // Speak true name, then verify p2 (not carrying obsidian-mirror) fails with ITEM_NOT_CARRIED
  assert.equal(g.cmd('p2', 'speakTrueName').ok, true);
  assert.equal(g.cmd('p2', 'beginMirrorBanish').error.code, 'ITEM_NOT_CARRIED');

  // p1 starts mirror banish, then let 12s suppression expire -> hold cancelled & Cerberus recovers >= 50% HP
  const bm = g.cmd('p1', 'beginMirrorBanish');
  assert.equal(bm.ok, true);
  sustain(g, 'p1', bm.channelId, C.SUPPRESSED_DURATION_MS);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.cerberus.suppressed, false);
  assert.equal(snap.haunt.cerberus.trueNameSpoken, true, 'trueNameSpoken persists across suppression cycles');
  assert.ok(snap.haunt.cerberus.hp >= C.BOSS_HP_PARTY * 0.5);
  assert.equal(snap.you.hold, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'cerberus-recovered'));
  assert.ok(g.h.getLog().some((e) => e.type === 'cerberus-recovered'));
});

// ---------------------------------------------------------------- 8. 'cerberus' in haunt.strikeTargets & Obsidian Mirror bonus
test('haunt.strikeTargets includes cerberus in R2/R3 within 1 hop when not suppressed, and obsidian-mirror grants +15 melee bonus', () => {
  const g = setupPrepAndStartR1({ seed: 43, players: ['p1', 'p2'] });

  // R1: 'cerberus' is NOT in strikeTargets even on the same node
  parkCerberusAt(g.h, g.h.getSnapshot('p1').you.nodeId);
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('cerberus'), false);

  // Verify +15 melee bonus on pup (p1 carries obsidian-mirror -> 35 dmg; p2 bare -> 20 dmg)
  const pup = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', pup.nodeId);
  const hit1 = g.cmd('p1', 'strike', { targetId: pup.id });
  assert.equal(hit1.ok, true);
  assert.equal(hit1.damage, 35);
  assert.equal(hit1.mirrorBonus, 15);
  assert.equal(hit1.remainingHealth, 5);

  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: >1 hop away -> absent; 1 hop away -> included
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', 'hall');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('cerberus'), false);
  g.walkTo('p1', 'spine'); // 1 hop from mouth
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('cerberus'), true);

  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: included before suppression, removed while suppressed
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('cerberus'), true);
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: 50 }).suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('cerberus'), false);
});

// ---------------------------------------------------------------- 9. 3 Mark Tags failure -> FAILED CERBERUS_TRIBUTE_TAKEN
test('3 un-dodged Cerberus Mark Dash hits deal 15 HP each and fail the haunt at markTags === 3 (CERBERUS_TRIBUTE_TAKEN)', () => {
  const g = setupPrepAndStartR1({ seed: 47, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // Park Cerberus at mouth with Mark Dash imminent; move p1 to spine (1 hop), p2 far away at corner-a
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'corner-a');

  for (let tag = 1; tag <= C.MAX_MARK_TAGS; tag += 1) {
    parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 100 });
    g.advance(100);
    const snapBefore = g.h.getSnapshot('p1');
    const dash = snapBefore.haunt.attacks.find((a) => a.kind === 'cerberus-mark-dash');
    assert.ok(dash, `expected cerberus-mark-dash #${tag} to start`);
    assert.equal(dash.targetId, 'p1');

    // Let Mark Dash land without sidestepping
    g.advance(C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
    const snapAfter = g.h.getSnapshot('p1');
    assert.equal(snapAfter.haunt.cerberus.markTags, tag);
    assert.equal(snapAfter.you.hp, C.PLAYER_HP - tag * C.MARK_DASH_DAMAGE);
    if (tag < C.MAX_MARK_TAGS) {
      assert.equal(g.h.getPhase(), 'R2');
    } else {
      assert.equal(g.h.getPhase(), 'FAILED');
      assert.equal(snapAfter.haunt.cerberus.outcome, 'CERBERUS_TRIBUTE_TAKEN');
      assert.equal(snapAfter.haunt.boss.outcome, 'CERBERUS_TRIBUTE_TAKEN');
      assert.equal(snapAfter.round.complete, true);
    }
  }
});

// ---------------------------------------------------------------- 10. Physical sidestep cleanly dodges Mark Dash & Pup lunges
test('physical sidestep dodges Cerberus Mark Dash cleanly (0 HP lost, 0 markTags) and stumbles Cerberus on LAST_MOMENT', () => {
  const g = fastForwardToR3({ seed: 53, players: ['p1'] });
  g.walkTo('p1', 'spine');

  // Dodge #1: TOO_EARLY (< 500ms) -> 'turned', 0 dmg, 0 markTags
  parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 100 });
  g.advance(100);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.some((a) => a.kind === 'cerberus-mark-dash'));
  g.advance(200);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');
  assert.equal(early.outcome, 'turned');
  assert.equal(early.dodgedMarkDash, true);
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.markTags, 0);

  // Dodge #2: LAST_MOMENT (>= 500ms) -> 'stumble', stuns Cerberus, 0 dmg, 0 markTags
  parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 100 });
  g.advance(100);
  g.advance(C.ATTACK_CONFIG.SIDESTEP_EARLY_MS + 100);
  const late = g.cmd('p1', 'sidestep');
  assert.equal(late.ok, true);
  assert.equal(late.timing, 'LAST_MOMENT');
  assert.equal(late.outcome, 'stumble');
  assert.equal(late.dodgedMarkDash, true);
  assert.equal(g.h.getSnapshot('p1').cerberus.state, 'Stunned');
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.markTags, 0);

  // Sidestep with no incoming attack returns NO_CHARGE
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
});

// ---------------------------------------------------------------- 11. Safety A2: host-drop pause freezes suppression, hold leases & breathers
test('Safety A2: host-drop pause freezes play clock, suppression timers, hold leases, and breathers until host reconnects', () => {
  const g = fastForwardToR3({ seed: 59, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'spine');
  g.walkTo('p1', C.MIRROR_NODE);
  g.walkTo('p2', C.MIRROR_NODE);

  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  assert.equal(g.cmd('p1', 'hitCerberus', { amount: 50 }).suppressed, true);
  const hold = g.cmd('p1', 'beginMirrorBanish');
  assert.equal(hold.ok, true);
  g.advance(500);

  const vtBefore = g.h.getNow();
  const supBefore = g.h.getSnapshot('p1').haunt.cerberus.suppressedRemainingMs;
  const holdBefore = g.h.getSnapshot('p1').you.hold.remainingMs;

  // Host (p1) disconnects -> hostPaused = true
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.h.getSnapshot('p2').haunt.pauseReason, 'host-disconnected');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'mouth' }).error.code, 'HOST_PAUSED');

  // Advance 30 seconds of real time while host is away -> all play clocks frozen!
  g.advance(30000);
  assert.equal(g.h.getNow(), vtBefore);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.suppressedRemainingMs, supBefore);
  assert.equal(g.h.getSnapshot('p1').you.hold.remainingMs, holdBefore);

  // Host reconnects -> play resumes and hold finishes cleanly
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  sustain(g, 'p1', hold.channelId, 1500);
  const fin = g.cmd('p1', 'finishMirrorBanish', { channelId: hold.channelId });
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'CERBERUS_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 12. Safety A2: allStop + stale generation + host-only resume
test('Safety A2: single allStop, stale stopGeneration rejection, and host-only resume', () => {
  const g = fastForwardToR3({ seed: 61, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', C.TRIBUTE_NODE);

  const h1 = g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' });
  assert.equal(h1.ok, true);
  const oldAck = { channelId: h1.channelId, commandId: 'before-stop', stopGeneration: g.h.getStopGeneration() };
  g.advance(400);
  assert.equal(g.cmd('p1', 'holdAck', oldAck).ok, true);

  // Guest triggers allStop
  const gen0 = g.h.getStopGeneration();
  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen0 + 1);
  assert.equal(g.h.getSnapshot('p1').you.hold, null, 'allStop cancels holds');

  // Stale generation command rejected
  const stale = g.h.dispatch('p1', { type: 'move', toNodeId: 'spine', commandId: 'stale-1', stopGeneration: gen0 }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Gameplay command while stopped rejected
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'STOPPED');

  // Guest cannot resume; host can resume
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  // Old packets cannot affect a replacement channel, even with a cached command ID.
  const replacement = g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' });
  assert.equal(replacement.ok, true);
  g.advance(400);
  assert.equal(g.cmd('p1', 'holdAck', oldAck).error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'holdAck', { ...oldAck, stopGeneration: gen0 + 1 }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'finishCerberusTribute', { channelId: h1.channelId, stopGeneration: gen0 }).error.code, 'STALE_GENERATION');
  assert.equal(g.h.getSnapshot('p1').you.hold.leaseExpiresAt, replacement.leaseExpiresAt);

  // forceAllStop also works
  assert.equal(g.h.forceAllStop('server', g.getNow()).ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

// ---------------------------------------------------------------- 13. Safety A2: 2500ms tracking-loss anti-cheat delay & allowlist
test('Safety A2: 2500ms tracking-loss anti-cheat delay blocks actions, allows damage before 2500ms, grants immunity at 2500ms', () => {
  const g = fastForwardToR3({ seed: 67, players: ['p1', 'p2'] });
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'corner-a');

  // Start Mark Dash targeting p1 (1500ms telegraph)
  parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 100 });
  g.advance(100);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.some((a) => a.kind === 'cerberus-mark-dash' && a.targetId === 'p1'));

  // p1 loses AR tracking immediately -> actions blocked, but immunity NOT active yet (delay = 2500ms)
  const lost = g.cmd('p1', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p1', 'cancel').ok, true);

  // Mark Dash hits at +1500ms (< 2500ms anti-cheat delay) -> STILL deals 15 HP and +1 markTag!
  g.advance(C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP - C.MARK_DASH_DAMAGE);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.markTags, 1);
  assert.equal(g.h.getSnapshot('p1').you.trackingImmune, false);

  // Advance remaining 1000ms to reach exact 2500ms -> trackingImmune activates!
  g.advance(C.TRACKING_IMMUNITY_DELAY_MS - C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.trackingImmune, true);

  // Recover tracking -> immunity cleared, actions work again
  const rec = g.h.setTrackingState('p1', 'tracking', g.getNow());
  assert.equal(rec.ok, true);
  assert.equal(rec.trackingImmune, false);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
});

// ---------------------------------------------------------------- 14. Revive, cancelRevive & party wipe failure
test('revive + cancelRevive restore downed player to 50 HP, and wiping all players fails with PARTY_WIPED', () => {
  const g = fastForwardToR3({ seed: 71, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'hall-fork');

  // Down p2 via checkpoint tweak to simulate lethal hit
  const cp = g.h.checkpoint();
  const p2cp = cp.players.find((p) => p.id === 'p2');
  p2cp.hp = 0;
  p2cp.downed = true;
  p2cp.downedBy = 'cerberus-melee';
  g.h.restore(cp);

  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');

  // Start revive then cancelRevive
  const r1 = g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(r1.ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  const c1 = g.cmd('p1', 'cancelRevive');
  assert.equal(c1.ok, true);
  assert.equal(c1.targetId, 'p2');
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');

  // Complete revive after REVIVE_MS (3000ms) -> p2 up at 50 HP
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(C.REVIVE_MS);
  const snap = g.h.getSnapshot('p2');
  assert.equal(snap.you.downed, false);
  assert.equal(snap.you.hp, C.REVIVE_HP);

  // Solo wipe -> FAILED PARTY_WIPED
  const solo = fastForwardToR3({ seed: 72, players: ['p1'] });
  solo.walkTo('p1', 'spine');
  const scp = solo.h.checkpoint();
  scp.players[0].hp = 10;
  solo.h.restore(scp);
  parkCerberusAt(solo.h, 'mouth', { delayMarkDashMs: 50 });
  solo.advance(50 + C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
  assert.equal(solo.h.getPhase(), 'FAILED');
  assert.equal(solo.h.getSnapshot('p1').haunt.cerberus.outcome, 'PARTY_WIPED');
});

// ---------------------------------------------------------------- 15. expireSeat returns items to floor & promotes host
test('expireSeat returns carried obols and obsidian-mirror to floor and promotes remaining player to host', () => {
  const g = fastForwardToR3({ seed: 73, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'spine');

  // Disconnect host p1 (carrying obsidian-mirror & obol-01)
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);

  // Carried items returned to floor at spine so p2 can pick them up without soft-lock
  const snap = g.h.getSnapshot('p2');
  const mirror = snap.items.find((i) => i.id === 'obsidian-mirror');
  const obol1 = snap.items.find((i) => i.id === 'obol-01');
  assert.equal(mirror.state, 'STAGED');
  assert.equal(mirror.nodeId, 'spine');
  assert.equal(obol1.state, 'STAGED');
  assert.equal(obol1.nodeId, 'spine');

  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'obsidian-mirror' }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'obol-01' }).ok, true);
});

for (const replacement of ['p4', 'director', null]) {
  test('concurrent mirror and tribute expiry settles the remaining witness as ' + replacement, () => {
    const players = replacement === 'director' ? ['p1', 'p2', 'p3'] : ['p1', 'p2', 'p3', 'p4'];
    const g = liveRitual('mirror', players);
    for (const id of ['p2', 'p3']) g.walkTo(id, C.TRIBUTE_NODE);
    if (replacement === 'p4') g.walkTo('p4', C.TRIBUTE_NODE);
    assert.equal(g.cmd('p1', 'beginMirrorBanish').ok, true);
    const tribute = g.cmd('p2', 'beginCerberusTribute');
    assert.equal(tribute.witnessId, 'p3');
    g.advance(400);
    for (const pid of ['p1', 'p3']) g.h.setConnected(pid, false, g.getNow());
    expireInEitherOrder(g, ['p1', 'p3'], g.getNow() + 600000);
    const cp = g.h.checkpoint();
    if (!replacement) {
      assert.equal(cp.holds.length, 0);
      assert.ok(cp.log.some((e) => e.channelId === tribute.channelId && e.reason === 'witness-lost'));
      assert.equal(cp.items.find((i) => i.id === tribute.itemId).carriedBy, 'p2');
      return;
    }
    assert.equal(cp.holds.length, 1);
    assert.equal(cp.holds[0].witnessId, replacement);
    assert.equal(cp.holds[0].leaseExpiresAt, tribute.leaseExpiresAt);
    assert.equal(cp.holds[0].completeAt, tribute.completeAt);
    sustain(g, 'p2', tribute.channelId, tribute.completeAt - cp.vt);
    const result = g.cmd('p2', 'finishCerberusTribute', { channelId: tribute.channelId });
    assert.equal(result.witnessId, replacement);
    assert.equal(result.directorWitness, replacement === 'director');
  });
}

test('a still-reserved host keeps its frozen tribute, loses expired revive targets and rebinds on thaw', () => {
  const g = liveRitual('tribute', ['p1', 'p2', 'p3', 'p4']);
  const cp = g.h.checkpoint();
  Object.assign(cp.players.find((p) => p.id === 'p4'), { hp: 0, downed: true });
  g.h.restore(cp);
  const tribute = g.cmd('p1', 'beginCerberusTribute');
  assert.equal(tribute.witnessId, 'p2');
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p4' }).ok, true);
  for (const id of ['p1', 'p2', 'p4']) g.h.setConnected(id, false, g.getNow());
  assert.deepEqual(expireInEitherOrder(g, ['p2', 'p4'], g.getNow() + 123),
    { ok: true, expired: true, promotedHost: null, hostResumed: false });
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.checkpoint().revives.length, 0);
  assert.equal(g.h.checkpoint().holds[0].witnessId, null);
  assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
  assert.equal(g.h.checkpoint().holds[0].witnessId, 'p3');
  sustain(g, 'p1', tribute.channelId, C.TRIBUTE_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishCerberusTribute', { channelId: tribute.channelId }).witnessId, 'p3');
});

test('host expiry cancels its revive without resetting a second revive in progress', () => {
  const g = liveRitual('tribute', ['p1', 'p2', 'p3', 'p4', 'p5']);
  const before = g.h.checkpoint();
  for (const p of before.players.slice(2, 4)) Object.assign(p, { hp: 0, downed: true });
  g.h.restore(before);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  const retained = g.cmd('p2', 'revive', { targetId: 'p4' });
  assert.equal(retained.ok, true);
  g.advance(400);
  for (const id of ['p1', 'p5']) g.h.setConnected(id, false, g.getNow());
  expireInEitherOrder(g, ['p1', 'p5'], g.getNow() + 600000);
  const cp = g.h.checkpoint();
  assert.equal(cp.revives.length, 1);
  assert.equal(cp.revives[0].reviverId, 'p2');
  assert.equal(cp.revives[0].completeAt, retained.completeAt);
  g.advance(retained.completeAt - cp.vt);
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
  assert.equal(g.h.getSnapshot('p4').you.hp, C.REVIVE_HP);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
});

test('host expiry cannot renew the last millisecond of a surviving gate lease', () => {
  const g = liveRitual('gate', ['p1', 'p2', 'p3']);
  const gate = g.cmd('p3', 'beginGatePass');
  assert.equal(gate.ok, true);
  g.advance(C.HOLD_LEASE_MS - 1);
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  expireInEitherOrder(g, ['p1', 'p2'], g.getNow() + 600000);
  assert.equal(g.h.getSnapshot('p3').you.hold.leaseExpiresAt, g.h.getNow() + 1);
  g.advance(1);
  assert.equal(g.cmd('p3', 'holdAck', { channelId: gate.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getPhase(), 'R3');
});

test('a disconnected successor stays frozen with attacks removed and items staged at each last node', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'] });
  g.walkTo('p1', 'spine');
  for (const id of ['p2', 'p3']) g.walkTo(id, 'corner-a');
  parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 50 });
  g.advance(50);
  const frozen = g.h.getNow();
  assert.equal(g.h.checkpoint().attacks[0].targetId, 'p1');
  for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  assert.deepEqual(expireInEitherOrder(g, ['p1', 'p2'], g.getNow() + 600000),
    { ok: true, expired: true, promotedHost: 'p3', hostResumed: false });
  const cp = g.h.checkpoint();
  assert.equal(cp.hostPaused, true);
  assert.equal(cp.attacks.length, 0);
  for (const item of cp.items) {
    assert.equal(item.state, 'STAGED');
    assert.equal(item.carriedBy, null);
    assert.equal(item.nodeId, ['obol-02', 'obol-03'].includes(item.id) ? 'corner-a' : 'spine');
  }
  g.advance(500);
  assert.equal(g.h.getNow(), frozen);
  g.h.setConnected('p3', true, g.getNow());
  g.advance(100);
  assert.equal(g.h.getNow(), frozen + 100);
  assert.equal(g.cmd('p3', 'pickupItem', { itemId: 'obol-02' }).ok, true);
});

test('expiring the entire party never promotes or judges an intermediate downed survivor', () => {
  const g = setupPrepAndStartR1();
  const cp = g.h.checkpoint();
  Object.assign(cp.players[1], { hp: 0, downed: true });
  g.h.restore(cp);
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  assert.deepEqual(expireInEitherOrder(g, ['p1', 'p2']),
    { ok: true, expired: true, promotedHost: null, hostResumed: true });
  assert.equal(g.h.getHost(), null);
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.checkpoint().players.length, 0);
  assert.equal(g.h.getLog().some((e) => ['host-promoted', 'failed'].includes(e.type)), false);
});

for (const pauseOnHostDisconnect of [true, false]) {
  test(`final-seat expiry at 60 seconds freezes play across restore (host pause ${pauseOnHostDisconnect})`, () => {
    const g = setupPrepAndStartR1({ pauseOnHostDisconnect });
    const before = g.h.checkpoint();
    for (const id of ['p1', 'p2']) g.h.setConnected(id, false, before.real);
    const due = before.real + C.DISCONNECT_GRACE_MS;
    assert.equal(expireInEitherOrder(g, ['p1', 'p2'], due).expired, true);
    const empty = g.h.checkpoint();
    assert.equal(empty.players.length, 0);
    assert.equal(empty.vt, before.vt + (pauseOnHostDisconnect ? 0 : C.DISCONNECT_GRACE_MS));
    assert.equal(g.h.getPhase(), 'R1');

    g.advance(12000);
    assert.deepEqual(g.h.checkpoint(), { ...empty, real: due + 12000, lastReal: due + 12000 });
    const restored = C.createCerberusHaunt({ ...empty.opts, checkpoint: g.h.checkpoint() });
    restored.advanceTo(due + 24000);
    assert.deepEqual(restored.checkpoint(), { ...empty, real: due + 24000, lastReal: due + 24000 });
  });
}

test('the exact disconnect-grace tie waits for the final roster but a later poll preserves the original wipe', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3'] });
  const cp = g.h.checkpoint();
  Object.assign(cp.players[0], { hp: 0, downed: true });
  g.h.restore(cp);
  for (const id of ['p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  const before = g.h.checkpoint();
  for (const late of [0, 1]) {
    g.h.restore(before);
    expireInEitherOrder(g, ['p2', 'p3'], before.real + C.DISCONNECT_GRACE_MS + late);
    const log = g.h.getLog();
    const failures = log.filter((e) => e.type === 'failed');
    assert.equal(failures.length, 1);
    assert.equal(failures[0].outcome, 'PARTY_WIPED');
    assert.equal(failures[0].t, before.vt + C.DISCONNECT_GRACE_MS);
    assert.equal(log.indexOf(failures[0]) > log.findLastIndex((e) => e.type === 'seat-expired'), late === 0);
  }
});

test('a third Mark Dash landing at batch expiry retains its damage and tribute verdict', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'] });
  g.walkTo('p1', 'spine');
  for (const id of ['p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  const cp = g.h.checkpoint();
  cp.boss.markTags = C.MAX_MARK_TAGS - 1;
  g.h.restore(cp);
  parkCerberusAt(g.h, 'mouth', { delayMarkDashMs: 50 });
  g.advance(50);
  expireInEitherOrder(g, ['p2', 'p3'], g.getNow() + C.ATTACK_CONFIG.MARK_DASH_TELEGRAPH_MS);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.you.hp, cp.players[0].hp - C.MARK_DASH_DAMAGE);
  assert.equal(snap.haunt.cerberus.outcome, C.TRIBUTE_TAKEN_OUTCOME);
  assert.equal(g.h.getLog().filter((e) => e.type === 'failed').length, 1);
});

test('ALL-STOP transfers both campaign host roles to a connected survivor before resume', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3', 'p4'] });
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  assert.equal(expireInEitherOrder(g, ['p1', 'p2', 'p4', 'missing', 'p1']).promotedHost, 'p4');
  const cp = g.h.checkpoint();
  assert.equal(cp.camp.hostActorId, 'p4');
  assert.equal(cp.preStopCamp.hostActorId, 'p4');
  assert.equal(g.h.getPhase(), 'STOPPED');
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.cmd('p3', 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p4', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
});

test('single-seat and batch expiry share PREP behavior and no-op calls still advance the clock', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.h.setConnected('p1', false, g.getNow());
  const before = g.h.checkpoint();
  const due = g.getNow() + 123;
  const result = g.h.expireSeat('p1', due);
  assert.deepEqual(result, { ok: true, expired: true, promotedHost: 'p2', hostResumed: true });
  const after = g.h.checkpoint();
  g.h.restore(before);
  assert.deepEqual(g.h.expireSeats(['p1'], due), result);
  assert.deepEqual(g.h.checkpoint(), after);
  assert.equal(g.h.getPhase(), 'PREP');
  assert.deepEqual(g.h.expireSeat('p2', due + 1), { ok: false, expired: false });
  assert.deepEqual(g.h.expireSeats(['p1', 'missing'], due + 2), { ok: false, expired: false });
  assert.equal(g.h.checkpoint().real, due + 2);
});

// ---------------------------------------------------------------- 16. Idempotency, dropItem, cancel, setPositions, reset
test('commandId idempotency, dropItem hold cancellation, cancel, setPositions, and reset', () => {
  const g = fastForwardToR3({ seed: 79, players: ['p1'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');

  // Idempotent commandId replay does not double-hit Cerberus
  const c1 = g.h.dispatch('p1', { type: 'hitCerberus', amount: 25, commandId: 'dup-hit', stopGeneration: g.h.getStopGeneration() }, g.getNow());
  const c2 = g.h.dispatch('p1', { type: 'hitCerberus', amount: 25, commandId: 'dup-hit', stopGeneration: g.h.getStopGeneration() }, g.getNow());
  assert.equal(c1.ok, true);
  assert.equal(c2.ok, true);
  assert.equal(c2.replayed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.cerberus.hp, C.BOSS_HP_SOLO - 25);

  // dropItem cancels active hold using that item
  g.walkTo('p1', C.TRIBUTE_NODE);
  const startH = g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' });
  assert.equal(startH.ok, true);
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'obol-01' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'obol-01' }).ok, true);

  // cancel cancels active hold
  const startH2 = g.cmd('p1', 'beginCerberusTribute', { itemId: 'obol-01' });
  assert.equal(startH2.ok, true);
  const canc = g.cmd('p1', 'cancel', { channelId: startH2.channelId });
  assert.equal(canc.ok, true);
  assert.equal(canc.cancelled, true);
  assert.equal(g.h.getSnapshot('p1').you.hold, null);

  // setPositions & reset
  g.h.setPositions({ hall: { x: 1, y: 2 } });
  assert.equal(g.h.checkpoint().opts.positions.hall.x, 1);
  g.h.reset();
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.h.getHost(), null);
});

// ---------------------------------------------------------------- 17. Seeded determinism
test('seeded determinism: identical runs produce bit-for-bit identical final snapshots and logs', () => {
  const runA = playMultiplayerGateWin('minotaur-room-a', 12345);
  const runB = playMultiplayerGateWin('minotaur-room-a', 12345);
  assert.equal(hash(runA.h.getSnapshot('p1')), hash(runB.h.getSnapshot('p1')));
  assert.equal(hash(runA.h.getLog()), hash(runB.h.getLog()));
  assert.equal(runA.h.getRecentLog(5).length, 5);
});

// ---------------------------------------------------------------- 18. Mid-gate checkpoint / restore
test('mid-gate checkpoint/restore preserves all state and completes Gate Pass seamlessly', () => {
  const g = fastForwardToR3({ seed: 89, players: ['p1', 'p2'] });
  parkCerberusAt(g.h, 'mouth');
  g.walkTo('p1', C.TRIBUTE_NODE);
  g.walkTo('p2', C.TRIBUTE_NODE);

  deliverTributeHold(g, 'p1', 'obol-01');
  deliverTributeHold(g, 'p2', 'obol-02');
  deliverTributeHold(g, 'p2', 'obol-03');

  const gate = g.cmd('p1', 'beginGatePass');
  assert.equal(gate.ok, true);
  g.advance(1000);

  // Checkpoint mid-gate hold
  const cp = g.h.checkpoint();
  const snapBefore = g.h.getSnapshot('p1');

  // Restore into a fresh haunt instance
  const h2 = C.createCerberusHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cp });
  assert.deepEqual(h2.getSnapshot('p1'), snapBefore);
  assert.equal(h2.getSnapshot('p1').you.hold.kind, 'cerberus-gate');
  assert.equal(h2.getSnapshot('p1').you.hold.remainingMs, 1000);

  // Renew on the restored instance before advancing the remaining 1000 ms.
  const ack = h2.dispatch('p1', {
    type: 'holdAck',
    channelId: gate.channelId,
    commandId: 'restored-ack',
    stopGeneration: h2.getStopGeneration(),
  }, g.getNow());
  assert.equal(ack.ok, true);
  assert.equal(ack.leaseExpiresAt, h2.getNow() + C.HOLD_LEASE_MS);
  const tFin = g.getNow() + 1000;
  h2.advanceTo(tFin);
  const fin = h2.dispatch('p1', {
    type: 'finishGatePass',
    channelId: gate.channelId,
    commandId: 'restored-finish-gate',
    stopGeneration: h2.getStopGeneration(),
  }, tFin);
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(h2.getPhase(), 'COMPLETE');
  assert.equal(h2.getSnapshot('p1').haunt.cerberus.outcome, 'CERBERUS_GATE_PASSED');
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkCerberusAt(g.h, 'mouth');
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
