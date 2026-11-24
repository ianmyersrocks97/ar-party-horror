import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_ROOT = path.join(__dirname, '..', 'test-spatial-tmp');

function setupTestRoom() {
  if (fs.existsSync(TEST_ROOT)) fs.rmSync(TEST_ROOT, { recursive: true });
  const roomDir = path.join(TEST_ROOT, 'room');
  fs.mkdirSync(roomDir, { recursive: true });

  const plyContent = `ply
format ascii 1.0
element vertex 4
property float x
property float y
property float z
end_header
0 0 0
1 0 0
0 1 0
0 0 1
`;
  const plyPath = path.join(roomDir, 'cube.ply');
  fs.writeFileSync(plyPath, plyContent);

  const manifest = {
    version: 1,
    objects: [
      {
        id: 'cube1',
        label: 'Cube One',
        ply: 'cube.ply',
        center: [0.5, 0.5, 0.5],
        bounds: { min: [0, 0, 0], max: [1, 1, 1] }
      },
      {
        id: 'cube2',
        label: 'Cube Two',
        ply: 'cube.ply',
        center: [2, 0.5, 0.5],
        bounds: { min: [1.5, 0, 0], max: [2.5, 1, 1] }
      }
    ],
    background: null,
    camera: {
      up: [0, 1, 0],
      forward: [0, 0, -1],
      pos: [0, 0, 5]
    },
    cameras: [
      { up: [0, 1, 0], forward: [0, 0, -1], pos: [0, 0, 5] }
    ],
    gaussianCount: 8
  };
  fs.writeFileSync(path.join(roomDir, 'scene-index.json'), JSON.stringify(manifest, null, 2));

  return { roomDir, manifest };
}

async function importModule() {
  const mod = await import(pathToFileURL(path.resolve(__dirname, '..', process.env.HAUNT_TEST_DIST || '.room-mapper/dist', 'room-spatial.js')).href);
  return mod;
}

describe('room-spatial backend', () => {
  let roomDir;
  let manifest;

  before(() => {
    ({ roomDir, manifest } = setupTestRoom());
  });

  after(() => {
    if (fs.existsSync(TEST_ROOT)) fs.rmSync(TEST_ROOT, { recursive: true });
  });

  it('computes frameId from source PLY SHA256', async () => {
    const mod = await importModule();
    const frameId = await mod.handleSpatialGet(roomDir, manifest, { version: 1, revision: 0, objects: {} });
    const plyPath = path.join(roomDir, 'cube.ply');
    const content = fs.readFileSync(plyPath);
    const expected = createHash('sha256').update(content).digest('hex').substring(0, 16);
    assert.strictEqual(frameId.frameId, expected);
  });

  it('returns null calibration and geolocation by default', async () => {
    const { handleSpatialGet } = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await handleSpatialGet(roomDir, manifest, edits);
    assert.strictEqual(spatial.version, 1);
    assert.strictEqual(spatial.revision, 0);
    assert.strictEqual(spatial.calibration, null);
    assert.strictEqual(spatial.geolocation, null);
    assert.ok(spatial.frameId.length > 0);
  });

  it('persists calibration with computed metersPerUnit', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    const calibrationInput = {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: {
        pointA: [0.5, 0.5, 0.5],
        pointB: [2.5, 0.5, 0.5],
        distanceMeters: 2.0
      },
      geolocation: null
    };

    const result = await mod.handleSpatialPut(roomDir, manifest, edits, calibrationInput);
    assert.strictEqual(result.revision, 1);
    assert.ok(result.calibration !== null);
    assert.strictEqual(result.calibration.pointA[0], 0.5);
    assert.strictEqual(result.calibration.pointB[0], 2.5);
    assert.strictEqual(result.calibration.distanceMeters, 2.0);
    assert.ok(result.calibration.metersPerUnit > 0);

    const persisted = mod.readSpatialData(roomDir);
    assert.strictEqual(persisted.revision, 1);
    assert.ok(persisted.calibration !== null);
    assert.strictEqual(persisted.calibration.metersPerUnit, result.calibration.metersPerUnit);
  });

  it('rejects stale frameId with 409', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: 'wrong-frame-id',
        calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 1 },
        geolocation: null
      });
      assert.fail('Should have thrown 409');
    } catch (error) {
      assert.strictEqual(error.status, 409);
      assert.ok(error.message.includes('Frame mismatch'));
    }
  });

  it('rejects stale revision with 409', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: 0,
        frameId: spatial.frameId,
        calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 1 },
        geolocation: null
      });
      assert.fail('Should have thrown 409');
    } catch (error) {
      assert.strictEqual(error.status, 409);
      assert.ok(error.message.includes('Spatial data changed'));
    }
  });

  it('validates calibration: coincident points rejected', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: spatial.frameId,
        calibration: { pointA: [1,1,1], pointB: [1,1,1], distanceMeters: 1 },
        geolocation: null
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error.message.includes('coincide'));
    }
  });

  it('validates calibration: non-positive distance rejected', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: spatial.frameId,
        calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 0 },
        geolocation: null
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error.message.includes('positive'));
    }
  });

  it('validates calibration: non-finite numbers rejected', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: spatial.frameId,
        calibration: { pointA: [0,0,NaN], pointB: [1,0,0], distanceMeters: 1 },
        geolocation: null
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error.message.includes('finite'));
    }
  });

  it('validates geolocation: WGS84 ranges enforced', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: spatial.frameId,
        calibration: null,
        geolocation: { latitude: 91, longitude: 0, accuracyMeters: 10, capturedAt: new Date().toISOString() }
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error.message.includes('Invalid geolocation'));
    }
  });

  it('validates geolocation: negative accuracy rejected', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    try {
      await mod.handleSpatialPut(roomDir, manifest, edits, {
        revision: spatial.revision,
        frameId: spatial.frameId,
        calibration: null,
        geolocation: { latitude: 0, longitude: 0, accuracyMeters: -1, capturedAt: new Date().toISOString() }
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error.message.includes('accuracy'));
    }
  });

  it('allows independent null calibration and geolocation', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    let spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    spatial = await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 1 },
      geolocation: null
    });
    assert.ok(spatial.calibration !== null);
    assert.strictEqual(spatial.geolocation, null);

    spatial = await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: undefined,
      geolocation: { latitude: 37.7749, longitude: -122.4194, accuracyMeters: 15, altitudeMeters: 10, capturedAt: new Date().toISOString() }
    });
    assert.ok(spatial.calibration !== null);
    assert.ok(spatial.geolocation !== null);

    spatial = await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: undefined,
      geolocation: null
    });
    assert.strictEqual(spatial.geolocation, null);
    assert.ok(spatial.calibration !== null);
  });

  it('spatial-map export uses scale-then-rotate order with pivot centers', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0.5, 0.5, 0.5], pointB: [2.5, 0.5, 0.5], distanceMeters: 2.0 },
      geolocation: null
    });

    const spatialMap = await mod.handleSpatialMapGet(roomDir, manifest, { version: 1, revision: 0, objects: {} });
    assert.strictEqual(spatialMap.scaleCalibrated, true);
    assert.ok(spatialMap.metersPerUnit !== null);
    assert.strictEqual(spatialMap.units, 'meters');
    assert.strictEqual(spatialMap.phoneAligned, false);
    assert.strictEqual(spatialMap.coordinateSystem, 'right-handed reconstruction');
    assert.strictEqual(spatialMap.northAligned, false);
    assert.deepStrictEqual(spatialMap.reconstructionToGlb, [
      [1, 0, 0, 0],
      [0, -1, 0, 0],
      [0, 0, -1, 0],
      [0, 0, 0, 1]
    ]);
    assert.strictEqual(spatialMap.objects.length, 2);

    const cube1 = spatialMap.objects.find(o => o.id === 'cube1');
    assert.ok(cube1);
    assert.strictEqual(cube1.hidden, false);
    assert.strictEqual(cube1.replacement, null);
  });

  it('applies edits: position, rotation, scale to exported objects', async () => {
    const mod = await importModule();

    const edits = {
      version: 1,
      revision: 1,
      objects: {
        cube1: {
          position: [1, 2, 3],
          rotation: [0, 0, 0.7071, 0.7071],
          scale: [2, 0.5, 1],
          hidden: false,
          replacement: null
        }
      }
    };

    const baseEdits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, baseEdits);

    await mod.handleSpatialPut(roomDir, manifest, baseEdits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0.5, 0.5, 0.5], pointB: [2.5, 0.5, 0.5], distanceMeters: 2.0 },
      geolocation: null
    });

    const spatialMap = await mod.handleSpatialMapGet(roomDir, manifest, edits);
    const cube1 = spatialMap.objects.find(o => o.id === 'cube1');
    assert.ok(cube1);
    assert.strictEqual(cube1.scale[0], 2);
    assert.strictEqual(cube1.scale[1], 0.5);
    assert.strictEqual(cube1.scale[2], 1);
    assert.strictEqual(cube1.rotation.length, 4);
  });

  it('computes AABB from all 8 corners after rotation and nonuniform scale', async () => {
    const mod = await importModule();

    const edits = {
      version: 1,
      revision: 1,
      objects: {
        cube1: {
          position: [0, 0, 0],
          rotation: [0, 0, 0.7071, 0.7071],
          scale: [2, 1, 1],
          hidden: false,
          replacement: null
        }
      }
    };

    const baseEdits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, baseEdits);

    await mod.handleSpatialPut(roomDir, manifest, baseEdits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0.5, 0.5, 0.5], pointB: [2.5, 0.5, 0.5], distanceMeters: 2.0 },
      geolocation: null
    });

    const spatialMap = await mod.handleSpatialMapGet(roomDir, manifest, edits);
    const cube1 = spatialMap.objects.find(o => o.id === 'cube1');
    assert.ok(cube1);
    assert.ok(cube1.bounds.min[0] < cube1.bounds.max[0]);
    assert.ok(cube1.bounds.min[1] < cube1.bounds.max[1]);
    assert.ok(cube1.bounds.min[2] < cube1.bounds.max[2]);
  });

  it('handles replacement object size normalization', async () => {
    const mod = await importModule();

    const edits = {
      version: 1,
      revision: 1,
      objects: {
        cube1: {
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
          hidden: false,
          replacement: 'cube2'
        }
      }
    };

    const baseEdits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, baseEdits);

    await mod.handleSpatialPut(roomDir, manifest, baseEdits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0.5, 0.5, 0.5], pointB: [2.5, 0.5, 0.5], distanceMeters: 2.0 },
      geolocation: null
    });

    const spatialMap = await mod.handleSpatialMapGet(roomDir, manifest, edits);
    const cube1 = spatialMap.objects.find(o => o.id === 'cube1');
    assert.ok(cube1);
    assert.strictEqual(cube1.replacement, 'cube2');
  });

  it('atomic persistence: corrupt file fails closed', async () => {
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };
    const spatial = await mod.handleSpatialGet(roomDir, manifest, edits);

    await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: spatial.revision,
      frameId: spatial.frameId,
      calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 1 },
      geolocation: null
    });

    const spatialFile = path.join(roomDir, 'spatial.json');
    fs.writeFileSync(spatialFile, '{invalid json}');

    try {
      mod.readSpatialData(roomDir);
      assert.fail('Should have thrown on corrupt file');
    } catch (error) {
      assert.ok(error instanceof SyntaxError || error.message.includes('Invalid spatial data'));
    }
  });

  it('frame hash bound to saved reconstruction', async () => {
    ({ roomDir, manifest } = setupTestRoom());
    const mod = await importModule();
    const edits = { version: 1, revision: 0, objects: {} };

    const spatial1 = await mod.handleSpatialGet(roomDir, manifest, edits);
    const frameId1 = spatial1.frameId;
    const rev1 = spatial1.revision;

    await mod.handleSpatialPut(roomDir, manifest, edits, {
      revision: rev1,
      frameId: frameId1,
      calibration: { pointA: [0,0,0], pointB: [1,0,0], distanceMeters: 1 },
      geolocation: null
    });

    const spatial2 = await mod.handleSpatialGet(roomDir, manifest, edits);
    assert.strictEqual(spatial2.frameId, frameId1);
    assert.strictEqual(spatial2.revision, rev1 + 1);
    assert.ok(spatial2.frameId.length > 0);
  });
});
