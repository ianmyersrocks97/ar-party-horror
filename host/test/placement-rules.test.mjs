import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHouseFloorPlan } from '../dist/house-plan.js';
import {
  MAX_FLOOR_OCCUPANCY,
  WALL_END_CLEARANCE,
  solveHousePlacements,
  validatePlacement,
} from '../dist/placement-rules.js';

function makePlan() {
  return buildHouseFloorPlan({
    sessionId: 'sess-place',
    roomId: 'room-a',
    frameId: 'frame-p1',
    min: [-3.5, -2.5],
    max: [6.5, 2.5],
    house: {
      ceilingHeightMeters: 2.7,
      rooms: [
        { id: 0, name: 'Living', tag: 'living_room', polygon: [[-3.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-3.5, 2.5]], floorY: 0, ceilingY: 2.7 },
        { id: 1, name: 'Wet Room', tag: 'wet_room', polygon: [[2.5, -2.5], [6.5, -2.5], [6.5, 2.5], [2.5, 2.5]], floorY: 0, ceilingY: 2.7 },
      ],
      portals: [
        { portalId: 'p01', fromRoomId: 0, toRoomId: 1, center: [2.5, 0], normal: [1, 0], width: 1.0, height: 2.1 },
      ],
      openings: [
        { kind: 'window', center: [-0.5, -2.5], width: 1.4, bottomY: 0.9, topY: 2.0 },
      ],
      furniture: [
        { id: 'sofa', roomId: 0, kind: 'table', polygon: [[-2.0, 0.8], [0.0, 0.8], [0.0, 1.8], [-2.0, 1.8]], topY: 0.8 },
      ],
    },
  });
}

test('solveHousePlacements respects clearances, occupancy cap, and validates cleanly', () => {
  const plan = makePlan();
  const placements = solveHousePlacements(plan, {
    seed: 123,
    styleTags: ['historic', 'damp', 'water'],
    maxPropsPerRoom: 6,
  });
  assert.ok(placements.length >= 4);

  for (const p of placements) {
    const res = validatePlacement(plan, p, placements);
    assert.equal(res.ok, true, `placement ${p.id} (${p.propRole}) failed: ${res.reason}`);
  }

  for (const room of plan.rooms) {
    const floorArea = placements
      .filter((p) => p.roomId === room.id && p.ruleType === 'floor_against_wall')
      .reduce((sum, p) => sum + p.dimensions[0] * p.dimensions[2], 0);
    assert.ok(floorArea <= Math.max(0.5, room.areaSqM * MAX_FLOOR_OCCUPANCY) + 0.01);
  }
});

test('sealFalseDoorway does not block the sole portal and passes validation on clear wall', () => {
  const plan = makePlan();
  const placements = solveHousePlacements(plan, { seed: 5, sealFalseDoorway: true });
  const fd = placements.find((p) => p.propRole === 'false_doorway');
  assert.ok(fd, 'expected a false_doorway placement');
  assert.equal(fd.portalId, null, 'sole inter-room portal must remain open');
  assert.equal(validatePlacement(plan, fd, placements).ok, true);
});

test('sealFalseDoorway never seals a graph bridge in a linear A-B-C house', () => {
  const linear = buildHouseFloorPlan({
    sessionId: 'sess-linear',
    roomId: 'room-a',
    frameId: 'frame-lin',
    min: [-3, -2],
    max: [9, 2],
    house: {
      ceilingHeightMeters: 2.6,
      rooms: [
        { id: 0, name: 'A', tag: 'living_room', polygon: [[-3, -2], [1, -2], [1, 2], [-3, 2]], floorY: 0, ceilingY: 2.6 },
        { id: 1, name: 'B', tag: 'hallway', polygon: [[1, -2], [5, -2], [5, 2], [1, 2]], floorY: 0, ceilingY: 2.6 },
        { id: 2, name: 'C', tag: 'wet_room', polygon: [[5, -2], [9, -2], [9, 2], [5, 2]], floorY: 0, ceilingY: 2.6 },
      ],
      portals: [
        { portalId: 'p-ab', fromRoomId: 0, toRoomId: 1, center: [1, 0], normal: [1, 0], width: 0.9, height: 2.1 },
        { portalId: 'p-bc', fromRoomId: 1, toRoomId: 2, center: [5, 0], normal: [1, 0], width: 0.9, height: 2.1 },
      ],
    },
  });
  const placements = solveHousePlacements(linear, { seed: 3, sealFalseDoorway: true });
  const fd = placements.find((p) => p.propRole === 'false_doorway');
  assert.ok(fd);
  assert.equal(fd.portalId, null, 'bridge portal B-C must never be sealed');
});

test('validatePlacement rejects wall-mounted prop violating wall-end clearance', () => {
  const plan = makePlan();
  const wall = plan.walls[0];
  const bad = {
    id: 'bad-1',
    propRole: 'painting',
    ruleType: 'wall_mounted',
    roomId: wall.roomId,
    roomTag: 'living_room',
    wallIndex: wall.wallIndex,
    portalId: null,
    position: [wall.a[0] + 0.05, 1.4, wall.a[1]],
    inward: [wall.inward[0], 0, wall.inward[1]],
    dimensions: [0.65, 0.5, 0.06],
    score: 1,
    ruleTrace: [],
  };
  assert.ok(WALL_END_CLEARANCE > 0);
  const res = validatePlacement(plan, bad, []);
  assert.equal(res.ok, false);
});

test('solveHousePlacements places valid floor-relative wall props on elevated floors', () => {
  const elevated = buildHouseFloorPlan({
    sessionId: 'sess-elev',
    roomId: 'room-a',
    frameId: 'frame-elev',
    min: [-3, -2],
    max: [3, 2],
    house: {
      ceilingHeightMeters: 5.1,
      rooms: [
        { id: 0, name: 'Loft', tag: 'living_room', polygon: [[-3, -2], [3, -2], [3, 2], [-3, 2]], floorY: 2.5, ceilingY: 5.1 },
      ],
    },
  });
  const placements = solveHousePlacements(elevated, { seed: 7, maxPropsPerRoom: 6 });
  const wallMounted = placements.filter((p) => p.ruleType === 'wall_mounted');
  assert.ok(wallMounted.length >= 1);
  for (const p of wallMounted) {
    assert.ok(p.position[1] >= 2.5 + 0.85, `expected floor-relative Y on elevated floor, got ${p.position[1]}`);
    assert.equal(validatePlacement(elevated, p, placements).ok, true);
  }
});
