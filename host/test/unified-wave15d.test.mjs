// Wave 15 / Scarecrow on the unified LAN host. Phones use real loopback connections, public commands and real
// `poseUpdate` frames; the engine is read directly solely to check its log.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { stepClock, walk } from './support/wave14-room.mjs';
import { hold, tick } from './support/wave15-room.mjs';
import { party } from './support/wave15c-room.mjs';
import {
  AWAY, SCARECROW_SCENARIO_ID, aim, objective, sampleFor, send, step, straw, toR2, toR3, until,
} from './support/wave15d-room.mjs';

const BAD = [['reportGaze', { onTarget: true }], ['reportPose', { rotation: [0, 0, 0, 1] }], ['reportMotion', { isStill: true }],
  ['watch'], ['look'], ['move', { toNodeId: 'hall', rotation: [0, 0, 0, 1] }], ['holdAck'], ['cancel'], ['beginCut'],
  ['beginCut', { attemptId: 'attempt-1', watched: true }], ['beginCut', { attemptId: 'attempt-1', durationMs: 1 }],
  ['finishCut', { channelId: 'c' }], ['finishCut', { attemptId: 'attempt-1' }], ['beginPull', { attemptId: 'attempt-1', nodeId: 'mouth' }],
  ['finishPull', { attemptId: 'attempt-1', channelId: 'c', credit: 5000 }], ['strike', { targetId: 'crow-1', damage: 999 }],
  ['sidestep', { force: true }], ['start', { force: true }]];

test('scarecrow: direct startup, solo declared before start, strict command allowlist', async (t) => {
  const { room, phones: [host] } = await party(t, 'scarecrow', 11, ['Host']);
  const initial = await room.status();
  assert.equal(initial.availableHaunts.length, 34);
  assert.equal(initial.availableHaunts.at(-1), 'scarecrow');
  assert.equal(initial.scenarioId, SCARECROW_SCENARIO_ID);
  assert.equal(initial.scarecrow.scenarioId, SCARECROW_SCENARIO_ID);
  assert.equal(initial.gameType, 'scavenger_hunt');
  assert.equal(initial['crimson-jack'], null);
  assert.equal(host.last.haunt.soloNotice, 'solo: hard');
  assert.equal(initial.scarecrow.soloHard, true);
  for (const [command, fields = {}] of BAD) await host.expectReply(command, fields, 'BAD_COMMAND');
});

describe('Wave 15 LAN / scarecrow', () => {
  test('two phones: a pose in PREP readies the gaze, the watch is handed on with real turns, three knots and the heart win',
    { timeout: 250_000 }, async (t) => {
      const { room, phones } = await party(t, 'scarecrow');
      const [host, friend] = phones;
      await host.phase('begin', 'PREP');
      await host.expectReply('start', {}, 'NO_GAZE_POSE');
      await aim(room, host);
      await host.expectReply('start', {}, 'NO_GAZE_POSE');
      await aim(room, friend);
      room.now += 500; // PREP has no virtual clock: wait for the frame itself
      await host.snapshot((f) => f.haunt.gazeReadyIds.length === 2, 'both phones gaze-ready');
      assert.deepEqual((await room.status()).scarecrow.gazeReadyIds, [host.id, friend.id]);

      const watchers = [];
      let turnsOwed = 0;
      const spy = () => {
        const id = host.last.haunt.scarecrow.watcherId;
        if (id && id !== watchers.at(-1)) watchers.push(id);
        turnsOwed += phones.filter((p) => p.last.you.lookAway).length;
      };
      await host.phase('start', 'R1');
      await tick(room, phones);
      for (const phone of phones) await walk(phone, 'mouth');
      await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'R1 cleared');
      await host.phase('skipBreather', 'R2');
      await tick(room, phones);
      await objective(room, phones, 'Cut');
      await until(room, phones, () => host.last.haunt.phase === 'BREATHER_2', 'R2 cleared');
      await host.phase('skipBreather', 'R3');
      await tick(room, phones);
      for (let knot = 1; knot <= 3; knot += 1) {
        await objective(room, phones, 'Cut');
        await until(room, phones, () => { spy(); return straw(host).knots === knot; }, `knot ${knot}`);
      }
      await until(room, phones, () => { spy(); return straw(host).knotLockMs <= 5_000; }, 'heart unlocking');
      const shown = (await room.status()).scarecrow;
      assert.equal(shown.scarecrow.knots, 3);
      assert.ok(shown.scarecrow.knotLockMs > 0);
      await objective(room, phones, 'Pull');
      await host.snapshot((f) => f.haunt.phase === 'COMPLETE', 'won');
      const done = await room.status();
      assert.equal(done.scarecrow.outcome, 'SCARECROW_UNSTUFFED');
      assert.ok(watchers.length >= 3 && new Set(watchers).size === 2, `the watch was passed on: ${watchers}`);
      assert.ok(turnsOwed > 0, 'eyes gave out and only a real turn brought the seat back');
    });

  test('a propped phone that never turns owes a look away that ALL-STOP and resume cannot rest', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'scarecrow');
    const [host, friend] = phones;
    await toR2(room, phones);
    const propped = sampleFor(room, host);
    const run = async (ms) => {
      for (let i = 0; i < ms / 500; i += 1) {
        await send(room, host, propped);
        await aim(room, friend, AWAY);
        await tick(room, phones);
      }
    };
    await run(1_000);
    assert.equal(host.last.you.watching, true);
    await run(8_000);
    assert.equal(host.last.you.lookAway, true);
    assert.equal(host.last.you.watching, false);
    assert.equal(straw(host).watcherId, null);

    await friend.command('allStop', {}, (f) => f.haunt.phase === 'STOPPED');
    room.now += 10_000;
    await host.phase('resume', 'R2');
    await run(6_000);
    assert.equal(host.last.you.lookAway, true, 'a stop is not a turn');
    assert.equal(host.last.you.watching, false);

    await aim(room, host, AWAY);
    await tick(room, phones);
    assert.equal(host.last.you.lookAway, false, 'a real turn pays it');
  });

  test('looking away or losing tracking drops the watch, and the other phone learns nothing about why', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'scarecrow');
    const [host, friend] = phones;
    await toR2(room, phones);
    const only = (off) => async () => { await aim(room, host, off); await aim(room, friend, AWAY); await tick(room, phones); };
    await only(0)();
    assert.equal(straw(friend).watcherId, host.id);
    await only(AWAY)();
    assert.equal(straw(friend).watcherId, null);
    await only(0)();
    assert.equal(straw(friend).watcherId, host.id);
    await send(room, host, sampleFor(room, host), 'limited');
    await tick(room, phones);
    assert.equal(straw(friend).watcherId, null);
    assert.doesNotMatch(JSON.stringify(friend.last), /limited/);
    assert.ok(friend.last.players.every((p) => !('trackingState' in p)));
    const status = await room.status();
    assert.doesNotMatch(JSON.stringify([status.players, status.scarecrow, status.recentEvents]), /limited|tracking-|trackingState/);
  });

  test('three staring phones are crowded, the lash counts down and lands, and no pose ever leaves its own phone',
    { timeout: 250_000 }, async (t) => {
      const written = [];
      for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => written.push(args.join(' ')));
      const { room, phones } = await party(t, 'scarecrow', 11, ['One', 'Two', 'Three']);
      const [host, friend, third] = phones;
      await toR3(room, phones);
      for (const phone of phones) await walk(phone, straw(host).nodeId);
      await until(room, phones, () => straw(host).crowded, 'crowded', () => 0);
      const first = straw(host).lashInMs;
      assert.ok(first > 0 && first <= 7_500);
      await step(room, phones, () => 0);
      assert.ok(straw(host).lashInMs < first, 'it counts down');
      assert.equal((await room.status()).scarecrow.scarecrow.crowded, true);
      await until(room, phones, () => host.last.haunt.attacks.some((a) => a.kind === 'lash'), 'the lash', () => 0);
      const live = await room.status();
      const lash = live.attacks.find((a) => a.kind === 'lash');
      assert.ok(lash && !('targetId' in lash), 'the TV names rooms, not seats');
      assert.ok(live.recentEvents.some((e) => e.type === 'lash'));
      assert.equal(host.last.haunt.attacks.find((a) => a.kind === 'lash').targetId, host.id);
      const hp = () => phones.map((p) => p.last.you.hp);
      const before = hp();
      for (let i = 0; i < 3; i += 1) await stepClock(room, phones, 500); // nobody sidesteps
      assert.ok(hp().every((now, i) => now <= before[i] - 20), `${before} -> ${hp()}`);

      // A distinctive pose from the first phone: none of its numbers may reach anyone else.
      const secret = sampleFor(room, host, 0.1234, 1.4321);
      await send(room, host, secret);
      await tick(room, phones);
      const numbers = [secret.position[1], secret.rotation[1], secret.rotation[3]].map(String);
      const shared = JSON.stringify([
        await room.status(), room.engine.getLog(), written,
        [friend, third].map((p) => [p.frames.slice(1), p.events]),
      ]);
      for (const n of numbers) assert.ok(!shared.includes(n), `pose number ${n} leaked`);
      assert.doesNotMatch(shared, /"blindFwd"|"gaze":|"fwd"/);
      assert.doesNotMatch(JSON.stringify([await room.status(), room.engine.getLog(), friend.last, third.last]), /"rotation"|"position"/);
      for (const other of [friend, third]) {
        assert.ok(other.events.filter((e) => e.event === 'partyPoses').every((e) => e.body.poses.every((p) => p.playerId === other.id)));
      }
    });

  test('solo: hard, one gaze phone starts it, a long look roots it long enough to cut', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'scarecrow', 11, ['Only']);
    const [only] = phones;
    await only.phase('begin', 'PREP');
    await only.expectReply('start', {}, 'NO_GAZE_POSE');
    await aim(room, only);
    await only.phase('start', 'R1');
    await only.phase('allStop', 'STOPPED');
    await only.phase('resume', 'R1');
    await tick(room, phones);
    await walk(only, 'mouth');
    await until(room, phones, () => only.last.haunt.phase === 'BREATHER_1', 'R1 cleared', () => AWAY);
    await only.phase('skipBreather', 'R2');
    await tick(room, phones);
    for (let i = 0; i < 9; i += 1) await step(room, phones, () => 0);
    assert.equal(only.last.you.watching, true);
    await step(room, phones, () => AWAY);
    assert.ok(straw(only).rootedMs > 5_000, `rooted ${straw(only).rootedMs}`);
    const { attemptId } = straw(only);
    const held = await hold(only, 'beginCut', { attemptId });
    await until(room, phones, () => only.last.you.hold.remainingMs === 0, 'cut credited', () => AWAY);
    await only.command('finishCut', { attemptId, channelId: held.channelId }, (f) => f.haunt.scarecrow.knots === 1);
  });
});
