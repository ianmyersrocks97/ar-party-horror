'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const D = require('./drowned-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = D.createDrownedHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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

function parkGhostAt(h, nodeId, opts = {}) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = opts.active ? 'Patrol' : 'Stunned';
  cp.brain.stunUntil = opts.active ? 0 : cp.vt + 300000;
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 300000;
  cp.nextGhostSurgeAt = cp.vt + 300000;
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
  assert.equal(beginRes.timerDurationMs, players.length <= 1 ? D.SOLO_TIMER_MS : D.MULTIPLAYER_TIMER_MS);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 ritual items are picked up; drowned-relic is locked in PREP
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).error.code, 'RELIC_LOCKED');

  // p1 picks up sea-salt at corner-a
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'sea-salt' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  if (players.includes('p2')) {
    // p2 picks up blessing-flask at corner-b
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'blessing-flask' }).ok, true);
    if (opts.pickupBell !== false) {
      const bellHolder = players.includes('p3') ? 'p3' : 'p2';
      g.walkTo(bellHolder, 'mouth');
      assert.equal(g.cmd(bellHolder, 'pickupItem', { itemId: 'silver-bell' }).ok, true);
    }
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'blessing-flask' }).ok, true);
    if (opts.pickupBell !== false) {
      g.walkTo('p1', 'mouth');
      assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'silver-bell' }).ok, true);
    }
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
    if (incoming) g.cmd(fighterId, 'sidestep');
    const fresh = g.h.getSnapshot(fighterId).haunt.enemies.find((e) => e.id === target.id);
    if (!fresh || !fresh.alive) continue;
    g.walkTo(fighterId, fresh.nodeId);
    const res = g.cmd(fighterId, 'strike', { targetId: fresh.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) {
      g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
}

function completeHold(g, pid, beginType, finishType, durationMs, extraFields = {}) {
  const started = g.cmd(pid, beginType, extraFields);
  assert.equal(started.ok, true, `${beginType} failed: ${JSON.stringify(started)}`);
  const { channelId } = started;
  const steps = Math.ceil(durationMs / 1000);
  for (let i = 0; i < steps - 1; i += 1) {
    g.advance(1000);
    const ack = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(ack.ok, true, `holdAck #${i + 1} failed: ${JSON.stringify(ack)}`);
  }
  const rem = durationMs - (steps - 1) * 1000;
  g.advance(rem);
  const finished = g.cmd(pid, finishType, { channelId });
  assert.equal(finished.ok, true, `${finishType} failed: ${JSON.stringify(finished)}`);
  return finished;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkGhostAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < D.R2_WAVES; w += 1) {
    parkGhostAt(g.h, 'mouth');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function playSoloSequentialWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1'] });

  // R1: 3 Tide Wraiths spawn & patrol
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.scenarioId, 'H4-03.drowned-seal');
  assert.equal(r1Snap.drowned.species, 'drowned-ghost');
  assert.deepEqual(r1Snap.creature, r1Snap.drowned);
  assert.equal(r1Snap.haunt.enemies.length, D.R1_WRAITH_COUNT);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'tide-wraith' && e.alive));
  assert.equal(r1Snap.haunt.flood.timerRemainingMs, D.SOLO_TIMER_MS);
  assert.deepEqual(r1Snap.haunt.ritual, r1Snap.haunt.flood);

  parkGhostAt(g.h, 'mouth');
  g.advance(D.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'tide wraiths should patrol deterministically');

  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: 2 waves x 2 Undertow Shades
  for (let w = 1; w <= D.R2_WAVES; w += 1) {
    const snap = g.h.getSnapshot('p1');
    assert.equal(snap.haunt.wave.index, w);
    assert.equal(snap.haunt.wave.total, D.R2_WAVES);
    assert.equal(snap.haunt.enemies.length, D.SHADES_PER_WAVE);
    assert.ok(snap.haunt.enemies.every((e) => e.kind === 'undertow-shade'));
    parkGhostAt(g.h, 'mouth');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance full 45s timer into R3
  const vtBreather = g.h.getNow();
  g.advance(D.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.flood.waterLevel, 0);
  assert.equal(r3Snap.haunt.flood.maxWaterLevel, 4);
  assert.deepEqual(r3Snap.haunt.flood.floodedNodes, []);
  assert.equal(r3Snap.haunt.flood.timerRemainingMs, D.SOLO_TIMER_MS);
  assert.equal(r3Snap.haunt.flood.saltNodeId, 'tribute-door');
  assert.equal(r3Snap.haunt.flood.pourNodeId, 'mouth');
  assert.equal(r3Snap.haunt.flood.placeNodeId, 'corner-b');
  assert.equal(r3Snap.haunt.flood.relicNodeId, 'hall');

  parkGhostAt(g.h, 'corner-a');

  // Step 1: Salt 5s at tribute-door
  g.walkTo('p1', D.SALT_NODE);
  const saltRes = completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  assert.equal(saltRes.salted, true);
  assert.equal(saltRes.saltedBy, 'p1');
  assert.equal(g.h.getSnapshot('p1').haunt.flood.salted, true);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.saltedBy, 'p1');

  // Step 2: Pour 3s at mouth (solo allows same player!)
  g.walkTo('p1', D.POUR_NODE);
  const pourRes = completeHold(g, 'p1', 'beginPour', 'finishPour', D.POUR_DURATION_MS);
  assert.equal(pourRes.poured, true);
  assert.equal(pourRes.pouredBy, 'p1');
  assert.equal(g.h.getSnapshot('p1').haunt.flood.poured, true);

  // Step 3: Pick up drowned-relic at hall, walk to corner-b, Place 3s (2s + 50% carry penalty)
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  const pickRes = g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' });
  assert.equal(pickRes.ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.relicCarriedBy, 'p1');

  g.walkTo('p1', D.PLACE_NODE);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.relicNodeId, D.PLACE_NODE);

  const placeRes = completeHold(g, 'p1', 'beginPlace', 'finishPlace', D.CARRY_PLACE_DURATION_MS);
  assert.equal(placeRes.placed, true);
  assert.equal(placeRes.outcome, 'DROWNED_SEALED');
  assert.equal(g.h.getPhase(), 'COMPLETE');

  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.flood.placed, true);
  assert.equal(finalSnap.haunt.flood.outcome, 'DROWNED_SEALED');
  assert.deepEqual(finalSnap.haunt.ritual, finalSnap.haunt.flood);
  assert.deepEqual(g.phaseOrder(g.h.getLog()), [
    'PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE',
  ]);
  return g;
}

// ---------------------------------------------------------------- 1. Exports, source grounding & purity
test('exports, source-grounded H4-03 constants, and purity (no Date.now / Math.random)', () => {
  assert.equal(D.SCENARIO_ID, 'H4-03.drowned-seal');
  assert.equal(D.createHaunt, D.createDrownedHaunt);
  assert.equal(D.SALT_NODE, 'tribute-door');
  assert.equal(D.POUR_NODE, 'mouth');
  assert.equal(D.RELIC_SPAWN_NODE, 'hall');
  assert.equal(D.PLACE_NODE, 'corner-b');
  assert.equal(D.SALT_DURATION_MS, 5000);
  assert.equal(D.POUR_DURATION_MS, 3000);
  assert.equal(D.PLACE_DURATION_MS, 2000);
  assert.equal(D.CARRY_PLACE_DURATION_MS, 3000);
  assert.equal(D.SOLO_TIMER_MS, 240000);
  assert.equal(D.MULTIPLAYER_TIMER_MS, 180000);
  assert.equal(D.MAX_WATER_LEVEL, 4);
  assert.equal(D.TRACKING_IMMUNITY_DELAY_MS, 2500);
  assert.ok(Array.isArray(D.ITEMS) && D.ITEMS.length >= 4);
  assert.ok(D.ATTACK_CONFIG && typeof D.ATTACK_CONFIG === 'object');

  const src = fs.readFileSync(path.join(__dirname, 'drowned-haunt.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert.equal(/\bDate\.now\b/.test(src), false, 'drowned-haunt.js must not call Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'drowned-haunt.js must not call Math.random');
});

// ---------------------------------------------------------------- 2. Full solo sequential win
test('full solo sequential win: 240s timer, Salt 5s -> Pour 3s -> Carry hall->corner-b -> Place 3s -> COMPLETE DROWNED_SEALED', () => {
  playSoloSequentialWin('minotaur-room-a', 42);
});

// ---------------------------------------------------------------- 3. Multiplayer 2-player distinct-role enforcement
test('multiplayer 2-player distinct-role enforcement (180s timer): p1 blocked from Pour after Salt, p2 blocked from Place after Pour', () => {
  const g = fastForwardToR3({ seed: 51, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'corner-a');

  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS);

  // p1 (has sea-salt) salts tribute-door
  g.walkTo('p1', D.SALT_NODE);
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.saltedBy, 'p1');

  // If p2 hands blessing-flask to p1, p1 MUST be blocked from beginPour by distinct-role rule!
  g.walkTo('p2', D.POUR_NODE);
  assert.equal(g.cmd('p2', 'dropItem', { itemId: 'blessing-flask' }).ok, true);
  g.walkTo('p1', D.POUR_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'blessing-flask' }).ok, true);
  const blockedPour = g.cmd('p1', 'beginPour');
  assert.equal(blockedPour.ok, false);
  assert.equal(blockedPour.error.code, 'ROLE_CONFLICT');

  // Hand flask back to p2; p2 pours at mouth
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'blessing-flask' }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'blessing-flask' }).ok, true);
  completeHold(g, 'p2', 'beginPour', 'finishPour', D.POUR_DURATION_MS);
  assert.equal(g.h.getSnapshot('p2').haunt.flood.pouredBy, 'p2');

  // In 2-player game, p2 (pourer) is blocked from picking up the drowned-relic at hall
  g.walkTo('p2', D.RELIC_SPAWN_NODE);
  const blockedPick = g.cmd('p2', 'pickupItem', { itemId: 'drowned-relic' });
  assert.equal(blockedPick.ok, false);
  assert.equal(blockedPick.error.code, 'ROLE_CONFLICT');

  // p1 (distinct from pouredBy in 2-player) picks up drowned-relic, carries to corner-b, places -> WIN!
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p1', D.PLACE_NODE);
  const placed = completeHold(g, 'p1', 'beginPlace', 'finishPlace', D.CARRY_PLACE_DURATION_MS);
  assert.equal(placed.ok, true);
  assert.equal(placed.outcome, 'DROWNED_SEALED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 4. Multiplayer 3-player distinct-role enforcement
test('multiplayer 3-player distinct-role enforcement: third distinct player required to carry & place relic', () => {
  const g = fastForwardToR3({ seed: 53, players: ['p1', 'p2', 'p3'] });
  parkGhostAt(g.h, 'corner-a');

  // p1 salts, p2 pours
  g.walkTo('p1', D.SALT_NODE);
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g.walkTo('p2', D.POUR_NODE);
  completeHold(g, 'p2', 'beginPour', 'finishPour', D.POUR_DURATION_MS);

  // Both p1 (saltedBy) and p2 (pouredBy) must be blocked from picking up drowned-relic while p3 is living!
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).error.code, 'ROLE_CONFLICT');
  g.walkTo('p2', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'drowned-relic' }).error.code, 'ROLE_CONFLICT');

  // p3 picks up drowned-relic at hall, carries to corner-b, places -> COMPLETE!
  g.walkTo('p3', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p3', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p3', D.PLACE_NODE);
  completeHold(g, 'p3', 'beginPlace', 'finishPlace', D.CARRY_PLACE_DURATION_MS);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p3').haunt.flood.outcome, 'DROWNED_SEALED');
});

// ---------------------------------------------------------------- 5. Relic drop penalty via dropItem -> waterLevel 4 FAILED
test('relic drop penalty via dropItem: resets active place hold, returns relic to hall, raises waterLevel +1, level 4 fails DROWNED_SUBMERGED', () => {
  const g = fastForwardToR3({ seed: 55, players: ['p1'] });
  parkGhostAt(g.h, 'spine');

  g.walkTo('p1', D.SALT_NODE);
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g.walkTo('p1', D.POUR_NODE);
  completeHold(g, 'p1', 'beginPour', 'finishPour', D.POUR_DURATION_MS);

  // Drop #1 during active place hold at corner-b
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p1', D.PLACE_NODE);
  const placeHold = g.cmd('p1', 'beginPlace');
  assert.equal(placeHold.ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  const drop1 = g.cmd('p1', 'dropItem', { itemId: 'drowned-relic' });
  assert.equal(drop1.ok, true);
  assert.equal(drop1.relicDropped, true);
  assert.equal(drop1.waterLevel, 1);
  assert.deepEqual(drop1.floodedNodes, ['corner-a']);

  const afterDrop1 = g.h.getSnapshot('p1');
  assert.equal(afterDrop1.haunt.holds.length, 0, 'active place hold must reset on relic drop');
  assert.equal(afterDrop1.haunt.flood.relicCarriedBy, null);
  assert.equal(afterDrop1.haunt.flood.relicNodeId, 'hall');
  assert.equal(afterDrop1.haunt.flood.waterLevel, 1);
  assert.deepEqual(afterDrop1.haunt.flood.floodedNodes, ['corner-a']);

  // Drop #2 and #3 raise waterLevel to 2 and 3 (deterministic BFS from corner-a: corner-a -> corner-b -> hall)
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  const drop2 = g.cmd('p1', 'dropItem', { itemId: 'drowned-relic' });
  assert.equal(drop2.waterLevel, 2);
  assert.deepEqual(drop2.floodedNodes, ['corner-a', 'corner-b']);

  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  const drop3 = g.cmd('p1', 'dropItem', { itemId: 'drowned-relic' });
  assert.equal(drop3.waterLevel, 3);
  assert.deepEqual(drop3.floodedNodes, ['corner-a', 'corner-b', 'hall']);
  assert.equal(g.h.getPhase(), 'R3');

  // Drop #4 -> waterLevel reaches 4 -> immediate FAILED DROWNED_SUBMERGED!
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  const drop4 = g.cmd('p1', 'dropItem', { itemId: 'drowned-relic' });
  assert.equal(drop4.waterLevel, 4);
  assert.equal(drop4.floodedNodes.length, 4);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getSnapshot('p1').haunt.flood.outcome, 'DROWNED_SUBMERGED');
});

// ---------------------------------------------------------------- 6. Relic drop via downing hit & via disconnect
test('relic drop penalty triggers on downing hit and on carrier disconnect', () => {
  const g = fastForwardToR3({ seed: 57, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');

  g.walkTo('p1', D.SALT_NODE);
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g.walkTo('p2', D.POUR_NODE);
  completeHold(g, 'p2', 'beginPour', 'finishPour', D.POUR_DURATION_MS);

  // p1 picks up relic and walks to corner-b
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p1', D.PLACE_NODE);

  // Case A: p1 takes a lethal surge attack -> downed -> relic returns to hall & waterLevel += 1
  const cp = g.h.checkpoint();
  cp.brain.state = 'Patrol';
  cp.brain.stunUntil = 0;
  cp.players.find((p) => p.id === 'p1').hp = 10;
  cp.attacks.push({
    id: 'atk-lethal-carrier',
    kind: 'drowned-surge',
    creatureId: 'drowned-ghost',
    targetId: 'p1',
    damage: 15,
    startedAt: cp.vt,
    hitAt: cp.vt + 500,
    gen: cp.stopGeneration,
  });
  g.h.restore(cp);
  g.advance(500);

  const afterDown = g.h.getSnapshot('p2');
  assert.equal(afterDown.players.find((p) => p.id === 'p1').downed, true);
  assert.equal(afterDown.haunt.flood.relicCarriedBy, null);
  assert.equal(afterDown.haunt.flood.relicNodeId, 'hall');
  assert.equal(afterDown.haunt.flood.waterLevel, 1);

  // Revive p1 at corner-b, then p1 picks up relic again (wait: let p2 disconnect while carrying in solo-living state)
  g.walkTo('p2', D.PLACE_NODE);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.advance(D.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p1').you.downed, false);

  // Make p2 carry relic in a 3-player game or have p1 (host) disconnect with pauseOnHostDisconnect: false
  const g2 = fastForwardToR3({ seed: 59, players: ['p1', 'p2', 'p3'] });
  parkGhostAt(g2.h, 'mouth');
  g2.walkTo('p1', D.SALT_NODE);
  completeHold(g2, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g2.walkTo('p2', D.POUR_NODE);
  completeHold(g2, 'p2', 'beginPour', 'finishPour', D.POUR_DURATION_MS);
  g2.walkTo('p3', D.RELIC_SPAWN_NODE);
  assert.equal(g2.cmd('p3', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g2.walkTo('p3', D.PLACE_NODE);
  assert.equal(g2.cmd('p3', 'beginPlace').ok, true);

  // Guest carrier p3 disconnects -> place hold cancels, but transient Wi-Fi drop preserves relic during grace!
  g2.h.setConnected('p3', false, g2.getNow());
  const afterDisc = g2.h.getSnapshot('p1');
  assert.equal(afterDisc.haunt.holds.length, 0);
  assert.equal(afterDisc.haunt.flood.relicCarriedBy, 'p3');
  assert.equal(afterDisc.haunt.flood.waterLevel, 0);

  // Once p3's seat expires -> relic resets to hall and waterLevel rises +1!
  g2.h.expireSeat('p3', g2.getNow() + 100);
  const afterExpire = g2.h.getSnapshot('p1');
  assert.equal(afterExpire.haunt.flood.relicCarriedBy, null);
  assert.equal(afterExpire.haunt.flood.relicNodeId, 'hall');
  assert.equal(afterExpire.haunt.flood.waterLevel, 1);
  assert.deepEqual(afterExpire.haunt.flood.floodedNodes, ['corner-a']);
});

// ---------------------------------------------------------------- 7. Flood node damage vs dry relocation & breather recession
test('flood node deals 8 HP + 6 Sanity every 3000ms; relocating to dry node stops damage; breather recedes flood', () => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1'] });
  parkGhostAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // Freeze enemies & ghost far away so only flood interacts with p1
  const cp = g.h.checkpoint();
  cp.nextEnemyAttackAt = cp.vt + 120000;
  cp.nextGhostSurgeAt = cp.vt + 120000;
  cp.brain.nodeId = 'mouth';
  cp.brain.nextStepAt = cp.vt + 120000;
  for (const w of cp.shadeWaves.waves) {
    for (const e of w.enemies) {
      e.nodeId = 'mouth';
      e.nextPatrolAt = cp.vt + 120000;
    }
  }
  g.h.restore(cp);

  // Move p1 onto corner-a (first flood origin node) before flood starts
  g.walkTo('p1', 'corner-a');
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
  assert.equal(g.h.getSnapshot('p1').you.sanity, 100);
  assert.equal(g.h.getSnapshot('p1').you.onFloodedNode, false);

  // Advance 15000ms -> corner-a floods, but exposure only starts AFTER flooding (0 damage at exact 15s)
  g.advance(D.R2_FLOOD_EXPAND_EVERY_MS);
  const atFlood = g.h.getSnapshot('p1');
  assert.equal(atFlood.haunt.flood.waterLevel, 1);
  assert.deepEqual(atFlood.haunt.flood.floodedNodes, ['corner-a']);
  assert.equal(atFlood.you.onFloodedNode, true);
  assert.equal(atFlood.nodes.find((n) => n.id === 'corner-a').flooded, true);
  assert.equal(atFlood.you.hp, 100);
  assert.equal(atFlood.you.sanity, 100);

  // Advance 3000ms -> 1 tick of flood chill damage (-8 HP, -6 Sanity)
  g.advance(D.FLOOD_DAMAGE_EVERY_MS);
  const after1 = g.h.getSnapshot('p1');
  assert.equal(after1.you.hp, 100 - D.FLOOD_HP_DAMAGE);
  assert.equal(after1.you.sanity, 100 - D.FLOOD_SANITY_DAMAGE);

  // Advance 6000ms -> 2 more ticks (-16 HP, -12 Sanity)
  g.advance(D.FLOOD_DAMAGE_EVERY_MS * 2);
  const after3 = g.h.getSnapshot('p1');
  assert.equal(after3.you.hp, 100 - 3 * D.FLOOD_HP_DAMAGE);
  assert.equal(after3.you.sanity, 100 - 3 * D.FLOOD_SANITY_DAMAGE);

  // Relocate physically to dry node corner-b -> exposure resets, no further damage
  g.walkTo('p1', 'corner-b');
  assert.equal(g.h.getSnapshot('p1').you.onFloodedNode, false);
  const hpDry = g.h.getSnapshot('p1').you.hp;
  const sanDry = g.h.getSnapshot('p1').you.sanity;
  g.advance(5000);
  assert.equal(g.h.getSnapshot('p1').you.hp, hpDry);
  assert.equal(g.h.getSnapshot('p1').you.sanity, sanDry);

  // Clear R2 -> BREATHER_2 recedes flood & full heals
  for (let w = 0; w < D.R2_WAVES; w += 1) {
    parkGhostAt(g.h, 'mouth');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  const breatherSnap = g.h.getSnapshot('p1');
  assert.equal(breatherSnap.haunt.flood.waterLevel, 0);
  assert.deepEqual(breatherSnap.haunt.flood.floodedNodes, []);
  assert.equal(breatherSnap.you.hp, 100);
  assert.equal(breatherSnap.you.sanity, 100);
});

// ---------------------------------------------------------------- 8. Finale timer expiration -> FAILED DROWNED_SUBMERGED
test('R3 finale timer expiration fails with FAILED DROWNED_SUBMERGED (solo 240s and multiplayer 180s exact boundaries)', () => {
  // Solo 240s timer
  const solo = fastForwardToR3({ seed: 63, players: ['p1'] });
  parkGhostAt(solo.h, 'mouth');
  solo.walkTo('p1', 'tribute-door'); // dry even as flood rises across corner-a, hall, corner-b
  assert.equal(solo.h.getSnapshot('p1').haunt.flood.timerRemainingMs, D.SOLO_TIMER_MS);

  solo.advance(D.SOLO_TIMER_MS - 1);
  assert.equal(solo.h.getPhase(), 'R3');
  assert.equal(solo.h.getSnapshot('p1').haunt.flood.timerRemainingMs, 1);

  solo.advance(1);
  assert.equal(solo.h.getPhase(), 'FAILED');
  assert.equal(solo.h.getSnapshot('p1').haunt.flood.timerRemainingMs, 0);
  assert.equal(solo.h.getSnapshot('p1').haunt.flood.outcome, 'DROWNED_SUBMERGED');

  // Multiplayer 180s timer
  const mp = fastForwardToR3({ seed: 65, players: ['p1', 'p2'] });
  parkGhostAt(mp.h, 'mouth');
  mp.walkTo('p1', 'tribute-door');
  mp.walkTo('p2', 'tribute-door');
  assert.equal(mp.h.getSnapshot('p1').haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS);

  mp.advance(D.MULTIPLAYER_TIMER_MS - 1);
  assert.equal(mp.h.getPhase(), 'R3');
  assert.equal(mp.h.getSnapshot('p1').haunt.flood.timerRemainingMs, 1);

  mp.advance(1);
  assert.equal(mp.h.getPhase(), 'FAILED');
  assert.equal(mp.h.getSnapshot('p1').haunt.flood.timerRemainingMs, 0);
  assert.equal(mp.h.getSnapshot('p1').haunt.flood.outcome, 'DROWNED_SUBMERGED');
});

// ---------------------------------------------------------------- 9. Ritual ordering, +50% carry duration, hold lease expiry & cancel
test('ritual ordering guards, +50% carry place duration (3000ms vs 2000ms), hold lease expiry, and cancel without spending items', () => {
  const g = fastForwardToR3({ seed: 67, players: ['p1'] });
  parkGhostAt(g.h, 'corner-a');

  // Cannot pour before salting; cannot pick up relic before pouring
  g.walkTo('p1', D.POUR_NODE);
  assert.equal(g.cmd('p1', 'beginPour').error.code, 'SALT_REQUIRED');
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).error.code, 'RELIC_LOCKED');

  // Start salt hold, let 1500ms lease expire without holdAck -> cancelled, sea-salt NOT spent
  g.walkTo('p1', D.SALT_NODE);
  const s1 = g.cmd('p1', 'beginSalt');
  assert.equal(s1.ok, true);
  g.advance(D.HOLD_LEASE_MS);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.h.getSnapshot('p1').items.find((i) => i.id === 'sea-salt').spent, false);

  // Start salt hold again and cancel explicitly
  const s2 = g.cmd('p1', 'beginSalt');
  assert.equal(s2.ok, true);
  assert.equal(g.cmd('p1', 'cancel', { channelId: s2.channelId }).cancelled, true);

  // Complete Salt & Pour
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g.walkTo('p1', D.POUR_NODE);
  completeHold(g, 'p1', 'beginPour', 'finishPour', D.POUR_DURATION_MS);

  // Pick up relic and verify carry penalty requires 3000ms (2000ms is HOLD_TOO_SHORT!)
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p1', D.PLACE_NODE);

  const pStart = g.cmd('p1', 'beginPlace');
  assert.equal(pStart.ok, true);
  assert.equal(pStart.durationMs, D.CARRY_PLACE_DURATION_MS);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: pStart.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: pStart.channelId }).ok, true);
  // At 2000ms (base PLACE_DURATION_MS), carry penalty makes it too short!
  assert.equal(g.cmd('p1', 'finishPlace', { channelId: pStart.channelId }).error.code, 'HOLD_TOO_SHORT');

  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishPlace', { channelId: pStart.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 10. Sidestep timing, silver-bell stun, hitDrowned & strike in R3
test('sidestep timing (TOO_EARLY vs LAST_MOMENT), silver-bell stun synergy, and hitDrowned / strike ghost suppression in R3', () => {
  const g = setupPrepAndStartR1({ seed: 69, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');

  // Sidestep TOO_EARLY (< 500ms) and LAST_MOMENT (>= 500ms) on Tide Wraith surge
  const wraithId = g.h.getSnapshot('p1').haunt.enemies[0].id;
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-wraith-early',
    kind: 'tide-surge-dash',
    creatureId: wraithId,
    targetId: 'p1',
    damage: 12,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1500,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(200);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');

  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-wraith-late',
    kind: 'tide-surge-dash',
    creatureId: wraithId,
    targetId: 'p1',
    damage: 12,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 1500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(600);
  const late = g.cmd('p1', 'sidestep');
  assert.equal(late.ok, true);
  assert.equal(late.timing, 'LAST_MOMENT');
  assert.ok(g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === wraithId).stumbledUntil > g.h.getNow());

  // Fast-forward to R3 and test Drowned Ghost stun via hitDrowned (without bell: 50 dmg window) and strike (with silver-bell: instant stun)
  const g3 = fastForwardToR3({ seed: 71, players: ['p1', 'p2'] });
  parkGhostAt(g3.h, 'spine', { active: true });
  g3.walkTo('p1', 'spine'); // p1 does NOT carry silver-bell (p2 carries it)
  g3.walkTo('p2', 'spine');

  // p1 without silver-bell: 25 + 25 = 50 within 5s stuns Drowned Ghost
  const h1 = g3.cmd('p1', 'hitDrowned', { amount: 25 });
  assert.equal(h1.ok, true);
  assert.equal(h1.stunned, false);
  const h2 = g3.cmd('p1', 'hitDrowned', { amount: 25 });
  assert.equal(h2.ok, true);
  assert.equal(h2.stunned, true);
  assert.equal(h2.drownedState, 'Stunned');

  // Wait for stun to wear off
  g3.advance(D.DROWNED_STUN_MS);
  assert.notEqual(g3.h.getBrain().getCreatureState(), 'Stunned');

  // p2 carries silver-bell -> single strike on drowned-ghost stuns immediately and cancels ghost surge!
  parkGhostAt(g3.h, 'spine', { active: true });
  const cpAtk = g3.h.checkpoint();
  cpAtk.attacks.push({
    id: 'atk-ghost-surge',
    kind: 'drowned-surge',
    creatureId: 'drowned-ghost',
    targetId: 'p1',
    damage: 15,
    startedAt: cpAtk.vt,
    hitAt: cpAtk.vt + 1500,
    gen: cpAtk.stopGeneration,
  });
  g3.h.restore(cpAtk);

  assert.ok(g3.h.getSnapshot('p2').haunt.strikeTargets.includes('drowned-ghost'));
  const bellStrike = g3.cmd('p2', 'strike', { targetId: 'drowned-ghost' });
  assert.equal(bellStrike.ok, true);
  assert.equal(bellStrike.bellUsed, true);
  assert.equal(bellStrike.stunned, true);
  assert.equal(bellStrike.drownedState, 'Stunned');
  assert.equal(g3.h.getSnapshot('p2').haunt.attacks.length, 0, 'stunning ghost cancels active ghost surge');
});

// ---------------------------------------------------------------- 11. Safety A2: host-drop pause freezes finale timer & flood timer
test('Safety A2: host-drop pause freezes play clock, R3 finale timer, and flood expansion cadence', () => {
  const g = fastForwardToR3({ seed: 73, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');
  g.walkTo('p1', 'tribute-door');
  g.walkTo('p2', 'tribute-door');

  // Advance 10s into R3 -> 170000ms remaining
  g.advance(10000);
  const before = g.h.getSnapshot('p2');
  assert.equal(before.haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS - 10000);
  assert.equal(before.haunt.flood.waterLevel, 0);
  const vtBefore = g.h.getNow();

  // Host disconnects -> match pauses
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');

  // Advance 90000ms real time while hostPaused -> vt, finale timer, and flood cadence MUST all remain frozen!
  g.advance(90000);
  assert.equal(g.h.getNow(), vtBefore);
  const during = g.h.getSnapshot('p2');
  assert.equal(during.haunt.hostPaused, true);
  assert.equal(during.haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS - 10000);
  assert.equal(during.haunt.flood.waterLevel, 0);
  assert.deepEqual(during.haunt.flood.floodedNodes, []);

  // Host reconnects -> play resumes with exact preserved timers
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  const after = g.h.getSnapshot('p1');
  assert.equal(after.haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS - 10000);

  // Advance 35000ms (total 45000ms virtual time in R3 -> exact 1st flood rise in MP!)
  g.advance(35000);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.waterLevel, 1);
  assert.deepEqual(g.h.getSnapshot('p1').haunt.flood.floodedNodes, ['corner-a']);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.timerRemainingMs, D.MULTIPLAYER_TIMER_MS - 45000);
});

// ---------------------------------------------------------------- 12. Safety A2: allStop, host-only resume & stopGeneration
test('Safety A2: single allStop, host-only resume, stopGeneration fencing, and forceAllStop', () => {
  const g = fastForwardToR3({ seed: 75, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');
  g.walkTo('p1', D.SALT_NODE);
  const hold = g.cmd('p1', 'beginSalt');
  assert.equal(hold.ok, true);

  // Any player (guest p2) can trigger allStop -> cancels active holds, bumps stopGeneration
  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(stopRes.stopGeneration, 1);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);

  // Stale stopGeneration (0) rejected
  const stale = g.h.dispatch('p1', { type: 'resume', commandId: 'stale-1', stopGeneration: 0 }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Guest cannot resume; normal actions blocked when STOPPED
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'STOPPED');

  // Clock frozen while STOPPED
  const vtStopped = g.h.getNow();
  const timerStopped = g.h.getSnapshot('p1').haunt.flood.timerRemainingMs;
  g.advance(30000);
  assert.equal(g.h.getNow(), vtStopped);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.timerRemainingMs, timerStopped);

  // Host resumes cleanly back to R3
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.flood.timerRemainingMs, timerStopped);

  // forceAllStop works directly from server/test
  const fStop = g.h.forceAllStop('server', g.getNow());
  assert.equal(fStop.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), 2);
});

// ---------------------------------------------------------------- 13. Safety A2: tracking-loss anti-cheat delay (2500ms)
test('Safety A2: tracking-loss blocks actions except allowlist and enforces 2500ms anti-cheat immunity delay', () => {
  const g = setupPrepAndStartR1({ seed: 77, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');

  // p2 loses tracking -> outgoing move blocked, allowlist commands still accepted
  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p2', 'cancel').ok, true);

  // Case A: Attack landing at +2499ms (strictly before 2500ms) MUST still hit!
  const hp0 = g.h.getSnapshot('p2').you.hp;
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-before-2500',
    kind: 'tide-surge-dash',
    creatureId: cp1.wraiths[0].id,
    targetId: 'p2',
    damage: 12,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 2499,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(2500);

  const afterA = g.h.getSnapshot('p2');
  assert.equal(afterA.you.hp, hp0 - 12);
  assert.equal(afterA.you.trackingImmune, true);

  // Case B: Attack landing at exact +2500ms boundary is BLOCKED by tracking immunity!
  const hpAfterA = afterA.you.hp;
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.setTrackingState('p2', 'limited', g.getNow()).ok, true);
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-exact-2500',
    kind: 'tide-surge-dash',
    creatureId: cp2.wraiths[0].id,
    targetId: 'p2',
    damage: 12,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 2500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(3000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, true);

  // Recovering tracking clears immunity and re-enables movement
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
});

// ---------------------------------------------------------------- 14. Revive (3s) & cancelRevive safety parity
test('revive (3s) and cancelRevive allowed under tracking loss and host pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 79, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');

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

  // Full 3s revive succeeds at exact boundary
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(D.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, D.REVIVE_HP);
});

// ---------------------------------------------------------------- 15. Seat expiry & host promotion
test('expireSeat promotes connected guest to host, lifts hostPaused, and drops regular items at last node', () => {
  const g = fastForwardToR3({ seed: 81, players: ['p1', 'p2'] });
  parkGhostAt(g.h, 'mouth');
  g.walkTo('p1', 'hall-fork');

  // Host p1 disconnects -> hostPaused
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  // Seat expires -> p2 promoted to host, hostPaused lifted, p1's sea-salt returned to hall-fork
  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);

  const salt = g.h.getSnapshot('p2').items.find((i) => i.id === 'sea-salt');
  assert.equal(salt.state, 'STAGED');
  assert.equal(salt.nodeId, 'hall-fork');
});

// ---------------------------------------------------------------- 16. Command idempotency, getRecentLog, setPositions, reset
test('commandId idempotency, getRecentLog(n), setPositions, and reset() cleanliness', () => {
  const g = setupPrepAndStartR1({ seed: 83, players: ['p1', 'p2'] });
  g.h.setPositions({ hall: [0, 0, 0] });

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
  assert.equal(g.h.getSnapshot('p1').haunt.flood.waterLevel, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.flood.outcome, null);
});

// ---------------------------------------------------------------- 17. Seeded determinism
test('seeded determinism: two identical runs produce byte-identical snapshots, logs, and checkpoints', () => {
  const g1 = playSoloSequentialWin('minotaur-room-a', 12345);
  const g2 = playSoloSequentialWin('minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

// ---------------------------------------------------------------- 18. Mid-ritual checkpoint / restore continuation
test('mid-place checkpoint/restore produces byte-for-byte identical continuation to COMPLETE', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 999, players: ['p1'] });
  parkGhostAt(g.h, 'corner-a');

  g.walkTo('p1', D.SALT_NODE);
  completeHold(g, 'p1', 'beginSalt', 'finishSalt', D.SALT_DURATION_MS);
  g.walkTo('p1', D.POUR_NODE);
  completeHold(g, 'p1', 'beginPour', 'finishPour', D.POUR_DURATION_MS);
  g.walkTo('p1', D.RELIC_SPAWN_NODE);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'drowned-relic' }).ok, true);
  g.walkTo('p1', D.PLACE_NODE);

  const started = g.cmd('p1', 'beginPlace');
  assert.equal(started.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);

  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = D.createDrownedHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpJson });
  assert.deepEqual(restored.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(restored.getSnapshot('p1').haunt.holds.length, 1);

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
  assert.deepEqual(bothCmd('p1', 'holdAck', { channelId: started.channelId }).map((r) => r.ok), [true, true]);
  bothAdv(1000);
  assert.deepEqual(bothCmd('p1', 'finishPlace', { channelId: started.channelId }).map((r) => r.ok), [true, true]);
  assert.deepEqual(pair.map((i) => i.getPhase()), ['COMPLETE', 'COMPLETE']);

  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].checkpoint()), hash(pair[1].checkpoint()));
});

test('one seat can lead only one revive or objective hold at a time', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = fastForwardToR3({ players });
  const node = D.SALT_NODE;
  parkGhostAt(g.h, 'corner-a');
  for (const id of players) g.walkTo(id, node);
  const cp = g.h.checkpoint();
  for (const p of cp.players.filter((p) => p.id === 'p3' || p.id === 'p4')) {
    Object.assign(p, { hp: 0, downed: true });
  }
  g.h.restore(cp);

  const revive = (actor, targetId) => g.cmd(actor, 'revive', { targetId });
  const beginHold = () => g.cmd('p1', 'beginSalt');
  assert.equal(revive('p1', 'p3').ok, true);
  assert.equal(revive('p1', 'p4').error.code, 'CHANNEL_BUSY');
  assert.equal(revive('p2', 'p3').ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p2', 'cancelRevive').ok, true);
  assert.equal(beginHold().error.code, 'CHANNEL_BUSY');
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);

  const hold = beginHold();
  assert.equal(hold.ok, true, JSON.stringify(hold));
  assert.equal(revive('p1', 'p3').error.code, 'CHANNEL_BUSY');
  assert.equal(revive('p2', 'p3').ok, true);
  const conflicting = g.h.checkpoint();
  conflicting.revives.push({ ...conflicting.revives[0], reviverId: 'p1', targetId: 'p4' });
  g.h.restore(conflicting);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  assert.equal(g.h.getSnapshot('p1').you.hold.id, hold.channelId);

  g.advance(D.HOLD_LEASE_MS);
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
  assert.equal(revive('p1', 'p4').ok, true);
  const duplicate = g.h.checkpoint();
  duplicate.revives.push({ ...duplicate.revives[1], targetId: 'p3' });
  g.h.restore(duplicate);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(revive('p1', 'p4').ok, true);
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkGhostAt(g.h, 'mouth');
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
