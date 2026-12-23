// The breather shop and the player card on the unified LAN host, over real sockets.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { party } from './support/wave15c-room.mjs';

test('another phone sees your profession and your look, and never your purse', async (t) => {
  const { phones: [host, friend] } = await party(t, 'mimic', 11, ['Host', 'Friend']);
  const base = () => ({ commandId: `look-${Math.random()}`, stopGeneration: 0 });
  host.frame({ type: 'setLook', ...base(), head: 12, belief: 'belief-20', profession: 'profession-45' });
  await friend.wait('look', () => friend.last.players?.find((p) => p.id === host.id)?.look?.head === 12);
  assert.deepEqual(friend.last.players.find((p) => p.id === host.id).look, { head: 12, belief: 'belief-20', profession: 'profession-45' });
  assert.equal(friend.last.players.find((p) => p.id === friend.id).look, undefined);

  host.frame({ type: 'selectProfession', ...base(), professionId: 'investor' });
  await friend.wait('profession', () => friend.last.players.find((p) => p.id === host.id)?.professionId === 'investor');
  assert.equal(friend.last.players.some((p) => 'coins' in p || 'shopItems' in p), false);
  assert.equal(friend.last.haunt.shop.catalog.length, 4);

  for (const bad of [{ head: 0 }, { head: 68 }, { belief: 'belief-27' }, { profession: 'profession-106' }, { extra: 1 }]) {
    const seen = host.frames.length;
    host.frame({ type: 'setLook', ...base(), head: 1, belief: 'belief-1', profession: 'profession-1', ...bad });
    await host.wait('refusal', () => host.frames.slice(seen).some((f) => f.code === 'BAD_COMMAND'));
  }
});

test('skin, hair and the phone\'s own card picture reach everyone, only with that seat\'s secret', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'mimic', 11, ['Host', 'Friend']);
  const seat = () => friend.last.players?.find((p) => p.id === host.id);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
  const post = (body, secret, id = host.id) => fetch(`http://127.0.0.1:${room.port}/api/unified/look-photo/${id}`, {
    method: 'POST', headers: { 'content-type': 'image/png', 'x-haunt-player-secret': secret }, body });
  const send = (o) => host.frame({ type: 'setLook', commandId: `look-${Math.random()}`, stopGeneration: 0, head: 1, belief: 'belief-1', profession: 'profession-2', ...o });

  assert.equal(friend.last.lookVersion, 2);
  send({ tone: 100, hair: 12, hairColor: 11 });
  await friend.wait('tone', () => seat()?.look?.tone === 100);
  assert.equal(seat().look.hair, 12);
  assert.equal(seat().lookPhoto, undefined);

  assert.equal((await post(png, 'wrong')).status, 401);
  assert.equal((await post(png, friend.secret)).status, 401);
  assert.equal((await post(Buffer.alloc(300, 1), host.secret)).status, 400);
  assert.equal((await post(Buffer.concat([png, Buffer.alloc(300_000)]), host.secret)).status, 413);
  const { id } = await (await post(png, host.secret)).json();
  await friend.wait('photo', () => seat()?.lookPhoto === id);
  const got = await fetch(`http://127.0.0.1:${room.port}/api/unified/look-photo/${id}`);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), png);

  room.now += 1000;
  send({ tone: 5 });
  await friend.wait('old picture gone', () => seat()?.look?.tone === 5);
  assert.equal(seat().lookPhoto, undefined);
  for (const bad of [{ tone: 101 }, { hair: 13 }, { hairColor: 12 }, { tone: 1.5 }]) {
    const seen = host.frames.length;
    send(bad);
    await host.wait('refusal', () => host.frames.slice(seen).some((f) => f.code === 'BAD_COMMAND'));
  }
});
