'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const C = require('./clown-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = C.createClownHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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

function parkClownAt(h, nodeId, { delayThrowMs = 60000 } = {}) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  if (delayThrowMs !== null) {
    cp.nextThrowAt = cp.vt + delayThrowMs;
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

  // p1 picks up sledge-prop at hall-fork, then flash-bulb at corner-a
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'sledge-prop' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'flash-bulb' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'brass-whistle' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupWhistle !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'brass-whistle' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
  } else {
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 2);
  }

  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function clearActiveEnemies(g, pid, targetPhase) {
  for (let guard = 0; guard < 30 && g.h.getPhase() !== targetPhase; guard += 1) {
    const snap = g.h.getSnapshot(pid);
    if (snap.haunt.clown.activeThrow && snap.haunt.clown.activeThrow.targetId === pid) {
      assert.equal(g.cmd(pid, 'dodgeThrow').ok, true);
    }
    const alive = snap.haunt.enemies.find((e) => e.alive);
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

function completeClownStrikeHold(g, pid, extraFields = {}) {
  const started = g.cmd(pid, 'beginClownStrike', extraFields);
  assert.equal(started.ok, true, `beginClownStrike failed: ${JSON.stringify(started)}`);
  g.advance(750);
  assert.equal(g.cmd(pid, 'holdAck', { channelId: started.channelId }).ok, true);
  g.advance(750);
  const finished = g.cmd(pid, 'finishClownStrike', { channelId: started.channelId });
  assert.equal(finished.ok, true, `finishClownStrike failed: ${JSON.stringify(finished)}`);
  return finished;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function playPartyBanishWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  g.walkTo('p1', C.STRIKE_NODE);
  g.walkTo('p2', C.STRIKE_NODE);

  for (let hit = 1; hit <= C.HITS_REQUIRED; hit += 1) {
    parkClownAt(g.h, C.STRIKE_NODE);
    assert.equal(g.cmd('p1', 'hitClown', { amount: 30 }).suppressed, false);
    const sup = g.cmd('p2', 'hitClown', { amount: 20 });
    assert.equal(sup.suppressed, true);
    assert.equal(sup.strikeAvailable, true);
    const done = completeClownStrikeHold(g, 'p1');
    assert.equal(done.hitsLanded, hit);
    if (hit < C.HITS_REQUIRED) {
      assert.equal(done.banished, false);
      assert.equal(g.h.getPhase(), 'R3');
      assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressed, false);
    } else {
      assert.equal(done.banished, true);
      assert.equal(done.outcome, 'CLOWN_BANISHED');
      assert.equal(g.h.getPhase(), 'COMPLETE');
    }
  }
  return g;
}

// ---------------------------------------------------------------- 1. Source grounding, exports, API contract & purity
test('exports, source-grounded constants, API contract, and zero Date.now/Math.random', () => {
  assert.equal(C.SCENARIO_ID, 'H0-03.humming-clown');
  assert.equal(C.STRIKE_NODE, 'mouth');
  assert.equal(C.STRIKE_DURATION_MS, 1500);
  assert.equal(C.HITS_REQUIRED, 3);
  assert.equal(C.TELL_WINDOW_MS, 1000);
  assert.equal(C.BOSS_HP_PARTY, 200);
  assert.equal(C.BOSS_HP_SOLO, 100);
  assert.equal(C.SUPPRESS_DAMAGE, 50);
  assert.equal(C.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(C.SUPPRESSED_DURATION_MS, 10000);
  assert.equal(C.THROW_DAMAGE, 20);
  assert.equal(C.TRACKING_IMMUNITY_DELAY_MS, 2500);
  assert.equal(C.createHaunt, C.createClownHaunt);
  assert.ok(C.ATTACK_CONFIG && typeof C.ATTACK_CONFIG === 'object');
  assert.deepEqual(
    C.ITEMS.map((i) => ({ id: i.id, nodeId: i.nodeId })),
    [
      { id: 'sledge-prop', nodeId: 'hall-fork' },
      { id: 'flash-bulb', nodeId: 'corner-a' },
      { id: 'brass-whistle', nodeId: 'corner-b' },
    ],
  );

  // Pure clock & deterministic RNG check: zero Date.now or Math.random in source
  const src = fs.readFileSync(path.join(__dirname, 'clown-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\b/.test(src), false, 'clown-haunt.js must not call Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'clown-haunt.js must not call Math.random');

  // Verify API surface & snapshot aliases
  const h = C.createClownHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  const requiredMethods = [
    'addPlayer', 'setConnected', 'setTrackingState', 'setPositions', 'dispatch',
    'advanceTo', 'getSnapshot', 'getPhase', 'getHost', 'getLog', 'getRecentLog',
    'isHostPaused', 'forceAllStop', 'expireSeat', 'getGraph', 'getStopGeneration',
    'getBrain', 'checkpoint', 'restore', 'reset',
  ];
  for (const m of requiredMethods) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  h.addPlayer({ id: 'p1', name: 'P1' });
  const snap = h.getSnapshot('p1');
  assert.equal(snap.scenarioId, 'H0-03.humming-clown');
  assert.deepEqual(snap.creature, snap.clown);
  assert.deepEqual(snap.haunt.boss, snap.haunt.clown);
  assert.equal(snap.haunt.clown.maxHp, 100);
  assert.equal(snap.haunt.clown.suppressionThreshold, 50);
  assert.equal(snap.haunt.clown.hitsRequired, 3);
  assert.equal(snap.haunt.clown.strikeNodeId, 'mouth');
  assert.equal(snap.haunt.clown.activeThrow, null);
});

// ---------------------------------------------------------------- 2. Full Solo win flow (100 HP)
test('full solo win flow (100 HP): LOBBY -> PREP -> R1 -> BREATHER_1 (45s timer) -> R2 -> BREATHER_2 -> R3 -> 3 strikes -> COMPLETE CLOWN_BANISHED', () => {
  const g = setupPrepAndStartR1({ seed: 7, players: ['p1'], soloPickupWhistle: false });
  assert.equal(g.h.getSnapshot('p1').haunt.clown.maxHp, C.BOSS_HP_SOLO);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hp, C.BOSS_HP_SOLO);
  assert.equal(g.h.getSnapshot('p1').haunt.enemies.length, 3);
  assert.deepEqual(g.h.getSnapshot('p1').haunt.enemies.map((e) => e.id), ['stalker-01', 'stalker-02', 'stalker-03']);

  parkClownAt(g.h, 'mouth');

  // Take damage in R1 so we verify BREATHER_1 full heal
  const cpDmg = g.h.checkpoint();
  cpDmg.players[0].hp = 45;
  cpDmg.players[0].sanity = 60;
  g.h.restore(cpDmg);

  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);
  assert.equal(g.h.getSnapshot('p1').you.sanity, C.PLAYER_SANITY);
  assert.equal(g.h.getSnapshot('p1').haunt.breather.remainingMs, C.BREATHER_MS);

  // Let BREATHER_1 elapse naturally via 45s timer -> R2
  g.advance(C.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.getSnapshot('p1').haunt.wave.index, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.wave.total, 2);

  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  g.walkTo('p1', C.STRIKE_NODE);

  for (let hit = 1; hit <= 3; hit += 1) {
    parkClownAt(g.h, C.STRIKE_NODE);
    // Strike clown with sledge-prop (+40) + hitClown (10) -> 50 dmg -> suppressed!
    const s1 = g.cmd('p1', 'strike', { targetId: 'clown' });
    assert.equal(s1.ok, true);
    assert.equal(s1.damage, 40);
    assert.equal(s1.suppressed, false);
    const s2 = g.cmd('p1', 'hitClown', { amount: 10 });
    assert.equal(s2.suppressed, true);
    assert.equal(s2.strikeAvailable, true);
    assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs, C.SUPPRESSED_DURATION_MS);

    const res = completeClownStrikeHold(g, 'p1');
    assert.equal(res.hitsLanded, hit);
    if (hit < 3) {
      assert.equal(g.h.getPhase(), 'R3');
      assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressed, false);
      assert.ok(g.h.getSnapshot('p1').haunt.clown.hp >= C.BOSS_HP_SOLO * 0.5);
      // Need a fresh suppression before the next strike
      assert.equal(g.cmd('p1', 'beginClownStrike').error.code, 'CLOWN_NOT_SUPPRESSED');
      g.advance(C.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.clown.hitsLanded, 3);
  assert.equal(finalSnap.haunt.clown.outcome, 'CLOWN_BANISHED');
  assert.equal(finalSnap.haunt.boss.outcome, 'CLOWN_BANISHED');
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
});

// ---------------------------------------------------------------- 3. Full Multiplayer win flow (200 HP) & strikeTargets
test('full multiplayer win flow (200 HP) and clown inclusion in haunt.strikeTargets in R2/R3', () => {
  const g = setupPrepAndStartR1({ seed: 11, players: ['p1', 'p2'] });
  assert.equal(g.h.getSnapshot('p1').haunt.clown.maxHp, C.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hp, C.BOSS_HP_PARTY);

  // In R1, 'clown' is NOT in strikeTargets even if adjacent
  parkClownAt(g.h, g.h.getSnapshot('p1').you.nodeId);
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), false);

  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // In R2: within 1 hop of Clown -> 'clown' in strikeTargets; >1 hop away -> absent
  parkClownAt(g.h, 'mouth');
  g.walkTo('p1', 'hall'); // hall -> hall-fork -> spine -> mouth (3 hops)
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), false);
  g.walkTo('p1', 'spine'); // 1 hop from mouth
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), true);

  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  g.walkTo('p1', 'mouth');
  g.walkTo('p2', 'spine'); // 1 hop from mouth
  parkClownAt(g.h, 'mouth');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), true);
  assert.equal(g.h.getSnapshot('p2').haunt.strikeTargets.includes('clown'), true);

  // Hit 1: p1 flash-bulb (+35) + p2 hitClown (+15) -> suppressed, 'clown' removed from strikeTargets while suppressed
  assert.equal(g.cmd('p1', 'useFlashBulb').suppressed, false);
  assert.equal(g.cmd('p2', 'hitClown', { amount: 15 }).suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), false);
  assert.equal(completeClownStrikeHold(g, 'p1').hitsLanded, 1);
  // After reel recovery, 'clown' is back in strikeTargets
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('clown'), true);

  // Hit 2 & Hit 3
  for (let hit = 2; hit <= 3; hit += 1) {
    parkClownAt(g.h, 'mouth');
    assert.equal(g.cmd('p2', 'hitClown', { amount: 50 }).suppressed, true);
    assert.equal(completeClownStrikeHold(g, 'p1').hitsLanded, hit);
  }
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p2').haunt.clown.outcome, 'CLOWN_BANISHED');
});

// ---------------------------------------------------------------- 4. Humming Throw 1.0s tell window — failing deals 20 HP
test('Humming Throw 1.0s tell window in R2 and R3 deals 20 HP clown-throw-hit if not dodged', () => {
  const g = setupPrepAndStartR1({ seed: 13, players: ['p1'] });
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // Keep Clown away from p1 at hall so only Humming Throw hits
  g.walkTo('p1', 'hall');
  parkClownAt(g.h, 'mouth', { delayThrowMs: 1000 });
  const hp0 = g.h.getSnapshot('p1').you.hp;

  // Advance 1000ms -> throw starts with 1000ms tell window
  g.advance(1000);
  const thr = g.h.getSnapshot('p1').haunt.clown.activeThrow;
  assert.ok(thr, 'Humming Throw should be active');
  assert.equal(thr.targetId, 'p1');
  assert.equal(thr.hitAt - thr.startedAt, C.TELL_WINDOW_MS);
  assert.equal(thr.remainingMs, 1000);

  // At +999ms, still active and no damage yet
  g.advance(999);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow.remainingMs, 1);
  assert.equal(g.h.getSnapshot('p1').you.hp, hp0);

  // At +1ms (exact 1000ms), throw hits for 20 HP!
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);
  assert.equal(g.h.getSnapshot('p1').you.hp, hp0 - C.THROW_DAMAGE);
  assert.ok(g.h.getLog().some((e) => e.type === 'clown-throw-hit' && e.amount === 20));
});

// ---------------------------------------------------------------- 5. Dodging Humming Throw via dodgeThrow AND physical sidestep
test('Humming Throw is dodged cleanly via dodgeThrow AND via physical sidestep inside 1000ms tell window', () => {
  const g = fastForwardToR3({ seed: 17, players: ['p1'] });
  g.walkTo('p1', 'hall');

  // No active throw -> NO_ACTIVE_THROW
  assert.equal(g.cmd('p1', 'dodgeThrow').error.code, 'NO_ACTIVE_THROW');

  // 1) Dodge via dodgeThrow
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });
  g.advance(500);
  assert.ok(g.h.getSnapshot('p1').haunt.clown.activeThrow);
  g.advance(400);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow.remainingMs, 600);
  const d1 = g.cmd('p1', 'dodgeThrow');
  assert.equal(d1.ok, true);
  assert.equal(d1.dodged, true);
  assert.equal(d1.via, 'dodgeThrow');
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);

  // 2) Dodge via physical sidestep
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });
  g.advance(500);
  assert.ok(g.h.getSnapshot('p1').haunt.clown.activeThrow);
  g.advance(600);
  const d2 = g.cmd('p1', 'sidestep');
  assert.equal(d2.ok, true);
  assert.equal(d2.dodged, true);
  assert.equal(d2.dodgedThrow, true);
  assert.equal(d2.via, 'sidestep');
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP);
  assert.ok(g.h.getLog().some((e) => e.type === 'clown-throw-dodged' && e.via === 'sidestep'));
});

// ---------------------------------------------------------------- 6. useFlashBulb disrupts active throw, +35 dmg, CLOWN_ALREADY_SUPPRESSED guard
test('useFlashBulb disrupts active Humming Throw, deals +35 suppression damage, enforces cooldown/range, and guards CLOWN_ALREADY_SUPPRESSED', () => {
  const g = fastForwardToR3({ seed: 19, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });

  // Out of range check
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'useFlashBulb').error.code, 'OUT_OF_RANGE');

  // Move p1 to spine (1 hop from mouth); launch throw aimed at p2 or p1
  g.walkTo('p1', 'spine');
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });
  g.advance(500);
  assert.ok(g.h.getSnapshot('p1').haunt.clown.activeThrow);
  const hp1Before = g.h.getSnapshot('p1').you.hp;
  const hp2Before = g.h.getSnapshot('p2').you.hp;

  // Fire Flash Bulb -> disrupts active throw, -10 sanity, -1 use, +35 suppression dmg
  const fb = g.cmd('p1', 'useFlashBulb');
  assert.equal(fb.ok, true);
  assert.equal(fb.throwDisrupted, true);
  assert.equal(fb.amount, 35);
  assert.equal(fb.damageDealt, 35);
  assert.equal(fb.sanity, 90);
  assert.equal(fb.usesRemaining, 2);
  assert.equal(fb.suppressionWindowDamage, 35);
  assert.equal(fb.suppressed, false);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);

  // Cooldown enforced immediately
  assert.equal(g.cmd('p1', 'useFlashBulb').error.code, 'ITEM_ON_COOLDOWN');

  // Advance past old throw hitAt -> nobody took throw damage
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').you.hp, hp1Before);
  assert.equal(g.h.getSnapshot('p2').you.hp, hp2Before);

  // +15 more within 5s suppresses the Clown!
  const sup = g.cmd('p1', 'hitClown', { amount: 15 });
  assert.equal(sup.suppressed, true);
  assert.equal(sup.suppressedNow, true);

  // While suppressed, Clown does NOT launch Humming Throws
  const cpThrow = g.h.checkpoint();
  cpThrow.nextThrowAt = cpThrow.vt + 500;
  g.h.restore(cpThrow);
  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);

  // Guard: useFlashBulb while suppressed returns CLOWN_ALREADY_SUPPRESSED without spending charges or sanity!
  const cpReady = g.h.checkpoint();
  cpReady.items.find((i) => i.id === 'flash-bulb').readyAt = 0;
  g.h.restore(cpReady);
  const guarded = g.cmd('p1', 'useFlashBulb');
  assert.equal(guarded.ok, false);
  assert.equal(guarded.error.code, 'CLOWN_ALREADY_SUPPRESSED');
  const bulbAfter = g.h.getSnapshot('p1').items.find((i) => i.id === 'flash-bulb');
  assert.equal(bulbAfter.uses, 2);
  assert.equal(g.h.getSnapshot('p1').you.sanity, 90);
});

// ---------------------------------------------------------------- 7. Suppression 50-in-5s decay & recovery keeps hitsLanded
test('suppression 50-in-5s window decays cleanly and suppression expiry restores 50% HP while keeping hitsLanded', () => {
  const g = fastForwardToR3({ seed: 23, players: ['p1', 'p2'] });
  g.walkTo('p1', 'mouth');
  parkClownAt(g.h, 'mouth');

  // 30 dmg at t=0, wait 5001ms -> decays to 0
  assert.equal(g.cmd('p1', 'hitClown', { amount: 30 }).suppressionWindowDamage, 30);
  g.advance(C.SUPPRESS_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressionWindowDamage, 0);

  // Another 30 dmg does NOT suppress; +20 within 5s DOES suppress
  parkClownAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitClown', { amount: 30 }).suppressed, false);
  g.advance(2000);
  parkClownAt(g.h, 'mouth');
  const sup = g.cmd('p1', 'hitClown', { amount: 20 });
  assert.equal(sup.suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs, C.SUPPRESSED_DURATION_MS);

  // Land hit 1 -> hitsLanded = 1, Clown recovers
  assert.equal(completeClownStrikeHold(g, 'p1').hitsLanded, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressed, false);

  // Suppress again (bringing HP low via 120 dmg -> 0 HP), then let 10s expire WITHOUT striking
  parkClownAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitClown', { amount: 120 }).suppressed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hp, 0);

  g.advance(C.SUPPRESSED_DURATION_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressed, true);
  g.advance(1);

  const afterRec = g.h.getSnapshot('p1').haunt.clown;
  assert.equal(afterRec.suppressed, false);
  assert.equal(afterRec.hp, C.BOSS_HP_PARTY * 0.5);
  assert.equal(afterRec.hitsLanded, 1, 'hitsLanded must be KEPT across suppression expirations');
  assert.equal(g.h.getPhase(), 'R3');
});

// ---------------------------------------------------------------- 8. 1.5s hold lease expiry, walk-away, damage, recovery cancel, HOLD_TOO_SHORT, no auto-confirm
test('1.5s clown-strike hold lifecycle: wrong node, unsuppressed, lease expiry, walk-away, damage, recovery cancel, HOLD_TOO_SHORT, no auto-confirm', () => {
  const g = fastForwardToR3({ seed: 29, players: ['p1', 'p2'] });

  // Away from mouth -> WRONG_NODE
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'beginClownStrike').error.code, 'WRONG_NODE');

  // At mouth while unsuppressed -> CLOWN_NOT_SUPPRESSED
  g.walkTo('p1', C.STRIKE_NODE);
  g.walkTo('p2', C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'beginClownStrike').error.code, 'CLOWN_NOT_SUPPRESSED');

  // Suppress Clown
  parkClownAt(g.h, C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);

  // 1) Lease expiry at 1500ms without holdAck cancels hold
  const h1 = g.cmd('p1', 'beginClownStrike');
  assert.equal(h1.ok, true);
  // Concurrent striker blocked with STRIKE_IN_PROGRESS
  assert.equal(g.cmd('p2', 'beginClownStrike').error.code, 'STRIKE_IN_PROGRESS');
  g.advance(C.HOLD_LEASE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'finishClownStrike', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');

  // 2) Cancel on walking away from mouth
  const h2 = g.cmd('p1', 'beginClownStrike');
  assert.equal(h2.ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.walkTo('p1', C.STRIKE_NODE);

  // 3) Cancel on damage mid-hold
  const h3 = g.cmd('p1', 'beginClownStrike');
  assert.equal(h3.ok, true);
  const cpDmg = g.h.checkpoint();
  cpDmg.attacks.push({
    id: 'atk-interrupt',
    kind: 'mimic-lunge',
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
  assert.equal(g.h.getSnapshot('p1').you.hp, C.PLAYER_HP - 10);

  // 4) Cancel on Clown recovering when 10s suppression window expires
  const rem = g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs;
  g.advance(rem - 500);
  const hRec = g.cmd('p1', 'beginClownStrike');
  assert.equal(hRec.ok, true);
  g.advance(500);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressed, false);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'clown-recovered'));

  // 5) Re-suppress: HOLD_TOO_SHORT at 1499ms AND no silent auto-confirm at 1500ms; cancel works
  parkClownAt(g.h, C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
  const h5 = g.cmd('p1', 'beginClownStrike');
  assert.equal(h5.ok, true);
  g.advance(750);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h5.channelId }).ok, true);
  g.advance(749);
  assert.equal(g.cmd('p1', 'finishClownStrike', { channelId: h5.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hitsLanded, 0, 'explicit strike must not silently auto-confirm');
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(g.cmd('p1', 'cancel', { channelId: h5.channelId }).cancelled, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
});

// ---------------------------------------------------------------- 9. sledge-prop +20 melee bonus & dropItem/pickupItem
test('sledge-prop grants reusable +20 melee bonus vs Stalkers, Mimics, and Clown and respects dropItem/pickupItem & cooldown', () => {
  const g = setupPrepAndStartR1({ seed: 31, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth');

  // p1 carries sledge-prop (40 dmg), p2 does not (20 dmg)
  const s1 = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p2', s1.nodeId);
  const r2 = g.cmd('p2', 'strike', { targetId: s1.id });
  assert.equal(r2.ok, true);
  assert.equal(r2.damage, 20);
  assert.equal(r2.sledgeBonus, 0);
  assert.equal(r2.remainingHealth, 20);
  assert.equal(r2.dead, false);

  // Cooldown check
  assert.equal(g.cmd('p2', 'strike', { targetId: s1.id }).error.code, 'COOLDOWN');

  // p1 one-shots stalker-02 (40 HP) with sledge-prop (20 + 20 = 40)
  const s2 = g.h.getSnapshot('p1').haunt.enemies[1];
  g.walkTo('p1', s2.nodeId);
  const r1 = g.cmd('p1', 'strike', { targetId: s2.id });
  assert.equal(r1.ok, true);
  assert.equal(r1.damage, 40);
  assert.equal(r1.sledgeBonus, 20);
  assert.equal(r1.dead, true);

  // Dropping sledge-prop removes the +20 bonus; picking it back up restores it
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'sledge-prop' }).ok, true);
  g.advance(C.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  const s3 = g.h.getSnapshot('p1').haunt.enemies[2];
  g.walkTo('p1', s3.nodeId);
  const withoutSledge = g.cmd('p1', 'strike', { targetId: s3.id });
  assert.equal(withoutSledge.damage, 20);
  assert.equal(withoutSledge.sledgeBonus, 0);

  // Reusable check
  const propItem = g.h.getSnapshot('p1').items.find((i) => i.id === 'sledge-prop');
  assert.equal(propItem.uses, 1);
  assert.equal(propItem.spent, false);
  assert.equal(propItem.reusable, true);
});

// ---------------------------------------------------------------- 10. R1 Stalker lunges, sidestep timing, and R2 Clown stun
test('R1 Stalker lunges resolve TOO_EARLY/LAST_MOMENT sidesteps and R2 50-in-5s stuns Clown & cancels active throw', () => {
  const g = setupPrepAndStartR1({ seed: 37, players: ['p1'] });
  parkClownAt(g.h, 'mouth');

  // Inject stalker-lunge to test TOO_EARLY and LAST_MOMENT stumble
  const stId = g.h.getSnapshot('p1').haunt.enemies[0].id;
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-early',
    kind: 'stalker-lunge',
    creatureId: stId,
    targetId: 'p1',
    damage: 15,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1500,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(200);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');
  assert.equal(early.outcome, 'turned');

  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-late',
    kind: 'stalker-lunge',
    creatureId: stId,
    targetId: 'p1',
    damage: 15,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 1500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(800);
  const late = g.cmd('p1', 'sidestep');
  assert.equal(late.ok, true);
  assert.equal(late.timing, 'LAST_MOMENT');
  assert.equal(late.outcome, 'stumble');
  assert.ok(g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === stId).stumbledUntil > g.h.getNow());

  // Advance to R2 and test 50-in-5s stun cancelling active throw without reducing R3 boss HP
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  g.walkTo('p1', 'mouth');
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });
  g.advance(500);
  assert.ok(g.h.getSnapshot('p1').haunt.clown.activeThrow);

  const stunHit = g.cmd('p1', 'hitClown', { amount: 50 });
  assert.equal(stunHit.ok, true);
  assert.equal(stunHit.stunned, true);
  assert.equal(stunHit.clownState, 'Stunned');
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hp, C.BOSS_HP_SOLO);
});

// ---------------------------------------------------------------- 11. Party wipe -> FAILED
test('party wipe transitions cleanly to FAILED and halts Clown and active throw', () => {
  const g = fastForwardToR3({ seed: 41, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').hp = 20;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  g.h.restore(cp);

  // Throw launches at +500 and hits p1 at +1500 for 20 HP -> party wiped -> FAILED
  g.advance(1500);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.round.complete, true);
  assert.equal(snap.clown.state, 'Stopped');
  assert.equal(snap.clown.frozen, true);
  assert.equal(snap.haunt.clown.activeThrow, null);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- 12. ALL-STOP + host-only resume + STALE_GENERATION
test('ALL-STOP (even downed/tracking-lost/host-paused), forceAllStop, host-only resume, and STALE_GENERATION enforcement', () => {
  const g = fastForwardToR3({ seed: 47, players: ['p1', 'p2'] });
  parkClownAt(g.h, C.STRIKE_NODE);
  g.walkTo('p1', C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
  const supRemBefore = g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs;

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
  assert.equal(g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs, supRemBefore);

  // forceAllStop increments stopGeneration again
  const forced = g.h.forceAllStop('server', g.getNow());
  assert.equal(forced.ok, true);
  assert.equal(forced.stopGeneration, 2);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

// ---------------------------------------------------------------- 13. Host-drop pause freezes play clock, throw tell, suppression, hold lease & breather
test('host disconnect pauses & freezes play clock, active throw tell timer, suppression timer, hold lease, and breather', () => {
  const g = setupPrepAndStartR1({ seed: 53, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');

  // 1) Breather clock frozen on host disconnect
  const brBefore = g.h.getSnapshot('p1').haunt.breather.remainingMs;
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p2').haunt.breather.remainingMs, brBefore);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);

  // Advance through R2 -> R3
  parkClownAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  // 2) Active Humming Throw tell timer frozen on host disconnect
  g.walkTo('p1', 'mouth');
  g.walkTo('p2', 'hall');
  parkClownAt(g.h, 'mouth', { delayThrowMs: 500 });
  g.advance(500);
  g.advance(300); // 700ms remaining on throw
  const thrBefore = g.h.getSnapshot('p1').haunt.clown.activeThrow;
  assert.ok(thrBefore);
  assert.equal(thrBefore.remainingMs, 700);
  const vtBeforeThrowPause = g.h.getNow();

  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'HOST_PAUSED');
  g.advance(30000);
  assert.equal(g.h.getNow(), vtBeforeThrowPause);
  assert.equal(g.h.getSnapshot('p2').haunt.clown.activeThrow.remainingMs, 700);

  // Reconnect host -> throw resumes and target can dodge it cleanly
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.cmd(thrBefore.targetId, 'dodgeThrow').ok, true);

  // 3) Suppression timer AND hold lease frozen on host disconnect
  parkClownAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
  const hold = g.cmd('p1', 'beginClownStrike');
  assert.equal(hold.ok, true);
  g.advance(500);
  const supBefore = g.h.getSnapshot('p1').haunt.clown.suppressedRemainingMs;
  assert.equal(supBefore, C.SUPPRESSED_DURATION_MS - 500);

  g.h.setConnected('p1', false, g.getNow());
  g.advance(25000);
  assert.equal(g.h.getSnapshot('p2').haunt.clown.suppressedRemainingMs, supBefore);
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 1);

  // Reconnect host -> hold still alive and finishes cleanly after remaining 1000ms + ack
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hold.channelId }).ok, true);
  g.advance(1000);
  const done = g.cmd('p1', 'finishClownStrike', { channelId: hold.channelId });
  assert.equal(done.ok, true);
  assert.equal(done.hitsLanded, 1);
});

// ---------------------------------------------------------------- 14. expireSeat drops items & promotes host
test('expireSeat drops carried items at player node, promotes lowest-ID connected host, and resumes match', () => {
  const g = fastForwardToR3({ seed: 59, players: ['p1', 'p2', 'p3'] });
  g.walkTo('p1', C.STRIKE_NODE);
  parkClownAt(g.h, C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);

  // Host disconnects -> paused
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  // Expire p1's seat -> carried sledge-prop & flash-bulb drop at mouth; p2 promoted & match resumes
  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);

  const prop = g.h.getSnapshot('p2').items.find((i) => i.id === 'sledge-prop');
  const bulb = g.h.getSnapshot('p2').items.find((i) => i.id === 'flash-bulb');
  assert.equal(prop.state, 'STAGED');
  assert.equal(prop.nodeId, C.STRIKE_NODE);
  assert.equal(bulb.state, 'STAGED');
  assert.equal(bulb.nodeId, C.STRIKE_NODE);

  // p2 walks to mouth, picks up dropped sledge-prop, and lands a clown-strike!
  g.walkTo('p2', C.STRIKE_NODE);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'sledge-prop' }).ok, true);
  const hit1 = completeClownStrikeHold(g, 'p2');
  assert.equal(hit1.hitsLanded, 1);
});

// ---------------------------------------------------------------- 15. 2500ms tracking-loss anti-cheat immunity delay
test('2500ms tracking-loss anti-cheat immunity delay: actions blocked immediately, damage <2500ms lands, damage >=2500ms blocked', () => {
  assert.equal(C.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = fastForwardToR3({ seed: 61, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500 });
  g.walkTo('p1', 'hall');
  g.walkTo('p2', 'hall');
  parkClownAt(g.h, 'mouth');

  const hp0 = g.h.getSnapshot('p2').you.hp;

  // Case A: Active Humming Throw aimed at p2 hitting at +1000ms (< 2500ms) STILL hits despite tracking loss!
  const cp1 = g.h.checkpoint();
  cp1.activeThrow = {
    id: 'throw-anticheat',
    targetId: 'p2',
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1000,
    gen: cp1.stopGeneration,
  };
  g.h.restore(cp1);

  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p2', 'dodgeThrow').error.code, 'TRACKING_LOST');
  // Allowlisted cancel still works under tracking loss
  assert.equal(g.cmd('p2', 'cancel').ok, true);

  // Coarse +4000ms advance steps to throw hitAt (+1000) BEFORE immunity activates at +2500
  g.advance(4000);
  const afterA = g.h.getSnapshot('p2');
  assert.equal(afterA.you.hp, hp0 - C.THROW_DAMAGE);
  assert.equal(afterA.you.trackingImmune, true);

  // Case B: Attack at exact +2500ms boundary is BLOCKED
  const hpAfterA = afterA.you.hp;
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-exact-2500',
    kind: 'mimic-lunge',
    creatureId: null,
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
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true);
});

// ---------------------------------------------------------------- 16. revive & cancelRevive
test('revive (3s) and cancelRevive allowed under tracking loss and host pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 67, players: ['p1', 'p2'] });
  parkClownAt(g.h, 'mouth');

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
  g.advance(C.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, C.REVIVE_HP);
});

// ---------------------------------------------------------------- 17. commandId idempotency, getRecentLog, setPositions, reset
test('commandId idempotency, getRecentLog(n), setPositions, and reset() cleanliness', () => {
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
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hp, C.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.hitsLanded, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.activeThrow, null);
  assert.equal(g.h.getSnapshot('p1').haunt.clown.outcome, null);
});

// ---------------------------------------------------------------- 18. Seeded determinism
test('seeded determinism: two identical runs produce byte-identical snapshots, logs, and checkpoints', () => {
  const g1 = playPartyBanishWin('minotaur-room-a', 12345);
  const g2 = playPartyBanishWin('minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

// ---------------------------------------------------------------- 19. Mid-strike checkpoint() / restore() byte-identical continuation
test('mid-strike checkpoint/restore produces byte-for-byte identical continuation to COMPLETE CLOWN_BANISHED', () => {
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 999, players: ['p1', 'p2'] });
  g.walkTo('p1', C.STRIKE_NODE);

  // Land hits 1 & 2 first
  for (let hit = 1; hit <= 2; hit += 1) {
    parkClownAt(g.h, C.STRIKE_NODE);
    assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
    assert.equal(completeClownStrikeHold(g, 'p1').hitsLanded, hit);
  }

  // Suppress for hit 3 and begin 1.5s strike hold
  parkClownAt(g.h, C.STRIKE_NODE);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
  const started = g.cmd('p1', 'beginClownStrike');
  assert.equal(started.ok, true);

  // Advance 750ms with holdAck -> checkpoint MID-STRIKE!
  g.advance(750);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: started.channelId }).ok, true);

  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = C.createClownHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpJson });
  assert.deepEqual(restored.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(restored.getSnapshot('p1').haunt.holds.length, 1);
  assert.equal(restored.getSnapshot('p1').haunt.clown.suppressed, true);
  assert.equal(restored.getSnapshot('p1').haunt.clown.hitsLanded, 2);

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

  bothAdv(750);
  const finishes = bothCmd('p1', 'finishClownStrike', { channelId: started.channelId });
  assert.deepEqual(finishes.map((r) => r.ok), [true, true]);
  assert.deepEqual(finishes.map((r) => r.outcome), ['CLOWN_BANISHED', 'CLOWN_BANISHED']);
  assert.deepEqual(pair.map((i) => i.getPhase()), ['COMPLETE', 'COMPLETE']);

  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].checkpoint()), hash(pair[1].checkpoint()));
});

test('one seat can lead only one revive or objective hold at a time', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = fastForwardToR3({ players });
  const node = C.STRIKE_NODE;
  parkClownAt(g.h, node);
  for (const id of players) g.walkTo(id, node);
  assert.equal(g.cmd('p1', 'hitClown', { amount: 50 }).suppressed, true);
  const cp = g.h.checkpoint();
  for (const p of cp.players.filter((p) => p.id === 'p3' || p.id === 'p4')) {
    Object.assign(p, { hp: 0, downed: true });
  }
  g.h.restore(cp);

  const revive = (actor, targetId) => g.cmd(actor, 'revive', { targetId });
  const beginHold = () => g.cmd('p1', 'beginClownStrike');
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

  g.advance(C.HOLD_LEASE_MS);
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
  parkClownAt(g.h, 'mouth');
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
