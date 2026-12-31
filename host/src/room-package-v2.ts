import { createHash } from 'node:crypto';
import { z } from 'zod';

export const ROOM_PACKAGE_V2_SCHEMA_VERSION = 'haunt-room-package/2.0' as const;
export const ROOM_PACKAGE_V2_VERSION = '2.0' as const;
export const ROOM_PACKAGE_V2_COORDINATE_SYSTEM = 'right-handed; +X right; +Y up; -Z forward' as const;
export const ROOM_PACKAGE_V2_MATRIX_CONVENTION = 'row-major nested 4x4; column vectors; left multiplication' as const;

export const COMMERCIAL_RECON_BACKENDS = [
  'mapanything-apache',
  'arcore-tracked-scan',
  'sandbox-synthetic',
  'manual',
] as const;

export const LANDMARK_KINDS = [
  'door',
  'corner',
  'light_fixture',
  'window',
  'mirror',
  'surface',
  'vent',
  'custom',
] as const;

export const LANDMARK_SOURCES = [
  'detected',
  'host_placed',
  'migrated_anchor',
  'sandbox_fixture',
] as const;

export const NODE_BINDING_ROLES = [
  'spawn',
  'tribute_door',
  'exit_door',
  'offering_spot',
  'patrol',
  'cover',
  'hazard',
  'forbidden',
] as const;

export const NODE_BINDING_SOURCES = [
  'auto_landmark',
  'host_placed',
  'sandbox_fixture',
] as const;

export const RELOCALIZATION_METHODS = [
  'xfeat-lightglue-pnp',
  'aliked-lightglue-pnp',
  'opencv-sift-pnp',
  'arcore-tracked-scan',
  'simulated',
] as const;

export const TRACKING_READINESS = [
  'unqualified',
  'simulated',
  'pc_verified',
  'physical_qualified',
] as const;

export const PHYSICS_READINESS = [
  'unqualified',
  'simulated',
  'mesh_verified',
] as const;

const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);

const finiteNumber = z.number().finite();
const vec3Schema = z.tuple([finiteNumber, finiteNumber, finiteNumber]);
const quatSchema = z.tuple([finiteNumber, finiteNumber, finiteNumber, finiteNumber]);
const matrixRowSchema = z.tuple([finiteNumber, finiteNumber, finiteNumber, finiteNumber]);
const matrix4x4Schema = z.tuple([matrixRowSchema, matrixRowSchema, matrixRowSchema, matrixRowSchema]);
const hex64Schema = z.string().regex(/^[0-9a-f]{64}$/);
const safeIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/)
  .refine((id) => !FORBIDDEN_IDS.has(id), 'Reserved identifier is not allowed');

export function isSafeRelativePosixPath(value: string): boolean {
  if (!value || value.length > 240) return false;
  if (value.startsWith('/') || value.includes('\\') || /^[A-Za-z]:/.test(value)) return false;
  if (!/^[A-Za-z0-9._/-]+$/.test(value)) return false;
  const segments = value.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '..' && seg !== '.');
}

const aabbSchema = z
  .object({
    min: vec3Schema,
    max: vec3Schema,
  })
  .strict();

export const RoomAssetRefV2Schema = z
  .object({
    path: z.string().min(1).max(240).refine(isSafeRelativePosixPath, 'Asset path must be a safe relative POSIX path'),
    sha256: hex64Schema,
    bytes: z.number().int().min(1),
  })
  .strict();

export const RoomLandmarkV2Schema = z
  .object({
    id: safeIdSchema,
    kind: z.enum(LANDMARK_KINDS),
    label: z.string().min(1).max(80),
    position: vec3Schema,
    rotation: quatSchema,
    normal: vec3Schema.nullable(),
    bounds: aabbSchema.nullable(),
    confidence: finiteNumber.min(0).max(1),
    source: z.enum(LANDMARK_SOURCES),
    excludeFromLocalization: z.boolean(),
  })
  .strict();

export const RoomNodeBindingV2Schema = z
  .object({
    nodeId: safeIdSchema,
    landmarkId: safeIdSchema.nullable(),
    position: vec3Schema,
    enterRadiusMeters: finiteNumber.min(0.25).max(10),
    exitHysteresisMeters: finiteNumber.min(0.05).max(5),
    forbidden: z.boolean(),
    role: z.enum(NODE_BINDING_ROLES).nullable(),
    source: z.enum(NODE_BINDING_SOURCES),
  })
  .strict();

export const RoomPackageV2Schema = z
  .object({
    schemaVersion: z.literal(ROOM_PACKAGE_V2_SCHEMA_VERSION),
    version: z.literal(ROOM_PACKAGE_V2_VERSION),
    roomId: z.string().min(1).max(100),
    frameId: hex64Schema,
    mapRevision: z.number().int().min(0).safe(),
    jobId: z.string().min(1).max(100).nullable(),
    setId: z.string().min(1).max(100).nullable(),
    reconstructionBackend: z.enum(COMMERCIAL_RECON_BACKENDS),
    units: z.literal('meters'),
    metersPerUnit: z.literal(1),
    scaleConfidence: finiteNumber.min(0).max(1).nullable(),
    coordinateSystem: z.literal(ROOM_PACKAGE_V2_COORDINATE_SYSTEM),
    up: z.tuple([z.literal(0), z.literal(1), z.literal(0)]),
    matrixConvention: z.literal(ROOM_PACKAGE_V2_MATRIX_CONVENTION),
    reconstructionToRoom: matrix4x4Schema,
    roomToReconstruction: matrix4x4Schema,
    roomToARWorld: z.null(),
    bounds: aabbSchema,
    actorClearanceMeters: finiteNumber.min(0.1).max(2.0),
    assets: z
      .object({
        visual: RoomAssetRefV2Schema.nullable(),
        collision: RoomAssetRefV2Schema.nullable(),
        occlusion: RoomAssetRefV2Schema.nullable(),
        cameras: RoomAssetRefV2Schema.nullable(),
        frames: RoomAssetRefV2Schema.nullable(),
        localizationIndex: RoomAssetRefV2Schema.nullable(),
      })
      .strict(),
    landmarks: z.array(RoomLandmarkV2Schema).max(128),
    nodeBindings: z.array(RoomNodeBindingV2Schema).max(64),
    tracking: z
      .object({
        relocalizationMethod: z.enum(RELOCALIZATION_METHODS).nullable(),
        readiness: z.enum(TRACKING_READINESS),
        physicalPhoneQualified: z.boolean(),
      })
      .strict(),
    physicsReadiness: z.enum(PHYSICS_READINESS),
    sourceClips: z.array(
      z
        .object({
          clipId: z.string().min(1).max(100),
          sha256: hex64Schema,
          bytes: z.number().int().min(1),
        })
        .strict(),
    ),
    provenance: z
      .object({
        migratedFromVersion: z.enum(['1.0', 'anchor-schema', 'haunt-metric-sandbox/1']).optional(),
        sourceScaleMetersPerUnit: finiteNumber.positive().nullable().optional(),
        notes: z.string().max(500).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type RoomAssetRefV2 = z.infer<typeof RoomAssetRefV2Schema>;
export type RoomLandmarkV2 = z.infer<typeof RoomLandmarkV2Schema>;
export type RoomNodeBindingV2 = z.infer<typeof RoomNodeBindingV2Schema>;
export type RoomPackageV2 = z.infer<typeof RoomPackageV2Schema>;
export type Matrix4x4 = [[number, number, number, number], [number, number, number, number], [number, number, number, number], [number, number, number, number]];

export function identity4x4(): Matrix4x4 {
  return [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
}

function det3x3(m: number[][]): number {
  const r0 = m[0]!;
  const r1 = m[1]!;
  const r2 = m[2]!;
  return (
    r0[0]! * (r1[1]! * r2[2]! - r1[2]! * r2[1]!) -
    r0[1]! * (r1[0]! * r2[2]! - r1[2]! * r2[0]!) +
    r0[2]! * (r1[0]! * r2[1]! - r1[1]! * r2[0]!)
  );
}

export function isStrictRigidMatrix4x4(matrix: number[][], tol = 1e-4): boolean {
  if (!Array.isArray(matrix) || matrix.length !== 4) return false;
  for (let r = 0; r < 4; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length !== 4) return false;
    for (let c = 0; c < 4; c += 1) {
      const value = row[c];
      if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    }
  }
  const bottom = matrix[3]!;
  if (
    Math.abs(bottom[0]!) > tol ||
    Math.abs(bottom[1]!) > tol ||
    Math.abs(bottom[2]!) > tol ||
    Math.abs(bottom[3]! - 1) > tol
  ) {
    return false;
  }
  // Check R^T R == I
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      let sum = 0;
      for (let k = 0; k < 3; k += 1) {
        sum += matrix[k]![i]! * matrix[k]![j]!;
      }
      const target = i === j ? 1 : 0;
      if (Math.abs(sum - target) > tol) return false;
    }
  }
  // Check det(R) == +1 (rejects reflections det = -1 and scale != 1)
  return Math.abs(det3x3(matrix) - 1) <= tol;
}

export function multiply4x4(a: number[][], b: number[][]): Matrix4x4 {
  const out: number[][] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += a[r]![k]! * b[k]![c]!;
      }
      out[r]![c] = sum;
    }
  }
  return out as Matrix4x4;
}

export function invertRigid4x4(matrix: number[][]): Matrix4x4 {
  if (!isStrictRigidMatrix4x4(matrix)) {
    throw new Error('Cannot invert non-rigid matrix: expected orthonormal rotation with det(R)=+1');
  }
  const r0 = matrix[0]!;
  const r1 = matrix[1]!;
  const r2 = matrix[2]!;
  const tx = r0[3]!;
  const ty = r1[3]!;
  const tz = r2[3]!;
  const inv: Matrix4x4 = [
    [r0[0]!, r1[0]!, r2[0]!, -(r0[0]! * tx + r1[0]! * ty + r2[0]! * tz)],
    [r0[1]!, r1[1]!, r2[1]!, -(r0[1]! * tx + r1[1]! * ty + r2[1]! * tz)],
    [r0[2]!, r1[2]!, r2[2]!, -(r0[2]! * tx + r1[2]! * ty + r2[2]! * tz)],
    [0, 0, 0, 1],
  ];
  return inv;
}

function pointInBounds(p: readonly [number, number, number], bounds: { min: readonly [number, number, number]; max: readonly [number, number, number] }): boolean {
  return (
    p[0] >= bounds.min[0] &&
    p[0] <= bounds.max[0] &&
    p[1] >= bounds.min[1] &&
    p[1] <= bounds.max[1] &&
    p[2] >= bounds.min[2] &&
    p[2] <= bounds.max[2]
  );
}

function assertIdentityApprox(a: number[][], b: number[][], tol = 1e-5): void {
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const target = r === c ? 1 : 0;
      if (Math.abs(a[r]![c]! - target) > tol) {
        throw new Error('roomToReconstruction must be the strict inverse of reconstructionToRoom');
      }
    }
  }
}

export function validateRoomPackageV2(input: unknown): RoomPackageV2 {
  const pkg = RoomPackageV2Schema.parse(input);

  if (!isStrictRigidMatrix4x4(pkg.reconstructionToRoom)) {
    throw new Error('reconstructionToRoom must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1)');
  }
  if (!isStrictRigidMatrix4x4(pkg.roomToReconstruction)) {
    throw new Error('roomToReconstruction must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1)');
  }
  assertIdentityApprox(multiply4x4(pkg.reconstructionToRoom, pkg.roomToReconstruction), identity4x4(), 1e-5);

  for (let i = 0; i < 3; i += 1) {
    const span = pkg.bounds.max[i]! - pkg.bounds.min[i]!;
    if (!(pkg.bounds.min[i]! < pkg.bounds.max[i]!) || span < 0.5 || span > 100.0) {
      throw new Error(`bounds axis ${i} must satisfy min < max with span in [0.5, 100.0] meters`);
    }
  }

  const landmarkIds = new Set<string>();
  for (const lm of pkg.landmarks) {
    if (landmarkIds.has(lm.id)) {
      throw new Error(`Duplicate landmark id: ${lm.id}`);
    }
    landmarkIds.add(lm.id);

    const qNorm = Math.hypot(lm.rotation[0], lm.rotation[1], lm.rotation[2], lm.rotation[3]);
    if (Math.abs(qNorm - 1) > 1e-3) {
      throw new Error(`Landmark ${lm.id} rotation must be a unit quaternion`);
    }
    if (lm.normal !== null) {
      const nNorm = Math.hypot(lm.normal[0], lm.normal[1], lm.normal[2]);
      if (Math.abs(nNorm - 1) > 1e-3) {
        throw new Error(`Landmark ${lm.id} normal must be a unit vector`);
      }
    }
    if (lm.bounds !== null) {
      for (let i = 0; i < 3; i += 1) {
        if (lm.bounds.min[i]! > lm.bounds.max[i]!) {
          throw new Error(`Landmark ${lm.id} bounds are inverted on axis ${i}`);
        }
      }
    }
    if (!pointInBounds(lm.position, pkg.bounds)) {
      throw new Error(`Landmark ${lm.id} position is outside room bounds`);
    }
  }

  const nodeIds = new Set<string>();
  for (const nb of pkg.nodeBindings) {
    if (nodeIds.has(nb.nodeId)) {
      throw new Error(`Duplicate nodeBinding nodeId: ${nb.nodeId}`);
    }
    nodeIds.add(nb.nodeId);
    if (nb.landmarkId !== null && !landmarkIds.has(nb.landmarkId)) {
      throw new Error(`nodeBinding ${nb.nodeId} references unknown landmarkId: ${nb.landmarkId}`);
    }
    if (!pointInBounds(nb.position, pkg.bounds)) {
      throw new Error(`nodeBinding ${nb.nodeId} position is outside room bounds`);
    }
  }

  return pkg;
}

export interface MigrateV1Options {
  frameId?: string;
  metersPerUnit?: number;
  bounds?: { min: [number, number, number]; max: [number, number, number] };
  landmarks?: RoomLandmarkV2[];
  nodeBindings?: RoomNodeBindingV2[];
  assetSizes?: Record<string, number>;
  notes?: string;
}

function normalizeV1Transform(raw: unknown, metersPerUnit?: number): { matrix: Matrix4x4; scaleUsed: number | null } {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every((row) => Array.isArray(row) && row.length === 4)) {
    throw new Error('v1 reconstructionToRoom must be a 4x4 matrix');
  }
  const m = raw as number[][];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (typeof m[r]![c] !== 'number' || !Number.isFinite(m[r]![c])) {
        throw new Error('v1 reconstructionToRoom must contain finite numbers');
      }
    }
  }
  const bottom = m[3]!;
  if (Math.abs(bottom[0]!) > 1e-6 || Math.abs(bottom[1]!) > 1e-6 || Math.abs(bottom[2]!) > 1e-6 || Math.abs(bottom[3]! - 1) > 1e-6) {
    throw new Error('v1 reconstructionToRoom must be an affine matrix');
  }
  const det = det3x3(m);
  if (!Number.isFinite(det) || det <= 0) {
    throw new Error('v1 reconstructionToRoom cannot be a reflection or singular matrix (det(R) must be > 0)');
  }
  const colNorms = [0, 1, 2].map((c) => Math.hypot(m[0]![c]!, m[1]![c]!, m[2]![c]!));
  const s = colNorms[0]!;
  if (s <= 1e-6 || colNorms.some((n) => Math.abs(n / s - 1) > 1e-4)) {
    throw new Error('v1 reconstructionToRoom upper 3x3 must be a uniform positive similarity/rotation');
  }
  // Check column orthogonality
  for (let i = 0; i < 3; i += 1) {
    for (let j = i + 1; j < 3; j += 1) {
      const dot = m[0]![i]! * m[0]![j]! + m[1]![i]! * m[1]![j]! + m[2]![i]! * m[2]![j]!;
      if (Math.abs(dot) / (s * s) > 1e-4) {
        throw new Error('v1 reconstructionToRoom upper 3x3 columns must be orthogonal');
      }
    }
  }
  if (metersPerUnit !== undefined && (!Number.isFinite(metersPerUnit) || metersPerUnit <= 0)) {
    throw new Error('metersPerUnit must be a positive finite number');
  }
  const isUnit = Math.abs(s - 1) <= 1e-4;
  if (!isUnit && metersPerUnit === undefined) {
    throw new Error('v1 reconstructionToRoom has non-unit scale; pass options.metersPerUnit to migrate to rigid meters');
  }
  const tScale = metersPerUnit ?? 1;
  const rigid: Matrix4x4 = [
    [m[0]![0]! / s, m[0]![1]! / s, m[0]![2]! / s, m[0]![3]! * tScale],
    [m[1]![0]! / s, m[1]![1]! / s, m[1]![2]! / s, m[1]![3]! * tScale],
    [m[2]![0]! / s, m[2]![1]! / s, m[2]![2]! / s, m[2]![3]! * tScale],
    [0, 0, 0, 1],
  ];
  return { matrix: rigid, scaleUsed: metersPerUnit ?? (isUnit ? 1 : null) };
}

export function migrateRoomPackageV1ToV2(v1: Record<string, unknown>, options: MigrateV1Options = {}): RoomPackageV2 {
  if (!v1 || typeof v1 !== 'object') {
    throw new Error('v1 room package must be an object');
  }
  if (v1.version !== '1.0') {
    throw new Error(`Expected v1.0 room package, received version=${String(v1.version)}`);
  }
  const backend = v1.reconstructionBackend;
  if (typeof backend !== 'string' || !(COMMERCIAL_RECON_BACKENDS as readonly string[]).includes(backend)) {
    throw new Error(`Rejected non-commercial or unsupported reconstruction backend: ${String(backend)}`);
  }
  const roomId = typeof v1.roomId === 'string' && v1.roomId.trim() ? v1.roomId.trim() : '';
  if (!roomId) {
    throw new Error('v1 room package requires non-empty roomId');
  }
  const revision = v1.revision;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 1) {
    throw new Error('v1 room package revision must be a positive integer');
  }

  const { matrix: reconstructionToRoom, scaleUsed } = normalizeV1Transform(v1.reconstructionToRoom, options.metersPerUnit);
  const roomToReconstruction = invertRigid4x4(reconstructionToRoom);

  const rawChecksums = (v1.assetChecksums && typeof v1.assetChecksums === 'object' ? v1.assetChecksums : {}) as Record<string, unknown>;
  const frameId =
    options.frameId ??
    createHash('sha256')
      .update(JSON.stringify({ roomId, revision, assetChecksums: rawChecksums }))
      .digest('hex');

  const rawAssets = (v1.assets && typeof v1.assets === 'object' ? v1.assets : {}) as Record<string, unknown>;
  const toAssetRef = (relPath: unknown): RoomAssetRefV2 | null => {
    if (relPath === null || relPath === undefined) return null;
    if (typeof relPath !== 'string' || !isSafeRelativePosixPath(relPath)) {
      throw new Error(`Unsafe v1 asset path: ${String(relPath)}`);
    }
    const sha = rawChecksums[relPath];
    if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) {
      throw new Error(`Missing or invalid sha256 checksum for asset: ${relPath}`);
    }
    const size = options.assetSizes?.[relPath];
    const bytes = typeof size === 'number' && Number.isInteger(size) && size >= 1 ? size : 1;
    return { path: relPath, sha256: sha, bytes };
  };

  const sourceClips = Array.isArray(v1.sourceClips)
    ? v1.sourceClips.map((clip: any) => ({
        clipId: String(clip.clipId),
        sha256: String(clip.sha256),
        bytes: Number(clip.bytes),
      }))
    : [];

  const bounds = options.bounds ?? { min: [-10, -2, -10], max: [10, 6, 10] };

  const pkg: RoomPackageV2 = {
    schemaVersion: ROOM_PACKAGE_V2_SCHEMA_VERSION,
    version: ROOM_PACKAGE_V2_VERSION,
    roomId,
    frameId,
    mapRevision: revision,
    jobId: typeof v1.jobId === 'string' && v1.jobId.trim() ? v1.jobId : null,
    setId: typeof v1.setId === 'string' && v1.setId.trim() ? v1.setId : null,
    reconstructionBackend: backend as RoomPackageV2['reconstructionBackend'],
    units: 'meters',
    metersPerUnit: 1,
    scaleConfidence: typeof v1.scaleConfidence === 'number' && Number.isFinite(v1.scaleConfidence) ? v1.scaleConfidence : null,
    coordinateSystem: ROOM_PACKAGE_V2_COORDINATE_SYSTEM,
    up: [0, 1, 0],
    matrixConvention: ROOM_PACKAGE_V2_MATRIX_CONVENTION,
    reconstructionToRoom,
    roomToReconstruction,
    roomToARWorld: null,
    bounds,
    actorClearanceMeters: 0.3,
    assets: {
      visual: toAssetRef(rawAssets.visual),
      collision: toAssetRef(rawAssets.collision),
      occlusion: toAssetRef(rawAssets.occlusion),
      cameras: toAssetRef(rawAssets.cameras),
      frames: toAssetRef(rawAssets.frames),
      localizationIndex: toAssetRef(rawAssets.localizationIndex),
    },
    landmarks: options.landmarks ?? [],
    nodeBindings: options.nodeBindings ?? [],
    tracking: {
      relocalizationMethod: null,
      readiness: 'unqualified',
      physicalPhoneQualified: false,
    },
    physicsReadiness: 'unqualified',
    sourceClips,
    provenance: {
      migratedFromVersion: '1.0',
      sourceScaleMetersPerUnit: options.metersPerUnit ?? scaleUsed,
      ...(options.notes ? { notes: options.notes } : {}),
    },
  };

  return validateRoomPackageV2(pkg);
}

function classifySandboxNode(nodeId: string, forbidden: boolean): {
  kind: RoomLandmarkV2['kind'];
  role: RoomNodeBindingV2['role'];
} {
  if (forbidden) return { kind: 'custom', role: 'forbidden' };
  if (nodeId === 'tribute-door') return { kind: 'door', role: 'tribute_door' };
  if (nodeId === 'hall') return { kind: 'door', role: 'spawn' };
  if (nodeId === 'corner-a' || nodeId === 'corner-b') return { kind: 'corner', role: 'offering_spot' };
  if (nodeId === 'mouth') return { kind: 'custom', role: 'patrol' };
  return { kind: 'surface', role: 'patrol' };
}

export function roomPackageV2FromSandboxLayout(layout: any): RoomPackageV2 {
  if (!layout || typeof layout !== 'object' || typeof layout.roomId !== 'string') {
    throw new Error('Invalid sandbox layout object');
  }
  const graphNodes: Array<{ id: string; label?: string; forbidden?: boolean }> = Array.isArray(layout.graph?.nodes)
    ? layout.graph.nodes
    : [];
  const anchors: Array<{ id: string; label?: string; position: [number, number, number] }> = Array.isArray(layout.anchors)
    ? layout.anchors
    : [];
  const placements: Record<string, string> = layout.placements && typeof layout.placements === 'object' ? layout.placements : {};
  const anchorById = new Map(anchors.map((a) => [a.id, a]));
  const nodeById = new Map(graphNodes.map((n) => [n.id, n]));

  const landmarks: RoomLandmarkV2[] = anchors.map((anchor) => {
    const node = nodeById.get(anchor.id);
    const { kind } = classifySandboxNode(anchor.id, Boolean(node?.forbidden));
    return {
      id: anchor.id,
      kind,
      label: (anchor.label || node?.label || anchor.id).slice(0, 80),
      position: [anchor.position[0], anchor.position[1], anchor.position[2]],
      rotation: [0, 0, 0, 1],
      normal: [0, 1, 0],
      bounds: null,
      confidence: 1,
      source: 'sandbox_fixture',
      excludeFromLocalization: kind === 'mirror',
    };
  });

  const nodeBindings: RoomNodeBindingV2[] = graphNodes.map((node) => {
    const anchorId = placements[node.id] ?? node.id;
    const anchor = anchorById.get(anchorId);
    if (!anchor) {
      throw new Error(`Sandbox layout ${layout.roomId} missing anchor ${anchorId} for node ${node.id}`);
    }
    const { role } = classifySandboxNode(node.id, Boolean(node.forbidden));
    return {
      nodeId: node.id,
      landmarkId: anchor.id,
      position: [anchor.position[0], anchor.position[1], anchor.position[2]],
      enterRadiusMeters: 1.5,
      exitHysteresisMeters: 0.4,
      forbidden: Boolean(node.forbidden),
      role,
      source: 'sandbox_fixture',
    };
  });

  const pkg: RoomPackageV2 = {
    schemaVersion: ROOM_PACKAGE_V2_SCHEMA_VERSION,
    version: ROOM_PACKAGE_V2_VERSION,
    roomId: layout.roomId,
    frameId: layout.frameId,
    mapRevision: Number.isSafeInteger(layout.revision) ? layout.revision : 0,
    jobId: null,
    setId: null,
    reconstructionBackend: 'sandbox-synthetic',
    units: 'meters',
    metersPerUnit: 1,
    scaleConfidence: 1,
    coordinateSystem: ROOM_PACKAGE_V2_COORDINATE_SYSTEM,
    up: [0, 1, 0],
    matrixConvention: ROOM_PACKAGE_V2_MATRIX_CONVENTION,
    reconstructionToRoom: identity4x4(),
    roomToReconstruction: identity4x4(),
    roomToARWorld: null,
    bounds: {
      min: [layout.bounds.min[0], layout.bounds.min[1], layout.bounds.min[2]],
      max: [layout.bounds.max[0], layout.bounds.max[1], layout.bounds.max[2]],
    },
    actorClearanceMeters: typeof layout.actorClearanceMeters === 'number' ? layout.actorClearanceMeters : 0.3,
    assets: {
      visual: null,
      collision: null,
      occlusion: null,
      cameras: null,
      frames: null,
      localizationIndex: null,
    },
    landmarks,
    nodeBindings,
    tracking: {
      relocalizationMethod: 'simulated',
      readiness: 'simulated',
      physicalPhoneQualified: false,
    },
    physicsReadiness: 'simulated',
    sourceClips: [],
    provenance: {
      migratedFromVersion: 'haunt-metric-sandbox/1',
      sourceScaleMetersPerUnit: 1,
    },
  };

  return validateRoomPackageV2(pkg);
}

/**
 * A room walked with one phone, no PC reconstruction. Origin = the doorway spot where every phone taps START, looking into the room
 * (-Z), floor at y 0. The seven playable places of the sandbox sit where the player really walked, as near as they can to a 3 x 3 grid
 * over that floor: a place somebody stood on is never inside or behind a wall. Phones that send no path get the grid, drawn in from
 * the edge. The forbidden ones go behind the walls so nobody is warned off floor they really have.
 */
export function roomPackageV2FromScan(layout: any, scan: { min: [number, number]; max: [number, number]; path?: [number, number][] }, frameId: string, mapRevision: number, roomy?: (p: Spot) => boolean, allowAllZ = false): RoomPackageV2 {
  const pkg = roomPackageV2FromSandboxLayout(layout);
  const [x0, x1] = atLeast(scan.min[0], scan.max[0]);
  const [z0, z1] = atLeast(scan.min[1], scan.max[1]);
  const open = pkg.nodeBindings.filter((n) => !n.forbidden);
  const axis = (i: 0 | 2) => {
    const v = open.map((n) => n.position[i]);
    const lo = Math.min(...v);
    return (n: { position: readonly number[] }) => (n.position[i]! - lo) / (Math.max(...v) - lo);
  };
  const across = axis(0);
  const deep = axis(2);
  const grid = open.map((n): Spot => [across(n), deep(n)]);
  // Best on floor with air around it: not in a passage, not against the furniture.
  const places = (roomy && placesOnWalk(grid, (scan.path ?? []).filter(roomy), allowAllZ)) ?? placesOnWalk(grid, scan.path ?? [], allowAllZ) ?? placesInBox(grid, x0, x1, z0, z1);
  const spacing = closest(places);
  const beyond = 1.6;
  const at = new Map<string, [number, number, number]>();
  for (const n of pkg.nodeBindings) {
    const u = across(n);
    const v = deep(n);
    const place = places[open.indexOf(n)];
    if (place) at.set(n.landmarkId!, [place[0], 0, place[1]]);
    else if (u > 1) at.set(n.landmarkId!, [x1 + beyond, 0, z1 - v * (z1 - z0)]);
    else at.set(n.landmarkId!, [x0 + u * (x1 - x0), 0, z0 - beyond * Math.max(1, v)]);
  }
  return validateRoomPackageV2({
    ...pkg,
    frameId,
    mapRevision,
    reconstructionBackend: 'arcore-tracked-scan',
    scaleConfidence: null,
    bounds: { min: [x0 - 3, -1, z0 - 3], max: [x1 + 3, 3, z1 + 3] },
    landmarks: pkg.landmarks.map((l) => ({ ...l, position: at.get(l.id)!, source: 'host_placed' as const })),
    nodeBindings: pkg.nodeBindings.map((n) => ({
      ...n,
      position: at.get(n.landmarkId!)!,
      source: 'host_placed' as const,
      ...(n.forbidden ? { enterRadiusMeters: 1, exitHysteresisMeters: 0.4 }
        : { enterRadiusMeters: Math.min(1.5, spacing * 0.6), exitHysteresisMeters: Math.min(0.4, spacing * 0.1) }),
    })),
    tracking: { relocalizationMethod: 'arcore-tracked-scan', readiness: 'unqualified', physicalPhoneQualified: false },
    physicsReadiness: 'unqualified',
    provenance: { notes: 'Walked with one phone; other phones line up at the same doorway.' },
  });
}

type Spot = [number, number];

function closest(spots: Spot[]): number {
  let least = Infinity;
  spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => { least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
  return least;
}

/** The scan reaches an arm's length past the walker, so its edge can be in or behind a wall. At least 1 m a side stays. */
function placesInBox(grid: Spot[], x0: number, x1: number, z0: number, z1: number): Spot[] {
  const dx = Math.min(0.6, (x1 - x0 - 1) / 2);
  const dz = Math.min(0.6, (z1 - z0 - 1) / 2);
  return grid.map(([u, v]) => [x0 + dx + u * (x1 - x0 - 2 * dx), z1 - dz - v * (z1 - z0 - 2 * dz)]);
}

/** Every place on a point of the walk, clear of the doorway, or null when the walk was too short to tell seven places apart. */
function placesOnWalk(grid: Spot[], path: Spot[], allowAllZ = false): Spot[] | null {
  const floor = allowAllZ ? path.filter(([x, z]) => Math.hypot(x, z) >= 0.35) : path.filter(([, z]) => z <= -0.35);
  if (floor.length < grid.length) return null;
  const x0 = Math.min(...floor.map((p) => p[0]));
  const x1 = Math.max(...floor.map((p) => p[0]));
  const z0 = Math.min(...floor.map((p) => p[1]));
  const z1 = Math.max(...floor.map((p) => p[1]));
  const wanted = grid.map(([u, v]): Spot => [x0 + u * (x1 - x0), z1 - v * (z1 - z0)]);
  // ponytail: greedy, outer places first; a real assignment solver only if odd rooms come out badly.
  const order = grid.map((_, i) => i).sort((a, b) => Math.hypot(grid[b]![0] - 0.5, grid[b]![1] - 0.5) - Math.hypot(grid[a]![0] - 0.5, grid[a]![1] - 0.5));
  for (let gap = 1.2; gap >= 0.5; gap *= 0.9) {
    const taken: Spot[] = [];
    const out: Spot[] = [];
    for (const i of order) {
      const [wx, wz] = wanted[i]!;
      const best = floor.filter((p) => taken.every((t) => Math.hypot(p[0] - t[0], p[1] - t[1]) >= gap))
        .sort((a, b) => Math.hypot(a[0] - wx, a[1] - wz) - Math.hypot(b[0] - wx, b[1] - wz))[0];
      if (!best) break;
      taken.push(best);
      out[i] = best;
    }
    if (taken.length === grid.length) return out;
  }
  return null;
}

/** A floor nobody can move on helps nobody: at least 1.6 m a side, grown around its middle. */
function atLeast(lo: number, hi: number): [number, number] {
  const short = Math.max(0, 1.6 - (hi - lo)) / 2;
  return [lo - short, hi + short];
}

const VALID_ANCHOR_KINDS = new Set<string>(LANDMARK_KINDS);

export function landmarksFromAnchorMap(anchorMap: { anchors: Array<any> }): RoomLandmarkV2[] {
  if (!anchorMap || !Array.isArray(anchorMap.anchors)) {
    throw new Error('anchorMap.anchors must be an array');
  }
  return anchorMap.anchors.map((a) => {
    const kind = (typeof a.type === 'string' && VALID_ANCHOR_KINDS.has(a.type) ? a.type : 'custom') as RoomLandmarkV2['kind'];
    const rawId = String(a.id ?? '');
    const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'anchor';
    const q = a.rotation ?? { x: 0, y: 0, z: 0, w: 1 };
    const qNorm = Math.hypot(q.x, q.y, q.z, q.w) || 1;
    const p = a.position ?? { x: 0, y: 0, z: 0 };
    return RoomLandmarkV2Schema.parse({
      id,
      kind,
      label: String(a.name ?? kind).slice(0, 80) || kind,
      position: [Number(p.x), Number(p.y), Number(p.z)],
      rotation: [Number(q.x) / qNorm, Number(q.y) / qNorm, Number(q.z) / qNorm, Number(q.w) / qNorm],
      normal: null,
      bounds: null,
      confidence: 1,
      source: 'migrated_anchor',
      excludeFromLocalization: kind === 'mirror',
    });
  });
}
