import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import WebSocket from 'ws';
import { createAtmosphere } from '../dist/atmosphere.js';
import { registerRoomLocationRoutes } from '../dist/location-routes.js';
import { createUnifiedLanServer } from '../dist/unified-haunt.js';

test('room light is the median across phones, and a phone that stops reporting stops counting', () => {
  const a = createAtmosphere(() => 0);
  for (let t = 0; t <= 2000; t += 500) {
    a.report('lamp', { level: 0.95, colorTempK: 2700 }, t);
    a.report('corner', { level: 0.1, colorTempK: 6000 }, t);
    a.report('middle', { level: t === 1000 ? 1 : 0.4, colorTempK: 4000 }, t); // one spike inside the window
  }
  const m = a.tick('', 2000);
  assert.equal(m.roomBaseline, 0.4);
  assert.equal(m.roomColorTempK, 4000);
  a.report('corner', { level: 0.1, colorTempK: 6000 }, 6000);
  assert.equal(a.tick('', 6000).roomBaseline, 0.1);
});

test('scares are announced ahead, start with a new round only, and end the moment play stops', () => {
  const a = createAtmosphere(() => 0.5);
  assert.equal(a.tick('', 0).override, null);
  assert.equal(a.trigger('blackout', 0), null, 'never in the lobby');
  const start = a.tick('R1', 1000);
  assert.equal(start.override.effect, 'blackout');
  assert.ok(start.override.startsAtMs > 1000, 'phones hear about it before it starts');
  assert.ok(start.override.blackoutFactor >= 0.2, 'players can still see where they walk');
  assert.equal(a.tick('', 1100).override, null, 'ALL-STOP or pause');
  assert.equal(a.tick('R1', 90000).override, null, 'resuming is not a scare');
  assert.equal(a.tick('R1', 90100), null, 'nothing new, nothing sent');
  assert.equal(a.tick('R1', 100001).override.effect, 'blackout', 'the schedule goes on after a grace period');
  assert.equal(a.tick('', 101000).override, null);
  assert.equal(a.tick('R2', 102000).override.effect, 'blackout', 'a new round opens dark');
});

// Unity poses: rotation about +Y by `deg`, position p. Row-major.
const yaw = (deg, p) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, 0, s, p[0], 0, 1, 0, p[1], -s, 0, c, p[2], 0, 0, 0, 1]; };
const mul = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((n, k) => n + a[(i >> 2) * 4 + k] * b[k * 4 + i % 4], 0));
const flipY = (m) => { const c = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; return mul(mul(c, m), c); };
const inverse = (m) => { const r = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]], p = [m[3], m[7], m[11]]; const t = [0, 1, 2].map((i) => -(r[i * 3] * p[0] + r[i * 3 + 1] * p[1] + r[i * 3 + 2] * p[2])); return [r[0], r[1], r[2], t[0], r[3], r[4], r[5], t[1], r[6], r[7], r[8], t[2], 0, 0, 0, 1]; };

test('a phone that never recognises the dark room lands in the same place as the phone that taught the marker', async () => {
  const frame = 'b'.repeat(64), output = mkdtempSync(join(tmpdir(), 'haunt-marker-'));
  mkdirSync(join(output, 'room'));
  writeFileSync(join(output, 'room/scene-index.json'), JSON.stringify({ sourcePlySha256: frame }));
  writeFileSync(join(output, 'localization-index.npz'), 'x');
  // Truth: the map uses 0.5 m units. Each phone's AR origin sits somewhere else in the room, in metres.
  const unit = 0.5, originA = yaw(35, [1, 1.2, -2]), originB = yaw(-110, [-0.7, 1.5, 0.4]);
  let marker = yaw(80, [2, 1.1, 1.5]), dark = false, time = 1e6;
  const app = express(); app.use(express.json());
  const routes = registerRoomLocationRoutes(app, {
    appRoot: 'unused', now: () => time, resolveMap: () => ({ output, partyId: 'p' }), stopParty() {},
    localizerFactory: () => ({ close() {}, async locate(sample) {
      if (dark) return { localized: false, reason: 'too dark' };
      const m = mul(originA, sample.arCameraMatrix); for (const i of [3, 7, 11]) m[i] /= unit;
      return { localized: true, frameId: frame, worldFromCamera: flipY(m), inliers: 90, medianReprojectionPixels: 1 };
    } }),
  });
  const server = createServer(app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/captures/s/map-jobs/j/tracking`;
  const post = async (path, body, token = 't') => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
  const see = async (phone, origin) => { let last; for (let i = 0; i < 3; i++) { time += 400; last = await post(`/${phone.trackerId}/marker`, { frameId: frame, sampledAtMs: time, arMarkerMatrix: mul(inverse(origin), marker) }, phone.token); assert.equal(last.status, 200); } return last.data; };
  let seq = 0;
  const locate = async (phone) => { let last; for (const x of [0, 0.4, 0.8]) { time += 1000; last = await post(`/${phone.trackerId}/localize`, { frameId: frame, sequence: seq++, sampledAtMs: time, jpegBase64: 'AAAA', width: 640, height: 480, intrinsics: [500, 0, 320, 0, 500, 240, 0, 0, 1], arCameraMatrix: yaw(10, [x, 0, 0]) }, phone.token); } return last.data; };
  // Where a real point of the room lands, in map units, seen through a returned alignment.
  const place = (alignment, origin, p) => { const ar = mul(inverse(origin), yaw(0, p)); const m = mul(alignment.unityWorldFromAr, ar); return [m[3], m[7], m[11]]; };
  const near = (a, b, tolerance = 1e-3) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tolerance, `${a} vs ${b}`));
  try {
    const a = (await post('/sessions', { name: 'A' })).data, b = (await post('/sessions', { name: 'B' })).data;
    assert.equal((await post(`/${a.trackerId}/marker`, { frameId: frame, sampledAtMs: time, arMarkerMatrix: yaw(0, [0, 0, 1]) }, b.token)).status, 401);
    time += 400;
    assert.equal((await see(b, originB)).localized, false, 'nobody has taught the marker yet');
    const lit = await locate(a); assert.equal(lit.localized, true); assert.equal(lit.holdMs, 30000);
    await see(a, originA); assert.ok(existsSync(join(output, 'room/room-marker.json')));
    dark = true;
    const snap = await see(b, originB);
    assert.equal(snap.localized, true); assert.equal(snap.source, 'marker'); assert.equal(snap.holdMs, 180000);
    const point = [0.3, 0.9, 2.2];
    near(place(snap, originB, point), point.map((v) => v / unit));
    near(place(lit, originA, point), point.map((v) => v / unit));
    // The server trusts the snap too, and still does two minutes later.
    time += 120000;
    const pose = await post(`/${b.trackerId}/pose`, { frameId: frame, sequence: 1, sampledAtMs: time, trackingState: 'tracking', arPosition: [0, 0, 0] }, b.token);
    assert.equal(pose.status, 401, 'an idle phone session still expires after a minute');
    // Somebody moves the marker: a phone that knows where it is teaches the new place.
    dark = false; marker = yaw(10, [-1, 1.4, 2]);
    const c = (await post('/sessions', { name: 'C' })).data;
    await locate(c); const before = readFileSync(join(output, 'room/room-marker.json'), 'utf8'); await see(c, originA);
    assert.notEqual(readFileSync(join(output, 'room/room-marker.json'), 'utf8'), before);
    dark = true;
    const d = (await post('/sessions', { name: 'D' })).data;
    near(place(await see(d, originB), originB, point), point.map((v) => v / unit));
    // The lock survives the dark while the phone keeps reporting.
    let state;
    for (let i = 0; i < 6; i++) { time += 25000; state = (await post(`/${d.trackerId}/pose`, { frameId: frame, sequence: i, sampledAtMs: time, trackingState: 'tracking', arPosition: [0, 0, 0] }, d.token)).data.state; }
    assert.equal(state.status, 'tracking');
  } finally { routes.close(); await new Promise((r) => server.close(r)); }
});

function phone(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`), events = [];
  ws.on('message', (raw) => { const p = raw.toString(); if (p[0] === '0') ws.send('40'); else if (p.startsWith('40')) events.push({ name: 'ready' }); else if (p === '2') ws.send('3'); else if (p.startsWith('42')) { const [name, body] = JSON.parse(p.slice(2)); events.push({ name, body: name === 'frame' ? JSON.parse(body) : body }); } });
  const until = async (f, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 15))) { const e = events.find(f); if (e) return e.body; } throw new Error('timeout'); };
  return { ws, events, until, emit: (n, b) => ws.send('42' + JSON.stringify([n, b])), frame: (o) => ws.send('42' + JSON.stringify(['frame', JSON.stringify(o)])) };
}

test('over the real socket both phones get the same light and the same scheduled scare; strangers and the lobby cannot start one', async () => {
  const server = createUnifiedLanServer({ port: 0, adminToken: 'admin', seed: 3 });
  const { port } = await server.whenReady, phones = [phone(port), phone(port)];
  const scare = (effect, token = 'admin') => fetch(`http://127.0.0.1:${port}/api/unified/atmosphere`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ effect }) });
  try {
    for (const [i, p] of phones.entries()) { await p.until((e) => e.name === 'ready'); p.frame({ type: 'join', name: 'P' + i }); await p.until((e) => e.body?.type === 'joined'); }
    phones[0].emit('lightSample', { level: 0.9, colorTempK: 3000 });
    phones[1].emit('lightSample', { level: 0.3, colorTempK: 5000 });
    phones[1].emit('lightSample', { level: 7, colorTempK: 5000 }); // refused
    for (const p of phones) assert.equal((await p.until((e) => e.name === 'atmosphere' && e.body.roomBaseline === 0.6)).roomColorTempK, 4000);
    assert.equal((await scare('blackout')).status, 409);
    assert.equal((await scare('blackout', 'nope')).status, 401);
    assert.equal((await scare('constructor')).status, 400);
    // The round itself is not under test: finding offerings first would make this a Minotaur test.
    const engine = server.unified.haunt, real = engine.getPhase;
    engine.getPhase = () => (real() === 'STOPPED' ? 'STOPPED' : 'R1');
    const [x, y] = await Promise.all(phones.map((p) => p.until((e) => e.name === 'atmosphere' && e.body.override)));
    assert.deepEqual(x.override, y.override);
    assert.equal((await scare('flicker')).status, 200);
    await phones[1].until((e) => e.name === 'atmosphere' && e.body.override?.effect === 'flicker');
    const mark = phones[1].events.length;
    server.unified.triggerUnifiedAllStop('test');
    await phones[1].until((e) => phones[1].events.indexOf(e) >= mark && e.name === 'atmosphere' && e.body.override === null);
    assert.equal((await scare('flicker')).status, 409);
  } finally { for (const p of phones) p.ws.close(); await server.close(); }
});
