// Wave 14 / H4-01 La Llorona on the unified LAN host. Phone actions and editor requests use real loopback
// connections and public phone commands only. The engine is read directly solely to prove what it keeps
// private (its Director store and its log), never to drive play. Advancing the injected clock takes effect
// at the next packet or host tick.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import {
  SCENARIO_ID, advance, beginHold, carryAndName, openRoom, roles, slay, slayAll, sustain, toFinale, walk,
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
    assert.equal(initial.availableHaunts.length, 17);
    assert.equal(initial.availableHaunts.at(-1), 'llorona');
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
