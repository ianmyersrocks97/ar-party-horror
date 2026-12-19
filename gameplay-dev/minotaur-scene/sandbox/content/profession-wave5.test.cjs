'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Registry = require('./profession-registry.cjs');
const { layouts } = require('../contract.cjs');
const Wave5 = require('./profession-wave5.cjs');

const EXPECTED_IDS = [
  'profession-15', 'profession-16', 'profession-17', 'profession-19', 'profession-20',
  'profession-27', 'profession-28', 'profession-29', 'profession-30', 'profession-31',
  'profession-32', 'profession-33', 'profession-34', 'profession-36', 'profession-41',
  'profession-43', 'profession-44', 'profession-45', 'profession-48', 'profession-49'
];

function rig(count = 3, room = layouts[0]) {
  let now = 10000;
  let serial = 0;
  const rt = new ContentRuntime({
    room: structuredClone(room),
    layout: S.fixture(room),
    now: () => now,
    id: () => `w5-${++serial}`
  });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const setClass = (id, classId, tier = 1) => {
    rt.state.players[id].classId = classId;
    rt.state.players[id].professionTier = tier;
  };
  return {
    rt,
    ids,
    setClass,
    get now() { return now; },
    advance(ms) {
      now += ms;
      return Wave5.tick(rt);
    }
  };
}

test('Wave 5C catalog metadata: 20 source-grounded professions, canonical alignment, zero Math.random/Date.now', () => {
  assert.equal(Wave5.STORE_KEY, 'professionWave5');
  assert.equal(Wave5.DATA.professions.length, 20);
  assert.equal(Wave5.PROFESSIONS.size, 20);
  assert.deepEqual([...Wave5.PROFESSION_IDS], EXPECTED_IDS);
  assert.equal(Wave5.activateAbility, Wave5.executeAbility);
  assert.ok(Object.isFrozen(Wave5.DATA));
  assert.ok(Object.isFrozen(Wave5.PROFESSION_IDS));

  const src = fs.readFileSync(path.join(__dirname, 'profession-wave5.cjs'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'Must never call Math.random()');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'Must never call Date.now()');

  const fullRoster = JSON.parse(fs.readFileSync(path.join(__dirname, 'full-roster.json'), 'utf8'));
  const rosterById = new Map(fullRoster.professions.map(p => [p.id, p]));
  const catalogById = new Map(C.professions.map(p => [p.id, p]));
  const Wave4 = require('./profession-wave4.cjs');

  const entries = Wave5.catalogEntries();
  assert.equal(entries.length, 20);

  for (const entry of entries) {
    assert.ok(!Wave4.PROFESSIONS.has(entry.id), `${entry.id} must not overlap Wave 4 professions`);
    const wired = catalogById.get(entry.id);
    if (wired) {
      assert.equal(wired.wave5Profession, true, `${entry.id} catalog entry must be wired as wave5Profession`);
      assert.deepEqual(wired.availableTiers, [1, 2, 3]);
    }
    assert.equal(entry.wave5, true);
    assert.deepEqual(entry.availableTiers, [1, 2, 3]);
    assert.equal(entry.tiers.length, 3);
    assert.equal(entry.id, `profession-${entry.sourceId}`);

    const canonical = Registry.professions.find(p => p.id === entry.id);
    const fr = rosterById.get(entry.id);
    assert.ok(canonical, `Canonical registry entry missing for ${entry.id}`);
    assert.ok(fr, `full-roster.json entry missing for ${entry.id}`);
    assert.equal(entry.name, canonical.name);
    assert.equal(entry.name, fr.name);

    const def = Wave5.PROFESSIONS.get(entry.id);
    assert.equal(def.source.sha256, canonical.source.sha256);

    for (let i = 0; i < 3; i++) {
      const t = entry.tiers[i];
      assert.equal(t.tier, i + 1);
      assert.equal(t.effectName, canonical.tiers[i].effectName);
      assert.equal(t.sourceText, canonical.tiers[i].sourceText);
      assert.equal(t.sourceText, fr.tiers[i].effect);
      assert.ok(Number.isSafeInteger(t.sourceLine) && t.sourceLine > 0);
      assert.ok(t.status === 'implemented' || t.status === 'PENDING_DEPENDENCY');
      assert.ok(Array.isArray(t.requires));
      if (t.status === 'PENDING_DEPENDENCY') {
        assert.ok(t.requires.length > 0, `${entry.id} T${t.tier} PENDING_DEPENDENCY must list requires[]`);
      }
    }
  }
});

test('profession-15 Bar Tender: T1-T3 yes/no truth questions (1/2/3 per haunt) and T3 +10 drink healing', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p2.effects = { possessed: true };
  rt.state.extensions = { traitorId: 'p3' };

  // T1: 1/haunt, drink bonus = 0
  f.setClass('p1', 'profession-15', 1);
  assert.equal(Wave5.abilitySpec(rt.state.players.p1).uses, 1);
  assert.deepEqual(Wave5.modifyDrinkHealAmount(rt, 'p1', 30, { typeId: 'D221' }), { amount: 30, bonus: 0 });
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { targetId: 'p1', question: 'possessed' }), /different/);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { targetId: 'p2', question: 'favoriteColor' }), /possessed/);

  const q1 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2:possessed');
  assert.equal(q1.answer, true);
  assert.equal(q1.uses, 1);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'player:p3:traitor'), /exhausted/);

  // T2: 2/haunt
  Wave5.reset(rt);
  f.setClass('p1', 'profession-15', 2);
  assert.equal(Wave5.abilityFromCommand(rt, 'p1', 'player:p2:traitor').answer, false);
  assert.equal(Wave5.abilityFromCommand(rt, 'p1', 'player:p3:traitor').answer, true);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'player:p2:possessed'), /exhausted/);

  // T3: 3/haunt + drink item heals +10 (non-drink untouched)
  Wave5.reset(rt);
  f.setClass('p1', 'profession-15', 3);
  assert.deepEqual(Wave5.modifyDrinkHealAmount(rt, 'p1', 30, { typeId: 'D221' }), { amount: 40, bonus: 10 });
  assert.deepEqual(Wave5.modifyDrinkHealAmount(rt, 'p1', 30, { typeId: 'D198' }), { amount: 30, bonus: 0 });
  assert.equal(Wave5.modifyHealAmount(rt, 'p1', 20, { isDrink: true }).health, 30);
  Wave5.executeAbility(rt, 'p1', { targetId: 'p2', question: 'possessed' });
  Wave5.executeAbility(rt, 'p1', { targetId: 'p3', question: 'traitor' });
  const q3 = Wave5.executeAbility(rt, 'p1', { targetId: 'p3', question: 'possessed' });
  assert.equal(q3.answer, false);
  assert.equal(q3.uses, 3);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { targetId: 'p2', question: 'possessed' }), /exhausted/);
});

test('profession-16 Waiter / Waitress: T1 searched rooms, T2 item anchors, T3 30s monster ping persistence', () => {
  const f = rig(2);
  const { rt } = f;
  const item = Object.values(rt.state.items)[0];

  // Pure passive
  f.setClass('p1', 'profession-16', 1);
  assert.equal(Wave5.abilitySpec(rt.state.players.p1), null);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', {}), /no active ability/);

  // T1: searched rooms marked, item anchors NOT marked, ping duration unchanged
  const d1 = Wave5.onItemDiscovered(rt, 'p1', item.id, { anchorId: 'table-1' });
  assert.equal(d1.roomMarked, true);
  assert.equal(d1.anchorMarked, false);
  assert.equal(Wave5.modifyMonsterPingDurationMs(rt, 'p1', 5000), 5000);
  assert.deepEqual(Wave5.snapshot(rt, 'p1').searchedRooms, [item.nodeRole]);
  assert.deepEqual(Wave5.snapshot(rt, 'p1').foundItemAnchors, []);

  // T2: found-item anchors also marked
  f.setClass('p1', 'profession-16', 2);
  const d2 = Wave5.onItemDiscovered(rt, 'p1', item.id, { anchorId: 'table-1' });
  assert.equal(d2.anchorMarked, true);
  assert.equal(Wave5.snapshot(rt, 'p1').foundItemAnchors.length, 1);
  assert.equal(Wave5.snapshot(rt, 'p1').foundItemAnchors[0].anchorId, 'table-1');

  // T3: monster last-known-position ping persists 30s instead of fading
  f.setClass('p1', 'profession-16', 3);
  assert.equal(Wave5.modifyMonsterPingDurationMs(rt, 'p1', 5000), 30000);
  Wave5.recordMonsterPing(rt, { monsterId: 'dev-haunt', nodeRole: 'mouth', baseDurationMs: 5000, speed: 'running' });
  const snap = Wave5.snapshot(rt, 'p1');
  assert.equal(snap.monsterPings.length, 1);
  assert.equal(snap.monsterPings[0].expiresAt, f.now + 30000);
  assert.equal(snap.monsterPings[0].speed, null); // Waiter does not see speed (Security Guard does)
  f.advance(29999);
  assert.equal(Wave5.snapshot(rt, 'p1').monsterPings.length, 1);
  f.advance(1);
  assert.equal(Wave5.snapshot(rt, 'p1').monsterPings.length, 0);
});

test('profession-17 Cashier: T1-T3 +10/+20/+30 item sale coins and T3 monster Health scan', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].health = 140;

  f.setClass('p1', 'profession-17', 1);
  assert.equal(Wave5.abilitySpec(rt.state.players.p1), null);
  assert.deepEqual(Wave5.modifyItemSaleCoins(rt, 'p1', 25), { total: 35, bonus: 10 });
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { monsterId: 'dev-haunt' }), /Tier 3/);

  f.setClass('p1', 'profession-17', 2);
  assert.deepEqual(Wave5.modifyItemSaleCoins(rt, 'p1', 25), { total: 45, bonus: 20 });
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { monsterId: 'dev-haunt' }), /Tier 3/);

  f.setClass('p1', 'profession-17', 3);
  assert.deepEqual(Wave5.modifyItemSaleCoins(rt, 'p1', 25), { total: 55, bonus: 30 });
  assert.equal(Wave5.abilitySpec(rt.state.players.p1).action, 'scanMonsterHealth');
  const scan = Wave5.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(scan.health, 140);
  assert.equal(scan.uses, 1);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /exhausted/);
});

test('profession-19 Delivery Driver: T1-T3 silent adjacent shortcut (1/2/3 per haunt) and T3 fastest objective route', () => {
  const f = rig(2);
  const { rt } = f;

  // T1: 1/haunt, no objective route yet
  f.setClass('p1', 'profession-19', 1);
  assert.equal(Wave5.getFastestObjectiveRoute(rt, 'p1'), null);
  // Cannot jump to non-adjacent node
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { toNodeRole: 'mouth' }), /adjacent/);
  const m1 = Wave5.abilityFromCommand(rt, 'p1', 'anchor:hall-fork');
  assert.equal(m1.noisePing, false);
  assert.equal(m1.instant, true);
  assert.equal(rt.state.players.p1.nodeRole, 'hall-fork');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'anchor:hall'), /exhausted/);

  // T2: 2/haunt
  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  f.setClass('p1', 'profession-19', 2);
  Wave5.abilityFromCommand(rt, 'p1', 'anchor:hall-fork');
  Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine');
  assert.equal(rt.state.players.p1.nodeRole, 'spine');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'anchor:mouth'), /exhausted/);

  // T3: 3/haunt + fastest objective route in snapshot
  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  f.setClass('p1', 'profession-19', 3);
  const route = Wave5.getFastestObjectiveRoute(rt, 'p1');
  assert.ok(route);
  assert.equal(route.targetNode, 'mouth');
  assert.equal(route.path[0], 'hall');
  assert.equal(route.path[route.path.length - 1], 'mouth');
  assert.deepEqual(Wave5.snapshot(rt, 'p1').fastestObjectiveRoute, route);

  Wave5.abilityFromCommand(rt, 'p1', 'anchor:hall-fork');
  Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine');
  Wave5.abilityFromCommand(rt, 'p1', 'anchor:mouth');
  assert.equal(rt.state.players.p1.nodeRole, 'mouth');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine'), /exhausted/);
});

test('profession-20 Hairdresser: T1-T3 +10%/+20%/+30% attack hit chance and T3 true haunt gossip hint', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-20', 1);
  assert.deepEqual(Wave5.modifyAttackHitChance(rt, 'p1', 60), { base: 60, bonus: 10, total: 70 });
  assert.deepEqual(Wave5.modifyAttackHitChance(rt, 'p1', 0.6, { unit: true }), { base: 0.6, bonus: 0.1, total: 0.7 });
  assert.throws(() => Wave5.executeAbility(rt, 'p1', {}), /Tier 3/);

  f.setClass('p1', 'profession-20', 2);
  assert.deepEqual(Wave5.modifyAttackHitChance(rt, 'p1', 60), { base: 60, bonus: 20, total: 80 });

  f.setClass('p1', 'profession-20', 3);
  assert.deepEqual(Wave5.modifyAttackHitChance(rt, 'p1', 80), { base: 80, bonus: 30, total: 100 });
  const hint = Wave5.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(hint.action, 'trueHauntHint');
  assert.match(hint.fact, /H6-02\.light-ritual/);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);
});

test('profession-27 Security Guard: T1 +10s ping, T2 +20s + speed, T3 +30s + speed + exit direction', () => {
  const f = rig(3);
  const { rt } = f;
  f.setClass('p1', 'profession-27', 1);
  f.setClass('p2', 'profession-27', 2);
  f.setClass('p3', 'profession-27', 3);

  assert.equal(Wave5.modifyMonsterPingDurationMs(rt, 'p1', 5000), 15000);
  assert.equal(Wave5.modifyMonsterPingDurationMs(rt, 'p2', 5000), 25000);
  assert.equal(Wave5.modifyMonsterPingDurationMs(rt, 'p3', 5000), 35000);

  Wave5.recordMonsterPing(rt, {
    monsterId: 'dev-haunt',
    nodeRole: 'spine',
    baseDurationMs: 5000,
    speed: 'running',
    exitDirection: 'mouth'
  });

  const s1 = Wave5.snapshot(rt, 'p1').monsterPings[0];
  const s2 = Wave5.snapshot(rt, 'p2').monsterPings[0];
  const s3 = Wave5.snapshot(rt, 'p3').monsterPings[0];

  assert.equal(s1.expiresAt, f.now + 15000);
  assert.equal(s1.speed, null);
  assert.equal(s1.exitDirection, null);

  assert.equal(s2.expiresAt, f.now + 25000);
  assert.equal(s2.speed, 'running');
  assert.equal(s2.exitDirection, null);

  assert.equal(s3.expiresAt, f.now + 35000);
  assert.equal(s3.speed, 'running');
  assert.equal(s3.exitDirection, 'mouth');

  f.advance(15000);
  assert.equal(Wave5.snapshot(rt, 'p1').monsterPings.length, 0);
  assert.equal(Wave5.snapshot(rt, 'p2').monsterPings.length, 1);
  assert.equal(Wave5.snapshot(rt, 'p3').monsterPings.length, 1);
});

test('profession-28 Janitor: T1-T3 1/2/3 free locked doors per haunt and T3 permanent lock immunity', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-28', 1);
  const d1 = Wave5.abilityFromCommand(rt, 'p1', 'door:door-hall-1');
  assert.equal(d1.lockImmune, false);
  assert.equal(Wave5.isDoorOpenedByJanitor(rt, 'door-hall-1'), true);
  assert.equal(Wave5.canHauntLockDoor(rt, 'door-hall-1'), true);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'door:door-hall-1'), /already opened/);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'door:door-hall-2'), /exhausted/);

  Wave5.reset(rt);
  f.setClass('p1', 'profession-28', 2);
  Wave5.abilityFromCommand(rt, 'p1', 'door:d1');
  Wave5.abilityFromCommand(rt, 'p1', 'door:d2');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'door:d3'), /exhausted/);

  Wave5.reset(rt);
  f.setClass('p1', 'profession-28', 3);
  const o1 = Wave5.abilityFromCommand(rt, 'p1', 'door:d1');
  assert.equal(o1.lockImmune, true);
  assert.equal(Wave5.canHauntLockDoor(rt, 'd1'), false);
  Wave5.abilityFromCommand(rt, 'p1', 'door:d2');
  Wave5.abilityFromCommand(rt, 'p1', 'door:d3');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'door:d4'), /exhausted/);
});

test('profession-29 House Cleaner: T1-T3 1/2/3 drawer/table hidden item reveals and T3 belief/pantheon pool', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-29', 1);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { anchorKind: 'door' }), /drawer or table/);
  const r1 = Wave5.abilityFromCommand(rt, 'p1', 'drawer');
  assert.equal(r1.anchorKind, 'drawer');
  assert.equal(r1.itemPool, 'any');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'table'), /exhausted/);

  Wave5.reset(rt);
  f.setClass('p1', 'profession-29', 2);
  Wave5.abilityFromCommand(rt, 'p1', 'drawer');
  Wave5.abilityFromCommand(rt, 'p1', 'table');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'drawer'), /exhausted/);

  Wave5.reset(rt);
  f.setClass('p1', 'profession-29', 3);
  const r3a = Wave5.abilityFromCommand(rt, 'p1', 'table');
  assert.equal(r3a.itemPool, 'belief-or-pantheon');
  Wave5.abilityFromCommand(rt, 'p1', 'drawer');
  Wave5.abilityFromCommand(rt, 'p1', 'table');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'drawer'), /exhausted/);
});

test('profession-30 Pet Sitter: T1-T3 10s/20s/30s supporting monster decoy, T2 harmless, T3 1-item carry', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['goblin-1'] = { id: 'goblin-1', kind: 'swarm-weakling', species: 'goblin', nodeRole: 'hall', nextNode: 'hall', targetId: 'p2' };
  const ownedItem = Object.values(rt.state.items)[0];
  ownedItem.owner = 'p1';

  // Rejects main boss/normal monster
  f.setClass('p1', 'profession-30', 1);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { supportingMonsterId: 'dev-haunt', targetNodeRole: 'corner-a' }), /supporting/);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { supportingMonsterId: 'goblin-1', targetNodeRole: 'corner-a', carryItemId: ownedItem.id }), /Tier 3/);

  // T1: 10s decoy, NOT harmless, lures main monster
  const d1 = Wave5.executeAbility(rt, 'p1', { supportingMonsterId: 'goblin-1', targetNodeRole: 'corner-a' });
  assert.equal(d1.durationMs, 10000);
  assert.equal(d1.harmless, false);
  assert.equal(Wave5.activeDecoyLureNode(rt), 'corner-a');
  assert.equal(rt.state.monsters['dev-haunt'].nextNode, 'corner-a');
  assert.equal(Wave5.isSupportingMonsterHarmless(rt, 'goblin-1'), false);
  assert.throws(() => Wave5.executeAbility(rt, 'p1', { supportingMonsterId: 'goblin-1', targetNodeRole: 'spine' }), /round/);
  f.advance(10000);
  assert.equal(Wave5.activeDecoyLureNode(rt), null);

  // T2: next round, 20s decoy + harmless
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-30', 2);
  const d2 = Wave5.executeAbility(rt, 'p1', { supportingMonsterId: 'goblin-1', targetNodeRole: 'corner-b' });
  assert.equal(d2.durationMs, 20000);
  assert.equal(Wave5.isSupportingMonsterHarmless(rt, 'goblin-1'), true);
  assert.equal(rt.state.monsters['goblin-1'].targetId, null);

  // T3: next round, 30s decoy + harmless + carries 1 owned item
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-30', 3);
  const d3 = Wave5.abilityFromCommand(rt, 'p1', `monster:goblin-1:spine:${ownedItem.id}`);
  assert.equal(d3.durationMs, 30000);
  assert.equal(d3.carriedItemId, ownedItem.id);
  assert.equal(Wave5.carriedDecoyItemId(rt, 'p1'), ownedItem.id);
  f.advance(30000);
  assert.equal(Wave5.carriedDecoyItemId(rt, 'p1'), null);
});

test('profession-31 Plumber: T1-T3 1/2/3 silent vent travels and T3 bring 1 teammate', () => {
  const f = rig(3);
  const { rt } = f;

  f.setClass('p1', 'profession-31', 1);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork:p2'), /Tier 3/);
  const v1 = Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork');
  assert.equal(v1.noisePing, false);
  assert.equal(rt.state.players.p1.nodeRole, 'hall-fork');
  assert.equal(rt.state.players.p2.nodeRole, 'hall');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'vent:hall'), /exhausted/);

  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  f.setClass('p1', 'profession-31', 2);
  Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork');
  Wave5.abilityFromCommand(rt, 'p1', 'vent:hall');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork'), /exhausted/);

  // T3: 3/haunt + bring 1 teammate at same node
  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  f.setClass('p1', 'profession-31', 3);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork:p3'), /at your node/);
  const v3 = Wave5.abilityFromCommand(rt, 'p1', 'vent:hall-fork:p2');
  assert.equal(v3.teammateId, 'p2');
  assert.equal(rt.state.players.p1.nodeRole, 'hall-fork');
  assert.equal(rt.state.players.p2.nodeRole, 'hall-fork');
});

test('profession-32 Electrician: T1-T3 +10s/+20s/+30s battery duration and T3 10s dim light on swap', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-32', 1);
  assert.equal(Wave5.modifyBatteryDurationMs(rt, 'p1', 30000), 40000);
  const s1 = Wave5.onBatterySwapped(rt, 'p1', { baseDurationMs: 30000 });
  assert.equal(s1.dimLightUntil, null);
  assert.equal(Wave5.hasDimLight(rt, 'p1', 'hall'), false);

  f.setClass('p1', 'profession-32', 2);
  assert.equal(Wave5.modifyBatteryDurationMs(rt, 'p1', 30000), 50000);

  f.setClass('p1', 'profession-32', 3);
  const s3 = Wave5.onBatterySwapped(rt, 'p1', { baseDurationMs: 30000 });
  assert.equal(s3.durationMs, 60000);
  assert.equal(s3.dimLightUntil, f.now + 10000);
  assert.equal(Wave5.hasDimLight(rt, 'p1', 'hall'), true);
  f.advance(9999);
  assert.equal(Wave5.hasDimLight(rt, 'p1', 'hall'), true);
  f.advance(1);
  assert.equal(Wave5.hasDimLight(rt, 'p1', 'hall'), false);
});

test('profession-33 Carpenter: T1-T3 60/70/80 barricade HP and T3 10s whole-house break warning alarm', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-33', 1);
  assert.equal(Wave5.modifyBarricadeHealth(rt, 'p1', 50), 60);
  const b1 = Wave5.abilityFromCommand(rt, 'p1', 'barricade:b1');
  assert.equal(b1.maxHp, 60);
  assert.equal(Wave5.isBarricadeStanding(rt, 'hall'), true);
  assert.equal(Wave5.damageBarricade(rt, 'b1', 40, 'dev-haunt').remainingHp, 20);
  const brk1 = Wave5.damageBarricade(rt, 'b1', 25, 'dev-haunt');
  assert.equal(brk1.broken, true);
  assert.equal(brk1.alarmUntil, null);

  f.setClass('p1', 'profession-33', 2);
  assert.equal(Wave5.modifyBarricadeHealth(rt, 'p1', 50), 70);

  f.setClass('p1', 'profession-33', 3);
  const b3 = Wave5.abilityFromCommand(rt, 'p1', 'barricade:b3');
  assert.equal(b3.maxHp, 80);
  const brk3 = Wave5.damageBarricade(rt, 'b3', 80, 'dev-haunt');
  assert.equal(brk3.broken, true);
  assert.equal(brk3.alarmUntil, f.now + 10000);
  assert.equal(Wave5.activeHouseAlarms(rt).length, 1);
  // Alarm warns entire team (both p1 and p2 see it)
  assert.equal(Wave5.snapshot(rt, 'p2').activeHouseAlarms.length, 1);
  f.advance(10000);
  assert.equal(Wave5.activeHouseAlarms(rt).length, 0);
});

test('profession-34 Mechanic: T1-T3 10s/20s/30s mechanical monster delay, T2 -10 attack damage, T3 special power block', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['bot-1'] = { id: 'bot-1', kind: 'normal', species: 'robot', nodeRole: 'hall', nextNode: 'hall-fork', targetId: null };

  // Non-mechanical monster unaffected
  f.setClass('p1', 'profession-34', 1);
  assert.equal(Wave5.onMonsterHit(rt, 'p1', 'dev-haunt').triggered, false);

  // T1: 10s move delay, 0 damage reduction, special power NOT blocked
  const h1 = Wave5.onMonsterHit(rt, 'p1', 'bot-1');
  assert.equal(h1.triggered, true);
  assert.equal(Wave5.isMonsterMoveDelayed(rt, 'bot-1'), true);
  assert.deepEqual(Wave5.consumeMechanicalAttackPenalty(rt, 'bot-1', 30), { amount: 30, reduced: 30, penalty: 0 });
  assert.equal(Wave5.consumeMechanicalSpecialBlock(rt, 'bot-1'), false);
  f.advance(10000);
  assert.equal(Wave5.isMonsterMoveDelayed(rt, 'bot-1'), false);

  // T2: 20s delay + next attack deals -10 damage (consumed once)
  f.setClass('p1', 'profession-34', 2);
  Wave5.onMonsterHit(rt, 'p1', 'bot-1');
  assert.deepEqual(Wave5.consumeMechanicalAttackPenalty(rt, 'bot-1', 25), { amount: 15, reduced: 15, penalty: 10 });
  assert.deepEqual(Wave5.consumeMechanicalAttackPenalty(rt, 'bot-1', 25), { amount: 25, reduced: 25, penalty: 0 });
  f.advance(20000);
  assert.equal(Wave5.isMonsterMoveDelayed(rt, 'bot-1'), false);

  // T3: 30s delay + -10 damage + next move special power blocked (consumed once)
  f.setClass('p1', 'profession-34', 3);
  Wave5.onMonsterHit(rt, 'p1', 'bot-1');
  assert.equal(Wave5.consumeMechanicalSpecialBlock(rt, 'bot-1'), true);
  assert.equal(Wave5.consumeMechanicalSpecialBlock(rt, 'bot-1'), false);
  assert.equal(Wave5.consumeMechanicalAttackPenalty(rt, 'bot-1', 20).reduced, 10);
  f.advance(29999);
  assert.equal(Wave5.isMonsterMoveDelayed(rt, 'bot-1'), true);
  f.advance(1);
  assert.equal(Wave5.isMonsterMoveDelayed(rt, 'bot-1'), false);
});

test('profession-36 Roofer: T1-T3 +10/+20/+30 dodge while standing still, T3 first-hit scope transparently PENDING_DEPENDENCY', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p1.movementMode = 'standing';

  f.setClass('p1', 'profession-36', 1);
  assert.deepEqual(Wave5.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus: 10, total: 25, standingStill: true });
  assert.deepEqual(Wave5.modifyDodgeChance(rt, 'p1', 15, { movementMode: 'running' }), { base: 15, bonus: 0, total: 15, standingStill: false });

  f.setClass('p1', 'profession-36', 2);
  assert.deepEqual(Wave5.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus: 20, total: 35, standingStill: true });

  f.setClass('p1', 'profession-36', 3);
  assert.deepEqual(Wave5.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus: 30, total: 45, standingStill: true });
  const t3Spec = Wave5.PROFESSIONS.get('profession-36').tiers[2];
  assert.equal(t3Spec.status, 'PENDING_DEPENDENCY');
  assert.equal(t3Spec.specBlocked, true);
  const firstHit = Wave5.evaluateStandStillFirstHit(rt, 'p1');
  assert.equal(firstHit.status, 'PENDING_DEPENDENCY');
  assert.equal(firstHit.specBlocked, true);
  assert.equal(firstHit.missesOutright, false);
});

test('profession-41 Bus Driver: T1-T3 1/2/3 monster-free route maps and T3 nearest unclaimed item on path', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].nodeRole = 'mouth';

  f.setClass('p1', 'profession-41', 1);
  const r1 = Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine');
  assert.equal(r1.found, true);
  assert.ok(Array.isArray(r1.path) && r1.path[0] === 'hall' && r1.path[r1.path.length - 1] === 'spine');
  assert.equal(r1.path.includes('mouth'), false);
  assert.equal(r1.nearestUnclaimedItem, null);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'anchor:corner-a'), /exhausted/);

  // T2: 2/haunt; if monster occupies target room, found is false
  Wave5.reset(rt);
  f.setClass('p1', 'profession-41', 2);
  const r2a = Wave5.abilityFromCommand(rt, 'p1', 'anchor:mouth');
  assert.equal(r2a.found, false);
  assert.equal(r2a.path, null);
  const r2b = Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine');
  assert.equal(r2b.found, true);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine'), /exhausted/);

  // T3: 3/haunt + nearest unclaimed item along/near path
  Wave5.reset(rt);
  f.setClass('p1', 'profession-41', 3);
  const r3 = Wave5.abilityFromCommand(rt, 'p1', 'anchor:spine');
  assert.equal(r3.found, true);
  assert.ok(r3.nearestUnclaimedItem && typeof r3.nearestUnclaimedItem.itemId === 'string');
});

test('profession-43 Sailor: T1 10s own-room warning, T2 20s + room name, T3 30s + room + event type', () => {
  const f = rig(3);
  const { rt } = f;
  f.setClass('p1', 'profession-43', 1);
  f.setClass('p2', 'profession-43', 2);
  f.setClass('p3', 'profession-43', 3);
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'hall';

  // Fire in remote room 'spine' in 25s; flood in 'hall' in 8s
  Wave5.scheduleHouseEvent(rt, { eventId: 'evt-fire', eventType: 'fire', nodeRole: 'spine', inMs: 25000 });
  Wave5.scheduleHouseEvent(rt, { eventId: 'evt-flood', eventType: 'flood', nodeRole: 'hall', inMs: 8000 });

  // T1: only sees hall flood (8s <= 10s), redacted room & type
  const w1 = Wave5.getWeatherWarnings(rt, 'p1');
  assert.equal(w1.length, 1);
  assert.equal(w1[0].eventId, 'evt-flood');
  assert.equal(w1[0].nodeRole, null);
  assert.equal(w1[0].eventType, null);

  // T2: 20s lead -> sees flood (8s), NOT fire yet (25s > 20s); names room, hides eventType
  let w2 = Wave5.getWeatherWarnings(rt, 'p2');
  assert.equal(w2.length, 1);
  assert.equal(w2[0].nodeRole, 'hall');
  assert.equal(w2[0].eventType, null);

  // T3: 30s lead -> sees BOTH flood and fire with room name AND eventType!
  const w3 = Wave5.getWeatherWarnings(rt, 'p3');
  assert.equal(w3.length, 2);
  const fire3 = w3.find(x => x.eventId === 'evt-fire');
  assert.equal(fire3.nodeRole, 'spine');
  assert.equal(fire3.eventType, 'fire');

  // Advance 6s (fire now 19s away <= 20s; flood now 2s away) -> T2 now sees fire room without type
  f.advance(6000);
  w2 = Wave5.getWeatherWarnings(rt, 'p2');
  assert.equal(w2.length, 2);
  const fire2 = w2.find(x => x.eventId === 'evt-fire');
  assert.equal(fire2.nodeRole, 'spine');
  assert.equal(fire2.eventType, null);
});

test('profession-44 Firefighter: T1-T3 carry downed teammate 1/1/2 nodes (1/2/3 per haunt) and T3 carry untargetability', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p2.health = 0;

  // T1: 1/haunt, max 1 node (2-node jump rejected)
  f.setClass('p1', 'profession-44', 1);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'player:p2:spine'), /1 node/);
  const c1 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2:hall-fork');
  assert.equal(c1.nodesMoved, 1);
  assert.equal(rt.state.players.p1.nodeRole, 'hall-fork');
  assert.equal(rt.state.players.p2.nodeRole, 'hall-fork');
  assert.equal(rt.state.players.p2.health, 0); // stays downed
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'player:p2:hall'), /exhausted/);

  // T2: 2/haunt, max 1 node
  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  f.setClass('p1', 'profession-44', 2);
  Wave5.abilityFromCommand(rt, 'p1', 'player:p2:hall-fork');
  Wave5.abilityFromCommand(rt, 'p1', 'player:p2:spine');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'player:p2:mouth'), /exhausted/);

  // T3: 3/haunt, 2 nodes, AND while actively carrying monster cannot target either player
  Wave5.reset(rt);
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  f.setClass('p1', 'profession-44', 3);
  Wave5.abilityFromCommand(rt, 'p1', 'player:p2'); // pickup starts active carry
  assert.equal(Wave5.isCarryProtected(rt, 'p1'), true);
  assert.equal(Wave5.isCarryProtected(rt, 'p2'), true);
  assert.equal(Wave5.canMonsterTarget(rt, 'p1'), false);
  assert.equal(Wave5.canMonsterTarget(rt, 'p2'), false);
  Wave5.abilityFromCommand(rt, 'p1', 'step:hall-fork');
  Wave5.abilityFromCommand(rt, 'p1', 'step:spine');
  assert.equal(rt.state.players.p1.nodeRole, 'spine');
  assert.equal(rt.state.players.p2.nodeRole, 'spine');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'step:mouth'), /No remaining carry nodes/);
  Wave5.abilityFromCommand(rt, 'p1', 'setDown');
  assert.equal(Wave5.canMonsterTarget(rt, 'p1'), true);
  assert.equal(Wave5.canMonsterTarget(rt, 'p2'), true);

  // Single-shot 2-node carry also works at T3
  const c3 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2:hall');
  assert.equal(c3.nodesMoved, 2);
  assert.equal(rt.state.players.p2.nodeRole, 'hall');
});

test('profession-45 Police Officer: T1-T3 1/2/3 per-round noise real/fake truth check and T3 fake lure node reveal', () => {
  const f = rig(2);
  const { rt } = f;
  f.setClass('p1', 'profession-45', 1);

  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'self'), /No recent noise cue/);
  Wave5.recordNoiseCue(rt, { cueId: 'cue-1', nodeRole: 'spine', real: false, lureNodeRole: 'corner-b' });

  // T1: 1/round, lureNodeRole hidden
  const p1 = Wave5.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(p1.real, false);
  assert.equal(p1.lureNodeRole, null);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'self'), /round/);

  // T2: next round, 2/round
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-45', 2);
  Wave5.recordNoiseCue(rt, { cueId: 'cue-2', nodeRole: 'mouth', real: true });
  assert.equal(Wave5.abilityFromCommand(rt, 'p1', 'self').real, true);
  assert.equal(Wave5.abilityFromCommand(rt, 'p1', 'self').real, true);
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'self'), /round/);

  // T3: next round, 3/round + reveals fake lureNodeRole
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-45', 3);
  Wave5.recordNoiseCue(rt, { cueId: 'cue-3', nodeRole: 'spine', real: false, lureNodeRole: 'corner-b' });
  const p3 = Wave5.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(p3.real, false);
  assert.equal(p3.lureNodeRole, 'corner-b');
  Wave5.abilityFromCommand(rt, 'p1', 'self');
  Wave5.abilityFromCommand(rt, 'p1', 'self');
  assert.throws(() => Wave5.abilityFromCommand(rt, 'p1', 'self'), /round/);
});

test('profession-48 Paramedic: T1-T3 revive 50 HP + 10/20/30 Sanity and T3 removes 10s groggy window', () => {
  const f = rig(2);
  const { rt } = f;

  // T1: 50 HP + 10 Sanity + 10s groggy window
  f.setClass('p1', 'profession-48', 1);
  rt.state.players.p2.health = 0;
  rt.state.players.p2.sanity = 0;
  const r1 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2');
  assert.equal(r1.health, 50);
  assert.equal(r1.sanity, 10);
  assert.equal(r1.groggyMs, 10000);
  assert.equal(Wave5.isReviveGroggy(rt, 'p2'), true);
  f.advance(10000);
  assert.equal(Wave5.isReviveGroggy(rt, 'p2'), false);

  // T2: 50 HP + 20 Sanity + 10s groggy window
  f.setClass('p1', 'profession-48', 2);
  rt.state.players.p2.health = 0;
  rt.state.players.p2.sanity = 0;
  const r2 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2');
  assert.equal(r2.sanity, 20);
  assert.equal(Wave5.isReviveGroggy(rt, 'p2'), true);

  // T3: 50 HP + 30 Sanity + NO groggy window (act immediately)
  f.setClass('p1', 'profession-48', 3);
  rt.state.players.p2.health = 0;
  rt.state.players.p2.sanity = 0;
  const r3 = Wave5.abilityFromCommand(rt, 'p1', 'player:p2');
  assert.equal(r3.sanity, 30);
  assert.equal(r3.groggyMs, 0);
  assert.equal(Wave5.isReviveGroggy(rt, 'p2'), false);
});

test('profession-49 Dentist: T1-T3 +10/+20/+30 weak-point hit chance and T3 +10 weak-point damage', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-49', 1);
  assert.equal(Wave5.modifyAttackHitChance(rt, 'p1', 50, { weakPoint: false }).total, 50);
  assert.equal(Wave5.modifyAttackHitChance(rt, 'p1', 50, { weakPoint: true }).total, 60);
  assert.equal(Wave5.modifyWeakPointDamage(rt, 'p1', 30, { weakPoint: true }).total, 30);

  f.setClass('p1', 'profession-49', 2);
  assert.equal(Wave5.modifyAttackHitChance(rt, 'p1', 50, { weakPoint: true }).total, 70);
  assert.equal(Wave5.modifyWeakPointDamage(rt, 'p1', 30, { weakPoint: true }).total, 30);

  f.setClass('p1', 'profession-49', 3);
  assert.equal(Wave5.modifyAttackHitChance(rt, 'p1', 50, { weakPoint: true }).total, 80);
  assert.equal(Wave5.modifyWeakPointDamage(rt, 'p1', 30, { weakPoint: false }).total, 30);
  assert.equal(Wave5.modifyWeakPointDamage(rt, 'p1', 30, { weakPoint: true }).total, 40);
});

test('Strict per-viewer snapshot redaction and event redaction never leak private profession intel', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p3.effects = { possessed: true };
  rt.state.monsters['dev-haunt'].health = 120;
  rt.state.monsters['goblin-1'] = { id: 'goblin-1', kind: 'swarm-weakling', species: 'goblin', nodeRole: 'hall', nextNode: 'hall', targetId: null };
  const ownedItem = Object.values(rt.state.items)[0];
  ownedItem.owner = 'p1';

  // Generate private intel across multiple professions for p1
  f.setClass('p1', 'profession-15', 3);
  Wave5.abilityFromCommand(rt, 'p1', 'player:p3:possessed');

  f.setClass('p1', 'profession-17', 3);
  Wave5.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');

  f.setClass('p1', 'profession-29', 3);
  Wave5.abilityFromCommand(rt, 'p1', 'drawer');

  f.setClass('p1', 'profession-30', 3);
  Wave5.abilityFromCommand(rt, 'p1', `monster:goblin-1:spine:${ownedItem.id}`);

  f.setClass('p1', 'profession-16', 3);
  Wave5.onItemDiscovered(rt, 'p1', ownedItem.id, { anchorId: 'table-hall' });
  Wave5.recordMonsterPing(rt, { monsterId: 'dev-haunt', nodeRole: 'mouth', baseDurationMs: 5000, speed: 'running', exitDirection: 'spine' });

  f.setClass('p1', 'profession-43', 3);
  Wave5.scheduleHouseEvent(rt, { eventId: 'evt-freeze', eventType: 'freeze', nodeRole: 'corner-a', inMs: 15000 });

  f.setClass('p1', 'profession-19', 3);

  // p1 sees its own private intel & route
  const p1View = Wave5.snapshot(rt, 'p1');
  assert.equal(p1View.privateIntel.length, 2);
  assert.equal(p1View.searchedRooms.length, 1);
  assert.equal(p1View.foundItemAnchors.length, 1);
  assert.equal(p1View.monsterPings.length, 1);
  assert.equal(p1View.revealedHiddenItems.length, 1);
  assert.equal(p1View.carriedDecoyItemId, ownedItem.id);
  assert.ok(p1View.fastestObjectiveRoute);

  // p2 (unrelated player) and null (anonymous) NEVER see p1's private data
  for (const viewerId of ['p2', null]) {
    const otherView = Wave5.snapshot(rt, viewerId);
    assert.deepEqual(otherView.privateIntel, []);
    assert.deepEqual(otherView.searchedRooms, []);
    assert.deepEqual(otherView.foundItemAnchors, []);
    assert.deepEqual(otherView.monsterPings, []);
    assert.deepEqual(otherView.weatherWarnings, []);
    assert.deepEqual(otherView.revealedHiddenItems, []);
    assert.equal(otherView.carriedDecoyItemId, null);
    assert.equal(otherView.fastestObjectiveRoute, null);
  }

  // Event redaction strips all private Wave 5 events for non-actors
  const bartenderEvent = rt.state.events.find(e => e.type === 'wave5-bartender-truth');
  const cashierEvent = rt.state.events.find(e => e.type === 'wave5-cashier-scan');
  const decoyEvent = rt.state.events.find(e => e.type === 'wave5-pet-sitter-decoy');
  assert.equal(Wave5.redactEvent(bartenderEvent, 'p1'), bartenderEvent);
  assert.equal(Wave5.redactEvent(bartenderEvent, 'p2'), null);
  assert.equal(Wave5.redactEvent(cashierEvent, 'p2'), null);
  assert.equal(Wave5.redactEvent(decoyEvent, 'p2'), decoyEvent);
});

test('activateAbility / executeAbility performs full atomic rollback including in-place events splice on failure', () => {
  const f = rig(2);
  const { rt } = f;
  f.setClass('p1', 'profession-19', 3);
  const eventsRef = rt.state.events;
  const eventsBefore = rt.state.events.slice();
  assert.equal(Object.hasOwn(rt.state, Wave5.STORE_KEY), false);

  assert.throws(() => Wave5.executeAbility(rt, 'p1', {
    toNodeRole: 'hall-fork',
    onCommitted() { throw new Error('Simulated Wave 5 commit failure'); }
  }), /Simulated Wave 5 commit failure/);

  assert.equal(Object.hasOwn(rt.state, Wave5.STORE_KEY), false);
  assert.equal(rt.state.players.p1.nodeRole, 'hall');
  assert.equal(rt.state.events, eventsRef);
  assert.deepEqual(rt.state.events, eventsBefore);

  // Subsequent valid call succeeds with full uses intact
  const ok = Wave5.executeAbility(rt, 'p1', { toNodeRole: 'hall-fork' });
  assert.equal(ok.uses, 1);
  assert.equal(rt.state.players.p1.nodeRole, 'hall-fork');
});

test('pack/unpack round-trip, suppressConsequences handling, and deep checkpoint validation rejection', () => {
  const f1 = rig(3);
  const { rt } = f1;
  rt.state.monsters['goblin-1'] = { id: 'goblin-1', kind: 'swarm-weakling', species: 'goblin', nodeRole: 'hall', nextNode: 'hall', targetId: null };
  rt.state.monsters['bot-1'] = { id: 'bot-1', kind: 'normal', species: 'robot', nodeRole: 'spine', nextNode: 'mouth', targetId: null };
  const ownedItem = Object.values(rt.state.items)[0];
  ownedItem.owner = 'p2';

  f1.setClass('p1', 'profession-28', 3);
  f1.setClass('p2', 'profession-30', 3);
  f1.setClass('p3', 'profession-34', 3);

  Wave5.abilityFromCommand(rt, 'p1', 'door:door-hall');
  Wave5.abilityFromCommand(rt, 'p2', `monster:goblin-1:corner-a:${ownedItem.id}`);
  Wave5.onMonsterHit(rt, 'p3', 'bot-1');
  Wave5.scheduleHouseEvent(rt, { eventId: 'evt-1', eventType: 'fire', nodeRole: 'spine', inMs: 15000 });
  Wave5.recordNoiseCue(rt, { cueId: 'cue-1', nodeRole: 'hall', real: false, lureNodeRole: 'mouth' });

  const packed = Wave5.pack(rt);
  assert.equal(Wave5.validateState(packed), true);

  // Round-trip into fresh runtime at same timestamp
  const f2 = rig(3);
  Wave5.unpack(f2.rt, packed);
  assert.equal(Wave5.isDoorOpenedByJanitor(f2.rt, 'door-hall'), true);
  assert.equal(Wave5.canHauntLockDoor(f2.rt, 'door-hall'), false);
  assert.equal(Wave5.activeDecoyLureNode(f2.rt), 'corner-a');
  assert.equal(Wave5.isMonsterMoveDelayed(f2.rt, 'bot-1'), true);
  assert.deepEqual(Wave5.pack(f2.rt), packed);

  // suppressConsequences: true prunes expired decoy without emitting expiry events
  const f3 = rig(3);
  f3.advance(60000);
  const eventsBefore = f3.rt.state.events.length;
  Wave5.unpack(f3.rt, packed, { suppressConsequences: true });
  assert.equal(Wave5.activeDecoyLureNode(f3.rt), null);
  assert.equal(f3.rt.state.events.length, eventsBefore);

  // suppressConsequences: false emits unpack and expiry events
  const f4 = rig(3);
  f4.advance(60000);
  Wave5.unpack(f4.rt, packed, { suppressConsequences: false });
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave5-state-unpacked'));
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave5-pet-sitter-decoy-expired'));

  // Reject malformed / non-plain / prototype-polluted / out-of-bounds checkpoints without mutating state
  const snapshotBefore = Wave5.pack(f2.rt);
  class FakeStore {}
  const badCases = [
    null,
    undefined,
    'bad',
    [],
    new Date(),
    new Map(),
    new FakeStore(),
    Object.assign(structuredClone(packed), { extraKey: 1 }),
    Object.assign(structuredClone(packed), { version: 2 }),
    JSON.parse('{"__proto__":{"polluted":true}}'),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:freeDoorOpen'] = -1; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:freeDoorOpen'] = 101; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:freeDoorOpen'] = NaN; return x; })(),
    (() => { const x = structuredClone(packed); x.openedDoors[0].tier = 4; return x; })(),
    (() => { const x = structuredClone(packed); x.openedDoors[0].tier = 1; x.openedDoors[0].lockImmune = true; return x; })(),
    (() => { const x = structuredClone(packed); x.openedDoors[0].nodeRole = 'fake-attic'; return x; })(),
    (() => { const x = structuredClone(packed); x.monsterDecoys[0].tier = 2; x.monsterDecoys[0].carriedItemId = 'item-1'; return x; })(),
    (() => { const x = structuredClone(packed); x.houseEvents[0].eventType = 'earthquake'; return x; })(),
    (() => { const x = structuredClone(packed); x.barricades.push({ actorId: 'p1', barricadeId: 'b', nodeRole: 'hall', maxHp: 80, hp: 90, breakNoiseSeconds: 0, tier: 3 }); return x; })(),
    (() => { const x = structuredClone(packed); x.dimLights.push({ actorId: 'p1', nodeRole: 'hall', expiresAt: 100, tier: 2 }); return x; })(),
    (() => { const x = structuredClone(packed); x.searchedRooms.p1 = ['hall', 'hall']; return x; })(),
    (() => { const x = structuredClone(packed); x.privateIntel.push({ viewerId: 'p1', kind: 'invented', at: 100, summary: 'x', data: {} }); return x; })()
  ];

  for (const bad of badCases) {
    assert.throws(() => Wave5.unpack(f2.rt, bad), Error);
  }
  assert.deepEqual(Wave5.pack(f2.rt), snapshotBefore);
});
