import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openRoom, start } from './support/wave13-room.mjs';

const MB_ROOT = process.env.HAUNT_MOTIONBRICKS_ROOT || 'D:\\External Tools\\motionbricks';
const HAS_REAL_MB =
  fs.existsSync(`${MB_ROOT}\\.venv\\Scripts\\python.exe`) &&
  fs.existsSync(`${MB_ROOT}\\motionbricks\\assets\\onnx\\soma\\mmm_v6_soma_fp16.onnx`) &&
  fs.statSync(`${MB_ROOT}\\motionbricks\\assets\\onnx\\soma\\mmm_v6_soma_fp16.onnx`).size > 10_000_000;

test('MotionBricks bridge defaults safely to offline fallback without GPU dependency', async (t) => {
  const room = await openRoom(t, 'minotaur', { motionBricks: false });
  const res = await fetch(`http://127.0.0.1:${room.port}/api/unified/motionbricks/status`);
  assert.equal(res.status, 200);
  const status = await res.json();
  assert.equal(status.enabled, false);
  assert.equal(status.ready, false);
  assert.equal(status.engine, 'offline-fallback');
});

const requireCuda = process.env.HAUNT_REQUIRE_CUDA === '1';
test('MotionBricks live sidecar streams real 188-byte SOMA poses over Socket.IO and halts on ALL-STOP', { skip: !HAS_REAL_MB && !requireCuda }, async (t) => {
  assert.ok(HAS_REAL_MB, 'Missing MotionBricks environment or SOMA model');
  const room = await openRoom(t, 'minotaur', {
    motionBricks: true,
    motionBricksRoot: MB_ROOT,
    tickMs: 50,
    now: () => Date.now(),
  });

  // Wait for real ONNX model to finish loading in sidecar (up to 90s for cold load).
  const deadline = Date.now() + 90_000;
  let status = null;
  while (Date.now() < deadline) {
    const res = await fetch(`http://127.0.0.1:${room.port}/api/unified/motionbricks/status`);
    status = await res.json();
    if (status.ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(status && status.ready, `sidecar failed to become ready: ${JSON.stringify(status)}`);
  assert.match(status.engine, /^motionbricks-soma-fp16:/);
  if (requireCuda) assert.equal(status.engine, 'motionbricks-soma-fp16:cuda');

  const host = await room.join('Alex');
  await host.phase('begin', 'PREP');

  const poseDeadline = Date.now() + 15_000;
  const poseEvents = () => host.events.filter((e) => e.event === 'monsterPoses');
  while (Date.now() < poseDeadline && poseEvents().length === 0) {
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(poseEvents().length > 0, 'expected live monsterPoses packet from MotionBricks sidecar');
  const pkt = poseEvents()[0].body;
  assert.equal(pkt.engine, status.engine);
  assert.ok(Array.isArray(pkt.monsters) && pkt.monsters.length >= 1);
  const boss = pkt.monsters.find((m) => m.id === 'boss');
  assert.ok(boss, 'expected boss pose in monsterPoses');
  const raw = Buffer.from(boss.b64, 'base64');
  assert.equal(raw.length, 188, 'expected compact 188-byte SOMA 23-bone pose frame');

  // ALL-STOP must immediately halt further monster pose broadcasts.
  room.server.unified.triggerUnifiedAllStop('test', 'safety-check');
  await new Promise((r) => setTimeout(r, 250));
  const countAfterStop = poseEvents().length;
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(poseEvents().length, countAfterStop, 'monsterPoses must stop during ALL-STOP');
});

test('sidecar inference errors immediately retire the live engine', async () => {
  const { MotionBricksBridge } = await import('../dist/motionbricks-bridge.js');
  const bridge = new MotionBricksBridge({ enabled: false, log: () => {}, onPacket: () => {} });
  bridge.proc = { killed: false };
  bridge.handleLine(JSON.stringify({ type: 'ready', engine: 'motionbricks-soma-fp16:cuda' }));
  assert.equal(bridge.isReady(), true);
  bridge.handleLine(JSON.stringify({ type: 'error', message: 'CUDA generation failed' }));
  assert.equal(bridge.isReady(), false);
  assert.equal(bridge.getStatus().engine, 'offline-fallback');
  assert.equal(bridge.getStatus().lastError, 'CUDA generation failed');
});

test('MotionBricks keeps late pose tags tied to the original request and off the phone wire', async () => {
  const { MotionBricksBridge } = await import('../dist/motionbricks-bridge.js');
  const requests = [], replies = [];
  const bridge = new MotionBricksBridge({
    enabled: false, log: () => {},
    onPacket: (packet, tag) => replies.push({ packet, tag }),
  });
  // Simulate a sidecar which takes longer than the two-second timeout.
  bridge.proc = { stdin: { writable: true, write: line => requests.push(JSON.parse(line)) } };
  bridge.handleLine(JSON.stringify({ type: 'ready' }));
  const monsters = [{ id: 'boss' }];
  bridge.step('room', 1000, false, monsters, 'R1:0');
  bridge.step('room', 3100, false, monsters, 'R2:1');
  assert.deepEqual(requests.map(r => r.tag), ['R1:0', 'R2:1']);
  const echo = req => bridge.handleLine(JSON.stringify({
    type: 'poses', serverTimeMs: req.nowMs, tag: req.tag, monsters,
  }));
  echo(requests[0]);
  bridge.step('room', 3200, false, monsters, 'R2:1');
  assert.equal(requests.length, 2, 'an old reply must not release the new request');
  echo(requests[1]);
  bridge.step('room', 3300, false, monsters);
  echo(requests[2]);
  assert.deepEqual(replies.map(r => r.tag), ['R1:0', 'R2:1', undefined]);
  for (const { packet } of replies) assert.equal('tag' in packet, false);
});

test('MotionBricksBridge survives sidecar crash / EPIPE without throwing unhandled error (N3)', async () => {
  const { MotionBricksBridge } = await import('../dist/motionbricks-bridge.js');
  const bridge = new MotionBricksBridge({
    enabled: false,
    onPacket: () => {},
    log: () => {},
  });
  // Calling step safely while stopped or after close must never throw.
  bridge.step('r1', Date.now(), false, [{ id: 'boss', key: 'minotaur', position: [0, 0, 0], targetPosition: [0, 0, 1], stunned: false, alert: false, style: 'stalk' }]);
  assert.equal(bridge.isReady(), false);
  bridge.close();
});
