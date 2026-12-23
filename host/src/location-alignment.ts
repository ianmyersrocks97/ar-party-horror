// Standardized coordinate conversions between OpenCV (RH, +Y down, +Z forward),
// HAUNT Canonical Room (RH, +Y up, -Z forward), and Unity AR (LH, +Y up, +Z forward).
// Every pose conversion applies a two-sided change of basis so det(R) === +1 and R^T R === I.

export type FrameConvention = 'opencv-y-down' | 'room-rh-y-up';
export type SensorRotationCW = 0 | 90 | 180 | 270;

export interface AlignmentObservation {
  worldFromCamera: number[];
  arCameraMatrix: number[];
  sampledAtMs: number;
}

export interface DeriveAlignmentOptions {
  metersPerUnit?: number;
  frameConvention?: FrameConvention;
}

export interface RoomAlignmentResult {
  worldFromAr: number[];
  arFromUnityRoom: number[];
  roomFromAr: number[];
  rotation: number[];
  quaternion: [number, number, number, number];
  translation: [number, number, number];
  scale: number;
  metersPerUnit: number;
  frameConvention: FrameConvention;
}

// Self-inverse diagonal basis matrices
export const OPENCV_TO_UNITY_BASIS: readonly number[] = [
  1, 0, 0, 0,
  0, -1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
];

export const ROOM_RH_TO_UNITY_LH_BASIS: readonly number[] = [
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, -1, 0,
  0, 0, 0, 1,
];

export const UNITY_CAM_TO_OPENCV_CAM: readonly number[] = [
  1, 0, 0, 0,
  0, -1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
];

const index = (r: number, c: number) => r * 4 + c;
const pos4 = (m: readonly number[]): [number, number, number] => [m[3]!, m[7]!, m[11]!];
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
const subtract = (a: readonly number[], b: readonly number[]): [number, number, number] => [
  a[0]! - b[0]!,
  a[1]! - b[1]!,
  a[2]! - b[2]!,
];

export function mul4(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[index(r, k)]! * b[index(k, c)]!;
      out[index(r, c)] = sum;
    }
  }
  return out;
}

function mulMat3(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      out[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
    }
  }
  return out;
}

function transpose3(m: readonly number[]): number[] {
  return [
    m[0]!, m[3]!, m[6]!,
    m[1]!, m[4]!, m[7]!,
    m[2]!, m[5]!, m[8]!,
  ];
}

export function extractRot3(m: readonly number[]): number[] {
  return [
    m[0]!, m[1]!, m[2]!,
    m[4]!, m[5]!, m[6]!,
    m[8]!, m[9]!, m[10]!,
  ];
}

function mulRot3Vec(r: readonly number[], v: readonly number[]): [number, number, number] {
  return [
    r[0]! * v[0]! + r[1]! * v[1]! + r[2]! * v[2]!,
    r[3]! * v[0]! + r[4]! * v[1]! + r[5]! * v[2]!,
    r[6]! * v[0]! + r[7]! * v[1]! + r[8]! * v[2]!,
  ];
}

function det3(r: readonly number[]): number {
  return (
    r[0]! * (r[4]! * r[8]! - r[5]! * r[7]!) -
    r[1]! * (r[3]! * r[8]! - r[5]! * r[6]!) +
    r[2]! * (r[3]! * r[7]! - r[4]! * r[6]!)
  );
}

/** Proper change-of-basis: T_unity = C_y * T_cv * C_y^-1 (det(R) === +1). */
export function opencvPoseToUnity(tCv: readonly number[]): number[] {
  return mul4(mul4(OPENCV_TO_UNITY_BASIS, tCv), OPENCV_TO_UNITY_BASIS);
}

/** Exact inverse of opencvPoseToUnity (C_y is self-inverse). */
export function unityPoseToOpencv(tUnity: readonly number[]): number[] {
  return opencvPoseToUnity(tUnity);
}

/** Convert OpenCV camera-in-Canonical-Room (RH +Y up, -Z fwd) to Unity camera-in-Unity-Room (LH +Y up, +Z fwd). */
export function roomCvCameraToUnityRoom(tRoomFromCv: readonly number[]): number[] {
  return mul4(mul4(ROOM_RH_TO_UNITY_LH_BASIS, tRoomFromCv), UNITY_CAM_TO_OPENCV_CAM);
}

/** Exact inverse of roomCvCameraToUnityRoom. */
export function unityRoomCameraToRoomCv(tUnityRoom: readonly number[]): number[] {
  return mul4(mul4(ROOM_RH_TO_UNITY_LH_BASIS, tUnityRoom), UNITY_CAM_TO_OPENCV_CAM);
}

function sensorRotationOrigFromRot3(deg: SensorRotationCW, convention: 'opencv' | 'unity'): number[] {
  if (deg === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (deg === 180) return [-1, 0, 0, 0, -1, 0, 0, 0, 1];
  // Matches reconstruction/localize_room.py _rotation_matrix_for_degrees (unrotate upright -> raw sensor).
  if (convention === 'opencv') {
    return deg === 90
      ? [0, -1, 0, 1, 0, 0, 0, 0, 1]
      : [0, 1, 0, -1, 0, 0, 0, 0, 1];
  }
  // C_y * R_opencv * C_y
  return deg === 90
    ? [0, 1, 0, -1, 0, 0, 0, 0, 1]
    : [0, -1, 0, 1, 0, 0, 0, 0, 1];
}

/** Un-rotate an upright camera-to-world pose back to raw sensor orientation (matches localize_room.py unrotate_camera_to_world; det=+1). */
export function rotateCameraPose(
  pose: readonly number[],
  rotationDegreesCW: SensorRotationCW,
  convention: 'opencv' | 'unity' = 'opencv',
): number[] {
  const r = sensorRotationOrigFromRot3(rotationDegreesCW, convention);
  const r4 = [
    r[0]!, r[1]!, r[2]!, 0,
    r[3]!, r[4]!, r[5]!, 0,
    r[6]!, r[7]!, r[8]!, 0,
    0, 0, 0, 1,
  ];
  return mul4(pose, r4);
}

/** Rotate 3x3 row-major pinhole intrinsics to match clockwise image rotation. */
export function rotateIntrinsics(
  k: readonly number[],
  width: number,
  height: number,
  rotationDegreesCW: SensorRotationCW,
): { intrinsics: number[]; width: number; height: number } {
  if (k.length !== 9) throw new Error('Intrinsics must be a 9-element row-major 3x3 matrix');
  const fx = k[0]!;
  const fy = k[4]!;
  const cx = k[2]!;
  const cy = k[5]!;
  if (rotationDegreesCW === 0) {
    return { intrinsics: [...k], width, height };
  }
  if (rotationDegreesCW === 90) {
    return { intrinsics: [fy, 0, height - 1 - cy, 0, fx, cx, 0, 0, 1], width: height, height: width };
  }
  if (rotationDegreesCW === 180) {
    return { intrinsics: [fx, 0, width - 1 - cx, 0, fy, height - 1 - cy, 0, 0, 1], width, height };
  }
  return { intrinsics: [fy, 0, cy, 0, fx, width - 1 - cx, 0, 0, 1], width: height, height: width };
}

/** Gram-Schmidt orthonormalization projecting a near-SO(3) 3x3 matrix onto SO(3) (det=+1). */
export function projectToSO3(m: readonly number[]): number[] {
  const c0 = [m[0]!, m[3]!, m[6]!];
  const n0 = Math.hypot(c0[0]!, c0[1]!, c0[2]!) || 1;
  const x: [number, number, number] = [c0[0]! / n0, c0[1]! / n0, c0[2]! / n0];

  const c1 = [m[1]!, m[4]!, m[7]!];
  const d01 = dot(x, c1);
  const yRaw: [number, number, number] = [c1[0]! - d01 * x[0], c1[1]! - d01 * x[1], c1[2]! - d01 * x[2]];
  const n1 = Math.hypot(yRaw[0], yRaw[1], yRaw[2]) || 1;
  const y: [number, number, number] = [yRaw[0] / n1, yRaw[1] / n1, yRaw[2] / n1];

  const z: [number, number, number] = [
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ];
  return [
    x[0], y[0], z[0],
    x[1], y[1], z[1],
    x[2], y[2], z[2],
  ];
}

/** Convert a proper SO(3) 3x3 (len 9) or rigid 4x4 (len 16) matrix to unit quaternion [x, y, z, w]. */
export function matrixToQuaternion(m: readonly number[]): [number, number, number, number] | null {
  const r = m.length === 16 ? extractRot3(m) : m.length === 9 ? m : null;
  if (!r || !r.every(Number.isFinite) || det3(r) <= 0.5) return null;
  const trace = r[0]! + r[4]! + r[8]!;
  let x = 0;
  let y = 0;
  let z = 0;
  let w = 1;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    w = 0.25 * s;
    x = (r[7]! - r[5]!) / s;
    y = (r[2]! - r[6]!) / s;
    z = (r[3]! - r[1]!) / s;
  } else if (r[0]! > r[4]! && r[0]! > r[8]!) {
    const s = Math.sqrt(1.0 + r[0]! - r[4]! - r[8]!) * 2;
    w = (r[7]! - r[5]!) / s;
    x = 0.25 * s;
    y = (r[1]! + r[3]!) / s;
    z = (r[2]! + r[6]!) / s;
  } else if (r[4]! > r[8]!) {
    const s = Math.sqrt(1.0 + r[4]! - r[0]! - r[8]!) * 2;
    w = (r[2]! - r[6]!) / s;
    x = (r[1]! + r[3]!) / s;
    y = 0.25 * s;
    z = (r[5]! + r[7]!) / s;
  } else {
    const s = Math.sqrt(1.0 + r[8]! - r[0]! - r[4]!) * 2;
    w = (r[3]! - r[1]!) / s;
    x = (r[2]! + r[6]!) / s;
    y = (r[5]! + r[7]!) / s;
    z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w);
  if (!Number.isFinite(n) || n < 1e-8) return null;
  if (w < 0) return [-x / n, -y / n, -z / n, -w / n];
  return [x / n, y / n, z / n, w / n];
}

/** Convert unit quaternion [x, y, z, w] to row-major 3x3 rotation matrix. */
export function quaternionToMatrix3x3(q: readonly [number, number, number, number]): number[] {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  const x = q[0] / n;
  const y = q[1] / n;
  const z = q[2] / n;
  const w = q[3] / n;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

/** Average multiple SO(3) 3x3 rotation matrices via hemisphere-aligned quaternion averaging. */
export function averageRotationsSO3(rotations: readonly (readonly number[])[]): number[] {
  if (rotations.length === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const ref = matrixToQuaternion(rotations[0]!);
  if (!ref) throw new Error('Rotation matrix is not a proper SO(3) element (det must be +1)');
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sw = 0;
  for (const r of rotations) {
    const q = matrixToQuaternion(r);
    if (!q) throw new Error('Rotation matrix is not a proper SO(3) element (det must be +1)');
    const sign = q[0] * ref[0] + q[1] * ref[1] + q[2] * ref[2] + q[3] * ref[3] < 0 ? -1 : 1;
    sx += sign * q[0];
    sy += sign * q[1];
    sz += sign * q[2];
    sw += sign * q[3];
  }
  const n = Math.hypot(sx, sy, sz, sw) || 1;
  return projectToSO3(quaternionToMatrix3x3([sx / n, sy / n, sz / n, sw / n]));
}

export function isRigidPose(value: unknown): value is number[] {
  if (!Array.isArray(value) || value.length !== 16 || !value.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000)) {
    return false;
  }
  if (![12, 13, 14].every((i) => Math.abs(value[i]!) < 1e-5) || Math.abs(value[15]! - 1) > 1e-5) return false;
  const columns = [0, 1, 2].map((c) => [value[c]!, value[4 + c]!, value[8 + c]!]);
  return (
    columns.every((a, i) => columns.every((b, j) => Math.abs(dot(a, b) - (i === j ? 1 : 0)) < 0.01)) &&
    Math.abs(det3(extractRot3(value)) - 1) < 0.02
  );
}

function rotationForObservation(obs: AlignmentObservation, convention: FrameConvention): { rot3: number[]; unityPos: [number, number, number] } {
  const worldUnity = convention === 'room-rh-y-up'
    ? roomCvCameraToUnityRoom(obs.worldFromCamera)
    : opencvPoseToUnity(obs.worldFromCamera);
  const rWorld = extractRot3(worldUnity);
  const rAr = extractRot3(obs.arCameraMatrix);
  return {
    rot3: projectToSO3(mulMat3(rWorld, transpose3(rAr))),
    unityPos: pos4(worldUnity),
  };
}

export function rotationAngleRad(a: readonly number[], b: readonly number[]): number {
  const tr = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]! + a[4]! * b[4]! + a[5]! * b[5]! + a[6]! * b[6]! + a[7]! * b[7]! + a[8]! * b[8]!;
  return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
}

function invertSimilarity(r: readonly number[], s: number, t: readonly [number, number, number]): number[] {
  const invS = 1 / s;
  const rt = transpose3(r);
  const invT = mulRot3Vec(rt, [-t[0] * invS, -t[1] * invS, -t[2] * invS]);
  return [
    rt[0]! * invS, rt[1]! * invS, rt[2]! * invS, invT[0],
    rt[3]! * invS, rt[4]! * invS, rt[5]! * invS, invT[1],
    rt[6]! * invS, rt[7]! * invS, rt[8]! * invS, invT[2],
    0, 0, 0, 1,
  ];
}

export function deriveRoomAlignment(
  observations: AlignmentObservation[],
  metersPerUnitOrOptions?: number | DeriveAlignmentOptions,
): RoomAlignmentResult | null {
  const current = observations.at(-1);
  if (!current) return null;
  if (observations.some((o) => !isRigidPose(o.worldFromCamera) || !isRigidPose(o.arCameraMatrix))) return null;

  const opts: DeriveAlignmentOptions =
    typeof metersPerUnitOrOptions === 'number'
      ? { metersPerUnit: metersPerUnitOrOptions }
      : metersPerUnitOrOptions ?? {};
  const frameConvention: FrameConvention = opts.frameConvention ?? 'opencv-y-down';
  const metersPerUnitOpt = opts.metersPerUnit;

  const converted = observations.map((o) => ({ obs: o, ...rotationForObservation(o, frameConvention) }));
  const currentConv = converted.at(-1)!;
  const consistent = converted.filter((entry) => rotationAngleRad(currentConv.rot3, entry.rot3) <= (12 * Math.PI) / 180);

  let scale: number;
  if (metersPerUnitOpt !== undefined) {
    if (!Number.isFinite(metersPerUnitOpt) || metersPerUnitOpt <= 0) return null;
    scale = 1 / metersPerUnitOpt;
  } else {
    const candidates: number[] = [];
    for (const prior of consistent.slice(0, -1)) {
      const local = subtract(pos4(current.arCameraMatrix), pos4(prior.obs.arCameraMatrix));
      const distance = Math.hypot(...local);
      if (distance < 0.25) continue;
      const expected = mulRot3Vec(currentConv.rot3, local);
      const measured = subtract(currentConv.unityPos, prior.unityPos);
      const denom = dot(expected, expected);
      if (denom <= 1e-12) continue;
      const s = dot(measured, expected) / denom;
      const residual = Math.hypot(...subtract(measured, [expected[0] * s, expected[1] * s, expected[2] * s]));
      if (s <= 0.001 || s > 1000 || residual > Math.max(0.02, Math.hypot(...measured) * 0.2)) continue;
      candidates.push(s);
    }
    if (candidates.length < 2) return null;
    candidates.sort((a, b) => a - b);
    scale = candidates[Math.floor(candidates.length / 2)]!;
    if (candidates.some((s) => Math.abs(s / scale - 1) > 0.2)) return null;
  }

  const fusedRot = averageRotationsSO3(consistent.map((e) => e.rot3));
  const quat = matrixToQuaternion(fusedRot);
  if (!quat) return null;

  let tx = 0;
  let ty = 0;
  let tz = 0;
  for (const entry of consistent) {
    const arP = pos4(entry.obs.arCameraMatrix);
    const rotated = mulRot3Vec(fusedRot, [arP[0] * scale, arP[1] * scale, arP[2] * scale]);
    tx += entry.unityPos[0] - rotated[0];
    ty += entry.unityPos[1] - rotated[1];
    tz += entry.unityPos[2] - rotated[2];
  }
  const translation: [number, number, number] = [tx / consistent.length, ty / consistent.length, tz / consistent.length];

  const worldFromAr = [
    fusedRot[0]! * scale, fusedRot[1]! * scale, fusedRot[2]! * scale, translation[0],
    fusedRot[3]! * scale, fusedRot[4]! * scale, fusedRot[5]! * scale, translation[1],
    fusedRot[6]! * scale, fusedRot[7]! * scale, fusedRot[8]! * scale, translation[2],
    0, 0, 0, 1,
  ];
  const arFromUnityRoom = invertSimilarity(fusedRot, scale, translation);
  const basisToRoom = frameConvention === 'room-rh-y-up' ? ROOM_RH_TO_UNITY_LH_BASIS : OPENCV_TO_UNITY_BASIS;
  const roomFromAr = mul4(basisToRoom, worldFromAr);

  return {
    worldFromAr,
    arFromUnityRoom,
    roomFromAr,
    rotation: fusedRot,
    quaternion: quat,
    translation,
    scale,
    metersPerUnit: 1 / scale,
    frameConvention,
  };
}
