'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const W = require('./werewolf-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = W.createWerewolfHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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

function parkWerewolfAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  cp.nextWerewolfLungeAt = cp.vt + 60000;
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
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? W.BOSS_HP_SOLO : W.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 items are found
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up silver-blade at corner-a, then silver-bolts at hall-fork
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'silver-blade' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'silver-bolts' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'singing-bowl' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupBowl !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'singing-bowl' }).ok, true);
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
      g.advance(W.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) {
      g.advance(W.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkWerewolfAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < W.R2_WAVES; w += 1) {
    parkWerewolfAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function completeDualRestraint(g, pidA, pidB) {
  const startA = g.cmd(pidA, 'beginRestraint');
  assert.equal(startA.ok, true, `beginRestraint ${pidA} failed: ${JSON.stringify(startA)}`);
  assert.equal(startA.role, 'wolf-hold-a');

  const startB = g.cmd(pidB, 'beginRestraint');
  assert.equal(startB.ok, true, `beginRestraint ${pidB} failed: ${JSON.stringify(startB)}`);
  assert.equal(startB.role, 'wolf-hold-b');

  // 4000ms total overlap (1000ms grapple + 3000ms hold) with 1500ms lease -> heartbeat every 1000ms
  for (let step = 1; step <= 3; step += 1) {
    g.advance(1000);
    assert.equal(g.h.getSnapshot(pidA).haunt.werewolf.dualHoldOverlapMs, step * 1000);
    assert.equal(g.cmd(pidA, 'holdAck', { channelId: startA.channelId }).ok, true);
    assert.equal(g.cmd(pidB, 'holdAck', { channelId: startB.channelId }).ok, true);
  }
  g.advance(1000);
  assert.equal(g.h.getSnapshot(pidA).haunt.werewolf.dualHoldOverlapMs, W.TOTAL_RESTRAINT_MS);

  const fin = g.cmd(pidA, 'finishRestraint', { channelId: startA.channelId });
  assert.equal(fin.ok, true, `finishRestraint failed: ${JSON.stringify(fin)}`);
  return fin;
}

function playMultiplayerRestraintWin(roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });

  // R1: 3 Feral Hounds (hound-01..03, 40 HP) spawn and patrol
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.scenarioId, 'H6-03.werewolf-restraint');
  assert.equal(r1Snap.werewolf.species, 'werewolf');
  assert.deepEqual(r1Snap.creature, r1Snap.werewolf);
  assert.deepEqual(r1Snap.haunt.boss, r1Snap.haunt.werewolf);
  assert.equal(r1Snap.haunt.werewolf.hp, W.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.werewolf.maxHp, W.BOSS_HP_PARTY);
  assert.equal(r1Snap.haunt.werewolf.restraintNodeId, 'mouth');
  assert.equal(r1Snap.haunt.werewolf.stunThreshold, 50);
  assert.equal(r1Snap.haunt.werewolf.silverHitsRequired, 3);
  assert.equal(r1Snap.haunt.werewolf.totalRestraintMs, 4000);
  assert.equal(r1Snap.haunt.enemies.length, 3);
  assert.deepEqual(r1Snap.haunt.enemies.map((e) => e.id), ['hound-01', 'hound-02', 'hound-03']);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'feral-hound' && e.health === 40 && e.alive));

  // Verify Feral Hounds patrol deterministically
  parkWerewolfAt(g.h, 'mouth');
  g.advance(W.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'feral hounds should patrol deterministically');

  // Clear all 3 Feral Hounds -> BREATHER_1
  parkWerewolfAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // BREATHER_1: guest cannot skip; host skips to R2
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: 2 waves x 2 Pack Stalkers (25 HP) + active Werewolf prowl
  for (let w = 1; w <= W.R2_WAVES; w += 1) {
    const wSnap = g.h.getSnapshot('p1');
    assert.equal(wSnap.haunt.wave.index, w);
    assert.equal(wSnap.haunt.wave.total, W.R2_WAVES);
    assert.equal(wSnap.haunt.enemies.length, 2);
    assert.ok(wSnap.haunt.enemies.every((e) => e.kind === 'pack-stalker' && e.health === 25));
    parkWerewolfAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance via 45s timer into R3, verifying play clock freezes during breather
  const vtBreather = g.h.getNow();
  g.advance(W.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: Park Werewolf at mouth; both p1 and p2 move to mouth
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);

  // Step 1: Silver-Stun — p1 fires silver-bolts (35) + strike 'werewolf' with silver-blade (40) = 75 >= 50
  const bolts = g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' });
  assert.equal(bolts.ok, true);
  assert.equal(bolts.amount, 35);
  assert.equal(bolts.silver, true);
  assert.equal(bolts.silverStunned, false);
  assert.equal(bolts.stunWindowDamage, 35);

  const st = g.cmd('p1', 'strike', { targetId: 'werewolf' });
  assert.equal(st.ok, true);
  assert.equal(st.damage, 40);
  assert.equal(st.silver, true);
  assert.equal(st.silverStunned, true);
  assert.equal(st.silverStunnedNow, true);
  assert.equal(st.werewolfState, 'Stunned');

  // Step 2: Calm with Singing Bowl D72 (carried by p2)
  const calm = g.cmd('p2', 'calmBowl');
  assert.equal(calm.ok, true);
  assert.equal(calm.calmed, true);
  assert.equal(calm.calmRemainingMs, W.CALM_DURATION_MS);
  assert.equal(calm.silverStunRemainingMs, W.CALM_DURATION_MS);
  assert.equal(calm.restraintAvailable, true);
  assert.equal(calm.sanity, 90);
  assert.equal(calm.usesRemaining, 2);

  // Step 3: Two distinct living players hold wolf-hold-a and wolf-hold-b at mouth for 4s overlap
  const fin = completeDualRestraint(g, 'p1', 'p2');
  assert.equal(fin.completed, true);
  assert.equal(fin.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(fin.holdAPlayerId, 'p1');
  assert.equal(fin.holdBPlayerId, 'p2');
  assert.equal(fin.dualHoldOverlapMs, 4000);

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.scenarioId, 'H6-03.werewolf-restraint');
  assert.equal(finalSnap.round.state, 'COMPLETE');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.werewolf.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(finalSnap.haunt.boss.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(g.h.getCampaign().completedRounds.length, 3);
  return g;
}

// ---------------------------------------------------------------- 1. Exports, constants, and purity
test('exports, source-grounded constants, items, and zero Date.now / Math.random purity', () => {
  assert.equal(W.SCENARIO_ID, 'H6-03.werewolf-restraint');
  assert.equal(W.createHaunt, W.createWerewolfHaunt);
  assert.equal(W.RESTRAINT_NODE, 'mouth');
  assert.equal(W.GRAPPLE_DURATION_MS, 1000);
  assert.equal(W.HOLD_DURATION_MS, 3000);
  assert.equal(W.TOTAL_RESTRAINT_MS, 4000);
  assert.equal(W.SILVER_STAKE_HITS, 3);
  assert.equal(W.BOSS_HP_PARTY, 200);
  assert.equal(W.BOSS_HP_SOLO, 100);
  assert.equal(W.SILVER_STUN_DAMAGE, 50);
  assert.equal(W.SILVER_STUN_WINDOW_MS, 5000);
  assert.equal(W.SILVER_STUN_MS, 12000);
  assert.equal(W.CALM_DURATION_MS, 12000);
  assert.equal(W.TRACKING_IMMUNITY_DELAY_MS, 2500);
  assert.ok(W.ATTACK_CONFIG && typeof W.ATTACK_CONFIG === 'object');

  const byId = Object.fromEntries(W.ITEMS.map((it) => [it.id, it]));
  assert.equal(byId['silver-blade'].typeId, 'SILVER_BLADE');
  assert.equal(byId['silver-blade'].nodeId, 'corner-a');
  assert.equal(byId['silver-blade'].reusable, true);
  assert.equal(byId['singing-bowl'].typeId, 'D72');
  assert.equal(byId['singing-bowl'].nodeId, 'corner-b');
  assert.equal(byId['singing-bowl'].uses, 3);
  assert.equal(byId['singing-bowl'].sanityCost, 10);
  assert.equal(byId['singing-bowl'].cooldownMs, 15000);
  assert.equal(byId['silver-bolts'].typeId, 'SILVER_BOLTS');
  assert.equal(byId['silver-bolts'].nodeId, 'hall-fork');
  assert.equal(byId['silver-bolts'].uses, 3);
  assert.equal(byId['silver-bolts'].cooldownMs, 4000);

  const src = fs.readFileSync(path.join(__dirname, 'werewolf-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\s*\(/.test(src), false, 'must have zero Date.now calls');
  assert.equal(/\bMath\.random\s*\(/.test(src), false, 'must have zero Math.random calls');
});

// ---------------------------------------------------------------- 2. Full multiplayer Co-op Restraint win
test('full multiplayer Co-op Restraint win: LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE WEREWOLF_RESTRAINED', () => {
  const g = playMultiplayerRestraintWin('minotaur-room-a', 42);
  const phases = g.phaseOrder(g.h.getLog());
  assert.deepEqual(phases, ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE']);
});

// ---------------------------------------------------------------- 3. Full solo (100 HP) Silver Stake alternate win
test('full solo (100 HP) Silver Stake alternate win: silver-stun + 3 silverStrike hits -> COMPLETE WEREWOLF_SILVER_FELLED', () => {
  const g = fastForwardToR3({ seed: 101, players: ['p1'] });
  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.werewolf.hp, W.BOSS_HP_SOLO);
  assert.equal(r3Snap.haunt.werewolf.maxHp, W.BOSS_HP_SOLO);
  assert.equal(r3Snap.haunt.werewolf.silverHitsLanded, 0);

  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'mouth');

  // Silver-stun via silver-bolts (35) + silverStrike with silver-blade (40) = 75 >= 50
  const b = g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' });
  assert.equal(b.ok, true);
  assert.equal(b.silverStunned, false);

  const stunHit = g.cmd('p1', 'silverStrike');
  assert.equal(stunHit.ok, true);
  assert.equal(stunHit.silverStunned, true);
  assert.equal(stunHit.silverStunnedNow, true);
  assert.equal(stunHit.stakeHitLanded, false, 'the hit triggering silver-stun does not count as stake hit #1');
  assert.equal(stunHit.silverHitsLanded, 0);
  assert.equal(stunHit.hp, 25);

  // Per-player 1200ms cooldown enforced on silverStrike
  assert.equal(g.cmd('p1', 'silverStrike').error.code, 'COOLDOWN');
  g.advance(1199);
  assert.equal(g.cmd('p1', 'silverStrike').error.code, 'COOLDOWN');
  g.advance(1);

  // Stake hit #1 (even though HP hits 0, must land all 3 silver hits while stunned)
  const hit1 = g.cmd('p1', 'silverStrike');
  assert.equal(hit1.ok, true);
  assert.equal(hit1.stakeHitLanded, true);
  assert.equal(hit1.silverHitsLanded, 1);
  assert.equal(hit1.hp, 0);
  assert.equal(g.h.getPhase(), 'R3');

  // Stake hit #2
  g.advance(W.SILVER_STRIKE_COOLDOWN_MS);
  const hit2 = g.cmd('p1', 'silverStrike');
  assert.equal(hit2.ok, true);
  assert.equal(hit2.stakeHitLanded, true);
  assert.equal(hit2.silverHitsLanded, 2);
  assert.equal(g.h.getPhase(), 'R3');

  // Stake hit #3 -> COMPLETE WEREWOLF_SILVER_FELLED!
  g.advance(W.SILVER_STRIKE_COOLDOWN_MS);
  const hit3 = g.cmd('p1', 'silverStrike');
  assert.equal(hit3.ok, true);
  assert.equal(hit3.stakeHitLanded, true);
  assert.equal(hit3.silverHitsLanded, 3);
  assert.equal(hit3.completed, true);
  assert.equal(hit3.outcome, 'WEREWOLF_SILVER_FELLED');

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.haunt.werewolf.outcome, 'WEREWOLF_SILVER_FELLED');
  assert.equal(finalSnap.haunt.boss.outcome, 'WEREWOLF_SILVER_FELLED');
  assert.equal(finalSnap.werewolf.state, 'Stopped');
});

// ---------------------------------------------------------------- 4. Silver stake progress persists across stun cycles & non-silver damage guard
test('silverHitsLanded persists across stun cycles; non-silver damage does not trigger silver-stun; 5s stun window expires old hits', () => {
  const g = fastForwardToR3({ seed: 109, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'mouth');
  g.walkTo('p2', 'mouth');

  // Non-silver damage (p2 has no silver weapon) reduces HP but does NOT build stunWindowDamage or stun
  const nonSilver1 = g.cmd('p2', 'hitWerewolf', { amount: 60 });
  assert.equal(nonSilver1.ok, true);
  assert.equal(nonSilver1.silver, false);
  assert.equal(nonSilver1.silverStunned, false);
  assert.equal(nonSilver1.stunWindowDamage, 0);

  const nonSilverStrike = g.cmd('p2', 'strike', { targetId: 'werewolf' });
  assert.equal(nonSilverStrike.ok, true);
  assert.equal(nonSilverStrike.silver, false);
  assert.equal(nonSilverStrike.silverStunned, false);
  assert.equal(nonSilverStrike.stunWindowDamage, 0);

  // Silver hit of 35 followed by > 5000ms wait expires from stun window
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 35, silver: true }).stunWindowDamage, 35);
  g.advance(W.SILVER_STUN_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.stunWindowDamage, 0);

  // Stun cycle #1: stun with 50 silver dmg, land 2 silverStrike hits
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p1', 'silverStrike').silverHitsLanded, 1);
  g.advance(W.SILVER_STRIKE_COOLDOWN_MS);
  assert.equal(g.cmd('p1', 'silverStrike').silverHitsLanded, 2);

  // Let 12s silver-stun expire
  g.advance(W.SILVER_STUN_MS);
  const betweenSnap = g.h.getSnapshot('p1');
  assert.equal(betweenSnap.haunt.werewolf.silverStunned, false);
  assert.equal(betweenSnap.haunt.werewolf.silverHitsLanded, 2, 'silverHitsLanded must persist across stun cycles');

  // Stun cycle #2: re-stun and land 3rd hit -> COMPLETE WEREWOLF_SILVER_FELLED
  parkWerewolfAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  g.advance(W.SILVER_STRIKE_COOLDOWN_MS);
  const fin = g.cmd('p1', 'silverStrike');
  assert.equal(fin.ok, true);
  assert.equal(fin.silverHitsLanded, 3);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.outcome, 'WEREWOLF_SILVER_FELLED');
});

// ---------------------------------------------------------------- 5. Silver Bolts & Silver Blade item mechanics
test('silver-bolts (3 uses, 4s cooldown, 35 silver dmg) and reusable silver-blade (+20 bonus)', () => {
  const g = fastForwardToR3({ seed: 113, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'mouth');

  // Fire bolt #1
  const b1 = g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' });
  assert.equal(b1.ok, true);
  assert.equal(b1.amount, 35);
  assert.equal(b1.usesRemaining, 2);

  // 4s cooldown enforced
  assert.equal(g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' }).error.code, 'ITEM_ON_COOLDOWN');
  g.advance(3999);
  assert.equal(g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' }).error.code, 'ITEM_ON_COOLDOWN');
  g.advance(1);

  // Fire bolt #2 via silverStrike({ itemId: 'silver-bolts' })
  const b2 = g.cmd('p1', 'silverStrike', { itemId: 'silver-bolts' });
  assert.equal(b2.ok, true);
  assert.equal(b2.amount, 35);
  assert.equal(b2.usesRemaining, 1);
  assert.equal(b2.silverStunned, true); // 35 + 35 = 70 within 5s window!

  // Fire bolt #3 after 4s cooldown (counts as stake hit #1 while stunned)
  g.advance(4000);
  const b3 = g.cmd('p1', 'silverStrike', { itemId: 'silver-bolts' });
  assert.equal(b3.ok, true);
  assert.equal(b3.usesRemaining, 0);
  assert.equal(b3.stakeHitLanded, true);

  // Spent after 3 uses
  g.advance(4000);
  assert.equal(g.cmd('p1', 'hitWerewolf', { itemId: 'silver-bolts' }).error.code, 'ITEM_SPENT');
  assert.equal(g.cmd('p1', 'silverStrike', { itemId: 'silver-bolts' }).error.code, 'ITEM_SPENT');

  // Silver blade remains reusable with uses === 1 and spent === false
  const blade = g.h.getSnapshot('p1').items.find((i) => i.id === 'silver-blade');
  assert.equal(blade.reusable, true);
  assert.equal(blade.uses, 1);
  assert.equal(blade.spent, false);

  // p2 without any silver weapon cannot silverStrike
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p2', 'silverStrike').error.code, 'ITEM_NOT_CARRIED');
});

// ---------------------------------------------------------------- 6. Single player CANNOT hold both wolf-hold-a and wolf-hold-b
test('single player cannot hold both wolf-hold-a and wolf-hold-b; overlap does not advance with one player; third player blocked when full', () => {
  const g = fastForwardToR3({ seed: 127, players: ['p1', 'p2', 'p3'] });
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);
  g.walkTo('p3', W.RESTRAINT_NODE);

  // Cannot restrain before stun or before calm
  assert.equal(g.cmd('p1', 'beginRestraint').error.code, 'WEREWOLF_NOT_STUNNED');
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p1', 'beginRestraint').error.code, 'WEREWOLF_NOT_CALMED');
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);

  // p1 begins restraint -> wolf-hold-a
  const h1 = g.cmd('p1', 'beginRestraint');
  assert.equal(h1.ok, true);
  assert.equal(h1.role, 'wolf-hold-a');

  // p1 CANNOT also grab wolf-hold-b (explicit or auto)
  assert.equal(g.cmd('p1', 'beginRestraint').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'beginRestraint', { role: 'wolf-hold-b' }).error.code, 'ALREADY_CHANNELLING');

  // Advancing 4000ms with heartbeats while ONLY p1 holds must NOT advance dualHoldOverlapMs
  for (let i = 0; i < 4; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: h1.channelId }).ok, true);
  }
  const soloSnap = g.h.getSnapshot('p1');
  assert.equal(soloSnap.haunt.werewolf.holdAPlayerId, 'p1');
  assert.equal(soloSnap.haunt.werewolf.holdBPlayerId, null);
  assert.equal(soloSnap.haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.cmd('p1', 'finishRestraint', { channelId: h1.channelId }).error.code, 'NEED_TWO_PLAYERS');

  // p2 joins -> wolf-hold-b; p3 cannot take a 3rd slot
  const h2 = g.cmd('p2', 'beginRestraint');
  assert.equal(h2.ok, true);
  assert.equal(h2.role, 'wolf-hold-b');
  assert.equal(g.cmd('p3', 'beginRestraint').error.code, 'RESTRAINT_SLOTS_FULL');
});

// ---------------------------------------------------------------- 7. Dual overlap resets on cancel, walk-away, damage, lease expiry, stun/calm expiry
test('dual hold overlap resets on cancel, walking away from mouth, taking damage, lease expiry, and stun/calm expiry; HOLD_TOO_SHORT enforced', () => {
  const g = fastForwardToR3({ seed: 131, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);

  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);

  // Case A: cancel mid-overlap resets dualHoldOverlapMs
  let a = g.cmd('p1', 'beginRestraint');
  let b = g.cmd('p2', 'beginRestraint');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 2000);
  assert.equal(g.cmd('p2', 'cancel', { channelId: b.channelId }).cancelled, true);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.holdAPlayerId, 'p1');
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.holdBPlayerId, null);

  // Case B: walking away from mouth cancels hold and resets overlap
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  b = g.cmd('p2', 'beginRestraint');
  assert.equal(b.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 1000);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.holdBPlayerId, null);

  // Case C: taking damage cancels bearer hold and resets overlap
  g.walkTo('p2', W.RESTRAINT_NODE);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  b = g.cmd('p2', 'beginRestraint');
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 1000);
  const cpDmg = g.h.checkpoint();
  cpDmg.attacks.push({
    id: 'atk-interrupt',
    kind: 'hound-pounce',
    creatureId: null,
    targetId: 'p1',
    damage: 10,
    startedAt: cpDmg.vt,
    hitAt: cpDmg.vt + 100,
    gen: cpDmg.stopGeneration,
  });
  g.h.restore(cpDmg);
  g.advance(100);
  assert.equal(g.h.getSnapshot('p1').you.hp, 90);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.holdAPlayerId, null);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.cmd('p2', 'cancel').ok, true);

  // Case D: lease expiry (1500ms without holdAck) cancels hold & resets overlap
  a = g.cmd('p1', 'beginRestraint');
  b = g.cmd('p2', 'beginRestraint');
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  // p2 does NOT send holdAck -> expires at +500ms
  g.advance(500);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.holdBPlayerId, null);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.cmd('p1', 'cancel').ok, true);

  // Case E: calm/stun expiry cancels active holds cleanly
  a = g.cmd('p1', 'beginRestraint');
  b = g.cmd('p2', 'beginRestraint');
  const remCalm = g.h.getSnapshot('p1').haunt.werewolf.calmRemainingMs;
  for (let elapsed = 0; elapsed < remCalm; ) {
    const step = Math.min(1000, remCalm - elapsed);
    g.advance(step);
    elapsed += step;
    if (elapsed < remCalm) {
      g.cmd('p1', 'holdAck', { channelId: a.channelId });
      g.cmd('p2', 'holdAck', { channelId: b.channelId });
    }
  }
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.calmed, false);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);

  // Case F: HOLD_TOO_SHORT at 3999ms and no auto-confirm at 4000ms
  g.advance(W.ITEMS.find((i) => i.id === 'singing-bowl').cooldownMs);
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  a = g.cmd('p1', 'beginRestraint');
  b = g.cmd('p2', 'beginRestraint');
  for (let i = 0; i < 3; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
    assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
  }
  g.advance(999);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 3999);
  assert.equal(g.cmd('p1', 'finishRestraint', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3', 'restraint must not silently auto-confirm without finishRestraint');
  assert.equal(g.cmd('p2', 'finishRestraint', { channelId: b.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 8. calmBowl (D72) guards
test('calmBowl (D72) guards WEREWOLF_NOT_STUNNED, WEREWOLF_ALREADY_CALMED, range, sanity, cooldown, and uses without wasting charges', () => {
  const g = fastForwardToR3({ seed: 137, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'mouth');
  g.walkTo('p2', 'hall'); // 3 hops away from mouth

  const bowl = () => g.h.getSnapshot('p2').items.find((i) => i.id === 'singing-bowl');

  // 1) Guard: WEREWOLF_NOT_STUNNED (no uses or sanity wasted)
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'WEREWOLF_NOT_STUNNED');
  assert.equal(bowl().uses, 3);
  assert.equal(g.h.getSnapshot('p2').you.sanity, 100);

  // Silver-stun Werewolf and advance 5000ms -> 7000ms stun remaining
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  g.advance(5000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.silverStunRemainingMs, 7000);

  // 2) Guard: OUT_OF_RANGE at hall (3 hops) — no use or sanity wasted
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'OUT_OF_RANGE');
  assert.equal(bowl().uses, 3);
  assert.equal(g.h.getSnapshot('p2').you.sanity, 100);

  // 3) Guard: p1 does not carry singing-bowl -> ITEM_NOT_CARRIED
  assert.equal(g.cmd('p1', 'calmBowl').error.code, 'ITEM_NOT_CARRIED');

  // Move p2 to spine (1 hop from mouth)
  g.walkTo('p2', 'spine');

  // 4) Guard: INSUFFICIENT_SANITY
  const cpLowSan = g.h.checkpoint();
  cpLowSan.players.find((p) => p.id === 'p2').sanity = 5;
  g.h.restore(cpLowSan);
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'INSUFFICIENT_SANITY');
  assert.equal(bowl().uses, 3);

  // Restore sanity and calm successfully -> extends silverStunned from 7s up to full 12s!
  const cpOkSan = g.h.checkpoint();
  cpOkSan.players.find((p) => p.id === 'p2').sanity = 100;
  g.h.restore(cpOkSan);

  const c1 = g.cmd('p2', 'calmBowl');
  assert.equal(c1.ok, true);
  assert.equal(c1.usesRemaining, 2);
  assert.equal(c1.sanity, 90);
  assert.equal(c1.calmRemainingMs, 12000);
  assert.equal(c1.silverStunRemainingMs, 12000, 'calmBowl must extend silverStunned to match calm window');

  // 5) Guard: WEREWOLF_ALREADY_CALMED (does NOT waste use #2)
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'WEREWOLF_ALREADY_CALMED');
  assert.equal(bowl().uses, 2);
  assert.equal(g.h.getSnapshot('p2').you.sanity, 90);

  // 6) Guard: ITEM_ON_COOLDOWN (15s cooldown > 12s calm window)
  g.advance(12000); // calm & stun expire, 3000ms left on 15s cooldown
  parkWerewolfAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'ITEM_ON_COOLDOWN');
  assert.equal(bowl().uses, 2);

  // Advance remaining 3000ms -> use #2 succeeds, then deplete use #3 -> ITEM_SPENT
  g.advance(3000);
  assert.equal(g.cmd('p2', 'calmBowl').usesRemaining, 1);
  g.advance(15000);
  parkWerewolfAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').usesRemaining, 0);
  g.advance(15000);
  parkWerewolfAt(g.h, 'mouth');
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').error.code, 'ITEM_SPENT');
});

// ---------------------------------------------------------------- 9. Physical sidestep dodge on Feral Hound & Werewolf pounces
test('physical sidestep dodges Feral Hound pounces (R1) and Werewolf lunges (R3): TOO_EARLY, LAST_MOMENT stumble/stun, TOO_LATE hit', () => {
  const g = setupPrepAndStartR1({ seed: 139, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  const hound = g.h.getSnapshot('p1').haunt.enemies[0];

  // Inject Feral Hound pounce #1 -> TOO_EARLY (< 500ms) -> turned, no damage
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-h1',
    kind: 'hound-pounce',
    creatureId: hound.id,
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
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);

  // Inject Feral Hound pounce #2 -> LAST_MOMENT (>= 500ms) -> hound stumbles 2000ms
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-h2',
    kind: 'hound-pounce',
    creatureId: hound.id,
    targetId: 'p1',
    damage: 15,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 1500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(800);
  const last = g.cmd('p1', 'sidestep');
  assert.equal(last.ok, true);
  assert.equal(last.timing, 'LAST_MOMENT');
  assert.equal(last.outcome, 'stumble');
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
  const hSnap = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === hound.id);
  assert.equal(hSnap.stumbledUntil, g.h.getNow() + W.ATTACK_CONFIG.STUMBLE_MS);

  // Inject Feral Hound pounce #3 -> TOO_LATE (un-dodged) -> deals 15 damage
  const cp3 = g.h.checkpoint();
  cp3.attacks.push({
    id: 'atk-h3',
    kind: 'hound-pounce',
    creatureId: hound.id,
    targetId: 'p1',
    damage: 15,
    startedAt: cp3.vt,
    hitAt: cp3.vt + 1500,
    gen: cp3.stopGeneration,
  });
  g.h.restore(cp3);
  g.advance(1500);
  assert.equal(g.h.getSnapshot('p1').you.hp, 85);

  // In R3: Werewolf lunge dodged with LAST_MOMENT stuns Werewolf for STUMBLE_MS (2000ms)
  const g3 = fastForwardToR3({ seed: 149, players: ['p1', 'p2'] });
  parkWerewolfAt(g3.h, 'mouth');
  g3.walkTo('p1', 'mouth');
  const cpW = g3.h.checkpoint();
  cpW.attacks.push({
    id: 'atk-w1',
    kind: 'werewolf-lunge',
    creatureId: 'werewolf',
    targetId: 'p1',
    damage: 25,
    startedAt: cpW.vt,
    hitAt: cpW.vt + 1500,
    gen: cpW.stopGeneration,
  });
  g3.h.restore(cpW);
  g3.advance(900);
  const wDodge = g3.cmd('p1', 'sidestep');
  assert.equal(wDodge.ok, true);
  assert.equal(wDodge.timing, 'LAST_MOMENT');
  assert.equal(g3.h.getSnapshot('p1').you.hp, 100);
  assert.equal(g3.h.getSnapshot('p1').werewolf.state, 'Stunned');
});

// ---------------------------------------------------------------- 10. strikeTargets includes 'werewolf' in R2/R3 within 1 hop
test('haunt.strikeTargets includes werewolf in R2/R3 whenever player is living and within 1 hop (including while stunned)', () => {
  const g = setupPrepAndStartR1({ seed: 151, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'mouth');

  // R1: werewolf is NOT in strikeTargets
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), false);

  // Move into R2
  clearActiveEnemies(g, 'p1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  parkWerewolfAt(g.h, 'mouth');

  // p1 at mouth (0 hops) and spine (1 hop) -> 'werewolf' present; hall-fork (2 hops) -> absent
  g.walkTo('p1', 'mouth');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), true);
  g.walkTo('p1', 'spine');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), true);
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), false);

  // Clear R2 -> R3 -> verify 'werewolf' remains in strikeTargets even while silverStunned!
  for (let w = 0; w < W.R2_WAVES; w += 1) {
    parkWerewolfAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  parkWerewolfAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), true);

  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('werewolf'), true, 'werewolf remains targetable while silver-stunned');
});

// ---------------------------------------------------------------- 11. Party wipe -> FAILED
test('party wipe transitions cleanly to FAILED and halts Werewolf', () => {
  const g = setupPrepAndStartR1({ seed: 31, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').hp = 15;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.attacks.push({
    id: 'atk-lethal',
    kind: 'hound-pounce',
    creatureId: cp.hounds[0].id,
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
  assert.equal(snap.werewolf.state, 'Stopped');
  assert.equal(snap.werewolf.frozen, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- 12. ALL-STOP + host-only resume + STALE_GENERATION
test('Safety A2: allStop (even downed/tracking-lost/host-paused), forceAllStop, host-only resume, and STALE_GENERATION', () => {
  const g = fastForwardToR3({ seed: 47, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);

  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  const stunRemBefore = g.h.getSnapshot('p1').haunt.werewolf.silverStunRemainingMs;
  const calmRemBefore = g.h.getSnapshot('p1').haunt.werewolf.calmRemainingMs;

  // Down p2, set p2 tracking lost, AND disconnect host p1 -> p2 can STILL trigger allStop!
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

  // Reconnect host; advancing time while STOPPED freezes virtual clock & stun/calm windows
  g.h.setConnected('p1', true, g.getNow());
  const vtStopped = g.h.getNow();
  g.advance(20000);
  assert.equal(g.h.getNow(), vtStopped);

  // Old stopGeneration rejected
  const stale = g.h.dispatch('p1', { type: 'move', toNodeId: 'spine', commandId: 'stale-1', stopGeneration: 0 }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Non-host cannot resume
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');

  // Gameplay blocked while STOPPED
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'STOPPED');

  // Host resumes cleanly; stun & calm windows preserved untouched!
  const res = g.cmd('p1', 'resume');
  assert.equal(res.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.silverStunRemainingMs, stunRemBefore);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.calmRemainingMs, calmRemBefore);

  // forceAllStop increments stopGeneration again
  const forced = g.h.forceAllStop('server', g.getNow());
  assert.equal(forced.ok, true);
  assert.equal(forced.stopGeneration, 2);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

// ---------------------------------------------------------------- 13. Host-drop pause freezes play clock, stun/calm, dual-hold overlap, hold leases, breathers
test('Safety A2: host-drop pause freezes play clock, stun/calm timers, dual-hold overlap timer, hold leases, and breathers', () => {
  const g = setupPrepAndStartR1({ seed: 53, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // Breather timer freezes during host disconnect
  g.advance(10000);
  const breatherRemBefore = g.h.getSnapshot('p1').haunt.breather.remainingMs;
  assert.equal(breatherRemBefore, W.BREATHER_MS - 10000);
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p2').haunt.breather.remainingMs, breatherRemBefore);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);

  // Advance through R2 to R3
  for (let w = 0; w < W.R2_WAVES; w += 1) {
    parkWerewolfAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);

  // Silver-stun, calm, and start dual restraint for 2000ms
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  const hA = g.cmd('p1', 'beginRestraint');
  const hB = g.cmd('p2', 'beginRestraint');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hA.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hB.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hA.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hB.channelId }).ok, true);

  const vtBefore = g.h.getNow();
  const snapBefore = g.h.getSnapshot('p1');
  assert.equal(snapBefore.haunt.werewolf.dualHoldOverlapMs, 2000);
  const stunBefore = snapBefore.haunt.werewolf.silverStunRemainingMs;
  const calmBefore = snapBefore.haunt.werewolf.calmRemainingMs;
  const leaseABefore = snapBefore.haunt.holds.find((h) => h.playerId === 'p1').leaseExpiresAt;
  const leaseBBefore = snapBefore.haunt.holds.find((h) => h.playerId === 'p2').leaseExpiresAt;

  // Host disconnects -> freezes play clock, stun, calm, dualHoldOverlapMs, AND hold leases!
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');
  g.advance(25000);

  assert.equal(g.h.getNow(), vtBefore, 'virtual clock frozen during host pause');
  const pausedSnap = g.h.getSnapshot('p2');
  assert.equal(pausedSnap.haunt.hostPaused, true);
  assert.equal(pausedSnap.haunt.pauseReason, 'host-disconnected');
  assert.equal(pausedSnap.haunt.werewolf.silverStunRemainingMs, stunBefore);
  assert.equal(pausedSnap.haunt.werewolf.calmRemainingMs, calmBefore);
  assert.equal(pausedSnap.haunt.werewolf.dualHoldOverlapMs, 2000);
  assert.equal(pausedSnap.haunt.holds.length, 2, 'active holds frozen rather than expired');
  assert.equal(pausedSnap.haunt.holds.find((h) => h.playerId === 'p1').leaseExpiresAt, leaseABefore);
  assert.equal(pausedSnap.haunt.holds.find((h) => h.playerId === 'p2').leaseExpiresAt, leaseBBefore);

  // Host reconnects -> finish the remaining 2000ms seamlessly -> COMPLETE WEREWOLF_RESTRAINED!
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 3000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hA.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hB.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 4000);
  const fin = g.cmd('p1', 'finishRestraint', { channelId: hA.channelId });
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 14. expireSeat drops carried items, cancels expired hold, promotes host
test('Safety A2: expireSeat drops carried items at player node, cancels expired hold, promotes lowest-ID connected host, and resumes', () => {
  const g = fastForwardToR3({ seed: 59, players: ['p1', 'p2', 'p3'] });
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);
  g.walkTo('p3', W.RESTRAINT_NODE);

  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  assert.equal(g.cmd('p1', 'beginRestraint').ok, true);
  assert.equal(g.cmd('p2', 'beginRestraint').ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 1000);

  // Disconnect host p1, then expire p1's seat
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  const exp = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.h.getSnapshot('p2').haunt.werewolf.holdAPlayerId, null);
  assert.equal(g.h.getSnapshot('p2').haunt.werewolf.dualHoldOverlapMs, 0);

  // p1's carried silver-blade & silver-bolts dropped at mouth
  const blade = g.h.getSnapshot('p2').items.find((i) => i.id === 'silver-blade');
  assert.equal(blade.state, 'STAGED');
  assert.equal(blade.nodeId, W.RESTRAINT_NODE);

  // p3 takes wolf-hold-a alongside p2's wolf-hold-b -> completes Co-op Restraint!
  const h2 = g.h.getSnapshot('p2').you.hold;
  assert.equal(g.cmd('p2', 'holdAck', { channelId: h2.id }).ok, true);
  const h3 = g.cmd('p3', 'beginRestraint');
  assert.equal(h3.ok, true);
  assert.equal(h3.role, 'wolf-hold-a');
  for (let i = 0; i < 3; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p2', 'holdAck', { channelId: h2.id }).ok, true);
    assert.equal(g.cmd('p3', 'holdAck', { channelId: h3.channelId }).ok, true);
  }
  g.advance(1000);
  assert.equal(g.cmd('p3', 'finishRestraint', { channelId: h3.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 15. 2500ms tracking-loss anti-cheat immunity delay
test('Safety A2: 2500ms tracking-loss immunity delay blocks actions immediately, applies pre-2.5s damage, blocks >=2.5s damage', () => {
  assert.equal(W.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = setupPrepAndStartR1({ seed: 55, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500 });
  parkWerewolfAt(g.h, 'mouth');
  const hp0 = g.h.getSnapshot('p2').you.hp;

  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p2', 'cancel').ok, true, 'cancel is in tracking-loss allowlist');

  // Case A: Attack at +1000ms (before 2500ms) lands even during coarse +4000ms jump
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-pre-2500',
    kind: 'hound-pounce',
    creatureId: cp1.hounds[0].id,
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
    kind: 'hound-pounce',
    creatureId: cp2.hounds[0].id,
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

// ---------------------------------------------------------------- 16. revive & cancelRevive
test('Safety A2: revive (3s -> 50 HP) and cancelRevive allowed under tracking-loss & host-pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').nodeId = 'hall-fork';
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
  g.advance(W.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, W.REVIVE_HP);
});

// ---------------------------------------------------------------- 17. Idempotency, dropItem, getRecentLog, setPositions, reset
test('commandId idempotency, dropItem, getRecentLog(n), setPositions, and reset() cleanliness', () => {
  const g = setupPrepAndStartR1({ seed: 71, players: ['p1', 'p2'] });
  g.h.setPositions({ hall: [0, 0, 0] });

  // Idempotent commandId replay
  const first = g.h.dispatch('p1', { type: 'move', toNodeId: 'hall', commandId: 'idem-1', stopGeneration: 0 }, g.getNow());
  assert.equal(first.ok, true);
  const replay = g.h.dispatch('p1', { type: 'move', toNodeId: 'hall', commandId: 'idem-1', stopGeneration: 0 }, g.getNow());
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);

  // dropItem stages item at player's node
  const dropped = g.cmd('p1', 'dropItem', { itemId: 'silver-blade' });
  assert.equal(dropped.ok, true);
  assert.equal(dropped.nodeId, 'hall');
  const bladeSnap = g.h.getSnapshot('p1').items.find((i) => i.id === 'silver-blade');
  assert.equal(bladeSnap.state, 'STAGED');
  assert.equal(bladeSnap.nodeId, 'hall');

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
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.hp, W.BOSS_HP_PARTY);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.silverHitsLanded, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.werewolf.outcome, null);
});

// ---------------------------------------------------------------- 18. Seeded determinism & mid-restraint checkpoint/restore
test('seeded determinism and mid-restraint checkpoint/restore produce byte-identical continuation to COMPLETE', () => {
  const g1 = playMultiplayerRestraintWin('minotaur-room-a', 12345);
  const g2 = playMultiplayerRestraintWin('minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));

  // Mid-restraint checkpoint/restore at 2000ms dual overlap
  const g = fastForwardToR3({ roomId: 'minotaur-room-a', seed: 999, players: ['p1', 'p2'] });
  parkWerewolfAt(g.h, W.RESTRAINT_NODE);
  g.walkTo('p1', W.RESTRAINT_NODE);
  g.walkTo('p2', W.RESTRAINT_NODE);

  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  const hA = g.cmd('p1', 'beginRestraint');
  const hB = g.cmd('p2', 'beginRestraint');

  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hA.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hB.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hA.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hB.channelId }).ok, true);

  // Checkpoint MID-RESTRAINT (dualHoldOverlapMs === 2000)
  const cpJson = JSON.stringify(g.h.checkpoint());
  const restored = W.createWerewolfHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpJson });
  assert.deepEqual(restored.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(restored.getSnapshot('p1').haunt.holds.length, 2);
  assert.equal(restored.getSnapshot('p1').haunt.werewolf.dualHoldOverlapMs, 2000);
  assert.equal(restored.getSnapshot('p1').haunt.werewolf.silverStunned, true);
  assert.equal(restored.getSnapshot('p1').haunt.werewolf.calmed, true);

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
  assert.deepEqual(bothCmd('p1', 'holdAck', { channelId: hA.channelId }).map((r) => r.ok), [true, true]);
  assert.deepEqual(bothCmd('p2', 'holdAck', { channelId: hB.channelId }).map((r) => r.ok), [true, true]);

  bothAdv(1000);
  const finishes = bothCmd('p1', 'finishRestraint', { channelId: hA.channelId });
  assert.deepEqual(finishes.map((r) => r.ok), [true, true]);
  assert.deepEqual(finishes.map((r) => r.outcome), ['WEREWOLF_RESTRAINED', 'WEREWOLF_RESTRAINED']);
  assert.deepEqual(pair.map((i) => i.getPhase()), ['COMPLETE', 'COMPLETE']);

  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].checkpoint()), hash(pair[1].checkpoint()));
});

test('one seat can lead only one revive or objective hold at a time', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = fastForwardToR3({ players });
  const node = W.RESTRAINT_NODE;
  parkWerewolfAt(g.h, node);
  for (const id of players) g.walkTo(id, node);
  assert.equal(g.cmd('p1', 'hitWerewolf', { amount: 50, silver: true }).silverStunned, true);
  assert.equal(g.cmd('p2', 'calmBowl').ok, true);
  const cp = g.h.checkpoint();
  for (const p of cp.players.filter((p) => p.id === 'p3' || p.id === 'p4')) {
    Object.assign(p, { hp: 0, downed: true });
  }
  g.h.restore(cp);

  const revive = (actor, targetId) => g.cmd(actor, 'revive', { targetId });
  const beginHold = () => g.cmd('p1', 'beginRestraint');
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

  g.advance(W.HOLD_LEASE_MS);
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
  parkWerewolfAt(g.h, 'mouth');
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
