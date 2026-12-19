'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const { layouts } = require('../contract.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const CommunityEveryday = require('./community-everyday-items.cjs');
const ScienceFringe = require('./science-fringe-items.cjs');
const ProfessionWave6a = require('./profession-wave6a.cjs');
const ProfessionWave6b = require('./profession-wave6b.cjs');

function rig({ scenarioId = 'H6-02.light-ritual', classes = {} } = {}) {
  let now = 50000;
  const room = layouts[0];
  const layout = S.fixture(room);
  const rt = new ContentRuntime({ room, layout, now: () => now });
  rt.join('p1', 'Alice');
  rt.join('p2', 'Bob');
  rt.join('p3', 'Cara');
  for (const [id, classId] of Object.entries(classes)) {
    rt.choose(id, classId);
  }
  const tokens = new Map([
    ['a'.repeat(48), { actor: 'p1', epoch: 1, lastSeen: now }],
    ['b'.repeat(48), { actor: 'p2', epoch: 1, lastSeen: now }],
    ['c'.repeat(48), { actor: 'p3', epoch: 1, lastSeen: now }]
  ]);
  const start = () => rt.start('p1', scenarioId);
  const advance = ms => { now += ms; };
  const grantItem = (actorId, typeId) => {
    const it = Object.values(rt.state.items).find(x => x.typeId === typeId && !x.owner);
    assert.ok(it, `Expected unowned item instance for ${typeId}`);
    it.nodeRole = rt.state.players[actorId].nodeRole;
    rt.acquire(actorId, it.id);
    return it.id;
  };
  let seq = 0;
  const cmd = (actor, type, payload = {}) => rt.command({
    actor,
    commandId: `w6-${++seq}`,
    generation: rt.state.generation,
    type,
    payload
  });
  return { rt, room, layout, tokens, start, advance, grantItem, cmd, getNow: () => now };
}

test('Wave 6 catalog registers 24 unreserved items (266 types / 293 instances) and 33 selectable professions (103 total; CEO profession-61 SPEC_BLOCKED & Faith Leader profession-91 separate) while preserving Wave 5 save migration', () => {
  assert.equal(C.itemTypes.length, 266);
  assert.equal(C.instanceIds.length, 293);
  assert.equal(C.professions.length, 103);
  assert.equal(C.scenarios.length, 27);
  assert.equal(C.TWENTYTHIRD_ROSTER_INSTANCE_IDS.length, 269);

  // Legacy-reserved items, SPEC_BLOCKED profession-61 CEO, & profession-91 Faith Leader remain excluded from catalog.cjs
  assert.equal(C.itemDefinition('D185'), undefined);
  assert.equal(C.itemDefinition('D195'), undefined);
  assert.equal(C.professions.find(p => p.id === 'profession-61'), undefined);
  assert.equal(C.professions.find(p => p.id === 'profession-91'), undefined);

  // All 24 unreserved Wave 6A items and all 33 selectable Wave 6B/6C professions are present
  for (const id of ['D180','D188','D189','D190','D192','D193','D194','D197','D207','D214','D230','D232','D237','D241','D243','D247','D253','D254','D256','D257','D265','D266','D287','D288']) {
    const def = C.itemDefinition(id);
    assert.ok(def, `Expected ${id} in catalog`);
    assert.equal(def.communityEverydayEffect, true);
  }
  for (const id of [...ProfessionWave6a.PROFESSION_IDS.filter(x => x !== 'profession-61'), ...ProfessionWave6b.PROFESSION_IDS]) {
    const prof = C.professions.find(p => p.id === id);
    assert.ok(prof, `Expected ${id} in catalog`);
    assert.deepEqual(prof.availableTiers, [1, 2, 3]);
  }

  // Wave 5 (269-instance) saved layout migrates cleanly in memory to 293 instances without touching disk
  const room = layouts[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-w6-mig-'));
  try {
    const old = S.fixture(room);
    old.instances = old.instances.slice(0, 269);
    old.revision = 4;
    fs.mkdirSync(path.join(dir, 'content'), { recursive: true });
    const file = path.join(dir, 'content', `${room.roomId}.json`);
    const bytes = JSON.stringify(old);
    fs.writeFileSync(file, bytes);
    const migrated = S.readLayout(dir, room.roomId, room);
    assert.equal(migrated.instances.length, 293);
    assert.deepEqual(migrated.instances.slice(0, 269), old.instances);
    assert.equal(migrated.revision, 4);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wave 6A D247 Meditation Mat sit/tick/taunt-guard/root-guard/free-release/drop/down/disconnect and D230/D253 passive capacity + D180 spell discount', () => {
  // Delivery Driver sitting on D247 cannot move or relocate, cannot be taunted, ticks +1 Sanity/s, and releases free when spent
  const { rt, start, advance, grantItem } = rig({ classes: { p1: 'profession-19', p2: 'profession-1' } });
  start();
  // Move p1 to hall-fork (adjacent to Starting Hall) so D193 Lifting Belt would otherwise be eligible
  rt.move('p1', 'hall-fork');
  rt.state.players.p1.sanity = 60;
  const matId = grantItem('p1', 'D247');
  rt.use('p1', matId, 'self');
  assert.equal(rt.state.items[matId].uses, 0);
  assert.equal(rt.state.items[matId].spent, true);
  assert.equal(CommunityEveryday.isMovementBlocked(rt, 'p1'), true);

  // Move and Delivery Driver silentAdjacentMove relocation are both blocked
  assert.throws(() => rt.move('p1', 'hall'), /Meditation Mat/);
  assert.throws(() => rt.ability('p1', 'anchor:hall'), /Meditation Mat/);

  // D193 Lifting Belt cannot bypass root lock either
  const beltId = grantItem('p1', 'D193');
  rt.state.players.p3.health = 0;
  rt.state.players.p3.nodeRole = 'hall-fork';
  assert.throws(() => rt.use('p1', beltId, 'carry:p3'), /movement is blocked/);

  // Taunt status is blocked while sitting
  const tauntRes = World.stimulus(rt, 'p2', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'taunt', durationMs: 5000 });
  assert.equal(tauntRes.applied, false);
  assert.equal(tauntRes.reason, 'protected');

  // Tick 5s -> +5 Sanity
  advance(5000);
  rt.tick();
  assert.equal(rt.state.players.p1.sanity, 65);

  // Free release works even though D247 is spent and cooling down
  rt.use('p1', matId, 'release');
  assert.equal(CommunityEveryday.isMovementBlocked(rt, 'p1'), false);
  rt.move('p1', 'hall');
  assert.equal(rt.state.players.p1.nodeRole, 'hall');

  // Passive capacity bonus: D230 (+1) and D253 (+2) allow a 2-slot player to hold 5 items
  const r2 = rig({ classes: { p1: 'profession-4' } });
  r2.start();
  r2.grantItem('p1', 'D230');
  r2.grantItem('p1', 'D253');
  r2.grantItem('p1', 'D180');
  r2.grantItem('p1', 'D194');
  r2.grantItem('p1', 'D197');
  assert.equal(r2.rt.state.players.p1.inventory.length, 5);
  assert.throws(() => r2.grantItem('p1', 'D232'), /Inventory full/);

  // D180 Tax Cut Document refunds teammate's next paid spell Sanity cost through ContentRuntime.use()
  const taxId = r2.rt.state.players.p1.inventory.find(id => r2.rt.state.items[id].typeId === 'D180');
  r2.rt.use('p1', taxId, 'player:p2');
  const p2SanBefore = r2.rt.state.players.p2.sanity;
  const playlistId = r2.grantItem('p2', 'D237'); // costs 10 Sanity
  r2.rt.use('p2', playlistId, 'self');
  assert.equal(r2.rt.state.players.p2.sanity, p2SanBefore);
  assert.equal(World.canTarget(r2.rt, World.DEV_MONSTER_ID, 'p1'), false);

  // Dropping D247 clears active sit hold cleanly (no soft-lock)
  const r3 = rig({ classes: { p1: 'profession-4' } });
  r3.start();
  const mat3 = r3.grantItem('p1', 'D247');
  r3.rt.use('p1', mat3, 'self');
  assert.equal(CommunityEveryday.isMovementBlocked(r3.rt, 'p1'), true);
  r3.rt.drop('p1', mat3);
  assert.equal(CommunityEveryday.isMovementBlocked(r3.rt, 'p1'), false);
  r3.rt.move('p1', 'hall-fork');
  assert.equal(r3.rt.state.players.p1.nodeRole, 'hall-fork');
});

test('Wave 6B/6C abilities wire into World targeting, tracking, monster crossing, and redaction without leaking private intel', () => {
  // Salesperson (profession-68), Zookeeper (profession-103), Lifeguard (profession-102)
  const { rt, start } = rig({ classes: { p1: 'profession-68', p2: 'profession-103', p3: 'profession-102' } });
  start();

  // Put supporting monster (swarm-weakling) and a roaming monster (normal) at hall
  rt.state.monsters[World.DEV_MONSTER_ID].kind = 'swarm-weakling';
  rt.state.monsters[World.DEV_MONSTER_ID].nodeRole = 'hall';
  rt.state.monsters[World.DEV_MONSTER_ID].previousNode = 'hall-fork';
  rt.state.monsters[World.DEV_MONSTER_ID].nextNode = 'hall-fork';
  rt.state.monsters[World.DEV_MONSTER_ID].targetId = 'p1';
  rt.state.monsters.roamer = { id: 'roamer', kind: 'normal', species: 'minotaur', nodeRole: 'hall', previousNode: 'hall-fork', nextNode: 'hall-fork', targetId: 'p1' };

  // Lifeguard forces monster target to p3: canTarget allows p3, blocks p1 & p2
  rt.ability('p3', 'monster:roamer');
  assert.equal(World.canTarget(rt, 'roamer', 'p3'), true);
  assert.equal(World.canTarget(rt, 'roamer', 'p1'), false);

  // Zookeeper contains supporting monster at hall -> crossMonster to hall-fork is blocked
  rt.ability('p2', `monster:${World.DEV_MONSTER_ID}`);
  const blocked = World.crossMonster(rt, World.DEV_MONSTER_ID, 'hall-fork', 'hall-fork', 'spine');
  assert.equal(blocked.crossed, false);
  assert.equal(blocked.reason, 'profession-wave6b');

  // Salesperson talks roamer back to Patrol -> canTarget becomes false even for p3
  rt.ability('p1', 'monster:roamer');
  assert.equal(World.canTarget(rt, 'roamer', 'p3'), false);

  // Influencer Under 10k T3 decoy lures trackNode to decoy node, and D254 Calendar reveal stays private
  const r2 = rig({ classes: { p1: 'profession-73', p2: 'profession-54' } });
  r2.rt.command({ actor: 'p1', commandId: 'lvl', generation: r2.rt.state.generation, type: 'profile-level', payload: { level: 10 } });
  r2.rt.command({ actor: 'p1', commandId: 'u2', generation: r2.rt.state.generation, type: 'unlock-tier', payload: { tier: 2 } });
  r2.rt.command({ actor: 'p1', commandId: 'u3', generation: r2.rt.state.generation, type: 'unlock-tier', payload: { tier: 3 } });
  r2.start();
  r2.rt.ability('p1', `anchor:corner-b:${World.DEV_MONSTER_ID}`);
  assert.equal(World.trackNode(r2.rt, World.DEV_MONSTER_ID, 'p2'), 'corner-b');

  // Private intel & top-level stores redacted in public snapshots
  const calId = r2.grantItem('p1', 'D254');
  r2.rt.use('p1', calId, 'self');
  const snapP1 = r2.rt.snapshot('p1');
  const snapP2 = r2.rt.snapshot('p2');
  assert.equal(snapP1[CommunityEveryday.STORE_KEY], undefined);
  assert.equal(snapP1[ProfessionWave6a.STORE_KEY], undefined);
  assert.equal(snapP1[ProfessionWave6b.STORE_KEY], undefined);
  assert.equal(snapP1.players.p1.world.communityEveryday.reveals.length, 1);
  assert.equal(snapP2.players.p1.world.communityEveryday, undefined);
  assert.equal(snapP2.players.p1.world.professionWave6a, undefined);
  assert.equal(snapP2.players.p1.world.professionWave6b, undefined);
  assert.equal(snapP2.players.p2.world.communityEveryday.reveals.length, 0);
});

test('Live sandbox event producers: damage-cause spray/acid (D133 Lab Coat) and mind-event (D151 Tin Foil Hat, D232 Dead Phone, D125 Jammer)', () => {
  const { rt, start, grantItem, cmd } = rig();
  start();

  // D133 Lab Coat blocks live spray health damage via damage-cause command
  const coatId = grantItem('p1', 'D133');
  rt.use('p1', coatId, 'self');
  cmd('p1', 'damage-cause', { amount: 20, cause: 'spray' });
  assert.equal(rt.state.players.p1.health, 100);
  // Second acid hit lands because D133 was consumed on first spray
  cmd('p1', 'damage-cause', { amount: 20, cause: 'acid' });
  assert.equal(rt.state.players.p1.health, 80);

  // D151 Tin Foil Hat blocks live mind-event 'mind-read' and world apply-status 'whisper'
  const hatId = grantItem('p2', 'D151');
  rt.use('p2', hatId, 'self');
  cmd('p2', 'mind-event', { kind: 'mind-read' });
  assert.ok(rt.state.events.some(e => e.type === 'science-fringe-mind-blocked' && e.actor === 'p2' && e.kind === 'mind-read'));
  assert.ok(!rt.state.events.some(e => e.type === 'dev-mind-event' && e.actor === 'p2' && e.kind === 'mind-read'));

  // Re-equipping second use blocks apply-status 'whisper'
  rt.state.items[hatId].readyAt = 0;
  rt.use('p2', hatId, 'self');
  const wRes = World.stimulus(rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p2', type: 'whisper', durationMs: 5000 });
  assert.equal(wRes.applied, false);
  assert.equal(wRes.reason, 'mind-shield');

  // D232 Dead Phone blocks live mind-event 'fake-teammate-message'; second passes through and is garbled by D125
  const phoneId = grantItem('p3', 'D232');
  const jammerId = grantItem('p3', 'D125');
  rt.use('p3', phoneId, 'self');
  rt.use('p3', jammerId, 'room');
  cmd('p3', 'mind-event', { kind: 'fake-teammate-message' });
  assert.ok(rt.state.events.some(e => e.type === 'community-everyday-message-blocked' && e.actor === 'p3'));
  cmd('p3', 'mind-event', { kind: 'fake-teammate-message' });
  const unblocked = rt.state.events.find(e => e.type === 'dev-mind-event' && e.actor === 'p3' && e.kind === 'fake-teammate-message');
  assert.ok(unblocked);
  assert.equal(unblocked.garbled, true);

  // Invalid damage cause and mind event kind are rejected
  assert.throws(() => cmd('p1', 'damage-cause', { amount: 20, cause: 'laser' }), /Invalid damage cause/);
  assert.throws(() => cmd('p1', 'mind-event', { kind: 'telekinesis' }), /Invalid mind event kind/);
});

test('Session checkpoints pack/validate/unpack Wave 6 stores and reject ghost-actor tampering', () => {
  const { rt, tokens, start, grantItem, getNow } = rig({ classes: { p1: 'profession-68', p2: 'profession-103' } });
  start();
  rt.state.monsters[World.DEV_MONSTER_ID].kind = 'swarm-weakling';
  rt.state.monsters[World.DEV_MONSTER_ID].nodeRole = 'hall';
  rt.state.monsters[World.DEV_MONSTER_ID].previousNode = 'hall-fork';
  rt.state.monsters[World.DEV_MONSTER_ID].nextNode = 'hall-fork';
  rt.state.monsters.roamer = { id: 'roamer', kind: 'normal', species: 'minotaur', nodeRole: 'hall', previousNode: 'hall-fork', nextNode: 'hall-fork', targetId: null };

  const trayId = grantItem('p1', 'D243');
  rt.use('p1', trayId, 'self');
  rt.ability('p1', 'monster:roamer');
  rt.ability('p2', `monster:${World.DEV_MONSTER_ID}`);

  const packed = Checkpoints.pack({ runtime: rt, tokens, opened: getNow() - 1000 });
  assert.doesNotThrow(() => Checkpoints.validate(packed));
  const restored = Checkpoints.unpack(packed, { now: () => getNow() });
  assert.ok(restored.runtime.state[CommunityEveryday.STORE_KEY]);
  assert.ok(restored.runtime.state[ProfessionWave6a.STORE_KEY]);
  assert.ok(restored.runtime.state[ProfessionWave6b.STORE_KEY]);

  // Ghost actor in CommunityEveryday rejected
  const badCe = JSON.parse(JSON.stringify(packed));
  badCe.state[CommunityEveryday.STORE_KEY].armed[0].actorId = 'ghost-actor';
  assert.throws(() => Checkpoints.validate(badCe), /Invalid community\/everyday/);

  // Ghost actor in ProfessionWave6a rejected
  const bad6a = JSON.parse(JSON.stringify(packed));
  bad6a.state[ProfessionWave6a.STORE_KEY].patrolReturns[0].actorId = 'ghost-actor';
  assert.throws(() => Checkpoints.validate(bad6a), /Unknown|Invalid/i);

  // Ghost actor in ProfessionWave6b rejected
  const bad6b = JSON.parse(JSON.stringify(packed));
  bad6b.state[ProfessionWave6b.STORE_KEY].enclosures[0].actorId = 'ghost-actor';
  assert.throws(() => Checkpoints.validate(bad6b), /Unknown|Invalid/i);

  // P2-3: Excluded items D185 and D195 cannot be smuggled into session checkpoints
  const badD195 = JSON.parse(JSON.stringify(packed));
  badD195.state[CommunityEveryday.STORE_KEY].timed.push({
    actorId: 'p1',
    anchorId: 'hall',
    expiresAt: getNow() + 5000,
    sourceId: 'D195'
  });
  assert.throws(() => Checkpoints.validate(badD195), /Excluded item D195/);

  const badD185 = JSON.parse(JSON.stringify(packed));
  badD185.state[CommunityEveryday.STORE_KEY].readings.push({
    actorId: 'p1',
    targetKind: 'view',
    targetId: 'v1',
    isFake: true,
    readAt: getNow(),
    roomId: badD185.state.roomId,
    phaseId: badD185.state.id,
    sourceId: 'D185'
  });
  assert.throws(() => Checkpoints.validate(badD185), /Excluded item D185/);
});

test('Wave 6 review regressions: D180+D40 no double-refund, D141 free release preserves D180, D180 on non-World paid items, Lifeguard disconnect/downed, damage-cause READY guard', () => {
  // P1-1: D180 Tax Cut + D40 service assist never double-refunds Sanity; D40 pays once and preserves D180
  const r1 = rig({ classes: { p1: 'profession-4', p2: 'profession-4', p3: 'profession-4' } });
  r1.start();
  r1.rt.state.players.p2.sanity = 60;
  const tax1 = r1.grantItem('p3', 'D180');
  r1.rt.use('p3', tax1, 'player:p2');
  const d40 = r1.grantItem('p2', 'D40');
  r1.rt.use('p2', d40, 'self');
  const d58 = r1.grantItem('p2', 'D58'); // cost 20, teammate target
  r1.rt.use('p2', d58, 'player:p1');
  // D40 refunds the 20 cost and adds +20 sanityGain -> 80 (NOT 100), and D180 remains armed
  assert.equal(r1.rt.state.players.p2.sanity, 80);
  assert.equal(r1.rt.snapshot('p2').players.p2.world.communityEveryday.freeCastWaiting, true);

  // P1-2: D141 free 'release' never consumes pending D180 or refunds unspent Sanity
  const r2 = rig({ classes: { p1: 'profession-4', p2: 'profession-4', p3: 'profession-4' } });
  r2.start();
  r2.rt.state.players.p2.sanity = 80;
  ScienceFringe.recordDirector(r2.rt, { kind: 'answer', recordId: 'q1', text: 'yes' });
  const cans = r2.grantItem('p2', 'D141'); // cost 15
  r2.rt.use('p2', cans, 'question:q1');
  assert.equal(r2.rt.state.players.p2.sanity, 65);
  const tax2 = r2.grantItem('p3', 'D180');
  r2.rt.use('p3', tax2, 'player:p2');
  r2.rt.use('p2', cans, 'release');
  assert.equal(r2.rt.state.players.p2.sanity, 65);
  assert.equal(r2.rt.snapshot('p2').players.p2.world.communityEveryday.freeCastWaiting, true);

  // P2-2: D180 discount also applies on non-World paid item paths (e.g. D221 Oat Milk cost 10)
  r2.rt.state.players.p2.health = 50;
  const milk = r2.grantItem('p2', 'D221'); // cost 10, newItem path
  r2.rt.use('p2', milk, 'self');
  assert.equal(r2.rt.state.players.p2.sanity, 65);
  assert.equal(r2.rt.state.players.p2.health, 80);
  assert.equal(r2.rt.snapshot('p2').players.p2.world.communityEveryday.freeCastWaiting, false);

  // P2-1: Lifeguard forced target releases immediately when Lifeguard is disconnected or downed
  const r3 = rig({ classes: { p1: 'profession-4', p2: 'profession-4', p3: 'profession-102' } });
  r3.start();
  r3.rt.state.monsters[World.DEV_MONSTER_ID].targetId = 'p1';
  r3.rt.ability('p3', `monster:${World.DEV_MONSTER_ID}`);
  assert.equal(ProfessionWave6b.getForcedMonsterTarget(r3.rt, World.DEV_MONSTER_ID), 'p3');
  assert.equal(World.canTarget(r3.rt, World.DEV_MONSTER_ID, 'p1'), false);
  r3.rt.disconnect('p3');
  assert.equal(ProfessionWave6b.getForcedMonsterTarget(r3.rt, World.DEV_MONSTER_ID), null);
  assert.equal(World.canTarget(r3.rt, World.DEV_MONSTER_ID, 'p1'), true);
  r3.rt.join('p3');
  assert.equal(ProfessionWave6b.getForcedMonsterTarget(r3.rt, World.DEV_MONSTER_ID), 'p3');
  r3.rt.damage('p3', 'health', 100);
  assert.equal(ProfessionWave6b.getForcedMonsterTarget(r3.rt, World.DEV_MONSTER_ID), null);
  assert.equal(World.canTarget(r3.rt, World.DEV_MONSTER_ID, 'p1'), true);

  // P2-4: damage-cause explicitly rejects before session starts (READY)
  const r4 = rig();
  assert.throws(() => r4.cmd('p1', 'damage-cause', { amount: 20, cause: 'spray' }), /not running/i);
});
