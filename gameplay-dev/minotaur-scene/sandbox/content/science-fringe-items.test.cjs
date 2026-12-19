'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Fringe = require('./science-fringe-items.cjs');
const Roster = require('./full-roster.json');
const { layouts } = require('../contract.cjs');

const IDS = ['D125', 'D126', 'D127', 'D130', 'D131', 'D132', 'D133', 'D134', 'D137', 'D138', 'D139', 'D141', 'D142', 'D146', 'D151', 'D152', 'D154',
  'D155', 'D157', 'D158', 'D159', 'D160', 'D162', 'D167', 'D168', 'D178'];
const KEY = Fringe.STORE_KEY;
const USED = 'science-fringe-item-used';
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const status = (id, type, extra = {}) => ({ subjectType: 'player', subjectId: id, type, sourceId: 'DEV-STIMULUS', metadata: {}, ...extra });

// Clean harness: a real sandbox runtime; the module is not wired into the catalog yet,
// so item instances are injected by hand and the module is driven directly.
function rig(count = 2) {
  let now = 1000, serial = 0;
  const room = layouts[0];
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `sf-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const r = {
    rt,
    get now() { return now; },
    give(playerId, typeId, serialNo = '01') {
      const row = Fringe.ITEMS.get(typeId), itemId = `r2-${typeId.toLowerCase()}-${serialNo}`;
      rt.state.items[itemId] = { id: itemId, typeId, owner: playerId, nodeRole: null, uses: row.uses, spent: false, found: true, readyAt: 0, effect: null };
      if (!rt.state.players[playerId].inventory.includes(itemId)) rt.state.players[playerId].inventory.push(itemId);
      return itemId;
    },
    use: (playerId, itemId, target) => Fringe.useItem(rt, { actorId: playerId, itemId, target }),
    // Fresh instance, full Sanity: for tests that are about the effect, not the price.
    cast(playerId, typeId, target, serialNo = '01') { rt.state.players[playerId].sanity = 100; return r.use(playerId, r.give(playerId, typeId, serialNo), target); },
    advance(ms) { now += ms; return Fringe.tick(rt); },
    nextPhase() { rt.state.phaseId = `phase-${++serial}`; return Fringe.tick(rt); },
    summary: id => Fringe.publicSummary(rt, id),
    director: record => Fringe.recordDirector(rt, record),
    monster: () => rt.state.monsters['dev-haunt'],
    player: id => rt.state.players[id],
    statuses: () => rt.state.worldEffects.statuses,
    events: type => rt.state.events.filter(e => e.type === type),
    usedEvents: () => rt.state.events.filter(e => e.type === USED)
  };
  return r;
}

// How each item is validly used by p1, and how to make it usable again.
const CASES = {
  D125: { target: 'room', rearm: r => r.nextPhase() },
  D126: { target: 'monster:dev-haunt' },
  D127: { target: 'self' },
  D130: { target: 'room', setup: r => r.director({ kind: 'event', recordId: 'e1', text: 'The lights go out' }) },
  D131: { target: 'anchor:mouth' },
  D132: { target: 'claim:c1', setup: r => r.director({ kind: 'claim', recordId: 'c1', text: 'The cellar door is locked', real: false }) },
  D133: { target: 'self', rearm: r => Fringe.consumeHealthBlock(r.rt, 'p1', 10, 'spray') },
  D134: { target: 'claim:c1', setup: r => r.director({ kind: 'claim', recordId: 'c1', text: 'The cellar door is locked', real: false }), rearm: r => r.nextPhase() },
  D137: { target: 'player:p2', setup: r => r.director({ kind: 'identity', recordId: 'p2', identity: 'traitor' }) },
  D138: { target: 'anchor:hall-fork', setup: r => { r.monster().targetId = 'p1'; } },
  D139: { target: 'self', setup: r => r.statuses().push(status('p1', 'taunt'), status('p1', 'whisper'), status('p1', 'taunt')) },
  D141: { target: 'question:q1', setup: r => r.director({ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs' }), rearm: r => r.use('p1', 'r2-d141-01', 'release') },
  D142: { target: 'room', setup: r => r.director({ kind: 'statement', recordId: 's1', text: 'The door is safe' }) },
  D146: { target: 'self', rearm: r => r.nextPhase() },
  D151: { target: 'self', rearm: r => Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }) },
  D152: { target: 'anchor:hall' },
  D154: { target: 'anchor:hall', rearm: r => r.nextPhase() },
  D155: { target: 'message:m1', setup: r => r.director({ kind: 'message', recordId: 'm1', text: 'Your friend is in the yard', real: false }) },
  D157: { target: 'question:q1', setup: r => r.director({ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs' }) },
  D158: { target: 'monster:dev-haunt' },
  D159: { target: 'monster:dev-haunt', setup: r => Object.assign(r.monster(), { kind: 'swarm-weakling', targetId: 'p2' }) },
  D160: { target: 'room', setup: r => { r.director({ kind: 'clue', recordId: 'k1', text: 'The key is in the well' }); r.director({ kind: 'clue', recordId: 'k2', text: 'Salt stops it' }); } },
  D162: { target: 'self', rearm: r => r.nextPhase() },
  D167: { target: 'monster:dev-haunt', setup: r => Object.assign(r.monster(), { nodeRole: 'hall-fork', previousNode: 'spine', nextNode: 'hall' }) },
  D168: { target: 'self' },
  D178: { target: 'self' }
};

function armed(id) {
  const r = rig();
  CASES[id].setup?.(r);
  return { r, itemId: r.give('p1', id), row: Fringe.ITEMS.get(id), target: CASES[id].target };
}

test('exactly the 26 lane items, every field grounded in full-roster.json and the buff table, absent from other catalog modules', () => {
  assert.deepEqual([...Fringe.ITEMS.keys()], IDS);
  assert.equal(new Set(IDS).size, 26);
  const tables = new Map();
  for (const id of IDS) {
    const row = Fringe.ITEMS.get(id), src = Roster.items.find(x => x.id === id);
    assert.ok(src?.rules, `${id} has source rules`);
    assert.ok(!/DROPPED/i.test(`${src.designStatus} ${src.name} ${src.rules.status}`), `${id} not dropped`);
    assert.equal(row.name, src.name);
    assert.equal(row.belief, src.rules.belief);
    assert.equal(row.status, src.rules.status);
    assert.equal(row.uses, parseInt(src.rules.uses, 10), `${id} uses`);
    assert.equal(row.sanityCost, parseInt(src.rules.sanityCost, 10), `${id} sanity`);
    assert.equal(row.sourceText, src.rules.primaryEffect, `${id} effect text is verbatim`);
    assert.equal(row.effectText, row.sourceText);
    assert.equal(row.primaryHaunt, src.rules.primaryHaunt);
    assert.equal(row.counterTarget, src.rules.counterTarget);
    assert.deepEqual(row.source, src.rules.source, `${id} source citation`);

    // Duration / cooldown column: "<duration> / <N>s cooldown" or "/ —" for none.
    const [duration, cooldown] = src.rules.durationCooldown.split(' / ');
    const cd = /^(\d+)s cooldown$/.exec(cooldown);
    assert.ok(cd || cooldown === '—', `${id} cooldown text understood`);
    assert.equal(row.cooldownMs, cd ? Number(cd[1]) * 1000 : 0, `${id} cooldown`);
    const timed = /^(?:Reveal )?(\d+)(?:–\d+)?s$/.exec(duration);
    assert.equal(row.durationMs, timed ? Number(timed[1]) * 1000 : undefined, `${id} duration`);
    if (/^1 phase/.test(duration)) assert.equal(row.lifetime, 'phase', `${id} lasts one phase`);
    if (/^Passive until used/.test(duration)) assert.equal(row.lifetime, 'until-used', `${id} lasts until used`);

    // The cited line of the buff table really is this item's row.
    if (!tables.has(row.source.file)) tables.set(row.source.file, fs.readFileSync(path.join(REPO_ROOT, row.source.file), 'utf8').split(/\r?\n/));
    const line = tables.get(row.source.file)[row.source.line - 1];
    assert.ok(line.startsWith(`| ${id} | ${row.name} |`), `${id} cites its own table row`);
    assert.ok(line.includes(row.sourceText), `${id} table row carries the effect text`);

    assert.ok(Array.isArray(row.blockedClauses) && row.blockedClauses.length > 0 && row.blockedClauses.every(x => typeof x === 'string' && x.length > 20), `${id} records its open clauses`);
    const wired = C.itemDefinition(id);
    assert.ok(!wired || wired.scienceFringeEffect, `${id} not owned by another module`);
  }
  const defs = Fringe.itemDefinitions();
  assert.deepEqual(defs.map(d => [d.id, d.scienceFringeEffect, d.cost, d.uses, d.cooldownMs]), IDS.map(id => { const row = Fringe.ITEMS.get(id); return [id, true, row.sanityCost, row.uses, row.cooldownMs]; }));
  for (const d of defs) {
    const row = Fringe.ITEMS.get(d.id);
    assert.equal(d.source, `${row.source.file}:${row.source.line}`);
    assert.equal(d.effect, row.sourceText);
    assert.equal(d.eligibleScenarios, 'any');
    assert.deepEqual(d.targets, [row.target]);
    assert.deepEqual(d.blockedClauses, row.blockedClauses);
  }
  assert.deepEqual(Fringe.instanceIds(), IDS.map(id => ({ id: `r2-${id.toLowerCase()}-01`, typeId: id })));
  assert.deepEqual(Fringe.ITEM_TYPES, defs);
  assert.deepEqual(Fringe.INSTANCE_IDS, Fringe.instanceIds());
  assert.equal(Fringe.applyItem, Fringe.useItem);
  assert.equal(Fringe.use, Fringe.useItem);
  assert.equal(Fringe.snapshot, Fringe.publicSummary);
  assert.deepEqual(Object.keys(Fringe.initialState()), ['timed', 'phaseEffects', 'readings', 'notices', 'cameras', 'escapes', 'worn', 'onceUsed', 'trails', 'director']);
  for (const name of ['STORE_KEY', 'DATA', 'ITEMS', 'itemDefinitions', 'instanceIds', 'ensure', 'reset', 'tick', 'canCross', 'canTarget',
    'activeLureAnchor', 'consumeHealthBlock', 'useItem', 'pack', 'unpack', 'publicSummary', 'redactEvent', 'validateState']) assert.ok(name in Fringe, `exports ${name}`);
  assert.ok(Object.isFrozen(Fringe.DATA) && Object.isFrozen(Fringe.ITEMS.get('D138').pendingWeaponMode), 'definitions cannot be edited at runtime');
});

test('the module never reads an ambient clock or random source', () => {
  const source = fs.readFileSync(path.join(__dirname, 'science-fringe-items.cjs'), 'utf8');
  for (const banned of ['Math.random', 'Date.now', 'new Date', 'performance.now', 'randomUUID', 'randomBytes']) assert.equal(source.includes(banned), false, `no ${banned}`);
});

for (const id of IDS) {
  test(`${id}: use, sanity cost, cooldown and exhaustion`, () => {
    const { r, itemId, row, target } = armed(id);
    const item = () => r.rt.state.items[itemId];
    for (let left = row.uses; left > 0; left--) {
      const sanity = r.player('p1').sanity;
      const result = r.use('p1', itemId, target);
      assert.equal(result.sourceId, id);
      assert.equal(result.operation, row.operation);
      assert.equal(item().uses, left - 1);
      assert.equal(item().readyAt, r.now + row.cooldownMs);
      assert.equal(r.player('p1').sanity, sanity - row.sanityCost);
      assert.equal(r.usedEvents().at(-1).usesRemaining, left - 1);
      assert.equal(r.usedEvents().at(-1).actor, 'p1');
      if (left > 1) {
        if (row.cooldownMs > 0) {
          assert.throws(() => r.use('p1', itemId, target), /cooling down/);
          r.advance(row.cooldownMs);
        }
        CASES[id].rearm?.(r);
      }
    }
    assert.equal(item().spent, true);
    r.advance(60000);
    assert.throws(() => r.use('p1', itemId, target), /exhausted/);
    assert.equal(r.usedEvents().length, row.uses);
  });

  test(`${id}: failed use rolls back state and events`, () => {
    const { r, itemId, target } = armed(id);
    const frozen = () => JSON.stringify(r.rt.state);
    const before = frozen(), events = r.rt.state.events, count = events.length;

    assert.throws(() => r.use('p1', itemId, 'bogus:target'));
    assert.equal(frozen(), before, 'a refused target leaves no trace');

    // Fail at the very last step, after every mutation has been made.
    const realEvent = r.rt.event;
    // The event is appended first, so the rollback has a real entry to remove.
    const failAfterLogging = function (type, ...rest) { realEvent.call(this, type, ...rest); if (type === USED) throw Error('boom'); };
    r.rt.event = failAfterLogging;
    assert.throws(() => r.use('p1', itemId, target), /boom/);
    delete r.rt.event;
    assert.equal(frozen(), before);
    assert.equal(r.rt.state.events, events, 'event log keeps its identity');
    assert.equal(events.length, count);

    // The same failure with a store that already holds another player's effect keeps it intact.
    r.use('p2', r.give('p2', 'D146', '02'), 'self');
    const withStore = frozen();
    r.rt.event = failAfterLogging;
    assert.throws(() => r.use('p1', itemId, target), /boom/);
    delete r.rt.event;
    assert.equal(frozen(), withStore);
    assert.doesNotThrow(() => r.use('p1', itemId, target), 'still usable after rollback');
  });

  test(`${id}: pack/unpack round-trip`, () => {
    const { r, itemId, target } = armed(id);
    r.use('p1', itemId, target);
    const saved = JSON.parse(JSON.stringify(Fringe.pack(r.rt)));
    assert.equal(saved.version, Fringe.VERSION);
    const store = structuredClone(r.rt.state[KEY]), events = r.rt.state.events.length;
    delete r.rt.state[KEY];
    assert.deepEqual(Fringe.unpack(r.rt, saved, { suppressConsequences: true }), { restored: true, pruned: 0 });
    assert.deepEqual(r.rt.state[KEY], store);
    assert.equal(r.rt.state.events.length, events, 'suppressed restore is silent');
    assert.notEqual(r.rt.state[KEY], saved.store, 'restored store is a copy');
    assert.doesNotThrow(() => Fringe.validateState(r.rt.state[KEY], r.rt));
    assert.deepEqual(Fringe.pack(r.rt), saved, 'a restored store packs to the same checkpoint');
  });
}

test('rollback restores the event log even when the 500-entry log rotated during the failed use', () => {
  const r = rig();
  const map = r.give('p1', 'D127');
  const events = r.rt.state.events;
  while (events.length < 500) events.push({ at: r.now, type: 'filler', actor: 'p1', n: events.length });
  const before = JSON.stringify(r.rt.state), realEvent = r.rt.event;
  r.rt.event = function (type, ...rest) { realEvent.call(this, type, ...rest); throw Error('boom'); };
  assert.throws(() => r.use('p1', map, 'self'), /boom/);
  delete r.rt.event;
  assert.equal(r.rt.state.events, events);
  assert.equal(events.length, 500);
  assert.equal(JSON.stringify(r.rt.state), before);
});

test('common guards: ownership, connection, downed, sanity, clock, lifecycle, unknown item', () => {
  const r = rig();
  const map = r.give('p1', 'D127');
  assert.throws(() => r.use('p2', map, 'self'), /not owned/);
  assert.throws(() => r.use('ghost', map, 'self'), /Connected participant/);
  assert.throws(() => Fringe.useItem(r.rt), /Connected participant/);
  r.player('p1').sanity = 5;
  assert.throws(() => r.use('p1', map, 'self'), /Insufficient Sanity/);
  r.player('p1').sanity = 100;
  r.player('p1').connected = false;
  assert.throws(() => r.use('p1', map, 'self'), /Connected participant/);
  r.player('p1').connected = true;
  r.player('p1').health = 0;
  assert.throws(() => r.use('p1', map, 'self'), /Downed/);
  r.player('p1').health = 100;
  r.rt.state.items[map].typeId = 'D01';
  assert.throws(() => r.use('p1', map, 'self'), /Unknown science/);
  r.rt.state.items[map].typeId = 'D127';
  const realNow = r.rt.now;
  r.rt.now = () => NaN;
  assert.throws(() => r.use('p1', map, 'self'), /Invalid runtime clock/);
  r.rt.now = realNow;
  r.rt.state.lifecycle = 'ENDED';
  assert.throws(() => r.use('p1', map, 'self'), /not running/);
  assert.equal(Object.hasOwn(r.rt.state, KEY), false);
  assert.equal(r.rt.state.items[map].uses, 2);
});

test('D125: garbles the monster’s whispers and fake-teammate messages for the whole room for one phase', () => {
  const r = rig();
  const charm = r.give('p1', 'D125');
  assert.throws(() => r.use('p1', charm, 'self'), /Invalid item target/);
  assert.equal(Fringe.garblesMonsterMessage(r.rt, 'whisper'), false);
  r.use('p1', charm, 'room');
  for (const kind of ['whisper', 'fake-teammate-message', 'fake-teammate-taunt']) assert.equal(Fringe.garblesMonsterMessage(r.rt, kind), true, kind);
  assert.equal(Fringe.garblesMonsterMessage(r.rt, 'director-message'), false, 'the Director’s own voice is not the monster’s');
  assert.equal(Fringe.garblesMonsterMessage(r.rt), false);
  assert.equal(r.summary('p2').messagesGarbled, true);
  assert.throws(() => r.cast('p2', 'D125', 'room', '02'), /already active/);
  assert.equal(r.nextPhase(), 1);
  assert.equal(Fringe.garblesMonsterMessage(r.rt, 'whisper'), false);
  assert.equal(r.summary('p2').messagesGarbled, false);
});

test('D126: the card predicts a next node that may be true or false, privately, with no truth flag kept anywhere', () => {
  const r = rig();
  r.monster().nextNode = 'spine';
  const card = r.give('p1', 'D126');
  assert.throws(() => r.use('p1', card, 'self'), /named monster/);
  assert.throws(() => r.use('p1', card, 'monster:nope'), /Unknown monster/);
  r.monster().nextNode = 'cellar-mouth';
  assert.throws(() => r.use('p1', card, 'monster:dev-haunt'), /no next node/);
  r.monster().nextNode = 'spine';
  assert.equal(r.rt.state.items[card].uses, 3, 'refusals cost nothing');

  const result = r.use('p1', card, 'monster:dev-haunt');
  assert.ok(C.roles.includes(result.predictedNode));
  assert.deepEqual(Object.keys(r.usedEvents().at(-1)).sort(), ['actor', 'at', 'itemId', 'monsterId', 'operation', 'sourceId', 'target', 'type', 'usesRemaining']);
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'tarot', monsterId: 'dev-haunt', predictedNode: result.predictedNode, readAt: r.now, sourceId: 'D126' }]);
  assert.deepEqual(r.summary('p2').readings, []);
  assert.deepEqual(Object.keys(r.rt.state[KEY].readings[0]).sort(), ['actorId', 'monsterId', 'phaseId', 'predictedNode', 'readAt', 'roomId', 'sourceId'], 'nothing records whether the card lied');
  // A draw is a reading taken at one instant: it does not follow the monster.
  r.monster().nextNode = 'hall-fork';
  assert.equal(r.summary('p1').readings[0].predictedNode, result.predictedNode);

  // Same seed, same card: the draw is reproducible.
  const twin = rig();
  twin.monster().nextNode = 'spine';
  assert.equal(twin.use('p1', twin.give('p1', 'D126'), 'monster:dev-haunt').predictedNode, result.predictedNode);

  // Across many decks both outcomes occur, and a false card never names the true node.
  const draws = [];
  for (let n = 10; n < 50; n++) {
    r.monster().nextNode = 'spine';
    draws.push(r.cast('p1', 'D126', 'monster:dev-haunt', String(n)).predictedNode);
  }
  assert.ok(draws.every(n => C.roles.includes(n)));
  assert.ok(draws.includes('spine'), 'some cards tell the truth');
  assert.ok(draws.some(n => n !== 'spine'), 'some cards lie');
  assert.equal(r.summary('p1').readings.length, 1, 'only the latest draw is kept');
  assert.equal(r.nextPhase(), 1);
  assert.deepEqual(r.summary('p1').readings, []);
});

test('D127/D152: the visited path is charted privately — star map anywhere, red string board at your own anchor', () => {
  const r = rig();
  // No crossings recorded yet: fall back to the previous and current node.
  const first = r.cast('p1', 'D127', 'self');
  assert.deepEqual(first.paths, [{ monsterId: 'dev-haunt', nodes: ['spine', 'mouth'] }]);

  for (const [fromNode, toNode] of [['mouth', 'spine'], ['spine', 'hall-fork'], ['hall-fork', 'spine'], ['spine', 'corner-b']]) {
    Object.assign(r.monster(), { previousNode: fromNode, nodeRole: toNode });
    assert.deepEqual(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode, toNode }), { triggered: [] });
  }
  const path = ['mouth', 'spine', 'hall-fork', 'spine', 'corner-b'];
  const map = r.give('p1', 'D127', '02');
  assert.throws(() => r.use('p1', map, 'anchor:hall'), /Invalid item target/);
  assert.deepEqual(r.use('p1', map, 'self').paths, [{ monsterId: 'dev-haunt', nodes: path }]);
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'visited-path', paths: [{ monsterId: 'dev-haunt', nodes: path }], readAt: r.now, sourceId: 'D127' }]);
  assert.deepEqual(r.summary('p2').readings, []);
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('corner-b'), false, 'the event does not carry the path');

  const board = r.give('p2', 'D152');
  assert.throws(() => r.use('p2', board, 'self'), /Stand at your selected anchor/);
  assert.throws(() => r.use('p2', board, 'anchor:spine'), /Stand at your selected anchor/);
  assert.deepEqual(r.use('p2', board, 'anchor:hall').paths, [{ monsterId: 'dev-haunt', nodes: path }]);
  assert.deepEqual(r.summary('p2').readings, [{ kind: 'visited-path', anchorId: 'hall', paths: [{ monsterId: 'dev-haunt', nodes: path }], readAt: r.now, sourceId: 'D152' }]);
  assert.equal(r.summary('p1').readings.length, 1, 'the board is not shown to the map reader');

  // A chart is where it HAS been: later movement does not redraw it.
  Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'corner-b', toNode: 'corner-a' });
  assert.deepEqual(r.summary('p1').readings[0].paths[0].nodes, path);
  assert.equal(r.nextPhase(), 2);
  assert.deepEqual([r.summary('p1').readings, r.summary('p2').readings], [[], []]);
  assert.deepEqual(r.rt.state[KEY].trails[0].nodes, [...path, 'corner-a'], 'the trail itself outlives the phase');

  r.rt.state.monsters = {};
  assert.throws(() => r.cast('p1', 'D127', 'self', '03'), /No monster path/);
});

test('D130: the comet makes the Director announce the next event to everyone', () => {
  const r = rig();
  const comet = r.give('p1', 'D130');
  assert.throws(() => r.use('p1', comet, 'room'), /no upcoming event/);
  assert.equal(r.rt.state.items[comet].uses, 1, 'the single use is not wasted');
  assert.equal(r.player('p1').sanity, 100);
  r.director({ kind: 'event', recordId: 'e1', text: 'The lights go out' });
  r.director({ kind: 'event', recordId: 'e2', text: 'The cellar floods' });
  assert.throws(() => r.use('p1', comet, 'self'), /Invalid item target/);
  assert.deepEqual(r.summary('p2').announcements, [], 'nothing leaks before the comet is shown');

  const result = r.use('p1', comet, 'room');
  assert.deepEqual([result.recordId, result.text], ['e1', 'The lights go out']);
  const notice = [{ kind: 'announcement', recordId: 'e1', text: 'The lights go out', at: r.now, sourceId: 'D130' }];
  assert.deepEqual(r.summary('p1').announcements, notice);
  assert.deepEqual(r.summary('p2').announcements, notice);
  assert.equal(r.usedEvents().at(-1).text, 'The lights go out');
  assert.deepEqual(Fringe.directorRecords(r.rt).map(x => [x.recordId, x.used]), [['e1', true], ['e2', false]]);
  assert.equal(JSON.stringify(r.summary('p2')).includes('cellar floods'), false, 'the event after next stays hidden');
  assert.equal(r.cast('p2', 'D130', 'room', '02').recordId, 'e2');
  assert.throws(() => r.cast('p2', 'D130', 'room', '03'), /no upcoming event/);
});

test('D131: from the Starting Hall, a private live look at a distant anchor’s monster and hidden items for 8s', () => {
  const r = rig();
  const scope = r.give('p1', 'D131');
  assert.throws(() => r.use('p1', scope, 'anchor:hall'), /distant anchor/);
  assert.throws(() => r.use('p1', scope, 'anchor:yard'), /distant anchor/);
  assert.throws(() => r.use('p1', scope, 'self'), /distant anchor/);
  r.player('p1').nodeRole = 'hall-fork';
  assert.throws(() => r.use('p1', scope, 'anchor:mouth'), /Starting Hall/);
  r.player('p1').nodeRole = 'hall';

  const hidden = Object.values(r.rt.state.items).filter(it => it.owner === null && !it.found && it.nodeRole === 'mouth').map(it => ({ itemId: it.id, typeId: it.typeId }));
  assert.ok(hidden.length > 0);
  const result = r.use('p1', scope, 'anchor:mouth');
  assert.equal(result.expiresAt, r.now + 8000);
  assert.deepEqual(result.monsters, [{ monsterId: 'dev-haunt', species: 'minotaur', kind: 'normal' }]);
  assert.deepEqual(result.hiddenItems, hidden.slice(0, 64));
  const event = r.usedEvents().at(-1);
  assert.deepEqual(Object.keys(event).sort(), ['actor', 'at', 'expiresAt', 'itemId', 'operation', 'sourceId', 'type', 'usesRemaining'], 'not even where it points');
  assert.equal(JSON.stringify(event).includes('mouth'), false);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.equal(r.player('p1').nodeRole, 'hall', 'seen without going there');

  // Live for the duration: found items and departed monsters drop out of view.
  r.rt.state.items[hidden[0].itemId].found = true;
  r.monster().nodeRole = 'spine';
  const view = r.summary('p1').reveals;
  assert.deepEqual(view, [{ sourceId: 'D131', kind: 'telescope', expiresAt: r.now + 8000, anchorId: 'mouth', monsters: [], hiddenItems: hidden.slice(1, 65) }]);
  assert.equal(r.advance(7999), 0);
  assert.equal(r.summary('p1').reveals.length, 1);
  assert.equal(r.advance(1), 1);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D132/D155: the Director must say whether an object, claim or message is real — privately, and never free', () => {
  const r = rig();
  r.director({ kind: 'claim', recordId: 'c1', text: 'The cellar door is locked', real: false });
  r.director({ kind: 'object', recordId: 'o1', text: 'A silver key on the table', real: true });
  r.director({ kind: 'message', recordId: 'm1', text: 'Your friend is in the yard', real: false });
  r.director({ kind: 'message', recordId: 'm2', text: 'It fears salt', real: true });

  const card = r.give('p1', 'D132');
  assert.throws(() => r.use('p1', card, 'claim:nope'), /no such claim/);
  assert.throws(() => r.use('p1', card, 'claim:m1'), /no such claim/, 'the card tests objects and claims, not messages');
  assert.throws(() => r.use('p1', card, 'room'), /Director has put in the room/);
  assert.throws(() => r.use('p1', card, 'claim:'), /Director has put in the room/);
  assert.deepEqual([r.rt.state.items[card].uses, r.player('p1').sanity], [2, 100], 'refusals cost nothing');
  assert.deepEqual(r.use('p1', card, 'claim:c1'), { sourceId: 'D132', operation: 'test_object_or_claim', recordId: 'c1', real: false });
  assert.deepEqual(Object.keys(r.usedEvents().at(-1)).sort(), ['actor', 'at', 'itemId', 'operation', 'sourceId', 'target', 'type', 'usesRemaining'], 'the verdict is not logged');
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'claim-test', recordId: 'c1', real: false, readAt: r.now, sourceId: 'D132' }]);
  assert.deepEqual(r.summary('p2').readings, []);
  r.advance(15000);
  assert.equal(r.use('p1', card, 'claim:o1').real, true);

  const decoder = r.give('p2', 'D155');
  assert.throws(() => r.use('p2', decoder, 'message:c1'), /no such claim/, 'the decoder tests messages only');
  assert.throws(() => r.use('p2', decoder, 'claim:m1'), /Director has put in the room/);
  assert.equal(r.use('p2', decoder, 'message:m1').real, false);
  r.advance(15000);
  assert.equal(r.use('p2', decoder, 'message:m2').real, true);
  assert.deepEqual(r.summary('p2').readings, [{ kind: 'message-test', recordId: 'm2', real: true, readAt: r.now, sourceId: 'D155' }]);
  assert.equal(r.summary('p1').readings.every(x => x.sourceId === 'D132'), true);
});

test('D133: the worn coat blocks exactly one spray-type attack, costs no Sanity, and waits until used', () => {
  const r = rig();
  const coat = r.give('p1', 'D133');
  assert.throws(() => r.use('p1', coat, 'room'), /Invalid item target/);
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 20, 'acid'), null, 'no coat, no block');
  r.use('p1', coat, 'self');
  assert.equal(r.player('p1').sanity, 100, 'not a spell');
  assert.throws(() => r.use('p1', coat, 'self'), /already worn/);
  assert.deepEqual([r.summary('p1').sprayShieldWorn, r.summary('p2').sprayShieldWorn], [true, false]);
  assert.equal(r.nextPhase(), 0, 'passive until used, not until the phase ends');

  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 20), null, 'an attack of unknown kind is not a spray');
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 20, 'melee'), null);
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 0, 'acid'), null);
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', NaN, 'acid'), null);
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p2', 20, 'acid'), null);
  assert.equal(r.summary('p1').sprayShieldWorn, true);
  assert.deepEqual(Fringe.consumeHealthBlock(r.rt, 'p1', 20, 'acid'), { blocked: true, reduced: 0, sourceId: 'D133' });
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 20, 'acid'), null, 'one attack per wear');
  assert.deepEqual(r.events('science-fringe-spray-blocked').map(e => [e.actor, e.attackKind]), [['p1', 'acid']]);
  for (const kind of ['spray', 'splash', 'spit']) {
    r.cast('p1', 'D133', 'self', kind);
    assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 5, kind).blocked, true, kind);
  }
});

test('D134: the fossil exposes a false Director claim to the whole group, and proves nothing against a true one', () => {
  const r = rig();
  r.director({ kind: 'claim', recordId: 'lie', text: 'The cellar door is locked', real: false });
  r.director({ kind: 'claim', recordId: 'fact', text: 'It fears salt', real: true });
  r.director({ kind: 'message', recordId: 'm1', text: 'Your friend is in the yard', real: false });
  const fossil = r.give('p1', 'D134');
  assert.throws(() => r.use('p1', fossil, 'claim:nope'), /no such claim/);
  assert.throws(() => r.use('p1', fossil, 'claim:m1'), /no such claim/);
  assert.throws(() => r.use('p1', fossil, 'self'), /Director claim/);

  const miss = r.use('p1', fossil, 'claim:fact');
  assert.deepEqual([miss.exposed, r.rt.state.items[fossil].uses, r.player('p1').sanity], [false, 1, 90], 'a true claim still costs the use');
  assert.deepEqual(r.summary('p2').exposures, []);
  r.advance(15000);
  const hit = r.use('p1', fossil, 'claim:lie');
  assert.equal(hit.exposed, true);
  const exposure = [{ kind: 'exposure', recordId: 'lie', text: 'The cellar door is locked', at: r.now, sourceId: 'D134' }];
  assert.deepEqual(r.summary('p1').exposures, exposure);
  assert.deepEqual(r.summary('p2').exposures, exposure);
  assert.throws(() => r.cast('p2', 'D134', 'claim:lie', '02'), /already exposed/);
  assert.equal(r.nextPhase(), 1);
  assert.deepEqual(r.summary('p2').exposures, []);
});

test('D137: the helix shows one player’s true identity to the holder only', () => {
  const r = rig();
  r.director({ kind: 'identity', recordId: 'p2', identity: 'traitor' });
  const helix = r.give('p1', 'D137');
  assert.throws(() => r.use('p1', helix, 'player:ghost'), /Unknown player/);
  assert.throws(() => r.use('p1', helix, 'player:p1'), /no identity record/);
  assert.throws(() => r.use('p1', helix, 'self'), /Choose a player/);
  assert.equal(r.rt.state.items[helix].uses, 1);
  const result = r.use('p1', helix, 'player:p2');
  assert.deepEqual([result.playerId, result.identity, result.targetId], ['p2', 'traitor', 'p2']);
  const event = JSON.stringify(r.usedEvents().at(-1));
  for (const secret of ['traitor', '"identity"']) assert.equal(event.includes(secret), false, `event hides ${secret}`);
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'identity', playerId: 'p2', identity: 'traitor', readAt: r.now, sourceId: 'D137' }]);
  assert.deepEqual(r.summary('p2').readings, [], 'the suspect is not told what the helix showed');
  for (const identity of ['genuine', 'copy']) {
    r.director({ kind: 'identity', recordId: 'p1', identity });
    assert.equal(r.cast('p2', 'D137', 'player:p1', identity).identity, identity);
  }
});

test('D138: the rocket breaks a grab, bursts to a neighbouring anchor, and no monster may follow that move', () => {
  const r = rig();
  const rocket = r.give('p1', 'D138');
  r.monster().targetId = 'p1';
  assert.throws(() => r.use('p1', rocket, 'anchor:spine'), /neighbouring anchor/);
  assert.throws(() => r.use('p1', rocket, 'anchor:hall'), /neighbouring anchor/);
  assert.throws(() => r.use('p1', rocket, 'anchor:yard'), /neighbouring anchor/);
  assert.throws(() => r.use('p1', rocket, 'self'), /neighbouring anchor to escape/);
  r.rt.state.objective.holds.p1 = { role: 'hall' };
  assert.throws(() => r.use('p1', rocket, 'anchor:hall-fork'), /objective hold/);
  delete r.rt.state.objective.holds.p1;
  assert.deepEqual([r.player('p1').nodeRole, r.monster().targetId, r.rt.state.items[rocket].uses], ['hall', 'p1', 1]);

  const result = r.use('p1', rocket, 'anchor:hall-fork');
  assert.deepEqual([result.fromNode, result.toNode, result.brokenGrabs], ['hall', 'hall-fork', ['dev-haunt']]);
  assert.equal(r.player('p1').nodeRole, 'hall-fork');
  assert.equal(r.monster().targetId, null);
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork'), false);
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), true, 'only the escape direction is shut');
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'spine', 'hall-fork'), true, 'only that edge is shut');
  assert.equal(Fringe.onMove(r.rt, 'p2'), null);
  assert.deepEqual(Fringe.onMove(r.rt, 'p1'), { clearedEscape: true });
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork'), true, '"that move" is over once the escaper moves again');
  assert.equal(Fringe.onMove(r.rt, 'p1'), null);

  // A monster locked on someone else keeps its lock, and the block also lapses with the phase.
  const other = rig();
  other.monster().targetId = 'p2';
  assert.deepEqual(other.cast('p1', 'D138', 'anchor:corner-a').brokenGrabs, []);
  assert.equal(other.monster().targetId, 'p2');
  assert.equal(Fringe.canCross(other.rt, 'dev-haunt', 'hall', 'corner-a'), false);
  assert.equal(other.nextPhase(), 1);
  assert.equal(Fringe.canCross(other.rt, 'dev-haunt', 'hall', 'corner-a'), true);

  const def = Fringe.itemDefinitions().find(d => d.id === 'D138');
  assert.deepEqual(def.pendingWeaponMode, { damage: 30, knockbackNodes: 1, splashDamage: 10, rockets: 10 });
  assert.ok(def.blockedClauses.some(x => /Weapon use/.test(x)), 'the unimplemented weapon use is declared');
});

test('D139: cancels exactly one active taunt or whisper, and is refused for free when there is none', () => {
  const r = rig();
  const lens = r.give('p1', 'D139');
  r.statuses().push(status('p2', 'taunt'), status('p1', 'whisper', { expiresAt: r.now - 1 }), status('p1', 'fear'));
  assert.throws(() => r.use('p1', lens, 'self'), /No taunt or whisper/);
  assert.deepEqual([r.rt.state.items[lens].uses, r.player('p1').sanity], [3, 100]);
  assert.throws(() => r.use('p1', lens, 'room'), /Invalid item target/);

  r.statuses().push({ ...status('hall', 'whisper'), subjectType: 'anchor' }, status('p1', 'taunt'), { ...status('spine', 'whisper'), subjectType: 'anchor' });
  assert.equal(r.use('p1', lens, 'self').cancelledType, 'whisper');
  const left = () => r.statuses().map(s => `${s.subjectType}:${s.subjectId}:${s.type}`);
  assert.deepEqual(left(), ['player:p2:taunt', 'player:p1:whisper', 'player:p1:fear', 'player:p1:taunt', 'anchor:spine:whisper'], 'only the whisper at the holder’s anchor went');
  r.advance(15000);
  assert.equal(r.use('p1', lens, 'self').cancelledType, 'taunt');
  assert.deepEqual(left(), ['player:p2:taunt', 'player:p1:whisper', 'player:p1:fear', 'anchor:spine:whisper'], 'another player’s taunt and an anchor elsewhere are untouched');
  r.advance(15000);
  assert.throws(() => r.use('p1', lens, 'self'), /No taunt or whisper/);

  // Statuses kept by the cleanse module count too.
  r.rt.state.statusCleanseItems.statuses ??= [];
  r.rt.state.statusCleanseItems.statuses.push(status('p1', 'taunt'));
  assert.equal(r.use('p1', lens, 'self').cancelledType, 'taunt');
  assert.equal(r.rt.state.statusCleanseItems.statuses.length, 0);
});

test('D141/D157: one truthful Director answer — the cans root the holder until lowered, the file does not', () => {
  const r = rig();
  r.director({ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs' });
  r.director({ kind: 'answer', recordId: 'q2', text: 'Three more rounds' });
  const cans = r.give('p1', 'D141');
  assert.throws(() => r.use('p1', cans, 'question:nope'), /no truthful answer/);
  assert.throws(() => r.use('p1', cans, 'self'), /Choose a question/);
  assert.throws(() => r.use('p1', cans, 'release'), /not holding/);
  assert.equal(r.rt.state.items[cans].uses, 2);

  const first = r.use('p1', cans, 'question:q1');
  assert.deepEqual([first.questionId, first.text], ['q1', 'It sleeps under the stairs']);
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('stairs'), false, 'the answer is not logged');
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs', readAt: r.now, sourceId: 'D141' }]);
  assert.deepEqual(r.summary('p2').readings, []);
  assert.deepEqual([Fringe.isMovementBlocked(r.rt, 'p1'), Fringe.isMovementBlocked(r.rt, 'p2')], [true, false]);
  assert.deepEqual([r.summary('p1').movementBlocked, r.summary('p2').movementBlocked], [true, false]);

  r.advance(20000);
  assert.throws(() => r.use('p1', cans, 'question:q2'), /already active/, 'both hands are full');
  const sanity = r.player('p1').sanity;
  assert.deepEqual(r.use('p1', cans, 'release'), { sourceId: 'D141', operation: 'still_truth_ask', released: true });
  assert.deepEqual([r.rt.state.items[cans].uses, r.player('p1').sanity], [1, sanity], 'lowering the cans is free');
  assert.equal(Fringe.isMovementBlocked(r.rt, 'p1'), false);
  assert.throws(() => r.use('p1', cans, 'release'), /not holding/);
  assert.equal(r.use('p1', cans, 'question:q2').text, 'Three more rounds');
  assert.equal(r.rt.state.items[cans].spent, true);
  assert.equal(r.use('p1', cans, 'release').released, true, 'a spent, cooling item can still be put down');
  assert.equal(r.events('science-fringe-cans-lowered').length, 2);

  // The phase ending lowers them as well.
  r.cast('p1', 'D141', 'question:q1', '02');
  assert.equal(Fringe.isMovementBlocked(r.rt, 'p1'), true);
  r.nextPhase();
  assert.equal(Fringe.isMovementBlocked(r.rt, 'p1'), false);

  const file = r.give('p2', 'D157');
  assert.throws(() => r.use('p2', file, 'question:nope'), /no truthful answer/);
  assert.throws(() => r.use('p2', file, 'release'), /Choose a question/);
  assert.equal(r.use('p2', file, 'question:q1').text, 'It sleeps under the stairs');
  assert.equal(Fringe.isMovementBlocked(r.rt, 'p2'), false, 'the holder can keep moving');
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('stairs'), false);
  assert.deepEqual(r.summary('p2').readings.map(x => [x.kind, x.sourceId, x.text]), [['answer', 'D157', 'It sleeps under the stairs']]);
});

test('D142: replays the Director’s last statement word for word and shows whether it changed', () => {
  const r = rig();
  const book = r.give('p1', 'D142');
  assert.throws(() => r.use('p1', book, 'room'), /no statement to replay/);
  assert.throws(() => r.use('p1', book, 'self'), /Invalid item target/);
  r.director({ kind: 'statement', recordId: 's1', text: 'The door is safe' });
  r.director({ kind: 'statement', recordId: 's2', text: 'The cellar is empty' });
  const honest = r.use('p1', book, 'room');
  assert.deepEqual([honest.recordId, honest.originalText, honest.currentText, honest.changed], ['s2', 'The cellar is empty', 'The cellar is empty', false]);
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('cellar'), false);

  // The Director rewrites its story; the notebook still has the first wording.
  r.director({ kind: 'statement', recordId: 's2', text: 'The cellar was always full' });
  r.advance(15000);
  const caught = r.use('p1', book, 'room');
  assert.deepEqual([caught.originalText, caught.currentText, caught.changed], ['The cellar is empty', 'The cellar was always full', true]);
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'replay', recordId: 's2', originalText: 'The cellar is empty', currentText: 'The cellar was always full', changed: true, readAt: r.now, sourceId: 'D142' }]);
  assert.deepEqual(r.summary('p2').readings, []);
});

test('D146: the uniformed wearer cannot be panicked for one phase', () => {
  const r = rig();
  const uniform = r.give('p1', 'D146');
  assert.throws(() => r.use('p1', uniform, 'room'), /Invalid item target/);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'panic' }), true);
  r.use('p1', uniform, 'self');
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'panic' }), false);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p2', type: 'panic' }), true);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'fear' }), true);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'p1', type: 'panic' }), true);
  assert.equal(Fringe.canApplyStatus(r.rt), true);
  assert.deepEqual([r.summary('p1').panicGuarded, r.summary('p2').panicGuarded], [true, false]);
  r.advance(15000);
  assert.throws(() => r.use('p1', uniform, 'self'), /already active/);
  assert.equal(r.rt.state.items[uniform].uses, 1, 'a refused repeat does not spend a use');
  assert.equal(r.nextPhase(), 1);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'panic' }), true);
});

test('D151: the foil hat eats one mind-read or whisper, and its wearer is loud until it does', () => {
  const r = rig();
  const hat = r.give('p1', 'D151');
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }), null);
  r.use('p1', hat, 'self');
  assert.equal(r.player('p1').sanity, 90);
  assert.throws(() => r.use('p1', hat, 'self'), /already worn/);
  assert.deepEqual([Fringe.isLoud(r.rt, 'p1'), Fringe.isLoud(r.rt, 'p2')], [true, false]);
  assert.deepEqual([r.summary('p1').foilHatWorn, r.summary('p1').loud, r.summary('p2').foilHatWorn, r.summary('p2').loud], [true, true, false, false]);
  assert.equal(r.nextPhase(), 0, 'passive until used');

  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'taunt' }), null, 'a taunt is not a mind-read');
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p2', kind: 'whisper' }), null);
  assert.equal(Fringe.interceptMindEvent(r.rt), null);
  assert.deepEqual(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }), { blocked: true, sourceId: 'D151' });
  assert.equal(Fringe.isLoud(r.rt, 'p1'), false, 'the hat is gone once it has done its job');
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }), null);
  r.use('p1', hat, 'self');
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'mind-read' }).blocked, true);
  assert.deepEqual(r.events('science-fringe-mind-blocked').map(e => [e.actor, e.kind]), [['p1', 'whisper'], ['p1', 'mind-read']]);
});

test('D154: a placed camera shows the passing monster’s true form to the whole group, once, until the round ends', () => {
  const r = rig();
  const cam = r.give('p1', 'D154');
  assert.throws(() => r.use('p1', cam, 'anchor:spine'), /Stand at your selected anchor/);
  assert.throws(() => r.use('p1', cam, 'self'), /Stand at your selected anchor/);
  r.use('p1', cam, 'anchor:hall');
  assert.deepEqual(r.summary('p2').cameraAnchors, ['hall']);
  assert.throws(() => r.cast('p2', 'D154', 'anchor:hall', '02'), /already watches/);

  assert.equal(Fringe.onMonsterCross(r.rt, { monsterId: 'nope', fromNode: 'hall-fork', toNode: 'hall' }), null);
  assert.equal(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall-fork', toNode: 'yard' }), null);
  assert.equal(Fringe.onMonsterCross(r.rt), null);
  assert.deepEqual(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'spine', toNode: 'hall-fork' }), { triggered: [] });
  assert.deepEqual(r.summary('p2').sightings, []);

  Object.assign(r.monster(), { species: 'ghost', kind: 'boss' });
  const form = { monsterId: 'dev-haunt', species: 'ghost', monsterKind: 'boss', anchorId: 'hall' };
  assert.deepEqual(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall-fork', toNode: 'hall' }), { triggered: [form] });
  for (const viewer of ['p1', 'p2']) assert.deepEqual(r.summary(viewer).sightings, [{ kind: 'sighting', ...form, at: r.now, sourceId: 'D154' }]);
  assert.deepEqual(r.events('science-fringe-camera-triggered').map(e => [e.actor, e.monsterId, e.species, e.monsterKind, e.anchorId]), [['p1', 'dev-haunt', 'ghost', 'boss', 'hall']]);
  assert.deepEqual(r.summary('p2').cameraAnchors, [], 'a camera fires once');
  assert.deepEqual(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall', toNode: 'hall-fork' }), { triggered: [] });

  // Leaving the watched anchor is passing it too.
  r.cast('p2', 'D154', 'anchor:hall', '03');
  assert.equal(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall', toNode: 'corner-a' }).triggered.length, 1);

  // Untriggered, it comes down when the round ends.
  r.advance(15000);
  r.use('p1', cam, 'anchor:hall');
  assert.equal(r.nextPhase(), 3, 'two sightings and the idle camera lapse');
  assert.deepEqual([r.summary('p1').cameraAnchors, r.summary('p1').sightings], [[], []]);
  assert.deepEqual(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'corner-a', toNode: 'hall' }), { triggered: [] });
});

test('D158/D167: real or Director fake — the sample once per haunt at any monster, the scale only at one in view', () => {
  const r = rig();
  r.director({ kind: 'decoy', recordId: 'mirage', real: false, nodeRole: 'hall' });
  r.director({ kind: 'decoy', recordId: 'far-mirage', real: false });
  const sample = r.give('p1', 'D158');
  assert.throws(() => r.use('p1', sample, 'monster:nope'), /Unknown monster/);
  assert.throws(() => r.use('p1', sample, 'self'), /named monster/);
  const real = r.use('p1', sample, 'monster:dev-haunt');
  assert.deepEqual([real.monsterId, real.isFake], ['dev-haunt', false]);
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('isFake'), false, 'the verdict is not logged');
  assert.deepEqual(r.summary('p1').readings, [{ kind: 'monster-truth', monsterId: 'dev-haunt', isFake: false, readAt: r.now, sourceId: 'D158' }]);
  assert.deepEqual(r.summary('p2').readings, []);
  assert.throws(() => r.cast('p1', 'D158', 'monster:mirage', '02'), /already thrown this haunt/);
  assert.equal(r.rt.state.items['r2-d158-02'].uses, 1, 'the refused second sample is kept');
  assert.equal(r.cast('p2', 'D158', 'monster:far-mirage', '03').isFake, true, 'each player gets their own throw, at any range');
  // A round reset wipes effects but not the once-per-haunt ledger.
  Fringe.reset(r.rt);
  assert.deepEqual(Fringe.directorRecords(r.rt), []);
  assert.throws(() => r.cast('p1', 'D158', 'monster:dev-haunt', '04'), /already thrown this haunt/);
  // A new haunt is a new throw.
  r.rt.state.id = 'next-haunt';
  assert.equal(r.cast('p1', 'D158', 'monster:dev-haunt', '05').isFake, false);

  const s = rig();
  const scale = s.give('p1', 'D167');
  assert.throws(() => s.use('p1', scale, 'monster:dev-haunt'), /must be in view/);
  assert.deepEqual([s.rt.state.items[scale].uses, s.player('p1').sanity], [2, 100]);
  s.monster().nodeRole = 'hall-fork';
  assert.equal(s.use('p1', scale, 'monster:dev-haunt').isFake, false);
  s.director({ kind: 'decoy', recordId: 'dev-haunt', real: false });
  s.advance(15000);
  assert.equal(s.use('p1', scale, 'monster:dev-haunt').isFake, true, 'the Director can mark a listed monster as its fake');
  s.director({ kind: 'decoy', recordId: 'mirage', real: false, nodeRole: 'hall' });
  s.director({ kind: 'decoy', recordId: 'far-mirage', real: false });
  s.director({ kind: 'decoy', recordId: 'vouched', real: true, nodeRole: 'hall' });
  assert.equal(s.cast('p2', 'D167', 'monster:mirage').isFake, true, 'a fake standing at your own anchor is in view');
  assert.equal(s.cast('p2', 'D167', 'monster:vouched', '02').isFake, false);
  assert.throws(() => s.cast('p2', 'D167', 'monster:far-mirage', '03'), /must be in view/);
  assert.equal(s.usedEvents().some(e => JSON.stringify(e).includes('isFake')), false);
});

test('D159: one supporting monster stands down and does nothing for 10s', () => {
  const r = rig();
  const badge = r.give('p1', 'D159');
  assert.throws(() => r.use('p1', badge, 'monster:nope'), /Unknown monster/);
  for (const kind of ['normal', 'boss']) {
    r.monster().kind = kind;
    assert.throws(() => r.use('p1', badge, 'monster:dev-haunt'), /supporting monster or servant/);
  }
  assert.equal(r.rt.state.items[badge].uses, 2);
  Object.assign(r.monster(), { kind: 'swarm-weakling', targetId: 'p2' });
  const result = r.use('p1', badge, 'monster:dev-haunt');
  assert.deepEqual([result.monsterId, result.expiresAt], ['dev-haunt', r.now + 10000]);
  assert.equal(r.monster().targetId, null);
  assert.equal(Fringe.isMonsterStoodDown(r.rt, 'dev-haunt'), true);
  assert.equal(Fringe.isMonsterStoodDown(r.rt, 'other'), false);
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false);
  assert.equal(Fringe.canCross(r.rt, 'other', 'mouth', 'spine'), true);
  assert.deepEqual([Fringe.canTarget(r.rt, 'dev-haunt', 'p1'), Fringe.canTarget(r.rt, 'dev-haunt', 'p2'), Fringe.canTarget(r.rt, 'other', 'p2')], [false, false, true]);
  assert.deepEqual(r.summary('p2').stoodDownMonsterIds, ['dev-haunt']);
  assert.throws(() => r.cast('p2', 'D159', 'monster:dev-haunt', '02'), /already standing down/);
  assert.equal(r.advance(9999), 0);
  assert.equal(Fringe.isMonsterStoodDown(r.rt, 'dev-haunt'), true);
  assert.equal(r.advance(1), 1);
  assert.equal(Fringe.isMonsterStoodDown(r.rt, 'dev-haunt'), false);
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), true);
  assert.deepEqual(r.summary('p2').stoodDownMonsterIds, []);
  for (const kind of ['support', 'servant']) {
    r.monster().kind = kind;
    assert.equal(r.cast('p2', 'D159', 'monster:dev-haunt', kind).monsterId, 'dev-haunt');
    r.advance(10000);
  }
});

test('D160: every player hears the same true clue at once', () => {
  const r = rig(3);
  const radio = r.give('p1', 'D160');
  assert.throws(() => r.use('p1', radio, 'room'), /no true clue/);
  assert.equal(r.rt.state.items[radio].uses, 2);
  r.director({ kind: 'clue', recordId: 'k1', text: 'The key is in the well' });
  assert.throws(() => r.use('p1', radio, 'self'), /Invalid item target/);
  assert.equal(JSON.stringify(r.summary('p2')).includes('well'), false, 'unbroadcast clues stay with the Director');
  const result = r.use('p1', radio, 'room');
  assert.deepEqual([result.recordId, result.text], ['k1', 'The key is in the well']);
  const heard = [{ kind: 'broadcast', recordId: 'k1', text: 'The key is in the well', at: r.now, sourceId: 'D160' }];
  for (const viewer of ['p1', 'p2', 'p3']) assert.deepEqual(r.summary(viewer).broadcasts, heard, `${viewer} hears the same clue`);
  r.advance(20000);
  assert.throws(() => r.use('p1', radio, 'room'), /no true clue/, 'a clue is broadcast once');
  r.director({ kind: 'clue', recordId: 'k2', text: 'Salt stops it' });
  assert.equal(r.use('p1', radio, 'room').text, 'Salt stops it');
  assert.equal(r.summary('p3').broadcasts.length, 2);
});

test('D162: the calf buys one extra item and gives the monster +1 speed tier for the phase', () => {
  const r = rig();
  const calf = r.give('p1', 'D162');
  assert.throws(() => r.use('p1', calf, 'room'), /Invalid item target/);
  const result = r.use('p1', calf, 'self');
  assert.deepEqual([result.extraItems, result.speedTierBonus], [1, 1]);
  assert.equal(r.player('p1').sanity, 80);
  assert.deepEqual([Fringe.capacityBonus(r.rt, 'p1'), Fringe.capacityBonus(r.rt, 'p2')], [1, 0]);
  assert.equal(Fringe.monsterSpeedTierBonus(r.rt, 'dev-haunt'), 1);
  assert.deepEqual([r.summary('p1').extraItemSlots, r.summary('p2').extraItemSlots, r.summary('p2').monsterSpeedTierBonus], [1, 0, 1]);
  r.advance(30000);
  assert.throws(() => r.use('p1', calf, 'self'), /already active/);

  assert.equal(Fringe.consumeExtraItemGrant(r.rt, 'p2'), null);
  assert.deepEqual(Fringe.consumeExtraItemGrant(r.rt, 'p1'), { consumed: true, sourceId: 'D162' });
  assert.equal(Fringe.consumeExtraItemGrant(r.rt, 'p1'), null, 'one extra item');
  assert.equal(Fringe.capacityBonus(r.rt, 'p1'), 0);
  assert.equal(Fringe.monsterSpeedTierBonus(r.rt), 1, 'the price is still being paid');
  assert.equal(r.events('science-fringe-extra-item-taken').length, 1);
  r.cast('p2', 'D162', 'self', '02');
  assert.equal(Fringe.monsterSpeedTierBonus(r.rt), 2, 'each bargain raises the monster again');
  assert.equal(r.nextPhase(), 2);
  assert.deepEqual([Fringe.monsterSpeedTierBonus(r.rt), Fringe.capacityBonus(r.rt, 'p2'), r.summary('p1').monsterSpeedTierBonus], [0, 0, 0]);
});

test('D168: a truthful private forecast of the next node, live for 10s', () => {
  const r = rig();
  r.monster().nextNode = 'spine';
  const report = r.give('p1', 'D168');
  assert.throws(() => r.use('p1', report, 'room'), /Invalid item target/);
  const result = r.use('p1', report, 'self');
  assert.deepEqual(result.monsters, [{ monsterId: 'dev-haunt', nextNode: 'spine' }]);
  assert.equal(result.expiresAt, r.now + 10000);
  const event = JSON.stringify(r.usedEvents().at(-1));
  for (const secret of ['spine', 'nextNode', 'monsters']) assert.equal(event.includes(secret), false, `event hides ${secret}`);
  assert.deepEqual(r.summary('p2').reveals, []);
  r.monster().nextNode = 'cellar-mouth';
  assert.deepEqual(r.summary('p1').reveals, [{ sourceId: 'D168', kind: 'forecast', expiresAt: r.now + 10000, monsters: [{ monsterId: 'dev-haunt', nextNode: null }] }], 'a non-catalog node is never shown');
  r.monster().nextNode = 'hall-fork';
  assert.equal(r.summary('p1').reveals[0].monsters[0].nextNode, 'hall-fork', 'the forecast follows the monster while it lasts');
  assert.equal(r.advance(9999), 0);
  assert.equal(r.advance(1), 1);
  assert.deepEqual(r.summary('p1').reveals, []);
  r.rt.state.monsters = {};
  r.advance(15000);
  assert.throws(() => r.use('p1', report, 'self'), /No monster to forecast/);
});

test('D178: the stamp shows the holder the true view for 10s, whether or not a fake was up', () => {
  const r = rig();
  const stamp = r.give('p1', 'D178');
  assert.throws(() => r.use('p1', stamp, 'room'), /Invalid item target/);
  assert.equal(Fringe.blocksFakeView(r.rt, 'p1'), false);
  // No fake view is active, and the stamp still works: a refusal would be a free truth test.
  const result = r.use('p1', stamp, 'self');
  assert.equal(result.expiresAt, r.now + 10000);
  assert.deepEqual([Fringe.blocksFakeView(r.rt, 'p1'), Fringe.blocksFakeView(r.rt, 'p2')], [true, false]);
  assert.deepEqual([r.summary('p1').trueViewActive, r.summary('p2').trueViewActive], [true, false]);
  assert.equal(r.advance(9999), 0);
  assert.equal(Fringe.blocksFakeView(r.rt, 'p1'), true);
  assert.equal(r.advance(1), 1);
  assert.equal(Fringe.blocksFakeView(r.rt, 'p1'), false);
  r.advance(5000);
  r.use('p1', stamp, 'self');
  r.cast('p1', 'D178', 'self', '02');
  assert.equal(r.rt.state[KEY].timed.length, 1, 'a second stamp replaces the first');
});

test('Director ledger: strict server-only producers that never reach a player unspent', () => {
  const r = rig();
  const bad = [null, [], 'claim', {}, { kind: 'rumour', recordId: 'x', text: 'y' }, { kind: 'claim', recordId: '', text: 'x', real: true },
    { kind: 'claim', recordId: 'c', text: '', real: true }, { kind: 'claim', recordId: 'c', text: 'x' }, { kind: 'claim', recordId: 'c', text: 'x', real: 'yes' },
    { kind: 'claim', recordId: 'c', text: 'x'.repeat(281), real: true }, { kind: 'claim', recordId: 'c'.repeat(129), text: 'x', real: true },
    { kind: 'identity', recordId: 'p1', identity: 'alien' }, { kind: 'decoy', recordId: 'm', real: false, nodeRole: 'yard' }, { kind: 'decoy', recordId: 'm' },
    { kind: 'answer', recordId: 'q', text: 7 }, { kind: 'constructor', recordId: 'q', text: 'x' }, Object.create({ kind: 'claim', recordId: 'c', text: 'x', real: true })];
  for (const input of bad) assert.throws(() => Fringe.recordDirector(r.rt, input), /Invalid Director record/, JSON.stringify(input));
  assert.equal(Object.hasOwn(r.rt.state, KEY), false, 'a refused record creates nothing');
  assert.throws(() => Fringe.recordDirector(null, { kind: 'answer', recordId: 'q', text: 'x' }), /Runtime state required/);
  assert.deepEqual(Fringe.directorRecords(r.rt), []);
  assert.equal(Fringe.removeDirector(r.rt, 'claim', 'c'), false);

  // Extra input fields are dropped, same id replaces in place, and a statement keeps its first wording.
  r.director({ kind: 'claim', recordId: 'c', text: 'first', real: true, used: true, injected: 'x' });
  r.director({ kind: 'clue', recordId: 'c', text: 'same id, different kind', used: true });
  r.director({ kind: 'claim', recordId: 'c', text: 'second', real: false });
  r.director({ kind: 'statement', recordId: 's', text: 'one' });
  r.director({ kind: 'statement', recordId: 's', text: 'two' });
  r.director({ kind: 'statement', recordId: 's', text: 'three' });
  r.director({ kind: 'decoy', recordId: 'm', real: false });
  assert.deepEqual(Fringe.directorRecords(r.rt), [
    { kind: 'claim', recordId: 'c', text: 'second', real: false },
    { kind: 'clue', recordId: 'c', text: 'same id, different kind', used: false },
    { kind: 'statement', recordId: 's', text: 'three', originalText: 'one' },
    { kind: 'decoy', recordId: 'm', real: false, nodeRole: null }
  ]);
  Fringe.directorRecords(r.rt)[0].real = true;
  assert.equal(Fringe.directorRecords(r.rt)[0].real, false, 'the ledger is handed out as a copy');
  assert.equal(Fringe.removeDirector(r.rt, 'clue', 'c'), true);
  assert.equal(Fringe.removeDirector(r.rt, 'clue', 'c'), false);
  assert.equal(Fringe.directorRecords(r.rt).length, 3);

  // Nothing in the ledger shows up in any player's view or in the log until an item spends it.
  for (const viewer of ['p1', 'p2', null]) {
    const view = JSON.stringify(r.summary(viewer));
    for (const secret of ['second', 'three', 'one', 'director']) assert.equal(view.includes(secret), false, `${viewer} cannot see ${secret}`);
  }
  assert.equal(JSON.stringify(r.rt.state.events).includes('second'), false);

  for (let n = r.rt.state[KEY].director.length; n < 256; n++) r.director({ kind: 'answer', recordId: `q${n}`, text: 'x' });
  assert.throws(() => r.director({ kind: 'answer', recordId: 'one-too-many', text: 'x' }), /ledger is full/);
  assert.doesNotThrow(() => r.director({ kind: 'answer', recordId: 'q10', text: 'replacing still works' }));
  assert.doesNotThrow(() => Fringe.validateState(r.rt.state[KEY], r.rt));
});

// One busy session touching every list, used by the privacy, purity and checkpoint tests.
function busy() {
  const r = rig();
  Object.assign(r.monster(), { kind: 'swarm-weakling', species: 'demon', nodeRole: 'hall-fork', previousNode: 'spine', nextNode: 'corner-b' });
  r.director({ kind: 'event', recordId: 'e1', text: 'The lights go out' });
  r.director({ kind: 'statement', recordId: 's1', text: 'The door is safe' });
  r.director({ kind: 'claim', recordId: 'c1', text: 'The cellar door is locked', real: false });
  r.director({ kind: 'message', recordId: 'm1', text: 'Your friend is in the yard', real: false });
  r.director({ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs' });
  r.director({ kind: 'identity', recordId: 'p2', identity: 'copy' });
  r.director({ kind: 'clue', recordId: 'k1', text: 'The key is in the well' });
  r.director({ kind: 'decoy', recordId: 'mirage', real: false, nodeRole: 'hall' });
  Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'spine', toNode: 'hall-fork' });
  r.cast('p1', 'D154', 'anchor:hall');
  Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall-fork', toNode: 'hall' });
  r.cast('p2', 'D154', 'anchor:hall', '02');
  const results = {};
  for (const [id, target] of [['D125', 'room'], ['D126', 'monster:dev-haunt'], ['D127', 'self'], ['D130', 'room'], ['D131', 'anchor:corner-b'], ['D132', 'claim:c1'],
    ['D133', 'self'], ['D134', 'claim:c1'], ['D137', 'player:p2'], ['D141', 'question:q1'], ['D142', 'room'], ['D146', 'self'], ['D151', 'self'], ['D152', 'anchor:hall'],
    ['D155', 'message:m1'], ['D157', 'question:q1'], ['D158', 'monster:mirage'], ['D159', 'monster:dev-haunt'], ['D160', 'room'], ['D162', 'self'],
    ['D167', 'monster:dev-haunt'], ['D168', 'self'], ['D178', 'self'], ['D138', 'anchor:hall-fork']]) results[id] = r.cast('p1', id, target);
  return { r, results };
}

test('privacy: no event carries private intel, and another viewer’s summary holds none of it', () => {
  const { r, results } = busy();
  // What only p1 was told.
  const secrets = ['predictedNode', 'paths', 'hiddenItems', 'isFake', '"identity"', 'copy', 'It sleeps under the stairs', 'The door is safe', 'originalText', 'currentText',
    'corner-b', 'nextNode', '"real"', 'monsters'];
  for (const event of r.rt.state.events.filter(e => e.type.startsWith('science-fringe-'))) {
    const body = JSON.stringify(event);
    for (const secret of secrets) assert.equal(body.includes(secret), false, `${event.sourceId} event leaks ${secret}`);
  }
  assert.ok(results.D131.hiddenItems.length > 0 && results.D137.identity === 'copy' && results.D158.isFake === true && results.D141.text.includes('stairs'), 'the holder did get the intel');

  const mine = r.summary('p1'), theirs = r.summary('p2'), nobody = r.summary(null);
  assert.equal(mine.readings.length, 11);
  assert.deepEqual(mine.readings.map(x => x.sourceId).sort(), ['D126', 'D127', 'D132', 'D137', 'D141', 'D142', 'D152', 'D155', 'D157', 'D158', 'D167']);
  assert.deepEqual(mine.reveals.map(x => x.sourceId).sort(), ['D131', 'D168']);
  for (const view of [theirs, nobody, r.summary('stranger')]) {
    assert.deepEqual([view.readings, view.reveals], [[], []]);
    assert.deepEqual([view.sprayShieldWorn, view.foilHatWorn, view.loud, view.panicGuarded, view.trueViewActive, view.movementBlocked, view.extraItemSlots], [false, false, false, false, false, false, 0]);
    const body = JSON.stringify(view);
    for (const secret of secrets.filter(x => x !== 'monsters')) assert.equal(body.includes(secret), false, `summary leaks ${secret}`);
    // Public by design: the same for everyone.
    for (const key of ['messagesGarbled', 'announcements', 'exposures', 'broadcasts', 'sightings', 'cameraAnchors', 'stoodDownMonsterIds', 'monsterSpeedTierBonus']) assert.deepEqual(view[key], mine[key], key);
  }
  assert.deepEqual([mine.messagesGarbled, mine.announcements.length, mine.exposures.length, mine.broadcasts.length, mine.sightings.length, mine.cameraAnchors, mine.stoodDownMonsterIds, mine.monsterSpeedTierBonus],
    [true, 1, 1, 1, 1, ['hall'], ['dev-haunt'], 1]);
  // No view names who holds what, or where and when it was scoped.
  for (const view of [mine, theirs]) for (const key of ['actorId', 'roomId', 'phaseId']) assert.equal(JSON.stringify(view).includes(`"${key}"`), false, `summary exposes ${key}`);
});

test('redactEvent: a strict allow-list per viewer, whatever was bolted onto the event', () => {
  const { r } = busy();
  const telescope = r.usedEvents().find(e => e.sourceId === 'D131');
  const tainted = { ...telescope, target: 'anchor:corner-b', monsters: [{ monsterId: 'dev-haunt' }], hiddenItems: [{ itemId: 'x' }], predictedNode: 'spine', real: false, identity: 'copy', isFake: true, paths: [], reveal: {} };
  const keys = ['actor', 'at', 'expiresAt', 'itemId', 'operation', 'sourceId', 'type', 'usesRemaining'];
  assert.deepEqual(Object.keys(Fringe.redactEvent(tainted, 'p2')).sort(), keys, 'another viewer gets public fields only, not even the direction');
  assert.deepEqual(Object.keys(Fringe.redactEvent(tainted, 'p1')).sort(), [...keys, 'target'].sort(), 'the holder keeps their own target and still no bolted-on intel');
  assert.deepEqual(Object.keys(tainted).length, 17, 'the input event is not edited');

  for (const event of r.rt.state.events.filter(e => e.type.startsWith('science-fringe-'))) {
    assert.deepEqual(Fringe.redactEvent(event, 'p1'), event, `${event.type}/${event.sourceId} carries nothing to strip for its actor`);
    assert.deepEqual(Fringe.redactEvent(event, 'p2'), event, 'real events already carry only public fields');
  }
  const sighting = { ...r.events('science-fringe-camera-triggered')[0], holderNode: 'hall', inventory: ['x'] };
  assert.deepEqual(Object.keys(Fringe.redactEvent(sighting, 'p2')).sort(), ['actor', 'anchorId', 'at', 'monsterId', 'monsterKind', 'sourceId', 'species', 'type']);
  // Other modules' events and non-events pass through untouched.
  const foreign = { at: 1, type: 'mystic-charm-item-used', actor: 'p1', monsters: [] };
  assert.equal(Fringe.redactEvent(foreign, 'p2'), foreign);
  for (const junk of [null, undefined, 'x', 7, []]) assert.equal(Fringe.redactEvent(junk, 'p2'), junk);
  assert.equal(Fringe.redactEvent({ type: 'constructor' }, 'p2').type, 'constructor');
});

test('query helpers are pure: reading never changes state or the log', () => {
  const { r } = busy();
  const before = JSON.stringify(r.rt.state);
  for (const viewer of ['p1', 'p2', null, 'stranger']) {
    r.summary(viewer);
    Fringe.snapshot(r.rt, viewer);
    Fringe.isLoud(r.rt, viewer);
    Fringe.isMovementBlocked(r.rt, viewer);
    Fringe.blocksFakeView(r.rt, viewer);
    Fringe.capacityBonus(r.rt, viewer);
    Fringe.canTarget(r.rt, 'dev-haunt', viewer);
    Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: viewer, type: 'panic' });
    Fringe.consumeHealthBlock(r.rt, viewer, 10, 'melee');
    Fringe.interceptMindEvent(r.rt, { recipientId: viewer, kind: 'taunt' });
  }
  Fringe.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork');
  Fringe.isMonsterStoodDown(r.rt, 'dev-haunt');
  Fringe.monsterSpeedTierBonus(r.rt, 'dev-haunt');
  Fringe.garblesMonsterMessage(r.rt, 'whisper');
  Fringe.activeLureAnchor(r.rt);
  Fringe.directorRecords(r.rt);
  Fringe.itemDefinitions();
  Fringe.instanceIds();
  Fringe.pack(r.rt);
  Fringe.validateState(r.rt.state[KEY], r.rt);
  for (const event of r.rt.state.events) Fringe.redactEvent(event, 'p2');
  assert.equal(JSON.stringify(r.rt.state), before);
  // A summary is a copy: editing it cannot reach the store.
  const view = r.summary('p1');
  view.readings[0].sourceId = 'tampered';
  view.readings.find(x => x.paths).paths[0].nodes.push('yard');
  view.announcements[0].text = 'tampered';
  assert.equal(JSON.stringify(r.rt.state), before);
  assert.equal(Fringe.activeLureAnchor(r.rt), null);
});

test('off-lifecycle: summaries are empty, hooks are permissive and nothing mutates', () => {
  const { r } = busy();
  r.rt.state.lifecycle = 'ENDED';
  const before = JSON.stringify(r.rt.state);
  assert.deepEqual(r.summary('p1'), {
    readings: [], reveals: [], sprayShieldWorn: false, foilHatWorn: false, loud: false, panicGuarded: false, trueViewActive: false, movementBlocked: false,
    extraItemSlots: 0, messagesGarbled: false, announcements: [], exposures: [], broadcasts: [], sightings: [], cameraAnchors: [], stoodDownMonsterIds: [], monsterSpeedTierBonus: 0,
    availableDirectorTargets: { claimIds: [], questionIds: [], messageIds: [] }
  });
  assert.equal(Fringe.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork'), true);
  assert.equal(Fringe.canTarget(r.rt, 'dev-haunt', 'p2'), true);
  assert.equal(Fringe.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'panic' }), true);
  assert.deepEqual([Fringe.blocksFakeView(r.rt, 'p1'), Fringe.isMovementBlocked(r.rt, 'p1'), Fringe.isLoud(r.rt, 'p1'), Fringe.garblesMonsterMessage(r.rt, 'whisper'), Fringe.isMonsterStoodDown(r.rt, 'dev-haunt')], [false, false, false, false, false]);
  assert.deepEqual([Fringe.capacityBonus(r.rt, 'p1'), Fringe.monsterSpeedTierBonus(r.rt), Fringe.tick(r.rt)], [0, 0, 0]);
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 10, 'acid'), null);
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }), null);
  assert.equal(Fringe.consumeExtraItemGrant(r.rt, 'p1'), null);
  assert.equal(Fringe.onMove(r.rt, 'p1'), null);
  assert.equal(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall', toNode: 'hall-fork' }), null);
  assert.throws(() => r.use('p1', 'r2-d141-01', 'release'), /not running/);
  assert.equal(JSON.stringify(r.rt.state), before);
  for (const empty of [null, undefined, {}, { state: null }]) {
    assert.equal(Fringe.tick(empty), 0);
    assert.equal(Fringe.canCross(empty, 'm', 'a', 'b'), true);
    assert.equal(Fringe.publicSummary(empty, 'p1').readings.length, 0);
    assert.doesNotThrow(() => Fringe.reset(empty));
  }
  assert.throws(() => Fringe.ensure(null), /Runtime state required/);
});

test('mutating hooks are atomic: a failure while logging leaves the effect armed and the log untouched', () => {
  const r = rig();
  r.director({ kind: 'answer', recordId: 'q1', text: 'It sleeps under the stairs' });
  r.cast('p1', 'D133', 'self');
  r.cast('p1', 'D151', 'self');
  r.cast('p1', 'D162', 'self');
  r.cast('p1', 'D141', 'question:q1');
  r.cast('p1', 'D154', 'anchor:hall');
  const before = JSON.stringify(r.rt.state), events = r.rt.state.events, realEvent = r.rt.event;
  r.rt.event = function (type, ...rest) { realEvent.call(this, type, ...rest); throw Error('boom'); };
  assert.throws(() => Fringe.consumeHealthBlock(r.rt, 'p1', 10, 'acid'), /boom/);
  assert.throws(() => Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }), /boom/);
  assert.throws(() => Fringe.consumeExtraItemGrant(r.rt, 'p1'), /boom/);
  assert.throws(() => r.use('p1', 'r2-d141-01', 'release'), /boom/);
  assert.throws(() => Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall-fork', toNode: 'hall' }), /boom/);
  assert.throws(() => Fringe.unpack(r.rt, Fringe.pack(r.rt)), /boom/);
  delete r.rt.event;
  assert.equal(JSON.stringify(r.rt.state), before);
  assert.equal(r.rt.state.events, events);
  // Everything is still armed and works once logging is healthy.
  assert.equal(Fringe.consumeHealthBlock(r.rt, 'p1', 10, 'acid').blocked, true);
  assert.equal(Fringe.interceptMindEvent(r.rt, { recipientId: 'p1', kind: 'whisper' }).blocked, true);
  assert.equal(Fringe.consumeExtraItemGrant(r.rt, 'p1').consumed, true);
  assert.equal(r.use('p1', 'r2-d141-01', 'release').released, true);
  assert.equal(Fringe.onMonsterCross(r.rt, { monsterId: 'dev-haunt', fromNode: 'hall-fork', toNode: 'hall' }).triggered.length, 1);
});

test('determinism: the same inputs on the same injected clock give the same store, results and log', () => {
  const a = busy(), b = busy();
  assert.deepEqual(a.results, b.results);
  assert.deepEqual(Fringe.pack(a.r.rt), Fringe.pack(b.r.rt));
  const log = x => x.r.rt.state.events.filter(e => e.type.startsWith('science-fringe-'));
  assert.deepEqual(log(a), log(b));
  assert.ok(log(a).every(e => e.at === 1000), 'every timestamp comes from the injected clock');
});

test('unpack: consequences by default, verbatim when suppressed, and reset/empty handling', () => {
  const r = rig();
  r.cast('p1', 'D178', 'self');
  r.cast('p1', 'D146', 'self');
  r.cast('p1', 'D133', 'self');
  const saved = Fringe.pack(r.rt);
  r.rt.state.phaseId = 'later-phase';
  const jumped = { ...r.rt, now: () => r.now + 9000 };
  Object.setPrototypeOf(jumped, Object.getPrototypeOf(r.rt));
  jumped.now = () => r.now + 10000;

  const quiet = Fringe.unpack(jumped, saved, { suppressConsequences: true });
  assert.deepEqual(quiet, { restored: true, pruned: 0 });
  assert.deepEqual(r.rt.state[KEY], saved.store, 'expired and stale entries are kept verbatim');
  assert.equal(r.events('science-fringe-items-restored').length, 0);

  const loud = Fringe.unpack(jumped, saved);
  assert.deepEqual(loud, { restored: true, pruned: 2 });
  assert.deepEqual([r.rt.state[KEY].timed, r.rt.state[KEY].phaseEffects, r.rt.state[KEY].worn], [[], [], [{ actorId: 'p1', sourceId: 'D133' }]], 'the coat is passive until used');
  assert.deepEqual(r.events('science-fringe-items-restored').map(e => [e.actor, e.pruned]), [[null, 2]]);

  assert.deepEqual(Fringe.unpack(r.rt, null), { restored: false, pruned: 0 });
  assert.equal(Object.hasOwn(r.rt.state, KEY), false);
  assert.equal(Fringe.pack(r.rt), null);
  assert.deepEqual(Fringe.unpack(r.rt, undefined), { restored: false, pruned: 0 });
  Fringe.reset(r.rt);
  assert.deepEqual(r.rt.state[KEY], Fringe.initialState());
  assert.deepEqual(Fringe.pack(r.rt), { version: Fringe.VERSION, store: Fringe.initialState() });
  // ensure() repairs a store that lost a list rather than crashing on it.
  delete r.rt.state[KEY].worn;
  assert.deepEqual(Fringe.ensure(r.rt).worn, []);
  r.rt.state[KEY] = 'corrupt';
  assert.deepEqual(Fringe.ensure(r.rt), Fringe.initialState());
});

test('invalid checkpoints are rejected without touching live state', () => {
  const { r } = busy();
  const good = Fringe.pack(r.rt);
  assert.doesNotThrow(() => Fringe.validateState(good.store), 'valid without a runtime too');
  assert.doesNotThrow(() => Fringe.validateState(undefined));
  for (const list of Object.keys(Fringe.initialState())) assert.ok(good.store[list].length > 0, `fixture exercises ${list}`);
  const bad = edit => { const data = structuredClone(good); edit(data.store, data); return data; };
  const by = (list, sourceId) => s => s[list].find(e => e.sourceId === sourceId);
  const timed = id => by('timed', id), reading = id => by('readings', id), notice = id => by('notices', id), effect = id => by('phaseEffects', id);
  const record = kind => s => s.director.find(x => x.kind === kind);
  const cases = {
    'wrong version': bad((s, d) => { d.version = 'haunt-science-fringe-items/0'; }),
    'missing version': bad((s, d) => { delete d.version; }),
    'missing store': bad((s, d) => { delete d.store; }),
    'null store': bad((s, d) => { d.store = null; }),
    'array store': bad((s, d) => { d.store = []; }),
    'extra top-level key': bad((s, d) => { d.providers = {}; }),
    'missing list': bad(s => { delete s.escapes; }),
    'non-array list': bad(s => { s.worn = {}; }),
    'unknown list': bad(s => { s.extras = []; }),
    'oversized list': bad(s => { s.cameras = Array.from({ length: 65 }, () => structuredClone(s.cameras[0])); }),
    'oversized ledger': bad(s => { s.director = Array.from({ length: 257 }, (_, n) => ({ kind: 'answer', recordId: `q${n}`, text: 'x' })); }),
    'null entry': bad(s => { s.timed.push(null); }),
    'array entry': bad(s => { s.readings.push([]); }),
    'string entry': bad(s => { s.worn.push('p1'); }),
    'null ledger entry': bad(s => { s.director.push(null); }),
    'null trail': bad(s => { s.trails.push(null); }),
    'unknown entry key': bad(s => { timed('D168')(s).monsters = [{ monsterId: 'dev-haunt', nextNode: 'spine' }]; }),
    'missing entry key': bad(s => { delete timed('D131')(s).anchorId; }),
    'missing source': bad(s => { delete timed('D178')(s).sourceId; }),
    'unknown source': bad(s => { timed('D178')(s).sourceId = 'D94'; }),
    'inherited-name source': bad(s => { timed('D178')(s).sourceId = 'constructor'; }),
    'source from another list': bad(s => { timed('D178')(s).sourceId = 'D146'; }),
    'NaN expiry': bad(s => { timed('D178')(s).expiresAt = NaN; }),
    'infinite expiry': bad(s => { timed('D178')(s).expiresAt = Infinity; }),
    'negative expiry': bad(s => { timed('D178')(s).expiresAt = -1; }),
    'text expiry': bad(s => { timed('D178')(s).expiresAt = '99999'; }),
    'expiry beyond source duration': bad(s => { timed('D178')(s).expiresAt = r.now + 10001; }),
    'stand-down stretched past 10s': bad(s => { timed('D159')(s).expiresAt = r.now + 60000; }),
    'stand-down for unknown monster': bad(s => { timed('D159')(s).monsterId = 'ghost-99'; }),
    'unknown actor': bad(s => { timed('D178')(s).actorId = 'intruder'; }),
    'empty actor': bad(s => { timed('D178')(s).actorId = ''; }),
    'telescope pointed at the hall': bad(s => { timed('D131')(s).anchorId = 'hall'; }),
    'telescope on non-catalog anchor': bad(s => { timed('D131')(s).anchorId = 'yard'; }),
    'phase entry without phase': bad(s => { delete effect('D146')(s).phaseId; }),
    'phase entry with empty room': bad(s => { effect('D146')(s).roomId = ''; }),
    'calf flag not boolean': bad(s => { effect('D162')(s).extraItemTaken = 0; }),
    'calf flag on another item': bad(s => { effect('D146')(s).extraItemTaken = false; }),
    'reading from the future': bad(s => { reading('D126')(s).readAt = r.now + 1; }),
    'reading for unknown holder': bad(s => { reading('D126')(s).actorId = 'intruder'; }),
    'tarot with non-catalog node': bad(s => { reading('D126')(s).predictedNode = 'cellar-mouth'; }),
    'tarot with a truth flag smuggled in': bad(s => { reading('D126')(s).truthful = false; }),
    'tarot for unknown monster': bad(s => { reading('D126')(s).monsterId = 'ghost-99'; }),
    'path list empty': bad(s => { reading('D127')(s).paths = []; }),
    'path entry null': bad(s => { reading('D127')(s).paths = [null]; }),
    'path with non-catalog node': bad(s => { reading('D127')(s).paths[0].nodes.push('yard'); }),
    'path for unknown monster': bad(s => { reading('D127')(s).paths[0].monsterId = 'ghost-99'; }),
    'path with no nodes': bad(s => { reading('D127')(s).paths[0].nodes = []; }),
    'board on non-catalog anchor': bad(s => { reading('D152')(s).anchorId = 'yard'; }),
    'claim verdict not boolean': bad(s => { reading('D132')(s).real = 'false'; }),
    'identity outside the source set': bad(s => { reading('D137')(s).identity = 'alien'; }),
    'identity of unknown player': bad(s => { reading('D137')(s).playerId = 'intruder'; }),
    'answer oversized': bad(s => { reading('D141')(s).text = 'x'.repeat(281); }),
    'answer empty': bad(s => { reading('D157')(s).text = ''; }),
    'replay changed flag forged': bad(s => { reading('D142')(s).changed = true; }),
    'monster verdict not boolean': bad(s => { reading('D158')(s).isFake = 1; }),
    'notice from the future': bad(s => { notice('D130')(s).at = r.now + 1; }),
    'notice without text': bad(s => { notice('D160')(s).text = ''; }),
    'notice by unknown player': bad(s => { notice('D134')(s).actorId = 'intruder'; }),
    'sighting at non-catalog anchor': bad(s => { notice('D154')(s).anchorId = 'yard'; }),
    'sighting of unknown monster': bad(s => { notice('D154')(s).monsterId = 'ghost-99'; }),
    'sighting species not text': bad(s => { notice('D154')(s).species = 7; }),
    'camera on non-catalog anchor': bad(s => { s.cameras[0].anchorId = 'yard'; }),
    'escape with no move': bad(s => { s.escapes[0].toNode = s.escapes[0].fromNode; }),
    'escape to non-catalog node': bad(s => { s.escapes[0].toNode = 'yard'; }),
    'duplicate worn item': bad(s => { s.worn.push(structuredClone(s.worn[0])); }),
    'worn item that is not wearable': bad(s => { s.worn[0].sourceId = 'D146'; }),
    'once-per-haunt without haunt': bad(s => { s.onceUsed[0].hauntId = ''; }),
    'once-per-haunt duplicate': bad(s => { s.onceUsed.push(structuredClone(s.onceUsed[0])); }),
    'trail with non-catalog node': bad(s => { s.trails[0].nodes.push('cellar-mouth'); }),
    'trail too long': bad(s => { s.trails[0].nodes = Array.from({ length: 65 }, () => 'hall'); }),
    'trail for unknown monster': bad(s => { s.trails[0].monsterId = 'ghost-99'; }),
    'trail duplicate monster': bad(s => { s.trails.push(structuredClone(s.trails[0])); }),
    'trail with extra key': bad(s => { s.trails[0].sourceId = 'D127'; }),
    'ledger unknown kind': bad(s => { s.director[0].kind = 'rumour'; }),
    'ledger missing text': bad(s => { delete record('answer')(s).text; }),
    'ledger extra key': bad(s => { record('answer')(s).real = true; }),
    'ledger oversized text': bad(s => { record('claim')(s).text = 'x'.repeat(281); }),
    'ledger claim without verdict': bad(s => { delete record('claim')(s).real; }),
    'ledger used flag not boolean': bad(s => { record('clue')(s).used = 'no'; }),
    'ledger identity outside the source set': bad(s => { record('identity')(s).identity = 'alien'; }),
    'ledger decoy on non-catalog node': bad(s => { record('decoy')(s).nodeRole = 'yard'; }),
    'ledger statement lost its original': bad(s => { delete record('statement')(s).originalText; }),
    'ledger duplicate record': bad(s => { s.director.push(structuredClone(s.director[0])); }),
    'prototype pollution in an entry': bad(s => { s.worn[0] = JSON.parse('{"actorId":"p1","sourceId":"D133","__proto__":{"polluted":true}}'); }),
    'prototype pollution in the store': bad((s, d) => { d.store = JSON.parse(JSON.stringify(s).replace('{', '{"__proto__":{"timed":[]},')); }),
    'constructor key in the store': bad(s => { s.constructor = []; }),
    'prototype key in a ledger record': bad(s => { record('answer')(s).prototype = {}; }),
    'nesting too deep': bad(s => { reading('D127')(s).paths[0].nodes = [[[[['hall']]]]]; }),
    'oversized string': bad(s => { timed('D178')(s).actorId = 'p'.repeat(600); })
  };
  const live = JSON.stringify(r.rt.state);
  for (const [name, data] of Object.entries(cases)) {
    assert.throws(() => Fringe.unpack(r.rt, data), /science\/fringe/, name);
    assert.throws(() => Fringe.unpack(r.rt, data, { suppressConsequences: true }), /science\/fringe/, `${name} (suppressed)`);
    assert.equal(JSON.stringify(r.rt.state), live, `${name} left state untouched`);
  }
  assert.equal({}.polluted, undefined, 'nothing reached Object.prototype');
  // The whole-tree guard names what it refused, before any per-list rule runs.
  const guard = {
    'prototype pollution in an entry': /forbidden key __proto__/, 'prototype pollution in the store': /forbidden key __proto__/,
    'constructor key in the store': /forbidden key constructor/, 'prototype key in a ledger record': /forbidden key prototype/,
    'nesting too deep': /nesting too deep/, 'oversized string': /oversized text/, 'NaN expiry': /non-finite number/, 'infinite expiry': /non-finite number/
  };
  for (const [name, pattern] of Object.entries(guard)) assert.throws(() => Fringe.unpack(r.rt, cases[name]), pattern, name);
  // Entries that are not plain data objects are refused outright.
  class Entry { constructor() { this.actorId = 'p1'; this.sourceId = 'D133'; } }
  for (const entry of [new Entry(), Object.create({ actorId: 'p1', sourceId: 'D133' }), new Map(), new Date(0)]) {
    const data = { version: good.version, store: { ...structuredClone(good.store), worn: [entry] } };
    assert.throws(() => Fringe.unpack(r.rt, data), /unsupported value/);
  }
  for (const data of ['store', 7, [], true]) assert.throws(() => Fringe.unpack(r.rt, data), /Invalid science\/fringe/);
  assert.throws(() => Fringe.unpack(null, good), /Runtime state required/);
  assert.equal(JSON.stringify(r.rt.state), live);
  assert.deepEqual(Fringe.unpack(r.rt, good, { suppressConsequences: true }), { restored: true, pruned: 0 }, 'the untouched checkpoint still restores');
  r.rt.state[KEY].timed.push({ junk: true });
  assert.throws(() => Fringe.pack(r.rt), /Invalid science\/fringe/, 'pack refuses a corrupted live store');
});
