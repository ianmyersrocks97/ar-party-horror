'use strict';
// The evening around every haunt: ghosts, light, panic, deeds, levels, lessons and the recap, in all 34 engines.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withNight, createNight, pickHaunt, HAUNTS, MIN_PLAYERS, LESSONS } = require('./haunt-night.js');

const FILES = [...fs.readdirSync(__dirname).filter((f) => f.endsWith('-haunt.js')), 'haunt.js'];
const typeOf = (f) => (f === 'haunt.js' ? 'minotaur' : f.replace('-haunt.js', ''));
const IDS = ['p1', 'p2', 'p3', 'p4'];

function start(file, { night = createNight(), loadout = {}, round = 'R1', lights } = {}) {
  const g = { now: 0, wall: 1e12, night };
  const h = withNight(require(path.join(__dirname, file)).createHaunt({ roomId: 'minotaur-room-a', seed: 4, matchNonce: 9, startAt: 0 }), typeOf(file), { seed: 4, night, clock: () => g.wall, onLights: lights });
  const S = h._live || h._core;
  let n = 0;
  Object.assign(g, { h, S });
  g.gen = () => S().stopGeneration ?? S().eng._state.stopGeneration;
  g.send = (pid, type, extra) => h.dispatch(pid, { type, commandId: `n${++n}`, stopGeneration: g.gen(), ...extra }, g.now);
  g.seat = (id) => S().players.get(id);
  g.st = (id) => g.seat(id).bag.seat;
  g.you = (id) => h.getSnapshot(id).you;
  g.phase = (ph) => { S().camp.phase = ph; if (S().rite && !S().rite.surfaceAt) S().rite.surfaceAt = [1e15, 1e15, 1e15]; h.getSnapshot('p1'); };
  // Only the clock of the engine moves: nothing attacks, so a test sees only what the night does.
  g.wait = (ms) => { for (const end = g.now + ms; g.now < end;) { g.now = Math.min(end, g.now + 1000); if (S().vt !== undefined) S().vt = g.now; h.getSnapshot('p1'); } };
  for (const id of IDS) { assert.equal(h.addPlayer({ id, name: `Name${id}` }).ok, true); h.setLoadout(id, loadout[id] || {}); }
  if (round) {
    assert.equal(g.send('p1', 'begin').ok, true);
    if (round !== 'PREP') g.phase(round);
    for (const id of IDS) g.st(id).nextAt = null;
  }
  return g;
}
const down = (g, id, v = true) => { g.seat(id).downed = v; g.seat(id).hp = v ? 0 : 50; g.h.getSnapshot(id); };
const calm = (g, id, v) => { if (typeof g.seat(id).sanity === 'number') g.seat(id).sanity = v; Object.assign(g.st(id), { san: v, lastSan: v }); };
const san = (g, id) => g.you(id).bag.sanity;

for (const file of FILES) {
  const type = typeOf(file);
  test(`${type}: the dead haunt fairly and a revive ends it`, () => {
    let lit = 0;
    const g = start(file, { lights: () => ++lit > 0 });
    assert.equal(g.send('p2', 'ghostAct', { act: 'whisper', targetId: 'p1' }).error.code, 'NOT_DOWN');
    assert.equal(g.you('p2').night.ghost, null);
    down(g, 'p2');
    const early = g.send('p2', 'ghostAct', { act: 'whisper', targetId: 'p1' });
    assert.equal(early.error.code, 'NOT_READY', JSON.stringify(early));
    const later = (ms) => { const { downAt } = g.night.cur.who.p2; g.night.cur.who.p2.downAt = downAt - ms; g.night.cur.who.p2.nextAct = 0; };
    later(20000);
    const hp = IDS.map((id) => g.seat(id).hp);
    calm(g, 'p1', 32);
    const ghost = g.you('p2').night.ghost;
    assert.deepEqual(ghost.targets, ['p1', 'p3', 'p4']);
    assert.equal(g.send('p2', 'ghostAct', { act: 'whisper', targetId: 'p1' }).ok, true);
    assert.equal(san(g, 'p1'), 30, 'the floor holds');
    assert.match(g.you('p1').bag.notes.at(-1).text, /[.!]$/);
    assert.equal(JSON.stringify(g.you('p3').bag.notes).includes(g.you('p1').bag.notes.at(-1).text), false, 'a whisper is private');
    assert.equal(g.send('p2', 'ghostAct', { act: 'knock', targetId: 'p3' }).error.code, 'NOT_READY');
    later(0);
    assert.equal(g.send('p2', 'ghostAct', { act: 'knock', targetId: 'p1' }).error.code, 'TOO_FAST');
    for (const act of ['lights', 'jam', 'cold']) { later(0); const r = g.send('p2', 'ghostAct', { act }); assert.equal(r.ok, true, act + JSON.stringify(r)); }
    assert.equal(lit, 1);
    for (const [act, targetId] of [['toString'], ['nope'], ['whisper', 'p2'], ['whisper']]) { later(0); assert.equal(g.send('p2', 'ghostAct', { act, targetId }).ok, false); }
    assert.deepEqual(IDS.map((id) => g.seat(id).hp), hp, 'never Health');
    g.phase('R3'); later(0);
    assert.equal(g.send('p2', 'ghostAct', { act: 'jam' }).ok, false, 'no jam in the last round');
    down(g, 'p2', false);
    assert.equal(g.send('p2', 'ghostAct', { act: 'lights' }).error.code, 'NOT_DOWN');
    assert.equal(g.h.getSnapshot('p1').night.players.find((p) => p.id === 'p2').ghost, false);
  });

  test(`${type}: dark drains, light heals, panic is loud and cannot hide`, () => {
    const g = start(file);
    const step = (level) => { g.h.setLight(level); for (const id of IDS) { g.st(id).tick = -1e9; g.st(id).nextAt = null; } g.h.getSnapshot('p1'); };
    calm(g, 'p1', 60); step(null); assert.equal(san(g, 'p1'), 60, 'no phone, no effect');
    step(0.1); assert.equal(san(g, 'p1'), 58);
    step(0.4); assert.equal(san(g, 'p1'), 58);
    step(0.9); assert.equal(san(g, 'p1'), 60);
    calm(g, 'p1', 31); step(0.1);
    assert.equal(san(g, 'p1'), 30);
    g.h.getSnapshot('p1');
    assert.equal(g.you('p1').bag.panic, true);
    step(0.1); assert.equal(san(g, 'p1'), 30, 'the floor holds');
    const hide = { id: 'bag-x', t: 'COM-24', uses: 1, readyAt: 0, from: 'found' };
    const { BAG_ITEMS } = require('./haunt-bag.js');
    hide.t = Object.keys(BAG_ITEMS).find((t) => /^hide:me/.test(BAG_ITEMS[t].does) && BAG_ITEMS[t].cost === 0) || Object.keys(BAG_ITEMS).find((t) => /^hide:me/.test(BAG_ITEMS[t].does));
    Object.assign(g.st('p1'), { items: [hide], heldId: hide.id, heldAt: -1e9 });
    g.st('p1').fx.gift = { until: 1e12 };
    const r = g.send('p1', 'bagUse', { itemId: hide.id });
    assert.equal(g.st('p1').fx.hide, undefined, JSON.stringify(r));
    calm(g, 'p1', 50); g.h.getSnapshot('p1');
    assert.equal(g.you('p1').bag.panic, false);
  });

  test(`${type}: lessons, ready marks, deeds, recap, coins and levels into the next haunt`, () => {
    const loadout = { p1: { belief: 'belief-4', starter: 'D31' }, p2: { belief: 'belief-17', profession: 'profession-56' } };
    const g = start(file, { loadout, round: null });
    assert.deepEqual(g.h.getSnapshot('p1').night.waiting, IDS.map((id) => `Name${id}`));
    assert.equal(g.send('p2', 'nightReady', { ready: true }).ok, true);
    assert.equal(g.h.getSnapshot('p1').night.waiting.length, 3);
    assert.equal(g.send('p2', 'nightKid', { on: true }).error.code, 'NOT_HOST');
    assert.equal(g.send('p1', 'begin').ok, true, 'a missing mark never blocks');
    let cues = g.h.getSnapshot('p2').night.tutorial.cues;
    assert.deepEqual(cues.map((c) => c.id), LESSONS.map((l) => l[0]));
    for (let i = 1; i < cues.length; i++) {
      const gap = cues[i].atMs - cues[i - 1].atMs;
      assert.ok(gap >= 30000 && gap <= 45000 && !(cues[i].loud && cues[i - 1].loud));
      assert.ok(cues[i].line.split(' ').length <= 4, cues[i].line);
    }
    assert.ok(g.h.getSnapshot('p1').night.reveal.atMs > cues.at(-1).atMs, 'the reveal comes after the lessons');
    // ALL-STOP: silence at once, and what was left moves back by the pause
    g.wall += 20000;
    const next = cues[1].atMs;
    assert.equal(g.send('p1', 'allStop').ok, true);
    assert.equal(g.h.getSnapshot('p1').night.tutorial, null);
    g.wall += 60000;
    assert.equal(g.send('p1', 'resume').ok, true);
    cues = g.h.getSnapshot('p1').night.tutorial.cues;
    assert.equal(cues[1].atMs, next + 60000);
    assert.equal(g.send('p1', 'nightKid', { on: true }).ok, true);
    assert.equal(g.h.getSnapshot('p1').night.tutorial.cues.some((c) => c.loud), false);
    assert.equal(g.send('p2', 'nightSkip').error.code, 'NOT_HOST');
    assert.equal(g.send('p1', 'nightSkip').ok, true);
    assert.equal(g.h.getSnapshot('p1').night.tutorial, null);
    assert.equal(g.h.getSnapshot('p1').night.recap, null, 'nothing before the end');

    g.phase('R1');
    for (const id of IDS) g.st(id).nextAt = null;
    const purse = () => g.you('p1').night.coins;
    const before = purse();
    down(g, 'p3');
    const v = { reviverId: 'p1', targetId: 'p3', startedAt: 0, completeAt: 1e15 };
    if (S(g).revives instanceof Map) S(g).revives.set('p1', v); else S(g).revives = [v];
    g.h.getSnapshot('p1');
    if (S(g).revives instanceof Map) S(g).revives.clear(); else S(g).revives = [];
    down(g, 'p3', false);
    assert.equal(purse(), before + 10, 'a revive is paid');
    g.phase('BREATHER_1');
    assert.equal(g.h.getSnapshot('p1').night.merchant.name, 'MyR5');
    // Private: nobody reads another purse, ghost panel or lie from their own frame
    const other = g.h.getSnapshot('p2').night;
    assert.equal(/"coins"|purse/.test(JSON.stringify(other)), false);
    g.h._bag.note(g.seat('p2'), 'The cellar is safe.', 'whisper', false);
    assert.equal(JSON.stringify(g.h.getSnapshot('p1')).includes('The cellar is safe.'), false);
    g.phase('R2'); g.phase('BREATHER_2'); g.phase('R3'); g.phase('COMPLETE');
    const { recap } = g.h.getSnapshot('p1').night;
    assert.equal(recap.won, true);
    assert.equal(recap.best, 'Namep1 brought Namep3 back.');
    assert.equal(recap.players.find((p) => p.id === 'p1').revives, 1);
    assert.deepEqual(recap.falseWhispers.at(-1), { to: 'p2', name: 'Namep2', text: 'The cellar is safe.' });
    assert.equal(/purse/.test(JSON.stringify(recap)), false);
    assert.deepEqual(g.you('p2').night.recap.falseWhispers.at(-1), 'The cellar is safe.');
    assert.ok(Array.isArray(g.night.players.p1.bag) && g.night.players.p1.bag.every((i) => i.t !== 'D31'), 'the starter is not handed on');
    const { xp } = recap.players[0];
    assert.equal(xp, 40 + 30 + 30 + 10);
    assert.equal(g.you('p1').night.rank, 2);
    g.h.getSnapshot('p1');
    assert.equal(g.night.haunts, 1, 'the end is counted once');
    // the next haunt of the night: purse and level come along, the lessons do not
    const kept = g.night.players.p1.coins;
    const nextFile = FILES[(FILES.indexOf(file) + 1) % FILES.length];
    g.night.players.p1.bag = ['D94', 'D30', 'D290', 'COM-01'].map((t) => ({ t, uses: 1 })); // as finish() writes it, one use left each
    const h2 = start(nextFile, { night: g.night, loadout, round: null });
    assert.equal(h2.you('p1').night.coins, kept);
    assert.equal(h2.you('p1').bag.items[0].uses, require('./haunt-bag.js').BAG_ITEMS.D31.uses + 2, 'level 2 gives one more use');
    assert.ok(h2.h.getSnapshot('p1').night.recap, 'the last recap stays up in the lobby');
    assert.equal(h2.send('p1', 'begin').ok, true);
    assert.equal(h2.h.getSnapshot('p1').night.tutorial, null);
    assert.equal(h2.you('p1').night.coins, kept);
    const bag = h2.you('p1').bag;
    assert.deepEqual(bag.items.map((i) => i.typeId), ['D31', 'D94', 'D30', 'D290', 'COM-01'], 'what was left over comes along, beside a fresh starter');
    assert.equal(bag.items[3].uses, 1);
    assert.equal(bag.slots, 5);
    // checkpoint
    const again = start(nextFile, { round: null });
    again.h.restore(JSON.parse(JSON.stringify(h2.h.checkpoint())), 0);
    assert.equal(again.night.players.p1.xp['belief-4'], xp);
    assert.equal(again.you('p1').night.coins, kept, 'the purse is not paid twice');
  });

  test(`${type}: BAAL-lance shops in a round, a hacker earns the discount or is caught`, () => {
    const g = start(file, { loadout: { p1: { belief: 'belief-17' }, p2: { belief: 'belief-4', profession: 'profession-56' }, p3: { belief: 'belief-4' } } });
    const buy = (id) => { const e = g.h.getSnapshot(id).haunt.shop.catalog.find((x) => x.id.startsWith('bag:') && x.cost === 20); return [e, g.send(id, 'shopBuy', { itemId: e.id })]; };
    const coins = (id, v) => { const p = g.seat(id); const w = p.shop && typeof p.shop.coins === 'number' ? p.shop : p; if (v !== undefined) w.coins = v; return w.coins; };
    for (const id of IDS) coins(id, 100);
    assert.equal(buy('p3')[1].error.code, 'WRONG_PHASE');
    assert.equal(buy('p1')[1].ok, true);
    assert.equal(coins('p1'), 80);
    assert.equal(buy('p2')[1].ok, false);
    assert.equal(g.send('p3', 'bagHack').ok, false);
    assert.equal(g.send('p2', 'bagHack').ok, true);
    assert.equal(g.h.getSnapshot('p1').night.players[1].hacking, true);
    g.st('p2').hack.at -= 45000;
    assert.equal(g.you('p2').bag.shop.hack.percent, 30, 'never more than 30%');
    assert.equal(buy('p2')[1].ok, true);
    assert.equal(coins('p2'), 86);
    assert.equal(g.send('p2', 'bagHack').ok, false, 'cooldown');
    g.st('p2').hackAt = 0;
    assert.equal(g.send('p2', 'bagHack').ok, true);
    g.seat('p2').hp -= 5;
    g.h.getSnapshot('p2');
    assert.equal(g.you('p2').bag.shop.hack.active, false, 'a hit ends it');
    assert.match(g.you('p3').bag.notes.at(-1).text, /caught Namep2/);
    g.phase('LOBBY');
    assert.equal(coins('p1'), 0, 'a hunt that is called off leaves nothing to collect twice');
  });
}
const S = (g) => g.S();

test('the roll follows the locked formula and always finds a playable haunt', () => {
  assert.deepEqual(Object.keys(HAUNTS).sort(), FILES.map(typeOf).sort());
  for (const f of FILES) {
    const n = start(f, { round: null }).h.getSnapshot('p1').haunt.minPlayers;
    if (n) assert.equal(MIN_PLAYERS[typeOf(f)] || 1, n, f);
  }
  assert.equal(pickHaunt([{ items: [], profession: null }]), null);
  // G = 84 + 56 = 140: genre 8, archetype 12 (A12: 3, 1, 2, 5, 10), so it walks 8, 9, 10
  const r = pickHaunt([{ items: ['D84'], profession: 'profession-56' }]);
  assert.deepEqual([r.G, r.genre, r.archetype, r.walk], [140, 10, 12, [8, 9, 10]]);
  const seen = new Set();
  for (let i = 1; i < 122; i++) for (let j = 1; j < 106; j += 4) {
    const one = pickHaunt([{ items: [`D${i}`], profession: `profession-${j}` }]);
    assert.ok(!MIN_PLAYERS[one.type]);
    seen.add(pickHaunt([{ items: [`D${i}`, 'D09'], profession: `profession-${j}` }], { count: 4 }).type);
  }
  assert.ok(seen.size > 25, `only ${seen.size} haunts can come up`);
  const party = [{ items: ['D84'], profession: 'profession-56' }];
  const played = [];
  for (let i = 0; i < 28; i++) { const { type } = pickHaunt(party, { played }); assert.equal(played.includes(type), false); played.push(type); }
  assert.ok(pickHaunt(party, { played }));
});
