// These tests complement the switch and ritual cases in unified-lan-server.test.mjs.
// Phone actions and editor requests use real loopback connections. The only private
// state transition invoked directly is restoring an unmodified server checkpoint.
// Advancing the injected clock takes effect at the next packet or host tick.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';

const SCENARIOS = {
  guardian: ['H7-03.guardian-wakes', 'obstacle_trap'],
  flood: ['H8-03.high-water', 'zombie_lava'],
  brute: ['H1-02.lay-them-to-rest', 'hide_and_seek'],
  sage: ['H9-01.name-and-wards', 'scavenger_hunt'],
};

const GRACE_MS = 60_000;
const BAD_COMMON = [
  ['reportPose', { still: true }], ['reportMotion', { isStill: true, steadyMs: 20_000 }],
  ['move', { toNodeId: 'hall', isStill: true }], ['move', { toNodeId: ' ' }],
  ['trackingState', { state: 'invalid' }], ['holdAck'], ['cancel'], ['pickThread'],
];
const BAD_SCENARIO = {
  guardian: [['beginCutWeb', { webId: 'web-4' }], ['finishCutWeb'], ['finishWipe'], ['hitGuardian']],
  flood: [['beginSeal', { anchorNodeId: 'hall' }], ['finishSeal']],
  brute: [['useItem', { itemId: 'throwable-1' }], ['finishBoard'], ['finishWipe'], ['hitBrute'], ['throwItem']],
  sage: [
    ['finishBanish'], ['finishPlaceWard'], ['finishWard'], ['finishBlessStone'],
    ...['speakFragment', 'submitFragment'].flatMap((verb) => [
      [verb, { fragmentIndex: 1 }],
      [verb, { fragmentIndex: 1, attemptId: ' ' }],
      [verb, { fragmentIndex: 0, attemptId: 'old' }],
      [verb, { fragmentIndex: 4, attemptId: 'old' }],
      [verb, { fragmentIndex: 1, attemptId: 'old', text: 'spoofed' }],
    ]),
  ],
};

for (const [type, [scenarioId, gameType]] of Object.entries(SCENARIOS)) {
  describe(`Wave 13 LAN / ${type}`, () => {
    test('direct startup, new match draw on switch, strict command allowlist', async (t) => {
      // Stub only the nonce draws so even the fresh-vs-reused assertion is deterministic.
      const randomInt = crypto.randomInt;
      let nextNonce = 1000;
      t.mock.method(crypto, 'randomInt', (...args) =>
        args[0] === 1 && args[1] === 0x7fffffff ? ++nextNonce : randomInt(...args));
      const room = await openRoom(t, type, { matchNonce: undefined });
      const initial = await room.status();
      assert.equal(initial.availableHaunts.length, 34);
      assert.equal(initial.hauntType, type);
      assert.equal(initial.scenarioId, scenarioId);
      assert.equal(initial[type].scenarioId, scenarioId);
      assert.equal(initial.gameType, gameType);
      const nonce = room.engine.checkpoint().opts.matchNonce;
      assert.ok(nonce > 1000);
      const host = await room.join('Host');
      const switched = await room.post('switch-haunt', host, { hauntType: type });
      assert.equal(switched.scenarioId, scenarioId);
      assert.equal(switched.gameType, gameType);
      assert.ok(room.engine.checkpoint().opts.matchNonce > nonce);
      for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_SCENARIO[type]]) {
        await host.expectReply(command, fields, 'BAD_COMMAND');
      }
      assert.doesNotMatch(JSON.stringify([initial, host.frames, await room.status()]), /"matchNonce"|"privateLog"|"director"/);
    });

    test('only the issuer receives a refresh for a rejection or replay, and only its own raw pose', async (t) => {
      const room = await openRoom(t, type, { tickMs: 3_600_000 });
      const host = await room.join('Host');
      const peer = await room.join('Peer');
      await host.phase('begin', 'PREP');
      await host.command('start', { commandId: 'launch' }, (f) => f.haunt.phase === 'R1');
      await peer.snapshot((f) => f.haunt.phase === 'R1', 'peer R1');
      const peerMark = peer.frames.length;
      const eventMark = peer.events.length;
      const actorMark = host.frames.length;
      room.now += 10; // Even a rejected command can advance the engine and change its snapshot.
      const updated = await host.expectReply('move', { toNodeId: 'absent' }, 'UNKNOWN_NODE');
      assert.equal(updated.at, 10);
      await host.expectReply('start', { commandId: 'launch' }, 'command-replayed');
      // Subsequent replies on each ordered WebSocket fence the trace without a sleep.
      await host.pose('hall');
      await peer.expectReply('reportPose', { still: true }, 'BAD_COMMAND');
      assert.deepEqual(host.frames.slice(actorMark).map((f) => f.type),
        ['error', 'snapshot', 'command-replayed', 'snapshot']);
      assert.deepEqual(peer.frames.slice(peerMark).map((f) => f.type), ['error', 'snapshot']);
      assert.ok(!peer.events.slice(eventMark).some((e) => e.event === 'partyPoses'));
      for (const p of [...peer.last.players, ...(await room.status()).players]) {
        for (const key of ['hp', 'sanity', 'trackingState', 'inventory', 'hold']) assert.ok(!(key in p), key);
      }
    });

    test('both map saves, phone-height movement and independent HTTP and pose command IDs', async (t) => {
      const room = await openRoom(t, type);
      const host = await room.join('Host');
      const path = 'rooms/' + room.pkg.roomId;
      const edit = { method: 'PUT', secret: host.secret };
      const saved = await room.request(path + '/landmarks', {
        ...edit, body: { expectedRevision: room.pkg.mapRevision, nodeBindings: room.pkg.nodeBindings },
      });
      assert.equal(saved.data.mapRevision, room.pkg.mapRevision);
      const revision = saved.data.mapRevision + 1;
      await room.request(path + '/package', {
        ...edit, etag: saved.etag, body: { ...saved.data, mapRevision: revision },
      });
      assert.equal(room.pkg.mapRevision, revision);

      // A command ID chosen by the phone used to suppress a host command with the same counter.
      await host.command('trackingState', { state: 'limited', commandId: 'http-action-1' },
        (f) => f.you.trackingState === 'limited');
      await host.command('trackingState', { state: 'tracking', commandId: 'pose-2' },
        (f) => f.you.trackingState === 'tracking');
      const prep = await room.post('action', host, { action: 'begin', stopGeneration: 0 });
      assert.equal(prep.phase, 'PREP');
      await host.pose('corner-a');
      assert.equal(host.last.you.nodeId, 'corner-a');
      const round = await host.phase('start', 'R1');
      assert.equal(round.you.nodeId, 'corner-a', 'phase entry must preserve the physical location');
    });

    test('a phone above a forbidden node gets a warning, a physical sidestep evades all imminent hits', async (t) => {
      const room = await openRoom(t, type);
      const host = await room.join('Host');
      await host.phase('begin', 'PREP');
      await host.pose('stairwell');
      assert.ok(host.events.some((e) => e.event === 'forbiddenZoneWarning' && e.body.nodeId === 'stairwell'));
      const round = await host.phase('start', 'R1');
      assert.equal(round.you.nodeId, 'hall');
      room.now += 6_100;
      await host.pose('hall', { stamp: 1_000 });
      const before = await room.status();
      assert.equal(before.attacks.length, 3);
      for (const attack of before.attacks) {
        assert.equal(attack.hitInMs, 900);
        assert.equal(attack.targetId, host.id);
        assert.equal(attack.cue, undefined, 'a swarm attack cannot trigger a boss windup');
      }
      // The phone clock moves backwards, but the host sees 55 cm of movement in 450 ms.
      room.now += 450;
      await host.pose('hall', { dx: 0.55, stamp: 999 });
      const after = await room.status();
      assert.equal(after.attacks.length, 0);
      assert.equal(after.players[0].nodeId, 'hall');
      room.now += 450;
      await host.pose('hall', { dx: 0.55, stamp: 998 });
      assert.equal(room.engine.getSnapshot(host.id).you.hp, 100);
    });

    test('a PREP rejoin at 59,999 ms preserves the seat and starts the play clock at zero', async (t) => {
      const room = await openRoom(t, type);
      const host = await room.join('Host');
      const guest = await room.join('Guest');
      await host.phase('begin', 'PREP');
      await guest.move('corner-a');
      await guest.disconnect();
      room.now += GRACE_MS - 1;
      await host.expectReply('start', {}, type === 'flood' ? 'NOT_ALL_CONNECTED' : 'SEATS_NOT_CONNECTED');
      const back = await room.join('Guest', { previous: guest });
      assert.equal(back.last.you.nodeId, 'corner-a');
      const round = await host.phase('start', 'R1');
      assert.equal(round.at, 0);
      assert.equal(round.players.length, 2);
      // A private server restore at a new wall clock must not charge downtime as play.
      const checkpoint = room.engine.checkpoint();
      room.now += 150_000;
      room.engine.restore(checkpoint);
      await back.pose('corner-a');
      assert.equal(room.engine.getNow(), 0);
      room.now += 82;
      await back.pose('corner-a');
      assert.equal(room.engine.getNow(), 82);
    });

    test('partial and empty PREP resets rotate the match and invalidate orphan credentials', async (t) => {
      const room = await openRoom(t, type, { tickMs: 3_600_000 });
      const host = await room.join('Host');
      const absent = await room.join('Later disconnect');
      const survivor = await room.join('Survivor');
      const prep = await host.phase('begin', 'PREP');
      const nonce = room.engine.checkpoint().opts.matchNonce;
      const itemId = prep.you.nearbyItems[0];
      assert.ok(itemId);
      await survivor.command('pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
      await survivor.move('corner-a');
      assert.ok(!JSON.stringify(await room.status()).includes(JSON.stringify(itemId)));
      await host.disconnect();
      room.now += 10_000;
      await absent.disconnect();
      room.now += GRACE_MS - 10_001;
      const reserved = await room.status();
      assert.equal(reserved.phase, 'PREP');
      assert.equal(reserved.hostPaused, true);
      assert.equal(reserved.players.length, 3);
      room.now += 1;
      // Rejoin is the first packet at the exact cutoff. The other absent seat is not
      // individually due yet, but also loses its credentials in the fresh lobby.
      await room.join('Expired', { previous: host, denied: true });
      const reset = await room.status();
      assert.equal(reset.phase, 'LOBBY');
      assert.equal(reset.hostId, survivor.id);
      assert.deepEqual(reset.players.map((p) => p.id), [survivor.id]);
      assert.equal(reset.stopGeneration, prep.stopGeneration + 1);
      assert.notEqual(room.engine.checkpoint().opts.matchNonce, nonce);
      const rebuilt = await survivor.snapshot((f) => f.stopGeneration === reset.stopGeneration, 'rebuilt lobby');
      assert.equal(rebuilt.you.nodeId, 'corner-a');
      assert.deepEqual(rebuilt.you.inventory, []);
      await survivor.expectReply('start', { stopGeneration: prep.stopGeneration }, 'STALE_GENERATION');
      const changes = survivor.events.filter((e) => e.event === 'unifiedHostChanged');
      assert.deepEqual(changes.map((e) => [e.body.previousHost, e.body.hostId]), [[host.id, survivor.id]]);
      await room.join('Retired', { previous: absent, denied: true });

      await survivor.phase('begin', 'PREP');
      await survivor.disconnect();
      room.now += GRACE_MS;
      const empty = await room.status();
      assert.equal(empty.phase, 'LOBBY');
      assert.equal(empty.hostId, null);
      assert.deepEqual(empty.players, []);
      const fresh = await room.join('New host');
      assert.equal(fresh.last.haunt.host, fresh.id);
      assert.equal((await start(fresh)).haunt.soloHard, true);
    });

    test('a simultaneous first attack lands before a reservation loss is judged', async (t) => {
      const room = await openRoom(t, type, { rejoinTtlMs: 7_000 });
      const host = await room.join('Host');
      const guest = await room.join('Guest');
      await start(host);
      await guest.disconnect();
      room.now += 7_000;
      const final = await host.snapshot((f) => f.haunt.phase === 'FAILED', 'first impact and expiry');
      assert.equal(final.you.hp, 70, 'all three 10 HP hits must resolve');
      const status = await room.status();
      assert.equal(status[type].outcome ?? status.boss?.outcome, 'INSUFFICIENT_ROSTER');
      assert.deepEqual(status.players.map((p) => p.id), [host.id]);
    });

    for (const tie of [true, false]) {
      const boundary = tie ? 'round timeout wins an exact seat-expiry tie' : 'an earlier expiry wins even if status polls 1 ms late';
      test(boundary, async (t) => {
        // For the delayed case, force HTTP status to be the first poll after both deadlines.
        const room = await openRoom(t, type, tie ? {} : { tickMs: 3_600_000 });
        const host = await room.join('Host');
        const guest = await room.join('Guest');
        await start(host);
        const remaining = (await room.status())[type].roundRemainingMs;
        assert.ok(remaining > GRACE_MS);
        // Neither actor can be targeted while tracking is lost. Both are still living.
        await host.pose('hall', { trackingState: 'lost' });
        await guest.pose('hall', { trackingState: 'lost' });
        const deadline = room.now + remaining;
        room.now = deadline - GRACE_MS - (tie ? 0 : 1);
        await guest.disconnect();
        assert.equal((await room.status()).phase, 'R1');
        room.now = deadline;
        if (tie) await host.snapshot((f) => f.haunt.phase === 'FAILED', 'timer-driven expiry');
        const status = await room.status();
        assert.equal(status.phase, 'FAILED');
        assert.equal(status[type].outcome ?? status.boss?.outcome, tie ? 'ROUND_TIME_UP' : 'INSUFFICIENT_ROSTER');
        assert.equal(status.players.length, 1);
      });
    }
  });
}

for (const type of ['brute', 'sage']) {
  test(`Wave 13 LAN / ${type}: only the server clock can establish stillness, which stays private`, async (t) => {
    const room = await openRoom(t, type);
    const host = await room.join('Host');
    const actor = await room.join('Actor');
    await start(host);
    const motion = () => {
      const seat = room.engine.checkpoint().players.find((p) => p.id === actor.id);
      return type === 'brute' ? seat.pose : seat;
    };
    await actor.pose('hall', { stamp: 0 });
    room.now += 100;
    await actor.pose('hall', { dx: 0.08, stamp: 10_000_000 });
    assert.equal(motion().stillSince, null, 'a large client time jump cannot disguise movement');
    for (let i = 0; i < 6; i++) {
      room.now += 400;
      await actor.pose('hall', { dx: 0.08, stamp: 10_000_000 });
    }
    assert.ok(Number.isFinite(motion().stillSince));
    assert.ok(room.engine.getNow() - motion().stillSince >= 2_000);
    const status = await room.status();
    assert.deepEqual(status.gameTypeState.concealedPlayerIds, []);
    assert.doesNotMatch(JSON.stringify(status), /"stillSince"|"lastPoseAt"/);
    await host.expectReply('reportPose', { still: true }, 'BAD_COMMAND');
    assert.deepEqual(host.last.haunt.gameType.concealedPlayerIds, []);
    assert.ok(!host.events.some((e) => e.event === 'gameTypeEvent' && /conceal/.test(e.body.type)));
    await actor.pose('hall', { trackingState: 'lost' });
    assert.equal(motion().stillSince, null);
  });
}

test('Wave 13 LAN / simultaneous host and guest expiry promotes one survivor and thaws the duo', async (t) => {
  const room = await openRoom(t, 'brute');
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  const next = await room.join('Successor');
  const fourth = await room.join('Fourth');
  await start(host);
  await host.disconnect();
  await guest.disconnect();
  room.now += GRACE_MS - 1;
  const reserved = await room.status();
  assert.equal(reserved.hostId, host.id);
  assert.equal(reserved.hostPaused, true);
  assert.equal(reserved.players.length, 4);
  room.now++;
  const status = await room.status();
  assert.equal(status.phase, 'R1');
  assert.equal(status.hostPaused, false);
  assert.equal(status.hostId, next.id);
  assert.deepEqual(status.players.map((p) => p.id), [next.id, fourth.id]);
  const resumed = await next.snapshot((f) => f.haunt.host === next.id && !f.haunt.hostPaused, 'promotion');
  assert.equal(resumed.at, 0, 'the host pause cannot eat any virtual play time');
  assert.equal(next.events.filter((e) => e.event === 'unifiedHostChanged').length, 1);
});

test('Wave 13 LAN / switching out of a legacy lobby applies the new reconnect limit', async (t) => {
  const room = await openRoom(t, 'minotaur');
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  await guest.disconnect();
  room.now += GRACE_MS + 1;
  assert.equal((await room.status()).players.length, 2, 'legacy grace still applies');
  await room.post('switch-haunt', host, { hauntType: 'brute' });
  assert.equal((await room.status()).players.length, 1);
  await room.join('Retired', { previous: guest, denied: true });
});

test('Wave 13 LAN / shared kit PREP reset revokes Demon orphan credentials and preserves the survivor', async (t) => {
  const room = await openRoom(t, 'demon', { rejoinTtlMs: 1_000 });
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  const next = await room.join('Successor');
  await host.phase('begin', 'PREP');
  await host.disconnect();
  room.now += 500;
  await guest.disconnect();
  room.now += 501; // Legacy sessions use a strict greater-than cutoff.
  const reset = await next.snapshot((f) => f.haunt.host === next.id && f.haunt.phase === 'LOBBY', 'fresh Demon lobby');
  assert.deepEqual(reset.players.map((p) => p.id), [next.id]);
  await room.join('Retired', { previous: guest, denied: true });
  await next.phase('begin', 'PREP');
  await next.move('hall-fork');
  await next.command('pickupItem', { itemId: 'bagua-mirror' }, (f) => f.haunt.prep.found === 1);
  await next.move('hall');
  await next.move('corner-a');
  await next.command('pickupItem', { itemId: 'banish-sigil' }, (f) => f.haunt.prep.found === 2);
  await next.phase('start', 'R1');
});

test('Wave 13 LAN / a custom multi-level map still requires a 3D anchor match', async (t) => {
  const room = await openRoom(t, 'guardian');
  const host = await room.join('Host');
  const nodeBindings = structuredClone(room.pkg.nodeBindings);
  const upper = nodeBindings.find((b) => b.nodeId === 'corner-a');
  upper.position[1] = 2.8;
  upper.enterRadiusMeters = 0.6;
  await room.request(`rooms/${room.pkg.roomId}/landmarks`, {
    method: 'PUT', secret: host.secret, body: { expectedRevision: room.pkg.mapRevision, nodeBindings },
  });
  await host.phase('begin', 'PREP');
  await host.pose('corner-a');
  assert.equal(host.last.you.nodeId, 'hall', 'a phone below the upper floor cannot enter it');
  room.now += 200;
  await host.pose('corner-a', { y: 2.8 });
  assert.equal(host.last.you.nodeId, 'corner-a');
});

test('Wave 13 LAN / a private hold renewal refreshes only the actor between public ticks', async (t) => {
  const room = await openRoom(t, 'guardian', { tickMs: 3_600_000 });
  const host = await room.join('Host');
  const cutter = await room.join('Cutter');
  await start(host);
  await cutter.snapshot((f) => f.haunt.phase === 'R1', 'peer R1');
  const first = await cutter.command('beginCutWeb', { webId: 'web-1' }, (f) => f.you.hold?.kind === 'guardian-web');
  const { id: channelId, leaseExpiresAt } = first.you.hold;
  // Fence the public start-of-hold update on the other socket.
  await host.expectReply('reportPose', {}, 'BAD_COMMAND');
  const before = host.frames.length;
  room.now += 500;
  const renewed = await cutter.command('holdAck', { channelId }, (f) =>
    f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === leaseExpiresAt + 500);
  assert.equal(renewed.at, 500);
  const shared = await host.expectReply('reportPose', {}, 'BAD_COMMAND');
  assert.deepEqual(host.frames.slice(before).map((f) => f.type), ['error', 'snapshot']);
  assert.equal(JSON.stringify(shared).includes(channelId), false);
  assert.equal(shared.at, 500);
});

// The Wiper cuts all three webs by hand, then wipes Talos. Each hold is kept
// alive by that phone alone and must disappear before the next action.
async function guardianHold(room, wiper, webId) {
  const action = webId ? 'CutWeb' : 'Wipe';
  const kind = webId ? 'guardian-web' : 'guardian-wipe';
  const held = await wiper.command(`begin${action}`, webId ? { webId } : {}, (f) => f.you.hold?.kind === kind);
  const { id: channelId, leaseExpiresAt } = held.you.hold;
  const durationMs = webId ? held.haunt.webCutDurationMs : held.haunt.wipe.durationMs;
  assert.equal(durationMs, webId ? 2_000 : 3_000);
  if (!webId) {
    assert.equal(held.haunt.wipe.active, true);
    assert.equal(held.haunt.wipe.wiperId, wiper.id);
  }
  for (let elapsed = 500; elapsed <= durationMs; elapsed += 500) {
    room.now += 500;
    await wiper.command('holdAck', { channelId }, (f) =>
      f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === leaseExpiresAt + elapsed);
  }
  return wiper.command(`finish${action}`, { channelId }, (f) => f.you.hold === null);
}

test('Wave 13 LAN / two-player Guardian campaign wins with Striker tracking private on the Wiper phone',
  { timeout: 30_000 }, async (t) => {
    const room = await openRoom(t, 'guardian');
    const striker = await room.join('Striker');
    const wiper = await room.join('Wiper');
    const strike = (targetId) => {
      // A dodge also spends the cooldown. Wait for this strike's public result,
      // including dodges, before advancing time or choosing another live target.
      const previousTime = striker.last.at;
      room.now += 1_000;
      return striker.command('strike', { targetId }, (f) => f.haunt.recentEvents.some((e) => {
        if (e.t <= previousTime || e.playerId !== striker.id) return false;
        if (e.type === 'guardian-struck') return targetId === 'talos';
        return e.targetId === targetId && ['enemy-struck', 'strike-dodged'].includes(e.type);
      }));
    };
    const clearSpiderlings = async (count) => {
      for (let i = 0; i < count; i++) {
        const enemy = striker.last.haunt.enemies.find((e) => e.kind === 'spiderling');
        assert.ok(enemy, 'expected a live spiderling within reach of corner-b');
        await strike(enemy.id);
      }
    };

    await start(striker);
    // The three spawn nodes are all within striking distance of corner-b.
    await striker.move('corner-a');
    await striker.move('corner-b');
    await clearSpiderlings(3);
    assert.equal((await guardianHold(room, wiper, 'web-1')).haunt.phase, 'BREATHER_1');

    await striker.phase('skipBreather', 'R2');
    await clearSpiderlings(2);
    assert.equal(striker.last.haunt.wave.index, 2);
    await clearSpiderlings(2);
    await guardianHold(room, wiper, 'web-2');
    const spider = striker.last.haunt.enemies.find((e) => e.kind === 'spider');
    assert.ok(spider);
    for (let i = 0; i < 20 && striker.last.haunt.phase === 'R2'; i++) await strike(spider.id);
    assert.equal(striker.last.haunt.phase, 'BREATHER_2');

    await striker.phase('skipBreather', 'R3');
    await striker.move('spine');
    await wiper.move('corner-a');
    await guardianHold(room, wiper, 'web-3');
    await striker.command('speakTrueName', {}, (f) => f.haunt.nameSpoken);
    await wiper.move('corner-b');
    await wiper.move('spine');
    await wiper.move('mouth');
    for (let i = 0; i < 10 && !striker.last.haunt.boss.fallen; i++) await strike('talos');
    assert.ok(striker.last.haunt.boss.fallen);

    // Critical GuardianWakesLogic.CanWipe input: the Wiper sees its own tracking
    // and the fallen boss's Striker ID, but only public availability for that seat.
    const canWipeSnapshot = await wiper.snapshot((f) => f.haunt.boss.fallen, 'Talos fall on the Wiper phone');
    const { haunt, players, you } = canWipeSnapshot;
    assert.equal(haunt.phase, 'R3');
    assert.equal(haunt.partyN, 2);
    assert.ok(haunt.webs.every((web) => web.state === 'cut'));
    assert.equal(haunt.nameSpoken, true);
    assert.equal(haunt.boss.strikerId, striker.id);
    assert.ok(haunt.boss.suppressionRemainingMs > haunt.wipe.durationMs);
    assert.equal(haunt.wipe.active, false);
    assert.equal(you.id, wiper.id);
    assert.notEqual(you.id, haunt.boss.strikerId);
    assert.equal(you.nodeId, haunt.wipe.nodeId);
    assert.equal(you.trackingState, 'tracking');
    assert.equal(you.hold, null);
    const peer = players.find((p) => p.id === haunt.boss.strikerId);
    assert.equal(peer.connected, true);
    assert.equal(peer.downed, false);
    assert.equal(peer.stone, false);
    assert.equal(Object.hasOwn(peer, 'trackingState'), false);

    const won = await guardianHold(room, wiper);
    assert.equal(won.haunt.phase, 'COMPLETE');
    assert.equal(won.haunt.boss.outcome, 'GUARDIAN_UNMADE');
    const confirmed = await striker.snapshot((f) => f.haunt.phase === 'COMPLETE', 'Striker win');
    assert.equal(confirmed.haunt.boss.outcome, 'GUARDIAN_UNMADE');
    for (const frame of wiper.frames) {
      if (frame.type !== 'snapshot') continue;
      const strikerSeat = frame.players.find((p) => p.id === striker.id);
      assert.ok(strikerSeat, 'Striker must remain in the public roster');
      assert.ok(!Object.hasOwn(strikerSeat, 'trackingState') && !Object.hasOwn(strikerSeat, 'trackingImmune'));
    }
  });

// The two Brute runs deliberately avoid checkpoint placement or helper kills. Every
// room hop, item interaction, strike, heartbeat and finish is issued by a phone.
async function finishBruteHold(room, actor, observer, kind, durationMs) {
  const held = await actor.command(`begin${kind}`, {}, (f) => f.you.hold?.kind === kind.toLowerCase());
  const { id: channelId, leaseExpiresAt } = held.you.hold;
  if (kind === 'Board') {
    // A blocked spatial hop must leave the repair anchored at spine.
    await actor.pose('tribute-door');
    assert.equal((await room.status()).players.find((p) => p.id === actor.id).nodeId, 'spine');
  }
  for (let elapsed = 500; elapsed <= durationMs; elapsed += 500) {
    room.now += 500;
    await actor.command('holdAck', { channelId }, (f) =>
      f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === leaseExpiresAt + elapsed);
    if (kind === 'Board' && observer !== actor && elapsed === 4500) {
      // Wait for a public tick while the tell is live. An ACK only refreshes
      // its sender, so jumping past the impact here could hide the entire tell.
      const windup = await observer.snapshot((f) => f.haunt.attacks.some((a) =>
        a.kind === 'brute-hero' && a.cue === 'BRUTE_WINDUP' && a.targetId === observer.id), 'hero windup');
      assert.equal(windup.at, held.at + elapsed);
    }
  }
  const privateValue = JSON.stringify(channelId);
  if (observer !== actor) {
    await observer.snapshot((f) => (kind === 'Board'
      ? f.haunt.barricade.repair
      : f.haunt.brute.fall?.wipe)?.progressMs === durationMs, 'public objective progress');
    assert.ok(!JSON.stringify(observer.frames).includes(privateValue));
  }
  assert.ok(!JSON.stringify(await room.status()).includes(privateValue));
  return actor.command(`finish${kind}`, { channelId }, (f) => f.you.hold === null);
}

for (const partySize of [1, 2]) {
  test(`Wave 13 LAN / ${partySize === 1 ? 'solo' : 'duo'} Brute campaign wins after a full barricade break`,
    { timeout: 30_000 }, async (t) => {
      const room = await openRoom(t, 'brute');
      const host = await room.join('Striker');
      const wiper = partySize === 1 ? host : await room.join('Wiper');
      const kill = (serial) => {
        const targetId = 'shambler-' + String(serial).padStart(3, '0');
        return host.command('strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId));
      };
      await host.phase('begin', 'PREP');
      const itemId = host.last.you.nearbyItems[0];
      assert.ok(itemId);
      await host.command('pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
      await host.command('dropItem', { itemId }, (f) => !f.you.inventory.length);
      await host.phase('start', 'R1');
      await host.move('corner-a');
      await kill(1);
      room.now += 1_000;
      await kill(2);
      await host.move('corner-b');
      room.now += 1_000;
      await kill(3);
      assert.equal(host.last.haunt.phase, 'BREATHER_1');

      await host.phase('skipBreather', 'R2');
      for (let i = 1; i <= 4; i++) {
        if (i > 1) room.now += 1_000;
        await kill(i);
      }
      await host.move('spine');
      room.now += 2_500; // 4.5 seconds since wave two. The first 1.5-second tell opens.
      const board = await host.snapshot((f) => f.haunt.brute.windup?.kind === 'brute-board', 'board windup');
      const status = await room.status();
      const event = status.recentEvents.find((e) => e.type === 'attack-started' && e.kind === 'brute-board');
      assert.equal(event?.cue, 'BRUTE_WINDUP');
      const attack = board.haunt.attacks.find((a) => a.id === event.id);
      assert.equal(attack.cue, 'BRUTE_WINDUP');
      assert.equal(attack.hitInMs, 1_500);
      assert.equal(status.brute.barricade.hp, 50);
      room.now += 13_500;
      const broken = await host.snapshot((f) => f.haunt.barricade.broken, 'third swing');
      assert.equal(broken.haunt.brute.nodeId, 'hall-fork');
      const repaired = await finishBruteHold(room, host, wiper, 'Board', 10_000);
      assert.equal(repaired.haunt.phase, 'BREATHER_2');
      await host.phase('skipBreather', 'R3');
      await host.move('corner-b');
      await kill(1);
      if (partySize === 2) {
        room.now += 1_000;
        await kill(2);
        await wiper.move('hall-fork');
        await wiper.move('spine');
      }
      await host.move('spine');
      for (let i = 0; i < 3; i++) {
        room.now += 1_000;
        await host.command('strike', { targetId: 'brute' }, (f) => f.you.strikeReadyInMs === 1_000);
      }
      assert.equal(host.last.haunt.brute.fall.strikerId, host.id);
      await wiper.move('mouth');
      const won = await finishBruteHold(room, wiper, host, 'Wipe', 3_000);
      assert.equal(won.haunt.phase, 'COMPLETE');
      assert.equal((await room.status()).brute.outcome, 'BRUTE_LAID_TO_REST');

      await host.expectReply('allStop', {}, 'HAUNT_OVER');
      const terminal = await room.post('all-stop', host, {});
      assert.equal(terminal.ok, false);
      assert.equal(terminal.phase, 'COMPLETE');
      assert.ok(!host.events.some((e) => e.event === 'unifiedAllStop'));
    });
}
