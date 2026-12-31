/**
 * Whole-house canonical floor plan schema, multi-room scan merging, opening/portal
 * binding, wall-local coordinate conversion, room tag lookup, and SVG rendering.
 *
 * Coordinate convention: right-handed canonical room space (+X right, +Y up, -Z into room).
 */
import { z } from 'zod';
import { dist, inPolygon, type ScannedSpace, type XZ } from './play-space.js';

export const ROOM_TAGS = [
  'living_room',
  'hallway',
  'wet_room',
  'bedroom',
  'kitchen',
  'basement',
  'dining_room',
  'custom',
] as const;
export type RoomTag = (typeof ROOM_TAGS)[number];

export const WALL_OPENING_KINDS = [
  'door',
  'doorway',
  'window',
  'mirror',
  'vent',
  'shelf',
  'tv',
  'cabinet',
] as const;
export type WallOpeningKind = (typeof WALL_OPENING_KINDS)[number];

const finiteMeter = z.number().finite().min(-25).max(25);
const xzSchema = z.tuple([finiteMeter, finiteMeter]);
const vec3Schema = z.tuple([finiteMeter, finiteMeter, finiteMeter]);

export const WallOpeningSchema = z
  .object({
    kind: z.enum(WALL_OPENING_KINDS),
    offsetAlong: z.number().finite().min(0).max(75),
    width: z.number().finite().positive().max(12),
    bottomY: z.number().finite().min(-5).max(10),
    topY: z.number().finite().min(-5).max(12),
  })
  .strict();
export type WallOpening = z.infer<typeof WallOpeningSchema>;

export const HouseWallSchema = z
  .object({
    wallIndex: z.number().int().min(0),
    roomId: z.number().int().min(0),
    a: xzSchema,
    b: xzSchema,
    inward: z.tuple([z.number().finite(), z.number().finite()]),
    bottomY: z.number().finite().min(-5).max(10),
    topY: z.number().finite().min(-4).max(12),
    lengthMeters: z.number().finite().positive(),
    openings: z.array(WallOpeningSchema),
  })
  .strict();
export type HouseWall = z.infer<typeof HouseWallSchema>;

export const HousePortalSchema = z
  .object({
    portalId: z.string().min(1).max(64),
    fromRoomId: z.number().int().min(0),
    toRoomId: z.number().int().min(0),
    center: xzSchema,
    normal: z.tuple([z.number().finite(), z.number().finite()]),
    width: z.number().finite().min(0.4).max(6),
    height: z.number().finite().min(1.5).max(4.5),
    sealedFalseDoorway: z.boolean().optional(),
  })
  .strict();
export type HousePortal = z.infer<typeof HousePortalSchema>;

export const HouseRoomSchema = z
  .object({
    id: z.number().int().min(0),
    name: z.string().min(1).max(64),
    tag: z.enum(ROOM_TAGS),
    polygon: z.array(xzSchema).min(3).max(64),
    floorY: z.number().finite().min(-5).max(5),
    ceilingY: z.number().finite().min(0.5).max(10),
    areaSqM: z.number().finite().nonnegative(),
  })
  .strict();
export type HouseRoom = z.infer<typeof HouseRoomSchema>;

export const HouseFurnitureSchema = z
  .object({
    id: z.string().min(1).max(64),
    roomId: z.number().int().min(0),
    kind: z.enum(['table', 'low_obstacle']),
    polygon: z.array(xzSchema).min(3).max(32),
    topY: z.number().finite().min(-2).max(4),
  })
  .strict();
export type HouseFurniture = z.infer<typeof HouseFurnitureSchema>;

export const HouseFloorPlanSchema = z
  .object({
    version: z.literal(1),
    sessionId: z.string().min(1).max(128),
    roomId: z.string().min(1).max(128),
    frameId: z.string().min(1).max(128),
    ceilingHeightMeters: z.number().finite().min(1.8).max(5.0),
    bounds: z
      .object({
        min: vec3Schema,
        max: vec3Schema,
      })
      .strict(),
    rooms: z.array(HouseRoomSchema).min(1).max(24),
    walls: z.array(HouseWallSchema).max(256),
    portals: z.array(HousePortalSchema).max(64),
    furniture: z.array(HouseFurnitureSchema).max(128),
  })
  .strict();
export type HouseFloorPlan = z.infer<typeof HouseFloorPlanSchema>;

export const HouseScanInputSchema = z
  .object({
    ceilingHeightMeters: z.number().finite().min(1.8).max(5.0).optional(),
    rooms: z
      .array(
        z
          .object({
            id: z.number().int().min(0).max(23),
            name: z.string().min(1).max(64).optional(),
            tag: z.enum(ROOM_TAGS).optional(),
            polygon: z.array(xzSchema).min(3).max(64).optional(),
            floorY: z.number().finite().min(-5).max(5).optional(),
            ceilingY: z.number().finite().min(1.8).max(6).optional(),
          })
          .strict(),
      )
      .max(24)
      .optional(),
    walls: z
      .array(
        z
          .object({
            roomId: z.number().int().min(0).max(23).optional(),
            a: xzSchema,
            b: xzSchema,
            inward: z.tuple([z.number().finite(), z.number().finite()]).optional(),
            bottomY: z.number().finite().min(-5).max(5).optional(),
            topY: z.number().finite().min(0.5).max(10).optional(),
          })
          .strict(),
      )
      .max(256)
      .optional(),
    portals: z
      .array(
        z
          .object({
            portalId: z.string().min(1).max(64).optional(),
            fromRoomId: z.number().int().min(0).max(23),
            toRoomId: z.number().int().min(0).max(23),
            center: xzSchema,
            normal: z.tuple([z.number().finite(), z.number().finite()]),
            width: z.number().finite().min(0.4).max(6).optional(),
            height: z.number().finite().min(1.5).max(4.5).optional(),
          })
          .strict(),
      )
      .max(64)
      .optional(),
    openings: z
      .array(
        z
          .object({
            kind: z.enum(WALL_OPENING_KINDS),
            center: xzSchema,
            width: z.number().finite().min(0.1).max(10),
            bottomY: z.number().finite().min(-2).max(5).optional(),
            topY: z.number().finite().min(0.2).max(6).optional(),
            roomId: z.number().int().min(0).max(23).optional(),
          })
          .strict(),
      )
      .max(128)
      .optional(),
    furniture: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64).optional(),
            roomId: z.number().int().min(0).max(23).optional(),
            kind: z.enum(['table', 'low_obstacle']).optional(),
            polygon: z.array(xzSchema).min(3).max(32),
            topY: z.number().finite().min(-2).max(4).optional(),
          })
          .strict(),
      )
      .max(128)
      .optional(),
  })
  .strict();
export type HouseScanInput = z.infer<typeof HouseScanInputSchema>;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function polygonAreaSqM(poly: XZ[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j]!;
    const [bx, bz] = poly[i]!;
    sum += ax * bz - bx * az;
  }
  return Math.abs(sum) * 0.5;
}

export function polygonCentroid(poly: XZ[]): XZ {
  if (!poly.length) return [0, 0];
  let sx = 0;
  let sz = 0;
  for (const [x, z] of poly) {
    sx += x;
    sz += z;
  }
  return [sx / poly.length, sz / poly.length];
}

function normalize2(x: number, z: number): XZ {
  const len = Math.hypot(x, z);
  return len > 1e-6 ? [x / len, z / len] : [0, 1];
}

function defaultOpeningSpan(kind: WallOpeningKind, ceilingY: number): [number, number] {
  switch (kind) {
    case 'door':
    case 'doorway':
      return [0, Math.min(2.05, ceilingY - 0.1)];
    case 'window':
      return [0.9, Math.min(2.1, ceilingY - 0.15)];
    case 'mirror':
      return [0.95, Math.min(1.9, ceilingY - 0.2)];
    case 'vent':
      return [Math.max(1.6, ceilingY - 0.55), Math.min(2.35, ceilingY - 0.12)];
    case 'tv':
      return [0.85, Math.min(1.75, ceilingY - 0.2)];
    case 'cabinet':
      return [0.85, Math.min(1.5, ceilingY - 0.2)];
    case 'shelf':
      return [1.1, Math.min(1.85, ceilingY - 0.2)];
  }
}

function rectPoly(x0: number, z0: number, x1: number, z1: number): XZ[] {
  return [
    [round3(x0), round3(z0)],
    [round3(x1), round3(z0)],
    [round3(x1), round3(z1)],
    [round3(x0), round3(z1)],
  ];
}

function ensureCCW(poly: XZ[]): XZ[] {
  if (poly.length < 3) return poly;
  let signed = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    signed += poly[j]![0] * poly[i]![1] - poly[i]![0] * poly[j]![1];
  }
  return signed < 0 ? [...poly].reverse() : poly;
}

interface RawWall {
  roomId: number;
  a: XZ;
  b: XZ;
  inward: XZ;
  bottomY: number;
  topY: number;
}

/**
 * Merges coplanar, overlapping or near-touching wall segments in the same room.
 */
function mergeWalls(rawWalls: RawWall[]): RawWall[] {
  const active: RawWall[] = rawWalls
    .filter((w) => dist(w.a, w.b) >= 0.25)
    .map((w) => ({
      roomId: w.roomId,
      a: [round3(w.a[0]), round3(w.a[1])] as XZ,
      b: [round3(w.b[0]), round3(w.b[1])] as XZ,
      inward: normalize2(w.inward[0], w.inward[1]),
      bottomY: w.bottomY,
      topY: w.topY,
    }));

  const merged: RawWall[] = [];
  for (const w of active) {
    let absorbed = false;
    for (let i = 0; i < merged.length; i++) {
      const m = merged[i]!;
      if (m.roomId !== w.roomId) continue;
      const dotIn = m.inward[0] * w.inward[0] + m.inward[1] * w.inward[1];
      if (dotIn < 0.96) continue;
      const perp = Math.abs((w.a[0] - m.a[0]) * m.inward[0] + (w.a[1] - m.a[1]) * m.inward[1]);
      if (perp > 0.16) continue;
      const dir = normalize2(m.b[0] - m.a[0], m.b[1] - m.a[1]);
      const proj = (p: XZ) => (p[0] - m.a[0]) * dir[0] + (p[1] - m.a[1]) * dir[1];
      const m0 = 0;
      const m1 = proj(m.b);
      const w0 = proj(w.a);
      const w1 = proj(w.b);
      const loM = Math.min(m0, m1);
      const hiM = Math.max(m0, m1);
      const loW = Math.min(w0, w1);
      const hiW = Math.max(w0, w1);
      if (loW > hiM + 0.25 || hiW < loM - 0.25) continue;
      const lo = Math.min(loM, loW);
      const hi = Math.max(hiM, hiW);
      merged[i] = {
        roomId: m.roomId,
        a: [round3(m.a[0] + dir[0] * lo), round3(m.a[1] + dir[1] * lo)],
        b: [round3(m.a[0] + dir[0] * hi), round3(m.a[1] + dir[1] * hi)],
        inward: m.inward,
        bottomY: Math.min(m.bottomY, w.bottomY),
        topY: Math.max(m.topY, w.topY),
      };
      absorbed = true;
      break;
    }
    if (!absorbed) merged.push(w);
  }
  return merged;
}

function wallsFromPolygon(roomId: number, poly: XZ[], bottomY: number, topY: number): RawWall[] {
  const ccw = ensureCCW(poly);
  const cx = polygonCentroid(ccw);
  const out: RawWall[] = [];
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i]!;
    const b = ccw[(i + 1) % ccw.length]!;
    const len = dist(a, b);
    if (len < 0.25) continue;
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    let inward: XZ = [-dz, dx];
    const mid: XZ = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
    if ((cx[0] - mid[0]) * inward[0] + (cx[1] - mid[1]) * inward[1] < 0) {
      inward = [-inward[0], -inward[1]];
    }
    out.push({ roomId, a, b, inward, bottomY, topY });
  }
  return out;
}

function projectOpeningToWall(
  wall: HouseWall,
  center: XZ,
  maxDist = 0.75,
): { offsetAlong: number; distPerp: number } | null {
  const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const dx = center[0] - wall.a[0];
  const dz = center[1] - wall.a[1];
  const along = dx * dir[0] + dz * dir[1];
  const perp = Math.abs(dx * wall.inward[0] + dz * wall.inward[1]);
  if (perp > maxDist || along < -0.35 || along > wall.lengthMeters + 0.35) return null;
  return {
    offsetAlong: Math.max(0.05, Math.min(Math.max(0.05, wall.lengthMeters - 0.05), along)),
    distPerp: perp,
  };
}

function defaultRoomName(id: number, tag: RoomTag): string {
  if (id === 0 && tag === 'living_room') return 'Main Room';
  const labels: Record<RoomTag, string> = {
    living_room: 'Living Room',
    hallway: 'Hallway',
    wet_room: 'Bathroom',
    bedroom: 'Bedroom',
    kitchen: 'Kitchen',
    basement: 'Basement',
    dining_room: 'Dining Room',
    custom: 'Room',
  };
  return `${labels[tag]} ${id + 1}`;
}

/**
 * Returns an unsealed inter-room portal that can be sealed as a false doorway without disconnecting
 * either endpoint room from the remaining portal graph (never returns a graph bridge/sole passage).
 */
export function findRedundantInterRoomPortal(plan: HouseFloorPlan): HousePortal | null {
  const unsealed = plan.portals.filter((p) => p.fromRoomId !== p.toRoomId && !p.sealedFalseDoorway);
  if (unsealed.length < 2) return null;
  for (const cand of unsealed) {
    const adj = new Map<number, number[]>();
    for (const p of unsealed) {
      if (p.portalId === cand.portalId) continue;
      if (!adj.has(p.fromRoomId)) adj.set(p.fromRoomId, []);
      if (!adj.has(p.toRoomId)) adj.set(p.toRoomId, []);
      adj.get(p.fromRoomId)!.push(p.toRoomId);
      adj.get(p.toRoomId)!.push(p.fromRoomId);
    }
    const seen = new Set<number>([cand.fromRoomId]);
    const queue = [cand.fromRoomId];
    let connected = false;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur === cand.toRoomId) {
        connected = true;
        break;
      }
      for (const nxt of adj.get(cur) ?? []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          queue.push(nxt);
        }
      }
    }
    if (connected) return cand;
  }
  return null;
}

export interface BuildHousePlanParams {
  sessionId: string;
  roomId: string;
  frameId: string;
  min: XZ;
  max: XZ;
  path?: XZ[] | undefined;
  space?: (ScannedSpace & {
    marks?: {
      walls?: [number, number, number, number, number, number][];
      things?: Array<{ kind: string; x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }>;
    };
  }) | undefined;
  house?: HouseScanInput | undefined;
}

export function buildHouseFloorPlan(params: BuildHousePlanParams): HouseFloorPlan {
  const { sessionId, roomId, frameId, min, max, space, house } = params;
  const ceilingHeight = Math.min(
    5.0,
    Math.max(1.8, house?.ceilingHeightMeters ?? space?.ceiling ?? 2.6),
  );

  // 1. Rooms
  const rooms: HouseRoom[] = [];
  if (house?.rooms?.length) {
    for (const r of house.rooms) {
      const floorY = r.floorY ?? 0;
      const ceilingY = Math.max(floorY + 1.8, Math.min(floorY + 5.0, r.ceilingY ?? ceilingHeight));
      const tag: RoomTag = r.tag ?? (r.id === 0 ? 'living_room' : 'custom');
      const poly =
        r.polygon?.length && r.polygon.length >= 3
          ? r.polygon.map((p) => [round3(p[0]), round3(p[1])] as XZ)
          : (() => {
              const roomWallPts: XZ[] = [];
              for (const w of house.walls ?? []) {
                if ((w.roomId ?? 0) === r.id) {
                  roomWallPts.push(w.a, w.b);
                }
              }
              if (roomWallPts.length >= 2) {
                const rx0 = Math.min(...roomWallPts.map((p) => p[0]));
                const rx1 = Math.max(...roomWallPts.map((p) => p[0]));
                const rz0 = Math.min(...roomWallPts.map((p) => p[1]));
                const rz1 = Math.max(...roomWallPts.map((p) => p[1]));
                if (rx1 - rx0 >= 0.4 && rz1 - rz0 >= 0.4) return rectPoly(rx0, rz0, rx1, rz1);
              }
              if (house.rooms!.length > 1) {
                throw new Error(`Room ${r.id} is missing a polygon and has insufficient wall geometry to infer bounds.`);
              }
              return rectPoly(min[0], min[1], max[0], max[1]);
            })();
      rooms.push({
        id: r.id,
        name: r.name?.trim() || defaultRoomName(r.id, tag),
        tag,
        polygon: poly,
        floorY: round3(floorY),
        ceilingY: round3(ceilingY),
        areaSqM: round2(polygonAreaSqM(poly)),
      });
    }
  } else {
    const poly =
      space?.floors?.length && space.floors[0]!.length >= 3
        ? space.floors[0]!.map((p) => [round3(p[0]), round3(p[1])] as XZ)
        : rectPoly(
            Math.min(min[0], max[0] - 1.6),
            Math.min(min[1], max[1] - 1.6),
            Math.max(max[0], min[0] + 1.6),
            Math.max(max[1], min[1] + 1.6),
          );
    rooms.push({
      id: 0,
      name: 'Main Room',
      tag: 'living_room',
      polygon: poly,
      floorY: 0,
      ceilingY: round3(ceilingHeight),
      areaSqM: round2(polygonAreaSqM(poly)),
    });
  }
  rooms.sort((a, b) => a.id - b.id);
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  // 2. Walls (prefer explicit multi-room walls, else space.walls, else room polygon edges)
  const rawWalls: RawWall[] = [];
  if (house?.walls?.length) {
    for (const w of house.walls) {
      const rId = roomById.has(w.roomId ?? 0) ? (w.roomId ?? 0) : rooms[0]!.id;
      const room = roomById.get(rId)!;
      const centroid = polygonCentroid(room.polygon);
      const mid: XZ = [(w.a[0] + w.b[0]) * 0.5, (w.a[1] + w.b[1]) * 0.5];
      let inward: XZ;
      if (w.inward && Math.hypot(w.inward[0], w.inward[1]) > 0.05) {
        inward = normalize2(w.inward[0], w.inward[1]);
      } else {
        const dir = normalize2(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        inward = [-dir[1], dir[0]];
        if ((centroid[0] - mid[0]) * inward[0] + (centroid[1] - mid[1]) * inward[1] < 0) {
          inward = [-inward[0], -inward[1]];
        }
      }
      const bottomY = w.bottomY ?? room.floorY;
      const topY = Math.max(bottomY + 1.8, Math.min(bottomY + 5.0, w.topY ?? room.ceilingY));
      rawWalls.push({ roomId: rId, a: w.a, b: w.b, inward, bottomY, topY });
    }
  } else if (space?.walls?.length) {
    const baseRoom = rooms[0]!;
    const centroid = polygonCentroid(baseRoom.polygon);
    for (const [ax, az, bx, bz] of space.walls) {
      const dir = normalize2(bx - ax, bz - az);
      let inward: XZ = [-dir[1], dir[0]];
      const mid: XZ = [(ax + bx) * 0.5, (az + bz) * 0.5];
      if ((centroid[0] - mid[0]) * inward[0] + (centroid[1] - mid[1]) * inward[1] < 0) {
        inward = [-inward[0], -inward[1]];
      }
      rawWalls.push({
        roomId: baseRoom.id,
        a: [ax, az],
        b: [bx, bz],
        inward,
        bottomY: baseRoom.floorY,
        topY: baseRoom.ceilingY,
      });
    }
  } else {
    for (const r of rooms) {
      rawWalls.push(...wallsFromPolygon(r.id, r.polygon, r.floorY, r.ceilingY));
    }
  }

  // Ensure every room with no explicit walls still gets enclosing walls from its polygon.
  const wallCountsByRoom = new Map<number, number>();
  for (const w of rawWalls) wallCountsByRoom.set(w.roomId, (wallCountsByRoom.get(w.roomId) ?? 0) + 1);
  for (const r of rooms) {
    if (!wallCountsByRoom.get(r.id)) {
      rawWalls.push(...wallsFromPolygon(r.id, r.polygon, r.floorY, r.ceilingY));
    }
  }

  const mergedWalls = mergeWalls(rawWalls);
  // Stable ordering by roomId then wall start coordinates; enforce schema cap of 256 walls by keeping longest walls.
  if (mergedWalls.length > 256) {
    mergedWalls.sort((a, b) => dist(b.a, b.b) - dist(a.a, a.b));
    mergedWalls.length = 256;
  }
  mergedWalls.sort((a, b) => a.roomId - b.roomId || a.a[0] - b.a[0] || a.a[1] - b.a[1]);

  const walls: HouseWall[] = mergedWalls.map((w, idx) => ({
    wallIndex: idx,
    roomId: w.roomId,
    a: w.a,
    b: w.b,
    inward: [round3(w.inward[0]), round3(w.inward[1])],
    bottomY: round3(w.bottomY),
    topY: round3(w.topY),
    lengthMeters: round3(dist(w.a, w.b)),
    openings: [],
  }));

  // 3. Portals (guarantee unique portalId across explicit and autogenerated entries).
  const usedPortalIds = new Set<string>();
  const portals: HousePortal[] = (house?.portals ?? []).map((p, idx) => {
    const rawBase = (p.portalId?.trim() || `portal-${idx + 1}`).slice(0, 64);
    let portalId = rawBase;
    let suffix = 2;
    while (usedPortalIds.has(portalId)) {
      const suf = `-${suffix++}`;
      portalId = `${rawBase.slice(0, 64 - suf.length)}${suf}`;
    }
    usedPortalIds.add(portalId);
    return {
      portalId,
      fromRoomId: roomById.has(p.fromRoomId) ? p.fromRoomId : rooms[0]!.id,
      toRoomId: roomById.has(p.toRoomId) ? p.toRoomId : rooms[Math.min(1, rooms.length - 1)]!.id,
      center: [round3(p.center[0]), round3(p.center[1])],
      normal: normalize2(p.normal[0], p.normal[1]),
      width: round3(p.width ?? 0.9),
      height: round3(p.height ?? Math.min(2.1, ceilingHeight - 0.1)),
    };
  });

  // Attach explicit openings, marks.things, space.openings, and portals onto nearest coplanar wall.
  const attachOpening = (
    kind: WallOpeningKind,
    center: XZ,
    width: number,
    bottomY?: number,
    topY?: number,
    preferredRoomId?: number,
  ) => {
    let bestWall: HouseWall | null = null;
    let bestOffset = 0;
    let bestDist = Infinity;
    for (const w of walls) {
      if (preferredRoomId !== undefined && w.roomId !== preferredRoomId) continue;
      const proj = projectOpeningToWall(w, center);
      if (proj && proj.distPerp < bestDist) {
        bestDist = proj.distPerp;
        bestWall = w;
        bestOffset = proj.offsetAlong;
      }
    }
    if (!bestWall && preferredRoomId !== undefined) {
      for (const w of walls) {
        const proj = projectOpeningToWall(w, center);
        if (proj && proj.distPerp < bestDist) {
          bestDist = proj.distPerp;
          bestWall = w;
          bestOffset = proj.offsetAlong;
        }
      }
    }
    if (!bestWall) return;
    const [defBot, defTop] = defaultOpeningSpan(kind, bestWall.topY);
    const bot = round3(Math.max(bestWall.bottomY, bottomY ?? defBot));
    const top = round3(Math.min(bestWall.topY, Math.max(bot + 0.1, topY ?? defTop)));
    const wClamped = round3(Math.min(width, Math.max(0.15, bestWall.lengthMeters - 0.1)));
    const offset = round3(Math.max(wClamped * 0.5, Math.min(bestWall.lengthMeters - wClamped * 0.5, bestOffset)));
    const duplicate = bestWall.openings.some(
      (o) => o.kind === kind && Math.abs(o.offsetAlong - offset) < Math.max(0.25, o.width * 0.35),
    );
    if (!duplicate) {
      bestWall.openings.push({ kind, offsetAlong: offset, width: wClamped, bottomY: bot, topY: top });
    }
  };

  for (const op of house?.openings ?? []) {
    attachOpening(op.kind, op.center, op.width, op.bottomY, op.topY, op.roomId);
  }
  for (const t of space?.marks?.things ?? []) {
    const k = t.kind.toLowerCase();
    if ((WALL_OPENING_KINDS as readonly string[]).includes(k)) {
      const h = t.h > 0.05 ? t.h : 1.0;
      attachOpening(k as WallOpeningKind, [t.x, t.z], Math.max(0.15, t.w), t.y - h * 0.5, t.y + h * 0.5);
    }
  }
  if (!(house?.openings?.length || house?.portals?.length)) {
    for (const [ox, oz, ow] of space?.openings ?? []) {
      if (ow > 0.1) attachOpening('doorway', [ox, oz], ow);
    }
  }
  for (const portal of portals) {
    attachOpening('doorway', portal.center, portal.width, 0, portal.height, portal.fromRoomId);
    attachOpening('doorway', portal.center, portal.width, 0, portal.height, portal.toRoomId);
  }

  // 4. Furniture
  const furniture: HouseFurniture[] = [];
  if (house?.furniture?.length) {
    house.furniture.forEach((f, idx) => {
      furniture.push({
        id: f.id?.trim() || `furn-${idx + 1}`,
        roomId: roomById.has(f.roomId ?? 0) ? (f.roomId ?? 0) : rooms[0]!.id,
        kind: f.kind ?? 'table',
        polygon: f.polygon.map((p) => [round3(p[0]), round3(p[1])] as XZ),
        topY: round3(f.topY ?? 0.78),
      });
    });
  } else {
    (space?.tables ?? []).forEach((poly, idx) => {
      if (poly.length < 3) return;
      furniture.push({
        id: `table-${idx + 1}`,
        roomId: rooms[0]!.id,
        kind: 'table',
        polygon: poly.map((p) => [round3(p[0]), round3(p[1])] as XZ),
        topY: 0.78,
      });
    });
  }

  // 5. Bounds covering all rooms, walls, and portals
  let minX = min[0];
  let minZ = min[1];
  let maxX = max[0];
  let maxZ = max[1];
  let minY = 0;
  let maxY = ceilingHeight;
  for (const r of rooms) {
    minY = Math.min(minY, r.floorY);
    maxY = Math.max(maxY, r.ceilingY);
    for (const [x, z] of r.polygon) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  for (const w of walls) {
    minY = Math.min(minY, w.bottomY);
    maxY = Math.max(maxY, w.topY);
    minX = Math.min(minX, w.a[0], w.b[0]);
    maxX = Math.max(maxX, w.a[0], w.b[0]);
    minZ = Math.min(minZ, w.a[1], w.b[1]);
    maxZ = Math.max(maxZ, w.a[1], w.b[1]);
  }

  return HouseFloorPlanSchema.parse({
    version: 1,
    sessionId,
    roomId,
    frameId,
    ceilingHeightMeters: round3(ceilingHeight),
    bounds: {
      min: [round3(minX), round3(minY), round3(minZ)],
      max: [round3(maxX), round3(maxY), round3(maxZ)],
    },
    rooms,
    walls,
    portals,
    furniture,
  });
}

/**
 * Converts a wall-local coordinate `[alongOffset, heightY, normalOffset]` on a
 * given `HouseWall` into canonical room space `[x, y, z]` plus inward normal.
 */
export function wallLocalToRoom(
  wall: HouseWall,
  localPos: [number, number, number],
): { position: [number, number, number]; inward: [number, number, number] } {
  const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const along = Math.max(0, Math.min(wall.lengthMeters, localPos[0]));
  const y = Math.max(wall.bottomY + 0.05, Math.min(wall.topY - 0.05, localPos[1]));
  const off = localPos[2];
  return {
    position: [
      round3(wall.a[0] + dir[0] * along + wall.inward[0] * off),
      round3(y),
      round3(wall.a[1] + dir[1] * along + wall.inward[1] * off),
    ],
    inward: [wall.inward[0], 0, wall.inward[1]],
  };
}

/**
 * Determines which room contains point `xz`, falling back to the nearest room centroid.
 */
export function roomAtPoint(plan: HouseFloorPlan, xz: XZ): HouseRoom {
  for (const r of plan.rooms) {
    if (inPolygon(xz, r.polygon)) return r;
  }
  let best = plan.rooms[0]!;
  let bestDist = Infinity;
  for (const r of plan.rooms) {
    const c = polygonCentroid(r.polygon);
    const d = dist(xz, c);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

/**
 * Nearest wall distance from canonical room point `xz` (for camping-corner detection).
 */
export function nearestWallDistance(plan: HouseFloorPlan, xz: XZ): { wallIndex: number; distance: number; along: number } {
  let bestWallIndex = 0;
  let bestDist = Infinity;
  let bestAlong = 0;
  for (const w of plan.walls) {
    const dx = w.b[0] - w.a[0];
    const dz = w.b[1] - w.a[1];
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((xz[0] - w.a[0]) * dx + (xz[1] - w.a[1]) * dz) / lenSq));
    const px = w.a[0] + dx * t;
    const pz = w.a[1] + dz * t;
    const d = Math.hypot(xz[0] - px, xz[1] - pz);
    if (d < bestDist) {
      bestDist = d;
      bestWallIndex = w.wallIndex;
      bestAlong = t * w.lengthMeters;
    }
  }
  return { wallIndex: bestWallIndex, distance: bestDist, along: bestAlong };
}

/**
 * Renders an SVG floorplan of all rooms, walls, openings, portals, furniture, placements, and scars.
 */
export function renderHouseSvg(
  plan: HouseFloorPlan,
  placements: Array<{ id: string; propRole: string; ruleType: string; position: [number, number, number] }> = [],
  scars: readonly { scar_id: string; wall_index: number; local_pos: [number, number, number]; decal_type: string }[] = [],
): string {
  const pad = 0.8;
  const x0 = plan.bounds.min[0] - pad;
  const z0 = plan.bounds.min[2] - pad;
  const width = Math.max(2, plan.bounds.max[0] - plan.bounds.min[0] + pad * 2);
  const height = Math.max(2, plan.bounds.max[2] - plan.bounds.min[2] + pad * 2);
  const s = 100;
  const roomColors: Record<RoomTag, string> = {
    living_room: '#263244',
    hallway: '#2b2c3d',
    wet_room: '#1d3a3a',
    bedroom: '#32293e',
    kitchen: '#383024',
    basement: '#22242a',
    dining_room: '#342b26',
    custom: '#2b303a',
  };
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 * s).toFixed(1)} ${(z0 * s).toFixed(1)} ${(width * s).toFixed(1)} ${(height * s).toFixed(1)}" font-family="sans-serif">`,
    `<rect x="${(x0 * s).toFixed(1)}" y="${(z0 * s).toFixed(1)}" width="${(width * s).toFixed(1)}" height="${(height * s).toFixed(1)}" fill="#0e1116"/>`,
  ];

  for (const r of plan.rooms) {
    const pts = r.polygon.map(([x, z]) => `${(x * s).toFixed(1)},${(z * s).toFixed(1)}`).join(' ');
    const c = polygonCentroid(r.polygon);
    parts.push(`<polygon points="${pts}" fill="${roomColors[r.tag]}" stroke="#475569" stroke-width="2" data-room-id="${r.id}" data-tag="${r.tag}"/>`);
    parts.push(
      `<text x="${(c[0] * s).toFixed(1)}" y="${(c[1] * s).toFixed(1)}" fill="#cbd5e1" font-size="14" text-anchor="middle">${escapeXml(r.name)} (${r.tag})</text>`,
    );
  }
  for (const f of plan.furniture) {
    const pts = f.polygon.map(([x, z]) => `${(x * s).toFixed(1)},${(z * s).toFixed(1)}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="#6b4423" fill-opacity="0.85" stroke="#d9a066" stroke-width="1.5"/>`);
  }
  for (const w of plan.walls) {
    parts.push(
      `<line x1="${(w.a[0] * s).toFixed(1)}" y1="${(w.a[1] * s).toFixed(1)}" x2="${(w.b[0] * s).toFixed(1)}" y2="${(w.b[1] * s).toFixed(1)}" stroke="#e2e8f0" stroke-width="6" stroke-linecap="square" data-wall-index="${w.wallIndex}"/>`,
    );
    const dir = normalize2(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    for (const op of w.openings) {
      const o0 = op.offsetAlong - op.width * 0.5;
      const o1 = op.offsetAlong + op.width * 0.5;
      const ax = (w.a[0] + dir[0] * o0) * s;
      const az = (w.a[1] + dir[1] * o0) * s;
      const bx = (w.a[0] + dir[0] * o1) * s;
      const bz = (w.a[1] + dir[1] * o1) * s;
      const stroke = op.kind === 'doorway' || op.kind === 'door' ? '#38bdf8' : '#a78bfa';
      parts.push(
        `<line x1="${ax.toFixed(1)}" y1="${az.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${bz.toFixed(1)}" stroke="${stroke}" stroke-width="8" data-opening="${op.kind}"/>`,
      );
    }
  }
  for (const p of plan.portals) {
    parts.push(
      `<circle cx="${(p.center[0] * s).toFixed(1)}" cy="${(p.center[1] * s).toFixed(1)}" r="12" fill="none" stroke="${p.sealedFalseDoorway ? '#ef4444' : '#34d399'}" stroke-width="3" stroke-dasharray="6 4" data-portal-id="${escapeXml(p.portalId)}"/>`,
    );
  }
  for (const pl of placements) {
    const color =
      pl.ruleType === 'doorway_threshold'
        ? '#f43f5e'
        : pl.ruleType === 'corner_anchored'
          ? '#a855f7'
          : pl.ruleType === 'ceiling_overhead'
            ? '#22d3ee'
            : '#f59e0b';
    parts.push(
      `<circle cx="${(pl.position[0] * s).toFixed(1)}" cy="${(pl.position[2] * s).toFixed(1)}" r="9" fill="${color}" stroke="#0f172a" stroke-width="2" data-prop-role="${escapeXml(pl.propRole)}"/>`,
    );
  }
  for (const sc of scars) {
    const wall = plan.walls[sc.wall_index];
    if (!wall) continue;
    const pos = wallLocalToRoom(wall, sc.local_pos).position;
    parts.push(
      `<circle cx="${(pos[0] * s).toFixed(1)}" cy="${(pos[2] * s).toFixed(1)}" r="7" fill="#dc2626" fill-opacity="0.9" data-scar-id="${escapeXml(sc.scar_id)}"/>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch === "'" ? '&apos;' : '&quot;',
  );
}
