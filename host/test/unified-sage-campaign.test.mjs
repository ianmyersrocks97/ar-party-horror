import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';

// Traverse only edges that this phone actually sees, including after imps move.
async function walk(phone, destination) {
  const { nodes, you } = phone.last;
  const graph = new Map(nodes.filter((n) => !n.forbidden).map((n) => [n.id, n.connections]));
  const paths = new Map([[you.nodeId, []]]);
  for (const [node, path] of paths) {
    if (node === destination) {
      for (const step of path) await phone.move(step);
      return;
    }
    for (const next of graph.get(node)) {
      if (graph.has(next) && !paths.has(next)) paths.set(next, [...path, next]);
    }
  }
  assert.fail(`No playable path from ${you.nodeId} to ${destination}`);
}

async function slay(phone) {
  const { id: targetId, nodeId } = phone.last.haunt.enemies[0];
  await walk(phone, nodeId);
  assert.ok(phone.last.haunt.strikeTargets.includes(targetId));
  return phone.command('strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId));
}

function roles(frame, phone) {
  return frame.players.find((p) => p.id === phone.id).roles;
}

async function beginHold(phone, action, kind, role, fields = {}) {
  const frame = await phone.command(action, fields, (f) => f.you.hold?.kind === kind);
  const { id, nodeId } = frame.you.hold;
  assert.ok(id);
  assert.equal(nodeId, frame.you.nodeId);
  assert.deepEqual(roles(frame, phone), [role]);
  return { phone, channelId: id };
}

async function sustain(room, ms, ...holds) {
  for (let elapsed = 0; elapsed < ms; elapsed += 500) {
    room.now += 500;
    await Promise.all(holds.map(({ phone, channelId }) => {
      const expected = phone.last.you.hold.leaseExpiresAt + 500;
      return phone.command('holdAck', { channelId }, (f) =>
        f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === expected);
    }));
  }
}

test('Wave 13 LAN / three Sage phones rescue, speak the name, renew both Wards and Banish',
  { timeout: 30_000 }, async (t) => {
    const room = await openRoom(t, 'sage');
    const hero = await room.join('Namer');
    const door = await room.join('Door');
    const mirror = await room.join('Mirror');
    async function advance(ms) {
      const at = hero.last.at + ms;
      room.now += ms;
      return hero.snapshot((f) => f.at === at, `Sage tick ${at}`);
    }

    await start(hero);
    const tutorial = await slay(hero);
    assert.equal(tutorial.haunt.cast.targetId, hero.id);
    await advance(1_000);
    const second = await slay(hero);
    assert.equal((await advance(second.haunt.cast.resolveInMs)).you.stone, true);
    assert.equal((await advance(5_000)).you.stone, false);
    assert.equal((await slay(hero)).haunt.phase, 'BREATHER_1');

    const practice = await hero.phase('skipBreather', 'R2');
    assert.equal(practice.haunt.name.practice, true);
    await slay(hero);
    await advance(1_000);
    const wave = await slay(hero);
    assert.equal(wave.haunt.wave.index, 2);
    assert.equal(wave.haunt.cast.targetId, hero.id);
    const stone = await advance(wave.haunt.cast.resolveInMs);
    assert.equal(stone.you.stone, true);
    await walk(door, stone.you.nodeId);
    const bless = await beginHold(door, 'blessStone', 'sage-bless', 'blesser', { targetId: hero.id });
    assert.equal(door.last.you.hold.itemId, door.last.you.bless.itemId);
    await sustain(room, 2_000, bless);
    const freed = await door.command('finishBlessStone', { channelId: bless.channelId }, (f) => !f.you.hold);
    await hero.snapshot((f) => f.at === freed.at && !f.you.stone, 'rescued hero');
    await slay(hero);
    await advance(1_000);
    assert.equal((await slay(hero)).haunt.phase, 'BREATHER_2');

    const finale = await hero.phase('skipBreather', 'R3');
    const { attemptId, nodes } = finale.haunt.name;
    assert.ok(attemptId && attemptId !== practice.haunt.name.attemptId);
    const { wards } = finale.haunt;
    await walk(door, wards.door.nodeId);
    for (const [i, node] of nodes.entries()) {
      if (i) await advance(500); // Respect the phone's fragment tap cooldown.
      await walk(hero, node);
      const { index: fragmentIndex, text } = hero.last.you.fragment;
      assert.equal(fragmentIndex, i + 1);
      const watcher = await door.snapshot((f) => f.haunt.name?.attemptId === attemptId &&
        f.you.nodeId === wards.door.nodeId && f.haunt.name.progress === i &&
        f.players.some((p) => p.id === hero.id && p.nodeId === node), 'Namer at fragment');
      assert.equal(watcher.you.fragment, null);
      assert.equal(watcher.haunt.name.revealed[i], null);
      // A syllable can repeat. Only its earlier spoken occurrences should already be public.
      if (!watcher.haunt.name.revealed.includes(text)) assert.ok(!JSON.stringify(watcher).includes(JSON.stringify(text)));
      if (!i) {
        await hero.expectReply('speakFragment', { fragmentIndex, attemptId: practice.haunt.name.attemptId }, 'STALE_ATTEMPT');
      }
      const spoke = await hero.command('speakFragment', { attemptId, fragmentIndex },
        (f) => f.haunt.name.progress === fragmentIndex);
      assert.equal(spoke.haunt.name.revealed[i], text);
      assert.equal(spoke.haunt.name.namerId, i < 2 ? hero.id : null);
      assert.deepEqual(roles(spoke, hero), i < 2 ? ['namer'] : []);
      if (!i) {
        await walk(hero, wards.door.nodeId);
        await hero.expectReply('beginWard', {}, 'ALREADY_CHANNELLING');
      }
    }
    assert.equal(hero.last.haunt.name.complete, true);
    const heard = await door.snapshot((f) => f.haunt.name?.complete, 'public spoken name');
    assert.deepEqual(heard.haunt.name.revealed, hero.last.haunt.name.revealed);
    await walk(mirror, wards.mirror.nodeId);
    await walk(hero, finale.sage.nodeId);
    const first = await beginHold(door, 'beginWard', 'sage-ward', 'ward-door');
    const other = await beginHold(mirror, 'beginWard', 'sage-ward', 'ward-mirror');
    const banish = await beginHold(hero, 'beginBanish', 'sage-banish', 'banisher');
    assert.equal(hero.last.haunt.wards.door.holderId, door.id);
    assert.equal(hero.last.haunt.wards.mirror.holderId, mirror.id);
    assert.equal(hero.last.haunt.banish.holderId, hero.id);

    // A dropped Ward pauses credit without replacing the other two channels.
    await sustain(room, 500, first, other, banish);
    await door.command('finishWard', { channelId: first.channelId }, (f) => !f.you.hold && f.haunt.banish.paused);
    await sustain(room, 500, other, banish);
    assert.equal(hero.last.haunt.banish.creditMs, 500);
    await hero.expectReply('finishBanish', { channelId: banish.channelId }, 'RITUAL_BLOCKED');
    const replacement = await beginHold(door, 'beginWard', 'sage-ward', 'ward-door');
    await door.expectReply('holdAck', { channelId: first.channelId }, 'STALE_CHANNEL');
    await sustain(room, 1_500, replacement, other, banish);
    assert.equal(hero.last.haunt.banish.creditMs, 2_000);
    const won = await hero.command('finishBanish', { channelId: banish.channelId }, (f) => f.haunt.phase === 'COMPLETE');
    assert.equal(won.sage.outcome, 'SAGE_BANISHED');

    const channels = [bless, first, other, banish, replacement];
    assert.equal(new Set(channels.map((c) => c.channelId)).size, channels.length);
    for (const viewer of [hero, door, mirror]) {
      const end = await viewer.snapshot((f) => f.haunt.phase === 'COMPLETE', 'party win');
      assert.equal(end.you.hold, null);
      const received = JSON.stringify(viewer.frames);
      for (const { phone, channelId } of channels) {
        if (phone !== viewer) assert.ok(!received.includes(JSON.stringify(channelId)), 'foreign channel ID');
      }
    }
  });
