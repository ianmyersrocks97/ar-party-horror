// The room a haunt is played in: is there enough of it, and where may things stand. No phone, no server: rooms made of numbers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPATIAL_CONFIG as C, approach, dist, distribute, drawSpace, inPolygon, scannedRoom, validatePlayArea } from '../dist/play-space.js';

const box = (w, d, x = 0, z = 0) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const room = (w, d, { tables = [], player = [0, 0], walls = true, ceiling = null } = {}) => {
  const c = box(w, d);
  return {
    isFloor: (p) => inPolygon(p, c), bounds: () => ({ min: c[0], max: c[2] }), obstacles: () => tables,
    walls: () => (walls ? c.map((a, i) => ({ a, b: c[(i + 1) % 4] })) : []), openings: () => [], inside: () => [], keepClear: () => [],
    player: () => ({ at: player, forward: [0, -1] }), ceilingMeters: () => ceiling,
  };
};
const seeds = Array.from({ length: 25 }, (_, i) => i + 1);
const nearest = (list) => Math.min(...list.flatMap((a, i) => list.slice(i + 1).map((b) => dist(a.at, b.at))));
function lawful(s, tables, player) {
  for (const p of [...s.enemies, ...s.items.filter((i) => i.on === 'floor')]) for (const t of tables) assert.ok(!inPolygon(p.at, t), `in the furniture ${p.at}`);
  for (const e of s.enemies) assert.ok(dist(e.at, player) >= C.playerSafeRadiusEnemy, 'monster on the player');
  for (const i of s.items) assert.ok(dist(i.at, player) >= C.playerSafeRadiusItem, 'item on the player');
  assert.ok(nearest(s.enemies) >= s.separation.enemy - 1e-9);
  assert.ok(nearest(s.items) >= s.separation.item - 1e-9);
  assert.ok(s.separation.enemy >= C.enemyDiameterMeters * 1.25 && s.separation.item >= C.itemDiameterMeters * 1.25);
  assert.ok(s.occupancy <= C.maxOccupancyRatio, `occupancy ${s.occupancy}`);
  for (const i of s.items) {
    const angle = Math.atan2(i.height - C.eyeHeightMeters, Math.max(C.playerSafeRadiusEnemy, dist(i.at, player))) * 180 / Math.PI;
    assert.ok(angle >= C.ergonomicElevationMinDeg - 0.5 && angle <= C.ergonomicElevationMaxDeg + 0.5, `head bent ${angle}`);
  }
}

test('1: too small and too narrow rooms say so, with numbers', () => {
  const small = validatePlayArea(room(1.5, 1.5));
  assert.equal(small.state, 'INSUFFICIENT_SPACE');
  assert.deepEqual(small.reasons.map((r) => r.reason), ['AREA_TOO_SMALL']);
  assert.ok(Math.abs(small.reasons[0].current - 2.25) < 0.1 && small.reasons[0].required === 4);
  const hall = validatePlayArea(room(4, 0.9));
  assert.equal(hall.state, 'INSUFFICIENT_SPACE');
  assert.equal(hall.reasons[0].reason, 'TOO_NARROW');
  assert.ok(Math.abs(hall.reasons[0].current - 0.9) < 0.1 && hall.reasons[0].required === 1.5);
  assert.deepEqual(distribute(room(4, 0.9)).enemies, []);
  assert.deepEqual(validatePlayArea(room(2.6, 2.6, { tables: [box(1.8, 1.8)] })).reasons.map((r) => r.reason), ['OBSTRUCTED']);
  assert.deepEqual(validatePlayArea(room(3, 3, { ceiling: 1.8 })).reasons.map((r) => r.reason), ['CEILING_TOO_LOW']);
});

test('1b: somebody who wants to can play small', () => {
  for (const seed of seeds) {
    const s = distribute(room(1.5, 1.5, { player: [0.4, 0.4] }), { seed, compact: true });
    assert.equal(s.area.state, 'FALLBACK_COMPACT_MODE');
    assert.ok(s.items.length >= 1 && s.enemies.length >= 1);
  }
});

test('2: a 2 x 2 m room with the player in the middle is enough', () => {
  for (const walls of [true, false]) for (const seed of seeds) {
    const s = distribute(room(2, 2, { walls }), { seed });
    assert.equal(s.area.state, 'VALID');
    assert.ok(s.enemies.length >= C.minEnemies, `monsters ${s.enemies.length} seed ${seed} walls ${walls}`);
    assert.ok(s.budget.items >= C.minItems, `items ${s.budget.items} seed ${seed} walls ${walls}`);
    lawful(s, [], [0, 0]);
  }
});

test('3: nothing stands in the table', () => {
  const tables = [box(1.5, 1)];
  for (const walls of [true, false]) for (const seed of seeds) {
    const s = distribute(room(4, 4, { tables, walls, player: [1.5, 1.5] }), { seed });
    assert.equal(s.area.state, 'VALID');
    assert.ok(Math.abs(s.area.areaSqM - 14.5) < 0.4);
    assert.ok(s.enemies.length >= C.minEnemies);
    lawful(s, tables, [1.5, 1.5]);
  }
});

test('4: a 5 x 5 m room is filled to the most, and no closer than it should be', () => {
  for (const seed of seeds) {
    const s = distribute(room(5, 5), { seed });
    assert.equal(s.enemies.length, C.maxEnemies);
    assert.equal(s.budget.items, C.maxItems);
    assert.equal(s.separation.enemy, C.minSeparationEnemyEnemy);
    assert.equal(s.separation.item, C.minSeparationItemItem);
    lawful(s, [], [0, 0]);
  }
});

test('5: near or far, in front or behind, there is time to react', () => {
  const me = { at: [0, 0], forward: [0, -1] };
  for (const d of [1.2, 1.5, 4, 9]) {
    const front = approach(me, [0, -d]);
    const back = approach(me, [0, d]);
    assert.ok(front.seconds >= C.minGracePeriodFrontSec - 1e-9 && !front.cue);
    assert.ok(back.seconds >= C.minGracePeriodRearSec - 1e-9 && back.cue);
    assert.ok(front.speed <= C.baseEnemySpeed);
  }
  assert.equal(approach(me, [0, -9]).speed, C.baseEnemySpeed);
});

test('6: the picture shows floor, furniture, safe zone and every place', () => {
  const r = room(4, 4, { tables: [box(1.5, 1)] });
  const s = distribute(r);
  const svg = drawSpace(r, s);
  assert.equal((svg.match(/<circle/g) || []).length, 2 + s.enemies.length + s.items.length);
  assert.match(svg, /VALID.*#8a4b2d/s);
});

test('a scanned room: walls hold the floor in, short walls and windows carry nothing', () => {
  const path = [];
  for (let z = 0; z >= -3.4; z -= 0.25) path.push([0, z]);
  for (let x = 0; x <= 1.4; x += 0.25) path.push([x, -2]);
  const seen = {
    floors: [box(9, 9, 0, -3)], tables: [],
    walls: [[-1.2, 0, -1.2, -3.8], [1.8, -3.8, 1.8, 0], [-1.2, -3.8, 1.8, -3.8], [-1.2, 0, 1.8, 0], [0.8, -0.1, 0.8, -0.9]],   // the last is an open door
    openings: [[-1.2, -2, 1.2]],
  };
  for (const seed of seeds) {
    const s = distribute(scannedRoom(path, seen), { seed });
    assert.equal(s.area.state, 'VALID');
    assert.ok(s.area.areaSqM > 8 && s.area.areaSqM < 11.6, `${s.area.areaSqM}`);
    for (const i of s.items) {
      assert.ok(Math.abs(i.at[0] - 0.8) > 0.05 || i.at[1] < -1 || i.at[1] > -0.05, 'on the door leaf');
      assert.ok(i.at[0] > -1.15 || Math.abs(i.at[1] + 2) > 0.6 + 0.24, 'over the window');
      assert.ok(dist(i.at, [0, 0]) >= 0.8, 'in the doorway');
    }
  }
  // Without one wall the same floor does not run away into the next room.
  assert.ok(distribute(scannedRoom(path, { ...seen, walls: [] })).area.areaSqM < 20);
});
