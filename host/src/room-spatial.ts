import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { roomFrameId, roomReconstructionToGlb } from './room-frame.js';
import { readRoomAnchors, type RoomAnchor } from './room-anchors.js';

function readJson(root: string, filename: string, limit = 512 * 1024): any {
  const file = path.join(root, filename);
  const realFile = fs.realpathSync(file);
  if (!realFile.startsWith(fs.realpathSync(root))) throw new Error('Invalid path');
  if (fs.statSync(realFile).size > limit) throw new Error('File too large');
  return JSON.parse(fs.readFileSync(realFile, 'utf8'));
}

interface SpatialData {
  version: 1;
  revision: number;
  frameId: string;
  calibration: SpatialCalibration | null;
  geolocation: SpatialGeolocation | null;
}

interface SpatialCalibration {
  pointA: [number, number, number];
  pointB: [number, number, number];
  distanceMeters: number;
  metersPerUnit: number;
}

interface SpatialGeolocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  altitudeMeters: number | null;
  capturedAt: string;
}

interface SpatialMapExport {
  version: 1;
  frameId: string;
  revision: number;
  editsRevision: number;
  units: 'meters' | 'reconstruction';
  scaleCalibrated: boolean;
  metersPerUnit: number | null;
  up: [number, number, number];
  geolocation: SpatialGeolocation | null;
  phoneAligned: false;
  coordinateSystem: 'right-handed reconstruction';
  northAligned: false;
  reconstructionToGlb: number[][];
  objects: SpatialMapObject[];
  anchors: RoomAnchor[];
  anchorsRevision: number;
}

interface SpatialMapObject {
  id: string;
  label: string;
  semanticLabel: string;
  position: [number, number, number];
  bounds: { min: [number, number, number]; max: [number, number, number] };
  rotation: [number, number, number, number];
  scale: [number, number, number];
  hidden: boolean;
  replacement: string | null;
}

interface RoomObject {
  id: string;
  label: string;
  ply: string;
  center: [number, number, number];
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

interface RoomManifest {
  version: 1;
  frameId?: string;
  representation?: string;
  reconstructionToGlb?: number[][];
  sourcePlySha256?: string;
  objects: RoomObject[];
  background: string | null;
  camera: {
    up: [number, number, number];
    forward: [number, number, number];
    pos: [number, number, number];
  };
  cameras: Array<{
    up: [number, number, number];
    forward: [number, number, number];
    pos: [number, number, number];
  }>;
  gaussianCount: number;
}

interface EditsData {
  version: 1;
  revision: number;
  objects: Record<string, {
    label?: string;
    hidden?: boolean;
    color?: string;
    position?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
    replacement?: string | null;
  }>;
}

const UP_VECTOR: [number, number, number] = [0, 1, 0];

function computeFrameId(root: string, manifest: RoomManifest): string {
  const frameId = roomFrameId(manifest);
  if (frameId) return frameId;
  if (manifest.representation === 'mesh') throw Object.assign(new Error('Room frame identity is invalid.'), {status: 409});
  const plyPath = path.join(root, manifest.objects[0]?.ply || '');
  if (fs.existsSync(plyPath) && fs.statSync(plyPath).isFile()) {
    const content = fs.readFileSync(plyPath);
    return createHash('sha256').update(content).digest('hex').substring(0, 16);
  }
  const manifestContent = JSON.stringify({ objects: manifest.objects.map(o => ({ id: o.id, ply: o.ply, center: o.center, bounds: o.bounds })) });
  return createHash('sha256').update(manifestContent).digest('hex').substring(0, 16);
}

export function readSpatialData(root: string): SpatialData {
  const file = path.join(root, 'spatial.json');
  try {
    const data = readJson(root, 'spatial.json');
    if (data.version !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 ||
        typeof data.frameId !== 'string' ||
        (data.calibration !== null && !isValidCalibration(data.calibration)) ||
        (data.geolocation !== null && !isValidGeolocation(data.geolocation))) {
      throw new Error('Invalid spatial data');
    }
    return data;
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return { version: 1, revision: 0, frameId: '', calibration: null, geolocation: null };
    }
    if (error instanceof SyntaxError || error.message?.includes('corrupt')) {
      throw new Error('Invalid spatial data: corrupt JSON');
    }
    throw error;
  }
}

function isValidCalibration(cal: any): cal is SpatialCalibration {
  if (!Array.isArray(cal.pointA) || cal.pointA.length !== 3 ||
      !Array.isArray(cal.pointB) || cal.pointB.length !== 3 ||
      !cal.pointA.every((n: number) => typeof n === 'number' && Number.isFinite(n)) ||
      !cal.pointB.every((n: number) => typeof n === 'number' && Number.isFinite(n)) ||
      typeof cal.distanceMeters !== 'number' || !Number.isFinite(cal.distanceMeters) || cal.distanceMeters <= 0 ||
      typeof cal.metersPerUnit !== 'number' || !Number.isFinite(cal.metersPerUnit) || cal.metersPerUnit <= 0) {
    return false;
  }
  const dx = cal.pointA[0] - cal.pointB[0];
  const dy = cal.pointA[1] - cal.pointB[1];
  const dz = cal.pointA[2] - cal.pointB[2];
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 1e-8) return false;
  return true;
}

function isValidGeolocation(geo: any): geo is SpatialGeolocation {
  if (typeof geo.latitude !== 'number' || !Number.isFinite(geo.latitude) || geo.latitude < -90 || geo.latitude > 90 ||
      typeof geo.longitude !== 'number' || !Number.isFinite(geo.longitude) || geo.longitude < -180 || geo.longitude > 180 ||
      typeof geo.accuracyMeters !== 'number' || !Number.isFinite(geo.accuracyMeters) || geo.accuracyMeters < 0 ||
      (geo.altitudeMeters !== null && (typeof geo.altitudeMeters !== 'number' || !Number.isFinite(geo.altitudeMeters))) ||
      typeof geo.capturedAt !== 'string' || !isValidISOString(geo.capturedAt)) {
    return false;
  }
  return true;
}

function isValidISOString(str: string): boolean {
  const date = new Date(str);
  return !isNaN(date.getTime()) && date.toISOString() === str;
}

function validateCalibrationInput(body: any): { pointA: [number, number, number]; pointB: [number, number, number]; distanceMeters: number } {
  if (!body || typeof body !== 'object') throw new Error('Invalid calibration input');
  if (!Array.isArray(body.pointA) || body.pointA.length !== 3 ||
      !Array.isArray(body.pointB) || body.pointB.length !== 3 ||
      !body.pointA.every((n: any) => typeof n === 'number' && Number.isFinite(n)) ||
      !body.pointB.every((n: any) => typeof n === 'number' && Number.isFinite(n)) ||
      typeof body.distanceMeters !== 'number' || !Number.isFinite(body.distanceMeters) || body.distanceMeters <= 0) {
    throw new Error('Invalid calibration input: pointA, pointB must be [number,number,number], distanceMeters positive finite');
  }
  const dx = body.pointA[0] - body.pointB[0];
  const dy = body.pointA[1] - body.pointB[1];
  const dz = body.pointA[2] - body.pointB[2];
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 1e-8) throw new Error('Calibration points must not coincide');
  return {
    pointA: body.pointA as [number, number, number],
    pointB: body.pointB as [number, number, number],
    distanceMeters: body.distanceMeters
  };
}

function validateGeolocationInput(body: any): SpatialGeolocation {
  if (!body || typeof body !== 'object') throw new Error('Invalid geolocation input');
  if (typeof body.latitude !== 'number' || !Number.isFinite(body.latitude) || body.latitude < -90 || body.latitude > 90 ||
      typeof body.longitude !== 'number' || !Number.isFinite(body.longitude) || body.longitude < -180 || body.longitude > 180 ||
      typeof body.accuracyMeters !== 'number' || !Number.isFinite(body.accuracyMeters) || body.accuracyMeters < 0 ||
      (body.altitudeMeters !== null && body.altitudeMeters !== undefined && (typeof body.altitudeMeters !== 'number' || !Number.isFinite(body.altitudeMeters))) ||
      typeof body.capturedAt !== 'string' || !isValidISOString(body.capturedAt)) {
    throw new Error('Invalid geolocation input: lat/lon/accuracy/capturedAt required, altitude optional');
  }
  return {
    latitude: body.latitude,
    longitude: body.longitude,
    accuracyMeters: body.accuracyMeters,
    altitudeMeters: body.altitudeMeters ?? null,
    capturedAt: body.capturedAt
  };
}

function validateSpatialWriteInput(body: any): { revision: number; frameId: string; calibration: { pointA: [number, number, number]; pointB: [number, number, number]; distanceMeters: number; metersPerUnit: number } | undefined; geolocation: SpatialGeolocation | null } {
  if (!body || typeof body !== 'object') throw new Error('Invalid input');
  const allowedKeys = ['revision', 'frameId', 'calibration', 'geolocation'];
  if (Object.keys(body).some(k => !allowedKeys.includes(k))) throw new Error('Invalid input keys');
  if (!Number.isSafeInteger(body.revision) || body.revision < 0) throw new Error('Revision must be non-negative integer');
  if (typeof body.frameId !== 'string') throw new Error('frameId must be string');
  let calibration: { pointA: [number, number, number]; pointB: [number, number, number]; distanceMeters: number; metersPerUnit: number } | undefined;
  if (body.calibration !== undefined && body.calibration !== null) {
    const validated = validateCalibrationInput(body.calibration);
    calibration = { ...validated, metersPerUnit: computeMetersPerUnit(validated) };
  }
  const geolocation = body.geolocation === null || body.geolocation === undefined ? null : validateGeolocationInput(body.geolocation);
  return { revision: body.revision, frameId: body.frameId, calibration, geolocation };
}

function applyCalibrationToVector(vec: [number, number, number], metersPerUnit: number): [number, number, number] {
  return [vec[0] * metersPerUnit, vec[1] * metersPerUnit, vec[2] * metersPerUnit];
}

function applyCalibrationToBounds(bounds: { min: [number, number, number]; max: [number, number, number] }, metersPerUnit: number): { min: [number, number, number]; max: [number, number, number] } {
  return {
    min: applyCalibrationToVector(bounds.min, metersPerUnit),
    max: applyCalibrationToVector(bounds.max, metersPerUnit)
  };
}

function transformObject(
  object: RoomObject,
  edit: EditsData['objects'][string],
  metersPerUnit: number | null,
  manifest: RoomManifest
): SpatialMapObject {
  const pivot = object.center;
  const bounds = object.bounds;
  const position: [number, number, number] = edit.position ? [edit.position[0], edit.position[1], edit.position[2]] : [0, 0, 0];
  const rotation: [number, number, number, number] = edit.rotation ? [edit.rotation[0], edit.rotation[1], edit.rotation[2], edit.rotation[3]] : [0, 0, 0, 1];
  const scale: [number, number, number] = edit.scale ? [edit.scale[0], edit.scale[1], edit.scale[2]] : [1, 1, 1];

  const size: [number, number, number] = [
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2]
  ];

  const pos: [number, number, number] = [
    pivot[0] + position[0],
    pivot[1] + position[1],
    pivot[2] + position[2]
  ];

  const quat = rotation;
  const norm = Math.sqrt(quat[0]*quat[0] + quat[1]*quat[1] + quat[2]*quat[2] + quat[3]*quat[3]);
  const q: [number, number, number, number] = [quat[0]/norm, quat[1]/norm, quat[2]/norm, quat[3]/norm];

  const scaledSize: [number, number, number] = [
    size[0] * scale[0],
    size[1] * scale[1],
    size[2] * scale[2]
  ];

  let finalPos: [number, number, number];
  let finalBounds: { min: [number, number, number]; max: [number, number, number] };

  if (metersPerUnit !== null) {
    const calibratedPos = applyCalibrationToVector(pos, metersPerUnit);
    const scaledSizeCal = applyCalibrationToVector(scaledSize, metersPerUnit);
    const half = [scaledSizeCal[0]/2, scaledSizeCal[1]/2, scaledSizeCal[2]/2] as [number, number, number];
    const corners: [number, number, number][] = [
      [-half[0], -half[1], -half[2]],
      [ half[0], -half[1], -half[2]],
      [-half[0],  half[1], -half[2]],
      [ half[0],  half[1], -half[2]],
      [-half[0], -half[1],  half[2]],
      [ half[0], -half[1],  half[2]],
      [-half[0],  half[1],  half[2]],
      [ half[0],  half[1],  half[2]]
    ];
    const rotatedCorners = corners.map(c => rotateVector(c, q));
    const min = rotatedCorners.reduce((acc, c) => [Math.min(acc[0], c[0]), Math.min(acc[1], c[1]), Math.min(acc[2], c[2])], [Infinity, Infinity, Infinity]) as [number, number, number];
    const max = rotatedCorners.reduce((acc, c) => [Math.max(acc[0], c[0]), Math.max(acc[1], c[1]), Math.max(acc[2], c[2])], [-Infinity, -Infinity, -Infinity]) as [number, number, number];
    finalPos = calibratedPos;
    finalBounds = { min, max };
  } else {
    const half = [scaledSize[0]/2, scaledSize[1]/2, scaledSize[2]/2] as [number, number, number];
    const corners: [number, number, number][] = [
      [-half[0], -half[1], -half[2]],
      [ half[0], -half[1], -half[2]],
      [-half[0],  half[1], -half[2]],
      [ half[0],  half[1], -half[2]],
      [-half[0], -half[1],  half[2]],
      [ half[0], -half[1],  half[2]],
      [-half[0],  half[1],  half[2]],
      [ half[0],  half[1],  half[2]]
    ];
    const rotatedCorners = corners.map(c => rotateVector(c, q));
    const min = rotatedCorners.reduce((acc, c) => [Math.min(acc[0], c[0]), Math.min(acc[1], c[1]), Math.min(acc[2], c[2])], [Infinity, Infinity, Infinity]) as [number, number, number];
    const max = rotatedCorners.reduce((acc, c) => [Math.max(acc[0], c[0]), Math.max(acc[1], c[1]), Math.max(acc[2], c[2])], [-Infinity, -Infinity, -Infinity]) as [number, number, number];
    finalPos = pos;
    finalBounds = { min, max };
  }

  return {
    id: object.id,
    label: edit.label || object.label,
    semanticLabel: object.label,
    position: finalPos,
    bounds: finalBounds,
    rotation: q,
    scale: scale,
    hidden: !!edit.hidden,
    replacement: edit.replacement ?? null
  };
}

function rotateVector(vec: [number, number, number], q: [number, number, number, number]): [number, number, number] {
  const [x, y, z] = vec;
  const [qx, qy, qz, qw] = q;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx
  ];
}

function computeMetersPerUnit(calibration: { pointA: [number, number, number]; pointB: [number, number, number]; distanceMeters: number }): number {
  const dx = calibration.pointA[0] - calibration.pointB[0];
  const dy = calibration.pointA[1] - calibration.pointB[1];
  const dz = calibration.pointA[2] - calibration.pointB[2];
  const reconDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return calibration.distanceMeters / reconDist;
}

export async function handleSpatialGet(root: string, manifest: RoomManifest, edits: EditsData): Promise<SpatialData> {
  let spatial;
  try {
    spatial = readSpatialData(root);
  } catch (error: any) {
    throw error;
  }
  if(spatial.frameId&&spatial.frameId!==computeFrameId(root,manifest))throw Object.assign(new Error('Spatial data belongs to another reconstruction.'),{status:409});
  if (!spatial.frameId) {
    spatial.frameId = computeFrameId(root, manifest);
    const file = path.join(root, 'spatial.json');
    const temp = path.join(root, 'spatial-' + randomUUID() + '.tmp');
    try {
      fs.writeFileSync(temp, JSON.stringify(spatial, null, 2), { flag: 'wx' });
      fs.renameSync(temp, file);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }
  return spatial;
}

export async function handleSpatialPut(
  root: string,
  manifest: RoomManifest,
  edits: EditsData,
  body: any
): Promise<SpatialData> {
  const input = validateSpatialWriteInput(body);
  let current;
  try {
    current = readSpatialData(root);
  } catch (error: any) {
    throw error;
  }
  const currentFrameId = computeFrameId(root, manifest);
  if ((current.frameId && current.frameId !== currentFrameId) || input.frameId !== currentFrameId) {
    throw { status: 409, message: 'Frame mismatch. Reload spatial data.' };
  }
  if (input.revision !== current.revision) {
    throw { status: 409, message: 'Spatial data changed. Reload before saving.' };
  }

  const nextFrameId = currentFrameId;

  let calibration = current.calibration;
  if (input.calibration !== undefined && input.calibration !== null) {
    const metersPerUnit = computeMetersPerUnit(input.calibration);
    calibration = { ...input.calibration, metersPerUnit };
  } else if (input.calibration === null) {
    calibration = null;
  }

  let geolocation = current.geolocation;
  if (input.geolocation !== undefined) {
    geolocation = input.geolocation;
  }

  const next: SpatialData = {
    version: 1,
    revision: current.revision + 1,
    frameId: nextFrameId,
    calibration,
    geolocation
  };

  const file = path.join(root, 'spatial.json');
  const temp = path.join(root, 'spatial-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temp, JSON.stringify(next, null, 2), { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }

  return next;
}

export async function handleSpatialMapGet(
  root: string,
  manifest: RoomManifest,
  edits: EditsData
): Promise<SpatialMapExport> {
  const spatial = readSpatialData(root);
  const frameId = computeFrameId(root, manifest);
  if(spatial.frameId&&spatial.frameId!==frameId)throw Object.assign(new Error('Spatial data belongs to another reconstruction.'),{status:409});
  const editsRevision = edits.revision;
  const scaleCalibrated = spatial.calibration !== null;
  const metersPerUnit = spatial.calibration?.metersPerUnit ?? null;
  const units = scaleCalibrated ? 'meters' : 'reconstruction';

  const objects: SpatialMapObject[] = manifest.objects.map(obj => {
    const edit = edits.objects[obj.id] || {};
    return transformObject(obj, edit, metersPerUnit, manifest);
  });
  const transform = roomReconstructionToGlb(manifest);
  const anchorDocument = roomFrameId(manifest) ? readRoomAnchors(root, frameId) : {revision: 0, anchors: []};

  return {
    version: 1,
    frameId,
    revision: spatial.revision,
    editsRevision,
    units,
    scaleCalibrated,
    metersPerUnit,
    up: manifest.representation === 'mesh' ? transform[1]!.slice(0, 3) as [number,number,number]
      : Array.isArray(manifest.camera?.up)&&manifest.camera.up.length===3&&manifest.camera.up.every(Number.isFinite)
        ? [...manifest.camera.up] as [number,number,number] : UP_VECTOR,
    geolocation: spatial.geolocation,
    phoneAligned: false,
    coordinateSystem: 'right-handed reconstruction',
    northAligned: false,
    reconstructionToGlb: transform,
    objects,
    anchors: anchorDocument.anchors.map(anchor => ({...anchor, position: metersPerUnit === null
      ? [...anchor.position] : applyCalibrationToVector(anchor.position, metersPerUnit)})),
    anchorsRevision: anchorDocument.revision
  };
}

export type { SpatialData, SpatialMapExport, SpatialCalibration, SpatialGeolocation, SpatialMapObject };
