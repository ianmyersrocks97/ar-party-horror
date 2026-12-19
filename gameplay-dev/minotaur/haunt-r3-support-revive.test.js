'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { H, makeGame, gen, send, tick, walk, runUntil } = require('./haunt-harness.js');

const ROOM = 'minotaur-room-a';
const CFG = H.ATTACK_CONFIG;

function toR1(seed = 5, opts = {}) {
  const g = makeGame(ROOM, seed, 3, opts);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function toR3(seed = 11, opts = {}) {
  const g = makeGame(ROOM, seed, 3, opts);
  runUntil(g, () => g.h.getPhase() === 'R3', 900000);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function surgery(g, edit, keepIsolated = false) {
  const cp = g.h.checkpoint();
  edit(cp);
  g.h = H.createHaunt({ roomId: cp.opts.roomId, seed: cp.opts.seed, checkpoint: cp });
  if (keepIsolated) isolate(g);
}

function isolate(g) {
  for (const id of g.ids) g.h.getBrain().ignorePlayer(id);
}

function downPlayer(g, targetId, nodeId = 'hall') {
  surgery(g, (cp) => {
    for (const ep of cp.engine.players) ep.nodeId = nodeId;
    const p = cp.players.find((x) => x.id === targetId);
    p.downed = true;
    p.hp = 0;
    p.downedBy = 'test';
    const ep = cp.engine.players.find((x) => x.id === targetId);
    ep.connected = false;
  });
}

// ---------------------------------------------------------------- cancelRevive

test('cancelRevive: cancels active revive before 3s, keeps target downed, supports idempotent replay, rejects when none active', () => {
  const g = toR1(5);
  isolate(g);
  downPlayer(g, 'p2', 'hall');
  // Prevent calves from interfering with the revive test
  surgery(g, (cp) => {
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
  });

  // Rejects when no revive is active
  const none = send(g, 'p1', 'cancelRevive');
  assert.equal(none.ok, false);
  assert.equal(none.error.code, 'NO_ACTIVE_REVIVE');

  // Start revive of p2 by p1
  const rev = send(g, 'p1', 'revive', { targetId: 'p2' });
  assert.equal(rev.ok, true, JSON.stringify(rev));

  // Snapshot exposes active revives cleanly with remainingMs
  const snapDuring = g.h.getSnapshot('p1');
  assert.equal(snapDuring.haunt.revives.length, 1);
  assert.deepEqual(snapDuring.haunt.revives[0], {
    reviverId: 'p1',
    targetId: 'p2',
    remainingMs: H.REVIVE_MS,
  });

  // Advance 1.2s (< 3s) and verify remainingMs ticks down
  tick(g, 1200);
  const snapMid = g.h.getSnapshot('p2');
  assert.equal(snapMid.haunt.revives.length, 1);
  assert.equal(snapMid.haunt.revives[0].remainingMs, H.REVIVE_MS - 1200);

  // Another player (p3) has no active revive to cancel
  const otherCancel = send(g, 'p3', 'cancelRevive');
  assert.equal(otherCancel.ok, false);
  assert.equal(otherCancel.error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);

  // p1 cancels the revive with a specific commandId
  const cancelCmd = { type: 'cancelRevive', commandId: 'cr-idemp-1', stopGeneration: gen(g) };
  const c1 = g.h.dispatch('p1', cancelCmd, g.now);
  assert.equal(c1.ok, true);
  assert.equal(c1.cancelled, true);
  assert.equal(c1.targetId, 'p2');
  assert.deepEqual(g.h.getSnapshot('p1').haunt.revives, []);

  // Logged cleanly
  const cancelLogs = g.h.getLog().filter(
    (e) => e.type === 'revive-cancelled' && e.reviverId === 'p1' && e.targetId === 'p2' && e.reason === 'cancelled-by-player',
  );
  assert.equal(cancelLogs.length, 1);

  // Idempotent replay returns same result without double-logging
  const c2 = g.h.dispatch('p1', cancelCmd, g.now);
  assert.equal(c2.ok, true);
  assert.equal(c2.cancelled, true);
  assert.equal(c2.targetId, 'p2');
  assert.equal(c2.replayed, true);
  assert.equal(
    g.h.getLog().filter((e) => e.type === 'revive-cancelled' && e.reason === 'cancelled-by-player').length,
    1,
  );

  // Fresh commandId now fails with NO_ACTIVE_REVIVE
  const c3 = send(g, 'p1', 'cancelRevive');
  assert.equal(c3.ok, false);
  assert.equal(c3.error.code, 'NO_ACTIVE_REVIVE');

  // Advance well past 3s: p2 must remain downed
  tick(g, H.REVIVE_MS + 1000);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true);
});

test('cancelRevive: allowed during trackingState="lost" and hostPaused (never blocked by TRACKING_LOST / HOST_PAUSED)', () => {
  // 1. trackingState='lost'
  const g1 = toR1(5);
  isolate(g1);
  downPlayer(g1, 'p2', 'hall');
  // Put p1 in trackingState='lost' with an active revive via checkpoint to verify envelope allows cancelRevive
  assert.equal(send(g1, 'p1', 'revive', { targetId: 'p2' }).ok, true);
  surgery(g1, (cp) => {
    const p1 = cp.players.find((p) => p.id === 'p1');
    p1.trackingState = 'lost';
    p1.trackingLostAtVt = cp.vt;
  });
  // Normal move is blocked by TRACKING_LOST, but cancelRevive succeeds!
  assert.equal(send(g1, 'p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'TRACKING_LOST');
  const lostCancel = send(g1, 'p1', 'cancelRevive');
  assert.equal(lostCancel.ok, true);
  assert.equal(lostCancel.cancelled, true);
  assert.equal(lostCancel.targetId, 'p2');
  assert.deepEqual(g1.h.getSnapshot('p1').haunt.revives, []);
  // Calling cancelRevive again while still trackingState='lost' returns NO_ACTIVE_REVIVE (not TRACKING_LOST)
  assert.equal(send(g1, 'p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');

  // 2. hostPaused=true
  const g2 = toR1(5);
  isolate(g2);
  downPlayer(g2, 'p2', 'hall');
  assert.equal(send(g2, 'p3', 'revive', { targetId: 'p2' }).ok, true);
  // Simulate hostPaused with an active revive in state to verify envelope permits cancelRevive while hostPaused
  surgery(g2, (cp) => {
    cp.hostPaused = true;
  });
  assert.equal(send(g2, 'p3', 'move', { toNodeId: 'hall-fork' }).error.code, 'HOST_PAUSED');
  const pausedCancel = send(g2, 'p3', 'cancelRevive');
  assert.equal(pausedCancel.ok, true);
  assert.equal(pausedCancel.cancelled, true);
  assert.equal(pausedCancel.targetId, 'p2');
  assert.deepEqual(g2.h.getSnapshot('p3').haunt.revives, []);
  // Second cancel while hostPaused returns NO_ACTIVE_REVIVE (not HOST_PAUSED)
  assert.equal(send(g2, 'p3', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
});

test('cancelRevive & ALL-STOP: ALL-STOP cancels active revive cleanly and target remains downed after resume', () => {
  const g = toR1(5);
  isolate(g);
  downPlayer(g, 'p2', 'hall');
  surgery(g, (cp) => {
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
  });

  assert.equal(send(g, 'p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);

  tick(g, 1000);
  assert.equal(send(g, 'p3', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.deepEqual(g.h.getSnapshot('p1').haunt.revives, []);
  assert.ok(
    g.h.getLog().some((e) => e.type === 'revive-cancelled' && e.reviverId === 'p1' && e.targetId === 'p2' && e.reason === 'all-stop'),
  );

  // Resume and advance past 3s -> p2 stays downed
  assert.equal(send(g, 'p1', 'resume').ok, true);
  tick(g, H.REVIVE_MS + 1000);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true);
});

// ---------------------------------------------------------------- R3 support creatures

test('R3 support creatures: default off preserves legacy R3 behavior; enabled spawns deterministically from seed', () => {
  // Default (r3SupportCreatures omitted -> false)
  const gDefault = toR3(11);
  assert.deepEqual(gDefault.h.getSnapshot('p1').haunt.creatures, []);
  assert.equal(send(gDefault, 'p1', 'strike', { targetId: 'R3-support-001' }).error.code, 'WRONG_PHASE');

  // Enabled: deterministic spawn on entering R3
  const g1 = toR3(11, { r3SupportCreatures: true });
  const g2 = toR3(11, { r3SupportCreatures: true });

  const c1 = g1.h.getSnapshot('p1').haunt.creatures;
  const c2 = g2.h.getSnapshot('p1').haunt.creatures;
  assert.equal(c1.length, 3, 'Math.max(2, players.size) = 3 for 3 players');
  assert.deepEqual(c1.map((c) => c.id), ['R3-support-001', 'R3-support-002', 'R3-support-003']);
  assert.deepEqual(c1, c2, 'same seed produces identical R3 support spawns');

  const graph = g1.h.engine.getGraph();
  for (const c of c1) {
    assert.equal(c.health, 20);
    assert.equal(c.alive, true);
    assert.ok(graph.has(c.nodeId), `valid graph node ${c.nodeId}`);
    assert.equal(graph.get(c.nodeId).forbidden, false, 'never spawns on a forbidden node');
  }

  // Reset clears R3 support creatures
  g1.h.reset();
  assert.deepEqual(g1.h.getSnapshot('p1').haunt.creatures, []);
});

test('R3 support creatures: appear in strikeTargets, can be struck to death, charge & sidestep, freeze on ALL-STOP, survive checkpoint/restore', () => {
  const g = toR3(11, { r3SupportCreatures: true });
  isolate(g);

  // Pull all R3 support creatures onto p1's node so range is guaranteed
  const p1Node = g.h.engine._state.players.get('p1').nodeId;
  surgery(g, (cp) => {
    for (const c of cp.r3Creatures) cp.cnodes[c.id] = p1Node;
    for (const ep of cp.engine.players) ep.nodeId = p1Node;
    cp.attacks = [];
    cp.nextCreatureAt = cp.vt + 60000;
  }, true);

  // Appear in creatures and strikeTargets
  const snap0 = g.h.getSnapshot('p1');
  assert.equal(snap0.haunt.creatures.length, 3);
  assert.deepEqual(snap0.haunt.strikeTargets, ['R3-support-001', 'R3-support-002', 'R3-support-003']);

  // Unknown target rejected with NOT_IN_WAVE
  assert.equal(send(g, 'p1', 'strike', { targetId: 'R2-creature-001' }).error.code, 'NOT_IN_WAVE');

  // Strike R3-support-001 to death
  const strike1 = send(g, 'p1', 'strike', { targetId: 'R3-support-001' });
  assert.equal(strike1.ok, true, JSON.stringify(strike1));
  const afterStrike = g.h.getSnapshot('p1');
  const dead = afterStrike.haunt.creatures.find((c) => c.id === 'R3-support-001');
  assert.equal(dead.health, 0);
  assert.equal(dead.alive, false);
  assert.equal(afterStrike.haunt.strikeTargets.includes('R3-support-001'), false);

  // Cooldown then TARGET_DEAD on re-striking dead support creature
  tick(g, CFG.STRIKE_COOLDOWN_MS);
  assert.equal(send(g, 'p1', 'strike', { targetId: 'R3-support-001' }).error.code, 'TARGET_DEAD');

  // Checkpoint -> restore preserves R3 support creatures, dead state, and positions
  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = H.createHaunt({ roomId: ROOM, seed: 11, checkpoint: cpJson });
  assert.equal(JSON.stringify(restored.checkpoint()), cpJson);
  g.h = restored;
  isolate(g);
  const restoredCreatures = g.h.getSnapshot('p1').haunt.creatures;
  assert.equal(restoredCreatures.length, 3);
  assert.equal(restoredCreatures.find((c) => c.id === 'R3-support-001').alive, false);
  assert.equal(restoredCreatures.find((c) => c.id === 'R3-support-002').alive, true);

  // Wait for an R3 support creature to start a telegraphed kind:'creature' charge
  surgery(g, (cp) => {
    cp.nextCreatureAt = cp.vt + 100;
  }, true);
  tick(g, 200);
  const charge1 = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'creature');
  assert.ok(charge1, 'R3 support creature started a telegraphed creature charge');

  // Sidestep at LAST_MOMENT avoids damage cleanly
  const hpBeforeDodge = g.h.getSnapshot('p1').players.find((p) => p.id === charge1.targetId).hp;
  tick(g, CFG.SIDESTEP_EARLY_MS);
  const dodgeRes = send(g, charge1.targetId, 'sidestep');
  assert.equal(dodgeRes.ok, true, JSON.stringify(dodgeRes));
  assert.equal(dodgeRes.timing, 'LAST_MOMENT');
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === charge1.targetId).hp, hpBeforeDodge);

  // Trigger a second charge and let it land (unsidestepped -> 10 damage)
  surgery(g, (cp) => {
    cp.nextCreatureAt = cp.vt + 100;
  }, true);
  tick(g, 200);
  const charge2 = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'creature');
  assert.ok(charge2, 'second R3 support charge started');
  const hpBeforeHit = g.h.getSnapshot('p1').players.find((p) => p.id === charge2.targetId).hp;
  tick(g, CFG.CHARGE_TELEGRAPH_MS + 100);
  assert.equal(
    g.h.getSnapshot('p1').players.find((p) => p.id === charge2.targetId).hp,
    hpBeforeHit - 10,
    'unsidestepped R3 support charge deals 10 damage',
  );
  assert.ok(
    g.h.getLog().some((e) => e.type === 'damage' && e.source === 'creature-charge' && e.playerId === charge2.targetId && e.amount === 10),
    'creature-charge damage logged',
  );

  // Trigger a third charge and hit ALL-STOP -> cancels charge & freezes support creatures
  surgery(g, (cp) => {
    cp.nextCreatureAt = cp.vt + 100;
  }, true);
  tick(g, 200);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.some((a) => a.kind === 'creature'));
  const stopRes = send(g, 'p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.deepEqual(g.h.getSnapshot('p1').haunt.attacks, [], 'ALL-STOP cancels active R3 support charges');
  assert.equal(g.h.getSnapshot('p1').haunt.creatures.length, 3, 'creatures remain visible while stopped');
  assert.deepEqual(g.h.getSnapshot('p1').haunt.strikeTargets, [], 'no strike targets while stopped');

  const logCountStopped = g.h.getLog().filter((e) => e.type === 'charge-started').length;
  for (let i = 0; i < 100; i += 1) tick(g);
  assert.equal(
    g.h.getLog().filter((e) => e.type === 'charge-started').length,
    logCountStopped,
    'no R3 support charges fire while ALL-STOPped',
  );

  // Resume cleanly
  assert.equal(send(g, 'p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
});

test('R3 support creatures: do not block Minotaur charges in R3', () => {
  const g = toR3(11, { r3SupportCreatures: true });
  const p1Node = g.h.engine._state.players.get('p1').nodeId;

  // Put both R3 support creatures and chasing Minotaur on p1's node
  surgery(g, (cp) => {
    for (const c of cp.r3Creatures) cp.cnodes[c.id] = p1Node;
    cp.nextCreatureAt = cp.vt + 100;
    cp.chargeReadyAt = cp.vt + 100;
    cp.brain.nodeId = p1Node;
    cp.brain.prevNodeId = null;
    cp.brain.state = 'Chase';
    cp.brain.stunUntil = 0;
    cp.brain.downUntil = 0;
    cp.brain.attack = null;
    cp.brain.chase = { targetId: 'p1', lastInputAt: cp.vt, nextAttackAt: cp.vt + 60000 };
    cp.brain.nextStepAt = cp.vt + 60000;
  });

  tick(g, 200);
  const attacks = g.h.getSnapshot('p1').haunt.attacks;
  assert.ok(attacks.some((a) => a.kind === 'creature'), 'R3 support creature charge started');
  assert.ok(attacks.some((a) => a.kind === 'minotaur'), 'Minotaur charge started alongside support charge');
});
