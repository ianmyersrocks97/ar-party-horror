import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openRoom } from './support/wave13-room.mjs';
import { startRun } from './support/wave15d-room.mjs';

async function leave(phone, extra = {}) {
  const closed = once(phone.ws, 'close', { signal: AbortSignal.timeout(3000) });
  phone.ws.send('42' + JSON.stringify(['unifiedLeave', extra]));
  await closed;
}

for (const haunt of ['minotaur', 'scarecrow']) {
  test(haunt + ' solo exit from stopped PREP allows a fresh lobby immediately', async t => {
    const room = await openRoom(t, haunt);
    const lead = await room.join('Lead');
    await lead.phase('begin', 'PREP');
    await lead.phase('allStop', 'STOPPED');
    await leave(lead);
    await room.join('Lead', { previous: lead, denied: true });
    const next = await room.join('Lead');
    assert.equal(next.last.haunt.phase, 'LOBBY');
    assert.equal(next.last.players.length, 1);
  });
}

test('a guest can only leave its own seat, while network loss still permits rejoin', async t => {
  const room = await openRoom(t, 'scarecrow');
  const lead = await room.join('Lead');
  const guest = await room.join('Guest');
  await lead.phase('begin', 'PREP');
  await leave(guest, { playerId: lead.id });
  await room.join('Guest', { previous: guest, denied: true });
  const closed = once(lead.ws, 'close');
  lead.ws.close();
  await closed;
  const back = await room.join('Lead', { previous: lead });
  // Scarecrow restarts PREP in the lobby when party size changes.
  assert.equal(back.last.haunt.phase, 'LOBBY');
  assert.deepEqual(back.last.players.map(p => p.id), [lead.id]);
});

test('leaving a stopped round keeps the other player stopped', async t => {
  const room = await openRoom(t, 'scarecrow');
  const lead = await room.join('Lead');
  const guest = await room.join('Guest');
  await startRun(room, [lead, guest]);
  await lead.phase('allStop', 'STOPPED');
  await leave(guest);
  assert.equal((await room.status()).phase, 'STOPPED');
});
