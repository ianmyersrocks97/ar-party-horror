// Wave 14 / H4-01 La Llorona on the unified LAN host. Phone actions and editor requests use real loopback
// connections and public phone commands only. The engine is read directly solely to prove what it keeps
// private (its Director store and its log), never to drive play. Advancing the injected clock takes effect
// at the next packet or host tick.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import {
  LEVIATHAN_SCENARIO_ID, SCENARIO_ID, advance, beginHold, carryAndName, openRoom, playRound, roles, slay, slayAll,
  stepClock, sustain, toFinale, walk,
} from './support/wave14-room.mjs';

const GAME_TYPE = 'scavenger_hunt';
const NONCE = 804760351;

// A strict per-scenario wire allowlist. reportMotion and reportPose are host observations (the host derives
// stillness from the pose stream), so a phone can never send them, and no verb accepts a name, credit or amount.
const BAD_COMMON = [
  ['reportPose', { still: true }], ['reportMotion', { isStill: true, steadyMs: 20_000 }],
  ['reportMotion', { isStill: false }], ['reportMotion', { isStill: true, sampledAtMs: 1 }],
  ['move', { toNodeId: 'hall', isStill: true }], ['move', { toNodeId: ' ' }],
  ['trackingState', { state: 'invalid' }], ['holdAck'], ['cancel'], ['pickThread'],
];
const BAD_LLORONA = [
  ['beginCircle', { itemId: 'keepsake-1' }], ['finishCircle'], ['finishCircle', { channelId: ' ' }],
  ['presentKeepsake'], ['presentKeepsake', { attemptId: ' ' }],
  ['presentKeepsake', { attemptId: 'rite-a1', itemId: 'keepsake-1' }],
  ['speakTrueName'], ['speakTrueName', { attemptId: ' ' }],
  ['speakTrueName', { attemptId: 'rite-a1', name: 'Maria' }], ['speakTrueName', { attemptId: 'rite-a1', trueName: 'x' }],
  ['beginLight'], ['beginLight', { attemptId: 'rite-a1', durationMs: 1 }],
  ['finishLight', { attemptId: 'rite-a1' }], ['finishLight', { channelId: 'c1' }],
  ['finishLight', { attemptId: 'rite-a1', channelId: 'c1', creditMs: 5_000 }],
  ['strike', { targetId: 'llorona', weapon: 'axe' }], ['strike', { targetId: 'llorona', damage: 999 }],
  ['strike', { weapon: 'sword' }],
  ['hitLlorona', { amount: 20 }], ['beginBanish'], ['finishBanish'], ['useItem', { itemId: 'keepsake-1' }],
  ['speakFragment', { fragmentIndex: 1, attemptId: 'rite-a1' }], ['beginWipe'], ['placeWard'],
];

// Every lie id a seat was ever shown, read only from the frames that seat itself received.
function lieIds(phone) {
  return new Set(phone.frames.filter((f) => f.type === 'snapshot').flatMap((f) => f.you.lies.map((l) => l.id)));
}

describe('Wave 14 LAN / llorona', () => {
  test('direct startup, new match draw on switch, strict command allowlist', async (t) => {
    // Stub only the nonce draws so even the fresh-vs-reused assertion is deterministic.
    const randomInt = crypto.randomInt;
    let nextNonce = 1000;
    t.mock.method(crypto, 'randomInt', (...args) =>
      args[0] === 1 && args[1] === 0x7fffffff ? ++nextNonce : randomInt(...args));
    const room = await openRoom(t, 'llorona', { matchNonce: undefined });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 18);
    assert.equal(initial.availableHaunts.at(-2), 'llorona');
    assert.equal(initial.availableHaunts.at(-1), 'leviathan');
    assert.equal(initial.hauntType, 'llorona');
    assert.equal(initial.scenarioId, SCENARIO_ID);
    assert.equal(initial.llorona.scenarioId, SCENARIO_ID);
    assert.equal(initial.gameType, GAME_TYPE);
    const nonce = room.engine.checkpoint().opts.matchNonce;
    assert.ok(nonce > 1000);
    const host = await room.join('Host');
    const switched = await room.post('switch-haunt', host, { hauntType: 'llorona' });
    assert.equal(switched.scenarioId, SCENARIO_ID);
    assert.equal(switched.gameType, GAME_TYPE);
    assert.ok(room.engine.checkpoint().opts.matchNonce > nonce);
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_LLORONA]) {
      await host.expectReply(command, fields, 'BAD_COMMAND');
    }
    assert.doesNotMatch(JSON.stringify([initial, host.frames, await room.status()]), /"matchNonce"|"privateLog"|"director"/);
  });

  test('a lobby switch to La Llorona and away keeps the public lobby order and clears its status', async (t) => {
    const room = await openRoom(t, 'minotaur');
    const host = await room.join('Host');
    const lobby = await room.status();
    assert.equal(lobby.availableHaunts.indexOf('llorona'), 16);
    assert.equal(lobby.llorona, null);
    const to = await room.post('switch-haunt', host, { hauntType: 'llorona' });
    assert.equal(to.hauntType, 'llorona');
    assert.equal(to.scenarioId, SCENARIO_ID);
    assert.equal((await room.status()).llorona.scenarioId, SCENARIO_ID);
    await room.post('switch-haunt', host, { hauntType: 'sage' });
    assert.equal((await room.status()).llorona, null);
  });

  test('phone rejections: the keepsake, ghost and rite are refused outside their phase and attempt', {
    timeout: 30_000,
  }, async (t) => {
    const room = await openRoom(t, 'llorona');
    const hero = await room.join('Caller');
    await hero.phase('begin', 'PREP');
    // The keepsake is only in play in the finale: the same answer as an item that does not exist.
    await hero.expectReply('pickupItem', { itemId: 'keepsake-1' }, 'ITEM_UNAVAILABLE');
    await hero.expectReply('pickupItem', { itemId: 'no-such-item' }, 'ITEM_UNAVAILABLE');
    await hero.expectReply('dropItem', { itemId: 'keepsake-1' }, 'ITEM_UNAVAILABLE');
    await hero.phase('start', 'R1');
    await hero.expectReply('presentKeepsake', { attemptId: 'rite-a1' }, 'WRONG_PHASE');
    await hero.expectReply('beginCircle', {}, 'WRONG_PHASE');
    await hero.expectReply('strike', { targetId: 'llorona' }, 'WRONG_PHASE');
    await slayAll(room, hero);
    await hero.phase('skipBreather', 'R2');
    await slayAll(room, hero);
    await hero.phase('skipBreather', 'R3');
    await slayAll(room, hero);
    await hero.expectReply('beginCircle', {}, 'NOT_REQUIRED'); // solo: the mirror hold stands as the circle
    await advance(room, hero, 1_000);
    await hero.expectReply('strike', { targetId: 'llorona' }, 'OUT_OF_RANGE');
    await hero.expectReply('presentKeepsake', { attemptId: 'rite-a1' }, 'WRONG_NODE');
    await hero.expectReply('presentKeepsake', { attemptId: 'rite-a0' }, 'STALE_ATTEMPT');
    await hero.expectReply('speakTrueName', { attemptId: 'rite-a0' }, 'STALE_ATTEMPT');
    await hero.expectReply('beginLight', { attemptId: 'rite-a0' }, 'STALE_ATTEMPT');
    await walk(hero, 'spine');
    await hero.expectReply('presentKeepsake', { attemptId: 'rite-a1' }, 'RITUAL_BLOCKED'); // not carrying it
    await hero.expectReply('speakTrueName', { attemptId: 'rite-a1' }, 'RITUAL_BLOCKED'); // not presented
    assert.equal(hero.last.haunt.ritual.step, 'idle');
    assert.equal(hero.last.haunt.ritual.attemptId, 'rite-a1');
  });

  describe('campaign', () => {
    test('solo: one phone clears three rounds and wins through the real WebSocket', { timeout: 40_000 }, async (t) => {
      const room = await openRoom(t, 'llorona', { matchNonce: NONCE });
      const hero = await room.join('Caller');
      const begun = await hero.phase('begin', 'PREP');
      assert.equal(begun.haunt.soloHard, true);
      assert.equal(begun.haunt.soloNotice, 'solo: hard');
      assert.equal(begun.haunt.quotas.circleHolders, 0);
      assert.equal(begun.llorona.maxHp, 100);
      await hero.phase('start', 'R1');
      assert.equal(hero.last.haunt.enemies.length, 3);

      // A punch is accepted (10 of a shadow's 20 HP). The sword then finishes it, and the first death teaches a lie.
      const { id: first, nodeId } = hero.last.haunt.enemies[0];
      await walk(hero, nodeId);
      await advance(room, hero, 1_000);
      await hero.command('strike', { targetId: first, weapon: 'punch' },
        (f) => f.haunt.enemies.find((e) => e.id === first)?.health === 10);
      assert.deepEqual(hero.last.you.lies, []);
      await advance(room, hero, 1_000);
      const killed = await hero.command('strike', { targetId: first }, (f) => !f.haunt.enemies.some((e) => e.id === first));
      assert.equal(killed.you.lies.length, 1);
      assert.equal(killed.you.lies[0].tutorial, true);
      assert.equal((await slayAll(room, hero)).haunt.phase, 'BREATHER_1');

      assert.equal((await hero.phase('skipBreather', 'R2')).haunt.enemies.length, 2);
      assert.equal((await slayAll(room, hero)).haunt.phase, 'BREATHER_2');
      const finale = await hero.phase('skipBreather', 'R3');
      assert.equal(finale.haunt.ritual.step, 'idle');
      assert.equal(finale.haunt.ritual.keepsake.nodeId, 'corner-a');
      assert.equal(finale.haunt.ritual.circle.required, 0);
      assert.equal((await slayAll(room, hero)).haunt.enemies.length, 0);

      const { attemptId } = await carryAndName(hero);
      assert.equal(hero.last.haunt.ritual.step, 'named');
      assert.deepEqual(roles(hero.last, hero), ['caller']);
      // The light hold at the mirror is the solo circle. Credit accrues only while the lease is renewed.
      const light = await beginHold(hero, 'beginLight', 'llorona-light', 'caller', { attemptId });
      assert.equal(hero.last.haunt.ritual.step, 'light');
      await hero.expectReply('finishLight', { attemptId, channelId: light.channelId }, 'RITUAL_BLOCKED'); // not 5 s yet
      assert.equal(hero.last.you.hold.id, light.channelId, 'an early finish does not cancel the hold');
      await sustain(room, 5_000, light);
      assert.equal(hero.last.haunt.ritual.creditMs, 5_000);
      const won = await hero.command('finishLight', { attemptId, channelId: light.channelId },
        (f) => f.haunt.phase === 'COMPLETE');
      assert.equal(won.llorona.outcome, 'LLORONA_BANISHED');
      assert.equal(won.llorona.banished, true);
      assert.equal(won.you.hold, null);

      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.llorona.outcome, 'LLORONA_BANISHED');
      assert.equal(status.llorona.step, 'light');
      assert.equal(status.llorona.whispers.beats >= 2, true);
      assert.equal(status.llorona.soloHard, true);
    });

    test('duo: caller and circle holder win, with the private lies and Sanity drain kept on their own seats', {
      timeout: 60_000,
    }, async (t) => {
      const room = await openRoom(t, 'llorona', { matchNonce: NONCE });
      const hero = await room.join('Caller');
      const holder = await room.join('Circle');
      const seats = [hero, holder];
      const finale = await toFinale(room, hero);
      assert.equal(finale.haunt.quotas.circle, 'all-but-caller');
      assert.equal(finale.haunt.ritual.circle.required, 1);
      await holder.snapshot((f) => f.haunt.phase === 'R3', 'holder in the finale');
      assert.equal((await slayAll(room, hero)).haunt.enemies.length, 0);
      await holder.snapshot((f) => f.haunt.enemies.length === 0, 'holder sees the shadows down');

      const { attemptId } = await carryAndName(hero);
      // Only the carrier holds the keepsake. The partner's own view says so and nobody else's does.
      assert.deepEqual(hero.last.you.inventory, ['keepsake-1']);
      const peer = await holder.snapshot((f) => f.haunt.ritual.step === 'named', 'holder sees the name');
      assert.deepEqual(peer.you.inventory, []);
      assert.deepEqual(peer.you.nearbyItems, []);
      assert.equal(peer.haunt.ritual.callerId, hero.id);
      assert.deepEqual(roles(peer, hero), ['caller']);

      // The light needs the circle first: nobody holds it yet.
      await hero.expectReply('beginLight', { attemptId }, 'RITUAL_BLOCKED');
      await holder.expectReply('beginLight', { attemptId }, 'WRONG_NODE');
      const circle = await beginHold(holder, 'beginCircle', 'llorona-circle', 'circle');
      const lit = await beginHold(hero, 'beginLight', 'llorona-light', 'caller', { attemptId });
      assert.notEqual(circle.channelId, lit.channelId);
      const hold = await holder.snapshot((f) => f.haunt.ritual.step === 'light', 'circle sees the light');
      assert.equal(hold.haunt.ritual.circle.complete, true);
      assert.deepEqual(hold.haunt.ritual.circle.holderIds, [holder.id]);
      assert.equal(hold.you.hold.id, circle.channelId);
      await sustain(room, 5_000, circle, lit);
      assert.equal(hero.last.haunt.ritual.creditMs, 5_000);

      // The circle takes the Sanity (1 per 3 s). The caller is not in it. Neither meter reaches the other seat.
      assert.ok(holder.last.you.sanity < 100, 'the circle holder lost Sanity');
      assert.equal(hero.last.you.sanity, 100);
      for (const frame of [...hero.frames, ...holder.frames].filter((f) => f.type === 'snapshot')) {
        assert.ok(!JSON.stringify(frame.players).match(/"(sanity|hp)"/));
      }
      const won = await hero.command('finishLight', { attemptId, channelId: lit.channelId },
        (f) => f.haunt.phase === 'COMPLETE');
      assert.equal(won.llorona.outcome, 'LLORONA_BANISHED');
      const end = await holder.snapshot((f) => f.haunt.phase === 'COMPLETE', 'party win');
      assert.equal(end.you.hold, null);
      assert.equal(end.llorona.outcome, 'LLORONA_BANISHED');
      for (const viewer of seats) {
        const received = JSON.stringify(viewer.frames);
        for (const { phone, channelId } of [circle, lit]) {
          if (phone !== viewer) assert.ok(!received.includes(JSON.stringify(channelId)), 'foreign channel id');
        }
      }
    });
  });

  describe('privacy', () => {
    test('a lie reaches only its own seat. The TV, status, party snapshot and logs never carry it', {
      timeout: 60_000,
    }, async (t) => {
      const room = await openRoom(t, 'llorona', { matchNonce: NONCE });
      const hero = await room.join('Killer');
      const other = await room.join('Bystander');
      const seats = [hero, other];
      const tv = []; // every public read the console and the TV can make
      const publicRead = async () => {
        tv.push(await room.status(), room.engine.getSnapshot(null), room.engine.getLog());
      };
      await toFinale(room, hero);
      await advance(room, hero, 30_000); // the first finale beat sends one lie per able seat quota
      await hero.snapshot((f) => f.haunt.phase === 'R3' && f.at >= 30_000, 'beat');
      await other.snapshot((f) => f.at >= 30_000, 'peer beat');
      await publicRead();

      const issued = room.engine.getDirectorSnapshot().director.privateLog.filter((e) => e.type === 'lie-issued');
      assert.ok(issued.length >= 2, 'the Director store holds the tutorial lie and the beat lie');
      const shown = new Map(seats.map((p) => [p, lieIds(p)]));
      assert.ok([...shown.values()].some((ids) => ids.size > 0));
      // Each lie was delivered to exactly the viewer the Director store names, and to nobody else.
      for (const lie of issued) {
        const owner = seats.find((p) => p.id === lie.viewerId);
        assert.ok(owner, `lie ${lie.id} has a seat`);
        assert.ok(shown.get(owner).has(lie.id) || lie.expiresAt <= room.engine.getNow(), `${lie.id} reached its target`);
        for (const p of seats.filter((s) => s !== owner)) {
          assert.ok(!JSON.stringify(p.frames).includes(JSON.stringify(lie.id)), `${lie.id} leaked to ${p.name}`);
        }
        for (const read of tv) assert.ok(!JSON.stringify(read).includes(JSON.stringify(lie.id)), `${lie.id} reached a public read`);
      }
      // Whole wire: no Director store, private log, nonce or lie claim anywhere a seat or the TV can look.
      const wire = JSON.stringify([tv, ...seats.map((p) => p.frames.concat(p.events))]);
      assert.doesNotMatch(wire, /"(matchNonce|privateLog|director)"/);
      assert.ok(!wire.includes(String(NONCE)), 'nonce on the wire');
      const claims = JSON.stringify([tv, seats.map((p) => p.frames.map((f) => ({ ...f, you: undefined })))]);
      assert.doesNotMatch(claims, /"(claimNodeId|claimPlayerId|fake-voice|fake-knock|false-name)"/);
      // The public log says only that she whispered, with a count.
      const whispers = (await room.status()).llorona.whispers;
      assert.ok(whispers.beats >= 2 && whispers.count >= 2);
      for (const line of room.engine.getLog().filter((e) => e.type === 'GHOST_WHISPERS')) {
        assert.deepEqual(Object.keys(line).filter((k) => !['t', 'phase', 'type'].includes(k)).sort().join(),
          line.tutorial ? 'beat,lies,tutorial' : 'beat,lies');
      }
      // The console status holds no seat's private meters.
      const status = await room.status();
      assert.doesNotMatch(JSON.stringify(status), /"(sanity|inventory|hold|lies|you)"/);
      for (const p of status.players) for (const key of ['hp', 'sanity', 'inventory', 'hold', 'lies']) assert.ok(!(key in p), key);
    });

    test('her true name is a tap: no string is stored, sent or accepted anywhere', { timeout: 60_000 }, async (t) => {
      const room = await openRoom(t, 'llorona', { matchNonce: NONCE });
      const hero = await room.join('Caller');
      const holder = await room.join('Circle');
      await toFinale(room, hero);
      await slayAll(room, hero);
      const { attemptId } = await carryAndName(hero);
      // No name text is accepted on the verb, so nothing could be stored even by a malicious phone.
      const secret = 'MARIA-SECRET-NAME';
      await hero.expectReply('speakTrueName', { attemptId, name: secret, text: secret, trueName: secret }, 'BAD_COMMAND');
      const rite = room.engine.checkpoint().rite;
      assert.deepEqual(Object.keys(rite).sort(), ['attempt', 'caller', 'creditMs', 'intensity', 'lastAt', 'stage', 'step']);
      assert.ok(Object.values(rite).every((v) => v === null || typeof v === 'number' || ['named', 'stage-3'].includes(v) || v === hero.id));
      const wire = JSON.stringify([await room.status(), hero.frames, holder.frames, room.engine.getLog(), room.engine.checkpoint()]);
      assert.ok(!wire.includes(secret), 'a name string reached the host state');
      assert.doesNotMatch(wire, /"trueName"/);
    });

    test('hands out of view: two moving pose samples from the phone drop the circle hold', {
      timeout: 40_000,
    }, async (t) => {
      const room = await openRoom(t, 'llorona', { matchNonce: NONCE });
      const hero = await room.join('Caller');
      const holder = await room.join('Circle');
      await hero.phase('begin', 'PREP');
      await hero.phase('start', 'R1');
      await slayAll(room, hero);
      await hero.phase('skipBreather', 'R2');
      assert.equal(holder.last.you.nodeId, 'hall');
      // Circle holds are free practice in R2. The wave is still up: no clock passes in this test.
      const circle = await beginHold(holder, 'beginCircle', 'llorona-circle', 'circle');
      await holder.pose('hall'); // a still sample from before any motion changes nothing
      assert.equal(holder.last.you.hold?.id, circle.channelId);
      const mark = holder.frames.length;
      await holder.pose('hall', { dx: 0.3 });
      await holder.pose('hall');
      const freed = await holder.wait('circle released by the host-forwarded motion', () =>
        holder.frames.slice(mark).find((f) => f.type === 'snapshot' && f.you.hold === null));
      assert.deepEqual(roles(freed, holder), []);
      // A phone cannot claim stillness itself: the verb is not on its wire.
      await holder.expectReply('reportMotion', { isStill: true }, 'BAD_COMMAND');
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H7-01 Leviathan. Phones play through real WebSockets (see playRound in the support file). The engine is read
// directly only to prove what it keeps private: its Director store, its log and its party snapshot.
const LEVIATHAN_GAME_TYPE = 'scavenger_hunt';
const LEVIATHAN_ANCHORS = ['hall-fork', 'corner-b', 'tribute-door'];
// Same public R2 rehearsal (corner-b), different private R3 crush schedule (2188 ms vs 3939 ms after entry).
const SAME_HISTORY_NONCES = [4, 12];

// reportMotion and reportPose are host observations, never phone verbs. No verb takes a time, a target, an
// amount, a credit or a schedule, and no other haunt's verb is on this wire.
const BAD_LEVIATHAN = [
  ['beginSeal', { nodeId: 'hall-fork' }], ['beginSeal', { durationMs: 1 }], ['beginSeal', { channelId: 'c1' }],
  ['finishSeal'], ['finishSeal', { channelId: ' ' }], ['finishSeal', { channelId: 'c1', creditMs: 5_000 }],
  ['finishSeal', { channelId: 'c1', sealed: 3 }], ['finishSeal', { channelId: 'c1', overlapMs: 5_000 }],
  ['beginClear'], ['beginClear', { nodeId: ' ' }], ['beginClear', { nodeId: 'n'.repeat(65) }],
  ['beginClear', { nodeId: 'hall-fork', durationMs: 1 }], ['beginClear', { nodeId: 'hall-fork', channelId: 'c1' }],
  ['beginClear', { nodeId: 7 }],
  ['finishClear'], ['finishClear', { channelId: ' ' }], ['finishClear', { channelId: 'c1', nodeId: 'hall-fork' }],
  ['strike', { targetId: 'leviathan', weapon: 'axe' }], ['strike', { targetId: 'leviathan', weapon: 'SWORD' }],
  ['strike', { targetId: 'leviathan', damage: 999 }], ['strike', { weapon: 'sword' }], ['strike'],
  ['sidestep', { targetId: 'leviathan' }], ['revive'], ['move'],
  ['crush', { nodeId: 'hall-fork' }], ['scheduleCrush', { atMs: 1 }], ['revealCrush'], ['coil'],
  ['setSeal', { nodeId: 'hall-fork' }], ['sealAll'], ['lash', { targetId: 'p1' }], ['hitLeviathan', { amount: 20 }],
  ['useItem', { itemId: 'harpoon' }], ['beginCircle'], ['finishCircle'], ['speakTrueName'],
  ['beginBanish'], ['finishBanish'], ['placeWard'], ['beginWipe'], ['beginLight', { attemptId: 'a1' }],
];

// Everything a seat, the TV and the console can read, as one string. Private keys must be absent from all of it.
const SCHEDULE_KEYS = /"(matchNonce|privateLog|director|dodgeDraws|dodgeN|crush-chosen|crush-skipped|targetN|eligible|nextAt|nextLashAt|coil)":/;
const publicWire = async (room, phones) => JSON.stringify([
  await room.status(), room.engine.getSnapshot(null), room.engine.getLog(), room.engine.getRecentLog(12),
  phones.map((p) => p.frames.concat(p.events)),
]);

describe('Wave 14 LAN / leviathan', () => {
  test('direct startup, new match draw on switch, strict command allowlist', async (t) => {
    const randomInt = crypto.randomInt;
    let nextNonce = 1000;
    t.mock.method(crypto, 'randomInt', (...args) =>
      args[0] === 1 && args[1] === 0x7fffffff ? ++nextNonce : randomInt(...args));
    const room = await openRoom(t, 'leviathan', { matchNonce: undefined });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 18);
    assert.equal(initial.availableHaunts.at(-1), 'leviathan');
    assert.equal(initial.hauntType, 'leviathan');
    assert.equal(initial.scenarioId, LEVIATHAN_SCENARIO_ID);
    assert.equal(initial.leviathan.scenarioId, LEVIATHAN_SCENARIO_ID);
    assert.equal(initial.llorona, null);
    assert.equal(initial.gameType, LEVIATHAN_GAME_TYPE);
    const nonce = room.engine.checkpoint().opts.matchNonce;
    assert.ok(nonce > 1000);
    const host = await room.join('Host');
    const switched = await room.post('switch-haunt', host, { hauntType: 'leviathan' });
    assert.equal(switched.scenarioId, LEVIATHAN_SCENARIO_ID);
    assert.equal(switched.gameType, LEVIATHAN_GAME_TYPE);
    assert.ok(room.engine.checkpoint().opts.matchNonce > nonce, 'a switch draws a fresh private nonce');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_LEVIATHAN]) {
      await host.expectReply(command, fields, 'BAD_COMMAND');
    }
    assert.doesNotMatch(JSON.stringify([initial, host.frames, await room.status()]), SCHEDULE_KEYS);
  });

  test('a lobby switch to Leviathan and away keeps the public lobby order and clears its status', async (t) => {
    const room = await openRoom(t, 'minotaur');
    const host = await room.join('Host');
    const lobby = await room.status();
    assert.equal(lobby.availableHaunts.indexOf('leviathan'), 17);
    assert.equal(lobby.leviathan, null);
    const to = await room.post('switch-haunt', host, { hauntType: 'leviathan' });
    assert.equal(to.hauntType, 'leviathan');
    assert.equal(to.scenarioId, LEVIATHAN_SCENARIO_ID);
    assert.equal((await room.status()).leviathan.scenarioId, LEVIATHAN_SCENARIO_ID);
    await room.post('switch-haunt', host, { hauntType: 'llorona' });
    assert.equal((await room.status()).leviathan, null);
  });

  test('phone rejections: seals, clears and the serpent refuse outside their phase, node and state', {
    timeout: 60_000,
  }, async (t) => {
    const room = await openRoom(t, 'leviathan', { matchNonce: NONCE });
    const hero = await room.join('Hero');
    await hero.phase('begin', 'PREP');
    // No item exists in this haunt: every item answer is the same, so nothing is revealed.
    await hero.expectReply('pickupItem', { itemId: 'harpoon' }, 'ITEM_UNAVAILABLE');
    await hero.expectReply('pickupItem', { itemId: 'no-such-item' }, 'ITEM_UNAVAILABLE');
    await hero.expectReply('dropItem', { itemId: 'harpoon' }, 'ITEM_UNAVAILABLE');
    await hero.expectReply('beginSeal', {}, 'WRONG_PHASE');
    await hero.phase('start', 'R1');
    await hero.expectReply('beginSeal', {}, 'WRONG_PHASE');
    await hero.expectReply('beginClear', { nodeId: 'hall-fork' }, 'WRONG_PHASE');
    await hero.expectReply('strike', { targetId: 'leviathan' }, 'NOT_IN_PLAY'); // no serpent in R1
    await hero.expectReply('strike', { targetId: 'no-such-target' }, 'UNKNOWN_TARGET');
    await hero.expectReply('sidestep', {}, 'NO_CHARGE');
    assert.deepEqual(await playRound(room, [hero], 'R1'), []);
    await hero.phase('skipBreather', 'R2');
    assert.deepEqual(await playRound(room, [hero], 'R2'), []);
    await hero.phase('skipBreather', 'R3');
    await walk(hero, 'hall');
    await hero.expectReply('beginSeal', {}, 'NOT_AT_SEAL');
    await hero.expectReply('beginClear', { nodeId: 'hall-fork' }, 'NOT_DENIED');
    await hero.expectReply('finishSeal', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    await hero.expectReply('finishClear', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    await hero.expectReply('holdAck', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    await hero.expectReply('strike', { targetId: 'leviathan' }, 'OUT_OF_RANGE'); // corner-a is two hops from the coil
    await hero.expectReply('revive', { targetId: hero.id }, 'NOT_DOWNED');
    await walk(hero, 'hall-fork');
    // The coil has not been forced open yet: every anchor answers the same way.
    await hero.expectReply('beginSeal', {}, 'SEALS_LOCKED');
    await hero.expectReply('move', { toNodeId: 'corner-b' }, 'NOT_ADJACENT');
    await hero.expectReply('move', { toNodeId: 'no-such-node' }, 'UNKNOWN_NODE');
    await hero.move('spine');
    await hero.expectReply('move', { toNodeId: 'stairwell' }, 'FORBIDDEN_NODE');
    await hero.move('hall-fork');
    assert.equal(hero.last.haunt.sealsOpen, false);
    assert.equal(hero.last.haunt.clearsDone, 0);
    assert.equal(hero.last.haunt.clearsNeeded, 4);
    assert.equal(hero.last.you.hold, null);
  });

  describe('campaign', () => {
    test('solo: one phone sets three seals one at a time and wins through the real WebSocket', {
      timeout: 120_000,
    }, async (t) => {
      const room = await openRoom(t, 'leviathan', { matchNonce: NONCE });
      const hero = await room.join('Solo');
      const begun = await hero.phase('begin', 'PREP');
      assert.equal(begun.haunt.soloHard, true);
      assert.equal(begun.haunt.soloNotice, 'solo: hard');
      assert.equal(begun.haunt.sealsRequired, 3);
      assert.deepEqual(begun.haunt.soloAdaptations,
        { bossHp: 100, sealMode: 'sequential', sealsLatch: true, coilLimitMs: 300_000, floodSpawn: 1 });
      assert.equal(begun.haunt.boss.maxHp, 100);
      assert.equal(begun.haunt.boss.present, false);
      await hero.phase('start', 'R1');
      assert.equal(hero.last.haunt.enemies.length, 3);
      assert.deepEqual(hero.last.haunt.enemies.map((e) => e.id), ['flood-spawn-1', 'flood-spawn-2', 'flood-spawn-3']);
      assert.deepEqual(await playRound(room, [hero], 'R1'), []);
      assert.equal(hero.last.haunt.phase, 'BREATHER_1');
      assert.equal((await hero.phase('skipBreather', 'R2')).haunt.enemies.length, 2);
      assert.deepEqual(await playRound(room, [hero], 'R2'), []);
      assert.equal(hero.last.haunt.phase, 'BREATHER_2');
      assert.equal(hero.last.haunt.deniedNode, null, 'the rehearsal denial is erased before the finale');

      const finale = await hero.phase('skipBreather', 'R3');
      assert.equal(finale.haunt.boss.present, true);
      assert.equal(finale.haunt.boss.nodeId, 'spine');
      assert.equal(finale.haunt.boss.hp, 100);
      assert.equal(finale.haunt.coilRemainingMs, 300_000);
      assert.equal(finale.haunt.seals.mode, 'sequential');
      assert.equal(finale.haunt.seals.sealedCount, 0);
      assert.equal(finale.haunt.sealsOpen, false);
      assert.equal(finale.haunt.clearsDone, 0);
      assert.equal(finale.haunt.clearsNeeded, 4); // staged 4 / 5 / 6 cleared doors
      assert.equal(finale.haunt.enemies.length, 1);
      assert.deepEqual(finale.haunt.tells, []);
      assert.deepEqual(finale.haunt.anchors.map((a) => a.nodeId), LEVIATHAN_ANCHORS);
      assert.ok(finale.haunt.anchors.every((a) => a.active && !a.sealed && !a.denied && a.crushInMs === null));

      assert.deepEqual(await playRound(room, [hero], 'R3'), []);
      const won = hero.last;
      assert.equal(won.haunt.phase, 'COMPLETE');
      assert.equal(won.haunt.boss.outcome, 'LEVIATHAN_THREE_SEALS');
      assert.equal(won.haunt.seals.sealedCount, 3);
      assert.ok(won.haunt.clearsDone >= 6, 'the staged seals needed six cleared doors');
      assert.ok(won.haunt.anchors.every((a) => a.sealed));
      assert.equal(won.you.hold, null);
      assert.ok(won.at - finale.at < 300_000, 'the solo coil clock was never extended');

      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.leviathan.outcome, 'LEVIATHAN_THREE_SEALS');
      assert.equal(status.leviathan.soloHard, true);
      assert.equal(status.leviathan.seals.sealedCount, 3);
      assert.ok(status.recentEvents.some((e) => e.type === 'complete'));
    });

    test('duo: two phones hold two seals together, with channels and meters kept on their own seats', {
      timeout: 120_000,
    }, async (t) => {
      const room = await openRoom(t, 'leviathan', { matchNonce: NONCE });
      const first = await room.join('Anchor');
      const second = await room.join('Partner');
      const phones = [first, second];
      const begun = await first.phase('begin', 'PREP');
      assert.equal(begun.haunt.soloHard, false);
      assert.equal(begun.haunt.soloAdaptations, null);
      assert.equal(begun.haunt.sealsRequired, 2);
      assert.equal(begun.haunt.boss.maxHp, 200);
      await first.phase('start', 'R1');
      assert.deepEqual(await playRound(room, phones, 'R1'), []);
      await first.phase('skipBreather', 'R2');
      assert.deepEqual(await playRound(room, phones, 'R2'), []);
      const finale = await first.phase('skipBreather', 'R3');
      assert.equal(finale.haunt.boss.hp, 200);
      assert.equal(finale.haunt.coilRemainingMs, 180_000);
      assert.equal(finale.haunt.seals.mode, 'simultaneous');
      assert.equal(finale.haunt.clearsNeeded, 5);
      assert.deepEqual(finale.haunt.anchors.filter((a) => a.active).map((a) => a.nodeId), ['hall-fork', 'corner-b']);
      assert.equal(finale.haunt.anchors.find((a) => a.nodeId === 'tribute-door').active, false);
      await second.snapshot((f) => f.haunt.phase === 'R3', 'partner in the finale');

      assert.deepEqual(await playRound(room, phones, 'R3'), []);
      const won = first.last;
      assert.equal(won.haunt.phase, 'COMPLETE');
      assert.equal(won.haunt.boss.outcome, 'LEVIATHAN_THREE_SEALS');
      assert.ok(won.haunt.clearsDone >= 5);
      assert.ok(won.at - finale.at < 180_000, 'the duo coil clock was never extended');
      // Two seats had to hold at once: some frame shows the shared overlap clock running.
      assert.ok(first.frames.some((f) => f.type === 'snapshot' && f.haunt.seals.overlapActive && f.haunt.seals.overlapMs > 0));
      const end = await second.snapshot((f) => f.haunt.phase === 'COMPLETE', 'partner sees the win');
      assert.equal(end.you.hold, null);

      // Hold ids, leases and exact meters belong to their seat only.
      for (const viewer of phones) {
        const other = phones.find((p) => p !== viewer);
        const mine = new Set(viewer.frames.filter((f) => f.type === 'snapshot' && f.you.hold).map((f) => f.you.hold.id));
        assert.ok(mine.size >= 1, `${viewer.name} held a seal or a clear`);
        const seen = JSON.stringify(other.frames);
        for (const id of mine) assert.ok(!seen.includes(JSON.stringify(id)), `${id} leaked to ${other.name}`);
        for (const frame of viewer.frames.filter((f) => f.type === 'snapshot')) {
          assert.ok(!JSON.stringify(frame.players).match(/"(hp|sanity|inventory|hold|lease\w*|channelId)"/));
        }
      }
      assert.doesNotMatch(JSON.stringify(await room.status()), /"(sanity|inventory|hold|lies|you|channelId|leaseExpiresAt)"/);
    });
  });

  describe('privacy', () => {
    test('the hidden crush schedule never reaches any phone, the TV, status, the party snapshot or the logs', {
      timeout: 120_000,
    }, async (t) => {
      const room = await openRoom(t, 'leviathan', { matchNonce: NONCE });
      const hero = await room.join('Hero');
      const bystander = await room.join('Bystander');
      const phones = [hero, bystander];
      await hero.phase('begin', 'PREP');
      await hero.phase('start', 'R1');
      await playRound(room, phones, 'R1');
      await hero.phase('skipBreather', 'R2');
      await playRound(room, phones, 'R2');
      const finale = await hero.phase('skipBreather', 'R3');
      assert.equal(finale.haunt.deniedNode, null);
      assert.deepEqual(finale.haunt.tells, []);
      const scheduled = room.engine.getDirectorSnapshot().director;
      assert.equal(typeof scheduled.coil.nextAt, 'number', 'the Director store holds the private schedule');
      assert.doesNotMatch(await publicWire(room, phones), SCHEDULE_KEYS, 'no schedule before the first telegraph');

      // Play the finale and read every public surface on every tick. The schedule must never leave the Director.
      const reads = [];
      let strides = 0;
      await playRound(room, phones, 'R3', {
        onTick: async () => { if (++strides % 20 === 0) reads.push(await publicWire(room, phones)); },
      });
      reads.push(await publicWire(room, phones));
      assert.ok(reads.length >= 5, 'sampled across the whole finale');
      for (const wire of reads) assert.doesNotMatch(wire, SCHEDULE_KEYS);
      const wire = reads.at(-1);
      assert.ok(!wire.includes(String(NONCE)), 'nonce on the wire');
      // The public log carries only public outcomes. The chosen target, the draw and the eligible set stay private.
      const types = new Set(room.engine.getLog().map((e) => e.type));
      for (const secret of ['crush-chosen', 'crush-skipped', 'tracking-immunity-active']) assert.ok(!types.has(secret), secret);
      assert.ok(types.has('roar') && types.has('node-crushed'), 'the telegraph itself is public');
      // The private log is the one place the schedule exists, and it is server-side only.
      assert.ok(room.engine.getPrivateLog().some((e) => e.type === 'crush-chosen'));
      for (const phone of phones) assert.ok(!JSON.stringify(phone.frames).includes('crush-chosen'));
    });

    test('identical public history with a different nonce gives identical unauthorized views until a telegraph opens', {
      timeout: 120_000,
    }, async (t) => {
      const runs = [];
      for (const nonce of SAME_HISTORY_NONCES) {
        const room = await openRoom(t, 'leviathan', { matchNonce: nonce });
        const hero = await room.join('Hero');
        const watcher = await room.join('Watcher');
        const phones = [hero, watcher];
        await hero.phase('begin', 'PREP');
        await hero.phase('start', 'R1');
        await playRound(room, phones, 'R1');
        await hero.phase('skipBreather', 'R2');
        await playRound(room, phones, 'R2');
        await hero.phase('skipBreather', 'R3');
        const at0 = hero.last.at;
        const private0 = room.engine.getDirectorSnapshot().director.coil.nextAt - at0;
        // The watcher stands still and the hero idles, so only the secret differs. Sample before and after a telegraph.
        const samples = new Map();
        for (let n = 0; n <= 6; n += 1) {
          if (n > 0) await stepClock(room, phones);
          const at = hero.last.at;
          samples.set(at - at0, {
            watcher: view(watcher.last),
            status: await publicStatusAt(room),
            party: view(room.engine.getSnapshot(null)),
            log: JSON.stringify([engineEvents(room.engine.getLog(), Infinity), engineEvents(room.engine.getRecentLog(12), 8)]),
            tells: watcher.last.haunt.tells.filter((tell) => tell.kind === 'coil-crush').length,
          });
        }
        runs.push({ nonce, private0, samples, log: room.engine.getLog() });
      }
      const [a, b] = runs;
      assert.notEqual(a.private0, b.private0, 'the hidden schedules really differ');
      const firstOpen = Math.min(a.private0, b.private0);
      let compared = 0;
      for (const [offset, left] of a.samples) {
        const right = b.samples.get(offset);
        if (offset < firstOpen) {
          assert.equal(left.watcher, right.watcher, `another phone at +${offset}`);
          assert.equal(left.status, right.status, `status at +${offset}`);
          assert.equal(left.party, right.party, `party snapshot at +${offset}`);
          assert.equal(left.log, right.log, `log at +${offset}`);
          assert.equal(left.tells, 0);
          assert.equal(right.tells, 0);
          compared += 1;
        }
      }
      assert.ok(compared >= 3, 'non-vacuous: several identical samples before the first telegraph');
      // After the earlier telegraph the authorized disclosure (and only it) differs.
      const early = a.private0 < b.private0 ? a : b;
      const late = early === a ? b : a;
      const offset = [...early.samples.keys()].find((k) => k > early.private0);
      assert.ok(early.samples.get(offset).tells >= 1, 'the telegraph opened for the earlier schedule');
      assert.equal(late.samples.get(offset).tells, 0, 'and only for that one');
      assert.ok(early.log.some((e) => e.type === 'roar' && e.t >= 0));
    });
  });
});

// The shared mini-game overlay (scavenger_hunt here) is public by design and draws its own telegraphs from the match
// nonce on every haunt. It is not Leviathan state, so the differential below leaves it out.
// Its events (relic-collected, scavenger-complete) also land in the shared recent-event window, so they are filtered and
// the window is compared from its newest end.
const OVERLAY_EVENTS = new Set(['relic-collected', 'scavenger-complete']);
const engineEvents = (events, keep) => events.filter((e) => !OVERLAY_EVENTS.has(e.type)).slice(-keep);
const withoutOverlay = (key, value) => {
  if (key.startsWith('gameType')) return undefined;
  if (key === 'recentEvents' && Array.isArray(value)) return engineEvents(value, 8);
  return value;
};
const view = (value) => JSON.stringify(value, withoutOverlay);

// The console status without anything that legitimately differs per room (ids and wall-clock stamps).
async function publicStatusAt(room) {
  const { roomId, serverTimeMs, ...rest } = await room.status();
  return view(rest);
}
