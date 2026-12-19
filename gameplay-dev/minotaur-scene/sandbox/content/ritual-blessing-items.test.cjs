'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./catalog.cjs');
const FullRoster = require('./full-roster.json');
const { layouts } = require('../contract.cjs');
const RB = require('./ritual-blessing-items.cjs');

const EXPECTED_IDS = [
  'D26', 'D38', 'D40', 'D43', 'D44', 'D45', 'D49',
  'D51', 'D53', 'D54', 'D55', 'D57', 'D59', 'D60', 'D64'
];

function createMockRuntime({
  scenarioId = 'H6-02.light-ritual',
  playerCount = 2,
  room = structuredClone(layouts[0]),
  startTime = 1000
} = {}) {
  let now = startTime;
  const players = {};
  for (let i = 1; i <= playerCount; i++) {
    const id = `p${i}`;
    players[id] = {
      id,
      name: id,
      connected: true,
      nodeRole: 'hall',
      roomId: room.roomId,
      classId: 'profession-1',
      professionTier: 1,
      health: 100,
      sanity: 100,
      coins: 0,
      inventory: [],
      movementMode: 'standing',
      effects: {}
    };
  }

  const items = {};
  for (const inst of RB.instanceIds()) {
    const def = RB.ITEMS.get(inst.typeId);
    items[inst.id] = {
      id: inst.id,
      typeId: inst.typeId,
      owner: null,
      nodeRole: 'corner-a',
      uses: def.uses,
      spent: false,
      found: false,
      readyAt: 0,
      worn: false,
      effect: null
    };
  }

  const rt = {
    room,
    now: () => now,
    state: {
      id: 'session-wave4a-1',
      generation: 1,
      phaseId: 'phase-1',
      scenarioId,
      roomId: room.roomId,
      lifecycle: 'RUNNING',
      anchorIds: C.roles.slice(),
      players,
      items,
      monsters: {
        'dev-haunt': {
          id: 'dev-haunt',
          kind: 'normal',
          species: 'minotaur',
          previousNode: 'spine',
          nodeRole: 'mouth',
          nextNode: 'spine',
          targetId: null
        }
      },
      effects: { suppressionUntil: 0, deployed: [], damageWindow: [] },
      objective: { progress: 0, holds: {}, fragments: [], events: [] },
      worldEffects: { statuses: [], wards: [], lights: [], lastKnownNodes: {} },
      statusCleanseItems: { statuses: [] },
      worldEffectsDev: { darkness: false, stimulusSequence: 0, externalStatuses: [] },
      events: []
    },
    event(type, actor, data = {}) {
      this.state.events.push({ at: this.now(), type, actor, ...data });
    },
    applyShareDamage(actorId, kind, amount, cause = 'damage-split') {
      const p = this.state.players[actorId];
      if (!p || amount <= 0) return { reduced: 0 };
      if (kind === 'health') p.health = Math.max(0, p.health - amount);
      else p.sanity = Math.max(0, p.sanity - amount);
      this.event('damage', actorId, { kind, cause, amount, reduced: amount });
      return { reduced: amount };
    }
  };

  function give(actorId, typeId) {
    const itemId = `r2-${typeId.toLowerCase()}-01`;
    const it = rt.state.items[itemId];
    assert.ok(it, `Missing item instance for ${typeId}`);
    if (it.owner && it.owner !== actorId) {
      rt.state.players[it.owner].inventory = rt.state.players[it.owner].inventory.filter(x => x !== itemId);
    }
    it.owner = actorId;
    it.found = true;
    it.nodeRole = rt.state.players[actorId].nodeRole;
    if (!rt.state.players[actorId].inventory.includes(itemId)) {
      rt.state.players[actorId].inventory.push(itemId);
    }
    return itemId;
  }

  return {
    rt,
    give,
    get now() { return now; },
    advance(ms) {
      now += ms;
      return RB.tick(rt);
    }
  };
}

test('module surface, 15 D26..D68 item provenance, and zero catalog overlap', () => {
  const requiredExports = [
    'STORE_KEY', 'DATA', 'ITEMS', 'itemDefinitions', 'instanceIds',
    'ensure', 'reset', 'tick', 'canCross', 'canTarget', 'activeLureAnchor',
    'consumeHealthBlock', 'consumeSanityMitigation', 'useItem', 'pack', 'unpack', 'publicSummary'
  ];
  for (const key of requiredExports) {
    assert.ok(key in RB, `Missing required export ${key}`);
  }

  const ids = RB.DATA.items.map(r => r.id);
  assert.deepEqual(ids, EXPECTED_IDS);
  assert.equal(RB.ITEMS.size, 15);
  assert.equal(RB.itemDefinitions().length, 15);
  assert.equal(RB.instanceIds().length, 15);

  const existingCatalogById = new Map(C.itemTypes.map(t => [t.id, t]));
  const rosterMap = new Map(FullRoster.items.map(r => [r.id, r]));

  for (const row of RB.DATA.items) {
    const num = Number(row.id.slice(1));
    assert.ok(num >= 26 && num <= 68, `${row.id} must be within D26..D68`);
    const isDropped = /DROPPED/i.test(String(row.sourceStatus || row.status || ''));
    const isReservedTruthReveal = ['D44', 'D54'].includes(row.id);
    if (isDropped || isReservedTruthReveal) {
      assert.equal(existingCatalogById.has(row.id), false, `Excluded item ${row.id} must stay excluded from catalog.cjs`);
    } else {
      assert.equal(existingCatalogById.get(row.id)?.ritualBlessingEffect, true, `${row.id} must be wired into catalog.cjs`);
    }
    const sourceEntry = rosterMap.get(row.id);
    assert.ok(sourceEntry && sourceEntry.rules, `${row.id} must have source rules in full-roster.json`);
    assert.equal(row.source.file, sourceEntry.rules.source.file);
    assert.equal(row.source.line, sourceEntry.rules.source.line);
  }
});

test('D26 Attar Perfume masks 1 crossing, leaves 15s sweet trail lure respecting canTarget, expires on tick', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D26');

  assert.equal(RB.isNoiseMasked(h.rt, 'p1'), false);
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.players.p1.sanity, 85);
  assert.equal(RB.isNoiseMasked(h.rt, 'p1'), true);
  assert.equal(RB.activeLureAnchor(h.rt), null);
  assert.equal(RB.publicSummary(h.rt, 'p1').noiseMasked, true);

  // Move triggers scent trail lure and consumes the 1 crossing mask.
  h.rt.state.players.p1.nodeRole = 'hall-fork';
  const moveRes = RB.onMove(h.rt, 'p1', 'hall', 'hall-fork');
  assert.equal(moveRes.masked, true);
  assert.equal(moveRes.trailAnchor, 'hall-fork');
  assert.equal(RB.isNoiseMasked(h.rt, 'p1'), false);
  assert.equal(RB.activeLureAnchor(h.rt), 'hall-fork');
  assert.equal(h.rt.state.monsters['dev-haunt'].nextNode, 'hall-fork');

  // Cooldown enforced, then second use succeeds while canTarget=false blocks redirect.
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /cooling down/);
  h.advance(15000);
  assert.equal(RB.activeLureAnchor(h.rt), null);

  h.advance(5000);
  h.rt.canTarget = () => false;
  h.rt.state.monsters['dev-haunt'].nextNode = 'spine';
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  h.rt.state.players.p1.nodeRole = 'corner-a';
  RB.onMove(h.rt, 'p1', 'hall-fork', 'corner-a');
  assert.equal(h.rt.state.monsters['dev-haunt'].nextNode, 'spine', 'must not redirect when canTarget is false');
  assert.equal(h.rt.state.items[id].spent, true);
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /exhausted/);
});

test('D38 Khanda Emblem cuts fake view/noise, marks 30s safe threshold, reveals changeling in H9-02 privately', () => {
  const h = createMockRuntime({ scenarioId: 'H9-02.fairy-vote' });
  const id = h.give('p1', 'D38');
  h.rt.state.worldEffects.statuses.push(
    { subjectType: 'anchor', subjectId: 'hall', type: 'fake-noise' },
    { subjectType: 'player', subjectId: 'p1', type: 'fake-view' }
  );

  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:spine' }), /Stand at your selected anchor/);
  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:hall' });
  assert.equal(res.falsehoodsCut, 2);
  assert.equal(h.rt.state.worldEffects.statuses.length, 0);
  assert.equal(h.rt.state.objective.changelingRevealed, true);
  assert.equal(RB.blocksFakeView(h.rt, 'p1', 'hall'), true);
  assert.equal(RB.blocksFakeNoise(h.rt, 'hall'), true);
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals.length, 1);
  assert.equal(RB.publicSummary(h.rt, 'p2').reveals.length, 0);

  h.advance(30000);
  assert.equal(RB.blocksFakeNoise(h.rt, 'hall'), false);
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals.length, 0);
});

test('D40 Seva Apron aids teammate (+10 Sanity to helper, clears panic) and arms free-use service assist', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D40');
  h.rt.state.players.p1.sanity = 60;
  h.rt.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'p2', type: 'panic' });

  // Direct teammate aid
  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'player:p2' });
  assert.equal(res.cleared, 1);
  assert.equal(h.rt.state.players.p1.sanity, 70);
  assert.equal(h.rt.state.worldEffects.statuses.length, 0);

  // Cooldown check then arming self service for future teammate helper action
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /cooling down/);
  h.advance(15000);
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(RB.publicSummary(h.rt, 'p1').serviceAssistArmed, true);

  // Consume teammate-scoped service assist first, then self-armed assist
  const firstConsume = RB.consumeServiceHelp(h.rt, 'p1', 'p2');
  assert.equal(firstConsume.freeUse, true);
  const secondConsume = RB.consumeServiceHelp(h.rt, 'p1', 'p2');
  assert.equal(secondConsume.freeUse, true);
  assert.equal(secondConsume.sanityGain, 10);
  assert.equal(h.rt.state.players.p1.sanity, 80);

  // Third use exhausts item
  h.advance(15000);
  h.rt.state.players.p2.nodeRole = 'spine';
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'player:p2' }), /at your anchor/);
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.items[id].uses, 0);
  assert.equal(h.rt.state.items[id].spent, true);
});

test('D43 Coffee Cup Blessing clears sluggish-hands, restores +10 Sanity, and grants 30s wake multiplier', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D43');
  h.rt.state.players.p1.sanity = 55;
  h.rt.state.worldEffectsDev.externalStatuses.push({ subjectType: 'player', subjectId: 'p1', type: 'sluggish-hands' });

  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(res.cleared, 1);
  assert.equal(h.rt.state.players.p1.sanity, 65);
  assert.equal(h.rt.state.worldEffectsDev.externalStatuses.length, 0);
  assert.equal(RB.durationMultiplier(h.rt, 'p1'), 0.9);

  h.advance(30000);
  assert.equal(RB.durationMultiplier(h.rt, 'p1'), 1);

  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.players.p1.sanity, 75);
  assert.equal(h.rt.state.items[id].spent, true);
});

test('D44 Testimony Mic exposes & clears fake view/noise/garbled message and guards room for 20s', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D44');
  h.rt.state.worldEffects.statuses.push({ subjectType: 'room', subjectId: h.rt.state.roomId, type: 'fake-noise' });
  h.rt.state.statusCleanseItems.statuses.push({ subjectType: 'player', subjectId: 'p1', type: 'garbled-director-message' });

  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /Invalid item target/);
  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'room' });
  assert.equal(res.liesCleared, 2);
  assert.equal(h.rt.state.players.p1.sanity, 85);
  assert.equal(RB.blocksFakeNoise(h.rt, 'hall'), true);
  assert.equal(RB.blocksFakeView(h.rt, 'p2', 'hall'), true);
  assert.equal(RB.blocksGarbledMessage(h.rt, 'p1'), true);
  assert.equal(RB.publicSummary(h.rt, 'p1').truthWardActive, true);

  h.advance(20000);
  assert.equal(RB.blocksFakeNoise(h.rt, 'hall'), false);
  assert.equal(RB.blocksGarbledMessage(h.rt, 'p1'), false);

  h.rt.state.players.p1.sanity = 10;
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'room' }), /Insufficient Sanity/);
});

test('D45 Life Group Notebook reveals safe anchor & hidden item privately with zero secret leak', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D45');
  h.rt.state.objective.watchmanId = 'p2';
  h.rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  h.rt.state.worldEffects.statuses.push({ subjectType: 'anchor', subjectId: 'hall-fork', type: 'curse' });

  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(res.reveal.safeAnchor, 'tribute-door');
  assert.equal(res.reveal.hiddenItemAnchor, 'corner-a');
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals[0].safeAnchor, 'tribute-door');
  assert.equal(RB.publicSummary(h.rt, 'p2').reveals.length, 0);
  assert.equal(RB.publicSummary(h.rt, null).reveals.length, 0);

  const ev = h.rt.state.events.find(e => e.sourceId === 'D45');
  assert.ok(ev);
  assert.equal('safeAnchor' in ev, false);
  assert.equal('hiddenItemAnchor' in ev, false);
  assert.equal('watchmanId' in ev, false);
  assert.equal('reveal' in ev, false);

  h.advance(30000);
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals.length, 0);
  assert.equal(h.rt.state.items[id].spent, true);
});

test('D49 Volunteer Lanyard grants +1 capacity slot for the phase and clears on phase change', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D49');

  assert.equal(RB.capacityBonus(h.rt, 'p1'), 0);
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(RB.capacityBonus(h.rt, 'p1'), 1);
  assert.equal(h.rt.state.items[id].worn, true);
  assert.equal(RB.publicSummary(h.rt, 'p1').capacityBonus, 1);
  assert.equal(h.rt.state.items[id].spent, true);

  h.rt.state.phaseId = 'phase-2';
  h.advance(1000);
  assert.equal(RB.capacityBonus(h.rt, 'p1'), 0);
});

test('D51 Temple Recommend Card unlocks sealed door and clears nodeDenied/doorLocked for the phase', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D51');
  h.rt.state.players.p1.nodeRole = 'tribute-door';
  h.rt.state.objective.nodeDenied = true;
  h.rt.state.objective.doorLocked = true;

  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:hall' }), /Stand at your selected anchor/);
  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:tribute-door' });
  assert.equal(res.unlocked, true);
  assert.equal(res.denialCleared, true);
  assert.equal(h.rt.state.objective.nodeDenied, false);
  assert.equal(h.rt.state.objective.doorLocked, false);
  assert.equal(RB.isDoorUnlocked(h.rt, 'tribute-door'), true);
  assert.deepEqual(RB.publicSummary(h.rt, 'p1').unlockedDoors, ['tribute-door']);

  h.rt.state.phaseId = 'phase-2';
  h.advance(1000);
  assert.equal(RB.isDoorUnlocked(h.rt, 'tribute-door'), false);
});

test('D53 Missionary Name Tag guards face/voice identity for the phase and clears active fake-view', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D53');
  h.rt.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'p1', type: 'fake-view' });

  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.items[id].worn, true);
  assert.equal(h.rt.state.worldEffects.statuses.length, 0);
  assert.equal(RB.isIdentityProtected(h.rt, 'p1'), true);
  assert.equal(RB.blocksFakeView(h.rt, 'p1'), true);
  assert.equal(RB.blocksFakeView(h.rt, 'p2'), false);

  h.rt.state.phaseId = 'phase-2';
  h.advance(1000);
  assert.equal(RB.isIdentityProtected(h.rt, 'p1'), false);
});

test('D54 Family History Chart reveals monster visited anchors & dead clue privately with zero event leak', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D54');
  h.rt.state.players.p2.health = 0;
  h.rt.state.players.p2.nodeRole = 'corner-b';
  h.rt.state.monsters['dev-haunt'].previousNode = 'spine';
  h.rt.state.monsters['dev-haunt'].nodeRole = 'mouth';

  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'room' });
  assert.deepEqual(res.reveal.visitedNodes, ['spine', 'mouth']);
  assert.equal(res.reveal.deadClue, 'fallen-at:corner-b');
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals.length, 1);
  assert.equal(RB.publicSummary(h.rt, 'p2').reveals.length, 0);

  const ev = h.rt.state.events.find(e => e.sourceId === 'D54');
  assert.ok(ev);
  assert.equal('visitedNodes' in ev, false);
  assert.equal('monsterNodes' in ev, false);
  assert.equal('deadClue' in ev, false);
  assert.equal('reveal' in ev, false);

  h.advance(30000);
  assert.equal(RB.publicSummary(h.rt, 'p1').reveals.length, 0);
});

test('D55 Word of Wisdom Tea Token refuses bargain/curse sanity hit once, preserves charge on darkness, and breaks signed bargain', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D55');

  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.players.p1.sanity, 100);
  assert.equal(RB.publicSummary(h.rt, 'p1').offerRefusalArmed, true);

  // Non-bargain cause preserves charge.
  assert.equal(RB.consumeSanityMitigation(h.rt, 'p1', 20, 'darkness'), null);
  assert.equal(RB.publicSummary(h.rt, 'p1').offerRefusalArmed, true);

  // Bargain hit mitigated to 0 and charge consumed.
  const hit1 = RB.consumeSanityMitigation(h.rt, 'p1', 25, 'bargain');
  assert.deepEqual(hit1, { mitigated: true, reduced: 0, sourceId: 'D55', reason: 'offer-refused' });
  assert.equal(RB.consumeSanityMitigation(h.rt, 'p1', 25, 'bargain'), null);

  // Immediate bargain refusal in H5-01.demon-banish
  const h2 = createMockRuntime({ scenarioId: 'H5-01.demon-banish' });
  h2.rt.state.objective.signedBy = ['p1', 'p2'];
  const id2 = h2.give('p1', 'D55');
  const res2 = RB.useItem(h2.rt, { actorId: 'p1', itemId: id2, target: 'self' });
  assert.equal(res2.refusedImmediate, true);
  assert.deepEqual(h2.rt.state.objective.signedBy, ['p2']);
});

test('D57 Pioneer Handcart Wheel pushes group through blocked anchor, creates 10s whole-house lure, and repels strictly read-only to C.roles', () => {
  const h = createMockRuntime({ playerCount: 3 });
  const id = h.give('p1', 'D57');
  h.rt.state.players.p1.nodeRole = 'hall';
  h.rt.state.players.p2.nodeRole = 'hall';
  h.rt.state.players.p3.nodeRole = 'corner-b'; // elsewhere, not dragged
  h.rt.state.objective.nodeDenied = true;

  // Reject non-adjacent anchor cleanly
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:mouth' }), /adjacent anchor/);

  // Monster at hall-fork with warded tribute-door and non-anchor previousNode
  const m = h.rt.state.monsters['dev-haunt'];
  m.nodeRole = 'hall-fork';
  m.previousNode = 'cellar-mouth'; // non-anchor must NEVER be chosen
  h.rt.state.worldEffects.wards.push({ sourceId: 'D238', anchorId: 'tribute-door', entriesRemaining: 1, expiresAt: h.now + 30000 });

  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:hall-fork' });
  assert.equal(h.rt.state.players.p1.nodeRole, 'hall-fork');
  assert.equal(h.rt.state.players.p2.nodeRole, 'hall-fork');
  assert.equal(h.rt.state.players.p3.nodeRole, 'corner-b');
  assert.equal(h.rt.state.objective.nodeDenied, false);
  assert.deepEqual(res.draggedIds.sort(), ['p1', 'p2']);

  // Verify repel respected C.roles and did NOT enter warded tribute-door or consume D238 ward!
  assert.ok(C.roles.includes(m.nodeRole), `Monster repelled to invalid non-anchor ${m.nodeRole}`);
  assert.notEqual(m.nodeRole, 'tribute-door', 'Repel must skip warded tribute-door');
  assert.equal(h.rt.state.worldEffects.wards.length, 1, 'One-entry D238 ward must remain unconsumed (read-only check)');
  assert.equal(h.rt.state.worldEffects.wards[0].entriesRemaining, 1);

  // 10s whole-house noise lure
  assert.equal(RB.activeLureAnchor(h.rt), 'hall-fork');
  h.advance(10000);
  assert.equal(RB.activeLureAnchor(h.rt), null);
});

test('D59 Relief Society Basket revives downed teammate (+30 Health) or calms panicked teammate (+20 Sanity)', () => {
  // Health revive path on downed teammate
  const h1 = createMockRuntime();
  const id1 = h1.give('p1', 'D59');
  h1.rt.state.players.p2.health = 0;
  assert.throws(() => RB.useItem(h1.rt, { actorId: 'p1', itemId: id1, target: 'player:p2:sanity' }), /downed teammate/);
  const r1 = RB.useItem(h1.rt, { actorId: 'p1', itemId: id1, target: 'player:p2:health' });
  assert.equal(r1.mode, 'health');
  assert.equal(h1.rt.state.players.p2.health, 30);
  assert.equal(h1.rt.state.players.p1.sanity, 90);

  // Sanity calm path on panicked teammate (auto-mode)
  const h2 = createMockRuntime();
  const id2 = h2.give('p1', 'D59');
  h2.rt.state.players.p2.sanity = 50;
  h2.rt.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'p2', type: 'panic' });
  const r2 = RB.useItem(h2.rt, { actorId: 'p1', itemId: id2, target: 'player:p2' });
  assert.equal(r2.mode, 'sanity');
  assert.equal(r2.panicCleared, 1);
  assert.equal(h2.rt.state.players.p2.sanity, 70);
  assert.equal(h2.rt.state.worldEffects.statuses.length, 0);
});

test('D60 Deseret Honey Jar heals +20 Health and +10 Sanity with 20s cooldown and 2 uses', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D60');
  h.rt.state.players.p1.health = 50;
  h.rt.state.players.p1.sanity = 60;

  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.players.p1.health, 70);
  assert.equal(h.rt.state.players.p1.sanity, 70);
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /cooling down/);

  h.advance(20000);
  RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' });
  assert.equal(h.rt.state.players.p1.health, 90);
  assert.equal(h.rt.state.players.p1.sanity, 80);
  assert.equal(h.rt.state.items[id].spent, true);
});

test('D64 Challah Bread requires >=2 living players in room and heals everyone +10 Health / +10 Sanity', () => {
  const h = createMockRuntime({ playerCount: 3 });
  const id = h.give('p1', 'D64');
  h.rt.state.players.p1.health = 70; h.rt.state.players.p1.sanity = 70;
  h.rt.state.players.p2.health = 60; h.rt.state.players.p2.sanity = 50;
  h.rt.state.players.p3.health = 0;  h.rt.state.players.p3.sanity = 40; // downed excluded

  // Solo failure rolls back cleanly
  h.rt.state.players.p2.connected = false;
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor-group' }), /at least two living players/);
  assert.equal(h.rt.state.items[id].uses, 1);
  assert.equal(h.rt.state.events.length, 0);

  // Reconnect p2 and share Challah Bread
  h.rt.state.players.p2.connected = true;
  const res = RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor-group' });
  assert.deepEqual(res.recipients.sort(), ['p1', 'p2']);
  assert.equal(h.rt.state.players.p1.health, 80);
  assert.equal(h.rt.state.players.p1.sanity, 80);
  assert.equal(h.rt.state.players.p2.health, 70);
  assert.equal(h.rt.state.players.p2.sanity, 60);
  assert.equal(h.rt.state.players.p3.health, 0);
  assert.equal(h.rt.state.items[id].spent, true);
});

test('pure rollback on mid-execution error restores state and splices rt.state.events exactly', () => {
  const h = createMockRuntime();
  const id = h.give('p1', 'D57');
  h.rt.event('existing-before', 'p1', { ok: true });
  const beforeLen = h.rt.state.events.length;
  const beforePlayers = JSON.stringify(h.rt.state.players);
  const beforeItem = JSON.stringify(h.rt.state.items[id]);
  const beforeMonsters = JSON.stringify(h.rt.state.monsters);

  const realEvent = h.rt.event.bind(h.rt);
  h.rt.event = (type, actor, data) => {
    realEvent(type, actor, data);
    throw new Error('Injected sink failure');
  };

  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'anchor:hall-fork' }), /Injected sink failure/);
  assert.equal(h.rt.state.events.length, beforeLen, 'events must splice back to oldEventsLen');
  assert.equal(JSON.stringify(h.rt.state.players), beforePlayers);
  assert.equal(JSON.stringify(h.rt.state.items[id]), beforeItem);
  assert.equal(JSON.stringify(h.rt.state.monsters), beforeMonsters);
  assert.equal(Object.hasOwn(h.rt.state, RB.STORE_KEY), false);
});

test('pack/unpack round-trip, suppressConsequences, and deep invalid checkpoint rejection', () => {
  const h = createMockRuntime();
  const attar = h.give('p1', 'D26');
  const lanyard = h.give('p1', 'D49');
  const notebook = h.give('p1', 'D45');
  const tea = h.give('p1', 'D55');

  RB.useItem(h.rt, { actorId: 'p1', itemId: attar, target: 'self' });
  RB.useItem(h.rt, { actorId: 'p1', itemId: lanyard, target: 'self' });
  RB.useItem(h.rt, { actorId: 'p1', itemId: notebook, target: 'self' });
  RB.useItem(h.rt, { actorId: 'p1', itemId: tea, target: 'self' });

  const packed = RB.pack(h.rt);
  assert.doesNotThrow(() => RB.validateState(packed));

  // Round-trip into a fresh runtime at the same time
  const h2 = createMockRuntime({ startTime: h.now });
  RB.unpack(h2.rt, packed);
  assert.equal(RB.isNoiseMasked(h2.rt, 'p1'), true);
  assert.equal(RB.capacityBonus(h2.rt, 'p1'), 1);
  assert.equal(RB.publicSummary(h2.rt, 'p1').reveals.length, 1);
  assert.equal(RB.publicSummary(h2.rt, 'p1').offerRefusalArmed, true);

  // Unpack after timed effects expire with suppressConsequences=true emits zero events
  const h3 = createMockRuntime({ startTime: h.now + 40000 });
  const eventsBefore = h3.rt.state.events.length;
  RB.unpack(h3.rt, packed, { suppressConsequences: true });
  assert.equal(h3.rt.state.events.length, eventsBefore);
  assert.equal(RB.isNoiseMasked(h3.rt, 'p1'), false);
  assert.equal(RB.publicSummary(h3.rt, 'p1').reveals.length, 0);
  assert.equal(RB.capacityBonus(h3.rt, 'p1'), 1); // phase-scoped still active

  // Deep invalid checkpoint rejection (and preserves existing store on failure)
  const snapshotBeforeReject = JSON.stringify(h2.rt.state[RB.STORE_KEY]);
  const badCases = [
    null,
    [],
    'bad',
    { ...packed, extraKey: [] },
    { ...packed, lures: 'not-an-array' },
    { ...packed, lures: [null] },
    { ...packed, lures: [{ anchorId: 'yard', roomId: h.rt.state.roomId, phaseId: 'phase-1', expiresAt: 5000, sourceId: 'D26' }] },
    { ...packed, noiseMasks: [{ actorId: 'p1', remainingCrossings: 1, expiresAt: Number.POSITIVE_INFINITY, trailDurationMs: 15000, sourceId: 'D26' }] },
    { ...packed, noiseMasks: [{ actorId: 'p1', remainingCrossings: 1, expiresAt: -1, trailDurationMs: 15000, sourceId: 'D26' }] },
    { ...packed, capacityBuffs: [{ actorId: 'p1', bonusSlots: 99, roomId: h.rt.state.roomId, phaseId: 'phase-1', sourceId: 'D49' }] },
    { ...packed, wakeBuffs: [{ actorId: 'p1', expiresAt: 5000, durationMultiplier: 0, blocksSluggish: true, sourceId: 'D43' }] },
    { ...packed, reveals: [{ viewerId: 'p1', kind: 'bogus', expiresAt: 5000, sourceId: 'D45' }] },
    { ...packed, offerRefusals: [{ actorId: 'p1', roomId: h.rt.state.roomId, phaseId: 'phase-1', charges: 1, sourceId: 'D999' }] },
    JSON.parse('{"__proto__":{"polluted":true}}')
  ];
  for (const bad of badCases) {
    assert.throws(() => RB.unpack(h2.rt, bad));
  }
  assert.equal(JSON.stringify(h2.rt.state[RB.STORE_KEY]), snapshotBeforeReject, 'Failed unpack must not mutate existing store');
});

test('health block hook, reset, and non-RUNNING lifecycle safety', () => {
  const h = createMockRuntime();
  assert.equal(RB.consumeHealthBlock(h.rt, 'p1', 20), null);
  RB.ensure(h.rt).healthShields.push({ actorId: 'p1', sourceId: 'D55' });
  assert.deepEqual(RB.consumeHealthBlock(h.rt, 'p1', 20), { blocked: true, reduced: 0, sourceId: 'D55' });
  assert.equal(RB.consumeHealthBlock(h.rt, 'p1', 20), null);

  RB.reset(h.rt);
  assert.equal(h.rt.state[RB.STORE_KEY].healthShields.length, 0);

  h.rt.state.lifecycle = 'STOPPED';
  const id = h.give('p1', 'D60');
  assert.throws(() => RB.useItem(h.rt, { actorId: 'p1', itemId: id, target: 'self' }), /not running/);
  assert.equal(RB.tick(h.rt), 0);
  assert.equal(RB.activeLureAnchor(h.rt), null);
  assert.equal(RB.capacityBonus(h.rt, 'p1'), 0);
  assert.equal(RB.publicSummary(h.rt, 'p1').lureAnchor, null);
});
