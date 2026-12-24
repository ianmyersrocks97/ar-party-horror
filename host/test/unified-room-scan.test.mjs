// The phone-only room scan: any seated player walks the floor in the lobby and every haunt is played on that floor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AVAILABLE_HAUNTS } from '../dist/unified-haunt.js';
import { party } from './support/wave15c-room.mjs';

const put = (room, body, headers = {}) => fetch(`http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}/scan`,
  { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const seat = (phone) => ({ 'x-haunt-player-id': phone.id, 'x-haunt-player-secret': phone.secret });
const floor = { min: [-1, -4], max: [2, 0.4] };

for (const type of AVAILABLE_HAUNTS) test(`${type}: walking the scanned floor moves the player`, async (t) => {
  const { room, phones: [host, friend] } = await party(t, type, 11, ['Host', 'Friend', 'Third', 'Fourth']);
  const before = room.pkg;
  assert.equal((await put(room, floor)).status, 401);
  assert.equal((await put(room, floor, { ...seat(friend), 'x-haunt-player-secret': 'wrong' })).status, 401);
  assert.equal((await put(room, { min: [2, 0], max: [1, 1] }, seat(friend))).status, 400);
  const res = await put(room, floor, seat(friend));   // the friend, not the host: anyone may do it
  assert.equal(res.status, 200, await res.clone().text());
  const pkg = await res.json();
  assert.deepEqual(pkg, JSON.parse(JSON.stringify(room.pkg)));
  assert.notEqual(pkg.frameId, before.frameId);
  assert.equal(pkg.mapRevision, before.mapRevision + 1);
  assert.equal(pkg.nodeBindings.length, before.nodeBindings.length);
  for (const n of pkg.nodeBindings) {
    const [x, , z] = n.position;
    const inside = x >= -1 && x <= 2 && z >= -4 && z <= 0.4;
    assert.equal(inside, !n.forbidden, n.nodeId);
    // no warning on floor that was walked
    if (n.forbidden) assert.ok(Math.hypot(Math.max(-1 - x, 0, x - 2), Math.max(-4 - z, 0, z - 0.4)) > n.enterRadiusMeters, n.nodeId);
  }

  await host.phase('begin', 'PREP');
  const step = host.last.nodes.find((n) => n.id === host.last.you.nodeId).connections
    .find((id) => !host.last.nodes.find((n) => n.id === id)?.forbidden);
  await host.pose(host.last.you.nodeId);
  await host.pose(step);   // phone in the hand at 1.6 m, places on the floor
  await host.snapshot((f) => f.you.nodeId === step, 'walked');
  assert.equal((await put(room, floor, seat(friend))).status, 409);
});

test('a cupboard still gives seven places you can tell apart', async (t) => {
  const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
  assert.equal((await put(room, { min: [0, 0], max: [0.2, 0.3] }, seat(host))).status, 200);
  const open = room.pkg.nodeBindings.filter((n) => !n.forbidden);
  for (const a of open) for (const b of open) if (a !== b)
    assert.ok(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) > a.enterRadiusMeters + a.exitHysteresisMeters, `${a.nodeId} ${b.nodeId}`);
});
