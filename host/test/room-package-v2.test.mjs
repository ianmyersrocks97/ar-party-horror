import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  ROOM_PACKAGE_V2_SCHEMA_VERSION,
  validateRoomPackageV2,
  isStrictRigidMatrix4x4,
  invertRigid4x4,
  multiply4x4,
  migrateRoomPackageV1ToV2,
  roomPackageV2FromSandboxLayout,
  landmarksFromAnchorMap,
  identity4x4,
} from '../dist/room-package-v2.js';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const contract = require(resolve(repoRoot, 'gameplay-dev/minotaur-scene/sandbox/contract.cjs'));

const HEX_A = 'a'.repeat(64);
const HEX_B = 'b'.repeat(64);
const HEX_C = 'c'.repeat(64);

function sampleV2() {
  const reconToRoom = [
    [1, 0, 0, 1.5],
    [0, 0, -1, 0.25],
    [0, 1, 0, -0.5],
    [0, 0, 0, 1],
  ];
  return {
    schemaVersion: ROOM_PACKAGE_V2_SCHEMA_VERSION,
    version: '2.0',
    roomId: 'house-living-room',
    frameId: HEX_A,
    mapRevision: 2,
    jobId: 'job-01',
    setId: 'set-01',
    reconstructionBackend: 'mapanything-apache',
    units: 'meters',
    metersPerUnit: 1,
    scaleConfidence: 0.92,
    coordinateSystem: 'right-handed; +X right; +Y up; -Z forward',
    up: [0, 1, 0],
    matrixConvention: 'row-major nested 4x4; column vectors; left multiplication',
    reconstructionToRoom: reconToRoom,
    roomToReconstruction: invertRigid4x4(reconToRoom),
    roomToARWorld: null,
    bounds: { min: [0, 0, 0], max: [12, 3.2, 10] },
    actorClearanceMeters: 0.3,
    assets: {
      visual: { path: 'scene.glb', sha256: HEX_A, bytes: 2048 },
      collision: { path: 'collision.glb', sha256: HEX_B, bytes: 1024 },
      occlusion: { path: 'occlusion.glb', sha256: HEX_C, bytes: 1024 },
      cameras: null,
      frames: null,
      localizationIndex: null,
    },
    landmarks: [
      { id: 'lm-door', kind: 'door', label: 'Front door', position: [1, 1, 0.1], rotation: [0, 0, 0, 1], normal: [0, 0, 1], bounds: null, confidence: 0.95, source: 'detected', excludeFromLocalization: false },
      { id: 'lm-corner', kind: 'corner', label: 'NW corner', position: [0.2, 1.5, 0.2], rotation: [0, 0, 0, 1], normal: null, bounds: null, confidence: 0.9, source: 'detected', excludeFromLocalization: false },
      { id: 'lm-light', kind: 'light_fixture', label: 'Ceiling lamp', position: [5, 3, 5], rotation: [0, 0, 0, 1], normal: [0, -1, 0], bounds: null, confidence: 0.88, source: 'detected', excludeFromLocalization: false },
      { id: 'lm-window', kind: 'window', label: 'East window', position: [11.9, 1.4, 4], rotation: [0, 0, 0, 1], normal: [-1, 0, 0], bounds: null, confidence: 0.8, source: 'detected', excludeFromLocalization: false },
      { id: 'lm-mirror', kind: 'mirror', label: 'Hall mirror', position: [3, 1.4, 0.05], rotation: [0, 0, 0, 1], normal: [0, 0, 1], bounds: null, confidence: 0.85, source: 'detected', excludeFromLocalization: true },
      { id: 'lm-surface', kind: 'surface', label: 'Coffee table', position: [5, 0.45, 4], rotation: [0, 0, 0, 1], normal: [0, 1, 0], bounds: { min: [4, 0, 3.5], max: [6, 0.45, 4.5] }, confidence: 0.9, source: 'host_placed', excludeFromLocalization: false },
      { id: 'lm-vent', kind: 'vent', label: 'Floor vent', position: [2, 0.05, 8], rotation: [0, 0, 0, 1], normal: [0, 1, 0], bounds: null, confidence: 0.7, source: 'migrated_anchor', excludeFromLocalization: false },
      { id: 'lm-custom', kind: 'custom', label: 'Ritual spot', position: [6, 0, 6], rotation: [0, 0, 0, 1], normal: null, bounds: null, confidence: 1, source: 'host_placed', excludeFromLocalization: false },
    ],
    nodeBindings: [
      { nodeId: 'hall', landmarkId: 'lm-door', position: [1, 0, 1], enterRadiusMeters: 1.5, exitHysteresisMeters: 0.4, forbidden: false, role: 'spawn', source: 'auto_landmark' },
      { nodeId: 'tribute-door', landmarkId: 'lm-custom', position: [6, 0, 6], enterRadiusMeters: 1.5, exitHysteresisMeters: 0.4, forbidden: false, role: 'tribute_door', source: 'host_placed' },
    ],
    tracking: {
      relocalizationMethod: 'xfeat-lightglue-pnp',
      readiness: 'pc_verified',
      physicalPhoneQualified: false,
    },
    physicsReadiness: 'unqualified',
    sourceClips: [{ clipId: 'clip-1', sha256: HEX_A, bytes: 4096 }],
  };
}

test('RoomPackage v2 JSON schema exists and parses cleanly', () => {
  const schemaPath = resolve(repoRoot, 'shared/room-package-v2.schema.json');
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  assert.equal(schema.$schema, 'http://json-schema.org/draft-07/schema#');
  assert.equal(schema.properties.schemaVersion.const, ROOM_PACKAGE_V2_SCHEMA_VERSION);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.roomToARWorld, { type: 'null' });
});

test('RoomPackage v2 validates full round-trip with all landmark kinds and separate asset hashes', () => {
  const pkg = sampleV2();
  const roundTrip = JSON.parse(JSON.stringify(pkg));
  const validated = validateRoomPackageV2(roundTrip);
  assert.equal(validated.version, '2.0');
  assert.equal(validated.roomToARWorld, null);
  assert.equal(validated.landmarks.length, 8);
  assert.equal(validated.nodeBindings.length, 2);
  assert.equal(validated.assets.visual.sha256, HEX_A);
  assert.equal(validated.assets.collision.sha256, HEX_B);
  assert.equal(validated.assets.occlusion.sha256, HEX_C);
  assert.equal(isStrictRigidMatrix4x4(validated.reconstructionToRoom), true);
  assert.equal(isStrictRigidMatrix4x4(validated.roomToReconstruction), true);
  const prod = multiply4x4(validated.reconstructionToRoom, validated.roomToReconstruction);
  const id = identity4x4();
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      assert.ok(Math.abs(prod[r][c] - id[r][c]) < 1e-6);
    }
  }
});

test('RoomPackage v2 rejects reflections, scaled matrices, non-orthogonal transforms, non-null roomToARWorld, unsafe paths, non-commercial backends, and dangling refs', () => {
  // Reflection det = -1
  const reflection = sampleV2();
  reflection.reconstructionToRoom = [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  reflection.roomToReconstruction = [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  assert.throws(() => validateRoomPackageV2(reflection), /rigid/i);

  // Scaled matrix diag(2,2,2)
  const scaled = sampleV2();
  scaled.reconstructionToRoom = [[2, 0, 0, 0], [0, 2, 0, 0], [0, 0, 2, 0], [0, 0, 0, 1]];
  scaled.roomToReconstruction = [[0.5, 0, 0, 0], [0, 0.5, 0, 0], [0, 0, 0.5, 0], [0, 0, 0, 1]];
  assert.throws(() => validateRoomPackageV2(scaled), /rigid/i);

  // Mismatched inverse
  const badInv = sampleV2();
  badInv.roomToReconstruction = identity4x4();
  assert.throws(() => validateRoomPackageV2(badInv), /inverse/i);

  // Non-null roomToARWorld
  const withAr = sampleV2();
  withAr.roomToARWorld = identity4x4();
  assert.throws(() => validateRoomPackageV2(withAr));

  // Non-commercial backend
  const nonComm = sampleV2();
  nonComm.reconstructionBackend = 'room-splat';
  assert.throws(() => validateRoomPackageV2(nonComm));

  // Dangling landmarkId
  const dangling = sampleV2();
  dangling.nodeBindings[0].landmarkId = 'no-such-landmark';
  assert.throws(() => validateRoomPackageV2(dangling), /unknown landmarkId/i);

  // Unsafe path traversal
  const traversal = sampleV2();
  traversal.assets.visual.path = '../evil.glb';
  assert.throws(() => validateRoomPackageV2(traversal), /POSIX path/i);
});

test('migrateRoomPackageV1ToV2 migrates unit and scaled v1 packages and rejects reflected v1 transforms', () => {
  const v1Unit = {
    version: '1.0',
    roomId: 'room-1',
    setId: 'set-1',
    jobId: 'job-1',
    revision: 3,
    reconstructionBackend: 'mapanything-apache',
    sourceClips: [{ clipId: 'clip-1', sha256: HEX_A, bytes: 1000 }],
    units: 'estimated_reconstruction_units',
    scaleConfidence: null,
    reconstructionToRoom: [[1, 0, 0, 2], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]],
    roomToReconstruction: [[1, 0, 0, -2], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]],
    roomToARWorld: null,
    assets: { visual: 'scene.glb', collision: null, occlusion: null, cameras: 'cameras.json', frames: 'frames.json' },
    assetChecksums: { 'scene.glb': HEX_A, 'cameras.json': HEX_B, 'frames.json': HEX_C },
  };
  const v2 = migrateRoomPackageV1ToV2(v1Unit, { assetSizes: { 'scene.glb': 5000, 'cameras.json': 300, 'frames.json': 200 } });
  assert.equal(v2.version, '2.0');
  assert.equal(v2.units, 'meters');
  assert.equal(v2.roomToARWorld, null);
  assert.equal(v2.assets.visual.bytes, 5000);
  assert.equal(v2.provenance.migratedFromVersion, '1.0');
  assert.equal(isStrictRigidMatrix4x4(v2.reconstructionToRoom), true);

  // Positive scaled v1 with metersPerUnit
  const v1Scaled = {
    ...v1Unit,
    reconstructionToRoom: [[2, 0, 0, 4], [0, 2, 0, 2], [0, 0, 2, -6], [0, 0, 0, 1]],
  };
  assert.throws(() => migrateRoomPackageV1ToV2(v1Scaled), /metersPerUnit/i);
  const v2Scaled = migrateRoomPackageV1ToV2(v1Scaled, { metersPerUnit: 0.5 });
  assert.equal(isStrictRigidMatrix4x4(v2Scaled.reconstructionToRoom), true);
  assert.deepEqual(
    v2Scaled.reconstructionToRoom.map((r) => r[3]),
    [2, 1, -3, 1],
  );

  // Reflection v1 rejected
  const v1Reflected = {
    ...v1Unit,
    reconstructionToRoom: [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]],
  };
  assert.throws(() => migrateRoomPackageV1ToV2(v1Reflected), /reflection/i);
});

test('roomPackageV2FromSandboxLayout reconciles both Minotaur sandbox layouts', () => {
  for (const layout of contract.layouts) {
    const pkg = roomPackageV2FromSandboxLayout(layout);
    assert.equal(pkg.roomId, layout.roomId);
    assert.equal(pkg.frameId, layout.frameId);
    assert.equal(pkg.nodeBindings.length, 11);
    assert.equal(pkg.landmarks.length, 11);
    assert.equal(pkg.nodeBindings.find((b) => b.nodeId === 'tribute-door').role, 'tribute_door');
    assert.equal(pkg.nodeBindings.find((b) => b.nodeId === 'cellar-mouth').forbidden, true);
    assert.equal(pkg.roomToARWorld, null);
  }
});

test('landmarksFromAnchorMap converts anchor-schema anchors and excludes mirrors from localization', () => {
  const landmarks = landmarksFromAnchorMap({
    anchors: [
      { id: randomUUID(), type: 'door', name: 'Main door', position: { x: 1, y: 0, z: 2 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      { id: randomUUID(), type: 'mirror', name: 'Wall mirror', position: { x: 2, y: 1.5, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    ],
  });
  assert.equal(landmarks.length, 2);
  assert.equal(landmarks[0].kind, 'door');
  assert.equal(landmarks[0].excludeFromLocalization, false);
  assert.equal(landmarks[1].kind, 'mirror');
  assert.equal(landmarks[1].excludeFromLocalization, true);
  assert.equal(landmarks[1].source, 'migrated_anchor');
});
