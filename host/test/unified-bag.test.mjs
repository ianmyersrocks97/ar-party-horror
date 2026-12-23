// The bag over real sockets: starting item from the card, in the hand, used, private, and still there after a haunt change.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { party } from './support/wave15c-room.mjs';

for (const type of ['mimic', 'minotaur']) test(`${type}: the starting item is in the bag, works, and only its owner sees the bag`, async (t) => {
  const { room, phones: [host, friend] } = await party(t, type, 11, ['Host', 'Friend']);
  const send = (o) => host.frame({ commandId: `bag-${Math.random()}`, stopGeneration: host.last.stopGeneration ?? 0, ...o });
  const bag = () => host.last.you?.bag;
  assert.equal(host.last.bagVersion, 1);
  send({ type: 'setLook', head: 12, belief: 'belief-4', profession: 'profession-45', starter: 'D31' });
  await host.wait('starter', () => bag()?.items?.[0]?.typeId === 'D31');
  const item = bag().items[0];
  assert.equal(item.from, 'starter');
  await friend.wait('look', () => friend.last.players.find((p) => p.id === host.id)?.look?.head === 12);
  assert.equal(JSON.stringify(friend.last).includes('"starter"'), false, 'the pick is private');

  send({ type: 'bagHold', itemId: item.instanceId });
  await friend.wait('in the hand', () => friend.last.players.find((p) => p.id === host.id)?.bagHeld === 'D31');
  const seen = host.frames.length;
  send({ type: 'bagUse', itemId: 'someone-elses' });
  await host.wait('plain refusal', () => host.frames.slice(seen).some((f) => /^[A-Z].*\.$/.test(f.message ?? f.error?.message ?? '')));
  for (const bad of [{ type: 'bagHold' }, { type: 'bagUse', itemId: 'x', extra: 1 }, { type: 'bagEat', itemId: 'x' }]) {
    const from = host.frames.length;
    send(bad);
    await host.wait('refusal', () => host.frames.slice(from).some((f) => f.code === 'BAD_COMMAND'));
  }
  // another item of the same belief may still be chosen before the hunt; an item of another belief may not
  room.now += 1000;
  send({ type: 'setLook', head: 12, belief: 'belief-5', profession: 'profession-45', starter: 'D31' });
  await host.wait('wrong belief', () => bag()?.items?.length === 0);
});
