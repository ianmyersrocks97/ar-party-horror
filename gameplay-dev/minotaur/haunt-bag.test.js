'use strict';
// Every thing in the bag must work in every haunt: it changes something, or says in plain words why not and costs nothing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withBag, BAG_DATA } = require('./haunt-bag.js');

const FILES = [...fs.readdirSync(__dirname).filter((f) => f.endsWith('-haunt.js')), 'haunt.js'];
const typeOf = (f) => (f === 'haunt.js' ? 'minotaur' : f.replace('-haunt.js', ''));
const ITEMS = BAG_DATA.items;

function start(file, { round = 'R1', loadout = {}, seed = 4 } = {}) {
  const h = withBag(require(path.join(__dirname, file)).createHaunt({ roomId: 'minotaur-room-a', seed, matchNonce: 9, startAt: 0 }), typeOf(file), { seed });
  const S = h._live || h._core;
  let n = 0;
  const g = { h, S, now: 0, file };
  g.gen = () => S().stopGeneration ?? S().eng._state.stopGeneration;
  g.send = (pid, type, extra) => h.dispatch(pid, { type, commandId: `t${++n}`, stopGeneration: g.gen(), ...extra }, g.now);
  g.wait = (ms) => { for (const end = g.now + ms; g.now < end;) h.advanceTo(g.now = Math.min(end, g.now + 250)); };
  g.bag = (id) => h.getSnapshot(id).you.bag;
  g.seat = (id) => S().players.get(id);
  g.st = (id) => g.seat(id).bag.seat;
  g.node = (id) => g.seat(id).nodeId ?? S().eng._state.players.get(id).nodeId;
  g.put = (id, node) => { if (g.seat(id).nodeId !== undefined) g.seat(id).nodeId = node; else S().eng._state.players.get(id).nodeId = node; };
  g.phase = (ph) => { S().camp.phase = ph; h.getSnapshot('p1'); };
  for (const id of ['p1', 'p2', 'p3', 'p4']) { assert.equal(h.addPlayer({ id, name: `Name${id}` }).ok, true); h.setLoadout(id, loadout[id] || {}); }
  if (round) {
    const b = g.send('p1', 'begin');
    assert.equal(b.ok, true, JSON.stringify(b));
    g.phase(round);
    for (const id of ['p1', 'p2', 'p3', 'p4']) g.st(id).nextAt = null; // the Director is tested on its own
  }
  return g;
}
/** Puts a thing straight into the hand and makes it ready. */
function hand(g, id, t, uses) {
  const it = { id: `bag-test-${t}`, t, uses: uses ?? Math.max(1, ITEMS[t].uses), readyAt: 0, from: 'found' };
  Object.assign(g.st(id), { items: [it], heldId: it.id, heldAt: -1e9 });
  return it;
}
/** Hurt, haunted and lied to, with a friend beside: the situation in which any thing has something to do. */
function trouble(g) {
  for (const id of ['p1', 'p2']) {
    const p = g.seat(id);
    p.hp = 50;
    if (typeof p.sanity === 'number') p.sanity = 65;
    Object.assign(g.st(id), { san: 65, lastSan: 65, claim: { text: 'x', real: false }, plan: 'curse', notes: [] });
    g.st(id).fx = { curse: { until: 1e12 }, panic: { until: 1e12 }, garbled: { until: 1e12 }, confused: { until: 1e12 }, sluggish: { until: 1e12 }, sight: { until: 1e12, fake: 'D01' } };
    g.put(id, g.node('p1'));
  }
}

test('the data is complete', () => {
  assert.equal(Object.values(ITEMS).filter((d) => d.belief).length, 211);
  assert.equal(Object.keys(BAG_DATA.phrases).length, 26);
  assert.equal(Object.keys(BAG_DATA.jobs).length, 105);
  for (const f of FILES) assert.ok(BAG_DATA.haunts[typeOf(f)], `no win line for ${f}`);
  assert.equal(FILES.length, 34);
});

for (const file of FILES) {
  test(`${file}: every thing, shout and profession power does something or says why not`, () => {
    const g = start(file);
    const refused = {};
    for (const [t, d] of Object.entries(ITEMS)) {
      g.phase('R1');
      trouble(g);
      if (/unstick|aid/.test(d.does)) for (const id of ['p1', 'p2']) g.st(id).fx.stuck = { until: 1e12 };
      if (/poison/.test(d.does)) g.st('p1').fx.poison = { until: 1e12 };
      if (/(^|\s)(san|light|walk|sit)/.test(d.does)) for (const id of ['p1', 'p2']) delete g.st(id).fx.panic;
      delete g.st('p1').fx.confused;
      g.st('p1').fx.stuck && !/unstick:me/.test(d.does) && delete g.st('p1').fx.stuck;
      const it = hand(g, 'p1', t);
      if (d.does.startsWith('passive:')) { assert.equal(g.bag('p1').items[0].passive, true); continue; }
      g.seat('p1').sanity !== undefined && (g.seat('p1').sanity = 90);
      Object.assign(g.st('p1'), { san: 90, lastSan: 90 });
      const before = { uses: it.uses, sanity: g.bag('p1').sanity };
      const r = g.send('p1', 'bagUse', { itemId: it.id });
      const after = g.bag('p1');
      if (r.ok) {
        assert.equal(it.uses, before.uses - 1, t);
      } else {
        assert.ok(['OUT_OF_RANGE', 'NO_EFFECT'].includes(r.error.code), `${t} ${JSON.stringify(r)}`);
        assert.ok(/^[A-Z].*[.!]$/.test(r.error.message), `${t}: not a sentence: ${r.error.message}`);
        assert.equal(it.uses, before.uses, `${t} was used up for nothing`);
        assert.equal(after.sanity, before.sanity, `${t} cost Sanity for nothing`);
        refused[t] = r.error.message;
      }
      assert.ok(g.seat('p1').hp > 0 && after.sanity >= 30, t);
    }
    // What is left are weapons without a monster in reach, and things that need timed tasks or a monster in a haunt that has none.
    for (const [t, why] of Object.entries(refused)) assert.match(why, /monster|timed tasks|strike|reach|far|round|target|hunts nobody|no tracks/i, `${t}: ${why}`);
    for (const [belief, v] of Object.entries(BAG_DATA.phrases)) {
      g.phase('R1'); trouble(g); g.st('p1').fx = {}; Object.assign(g.st('p1'), { belief, said: 0, san: 90, lastSan: 90 }); if (g.seat('p1').sanity !== undefined) g.seat('p1').sanity = 90;
      const r = g.send('p1', 'bagSay');
      assert.ok(r.ok || /monster/.test(r.error.message), `${v.phrase}: ${JSON.stringify(r)}`);
      if (r.ok) assert.equal(g.send('p1', 'bagSay').ok, false, 'once per round');
    }
    for (const [id, j] of Object.entries(BAG_DATA.jobs)) {
      g.phase('R1'); trouble(g); Object.assign(g.st('p1'), { job: id, jobAt: null }); delete g.st('p1').fx.confused;
      const r = g.send('p1', 'bagJob');
      if (!j.once) assert.equal(r.error.message, 'It works by itself.');
      else assert.ok(r.ok || /monster/.test(r.error.message), `${j.name}: ${JSON.stringify(r)}`);
    }
    JSON.stringify(g.h.getSnapshot());
    assert.equal(JSON.stringify(g.h.getSnapshot('p2').players).includes('bag-'), false, 'bags are private');
  });

  test(`${file}: starter, slots, take, put down, checkpoint, wards against real hits`, () => {
    const g = start(file, { round: null, loadout: { p1: { belief: 'belief-4', starter: 'D31', profession: 'profession-20' }, p2: { belief: 'belief-3', profession: 'profession-1' } } });
    const starter = Object.entries(ITEMS).find(([, d]) => d.belief === 'belief-3')[0];
    g.h.setLoadout('p2', { belief: 'belief-3', starter, profession: 'profession-1' });
    assert.equal(g.send('p1', 'begin').ok, true);
    g.wait(500);
    assert.ok(g.bag('p1').items.length, 'the starter is in the bag before round 1');
    g.h.restore(JSON.parse(JSON.stringify(g.h.checkpoint())), g.now); // a checkpoint carries the bag
    g.phase('R1');
    let b = g.bag('p2');
    assert.equal(b.slots, 3, 'Karen has one more place');
    assert.equal(b.items[0].typeId, starter);
    assert.equal(b.items[0].uses, ITEMS[starter].uses + 1, 'own belief: one more use');
    assert.equal(g.bag('p1').slots, 2);
    // in the hand after one second, seen by everyone
    assert.equal(g.send('p2', 'bagUse', { itemId: b.items[0].instanceId }).error.code, 'NOT_IN_HAND');
    assert.equal(g.send('p2', 'bagHold', { itemId: b.items[0].instanceId }).ok, true);
    assert.equal(g.send('p2', 'bagUse', { itemId: b.items[0].instanceId }).error.code, 'NOT_READY');
    g.st('p2').heldAt = -1e9;
    assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').bagHeld, starter);
    assert.equal(g.send('p2', 'bagDrop', { itemId: b.items[0].instanceId }).error.code, 'NEVER');
    // take and put down
    const it = hand(g, 'p1', 'D31');
    assert.equal(g.send('p1', 'bagDrop', { itemId: it.id }).ok, true);
    const here = g.bag('p1').here;
    assert.ok(here.some((x) => x.typeId === 'D31'));
    const take = g.send('p1', 'bagTake', { itemId: here.find((x) => x.typeId === 'D31').id });
    assert.equal(take.ok, true, JSON.stringify(take));
    // guard() really stands between the engine and Health
    const p = g.seat('p1');
    const hit = () => p.bag.guard(20);
    g.st('p1').fx = {};
    assert.equal(hit(), 20);
    hand(g, 'p1', 'D31');
    assert.equal(g.send('p1', 'bagUse', { itemId: 'bag-test-D31' }).ok, true);
    assert.equal(hit(), 0);
    assert.equal(hit(), 20);
    hand(g, 'p1', 'D30');
    const peace = g.send('p1', 'bagUse', { itemId: 'bag-test-D30' });
    assert.equal(peace.ok, true, JSON.stringify(peace));
    assert.equal(hit(), 0);
    g.phase('BREATHER_1');
    assert.equal(g.bag('p1').slots, 3, 'one more place after a round');
    assert.ok(g.h.getSnapshot('p2').haunt.shop.catalog.some((x) => String(x.id).startsWith('bag:')));
    g.seat('p2').shop ? (g.seat('p2').shop.coins = 90) : (g.seat('p2').coins = 90);
    const buy = g.send('p2', 'shopBuy', { itemId: 'bag:COM-01' });
    assert.equal(buy.ok, true, JSON.stringify(buy));
    assert.equal(g.bag('p2').items.length, 2);
  });
}

test('a weapon deals its own damage through the engine, once per swing, and own belief hits 10% harder', () => {
  let tried = 0;
  for (const file of FILES) {
    const g = start(file, { round: null });
    assert.equal(g.send('p1', 'begin').ok, true);
    g.wait(500);
    const st = g.S();
    for (const k of ['found']) if (Array.isArray(st[k])) while (st[k].length < 9) st[k].push(`test-${st[k].length}`); // the search in the room is not what is tested here
    const r0 = g.send('p1', 'start');
    if (!r0.ok) continue;
    g.wait(3000);
    const list = g.h.getSnapshot().haunt.enemies || g.h.getSnapshot().haunt.creatures || [];
    const mob = list.find((e) => e.nodeId && e.alive !== false && e.status !== 'DEAD');
    if (!mob || g.h.getPhase() !== 'R1') continue;
    g.put('p1', mob.nodeId);
    const near = g.bag('p1');
    hand(g, 'p1', 'D290', 3);
    const id = mob.id;
    g.seat('p1').hp = 100;
    const health = () => { const e = (g.h.getSnapshot().haunt.enemies || g.h.getSnapshot().haunt.creatures).find((x) => x.id === id); return e ? e.hp ?? e.health ?? 0 : 0; };
    const was = health();
    const r = g.send('p1', 'bagUse', { itemId: 'bag-test-D290' }); // no target chosen: the nearest one
    assert.equal(r.ok, true, `${file} ${JSON.stringify(r)}`);
    assert.equal(r.damage, file.startsWith('pharaoh') ? 5 : 10, file); // without fire the Pharaoh's haunt halves every blow
    if (was) assert.equal(was - health(), Math.min(was, r.damage), `${file} ${near.slots}`);
    assert.equal(g.S().blow, undefined);
    tried += 1;
  }
  console.log(`weapon checked against a live monster in ${tried} haunts`);
  assert.ok(tried >= 30, `only ${tried}`);
});

test('the Director speaks, never goes below the Sanity floor and never takes Health', () => {
  for (const file of FILES) {
    const g = start(file, { round: 'R1', seed: 11 });
    const seen = new Set();
    let ph = 'R1';
    for (let i = 0; i < 260; i++) {
      for (const id of ['p1', 'p2', 'p3', 'p4']) { const s = g.st(id); s.nextAt = -1; s.plan = ['whisper', 'taunt', 'curse', 'fear', 'panic', 'confused', 'garbled', 'sluggish', 'sight', 'poison', 'stuck', 'spot', 'jam', 'snatch'][(i + Number(id[1])) % 14]; }
      ph = g.h.getPhase();
      if (ph !== 'R1') break;
      const hp = g.seat('p1').hp;
      const b = g.bag('p1');
      assert.equal(g.seat('p1').hp, hp);
      assert.ok(b.sanity >= 30, `${file} ${b.sanity}`);
      b.effects.forEach((e) => seen.add(e.id));
      assert.ok(b.notes.length <= 6);
    }
    assert.ok(seen.size >= 5, `${file}: ${[...seen]}`);
  }
});

test('boxes: nothing is told before one is opened, one result for everybody, and never empty for long', () => {
  let scares = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = start('queen-haunt.js', { seed });
    const open = () => g.bag('p1').boxes;
    const dealt = g.h.checkpoint();
    const cp = typeof dealt === 'string' ? JSON.parse(dealt) : dealt;
    assert.equal(cp.bag.boxes.filter((b) => b.t).length, 8, 'two sure things per player');
    assert.deepEqual(new Set(open().map((b) => b.nodeId)), new Set(g.h.getSnapshot('p1').nodes.filter((n) => !n.forbidden).map((n) => n.id)), 'a box at every open spot');
    assert.ok(open().every((b) => b.state === 'UNOPENED' && Object.keys(b).length === 3), 'an unopened box says nothing');
    assert.equal(g.bag('p1').here.length, 0);
    const ways = (id) => g.h.getSnapshot('p1').nodes.find((n) => n.id === id).connections;
    const near = new Set([g.node('p1'), ...ways(g.node('p1')), ...ways(g.node('p1')).flatMap(ways)]);
    const far = open().find((b) => !near.has(b.nodeId));
    assert.ok(far, 'some box is far away');
    assert.equal(g.send('p1', 'bagOpen', { itemId: far.id }).state, 'UNOPENED', 'too far: it stays shut');
    let misses = 0, things = 0;
    for (const { id, nodeId } of open()) {
      for (const p of ['p1', 'p2']) { g.put(p, nodeId); g.st(p).items = []; g.st(p).fx = {}; }
      g.h.getSnapshot('p1');
      const first = g.send('p1', 'bagOpen', { itemId: id });
      assert.equal(first.ok, true, JSON.stringify(first));
      assert.equal(g.send('p2', 'bagOpen', { itemId: id }).state, first.state, 'the second hand finds the same');
      const inside = g.bag('p2').here.filter((x) => x.boxId === id);
      assert.equal(inside.length, first.state === 'SPAWNED' ? 1 : 0);
      if (first.state === 'EMPTY') { misses += 1; if (open().find((b) => b.id === id).scare) scares += 1; assert.ok(misses <= 3, 'a fourth empty box in a row'); continue; }
      misses = 0; things += 1;
      assert.equal(g.send('p2', 'bagTake', { itemId: inside[0].id }).ok, true);
      assert.equal(g.send('p1', 'bagOpen', { itemId: id }).state, 'LOOTED', 'a looted box stays looted');
      assert.equal(g.bag('p1').here.filter((x) => x.boxId === id).length, 0);
    }
    assert.ok(things >= 8, 'every sure thing can be reached');
    g.phase('R2');
    assert.equal(open().filter((b) => b.state === 'UNOPENED').length, 4, 'one filled again per player');
  }
  const g = start('queen-haunt.js', { round: null });
  assert.equal(g.send('p1', 'begin').ok, true);
  const before = g.bag('p1').boxes;
  g.h.restore(g.h.checkpoint());
  assert.equal(before.length, 10);
  assert.deepEqual(g.bag('p1').boxes, before);
  assert.ok(scares > 0);
});
