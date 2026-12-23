// The room marker: one printed picture whose place in the room map is learned with the lights on, then used to put a phone
// back into the shared room frame when it is too dark to recognise the room itself.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  averageRotationsSO3, deriveRoomAlignment, extractRot3, isRigidPose, mul4, projectToSO3, rotationAngleRad, unityPoseToOpencv,
  type RoomAlignmentResult,
} from './location-alignment.js';

/** With a marker in the room, the phone's own motion tracking carries the lock through the dark this long between looks. */
export const MARKER_HOLD_MS = 180000;
/** Sightings that must agree before the marker is learned or trusted. */
export const MARKER_SAMPLES = 3;
/** Printed edge length. The phone app is built with the same number (RoomMarkerSource.MarkerMeters). */
export const MARKER_METERS = 0.18;

export interface MarkerSample { pose: number[]; at: number }
/** Rigid pose in Unity room space; the position is in map units, so the map's scale is stored with it. */
export interface RoomMarker { unityRoomFromMarker: number[]; metersPerUnit: number }

const at = (m: readonly number[]): [number, number, number] => [m[3]!, m[7]!, m[11]!];
const pose = (r: readonly number[], p: readonly number[]): number[] =>
  [r[0]!, r[1]!, r[2]!, p[0]!, r[3]!, r[4]!, r[5]!, p[1]!, r[6]!, r[7]!, r[8]!, p[2]!, 0, 0, 0, 1];

export function markerError(a: readonly number[], b: readonly number[], metersPerUnit = 1, maxMeters = 0.05, maxDegrees = 6) {
  const p = at(a), q = at(b);
  const meters = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * metersPerUnit;
  const degrees = rotationAngleRad(extractRot3(a), extractRot3(b)) * 180 / Math.PI;
  return { meters, degrees, ok: meters <= maxMeters && degrees <= maxDegrees };
}

export function learnMarker(alignment: RoomAlignmentResult, samples: MarkerSample[]): RoomMarker {
  const seen = samples.map((s) => mul4(alignment.worldFromAr, s.pose));
  const rotation = averageRotationsSO3(seen.map((m) => projectToSO3(extractRot3(m)))); // projection removes the map scale
  const mean = [0, 1, 2].map((i) => seen.reduce((sum, m) => sum + at(m)[i]!, 0) / seen.length);
  return { unityRoomFromMarker: pose(rotation, mean), metersPerUnit: alignment.metersPerUnit };
}

/** A sighting of a marker with a known room pose is the same problem as a camera with a known room pose. */
export function snapFromMarker(marker: RoomMarker, samples: MarkerSample[]): RoomAlignmentResult | null {
  const worldFromCamera = unityPoseToOpencv(marker.unityRoomFromMarker);
  return deriveRoomAlignment(samples.map((s) => ({ worldFromCamera, arCameraMatrix: s.pose, sampledAtMs: s.at })), marker.metersPerUnit);
}

const file = (output: string) => join(output, 'room', 'room-marker.json');

/** A marker from another reconstruction, or an unreadable file, counts as none: the next lit walk learns it again. */
export function readRoomMarker(output: string, frameId: string): RoomMarker | null {
  if (!existsSync(file(output))) return null;
  try {
    const d = JSON.parse(readFileSync(file(output), 'utf8'));
    if (d.version !== 1 || d.frameId !== frameId || !isRigidPose(d.unityRoomFromMarker) || !(d.metersPerUnit > 0 && d.metersPerUnit < 1000)) return null;
    return { unityRoomFromMarker: d.unityRoomFromMarker, metersPerUnit: d.metersPerUnit };
  } catch {
    return null;
  }
}

export function saveRoomMarker(output: string, frameId: string, marker: RoomMarker): void {
  const temp = `${file(output)}.${randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify({ version: 1, frameId, ...marker }), { flag: 'wx' });
  renameSync(temp, file(output));
}

export const ROOM_MARKER_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Haunt room marker</title>
<style>@page{margin:10mm}body{font:12pt/1.4 system-ui,sans-serif;margin:10mm;color:#000;background:#fff}
img{display:block;width:${MARKER_METERS * 1000}mm;height:${MARKER_METERS * 1000}mm}@media print{button{display:none}}</style>
<img src="/room-marker.png" alt="Room marker">
<p><b>Print at 100% (not "fit to page").</b> The picture must measure ${MARKER_METERS * 100} cm on each side.</p>
<p>Tape it flat on a wall or table and leave it there. With the lights on, let one phone find the room, then look at this for a few seconds.
In the dark, point a phone at it (a small lamp on it helps) to get back into the room.</p>
<button onclick="print()">Print</button></html>`;
