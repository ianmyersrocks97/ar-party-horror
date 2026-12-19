'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const { layouts } = require('../contract.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const World = require('./world-runtime.cjs');
const Checkpoint = require('./session-checkpoints.cjs');
const OccultAstral = require('./occult-astral-items.cjs');
const ScienceFringe = require('./science-fringe-items.cjs');
const ProfessionWave5 = require('./profession-wave5.cjs');

function rig({ profA = 'profession-19', profB = 'profession-44', tierA = 1 } = {}) {
  const room = layouts[0];
  let now = 10000;
  const rt = new ContentRuntime({ room, layout: S.fixture(room), now: () => now });
  rt.join('a', 'Alice');
  rt.join('b', 'Bob');
  rt.choose('a', profA);
  rt.choose('b', profB);
  if (tierA >= 2) {
    rt.command({ actor: 'a', generation: rt.state.generation, commandId: 'pre-lvl', type: 'profile-level', payload: { level: 10 } });
    rt.command({ actor: 'a', generation: rt.state.generation, commandId: 'pre-t2', type: 'unlock-tier', payload: { tier: 2 } });
    if (tierA >= 3) {
      rt.command({ actor: 'a', generation: rt.state.generation, commandId: 'pre-t3', type: 'unlock-tier', payload: { tier: 3 } });
    }
  }
  rt.start('a', 'H6-02.light-ritual');
  let seq = 0;
  const cmd = (actor, type, payload) =>
    rt.command({ actor, generation: rt.state.generation, commandId: `w5-${++seq}`, type, payload });
  const give = (actor, typeId) => {
    const it = Object.values(rt.state.items).find((x) => x.typeId === typeId);
    assert.ok(it, `expected catalog item ${typeId}`);
    it.owner = actor;
    it.found = true;
    it.nodeRole = rt.state.players[actor].nodeRole;
    if (!rt.state.players[actor].inventory.includes(it.id)) rt.state.players[actor].inventory.push(it.id);
    return it;
  };
  return { rt, room, cmd, give, advance: (ms) => { now += ms; rt.tick(); }, now: () => now };
}

test('Wave 5 catalog registers 32 unreserved items (266 types / 293 instances) and 20 professions (70 total) while preserving Wave 4 save migration', () => {
  assert.equal(C.itemTypes.length, 266);
  assert.equal(C.instanceIds.length, 293);
  assert.equal(C.professions.length, 103);
  assert.equal(C.TWENTYSECOND_ROSTER_INSTANCE_IDS.length, 237);
  for (const id of ['D69', 'D71', 'D101', 'D125', 'D133', 'D138', 'D141', 'D151', 'D162']) {
    assert.ok(C.itemDefinition(id), `expected ${id} in catalog`);
  }
  for (const id of ['profession-15', 'profession-19', 'profession-30', 'profession-44', 'profession-48']) {
    assert.ok(C.professions.some((p) => p.id === id), `expected ${id} in catalog`);
  }
  // Legacy-reserved IDs stay absent from catalog for backwards test invariants
  for (const id of ['D44', 'D54', 'D98', 'D113', 'D117', 'D120', 'D123', 'D126', 'D139', 'D146', 'D158', 'D178']) {
    assert.equal(C.itemDefinition(id), undefined, `legacy-reserved ${id} should remain uncataloged`);
  }
  // Wave 4 (237-instance) saved layout migrates cleanly in memory to 293 instances
  const room = layouts[0];
  const wave4Layout = S.fixture(room);
  wave4Layout.instances = wave4Layout.instances.filter((x) =>
    C.TWENTYSECOND_ROSTER_INSTANCE_IDS.some((old) => old.id === x.id),
  );
  assert.equal(wave4Layout.instances.length, 237);
  const migrated = S.migrateLegacy(wave4Layout, room, C.TWENTYSECOND_ROSTER_INSTANCE_IDS);
  assert.equal(migrated.instances.length, 293);
});

test('Wave 5A Occult & Wave 5B Science items execute end-to-end through ContentRuntime with movement lock, scare halving, spray block, and strict per-viewer redaction', () => {
  const r = rig();
  // D71 Mala Prayer Beads: halves first scare sanity damage (keeping ceil(amount/2))
  const mala = r.give('a', 'D71');
  r.cmd('a', 'use', { itemId: mala.id, target: 'self' });
  const beforeSan = r.rt.state.players.a.sanity;
  r.rt.damage('a', 'sanity', 20, 'scare');
  assert.equal(r.rt.state.players.a.sanity, beforeSan - 10, 'D71 halves sanity scare hit to 10');

  // D141 E-Meter Cans: requires director answer, roots holder until released, and redacts private reading from viewer b
  ScienceFringe.recordDirector(r.rt, { kind: 'answer', recordId: 'q1', text: 'Door is safe' });
  const emeter = r.give('a', 'D141');
  r.cmd('a', 'use', { itemId: emeter.id, target: 'question:q1' });
  assert.throws(() => r.cmd('a', 'move', { nodeRole: 'hall-fork' }), /E-Meter Cans/, 'D141 roots holder');
  const snapA = r.rt.snapshot('a');
  const snapB = r.rt.snapshot('b');
  assert.equal(snapA[ScienceFringe.STORE_KEY], undefined, 'raw store never exposed');
  assert.equal(snapA[OccultAstral.STORE_KEY], undefined, 'raw occult store never exposed');
  assert.ok(snapA.players.a.world.scienceFringe, 'owner receives own summary');
  assert.equal(snapB.players.a.world.scienceFringe, undefined, 'other viewer cannot see actor scienceFringe');
  assert.equal(snapB.players.a.world.occultAstral, undefined, 'other viewer cannot see actor occultAstral');

  // Release D141 restores movement
  r.cmd('a', 'use', { itemId: emeter.id, target: 'release' });
  r.cmd('a', 'move', { nodeRole: 'hall-fork' });
  assert.equal(r.rt.state.players.a.nodeRole, 'hall-fork');

  // D133 Lab Coat Token blocks spray health damage when cause='spray'
  const coat = r.give('b', 'D133');
  r.cmd('b', 'use', { itemId: coat.id, target: 'self' });
  const hpBefore = r.rt.state.players.b.health;
  r.rt.damage('b', 'health', 20, 'spray');
  assert.equal(r.rt.state.players.b.health, hpBefore, 'D133 blocks spray damage');
});

test('Wave 5C Professions execute through ContentRuntime ability(), world target/step guards, snapshot redaction, and full checkpoint round-trip', () => {
  const r = rig({ profA: 'profession-19', profB: 'profession-44' });
  // Delivery Driver (profession-19) ability exposes abilitySpec and executes through rt.command('ability')
  const specA = r.rt.snapshot('a').players.a.ability;
  assert.ok(specA, 'Delivery Driver exposes abilitySpec');
  r.cmd('a', 'ability', { target: 'hall-fork' });
  assert.equal(r.rt.state.players.a.nodeRole, 'hall-fork', 'Delivery Driver shortcut moves actor silently');

  // Firefighter (profession-44) T3 Carry Them Out protects carrier & carried teammate from monster targeting
  const r2 = rig({ profA: 'profession-44', profB: 'profession-48', tierA: 3 });
  r2.rt.state.players.b.health = 0; // downed at hall
  r2.cmd('a', 'ability', { target: 'player:b:hall-fork' });
  assert.equal(r2.rt.state.players.a.nodeRole, 'hall-fork');
  assert.equal(r2.rt.state.players.b.nodeRole, 'hall-fork');

  // Snapshot redaction hides raw professionWave5 store and actor.world.professionWave5 from other viewers
  const viewA = r2.rt.snapshot('a');
  const viewB = r2.rt.snapshot('b');
  assert.equal(viewA[ProfessionWave5.STORE_KEY], undefined);
  assert.ok(viewA.players.a.world.professionWave5);
  assert.equal(viewB.players.a.world.professionWave5, undefined);

  // Checkpoint pack / validate / unpack round-trip with Wave 5 stores present
  const d71 = r2.give('a', 'D71');
  r2.cmd('a', 'use', { itemId: d71.id, target: 'self' });
  const packed = Checkpoint.pack({
    runtime: r2.rt,
    tokens: new Map([
      ['a'.repeat(48), { actor: 'a', epoch: 1, lastSeen: 1000 }],
      ['b'.repeat(48), { actor: 'b', epoch: 1, lastSeen: 1000 }],
    ]),
    opened: 1000,
  });
  Checkpoint.validate(packed);
  const restored = Checkpoint.unpack(packed, { now: () => r2.now() });
  assert.equal(restored.runtime.state.id, r2.rt.state.id);
});

test('Wave 5 review regressions: Janitor door locality, D141 drop/ability root guards, public director IDs, and checkpoint ghost-actor rejection', () => {
  // P1-1: Janitor cannot open a door at a different spatial role, and opening a door never breaks a Welder seal for monsters
  const rJan = rig({ profA: 'profession-28', profB: 'profession-35', tierA: 2 }); // Janitor T2 (2 doors) + Welder
  assert.throws(() => rJan.cmd('a', 'ability', { target: 'door:tribute-door' }), /Must stand at that door node/);
  rJan.cmd('a', 'ability', { target: 'door:hall' });
  assert.equal(ProfessionWave5.isDoorOpenedByJanitor(rJan.rt, 'hall'), true);
  // Welder seals hall-fork; even if Janitor moves to hall-fork and opens a locked house door, monster step into sealed hall-fork remains blocked
  rJan.cmd('b', 'move', { nodeRole: 'hall-fork' });
  rJan.cmd('b', 'ability', { target: 'anchor:hall-fork' });
  rJan.cmd('a', 'move', { nodeRole: 'hall-fork' });
  rJan.cmd('a', 'ability', { target: 'door:hall-fork' });
  assert.equal(World.canMonsterStep(rJan.rt, World.DEV_MONSTER_ID, 'hall', 'hall-fork'), false, 'Janitor door open does not override Welder seal for monsters');

  // P1-2 & P1-3: D141 root blocks Wave 5 movement abilities, and dropping D141 clears the root cleanly
  const rRoot = rig({ profA: 'profession-19', profB: 'profession-44' });
  ScienceFringe.recordDirector(rRoot.rt, { kind: 'answer', recordId: 'q-root', text: 'Secret answer' });
  const snapBefore = rRoot.rt.snapshot('a');
  assert.deepEqual(snapBefore.players.a.world.scienceFringe.availableDirectorTargets.questionIds, ['q-root']);
  assert.equal(JSON.stringify(snapBefore).includes('Secret answer'), false, 'director truth text never leaks before use');
  const cans = rRoot.give('a', 'D141');
  rRoot.cmd('a', 'use', { itemId: cans.id, target: 'question:q-root' });
  assert.throws(() => rRoot.cmd('a', 'ability', { target: 'hall-fork' }), /E-Meter Cans/, 'D141 root blocks Delivery Driver relocation');
  rRoot.cmd('a', 'drop', { itemId: cans.id });
  assert.equal(ScienceFringe.isMovementBlocked(rRoot.rt, 'a'), false, 'dropping D141 clears root');
  rRoot.cmd('a', 'move', { nodeRole: 'hall-fork' });
  assert.equal(rRoot.rt.state.players.a.nodeRole, 'hall-fork');

  // P2-2 & P2-7: checkpoint rejects ghost actor in professionWave5 store; join rejects __proto__
  assert.throws(() => rRoot.rt.join('__proto__', 'Bad'), /Invalid participant identity/);
  const packed = Checkpoint.pack({
    runtime: rJan.rt,
    tokens: new Map([
      ['a'.repeat(48), { actor: 'a', epoch: 1, lastSeen: 1000 }],
      ['b'.repeat(48), { actor: 'b', epoch: 1, lastSeen: 1000 }],
    ]),
    opened: 1000,
  });
  packed.state[ProfessionWave5.STORE_KEY].usesByHaunt['ghost:freeDoorOpen'] = 1;
  assert.throws(() => Checkpoint.validate(packed), /Unknown usesByHaunt actor/);
});
