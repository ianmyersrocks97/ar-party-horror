import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';

// With automatic ticks out of the way the next packet must settle the meeting at its real deadline.
async function meeting(t) {
  const room = await openRoom(t, 'guardian', { gameType: 'mafia', tickMs: 100_000 });
  const players = [];
  for (const name of ['Ari', 'Bea', 'Cleo', 'Dee']) players.push(await room.join(name));
  const [a] = players;
  await start(a);
  room.now += 2500;
  await a.command('trackingState', { state: 'tracking' }, f => f.haunt.gameType.meetingActive);
  await Promise.all(players.map(p => p.snapshot(f => f.haunt.gameType.meetingActive, 'meeting opened')));
  return { room, players };
}

const vote = (phone, targetId, commandId) => phone.command('castGameVote', { targetId, commandId }, () => true);

test('Mafia over LAN counts a correction once even after the original vote is delivered again', async t => {
  const { players: [a, b, c, d] } = await meeting(t);
  await vote(a, b.id, 'one');
  await vote(a, c.id, 'two');
  await a.expectReply('castGameVote', { targetId: b.id, commandId: 'one' }, 'command-replayed');
  await vote(b, c.id, 'one');
  await vote(c, b.id, 'one');
  await d.command('castGameVote', { targetId: b.id, commandId: 'one' }, f => !f.haunt.gameType.meetingActive);
  for (const phone of [a, b, c, d]) {
    const last = await phone.snapshot(f => f.haunt.phase === 'R1' && f.at >= 2500 && !f.haunt.gameType.meetingActive, 'meeting closed');
    assert.deepEqual(last.haunt.gameType.ejectedPlayerIds, []);
    assert.equal(phone.events.filter(e => e.event === 'gameTypeEvent' && e.body.type === 'mafia-meeting-resolved').length, 1);
  }
});

test('Mafia over LAN settles the deadline before counting the next vote when a timer tick is late', async t => {
  const { room, players: [a, b] } = await meeting(t);
  await vote(a, b.id, 'before');
  room.now += 20_000;
  const closed = await b.expectReply('castGameVote', { targetId: 'skip', commandId: 'late' }, 'INVALID_VOTE');
  assert.equal(closed.haunt.gameType.meetingActive, false);
  assert.deepEqual(closed.haunt.gameType.ejectedPlayerIds, [b.id]);
});
