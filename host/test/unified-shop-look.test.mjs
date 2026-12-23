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
