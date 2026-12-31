/**
 * How much room there is to play, and where monsters and cabinets may stand in it. Works on the floor seen from above, in the
 * room's own frame (metres; the doorway is 0,0 and the room lies towards -Z). Knows nothing of phones: a room comes in through
 * RoomGeometryProvider. Every number that can be tuned is in spatial-config.json.
 */
import { readFileSync } from 'node:fs';

export type XZ = [number, number];
export type SpatialConfig = Record<
  | 'minNavigableAreaSqM' | 'minBoundingWidthMeters' | 'minCeilingHeightMeters' | 'minPocketSqM' | 'wallMarginMeters'
  | 'playerSafeRadiusEnemy' | 'playerSafeRadiusItem' | 'minSeparationEnemyEnemy' | 'minSeparationItemItem' | 'minSeparationEnemyItem'
  | 'enemyDiameterMeters' | 'itemDiameterMeters' | 'poissonTries' | 'relaxationPerRetry' | 'minMountWallMeters'
  | 'enemiesPerSqM' | 'minEnemies' | 'maxEnemies' | 'itemsPerSqM' | 'minItems' | 'maxItems' | 'spareItemSpots' | 'maxOccupancyRatio'
  | 'baseEnemySpeed' | 'minGracePeriodFrontSec' | 'minGracePeriodRearSec' | 'viewHalfAngleDeg' | 'eyeHeightMeters' | 'itemHeightMeters'
  | 'ergonomicElevationMinDeg' | 'ergonomicElevationMaxDeg', number>;

export const SPATIAL_CONFIG: SpatialConfig = JSON.parse(readFileSync(new URL('../spatial-config.json', import.meta.url), 'utf8'));

// ------------------------------------------------------------------ the room, whoever measured it

export interface Wall { a: XZ; b: XZ }
/** Something in a wall where nothing may hang: a window, a door, a shelf. */
export interface Opening { at: XZ; width: number }

export interface RoomGeometryProvider {
  /** Is this point floor? Furniture is not taken off here. */
  isFloor(p: XZ): boolean;
  bounds(): { min: XZ; max: XZ };
  obstacles(): XZ[][];
  walls(): Wall[];
  openings(): Opening[];
  /** Points known to be inside the room; empty when the floor shape says it all. */
  inside(): XZ[];
  /** Places that stay free, such as the doorway. */
  keepClear(): XZ[];
  player(): { at: XZ; forward: XZ };
  /** Null when nobody has seen the ceiling. */
  ceilingMeters(): number | null;
}

export function inPolygon([x, z]: XZ, poly: XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i]!;
    const [bx, bz] = poly[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function toSegment(p: XZ, { a, b }: Wall): number {
  const run: XZ = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * run[0] + (p[1] - a[1]) * run[1]) / (run[0] ** 2 + run[1] ** 2 || 1)));
  return dist(p, [a[0] + run[0] * t, a[1] + run[1] * t]);
}

/** What one phone saw while its player walked the floor. */
export interface ScannedSpace {
  floors: XZ[][];
  walls: [number, number, number, number][];
  tables: XZ[][];
  openings: [number, number, number][];
  ceiling?: number | undefined;
}

const BODY = 0.4; // the walker's body and an arm's length are floor too; the same as RoomWalk.Reach on the phone
const PAST = 1.5; // floor the camera saw counts this far from where somebody walked: further on is another room

export function scannedRoom(path: XZ[], seen: ScannedSpace): RoomGeometryProvider {
  const xs = path.map((p) => p[0]);
  const zs = path.map((p) => p[1]);
  const last = path[path.length - 1]!;
  const before = path[path.length - 2] ?? [last[0], last[1] + 1];
  return {
    isFloor: (p) => {
      let near = Infinity;
      for (const q of path) near = Math.min(near, dist(p, q));
      return near <= BODY || (near <= PAST && p[1] < 0 && seen.floors.some((f) => inPolygon(p, f)));
    },
    bounds: () => ({ min: [Math.min(...xs) - PAST, Math.min(...zs) - PAST], max: [Math.max(...xs) + PAST, Math.max(...zs) + PAST] }),
    obstacles: () => seen.tables,
    walls: () => seen.walls.map(([ax, az, bx, bz]) => ({ a: [ax, az], b: [bx, bz] })),
    openings: () => seen.openings.map(([x, z, width]) => ({ at: [x, z], width })),
    inside: () => path,
    keepClear: () => [[0, 0]],
    player: () => ({ at: last, forward: [last[0] - before[0], last[1] - before[1]] }),
    ceilingMeters: () => seen.ceiling ?? null,
  };
}

// ------------------------------------------------------------------ the floor as squares

/** The floor in little squares. `edge` is the distance to the nearest thing that is not free floor. */
export interface Floor { cell: number; x0: number; z0: number; w: number; h: number; free: Uint8Array; edge: Float64Array; area: number; width: number }

function squares(room: RoomGeometryProvider, withObstacles: boolean, cfg: SpatialConfig): Floor {
  const { min, max } = room.bounds();
  const cell = Math.max(0.05, Math.max(max[0] - min[0], max[1] - min[1]) / 300);
  // The first and last rows stay empty, so that every floor has an edge.
  const w = Math.round((max[0] - min[0]) / cell) + 2;
  const h = Math.round((max[1] - min[1]) / cell) + 2;
  const f: Floor = { cell, x0: min[0] - cell / 2, z0: min[1] - cell / 2, w, h, free: new Uint8Array(w * h), edge: new Float64Array(w * h), area: 0, width: 0 };
  const walls = room.walls();
  const inside = room.inside();
  const obstacles = withObstacles ? room.obstacles() : [];
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const p = centre(f, i, j);
      if (!room.isFloor(p) || obstacles.some((o) => inPolygon(p, o))) continue;
      // A wall the phone imagined across floor somebody walked on is no wall.
      if (inside.length && walls.some((s) => toSegment(p, s) < cell) && !inside.some((q) => dist(p, q) < 0.2)) continue;
      f.free[j * w + i] = 1;
    }
  largest(f, inside, cfg.minPocketSqM);
  distances(f);
  f.width = 2 * f.edge.reduce((most, d) => Math.max(most, d), 0);
  return f;
}

const centre = (f: Floor, i: number, j: number): XZ => [f.x0 + i * f.cell, f.z0 + j * f.cell];

function at(f: Floor, p: XZ): number {
  const i = Math.round((p[0] - f.x0) / f.cell);
  const j = Math.round((p[1] - f.z0) / f.cell);
  return i < 0 || j < 0 || i >= f.w || j >= f.h ? -1 : j * f.w + i;
}

/** Room for something with this radius? */
export const checkClearance = (f: Floor, p: XZ, radius: number) => Boolean(f.free[at(f, p)]) && f.edge[at(f, p)]! >= radius - 1e-9;

/** Keeps the biggest piece of floor that hangs together. */
function largest(f: Floor, inside: XZ[], pocket: number): void {
  const piece = new Int32Array(f.free.length);
  const wanted = new Set(inside.map((p) => at(f, p)));
  let best = 0;
  let most = 0;
  let n = 0;
  for (let s = 0; s < f.free.length; s++) {
    if (!f.free[s] || piece[s]) continue;
    piece[s] = ++n;
    const stack = [s];
    let size = 0;
    let mine = wanted.size === 0;
    while (stack.length) {
      const c = stack.pop()!;
      size += 1;
      if (wanted.has(c)) mine = true;
      for (const d of [c - 1, c + 1, c - f.w, c + f.w]) if (f.free[d] && !piece[d]) { piece[d] = n; stack.push(d); }
    }
    if (mine && size > most && size * f.cell ** 2 >= pocket) { most = size; best = n; }
  }
  for (let s = 0; s < f.free.length; s++) if (!best || piece[s] !== best) f.free[s] = 0;
  f.area = most * f.cell ** 2;
}

/** Exact distance to the nearest square that is not free (Felzenszwalb), less half a square: up to its border. */
function distances(f: Floor): void {
  const line = (row: Float64Array) => {
    const n = row.length;
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    const out = new Float64Array(n);
    let k = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s: number;
      while ((s = (row[q]! + q * q - (row[v[k]!]! + v[k]! ** 2)) / (2 * q - 2 * v[k]!)) <= z[k]!) k--;
      v[++k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; out[q] = (q - v[k]!) ** 2 + row[v[k]!]!; }
    return out;
  };
  const d = Float64Array.from(f.free, (c) => (c ? 1e9 : 0));
  for (let i = 0; i < f.w; i++) line(Float64Array.from({ length: f.h }, (_, j) => d[j * f.w + i]!)).forEach((v, j) => { d[j * f.w + i] = v; });
  for (let j = 0; j < f.h; j++) d.set(line(d.slice(j * f.w, (j + 1) * f.w)), j * f.w);
  for (let s = 0; s < d.length; s++) f.edge[s] = f.free[s] ? (Math.sqrt(d[s]!) - 0.5) * f.cell : 0;
}

// ------------------------------------------------------------------ PlayAreaValidator

export type Reason = 'TOO_NARROW' | 'AREA_TOO_SMALL' | 'OBSTRUCTED' | 'CEILING_TOO_LOW';
export interface Shortage { reason: Reason; current: number; required: number; unit: 'm' | 'm2' }
export interface PlayArea { state: 'VALID' | 'INSUFFICIENT_SPACE' | 'FALLBACK_COMPACT_MODE'; reasons: Shortage[]; areaSqM: number; widthM: number; floor: Floor }

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Size is measured on the floor that is free of furniture; the wall margin is only for placing things. Taken off first, it would
 * leave a 2 x 2 m room 1.7 square metres, and no small room could ever pass.
 */
export function validatePlayArea(room: RoomGeometryProvider, compact = false, cfg = SPATIAL_CONFIG): PlayArea {
  const floor = squares(room, true, cfg);
  const missing = (f: Floor): Shortage[] => {
    const out: Shortage[] = [];
    // Measured in little squares: a room of exactly the least size must not fail by half a square.
    if (f.width < cfg.minBoundingWidthMeters - 2 * f.cell) out.push({ reason: 'TOO_NARROW', current: round(f.width), required: cfg.minBoundingWidthMeters, unit: 'm' });
    if (f.area < cfg.minNavigableAreaSqM * 0.98) out.push({ reason: 'AREA_TOO_SMALL', current: round(f.area), required: cfg.minNavigableAreaSqM, unit: 'm2' });
    return out;
  };
  let reasons = missing(floor);
  if (reasons.length && room.obstacles().length && !missing(squares(room, false, cfg)).length)
    reasons = reasons.map((r) => ({ ...r, reason: 'OBSTRUCTED' })).slice(0, 1) as Shortage[];
  const ceiling = room.ceilingMeters();
  if (ceiling !== null && ceiling < cfg.minCeilingHeightMeters)
    reasons.push({ reason: 'CEILING_TOO_LOW', current: round(ceiling), required: cfg.minCeilingHeightMeters, unit: 'm' });
  return { state: !reasons.length ? 'VALID' : compact ? 'FALLBACK_COMPACT_MODE' : 'INSUFFICIENT_SPACE', reasons, areaSqM: round(floor.area), widthM: round(floor.width), floor };
}

/** For the player, who reads it on the phone. */
export function shortageWords(reasons: Shortage[]): string {
  const words: Record<Reason, string> = { TOO_NARROW: 'Too narrow', AREA_TOO_SMALL: 'Too small', OBSTRUCTED: 'Too much furniture', CEILING_TOO_LOW: 'Ceiling too low' };
  return reasons.map((r) => `${words[r.reason]}: ${r.current.toFixed(1)} of ${r.required.toFixed(1)} ${r.unit === 'm2' ? 'square metres' : 'm'}.`).join(' ');
}

// ------------------------------------------------------------------ DensityAndPacingBalancer

export function budgets(areaSqM: number, cfg = SPATIAL_CONFIG): { enemies: number; items: number } {
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.floor(n + 1e-6)));
  return { enemies: clamp(areaSqM * cfg.enemiesPerSqM, cfg.minEnemies, cfg.maxEnemies), items: clamp(areaSqM * cfg.itemsPerSqM, cfg.minItems, cfg.maxItems) };
}

/** A monster this near is never faster than the time a player needs to react; from behind that is longer, and it must be heard. */
export function approach(player: { at: XZ; forward: XZ }, enemy: XZ, baseSpeed = SPATIAL_CONFIG.baseEnemySpeed, cfg = SPATIAL_CONFIG): { speed: number; seconds: number; cue: boolean } {
  const d = dist(player.at, enemy);
  const [fx, fz] = player.forward;
  const cos = ((enemy[0] - player.at[0]) * fx + (enemy[1] - player.at[1]) * fz) / (d * Math.hypot(fx, fz) || 1);
  const cue = cos < Math.cos((cfg.viewHalfAngleDeg * Math.PI) / 180);
  const speed = Math.min(baseSpeed, d / (cue ? cfg.minGracePeriodRearSec : cfg.minGracePeriodFrontSec));
  return { speed, seconds: d / speed, cue };
}

// ------------------------------------------------------------------ SpatialDistributionEngine

/** `on`: a monster stands on the floor or at the edge of the room; an item hangs in a wall or stands on the floor against the edge. */
export interface Spot { at: XZ; inward: XZ; on: 'floor' | 'edge' | 'wall'; height: number }

export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bridson: a background grid of r / sqrt(2), new points in the ring r to 2r round an old one, k tries. New seeds reach cut-off floor. */
export function poisson(from: XZ[], ok: (p: XZ) => boolean, r: number, k: number, rand: () => number): XZ[] {
  const cell = r / Math.SQRT2;
  const grid = new Map<string, XZ>();
  const key = (i: number, j: number) => `${i},${j}`;
  const fits = (p: XZ) => {
    const i = Math.floor(p[0] / cell);
    const j = Math.floor(p[1] / cell);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const q = grid.get(key(i + a, j + b)); if (q && dist(p, q) < r) return false; }
    return ok(p);
  };
  const all: XZ[] = [];
  const active: XZ[] = [];
  const add = (p: XZ) => { all.push(p); active.push(p); grid.set(key(Math.floor(p[0] / cell), Math.floor(p[1] / cell)), p); };
  for (let seed = 0; from.length && seed < k; seed++) {
    const first = from[Math.floor(rand() * from.length)]!;
    if (fits(first)) add(first);
    while (active.length) {
      const n = Math.floor(rand() * active.length);
      const o = active[n]!;
      let found = false;
      for (let t = 0; t < k && !found; t++) {
        const turn = rand() * 2 * Math.PI;
        const far = r * Math.sqrt(1 + 3 * rand());
        const p: XZ = [o[0] + Math.cos(turn) * far, o[1] + Math.sin(turn) * far];
        if (fits(p)) { add(p); found = true; }
      }
      if (!found) active.splice(n, 1);
    }
  }
  return all;
}

/** The same rule for a list of candidates, such as the places on the walls. */
function apart(from: Spot[], r: number, rand: () => number): Spot[] {
  const out: Spot[] = [];
  for (const [, s] of from.map((c) => [rand(), c] as const).sort((a, b) => a[0] - b[0])) if (out.every((o) => dist(o.at, s.at) >= r)) out.push(s);
  return out;
}

/** The first n of these, each as far as it can be from the ones before: few monsters use the whole room, not one corner. */
function spread(all: Spot[], n: number, keep: XZ): Spot[] {
  const left = [...all];
  const out: Spot[] = [];
  while (out.length < n && left.length) {
    const near = (s: Spot) => Math.min(...(out.length ? out.map((o) => dist(o.at, s.at)) : [dist(keep, s.at)]));
    left.sort((a, b) => near(b) - near(a));
    out.push(left.shift()!);
  }
  return out;
}

export interface Space {
  area: PlayArea;
  budget: { enemies: number; items: number };
  enemies: Spot[];
  /** The first `budget.items` are for loot; the others are spare places for things of the haunt itself. */
  items: Spot[];
  /** What the distances had to shrink to. */
  separation: { enemy: number; item: number };
  occupancy: number;
}

export function distribute(room: RoomGeometryProvider, { seed = 1, compact = false, cfg = SPATIAL_CONFIG }: { seed?: number; compact?: boolean; cfg?: SpatialConfig } = {}): Space {
  const area = validatePlayArea(room, compact, cfg);
  const separation = { enemy: cfg.minSeparationEnemyEnemy, item: cfg.minSeparationItemItem };
  if (area.state === 'INSUFFICIENT_SPACE') return { area, budget: { enemies: 0, items: 0 }, enemies: [], items: [], separation, occupancy: 0 };
  const rand = dice(seed);
  const f = area.floor;
  const player = room.player().at;
  const clear = room.keepClear();
  const budget = budgets(area.areaSqM, cfg);
  const cells: XZ[] = [];
  const rim: Spot[] = [];
  for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
    if (!f.free[j * f.w + i]) continue;
    const p = centre(f, i, j);
    if (f.edge[j * f.w + i]! >= cfg.wallMarginMeters) cells.push(p);
    else if (f.edge[j * f.w + i]! < f.cell) rim.push({ at: p, inward: slope(f, p), on: 'edge', height: 0 });
  }
  const less = 1 - cfg.relaxationPerRetry;

  let items: Spot[] = [];
  let enemies: Spot[] = [];
  const height = (p: XZ) => {
    const d = Math.max(cfg.playerSafeRadiusEnemy, dist(p, player));
    const up = (deg: number) => cfg.eyeHeightMeters + d * Math.tan((deg * Math.PI) / 180);
    return round(Math.max(up(cfg.ergonomicElevationMinDeg), Math.min(up(cfg.ergonomicElevationMaxDeg), cfg.itemHeightMeters)));
  };
  const itemOk = (p: XZ) => dist(p, player) >= cfg.playerSafeRadiusItem && clear.every((c) => dist(c, p) >= cfg.minSeparationEnemyItem);
  const mounts = wallPlaces(room, f, cfg).filter((s) => itemOk(s.at)).map((s) => ({ ...s, height: height(s.at) }));
  // Against the edge of the floor, and only where a person can still pass in front of it.
  const stands = rim.map((s): Spot => ({ ...s, on: 'floor', at: [s.at[0] + s.inward[0] * 0.15, s.at[1] + s.inward[1] * 0.15], height: height(s.at) }))
    .filter((s) => itemOk(s.at) && s.inward[0] ** 2 + s.inward[1] ** 2 > 0.5 && [0.3, 0.6, 0.9, 1.1].every((d) => f.free[at(f, [s.at[0] + s.inward[0] * d, s.at[1] + s.inward[1] * d])]));
  // A cabinet in a wall takes no floor; it only must not hang in a monster's back.
  const together = (item: Spot, p: XZ) => dist(item.at, p) >= (item.on === 'wall' ? cfg.enemyDiameterMeters : Math.max(cfg.enemyDiameterMeters, cfg.minSeparationEnemyItem * separation.enemy / cfg.minSeparationEnemyEnemy));
  const dealItems = () => { for (; ; separation.item *= less) {
    const free = (s: Spot) => enemies.every((e) => together(s, e.at));
    let found = apart(mounts.filter(free), separation.item, rand);
    if (found.length < budget.items) found = [...found, ...apart(stands.filter(free).filter((s) => found.every((o) => dist(o.at, s.at) >= separation.item)), separation.item, rand)];
    items = spread(found, budget.items + cfg.spareItemSpots, player);
    if (items.length >= budget.items || separation.item * less < cfg.itemDiameterMeters * 1.25) break;
  } };

  // Monsters: floor first, then out of the edges of the room, and closer together only if that is not enough either.
  const far = (p: XZ) => dist(p, player) >= cfg.playerSafeRadiusEnemy && clear.every((c) => dist(c, p) >= cfg.playerSafeRadiusItem) &&
    items.slice(0, budget.items).every((s) => together(s, p));
  const deal = (): Spot[] => {
    const good = cells.filter(far);
    const edges = rim.filter((s) => far(s.at));
    const spots = poisson(good, (p) => checkClearance(f, p, cfg.wallMarginMeters) && far(p), separation.enemy, cfg.poissonTries, rand);
    const some = spread(spots.map((p) => ({ at: p, inward: slope(f, p), on: 'floor', height: 0 })), budget.enemies, player);
    if (some.length >= cfg.minEnemies) return some;
    return [...some, ...spread(apart(edges.filter((s) => some.every((e) => dist(e.at, s.at) >= separation.enemy)), separation.enemy, rand), cfg.minEnemies - some.length, player)];
  };
  const dealEnemies = () => { for (; ; separation.enemy *= less) {
    // Chance can deal a bad hand: a few of them before anything moves closer together.
    for (let hand = 0; hand < 12 && enemies.length < budget.enemies; hand++) { const some = deal(); if (some.length > enemies.length) enemies = some; }
    if (enemies.length >= budget.enemies || separation.enemy * less < cfg.enemyDiameterMeters * 1.25) break;
  } };
  // Whoever has the fewest places chooses first: as a rule the cabinets, but in a tiny room a monster only fits into the corners.
  if (cells.some((p) => dist(p, player) >= cfg.playerSafeRadiusEnemy)) { dealItems(); dealEnemies(); } else { dealEnemies(); dealItems(); }

  items = items.filter((s, n) => n < budget.items || enemies.every((e) => dist(e.at, s.at) >= cfg.enemyDiameterMeters));

  // Half of a monster at the edge is outside the floor; a cupboard is 0.48 wide and 0.3 deep, one in a wall takes nothing.
  const taken = () => computeOccupancy(enemies, items, area.areaSqM, cfg);
  while (taken() > cfg.maxOccupancyRatio && (items.length > cfg.minItems || enemies.length > 1)) (items.length > cfg.minItems ? items : enemies).pop();
  return { area, budget: { enemies: enemies.length, items: Math.min(items.length, budget.items) }, enemies, items, separation, occupancy: round(taken()) };
}

/** Away from the nearest edge. */
function slope(f: Floor, p: XZ): XZ {
  const step = Math.max(3 * f.cell, 0.15);
  let x = 0;
  let z = 0;
  for (let n = 0; n < 16; n++) {
    const a = (n * Math.PI) / 8;
    const e = f.edge[at(f, [p[0] + Math.cos(a) * step, p[1] + Math.sin(a) * step])] ?? 0;
    x += Math.cos(a) * e;
    z += Math.sin(a) * e;
  }
  const l = Math.hypot(x, z);
  return l < 1e-6 ? [0, 0] : [x / l, z / l];
}

/** Every 10 cm of real wall that has floor in front of it and nothing on it. Short pieces are door leaves and jambs, not walls. */
function wallPlaces(room: RoomGeometryProvider, f: Floor, cfg: SpatialConfig): Spot[] {
  const out: Spot[] = [];
  const half = cfg.itemDiameterMeters / 2 + 0.05;
  for (const { a, b } of room.walls()) {
    const long = dist(a, b);
    if (long < cfg.minMountWallMeters) continue;
    const u: XZ = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    for (let t = half; t <= long - half + 1e-9; t += 0.1) {
      const p: XZ = [a[0] + u[0] * t, a[1] + u[1] * t];
      if (room.openings().some((o) => dist(o.at, p) < o.width / 2 + half + 0.08)) continue;
      for (const n of [[-u[1], u[0]], [u[1], -u[0]]] as XZ[])
        if ([0.4, 0.6].every((d) => f.free[at(f, [p[0] + n[0] * d, p[1] + n[1] * d])])) { out.push({ at: p, inward: n, on: 'wall', height: 0 }); break; }
    }
  }
  return out;
}

// ------------------------------------------------------------------ a picture of it, for whoever tunes this

export function drawSpace(room: RoomGeometryProvider, s: Space, cfg = SPATIAL_CONFIG): string {
  const f = s.area.floor;
  const px = (v: number) => (v * 100).toFixed(1);
  const region = (min: number, colour: string) => {
    let out = '';
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
      const yes = (n: number) => n < f.w && f.free[j * f.w + n] && f.edge[j * f.w + n]! >= min;
      if (!yes(i)) continue;
      const from = i;
      while (yes(i + 1)) i++;
      const wide = px((i - from + 1) * f.cell);
      out += `M${px(f.x0 + (from - 0.5) * f.cell)} ${px(f.z0 + (j - 0.5) * f.cell)}h${wide}v${px(f.cell + 0.002)}h-${wide}z`;
    }
    return `<path d="${out}" fill="${colour}"/>`;
  };
  const dot = (p: XZ, r: number, style: string) => `<circle cx="${px(p[0])}" cy="${px(p[1])}" r="${px(r)}" ${style}/>`;
  const { at: me } = room.player();
  const top = f.z0 * 100 - 50;
  const words = [`${s.area.state}: ${s.area.areaSqM} m2, ${s.area.widthM} m wide`,
    s.area.reasons.map((r) => `${r.reason} ${r.current} of ${r.required}`).join(', ') || `${s.enemies.length} monsters, ${s.budget.items} loot + ${s.items.length - s.budget.items} spare`];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${px(f.x0)} ${top.toFixed(1)} ${px(f.w * f.cell)} ${(f.h * f.cell * 100 + 50).toFixed(1)}" font-family="sans-serif">` +
    `<rect x="${px(f.x0)}" y="${top.toFixed(1)}" width="100%" height="100%" fill="#14161b"/>` +
    words.map((w, n) => `<text x="${px(f.x0 + 0.1)}" y="${(top + 18 + n * 17).toFixed(1)}" font-size="13" fill="#fff">${w}</text>`).join('') +
    region(0, '#3a4252') + region(cfg.wallMarginMeters, '#4f6d8f') +
    room.obstacles().map((o) => `<polygon points="${o.map(([x, z]) => `${px(x)},${px(z)}`).join(' ')}" fill="#8a4b2d"/>`).join('') +
    room.walls().map(({ a, b }) => `<line x1="${px(a[0])}" y1="${px(a[1])}" x2="${px(b[0])}" y2="${px(b[1])}" stroke="#e8e4d8" stroke-width="5"/>`).join('') +
    room.openings().map((o) => dot(o.at, o.width / 2, 'fill="none" stroke="#7fd0ff" stroke-width="2"').replace('circle', 'circle data-kind="opening"')).join('') +
    dot(me, cfg.playerSafeRadiusEnemy, 'fill="none" stroke="#ff5a4f" stroke-dasharray="8 6" stroke-width="2"') + dot(me, 0.12, 'fill="#fff"') +
    s.items.map((i, n) => dot(i.at, 0.13, `fill="${n < s.budget.items ? '#ffc94a' : '#7d6a35'}"`)).join('') +
    s.enemies.map((e) => dot(e.at, cfg.enemyDiameterMeters / 2, 'fill="#ff5a4f" fill-opacity=".85"')).join('') + '</svg>';
}

// ------------------------------------------------------------------ multi-room whole-house provider

export interface HouseLikeForSpace {
  bounds: { min: [number, number, number]; max: [number, number, number] };
  ceilingHeightMeters: number;
  rooms: Array<{ id: number; polygon: XZ[]; areaSqM: number }>;
  walls: Array<{ a: XZ; b: XZ; openings: Array<{ kind: string; offsetAlong: number; width: number }> }>;
  portals: Array<{ center: XZ; width: number }>;
  furniture: Array<{ polygon: XZ[] }>;
}

const HOUSE_PAST = 2.0;

/**
 * Multi-room counterpart to `scannedRoom`: treats every room polygon, seen floor patch,
 * and portal threshold across the whole house as connected navigable floor (no z < 0 clamp).
 */
export function scannedHouse(path: XZ[], seen: ScannedSpace, plan: HouseLikeForSpace): RoomGeometryProvider {
  const safePath = path.length ? path : [[0, 0] as XZ];
  const last = safePath[safePath.length - 1]!;
  const before = safePath[safePath.length - 2] ?? [last[0], last[1] + 1];
  const openings: Opening[] = [];
  for (const w of plan.walls) {
    const len = dist(w.a, w.b);
    if (len < 1e-4) continue;
    const ux = (w.b[0] - w.a[0]) / len;
    const uz = (w.b[1] - w.a[1]) / len;
    for (const op of w.openings) {
      openings.push({ at: [w.a[0] + ux * op.offsetAlong, w.a[1] + uz * op.offsetAlong], width: op.width });
    }
  }
  const allInside: XZ[] = [...safePath, ...plan.portals.map((p) => p.center)];
  return {
    isFloor: (p) => {
      if (plan.portals.some((portal) => dist(p, portal.center) <= Math.max(0.55, portal.width * 0.6))) return true;
      if (plan.rooms.some((r) => inPolygon(p, r.polygon))) return true;
      let near = Infinity;
      for (const q of safePath) near = Math.min(near, dist(p, q));
      return near <= BODY || (near <= HOUSE_PAST && seen.floors.some((f) => inPolygon(p, f)));
    },
    bounds: () => ({
      min: [plan.bounds.min[0] - 0.5, plan.bounds.min[2] - 0.5],
      max: [plan.bounds.max[0] + 0.5, plan.bounds.max[2] + 0.5],
    }),
    obstacles: () => (plan.furniture.length ? plan.furniture.map((f) => f.polygon) : seen.tables),
    walls: () => plan.walls.map((w) => ({ a: w.a, b: w.b })),
    openings: () => openings,
    inside: () => allInside,
    keepClear: () => [[0, 0], ...plan.portals.map((p) => p.center)],
    player: () => ({ at: last, forward: [last[0] - before[0], last[1] - before[1]] }),
    ceilingMeters: () => seen.ceiling ?? plan.ceilingHeightMeters ?? null,
  };
}

function computeOccupancy(
  enemies: readonly Spot[],
  items: readonly Spot[],
  areaSqM: number,
  cfg: SpatialConfig,
): number {
  const disc = Math.PI * (cfg.enemyDiameterMeters / 2) ** 2;
  const enemyArea = enemies.reduce((sum, e) => sum + (e.on === 'edge' ? disc / 2 : disc), 0);
  const itemArea = items.filter((s) => s.on === 'floor').length * cfg.itemDiameterMeters * 0.3;
  return (enemyArea + itemArea) / Math.max(0.01, areaSqM);
}

/**
 * Distributes enemies and items across a whole multi-room house, ensuring each navigable
 * room with area >= 2.5 m^2 receives balanced spot coverage when floor geometry allows.
 */
export function distributeAcrossHouse(
  plan: HouseLikeForSpace,
  path: XZ[],
  seen: ScannedSpace,
  options: { seed?: number; compact?: boolean; cfg?: SpatialConfig } = {},
): Space {
  const provider = scannedHouse(path, seen, plan);
  const space = distribute(provider, options);
  if (space.area.state === 'INSUFFICIENT_SPACE' || plan.rooms.length <= 1) return space;

  // Check if any navigable room >= 2.5 m^2 lacks an enemy spot and add one ONLY if it satisfies
  // every original safety, separation, item, and occupancy rule. Otherwise leave the room empty.
  const cfg = options.cfg ?? SPATIAL_CONFIG;
  const f = space.area.floor;
  const player = provider.player().at;
  const clear = provider.keepClear();
  const minEnemySep = Math.max(cfg.enemyDiameterMeters * 1.4, space.separation.enemy);
  const rand = dice((options.seed ?? 1) ^ 0x51f1);
  const itemClear = (p: XZ) =>
    space.items.slice(0, space.budget.items).every((s) =>
      dist(s.at, p) >= (s.on === 'wall' ? cfg.enemyDiameterMeters : Math.max(cfg.enemyDiameterMeters, cfg.minSeparationEnemyItem)),
    );
  const occupancyWith = (nextEnemies: readonly Spot[]) =>
    computeOccupancy(nextEnemies, space.items, space.area.areaSqM, cfg);

  for (const room of plan.rooms) {
    if (room.areaSqM < 2.5) continue;
    const probeEnemy: Spot = { at: [0, 0], inward: [0, 0], on: 'floor', height: 0 };
    if (occupancyWith([...space.enemies, probeEnemy]) > cfg.maxOccupancyRatio) break;
    const hasEnemy = space.enemies.some((e) => inPolygon(e.at, room.polygon));
    if (hasEnemy) continue;
    const candidates: XZ[] = [];
    for (let j = 1; j < f.h - 1; j++) {
      for (let i = 1; i < f.w - 1; i++) {
        if (!f.free[j * f.w + i]) continue;
        const p = centre(f, i, j);
        if (
          inPolygon(p, room.polygon) &&
          f.edge[j * f.w + i]! >= cfg.wallMarginMeters &&
          dist(p, player) >= cfg.playerSafeRadiusEnemy &&
          clear.every((c) => dist(c, p) >= cfg.playerSafeRadiusItem) &&
          space.enemies.every((e) => dist(e.at, p) >= minEnemySep) &&
          itemClear(p) &&
          plan.portals.every((pt) => dist(pt.center, p) >= 0.7)
        ) {
          candidates.push(p);
        }
      }
    }
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(rand() * candidates.length)]!;
      const candidateEnemy: Spot = { at: pick, inward: slope(f, pick), on: 'floor', height: 0 };
      if (occupancyWith([...space.enemies, candidateEnemy]) <= cfg.maxOccupancyRatio) {
        space.enemies.push(candidateEnemy);
      }
    }
  }
  space.budget.enemies = Math.min(space.enemies.length, Math.max(cfg.maxEnemies, plan.rooms.length * 2));
  space.occupancy = round(occupancyWith(space.enemies.slice(0, space.budget.enemies)));
  return space;
}
