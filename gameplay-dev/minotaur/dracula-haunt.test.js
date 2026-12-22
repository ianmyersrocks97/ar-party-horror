'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const D = require('./dracula-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = D.createDraculaHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
  const ids = opts.players || ['p1', 'p2', 'p3'];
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

  // BFS shortest path over non-forbidden nodes in the haunt graph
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
          const path = [];
          let k = toId;
          while (k !== fromId) {
            path.unshift(k);
            k = prev.get(k);
          }
          return path;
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

// Helper: advance through LOBBY -> PREP (pick up all 4 relics/garlic) -> R1
function setupPrepAndStartR1(opts = {}) {
  const g = makeHarness(opts);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.h.getPhase(), 'PREP');

  // Start before finding 2 items is rejected
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up garlic-1 at hall; p2 walks to corner-a -> garlic-2 & corner-b -> holy-water; p3 walks to hall-fork -> crucifix
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'garlic-1' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p2', 'corner-a');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'garlic-2' }).ok, true);
  g.walkTo('p2', 'corner-b');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'holy-water' }).ok, true);

  if (!opts.players || opts.players.includes('p3')) {
    g.walkTo('p3', 'hall-fork');
    assert.equal(g.cmd('p3', 'pickupItem', { itemId: 'crucifix' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 4);
  } else {
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
  }
  assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function completeHold(g, pid, startType, finishType, startFields = {}) {
  const started = g.cmd(pid, startType, startFields);
  assert.equal(started.ok, true, `${startType} failed: ${JSON.stringify(started)}`);
  const { channelId } = started;
  // Send heartbeats within 1000ms lease across the 2000ms hold
  g.advance(700);
  assert.equal(g.cmd(pid, 'holdAck', { channelId }).ok, true);
  g.advance(700);
  assert.equal(g.cmd(pid, 'holdAck', { channelId }).ok, true);
  g.advance(600);
  const finished = g.cmd(pid, finishType, { channelId });
  assert.equal(finished.ok, true, `${finishType} failed: ${JSON.stringify(finished)}`);
  return finished;
}

// Safely neutralize Dracula far enough away or stun/wait while performing holds in scripted tests
function parkDraculaAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  h.restore(cp);
}

function playFullWin(order, roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed });

  // R1: verify seeded Thralls spawned, fight one with strike + sidestep, hang 2 Garlic Wards
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.haunt.enemies.length, D.R1_THRALL_COUNT);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'thrall' && e.alive));

  // Move p1 next to first thrall and strike it twice to kill it
  const thrall0 = r1Snap.haunt.enemies[0];
  g.walkTo('p1', thrall0.nodeId);
  const strike1 = g.cmd('p1', 'strike', { targetId: thrall0.id });
  assert.equal(strike1.ok, true);
  assert.equal(strike1.dead, false);
  // Cooldown enforced
  assert.equal(g.cmd('p1', 'strike', { targetId: thrall0.id }).error.code, 'COOLDOWN');
  g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  const strike2 = g.cmd('p1', 'strike', { targetId: thrall0.id });
  assert.equal(strike2.ok, true);
  assert.equal(strike2.dead, true);

  // Move Dracula away briefly so scripted ward holds finish deterministically
  parkDraculaAt(g.h, 'mouth');

  // Hang ward #1 at tribute-door (p1 carries garlic-1) and ward #2 at hall-fork (p2 carries garlic-2)
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(g.h.getPhase(), 'R1');
  assert.deepEqual(g.h.getSnapshot('p1').haunt.wards.placedNodes, ['tribute-door']);

  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // BREATHER_1: guest cannot skip; host skips breather to enter R2
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: test Dracula stun (50 dmg in 5s -> 2s stun, never felled)
  const dracNode = g.h.getSnapshot('p1').dracula.nodeId;
  g.walkTo('p1', dracNode);
  const h1 = g.cmd('p1', 'hitDracula', { amount: 25 });
  assert.equal(h1.ok, true);
  assert.equal(h1.stunned, false);
  const h2 = g.cmd('p1', 'hitDracula', { amount: 25 });
  assert.equal(h2.ok, true);
  assert.equal(h2.stunned, true);
  assert.equal(h2.draculaState, 'Stunned');
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Down', 'Dracula is never felled in R2');

  // R2: clear both Bat Swarm waves (2 waves x 3 swarms)
  for (let waveNum = 1; waveNum <= D.R2_WAVES; waveNum += 1) {
    assert.equal(g.h.getSnapshot('p1').haunt.wave.index, waveNum);
    assert.equal(g.h.getSnapshot('p1').haunt.wave.total, D.R2_WAVES);
    parkDraculaAt(g.h, 'corner-a');
    const enemies = g.h.getSnapshot('p1').haunt.enemies;
    assert.equal(enemies.length, D.BAT_SWARMS_PER_WAVE);
    for (const bat of enemies) {
      g.walkTo('p1', bat.nodeId);
      g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      const res = g.cmd('p1', 'strike', { targetId: bat.id });
      assert.equal(res.ok, true);
      assert.equal(res.dead, true);
    }
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance via 45s timer (no skipBreather) into R3
  const vtBreather = g.h.getNow();
  g.advance(D.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: Mirror Banish at spine (p2 brings holy-water, p3 brings crucifix)
  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p2', 'spine');
  g.walkTo('p3', 'spine');

  if (order === 'water-then-crucifix') {
    const hw = g.cmd('p2', 'applyHolyWater');
    assert.equal(hw.ok, true);
    assert.equal(hw.holyWaterApplied, true);
    assert.equal(hw.crucifixConfirmed, false);
    assert.equal(g.h.getPhase(), 'R3');

    const cr = completeHold(g, 'p3', 'beginCrucifixHold', 'finishCrucifixHold');
    assert.equal(cr.crucifixConfirmed, true);
  } else {
    const cr = completeHold(g, 'p3', 'beginCrucifixHold', 'finishCrucifixHold');
    assert.equal(cr.crucifixConfirmed, true);
    assert.equal(cr.holyWaterApplied, false);
    assert.equal(g.h.getPhase(), 'R3');

    const hw = g.cmd('p2', 'applyHolyWater');
    assert.equal(hw.ok, true);
    assert.equal(hw.holyWaterApplied, true);
  }

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.scenarioId, 'H6-01.dracula');
  assert.equal(finalSnap.round.state, 'COMPLETE');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.mirror.holyWaterApplied, true);
  assert.equal(finalSnap.haunt.mirror.crucifixConfirmed, true);
  assert.equal(finalSnap.haunt.mirror.outcome, 'DRACULA_MIRROR_BANISHED');
  assert.equal(g.h.getCampaign().completedRounds.length, 3);
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
  return g;
}

// ---------------------------------------------------------------- 1. Win paths (both Mirror Banish orders + both rooms)
test('full multi-round win path (Holy Water -> Crucifix hold) on minotaur-room-a', () => {
  playFullWin('water-then-crucifix', 'minotaur-room-a', 42);
});

test('full multi-round win path (Crucifix hold -> Holy Water, order-agnostic) on minotaur-room-b', () => {
  playFullWin('crucifix-then-water', 'minotaur-room-b', 77);
});

// ---------------------------------------------------------------- 2. Telegraphed Thrall / Bat Swoop sidestep + breather full heal & revive
test('telegraphed thrall charge sidestep (TOO_EARLY / LAST_MOMENT / TOO_LATE) and breather heals & revives', () => {
  const g = setupPrepAndStartR1({ seed: 5 });
  parkDraculaAt(g.h, 'mouth');

  // Position p1 on thrall-01's node and wait for any thrall charge
  const t1 = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', t1.nodeId);

  let foundAtk = null;
  for (let i = 0; i < 60 && !foundAtk; i += 1) {
    g.advance(250);
    foundAtk = g.h.getSnapshot('p1').haunt.attacks[0] || null;
  }
  assert.ok(foundAtk, 'thrall must launch a telegraphed charge at a nearby player');
  assert.equal(foundAtk.kind, 'thrall-charge');

  // Advance >= 500ms into telegraph and sidestep -> LAST_MOMENT stumble, 0 damage
  const targetId = foundAtk.targetId;
  const hp0 = g.h.getSnapshot(targetId).you.hp;
  g.advance(600);
  const dodge = g.cmd(targetId, 'sidestep');
  assert.equal(dodge.ok, true);
  assert.equal(dodge.timing, 'LAST_MOMENT');
  assert.equal(g.h.getSnapshot(targetId).you.hp, hp0);

  // Also verify TOO_EARLY sidestep (< 500ms) and TOO_LATE hit (unanswered)
  let atk2 = null;
  for (let i = 0; i < 60 && !atk2; i += 1) {
    g.advance(250);
    atk2 = g.h.getSnapshot('p1').haunt.attacks[0] || null;
  }
  assert.ok(atk2, 'second thrall charge expected');
  const early = g.cmd(atk2.targetId, 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');

  let atk3 = null;
  for (let i = 0; i < 60 && !atk3; i += 1) {
    g.advance(250);
    atk3 = g.h.getSnapshot('p1').haunt.attacks[0] || null;
  }
  assert.ok(atk3, 'third thrall charge expected');
  const t3HpBefore = g.h.getSnapshot(atk3.targetId).you.hp;
  g.advance(D.ATTACK_CONFIG.CHARGE_TELEGRAPH_MS + 100);
  assert.ok(g.h.getSnapshot(atk3.targetId).you.hp < t3HpBefore, 'unanswered thrall charge must deal TOO_LATE damage');

  // Down p3 and injure p2, then finish R1 to verify BREATHER_1 heals & revives everyone
  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').hp = 30;
  cp.players.find((p) => p.id === 'p3').hp = 0;
  cp.players.find((p) => p.id === 'p3').downed = true;
  cp.players.find((p) => p.id === 'p3').downedBy = 'dracula-melee';
  g.h.restore(cp);

  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });

  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const bSnap = g.h.getSnapshot('p1');
  for (const pl of bSnap.players) {
    assert.equal(pl.hp, D.PLAYER_HP, `${pl.id} healed to full HP in breather`);
    assert.equal(pl.sanity, D.PLAYER_SANITY, `${pl.id} restored to full sanity in breather`);
    assert.equal(pl.downed, false, `${pl.id} revived in breather`);
  }
});

// ---------------------------------------------------------------- 3. Lose path (all players downed -> FAILED)
test('lose path: all players downed transitions campaign to FAILED', () => {
  const g = setupPrepAndStartR1({ seed: 9, players: ['p1', 'p2'] });
  // Stand both players at mouth with Dracula and never sidestep or revive
  g.walkTo('p1', 'mouth');
  g.walkTo('p2', 'mouth');

  for (let i = 0; i < 400 && g.h.getPhase() === 'R1'; i += 1) {
    g.advance(500);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  const camp = g.h.getCampaign();
  assert.equal(camp.phase, 'FAILED');
  assert.equal(camp.completionKind, 'HANDLER_FAILURE');
  assert.deepEqual(camp.failure, { allDowned: true });
  assert.equal(g.h.getSnapshot('p1').players.every((p) => p.downed), true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- 4. Hold lease expiry & cancel (R1 Garlic + R3 Crucifix)
test('R1 Garlic Ward hold: lease expiry at 1000ms, stale channel, early finish, cancel on move/tracking-loss/ALL-STOP', () => {
  const g = setupPrepAndStartR1({ seed: 11 });
  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');

  // 1) Zero heartbeats expires at exact 1000ms boundary; late holdAck cannot revive
  const h1 = g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(h1.ok, true);
  g.advance(D.HOLD_LEASE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'finishGarlic', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');

  // 2) Early finish returns HOLD_TOO_SHORT without cancelling; stale channelId rejected; cancel works
  const h2 = g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(h2.ok, true);
  g.advance(500);
  assert.equal(g.cmd('p1', 'finishGarlic', { channelId: h2.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h1.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(g.cmd('p1', 'cancel', { channelId: h2.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);

  // 3) Cancelled on move
  const h3 = g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(h3.ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.walkTo('p1', 'tribute-door');

  // 4) Cancelled immediately on tracking loss
  const h4 = g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(h4.ok, true);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);

  // 5) Cancelled on ALL-STOP
  const h5 = g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(h5.ok, true);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.wards.placedNodes.length, 0);
});

test('R3 Crucifix Hold: lease expiry, no auto-confirm, cancel on damage/move/tracking-loss/disconnect/cancel/ALL-STOP', () => {
  const g = setupPrepAndStartR1({ seed: 13 });
  parkDraculaAt(g.h, 'mouth');
  // Fast-forward cleanly to R3
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  for (let w = 0; w < D.R2_WAVES; w += 1) {
    parkDraculaAt(g.h, 'corner-a');
    for (const bat of g.h.getSnapshot('p1').haunt.enemies) {
      g.walkTo('p1', bat.nodeId);
      g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      assert.equal(g.cmd('p1', 'strike', { targetId: bat.id }).ok, true);
    }
  }
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p3', 'spine');

  // 1) Lease expiry at 1000ms without holdAck
  const c1 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c1.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);

  // 2) Heartbeats past 2000ms without finishCrucifixHold never auto-confirm, and eventually expire
  const c2 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c2.ok, true);
  for (let i = 0; i < 6; i += 1) {
    g.advance(400);
    g.cmd('p3', 'holdAck', { channelId: c2.channelId });
  }
  assert.equal(g.h.getSnapshot('p3').haunt.mirror.crucifixConfirmed, false);
  g.advance(D.HOLD_LEASE_MS);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);

  // 3) Cancelled on damage from Dracula melee
  const c3 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c3.ok, true);
  const cp = g.h.checkpoint();
  cp.brain.nodeId = 'spine';
  cp.brain.state = 'Attack';
  cp.brain.chase = { targetId: 'p3', lastInputAt: cp.vt, nextAttackAt: cp.vt + 2000 };
  cp.brain.attack = { targetId: 'p3', nodeId: 'spine', telegraphAt: cp.vt, hitAt: cp.vt + 500 };
  g.h.restore(cp);
  g.advance(500);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0, 'damage must cancel crucifix hold');
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'bearer-damaged'));

  // 4) Cancelled on disconnect
  parkDraculaAt(g.h, 'mouth');
  const c4 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c4.ok, true);
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.h.setConnected('p3', true, g.getNow());

  // 5) Cancelled on move & tracking loss & explicit cancel
  const c5 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c5.ok, true);
  assert.equal(g.cmd('p3', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);
  g.walkTo('p3', 'spine');

  const c6 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c6.ok, true);
  assert.equal(g.cmd('p3', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);
  assert.equal(g.cmd('p3', 'trackingState', { state: 'tracking' }).ok, true);

  const c7 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c7.ok, true);
  assert.equal(g.cmd('p3', 'cancel', { channelId: c7.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);

  // 6) Cancelled on ALL-STOP
  const c8 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c8.ok, true);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'resume').ok, true);

  // 7) Cancelled on player going down during hold
  const cpDown = g.h.checkpoint();
  cpDown.players.find((p) => p.id === 'p3').hp = 10;
  g.h.restore(cpDown);
  const c9 = g.cmd('p3', 'beginCrucifixHold');
  assert.equal(c9.ok, true);
  const cpHit = g.h.checkpoint();
  cpHit.brain.nodeId = 'spine';
  cpHit.brain.state = 'Attack';
  cpHit.brain.chase = { targetId: 'p3', lastInputAt: cpHit.vt, nextAttackAt: cpHit.vt + 2000 };
  cpHit.brain.attack = { targetId: 'p3', nodeId: 'spine', telegraphAt: cpHit.vt, hitAt: cpHit.vt + 400 };
  g.h.restore(cpHit);
  g.advance(400);
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
  assert.equal(g.h.getSnapshot('p3').haunt.holds.length, 0);
});

test('R2 bat swarm telegraphed swoops, Dracula 2s stun expiry, and player revive/cancelRevive', () => {
  const g = setupPrepAndStartR1({ seed: 61 });
  parkDraculaAt(g.h, 'mouth');

  // Test revive & cancelRevive in R1
  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').nodeId = 'hall';
  g.h.restore(cp);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(D.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, D.REVIVE_HP);

  // Advance to R2
  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // Verify bat swarm telegraphed swoop + sidestep
  parkDraculaAt(g.h, 'mouth');
  const firstBat = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', firstBat.nodeId);
  let swoop = null;
  for (let i = 0; i < 60 && !swoop; i += 1) {
    g.advance(250);
    swoop = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'bat-swoop') || null;
  }
  assert.ok(swoop, 'bat swarm must launch a telegraphed swoop');
  g.advance(600);
  const dodge = g.cmd(swoop.targetId, 'sidestep');
  assert.equal(dodge.ok, true);
  assert.equal(dodge.timing, 'LAST_MOMENT');

  // Verify Dracula 2s stun expires cleanly after DRACULA_STUN_MS
  const dracNode = g.h.getSnapshot('p1').dracula.nodeId;
  g.walkTo('p1', dracNode);
  assert.equal(g.cmd('p1', 'hitDracula', { amount: 50 }).stunned, true);
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');
  g.advance(D.DRACULA_STUN_MS - 1);
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');
  g.advance(1);
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stunned');
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Down');
});

test('expireSeat with only disconnected remaining players keeps match hostPaused until promoted host reconnects', () => {
  const g = setupPrepAndStartR1({ seed: 71 });
  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p3', false, g.getNow());
  g.h.setConnected('p1', false, g.getNow());
  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, false);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), true);

  // Breather stays paused while promoted host p2 is disconnected
  g.advance(D.BREATHER_MS + 5000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // Reconnecting promoted host clears hostPaused and lets breather advance
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  g.advance(D.BREATHER_MS);
  assert.equal(g.h.getPhase(), 'R2');
});

// ---------------------------------------------------------------- 5. ALL-STOP + strictly host-only resume + STALE_GENERATION + idempotency
test('single ALL-STOP latches STOPPED, enforces STALE_GENERATION, strictly host-only resume, and commandId idempotency', () => {
  const g = setupPrepAndStartR1({ seed: 21 });
  const gen0 = g.h.getStopGeneration();
  const vt0 = g.h.getNow();

  // Command idempotency check before stop
  const move1 = g.h.dispatch('p1', { type: 'move', commandId: 'idem-1', stopGeneration: gen0, toNodeId: 'hall-fork' }, g.getNow());
  assert.equal(move1.ok, true);
  assert.equal(move1.nodeId, 'hall-fork');
  const move1Replay = g.h.dispatch('p1', { type: 'move', commandId: 'idem-1', stopGeneration: gen0, toNodeId: 'hall-fork' }, g.getNow());
  assert.equal(move1Replay.ok, true);
  assert.equal(move1Replay.replayed, true);

  // Guest invokes ALL-STOP
  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getCampaign().phase, 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen0 + 1);
  assert.equal(g.h.getBrain().getCreatureState(), 'Stopped');

  // Second allStop with current generation is idempotent (no second increment)
  const stop2 = g.cmd('p3', 'allStop');
  assert.equal(stop2.ok, true);
  assert.equal(stop2.alreadyStopped, true);
  assert.equal(g.h.getStopGeneration(), gen0 + 1);

  // Old generation rejected with STALE_GENERATION; current generation rejected with STOPPED
  const stale = g.h.dispatch('p1', { type: 'move', commandId: 'stale-1', stopGeneration: gen0, toNodeId: 'hall' }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'STOPPED');

  // Play clock frozen during STOPPED
  g.advance(60000);
  assert.equal(g.h.getNow(), vt0);

  // Strictly host-only resume + matching stopGeneration required
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  const staleResume = g.h.dispatch('p1', { type: 'resume', commandId: 'stale-res', stopGeneration: gen0 }, g.getNow());
  assert.equal(staleResume.error.code, 'STALE_GENERATION');

  const resumed = g.cmd('p1', 'resume');
  assert.equal(resumed.ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stopped');
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Chase');

  // Stale generation still rejected after resume; new generation works and clock runs
  const staleAfter = g.h.dispatch('p1', { type: 'move', commandId: 'stale-2', stopGeneration: gen0, toNodeId: 'hall' }, g.getNow());
  assert.equal(staleAfter.error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getNow(), vt0 + 1000);
});

// ---------------------------------------------------------------- 6. Host-drop pause/resume + expireSeat host handover
test('host-drop pauses play clock and cancels holds; reconnect resumes; expireSeat promotes connected host and drops carried items', () => {
  const g = setupPrepAndStartR1({ seed: 31 });
  parkDraculaAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');
  assert.equal(g.cmd('p1', 'placeGarlic', { wardNodeId: 'tribute-door' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  const vtBefore = g.h.getNow();
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.h.getSnapshot('p2').haunt.pauseReason, 'host-disconnected');
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 0, 'host disconnect cancels active holds');

  // Play clock stays frozen and guest gameplay is blocked
  g.advance(20000);
  assert.equal(g.h.getNow(), vtBefore);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'corner-a' }).error.code, 'HOST_PAUSED');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);

  // Host reconnect resumes match
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  g.advance(500);
  assert.equal(g.h.getNow(), vtBefore + 500);

  // Move to BREATHER_1, disconnect host, and expireSeat('p1') -> promotes p2, drops p1's items, advances breather
  parkDraculaAt(g.h, 'mouth');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  g.walkTo('p2', 'hall-fork');
  completeHold(g, 'p2', 'placeGarlic', 'finishGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // Give p1 holy-water via drop/pickup or verify p3's crucifix drops on expireSeat
  g.h.setConnected('p3', false, g.getNow());
  const exp3 = g.h.expireSeat('p3', g.getNow());
  assert.equal(exp3.ok, true);
  assert.equal(exp3.expired, true);
  const crucifixItem = g.h.getSnapshot('p1').items.find((i) => i.id === 'crucifix');
  assert.equal(crucifixItem.state, 'STAGED', 'expired player drops carried relics onto floor');
  assert.equal(crucifixItem.nodeId, 'hall-fork');

  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  const exp1 = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp1.ok, true);
  assert.equal(exp1.promotedHost, 'p2');
  assert.equal(exp1.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.getCampaign().hostActorId, 'p2');
  assert.equal(g.h.isHostPaused(), false);

  // Breather advances cleanly under promoted host p2
  g.advance(D.BREATHER_MS);
  assert.equal(g.h.getPhase(), 'R2');

  // Expiring last player never throws on advanceTo
  g.h.setConnected('p2', false, g.getNow());
  g.h.expireSeat('p2', g.getNow());
  assert.equal(g.h.getHost(), null);
  assert.doesNotThrow(() => g.advance(10000));
});

// ---------------------------------------------------------------- 7. 2500ms tracking-loss anti-cheat immunity delay
test('2500ms tracking-loss anti-cheat delay: damage lands before 2.5s and is blocked at >= 2.5s', () => {
  assert.equal(D.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = setupPrepAndStartR1({ seed: 55, trackingImmunityDelayMs: 2500 });
  const hpBefore = g.h.getSnapshot('p2').you.hp;

  // p2 loses tracking: outgoing actions blocked immediately, NOT yet immune
  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');
  // p1 unaffected
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);

  // Case A: Dracula melee attack landing at +1000ms (before 2500ms delay) MUST deal damage even in a coarse +4000ms jump
  const cp1 = g.h.checkpoint();
  cp1.brain.nodeId = 'corner-b';
  cp1.brain.state = 'Attack';
  cp1.brain.chase = { targetId: 'p2', lastInputAt: cp1.vt, nextAttackAt: cp1.vt + 2000 };
  cp1.brain.attack = { targetId: 'p2', nodeId: 'corner-b', telegraphAt: cp1.vt, hitAt: cp1.vt + 1000 };
  g.h.restore(cp1);

  g.advance(4000);
  const afterA = g.h.getSnapshot('p2');
  assert.ok(afterA.you.hp < hpBefore, 'damage landing before 2500ms delay must land');
  assert.equal(afterA.you.trackingImmune, true, 'immunity activates after 2500ms delay');

  // Case B: While immune (>= 2500ms), another Dracula attack MUST be blocked
  const hpAfterA = afterA.you.hp;
  const cp2 = g.h.checkpoint();
  cp2.brain.nodeId = 'corner-b';
  cp2.brain.state = 'Attack';
  cp2.brain.chase = { targetId: 'p2', lastInputAt: cp2.vt, nextAttackAt: cp2.vt + 2000 };
  cp2.brain.attack = { targetId: 'p2', nodeId: 'corner-b', telegraphAt: cp2.vt, hitAt: cp2.vt + 500 };
  g.h.restore(cp2);

  g.advance(1000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA, 'damage at >= 2500ms tracking loss must be blocked');

  // Case C: Exact boundary check — attack landing at exact +2500ms after tracking loss MUST be blocked
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  const cp3 = g.h.checkpoint();
  cp3.brain.nodeId = 'corner-b';
  cp3.brain.state = 'Attack';
  cp3.brain.chase = { targetId: 'p2', lastInputAt: cp3.vt, nextAttackAt: cp3.vt + 2000 };
  cp3.brain.attack = { targetId: 'p2', nodeId: 'corner-b', telegraphAt: cp3.vt, hitAt: cp3.vt + 2500 };
  g.h.restore(cp3);

  g.advance(3000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA, 'attack landing at exact 2500ms boundary must be blocked');
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, true);

  // Recovering tracking re-enables outgoing actions
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
});

// ---------------------------------------------------------------- 8. Seeded determinism & checkpoint/restore equivalence
test('seeded determinism: two identical runs produce byte-identical snapshots and logs', () => {
  const g1 = playFullWin('water-then-crucifix', 'minotaur-room-a', 12345);
  const g2 = playFullWin('water-then-crucifix', 'minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

test('checkpoint/restore equivalence preserves full deterministic state across R1, R2, R3, trackingState, hostPaused, and Mirror Banish', () => {
  const g = setupPrepAndStartR1({ roomId: 'minotaur-room-a', seed: 999 });
  parkDraculaAt(g.h, 'mouth');

  // R1: hang ward #1, start hold #2, lose tracking on p3, pause host -> checkpoint & restore mid-flight!
  g.walkTo('p1', 'tribute-door');
  completeHold(g, 'p1', 'placeGarlic', 'finishGarlic', { wardNodeId: 'tribute-door' });
  assert.equal(g.cmd('p3', 'trackingState', { state: 'limited' }).ok, true);
  g.h.setConnected('p1', false, g.getNow());
  const cpMidR1 = JSON.stringify(g.h.checkpoint());

  const clone1 = D.createDraculaHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpMidR1 });
  assert.equal(clone1.isHostPaused(), true);
  assert.equal(clone1.getSnapshot('p3').you.trackingState, 'limited');
  assert.equal(clone1.getSnapshot('p3').you.trackingImmune, false);
  assert.deepEqual(clone1.getSnapshot('p1'), g.h.getSnapshot('p1'));

  // Run identical sequence on BOTH original and restored instances through R2 -> R3 -> COMPLETE
  const pair = [g.h, clone1];
  let now = g.getNow();
  let seq = 5000;
  const both = (fn) => pair.map((inst) => fn(inst));
  const bothCmd = (pid, type, fields = {}) => {
    const cid = `sync-${++seq}`;
    return both((inst) => inst.dispatch(pid, Object.assign({
      type,
      commandId: cid,
      stopGeneration: inst.getStopGeneration(),
    }, fields), now));
  };
  const bothAdv = (ms) => {
    now += ms;
    both((inst) => inst.advanceTo(now));
  };

  both((inst) => inst.setConnected('p1', true, now));
  bothCmd('p3', 'trackingState', { state: 'tracking' });

  // Finish R1 ward #2 at hall-fork (p2 is at corner-b -> spine -> hall-fork)
  bothCmd('p2', 'move', { toNodeId: 'spine' });
  bothCmd('p2', 'move', { toNodeId: 'hall-fork' });
  const [stA, stB] = bothCmd('p2', 'placeGarlic', { wardNodeId: 'hall-fork' });
  assert.equal(stA.channelId, stB.channelId);
  bothAdv(700);
  bothCmd('p2', 'holdAck', { channelId: stA.channelId });
  bothAdv(700);
  bothCmd('p2', 'holdAck', { channelId: stA.channelId });
  bothAdv(600);
  bothCmd('p2', 'finishGarlic', { channelId: stA.channelId });
  assert.deepEqual(both((i) => i.getPhase()), ['BREATHER_1', 'BREATHER_1']);

  // Enter R2 and checkpoint again mid-R2 wave 1
  bothCmd('p1', 'skipBreather');
  assert.deepEqual(both((i) => i.getPhase()), ['R2', 'R2']);
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));

  // Clear R2 waves identically on both
  for (let w = 0; w < D.R2_WAVES; w += 1) {
    for (const inst of pair) parkDraculaAt(inst, 'corner-a');
    const enemies = pair[0].getSnapshot('p1').haunt.enemies;
    for (const bat of enemies) {
      // Walk p1 to bat.nodeId using shortest path from pair[0]
      const curNode = pair[0].getSnapshot('p1').you.nodeId;
      for (const step of g.shortestPath(curNode, bat.nodeId)) {
        bothCmd('p1', 'move', { toNodeId: step });
      }
      bothAdv(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      bothCmd('p1', 'strike', { targetId: bat.id });
    }
  }
  assert.deepEqual(both((i) => i.getPhase()), ['BREATHER_2', 'BREATHER_2']);

  // Enter R3, apply Holy Water, checkpoint mid-R3 ritual, restore into third instance, finish Crucifix hold
  bothCmd('p1', 'skipBreather');
  for (const inst of pair) parkDraculaAt(inst, 'mouth');
  bothCmd('p2', 'move', { toNodeId: 'spine' });
  bothCmd('p3', 'move', { toNodeId: 'spine' });
  bothCmd('p2', 'applyHolyWater');

  const cpMidR3 = JSON.stringify(pair[0].checkpoint());
  const cloneR3 = D.createDraculaHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpMidR3 });
  pair.push(cloneR3);

  const [crA, crB, crC] = bothCmd('p3', 'beginCrucifixHold');
  assert.equal(crA.channelId, crB.channelId);
  assert.equal(crA.channelId, crC.channelId);
  bothAdv(700);
  bothCmd('p3', 'holdAck', { channelId: crA.channelId });
  bothAdv(700);
  bothCmd('p3', 'holdAck', { channelId: crA.channelId });
  bothAdv(600);
  bothCmd('p3', 'finishCrucifixHold', { channelId: crA.channelId });

  assert.deepEqual(both((i) => i.getPhase()), ['COMPLETE', 'COMPLETE', 'COMPLETE']);
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[2].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].getLog()), hash(pair[2].getLog()));
});

test('objective holds and revives reserve only the acting seat', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3', 'p4'] });
  parkDraculaAt(g.h, 'corner-a');
  const node = 'tribute-door';
  g.walkTo('p1', node);
  const cp = g.h.checkpoint();
  for (const player of cp.players) {
    player.nodeId = node;
    if (player.id === 'p2' || player.id === 'p3') {
      player.downed = true;
      player.hp = 0;
    }
  }
  g.h.restore(cp);

  const beginHold = () => g.cmd('p1', 'placeGarlic');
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
  g.advance(D.HOLD_LEASE_MS - 1);
  assert.equal(revive('p1', 'p2').error.code, 'ALREADY_CHANNELLING');
  g.advance(1);
  assert.equal(revive('p1', 'p2').ok, true);
  g.advance(D.REVIVE_MS - 1);
  assert.equal(beginHold().error.code, 'CHANNEL_BUSY');
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(beginHold().ok, true);

  const legacy = g.h.checkpoint();
  legacy.revives.push({
    reviverId: 'p1', targetId: 'p3', startedAt: legacy.vt, completeAt: legacy.vt + D.REVIVE_MS,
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
  parkDraculaAt(g.h, 'mouth');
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
