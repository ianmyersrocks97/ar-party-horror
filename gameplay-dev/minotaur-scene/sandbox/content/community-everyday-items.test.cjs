'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Mod = require('./community-everyday-items.cjs');
const Roster = require('./full-roster.json');
const { layouts } = require('../contract.cjs');

const IDS = ['D180', 'D185', 'D188', 'D189', 'D190', 'D192', 'D193', 'D194', 'D195', 'D197', 'D207', 'D214', 'D230', 'D232', 'D237', 'D241', 'D243', 'D247',
  'D253', 'D254', 'D256', 'D257', 'D265', 'D266', 'D287', 'D288'];
const PASSIVE = ['D230', 'D253'];
const ACTIVE = IDS.filter(id => !PASSIVE.includes(id));
const KEY = Mod.STORE_KEY;
const USED = 'community-everyday-item-used';
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const SECRET = 'SECRET-DIRECTOR-TRUTH';
// Numbers the source columns do not state as plain digits.
const ODD = { D253: { uses: 1 }, D287: { cooldownMs: 10000, durationMs: 10000, sanityCost: 0 }, D288: { cooldownMs: 0, durationMs: 10000, sanityCost: 0 } };

// A real sandbox runtime; the module is not wired into the catalog yet, so item instances are injected by hand.
function rig(count = 3) {
  let now = 1000, serial = 0;
  const room = layouts[0];
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `ce-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const r = {
    rt,
    get now() { return now; },
    give(playerId, typeId, serialNo = '01') {
      const row = Mod.ITEMS.get(typeId), itemId = `r2-${typeId.toLowerCase()}-${serialNo}`;
      rt.state.items[itemId] = { id: itemId, typeId, owner: playerId, nodeRole: null, uses: row.uses, spent: false, found: true, readyAt: 0, effect: null };
      if (!rt.state.players[playerId].inventory.includes(itemId)) rt.state.players[playerId].inventory.push(itemId);
      return itemId;
    },
    use: (playerId, itemId, target) => Mod.useItem(rt, { actorId: playerId, itemId, target }),
    cast(playerId, typeId, target, serialNo = '01') { rt.state.players[playerId].sanity = 100; return r.use(playerId, r.give(playerId, typeId, serialNo), target); },
    advance(ms) { now += ms; return Mod.tick(rt); },
    nextPhase() { rt.state.phaseId = `phase-${++serial}`; return Mod.tick(rt); },
    summary: id => Mod.publicSummary(rt, id),
    director: record => Mod.recordDirector(rt, record),
    monster: () => rt.state.monsters['dev-haunt'],
    player: id => rt.state.players[id],
    events: type => rt.state.events.filter(e => e.type === type),
    usedEvents: () => rt.state.events.filter(e => e.type === USED),
    store: () => rt.state[KEY]
  };
  return r;
}

// How each item is validly used by p1 at the Starting Hall.
const CASES = {
  D180: { target: 'player:p2' },
  D185: { target: 'monster:dev-haunt' },
  D188: { target: 'player:p2' },
  D189: { target: 'self', setup: r => r.director({ kind: 'traitor', recordId: 'p2' }) },
  D190: { target: 'anchor:hall-fork', setup: r => r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' }) },
  D192: { target: 'self' },
  D193: { target: 'carry:p2', setup: r => { r.player('p1').nodeRole = 'hall-fork'; Object.assign(r.player('p2'), { nodeRole: 'hall-fork', health: 0 }); } },
  D194: { target: 'self' },
  D195: { target: 'anchor:hall', setup: r => r.director({ kind: 'mirror', recordId: 'hall', text: `${SECRET} mirror` }) },
  D197: { target: 'self' },
  D207: { target: 'self', setup: r => r.director({ kind: 'weakness', recordId: 'w1', text: `${SECRET} weakness` }) },
  D214: { target: 'supply:bandage' },
  D232: { target: 'self' },
  D237: { target: 'self' },
  D241: { target: 'self' },
  D243: { target: 'self' },
  D247: { target: 'self' },
  D254: { target: 'self' },
  D256: { target: 'anchor:hall-fork', setup: r => r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' }) },
  D257: { target: 'clue', setup: r => r.director({ kind: 'clue', recordId: 'k1', text: `${SECRET} clue` }) },
  D265: { target: 'self', setup: r => r.director({ kind: 'core', recordId: 'core-1', nodeRole: 'spine' }) },
  D266: { target: 'machine:m1', setup: r => r.director({ kind: 'machine', recordId: 'm1', real: false, nodeRole: 'hall' }) },
  D287: { target: 'monster:dev-haunt' },
  D288: { target: 'monster:dev-haunt' }
};

function armed(id, extra = {}) {
  const r = rig();
  CASES[id].setup?.(r);
  extra.setup?.(r);
  return { r, itemId: r.give('p1', id), row: Mod.ITEMS.get(id), target: CASES[id].target };
}

const frozenState = rt => JSON.stringify(rt.state);

test('exactly the 26 lane items, every field grounded in full-roster.json and its cited source file', () => {
  assert.deepEqual([...Mod.ITEMS.keys()], IDS);
  assert.equal(new Set(IDS).size, 26);
  const tables = new Map();
  for (const id of IDS) {
    const row = Mod.ITEMS.get(id), src = Roster.items.find(x => x.id === id);
    assert.ok(src?.rules, `${id} has source rules`);
    assert.ok(!/DROPPED/i.test(`${src.designStatus} ${src.name} ${src.rules.status}`), `${id} not dropped`);
    assert.equal(row.name, src.name);
    assert.equal(row.belief, src.rules.belief);
    assert.equal(row.status, src.rules.status);
    assert.equal(row.uses, ODD[id]?.uses ?? parseInt(src.rules.uses, 10), `${id} uses`);
    assert.equal(row.sanityCost, ODD[id]?.sanityCost ?? parseInt(src.rules.sanityCost, 10), `${id} sanity`);
    assert.equal(row.sourceText, src.rules.primaryEffect, `${id} effect text is verbatim`);
    assert.equal(row.effectText, row.sourceText);
    assert.equal(row.primaryHaunt, src.rules.primaryHaunt);
    assert.equal(row.counterTarget, src.rules.counterTarget);
    assert.deepEqual(row.source, src.rules.source, `${id} source citation`);

    // Duration / cooldown column: "<duration> / <N>s[ cooldown]" or "/ —" for none.
    const [duration, cooldown] = src.rules.durationCooldown.split(' / ');
    const cd = /^(\d+)s(?: cooldown)?$/.exec(cooldown.trim());
    assert.equal(row.cooldownMs, ODD[id]?.cooldownMs ?? (cd ? Number(cd[1]) * 1000 : 0), `${id} cooldown`);
    const timed = /^(?:Reveal |Return )?(\d+)(?:–\d+)?s(?: reveal| no-charge)?$/.exec(duration.trim());
    assert.equal(row.durationMs, timed ? Number(timed[1]) * 1000 : undefined, `${id} duration`);
    if (/^1 phase/.test(duration)) assert.equal(row.lifetime, 'phase', `${id} lasts one phase`);

    // The cited line of the source file really is this item's row.
    if (!tables.has(row.source.file)) tables.set(row.source.file, fs.readFileSync(path.join(REPO_ROOT, row.source.file), 'utf8').split(/\r?\n/));
    const line = tables.get(row.source.file)[row.source.line - 1];
    assert.ok(line.startsWith(`| ${id} | ${row.name}`), `${id} cites its own table row`);
    assert.ok(line.includes(row.sourceText), `${id} table row carries the effect text`);

    assert.ok(Array.isArray(row.blockedClauses) && row.blockedClauses.length > 0 && row.blockedClauses.every(x => typeof x === 'string' && x.length > 20), `${id} records its open clauses`);
    const wired = C.itemDefinition(id);
    assert.ok(!wired || wired.communityEverydayEffect, `${id} not owned by another module`);
  }
  const defs = Mod.itemDefinitions();
  assert.deepEqual(defs.map(d => [d.id, d.communityEverydayEffect, d.cost, d.uses, d.cooldownMs]), IDS.map(id => { const row = Mod.ITEMS.get(id); return [id, true, row.sanityCost, row.uses, row.cooldownMs]; }));
  for (const d of defs) {
    const row = Mod.ITEMS.get(d.id);
    assert.equal(d.source, `${row.source.file}:${row.source.line}`);
    assert.equal(d.effect, row.sourceText);
    assert.equal(d.eligibleScenarios, 'any');
    assert.deepEqual(d.targets, [row.target]);
    assert.deepEqual(d.blockedClauses, row.blockedClauses);
    assert.equal(d.passive === true, PASSIVE.includes(d.id));
  }
  assert.deepEqual(Mod.instanceIds(), IDS.map(id => ({ id: `r2-${id.toLowerCase()}-01`, typeId: id })));
  assert.deepEqual(Mod.ITEM_TYPES, defs);
  assert.deepEqual(Mod.INSTANCE_IDS, Mod.instanceIds());
  assert.ok(Object.isFrozen(Mod.DATA) && Object.isFrozen(Mod.ITEM_TYPES));
  // The source flags the weapon rows SUPERSEDED but they are not DROPPED: they stay, with their pending weapon numbers.
  assert.deepEqual(Mod.ITEMS.get('D287').pendingWeaponMode, { damage: 10, returnMs: 10000 });
  assert.deepEqual(Mod.ITEMS.get('D288').pendingWeaponMode, { damage: 10, stickMs: 10000, teammateSanity: 10 });
});

test('module contract: exports, lazy catalog lookup, no circular warnings, no randomness or wall clock', () => {
  const fns = ['itemDefinitions', 'instanceIds', 'initialState', 'ensure', 'reset', 'tick', 'useItem', 'use', 'applyItem', 'canCross', 'canTarget', 'canApplyStatus',
    'activeLureAnchor', 'consumeHealthBlock', 'capacityBonus', 'meleeDamageBonus', 'isMovementBlocked', 'onMove', 'clearActorHold', 'pack', 'serialize', 'unpack',
    'restore', 'validateState', 'publicSummary', 'snapshot', 'redactEvent'];
  for (const name of fns) assert.equal(typeof Mod[name], 'function', name);
  assert.equal(Mod.STORE_KEY, 'communityEverydayItems');
  assert.equal(Mod.VERSION, 'haunt-community-everyday-items/1');
  assert.equal(Mod.use, Mod.useItem);
  assert.equal(Mod.applyItem, Mod.useItem);
  assert.equal(Mod.serialize, Mod.pack);
  assert.equal(Mod.restore, Mod.unpack);
  assert.equal(Mod.snapshot, Mod.publicSummary);
  assert.deepEqual(Mod.initialState(), Object.fromEntries(['timed', 'phaseEffects', 'readings', 'notices', 'armed', 'crashes', 'supplies', 'unlocks', 'trails', 'director'].map(k => [k, []])));

  const src = fs.readFileSync(path.join(__dirname, 'community-everyday-items.cjs'), 'utf8');
  assert.ok(!/^\s*(?:const|let|var)[^=\n]*=\s*require\(['"]\.\/catalog\.cjs['"]\)/m.test(src.replace(/^\s*\/\/.*$/gm, '')), 'no top-level catalog require');
  assert.ok(!/Math\.random|Date\.now|new Date\(/.test(src.replace(/^\s*\/\/.*$/gm, '')), 'no randomness or wall clock');
  const dir = __dirname;
  const out = execFileSync(process.execPath, ['--trace-warnings', '-e',
    "require('./catalog.cjs'); require('./community-everyday-items.cjs'); const M = require('./community-everyday-items.cjs'); M.itemDefinitions(); process.stdout.write('ok')"], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(out, 'ok');
  const loaded = execFileSync(process.execPath, ['-e', "require('./community-everyday-items.cjs'); process.stdout.write(String(Object.keys(require.cache).some(k => k.endsWith('catalog.cjs'))))"], { cwd: dir, encoding: 'utf8' });
  assert.equal(loaded, 'false', 'loading the module must not load the catalog');
});

for (const id of ACTIVE) {
  test(`${id} activates, spends a use, charges Sanity, starts its cooldown and logs only public fields`, () => {
    const { r, itemId, row, target } = armed(id);
    r.player('p1').sanity = 100;
    const result = r.use('p1', itemId, target);
    assert.equal(result.sourceId, id);
    assert.equal(result.operation, row.operation);
    assert.equal(r.rt.state.items[itemId].uses, row.uses - 1);
    assert.equal(r.rt.state.items[itemId].spent, row.uses === 1);
    assert.equal(r.rt.state.items[itemId].readyAt, r.now + row.cooldownMs);
    const expectedSanity = id === 'D243' ? 100 : 100 - row.sanityCost;
    assert.equal(r.player('p1').sanity, expectedSanity);
    const events = r.usedEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].usesRemaining, row.uses - 1);
    assert.ok(!JSON.stringify(r.rt.state.events).includes(SECRET), 'no Director text in the log');
    if (row.uses === 1) assert.throws(() => r.use('p1', itemId, target), /exhausted/);
    else if (row.cooldownMs > 0) assert.throws(() => r.use('p1', itemId, target), /cooling down/);
  });

  test(`${id} refuses a bad target without charging anything`, () => {
    const { r, itemId } = armed(id);
    r.player('p1').sanity = 100;
    const before = frozenState(r.rt);
    assert.throws(() => r.use('p1', itemId, 'nonsense:zzz'));
    assert.equal(frozenState(r.rt), before);
  });

  test(`${id} rolls back atomically in place when logging fails after every mutation`, () => {
    for (const primed of [true, false]) {
      const { r, itemId, target } = armed(id);
      r.player('p1').sanity = 100;
      if (primed) Mod.ensure(r.rt);
      const store = r.rt.state[KEY], hadStore = Object.hasOwn(r.rt.state, KEY);
      const lists = store ? Object.fromEntries(Object.entries(store).map(([k, v]) => [k, v])) : null;
      const players = { ...r.rt.state.players }, item = r.rt.state.items[itemId], events = r.rt.state.events, monster = r.monster();
      const before = frozenState(r.rt);
      const emit = r.rt.event.bind(r.rt);
      r.rt.event = (type, ...rest) => { if (type === USED) throw Error('log failed'); return emit(type, ...rest); };
      assert.throws(() => r.use('p1', itemId, target), /log failed/);
      r.rt.event = emit;
      assert.equal(frozenState(r.rt), before, `${id} state restored (primed ${primed})`);
      assert.equal(Object.hasOwn(r.rt.state, KEY), hadStore);
      assert.equal(r.rt.state[KEY], store, 'store object identity kept');
      if (lists) for (const [k, v] of Object.entries(lists)) assert.equal(r.rt.state[KEY][k], v, `list ${k} identity kept`);
      for (const [pid, p] of Object.entries(players)) assert.equal(r.rt.state.players[pid], p, `player ${pid} identity kept`);
      assert.equal(r.rt.state.items[itemId], item);
      assert.equal(r.rt.state.events, events);
      assert.equal(r.monster(), monster);
      assert.equal(r.usedEvents().length, 0);
    }
  });
}

test('use guards: running scenario, connected owner, alive, owned item, sanity, exhausted, clock, passive refusal', () => {
  const r = rig();
  const belt = r.give('p1', 'D194');
  r.player('p1').sanity = 100;
  assert.throws(() => Mod.useItem(r.rt, { actorId: 'zz', itemId: belt, target: 'self' }), /Connected participant/);
  assert.throws(() => r.use('p2', belt, 'self'), /not owned/);
  r.player('p1').health = 0;
  assert.throws(() => r.use('p1', belt, 'self'), /Downed/);
  r.player('p1').health = 100;
  r.player('p1').connected = false;
  assert.throws(() => r.use('p1', belt, 'self'), /Connected/);
  r.player('p1').connected = true;
  const crown = r.give('p1', 'D188');
  r.player('p1').sanity = 14;
  assert.throws(() => r.use('p1', crown, 'player:p2'), /Insufficient Sanity/);
  assert.equal(r.player('p1').sanity, 14);
  r.rt.state.items[belt].uses = 0;
  assert.throws(() => r.use('p1', belt, 'self'), /exhausted/);
  for (const id of PASSIVE) assert.throws(() => r.cast('p1', id, 'self'), /passive/, id);
  r.rt.state.lifecycle = 'READY';
  assert.throws(() => r.use('p1', belt, 'self'), /not running/);
  r.rt.state.lifecycle = 'RUNNING';
  const stub = { ...r.rt, state: r.rt.state, now: () => NaN };
  assert.throws(() => Mod.useItem(stub, { actorId: 'p1', itemId: crown, target: 'player:p2' }), /Invalid runtime clock/);
  assert.throws(() => r.use('p1', crown, { not: 'a string' }), /Invalid item target/);
});

test('D180 Tax Cut Document: the next paid cast by the teammate is free, once, then gone', () => {
  const r = rig();
  const res = r.cast('p1', 'D180', 'player:p2');
  assert.equal(res.teammateId, 'p2');
  assert.equal(r.summary('p2').freeCastWaiting, true);
  assert.equal(r.summary('p1').freeCastWaiting, false);
  assert.equal(Mod.consumeSpellDiscount(r.rt, 'p1', 10), null, 'giver is not the beneficiary');
  assert.equal(Mod.consumeSpellDiscount(r.rt, 'p2', 0), null);
  assert.deepEqual(Mod.consumeSpellDiscount(r.rt, 'p2', 15), { free: true, saved: 15, sourceId: 'D180' });
  assert.equal(Mod.consumeSpellDiscount(r.rt, 'p2', 15), null);
  assert.equal(r.events('community-everyday-discount-spent').length, 1);
  const item = r.rt.state.items['r2-d180-01'];
  assert.equal(item.uses, 1);
  // Guards.
  assert.throws(() => r.cast('p1', 'D180', 'player:p1', '02'), /different connected living teammate/);
  assert.throws(() => r.cast('p1', 'D180', 'player:ghost', '02'), /different connected living teammate/);
  r.player('p3').health = 0;
  assert.throws(() => r.cast('p1', 'D180', 'player:p3', '02'), /living teammate/);
  r.cast('p1', 'D180', 'player:p2', '03');
  assert.throws(() => r.cast('p1', 'D180', 'player:p2', '04'), /already has a free cast/);
});

test('D185 Stonewall Brick: tells only the thrower whether a monster or view is a Director fake', () => {
  const r = rig();
  let res = r.cast('p1', 'D185', 'monster:dev-haunt');
  assert.equal(res.isFake, false, 'the verdict goes back to the thrower only');
  assert.equal(r.usedEvents()[0].isFake, undefined, 'and never into the log');
  assert.equal(r.summary('p1').readings[0].isFake, false);
  assert.equal(r.summary('p1').readings[0].kind, 'truth-test');
  assert.deepEqual(r.summary('p2').readings, []);
  r.director({ kind: 'decoy', recordId: 'ghost-1', real: false, nodeRole: 'spine' });
  r.director({ kind: 'view', recordId: 'v1', text: `${SECRET} view`, real: false });
  r.director({ kind: 'view', recordId: 'v2', text: 'plain wall', real: true });
  r.advance(15000);
  r.cast('p1', 'D185', 'monster:ghost-1');
  assert.equal(r.summary('p1').readings[0].isFake, true);
  r.advance(15000);
  r.cast('p1', 'D185', 'view:v1');
  assert.equal(r.summary('p1').readings[0].isFake, true);
  assert.equal(r.summary('p1').readings[0].targetKind, 'view');
  r.advance(15000);
  r.cast('p1', 'D185', 'view:v2', '02');
  assert.equal(r.summary('p1').readings[0].isFake, false);
  assert.ok(!JSON.stringify(r.rt.state.events).includes(SECRET));
  assert.throws(() => r.cast('p1', 'D185', 'view:nope', '03'), /no such view/);
  assert.throws(() => r.cast('p1', 'D185', 'monster:nobody', '03'), /Unknown monster/);
  assert.equal(r.player('p1').sanity, 100);
});

test('D188 Drag Crown: a disguise for one phase, hidden from everyone but the wearer', () => {
  const r = rig();
  assert.equal(Mod.disguiseAs(r.rt, 'p1'), null);
  r.cast('p1', 'D188', 'player:p2');
  assert.equal(Mod.disguiseAs(r.rt, 'p1'), 'p2');
  assert.equal(r.summary('p1').disguised, true);
  assert.equal(r.summary('p2').disguised, false);
  const event = r.usedEvents()[0];
  assert.equal(event.target, undefined, 'the chosen double is never logged');
  assert.equal(JSON.stringify(event).includes('p2'), false);
  for (const viewer of ['p1', 'p3']) assert.equal(JSON.stringify(Mod.redactEvent({ ...event, asPlayerId: 'p2' }, viewer)).includes('p2'), false);
  assert.throws(() => r.cast('p1', 'D188', 'player:p3', '02'), /already active/);
  r.player('p2').connected = false;
  assert.equal(Mod.disguiseAs(r.rt, 'p1'), null, 'a gone double no longer fools anyone');
  r.player('p2').connected = true;
  r.nextPhase();
  assert.equal(Mod.disguiseAs(r.rt, 'p1'), null);
  assert.throws(() => r.cast('p1', 'D188', 'player:p1', '03'), /different connected living player/);
});

test('D189 Coming Out Letter: the traitor mark shows to the reader alone for 10s', () => {
  const { r, itemId } = armed('D189');
  assert.throws(() => rig().cast('p1', 'D189', 'self'), /marked no traitor/);
  r.player('p1').sanity = 100;
  r.use('p1', itemId, 'self');
  const mine = r.summary('p1').reveals;
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].traitorIds, ['p2']);
  assert.equal(mine[0].kind, 'traitor-mark');
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.ok(!JSON.stringify(r.rt.state.events).includes('traitorIds'));
  r.advance(9999);
  assert.equal(r.summary('p1').reveals.length, 1);
  r.advance(1);
  assert.equal(r.summary('p1').reveals.length, 0);
  assert.equal(r.store().timed.length, 0);
});

test('D190 Community Center Key and D256 Key Ring: free unlock of a locked anchor, with the differences between door and path', () => {
  const r = rig();
  r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' });
  r.director({ kind: 'lock', recordId: 'corner-a', lockKind: 'path' });
  r.director({ kind: 'lock', recordId: 'mouth', lockKind: 'door' });
  assert.equal(Mod.isAnchorLocked(r.rt, 'hall-fork'), true);
  assert.deepEqual(r.summary('p2').lockedAnchors.sort(), ['corner-a', 'hall-fork', 'mouth']);
  assert.throws(() => r.cast('p1', 'D256', 'anchor:corner-a'), /door or blocked path of that kind/);
  assert.throws(() => r.cast('p1', 'D190', 'anchor:mouth'), /Stand at or beside/);
  assert.throws(() => r.cast('p1', 'D190', 'anchor:spine'), /door or blocked path/);
  assert.equal(r.cast('p1', 'D190', 'anchor:corner-a').anchorId, 'corner-a');
  assert.equal(Mod.isAnchorUnlocked(r.rt, 'corner-a'), true);
  assert.equal(Mod.isAnchorLocked(r.rt, 'corner-a'), false);
  r.advance(20000);
  r.cast('p1', 'D256', 'anchor:hall-fork');
  assert.deepEqual(r.summary('p3').unlockedAnchors.sort(), ['corner-a', 'hall-fork']);
  assert.throws(() => r.cast('p1', 'D190', 'anchor:hall-fork', '02'), /already unlocked/);
  assert.equal(r.player('p1').sanity, 100, 'D256 is free');
});

test('D192 Pre-Workout Scoop: next channel is instant, then channels take 50% longer for one phase', () => {
  const r = rig();
  assert.equal(Mod.consumeInstantChannel(r.rt, 'p1'), null);
  r.cast('p1', 'D192', 'self');
  assert.equal(r.summary('p1').instantChannelArmed, true);
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p1'), 1);
  assert.throws(() => r.cast('p1', 'D192', 'self', '02'), /already armed/);
  assert.deepEqual(Mod.consumeInstantChannel(r.rt, 'p2'), null);
  assert.deepEqual(Mod.consumeInstantChannel(r.rt, 'p1'), { instant: true, crashMultiplier: 1.5, sourceId: 'D192' });
  assert.equal(Mod.consumeInstantChannel(r.rt, 'p1'), null);
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p1'), 1, 'the burst phase itself is not crashed');
  r.nextPhase();
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p1'), 1.5);
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p2'), 1);
  assert.equal(r.summary('p1').channelTimeMultiplier, 1.5);
  r.advance(1000);
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p1'), 1.5, 'still the crash phase');
  r.nextPhase();
  assert.equal(Mod.channelTimeMultiplier(r.rt, 'p1'), 1);
  assert.equal(r.store().crashes.length, 0);
});

test('D193 Lifting Belt: carries a downed teammate to the Hall in one step with no channel penalty', () => {
  const { r, itemId } = armed('D193');
  r.player('p1').sanity = 100;
  const res = r.use('p1', itemId, 'carry:p2');
  assert.equal(res.toNode, 'hall');
  assert.equal(res.channelPenaltyMs, 0);
  assert.equal(r.player('p1').nodeRole, 'hall');
  assert.equal(r.player('p2').nodeRole, 'hall');
  assert.equal(r.player('p2').health, 0, 'still downed');
  // Guards on fresh rigs.
  const live = rig();
  live.give('p1', 'D193');
  live.player('p1').nodeRole = 'hall-fork';
  live.player('p2').nodeRole = 'hall-fork';
  assert.throws(() => live.use('p1', 'r2-d193-01', 'carry:p2'), /not downed/);
  live.player('p2').health = 0;
  live.player('p2').nodeRole = 'spine';
  assert.throws(() => live.use('p1', 'r2-d193-01', 'carry:p2'), /Stand with the downed/);
  live.player('p2').nodeRole = 'hall-fork';
  live.rt.state.objective.holds.p1 = { holdId: 'h' };
  assert.throws(() => live.use('p1', 'r2-d193-01', 'carry:p2'), /objective hold/);
  delete live.rt.state.objective.holds.p1;
  live.player('p1').nodeRole = 'spine';
  live.player('p2').nodeRole = 'spine';
  assert.throws(() => live.use('p1', 'r2-d193-01', 'carry:p2'), /neighbouring anchor/);
  assert.throws(() => live.use('p1', 'r2-d193-01', 'carry:p1'), /Unknown teammate/);
  assert.equal(live.player('p2').nodeRole, 'spine');
});

test('D194 Gym Bag, D230 Tote Bag, D253 Purse: extra slots, passive slots follow ownership', () => {
  const r = rig();
  assert.equal(Mod.capacityBonus(r.rt, 'p1'), 0);
  r.cast('p1', 'D194', 'self');
  assert.equal(Mod.capacityBonus(r.rt, 'p1'), 1);
  assert.equal(r.summary('p1').extraItemSlots, 1);
  assert.equal(Mod.capacityBonus(r.rt, 'p2'), 0);
  assert.throws(() => r.cast('p1', 'D194', 'self', '02'), /already active/);
  r.nextPhase();
  assert.equal(Mod.capacityBonus(r.rt, 'p1'), 0);
  // Passive: owning the bag is wearing it; dropping it hands the slot back.
  const tote = r.give('p2', 'D230'), purse = r.give('p2', 'D253');
  assert.equal(Mod.capacityBonus(r.rt, 'p2'), 3);
  assert.equal(Mod.instantRetrieval(r.rt, 'p2'), true);
  assert.equal(Mod.instantRetrieval(r.rt, 'p1'), false);
  assert.equal(r.summary('p2').instantRetrieval, true);
  r.rt.state.items[purse].owner = null;
  r.player('p2').inventory = r.player('p2').inventory.filter(x => x !== purse);
  assert.equal(Mod.capacityBonus(r.rt, 'p2'), 1);
  assert.equal(Mod.instantRetrieval(r.rt, 'p2'), false);
  r.player('p2').inventory = [];
  assert.equal(Mod.capacityBonus(r.rt, 'p2'), 0);
  void tote;
  // Works with no store at all and outside a running scenario.
  const bare = rig();
  bare.give('p1', 'D253');
  assert.equal(Mod.capacityBonus(bare.rt, 'p1'), 2);
  bare.rt.state.lifecycle = 'READY';
  assert.equal(Mod.capacityBonus(bare.rt, 'p1'), 0);
  // Tote and purse are not spent or cooled by anything.
  assert.equal(bare.rt.state.items['r2-d253-01'].uses, 1);
});

test('D195 Mirror Selfie: the true reflection shows for 10s, only at a Director mirror anchor, only to the holder', () => {
  const r = rig();
  assert.throws(() => r.cast('p1', 'D195', 'anchor:hall'), /no mirror at this anchor/);
  assert.throws(() => r.cast('p1', 'D195', 'anchor:spine'), /Stand at your mirror anchor/);
  r.director({ kind: 'mirror', recordId: 'hall', text: `${SECRET} true face` });
  r.cast('p1', 'D195', 'anchor:hall');
  const reveal = r.summary('p1').reveals[0];
  assert.equal(reveal.kind, 'mirror');
  assert.equal(reveal.trueReflection, `${SECRET} true face`);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.ok(!JSON.stringify(r.rt.state.events).includes(SECRET));
  assert.deepEqual(r.summary('p2').availableDirectorTargets.mirrorAnchors, ['hall']);
  r.advance(10000);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D197 Chalk Hands: nothing can be knocked or stolen from the holder for one phase', () => {
  const r = rig();
  assert.equal(Mod.blocksDisarm(r.rt, 'p1'), false);
  r.cast('p1', 'D197', 'self');
  assert.equal(Mod.blocksDisarm(r.rt, 'p1'), true);
  assert.equal(Mod.blocksDisarm(r.rt, 'p2'), false);
  assert.equal(r.summary('p1').chalkGrip, true);
  assert.throws(() => r.cast('p1', 'D197', 'self', '02'), /already active/);
  r.nextPhase();
  assert.equal(Mod.blocksDisarm(r.rt, 'p1'), false);
});

test('D207 Old Head\'s Word: one true weakness hint, only the holder reads it, refused without a Director hint', () => {
  const r = rig();
  assert.throws(() => r.cast('p1', 'D207', 'self'), /no weakness hint/);
  assert.equal(r.player('p1').sanity, 100);
  r.director({ kind: 'weakness', recordId: 'w1', text: `${SECRET} salt` });
  r.cast('p1', 'D207', 'self');
  assert.equal(r.player('p1').sanity, 80);
  assert.equal(r.summary('p1').readings[0].text, `${SECRET} salt`);
  assert.equal(r.summary('p1').readings[0].kind, 'weakness');
  assert.deepEqual(r.summary('p2').readings, []);
  assert.ok(!JSON.stringify(r.rt.state.events).includes(SECRET));
  assert.equal(Mod.directorRecords(r.rt).find(x => x.kind === 'weakness').used, true);
  assert.throws(() => r.cast('p2', 'D207', 'self', '02'), /no weakness hint/, 'a used hint cannot be read twice');
  r.nextPhase();
  assert.deepEqual(r.summary('p1').readings, []);
});

test('D214 Backpack of Everything: scavenged battery, bandage or food waits as a private grant until claimed', () => {
  const r = rig();
  const itemId = r.give('p1', 'D214');
  r.player('p1').sanity = 100;
  const res = r.use('p1', itemId, 'supply:battery');
  assert.equal(res.supply, 'battery');
  assert.equal(r.usedEvents()[0].supply, undefined);
  assert.equal(JSON.stringify(r.rt.state.events).includes('battery'), true, 'only the target string mentions it');
  assert.deepEqual(r.summary('p1').supplies, ['battery']);
  assert.deepEqual(r.summary('p2').supplies, []);
  r.advance(30000);
  assert.throws(() => r.use('p1', itemId, 'supply:grenade'), /Choose battery, bandage or food/);
  r.use('p1', itemId, 'supply:food');
  assert.equal(Mod.claimSupply(r.rt, 'p2', 'battery'), null);
  assert.equal(Mod.claimSupply(r.rt, 'p1', 'bandage'), null);
  assert.equal(Mod.claimSupply(r.rt, 'p1', 'nope'), null);
  assert.deepEqual(Mod.claimSupply(r.rt, 'p1', 'battery'), { granted: true, supply: 'battery', sourceId: 'D214' });
  assert.equal(Mod.claimSupply(r.rt, 'p1', 'battery'), null);
  assert.deepEqual(r.summary('p1').supplies, ['food']);
  const claimed = r.events('community-everyday-supply-claimed')[0];
  assert.equal(Mod.redactEvent(claimed, 'p1').supply, 'battery');
  assert.equal(Mod.redactEvent(claimed, 'p2').supply, undefined);
  r.advance(30000);
  r.use('p1', itemId, 'supply:bandage');
  assert.equal(r.rt.state.items[itemId].uses, 0);
});

test('D232 Dead Phone: one fake-teammate message or Director lure never arrives', () => {
  const r = rig();
  r.cast('p1', 'D232', 'self');
  assert.equal(r.summary('p1').messageBlockArmed, true);
  assert.equal(Mod.interceptMessage(r.rt, { recipientId: 'p2', kind: 'fake-teammate-message' }), null);
  assert.equal(Mod.interceptMessage(r.rt, { recipientId: 'p1', kind: 'whisper' }), null, 'only the two named kinds');
  assert.deepEqual(Mod.interceptMessage(r.rt, { recipientId: 'p1', kind: 'director-lure' }), { blocked: true, sourceId: 'D232' });
  assert.equal(Mod.interceptMessage(r.rt, { recipientId: 'p1', kind: 'director-lure' }), null);
  assert.equal(r.events('community-everyday-message-blocked').length, 1);
  r.advance(20000);
  r.cast('p1', 'D232', 'self', '02');
  assert.ok(Mod.interceptMessage(r.rt, { recipientId: 'p1', kind: 'fake-teammate-message' }));
  assert.equal(Mod.interceptMessage(r.rt), null);
});

test('D237 Unfinished Playlist: no monster can enter Chase for 20s', () => {
  const r = rig();
  assert.equal(Mod.canEnterChase(r.rt, 'dev-haunt', 'p1'), true);
  assert.equal(Mod.canTarget(r.rt, 'dev-haunt', 'p2'), true);
  assert.equal(r.summary('p2').playlistLooping, false);
  r.cast('p1', 'D237', 'self');
  assert.equal(Mod.canEnterChase(r.rt, 'dev-haunt', 'p1'), false);
  assert.equal(Mod.canTarget(r.rt, 'dev-haunt', 'p2'), false);
  assert.equal(r.summary('p2').playlistLooping, true);
  assert.throws(() => r.cast('p2', 'D237', 'self', '02'), /already looping/);
  r.advance(19999);
  assert.equal(Mod.canEnterChase(r.rt, 'dev-haunt', 'p1'), false);
  r.advance(1);
  assert.equal(Mod.canEnterChase(r.rt, 'dev-haunt', 'p1'), true);
});

test('D241 Lucky Dice: the next failed hit or dodge is rerolled once', () => {
  const r = rig();
  assert.equal(Mod.consumeReroll(r.rt, 'p1', 'hit'), null);
  r.cast('p1', 'D241', 'self');
  assert.equal(r.summary('p1').rerollArmed, true);
  assert.equal(Mod.consumeReroll(r.rt, 'p2', 'hit'), null);
  assert.equal(Mod.consumeReroll(r.rt, 'p1', 'parry'), null);
  assert.deepEqual(Mod.consumeReroll(r.rt, 'p1', 'dodge'), { rerolled: true, kind: 'dodge', sourceId: 'D241' });
  assert.equal(Mod.consumeReroll(r.rt, 'p1', 'hit'), null);
  assert.equal(r.summary('p1').rerollArmed, false);
});

test('D243 Rolling Tray: +10 Sanity at once (capped) and the next item use is instant', () => {
  const r = rig();
  const item = r.give('p1', 'D243');
  r.player('p1').sanity = 50;
  r.use('p1', item, 'self');
  assert.equal(r.player('p1').sanity, 60);
  assert.equal(r.summary('p1').instantUseArmed, true);
  assert.equal(Mod.consumeInstantUse(r.rt, 'p2'), null);
  assert.deepEqual(Mod.consumeInstantUse(r.rt, 'p1'), { instant: true, sourceId: 'D243' });
  assert.equal(Mod.consumeInstantUse(r.rt, 'p1'), null);
  r.advance(30000);
  r.player('p1').sanity = 95;
  r.use('p1', item, 'self');
  assert.equal(r.player('p1').sanity, 100, 'capped');
  assert.throws(() => r.use('p1', 'r2-d243-01', 'self'), /exhausted/);
});

test('D247 Cloud Nine Mat: +20 Sanity over 20s, rooted and taunt-proof, with every release path', () => {
  const r = rig();
  const mat = r.give('p1', 'D247');
  r.player('p1').sanity = 40;
  assert.throws(() => r.use('p1', mat, 'release'), /not sitting/);
  r.use('p1', mat, 'self');
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), true);
  assert.equal(r.summary('p1').movementBlocked, true);
  assert.equal(r.summary('p1').sitting, true);
  assert.equal(Mod.isMovementBlocked(r.rt, 'p2'), false);
  assert.equal(Mod.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'taunt' }), false);
  assert.equal(Mod.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p2', type: 'taunt' }), true);
  assert.equal(Mod.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'panic' }), true);
  assert.equal(Mod.canApplyStatus(r.rt, { subjectType: 'monster', subjectId: 'p1', type: 'taunt' }), true);
  assert.equal(r.player('p1').sanity, 40, 'nothing paid out at the moment of sitting');
  r.advance(5000);
  assert.equal(r.player('p1').sanity, 45);
  r.advance(15000);
  assert.equal(r.player('p1').sanity, 60);
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false);
  assert.equal(r.events('community-everyday-sit-finished')[0].gained, 20);
  assert.equal(r.store().timed.length, 0);
  assert.throws(() => r.use('p1', mat, 'self'), /exhausted/);
  // Sanity is capped at 100.
  const cap = rig();
  const capMat = cap.give('p1', 'D247');
  cap.player('p1').sanity = 95;
  cap.use('p1', capMat, 'self');
  cap.advance(20000);
  assert.equal(cap.player('p1').sanity, 100);
});

test('D247 early stand-up, down, disconnect, drop and forced move can never soft-lock the sitter', () => {
  const fresh = () => { const r = rig(); const mat = r.give('p1', 'D247'); r.player('p1').sanity = 40; r.use('p1', mat, 'self'); r.advance(4000); return { r, mat }; };
  // Stand up: free, keeps the 4 Sanity already paid.
  let { r, mat } = fresh();
  assert.equal(r.player('p1').sanity, 44);
  const stood = r.use('p1', mat, 'release');
  assert.equal(stood.released, true);
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false);
  assert.equal(r.player('p1').sanity, 44);
  assert.equal(r.events('community-everyday-hold-released').length, 1);
  // Down.
  ({ r } = fresh());
  r.player('p1').health = 0;
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false, 'a downed sitter is not rooted');
  assert.equal(Mod.clearActorHold(r.rt, 'p1', 'down'), true);
  assert.equal(Mod.clearActorHold(r.rt, 'p1', 'down'), false);
  assert.equal(r.summary('p1').sitting, false);
  // Disconnect: query frees them at once, tick cleans up without paying.
  ({ r } = fresh());
  r.player('p1').connected = false;
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false);
  const sanity = r.player('p1').sanity;
  r.advance(1000);
  assert.equal(r.player('p1').sanity, sanity);
  assert.equal(r.store().timed.length, 0);
  // Drop the mat.
  ({ r, mat } = fresh());
  r.rt.state.items[mat].owner = null;
  r.player('p1').inventory = [];
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false);
  r.advance(1000);
  assert.equal(r.store().timed.length, 0);
  // Forced move.
  ({ r } = fresh());
  assert.deepEqual(Mod.onMove(r.rt, 'p1'), { stoodUp: true });
  assert.equal(Mod.onMove(r.rt, 'p1'), null);
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), false);
  // A different player's hold is never touched.
  ({ r } = fresh());
  assert.equal(Mod.clearActorHold(r.rt, 'p2'), false);
  assert.equal(Mod.isMovementBlocked(r.rt, 'p1'), true);
});

test('D254 Family Calendar: next node and patrol path for 20s, holder only', () => {
  const r = rig();
  assert.equal(Mod.onMonsterCross(r.rt, { monsterId: 'nobody', fromNode: 'hall', toNode: 'spine' }), null);
  r.cast('p1', 'D254', 'self');
  const reveal = r.summary('p1').reveals[0];
  assert.equal(reveal.kind, 'calendar');
  assert.deepEqual(reveal.monsters, [{ monsterId: 'dev-haunt', nextNode: 'spine', patrolPath: ['spine', 'mouth'] }]);
  assert.deepEqual(r.summary('p2').reveals, []);
  Object.assign(r.monster(), { previousNode: 'mouth', nodeRole: 'spine', nextNode: 'hall-fork' });
  Mod.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'mouth', toNode: 'spine' });
  Mod.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'spine', toNode: 'spine' });
  assert.deepEqual(r.summary('p1').reveals[0].monsters[0], { monsterId: 'dev-haunt', nextNode: 'hall-fork', patrolPath: ['mouth', 'spine'] });
  assert.ok(!JSON.stringify(r.rt.state.events).includes('patrolPath'));
  r.advance(19999);
  assert.equal(r.summary('p1').reveals.length, 1);
  r.advance(1);
  assert.equal(r.summary('p1').reveals.length, 0);
  r.rt.state.monsters = {};
  assert.throws(() => r.cast('p1', 'D254', 'self', '02'), /No monster to chart/);
});

test('D257 Group Chat Phone: expose one fake, or take one true clue; a real view is spent with nothing exposed', () => {
  const r = rig();
  assert.throws(() => r.cast('p1', 'D257', 'clue'), /no true clue/);
  r.director({ kind: 'view', recordId: 'v1', text: `${SECRET} fake noise`, real: false });
  r.director({ kind: 'view', recordId: 'v2', text: `${SECRET} real noise`, real: true });
  r.director({ kind: 'clue', recordId: 'k1', text: `${SECRET} clue one` });
  r.cast('p1', 'D257', 'fake:v1');
  let reading = r.summary('p1').readings[0];
  assert.equal(reading.kind, 'group-chat');
  assert.equal(reading.exposed, true);
  assert.ok(reading.text.includes(SECRET));
  r.advance(20000);
  r.cast('p1', 'D257', 'fake:v2', '02');
  reading = r.summary('p1').readings[0];
  assert.deepEqual([reading.exposed, reading.text], [false, null]);
  assert.equal(r.player('p1').sanity, 100);
  r.advance(20000);
  r.cast('p2', 'D257', 'clue');
  assert.equal(r.summary('p2').readings[0].text, `${SECRET} clue one`);
  assert.equal(r.summary('p2').readings[0].mode, 'clue');
  assert.throws(() => r.cast('p2', 'D257', 'clue', '02'), /no true clue/);
  assert.ok(!JSON.stringify(r.rt.state.events).includes(SECRET));
  assert.ok(!JSON.stringify(r.rt.state.events).includes('"exposed"'));
  assert.deepEqual(r.summary('p3').readings, []);
});

test('D265 Astrolabe: the machine core node for 10s, holder only, refused with no core', () => {
  const r = rig();
  assert.throws(() => r.cast('p1', 'D265', 'self'), /no machine core/);
  r.director({ kind: 'core', recordId: 'core-1', nodeRole: 'spine' });
  r.cast('p1', 'D265', 'self');
  assert.deepEqual(r.summary('p1').reveals[0].coreNodes, ['spine']);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.ok(!JSON.stringify(r.rt.state.events).includes('coreNodes'));
  r.advance(10000);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D266 Geiger Counter: the whole group hears whether a machine in view is real or a Mimic', () => {
  const r = rig();
  r.director({ kind: 'machine', recordId: 'm1', real: false, nodeRole: 'hall' });
  r.director({ kind: 'machine', recordId: 'm2', real: true, nodeRole: 'mouth' });
  assert.throws(() => r.cast('p1', 'D266', 'machine:m2'), /must be in view/);
  assert.throws(() => r.cast('p1', 'D266', 'machine:m9'), /no such machine/);
  const res = r.cast('p1', 'D266', 'machine:m1');
  assert.deepEqual([res.recordId, res.real], ['m1', false]);
  for (const viewer of ['p1', 'p2', 'p3']) assert.deepEqual(r.summary(viewer).verdicts.map(v => [v.recordId, v.real]), [['m1', false]]);
  assert.equal(Mod.redactEvent(r.usedEvents()[0], 'p3').real, false, 'public by design');
  assert.throws(() => r.cast('p2', 'D266', 'machine:m1', '02'), /already been tested/);
  r.nextPhase();
  assert.deepEqual(r.summary('p2').verdicts, []);
  assert.deepEqual(r.summary('p2').availableDirectorTargets.machineIds.sort(), ['m1', 'm2']);
});

test('D287 Offering Plate: pass-through reveals a fake to the thrower for 10s; the public log cannot tell hit from miss', () => {
  const r = rig();
  r.director({ kind: 'decoy', recordId: 'ghost-1', real: false, nodeRole: 'spine' });
  const real = r.cast('p1', 'D287', 'monster:dev-haunt');
  assert.deepEqual([real.hit, real.isFake, real.pendingDamage], [true, false, 10]);
  assert.deepEqual(r.summary('p1').reveals, []);
  r.advance(10000);
  const fake = r.cast('p1', 'D287', 'monster:ghost-1');
  assert.deepEqual([fake.hit, fake.isFake, fake.pendingDamage], [false, true, 0]);
  const [realEvent, fakeEvent] = r.usedEvents();
  assert.deepEqual(Object.keys(realEvent).sort(), Object.keys(fakeEvent).sort());
  assert.equal(JSON.stringify(Mod.redactEvent(fakeEvent, 'p2')).includes('isFake'), false);
  assert.equal(JSON.stringify(Mod.redactEvent(fakeEvent, 'p2')).includes('hit'), false);
  assert.deepEqual(r.summary('p1').reveals.map(x => [x.kind, x.monsterId, x.isFake]), [['plate-truth', 'ghost-1', true]]);
  assert.deepEqual(r.summary('p2').reveals, []);
  r.advance(10000);
  assert.deepEqual(r.summary('p1').reveals, []);
  assert.throws(() => r.cast('p1', 'D287', 'monster:nobody', '02'), /Unknown monster/);
});

test('D288 Green Jell-O Mold: a stuck monster cannot charge for 10s; a teammate is steadied +10 Sanity', () => {
  const r = rig();
  assert.equal(Mod.canCharge(r.rt, 'dev-haunt'), true);
  const hit = r.cast('p1', 'D288', 'monster:dev-haunt');
  assert.equal(hit.pendingDamage, 10);
  assert.equal(Mod.canCharge(r.rt, 'dev-haunt'), false);
  assert.deepEqual(r.summary('p2').stuckMonsterIds, ['dev-haunt']);
  assert.throws(() => r.cast('p1', 'D288', 'monster:dev-haunt', '02'), /already stuck/);
  r.advance(9999);
  assert.equal(Mod.canCharge(r.rt, 'dev-haunt'), false);
  r.advance(1);
  assert.equal(Mod.canCharge(r.rt, 'dev-haunt'), true);
  // Teammate: same anchor, living, different player; capped at 100.
  assert.throws(() => r.cast('p1', 'D288', 'player:p1', '03'), /different connected living teammate at your anchor/);
  r.player('p2').nodeRole = 'spine';
  assert.throws(() => r.cast('p1', 'D288', 'player:p2', '03'), /at your anchor/);
  r.player('p2').nodeRole = 'hall';
  r.player('p2').sanity = 50;
  const steady = r.cast('p1', 'D288', 'player:p2', '04');
  assert.equal(steady.steadiedId, 'p2');
  assert.equal(r.player('p2').sanity, 60);
  r.player('p2').sanity = 95;
  r.advance(1);
  r.cast('p1', 'D288', 'player:p2', '05');
  assert.equal(r.player('p2').sanity, 100);
  assert.throws(() => r.cast('p1', 'D288', 'monster:nobody', '06'), /Unknown monster/);
});

test('hooks are inert with no store, outside a running scenario, and for unknown actors', () => {
  const r = rig();
  const rt = r.rt;
  assert.equal(Mod.canCross(rt, 'dev-haunt', 'hall', 'spine'), true);
  assert.equal(Mod.activeLureAnchor(rt), null);
  assert.equal(Mod.consumeHealthBlock(rt, 'p1', 10, 'spray'), null);
  assert.equal(Mod.meleeDamageBonus(rt, 'p1'), 0);
  assert.equal(Mod.isMovementBlocked(rt, 'p1'), false);
  assert.equal(Mod.canEnterChase(rt, 'dev-haunt', 'p1'), true);
  assert.equal(Mod.canCharge(rt, 'dev-haunt'), true);
  assert.equal(Mod.channelTimeMultiplier(rt, 'p1'), 1);
  assert.equal(Mod.isAnchorUnlocked(rt, 'hall'), false);
  assert.equal(Mod.tick(rt), 0);
  assert.equal(Mod.onMove(rt, 'p1'), null);
  assert.equal(Mod.clearActorHold(rt, 'p1'), false);
  assert.equal(Mod.interceptMessage(rt, { recipientId: 'p1', kind: 'director-lure' }), null);
  assert.equal(Object.hasOwn(rt.state, KEY), false, 'read-only hooks never create the store');
  assert.deepEqual(r.summary('p1').readings, []);
  assert.equal(r.summary('p1').channelTimeMultiplier, 1);
  assert.equal(Object.hasOwn(rt.state, KEY), false);
  Mod.ensure(rt);
  rt.state.lifecycle = 'READY';
  assert.equal(Mod.canEnterChase(rt, 'dev-haunt', 'p1'), true);
  assert.equal(Mod.publicSummary(rt, 'p1').sitting, false);
  assert.throws(() => Mod.ensure({}), /Runtime state required/);
});

test('query helpers are pure: reading them changes neither the store nor the log', () => {
  const r = rig();
  r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' });
  r.cast('p1', 'D194', 'self');
  r.cast('p1', 'D237', 'self');
  r.cast('p1', 'D247', 'self');
  r.advance(500);
  const before = frozenState(r.rt);
  for (const p of ['p1', 'p2', null]) {
    r.summary(p);
    Mod.isMovementBlocked(r.rt, p); Mod.capacityBonus(r.rt, p); Mod.canApplyStatus(r.rt, { subjectType: 'player', subjectId: p, type: 'taunt' });
    Mod.channelTimeMultiplier(r.rt, p); Mod.blocksDisarm(r.rt, p); Mod.disguiseAs(r.rt, p); Mod.instantRetrieval(r.rt, p);
    Mod.canEnterChase(r.rt, 'dev-haunt', p); Mod.canTarget(r.rt, 'dev-haunt', p); Mod.canCharge(r.rt, 'dev-haunt'); Mod.isAnchorLocked(r.rt, 'hall-fork');
    Mod.directorRecords(r.rt);
  }
  assert.equal(frozenState(r.rt), before);
  // Mutating the returned copies never reaches the live store.
  const copy = Mod.directorRecords(r.rt);
  copy[0].recordId = 'tampered';
  assert.equal(r.store().director[0].recordId, 'hall-fork');
  const sum = r.summary('p1');
  sum.readings.push('x');
  sum.availableDirectorTargets.viewIds.push('x');
  assert.deepEqual(r.summary('p1').availableDirectorTargets.viewIds, []);
});

test('privacy: no Director truth or private choice ever reaches another viewer, the log, or a bolted-on event field', () => {
  for (const id of ACTIVE) {
    const { r, itemId, target } = armed(id);
    r.player('p1').sanity = 100;
    r.use('p1', itemId, target);
    r.director({ kind: 'weakness', recordId: 'w9', text: SECRET });
    const log = JSON.stringify(r.rt.state.events);
    assert.ok(!log.includes(SECRET), `${id} log is clean`);
    for (const viewer of ['p2', 'p3', null]) {
      const view = JSON.stringify(r.summary(viewer));
      assert.ok(!view.includes(SECRET), `${id} summary for ${viewer} is clean`);
    }
    for (const e of r.rt.state.events.filter(x => x.type.startsWith('community-everyday-'))) {
      const dirty = { ...e, secret: SECRET, traitorIds: ['p2'], isFake: true, hit: true, text: SECRET, supplyKind: 'battery', __proto__x: 1 };
      for (const viewer of ['p1', 'p2', null]) {
        const out = Mod.redactEvent(dirty, viewer);
        assert.ok(!JSON.stringify(out).includes(SECRET), `${id} redactEvent drops bolted-on text`);
        assert.equal(out.traitorIds, undefined);
        assert.equal(out.isFake, undefined);
        assert.equal(out.hit, undefined);
        assert.equal(out.supplyKind, undefined);
      }
    }
  }
  // Foreign events pass through untouched; the viewer is never mutated into the event.
  const foreign = { type: 'move', actor: 'p1', from: 'a', to: 'b' };
  assert.equal(Mod.redactEvent(foreign, 'p2'), foreign);
  assert.equal(Mod.redactEvent(null, 'p2'), null);
  const used = { type: USED, actor: 'p1', at: 1, itemId: 'x', sourceId: 'D188', target: 'player:p2', usesRemaining: 1 };
  assert.equal(Mod.redactEvent(used, 'p1').target, 'player:p2');
  assert.equal(Mod.redactEvent(used, 'p2').target, undefined);
  assert.equal(Mod.redactEvent({ ...used, sourceId: 'D180' }, 'p2').target, 'player:p2');
  assert.equal(used.target, 'player:p2', 'input not mutated');
});

test('Director ledger: strict producers, no unknown kinds or extra keys, no prototype pollution, server-only inspection', () => {
  const r = rig();
  const bad = [
    null, [], { kind: 'nope', recordId: 'x' }, { kind: 'view', recordId: 'v', text: 't' }, { kind: 'view', recordId: 'v', text: 't', real: true, extra: 1 },
    { kind: 'lock', recordId: 'not-a-role', lockKind: 'door' }, { kind: 'lock', recordId: 'hall', lockKind: 'window' }, { kind: 'traitor', recordId: 'ghost' },
    { kind: 'machine', recordId: 'm', real: true, nodeRole: 'nowhere' }, { kind: 'core', recordId: 'c', nodeRole: 'nowhere' },
    { kind: 'decoy', recordId: 'd', real: 'yes', nodeRole: null }, { kind: 'weakness', recordId: 'w', text: '' }, { kind: 'clue', recordId: 'c', text: 'x'.repeat(281) },
    { kind: 'mirror', recordId: 'hall' }, { kind: 'weakness', recordId: 'w', text: 't', used: true }
  ];
  for (const rec of bad) assert.throws(() => r.director(rec), /Invalid Director record/, JSON.stringify(rec));
  assert.throws(() => Mod.recordDirector({}, { kind: 'traitor', recordId: 'p1' }), /Runtime state required/);
  assert.equal(Object.hasOwn(r.rt.state, KEY), false, 'a refused record never creates the store');
  r.director({ kind: 'view', recordId: 'v1', text: 'a', real: true });
  r.director({ kind: 'view', recordId: 'v1', text: 'b', real: false });
  assert.equal(r.store().director.length, 1, 'same kind + id replaces');
  assert.equal(r.store().director[0].text, 'b');
  assert.equal(Mod.removeDirector(r.rt, 'view', 'v1'), true);
  assert.equal(Mod.removeDirector(r.rt, 'view', 'v1'), false);
  assert.equal(Mod.removeDirector({ state: {} }, 'view', 'v1'), false);
  for (let i = 0; i < 256; i++) r.director({ kind: 'view', recordId: `v${i}`, text: 't', real: true });
  assert.throws(() => r.director({ kind: 'view', recordId: 'overflow', text: 't', real: true }), /ledger is full/);
  // Summaries expose ids only.
  assert.ok(r.summary('p2').availableDirectorTargets.viewIds.length > 0);
  assert.ok(!JSON.stringify(r.summary('p2')).includes('"real"'));
});

test('effect limits and reset: a full list refuses cleanly, a new round wipes everything', () => {
  const r = rig();
  r.cast('p1', 'D194', 'self');
  const store = r.store();
  for (let i = 0; i < 70; i++) store.phaseEffects.push({ actorId: 'p2', roomId: r.rt.state.roomId, phaseId: 'other', sourceId: 'D197' });
  const chalk = r.give('p2', 'D197');
  r.player('p2').sanity = 100;
  const before = frozenState(r.rt);
  assert.throws(() => r.use('p2', chalk, 'self'), /effect limit reached/);
  assert.equal(frozenState(r.rt), before);
  Mod.reset(r.rt);
  assert.deepEqual(r.rt.state[KEY], Mod.initialState());
  assert.notEqual(r.rt.state[KEY], store);
  Mod.reset({});
  Mod.reset(null);
});

test('determinism: the same inputs on the same injected clock give byte-identical state and results', () => {
  const run = () => {
    const r = rig();
    r.director({ kind: 'view', recordId: 'v1', text: 'fake', real: false });
    r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' });
    const out = [r.cast('p1', 'D185', 'view:v1'), r.cast('p1', 'D190', 'anchor:hall-fork'), r.cast('p1', 'D247', 'self'), r.cast('p2', 'D180', 'player:p3')];
    r.advance(7000);
    r.nextPhase();
    out.push(Mod.pack(r.rt), r.summary('p1'), r.summary('p2'));
    return JSON.stringify({ out, state: r.rt.state, now: r.now });
  };
  assert.equal(run(), run());
});

test('checkpoint round trip with a broad store', () => {
  const r = rig();
  r.director({ kind: 'mirror', recordId: 'hall', text: 'face' });
  r.director({ kind: 'decoy', recordId: 'ghost-1', real: false, nodeRole: 'spine' });
  r.director({ kind: 'machine', recordId: 'm1', real: true, nodeRole: 'hall' });
  r.director({ kind: 'lock', recordId: 'hall-fork', lockKind: 'door' });
  r.director({ kind: 'clue', recordId: 'k1', text: 'c' });
  r.director({ kind: 'view', recordId: 'v1', text: 'fake', real: false });
  r.cast('p1', 'D195', 'anchor:hall');
  r.cast('p1', 'D188', 'player:p2');
  r.cast('p1', 'D287', 'monster:ghost-1');
  r.cast('p1', 'D214', 'supply:food');
  r.cast('p1', 'D256', 'anchor:hall-fork');
  r.cast('p1', 'D257', 'fake:v1');
  r.cast('p2', 'D180', 'player:p3');
  r.cast('p2', 'D247', 'self');
  r.cast('p2', 'D266', 'machine:m1');
  r.cast('p3', 'D192', 'self');
  Mod.consumeInstantChannel(r.rt, 'p3');
  r.cast('p3', 'D254', 'self');
  Mod.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'mouth', toNode: 'spine' });
  r.advance(3000);
  const packed = Mod.pack(r.rt);
  assert.equal(packed.version, Mod.VERSION);
  assert.deepEqual(packed.store, JSON.parse(JSON.stringify(r.store())));
  assert.notEqual(packed.store, r.store(), 'the checkpoint is a copy');

  const twin = rig();
  twin.rt.state.players.p2.sanity = r.player('p2').sanity;
  const res = Mod.unpack(twin.rt, packed);
  assert.equal(res.restored, true);
  assert.equal(twin.events('community-everyday-items-restored').length, 1);
  assert.equal(Mod.validateState(twin.store(), twin.rt), true);
  assert.deepEqual(twin.summary('p1').reveals, r.summary('p1').reveals);
  const quiet = rig();
  assert.deepEqual(Mod.unpack(quiet.rt, packed, { suppressConsequences: true }), { restored: true, pruned: 0 });
  assert.equal(quiet.events('community-everyday-items-restored').length, 0);
  // Absent checkpoints.
  assert.equal(Mod.pack({ state: {} }), null);
  assert.deepEqual(Mod.unpack(twin.rt, null), { restored: false, pruned: 0 });
  assert.equal(Object.hasOwn(twin.rt.state, KEY), false);
  assert.equal(Mod.validateState(undefined), true);
  // A bad checkpoint changes nothing.
  const live = rig();
  live.cast('p1', 'D194', 'self');
  const before = frozenState(live.rt);
  const poisoned = JSON.parse(JSON.stringify(packed));
  poisoned.store.phaseEffects.push({ actorId: 'ghost', roomId: 'a', phaseId: 'b', sourceId: 'D197' });
  assert.throws(() => Mod.unpack(live.rt, poisoned), /Invalid community\/everyday entry in phaseEffects/);
  assert.throws(() => Mod.unpack(live.rt, { version: 'wrong', store: packed.store }), /Invalid community\/everyday checkpoint/);
  assert.throws(() => Mod.unpack(live.rt, { version: Mod.VERSION }), /Invalid community\/everyday checkpoint/);
  assert.throws(() => Mod.unpack(live.rt, { version: Mod.VERSION, store: packed.store, extra: 1 }), /Invalid community\/everyday checkpoint/);
  assert.equal(frozenState(live.rt), before);
  // Restoring prunes what already lapsed.
  const late = rig();
  const stale = JSON.parse(JSON.stringify(packed));
  late.rt.state.roomId = 'minotaur-room-a';
  late.advance(60000);
  const pruned = Mod.unpack(late.rt, stale);
  assert.ok(pruned.pruned > 0);
});

test('validateState rejects prototype pollution, unknown keys, unknown actors and monsters, and bad bounds', () => {
  const r = rig();
  r.director({ kind: 'decoy', recordId: 'ghost-1', real: false, nodeRole: 'spine' });
  r.cast('p1', 'D188', 'player:p2');
  r.cast('p1', 'D185', 'monster:ghost-1');
  r.cast('p1', 'D287', 'monster:ghost-1');
  r.cast('p1', 'D247', 'self');
  r.cast('p2', 'D192', 'self');
  Mod.consumeInstantChannel(r.rt, 'p2');
  r.cast('p3', 'D232', 'self');
  const good = () => JSON.parse(JSON.stringify(r.store()));
  assert.equal(Mod.validateState(good(), r.rt), true);
  assert.equal(Mod.validateState(good()), true, 'static validation without a runtime');
  const reject = (mutate, why, withRt = true) => {
    const s = good();
    mutate(s);
    assert.throws(() => Mod.validateState(s, withRt ? r.rt : undefined), /community\/everyday/, why);
  };
  assert.throws(() => Mod.validateState([], r.rt), /Invalid community\/everyday checkpoint store/);
  assert.throws(() => Mod.validateState('x', r.rt), /Invalid community\/everyday checkpoint store/);
  assert.throws(() => Mod.validateState(JSON.parse('{"__proto__":{"x":1},"timed":[],"phaseEffects":[],"readings":[],"notices":[],"armed":[],"crashes":[],"supplies":[],"unlocks":[],"trails":[],"director":[]}'), r.rt), /forbidden key __proto__/);
  assert.throws(() => Mod.validateState(Object.assign(Object.create({ polluted: true }), good()), r.rt), /Invalid community\/everyday checkpoint store/);
  for (const key of ['__proto__', 'prototype', 'constructor']) {
    const s = good();
    s.phaseEffects[0] = JSON.parse(`{"${key}":{"x":1},"actorId":"p1","asPlayerId":"p2","roomId":"a","phaseId":"b","sourceId":"D188"}`);
    assert.throws(() => Mod.validateState(s, r.rt), new RegExp(`forbidden key ${key}`), key);
  }
  reject(s => { s.surprise = []; }, 'unknown list');
  reject(s => { delete s.timed; }, 'missing list');
  reject(s => { s.timed = {}; }, 'list is not an array');
  reject(s => { s.phaseEffects[0].extra = 1; }, 'unknown entry key');
  reject(s => { delete s.phaseEffects[0].asPlayerId; }, 'missing entry key');
  reject(s => { s.phaseEffects[0].sourceId = 'D999'; }, 'unknown source');
  reject(s => { s.phaseEffects[0].sourceId = 'toString'; }, 'inherited source name');
  reject(s => { s.phaseEffects[0].actorId = 'ghost'; }, 'unknown actor');
  reject(s => { s.phaseEffects[0].asPlayerId = 'p1'; }, 'disguised as self');
  reject(s => { s.phaseEffects[0].roomId = ''; }, 'empty scope');
  reject(s => { s.readings[0].targetKind = 'wall'; }, 'bad reading kind');
  reject(s => { s.readings[0].targetId = 'nobody'; }, 'unknown monster target');
  reject(s => { s.readings[0].readAt = r.now + 1; }, 'reading from the future');
  reject(s => { s.readings[0].isFake = 'yes'; }, 'non boolean verdict');
  reject(s => { s.timed.find(t => t.sourceId === 'D287').monsterId = 'nobody'; }, 'unknown monster in timed');
  reject(s => { s.timed.find(t => t.sourceId === 'D287').expiresAt = r.now + 99999; }, 'expiry beyond its duration');
  reject(s => { s.timed.find(t => t.sourceId === 'D287').expiresAt = -1; }, 'negative expiry');
  reject(s => { s.timed.find(t => t.sourceId === 'D287').expiresAt = Infinity; }, 'non finite');
  reject(s => { s.timed.find(t => t.sourceId === 'D247').granted = 21; }, 'granted too high');
  reject(s => { s.timed.find(t => t.sourceId === 'D247').granted = 1.5; }, 'granted fractional');
  reject(s => { s.timed.find(t => t.sourceId === 'D247').expiresAt += 1; }, 'sit length forged');
  reject(s => { s.timed.push({ ...s.timed.find(t => t.sourceId === 'D247') }); }, 'two sits for one actor');
  reject(s => { s.armed.push({ ...s.armed[0] }); }, 'duplicate armed token');
  reject(s => { s.crashes[0].startedPhaseId = 5; }, 'bad crash phase');
  reject(s => { s.director.push({ kind: 'traitor', recordId: 'ghost' }); }, 'traitor who is nobody');
  reject(s => { s.director.push({ kind: 'lock', recordId: 'hall', lockKind: 'window' }); }, 'bad lock kind');
  reject(s => { s.director.push({ ...s.director[0] }); }, 'duplicate director record');
  reject(s => { s.director[0].extra = 1; }, 'director extra key');
  reject(s => { s.trails.push({ monsterId: 'nobody', nodes: ['hall'] }); }, 'trail for unknown monster');
  reject(s => { s.trails.push({ monsterId: 'dev-haunt', nodes: ['nowhere'] }); }, 'trail through unknown node');
  reject(s => { s.trails.push({ monsterId: 'dev-haunt', nodes: ['hall'] }, { monsterId: 'dev-haunt', nodes: ['hall'] }); }, 'duplicate trail');
  reject(s => { s.supplies.push({ actorId: 'p1', supply: 'grenade', sourceId: 'D214' }); }, 'unknown supply');
  reject(s => { s.unlocks.push({ anchorId: 'hall', lockKind: 'path', actorId: 'p1', sourceId: 'D256' }); }, 'D256 cannot unlock a path');
  reject(s => { s.unlocks.push({ anchorId: 'hall', lockKind: 'door', actorId: 'p1', sourceId: 'D190' }, { anchorId: 'hall', lockKind: 'door', actorId: 'p1', sourceId: 'D256' }); }, 'duplicate unlock');
  reject(s => { s.notices.push({ recordId: 'm', real: true, at: r.now + 5, actorId: 'p1', roomId: 'a', phaseId: 'b', sourceId: 'D266' }); }, 'notice from the future');
  reject(s => { for (let i = 0; i < 65; i++) s.supplies.push({ actorId: 'p1', supply: 'food', sourceId: 'D214' }); }, 'oversize list');
  reject(s => { s.phaseEffects[0].actorId = 'x'.repeat(600); }, 'oversize text', false);
  reject(s => { s.phaseEffects[0].actorId = { deep: { deep: { deep: { deep: { deep: { deep: { deep: 1 } } } } } } }; }, 'deep nesting', false);
  reject(s => { s.phaseEffects[0].actorId = NaN; }, 'non-finite number', false);
  reject(s => { s.phaseEffects[0] = []; }, 'entry is not an object', false);
  reject(s => { s.phaseEffects[0] = Object.assign(Object.create({ evil: 1 }), s.phaseEffects[0]); }, 'entry with a foreign prototype', false);
  // pack refuses to emit an invalid store.
  r.store().phaseEffects[0].extra = 1;
  assert.throws(() => Mod.pack(r.rt), /community\/everyday/);
});

test('the sandbox runtime still works with the module absent and item instances injected by hand', () => {
  const r = rig();
  r.give('p1', 'D230');
  const snap = r.rt.snapshot('p1');
  assert.ok(snap.items['r2-d230-01']);
  assert.equal(Mod.capacityBonus(r.rt, 'p1'), 1);
});
