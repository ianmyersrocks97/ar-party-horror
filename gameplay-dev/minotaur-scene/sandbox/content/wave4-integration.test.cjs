'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const World = require('./world-runtime.cjs');
const { layouts } = require('../contract.cjs');

function rig(players = [['p1', 'profession-1'], ['p2', 'profession-1']], scenario = 'H6-02.light-ritual') {
  let now = 10000;
  let seq = 0;
  const room = layouts[0];
  const rt = new ContentRuntime({ room, layout: S.fixture(room), now: () => now, id: () => `w4i-${++seq}` });
  for (const [id, cls, level, tier] of players) {
    rt.join(id);
    rt.choose(id, cls);
    if (level) rt.command({ actor: id, commandId: `lvl-${id}`, generation: rt.state.generation, type: 'profile-level', payload: { level } });
    if (tier) {
      for (let t = 2; t <= tier; t++) {
        rt.command({ actor: id, commandId: `t-${id}-${t}`, generation: rt.state.generation, type: 'unlock-tier', payload: { tier: t } });
      }
    }
  }
  rt.start(players[0][0], scenario);
  return { rt, advance: ms => { now += ms; rt.tick(); }, now: () => now };
}

function giveItem(rt, actorId, typeId) {
  const item = Object.values(rt.state.items).find(it => it.typeId === typeId);
  assert.ok(item, `Missing item ${typeId}`);
  item.nodeRole = rt.state.players[actorId].nodeRole;
  item.owner = null;
  rt.acquire(actorId, item.id);
  return item.id;
}

test('Wave 4C abilities are exposed via abilitySpec and executable via ContentRuntime.ability/command (P0-1)', () => {
  const { rt, advance } = rig([
    ['welder', 'profession-35', 10, 3],
    ['soldier', 'profession-93', 10, 3],
    ['judge', 'profession-60', 10, 3],
    ['actor', 'profession-82', 10, 2],
  ]);

  const snap = rt.snapshot('welder');
  assert.equal(snap.players.welder.ability.id, 'sealDoor');
  assert.equal(snap.players.soldier.ability.id, 'holdBarricade');
  assert.equal(snap.players.judge.ability.id, 'gavelStun');
  assert.equal(snap.players.actor.ability.id, 'methodActing');

  // Welder seals hall via rt.ability -> blocks monster crossing onto hall and lights room at T3
  rt.ability('welder', 'anchor:hall');
  assert.ok(rt.snapshot('welder').players.welder.world.litAnchors.includes('hall'));

  // Soldier places barricade at spine -> monster crossing onto spine is blocked and breaks barricade with retaliation
  rt.move('soldier', 'hall-fork');
  rt.move('soldier', 'spine');
  rt.ability('soldier', 'anchor:spine');
  assert.equal(rt.snapshot('soldier').players.soldier.world.professionWave4.activeBarricades.length, 1);
  // Move monster to mouth -> attempt cross to spine -> blocked + barricade broken
  World.stimulus(rt, 'soldier', 'monster-fixture', {
    monsterId: 'dev-haunt', kind: 'normal', species: 'minotaur',
    nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine',
  });
  const blocked = World.stimulus(rt, 'soldier', 'monster-cross', {
    monsterId: 'dev-haunt', anchorId: 'spine', nodeRole: 'spine',
  });
  assert.equal(blocked.crossed, false);
  assert.equal(blocked.reason, 'profession-wave4');
  assert.ok(rt.state.events.some(e => e.type === 'wave4-barricade-retaliation' && e.damage === 10));

  // Judge stuns monster via rt.command -> blocks canTarget and on expiry respects World.canMonsterStep
  rt.move('judge', 'hall-fork');
  rt.move('judge', 'spine');
  rt.move('judge', 'mouth');
  rt.command({
    actor: 'judge', commandId: 'judge-stun-1', generation: rt.state.generation,
    type: 'ability', payload: { target: 'monster:dev-haunt' },
  });
  assert.equal(World.canTarget(rt, 'dev-haunt', 'judge'), false);

  // Place a D173 repel ward on spine so Judge stun-end displacement must NOT illegally enter spine
  const d173 = giveItem(rt, 'soldier', 'D173');
  rt.use('soldier', d173, 'anchor:spine');
  advance(10500);
  // Only neighbor of mouth is spine, which is warded -> monster must stay at mouth rather than bypassing ward!
  assert.equal(rt.state.monsters['dev-haunt'].nodeRole, 'mouth');

  // Actor T2 methodActing keeps objective hold uninterruptible on damage
  rt.move('actor', 'hall-fork');
  rt.move('actor', 'spine');
  rt.move('actor', 'mouth');
  rt.begin('actor', 'vent', { holdId: 'h-actor', seq: 1 });
  rt.ability('actor', 'self');
  rt.damage('actor', 'health', 20);
  assert.ok(rt.state.objective.holds.actor, 'Actor T2 hold must remain active after damage while ignored');
});

test('per-player publicSnapshot strips private ritual/mystic/wave4/relic intel from other viewers and filters Podcaster reveal events (P1-2)', () => {
  const { rt } = rig([['p1', 'profession-77', 10, 3], ['p2', 'profession-1']]);
  const d45 = giveItem(rt, 'p1', 'D45');
  const d79 = giveItem(rt, 'p1', 'D79');
  rt.use('p1', d45, 'self');
  rt.use('p1', d79, 'self');
  rt.drop('p1', d45);
  const d103 = giveItem(rt, 'p1', 'D103');
  rt.use('p1', d103, 'self');
  rt.damage('p1', 'sanity', 20, 'whisper');

  const p1View = rt.snapshot('p1');
  const p2View = rt.snapshot('p2');

  // Owner sees their private world intel and Podcaster reveal event
  assert.ok(p1View.players.p1.world.ritualBlessing);
  assert.ok(p1View.players.p1.world.mysticCharm);
  assert.ok(p1View.players.p1.world.professionWave4);
  assert.ok(p1View.events.some(e => e.type === 'wave4-podcaster-node-reveal'));

  // Non-viewer MUST NOT see owner's private world sub-objects or Podcaster reveal event
  assert.equal(p2View.players.p1.world.ritualBlessing, undefined);
  assert.equal(p2View.players.p1.world.mysticCharm, undefined);
  assert.equal(p2View.players.p1.world.professionWave4, undefined);
  assert.equal(p2View.players.p1.world.relicCounter, undefined);
  assert.equal(p2View.events.some(e => e.type === 'wave4-podcaster-node-reveal'), false);
});

test('Ritual persistent effects block fake-view/fake-noise/garbled messages, D57 respects movement locks, and Mailman marks departed rooms only (P1-3, P2)', () => {
  const { rt } = rig([['p1', 'profession-1'], ['p2', 'profession-18', 10, 3]]);

  // Non-Mailman move does not allocate professionWave4 store
  rt.move('p1', 'hall-fork');
  assert.equal(rt.state.professionWave4, undefined);

  // Mailman first arrival at hall-fork has NO speedup; returning to hall (departed room) gets 0.7x speedup
  rt.move('p2', 'hall-fork');
  assert.equal(rt.individualHoldDuration('p2', 3000), 3000, 'first arrival must not trigger revisit speedup');
  rt.move('p2', 'hall');
  assert.equal(rt.individualHoldDuration('p2', 3000), 2100, 'revisiting departed room triggers T3 0.7x speedup');

  // D38 Khanda Emblem blocks subsequent fake-view and fake-cue at actor anchor
  const d38 = giveItem(rt, 'p1', 'D38');
  rt.use('p1', d38, 'anchor:hall-fork');
  const fv = World.stimulus(rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'fake-view', durationMs: 10000 });
  assert.equal(fv.applied, false);
  const fc = World.stimulus(rt, 'p1', 'fake-cue', { kind: 'fake-noise', anchorId: 'hall-fork' });
  assert.equal(fc.blocked, true);

  // D57 refuses to push while actor is movement-blocked (D239 Floor Nap)
  const d239 = giveItem(rt, 'p1', 'D239');
  const d57 = giveItem(rt, 'p1', 'D57');
  rt.use('p1', d239, 'self');
  assert.throws(() => rt.use('p1', d57, 'anchor:hall'), /movement is blocked/i);

  // Checkpoints round-trip cleanly with Wave 4A + 4C active
  const tokens = new Map(Object.keys(rt.state.players).map((id, i) => [String(i + 1).padStart(48, 'a'), { actor: id, epoch: 1 }]));
  const entry = { runtime: rt, opened: 1000, tokens };
  const packed = Checkpoints.pack(entry);
  const restored = Checkpoints.unpack(packed, { now: () => 10000 });
  assert.equal(restored.runtime.state.id, rt.state.id);
});
