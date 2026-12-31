import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHouseFloorPlan,
  nearestWallDistance,
  polygonAreaSqM,
  renderHouseSvg,
  roomAtPoint,
  wallLocalToRoom,
} from '../dist/house-plan.js';
import { distributeAcrossHouse, scannedHouse } from '../dist/play-space.js';

function twoRoomInput() {
  return {
    ceilingHeightMeters: 2.6,
    rooms: [
      { id: 0, name: 'Living Room', tag: 'living_room', polygon: [[-3, -2], [3, -2], [3, 2], [-3, 2]], floorY: 0, ceilingY: 2.6 },
      { id: 1, name: 'Bathroom', tag: 'wet_room', polygon: [[3, -2], [6, -2], [6, 2], [3, 2]], floorY: 0, ceilingY: 2.6 },
    ],
    walls: [
      { roomId: 0, a: [-3, -2], b: [0, -2], inward: [0, 1] },
      { roomId: 0, a: [0, -2], b: [3, -2], inward: [0, 1] }, // coplanar with previous wall -> merges
      { roomId: 0, a: [3, -2], b: [3, 2], inward: [-1, 0] },
      { roomId: 0, a: [3, 2], b: [-3, 2], inward: [0, -1] },
      { roomId: 0, a: [-3, 2], b: [-3, -2], inward: [1, 0] },
      { roomId: 1, a: [3, -2], b: [6, -2], inward: [0, 1] },
      { roomId: 1, a: [6, -2], b: [6, 2], inward: [-1, 0] },
      { roomId: 1, a: [6, 2], b: [3, 2], inward: [0, -1] },
      { roomId: 1, a: [3, 2], b: [3, -2], inward: [1, 0] },
    ],
    portals: [
      { portalId: 'p-living-wet', fromRoomId: 0, toRoomId: 1, center: [3, 0], normal: [1, 0], width: 0.95, height: 2.1 },
    ],
    openings: [
      { kind: 'window', center: [0, -2], width: 1.2, bottomY: 0.9, topY: 2.0 },
    ],
    furniture: [
      { id: 't0', roomId: 0, kind: 'table', polygon: [[-1.2, -0.5], [-0.2, -0.5], [-0.2, 0.5], [-1.2, 0.5]], topY: 0.75 },
    ],
  };
}

test('single-room legacy scan builds a valid HouseFloorPlan without house input', () => {
  const plan = buildHouseFloorPlan({
    sessionId: 'sess-legacy',
    roomId: 'room-a',
    frameId: 'frame-1',
    min: [-2.5, -2.5],
    max: [2.5, 2.5],
    space: {
      floors: [[[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]]],
      tables: [],
      walls: [[-2.5, -2.5, 2.5, -2.5], [2.5, -2.5, 2.5, 2.5]],
      openings: [[0, -2.5, 0.9]],
      ceiling: 2.5,
    },
  });
  assert.equal(plan.rooms.length, 1);
  assert.equal(plan.rooms[0].tag, 'living_room');
  assert.ok(plan.walls.length >= 2);
  assert.ok(Math.abs(polygonAreaSqM(plan.rooms[0].polygon) - 25) < 0.01);
});

test('multi-room scan merges coplanar walls, binds portals & openings, and renders SVG', () => {
  const plan = buildHouseFloorPlan({
    sessionId: 'sess-multi',
    roomId: 'room-a',
    frameId: 'frame-2',
    min: [-3, -2],
    max: [6, 2],
    house: twoRoomInput(),
  });
  assert.equal(plan.rooms.length, 2);
  // Two coplanar room-0 north walls should merge into 1 (4 walls in room 0 + 4 walls in room 1 = 8).
  assert.equal(plan.walls.length, 8);
  assert.equal(plan.portals.length, 1);
  assert.equal(roomAtPoint(plan, [0, 0]).tag, 'living_room');
  assert.equal(roomAtPoint(plan, [4.5, 0]).tag, 'wet_room');

  const hasWindow = plan.walls.some((w) => w.openings.some((o) => o.kind === 'window'));
  const hasPortalOpening = plan.walls.some((w) => w.openings.some((o) => o.kind === 'doorway'));
  assert.equal(hasWindow, true);
  assert.equal(hasPortalOpening, true);

  // Wall-local round-trip & nearest wall check
  const sampleWall = plan.walls[0];
  const world = wallLocalToRoom(sampleWall, [1.5, 1.3, 0.4]);
  const nearest = nearestWallDistance(plan, [world.position[0], world.position[2]]);
  assert.equal(nearest.wallIndex, sampleWall.wallIndex);
  assert.ok(Math.abs(nearest.distance - 0.4) < 0.05);

  const svg = renderHouseSvg(plan, [], [{ scar_id: 's1', wall_index: 0, local_pos: [1.0, 1.2, 0], decal_type: 'black_mold_bloom' }]);
  assert.match(svg, /^<svg /);
  assert.match(svg, /wet_room/);
  assert.match(svg, /data-scar-id="s1"/);
});

test('scannedHouse and distributeAcrossHouse keep multi-room geometry navigable', () => {
  const house = twoRoomInput();
  const plan = buildHouseFloorPlan({
    sessionId: 'sess-space',
    roomId: 'room-a',
    frameId: 'frame-3',
    min: [-3, -2],
    max: [6, 2],
    house,
  });
  const path = [[-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]];
  const seen = {
    floors: house.rooms.map((r) => r.polygon),
    tables: house.furniture.map((f) => f.polygon),
    walls: house.walls.map((w) => [w.a[0], w.a[1], w.b[0], w.b[1]]),
    openings: [[3, 0, 0.95]],
    ceiling: 2.6,
  };
  const provider = scannedHouse(path, seen, plan);
  assert.equal(provider.isFloor([4.5, 0]), true);
  assert.equal(provider.isFloor([3.0, 0]), true);

  const result = distributeAcrossHouse(plan, path, seen, { seed: 7 });
  assert.notEqual(result.area.state, 'INSUFFICIENT_SPACE');
  assert.ok(result.enemies.length >= 1);
  assert.ok(result.occupancy <= 0.2 + 1e-6);
  // Every enemy spot across all rooms must respect the 1.2m player safe radius.
  for (const e of result.enemies) {
    assert.ok(Math.hypot(e.at[0] - 5, e.at[1] - 0) >= 1.2 - 1e-6);
  }
});

test('nested house coordinates outside +-25m are rejected cleanly', () => {
  assert.throws(() =>
    buildHouseFloorPlan({
      sessionId: 'sess-oob',
      roomId: 'room-a',
      frameId: 'frame-oob',
      min: [-3, -2],
      max: [6, 2],
      house: {
        rooms: [{ id: 0, tag: 'living_room', polygon: [[-2, -2], [26, -2], [26, 2], [-2, 2]] }],
      },
    }),
  );
});

test('explicit portal ID colliding with autogenerated portal ID stays unique', () => {
  const plan = buildHouseFloorPlan({
    sessionId: 'sess-dup-portal',
    roomId: 'room-a',
    frameId: 'frame-dp',
    min: [-3, -2],
    max: [9, 2],
    house: {
      rooms: [
        { id: 0, tag: 'living_room', polygon: [[-3, -2], [1, -2], [1, 2], [-3, 2]] },
        { id: 1, tag: 'hallway', polygon: [[1, -2], [5, -2], [5, 2], [1, 2]] },
        { id: 2, tag: 'wet_room', polygon: [[5, -2], [9, -2], [9, 2], [5, 2]] },
      ],
      portals: [
        { portalId: 'portal-3', fromRoomId: 0, toRoomId: 1, center: [1, -1], normal: [1, 0], width: 0.9, height: 2.1 },
        { portalId: 'p-ab-2', fromRoomId: 0, toRoomId: 1, center: [1, 1], normal: [1, 0], width: 0.9, height: 2.1 },
        { fromRoomId: 1, toRoomId: 2, center: [5, 0], normal: [1, 0], width: 0.9, height: 2.1 },
      ],
    },
  });
  const ids = new Set(plan.portals.map((p) => p.portalId));
  assert.equal(ids.size, 3, 'all portal IDs must be unique');
});

test('duplicate 64-char portal IDs disambiguate within 64-char schema cap', () => {
  const longId = 'p'.repeat(64);
  const plan = buildHouseFloorPlan({
    sessionId: 'sess-long-portal',
    roomId: 'room-a',
    frameId: 'frame-lp',
    min: [-3, -2],
    max: [6, 2],
    house: {
      rooms: [
        { id: 0, tag: 'living_room', polygon: [[-3, -2], [1, -2], [1, 2], [-3, 2]] },
        { id: 1, tag: 'hallway', polygon: [[1, -2], [6, -2], [6, 2], [1, 2]] },
      ],
      portals: [
        { portalId: longId, fromRoomId: 0, toRoomId: 1, center: [1, -1], normal: [1, 0], width: 0.9, height: 2.1 },
        { portalId: longId, fromRoomId: 0, toRoomId: 1, center: [1, 1], normal: [1, 0], width: 0.9, height: 2.1 },
      ],
    },
  });
  assert.equal(plan.portals.length, 2);
  assert.notEqual(plan.portals[0].portalId, plan.portals[1].portalId);
  assert.ok(plan.portals.every((p) => p.portalId.length <= 64));
});
