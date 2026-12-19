'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Registry = require('./profession-registry.cjs');
const { layouts } = require('../contract.cjs');
const Wave4 = require('./profession-wave4.cjs');

function rig(count = 3, room = layouts[0]) {
  let now = 10000;
  let serial = 0;
  const rt = new ContentRuntime({
    room: structuredClone(room),
    layout: S.fixture(room),
    now: () => now,
    id: () => `w4-${++serial}`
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
      return Wave4.tick(rt);
    }
  };
}

test('Wave 4C catalog metadata: 12 new source-grounded professions with zero overlap against catalog.cjs', () => {
  assert.equal(Wave4.STORE_KEY, 'professionWave4');
  assert.equal(Wave4.DATA.professions.length, 12);
  assert.equal(Wave4.PROFESSIONS.size, 12);

  const catalogById = new Map(C.professions.map(p => [p.id, p]));
  const forbidden = new Set(['profession-76', 'profession-79', 'profession-86', 'profession-91', 'profession-36', 'profession-61']);
  const entries = Wave4.catalogEntries();
  assert.equal(entries.length, 12);
  assert.equal(C.professions.length, 103);

  for (const entry of entries) {
    assert.equal(catalogById.get(entry.id)?.wave4Profession, true, `${entry.id} must be wired into catalog.cjs as wave4Profession`);
    assert.deepEqual(catalogById.get(entry.id)?.availableTiers, [1, 2, 3]);
    assert.ok(!forbidden.has(entry.id), `${entry.id} must not overlap partial/blocked professions`);
    assert.equal(typeof entry.sourceId, 'number');
    assert.equal(entry.id, `profession-${entry.sourceId}`);
    assert.deepEqual(entry.availableTiers, [1, 2, 3]);
    assert.equal(entry.tiers.length, 3);
    assert.equal(entry.wave4, true);

    const canonical = Registry.professions.find(p => p.id === entry.id);
    assert.ok(canonical, `Canonical registry entry missing for ${entry.id}`);
    assert.equal(entry.name, canonical.name);
    const waveDef = Wave4.PROFESSIONS.get(entry.id);
    assert.equal(waveDef.source.sha256, canonical.source.sha256);

    for (let i = 0; i < 3; i++) {
      assert.equal(entry.tiers[i].tier, i + 1);
      assert.equal(entry.tiers[i].sourceText, canonical.tiers[i].sourceText);
      assert.ok(Number.isSafeInteger(entry.tiers[i].sourceLine) && entry.tiers[i].sourceLine > 0);
    }
  }
});

test('profession-12 Foster Parent: T1-T3 revive sanity, carrying hold penalty removal, T3 remote stand-up', () => {
  const f = rig(3);
  const { rt } = f;
  f.setClass('p1', 'profession-12', 1);

  // T1: +10 revive sanity, carrying penalty NOT removed, remoteStandUp blocked
  assert.deepEqual(Wave4.modifyHealAmount(rt, 'p1', 50), {
    health: 50, sanity: 10, healthBonus: 0, sanityBonus: 10, downImmunityMs: 0
  });
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'carrying'), 3000);
  rt.state.players.p2.health = 0;
  rt.state.players.p2.sanity = 0;
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { targetId: 'p2' }), /Tier 3/);
  const r1 = Wave4.activateAbility(rt, 'p1', { action: 'revive', targetId: 'p2' });
  assert.equal(r1.health, 50);
  assert.equal(rt.state.players.p2.sanity, 10);

  // T2: +20 revive sanity, carrying penalty removed (3000 / 1.5 = 2000)
  f.setClass('p1', 'profession-12', 2);
  assert.equal(Wave4.modifyHealAmount(rt, 'p1', 50).sanity, 20);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'carrying'), 2000);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, { kind: 'channel', carrying: true }), 2000);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { targetId: 'p2' }), /Tier 3/);

  // T3: +30 revive sanity, remote stand-up within 10m once per haunt
  f.setClass('p1', 'profession-12', 3);
  assert.equal(Wave4.modifyHealAmount(rt, 'p1', 50).sanity, 30);
  rt.state.players.p2.health = 0;
  rt.state.players.p2.nodeRole = 'hall-fork'; // adjacent to hall
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { targetId: 'p2', distanceMeters: 15 }), /10m/);
  const stood = Wave4.activateAbility(rt, 'p1', { targetId: 'p2', distanceMeters: 8 });
  assert.equal(stood.action, 'remoteStandUp');
  assert.equal(rt.state.players.p2.health, 30);
  rt.state.players.p3.health = 0;
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { targetId: 'p3', distanceMeters: 5 }), /exhausted/);
});

test('profession-18 Mailman: T1-T3 visited-room hold speedup and T3 house-event penalty immunity', () => {
  const f = rig(2);
  const { rt } = f;
  f.setClass('p1', 'profession-18', 1);
  rt.state.effects.houseEventChannelPenaltyMs = 1000;

  // Unvisited room: unchanged
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'channel'), 3000);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 4000, 'house-event'), 4000);

  // First arrival item pickup does NOT mark room revisited before departure
  const disc = Wave4.onItemDiscovered(rt, 'p1', Object.keys(rt.state.items)[0]);
  assert.equal(disc.coinsAwarded, 0);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'channel'), 3000);

  // Record visited room upon departure (afterMove calls markVisitedNode on fromNodeRole)
  Wave4.markVisitedNode(rt, 'p1', rt.state.players.p1.nodeRole);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'channel'), 2700);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 4000, 'house-event'), 3600);

  // T2: 20% faster in visited room, still affected by house-event penalty
  f.setClass('p1', 'profession-18', 2);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'channel'), 2400);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 4000, 'house-event'), 3200);

  // T3: 30% faster in visited room AND ignores 1000ms house-event penalty: (4000 - 1000) * 0.7 = 2100
  f.setClass('p1', 'profession-18', 3);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000, 'channel'), 2100);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 4000, 'house-event'), 2100);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 4500, { kind: 'house-event', houseEventPenaltyMs: 1500 }), 2100);

  // Pure passive: activateAbility rejected
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /no active ability/);
});

test('profession-35 Welder: T1-T3 door seal uses, duration scaling, T3 room lighting, and tick expiry', () => {
  const f = rig(2);
  const { rt } = f;

  // T1: 1 use, 10s, no room light
  f.setClass('p1', 'profession-35', 1);
  const s1 = Wave4.activateAbility(rt, 'p1', { doorId: 'door-hall' });
  assert.equal(s1.durationMs, 10000);
  assert.equal(s1.lightsRoom, false);
  assert.equal(Wave4.isDoorSealed(rt, 'hall'), true);
  assert.equal(Wave4.isRoomLitByWeld(rt, 'hall'), false);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { doorId: 'door-hall' }), /already sealed/);
  f.advance(10000);
  assert.equal(Wave4.isDoorSealed(rt, 'hall'), false);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { doorId: 'door-hall' }), /exhausted/);

  // T2: 2 uses, 20s each
  Wave4.reset(rt);
  f.setClass('p1', 'profession-35', 2);
  const s2a = Wave4.activateAbility(rt, 'p1', { doorId: 'd1' });
  assert.equal(s2a.durationMs, 20000);
  f.advance(20000);
  const s2b = Wave4.activateAbility(rt, 'p1', { doorId: 'd2' });
  assert.equal(s2b.uses, 2);
  f.advance(20000);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { doorId: 'd3' }), /exhausted/);

  // T3: 3 uses, 30s each, spark flash lights room for duration
  Wave4.reset(rt);
  f.setClass('p1', 'profession-35', 3);
  const s3 = Wave4.activateAbility(rt, 'p1', { doorId: 'd-lit' });
  assert.equal(s3.durationMs, 30000);
  assert.equal(s3.lightsRoom, true);
  assert.equal(Wave4.isRoomLitByWeld(rt, 'hall'), true);
  f.advance(29999);
  assert.equal(Wave4.isRoomLitByWeld(rt, 'hall'), true);
  f.advance(1);
  assert.equal(Wave4.isRoomLitByWeld(rt, 'hall'), false);
});

test('profession-40 Truck Driver: T1-T3 silent radio per-round limits and T3 teammate Sanity recovery', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p2.nodeRole = 'mouth';
  rt.state.players.p2.sanity = 60;
  rt.state.players.p3.nodeRole = 'spine';
  rt.state.players.p3.sanity = 95;

  // T1: 1/round, no noise ping, no sanity grant
  f.setClass('p1', 'profession-40', 1);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { message: '   ' }), /non-empty/);
  const r1 = Wave4.activateAbility(rt, 'p1', { message: 'Monster in hall' });
  assert.equal(r1.noisePing, false);
  assert.equal(r1.sanityGranted, 0);
  assert.equal(rt.state.players.p2.sanity, 60);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { message: 'Second call' }), /round/);

  // New round resets per-round limit; T2 allows 2/round
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-40', 2);
  Wave4.activateAbility(rt, 'p1', { message: 'Call 1' });
  Wave4.activateAbility(rt, 'p1', { message: 'Call 2' });
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { message: 'Call 3' }), /round/);

  // New round; T3 allows 3/round and gives +10 Sanity to all living connected teammates (capped at 100)
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-40', 3);
  const r3 = Wave4.activateAbility(rt, 'p1', { message: 'Breaker breaker' });
  assert.equal(r3.sanityGranted, 10);
  assert.equal(rt.state.players.p2.sanity, 70);
  assert.equal(rt.state.players.p3.sanity, 100);
  Wave4.activateAbility(rt, 'p1', { message: 'Second' });
  Wave4.activateAbility(rt, 'p1', { message: 'Third' });
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { message: 'Fourth' }), /round/);
});

test('profession-42 Pilot: T1-T3 revive Health bonus and T3 10s down-immunity enforcement', () => {
  const f = rig(2);
  const { rt } = f;

  // T1: 60 HP
  f.setClass('p1', 'profession-42', 1);
  rt.state.players.p2.health = 0;
  assert.equal(Wave4.modifyHealAmount(rt, 'p1', 50).health, 60);
  Wave4.activateAbility(rt, 'p1', { targetId: 'p2' });
  assert.equal(rt.state.players.p2.health, 60);
  assert.equal(Wave4.mitigateHealthDamage(rt, 'p2', 80).downPrevented, false);

  // T2: 70 HP
  f.setClass('p1', 'profession-42', 2);
  rt.state.players.p2.health = 0;
  Wave4.activateAbility(rt, 'p1', { targetId: 'p2' });
  assert.equal(rt.state.players.p2.health, 70);

  // T3: 80 HP + 10s down immunity
  f.setClass('p1', 'profession-42', 3);
  rt.state.players.p2.health = 0;
  const rev = Wave4.activateAbility(rt, 'p1', { targetId: 'p2' });
  assert.equal(rt.state.players.p2.health, 80);
  assert.equal(rev.downImmunityUntil, f.now + 10000);

  // Lethal hit during 10s window leaves p2 at 1 HP (cannot be downed)
  const hit = Wave4.mitigateHealthDamage(rt, 'p2', 120);
  assert.equal(hit.downPrevented, true);
  assert.equal(hit.reduced, 79);
  assert.equal(rt.state.players.p2.health - hit.reduced, 1);

  // After 10s expires, lethal hit is no longer prevented
  f.advance(10000);
  const after = Wave4.mitigateHealthDamage(rt, 'p2', 120);
  assert.equal(after.downPrevented, false);
  assert.equal(after.reduced, 120);
});

test('profession-51 Therapist: T1-T3 per-round breather room Sanity and T3 panic calming', () => {
  const f = rig(3);
  const { rt } = f;
  rt.state.players.p1.sanity = 40;
  rt.state.players.p2.sanity = 40;
  rt.state.players.p3.nodeRole = 'mouth'; // different room
  rt.state.players.p3.sanity = 40;

  // T1: +10 to room only, once per round
  f.setClass('p1', 'profession-51', 1);
  Wave4.activateAbility(rt, 'p1', {});
  assert.equal(rt.state.players.p1.sanity, 50);
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(rt.state.players.p3.sanity, 40);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /round/);

  // T2: +20 in next round
  rt.state.roundKey = `${rt.state.id}:round-2`;
  f.setClass('p1', 'profession-51', 2);
  Wave4.activateAbility(rt, 'p1', {});
  assert.equal(rt.state.players.p1.sanity, 70);
  assert.equal(rt.state.players.p2.sanity, 70);

  // T3: +30 to non-panicked room members + calm 1 panicked (0 Sanity) player to 20 Sanity
  rt.state.roundKey = `${rt.state.id}:round-3`;
  f.setClass('p1', 'profession-51', 3);
  rt.state.players.p1.sanity = 50;
  rt.state.players.p2.sanity = 0;
  const r3 = Wave4.activateAbility(rt, 'p1', {});
  assert.equal(r3.calmedPlayerId, 'p2');
  assert.equal(rt.state.players.p2.sanity, 20);
  assert.equal(rt.state.players.p1.sanity, 80);
});

test('profession-58 Lab Technician: T1-T3 trap/curse-grab Health & Sanity mitigation and T3 trap disarm', () => {
  const f = rig(2);
  const { rt } = f;

  // T1: -10 trap/curse-grab damage; non-trap untouched
  f.setClass('p1', 'profession-58', 1);
  assert.equal(Wave4.mitigateHealthDamage(rt, 'p1', 25, { cause: 'trap' }).reduced, 15);
  assert.equal(Wave4.mitigateSanityDamage(rt, 'p1', 25, { cause: 'curse-grab' }).reduced, 15);
  assert.equal(Wave4.mitigateHealthDamage(rt, 'p1', 25, { cause: 'monster' }).reduced, 25);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { trapId: 't1', heldMs: 10000 }), /Tier 3/);

  // T2: -20 trap/curse-grab damage (floored at 0)
  f.setClass('p1', 'profession-58', 2);
  assert.equal(Wave4.mitigateHealthDamage(rt, 'p1', 15, { cause: 'trap' }).reduced, 0);
  assert.equal(Wave4.mitigateSanityDamage(rt, 'p1', 30, { cause: 'curse-grab' }).reduced, 10);

  // T3: -20 damage + disarm 1 trap per haunt (requires 10s hold)
  f.setClass('p1', 'profession-58', 3);
  assert.equal(Wave4.mitigateHealthDamage(rt, 'p1', 30, { cause: 'trap' }).reduced, 10);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { trapId: 't1', heldMs: 9000 }), /10s/);
  const disarmed = Wave4.activateAbility(rt, 'p1', { trapId: 't1', heldMs: 10000 });
  assert.equal(disarmed.trapId, 't1');
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { trapId: 't2', heldMs: 10000 }), /exhausted/);
});

test('profession-60 Judge: T1-T3 gavel stun uses, room/hold checks, and T3 post-stun monster displacement', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].nodeRole = 'mouth';

  // T1: 1/haunt, must be in same room, 2s hold enforced, no displacement on end
  f.setClass('p1', 'profession-60', 1);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 }), /in your room/);
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  rt.state.monsters['dev-haunt'].targetId = 'p1';
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 1500 }), /2s/);
  Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 });
  assert.equal(Wave4.isMonsterStunned(rt, 'dev-haunt'), true);
  assert.equal(rt.state.monsters['dev-haunt'].targetId, null);
  f.advance(10000);
  assert.equal(Wave4.isMonsterStunned(rt, 'dev-haunt'), false);
  assert.equal(rt.state.monsters['dev-haunt'].nodeRole, 'hall'); // no displacement at T1
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 }), /exhausted/);

  // T2: 2/haunt
  Wave4.reset(rt);
  f.setClass('p1', 'profession-60', 2);
  Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 });
  f.advance(10000);
  Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 });
  f.advance(10000);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 }), /exhausted/);

  // T3: 3/haunt + monster displaced 1 node away when stun ends
  Wave4.reset(rt);
  f.setClass('p1', 'profession-60', 3);
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 });
  assert.equal(Wave4.isMonsterStunned(rt, 'dev-haunt'), true);
  f.advance(10000);
  assert.equal(Wave4.isMonsterStunned(rt, 'dev-haunt'), false);
  assert.notEqual(rt.state.monsters['dev-haunt'].nodeRole, 'hall');
  assert.equal(rt.state.monsters['dev-haunt'].previousNode, 'hall');
  assert.ok(rt.state.events.some(e => e.type === 'wave4-judge-stun-displaced'));
});

test('profession-77 Podcaster: T1-T3 whisper/taunt mitigation, T2 whisper-end Sanity, T3 10s monster reveal', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].nodeRole = 'spine';

  // T1: -10 whisper/taunt sanity damage; other causes untouched
  f.setClass('p1', 'profession-77', 1);
  assert.equal(Wave4.mitigateSanityDamage(rt, 'p1', 25, { cause: 'whisper' }).reduced, 15);
  assert.equal(Wave4.mitigateSanityDamage(rt, 'p1', 25, { cause: 'taunt' }).reduced, 15);
  assert.equal(Wave4.mitigateSanityDamage(rt, 'p1', 25, { cause: 'darkness' }).reduced, 25);

  // T2: -20 whisper/taunt damage + +10 Sanity when whisper ends
  f.setClass('p1', 'profession-77', 2);
  rt.state.players.p1.sanity = 60;
  const r2 = Wave4.mitigateSanityDamage(rt, 'p1', 25, { cause: 'whisper', whisperEnded: true });
  assert.equal(r2.reduced, 5);
  assert.equal(r2.sanityRestored, 10);
  assert.equal(rt.state.players.p1.sanity, 70);

  // T3: 0 whisper/taunt damage + 10s monster current node reveal
  f.setClass('p1', 'profession-77', 3);
  const r3 = Wave4.mitigateSanityDamage(rt, 'p1', 40, { cause: 'whisper', monsterId: 'dev-haunt' });
  assert.equal(r3.reduced, 0);
  assert.equal(r3.revealedNode.nodeRole, 'spine');
  assert.equal(Wave4.snapshot(rt, 'p1').revealedMonsters.length, 1);
  f.advance(10000);
  assert.equal(Wave4.snapshot(rt, 'p1').revealedMonsters.length, 0);

  // Pure passive: activateAbility rejected
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /no active ability/);
});

test('profession-82 Actor: T1-T3 ignore durations, T2 uninterruptible, T3 30% hold speedup & monster redirect', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.players.p2.nodeRole = 'corner-b';
  rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  rt.state.monsters['dev-haunt'].targetId = 'p1';

  // T1: 1/haunt, 10s ignore, not uninterruptible, no hold speedup
  f.setClass('p1', 'profession-82', 1);
  Wave4.activateAbility(rt, 'p1', {});
  assert.equal(rt.state.monsters['dev-haunt'].targetId, null);
  assert.equal(Wave4.isActorIgnored(rt, 'p1').uninterruptible, false);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000), 3000);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /exhausted/);
  f.advance(10000);
  assert.equal(Wave4.isActorIgnored(rt, 'p1'), null);

  // T2: 20s ignore + uninterruptible
  Wave4.reset(rt);
  f.setClass('p1', 'profession-82', 2);
  Wave4.activateAbility(rt, 'p1', {});
  assert.equal(Wave4.isActorIgnored(rt, 'p1').uninterruptible, true);
  f.advance(19999);
  assert.ok(Wave4.isActorIgnored(rt, 'p1'));
  f.advance(1);
  assert.equal(Wave4.isActorIgnored(rt, 'p1'), null);

  // T3: 30s ignore + 30% faster channels (0.7x) + redirects monster to p2's node
  Wave4.reset(rt);
  f.setClass('p1', 'profession-82', 3);
  const a3 = Wave4.activateAbility(rt, 'p1', { monsterId: 'dev-haunt' });
  assert.equal(a3.redirectedToNode, 'corner-b');
  assert.equal(rt.state.monsters['dev-haunt'].nextNode, 'corner-b');
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000), 2100);
  f.advance(30000);
  assert.equal(Wave4.modifyHoldDurationMs(rt, 'p1', 3000), 3000);
});

test('profession-93 Soldier / Veteran: T1-T3 barricade ward duration bonus and T3 first-breaker retaliation', () => {
  const f = rig(2);
  const { rt } = f;
  rt.state.monsters['dev-haunt'].health = 50;

  // T1: +10s
  f.setClass('p1', 'profession-93', 1);
  assert.equal(Wave4.modifyWardDurationMs(rt, 'p1', 20000), 30000);
  const b1 = Wave4.activateAbility(rt, 'p1', { wardId: 'bar-1', baseDurationMs: 20000 });
  assert.equal(b1.durationMs, 30000);
  assert.equal(Wave4.onBarricadeBroken(rt, 'bar-1', 'dev-haunt').retaliationDamage, 0);
  assert.equal(rt.state.monsters['dev-haunt'].health, 50);

  // T2: +20s
  f.setClass('p1', 'profession-93', 2);
  assert.equal(Wave4.modifyWardDurationMs(rt, 'p1', 20000), 40000);

  // T3: +30s + first monster breaking it takes 10 damage
  f.setClass('p1', 'profession-93', 3);
  assert.equal(Wave4.modifyWardDurationMs(rt, 'p1', 20000), 50000);
  const b3 = Wave4.activateAbility(rt, 'p1', { wardId: 'bar-3', baseDurationMs: 20000 });
  assert.equal(b3.durationMs, 50000);
  const brk = Wave4.onBarricadeBroken(rt, 'bar-3', 'dev-haunt');
  assert.equal(brk.triggered, true);
  assert.equal(brk.retaliationDamage, 10);
  assert.equal(rt.state.monsters['dev-haunt'].health, 40);
  // Breaking again does nothing
  assert.equal(Wave4.onBarricadeBroken(rt, 'bar-3', 'dev-haunt').triggered, false);
});

test('profession-98 Unemployed: T1-T3 searched-room coins and T3 per-haunt extra item spawn', () => {
  const f = rig(2);
  const { rt } = f;
  const items = Object.values(rt.state.items);
  const hallItems = items.filter(i => i.nodeRole === 'hall');
  const otherItem = items.find(i => i.nodeRole !== 'hall');
  assert.ok(hallItems.length >= 1 && otherItem);

  // T1: +10 coins once per room searched
  f.setClass('p1', 'profession-98', 1);
  const d1 = Wave4.onItemDiscovered(rt, 'p1', hallItems[0].id);
  assert.equal(d1.coinsAwarded, 10);
  assert.equal(rt.state.players.p1.coins, 10);
  // Same room again -> 0 coins
  const d1Repeat = Wave4.onItemDiscovered(rt, 'p1', hallItems[0].id);
  assert.equal(d1Repeat.coinsAwarded, 0);
  assert.equal(rt.state.players.p1.coins, 10);

  // T2: +20 coins on new room
  f.setClass('p1', 'profession-98', 2);
  const d2 = Wave4.onItemDiscovered(rt, 'p1', otherItem.id);
  assert.equal(d2.coinsAwarded, 20);
  assert.equal(rt.state.players.p1.coins, 30);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /Tier 3/);

  // T3: +30 coins on third distinct room + 1 extra item spawn per haunt (without breaking catalog item count)
  const thirdItem = items.find(i => i.nodeRole !== 'hall' && i.nodeRole !== otherItem.nodeRole);
  assert.ok(thirdItem);
  f.setClass('p1', 'profession-98', 3);
  const d3 = Wave4.onItemDiscovered(rt, 'p1', thirdItem.id);
  assert.equal(d3.coinsAwarded, 30);
  assert.equal(rt.state.players.p1.coins, 60);

  const itemCountBefore = Object.keys(rt.state.items).length;
  const spawned = Wave4.activateAbility(rt, 'p1', {});
  assert.equal(spawned.action, 'scavengeExtraItem');
  assert.equal(Object.keys(rt.state.items).length, itemCountBefore);
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {}), /exhausted/);
});

test('activateAbility performs full transactional rollback including in-place oldEvents splice on failure', () => {
  const f = rig(2);
  const { rt } = f;
  f.setClass('p1', 'profession-40', 3);
  rt.state.players.p2.sanity = 50;

  const eventsRef = rt.state.events;
  const eventsBefore = rt.state.events.slice();
  assert.equal(Object.hasOwn(rt.state, Wave4.STORE_KEY), false);

  // Inject mid-flight failure AFTER sanity mutation and event emission
  assert.throws(() => Wave4.activateAbility(rt, 'p1', {
    message: 'Breaker rollback test',
    onCommitted() { throw new Error('Simulated commit failure'); }
  }), /Simulated commit failure/);

  // Store deleted (was absent prior), player sanity restored, events array spliced in-place back to exact prior length
  assert.equal(Object.hasOwn(rt.state, Wave4.STORE_KEY), false);
  assert.equal(rt.state.players.p2.sanity, 50);
  assert.equal(rt.state.events, eventsRef);
  assert.deepEqual(rt.state.events, eventsBefore);

  // Subsequent valid call succeeds with full uses intact
  const ok = Wave4.activateAbility(rt, 'p1', { message: 'Breaker succeeded' });
  assert.equal(ok.uses, 1);
  assert.equal(rt.state.players.p2.sanity, 60);
});

test('pack/unpack round-trip, suppressConsequences handling, and deep validation rejection of malformed checkpoints', () => {
  const f1 = rig(3);
  f1.setClass('p1', 'profession-60', 3);
  f1.setClass('p2', 'profession-35', 3);
  f1.setClass('p3', 'profession-18', 3);
  f1.rt.state.monsters['dev-haunt'].nodeRole = 'hall';

  Wave4.activateAbility(f1.rt, 'p1', { monsterId: 'dev-haunt', heldMs: 2000 });
  Wave4.activateAbility(f1.rt, 'p2', { doorId: 'door-hall' });
  Wave4.markVisitedNode(f1.rt, 'p3', 'hall');

  const packed = Wave4.pack(f1.rt);
  assert.equal(Wave4.validateState(packed), true);

  // Round-trip into a fresh runtime at the same timestamp preserves active state
  const f2 = rig(3);
  f2.rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  Wave4.unpack(f2.rt, packed);
  assert.equal(Wave4.isMonsterStunned(f2.rt, 'dev-haunt'), true);
  assert.equal(Wave4.isDoorSealed(f2.rt, 'hall'), true);
  assert.equal(Wave4.isRoomLitByWeld(f2.rt, 'hall'), true);
  assert.deepEqual(Wave4.pack(f2.rt), packed);

  // suppressConsequences: true prunes already-expired Judge T3 stun WITHOUT displacing monster or emitting expiry events
  const f3 = rig(3);
  f3.rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  f3.advance(60000); // now = 70000, past both 10s stun and 30s door seal
  const eventsBefore = f3.rt.state.events.length;
  Wave4.unpack(f3.rt, packed, { suppressConsequences: true });
  assert.equal(Wave4.isMonsterStunned(f3.rt, 'dev-haunt'), false);
  assert.equal(Wave4.isDoorSealed(f3.rt, 'hall'), false);
  assert.equal(f3.rt.state.monsters['dev-haunt'].nodeRole, 'hall'); // NOT displaced!
  assert.equal(f3.rt.state.events.length, eventsBefore); // NO events emitted!

  // suppressConsequences: false DOES displace monster on expired Judge T3 stun
  const f4 = rig(3);
  f4.rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  f4.advance(60000);
  Wave4.unpack(f4.rt, packed, { suppressConsequences: false });
  assert.notEqual(f4.rt.state.monsters['dev-haunt'].nodeRole, 'hall');
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave4-state-unpacked'));
  assert.ok(f4.rt.state.events.some(e => e.type === 'wave4-judge-stun-displaced'));

  // Reject malformed / non-plain / out-of-bounds checkpoints without mutating existing state
  const snapshotBefore = Wave4.pack(f2.rt);
  class FakeStore {}
  const badCases = [
    null,
    undefined,
    'not-an-object',
    [],
    new Date(),
    new Map(),
    new FakeStore(),
    Object.assign(structuredClone(packed), { extraKey: 1 }),
    Object.assign(structuredClone(packed), { version: 2 }),
    JSON.parse('{"__proto__":{"polluted":true}}'),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:gavelStun'] = -1; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:gavelStun'] = 101; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:gavelStun'] = 1.5; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:gavelStun'] = NaN; return x; })(),
    (() => { const x = structuredClone(packed); x.usesByHaunt['p1:gavelStun'] = Infinity; return x; })(),
    (() => { const x = structuredClone(packed); x.doorSeals[0].tier = 4; return x; })(),
    (() => { const x = structuredClone(packed); x.doorSeals[0].expiresAt = -5; return x; })(),
    (() => { const x = structuredClone(packed); x.doorSeals[0].nodeRole = 'secret-attic'; return x; })(),
    (() => { const x = structuredClone(packed); x.monsterStuns[0].displaceNodes = 2; return x; })(),
    (() => { const x = structuredClone(packed); x.visitedNodes.p3 = ['hall', 'hall']; return x; })(),
    (() => { const x = structuredClone(packed); x.barricadeWards.push({ actorId: 'p1', wardId: 'w', nodeRole: 'hall', expiresAt: 100, retaliationDamage: 150, retaliationUsed: false, tier: 3 }); return x; })(),
    (() => { const x = structuredClone(packed); x.actorIgnores.push({ actorId: 'p1', expiresAt: 100, uninterruptible: true, holdMultiplier: 0.1, tier: 3 }); return x; })(),
    (() => { const x = structuredClone(packed); x.radioLogs.push({ actorId: 'p1', roundKey: 'r1', at: 100, recipientsCount: 9, sanityGranted: 0 }); return x; })()
  ];

  for (const bad of badCases) {
    assert.throws(() => Wave4.unpack(f2.rt, bad), Error);
  }
  assert.deepEqual(Wave4.pack(f2.rt), snapshotBefore);
});
