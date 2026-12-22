// Wave 15 / H2-03 Star-spawn and H5-02 Smoke in the Lamp on the unified LAN host. Phones use real loopback connections
// and public commands only; the engine is read directly solely to prove what it keeps private.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { openRoom, walk } from './support/wave14-room.mjs';
import {
  LAMP_SCENARIO_ID, STAR_SPAWN_SCENARIO_ID, beginWish, clear, hold, keep, leaveOneName, poolTraps, grantWish, speakName,
  tick, toLampFinale, toStarFinale, winStarSpawn,
} from './support/wave15-room.mjs';

const BAD_COMMON = [['reportMotion', { isStill: false }], ['reportPose', { still: true }], ['move', { toNodeId: 'hall', isStill: true }], ['holdAck'], ['cancel']];
const BAD_STAR = [
  ['beginLamp', { nodeId: 'mouth' }], ['finishLamp'], ['beginCircle', { seats: 1 }], ['beginMirror', { attemptId: 'rite-a1' }],
  ['beginMirror', { cardId: 'card-1' }], ['beginMirror', { attemptId: 'rite-a1', cardId: 'card-6' }],
  ['beginMirror', { attemptId: 'rite-a1', cardId: 'Vekzol' }], ['finishMirror', { channelId: 'c' }],
  ['strike', { targetId: 'star-spawn', damage: 999 }], ['finishCircle', { channelId: 'c' }],
];
const BAD_LAMP = [
  ['beginOpen'], ['beginOpen', { attemptId: ' ' }], ['beginWish', { attemptId: 'wish-1' }],
  ['beginWish', { attemptId: 'wish-1', words: ['a'] }], ['beginWish', { attemptId: 'wish-1', words: ['a', 'b', 'c', 'd', 'e'] }],
  ['beginWish', { attemptId: 'wish-1', words: ['a', 'b', 'c', 'd'], ending: 'kill' }],
  ['beginWish', { attemptId: 'wish-1', words: [1, 2, 3, 4], ending: 'seal' }], ['finishWish', { channelId: 'c' }],
  ['finishWish', { attemptId: 'wish-1' }], ['takeOffer'], ['takeOffer', { offerId: 'offer-1', heal: 100 }],
  ['strike', { targetId: 'smoke', damage: 999 }],
];
const RESPECT = /djinn|jinn|genie|demon/i;
const events = (list) => list.filter((e) => e.gameType === undefined).slice(-6);
const view = (value) => JSON.stringify(value, (key, v) => {
  if (key.startsWith('gameType') || key === 'hauntRevision') return undefined;
  return key === 'recentEvents' && Array.isArray(v) ? events(v) : v;
});
async function party(t, type, nonce, names = ['One', 'Two']) {
  const room = await openRoom(t, type, { matchNonce: nonce });
  const phones = [];
  for (const name of names) phones.push(await room.join(name));
  return { room, phones };
}
async function publicStatus(room) {
  const { roomId, serverTimeMs, ...status } = await room.status();
  return status;
}

describe('Wave 15 LAN / star-spawn', () => {
  test('direct startup, solo declared before start, strict command allowlist, circle size is public', async (t) => {
    const room = await openRoom(t, 'star-spawn', { matchNonce: 11 });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-7), 'star-spawn');
    assert.equal(initial.scenarioId, STAR_SPAWN_SCENARIO_ID);
    assert.equal(initial['star-spawn'].scenarioId, STAR_SPAWN_SCENARIO_ID);
    assert.equal(initial.lamp, null);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    assert.equal((await room.status())['star-spawn'].soloHard, true);
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_STAR]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await room.join('Two');
    await room.join('Three');
    await room.join('Four');
    assert.equal((await room.status())['star-spawn'].ritual.circle.required, 2, 'one seat may be missing from three up');
  });

  test('two phones win; hands out of view come from the pose stream; a dropped speaker rejoins and a restore keeps the rite', {
    timeout: 250_000,
  }, async (t) => {
    const { room, phones } = await party(t, 'star-spawn', 11);
    const [holder] = phones;
    let [, speaker] = phones;
    await toStarFinale(room, phones);
    const cardId = await leaveOneName(room, phones);

    await clear(room, phones);
    await walk(holder, 'hall');
    let circle = await hold(holder, 'beginCircle');
    await holder.pose('hall');
    assert.equal(holder.last.you.hold?.id, circle.channelId);
    const mark = holder.frames.length;
    for (const dx of [0.3, 0]) {
      room.now += 100;
      await holder.pose('hall', { dx });
    }
    await holder.wait('circle dropped by the host-forwarded motion', () =>
      holder.frames.slice(mark).find((f) => f.type === 'snapshot' && f.you.hold === null));
    await keep(room, phones, 3_500, []);

    // The speaker (not the host, whose drop would freeze play) loses the link mid-name.
    await keep(room, phones, 2_000, []); // past the next husk wave
    await clear(room, phones); // fresh husks are too far from a star-lamp to snuff it during the drop
    await walk(holder, 'hall');
    circle = await hold(holder, 'beginCircle');
    await walk(speaker, 'spine');
    const { attemptId } = speaker.last.haunt.ritual;
    await hold(speaker, 'beginMirror', { attemptId, cardId });
    await keep(room, phones, 1_000, [circle]);
    await speaker.disconnect();
    await keep(room, [holder], 1_000, [circle]);
    assert.ok(holder.last.haunt.ritual.graceRemainingMs > 0, 'the drop is inside its grace');
    speaker = await room.join('Two', { previous: speaker });
    phones[1] = speaker;
    assert.equal(speaker.last.you.hold, null, 'no automatic re-hold');
    const ids = [null, holder.id, speaker.id];
    const before = ids.map((id) => room.engine.getSnapshot(id));
    room.engine.restore(JSON.parse(JSON.stringify(room.engine.checkpoint())), room.now);
    assert.deepEqual(ids.map((id) => room.engine.getSnapshot(id)), before);
    await keep(room, phones, 2_000, [circle]); // the drop left a 3 s hold cooldown
    const mirror = await hold(speaker, 'beginMirror', { attemptId, cardId });
    await keep(room, phones, 4_500, [circle, mirror]);
    await speaker.command('finishMirror', { attemptId, channelId: mirror.channelId }, (f) => f.haunt.phase === 'COMPLETE');
    const status = await room.status();
    assert.equal(status.phase, 'COMPLETE');
    assert.equal(status['star-spawn'].outcome, 'STAR_SPAWN_BANISHED');
  });

  test('privacy: two different true names give byte-identical views and public JSON until the first strike', {
    timeout: 200_000,
  }, async (t) => {
    const runs = [];
    for (const nonce of [11, 12]) {
      const { room, phones } = await party(t, 'star-spawn', nonce);
      const samples = [];
      let ticks = 0;
      let open = true;
      await winStarSpawn(room, phones, async () => {
        open &&= phones[0].last.haunt.cards.every((c) => !c.struck);
        if (!open || ++ticks % 4 !== 0 || phones[0].last.haunt.phase !== 'R3') return;
        samples.push(view([await publicStatus(room), room.engine.getSnapshot(null), events(room.engine.getLog()),
          phones.map((p) => [p.last.haunt, p.last.players, p.last.starSpawn])]));
      });
      const status = await room.status();
      assert.equal(status.phase, 'COMPLETE');
      const shared = JSON.stringify([status, room.engine.getSnapshot(null), room.engine.getLog(), phones.map((p) => [p.events, p.frames.filter((f) => f.type === 'snapshot')])]);
      assert.doesNotMatch(shared, /"(trueId|secret|order|director|privateLog|matchNonce)"/);
      runs.push({ samples, secret: room.engine.getDirectorSnapshot().director.secret });
    }
    assert.notDeepEqual(runs[0].secret, runs[1].secret, 'non-vacuous: the secrets differ');
    assert.ok(runs[0].samples.length > 3, `non-vacuous (${runs[0].samples.length})`);
    assert.deepEqual(runs[0].samples, runs[1].samples);
  });
});

// Every word of the respect rule, over everything the host sends for this haunt. The haunt menu and the other haunts'
// empty status keys are shared by all haunts and are dropped first.
function assertRespect(status, phones, room) {
  const { availableHaunts, ...rest } = status;
  const own = JSON.stringify(rest, (_key, v) => (v === null ? undefined : v));
  assert.doesNotMatch(own, RESPECT);
  assert.doesNotMatch(JSON.stringify([room.engine.getSnapshot(null), room.engine.getLog(),
    phones.map((p) => [p.events, p.frames])], (key, v) => (key === 'availableHaunts' ? undefined : v)), RESPECT);
}

describe('Wave 15 LAN / lamp', () => {
  test('direct startup, solo declared before start, strict command allowlist, the Smoke cannot be struck', async (t) => {
    const room = await openRoom(t, 'lamp', { matchNonce: 11 });
    const initial = await room.status();
    assert.equal(initial.availableHaunts.length, 34);
    assert.equal(initial.availableHaunts.at(-6), 'lamp');
    assert.equal(initial.scenarioId, LAMP_SCENARIO_ID);
    assert.equal(initial.lamp.scenarioId, LAMP_SCENARIO_ID);
    assert.deepEqual(Object.keys(initial.lamp.smoke), ['nodeId', 'outcome']);
    assert.equal(initial.boss, null);
    const host = await room.join('Host');
    assert.equal(host.last.haunt.soloNotice, 'solo: hard');
    for (const [command, fields = {}] of [...BAD_COMMON, ...BAD_LAMP]) await host.expectReply(command, fields, 'BAD_COMMAND');
    await host.phase('begin', 'PREP');
    await host.phase('start', 'R1');
    await host.expectReply('strike', { targetId: 'smoke' }, 'SMOKE_UNTOUCHABLE');
    await host.expectReply('takeOffer', { offerId: 'offer-1' }, 'WRONG_PHASE');
    assertRespect(await room.status(), [host], room);
  });

  test('two phones pool their traps and win; a dropped lamp-holder rejoins and a restore keeps both notebooks', {
    timeout: 250_000,
  }, async (t) => {
    const { room, phones } = await party(t, 'lamp', 11);
    await toLampFinale(room, phones);
    const words = await poolTraps(room, phones);
    const [wisher] = phones;
    let [, keeper] = phones;

    // The second seat (not the host, whose drop would freeze play) holds the lamp.
    await beginWish([keeper, wisher], words, 'free');
    const notebook = keeper.last.you.notebook;
    await keeper.disconnect();
    await tick(room, [wisher]);
    assert.equal(wisher.last.you.hold, null, 'the lamp dropped, so the wish went with it');
    assert.equal(wisher.last.haunt.wish.twisted, 0);
    keeper = await room.join('Two', { previous: keeper });
    phones[1] = keeper;
    assert.deepEqual(keeper.last.you.notebook, notebook);
    assert.equal(keeper.last.you.hold, null);
    const ids = [null, wisher.id, keeper.id];
    const before = ids.map((id) => room.engine.getSnapshot(id));
    room.engine.restore(JSON.parse(JSON.stringify(room.engine.checkpoint())), room.now);
    assert.deepEqual(ids.map((id) => room.engine.getSnapshot(id)), before);
    await keep(room, phones, 3_000, []);
    await grantWish(room, phones, words, 'free');

    const status = await room.status();
    assert.equal(status.phase, 'COMPLETE');
    assert.equal(status.lamp.outcome, 'LAMP_FREED');
    assert.equal('answer' in status.lamp.wish, false, 'the answer stays off the shared screen');
    assert.doesNotMatch(JSON.stringify(status), /"(notebook|offer|answer|traps|sweet|voiceSpent|wishDraft|truth|hp)":(?!null)/);
    assertRespect(status, phones, room);
  });

  test('privacy: two different answers give byte-identical public JSON and views outside each notebook and offer', {
    timeout: 250_000,
  }, async (t) => {
    const written = [];
    for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => written.push(args.join(' ')));
    const runs = [];
    // Under seed 42 these two nonces draw the same word set and different true words.
    for (const nonce of [11, 12]) {
      const { room, phones } = await party(t, 'lamp', nonce);
      const samples = [];
      let ticks = 0;
      await toLampFinale(room, phones);
      const words = await poolTraps(room, phones, async () => {
        if (++ticks % 8 !== 0) return;
        samples.push(view([await publicStatus(room), room.engine.getSnapshot(null), events(room.engine.getLog()),
          phones.map((p) => ({ haunt: p.last.haunt, players: p.last.players, you: { ...p.last.you, notebook: undefined, offer: undefined, gameType: undefined } }))]));
      });
      runs.push({ samples, words, books: JSON.stringify(phones.map((p) => p.last.you.notebook)) });
      for (const [i, phone] of phones.entries()) {
        const others = phones.filter((_p, j) => j !== i).flatMap((p) => p.last.you.notebook.traps);
        const mine = JSON.stringify(phone.last.you);
        for (const trap of others) assert.ok(!mine.includes(`"${trap.word}"`), 'another seat\'s trap word');
      }
    }
    assert.notDeepEqual(runs[0].words, runs[1].words, 'non-vacuous: the answers differ');
    assert.notEqual(runs[0].books, runs[1].books);
    assert.ok(runs[0].samples.length > 10, `non-vacuous (${runs[0].samples.length})`);
    assert.deepEqual(runs[0].samples, runs[1].samples);
    assert.doesNotMatch(written.join(), /notebook|traps|offer-/);
  });
});
