'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Registry = require('./profession-registry.cjs');
const { layouts } = require('../contract.cjs');
const Wave6a = require('./profession-wave6a.cjs');

const EXPECTED_IDS = [
  'profession-50', 'profession-53', 'profession-54', 'profession-55', 'profession-57', 'profession-59',
  'profession-61', 'profession-63', 'profession-64', 'profession-65', 'profession-66', 'profession-68',
  'profession-72', 'profession-73', 'profession-74', 'profession-76', 'profession-78'
];
const EXPECTED_NAMES = [
  'Veterinarian', 'Physical Therapist', 'Scientist', 'Engineer', 'Data Analyst', 'Lawyer', 'CEO', 'Manager',
  'Accountant', 'Banker', 'Real Estate Agent', 'Salesperson', 'Consultant', 'Influencer Under 10k Followers',
  'Influencer Over 100k Followers', 'YouTuber', 'Journalist'
];
const PASSIVE_ONLY = ['profession-53', 'profession-55', 'profession-61', 'profession-64', 'profession-66', 'profession-76'];

function rig(count = 3, room = layouts[0]) {
  let now = 10000;
  let serial = 0;
  const rt = new ContentRuntime({
    room: structuredClone(room),
    layout: S.fixture(room),
    now: () => now,
    id: () => `w6-${++serial}`
  });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  let round = 1;
  return {
    rt,
    ids,
    setClass(id, classId, tier = 1) {
      rt.state.players[id].classId = classId;
      rt.state.players[id].professionTier = tier;
    },
    // Fresh haunt for the same player at another tier.
    retier(id, classId, tier) {
      Wave6a.reset(rt);
      this.setClass(id, classId, tier);
    },
    nextRound() {
      rt.state.roundKey = `w6-round-${++round}`;
      return Wave6a.tick(rt);
    },
    addGoblin(id = 'goblin-1', nodeRole = 'hall') {
      rt.state.monsters[id] = { id, kind: 'swarm-weakling', species: 'goblin', nodeRole, nextNode: nodeRole, targetId: null };
      return rt.state.monsters[id];
    },
    get now() { return now; },
    advance(ms) {
      now += ms;
      return Wave6a.tick(rt);
    }
  };
}

const events = (rt, type) => rt.state.events.filter(e => e.type === type);
const hiddenItems = rt => Object.values(rt.state.items)
  .filter(it => !it.owner && !it.spent && it.found !== true && C.roles.includes(it.nodeRole))
  .sort((a, b) => (a.id < b.id ? -1 : 1));

test('Wave 6B catalog metadata: 17 source-grounded professions, canonical alignment, zero Math.random/Date.now', () => {
  assert.equal(Wave6a.STORE_KEY, 'professionWave6a');
  assert.equal(Wave6a.DATA.schema, 'profession-wave6a/1');
  assert.equal(Wave6a.DATA.professions.length, 17);
  assert.equal(Wave6a.PROFESSIONS.size, 17);
  assert.deepEqual([...Wave6a.PROFESSION_IDS], EXPECTED_IDS);
  assert.deepEqual(Wave6a.DATA.professions.map(p => p.name), EXPECTED_NAMES);
  assert.equal(Wave6a.activateAbility, Wave6a.executeAbility);
  assert.ok(Object.isFrozen(Wave6a.DATA));
  assert.ok(Object.isFrozen(Wave6a.PROFESSION_IDS));
  assert.ok(Object.isFrozen(Wave6a.PRIVATE_EVENT_TYPES));

  const src = fs.readFileSync(path.join(__dirname, 'profession-wave6a.cjs'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'Must never call Math.random()');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'Must never call Date.now()');
  assert.ok(src.includes("new Proxy({}, { get(_, k) { return require('./catalog.cjs')[k]; } })"), 'catalog lookup must be lazy');

  const fullRoster = JSON.parse(fs.readFileSync(path.join(__dirname, 'full-roster.json'), 'utf8'));
  const rosterById = new Map(fullRoster.professions.map(p => [p.id, p]));
  const sourceDoc = fs.readFileSync(path.join(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8').split('\n');
  const Wave4 = require('./profession-wave4.cjs');
  const Wave5 = require('./profession-wave5.cjs');

  const entries = Wave6a.catalogEntries();
  assert.equal(entries.length, 17);

  for (const entry of entries) {
    assert.ok(!Wave4.PROFESSIONS.has(entry.id), `${entry.id} must not overlap Wave 4 professions`);
    assert.ok(!Wave5.PROFESSIONS.has(entry.id), `${entry.id} must not overlap Wave 5 professions`);
    assert.equal(entry.wave6aProfession, true);
    assert.equal(entry.wave6a, true);
    assert.deepEqual(entry.availableTiers, [1, 2, 3]);
    assert.equal(entry.tiers.length, 3);
    assert.equal(entry.id, `profession-${entry.sourceId}`);

    const canonical = Registry.professions.find(p => p.id === entry.id);
    const fr = rosterById.get(entry.id);
    assert.ok(canonical, `Canonical registry entry missing for ${entry.id}`);
    assert.ok(fr, `full-roster.json entry missing for ${entry.id}`);
    assert.equal(entry.name, canonical.name);
    assert.equal(entry.name, fr.name);

    const def = Wave6a.PROFESSIONS.get(entry.id);
    assert.equal(def.source.sha256, canonical.source.sha256);
    assert.equal(def.source.heading, canonical.source.heading);
    assert.equal(sourceDoc[def.source.headingLine - 1].trim(), def.source.heading, `${entry.id} headingLine must point at its heading`);
    for (const hook of def.hooks) assert.equal(typeof Wave6a[hook], 'function', `${entry.id} hook ${hook} must be exported`);

    for (let i = 0; i < 3; i++) {
      const t = entry.tiers[i];
      assert.equal(t.tier, i + 1);
      assert.equal(t.effectName, canonical.tiers[i].effectName);
      assert.equal(t.effectName, fr.tiers[i].name);
      assert.equal(t.sourceText, canonical.tiers[i].sourceText);
      assert.equal(t.sourceText, fr.tiers[i].effect);
      assert.equal(t.sourceLine, fr.tiers[i].source.line);
      assert.ok(sourceDoc[t.sourceLine - 1].includes(t.sourceText), `${entry.id} T${t.tier} sourceLine must contain its sourceText`);
      assert.ok(t.status === 'implemented' || t.status === 'PENDING_DEPENDENCY');
      assert.ok(Array.isArray(t.requires));
      if (t.status === 'PENDING_DEPENDENCY') {
        assert.ok(t.requires.length > 0, `${entry.id} T${t.tier} PENDING_DEPENDENCY must list requires[]`);
        assert.deepEqual(t.requires, canonical.tiers[i].requires);
      }
      // Every canonical effect number is carried verbatim; the module only adds ability bookkeeping.
      for (const [k, v] of Object.entries(canonical.tiers[i].effects)) assert.deepEqual(t.effects[k], v, `${entry.id} T${t.tier} ${k}`);
      assert.deepEqual(Object.keys(t.effects).filter(k => !(k in canonical.tiers[i].effects)).sort(),
        'ability' in t.effects ? ['ability', 'abilityUses'] : []);
    }
  }

  // Only the registry-implemented YouTuber is reported implemented; the CEO stays spec-blocked.
  assert.deepEqual(entries.filter(e => e.tiers.some(t => t.status === 'implemented')).map(e => e.id), ['profession-76']);
  for (const t of Wave6a.PROFESSIONS.get('profession-61').tiers) {
    assert.equal(t.specBlocked, true);
    assert.equal(t.registryStatus, 'SPEC_BLOCKED');
  }
});

test('lazy catalog proxy: module and catalog load in either order with no circular-dependency warning', () => {
  for (const order of [['./catalog.cjs', './profession-wave6a.cjs'], ['./profession-wave6a.cjs', './catalog.cjs']]) {
    const script = `${order.map(m => `require(${JSON.stringify(m)});`).join('')}`
      + "const W=require('./profession-wave6a.cjs');if(W.catalogEntries().length!==17)process.exit(3);"
      + "W.validateState(W.initialState());process.stdout.write('ok');";
    const run = spawnSync(process.execPath, ['-e', script], { cwd: __dirname, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'ok');
    assert.equal(/circular|warning/i.test(run.stderr), false, run.stderr);
  }
});

test('profession-50 Veterinarian: T1-T3 supporting monsters ignore you 10s/20s/30s per round, T3 one tame follower per haunt', () => {
  const f = rig(2);
  const { rt } = f;
  const goblin = f.addGoblin('goblin-1', 'hall');
  goblin.targetId = 'p1';

  for (const [tier, seconds] of [[1, 10], [2, 20], [3, 30]]) {
    f.retier('p1', 'profession-50', tier);
    // A roaming monster is not an "animal": no calm window, no budget spent.
    assert.deepEqual(Wave6a.onSupportingMonsterApproach(rt, 'p1', 'dev-haunt'), { ignored: false, started: false, expiresAt: null });
    assert.equal(Wave6a.canSupportingMonsterTarget(rt, 'goblin-1', 'p1'), true);

    const start = Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1');
    assert.deepEqual(start, { ignored: true, started: true, expiresAt: f.now + seconds * 1000 });
    assert.equal(Wave6a.isIgnoredBySupportingMonster(rt, 'p1', 'goblin-1'), true);
    assert.equal(Wave6a.isIgnoredBySupportingMonster(rt, 'p1', 'dev-haunt'), false);
    assert.equal(Wave6a.canSupportingMonsterTarget(rt, 'goblin-1', 'p1'), false);
    assert.equal(Wave6a.canSupportingMonsterTarget(rt, 'goblin-1', 'p2'), true, 'they walk past you to another player');
    assert.equal(Wave6a.snapshot(rt, 'p1').animalCalmUntil, start.expiresAt);
    assert.equal(Wave6a.snapshot(rt, 'p2').animalCalmUntil, null);
    assert.equal(Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1').started, false);

    f.advance(seconds * 1000 - 1);
    assert.equal(Wave6a.isIgnoredBySupportingMonster(rt, 'p1', 'goblin-1'), true);
    f.advance(1);
    assert.equal(Wave6a.isIgnoredBySupportingMonster(rt, 'p1', 'goblin-1'), false);
    // Budget is per round: no second window until the next round.
    assert.equal(Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1').ignored, false);
    f.nextRound();
    assert.equal(Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1').started, true);
  }

  // Non-Veterinarian gets nothing.
  assert.equal(Wave6a.onSupportingMonsterApproach(rt, 'p2', 'goblin-1').ignored, false);
  assert.throws(() => Wave6a.onSupportingMonsterApproach(rt, 'p1', 'nope'), /Unknown monster/);

  // T1/T2: no tame follower.
  for (const tier of [1, 2]) {
    f.retier('p1', 'profession-50', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:goblin-1'), /Tier 3/);
  }

  // T3: one supporting monster in your room follows you instead of hunting, once per haunt.
  f.retier('p1', 'profession-50', 3);
  goblin.targetId = 'p1';
  const spec = Wave6a.abilitySpec(rt.state.players.p1);
  assert.equal(spec.action, 'tameFollower');
  assert.equal(spec.uses, 1);
  assert.equal(spec.cadence, 'haunt');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /only tames supporting monsters/);
  f.addGoblin('goblin-far', 'spine');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:goblin-far'), /in your room/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:hall'), /monster:<id>/);
  assert.equal(Wave6a.isMonsterTame(rt, 'goblin-1'), false);

  const tame = Wave6a.abilityFromCommand(rt, 'p1', 'monster:goblin-1');
  assert.deepEqual(tame, { action: 'tameFollower', monsterId: 'goblin-1', followsActorId: 'p1', uses: 1 });
  assert.equal(goblin.targetId, null);
  assert.equal(Wave6a.isMonsterTame(rt, 'goblin-1'), true);
  assert.equal(Wave6a.tameFollowerLeader(rt, 'goblin-1'), 'p1');
  assert.equal(Wave6a.canSupportingMonsterTarget(rt, 'goblin-1', 'p2'), false, 'a tame follower hunts nobody');
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').tameFollowers, [{ monsterId: 'goblin-1', leaderId: 'p1' }]);
  f.addGoblin('goblin-2', 'hall');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:goblin-2'), /exhausted for this haunt/);
  assert.equal(Wave6a.isMonsterTame(rt, 'goblin-2'), false);
});

test('profession-53 Physical Therapist: T1-T3 dodge +10/+20/+20, T3 one automatic grapple break per haunt', () => {
  const f = rig(2);
  const { rt } = f;

  for (const [tier, bonus] of [[1, 10], [2, 20], [3, 20]]) {
    f.retier('p1', 'profession-53', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    assert.deepEqual(Wave6a.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus, total: 15 + bonus });
    assert.equal(Wave6a.modifyDodgeChance(rt, 'p1', 95).total, 100);
    assert.deepEqual(Wave6a.modifyDodgeChance(rt, 'p2', 15), { base: 15, bonus: 0, total: 15 });
  }
  assert.throws(() => Wave6a.modifyDodgeChance(rt, 'p1', NaN), /finite/);

  for (const tier of [1, 2]) {
    f.retier('p1', 'profession-53', tier);
    assert.deepEqual(Wave6a.onMonsterGrapple(rt, 'p1', 'dev-haunt'), { broken: false, automatic: false });
  }

  f.retier('p1', 'profession-53', 3);
  const health = rt.state.players.p1.health;
  assert.throws(() => Wave6a.onMonsterGrapple(rt, 'p1', 'nope'), /Unknown monster/);
  assert.deepEqual(Wave6a.onMonsterGrapple(rt, 'p1', 'dev-haunt'), { broken: true, automatic: true, mightCheck: false, healthCost: 0, uses: 1 });
  assert.equal(rt.state.players.p1.health, health, 'no Health cost');
  assert.equal(events(rt, 'wave6a-pt-grapple-break').length, 1);
  assert.deepEqual(Wave6a.onMonsterGrapple(rt, 'p1', 'dev-haunt'), { broken: false, automatic: false }, 'once per haunt');
  assert.deepEqual(Wave6a.onMonsterGrapple(rt, 'p2', 'dev-haunt'), { broken: false, automatic: false });
});

test('profession-54 Scientist: T1-T3 1/2/3 real-or-fake tests per haunt, T3 one test also reveals the weakness word', () => {
  const f = rig(2);
  const { rt } = f;
  const [localItem] = Object.values(rt.state.items).filter(it => it.nodeRole === 'hall');
  const [remoteItem] = Object.values(rt.state.items).filter(it => it.nodeRole === 'hall-fork');
  const seed = () => {
    Wave6a.recordTestSubject(rt, { subjectId: 'clue-1', kind: 'clue', real: false, nodeRole: 'hall' });
    Wave6a.recordTestSubject(rt, { subjectId: 'clue-far', kind: 'clue', real: true, nodeRole: 'mouth' });
    Wave6a.recordTestSubject(rt, { subjectId: 'noise-1', kind: 'noise', real: true, nodeRole: 'mouth' });
  };
  assert.throws(() => Wave6a.recordTestSubject(rt, { subjectId: 'x', kind: 'rumour', real: true }), /clue, item, or noise/);
  assert.throws(() => Wave6a.recordTestSubject(rt, { subjectId: 'x', kind: 'clue', real: 'yes' }), /boolean/);

  // T1: once per haunt
  f.retier('p1', 'profession-54', 1);
  seed();
  assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 1);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:missing'), /Unknown test subject/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-far'), /same room/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `item:${remoteItem.id}`), /held or in your room/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'rumour:clue-1'), /clue:<id>/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1:weakness'), /Tier 3/);
  const t1 = Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1');
  assert.equal(t1.real, false);
  assert.equal(t1.uses, 1);
  assert.equal(t1.weakness, null);
  assert.equal(t1.summary, 'clue clue-1 is FAKE.');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'noise:noise-1'), /exhausted for this haunt/);

  // T2: twice per haunt; a noise is testable from anywhere, an item only when held or in your room
  f.retier('p1', 'profession-54', 2);
  seed();
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'noise:noise-1').real, true);
  localItem.fake = true;
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', `item:${localItem.id}`).real, false);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1'), /exhausted for this haunt/);
  delete localItem.fake;

  // T3: three per haunt, and one of them also reveals the monster's one-word weakness
  f.retier('p1', 'profession-54', 3);
  seed();
  assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 3);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1:weakness'), /not defined a one-word weakness/);
  rt.state.monsters['dev-haunt'].weakness = 'two words';
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1:weakness'), /not defined a one-word weakness/);
  rt.state.monsters['dev-haunt'].weakness = 'silver';
  remoteItem.owner = 'p1';
  const w = Wave6a.abilityFromCommand(rt, 'p1', `item:${remoteItem.id}:weakness`);
  assert.equal(w.uses, 1, 'failed attempts must not have consumed a test');
  assert.equal(w.real, true);
  assert.equal(w.weakness, 'silver');
  assert.equal(w.weaknessMonsterId, 'dev-haunt');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1:weakness'), /exhausted for this haunt/);
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1').uses, 2, 'failed weakness reveal must roll its test back');
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'noise:noise-1').uses, 3);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'clue:clue-1'), /exhausted for this haunt/);

  // Results are private to the Scientist
  assert.equal(Wave6a.snapshot(rt, 'p1').privateIntel.length, 3);
  assert.equal(Wave6a.snapshot(rt, 'p1').privateIntel[0].data.weakness, 'silver');
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, []);
});

test('profession-55 Engineer: T1-T3 barricades +10/+20/+30 HP (60/70/80), T3 hold takes 1s instead of 2s', () => {
  const f = rig(2);
  const { rt } = f;
  for (const [tier, hp, holdMs] of [[1, 60, 2000], [2, 70, 2000], [3, 80, 1000]]) {
    f.retier('p1', 'profession-55', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    assert.equal(Wave6a.modifyBarricadeHealth(rt, 'p1'), hp);
    assert.equal(Wave6a.modifyBarricadeHealth(rt, 'p1', 50), hp);
    assert.equal(Wave6a.modifyBarricadeHoldMs(rt, 'p1'), holdMs);
    assert.equal(Wave6a.modifyBarricadeHoldMs(rt, 'p1', 2000), holdMs);
    assert.equal(Wave6a.PROFESSIONS.get('profession-55').tiers[tier - 1].effects.barricadeHp, hp);
  }
  assert.equal(Wave6a.modifyBarricadeHealth(rt, 'p2'), 50);
  assert.equal(Wave6a.modifyBarricadeHoldMs(rt, 'p2'), 2000);
  assert.equal(Wave6a.modifyBarricadeHoldMs(rt, 'p1', 500), 500, 'never lengthens an already shorter hold');
  assert.throws(() => Wave6a.modifyBarricadeHealth(rt, 'p1', 0), /positive/);
  assert.equal(Object.hasOwn(rt.state, Wave6a.STORE_KEY) ? Wave6a.pack(rt).usesByHaunt.p1 : undefined, undefined);
});

test('profession-57 Data Analyst: T1 last-known node per round, T2 hidden item anchor per haunt, T3 next node per haunt', () => {
  const f = rig(2);
  const { rt } = f;
  const firstHidden = hiddenItems(rt)[0];

  // T1
  f.retier('p1', 'profession-57', 1);
  const spec1 = Wave6a.abilitySpec(rt.state.players.p1);
  assert.equal(spec1.action, 'lastKnownNode');
  assert.equal(spec1.cadence, 'round');
  assert.equal(spec1.uses, 1);
  assert.deepEqual(spec1.subActions, []);
  const ping = Wave6a.abilityFromCommand(rt, 'p1', undefined);
  assert.equal(ping.action, 'lastKnownNode');
  assert.equal(ping.monsterId, 'dev-haunt');
  assert.equal(ping.nodeRole, rt.state.monsters['dev-haunt'].nodeRole);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'lastKnownNode'), /exhausted for this round/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'hiddenItemAnchor'), /Tier 2/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'nextNode'), /Tier 3/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'teleport'), /must be lastKnownNode/);
  f.nextRound();
  rt.state.monsters['dev-haunt'].nodeRole = 'spine';
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'lastKnownNode:dev-haunt').nodeRole, 'spine');
  f.addGoblin('goblin-1', 'hall');
  f.nextRound();
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'lastKnownNode:goblin-1'), /roaming monster/);

  // T2
  f.retier('p1', 'profession-57', 2);
  assert.deepEqual(Wave6a.abilitySpec(rt.state.players.p1).subActions.map(s => s.action), ['hiddenItemAnchor']);
  const anchor = Wave6a.abilityFromCommand(rt, 'p1', 'hiddenItemAnchor');
  assert.equal(anchor.itemId, firstHidden.id);
  assert.equal(anchor.nodeRole, firstHidden.nodeRole);
  assert.equal(anchor.anchorId, `anchor:${firstHidden.nodeRole}`);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'hiddenItemAnchor'), /exhausted for this haunt/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'nextNode'), /Tier 3/);
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'lastKnownNode').uses, 1);

  // T3
  f.retier('p1', 'profession-57', 3);
  assert.deepEqual(Wave6a.abilitySpec(rt.state.players.p1).subActions.map(s => s.action), ['hiddenItemAnchor', 'nextNode']);
  rt.state.monsters['dev-haunt'].nextNode = 'mouth';
  const next = Wave6a.abilityFromCommand(rt, 'p1', 'nextNode');
  assert.equal(next.nextNode, 'mouth');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'nextNode'), /exhausted for this haunt/);
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'hiddenItemAnchor').itemId, firstHidden.id);
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'lastKnownNode').nodeRole, 'spine');

  // "The Director shows you": private to the analyst
  assert.deepEqual(Wave6a.snapshot(rt, 'p1').privateIntel.map(x => x.kind), ['monsterNextNode', 'hiddenItemAnchor', 'lastKnownNode']);
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, []);
});

test('profession-59 Lawyer: T1-T3 1/2/3 door objections (no re-lock 10s/20s/30s), T2 barricaded door, T3 true yes/no answer', () => {
  const f = rig(2);
  const { rt } = f;

  const stand = nodeRole => { rt.state.players.p1.nodeRole = nodeRole; };

  // T1 Objection
  f.retier('p1', 'profession-59', 1);
  assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 1);
  // Strict locality: only the door of the node you stand at, whatever label is typed.
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:spine'), /stand at the door node/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:cellar-door'), /stand at the door node/);
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { doorId: 'hall', nodeRole: 'spine' }), /stand at the door node/);
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { nodeRole: 'spine' }), /stand at the door node/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:hall:barricaded'), /Tier 2/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterInMyRoom'), /Tier 3/);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall'), true);
  const o1 = Wave6a.abilityFromCommand(rt, 'p1', 'door:hall');
  assert.equal(o1.uses, 1);
  assert.equal(o1.nodeRole, 'hall');
  assert.equal(o1.noRelockUntil, f.now + 10000);
  assert.equal(o1.opensBarricade, false);
  assert.equal(Wave6a.isDoorReopenedByObjection(rt, 'hall'), true);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall'), false);
  assert.equal(Wave6a.isBarricadeOpenedByObjection(rt, 'hall'), false);
  for (const other of C.roles.filter(r => r !== 'hall')) {
    assert.equal(Wave6a.canMonsterRelockDoor(rt, other), true, `no remote door (${other}) is affected`);
  }
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').reopenedDoors, [{ nodeRole: 'hall', noRelockUntil: f.now + 10000, opensBarricade: false }]);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', undefined), /already held open/);
  stand('hall-fork');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', undefined), /exhausted for this haunt/);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall-fork'), true);
  stand('hall');
  f.advance(9999);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall'), false);
  f.advance(1);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall'), true);

  // A T1 Lawyer cannot quietly open a door another profession barricaded.
  const Wave5 = require('./profession-wave5.cjs');
  f.retier('p1', 'profession-59', 1);
  f.setClass('p2', 'profession-33', 1);
  Wave5.executeAbility(rt, 'p2', {});
  assert.equal(Wave5.isBarricadeStanding(rt, 'hall'), true);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:hall'), /Tier 2/);
  const barricadesBefore = structuredClone(rt.state[Wave5.STORE_KEY].barricades);

  // T2 Loophole
  f.retier('p1', 'profession-59', 2);
  const o2 = Wave6a.abilityFromCommand(rt, 'p1', 'door:hall');
  assert.equal(o2.opensBarricade, true, 'standing Carpenter barricade is detected');
  assert.equal(o2.noRelockUntil, f.now + 20000);
  assert.equal(Wave6a.isBarricadeOpenedByObjection(rt, 'hall'), true);
  assert.deepEqual(rt.state[Wave5.STORE_KEY].barricades, barricadesBefore, "never rewrites another module's store");
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:hall'), /already held open/);
  stand('hall-fork');
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { barricaded: true }), /exhausted for this haunt/, 'one barricaded door per haunt');
  const o2b = Wave6a.abilityFromCommand(rt, 'p1', undefined);
  assert.equal(o2b.uses, 2, 'the refused barricade objection must not have consumed an objection');
  assert.equal(o2b.nodeRole, 'hall-fork');
  assert.equal(o2b.opensBarricade, false);
  stand('spine');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:spine'), /exhausted for this haunt/);
  Wave5.reset(rt);

  // T3 Cross-Examine
  f.retier('p1', 'profession-59', 3);
  assert.deepEqual(Wave6a.abilitySpec(rt.state.players.p1).subActions.map(s => s.action), ['barricadeObjection', 'question']);
  for (const [i, nodeRole] of ['hall', 'hall-fork', 'spine'].entries()) {
    stand(nodeRole);
    const o = Wave6a.executeAbility(rt, 'p1', { barricaded: i === 0 });
    assert.equal(o.uses, i + 1);
    assert.equal(o.nodeRole, nodeRole);
    assert.equal(o.opensBarricade, i === 0);
    assert.equal(o.noRelockUntil, f.now + 30000);
  }
  stand('tribute-door');
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /exhausted for this haunt/);
  stand('hall');
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:favouriteColour'), /must be one of/);
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  const q = Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterInMyRoom');
  assert.deepEqual({ action: q.action, questionId: q.questionId, answer: q.answer, uses: q.uses },
    { action: 'crossExamine', questionId: 'monsterInMyRoom', answer: true, uses: 1 });
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterAdjacent'), /exhausted for this haunt/);
  assert.equal(Wave6a.snapshot(rt, 'p1').privateIntel.at(-1).kind, 'directorYesNo');
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, []);

  // Every yes/no answer is the live truth.
  for (const [questionId, arrange, expected] of [
    ['monsterInMyRoom', m => { m.nodeRole = 'mouth'; }, false],
    ['monsterAdjacent', m => { m.nodeRole = 'hall-fork'; }, true],
    ['monsterAdjacent', m => { m.nodeRole = 'mouth'; }, false],
    ['monsterTargetingMe', m => { m.targetId = 'p1'; }, true],
    ['monsterTargetingMe', m => { m.targetId = 'p2'; }, false],
    ['hiddenItemInMyRoom', () => {}, hiddenItems(rt).some(it => it.nodeRole === 'hall')]
  ]) {
    f.retier('p1', 'profession-59', 3);
    arrange(rt.state.monsters['dev-haunt']);
    assert.equal(Wave6a.abilityFromCommand(rt, 'p1', `question:${questionId}`).answer, expected, questionId);
  }
});

test('profession-61 CEO: T1-T3 report the user-locked rule as spec-blocked and never move coins', () => {
  const f = rig(3);
  const { rt } = f;
  for (const id of f.ids) rt.state.players[id].coins = 50;

  for (const tier of [1, 2, 3]) {
    f.retier('p1', 'profession-61', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'steal'), /no active ability/);
    const income = Wave6a.evaluateCeoIncome(rt, 'p1');
    assert.equal(income.applicable, true);
    assert.equal(income.status, 'PENDING_DEPENDENCY');
    assert.equal(income.specBlocked, true);
    assert.equal(income.coinsMoved, 0);
    assert.deepEqual(income.lockedRule, { stealsDenominationPerMinute: true, ownMoneyInterestPercentPerMinute: 20 });
    assert.ok(income.requires.some(r => /tier scaling .* OPEN/.test(r)));
    assert.ok(income.requires.some(r => /proposed, not locked/.test(r)));
    f.advance(180000);
    assert.deepEqual(f.ids.map(id => rt.state.players[id].coins), [50, 50, 50], 'open numbers are not invented');
  }
  assert.deepEqual(Wave6a.evaluateCeoIncome(rt, 'p2'), { applicable: false, status: 'not-applicable', coinsMoved: 0 });
  assert.equal(Object.hasOwn(rt.state, Wave6a.STORE_KEY) && rt.state[Wave6a.STORE_KEY].loans.length > 0, false);
});

test("profession-63 Manager: T1-T3 grouped noise radius 10%/20%/30% smaller for everyone, T3 one silent door per haunt", () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p3.nodeRole = 'spine';

  for (const [tier, total] of [[1, 9], [2, 8], [3, 7]]) {
    f.retier('p1', 'profession-63', tier);
    const mine = Wave6a.modifyNoiseRadius(rt, 'p1', 10);
    assert.deepEqual(mine, { base: 10, multiplier: total / 10, total, grouped: true, managerId: 'p1' });
    assert.equal(Wave6a.modifyNoiseRadius(rt, 'p2', 10).total, total, "everyone's noise radius in the room");
    assert.equal(Wave6a.modifyNoiseRadius(rt, 'p3', 10).total, 10, 'a player in another room is not grouped');
    assert.equal(Wave6a.PROFESSIONS.get('profession-63').tiers[tier - 1].effects.groupedNoiseRadiusMultiplier, total / 10);
  }

  // Alone, the Manager coordinates nobody.
  rt.state.players.p2.nodeRole = 'corner-a';
  assert.deepEqual(Wave6a.modifyNoiseRadius(rt, 'p1', 10), { base: 10, multiplier: 1, total: 10, grouped: false, managerId: null });
  rt.state.players.p2.nodeRole = 'hall';
  // A downed teammate is not a group; a downed Manager coordinates nobody.
  rt.state.players.p2.health = 0;
  assert.equal(Wave6a.modifyNoiseRadius(rt, 'p1', 10).total, 10);
  rt.state.players.p2.health = 100;
  rt.state.players.p1.health = 0;
  assert.equal(Wave6a.modifyNoiseRadius(rt, 'p2', 10).total, 10);
  rt.state.players.p1.health = 100;
  // Two Managers do not stack: the best one applies.
  rt.state.players.p3.nodeRole = 'hall';
  f.setClass('p1', 'profession-63', 1);
  f.setClass('p3', 'profession-63', 3);
  assert.deepEqual(Wave6a.modifyNoiseRadius(rt, 'p2', 10), { base: 10, multiplier: 0.7, total: 7, grouped: true, managerId: 'p3' });
  f.setClass('p3', 'profession-1', 1);

  for (const tier of [1, 2]) {
    f.retier('p1', 'profession-63', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:hall:open'), /Tier 3/);
  }

  f.retier('p1', 'profession-63', 3);
  assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 1);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:spine:open'), /stand at the door node/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:side-door:open'), /stand at the door node/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'door:hall:slam'), /open or close/);
  const door = Wave6a.abilityFromCommand(rt, 'p1', 'door:hall:close');
  assert.deepEqual(door, { action: 'silentDoor', nodeRole: 'hall', operation: 'close', noisePing: false, uses: 1 });
  assert.equal(events(rt, 'wave6a-manager-silent-door')[0].noisePing, false);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'open'), /exhausted for this haunt/);
});

test('profession-64 Accountant: T1-T3 shop 10/20/20 coins cheaper for one item per round, T3 +10 party-night start coins', () => {
  const f = rig(2);
  const { rt } = f;

  for (const [tier, discount] of [[1, 10], [2, 20], [3, 20]]) {
    f.retier('p1', 'profession-64', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    const quote = { base: 25, discount, price: 25 - discount, discountAvailable: true };
    assert.deepEqual(Wave6a.modifyShopPrice(rt, 'p1', 25), quote);
    assert.deepEqual(Wave6a.modifyShopPrice(rt, 'p1', 25), quote, 'quoting never spends the discount');
    assert.equal(Wave6a.snapshot(rt, 'p1').shopDiscount, discount);
    assert.equal(Wave6a.snapshot(rt, 'p2').shopDiscount, 0);
    assert.deepEqual(Wave6a.modifyShopPrice(rt, 'p1', 5), { base: 5, discount: 5, price: 0, discountAvailable: true });
    assert.deepEqual(Wave6a.onShopPurchase(rt, 'p1', 0), { base: 0, discount: 0, price: 0, discountAvailable: true, discountApplied: false });

    assert.deepEqual(Wave6a.onShopPurchase(rt, 'p1', 25), { ...quote, discountApplied: true });
    // One item per round
    assert.deepEqual(Wave6a.modifyShopPrice(rt, 'p1', 25), { base: 25, discount: 0, price: 25, discountAvailable: false });
    assert.equal(Wave6a.onShopPurchase(rt, 'p1', 25).discountApplied, false);
    assert.equal(Wave6a.snapshot(rt, 'p1').shopDiscount, 0);
    f.nextRound();
    assert.equal(Wave6a.modifyShopPrice(rt, 'p1', 25).price, 25 - discount);
  }
  assert.deepEqual(Wave6a.modifyShopPrice(rt, 'p2', 25), { base: 25, discount: 0, price: 25, discountAvailable: false });
  assert.throws(() => Wave6a.modifyShopPrice(rt, 'p1', -1), /non-negative/);

  for (const tier of [1, 2]) {
    f.retier('p1', 'profession-64', tier);
    assert.deepEqual(Wave6a.onPartyNightStart(rt, 'p1'), { granted: false, bonus: 0 });
  }
  f.retier('p1', 'profession-64', 3);
  rt.state.players.p1.coins = 5;
  assert.deepEqual(Wave6a.onPartyNightStart(rt, 'p1'), { granted: true, bonus: 10, coins: 15 });
  assert.deepEqual(Wave6a.onPartyNightStart(rt, 'p1'), { granted: false, bonus: 0 }, 'granted once');
  assert.equal(rt.state.players.p1.coins, 15);
  assert.deepEqual(Wave6a.onPartyNightStart(rt, 'p2'), { granted: false, bonus: 0 });
});

test('profession-65 Banker: T1-T3 borrow 10/20/30 per round, repay or take 10 Sanity damage, T3 +10 on-time interest', () => {
  for (const [tier, amount, bonus] of [[1, 10, 0], [2, 20, 0], [3, 30, 10]]) {
    // Repay on time
    const f = rig(2);
    const { rt } = f;
    f.setClass('p1', 'profession-65', tier);
    const spec = Wave6a.abilitySpec(rt.state.players.p1);
    assert.equal(spec.action, 'borrow');
    assert.equal(spec.cadence, 'round');
    assert.equal(spec.uses, 1);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'repay'), /No outstanding loan/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'embezzle'), /borrow or repay/);
    const loan = Wave6a.abilityFromCommand(rt, 'p1', undefined);
    assert.deepEqual(loan, { action: 'borrow', amount, coins: amount, sanityDamageIfUnpaid: 10, uses: 1 });
    assert.equal(rt.state.players.p1.coins, amount);
    assert.equal(Wave6a.outstandingLoan(rt, 'p1').amount, amount);
    assert.equal(Wave6a.snapshot(rt, 'p1').outstandingLoan.amount, amount);
    assert.equal(Wave6a.snapshot(rt, 'p2').outstandingLoan, null);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'borrow'), /Outstanding loan/);
    const repaid = Wave6a.abilityFromCommand(rt, 'p1', 'repay');
    assert.deepEqual(repaid, { action: 'repay', amount, bonus, coins: bonus });
    assert.equal(Wave6a.outstandingLoan(rt, 'p1'), null);
    assert.equal(rt.state.players.p1.sanity, 100);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'borrow'), /exhausted for this round/);
    assert.equal(Wave6a.onRoundEnd(rt), 0);
    f.nextRound();
    assert.equal(rt.state.players.p1.sanity, 100, 'a repaid loan never costs Sanity');
    assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'borrow').amount, amount);

    // Default at explicit end of round: 10 Sanity damage, the coins stay spent
    const g = rig(2);
    g.setClass('p1', 'profession-65', tier);
    Wave6a.abilityFromCommand(g.rt, 'p1', 'borrow');
    g.rt.state.players.p1.coins = 0;
    assert.throws(() => Wave6a.abilityFromCommand(g.rt, 'p1', 'repay'), /Not enough coins/);
    assert.equal(Wave6a.onRoundEnd(g.rt, 'some-other-round'), 0);
    assert.equal(Wave6a.onRoundEnd(g.rt), 1);
    assert.equal(g.rt.state.players.p1.sanity, 90);
    assert.equal(g.rt.state.players.p2.sanity, 100);
    assert.equal(Wave6a.outstandingLoan(g.rt, 'p1'), null);
    assert.deepEqual(events(g.rt, 'wave6a-banker-default').map(e => [e.actor, e.amount, e.sanityDamage]), [['p1', amount, 10]]);
    assert.equal(Wave6a.onRoundEnd(g.rt), 0, 'a default is charged once');

    // Default detected by tick when the round rolls over; a late repayment is refused
    const h = rig(2);
    h.setClass('p1', 'profession-65', tier);
    Wave6a.abilityFromCommand(h.rt, 'p1', 'borrow');
    h.rt.state.players.p1.sanity = 4;
    h.rt.state.roundKey = 'later-round';
    assert.throws(() => Wave6a.abilityFromCommand(h.rt, 'p1', 'repay'), /past due/);
    assert.equal(Wave6a.tick(h.rt) > 0, true);
    assert.equal(h.rt.state.players.p1.sanity, 0, 'Sanity never goes below 0');
    assert.equal(h.rt.state.players.p1.coins, amount);
  }
});

test('profession-66 Real Estate Agent: T1-T3 reveal 1/2/3 hidden anchors at Haunt start on the TV map, T3 also one hidden item', () => {
  const hiddenAnchors = [
    { anchorId: 'vent-2', kind: 'vent', nodeRole: 'spine' },
    { anchorId: 'door-9', kind: 'door', nodeRole: 'mouth' },
    { anchorId: 'mirror-1', kind: 'mirror', nodeRole: 'hall' },
    { anchorId: 'corner-4', kind: 'corner', nodeRole: 'corner-a' }
  ];
  const sorted = ['corner-4', 'door-9', 'mirror-1', 'vent-2'];

  for (const [tier, count, items] of [[1, 1, 0], [2, 2, 0], [3, 3, 1]]) {
    const f = rig(2);
    const { rt } = f;
    f.setClass('p1', 'profession-66', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    const firstHidden = hiddenItems(rt)[0];

    const out = Wave6a.onHauntStart(rt, { hiddenAnchors });
    assert.equal(out.length, 1);
    assert.equal(out[0].actorId, 'p1');
    assert.deepEqual(out[0].anchors.map(a => a.anchorId), sorted.slice(0, count));
    assert.equal(out[0].unfilledAnchorReveals, 0);
    assert.deepEqual(out[0].items, items ? [{ itemId: firstHidden.id, nodeRole: firstHidden.nodeRole }] : []);
    // "on the TV map": the whole party sees the reveals
    for (const viewer of ['p1', 'p2', null]) {
      assert.equal(Wave6a.snapshot(rt, viewer).hauntStartReveals.length, count + items);
    }
    assert.deepEqual(Wave6a.snapshot(rt, 'p2').hauntStartReveals[0], { revealKind: 'anchor', refId: 'corner-4', anchorKind: 'corner', nodeRole: 'corner-a' });
    assert.deepEqual(Wave6a.onHauntStart(rt, { hiddenAnchors }), [], 'Haunt start happens once');
    assert.equal(events(rt, 'wave6a-real-estate-open-house').length, 1);
  }

  // Without the runtime's unscanned-anchor list nothing is invented: the dependency stays visible.
  const g = rig(2);
  g.setClass('p1', 'profession-66', 2);
  const none = Wave6a.onHauntStart(g.rt);
  assert.deepEqual(none[0].anchors, []);
  assert.equal(none[0].unfilledAnchorReveals, 2);

  // Two agents never reveal the same anchor twice.
  const h = rig(2);
  h.setClass('p1', 'profession-66', 1);
  h.setClass('p2', 'profession-66', 2);
  const both = Wave6a.onHauntStart(h.rt, { hiddenAnchors });
  assert.deepEqual(both.map(r => r.anchors.map(a => a.anchorId)), [['corner-4'], ['door-9', 'mirror-1']]);

  // Bad Director input is rejected before anything is written.
  const k = rig(2);
  k.setClass('p1', 'profession-66', 3);
  assert.throws(() => Wave6a.onHauntStart(k.rt, { hiddenAnchors: [{ anchorId: 'x', kind: 'trapdoor', nodeRole: 'hall' }] }), /door, mirror, vent, or corner/);
  assert.throws(() => Wave6a.onHauntStart(k.rt, { hiddenAnchors: [{ anchorId: 'x', kind: 'door', nodeRole: 'attic' }] }), /unknown spatial role/);
  assert.throws(() => Wave6a.onHauntStart(k.rt, { hiddenAnchors: [hiddenAnchors[0], hiddenAnchors[0]] }), /Duplicate/);
  assert.equal(Object.hasOwn(k.rt.state, Wave6a.STORE_KEY), false);
});

test('profession-68 Salesperson: T1-T3 talk a roamer in your room back to Patrol 10s/20s/30s 1/2/3 times, T3 drops its target', () => {
  for (const [tier, seconds] of [[1, 10], [2, 20], [3, 30]]) {
    const f = rig(2);
    const { rt } = f;
    const monster = rt.state.monsters['dev-haunt'];
    f.setClass('p1', 'profession-68', tier);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, tier);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /in your room/);
    f.addGoblin('goblin-1', 'hall');
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:goblin-1'), /roaming monster/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:nope'), /Unknown monster/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'dev-haunt'), /monster:<id>/);

    monster.nodeRole = 'hall';
    monster.targetId = 'p2';
    for (let use = 1; use <= tier; use++) {
      const deal = Wave6a.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
      assert.equal(deal.uses, use);
      assert.equal(deal.expiresAt, f.now + seconds * 1000);
      assert.equal(deal.dropsTarget, tier === 3);
      assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), true);
      assert.deepEqual(Wave6a.snapshot(rt, 'p2').patrollingMonsterIds, ['dev-haunt']);
      assert.equal(monster.targetId, tier === 3 ? null : 'p2');
      f.advance(seconds * 1000 - 1);
      assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), true);
      f.advance(1);
      assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), false);
      assert.equal(events(rt, 'wave6a-patrol-expired').length, use);
      monster.targetId = 'p2';
    }
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /exhausted for this haunt/);
    assert.equal(monster.nodeRole, 'hall', 'talking a roamer down never teleports it');
  }
});

test('profession-72 Consultant: T1-T3 1/2/3 truthful item comparisons, T2 best room to search, T3 one hidden item anchor', () => {
  const setup = tier => {
    const f = rig(2);
    const { rt } = f;
    f.setClass('p1', 'profession-72', tier);
    const all = Object.values(rt.state.items).sort((a, b) => (a.id < b.id ? -1 : 1));
    const a = all[0];
    const b = all.find(it => it.typeId !== a.typeId);
    const c = all.find(it => it.typeId !== a.typeId && it.typeId !== b.typeId);
    for (const it of [a, b]) { it.owner = 'p1'; it.found = true; }
    return { f, rt, a, b, c };
  };

  // T1
  {
    const { rt, a, b, c } = setup(1);
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 1);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}`), /items:<itemIdA>:<itemIdB>/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${a.id}`), /two different items/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${c.id}`), /your own equipped items/);
    // No Director ruling: the answer cannot be invented, and the use is not spent.
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`), /no usefulness ruling/);
    assert.throws(() => Wave6a.setDirectorItemRanking(rt, ['NOT-AN-ITEM']), /Unknown ranked item type/);
    assert.throws(() => Wave6a.setDirectorItemRanking(rt, [a.typeId, a.typeId]), /Duplicate/);
    Wave6a.setDirectorItemRanking(rt, [b.typeId, a.typeId]);
    const advice = Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`);
    assert.equal(advice.uses, 1);
    assert.equal(advice.moreUsefulItemId, b.id);
    assert.equal(advice.otherItemId, a.id);
    assert.equal(advice.bestRoom, null);
    assert.equal(advice.hiddenItemAnchor, null);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${b.id}:${a.id}`), /exhausted for this haunt/);
    assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, []);
  }

  // T2: an unranked item loses to a ranked one; the best room is the truthful one
  {
    const { rt, a, b } = setup(2);
    Wave6a.setDirectorItemRanking(rt, [a.typeId]);
    const counts = {};
    for (const it of hiddenItems(rt)) counts[it.nodeRole] = (counts[it.nodeRole] || 0) + 1;
    const max = Math.max(...Object.values(counts));
    const advice = Wave6a.abilityFromCommand(rt, 'p1', `items:${b.id}:${a.id}`);
    assert.equal(advice.moreUsefulItemId, a.id);
    assert.equal(advice.bestRoom.hiddenItems, max);
    assert.equal(counts[advice.bestRoom.nodeRole], max);
    assert.equal(advice.hiddenItemAnchor, null);
    assert.equal(Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`).uses, 2);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`), /exhausted for this haunt/);
  }

  // T3: three consults, exactly one hidden item anchor across the haunt
  {
    const { rt, a, b } = setup(3);
    Wave6a.setDirectorItemRanking(rt, [a.typeId, b.typeId]);
    const firstHidden = hiddenItems(rt)[0];
    const first = Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`);
    assert.deepEqual(first.hiddenItemAnchor, { itemId: firstHidden.id, nodeRole: firstHidden.nodeRole, anchorId: `anchor:${firstHidden.nodeRole}` });
    assert.ok(first.bestRoom);
    assert.equal(Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`).hiddenItemAnchor, null);
    assert.equal(Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`).uses, 3);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${a.id}:${b.id}`), /exhausted for this haunt/);
    assert.deepEqual(Wave6a.snapshot(rt, 'p1').privateIntel.map(x => x.kind), ['hiddenItemAnchor', 'itemAdvice', 'itemAdvice', 'itemAdvice']);
  }
});

test('profession-73 Influencer Under 10k: T1-T3 1/2/3 follower warnings, T2 teammate-target warning, T3 one 10s post decoy', () => {
  for (const tier of [1, 2, 3]) {
    const f = rig(3);
    const { rt } = f;
    f.setClass('p1', 'profession-73', tier);
    const monster = rt.state.monsters['dev-haunt'];

    // Too early (more than 10s out) or not heading to the influencer's room: no warning, no use spent.
    assert.deepEqual(Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'hall', 10001), []);
    assert.deepEqual(Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'spine', 5000), []);
    assert.throws(() => Wave6a.onMonsterApproaching(rt, 'nope', 'hall', 5000), /Unknown monster/);
    assert.throws(() => Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'attic', 5000), /unknown spatial role/);

    for (let use = 1; use <= tier; use++) {
      const warned = Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'hall', 10000);
      assert.deepEqual(warned, [{ viewerId: 'p1', monsterId: 'dev-haunt', monsterNodeRole: monster.nodeRole, entersNodeRole: 'hall', etaMs: 10000, uses: use }]);
    }
    assert.deepEqual(Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'hall', 10000), [], `${tier} per haunt`);
    assert.equal(Wave6a.snapshot(rt, 'p1').privateIntel.filter(x => x.kind === 'followerWarning').length, tier);
    assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, [], 'p2 shares the room but has no followers');

    const teammate = Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', 'p2');
    assert.deepEqual(teammate, tier >= 2 ? [{ viewerId: 'p1', monsterId: 'dev-haunt', targetId: 'p2' }] : []);
    assert.deepEqual(Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', 'p1'), [], 'a warning about yourself is not a teammate warning');
    assert.throws(() => Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', 'ghost'), /Unknown target player/);

    if (tier < 3) {
      assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
      assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:mouth'), /Tier 3/);
      continue;
    }
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, 1);
    monster.targetId = 'p2';
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:hall'), /away from the party/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'mouth'), /anchor:<nodeRole>/);
    const decoy = Wave6a.abilityFromCommand(rt, 'p1', 'anchor:corner-b');
    assert.equal(decoy.action, 'followerPostDecoy');
    assert.equal(decoy.decoyNodeRole, 'corner-b');
    assert.equal(decoy.expiresAt, f.now + 10000);
    assert.equal(decoy.losesTrail, false);
    assert.equal(monster.targetId, 'p2', 'a small post distracts; it does not make the monster forget its target');
    assert.equal(Wave6a.activeDecoyLureNode(rt), 'corner-b');
    assert.equal(Wave6a.activeDecoyLureNode(rt, 'dev-haunt'), 'corner-b');
    assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), false);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:mouth'), /exhausted for this haunt/);
    f.advance(10000);
    assert.equal(Wave6a.activeDecoyLureNode(rt), null);
    assert.equal(events(rt, 'wave6a-decoy-expired').length, 1);
  }
});

test('profession-74 Influencer Over 100k: T1-T3 1/2/3 decoy lures away from the party for 10s/20s/30s, T3 monster loses the trail', () => {
  for (const [tier, seconds] of [[1, 10], [2, 20], [3, 30]]) {
    const f = rig(3);
    const { rt } = f;
    const monster = rt.state.monsters['dev-haunt'];
    f.setClass('p1', 'profession-74', tier);
    monster.targetId = 'p2';
    assert.equal(Wave6a.abilitySpec(rt.state.players.p1).uses, tier);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:hall'), /away from the party/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anchor:attic'), /unknown spatial role/);
    f.addGoblin('goblin-1', 'hall');
    assert.throws(() => Wave6a.executeAbility(rt, 'p1', { monsterId: 'goblin-1' }), /roaming monster/);

    // No target: the Director picks the node farthest from the whole party (party is in `hall`).
    const live = Wave6a.abilityFromCommand(rt, 'p1', undefined);
    assert.equal(live.action, 'goingLive');
    assert.equal(live.decoyNodeRole, 'mouth');
    assert.equal(live.monsterId, 'dev-haunt');
    assert.equal(live.expiresAt, f.now + seconds * 1000);
    assert.equal(live.losesTrail, tier === 3);
    assert.equal(monster.targetId, tier === 3 ? null : 'p2');
    assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), tier === 3);
    assert.equal(Wave6a.activeDecoyLureNode(rt), 'mouth');
    assert.deepEqual(Wave6a.snapshot(rt, 'p3').activeDecoys, [{ monsterId: 'dev-haunt', decoyNodeRole: 'mouth', expiresAt: live.expiresAt, losesTrail: tier === 3 }]);

    for (let use = 2; use <= tier; use++) {
      const again = Wave6a.abilityFromCommand(rt, 'p1', 'anchor:corner-b');
      assert.equal(again.uses, use);
      assert.equal(Wave6a.snapshot(rt, 'p1').activeDecoys.length, 1, 'one live decoy per monster');
      assert.equal(Wave6a.activeDecoyLureNode(rt), 'corner-b');
    }
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', undefined), /exhausted for this haunt/);
    f.advance(seconds * 1000);
    assert.equal(Wave6a.activeDecoyLureNode(rt), null);
    assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), false);
  }

  // A party spread over every other node leaves exactly one legal decoy node.
  const g = rig(3);
  g.setClass('p1', 'profession-74', 1);
  g.rt.state.players.p2.nodeRole = 'mouth';
  g.rt.state.players.p3.nodeRole = 'corner-b';
  assert.equal(Wave6a.abilityFromCommand(g.rt, 'p1', undefined).decoyNodeRole, 'tribute-door');
});

test('profession-76 YouTuber: T1 Capture +10 Sanity to self, T2 +20 to the room, T3 +30 to the room and 10s node mark', () => {
  const f = rig(3);
  const { rt } = f;
  const monster = rt.state.monsters['dev-haunt'];
  rt.state.players.p3.nodeRole = 'spine';
  const setSanity = n => { for (const id of f.ids) rt.state.players[id].sanity = n; };
  const sanity = () => f.ids.map(id => rt.state.players[id].sanity);

  f.retier('p1', 'profession-76', 1);
  assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null);
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
  assert.throws(() => Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt'), /not in frame/);
  assert.throws(() => Wave6a.onMonsterCaptured(rt, 'p1', 'nope'), /Unknown monster/);
  monster.nodeRole = 'hall-fork';
  assert.deepEqual(Wave6a.onMonsterCaptured(rt, 'p2', 'dev-haunt'), { applied: false }, 'only the YouTuber films it');

  setSanity(50);
  assert.deepEqual(Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt'), { applied: true, sanity: 10, healedIds: ['p1'], nodeMarkedUntil: null });
  assert.deepEqual(sanity(), [60, 50, 50]);

  f.retier('p1', 'profession-76', 2);
  setSanity(50);
  assert.deepEqual(Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt'), { applied: true, sanity: 20, healedIds: ['p1', 'p2'], nodeMarkedUntil: null });
  assert.deepEqual(sanity(), [70, 70, 50], 'everyone in your room, not the player in another room');
  assert.deepEqual(Wave6a.snapshot(rt, 'p1').capturedNodeMarks, []);

  f.retier('p1', 'profession-76', 3);
  setSanity(80);
  rt.state.players.p2.health = 0;
  const shot = Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt');
  assert.deepEqual(shot, { applied: true, sanity: 30, healedIds: ['p1'], nodeMarkedUntil: f.now + 10000 });
  assert.deepEqual(sanity(), [100, 80, 80], 'capped at 100; a downed teammate is not healed');
  assert.deepEqual(Wave6a.snapshot(rt, 'p1').capturedNodeMarks, [{ monsterId: 'dev-haunt', nodeRole: 'hall-fork', expiresAt: f.now + 10000 }]);
  assert.deepEqual(Wave6a.snapshot(rt, 'p3').capturedNodeMarks, []);
  f.advance(9999);
  assert.equal(Wave6a.snapshot(rt, 'p1').capturedNodeMarks.length, 1);
  f.advance(1);
  assert.deepEqual(Wave6a.snapshot(rt, 'p1').capturedNodeMarks, []);
  // Every capture counts: no per-haunt meter.
  setSanity(10);
  Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt');
  Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt');
  assert.equal(rt.state.players.p1.sanity, 70);
  rt.state.players.p1.health = 0;
  assert.throws(() => Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt'), /living participant/);
});

test('profession-78 Journalist: once per round, T1 true yes/no, T2 true one-word answer, T3 true full-sentence clue', () => {
  const f = rig(2);
  const { rt } = f;
  const firstHidden = hiddenItems(rt)[0];

  // T1 yes/no
  f.retier('p1', 'profession-78', 1);
  const spec = Wave6a.abilitySpec(rt.state.players.p1);
  assert.equal(spec.action, 'deadlineQuestion');
  assert.equal(spec.cadence, 'round');
  assert.equal(spec.uses, 1);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterNode'), /must be one of: monsterInMyRoom/);
  const yn = Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterInMyRoom');
  assert.deepEqual({ answerForm: yn.answerForm, answer: yn.answer, uses: yn.uses }, { answerForm: 'yes/no', answer: false, uses: 1 });
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'monsterAdjacent'), /exhausted for this round/);
  f.nextRound();
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', undefined).answer, true, 'default question is monsterInMyRoom');
  rt.state.monsters['dev-haunt'].nodeRole = 'mouth';

  // T2 one word: a node name, an item name, a monster name
  f.retier('p1', 'profession-78', 2);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterInMyRoom'), /must be one of: monsterNode/);
  const expectedWords = {
    monsterNode: 'mouth',
    monsterName: 'minotaur',
    hiddenItemNode: firstHidden.nodeRole,
    hiddenItemName: C.itemDefinition(firstHidden.typeId).name.trim().replace(/\s+/g, '-')
  };
  for (const questionId of Wave6a.ONE_WORD_QUESTIONS) {
    f.nextRound();
    const word = Wave6a.abilityFromCommand(rt, 'p1', `question:${questionId}`);
    assert.equal(word.answerForm, 'one-word');
    assert.equal(word.answer, expectedWords[questionId], questionId);
    assert.equal(/\s/.test(word.answer), false, 'one word');
  }
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterNode'), /exhausted for this round/);

  // T3 full-sentence clue
  f.retier('p1', 'profession-78', 3);
  f.nextRound();
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monsterNode'), /must be one of: monster, hiddenItem/);
  const clue = Wave6a.abilityFromCommand(rt, 'p1', 'question:monster');
  assert.equal(clue.answerForm, 'sentence-clue');
  assert.equal(clue.answer, 'The minotaur is at mouth right now.');
  f.nextRound();
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'question:hiddenItem').answer,
    `A hidden ${C.itemDefinition(firstHidden.typeId).name} is waiting at ${firstHidden.nodeRole}.`);
  for (const it of hiddenItems(rt)) it.found = true;
  f.nextRound();
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'question:hiddenItem').answer, 'No hidden items remain in the house.');
  delete rt.state.monsters['dev-haunt'];
  f.nextRound();
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'question:monster'), /No roaming monster/);
  assert.equal(Wave6a.abilityFromCommand(rt, 'p1', 'question:hiddenItem').uses, 1, 'the unanswerable question did not spend the round');

  assert.ok(Wave6a.snapshot(rt, 'p1').privateIntel.every(x => x.kind === 'deadlineAnswer'));
  assert.deepEqual(Wave6a.snapshot(rt, 'p2').privateIntel, []);
});

test('passive-only professions expose no ability; unknown, downed and disconnected actors are refused', () => {
  const f = rig(2);
  const { rt } = f;
  for (const id of PASSIVE_ONLY) {
    for (const tier of [1, 2, 3]) {
      f.retier('p1', id, tier);
      assert.equal(Wave6a.abilitySpec(rt.state.players.p1), null, `${id} T${tier}`);
      assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', 'anything'), /no active ability/);
      assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /no active ability/);
    }
  }
  assert.equal(Wave6a.abilitySpec(rt.state.players.p2), null);
  assert.equal(Wave6a.abilitySpec(null), null);
  assert.throws(() => Wave6a.executeAbility(rt, 'p2', {}), /does not hold a Wave 6B profession/);
  assert.throws(() => Wave6a.abilityFromCommand(rt, 'p2', 'borrow'), /does not hold a Wave 6B profession/);
  assert.throws(() => Wave6a.executeAbility(rt, 'ghost', {}), /Connected participant required/);

  f.retier('p1', 'profession-65', 1);
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', []), /plain object/);
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', new Map()), /plain object/);
  rt.state.players.p1.professionTier = 4;
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /does not hold a Wave 6B profession/);
  rt.state.players.p1.professionTier = 1;
  rt.state.players.p1.health = 0;
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /Downed/);
  rt.state.players.p1.health = 100;
  rt.state.players.p1.connected = false;
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', {}), /Connected participant required/);
  assert.equal(rt.state.players.p1.coins, 0);
});

test('no Wave 6B ability relocates a player, and the shared assertCanRelocate gate blocks while movement is blocked', () => {
  const f = rig(3);
  const { rt } = f;
  const monster = rt.state.monsters['dev-haunt'];
  const goblin = f.addGoblin('goblin-1', 'hall');
  const items = Object.values(rt.state.items).sort((a, b) => (a.id < b.id ? -1 : 1));
  const a = items[0];
  const b = items.find(it => it.typeId !== a.typeId);
  a.owner = 'p1';
  b.owner = 'p1';
  Wave6a.setDirectorItemRanking(rt, [a.typeId, b.typeId]);
  Wave6a.recordTestSubject(rt, { subjectId: 'clue-1', kind: 'clue', real: true, nodeRole: 'hall' });
  const where = () => f.ids.map(id => rt.state.players[id].nodeRole);
  const before = where();

  const run = (classId, command, arrange = () => {}) => {
    f.setClass('p1', classId, 3);
    arrange();
    Wave6a.abilityFromCommand(rt, 'p1', command);
    assert.deepEqual(where(), before, `${classId} must not move any player`);
  };
  run('profession-50', 'monster:goblin-1');
  run('profession-54', 'clue:clue-1');
  run('profession-57', 'lastKnownNode');
  run('profession-57', 'nextNode');
  run('profession-59', 'door:hall');
  run('profession-63', 'door:hall:open');
  run('profession-65', 'borrow');
  run('profession-68', 'monster:dev-haunt', () => { monster.nodeRole = 'hall'; });
  run('profession-72', `items:${a.id}:${b.id}`);
  run('profession-73', 'anchor:mouth');
  run('profession-74', 'anchor:corner-b');
  run('profession-78', 'question:monster');
  assert.equal(monster.nodeRole, 'hall', 'decoys and patrol returns steer the monster through hooks, never by teleport');
  assert.equal(goblin.nodeRole, 'hall');

  assert.equal(typeof Wave6a.assertCanRelocate, 'function');
  assert.doesNotThrow(() => Wave6a.assertCanRelocate(rt, 'p1'));
  rt.state.players.p1.effects.floorNap = { completed: false, completeAt: f.now + 5000 };
  assert.throws(() => Wave6a.assertCanRelocate(rt, 'p1'), /movement is blocked/);
  assert.doesNotThrow(() => Wave6a.assertCanRelocate(rt, 'p2'));
});

test('in-place rollback: a failed ability restores store, players, monsters, items and events without swapping references', () => {
  const f = rig(3);
  const { rt } = f;
  const monster = rt.state.monsters['dev-haunt'];
  monster.targetId = 'p2';
  const refs = {
    players: rt.state.players,
    p1: rt.state.players.p1,
    p1Effects: rt.state.players.p1.effects,
    p1Inventory: rt.state.players.p1.inventory,
    monsters: rt.state.monsters,
    monster,
    items: rt.state.items,
    item: Object.values(rt.state.items)[0],
    effects: rt.state.effects,
    events: rt.state.events
  };
  const sameRefs = () => {
    assert.equal(rt.state.players, refs.players);
    assert.equal(rt.state.players.p1, refs.p1);
    assert.equal(rt.state.players.p1.effects, refs.p1Effects);
    assert.equal(rt.state.players.p1.inventory, refs.p1Inventory);
    assert.equal(rt.state.monsters, refs.monsters);
    assert.equal(rt.state.monsters['dev-haunt'], refs.monster);
    assert.equal(rt.state.items, refs.items);
    assert.equal(Object.values(rt.state.items)[0], refs.item);
    assert.equal(rt.state.effects, refs.effects);
    assert.equal(rt.state.events, refs.events);
  };
  const boom = () => { throw new Error('commit failed'); };
  const frozen = () => structuredClone({ players: rt.state.players, monsters: rt.state.monsters, items: rt.state.items, effects: rt.state.effects, events: rt.state.events });

  // 1. No store yet: a failed commit leaves no store behind and the coins un-borrowed.
  f.setClass('p1', 'profession-65', 3);
  let before = frozen();
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { action: 'borrow', onCommitted: boom }), /commit failed/);
  assert.equal(Object.hasOwn(rt.state, Wave6a.STORE_KEY), false);
  assert.deepEqual(frozen(), before);
  sameRefs();

  // 2. Existing store: the store object itself survives and is restored field by field.
  Wave6a.executeAbility(rt, 'p1', { action: 'borrow' });
  const store = rt.state[Wave6a.STORE_KEY];
  const loans = store.loans;
  const packed = Wave6a.pack(rt);
  before = frozen();
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { action: 'repay', onCommitted: boom }), /commit failed/);
  assert.equal(rt.state[Wave6a.STORE_KEY], store, 'store reference is kept');
  assert.equal(rt.state[Wave6a.STORE_KEY].loans, loans, 'nested store arrays are kept');
  assert.deepEqual(Wave6a.pack(rt), packed);
  assert.deepEqual(frozen(), before);
  assert.equal(rt.state.players.p1.coins, 30);
  sameRefs();

  // 3. Monster mutation (T3 Going Live clears the target) is undone on the same monster object.
  f.setClass('p1', 'profession-74', 3);
  before = frozen();
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { onCommitted: boom }), /commit failed/);
  assert.equal(monster.targetId, 'p2');
  assert.equal(Wave6a.activeDecoyLureNode(rt), null);
  assert.deepEqual(Wave6a.pack(rt), packed);
  assert.deepEqual(frozen(), before);
  sameRefs();

  // 4. Validation failures after a partial consume roll back too (second barricade objection).
  f.setClass('p1', 'profession-59', 2);
  // Two plain objections use up the T2 allowance; a third, barricaded one consumes the barricade use
  // first and only then fails on the objection count, so that partial consume must be undone.
  Wave6a.executeAbility(rt, 'p1', {});
  rt.state.players.p1.nodeRole = 'hall-fork';
  Wave6a.executeAbility(rt, 'p1', {});
  rt.state.players.p1.nodeRole = 'spine';
  const afterFirst = Wave6a.pack(rt);
  assert.equal(afterFirst.usesByHaunt['p1:barricadeObjection'], undefined);
  before = frozen();
  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { barricaded: true }), /exhausted for this haunt/);
  assert.equal(rt.state[Wave6a.STORE_KEY].usesByHaunt['p1:barricadeObjection'], undefined);
  assert.deepEqual(Wave6a.pack(rt), afterFirst);
  assert.deepEqual(frozen(), before);
  sameRefs();

  // 5. A passive hook that fails midway (reveal storage full) rolls back as well.
  f.setClass('p3', 'profession-66', 3);
  rt.state[Wave6a.STORE_KEY].hauntStartReveals = Array.from({ length: 62 }, (_, i) => ({
    actorId: 'p3', revealKind: 'anchor', refId: `old-${i}`, anchorKind: 'door', nodeRole: 'hall', revealedAt: 1
  }));
  const fullBefore = Wave6a.pack(rt);
  before = frozen();
  const anchors = ['a', 'b', 'c'].map(x => ({ anchorId: x, kind: 'vent', nodeRole: 'spine' }));
  assert.throws(() => Wave6a.onHauntStart(rt, { hiddenAnchors: anchors }), /capacity reached/);
  assert.deepEqual(Wave6a.pack(rt), fullBefore, 'the consumed openHouse use is rolled back');
  assert.deepEqual(frozen(), before);
  sameRefs();

  // restoreInPlace itself: identity of surviving nested objects/arrays is preserved.
  const inner = { n: 1 };
  const list = [1, 2];
  const target = { keep: inner, list, extra: true };
  Wave6a.restoreInPlace(target, { keep: { n: 0, added: 'x' }, list: [9] });
  assert.equal(target.keep, inner);
  assert.equal(target.list, list);
  assert.deepEqual(target, { keep: { n: 0, added: 'x' }, list: [9] });
});

test('redaction: Director answers reach only the asking player through snapshot, isPrivateEvent and redactEvent', () => {
  const f = rig(4);
  const { rt } = f;
  const monster = rt.state.monsters['dev-haunt'];
  const items = Object.values(rt.state.items).sort((a, b) => (a.id < b.id ? -1 : 1));
  const a = items[0];
  const b = items.find(it => it.typeId !== a.typeId);
  a.owner = 'p1';
  b.owner = 'p1';
  Wave6a.setDirectorItemRanking(rt, [a.typeId, b.typeId]);
  Wave6a.recordTestSubject(rt, { subjectId: 'clue-1', kind: 'clue', real: false, nodeRole: 'hall' });

  const act = (classId, command) => { f.setClass('p1', classId, 3); return Wave6a.abilityFromCommand(rt, 'p1', command); };
  act('profession-54', 'clue:clue-1');
  act('profession-57', 'lastKnownNode');
  act('profession-59', 'question:monsterInMyRoom');
  act('profession-72', `items:${a.id}:${b.id}`);
  act('profession-78', 'question:monster');
  f.setClass('p1', 'profession-73', 3);
  Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'hall', 8000);
  Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', 'p2');
  f.setClass('p1', 'profession-76', 3);
  monster.nodeRole = 'hall-fork';
  Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt');
  // Public counterparts
  f.setClass('p2', 'profession-65', 1);
  Wave6a.abilityFromCommand(rt, 'p2', 'borrow');
  f.setClass('p3', 'profession-74', 1);
  Wave6a.abilityFromCommand(rt, 'p3', undefined);

  const wave = rt.state.events.filter(e => e.type.startsWith('wave6a-'));
  const privateSeen = new Set();
  for (const event of wave) {
    assert.equal(typeof event.actor, 'string');
    if (Wave6a.PRIVATE_EVENT_TYPES.includes(event.type)) {
      privateSeen.add(event.type);
      assert.equal(Wave6a.isPrivateEvent(event), true);
      assert.equal(Wave6a.redactEvent(event, event.actor), event);
      for (const other of ['p2', 'p3', 'p4', 'ghost', null, undefined, '']) {
        if (other === event.actor) continue;
        assert.equal(Wave6a.redactEvent(event, other), null, `${event.type} must not reach ${other}`);
      }
    } else {
      assert.equal(Wave6a.isPrivateEvent(event), false);
      for (const viewer of ['p1', 'p2', 'p4', null]) assert.equal(Wave6a.redactEvent(event, viewer), event);
    }
  }
  assert.deepEqual([...privateSeen].sort(), [...Wave6a.PRIVATE_EVENT_TYPES].sort(), 'every private event type was exercised');
  assert.ok(wave.some(e => e.type === 'wave6a-banker-borrow') && wave.some(e => e.type === 'wave6a-influencer-decoy'));
  assert.equal(Wave6a.isPrivateEvent(null), false);
  assert.equal(Wave6a.isPrivateEvent({ type: 'start' }), false);
  assert.equal(Wave6a.redactEvent(null, 'p1'), null);

  // Snapshot: p1 holds all the intel; nobody else (and no anonymous viewer) sees any of it.
  const mine = Wave6a.snapshot(rt, 'p1');
  assert.deepEqual(mine.privateIntel.map(x => x.kind).sort(),
    ['controlGroupTest', 'deadlineAnswer', 'directorYesNo', 'followerWarning', 'hiddenItemAnchor', 'itemAdvice', 'lastKnownNode', 'teammateTargetWarning']);
  assert.equal(mine.capturedNodeMarks.length, 1);
  assert.equal(mine.outstandingLoan, null);
  for (const viewer of ['p2', 'p3', 'p4', 'ghost', null, undefined]) {
    const snap = Wave6a.snapshot(rt, viewer);
    assert.deepEqual(snap.privateIntel, [], `${viewer} must not see p1 intel`);
    assert.deepEqual(snap.capturedNodeMarks, []);
    assert.equal(snap.animalCalmUntil, null);
    assert.equal(snap.outstandingLoan === null, viewer !== 'p2');
    assert.equal(snap.activeDecoys.length, 1, 'public decoy stays visible to everyone');
    assert.equal(JSON.stringify(snap).includes('clue-1'), false);
  }
  // Snapshots are copies: a client cannot write back into the store.
  mine.privateIntel[0].data.real = 'tampered';
  mine.activeDecoys.length = 0;
  assert.equal(Wave6a.snapshot(rt, 'p1').privateIntel[0].data.real, false);
  assert.equal(Wave6a.snapshot(rt, 'p1').activeDecoys.length, 1);
});

test('lifecycle: outside RUNNING abilities are refused, passives return base values, tick and snapshot are inert', () => {
  const f = rig(2);
  const { rt } = f;
  f.setClass('p1', 'profession-65', 3);
  f.addGoblin('goblin-1', 'hall');
  Wave6a.abilityFromCommand(rt, 'p1', 'borrow');
  rt.state.lifecycle = 'ENDED';
  const packed = Wave6a.pack(rt);

  assert.throws(() => Wave6a.executeAbility(rt, 'p1', { action: 'repay' }), /not running/);
  assert.throws(() => Wave6a.recordTestSubject(rt, { subjectId: 'c', kind: 'clue', real: true }), /not running/);
  assert.throws(() => Wave6a.setDirectorItemRanking(rt, []), /not running/);
  rt.state.roundKey = 'after-the-end';
  assert.equal(Wave6a.tick(rt), 0);
  assert.equal(Wave6a.onRoundEnd(rt), 0);
  assert.equal(rt.state.players.p1.sanity, 100);
  assert.equal(Wave6a.outstandingLoan(rt, 'p1'), null);

  for (const [classId, check] of [
    ['profession-50', () => assert.equal(Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1').ignored, false)],
    ['profession-53', () => assert.equal(Wave6a.modifyDodgeChance(rt, 'p1', 15).total, 15)],
    ['profession-53', () => assert.equal(Wave6a.onMonsterGrapple(rt, 'p1', 'dev-haunt').broken, false)],
    ['profession-55', () => assert.equal(Wave6a.modifyBarricadeHealth(rt, 'p1'), 50)],
    ['profession-55', () => assert.equal(Wave6a.modifyBarricadeHoldMs(rt, 'p1'), 2000)],
    ['profession-63', () => assert.equal(Wave6a.modifyNoiseRadius(rt, 'p1', 10).total, 10)],
    ['profession-64', () => assert.equal(Wave6a.modifyShopPrice(rt, 'p1', 25).price, 25)],
    ['profession-64', () => assert.equal(Wave6a.onPartyNightStart(rt, 'p1').granted, false)],
    ['profession-66', () => assert.deepEqual(Wave6a.onHauntStart(rt, {}), [])],
    ['profession-73', () => assert.deepEqual(Wave6a.onMonsterApproaching(rt, 'dev-haunt', 'hall', 5000), [])],
    ['profession-73', () => assert.deepEqual(Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', 'p2'), [])],
    ['profession-76', () => assert.deepEqual(Wave6a.onMonsterCaptured(rt, 'p1', 'dev-haunt'), { applied: false })]
  ]) {
    f.setClass('p1', classId, 3);
    check();
  }
  assert.equal(Wave6a.isMonsterOnPatrol(rt, 'dev-haunt'), false);
  assert.equal(Wave6a.activeDecoyLureNode(rt), null);
  assert.equal(Wave6a.canMonsterRelockDoor(rt, 'hall'), true);
  assert.equal(Wave6a.isMonsterTame(rt, 'goblin-1'), false);
  assert.deepEqual(Wave6a.snapshot(rt, 'p1'), Wave6a.snapshot({ state: null }, 'p1'));
  assert.deepEqual(Wave6a.pack(rt), packed, 'nothing was written while not RUNNING');
  assert.throws(() => Wave6a.tick({ state: {} }), /Runtime with state and clock/);
  assert.throws(() => Wave6a.tick({ state: {}, now: () => NaN }), /finite non-negative/);

  // ensure() repairs a damaged store shape; reset() starts a clean haunt.
  rt.state.lifecycle = 'RUNNING';
  rt.state[Wave6a.STORE_KEY] = { version: 7, loans: 'bad' };
  assert.deepEqual(Wave6a.ensure(rt), Wave6a.initialState());
  assert.deepEqual(Wave6a.reset(rt), Wave6a.initialState());
  assert.equal(Wave6a.reset({}), null);
});

function richRig() {
  const f = rig(4);
  const { rt } = f;
  const monster = rt.state.monsters['dev-haunt'];
  f.addGoblin('goblin-1', 'hall');
  const items = Object.values(rt.state.items).sort((a, b) => (a.id < b.id ? -1 : 1));
  const a = items[0];
  const b = items.find(it => it.typeId !== a.typeId);
  a.owner = 'p1';
  b.owner = 'p1';
  Wave6a.setDirectorItemRanking(rt, [a.typeId, b.typeId]);
  Wave6a.recordTestSubject(rt, { subjectId: 'clue-1', kind: 'clue', real: false, nodeRole: 'hall' });

  const act = (id, classId, tier, command) => { f.setClass(id, classId, tier); return Wave6a.abilityFromCommand(rt, id, command); };
  f.setClass('p1', 'profession-50', 3);
  Wave6a.onSupportingMonsterApproach(rt, 'p1', 'goblin-1');
  act('p1', 'profession-50', 3, 'monster:goblin-1');
  act('p1', 'profession-54', 3, 'clue:clue-1');
  act('p1', 'profession-57', 2, 'hiddenItemAnchor');
  act('p1', 'profession-59', 2, 'door:hall:barricaded');
  act('p1', 'profession-72', 3, `items:${a.id}:${b.id}`);
  act('p1', 'profession-78', 3, 'question:monster');
  act('p2', 'profession-65', 2, 'borrow');
  monster.nodeRole = 'hall';
  monster.targetId = 'p4';
  act('p3', 'profession-68', 3, 'monster:dev-haunt');
  act('p3', 'profession-74', 3, 'anchor:mouth');
  f.setClass('p4', 'profession-66', 3);
  Wave6a.onHauntStart(rt, { hiddenAnchors: [{ anchorId: 'vent-2', kind: 'vent', nodeRole: 'spine' }] });
  f.setClass('p4', 'profession-76', 3);
  Wave6a.onMonsterCaptured(rt, 'p4', 'dev-haunt');
  f.setClass('p4', 'profession-64', 3);
  Wave6a.onShopPurchase(rt, 'p4', 40);
  Wave6a.onPartyNightStart(rt, 'p4');
  return f;
}

test('checkpoint: pack/unpack round-trips every store list and honours suppressConsequences', () => {
  const f = richRig();
  const { rt } = f;
  const packed = Wave6a.pack(rt);
  for (const key of Object.keys(Wave6a.initialState())) {
    if (key === 'version') continue;
    const value = packed[key];
    assert.ok(Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0, `${key} must be populated by the fixture`);
  }
  assert.equal(Wave6a.validateState(packed), true);
  assert.equal(Wave6a.validateState(packed, { state: rt.state, room: rt.room, now: () => f.now }), true);
  assert.notEqual(packed, rt.state[Wave6a.STORE_KEY]);
  assert.deepEqual(JSON.parse(JSON.stringify(packed)), packed, 'checkpoint is plain JSON');
  assert.deepEqual(Wave6a.pack(rig(2).rt), Wave6a.initialState(), 'absent store packs as the initial state');

  // Same instant, same round: an exact round-trip that keeps working.
  const f2 = rig(4);
  f2.rt.state.roundKey = rt.state.roundKey;
  f2.addGoblin('goblin-1', 'hall');
  const restored = Wave6a.unpack(f2.rt, structuredClone(packed));
  assert.equal(restored, f2.rt.state[Wave6a.STORE_KEY]);
  assert.deepEqual(Wave6a.pack(f2.rt), packed);
  assert.ok(events(f2.rt, 'wave6a-state-unpacked').length === 1);
  assert.equal(Wave6a.isMonsterOnPatrol(f2.rt, 'dev-haunt'), true);
  assert.equal(Wave6a.activeDecoyLureNode(f2.rt), 'mouth');
  assert.equal(Wave6a.isMonsterTame(f2.rt, 'goblin-1'), true);
  assert.equal(Wave6a.canMonsterRelockDoor(f2.rt, 'hall'), false);
  assert.equal(Wave6a.outstandingLoan(f2.rt, 'p2').amount, 20);
  assert.equal(Wave6a.snapshot(f2.rt, 'p1').privateIntel.length, Wave6a.snapshot(rt, 'p1').privateIntel.length);
  f2.setClass('p1', 'profession-54', 3);
  Wave6a.recordTestSubject(f2.rt, { subjectId: 'clue-2', kind: 'clue', real: true, nodeRole: 'hall' });
  assert.equal(Wave6a.executeAbility(f2.rt, 'p1', { subjectKind: 'clue', subjectId: 'clue-2' }).uses, 2, 'use counters survive the checkpoint');

  // Much later, new round, suppressConsequences: timed entries are pruned silently and the unpaid loan
  // is neither charged nor forgiven during the restore.
  const f3 = rig(4);
  f3.addGoblin('goblin-1', 'hall');
  f3.advance(120000);
  f3.rt.state.roundKey = 'a-later-round';
  const eventsBefore = f3.rt.state.events.length;
  Wave6a.unpack(f3.rt, structuredClone(packed), { suppressConsequences: true });
  assert.equal(f3.rt.state.events.length, eventsBefore);
  assert.equal(Wave6a.activeDecoyLureNode(f3.rt), null);
  assert.equal(Wave6a.isMonsterOnPatrol(f3.rt, 'dev-haunt'), false);
  assert.equal(f3.rt.state.players.p2.sanity, 100);
  assert.equal(Wave6a.outstandingLoan(f3.rt, 'p2').amount, 20);
  assert.deepEqual(Wave6a.pack(f3.rt).usesByRound, {}, 'stale round counters are dropped');
  assert.equal(Wave6a.isMonsterTame(f3.rt, 'goblin-1'), true, 'haunt-long state survives');
  f3.advance(1);
  assert.equal(f3.rt.state.players.p2.sanity, 90, 'the next live tick charges the overdue loan');

  // Much later without suppression: expiry and default consequences are emitted on restore.
  const f4 = rig(4);
  f4.addGoblin('goblin-1', 'hall');
  f4.advance(120000);
  f4.rt.state.roundKey = 'a-later-round';
  Wave6a.unpack(f4.rt, structuredClone(packed), { suppressConsequences: false });
  for (const type of ['wave6a-state-unpacked', 'wave6a-decoy-expired', 'wave6a-patrol-expired', 'wave6a-banker-default']) {
    assert.equal(events(f4.rt, type).length, 1, type);
  }
  assert.equal(f4.rt.state.players.p2.sanity, 90);
  assert.throws(() => Wave6a.unpack(f4.rt, structuredClone(packed), 'now'), /plain object/);
});

test('checkpoint validation: malformed, tampered and prototype-polluting stores are rejected without mutating state', () => {
  const f = richRig();
  const { rt } = f;
  const packed = Wave6a.pack(rt);
  const ctx = { state: rt.state, room: rt.room, now: () => f.now };
  const mutate = fn => { const x = structuredClone(packed); fn(x); return x; };
  const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
  class FakeStore {}

  const badCases = [
    null,
    undefined,
    'bad',
    42,
    [],
    new Date(),
    new Map(),
    new FakeStore(),
    polluted,
    Object.assign(structuredClone(packed), { extraKey: 1 }),
    mutate(x => { delete x.loans; }),
    mutate(x => { x.version = 2; }),
    mutate(x => { x.usesByHaunt = []; }),
    mutate(x => { x.loans = {}; }),
    // use counters
    mutate(x => { x.usesByHaunt['p1:objection'] = -1; }),
    mutate(x => { x.usesByHaunt['p1:objection'] = 4; }),
    mutate(x => { x.usesByHaunt['p1:objection'] = 1.5; }),
    mutate(x => { x.usesByHaunt['p1:objection'] = NaN; }),
    mutate(x => { x.usesByHaunt['p1:objection'] = '1'; }),
    mutate(x => { x.usesByHaunt['p1:teleport'] = 1; }),
    mutate(x => { x.usesByHaunt.objection = 1; }),
    mutate(x => { x.usesByRound['p2:borrow'] = 1; }),
    mutate(x => { x.usesByRound['p2:borrow:'] = 1; }),
    mutate(x => { x.usesByRound['p2:borrow:round-1'] = 2; }),
    mutate(x => { x.usesByRound['p2:objection:round-1'] = 1; }),
    // prototype-polluting keys anywhere in the tree
    mutate(x => { x.usesByHaunt = JSON.parse('{"__proto__":1}'); }),
    mutate(x => { x.usesByHaunt['constructor:objection'] = 1; }),
    mutate(x => { x.privateIntel[0].data = JSON.parse('{"constructor":{"prototype":{}}}'); }),
    mutate(x => { x.privateIntel[0].data = JSON.parse('{"nested":{"__proto__":{"admin":true}}}'); }),
    mutate(x => { x.loans[0].actorId = '__proto__'; }),
    mutate(x => { x.monsterDecoys[0].monsterId = 'prototype'; }),
    mutate(x => { x.loans[0] = Object.assign(Object.create({ inherited: 1 }), x.loans[0]); }),
    // per-list shape and tier consistency
    mutate(x => { x.calmWindows[0].tier = 0; }),
    mutate(x => { x.calmWindows[0].expiresAt = -1; }),
    mutate(x => { x.tameFollowers.push({ ...x.tameFollowers[0] }); }),
    mutate(x => { x.tameFollowers[0].extra = true; }),
    mutate(x => { x.testSubjects[0].kind = 'rumour'; }),
    mutate(x => { x.testSubjects[0].real = 1; }),
    mutate(x => { x.testSubjects[0].nodeRole = 'attic'; }),
    mutate(x => { x.doorObjections[0].nodeRole = 'attic'; }),
    mutate(x => { x.doorObjections[0].noRelockUntil += 1; }),
    mutate(x => { x.doorObjections[0].tier = 1; x.doorObjections[0].noRelockUntil = x.doorObjections[0].openedAt + 10000; }),
    mutate(x => { x.doorObjections[0].opensBarricade = 'yes'; }),
    mutate(x => { x.loans[0].amount = 500; }),
    mutate(x => { x.loans[0].tier = 3; }),
    mutate(x => { x.loans.push({ ...x.loans[0] }); }),
    mutate(x => { x.hauntStartReveals[0].anchorKind = 'trapdoor'; }),
    mutate(x => { x.hauntStartReveals[0].revealKind = 'room'; }),
    mutate(x => { x.hauntStartReveals.find(r => r.revealKind === 'item').anchorKind = 'door'; }),
    mutate(x => { x.patrolReturns[0].dropsTarget = false; }),
    mutate(x => { x.patrolReturns[0].tier = 1; }),
    mutate(x => { x.monsterDecoys[0].source = 'profession-1'; }),
    mutate(x => { x.monsterDecoys[0].losesTrail = false; }),
    mutate(x => { x.monsterDecoys[0].source = 'profession-73'; }),
    mutate(x => { x.monsterDecoys[0].decoyNodeRole = 'attic'; }),
    mutate(x => { x.monsterDecoys.push({ ...x.monsterDecoys[0] }); }),
    mutate(x => { x.capturedNodeMarks[0].expiresAt = Infinity; }),
    mutate(x => { x.directorItemRanking.push(x.directorItemRanking[0]); }),
    mutate(x => { x.directorItemRanking.push(7); }),
    mutate(x => { x.privateIntel[0].kind = 'invented'; }),
    mutate(x => { x.privateIntel[0].summary = ''; }),
    mutate(x => { x.privateIntel[0].summary = 'x'.repeat(241); }),
    mutate(x => { x.privateIntel[0].data = []; }),
    mutate(x => { x.privateIntel.find(i => i.kind === 'hiddenItemAnchor').data = {}; }),
    mutate(x => { x.privateIntel = Array.from({ length: 129 }, () => ({ ...x.privateIntel[0] })); }),
    mutate(x => { x.testSubjects = Array.from({ length: 129 }, (_, i) => ({ subjectId: `s${i}`, kind: 'clue', real: true, nodeRole: null })); })
  ];

  const before = Wave6a.pack(rt);
  const stateBefore = structuredClone({ players: rt.state.players, monsters: rt.state.monsters, events: rt.state.events });
  for (const [i, bad] of badCases.entries()) {
    assert.throws(() => Wave6a.validateState(bad), Error, `bad case ${i} must fail validateState`);
    assert.throws(() => Wave6a.validateState(bad, ctx), Error, `bad case ${i} must fail validateState with ctx`);
    assert.throws(() => Wave6a.unpack(rt, bad), Error, `bad case ${i} must fail unpack`);
  }
  assert.deepEqual(Wave6a.pack(rt), before);
  assert.deepEqual(structuredClone({ players: rt.state.players, monsters: rt.state.monsters, events: rt.state.events }), stateBefore);
  assert.equal({}.polluted, undefined);
  assert.equal({}.admin, undefined);
  assert.equal(Object.prototype.inherited, undefined);

  // A damaged live store cannot be packed either.
  rt.state[Wave6a.STORE_KEY].loans[0].amount = 999;
  assert.throws(() => Wave6a.pack(rt), /loan\.amount/);
});

test('checkpoint validation with ctx: ghost actors and ghost monsters are rejected in every list', () => {
  const f = richRig();
  const { rt } = f;
  const packed = Wave6a.pack(rt);
  const ctx = { state: rt.state, room: rt.room, now: () => f.now };
  const mutate = fn => { const x = structuredClone(packed); fn(x); return x; };
  assert.equal(Wave6a.validateState(packed, ctx), true);

  const ghostActors = {
    usesByHaunt: x => { x.usesByHaunt['ghost:objection'] = 1; },
    usesByRound: x => { x.usesByRound['ghost:borrow:round-1'] = 1; },
    calmWindows: x => { x.calmWindows[0].actorId = 'ghost'; },
    tameFollowers: x => { x.tameFollowers[0].actorId = 'ghost'; },
    doorObjections: x => { x.doorObjections[0].actorId = 'ghost'; },
    loans: x => { x.loans[0].actorId = 'ghost'; },
    hauntStartReveals: x => { x.hauntStartReveals[0].actorId = 'ghost'; },
    patrolReturns: x => { x.patrolReturns[0].actorId = 'ghost'; },
    monsterDecoys: x => { x.monsterDecoys[0].actorId = 'ghost'; },
    capturedNodeMarks: x => { x.capturedNodeMarks[0].actorId = 'ghost'; },
    privateIntel: x => { x.privateIntel[0].viewerId = 'ghost'; }
  };
  for (const [key, fn] of Object.entries(ghostActors)) {
    const bad = mutate(fn);
    assert.equal(Wave6a.validateState(bad), true, `${key}: shape alone is valid without ctx`);
    assert.throws(() => Wave6a.validateState(bad, ctx), /Unknown .*: ghost/, `${key}: ghost actor must be rejected with ctx`);
  }

  const ghostMonsters = {
    tameFollowers: x => { x.tameFollowers[0].monsterId = 'ghost-monster'; },
    patrolReturns: x => { x.patrolReturns[0].monsterId = 'ghost-monster'; },
    monsterDecoys: x => { x.monsterDecoys[0].monsterId = 'ghost-monster'; },
    capturedNodeMarks: x => { x.capturedNodeMarks[0].monsterId = 'ghost-monster'; }
  };
  for (const [key, fn] of Object.entries(ghostMonsters)) {
    const bad = mutate(fn);
    assert.equal(Wave6a.validateState(bad), true, `${key}: shape alone is valid without ctx`);
    assert.throws(() => Wave6a.validateState(bad, ctx), /Unknown .*: ghost-monster/, `${key}: ghost monster must be rejected with ctx`);
  }

  // A player or monster that left the session invalidates the checkpoint that still names it.
  const without = structuredClone({ players: rt.state.players, monsters: rt.state.monsters });
  delete without.players.p2;
  assert.throws(() => Wave6a.validateState(packed, { state: without }), /Unknown .*: p2/);
  const noGoblin = structuredClone({ players: rt.state.players, monsters: rt.state.monsters });
  delete noGoblin.monsters['goblin-1'];
  assert.throws(() => Wave6a.validateState(packed, { state: noGoblin }), /Unknown .*: goblin-1/);
  // Inherited names are not session members.
  assert.throws(() => Wave6a.validateState(mutate(x => { x.loans[0].actorId = 'toString'; }), ctx), /Unknown .*: toString/);
  // ctx without players/monsters falls back to shape validation only.
  assert.equal(Wave6a.validateState(mutate(ghostActors.loans), { state: {} }), true);
});

test('inherited object members never resolve as players, monsters or items', () => {
  const f = rig(2);
  const { rt } = f;
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'prototype']) {
    assert.throws(() => Wave6a.executeAbility(rt, name, {}), /Connected participant required/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, name, 'borrow'), /does not hold a Wave 6B profession/);
    assert.equal(Wave6a.abilitySpec(rt.state.players[name]), null);
    f.setClass('p1', 'profession-53', 3);
    assert.throws(() => Wave6a.onMonsterGrapple(rt, 'p1', name), /Unknown monster/);
    assert.equal(Wave6a.modifyDodgeChance(rt, name, 10).bonus, 0);
    f.setClass('p1', 'profession-50', 3);
    assert.throws(() => Wave6a.onSupportingMonsterApproach(rt, 'p1', name), /Unknown monster/);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `monster:${name}`), /Unknown monster|forbidden identifier/);
    f.setClass('p1', 'profession-73', 3);
    assert.throws(() => Wave6a.onMonsterApproaching(rt, name, 'hall', 5000), /Unknown monster/);
    assert.throws(() => Wave6a.onTeammateAboutToBeTargeted(rt, 'dev-haunt', name), /Unknown target player/);
    f.setClass('p1', 'profession-76', 3);
    assert.throws(() => Wave6a.onMonsterCaptured(rt, 'p1', name), /Unknown monster/);
    f.setClass('p1', 'profession-68', 3);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `monster:${name}`), /Unknown monster|forbidden identifier/);
    f.setClass('p1', 'profession-54', 3);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `item:${name}`), /Unknown test subject|forbidden identifier/);
    f.setClass('p1', 'profession-72', 3);
    assert.throws(() => Wave6a.abilityFromCommand(rt, 'p1', `items:${name}:other`), /your own equipped items|forbidden identifier/);
    assert.equal(Wave6a.evaluateCeoIncome(rt, name).applicable, false);
    assert.equal(Wave6a.modifyNoiseRadius(rt, name, 10).total, 10);
    assert.equal(Wave6a.modifyShopPrice(rt, name, 10).price, 10);
    assert.deepEqual(Wave6a.snapshot(rt, name).privateIntel, []);
    assert.equal(Wave6a.snapshot(rt, name).outstandingLoan, null);
  }
  assert.equal(Object.hasOwn(rt.state, Wave6a.STORE_KEY), false, 'nothing was written');
  assert.equal(rt.state.events.some(e => e.type.startsWith('wave6a-')), false);
});
