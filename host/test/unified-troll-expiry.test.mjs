import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';

async function takeStone(phone) {
  await phone.move('corner-a');
  await phone.move('corner-b');
  const itemId = 'bless-stone-01';
  await phone.command('pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
}

test('Troll LAN / the legacy deadline admits a rejoin, then expires the other two seats in one promotion', async (t) => {
  const room = await openRoom(t, 'troll');
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  const survivor = await room.join('Survivor');

  // Troll requires one real PREP find before the common start sequence can finish.
  await assert.rejects(start(host), /PREP_NOT_READY/);
  await takeStone(host);
  const initial = await host.phase('start', 'R1');
  for (const phone of [host, guest, survivor]) await phone.disconnect();

  // A real rejoin triggers a prune at exactly the default legacy TTL, independent of timer scheduling.
  room.now += 10 * 60 * 1_000;
  const next = await room.join('Survivor', { previous: survivor });
  assert.equal(next.last.haunt.host, host.id);
  assert.equal(next.last.haunt.hostPaused, true);
  assert.equal(next.last.players.length, 3);
  assert.equal(next.last.haunt.troll.soloMode, false);
  assert.equal(next.last.haunt.troll.toll.wardRequired, true);

  room.now += 1;
  await room.join('Host', { previous: host, denied: true });
  await room.join('Guest', { previous: guest, denied: true });
  const resumed = await next.snapshot((f) => f.haunt.host === next.id && !f.haunt.hostPaused, 'solo promotion');
  assert.equal(resumed.haunt.phase, 'R1');
  assert.equal(resumed.at, initial.at);
  assert.deepEqual(resumed.players.map((p) => p.id), [next.id]);
  assert.equal(resumed.haunt.troll.soloMode, true);
  assert.equal(resumed.haunt.troll.toll.wardRequired, false);
  assert.deepEqual(next.events.filter((e) => e.event === 'unifiedHostChanged').map((e) => e.body), [
    { previousHost: host.id, hostId: next.id, hostResumed: true, timestamp: room.now },
  ]);
  const events = (await room.status()).recentEvents.map((e) => e.type);
  assert.deepEqual(events.filter((e) => e === 'seat-expired' || e === 'host-promoted'),
    ['seat-expired', 'seat-expired', 'host-promoted']);
  await takeStone(next);
});
