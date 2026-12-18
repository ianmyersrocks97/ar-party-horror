import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveRoomAlignment, isRigidPose } from '../src/location-alignment.ts';

const pose = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const det3 = (m) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) -
  m[1] * (m[4] * m[10] - m[6] * m[8]) +
  m[2] * (m[4] * m[9] - m[5] * m[8]);

test('shared alignment derives estimated room scale from real AR baseline with det=+s^3 and proper SO(3) rotation', () => {
  const samples = [[0, 0, 0], [0.3, 0.1, 0], [0.7, 0.2, 0.1]].map(([x, y, z], i) => ({
    arCameraMatrix: pose(x, y, z),
    worldFromCamera: pose(2 * x + 5, -2 * y + 8, 2 * z - 4),
    sampledAtMs: i * 1000,
  }));
  assert.equal(deriveRoomAlignment(samples.slice(0, 2)), null, 'No invented unit scale before sufficient movement');
  const result = deriveRoomAlignment(samples);
  assert.ok(result);
  assert.ok(Math.abs(result.metersPerUnit - 0.5) < 1e-8);
  assert.ok(Math.abs(result.scale - 2) < 1e-8);

  // Proper Unity-space similarity: det(worldFromAr_3x3) = +s^3 = +8 > 0 (NO reflection!)
  const expectedUnity = [2, 0, 0, 5, 0, 2, 0, -8, 0, 0, 2, -4, 0, 0, 0, 1];
  result.worldFromAr.forEach((v, i) => assert.ok(Math.abs(v - expectedUnity[i]) < 1e-8));
  assert.ok(Math.abs(det3(result.worldFromAr) - 8) < 1e-8);
  assert.ok(Math.abs(det3([
    result.rotation[0], result.rotation[1], result.rotation[2], 0,
    result.rotation[3], result.rotation[4], result.rotation[5], 0,
    result.rotation[6], result.rotation[7], result.rotation[8], 0,
    0, 0, 0, 1,
  ]) - 1) < 1e-8);
  assert.equal(isRigidPose(expectedUnity), false, 'A map similarity is not a raw AR camera pose');

  // RH room point projection stays exact: (x, y, z) -> (2x+5, -2y+8, 2z-4)
  const expectedRoom = [2, 0, 0, 5, 0, -2, 0, 8, 0, 0, 2, -4, 0, 0, 0, 1];
  result.roomFromAr.forEach((v, i) => assert.ok(Math.abs(v - expectedRoom[i]) < 1e-8));

  const malformed = samples.map((s) => ({ ...s, arCameraMatrix: [...s.arCameraMatrix] }));
  malformed[1].arCameraMatrix[0] = NaN;
  assert.equal(deriveRoomAlignment(malformed), null);
});

test('alignment rejects inconsistent map observations and does not invent scale without baseline', () => {
  const still = [0, 1, 2].map((i) => ({ arCameraMatrix: pose(0, 0, 0), worldFromCamera: pose(i, 0, 0), sampledAtMs: i }));
  assert.equal(deriveRoomAlignment(still), null);
  const bad = [0, 0.3, 0.7].map((x, i) => ({ arCameraMatrix: pose(x, 0, 0), worldFromCamera: pose(x, 10 * i, 0), sampledAtMs: i }));
  assert.equal(deriveRoomAlignment(bad), null);
});
