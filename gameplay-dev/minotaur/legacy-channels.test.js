'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MAX_SEEN } = require('./engine.js');
const campaign = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const minotaur = require('./haunt.js');
const queen = require('./queen-haunt.js');
const dracula = require('./dracula-haunt.js');
const talos = require('./talos-haunt.js');
const drowned = require('./drowned-haunt.js');
const wolf = require('./werewolf-haunt.js');
const clown = require('./clown-haunt.js');
const fairy = require('./fairy-haunt.js');
const troll = require('./troll-haunt.js');

const scenarios = [
  { engine: minotaur, begin: 'deliver', finish: 'finishDelivery', node: 'tribute-door', fields: { offeringId: 'off-01' } },
  { engine: minotaur, begin: 'layThread', node: minotaur.EXIT_NODE, timer: minotaur.THREAD_LAY_MS },
  { engine: queen, begin: 'beginSeal', finish: 'finishSeal', node: queen.VENT_NODE, item: 'holy-water' },
  { engine: queen, begin: 'thawTouch', node: queen.VENT_NODE, fields: { targetId: 'p4' }, timer: queen.THAW_TOUCH_MS },
  { engine: dracula, begin: 'placeGarlic', finish: 'finishGarlic', node: dracula.WARD_NODES[0], item: 'garlic-1' },
  { engine: dracula, begin: 'beginCrucifixHold', finish: 'finishCrucifixHold', node: dracula.MIRROR_NODE, item: 'crucifix' },
  { engine: talos, begin: 'beginDefuse', finish: 'finishDefuse', node: talos.DEFUSE_NODE, item: 'defuse-kit' },
  { engine: drowned, begin: 'beginSalt', finish: 'finishSalt', node: drowned.SALT_NODE, item: 'sea-salt' },
  { engine: drowned, begin: 'beginPour', finish: 'finishPour', node: drowned.POUR_NODE, item: 'blessing-flask' },
  { engine: drowned, begin: 'beginPlace', finish: 'finishPlace', node: drowned.PLACE_NODE, item: 'drowned-relic' },
  { engine: wolf, begin: 'beginRestraint', finish: 'finishRestraint', node: wolf.RESTRAINT_NODE },
  { engine: clown, begin: 'beginClownStrike', finish: 'finishClownStrike', node: clown.STRIKE_NODE },
  { engine: fairy, begin: 'beginFairyWard', node: fairy.WARD_NODE },
  { engine: fairy, begin: 'beginFairyBanish', finish: 'finishFairyBanish', node: fairy.BANISH_NODE },
];

function accepted(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
}

// Restore just the prerequisites. Every competing action and heartbeat goes through dispatch.
function fixture({ engine, begin, node, item, fields }, { anotherDown = false } = {}) {
  let now = 1000;
  let seq = 0;
  const h = engine.createHaunt({ roomId: 'minotaur-room-a', seed: 42, matchNonce: 7, startAt: now });
  for (const id of ['p1', 'p2', 'p3', 'p4']) h.addPlayer({ id, name: id });
  function cmd(id, type, args) {
    return h.dispatch(id, { type, commandId: 'channel-' + ++seq, stopGeneration: 0, ...args }, now);
  }
  accepted(cmd('p1', 'begin'));
  const cp = h.checkpoint();
  const round = begin === 'placeGarlic' ? 'R1' : 'R3';
  while (cp.camp.phase !== round) {
    const reporter = campaign.createPhaseReporter(cp.camp.definitionId, cp.camp.phase, () => true);
    cp.camp = campaign.reportPhaseOutcome(cp.camp, reporter, {}, now);
    if (cp.camp.phase.startsWith('BREATHER')) {
      cp.camp = campaign.advanceBreather(cp.camp, { actorId: 'p1', now });
    }
  }
  // Prevent unrelated creature damage or webbing during the timing checks.
  cp.brain.nodeId = engine === troll ? 'mouth' : 'corner-a';
  cp.brain.nextStepAt = cp.vt + 60000;
  for (const key of ['nextQueenWebAt', 'nextGhostSurgeAt', 'nextTalosShockAt', 'nextThrowAt',
    'nextWerewolfLungeAt', 'nextQueenLureAt', 'chargeReadyAt', 'nextTrollClubAt']) {
    if (key in cp) cp[key] = cp.vt + 60000;
  }
  for (const p of (cp.engine || cp).players) p.nodeId = node;
  const player = (id) => cp.players.find((p) => p.id === id);
  Object.assign(player('p2'), { hp: 0, downed: true });
  if (anotherDown) Object.assign(player('p4'), { hp: 0, downed: true });
  const carry = (it) => Object.assign(it, { state: 'CARRIED', carriedBy: 'p1', nodeId: null });
  if (item) carry(cp.items.find((it) => it.id === item));
  if (begin === 'deliver') {
    carry(cp.engine.offerings.find((it) => it.id === fields.offeringId));
    cp.engine.players.find((p) => p.id === 'p1').carryingOfferingId = fields.offeringId;
  }
  if (begin === 'layThread') Object.assign(cp.thread, { carriedBy: 'p1', nodeId: null });
  if (begin === 'thawTouch') Object.assign(player('p4'), { webbed: true, webbedAt: cp.vt });
  if (engine === talos || engine === clown) cp.boss.suppressedUntil = cp.vt + 10000;
  if (engine === wolf) Object.assign(cp.boss, { silverStunUntil: cp.vt + 12000, calmUntil: cp.vt + 12000 });
  if (engine === fairy) Object.assign(cp.boss, { changelingExposed: true, trueNameSpoken: true });
  if (begin === 'beginPour' || begin === 'beginPlace') Object.assign(cp.flood, { salted: true, saltedBy: 'p3' });
  if (begin === 'beginPlace') Object.assign(cp.flood, { poured: true, pouredBy: 'p4' });
  if (begin === 'blessStone') Object.assign(player('p4'), { stone: true, stoneAt: cp.vt });
  if (begin === 'beginTrollCrossing' || begin === 'beginTrollWard') {
    for (const part of cp.riddle.parts) part.status = 'SOLVED';
    cp.boss.circuitPowered = true;
  }
  h.restore(cp);
  return {
    h, cmd,
    objective: () => cmd('p1', begin, item ? { itemId: item, ...fields } : fields),
    revive: (id = 'p1', targetId = 'p2') => cmd(id, 'revive', { targetId }),
    advance: (ms) => { now += ms; h.advanceTo(now); },
  };
}

function channels(g) {
  const cp = g.h.checkpoint();
  const active = [...(cp.holds || cp.engine.channels), ...cp.revives, ...(cp.thaws || [])];
  if (cp.thread?.channel) active.push(cp.thread.channel);
  return active;
}

function blocked(g, attempt) {
  const before = channels(g);
  assert.equal(before.length, 1);
  const result = attempt();
  assert.equal(result.ok, false, 'second timed action was accepted ' + JSON.stringify(result));
  assert.ok(result.error?.code);
  assert.deepEqual(channels(g), before, 'the original action must stay intact');
}

function expired(g, channelId, finish) {
  assert.deepEqual(channels(g), []);
  for (const type of ['holdAck', finish].filter(Boolean)) {
    const result = g.cmd('p1', type, { channelId });
    // Minotaur uses an explicit negative acknowledgement for a missing channel.
    if (result.ok) assert.equal(result.acked, false);
    else assert.equal(result.error.code, 'NO_ACTIVE_HOLD');
  }
  assert.deepEqual(channels(g), []);
}

for (const entry of scenarios) {
  const { begin, finish, engine, timer } = entry;
  test(begin + ' blocks a revive on the same actor and allows a teammate to revive', () => {
    const g = fixture(entry);
    accepted(g.objective());
    blocked(g, g.revive);
    accepted(g.revive('p3'));
    assert.equal(channels(g).length, 2);
    g.advance(3000);
    assert.equal(g.h.getSnapshot('p2').you.downed, false);
  });

  test('revive blocks ' + begin + ' on the same actor until released', () => {
    const g = fixture(entry);
    accepted(g.revive());
    blocked(g, g.objective);
    accepted(g.cmd('p1', 'cancelRevive'));
    accepted(g.objective());
  });

  if (timer) {
    test(begin + ' uses a single start command and frees the actor when the timer completes', () => {
      const g = fixture(entry);
      accepted(g.objective());
      g.advance(timer - 1);
      assert.equal(channels(g).length, 1);
      g.advance(1);
      assert.deepEqual(channels(g), []);
      if (engine === minotaur) assert.equal(g.h.checkpoint().thread.laid, true);
      else assert.equal(g.h.getSnapshot('p4').you.webbed, false);
      accepted(g.revive());
    });
    continue;
  }

  test(begin + ' expires exactly at both initial and renewed deadlines and rejects stale IDs', () => {
    const g = fixture(entry);
    const lease = engine === minotaur ? 1000 : engine.HOLD_LEASE_MS;
    const first = accepted(g.objective());
    assert.equal(first.leaseExpiresAt, g.h.getNow() + lease);
    g.advance(lease - 1);
    assert.equal(channels(g)[0].id, first.channelId);
    g.advance(1);
    expired(g, first.channelId, finish);
    const next = accepted(g.objective());
    assert.notEqual(next.channelId, first.channelId);
    g.advance(400);
    const before = channels(g);
    for (const type of ['holdAck', finish, 'cancel'].filter(Boolean)) {
      const result = g.cmd('p1', type, { channelId: first.channelId });
      assert.equal(result.error?.code, 'STALE_CHANNEL', type + ' ' + JSON.stringify(result));
    }
    assert.deepEqual(channels(g), before);
    accepted(g.cmd('p1', 'holdAck', { channelId: next.channelId }));
    assert.equal(channels(g)[0].leaseExpiresAt, g.h.getNow() + lease);
    g.advance(lease - 1);
    assert.equal(channels(g)[0]?.id, next.channelId, JSON.stringify(g.h.getRecentLog(5)));
    g.advance(1);
    expired(g, next.channelId, finish);
    accepted(g.revive());
  });

  test(begin + ' cannot renew an active lease without its channel ID', () => {
    const g = fixture(entry);
    accepted(g.objective());
    g.advance(400);
    const before = channels(g);
    const result = g.cmd('p1', 'holdAck');
    assert.equal(result.error?.code, 'STALE_CHANNEL', JSON.stringify(result));
    assert.deepEqual(channels(g), before);
  });

  if (!finish) continue;
  test(finish + ' requires its channel ID even after a fully credited hold', () => {
    const g = fixture(entry);
    const { channelId, completeAt } = accepted(g.objective());
    const active = [['p1', channelId]];
    if (engine === wolf) active.push(['p3', accepted(g.cmd('p3', 'beginRestraint')).channelId]);
    if (engine === fairy) {
      accepted(g.cmd('p3', 'move', { toNodeId: fairy.WARD_NODE }));
      active.push(['p3', accepted(g.cmd('p3', 'beginFairyWard')).channelId]);
    }
    while (g.h.getNow() + 400 < completeAt) {
      g.advance(400);
      for (const [id, token] of active) accepted(g.cmd(id, 'holdAck', { channelId: token }));
    }
    g.advance(completeAt - g.h.getNow());
    const before = channels(g);
    const result = g.cmd('p1', finish);
    assert.equal(result.error?.code, 'STALE_CHANNEL', JSON.stringify(result));
    assert.deepEqual(channels(g), before);
    accepted(g.cmd('p1', finish, { channelId }));
    assert.deepEqual(channels(g), []);
  });
}

const replayScenarios = [
  ...scenarios.filter(({ engine, timer }) => !timer && engine !== fairy),
  { engine: troll, begin: 'blessStone', node: troll.RIDDLE_NODE, item: 'bless-stone-01', fields: { targetId: 'p4' } },
  { engine: troll, begin: 'beginTrollCircuit', node: troll.CIRCUIT_NODE },
  { engine: troll, begin: 'beginTrollCrossing', node: troll.BRIDGE_NODE },
  { engine: troll, begin: 'beginTrollWard', node: troll.WARD_NODE },
];

for (const entry of replayScenarios) {
  test(entry.begin + ' replays the original heartbeat after cache eviction and checkpoint restore', () => {
    const g = fixture(entry);
    const { channelId } = accepted(g.objective());
    // Make the Werewolf's returned overlap time change between acknowledgements.
    const partner = entry.engine === wolf ? accepted(g.cmd('p4', 'beginRestraint')) : null;
    const pulse = (commandId) => g.cmd('p1', 'holdAck', { commandId, channelId });
    g.advance(100);
    const first = accepted(pulse('pulse-a'));
    g.advance(100);
    const second = accepted(pulse('pulse-b'));
    if (partner) accepted(g.cmd('p4', 'holdAck', { channelId: partner.channelId }));
    assert.ok(first.leaseExpiresAt < second.leaseExpiresAt);
    const lastAckAt = g.h.getNow();
    g.advance(100);
    const beforeEviction = g.h.checkpoint();
    for (const viewer of [null, 'p1', 'p3']) {
      const snapshot = JSON.stringify(g.h.getSnapshot(viewer));
      assert.doesNotMatch(snapshot, /"renewals"|"pulse-[ab]"/, 'renewal records stay in the save only');
    }
    for (let i = 0; i < MAX_SEEN + 1; i++) {
      assert.equal(accepted(g.cmd('p3', 'cancel', { channelId: 'unused' })).cancelled, false);
    }
    const afterEviction = g.h.checkpoint();

    // Save both checkpoints before replaying anything, so a retry cannot repopulate
    // the command cache and hide a missing record in the restored channel.
    for (const saved of [null, beforeEviction, afterEviction]) {
      if (saved) g.h.restore(saved);
      const before = channels(g);
      const hold = before.find((ch) => ch.id === channelId);
      assert.equal(hold.holdAcknowledgedAt, lastAckAt);
      assert.equal(hold.leaseExpiresAt, second.leaseExpiresAt);
      assert.deepEqual(pulse('pulse-a'), { ...first, replayed: true });
      assert.deepEqual(pulse('pulse-b'), { ...second, replayed: true });
      assert.deepEqual(channels(g), before, 'neither replay changes the live hold');
    }
    g.advance(second.leaseExpiresAt - g.h.getNow() - 1);
    assert.ok(channels(g).some((ch) => ch.id === channelId));
    g.advance(1);
    assert.deepEqual(channels(g), []);
  });
}

// Older saves stored accepted acknowledgements in the bounded command
// cache only. Minotaur persisted no engine-level replies before this change.
for (const entry of replayScenarios.filter(({ engine }) => engine !== minotaur)) {
  test(entry.begin + ' imports only its own accepted heartbeat from an older checkpoint', () => {
    const g = fixture(entry);
    const { channelId } = accepted(g.objective());
    g.advance(100);
    const pulse = { channelId, commandId: 'old-pulse' };
    const first = accepted(g.cmd('p1', 'holdAck', pulse));
    const old = g.h.checkpoint();
    for (const hold of old.holds) delete hold.renewals;
    old.seen.push(['p3:other-actor', first], ['p1:other-hold', { ...first, channelId: 'expired' }]);
    g.h.restore(JSON.stringify(old));
    const restored = channels(g).find((hold) => hold.id === channelId);
    assert.deepEqual(restored.renewals, [['old-pulse', first]]);
    for (let i = 0; i <= MAX_SEEN; i++) accepted(g.cmd('p3', 'cancel', { channelId: 'unused' }));
    g.advance(200);
    assert.deepEqual(g.cmd('p1', 'holdAck', pulse), { ...first, replayed: true });
    assert.deepEqual(channels(g).find((hold) => hold.id === channelId), restored);
  });
}

for (const engine of new Set(scenarios.map((s) => s.engine))) {
  test((engine.SCENARIO_ID || 'Minotaur') + ' lets several actors revive one target, but one actor only one target', () => {
    const g = fixture(scenarios.find((s) => s.engine === engine), { anotherDown: true });
    accepted(g.revive());
    blocked(g, () => g.revive('p1', 'p4'));
    accepted(g.revive('p3', 'p2'));
    g.advance(3000);
    assert.equal(g.h.getSnapshot('p2').you.downed, false);
    assert.equal(g.h.getSnapshot('p4').you.downed, true);
    accepted(g.revive('p3', 'p4')); // the finished rescue left p3 free
    g.advance(3000);
    assert.equal(g.h.getSnapshot('p4').you.downed, false);
  });
}
