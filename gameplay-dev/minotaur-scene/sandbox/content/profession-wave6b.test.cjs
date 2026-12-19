'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Registry = require('./profession-registry.cjs');
const { layouts } = require('../contract.cjs');
const Wave6b = require('./profession-wave6b.cjs');

const EXPECTED_IDS = [
  'profession-79', 'profession-80', 'profession-81', 'profession-83', 'profession-84',
  'profession-85', 'profession-86', 'profession-87', 'profession-88', 'profession-89',
  'profession-92', 'profession-96',
  'profession-101', 'profession-102', 'profession-103', 'profession-104', 'profession-105'
];

function rig(count = 3, room = layouts[0]) {
  let now = 10000;
  let serial = 0;
  const rt = new ContentRuntime({
    room: structuredClone(room),
    layout: S.fixture(room),
    now: () => now,
    id: () => `w6b-${++serial}`
  });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const setClass = (id, classId, tier = 1) => {
    rt.state.players[id].classId = classId;
    rt.state.players[id].professionTier = tier;
  };
  return {
    rt,
    ids,
    setClass,
    get now() { return now; },
    advance(ms) {
      now += ms;
      return Wave6b.tick(rt);
    }
  };
}

test('Wave 6C catalog metadata: 17 source-grounded professions, canonical alignment, zero Math.random/Date.now', () => {
  assert.equal(Wave6b.STORE_KEY, 'professionWave6b');
  assert.equal(Wave6b.DATA.professions.length, 17);
  assert.equal(Wave6b.PROFESSIONS.size, 17);
  assert.deepEqual([...Wave6b.PROFESSION_IDS], EXPECTED_IDS);
  assert.equal(Wave6b.PROFESSIONS.has('profession-91'), false, 'Faith Leader stays in its dedicated module');
  assert.equal(Wave6b.activateAbility, Wave6b.executeAbility);
  assert.ok(Object.isFrozen(Wave6b.DATA));
  assert.ok(Object.isFrozen(Wave6b.PROFESSION_IDS));
  assert.ok(Object.isFrozen(Wave6b.PRIVATE_EVENT_TYPES));

  const src = fs.readFileSync(path.join(__dirname, 'profession-wave6b.cjs'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false, 'Must never call Math.random()');
  assert.equal(/Date\.now\s*\(/.test(src), false, 'Must never call Date.now()');

  const fullRoster = JSON.parse(fs.readFileSync(path.join(__dirname, 'full-roster.json'), 'utf8'));
  const rosterById = new Map(fullRoster.professions.map(p => [p.id, p]));
  const Wave4 = require('./profession-wave4.cjs');
  const Wave5 = require('./profession-wave5.cjs');

  const entries = Wave6b.catalogEntries();
  assert.equal(entries.length, 17);

  for (const entry of entries) {
    assert.ok(!Wave4.PROFESSIONS.has(entry.id), `${entry.id} must not overlap Wave 4`);
    assert.ok(!Wave5.PROFESSIONS.has(entry.id), `${entry.id} must not overlap Wave 5`);
    assert.equal(entry.wave6bProfession, true);
    assert.equal(entry.wave6b, true);
    assert.deepEqual(entry.availableTiers, [1, 2, 3]);
    assert.equal(entry.tiers.length, 3);
    assert.equal(entry.id, `profession-${entry.sourceId}`);

    const canonical = Registry.professions.find(p => p.id === entry.id);
    const fr = rosterById.get(entry.id);
    assert.ok(canonical, `Canonical registry entry missing for ${entry.id}`);
    assert.ok(fr, `full-roster.json entry missing for ${entry.id}`);
    assert.equal(entry.name, canonical.name);
    assert.equal(entry.name, fr.name);

    const def = Wave6b.PROFESSIONS.get(entry.id);
    if (entry.sourceId <= 100) {
      assert.equal(def.source.sha256, canonical.source.sha256);
      for (let i = 0; i < 3; i++) {
        const t = entry.tiers[i];
        assert.equal(t.tier, i + 1);
        assert.equal(t.effectName, canonical.tiers[i].effectName);
        assert.equal(t.sourceText, canonical.tiers[i].sourceText);
        assert.equal(t.sourceText, fr.tiers[i].effect);
        assert.ok(Number.isSafeInteger(t.sourceLine) && t.sourceLine > 0);
        assert.ok(t.status === 'implemented' || t.status === 'PENDING_DEPENDENCY');
        assert.ok(Array.isArray(t.requires));
        if (t.status === 'PENDING_DEPENDENCY') {
          assert.ok(t.requires.length > 0, `${entry.id} T${t.tier} PENDING_DEPENDENCY must list requires[]`);
        }
      }
    } else {
      assert.equal(entry.proposedExpansion, true);
      assert.equal(fr.scope, 'expansion');
      for (let i = 0; i < 3; i++) {
        const t = entry.tiers[i];
        assert.equal(t.tier, i + 1);
        assert.equal(t.effectName, canonical.tiers[i].name);
        assert.equal(t.status, 'PENDING_DEPENDENCY');
        assert.ok(Array.isArray(t.requires) && t.requires.length > 0);
      }
    }
  }
});

test('profession-79 Photographer: T1-T3 10s/20s/30s real/fake Capture, T2+ room +10 Sanity, T3 Proof credit, and room locality', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p1.sanity = 60;
  rt.state.players.p2.sanity = 50;
  rt.state.players.p3.sanity = 50;
  rt.state.monsters['dev-haunt'].nodeRole = 'mouth';
  rt.state.monsters['mirage-1'] = { id: 'mirage-1', kind: 'illusion', fake: true, nodeRole: 'hall', nextNode: 'hall', targetId: null };

  // T1: locality enforced (mouth rejected), 10s verdict, no room sanity, no proof
  f.setClass('p1', 'profession-79', 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /in frame/);
  const c1 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:mirage-1');
  assert.equal(c1.real, false);
  assert.equal(c1.durationMs, 10000);
  assert.equal(c1.roomSanity, 0);
  assert.equal(c1.proofCredit, 0);
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(Wave6b.getActiveCaptureVerdicts(rt, 'p1').length, 1);
  f.advance(10000);
  assert.equal(Wave6b.getActiveCaptureVerdicts(rt, 'p1').length, 0);

  // T2: 20s verdict + room gains +10 Sanity (p3 in spine untouched)
  f.setClass('p1', 'profession-79', 2);
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  const c2 = Wave6b.onCapture(rt, 'p1', { monsterId: 'dev-haunt' });
  assert.equal(c2.real, true);
  assert.equal(c2.durationMs, 20000);
  assert.equal(c2.roomSanity, 10);
  assert.equal(rt.state.players.p1.sanity, 70);
  assert.equal(rt.state.players.p2.sanity, 60);
  assert.equal(rt.state.players.p3.sanity, 50);
  assert.equal(Wave6b.getCaptureProofCount(rt, 'p1'), 0);

  // T3: 30s verdict + room +10 Sanity + 1 Proof credit
  f.setClass('p1', 'profession-79', 3);
  const c3 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(c3.durationMs, 30000);
  assert.equal(c3.proofCredit, 1);
  assert.equal(c3.proofCount, 1);
  assert.equal(c3.proofConsumerStatus, 'PENDING_DEPENDENCY');
  assert.equal(Wave6b.getCaptureProofCount(rt, 'p1'), 1);
  assert.equal(rt.state.players.p1.sanity, 80);
  assert.equal(rt.state.players.p2.sanity, 70);
});

test('profession-80 Filmmaker: T1 3-room shot list, T2 10s patrol preview, T3 haunt win-condition steps', () => {
  const f = rig(3);
  const { rt } = f;
  f.setClass('p1', 'profession-80', 1);
  f.setClass('p2', 'profession-80', 2);
  f.setClass('p3', 'profession-80', 3);

  assert.equal(Wave6b.abilitySpec(rt.state.players.p1), null);
  assert.throws(() => Wave6b.executeAbility(rt, 'p1', {}), /no active ability/);

  Wave6b.onHauntStart(rt, {
    roomAnchors: [
      { room: 'hall', anchors: ['door', 'table'] },
      { room: 'spine', anchors: ['mirror'] },
      { room: 'mouth', anchors: ['vent'] }
    ]
  });
  Wave6b.recordMonsterPatrol(rt, {
    monsterId: 'dev-haunt',
    fromNodeRole: 'mouth',
    nextNodeRole: 'spine',
    inMs: 15000,
    pace: 'running'
  });

  // At 15s away, even T2/T3 do NOT see patrol preview yet (> 10s)
  const b1 = Wave6b.getFilmmakerStoryboard(rt, 'p1');
  const b2Early = Wave6b.getFilmmakerStoryboard(rt, 'p2');
  const b3Early = Wave6b.getFilmmakerStoryboard(rt, 'p3');
  assert.equal(b1.shotList.length, 3);
  assert.deepEqual(b1.patrolPreviews, []);
  assert.equal(b1.winSteps, null);
  assert.deepEqual(b2Early.patrolPreviews, []);
  assert.equal(b2Early.winSteps, null);
  assert.deepEqual(b3Early.patrolPreviews, []);
  assert.ok(Array.isArray(b3Early.winSteps) && b3Early.winSteps.length >= 1);

  // Advance 5s -> now 10s ahead -> T2 & T3 see next patrol node, T1 still does not
  f.advance(5000);
  assert.deepEqual(Wave6b.getFilmmakerStoryboard(rt, 'p1').patrolPreviews, []);
  assert.equal(Wave6b.getFilmmakerStoryboard(rt, 'p2').patrolPreviews.length, 1);
  assert.equal(Wave6b.getFilmmakerStoryboard(rt, 'p2').patrolPreviews[0].nextNodeRole, 'spine');
  assert.equal(Wave6b.getFilmmakerStoryboard(rt, 'p3').patrolPreviews.length, 1);

  // Advance 10s -> patrol elapsed and pruned
  f.advance(10000);
  assert.deepEqual(Wave6b.getFilmmakerStoryboard(rt, 'p2').patrolPreviews, []);
});

test('profession-81 Musician: T1-T3 +10s/+20s/+30s sound instrument duration and T3 room +10 Sanity', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p1.sanity = 60;
  rt.state.players.p2.sanity = 60;
  rt.state.players.p3.sanity = 60;

  // Non-instrument item untouched
  f.setClass('p1', 'profession-81', 1);
  assert.deepEqual(Wave6b.modifySoundInstrumentDurationMs(rt, 'p1', 15000, { typeId: 'D198' }), { baseMs: 15000, bonusMs: 0, totalMs: 15000 });
  // Catalog bell/horn/drum/whistle extended +10s
  assert.deepEqual(Wave6b.modifySoundInstrumentDurationMs(rt, 'p1', 10000, { typeId: 'D09' }), { baseMs: 10000, bonusMs: 10000, totalMs: 20000 });
  const play1 = Wave6b.onSoundInstrumentPlayed(rt, 'p1', { typeId: 'D210', baseDurationMs: 3000 });
  assert.equal(play1.totalMs, 13000);
  assert.equal(play1.roomSanityDelta, 0);
  assert.equal(rt.state.players.p2.sanity, 60);

  // T2: +20s
  f.setClass('p1', 'profession-81', 2);
  assert.equal(Wave6b.modifySoundInstrumentDurationMs(rt, 'p1', 10000, { typeId: 'D68' }).totalMs, 30000);

  // T3: +30s + room gains +10 Sanity (p3 in spine untouched)
  f.setClass('p1', 'profession-81', 3);
  const play3 = Wave6b.onSoundInstrumentPlayed(rt, 'p1', { typeId: 'D92', baseDurationMs: 10000 });
  assert.equal(play3.bonusMs, 30000);
  assert.equal(play3.totalMs, 40000);
  assert.equal(play3.roomSanityDelta, 10);
  assert.deepEqual(play3.healedPlayerIds, ['p1', 'p2']);
  assert.equal(rt.state.players.p1.sanity, 70);
  assert.equal(rt.state.players.p2.sanity, 70);
  assert.equal(rt.state.players.p3.sanity, 60);
});

test('profession-83 Writer: T1-T3 1/2/3 draft fake spots per round and T3 1 true clue per round', () => {
  const f = rig(2);
  const { rt } = f;

  Wave6b.recordDirectorCue(rt, { cueId: 'c1', cueKind: 'view', fake: true, nodeRole: 'hall', text: 'Flickering shadow' });
  Wave6b.recordDirectorCue(rt, { cueId: 'c2', cueKind: 'noise', fake: true, nodeRole: 'spine', text: 'Fake footsteps' });
  Wave6b.recordDirectorCue(rt, { cueId: 'c3', cueKind: 'clue', fake: true, nodeRole: 'mouth', text: 'Red herring note' });
  Wave6b.recordDirectorCue(rt, { cueId: 'c-real', cueKind: 'clue', fake: false, nodeRole: 'spine', text: 'Silver hurts it' });

  // T1: 1/round, trueClue blocked
  f.setClass('p1', 'profession-83', 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'trueClue'), /Tier 3/);
  const s1 = Wave6b.abilityFromCommand(rt, 'p1', 'cue:c1');
  assert.equal(s1.marked, 'draft');
  assert.equal(s1.fake, true);
  assert.equal(s1.uses, 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'cue:c2'), /round/);

  // T2: next round, 2/round
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-83', 2);
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'cue:c2').marked, 'draft');
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'cue:c-real').marked, 'real');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'cue:c3'), /round/);

  // T3: next round, 3/round + 1 true clue/round
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-83', 3);
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'self').cueId, 'c3');
  Wave6b.abilityFromCommand(rt, 'p1', 'cue:c1');
  Wave6b.abilityFromCommand(rt, 'p1', 'cue:c2');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'cue:c3'), /round/);

  const tc = Wave6b.abilityFromCommand(rt, 'p1', 'trueClue');
  assert.equal(tc.clueId, 'c-real');
  assert.equal(tc.clueText, 'Silver hurts it');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'trueClue'), /round/);
});

test('profession-84 Artist: T1 red fake anchors, T2 10s real-item room glow, T3 party gold weak-point mark', () => {
  const f = rig(2);
  const { rt } = f;
  Wave6b.registerFakeAnchor(rt, { anchorId: 'fake-mirror-1', anchorKind: 'mirror', nodeRole: 'spine' });
  const item = Object.values(rt.state.items)[0];
  item.owner = null;
  item.spent = false;
  item.nodeRole = 'hall';

  // T1: red fake anchor outline for Artist only; no glow; no gold weak point
  f.setClass('p1', 'profession-84', 1);
  assert.equal(Wave6b.getVisibleFakeAnchors(rt, 'p1').length, 1);
  assert.equal(Wave6b.getVisibleFakeAnchors(rt, 'p1')[0].outline, 'red');
  assert.deepEqual(Wave6b.getVisibleFakeAnchors(rt, 'p2'), []);
  assert.deepEqual(Wave6b.onRoomEntered(rt, 'p1', 'hall').glowingItemIds, []);
  assert.equal(Wave6b.isMonsterWeakPointMarkedGold(rt, 'dev-haunt'), false);

  // T2: real items glow for 10s when entering a room
  f.setClass('p1', 'profession-84', 2);
  const entered = Wave6b.onRoomEntered(rt, 'p1', 'hall');
  assert.ok(entered.glowingItemIds.includes(item.id));
  assert.equal(entered.expiresAt, f.now + 10000);
  assert.ok(Wave6b.getGlowingItems(rt, 'p1').some(x => x.itemId === item.id));
  assert.deepEqual(Wave6b.getGlowingItems(rt, 'p2'), []);
  f.advance(10000);
  assert.deepEqual(Wave6b.getGlowingItems(rt, 'p1'), []);

  // T3: monster weak point marked in gold for the WHOLE party
  f.setClass('p1', 'profession-84', 3);
  assert.equal(Wave6b.isMonsterWeakPointMarkedGold(rt, 'dev-haunt'), true);
  assert.equal(Wave6b.snapshot(rt, 'p2').partyGoldWeakPoints, true);
});

test('profession-85 Graphic Designer: T1-T3 1/2/3 failed attack/hold rerolls per haunt (same target)', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-85', 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /No failed attack or hold/);
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'att-1', kind: 'attack', targetId: 'dev-haunt' });
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'att-2', kind: 'hold', targetId: 'seal-a' });
  const r1 = Wave6b.abilityFromCommand(rt, 'p1', 'attempt:att-1');
  assert.equal(r1.rerollGranted, true);
  assert.equal(r1.sameTargetRequired, true);
  assert.equal(r1.targetId, 'dev-haunt');
  assert.equal(r1.remainingUses, 0);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'attempt:att-1'), /already been re-rolled/);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'attempt:att-2'), /exhausted/);

  // T2: 2/haunt
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-85', 2);
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'a1', kind: 'attack', targetId: 'dev-haunt' });
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'a2', kind: 'hold', targetId: 'vent' });
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'a3', kind: 'attack', targetId: 'dev-haunt' });
  Wave6b.abilityFromCommand(rt, 'p1', 'self');
  Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);

  // T3: 3/haunt
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-85', 3);
  for (let i = 1; i <= 4; i++) {
    Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: `b${i}`, kind: 'attack', targetId: 'dev-haunt' });
  }
  Wave6b.abilityFromCommand(rt, 'p1', 'self');
  Wave6b.abilityFromCommand(rt, 'p1', 'self');
  const r3 = Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(r3.uses, 3);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);
});

test('profession-86 Comedian: T1-T3 +10/+20/+30 room Sanity after scare and T3 next monster taunt fails', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p1.sanity = 40;
  rt.state.players.p2.sanity = 40;
  rt.state.players.p3.sanity = 40;

  // T1: scare in spine does not trigger Comedian in hall; scare in hall heals hall +10
  f.setClass('p1', 'profession-86', 1);
  assert.equal(Wave6b.onScareInRoom(rt, 'spine').triggered, false);
  const sc1 = Wave6b.onScareInRoom(rt, 'hall', { monsterId: 'dev-haunt' });
  assert.equal(sc1.triggered, true);
  assert.equal(sc1.sanityRecovered, 10);
  assert.equal(rt.state.players.p1.sanity, 50);
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(rt.state.players.p3.sanity, 40);
  assert.equal(Wave6b.consumeMonsterTauntFailure(rt, 'dev-haunt'), false);

  // T2: +20 Sanity
  f.setClass('p1', 'profession-86', 2);
  Wave6b.onScareInRoom(rt, 'hall', { monsterId: 'dev-haunt' });
  assert.equal(rt.state.players.p1.sanity, 70);
  assert.equal(rt.state.players.p2.sanity, 70);
  assert.equal(Wave6b.consumeMonsterTauntFailure(rt, 'dev-haunt'), false);

  // T3: +30 Sanity + next monster taunt fails outright (consumed once)
  f.setClass('p1', 'profession-86', 3);
  const sc3 = Wave6b.onScareInRoom(rt, 'hall', { monsterId: 'dev-haunt' });
  assert.equal(sc3.sanityRecovered, 30);
  assert.equal(sc3.tauntBlockedMonsterId, 'dev-haunt');
  assert.equal(rt.state.players.p1.sanity, 100);
  assert.equal(rt.state.players.p2.sanity, 100);
  assert.equal(Wave6b.consumeMonsterTauntFailure(rt, 'dev-haunt'), true);
  assert.equal(Wave6b.consumeMonsterTauntFailure(rt, 'dev-haunt'), false);
});

test('profession-87 Magician: T1-T3 1/2/3 distant fake noise pings per round redirecting monster', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';

  // T1: cannot ping own current room; 1/round
  f.setClass('p1', 'profession-87', 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'anchor:hall'), /distant node/);
  const m1 = Wave6b.abilityFromCommand(rt, 'p1', 'anchor:corner-b');
  assert.equal(m1.targetNodeRole, 'corner-b');
  assert.equal(m1.monsterRedirected, true);
  assert.equal(rt.state.monsters['dev-haunt'].nextNode, 'corner-b');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'anchor:spine'), /round/);

  // T2: 2/round
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-87', 2);
  Wave6b.abilityFromCommand(rt, 'p1', 'anchor:spine');
  Wave6b.abilityFromCommand(rt, 'p1', 'anchor:mouth');
  assert.equal(rt.state.monsters['dev-haunt'].nextNode, 'mouth');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'anchor:corner-a'), /round/);

  // T3: 3/round
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-87', 3);
  Wave6b.abilityFromCommand(rt, 'p1', 'anchor:corner-a');
  Wave6b.abilityFromCommand(rt, 'p1', 'anchor:corner-b');
  const m3 = Wave6b.abilityFromCommand(rt, 'p1', 'anchor:spine');
  assert.equal(m3.uses, 3);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'anchor:mouth'), /round/);
});

test('profession-88 DJ: T1-T3 -10s/-20s/-30s spell/instrument/catchphrase cooldowns with 10s floor', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-88', 1);
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 30000, { category: 'spell' }), { baseMs: 30000, reductionMs: 10000, totalMs: 20000 });
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 30000, { category: 'weapon' }), { baseMs: 30000, reductionMs: 0, totalMs: 30000 });
  // Already <= 10s stays unchanged (never raised, never lowered below 10s)
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 8000, { category: 'catchphrase' }), { baseMs: 8000, reductionMs: 0, totalMs: 8000 });

  f.setClass('p1', 'profession-88', 2);
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 25000, { typeId: 'D68' }), { baseMs: 25000, reductionMs: 15000, totalMs: 10000 });

  f.setClass('p1', 'profession-88', 3);
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 45000, { category: 'catchphrase' }), { baseMs: 45000, reductionMs: 30000, totalMs: 15000 });
  assert.deepEqual(Wave6b.modifyCooldownMs(rt, 'p1', 30000, { category: 'sound-instrument' }), { baseMs: 30000, reductionMs: 20000, totalMs: 10000 });
});

test('profession-89 Teacher: T1-T3 +10/+20/+30 teammate room Sanity and T3 +10 Health on ritual/proof step', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p1.sanity = 40;
  rt.state.players.p2.sanity = 40;
  rt.state.players.p2.health = 70;
  rt.state.players.p3.sanity = 40;

  // T1: teammate in room gains +10 Sanity; Teacher self & remote p3 untouched
  f.setClass('p1', 'profession-89', 1);
  const r1 = Wave6b.onRitualOrProofStepCompleted(rt, 'p1', { stepKind: 'ritual' });
  assert.deepEqual(r1.affectedPlayerIds, ['p2']);
  assert.equal(rt.state.players.p1.sanity, 40);
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(rt.state.players.p2.health, 70);
  assert.equal(rt.state.players.p3.sanity, 40);

  // T2: +20 Sanity
  f.setClass('p1', 'profession-89', 2);
  Wave6b.onRitualOrProofStepCompleted(rt, 'p1', { stepKind: 'proof' });
  assert.equal(rt.state.players.p2.sanity, 70);
  assert.equal(rt.state.players.p2.health, 70);

  // T3: +30 Sanity and +10 Health
  f.setClass('p1', 'profession-89', 3);
  const r3 = Wave6b.onRitualOrProofStepCompleted(rt, 'p1', { stepKind: 'ritual' });
  assert.equal(r3.sanityDelta, 30);
  assert.equal(r3.healthDelta, 10);
  assert.equal(rt.state.players.p2.sanity, 100);
  assert.equal(rt.state.players.p2.health, 80);
});

test('profession-92 Social Worker: T1-T3 downed teammate in room recovers +10/+20/+30 HP every 10s, T3 wakes with +10 Sanity', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.players.p2.nodeRole = 'hall';
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p2.health = 0;
  rt.state.players.p2.sanity = 40;
  rt.state.players.p3.health = 0;

  // T1: +10 HP every 10s for p2 in hall; p3 in spine untouched
  f.setClass('p1', 'profession-92', 1);
  Wave6b.tick(rt); // registers tracker at now
  assert.equal(rt.state.players.p2.health, 0);
  f.advance(9999);
  assert.equal(rt.state.players.p2.health, 0);
  f.advance(1);
  assert.equal(rt.state.players.p2.health, 10);
  assert.equal(rt.state.players.p3.health, 0);
  assert.equal(Wave6b.getSafetyNetWakeSanity(rt, 'p2'), 0);

  // T2: +20 HP every 10s
  f.setClass('p1', 'profession-92', 2);
  f.advance(10000);
  assert.equal(rt.state.players.p2.health, 30);

  // T3: +30 HP every 10s + wake with +10 Sanity on revive
  f.setClass('p1', 'profession-92', 3);
  f.advance(10000);
  assert.equal(rt.state.players.p2.health, 60);
  assert.equal(Wave6b.getSafetyNetWakeSanity(rt, 'p2'), 10);
  const rev = Wave6b.onTeammateRevived(rt, 'p2');
  assert.equal(rev.wakeSanityBonus, 10);
  assert.equal(rt.state.players.p2.sanity, 50);

  // After revive, subsequent ticks do NOT keep adding Safety Net HP
  f.advance(10000);
  assert.equal(rt.state.players.p2.health, 60);
});

test('profession-96 Gamer: T1-T3 +10%/+20%/+30% dodge chance and T3 first monster attack each haunt misses outright', () => {
  const f = rig(2);
  const { rt } = f;

  f.setClass('p1', 'profession-96', 1);
  assert.deepEqual(Wave6b.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus: 10, total: 25 });
  assert.deepEqual(Wave6b.modifyDodgeChance(rt, 'p1', 0.15, { unit: true }), { base: 0.15, bonus: 0.1, total: 0.25 });
  assert.equal(Wave6b.consumeFirstMonsterAttackMiss(rt, 'p1').missedOutright, false);

  f.setClass('p1', 'profession-96', 2);
  assert.deepEqual(Wave6b.modifyDodgeChance(rt, 'p1', 15), { base: 15, bonus: 20, total: 35 });
  assert.equal(Wave6b.consumeFirstMonsterAttackMiss(rt, 'p1').missedOutright, false);

  f.setClass('p1', 'profession-96', 3);
  assert.deepEqual(Wave6b.modifyDodgeChance(rt, 'p1', 80), { base: 80, bonus: 30, total: 100 });
  assert.equal(Wave6b.consumeFirstMonsterAttackMiss(rt, 'p1').missedOutright, true);
  assert.equal(Wave6b.consumeFirstMonsterAttackMiss(rt, 'p1').missedOutright, false);

  // Resets on next haunt
  Wave6b.reset(rt);
  assert.equal(Wave6b.consumeFirstMonsterAttackMiss(rt, 'p1').missedOutright, true);
});

test('profession-101 Exterminator: T1-T3 1/2/3 Bug Spray clears swarm 10s/20s/30s, room locality, and T3 nest destruction', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.monsters['swarm-1'] = { id: 'swarm-1', kind: 'swarm-weakling', species: 'rat-swarm', nodeRole: 'hall', nextNode: 'hall', targetId: 'p1' };
  Wave6b.registerRoomNest(rt, { nestId: 'nest-hall-1', nodeRole: 'hall' });
  Wave6b.registerRoomNest(rt, { nestId: 'nest-hall-2', nodeRole: 'hall' });

  // T1: rejects remote room; 10s clear; displaces swarm; does NOT destroy nest
  f.setClass('p1', 'profession-101', 1);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'anchor:spine'), /current room/);
  const s1 = Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(s1.durationMs, 10000);
  assert.deepEqual(s1.fledMonsterIds, ['swarm-1']);
  assert.notEqual(rt.state.monsters['swarm-1'].nodeRole, 'hall');
  assert.equal(s1.destroyedNestId, null);
  assert.equal(Wave6b.isSwarmClearedFromRoom(rt, 'hall'), true);
  assert.equal(Wave6b.getActiveNests(rt, 'hall').length, 2);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);
  f.advance(10000);
  assert.equal(Wave6b.isSwarmClearedFromRoom(rt, 'hall'), false);

  // T2: 2/haunt, 20s clear
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-101', 2);
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'self').durationMs, 20000);
  Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);

  // T3: 3/haunt, 30s clear + destroys ONE nest in room (if present; clean clear if none)
  Wave6b.reset(rt);
  Wave6b.registerRoomNest(rt, { nestId: 'nest-a', nodeRole: 'hall' });
  Wave6b.registerRoomNest(rt, { nestId: 'nest-b', nodeRole: 'hall' });
  f.setClass('p1', 'profession-101', 3);
  const s3a = Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(s3a.durationMs, 30000);
  assert.equal(s3a.destroyedNestId, 'nest-a');
  assert.equal(Wave6b.getActiveNests(rt, 'hall').length, 1);
  const s3b = Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(s3b.destroyedNestId, 'nest-b');
  const s3c = Wave6b.abilityFromCommand(rt, 'p1', 'self');
  assert.equal(s3c.destroyedNestId, null); // no nest left, still clean 30s clear
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'self'), /exhausted/);
});

test('profession-102 Lifeguard: T1-T3 1/2/3 Whistle Stop chase retarget 10s/20s/30s and T3 rescued +10 Sanity', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p2.sanity = 60;

  // Rejects when monster is not chasing another teammate
  f.setClass('p1', 'profession-102', 1);
  rt.state.monsters['dev-haunt'].targetId = null;
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /chasing another teammate/);
  rt.state.monsters['dev-haunt'].targetId = 'p1';
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /chasing another teammate/);

  // T1: retargets monster from p2 to p1 for 10s, 0 sanity bonus
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  const w1 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(w1.durationMs, 10000);
  assert.equal(w1.rescuedTeammateId, 'p2');
  assert.equal(w1.rescuedSanityBonus, 0);
  assert.equal(rt.state.monsters['dev-haunt'].targetId, 'p1');
  assert.equal(Wave6b.getForcedMonsterTarget(rt, 'dev-haunt'), 'p1');
  assert.equal(rt.state.players.p2.sanity, 60);
  f.advance(10000);
  assert.equal(Wave6b.getForcedMonsterTarget(rt, 'dev-haunt'), null);

  // T2: 2/haunt, 20s
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-102', 2);
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt').durationMs, 20000);
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /exhausted/);

  // T3: 3/haunt, 30s + rescued teammate +10 Sanity
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-102', 3);
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  const w3 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(w3.durationMs, 30000);
  assert.equal(w3.rescuedSanityBonus, 10);
  assert.equal(rt.state.players.p2.sanity, 70);
});

test('profession-103 Zookeeper: T1-T3 1/2/3 supporting monster Enclosure 10s/20s/30s, door locality, T3 silence', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p1.nodeRole = 'hall';
  rt.state.monsters['imp-1'] = { id: 'imp-1', kind: 'supporting', species: 'imp', nodeRole: 'mouth', nextNode: 'spine', targetId: null };

  f.setClass('p1', 'profession-103', 1);
  // Rejects main boss monster
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /supporting/);
  // Rejects remote room (mouth is not adjacent to hall)
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1'), /adjacent/);

  // Adjacent doorway (hall-fork) succeeds
  rt.state.monsters['imp-1'].nodeRole = 'hall-fork';
  const e1 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1');
  assert.equal(e1.durationMs, 10000);
  assert.equal(e1.silenced, false);
  assert.equal(Wave6b.isSupportingMonsterContained(rt, 'imp-1'), true);
  assert.equal(Wave6b.canMonsterLeaveNode(rt, 'imp-1', 'hall-fork', 'spine'), false);
  assert.equal(Wave6b.isMonsterSilenced(rt, 'imp-1'), false);
  f.advance(10000);
  assert.equal(Wave6b.isSupportingMonsterContained(rt, 'imp-1'), false);
  assert.equal(Wave6b.canMonsterLeaveNode(rt, 'imp-1', 'hall-fork', 'spine'), true);

  // T2: 2/haunt, 20s, not silenced
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-103', 2);
  assert.equal(Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1').durationMs, 20000);
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1'), /exhausted/);

  // T3: 3/haunt, 30s + silenced
  Wave6b.reset(rt);
  f.setClass('p1', 'profession-103', 3);
  const e3 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:imp-1');
  assert.equal(e3.durationMs, 30000);
  assert.equal(e3.silenced, true);
  assert.equal(Wave6b.isMonsterSilenced(rt, 'imp-1'), true);
  f.advance(30000);
  assert.equal(Wave6b.isMonsterSilenced(rt, 'imp-1'), false);
});

test('profession-104 Park Ranger: T1-T3 1/2/3 next-room predictions per round, T2 pace, T3 10s early warning', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].nodeRole = 'mouth';
  rt.state.monsters['dev-haunt'].nextNode = 'spine';
  Wave6b.recordMonsterPatrol(rt, {
    monsterId: 'dev-haunt',
    fromNodeRole: 'mouth',
    nextNodeRole: 'spine',
    inMs: 8000,
    pace: 'running'
  });

  // T1: 1/round, no pace, no early warning
  f.setClass('p1', 'profession-104', 1);
  const t1 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(t1.predictedNextNode, 'spine');
  assert.equal(t1.pace, null);
  assert.equal(t1.warningSeconds, null);
  assert.deepEqual(Wave6b.getTrailEarlyWarnings(rt, 'p1'), []);
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /round/);

  // T2: 2/round + pace, no early warning
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-104', 2);
  const t2 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(t2.pace, 'running');
  assert.equal(t2.warningSeconds, null);
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /round/);

  // T3: 3/round + pace + 10s early warning
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-104', 3);
  const t3 = Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.equal(t3.pace, 'running');
  assert.equal(t3.warningSeconds, 10);
  const warnings = Wave6b.getTrailEarlyWarnings(rt, 'p1');
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].nextNodeRole, 'spine');
  assert.equal(warnings[0].pace, 'running');
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');
  assert.throws(() => Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt'), /round/);
});

test('profession-105 Pawn Shop Owner: T1-T3 +10/+20/+30 between-round pawn bonus, no in-round merchant access, T3 spent item pawn', () => {
  const f = rig(2);
  const { rt } = f;
  const item = Object.values(rt.state.items)[0];
  item.owner = 'p1';
  item.spent = true;

  f.setClass('p1', 'profession-105', 1);
  assert.equal(Wave6b.abilitySpec(rt.state.players.p1), null);
  assert.equal(Wave6b.hasInRoundMerchantAccess(rt, 'p1'), false);
  assert.deepEqual(Wave6b.modifyPawnSaleCoins(rt, 'p1', 20), { total: 30, bonus: 10, inRoundAccess: false });
  assert.equal(Wave6b.modifyPawnSaleCoins(rt, 'p1', 20, { inRound: true }).bonus, 0);
  assert.throws(() => Wave6b.pawnSpentItem(rt, 'p1', item.id), /Tier 3/);

  f.setClass('p1', 'profession-105', 2);
  assert.deepEqual(Wave6b.modifyPawnSaleCoins(rt, 'p1', 20), { total: 40, bonus: 20, inRoundAccess: false });

  f.setClass('p1', 'profession-105', 3);
  assert.deepEqual(Wave6b.modifyPawnSaleCoins(rt, 'p1', 20), { total: 50, bonus: 30, inRoundAccess: false });
  assert.throws(() => Wave6b.pawnSpentItem(rt, 'p1', item.id, { inRound: true }), /during a round/);
  const pawned = Wave6b.pawnSpentItem(rt, 'p1', item.id);
  assert.equal(pawned.coins, 10);
  assert.equal(pawned.status, 'PENDING_DEPENDENCY');
  assert.throws(() => Wave6b.pawnSpentItem(rt, 'p1', item.id), /already used/);
});

test('Strict per-viewer snapshot redaction and event redaction never leak private Wave 6C intel', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  rt.state.monsters['dev-haunt'].nextNode = 'hall-fork';
  const item = Object.values(rt.state.items)[0];
  item.owner = null;
  item.spent = false;
  item.nodeRole = 'hall';

  // Generate private intel across Photographer, Filmmaker, Writer, Artist, Graphic Designer, Park Ranger for p1
  f.setClass('p1', 'profession-79', 3);
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');

  f.setClass('p1', 'profession-80', 3);
  Wave6b.onHauntStart(rt);
  Wave6b.recordMonsterPatrol(rt, { monsterId: 'dev-haunt', fromNodeRole: 'hall', nextNodeRole: 'hall-fork', inMs: 8000, pace: 'running' });

  f.setClass('p1', 'profession-83', 3);
  Wave6b.recordDirectorCue(rt, { cueId: 'fake-1', cueKind: 'noise', fake: true, nodeRole: 'spine', text: 'Phantom bang' });
  Wave6b.abilityFromCommand(rt, 'p1', 'cue:fake-1');
  Wave6b.abilityFromCommand(rt, 'p1', 'trueClue');

  f.setClass('p1', 'profession-84', 3);
  Wave6b.registerFakeAnchor(rt, { anchorId: 'fake-door-1', anchorKind: 'door', nodeRole: 'hall' });
  Wave6b.onRoomEntered(rt, 'p1', 'hall');

  f.setClass('p1', 'profession-85', 3);
  Wave6b.recordFailedAttempt(rt, 'p1', { attemptId: 'f1', kind: 'attack', targetId: 'dev-haunt' });

  f.setClass('p1', 'profession-104', 3);
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');

  // p1 sees its own private intel & warnings
  const p1View = Wave6b.snapshot(rt, 'p1');
  assert.ok(p1View.captureVerdicts.length >= 1);
  assert.equal(p1View.captureProofCount, 1);
  assert.equal(p1View.failedAttempts.length, 1);
  assert.equal(p1View.trailEarlyWarnings.length, 1);
  assert.ok(p1View.privateIntel.length >= 4);

  // p2 and null NEVER see p1's private data
  for (const viewerId of ['p2', null]) {
    const other = Wave6b.snapshot(rt, viewerId);
    assert.deepEqual(other.captureVerdicts, []);
    assert.equal(other.captureProofCount, 0);
    assert.equal(other.storyboard, null);
    assert.deepEqual(other.fakeAnchorOutlines, []);
    assert.deepEqual(other.glowingItems, []);
    assert.deepEqual(other.failedAttempts, []);
    assert.deepEqual(other.trailEarlyWarnings, []);
    assert.deepEqual(other.privateIntel, []);
  }

  // Every private event type is recognized by isPrivateEvent and redacted for non-actors
  for (const type of Wave6b.PRIVATE_EVENT_TYPES) {
    const evt = rt.state.events.find(e => e.type === type);
    assert.ok(evt, `Expected emitted event of type ${type}`);
    assert.equal(Wave6b.isPrivateEvent(evt), true);
    assert.equal(Wave6b.redactEvent(evt, 'p1'), evt);
    assert.equal(Wave6b.redactEvent(evt, 'p2'), null);
    assert.equal(Wave6b.redactEvent(evt, null), null);
  }

  // Public events are not redacted
  f.setClass('p2', 'profession-87', 1);
  Wave6b.abilityFromCommand(rt, 'p2', 'anchor:spine');
  const pubEvent = rt.state.events.find(e => e.type === 'wave6b-magician-misdirection');
  assert.equal(Wave6b.isPrivateEvent(pubEvent), false);
  assert.equal(Wave6b.redactEvent(pubEvent, 'p1'), pubEvent);
});

test('activateAbility / executeAbility performs full atomic in-place rollback preserving all object references', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p2.sanity = 50;
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  f.setClass('p1', 'profession-102', 3);

  const playersRef = rt.state.players;
  const monstersRef = rt.state.monsters;
  const itemsRef = rt.state.items;
  const eventsRef = rt.state.events;
  const eventsBefore = rt.state.events.slice();
  assert.equal(Object.hasOwn(rt.state, Wave6b.STORE_KEY), false);

  assert.throws(() => Wave6b.executeAbility(rt, 'p1', {
    monsterId: 'dev-haunt',
    onCommitted() { throw new Error('Simulated Wave 6C commit failure'); }
  }), /Simulated Wave 6C commit failure/);

  assert.equal(Object.hasOwn(rt.state, Wave6b.STORE_KEY), false);
  assert.equal(rt.state.players, playersRef, 'rt.state.players reference must never be swapped');
  assert.equal(rt.state.monsters, monstersRef, 'rt.state.monsters reference must never be swapped');
  assert.equal(rt.state.items, itemsRef, 'rt.state.items reference must never be swapped');
  assert.equal(rt.state.events, eventsRef, 'rt.state.events reference must never be swapped');
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(rt.state.monsters['dev-haunt'].targetId, 'p2');
  assert.deepEqual(rt.state.events, eventsBefore);

  // Subsequent valid call succeeds with full uses intact
  const ok = Wave6b.executeAbility(rt, 'p1', { monsterId: 'dev-haunt' });
  assert.equal(ok.uses, 1);
  assert.equal(rt.state.players.p2.sanity, 60);
  assert.equal(rt.state.monsters['dev-haunt'].targetId, 'p1');
});

test('pack/unpack round-trip, suppressConsequences, and deep checkpoint validation including ghost-actor/ghost-monster rejection', () => {
  const f1 = rig(3);
  const { rt } = f1;
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  rt.state.monsters['dev-haunt'].targetId = 'p2';
  rt.state.monsters['imp-1'] = { id: 'imp-1', kind: 'supporting', species: 'imp', nodeRole: 'hall-fork', nextNode: 'spine', targetId: null };

  f1.setClass('p1', 'profession-79', 3);
  Wave6b.abilityFromCommand(rt, 'p1', 'monster:dev-haunt');

  f1.setClass('p2', 'profession-103', 3);
  Wave6b.abilityFromCommand(rt, 'p2', 'monster:imp-1');

  f1.setClass('p3', 'profession-102', 3);
  Wave6b.abilityFromCommand(rt, 'p3', 'monster:dev-haunt');

  f1.setClass('p1', 'profession-80', 3);
  Wave6b.onHauntStart(rt);
  Wave6b.recordMonsterPatrol(rt, { monsterId: 'dev-haunt', fromNodeRole: 'hall', nextNodeRole: 'hall-fork', inMs: 8000, pace: 'running' });

  f1.setClass('p1', 'profession-83', 3);
  Wave6b.recordDirectorCue(rt, { cueId: 'cue-1', cueKind: 'clue', fake: true, nodeRole: 'hall', text: 'Fake note' });
  Wave6b.abilityFromCommand(rt, 'p1', 'cue:cue-1');

  Wave6b.registerRoomNest(rt, { nestId: 'nest-1', nodeRole: 'hall' });
  f1.setClass('p1', 'profession-101', 3);
  Wave6b.abilityFromCommand(rt, 'p1', 'self');

  const packed = Wave6b.pack(rt);
  assert.equal(Wave6b.validateState(packed), true);
  assert.equal(Wave6b.validateState(packed, rt), true);

  // Round-trip into fresh runtime
  const f2 = rig(3);
  Wave6b.unpack(f2.rt, packed);
  assert.equal(Wave6b.isSupportingMonsterContained(f2.rt, 'imp-1'), true);
  assert.equal(Wave6b.isMonsterSilenced(f2.rt, 'imp-1'), true);
  assert.equal(Wave6b.getForcedMonsterTarget(f2.rt, 'dev-haunt'), 'p3');
  assert.equal(Wave6b.isSwarmClearedFromRoom(f2.rt, 'hall'), true);
  assert.deepEqual(Wave6b.pack(f2.rt), packed);

  // suppressConsequences: true prunes expired entries without emitting events
  const f3 = rig(3);
  f3.advance(60000);
  const eventsBefore = f3.rt.state.events.length;
  Wave6b.unpack(f3.rt, packed, { suppressConsequences: true });
  assert.equal(Wave6b.isSupportingMonsterContained(f3.rt, 'imp-1'), false);
  assert.equal(Wave6b.isSwarmClearedFromRoom(f3.rt, 'hall'), false);
  assert.equal(f3.rt.state.events.length, eventsBefore);

  // suppressConsequences: false emits unpack and expiry events
  const f4 = rig(3);
  f4.advance(60000);
  Wave6b.unpack(f4.rt, packed, { suppressConsequences: false });
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave6b-state-unpacked'));
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave6b-zookeeper-enclosure-expired'));
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave6b-exterminator-bug-spray-expired'));
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave6b-lifeguard-whistle-expired'));

  // Reject malformed / non-plain / prototype-polluted / out-of-bounds checkpoints without mutating state
  const snapshotBefore = Wave6b.pack(f2.rt);
  class FakeStore {}
  const badCases = [
    null,
    undefined,
    'bad',
    [],
    new Date(),
    new Map(),
    new FakeStore(),
    Object.assign(structuredClone(packed), { extraKey: 1 }),
    Object.assign(structuredClone(packed), { version: 2 }),
    JSON.parse('{"__proto__":{"polluted":true}}'),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:bugSpray'] = -1; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:bugSpray'] = 101; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:bugSpray'] = NaN; return x; })(),
    (() => { const x = structuredClone(packed); x.enclosures[0].tier = 2; x.enclosures[0].silenced = true; return x; })(),
    (() => { const x = structuredClone(packed); x.captureVerdicts[0].tier = 1; x.captureVerdicts[0].proofCredit = 1; return x; })(),
    (() => { const x = structuredClone(packed); x.storyboards.p1.tier = 2; return x; })(),
    (() => { const x = structuredClone(packed); x.swarmClears[0].nodeRole = 'fake-attic'; return x; })(),
    (() => { const x = structuredClone(packed); x.privateIntel.push({ viewerId: 'p1', kind: 'invented', at: 100, summary: 'x', data: {} }); return x; })()
  ];

  for (const bad of badCases) {
    assert.throws(() => Wave6b.unpack(f2.rt, bad), Error);
  }
  assert.deepEqual(Wave6b.pack(f2.rt), snapshotBefore);

  // Ghost-actor and ghost-monster rejection when ctx is provided
  const ghostCases = [
    (() => { const x = structuredClone(packed); x.usesByHaunt['ghost:bugSpray'] = 1; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByRound[`${rt.state.id}:round-1:ghost:plotTwist`] = 1; return x; })(),
    (() => { const x = structuredClone(packed); x.captureProofCredits.ghost = 1; return x; })(),
    (() => { const x = structuredClone(packed); x.captureVerdicts[0].viewerId = 'ghost'; return x; })(),
    (() => { const x = structuredClone(packed); x.captureVerdicts[0].monsterId = 'ghost-monster'; return x; })(),
    (() => { const x = structuredClone(packed); x.enclosures[0].actorId = 'ghost'; return x; })(),
    (() => { const x = structuredClone(packed); x.enclosures[0].monsterId = 'ghost-monster'; return x; })(),
    (() => { const x = structuredClone(packed); x.whistleRetargets[0].rescuedTeammateId = 'ghost'; return x; })(),
    (() => { const x = structuredClone(packed); x.directorCues[0].spottedBy.push('ghost'); return x; })(),
    (() => { const x = structuredClone(packed); x.privateIntel[0].viewerId = 'ghost'; return x; })()
  ];

  for (const ghost of ghostCases) {
    assert.throws(() => Wave6b.validateState(ghost, rt), /Unknown/);
  }
});
