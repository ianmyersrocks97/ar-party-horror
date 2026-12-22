// Wave 15 / Deep One, Android mimic and Spitter on the unified LAN host. Phones use real loopback connections and
// public commands only; the engine is read directly solely to prove what it keeps private.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { openRoom, walk } from './support/wave14-room.mjs';
import { hold, keep, tick } from './support/wave15-room.mjs';
import {
  DEEP_ONE_SCENARIO_ID, MIMIC_SCENARIO_ID, SPITTER_SCENARIO_ID, clear, dropAndroid, selfRing, step, toDeepFinale,
  toMimicR3, toSpitterR3, trueCard, until,
} from './support/wave15b-room.mjs';

const BAD_COMMON = [['reportMotion', { isStill: true }], ['reportMotion', { isStill: false }], ['reportPose', { still: true }],
  ['move', { toNodeId: 'hall', isStill: true }], ['holdAck'], ['cancel'], ['nope']];
const BAD = {
  'deep-one': [['beginLight'], ['beginLight', { attemptId: ' ' }], ['beginLight', { attemptId: 'rite-a1', glyph: 'hook' }],
    ['finishLight', { channelId: 'c' }], ['beginMirror', { attemptId: 'rite-a1' }], ['beginMirror', { cardId: 'card-1' }],
    ['beginMirror', { attemptId: 'rite-a1', cardId: 'card-9' }], ['finishMirror', { channelId: 'c' }],
    ['beginCircle', { attemptId: 'rite-a1' }], ['strike', { targetId: 'deep-one', damage: 999 }]],
  mimic: [['beginCall'], ['beginCall', { attemptId: 'one' }], ['beginCall', { attemptId: 1.5 }], ['beginCall', { attemptId: 1, nodeId: 'hall' }],
    ['finishCall', { attemptId: 1 }], ['beginCut', { attemptId: 1 }], ['finishCut'], ['beginCapture'],
    ['finishCapture', { attemptId: 1, channelId: 'c', isStill: true }], ['beginDefuse', { required: 1 }], ['finishDefuse']],
  spitter: [['takeBait', { nodeId: 'hall' }], ['ringBell'], ['dropBell'], ['ringBell', { nodeId: 'hall', now: true }],
    ['dropBell', { nodeId: 'hall', ringsInMs: 1 }], ['strike', { targetId: 'spitter', damage: 999 }]],
};
const events = (list) => list.filter((e) => e.gameType === undefined).slice(-6);
const view = (value) => JSON.stringify(value, (key, v) => {
  if (key.startsWith('gameType') || key === 'hauntRevision') return undefined;
  return key === 'recentEvents' && Array.isArray(v) ? events(v) : v;
});
async function party(t, type, nonce = 11, names = ['One', 'Two']) {
  const room = await openRoom(t, type, { matchNonce: nonce });
  const phones = [];
  for (const name of names) phones.push(await room.join(name));
  return { room, phones };
}
async function publicStatus(room) {
  const { roomId, serverTimeMs, ...status } = await room.status();
  return status;
}
function restores(room, phones) {
  const ids = [null, ...phones.map((p) => p.id)];
  const before = ids.map((id) => room.engine.getSnapshot(id));
  room.engine.restore(JSON.parse(JSON.stringify(room.engine.checkpoint())), room.now);
  assert.deepEqual(ids.map((id) => room.engine.getSnapshot(id)), before);
}

for (const [type, scenarioId, place] of [['deep-one', DEEP_ONE_SCENARIO_ID, -4], ['mimic', MIMIC_SCENARIO_ID, -3], ['spitter', SPITTER_SCENARIO_ID, -2]]) {
  test(`${type}: direct startup, solo declared before start, strict command allowlist`, async (t) => {
    const room = await openRoom(t, type, { matchNonce: 11 });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 33);
    assert.equal(initial.availableHaunts.at(place), type);
    assert.equal(initial.scenarioId, scenarioId);
    assert.equal(initial[type].scenarioId, scenarioId);
    assert.equal(initial.lamp, null);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    assert.equal((await room.status())[type].soloHard, true);
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD[type]]) await host.expectReply(command, fields, 'BAD_COMMAND');
  });
}

describe('Wave 15 LAN / deep-one', () => {
  test('circle holders needed is a public number', async (t) => {
    const { room } = await party(t, 'deep-one', 11, ['A', 'B', 'C', 'D']);
    assert.equal((await room.status())['deep-one'].ritual.circle.required, 1);
  });

  test('two phones win; a dropped light-holder rejoins inside the grace and a restore keeps the rite', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'deep-one');
    const [speaker] = phones;
    let [, reader] = phones;
    await toDeepFinale(room, phones);
    const cardId = trueCard(reader);
    const { attemptId, poolNodeId, mirrorNodeId } = speaker.last.haunt.ritual;
    await walk(reader, poolNodeId);
    await walk(speaker, mirrorNodeId);
    await reader.expectReply('beginMirror', { attemptId, cardId }, 'WRONG_NODE');
    let light = await hold(reader, 'beginLight', { attemptId });
    const mirror = await hold(speaker, 'beginMirror', { attemptId, cardId });
    await keep(room, phones, 1_000, [light, mirror]);
    assert.equal((await room.status())['deep-one'].ritual.spokenCardId, cardId);
    await reader.disconnect();
    await keep(room, [speaker], 1_000, [mirror]);
    assert.ok(speaker.last.haunt.ritual.graceRemainingMs > 0, 'the drop is inside its grace');
    reader = await room.join('Two', { previous: reader });
    phones[1] = reader;
    assert.equal(reader.last.you.hold, null, 'no automatic re-hold');
    assert.equal(reader.last.you.glyphs.length, 3, 'the Reader keeps the glyphs');
    restores(room, phones);
    await keep(room, phones, 2_500, [mirror]); // the drop left a 3 s hold cooldown
    light = await hold(reader, 'beginLight', { attemptId });
    await keep(room, phones, 4_500, [light, mirror]);
    const full = (await room.status())['deep-one'].ritual;
    assert.equal(full.creditMs, full.durationMs);
    await speaker.command('finishMirror', { attemptId, channelId: mirror.channelId }, (f) => f.haunt.phase === 'COMPLETE');
    const status = await room.status();
    assert.equal(status['deep-one'].outcome, 'DEEP_ONE_BANISHED');
    assert.doesNotMatch(JSON.stringify(status), /trueCardId|privateLog|"director"/);
    assert.doesNotMatch(JSON.stringify(status['deep-one'].ritual), /"glyph"/);
  });

  test('privacy: two different true names are byte-identical outside the Reader until a card is tapped', { timeout: 250_000 }, async (t) => {
    const runs = [];
    for (const nonce of [11, 12, 13, 14]) {
      const { room, phones } = await party(t, 'deep-one', nonce);
      await toDeepFinale(room, phones);
      const [speaker, reader] = phones;
      const shared = view([await publicStatus(room), room.engine.getSnapshot(null), events(room.engine.getLog()),
        speaker.last.haunt, speaker.last.players, { ...speaker.last.you, gameType: undefined }, speaker.last.deepOne]);
      assert.deepEqual(speaker.last.you.glyphs, [], 'only the Reader has glyphs');
      const frames = JSON.stringify(speaker.frames.filter((f) => f.type === 'snapshot').map((f) => f.you.glyphs));
      assert.doesNotMatch(frames, /hook|ring|eye|fork|wave|tooth/);
      runs.push({ shared, glyphs: reader.last.you.glyphs.join() });
      if (runs.some((r) => r.glyphs !== runs[0].glyphs)) break;
    }
    const other = runs.at(-1);
    assert.notEqual(runs[0].glyphs, other.glyphs, 'non-vacuous: the secrets differ');
    assert.equal(runs[0].shared, other.shared);
  });
});

describe('Wave 15 LAN / mimic', () => {
  test('two phones shut it down; stillness comes only from the pose stream; a dropped seat rejoins and restores', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'mimic');
    const [captor] = phones;
    let [, other] = phones;
    await dropAndroid(room, phones);
    const { attemptId } = captor.last.haunt.calls;

    // No still sample from the host, no capture.
    let grab = await hold(captor, 'beginCapture', { attemptId });
    await keep(room, phones, 1_500, [grab]);
    await captor.expectReply('finishCapture', { attemptId, channelId: grab.channelId }, 'NOT_STILL');
    // A jitter under the shared stillness threshold is not a twitch.
    await captor.pose('spine');
    for (const dx of [0.02, 0]) {
      room.now += 200;
      await captor.pose('spine', { dx });
    }
    assert.equal(captor.last.you.hold?.id, grab.channelId);
    // Two moving samples break the hold.
    for (const dx of [0.3, 0]) {
      room.now += 100;
      await captor.pose('spine', { dx });
    }
    await captor.wait('capture broken by the host-forwarded motion', () => captor.last.you.hold === null);
    await keep(room, phones, 3_000, []);
    grab = await hold(captor, 'beginCapture', { attemptId });
    await keep(room, phones, 1_500, [grab]);
    await captor.pose('spine');
    await captor.command('finishCapture', { attemptId, channelId: grab.channelId }, (f) => f.haunt.down?.captured === true);
    const core = await hold(captor, 'beginCore', { attemptId });
    await keep(room, phones, 3_000, [core]);
    await captor.command('finishCore', { attemptId, channelId: core.channelId }, (f) => f.haunt.down?.coreOut === true);

    let mine = await hold(captor, 'beginDefuse');
    await hold(other, 'beginDefuse');
    assert.equal((await room.status()).mimic.shutdown.required, 2);
    await keep(room, phones, 1_000, [mine]);
    await other.disconnect();
    await keep(room, [captor], 1_000, [mine]);
    other = await room.join('Two', { previous: other });
    phones[1] = other;
    assert.equal(other.last.you.hold, null, 'no automatic re-hold');
    restores(room, phones);
    await keep(room, phones, 3_000, [mine]);
    const theirs = await hold(other, 'beginDefuse');
    const status = await room.status();
    assert.equal(status.mimic.breaker.heldBy, null);
    assert.ok(!JSON.stringify(status).includes(mine.channelId), 'no hold id on the shared screen');
    assert.doesNotMatch(JSON.stringify(status), /"(stillFresh|holdReadyInMs|trackingState)"/);
    await keep(room, phones, 5_000, [mine, theirs]);
    await captor.command('finishDefuse', { channelId: mine.channelId }, (f) => f.haunt.phase === 'COMPLETE');
    assert.equal((await room.status()).mimic.outcome, 'MIMIC_SHUT_DOWN');
  });

  test('privacy: one still and one twitching phone give byte-identical views to everyone else', async (t) => {
    const runs = [];
    for (const dx of [0, 0.3]) {
      const { room, phones } = await party(t, 'mimic');
      await toMimicR3(room, phones);
      const [watcher, subject] = phones;
      for (const x of [0, dx, 0]) {
        room.now += 100;
        await subject.pose(subject.last.you.nodeId, { dx: x });
      }
      const still = room.engine.getSnapshot(subject.id).you.stillFresh;
      room.now += 500;
      await watcher.snapshot((f) => f.at >= subject.last.at + 500, 'a tick after the poses');
      runs.push({
        still,
        shared: view([await publicStatus(room), room.engine.getSnapshot(null), events(room.engine.getLog()),
          watcher.last.haunt, watcher.last.players, { ...watcher.last.you, gameType: undefined }]),
      });
    }
    assert.notEqual(runs[0].still, runs[1].still, 'non-vacuous: the private stillness differs');
    assert.equal(runs[0].shared, runs[1].shared);
  });
});

describe('Wave 15 LAN / spitter', () => {
  test('solo drops a timed bell, never rings it; a party rings, never drops', async (t) => {
    const solo = await party(t, 'spitter', 11, ['Only']);
    const [only] = solo.phones;
    await only.phase('begin', 'PREP');
    await only.phase('start', 'R1');
    await only.expectReply('strike', { targetId: 'spitter' }, 'BOSS_IMMUNE');
    await only.expectReply('cancel', { channelId: 'c' }, 'NO_ACTIVE_HOLD');
    await clear(solo.room, solo.phones);
    await only.snapshot((f) => f.haunt.phase === 'BREATHER_1', 'R1 cleared');
    await only.phase('skipBreather', 'R2');
    await only.expectReply('ringBell', { nodeId: only.last.you.nodeId }, 'SOLO_USES_DROP');
    await clear(solo.room, solo.phones);
    await until(solo.room, solo.phones, () => !only.last.haunt.enemies.some((e) => e.nodeId === only.last.you.nodeId), 'alone');
    await only.command('dropBell', { nodeId: only.last.you.nodeId }, (f) => f.haunt.bell !== null);

    const duo = await party(t, 'spitter');
    await duo.phones[0].phase('begin', 'PREP');
    await duo.phones[0].phase('start', 'R1');
    await duo.phones[0].expectReply('ringBell', { nodeId: 'hall' }, 'WRONG_PHASE');
    await duo.phones[0].expectReply('dropBell', { nodeId: 'hall' }, 'WRONG_PHASE');
  });

  test('a seat that rings in its own puddle is told why it did not count', async (t) => {
    const { room, phones } = await party(t, 'spitter');
    await selfRing(room, phones);
    const miss = (await room.status()).recentEvents.find((e) => e.type === 'no-score');
    assert.equal(miss?.reason, 'same-seat');
    assert.equal(phones[0].last.haunt.practiced, false);
  });

  test('two phones dissolve it; two ring-ins to a third step; a dropped ringer rejoins and restores', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'spitter');
    const [baiter] = phones;
    let [, ringer] = phones;
    await toSpitterR3(room, phones);
    const scored = (n) => () => baiter.last.haunt.score >= n || baiter.last.haunt.phase !== 'R3';
    await step(room, phones, scored(1));
    assert.equal(baiter.last.haunt.score, 1);
    assert.ok((await room.status()).spitter.spitter.hardenedInMs > 0);
    await ringer.disconnect();
    await tick(room, [baiter]);
    ringer = await room.join('Two', { previous: ringer });
    phones[1] = ringer;
    restores(room, phones);
    const status = await room.status();
    assert.equal(typeof status.spitter.cutWarning, 'boolean');
    assert.doesNotMatch(JSON.stringify(status.spitter), /"(wouldCut|strikeTargets|hold)"/);
    assert.equal(typeof ringer.last.you.wouldCut, 'boolean');
    assert.equal(typeof ringer.last.you.bellReadyInMs, 'number');
    await step(room, phones, scored(3));
    const done = await room.status();
    assert.equal(done.phase, 'COMPLETE');
    assert.equal(done.spitter.outcome, 'SPITTER_DISSOLVED');
  });
});
