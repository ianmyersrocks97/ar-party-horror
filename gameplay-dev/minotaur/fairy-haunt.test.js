'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./fairy-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = F.createFairyHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, matchNonce: 7, startAt }, opts));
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

function parkQueenAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  cp.nextQueenLureAt = cp.vt + 60000;
  h.restore(cp);
}

function findSecretChangeling(h, playerIds) {
  const found = playerIds.filter((pid) => h.getSnapshot(pid).you.isChangeling);
  assert.equal(found.length, 1, `expected exactly 1 changeling, got ${JSON.stringify(found)}`);
  return found[0];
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
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? F.BOSS_HP_SOLO : F.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');

  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up cold-iron-nail at corner-a, then true-name-scroll at hall-fork
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'cold-iron-nail' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'true-name-scroll' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'rowan-charm' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupRowan !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'rowan-charm' }).ok, true);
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
    if (incoming) g.cmd(fighterId, 'sidestep');
    const fresh = g.h.getSnapshot(fighterId).haunt.enemies.find((e) => e.id === target.id);
    if (!fresh || !fresh.alive) continue;
    g.walkTo(fighterId, fresh.nodeId);
    const res = g.cmd(fighterId, 'strike', { targetId: fresh.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(F.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) g.advance(F.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  }
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < F.R2_WAVES; w += 1) {
    parkQueenAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

// --------------------------------------------------------------------------- 1
test('1. Full multiplayer win: LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> Circle Vote -> True Name -> Dual-Node Ward & Banish -> COMPLETE FAIRY_QUEEN_BANISHED', () => {
  assert.equal(F.SCENARIO_ID, 'H9-02.fairy-vote');
  assert.equal(F.WARD_NODE, 'spine');
  assert.equal(F.BANISH_NODE, 'mouth');
  assert.equal(F.TRUE_NAME_NODE, 'spine');
  assert.equal(F.BANISH_DURATION_MS, 2000);
  assert.equal(F.BOSS_HP_PARTY, 200);
  assert.equal(F.BOSS_HP_SOLO, 100);
  assert.equal(F.TRACKING_IMMUNITY_DELAY_MS, 2500);

  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });

  // R1: 3 Glamour Wisps (35 HP each)
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.haunt.enemies.length, 3);
  assert.deepEqual(r1Snap.haunt.enemies.map((e) => e.id), ['wisp-01', 'wisp-02', 'wisp-03']);
  assert.equal(r1Snap.haunt.enemies[0].health, 35);
  assert.equal(r1Snap.fairy.species, 'fairy-queen');
  assert.deepEqual(r1Snap.creature, r1Snap.fairy);
  assert.deepEqual(r1Snap.haunt.boss, r1Snap.haunt.fairy);

  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: 2 waves x 2 Bramble Sprites (25 HP) + fairy-queen targetable within 1 hop
  parkQueenAt(g.h, 'spine');
  g.walkTo('p1', 'spine');
  const r2Snap = g.h.getSnapshot('p1');
  assert.equal(r2Snap.haunt.wave.index, 1);
  assert.equal(r2Snap.haunt.wave.total, 2);
  assert.equal(r2Snap.haunt.enemies.length, 2);
  assert.equal(r2Snap.haunt.enemies[0].health, 25);
  assert.ok(r2Snap.haunt.strikeTargets.includes('fairy-queen'));

  for (let w = 0; w < F.R2_WAVES; w += 1) {
    parkQueenAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: Queen targetable within 1 hop
  parkQueenAt(g.h, 'corner-a');
  g.walkTo('p1', 'corner-a');
  assert.ok(g.h.getSnapshot('p1').haunt.strikeTargets.includes('fairy-queen'));

  // Step 1: Circle Vote exposes changeling
  const changelingId = findSecretChangeling(g.h, ['p1', 'p2']);
  const voteRes = g.cmd('p1', 'voteChangeling', { targetId: changelingId });
  assert.equal(voteRes.ok, true);
  assert.equal(voteRes.correct, true);
  assert.equal(voteRes.changelingExposed, true);
  assert.equal(voteRes.exposedChangelingId, changelingId);

  // Step 2: Speak True Name at spine
  g.walkTo('p1', 'spine');
  const nameRes = g.cmd('p1', 'speakTrueName');
  assert.equal(nameRes.ok, true);
  assert.equal(nameRes.trueNameSpoken, true);
  assert.equal(nameRes.withScroll, true);
  assert.equal(nameRes.wardAvailable, true);
  assert.equal(nameRes.banishAvailable, true);

  // Step 3: p1 holds fairy-ward at spine, distinct p2 holds fairy-banish at mouth for 2s overlap
  g.walkTo('p2', 'mouth');
  const wardStart = g.cmd('p1', 'beginFairyWard');
  assert.equal(wardStart.ok, true);
  assert.equal(wardStart.role, 'fairy-ward');
  assert.equal(wardStart.nodeId, 'spine');

  const banishStart = g.cmd('p2', 'beginFairyBanish');
  assert.equal(banishStart.ok, true);
  assert.equal(banishStart.role, 'fairy-banish');
  assert.equal(banishStart.nodeId, 'mouth');

  // Advance 1000ms -> ack both -> advance 1000ms -> 2000ms overlap reached
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: wardStart.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: banishStart.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p2').haunt.fairy.dualWardBanishMs, 2000);

  const fin = g.cmd('p2', 'finishFairyBanish', { channelId: banishStart.channelId });
  assert.equal(fin.ok, true);
  assert.equal(fin.completed, true);
  assert.equal(fin.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');

  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.haunt.fairy.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(finalSnap.round.complete, true);
  assert.deepEqual(g.phaseOrder(g.h.getLog()), [
    'PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE',
  ]);
});

// --------------------------------------------------------------------------- 2
test('2. Strict changeling privacy BEFORE exposure (public snapshot, players[], non-changeling you, and getRecentLog/getLog)', () => {
  const players = ['p1', 'p2', 'p3'];
  const g = fastForwardToR3({ players, seed: 99, matchNonce: 13 });

  const changelingId = findSecretChangeling(g.h, players);
  const nonChangelings = players.filter((id) => id !== changelingId);

  for (const viewer of players) {
    const snap = g.h.getSnapshot(viewer);
    assert.equal(snap.haunt.fairy.changelingExposed, false);
    assert.equal(snap.haunt.fairy.exposedChangelingId, null);
    assert.equal(snap.haunt.boss.exposedChangelingId, null);
    assert.equal('changelingId' in snap.haunt.fairy, false);
    assert.equal(snap.you.isChangeling, viewer === changelingId);
    for (const pl of snap.players) {
      assert.equal('isChangeling' in pl, false);
      assert.equal('changelingId' in pl, false);
    }
  }

  for (const viewer of nonChangelings) {
    const snap = g.h.getSnapshot(viewer);
    assert.equal(snap.you.isChangeling, false);
  }

  // Verify neither getRecentLog nor full getLog leaks changeling identity before exposure
  const recentLog = g.h.getRecentLog(50);
  const fullLog = g.h.getLog();
  for (const entry of [...recentLog, ...fullLog]) {
    assert.equal('changelingId' in entry, false);
    assert.equal('exposedChangelingId' in entry, false);
  }

  // Even after a WRONG vote, log must not leak changelingId
  const wrongVoter = nonChangelings[0];
  const wrongTarget = nonChangelings[1];
  const wrongRes = g.cmd(wrongVoter, 'voteChangeling', { targetId: wrongTarget });
  assert.equal(wrongRes.ok, true);
  assert.equal(wrongRes.correct, false);
  for (const entry of g.h.getRecentLog(50)) {
    assert.equal('changelingId' in entry, false);
    assert.equal('exposedChangelingId' in entry, false);
  }

  // Once exposed, exposedChangelingId becomes public
  const exposeRes = g.cmd(nonChangelings[1], 'voteChangeling', { targetId: changelingId });
  assert.equal(exposeRes.ok, true);
  assert.equal(exposeRes.changelingExposed, true);
  assert.equal(g.h.getSnapshot(nonChangelings[0]).haunt.fairy.exposedChangelingId, changelingId);
  assert.equal(g.h.getSnapshot(nonChangelings[0]).haunt.boss.exposedChangelingId, changelingId);
});

// --------------------------------------------------------------------------- 3
test('3. Varying matchNonce distributes changeling across seats (non-degenerate) and is deterministic for fixed (seed, matchNonce)', () => {
  const seats = ['p1', 'p2', 'p3', 'p4'];
  const counts = new Map(seats.map((id) => [id, 0]));

  for (let nonce = 0; nonce < 40; nonce += 1) {
    const g = makeHarness({ players: seats, seed: 12345, matchNonce: nonce });
    assert.equal(g.cmd('p1', 'begin').ok, true);
    const chosen = findSecretChangeling(g.h, seats);
    counts.set(chosen, counts.get(chosen) + 1);
  }

  for (const seat of seats) {
    assert.ok(counts.get(seat) > 0, `expected seat ${seat} to be chosen at least once across 40 nonces, got ${JSON.stringify(Object.fromEntries(counts))}`);
  }

  // Determinism check for identical (seed, matchNonce)
  const gA = makeHarness({ players: seats, seed: 777, matchNonce: 'match-abc' });
  const gB = makeHarness({ players: seats, seed: 777, matchNonce: 'match-abc' });
  gA.cmd('p1', 'begin');
  gB.cmd('p1', 'begin');
  assert.equal(findSecretChangeling(gA.h, seats), findSecretChangeling(gB.h, seats));
});

// --------------------------------------------------------------------------- 4
test('4. Wrong vote removes voter; dropping below 2 living voters fails with FAILED FAIRY_CIRCLE_BROKEN', () => {
  // 3-player game: 1st wrong vote removes voter (2 left, continues), 2nd wrong vote drops to 1 -> FAILED
  const players3 = ['p1', 'p2', 'p3'];
  const g3 = fastForwardToR3({ players: players3, seed: 55, matchNonce: 3 });
  const changeling3 = findSecretChangeling(g3.h, players3);
  const innocents3 = players3.filter((id) => id !== changeling3);

  const w1 = g3.cmd(innocents3[0], 'voteChangeling', { targetId: innocents3[1] });
  assert.equal(w1.ok, true);
  assert.equal(w1.correct, false);
  assert.equal(w1.votePenalty, true);
  assert.equal(w1.removedFromCircle, true);
  assert.equal(w1.eligibleVoterCount, 2);
  assert.equal(w1.failed, false);
  assert.equal(g3.h.getPhase(), 'R3');

  // Removed voter cannot vote again or speak true name
  assert.equal(g3.h.getSnapshot(innocents3[0]).you.removedFromCircle, true);
  assert.deepEqual(g3.h.getSnapshot('p1').haunt.fairy.removedVoterIds, [innocents3[0]]);
  assert.equal(g3.cmd(innocents3[0], 'voteChangeling', { targetId: changeling3 }).error.code, 'VOTER_REMOVED');

  // Second wrong vote drops eligible voters from 2 -> 1 -> FAILED FAIRY_CIRCLE_BROKEN
  const w2 = g3.cmd(innocents3[1], 'voteChangeling', { targetId: innocents3[0] });
  assert.equal(w2.ok, true);
  assert.equal(w2.votePenalty, true);
  assert.equal(w2.failed, true);
  assert.equal(w2.outcome, 'FAIRY_CIRCLE_BROKEN');
  assert.equal(g3.h.getPhase(), 'FAILED');
  assert.equal(g3.h.getSnapshot('p1').haunt.fairy.outcome, 'FAIRY_CIRCLE_BROKEN');

  // 2-player game: a single wrong vote immediately drops below 2 -> FAILED FAIRY_CIRCLE_BROKEN
  const g2 = fastForwardToR3({ players: ['p1', 'p2'], seed: 55, matchNonce: 3 });
  const changeling2 = findSecretChangeling(g2.h, ['p1', 'p2']);
  const innocent2 = changeling2 === 'p1' ? 'p2' : 'p1';
  const wSolo = g2.cmd(innocent2, 'voteChangeling', { targetId: innocent2 });
  assert.equal(wSolo.ok, true);
  assert.equal(wSolo.failed, true);
  assert.equal(wSolo.outcome, 'FAIRY_CIRCLE_BROKEN');
  assert.equal(g2.h.getPhase(), 'FAILED');
});

// --------------------------------------------------------------------------- 5
test('5. Distinct-voter dual-node enforcement: wrong order/nodes blocked, same player cannot hold both, dropping ward resets dualWardBanishMs', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'corner-a');

  // Cannot speakTrueName or begin ward/banish before changelingExposed
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'CHANGELING_NOT_EXPOSED');
  assert.equal(g.cmd('p1', 'beginFairyWard').error.code, 'CHANGELING_NOT_EXPOSED');
  assert.equal(g.cmd('p2', 'beginFairyBanish').error.code, 'CHANGELING_NOT_EXPOSED');

  // Expose changeling
  const ch = findSecretChangeling(g.h, ['p1', 'p2']);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: ch }).ok, true);

  // Cannot ward/banish before speakTrueName; cannot speakTrueName from mouth
  assert.equal(g.cmd('p2', 'speakTrueName').error.code, 'WRONG_NODE');
  assert.equal(g.cmd('p1', 'beginFairyWard').error.code, 'TRUE_NAME_NOT_SPOKEN');
  assert.equal(g.cmd('p2', 'beginFairyBanish').error.code, 'TRUE_NAME_NOT_SPOKEN');

  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);

  // Wrong node checks for ward/banish
  assert.equal(g.cmd('p2', 'beginFairyWard').error.code, 'WRONG_NODE');
  assert.equal(g.cmd('p1', 'beginFairyBanish').error.code, 'WRONG_NODE');

  // Holding banish alone in multiplayer does NOT advance dualWardBanishMs
  const bSolo = g.cmd('p2', 'beginFairyBanish');
  assert.equal(bSolo.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p2').haunt.fairy.dualWardBanishMs, 0);
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: bSolo.channelId }).error.code, 'NEED_WARD_AND_BANISH');

  // Same player cannot hold both
  assert.equal(g.cmd('p2', 'beginFairyWard').error.code, 'ALREADY_CHANNELLING');

  // Start p1 ward -> overlap advances to 1000ms
  assert.equal(g.cmd('p2', 'holdAck', { channelId: bSolo.channelId }).ok, true);
  const w1 = g.cmd('p1', 'beginFairyWard');
  assert.equal(w1.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);

  // Finishing too early fails with HOLD_TOO_SHORT
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: bSolo.channelId }).error.code, 'HOLD_TOO_SHORT');

  // Dropping ward via cancel resets dualWardBanishMs to 0
  assert.equal(g.cmd('p1', 'cancel', { channelId: w1.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.wardHolderId, null);

  // Re-establish ward, build 1000ms, then walk ward holder away -> resets dualWardBanishMs to 0
  assert.equal(g.cmd('p2', 'holdAck', { channelId: bSolo.channelId }).ok, true);
  assert.equal(g.cmd('p1', 'beginFairyWard').ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 0);

  // Walk back to spine, re-start both, hold 2000ms -> win!
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: bSolo.channelId }).ok, true);
  const w2 = g.cmd('p1', 'beginFairyWard');
  assert.equal(w2.ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: w2.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: bSolo.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 2000);
  const fin = g.cmd('p2', 'finishFairyBanish', { channelId: bSolo.channelId });
  assert.equal(fin.ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.outcome, 'FAIRY_QUEEN_BANISHED');
});

// --------------------------------------------------------------------------- 6
test('6. Solo fallback win via voteChangeling(glamour-decoy) at corner-a -> speakTrueName at spine -> 2s banish at mouth', () => {
  const g = fastForwardToR3({ players: ['p1'] });
  parkQueenAt(g.h, 'hall');

  const r3Snap = g.h.getSnapshot('p1');
  assert.equal(r3Snap.haunt.fairy.maxHp, F.BOSS_HP_SOLO);
  assert.equal(r3Snap.haunt.fairy.soloMode, true);
  assert.equal(r3Snap.haunt.fairy.decoyNodeId, 'corner-a');
  assert.equal(r3Snap.you.isChangeling, false);

  // Must stand at corner-a to unmask decoy
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: 'glamour-decoy' }).error.code, 'WRONG_NODE');

  g.walkTo('p1', 'corner-a');
  const expose = g.cmd('p1', 'voteChangeling', { targetId: 'glamour-decoy' });
  assert.equal(expose.ok, true);
  assert.equal(expose.changelingExposed, true);
  assert.equal(expose.exposedChangelingId, 'glamour-decoy');

  // Speak true name at spine
  g.walkTo('p1', 'spine');
  const spoken = g.cmd('p1', 'speakTrueName');
  assert.equal(spoken.ok, true);
  assert.equal(spoken.wardAvailable, false);
  assert.equal(spoken.banishAvailable, true);
  assert.equal(g.cmd('p1', 'beginFairyWard').error.code, 'SOLO_NO_WARD_NEEDED');

  // Move to mouth and hold banish solo for 2s
  g.walkTo('p1', 'mouth');
  const b = g.cmd('p1', 'beginFairyBanish');
  assert.equal(b.ok, true);
  assert.equal(b.soloMode, true);

  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 2000);

  const fin = g.cmd('p1', 'finishFairyBanish', { channelId: b.channelId });
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(fin.soloMode, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// A hold has its own 1.5 s heartbeat deadline. The separate 2 s clock measures uninterrupted overlap.
function openRitual(solo = false) {
  const players = solo ? ['p1'] : ['p1', 'p2'];
  const g = fastForwardToR3({ players });
  parkQueenAt(g.h, 'corner-a');
  if (solo) g.walkTo('p1', 'corner-a');
  const targetId = solo ? F.DECOY_TARGET_ID : findSecretChangeling(g.h, players);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId }).ok, true);
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  g.walkTo(solo ? 'p1' : 'p2', 'mouth');
  return g;
}

const overlap = (g) => g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs;
const currentHold = (g, id) => g.h.getSnapshot(id).you.hold;
function startHolds(g, solo = false) {
  const channels = {};
  if (!solo) channels.p1 = g.cmd('p1', 'beginFairyWard').channelId;
  channels[solo ? 'p1' : 'p2'] = g.cmd(solo ? 'p1' : 'p2', 'beginFairyBanish').channelId;
  for (const [id, channelId] of Object.entries(channels)) {
    assert.ok(channelId);
    assert.equal(currentHold(g, id).id, channelId);
  }
  return channels;
}

function heartbeat(g, channels) {
  for (const [id, channelId] of Object.entries(channels)) {
    const res = g.cmd(id, 'holdAck', { channelId });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.leaseExpiresAt, g.h.getNow() + 1500);
  }
}

for (const [id, begin] of [['p1', 'beginFairyWard'], ['p2', 'beginFairyBanish']]) {
  test(`Fairy lease: standalone ${begin} needs a matching heartbeat, even at the last millisecond`, () => {
    const g = openRitual();
    const start = g.cmd(id, begin);
    assert.equal(start.leaseExpiresAt, g.h.getNow() + 1500);
    g.advance(1499);
    assert.equal(g.cmd(id, begin).error.code, 'ALREADY_CHANNELLING');
    const ack = { channelId: start.channelId, commandId: 'first-ack' };
    assert.equal(g.cmd(id, 'holdAck', ack).leaseExpiresAt, g.h.getNow() + 1500);
    g.advance(1499);
    const before = currentHold(g, id);
    assert.equal(g.cmd(id, 'holdAck', ack).replayed, true);
    assert.deepEqual(currentHold(g, id), before);
    assert.equal(overlap(g), 0);
    g.advance(1);
    assert.equal(g.cmd(id, 'holdAck', { channelId: start.channelId }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(currentHold(g, id), null);
  });
}

for (const solo of [false, true]) {
  const owner = solo ? 'p1' : 'p2';
  const mode = solo ? 'solo' : 'paired';

  test(`Fairy lease: ${mode} no-ack run expires at 1500 ms and cannot finish at 2000 ms`, () => {
    const g = openRitual(solo);
    const channels = startHolds(g, solo);
    g.advance(1499);
    assert.equal(overlap(g), 1499);
    // A dispatch crossing the deadline must sweep both seats, even without an intervening tick.
    g.setNow(g.getNow() + 1);
    assert.equal(g.cmd(owner, 'holdAck', { channelId: channels[owner] }).error.code, 'NO_ACTIVE_HOLD');
    for (const id of Object.keys(channels)) assert.equal(currentHold(g, id), null);
    assert.equal(overlap(g), 0);
    g.advance(500);
    assert.equal(g.cmd(owner, 'finishFairyBanish', { channelId: channels[owner] }).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.h.getPhase(), 'R3');
  });

  test(`Fairy lease: ${mode} phone cadence wins at exactly 2000 ms with the observed channel only`, () => {
    const g = openRitual(solo);
    const channels = startHolds(g, solo);
    const channelId = channels[owner];
    for (let step = 1; step <= 4; step++) {
      g.advance(400);
      heartbeat(g, channels);
      assert.equal(overlap(g), step * 400);
    }
    g.advance(399);
    assert.equal(g.cmd(owner, 'finishFairyBanish', { channelId }).error.code, 'HOLD_TOO_SHORT');
    g.advance(1);
    const before = currentHold(g, owner);
    for (const wrong of [{}, { id: channelId }, { holdId: channelId }, { channelId: '' },
      { channelId: null }, { channelId: solo ? 'obsolete' : channels.p1 }]) {
      for (const type of ['holdAck', 'finishFairyBanish', 'cancel']) {
        assert.equal(g.cmd(owner, type, wrong).error.code, 'STALE_CHANNEL');
      }
    }
    assert.equal(g.cmd(owner, 'finishBanish', { channelId }).error.code, 'UNKNOWN_COMMAND');
    assert.deepEqual(currentHold(g, owner), before);
    assert.equal(overlap(g), 2000);
    const won = g.cmd(owner, 'finishFairyBanish', { channelId });
    assert.equal(won.outcome, F.BANISHED_OUTCOME);
    assert.equal(won.dualWardBanishMs, 2000);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });
}

for (const stale of ['p1', 'p2']) {
  test(`Fairy lease: ${stale} expires exactly at the finish boundary, despite the other seat's fresh heartbeat`, () => {
    const g = openRitual();
    const ids = startHolds(g);
    const other = stale === 'p1' ? 'p2' : 'p1';
    g.advance(500);
    heartbeat(g, { [stale]: ids[stale] });
    g.advance(500);
    heartbeat(g, { [other]: ids[other] });
    g.advance(999);
    assert.equal(overlap(g), 1999);
    g.setNow(g.getNow() + 1);
    const res = g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 });
    assert.equal(res.error.code, stale === 'p1' ? 'NEED_WARD_AND_BANISH' : 'NO_ACTIVE_HOLD');
    assert.equal(overlap(g), 0);
    assert.equal(currentHold(g, stale), null);
    assert.equal(currentHold(g, other).id, ids[other]);
    assert.equal(g.h.getPhase(), 'R3');
  });
}

test('Fairy lease: expired Ward cannot lend overlap to its replacement or renew via a delayed heartbeat', () => {
  const g = openRitual();
  const ids = startHolds(g);
  g.advance(1000);
  heartbeat(g, { p2: ids.p2 });
  g.advance(501);
  assert.equal(overlap(g), 0);
  const next = g.cmd('p1', 'beginFairyWard');
  assert.notEqual(next.channelId, ids.p1);
  g.advance(499);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: ids.p1 }).error.code, 'STALE_CHANNEL');
  assert.equal(currentHold(g, 'p1').leaseExpiresAt, next.leaseExpiresAt);
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(overlap(g), 499);
  heartbeat(g, { p1: next.channelId, p2: ids.p2 });
  g.advance(1000);
  heartbeat(g, { p1: next.channelId, p2: ids.p2 });
  g.advance(501);
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 }).outcome, F.BANISHED_OUTCOME);
});

test('Fairy lease: ALL-STOP clears both channels and stale commands cannot spend a fresh overlap', () => {
  const g = openRitual();
  const old = startHolds(g);
  g.advance(1000);
  heartbeat(g, old);
  const stopGeneration = g.h.getStopGeneration();
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  g.advance(10000);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(overlap(g), 0);
  const ids = startHolds(g);
  g.advance(1000);
  heartbeat(g, ids);
  g.advance(1000);
  for (const type of ['holdAck', 'finishFairyBanish']) {
    assert.equal(g.cmd('p2', type, { channelId: old.p2, stopGeneration }).error.code, 'STALE_GENERATION');
    assert.equal(g.cmd('p2', type, { channelId: old.p2 }).error.code, 'STALE_CHANNEL');
  }
  assert.equal(overlap(g), 2000);
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 }).outcome, F.BANISHED_OUTCOME);
});

test('Fairy lease: an accepted heartbeat cannot renew again after cache eviction or restore', () => {
  const g = openRitual();
  const ids = startHolds(g);
  g.advance(100);
  const ack = { commandId: 'private-ward-heartbeat', channelId: ids.p1 };
  const accepted = g.cmd('p1', 'holdAck', ack);
  assert.equal(accepted.ok, true);
  const olderSave = g.h.checkpoint();
  for (const hold of olderSave.holds) delete hold.renewals;
  const evict = () => {
    for (let i = 0; i < 501; i += 1) g.cmd('p2', 'cancelRevive');
  };
  evict();
  const saved = g.h.checkpoint();
  const retryAt = g.getNow() + 900;

  for (const mode of ['live', 'restore', 'older-save']) {
    g.setNow(olderSave.lastReal);
    if (mode === 'restore') g.h.restore(JSON.stringify(saved));
    if (mode === 'older-save') {
      g.h.restore(JSON.stringify(olderSave));
      evict();
    }
    assert.equal(g.h.checkpoint().seen.some(([key]) => key.endsWith(ack.commandId)), false);
    g.setNow(retryAt);
    heartbeat(g, { p2: ids.p2 });
    assert.deepEqual(g.cmd('p1', 'holdAck', ack), { ...accepted, replayed: true });
    assert.equal(currentHold(g, 'p1').leaseExpiresAt, accepted.leaseExpiresAt);
    for (const viewer of ['p1', 'p2', null]) {
      assert.equal(JSON.stringify(g.h.getSnapshot(viewer)).includes(ack.commandId), false);
    }
    assert.equal(JSON.stringify(g.h.getLog()).includes(ack.commandId), false);
    g.advance(1000);
    assert.equal(currentHold(g, 'p1'), null);
    assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 }).ok, false);
    assert.equal(g.h.getPhase(), 'R3');
  }
});

test('Fairy lease: restored stale or malformed holds cannot renew or spend overlap on the same tick', () => {
  const g = openRitual();
  const ids = startHolds(g);
  g.advance(1000);
  heartbeat(g, ids);
  g.advance(1000);
  const ready = g.h.checkpoint();
  for (const id of ['p1', 'p2']) {
    for (const patch of [
      { leaseExpiresAt: ready.vt },
      { leaseExpiresAt: ready.vt - 1 },
      { stopGeneration: ready.stopGeneration - 1 },
      { holdAcknowledgedAt: ready.vt + 1 },
      { kind: 'ritual-alias' },
      // The old starting lease was 3500 ms even without an acknowledged heartbeat.
      { holdAcknowledgedAt: ready.vt - 2000, leaseExpiresAt: ready.vt + 1500 },
    ]) {
      const saved = JSON.parse(JSON.stringify(ready));
      Object.assign(saved.holds.find((h) => h.playerId === id), patch);
      g.h.restore(JSON.stringify(saved));
      assert.equal(currentHold(g, id), null);
      assert.equal(overlap(g), 0);
      assert.equal(g.cmd(id, 'holdAck', { channelId: ids[id] }).error.code, 'NO_ACTIVE_HOLD');
      assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: ids.p2 }).ok, false);
      assert.equal(g.h.getPhase(), 'R3');
    }
  }
});

// --------------------------------------------------------------------------- 7
test('7. Solo fallback unmask via rowan-charm at corner-a + Rowan Charm stun/disruption/cooldown/sanity cost', () => {
  const g = fastForwardToR3({ players: ['p1'] });
  parkQueenAt(g.h, 'corner-a');

  // Trigger a glamour lure on p1 by placing p1 at corner-a and advancing to lure cadence
  g.walkTo('p1', 'corner-a');
  const cp = g.h.checkpoint();
  cp.nextQueenLureAt = cp.vt;
  g.h.restore(cp);
  g.advance(100);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.some((a) => a.kind === 'queen-glamour-lure'));

  const res = g.cmd('p1', 'useRowanCharm');
  assert.equal(res.ok, true);
  assert.equal(res.sanity, 90);
  assert.equal(res.usesRemaining, 2);
  assert.equal(res.queenStunned, true);
  assert.equal(res.disruptedAttackCount, 1);
  assert.equal(res.decoyExposedNow, true);
  assert.equal(res.changelingExposed, true);
  assert.equal(res.exposedChangelingId, 'glamour-decoy');
  assert.equal(g.h.getSnapshot('p1').fairy.state, 'Stunned');
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 0);

  // Cooldown enforced (15000ms)
  assert.equal(g.cmd('p1', 'useRowanCharm').error.code, 'ITEM_ON_COOLDOWN');
  g.advance(15000);
  const res2 = g.cmd('p1', 'useRowanCharm');
  assert.equal(res2.ok, true);
  assert.equal(res2.usesRemaining, 1);
});

// --------------------------------------------------------------------------- 8
test('8. Cold Iron Nail (+20 melee bonus), hitFairy, strike fairy-queen, dropItem & re-pickup', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'spine');
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'spine');

  // p1 carries cold-iron-nail -> strike deals 20 + 20 = 40
  const s1 = g.cmd('p1', 'strike', { targetId: 'fairy-queen' });
  assert.equal(s1.ok, true);
  assert.equal(s1.damage, 40);
  assert.equal(s1.ironBonus, 20);
  assert.equal(s1.hp, 160);

  // p2 without cold-iron-nail -> strike deals 20
  const s2 = g.cmd('p2', 'strike', { targetId: 'fairy-queen' });
  assert.equal(s2.ok, true);
  assert.equal(s2.damage, 20);
  assert.equal(s2.ironBonus, 0);
  assert.equal(s2.hp, 140);

  // p1 drops cold-iron-nail and p2 picks it up, then uses hitFairy
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'cold-iron-nail' }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'cold-iron-nail' }).ok, true);
  const hf = g.cmd('p2', 'hitFairy', { itemId: 'cold-iron-nail' });
  assert.equal(hf.ok, true);
  assert.equal(hf.coldIron, true);
  assert.equal(hf.amount, 40);
  assert.equal(hf.hp, 100);
});

// --------------------------------------------------------------------------- 9
test('9. Physical sidestep dodges: TOO_EARLY (turned), LAST_MOMENT (stumble/stun), and TOO_LATE (damage)', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  // Place wisp-01 at hall with p1 and trigger charm dart
  const cp = g.h.checkpoint();
  cp.wisps[0].nodeId = 'hall';
  cp.nextEnemyAttackAt = cp.vt;
  g.h.restore(cp);
  g.walkTo('p1', 'hall');
  g.walkTo('p2', 'corner-b');

  // Trigger dart 1 -> sidestep TOO_EARLY (< 500ms)
  g.advance(100);
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 1);
  const early = g.cmd('p1', 'sidestep');
  assert.equal(early.ok, true);
  assert.equal(early.timing, 'TOO_EARLY');
  assert.equal(early.outcome, 'turned');
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);

  // Trigger dart 2 -> sidestep LAST_MOMENT (>= 500ms) -> stumbles wisp
  const cp2 = g.h.checkpoint();
  cp2.wisps[0].nodeId = 'hall';
  cp2.nextEnemyAttackAt = cp2.vt;
  g.h.restore(cp2);
  g.advance(100);
  g.advance(700);
  const lastMoment = g.cmd('p1', 'sidestep');
  assert.equal(lastMoment.ok, true);
  assert.equal(lastMoment.timing, 'LAST_MOMENT');
  assert.equal(lastMoment.outcome, 'stumble');
  assert.ok(g.h.getSnapshot('p1').haunt.enemies[0].stumbledUntil > g.h.getNow());

  // Trigger dart 3 -> do NOT sidestep -> TOO_LATE hits p1 for 15 dmg
  const cp3 = g.h.checkpoint();
  cp3.wisps[0].nodeId = 'hall';
  cp3.wisps[0].stumbledUntil = 0;
  cp3.nextEnemyAttackAt = cp3.vt;
  g.h.restore(cp3);
  g.advance(100);
  g.advance(F.ATTACK_CONFIG.LURE_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, 85);
});

// --------------------------------------------------------------------------- 10
test('10. Breather auto-timer (45s), full heal of HP/sanity/downed, and host-only skipBreather', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  // Reduce p2 HP & sanity and down p2 before clearing R1
  const cp = g.h.checkpoint();
  cp.players[1].hp = 0;
  cp.players[1].downed = true;
  cp.players[1].sanity = 50;
  g.h.restore(cp);

  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // Full heal occurred on entering breather
  const bSnap = g.h.getSnapshot('p2');
  assert.equal(bSnap.you.hp, 100);
  assert.equal(bSnap.you.sanity, 100);
  assert.equal(bSnap.you.downed, false);
  assert.equal(bSnap.haunt.breather.remainingMs, 45000);

  // Advance 44000ms -> still BREATHER_1; advance 1000ms -> auto-advances to R2
  g.advance(44000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p1').haunt.breather.remainingMs, 1000);
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'R2');
});

// --------------------------------------------------------------------------- 11
test('11. Safety A2: host disconnect pause freezes play clock, dualWardBanishMs, hold leases, and breathers', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'corner-a');
  const ch = findSecretChangeling(g.h, ['p1', 'p2']);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: ch }).ok, true);
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);

  const w = g.cmd('p1', 'beginFairyWard');
  const b = g.cmd('p2', 'beginFairyBanish');
  assert.equal(w.ok, true);
  assert.equal(b.ok, true);

  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);
  const vtBeforePause = g.h.getNow();

  // Host disconnects -> hostPaused freezes everything
  assert.equal(g.h.setConnected('p1', false, g.getNow()).ok, true);
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).error.code, 'HOST_PAUSED');
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: b.channelId }).error.code, 'HOST_PAUSED');
  g.h.restore(JSON.stringify(g.h.checkpoint()));

  // Advance 10 full seconds while paused -> vt, dualWardBanishMs, and leases do NOT move/expire!
  g.advance(10000);
  assert.equal(g.h.getNow(), vtBeforePause);
  assert.equal(g.h.getSnapshot('p2').haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 2);
  assert.equal(currentHold(g, 'p1').leaseExpiresAt, vtBeforePause + 500);
  assert.equal(currentHold(g, 'p2').leaseExpiresAt, vtBeforePause + 500);

  // Host reconnects -> resumes cleanly, ack holds, advance 1000ms -> win!
  assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: w.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p2').haunt.fairy.dualWardBanishMs, 2000);
  assert.equal(g.cmd('p2', 'finishFairyBanish', { channelId: b.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// --------------------------------------------------------------------------- 12
test('12. Safety A2: single allStop, stopGeneration fencing, and host-only resume', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'corner-a');
  const ch = findSecretChangeling(g.h, ['p1', 'p2']);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: ch }).ok, true);
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  assert.equal(g.cmd('p1', 'beginFairyWard').ok, true);
  assert.equal(g.cmd('p2', 'beginFairyBanish').ok, true);
  g.advance(800);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 800);

  const oldGen = g.h.getStopGeneration();
  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), oldGen + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 0);

  // Stale generation command rejected
  const stale = g.h.dispatch('p1', { type: 'resume', commandId: 'stale-1', stopGeneration: oldGen }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');

  // Non-host resume rejected
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');

  // Non-resume action rejected while STOPPED
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'mouth' }).error.code, 'STOPPED');

  // Host resume restores R3
  const res = g.cmd('p1', 'resume');
  assert.equal(res.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
});

// --------------------------------------------------------------------------- 13
test('13. Safety A2: trackingState lost cancels active holds, enforces command allowlist, and respects 2500ms anti-cheat immunity delay', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'corner-a');
  const ch = findSecretChangeling(g.h, ['p1', 'p2']);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: ch }).ok, true);
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  assert.equal(g.cmd('p1', 'beginFairyWard').ok, true);
  assert.equal(g.cmd('p2', 'beginFairyBanish').ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 1000);

  // p1 loses tracking -> immediately cancels ward hold & resets dualWardBanishMs to 0
  const lostRes = g.cmd('p1', 'trackingState', { state: 'lost' });
  assert.equal(lostRes.ok, true);
  assert.equal(lostRes.trackingImmune, false);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.dualWardBanishMs, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.wardHolderId, null);

  // Outgoing actions blocked except allowlist
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'mouth' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p1', 'cancel').ok, true);

  // Schedule a glamour lure on p1 hitting at +1500ms (< 2500ms anti-cheat delay) -> STILL HITS!
  const cp = g.h.checkpoint();
  cp.attacks.push({
    id: 'atk-anticheat-1',
    kind: 'queen-glamour-lure',
    creatureId: 'fairy-queen',
    targetId: 'p1',
    damage: 25,
    startedAt: cp.vt,
    hitAt: cp.vt + 1500,
    gen: cp.stopGeneration,
  });
  g.h.restore(cp);

  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').you.hp, 75, 'damage before 2500ms anti-cheat delay must still land');
  assert.equal(g.h.getSnapshot('p1').you.trackingImmune, false);

  // Advance another 500ms (total 2500ms) -> immunity activates!
  g.advance(500);
  assert.equal(g.h.getSnapshot('p1').you.trackingImmune, true);

  // Attack scheduled after immunity is dropped without dealing damage
  const cp2 = g.h.checkpoint();
  cp2.attacks.push({
    id: 'atk-immune-2',
    kind: 'queen-glamour-lure',
    creatureId: 'fairy-queen',
    targetId: 'p1',
    damage: 25,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(600);
  assert.equal(g.h.getSnapshot('p1').you.hp, 75);

  // Recover tracking -> immunity cleared, actions allowed
  const rec = g.cmd('p1', 'trackingState', { state: 'tracking' });
  assert.equal(rec.ok, true);
  assert.equal(rec.trackingImmune, false);
  assert.equal(g.cmd('p1', 'beginFairyWard').ok, true);
});

// --------------------------------------------------------------------------- 14
test('14. Revive, cancelRevive, and party-wipe failure (PARTY_WIPED)', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');
  g.walkTo('p1', 'hall');
  g.walkTo('p2', 'hall');

  // Down p2 via checkpoint
  const cp = g.h.checkpoint();
  cp.players[1].hp = 0;
  cp.players[1].downed = true;
  g.h.restore(cp);

  // Start revive, then cancelRevive
  const rv1 = g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(rv1.ok, true);
  const crv = g.cmd('p1', 'cancelRevive');
  assert.equal(crv.ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);

  // Start revive again and complete after REVIVE_MS (3000ms)
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(F.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, F.REVIVE_HP);

  // Wipe both players -> FAILED
  const cpWipe = g.h.checkpoint();
  cpWipe.players[0].hp = 10;
  cpWipe.players[1].hp = 0;
  cpWipe.players[1].downed = true;
  cpWipe.attacks.push({
    id: 'atk-wipe',
    kind: 'queen-glamour-lure',
    creatureId: 'fairy-queen',
    targetId: 'p1',
    damage: 25,
    startedAt: cpWipe.vt,
    hitAt: cpWipe.vt + 500,
    gen: cpWipe.stopGeneration,
  });
  g.h.restore(cpWipe);
  g.advance(500);
  assert.equal(g.h.getPhase(), 'FAILED');
});

// --------------------------------------------------------------------------- 15
test('15. expireSeat: returns carried items, promotes host, and reassigns unexposed changeling privately without leaks', () => {
  const players = ['p1', 'p2', 'p3'];
  const g = fastForwardToR3({ players, seed: 88, matchNonce: 5 });
  parkQueenAt(g.h, 'corner-a');

  const originalChangeling = findSecretChangeling(g.h, players);
  const remaining = players.filter((id) => id !== originalChangeling);

  // Make sure originalChangeling carries cold-iron-nail if they don't already (test item return)
  const snapBefore = g.h.getSnapshot(originalChangeling);
  const carriedBefore = snapBefore.you.inventory.slice();

  // Disconnect and expire the changeling seat
  const logLenBefore = g.h.getLog().length;
  assert.equal(g.h.setConnected(originalChangeling, false, g.getNow()).ok, true);
  const exp = g.h.expireSeat(originalChangeling, g.getNow());
  assert.equal(exp.ok, true);
  assert.equal(exp.expired, true);
  assert.equal('changelingReassigned' in exp, false);
  const newEvents = g.h.getLog().slice(logLenBefore);
  assert.equal(newEvents.some((e) => e.type === 'changeling-reassigned'), false);
  assert.equal(newEvents.some((e) => e.type === 'seat-expired' && e.remainingPlayers === 2), true);

  // If originalChangeling was host, host was promoted and unpaused
  if (originalChangeling === 'p1') {
    assert.ok(remaining.includes(exp.promotedHost));
    assert.equal(g.h.isHostPaused(), false);
  }

  // Carried items returned to floor
  for (const itemId of carriedBefore) {
    const it = g.h.getSnapshot(remaining[0]).items.find((x) => x.id === itemId);
    assert.equal(it.state, 'STAGED');
    assert.equal(it.carriedBy, null);
  }

  // Exactly 1 of the remaining 2 players is now the secret changeling, and NO leak in public state or logs!
  const newChangeling = findSecretChangeling(g.h, remaining);
  assert.notEqual(newChangeling, originalChangeling);
  for (const viewer of remaining) {
    const s = g.h.getSnapshot(viewer);
    assert.equal(s.haunt.fairy.changelingExposed, false);
    assert.equal(s.haunt.fairy.exposedChangelingId, null);
  }
  for (const entry of g.h.getRecentLog(50)) {
    assert.equal('changelingId' in entry, false);
    assert.equal('newChangelingId' in entry, false);
    assert.equal('exposedChangelingId' in entry, false);
  }

  // Remaining players can vote out the reassigned changeling and win!
  const voter = remaining.find((id) => id !== newChangeling);
  const voteRes = g.cmd(voter, 'voteChangeling', { targetId: newChangeling });
  assert.equal(voteRes.ok, true);
  assert.equal(voteRes.changelingExposed, true);
  assert.equal(voteRes.exposedChangelingId, newChangeling);

  g.walkTo(voter, 'spine');
  g.walkTo(newChangeling, 'mouth');
  assert.equal(g.cmd(voter, 'speakTrueName').ok, true);
  const w = g.cmd(voter, 'beginFairyWard');
  const b = g.cmd(newChangeling, 'beginFairyBanish');
  assert.equal(w.ok, true);
  assert.equal(b.ok, true);
  g.advance(1000);
  heartbeat(g, { [voter]: w.channelId, [newChangeling]: b.channelId });
  g.advance(1000);
  const fin = g.cmd(newChangeling, 'finishFairyBanish', { channelId: b.channelId });
  assert.equal(fin.ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot(voter).haunt.fairy.outcome, 'FAIRY_QUEEN_BANISHED');

  // Sub-case B: 2-player match where unexposed changeling expires -> converts cleanly to solo decoy path (winnable!)
  const g2 = fastForwardToR3({ players: ['p1', 'p2'], seed: 89, matchNonce: 2 });
  parkQueenAt(g2.h, 'hall');
  const ch2 = findSecretChangeling(g2.h, ['p1', 'p2']);
  const survivor2 = ch2 === 'p1' ? 'p2' : 'p1';
  assert.equal(g2.h.setConnected(ch2, false, g2.getNow()).ok, true);
  const exp2 = g2.h.expireSeat(ch2, g2.getNow());
  assert.equal(exp2.ok, true);
  assert.equal(g2.h.getPhase(), 'R3');
  const s2 = g2.h.getSnapshot(survivor2);
  assert.equal(s2.haunt.fairy.soloMode, true);
  assert.equal(s2.you.isChangeling, false);
  g2.walkTo(survivor2, 'corner-a');
  assert.equal(g2.cmd(survivor2, 'voteChangeling', { targetId: 'glamour-decoy' }).ok, true);
  g2.walkTo(survivor2, 'spine');
  assert.equal(g2.cmd(survivor2, 'speakTrueName').ok, true);
  g2.walkTo(survivor2, 'mouth');
  const b2 = g2.cmd(survivor2, 'beginFairyBanish');
  assert.equal(b2.ok, true);
  g2.advance(1000);
  heartbeat(g2, { [survivor2]: b2.channelId });
  g2.advance(1000);
  assert.equal(g2.cmd(survivor2, 'finishFairyBanish', { channelId: b2.channelId }).ok, true);
  assert.equal(g2.h.getPhase(), 'COMPLETE');

  // Sub-case C: 3-player match with 1 removed voter loses another seat -> eligibleVoters < 2 -> FAILED FAIRY_CIRCLE_BROKEN
  const g3 = fastForwardToR3({ players: ['p1', 'p2', 'p3'], seed: 90, matchNonce: 4 });
  parkQueenAt(g3.h, 'hall');
  const ch3 = findSecretChangeling(g3.h, ['p1', 'p2', 'p3']);
  const inn3 = ['p1', 'p2', 'p3'].filter((id) => id !== ch3);
  // inn3[0] votes wrong -> removed from circle (2 eligible remain: inn3[1] and ch3)
  assert.equal(g3.cmd(inn3[0], 'voteChangeling', { targetId: inn3[1] }).ok, true);
  assert.equal(g3.h.getPhase(), 'R3');
  // Now inn3[1] disconnects and expires -> only 1 eligible voter (ch3) + 1 removed voter (inn3[0]) -> FAIRY_CIRCLE_BROKEN!
  assert.equal(g3.h.setConnected(inn3[1], false, g3.getNow()).ok, true);
  const exp3 = g3.h.expireSeat(inn3[1], g3.getNow());
  assert.equal(exp3.ok, true);
  assert.equal(g3.h.getPhase(), 'FAILED');
  assert.equal(g3.h.getSnapshot(ch3).haunt.fairy.outcome, 'FAIRY_CIRCLE_BROKEN');

  // Sub-case D: non-changeling guest expiry produces identical event types to changeling guest expiry (zero inference leak)
  let checkedNonce = null;
  for (let n = 1; n <= 20; n += 1) {
    const probe = fastForwardToR3({ players: ['p1', 'p2', 'p3'], seed: 91, matchNonce: n });
    const chProbe = findSecretChangeling(probe.h, ['p1', 'p2', 'p3']);
    if (chProbe !== 'p1') {
      checkedNonce = n;
      break;
    }
  }
  assert.notEqual(checkedNonce, null, 'expected a nonce where a guest is changeling');
  const g4a = fastForwardToR3({ players: ['p1', 'p2', 'p3'], seed: 91, matchNonce: checkedNonce });
  const g4b = fastForwardToR3({ players: ['p1', 'p2', 'p3'], seed: 91, matchNonce: checkedNonce });
  const ch4 = findSecretChangeling(g4a.h, ['p1', 'p2', 'p3']);
  const guestNonChangeling = ['p2', 'p3'].find((id) => id !== ch4);
  const la = g4a.h.getLog().length;
  g4a.h.setConnected(ch4, false, g4a.getNow());
  g4a.h.expireSeat(ch4, g4a.getNow());
  const evA = g4a.h.getLog().slice(la).map((e) => e.type);

  const lb = g4b.h.getLog().length;
  g4b.h.setConnected(guestNonChangeling, false, g4b.getNow());
  g4b.h.expireSeat(guestNonChangeling, g4b.getNow());
  const evB = g4b.h.getLog().slice(lb).map((e) => e.type);
  assert.deepEqual(evA, evB);
  assert.ok(evA.includes('seat-expired'));
  assert.equal(evA.includes('changeling-reassigned'), false);
});

// Run each ordering from the same checkpoint, including private assignments and replay state.
function expireBothOrders(g, ids, delay = 0) {
  const before = g.h.checkpoint();
  g.setNow(g.getNow() + delay);
  const result = g.h.expireSeats(ids, g.getNow());
  const after = g.h.checkpoint();
  g.h.restore(before);
  assert.deepEqual(g.h.expireSeats(ids.slice().reverse(), g.getNow()), result);
  assert.deepEqual(g.h.checkpoint(), after);
  return result;
}

test('batch expiry gives the final eligible survivor the solo path before judging the circle', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'] });
  parkQueenAt(g.h, 'hall');
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: 'p2' }).removedFromCircle, true);
  const owners = ['p1', 'p2'].map((id) => g.h.getSnapshot(id).you);
  for (const owner of owners) g.h.setConnected(owner.id, false, g.getNow());
  const frozen = g.h.getNow();
  assert.deepEqual(expireBothOrders(g, ['p2', 'p3', 'p1', 'missing', 'p1'], F.DISCONNECT_GRACE_MS),
    { ok: true, expired: true, promotedHost: 'p3', hostResumed: true });
  assert.equal(g.h.getNow(), frozen);
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.h.getCampaign().hostActorId, 'p3');
  const s = g.h.getSnapshot('p3');
  assert.equal(s.round.state, 'R3');
  assert.equal(s.haunt.fairy.soloMode, true);
  assert.equal(s.you.isChangeling, false);
  assert.deepEqual(s.haunt.fairy.removedVoterIds, []);
  assert.deepEqual(g.h.getLog().filter((e) => e.type === 'seat-expired').map((e) => e.remainingPlayers), [1, 1]);
  assert.deepEqual(g.h.getLog().filter((e) => e.type === 'host-promoted').map((e) => e.newHost), ['p3']);
  for (const owner of owners) {
    assert.ok(owner.inventory.length);
    for (const id of owner.inventory) {
      const item = s.items.find((it) => it.id === id);
      assert.deepEqual([item.state, item.nodeId, item.carriedBy], ['STAGED', owner.nodeId, null]);
    }
  }
  g.walkTo('p3', F.DECOY_NODE);
  assert.equal(g.cmd('p3', 'voteChangeling', { targetId: F.DECOY_TARGET_ID }).correct, true);
  g.walkTo('p3', F.TRUE_NAME_NODE);
  assert.equal(g.cmd('p3', 'speakTrueName').ok, true);
  g.walkTo('p3', F.BANISH_NODE);
  const { channelId } = g.cmd('p3', 'beginFairyBanish');
  g.advance(1000);
  heartbeat(g, { p3: channelId });
  g.advance(1000);
  assert.equal(g.cmd('p3', 'finishFairyBanish', { channelId }).completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('batch expiry privately reassigns only a departing Changeling, once, among retained voters', () => {
  const views = [];
  for (const matchNonce of [1, 2]) {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const g = fastForwardToR3({ players, matchNonce });
    const original = findSecretChangeling(g.h, players);
    assert.equal(original, matchNonce === 1 ? 'p1' : 'p4');
    assert.equal(g.cmd('p3', 'voteChangeling', { targetId: 'p5' }).removedFromCircle, true);
    for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
    const result = expireBothOrders(g, ['p1', 'p2']);
    const role = findSecretChangeling(g.h, ['p3', 'p4', 'p5']);
    assert.notEqual(role, 'p3');
    if (original === 'p4') assert.equal(role, original);
    assert.equal(g.h.checkpoint().boss.changelingReassignCount, original === 'p1' ? 1 : 0);
    const spectator = g.h.getSnapshot(null);
    assert.equal(spectator.haunt.fairy.exposedChangelingId, null);
    assert.deepEqual(spectator.haunt.fairy.removedVoterIds, ['p3']);
    views.push({ result, spectator, nonVoter: g.h.getSnapshot('p3'), log: g.h.getLog(), recent: g.h.getRecentLog() });
    assert.equal(g.cmd('p3', 'voteChangeling', { targetId: role }).error.code, 'VOTER_REMOVED');
    assert.equal(g.cmd(role === 'p4' ? 'p5' : 'p4', 'voteChangeling', { targetId: role }).correct, true);
  }
  assert.deepEqual(views[0], views[1]);
});

test('batch expiry freezes surviving ritual leases and resets overlap only when a holder departs', () => {
  for (const ward of ['p1', 'p3']) {
    const players = ['p1', 'p2', 'p3', 'p4'];
    const g = fastForwardToR3({ players, matchNonce: 1 });
    parkQueenAt(g.h, 'corner-a');
    assert.equal(g.cmd('p3', 'voteChangeling', { targetId: 'p1' }).correct, true);
    g.walkTo(ward, F.WARD_NODE);
    g.walkTo('p4', F.BANISH_NODE);
    assert.equal(g.cmd(ward, 'speakTrueName').ok, true);
    const w = g.cmd(ward, 'beginFairyWard');
    const b = g.cmd('p4', 'beginFairyBanish');
    g.advance(1000);
    heartbeat(g, { [ward]: w.channelId, p4: b.channelId });
    assert.equal(overlap(g), 1000);
    const lease = currentHold(g, 'p4').leaseExpiresAt;
    for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
    expireBothOrders(g, ['p1', 'p2'], 600001);
    const status = g.h.getSnapshot('p4').haunt.fairy;
    assert.equal(status.exposedChangelingId, 'p1');
    assert.equal(status.dualWardBanishMs, ward === 'p1' ? 0 : 1000);
    assert.equal(currentHold(g, 'p4').leaseExpiresAt, lease);
    if (ward === 'p1') {
      assert.equal(status.wardHolderId, null);
      assert.equal(g.cmd('p4', 'finishFairyBanish', { channelId: b.channelId }).error.code, 'NEED_WARD_AND_BANISH');
      g.walkTo('p3', F.WARD_NODE);
      const replacement = g.cmd('p3', 'beginFairyWard');
      assert.equal(g.cmd('p3', 'holdAck', { channelId: w.channelId }).error.code, 'STALE_CHANNEL');
      g.advance(1000);
      heartbeat(g, { p3: replacement.channelId, p4: b.channelId });
    } else {
      assert.equal(currentHold(g, 'p3').id, w.channelId);
    }
    g.advance(1000);
    assert.equal(g.cmd('p4', 'finishFairyBanish', { channelId: b.channelId }).completed, true);
  }
});

test('batch expiry on an active clock keeps the exact 1500 ms lease boundary', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = fastForwardToR3({ players });
  parkQueenAt(g.h, 'corner-a');
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId: findSecretChangeling(g.h, players) }).correct, true);
  g.walkTo('p1', F.WARD_NODE);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  g.walkTo('p2', F.BANISH_NODE);
  const channels = startHolds(g);
  for (const id of ['p3', 'p4']) g.h.setConnected(id, false, g.getNow());
  const start = g.h.getNow();
  g.advance(F.HOLD_LEASE_MS - 1);
  assert.equal(overlap(g), 1499);
  expireBothOrders(g, ['p3', 'p4'], 1);
  assert.equal(g.h.getNow(), start + 1500);
  assert.equal(overlap(g), 0);
  assert.deepEqual(g.h.getSnapshot('p1').haunt.holds, []);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: channels.p2 }).error.code, 'NO_ACTIVE_HOLD');
});

test('batch expiry drops both ends of frozen revives and attacks without disturbing retained pairs', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] });
  parkQueenAt(g.h, 'mouth');
  const cp = g.h.checkpoint();
  for (const p of cp.players) {
    p.nodeId = 'hall';
    if (['p2', 'p3', 'p5'].includes(p.id)) Object.assign(p, { hp: 0, downed: true });
  }
  cp.attacks = ['p1', 'p4'].map((targetId) => ({
    id: 'lure-' + targetId, kind: 'queen-glamour-lure', creatureId: 'fairy-queen',
    targetId, hitAt: cp.vt + 6000, gen: cp.stopGeneration,
  }));
  g.h.restore(cp);
  for (const [id, targetId] of [['p1', 'p3'], ['p4', 'p2'], ['p6', 'p5']]) {
    assert.equal(g.cmd(id, 'revive', { targetId }).ok, true);
  }
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  expireBothOrders(g, ['p1', 'p2'], F.REVIVE_MS);
  const view = g.h.getSnapshot('p4').haunt;
  assert.deepEqual(view.revives.map((r) => [r.reviverId, r.targetId]), [['p6', 'p5']]);
  assert.deepEqual(view.attacks.map((a) => a.targetId), ['p4']);
  g.advance(F.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p5').you.hp, F.REVIVE_HP);
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
});

test('batch expiry updates the stopped campaign and decides the final circle only on resume', () => {
  for (const exposed of [false, true]) {
    const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'], matchNonce: 1 });
    if (exposed) assert.equal(g.cmd('p2', 'voteChangeling', { targetId: 'p1' }).correct, true);
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
    expireBothOrders(g, ['p1', 'p2']);
    assert.equal(g.h.getPhase(), 'STOPPED');
    assert.equal(g.h.checkpoint().preStopCamp.hostActorId, 'p3');
    g.h.restore(g.h.checkpoint());
    assert.equal(g.cmd('p3', 'resume').ok, true);
    assert.equal(g.h.getCampaign().hostActorId, 'p3');
    const status = g.h.getSnapshot('p3').haunt.fairy;
    assert.equal(status.soloMode, !exposed);
    assert.equal(status.outcome, exposed ? F.CIRCLE_BROKEN_OUTCOME : null);
    assert.equal(g.h.getPhase(), exposed ? 'FAILED' : 'R3');
    assert.equal(g.h.getLog().filter((e) => e.type === 'failed').length, Number(exposed));
    if (!exposed) {
      g.walkTo('p3', F.DECOY_NODE);
      assert.equal(g.cmd('p3', 'voteChangeling', { targetId: F.DECOY_TARGET_ID }).correct, true);
    }
  }
});

test('batch expiry keeps a disconnected successor frozen and never promotes a departing seat', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3'] });
  for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  const frozen = g.h.getNow();
  assert.deepEqual(expireBothOrders(g, ['p2', 'p1'], F.DISCONNECT_GRACE_MS),
    { ok: true, expired: true, promotedHost: 'p3', hostResumed: false });
  assert.equal(g.h.isHostPaused(), true);
  g.advance(1000);
  assert.equal(g.h.getNow(), frozen);
  assert.equal(g.h.setConnected('p3', true, g.getNow()).ok, true);
  g.advance(10);
  assert.equal(g.h.getNow(), frozen + 10);
  assert.deepEqual(g.h.expireSeats(['p3', 'p2', 'missing'], g.getNow()), { ok: false, expired: false });
  assert.equal(g.h.getPhase(), 'R1');
});

test('host pause defers the circle decision for split and batch guest expiry across stop and restore', () => {
  for (const mode of ['batch', 'split', 'restore', 'stop', 'thaw-early']) {
    const players = ['p1', 'p2', 'p3'];
    const g = fastForwardToR3({ players });
    const secret = findSecretChangeling(g.h, players);
    const wrongTarget = players.find((id) => id !== secret && id !== 'p2');
    assert.equal(g.cmd('p2', 'voteChangeling', { targetId: wrongTarget }).removedFromCircle, true);
    for (const id of players) g.h.setConnected(id, false, g.getNow());
    g.advance(F.DISCONNECT_GRACE_MS);
    if (mode === 'batch') {
      assert.equal(g.h.expireSeats(['p3', 'p2'], g.getNow()).ok, true);
    } else {
      assert.equal(g.h.expireSeat('p3', g.getNow()).ok, true);
      assert.equal(g.h.getPhase(), 'R3');
      if (mode === 'stop') assert.equal(g.h.forceAllStop('p1', g.getNow()).ok, true);
      if (mode !== 'split') g.h.restore(JSON.stringify(g.h.checkpoint()));
      if (mode === 'thaw-early') {
        assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
        assert.equal(g.h.getPhase(), 'FAILED');
        assert.equal(g.h.getSnapshot('p1').haunt.fairy.outcome, F.CIRCLE_BROKEN_OUTCOME);
        continue;
      }
      if (mode === 'stop') {
        assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
        assert.equal(g.h.getPhase(), 'STOPPED');
      }
      assert.equal(g.h.expireSeat('p2', g.getNow()).ok, true);
    }
    if (mode === 'stop') assert.equal(g.cmd('p1', 'resume').ok, true);
    else assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
    assert.equal(g.h.getPhase(), 'R3', mode);
    assert.equal(g.h.getSnapshot('p1').haunt.fairy.soloMode, true, mode);
    assert.equal(g.h.getLog().some((e) => e.type === 'failed'), false, mode);
  }
});

test('batch expiry judges the final empty roster on a grace tie and preserves earlier losses', () => {
  for (const late of [0, 1]) {
    const g = setupPrepAndStartR1({ pauseOnHostDisconnect: false });
    for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
    assert.deepEqual(expireBothOrders(g, ['p1', 'p2'], F.DISCONNECT_GRACE_MS + late),
      { ok: true, expired: true, promotedHost: null, hostResumed: false });
    assert.equal(g.h.getHost(), null);
    assert.deepEqual(g.h.getSnapshot(null).players, []);
    assert.equal(g.h.getPhase(), late ? 'FAILED' : 'R1');
    assert.equal(g.h.getLog().filter((e) => e.type === 'failed').length, late);
    assert.equal(g.h.getLog().some((e) => e.type === 'host-promoted'), false);
  }
});

test('the empty party consumes wall time while virtual time stays frozen before and after restore', () => {
  for (const pauseOnHostDisconnect of [false, true]) {
    const g = setupPrepAndStartR1({ players: ['p1'], pauseOnHostDisconnect });
    g.h.setConnected('p1', false, g.getNow());
    g.setNow(g.getNow() + F.DISCONNECT_GRACE_MS);
    assert.equal(g.h.expireSeat('p1', g.getNow()).ok, true);
    const frozen = g.h.getNow();
    const saved = g.h.checkpoint();
    for (const restore of [false, true]) {
      if (restore) g.h.restore(JSON.stringify(saved));
      g.advance(60_000);
      assert.equal(g.h.getNow(), frozen);
      assert.equal(g.h.getPhase(), 'R1');
      assert.equal(g.h.checkpoint().lastReal, g.getNow());
    }
  }
});

test('single-seat expiry preserves its return value, prep and the host clock', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.h.setConnected('p1', false, g.getNow());
  const before = g.h.checkpoint();
  const due = g.getNow() + 500;
  const single = g.h.expireSeat('p1', due);
  const after = g.h.checkpoint();
  assert.deepEqual(single, { ok: true, expired: true, promotedHost: 'p2', hostResumed: true });
  assert.equal(after.lastReal, due);
  assert.equal(after.camp.phase, 'PREP');
  assert.equal(after.opts.matchNonce, before.opts.matchNonce);
  g.h.restore(before);
  assert.deepEqual(g.h.expireSeats(['p1'], due), single);
  assert.deepEqual(g.h.checkpoint(), after);
  assert.deepEqual(g.h.expireSeat('p1', due), { ok: false, expired: false });
});

// --------------------------------------------------------------------------- 16
test('16. commandId idempotency returns replayed:true with identical payload and no double side effects', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'spine');
  g.walkTo('p1', 'spine');

  const rawCmd = {
    type: 'hitFairy',
    itemId: 'cold-iron-nail',
    commandId: 'idem-hit-1',
    stopGeneration: g.h.getStopGeneration(),
  };
  const r1 = g.h.dispatch('p1', rawCmd, g.getNow());
  assert.equal(r1.ok, true);
  assert.equal(r1.hp, 160);
  assert.equal(r1.replayed, undefined);

  const r2 = g.h.dispatch('p1', rawCmd, g.getNow());
  assert.equal(r2.ok, true);
  assert.equal(r2.replayed, true);
  assert.equal(r2.hp, 160);
  assert.equal(g.h.getSnapshot('p1').haunt.fairy.hp, 160);
});

// --------------------------------------------------------------------------- 17
test('17. Seeded determinism (identical runs produce identical snapshot/log hashes) and zero Date.now / Math.random in source', () => {
  const src = fs.readFileSync(path.join(__dirname, 'fairy-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\b/.test(src), false, 'fairy-haunt.js must not use Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'fairy-haunt.js must not use Math.random');

  function runFull() {
    const g = fastForwardToR3({ players: ['p1', 'p2'], seed: 2026, matchNonce: 11, startAt: 5000 });
    parkQueenAt(g.h, 'corner-a');
    const ch = findSecretChangeling(g.h, ['p1', 'p2']);
    g.cmd('p1', 'voteChangeling', { targetId: ch });
    g.walkTo('p1', 'spine');
    g.walkTo('p2', 'mouth');
    g.cmd('p1', 'speakTrueName');
    const w = g.cmd('p1', 'beginFairyWard');
    const b = g.cmd('p2', 'beginFairyBanish');
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: w.channelId });
    g.cmd('p2', 'holdAck', { channelId: b.channelId });
    g.advance(1000);
    g.cmd('p2', 'finishFairyBanish', { channelId: b.channelId });
    return {
      snapHash: hash(g.h.getSnapshot('p1')),
      logHash: hash(g.h.getLog()),
    };
  }

  const run1 = runFull();
  const run2 = runFull();
  assert.equal(run1.snapHash, run2.snapHash);
  assert.equal(run1.logHash, run2.logHash);
});

// --------------------------------------------------------------------------- 18
test('18. Mid-banish checkpoint & restore preserves secret changeling, dualWardBanishMs, active holds, and completes banishment', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3'], seed: 314, matchNonce: 9 });
  parkQueenAt(g.h, 'corner-a');

  const ch = findSecretChangeling(g.h, ['p1', 'p2', 'p3']);
  const innocents = ['p1', 'p2', 'p3'].filter((id) => id !== ch);

  // Have one innocent make a wrong vote so removedVoters is non-empty on checkpoint!
  assert.equal(g.cmd(innocents[0], 'voteChangeling', { targetId: innocents[1] }).ok, true);
  assert.equal(g.cmd(innocents[1], 'voteChangeling', { targetId: ch }).ok, true);

  g.walkTo(innocents[1], 'spine');
  g.walkTo(ch, 'mouth');
  assert.equal(g.cmd(innocents[1], 'speakTrueName').ok, true);

  const w = g.cmd(innocents[1], 'beginFairyWard');
  const b = g.cmd(ch, 'beginFairyBanish');
  assert.equal(w.ok, true);
  assert.equal(b.ok, true);

  // Advance halfway (1000ms), ack both holds, then checkpoint to JSON string
  g.advance(1000);
  assert.equal(g.h.getSnapshot(innocents[1]).haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(g.cmd(innocents[1], 'holdAck', { channelId: w.channelId }).ok, true);
  assert.equal(g.cmd(ch, 'holdAck', { channelId: b.channelId }).ok, true);

  const serialized = JSON.stringify(g.h.checkpoint());

  // Restore into a brand-new haunt instance
  const restored = F.createFairyHaunt({ roomId: 'minotaur-room-a', checkpoint: serialized });
  const rSnap = restored.getSnapshot(innocents[1]);
  assert.equal(rSnap.haunt.phase, 'R3');
  assert.equal(rSnap.haunt.fairy.changelingExposed, true);
  assert.equal(rSnap.haunt.fairy.exposedChangelingId, ch);
  assert.deepEqual(rSnap.haunt.fairy.removedVoterIds, [innocents[0]]);
  assert.equal(rSnap.haunt.fairy.trueNameSpoken, true);
  assert.equal(rSnap.haunt.fairy.wardHolderId, innocents[1]);
  assert.equal(rSnap.haunt.fairy.banishHolderId, ch);
  assert.equal(rSnap.haunt.fairy.dualWardBanishMs, 1000);
  assert.equal(restored.getSnapshot(innocents[0]).you.removedFromCircle, true);
  assert.equal(restored.getSnapshot(ch).you.isChangeling, true);

  // Finish remaining 1000ms on restored instance and complete banishment!
  const endReal = g.getNow() + 1000;
  restored.advanceTo(endReal);
  assert.equal(restored.getSnapshot(ch).haunt.fairy.dualWardBanishMs, 2000);
  const fin = restored.dispatch(ch, {
    type: 'finishFairyBanish',
    channelId: b.channelId,
    commandId: 'restored-fin-1',
    stopGeneration: restored.getStopGeneration(),
  }, endReal);
  assert.equal(fin.ok, true);
  assert.equal(fin.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(restored.getPhase(), 'COMPLETE');
});

test('one seat can lead only one revive or objective hold at a time', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = fastForwardToR3({ players });
  const node = 'spine';
  parkQueenAt(g.h, 'corner-a');
  for (const id of players) g.walkTo(id, node);
  const targetId = findSecretChangeling(g.h, players);
  assert.equal(g.cmd('p1', 'voteChangeling', { targetId }).ok, true);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  const cp = g.h.checkpoint();
  for (const p of cp.players.filter((p) => p.id === 'p3' || p.id === 'p4')) {
    Object.assign(p, { hp: 0, downed: true });
  }
  g.h.restore(cp);

  const revive = (actor, targetId) => g.cmd(actor, 'revive', { targetId });
  const beginHold = () => g.cmd('p1', 'beginFairyWard');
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

  g.advance(F.HOLD_LEASE_MS);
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
  parkQueenAt(g.h, 'mouth');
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
