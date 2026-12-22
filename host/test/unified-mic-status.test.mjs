// H6-02 lobby microphone check: a per-seat status word kept by the host, never by the engine.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';

const mic = (phone) => Object.fromEntries(phone.last.players.map((p) => [p.id, p.micStatus]));
const say = (room, phone, status) => {
  room.now += 600; // past the rate limit
  return phone.command('micStatus', { status }, (f) => f.players.find((p) => p.id === phone.id).micStatus === status);
};

test('each seat sets only its own status word; every bad frame is refused; the engine never sees it', async (t) => {
  const room = await openRoom(t, 'camazotz');
  const a = await room.join('One');
  const b = await room.join('Two');
  await a.snapshot((f) => f.players.length === 2, 'both seats');
  assert.deepEqual(mic(a), { [a.id]: 'untested', [b.id]: 'untested' }, 'a phone that never sends it');

  const dispatched = [];
  const dispatch = room.engine.dispatch;
  room.engine.dispatch = (...args) => { dispatched.push(args[1].type); return dispatch.apply(room.engine, args); };

  for (const status of ['blocked', 'silent', 'none', 'ok']) await say(room, a, status);
  await b.snapshot((f) => f.players[0].micStatus === 'ok', 'the other phone');
  assert.equal(mic(b)[b.id], 'untested');

  room.now += 600;
  await a.expectReply('micStatus', { status: 'loud' }, 'BAD_COMMAND');
  await a.expectReply('micStatus', {}, 'BAD_COMMAND');
  await a.expectReply('micStatus', { status: 'ok', level: 0.7 }, 'BAD_COMMAND');
  await a.expectReply('micStatus', { status: 'ok', audio: 'AAAA' }, 'BAD_COMMAND');
  await a.expectReply('micStatus', { status: 'blocked', playerId: b.id }, 'BAD_COMMAND');
  assert.equal(mic(a)[b.id], 'untested', 'another seat cannot be written');

  await say(room, a, 'silent');
  await a.expectReply('micStatus', { status: 'ok' }, 'RATE_LIMITED');
  assert.equal((await room.status()).players[0].micStatus, 'silent');

  assert.deepEqual(dispatched, []);
  assert.doesNotMatch(JSON.stringify(room.engine.checkpoint()), /micStatus/);
  assert.doesNotMatch(JSON.stringify([await room.status(), a.last, b.last]), /"(level|audio|samples|rms)"/);

  await a.phase('begin', 'PREP');
  await say(room, b, 'ok');
  assert.equal((await room.status()).players[1].micStatus, 'ok', 'PREP accepts it');
  await a.phase('start', 'R1'); // never a server lock, ready or not
  room.now += 600;
  await a.expectReply('micStatus', { status: 'ok' }, 'WRONG_PHASE');
  assert.doesNotMatch(JSON.stringify([await room.status(), a.last]), /micStatus/, 'gone once play starts');
});

test('cleared by a haunt change, a reconnect and a seat that leaves; other haunts never carry it', async (t) => {
  const room = await openRoom(t, 'camazotz');
  const host = await room.join('Host');
  let guest = await room.join('Guest');
  await host.snapshot((f) => f.players.length === 2, 'both seats');
  await say(room, host, 'ok');
  await say(room, guest, 'ok');

  await room.post('switch-haunt', host, { hauntType: 'camazotz' });
  assert.deepEqual((await room.status()).players.map((p) => p.micStatus), ['ok', 'ok'], 'same haunt keeps it');

  await room.post('switch-haunt', host, { hauntType: 'sage' });
  assert.doesNotMatch(JSON.stringify((await room.status()).players), /micStatus/);
  await host.snapshot((f) => f.scenarioId !== 'H6-02.light-ritual', 'sage');
  await host.expectReply('micStatus', { status: 'ok' }, 'WRONG_HAUNT');
  await room.post('switch-haunt', host, { hauntType: 'camazotz' });
  assert.deepEqual((await room.status()).players.map((p) => p.micStatus), ['untested', 'untested']);

  await say(room, guest, 'ok');
  await guest.disconnect();
  assert.equal((await room.status()).players[1].micStatus, 'untested');
  guest = await room.join('Guest', { previous: guest });
  assert.equal(mic(guest)[guest.id], 'untested');
  await say(room, guest, 'ok'); // the phone sends it again

  await guest.disconnect();
  room.now += 61_000;
  await host.snapshot((f) => f.players.length === 1, 'the seat left');
  const next = await room.join('Next');
  assert.equal(mic(next)[next.id], 'untested');
});
