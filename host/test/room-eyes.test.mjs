// A phone's picture of the room goes to the detector and comes back as things with boxes.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createRoomEyes, EyesBusy, EyesUnavailable } from '../dist/room-eyes.js';
import { party } from './support/wave15c-room.mjs';

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(200)]);
const script = (body) => { const file = join(mkdtempSync(join(tmpdir(), 'eyes-')), 'eyes.mjs'); writeFileSync(file, body); return file; };

test('only a seated player may send a picture, and only a JPEG', async (t) => {
  const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
  const post = (body, headers, id = room.pkg.roomId) => fetch(`http://127.0.0.1:${room.port}/api/rooms/${id}/look`, { method: 'POST', headers: { 'content-type': 'image/jpeg', ...headers }, body });
  const seat = { 'x-haunt-player-id': host.id, 'x-haunt-player-secret': host.secret };
  assert.equal((await post(jpeg, {})).status, 401);
  assert.equal((await post(jpeg, { ...seat, 'x-haunt-player-secret': 'wrong' })).status, 401);
  assert.equal((await post(Buffer.alloc(200), seat)).status, 400);
  assert.equal((await post(Buffer.alloc(700_000, 0xff), seat)).status, 413);
});

test('answers find their own question; a queue has an end', async () => {
  const eyes = createRoomEyes(script(`process.on('message', ({ id, jpeg }) => setTimeout(() => process.send({ id, things: [{ kind: 'vent', score: jpeg[2] / 100, box: [0, 0, 1, 1] }] }), 60));`));
  const looks = [1, 2, 3, 4].map((n) => eyes.look(Buffer.from([0xff, 0xd8, n])));
  await assert.rejects(eyes.look(jpeg), EyesBusy);
  assert.deepEqual((await Promise.all(looks)).map((r) => Math.round(r[0].score * 100)), [1, 2, 3, 4]);
  eyes.close();
});

test('a detector that is missing or dies never takes the haunt with it', async () => {
  await assert.rejects(createRoomEyes('nowhere.mjs').look(jpeg), EyesUnavailable);
  const eyes = createRoomEyes(script(`process.on('message', () => process.exit(3));`));
  await assert.rejects(eyes.look(jpeg), EyesUnavailable);
  await assert.rejects(eyes.look(jpeg), EyesUnavailable);   // and is not started again at once
});
