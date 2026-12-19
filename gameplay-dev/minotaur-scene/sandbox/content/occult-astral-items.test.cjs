'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const M = require('./occult-astral-items.cjs');
const Roster = require('./full-roster.json');
const { layouts } = require('../contract.cjs');

const IDS = ['D44', 'D54', 'D69', 'D71', 'D85', 'D97', 'D98', 'D99', 'D101', 'D104', 'D108', 'D109', 'D111', 'D112', 'D113', 'D115', 'D117', 'D118', 'D119', 'D120', 'D121', 'D122', 'D123', 'D124'];
const KEY = M.STORE_KEY;
const status = (type, subjectType, subjectId, extra = {}) => ({ subjectType, subjectId, type, sourceId: 'DEV-STIMULUS', metadata: {}, ...extra });

function rig(count = 3) {
  let now = 1000, serial = 0;
  const room = layouts[0];
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `oa-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const r = {
    rt,
    get now() { return now; },
    give(playerId, typeId) {
      const row = M.ITEMS.get(typeId), itemId = `r2-${typeId.toLowerCase()}-01`;
      rt.state.items[itemId] = { id: itemId, typeId, owner: playerId, nodeRole: null, uses: row.uses, spent: false, found: true, readyAt: 0, effect: null };
      if (!rt.state.players[playerId].inventory.includes(itemId)) rt.state.players[playerId].inventory.push(itemId);
      return itemId;
    },
    use: (playerId, itemId, target) => M.useItem(rt, { actorId: playerId, itemId, target }),
    advance(ms) { now += ms; return M.tick(rt); },
    nextPhase() { rt.state.phaseId = `phase-${++serial}`; return M.tick(rt); },
    summary: id => M.publicSummary(rt, id),
    monster: () => rt.state.monsters['dev-haunt'],
    used: () => rt.state.events.filter(e => e.type === 'occult-astral-item-used'),
    statuses: () => rt.state.worldEffects.statuses,
    store: () => rt.state[KEY]
  };
  return r;
}

function answerAll(r) {
  for (const q of M.directorQueue(r.rt)) {
    const arg = { slotId: q.id };
    if (q.kind === 'yes-no') arg.answer = 'yes';
    else if (q.kind === 'stamp') arg.answer = 'real';
    else if (q.kind === 'bargain') Object.assign(arg, { outcome: 'clue', answer: 'a clue' });
    else arg.answer = 'an answer';
    M.answerSlot(r.rt, arg);
  }
}

// How p1 validly uses each item.
const CASES = {
  D44: { target: 'room', setup: r => { if (!r.statuses().some(s => s.type === 'fake-view')) r.statuses().push(status('fake-view', 'player', 'p1')); } },
  D54: { target: 'room' },
  D69: { target: 'doors:hall:spine' },
  D71: { target: 'self' },
  D85: { target: 'self' },
  D97: { target: 'self' },
  D98: { target: 'anchor:self' },
  D99: { target: 'self' },
  D101: { target: 'anchor:self' },
  D104: { target: 'anchor:self' },
  D108: { target: 'evidence:photo-1' },
  D109: { target: 'anchor:self' },
  D111: { target: 'anchor:self' },
  D112: { target: 'monster:dev-haunt', setup: r => { r.rt.state.players.p1.nodeRole = 'mouth'; Object.assign(r.monster(), { nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine', kind: 'normal' }); } },
  D113: { target: 'self' },
  D115: { target: 'self' },
  D117: { target: 'self' },
  D118: { target: 'monster:dev-haunt', setup: r => { r.monster().nodeRole = r.rt.state.players.p1.nodeRole; } },
  D119: { target: 'self' },
  D120: { target: 'self' },
  D121: { target: 'self' },
  D122: { target: 'player:p2' },
  D123: { target: 'self' },
  D124: { target: 'moon:full' }
};

function armed(id) {
  const r = rig();
  CASES[id].setup?.(r);
  return { r, itemId: r.give('p1', id), row: M.ITEMS.get(id), target: CASES[id].target };
}

const snapState = rt => JSON.stringify([rt.state[KEY], rt.state.players, rt.state.items, rt.state.monsters, rt.state.worldEffects, rt.state.events]);

// ---- Source grounding ----------------------------------------------------------------------

function parseCooldownMs(text) {
  const m = /(?:CD\s*|\/\s*)(\d+)s/.exec(text);
  return m ? Number(m[1]) * 1000 : 0;
}

test('exactly the 24 Wave 5A items, grounded field-by-field in full-roster.json and none DROPPED', () => {
  assert.deepEqual([...M.ITEMS.keys()], IDS);
  assert.equal(M.ITEM_TYPES.length, 24);
  for (const id of IDS) {
    const row = M.ITEMS.get(id), src = Roster.items.find(x => x.id === id);
    assert.ok(src?.rules, `${id} has source rules`);
    assert.doesNotMatch(`${src.designStatus} ${src.rules.status} ${src.rules.name}`, /DROPPED/i, `${id} not dropped`);
    assert.equal(row.name, src.rules.name.replace(/ \(Yad\)$/, '').replace(/ — .*$/, '') === 'Torah Pointer' ? 'Torah Pointer (Yad)' : src.rules.name.replace(/ — .*$/, ''), `${id} name`);
    assert.equal(row.uses, id === 'D71' ? 1 : parseInt(src.rules.uses, 10), `${id} uses`);
    assert.equal(row.sanityCost, parseInt(src.rules.sanityCost, 10), `${id} sanity`);
    assert.equal(row.cooldownMs, parseCooldownMs(src.rules.durationCooldown), `${id} cooldown (${src.rules.durationCooldown})`);
    assert.equal(row.source.line, src.rules.source.line, `${id} source line`);
    assert.equal(row.source.file, src.rules.source.file);
    assert.ok(row.blockedClauses.every(c => typeof c === 'string' && c.length > 10));
  }
  assert.deepEqual(M.INSTANCE_IDS, IDS.map(id => ({ id: `r2-${id.toLowerCase()}-01`, typeId: id })));
  for (const t of M.ITEM_TYPES) {
    assert.equal(t.eligibleScenarios, 'any');
    assert.equal(t.occultAstralEffect, true);
    assert.match(t.source, /Item Buff Table and Profession Passives\.md:\d+$/);
  }
});

test('module is deterministic (no Math.random / Date.now) and keeps to its own files', () => {
  const src = fs.readFileSync(path.join(__dirname, 'occult-astral-items.cjs'), 'utf8');
  assert.doesNotMatch(src, /Math\.random|Date\.now|new Date\(/);
  assert.deepEqual(Object.keys(M.initialState()).sort(), [...['readings', 'reveals', 'candles', 'blocks', 'shields', 'beads', 'slots', 'passages', 'tokens', 'knowledge', 'moons'], 'seq'].sort());
  assert.equal(M.use, M.useItem);
  assert.equal(M.applyItem, M.useItem);
  assert.equal(M.serialize, M.pack);
  assert.equal(M.restore, M.unpack);
});

// ---- Generic per-item contract ---------------------------------------------------------------

for (const id of IDS) {
  test(`${id} activates: spends use + sanity, sets cooldown, logs a secret-free event`, () => {
    const { r, itemId, row, target } = armed(id);
    const before = r.rt.state.players.p1.sanity;
    const res = r.use('p1', itemId, target);
    const item = r.rt.state.items[itemId];
    assert.equal(res.sourceId, id);
    assert.equal(res.operation, row.operation);
    assert.equal(r.rt.state.players.p1.sanity, before - row.sanityCost);
    assert.equal(item.uses, row.uses - 1);
    assert.equal(item.spent, row.uses === 1);
    assert.equal(item.readyAt, r.now + row.cooldownMs);
    const ev = r.used();
    assert.equal(ev.length, 1);
    assert.equal(ev[0].itemId, itemId);
    assert.equal(ev[0].usesRemaining, row.uses - 1);
    for (const k of ['reading', 'reveal', 'monsters', 'nodes', 'answer', 'verdict', 'nextNode', 'lieType', 'visitedNodes', 'deadClue']) assert.equal(Object.hasOwn(ev[0], k), false, `${id} event leaks ${k}`);
    assert.deepEqual(M.redactEvent(ev[0], 'p2'), ev[0]);
  });

  test(`${id} uses/cooldown/exhaustion are enforced without trace`, () => {
    const { r, itemId, row, target } = armed(id);
    r.use('p1', itemId, target);
    const afterFirst = snapState(r.rt);
    assert.throws(() => r.use('p1', itemId, target), row.uses === 1 ? /exhausted/i : /cooling down/i);
    assert.equal(snapState(r.rt), afterFirst, 'rejected reuse leaves no trace');
    if (row.uses < 2) return;
    r.advance(row.cooldownMs);
    r.nextPhase();
    CASES[id].setup?.(r);
    if (id === 'D117') assert.throws(() => r.use('p1', itemId, target), /already armed/i);
    else { answerAll(r); r.use('p1', itemId, target); assert.equal(r.rt.state.items[itemId].spent, true); }
  });

  test(`${id} rolls back atomically when the activation fails late`, () => {
    const { r, itemId, target } = armed(id);
    const before = snapState(r.rt);
    r.rt.event = () => { throw new Error('boom'); };
    assert.throws(() => r.use('p1', itemId, target), /boom/);
    delete r.rt.event;
    assert.equal(snapState(r.rt), before, 'no partial state, no leaked events');
    assert.equal(r.rt.state[KEY], undefined, 'store not left behind');
    r.use('p1', itemId, target); // still usable afterwards
  });

  test(`${id} rejects a stranger, a downed actor, a stopped scenario, and low Sanity`, () => {
    const { r, itemId, row, target } = armed(id);
    assert.throws(() => r.use('p2', itemId, target), /not owned/i);
    r.rt.state.players.p1.health = 0;
    assert.throws(() => r.use('p1', itemId, target), /downed/i);
    r.rt.state.players.p1.health = 100;
    if (row.sanityCost > 0) {
      r.rt.state.players.p1.sanity = row.sanityCost - 1;
      assert.throws(() => r.use('p1', itemId, target), /sanity/i);
      r.rt.state.players.p1.sanity = 100;
    }
    r.rt.state.lifecycle = 'COMPLETE';
    assert.throws(() => r.use('p1', itemId, target), /not running/i);
    r.rt.state.lifecycle = 'RUNNING';
    assert.throws(() => r.use('p1', itemId, 'nonsense:target'), /./);
  });

  test(`${id} checkpoint round-trips through JSON and pruned restore`, () => {
    const { r, itemId, target } = armed(id);
    r.use('p1', itemId, target);
    const packed = JSON.parse(JSON.stringify(M.pack(r.rt)));
    assert.equal(packed.version, M.VERSION);
    const stateBefore = JSON.stringify(r.store());
    M.reset(r.rt);
    assert.deepEqual(r.store(), M.initialState());
    const res = M.unpack(r.rt, packed, { suppressConsequences: true });
    assert.deepEqual(res, { restored: true, pruned: 0 });
    assert.equal(JSON.stringify(r.store()), stateBefore);
    const events = r.rt.state.events.length;
    M.unpack(r.rt, packed);
    assert.equal(r.rt.state.events.length, events + 1);
    assert.equal(r.rt.state.events.at(-1).type, 'occult-astral-items-restored');
  });
}

// ---- D44 / D54 / D69: truth readings -----------------------------------------------------------

test('D44 exposes exactly one lie to its speaker only; nothing to expose fails cleanly', () => {
  const r = rig(), itemId = r.give('p1', 'D44');
  assert.throws(() => r.use('p1', itemId, 'room'), /No lie/); // clean runtime: nothing to expose
  assert.equal(r.rt.state.players.p1.sanity, 100);
  assert.equal(r.used().length, 0);
  r.statuses().push(status('fake-noise', 'anchor', 'hall'), status('fake-view', 'player', 'p1'));
  const before = JSON.stringify(r.statuses());
  const res = r.use('p1', itemId, 'room');
  assert.equal(res.reading.lieType, 'fake-view'); // the speaker's own lie first
  assert.equal(JSON.stringify(r.statuses()), before, 'statuses are read, never mutated');
  assert.equal(M.isLieExposed(r.rt, 'p1', 'fake-view', 'player', 'p1'), true);
  assert.equal(M.isLieExposed(r.rt, 'p2', 'fake-view', 'player', 'p1'), false);
  assert.equal(M.isLieExposed(r.rt, 'p1', 'fake-noise', 'anchor', 'hall'), false, 'only one lie per use');
  assert.equal(r.summary('p1').readings.length, 1);
  assert.deepEqual(r.summary('p2').readings, []);
  r.advance(20000); r.nextPhase();
  assert.equal(M.isLieExposed(r.rt, 'p1', 'fake-view', 'player', 'p1'), false, 'phase scoped');
});

test('D44 falls back to the anchor lie, then the room lie, and ignores expired lies', () => {
  const r = rig(), itemId = r.give('p1', 'D44');
  r.statuses().push(status('fake-view', 'player', 'p1', { expiresAt: r.now - 1 }), status('garbled-director-message', 'room', 'room-1'));
  assert.equal(r.use('p1', itemId, 'room').reading.lieType, 'garbled-director-message');
  r.advance(20000);
  assert.throws(() => r.use('p1', itemId, 'self'), /Invalid item target/);
});

test('D54 charts visited rooms and the dead clue, private to its reader', () => {
  const { r, itemId } = armed('D54');
  Object.assign(r.monster(), { previousNode: 'spine', nodeRole: 'mouth' });
  r.rt.state.players.p2.health = 0; r.rt.state.players.p2.nodeRole = 'corner-a';
  const res = r.use('p1', itemId, 'room');
  assert.deepEqual(res.reading.visitedNodes.sort(), ['mouth', 'spine']);
  assert.equal(res.reading.deadClue, 'fallen-at:corner-a');
  assert.equal(r.summary('p1').readings[0].kind, 'history');
  assert.deepEqual(r.summary('p2').readings, []);
  assert.doesNotMatch(JSON.stringify(r.rt.state.events), /corner-a|visitedNodes/, 'event log carries no chart data');
});

test('D54 falls back to a cold trail, and fake monsters are not charted', () => {
  const { r, itemId } = armed('D54');
  r.rt.state.monsters.decoy = { id: 'decoy', kind: 'decoy', nodeRole: 'corner-b', previousNode: 'corner-a', nextNode: null, targetId: null };
  const res = r.use('p1', itemId, 'room');
  assert.equal(res.reading.visitedNodes.includes('corner-b'), false);
  assert.match(res.reading.deadClue, /^cold-trail:/);
});

test('D69 points at two doors and names the true one; unreadable pairs stay indeterminate', () => {
  const { r, itemId } = armed('D69');
  assert.throws(() => r.use('p1', itemId, 'doors:hall:hall'), /two different/i);
  assert.throws(() => r.use('p1', itemId, 'doors:hall:nowhere'), /two different/i);
  r.statuses().push(status('fake-view', 'anchor', 'hall'));
  const res = r.use('p1', itemId, 'doors:hall:spine');
  assert.equal(res.reading.verdict, 'second');
  assert.deepEqual(res.reading.pair, ['hall', 'spine']);
  assert.deepEqual(r.summary('p2').readings, []);
  const other = armed('D69');
  assert.equal(other.r.use('p1', other.itemId, 'doors:hall:spine').reading.verdict, 'indeterminate');
  const flipped = armed('D69');
  flipped.r.statuses().push(status('fake-view', 'anchor', 'spine'));
  assert.equal(flipped.r.use('p1', flipped.itemId, 'doors:hall:spine').reading.verdict, 'first');
});

// ---- D98 / D104 / D109: overlay exposure ----------------------------------------------------------

test('D98 sweeps fog and fake overlays off the caster\'s anchor only for the caster', () => {
  const { r, itemId } = armed('D98');
  r.statuses().push(status('fog', 'anchor', 'hall'), status('fake-view', 'anchor', 'hall'), status('curse', 'anchor', 'hall'));
  assert.throws(() => r.use('p1', itemId, 'anchor:spine'), /Stand at your anchor/);
  const before = JSON.stringify(r.statuses());
  const res = r.use('p1', itemId, 'anchor:hall');
  assert.deepEqual(res.reading.types, ['fog', 'fake-view']);
  assert.deepEqual(M.exposedOverlayTypes(r.rt, 'p1', 'hall'), ['fake-view', 'fog']);
  assert.deepEqual(M.exposedOverlayTypes(r.rt, 'p2', 'hall'), []);
  assert.deepEqual(M.exposedOverlayTypes(r.rt, 'p1', 'spine'), []);
  assert.equal(JSON.stringify(r.statuses()), before, 'shared statuses untouched');
  r.nextPhase();
  assert.deepEqual(M.exposedOverlayTypes(r.rt, 'p1', 'hall'), []);
});

test('D104 level water stays level on a true room and ripples over a fake overlay', () => {
  const clean = armed('D104');
  const res = clean.r.use('p1', clean.itemId, 'anchor:self');
  assert.equal(res.reading.verdict, 'level');
  assert.deepEqual(M.exposedOverlayTypes(clean.r.rt, 'p1', 'hall'), []);
  const fake = armed('D104');
  fake.r.statuses().push(status('fake-view', 'anchor', 'hall'));
  assert.equal(fake.r.use('p1', fake.itemId, 'anchor:hall').reading.verdict, 'ripples');
  assert.deepEqual(M.exposedOverlayTypes(fake.r.rt, 'p1', 'hall'), ['fake-view']);
  assert.deepEqual(M.exposedOverlayTypes(fake.r.rt, 'p2', 'hall'), []);
  assert.deepEqual(fake.r.summary('p2').readings, []);
});

test('D109 hold-up exposes a fake overlay; a swing measures a monster for the whole group for 10s', () => {
  const { r, itemId } = armed('D109');
  r.statuses().push(status('fake-view', 'anchor', 'hall'));
  assert.equal(r.use('p1', itemId, 'anchor:self').reading.verdict, 'fake-exposed');
  assert.deepEqual(M.exposedOverlayTypes(r.rt, 'p1', 'hall'), ['fake-view']);
  r.advance(15000);
  Object.assign(r.monster(), { nodeRole: 'hall', nextNode: 'hall-fork' });
  assert.throws(() => r.use('p1', itemId, 'monster:ghost'), /at your anchor/);
  const res = r.use('p1', itemId, 'monster:dev-haunt');
  assert.deepEqual(res.monsters, [{ monsterId: 'dev-haunt', nextNode: 'hall-fork' }]);
  for (const id of ['p1', 'p2', 'p3']) assert.deepEqual(r.summary(id).reveals.map(x => x.monsters[0].nextNode), ['hall-fork'], `${id} sees the group reveal`);
  assert.deepEqual(M.publicSummary(r.rt, null).reveals, [], 'non-players do not');
  assert.deepEqual(M.publicSummary(r.rt, 'ghost').reveals, []);
  r.advance(10000);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.doesNotMatch(JSON.stringify(r.rt.state.events), /hall-fork/);
});

test('D109 swing at a decoy deals 30 and dissolves it; a failed swing restores the decoy', () => {
  const { r, itemId } = armed('D109');
  r.rt.state.monsters.fake1 = { id: 'fake1', kind: 'decoy', nodeRole: 'hall', previousNode: null, nextNode: null, targetId: null };
  r.rt.event = () => { throw new Error('boom'); };
  assert.throws(() => r.use('p1', itemId, 'monster:fake1'), /boom/);
  delete r.rt.event;
  assert.ok(r.rt.state.monsters.fake1, 'rolled back');
  const res = r.use('p1', itemId, 'monster:fake1');
  assert.equal(res.damage, 30);
  assert.equal(res.dissolved, true);
  assert.equal(r.rt.state.monsters.fake1, undefined);
  assert.ok(r.rt.state.monsters['dev-haunt'], 'real monster untouched');
});

// ---- Director slots ---------------------------------------------------------------------------------

test('D85 asks one yes/no question; only yes/no answers; answer is private to the asker', () => {
  const { r, itemId } = armed('D85');
  const res = r.use('p1', itemId, 'self');
  const q = M.directorQueue(r.rt);
  assert.equal(q.length, 1);
  assert.equal(q[0].id, res.slotId);
  assert.equal(q[0].kind, 'yes-no');
  assert.equal(r.summary('p1').slots[0].status, 'pending');
  assert.deepEqual(r.summary('p2').slots, []);
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, answer: 'maybe' }), /yes or no/);
  assert.throws(() => M.answerSlot(r.rt, { slotId: 'occ-99', answer: 'yes' }), /Unknown question/);
  M.answerSlot(r.rt, { slotId: res.slotId, answer: 'no' });
  assert.equal(r.summary('p1').slots[0].answer, 'no');
  assert.deepEqual(r.summary('p2').slots, []);
  assert.deepEqual(M.directorQueue(r.rt), []);
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, answer: 'yes' }), /already answered/);
  assert.doesNotMatch(JSON.stringify(r.rt.state.events), /"no"/, 'answer never enters the event log');
  assert.equal(r.rt.state.events.at(-1).type, 'occult-astral-slot-answered');
  assert.deepEqual(M.redactEvent(r.rt.state.events.at(-1), 'p2'), r.rt.state.events.at(-1));
});

test('D97 and D119 ask open questions; D119 charges its 20 Sanity; D115 asks for the genre', () => {
  for (const [id, cost, kind] of [['D97', 15, 'question'], ['D119', 20, 'question'], ['D115', 10, 'genre']]) {
    const { r, itemId } = armed(id);
    r.use('p1', itemId, 'self');
    assert.equal(r.rt.state.players.p1.sanity, 100 - cost, id);
    assert.equal(M.directorQueue(r.rt)[0].kind, kind);
    assert.throws(() => M.answerSlot(r.rt, { slotId: 'occ-1', answer: '' }), /Invalid answer/);
    assert.throws(() => M.answerSlot(r.rt, { slotId: 'occ-1', answer: 'x'.repeat(201) }), /Invalid answer/);
    M.answerSlot(r.rt, { slotId: 'occ-1', answer: 'the cellar' });
    assert.equal(r.summary('p1').slots[0].answer, 'the cellar');
    assert.deepEqual(r.summary('p3').slots, []);
  }
});

test('D108 stamps one evidence piece and the Director rules real or fake', () => {
  const { r, itemId } = armed('D108');
  assert.throws(() => r.use('p1', itemId, 'self'), /photo or proof/);
  assert.throws(() => r.use('p1', itemId, 'evidence:bad id'), /photo or proof/);
  const res = r.use('p1', itemId, 'evidence:photo-7');
  assert.equal(M.directorQueue(r.rt)[0].evidenceId, 'photo-7');
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, answer: 'sort of' }), /real or fake/);
  M.answerSlot(r.rt, { slotId: res.slotId, answer: 'fake' });
  assert.equal(r.summary('p1').slots[0].answer, 'fake');
  assert.deepEqual(r.summary('p2').slots, []);
});

test('D122 shows one player\'s trait to the whole group once the Director answers', () => {
  const { r, itemId } = armed('D122');
  assert.throws(() => r.use('p1', itemId, 'player:nobody'), /connected player/);
  r.rt.state.players.p3.connected = false;
  assert.throws(() => r.use('p1', itemId, 'player:p3'), /connected player/);
  r.rt.state.players.p3.connected = true;
  const res = r.use('p1', itemId, 'player:p2');
  assert.deepEqual(r.summary('p2').slots, [], 'unanswered chart is not shown');
  M.answerSlot(r.rt, { slotId: res.slotId, answer: 'carries a secret key' });
  for (const id of ['p1', 'p2', 'p3']) {
    const slot = r.summary(id).slots[0];
    assert.equal(slot.answer, 'carries a secret key', id);
    assert.equal(slot.targetId, 'p2');
  }
  assert.deepEqual(M.publicSummary(r.rt, null).slots, []);
  assert.deepEqual(M.publicSummary(r.rt, 'ghost').slots, []);
  assert.equal(Object.hasOwn(r.summary('p3').slots[0], 'actorId'), false);
});

test('D118 offers the chalice: cost is paid, a twisted safe passage stops that monster targeting the offerer', () => {
  const { r, itemId } = armed('D118');
  r.monster().nodeRole = 'mouth';
  assert.throws(() => r.use('p1', itemId, 'monster:dev-haunt'), /at your anchor/);
  r.monster().nodeRole = 'hall';
  const res = r.use('p1', itemId, 'monster:dev-haunt');
  assert.equal(r.rt.state.players.p1.sanity, 80);
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, outcome: 'curse' }), /safe-passage or clue/);
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, outcome: 'clue' }), /Invalid bargain answer/);
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, answer: 'yes', twisted: true }), /safe-passage or clue/);
  assert.equal(M.canTarget(r.rt, 'dev-haunt', 'p1'), true, 'no passage until the Director grants it');
  M.answerSlot(r.rt, { slotId: res.slotId, outcome: 'safe-passage', answer: 'but the way back is closed', twisted: true });
  assert.equal(r.summary('p1').slots[0].twisted, true);
  assert.equal(M.canTarget(r.rt, 'dev-haunt', 'p1'), false);
  assert.equal(M.canTarget(r.rt, 'dev-haunt', 'p2'), true);
  assert.equal(M.canTarget(r.rt, 'other', 'p1'), true);
  assert.deepEqual(r.summary('p1').passages, [{ monsterId: 'dev-haunt' }]);
  assert.deepEqual(r.summary('p2').passages, []);
  r.nextPhase();
  assert.equal(M.canTarget(r.rt, 'dev-haunt', 'p1'), true, 'phase scoped');
});

test('D118 clue outcome grants no passage; failed Director answers roll back whole', () => {
  const { r, itemId } = armed('D118');
  r.monster().nodeRole = 'hall';
  const res = r.use('p1', itemId, 'monster:dev-haunt');
  const before = snapState(r.rt);
  r.rt.event = () => { throw new Error('boom'); };
  assert.throws(() => M.answerSlot(r.rt, { slotId: res.slotId, outcome: 'safe-passage' }), /boom/);
  delete r.rt.event;
  assert.equal(snapState(r.rt), before);
  assert.equal(M.directorQueue(r.rt).length, 1, 'still pending');
  M.answerSlot(r.rt, { slotId: res.slotId, outcome: 'clue', answer: 'it fears salt' });
  assert.equal(M.canTarget(r.rt, 'dev-haunt', 'p1'), true);
  assert.equal(r.summary('p1').slots[0].answer, 'it fears salt');
});

test('slots: duplicates, pruning by room, and capacity', () => {
  const { r, itemId } = armed('D122');
  r.use('p1', itemId, 'player:p2');
  r.advance(20000);
  assert.throws(() => r.use('p1', itemId, 'player:p3'), /already pending/);
  r.rt.state.roomId = 'another-room';
  assert.equal(M.tick(r.rt), 1);
  assert.deepEqual(M.directorQueue(r.rt), []);
});

// ---- D71 beads --------------------------------------------------------------------------------------

test('D71 beads: +10 Sanity per calm 10s window of walking; running/chased/idle earns nothing; +20 max Sanity and one halved scare', () => {
  const { r, itemId } = armed('D71');
  const p = r.rt.state.players.p1;
  p.sanity = 50;
  r.use('p1', itemId, 'self');
  assert.equal(p.sanity, 50, 'cost 0');
  assert.throws(() => r.use('p1', itemId, 'self'), /exhausted/i);
  assert.equal(r.rt.state.items[itemId].worn, true);
  assert.equal(M.maxSanityBonus(r.rt, 'p1'), 20);
  assert.equal(M.maxSanityBonus(r.rt, 'p2'), 0);
  const step = (ms, walk) => { if (walk) { r.advance(1); M.onMove(r.rt, 'p1', 'hall', 'hall-fork'); r.advance(ms - 1); } else r.advance(ms); };
  step(10000, false);
  assert.equal(p.sanity, 50, 'standing still earns nothing');
  step(10000, true);
  assert.equal(p.sanity, 60);
  r.monster().targetId = 'p1';
  step(10000, true);
  assert.equal(p.sanity, 60, 'being chased earns nothing');
  r.monster().targetId = null;
  step(30000, true); // three windows, one walk
  assert.equal(p.sanity, 70);
  p.sanity = 95; step(10000, true);
  assert.equal(p.sanity, 100, 'never above 100');
  assert.deepEqual(r.summary('p1').beads, { counting: true, maxSanityBonus: 20, scareMitigationReady: true });
  assert.deepEqual(r.summary('p2').beads, { counting: false, maxSanityBonus: 0, scareMitigationReady: false });
  assert.deepEqual(M.consumeScareMitigation(r.rt, 'p1', 41), { mitigated: true, amount: 21, reduced: 20, sourceId: 'D71' });
  assert.equal(M.consumeScareMitigation(r.rt, 'p1', 40), null, 'first scare only');
  assert.equal(M.consumeScareMitigation(r.rt, 'p2', 40), null);
  assert.equal(r.summary('p1').beads.scareMitigationReady, false);
});

test('D71 stops when the beads leave the owner, and a restored checkpoint never catches up offline time', () => {
  const { r, itemId } = armed('D71');
  r.rt.state.players.p1.sanity = 50;
  r.use('p1', itemId, 'self');
  M.onMove(r.rt, 'p1');
  const packed = JSON.parse(JSON.stringify(M.pack(r.rt)));
  r.advance(500000);
  M.unpack(r.rt, packed);
  assert.equal(r.rt.state.players.p1.sanity, 50, 'no offline windows minted');
  r.rt.state.items[itemId].owner = null;
  assert.equal(M.maxSanityBonus(r.rt, 'p1'), 0);
  r.advance(1);
  assert.deepEqual(r.store().beads, []);
});

// ---- D99 / D101 / D111 / D112 / D113 / D117 / D120 / D121 / D123 / D124 ------------------------------

test('D99 arms one grapple break or one push-through, spent exactly once', () => {
  const { r, itemId } = armed('D99');
  assert.throws(() => r.use('p1', itemId, 'anchor:mouth'), /adjacent anchor/);
  assert.throws(() => r.use('p1', itemId, 'anchor:nowhere'), /adjacent anchor/);
  r.use('p1', itemId, 'self');
  assert.equal(M.hasGrappleBreak(r.rt, 'p1'), true);
  assert.equal(M.hasGrappleBreak(r.rt, 'p2'), false);
  assert.deepEqual(r.summary('p1').tokens, [{ mode: 'grapple-break' }]);
  assert.deepEqual(r.summary('p2').tokens, []);
  r.advance(20000);
  assert.throws(() => r.use('p1', itemId, 'self'), /already primed/);
  r.use('p1', itemId, 'anchor:hall-fork');
  assert.equal(M.hasPushThrough(r.rt, 'p1', 'hall-fork'), true);
  assert.equal(M.hasPushThrough(r.rt, 'p1', 'spine'), false);
  assert.equal(M.consumePushThrough(r.rt, 'p1', 'spine'), false);
  assert.equal(M.consumePushThrough(r.rt, 'p1', 'hall-fork'), true);
  assert.equal(M.consumePushThrough(r.rt, 'p1', 'hall-fork'), false);
  assert.equal(M.consumeGrappleBreak(r.rt, 'p1'), true);
  assert.equal(M.consumeGrappleBreak(r.rt, 'p1'), false);
  assert.equal(r.rt.state.events.filter(e => e.type === 'occult-strength-spent').length, 2);
});

test('D99 tokens expire with the phase', () => {
  const { r, itemId } = armed('D99');
  r.use('p1', itemId, 'self');
  r.nextPhase();
  assert.equal(M.hasGrappleBreak(r.rt, 'p1'), false);
  assert.equal(M.consumeGrappleBreak(r.rt, 'p1'), false);
});

test('D101 dead zone and D111 claimed room block entry (not exit) for one phase; D111 double edge', () => {
  for (const [id, kind] of [['D101', 'deadZones'], ['D111', 'claimedAnchors']]) {
    const { r, itemId } = armed(id);
    assert.throws(() => r.use('p1', itemId, 'anchor:spine'), /Stand at your anchor/);
    assert.equal(M.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), true, 'nothing blocked yet');
    r.use('p1', itemId, 'anchor:self');
    assert.equal(M.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), false, `${id} blocks entry`);
    assert.equal(M.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork'), true, 'leaving stays legal');
    assert.equal(M.canCross(r.rt, 'dev-haunt', 'hall', 'spine'), true);
    assert.deepEqual(r.summary('p2')[kind], ['hall'], 'public by design');
    r.advance(30000);
    assert.throws(() => r.use('p1', itemId, 'anchor:self'), id === 'D101' ? /exhausted/ : /already claimed/);
    r.nextPhase();
    assert.equal(M.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), true, `${id} lasts one phase`);
  }
  const { r, itemId } = armed('D111');
  r.monster().nodeRole = 'hall';
  assert.equal(M.monsterTierBonus(r.rt, 'dev-haunt'), 0);
  r.use('p1', itemId, 'anchor:self');
  assert.equal(M.monsterTierBonus(r.rt, 'dev-haunt'), 1, 'monster already inside gains +1 tier');
  r.monster().nodeRole = 'spine';
  assert.equal(M.monsterTierBonus(r.rt, 'dev-haunt'), 0);
  assert.equal(M.monsterTierBonus(r.rt, 'ghost'), 0);
});

test('D112 banishes a weak spirit and pushes a stronger monster back one node', () => {
  const strong = armed('D112');
  const res = strong.r.use('p1', strong.itemId, 'monster:dev-haunt');
  assert.deepEqual([res.pushedFrom, res.pushedTo], ['mouth', 'spine']);
  assert.equal(strong.r.monster().nodeRole, 'spine');
  assert.equal(strong.r.monster().previousNode, 'mouth');
  assert.equal(strong.r.monster().targetId, null);
  const weak = armed('D112');
  weak.r.monster().kind = 'spirit';
  assert.equal(weak.r.use('p1', weak.itemId, 'monster:dev-haunt').banished, true);
  assert.equal(weak.r.rt.state.monsters['dev-haunt'], undefined);
  const far = armed('D112');
  far.r.monster().nodeRole = 'hall';
  assert.throws(() => far.r.use('p1', far.itemId, 'monster:dev-haunt'), /at your anchor/);
  assert.throws(() => far.r.use('p1', far.itemId, 'self'), /Turn the cross/);
});

test('D112 rollback restores a banished spirit; a monster with nowhere legal to go is not consumed', () => {
  const weak = armed('D112');
  weak.r.monster().kind = 'spirit';
  weak.r.rt.event = () => { throw new Error('boom'); };
  assert.throws(() => weak.r.use('p1', weak.itemId, 'monster:dev-haunt'), /boom/);
  delete weak.r.rt.event;
  assert.equal(weak.r.monster().kind, 'spirit');
  const stuck = armed('D112');
  Object.assign(stuck.r.monster(), { nodeRole: 'mouth', previousNode: null });
  stuck.r.rt.room.graph.edges = [];
  const before = snapState(stuck.r.rt);
  assert.throws(() => stuck.r.use('p1', stuck.itemId, 'monster:dev-haunt'), /cannot be pushed back/);
  assert.equal(snapState(stuck.r.rt), before);
});

test('D113 candle follows the real monster live for one phase, for its caster only', () => {
  const { r, itemId } = armed('D113');
  r.rt.state.monsters.decoy = { id: 'decoy', kind: 'decoy', nodeRole: 'corner-b', previousNode: null, nextNode: null, targetId: null };
  const res = r.use('p1', itemId, 'self');
  assert.deepEqual(res.nodes, ['mouth']);
  assert.deepEqual(r.summary('p1').candles[0].nodes, ['mouth']);
  r.monster().nodeRole = 'spine';
  assert.deepEqual(r.summary('p1').candles[0].nodes, ['spine'], 'resolved live');
  assert.deepEqual(r.summary('p2').candles, []);
  r.advance(15000);
  r.nextPhase();
  assert.deepEqual(r.summary('p1').candles, []);
  const none = armed('D113');
  none.r.rt.state.monsters = {};
  assert.throws(() => none.r.use('p1', none.itemId, 'self'), /No monster/);
});

test('D117 pendant blocks exactly one curse grab on its wearer, then burns out', () => {
  const { r, itemId } = armed('D117');
  assert.equal(M.blocksCurseGrab(r.rt, 'p1'), false);
  r.use('p1', itemId, 'self');
  assert.equal(r.summary('p1').curseShieldArmed, true);
  assert.equal(r.summary('p2').curseShieldArmed, false);
  assert.equal(M.blocksCurseGrab(r.rt, 'p1'), true);
  assert.equal(M.blocksCurseGrab(r.rt, 'p2'), false);
  assert.equal(M.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'curse' }), false);
  assert.equal(M.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'fear' }), true);
  assert.equal(M.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p2', type: 'curse' }), true);
  assert.equal(M.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'p1', type: 'curse' }), true);
  assert.equal(M.blocksCurseGrab(r.rt, 'p1'), true, 'read-only queries do not spend it');
  assert.deepEqual(M.consumeCurseBlock(r.rt, 'p1'), { blocked: true, sourceId: 'D117' });
  const item = r.rt.state.items[itemId];
  assert.equal(item.spent, true);
  assert.equal(item.uses, 0);
  assert.equal(M.consumeCurseBlock(r.rt, 'p1'), null);
  assert.equal(M.blocksCurseGrab(r.rt, 'p1'), false);
});

test('D117 protection lapses if the pendant leaves the wearer', () => {
  const { r, itemId } = armed('D117');
  r.use('p1', itemId, 'self');
  r.rt.state.items[itemId].owner = 'p2';
  assert.equal(M.blocksCurseGrab(r.rt, 'p1'), false);
  assert.equal(M.consumeCurseBlock(r.rt, 'p1'), null);
  r.advance(1);
  assert.deepEqual(r.store().shields, []);
});

test('D120 clears one fear/panic on the user and grants +1 Knowledge for the phase', () => {
  const { r, itemId } = armed('D120');
  r.statuses().push(status('panic', 'player', 'p1'), status('fear', 'player', 'p1'), status('fear', 'player', 'p2'), status('curse', 'player', 'p1'));
  const res = r.use('p1', itemId, 'self');
  assert.equal(res.clearedType, 'panic');
  assert.deepEqual(r.statuses().map(s => `${s.type}:${s.subjectId}`), ['fear:p1', 'fear:p2', 'curse:p1'], 'exactly one status gone; others untouched');
  assert.equal(M.knowledgeBonus(r.rt, 'p1'), 1);
  assert.equal(M.knowledgeBonus(r.rt, 'p2'), 0);
  assert.equal(r.summary('p1').knowledgeBonus, 1);
  assert.equal(r.summary('p2').knowledgeBonus, 0);
  r.advance(15000);
  assert.throws(() => r.use('p1', itemId, 'self'), /already holds/);
  r.nextPhase();
  assert.equal(M.knowledgeBonus(r.rt, 'p1'), 0);
  assert.equal(r.use('p1', itemId, 'self').clearedType, 'fear', 'works again next phase');
});

test('D120 still grants Knowledge when there is nothing to clear', () => {
  const { r, itemId } = armed('D120');
  assert.equal(r.use('p1', itemId, 'self').clearedType, null);
  assert.equal(M.knowledgeBonus(r.rt, 'p1'), 1);
});

test('D121 names whom the real monster hunts, for 8s, to its caster alone', () => {
  const { r, itemId } = armed('D121');
  r.monster().targetId = 'p2';
  r.rt.state.monsters.decoy = { id: 'decoy', kind: 'decoy', nodeRole: 'corner-b', previousNode: null, nextNode: null, targetId: 'p3' };
  const res = r.use('p1', itemId, 'self');
  assert.deepEqual(res.monsters, [{ monsterId: 'dev-haunt', targetId: 'p2' }]);
  assert.equal(res.expiresAt, r.now + 8000);
  assert.deepEqual(r.summary('p1').reveals[0].monsters, [{ monsterId: 'dev-haunt', targetId: 'p2' }]);
  r.monster().targetId = null;
  assert.deepEqual(r.summary('p1').reveals[0].monsters, [{ monsterId: 'dev-haunt', targetId: null }], 'live');
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.deepEqual(M.publicSummary(r.rt, null).reveals, []);
  r.advance(7999);
  assert.equal(r.summary('p1').reveals.length, 1);
  r.advance(1);
  assert.deepEqual(r.summary('p1').reveals, []);
  assert.deepEqual(r.store().reveals, []);
  const none = armed('D121');
  none.r.rt.state.monsters = {};
  assert.throws(() => none.r.use('p1', none.itemId, 'self'), /No monster/);
});

test('D123 shows the real monster\'s current node for 8s, to its caster alone', () => {
  const { r, itemId } = armed('D123');
  const res = r.use('p1', itemId, 'self');
  assert.deepEqual(res.monsters, [{ monsterId: 'dev-haunt', nodeRole: 'mouth' }]);
  r.monster().nodeRole = 'spine';
  assert.deepEqual(r.summary('p1').reveals[0].monsters, [{ monsterId: 'dev-haunt', nodeRole: 'spine' }]);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.doesNotMatch(JSON.stringify(r.rt.state.events), /"nodeRole":"mouth"/);
  r.advance(8000);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D124 sets the moon phase for the round, visible to everyone; new round clears it', () => {
  const { r, itemId } = armed('D124');
  assert.equal(M.moonPhase(r.rt), null);
  assert.throws(() => r.use('p1', itemId, 'moon:blue'), /moon phase/i);
  assert.throws(() => r.use('p1', itemId, 'self'), /moon phase/i);
  r.use('p1', itemId, 'moon:waning');
  assert.equal(M.moonPhase(r.rt), 'waning');
  for (const id of ['p1', 'p2', 'p3']) assert.equal(r.summary(id).moonPhase, 'waning');
  assert.equal(M.publicSummary(r.rt, null).moonPhase, 'waning');
  r.nextPhase();
  assert.equal(M.moonPhase(r.rt), 'waning', 'a round outlasts phases');
  r.rt.state.roundKey = 'next-round';
  assert.equal(M.moonPhase(r.rt), null);
  assert.equal(r.advance(1), 1);
  assert.deepEqual(r.store().moons, []);
});

test('D124 re-setting the phase in the same round replaces it (second token holder)', () => {
  const r = rig();
  const a = r.give('p1', 'D124');
  r.rt.state.items.second = { id: 'second', typeId: 'D124', owner: 'p2', nodeRole: null, uses: 1, spent: false, found: true, readyAt: 0, effect: null };
  r.rt.state.players.p2.inventory.push('second');
  r.use('p1', a, 'moon:full');
  r.use('p2', 'second', 'moon:new');
  assert.equal(M.moonPhase(r.rt), 'new');
  assert.equal(r.store().moons.length, 1);
});

// ---- Redaction -------------------------------------------------------------------------------------------

test('redaction: other viewers, spectators and unknown viewers never see private intel', () => {
  const r = rig();
  r.statuses().push(status('fake-view', 'player', 'p1'), status('fog', 'anchor', 'hall'));
  Object.assign(r.monster(), { nodeRole: 'hall', nextNode: 'hall-fork', targetId: 'p2' });
  for (const [id, target] of [['D44', 'room'], ['D54', 'room'], ['D69', 'doors:hall:spine'], ['D98', 'anchor:self'], ['D121', 'self'], ['D123', 'self'], ['D113', 'self'], ['D85', 'self']]) {
    const itemId = r.give('p1', id);
    r.use('p1', itemId, target);
  }
  M.answerSlot(r.rt, { slotId: 'occ-1', answer: 'yes' });
  const mine = JSON.stringify(r.summary('p1'));
  assert.match(mine, /hall-fork|nodeRole|hunt|targetId/);
  const emptyKeys = ['readings', 'reveals', 'candles', 'slots', 'passages', 'tokens'];
  for (const viewer of ['p2', 'p3', null, 'ghost', '__proto__']) {
    const v = M.publicSummary(r.rt, viewer);
    for (const k of emptyKeys) assert.deepEqual(v[k], [], `${viewer} sees no ${k}`);
    assert.equal(v.knowledgeBonus, 0);
    assert.equal(v.curseShieldArmed, false);
  }
  assert.doesNotMatch(JSON.stringify(r.rt.state.events), /hall-fork|"yes"|fake-view|fog/);
  const raw = M.redactStore(r.store(), 'p2');
  for (const k of ['readings', 'reveals', 'candles', 'slots', 'shields', 'beads', 'tokens', 'knowledge', 'passages']) assert.deepEqual(raw[k], [], `store ${k} redacted for p2`);
  assert.ok(M.redactStore(r.store(), 'p1').readings.length >= 4);
  assert.equal(M.redactStore(null, 'p1'), null);
});

test('redactEvent strips secret keys from other viewers\' occult events only', () => {
  const ev = { type: 'occult-astral-item-used', actor: 'p1', at: 1, nodes: ['a'], answer: 'x', verdict: 'v', itemId: 'i' };
  assert.deepEqual(M.redactEvent(ev, 'p1'), ev);
  assert.deepEqual(M.redactEvent(ev, 'p2'), { type: 'occult-astral-item-used', actor: 'p1', at: 1, itemId: 'i' });
  const other = { type: 'damage', actor: 'p1', nodes: ['a'] };
  assert.equal(M.redactEvent(other, 'p2'), other);
  assert.equal(M.redactEvent(null, 'p2'), null);
});

test('neutral summary when the scenario is not running or nothing is armed', () => {
  const r = rig();
  assert.deepEqual(M.publicSummary(r.rt, 'p1'), M.publicSummary({ state: { lifecycle: 'COMPLETE' } }, 'p1'));
  assert.equal(M.canCross(r.rt, 'm', 'a', 'b'), true);
  assert.equal(M.canTarget(r.rt, 'm', 'p1'), true);
  assert.equal(M.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'curse' }), true);
  assert.equal(M.knowledgeBonus(r.rt, 'p1'), 0);
  assert.equal(M.maxSanityBonus(r.rt, 'p1'), 0);
  assert.equal(M.activeLureAnchor(r.rt), null);
  assert.equal(M.consumeHealthBlock(r.rt, 'p1', 10), null);
  assert.equal(M.tick(r.rt), 0);
  assert.equal(M.pack(r.rt), null);
  assert.deepEqual(M.directorQueue(r.rt), []);
  assert.throws(() => M.answerSlot(r.rt, { slotId: 'occ-1', answer: 'x' }), /not running/);
});

// ---- Checkpoint hardening ---------------------------------------------------------------------------------------

function seeded() {
  const r = rig();
  r.rt.state.players.p1.sanity = 1000; // enough Sanity to arm everything at once
  const items = ['D44', 'D54', 'D71', 'D85', 'D99', 'D101', 'D109', 'D113', 'D117', 'D118', 'D120', 'D121', 'D122', 'D124'];
  r.statuses().push(status('fake-view', 'player', 'p1'));
  Object.assign(r.monster(), { nodeRole: 'hall' });
  for (const id of items) {
    const itemId = r.give('p1', id);
    const target = id === 'D99' ? 'self' : id === 'D109' ? 'monster:dev-haunt' : id === 'D118' ? 'monster:dev-haunt' : id === 'D122' ? 'player:p2' : id === 'D124' ? 'moon:full' : CASES[id].target;
    r.use('p1', itemId, target);
  }
  M.answerSlot(r.rt, { slotId: 'occ-2', outcome: 'safe-passage', answer: 'twist', twisted: true });
  return r;
}

test('a fully loaded store survives pack -> JSON -> unpack -> pack identically', () => {
  const r = seeded();
  const lists = M.pack(r.rt).store;
  for (const k of ['readings', 'reveals', 'candles', 'blocks', 'shields', 'beads', 'slots', 'passages', 'tokens', 'knowledge', 'moons']) assert.ok(lists[k].length > 0, `${k} populated`);
  const wire = JSON.stringify(M.pack(r.rt));
  M.reset(r.rt);
  M.unpack(r.rt, JSON.parse(wire), { suppressConsequences: true });
  assert.equal(JSON.stringify(M.pack(r.rt)), wire);
  assert.equal(M.validateState(JSON.parse(wire).store, r.rt), true);
  assert.equal(M.validateState(undefined), true);
});

test('unpack rejects malformed, forged and prototype-polluting payloads without touching state', () => {
  const r = seeded();
  const good = JSON.parse(JSON.stringify(M.pack(r.rt)));
  const before = JSON.stringify(r.rt.state[KEY]);
  const mutate = fn => { const d = JSON.parse(JSON.stringify(good)); fn(d.store, d); return d; };
  const bad = {
    'wrong version': mutate((s, d) => { d.version = 'nope'; }),
    'missing store': { version: M.VERSION },
    'array store': { version: M.VERSION, store: [] },
    'unknown list': mutate(s => { s.extra = []; }),
    'missing list': mutate(s => { delete s.moons; }),
    'list not array': mutate(s => { s.moons = {}; }),
    'bad seq': mutate(s => { s.seq = -1; }),
    'too many entries': mutate(s => { s.knowledge = Array.from({ length: 65 }, () => s.knowledge[0]); }),
    'unknown key': mutate(s => { s.readings[0].evil = 1; }),
    'unknown source': mutate(s => { s.readings[0].sourceId = 'D1'; }),
    'source in wrong list': mutate(s => { s.readings[0].sourceId = 'D113'; }),
    'kind/source mismatch': mutate(s => { s.readings[0].kind = 'history'; }),
    'bad actor': mutate(s => { s.readings[0].actorId = 'ghost'; }),
    'bad lie type': mutate(s => { s.readings[0].lieType = 'curse'; }),
    'bad node': mutate(s => { s.readings.find(x => x.kind === 'history').visitedNodes = ['moon']; }),
    'duplicate nodes': mutate(s => { s.readings.find(x => x.kind === 'history').visitedNodes = ['hall', 'hall']; }),
    'future reveal': mutate(s => { s.reveals[0].expiresAt += 999999; }),
    'reveal audience': mutate(s => { s.reveals.find(x => x.kind === 'hunt-target').audience = 'group'; }),
    'negative time': mutate(s => { s.reveals[0].expiresAt = -5; }),
    'float time': mutate(s => { s.reveals[0].expiresAt = 1.5; }),
    'string time': mutate(s => { s.reveals[0].expiresAt = '5000'; }),
    'future bead tick': mutate(s => { s.beads[0].lastTickAt = 9999999; }),
    'bead tick before start': mutate(s => { s.beads[0].lastTickAt = s.beads[0].startedAt - 1; }),
    'bead flag': mutate(s => { s.beads[0].scareSpent = 'no'; }),
    'bad moon': mutate(s => { s.moons[0].phase = 'blue'; }),
    'bad block kind': mutate(s => { s.blocks[0].kind = 'claimed'; }),
    'bad token mode': mutate(s => { s.tokens[0].mode = 'fly'; }),
    'grapple token with anchor': mutate(s => { s.tokens.find(x => x.mode === 'grapple-break').anchorId = 'hall'; }),
    'bad knowledge bonus': mutate(s => { s.knowledge[0].bonus = 9; }),
    'bad slot id': mutate(s => { s.slots[0].id = 'x'; }),
    'slot id beyond seq': mutate(s => { s.slots[0].id = 'occ-999'; }),
    'duplicate slot id': mutate(s => { s.slots[1].id = s.slots[0].id; }),
    'slot kind mismatch': mutate(s => { s.slots[0].kind = 'genre'; }),
    'pending slot with answer': mutate(s => { s.slots.find(x => x.status === 'pending').answer = 'hi'; }),
    'answered slot before ask': mutate(s => { const q = s.slots.find(x => x.status === 'answered'); q.answeredAt = q.askedAt - 1; }),
    'yes-no slot bad answer': mutate(s => { const q = s.slots.find(x => x.kind === 'yes-no'); q.status = 'answered'; q.answeredAt = q.askedAt; q.answer = 'perhaps'; }),
    'oversize answer': mutate(s => { s.slots.find(x => x.status === 'answered').answer = 'x'.repeat(201); }),
    'bad passage': mutate(s => { s.passages[0].monsterId = 'bad id!'; }),
    'bad shield item': mutate(s => { s.shields[0].itemId = ''; })
  };
  for (const [name, data] of Object.entries(bad)) {
    assert.throws(() => M.unpack(r.rt, data), /occult\/astral|Invalid|Unknown/i, name);
    assert.equal(JSON.stringify(r.rt.state[KEY]), before, `${name}: state untouched`);
  }
  assert.throws(() => M.pack({ state: { ...r.rt.state, [KEY]: { ...r.rt.state[KEY], seq: -1 } }, now: () => 1 }), /seq/);
});

test('unpack refuses __proto__/constructor payloads, class instances, and never pollutes Object.prototype', () => {
  const r = seeded();
  const before = JSON.stringify(r.rt.state[KEY]);
  const good = JSON.parse(JSON.stringify(M.pack(r.rt)));
  const polluted = JSON.parse(JSON.stringify(good));
  polluted.store.readings[0] = JSON.parse('{"__proto__":{"polluted":true},"actorId":"p1"}');
  assert.throws(() => M.unpack(r.rt, polluted), /occult\/astral/);
  const viaStore = JSON.parse(`{"version":"${M.VERSION}","store":{"__proto__":{"polluted":true}}}`);
  assert.throws(() => M.unpack(r.rt, viaStore), /occult\/astral/);
  const ctor = JSON.parse(JSON.stringify(good));
  ctor.store.constructor = [];
  assert.throws(() => M.unpack(r.rt, ctor), /occult\/astral/);
  class Evil { constructor() { Object.assign(this, good.store.moons[0]); } }
  const klass = JSON.parse(JSON.stringify(good));
  klass.store.moons[0] = new Evil();
  assert.throws(() => M.unpack(r.rt, klass), /occult\/astral/);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(JSON.stringify(r.rt.state[KEY]), before);
});

test('null-prototype checkpoints are accepted and restored as sanitized plain objects', () => {
  const r = seeded();
  const good = M.pack(r.rt);
  const bare = Object.assign(Object.create(null), { version: good.version, store: Object.assign(Object.create(null), good.store) });
  bare.store.moons = good.store.moons.map(m => Object.assign(Object.create(null), m));
  M.reset(r.rt);
  M.unpack(r.rt, bare, { suppressConsequences: true });
  assert.equal(Object.getPrototypeOf(r.rt.state[KEY]), Object.prototype);
  assert.equal(Object.getPrototypeOf(r.rt.state[KEY].moons[0]), Object.prototype);
  assert.equal(JSON.stringify(M.pack(r.rt)), JSON.stringify(good));
  assert.notEqual(r.rt.state[KEY].moons[0], good.store.moons[0], 'deep copy, not aliased');
});

test('unpack prunes expired/stale entries and logs; null drops the store; suppressConsequences keeps everything', () => {
  const r = seeded();
  const wire = JSON.parse(JSON.stringify(M.pack(r.rt)));
  r.advance(60000);
  r.nextPhase();
  const res = M.unpack(r.rt, wire);
  assert.equal(res.restored, true);
  assert.ok(res.pruned > 0);
  assert.deepEqual(r.store().reveals, []);
  assert.deepEqual(r.store().tokens, []);
  assert.equal(r.rt.state.events.at(-1).type, 'occult-astral-items-restored');
  const events = r.rt.state.events.length;
  M.unpack(r.rt, wire, { suppressConsequences: true });
  assert.equal(r.rt.state.events.length, events);
  assert.ok(r.store().reveals.length > 0);
  assert.deepEqual(M.unpack(r.rt, null), { restored: false, pruned: 0 });
  assert.equal(r.rt.state[KEY], undefined);
  assert.equal(M.pack(r.rt), null);
  assert.throws(() => M.unpack(null, wire), /Runtime state required/);
});

test('slot ids stay unique across a checkpoint restore', () => {
  const r = rig();
  const a = r.give('p1', 'D85');
  r.use('p1', a, 'self');
  const wire = JSON.parse(JSON.stringify(M.pack(r.rt)));
  M.unpack(r.rt, wire, { suppressConsequences: true });
  const b = r.give('p1', 'D97');
  r.use('p1', b, 'self');
  assert.deepEqual(r.store().slots.map(x => x.id), ['occ-1', 'occ-2']);
});

test('checkpoint pack/unpack integrates with the real ContentRuntime state and does not disturb other store keys', () => {
  const r = seeded();
  r.rt.state.mysticCharmItems = { sentinel: true };
  const wire = JSON.stringify(M.pack(r.rt));
  M.unpack(r.rt, JSON.parse(wire), { suppressConsequences: true });
  assert.deepEqual(r.rt.state.mysticCharmItems, { sentinel: true });
});
