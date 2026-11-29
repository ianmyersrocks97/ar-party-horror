'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./pharaoh-fire-contact.cjs');

function build({ layoutId = 'pharaoh-chamber-layout-a', count = 3, producer: bindProducer = true } = {}) {
  const room = { id: 'room-pharaoh', kind: 'pharaoh-chamber', physicalRoomId: 'physical-pharaoh', frameId: 'frame-7', revision: 'rev-4', layoutId };
  const target = { id: 'pharaoh-1', species: 'pharaoh', active: true, room };
  const players = {};
  const actors = [];
  const sources = [];
  for (let i = 1; i <= count; i += 1) {
    const actor = { id: `p${i}`, connected: true, alive: true };
    players[actor.id] = actor;
    actors.push(actor);
    const resourceAuthority = { calls: 0, isCurrent(action, context) {
      this.calls += 1;
      return action.active === true && action.target === target && context.phaseId === 'phase-3' && context.generation === 8;
    } };
    const source = { id: `s${i}`, itemId: 'COM-84', ownerActorId: actor.id, resourceAuthority };
    const action = { id: `a${i}`, actorId: actor.id, sourceId: source.id, active: false, target, room, phaseId: 'phase-3', generation: 8 };
    sources.push({ actorId: actor.id, source, action, resourceAuthority });
  }
  const state = { lifecycle: 'RUNNING', scenarioId: 'finale:H8-02', runId: 'run-2', phaseId: 'phase-3', generation: 8, room, pharaoh: target, players, outcome: null };
  let now = 100;
  const rt = { state, now: () => now };
  let fixture;
  let selected = new Set();
  const observer = context => sources.filter(x => selected.has(x.actorId)).map(x => fixture.contact(context, x.actorId, x.source.id));
  fixture = H.createFixture(rt, { simulated: true, room, target, targetId: target.id, roomId: room.id, frameId: room.frameId, revision: room.revision,
    layoutId: room.layoutId, actors, sources });
  H.setup(rt, fixture);
  const producer = bindProducer ? H.createFireProducer(rt, fixture, observer) : null;
  return { rt, state, room, target, actors, sources, fixture, producer, setActive(ids) {
    selected = new Set(ids);
    for (const x of sources) x.action.active = selected.has(x.actorId);
  }, setNow(value) { now = value; }, getNow() { return now; } };
}

for (const layoutId of ['pharaoh-chamber-layout-a', 'pharaoh-chamber-layout-b']) {
  test(`three distinct current burners in ${layoutId} record one scoped receipt`, () => {
    const w = build({ layoutId });
    w.setActive(['p3', 'p1', 'p2']);
    w.setNow(125);
    const receipt = w.producer.observe('cmd-1');
    assert.equal(receipt.type, 'PHARAOH_BURN_RECORDED');
    assert.equal(receipt.canonicalEntryId, 'finale:H8-02');
    assert.deepEqual(receipt.actorIds, ['p1', 'p2', 'p3']);
    assert.equal(receipt.observedAt, 125);
    assert.equal(receipt.simulatedFixture, true);
    assert.equal(Object.isFrozen(receipt), true);
    assert.equal(Object.isFrozen(receipt.actorIds), true);
    assert.equal(w.state.outcome, null);
    assert.equal(w.state.lifecycle, 'RUNNING');
    assert.equal(w.producer.observe('cmd-1'), receipt);
    assert.throws(() => w.producer.observe('cmd-2'), /original command retry/);
  });
}

test('no contact, one, and two current actors do not record; a later genuine three-way sample does', () => {
  const w = build();
  for (const ids of [[], ['p1'], ['p1', 'p2']]) {
    w.setActive(ids);
    assert.equal(w.producer.observe(`under-${ids.length}`), null);
  }
  w.setActive(['p1', 'p2', 'p3']);
  w.setNow(101);
  assert.equal(w.producer.observe('three').type, 'PHARAOH_BURN_RECORDED');
});

test('same actor duplicate opaque contacts are deduplicated', () => {
  const w = build({ producer: false });
  w.setActive(['p1', 'p2']);
  const producer = H.createFireProducer(w.rt, w.fixture, context => {
    const one = w.sources[0], two = w.sources[1];
    return [w.fixture.contact(context, 'p1', one.source.id), w.fixture.contact(context, 'p1', one.source.id), w.fixture.contact(context, 'p2', two.source.id)];
  });
  assert.equal(producer.observe('two-actors'), null);
});
test('contacts to different target identities, room, phase, or generation fail', () => {
  const w = build();
  w.setActive(['p1', 'p2', 'p3']);
  w.sources[2].action.target = { ...w.target };
  assert.throws(() => w.producer.observe('wrong-target'), /not authorized/);
  w.sources[2].action.target = w.target;
  w.sources[2].action.room = { ...w.room };
  assert.throws(() => w.producer.observe('wrong-room'), /not authorized/);
  w.sources[2].action.room = w.room;
  w.state.phaseId = 'phase-next';
  assert.throws(() => w.producer.observe('wrong-phase'), /context changed/);
});

test('stale, cloned, arbitrary client-shaped, and historic tokens cannot count', () => {
  const w = build({ producer: false });
  w.setActive(['p1', 'p2', 'p3']);
  let stale;
  const first = H.createFireProducer(w.rt, w.fixture, context => {
    const values = w.sources.map(x => w.fixture.contact(context, x.actorId, x.source.id));
    stale = values[0];
    return values;
  });
  assert.equal(first.observe('first').type, 'PHARAOH_BURN_RECORDED');

  const fresh = build({ producer: false });
  fresh.setActive(['p1', 'p2', 'p3']);
  const producer = H.createFireProducer(fresh.rt, fresh.fixture, () => [stale]);
  assert.throws(() => producer.observe('replay'), /cloned, historic, or invalid/);
  const rawWorld = build({ producer: false });
  rawWorld.setActive(['p1', 'p2', 'p3']);
  const raw = H.createFireProducer(rawWorld.rt, rawWorld.fixture, () => [{ actorId: 'p1', fire: true, targetId: 'pharaoh-1' }]);
  assert.throws(() => raw.observe('raw'), /cloned, historic, or invalid/);
});

test('equipped/lit item without current target contact, nonfire source, wrong owner, or inactive action cannot satisfy', () => {
  const w = build();
  w.setActive(['p1', 'p2', 'p3']);
  w.sources[2].source.itemId = 'D203';
  assert.throws(() => w.producer.observe('candle'), /not authorized/);
  w.sources[2].source.itemId = 'COM-84';
  w.sources[2].source.ownerActorId = 'p1';
  assert.throws(() => w.producer.observe('wrong-owner'), /not authorized/);
  w.sources[2].source.ownerActorId = 'p3';
  w.setActive(['p1', 'p2']);
  assert.equal(w.producer.observe('not-contact'), null);
});
test('dead, disconnected, replaced, or down actor cannot count', () => {
  for (const change of [actor => { actor.alive = false; }, actor => { actor.connected = false; }]) {
    const w = build();
    w.setActive(['p1', 'p2', 'p3']);
    change(w.actors[2]);
    assert.throws(() => w.producer.observe('ineligible'), /not authorized/);
  }
  const w = build();
  w.setActive(['p1', 'p2', 'p3']);
  w.state.players.p3 = { ...w.actors[2] };
  assert.throws(() => w.producer.observe('replacement'), /actor identity changed/);
});

test('server callback mutation of lifecycle, frame, revision, target, actor, source, phase, or epoch fails atomically', () => {
  for (const mutate of [
    w => { w.state.lifecycle = 'STOPPED'; },
    w => { w.room.frameId = 'frame-replaced'; },
    w => { w.room.revision = 'rev-replaced'; },
    w => { w.state.room = { ...w.room }; },
    w => { w.state.pharaoh = { ...w.target }; },
    w => { w.state.phaseId = 'phase-next'; },
    w => { w.actors[0].id = 'p1-replaced'; },
    w => { w.sources[0].source.ownerActorId = 'p2'; },
    w => { H.reset(w.rt); }
  ]) {
    const w = build({ producer: false });
    w.setActive(['p1', 'p2', 'p3']);
    const producer = H.createFireProducer(w.rt, w.fixture, context => {
      const contacts = w.sources.map(x => w.fixture.contact(context, x.actorId, x.source.id));
      mutate(w);
      return contacts;
    });
    assert.throws(() => producer.observe('mutated'));
    assert.equal(w.state.outcome, null);
  }
});
test('current-fire provider callback throw creates no receipt or stock debit', () => {
  const w = build({ producer: false });
  w.setActive(['p1', 'p2', 'p3']);
  const producer = H.createFireProducer(w.rt, w.fixture, () => { throw new Error('provider down'); });
  assert.throws(() => producer.observe('provider-error'), /provider down/);
  assert.equal(w.state.outcome, null);
});
test('nonfinite, negative, overflow, and backward clock samples fail without contact accumulation', () => {
  const w = build();
  w.setNow(Number.NaN);
  assert.throws(() => w.producer.observe('nan'), /monotonic instant/);
  w.setNow(-1);
  assert.throws(() => w.producer.observe('negative'), /monotonic instant/);
  w.setNow(Number.MAX_SAFE_INTEGER + 1);
  assert.throws(() => w.producer.observe('overflow'), /monotonic instant/);
  w.setNow(100);
  assert.equal(w.producer.observe('empty-at-100'), null);
  w.setNow(99);
  assert.throws(() => w.producer.observe('backward'), /monotonic instant/);
  w.setNow(101);
  w.setActive(['p1', 'p2', 'p3']);
  assert.equal(w.producer.observe('three-at-101').type, 'PHARAOH_BURN_RECORDED');
  assert.throws(() => w.producer.observe('different-command'), /original command retry/);
});test('one and two player fixture setup fails explicitly; unsupported layout and copied target fail', () => {
  const w = build();
  assert.throws(() => H.createFixture(w.rt, { simulated: true, room: w.room, target: w.target, targetId: w.target.id, roomId: w.room.id,
    frameId: w.room.frameId, revision: w.room.revision, layoutId: w.room.layoutId, actors: w.actors.slice(0, 2), sources: w.sources.slice(0, 2) }), /At least three/);
  const full = build();
  assert.throws(() => H.createFixture(full.rt, { simulated: false }), /simulated/);
  assert.throws(() => H.createFixture(full.rt, { simulated: true, room: full.room, target: { ...full.target }, targetId: full.target.id,
    roomId: full.room.id, frameId: full.room.frameId, revision: full.room.revision, layoutId: full.room.layoutId, actors: full.actors, sources: full.sources }), /Exact current Pharaoh/);
});

test('snapshot samples current contacts, limits viewer, and never exposes opaque tokens', () => {
  const w = build();
  w.setActive(['p1', 'p2']);
  assert.deepEqual(H.snapshot(w.rt, w.producer, 'p1'), { canonicalEntryId: 'finale:H8-02', phaseId: 'phase-3', actorCount: 2, complete: false });
  w.setActive([]);
  assert.equal(H.snapshot(w.rt, w.producer, 'p1').actorCount, 0);
  assert.throws(() => H.snapshot(w.rt, w.producer, 'outsider'), /eligible living connected fixture actor/);
});

test('reset and JSON/process restoration cannot revive an active contact or producer', () => {
  const w = build();
  w.setActive(['p1', 'p2', 'p3']);
  const serializedFixture = JSON.parse(JSON.stringify(w.fixture));
  assert.deepEqual(serializedFixture, {});
  H.reset(w.rt);
  assert.throws(() => w.producer.observe('after-reset'), /process-local/);
  assert.throws(() => H.setup(w.rt, w.fixture), /process-local/);
});














