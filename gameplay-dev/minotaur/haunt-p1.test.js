'use strict';

// HAUNT P1: attack consumers, semantic strike boundary, STOP / identity / privacy rules.
// Simulator tests only: the browser Minotaur is a test harness, never a native Phase 1 pass.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { H, makeGame, gen, send, tick, hash, walk, runUntil, playWin } = require('./haunt-harness.js');

const ROOM = 'minotaur-room-a';
const CFG = H.ATTACK_CONFIG;
const logOf = (g) => g.h.getLog();
const ofType = (g, type) => logOf(g).filter((e) => e.type === type);
const phaseIs = (g, ph) => () => g.h.getPhase() === ph;

// advance WITHOUT the scripted party (no dodging, no striking) until pred(log) holds
function waitLog(g, pred, maxMs = 120000) {
  const end = g.now + maxMs;
  while (g.now < end && !pred(logOf(g))) tick(g);
  assert.ok(pred(logOf(g)), `condition not reached in ${maxMs} ms (phase ${g.h.getPhase()})`);
}
// swap the haunt for one restored from an edited checkpoint (same room and seed)
function surgery(g, edit) {
  const cp = g.h.checkpoint();
  edit(cp);
  g.h = H.createHaunt({ roomId: cp.opts.roomId, seed: cp.opts.seed, checkpoint: cp });
}
const isolate = (g) => { for (const id of g.ids) g.h.getBrain().ignorePlayer(id); }; // no melee: isolate the consumer under test
const toR1 = (room, seed) => { const g = makeGame(room, seed); runUntil(g, phaseIs(g, 'R1'), 60000); assert.equal(g.h.getPhase(), 'R1'); return g; };
const toPhase = (room, seed, ph) => { const g = makeGame(room, seed); runUntil(g, phaseIs(g, ph), 900000); assert.equal(g.h.getPhase(), ph); return g; };
const hpOf = (g, id) => g.h.getSnapshot('p1').players.find((p) => p.id === id).hp;
// pull every creature of the pool onto one node so strike range is predictable
const gather = (g, node) => surgery(g, (cp) => { for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = node; });
const nodeOfP = (g, id) => g.h.engine._state.players.get(id).nodeId;
// park the Minotaur on a node (no patrol step for a long while) and fire the R2 wave pass almost at once
const pin = (g, node) => surgery(g, (cp) => { cp.brain.nodeId = node; cp.brain.prevNodeId = null; Object.assign(cp.brain, { state: 'Patrol', stunUntil: 0, downUntil: 0, chase: null, attack: null }); cp.brain.nextStepAt += 100000; if (cp.wavePassAt !== null) cp.wavePassAt = cp.vt + 100; });

// ---------------------------------------------------------------- attack consumers
test('calf charge that is not sidestepped hits for the calf damage (TR.resolveCalfSidestep TOO_LATE)', () => {
  const g = toR1(ROOM, 5);
  isolate(g);
  waitLog(g, (l) => l.some((e) => e.type === 'charge-resolved'));
  const start = ofType(g, 'charge-started').find((e) => e.kind === 'calf');
  const res = ofType(g, 'charge-resolved')[0];
  assert.equal(start.id, res.id);
  assert.equal(res.timing, 'TOO_LATE');
  assert.equal(res.outcome, 'hit');
  const dmg = ofType(g, 'damage').find((e) => e.source === 'calf-charge');
  assert.equal(dmg.amount, 10, 'calf damage is the LOCKED 10');
  assert.equal(dmg.playerId, res.targetId);
  assert.equal(hpOf(g, res.targetId), H.PLAYER_HP - 10);
  const tr = g.h.getTribute();
  assert.ok(tr.events.some((e) => e.type === 'calf-charge-hit' && e.actor === res.targetId), 'TR recorded the hit');
});

test('calf sidestep: too early turns it, last moment stumbles it, neither hurts', () => {
  for (const [wait, timing, trEvent] of [[0, 'TOO_EARLY', 'calf-turns-with-sidestep'], [CFG.SIDESTEP_EARLY_MS, 'LAST_MOMENT', 'calf-stumbles']]) {
    const g = toR1(ROOM, 5);
    isolate(g);
    waitLog(g, (l) => l.some((e) => e.type === 'charge-started'));
    const a = ofType(g, 'charge-started')[0];
    tick(g, wait);
    const r = send(g, a.targetId, 'sidestep');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.timing, timing);
    assert.equal(ofType(g, 'charge-resolved')[0].outcome, timing === 'TOO_EARLY' ? 'turned' : 'stumble');
    assert.ok(g.h.getTribute().events.some((e) => e.type === trEvent), `TR event ${trEvent}`);
    tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
    assert.equal(ofType(g, 'damage').filter((e) => e.source === 'calf-charge').length, 0, 'the dodged charge dealt nothing');
  }
});

test('Minotaur charge: unsidestepped hit is 50 (DRAFT); sidestep at the last moment stumbles him; too early only turns him', () => {
  const run = (act) => {
    const g = toPhase(ROOM, 11, 'R2');
    isolate(g);
    pin(g, nodeOfP(g, 'p1'));
    waitLog(g, (l) => l.some((e) => e.type === 'charge-started' && e.kind === 'minotaur'));
    const a = ofType(g, 'charge-started').find((e) => e.kind === 'minotaur');
    act(g, a);
    return { g, a };
  };
  // hit
  let { g, a } = run((gg) => waitLog(gg, (l) => l.some((e) => e.type === 'charge-resolved' && e.kind === 'minotaur')));
  const hit = ofType(g, 'damage').find((e) => e.source === 'minotaur-charge');
  assert.equal(hit.amount, CFG.MINOTAUR_CHARGE_DAMAGE);
  assert.equal(hit.amount, 50);
  assert.equal(hit.playerId, a.targetId);
  assert.equal(ofType(g, 'charge-resolved').find((e) => e.kind === 'minotaur').timing, 'TOO_LATE');
  // last-moment sidestep: no damage, he stumbles (stunned)
  ({ g, a } = run((gg, atk) => { tick(gg, CFG.SIDESTEP_EARLY_MS); assert.equal(send(gg, atk.targetId, 'sidestep').timing, 'LAST_MOMENT'); }));
  assert.equal(g.h.getBrain().getCreatureState(), 'Stunned');
  assert.equal(ofType(g, 'damage').filter((e) => e.source === 'minotaur-charge').length, 0);
  // too early: he turns, no stun, no damage
  ({ g, a } = run((gg, atk) => assert.equal(send(gg, atk.targetId, 'sidestep').timing, 'TOO_EARLY')));
  assert.notEqual(g.h.getBrain().getCreatureState(), 'Stunned');
  tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
  assert.equal(ofType(g, 'damage').filter((e) => e.source === 'minotaur-charge').length, 0);
});

test('same seed, same script: attack events are byte-identical across runs', () => {
  const a = playWin(ROOM); const b = playWin(ROOM);
  const kinds = new Set(logOf(a).filter((e) => e.type.startsWith('charge')).map((e) => e.type));
  assert.ok(kinds.has('charge-started'), 'the run contains attacks');
  assert.equal(JSON.stringify(logOf(a)), JSON.stringify(logOf(b)));
});

test('downed players cannot be hit again; a party that never dodges loses', () => {
  const g = toR1(ROOM, 5);
  isolate(g);
  surgery(g, (cp) => { for (const p of cp.players) p.hp = 10; });
  waitLog(g, () => g.h.getPhase() === 'FAILED', 300000);
  const log = logOf(g);
  const downs = log.filter((e) => e.type === 'downed');
  assert.equal(downs.length, 3);
  for (const d of downs) {
    const idx = log.indexOf(d);
    assert.equal(log.slice(idx + 1).filter((e) => e.type === 'damage' && e.playerId === d.playerId).length, 0, `${d.playerId} was hit again while down`);
    assert.equal(log.slice(idx + 1).filter((e) => e.type === 'charge-started' && e.targetId === d.playerId).length, 0, 'no new charge aims at a downed player');
  }
  assert.equal(log.filter((e) => e.type === 'damage').length, 3, 'exactly one killing hit each');
});

test('STOP freezes attacks and cancels pending ones; they do not land after resume', () => {
  const g = toR1(ROOM, 5);
  isolate(g);
  waitLog(g, (l) => l.some((e) => e.type === 'charge-started'));
  const pending = ofType(g, 'charge-started')[0];
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 1);
  const gen0 = gen(g);
  assert.equal(send(g, 'p2', 'allStop').ok, true);
  assert.equal(gen(g), gen0 + 1);
  assert.deepEqual(g.h.getSnapshot('p1').haunt.attacks, [], 'pending charge cancelled');
  assert.ok(logOf(g).some((e) => e.type === 'charges-cancelled' && e.reason === 'all-stop'));
  const calf = g.h.getTribute().creatures.find((c) => c.id === pending.creatureId);
  assert.equal(calf.status, 'READY', 'TR calf released from CHARGING');
  const before = ofType(g, 'damage').length;
  for (let i = 0; i < 300; i += 1) tick(g);
  assert.equal(ofType(g, 'damage').length, before, 'no attacks while stopped');
  assert.equal(ofType(g, 'charge-started').length, 1, 'nothing new starts while stopped');
  assert.equal(send(g, 'p1', 'resume').ok, true);
  tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
  assert.ok(!ofType(g, 'charge-resolved').some((e) => e.id === pending.id), 'the cancelled charge never resolves');
});

test('a stopGeneration bump alone cancels pending charges and refuses a late sidestep', () => {
  const g = toR1(ROOM, 5);
  isolate(g);
  waitLog(g, (l) => l.some((e) => e.type === 'charge-started'));
  const a = ofType(g, 'charge-started')[0];
  surgery(g, (cp) => { cp.engine.stopGeneration += 1; });
  const r = send(g, a.targetId, 'sidestep');
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'STALE_GENERATION', 'a late sidestep cannot answer an old-generation charge');
  tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
  assert.equal(ofType(g, 'damage').filter((e) => e.source === 'calf-charge').length, 0, 'the old-generation charge never landed');
  assert.ok(ofType(g, 'charge-cancelled').some((e) => e.id === a.id && e.reason === 'stop-generation'));
  assert.ok(!ofType(g, 'charge-resolved').some((e) => e.id === a.id));
});

// ---------------------------------------------------------------- strike boundary
test('strike: validated command applies base damage 20 through TR.damageCreature', () => {
  const g = toPhase(ROOM, 11, 'R2');
  gather(g, nodeOfP(g, 'p1'));
  const target = g.h.getSnapshot('p1').haunt.creatures[0].id;
  assert.equal(CFG.STRIKE_DAMAGE, 20);
  const r = send(g, 'p1', 'strike', { targetId: target });
  assert.equal(r.ok, true, JSON.stringify(r));
  const ev = g.h.getTribute().events.filter((e) => e.type === 'tribute-creature-damaged' && e.creatureId === target);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].amount, 20);
  assert.equal(ev[0].remainingHealth, 0);
  assert.equal(g.h.getSnapshot('p1').haunt.creatures.find((c) => c.id === target).alive, false);
});

test('strike rejects: wrong phase, out-of-wave, unknown, dead, out of range, downed striker, cooldown', () => {
  // wrong phase: lobby, prep
  const lobby = makeGame(ROOM, 3);
  assert.equal(send(lobby, 'p1', 'strike', { targetId: 'R1-calf-001' }).error.code, 'WRONG_PHASE');
  send(lobby, 'p1', 'begin');
  assert.equal(send(lobby, 'p1', 'strike', { targetId: 'R1-calf-001' }).error.code, 'WRONG_PHASE', 'PREP');
  // the final room has no strike either
  const r3 = toPhase(ROOM, 11, 'R3');
  assert.equal(send(r3, 'p1', 'strike', { targetId: 'R2-creature-001' }).error.code, 'WRONG_PHASE', 'R3');
  // R2 rules
  const g = toPhase(ROOM, 11, 'R2');
  const here = nodeOfP(g, 'p1');
  const ids = g.h.getSnapshot('p1').haunt.creatures.map((c) => c.id);
  assert.equal(send(g, 'p1', 'strike', {}).error.code, 'INVALID_COMMAND');
  assert.equal(send(g, 'p1', 'strike', { targetId: 'R2-creature-011' }).error.code, 'NOT_IN_WAVE', 'wave 2 creature while wave 1 is active');
  assert.equal(send(g, 'p1', 'strike', { targetId: 'nope' }).error.code, 'NOT_IN_WAVE');
  // out of range: park one creature two hops away from p1
  surgery(g, (cp) => { for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = here; cp.cnodes[ids[9]] = 'mouth'; });
  assert.ok(!['spine', 'mouth'].includes(here), 'p1 is more than one hop from the parked creature');
  assert.equal(send(g, 'p1', 'strike', { targetId: ids[9] }).error.code, 'OUT_OF_RANGE');
  // success, then cooldown on the very next one, then dead
  assert.equal(send(g, 'p1', 'strike', { targetId: ids[0] }).ok, true);
  assert.equal(send(g, 'p1', 'strike', { targetId: ids[1] }).error.code, 'COOLDOWN');
  assert.equal(send(g, 'p2', 'strike', { targetId: ids[1] }).ok, true, 'cooldown is per player');
  tick(g, CFG.STRIKE_COOLDOWN_MS);
  assert.equal(send(g, 'p1', 'strike', { targetId: ids[0] }).error.code, 'TARGET_DEAD');
  // downed striker
  surgery(g, (cp) => { const p = cp.players.find((x) => x.id === 'p3'); p.downed = true; p.hp = 0; cp.engine.players.find((x) => x.id === 'p3').connected = false; });
  assert.equal(send(g, 'p3', 'strike', { targetId: ids[2] }).error.code, 'PLAYER_DOWNED');
});

// ---------------------------------------------------------------- overlay states (what the phone renders), reset
test('WIN overlay state: COMPLETE snapshot is the same for every phone', () => {
  const g = playWin(ROOM);
  for (const id of g.ids) {
    const s = g.h.getSnapshot(id);
    assert.equal(s.haunt.phase, 'COMPLETE');
    assert.equal(s.round.state, 'COMPLETE');
    assert.equal(s.round.complete, true);
    assert.equal(s.haunt.tributesRemaining, 0);
    assert.equal(s.haunt.tributesDelivered, s.haunt.tributesTarget);
    assert.equal(s.haunt.thread.laid, true);
    assert.deepEqual(s.haunt.attacks, [], 'nothing keeps attacking after the win');
  }
});

function loseGame() {
  const g = toR1(ROOM, 5);
  isolate(g);
  surgery(g, (cp) => { for (const p of cp.players) p.hp = 10; });
  waitLog(g, () => g.h.getPhase() === 'FAILED', 300000);
  return g;
}
test('LOSE overlay state: FAILED snapshot, everyone downed, nothing more accepted', () => {
  const g = loseGame();
  for (const id of g.ids) {
    const s = g.h.getSnapshot(id);
    assert.equal(s.haunt.phase, 'FAILED');
    assert.equal(s.round.state, 'FAILED');
    assert.equal(s.round.complete, true);
    assert.ok(s.haunt.tributesRemaining > 0);
    assert.equal(s.you.downed, true);
    assert.deepEqual(s.haunt.attacks, []);
  }
  assert.equal(send(g, 'p1', 'strike', { targetId: 'R1-calf-001' }).error.code, 'PLAYER_DOWNED');
});

test('reset after WIN and after LOSE returns to a clean LOBBY that can run again', () => {
  for (const g of [playWin(ROOM), loseGame()]) {
    const seed = g.h.checkpoint().opts.seed;
    g.h.reset();
    const fresh = H.createHaunt({ roomId: ROOM, seed, startAt: 1000 });
    assert.equal(JSON.stringify(g.h.checkpoint()), JSON.stringify(fresh.checkpoint()), 'equals a fresh haunt (attacks, cnodes, cooldowns included)');
    const s = g.h.getSnapshot('p1');
    assert.equal(s.haunt.phase, 'LOBBY');
    assert.equal(s.round.complete, false);
    assert.deepEqual(s.haunt.attacks, []);
    assert.deepEqual(s.haunt.creatures, []);
    for (const id of g.ids) assert.equal(g.h.addPlayer({ id, name: id }).ok, true);
    assert.equal(g.h.dispatch('p1', { type: 'begin', commandId: 'again', stopGeneration: 0 }, 1000).ok, true);
    assert.equal(g.h.getPhase(), 'PREP');
  }
});

// ---------------------------------------------------------------- STOP + holds
// p1 carries off-01 to the door with p2, p3 as witnesses and starts a delivery hold
function holdAtDoor(g) {
  const h = g.h; const graph = h.engine.getGraph();
  runUntil(g, () => h.engine._state.players.get('p1').carryingOfferingId === 'off-01', 1000);
  for (const id of g.ids) g.moveAt[id] = 0;
  for (let i = 0; i < 80; i += 1) { tick(g); for (const id of g.ids) walk(g, id, 'tribute-door', graph); }
  assert.ok(g.ids.every((id) => nodeOfP(g, id) === 'tribute-door'));
  const r = send(g, 'p1', 'deliver', { offeringId: 'off-01' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const id = `c${g.n}`;
  tick(g, 600); send(g, 'p1', 'holdAck', { channelId: id });
  return id;
}

test('STOP during a held delivery cancels the hold; the old channel cannot finish afterwards', () => {
  const g = toR1(ROOM, 4);
  isolate(g);
  const id = holdAtDoor(g);
  assert.equal(g.h.engine._state.channels.size, 1);
  const gen0 = gen(g);
  assert.equal(send(g, 'p2', 'allStop').ok, true);
  assert.equal(g.h.engine._state.channels.size, 0, 'hold cancelled');
  assert.equal(g.h.getSnapshot('p1').you.channel, null);
  // old generation: refused outright
  assert.equal(g.h.dispatch('p1', { type: 'finishDelivery', commandId: 'late-1', stopGeneration: gen0, channelId: id }, g.now).error.code, 'STALE_GENERATION');
  for (let i = 0; i < 50; i += 1) tick(g);
  assert.equal(send(g, 'p1', 'resume').ok, true);
  const late = send(g, 'p1', 'finishDelivery', { channelId: id });
  assert.notEqual(late.completed, true, 'the cancelled hold cannot be finished');
  assert.equal(g.h.getSnapshot('p1').haunt.tributesDelivered, 0);
});

test('STOP during a thread-lay hold cancels it; the thread is not laid until a fresh hold completes', () => {
  const g = makeGame(ROOM, 11);
  runUntil(g, () => g.h.getSnapshot('p1').haunt.thread.layingMs > 0, 900000);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(send(g, 'p1', 'allStop').ok, true);
  const s = g.h.getSnapshot('p1');
  assert.equal(s.haunt.thread.layingMs, 0);
  assert.equal(s.haunt.thread.laid, false);
  for (let i = 0; i < 100; i += 1) tick(g);
  assert.equal(g.h.getSnapshot('p1').haunt.thread.laid, false, 'stopped time does not finish the lay');
  assert.equal(send(g, 'p1', 'resume').ok, true);
  for (let i = 0; i < 100; i += 1) tick(g);
  assert.equal(g.h.getSnapshot('p1').haunt.thread.laid, false, 'resume does not restart the hold');
});

test('STOP after a reconnect still latches: generation +1, channel gone, old commands refused', () => {
  const g = toR1(ROOM, 4);
  isolate(g);
  const id = holdAtDoor(g);
  g.h.setConnected('p1', false, g.now);
  assert.equal(g.h.engine._state.channels.size, 0, 'drop cancels the hold');
  g.h.setConnected('p1', true, g.now);
  const gen0 = gen(g);
  assert.equal(send(g, 'p1', 'allStop').ok, true);
  assert.equal(gen(g), gen0 + 1);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.h.engine._state.channels.size, 0);
  assert.equal(g.h.dispatch('p1', { type: 'holdAck', commandId: 'late-2', stopGeneration: gen0, channelId: id }, g.now).error.code, 'STALE_GENERATION');
  assert.equal(send(g, 'p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'STOPPED');
});

// ---------------------------------------------------------------- command identity
test('duplicate commandId replays the first result; a different id out of order is judged on its own', () => {
  const g = makeGame(ROOM, 3);
  const cmd = (commandId, type, extra) => g.h.dispatch('p1', Object.assign({ type, commandId, stopGeneration: 0 }, extra), g.now);
  assert.equal(cmd('b-2', 'begin').ok, true);
  const dup = cmd('b-2', 'begin');
  assert.equal(dup.ok, true);
  assert.equal(dup.replayed, true, 'duplicate begin is a replay, not a second begin');
  assert.equal(ofTypeCount(g, 'begin'), 1);
  const reordered = cmd('b-1', 'begin'); // sorts before b-2 but arrives after: no ordering assumption, judged fresh
  assert.equal(reordered.error.code, 'WRONG_PHASE');
  assert.equal(cmd('b-1', 'begin').replayed, true, 'the failure is replayed too');
  // a duplicate strike does not strike twice
  const r2 = toPhase(ROOM, 11, 'R2');
  gather(r2, nodeOfP(r2, 'p1'));
  const t = r2.h.getSnapshot('p1').haunt.creatures.find((c) => c.alive).id;
  const s1 = r2.h.dispatch('p1', { type: 'strike', commandId: 'same', stopGeneration: gen(r2), targetId: t }, r2.now);
  const s2 = r2.h.dispatch('p1', { type: 'strike', commandId: 'same', stopGeneration: gen(r2), targetId: t }, r2.now);
  assert.equal(s1.ok, true); assert.equal(s2.replayed, true);
  assert.equal(r2.h.getTribute().events.filter((e) => e.type === 'tribute-creature-damaged' && e.creatureId === t).length, 1);
});
const ofTypeCount = (g, type) => logOf(g).filter((e) => e.type === type).length;

test('stale channel and stale stopGeneration are refused', () => {
  const g = toR1(ROOM, 4);
  isolate(g);
  const id = holdAtDoor(g);
  assert.equal(send(g, 'p1', 'holdAck', { channelId: 'not-mine' }).error.code, 'STALE_CHANNEL');
  assert.equal(send(g, 'p1', 'finishDelivery', { channelId: 'not-mine' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.h.dispatch('p1', { type: 'holdAck', commandId: 'sg-1', stopGeneration: gen(g) + 1, channelId: id }, g.now).error.code, 'STALE_GENERATION', 'a future generation is not valid either');
  assert.equal(g.h.dispatch('p1', { type: 'strike', commandId: 'sg-2', stopGeneration: gen(g) + 5, targetId: 'R1-calf-001' }, g.now).error.code, 'STALE_GENERATION', 'haunt commands check the generation too');
  assert.equal(g.h.engine._state.channels.size, 1, 'the real hold survived the stale traffic');
});

test('begin and the final-room open (start) are host-only', () => {
  const g = makeGame(ROOM, 3);
  assert.equal(send(g, 'p2', 'begin').error.code, 'NOT_HOST');
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(send(g, 'p1', 'begin').ok, true);
  for (const [id, off] of [['p1', 'off-01'], ['p2', 'off-02']]) assert.equal(send(g, id, 'pickup', { offeringId: off }).ok, true);
  walk(g, 'p3', 'hall-fork', g.h.engine.getGraph()); tick(g, 600);
  assert.equal(send(g, 'p3', 'pickup', { offeringId: 'off-03' }).ok, true);
  assert.equal(send(g, 'p3', 'start').error.code, 'NOT_HOST');
  assert.equal(g.h.getPhase(), 'PREP', 'a non-host cannot open the final room');
  assert.equal(send(g, 'p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
});

// ---------------------------------------------------------------- privacy
test('private snapshot: one phone never sees another phone\'s private fields', () => {
  const g = toR1(ROOM, 4);
  isolate(g);
  const id = holdAtDoor(g);
  const mine = g.h.getSnapshot('p1');
  const theirs = g.h.getSnapshot('p2');
  assert.ok(mine.you.channel && mine.you.channel.id === id, 'p1 sees its own hold');
  assert.equal(theirs.you.channel, null, 'p2 has no channel of its own');
  assert.ok(!JSON.stringify(theirs).includes(id), 'p1\'s channel id is not in p2\'s snapshot');
  assert.ok(!JSON.stringify(theirs.players).includes('channel'), 'no per-player channel in the public player list');
  const secret = g.h._secret().falseIds;
  assert.equal(secret.length, H.FALSE_OFFERINGS);
  for (const s of [mine, theirs]) {
    const text = JSON.stringify(s);
    assert.ok(!text.includes('falseIds'), 'false offerings are never published');
    assert.ok(!text.includes('secret'), 'no secrets in a snapshot');
    assert.ok(s.offerings.every((o) => !('false' in o) && !('isFalse' in o)));
  }
  assert.equal(theirs.you.id, 'p2');
  assert.equal(hash(mine.offerings), hash(theirs.offerings), 'public parts match');
});

// ---------------------------------------------------------------- review fixes
test('regression: sidestep after the charging calf was struck dead fails cleanly, never throws', () => {
  const g = toR1(ROOM, 5);
  isolate(g);
  waitLog(g, (l) => l.some((e) => e.type === 'charge-started'));
  const a = ofType(g, 'charge-started')[0];
  surgery(g, (cp) => { cp.cnodes[a.creatureId] = cp.engine.players.find((p) => p.id === 'p1').nodeId; });
  assert.equal(send(g, 'p1', 'strike', { targetId: a.creatureId }).ok, true);
  assert.ok(ofType(g, 'charge-cancelled').some((e) => e.id === a.id && e.reason === 'creature-dead'), 'the strike released the charge');
  let r;
  assert.doesNotThrow(() => { r = send(g, a.targetId, 'sidestep'); }); // same millisecond
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'NO_CHARGE');
  tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
  assert.equal(ofType(g, 'damage').filter((e) => e.source === 'calf-charge' && e.t >= a.t && e.playerId === a.targetId).length, 0);
});

test('a throwing dispatch gets an INTERNAL error frame and the LAN server keeps serving', async () => {
  const WebSocket = require('../../host/node_modules/ws');
  const { createDevServer } = require('./server.js');
  const dev = createDevServer({ port: 0, tickMs: 50, haunt: { roomId: ROOM, seed: 1 } });
  const addr = await dev.whenReady;
  const ws = new WebSocket(`ws://127.0.0.1:${addr.port}`);
  const msgs = [];
  ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
  await new Promise((res) => ws.on('open', res));
  ws.send(JSON.stringify({ type: 'join', name: 'x' }));
  const until = async (pred) => { for (let i = 0; i < 100 && !msgs.some(pred); i += 1) await new Promise((r) => setTimeout(r, 20)); return msgs.find(pred); };
  await until((m) => m.type === 'snapshot');
  const real = dev.haunt.dispatch;
  dev.haunt.dispatch = () => { throw new Error('boom'); };
  ws.send(JSON.stringify({ type: 'begin', commandId: 'x1', stopGeneration: 0 }));
  assert.equal((await until((m) => m.type === 'error' && m.code === 'INTERNAL')).code, 'INTERNAL');
  dev.haunt.dispatch = real;
  ws.send(JSON.stringify({ type: 'begin', commandId: 'x2', stopGeneration: 0 }));
  assert.ok(await until((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP'), 'still serving after the throw');
  ws.close();
  await dev.close();
});

test('R3: a dodged series still triggers the 12 s cooldown; charges never run back to back', () => {
  const g = toPhase(ROOM, 11, 'R3');
  const end = g.now + 240000;
  while (g.now < end && !['COMPLETE', 'FAILED'].includes(g.h.getPhase())) {
    tick(g);
    for (const a of g.h.getSnapshot('p1').haunt.attacks) {
      if (a.hitInMs <= CFG.CHARGE_TELEGRAPH_MS - CFG.SIDESTEP_EARLY_MS) send(g, a.targetId, 'sidestep');
    }
  }
  const series = ofType(g, 'charge-started').filter((e) => e.kind === 'minotaur' && e.chain === 1 && e.phase === 'R3');
  assert.ok(series.length >= 2, `need two series to see a gap, saw ${series.length}`);
  for (let i = 1; i < series.length; i += 1) assert.ok(series[i].t - series[i - 1].t >= CFG.CHARGE_SERIES_COOLDOWN_MS, `gap ${series[i].t - series[i - 1].t}`);
  assert.ok(ofType(g, 'damage').filter((e) => e.source === 'minotaur-charge').length === 0, 'every charge was dodged');
});

test('no chain while he is stunned: a LAST_MOMENT dodge ends the series and TR agrees he is stunned', () => {
  const g = toPhase(ROOM, 11, 'R2');
  isolate(g); pin(g, nodeOfP(g, 'p1'));
  waitLog(g, (l) => l.some((e) => e.type === 'charge-started' && e.kind === 'minotaur'));
  const a = ofType(g, 'charge-started').find((e) => e.kind === 'minotaur');
  tick(g, CFG.SIDESTEP_EARLY_MS);
  assert.equal(send(g, a.targetId, 'sidestep').timing, 'LAST_MOMENT');
  assert.equal(g.h.getTribute().minotaurStunnedUntil, g.h.getNow() + CFG.STUMBLE_MS, 'TR stun record matches the brain stun');
  assert.equal(g.h.getSnapshot('p1').haunt.attacks.length, 0);
});

test('Minotaur charges need a straight lane: nobody within MINOTAUR_LANE_HOPS means no charge', () => {
  const g = toPhase(ROOM, 11, 'R2');
  isolate(g);
  pin(g, 'mouth'); // the party is far from the dead-end mouth
  waitLog(g, (l) => l.some((e) => e.type === 'minotaur-pass'));
  tick(g, CFG.CHARGE_TELEGRAPH_MS * 2);
  assert.equal(ofType(g, 'charge-started').filter((e) => e.kind === 'minotaur').length, 0);
});

test('a replayed commandId after checkpoint -> restore does not apply twice', () => {
  const g = toPhase(ROOM, 11, 'R2');
  gather(g, nodeOfP(g, 'p1'));
  const t = g.h.getSnapshot('p1').haunt.creatures.find((c) => c.alive).id;
  const cmd = { type: 'strike', commandId: 'persist-1', stopGeneration: gen(g), targetId: t };
  assert.equal(g.h.dispatch('p1', cmd, g.now).ok, true);
  surgery(g, () => {}); // checkpoint -> restore
  tick(g, CFG.STRIKE_COOLDOWN_MS * 2);
  const again = g.h.dispatch('p1', cmd, g.now);
  assert.equal(again.replayed, true);
  assert.equal(g.h.getTribute().events.filter((e) => e.type === 'tribute-creature-damaged' && e.creatureId === t).length, 1);
  assert.equal(ofType(g, 'creature-struck').filter((e) => e.targetId === t).length, 1);
});
