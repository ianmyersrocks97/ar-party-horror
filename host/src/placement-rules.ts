/**
 * Deterministic architectural placement rules solver & validator for whole-house AR dressing.
 * Enforces walkway spines (0.85m clearance), opening/corner exclusions, furniture margins,
 * room occupancy ceilings (<=20%), room-tag affinity, and false-doorway sealing.
 */
import { z } from 'zod';
import { dist, inPolygon, type XZ } from './play-space.js';
import {
  polygonCentroid,
  type HouseFloorPlan,
  type HouseRoom,
  type HouseWall,
  type RoomTag,
} from './house-plan.js';

export const PLACEMENT_RULE_TYPES = [
  'wall_mounted',
  'floor_against_wall',
  'corner_anchored',
  'doorway_threshold',
  'ceiling_overhead',
] as const;
export type PlacementRuleType = (typeof PLACEMENT_RULE_TYPES)[number];

export const PROP_ROLES = [
  'painting',
  'cabinet',
  'plinth',
  'frieze',
  'altar',
  'talisman',
  'lamp',
  'cursed_prop',
  'cobweb_cluster',
  'mirror_prop',
  'ritual_circle',
  'door_chime',
  'ambient_emitter',
  'false_doorway',
] as const;
export type PropRole = (typeof PROP_ROLES)[number];

export const PlacementRuleSchema = z
  .object({
    propRole: z.enum(PROP_ROLES),
    ruleType: z.enum(PLACEMENT_RULE_TYPES),
    dimensions: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
    preferredRoomTags: z.array(z.enum(['living_room', 'hallway', 'wet_room', 'bedroom', 'kitchen', 'basement', 'dining_room', 'custom'])),
    preferredStyleTags: z.array(z.string()),
    defaultHeightY: z.number().finite().min(0).max(4),
  })
  .strict();
export type PlacementRule = z.infer<typeof PlacementRuleSchema>;

export const HousePlacementSchema = z
  .object({
    id: z.string().min(1).max(64),
    propRole: z.enum(PROP_ROLES),
    ruleType: z.enum(PLACEMENT_RULE_TYPES),
    roomId: z.number().int().min(0),
    roomTag: z.enum(['living_room', 'hallway', 'wet_room', 'bedroom', 'kitchen', 'basement', 'dining_room', 'custom']),
    wallIndex: z.number().int().min(0).nullable(),
    portalId: z.string().min(1).max(64).nullable(),
    position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    inward: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    dimensions: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
    score: z.number().finite(),
    ruleTrace: z.array(z.string()),
  })
  .strict();
export type HousePlacement = z.infer<typeof HousePlacementSchema>;

export const WALKWAY_HALF_WIDTH = 0.425; // 0.85 m minimum unobstructed walkway spine
export const WALL_MOUNT_MIN_GAP = 0.65;
export const WALL_OPENING_CLEARANCE = 0.25;
export const WALL_END_CLEARANCE = 0.30;
export const FLOOR_PORTAL_CLEARANCE = 0.95;
export const FURNITURE_MARGIN = 0.35;
export const MAX_FLOOR_OCCUPANCY = 0.20;

export const DEFAULT_PROP_RULES: readonly PlacementRule[] = [
  { propRole: 'painting', ruleType: 'wall_mounted', dimensions: [0.65, 0.50, 0.06], preferredRoomTags: ['living_room', 'bedroom', 'dining_room', 'hallway'], preferredStyleTags: ['historic', 'ornate', 'domestic', 'gothic'], defaultHeightY: 1.48 },
  { propRole: 'talisman', ruleType: 'wall_mounted', dimensions: [0.28, 0.48, 0.04], preferredRoomTags: ['hallway', 'basement', 'bedroom'], preferredStyleTags: ['folklore', 'occult', 'paper', 'ritual'], defaultHeightY: 1.52 },
  { propRole: 'frieze', ruleType: 'wall_mounted', dimensions: [0.85, 0.42, 0.05], preferredRoomTags: ['living_room', 'dining_room', 'basement'], preferredStyleTags: ['historic', 'stone', 'plaster'], defaultHeightY: 1.62 },
  { propRole: 'mirror_prop', ruleType: 'wall_mounted', dimensions: [0.50, 0.72, 0.05], preferredRoomTags: ['wet_room', 'bedroom', 'hallway'], preferredStyleTags: ['reflective', 'glass', 'damp', 'water'], defaultHeightY: 1.42 },
  { propRole: 'cabinet', ruleType: 'floor_against_wall', dimensions: [0.52, 1.15, 0.32], preferredRoomTags: ['living_room', 'kitchen', 'wet_room', 'bedroom'], preferredStyleTags: ['domestic', 'wood', 'mold', 'vintage'], defaultHeightY: 0 },
  { propRole: 'plinth', ruleType: 'floor_against_wall', dimensions: [0.46, 0.85, 0.36], preferredRoomTags: ['living_room', 'dining_room', 'basement'], preferredStyleTags: ['historic', 'stone', 'occult', 'ritual'], defaultHeightY: 0 },
  { propRole: 'altar', ruleType: 'floor_against_wall', dimensions: [0.76, 0.92, 0.42], preferredRoomTags: ['basement', 'bedroom', 'living_room'], preferredStyleTags: ['folklore', 'occult', 'ritual', 'wax'], defaultHeightY: 0 },
  { propRole: 'cursed_prop', ruleType: 'floor_against_wall', dimensions: [0.36, 0.56, 0.32], preferredRoomTags: ['wet_room', 'bedroom', 'kitchen', 'basement'], preferredStyleTags: ['water', 'mold', 'ice', 'organic', 'surreal'], defaultHeightY: 0 },
  { propRole: 'cobweb_cluster', ruleType: 'corner_anchored', dimensions: [0.45, 0.65, 0.45], preferredRoomTags: ['basement', 'hallway', 'living_room', 'bedroom'], preferredStyleTags: ['insects', 'rot', 'organic', 'dust', 'historic'], defaultHeightY: 1.85 },
  { propRole: 'ambient_emitter', ruleType: 'corner_anchored', dimensions: [0.32, 0.32, 0.32], preferredRoomTags: ['wet_room', 'basement', 'hallway', 'kitchen'], preferredStyleTags: ['damp', 'water', 'cold', 'industrial', 'digital'], defaultHeightY: 0.45 },
  { propRole: 'door_chime', ruleType: 'doorway_threshold', dimensions: [0.22, 0.38, 0.14], preferredRoomTags: ['hallway', 'living_room', 'bedroom'], preferredStyleTags: ['doors', 'liminal', 'folklore', 'wind'], defaultHeightY: 1.98 },
  { propRole: 'ritual_circle', ruleType: 'ceiling_overhead', dimensions: [0.80, 0.08, 0.80], preferredRoomTags: ['basement', 'living_room', 'dining_room'], preferredStyleTags: ['ritual', 'occult', 'surreal', 'fire'], defaultHeightY: 2.35 },
  { propRole: 'lamp', ruleType: 'ceiling_overhead', dimensions: [0.36, 0.28, 0.36], preferredRoomTags: ['kitchen', 'dining_room', 'living_room', 'hallway', 'wet_room'], preferredStyleTags: ['domestic', 'institutional', 'liminal', 'shadow'], defaultHeightY: 2.28 },
];

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function seededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointToSegmentDist(p: XZ, a: XZ, b: XZ): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lenSq));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}

function normalize2(x: number, z: number): XZ {
  const l = Math.hypot(x, z);
  return l > 1e-6 ? [x / l, z / l] : [0, 1];
}

/**
 * Computes walkway spine segments connecting entry origin and portals within each room.
 */
export function buildWalkwaySpines(plan: HouseFloorPlan, roomId: number): Array<[XZ, XZ]> {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return [];
  const anchors: XZ[] = [];
  if (inPolygon([0, 0], room.polygon)) anchors.push([0, 0]);
  for (const p of plan.portals) {
    if (p.fromRoomId === roomId || p.toRoomId === roomId) anchors.push(p.center);
  }
  const spines: Array<[XZ, XZ]> = [];
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      if (dist(anchors[i]!, anchors[j]!) >= 0.4) spines.push([anchors[i]!, anchors[j]!]);
    }
  }
  return spines;
}

function clearOfFurniture(plan: HouseFloorPlan, roomId: number, pt: XZ, radius: number): boolean {
  for (const f of plan.furniture) {
    if (f.roomId !== roomId) continue;
    if (inPolygon(pt, f.polygon)) return false;
    for (let i = 0; i < f.polygon.length; i++) {
      const a = f.polygon[i]!;
      const b = f.polygon[(i + 1) % f.polygon.length]!;
      if (pointToSegmentDist(pt, a, b) < radius + FURNITURE_MARGIN) return false;
    }
  }
  return true;
}

function clearOfWalkway(plan: HouseFloorPlan, roomId: number, pt: XZ, radius: number): boolean {
  const spines = buildWalkwaySpines(plan, roomId);
  return spines.every(([a, b]) => pointToSegmentDist(pt, a, b) >= WALKWAY_HALF_WIDTH + radius);
}

function clearOfPortals(plan: HouseFloorPlan, pt: XZ, minDist: number): boolean {
  return plan.portals.every((p) => dist(pt, p.center) >= minDist + p.width * 0.25);
}

function findInteriorCorners(walls: HouseWall[], room: HouseRoom): Array<{ point: XZ; bisector: XZ; angleDeg: number }> {
  const roomWalls = walls.filter((w) => w.roomId === room.id);
  const corners: Array<{ point: XZ; bisector: XZ; angleDeg: number }> = [];
  for (let i = 0; i < roomWalls.length; i++) {
    for (let j = i + 1; j < roomWalls.length; j++) {
      const w1 = roomWalls[i]!;
      const w2 = roomWalls[j]!;
      const d1 = normalize2(w1.b[0] - w1.a[0], w1.b[1] - w1.a[1]);
      const d2 = normalize2(w2.b[0] - w2.a[0], w2.b[1] - w2.a[1]);
      const cross = Math.abs(d1[0] * d2[1] - d1[1] * d2[0]);
      if (cross < 0.72) continue;
      // Intersection of the two lines
      const det = d1[0] * d2[1] - d1[1] * d2[0];
      const dx = w2.a[0] - w1.a[0];
      const dz = w2.a[1] - w1.a[1];
      const t = (dx * d2[1] - dz * d2[0]) / det;
      const hit: XZ = [w1.a[0] + d1[0] * t, w1.a[1] + d1[1] * t];
      const endDist1 = Math.min(dist(hit, w1.a), dist(hit, w1.b));
      const endDist2 = Math.min(dist(hit, w2.a), dist(hit, w2.b));
      if (endDist1 > 0.65 || endDist2 > 0.65) continue;
      const angleDeg = (Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1]))) * 180) / Math.PI;
      if (angleDeg < 65 || angleDeg > 115) continue;
      const bisector = normalize2(w1.inward[0] + w2.inward[0], w1.inward[1] + w2.inward[1]);
      const insidePt: XZ = [hit[0] + bisector[0] * 0.40, hit[1] + bisector[1] * 0.40];
      if (!corners.some((c) => dist(c.point, insidePt) < 0.55)) {
        corners.push({ point: [round3(insidePt[0]), round3(insidePt[1])], bisector, angleDeg });
      }
    }
  }
  return corners;
}

function affinityScore(rule: PlacementRule, roomTag: RoomTag, styleTags: readonly string[]): number {
  let score = 1.0;
  if (rule.preferredRoomTags.includes(roomTag)) score += 2.0;
  for (const tag of styleTags) {
    if (rule.preferredStyleTags.includes(tag)) score += 0.8;
  }
  return Math.round(score * 100) / 100;
}

export interface SolvePlacementsOptions {
  seed?: number;
  styleTags?: readonly string[];
  maxPropsPerRoom?: number;
  sealFalseDoorway?: boolean;
  rules?: readonly PlacementRule[];
}

export function solveHousePlacements(
  plan: HouseFloorPlan,
  options: SolvePlacementsOptions = {},
): HousePlacement[] {
  const rand = seededRng(options.seed ?? 42);
  const styleTags = options.styleTags ?? [];
  const maxPerRoom = options.maxPropsPerRoom ?? 6;
  const rules = options.rules ?? DEFAULT_PROP_RULES;
  const placements: HousePlacement[] = [];
  let seq = 1;

  // Optional false doorway (RULE_DOORWAY_CHOKEPOINT / FP_30_FALSE_DOORWAYS).
  // Never seal the sole inter-room passage: prefer a secondary inter-room portal when >= 2 portals exist,
  // otherwise pick a verified clear bare wall segment away from openings and wall ends.
  if (options.sealFalseDoorway) {
    const interRoomPortals = plan.portals.filter((p) => p.fromRoomId !== p.toRoomId);
    const secondary = interRoomPortals.length >= 2 ? interRoomPortals[1] : undefined;
    if (secondary) {
      const targetRoom = plan.rooms.find((r) => r.id === secondary.toRoomId) ?? plan.rooms[0]!;
      const fd: HousePlacement = {
        id: `place-false-door-${seq++}`,
        propRole: 'false_doorway',
        ruleType: 'doorway_threshold',
        roomId: targetRoom.id,
        roomTag: targetRoom.tag,
        wallIndex: null,
        portalId: secondary.portalId,
        position: [round3(secondary.center[0]), round3(targetRoom.floorY), round3(secondary.center[1])],
        inward: [round3(secondary.normal[0]), 0, round3(secondary.normal[1])],
        dimensions: [round3(secondary.width), round3(secondary.height), 0.14],
        score: 9.5,
        ruleTrace: ['doorway_threshold', 'seal_false_doorway', `portal:${secondary.portalId}`],
      };
      if (validatePlacement(plan, fd, placements).ok) placements.push(fd);
    } else {
      const candidates = [...plan.walls].sort((a, b) => b.lengthMeters - a.lengthMeters);
      const fdWidth = 0.9;
      let placedFalseDoor = false;
      for (const wall of candidates) {
        if (wall.lengthMeters < fdWidth + WALL_END_CLEARANCE * 2) continue;
        const room = plan.rooms.find((r) => r.id === wall.roomId) ?? plan.rooms[0]!;
        const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
        const steps = Math.max(1, Math.floor((wall.lengthMeters - WALL_END_CLEARANCE * 2) / 0.35));
        for (let i = 0; i <= steps; i++) {
          const along = WALL_END_CLEARANCE + fdWidth * 0.5 + (i / steps) * Math.max(0, wall.lengthMeters - WALL_END_CLEARANCE * 2 - fdWidth);
          if (wall.openings.some((op) => Math.abs(along - op.offsetAlong) < op.width * 0.5 + fdWidth * 0.5 + WALL_OPENING_CLEARANCE)) continue;
          const fd: HousePlacement = {
            id: `place-false-door-${seq++}`,
            propRole: 'false_doorway',
            ruleType: 'wall_mounted',
            roomId: room.id,
            roomTag: room.tag,
            wallIndex: wall.wallIndex,
            portalId: null,
            position: [
              round3(wall.a[0] + dir[0] * along + wall.inward[0] * 0.04),
              round3(room.floorY + 1.0),
              round3(wall.a[1] + dir[1] * along + wall.inward[1] * 0.04),
            ],
            inward: [wall.inward[0], 0, wall.inward[1]],
            dimensions: [fdWidth, 2.0, 0.1],
            score: 9.0,
            ruleTrace: ['wall_mounted', 'seal_false_doorway_clear_wall', `wall:${wall.wallIndex}`],
          };
          if (validatePlacement(plan, fd, placements).ok) {
            placements.push(fd);
            placedFalseDoor = true;
            break;
          }
        }
        if (placedFalseDoor) break;
      }
    }
  }

  for (const room of plan.rooms) {
    const roomWalls = plan.walls.filter((w) => w.roomId === room.id);
    const roomCorners = findInteriorCorners(plan.walls, room);
    const roomPortals = plan.portals.filter((p) => p.fromRoomId === room.id || p.toRoomId === room.id);
    let roomCount = placements.filter((p) => p.roomId === room.id).length;
    let floorUsedSqM = 0;
    const floorCapSqM = Math.max(0.5, room.areaSqM * MAX_FLOOR_OCCUPANCY);

    // Sort rules by affinity score + tiny deterministic jitter.
    const orderedRules = [...rules]
      .map((rule) => ({ rule, score: affinityScore(rule, room.tag, styleTags) + rand() * 0.15 }))
      .sort((a, b) => b.score - a.score);

    for (const { rule, score } of orderedRules) {
      if (roomCount >= maxPerRoom) break;
      const [w, h, d] = rule.dimensions;
      let chosen: HousePlacement | null = null;

      if (rule.ruleType === 'wall_mounted') {
        const y = Math.min(room.ceilingY - h * 0.5 - 0.12, Math.max(0.95, Math.min(2.0, room.floorY + rule.defaultHeightY)));
        for (const wall of roomWalls) {
          if (wall.lengthMeters < w + WALL_END_CLEARANCE * 2) continue;
          const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
          const samples = Math.max(1, Math.floor((wall.lengthMeters - WALL_END_CLEARANCE * 2) / 0.35));
          for (let i = 0; i <= samples; i++) {
            const along =
              samples === 0
                ? wall.lengthMeters * 0.5
                : WALL_END_CLEARANCE + w * 0.5 + (i / samples) * Math.max(0, wall.lengthMeters - WALL_END_CLEARANCE * 2 - w);
            if (along - w * 0.5 < WALL_END_CLEARANCE - 0.01 || along + w * 0.5 > wall.lengthMeters - WALL_END_CLEARANCE + 0.01) continue;
            const hitsOpening = wall.openings.some(
              (op) => Math.abs(along - op.offsetAlong) < op.width * 0.5 + w * 0.5 + WALL_OPENING_CLEARANCE,
            );
            if (hitsOpening) continue;
            const pt: XZ = [wall.a[0] + dir[0] * along + wall.inward[0] * 0.03, wall.a[1] + dir[1] * along + wall.inward[1] * 0.03];
            const frontPt: XZ = [pt[0] + wall.inward[0] * 0.55, pt[1] + wall.inward[1] * 0.55];
            if (!clearOfFurniture(plan, room.id, frontPt, 0.15) && rule.propRole !== 'frieze') continue;
            const tooClose = placements.some(
              (ex) =>
                ex.wallIndex === wall.wallIndex &&
                dist([ex.position[0], ex.position[2]], pt) < WALL_MOUNT_MIN_GAP + w * 0.5,
            );
            if (tooClose) continue;
            chosen = {
              id: `place-${rule.propRole}-${seq++}`,
              propRole: rule.propRole,
              ruleType: rule.ruleType,
              roomId: room.id,
              roomTag: room.tag,
              wallIndex: wall.wallIndex,
              portalId: null,
              position: [round3(pt[0]), round3(y), round3(pt[1])],
              inward: [wall.inward[0], 0, wall.inward[1]],
              dimensions: [w, h, d],
              score: round3(score),
              ruleTrace: ['wall_mounted', 'clear_of_openings', 'clear_of_ends', `room_tag:${room.tag}`],
            };
            break;
          }
          if (chosen) break;
        }
      } else if (rule.ruleType === 'floor_against_wall') {
        const footArea = w * d;
        if (floorUsedSqM + footArea > floorCapSqM) continue;
        const setback = d * 0.5 + 0.04;
        const footRadius = Math.hypot(w, d) * 0.5;
        for (const wall of roomWalls) {
          if (wall.lengthMeters < w + WALL_END_CLEARANCE * 2) continue;
          const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
          const samples = Math.max(1, Math.floor((wall.lengthMeters - WALL_END_CLEARANCE * 2) / 0.4));
          for (let i = 0; i <= samples; i++) {
            const along =
              WALL_END_CLEARANCE + w * 0.5 + (i / samples) * Math.max(0, wall.lengthMeters - WALL_END_CLEARANCE * 2 - w);
            if (wall.openings.some((op) => Math.abs(along - op.offsetAlong) < op.width * 0.5 + w * 0.5 + 0.35)) continue;
            const pt: XZ = [wall.a[0] + dir[0] * along + wall.inward[0] * setback, wall.a[1] + dir[1] * along + wall.inward[1] * setback];
            if (!inPolygon(pt, room.polygon)) continue;
            if (!clearOfPortals(plan, pt, FLOOR_PORTAL_CLEARANCE)) continue;
            if (!clearOfFurniture(plan, room.id, pt, footRadius)) continue;
            if (!clearOfWalkway(plan, room.id, pt, footRadius)) continue;
            if (placements.some((ex) => ex.roomId === room.id && ex.ruleType === 'floor_against_wall' && dist([ex.position[0], ex.position[2]], pt) < w + 0.45)) continue;
            chosen = {
              id: `place-${rule.propRole}-${seq++}`,
              propRole: rule.propRole,
              ruleType: rule.ruleType,
              roomId: room.id,
              roomTag: room.tag,
              wallIndex: wall.wallIndex,
              portalId: null,
              position: [round3(pt[0]), round3(room.floorY), round3(pt[1])],
              inward: [wall.inward[0], 0, wall.inward[1]],
              dimensions: [w, h, d],
              score: round3(score),
              ruleTrace: ['floor_against_wall', 'clear_of_walkway', 'clear_of_furniture', 'occupancy_ok'],
            };
            floorUsedSqM += footArea;
            break;
          }
          if (chosen) break;
        }
      } else if (rule.ruleType === 'corner_anchored') {
        for (const corner of roomCorners) {
          if (!clearOfPortals(plan, corner.point, 0.8)) continue;
          if (placements.some((ex) => ex.ruleType === 'corner_anchored' && dist([ex.position[0], ex.position[2]], corner.point) < 0.7)) continue;
          const y = Math.min(room.ceilingY - h * 0.5 - 0.1, room.floorY + rule.defaultHeightY);
          chosen = {
            id: `place-${rule.propRole}-${seq++}`,
            propRole: rule.propRole,
            ruleType: rule.ruleType,
            roomId: room.id,
            roomTag: room.tag,
            wallIndex: null,
            portalId: null,
            position: [corner.point[0], round3(y), corner.point[1]],
            inward: [round3(corner.bisector[0]), 0, round3(corner.bisector[1])],
            dimensions: [w, h, d],
            score: round3(score),
            ruleTrace: ['corner_anchored', `angle:${corner.angleDeg.toFixed(0)}`, 'clear_of_portals'],
          };
          break;
        }
      } else if (rule.ruleType === 'doorway_threshold') {
        for (const portal of roomPortals) {
          if (placements.some((ex) => ex.portalId === portal.portalId && ex.propRole === rule.propRole)) continue;
          const y = Math.min(room.ceilingY - 0.25, portal.height - 0.08);
          chosen = {
            id: `place-${rule.propRole}-${seq++}`,
            propRole: rule.propRole,
            ruleType: rule.ruleType,
            roomId: room.id,
            roomTag: room.tag,
            wallIndex: null,
            portalId: portal.portalId,
            position: [round3(portal.center[0]), round3(y), round3(portal.center[1])],
            inward: [round3(portal.normal[0]), 0, round3(portal.normal[1])],
            dimensions: [w, h, d],
            score: round3(score),
            ruleTrace: ['doorway_threshold', `portal:${portal.portalId}`],
          };
          break;
        }
      } else if (rule.ruleType === 'ceiling_overhead') {
        if (room.ceilingY - room.floorY < 2.2) continue;
        const center = polygonCentroid(room.polygon);
        if (!inPolygon(center, room.polygon)) continue;
        if (roomWalls.some((wl) => pointToSegmentDist(center, wl.a, wl.b) < 0.6)) continue;
        if (placements.some((ex) => ex.roomId === room.id && ex.ruleType === 'ceiling_overhead')) continue;
        chosen = {
          id: `place-${rule.propRole}-${seq++}`,
          propRole: rule.propRole,
          ruleType: rule.ruleType,
          roomId: room.id,
          roomTag: room.tag,
          wallIndex: null,
          portalId: null,
          position: [round3(center[0]), round3(room.ceilingY - h * 0.5 - 0.04), round3(center[1])],
          inward: [0, -1, 0],
          dimensions: [w, h, d],
          score: round3(score),
          ruleTrace: ['ceiling_overhead', 'height_ok', 'wall_clearance_ok'],
        };
      }

      if (chosen) {
        placements.push(chosen);
        roomCount++;
      }
    }
  }

  return placements;
}

/**
 * Validates a single placement against all house invariants.
 */
export function validatePlacement(
  plan: HouseFloorPlan,
  placement: HousePlacement,
  existing: readonly HousePlacement[] = [],
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const room = plan.rooms.find((r) => r.id === placement.roomId);
  if (!room) return { ok: false, errors: [`Unknown roomId ${placement.roomId}`] };
  const pt: XZ = [placement.position[0], placement.position[2]];
  const [w, h, d] = placement.dimensions;

  if (placement.ruleType === 'wall_mounted') {
    const wall = placement.wallIndex !== null ? plan.walls[placement.wallIndex] : undefined;
    if (!wall) {
      errors.push('Missing wallIndex for wall_mounted placement');
    } else {
      const dir = normalize2(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      const along = (pt[0] - wall.a[0]) * dir[0] + (pt[1] - wall.a[1]) * dir[1];
      if (along - w * 0.5 < WALL_END_CLEARANCE - 0.05 || along + w * 0.5 > wall.lengthMeters - WALL_END_CLEARANCE + 0.05) {
        errors.push('Wall mount too close to wall end');
      }
      if (wall.openings.some((op) => Math.abs(along - op.offsetAlong) < op.width * 0.5 + w * 0.5 + WALL_OPENING_CLEARANCE - 0.02)) {
        errors.push('Wall mount overlaps opening clearance');
      }
      if (placement.position[1] < 0.85 || placement.position[1] > room.ceilingY - h * 0.4) {
        errors.push('Wall mount height out of range');
      }
    }
  } else if (placement.ruleType === 'floor_against_wall') {
    const radius = Math.hypot(w, d) * 0.5;
    if (!inPolygon(pt, room.polygon)) errors.push('Floor prop outside room polygon');
    if (!clearOfPortals(plan, pt, FLOOR_PORTAL_CLEARANCE - 0.02)) errors.push('Floor prop too close to portal');
    if (!clearOfFurniture(plan, room.id, pt, radius - 0.02)) errors.push('Floor prop overlaps furniture margin');
    if (!clearOfWalkway(plan, room.id, pt, radius - 0.02)) errors.push('Floor prop intrudes into 0.85m walkway spine');
    const used = existing
      .filter((e) => e.roomId === room.id && e.ruleType === 'floor_against_wall' && e.id !== placement.id)
      .reduce((acc, e) => acc + e.dimensions[0] * e.dimensions[2], 0);
    if (used + w * d > Math.max(0.5, room.areaSqM * MAX_FLOOR_OCCUPANCY) + 0.01) {
      errors.push('Room floor occupancy exceeds 20%');
    }
  } else if (placement.ruleType === 'ceiling_overhead') {
    if (room.ceilingY - room.floorY < 2.2) errors.push('Ceiling too low for overhead prop');
    const roomWalls = plan.walls.filter((wl) => wl.roomId === room.id);
    if (roomWalls.some((wl) => pointToSegmentDist(pt, wl.a, wl.b) < 0.58)) errors.push('Ceiling prop too close to wall');
  } else if (placement.ruleType === 'doorway_threshold') {
    if (!placement.portalId || !plan.portals.some((p) => p.portalId === placement.portalId)) {
      errors.push('Doorway threshold placement missing valid portalId');
    }
  } else if (placement.ruleType === 'corner_anchored') {
    if (!clearOfPortals(plan, pt, 0.78)) errors.push('Corner prop too close to portal');
  }

  return { ok: errors.length === 0, errors };
}
