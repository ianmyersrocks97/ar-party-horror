'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { H, makeGame, gen, send, tick, runUntil } = require('./haunt-harness.js');

const ROOM = 'minotaur-room-a';

function surgery(g, edit) {
  const cp = g.h.checkpoint();
  edit(cp);
  g.h = H.createHaunt({ roomId: cp.opts.roomId, seed: cp.opts.seed, checkpoint: cp });
}

function isolate(g) {
  for (const id of g.ids) g.h.getBrain().ignorePlayer(id);
}

function tickUntil(g, pred, maxMs = 15000) {
  const end = g.now + maxMs;
  while (g.now < end && !pred()) tick(g, 100);
}

function completeDelivery(g, pid, offeringId) {
  const startRes = send(g, pid, 'deliver', { offeringId });
  assert.equal(startRes.ok, true, JSON.stringify(startRes));
  const channelId = `c${g.n}`;
  for (let elapsed = 0; elapsed < 3000; elapsed += 500) {
    tick(g, 500);
    if (elapsed < 2500) {
      const ack = send(g, pid, 'holdAck', { channelId });
      assert.equal(ack.ok, true, JSON.stringify(ack));
    }
  }
  const fin = send(g, pid, 'finishDelivery', { channelId });
  assert.equal(fin.ok, true, JSON.stringify(fin));
}

function makeLobby(n = 3, seed = 7, opts = {}) {
  return makeGame(ROOM, seed, n, opts);
}

function reachBreather1(seed = 5, professions = {}) {
  const g = makeLobby(3, seed);
  for (const [pid, professionId] of Object.entries(professions)) {
    const res = send(g, pid, 'selectProfession', { professionId });
    assert.equal(res.ok, true, JSON.stringify(res));
  }
  assert.equal(send(g, 'p1', 'begin').ok, true);
  runUntil(g, () => g.h.getPhase() === 'BREATHER_1', 300000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  return g;
}

// ---------------------------------------------------------------- catalog & professions exports

test('exports SHOP_CATALOG and HAUNT_PROFESSIONS and exposes them on snapshot', () => {
  assert.equal(H.SHOP_CATALOG.length, 4);
  assert.deepEqual(
    H.SHOP_CATALOG.map((i) => ({ id: i.id, sourceId: i.sourceId, cost: i.cost, uses: i.uses, target: i.target })),
    [
      { id: 'brick', sourceId: 'D209', cost: 20, uses: 2, target: 'enemy' },
      { id: 'medkit', sourceId: 'D198', cost: 25, uses: 1, target: 'self' },
      { id: 'snack', sourceId: 'D255', cost: 25, uses: 1, target: 'self_or_teammate' },
      { id: 'shield', sourceId: 'D199', cost: 30, uses: 1, target: 'self_or_teammate' },
    ],
  );
  assert.equal(H.HAUNT_PROFESSIONS.length, 5);
  assert.deepEqual(
    H.HAUNT_PROFESSIONS.map((p) => ({ id: p.id, sourceId: p.sourceId, capacity: p.capacity })),
    [
      { id: 'karen', sourceId: 'profession-1', capacity: 3 },
      { id: 'locksmith', sourceId: 'profession-4', capacity: 2 },
      { id: 'tattoo-artist', sourceId: 'profession-5', capacity: 2 },
      { id: 'entrepreneur', sourceId: 'profession-69', capacity: 2 },
      { id: 'investor', sourceId: 'profession-70', capacity: 2 },
    ],
  );

  const g = makeLobby(2, 1);
  const snap = g.h.getSnapshot('p1');
  assert.equal(snap.haunt.shop.open, false);
  assert.equal(snap.haunt.shop.catalog.length, 4);
  assert.equal(snap.haunt.professions.length, 5);
  assert.equal(snap.you.coins, 0);
  assert.equal(snap.you.professionId, null);
  assert.deepEqual(snap.you.items, []);
  assert.equal(snap.you.spotterArmed, false);
  for (const sp of snap.players) {
    assert.equal(sp.coins, 0);
    assert.equal(sp.professionId, null);
    assert.deepEqual(sp.items, []);
    assert.equal(sp.spotterArmed, false);
  }
});

// ---------------------------------------------------------------- professions: selectProfession, investor, entrepreneur, karen, locksmith, tattoo-artist

test('selectProfession validates LOBBY-only, professionId, and applies investor + entrepreneur coin rules', () => {
  const g = makeLobby(3, 3);

  // Invalid profession rejected
  const bad = send(g, 'p1', 'selectProfession', { professionId: 'wizard' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'INVALID_PROFESSION');

  // Valid selections in LOBBY (can change before begin)
  assert.equal(send(g, 'p1', 'selectProfession', { professionId: 'karen' }).ok, true);
  assert.equal(send(g, 'p1', 'selectProfession', { professionId: 'investor' }).ok, true);
  assert.equal(send(g, 'p2', 'selectProfession', { professionId: 'entrepreneur' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.professionId, 'investor');
  assert.equal(g.h.getSnapshot('p2').you.professionId, 'entrepreneur');
  assert.equal(g.h.getSnapshot('p3').you.professionId, null);

  // Begin grants investor +10 starting coins only to investor
  assert.equal(send(g, 'p1', 'begin').ok, true);
  assert.equal(g.h.getSnapshot('p1').you.coins, 10);
  assert.equal(g.h.getSnapshot('p2').you.coins, 0);
  assert.equal(g.h.getSnapshot('p3').you.coins, 0);

  // Cannot selectProfession after LOBBY
  const late = send(g, 'p3', 'selectProfession', { professionId: 'karen' });
  assert.equal(late.ok, false);
  assert.equal(late.error.code, 'WRONG_PHASE');

  // First discovery: normal player gets +10, entrepreneur gets +20
  assert.equal(send(g, 'p3', 'pickup', { offeringId: 'off-01' }).ok, true);
  assert.equal(g.h.getSnapshot('p3').you.coins, 10);

  assert.equal(send(g, 'p2', 'pickup', { offeringId: 'off-02' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.coins, 20);

  // Re-picking an already-found offering gives 0 additional discovery coins
  g.h.setConnected('p2', false, g.now);
  g.h.setConnected('p2', true, g.now);
  assert.equal(send(g, 'p2', 'pickup', { offeringId: 'off-02' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.coins, 20);
});

test('true delivery coins (+15 deliverer, +10 witness), false delivery (+0), round clear (+20 connected only)', () => {
  const g = makeLobby(3, 9);
  assert.equal(send(g, 'p1', 'begin').ok, true);
  const falseIds = g.h._secret().falseIds;
  assert.equal(falseIds.length, 2);

  // Find 3 offerings to start R1
  assert.equal(send(g, 'p1', 'pickup', { offeringId: 'off-01' }).ok, true); // p1: +10
  assert.equal(send(g, 'p2', 'pickup', { offeringId: 'off-02' }).ok, true); // p2: +10
  assert.equal(send(g, 'p3', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(send(g, 'p3', 'pickup', { offeringId: 'off-03' }).ok, true); // p3: +10
  assert.equal(send(g, 'p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');

  // Isolate brain and push calves far away so deliveries finish cleanly
  surgery(g, (cp) => {
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
    for (const ep of cp.engine.players) ep.nodeId = 'tribute-door';
    // Make p3 carry a false offering to verify false delivery earns 0
    const falseId = falseIds[0];
    const p3ep = cp.engine.players.find((x) => x.id === 'p3');
    const oldOff = cp.engine.offerings.find((o) => o.id === p3ep.carryingOfferingId);
    if (oldOff) { oldOff.state = 'STAGED'; oldOff.carriedBy = null; oldOff.nodeId = 'hall-fork'; }
    const fOff = cp.engine.offerings.find((o) => o.id === falseId);
    fOff.state = 'CARRIED'; fOff.carriedBy = 'p3'; fOff.nodeId = null;
    p3ep.carryingOfferingId = falseId;
  });
  isolate(g);

  // False delivery by p3 (witnessed by p1/p2) -> 0 coins
  const c1Before = g.h.getSnapshot('p1').players.map((p) => ({ id: p.id, coins: p.coins }));
  completeDelivery(g, 'p3', falseIds[0]);
  assert.deepEqual(
    g.h.getSnapshot('p1').players.map((p) => ({ id: p.id, coins: p.coins })),
    c1Before,
    'false delivery grants zero coins',
  );

  // Disconnect p3 so p2 is the unique witness for p1's delivery and p3 is disconnected on clear
  g.h.setConnected('p3', false, g.now);

  // Delivery #1 by p1 with witness p2 -> p1 +15, p2 +10
  completeDelivery(g, 'p1', 'off-01');
  assert.equal(g.h.getSnapshot('p1').you.coins, 10 + 15);
  assert.equal(g.h.getSnapshot('p2').you.coins, 10 + 10);

  // Delivery #2 by p2 with witness p1 -> p2 +15, p1 +10, AND R1 clears -> +20 to connected (p1, p2), +0 to disconnected (p3)
  completeDelivery(g, 'p2', 'off-02');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.h.getSnapshot('p1').you.coins, 10 + 15 + 10 + 20); // 55
  assert.equal(g.h.getSnapshot('p2').you.coins, 10 + 10 + 15 + 20); // 55
  assert.equal(g.h.getSnapshot('p3').you.coins, 10); // disconnected -> no clear bonus
});

test('locksmith revives 10% faster (2.7s vs 3.0s)', () => {
  const g = makeLobby(3, 5);
  assert.equal(send(g, 'p1', 'selectProfession', { professionId: 'locksmith' }).ok, true);
  assert.equal(send(g, 'p1', 'begin').ok, true);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);
  assert.equal(g.h.getPhase(), 'R1');

  // Down p2 and p3 at hall; move calves away
  surgery(g, (cp) => {
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
    for (const ep of cp.engine.players) ep.nodeId = 'hall';
    for (const tid of ['p2', 'p3']) {
      const tp = cp.players.find((x) => x.id === tid);
      tp.downed = true; tp.hp = 0; tp.downedBy = 'test';
      cp.engine.players.find((x) => x.id === tid).connected = false;
    }
  });
  isolate(g);

  // Locksmith p1 starts reviving p2 -> completes at +2700ms
  const vt0 = g.h.getNow();
  const r1 = send(g, 'p1', 'revive', { targetId: 'p2' });
  assert.equal(r1.ok, true);
  assert.equal(r1.completeAt, vt0 + 2700);
  tick(g, 2600);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, true);
  tick(g, 100);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p2').downed, false);

  // Base p2 starts reviving p3 -> completes at +3000ms (still down at +2700ms)
  const vt1 = g.h.getNow();
  const r2 = send(g, 'p2', 'revive', { targetId: 'p3' });
  assert.equal(r2.ok, true);
  assert.equal(r2.completeAt, vt1 + 3000);
  tick(g, 2700);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p3').downed, true);
  tick(g, 300);
  assert.equal(g.h.getSnapshot('p1').players.find((p) => p.id === 'p3').downed, false);
});

test('tattoo-artist absorbs first 10 HP damage per haunt and does not re-grant after depleted', () => {
  const g = makeLobby(3, 5);
  assert.equal(send(g, 'p1', 'selectProfession', { professionId: 'tattoo-artist' }).ok, true);
  assert.equal(send(g, 'p1', 'begin').ok, true);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);

  // Stage a calf charge on p1 (calf deals 10 damage -> fully absorbed by tattooPool!)
  surgery(g, (cp) => {
    for (const ep of cp.engine.players) ep.nodeId = 'hall';
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'hall';
    cp.nextCreatureAt = cp.vt + 50;
    // Isolate p2 and p3 away from hall so calf only targets p1
    cp.engine.players.find((x) => x.id === 'p2').nodeId = 'mouth';
    cp.engine.players.find((x) => x.id === 'p3').nodeId = 'mouth';
  });
  isolate(g);

  // Wait for first calf charge to start and hit p1 (10 damage -> absorbed!)
  tickUntil(g, () => g.h.getLog().some((e) => e.type === 'charge-resolved' && e.targetId === 'p1'), 10000);
  assert.equal(g.h.getSnapshot('p1').you.hp, 100, 'first 10 HP damage absorbed by tattoo-artist');
  const firstDmg = g.h.getLog().find((e) => e.type === 'damage' && e.playerId === 'p1');
  assert.ok(firstDmg, 'damage event logged');
  assert.equal(firstDmg.absorbed, 10);
  assert.equal(firstDmg.amount, 0);

  // Wait for second calf charge to hit p1 (pool depleted -> full 10 damage applied)
  const resolvedBefore = g.h.getLog().filter((e) => e.type === 'charge-resolved' && e.targetId === 'p1').length;
  tickUntil(g, () => g.h.getLog().filter((e) => e.type === 'charge-resolved' && e.targetId === 'p1').length > resolvedBefore, 12000);
  assert.equal(g.h.getSnapshot('p1').you.hp, 90, 'second hit deals full damage after tattoo pool spent');
});

// ---------------------------------------------------------------- breather shop & skipBreather

test('shopBuy enforces BREATHER phase, catalog, bag capacity (base 2 vs Karen 3), coins, and skipBreather is host-only', () => {
  const g = reachBreather1(5, { p1: 'karen' });

  // Shop is open in BREATHER_1
  assert.equal(g.h.getSnapshot('p1').haunt.shop.open, true);

  // Give p1 (Karen, cap 3) 100 coins and p2 (base, cap 2) 100 coins, p3 10 coins
  surgery(g, (cp) => {
    cp.players.find((x) => x.id === 'p1').coins = 100;
    cp.players.find((x) => x.id === 'p2').coins = 100;
    cp.players.find((x) => x.id === 'p3').coins = 10;
  });

  // Invalid item rejected
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'bazooka' }).error.code, 'INVALID_ITEM');

  // Insufficient coins rejected
  assert.equal(send(g, 'p3', 'shopBuy', { itemId: 'brick' }).error.code, 'INSUFFICIENT_COINS');
  assert.equal(g.h.getSnapshot('p3').you.coins, 10);

  // Base player p2 can buy 2 items, 3rd rejected BAG_FULL
  const b1 = send(g, 'p2', 'shopBuy', { itemId: 'brick' });
  assert.equal(b1.ok, true);
  assert.equal(b1.coins, 80);
  assert.equal(b1.item.uses, 2);
  const b2 = send(g, 'p2', 'shopBuy', { itemId: 'medkit' });
  assert.equal(b2.ok, true);
  assert.equal(b2.coins, 55);
  assert.equal(send(g, 'p2', 'shopBuy', { itemId: 'snack' }).error.code, 'BAG_FULL');
  assert.equal(g.h.getSnapshot('p2').you.items.length, 2);

  // Karen p1 can buy 3 items, 4th rejected BAG_FULL
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'brick' }).ok, true);
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'snack' }).ok, true);
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'shield' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').you.coins, 25);
  assert.equal(g.h.getSnapshot('p1').you.items.length, 3);
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'medkit' }).error.code, 'BAG_FULL');

  // Cannot use items during breather
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'shield' }).error.code, 'WRONG_PHASE');

  // Non-host cannot skipBreather
  assert.equal(send(g, 'p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.h.getPhase(), 'BREATHER_1');

  // Host skips breather -> enters R2, shop closes
  const sk = send(g, 'p1', 'skipBreather');
  assert.equal(sk.ok, true);
  assert.equal(sk.phase, 'R2');
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.h.getSnapshot('p1').haunt.shop.open, false);

  // Cannot buy or skipBreather in R2
  assert.equal(send(g, 'p1', 'shopBuy', { itemId: 'brick' }).error.code, 'WRONG_PHASE');
  assert.equal(send(g, 'p1', 'skipBreather').error.code, 'WRONG_PHASE');
});

// ---------------------------------------------------------------- useItem: all 4 items + pre-validation + lethal shield save

test('useItem: brick (2 uses, creature & Minotaur R2/R3), medkit, snack (self/teammate), and shield lethal save', () => {
  const g = reachBreather1(5, { p1: 'karen' });
  surgery(g, (cp) => {
    cp.players.find((x) => x.id === 'p1').coins = 200;
    cp.players.find((x) => x.id === 'p2').coins = 200;
  });

  // p1 buys brick, snack, shield; p2 buys medkit, brick
  const p1Brick = send(g, 'p1', 'shopBuy', { itemId: 'brick' }).item;
  const p1Snack = send(g, 'p1', 'shopBuy', { itemId: 'snack' }).item;
  const p1Shield = send(g, 'p1', 'shopBuy', { itemId: 'shield' }).item;
  const p2Medkit = send(g, 'p2', 'shopBuy', { itemId: 'medkit' }).item;
  assert.equal(send(g, 'p2', 'shopBuy', { itemId: 'brick' }).ok, true);

  // Enter R2
  assert.equal(send(g, 'p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');

  const waveCreatures = g.h.getSnapshot('p1').haunt.creatures.map((c) => c.id);
  const cNear = waveCreatures[0];
  const cFar = waveCreatures[1];

  // Arrange nodes, HP, creature locations
  surgery(g, (cp) => {
    for (const ep of cp.engine.players) ep.nodeId = 'hall';
    cp.engine.players.find((x) => x.id === 'p3').nodeId = 'mouth'; // far teammate
    cp.players.find((x) => x.id === 'p1').hp = 60;
    cp.players.find((x) => x.id === 'p2').hp = 50;
    cp.players.find((x) => x.id === 'p3').hp = 60;
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
    cp.cnodes[cNear] = 'hall'; // 0 hops from p1
    cp.cnodes[cFar] = 'mouth'; // >1 hop from hall
    cp.brain.nodeId = 'hall-fork'; // 1 hop from hall
  });
  isolate(g);

  // 1. Brick: rejects out-of-range creature BEFORE consuming use
  assert.equal(send(g, 'p1', 'useItem', { itemId: p1Brick.instanceId, targetId: cFar }).error.code, 'OUT_OF_RANGE');
  assert.equal(g.h.getSnapshot('p1').you.items.find((i) => i.instanceId === p1Brick.instanceId).uses, 2);

  // Brick hit #1 on cNear (20 dmg kills 20-HP R2 creature), leaves 1 use
  const br1 = send(g, 'p1', 'useItem', { itemId: p1Brick.instanceId, targetId: cNear });
  assert.equal(br1.ok, true);
  assert.equal(br1.remainingUses, 1);
  assert.equal(g.h.getSnapshot('p1').haunt.creatures.find((c) => c.id === cNear).alive, false);

  // Brick rejects already-dead target BEFORE consuming 2nd use
  assert.equal(send(g, 'p1', 'useItem', { itemId: p1Brick.instanceId, targetId: cNear }).error.code, 'TARGET_DEAD');
  assert.equal(g.h.getSnapshot('p1').you.items.find((i) => i.instanceId === p1Brick.instanceId).uses, 1);

  // Brick hit #2 on Minotaur (omitted targetId in R2 within 1 hop) -> 20 dmg, removes brick from bag
  const br2 = send(g, 'p1', 'useItem', { itemId: p1Brick.instanceId });
  assert.equal(br2.ok, true);
  assert.equal(br2.targetId, 'minotaur');
  assert.equal(br2.damage, 20);
  assert.equal(br2.remainingUses, 0);
  assert.equal(g.h.getSnapshot('p1').you.items.some((i) => i.instanceId === p1Brick.instanceId), false);
  assert.ok(g.h.getLog().some((e) => e.type === 'minotaur-hit' && e.playerId === 'p1' && e.amount === 20));

  // 2. Medkit: heals p2 from 50 -> 80, then rejects FULL_HP if another were used at 100
  const mk = send(g, 'p2', 'useItem', { itemId: p2Medkit.instanceId });
  assert.equal(mk.ok, true);
  assert.equal(mk.healed, 30);
  assert.equal(mk.hp, 80);
  assert.equal(g.h.getSnapshot('p2').you.hp, 80);
  assert.equal(g.h.getSnapshot('p2').you.items.some((i) => i.instanceId === p2Medkit.instanceId), false);

  // 3. Snack: rejects WRONG_NODE teammate (p3 at mouth) BEFORE consuming use
  assert.equal(send(g, 'p1', 'useItem', { itemId: p1Snack.instanceId, targetId: 'p3' }).error.code, 'WRONG_NODE');
  assert.equal(g.h.getSnapshot('p1').you.items.some((i) => i.instanceId === p1Snack.instanceId), true);

  // Snack heals same-node teammate p2 from 80 -> 100
  const sn = send(g, 'p1', 'useItem', { itemId: p1Snack.instanceId, targetId: 'p2' });
  assert.equal(sn.ok, true);
  assert.equal(sn.targetId, 'p2');
  assert.equal(sn.healed, 20);
  assert.equal(sn.hp, 100);
  assert.equal(g.h.getSnapshot('p2').you.hp, 100);

  // 4. Shield (Spotter Handshake): rejects WRONG_NODE teammate BEFORE consuming
  assert.equal(send(g, 'p1', 'useItem', { itemId: p1Shield.instanceId, targetId: 'p3' }).error.code, 'WRONG_NODE');
  assert.equal(g.h.getSnapshot('p1').you.items.some((i) => i.instanceId === p1Shield.instanceId), true);

  // Arm shield on p2 at same node
  const sh = send(g, 'p1', 'useItem', { itemId: p1Shield.instanceId, targetId: 'p2' });
  assert.equal(sh.ok, true);
  assert.equal(sh.targetId, 'p2');
  assert.equal(sh.spotterArmed, true);
  assert.equal(g.h.getSnapshot('p2').you.spotterArmed, true);

  // Drop p2 to 10 HP and force a creature charge (10 dmg -> lethal!) on p2 -> Spotter Handshake saves at 10 HP!
  surgery(g, (cp) => {
    cp.players.find((x) => x.id === 'p2').hp = 10;
    cp.engine.players.find((x) => x.id === 'p1').nodeId = 'corner-b';
    cp.engine.players.find((x) => x.id === 'p2').nodeId = 'hall';
    cp.engine.players.find((x) => x.id === 'p3').nodeId = 'corner-b';
    const aliveC = cp.tr.waves[cp.tr.currentWaveIndex].creatureIds.find((id) => cp.tr.creatures.find((c) => c.id === id).status !== 'DEAD');
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'mouth';
    cp.cnodes[aliveC] = 'hall';
    cp.nextCreatureAt = cp.vt + 50;
  });
  isolate(g);

  tickUntil(g, () => g.h.getLog().some((e) => e.type === 'spotter-saved' && e.playerId === 'p2'), 10000);
  const p2AfterSave = g.h.getSnapshot('p2').you;
  assert.equal(p2AfterSave.downed, false, 'Spotter Handshake prevented downing');
  assert.equal(p2AfterSave.hp, 10, 'Spotter Handshake left target at 10 HP');
  assert.equal(p2AfterSave.spotterArmed, false, 'Spotter Handshake consumed after save');

  // Next lethal hit downs p2 normally!
  tickUntil(g, () => g.h.getSnapshot('p2').you.downed === true, 12000);
  assert.equal(g.h.getSnapshot('p2').you.hp, 0);
  assert.equal(g.h.getSnapshot('p2').you.downed, true);
});

test('useItem brick in R3 fells the Minotaur and medkit rejects FULL_HP before consuming', () => {
  const g = makeGame(ROOM, 11, 3);
  runUntil(g, () => g.h.getPhase() === 'R3', 900000);
  assert.equal(g.h.getPhase(), 'R3');

  // Inject two bricks and a medkit onto p1 at full HP, Minotaur at hall-fork (1 hop from hall)
  surgery(g, (cp) => {
    const p1 = cp.players.find((x) => x.id === 'p1');
    p1.hp = 100;
    p1.items = [
      { instanceId: 'item-1', id: 'brick', sourceId: 'D209', name: 'The Brick', uses: 2 },
      { instanceId: 'item-2', id: 'medkit', sourceId: 'D198', name: 'Meal Prep Box', uses: 1 },
    ];
    cp.itemN = 2;
    cp.engine.players.find((x) => x.id === 'p1').nodeId = 'hall';
    cp.brain.nodeId = 'hall-fork';
    cp.brain.state = 'Patrol';
  });
  isolate(g);

  // Medkit rejects FULL_HP without consuming
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'medkit' }).error.code, 'FULL_HP');
  assert.equal(g.h.getSnapshot('p1').you.items.length, 2);

  // 2 bricks (40 dmg) + 10 dmg hitMinotaur = 50 -> fells Minotaur!
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'brick', targetId: 'minotaur' }).ok, true);
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'brick', targetId: 'minotaur' }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.fell.active, false);
  assert.equal(send(g, 'p1', 'hitMinotaur', { amount: 10 }).ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.fell.active, true, 'brick damage contributes to R3 fell window');
});

// ---------------------------------------------------------------- checkpoint / restore parity & backward compat

test('checkpoint and restore preserve coins, professionId, items, itemN, spotterArmed, tattooPool and tolerate legacy checkpoints', () => {
  const g = reachBreather1(5, { p1: 'karen', p2: 'tattoo-artist' });
  surgery(g, (cp) => {
    cp.players.find((x) => x.id === 'p1').coins = 90;
    cp.players.find((x) => x.id === 'p1').spotterArmed = true;
  });
  const bought = send(g, 'p1', 'shopBuy', { itemId: 'brick' });
  assert.equal(bought.ok, true);

  const cp = g.h.checkpoint();
  const h2 = H.createHaunt({ roomId: ROOM, seed: 5, checkpoint: cp });
  assert.deepEqual(h2.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.equal(h2.checkpoint().itemN, cp.itemN);
  assert.equal(h2.checkpoint().players.find((p) => p.id === 'p2').tattooPool, cp.players.find((p) => p.id === 'p2').tattooPool);

  // Next purchase after restore gets a strictly newer unique instanceId
  const bought2 = h2.dispatch('p1', { type: 'shopBuy', commandId: 'after-restore-1', stopGeneration: h2.engine._state.stopGeneration, itemId: 'medkit' }, g.now);
  assert.equal(bought2.ok, true);
  assert.notEqual(bought2.item.instanceId, bought.item.instanceId);

  // Legacy checkpoint lacking new fields restores cleanly with safe defaults
  const legacyCp = JSON.parse(JSON.stringify(cp));
  delete legacyCp.itemN;
  for (const p of legacyCp.players) {
    delete p.coins;
    delete p.professionId;
    delete p.items;
    delete p.spotterArmed;
    delete p.tattooPool;
  }
  const hLegacy = H.createHaunt({ roomId: ROOM, seed: 5, checkpoint: legacyCp });
  const lSnap = hLegacy.getSnapshot('p1');
  assert.equal(lSnap.you.coins, 0);
  assert.equal(lSnap.you.professionId, null);
  assert.deepEqual(lSnap.you.items, []);
  assert.equal(lSnap.you.spotterArmed, false);
});

test('useItem pre-validation edge cases (ALREADY_ARMED, NOT_CONNECTED, PLAYER_DOWNED, brick Minotaur range/phase) & skipBreather BREATHER_2 -> R3', () => {
  const g = makeGame(ROOM, 11, 3);
  runUntil(g, () => g.h.getPhase() === 'BREATHER_2', 900000);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getSnapshot('p1').haunt.shop.open, true);

  // Skip BREATHER_2 -> R3
  assert.equal(send(g, 'p2', 'skipBreather').error.code, 'NOT_HOST');
  const skip2 = send(g, 'p1', 'skipBreather');
  assert.equal(skip2.ok, true);
  assert.equal(skip2.phase, 'R3');
  assert.equal(g.h.getPhase(), 'R3');

  // Inject shield, snack, brick on p1
  surgery(g, (cp) => {
    const p1 = cp.players.find((x) => x.id === 'p1');
    const p2 = cp.players.find((x) => x.id === 'p2');
    const p3 = cp.players.find((x) => x.id === 'p3');
    p1.hp = 70;
    p1.spotterArmed = true;
    p1.items = [
      { instanceId: 'item-1', id: 'shield', sourceId: 'D199', name: 'Spotter Handshake', uses: 1 },
      { instanceId: 'item-2', id: 'snack', sourceId: 'D255', name: 'Snack Pack', uses: 1 },
      { instanceId: 'item-3', id: 'brick', sourceId: 'D209', name: 'The Brick', uses: 2 },
    ];
    p2.downed = true; p2.hp = 0; p2.downedBy = 'test';
    cp.engine.players.find((x) => x.id === 'p2').connected = false;
    p3.hp = 60;
    for (const ep of cp.engine.players) ep.nodeId = 'hall';
    cp.brain.nodeId = 'mouth'; // >1 hop from hall
  });
  isolate(g);
  g.h.setConnected('p3', false, g.now);

  // Shield rejects ALREADY_ARMED (self), PLAYER_DOWNED (p2), NOT_CONNECTED (p3) without consuming
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'shield' }).error.code, 'ALREADY_ARMED');
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'shield', targetId: 'p2' }).error.code, 'PLAYER_DOWNED');
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'shield', targetId: 'p3' }).error.code, 'NOT_CONNECTED');
  assert.equal(g.h.getSnapshot('p1').you.items.some((i) => i.id === 'shield'), true);

  // Snack rejects PLAYER_DOWNED (p2) and NOT_CONNECTED (p3) without consuming, then heals self (70 -> 90)
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'snack', targetId: 'p2' }).error.code, 'PLAYER_DOWNED');
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'snack', targetId: 'p3' }).error.code, 'NOT_CONNECTED');
  const selfSnack = send(g, 'p1', 'useItem', { itemId: 'snack' });
  assert.equal(selfSnack.ok, true);
  assert.equal(selfSnack.targetId, 'p1');
  assert.equal(selfSnack.hp, 90);

  // Brick rejects OUT_OF_RANGE Minotaur without consuming
  assert.equal(send(g, 'p1', 'useItem', { itemId: 'brick', targetId: 'minotaur' }).error.code, 'OUT_OF_RANGE');
  assert.equal(g.h.getSnapshot('p1').you.items.find((i) => i.id === 'brick').uses, 2);
});
