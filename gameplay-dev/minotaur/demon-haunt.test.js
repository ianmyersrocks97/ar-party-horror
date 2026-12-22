'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const D = require('./demon-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = D.createDemonHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;

  // Bargain answers must name the offer they answer; the harness plays the honest client (current offer id, or a dead id).
  const cmd = (pid, type, fields = {}) => {
    const extra = {};
    if ((type === 'signBargain' || type === 'refuseBargain') && fields.offerId === undefined) {
      const snap = h.getSnapshot(pid);
      const offer = snap && snap.you && snap.you.bargain && snap.you.bargain.offer;
      extra.offerId = offer ? offer.offerId : 'offer-none';
    }
    return h.dispatch(pid, Object.assign({
      type,
      commandId: `cmd-${++seq}`,
      stopGeneration: h.getStopGeneration(),
    }, extra, fields), now);
  };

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
    const cur = h.getSnapshot(pid).you.nodeId;
    for (const step of shortestPath(cur, targetNodeId)) {
      const res = cmd(pid, 'move', { toNodeId: step });
      assert.equal(res.ok, true, `move ${pid} -> ${step} failed: ${JSON.stringify(res)}`);
    }
  }

  return { h, cmd, advance, walkTo, shortestPath, getNow: () => now, setNow: (t) => { now = t; } };
}

// Park the Demon on a node in Patrol (no wandering for 60s) so scripted scenarios are deterministic.
function parkDemonAt(h, nodeId) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  h.restore(cp);
}

function tweakPlayers(h, fn) {
  const cp = h.checkpoint();
  for (const p of cp.players) fn(p);
  h.restore(cp);
}

// 'yard' is > 5m from hall/spine/hall-fork, so ritual play there is never "heard" by the Demon.
const FAR_NODE = 'yard';

function setupPrepAndStartR1(opts = {}) {
  const g = makeHarness(opts);
  const players = opts.players || ['p1', 'p2'];
  assert.equal(g.h.getPhase(), 'LOBBY');
  if (players.length > 1) assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  const begin = g.cmd('p1', 'begin');
  assert.equal(begin.ok, true);
  assert.equal(begin.bossHpMax, players.length <= 1 ? D.BOSS_HP_SOLO : D.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'bagua-mirror' }).ok, true);
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'banish-sigil' }).ok, true);
  if (players.length > 1) assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function clearActiveEnemies(g, pid, targetPhase) {
  for (let guard = 0; guard < 60 && g.h.getPhase() !== targetPhase; guard += 1) {
    const snap = g.h.getSnapshot(pid);
    if (snap.haunt.attacks.find((a) => a.targetId === pid)) assert.equal(g.cmd(pid, 'sidestep').ok, true);
    if (g.h.getPhase() === targetPhase) break;
    const alive = g.h.getSnapshot(pid).haunt.enemies.find((e) => e.alive);
    if (!alive) break;
    g.walkTo(pid, alive.nodeId);
    const res = g.cmd(pid, 'strike', { targetId: alive.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${alive.id} failed: ${JSON.stringify(res)}`);
    if (g.h.getPhase() !== targetPhase) g.advance(D.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.h.getPhase(), targetPhase);
}

// Answer this round's whisper as its recipient (Director view tells the test who that is).
function recipientOf(g, round) {
  const offer = g.h.getDirectorSnapshot().director.bargain.offers.find((o) => o.round === round);
  return offer ? offer.recipientId : null;
}

function fastForwardToR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  const answers = opts.answers || {};
  const answer = (round) => {
    const who = recipientOf(g, round);
    if (who && answers[round]) assert.equal(g.cmd(who, answers[round]).ok, true);
  };
  answer(1);
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  answer(2);
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  if (opts.allowFail && g.h.getPhase() === 'FAILED') return g;
  assert.equal(g.h.getPhase(), 'R3');
  answer(3);
  return g;
}

// 3 absorbed pings (real noises the Demon hears) arm a Noise Dash; one step starts the telegraph on `pid`.
function armDash(g, pid, { demonNode = 'hall', nodes = ['hall-fork', 'tribute-door'] } = {}) {
  parkDemonAt(g.h, demonNode);
  g.walkTo(pid, nodes[0]);
  const cp = g.h.checkpoint();
  cp.boss.noisePings = 0;
  cp.boss.dashArmed = false;
  g.h.restore(cp);
  parkDemonAt(g.h, demonNode);
  let i = 0;
  while (g.h.getSnapshot(pid).haunt.demon.noisePings < D.NOISE_PINGS_TO_DASH && i < 10) {
    assert.equal(g.cmd(pid, 'move', { toNodeId: nodes[(i + 1) % 2] }).ok, true);
    i += 1;
  }
  assert.equal(g.h.getSnapshot(pid).haunt.demon.dashArmed, true);
  g.advance(10);
  const atk = g.h.getSnapshot(pid).haunt.attacks.find((a) => a.kind === 'demon-dash' && a.targetId === pid);
  assert.ok(atk, 'armed dash telegraphs at the target');
  return atk;
}

// Hold a channel for `ms` the way the real client does: a HoldAck heartbeat at least every second.
function holdFor(g, pid, channelId, ms) {
  let left = ms;
  while (left > 0) {
    const step = Math.min(1000, left);
    g.advance(step);
    left -= step;
    const r = g.cmd(pid, 'holdAck', { channelId });
    assert.equal(r.ok, true, `heartbeat lost: ${JSON.stringify(r)}`);
  }
}

// Real Demon damage without randomness: put the brain mid-melee on `targetId` (the brain emits the hit; the engine applies it).
function armMelee(g, targetId, nodeId, inMs = 300) {
  const cp = g.h.checkpoint();
  const b = cp.brain;
  b.nodeId = nodeId;
  b.prevNodeId = null;
  b.state = 'Attack';
  b.lastKnown = null;
  b.chase = { targetId, lastInputAt: cp.vt, nextAttackAt: cp.vt + 60000 };
  b.attack = { targetId, nodeId, telegraphAt: cp.vt, hitAt: cp.vt + inMs };
  b.nextStepAt = cp.vt + 60000;
  g.h.restore(cp);
}

function nonceWhere(players, round, pred) {
  for (let n = 1; n < 80; n += 1) {
    const who = recipientOf(setupPrepAndStartR1({ seed: 107, players, matchNonce: n }), round);
    if (pred(who)) return n;
  }
  throw new Error('no matchNonce satisfies the predicate within 80 tries');
}

// Reach R2 with the Demon parked; returns the harness.
function toR2(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  return g;
}

function performBanish(g, caller, circlePlayers) {
  g.walkTo(caller, D.TRUE_NAME_NODE);
  assert.equal(g.cmd(caller, 'speakTrueName').ok, true);
  const holds = [];
  for (const pid of circlePlayers) {
    g.walkTo(pid, D.CIRCLE_NODE);
    const c = g.cmd(pid, 'beginCircle');
    assert.equal(c.ok, true, JSON.stringify(c));
    holds.push([pid, c.channelId]);
  }
  const b = g.cmd(caller, 'beginBanish');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.advance(1000);
  for (const [pid, channelId] of holds) assert.equal(g.cmd(pid, 'holdAck', { channelId }).ok, true);
  assert.equal(g.cmd(caller, 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  return { banishHold: b, circleHolds: holds };
}

// ---------------------------------------------------------------- 1. exports / constants / API / purity
test('exports, source-grounded constants, API contract, lobby "solo: hard" flag, and zero Date.now/Math.random', () => {
  assert.equal(D.SCENARIO_ID, 'H5-01.demon-banish');
  assert.equal(D.LOOPHOLE_NODE, 'spine');
  assert.equal(D.CIRCLE_NODE, 'hall');
  assert.equal(D.BANISH_NODE, 'spine');
  assert.equal(D.LOOPHOLE_DURATION_MS, 10000);
  assert.equal(D.BANISH_DURATION_MS, 2000);
  assert.equal(D.MIN_PLAYERS, 2);
  assert.equal(D.BOSS_HP_PARTY, 200);
  assert.equal(D.BOSS_HP_SOLO, 100);
  assert.equal(D.DEMON_DASH_DAMAGE, 20);
  assert.equal(D.NOISE_PINGS_TO_DASH, 3);
  assert.equal(D.SHIELD_COOLDOWN_MS, 10000);
  assert.equal(D.TAUNT_EVERY_MS, 15000);
  assert.equal(D.TAUNT_SANITY_DAMAGE, 20);
  assert.equal(D.createHaunt, D.createDemonHaunt);
  assert.deepEqual(
    D.ITEMS.map((i) => [i.id, i.typeId, i.nodeId]),
    [['bagua-mirror', 'BAGUA_MIRROR', 'hall-fork'], ['banish-sigil', 'BANISH_SIGIL', 'corner-a'], ['circle-chalk', 'CIRCLE_CHALK', 'corner-b']],
  );

  const src = fs.readFileSync(path.join(__dirname, 'demon-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\b/.test(src), false, 'demon-haunt.js must not call Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'demon-haunt.js must not call Math.random');
  assert.equal(src.includes('\r'), false, 'LF line endings only');

  const h = D.createDemonHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  for (const m of ['addPlayer', 'setConnected', 'setTrackingState', 'setPositions', 'dispatch', 'advanceTo', 'getSnapshot',
    'getDirectorSnapshot', 'getPrivateLog', 'getPhase', 'getHost', 'getLog', 'getRecentLog', 'isHostPaused', 'forceAllStop',
    'expireSeat', 'getGraph', 'getStopGeneration', 'getBrain', 'checkpoint', 'restore', 'reset']) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  // Solo in the LOBBY already declares "solo: hard" before the haunt starts.
  h.addPlayer({ id: 'p1', name: 'P1' });
  const solo = h.getSnapshot('p1');
  assert.equal(solo.haunt.phase, 'LOBBY');
  assert.equal(solo.haunt.soloHard, true);
  assert.equal(solo.haunt.soloNotice, 'solo: hard');
  assert.equal(solo.haunt.demon.maxHp, 100);
  assert.equal(solo.scenarioId, 'H5-01.demon-banish');
  assert.equal(solo.demon.species, 'demon-lord');
  assert.deepEqual(solo.creature, solo.demon);
  assert.deepEqual(solo.haunt.boss, solo.haunt.demon);
  h.addPlayer({ id: 'p2', name: 'P2' });
  const party = h.getSnapshot('p1');
  assert.equal(party.haunt.soloHard, false);
  assert.equal(party.haunt.soloNotice, null);
  assert.equal(party.haunt.demon.maxHp, 200);
  assert.equal(party.haunt.demon.hpVestigial, true);
  assert.equal(party.haunt.shop.open, false);
  assert.ok(party.haunt.shop.catalog.length > 0 && party.haunt.professions.length > 0);
});

// ---------------------------------------------------------------- 2. party happy path
test('full party run (200 HP): R1 -> R2 -> R3 true name + 2s Caller banish + 2s circle -> COMPLETE DEMON_BANISHED', () => {
  const g = setupPrepAndStartR1({ seed: 19, players: ['p1', 'p2'] });
  const r1 = g.h.getSnapshot('p1');
  assert.equal(r1.haunt.demon.hp, 200);
  assert.deepEqual(r1.haunt.enemies.map((e) => e.id), ['imp-01', 'imp-02', 'imp-03']);
  assert.ok(r1.haunt.enemies.every((e) => e.kind === 'demon-imp' && e.health === 40 && e.alive));
  parkDemonAt(g.h, FAR_NODE);
  g.advance(D.ATTACK_CONFIG.ENEMY_PATROL_EVERY_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'enemy-moved'), 'imps patrol deterministically');

  tweakPlayers(g.h, (p) => { p.hp = 40; p.sanity = 55; });
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  const heal = g.h.getSnapshot('p1');
  assert.equal(heal.you.hp, D.PLAYER_HP);
  assert.equal(heal.you.sanity, D.PLAYER_SANITY);
  assert.equal(heal.haunt.breather.remainingMs, D.BREATHER_MS);
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');

  g.advance(D.BREATHER_MS); // natural 45s timer -> R2
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.getSnapshot('p1').haunt.wave.total, 2);
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');

  parkDemonAt(g.h, FAR_NODE);
  // R3 prerequisites: wrong node / not R3 / no true name are all rejected first.
  assert.equal(g.cmd('p2', 'beginBanish').error.code, 'WRONG_NODE');
  g.walkTo('p1', D.BANISH_NODE);
  assert.equal(g.cmd('p1', 'beginBanish').error.code, 'TRUE_NAME_REQUIRED');
  const { banishHold } = performBanish(g, 'p1', ['p2']);
  assert.equal(g.h.getSnapshot('p2').haunt.demon.ritual.progressMs, D.BANISH_DURATION_MS);
  const fin = g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(fin.outcome, 'DEMON_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  const end = g.h.getSnapshot('p1');
  assert.equal(end.haunt.demon.outcome, 'DEMON_BANISHED');
  assert.equal(end.round.complete, true);
  const order = [];
  for (const e of g.h.getLog()) if (order[order.length - 1] !== e.phase) order.push(e.phase);
  assert.deepEqual(order, ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE']);
});

// ---------------------------------------------------------------- 3. solo happy path
test('solo (100 HP, "solo: hard"): no circle requirement; true name + 2s Caller hold -> DEMON_BANISHED', () => {
  const g = fastForwardToR3({ seed: 23, players: ['p1'] });
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.soloHard, true);
  assert.equal(snap.haunt.soloNotice, 'solo: hard');
  assert.equal(snap.haunt.demon.maxHp, D.BOSS_HP_SOLO);
  parkDemonAt(g.h, FAR_NODE);
  const { banishHold } = performBanish(g, 'p1', []);
  const fin = g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(fin.outcome, 'DEMON_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  // begin() reports the flag too.
  const g2 = makeHarness({ players: ['p1'] });
  const b = g2.cmd('p1', 'begin');
  assert.equal(b.soloHard, true);
  assert.equal(b.soloNotice, 'solo: hard');
});

// ---------------------------------------------------------------- 4. loophole clears the signature
test('signed bargain blocks banish (CONTRACT_BINDING); the 10s mirror loophole at spine clears it and the banish completes', () => {
  const g = fastForwardToR3({ seed: 31, players: ['p1', 'p2'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const signer = recipientOf(g, 1);
  assert.equal(g.h.getSnapshot(signer).you.bargain.signed, true);
  assert.equal(g.h.getSnapshot(signer === 'p1' ? 'p2' : 'p1').you.bargain.signed, false);

  // Banish progresses but cannot complete while signed.
  const { banishHold } = performBanish(g, 'p1', ['p2']);
  const blocked = g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'RITUAL_BLOCKED', 'the acting player gets a neutral code, never CONTRACT_BINDING');
  assert.ok(g.h.getPrivateLog().some((e) => e.type === 'banish-blocked' && e.reason === 'CONTRACT_BINDING'), 'Director log keeps the real reason');
  assert.equal(g.h.getPhase(), 'R3');

  // Loophole: needs a node, a carried mirror item and a full 10s.
  g.cmd('p1', 'cancel');
  g.cmd('p2', 'cancel');
  assert.equal(g.cmd('p2', 'beginLoophole').error.code, 'WRONG_NODE');
  g.walkTo('p2', D.LOOPHOLE_NODE);
  assert.equal(g.cmd('p2', 'beginLoophole').error.code, 'MIRROR_REQUIRED');
  g.walkTo('p1', D.LOOPHOLE_NODE);
  const lh = g.cmd('p1', 'beginLoophole');
  assert.equal(lh.ok, true, JSON.stringify(lh));
  assert.equal(lh.itemId, 'bagua-mirror');
  assert.equal(g.cmd('p2', 'beginLoophole').error.code, 'LOOPHOLE_IN_PROGRESS');
  for (let i = 0; i < 9; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: lh.channelId }).ok, true);
  }
  assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1000);
  const done = g.cmd('p1', 'finishLoophole', { channelId: lh.channelId });
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.deepEqual(Object.keys(done).sort(), ['completed', 'nodeId', 'ok'], 'finishLoophole is plain success: no `broken` flag');
  assert.equal(g.h.getSnapshot(signer).you.bargain.signed, false, 'signature cleared');
  assert.ok(g.h.getPrivateLog().some((e) => e.type === 'bargain-broken'));

  // Same ritual now completes.
  const again = performBanish(g, 'p1', ['p2']);
  const fin = g.cmd('p1', 'finishBanish', { channelId: again.banishHold.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('loophole mirror requirement: loopholeMirrorWaiver lifts it; mirror carried only by another player still blocks', () => {
  const g = fastForwardToR3({ seed: 33, players: ['p1', 'p2'], loopholeMirrorWaiver: true });
  assert.equal(g.h.getSnapshot('p2').haunt.demon.loopholeMirrorRequired, false);
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p2', D.LOOPHOLE_NODE); // p2 carries nothing
  const lh = g.cmd('p2', 'beginLoophole');
  assert.equal(lh.ok, true, 'waiver: no mirror needed');
  holdFor(g, 'p2', lh.channelId, D.LOOPHOLE_DURATION_MS);
  const done = g.cmd('p2', 'finishLoophole', { channelId: lh.channelId });
  assert.equal(done.ok, true);
  assert.equal('broken' in done, false, 'the result never says whether anything was signed');
  const g2 = fastForwardToR3({ seed: 33, players: ['p1', 'p2'] });
  assert.equal(g2.h.getSnapshot('p2').haunt.demon.loopholeMirrorRequired, true);
});

// ---------------------------------------------------------------- 5. majority-sign loss, minority + solo are safe
test('R3 majority-sign (2 of 3 living) inherited from R1/R2 fails with DEMON_BARGAIN_MAJORITY once the 20s grace runs out', () => {
  const g = fastForwardToR3({ seed: 37, players: ['p1', 'p2', 'p3'], allowFail: true, answers: { 1: 'signBargain', 2: 'signBargain' } });
  assert.notEqual(recipientOf(g, 1), recipientOf(g, 2), 'a different player hears each round (DRAFT)');
  parkDemonAt(g.h, FAR_NODE);
  assert.equal(g.h.getPhase(), 'R3', 'an INHERITED majority is not an instant loss');
  g.advance(D.R3_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.demon.outcome, 'DEMON_BARGAIN_MAJORITY');
  const failed = g.h.getLog().find((e) => e.type === 'failed');
  assert.equal(failed.outcome, 'DEMON_BARGAIN_MAJORITY');
  assert.equal(failed.reason, 'bargain-majority');
});

test('one signature in three is not a majority, and a solo signature is never an instant loss but blocks the banish', () => {
  const g = fastForwardToR3({ seed: 39, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain' } });
  assert.equal(g.h.getPhase(), 'R3');

  const solo = fastForwardToR3({ seed: 41, players: ['p1'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  assert.equal(solo.h.getPhase(), 'R3', 'solo has no majority (OQ-12 open)');
  assert.equal(solo.h.getSnapshot('p1').you.bargain.signed, true);
  parkDemonAt(solo.h, FAR_NODE);
  const { banishHold } = performBanish(solo, 'p1', []);
  assert.equal(solo.cmd('p1', 'finishBanish', { channelId: banishHold.channelId }).error.code, 'RITUAL_BLOCKED');
  // Until the loophole is held by the same player.
  solo.cmd('p1', 'cancel');
  const lh = solo.cmd('p1', 'beginLoophole');
  assert.equal(lh.ok, true, JSON.stringify(lh));
  for (let i = 0; i < 10; i += 1) {
    solo.advance(1000);
    solo.cmd('p1', 'holdAck', { channelId: lh.channelId });
  }
  assert.equal(solo.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, true);
  const again = performBanish(solo, 'p1', []);
  assert.equal(solo.cmd('p1', 'finishBanish', { channelId: again.banishHold.channelId }).outcome, 'DEMON_BANISHED');
});

// ---------------------------------------------------------------- 6. bargain offers: one per round, private commands
test('one whisper offer per round to one living player; refuse/sign only by the whispered player; unanswered offers expire', () => {
  const g = setupPrepAndStartR1({ seed: 43, players: ['p1', 'p2', 'p3'] });
  const offers1 = g.h.getDirectorSnapshot().director.bargain.offers;
  assert.equal(offers1.length, 1);
  const r1 = offers1[0].recipientId;
  const others = ['p1', 'p2', 'p3'].filter((p) => p !== r1);
  for (const o of others) {
    assert.equal(g.cmd(o, 'signBargain').error.code, 'OFFER_STALE');
    assert.equal(g.cmd(o, 'refuseBargain').error.code, 'OFFER_STALE');
  }
  assert.equal(g.h.getSnapshot(r1).you.bargain.offer.round, 1);
  assert.ok(D.BARGAIN_TEXTS.some((t) => t.text === g.h.getSnapshot(r1).you.bargain.offer.text));
  const ref = g.cmd(r1, 'refuseBargain');
  assert.equal(ref.ok, true);
  assert.equal(g.h.getSnapshot(r1).you.bargain.offer, null);
  assert.equal(g.cmd(r1, 'signBargain').error.code, 'OFFER_STALE', 'already answered');
  assert.equal(g.h.getSnapshot(r1).you.bargain.signed, false);

  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  const r2 = recipientOf(g, 2);
  assert.notEqual(r2, r1, 'players not yet whispered to are preferred');
  // Leave R2 unanswered: the offer expires with the round.
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  const offers = g.h.getDirectorSnapshot().director.bargain.offers;
  assert.deepEqual(offers.map((o) => [o.round, o.status]), [[1, 'REFUSED'], [2, 'EXPIRED']]);
  assert.equal(g.cmd(r2, 'signBargain').error.code, 'OFFER_STALE', 'breather: no live offer');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(offers.length + 1, g.h.getDirectorSnapshot().director.bargain.offers.length, 'exactly one new offer in R3');
});

test('matchNonce (host CSPRNG) seeds the whisper pick: same nonce reproduces, nonces can differ', () => {
  const pick = (matchNonce) => {
    const g = setupPrepAndStartR1({ seed: 47, players: ['p1', 'p2', 'p3', 'p4'], matchNonce });
    return recipientOf(g, 1);
  };
  assert.equal(pick(5), pick(5));
  const seen = new Set();
  for (let n = 1; n <= 12; n += 1) seen.add(pick(n));
  assert.ok(seen.size > 1, 'different nonces choose different recipients');
  assert.equal(pick('abc'), pick('abc'));
});

// ---------------------------------------------------------------- 7. circle break pauses + marks weakest
test('circle break (release) pauses the ritual with progress kept and marks the weakest living player; re-forming resumes', () => {
  const g = fastForwardToR3({ seed: 53, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  tweakPlayers(g.h, (p) => { if (p.id === 'p3') p.hp = 30; });
  g.walkTo('p1', D.BANISH_NODE);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  g.walkTo('p2', D.CIRCLE_NODE);
  g.walkTo('p3', D.CIRCLE_NODE);
  const c2 = g.cmd('p2', 'beginCircle');
  const c3 = g.cmd('p3', 'beginCircle');
  const b = g.cmd('p1', 'beginBanish');
  assert.equal(b.ok, true);
  g.advance(1000);
  for (const [pid, ch] of [['p1', b.channelId], ['p2', c2.channelId], ['p3', c3.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.progressMs, 1000);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.markedId, null);

  assert.equal(g.cmd('p2', 'cancel').ok, true); // a circle holder releases
  const paused = g.h.getSnapshot('p1').haunt.demon;
  assert.equal(paused.ritual.paused, true);
  assert.equal(paused.ritual.progressMs, 1000, 'progress kept');
  assert.equal(paused.reaper.markedId, 'p3', 'weakest living player (30 HP) is marked');
  assert.equal(paused.reaper.tags, 0);
  assert.equal(g.cmd('p1', 'finishBanish', { channelId: b.channelId }).error.code, 'RITUAL_BLOCKED');
  assert.equal(g.h.getPhase(), 'R3', 'paused, not completed');
  g.advance(1000); // no progress while broken
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.progressMs, 1000);
  assert.ok(g.h.getLog().some((e) => e.type === 'ritual-paused' && e.playerId === 'p2'));
  assert.ok(g.h.getLog().some((e) => e.type === 'reaper-marked' && e.playerId === 'p3'));

  // Re-form: p2 holds again, p1 and p3 keep leases alive; 1s more completes the ritual.
  const c2b = g.cmd('p2', 'beginCircle');
  assert.equal(c2b.ok, true);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  g.cmd('p3', 'holdAck', { channelId: c3.channelId });
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.progressMs, 2000);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.paused, false);
  const fin = g.cmd('p1', 'finishBanish', { channelId: b.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(c2.ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('circle break by leaving the node, by disconnect and by being downed; ties for weakest are seeded and reproducible', () => {
  const run = (how) => {
    const g = fastForwardToR3({ seed: 59, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    g.walkTo('p1', D.BANISH_NODE);
    g.cmd('p1', 'speakTrueName');
    g.walkTo('p2', D.CIRCLE_NODE);
    g.walkTo('p3', D.CIRCLE_NODE);
    g.cmd('p2', 'beginCircle');
    g.cmd('p3', 'beginCircle');
    assert.equal(g.cmd('p1', 'beginBanish').ok, true);
    g.advance(500);
    if (how === 'leave') g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
    if (how === 'disconnect') g.h.setConnected('p2', false, g.getNow());
    if (how === 'downed') {
      // Real damage ordering: a lethal Demon hit on a circle holder (no injected `downed`).
      tweakPlayers(g.h, (p) => { if (p.id === 'p2') p.hp = 10; });
      armMelee(g, 'p2', D.CIRCLE_NODE, 300);
      g.advance(300);
      assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true);
    }
    g.advance(10);
    const d = g.h.getSnapshot('p1').haunt.demon;
    return { paused: d.ritual.paused, marked: d.reaper.markedId, tags: d.reaper.tags, phase: g.h.getPhase() };
  };
  for (const how of ['leave', 'disconnect']) {
    const r = run(how);
    assert.equal(r.paused, true, how);
    assert.ok(r.marked, `${how}: a weakest living player is marked`);
    assert.equal(r.phase, 'R3');
    assert.deepEqual(run(how), r, `${how}: seeded tie-break is reproducible`);
  }
  const r = run('downed');
  assert.equal(r.paused, true, 'downed holder pauses the ritual');
  assert.ok(r.marked === 'p1' || r.marked === 'p3', 'a downed holder is not "living": weakest is chosen among the living');
  assert.equal(r.tags, 0, 'the lethal circle hit is not a first Reaper tag');
});

// ---------------------------------------------------------------- 8. Reaper third tag
test('marked player tagged a third time in R3 -> FAILED DEMON_REAPER_TAKEN', () => {
  const g = fastForwardToR3({ seed: 61, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  tweakPlayers(g.h, (p) => { if (p.id === 'p2') p.hp = 90; });
  g.walkTo('p1', D.BANISH_NODE);
  g.cmd('p1', 'speakTrueName');
  g.walkTo('p2', D.CIRCLE_NODE);
  g.cmd('p2', 'beginCircle');
  assert.equal(g.cmd('p1', 'beginBanish').ok, true);
  g.advance(200);
  g.cmd('p2', 'cancel'); // circle break -> p2 (90 HP) is the weakest living player
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.markedId, 'p2');
  g.walkTo('p1', 'hall'); // p2 alone near the Demon
  tweakPlayers(g.h, (p) => { p.hp = 100; if (p.id === 'p2') p.hp = 100; });

  let cycles = 0;
  while (g.h.getPhase() === 'R3' && cycles < 8) {
    tweakPlayers(g.h, (p) => { if (p.id === 'p2') p.hp = 100; });
    armDash(g, 'p2'); // 3 heard pings -> telegraphed Noise Dash at the marked player
    g.advance(D.DASH_TELEGRAPH_MS);
    cycles += 1;
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.demon.outcome, 'DEMON_REAPER_TAKEN');
  assert.equal(snap.haunt.demon.reaper.tags, D.REAPER_MAX_TAGS);
  assert.ok(g.h.getLog().filter((e) => e.type === 'reaper-tagged').length >= 3);
});

// ---------------------------------------------------------------- 9. Noise Dash: pings, dodge, hit
test('Noise Dash: 3 heard pings arm a telegraphed dash; physical sidestep dodges (0 HP, no tag), un-dodged hit is 20 HP', () => {
  const g = fastForwardToR3({ seed: 67, players: ['p1', 'p2'] });
  parkDemonAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.noisePingsToDash, 3);

  const atk = armDash(g, 'p1');
  assert.equal(atk.hitInMs, D.DASH_TELEGRAPH_MS - 10, 'the telegraph starts at the arming instant (armDash then advanced 10ms)');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.noisePings, 0, 'pings spent by the dash');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.dashArmed, false);

  // Too early (< 500 ms into the telegraph) still dodges; LAST_MOMENT stumbles the Demon.
  g.advance(900);
  const dodge = g.cmd('p1', 'sidestep');
  assert.equal(dodge.ok, true);
  assert.equal(dodge.dodgedNoiseDash, true);
  assert.equal(dodge.timing, 'LAST_MOMENT');
  assert.equal(dodge.outcome, 'stumble');
  assert.equal(g.h.getSnapshot('p1').you.hp, D.PLAYER_HP, '0 HP lost');
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 0);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');

  // Un-dodged: the Demon lands on the target's node and deals 20 (LOCKED).
  g.advance(D.ATTACK_CONFIG.STUMBLE_MS + 100);
  const g2 = fastForwardToR3({ seed: 67, players: ['p1', 'p2'] });
  armDash(g2, 'p1');
  const hpBefore = g2.h.getSnapshot('p1').you.hp;
  g2.advance(D.DASH_TELEGRAPH_MS);
  assert.equal(g2.h.getSnapshot('p1').you.hp, hpBefore - D.DEMON_DASH_DAMAGE);
  assert.ok(g2.h.getLog().some((e) => e.type === 'attack-resolved' && e.kind === 'demon-dash' && e.outcome === 'hit'));
  assert.equal(g2.h.getSnapshot('p1').haunt.demon.hp, 200, 'HP is vestigial');
  // The pose-driven host path: sidestep with no incoming dash is rejected, not punished.
  assert.equal(g2.cmd('p2', 'sidestep').error.code, 'NO_CHARGE');
});

// ---------------------------------------------------------------- 10. Shield: RIGHT PALM UP
test('palm shield blocks exactly 1 physical hit, 10s cooldown; a blocked hit is no damage, no Reaper tag and no stun-window input', () => {
  const g = fastForwardToR3({ seed: 71, players: ['p1', 'p2'] });
  const cp = g.h.checkpoint();
  cp.reaper.markedId = 'p1';
  g.h.restore(cp);

  armDash(g, 'p1');
  const raised = g.cmd('p1', 'raiseShield');
  assert.equal(raised.ok, true);
  assert.equal(g.h.getSnapshot('p1').you.shield.up, true);
  assert.equal(g.h.getSnapshot('p2').players.find((p) => p.id === 'p1').shieldUp, true);
  assert.equal(g.cmd('p1', 'raiseShield').error.code, 'SHIELD_COOLDOWN');
  g.advance(D.DASH_TELEGRAPH_MS);
  const after = g.h.getSnapshot('p1');
  assert.equal(after.you.hp, D.PLAYER_HP, 'blocked');
  assert.equal(after.you.shield.up, false, 'one hit only');
  assert.equal(after.haunt.demon.blockedHits, 1);
  assert.equal(after.haunt.demon.reaper.tags, 0, 'blocked hit is not a tag');
  assert.equal(after.haunt.demon.suppressionWindowDamage, 0, 'blocked hit never counts toward the stun threshold');
  assert.ok(g.h.getLog().some((e) => e.type === 'hit-blocked' && e.playerId === 'p1'));

  // Cooldown holds for 10s from the raise, then the palm works again.
  assert.equal(g.cmd('p1', 'raiseShield').error.code, 'SHIELD_COOLDOWN');
  parkDemonAt(g.h, FAR_NODE);
  g.advance(D.SHIELD_COOLDOWN_MS);
  assert.equal(g.cmd('p1', 'raiseShield').ok, true);
  g.advance(D.SHIELD_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').you.shield.up, false, 'an unused raised palm times out');

  // Second dash with no shield lands: tag counts now.
  parkDemonAt(g.h, 'mouth');
  armDash(g, 'p1');
  g.advance(D.DASH_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, D.PLAYER_HP - D.DEMON_DASH_DAMAGE);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.tags, 1);
});

// ---------------------------------------------------------------- 11. threshold stun, HP vestigial, Static Mind
test('damage only stuns: 50 in 5s suppresses the Demon 12s, HP stays vestigial, recovery re-arms it; R2 stun is 2s', () => {
  const g = fastForwardToR3({ seed: 73, players: ['p1', 'p2'] });
  parkDemonAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('demon'), true);
  assert.equal(g.cmd('p1', 'hitDemon', { amount: 0 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'hitDemon', { amount: 30 }).suppressed, false);
  g.advance(D.SUPPRESS_WINDOW_MS + 1);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.suppressionWindowDamage, 0);
  assert.equal(g.cmd('p1', 'hitDemon', { amount: 30 }).suppressed, false);
  const hit = g.cmd('p1', 'hitDemon', { amount: 20 });
  assert.equal(hit.suppressed, true);
  assert.equal(hit.hp, 200, 'HP vestigial: damage never kills or wins');
  assert.equal(g.h.getSnapshot('p1').haunt.strikeTargets.includes('demon'), false);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.suppressedRemainingMs, D.SUPPRESSED_DURATION_MS);
  g.advance(D.SUPPRESSED_DURATION_MS);
  const rec = g.h.getSnapshot('p1').haunt.demon;
  assert.equal(rec.suppressed, false);
  assert.equal(rec.hp, 200);
  assert.equal(g.h.getPhase(), 'R3');
  assert.ok(g.h.getLog().some((e) => e.type === 'demon-recovered'));
});

test('R2: the same 50-damage-in-5s threshold stuns the active Demon for 2s (not the 12s R3 suppression)', () => {
  const g = toR2({ seed: 73, players: ['p1', 'p2'] });
  assert.equal(g.h.getPhase(), 'R2');
  parkDemonAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'hitDemon', { amount: 30 }).stunned, false);
  const hit = g.cmd('p1', 'hitDemon', { amount: 20 });
  assert.equal(hit.stunned, true);
  assert.equal(hit.suppressed, false, 'R2 is a stun, never the R3 suppression');
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');
  assert.ok(g.h.getLog().some((e) => e.type === 'demon-stunned' && e.durationMs === D.R2_STUN_MS && e.phase === 'R2'));
  g.advance(D.R2_STUN_MS);
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stunned', 'stun is over after 2s');
  assert.equal(g.h.getPhase(), 'R2');
});

test('Static Mind: R3 taunt every 15s costs 20 Sanity and never Health', () => {
  const g = fastForwardToR3({ seed: 79, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  const hpBefore = g.h.getSnapshot('p1').players.map((p) => p.hp);
  g.advance(D.TAUNT_EVERY_MS);
  const taunts = g.h.getLog().filter((e) => e.type === 'static-mind-taunt');
  assert.equal(taunts.length, 1);
  assert.equal(taunts[0].sanity, D.PLAYER_SANITY - D.TAUNT_SANITY_DAMAGE);
  const snap = g.h.getSnapshot('p1');
  assert.deepEqual(snap.players.map((p) => p.hp), hpBefore, 'taunts do no Health damage');
  assert.equal(snap.players.reduce((a, p) => a + (D.PLAYER_SANITY - p.sanity), 0), D.TAUNT_SANITY_DAMAGE);
  g.advance(D.TAUNT_EVERY_MS);
  assert.equal(g.h.getLog().filter((e) => e.type === 'static-mind-taunt').length, 2);
});

// ---------------------------------------------------------------- 12. all-downed loss, revive
test('revive + cancelRevive restore a downed player to 50 HP; wiping everyone fails with PARTY_WIPED', () => {
  const g = fastForwardToR3({ seed: 83, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'hall-fork');
  const cp = g.h.checkpoint();
  const p2 = cp.players.find((p) => p.id === 'p2');
  p2.hp = 0;
  p2.downed = true;
  g.h.restore(cp);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').targetId, 'p2');
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(D.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p2').you.downed, false);
  assert.equal(g.h.getSnapshot('p2').you.hp, D.REVIVE_HP);

  const solo = fastForwardToR3({ seed: 84, players: ['p1'] });
  tweakPlayers(solo.h, (p) => { p.hp = 10; });
  armDash(solo, 'p1');
  solo.advance(D.DASH_TELEGRAPH_MS);
  assert.equal(solo.h.getPhase(), 'FAILED');
  const snap = solo.h.getSnapshot('p1');
  assert.equal(snap.haunt.demon.outcome, 'PARTY_WIPED');
  assert.equal(snap.you.downed, true);
});

// ---------------------------------------------------------------- 13. STOP
test('Safety A2: allStop latches STOPPED, cancels holds, rejects stale generations, host-only resume restores R3', () => {
  const g = fastForwardToR3({ seed: 89, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.BANISH_NODE);
  g.cmd('p1', 'speakTrueName');
  const b = g.cmd('p1', 'beginBanish');
  assert.equal(b.ok, true);
  const gen0 = g.h.getStopGeneration();
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen0 + 1);
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
  assert.equal(g.h.getSnapshot('p1').stop.stopped, true);
  assert.equal(g.h.dispatch('p1', { type: 'move', toNodeId: 'spine', commandId: 'stale', stopGeneration: gen0 }, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'STOPPED');
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  g.advance(60000); // frozen: no taunts, no timers
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.callerId, 'p1', 'ritual progress survives the stop');
  assert.equal(g.h.forceAllStop('server', g.getNow()).ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
});

test('Safety A2: host-drop pause freezes the play clock until the host reconnects; tracking loss pauses actions', () => {
  const g = fastForwardToR3({ seed: 91, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  const vt = g.h.getNow();
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.pauseReason, 'host-disconnected');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'HOST_PAUSED');
  g.advance(30000);
  assert.equal(g.h.getNow(), vt);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
});

// ---------------------------------------------------------------- 14. shop / coins / professions
test('breather shop: round-clear coins, profession effects, bag capacity, items used in the next round', () => {
  const g = makeHarness({ seed: 97, players: ['p1', 'p2'] });
  assert.equal(g.cmd('p1', 'selectProfession', { professionId: 'investor' }).ok, true);
  assert.equal(g.cmd('p2', 'selectProfession', { professionId: 'karen' }).ok, true);
  assert.equal(g.cmd('p1', 'selectProfession', { professionId: 'nope' }).error.code, 'INVALID_PROFESSION');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'selectProfession', { professionId: 'karen' }).error.code, 'WRONG_PHASE');
  assert.equal(g.h.getSnapshot('p1').you.coins, 10, 'investor starts with +10');
  g.walkTo('p1', 'hall-fork');
  g.cmd('p1', 'pickupItem', { itemId: 'bagua-mirror' });
  g.walkTo('p1', 'corner-a');
  g.cmd('p1', 'pickupItem', { itemId: 'banish-sigil' });
  assert.equal(g.h.getSnapshot('p1').you.coins, 30, 'first discovery of each item pays 10');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'medkit' }).error.code, 'WRONG_PHASE');
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p1').you.coins, 30 + D.ROUND_CLEAR_COINS);
  assert.equal(g.h.getSnapshot('p1').haunt.shop.open, true);
  assert.equal(g.cmd('p2', 'shopBuy', { itemId: 'brick' }).ok, true);
  assert.equal(g.cmd('p2', 'shopBuy', { itemId: 'medkit' }).error.code, 'INSUFFICIENT_COINS');
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'shield' }).ok, true);
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'snack' }).error.code, 'INSUFFICIENT_COINS');
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'brick' }).ok, true);
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'medkit' }).error.code, 'BAG_FULL');
  assert.equal(g.cmd('p1', 'shopBuy', { itemId: 'bogus' }).error.code, 'INVALID_ITEM');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  // Spotter Handshake (shop "shield") saves one lethal hit; the palm shield is a separate pose action.
  assert.equal(g.cmd('p1', 'useItem', { itemId: 'shield' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.spotterArmed, true);
  assert.equal(g.cmd('p2', 'useItem', { itemId: 'brick', targetId: 'nothing' }).error.code, 'NOT_IN_WAVE');
});

// ---------------------------------------------------------------- 15. determinism, checkpoint, expireSeat
test('seeded determinism and mid-ritual checkpoint/restore (bargain state included) finish identically', () => {
  const play = (withRestore) => {
    const g = fastForwardToR3({ seed: 101, players: ['p1', 'p2', 'p3'], matchNonce: 77, answers: { 1: 'signBargain' } });
    parkDemonAt(g.h, FAR_NODE);
    const first = g.h.getDirectorSnapshot().director.bargain;
    // Break the contract first so the banish can finish.
    g.walkTo('p1', D.LOOPHOLE_NODE);
    const lh = g.cmd('p1', 'beginLoophole');
    for (let i = 0; i < 10; i += 1) {
      g.advance(1000);
      g.cmd('p1', 'holdAck', { channelId: lh.channelId });
    }
    assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, true);
    g.cmd('p1', 'speakTrueName');
    g.walkTo('p2', D.CIRCLE_NODE);
    g.walkTo('p3', D.CIRCLE_NODE);
    const c2 = g.cmd('p2', 'beginCircle');
    const c3 = g.cmd('p3', 'beginCircle');
    const b = g.cmd('p1', 'beginBanish');
    g.advance(1000);
    if (withRestore) {
      const cp = g.h.checkpoint();
      g.h.restore(JSON.parse(JSON.stringify(cp)));
    }
    g.cmd('p2', 'holdAck', { channelId: c2.channelId });
    g.cmd('p3', 'holdAck', { channelId: c3.channelId });
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    g.advance(1000);
    const fin = g.cmd('p1', 'finishBanish', { channelId: b.channelId });
    assert.equal(fin.ok, true, JSON.stringify(fin));
    return { first, snap: g.h.getSnapshot('p1'), dir: g.h.getDirectorSnapshot().director, log: g.h.getLog(), plog: g.h.getPrivateLog() };
  };
  const a = play(false);
  const b = play(false);
  const c = play(true);
  assert.equal(hash(a), hash(b), 'same inputs -> identical snapshots, logs and private log');
  assert.equal(hash(a.snap), hash(c.snap), 'restore mid-ritual changes nothing');
  assert.equal(hash(a.dir), hash(c.dir), 'bargain state survives checkpoint/restore');
  assert.ok(a.first.signedIds.length === 1);
});

test('expireSeat returns carried items to the floor and promotes the next host', () => {
  const g = fastForwardToR3({ seed: 103, players: ['p1', 'p2'] });
  assert.ok(g.h.getSnapshot('p1').you.inventory.includes('bagua-mirror'));
  g.h.setConnected('p1', false, g.getNow());
  const res = g.h.expireSeat('p1', g.getNow() + 1);
  assert.equal(res.expired, true);
  assert.equal(res.promotedHost, 'p2');
  const snap = g.h.getSnapshot('p2');
  assert.equal(snap.items.find((i) => i.id === 'bagua-mirror').state, 'STAGED');
  assert.equal(snap.haunt.host, 'p2');
});

// ---------------------------------------------------------------- 16. STRICT privacy of the Two Books whisper
function stripOwnBargain(snap) {
  const c = JSON.parse(JSON.stringify(snap));
  if (c.you) delete c.you.bargain;
  return c;
}

function hostStatus(h) {
  // Mirrors host/src/unified-haunt.ts: status = snapshot.haunt telemetry + recentEvents(getRecentLog(12)).
  const s = h.getSnapshot('p1');
  return { haunt: s.haunt, round: s.round, creature: s.creature, recentEvents: h.getRecentLog(12) };
}

function collectViews(g, ids, bucket) {
  for (const id of [...ids, null]) bucket.push([id, stripOwnBargain(g.h.getSnapshot(id))]);
  bucket.push(['status', hostStatus(g.h)]);
  bucket.push(['log', g.h.getLog()]);
  bucket.push(['recent', g.h.getRecentLog(50)]);
}

function privacyRun(matchNonce) {
  const ids = ['p1', 'p2', 'p3'];
  const g = makeHarness({ seed: 107, players: ids, matchNonce });
  const views = [];
  const own = []; // every viewer's own bargain view over time
  const record = () => {
    collectViews(g, ids, views);
    for (const id of ids) own.push([id, g.h.getSnapshot(id).you.bargain]);
  };
  const recipients = {};
  g.cmd('p1', 'begin');
  record();
  g.walkTo('p1', 'hall-fork');
  g.cmd('p1', 'pickupItem', { itemId: 'bagua-mirror' });
  g.walkTo('p1', 'corner-a');
  g.cmd('p1', 'pickupItem', { itemId: 'banish-sigil' });
  g.cmd('p1', 'start');
  record();
  const answer = (round, type) => {
    const who = recipientOf(g, round);
    recipients[round] = who;
    // Every non-recipient is probed too: they only ever see the generic error.
    for (const id of ids) if (id !== who) assert.equal(g.cmd(id, 'signBargain').error.code, 'OFFER_STALE');
    record();
    if (type) assert.equal(g.cmd(who, type).ok, true);
    record();
  };
  answer(1, 'signBargain');
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  record();
  g.cmd('p1', 'skipBreather');
  answer(2, 'refuseBargain');
  parkDemonAt(g.h, FAR_NODE);
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R3');
  answer(3, null); // left unanswered
  parkDemonAt(g.h, FAR_NODE);
  record();
  // Break whatever is signed (the public loophole result must not reveal it), then banish.
  g.walkTo('p1', D.LOOPHOLE_NODE);
  const lh = g.cmd('p1', 'beginLoophole');
  for (let i = 0; i < 10; i += 1) {
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: lh.channelId });
    record();
  }
  g.cmd('p1', 'finishLoophole', { channelId: lh.channelId });
  record();
  const { banishHold } = performBanish(g, 'p1', ['p2', 'p3']);
  record();
  assert.equal(g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  record();
  return { g, views, own, recipients };
}

test('STRICT PRIVACY: the whisper recipient and text never appear in public snapshots, other players, players[], logs, recentEvents or status', () => {
  const nonceA = 3;
  const first = (n) => recipientOf(setupPrepAndStartR1({ seed: 107, players: ['p1', 'p2', 'p3'], matchNonce: n }), 1);
  let nonceB = 4;
  for (let tries = 0; first(nonceB) === first(nonceA); tries += 1) {
    assert.ok(tries < 40, 'could not find a nonce with a different recipient');
    nonceB += 1;
  }
  const A = privacyRun(nonceA);
  const B = privacyRun(nonceB);
  assert.notDeepEqual(A.recipients, B.recipients, 'the two nonces whisper to different players (test is meaningful)');

  for (const run of [A, B]) {
    const blob = JSON.stringify(run.views);
    for (const t of D.BARGAIN_TEXTS) {
      assert.equal(blob.includes(t.text), false, 'bargain text leaked into a public view');
      assert.equal(blob.includes(t.id), false, 'bargain text id leaked into a public view');
    }
    // No bargain-ish key anywhere in public structures (recursive walk below; the views array's own keys are just indexes).
    const keys = new Set();
    const walk = (o) => {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); }
    };
    walk(run.views.map(([, v]) => v));
    for (const k of keys) assert.equal(/bargain|whisper|recipient|signed|offer/i.test(k), false, `public key ${k} mentions the bargain`);
    // Public logs carry no bargain event type at all.
    for (const e of run.g.h.getLog()) assert.equal(/bargain|whisper|offer|sign/i.test(e.type), false, e.type);
    // Private info exists, and only in the Director view / private log.
    const dir = run.g.h.getDirectorSnapshot();
    assert.equal(dir.director.bargain.offers.length, 3);
    assert.ok(run.g.h.getPrivateLog().some((e) => e.type === 'bargain-offered'));
    assert.equal(JSON.stringify(run.g.h.getSnapshot('p1')).includes('"director"'), false, 'normal snapshot has no director block');

    // Each player's own view: only the whispered player ever sees an offer, and only in their own you.bargain.
    for (const [id, b] of run.own) {
      assert.deepEqual(Object.keys(b).sort(), ['offer', 'signed'], 'identical shape for every viewer');
      assert.equal(typeof b.signed, 'boolean');
      if (b.offer) assert.deepEqual(Object.keys(b.offer).sort(), ['offerId', 'round', 'text', 'textId']);
    }
    for (const round of [1, 2, 3]) {
      const who = run.recipients[round];
      assert.ok(run.own.some(([id, b]) => id === who && b.offer && b.offer.round === round), `recipient sees round ${round}`);
      assert.ok(run.own.every(([id, b]) => id === who || !b.offer || b.offer.round !== round), 'no one else ever sees that round');
    }
    // A player who was never whispered to in R3 sees the neutral shape.
    const idle = ['p1', 'p2', 'p3'].find((id) => id !== run.recipients[3]);
    assert.deepEqual(run.g.h.getSnapshot(idle).you.bargain.offer, null);
  }

  // Strongest check: with different recipients (and different players signing/refusing), every PUBLIC view is
  // byte-identical -> the recipient identity carries zero information in any public structure.
  assert.equal(A.views.length, B.views.length);
  for (let i = 0; i < A.views.length; i += 1) {
    assert.equal(A.views[i][0], B.views[i][0]);
    assert.deepEqual(A.views[i][1], B.views[i][1], `public view #${i} (${A.views[i][0]}) differs by recipient`);
  }
});

test('STRICT PRIVACY: signing, refusing and breaking the contract change no public structure', () => {
  const ids = ['p1', 'p2', 'p3'];
  const g = setupPrepAndStartR1({ seed: 109, players: ids, matchNonce: 9 });
  const who = recipientOf(g, 1);
  const publicNow = () => ids.concat([null]).map((id) => stripOwnBargain(g.h.getSnapshot(id)))
    .concat([hostStatus(g.h), g.h.getLog()]);
  const before = publicNow();
  assert.equal(g.cmd(who, 'signBargain').ok, true);
  assert.deepEqual(publicNow(), before, 'signing is invisible to the public');
  // The loophole finish result is private to the actor; public log omits whether anything was broken.
  const log = g.h.getLog();
  assert.equal(log.some((e) => 'broken' in e || 'signedIds' in e || 'recipientId' in e), false);
});

// ================================================================ GPT review round: regression tests (each fails on the pre-fix engine)
const ackAll = (g, holds) => { for (const [pid, channelId] of holds) assert.equal(g.cmd(pid, 'holdAck', { channelId }).ok, true); };

// Item 1 -------------------------------------------------------------------------------------------
test('R1 fix: a Caller who abandons wipes the ritual; a different Caller cannot inherit 1900ms, and no false Reaper mark follows', () => {
  const g = fastForwardToR3({ seed: 113, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.BANISH_NODE);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  const holds = [];
  for (const pid of ['p2', 'p3']) {
    g.walkTo(pid, D.CIRCLE_NODE);
    holds.push([pid, g.cmd(pid, 'beginCircle').channelId]);
  }
  const b = g.cmd('p1', 'beginBanish');
  holds.push(['p1', b.channelId]);
  g.advance(1000);
  ackAll(g, holds);
  g.advance(900);
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.progressMs, 1900);

  assert.equal(g.cmd('p1', 'cancel').ok, true); // the Caller walks away from the ritual
  assert.equal(g.h.getSnapshot('p2').haunt.demon.ritual, null, 'progress and circleFormed died with the Caller');
  assert.equal(g.cmd('p3', 'cancel').ok, true); // a circle holder lets go afterwards: nothing is "breaking"
  const d = g.h.getSnapshot('p2').haunt.demon;
  assert.equal(d.reaper.markedId, null, 'no false Reaper mark from a ritual that no longer exists');
  assert.equal(g.h.getLog().some((e) => e.type === 'ritual-paused' || e.type === 'reaper-marked'), false);

  // A different Caller (p3) starts from zero: 100ms later it is NOT done (old code: 1900 + 100 = complete).
  g.walkTo('p3', D.BANISH_NODE);
  g.walkTo('p1', D.CIRCLE_NODE);
  const c1 = g.cmd('p1', 'beginCircle');
  const b3 = g.cmd('p3', 'beginBanish');
  assert.equal(b3.ok, true, JSON.stringify(b3));
  assert.equal(b3.progressMs, 0);
  ackAll(g, [['p2', holds[0][1]], ['p1', c1.channelId], ['p3', b3.channelId]]);
  g.advance(100);
  assert.equal(g.h.getSnapshot('p3').haunt.demon.ritual.progressMs, 100);
  assert.equal(g.cmd('p3', 'finishBanish', { channelId: b3.channelId }).error.code, 'RITUAL_BLOCKED');
  assert.equal(g.h.getPhase(), 'R3');
});

test('R1 fix: the Caller leaving the node, disconnecting or being downed also wipes the ritual', () => {
  for (const how of ['leave', 'disconnect', 'downed']) {
    const g = fastForwardToR3({ seed: 117, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    g.walkTo('p2', D.BANISH_NODE);
    g.cmd('p2', 'speakTrueName');
    for (const pid of ['p1', 'p3']) {
      g.walkTo(pid, D.CIRCLE_NODE);
      g.cmd(pid, 'beginCircle');
    }
    assert.equal(g.cmd('p2', 'beginBanish').ok, true);
    g.advance(500);
    assert.ok(g.h.getSnapshot('p1').haunt.demon.ritual, `${how}: ritual exists`);
    if (how === 'leave') g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
    if (how === 'disconnect') g.h.setConnected('p2', false, g.getNow());
    if (how === 'downed') {
      tweakPlayers(g.h, (p) => { if (p.id === 'p2') p.hp = 10; });
      armMelee(g, 'p2', D.BANISH_NODE, 300);
      g.advance(300);
    }
    assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual, null, `${how}: ritual wiped`);
    assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.markedId, null, `${how}: no circle-break mark for a Caller leaving`);
  }
});

// Items 2 + 3 + 11 ---------------------------------------------------------------------------------
test('R2 fix: a signer who leaves still binds the house; the banish stays blocked until the loophole breaks the contract', () => {
  const nonce = nonceWhere(['p1', 'p2', 'p3'], 1, (who) => who !== 'p1');
  const g = fastForwardToR3({ seed: 107, players: ['p1', 'p2', 'p3'], matchNonce: nonce, answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const signer = recipientOf(g, 1);
  g.h.setConnected(signer, false, g.getNow());
  assert.equal(g.h.expireSeat(signer, g.getNow() + 1).expired, true);
  g.setNow(g.getNow() + 1); // expireSeat advanced the engine clock by 1ms: keep the harness in step
  const left = ['p1', 'p2', 'p3'].filter((id) => id !== signer);
  assert.equal(g.h.getDirectorSnapshot().director.bargain.signedIds.length, 1, 'the departed signer is still an outstanding contract');

  const { banishHold } = performBanish(g, 'p1', left.filter((id) => id !== 'p1'));
  const blocked = g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId });
  assert.equal(blocked.error.code, 'RITUAL_BLOCKED');
  assert.ok(g.h.getPrivateLog().some((e) => e.type === 'banish-blocked' && e.reason === 'CONTRACT_BINDING'));
  assert.equal(g.h.getPhase(), 'R3');

  g.cmd('p1', 'cancel');
  const lh = g.cmd('p1', 'beginLoophole');
  assert.equal(lh.ok, true, JSON.stringify(lh));
  holdFor(g, 'p1', lh.channelId, D.LOOPHOLE_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, true);
  assert.equal(g.h.getDirectorSnapshot().director.bargain.signedIds.length, 0);
  const again = performBanish(g, 'p1', left.filter((id) => id !== 'p1'));
  assert.equal(g.cmd('p1', 'finishBanish', { channelId: again.banishHold.channelId }).outcome, 'DEMON_BANISHED');
});

test('R2 fix: majority counts LIVING signers among LIVING seats only (a departed signer is not a vote)', () => {
  const g = fastForwardToR3({ seed: 119, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const signers = g.h.getDirectorSnapshot().director.bargain.signedIds;
  assert.equal(signers.length, 2, 'inherited 2-of-3 majority');
  const leaver = signers.find((id) => id !== 'p1') || signers[0];
  g.h.setConnected(leaver, false, g.getNow());
  g.h.expireSeat(leaver, g.getNow() + 1);
  g.advance(D.R3_GRACE_MS + 5000); // well past the grace window
  assert.equal(g.h.getPhase(), 'R3', 'one living signer among two living seats is not a majority');
});

test('R3 fix: a flaky unsigned phone inside the reconnect grace does not create a majority; losing the seat at expiry does', () => {
  const g = fastForwardToR3({ seed: 121, players: ['p1', 'p2', 'p3', 'p4'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const r3 = recipientOf(g, 3);
  assert.equal(g.cmd(r3, 'signBargain').ok, true);
  assert.equal(g.h.getPhase(), 'R3', '2 of 4 living is not a majority');
  const signed = new Set(g.h.getDirectorSnapshot().director.bargain.signedIds);
  assert.equal(signed.size, 2);
  const flaky = ['p2', 'p3', 'p4'].find((id) => !signed.has(id));
  g.h.setConnected(flaky, false, g.getNow());
  assert.equal(g.h.getPhase(), 'R3', 'old engine: instant loss (2 of 3 up)');
  parkDemonAt(g.h, FAR_NODE);
  g.advance(D.DISCONNECT_GRACE_MS - 1000);
  g.h.setConnected(flaky, true, g.getNow()); // reconnects in time: nothing happens
  assert.equal(g.h.getPhase(), 'R3');
  g.h.setConnected(flaky, false, g.getNow());
  parkDemonAt(g.h, FAR_NODE);
  g.advance(D.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(1); // the seat leaves the living count NOW: 2 of 3 signed
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.outcome, 'DEMON_BARGAIN_MAJORITY');
});

test('R3 fix: a revive that restores a signer creates a majority and is judged at once', () => {
  const g = fastForwardToR3({ seed: 123, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const a = recipientOf(g, 1);
  const r3 = recipientOf(g, 3);
  assert.notEqual(a, r3);
  tweakPlayers(g.h, (p) => { p.nodeId = 'hall'; if (p.id === a) { p.hp = 0; p.downed = true; } }); // the R1 signer is down: seats = the other two
  assert.equal(g.cmd(r3, 'signBargain').ok, true);
  assert.equal(g.h.getPhase(), 'R3', '1 signer of 2 living seats is not a majority');
  const reviver = ['p1', 'p2', 'p3'].find((id) => id !== a);
  assert.equal(g.cmd(reviver, 'revive', { targetId: a }).ok, true);
  g.advance(D.REVIVE_MS);
  assert.equal(g.h.getPhase(), 'FAILED', 'revive brings back a signer: 2 of 3 living, judged at the revive');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.outcome, 'DEMON_BARGAIN_MAJORITY');
});

test('R11 grace: an INHERITED majority gets 20s to hold the loophole; a majority created inside R3 loses immediately; ALL-STOP freezes the clock', () => {
  // (a) inherited + loophole inside the window = saved.
  const a = fastForwardToR3({ seed: 125, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  parkDemonAt(a.h, FAR_NODE);
  assert.equal(a.h.getPhase(), 'R3');
  assert.ok(a.h.getDirectorSnapshot().director.bargain.graceRemainingMs > 0);
  assert.equal(/grace/i.test(JSON.stringify(a.h.getSnapshot('p1'))), false, 'the grace timer is Director-only');
  a.walkTo('p1', D.LOOPHOLE_NODE);
  const lh = a.cmd('p1', 'beginLoophole');
  assert.equal(lh.ok, true, JSON.stringify(lh));
  holdFor(a, 'p1', lh.channelId, D.LOOPHOLE_DURATION_MS);
  assert.equal(a.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, true);
  a.advance(D.R3_GRACE_MS);
  assert.equal(a.h.getPhase(), 'R3', 'contract broken inside the grace window');

  // (b) a majority NEWLY created in R3 (R1 signer + the R3 whisper) loses at once.
  const b = fastForwardToR3({ seed: 127, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain' } });
  parkDemonAt(b.h, FAR_NODE);
  assert.equal(b.h.getPhase(), 'R3');
  const r3 = recipientOf(b, 3);
  assert.equal(b.cmd(r3, 'signBargain').ok, true);
  assert.equal(b.h.getPhase(), 'FAILED');
  assert.equal(b.h.getSnapshot('p1').haunt.demon.outcome, 'DEMON_BARGAIN_MAJORITY');

  // (c) ALL-STOP freezes the grace on the virtual clock.
  const c = fastForwardToR3({ seed: 125, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  parkDemonAt(c.h, FAR_NODE);
  c.advance(10000);
  assert.equal(c.cmd('p2', 'allStop').ok, true);
  c.advance(120000);
  assert.equal(c.cmd('p1', 'resume').ok, true);
  parkDemonAt(c.h, FAR_NODE);
  c.advance(9999);
  assert.equal(c.h.getPhase(), 'R3', 'only 10s of the 20s were spent');
  c.advance(1);
  assert.equal(c.h.getPhase(), 'FAILED');
});

// Item 4 -------------------------------------------------------------------------------------------
test('R4 fix: a lethal hit on a circle holder downs them first: no zero-HP mark, not counted as a first Reaper tag', () => {
  const g = fastForwardToR3({ seed: 129, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.BANISH_NODE);
  g.cmd('p1', 'speakTrueName');
  g.walkTo('p2', D.CIRCLE_NODE);
  g.cmd('p2', 'beginCircle');
  assert.equal(g.cmd('p1', 'beginBanish').ok, true);
  g.advance(200);
  tweakPlayers(g.h, (p) => { if (p.id === 'p2') p.hp = 10; });
  armMelee(g, 'p2', D.CIRCLE_NODE, 300);
  g.advance(300);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.players.find((p) => p.id === 'p2').downed, true);
  assert.equal(snap.haunt.demon.reaper.tags, 0, 'old engine: the lethal hit was tag #1 on the holder it had just marked');
  assert.equal(snap.haunt.demon.reaper.markedId, 'p1', 'the mark goes to the weakest LIVING player');
  assert.equal(g.h.getLog().some((e) => e.type === 'reaper-tagged'), false);
  assert.equal(snap.haunt.demon.ritual.paused, true);
});

test('R4 fix: a lethal THIRD tag is DEMON_REAPER_TAKEN, not PARTY_WIPED', () => {
  const g = fastForwardToR3({ seed: 131, players: ['p1'] });
  parkDemonAt(g.h, FAR_NODE);
  const cp = g.h.checkpoint();
  cp.reaper = { markedId: 'p1', tags: D.REAPER_MAX_TAGS - 1, marks: 1 };
  cp.players[0].hp = 10;
  cp.players[0].nodeId = 'hall';
  g.h.restore(cp);
  armMelee(g, 'p1', 'hall', 300);
  g.advance(300);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.outcome, 'DEMON_REAPER_TAKEN');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.tags, D.REAPER_MAX_TAGS);
  const failed = g.h.getLog().filter((e) => e.type === 'failed');
  assert.deepEqual(failed.map((e) => e.reason), ['reaper-taken'], 'the run failed ONCE, for the right reason (not party-wiped first)');
});

test('R4 fix: the tag is counted against the mark the victim carried BEFORE the hit, even when the hit breaks the circle and re-marks', () => {
  const g = fastForwardToR3({ seed: 133, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.BANISH_NODE);
  g.cmd('p1', 'speakTrueName');
  for (const pid of ['p2', 'p3']) {
    g.walkTo(pid, D.CIRCLE_NODE);
    g.cmd(pid, 'beginCircle');
  }
  assert.equal(g.cmd('p1', 'beginBanish').ok, true);
  const cp = g.h.checkpoint();
  cp.reaper = { markedId: 'p2', tags: 1, marks: 1 };
  cp.players.find((p) => p.id === 'p2').hp = 80;
  cp.players.find((p) => p.id === 'p3').hp = 30;
  g.h.restore(cp);
  armMelee(g, 'p2', D.CIRCLE_NODE, 300);
  g.advance(300);
  const tag = g.h.getLog().find((e) => e.type === 'reaper-tagged');
  assert.ok(tag && tag.playerId === 'p2' && tag.markTags === 2, 'p2 was marked going in: that is tag #2 on p2');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.markedId, 'p3', 'the circle break then re-marks the weakest (p3)');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.reaper.tags, 0, 'new mark starts clean');
});

// Item 5 -------------------------------------------------------------------------------------------
test('R5 fix: a 10s loophole with zero heartbeats fails; the hold lease starts now and only HoldAck renews it (every hold kind)', () => {
  const g = fastForwardToR3({ seed: 135, players: ['p1', 'p2'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.LOOPHOLE_NODE);
  const lh = g.cmd('p1', 'beginLoophole');
  assert.equal(lh.leaseExpiresAt - g.h.getNow(), D.HOLD_LEASE_MS, 'lease runs from the start of the hold');
  g.advance(D.LOOPHOLE_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, false, 'no heartbeats -> no loophole');
  assert.equal(g.h.getDirectorSnapshot().director.bargain.signedIds.length, 1, 'the contract still stands');
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'demon-loophole' && e.reason === 'lease-expired'));
  // One heartbeat is not continuity either.
  const lh2 = g.cmd('p1', 'beginLoophole');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: lh2.channelId });
  g.advance(9000);
  assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh2.channelId }).ok, false);
  // Continuous heartbeats do it.
  const lh3 = g.cmd('p1', 'beginLoophole');
  holdFor(g, 'p1', lh3.channelId, D.LOOPHOLE_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh3.channelId }).ok, true);
  assert.equal(g.h.getDirectorSnapshot().director.bargain.signedIds.length, 0);

  // Circle and banish holds obey the same lease.
  const k = fastForwardToR3({ seed: 137, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(k.h, FAR_NODE);
  k.walkTo('p3', D.BANISH_NODE);
  k.cmd('p3', 'speakTrueName');
  k.walkTo('p2', D.CIRCLE_NODE);
  assert.equal(k.cmd('p2', 'beginCircle').ok, true);
  assert.equal(k.cmd('p3', 'beginBanish').ok, true);
  k.advance(D.HOLD_LEASE_MS + 100);
  assert.equal(k.h.getSnapshot('p2').you.hold, null);
  assert.equal(k.h.getSnapshot('p3').you.hold, null);
  const reasons = k.h.getLog().filter((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired').map((e) => e.kind).sort();
  assert.deepEqual(reasons, ['demon-banish', 'demon-circle']);
});

// Item 6 -------------------------------------------------------------------------------------------
test('R6 fix: R1 is imps only: the Demon is dormant (no melee, no chase, no pings); it wakes on a fresh clock in R2', () => {
  const g = setupPrepAndStartR1({ seed: 139, players: ['p1', 'p2'] });
  const cp = g.h.checkpoint();
  cp.brain.nodeId = 'hall';
  cp.brain.state = 'Patrol';
  cp.brain.nextStepAt = cp.vt + 1000;
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  g.h.restore(cp);
  assert.equal(g.h.getSnapshot('p1').demon.frozen, true);
  g.walkTo('p2', 'hall-fork');
  g.advance(10000);
  assert.equal(g.h.getLog().some((e) => e.type === 'damage' && e.source === 'demon-melee'), false, 'old engine: Demon melee at ~6.2s in R1');
  assert.equal(g.h.getBrain().getNodeId(), 'hall');
  assert.equal(g.h.getBrain().getCreatureState(), 'Patrol');
  assert.equal(g.h.getSnapshot('p1').haunt.demon.noisePings, 0);

  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.getSnapshot('p1').demon.frozen, false);
  assert.equal(g.h.getBrain().getNow(), g.h.getNow(), 'brain clock restarted at R2, not replayed from R1');
  g.walkTo('p1', 'hall');
  g.walkTo('p2', 'hall');
  g.advance(8000);
  assert.ok(g.h.getLog().some((e) => e.type === 'damage' && e.source === 'demon-melee'), 'the awake Demon hits in R2');
});

// Item 7 -------------------------------------------------------------------------------------------
test('R7 fix: Noise Dash resolves on the recorded lane: a target that left the endpoint is missed, and the lane is validated at telegraph time', () => {
  const g = fastForwardToR3({ seed: 141, players: ['p1', 'p2'] });
  const atk = armDash(g, 'p1'); // Demon at hall, p1 on the hall-fork / tribute-door straight line
  assert.equal(atk.hitInMs, D.DASH_TELEGRAPH_MS - 10, 'the telegraph starts at the arming instant (armDash then advanced 10ms)');
  const recorded = g.h.checkpoint().attacks.find((a) => a.kind === 'demon-dash');
  assert.equal(recorded.lane[0], 'hall');
  assert.equal(recorded.toNodeId, recorded.lane[recorded.lane.length - 1]);
  const endpoint = recorded.toNodeId;
  g.walkTo('p1', 'corner-a'); // the player runs; old engine relocated to the player and hit
  g.advance(D.DASH_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, D.PLAYER_HP, 'no damage: nobody stood on the lane endpoint');
  assert.ok(g.h.getLog().some((e) => e.type === 'demon-dash-missed' && e.toNodeId === endpoint));
  assert.ok(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.kind === 'demon-dash' && e.outcome === 'missed'));
  assert.equal(g.h.getBrain().getNodeId(), endpoint, 'the Demon still runs the lane it telegraphed');

  // Out of lane range (3 hops): no telegraph at all.
  const f = fastForwardToR3({ seed: 143, players: ['p1', 'p2'] });
  parkDemonAt(f.h, 'mouth');
  tweakPlayers(f.h, (p) => { p.nodeId = 'hall'; });
  const cp = f.h.checkpoint();
  cp.boss.dashArmed = true;
  cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
  cp.nextDashCheckAt = cp.vt;
  f.h.restore(cp);
  f.advance(1200);
  assert.equal(f.h.getSnapshot('p1').haunt.attacks.length, 0, 'players at hall are 3 hops from mouth');
});

// Item 8 -------------------------------------------------------------------------------------------
test('R8 fix: one active channel per actor (holds and revives share one busy check); revives of disconnected targets are invalid', () => {
  const g = fastForwardToR3({ seed: 145, players: ['p1', 'p2', 'p3', 'p4'] });
  parkDemonAt(g.h, FAR_NODE);
  tweakPlayers(g.h, (p) => { p.nodeId = 'hall'; if (p.id === 'p2' || p.id === 'p3') { p.hp = 0; p.downed = true; } });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING', 'old engine: two revives at once');
  assert.equal(g.cmd('p1', 'beginCircle').error.code, 'ALREADY_CHANNELLING', 'a reviver cannot hold the circle');
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'beginCircle').ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING', 'a circle holder cannot revive');

  // Disconnected / expired targets.
  const h = fastForwardToR3({ seed: 147, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(h.h, FAR_NODE);
  tweakPlayers(h.h, (p) => { p.nodeId = 'hall'; if (p.id === 'p2') { p.hp = 0; p.downed = true; } });
  assert.equal(h.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  h.h.setConnected('p2', false, h.getNow());
  assert.equal(h.h.getSnapshot('p1').haunt.revives.length, 0, 'revive cancelled when the target drops');
  h.advance(D.REVIVE_MS + 100);
  assert.equal(h.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true, 'a disconnected phone is not revived');
  assert.equal(h.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'NOT_CONNECTED');
});

// Item 9 -------------------------------------------------------------------------------------------
test('R9 fix: an unanswered whisper is withdrawn on COMPLETE, FAILED and STOPPED (STOPPED hides it; resume re-shows the same one)', () => {
  const noOpenOffer = (g, ids) => {
    for (const id of ids) assert.equal(g.h.getSnapshot(id).you.bargain.offer, null, `${id} still sees an offer`);
    assert.equal(g.h.getDirectorSnapshot().director.bargain.offers.some((o) => o.status === 'OFFERED'), false);
  };
  // COMPLETE
  const a = fastForwardToR3({ seed: 149, players: ['p1', 'p2'] });
  parkDemonAt(a.h, FAR_NODE);
  const who = recipientOf(a, 3);
  assert.ok(a.h.getSnapshot(who).you.bargain.offer, 'R3 whisper is open');
  const { banishHold } = performBanish(a, 'p1', ['p2']);
  assert.equal(a.cmd('p1', 'finishBanish', { channelId: banishHold.channelId }).ok, true);
  assert.equal(a.h.getPhase(), 'COMPLETE');
  noOpenOffer(a, ['p1', 'p2']);
  assert.equal(a.cmd(who, 'signBargain').error.code, 'OFFER_STALE');

  // FAILED
  const f = fastForwardToR3({ seed: 151, players: ['p1'] });
  parkDemonAt(f.h, FAR_NODE);
  assert.ok(f.h.getSnapshot('p1').you.bargain.offer);
  tweakPlayers(f.h, (p) => { p.hp = 10; p.nodeId = 'hall'; });
  armMelee(f, 'p1', 'hall', 300);
  f.advance(300);
  assert.equal(f.h.getPhase(), 'FAILED');
  noOpenOffer(f, ['p1']);

  // STOPPED: hidden while stopped; resume re-shows the SAME offer (never re-rolled; see P1-1).
  const s = fastForwardToR3({ seed: 153, players: ['p1', 'p2'] });
  const before = s.h.getDirectorSnapshot().director.bargain.offers.filter((o) => o.status === 'OFFERED').map((o) => o.id);
  assert.equal(before.length, 1);
  assert.equal(s.cmd('p2', 'allStop').ok, true);
  noOpenOffer(s, ['p1', 'p2']);
  assert.equal(s.cmd('p1', 'resume').ok, true);
  const open = s.h.getDirectorSnapshot().director.bargain.offers.filter((o) => o.status === 'OFFERED');
  assert.deepEqual(open.map((o) => o.id), before);
  assert.equal(open[0].round, 3);
});

// Item 10 ------------------------------------------------------------------------------------------
test('R10 fix: every banish block reaches the acting player as the same neutral RITUAL_BLOCKED; the Director log keeps the reasons', () => {
  const g = fastForwardToR3({ seed: 155, players: ['p1', 'p2'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const codes = new Set();
  // (1) too short
  g.walkTo('p1', D.BANISH_NODE);
  g.cmd('p1', 'speakTrueName');
  g.walkTo('p2', D.CIRCLE_NODE);
  const c = g.cmd('p2', 'beginCircle');
  const b = g.cmd('p1', 'beginBanish');
  g.advance(500);
  const short = g.cmd('p1', 'finishBanish', { channelId: b.channelId });
  codes.add(short.error.code);
  // (2) paused (circle broke)
  g.advance(500);
  ackAll(g, [['p1', b.channelId], ['p2', c.channelId]]);
  g.cmd('p2', 'cancel');
  const paused = g.cmd('p1', 'finishBanish', { channelId: b.channelId });
  codes.add(paused.error.code);
  // (3) a contract still binds
  const c2 = g.cmd('p2', 'beginCircle');
  g.advance(1000);
  ackAll(g, [['p1', b.channelId], ['p2', c2.channelId]]);
  g.advance(1000);
  const bound = g.cmd('p1', 'finishBanish', { channelId: b.channelId });
  codes.add(bound.error.code);
  assert.deepEqual(Array.from(codes), ['RITUAL_BLOCKED']);
  assert.equal(JSON.stringify([short, paused, bound]).includes('CONTRACT'), false);
  const reasons = g.h.getPrivateLog().filter((e) => e.type === 'banish-blocked').map((e) => e.reason);
  assert.ok(reasons.includes('HOLD_TOO_SHORT') && reasons.includes('RITUAL_PAUSED') && reasons.includes('CONTRACT_BINDING'), reasons.join());
});

// Item 13 ------------------------------------------------------------------------------------------
test('R13 fix: expireSeat withdraws that seat\'s open whisper and nobody else ever sees it', () => {
  const nonce = nonceWhere(['p1', 'p2', 'p3'], 1, (who) => who !== 'p1');
  const g = setupPrepAndStartR1({ seed: 107, players: ['p1', 'p2', 'p3'], matchNonce: nonce });
  const who = recipientOf(g, 1);
  assert.ok(g.h.getSnapshot(who).you.bargain.offer);
  g.h.setConnected(who, false, g.getNow());
  assert.equal(g.h.expireSeat(who, g.getNow() + 1).expired, true);
  const offers = g.h.getDirectorSnapshot().director.bargain.offers;
  assert.deepEqual(offers.map((o) => o.status), ['EXPIRED']);
  for (const id of ['p1', 'p2', 'p3'].filter((x) => x !== who)) assert.equal(g.h.getSnapshot(id).you.bargain.offer, null);
});

// Privacy: matchNonce -------------------------------------------------------------------------------
test('STRICT PRIVACY: matchNonce, offer text and recipient never appear in any public snapshot, status, recentEvents or log', () => {
  const nonce = 987654321;
  const run = privacyRun(nonce);
  const blob = JSON.stringify(run.views);
  assert.equal(blob.includes('matchNonce'), false, 'matchNonce key leaked');
  assert.equal(blob.includes(String(nonce)), false, 'matchNonce value leaked');
  assert.equal(JSON.stringify(run.g.h.getLog()).includes('matchNonce'), false);
  for (const t of D.BARGAIN_TEXTS) assert.equal(blob.includes(t.text), false);
  // The checkpoint is server-private by design (the host never serves it); the public paths above are what is guarded.
  assert.equal(JSON.stringify(run.g.h.checkpoint()).includes('matchNonce'), true);
});

// Item 12 -------------------------------------------------------------------------------------------
// One big advanceTo must equal many small ones, whatever the slicing: same checkpoint, same log.
function slices(total, parts) {
  const out = [];
  let left = total;
  for (const p of parts) {
    if (left <= 0) break;
    out.push(Math.min(p, left));
    left -= out[out.length - 1];
  }
  while (left > 0) {
    out.push(Math.min(parts[parts.length - 1], left));
    left -= out[out.length - 1];
  }
  return out;
}

function sameForAllSlicings(build, total) {
  const runs = [[total], slices(total, [500]), slices(total, [100]), slices(total, [1234, 2345, 777, 3001]), slices(total, [1])];
  const results = runs.map((chunks) => {
    const g = build();
    for (const ms of chunks) g.advance(ms);
    return { cp: hash(g.h.checkpoint()), log: hash(g.h.getLog()), phase: g.h.getPhase(), vt: g.h.getNow() };
  });
  for (const r of results.slice(1)) assert.deepEqual(r, results[0]);
  return results[0];
}

test('R12 fix: one 6500ms advance equals 13 x 500ms (and 65 x 100, odd slices, 1ms) across R1, R2 and R3 incl. attacks, patrols, dash, taunt and grace', () => {
  // R1: imps patrol and lunge.
  const r1 = sameForAllSlicings(() => setupPrepAndStartR1({ seed: 5, players: ['p1', 'p2'] }), 6500);
  assert.equal(r1.phase, 'R1');

  // R2: awake Demon + hellhound waves, players standing together.
  const r2 = sameForAllSlicings(() => {
    const g = toR2({ seed: 7, players: ['p1', 'p2'] });
    const cp = g.h.checkpoint();
    cp.brain.nodeId = 'hall-fork';
    cp.brain.state = 'Patrol';
    cp.brain.nextStepAt = cp.vt + 700;
    cp.brain.chase = null;
    cp.brain.attack = null;
    cp.brain.lastKnown = null;
    g.h.restore(cp);
    return g;
  }, 6500);
  assert.equal(r2.phase === 'R2' || r2.phase === 'FAILED', true);

  // R3: armed Noise Dash telegraph + taunt (15s) + inherited-majority grace (20s) all inside one advance.
  const r3 = sameForAllSlicings(() => {
    const g = fastForwardToR3({ seed: 11, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
    const cp = g.h.checkpoint();
    cp.brain.nodeId = 'mouth';
    cp.brain.state = 'Patrol';
    cp.brain.nextStepAt = cp.vt + 900;
    cp.boss.dashArmed = true;
    cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
    cp.nextDashCheckAt = cp.vt;
    g.h.restore(cp);
    g.walkTo('p1', 'spine');
    return g;
  }, 22000);
  assert.equal(r3.phase === 'R3' || r3.phase === 'FAILED', true);
  const dashLog = (() => {
    const g = fastForwardToR3({ seed: 11, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
    const cp = g.h.checkpoint();
    cp.brain.nodeId = 'mouth';
    cp.brain.state = 'Patrol';
    cp.brain.nextStepAt = cp.vt + 900;
    cp.boss.dashArmed = true;
    cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
    cp.nextDashCheckAt = cp.vt;
    g.h.restore(cp);
    g.walkTo('p1', 'spine');
    g.advance(22000);
    return g.h.getLog().map((e) => e.type);
  })();
  assert.ok(dashLog.includes('attack-started') && dashLog.includes('static-mind-taunt'), 'the scenario really exercises dash + taunt');

  // The grace deadline itself falls inside one big advance (Demon parked far away so only the clock acts).
  const grace = sameForAllSlicings(() => {
    const g = fastForwardToR3({ seed: 11, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
    parkDemonAt(g.h, FAR_NODE);
    return g;
  }, 22000);
  assert.equal(grace.phase, 'FAILED', 'the inherited majority ran out its 20s inside the same advance');

  // Breather overflow: one 85s advance == 45s + 40s (== 85 x 1s): the leftover flows into R2.
  const mk = () => {
    const g = setupPrepAndStartR1({ seed: 13, players: ['p1', 'p2'] });
    parkDemonAt(g.h, FAR_NODE);
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    return g;
  };
  for (const [total, first, rest] of [[85000, 45000, 40000], [55000, 45000, 10000]]) {
    const one = mk();
    one.advance(total);
    const two = mk();
    two.advance(first);
    two.advance(rest);
    const many = mk();
    for (let i = 0; i < total / 1000; i += 1) many.advance(1000);
    assert.equal(['R2', 'FAILED'].includes(one.h.getPhase()), true, one.h.getPhase());
    assert.notEqual(one.h.getNow(), mk().h.getNow(), 'the overflow was played, not discarded');
    assert.equal(hash(one.h.checkpoint()), hash(two.h.checkpoint()), `${total}: one advance == ${first}+${rest}`);
    assert.equal(hash(one.h.checkpoint()), hash(many.h.checkpoint()), `${total}: one advance == 1s slices`);
    assert.equal(hash(one.h.getLog()), hash(two.h.getLog()));
  }
});

// ================================================================ troll-lesson round: progress/hang, drained deadlines, randomized equivalence
const { spawnSync } = require('node:child_process');

test('R12 fix: expiring the last seat never hangs advanceTo (child process, hard timeout), in a breather and mid-round', () => {
  const breather = setupPrepAndStartR1({ seed: 21, players: ['p1', 'p2'] });
  parkDemonAt(breather.h, FAR_NODE);
  clearActiveEnemies(breather, 'p1', 'BREATHER_1');
  const r3 = fastForwardToR3({ seed: 22, players: ['p1', 'p2'] });
  const script = `
    const D = require(${JSON.stringify(path.join(__dirname, 'demon-haunt.js'))});
    const cp = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const h = D.createDemonHaunt({ roomId: cp.opts.roomId, seed: cp.opts.seed, checkpoint: cp });
    const now = cp.lastReal;
    for (const id of ['p2', 'p1']) { h.setConnected(id, false, now); h.expireSeat(id, now); }
    h.advanceTo(now + 500000);
    h.advanceTo(now + 900000);
    console.log(JSON.stringify({ phase: h.getPhase() }));
  `;
  for (const [name, g] of [['breather', breather], ['R3', r3]]) {
    const res = spawnSync(process.execPath, ['-e', script], { input: JSON.stringify(g.h.checkpoint()), encoding: 'utf8', timeout: 20000 });
    assert.equal(res.error, undefined, `${name}: advanceTo hung or crashed: ${res.error && res.error.message}`);
    assert.equal(res.status, 0, `${name}: ${res.stderr}`);
    assert.ok(JSON.parse(res.stdout.trim()).phase, `${name}: finished`);
  }
});

test('R12 fix: a due taunt while the Demon is suppressed is skipped, not banked for the instant it recovers', () => {
  const g = fastForwardToR3({ seed: 157, players: ['p1', 'p2'] });
  const t0 = g.h.getNow();
  parkDemonAt(g.h, 'mouth');
  g.walkTo('p1', 'spine');
  const taunts = () => g.h.getLog().filter((e) => e.type === 'static-mind-taunt').length;
  g.advance(10000 - (g.h.getNow() - t0));
  assert.equal(g.cmd('p1', 'hitDemon', { amount: 50 }).suppressed, true);
  parkDemonAt(g.h, 'mouth'); // keep the brain asleep; suppression state is untouched by the park
  g.advance(12000); // suppression ends at t0+22000; the taunt that fell due at t0+15000 was skipped
  assert.equal(g.h.getSnapshot('p1').haunt.demon.suppressed, false);
  assert.equal(taunts(), 0, 'old engine: the banked taunt fired the moment the Demon recovered');
  g.advance(7999);
  assert.equal(taunts(), 0);
  g.advance(1);
  assert.equal(taunts(), 1, 'next taunt is one full period after the skipped one (t0+30000)');
});

test('R12 fix: a revive is cancelled the moment its target disconnects, even while the host-drop pause freezes the clock', () => {
  const g = fastForwardToR3({ seed: 159, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  tweakPlayers(g.h, (p) => { p.nodeId = 'hall'; if (p.id === 'p3') { p.hp = 0; p.downed = true; } });
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  g.h.setConnected('p1', false, g.getNow()); // the host drops: play clock paused
  assert.equal(g.h.isHostPaused(), true);
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.h.getSnapshot('p2').haunt.revives.length, 0, 'old engine: the ghost revive survived the pause');
  assert.ok(g.h.getLog().some((e) => e.type === 'revive-cancelled' && e.reason === 'target-disconnected'));
  g.h.setConnected('p1', true, g.getNow());
  g.advance(D.REVIVE_MS + 100);
  assert.equal(g.h.getSnapshot('p2').players.find((p) => p.id === 'p3').downed, true);
});

// Randomized equivalence: the SAME scripted commands at the SAME virtual instants, with the time between them advanced either
// in one call or in 17 ms steps, must give identical logs and snapshots. Families that actually COMPLETE things (loophole,
// circle + banish, revive, shield block, dash dodge, ALL-STOP while wall time passes) run alongside the chaos families; holds
// are heartbeated (holdAck) at most every 500 ms of virtual time, identically in both runs. Small N is committed;
// DEMON_EQUIV_N=200 runs the big sweep and prints the measured completion counts.
const EQUIV_N = Number(process.env.DEMON_EQUIV_N) || 16;
const EQUIV_NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth', 'yard'];
const EQUIV_CMDS = ['move', 'move', 'move', 'strike', 'sidestep', 'raiseShield', 'hitDemon', 'signBargain', 'refuseBargain', 'speakTrueName',
  'beginLoophole', 'finishLoophole', 'beginCircle', 'beginBanish', 'finishBanish', 'holdAck', 'holdAck', 'cancel', 'revive', 'cancelRevive',
  'trackingLost', 'trackingBack', 'disconnect', 'reconnect', 'expire', 'allStop', 'allStop', 'resume', 'resume', 'skipBreather'];
const EQUIV_FAMILIES = ['chaos-R1', 'chaos-R2', 'chaos-R3', 'loophole', 'banish', 'revive', 'shield', 'dash'];

function lcg(seed) {
  let x = (seed >>> 0) || 1;
  const next = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n), pick: (a) => a[Math.floor(next() * a.length)] };
}

const EQUIV_RAW = {};
function randomScenario(i, mode) {
  const rng = lcg(7919 * i + 17);
  const family = EQUIV_FAMILIES[i % EQUIV_FAMILIES.length];
  const players = ['p1', 'p2', 'p3'].slice(0, family === 'banish' || family === 'chaos-R1' || family === 'chaos-R2' || family === 'chaos-R3' ? 2 + rng.int(2) : 2 + (i % 2));
  const opts = { seed: 200 + i, players, matchNonce: 3 + i * 7 };
  const sign = () => rng.pick([undefined, 'signBargain', 'refuseBargain']);
  let g;
  try {
    if (family === 'chaos-R1' || family === 'shield') g = setupPrepAndStartR1(opts);
    else if (family === 'chaos-R2') g = toR2(opts);
    else g = fastForwardToR3(Object.assign({ allowFail: true, answers: family === 'chaos-R3' ? { 1: sign(), 2: sign() } : family === 'loophole' ? { 1: 'signBargain' } : {} }, opts));
  } catch (e) {
    return null; // setup assertions are seed-dependent; an unusable seed is skipped, never counted
  }
  const tally = { stopElapsedMs: 0 };

  // Quarter-ms fractions are exact in binary, so both slicings land on the identical (fractional) wall clock; the engine floors it.
  const adv = (ms) => {
    if (mode === 'big') g.advance(ms);
    else for (let left = ms; left > 0; left -= 17) g.advance(Math.min(17, left));
  };
  const activeHolds = () => g.h.checkpoint().holds;
  // Advance `ms`; while any hold is open, stop every <=500 ms and heartbeat it (same instants in both modes).
  const beat = (ms) => {
    let left = ms;
    while (left > 0) {
      const holds = activeHolds();
      const chunk = holds.length ? Math.min(500, left) : left;
      adv(chunk);
      left -= chunk;
      for (const h of activeHolds()) g.cmd(h.playerId, 'holdAck', { channelId: h.id });
    }
  };
  const walk = (pid, nodeId) => {
    try { for (const step of g.shortestPath(g.h.getSnapshot(pid).you.nodeId, nodeId)) g.cmd(pid, 'move', { toNodeId: step }); } catch (e) { /* no path / not playable: identical in both runs */ }
  };
  const park = () => { if (!['FAILED', 'COMPLETE', 'STOPPED'].includes(g.h.getPhase())) parkDemonAt(g.h, FAR_NODE); };
  const randomizeWorld = () => {
    tweakPlayers(g.h, (p) => { p.nodeId = rng.pick(EQUIV_NODES); });
    const cp = g.h.checkpoint();
    cp.brain.nodeId = rng.pick(EQUIV_NODES);
    cp.brain.state = 'Patrol';
    cp.brain.chase = null;
    cp.brain.attack = null;
    cp.brain.lastKnown = null;
    cp.brain.nextStepAt = cp.vt + 200 + rng.int(1500);
    g.h.restore(cp);
  };
  // Time passes in the real world while the session is STOPPED (play clock frozen); sometimes a disconnected seat expires meanwhile.
  const stopAndWait = () => {
    if (g.h.getPhase() === 'LOBBY' || g.h.getPhase() === 'FAILED' || g.h.getPhase() === 'COMPLETE') return;
    g.cmd(rng.pick(players), 'allStop');
    const wait = 1000 + rng.int(60000) + 0.25 * rng.int(4);
    if (rng.next() < 0.3 && players.length > 2) {
      const gone = players[1 + rng.int(players.length - 1)];
      g.h.setConnected(gone, false, g.getNow());
      adv(wait / 2);
      if (rng.next() < 0.6) g.h.expireSeat(gone, g.getNow());
      adv(wait / 2);
    } else adv(wait);
    tally.stopElapsedMs += wait;
    g.cmd('p1', 'resume');
  };
  const chaos = (segments) => {
    for (let seg = 0; seg < segments; seg += 1) {
      const n = rng.int(4);
      for (let c = 0; c < n; c += 1) {
        const pid = rng.pick(players);
        const type = rng.pick(EQUIV_CMDS);
        const r = rng.next();
        const snap = g.h.getSnapshot(pid);
        const me = snap.you;
        if (type === 'disconnect' || type === 'reconnect' || type === 'expire') {
          // The host may drop and return too (host pause freezes play: nothing is judged until it lifts).
          if ((pid !== 'p1' || type !== 'expire') && g.h.getPhase() !== 'LOBBY') {
            if (type === 'expire') g.h.expireSeat(pid, g.getNow());
            else g.h.setConnected(pid, type === 'reconnect', g.getNow());
          }
          continue;
        }
        if (!me) continue;
        const fields = {};
        let cmdType = type;
        const who = type === 'resume' ? 'p1' : pid;
        if (type === 'move') {
          const here = snap.nodes.find((nd) => nd.id === me.nodeId);
          const open = here.connections.filter((id) => !snap.nodes.find((nd) => nd.id === id).forbidden);
          fields.toNodeId = open[Math.floor(r * open.length)];
        } else if (type === 'strike') {
          const ts = snap.haunt.strikeTargets;
          if (!ts.length) continue;
          fields.targetId = ts[Math.floor(r * ts.length)];
        } else if (type === 'hitDemon') fields.amount = [10, 20, 30, 50][Math.floor(r * 4)];
        else if (type === 'revive') fields.targetId = players[Math.floor(r * players.length)];
        else if (type === 'trackingLost') { cmdType = 'trackingState'; fields.state = 'lost'; }
        else if (type === 'trackingBack') { cmdType = 'trackingState'; fields.state = 'tracking'; }
        g.cmd(who, cmdType, fields);
      }
      beat(500 + rng.int(8500) + 0.25 * rng.int(4));
    }
  };

  if (family.startsWith('chaos')) {
    randomizeWorld();
    chaos(6);
  } else if (family === 'loophole') {
    park();
    walk('p1', D.LOOPHOLE_NODE);
    const lh = g.cmd('p1', 'beginLoophole');
    if (rng.next() < 0.5) beat(2000 + 0.5);
    if (rng.next() < 0.4) stopAndWait(); // the hold is cancelled by the stop; start it again
    if (!g.h.checkpoint().holds.some((h) => h.kind === 'demon-loophole')) g.cmd('p1', 'beginLoophole');
    beat(D.LOOPHOLE_DURATION_MS + 250);
    const holds = g.h.checkpoint().holds.filter((h) => h.kind === 'demon-loophole');
    for (const h of holds) g.cmd(h.playerId, 'finishLoophole', { channelId: h.id });
    void lh;
    chaos(2);
  } else if (family === 'banish') {
    park();
    walk('p1', D.BANISH_NODE);
    g.cmd('p1', 'speakTrueName');
    for (const pid of players.filter((x) => x !== 'p1')) { walk(pid, D.CIRCLE_NODE); g.cmd(pid, 'beginCircle'); }
    g.cmd('p1', 'beginBanish');
    beat(900 + 0.25 * rng.int(4));
    if (rng.next() < 0.5) stopAndWait(); // freezes with progress kept; the circle dissolves
    for (const pid of players.filter((x) => x !== 'p1')) { walk(pid, D.CIRCLE_NODE); g.cmd(pid, 'beginCircle'); }
    g.cmd('p1', 'beginBanish');
    beat(BANISH_WINDOW());
    for (const h of g.h.checkpoint().holds.filter((x) => x.kind === 'demon-banish')) g.cmd(h.playerId, 'finishBanish', { channelId: h.id });
    chaos(1);
  } else if (family === 'revive') {
    park();
    const downed = players[players.length - 1];
    tweakPlayers(g.h, (p) => { p.nodeId = 'hall'; if (p.id === downed) { p.hp = 0; p.downed = true; } });
    park();
    g.cmd('p1', 'revive', { targetId: downed });
    if (rng.next() < 0.3) stopAndWait();
    if (rng.next() < 0.5) g.cmd('p1', 'revive', { targetId: downed });
    beat(D.REVIVE_MS + rng.int(2000) + 0.25 * rng.int(4));
    chaos(2);
  } else if (family === 'shield') {
    const alive = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.alive);
    if (alive) tweakPlayers(g.h, (p) => { p.nodeId = alive.nodeId; });
    for (let k = 0; k < 14; k += 1) {
      for (const pid of players) g.cmd(pid, 'raiseShield');
      beat(3000 + rng.int(1500) + 0.25 * rng.int(4));
      if (g.h.getPhase() !== 'R1') break;
    }
    chaos(1);
  } else if (family === 'dash') {
    for (let k = 0; k < 3; k += 1) {
      park();
      parkDemonAt(g.h, 'hall');
      tweakPlayers(g.h, (p) => { p.nodeId = p.id === 'p1' ? 'tribute-door' : 'yard'; });
      const cp = g.h.checkpoint();
      cp.boss.dashArmed = true;
      cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
      cp.nextDashCheckAt = cp.vt;
      g.h.restore(cp);
      beat(100 + 0.25 * rng.int(4));
      if (rng.next() < 0.7) g.cmd('p1', 'sidestep');
      beat(D.DASH_TELEGRAPH_MS + 500 + rng.int(500));
    }
    chaos(1);
  }
  if (rng.next() < 0.3) stopAndWait();
  beat(300 + 0.25 * rng.int(4));

  const log = g.h.getLog();
  const count = (fn) => log.filter(fn).length;
  Object.assign(tally, {
    loophole: count((e) => e.type === 'demon-loophole-held'),
    banish: count((e) => e.type === 'demon-banished'),
    revive: count((e) => e.type === 'revived' && String(e.source).startsWith('revive:')),
    shieldBlock: count((e) => e.type === 'hit-blocked'),
    dashDodge: count((e) => e.type === 'attack-resolved' && e.kind === 'demon-dash' && e.outcome !== 'hit' && e.outcome !== 'missed'),
    resumed: count((e) => e.type === 'resume'),
  });
  EQUIV_RAW[mode] = { log, plog: g.h.getPrivateLog() };
  return {
    family,
    cp: hash(g.h.checkpoint()),
    log: hash(log),
    plog: hash(g.h.getPrivateLog()),
    snaps: hash(players.map((id) => g.h.getSnapshot(id))),
    dir: hash(g.h.getDirectorSnapshot()),
    phase: g.h.getPhase(),
    tally,
  };
}
function BANISH_WINDOW() { return D.BANISH_DURATION_MS + 250; }

test(`R12 fix: randomized equivalence incl. completing loophole/banish/revive/shield/dash and ALL-STOP time (${EQUIV_N} scenarios, scripted inputs, quarter-ms clock)`, () => {
  let compared = 0;
  const phases = new Set();
  const totals = { loophole: 0, banish: 0, revive: 0, shieldBlock: 0, dashDodge: 0, resumed: 0, stopElapsedMs: 0 };
  const perFamily = {};
  // #142 is the pinned regression: an attack aimed at a player who disconnects must drop AT the disconnect, whatever the slicing.
  const indices = Array.from({ length: EQUIV_N }, (_, i) => i);
  if (!indices.includes(142) && EQUIV_N > 142) indices.push(142);
  for (const i of indices) {
    const big = randomScenario(i, 'big');
    if (!big) continue;
    const fine = randomScenario(i, 'fine');
    if (hash(fine) !== hash(big)) {
      const a = EQUIV_RAW.fine.log; const b = EQUIV_RAW.big.log;
      let k = 0; while (k < a.length && k < b.length && hash(a[k]) === hash(b[k])) k += 1;
      assert.fail(`scenario #${i} (${big.family}) diverges (seed ${200 + i}, nonce ${3 + i * 7}); first differing log entry #${k}: fine=${JSON.stringify(a[k])} big=${JSON.stringify(b[k])}; prev=${JSON.stringify(a[k - 1])}`);
    }
    compared += 1;
    phases.add(big.phase);
    for (const key of Object.keys(totals)) totals[key] += big.tally[key] || 0;
    perFamily[big.family] = (perFamily[big.family] || 0) + 1;
  }
  assert.ok(compared >= Math.ceil(indices.length * 0.7), `only ${compared}/${indices.length} scenarios were usable`);
  // The fuzz must exercise the completion paths it claims to (the troll's fuzz never completed a single hold or revive).
  if (EQUIV_N >= 16) {
    for (const key of ['loophole', 'banish', 'revive', 'shieldBlock', 'dashDodge', 'resumed']) assert.ok(totals[key] > 0, `fuzz never completed a ${key}: ${JSON.stringify(totals)}`);
    assert.ok(totals.stopElapsedMs > 0);
  }
  if (EQUIV_N >= 30) console.log(`# equivalence sweep: ${compared}/${indices.length} identical; end phases ${Array.from(phases).join(',')}; families ${JSON.stringify(perFamily)}; measured completions ${JSON.stringify(totals)}`);
});

// ================================================================ GPT re-check round 2 (P1-1 .. P1-5, P2-6)
const lastEntry = (g, type) => g.h.getLog().filter((e) => e.type === type).pop();
const offersOf = (g) => g.h.getDirectorSnapshot().director.bargain.offers;

test('P1-1 fix: ALL-STOP/resume never re-rolls the whisper: the same offer (recipient + text) comes back, every time', () => {
  const g = setupPrepAndStartR1({ seed: 301, players: ['p1', 'p2', 'p3', 'p4'], matchNonce: 5 });
  parkDemonAt(g.h, FAR_NODE);
  const first = offersOf(g).map((o) => ({ id: o.id, recipientId: o.recipientId, textId: o.textId, round: o.round }));
  assert.equal(first.length, 1);
  const who = first[0].recipientId;
  const textOf = (id) => g.h.getSnapshot(id).you.bargain.offer;
  const text0 = textOf(who).text;
  for (let i = 0; i < 6; i += 1) {
    assert.equal(g.cmd(i % 2 ? 'p2' : 'p1', 'allStop').ok, true);
    for (const id of ['p1', 'p2', 'p3', 'p4']) assert.equal(textOf(id), null, 'a stopped session shows nobody a whisper');
    assert.equal(g.cmd(who, 'signBargain').error.code, 'STOPPED');
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.deepEqual(offersOf(g).map((o) => ({ id: o.id, recipientId: o.recipientId, textId: o.textId, round: o.round })), first,
      `stop/resume #${i + 1}: old engine handed the whisper to a new recipient`);
    assert.equal(textOf(who).text, text0, 'same text, same recipient');
    for (const id of ['p1', 'p2', 'p3', 'p4']) if (id !== who) assert.equal(textOf(id), null, 'nobody else hears it');
  }
  assert.equal(offersOf(g).filter((o) => o.status === 'OFFERED').length, 1);

  // The recipient's seat expires WHILE stopped: the whisper is withdrawn for good and the round is never re-offered.
  const n = nonceWhere(['p1', 'p2', 'p3', 'p4'], 1, (w) => w !== 'p1');
  const h = setupPrepAndStartR1({ seed: 107, players: ['p1', 'p2', 'p3', 'p4'], matchNonce: n });
  const victim = recipientOf(h, 1);
  assert.equal(h.cmd('p1', 'allStop').ok, true);
  h.h.setConnected(victim, false, h.getNow());
  assert.equal(h.h.expireSeat(victim, h.getNow()).expired, true);
  assert.equal(h.cmd('p1', 'resume').ok, true);
  h.advance(5000);
  const offers = offersOf(h);
  assert.equal(offers.length, 1, 'no replacement offer for a round that was already offered');
  assert.equal(offers[0].status, 'EXPIRED');
  assert.equal(offers.filter((o) => o.status === 'OFFERED').length, 0);
});

test('P1-2 fix: resume judges the roster immediately (loss at the resume instant, whatever the slicing) and recomputes the grace', () => {
  // (a) an unsigned seat expires while stopped: 2/4 becomes 2/3 -> a NEW majority, lost AT resume, not at the next tick.
  const mk = () => {
    const g = fastForwardToR3({ seed: 303, players: ['p1', 'p2', 'p3', 'p4'] });
    parkDemonAt(g.h, FAR_NODE);
    const cp = g.h.checkpoint();
    cp.bargain.contracts = [
      { playerId: 'p1', offerId: 'x1', round: 1, signedAt: 0 },
      { playerId: 'p2', offerId: 'x2', round: 2, signedAt: 0 },
    ];
    cp.bargain.graceUntil = null;
    g.h.restore(cp);
    assert.equal(g.h.getPhase(), 'R3');
    return g;
  };
  const results = [];
  for (const slices of [[20000], [1000, 19000], Array(40).fill(500)]) {
    const g = mk();
    assert.equal(g.cmd('p1', 'allStop').ok, true);
    g.h.setConnected('p4', false, g.getNow());
    g.advance(1000); // wall time passes while stopped; play clock is frozen
    g.h.expireSeat('p4', g.getNow());
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.equal(g.h.getPhase(), 'FAILED', 'old engine: still R3 until a later tick judged it');
    const resumeAt = lastEntry(g, 'resume').t;
    for (const ms of slices) { parkDemonAt(g.h, FAR_NODE); g.advance(ms); }
    const failed = lastEntry(g, 'failed');
    assert.equal(failed.reason, 'bargain-majority');
    results.push(failed.t - resumeAt);
  }
  assert.deepEqual(results, [0, 0, 0], 'the verdict lands at the resume instant for every slicing (old: 17000 vs 12001 vs ...)');

  // (b) an inherited majority has a grace; losing the majority while stopped voids it, so it cannot be reused later.
  const gg = fastForwardToR3({ seed: 305, players: ['p1', 'p2', 'p3'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  parkDemonAt(gg.h, FAR_NODE);
  assert.ok(gg.h.getDirectorSnapshot().director.bargain.graceRemainingMs > 0, 'inherited 2/3 majority starts the grace');
  const signers = gg.h.getDirectorSnapshot().director.bargain.contracts.map((c) => c.playerId);
  const leaver = signers.find((id) => id !== 'p1');
  assert.equal(gg.cmd('p1', 'allStop').ok, true);
  gg.h.setConnected(leaver, false, gg.getNow());
  gg.h.expireSeat(leaver, gg.getNow());
  assert.equal(gg.h.getDirectorSnapshot().director.bargain.graceRemainingMs, 0, 'the standing majority is gone: the grace is void');
  assert.equal(gg.cmd('p1', 'resume').ok, true);
  assert.equal(gg.h.getDirectorSnapshot().director.bargain.graceRemainingMs, 0);
  assert.equal(gg.h.getPhase(), 'R3');
});

test('P1-3 fix: ALL-STOP keeps ritual progress but dissolves the circle: a later begin+cancel with no Caller marks nobody', () => {
  const g = fastForwardToR3({ seed: 307, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p1', D.BANISH_NODE);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  g.walkTo('p2', D.CIRCLE_NODE);
  g.walkTo('p3', D.CIRCLE_NODE);
  const c2 = g.cmd('p2', 'beginCircle');
  const c3 = g.cmd('p3', 'beginCircle');
  const b = g.cmd('p1', 'beginBanish');
  assert.equal(b.ok, true);
  g.advance(900);
  for (const [pid, ch] of [['p1', b.channelId], ['p2', c2.channelId], ['p3', c3.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
  assert.equal(g.h.getSnapshot('p1').haunt.demon.ritual.progressMs, 900);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  const frozen = g.h.getSnapshot('p1').haunt.demon.ritual;
  assert.equal(frozen.progressMs, 900, 'progress kept');
  assert.equal(frozen.circleFormed, false, 'no circle exists any more');
  assert.equal(frozen.paused, true);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  const c2b = g.cmd('p2', 'beginCircle');
  assert.equal(c2b.ok, true);
  assert.equal(g.cmd('p2', 'cancel').ok, true);
  const d = g.h.getSnapshot('p1').haunt.demon;
  assert.equal(d.reaper.markedId, null, 'old engine: a phantom circle break Reaper-marked the weakest player');
  assert.equal(g.h.getLog().some((e) => e.type === 'ritual-paused'), false);
  assert.equal(d.ritual.progressMs, 900);
});

test('P1-4 fix: fractional clock inputs never hang advanceTo (child process, hard timeout) and are floored to whole ms', () => {
  const g = setupPrepAndStartR1({ seed: 309, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  const script = `
    const D = require(${JSON.stringify(path.join(__dirname, 'demon-haunt.js'))});
    const cp = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const h = D.createDemonHaunt({ roomId: cp.opts.roomId, seed: cp.opts.seed, checkpoint: cp });
    const b = cp.lastReal;
    h.advanceTo(b + 0.1);
    h.setConnected('p1', false, b + 0.1);
    h.setConnected('p1', true, b + 0.2);
    h.advanceTo(b + 2.1);
    h.advanceTo(b + 2.1 + 1 / 3);
    h.advanceTo(b + 5000.7);
    const out = h.checkpoint();
    console.log(JSON.stringify({ phase: h.getPhase(), vt: out.vt, lastReal: out.lastReal, base: b }));
  `;
  const res = spawnSync(process.execPath, ['-e', script], { input: JSON.stringify(g.h.checkpoint()), encoding: 'utf8', timeout: 20000 });
  assert.equal(res.error, undefined, `advanceTo hung on fractional ms: ${res.error && res.error.message}`);
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout.trim());
  assert.ok(Number.isInteger(out.vt) && Number.isInteger(out.lastReal), `the clock stays in whole ms: ${JSON.stringify(out)}`);
  assert.equal(out.lastReal, out.base + 5000);
  // In-process: fractional inputs equal their floored selves.
  const a = makeHarness({ startAt: 0 });
  const b = makeHarness({ startAt: 0 });
  assert.equal(a.cmd('p1', 'begin').ok, true);
  assert.equal(b.cmd('p1', 'begin').ok, true);
  a.h.advanceTo(0.7); a.h.advanceTo(3.9); b.h.advanceTo(0); b.h.advanceTo(3);
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
});

test('P1-5 fix: revives due at the same instant complete together and loss is judged once, in either insertion order', () => {
  const build = (order) => {
    const g = fastForwardToR3({ seed: 311, players: ['p1', 'p2', 'p3', 'p4'] });
    parkDemonAt(g.h, FAR_NODE);
    const cp = g.h.checkpoint();
    cp.bargain.contracts = [
      { playerId: 'p2', offerId: 'x1', round: 1, signedAt: 0 },
      { playerId: 'p3', offerId: 'x2', round: 2, signedAt: 0 },
    ];
    cp.bargain.graceUntil = null;
    for (const p of cp.players) {
      p.nodeId = 'hall';
      if (p.id === 'p3' || p.id === 'p4') { p.hp = 0; p.downed = true; }
    }
    g.h.restore(cp);
    for (const [reviver, target] of order) assert.equal(g.cmd(reviver, 'revive', { targetId: target }).ok, true);
    g.advance(D.REVIVE_MS);
    return g;
  };
  // living before: p1 (unsigned) + p2 (signer); downed: p3 (signer) + p4 (unsigned). Signer alone back = 2/3 majority; both back = 2/4.
  for (const order of [[['p1', 'p3'], ['p2', 'p4']], [['p1', 'p4'], ['p2', 'p3']]]) {
    const g = build(order);
    assert.equal(g.h.getPhase(), 'R3', `old engine: ${JSON.stringify(order)} gave ${g.h.getPhase()} (verdict depended on insertion order)`);
    assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 2);
  }
  // And when the batch really is a loss, nothing mutates after the terminal outcome.
  const g = fastForwardToR3({ seed: 313, players: ['p1', 'p2', 'p3', 'p4'] });
  parkDemonAt(g.h, FAR_NODE);
  const cp = g.h.checkpoint();
  cp.bargain.contracts = ['p2', 'p3', 'p4'].map((id, i) => ({ playerId: id, offerId: `x${i}`, round: 1, signedAt: 0 }));
  cp.bargain.graceUntil = null;
  for (const p of cp.players) { p.nodeId = 'hall'; if (p.id === 'p3' || p.id === 'p4') { p.hp = 0; p.downed = true; } }
  g.h.restore(cp);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true);
  g.advance(D.REVIVE_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  const log = g.h.getLog();
  const failedAt = log.findIndex((e) => e.type === 'failed');
  assert.ok(failedAt >= 0);
  assert.equal(log.slice(failedAt + 1).some((e) => e.type === 'revived'), false, 'old engine: the second revive completed AFTER the run failed');
});

test('P2-6 fix: a two-hop Noise Dash lane must be forward-straight in room coordinates (no doubling back / diagonal jink)', () => {
  const dashAt = (demonNode, playerNode) => {
    const g = fastForwardToR3({ seed: 315, players: ['p1', 'p2'] });
    parkDemonAt(g.h, demonNode);
    tweakPlayers(g.h, (p) => { p.nodeId = p.id === 'p1' ? playerNode : 'yard'; });
    const cp = g.h.checkpoint();
    cp.boss.dashArmed = true;
    cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
    cp.nextDashCheckAt = cp.vt;
    g.h.restore(cp);
    g.advance(50);
    return g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'demon-dash') || null;
  };
  assert.equal(dashAt('mouth', 'tribute-door'), null, 'mouth -> spine -> tribute-door doubles back diagonally: no dash');
  assert.ok(dashAt('mouth', 'spine'), 'a single hop is always a lane');
  assert.ok(dashAt('hall', 'tribute-door'), 'hall -> hall-fork -> tribute-door is dead straight');
  assert.equal(dashAt('corner-a', 'hall-fork'), null, 'corner-a -> hall -> hall-fork turns 90 degrees');
});

test('R12 fix: an attack aimed at a player who disconnects is dropped AT the disconnect, whatever the slicing', () => {
  for (const sliced of [false, true]) {
    const g = setupPrepAndStartR1({ seed: 321, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    const imp = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.alive);
    tweakPlayers(g.h, (p) => { p.nodeId = p.id === 'p1' ? 'yard' : imp.nodeId; });
    let target = null;
    for (let k = 0; k < 400 && !target; k += 1) {
      g.advance(50);
      const atk = g.h.getSnapshot('p2').haunt.attacks.find((a) => a.targetId === 'p2' || a.targetId === 'p3');
      if (atk) target = atk.targetId;
    }
    assert.ok(target, 'an imp lunge was telegraphed at p2 or p3');
    g.h.setConnected(target, false, g.getNow());
    const at = lastEntry(g, 'disconnected').t;
    if (sliced) for (let k = 0; k < 20; k += 1) g.advance(25); else g.advance(500);
    const dropped = g.h.getLog().find((e) => e.type === 'attack-cancelled' && e.targetId === target);
    assert.ok(dropped, 'the lunge was cancelled');
    assert.equal(dropped.t, at, `${sliced ? 'sliced' : 'one big advance'}: dropped at the disconnect instant, not at whichever step noticed`);
  }
});

// ================================================================ GPT re-check round 3
// Banish ritual rig: p1 = Caller at spine, `circle` players at hall. Returns the begin results; nothing is acked.
function rigRitual(g, circle, { callerFirst = false } = {}) {
  g.walkTo('p1', D.BANISH_NODE);
  assert.equal(g.cmd('p1', 'speakTrueName').ok, true);
  for (const pid of circle) g.walkTo(pid, D.CIRCLE_NODE);
  const out = {};
  const beginCircles = () => { for (const pid of circle) out[pid] = g.cmd(pid, 'beginCircle'); };
  if (callerFirst) { out.p1 = g.cmd('p1', 'beginBanish'); beginCircles(); } else { beginCircles(); out.p1 = g.cmd('p1', 'beginBanish'); }
  return out;
}
const ritualOf = (g) => g.h.getSnapshot('p1').haunt.demon.ritual;
const markedOf = (g) => g.h.getSnapshot('p1').haunt.demon.reaper.markedId;

test('P1-1 fix: begin commands cannot extend a hold lease: repeated beginCircle/beginBanish at 1000ms do not carry a ritual to the end with zero holdAcks', () => {
  const g = fastForwardToR3({ seed: 401, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  const r = rigRitual(g, ['p2']);
  assert.equal(r.p2.ok && r.p1.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'beginCircle').error.code, 'ALREADY_CHANNELLING', 'old engine: a repeated begin re-armed the lease');
  assert.equal(g.cmd('p1', 'beginBanish').error.code, 'ALREADY_CHANNELLING');
  g.advance(1000); // t = 2000 with zero holdAcks: both leases (1500) lapsed
  const fin = g.cmd('p1', 'finishBanish', { channelId: r.p1.channelId });
  assert.equal(fin.ok, false, 'old engine: DEMON_BANISHED with zero heartbeats');
  assert.notEqual(g.h.getPhase(), 'COMPLETE');

  // The leases themselves are untouched by a rejected begin.
  const h2 = fastForwardToR3({ seed: 403, players: ['p1', 'p2'] });
  parkDemonAt(h2.h, FAR_NODE);
  rigRitual(h2, ['p2']);
  h2.advance(1000);
  const before = h2.h.checkpoint().holds.map((h) => [h.id, h.leaseExpiresAt]);
  h2.cmd('p2', 'beginCircle'); h2.cmd('p1', 'beginBanish');
  assert.deepEqual(h2.h.checkpoint().holds.map((h) => [h.id, h.leaseExpiresAt]), before);

  // The reform path is kept: a live circle holder re-sends beginCircle while the ritual needs re-forming (after a break) -> ok,
  // fresh initial lease. Progress does not run while paused, so this banks nothing.
  const f = fastForwardToR3({ seed: 405, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(f.h, FAR_NODE);
  const rr = rigRitual(f, ['p2', 'p3']);
  f.advance(500);
  for (const [pid, ch] of [['p1', rr.p1.channelId], ['p2', rr.p2.channelId], ['p3', rr.p3.channelId]]) f.cmd(pid, 'holdAck', { channelId: ch });
  assert.equal(f.cmd('p2', 'cancel').ok, true); // circle break
  assert.equal(ritualOf(f).needsReform, true);
  f.advance(700);
  const leaseBefore = f.h.checkpoint().holds.find((h) => h.playerId === 'p3').leaseExpiresAt;
  const re = f.cmd('p3', 'beginCircle'); // p3 is still holding; the phone re-sends begin because needsReform
  assert.equal(re.ok, true, JSON.stringify(re));
  assert.equal(re.leaseExpiresAt, leaseBefore, 'a begin on a LIVE hold never touches its lease (only holdAck does)');
});

test('P1-2 fix: ALL-STOP retained progress dies when the Caller abandons the ritual (walks off, drops, seat expires)', () => {
  const rig = (seed) => {
    const g = fastForwardToR3({ seed, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    const r = rigRitual(g, ['p2', 'p3']);
    g.advance(900);
    for (const [pid, ch] of [['p1', r.p1.channelId], ['p2', r.p2.channelId], ['p3', r.p3.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    g.advance(900);
    for (const [pid, ch] of [['p1', r.p1.channelId], ['p2', r.p2.channelId], ['p3', r.p3.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    assert.equal(ritualOf(g).progressMs, 1800);
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.equal(ritualOf(g).progressMs, 1800, 'an honest freeze keeps the progress');
    return g;
  };
  // (a) walk off the node and back
  const a = rig(407);
  const away = a.h.getSnapshot('p1').nodes.find((n) => n.id === D.BANISH_NODE).connections.find((id) => !a.h.getSnapshot('p1').nodes.find((n) => n.id === id).forbidden);
  assert.equal(a.cmd('p1', 'move', { toNodeId: away }).ok, true);
  assert.equal(a.cmd('p1', 'move', { toNodeId: D.BANISH_NODE }).ok, true);
  assert.equal(a.cmd('p1', 'beginBanish').ok, true);
  assert.ok(!ritualOf(a) || ritualOf(a).progressMs === 0, `old engine: the Caller won after 100ms (progress ${ritualOf(a) && ritualOf(a).progressMs})`);
  // (b) drop and reconnect while stopped
  const b = (() => {
    const g = fastForwardToR3({ seed: 409, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    const r = rigRitual(g, ['p2', 'p3']);
    g.advance(900);
    for (const [pid, ch] of [['p1', r.p1.channelId], ['p2', r.p2.channelId], ['p3', r.p3.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    g.h.setConnected('p1', false, g.getNow()); // host drop while stopped: the Caller abandoned
    g.h.setConnected('p1', true, g.getNow());
    assert.equal(g.cmd('p1', 'resume').ok, true);
    return g;
  })();
  assert.equal(ritualOf(b), null, 'a Caller who dropped no longer owns the retained progress');
  // (c) seat expiry of a non-host Caller
  const c = (() => {
    const g = fastForwardToR3({ seed: 411, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    g.walkTo('p2', D.BANISH_NODE);
    assert.equal(g.cmd('p2', 'speakTrueName').ok, true);
    g.walkTo('p1', D.CIRCLE_NODE); g.walkTo('p3', D.CIRCLE_NODE);
    const c1 = g.cmd('p1', 'beginCircle'); const c3 = g.cmd('p3', 'beginCircle'); const b2 = g.cmd('p2', 'beginBanish');
    g.advance(900);
    for (const [pid, ch] of [['p1', c1.channelId], ['p3', c3.channelId], ['p2', b2.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    assert.equal(g.cmd('p1', 'allStop').ok, true);
    g.h.setConnected('p2', false, g.getNow());
    g.h.expireSeat('p2', g.getNow());
    assert.equal(g.cmd('p1', 'resume').ok, true);
    return g;
  })();
  assert.equal(ritualOf(c), null, 'the expired Caller took the retained progress with them');
});

test('P2-3 fix: fractional config delays are floored: trackingImmunityDelayMs 2500.3 gives the same activation time for any slicing', () => {
  const run = (sliceMs) => {
    const g = setupPrepAndStartR1({ seed: 413, players: ['p1', 'p2'], trackingImmunityDelayMs: 2500.3 });
    parkDemonAt(g.h, FAR_NODE);
    assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
    const lostAt = g.h.checkpoint().vt;
    for (let left = 3000; left > 0; left -= sliceMs) g.advance(Math.min(sliceMs, left));
    const e = g.h.getLog().find((x) => x.type === 'tracking-immunity-active');
    return { lostAt, at: e && e.t, delay: g.h.checkpoint().trackingImmunityDelayMs };
  };
  const big = run(3000);
  const fine = run(10);
  assert.equal(makeHarness({ trackingImmunityDelayMs: 2500.3 }).h.checkpoint().trackingImmunityDelayMs, 2500, 'config floored at construction (no restore involved)');
  assert.equal(big.delay, 2500);
  assert.deepEqual(fine, big, 'old engine: 2500.3 activated at one vt for a big step and another for 10 ms slices');
  assert.equal(big.at, big.lostAt + 2500);
  // restore floors too
  const g = setupPrepAndStartR1({ seed: 415, players: ['p1', 'p2'] });
  const cp = g.h.checkpoint();
  cp.trackingImmunityDelayMs = 1234.9;
  g.h.restore(cp);
  assert.equal(g.h.checkpoint().trackingImmunityDelayMs, 1234);
});

test('P2-4 fix: circle membership is reconciled the instant the roster changes (reconnect / disconnect), no 1 ms dependence', () => {
  const markAfter = (kind, waitMs) => {
    const g = fastForwardToR3({ seed: 417, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    if (kind === 'reconnect') g.h.setConnected('p3', false, g.getNow()); // circle forms WITHOUT p3 (not up)
    const r = rigRitual(g, kind === 'reconnect' ? ['p2'] : ['p2']);
    for (const [pid, ch] of [['p1', r.p1.channelId], ['p2', r.p2.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    if (kind === 'reconnect') assert.equal(ritualOf(g).circleFormed, true, 'circle formed without the absent p3');
    else assert.equal(ritualOf(g).circleFormed, false, 'p3 is up and not holding: no circle yet');
    g.h.setConnected('p3', kind === 'reconnect', g.getNow());
    if (waitMs) g.advance(waitMs);
    g.cmd('p2', 'cancel');
    return { marked: markedOf(g), paused: g.h.getLog().some((e) => e.type === 'ritual-paused') };
  };
  for (const kind of ['reconnect', 'disconnect']) {
    const now = markAfter(kind, 0);
    const later = markAfter(kind, 1);
    assert.deepEqual(now, later, `${kind}: the same instant and 1 ms later must agree (old engine: ${JSON.stringify(now)} vs ${JSON.stringify(later)})`);
  }
});

test('P2-5 fix: Caller and circle leases expiring at the same instant give the same outcome in either insertion order (Caller first)', () => {
  const outcome = (callerFirst) => {
    const g = fastForwardToR3({ seed: 419, players: ['p1', 'p2'] });
    parkDemonAt(g.h, FAR_NODE);
    const r = rigRitual(g, ['p2'], { callerFirst });
    assert.equal(r.p1.ok && r.p2.ok, true);
    g.advance(D.HOLD_LEASE_MS); // both leases lapse at this very instant, nobody acked
    return { marked: markedOf(g), ritual: ritualOf(g), paused: g.h.getLog().filter((e) => e.type === 'ritual-paused').length };
  };
  const a = outcome(true);
  const b = outcome(false);
  assert.deepEqual(a, b, `old engine: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  assert.equal(b.marked, null);
});

test('P2-6 fix: a huge clock jump is clamped to MAX_CATCHUP_MS, logged, finishes fast and never throws (same rule as the Troll)', () => {
  assert.equal(D.MAX_CATCHUP_MS, 900000);
  const FOURTEEN_DAYS = 14 * 24 * 3600 * 1000;
  const g = fastForwardToR3({ seed: 317, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  for (const id of ['p1', 'p2', 'p3']) assert.equal(g.cmd(id, 'trackingState', { state: 'lost' }).ok, true);
  const before = g.h.checkpoint();
  const t0 = Date.now();
  g.advance(FOURTEEN_DAYS);
  const wall = Date.now() - t0;
  const after = g.h.checkpoint();
  assert.ok(wall < 5000, `a 14-day jump must finish fast (took ${wall} ms)`);
  assert.equal(after.lastReal, before.lastReal + FOURTEEN_DAYS, 'the wall clock itself moves on');
  const clamp = g.h.getLog().find((e) => e.type === 'clock-jump-clamped');
  assert.deepEqual({ requestedMs: clamp.requestedMs, simulatedMs: clamp.simulatedMs }, { requestedMs: FOURTEEN_DAYS, simulatedMs: D.MAX_CATCHUP_MS });
  if (!['FAILED', 'COMPLETE', 'STOPPED'].includes(g.h.getPhase())) assert.equal(after.vt - before.vt, D.MAX_CATCHUP_MS, 'exactly the cap was simulated');
  // At/below the cap nothing is clamped, and chunked advances equal one big advance.
  const mk = () => { const x = fastForwardToR3({ seed: 319, players: ['p1', 'p2'] }); parkDemonAt(x.h, FAR_NODE); return x; };
  const one = mk(); one.advance(D.MAX_CATCHUP_MS);
  const two = mk(); two.advance(450000); two.advance(450000);
  assert.equal(one.h.getLog().some((e) => e.type === 'clock-jump-clamped'), false);
  assert.equal(hash(one.h.getLog().filter((e) => e.type !== 'clock-jump-clamped')), hash(two.h.getLog()));
});

test('P2-7 fix: a signed and an unsigned loophole completion are indistinguishable in every public event/snapshot (no `broken`/`broke` anywhere)', () => {
  const run = (answer) => {
    const g = fastForwardToR3({ seed: 421, players: ['p1', 'p2'], answers: { 1: answer } });
    parkDemonAt(g.h, FAR_NODE);
    g.walkTo('p1', D.LOOPHOLE_NODE);
    const lh = g.cmd('p1', 'beginLoophole');
    assert.equal(lh.ok, true, JSON.stringify(lh));
    for (let k = 0; k < 10; k += 1) { g.advance(1000); g.cmd('p1', 'holdAck', { channelId: lh.channelId }); }
    const done = g.cmd('p1', 'finishLoophole', { channelId: lh.channelId });
    assert.equal(done.ok, true, JSON.stringify(done));
    const strip = (snap) => { const c = JSON.parse(JSON.stringify(snap)); if (c.you) delete c.you.bargain; return c; };
    return { done, log: g.h.getLog(), snaps: ['p1', 'p2'].map((id) => strip(g.h.getSnapshot(id))), raw: ['p1', 'p2'].map((id) => g.h.getSnapshot(id)), g };
  };
  const signed = run('signBargain');
  const unsigned = run('refuseBargain');
  assert.ok(signed.g.h.getPrivateLog().some((e) => e.type === 'bargain-broken'), 'the signed run really broke a contract');
  assert.equal(unsigned.g.h.getPrivateLog().some((e) => e.type === 'bargain-broken'), false);
  assert.deepEqual(signed.done, unsigned.done, 'acting player result identical');
  assert.deepEqual(signed.log, unsigned.log, 'public log identical (old/injected `broken` would differ here)');
  assert.deepEqual(signed.snaps, unsigned.snaps, 'public snapshots identical apart from the viewer\'s own bargain block');
  const keys = new Set();
  const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); } };
  walk(signed.log); walk(signed.done); walk(signed.snaps);
  for (const k of ['broken', 'broke', 'brokenBy']) assert.equal(keys.has(k), false, `public key ${k} leaks the contract result`);
  const held = signed.log.find((e) => e.type === 'demon-loophole-held');
  assert.deepEqual(Object.keys(held).sort(), ['channelId', 'commandId', 'nodeId', 'phase', 'playerId', 't', 'type']);
});

test('R12 pin: a lunge that resolves at VT 7500 reschedules that imp\'s next patrol for 11500 (patrol never fires on the next tick)', () => {
  const g = setupPrepAndStartR1({ seed: 423, players: ['p1', 'p2'] });
  parkDemonAt(g.h, FAR_NODE);
  const imp = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.alive);
  tweakPlayers(g.h, (p) => { p.nodeId = imp.nodeId; });
  let resolved = null;
  for (let k = 0; k < 400 && !resolved; k += 1) {
    g.advance(50);
    resolved = g.h.getLog().find((e) => e.type === 'attack-resolved');
  }
  assert.ok(resolved, 'a lunge resolved');
  const cp = g.h.checkpoint();
  const e = cp.imps.find((x) => x.id === resolved.creatureId);
  assert.equal(resolved.t, 7500);
  assert.equal(e.nextPatrolAt, 11500, 'old engine: the stale (overdue) patrol time fired on the very next tick');
  assert.equal(g.h.getLog().some((x) => x.type === 'enemy-moved' && x.enemyId === e.id && x.t > resolved.t && x.t < 11500), false);
});

// ================================================================ GPT re-check round 4
test('R4-1 fix: re-forming a paused ritual never renews a live hold\'s lease (disconnect p3, form, reconnect p3, repeat begins, zero holdAcks)', () => {
  const g = fastForwardToR3({ seed: 425, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  g.h.setConnected('p3', false, g.getNow());
  const r = rigRitual(g, ['p2']);
  assert.equal(r.p1.ok && r.p2.ok, true);
  assert.equal(ritualOf(g).circleFormed, true, 'formed without the absent p3');
  g.advance(1000);
  g.h.setConnected('p3', true, g.getNow()); // p3 is up and not holding: the ritual pauses
  assert.equal(ritualOf(g).paused, true);
  const leases = () => g.h.checkpoint().holds.map((h) => [h.id, h.leaseExpiresAt]);
  const before = leases();
  g.cmd('p1', 'beginBanish');
  g.cmd('p2', 'beginCircle');
  assert.deepEqual(leases(), before, 'old engine: both live leases were extended by 1000 ms');
  g.h.setConnected('p3', false, g.getNow()); // the circle is whole again
  g.advance(1000); // t = 2000, no heartbeat ever sent
  const fin = g.cmd('p1', 'finishBanish', { channelId: r.p1.channelId });
  assert.equal(fin.ok, false, 'old engine: banished with ZERO holdAcks');
  assert.notEqual(g.h.getPhase(), 'COMPLETE');
});

test('R4-2 fix: bargain answers must name the offer (offerId); a delayed answer to an older whisper can never sign a newer one', () => {
  const g = fastForwardToR3({ seed: 42, matchNonce: 11, players: ['p1', 'p2'], answers: { 1: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const offers = g.h.getDirectorSnapshot().director.bargain.offers;
  const r2 = offers.find((o) => o.round === 2);
  const r3 = offers.find((o) => o.round === 3);
  assert.ok(r2 && r3, 'both whispers were issued');
  assert.match(r3.id, /^offer-r3$/, 'the visible id is derived from the round only');
  assert.ok(r3.id.length <= D.OFFER_ID_MAX);
  const raw = (pid, type, fields) => g.h.dispatch(pid, Object.assign({ type, commandId: `raw-${type}-${Math.random()}`, stopGeneration: g.h.getStopGeneration() }, fields), g.getNow());
  const publicBefore = JSON.stringify(g.h.getLog());
  const contractsBefore = JSON.stringify(g.h.getDirectorSnapshot().director.bargain.contracts);
  // the delayed answer to the ROUND 2 whisper arrives during round 3
  const late = raw(r2.recipientId, 'signBargain', { offerId: r2.id });
  assert.equal(late.ok, false);
  assert.equal(late.error.code, 'OFFER_STALE', 'old engine: it signed the round-3 whisper and the game went straight to FAILED');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(JSON.stringify(g.h.getLog()), publicBefore, 'nothing is logged publicly');
  assert.equal(JSON.stringify(g.h.getDirectorSnapshot().director.bargain.contracts), contractsBefore, 'no state change');
  assert.equal(raw(r3.recipientId, 'refuseBargain', {}).error.code, 'INVALID_COMMAND', 'offerId is required');
  assert.equal(raw(r3.recipientId, 'refuseBargain', { offerId: 7 }).error.code, 'INVALID_COMMAND');
  assert.equal(raw(r3.recipientId, 'signBargain', { offerId: 'offer-999' }).error.code, 'OFFER_STALE');
  const good = raw(r3.recipientId, 'refuseBargain', { offerId: r3.id });
  assert.equal(good.ok, true, JSON.stringify(good));
});

test('R4-3 fix: a host-pause freeze never forms a phantom circle or a Reaper mark; the circle is judged on resume', () => {
  const g = fastForwardToR3({ seed: 427, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p2', D.BANISH_NODE);
  assert.equal(g.cmd('p2', 'speakTrueName').ok, true);
  g.walkTo('p3', D.CIRCLE_NODE);
  const c3 = g.cmd('p3', 'beginCircle');
  const b2 = g.cmd('p2', 'beginBanish');
  assert.equal(c3.ok && b2.ok, true);
  assert.equal(ritualOf(g).circleFormed, false, 'host p1 is up and holds nothing: no circle');
  g.h.setConnected('p1', false, g.getNow()); // host drops: play is frozen
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(ritualOf(g).circleFormed, false, 'old engine: reconcile formed a circle during the freeze');
  assert.equal(g.cmd('p3', 'cancel').ok, true);
  assert.equal(markedOf(g), null, 'old engine: a Reaper mark at zero progress');
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(markedOf(g), null, 'and it survived the reconnect');
  assert.equal(g.h.getLog().some((e) => e.type === 'ritual-paused'), false);
});

test('R4-4 fix: the replay cache key is a collision-free tuple (player "p2:x" + command "A" vs player "p2" + command "x:A")', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p2:x'] });
  assert.equal(g.cmd('p1', 'begin').ok, true);
  const send = (pid, commandId) => g.h.dispatch(pid, { type: 'cancel', commandId, stopGeneration: g.h.getStopGeneration() }, g.getNow());
  const first = send('p2:x', 'A');
  assert.equal(first.replayed, undefined);
  const second = send('p2', 'x:A');
  assert.equal(second.replayed, undefined, 'old engine: replayed another player\'s cached result');
  assert.equal(send('p2', 'x:A').replayed, true, 'a true repeat is still replayed');
});

test('R12 pin 2: a lethal dash resolves BEFORE patrol in the same step: the hound standing on the dead player moves (hall-fork -> elsewhere)', () => {
  const g = toR2({ seed: 429, players: ['p1', 'p2'] });
  const cp = g.h.checkpoint();
  const wave = cp.houndWaves.waves[cp.houndWaves.currentWaveIndex];
  wave.enemies.forEach((e, i) => { e.nodeId = i === 0 ? 'hall-fork' : 'yard'; e.nextPatrolAt = cp.vt + 1000000; e.stumbledUntil = 0; });
  const resolveAt = cp.vt + D.DASH_TELEGRAPH_MS; // the dash is armed (and its telegraph starts) at the first instant
  wave.enemies[0].nextPatrolAt = resolveAt;
  for (const p of cp.players) { p.nodeId = p.id === 'p1' ? 'hall-fork' : 'yard'; if (p.id === 'p1') p.hp = 20; }
  cp.nextEnemyAttackAt = cp.vt + 1000000;
  cp.boss.dashArmed = true;
  cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
  cp.nextDashCheckAt = cp.vt;
  cp.brain.nodeId = 'hall'; cp.brain.state = 'Patrol'; cp.brain.chase = null; cp.brain.attack = null; cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 60000;
  g.h.restore(cp);
  g.advance(1);
  assert.ok(g.h.getSnapshot('p2').haunt.attacks.some((a) => a.kind === 'demon-dash'), 'the dash is telegraphed');
  g.advance(D.DASH_TELEGRAPH_MS - 1);
  assert.equal(g.h.checkpoint().vt, resolveAt);
  const log = g.h.getLog();
  assert.ok(log.some((e) => e.type === 'downed' && e.playerId === 'p1'), 'the 20-damage dash killed p1');
  assert.equal(g.h.getPhase(), 'R2', 'p2 is alive elsewhere');
  const moved = log.find((e) => e.type === 'enemy-moved' && e.t === resolveAt);
  assert.ok(moved, 'reordered engine: the patrol ran while p1 was still alive on the hound\'s node and skipped it');
  assert.notEqual(moved.nodeId, 'hall-fork');
});

// ================================================================ GPT re-check round 5
test('R5-1 fix: the whisper schedule never looks at private answers: every other player\'s whole view is identical whether the R1 recipient signed or refused (many nonces, connectivity patterns)', () => {
  let witnessed = 0;
  for (const roster of [['p1', 'p2'], ['p1', 'p2', 'p3']]) for (const matchNonce of [2, 3, 5, 14, 21, 34, 55]) {
    for (const pattern of ['home', 'away', 'others-refuse']) {
      const run = (answer) => {
        const g = setupPrepAndStartR1({ seed: 42, matchNonce, players: roster });
        const a = recipientOf(g, 1);
        const others = roster.filter((x) => x !== a);
        assert.equal(g.cmd(a, answer).ok, true);
        parkDemonAt(g.h, FAR_NODE);
        clearActiveEnemies(g, 'p1', 'BREATHER_1');
        const gone = pattern === 'away' ? others.find((x) => x !== 'p1') : null; // the host never drops here (it would freeze the game)
        if (gone) g.h.setConnected(gone, false, g.getNow()); // away exactly when the R2 whisper is issued
        assert.equal(g.cmd('p1', 'skipBreather').ok, true);
        if (gone) g.h.setConnected(gone, true, g.getNow());
        // Everyone's own whisper (the Caller's own signed flag legitimately differs, but their whisper must not).
        const whispers = () => roster.map((id) => g.h.getSnapshot(id).you.bargain.offer);
        const views = { r2: others.map((id) => g.h.getSnapshot(id)), w2: whispers() };
        if (pattern === 'others-refuse') {
          for (const id of others) {
            const o = g.h.getSnapshot(id).you.bargain.offer;
            if (o) assert.equal(g.cmd(id, 'refuseBargain', { offerId: o.offerId }).ok, true);
          }
        }
        parkDemonAt(g.h, FAR_NODE);
        clearActiveEnemies(g, 'p1', 'BREATHER_2');
        assert.equal(g.cmd('p1', 'skipBreather').ok, true);
        assert.equal(g.h.getPhase(), 'R3');
        views.r3 = others.map((id) => g.h.getSnapshot(id));
        views.w3 = whispers();
        return { g, others, views };
      };
      const signed = run('signBargain');
      const refused = run('refuseBargain');
      const tag = `nonce ${matchNonce} / ${pattern}`;
      assert.deepEqual(signed.others, refused.others);
      assert.deepEqual(signed.views, refused.views, `${tag}: another player's snapshot (whisper id/text/existence included) depends on a private answer`);
      assert.equal(JSON.stringify(signed.g.h.getLog()), JSON.stringify(refused.g.h.getLog()), `${tag}: public logs differ`);
      for (const v of [...signed.views.w2, ...signed.views.w3]) if (v) witnessed += 1;
    }
  }
  assert.ok(witnessed >= 30, `the grid must actually exercise whispers to the other players (${witnessed})`);
});

test('R6-1 fix: a recipient who already signed is still whispered to; answering is a no-op and never unsigns', () => {
  const g = fastForwardToR3({ seed: 42, matchNonce: 11, players: ['p1', 'p2'], answers: { 1: 'signBargain' } });
  const signer = g.h.getDirectorSnapshot().director.bargain.contracts[0].playerId;
  const offers = g.h.getDirectorSnapshot().director.bargain.offers;
  assert.equal(offers.length, 3, 'one whisper per round, whoever signed');
  assert.deepEqual(offers.map((o) => o.round), [1, 2, 3]);
  const mine = g.h.getSnapshot(signer).you.bargain;
  assert.equal(mine.signed, true);
  if (mine.offer) {
    assert.equal(g.cmd(signer, 'refuseBargain', { offerId: mine.offer.offerId }).ok, true);
    assert.equal(g.h.getSnapshot(signer).you.bargain.signed, true, 'a no-op answer cannot unsign');
  }
});

test('R5-2 fix: seat expiry during a host pause is not judged mid-freeze: both orders end in the same place, and the final roster is judged on reconnect', () => {
  const build = (expireOrder) => {
    const g = fastForwardToR3({ seed: 303, players: ['p1', 'p2', 'p3', 'p4'] });
    parkDemonAt(g.h, FAR_NODE);
    const cp = g.h.checkpoint();
    cp.bargain.contracts = ['p1', 'p4'].map((id, i) => ({ playerId: id, offerId: `x${i}`, round: i + 1, signedAt: 0 }));
    cp.bargain.graceUntil = null;
    g.h.restore(cp);
    for (const id of ['p2', 'p4', 'p1']) g.h.setConnected(id, false, g.getNow()); // host last: freeze
    assert.equal(g.h.isHostPaused(), true);
    for (const id of expireOrder) assert.equal(g.h.expireSeat(id, g.getNow()).expired, true);
    return g;
  };
  const verdict = (g) => ({ phase: g.h.getPhase(), seats: g.h.getSnapshot('p3').players.map((p) => p.id).sort() });
  const a = build(['p2', 'p4']);
  assert.equal(a.h.getPhase(), 'R3', 'old engine: FAILED on the first expiry, mid-freeze');
  const b = build(['p4', 'p2']);
  assert.equal(b.h.getPhase(), 'R3');
  a.h.setConnected('p1', true, a.getNow());
  b.h.setConnected('p1', true, b.getNow());
  assert.deepEqual(verdict(a), verdict(b), 'same final roster, same outcome');
  assert.equal(a.h.getPhase(), 'R3', 'final roster p1(signer)+p3 is 1/2: no majority');

  // The final roster IS judged the moment the pause lifts: p1(S)+p3+p4(S, in grace) = 2/3 -> lost on reconnect, not before.
  const c = build(['p2']);
  assert.equal(c.h.getPhase(), 'R3', 'frozen: nothing is judged');
  c.h.setConnected('p1', true, c.getNow());
  assert.equal(c.h.getPhase(), 'FAILED');
  assert.equal(c.h.getLog().filter((e) => e.type === 'failed').pop().reason, 'bargain-majority');

  // A promotion that lifts the pause judges too: expiring the host seat promotes p3 and resumes play.
  const d = build(['p2']);
  d.h.setConnected('p3', true, d.getNow()); // someone connected, host still away
  assert.equal(d.h.getPhase(), 'R3');
  assert.equal(d.h.expireSeat('p1', d.getNow()).expired, true);
  assert.equal(d.h.isHostPaused(), false);
  assert.equal(d.h.getPhase(), 'R3', 'roster p3 + p4(S, grace): 1/2');
});

test('R5-3 fix: nothing is penalised during a host pause: a circle break (cancel / tracking loss / holder drop) marks nobody; the circle settles on resume', () => {
  for (const variant of ['cancel', 'tracking-lost', 'disconnect']) {
    const g = fastForwardToR3({ seed: 427, players: ['p1', 'p2', 'p3'] });
    parkDemonAt(g.h, FAR_NODE);
    g.h.setConnected('p3', false, g.getNow());
    const r = rigRitual(g, ['p2']);
    assert.equal(r.p1.ok && r.p2.ok, true);
    g.advance(400);
    for (const [pid, ch] of [['p1', r.p1.channelId], ['p2', r.p2.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
    assert.equal(ritualOf(g).circleFormed, true);
    g.h.setConnected('p1', false, g.getNow()); // host drops: freeze
    assert.equal(g.h.isHostPaused(), true);
    g.h.setConnected('p3', true, g.getNow());
    if (variant === 'cancel') assert.equal(g.cmd('p2', 'cancel').ok, true);
    else if (variant === 'tracking-lost') assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
    else g.h.setConnected('p2', false, g.getNow());
    assert.equal(markedOf(g), null, `${variant}: old engine marked p3 during the freeze`);
    assert.equal(g.h.getLog().some((e) => e.type === 'ritual-paused'), false, `${variant}: no break recorded`);
    g.h.setConnected('p1', true, g.getNow());
    if (variant === 'disconnect') g.h.setConnected('p2', true, g.getNow());
    assert.equal(markedOf(g), null, `${variant}: and nothing is charged on resume either`);
    assert.equal(ritualOf(g) && ritualOf(g).circleFormed, false, `${variant}: the circle is settled (not formed) on resume`);
  }
});

// ================================================================ GPT re-check round 6
test('R6-2 fix: expireSeats(ids) expires the whole batch, promotes once and judges once: a host and a signer dropping together give the same outcome in either order', () => {
  assert.equal(typeof D.createDemonHaunt({ roomId: 'minotaur-room-a' }).expireSeats, 'function');
  const run = (ids) => {
    const g = fastForwardToR3({ seed: 42, matchNonce: 2, players: ['p1', 'p2', 'p3', 'p4'] });
    parkDemonAt(g.h, FAR_NODE);
    const cp = g.h.checkpoint();
    cp.bargain.contracts = ['p2', 'p3'].map((id, i) => ({ playerId: id, offerId: `x${i}`, round: i + 1, signedAt: 0 }));
    cp.bargain.graceUntil = null;
    g.h.restore(cp);
    g.h.setConnected('p2', false, g.getNow());
    g.h.setConnected('p1', false, g.getNow()); // host drops together with a signer
    assert.equal(g.h.isHostPaused(), true);
    const res = g.h.expireSeats(ids, g.getNow());
    return { g, res, verdict: { phase: g.h.getPhase(), host: g.h.getHost(), seats: g.h.getSnapshot('p3').players.map((p) => p.id), paused: g.h.isHostPaused() } };
  };
  const a = run(['p1', 'p2']);
  const b = run(['p2', 'p1']);
  assert.deepEqual(a.verdict, b.verdict, 'old (sequential) behaviour: FAILED one way, R3 the other');
  assert.equal(a.verdict.phase, 'R3', 'final roster p3(signer)+p4 is 1/2: no majority');
  assert.equal(a.verdict.host, 'p3');
  assert.equal(a.verdict.paused, false, 'a connected promotee lifts the pause');
  assert.deepEqual({ expired: a.res.expired, promotedHost: a.res.promotedHost, previousHost: a.res.previousHost, hostResumed: a.res.hostResumed },
    { expired: true, promotedHost: 'p3', previousHost: 'p1', hostResumed: true });
  assert.equal(a.res.previousHost, b.res.previousHost);
  // Ids that cannot expire (connected / unknown) are ignored; nothing expiring is a plain `expired: false`.
  assert.equal(a.g.h.expireSeats(['p3', 'nobody'], a.g.getNow()).expired, false);
});

test('R6-3 fix: a retained Caller who holds some OTHER channel cannot dodge abandonment by dropping during a host pause', () => {
  const g = fastForwardToR3({ seed: 431, players: ['p1', 'p2', 'p3'], loopholeMirrorWaiver: true });
  parkDemonAt(g.h, FAR_NODE);
  g.walkTo('p2', D.BANISH_NODE);
  assert.equal(g.cmd('p2', 'speakTrueName').ok, true);
  g.walkTo('p1', D.CIRCLE_NODE); g.walkTo('p3', D.CIRCLE_NODE);
  const c1 = g.cmd('p1', 'beginCircle'); const c3 = g.cmd('p3', 'beginCircle'); const b2 = g.cmd('p2', 'beginBanish');
  for (let k = 0; k < 2; k += 1) {
    g.advance(900);
    for (const [pid, ch] of [['p1', c1.channelId], ['p3', c3.channelId], ['p2', b2.channelId]]) g.cmd(pid, 'holdAck', { channelId: ch });
  }
  assert.equal(ritualOf(g).progressMs, 1800);
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(ritualOf(g).progressMs, 1800, 'an honest freeze retains the progress');
  const lh = g.cmd('p2', 'beginLoophole'); // an unrelated hold at the same node
  assert.equal(lh.ok, true, JSON.stringify(lh));
  g.h.setConnected('p1', false, g.getNow()); // host pause
  g.h.setConnected('p2', false, g.getNow()); // the retained Caller drops
  g.h.setConnected('p1', true, g.getNow());
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(ritualOf(g), null, 'old engine: the loophole hold shielded the retained progress; the Caller banished in 200 ms');
});

test('R6-4 fix: a host drop 1 ms before a lethal dash does not erase it: on reconnect the run ends exactly as in the uninterrupted control', () => {
  const build = () => {
    const g = fastForwardToR3({ seed: 433, players: ['p1', 'p2'] });
    parkDemonAt(g.h, 'hall');
    tweakPlayers(g.h, (p) => { p.nodeId = p.id === 'p1' ? 'tribute-door' : 'yard'; });
    const cp = g.h.checkpoint();
    cp.reaper.markedId = 'p1';
    cp.reaper.tags = D.REAPER_MAX_TAGS - 1; // the next tag on the marked host ends the run
    cp.boss.dashArmed = true;
    cp.boss.noisePings = D.NOISE_PINGS_TO_DASH;
    cp.nextDashCheckAt = cp.vt;
    g.h.restore(cp);
    return g;
  };
  const control = build();
  control.advance(D.DASH_TELEGRAPH_MS);
  const ctl = control.h.getLog().filter((e) => e.type === 'failed').pop();
  assert.equal(control.h.getPhase(), 'FAILED');
  assert.equal(ctl.reason, 'reaper-taken');

  const g = build();
  g.advance(D.DASH_TELEGRAPH_MS - 1);
  assert.equal(g.h.getPhase(), 'R3');
  g.h.setConnected('p1', false, g.getNow()); // host drops 1 ms before the hit
  assert.equal(g.h.isHostPaused(), true);
  assert.ok(g.h.getSnapshot('p2').haunt.attacks.some((a) => a.kind === 'demon-dash'), 'the telegraph survives the pause');
  g.h.setConnected('p1', true, g.getNow());
  g.advance(1);
  const got = g.h.getLog().filter((e) => e.type === 'failed').pop();
  assert.equal(g.h.getPhase(), 'FAILED', 'old engine: the dash was erased by the disconnect and the run carried on in R3');
  assert.equal(got.reason, 'reaper-taken');
  assert.equal(got.t, ctl.t, 'same VT as the uninterrupted control');
});

// ================================================================ GPT re-check round 7
test('R7-1 fix: a repeat whisper (recipient already signed) is non-binding for its whole life: a delayed answer cannot undo a completed loophole', () => {
  const mk = () => {
    const g = fastForwardToR3({ seed: 42, matchNonce: 11, players: ['p1', 'p2'], answers: { 1: 'signBargain', 2: 'signBargain' } });
    parkDemonAt(g.h, FAR_NODE);
    assert.equal(g.h.getDirectorSnapshot().director.bargain.contracts.length, 2, 'both players signed');
    const who = recipientOf(g, 3);
    const offer = g.h.getSnapshot(who).you.bargain.offer;
    assert.ok(offer, 'the R3 whisper is open and was issued to an already-signed player');
    assert.deepEqual(Object.keys(offer).sort(), ['offerId', 'round', 'text', 'textId'], 'a repeat whisper looks exactly like any other');
    return { g, who, offer };
  };
  const loophole = (g) => {
    g.walkTo('p1', D.LOOPHOLE_NODE);
    const lh = g.cmd('p1', 'beginLoophole');
    assert.equal(lh.ok, true, JSON.stringify(lh));
    for (let k = 0; k < 10; k += 1) { g.advance(1000); g.cmd('p1', 'holdAck', { channelId: lh.channelId }); }
    assert.equal(g.cmd('p1', 'finishLoophole', { channelId: lh.channelId }).ok, true);
    assert.equal(g.h.getDirectorSnapshot().director.bargain.contracts.length, 0, 'the loophole cleared every contract');
    g.cmd('p1', 'cancel'); g.cmd('p2', 'cancel');
  };
  const banish = (g) => {
    const { banishHold } = performBanish(g, 'p1', ['p2']);
    return g.cmd('p1', 'finishBanish', { channelId: banishHold.channelId });
  };
  // (a) the delayed signature arrives AFTER the loophole
  const a = mk();
  loophole(a.g);
  const late = a.g.cmd(a.who, 'signBargain', { offerId: a.offer.offerId });
  assert.equal(late.ok, true);
  assert.equal(late.signed, false, 'the truth: nothing is signed');
  assert.equal(a.g.h.getDirectorSnapshot().director.bargain.contracts.length, 0, 'old engine: the contract came back');
  assert.equal(a.g.h.getSnapshot(a.who).you.bargain.signed, false);
  const doneA = banish(a.g);
  assert.equal(doneA.ok, true, `old engine: RITUAL_BLOCKED after a completed loophole (${JSON.stringify(doneA)})`);
  assert.equal(a.g.h.getPhase(), 'COMPLETE');
  // (b) the same answer BEFORE the loophole changes nothing either
  const b = mk();
  const early = b.g.cmd(b.who, 'signBargain', { offerId: b.offer.offerId });
  assert.equal(early.ok, true);
  assert.equal(b.g.h.getDirectorSnapshot().director.bargain.contracts.length, 2, 'still exactly the two original contracts');
  loophole(b.g);
  assert.equal(banish(b.g).ok, true);
  assert.equal(b.g.h.getPhase(), 'COMPLETE');
  // public surfaces carry nothing about it
  for (const x of [a, b]) {
    const blob = JSON.stringify([x.g.h.getLog(), x.g.h.getSnapshot('p1'), x.g.h.getSnapshot('p2')]);
    assert.equal(/"repeat"|"binding"/.test(blob), false, 'the repeat flag never leaks');
  }
});

test('R7-2 fix: refusing a repeat whisper reports the truth (signed stays true) and never unsigns', () => {
  const g = fastForwardToR3({ seed: 42, matchNonce: 11, players: ['p1', 'p2'], answers: { 1: 'signBargain', 2: 'signBargain' } });
  parkDemonAt(g.h, FAR_NODE);
  const who = recipientOf(g, 3);
  const offer = g.h.getSnapshot(who).you.bargain.offer;
  const res = g.cmd(who, 'refuseBargain', { offerId: offer.offerId });
  assert.equal(res.ok, true);
  assert.equal(res.refused, true);
  assert.equal(res.signed, true, 'old engine: signed:false although the contract stands');
  assert.equal(g.h.getSnapshot(who).you.bargain.signed, true);
  // an ordinary refusal still says signed:false
  const h = fastForwardToR3({ seed: 42, matchNonce: 11, players: ['p1', 'p2'] });
  const w = recipientOf(h, 3);
  const r = h.cmd(w, 'refuseBargain', { offerId: h.h.getSnapshot(w).you.bargain.offer.offerId });
  assert.deepEqual({ ok: r.ok, signed: r.signed, refused: r.refused }, { ok: true, signed: false, refused: true });
});

// ---------------------------------------------------------------- PREP expiry: start over without reusing a private schedule
function populatedPrep(stopped) {
  // The elected host is intentionally not the first seat in sorted order.
  const g = makeHarness({ players: ['p2', 'p1', 'p3'], matchNonce: 880027, loopholeMirrorWaiver: true });
  assert.equal(g.cmd('p1', 'selectProfession', { professionId: 'investor' }).ok, true);
  assert.equal(g.cmd('p2', 'selectProfession', { professionId: 'karen' }).ok, true);
  assert.equal(g.cmd('p3', 'selectProfession', { professionId: 'tattoo-artist' }).ok, true);
  assert.equal(g.cmd('p2', 'begin', { commandId: 'begin-again' }).phase, 'PREP');
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'bagua-mirror' }).ok, true);
  g.walkTo('p2', 'corner-a');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'banish-sigil' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.coins, 20);
  assert.equal(g.h.getSnapshot('p2').haunt.prep.found, 2);
  if (stopped) {
    assert.equal(g.cmd('p1', 'allStop').ok, true);
    assert.ok(g.h.checkpoint().savedBrain);
  }
  return g;
}

function assertFreshLobby(g, before, expectedIds, host) {
  const h = g.h;
  const cp = h.checkpoint();
  assert.equal(h.getPhase(), 'LOBBY');
  assert.equal(h.getHost(), host);
  assert.equal(h.isHostPaused(), false);
  assert.equal(h.getCampaign(), null);
  assert.equal(cp.preStopCamp, null);
  assert.equal(cp.savedBrain, null);
  assert.equal(cp.stopped, false);
  assert.equal(cp.stopGeneration, before.stopGeneration + 1);
  assert.equal(cp.lobbyResets, before.lobbyResets + 1);
  assert.notEqual(cp.opts.matchNonce, before.opts.matchNonce);
  assert.equal(cp.opts.loopholeMirrorWaiver, before.opts.loopholeMirrorWaiver);
  assert.deepEqual(cp.opts.positions, before.opts.positions);
  assert.equal(cp.real, g.getNow());
  assert.equal(cp.lastReal, g.getNow());
  assert.equal(cp.vt, 0);
  assert.deepEqual(cp.players.map((p) => p.id), expectedIds);
  assert.deepEqual(cp.found, []);
  assert.ok(cp.items.every((item) => item.state === 'STAGED' && item.carriedBy === null));
  assert.deepEqual(cp.seen, []);
  assert.deepEqual(cp.privateLog, []);
  assert.deepEqual(cp.bargain.offers, []);
  assert.deepEqual(cp.bargain.contracts, []);
  assert.deepEqual(cp.log.map((e) => e.type), ['lobby-reset']);
  assert.equal(cp.log[0].reason, 'prep-seat-expired');
  for (const id of expectedIds) {
    const old = before.players.find((p) => p.id === id);
    const me = h.getSnapshot(id).you;
    assert.deepEqual([me.name, me.professionId, me.nodeId], [old.name, old.professionId, old.nodeId]);
    assert.deepEqual([me.connected, me.coins, me.inventory, me.bargain], [true, 0, [], { offer: null, signed: false }]);
  }
  h.restore(JSON.stringify(cp));
  assert.deepEqual(h.checkpoint(), cp);
}

function startAfterReset(g, host) {
  const begin = g.cmd(host, 'begin', { commandId: 'begin-again' });
  assert.equal(begin.phase, 'PREP');
  assert.equal(begin.replayed, undefined);
  assert.equal(g.cmd(host, 'start').error.code, 'PREP_NOT_READY');
  for (const [node, itemId] of [['hall-fork', 'bagua-mirror'], ['corner-a', 'banish-sigil']]) {
    g.walkTo(host, node);
    assert.equal(g.cmd(host, 'pickupItem', { itemId }).ok, true);
  }
  assert.equal(g.cmd(host, 'start').phase, 'R1');
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.getSnapshot(host).haunt.enemies.length, D.R1_IMP_COUNT);
  assert.equal(g.h.getDirectorSnapshot().director.bargain.offers.length, 1);
}

for (const stopped of [false, true]) {
  const label = stopped ? 'stopped PREP' : 'PREP';
  test(`Demon lobby: partial ${label} expiry keeps the elected host, survivor professions and physical nodes only`, () => {
    const g = populatedPrep(stopped);
    g.h.setPositions({ hall: [0.125, 0.5, 2] });
    g.h.setConnected('p3', false, g.getNow());
    const before = g.h.checkpoint();
    g.advance(D.DISCONNECT_GRACE_MS);
    assert.equal(g.h.expireSeat('p3', g.getNow()).lobbyReset, true);
    assertFreshLobby(g, before, ['p1', 'p2'], 'p2');
    assert.equal(g.cmd('p2', 'begin', { commandId: 'begin-again', stopGeneration: before.stopGeneration }).error.code, 'STALE_GENERATION');
    assert.equal(g.cmd('p1', 'begin').error.code, 'NOT_HOST');
    startAfterReset(g, 'p2');
    assert.equal(g.h.getSnapshot('p1').you.coins, 10, 'investor bonus reapplied only once');
    assert.equal(g.h.getSnapshot('p2').you.coins, 20, 'only the new discoveries counted');
  });

  test(`Demon lobby: expiring the ${label} host promotes once and forgets disconnected reservations`, () => {
    const g = populatedPrep(stopped);
    g.h.setConnected('p3', false);
    g.h.setConnected('p2', false);
    const before = g.h.checkpoint();
    if (!stopped) assert.equal(before.hostPaused, true);
    g.h.restore(before);
    const reset = g.h.expireSeats(['p2', 'p2', 'p1', 'unknown'], g.getNow());
    assert.equal(reset.lobbyReset, true);
    assert.deepEqual([reset.promotedHost, reset.previousHost], ['p1', 'p2']);
    assertFreshLobby(g, before, ['p1'], 'p1');
    const solo = g.h.getSnapshot('p1').haunt;
    assert.deepEqual([solo.soloHard, solo.demon.maxHp], [true, D.BOSS_HP_SOLO]);
    assert.equal(g.h.addPlayer({ id: 'p3', name: 'Return' }).ok, true);
    assert.equal(g.h.getSnapshot('p3').you.professionId, null);
    assert.equal(g.h.getSnapshot('p1').haunt.demon.maxHp, D.BOSS_HP_PARTY);
    assert.equal(g.cmd('p3', 'selectProfession', { professionId: 'tattoo-artist' }).ok, true);
    startAfterReset(g, 'p1');
    assert.equal(g.h.checkpoint().players.find((p) => p.id === 'p3').tattooPool, 10);
  });

  test(`Demon lobby: full ${label} expiry after restore allows a new party to join and restart`, () => {
    const g = populatedPrep(stopped);
    for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false);
    const before = g.h.checkpoint();
    g.h.restore(JSON.stringify(before));
    g.advance(D.DISCONNECT_GRACE_MS);
    const reset = g.h.expireSeats(['p3', 'p2', 'p1'], g.getNow());
    assert.equal(reset.lobbyReset, true);
    assertFreshLobby(g, before, [], null);
    assert.equal(g.h.addPlayer({ id: 'p2', name: 'Next host' }).ok, true);
    assert.equal(g.h.addPlayer({ id: 'p1', name: 'Next guest' }).ok, true);
    assert.equal(g.h.getSnapshot('p2').you.professionId, null);
    assert.equal(g.h.getSnapshot('p1').you.professionId, null);
    startAfterReset(g, 'p2');
  });
}

test('Demon lobby: rebuilt runs rotate whisper secrets without changing public projections or leaking the recipient', () => {
  const run = (matchNonce) => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 107, matchNonce });
    const views = [];
    const seen = new Set([matchNonce]);
    for (let reset = 1; reset <= 2; reset += 1) {
      assert.equal(g.cmd('p1', 'begin').ok, true);
      g.h.setConnected('p3', false);
      const before = g.h.checkpoint();
      assert.equal(g.h.expireSeat('p3').lobbyReset, true);
      assertFreshLobby(g, before, ['p1', 'p2'], 'p1');
      const cp = g.h.checkpoint();
      assert.equal(cp.lobbyResets, reset);
      assert.equal(seen.has(cp.opts.matchNonce), false);
      seen.add(cp.opts.matchNonce);
      collectViews(g, ['p1', 'p2'], views);
      if (reset === 1) assert.equal(g.h.addPlayer({ id: 'p3', name: 'P3' }).ok, true);
    }
    startAfterReset(g, 'p1');
    collectViews(g, ['p1', 'p2'], views);
    const who = recipientOf(g, 1);
    assert.ok(g.h.getSnapshot(who).you.bargain.offer);
    assert.equal(g.h.getSnapshot(who === 'p1' ? 'p2' : 'p1').you.bargain.offer, null);
    const visible = JSON.stringify(views);
    assert.equal(/"matchNonce"|"recipientId"|"textId"|"privateLog"/.test(visible), false);
    return { who, visible };
  };
  const first = run(1);
  let second;
  for (let nonce = 2; nonce <= 24; nonce += 1) {
    second = run(nonce);
    if (second.who !== first.who) break;
  }
  assert.notEqual(first.who, second.who);
  assert.equal(first.visible, second.visible);
});

test('Demon lobby: reconnect before expiry and active or stopped round expiry never reset a campaign', () => {
  const g = populatedPrep(false);
  g.h.setConnected('p3', false);
  g.h.setConnected('p3', true);
  const before = g.h.checkpoint();
  assert.equal(g.h.expireSeat('p3').expired, false);
  assert.deepEqual(g.h.checkpoint(), before);
  assert.equal(g.cmd('p2', 'start').phase, 'R1');
  const active = g.h.checkpoint();
  for (const id of ['p3', 'p1']) {
    if (id === 'p1') assert.equal(g.cmd('p2', 'allStop').ok, true);
    g.h.setConnected(id, false);
    const res = g.h.expireSeat(id);
    assert.equal(res.expired, true);
    assert.equal(res.lobbyReset, undefined);
    assert.equal(g.h.getPhase(), id === 'p1' ? 'STOPPED' : 'R1');
    assert.equal(g.h.checkpoint().opts.matchNonce, active.opts.matchNonce);
    assert.deepEqual(g.h.checkpoint().found, active.found);
    assert.equal(g.h.getSnapshot('p2').you.professionId, 'karen');
  }
  assert.equal(g.cmd('p2', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.getLog().some((e) => e.type === 'lobby-reset'), false);
});


function enterR2WithDroppedGuest(reserveGuest, natural = false) {
  // With two seats, R2's first pick is the other seat from R1.
  for (let matchNonce = 0; matchNonce < 40; matchNonce += 1) {
    const g = setupPrepAndStartR1({ matchNonce });
    if ((recipientOf(g, 1) === 'p1') !== reserveGuest) continue;
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    if (natural) g.advance(D.BREATHER_MS - 1);
    assert.equal(g.h.setConnected('p2', false, g.getNow()).ok, true);
    if (natural) {
      assert.equal(g.h.getPhase(), 'BREATHER_1');
      g.advance(1);
    } else {
      assert.equal(g.cmd('p1', 'skipBreather').ok, true);
    }
    assert.equal(g.h.getPhase(), 'R2');
    return g;
  }
  assert.fail('expected a nonce with the requested pick');
}

test('Demon rejoin: round timing and public output are identical with and without a pending whisper', () => {
  for (const natural of [false, true]) {
    const pending = enterR2WithDroppedGuest(true, natural);
    const immediate = enterR2WithDroppedGuest(false, natural);
    assert.equal(recipientOf(pending, 2), null);
    assert.equal(recipientOf(immediate, 2), 'p1');
    for (const g of [pending, immediate]) {
      g.advance(2999);
      assert.equal(g.h.setConnected('p2', true, g.getNow()).ok, true);
    }
    assert.equal(recipientOf(pending, 2), 'p2');
    assert.equal(recipientOf(immediate, 2), 'p1');
    assert.deepEqual(pending.h.getSnapshot(null), immediate.h.getSnapshot(null));
    assert.deepEqual(pending.h.getLog(), immediate.h.getLog());
  }
});

test('Demon rejoin: a saved reservation expires at 3 seconds of active play across host pause and ALL-STOP', () => {
  const g = enterR2WithDroppedGuest(true);
  g.advance(1200);
  assert.equal(g.h.setConnected('p1', false, g.getNow()).ok, true);
  g.advance(8000);
  assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  const saved = JSON.parse(JSON.stringify(g.h.checkpoint()));
  g.advance(8000);
  g.h.restore(saved, g.getNow());
  assert.equal(g.cmd('p1', 'resume').ok, true);
  g.advance(1799);
  assert.equal(recipientOf(g, 2), null);
  g.advance(1);
  assert.equal(recipientOf(g, 2), 'p1');
  assert.equal(g.h.setConnected('p2', true, g.getNow()).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.bargain.offer, null);
  assert.equal(offersOf(g).filter((o) => o.round === 2).length, 1);
});

test('Demon rejoin: one advance and sliced advances issue the fallback at exactly 3000 ms of play', () => {
  for (const natural of [false, true]) {
    const g = enterR2WithDroppedGuest(true, natural);
    const before = g.h.checkpoint();
    g.advance(3200);
    const direct = g.h.checkpoint();
    const offer = offersOf(g).find((o) => o.round === 2);
    assert.equal(offer.recipientId, 'p1');
    assert.equal(offer.offeredAt - before.vt, 3000);
    g.h.restore(before);
    g.setNow(before.lastReal);
    g.advance(2999);
    assert.equal(recipientOf(g, 2), null);
    g.advance(1);
    assert.equal(recipientOf(g, 2), 'p1');
    g.advance(200);
    assert.deepEqual(g.h.checkpoint(), direct);
  }
});

test('Demon rejoin: removing the reserved recipient reroutes the whisper immediately, exactly once', () => {
  const g = enterR2WithDroppedGuest(true);
  const start = g.h.getNow();
  g.setNow(g.getNow() + 800);
  assert.equal(g.h.expireSeat('p2', g.getNow()).expired, true);
  assert.equal(recipientOf(g, 2), 'p1');
  assert.equal(g.h.getSnapshot('p1').you.bargain.offer.offerId, 'offer-r2');
  assert.equal(g.cmd('p1', 'refuseBargain').ok, true);
  g.advance(3000);
  const offers = offersOf(g).filter((o) => o.round === 2);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].offeredAt, start + 800);
});

test('Demon rejoin: removing a reservation while frozen waits for the settled, resumed roster', () => {
  for (const freeze of ['host', 'stop']) {
    const g = enterR2WithDroppedGuest(true);
    g.advance(1100);
    const frozen = g.h.getNow();
    if (freeze === 'host') g.h.setConnected('p1', false, g.getNow());
    else assert.equal(g.cmd('p1', 'allStop').ok, true);
    g.advance(8000);
    assert.equal(g.h.expireSeats(['p2', 'p2'], g.getNow()).expired, true);
    const saved = g.h.checkpoint();
    assert.equal(saved.bargain.pendingRecipientId, null);
    assert.equal(saved.bargain.offerDue, 2);
    assert.equal(recipientOf(g, 2), null);
    g.setNow(g.getNow() + 12000);
    g.h.restore(JSON.stringify(saved), g.getNow());
    if (freeze === 'host') g.h.setConnected('p1', true, g.getNow());
    else assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.equal(g.h.getNow(), frozen);
    assert.equal(recipientOf(g, 2), 'p1');
    assert.equal(offersOf(g).find((o) => o.round === 2).offeredAt, frozen);
  }
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkDemonAt(g.h, 'mouth');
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
