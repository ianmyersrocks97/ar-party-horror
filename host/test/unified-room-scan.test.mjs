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

// Walks a closed line of corner points, a step every 0.25 m, the way the phone records it.
const walk = (...corners) => corners.slice(1).flatMap(([x, z], i) => {
  const [a, b] = corners[i], n = Math.max(1, Math.ceil(Math.hypot(x - a, z - b) / 0.25));
  return Array.from({ length: n }, (_, k) => [a + (x - a) * k / n, b + (z - b) * k / n]);
});
const boxOf = (path) => ({ min: [0, 1].map((i) => Math.min(0, ...path.map((p) => p[i])) - 0.4), max: [0, 1].map((i) => Math.max(0, ...path.map((p) => p[i])) + 0.4), path });
const turned = (path, degrees) => path.map(([x, z]) => { const a = degrees * Math.PI / 180; return [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)]; });
const loop = walk([0, 0], [0, -0.4], [-1.6, -0.4], [-1.6, -3.6], [1.6, -3.6], [1.6, -0.4], [0, -0.4]);
const lShape = walk([0, 0], [0, -0.6], [-1.6, -0.6], [-1.6, -4.4], [-0.4, -4.4], [-0.4, -2], [3.4, -2], [3.4, -0.6], [0, -0.6]);

for (const [name, path] of [['a square room', loop], ['START aimed 15 degrees off', turned(loop, 15)], ['START aimed 30 degrees off', turned(loop, -30)], ['an L-shaped room', lShape]])
  test(`${name}: every place is floor somebody walked on, clear of the doorway`, async (t) => {
    const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
    const res = await put(room, boxOf(path), seat(host));
    assert.equal(res.status, 200, await res.clone().text());
    const open = room.pkg.nodeBindings.filter((n) => !n.forbidden);
    for (const n of open) {
      assert.ok(path.some(([x, z]) => Math.hypot(x - n.position[0], z - n.position[2]) < 1e-6), n.nodeId);
      assert.ok(n.position[2] <= -0.35, `${n.nodeId} stands in the doorway`);
    }
    for (const a of open) for (const b of open) if (a !== b)
      assert.ok(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) > a.enterRadiusMeters + a.exitHysteresisMeters, `${a.nodeId} ${b.nodeId}`);
  });

test('without a path nothing stands on the edge of the scan', async (t) => {
  const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
  assert.equal((await put(room, { min: [-2, -4], max: [2, 0.4] }, seat(host))).status, 200);
  for (const n of room.pkg.nodeBindings.filter((n) => !n.forbidden)) {
    assert.ok(Math.abs(n.position[0]) <= 1.4 + 1e-9 && n.position[2] >= -3.4 - 1e-9 && n.position[2] <= -0.2 + 1e-9, n.nodeId);
  }
  assert.equal((await put(room, { min: [-2, -4], max: [2, 0.4], path: [[9, 9]] }, seat(host))).status, 400);
});

// ------------------------------------------------------------------ version 30: the phone also says what it saw
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const four = (x0, z0, x1, z1) => [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
const living = { floors: [rect(-2, -4, 2, 0)], walls: four(-2, -4, 2, 0), tables: [rect(-0.5, -2.4, 0.5, -1.6)], openings: [[-2, -2, 1.2]] };

test('a measured room: everybody gets the same places, and loot hangs only there', async (t) => {
  const { room, phones: [host] } = await party(t, 'moult', 11, ['Host', 'Friend']);
  const base = `http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}`;
  assert.equal((await fetch(`${base}/space`)).status, 404);
  const res = await put(room, { ...boxOf(loop), space: living }, seat(host));
  assert.equal(res.status, 200, await res.clone().text());
  const space = await (await fetch(`${base}/space`)).json();
  assert.equal(space.frameId, room.pkg.frameId);
  assert.equal(space.state, 'VALID');
  assert.ok(space.enemies.length >= 3 && space.items.length >= space.budget.items);
  for (const s of [...space.enemies, ...space.items]) assert.ok(Math.abs(s.x) < 2.05 && s.z > -4.05 && s.z < 0.05, JSON.stringify(s));
  assert.match(await (await fetch(`${base}/space.svg`)).text(), /^<svg/);
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  const { boxes } = host.last.you.bag;
  assert.equal(boxes.length, space.budget.items);
});

test('a hallway is refused with the numbers, and played small only when asked for', async (t) => {
  const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
  const before = room.pkg.frameId;
  const hall = walk([0, 0], [0, -4]);
  const space = { floors: [rect(-0.45, -4.4, 0.45, 0)], walls: four(-0.45, -4.4, 0.45, 0), tables: [], openings: [] };
  const no = await put(room, { ...boxOf(hall), space }, seat(host));
  assert.equal(no.status, 422);
  const why = await no.json();
  assert.equal(why.reasons[0].reason, 'TOO_NARROW');
  assert.match(why.error, /^Too narrow: 0\.[89] of 1\.5 m\./);
  assert.equal(room.pkg.frameId, before);
  assert.equal((await put(room, { ...boxOf(hall), space: { ...space, compact: true } }, seat(host))).status, 200);
  assert.notEqual(room.pkg.frameId, before);
  assert.equal((await (await fetch(`http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}/space`)).json()).state, 'FALLBACK_COMPACT_MODE');
  assert.equal((await put(room, boxOf(loop), seat(host))).status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}/space`)).status, 404);
  assert.equal((await put(room, { ...boxOf(loop), space: { ...living, floors: [[[0, 0]]] } }, seat(host))).status, 400);
});

// ------------------------------------------------------------------ version 32: what the other phones line up on
test('what the scanning phone saw is handed to the others as it is', async (t) => {
  const { room, phones: [host] } = await party(t, 'minotaur', 11, ['Host']);
  const marks = { walls: [[-2, 4, 2, 4, 0, -1]], things: [{ kind: 'Window', x: -2, y: 1.4, z: 2, nx: 1, nz: 0, w: 1.2, h: 1 }] };
  assert.equal((await put(room, { ...boxOf(loop), space: { ...living, marks: { ...marks, more: 1 } } }, seat(host))).status, 400);
  assert.equal((await put(room, { ...boxOf(loop), space: { ...living, marks } }, seat(host))).status, 200);
  assert.deepEqual((await (await fetch(`http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}/space`)).json()).marks, marks);
});

test('a mark on one screen tells the other phones where they are, while it is held still', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'minotaur', 11, ['Host', 'Friend']);
  const url = `http://127.0.0.1:${room.port}/api/rooms/${room.pkg.roomId}/mark`;
  const show = (phone, body) => fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json', ...(phone ? seat(phone) : {}) }, body: JSON.stringify(body) });
  const look = (phone) => fetch(url, { headers: phone ? seat(phone) : {} });
  const mark = { frameId: room.pkg.frameId, at: [1, 1.4, 2], turn: [0, 0, 0, 1] };
  assert.equal((await show(null, mark)).status, 401);
  assert.equal((await look(null)).status, 401);
  assert.equal((await look(friend)).status, 404);
  assert.equal((await show(host, { ...mark, at: [1, 1.4] })).status, 400);
  assert.equal((await show(host, { ...mark, frameId: 'another room' })).status, 409);
  assert.equal((await show(host, mark)).status, 204);
  assert.deepEqual(await (await look(friend)).json(), mark);
  assert.equal((await look(host)).status, 404, 'its own mark says nothing new');
  assert.equal((await show(friend, mark)).status, 409, 'two at once cannot be told apart');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal((await look(friend)).status, 404, 'an old one may have been carried away');
});
