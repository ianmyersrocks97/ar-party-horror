// Wave 14 / H4-01 La Llorona on the unified LAN host. Phone actions and editor requests use real loopback
// connections and public phone commands only. The engine is read directly solely to prove what it keeps
// private (its Director store and its log), never to drive play. Advancing the injected clock takes effect
// at the next packet or host tick.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import {
  DARKNESS_SCENARIO_ID, HUNTER_SCENARIO_ID, LEVIATHAN_SCENARIO_ID, MIRROR_COLD_MS, SCENARIO_ID, advance, attempt, beginHold,
  HANGED_SCENARIO_ID, toNoose, cutDown, MECH_SCENARIO_ID, winMech, PHARAOH_SCENARIO_ID, burnPharaoh, toPharaohStagger, carryAndName, KRAKEN_SCENARIO_ID, SHOGGOTH_SCENARIO_ID, winShoggoth, CAMAZOTZ_SCENARIO_ID, SOUND_STAMP, sound, camazotzTick, playCamazotz, MOULT_SCENARIO_ID, winMoult, krakenTick, toKrakenFinale, winKraken, openRoom, playDarknessRound, playHunterRound, playRound, roles, slay, slayAll, stepClock, stepToward, sustain, toFinale, walk,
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
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-18), 'llorona');
    assert.equal(initial.availableHaunts.at(-17), 'leviathan');
    assert.equal(initial.availableHaunts.at(-16), 'hunter');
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

      assert.equal(finale.haunt.ritual.stages, 6); // solo: six verses of the same rite
      let won;
      for (let verse = 1; verse <= 6; verse += 1) {
        const { attemptId } = await carryAndName(hero);
        assert.equal(hero.last.haunt.ritual.step, 'named');
        assert.equal(hero.last.haunt.ritual.verse, verse);
        assert.deepEqual(roles(hero.last, hero), ['caller']);
        // The light hold at the mirror is the solo circle. Credit accrues only while the lease is renewed.
        const light = await beginHold(hero, 'beginLight', 'llorona-light', 'caller', { attemptId });
        assert.equal(hero.last.haunt.ritual.step, 'light');
        if (verse === 1) {
          await hero.expectReply('finishLight', { attemptId, channelId: light.channelId }, 'RITUAL_BLOCKED'); // not 5 s yet
          assert.equal(hero.last.you.hold.id, light.channelId, 'an early finish does not cancel the hold');
        }
        await sustain(room, 5_000, light);
        assert.equal(hero.last.haunt.ritual.creditMs, 5_000);
        won = await hero.command('finishLight', { attemptId, channelId: light.channelId },
          (f) => f.haunt.phase === 'COMPLETE' || f.haunt.ritual.verse === verse + 1);
        if (verse === 6) break;
        assert.equal(won.haunt.enemies.filter((e) => e.surge).length, won.haunt.ritual.surge);
        assert.ok(won.haunt.ritual.surge > 0, 'a shadow surge rose'); // the R3 beat may refill ordinary shadows too
        const mid = await room.status();
        assert.deepEqual([mid.llorona.verse, mid.llorona.stages, mid.llorona.surge], [verse + 1, 6, won.haunt.ritual.surge]);
        const done = mid.recentEvents.filter((e) => e.type === 'VERSE_DONE').at(-1);
        assert.deepEqual([done.verse, done.of, done.surge], [verse, 6, won.haunt.ritual.surge]);
        await slayAll(room, hero);
      }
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

      let { attemptId } = await carryAndName(hero);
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
      const channels = [circle, lit];

      // The circle takes the Sanity (1 per 3 s). The caller is not in it. Neither meter reaches the other seat.
      assert.ok(holder.last.you.sanity < 100, 'the circle holder lost Sanity');
      assert.equal(hero.last.you.sanity, 100);
      for (const frame of [...hero.frames, ...holder.frames].filter((f) => f.type === 'snapshot')) {
        assert.ok(!JSON.stringify(frame.players).match(/"(sanity|hp)"/));
      }
      let channelId = lit.channelId;
      let won;
      for (let verse = 1; verse <= 5; verse += 1) {
        won = await hero.command('finishLight', { attemptId, channelId },
          (f) => f.haunt.phase === 'COMPLETE' || f.haunt.ritual.verse === verse + 1);
        if (verse === 5) break;
        // The surge must die before the light can be raised again. An unrenewed circle lease lapses meanwhile.
        await slayAll(room, hero);
        ({ attemptId } = await carryAndName(hero));
        await holder.snapshot((f) => f.at === hero.last.at && f.haunt.ritual.step === 'named', 'holder sees the next verse');
        const again = holder.last.you.hold
          ? { phone: holder, channelId: holder.last.you.hold.id }
          : await beginHold(holder, 'beginCircle', 'llorona-circle', 'circle');
        const light = await beginHold(hero, 'beginLight', 'llorona-light', 'caller', { attemptId });
        await holder.snapshot((f) => f.haunt.ritual.step === 'light', 'circle sees the light');
        channels.push(again, light);
        await sustain(room, 5_000, again, light);
        channelId = light.channelId;
      }
      assert.equal(won.llorona.outcome, 'LLORONA_BANISHED');
      const end = await holder.snapshot((f) => f.haunt.phase === 'COMPLETE', 'party win');
      assert.equal(end.you.hold, null);
      assert.equal(end.llorona.outcome, 'LLORONA_BANISHED');
      for (const viewer of seats) {
        const received = JSON.stringify(viewer.frames);
        for (const { phone, channelId } of channels) {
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
      const beat = await advance(room, hero, 15_000); // the first finale beat sends one lie per able seat quota
      await other.snapshot((f) => f.at >= beat.at, 'peer beat');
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
      assert.deepEqual(Object.keys(rite).sort(), ['attempt', 'caller', 'creditMs', 'intensity', 'lastAt', 'stage', 'step', 'verse']);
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
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-17), 'leviathan');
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

// ---------------------------------------------------------------------------------------------------------------
// H3-02 Hunter ("No more hiding"). Two phones minimum: one holds the mirror at spine, the other tags from mouth.
// The bot in the support file plays every round from public frames and steps the injected clock, so the 85 s cold
// mirror in R3 costs 170 half-second steps, not 85 s. The engine is read directly only to prove what it keeps private:
// the Director store (hunter node, noise table, ping), its log and its party snapshot.
const HUNTER_GAME_TYPE = 'scavenger_hunt';
// Same public R1 and R2 history. The hidden hunter spawns on a different node for each pair.
const HUNTER_NONCES = [11, 13];

// reportMotion and reportPose are host observations, never phone verbs. No verb takes a damage, a time, a count of
// tags, a node of the hunter or a noise. The delayed answers carry only public ids (revealId, freezeId).
const BAD_HUNTER = [
  ['beginMirror', { revealId: 'reveal-1' }], ['beginMirror', { nodeId: 'spine' }], ['beginMirror', { channelId: 'c1' }],
  ['tagHunter'], ['tagHunter', { revealId: ' ' }], ['tagHunter', { revealId: 7 }],
  ['tagHunter', { revealId: 'reveal-1', count: 3 }], ['tagHunter', { revealId: 'reveal-1', nodeId: 'mouth' }],
  ['tagHunter', { revealId: 'reveal-1', damage: 999 }], ['tagHunter', { revealId: 'r'.repeat(129) }],
  ['beginThaw'], ['beginThaw', { targetId: 'p1' }], ['beginThaw', { freezeId: 'freeze-1' }],
  ['beginThaw', { targetId: ' ', freezeId: 'freeze-1' }], ['beginThaw', { targetId: 'p1', freezeId: ' ' }],
  ['beginThaw', { targetId: 'p1', freezeId: 'freeze-1', durationMs: 1 }],
  ['beginThaw', { targetId: 'p1', freezeId: 'freeze-1', channelId: 'c1' }],
  ['finishThaw'], ['finishThaw', { channelId: ' ' }], ['finishThaw', { channelId: 'c1', targetId: 'p1' }],
  ['finishThaw', { channelId: 'c1', freezeId: 'freeze-1' }], ['finishThaw', { channelId: 'c1', creditMs: 2_000 }],
  ['strike', { targetId: 'hunter', weapon: 'sword' }], ['strike', { targetId: 'hunter', damage: 999 }],
  ['strike', { targetId: 'hunter', amount: 20 }], ['strike', { weapon: 'sword' }], ['strike'],
  ['sidestep', { targetId: 'hunter' }], ['revive'], ['move'],
  ['useItem'], ['useItem', { itemId: 'throwable-1' }], ['useItem', { targetId: 'hatchling-001' }],
  ['useItem', { itemId: 'throwable-1', targetId: 'hatchling-001', stunMs: 99_999 }],
  ['hitHunter', { amount: 20 }], ['revealHunter'], ['pingHunter', { nodeId: 'hall' }], ['setNoise', { nodeId: 'hall' }],
  ['freezeBeam', { targetId: 'p1' }], ['thaw', { targetId: 'p1' }], ['finishMirror'], ['tag'], ['mirror'],
  ['beginSeal'], ['beginClear', { nodeId: 'hall' }], ['beginCircle'], ['speakTrueName'], ['beginBoard'],
  ['beginWard'], ['placeWard'], ['beginBanish'], ['beginWipe'],
];

// What a seat, the TV and the console can read must hold none of the private hunt: the Director store, the nonce,
// the noise table, the ping, the hidden node, the stillness clock, the beam immunity clock or the replay keys.
const HUNTER_KEYS = /"(matchNonce|privateLog|director|hunterNodeId|noise|ping|patrolIdx|beamImmuneUntil|stillSince|lastSampleAt|lastStill|poseWindow)":/;
const PRIVATE_LOG_TYPES = ['hunter-moved', 'hunter-spawned', 'item-picked-up'];

describe('Wave 14 LAN / hunter', () => {
  test('direct startup, new match draw on switch, strict command allowlist', async (t) => {
    const randomInt = crypto.randomInt;
    let nextNonce = 1000;
    t.mock.method(crypto, 'randomInt', (...args) =>
      args[0] === 1 && args[1] === 0x7fffffff ? ++nextNonce : randomInt(...args));
    const room = await openRoom(t, 'hunter', { matchNonce: undefined });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-16), 'hunter');
    assert.equal(initial.hauntType, 'hunter');
    assert.equal(initial.scenarioId, HUNTER_SCENARIO_ID);
    assert.equal(initial.hunter.scenarioId, HUNTER_SCENARIO_ID);
    assert.equal(initial.leviathan, null);
    assert.equal(initial.gameType, HUNTER_GAME_TYPE);
    const nonce = room.engine.checkpoint().opts.matchNonce;
    assert.ok(nonce > 1000);
    const host = await room.join('Host');
    const switched = await room.post('switch-haunt', host, { hauntType: 'hunter' });
    assert.equal(switched.scenarioId, HUNTER_SCENARIO_ID);
    assert.equal(switched.gameType, HUNTER_GAME_TYPE);
    assert.ok(room.engine.checkpoint().opts.matchNonce > nonce, 'a switch draws a fresh private nonce');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_HUNTER]) {
      await host.expectReply(command, fields, 'BAD_COMMAND');
    }
    assert.doesNotMatch(JSON.stringify([initial, host.frames, await room.status()]), HUNTER_KEYS);
  });

  test('a lobby switch to the Hunter and away keeps the public lobby order and clears its status', async (t) => {
    const room = await openRoom(t, 'minotaur');
    const host = await room.join('Host');
    const lobby = await room.status();
    assert.equal(lobby.availableHaunts.indexOf('hunter'), 18);
    assert.equal(lobby.hunter, null);
    const to = await room.post('switch-haunt', host, { hauntType: 'hunter' });
    assert.equal(to.hauntType, 'hunter');
    assert.equal(to.scenarioId, HUNTER_SCENARIO_ID);
    assert.equal((await room.status()).hunter.scenarioId, HUNTER_SCENARIO_ID);
    await room.post('switch-haunt', host, { hauntType: 'leviathan' });
    assert.equal((await room.status()).hunter, null);
  });

  test('solo is impossible: declared in the lobby, refused at begin, never reached by a second seat leaving', {
    timeout: 30_000,
  }, async (t) => {
    const room = await openRoom(t, 'hunter', { matchNonce: NONCE });
    const hero = await room.join('Alone');
    assert.equal(hero.last.haunt.soloRule, 'impossible');
    assert.equal(hero.last.haunt.soloNotice, 'solo: impossible');
    assert.equal(hero.last.haunt.hunter.maxHp, 200, 'the solo value (100) never applies');
    const lobby = (await room.status()).hunter;
    assert.equal(lobby.soloRule, 'impossible');
    assert.equal(lobby.soloNotice, 'solo: impossible');
    await hero.expectReply('begin', {}, 'SOLO_IMPOSSIBLE');
    assert.equal(hero.last.haunt.phase, 'LOBBY');
    assert.equal((await room.status()).phase, 'LOBBY');
    await room.join('Partner');
    await hero.snapshot((f) => f.haunt.soloNotice === null, 'the notice clears with a second seat');
    const begun = await hero.phase('begin', 'PREP');
    assert.equal(begun.haunt.soloRule, 'impossible');
    assert.equal(begun.haunt.soloNotice, null);
    assert.equal(begun.haunt.hunter.maxHp, 200);
    assert.equal(begun.haunt.hunter.present, false);
    assert.equal(begun.haunt.floorItems[0].count, 2, 'one spent throwable per seat waits at hall');
  });

  test('phone rejections: the mirror, the tag, the thaw and the hunter refuse outside their phase, node and state', {
    timeout: 120_000,
  }, async (t) => {
    const room = await openRoom(t, 'hunter', { matchNonce: NONCE });
    const mirror = await room.join('Mirror');
    const tagger = await room.join('Tagger');
    const phones = [mirror, tagger];
    await mirror.phase('begin', 'PREP');
    await mirror.expectReply('pickupItem', { itemId: 'no-such-item' }, 'ITEM_UNAVAILABLE');
    await mirror.expectReply('beginMirror', {}, 'WRONG_PHASE');
    await mirror.expectReply('tagHunter', { revealId: 'reveal-1' }, 'WRONG_PHASE');
    await mirror.expectReply('strike', { targetId: 'hunter' }, 'WRONG_PHASE');
    await mirror.expectReply('beginThaw', { targetId: tagger.id, freezeId: 'freeze-1' }, 'WRONG_PHASE');
    await mirror.phase('start', 'R1');
    await mirror.expectReply('beginMirror', {}, 'WRONG_PHASE');
    await mirror.expectReply('tagHunter', { revealId: 'reveal-1' }, 'WRONG_PHASE');
    await mirror.expectReply('sidestep', {}, 'NO_CHARGE');
    await mirror.expectReply('strike', { targetId: 'no-such-target' }, 'NOT_IN_WAVE');
    assert.deepEqual(await playHunterRound(room, phones, 'R1'), []);
    await mirror.phase('skipBreather', 'R2');
    await mirror.expectReply('beginMirror', {}, 'HUNTER_ABSENT');
    await mirror.expectReply('strike', { targetId: 'hunter' }, 'HUNTER_ABSENT');
    await mirror.expectReply('tagHunter', { revealId: 'reveal-1' }, 'NOT_AT_TAG_NODE');
    assert.deepEqual(await playHunterRound(room, phones, 'R2', { until: (f) => f.haunt.hunter.present }), []);
    // The hunter is here but invulnerable and camouflaged. Every probe answers the same near or far.
    assert.equal(mirror.last.haunt.hunter.invulnerable, true);
    assert.equal(mirror.last.haunt.hunter.nodeId, null);
    await mirror.expectReply('strike', { targetId: 'hunter' }, 'HUNTER_INVULNERABLE');
    await mirror.expectReply('beginThaw', { targetId: tagger.id, freezeId: 'freeze-1' }, 'NOT_FROZEN');
    await mirror.expectReply('finishThaw', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    await mirror.expectReply('holdAck', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    assert.deepEqual(await playHunterRound(room, phones, 'R2'), []);
    assert.equal(mirror.last.haunt.phase, 'BREATHER_2');
    const finale = await mirror.phase('skipBreather', 'R3');
    assert.equal(finale.haunt.hunter.present, true);
    assert.equal(finale.haunt.hunter.nodeId, null);
    assert.equal(finale.haunt.hunter.revealed, false);
    assert.equal(finale.haunt.mirrorOpensInMs, MIRROR_COLD_MS);
    // The cold clock is public and the same answer wherever the hero stands.
    await mirror.expectReply('beginMirror', {}, 'MIRROR_COLD');
    await stepToward(mirror, 'spine');
    await stepClock(room, phones);
    assert.equal(mirror.last.haunt.mirrorOpensInMs, MIRROR_COLD_MS - 500);
    await stepToward(mirror, 'spine');
    assert.equal(mirror.last.you.nodeId, 'spine');
    await mirror.expectReply('beginMirror', {}, 'MIRROR_COLD');
    await walk(tagger, 'hall');
    await tagger.expectReply('strike', { targetId: 'hunter' }, 'HUNTER_HIDDEN'); // near or far, the same answer
    await tagger.expectReply('tagHunter', { revealId: 'reveal-1' }, 'NOT_AT_TAG_NODE');
    await walk(tagger, 'mouth');
    await tagger.expectReply('tagHunter', { revealId: 'reveal-1' }, 'HUNTER_HIDDEN');
    await tagger.expectReply('strike', { targetId: 'hunter' }, 'HUNTER_HIDDEN');
    assert.equal(tagger.last.haunt.hunter.nodeId, null);
  });

  describe('campaign', () => {
    test('duo: the mirror holder and the tagger win R1-R3 through real WebSockets, with the cold mirror stepped not waited', {
      timeout: 180_000,
    }, async (t) => {
      const room = await openRoom(t, 'hunter', { matchNonce: NONCE });
      const mirror = await room.join('Mirror');
      const tagger = await room.join('Tagger');
      const phones = [mirror, tagger];
      const begun = await mirror.phase('begin', 'PREP');
      assert.equal(begun.haunt.soloRule, 'impossible');
      assert.equal(begun.haunt.soloNotice, null);
      await mirror.phase('start', 'R1');
      assert.deepEqual(mirror.last.haunt.enemies.map((e) => e.id), ['hatchling-001', 'hatchling-002', 'hatchling-003']);
      assert.equal(mirror.last.haunt.hunter.present, false);
      assert.deepEqual(await playHunterRound(room, phones, 'R1'), []);
      assert.equal(mirror.last.haunt.phase, 'BREATHER_1');
      assert.equal((await mirror.phase('skipBreather', 'R2')).haunt.enemies.length, 2);
      assert.deepEqual(await playHunterRound(room, phones, 'R2'), []);
      assert.equal(mirror.last.haunt.phase, 'BREATHER_2');
      const practice = room.engine.getLog().filter((e) => e.type === 'hunter-tagged');
      assert.deepEqual(practice.map((e) => e.practice), [true], 'the practice tag cleared R2');

      const finale = await mirror.phase('skipBreather', 'R3');
      assert.equal(finale.haunt.hunter.hp, 200);
      assert.equal(finale.haunt.hunter.recoveries, 0);
      assert.equal(finale.haunt.mirrorOpensInMs, MIRROR_COLD_MS);
      assert.equal(finale.haunt.enemies.length, 2, 'N hatchlings');
      let firstHold = null;
      const seen = { revealed: 0, hidden: 0, pinned: 0 };
      assert.deepEqual(await playHunterRound(room, phones, 'R3', {
        onTick: async () => {
          const { hunter } = mirror.last.haunt;
          if (mirror.last.you.hold && firstHold === null) firstHold = mirror.last.at - finale.at;
          if (hunter.pinned) seen.pinned += 1;
          seen[hunter.revealed ? 'revealed' : 'hidden'] += 1;
          assert.equal(hunter.nodeId !== null, hunter.revealed, 'the hunter node is public only while revealed');
        },
      }), []);
      assert.ok(firstHold >= MIRROR_COLD_MS, `the mirror opened at ${firstHold} ms`);
      assert.ok(seen.hidden > 100 && seen.revealed > 3 && seen.pinned > 0, JSON.stringify(seen));

      const won = mirror.last;
      assert.equal(won.haunt.phase, 'COMPLETE');
      assert.equal(won.haunt.outcome, 'HUNTER_EXPOSED');
      assert.equal(won.you.hold, null);
      const tags = room.engine.getLog().filter((e) => e.type === 'hunter-tagged' && !e.practice);
      assert.equal(tags.length, 3);
      assert.deepEqual(new Set(tags.map((e) => e.mirrorHolderId)), new Set([mirror.id]));
      assert.ok(tags.every((e) => e.playerId === tagger.id));
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.hunter.outcome, 'HUNTER_EXPOSED');
      assert.equal(status.hunter.soloRule, 'impossible');
      assert.ok(status.recentEvents.some((e) => e.type === 'complete'));
      const end = await tagger.snapshot((f) => f.haunt.phase === 'COMPLETE', 'tagger sees the win');
      assert.equal(end.you.hold, null);
      // Hold ids and leases belong to their seat only. The console status holds no seat's private meters.
      for (const viewer of phones) {
        const other = phones.find((p) => p !== viewer);
        const mine = new Set(viewer.frames.filter((f) => f.type === 'snapshot' && f.you.hold).map((f) => f.you.hold.id));
        const theirs = JSON.stringify(other.frames.map((f) => (f.type === 'snapshot' ? { ...f, you: undefined } : f)));
        for (const id of mine) assert.ok(!theirs.includes(JSON.stringify(id)), `${id} leaked to ${other.name}`);
        for (const frame of viewer.frames.filter((f) => f.type === 'snapshot')) {
          assert.ok(!JSON.stringify(frame.players).match(/"(hp|sanity|inventory|hold|lease\w*|channelId)"/));
        }
      }
      assert.ok(mirror.frames.some((f) => f.type === 'snapshot' && f.you.hold?.kind === 'mirror'), 'the mirror hold was seen');
      assert.doesNotMatch(JSON.stringify(status), /"(sanity|inventory|hold|you|channelId|leaseExpiresAt)"/);
    });
  });

  describe('privacy', () => {
    test('the noise table, the ping, the hidden node and the Director never reach any phone, the TV, status, the party snapshot or the logs', {
      timeout: 180_000,
    }, async (t) => {
      const room = await openRoom(t, 'hunter', { matchNonce: NONCE });
      const mirror = await room.join('Mirror');
      const tagger = await room.join('Tagger');
      const phones = [mirror, tagger];
      const reads = [];
      let secretSeen = 0;
      let noiseSeen = 0;
      let lastWire = '';
      let hiddenWhileSecret = 0;
      let revealedWhileSecret = 0;
      const sample = async () => {
        const director = room.engine.getDirectorSnapshot().director;
        const hunter = tagger.last.haunt.hunter;
        if (director.hunterNodeId) {
          secretSeen += 1;
          if (hunter.revealed) {
            revealedWhileSecret += 1;
            assert.equal(hunter.nodeId, director.hunterNodeId, 'the authorized disclosure is the Director truth');
          } else {
            hiddenWhileSecret += 1;
            assert.equal(hunter.nodeId, null);
          }
        }
        if (director.noise.length > 0) noiseSeen += 1;
        const text = JSON.stringify([await room.status(), room.engine.getSnapshot(null), room.engine.getLog(), room.engine.getRecentLog(12),
          phones.map((p) => p.frames.concat(p.events))]);
        assert.doesNotMatch(text, HUNTER_KEYS);
        reads.push(text.length);
        lastWire = text;
      };
      await mirror.phase('begin', 'PREP');
      await mirror.phase('start', 'R1');
      let ticks = 0;
      const onTick = async () => { if (++ticks % 15 === 0 || (tagger.last.haunt.hunter.revealed && ticks % 3 === 0)) await sample(); };
      await playHunterRound(room, phones, 'R1', { onTick });
      await mirror.phase('skipBreather', 'R2');
      await playHunterRound(room, phones, 'R2', { onTick });
      await mirror.phase('skipBreather', 'R3');
      await playHunterRound(room, phones, 'R3', { onTick });
      await sample();
      assert.ok(reads.length >= 12, 'sampled across the whole campaign');
      assert.ok(hiddenWhileSecret >= 8 && revealedWhileSecret >= 1 && noiseSeen >= 3, `non-vacuous ${hiddenWhileSecret}/${revealedWhileSecret}/${noiseSeen}`);
      assert.ok(!lastWire.includes(String(NONCE)), 'nonce on the wire');
      // The public log carries only public outcomes. The hunter's path, spawn and every item id stay in the private log.
      const types = new Set(room.engine.getLog().map((e) => e.type));
      for (const secret of PRIVATE_LOG_TYPES) assert.ok(!types.has(secret), secret);
      assert.ok(types.has('hunter-arrived') && types.has('hunter-revealed') && types.has('hunter-tagged'));
      const privateTypes = new Set(room.engine.getPrivateLog().map((e) => e.type));
      assert.ok(privateTypes.has('hunter-moved') && privateTypes.has('hunter-spawned'), 'the private log is the one place the path exists');
      for (const phone of phones) {
        const got = JSON.stringify(phone.frames.concat(phone.events));
        assert.ok(!got.includes('hunter-moved') && !got.includes('hunter-spawned'));
      }
      assert.ok(secretSeen >= 12, `sampled while the hunter existed (${secretSeen})`);
    });

    test('two actions in the same millisecond tie on ordinal player id, with no seeded draw, and the ping stays on the Director', {
      timeout: 60_000,
    }, async (t) => {
      const pings = [];
      for (const nonce of HUNTER_NONCES) {
        const room = await openRoom(t, 'hunter', { matchNonce: nonce });
        const first = await room.join('First');
        const second = await room.join('Second');
        const phones = [first, second];
        await first.phase('begin', 'PREP');
        await first.phase('start', 'R1');
        // hall touches hatchling-001 at corner-a, hall-fork touches hatchling-003 at spine: two accepted strikes at one instant.
        await walk(second, 'hall-fork');
        await stepClock(room, phones, 1_000);
        const mark = room.engine.getDirectorSnapshot().director.noise.length;
        assert.equal(mark, 0);
        // Both frames are sent before either reply is awaited, and the injected clock does not move between them.
        const gone = (id) => (f) => !f.haunt.enemies.some((e) => e.id === id);
        const hits = await Promise.all([
          attempt(first, 'strike', { targetId: 'hatchling-001' }, gone('hatchling-001')),
          attempt(second, 'strike', { targetId: 'hatchling-003' }, gone('hatchling-003')),
        ]);
        assert.deepEqual(hits.map((h) => h.ok), [true, true]);
        const { noise, ping } = room.engine.getDirectorSnapshot().director;
        assert.deepEqual(noise.map((n) => n.id).sort(), [first.id, second.id].sort());
        assert.equal(new Set(noise.map((n) => n.at)).size, 1, 'both records share one instant');
        assert.equal(ping.pid, [first.id, second.id].sort()[0], 'ordinal-first, never a draw');
        pings.push(ping.pid);
        const wire = JSON.stringify([await room.status(), room.engine.getSnapshot(null), room.engine.getLog(), phones.map((p) => p.frames.concat(p.events))]);
        assert.doesNotMatch(wire, HUNTER_KEYS);
      }
      assert.equal(new Set(pings.map((p) => p.replace(/\D/g, ''))).size >= 1, true);
    });

    test('identical public history with a different nonce gives identical unauthorized views until the first tell names a target', {
      timeout: 120_000,
    }, async (t) => {
      const runs = [];
      for (const nonce of HUNTER_NONCES) {
        const room = await openRoom(t, 'hunter', { matchNonce: nonce });
        const mirror = await room.join('Mirror');
        const tagger = await room.join('Tagger');
        const phones = [mirror, tagger];
        await mirror.phase('begin', 'PREP');
        await mirror.phase('start', 'R1');
        await playHunterRound(room, phones, 'R1');
        await mirror.phase('skipBreather', 'R2');
        await playHunterRound(room, phones, 'R2');
        // Both heroes stand at mouth, so all three far nodes are open to the hidden hunter: the nonce picks one.
        await walk(mirror, 'mouth');
        await walk(tagger, 'mouth');
        await mirror.phase('skipBreather', 'R3');
        const at0 = mirror.last.at;
        const samples = [];
        // The hunter makes its first private move at +3000. Its first melee check (the first public tell that can name
        // a target) is at +6000, so everything up to +5500 is public history that does not depend on the secret.
        for (let n = 0; n <= 11; n += 1) {
          if (n > 0) await stepClock(room, phones);
          samples.push({
            offset: mirror.last.at - at0,
            watcher: view(tagger.last),
            status: await publicStatusAt(room),
            party: view(room.engine.getSnapshot(null)),
            log: JSON.stringify([engineEvents(room.engine.getLog(), Infinity), engineEvents(room.engine.getRecentLog(12), 8)]),
          });
        }
        const director = room.engine.getDirectorSnapshot().director;
        const spawn = director.privateLog.find((e) => e.type === 'hunter-spawned' && e.phase === 'R3');
        assert.deepEqual(spawn.pool, ['corner-a', 'corner-b', 'tribute-door']);
        runs.push({ nonce, samples, spawned: spawn.nodeId, moved: director.privateLog.filter((e) => e.type === 'hunter-moved').length });
      }
      const [a, b] = runs;
      assert.equal(a.samples.length, 12);
      assert.ok(a.samples.at(-1).offset < 6_000, 'sampled before the first melee check');
      for (let i = 0; i < a.samples.length; i += 1) {
        const [left, right] = [a.samples[i], b.samples[i]];
        assert.equal(left.offset, right.offset);
        assert.equal(left.watcher, right.watcher, `another phone at +${left.offset}`);
        assert.equal(left.status, right.status, `status at +${left.offset}`);
        assert.equal(left.party, right.party, `party snapshot at +${left.offset}`);
        assert.equal(left.log, right.log, `log at +${left.offset}`);
        assert.ok(!left.watcher.includes('"hunter-moved"'));
      }
      // Non-vacuous: the secret exists, differs, and the hidden hunter really walked in both runs.
      assert.notEqual(a.spawned, b.spawned, 'the hidden hunters spawned on different nodes');
      assert.ok(a.moved >= 1 && b.moved >= 1, 'the hunter moved privately while the views stayed equal');
      assert.notEqual(a.nonce, b.nonce);
    });
  });
});

// A seat's stillness is derived by the host from its pose stream and forwarded to the engine. The phone never says it.
// Everything below is driven by poseUpdate frames from real WebSockets; the engine is read only for its Director store.
describe('Wave 14 LAN / hunter / host-derived stillness', () => {
  async function toHunterArrival(t, nonce) {
    const room = await openRoom(t, 'hunter', { matchNonce: nonce });
    const still = await room.join('Still');
    const fighter = await room.join('Fighter');
    const phones = [still, fighter];
    await still.phase('begin', 'PREP');
    await still.phase('start', 'R1');
    await playHunterRound(room, phones, 'R1');
    await still.phase('skipBreather', 'R2');
    await playHunterRound(room, phones, 'R2', { until: (f) => f.haunt.hunter.present });
    return { room, still, fighter, phones };
  }

  test('two moving pose samples restart the 2 s of stillness that clears a ping; a phone cannot claim it', {
    timeout: 60_000,
  }, async (t) => {
    const room = await openRoom(t, 'hunter', { matchNonce: NONCE });
    const broken = await room.join('Broken');
    const steady = await room.join('Steady');
    const phones = [broken, steady];
    await broken.phase('begin', 'PREP');
    await broken.phase('start', 'R1');
    await walk(steady, 'hall-fork');
    await stepClock(room, phones, 1_000);
    await broken.pose('hall');
    await steady.pose('hall-fork');
    // hall touches hatchling-001 at corner-a, hall-fork touches hatchling-003 at spine: two accepted strikes at one instant.
    const gone = (id) => (f) => !f.haunt.enemies.some((e) => e.id === id);
    await Promise.all([
      attempt(broken, 'strike', { targetId: 'hatchling-001' }, gone('hatchling-001')),
      attempt(steady, 'strike', { targetId: 'hatchling-003' }, gone('hatchling-003')),
    ]);
    const pinged = () => room.engine.getDirectorSnapshot().director.noise.map((n) => n.id).sort();
    assert.deepEqual(pinged(), [broken.id, steady.id].sort());
    const timeline = [];
    for (let k = 1; k <= 8; k += 1) {
      await stepClock(room, phones);
      await steady.pose('hall-fork');
      if (k === 3) {
        // Two moving samples one after the other: the stillness clock restarts from nothing.
        await broken.pose('hall', { dx: 0.3 });
        await broken.pose('hall');
      } else await broken.pose('hall');
      timeline.push(pinged());
    }
    // steady: still since the strike, so its record was cleared 2000 ms later (k = 4) and stays gone.
    // broken: moving at k = 3, still again from k = 4, so its record is cleared 2000 ms after THAT (k = 8).
    assert.deepEqual(timeline[2], [broken.id, steady.id].sort(), 'both records stand at +1500');
    assert.deepEqual(timeline[3], [broken.id], 'steady proved 2 s of stillness; broken moved');
    assert.deepEqual(timeline[6], [broken.id], 'the moving samples restarted the broken seat\'s 2 s');
    assert.deepEqual(timeline[7], [], 'and 2 s of fresh stillness clears it');
    // Claiming stillness is not a phone verb. It never reaches the engine however it is phrased.
    await broken.expectReply('reportMotion', { isStill: true }, 'BAD_COMMAND');
    await broken.expectReply('reportPose', { still: true }, 'BAD_COMMAND');
    await broken.expectReply('reportMotion', { isStill: true, steadyMs: 600_000 }, 'BAD_COMMAND');
    assert.doesNotMatch(JSON.stringify([await room.status(), room.engine.getSnapshot(null), room.engine.getLog()]), HUNTER_KEYS);
  });

  async function stillAtHall(t, nonce, { breakAt = false } = {}) {
    const run = await toHunterArrival(t, nonce);
    const { room, still, fighter, phones } = run;
    await walk(still, 'hall');
    await walk(fighter, 'mouth');
    await still.pose('hall');
    let tell = null;
    let broke = false;
    for (let tick = 0; tick < 60 && !(tell && still.last.at >= tell.impactAt + 500); tick += 1) {
      await stepClock(room, phones);
      await still.pose('hall');
      const beam = still.last.haunt.attacks.find((a) => a.kind === 'hunter-beam' && a.targetId === still.id);
      if (beam && !tell) tell = { id: beam.id, impactAt: still.last.at + beam.hitInMs };
      if (beam && breakAt && !broke) {
        broke = true;
        await still.pose('hall', { dx: 0.3 });
        await still.pose('hall');
      }
      if (still.last.you.downed) assert.fail('the stillness seat was downed before the beam resolved');
    }
    assert.ok(tell, 'the hunter beamed the hero it could see standing still');
    return { ...run, tell };
  }

  test('a hero host-proven still in sight is frozen when the beam lands; the roster shows the freeze id and the verbs refuse', {
    timeout: 60_000,
  }, async (t) => {
    const { room, still, fighter, tell } = await stillAtHall(t, HUNTER_NONCES[0]);
    const resolved = room.engine.getLog().find((e) => e.type === 'attack-resolved' && e.id === tell.id);
    assert.equal(resolved.outcome, 'hit');
    assert.equal(resolved.targetId, still.id);
    assert.ok(still.last.you.frozen, 'the beam landed');
    assert.equal(fighter.last.players.find((p) => p.id === still.id).frozen.freezeId, still.last.you.frozen.freezeId);
    await still.expectReply('strike', { targetId: 'hatchling-001' }, 'FROZEN');
    await still.expectReply('move', { toNodeId: 'hall-fork' }, 'FROZEN');
    // The hunter's own node never rode along with the beam tell.
    assert.doesNotMatch(JSON.stringify(still.frames.concat(fighter.frames).flatMap((f) => (f.type === 'snapshot' ? [f.haunt.attacks] : []))), /"nodeId"/);
    assert.equal((await room.status()).players.find((p) => p.id === still.id).frozen.freezeId, still.last.you.frozen.freezeId);
  });

  test('a teammate at the same node thaws a frozen hero: a stale freeze id is refused, the hold needs its full 2 s', {
    timeout: 60_000,
  }, async (t) => {
    const { room, still, fighter } = await stillAtHall(t, HUNTER_NONCES[0]);
    const { freezeId } = still.last.you.frozen;
    await walk(fighter, 'hall');
    await fighter.expectReply('beginThaw', { targetId: still.id, freezeId: 'freeze-99' }, 'STALE_FREEZE');
    await fighter.expectReply('beginThaw', { targetId: fighter.id, freezeId }, 'NOT_FROZEN');
    const begun = await fighter.command('beginThaw', { targetId: still.id, freezeId }, (f) => f.you.hold?.kind === 'thaw');
    const { id: channelId } = begun.you.hold;
    assert.ok(fighter.last.players.find((p) => p.id === fighter.id).roles.thawer);
    await still.snapshot((f) => f.haunt.thaws.some((th) => th.targetId === still.id), 'the frozen seat sees the thaw');
    assert.equal(still.last.you.hold, null, 'the thawer\'s hold id is not the frozen hero\'s');
    assert.ok(!JSON.stringify(still.frames).includes(JSON.stringify(channelId)), 'the thaw channel id stayed on its seat');
    await fighter.expectReply('finishThaw', { channelId }, 'HOLD_TOO_SHORT');
    assert.equal(fighter.last.you.hold.id, channelId, 'an early finish does not cancel the hold');
    await sustain(room, 2_000, { phone: fighter, channelId });
    const thawed = await fighter.command('finishThaw', { channelId }, (f) => f.you.hold === null);
    assert.equal(thawed.players.find((p) => p.id === still.id).frozen, null);
    await still.snapshot((f) => f.you.frozen === null, 'the thawed seat is free');
  });

  test('two moving pose samples during the lock break the beam: the same hunt, the same hero, no freeze', {
    timeout: 60_000,
  }, async (t) => {
    const { room, still, tell } = await stillAtHall(t, HUNTER_NONCES[0], { breakAt: true });
    const resolved = room.engine.getLog().find((e) => e.type === 'attack-resolved' && e.id === tell.id);
    assert.equal(resolved.outcome, 'broken');
    assert.equal(still.last.you.frozen, null);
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

// ---------------------------------------------------------------------------------------------------------------
// H1-01 The Darkness ("Burn the Darkness"). Solo is legal (and declared hard). There is no hidden schedule: the only
// secrets are the match nonce, the Director log and each seat's own hold id, HP, Sanity, tracking and burn cooldown.
const DARKNESS_GAME_TYPE = 'zombie_lava';
const DARKNESS_NONCES = [11, 804760351];

// No items, no motion report, no damage, no anchor or stage argument.
const BAD_DARKNESS = [
  ['beginBurn', { nodeId: 'hall' }], ['beginBurn', { anchorId: 'burn-1' }], ['beginBurn', { channelId: 'c1' }],
  ['beginBurn', { durationMs: 1 }], ['beginBurn', { stage: 3 }], ['finishBurn'], ['finishBurn', { channelId: ' ' }],
  ['finishBurn', { channelId: 'c1', nodeId: 'hall' }], ['finishBurn', { channelId: 'c1', creditMs: 5_000 }],
  ['strike'], ['strike', { targetId: 'darkness', damage: 999 }], ['strike', { targetId: 'darkness', amount: 20 }],
  ['strike', { targetId: 'darkness', weapon: 'sword' }], ['sidestep', { targetId: 'darkness' }], ['revive'], ['move'],
  ['pickupItem', { itemId: 'x' }], ['dropItem', { itemId: 'x' }], ['useItem', { itemId: 'x', targetId: 'y' }],
  ['hitDarkness', { amount: 20 }], ['burn'], ['extinguish'], ['relight', { nodeId: 'hall' }], ['beginSeal'], ['beginMirror'],
  ['beginWipe'], ['beginCircle'],
];

const DARKNESS_KEYS = /"(matchNonce|privateLog|director|trackingLostAtVt|burnCdUntil|strikeAt)":/;
// The zombie_lava overlay draws its own public lava from the match nonce and is not Darkness state: its events carry a
// gameType tag and share the console's recent-event window, so they are dropped and the window is read from its newest end.
const darknessEvents = (events) => events.filter((e) => e.gameType === undefined).slice(-6);
const darknessView = (value) => JSON.stringify(value, (key, v) => {
  if (key.startsWith('gameType')) return undefined;
  return key === 'recentEvents' && Array.isArray(v) ? darknessEvents(v) : v;
});

async function darknessParty(t, names, nonce = NONCE) {
  const room = await openRoom(t, 'darkness', { matchNonce: nonce });
  const phones = [];
  for (const name of names) phones.push(await room.join(name));
  return { room, phones };
}

async function winDarkness(room, phones, hooks = {}) {
  const host = phones[0];
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await playDarknessRound(room, phones, 'R1', hooks);
  assert.equal(host.last.haunt.phase, 'BREATHER_1');
  await host.phase('skipBreather', 'R2');
  await playDarknessRound(room, phones, 'R2', hooks);
  assert.equal(host.last.haunt.phase, 'BREATHER_2');
  const finale = await host.phase('skipBreather', 'R3');
  await playDarknessRound(room, phones, 'R3', hooks);
  return finale;
}

describe('Wave 14 LAN / darkness', () => {
  test('direct startup, lobby switch, solo declared, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'darkness', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-15), 'darkness');
    assert.equal(initial.hauntType, 'darkness');
    assert.equal(initial.scenarioId, DARKNESS_SCENARIO_ID);
    assert.equal(initial.darkness.scenarioId, DARKNESS_SCENARIO_ID);
    assert.equal(initial.hunter, null);
    assert.equal(initial.gameType, DARKNESS_GAME_TYPE);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    assert.match(host.last.haunt.soloRule, /before the third tag/);
    assert.equal(host.last.haunt.darkness.maxHp, 100);
    assert.equal(host.last.you.burnReadyInMs, 0);
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_DARKNESS]) await host.expectReply(command, fields, 'BAD_COMMAND');
    assert.doesNotMatch(JSON.stringify([initial, host.frames, await room.status()]), DARKNESS_KEYS);
    await room.post('switch-haunt', host, { hauntType: 'hunter' });
    assert.equal((await room.status()).darkness, null);
    const back = await room.post('switch-haunt', host, { hauntType: 'darkness' });
    assert.equal(back.scenarioId, DARKNESS_SCENARIO_ID);
    assert.equal(back.gameType, DARKNESS_GAME_TYPE);
  });

  test('phone rejections: burn and strike refuse outside their phase, node and state; a cancelled burn cools down', {
    timeout: 60_000,
  }, async (t) => {
    const { room, phones: [hero] } = await darknessParty(t, ['Alone']);
    await hero.expectReply('beginBurn', {}, 'WRONG_PHASE');
    await hero.phase('begin', 'PREP');
    await hero.expectReply('beginBurn', {}, 'WRONG_PHASE');
    await hero.phase('start', 'R1');
    await hero.expectReply('beginBurn', {}, 'WRONG_PHASE');
    await hero.expectReply('sidestep', {}, 'NO_CHARGE');
    await hero.expectReply('strike', { targetId: 'darkness' }, 'DARKNESS_UNTOUCHABLE');
    await hero.expectReply('strike', { targetId: 'no-such-target' }, 'NOT_IN_WAVE');
    await hero.expectReply('finishBurn', { channelId: 'hold-1' }, 'WRONG_PHASE');
    await playDarknessRound(room, [hero], 'R1');
    await hero.phase('skipBreather', 'R2');
    await walk(hero, 'spine');
    await hero.expectReply('beginBurn', {}, 'NOT_AT_ANCHOR');
    await walk(hero, 'hall');
    await hero.expectReply('finishBurn', { channelId: 'hold-1' }, 'NO_ACTIVE_HOLD');
    const held = await hero.command('beginBurn', {}, (f) => f.you.hold?.kind === 'burn');
    const channelId = held.you.hold.id;
    await hero.expectReply('beginBurn', {}, 'ALREADY_CHANNELLING');
    await hero.expectReply('sidestep', {}, 'ALREADY_CHANNELLING');
    await hero.expectReply('finishBurn', { channelId }, 'HOLD_TOO_SHORT');
    await hero.expectReply('finishBurn', { channelId: 'stale' }, 'STALE_CHANNEL');
    const off = await hero.command('cancel', { channelId }, (f) => f.you.hold === null);
    assert.equal(off.you.burnReadyInMs, 3_000);
    await hero.expectReply('beginBurn', {}, 'BURN_COOLDOWN');
  });

  describe('campaign', () => {
    for (const names of [['Alone'], ['Burner', 'Watcher', 'Third']]) {
      test(`${names.length} player(s) win R1-R3 through real WebSockets`, { timeout: 280_000 }, async (t) => {
        const { room, phones } = await darknessParty(t, names);
        const host = phones[0];
        const seen = { hint: 0, progress: 0, cadence: 0 };
        const finale = await winDarkness(room, phones, {
          onTick: async () => {
            const { haunt } = host.last;
            if (haunt.watcherHint !== null) seen.hint += 1;
            if (haunt.anchors.some((a) => a.burn && a.burn.progressMs > 0)) seen.progress += 1;
            if (haunt.darkness.nextStepInMs !== null && haunt.darkness.nextCheckInMs !== null) seen.cadence += 1;
          },
        });
        const solo = names.length === 1;
        assert.equal(finale.haunt.darkness.maxHp, solo ? 100 : 200);
        assert.equal(finale.haunt.anchors.every((a) => a.stages === 3 && !a.burned), true);
        assert.equal(host.last.haunt.phase, 'COMPLETE');
        assert.equal(host.last.haunt.outcome, 'DARKNESS_BURNED_OUT');
        assert.equal(host.last.haunt.burnedCount, 5);
        assert.ok(seen.progress > 5 && seen.cadence > 5, JSON.stringify(seen));
        assert.equal(seen.hint > 0, !solo, 'the watcher hint is a party rule');
        const log = room.engine.getLog();
        assert.equal(log.filter((e) => e.type === 'anchor-burned' && e.phase === 'R3').length, 5);
        assert.ok(log.some((e) => e.type === 'attack-started' && e.kind === 'runner'), 'the Darkness hunted');
        const status = await room.status();
        assert.equal(status.phase, 'COMPLETE');
        assert.equal(status.darkness.outcome, 'DARKNESS_BURNED_OUT');
        assert.equal(status.darkness.burnedCount, 5);
        assert.ok(status.players.every((p) => Number.isInteger(p.tags)), 'the tag count is public');
        assert.doesNotMatch(JSON.stringify(status), /"(sanity|hold|you|channelId|leaseExpiresAt|burnReadyInMs|trackingState)"/);
      });
    }
  });

  test('ALL-STOP and a rejoin in the middle of a burn: the hold drops, nothing is banked, the anchor burns afterwards', {
    timeout: 120_000,
  }, async (t) => {
    const { room, phones: [host, burner] } = await darknessParty(t, ['Watcher', 'Burner']);
    await host.phase('begin', 'PREP');
    await host.phase('start', 'R1');
    await playDarknessRound(room, [host, burner], 'R1');
    await walk(host, 'hall');
    await walk(burner, 'hall');
    await host.phase('skipBreather', 'R2');

    const light = async (phone) => {
      const frame = await phone.command('beginBurn', {}, (f) => f.you.hold?.kind === 'burn');
      assert.equal(roles(frame, phone).burner, true);
      return { phone, channelId: frame.you.hold.id };
    };
    const first = await light(burner);
    await sustain(room, 1_000, first);
    await host.snapshot((f) => f.haunt.anchors.some((a) => a.burn?.burnerId === burner.id && a.burn.progressMs > 0), 'peer sees the burn');
    assert.equal(roles(host.last, host).watcher, true);
    assert.match(host.last.haunt.watcherHint, /stand with the burner/);
    const generation = host.last.stopGeneration;
    await host.command('allStop', {}, (f) => f.haunt.phase === 'STOPPED');
    const stopped = await burner.snapshot((f) => f.haunt.phase === 'STOPPED', 'burner sees the stop');
    assert.equal(stopped.you.hold, null);
    assert.equal(stopped.you.burnReadyInMs, 0, 'a safety stop costs nothing');
    assert.equal(stopped.stopGeneration, generation + 1);
    await burner.expectReply('finishBurn', { channelId: first.channelId, stopGeneration: generation }, 'STALE_GENERATION');
    await burner.expectReply('beginBurn', {}, 'STOPPED');
    await host.phase('resume', 'R2');
    const anchor = () => host.last.haunt.anchors.find((a) => a.nodeId === 'hall');
    assert.equal(anchor().burned, false);
    assert.equal(anchor().burn, null);

    await burner.snapshot((f) => f.haunt.phase === 'R2', 'burner sees the resume');
    const second = await light(burner);
    await sustain(room, 1_000, second);
    await burner.disconnect();
    await host.snapshot((f) => f.haunt.anchors.every((a) => a.burn === null) &&
      f.players.some((p) => p.id === burner.id && !p.connected), 'the dropped burner loses the hold');
    const back = await room.join('Burner again', { previous: burner });
    assert.equal(back.last.you.id, burner.id);
    assert.equal(back.last.you.hold, null);
    assert.equal(back.last.you.nodeId, 'hall');
    assert.equal(anchor().burned, false);
    await back.expectReply('finishBurn', { channelId: second.channelId }, 'NO_ACTIVE_HOLD');
    // Burn again and let the ordinary player finish the round: a shambler on the node may pause it on the way.
    await light(back);
    await playDarknessRound(room, [back, host], 'R2');
    assert.equal(host.last.haunt.phase, 'BREATHER_2');
    assert.ok(room.engine.getLog().some((e) => e.type === 'anchor-burned' && e.playerId === back.id));
  });

  describe('privacy', () => {
    test('two match nonces give identical unauthorized views; hold ids, HP and tracking stay with their own seat', {
      timeout: 280_000,
    }, async (t) => {
      const runs = [];
      for (const nonce of DARKNESS_NONCES) {
        const { room, phones } = await darknessParty(t, ['Burner', 'Watcher'], nonce);
        const [burner, watcher] = phones;
        const samples = [];
        let ticks = 0;
        await winDarkness(room, phones, {
          onTick: async () => {
            if (++ticks % 8 !== 0) return;
            const { roomId, serverTimeMs, ...status } = await room.status();
            samples.push(darknessView([watcher.last.haunt, watcher.last.players, status, room.engine.getSnapshot(null),
              darknessEvents(room.engine.getLog())]));
          },
        });
        assert.equal(burner.last.haunt.phase, 'COMPLETE');
        const holds = new Set(burner.frames.filter((f) => f.type === 'snapshot' && f.you.hold).map((f) => f.you.hold.id));
        assert.ok(holds.size > 0, 'non-vacuous: the owner sees its own hold ids');
        const shared = JSON.stringify([await room.status(), room.engine.getSnapshot(null), room.engine.getLog(),
          watcher.frames.concat(watcher.events).map((f) => (f.type === 'snapshot' ? { ...f, you: undefined } : f))]);
        for (const id of holds) assert.ok(!shared.includes(JSON.stringify(id)), `hold ${id} leaked`);
        assert.doesNotMatch(shared, DARKNESS_KEYS);
        assert.ok(!shared.includes(String(804760351)), 'nonce on the wire');
        assert.ok(watcher.frames.every((f) => f.type !== 'snapshot' || f.players.every((p) => !('hp' in p) && !('trackingState' in p))));
        assert.equal(typeof watcher.last.you.hp, 'number');
        runs.push({ samples, nonce: room.engine.checkpoint().opts.matchNonce });
      }
      assert.notEqual(runs[0].nonce, runs[1].nonce, 'the secrets differ');
      assert.ok(runs[0].samples.length >= 12, `non-vacuous (${runs[0].samples.length})`);
      assert.deepEqual(runs[0].samples, runs[1].samples);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H8-02 Pharaoh ("Burn Together"). Three burners or nothing; the secrets are the swing clock, inventories and hold ids.
const BAD_PHARAOH = [
  ['beginLight'], ['beginLight', { itemId: ' ' }], ['beginLight', { itemId: 'torch-1', durationMs: 1 }],
  ['finishLight'], ['beginBurn', { itemId: 'torch-1' }], ['beginBurn', { durationMs: 1 }], ['finishBurn'],
  ['finishBurn', { channelId: 'c1', creditMs: 3_000 }], ['strike'], ['strike', { targetId: 'pharaoh', damage: 999 }],
  ['strike', { targetId: 'pharaoh', fire: true }], ['useItem', { itemId: 'x', targetId: 'y' }], ['beginSeal'], ['burn'],
];

describe('Wave 14 LAN / pharaoh', () => {
  test('direct startup, impossible solo and duo declared before start, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'pharaoh', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-14), 'pharaoh');
    assert.equal(initial.scenarioId, PHARAOH_SCENARIO_ID);
    assert.equal(initial.pharaoh.scenarioId, PHARAOH_SCENARIO_ID);
    assert.equal(initial.darkness, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.match(host.last.haunt.soloNotice, /solo: impossible/);
    assert.equal(host.last.haunt.solo.impossible, true);
    await host.expectReply('begin', {}, 'NOT_ENOUGH_PLAYERS');
    await room.join('Second');
    await host.expectReply('begin', {}, 'NOT_ENOUGH_PLAYERS');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_PHARAOH]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await room.post('switch-haunt', host, { hauntType: 'darkness' });
    assert.equal((await room.status()).pharaoh, null);
    const back = await room.post('switch-haunt', host, { hauntType: 'pharaoh' });
    assert.equal(back.scenarioId, PHARAOH_SCENARIO_ID);
    assert.equal(back.gameType, GAME_TYPE);
  });

  test('three phones win through real WebSockets; hold ids, inventories and HP stay with their own seat', {
    timeout: 200_000,
  }, async (t) => {
    const room = await openRoom(t, 'pharaoh', { matchNonce: NONCE });
    const phones = [await room.join('One'), await room.join('Two'), await room.join('Three')];
    await toPharaohStagger(room, phones);
    const mid = await room.status();
    assert.equal(mid.pharaoh.boss.staggered, true);
    assert.equal(mid.pharaoh.burnersRequired, 3);
    assert.ok(mid.players.every((p) => p.lit === true), 'a flame is public');
    const holds = await burnPharaoh(room, phones);
    assert.equal(phones[0].last.haunt.boss.outcome, 'PHARAOH_BURNED');
    const status = await room.status();
    assert.equal(status.phase, 'COMPLETE');
    assert.equal(status.pharaoh.outcome, 'PHARAOH_BURNED');
    assert.doesNotMatch(JSON.stringify(status), /"(sanity|inventory|torches|hold|you|channelId|leaseExpiresAt|trackingState|nextSwingAt)"/);
    for (const phone of phones) {
      const shared = JSON.stringify(phone.frames.filter((f) => f.type === 'snapshot').map((f) => ({ ...f, you: undefined })));
      assert.doesNotMatch(shared, /"(sanity|inventory|torches|channelId|leaseExpiresAt|matchNonce|privateLog|director|nextSwingAt)"/);
      const received = JSON.stringify(phone.frames);
      for (const other of holds.filter((h) => h.phone !== phone)) {
        assert.ok(!received.includes(JSON.stringify(other.channelId)), 'foreign channel id');
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H10-03 Mech. One seat is secretly the traitor. Nothing outside that seat's own `you` may depend on who it is.
const BAD_MECH = [
  ['beginWatch'], ['beginWatch', { targetId: ' ' }], ['beginCore', { wordIndex: 1 }], ['finishCore'], ['finishDefuse'],
  ['beginDefuse', { watchTargetId: ' ' }], ['sabotage'], ['sabotage', { kind: 'mech' }], ['sabotage', { kind: 'core', targetId: 'p1' }],
  ['strike', { targetId: 'mech', damage: 999 }], ['pickupItem', { itemId: 'x' }], ['dropItem', { itemId: 'x' }],
  ['beginLight', { itemId: 'x' }], ['accuse', { targetId: 'p1' }],
];
const MECH_NONCES = [11, 804760351];

describe('Wave 14 LAN / mech', () => {
  test('direct startup, impossible solo declared before start, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'mech', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-13), 'mech');
    assert.equal(initial.scenarioId, MECH_SCENARIO_ID);
    assert.equal(initial.mech.scenarioId, MECH_SCENARIO_ID);
    assert.equal(initial.pharaoh, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.match(host.last.haunt.soloNotice, /impossible solo: needs 4\+/);
    await host.expectReply('begin', {}, 'IMPOSSIBLE_SOLO');
    await room.join('Second');
    await host.expectReply('begin', {}, 'NOT_ENOUGH_PLAYERS');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_MECH]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await host.expectReply('sabotage', { kind: 'core' }, 'WRONG_PHASE');
    await room.post('switch-haunt', host, { hauntType: 'pharaoh' });
    assert.equal((await room.status()).mech, null);
    assert.equal((await room.post('switch-haunt', host, { hauntType: 'mech' })).scenarioId, MECH_SCENARIO_ID);
  });

  test('four phones win; swapping the hidden traitor changes no byte outside the two seats concerned', {
    timeout: 280_000,
  }, async (t) => {
    const runs = [];
    for (const nonce of MECH_NONCES) {
      const room = await openRoom(t, 'mech', { matchNonce: nonce });
      const phones = [];
      for (const name of ['One', 'Two', 'Three', 'Four']) phones.push(await room.join(name));
      const samples = [];
      let ticks = 0;
      let probed = false;
      await winMech(room, phones, async () => {
        const traitor = phones.find((p) => p.last.you.traitor);
        if (!probed && phones[0].last.haunt.phase === 'R3' && traitor) {
          probed = true;
          // Every honest seat gets the same words whoever the traitor is.
          const replies = [];
          for (const phone of phones.filter((p) => p !== traitor)) {
            const mark = phone.frames.length;
            await phone.expectReply('sabotage', { kind: 'anchor' }, 'SABOTAGE_UNAVAILABLE');
            replies.push(phone.frames.slice(mark).find((f) => f.type === 'error').message);
          }
          assert.equal(new Set(replies).size, 1);
        }
        if (++ticks % 6 !== 0) return;
        // A lease renewal refreshes only its holder: let every seat catch up with the clock before sampling.
        const now = Math.max(...phones.map((p) => p.last.at));
        await Promise.all(phones.map((p) => p.wait(`frame at ${now}`, () => p.last.at >= now)));
        const { roomId, serverTimeMs, ...status } = await room.status();
        samples.push({ status, pub: [room.engine.getSnapshot(null), room.engine.getLog()], frames: phones.map((p) => p.last) });
      });
      assert.ok(probed);
      const traitors = phones.filter((p) => p.last.you.traitor);
      assert.equal(traitors.length, 1, 'exactly one seat is told');
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.mech.outcome, 'MECH_DEFUSED');
      assert.ok(!('debrief' in status.mech), 'the console never names the traitor');
      for (const p of phones) assert.equal(p.last.haunt.debrief.traitorId, traitors[0].id, 'the end debrief reaches the phones');
      // Before the debrief the role is nowhere public.
      for (const phone of phones) {
        for (const f of phone.frames.filter((x) => x.type === 'snapshot' && x.haunt.phase !== 'COMPLETE')) {
          assert.equal(f.haunt.debrief, null);
          assert.equal(f.haunt.traitor.exposedId, null);
          if (phone !== traitors[0]) assert.equal(f.you.traitor, null);
        }
        const shared = JSON.stringify(phone.frames.map((f) => ({ ...f, you: undefined })).concat(phone.events));
        assert.doesNotMatch(shared, /"(traitorId|sabotageLeft|matchNonce|privateLog|director)":(?!"p)/);
      }
      assert.doesNotMatch(JSON.stringify(status), /"(traitorId|sabotageLeft)"/);
      for (const s of samples.filter((x) => x.status.phase !== 'COMPLETE')) {
        assert.doesNotMatch(JSON.stringify([s.status, s.pub]), /"(traitorId|sabotageLeft|matchNonce|privateLog|director)"/);
      }
      runs.push({ traitor: traitors[0].id, samples });
    }
    const [one, two] = runs;
    assert.notEqual(one.traitor, two.traitor, 'non-vacuous: the two nonces picked different seats');
    const midGame = (run) => run.samples.filter((s) => s.status.phase !== 'COMPLETE');
    assert.ok(midGame(one).length > 10);
    assert.equal(midGame(one).length, midGame(two).length, 'same number of public frames');
    const view = (run) => midGame(run).map((s) => {
      const frames = s.frames.map((f) => {
        const { at, haunt, players, you } = f;
        const id = you.id;
        return { at, haunt, players, you: id === one.traitor || id === two.traitor ? { ...you, traitor: undefined } : you };
      });
      // The quiet overlay draws its own public relics from the match nonce (not from the traitor): drop it, as for darkness.
      return JSON.stringify([s.status, s.pub, frames], (key, v) => {
        if (key === 'hauntRevision' || key.startsWith('gameType')) return undefined;
        return key === 'recentEvents' && Array.isArray(v) ? darknessEvents(v) : v;
      });
    });
    assert.deepEqual(view(one), view(two));
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H4-02 Hanged. Steadiness is host-derived from the pose stream; whispers belong to the possessed seat alone.
const BAD_HANGED = [
  ['tapNoose'], ['beginLight'], ['beginCut'], ['finishCut', { attemptId: 'a' }], ['finishCut', { channelId: 'c' }],
  ['cure'], ['cure', { targetId: ' ' }], ['holdAck', { channelId: 'c', cutting: 'yes' }],
  ['holdAck', { channelId: 'c', isStill: true }], ['beginLight', { attemptId: 'a', isStill: true }],
  ['finishCut', { channelId: 'c', attemptId: 'a', creditMs: 9999 }], ['strike', { targetId: 'hanged', damage: 999 }],
  ['pickupItem', { itemId: 'x' }],
];

describe('Wave 14 LAN / hanged', () => {
  test('direct startup, solo rule declared before start, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'hanged', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-12), 'hanged');
    assert.equal(initial.scenarioId, HANGED_SCENARIO_ID);
    assert.equal(initial.hanged.scenarioId, HANGED_SCENARIO_ID);
    assert.equal(initial.mech, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_HANGED]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await room.post('switch-haunt', host, { hauntType: 'mech' });
    assert.equal((await room.status()).hanged, null);
    assert.equal((await room.post('switch-haunt', host, { hauntType: 'hanged' })).scenarioId, HANGED_SCENARIO_ID);
  });

  test('solo wins with the second-hand cut; lifting the finger costs the rope', { timeout: 120_000 }, async (t) => {
    const room = await openRoom(t, 'hanged', { matchNonce: NONCE });
    const host = await room.join('Alone');
    await toNoose(room, [host]);
    const { attemptId } = host.last.haunt.ritual;
    const light = await beginHold(host, 'beginLight', 'hanged-light', 'light', { attemptId });
    await host.command('tapNoose', { attemptId }, (f) => f.haunt.ritual.armedBy === host.id);
    await host.command('beginCut', { attemptId }, (f) => f.you.hold?.cutting === true);
    await host.command('holdAck', { channelId: light.channelId, cutting: false }, (f) => f.haunt.ritual.attemptId !== attemptId);
    assert.equal(host.last.haunt.ritual.noose.lowered, false, 'abandoning a committed cut raises the rope');
    for (let guard = 0; !host.last.haunt.ritual.noose.lowered || host.last.you.lightCooldownRemainingMs > 0; guard += 1) {
      assert.ok(guard < 40, 'the rope never came back');
      await stepClock(room, [host], 500);
    }
    assert.equal((await cutDown(room, [host])).haunt.phase, 'COMPLETE');
    assert.equal((await room.status()).hanged.outcome, 'HANGED_CUT_DOWN');
  });

  test('duo: a moving phone drops the light, whispers stay private, light + cut + cure wins', { timeout: 120_000 }, async (t) => {
    const room = await openRoom(t, 'hanged', { matchNonce: NONCE });
    const phones = [await room.join('One'), await room.join('Two')];
    await toNoose(room, phones);
    const holder = phones.find((p) => p.id === phones[0].last.haunt.ritual.possessedId);
    const other = phones.find((p) => p !== holder);
    assert.ok(holder, 'one seat is possessed in public');
    await holder.expectReply('tapNoose', { attemptId: holder.last.haunt.ritual.attemptId }, 'POSSESSED');
    const light = await beginHold(holder, 'beginLight', 'hanged-light', 'light', { attemptId: holder.last.haunt.ritual.attemptId });
    await holder.pose('hall-fork');
    assert.equal(holder.last.you.hold?.id, light.channelId);
    const mark = holder.frames.length;
    await holder.pose('hall-fork', { dx: 0.3 });
    await holder.pose('hall-fork');
    await holder.wait('light dropped by the host-forwarded motion', () =>
      holder.frames.slice(mark).find((f) => f.type === 'snapshot' && f.you.hold === null));
    await holder.expectReply('reportMotion', { isStill: true }, 'BAD_COMMAND');

    const whispers = phones.flatMap((p) => p.frames.flatMap((f) => (f.type === 'snapshot' ? f.you.whispers : [])));
    assert.ok(whispers.length > 0, 'non-vacuous: whispers were sent');
    assert.ok(other.frames.every((f) => f.type !== 'snapshot' || f.you.whispers.every((w) => !holder.frames.some((g) =>
      g.type === 'snapshot' && g.you.whispers.some((x) => x.id === w.id)))));
    const open = JSON.stringify([await room.status(), room.engine.getSnapshot(null), room.engine.getLog(),
      phones.map((p) => [p.events, p.frames.map((f) => ({ ...f, you: undefined }))])]);
    assert.doesNotMatch(open, /claimNodeId|claimPlayerId|false-noose|fake-voice|false-name|privateLog|director|matchNonce/);

    for (let guard = 0; holder.last.you.lightCooldownRemainingMs > 0; guard += 1) {
      assert.ok(guard < 20);
      await stepClock(room, phones, 500);
    }
    assert.equal((await cutDown(room, phones)).haunt.phase, 'COMPLETE');
    const status = await room.status();
    assert.equal(status.phase, 'COMPLETE');
    assert.equal(status.hanged.outcome, 'HANGED_CUT_DOWN');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H7-02 Kraken. With four or more, one seat is secretly the traitor; only that seat's `you` may say so before the debrief.
const BAD_KRAKEN = [
  ['beginClear'], ['finishClear'], ['finishLight'], ['beginLight', { isStill: true }], ['beginLight', { durationMs: 1 }],
  ['finishLight', { channelId: 'c', hits: 3 }], ['throwWater', { itemId: ' ' }], ['throwWater', { hits: 3 }], ['sabotage'],
  ['sabotage', { targetId: ' ' }], ['strike', { targetId: 'kraken', damage: 999 }], ['beginSeal'],
];
const KRAKEN_NONCES = [12, 804760351];
const KRAKEN_HIDDEN = /"(traitorId|sabotage|debrief|gutter|matchNonce|privateLog|director|inventory|channelId|leaseExpiresAt|sanity)"/;

describe('Wave 14 LAN / kraken', () => {
  test('direct startup, impossible solo declared before start, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'kraken', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-11), 'kraken');
    assert.equal(initial.scenarioId, KRAKEN_SCENARIO_ID);
    assert.equal(initial.kraken.scenarioId, KRAKEN_SCENARIO_ID);
    assert.equal(initial.hanged, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.match(host.last.haunt.soloNotice, /impossible solo/);
    await host.expectReply('begin', {}, 'NOT_ENOUGH_PLAYERS');
    await room.join('Second');
    await host.expectReply('begin', {}, 'NOT_ENOUGH_PLAYERS');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_KRAKEN]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await room.post('switch-haunt', host, { hauntType: 'hanged' });
    assert.equal((await room.status()).kraken, null);
    assert.equal((await room.post('switch-haunt', host, { hauntType: 'kraken' })).scenarioId, KRAKEN_SCENARIO_ID);
  });

  test('four phones banish it; the thrower rests, and swapping the traitor changes no byte outside the two seats', {
    timeout: 280_000,
  }, async (t) => {
    const runs = [];
    for (const nonce of KRAKEN_NONCES) {
      const room = await openRoom(t, 'kraken', { matchNonce: nonce });
      const phones = [];
      for (const name of ['One', 'Two', 'Three', 'Four']) phones.push(await room.join(name));
      const samples = [];
      let ticks = 0;
      let probed = false;
      let rested = false;
      await winKraken(room, phones, async () => {
        const traitor = phones.find((p) => p.last.you.role === 'traitor');
        if (!probed) {
          probed = true;
          // Every honest seat gets the same words whoever the traitor is.
          const replies = [];
          for (const phone of phones.filter((p) => p !== traitor)) {
            const mark = phone.frames.length;
            await phone.expectReply('sabotage', { targetId: phones[0].id }, 'SABOTAGE_UNAVAILABLE');
            replies.push(phone.frames.slice(mark).find((f) => f.type === 'error').message);
          }
          assert.equal(new Set(replies).size, 1);
        }
        const { haunt } = phones[0].last;
        const [resting] = haunt.water.resting;
        const thrower = phones.find((p) => p.id === resting);
        if (!rested && thrower && haunt.boss.state === 'UP' && haunt.boss.burns === 1 && !haunt.deniedNode && thrower.last.you.inventory.length) {
          rested = true;
          while (thrower.last.you.nodeId !== 'mouth') assert.ok((await stepToward(thrower, 'mouth')).ok);
          await thrower.expectReply('throwWater', {}, 'THROWER_RESTING');
          assert.deepEqual((await room.status()).kraken.water.resting, [thrower.id]);
        }
        if (++ticks % 6 !== 0) return;
        const now = Math.max(...phones.map((p) => p.last.at));
        await Promise.all(phones.map((p) => p.wait(`frame at ${now}`, () => p.last.at >= now)));
        const { roomId, serverTimeMs, ...status } = await room.status();
        samples.push({ status, pub: [room.engine.getSnapshot(null), room.engine.getLog()], frames: phones.map((p) => p.last) });
      });
      assert.ok(probed && rested, 'both probes ran');
      const traitors = phones.filter((p) => p.last.you.role === 'traitor');
      assert.equal(traitors.length, 1, 'exactly one seat is told');
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.kraken.outcome, 'KRAKEN_BANISHED');
      assert.doesNotMatch(JSON.stringify(status), KRAKEN_HIDDEN);
      for (const p of phones) assert.equal(p.last.haunt.debrief.traitorId, traitors[0].id, 'the end debrief reaches the phones');
      for (const phone of phones) {
        for (const f of phone.frames.filter((x) => x.type === 'snapshot' && x.haunt.phase !== 'COMPLETE')) {
          assert.equal(f.haunt.debrief, null);
          if (phone !== traitors[0]) {
            assert.notEqual(f.you.role, 'traitor');
            assert.equal(f.you.sabotage, null);
          }
        }
        const shared = JSON.stringify(phone.frames.map((f) => ({ ...f, you: undefined, haunt: f.haunt && { ...f.haunt, debrief: null } })).concat(phone.events));
        assert.doesNotMatch(shared, /"(traitorId|matchNonce|privateLog|director)"|"traitor"/);
      }
      for (const s of samples.filter((x) => x.status.phase !== 'COMPLETE')) {
        assert.doesNotMatch(JSON.stringify([s.status, s.pub]), /"(traitorId|matchNonce|privateLog|director)"|"traitor"/);
      }
      runs.push({ traitor: traitors[0].id, samples });
    }
    const [one, two] = runs;
    assert.notEqual(one.traitor, two.traitor, 'non-vacuous: the two nonces picked different seats');
    const midGame = (run) => run.samples.filter((s) => s.status.phase !== 'COMPLETE');
    assert.ok(midGame(one).length > 10);
    assert.equal(midGame(one).length, midGame(two).length, 'same number of public frames');
    const view = (run) => midGame(run).map((s) => {
      const frames = s.frames.map((f) => {
        const { at, haunt, players, you } = f;
        const hidden = you.id === one.traitor || you.id === two.traitor;
        return { at, haunt, players, you: hidden ? { ...you, role: undefined, sabotage: undefined } : you };
      });
      return JSON.stringify([s.status, s.pub, frames], (key, v) => {
        if (key === 'hauntRevision' || key.startsWith('gameType')) return undefined;
        return key === 'recentEvents' && Array.isArray(v) ? darknessEvents(v) : v;
      });
    });
    assert.deepEqual(view(one), view(two));
  });

  test('a surrounded downed seat raises the sink hint on phones and console', { timeout: 120_000 }, async (t) => {
    const room = await openRoom(t, 'kraken', { matchNonce: NONCE });
    const phones = [];
    for (const name of ['One', 'Two', 'Three', 'Four']) phones.push(await room.join(name));
    await toKrakenFinale(room, phones);
    for (let guard = 0; !phones[0].last.haunt.hint; guard += 1) {
      assert.ok(guard < 200 && phones[0].last.haunt.phase === 'R3', 'no hint appeared');
      await krakenTick(room, phones, { idle: (_phone, seat) => seat >= 2 });
    }
    const { hint } = phones[0].last.haunt;
    assert.equal(hint.code, 'SINK_THE_HEAD');
    assert.match(hint.text, /strike the head down/);
    assert.deepEqual((await room.status()).kraken.hint, hint);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H2-02 Shoggoth. Impossible solo; the Chosen is public only while possessed; each hallucination belongs to one seat.
const BAD_SHOGGOTH = [
  ['finishCircle'], ['beginTouch'], ['beginYield', { attemptId: ' ' }], ['finishCure', { attemptId: 'a' }],
  ['finishCure', { channelId: 'c' }], ['speakTrueName'], ['speakTrueName', { attemptId: 'a', name: 'x' }], ['beginMirror'],
  ['finishMirror', { attemptId: 'a', channelId: 'c', creditMs: 5000 }], ['beginCircle', { isStill: true }],
  ['beginTouch', { attemptId: 'a', handsInView: true }], ['strike', { targetId: 'shoggoth', damage: 999 }],
];
const SHOGGOTH_NONCES = [11, 804760351];
const LIE_BYTES = /claimNodeId|claimPlayerId|fake-footsteps|false-reflection|false-name|"lies":\[|privateLog|director|matchNonce/;

describe('Wave 14 LAN / shoggoth', () => {
  test('a lone host is told it is impossible and refused before start; strict command allowlist', async (t) => {
    const room = await openRoom(t, 'shoggoth', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-10), 'shoggoth');
    assert.equal(initial.scenarioId, SHOGGOTH_SCENARIO_ID);
    assert.equal(initial.shoggoth.scenarioId, SHOGGOTH_SCENARIO_ID);
    assert.equal(initial.kraken, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.impossibleSolo, true);
    assert.equal(host.last.haunt.soloNotice, 'impossible solo');
    assert.equal((await room.status()).shoggoth.soloNotice, 'impossible solo');
    await host.expectReply('begin', {}, 'IMPOSSIBLE_SOLO');
    assert.match(host.frames.findLast((f) => f.type === 'error').message, /impossible solo: this haunt needs 2 to 8 seats/);
    const refused = await fetch(`http://127.0.0.1:${room.port}/api/unified/action`, {
      method: 'POST', headers: { Authorization: `Bearer ${host.secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'begin', stopGeneration: 0 }),
    });
    assert.equal(refused.status, 409);
    assert.equal((await refused.json()).code, 'IMPOSSIBLE_SOLO');
    assert.equal((await room.status()).phase, 'LOBBY');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_SHOGGOTH]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await room.post('switch-haunt', host, { hauntType: 'kraken' });
    assert.equal((await room.status()).shoggoth, null);
    assert.equal((await room.post('switch-haunt', host, { hauntType: 'shoggoth' })).scenarioId, SHOGGOTH_SCENARIO_ID);
  });

  test('four phones banish it; hallucinations stay on their own seat and the Chosen shows only while possessed', {
    timeout: 280_000,
  }, async (t) => {
    const runs = [];
    for (const nonce of SHOGGOTH_NONCES) {
      const room = await openRoom(t, 'shoggoth', { matchNonce: nonce });
      const phones = [];
      for (const name of ['One', 'Two', 'Three', 'Four']) phones.push(await room.join(name));
      const samples = [];
      const errors = [];
      let ticks = 0;
      await winShoggoth(room, phones, async () => {
        if (++ticks % 8 !== 0) return;
        // Every seat gets the same words for a refused rite, whatever anyone's hallucinations say.
        for (const phone of phones.filter((p) => !p.last.you.downed && !p.last.you.hold)) {
          const mark = phone.frames.length;
          phone.send('finishCircle', { channelId: 'nothing' });
          const reply = await phone.wait('refusal', () => phone.frames.slice(mark).find((f) => f.type === 'error'));
          errors.push({ code: reply.code, message: reply.message });
        }
        const now = Math.max(...phones.map((p) => p.last.at));
        await Promise.all(phones.map((p) => p.wait(`frame at ${now}`, () => p.last.at >= now)));
        const { roomId, serverTimeMs, ...status } = await room.status();
        samples.push({ status, pub: [room.engine.getSnapshot(null), room.engine.getLog()], frames: phones.map((p) => p.last) });
      });
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.shoggoth.outcome, 'SHOGGOTH_BANISHED');

      const shown = phones.map((phone) => phone.frames.filter((f) => f.type === 'snapshot').flatMap((f) => f.you.lies));
      assert.ok(shown.some((lies) => lies.length > 0), 'non-vacuous: hallucinations were sent');
      for (const [i, lies] of shown.entries()) {
        for (const other of phones.filter((_p, j) => j !== i)) {
          const received = JSON.stringify(other.frames);
          for (const lie of lies) assert.ok(!received.includes(`"id":"${lie.id}"`), 'foreign hallucination');
        }
      }
      const open = JSON.stringify([status, samples.map((s) => [s.status, s.pub]), errors, room.engine.getLog(),
        phones.map((p) => [p.events, p.frames.map((f) => ({ ...f, you: undefined }))])]);
      assert.doesNotMatch(open, LIE_BYTES);

      let possessed = 0;
      for (const phone of phones) {
        for (const f of phone.frames.filter((x) => x.type === 'snapshot')) {
          const roleHolders = f.players.filter((p) => p.roles.includes('chosen')).map((p) => p.id);
          const { stage, chosenId } = f.haunt.ritual;
          if (f.haunt.phase === 'R3' && stage === 'possession') {
            possessed += 1;
            assert.deepEqual(roleHolders, chosenId ? [chosenId] : []);
          } else if (f.haunt.phase !== 'STOPPED') {
            assert.equal(chosenId, null);
            assert.deepEqual(roleHolders, []);
          }
        }
      }
      assert.ok(possessed > 0, 'non-vacuous: someone was taken');
      runs.push({ samples, errors, shown: JSON.stringify(shown) });
    }
    const [one, two] = runs;
    assert.notEqual(one.shown, two.shown, 'non-vacuous: the two nonces told different lies');
    assert.ok(one.samples.length > 10);
    assert.deepEqual(one.errors, two.errors);
    const view = (run) => run.samples.map((s) => {
      const frames = s.frames.map((f) => ({ at: f.at, haunt: f.haunt, players: f.players, you: { ...f.you, lies: undefined, gameType: undefined } }));
      return JSON.stringify([s.status, s.pub, frames], (key, v) => {
        if (key === 'hauntRevision' || key.startsWith('gameType')) return undefined;
        return key === 'recentEvents' && Array.isArray(v) ? darknessEvents(v) : v;
      });
    });
    assert.deepEqual(view(one), view(two));
  });

  test('hands in view come from the host pose stream: two moving samples drop a circle hold', async (t) => {
    const room = await openRoom(t, 'shoggoth', { matchNonce: NONCE });
    const phones = [await room.join('One'), await room.join('Two')];
    const [hero] = phones;
    await hero.phase('begin', 'PREP');
    await hero.phase('start', 'R1');
    await slayAll(room, hero);
    await hero.phase('skipBreather', 'R2');
    await walk(hero, 'hall');
    const held = await beginHold(hero, 'beginCircle', 'shoggoth-circle', 'circle');
    await hero.pose('hall');
    assert.equal(hero.last.you.hold?.id, held.channelId);
    await hero.expectReply('reportMotion', { isStill: true }, 'BAD_COMMAND');
    const mark = hero.frames.length;
    for (const dx of [0.3, 0]) {
      room.now += 100;
      await hero.pose('hall', { dx });
    }
    await hero.wait('hold dropped by the host-forwarded motion', () =>
      hero.frames.slice(mark).find((f) => f.type === 'snapshot' && f.you.hold === null));
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H6-02 Camazotz. A phone sends only a quiet (0) or loud (1) verdict; nothing about a microphone leaves its seat.
const BAD_CAMAZOTZ = [
  ['reportSound', { level: 0.73, sampledAtMs: 1 }], ['reportSound', { level: true, sampledAtMs: 1 }],
  ['reportSound', { level: '1', sampledAtMs: 1 }], ['reportSound', { level: 0 }], ['reportSound', { sampledAtMs: 1 }],
  ['reportSound', { level: 0, sampledAtMs: -1 }], ['reportSound', { level: 0, sampledAtMs: 1.5 }],
  ['reportSound', { level: 0, sampledAtMs: 1, audio: 'AAAA' }], ['reportSound', { level: 0, sampledAtMs: 1, rms: 0.2 }],
  ['reportSound', { level: 0, sampledAtMs: 1, samples: [0.1] }], ['beginLight'], ['finishLight', { channelId: 'c' }],
  ['finishLight', { attemptId: 'a' }], ['beginLight', { attemptId: 'a', durationMs: 1 }], ['scream'],
  ['strike', { targetId: 'camazotz', damage: 999 }],
];
const SOUND_BYTES = /987654321|sampledAtMs|"level"|"rms"|"audio"|soundAt/;
// Everything a seat received apart from its own private view.
const notOwn = (phones) => JSON.stringify(phones.map((p) => [p.events, p.frames.map((f) => ({ ...f, you: undefined }))]));

describe('Wave 14 LAN / camazotz', () => {
  test('direct startup, solo declared before start, the wire accepts no level, audio or recording', async (t) => {
    const written = [];
    for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => written.push(args.join(' ')));
    const room = await openRoom(t, 'camazotz', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-9), 'camazotz');
    assert.equal(initial.scenarioId, CAMAZOTZ_SCENARIO_ID);
    assert.equal(initial.camazotz.scenarioId, CAMAZOTZ_SCENARIO_ID);
    assert.equal(initial.shoggoth, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_CAMAZOTZ]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await host.phase('begin', 'PREP');
    await host.phase('start', 'R1');
    for (const level of [0, 1]) assert.ok((await sound(host, level)).ok);
    assert.doesNotMatch(JSON.stringify([host.frames, await room.status(), room.engine.getLog(), written]), SOUND_BYTES);
    assert.doesNotMatch(written.join(), /0\.73|AAAA/);
    await room.post('switch-haunt', host, { hauntType: 'shoggoth' }).catch(() => {});
  });

  test('two phones kindle three lights; a shout resets the light without naming anyone', { timeout: 200_000 }, async (t) => {
    const written = [];
    for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => written.push(args.join(' ')));
    const room = await openRoom(t, 'camazotz', { matchNonce: NONCE });
    const phones = [await room.join('One'), await room.join('Two')];
    const [holder, warden] = phones;
    await holder.phase('begin', 'PREP');
    await holder.phase('start', 'R1');
    await playCamazotz(room, phones, (f) => f.haunt.phase === 'R3' && f.haunt.ritual.creditMs >= 1_000);
    const { ritual } = holder.last.haunt;
    assert.equal(ritual.holderId, holder.id);
    assert.equal(holder.last.you.hold.completeAt - holder.last.at, ritual.durationMs - ritual.creditMs);
    assert.ok((await sound(warden, 1)).ok);
    await holder.wait('credit reset', () => holder.last.haunt.ritual.creditMs === 0);
    const shouted = (await room.status()).recentEvents.filter((e) => e.type === 'SCREAM_HEARD');
    assert.ok(shouted.length > 0);
    assert.ok(shouted.every((e) => e.playerId === undefined));
    assert.equal(holder.last.haunt.ritual.silence.missing, 1);
    await holder.expectReply('finishLight', { attemptId: ritual.attemptId, channelId: holder.last.you.hold.id }, 'RITUAL_BLOCKED');
    const samples = [];
    await playCamazotz(room, phones, (f) => f.haunt.phase === 'COMPLETE', async () => {
      const { roomId, serverTimeMs, ...status } = await room.status();
      samples.push(status);
    });
    const status = await room.status();
    assert.equal(status.camazotz.outcome, 'CAMAZOTZ_DRIVEN_OFF');
    assert.equal(status.camazotz.ritual.banked, 3);
    assert.doesNotMatch(JSON.stringify([samples, status, room.engine.getSnapshot(null), room.engine.getLog(), written]), SOUND_BYTES);
    assert.doesNotMatch(JSON.stringify([status, samples.map((s) => [s.camazotz, s.players])]), /"mic"|lastSampleAgeMs/);
    assert.doesNotMatch(JSON.stringify(phones.map((p) => p.frames)), SOUND_BYTES);
    assert.doesNotMatch(notOwn(phones), /"mic"|lastSampleAgeMs|reportSound/);
  });

  test('a downed phone keeps sending its samples and is not refused', { timeout: 100_000 }, async (t) => {
    const room = await openRoom(t, 'camazotz', { matchNonce: NONCE });
    const phones = [await room.join('One'), await room.join('Two')];
    await phones[0].phase('begin', 'PREP');
    await phones[0].phase('start', 'R1');
    for (let guard = 0; !phones.some((p) => p.last.you.downed); guard += 1) {
      assert.ok(guard < 200 && phones[0].last.haunt.phase === 'R1', 'nobody was downed');
      await stepClock(room, phones);
    }
    const fallen = phones.find((p) => p.last.you.downed);
    for (const level of [1, 0]) assert.ok((await sound(fallen, level)).ok);
    assert.ok(!(await room.status()).recentEvents.some((e) => e.type === 'SCREAM_HEARD'));
  });
});

// ---------------------------------------------------------------------------------------------------------------
// H3-03 Moult. One seat is secretly Taken: nothing outside that seat may differ until the party names them.
const BAD_MOULT = [
  ['finishEvidence'], ['beginEvidence', { pieceId: 'evidence-1' }], ['voteTaken', { targetId: 'p1' }],
  ['voteTaken', { attemptId: 'vote-a1' }], ['voteTaken', { targetId: 'p1', attemptId: 'vote-a1', taken: true }],
  ['beginThaw'], ['finishThaw'], ['finishTrueName'], ['beginTrueName', { name: 'x' }],
  ['strike', { targetId: 'beast', damage: 999 }], ['sabotage', { targetId: 'p1' }],
];
const MOULT_NONCES = [11, 804760351];
const MOULT_HIDDEN = /"(takenId|taken|clues|matchNonce|privateLog|director|channelId|leaseExpiresAt|sanity)"/;

describe('Wave 14 LAN / moult', () => {
  test('direct startup, solo declared before start under its own scenario id, strict command allowlist', async (t) => {
    const room = await openRoom(t, 'moult', { matchNonce: NONCE });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-8), 'moult');
    assert.equal(initial.scenarioId, MOULT_SCENARIO_ID);
    assert.equal(initial.camazotz, null);
    assert.equal(initial.gameType, GAME_TYPE);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    assert.equal(host.last.haunt.soloAdaptation, 'no-traitor');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_MOULT]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await host.phase('begin', 'PREP');
    const status = await room.status();
    assert.equal(status.scenarioId, MOULT_SCENARIO_ID + '.solo-no-traitor');
    assert.equal(status.moult.scenarioId, status.scenarioId);
    assert.equal(host.last.you.taken, false);
  });

  test('four phones name the Taken and banish it; swapping the Taken changes no byte anyone else receives', {
    timeout: 280_000,
  }, async (t) => {
    const written = [];
    for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => written.push(args.join(' ')));
    const runs = [];
    for (const nonce of MOULT_NONCES) {
      const room = await openRoom(t, 'moult', { matchNonce: nonce });
      const phones = [];
      for (const name of ['One', 'Two', 'Three', 'Four']) phones.push(await room.join(name));
      const samples = [];
      const errors = [];
      let ticks = 0;
      let voting = false;
      await winMoult(room, phones, async () => {
        voting ||= phones[0].last.haunt.vote.open;
        if (voting || ++ticks % 4 !== 0) return;
        // Every seat, the Taken included, gets the same words for a refused verb.
        const replies = [];
        for (const phone of phones.filter((p) => !p.last.you.downed && !p.last.you.frozen && !p.last.you.hold)) {
          for (const [type, fields] of [['finishThaw', { channelId: 'nothing' }], ['voteTaken', { targetId: phone.id, attemptId: 'vote-a9' }]]) {
            const mark = phone.frames.length;
            phone.send(type, fields);
            const reply = await phone.wait('refusal', () => phone.frames.slice(mark).find((f) => f.type === 'error'));
            replies.push([reply.code, reply.message]);
          }
        }
        errors.push(replies);
        const now = Math.max(...phones.map((p) => p.last.at));
        await Promise.all(phones.map((p) => p.wait(`frame at ${now}`, () => p.last.at >= now)));
        const { roomId, serverTimeMs, ...status } = await room.status();
        // Every seat's whole view, less the two private fields that are about the Taken.
        const frames = phones.map(({ last }) => ({ ...last, you: { ...last.you, taken: undefined, clues: undefined } }));
        samples.push({ status, pub: [room.engine.getSnapshot(null), room.engine.getLog()], frames });
      });
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      assert.equal(status.moult.outcome, 'MOULT_NAMED');
      const taken = phones.filter((p) => p.last.you.taken);
      assert.equal(taken.length, 1, 'exactly one seat is told');
      assert.equal(status.moult.vote.namedTakenId, taken[0].id, 'public only after the party named them');
      assert.doesNotMatch(JSON.stringify([status, room.engine.getSnapshot(null), room.engine.getLog()]), MOULT_HIDDEN);
      for (const phone of phones) {
        const frames = phone.frames.filter((f) => f.type === 'snapshot');
        if (phone !== taken[0]) assert.ok(frames.every((f) => f.you.taken === false));
        const shared = JSON.stringify([phone.events, phone.frames.map((f) => ({ ...f, you: undefined }))]);
        assert.doesNotMatch(shared, /"(takenId|taken|clues|matchNonce|privateLog|director)"/);
      }
      for (const s of samples) assert.doesNotMatch(JSON.stringify([s.status, s.pub]), MOULT_HIDDEN);
      assert.ok(phones.some((p) => p.last.you.clues.length > 0), 'non-vacuous: clues were dealt');
      runs.push({ taken: taken[0].id, samples, errors });
    }
    assert.doesNotMatch(written.join(), /takenId|taken-assigned/);
    const [one, two] = runs;
    assert.notEqual(one.taken, two.taken, 'non-vacuous: the two nonces took different seats');
    assert.ok(one.samples.length > 10);
    assert.deepEqual(one.errors, two.errors);
    const view = (run) => run.samples.map((s) => JSON.stringify([s.status, s.pub, s.frames], (key, v) => {
      if (key === 'hauntRevision' || key.startsWith('gameType')) return undefined;
      return key === 'recentEvents' && Array.isArray(v) ? darknessEvents(v) : v;
    }));
    assert.deepEqual(view(one), view(two));
  });
});
