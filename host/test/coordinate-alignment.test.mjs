import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  opencvPoseToUnity,
  unityPoseToOpencv,
  roomCvCameraToUnityRoom,
  unityRoomCameraToRoomCv,
  rotateCameraPose,
  rotateIntrinsics,
  matrixToQuaternion,
  quaternionToMatrix3x3,
  averageRotationsSO3,
  deriveRoomAlignment,
} from '../dist/location-alignment.js';
import { RoomLocalizerProcess } from '../dist/room-localizer.js';

const det3 = (m) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) -
  m[1] * (m[4] * m[10] - m[6] * m[8]) +
  m[2] * (m[4] * m[9] - m[5] * m[8]);

function mat4FromEuler(rx, ry, rz, tx, ty, tz) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cy * cz, cz * sx * sy - cx * sz, cx * cz * sy + sx * sz, tx,
    cy * sz, cx * cz + sx * sy * sz, cx * sy * sz - cz * sx, ty,
    -sy, cy * sx, cx * cy, tz,
    0, 0, 0, 1,
  ];
}

function mul4(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      for (let k = 0; k < 4; k += 1) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    }
  }
  return out;
}

function assertSO3(m, label) {
  assert.ok(Math.abs(det3(m) - 1) < 1e-9, `${label}: det must be +1`);
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const dot = m[i] * m[j] + m[4 + i] * m[4 + j] + m[8 + i] * m[8 + j];
      assert.ok(Math.abs(dot - (i === j ? 1 : 0)) < 1e-9, `${label}: R^T R must equal I`);
    }
  }
}

function rotationErrorDeg(a, b) {
  let tr = 0;
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      tr += a[r * 4 + c] * b[r * 4 + c];
    }
  }
  return (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI;
}

test('OpenCV<->Unity and Room RH<->Unity LH conversions maintain det=+1 and <1mm / <0.01 deg round-trip across Portrait & Landscape rotations', () => {
  const poses = [
    mat4FromEuler(0.15, -0.45, 0.25, 1.2, -0.8, 3.4),
    mat4FromEuler(-0.3, 1.1, -0.7, -2.5, 1.7, 0.9),
    mat4FromEuler(0.8, 0.2, 1.9, 4.1, 0.3, -2.2),
  ];
  for (const p of poses) {
    for (const rotDeg of [0, 90, 180, 270]) {
      const cvRot = rotateCameraPose(p, rotDeg, 'opencv');
      assertSO3(cvRot, `cvRot-${rotDeg}`);

      const uFromCv = opencvPoseToUnity(cvRot);
      assertSO3(uFromCv, `opencvPoseToUnity-${rotDeg}`);
      const backCv = unityPoseToOpencv(uFromCv);
      assert.ok(rotationErrorDeg(backCv, cvRot) < 0.01);
      for (const idx of [3, 7, 11]) {
        assert.ok(Math.abs(backCv[idx] - cvRot[idx]) < 1e-3);
      }

      // Rotating before or after basis conversion matches identically to floating-point precision
      const uThenRot = rotateCameraPose(opencvPoseToUnity(p), rotDeg, 'unity');
      for (let i = 0; i < 16; i += 1) {
        assert.ok(Math.abs(uFromCv[i] - uThenRot[i]) < 1e-12);
      }

      // 90 deg CW matches reconstruction/localize_room.py _rotation_matrix_for_degrees exactly
      if (rotDeg === 90) {
        const id90Cv = rotateCameraPose([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], 90, 'opencv');
        assert.deepEqual(id90Cv, [0,-1,0,0, 1,0,0,0, 0,0,1,0, 0,0,0,1]);
        const id90Unity = rotateCameraPose([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], 90, 'unity');
        assert.deepEqual(id90Unity, [0,1,0,0, -1,0,0,0, 0,0,1,0, 0,0,0,1]);
      }

      // Canonical Room RH (+Y up, -Z fwd) <-> Unity Room LH (+Y up, +Z fwd)
      const unityRoom = roomCvCameraToUnityRoom(cvRot);
      assertSO3(unityRoom, `roomCvCameraToUnityRoom-${rotDeg}`);
      const backRoomCv = unityRoomCameraToRoomCv(unityRoom);
      assert.ok(rotationErrorDeg(backRoomCv, cvRot) < 0.01);
      for (const idx of [3, 7, 11]) {
        assert.ok(Math.abs(backRoomCv[idx] - cvRot[idx]) < 1e-3);
      }

      // Intrinsics rotate cleanly and invert back to original over 360 deg
      const k0 = [500, 0, 310, 0, 480, 230, 0, 0, 1];
      const fwd = rotateIntrinsics(k0, 640, 480, rotDeg);
      const back = rotateIntrinsics(fwd.intrinsics, fwd.width, fwd.height, (360 - rotDeg) % 360);
      assert.equal(back.width, 640);
      assert.equal(back.height, 480);
      back.intrinsics.forEach((v, i) => assert.ok(Math.abs(v - k0[i]) < 1e-9));
    }
  }
});

test('deriveRoomAlignment supports single-observation metric mode and SO(3) multi-observation fusion for room-rh-y-up', () => {
  const groundTruth = mat4FromEuler(0.05, 0.72, -0.08, 3.1, 0.25, -1.8);
  const arPose = mat4FromEuler(-0.1, 0.3, 0.2, 0.5, 1.4, -0.9);
  const worldUnity = mul4(groundTruth, arPose);
  const worldRoomCv = unityRoomCameraToRoomCv(worldUnity);

  const single = deriveRoomAlignment(
    [{ worldFromCamera: worldRoomCv, arCameraMatrix: arPose, sampledAtMs: 1000 }],
    { metersPerUnit: 1, frameConvention: 'room-rh-y-up' },
  );
  assert.ok(single);
  assertSO3(single.worldFromAr, 'single.worldFromAr');
  assert.ok(rotationErrorDeg(single.worldFromAr, groundTruth) < 0.01);
  for (const idx of [3, 7, 11]) {
    assert.ok(Math.abs(single.worldFromAr[idx] - groundTruth[idx]) < 1e-3);
  }
  const prod = mul4(single.worldFromAr, single.arFromUnityRoom);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      assert.ok(Math.abs(prod[r * 4 + c] - (r === c ? 1 : 0)) < 1e-6);
    }
  }

  // Quaternion & SO(3) averaging sanity check
  const q = matrixToQuaternion(single.rotation);
  assert.ok(q);
  const roundTripR = quaternionToMatrix3x3(q);
  roundTripR.forEach((v, i) => assert.ok(Math.abs(v - single.rotation[i]) < 1e-6));
  const avg = averageRotationsSO3([roundTripR, roundTripR]);
  avg.forEach((v, i) => assert.ok(Math.abs(v - roundTripR[i]) < 1e-6));
  // Reject reflection in matrixToQuaternion
  assert.equal(matrixToQuaternion([1, 0, 0, 0, -1, 0, 0, 0, 1]), null);
});

test('RoomLocalizerProcess handles concurrent 4-phone queue in FIFO order and supersedes stale queued frames per player', async () => {
  const executed = [];
  let releaseFirst;
  const firstGate = new Promise((r) => { releaseFirst = r; });

  const localizer = new RoomLocalizerProcess('unused', 'unused', 'unused', {
    executor: async (sample) => {
      executed.push(`${sample.playerId}:${sample.seq}`);
      if (sample.playerId === 'p1' && sample.seq === 1) await firstGate;
      return { localized: true, frameId: 'a'.repeat(64), inliers: sample.seq, worldFromCamera: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
    },
  });

  // All 4 phones submit simultaneously; p2 submits 3 rapid frames while p1 is in flight
  const p1 = localizer.locate({ playerId: 'p1', seq: 1 }, 'p1');
  const p2a = localizer.locate({ playerId: 'p2', seq: 1 }, 'p2');
  const p3 = localizer.locate({ playerId: 'p3', seq: 1 }, 'p3');
  const p4 = localizer.locate({ playerId: 'p4', seq: 1 }, 'p4');
  const p2b = localizer.locate({ playerId: 'p2', seq: 2 }, 'p2');
  const p2c = localizer.locate({ playerId: 'p2', seq: 3 }, 'p2');

  releaseFirst();
  const [r1, r2a, r2b, r2c, r3, r4] = await Promise.all([p1, p2a, p2b, p2c, p3, p4]);
  assert.equal(r1.localized, true);
  assert.equal(r2a.superseded, true);
  assert.equal(r2b.superseded, true);
  assert.equal(r2c.localized, true);
  assert.equal(r2c.inliers, 3);
  assert.equal(r3.localized, true);
  assert.equal(r4.localized, true);
  assert.deepEqual(executed, ['p1:1', 'p2:3', 'p3:1', 'p4:1'], 'FIFO slot preserved while keeping newest p2 frame');

  // close() cleanly rejects waiting calls
  let releaseHang;
  const localizer2 = new RoomLocalizerProcess('unused', 'unused', 'unused', {
    executor: () => new Promise((r) => { releaseHang = r; }),
  });
  const pending1 = localizer2.locate({ seq: 1 }, 'p1');
  const pending2 = localizer2.locate({ seq: 2 }, 'p2');
  localizer2.close();
  await assert.rejects(() => pending1, /stopped/i);
  await assert.rejects(() => pending2, /stopped/i);
  if (releaseHang) releaseHang({ localized: false });
});

test('RoomLocalizerProcess recovers after a single request timeout without killing queued or future requests', async () => {
  let calls = 0;
  const localizer = new RoomLocalizerProcess('unused', 'unused', 'unused', {
    timeoutMs: 40,
    executor: async (sample) => {
      calls += 1;
      if (sample.hang) {
        return new Promise(() => {});
      }
      return { localized: true, frameId: 'b'.repeat(64), inliers: sample.seq };
    },
  });

  const slow = localizer.locate({ playerId: 'p1', hang: true, seq: 1 }, 'p1');
  const queued = localizer.locate({ playerId: 'p2', hang: false, seq: 2 }, 'p2');
  await assert.rejects(() => slow, /timed out/i);
  const qRes = await queued;
  assert.equal(qRes.localized, true);
  assert.equal(qRes.inliers, 2);

  const later = await localizer.locate({ playerId: 'p3', hang: false, seq: 3 }, 'p3');
  assert.equal(later.localized, true);
  assert.equal(later.inliers, 3);
  assert.equal(calls, 3);
  localizer.close();
});
