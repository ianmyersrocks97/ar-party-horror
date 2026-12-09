import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dist = process.env.HAUNT_TEST_DIST || fileURLToPath(new URL('../.room-mapper/dist/', import.meta.url));
const { readRoomAnchors, writeRoomAnchors, RoomAnchorError } = await import(pathToFileURL(path.join(dist, 'room-anchors.js')));

test('room anchors persist by frame and reject stale, corrupt, and invalid updates safely', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'room-anchors-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const frameId = 'a'.repeat(64);
  const otherFrame = 'b'.repeat(64);
  const anchor = { id: 'marker_1', label: '  Doorway  ', position: [1, -2, 3] };

  const empty = readRoomAnchors(root, frameId);
  assert.deepEqual(empty, { version: 1, frameId, revision: 0, anchors: [] });
  const saved = writeRoomAnchors(root, frameId, { frameId, revision: 0, anchors: [anchor] });
  assert.equal(saved.revision, 1);
  assert.equal(saved.frameId, frameId);
  assert.equal(saved.anchors[0].label, 'Doorway');
  assert.deepEqual(readRoomAnchors(root, frameId), saved);

  const file = path.join(root, 'anchors.json');
  const savedBytes = fs.readFileSync(file);
  assert.throws(() => writeRoomAnchors(root, frameId, { frameId, revision: 0, anchors: [] }),
    error => error instanceof RoomAnchorError && error.status === 409);
  assert.deepEqual(fs.readFileSync(file), savedBytes, 'stale revision must preserve persisted bytes');
  assert.throws(() => writeRoomAnchors(root, frameId, { frameId, revision: 1, anchors: [{ ...anchor, position: [1, Infinity, 2] }] }),
    error => error instanceof RoomAnchorError && error.status === 400);
  assert.throws(() => writeRoomAnchors(root, frameId, { frameId, revision: 1, anchors: [anchor, anchor] }),
    error => error instanceof RoomAnchorError && error.status === 400);

  fs.writeFileSync(file, '{broken');
  const corruptBytes = fs.readFileSync(file);
  assert.throws(() => writeRoomAnchors(root, frameId, { frameId, revision: 0, anchors: [] }),
    error => error instanceof RoomAnchorError && error.status === 500);
  assert.deepEqual(fs.readFileSync(file), corruptBytes, 'corrupt metadata must not reset or overwrite');

  fs.writeFileSync(file, JSON.stringify({ ...saved, frameId: otherFrame }));
  const otherFrameBytes = fs.readFileSync(file);
  assert.throws(() => readRoomAnchors(root, frameId), error => error instanceof RoomAnchorError && error.status === 409);
  assert.throws(() => writeRoomAnchors(root, frameId, { frameId, revision: 0, anchors: [] }),
    error => error instanceof RoomAnchorError && error.status === 409);
  assert.deepEqual(fs.readFileSync(file), otherFrameBytes, 'wrong-frame metadata must fail closed');
});
