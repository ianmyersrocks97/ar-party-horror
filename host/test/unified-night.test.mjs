// One evening over real sockets: the cards choose the haunt, ready marks, lessons, the dark, a ghost, the recap, and on to the next haunt.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { openRoom } from './support/wave13-room.mjs';

const require = createRequire(import.meta.url);
const { pickHaunt } = require('../../gameplay-dev/minotaur/haunt-night.js');

test('a night of two haunts', async (t) => {
  const room = await openRoom(t, undefined, { matchNonce: 11 });
  const host = await room.join('Host');
  const friend = await room.join('Friend');
  const night = (body, secret = host.secret) => fetch(`http://127.0.0.1:${room.port}/api/unified/night`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': secret }, body: JSON.stringify(body),
  });
  const look = (phone, belief, profession, starter) => phone.command('setLook', { head: 12, belief, profession, starter }, (f) => f.you.bag.items[0]?.typeId === starter);
  await look(host, 'belief-4', 'profession-45', 'D31');
  await look(friend, 'belief-4', 'profession-56', 'D31');
  assert.equal(host.last.night.version, 1);
  assert.equal((await room.status()).night.pickMode, 'math');

  // ready marks: seen by all, blocking nobody
  await friend.command('nightReady', { ready: true }, (f) => f.night.players.find((p) => p.id === friend.id).ready);
  await host.wait('who is not ready', () => host.last.night.waiting.length === 1 && host.last.night.waiting[0] === 'Host');
  await friend.expectReply('nightSkip', {}, 'NOT_HOST');
  await friend.expectReply('nightNext', {}, 'NOT_HOST');
  await friend.expectReply('ghostAct', { act: 'whisper', targetId: host.id }, 'NOT_DOWN');
  for (const bad of [['ghostAct', {}], ['nightReady', { ready: 1 }], ['nightKid', {}], ['nightNext', { extra: 1 }]]) {
    const id = friend.send(...bad);
    await friend.wait('refusal', () => friend.frames.some((f) => f.commandId === id && f.code === 'BAD_COMMAND'));
  }

  // the roll
  const wanted = pickHaunt([{ items: ['D31'], profession: 'profession-45' }, { items: ['D31'], profession: 'profession-56' }]);
  const was = host.last.hauntRevision;
  await host.phase('begin', 'PREP');
  assert.equal(room.server.unified.getHauntType(), wanted.type);
  assert.notEqual(wanted.type, 'minotaur');
  await friend.wait('the chosen haunt', () => friend.last.hauntRevision === was + 1 && friend.last.haunt.phase === 'PREP');
  assert.equal(friend.last.you.bag.items[0].typeId, 'D31', 'the bag moves along');
  const { tutorial, reveal } = friend.last.night;
  assert.deepEqual(tutorial, host.last.night.tutorial);
  assert.equal(tutorial.cues.length, 12);
  assert.equal(tutorial.cues[0].atMs - room.now, 8000);
  assert.deepEqual([reveal.hauntType, reveal.how], [wanted.type, 'math']);
  const status = (await room.status()).night;
  assert.equal(status.pick.type, wanted.type);
  assert.deepEqual(status.players.map((p) => p.coins), [0, 0]);

  // the host's switches
  assert.equal((await night({ action: 'kid', on: true }, friend.secret)).status, 403);
  assert.equal((await night({ action: 'dance' })).status, 400);
  assert.equal((await night({ action: 'next' })).status, 409);
  assert.equal((await night({ action: 'kid', on: true })).status, 200);
  await friend.wait('kid mode', () => friend.last.night.kid);
  assert.equal((await night({ action: 'kid', on: false })).status, 200);
  assert.equal((await night({ action: 'skipTutorial' })).status, 200);
  await friend.wait('no lessons', () => friend.last.night.tutorial === null && friend.last.night.reveal.atMs <= room.now);

  // a dark room, measured by one phone
  const live = room.engine._live || room.engine._core;
  live().camp.phase = 'R1';
  await friend.wait('round 1', () => friend.last.haunt.phase === 'R1');
  for (const p of live().players.values()) p.bag.seat.nextAt = 1e15; // the Director rests
  assert.equal(friend.last.you.bag.sanity, 100);
  for (let i = 0; i < 24 && friend.last.you.bag.sanity === 100; i += 1) {
    room.now += 500;
    friend.ws.send('42' + JSON.stringify(['lightSample', { level: 0.05, colorTempK: 3000 }]));
    await new Promise((r) => setTimeout(r, 60));
  }
  assert.ok(friend.last.you.bag.sanity < 100, 'the dark takes Sanity');

  // a ghost, over the wire
  const dead = live().players.get(friend.id);
  dead.downed = true; dead.hp = 0;
  await friend.wait('ghost panel', () => friend.last.you.night.ghost);
  await friend.expectReply('ghostAct', { act: 'whisper', targetId: host.id }, 'NOT_READY');
  assert.equal(host.last.you.night.ghost, null);

  // the end: everybody gets the recap, each their own part
  live().camp.phase = 'COMPLETE';
  await host.wait('recap', () => host.last.night.recap);
  await friend.wait('recap', () => friend.last.night.recap);
  assert.equal(host.last.night.recap.won, true);
  assert.deepEqual(host.last.night.recap, friend.last.night.recap);
  assert.equal(host.last.you.night.recap.xp >= 70, true);
  for (const phone of [host, friend]) for (const f of phone.frames.filter((x) => x.type === 'snapshot')) {
    assert.equal(/purse|"coins"/.test(JSON.stringify({ ...f.night, recap: null })), false, 'purses are private');
    if (!['COMPLETE', 'LOBBY'].includes(f.haunt.phase)) assert.equal(f.night.recap, null);
  }
  const { coins } = friend.last.you.night;
  assert.ok(coins > 0, 'being downed was paid');
  assert.equal((await room.status()).night.players.find((p) => p.id === friend.id).coins, coins);

  // the next haunt: same people, same purse, another monster, no lessons
  await host.command('nightNext', {}, (f) => f.haunt.phase === 'LOBBY');
  await friend.wait('lobby', () => friend.last.haunt.phase === 'LOBBY');
  assert.equal(friend.last.you.night.coins, coins);
  await host.phase('begin', 'PREP');
  assert.notEqual(room.server.unified.getHauntType(), wanted.type);
  assert.equal(host.last.night.tutorial, null);
  await friend.wait('purse', () => friend.last.haunt.phase === 'PREP');
  assert.equal(friend.last.you.night.coins, coins);
});

test('the console choice wins over the roll', async (t) => {
  const room = await openRoom(t, 'mimic', { matchNonce: 11 });
  const host = await room.join('Host');
  await host.command('setLook', { head: 12, belief: 'belief-4', profession: 'profession-45', starter: 'D31' }, (f) => f.you.bag.items.length === 1);
  await host.phase('begin', 'PREP');
  assert.equal(room.server.unified.getHauntType(), 'mimic');
  assert.equal(host.last.night.reveal.how, 'host');
});
