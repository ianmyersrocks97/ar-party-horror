'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Q = require('./queen-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = Q.createQueenHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt }, opts));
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
  cp.nextQueenWebAt = cp.vt + 60000;
  h.restore(cp);
}

function setupPrepAndStartR1(opts = {}) {
  const g = makeHarness(opts);
  const players = opts.players || ['p1', 'p2'];
  assert.equal(g.h.getPhase(), 'LOBBY');
  if (players.includes('p2')) {
    assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  }
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.h.getPhase(), 'PREP');

  // Cannot start before >= 2 staged items are picked up
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  // p1 picks up web-cutter at hall, then holy-water at corner-a
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'web-cutter' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'holy-water' }).ok, true);

  if (players.includes('p2')) {
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'zamzam-water' }).ok, true);
    assert.equal(g.h.getSnapshot('p1').haunt.prep.found, 3);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  } else if (opts.soloPickupZamzam !== false) {
    g.walkTo('p1', 'corner-b');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'zamzam-water' }).ok, true);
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
    // Dodge any incoming web-reel so scripted clear is deterministic
    const incoming = snap.haunt.attacks.find((a) => a.targetId === fighterId);
    if (incoming) {
      g.cmd(fighterId, 'sidestep');
    }
    if (snap.you.webbed) {
      const cut = g.cmd(fighterId, 'cutWeb');
      if (!cut.ok) g.advance(Q.SOLO_STRUGGLE_MS);
    }
    const fresh = g.h.getSnapshot(fighterId).haunt.enemies.find((e) => e.id === target.id);
    if (!fresh || !fresh.alive) continue;
    g.walkTo(fighterId, fresh.nodeId);
    const res = g.cmd(fighterId, 'strike', { targetId: fresh.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(Q.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${fresh.id} failed: ${JSON.stringify(res)}`);
    if (!res.dead) {
      g.advance(Q.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
}

function completeSealHold(g, pid, startFields = {}) {
  const started = g.cmd(pid, 'beginSeal', startFields);
  assert.equal(started.ok, true, `beginSeal failed: ${JSON.stringify(started)}`);
  const { channelId } = started;
  // 5000ms hold with 1500ms lease -> heartbeat every 1000ms (4 heartbeats + final 1000ms)
  for (let i = 0; i < 4; i += 1) {
    g.advance(1000);
    const ack = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(ack.ok, true, `holdAck #${i + 1} failed: ${JSON.stringify(ack)}`);
  }
  g.advance(1000);
  const finished = g.cmd(pid, 'finishSeal', { channelId });
  assert.equal(finished.ok, true, `finishSeal failed: ${JSON.stringify(finished)}`);
  return finished;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  for (let w = 0; w < Q.R2_WAVES; w += 1) {
    parkQueenAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function playTwoPlayerWin(order, roomId = 'minotaur-room-a', seed = 42) {
  const g = setupPrepAndStartR1({ roomId, seed, players: ['p1', 'p2'] });

  // R1: 3 Spiderlings spawn and patrol; clear all 3 with strike
  const r1Snap = g.h.getSnapshot('p1');
  assert.equal(r1Snap.scenarioId, 'H3-01.the-queen');
  assert.equal(r1Snap.queen.species, 'queen');
  assert.deepEqual(r1Snap.creature, r1Snap.queen);
  assert.equal(r1Snap.haunt.enemies.length, Q.R1_SPIDERLING_COUNT);
  assert.ok(r1Snap.haunt.enemies.every((e) => e.kind === 'spiderling' && e.alive));

  // Park Queen away and verify Spiderling patrol occurs deterministically
  parkQueenAt(g.h, 'mouth');
  g.advance(Q.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'spiderlings should patrol deterministically');

  // Clear all 3 Spiderlings -> BREATHER_1
  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // BREATHER_1: guest cannot skip; host skips to enter R2
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  // R2: hitQueen stun (50 dmg within 5s -> 2s stun)
  const qNode = g.h.getSnapshot('p1').queen.nodeId;
  g.walkTo('p1', qNode);
  const h1 = g.cmd('p1', 'hitQueen', { amount: 25 });
  assert.equal(h1.ok, true);
  assert.equal(h1.stunned, false);
  const h2 = g.cmd('p1', 'hitQueen', { amount: 25 });
  assert.equal(h2.ok, true);
  assert.equal(h2.stunned, true);
  assert.equal(h2.queenState, 'Stunned');
  g.advance(Q.QUEEN_STUN_MS);
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stunned');

  // R2: clear 2 Brood Waves x 3 Broodlings
  for (let w = 1; w <= Q.R2_WAVES; w += 1) {
    assert.equal(g.h.getSnapshot('p1').haunt.wave.index, w);
    assert.equal(g.h.getSnapshot('p1').haunt.wave.total, Q.R2_WAVES);
    parkQueenAt(g.h, 'corner-a');
    assert.equal(g.h.getSnapshot('p1').haunt.enemies.length, Q.BROODLINGS_PER_WAVE);
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');

  // BREATHER_2: advance via 45s timer into R3
  const vtBreather = g.h.getNow();
  g.advance(Q.BREATHER_MS - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow(), vtBreather, 'play clock frozen during breather');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R3');

  // R3: Vent Seal finale — seal BOTH mouth (Vent) and tribute-door (Door)
  parkQueenAt(g.h, 'corner-a');
  if (order === 'vent-then-door') {
    g.walkTo('p1', Q.VENT_NODE);
    const ventRes = completeSealHold(g, 'p1', { anchorNodeId: Q.VENT_NODE, itemId: 'holy-water' });
    assert.equal(ventRes.ventSealed, true);
    assert.equal(ventRes.doorSealed, false);
    assert.equal(ventRes.sanity, Q.PLAYER_SANITY - 10);
    assert.equal(ventRes.usesRemaining, 1);
    assert.equal(g.h.getPhase(), 'R3');

    parkQueenAt(g.h, 'corner-a');
    g.walkTo('p2', Q.DOOR_NODE);
    const doorRes = completeSealHold(g, 'p2', { anchorNodeId: Q.DOOR_NODE, itemId: 'zamzam-water' });
    assert.equal(doorRes.ventSealed, true);
    assert.equal(doorRes.doorSealed, true);
    assert.equal(doorRes.sanity, Q.PLAYER_SANITY - 10);
    assert.equal(doorRes.usesRemaining, 1);
  } else {
    // Simultaneous sealing across both anchors (p2 at door, p1 at vent)
    g.walkTo('p2', Q.DOOR_NODE);
    g.walkTo('p1', Q.VENT_NODE);
    const sDoor = g.cmd('p2', 'beginSeal'); // defaults anchorNodeId to p2's node (tribute-door)
    const sVent = g.cmd('p1', 'beginSeal'); // defaults anchorNodeId to p1's node (mouth)
    assert.equal(sDoor.ok, true);
    assert.equal(sVent.ok, true);
    assert.equal(sDoor.slot, 'door');
    assert.equal(sVent.slot, 'vent');
    assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 2);

    for (let i = 0; i < 4; i += 1) {
      g.advance(1000);
      assert.equal(g.cmd('p2', 'holdAck', { channelId: sDoor.channelId }).ok, true);
      assert.equal(g.cmd('p1', 'holdAck', { channelId: sVent.channelId }).ok, true);
    }
    g.advance(1000);
    const fDoor = g.cmd('p2', 'finishSeal', { channelId: sDoor.channelId });
    assert.equal(fDoor.ok, true);
    assert.equal(g.h.getPhase(), 'R3');
    const fVent = g.cmd('p1', 'finishSeal', { channelId: sVent.channelId });
    assert.equal(fVent.ok, true);
  }

  assert.equal(g.h.getPhase(), 'COMPLETE');
  const finalSnap = g.h.getSnapshot('p1');
  assert.equal(finalSnap.scenarioId, 'H3-01.the-queen');
  assert.equal(finalSnap.round.state, 'COMPLETE');
  assert.equal(finalSnap.round.complete, true);
  assert.equal(finalSnap.haunt.seals.vent.nodeId, 'mouth');
  assert.equal(finalSnap.haunt.seals.vent.sealed, true);
  assert.equal(finalSnap.haunt.seals.door.nodeId, 'tribute-door');
  assert.equal(finalSnap.haunt.seals.door.sealed, true);
  assert.equal(finalSnap.haunt.seals.outcome, 'QUEEN_VENT_SEALED');
  assert.equal(g.h.getCampaign().completedRounds.length, 3);
  assert.deepEqual(
    g.phaseOrder(g.h.getLog()),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE'],
  );
  return g;
}

// ---------------------------------------------------------------- 1. Purity, constants & exports parity
test('purity and exports parity: zero Date.now/Math.random, exact ward config constants and API surface', () => {
  const src = fs.readFileSync(path.join(__dirname, 'queen-haunt.js'), 'utf8');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'queen-haunt.js must not call Date.now()');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'queen-haunt.js must not call Math.random()');

  assert.equal(Q.createHaunt, Q.createQueenHaunt);
  assert.equal(Q.SCENARIO_ID, 'H3-01.the-queen');
  assert.equal(Q.VENT_NODE, 'mouth');
  assert.equal(Q.DOOR_NODE, 'tribute-door');
  assert.equal(Q.SEAL_DURATION_MS, 5000);
  assert.equal(Q.HOLD_LEASE_MS, 1500);
  assert.equal(Q.SEAL_OUTCOME, 'QUEEN_VENT_SEALED');

  const h = Q.createQueenHaunt({ roomId: 'minotaur-room-a', seed: 1 });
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

// ---------------------------------------------------------------- 2 & 3. Full 2-player win paths across both rooms
test('full 2-player multi-round win path (Vent -> Door) on minotaur-room-a', () => {
  playTwoPlayerWin('vent-then-door', 'minotaur-room-a', 42);
});

test('full 2-player multi-round win path (simultaneous Door + Vent) on minotaur-room-b', () => {
  playTwoPlayerWin('simultaneous', 'minotaur-room-b', 77);
});

// ---------------------------------------------------------------- 4. Solo non-soft-lock win path
test('solo 1-player win path: solo auto-struggle prevents web soft-lock and single player seals both anchors', () => {
  // Solo player picks up web-cutter + holy-water ONLY (2 uses, 20s cooldown) to also prove 1 water is enough
  const g = setupPrepAndStartR1({ roomId: 'minotaur-room-a', seed: 19, players: ['p1'], soloPickupZamzam: false });
  parkQueenAt(g.h, 'mouth');

  // Drop web-cutter temporarily to verify solo auto-struggle after 8000ms
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'web-cutter' }).ok, true);
  const sp = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', sp.nodeId);

  // Wait for spiderling web-reel to hit solo p1
  let webbed = false;
  for (let i = 0; i < 60 && !webbed; i += 1) {
    g.advance(250);
    webbed = g.h.getSnapshot('p1').you.webbed;
  }
  assert.equal(webbed, true, 'solo player must be webbed by unanswered web-reel');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_WEBBED');

  // Still webbed at SOLO_STRUGGLE_MS - 1, auto-freed at SOLO_STRUGGLE_MS
  const rem = g.h.getSnapshot('p1').you.struggleRemainingMs;
  assert.ok(rem > 0 && rem <= Q.SOLO_STRUGGLE_MS);
  g.advance(rem - 1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, false, 'solo auto-struggle must free player after 8000ms');

  // Finish R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3
  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  for (let w = 0; w < Q.R2_WAVES; w += 1) {
    parkQueenAt(g.h, 'corner-a');
    clearActiveEnemies(g, 'p1');
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  // Solo player seals Vent using Holy Water (use 1 of 2), hits 20s cooldown, waits, seals Door (use 2 of 2)
  parkQueenAt(g.h, 'corner-a');
  g.walkTo('p1', Q.VENT_NODE);
  completeSealHold(g, 'p1', { anchorNodeId: Q.VENT_NODE });
  assert.equal(g.h.getSnapshot('p1').haunt.seals.vent.sealed, true);

  g.walkTo('p1', Q.DOOR_NODE);
  assert.equal(g.cmd('p1', 'beginSeal', { anchorNodeId: Q.DOOR_NODE }).error.code, 'ITEM_ON_COOLDOWN');
  parkQueenAt(g.h, 'corner-a');
  g.advance(Q.WARD_CONFIG.items.D02.cooldownMs);
  parkQueenAt(g.h, 'corner-a');
  completeSealHold(g, 'p1', { anchorNodeId: Q.DOOR_NODE });

  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getSnapshot('p1').haunt.seals.outcome, 'QUEEN_VENT_SEALED');
});

// ---------------------------------------------------------------- 5. Party wipe -> FAILED
test('lose path: party wipe transitions campaign to FAILED', () => {
  const g = setupPrepAndStartR1({ seed: 9, players: ['p1', 'p2'] });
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

// ---------------------------------------------------------------- 6. Web-Reel + sidestep + thawTouch + cutWeb + breather clear
test('web-reel telegraph/sidestep, teammate thawTouch rescue (and cancellations), cutWeb self-free, and breather clears webbed', () => {
  const g = setupPrepAndStartR1({ seed: 5, players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  const sp = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', sp.nodeId);
  g.walkTo('p2', sp.nodeId);

  // 1) Wait for web-reel telegraph and sidestep at LAST_MOMENT (>= 500ms)
  let atk1 = null;
  for (let i = 0; i < 60 && !atk1; i += 1) {
    g.advance(250);
    atk1 = g.h.getSnapshot('p1').haunt.attacks[0] || null;
  }
  assert.ok(atk1, 'spiderling must launch a web-reel telegraph');
  assert.equal(atk1.kind, 'spiderling-web-reel');
  assert.equal(atk1.webReel, true);

  const hpBefore = g.h.getSnapshot(atk1.targetId).you.hp;
  g.advance(600);
  const dodge = g.cmd(atk1.targetId, 'sidestep');
  assert.equal(dodge.ok, true);
  assert.equal(dodge.timing, 'LAST_MOMENT');
  assert.equal(g.h.getSnapshot(atk1.targetId).you.hp, hpBefore);
  assert.equal(g.h.getSnapshot(atk1.targetId).you.webbed, false);

  // 2) Wait for next web-reel and take the TOO_LATE hit -> 10 damage + webbed: true
  parkQueenAt(g.h, 'mouth');
  let atk2 = null;
  for (let i = 0; i < 60 && !atk2; i += 1) {
    g.advance(250);
    atk2 = g.h.getSnapshot('p1').haunt.attacks[0] || null;
  }
  assert.ok(atk2);
  const victimId = atk2.targetId;
  const helperId = victimId === 'p1' ? 'p2' : 'p1';
  const hpVictim0 = g.h.getSnapshot(victimId).you.hp;
  g.advance(Q.WEB_TELEGRAPH_MS + 100);
  const vSnap = g.h.getSnapshot(victimId);
  assert.equal(vSnap.you.hp, hpVictim0 - Q.WEB_REEL_DAMAGE);
  assert.equal(vSnap.you.webbed, true);

  // Webbed player cannot move or thaw self
  assert.equal(g.cmd(victimId, 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_WEBBED');
  assert.equal(g.cmd(victimId, 'thawTouch', { targetId: victimId }).error.code, 'PLAYER_WEBBED');

  // 3) Teammate starts thawTouch -> cancelled on move -> restarted -> completes after 2000ms
  g.walkTo(helperId, vSnap.you.nodeId);
  const th1 = g.cmd(helperId, 'thawTouch', { targetId: victimId });
  assert.equal(th1.ok, true);
  assert.equal(g.h.getSnapshot(helperId).haunt.thaws.length, 1);

  // Helper moves away -> cancels thawTouch
  const neighbor = g.h.getGraph().get(vSnap.you.nodeId).connections.find((n) => !g.h.getGraph().get(n).forbidden);
  assert.equal(g.cmd(helperId, 'move', { toNodeId: neighbor }).ok, true);
  assert.equal(g.h.getSnapshot(helperId).haunt.thaws.length, 0);
  assert.equal(g.h.getSnapshot(victimId).you.webbed, true);

  // Walk back, restart thawTouch, cancel via cancelThaw, then restart and complete after 2000ms
  g.walkTo(helperId, vSnap.you.nodeId);
  assert.equal(g.cmd(helperId, 'thawTouch', { targetId: victimId }).ok, true);
  assert.equal(g.cmd(helperId, 'cancelThaw').ok, true);
  assert.equal(g.h.getSnapshot(helperId).haunt.thaws.length, 0);

  assert.equal(g.cmd(helperId, 'thawTouch', { targetId: victimId }).ok, true);
  g.advance(Q.THAW_TOUCH_MS - 1);
  assert.equal(g.h.getSnapshot(victimId).you.webbed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot(victimId).you.webbed, false, 'thawTouch must free target after 2000ms');
  assert.equal(g.h.getSnapshot(helperId).haunt.thaws.length, 0);

  // 4) cutWeb self-free with web-cutter consumes 1 charge (3 -> 2)
  const cpWeb = g.h.checkpoint();
  cpWeb.players.find((p) => p.id === 'p1').webbed = true;
  cpWeb.players.find((p) => p.id === 'p1').webbedAt = cpWeb.vt;
  g.h.restore(cpWeb);
  const cutRes = g.cmd('p1', 'cutWeb');
  assert.equal(cutRes.ok, true);
  assert.equal(cutRes.freed, true);
  assert.equal(cutRes.usesRemaining, 2);
  assert.equal(g.h.getSnapshot('p1').you.webbed, false);

  // 5) Breather heals HP + Sanity, revives downed, AND clears webbed
  const cpPreClear = g.h.checkpoint();
  cpPreClear.players.find((p) => p.id === 'p2').hp = 20;
  cpPreClear.players.find((p) => p.id === 'p2').sanity = 50;
  cpPreClear.players.find((p) => p.id === 'p2').webbed = true;
  cpPreClear.players.find((p) => p.id === 'p2').webbedAt = cpPreClear.vt;
  g.h.restore(cpPreClear);

  parkQueenAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const bP2 = g.h.getSnapshot('p2').you;
  assert.equal(bP2.hp, Q.PLAYER_HP);
  assert.equal(bP2.sanity, Q.PLAYER_SANITY);
  assert.equal(bP2.webbed, false, 'breather must clear webbed');
});

// ---------------------------------------------------------------- 7. R3 5s Seal Hold invariants & zero-consumption on interruption
test('R3 5s seal hold: 1500ms lease expiry, no auto-confirm, and interruptions never consume D02/D23 uses or sanity', () => {
  const g = fastForwardToR3({ seed: 13, players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'corner-a');
  g.walkTo('p1', Q.VENT_NODE);

  const checkUntouched = (label) => {
    const snap = g.h.getSnapshot('p1');
    const hw = snap.items.find((i) => i.id === 'holy-water');
    assert.equal(hw.uses, 2, `${label}: D02 uses must NOT be consumed`);
    assert.equal(hw.readyAt, 0, `${label}: D02 cooldown must NOT be triggered`);
    assert.equal(snap.you.sanity, Q.PLAYER_SANITY, `${label}: sanity must NOT be consumed`);
    assert.equal(snap.haunt.seals.vent.sealed, false, `${label}: vent must remain unsealed`);
  };

  // 1) Lease expiry at exact 1500ms boundary without holdAck
  const h1 = g.cmd('p1', 'beginSeal', { anchorNodeId: Q.VENT_NODE, itemId: 'holy-water' });
  assert.equal(h1.ok, true);
  g.advance(Q.HOLD_LEASE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: h1.channelId }).error.code, 'NO_ACTIVE_HOLD');
  checkUntouched('lease-expiry');

  // 2) Early finishSeal -> HOLD_TOO_SHORT (does not cancel); stale channelId -> STALE_CHANNEL; heartbeats past 5s never auto-confirm
  const h2 = g.cmd('p1', 'beginSeal', { anchorNodeId: Q.VENT_NODE });
  assert.equal(h2.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: h2.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h1.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: h2.channelId }).ok, true);
  for (let i = 0; i < 5; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: h2.channelId }).ok, true);
  }
  assert.equal(g.h.getSnapshot('p1').haunt.seals.vent.sealed, false, 'holdAck must never auto-confirm seal');
  // Explicit cancel
  assert.equal(g.cmd('p1', 'cancel', { channelId: h2.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  checkUntouched('explicit-cancel');

  // 3) Cancelled on move
  const h3 = g.cmd('p1', 'beginSeal');
  assert.equal(h3.ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  checkUntouched('move');
  g.walkTo('p1', Q.VENT_NODE);

  // 4) Cancelled on tracking loss
  const h4 = g.cmd('p1', 'beginSeal');
  assert.equal(h4.ok, true);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
  checkUntouched('tracking-loss');

  // 5) Cancelled on Queen web-reel hit (webbed + 10 dmg)
  const h5 = g.cmd('p1', 'beginSeal');
  assert.equal(h5.ok, true);
  const cpWeb = g.h.checkpoint();
  cpWeb.attacks.push({
    id: 'atk-test-web',
    kind: 'queen-web-reel',
    creatureId: 'queen',
    targetId: 'p1',
    damage: 10,
    webReel: true,
    startedAt: cpWeb.vt,
    hitAt: cpWeb.vt + 500,
    gen: cpWeb.stopGeneration,
  });
  g.h.restore(cpWeb);
  g.advance(500);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  checkUntouched('webbed');
  assert.equal(g.cmd('p1', 'cutWeb').ok, true);

  // 6) Cancelled on disconnect (use p2 at door with zamzam-water so host doesn't pause)
  parkQueenAt(g.h, 'corner-a');
  g.walkTo('p2', Q.DOOR_NODE);
  const h6 = g.cmd('p2', 'beginSeal');
  assert.equal(h6.ok, true);
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.h.getSnapshot('p2').items.find((i) => i.id === 'zamzam-water').uses, 2);
  assert.equal(g.h.getSnapshot('p2').you.sanity, Q.PLAYER_SANITY);

  // 7) Cancelled on ALL-STOP + host resume
  const h7 = g.cmd('p1', 'beginSeal');
  assert.equal(h7.ok, true);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  checkUntouched('all-stop');

  // 8) Cancelled on player going down during seal hold
  const cpDown = g.h.checkpoint();
  cpDown.players.find((p) => p.id === 'p1').hp = 10;
  g.h.restore(cpDown);
  const h8 = g.cmd('p1', 'beginSeal');
  assert.equal(h8.ok, true);
  const cpMelee = g.h.checkpoint();
  cpMelee.brain.nodeId = Q.VENT_NODE;
  cpMelee.brain.state = 'Attack';
  cpMelee.brain.chase = { targetId: 'p1', lastInputAt: cpMelee.vt, nextAttackAt: cpMelee.vt + 2000 };
  cpMelee.brain.attack = { targetId: 'p1', nodeId: Q.VENT_NODE, telegraphAt: cpMelee.vt, hitAt: cpMelee.vt + 400 };
  g.h.restore(cpMelee);
  g.advance(400);
  assert.equal(g.h.getSnapshot('p1').you.downed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  checkUntouched('downed');
});

// ---------------------------------------------------------------- 8. ALL-STOP + host-only resume + idempotency + downed/webbed/tracking-lost/host-paused ALL-STOP
test('ALL-STOP works while webbed/downed/tracking-lost/host-paused, enforces STALE_GENERATION, host-only resume, and commandId idempotency', () => {
  const g = setupPrepAndStartR1({ seed: 21, players: ['p1', 'p2'] });
  const gen0 = g.h.getStopGeneration();
  const vt0 = g.h.getNow();

  // Idempotency
  const m1 = g.h.dispatch('p1', { type: 'move', commandId: 'idem-1', stopGeneration: gen0, toNodeId: 'hall' }, g.getNow());
  assert.equal(m1.ok, true);
  const m1Replay = g.h.dispatch('p1', { type: 'move', commandId: 'idem-1', stopGeneration: gen0, toNodeId: 'hall' }, g.getNow());
  assert.equal(m1Replay.ok, true);
  assert.equal(m1Replay.replayed, true);

  // Put p2 in downed + tracking-lost + host-paused state simultaneously -> p2 can STILL call allStop!
  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').webbed = true;
  g.h.restore(cp);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);

  const stopRes = g.cmd('p2', 'allStop');
  assert.equal(stopRes.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen0 + 1);
  assert.equal(g.h.getBrain().getCreatureState(), 'Stopped');

  // Reconnect host p1; play clock remains frozen while STOPPED
  g.h.setConnected('p1', true, g.getNow());
  g.advance(60000);
  assert.equal(g.h.getNow(), vt0);

  // Second allStop is idempotent; stale generation rejected; guest cannot resume
  assert.equal(g.cmd('p2', 'allStop').alreadyStopped, true);
  assert.equal(g.h.getStopGeneration(), gen0 + 1);
  const stale = g.h.dispatch('p1', { type: 'move', commandId: 'stale-1', stopGeneration: gen0, toNodeId: 'hall-fork' }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'STOPPED');
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');

  // Host resumes with current stopGeneration
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stopped');

  // forceAllStop works directly
  const forced = g.h.forceAllStop('server', g.getNow());
  assert.equal(forced.ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen0 + 2);
});

// ---------------------------------------------------------------- 9. Host-drop pause + expireSeat host handover
test('host-drop freezes clock/timers/holds/thaws; reconnect resumes; expireSeat drops items and promotes connected host', () => {
  const g = fastForwardToR3({ seed: 31, players: ['p1', 'p2', 'p3'] });
  parkQueenAt(g.h, 'corner-a');
  g.walkTo('p1', Q.VENT_NODE);
  assert.equal(g.cmd('p1', 'beginSeal').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 1);

  const vtBefore = g.h.getNow();
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.h.getSnapshot('p2').haunt.pauseReason, 'host-disconnected');
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 0);

  // Clock and disconnect grace timers frozen; guest gameplay blocked
  g.h.setConnected('p3', false, g.getNow());
  g.advance(120000);
  assert.equal(g.h.getNow(), vtBefore);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');
  assert.equal(g.h.getPhase(), 'R3', 'disconnect grace frozen while hostPaused');

  // Expire host p1 -> promotes lowest-ID connected player (p2), drops p1's holy-water & web-cutter, unpauses
  const exp1 = g.h.expireSeat('p1', g.getNow());
  assert.equal(exp1.ok, true);
  assert.equal(exp1.promotedHost, 'p2');
  assert.equal(exp1.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.getCampaign().hostActorId, 'p2');
  assert.equal(g.h.isHostPaused(), false);
  const hw = g.h.getSnapshot('p2').items.find((i) => i.id === 'holy-water');
  assert.equal(hw.state, 'STAGED', 'expired host drops carried ward onto floor');
  assert.equal(hw.nodeId, Q.VENT_NODE);

  // Clock resumes under promoted host p2
  g.advance(500);
  assert.equal(g.h.getNow(), vtBefore + 500);

  // If promoted host is disconnected (no connected players left), match stays hostPaused until reconnect
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  const exp2 = g.h.expireSeat('p2', g.getNow());
  assert.equal(exp2.promotedHost, 'p3');
  assert.equal(exp2.hostResumed, false);
  assert.equal(g.h.isHostPaused(), true);
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);

  // Expiring last player never throws on advanceTo
  g.h.setConnected('p3', false, g.getNow());
  g.h.expireSeat('p3', g.getNow());
  assert.equal(g.h.getHost(), null);
  assert.doesNotThrow(() => g.advance(10000));
});

// ---------------------------------------------------------------- 10. 2.5s tracking-loss immunity delay (damage + web)
test('2500ms tracking-loss immunity delay: damage & web land strictly before 2.5s and are blocked at >= 2.5s', () => {
  assert.equal(Q.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = setupPrepAndStartR1({ seed: 55, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500 });
  parkQueenAt(g.h, 'mouth');
  const hp0 = g.h.getSnapshot('p2').you.hp;

  // p2 loses tracking: non-safety commands blocked immediately, NOT yet immune
  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'TRACKING_LOST');

  // Case A: web-reel landing at +1000ms (before 2500ms) MUST deal damage AND apply webbed even in coarse +4000ms jump
  const cp1 = g.h.checkpoint();
  cp1.attacks.push({
    id: 'atk-pre-2500',
    kind: 'spiderling-web-reel',
    creatureId: cp1.spiderlings[0].id,
    targetId: 'p2',
    damage: 10,
    webReel: true,
    startedAt: cp1.vt,
    hitAt: cp1.vt + 1000,
    gen: cp1.stopGeneration,
  });
  g.h.restore(cp1);
  g.advance(4000);
  const afterA = g.h.getSnapshot('p2');
  assert.equal(afterA.you.hp, hp0 - 10, 'web-reel damage before 2500ms delay must land');
  assert.equal(afterA.you.webbed, true, 'web status before 2500ms delay must land');
  assert.equal(afterA.you.trackingImmune, true, 'immunity activates after 2500ms delay');

  // Case B: While immune, Queen melee & web-reel are BOTH blocked
  const hpAfterA = afterA.you.hp;
  const cp2 = g.h.checkpoint();
  cp2.players.find((p) => p.id === 'p2').webbed = false;
  cp2.brain.nodeId = 'corner-b';
  cp2.brain.state = 'Attack';
  cp2.brain.chase = { targetId: 'p2', lastInputAt: cp2.vt, nextAttackAt: cp2.vt + 2000 };
  cp2.brain.attack = { targetId: 'p2', nodeId: 'corner-b', telegraphAt: cp2.vt, hitAt: cp2.vt + 500 };
  cp2.attacks.push({
    id: 'atk-while-immune',
    kind: 'spiderling-web-reel',
    creatureId: cp2.spiderlings[0].id,
    targetId: 'p2',
    damage: 10,
    webReel: true,
    startedAt: cp2.vt,
    hitAt: cp2.vt + 500,
    gen: cp2.stopGeneration,
  });
  g.h.restore(cp2);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA, 'damage while immune must be blocked');
  assert.equal(g.h.getSnapshot('p2').you.webbed, false, 'web while immune must be blocked');

  // Case C: Exact +2500ms boundary -> blocked
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  const cp3 = g.h.checkpoint();
  cp3.attacks.push({
    id: 'atk-exact-2500',
    kind: 'spiderling-web-reel',
    creatureId: cp3.spiderlings[0].id,
    targetId: 'p2',
    damage: 10,
    webReel: true,
    startedAt: cp3.vt,
    hitAt: cp3.vt + 2500,
    gen: cp3.stopGeneration,
  });
  g.h.restore(cp3);
  g.advance(3000);
  assert.equal(g.h.getSnapshot('p2').you.hp, hpAfterA, 'attack at exact 2500ms boundary must be blocked');
  assert.equal(g.h.getSnapshot('p2').you.webbed, false, 'web at exact 2500ms boundary must be blocked');
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, true);

  // Recovering tracking re-enables actions
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).ok, true);
});

// ---------------------------------------------------------------- 11. revive & cancelRevive (tracking loss, host pause, STOPPED)
test('revive (3s) and cancelRevive allowed under tracking loss and host pause, rejected when STOPPED', () => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').hp = 0;
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').nodeId = 'corner-a';
  g.h.restore(cp);

  // Start revive, cancel via cancelRevive
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 1);
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);

  // cancelRevive passes envelope under tracking loss (does NOT fail with TRACKING_LOST)
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);

  // cancelRevive passes envelope under hostPaused (does NOT fail with HOST_PAUSED)
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.cmd('p2', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  g.h.setConnected('p1', true, g.getNow());

  // cancelRevive rejected when STOPPED
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'STOPPED');
  assert.equal(g.cmd('p1', 'resume').ok, true);

  // Full 3s revive succeeds
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(Q.REVIVE_MS - 1);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, Q.REVIVE_HP);
});

// ---------------------------------------------------------------- 12. getRecentLog, setPositions, and reset cleanliness
test('getRecentLog(n), setPositions, and reset() cleanliness', () => {
  const g = setupPrepAndStartR1({ seed: 71, players: ['p1', 'p2'] });
  g.h.setPositions({ hall: [0, 0, 0] });

  const fullLog = g.h.getLog();
  assert.ok(fullLog.length >= 4);
  assert.deepEqual(g.h.getRecentLog(2), fullLog.slice(-2));
  assert.deepEqual(g.h.getRecentLog(0), []);
  assert.deepEqual(g.h.getRecentLog(), fullLog.slice(-12));

  // Mutating returned recent log must not mutate internal log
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
  assert.equal(g.h.getSnapshot('p1').haunt.seals.vent.sealed, false);
  assert.equal(g.h.getSnapshot('p1').haunt.seals.door.sealed, false);
});

// ---------------------------------------------------------------- 13. Seeded determinism & checkpoint/restore equivalence
test('seeded determinism: two identical runs produce byte-identical snapshots, logs, and checkpoints', () => {
  const g1 = playTwoPlayerWin('vent-then-door', 'minotaur-room-a', 12345);
  const g2 = playTwoPlayerWin('vent-then-door', 'minotaur-room-a', 12345);
  assert.equal(hash(g1.h.getLog()), hash(g2.h.getLog()));
  assert.equal(hash(g1.h.getSnapshot('p1')), hash(g2.h.getSnapshot('p1')));
  assert.equal(hash(g1.h.checkpoint()), hash(g2.h.checkpoint()));
});

test('checkpoint/restore produces byte-for-byte identical continuation across R1 (web/thaw/hostPaused/trackingState), R2, and R3 mid-seal', () => {
  const g = setupPrepAndStartR1({ roomId: 'minotaur-room-a', seed: 999, players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  // Mid-R1: web p2, start thawTouch by p1, set p2 tracking limited, pause host -> checkpoint & restore!
  const cpWeb = g.h.checkpoint();
  cpWeb.players.find((p) => p.id === 'p2').webbed = true;
  cpWeb.players.find((p) => p.id === 'p2').webbedAt = cpWeb.vt;
  g.h.restore(cpWeb);
  g.walkTo('p1', 'corner-b');
  assert.equal(g.cmd('p1', 'thawTouch', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  g.h.setConnected('p1', false, g.getNow());

  const cpMidR1 = JSON.stringify(g.h.checkpoint());
  const clone1 = Q.createQueenHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpMidR1 });
  assert.equal(clone1.isHostPaused(), true);
  assert.equal(clone1.getSnapshot('p2').you.webbed, true);
  assert.equal(clone1.getSnapshot('p2').you.trackingState, 'limited');
  assert.deepEqual(clone1.getSnapshot('p1'), g.h.getSnapshot('p1'));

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

  // Resume host, recover tracking, finish thawTouch, clear R1 Spiderlings on both instances
  both((inst) => inst.setConnected('p1', true, now));
  bothCmd('p2', 'trackingState', { state: 'tracking' });
  bothCmd('p1', 'thawTouch', { targetId: 'p2' });
  bothAdv(Q.THAW_TOUCH_MS);
  assert.deepEqual(both((i) => i.getSnapshot('p2').you.webbed), [false, false]);

  for (const inst of pair) parkQueenAt(inst, 'mouth');
  while (pair[0].getSnapshot('p1').haunt.enemies.some((e) => e.alive)) {
    const alive = pair[0].getSnapshot('p1').haunt.enemies.find((e) => e.alive);
    const curNode = pair[0].getSnapshot('p1').you.nodeId;
    for (const step of g.shortestPath(curNode, alive.nodeId)) {
      bothCmd('p1', 'move', { toNodeId: step });
    }
    const [resA] = bothCmd('p1', 'strike', { targetId: alive.id });
    if (!resA.ok && resA.error.code === 'COOLDOWN') {
      bothAdv(Q.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    } else if (!resA.dead) {
      bothAdv(Q.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    }
  }
  assert.deepEqual(both((i) => i.getPhase()), ['BREATHER_1', 'BREATHER_1']);
  bothCmd('p1', 'skipBreather');
  assert.deepEqual(both((i) => i.getPhase()), ['R2', 'R2']);
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));

  // Clear R2 brood waves identically
  for (let w = 0; w < Q.R2_WAVES; w += 1) {
    for (const inst of pair) parkQueenAt(inst, 'corner-a');
    while (pair[0].getPhase() === 'R2' && pair[0].getSnapshot('p1').haunt.wave.index === w + 1) {
      const alive = pair[0].getSnapshot('p1').haunt.enemies.find((e) => e.alive);
      if (!alive) break;
      const curNode = pair[0].getSnapshot('p1').you.nodeId;
      for (const step of g.shortestPath(curNode, alive.nodeId)) {
        bothCmd('p1', 'move', { toNodeId: step });
      }
      bothAdv(Q.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      bothCmd('p1', 'strike', { targetId: alive.id });
    }
  }
  assert.deepEqual(both((i) => i.getPhase()), ['BREATHER_2', 'BREATHER_2']);
  bothCmd('p1', 'skipBreather');
  assert.deepEqual(both((i) => i.getPhase()), ['R3', 'R3']);

  // R3: walk both players to anchors, start Vent seal, checkpoint MID-5s SEAL HOLD, restore into 3rd clone, finish both seals!
  for (const inst of pair) parkQueenAt(inst, 'corner-a');
  for (const step of g.shortestPath(pair[0].getSnapshot('p1').you.nodeId, Q.VENT_NODE)) {
    bothCmd('p1', 'move', { toNodeId: step });
  }
  for (const step of g.shortestPath(pair[0].getSnapshot('p2').you.nodeId, Q.DOOR_NODE)) {
    bothCmd('p2', 'move', { toNodeId: step });
  }

  const [sA, sB] = bothCmd('p1', 'beginSeal', { anchorNodeId: Q.VENT_NODE });
  assert.equal(sA.channelId, sB.channelId);
  bothAdv(1000);
  bothCmd('p1', 'holdAck', { channelId: sA.channelId });

  const cpMidSeal = JSON.stringify(pair[0].checkpoint());
  const cloneR3 = Q.createQueenHaunt({ roomId: 'minotaur-room-a', seed: 999, checkpoint: cpMidSeal });
  pair.push(cloneR3);

  for (let i = 0; i < 3; i += 1) {
    bothAdv(1000);
    bothCmd('p1', 'holdAck', { channelId: sA.channelId });
  }
  bothAdv(1000);
  bothCmd('p1', 'finishSeal', { channelId: sA.channelId });

  const [dA, dB, dC] = bothCmd('p2', 'beginSeal', { anchorNodeId: Q.DOOR_NODE });
  assert.equal(dA.channelId, dB.channelId);
  assert.equal(dA.channelId, dC.channelId);
  for (let i = 0; i < 4; i += 1) {
    bothAdv(1000);
    bothCmd('p2', 'holdAck', { channelId: dA.channelId });
  }
  bothAdv(1000);
  bothCmd('p2', 'finishSeal', { channelId: dA.channelId });

  assert.deepEqual(both((i) => i.getPhase()), ['COMPLETE', 'COMPLETE', 'COMPLETE']);
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[1].getSnapshot('p1')));
  assert.equal(hash(pair[0].getSnapshot('p1')), hash(pair[2].getSnapshot('p1')));
  assert.equal(hash(pair[0].getLog()), hash(pair[1].getLog()));
  assert.equal(hash(pair[0].getLog()), hash(pair[2].getLog()));
});

// ---------------------------------------------------------------- 15. Queen web-reel in R3, hitQueen stun cancels queen-web-reel, thawTouch cancel on helper-webbed/disconnect/ALL-STOP, dual-web auto-struggle
test('R3 Queen web-reel telegraph, hitQueen stun drops queen-web-reel, thawTouch cancels on helper-webbed/disconnect/ALL-STOP, and dual-web auto-struggle', () => {
  const g = fastForwardToR3({ seed: 88, players: ['p1', 'p2'] });

  // Place Queen at spine and p1 at spine so Queen launches a queen-web-reel in R3
  const cp = g.h.checkpoint();
  cp.brain.nodeId = 'spine';
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.nextStepAt = cp.vt + 30000;
  cp.nextQueenWebAt = cp.vt + 500;
  g.h.restore(cp);
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'spine');

  g.advance(500);
  const qWeb = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'queen-web-reel');
  assert.ok(qWeb, 'Queen must launch telegraphed queen-web-reel in R3');

  // Stunning Queen via hitQueen (50 dmg in 5s) drops the active queen-web-reel telegraph
  const stunRes = g.cmd('p1', 'hitQueen', { amount: 50 });
  assert.equal(stunRes.ok, true);
  assert.equal(stunRes.stunned, true);
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 0, 'stunning Queen must cancel active queen-web-reel');

  // Dual-webbed 2-player party: when BOTH players are webbed, solo/all-webbed auto-struggle frees both after 8000ms
  parkQueenAt(g.h, 'corner-a');
  const cpDual = g.h.checkpoint();
  for (const pl of cpDual.players) {
    pl.webbed = true;
    pl.webbedAt = cpDual.vt;
    pl.struggleElapsed = 0;
  }
  g.h.restore(cpDual);
  g.advance(Q.SOLO_STRUGGLE_MS - 1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  assert.equal(g.h.getSnapshot('p2').you.webbed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, false, 'dual-webbed p1 struggles free at 8000ms');
  assert.equal(g.h.getSnapshot('p2').you.webbed, false, 'dual-webbed p2 struggles free symmetrically at 8000ms');

  // thawTouch cancelled if helper disconnects, gets webbed, or ALL-STOP occurs
  const cpThaw = g.h.checkpoint();
  cpThaw.players.find((p) => p.id === 'p1').webbed = true;
  cpThaw.players.find((p) => p.id === 'p1').webbedAt = cpThaw.vt;
  g.h.restore(cpThaw);

  // Disconnect helper p2 -> cancels thaw
  assert.equal(g.cmd('p2', 'thawTouch', { targetId: 'p1' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.thaws.length, 1);
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.h.getSnapshot('p1').haunt.thaws.length, 0);
  g.h.setConnected('p2', true, g.getNow());

  // ALL-STOP -> cancels thaw
  assert.equal(g.cmd('p2', 'thawTouch', { targetId: 'p1' }).ok, true);
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.thaws.length, 0);
  assert.equal(g.cmd('p1', 'resume').ok, true);

  // Helper gets webbed mid-thaw -> cancels thaw
  assert.equal(g.cmd('p2', 'thawTouch', { targetId: 'p1' }).ok, true);
  const cpHitHelper = g.h.checkpoint();
  cpHitHelper.attacks.push({
    id: 'atk-web-helper',
    kind: 'queen-web-reel',
    creatureId: 'queen',
    targetId: 'p2',
    damage: 10,
    webReel: true,
    startedAt: cpHitHelper.vt,
    hitAt: cpHitHelper.vt + 400,
    gen: cpHitHelper.stopGeneration,
  });
  g.h.restore(cpHitHelper);
  g.advance(400);
  assert.equal(g.h.getSnapshot('p2').you.webbed, true);
  assert.equal(g.h.getSnapshot('p1').haunt.thaws.length, 0, 'webbing helper must cancel active thawTouch');
});

// ---------------------------------------------------------------- 16. P2-4: teammate with trackingState !== 'tracking' does not block solo auto-struggle
test('P2-4 regression: teammate with lost or limited tracking does not block solo auto-struggle', () => {
  const g = setupPrepAndStartR1({ seed: 93, players: ['p1', 'p2'] });
  parkQueenAt(g.h, 'mouth');

  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').webbed = true;
  cp.players.find((p) => p.id === 'p1').webbedAt = cp.vt;
  cp.players.find((p) => p.id === 'p1').struggleElapsed = 0;
  g.h.restore(cp);

  // While teammate p2 is actively tracking, p1 cannot solo-struggle
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, null);
  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, null);

  // p2 loses tracking -> p2 is no longer counted as an available rescuer; p1 solo-struggle starts
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, Q.SOLO_STRUGGLE_MS);
  g.advance(4000);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, Q.SOLO_STRUGGLE_MS - 4000);

  // p2 recovers tracking -> solo-struggle pauses (teammate can rescue again)
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, null);
  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);

  // p2 degrades to 'limited' -> solo-struggle resumes and frees p1 at exact SOLO_STRUGGLE_MS
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.struggleRemainingMs, Q.SOLO_STRUGGLE_MS - 4000);
  g.advance(Q.SOLO_STRUGGLE_MS - 4000 - 1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, true);
  g.advance(1);
  assert.equal(g.h.getSnapshot('p1').you.webbed, false, 'webbed player must struggle free when only teammate lacks tracking');
  assert.ok(g.h.getLog().some((e) => e.type === 'web-struggled-free' && e.playerId === 'p1'));
});


test('objective holds and revives reserve only the acting seat', () => {
  const g = fastForwardToR3({ players: ['p1', 'p2', 'p3', 'p4'] });
  parkQueenAt(g.h, 'corner-a');
  const node = Q.VENT_NODE;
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

  const beginHold = () => g.cmd('p1', 'beginSeal');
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
  g.advance(Q.HOLD_LEASE_MS - 1);
  assert.equal(revive('p1', 'p2').error.code, 'ALREADY_CHANNELLING');
  g.advance(1);
  assert.equal(revive('p1', 'p2').ok, true);
  g.advance(Q.REVIVE_MS - 1);
  assert.equal(beginHold().error.code, 'CHANNEL_BUSY');
  g.advance(1);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(beginHold().ok, true);

  const legacy = g.h.checkpoint();
  legacy.revives.push({
    reviverId: 'p1', targetId: 'p3', startedAt: legacy.vt, completeAt: legacy.vt + Q.REVIVE_MS,
  });
  g.h.restore(legacy);
  const { holds, revives } = g.h.getSnapshot('p1').haunt;
  assert.equal(holds.length, 0);
  assert.equal(revives.length, 0);
  assert.equal(g.h.getSnapshot('p3').you.downed, true);
});

test('thaw and revive exclude the same helper and allow separate helpers', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3', 'p4'] });
  parkQueenAt(g.h, 'corner-a');
  const cp = g.h.checkpoint();
  const downed = cp.players.find((p) => p.id === 'p2');
  downed.downed = true;
  downed.hp = 0;
  const webbed = cp.players.find((p) => p.id === 'p3');
  webbed.webbed = true;
  webbed.webbedAt = cp.vt;
  for (const player of cp.players) player.nodeId = 'hall';
  g.h.restore(cp);

  const thaw = (actor) => g.cmd(actor, 'thawTouch', { targetId: 'p3' });
  const revive = () => g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(thaw('p1').ok, true);
  assert.equal(revive().error.code, 'ALREADY_THAWING');
  assert.equal(g.cmd('p1', 'cancelThaw').ok, true);
  assert.equal(revive().ok, true);
  assert.equal(thaw('p1').error.code, 'CHANNEL_BUSY');
  assert.equal(thaw('p4').ok, true);
  g.advance(Q.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p3').you.webbed, false);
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

test('NO SQUATTING: several players can thaw one teammate; restarting forever blocks nobody', () => {
  const a = require('node:assert/strict');
  const w = squatWorld();
  const cp = w.h.checkpoint();
  Object.assign(cp.players.find((p) => p.id === 'p3'), { downed: false, hp: 100, webbed: true });
  w.h.restore(cp);
  w.ok('p1', 'thawTouch', { targetId: 'p3' });
  w.ok('p2', 'thawTouch', { targetId: 'p3' });
  w.adv(1900);
  w.ok('p1', 'cancelThaw');
  w.ok('p1', 'thawTouch', { targetId: 'p3' });
  a.equal(w.seat().webbed, true);
  w.adv(100);
  a.equal(w.seat().webbed, false);
  a.deepEqual(w.h.checkpoint().thaws, []);
  a.equal(w.h.getLog().filter((e) => e.type === 'thaw-completed').length, 1);
});

test('two thaws finishing in the same instant free the teammate exactly once', () => {
  const a = require('node:assert/strict');
  const w = squatWorld();
  const cp = w.h.checkpoint();
  Object.assign(cp.players.find((p) => p.id === 'p3'), { downed: false, hp: 100, webbed: true });
  w.h.restore(cp);
  w.ok('p1', 'thawTouch', { targetId: 'p3' });
  w.ok('p2', 'thawTouch', { targetId: 'p3' });
  w.adv(2000);
  a.equal(w.seat().webbed, false);
  a.deepEqual(w.h.checkpoint().thaws, []);
  a.equal(w.h.getLog().filter((e) => e.type === 'thaw-completed').length, 1);
});
