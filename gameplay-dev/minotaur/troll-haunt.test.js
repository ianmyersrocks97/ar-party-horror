'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('./troll-haunt.js');

const FORBIDDEN_KEYS = /"(answer|answerIndex|answerText|correct|correctChoice|correctOption|solution)"\s*:/;

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = T.createTrollHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, matchNonce: 7, startAt }, opts));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;

  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({
    type,
    commandId: `cmd-${++seq}`,
    stopGeneration: h.getStopGeneration(),
  }, fields), now);

  // Holds need a heartbeat inside their 1500 ms lease: advance() renews every live hold at least
  // every 500 ms (like a real client). advanceRaw() sends NO acks, to test lease expiry.
  const advanceRaw = (ms) => {
    now += ms;
    h.advanceTo(now);
  };
  const advance = (ms) => {
    let left = ms;
    while (left > 0) {
      for (const id of ids) {
        const channelId = h.getSnapshot(id)?.you?.hold?.id;
        if (channelId) {
          h.dispatch(id, { type: 'holdAck', channelId, commandId: `ack-${++seq}`, stopGeneration: h.getStopGeneration() }, now);
        }
      }
      const step = Math.min(500, left);
      advanceRaw(step);
      left -= step;
    }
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
    for (const step of shortestPath(snap.you.nodeId, targetNodeId)) {
      const res = cmd(pid, 'move', { toNodeId: step });
      assert.equal(res.ok, true, `move ${pid} -> ${step} failed: ${JSON.stringify(res)}`);
    }
  }

  // Secret answer key for THIS match (test-only accessor).
  const secret = () => h._riddleSecretForTests();
  const rightChoice = (part) => secret().parts[part - 1].answerIndex;
  const wrongChoice = (part) => (rightChoice(part) + 1) % secret().parts[part - 1].options.length;
  const answer = (pid, part, right = true) => cmd(pid, 'answerRiddle', { part, choice: right ? rightChoice(part) : wrongChoice(part) });

  return { h, cmd, advance, advanceRaw, walkTo, shortestPath, answer, rightChoice, wrongChoice, secret, getNow: () => now };
}

function parkTrollAt(h, nodeId, { delayClubMs = 600000 } = {}) {
  const cp = h.checkpoint();
  cp.brain.nodeId = nodeId;
  cp.brain.state = 'Patrol';
  cp.brain.chase = null;
  cp.brain.attack = null;
  cp.brain.lastKnown = null;
  cp.brain.nextStepAt = cp.vt + 600000;
  cp.nextTrollClubAt = cp.vt + delayClubMs;
  h.restore(cp);
}

function setupPrepAndStartR1(opts = {}) {
  const g = makeHarness(opts);
  const players = opts.players || ['p1', 'p2'];
  assert.equal(g.h.getPhase(), 'LOBBY');
  if (players.includes('p2')) assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  const beginRes = g.cmd('p1', 'begin');
  assert.equal(beginRes.ok, true);
  assert.equal(beginRes.soloMode, players.length <= 1);
  assert.equal(beginRes.bossHpMax, players.length <= 1 ? T.BOSS_HP_SOLO : T.BOSS_HP_PARTY);
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(g.cmd('p1', 'start').error.code, 'PREP_NOT_READY');

  g.walkTo('p1', 'corner-b');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'bless-stone-01' }).ok, true);
  if (players.includes('p2')) {
    g.walkTo('p2', 'mouth');
    assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'bless-stone-02' }).ok, true);
    assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  }
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function clearActiveEnemies(g, pid, targetPhase) {
  for (let guard = 0; guard < 60 && g.h.getPhase() !== targetPhase; guard += 1) {
    const snap = g.h.getSnapshot(pid);
    if (snap.haunt.attacks.some((a) => a.targetId === pid)) assert.equal(g.cmd(pid, 'sidestep').ok, true);
    if (g.h.getPhase() === targetPhase) break;
    const alive = g.h.getSnapshot(pid).haunt.enemies.find((e) => e.alive);
    if (!alive) break;
    g.walkTo(pid, alive.nodeId);
    const res = g.cmd(pid, 'strike', { targetId: alive.id });
    if (!res.ok && res.error.code === 'COOLDOWN') {
      g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
      continue;
    }
    assert.equal(res.ok, true, `strike ${alive.id} failed: ${JSON.stringify(res)}`);
    if (g.h.getPhase() !== targetPhase) g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.h.getPhase(), targetPhase);
}

function toR3(opts = {}) {
  const g = setupPrepAndStartR1(opts);
  parkTrollAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  parkTrollAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  parkTrollAt(g.h, 'mouth');
  return g;
}

// Answer all 3 parts correctly (alternating voices where the party allows it).
function solveRiddle(g, voices) {
  for (const v of voices) g.walkTo(v, T.RIDDLE_NODE);
  for (let part = 1; part <= 3; part += 1) {
    const voice = voices[(part - 1) % voices.length];
    const res = g.answer(voice, part, true);
    assert.equal(res.ok, true, `answer part ${part} failed: ${JSON.stringify(res)}`);
    assert.equal(res.accepted, true);
  }
  assert.equal(g.h.getSnapshot(voices[0]).haunt.troll.riddle.complete, true);
}

// Power the 5th circuit, dodging the drawn gnome (physical sidestep keeps the hold).
function powerCircuit(g, pid) {
  g.walkTo(pid, T.CIRCUIT_NODE);
  const started = g.cmd(pid, 'beginTrollCircuit');
  assert.equal(started.ok, true, JSON.stringify(started));
  g.advance(T.GNOME_DRAW_DELAY_MS + 1000); // gnome drawn at 500ms; 1000ms into its telegraph
  assert.equal(g.cmd(pid, 'sidestep').ok, true);
  g.advance(T.CIRCUIT_DURATION_MS - (T.GNOME_DRAW_DELAY_MS + 1000));
  const fin = g.cmd(pid, 'finishTrollCircuit', { channelId: started.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  return fin;
}

function payToll(g, crosser, warder) {
  g.walkTo(crosser, T.BRIDGE_NODE);
  if (warder) g.walkTo(warder, T.WARD_NODE);
  const cross = g.cmd(crosser, 'beginTrollCrossing');
  assert.equal(cross.ok, true, JSON.stringify(cross));
  if (warder) assert.equal(g.cmd(warder, 'beginTrollWard').ok, true);
  g.advance(T.BRIDGE_DURATION_MS);
  return g.cmd(crosser, 'finishTrollCrossing', { channelId: cross.channelId });
}

// A late command cannot act on a different hold, even if that hold is ready to finish.
function assertChannelRequired(g, pid, type, staleId) {
  const before = g.h.getSnapshot(pid).you.hold;
  assert.ok(before?.id);
  assert.ok(staleId && staleId !== before.id);
  for (const fields of [{}, { channelId: staleId }]) {
    const reply = g.cmd(pid, type, fields);
    assert.equal(reply.error?.code, 'STALE_CHANNEL', type + ' ' + JSON.stringify(fields));
    assert.deepEqual(g.h.getSnapshot(pid).you.hold, before, 'rejection leaves the live hold and lease intact');
  }
}

// Step the clock until a telegraphed attack is aimed at pid (cadence ticks are now exact, not end-of-step).
function waitForAttack(g, pid, stepMs = 100, maxMs = 20000) {
  for (let waited = 0; waited <= maxMs; waited += stepMs) {
    const atk = g.h.getSnapshot(pid).haunt.attacks.find((x) => x.targetId === pid);
    if (atk) return atk;
    g.advance(stepMs);
  }
  throw new Error('no attack was ever telegraphed');
}

// ---------------------------------------------------------------- 1. exports, source grounding, DRAFT tagging
test('exports, source-grounded constants, DESIGN DRAFT tagging, riddle bank validity, API surface, zero Date.now/Math.random', () => {
  assert.equal(T.SCENARIO_ID, 'H9-03.troll-toll');
  assert.equal(T.CIRCUIT_NODE, 'corner-a');
  assert.equal(T.WARD_NODE, 'spine');
  assert.equal(T.BRIDGE_NODE, 'tribute-door');
  assert.equal(T.CIRCUIT_DURATION_MS, 3000);
  assert.equal(T.BRIDGE_DURATION_MS, 2000);
  assert.equal(T.MIN_PLAYERS, 1);
  assert.equal(T.RIDDLE_PARTS, 3);
  assert.equal(T.CIRCUITS_REQUIRED, 5);
  assert.equal(T.TROLL_MELEE_DAMAGE, 20);
  assert.equal(T.TROLL_CLUB_DAMAGE, 20);
  assert.equal(T.createHaunt, T.createTrollHaunt);
  assert.equal(T.TOLL_PAID_OUTCOME, 'TROLL_TOLL_PAID');
  assert.equal(T.ALL_STONE_OUTCOME, 'TROLL_ALL_STONE');
  assert.equal(T.ATTACK_CONFIG.GNOME_HEALTH, 20);
  // every non-LOCKED knob is tagged; LOCKED ones are not in the DRAFT map
  assert.ok(T.DESIGN_DRAFT_NUMBERS.BLESS_DURATION_MS === 2000);
  assert.ok(T.DESIGN_DRAFT_NUMBERS.GNOME_HEALTH === 20);
  assert.ok(T.DESIGN_DRAFT_NUMBERS.SOLO_RIDDLE_SEQUENTIAL === true);
  assert.equal(T.DESIGN_DRAFT_NUMBERS.SOLO_STONE_SELF_THAW_MS, 10000);
  assert.equal(T.SOLO_STONE_THAW_MS, 10000);
  assert.equal(T.DESIGN_DRAFT_NUMBERS.SOLO_STONE_THAW_USES, 1);
  assert.ok(T.DESIGN_DRAFT_NUMBERS.R3_TIME_LIMIT_MS === null);
  assert.equal('CIRCUIT_DURATION_MS' in T.DESIGN_DRAFT_NUMBERS, false);
  assert.equal(T.LOCKED_NUMBERS.TROLL_MELEE_DAMAGE, 20);

  // bank sanity: >=2 sets, 3 parts, 3-4 options, answer in options, option text unique across the bank
  const seen = new Set();
  assert.ok(T.RIDDLE_BANK.sets.length >= 2);
  for (const set of T.RIDDLE_BANK.sets) {
    assert.equal(set.parts.length, 3);
    for (const part of set.parts) {
      assert.ok(part.options.length >= 3 && part.options.length <= 4);
      assert.ok(part.options.includes(part.answer));
      for (const o of part.options) {
        assert.equal(seen.has(o), false, `duplicate option text ${o}`);
        seen.add(o);
      }
      assert.equal(part.prompt.includes(part.answer), false, 'prompt must not contain its own answer');
    }
  }

  const src = fs.readFileSync(path.join(__dirname, 'troll-haunt.js'), 'utf8');
  assert.equal(/\bDate\.now\b/.test(src), false, 'troll-haunt.js must not call Date.now');
  assert.equal(/\bMath\.random\b/.test(src), false, 'troll-haunt.js must not call Math.random');
  assert.equal(/\r/.test(src), false, 'LF line endings only');

  const h = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed: 1 });
  for (const m of ['addPlayer', 'setConnected', 'setTrackingState', 'setPositions', 'dispatch', 'advanceTo', 'getSnapshot',
    'getPhase', 'getHost', 'getLog', 'getRecentLog', 'isHostPaused', 'forceAllStop', 'expireSeat', 'expireSeats', 'getGraph',
    'getStopGeneration', 'getBrain', 'checkpoint', 'restore', 'reset']) {
    assert.equal(typeof h[m], 'function', `missing method ${m}`);
  }
  h.addPlayer({ id: 'p1', name: 'P1' });
  const snap = h.getSnapshot('p1');
  assert.equal(snap.scenarioId, 'H9-03.troll-toll');
  assert.equal(snap.troll.species, 'jotunn-troll');
  assert.deepEqual(snap.creature, snap.troll);
  assert.deepEqual(snap.haunt.boss, snap.haunt.troll);
  // lobby/status declares solo support
  assert.equal(snap.haunt.troll.soloMode, true);
  assert.equal(snap.haunt.troll.minPlayers, 1);
  assert.equal(snap.haunt.troll.hpVestigial, true);
  assert.equal(snap.haunt.troll.circuit.circuitsPowered, 4);
  assert.equal(snap.haunt.troll.circuit.circuitsRequired, 5);
  assert.equal(snap.haunt.troll.toll.wardRequired, false);
  h.addPlayer({ id: 'p2', name: 'P2' });
  assert.equal(h.getSnapshot('p1').haunt.troll.soloMode, false);
  assert.equal(h.getSnapshot('p1').haunt.troll.toll.wardRequired, true);
});

// ---------------------------------------------------------------- 2. party happy path
test('full party run: riddle by different voices + 5th circuit + bridge with Ward -> COMPLETE TROLL_TOLL_PAID', () => {
  const g = toR3({ seed: 19, players: ['p1', 'p2'] });
  const r3 = g.h.getSnapshot('p1');
  assert.equal(r3.round.state, 'R3');
  assert.equal(r3.haunt.troll.soloMode, false);
  assert.equal(r3.haunt.troll.riddle.currentPart, 1);

  // riddle: p1 part 1, p2 part 2 (p1 may not answer twice while p2 is able), p1 part 3
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  assert.equal(g.answer('p1', 2).error.code, 'SAME_VOICE_NOT_ALLOWED');
  assert.equal(g.answer('p2', 2).accepted, true);
  const last = g.answer('p1', 3);
  assert.equal(last.accepted, true);
  assert.equal(last.riddleComplete, true);

  // toll not yet allowed without the circuit
  g.walkTo('p1', T.BRIDGE_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCrossing').error.code, 'CIRCUIT_UNPOWERED');

  const fin = powerCircuit(g, 'p1');
  assert.equal(fin.circuitsPowered, 5);
  assert.equal(fin.tollReady, true);

  const toll = payToll(g, 'p1', 'p2');
  assert.equal(toll.ok, true, JSON.stringify(toll));
  assert.equal(toll.outcome, 'TROLL_TOLL_PAID');
  assert.equal(toll.wardHolderId, 'p2');
  assert.equal(toll.directorWitness, false);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  const done = g.h.getSnapshot('p1');
  assert.equal(done.haunt.troll.outcome, 'TROLL_TOLL_PAID');
  assert.equal(done.round.complete, true);
  assert.deepEqual(g.h.getLog().map((e) => e.phase).filter((p, i, a) => a.indexOf(p) === i),
    ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3', 'COMPLETE']);
});

// ---------------------------------------------------------------- 3. solo happy path
test('solo run: sequential riddle by one player, Ward waived (Director witnesses) -> COMPLETE TROLL_TOLL_PAID', () => {
  const g = toR3({ seed: 5, players: ['p1'] });
  assert.equal(g.h.getSnapshot('p1').haunt.troll.soloMode, true);
  g.walkTo('p1', T.RIDDLE_NODE);
  for (let part = 1; part <= 3; part += 1) {
    const res = g.answer('p1', part);
    assert.equal(res.accepted, true, JSON.stringify(res));
  }
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.WARD_NODE);
  assert.equal(g.cmd('p1', 'beginTrollWard').error.code, 'SOLO_NO_WARD_NEEDED');
  const toll = payToll(g, 'p1', null);
  assert.equal(toll.ok, true, JSON.stringify(toll));
  assert.equal(toll.outcome, 'TROLL_TOLL_PAID');
  assert.equal(toll.directorWitness, true);
  assert.equal(toll.wardHolderId, null);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---------------------------------------------------------------- 4. riddle order + voice rules
test('riddle order enforcement, node/phase/arg validation and different-voice rule', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  // wrong node
  assert.equal(g.answer('p1', 1).error.code, 'WRONG_NODE');
  g.walkTo('p1', T.RIDDLE_NODE);
  // out of order
  assert.equal(g.answer('p1', 2).error.code, 'RIDDLE_OUT_OF_ORDER');
  assert.equal(g.answer('p1', 3).error.code, 'RIDDLE_OUT_OF_ORDER');
  // bad args
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 0, choice: 0 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 4, choice: 0 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 1, choice: -1 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 1, choice: 99 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 1 }).error.code, 'INVALID_COMMAND');
  // nothing above consumed the part or petrified anyone
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.troll.riddle.currentPart, 1);
  assert.equal(snap.haunt.troll.stoneCount, 0);
  // locked parts expose neither prompt nor options
  assert.deepEqual(snap.haunt.troll.riddle.parts[1], { part: 2, status: 'LOCKED' });
  assert.deepEqual(snap.haunt.troll.riddle.parts[2], { part: 3, status: 'LOCKED' });
  // different voice: p1 solved part 1, may not take part 2 while able p2 has not answered
  assert.equal(g.answer('p1', 1).accepted, true);
  assert.equal(g.answer('p1', 2).error.code, 'SAME_VOICE_NOT_ALLOWED');
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p2', 2).accepted, true);
  // both have answered -> either may take part 3
  assert.equal(g.answer('p2', 3).accepted, true);
  assert.equal(g.answer('p1', 3).error.code, 'RIDDLE_COMPLETE');
});

// ---------------------------------------------------------------- 5. wrong answer petrifies, re-answer by another voice
test('wrong answer turns the speaker to STONE (not downed); the same part is answered by another voice', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  const hpBefore = g.h.getSnapshot('p1').you.hp;
  const wrong = g.answer('p1', 1, false);
  assert.equal(wrong.ok, true);
  assert.equal(wrong.accepted, false);
  assert.equal(wrong.petrified, true);
  assert.equal(wrong.nextPart, 1);
  assert.equal(JSON.stringify(wrong).match(FORBIDDEN_KEYS), null);

  const snap = g.h.getSnapshot('p2');
  const p1 = snap.players.find((p) => p.id === 'p1');
  assert.equal(p1.stone, true);
  assert.equal(p1.downed, false);
  assert.equal(p1.hp, hpBefore);
  assert.deepEqual(snap.haunt.troll.stoneIds, ['p1']);
  assert.equal(snap.haunt.troll.riddle.currentPart, 1);
  assert.equal(snap.haunt.troll.riddle.parts[0].status, 'OPEN');
  assert.deepEqual(snap.haunt.troll.riddle.parts[0].wrongBy, ['p1']);

  // stone cannot act
  for (const [type, f] of [['move', { toNodeId: 'hall' }], ['strike', { targetId: 'troll' }], ['sidestep', {}],
    ['answerRiddle', { part: 1, choice: 0 }], ['beginTrollCircuit', {}], ['pickupItem', { itemId: 'bless-stone-02' }]]) {
    assert.equal(g.cmd('p1', type, f).error.code, 'PLAYER_STONE', type);
  }
  // not the game's phase change
  assert.equal(g.h.getPhase(), 'R3');
  // another voice answers the same part
  const ok2 = g.answer('p2', 1, true);
  assert.equal(ok2.accepted, true);
  assert.equal(g.h.getSnapshot('p2').haunt.troll.riddle.currentPart, 2);
});

// ---------------------------------------------------------------- 6. blessStone frees
test('blessStone: 2s hold by a teammate carrying a bless stone at the same node frees the stone player', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1, false).petrified, true);
  // petrify dropped p1's stone on the floor at its node: nothing carried
  assert.deepEqual(g.h.getSnapshot('p2').players.find((p) => p.id === 'p1').inventory, []);

  assert.equal(g.cmd('p2', 'blessStone', { targetId: 'p2' }).error.code, 'CANNOT_BLESS_SELF');
  const bless = g.cmd('p2', 'blessStone', { targetId: 'p1' });
  assert.equal(bless.ok, true); // p2 carries bless-stone-02
  assert.equal(g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1000);
  assert.equal(g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(T.BLESS_DURATION_MS - 1000);
  const freed = g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId });
  assert.equal(freed.ok, true, JSON.stringify(freed));
  assert.equal(freed.targetId, 'p1');
  const p1 = g.h.getSnapshot('p2').players.find((p) => p.id === 'p1');
  assert.equal(p1.stone, false);
  assert.equal(g.h.getSnapshot('p2').haunt.troll.stoneCount, 0);
  // freed player acts again and the stone is reusable
  assert.equal(g.answer('p1', 1, true).accepted, true);
  assert.equal(g.cmd('p2', 'blessStone', { targetId: 'p1' }).error.code, 'NOT_STONE');
});

test('blessStone rules: needs the stone item, the same node, and is interrupted by moving', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p2', 1, false).petrified, true);
  // p1 drops its bless stone -> cannot bless
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'bless-stone-01' }).ok, true);
  assert.equal(g.cmd('p1', 'blessStone', { targetId: 'p2' }).error.code, 'ITEM_NOT_CARRIED');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'bless-stone-01' }).ok, true);
  // wrong node
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'blessStone', { targetId: 'p2' }).error.code, 'WRONG_NODE');
  g.walkTo('p1', T.RIDDLE_NODE);
  const started = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(started.ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true); // moving drops the bless hold
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0);
  g.walkTo('p1', T.RIDDLE_NODE);
  g.advance(T.BLESS_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishBlessStone', { channelId: started.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').stone, true);
});

// ---------------------------------------------------------------- 7. all-stone / all-downed loss
test('all living players stone -> FAILED TROLL_ALL_STONE; stone+downed mix also counts', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1, false).petrified, true);
  assert.equal(g.h.getPhase(), 'R3');
  const last = g.answer('p2', 1, false);
  assert.equal(last.petrified, true);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.troll.outcome, 'TROLL_ALL_STONE');
  assert.equal(snap.haunt.troll.stoneCount, 2);
  assert.equal(snap.round.complete, true);
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'TROLL_ALL_STONE'));

  // mix: p1 downed, p2 answers wrong -> every able player stone-or-downed
  const g2 = toR3({ players: ['p1', 'p2'] });
  g2.walkTo('p1', T.RIDDLE_NODE);
  g2.walkTo('p2', T.RIDDLE_NODE);
  const cp = g2.h.checkpoint();
  cp.players.find((p) => p.id === 'p1').downed = true;
  cp.players.find((p) => p.id === 'p1').hp = 0;
  g2.h.restore(cp);
  assert.equal(g2.answer('p2', 1, false).petrified, true);
  assert.equal(g2.h.getPhase(), 'FAILED');
  assert.equal(g2.h.getSnapshot('p2').haunt.troll.outcome, 'TROLL_ALL_STONE');

  // solo: the FIRST wrong answer is survivable (Director self-thaw, see the thaw test); the SECOND is fatal
  const g3 = toR3({ players: ['p1'] });
  g3.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g3.answer('p1', 1, false).petrified, true);
  assert.equal(g3.h.getPhase(), 'R3');
  g3.advance(T.SOLO_STONE_THAW_MS);
  assert.equal(g3.answer('p1', 1, false).petrified, true);
  assert.equal(g3.h.getPhase(), 'FAILED');
  assert.equal(g3.h.getSnapshot('p1').haunt.troll.outcome, 'TROLL_ALL_STONE');
});

test('all players downed -> FAILED PARTY_WIPED', () => {
  const g = setupPrepAndStartR1({ players: ['p1'] });
  parkTrollAt(g.h, 'mouth');
  const gnome = g.h.getSnapshot('p1').haunt.enemies[0];
  g.walkTo('p1', gnome.nodeId);
  const cp = g.h.checkpoint();
  cp.players[0].hp = 5;
  g.h.restore(cp);
  g.advance(T.ATTACK_CONFIG.GNOME_AMBUSH_EVERY_MS);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.length >= 1);
  g.advance(T.ATTACK_CONFIG.AMBUSH_TELEGRAPH_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.you.downed, true);
  assert.equal(snap.haunt.troll.outcome, 'PARTY_WIPED');
  assert.equal(snap.you.stone, false);
});

// ---------------------------------------------------------------- 8. circuit
test('5th circuit: 3s hold at corner-a powers it (circuits 1-4 already powered), noise draws a gnome', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  assert.equal(g.cmd('p1', 'beginTrollCircuit').error.code, 'WRONG_NODE');
  g.walkTo('p1', T.CIRCUIT_NODE);
  const before = g.h.getSnapshot('p1').haunt.troll.circuit;
  assert.equal(before.circuitsPowered, 4);
  assert.equal(before.powered, false);
  const started = g.cmd('p1', 'beginTrollCircuit');
  assert.equal(started.ok, true);
  assert.equal(started.completeAt - g.h.getNow(), T.CIRCUIT_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishTrollCircuit', { channelId: started.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(T.GNOME_DRAW_DELAY_MS);
  const drawn = g.h.getSnapshot('p1').haunt.enemies;
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].harass, true);
  assert.ok(g.h.getLog().some((e) => e.type === 'gnome-drawn' && e.noiseRadiusM === 5));
  assert.equal(g.h.getSnapshot('p1').haunt.attacks[0].kind, 'gnome-ambush');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'sidestep').ok, true);
  g.advance(T.CIRCUIT_DURATION_MS - T.GNOME_DRAW_DELAY_MS - 1000);
  assertChannelRequired(g, 'p1', 'finishTrollCircuit', 'retired-circuit');
  const fin = g.cmd('p1', 'finishTrollCircuit', { channelId: started.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  const after = g.h.getSnapshot('p1').haunt.troll.circuit;
  assert.equal(after.powered, true);
  assert.equal(after.circuitsPowered, 5);
  assert.equal(g.cmd('p1', 'beginTrollCircuit').error.code, 'CIRCUIT_ALREADY_POWERED');
});

test('a gnome hit interrupts the circuit hold; a physical sidestep does not', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.CIRCUIT_NODE);
  const started = g.cmd('p1', 'beginTrollCircuit');
  assert.equal(started.ok, true);
  g.advance(T.GNOME_DRAW_DELAY_MS + T.ATTACK_CONFIG.AMBUSH_TELEGRAPH_MS); // no dodge -> the ambush lands at 2000ms
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.you.hold, null);
  assert.equal(snap.you.hp, 100 - T.ATTACK_CONFIG.GNOME_DAMAGE);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-circuit' && e.reason === 'bearer-damaged'));
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishTrollCircuit', { channelId: started.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getSnapshot('p1').haunt.troll.circuit.powered, false);

  // kill the harassing gnome, then power the circuit in peace (cap keeps at most 2 alive)
  const gnome = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.alive);
  g.advance(T.ATTACK_CONFIG.GNOME_AMBUSH_EVERY_MS); // clear cadence
  const sdn = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.targetId === 'p1');
  if (sdn) assert.equal(g.cmd('p1', 'sidestep').ok, true);
  g.walkTo('p1', gnome.nodeId);
  for (let i = 0; i < 4 && g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === gnome.id).alive; i += 1) {
    const r = g.cmd('p1', 'strike', { targetId: gnome.id });
    if (!r.ok && r.error.code === 'COOLDOWN') g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
    else g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === gnome.id).alive, false);
});

// ---------------------------------------------------------------- 9. toll / ward
test('toll prerequisites: crossing needs riddle AND circuit; ward needs toll ready', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.BRIDGE_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCrossing').error.code, 'RIDDLE_INCOMPLETE');
  solveRiddle(g, ['p1', 'p2']);
  g.walkTo('p1', T.BRIDGE_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCrossing').error.code, 'CIRCUIT_UNPOWERED');
  g.walkTo('p2', T.WARD_NODE);
  assert.equal(g.cmd('p2', 'beginTrollWard').error.code, 'TOLL_NOT_READY');
  powerCircuit(g, 'p2');
  g.walkTo('p2', T.WARD_NODE);
  g.walkTo('p1', T.WARD_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCrossing').error.code, 'WRONG_NODE');
  assert.equal(g.cmd('p2', 'beginTrollWard').ok, true);
  assert.equal(g.cmd('p1', 'beginTrollWard').error.code, 'SLOT_OCCUPIED');
});

test('multiplayer crossing needs a DIFFERENT living player on the Ward; a dropped Ward PAUSES the crossing (progress kept)', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.BRIDGE_NODE);
  g.walkTo('p2', T.WARD_NODE);
  const cross = g.cmd('p1', 'beginTrollCrossing');
  assert.equal(cross.ok, true);
  assert.equal(cross.wardRequired, true);
  // no Ward yet -> time does not accrue
  g.advance(2000);
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingMs, 0);
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).error.code, 'WARD_REQUIRED');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: cross.channelId }).ok, true);

  const ward = g.cmd('p2', 'beginTrollWard');
  assert.equal(ward.ok, true);
  for (let i = 0; i < 2; i += 1) { // both holders keep heart-beating
    g.advance(500);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: cross.channelId }).ok, true);
    assert.equal(g.cmd('p2', 'holdAck', { channelId: ward.channelId }).ok, true);
  }
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingMs, 1000);
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingActive, true);
  // Ward drops
  assert.equal(g.cmd('p2', 'cancel').ok, true);
  for (let i = 0; i < 4; i += 1) { // the crosser keeps heart-beating while the Ward is down
    g.advance(500);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: cross.channelId }).ok, true);
  }
  let toll = g.h.getSnapshot('p1').haunt.troll.toll;
  assert.equal(toll.crossingMs, 1000, 'progress is kept while paused');
  assert.equal(toll.paused, true);
  assert.equal(toll.crossingActive, false);
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).error.code, 'WARD_REQUIRED');
  assert.equal(g.h.getPhase(), 'R3');
  // Ward comes back, the remaining second completes it
  assert.equal(g.cmd('p2', 'beginTrollWard').ok, true);
  g.advance(500);
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(500);
  toll = g.h.getSnapshot('p1').haunt.troll.toll;
  assert.equal(toll.crossingMs, 2000);
  const fin = g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('Ward holder who is stone or downed drops the Ward; the crosser moving resets the crossing', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.BRIDGE_NODE);
  g.walkTo('p2', T.WARD_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCrossing').ok, true);
  assert.equal(g.cmd('p2', 'beginTrollWard').ok, true);
  g.advance(1000);
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingMs, 1000);
  // the Ward holder is downed
  const cp = g.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').downed = true;
  g.h.restore(cp);
  g.advance(100); // validateChannels runs on the clock
  assert.equal(g.h.getSnapshot('p1').haunt.holds.some((h) => h.kind === 'troll-ward'), false);
  // crosser leaves the bridge door -> crossing progress reset
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingMs, 0);
});

// ---------------------------------------------------------------- 10. gnomes + dodge
test('gnome has Health 20 DRAFT: 2 strikes kill, or 1 strike after a dodge-stumble (backstab)', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  parkTrollAt(g.h, 'mouth');
  const snap0 = g.h.getSnapshot('p1');
  assert.deepEqual(snap0.haunt.enemies.map((e) => e.id), ['gnome-01', 'gnome-02', 'gnome-03']);
  assert.ok(snap0.haunt.enemies.every((e) => e.kind === 'gnome' && e.health === 20 && e.alive && e.crouched));
  assert.ok(snap0.haunt.enemies.every((e) => ['corner-a', 'corner-b'].includes(e.nodeId)), 'Corner Crouch spawns in corners');

  const [a, b] = snap0.haunt.enemies;
  g.walkTo('p1', a.nodeId);
  const s1 = g.cmd('p1', 'strike', { targetId: a.id });
  assert.equal(s1.ok, true);
  assert.equal(s1.damage, 12);
  assert.equal(s1.dead, false);
  assert.equal(s1.remainingHealth, 8);
  assert.equal(g.cmd('p1', 'strike', { targetId: a.id }).error.code, 'COOLDOWN');
  g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  const s2 = g.cmd('p1', 'strike', { targetId: a.id });
  assert.equal(s2.dead, true);

  // backstab: wait for an ambush on p1, dodge at the last moment, then 1 hit kills
  g.walkTo('p1', b.nodeId);
  const atk = waitForAttack(g, 'p1');
  assert.ok(atk, 'a gnome ambush is telegraphed at p1');
  g.advance(T.ATTACK_CONFIG.SIDESTEP_EARLY_MS);
  const dodge = g.cmd('p1', 'sidestep');
  assert.equal(dodge.ok, true);
  assert.equal(dodge.outcome, 'stumble');
  const stumbled = g.h.getSnapshot('p1').haunt.enemies.find((e) => e.id === atk.creatureId);
  assert.ok(stumbled.stumbledUntil > g.h.getNow());
  g.walkTo('p1', stumbled.nodeId);
  const kill = g.cmd('p1', 'strike', { targetId: stumbled.id });
  assert.equal(kill.ok, true, JSON.stringify(kill));
  assert.equal(kill.backstab, true);
  assert.equal(kill.damage, 20);
  assert.equal(kill.dead, true);
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
});

test('dodge vs hit: undodged ambush deals gnome damage, early sidestep turns it, late sidestep stumbles it', () => {
  function ambushAtP1() {
    const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
    parkTrollAt(g.h, 'mouth');
    const gnome = g.h.getSnapshot('p1').haunt.enemies[0];
    g.walkTo('p1', gnome.nodeId);
    const atk = waitForAttack(g, 'p1');
    return { g, atk };
  }
  // hit
  let { g } = ambushAtP1();
  g.advance(T.ATTACK_CONFIG.AMBUSH_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, 100 - T.ATTACK_CONFIG.GNOME_DAMAGE);
  // early dodge: turned, no stumble
  ({ g } = ambushAtP1());
  let r = g.cmd('p1', 'sidestep');
  assert.equal(r.timing, 'TOO_EARLY');
  assert.equal(r.outcome, 'turned');
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
  // late dodge: stumble
  ({ g } = ambushAtP1());
  g.advance(T.ATTACK_CONFIG.SIDESTEP_EARLY_MS);
  r = g.cmd('p1', 'sidestep');
  assert.equal(r.timing, 'LAST_MOMENT');
  assert.equal(r.outcome, 'stumble');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
});

test('troll Club Smash: telegraphed, 20 LOCKED damage, dodgeable; troll is never killed (HP vestigial, threshold stun only)', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p2', 'hall'); // keep the second player out of reach so the Club Smash targets p1
  g.walkTo('p1', 'spine'); // 1 hop from the troll at mouth
  const before = g.h.getSnapshot('p1').haunt.troll;
  assert.equal(before.hp, before.maxHp);

  // threshold stun: 5 strikes (12 each, 1s apart) inside 5s -> suppressed 12s; HP never moves
  let last;
  for (let i = 0; i < 5; i += 1) {
    last = g.cmd('p1', 'strike', { targetId: 'troll' });
    assert.equal(last.ok, true, JSON.stringify(last));
    assert.equal(last.hpVestigial, true);
    if (i < 4) g.advance(T.ATTACK_CONFIG.STRIKE_COOLDOWN_MS);
  }
  assert.equal(last.suppressedNow, true);
  let t = g.h.getSnapshot('p1').haunt.troll;
  assert.equal(t.suppressed, true);
  assert.equal(t.hp, t.maxHp);
  assert.equal(g.cmd('p1', 'hitTroll', { amount: 200 }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.troll.hp, t.maxHp, 'troll HP never drops, it cannot be killed');
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(T.SUPPRESSED_DURATION_MS);
  t = g.h.getSnapshot('p1').haunt.troll;
  assert.equal(t.suppressed, false);
  assert.ok(g.h.getLog().some((e) => e.type === 'troll-recovered'));

  // Club Smash
  const cp = g.h.checkpoint();
  cp.nextTrollClubAt = cp.vt + 1000;
  cp.brain.nodeId = 'spine';
  cp.brain.state = 'Patrol';
  cp.brain.nextStepAt = cp.vt + 600000;
  g.h.restore(cp);
  g.advance(1000);
  const club = g.h.getSnapshot('p1').haunt.attacks.find((a) => a.kind === 'troll-club');
  assert.ok(club, 'troll club is telegraphed');
  g.advance(T.ATTACK_CONFIG.CLUB_TELEGRAPH_MS);
  assert.equal(g.h.getSnapshot('p1').you.hp, 100 - T.TROLL_CLUB_DAMAGE);
});

// ---------------------------------------------------------------- 11. STOP, roster shrink, tracking
test('ALL-STOP latches STOPPED, rejects actions, host resumes', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  const gen = g.h.getStopGeneration();
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.cmd('p1', 'answerRiddle', { part: 1, choice: 0 }).error.code, 'STOPPED');
  assert.equal(g.h.getSnapshot('p1').stop.stopped, true);
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.answer('p1', 1).accepted, true);
  // stale generation
  const stale = g.h.dispatch('p1', { type: 'cancel', commandId: 'stale-1', stopGeneration: gen }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');
});

test('roster shrink mid-riddle: expiring a voice converts to solo (sequential riddle, Ward waived) or fails if only stone remain', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  assert.equal(g.answer('p1', 2).error.code, 'SAME_VOICE_NOT_ALLOWED');
  // p2 disconnects: not able -> p1 may continue the sequence right away
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.answer('p1', 2).accepted, true);
  // seat expires: roster is now 1 -> solo promotion, p2's items drop
  const exp = g.h.expireSeat('p2', g.getNow());
  assert.equal(exp.expired, true);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.troll.soloMode, true);
  assert.equal(snap.haunt.troll.toll.wardRequired, false);
  assert.equal(snap.players.length, 1);
  assert.ok(g.h.getLog().some((e) => e.type === 'solo-promoted'));
  assert.equal(g.answer('p1', 3).accepted, true);
  assert.equal(snap.haunt.troll.riddle.currentPart, 3);
  powerCircuit(g, 'p1');
  const toll = payToll(g, 'p1', null);
  assert.equal(toll.ok, true, JSON.stringify(toll));
  assert.equal(g.h.getPhase(), 'COMPLETE');

  // only a stone player is left after the other seat expires -> TROLL_ALL_STONE
  const g2 = toR3({ players: ['p1', 'p2'] });
  g2.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g2.answer('p1', 1, false).petrified, true);
  g2.h.setConnected('p2', false, g2.getNow());
  assert.equal(g2.h.getPhase(), 'R3');
  g2.h.expireSeat('p2', g2.getNow());
  assert.equal(g2.h.getPhase(), 'FAILED');
  assert.equal(g2.h.getSnapshot('p1').haunt.troll.outcome, 'TROLL_ALL_STONE');

  // a stone player's seat expiring leaves the able player to finish alone
  const g3 = toR3({ players: ['p1', 'p2'] });
  g3.walkTo('p1', T.RIDDLE_NODE);
  g3.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g3.answer('p1', 1, false).petrified, true);
  g3.h.setConnected('p1', false, g3.getNow());
  g3.h.expireSeat('p1', g3.getNow());
  assert.equal(g3.h.getPhase(), 'R3');
  assert.equal(g3.h.getSnapshot('p2').haunt.troll.stoneCount, 0);
  assert.equal(g3.answer('p2', 1).accepted, true);
});

test('batch expiry releases both voices, items, a frozen circuit and its attack before promoting one survivor', () => {
  const g = toR3({ players: ['p1', 'p2', 'p3'] });
  for (const id of ['p1', 'p2', 'p3']) g.walkTo(id, T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  assert.equal(g.answer('p2', 2).accepted, true);
  g.walkTo('p1', T.CIRCUIT_NODE);
  assert.equal(g.cmd('p1', 'beginTrollCircuit').ok, true);
  g.advance(T.GNOME_DRAW_DELAY_MS);
  assert.ok(g.h.getSnapshot('p1').haunt.attacks.some((a) => a.targetId === 'p1'));
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  const before = g.h.checkpoint();
  assert.equal(before.hostPaused, true);
  assert.equal(before.holds.length, 1);
  const due = g.getNow() + T.DISCONNECT_GRACE_MS;
  const result = { ok: true, expired: true, promotedHost: 'p3', hostResumed: true };
  assert.deepEqual(g.h.expireSeats(['p2', 'p3', 'p1', 'missing', 'p1'], due), result);
  const after = g.h.checkpoint();
  g.h.restore(before);
  assert.deepEqual(g.h.expireSeats(['p1', 'p2'], due), result);
  assert.deepEqual(g.h.checkpoint(), after);
  assert.equal(after.lastReal, due);
  assert.equal(after.vt, before.vt, 'the frozen interval is never charged to the new host');
  assert.equal(after.camp.hostActorId, 'p3');
  assert.deepEqual(after.riddle.answeredIds, []);
  assert.deepEqual(after.holds, []);
  assert.deepEqual(after.attacks, []);
  assert.deepEqual(after.log.filter((e) => e.type === 'host-promoted').map((e) => e.newHost), ['p3']);
  assert.deepEqual(after.log.filter((e) => e.type === 'seat-expired').map((e) => e.remainingPlayers), [1, 1]);
  assert.equal(after.log.filter((e) => e.type === 'solo-promoted').length, 1);
  for (const [id, nodeId] of [['bless-stone-01', T.CIRCUIT_NODE], ['bless-stone-02', T.RIDDLE_NODE]]) {
    const item = after.items.find((it) => it.id === id);
    assert.deepEqual([item.state, item.carriedBy, item.nodeId], ['STAGED', null, nodeId]);
  }
  g.advanceRaw(T.DISCONNECT_GRACE_MS);
  assert.equal(g.answer('p3', 3).accepted, true, 'solved parts survive the loss of their speakers');
  assert.equal(g.cmd('p3', 'pickupItem', { itemId: 'bless-stone-02' }).ok, true);
  assert.deepEqual(g.h.expireSeats(['p1', 'p3', 'missing'], due), { ok: false, expired: false });
});

test('batch expiry preserves crossing credit when the host Ward disappears and solo play takes over', () => {
  const g = toR3({ players: ['p1', 'p2', 'p3'] });
  solveRiddle(g, ['p1', 'p2', 'p3']);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.WARD_NODE);
  g.walkTo('p3', T.BRIDGE_NODE);
  const cross = g.cmd('p3', 'beginTrollCrossing');
  assert.equal(cross.ok, true);
  assert.equal(g.cmd('p1', 'beginTrollWard').ok, true);
  g.advance(500);
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  g.h.expireSeats(['p2', 'p1'], g.getNow());
  const snap = g.h.getSnapshot('p3');
  assert.equal(snap.you.hold.id, cross.channelId);
  assert.equal(snap.haunt.troll.toll.wardHolderId, null);
  assert.equal(snap.haunt.troll.toll.wardRequired, false);
  assert.equal(snap.haunt.troll.toll.crossingMs, 500);
  g.advance(T.BRIDGE_DURATION_MS - 500);
  assert.equal(g.cmd('p3', 'finishTrollCrossing', { channelId: cross.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('batch expiry promotes only the retained disconnected host and waits for its reconnect', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3'] });
  const frozen = g.h.getNow();
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  g.advanceRaw(500);
  g.h.setConnected('p3', false, g.getNow());
  assert.deepEqual(g.h.expireSeats(['p1', 'p2'], g.getNow() + T.DISCONNECT_GRACE_MS - 500),
    { ok: true, expired: true, promotedHost: 'p3', hostResumed: false });
  assert.equal(g.h.getHost(), 'p3');
  assert.equal(g.h.isHostPaused(), true);
  assert.deepEqual(g.h.getLog().filter((e) => e.type === 'host-promoted').map((e) => e.newHost), ['p3']);
  g.advanceRaw(T.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getNow(), frozen);
  assert.equal(g.h.setConnected('p3', true, g.getNow()).ok, true);
  assert.equal(g.h.isHostPaused(), false);
  g.advanceRaw(123);
  assert.equal(g.h.getNow(), frozen + 123);
});

test('expiring the whole party never promotes or judges a temporary lone statue, even during a host freeze', () => {
  const g = toR3();
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p2', 1, false).petrified, true);
  for (const id of ['p1', 'p2']) g.h.setConnected(id, false, g.getNow());
  assert.deepEqual(g.h.expireSeats(['p1', 'p2'], g.getNow() + T.DISCONNECT_GRACE_MS),
    { ok: true, expired: true, promotedHost: null, hostResumed: true });
  assert.equal(g.h.getHost(), null);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getSnapshot(null).players.length, 0);
  assert.equal(g.h.getLog().some((e) => ['host-promoted', 'solo-promoted', 'failed'].includes(e.type)), false);
  assert.equal(g.h.getLog().filter((e) => e.type === 'host-expired').length, 1);
});

test('batch expiry clears a retained Bless hold whose stone target expires during a host pause', () => {
  const g = toR3({ players: ['p1', 'p2', 'p3'] });
  for (const id of ['p2', 'p3']) g.walkTo(id, T.RIDDLE_NODE);
  assert.equal(g.answer('p3', 1, false).petrified, true);
  assert.equal(g.cmd('p2', 'blessStone', { targetId: 'p3' }).ok, true);
  g.h.setConnected('p3', false, g.getNow());
  g.advanceRaw(1);
  g.h.setConnected('p1', false, g.getNow());
  assert.ok(g.h.getSnapshot('p2').you.hold);
  g.h.expireSeats(['p3'], g.getNow() + T.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').you.hold, null);
});

test('batch expiry at the disconnect grace boundary judges the final roster without delaying earlier losses', () => {
  const g = toR3({ players: ['p1', 'p2', 'p3'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1, false).petrified, true);
  for (const id of ['p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  g.advanceRaw(T.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R3');
  const before = g.h.checkpoint();
  for (const late of [0, 1]) {
    g.h.restore(before);
    g.h.expireSeats(['p2', 'p3'], g.getNow() + 1 + late);
    const log = g.h.getLog();
    assert.equal(g.h.getSnapshot('p1').haunt.troll.outcome, 'TROLL_ALL_STONE');
    assert.equal(log.filter((e) => e.type === 'failed').length, 1);
    const lost = log.findIndex((e) => e.type === 'failed');
    const retired = log.findLastIndex((e) => e.type === 'seat-expired');
    assert.equal(lost > retired, late === 0, 'only a tie waits for the final roster');
  }
});

test('batch expiry during ALL-STOP gives the retained connected seat authority in both campaigns', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3', 'p4'] });
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false, g.getNow());
  assert.equal(g.h.expireSeats(['p2', 'p1'], g.getNow()).promotedHost, 'p4');
  const cp = g.h.checkpoint();
  assert.equal(cp.camp.hostActorId, 'p4');
  assert.equal(cp.preStopCamp.hostActorId, 'p4');
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.cmd('p4', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.getSnapshot('p4').haunt.troll.soloMode, false);
  assert.equal(g.h.setConnected('p3', true, g.getNow()).ok, true);
  assert.equal(g.h.getHost(), 'p4');
});

test('single-seat expiry retains its return contract and clock behavior, with no PREP reset', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.h.setConnected('p1', false, g.getNow());
  const cp = g.h.checkpoint();
  const due = g.getNow() + 123;
  const single = g.h.expireSeat('p1', due);
  assert.deepEqual(single, { ok: true, expired: true, promotedHost: 'p2', hostResumed: true });
  const after = g.h.checkpoint();
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(after.opts.matchNonce, cp.opts.matchNonce);
  assert.equal(after.stopGeneration, cp.stopGeneration);
  g.h.restore(cp);
  assert.deepEqual(g.h.expireSeats(['p1'], due), single);
  assert.deepEqual(g.h.checkpoint(), after);
  assert.deepEqual(g.h.expireSeat('p2', due), { ok: false, expired: false });
  assert.deepEqual(g.h.expireSeat('p1', due), { ok: false, expired: false });
});

test('tracking loss cancels a bless hold and pauses commands; a REAL disconnect + reconnect also cancels it', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1, false).petrified, true); // p1 (host) is stone, p2 is the blesser
  // tracking loss
  assert.equal(g.cmd('p2', 'blessStone', { targetId: 'p1' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 0);
  assert.equal(g.answer('p2', 1).error.code, 'TRACKING_LOST');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);

  // real disconnect (p2 is not the host, so the match does not pause)
  const interrupted = g.cmd('p2', 'blessStone', { targetId: 'p1' });
  assert.equal(interrupted.ok, true);
  g.advance(500);
  const down = g.h.setConnected('p2', false, g.getNow());
  assert.equal(down.ok, true);
  assert.equal(down.connected, false);
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.h.getSnapshot('p1').haunt.holds.length, 0, 'disconnect cancels the bless hold');
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-bless' && e.reason === 'disconnected'));
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').connected, false);
  assert.equal(g.cmd('p2', 'answerRiddle', { part: 1, choice: 0 }).error.code, 'NOT_CONNECTED');
  g.advance(T.BLESS_DURATION_MS);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p1').stone, true, 'nobody blessed p1 while p2 was away');
  // reconnect: the cancelled hold does NOT come back, p2 acts again and finishes the bless
  const up = g.h.setConnected('p2', true, g.getNow());
  assert.equal(up.connected, true);
  assert.equal(g.h.getSnapshot('p2').haunt.holds.length, 0);
  assert.equal(g.cmd('p2', 'finishBlessStone', { channelId: interrupted.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const replacement = g.cmd('p2', 'blessStone', { targetId: 'p1' });
  assert.equal(replacement.ok, true);
  g.advance(T.BLESS_DURATION_MS);
  assertChannelRequired(g, 'p2', 'finishBlessStone', interrupted.channelId);
  assert.equal(g.cmd('p2', 'finishBlessStone', { channelId: replacement.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p2').players.find((p) => p.id === 'p1').stone, false);
});

// ---------------------------------------------------------------- 12. determinism / CSPRNG nonce / checkpoint
test('riddle set + option order are a pure function of seed + matchNonce; checkpoint never carries the answer key', () => {
  const a = T.pickRiddle(42, 7);
  const b = T.pickRiddle(42, 7);
  assert.deepEqual(a, b);
  const nonces = Array.from({ length: 24 }, (_, i) => T.generateMatchNonce() + i);
  const picks = nonces.map((n) => T.pickRiddle(42, n));
  assert.ok(new Set(picks.map((p) => p.setId)).size > 1, 'different nonces pick different sets');
  assert.ok(new Set(picks.map((p) => p.parts[0].answerIndex)).size > 1, 'correct position is not fixed');
  assert.ok(Number.isInteger(T.generateMatchNonce()));

  const g = toR3({ players: ['p1', 'p2'], matchNonce: 123456 });
  const key = g.secret();
  const cpText = JSON.stringify(g.h.checkpoint());
  assert.equal(FORBIDDEN_KEYS.test(cpText), false);
  assert.equal(cpText.includes('answerIndex'), false);
  // restore keeps the same riddle (re-derived from opts) and the same progress
  g.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  const restored = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed: 42, checkpoint: g.h.checkpoint() });
  assert.deepEqual(restored._riddleSecretForTests(), key);
  assert.equal(restored.getSnapshot('p1').haunt.troll.riddle.currentPart, 2);
  assert.equal(restored.getSnapshot('p1').haunt.troll.riddle.parts[0].status, 'SOLVED');
});

// ---------------------------------------------------------------- 13. strict privacy
test('PRIVACY: no snapshot / you / players[] / recentEvents / status / result leaks an unanswered correct option', () => {
  const g = toR3({ players: ['p1', 'p2'], seed: 77, matchNonce: 99 });
  const key = g.secret();
  const correct = key.parts.map((p) => p.options[p.answerIndex]);
  const allOptions = key.parts.map((p) => p.options);
  const viewers = ['p1', 'p2'];
  let history = ''; // logs + command results across the whole run

  const stripOptions = (k, v) => (k === 'options' ? undefined : v);
  function audit(label) {
    const solved = g.h.getSnapshot('p1').haunt.troll.riddle.solvedParts;
    let blob = '';
    let blobNoOptions = '';
    for (const v of viewers) {
      const s = g.h.getSnapshot(v);
      blob += JSON.stringify(s) + JSON.stringify(s.you) + JSON.stringify(s.players) + JSON.stringify(s.haunt.troll);
      blobNoOptions += JSON.stringify(s, stripOptions);
    }
    blob += JSON.stringify(g.h.getRecentLog(12)) + JSON.stringify(g.h.getLog());
    blobNoOptions += JSON.stringify(g.h.getRecentLog(12)) + JSON.stringify(g.h.getLog());
    assert.equal(FORBIDDEN_KEYS.test(blob), false, `${label}: forbidden answer key in output`);
    for (let part = 1; part <= 3; part += 1) {
      if (part <= solved) continue; // answered parts may be shown
      // the correct option text may only ever appear inside the OPEN part's `options` list
      assert.equal(blobNoOptions.includes(JSON.stringify(correct[part - 1])), false, `${label}: part ${part} correct text leaked outside options`);
      if (part > solved + 1) {
        // LOCKED parts: not even their option list or prompt is sent
        for (const o of allOptions[part - 1]) assert.equal(blob.includes(JSON.stringify(o)), false, `${label}: locked part ${part} option leaked`);
        assert.equal(blob.includes(JSON.stringify(key.parts[part - 1].prompt)), false, `${label}: locked part ${part} prompt leaked`);
      }
    }
    // the answer position is not encoded anywhere on an OPEN part
    const open = g.h.getSnapshot('p1').haunt.troll.riddle.parts.find((p) => p.status === 'OPEN');
    if (open) assert.deepEqual(Object.keys(open).sort(), ['options', 'part', 'prompt', 'status', 'wrongBy']);
    assert.equal(g.h.getSnapshot('p1').haunt.troll.riddle.setId, solved === 3 ? key.setId : null, `${label}: setId disclosure`);
  }
  const track = (res) => { history += JSON.stringify(res); return res; };

  audit('r3-start');
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  audit('at-riddle');
  // wrong answer by p1 on part 1 (must not reveal the right one)
  const wrong = track(g.answer('p1', 1, false));
  assert.equal(wrong.petrified, true);
  audit('after-wrong');
  // another voice answers; then bless p1; then continue
  track(g.answer('p2', 1, true));
  audit('part1-solved');
  const bless = track(g.cmd('p2', 'blessStone', { targetId: 'p1' }));
  assert.equal(bless.ok, true);
  g.advance(T.BLESS_DURATION_MS);
  assert.equal(track(g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId })).ok, true);
  audit('p1-blessed');
  track(g.answer('p1', 2, true));
  audit('part2-solved');
  track(g.answer('p2', 3, true));
  audit('riddle-complete');
  history += JSON.stringify(g.h.getLog());
  // results + logs never contain any correct-option text, even after the fact
  for (const text of correct) assert.equal(history.includes(JSON.stringify(text)), false, 'result/log history leaked a correct option');
  assert.equal(FORBIDDEN_KEYS.test(history), false);
  // after solving, the solved part may be shown
  const done = g.h.getSnapshot('p1').haunt.troll.riddle;
  assert.deepEqual(done.parts.map((p) => p.solvedWith), correct);
  assert.equal(done.setId, key.setId);
});

test('getRecentLog / checkpoint-free telemetry is bounded and serializable', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  const recent = g.h.getRecentLog(12);
  assert.ok(recent.length > 0 && recent.length <= 12);
  assert.deepEqual(g.h.getRecentLog(0), []);
  assert.doesNotThrow(() => JSON.stringify(recent));
  assert.ok(g.h.getLog().some((e) => e.type === 'troll-finale-ready' && e.soloMode === false));
});

// ================================================================ review-fix regressions (GPT review round 1)

// ---- 1. ALL-STOP + seat expiry soft-lock
test('REGRESSION ALL-STOP + seat expiry: on resume the survivor is solo (Ward waived) and the loss rules are re-checked', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);
  powerCircuit(g, 'p1');
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.h.expireSeat('p2', g.getNow()).expired, true);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.troll.soloMode, true);
  assert.equal(snap.haunt.troll.toll.wardRequired, false);
  assert.ok(g.h.getLog().some((e) => e.type === 'solo-promoted'));
  const toll = payToll(g, 'p1', null);
  assert.equal(toll.ok, true, JSON.stringify(toll));
  assert.equal(g.h.getPhase(), 'COMPLETE');

  // loss re-check: the only able player left while stopped -> the survivor is stone -> fail on resume
  const g2 = toR3({ players: ['p1', 'p2'] });
  g2.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g2.answer('p1', 1, false).petrified, true);
  assert.equal(g2.cmd('p1', 'allStop').ok, true);
  g2.h.setConnected('p2', false, g2.getNow());
  g2.h.expireSeat('p2', g2.getNow());
  assert.equal(g2.h.getPhase(), 'STOPPED');
  assert.equal(g2.cmd('p1', 'resume').ok, true);
  assert.equal(g2.h.getPhase(), 'FAILED');
  assert.equal(g2.h.getSnapshot('p1').haunt.troll.outcome, 'TROLL_ALL_STONE');
});

// ---- 2. voice eligibility
test('REGRESSION voice eligibility: tracking-lost / disconnected / downed / stone players are not available voices', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  assert.equal(g.answer('p1', 2).error.code, 'SAME_VOICE_NOT_ALLOWED'); // p2 is a live voice
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.answer('p2', 2).error.code, 'TRACKING_LOST');
  // p2 can not answer right now -> p1 may voice the next part (as in solo)
  assert.equal(g.answer('p1', 2).accepted, true);
  // p2's tracking comes back: it is a voice again, so p1 may not take part 3
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.answer('p1', 3).error.code, 'SAME_VOICE_NOT_ALLOWED');
  assert.equal(g.answer('p2', 3).accepted, true);

  // downed second voice
  const g2 = toR3({ players: ['p1', 'p2'] });
  g2.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g2.answer('p1', 1).accepted, true);
  const cp = g2.h.checkpoint();
  cp.players.find((p) => p.id === 'p2').downed = true;
  cp.players.find((p) => p.id === 'p2').hp = 0;
  g2.h.restore(cp);
  assert.equal(g2.answer('p1', 2).accepted, true);
});

test('crossing and Ward heartbeats require separate channel IDs, including after Ward replacement', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.BRIDGE_NODE);
  g.walkTo('p2', T.WARD_NODE);
  const cross = g.cmd('p1', 'beginTrollCrossing');
  const ward = g.cmd('p2', 'beginTrollWard');
  assert.equal(cross.ok && ward.ok, true);
  g.advanceRaw(500);
  assertChannelRequired(g, 'p1', 'holdAck', ward.channelId);
  assertChannelRequired(g, 'p2', 'holdAck', cross.channelId);

  // Only the crosser renews. A rejected Ward heartbeat must not extend the original deadline.
  const ack = g.cmd('p1', 'holdAck', { channelId: cross.channelId });
  assert.equal(ack.leaseExpiresAt, g.h.getNow() + T.HOLD_LEASE_MS);
  g.advanceRaw(ward.leaseExpiresAt - g.h.getNow());
  assert.equal(g.h.getSnapshot('p2').you.hold, null);
  assert.equal(g.h.getSnapshot('p1').you.hold.id, cross.channelId);
  const replacement = g.cmd('p2', 'beginTrollWard');
  assert.equal(replacement.ok, true);
  assertChannelRequired(g, 'p2', 'holdAck', ward.channelId);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: replacement.channelId }).ok, true);
  g.advance(T.BRIDGE_DURATION_MS - T.HOLD_LEASE_MS);
  assertChannelRequired(g, 'p1', 'finishTrollCrossing', replacement.channelId);
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---- 3. Ward lease expiry vs earned crossing progress
test('REGRESSION Ward lease expiring exactly at the end of an advance still banks the overlap', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.BRIDGE_NODE);
  g.walkTo('p2', T.WARD_NODE);
  const ward = g.cmd('p2', 'beginTrollWard');
  assert.equal(ward.ok, true);
  g.advanceRaw(500);
  const wardAck = g.cmd('p2', 'holdAck', { channelId: ward.channelId }); // Ward lease now runs to +1500 from here
  assert.equal(wardAck.ok, true);
  const cross = g.cmd('p1', 'beginTrollCrossing');
  assert.equal(cross.ok, true);
  assert.equal(wardAck.leaseExpiresAt - g.h.getNow(), 1500);
  for (let i = 0; i < 3; i += 1) { // only the crosser keeps heartbeating; the Ward lease dies exactly at the end of the 3rd step
    assert.equal(g.cmd('p1', 'holdAck', { channelId: cross.channelId }).ok, true);
    g.advanceRaw(500);
  }
  const toll = g.h.getSnapshot('p1').haunt.troll.toll;
  assert.equal(toll.crossingMs, 1500, 'the valid overlap before the lease expiry is banked');
  assert.equal(toll.wardHolderId, null);
  assert.equal(toll.paused, true);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-ward' && e.reason === 'lease-expired'));
  // Ward returns: only the remaining 500ms is needed
  assert.equal(g.cmd('p1', 'holdAck', { channelId: cross.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'beginTrollWard').ok, true);
  g.advance(500);
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---- 4. R1 is gnomes-only
test('REGRESSION R1 is gnomes only: the troll neither moves nor strikes until R2', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  const start = g.h.getSnapshot('p1').troll;
  assert.equal(start.frozen, true);
  g.walkTo('p1', start.nodeId); // stand right on the sleeping troll
  g.walkTo('p2', start.nodeId);
  for (let i = 0; i < 40; i += 1) {
    g.advance(500);
    for (const pid of ['p1', 'p2']) {
      if (g.h.getSnapshot(pid).haunt.attacks.some((a) => a.targetId === pid)) g.cmd(pid, 'sidestep');
    }
    g.cmd('p1', 'move', { toNodeId: g.h.getSnapshot('p1').nodes.find((n) => n.id === g.h.getSnapshot('p1').you.nodeId).connections[0] });
    g.cmd('p1', 'move', { toNodeId: start.nodeId });
  }
  const log = g.h.getLog();
  assert.equal(log.some((e) => e.type === 'damage' && e.source === 'troll-melee'), false, 'no troll melee in R1');
  assert.equal(log.some((e) => e.type === 'attack-started' && e.creatureId === 'troll'), false);
  assert.equal(g.h.getSnapshot('p1').troll.nodeId, start.nodeId, 'the troll did not move');
  assert.equal(g.h.getSnapshot('p1').troll.frozen, true);
  assert.equal(g.h.getPhase(), 'R1');

  // R2 wakes it
  const g2 = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  clearActiveEnemies(g2, 'p1', 'BREATHER_1');
  assert.equal(g2.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g2.h.getPhase(), 'R2');
  assert.equal(g2.h.getSnapshot('p1').troll.frozen, false);
  const before = g2.h.getBrain().getNow();
  g2.advance(20000);
  assert.ok(g2.h.getBrain().getNow() > before, 'the troll clock runs in R2');
});

// ---- 5. step-size invariance
test('REGRESSION outcomes are identical whether the clock moves in one big advance or many small ones', () => {
  function awake(g, extra = {}) {
    const cp = g.h.checkpoint();
    cp.brain.state = 'Patrol';
    cp.brain.nextStepAt = cp.vt + 1000;
    cp.nextTrollClubAt = cp.vt + 3000;
    Object.assign(cp, extra);
    return cp;
  }
  function scenario(kind) {
    if (kind === 'R1') { // exact GPT repro: seed 1, p1 at spine, p2 at mouth, 40 s of R1 combat
      const g = setupPrepAndStartR1({ players: ['p1', 'p2'], seed: 1, matchNonce: 5 });
      g.walkTo('p1', 'spine');
      g.walkTo('p2', 'mouth');
      return { cp: g.h.checkpoint(), real: g.getNow(), seed: 1 };
    }
    if (kind === 'BREATHER') { // one advance straight across a breather into R2
      const g = setupPrepAndStartR1({ players: ['p1', 'p2'], seed: 31, matchNonce: 5 });
      clearActiveEnemies(g, 'p1', 'BREATHER_1');
      assert.equal(g.h.getPhase(), 'BREATHER_1');
      g.walkTo('p1', 'corner-b');
      g.walkTo('p2', 'spine');
      return { cp: g.h.checkpoint(), real: g.getNow(), seed: 31 };
    }
    const g = setupPrepAndStartR1({ players: ['p1', 'p2'], seed: 31, matchNonce: 5 });
    parkTrollAt(g.h, 'mouth');
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    if (kind === 'R2') {
      g.walkTo('p1', 'corner-b');
      g.walkTo('p2', 'spine');
      return { cp: awake(g), real: g.getNow(), seed: 31 };
    }
    parkTrollAt(g.h, 'mouth');
    clearActiveEnemies(g, 'p1', 'BREATHER_2');
    g.cmd('p1', 'skipBreather');
    g.walkTo('p1', T.CIRCUIT_NODE);
    g.walkTo('p2', 'spine');
    assert.equal(g.cmd('p1', 'beginTrollCircuit').ok, true);
    return { cp: awake(g), real: g.getNow(), seed: 31 };
  }
  for (const kind of ['R1', 'BREATHER', 'R2', 'R3']) {
    const TOTAL = kind === 'BREATHER' ? 85000 : 40000;
    const { cp, real, seed } = scenario(kind);
    const runs = {};
    for (const chunk of [TOTAL, 6500, 500, 333, 17, ...(kind === 'BREATHER' ? [45000] : [])]) {
      const h = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed, matchNonce: 5, startAt: 1000, checkpoint: cp });
      let t = 0;
      while (t < TOTAL) {
        t = Math.min(TOTAL, t + chunk);
        h.advanceTo(real + t);
      }
      runs[chunk] = JSON.stringify({
        log: h.getLog(),
        s1: h.getSnapshot('p1'),
        s2: h.getSnapshot('p2'),
        phase: h.getPhase(),
        vt: h.getNow(),
      });
    }
    for (const chunk of [6500, 500, 333, 17, ...(kind === 'BREATHER' ? [45000] : [])]) {
      if (process.env.DBG && runs[chunk] !== runs[TOTAL]) {
        const A = JSON.parse(runs[TOTAL]); const B = JSON.parse(runs[chunk]);
        const i = A.log.findIndex((e, k) => JSON.stringify(e) !== JSON.stringify(B.log[k]));
        console.log(kind, chunk, 'log lens', A.log.length, B.log.length, 'first diff', i, JSON.stringify(A.log[i]), JSON.stringify(B.log[i]), JSON.stringify(A.log[i-1]));
      }
      assert.equal(runs[chunk], runs[TOTAL], `${kind}: advance(${chunk}ms steps) differs from one ${TOTAL}ms advance`);
    }
    const ran = JSON.parse(runs[TOTAL]);
    if (kind === 'BREATHER') {
      assert.ok(ran.log.some((e) => e.type === 'breather-ended' && e.nextPhase === 'R2'), 'crossed the breather');
      assert.equal(ran.phase === 'R2' || ran.phase === 'FAILED', true);
      assert.ok(ran.vt > cp.vt, 'leftover time after the breather was played in R2');
    } else {
      assert.ok(ran.log.some((e) => e.type === 'attack-started' || e.type === 'enemy-moved' || e.type === 'damage'), `${kind}: scenario exercised combat`);
    }
  }
});

// ---- 6. no premature riddle reveal
test('REGRESSION the riddle is fully locked (no prompt, no options) in LOBBY / PREP / R1 / R2 / breathers and opens only in R3', () => {
  const g = makeHarness({ players: ['p1', 'p2'], matchNonce: 424242017 });
  const key = g.secret();
  const texts = key.parts.flatMap((p) => [p.prompt, ...p.options]);
  const allLocked = (label) => {
    const snap = g.h.getSnapshot('p1');
    const blob = JSON.stringify(snap);
    for (const t of texts) assert.equal(blob.includes(JSON.stringify(t)), false, `${label}: riddle text leaked`);
    assert.deepEqual(snap.haunt.troll.riddle.parts, [{ part: 1, status: 'LOCKED' }, { part: 2, status: 'LOCKED' }, { part: 3, status: 'LOCKED' }], label);
    assert.equal(snap.haunt.troll.riddle.setId, null);
  };
  allLocked('LOBBY');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  allLocked('PREP');
  g.walkTo('p1', 'corner-b');
  g.cmd('p1', 'pickupItem', { itemId: 'bless-stone-01' });
  assert.equal(g.cmd('p1', 'start').ok, true);
  allLocked('R1');
  parkTrollAt(g.h, 'mouth');
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  allLocked('BREATHER_1');
  g.cmd('p1', 'skipBreather');
  parkTrollAt(g.h, 'mouth');
  allLocked('R2');
  clearActiveEnemies(g, 'p1', 'BREATHER_2');
  allLocked('BREATHER_2');
  g.cmd('p1', 'skipBreather');
  const open = g.h.getSnapshot('p1').haunt.troll.riddle.parts[0];
  assert.equal(open.status, 'OPEN');
  assert.equal(open.prompt, key.parts[0].prompt);
  assert.deepEqual(open.options, key.parts[0].options);
});

// ---- 7. solo Director self-thaw
test('REGRESSION solo wrong answer: stone, 10s Director self-thaw ONCE (virtual time, frozen by ALL-STOP, saved in checkpoint), second petrification is fatal', () => {
  const g = toR3({ players: ['p1'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  assert.equal(g.answer('p1', 1).accepted, true);
  const wrong = g.answer('p1', 2, false);
  assert.equal(wrong.petrified, true);
  assert.equal(g.h.getPhase(), 'R3', 'a pending thaw is not a loss');
  let snap = g.h.getSnapshot('p1');
  assert.equal(snap.you.stone, true);
  assert.equal(snap.you.thawRemainingMs, 10000);
  assert.equal(snap.haunt.troll.soloThaw.used, true);
  assert.equal(snap.haunt.troll.soloThaw.delayMs, 10000);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).error.code, 'PLAYER_STONE');

  g.advance(9000);
  assert.equal(g.h.getSnapshot('p1').you.thawRemainingMs, 1000);
  // checkpoint / restore keeps the remaining delay
  const restored = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed: 42, checkpoint: g.h.checkpoint() });
  assert.equal(restored.getSnapshot('p1').you.thawRemainingMs, 1000);
  assert.equal(restored.getSnapshot('p1').haunt.troll.soloThaw.used, true);
  // ALL-STOP freezes the virtual clock: 60s of wall time while stopped costs nothing
  assert.equal(g.cmd('p1', 'allStop').ok, true);
  g.advance(60000);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getSnapshot('p1').you.stone, true);
  assert.equal(g.h.getSnapshot('p1').you.thawRemainingMs, 1000);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(1000);
  snap = g.h.getSnapshot('p1');
  assert.equal(snap.you.stone, false);
  assert.equal(snap.you.thawRemainingMs, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'stone-thawed' && e.playerId === 'p1'));
  // solved part kept, failed part retried
  assert.equal(snap.haunt.troll.riddle.parts[0].status, 'SOLVED');
  assert.equal(snap.haunt.troll.riddle.parts[1].status, 'OPEN');
  assert.equal(g.answer('p1', 2).accepted, true);
  // second petrification: no thaw left -> fatal immediately
  const second = g.answer('p1', 3, false);
  assert.equal(second.petrified, true);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getSnapshot('p1').haunt.troll.outcome, 'TROLL_ALL_STONE');
  assert.equal(g.h.getSnapshot('p1').you.thawRemainingMs, null);

  // multiplayer is unchanged: no self-thaw, all stone = fatal
  const m = toR3({ players: ['p1', 'p2'] });
  m.walkTo('p1', T.RIDDLE_NODE);
  m.walkTo('p2', T.RIDDLE_NODE);
  m.answer('p1', 1, false);
  m.answer('p2', 1, false);
  assert.equal(m.h.getPhase(), 'FAILED');
  assert.equal(m.h.getSnapshot('p1').haunt.troll.soloThaw.used, false);
});

// ---- 8. test honesty: a really petrified player can not hold the Ward
test('a really petrified player can not hold the Ward; blessing them lets them hold it and finish the toll', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g.answer('p2', 1, false).petrified, true); // p2 is stone at the riddle node
  // p2 is not an available voice, so p1 voices the whole riddle
  for (const part of [1, 2, 3]) assert.equal(g.answer('p1', part).accepted, true);
  powerCircuit(g, 'p1');
  g.walkTo('p1', T.BRIDGE_NODE);
  assert.equal(g.cmd('p2', 'beginTrollWard').error.code, 'PLAYER_STONE');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'PLAYER_STONE');
  const cross = g.cmd('p1', 'beginTrollCrossing');
  assert.equal(cross.ok, true);
  for (let i = 0; i < 4; i += 1) { g.advance(500); g.cmd('p1', 'holdAck', { channelId: cross.channelId }); }
  assert.equal(g.h.getSnapshot('p1').haunt.troll.toll.crossingMs, 0, 'no Ward -> no progress');
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).error.code, 'WARD_REQUIRED');
  assert.equal(g.h.getPhase(), 'R3');
  // p1 walks to p2 and blesses (moving cancels the crossing hold)
  g.walkTo('p1', T.RIDDLE_NODE);
  const bless = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(bless.ok, true);
  g.advance(T.BLESS_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishBlessStone', { channelId: bless.channelId }).ok, true);
  const toll = payToll(g, 'p1', 'p2');
  assert.equal(toll.ok, true, JSON.stringify(toll));
  assert.equal(toll.wardHolderId, 'p2');
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ---- 8. privacy: full host-facing status object + nonce never exposed
test('PRIVACY: the host-facing status object, recentEvents and every snapshot never expose matchNonce / seed / answer keys', () => {
  const NONCE = 424242017;
  const g = toR3({ players: ['p1', 'p2'], seed: 8123, matchNonce: NONCE });
  g.walkTo('p1', T.RIDDLE_NODE);
  g.walkTo('p2', T.RIDDLE_NODE);
  const results = [];
  results.push(g.answer('p1', 1, false), g.answer('p2', 1, true));
  const bless = g.cmd('p2', 'blessStone', { targetId: 'p1' });
  results.push(bless);
  g.advance(T.BLESS_DURATION_MS);
  const freed = g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId });
  assert.equal(freed.ok, true);
  results.push(freed);
  const key = g.secret();
  const correct = key.parts.map((p) => p.options[p.answerIndex]);
  const host = (pid) => {
    const s = g.h.getSnapshot(pid);
    // what the host forwards: haunt.troll status, round/stop, recentEvents, hostPaused, plus the raw snapshot
    return JSON.stringify({ status: s.haunt.troll, boss: s.haunt.boss, haunt: s.haunt, round: s.round, stop: s.stop, you: s.you, players: s.players, recentEvents: g.h.getRecentLog(12), snapshot: s });
  };
  const blob = host('p1') + host('p2') + JSON.stringify(g.h.getLog()) + JSON.stringify(results);
  assert.equal(/"(matchNonce|seed|nonce)"/.test(blob), false);
  assert.equal(blob.includes(String(NONCE)), false);
  assert.equal(blob.includes('8123'), false);
  assert.equal(FORBIDDEN_KEYS.test(blob), false);
  // unanswered parts' correct options: only the OPEN part's own `options` list may carry its text
  const stripped = (pid) => JSON.stringify(JSON.parse(host(pid)), (k, v) => (k === 'options' ? undefined : v));
  for (const part of [2, 3]) {
    assert.equal((stripped('p1') + JSON.stringify(g.h.getLog())).includes(JSON.stringify(correct[part - 1])), false, `part ${part}`);
  }
  // the checkpoint is the one thing that carries them: server-private
  assert.equal(JSON.stringify(g.h.checkpoint()).includes(String(NONCE)), true);
});

// ================================================================ review-fix regressions (GPT re-check, round 2)

// ---- 2. holds need heartbeats
test('REGRESSION a hold with no holdAck expires inside its lease and can never complete (circuit / bless / crossing / Ward)', () => {
  const LEASE = T.HOLD_LEASE_MS;
  const g = toR3({ players: ['p1', 'p2'] });
  solveRiddle(g, ['p1', 'p2']);

  // circuit: 3 s hold, 1.5 s lease, zero acks -> expires, never powered
  g.walkTo('p1', T.CIRCUIT_NODE);
  const c = g.cmd('p1', 'beginTrollCircuit');
  assert.equal(c.ok, true);
  assert.equal(c.leaseExpiresAt - g.h.getNow(), LEASE, 'lease starts at now + HOLD_LEASE_MS, not at completion');
  g.advanceRaw(T.CIRCUIT_DURATION_MS);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-circuit' && e.reason === 'lease-expired'));
  assert.equal(g.cmd('p1', 'finishTrollCircuit', { channelId: c.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getSnapshot('p1').haunt.troll.circuit.powered, false);
  // renewals within the lease keep it alive and it completes
  powerCircuit(g, 'p1'); // heartbeating (advance() acks every 500 ms) completes it

  // crossing + Ward without acks: both expire, toll never paid
  g.walkTo('p1', T.BRIDGE_NODE);
  g.walkTo('p2', T.WARD_NODE);
  const cross = g.cmd('p1', 'beginTrollCrossing');
  const ward = g.cmd('p2', 'beginTrollWard');
  assert.equal(cross.ok && ward.ok, true);
  g.advanceRaw(T.BRIDGE_DURATION_MS + 500);
  const log = g.h.getLog();
  // (a circuit-drawn gnome may interrupt the crosser first; either way the crossing hold is gone)
  assert.equal(g.h.getSnapshot('p1').haunt.holds.some((h) => h.kind === 'troll-crossing'), false);
  assert.ok(log.some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-ward' && e.reason === 'lease-expired'));
  assert.equal(g.cmd('p1', 'finishTrollCrossing', { channelId: cross.channelId }).ok, false);
  assert.equal(g.h.getPhase(), 'R3');

  // bless without acks (p2 -> stone at the riddle node, p1 carries the stone)
  const g2 = toR3({ players: ['p1', 'p2'] });
  g2.walkTo('p1', T.RIDDLE_NODE);
  g2.walkTo('p2', T.RIDDLE_NODE);
  assert.equal(g2.answer('p2', 1, false).petrified, true);
  const b = g2.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(b.ok, true);
  g2.advanceRaw(T.BLESS_DURATION_MS);
  assert.ok(g2.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'troll-bless' && e.reason === 'lease-expired'));
  assert.equal(g2.cmd('p1', 'finishBlessStone', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g2.h.getSnapshot('p1').players.find((p) => p.id === 'p2').stone, true);
});

// ---- 3. one channel per actor, holds AND revives
test('REGRESSION one channel per actor: a busy actor cannot bless + revive + revive at once; a revive dies with its target', () => {
  const g = toR3({ players: ['p1', 'p2', 'p3', 'p4'] });
  const cp = g.h.checkpoint();
  const node = g.h.getSnapshot('p1').you.nodeId;
  for (const id of ['p2', 'p3', 'p4']) cp.players.find((p) => p.id === id).nodeId = node;
  for (const id of ['p2', 'p3']) { const q = cp.players.find((p) => p.id === id); q.downed = true; q.hp = 0; }
  cp.players.find((p) => p.id === 'p4').stone = true;
  g.h.restore(cp);
  const p1 = () => g.h.getSnapshot('p1');

  // bless p4 -> p1 busy
  const bless = g.cmd('p1', 'blessStone', { targetId: 'p4' });
  assert.equal(bless.ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
  g.advance(T.BLESS_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishBlessStone', { channelId: bless.channelId }).ok, true);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p4').stone, false);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true);

  // revive p2 -> p1 busy for revive #2 and for any hold
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'blessStone', { targetId: 'p4' }).error.code, 'NOT_STONE'); // p4 already freed; still not a second channel
  g.advance(T.REVIVE_MS);
  const after = g.h.getSnapshot('p1').players;
  assert.equal(after.find((p) => p.id === 'p2').downed, false);
  assert.equal(after.find((p) => p.id === 'p3').downed, true, 'p3 was not revived by the busy actor');
  assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 1);

  // a revive whose target disconnects is invalidated and never completes
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  g.advance(1000);
  g.h.setConnected('p3', false, g.getNow());
  assert.ok(g.h.getLog().some((e) => e.type === 'revive-cancelled' && e.targetId === 'p3'));
  g.advance(T.REVIVE_MS);
  assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);
  // ... and so does one whose target's seat expires
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  g.h.setConnected('p3', false, g.getNow());
  g.advance(T.DISCONNECT_GRACE_MS + 1000);
  g.h.expireSeat('p3', g.getNow());
  assert.equal(g.h.getSnapshot('p1').haunt.revives.length, 0);
  assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 1);
});

// ================================================================ review-fix regressions (GPT re-check, round 3)
const { spawnSync } = require('node:child_process');

// Replay one checkpoint with a fixed chunking and return a canonical transcript.
function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ops are resolved against the CURRENT snapshot with pre-drawn randoms, so both replays make the same
// calls as long as their states agree (and the transcript compare fails the moment they do not).
function applyOp(h, ids, op, real, seqRef, out) {
  const pid = op.pid || ids[Math.floor(op.r0 * ids.length) % ids.length];
  const snap = h.getSnapshot(pid);
  if (!snap || !snap.you || !snap.troll) { out.push([pid, 'gone', null]); return; }
  const send = (type, fields = {}) => {
    const res = h.dispatch(pid, Object.assign({ type, commandId: `f-${++seqRef.n}`, stopGeneration: h.getStopGeneration() }, fields), real);
    out.push([pid, type, res]);
  };
  const nodes = snap.nodes || [];
  const pick = (arr, r) => (arr.length ? arr[Math.floor(r * arr.length) % arr.length] : undefined);
  const walk = (toId) => {
    const g = h.getGraph();
    let cur = snap.you.nodeId;
    const prev = new Map([[cur, null]]);
    const q = [cur];
    while (q.length && !prev.has(toId)) {
      const c = q.shift();
      for (const n of g.get(c).connections) if (!g.get(n).forbidden && !prev.has(n)) { prev.set(n, c); q.push(n); }
    }
    if (!prev.has(toId)) return;
    const path = [];
    for (let k = toId; k !== cur; k = prev.get(k)) path.unshift(k);
    for (const step of path) send('move', { toNodeId: step });
  };
  const places = [T.RIDDLE_NODE, T.CIRCUIT_NODE, T.WARD_NODE, T.BRIDGE_NODE, snap.troll.nodeId, 'mouth', 'corner-a', 'corner-b'];
  switch (op.k) {
    case 'walk': walk(pick(places, op.r1)); break;
    case 'walkTo': walk(op.to); break;
    case 'answerRight': case 'answerWrong': {
      const open = ((snap.haunt.troll || {}).riddle || { parts: [] }).parts.find((q) => q.status === 'OPEN');
      if (!open) break;
      const key = h._riddleSecretForTests().parts[open.part - 1];
      const choice = op.k === 'answerRight' ? key.answerIndex : (key.answerIndex + 1) % key.options.length;
      send('answerRiddle', { part: open.part, choice }); break;
    }
    case 'dodge': if ((snap.haunt.attacks || []).some((a) => a.targetId === pid)) send('sidestep'); break;
    case 'blessId': send('blessStone', { targetId: op.target }); break;
    case 'reviveNearest': {
      const other = ids.find((id) => id !== pid && (snap.players || []).some((q) => q.id === id && q.downed));
      if (!other) break;
      const o = h.getSnapshot(other);
      if (o && o.you) { walk(o.you.nodeId); send('revive', { targetId: other }); }
      break;
    }
    case 'stop': send('allStop'); break;
    case 'go': send('resume'); break;
    case 'step': { const me = nodes.find((n) => n.id === snap.you.nodeId); if (me) send('move', { toNodeId: pick(me.connections, op.r1) }); break; }
    case 'strike': {
      const tg = (snap.haunt.enemies || []).filter((e) => e.status === 'ALIVE').map((e) => e.id).concat(['troll']);
      send('strike', { targetId: pick(tg, op.r1) }); break;
    }
    case 'strikeTroll': send('strike', { targetId: 'troll' }); break;
    case 'hitTroll': send('hitTroll', { amount: 20 + Math.floor(op.r1 * 50) }); break;
    case 'walkTroll': walk(snap.troll.nodeId); break;
    case 'stopgo': for (const type of ['allStop', 'resume']) {
      out.push([h.getHostId ? 'host' : 'p1', type, h.dispatch('p1', { type, commandId: `f-${++seqRef.n}`, stopGeneration: h.getStopGeneration() }, real)]);
    } break;
    case 'sidestep': send('sidestep'); break;
    case 'ack': send('holdAck', { channelId: snap.you.hold?.id }); break;
    case 'circuit': send('beginTrollCircuit'); break;
    case 'finishCircuit': send('finishTrollCircuit', { channelId: snap.you.hold?.id }); break;
    case 'cross': send('beginTrollCrossing'); break;
    case 'ward': send('beginTrollWard'); break;
    case 'finishCross': send('finishTrollCrossing', { channelId: snap.you.hold?.id }); break;
    case 'bless': send('blessStone', { targetId: pick(ids, op.r1) }); break;
    case 'finishBless': send('finishBlessStone', { channelId: snap.you.hold?.id }); break;
    case 'revive': send('revive', { targetId: pick(ids, op.r1) }); break;
    case 'cancelRevive': send('cancelRevive'); break;
    case 'cancel': send('cancel'); break;
    case 'answer': send('answerRiddle', { part: 1 + Math.floor(op.r1 * 3), choice: Math.floor(op.r2 * 4) }); break;
    case 'pickup': { const it = pick((snap.haunt.items || []).map((i) => i.id), op.r1); if (it) send('pickupItem', { itemId: it }); break; }
    case 'tracking': send('trackingState', { state: op.r1 < 0.5 ? 'lost' : 'tracking' }); break;
    case 'conn': out.push([pid, 'setConnected', h.setConnected(pid, op.r1 < 0.5, real)]); break;
    case 'expire': out.push([pid, 'expireSeat', h.expireSeat(pid, real)]); break;
    case 'allStop': send('allStop'); break;
    case 'resume': send('resume'); break;
    case 'skip': send('skipBreather'); break;
    default: break;
  }
}
const OP_KINDS = ['walk', 'walk', 'walk', 'step', 'strike', 'strike', 'strikeTroll', 'hitTroll', 'sidestep', 'ack', 'circuit', 'finishCircuit',
  'cross', 'ward', 'finishCross', 'bless', 'finishBless', 'revive', 'cancelRevive', 'cancel', 'answer', 'answer', 'pickup', 'tracking',
  'walk', 'step', 'strike', 'strikeTroll', 'ack', 'ack', 'sidestep', 'answer', 'revive', 'bless', 'circuit', 'cross', 'ward', 'ack',
  'walkTroll', 'walkTroll', 'walkTroll', 'hitTroll', 'hitTroll', 'hitTroll', 'strikeTroll', 'strikeTroll',
  'conn', 'stopgo', 'skip', 'expire'];

function makeScript(rng, nSeg) {
  const script = [];
  for (let i = 0; i < nSeg; i += 1) {
    const roll = rng();
    const ms = roll < 0.35 ? 1 + Math.floor(rng() * 400)
      : roll < 0.75 ? 400 + Math.floor(rng() * 6000)
        : roll < 0.93 ? 6000 + Math.floor(rng() * 50000) : 40000 + Math.floor(rng() * 300000);
    const ops = [];
    const nOps = 1 + Math.floor(rng() * 4);
    for (let k = 0; k < nOps; k += 1) {
      ops.push({ k: OP_KINDS[Math.floor(rng() * OP_KINDS.length)], r0: rng(), r1: rng(), r2: rng() });
    }
    script.push({ ms, ops });
  }
  return script;
}

const HB_MS = 500;

function replay(base, script, step, stats) {
  const h = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed: base.seed, matchNonce: base.nonce, startAt: 1000, checkpoint: base.cp });
  const seqRef = { n: 0 };
  const out = [];
  let real = base.real;
  const advance = (ms) => {
    let left = ms;
    while (left > 0) {
      const d = Math.min(step, left);
      real += d;
      h.advanceTo(real);
      left -= d;
    }
  };
  for (const seg of script) {
    for (const op of seg.ops) applyOp(h, base.ids, op, real, seqRef, out);
    if (stats && h.getPhase() === 'STOPPED') stats.stoppedMs += seg.ms;
    if (seg.hb) {
      // heartbeat segment: every player acks (and dodges) every 500 ms of VT, identically in every replay
      let left = seg.ms;
      while (left > 0) {
        for (const id of base.ids) {
          applyOp(h, base.ids, { k: 'ack', pid: id }, real, seqRef, out);
          applyOp(h, base.ids, { k: 'dodge', pid: id }, real, seqRef, out);
        }
        const d = Math.min(HB_MS, left);
        advance(d);
        left -= d;
      }
    } else {
      advance(seg.ms);
    }
  }
  if (stats) {
    for (const o of out) if (o[1] === 'holdAck' && o[2] && o[2].ok) stats.holdAckOk += 1;
    const L = h.getLog();
    const count = (f) => L.filter(f).length;
    stats.circuit += count((e) => e.type === 'troll-circuit-powered');
    stats.bless += count((e) => e.type === 'stone-freed');
    stats.toll += count((e) => e.type === 'troll-toll-paid');
    stats.wardStart += count((e) => e.type === 'troll-ward-hold-started');
    stats.crossStart += count((e) => e.type === 'troll-crossing-hold-started');
    stats.revived += count((e) => e.type === 'revived');
    stats.thaw += count((e) => e.type === 'stone-thawed');
    stats.leaseExpired += count((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired');
    stats.stops += count((e) => e.type === 'all-stop');
    stats.clamp += count((e) => e.type === 'clock-jump-clamped');
  }
  return JSON.stringify({ out, log: h.getLog(), snaps: base.ids.map((id) => h.getSnapshot(id)), phase: h.getPhase(), vt: h.getNow() });
}

// Targeted script families: complete circuit, bless, Ward+crossing, revive, solo thaw, time elapsing while STOPPED.
const FAMILIES = ['chaos', 'toll', 'bless', 'revive', 'solo', 'stopspan', 'toll'];
function familyScript(fam, rng, ids) {
  const o = (k, pid, extra = {}) => Object.assign({ k, pid, r0: rng(), r1: rng(), r2: rng() }, extra);
  const hold = (ms) => ({ ms, ops: [], hb: true });
  const seg = (ms, ...ops) => ({ ms, ops });
  const p1 = 'p1'; const p2 = ids.length > 1 ? 'p2' : 'p1';
  if (fam === 'toll') {
    return [
      seg(300, o('walkTo', p1, { to: T.RIDDLE_NODE }), o('walkTo', p2, { to: T.RIDDLE_NODE })),
      seg(200, o('answerRight', p1), o('answerRight', p2), o('answerRight', p1)),
      seg(100, o('walkTo', p1, { to: T.CIRCUIT_NODE }), o('circuit', p1)),
      hold(T.CIRCUIT_DURATION_MS + 200),
      seg(100, o('finishCircuit', p1)),
      seg(300, o('walkTo', p1, { to: T.BRIDGE_NODE }), o('walkTo', p2, { to: T.WARD_NODE })),
      seg(0, o('cross', p1), o('ward', p2)),
      hold(T.BRIDGE_DURATION_MS + 300),
      seg(100, o('finishCross', p1)),
    ];
  }
  if (fam === 'bless') {
    return [
      seg(300, o('walkTo', p1, { to: T.RIDDLE_NODE }), o('walkTo', p2, { to: T.RIDDLE_NODE })),
      seg(100, o('answerWrong', p2)),
      seg(50, o('blessId', p1, { target: p2 })),
      hold(T.BLESS_DURATION_MS + 200),
      seg(100, o('finishBless', p1)),
      seg(1500, o('answerRight', p2)),
    ];
  }
  if (fam === 'revive') {
    return [seg(100, o('reviveNearest', p1)), hold(T.REVIVE_MS + 500), seg(400)];
  }
  if (fam === 'solo') {
    return [
      seg(300, o('walkTo', p1, { to: T.RIDDLE_NODE })),
      seg(100, o('answerRight', p1), o('answerWrong', p1)),
      hold(4000),
      seg(0, o('stop', p1)),
      seg(30000),
      seg(0, o('go', p1)),
      hold(7000),
      seg(200, o('answerRight', p1), o('answerRight', p1)),
    ];
  }
  if (fam === 'stopspan') {
    return [seg(500), seg(0, o('stop', p1)), seg(20000 + Math.floor(rng() * 40000)), seg(0, o('go', p1)), seg(2000)];
  }
  return [];
}

function fuzzBase(i) {
  const seed = 1 + (i * 37) % 997;
  const nonce = 5 + (i % 3);
  const fam = FAMILIES[i % FAMILIES.length];
  const solo = fam === 'solo';
  const ids = solo ? ['p1'] : (i % 3 === 2 ? ['p1', 'p2', 'p3'] : ['p1', 'p2']);
  const g = setupPrepAndStartR1({ players: ids, seed, matchNonce: nonce });
  const rng = mulberry(seed * 131 + nonce);
  let start = ['R1', 'BREATHER', 'R2', 'R3'][(i >> 3) % 4];
  if (fam === 'toll' || fam === 'bless' || solo) start = 'R3';
  if (fam === 'revive') start = (i >> 3) % 2 ? 'R2' : 'R3';
  const spots = ['spine', 'mouth', 'corner-a', 'corner-b', 'hall', 'tribute-door', 'hall-fork'];
  if (start !== 'R1') {
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    if (start !== 'BREATHER') {
      g.cmd('p1', 'skipBreather');
      if (start === 'R3') { clearActiveEnemies(g, 'p1', 'BREATHER_2'); g.cmd('p1', 'skipBreather'); }
    }
  }
  const targeted = fam !== 'chaos' && fam !== 'stopspan';
  if (!targeted) ids.forEach((id) => g.walkTo(id, spots[Math.floor(rng() * spots.length)]));
  const cp = g.h.checkpoint();
  if (fam === 'revive' && ids.length > 1) { // someone is down, somewhere else
    const q = cp.players.find((x) => x.id === 'p2'); q.downed = true; q.hp = 0;
    cp.players.find((x) => x.id === 'p1').nodeId = spots[Math.floor(rng() * spots.length)];
  }
  if (targeted && fam !== 'revive') cp.nextEnemyAttackAt = cp.vt + 20000; // let the scripted family run before the first ambush
  return { seed, nonce, ids, cp, real: g.getNow(), start, fam };
}

const newStats = () => ({ holdAckOk: 0, stoppedMs: 0, circuit: 0, bless: 0, toll: 0, wardStart: 0, crossStart: 0, revived: 0, thaw: 0, leaseExpired: 0, stops: 0, clamp: 0 });

function runFuzz(n, from = 0, stats = newStats()) {
  for (let i = from; i < from + n; i += 1) {
    const base = fuzzBase(i);
    const rng = mulberry(9000 + i);
    // targeted family first, then random chaos on top
    const script = familyScript(base.fam, mulberry(4000 + i), base.ids).concat(makeScript(rng, 6 + (i % 6)));
    const big = replay(base, script, Infinity, stats);
    const small = replay(base, script, 17);
    const mid = replay(base, script, 733);
    if (big !== mid) assert.fail(`fuzz case ${i} (${base.fam}, seed ${base.seed} nonce ${base.nonce} start ${base.start}): 733 ms steps differ from one huge advance`);
    if (big !== small) {
      const A = JSON.parse(big); const B = JSON.parse(small);
      const li = A.log.findIndex((e, k) => JSON.stringify(e) !== JSON.stringify(B.log[k]));
      const oi = A.out.findIndex((e, k) => JSON.stringify(e) !== JSON.stringify(B.out[k]));
      assert.fail(`fuzz case ${i} (${base.fam}, seed ${base.seed} nonce ${base.nonce} start ${base.start}) diverged: log#${li} big=${JSON.stringify(A.log[li])} small=${JSON.stringify(B.log[li])} | out#${oi} big=${JSON.stringify(A.out[oi])} small=${JSON.stringify(B.out[oi])} (phase ${A.phase}/${B.phase}, vt ${A.vt}/${B.vt}, logs ${A.log.length}/${B.log.length})`);
    }
  }
  return stats;
}

test('FUZZ step-size equivalence: one huge advance per segment === 733 ms === 17 ms steps (logs, command results, final snapshots) + coverage of every channel kind', () => {
  const n = Number(process.env.TROLL_FUZZ_N || 14);
  const stats = runFuzz(n, Number(process.env.TROLL_FUZZ_FROM || 0));
  if (process.env.TROLL_FUZZ_STATS) console.log('FUZZ-COUNTS', JSON.stringify(Object.assign({ cases: n }, stats)));
  // 14 cases = two passes over every family: each channel kind must really have been exercised
  assert.ok(stats.holdAckOk > 0, 'holdAck succeeded');
  assert.ok(stats.circuit > 0 && stats.bless > 0 && stats.toll > 0 && stats.revived > 0 && stats.thaw > 0, JSON.stringify(stats));
  assert.ok(stats.wardStart > 0 && stats.crossStart > 0 && stats.stops > 0 && stats.stoppedMs > 0, JSON.stringify(stats));
});

// ---- 1. no infinite loop when the last seat is gone during a breather
test('INNER orphaned breather (run by the parent test below, with a hard timeout)', { skip: process.env.TROLL_INNER !== '1' }, () => {
  for (const which of ['BREATHER_1', 'BREATHER_2']) {
    const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    if (which === 'BREATHER_2') {
      g.cmd('p1', 'skipBreather');
      clearActiveEnemies(g, 'p1', 'BREATHER_2');
    }
    assert.equal(g.h.getPhase(), which);
    for (const id of ['p2', 'p1']) {
      g.h.setConnected(id, false, g.getNow());
      assert.equal(g.h.expireSeat(id, g.getNow()).expired, true);
    }
    g.advanceRaw(100000); // 45 s breather ends with nobody left: must return, not spin
    g.advanceRaw(400000);
    assert.equal(g.h.getPhase(), which);
  }
  console.log('INNER-OK');
});

test('REGRESSION expiring the last seat during either breather never hangs advanceTo (hard 60 s process timeout)', () => {
  const env = Object.assign({}, process.env, { TROLL_INNER: '1' });
  delete env.NODE_TEST_CONTEXT; // run the child as a stand-alone test process
  const r = spawnSync(process.execPath, ['--test', '--test-name-pattern=INNER orphaned breather', __filename], {
    env,
    timeout: 60000,
    encoding: 'utf8',
  });
  assert.equal(r.error && r.error.code, undefined, `child did not finish: ${r.error && r.error.message}`);
  assert.equal(r.status, 0, (r.stdout || '').slice(-800));
  assert.ok((r.stdout || '').includes('INNER-OK'));
});

// ---- 2 + 3. exact step-size equivalence repros
function replayBase(g, ids, seed, nonce) {
  return { seed, nonce, ids, cp: g.h.checkpoint(), real: g.getNow() };
}
function assertSameForSteps(base, script, steps, label) {
  const ref = replay(base, script, Infinity);
  for (const st of steps) assert.equal(replay(base, script, st), ref, `${label}: ${st} ms steps differ from one advance`);
  return JSON.parse(ref);
}

test('REGRESSION a stunned troll\'s club deadline is consumed identically whatever the step size (R2, seed 1)', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'], seed: 1, matchNonce: 5 });
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  const troll = g.h.getSnapshot('p1').troll.nodeId;
  g.walkTo('p1', troll);
  g.walkTo('p2', troll);
  g.advance(6000);
  for (let i = 0; i < 5; i += 1) { g.cmd('p1', 'hitTroll', { amount: 12 }); g.advance(100); }
  assert.equal(g.h.getSnapshot('p1').troll.state, 'Stunned', 'troll is stunned');
  const cp = g.h.checkpoint();
  cp.nextTrollClubAt = cp.vt + 1000; // club comes due while it is still stunned
  const base = { seed: 1, nonce: 5, ids: ['p1', 'p2'], cp, real: g.getNow() };
  const ran = assertSameForSteps(base, [{ ms: 4000, ops: [] }], [500, 17], 'stunned club');
  assert.ok(ran.vt > cp.vt);
});

test('REGRESSION brain wakes already due at a phase change are drained at the right VT (345 s across BREATHER_2, seeds 42 + sweep)', () => {
  let sawMelee = 0;
  for (const seed of [42, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]) {
    const g = setupPrepAndStartR1({ players: ['p1', 'p2'], seed, matchNonce: 5 });
    clearActiveEnemies(g, 'p1', 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    clearActiveEnemies(g, 'p1', 'BREATHER_2');
    assert.equal(g.h.getPhase(), 'BREATHER_2');
    g.walkTo('p1', 'tribute-door');
    g.walkTo('p2', 'spine');
    const base = replayBase(g, ['p1', 'p2'], seed, 5);
    // the brain's wake is already due at the very instant R3 starts (vt does not advance in a breather)
    base.cp.brain.state = 'Patrol';
    base.cp.brain.nextStepAt = base.cp.vt;
    const ran = assertSameForSteps(base, [{ ms: 345000, ops: [] }], [500, 17, 6500], `seed ${seed} breather -> R3`);
    assert.ok(ran.log.some((e) => e.type === 'breather-ended' && e.nextPhase === 'R3'));
    if (ran.log.some((e) => e.source === 'troll-melee' || e.kind === 'troll-club')) sawMelee += 1;
  }
  assert.ok(sawMelee > 0, 'the troll acted in R3 in at least one run');
});

// ---- 4. revive vs disconnect under host pause
test('REGRESSION a revive dies when its target disconnects, even under host pause (host target, then non-host target)', () => {
  // downed HOST disconnects and reconnects mid-revive
  const g = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3'] });
  const cp = g.h.checkpoint();
  const node = cp.players.find((p) => p.id === 'p2').nodeId;
  for (const id of ['p1', 'p3']) cp.players.find((p) => p.id === id).nodeId = node;
  const q = cp.players.find((p) => p.id === 'p1'); q.downed = true; q.hp = 0;
  g.h.restore(cp);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.advance(1000);
  g.h.setConnected('p1', false, g.getNow()); // host drops -> host pause
  assert.equal(g.h.isHostPaused(), true);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.getSnapshot('p2').haunt.revives.length, 0, 'the revive was cancelled with the disconnect');
  g.advance(T.REVIVE_MS + 1000);
  assert.equal(g.h.getSnapshot('p2').players.find((p) => p.id === 'p1').downed, true);
  assert.equal(g.h.getLog().some((e) => e.type === 'revived'), false);

  // non-host target disconnects while the host is paused
  const g2 = setupPrepAndStartR1({ players: ['p1', 'p2', 'p3'] });
  const cp2 = g2.h.checkpoint();
  const n2 = cp2.players.find((p) => p.id === 'p2').nodeId;
  for (const id of ['p1', 'p3']) cp2.players.find((p) => p.id === id).nodeId = n2;
  const t3 = cp2.players.find((p) => p.id === 'p3'); t3.downed = true; t3.hp = 0;
  g2.h.restore(cp2);
  assert.equal(g2.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  g2.h.setConnected('p1', false, g2.getNow()); // host pause
  assert.equal(g2.h.isHostPaused(), true);
  g2.h.setConnected('p3', false, g2.getNow()); // target drops during the pause
  g2.h.setConnected('p3', true, g2.getNow());
  g2.h.setConnected('p1', true, g2.getNow());
  assert.equal(g2.h.getSnapshot('p2').haunt.revives.length, 0);
  g2.advance(T.REVIVE_MS + 1000);
  assert.equal(g2.h.getSnapshot('p2').players.find((p) => p.id === 'p3').downed, true);
  assert.equal(g2.h.getLog().some((e) => e.type === 'revived'), false);
});

// ================================================================ review-fix regressions (GPT re-check, round 4)
test('REGRESSION a 14-day clock jump in R3 (everyone tracking-lost) finishes quickly, is clamped + logged, never throws or loses the rest', () => {
  const g = toR3({ players: ['p1', 'p2'] });
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  const t0 = Date.now();
  const target = g.getNow() + 14 * 24 * 3600 * 1000;
  assert.doesNotThrow(() => g.h.advanceTo(target));
  assert.ok(Date.now() - t0 < 10000, `took ${Date.now() - t0} ms`);
  const clamp = g.h.getLog().find((e) => e.type === 'clock-jump-clamped');
  assert.ok(clamp && clamp.simulatedMs === 900000 && clamp.requestedMs === 14 * 24 * 3600 * 1000);
  // lastReal was committed: retrying the same timestamp is a harmless no-op, and later time keeps flowing
  const vt = g.h.getNow();
  assert.equal(g.h.advanceTo(target), true);
  assert.equal(g.h.getNow(), vt);
  assert.equal(g.h.advanceTo(target - 1), false);
  g.h.advanceTo(target + 1000);
  assert.equal(g.h.getNow() - vt, 1000);
  // a jump under the cap is exact (the clamp never alters normal chunking)
  const h2 = T.createTrollHaunt({ roomId: 'minotaur-room-a', seed: 42, matchNonce: 7, startAt: 1000, checkpoint: g.h.checkpoint() });
  assert.equal(h2.getNow(), g.h.getNow());
});

test('REGRESSION fractional timestamps are floored before any mutation (breather crossed at +45000.5 ms, no "Invalid time")', () => {
  const g = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  clearActiveEnemies(g, 'p1', 'BREATHER_1');
  const t = g.getNow();
  assert.doesNotThrow(() => g.h.advanceTo(t + 45000.5));
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.advanceTo(t + 45000.9), true); // same whole millisecond
  assert.equal(g.h.advanceTo(t + 45000.2), true);
  assert.equal(g.h.advanceTo(t + 45000), true);
  assert.equal(g.h.advanceTo(t + 44999.9), false); // genuinely earlier
  // other entry points floor too
  const g2 = setupPrepAndStartR1({ players: ['p1', 'p2'] });
  clearActiveEnemies(g2, 'p1', 'BREATHER_1');
  assert.doesNotThrow(() => g2.h.dispatch('p1', { type: 'holdAck', commandId: 'x-1', stopGeneration: g2.h.getStopGeneration() }, g2.getNow() + 45000.7));
  assert.equal(g2.h.getPhase(), 'R2');
  assert.equal(g2.h.advanceTo(NaN), false);
});

// ---- riddle node is a room, not a pass-through junction
test('riddle node is `hall` (a room), single-sourced in haunt.troll.riddle.nodeId, and no other troll station shares it', () => {
  assert.equal(T.RIDDLE_NODE, 'hall');
  const g = toR3({ players: ['p1', 'p2'] });
  const t = g.h.getSnapshot('p1').haunt.troll;
  assert.equal(t.riddle.nodeId, T.RIDDLE_NODE);
  assert.equal(t.riddleNodeId, T.RIDDLE_NODE);
  const stations = [T.CIRCUIT_NODE, T.WARD_NODE, T.BRIDGE_NODE];
  for (const n of stations) assert.notEqual(n, T.RIDDLE_NODE);
  // 'hall-fork' (hall -> hall-fork -> tribute-door) is a junction the resolver walks through: never a station
  for (const n of [T.RIDDLE_NODE, ...stations]) assert.notEqual(n, 'hall-fork');
  // the riddle really is answerable at `hall`
  g.walkTo('p1', 'hall');
  assert.equal(g.answer('p1', 1).accepted, true);
  // ...and not at the junction
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.answer('p2', 2).error.code, 'WRONG_NODE');
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = setupPrepAndStartR1({ seed: 61, players: ['p1', 'p2', 'p3'] });
  parkTrollAt(g.h, 'mouth');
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
