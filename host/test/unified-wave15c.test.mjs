// Wave 15 / Crimson Jack on the unified LAN host. Phones use real loopback connections and public commands only; the
// engine is read directly solely to prove what it keeps private.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { stepClock, walk } from './support/wave14-room.mjs';
import { hold, keep, tick } from './support/wave15-room.mjs';
import { clear } from './support/wave15b-room.mjs';
import {
  JACK_SCENARIO_ID, allClues, finishRite, heirParty, party, pooled, startRite, toR3,
} from './support/wave15c-room.mjs';

const BAD = [['reportMotion', { isStill: true }], ['reportPose', { still: true }], ['move', { toNodeId: 'hall', isStill: true }],
  ['holdAck'], ['cancel'], ['nope'], ['readStone', { nodeId: 'spine' }], ['beginDoor', { nodeId: 'hall-fork' }], ['finishDoor'],
  ['beginRite'], ['beginRite', { attemptId: 'rite-a1' }], ['beginRite', { facing: 'door' }],
  ['beginRite', { attemptId: 'rite-a1', facing: 'north' }], ['beginRite', { attemptId: 'rite-a1', facing: 'door', gift: 'ring' }],
  ['beginRite', { attemptId: 'rite-a1', facing: 'door', spot: 'mouth' }], ['finishRite', { channelId: 'c' }],
  ['finishRite', { attemptId: 'rite-a1', channelId: 'c', facing: 'door' }], ['strike', { targetId: 'jack', damage: 999 }]];
const events = (list) => list.filter((e) => e.gameType === undefined).slice(-8);
const view = (value) => JSON.stringify(value, (key, v) => {
  if (key.startsWith('gameType') || key === 'hauntRevision' || key === 'clues') return undefined;
  return key === 'recentEvents' && Array.isArray(v) ? events(v) : v;
});
// Everything outside the seats' own clue lists: TV, public snapshot, log and each phone's frame.
async function shared(room, phones) {
  const { roomId, serverTimeMs, ...status } = await room.status();
  return view([status, room.engine.getSnapshot(null), events(room.engine.getLog()),
    phones.map((p) => [p.last.haunt, p.last.players, p.last.you])]);
}
function restores(room, phones) {
  const ids = [null, ...phones.map((p) => p.id)];
  const before = ids.map((id) => room.engine.getSnapshot(id));
  room.engine.restore(JSON.parse(JSON.stringify(room.engine.checkpoint())), room.now);
  assert.deepEqual(ids.map((id) => room.engine.getSnapshot(id)), before);
}
const other = (list, value) => list.find((v) => v !== value);
// "facing" appears as a clue category and clue timer; only a chosen value (a string) would be a leak.
const PRIVATE = /"(answer|clues|order|not|director|privateLog)"|"facing":"/;

test('crimson-jack: direct startup, solo declared before start, strict command allowlist', async (t) => {
  const { room, phones: [host] } = await party(t, 'crimson-jack', 11, ['Host']);
  const initial = await room.status();
  assert.equal(initial.availableHaunts.length, 33);
  assert.equal(initial.availableHaunts.at(-1), 'crimson-jack');
  assert.equal(initial.scenarioId, JACK_SCENARIO_ID);
  assert.equal(initial['crimson-jack'].scenarioId, JACK_SCENARIO_ID);
  assert.equal(initial.spitter, null);
  assert.equal(host.last.haunt.soloNotice, 'solo: hard');
  assert.equal(initial['crimson-jack'].soloHard, true);
  for (const [command, fields = {}] of BAD) await host.expectReply(command, fields, 'BAD_COMMAND');
});

describe('Wave 15 LAN / crimson-jack', () => {
  test('two phones: a wrong rest gives no hint, a dropped door-holder rejoins and restores, the right rite wins',
    { timeout: 250_000 }, async (t) => {
      const { room, phones } = await heirParty(t);
      const [heir] = phones;
      let [, friend] = phones;
      await toR3(room, phones);
      assert.equal(heir.last.haunt.heirId, heir.id);
      await allClues(room, phones);
      const answer = pooled(phones);

      let holds = await startRite(room, phones, heir, friend, { ...answer, facing: other(heir.last.haunt.rite.facings, answer.facing) });
      const live = (await room.status())['crimson-jack'];
      assert.equal(live.rite.playerId, heir.id);
      assert.deepEqual(live.door.holderIds, [friend.id]);
      assert.doesNotMatch(JSON.stringify(live), PRIVATE);
      await finishRite(room, phones, heir, holds, (f) => f.haunt.rite.wrongRests === 1);
      const wrong = await room.status();
      assert.equal(wrong['crimson-jack'].jack.tier, 1);
      assert.ok(wrong.recentEvents.some((e) => e.type === 'wrong-rest'));
      assert.doesNotMatch(JSON.stringify(wrong), PRIVATE);
      assert.equal(friend.last.you.clues.length + heir.last.you.clues.length, 9, 'all nine are dealt again at once');

      await keep(room, phones, 3_000, []); // the wrong rest ended the door hold, which has a cooldown
      await walk(friend, 'hall-fork');
      const door = await hold(friend, 'beginDoor');
      assert.equal(door.phone.last.you.hold.kind, 'jack-door');
      await friend.disconnect();
      await tick(room, [heir]);
      assert.deepEqual(heir.last.haunt.door.holderIds, []);
      friend = await room.join('Two', { previous: friend });
      phones[1] = friend;
      assert.equal(friend.last.you.hold, null, 'no automatic re-hold');
      assert.ok(friend.last.you.clues.length > 0, 'the seat keeps its clues');
      restores(room, phones);
      await keep(room, phones, 3_000, []); // the drop left a 3 s hold cooldown

      holds = await startRite(room, phones, heir, friend, pooled(phones));
      await finishRite(room, phones, heir, holds, (f) => f.haunt.phase === 'COMPLETE');
      const done = await room.status();
      assert.equal(done['crimson-jack'].outcome, 'JACK_LAID_TO_REST');
      assert.doesNotMatch(JSON.stringify(done), PRIVATE);
      assert.doesNotMatch(JSON.stringify(room.engine.getLog()), /"answer"|"facing":"/);
      assert.ok(!JSON.stringify(done).includes(holds.rite.channelId), 'no hold id on the shared screen');
    });

  test('privacy: swapping the secret answer and clues changes nothing outside each seat\'s own list, across an Heir pass',
    { timeout: 250_000 }, async (t) => {
      const runs = [];
      for (let from = 11; runs.length < 2;) {
        // The Heir is the second seat here, so dropping it does not pause play.
        const { nonce, room, phones } = await heirParty(t, from, 1);
        from = nonce + 1;
        const [next] = phones;
        let [, heir] = phones;
        await toR3(room, phones);
        await allClues(room, phones);
        const clues = JSON.stringify(phones.map((p) => p.last.you.clues));
        const before = await shared(room, phones);
        await heir.disconnect();
        await stepClock(room, [next], 500);
        const left = next.last.haunt.heirPassInMs;
        assert.ok(left > 0 && left <= 5_000, `countdown ${left}`);
        for (let i = 0; next.last.haunt.heirId !== next.id; i += 1) {
          assert.ok(i < 20, 'the role never passed');
          await stepClock(room, [next], 1_000);
        }
        const status = await room.status();
        assert.equal(status.recentEvents.find((e) => e.type === 'heir-changed')?.reason, 'left');
        assert.doesNotMatch(JSON.stringify(status), PRIVATE);
        heir = await room.join('Two', { previous: heir });
        phones[1] = heir;
        const { attemptId } = heir.last.haunt.rite;
        const stale = await heir.expectReply('beginRite', { attemptId, facing: 'door' }, 'NOT_HEIR');
        assert.equal(stale.haunt.rite.wrongRests, 0);
        runs.push({ clues, before, after: await shared(room, phones) });
      }
      assert.notEqual(runs[0].clues, runs[1].clues, 'non-vacuous: the secrets differ');
      assert.equal(runs[0].before, runs[1].before);
      assert.equal(runs[0].after, runs[1].after);
    });

  test('privacy: a right and a wrong facing on a wrong gift look the same to the TV and the other seat', { timeout: 250_000 }, async (t) => {
    const runs = [];
    let nonce = 11;
    for (const right of [true, false]) {
      const set = await heirParty(t, nonce);
      nonce = set.nonce;
      const { room, phones } = set;
      const [heir, friend] = phones;
      await toR3(room, phones);
      await allClues(room, phones);
      const answer = pooled(phones);
      const facing = right ? answer.facing : other(heir.last.haunt.rite.facings, answer.facing);
      const holds = await startRite(room, phones, heir, friend, { ...answer, gift: other(heir.last.haunt.rite.gifts, answer.gift), facing });
      const during = await shared(room, phones);
      await finishRite(room, phones, heir, holds, (f) => f.haunt.rite.wrongRests === 1);
      runs.push({ facing, during, after: await shared(room, phones) });
    }
    assert.notEqual(runs[0].facing, runs[1].facing);
    assert.equal(runs[0].during, runs[1].during);
    assert.equal(runs[0].after, runs[1].after);
  });

  test('a revive finishes although the downed phone drops', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'crimson-jack');
    const [helper] = phones;
    let [, victim] = phones;
    await helper.phase('begin', 'PREP');
    await helper.phase('start', 'R1');
    await tick(room, phones);
    while (helper.last.haunt.enemies.length > 1) {
      const [enemy] = helper.last.haunt.enemies;
      await walk(helper, enemy.nodeId);
      await tick(room, phones, undefined, 1_000);
      if (helper.last.haunt.strikeTargets.includes(enemy.id)) {
        await helper.command('strike', { targetId: enemy.id }, (f) => !f.haunt.enemies.some((e) => e.id === enemy.id));
      }
    }
    await walk(victim, helper.last.haunt.enemies[0].nodeId);
    await walk(helper, 'tribute-door');
    for (let i = 0; !victim.last.you.downed; i += 1) {
      assert.ok(i < 120, 'the husk never downed the seat');
      await stepClock(room, phones, 1_000);
    }
    await walk(helper, victim.last.you.nodeId);
    // Start just after a swing at the helper has resolved, so the 3 s revive is not interrupted.
    for (let seen = false, i = 0; !(seen && helper.last.haunt.attacks.length === 0); i += 1) {
      assert.ok(i < 40, 'no husk attack to wait out');
      seen ||= helper.last.haunt.attacks.length > 0;
      await stepClock(room, phones, 500);
    }
    await helper.command('revive', { targetId: victim.id }, (f) => f.haunt.revives.length === 1);
    await victim.disconnect();
    for (let i = 0; i < 3; i += 1) await stepClock(room, [helper], 1_000);
    assert.equal(helper.last.players.find((p) => p.id === victim.id).downed, false);
    victim = await room.join('Two', { previous: victim });
    assert.equal(victim.last.you.hp, 50);
  });

  test('solo reads a stone and bars the door', { timeout: 250_000 }, async (t) => {
    const { room, phones } = await party(t, 'crimson-jack', 11, ['Only']);
    const [only] = phones;
    await toR3(room, phones);
    await clear(room, phones);
    await walk(only, 'corner-b');
    await only.expectReply('readStone', {}, 'STONE_DARK');
    await walk(only, 'corner-a');
    await only.command('readStone', {}, (f) => f.you.clues.length === 3);
    assert.doesNotMatch(JSON.stringify(await room.status()), PRIVATE);
    await walk(only, 'hall-fork');
    const door = await hold(only, 'beginDoor');
    await keep(room, phones, 3_000, [door]);
    await only.command('finishDoor', { channelId: door.channelId }, (f) => f.haunt.door.barred === true);
    assert.equal((await room.status())['crimson-jack'].door.barred, true);
  });
});
