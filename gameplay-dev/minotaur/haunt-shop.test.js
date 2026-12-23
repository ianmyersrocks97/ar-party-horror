'use strict';
// The shared shop must work the same in every engine that has no shop of its own.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withShop, soak, ROUND_COINS } = require('./haunt-shop.js');

const ENGINES = fs.readdirSync(__dirname).filter((f) => f.endsWith('-haunt.js') && f !== 'demon-haunt.js');

function start(file, professions) {
  const h = withShop(require(path.join(__dirname, file)).createHaunt({ roomId: 'minotaur-room-a', seed: 4, matchNonce: 9, startAt: 0 }));
  let n = 0;
  const g = { h, now: 0, send: (pid, type, extra) => h.dispatch(pid, { type, commandId: `t${++n}`, stopGeneration: h.getStopGeneration(), ...extra }, g.now) };
  for (const id of ['p1', 'p2', 'p3', 'p4']) assert.equal(h.addPlayer({ id, name: id }).ok, true);
  for (const [id, professionId] of Object.entries(professions)) assert.equal(g.send(id, 'selectProfession', { professionId }).ok, true);
  const begun = g.send('p1', 'begin');
  assert.equal(begun.ok, true, JSON.stringify(begun));
  g.phase = (ph) => { h._live().camp.phase = ph; };
  g.you = (id) => h.getSnapshot(id).you;
  return g;
}

test("choosing 'none' takes the power off again, in every kind of engine", () => {
  for (const file of ['haunt.js', 'demon-haunt.js', 'dracula-haunt.js']) {
    const h = withShop(require(path.join(__dirname, file)).createHaunt({ roomId: 'minotaur-room-a', seed: 4, matchNonce: 9, startAt: 0 }));
    h.addPlayer({ id: 'p1', name: 'p1' });
    const pick = (professionId, n) => h.dispatch('p1', { type: 'selectProfession', commandId: `n${n}`, stopGeneration: h.getStopGeneration?.() ?? h.getSnapshot('p1').haunt.stopGeneration ?? 0, professionId }, 0);
    assert.equal(pick('karen', 1).ok, true, file);
    assert.equal(h.getSnapshot('p1').you.professionId, 'karen');
    assert.equal(pick('none', 2).ok, true, file);
    assert.equal(h.getSnapshot('p1').you.professionId ?? null, null);
    assert.equal(pick('toString', 3).error.code, 'INVALID_PROFESSION');
  }
});

test('covers the 32 engines without a built-in shop', () => assert.equal(ENGINES.length, 32));

for (const file of ENGINES) {
  test(`${file}: earn, buy, use, professions, checkpoint`, () => {
    const g = start(file, { p1: 'karen', p2: 'entrepreneur', p3: 'tattoo-artist', p4: 'investor' });
    assert.equal(g.send('p1', 'shopBuy', { itemId: 'medkit' }).error.code, 'WRONG_PHASE');
    assert.equal(g.you('p4').coins, 10);
    assert.equal(g.h.getSnapshot('p1').haunt.shop.open, false);

    g.h.restore(JSON.parse(JSON.stringify(g.h.checkpoint())), g.now);
    assert.equal(g.you('p4').coins, 10, 'purse and profession survive a checkpoint');
    assert.equal(g.you('p1').professionId, 'karen');

    g.phase('BREATHER_1');
    assert.equal(g.you('p1').coins, ROUND_COINS);
    assert.equal(g.you('p2').coins, ROUND_COINS + 10);
    assert.equal(g.h.getSnapshot('p1').haunt.shop.open, true);
    assert.equal(g.send('p1', 'shopBuy', { itemId: 'medkit' }).ok, true);
    assert.equal(g.send('p1', 'shopBuy', { itemId: 'brick' }).error.code, 'INSUFFICIENT_COINS');
    assert.equal(g.send('p3', 'shopBuy', { itemId: 'shield' }).ok, true);
    assert.equal(g.send('p2', 'shopBuy', { itemId: 'brick' }).ok, true);
    assert.equal(g.you('p1').shopItems.length, 1);
    assert.equal(JSON.stringify(g.h.getSnapshot('p2').players).includes('shop-item'), false, 'bags are private');

    g.phase('R2');
    const seat = (id) => g.h._live().players.get(id);
    seat('p1').hp = 50;
    const used = g.send('p1', 'useItem', { itemId: 'medkit' });
    assert.equal(used.ok, true, JSON.stringify(used));
    assert.equal(used.hp, 80);
    assert.equal(g.you('p1').shopItems.length, 0);
    assert.equal(g.send('p1', 'useItem', { itemId: 'medkit' }).error.code, 'ITEM_NOT_OWNED');

    assert.equal(g.send('p3', 'useItem', { itemId: 'shield' }).ok, true);
    const p3 = seat('p3');
    p3.hp = 40;
    assert.equal(soak(p3, 15), 5, 'ink takes the first 10');
    assert.equal(soak(p3, 60), 30, 'one lethal hit leaves 10 HP');
    assert.equal(soak(p3, 60), 60, 'only one');
    assert.equal(g.send('p2', 'useItem', { itemId: 'brick', targetId: 'nobody' }).ok, false);
    assert.equal(g.you('p2').shopItems[0].uses, 2, 'a miss keeps the brick');
  });
}

test('a thrown brick lands on a real enemy or boss, ignores the strike cooldown and is used up', () => {
  let landed = 0;
  // Jumping straight to R3 needs an engine whose boss exists from the start.
  for (const file of ['clown', 'golem', 'cerberus', 'queen', 'werewolf', 'talos', 'dracula', 'drowned'].map((n) => `${n}-haunt.js`)) {
    const g = start(file, {});
    g.phase('BREATHER_1'); g.you('p1'); g.phase('BREATHER_2'); g.you('p1');
    assert.equal(g.send('p1', 'shopBuy', { itemId: 'brick' }).ok, true);
    g.phase('R3');
    const S = g.h._live();
    const snap = g.h.getSnapshot('p1');
    const boss = S.boss?.nodeId || snap.creature?.nodeId;
    if (boss && S.graph?.get?.(boss)) S.players.get('p1').nodeId = boss;
    const now = g.h.getSnapshot('p1');
    if (!(now.you.strikeTargets || now.haunt.strikeTargets || []).length) continue;
    for (const uses of [1, 0]) {
      const r = g.send('p1', 'useItem', { itemId: 'brick' });
      if (r.ok) { landed++; assert.equal(r.remainingUses, uses); }
    }
  }
  assert.ok(landed >= 8, `only ${landed} bricks landed`);
});
