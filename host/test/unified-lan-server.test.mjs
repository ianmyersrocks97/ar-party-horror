import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { Server as IoServer } from 'socket.io';
import { createUnifiedLanServer } from '../dist/unified-haunt.js';
import { invertRigid4x4, identity4x4 } from '../dist/room-package-v2.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class SocketIoTestClient {
  constructor(port, label) {
    this.url = `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`;
    this.label = label;
    this.ws = null;
    this.events = [];
    this.frames = [];
    this.waiters = [];
    this.connected = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.once('error', reject);
      ws.on('message', (data) => {
        const text = data.toString();
        const packets = text.includes('\x1e') ? text.split('\x1e') : [text];
        for (const pkt of packets) {
          if (!pkt) continue;
          if (pkt.startsWith('0')) {
            ws.send('40');
          } else if (pkt === '2') {
            ws.send('3');
          } else if (pkt.startsWith('40')) {
            this.connected = true;
            resolve();
          } else if (pkt.startsWith('42')) {
            const [name, payload] = JSON.parse(pkt.slice(2));
            this.events.push({ name, payload });
            if (name === 'frame') {
              const parsed = JSON.parse(payload);
              this.frames.push(parsed);
            }
            this.flush();
          }
        }
      });
    });
  }

  flush() {
    for (let i = this.waiters.length - 1; i >= 0; i -= 1) {
      const w = this.waiters[i];
      const match = w.kind === 'frame'
        ? this.frames.find((m) => !m.__seen?.has(w.id) && w.pred(m))
        : this.events.find((e) => !e.__seen?.has(w.id) && e.name === w.name && w.pred(e.payload));
      if (match) {
        if (!match.__seen) match.__seen = new Set();
        match.__seen.add(w.id);
        clearTimeout(w.timer);
        this.waiters.splice(i, 1);
        w.resolve(w.kind === 'frame' ? match : match.payload);
      }
    }
  }

  waitEvent(name, pred = () => true, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      const id = Symbol();
      const timer = setTimeout(() => reject(new Error(`${this.label}: timeout waiting for event ${name}`)), timeoutMs);
      this.waiters.push({ kind: 'event', id, name, pred, resolve, timer });
      this.flush();
    });
  }

  waitFrame(pred, label = 'frame', timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      const id = Symbol();
      const timer = setTimeout(() => reject(new Error(`${this.label}: timeout waiting for frame ${label}`)), timeoutMs);
      this.waiters.push({ kind: 'frame', id, pred, resolve, timer });
      this.flush();
    });
  }

  emit(name, payload) {
    this.ws.send(`42${JSON.stringify([name, payload])}`);
  }

  sendFrame(obj) {
    this.emit('frame', JSON.stringify(obj));
  }

  lastSnapshot() {
    for (let i = this.frames.length - 1; i >= 0; i -= 1) {
      if (this.frames[i].type === 'snapshot') return this.frames[i];
    }
    return null;
  }

  close() {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once('close', resolve);
      this.ws.close();
    });
  }
}

test('native socket.ts: 10-min seat reservation on disconnect, host-drop pause, resume on reconnect, explicit leave revokes token', async () => {
  const tempCwd = mkdtempSync(join(tmpdir(), 'haunt-a2-native-'));
  const prevCwd = process.cwd();
  process.chdir(tempCwd);
  const { createSocketHandlers } = await import('../dist/socket.js');
  const { createRooms } = await import('../dist/rooms.js');
  const { defaultDb, closeDatabase } = await import('../dist/database.js');

  let clock = 100000;
  const rooms = createRooms(defaultDb, { seatReservationTtlMs: 600000, now: () => clock });
  const handlers = createSocketHandlers({ rooms });
  const httpServer = createServer();
  const io = new IoServer(httpServer, { transports: ['websocket'] });
  handlers.registerSocketHandlers(io);
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const port = httpServer.address().port;

  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  const hostBack = new SocketIoTestClient(port, 'hostBack');
  const guestBack = new SocketIoTestClient(port, 'guestBack');
  const expiredClient = new SocketIoTestClient(port, 'expired');

  try {
    await Promise.all([host.connect(), guest.connect()]);
    host.emit('createRoom', { hostName: 'Host', frontCameraOptIn: false });
    const created = await host.waitEvent('roomCreated');
    assert.equal(created.ok, true);
    const partyId = created.partyId;
    const hostToken = created.hostPlayer.token;

    guest.emit('join', { partyId, playerName: 'Guest', frontCameraOptIn: false });
    const joined = await guest.waitEvent('joined');
    assert.equal(joined.ok, true);
    const guestToken = joined.token;

    // Disconnect host -> room pauses, token stays reserved!
    await host.close();
    const paused = await guest.waitEvent('hostPaused');
    assert.equal(paused.paused, true);
    assert.equal(rooms.getParty(partyId).hostPaused, true);
    assert.equal(rooms.getPlayerByToken(hostToken), created.hostPlayer.id);

    // Host reconnects within 10 minutes -> hostResumed emitted!
    clock += 5 * 60 * 1000;
    await hostBack.connect();
    hostBack.emit('reconnect', { partyId, token: hostToken });
    const hRec = await hostBack.waitEvent('reconnected');
    assert.equal(hRec.ok, true);
    assert.equal(hRec.hostResumed, true);
    await guest.waitEvent('hostResumed');
    assert.equal(rooms.getParty(partyId).hostPaused, false);

    // Guest disconnects then expires after >10 minutes -> reconnect denied
    await guest.close();
    await hostBack.waitEvent('playerDisconnected', (p) => p.playerId === joined.playerId);
    clock += 600001;
    await guestBack.connect();
    guestBack.emit('reconnect', { partyId, token: guestToken });
    const gDenied = await guestBack.waitEvent('reconnected');
    assert.equal(gDenied.ok, false);
    assert.match(gDenied.error, /invalid or expired/i);

    // Explicit leave revokes token immediately
    hostBack.emit('leave', { playerId: created.hostPlayer.id, token: hostToken });
    await sleep(60);
    assert.equal(rooms.getPlayerByToken(hostToken), null);

    // Expired host seat promotes connected guest and clears hostPaused (P1-2)
    const p2 = rooms.createParty('Host2', false);
    const p2g = rooms.joinParty({ partyId: p2.partyId, playerName: 'Guest2', frontCameraOptIn: false });
    rooms.markPlayerDisconnected(p2.partyId, p2.hostPlayer.id, clock);
    assert.equal(rooms.getParty(p2.partyId).hostPaused, true);
    clock += 600001;
    const expired = rooms.pruneExpiredSeats(p2.partyId, clock);
    assert.deepEqual(expired, [p2.hostPlayer.id]);
    assert.equal(rooms.getParty(p2.partyId).hostId, p2g.playerId);
    assert.equal(rooms.getParty(p2.partyId).hostPaused, false);

    await expiredClient.connect();
  } finally {
    await Promise.all([host.close(), guest.close(), hostBack.close(), guestBack.close(), expiredClient.close()]);
    await new Promise((r) => io.close(r));
    if (httpServer.listening) await new Promise((r) => httpServer.close(r));
    closeDatabase();
    process.chdir(prevCwd);
    try { rmSync(tempCwd, { recursive: true, force: true }); } catch {}
  }
});

test('unified LAN server: single ALL-STOP, host-only resume, 10m rejoin, host-drop pause, and tracking-loss anti-cheat', async (t) => {
  const stopEvents = [];
  const resumeEvents = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    trackingImmunityDelayMs: 200,
    onAllStop: (e) => stopEvents.push(e),
    onResume: (e) => resumeEvents.push(e),
  });
  t.after(() => srv.close());
  const { port } = await srv.whenReady;

  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  const witness = new SocketIoTestClient(port, 'witness');
  const scout = new SocketIoTestClient(port, 'scout');
  await Promise.all([host.connect(), guest.connect(), witness.connect(), scout.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  witness.sendFrame({ type: 'join', name: 'Witness' });
  await witness.waitFrame((m) => m.type === 'joined', 'witness join');
  scout.sendFrame({ type: 'join', name: 'Scout' });
  await scout.waitFrame((m) => m.type === 'joined', 'scout join');
  assert.equal(hJoin.isHost, true);
  assert.equal(gJoin.isHost, false);

  let cmdSeq = 0;
  const cmd = (c, type, extra = {}, gen = srv.unified.haunt.engine._state.stopGeneration) =>
    c.sendFrame({ type, commandId: `u-${++cmdSeq}`, stopGeneration: gen, ...extra });

  cmd(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');

  // Host disconnects -> match pauses
  await host.close();
  const pSnap = await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.hostPaused === true, 'host paused');
  assert.equal(pSnap.haunt.pauseReason, 'host-disconnected');
  cmd(guest, 'move', { toNodeId: 'hall-fork' });
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'HOST_PAUSED')).code, 'HOST_PAUSED');

  // Host rejoins with secret -> resumes, secret never leaks to guest
  const hostBack = new SocketIoTestClient(port, 'hostBack');
  await hostBack.connect();
  hostBack.sendFrame({ type: 'rejoin', playerId: hJoin.playerId, secret: hJoin.secret });
  const hRejoin = await hostBack.waitFrame((m) => m.type === 'joined' && m.rejoined === true, 'host rejoin');
  assert.equal(hRejoin.playerId, hJoin.playerId);
  const gResumed = await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.hostPaused === false, 'host resumed');
  assert.equal(JSON.stringify(gResumed).includes(hJoin.secret), false);

  // Guest triggers unified ALL-STOP -> stopGeneration increments, onAllStop fires
  cmd(guest, 'allStop');
  const stopEv = await hostBack.waitEvent('unifiedAllStop');
  assert.equal(stopEv.stopGeneration, 1);
  assert.equal(stopEvents.length, 1);
  await hostBack.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'STOPPED', 'STOPPED');

  // Stale generation rejected
  cmd(guest, 'move', { toNodeId: 'hall-fork' }, 0);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'STALE_GENERATION')).code, 'STALE_GENERATION');

  // Guest cannot resume (host-only!)
  cmd(guest, 'resume', {}, 1);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'NOT_HOST')).code, 'NOT_HOST');

  // Host resumes with new stopGeneration
  cmd(hostBack, 'resume', {}, 1);
  await hostBack.waitEvent('unifiedResumed');
  assert.equal(resumeEvents.length, 1);
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP after resume');

  // Tracking-loss anti-cheat delay via poseUpdate
  const pkg = srv.unified.getRoomPackage();
  guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [2, 0, 2],
    trackingState: 'lost',
    timestampMs: Date.now(),
  });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'lost', 'tracking lost');
  cmd(guest, 'move', { toNodeId: 'hall-fork' }, 1);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'TRACKING_LOST')).code, 'TRACKING_LOST');

  // Start R1 so play clock advances past the 200 ms immunity delay
  cmd(hostBack, 'pickup', { offeringId: 'off-01' }, 1);
  cmd(witness, 'pickup', { offeringId: 'off-02' }, 1);
  cmd(scout, 'move', { toNodeId: 'hall-fork' }, 1);
  await scout.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'scout moved');
  cmd(scout, 'pickup', { offeringId: 'off-03' }, 1);
  cmd(hostBack, 'start', {}, 1);
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'R1');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.trackingImmune === true, 'tracking immunity active');
  assert.equal(hostBack.lastSnapshot().you.trackingImmune, false, 'host unaffected');

  await Promise.all([guest.close(), hostBack.close(), witness.close(), scout.close()]);
});

test('unified LAN server: HTTP RoomPackage v2 (>4KB), landmark-to-node pose movement with hysteresis, forbidden safety, and UDP discovery', async (t) => {
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    poseBroadcastIntervalMs: 0,
    enableDiscovery: true,
    udpDiscoveryPort: 0,
    enableMulticast: false,
    lanIp: '127.0.0.1',
  });
  t.after(() => srv.close());
  const { port, udpPort } = await srv.whenReady;

  // 1. GET initial package + ETag 304
  const getRes = await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`);
  assert.equal(getRes.status, 200);
  const etag = getRes.headers.get('etag');
  assert.ok(etag);
  const pkg = await getRes.json();
  const notMod = await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(notMod.status, 304);

  // 2. PUT oversized (>4KB) valid RoomPackage v2 with custom landmarks
  const extraLandmarks = [];
  for (let i = 0; i < 20; i += 1) {
    extraLandmarks.push({
      id: `lm-extra-${i}`,
      kind: i % 3 === 0 ? 'door' : i % 3 === 1 ? 'corner' : 'light_fixture',
      label: `Detected landmark ${i} with descriptive metadata for the scanned house`,
      position: [1 + (i % 8), 1.0, 1 + Math.floor(i / 8)],
      rotation: [0, 0, 0, 1],
      normal: [0, 1, 0],
      bounds: null,
      confidence: 0.9,
      source: 'detected',
      excludeFromLocalization: false,
    });
  }
  const updatedPkg = {
    ...pkg,
    mapRevision: pkg.mapRevision + 1,
    reconstructionToRoom: identity4x4(),
    roomToReconstruction: invertRigid4x4(identity4x4()),
    landmarks: [...pkg.landmarks, ...extraLandmarks],
  };
  assert.ok(Buffer.byteLength(JSON.stringify(updatedPkg), 'utf8') > 4096, 'must exceed 4KB frame cap');

  const badPkg = { ...updatedPkg, roomToARWorld: identity4x4() };
  // Unauthenticated PUT rejected (P1-5)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': etag },
      body: JSON.stringify(updatedPkg),
    })).status,
    401,
  );
  // Missing or mismatched If-Match rejected with 412 (optimistic concurrency)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
      body: JSON.stringify(updatedPkg),
    })).status,
    412,
  );
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': '"rev-0-deadbeefcafe"' },
      body: JSON.stringify(updatedPkg),
    })).status,
    412,
  );
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify(badPkg),
    })).status,
    400,
  );

  // Wrong roomId rejected (P1-5)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({ ...updatedPkg, roomId: 'other-room' }),
    })).status,
    400,
  );

  // Same mapRevision rejected (P2 stale ETag)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({ ...updatedPkg, mapRevision: pkg.mapRevision }),
    })).status,
    409,
  );

  // __proto__ nodeId and disabling forbidden node rejected (P2)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({
        ...updatedPkg,
        nodeBindings: [{ ...updatedPkg.nodeBindings[0], nodeId: '__proto__' }, ...updatedPkg.nodeBindings.slice(1)],
      }),
    })).status,
    400,
  );
  const unforbidden = updatedPkg.nodeBindings.map((nb) => (nb.forbidden ? { ...nb, forbidden: false } : nb));
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({ ...updatedPkg, nodeBindings: unforbidden }),
    })).status,
    400,
  );
  // Omitting a forbidden node or shrinking its enterRadiusMeters < 1.0 rejected (Bug C)
  const missingForbidden = updatedPkg.nodeBindings.filter((nb) => nb.nodeId !== 'cellar-mouth');
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({ ...updatedPkg, nodeBindings: missingForbidden }),
    })).status,
    400,
  );
  const shrunkForbidden = updatedPkg.nodeBindings.map((nb) =>
    nb.nodeId === 'stairwell' ? { ...nb, enterRadiusMeters: 0.25 } : nb,
  );
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
      body: JSON.stringify({ ...updatedPkg, nodeBindings: shrunkForbidden }),
    })).status,
    400,
  );

  const putRes = await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/package`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}`, 'If-Match': etag },
    body: JSON.stringify(updatedPkg),
  });
  assert.equal(putRes.status, 200);
  const putEtag = putRes.headers.get('etag');
  assert.notEqual(putEtag, etag);
  assert.match(putEtag, /^"rev-1-[0-9a-f]{12}"$/);

  // Landmark edits require auth and expectedRevision (P1-5 + P2)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/landmarks`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 1, landmarks: updatedPkg.landmarks }),
    })).status,
    401,
  );
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/landmarks`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
      body: JSON.stringify({ landmarks: updatedPkg.landmarks }),
    })).status,
    400,
  );

  // 3. poseUpdate moves player hall -> hall-fork -> tribute-door with hysteresis and blocks forbidden node
  const c = new SocketIoTestClient(port, 'walker');
  await c.connect();
  c.sendFrame({ type: 'join', name: 'Walker' });
  await c.waitFrame((m) => m.type === 'joined', 'joined');
  c.sendFrame({ type: 'begin', commandId: 'b1', stopGeneration: 0 });
  await c.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');

  // Inside hall hysteresis band (enter 1.5 + hysteresis 0.4 = 1.9 m from [2,0,2]) -> stays at hall
  c.emit('poseUpdate', { frameId: pkg.frameId, position: [3.7, 0, 2], trackingState: 'tracking', timestampMs: Date.now() });
  await c.waitEvent('partyPoses');
  assert.equal(c.lastSnapshot().you.nodeId, 'hall');

  // Walk to hall-fork [5,0,2] -> moves to hall-fork
  c.emit('poseUpdate', { frameId: pkg.frameId, position: [5, 0, 2], trackingState: 'tracking', timestampMs: Date.now() });
  await c.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'moved to hall-fork');

  // Walk onto forbidden cellar-mouth [10,0,5] -> warning emitted, NEVER enters cellar-mouth
  c.emit('poseUpdate', { frameId: pkg.frameId, position: [10, 0, 5], trackingState: 'tracking', timestampMs: Date.now() });
  const warn = await c.waitEvent('forbiddenZoneWarning');
  assert.equal(warn.nodeId, 'cellar-mouth');
  assert.notEqual(c.lastSnapshot().you.nodeId, 'cellar-mouth');

  // Walk to tribute-door [8,0,2] -> moves to tribute-door
  c.emit('poseUpdate', { frameId: pkg.frameId, position: [8, 0, 2], trackingState: 'tracking', timestampMs: Date.now() });
  await c.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'tribute-door', 'moved to tribute-door');

  // Frame mismatch rejected
  c.emit('poseUpdate', { frameId: 'f'.repeat(64), position: [2, 0, 2], trackingState: 'tracking', timestampMs: Date.now() });
  assert.equal((await c.waitEvent('poseError')).code, 'FRAME_MISMATCH');

  await c.close();

  // 4. UDP LAN discovery probe
  const probeSock = dgram.createSocket('udp4');
  const announce = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('UDP discovery timeout')), 3000);
    probeSock.once('message', (buf) => {
      clearTimeout(timer);
      resolve(JSON.parse(buf.toString('utf8')));
    });
    probeSock.send(Buffer.from(JSON.stringify({ type: 'HAUNT_DISCOVER_V1' })), udpPort, '127.0.0.1');
  });
  probeSock.close();
  assert.equal(announce.type, 'HAUNT_SERVER_ANNOUNCE_V1');
  assert.equal(announce.httpPort, port);
  assert.equal(announce.wsPath, '/socket.io/');
  assert.equal(announce.roomId, 'minotaur-room-a');
  assert.equal(announce.mapRevision, 1);
  assert.equal(/secret|token/i.test(JSON.stringify(announce)), false);
});

test('Track A review P1-1/P1-2/P1-5/P2 regressions: downed ALL-STOP, forceAllStop, host expiry promotion, full-party rejoin, BAD_JOIN disconnect', async (t) => {
  let clock = 500000;
  const stops = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    rejoinTtlMs: 1000,
    maxClients: 2,
    now: () => clock,
    onAllStop: (e) => stops.push(e),
  });
  t.after(() => srv.close());
  const { port } = await srv.whenReady;

  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  await Promise.all([host.connect(), guest.connect()]);
  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // Host secret authorizes /landmarks edits (P1-5)
  const lmRes = await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/landmarks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ expectedRevision: 0 }),
  });
  assert.equal(lmRes.status, 200);

  // Guest secret cannot authorize /landmarks edits
  const gLmRes = await fetch(`http://127.0.0.1:${port}/api/rooms/minotaur-room-a/landmarks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': gJoin.secret },
    body: JSON.stringify({ expectedRevision: 1 }),
  });
  assert.equal(gLmRes.status, 401);

  // Full 2-player party still allows rejoin before old socket closes (P2)
  const guestRejoin = new SocketIoTestClient(port, 'guestRejoin');
  await guestRejoin.connect();
  guestRejoin.sendFrame({ type: 'rejoin', playerId: gJoin.playerId, secret: gJoin.secret });
  const gRj = await guestRejoin.waitFrame((m) => m.type === 'joined' && m.rejoined === true, 'full-party rejoin');
  assert.equal(gRj.playerId, gJoin.playerId);

  // BAD_JOIN disconnects the socket (P2)
  const bad = new SocketIoTestClient(port, 'bad');
  await bad.connect();
  const badClosed = new Promise((resolve) => bad.ws.once('close', resolve));
  bad.sendFrame({ type: 'move', commandId: 'x', stopGeneration: 0, toNodeId: 'hall' });
  const badErr = await bad.waitFrame((m) => m.type === 'error' && m.code === 'BAD_JOIN', 'BAD_JOIN');
  assert.equal(badErr.code, 'BAD_JOIN');
  await badClosed;

  // Begin PREP, down host, confirm downed host can trigger allStop (P1-1)
  host.sendFrame({ type: 'begin', commandId: 'b1', stopGeneration: 0 });
  await guestRejoin.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');
  srv.unified.haunt.engine._state.players.get(hJoin.playerId).connected = false;
  srv.unified.haunt.getSnapshot(hJoin.playerId);
  srv.unified.haunt.engine.setConnected(hJoin.playerId, false);
  host.sendFrame({ type: 'allStop', commandId: 'as1', stopGeneration: 0 });
  await guestRejoin.waitEvent('unifiedAllStop');
  assert.equal(srv.unified.haunt.getPhase(), 'STOPPED');
  assert.equal(stops.length, 1);

  // Resume, then disconnect host -> hostPaused; triggerUnifiedAllStop must stop without clearing hostPaused (P1-1)
  host.sendFrame({ type: 'resume', commandId: 'rs1', stopGeneration: 1 });
  await guestRejoin.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP resumed');
  await host.close();
  await guestRejoin.waitFrame((m) => m.type === 'snapshot' && m.haunt.hostPaused === true, 'host paused');
  const srvStop = srv.unified.triggerUnifiedAllStop('desktop', 'safety-stop');
  assert.equal(srvStop.ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'STOPPED');
  assert.equal(srv.unified.haunt.isHostPaused(), true, 'triggerUnifiedAllStop must not clear hostPaused');

  // Advance past rejoinTtlMs -> expired host removed, guest promoted to host, hostPaused cleared (P1-2)
  clock += 1500;
  const promoted = await guestRejoin.waitEvent('unifiedHostChanged');
  assert.equal(promoted.hostId, gJoin.playerId);
  assert.equal(promoted.hostResumed, true);
  assert.equal(srv.unified.haunt.isHostPaused(), false);
  assert.equal(srv.unified.haunt.getHost(), gJoin.playerId);

  // Promoted host can now resume the stopped match!
  guestRejoin.sendFrame({ type: 'resume', commandId: 'rs2', stopGeneration: srvStop.stopGeneration });
  await guestRejoin.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'promoted host resumed');

  await guestRejoin.close();
});

test('startup options.roomPackage validates forbidden graph bindings and desktop /api/unified status/all-stop/resume enforce auth', async (t) => {
  // 1. Startup options.roomPackage must reject missing, shrunk, or unknown bindings
  const baselineSrv = createUnifiedLanServer({ port: 0, tickMs: 50 });
  await baselineSrv.whenReady;
  const basePkg = baselineSrv.unified.getRoomPackage();
  await baselineSrv.close();

  const missingForbidden = {
    ...basePkg,
    nodeBindings: basePkg.nodeBindings.filter((nb) => nb.nodeId !== 'cellar-mouth'),
  };
  assert.throws(
    () => createUnifiedLanServer({ port: 0, roomPackage: missingForbidden }),
    /Invalid startup options\.roomPackage: Missing required forbidden graph node binding: cellar-mouth/,
  );

  const shrunkForbidden = {
    ...basePkg,
    nodeBindings: basePkg.nodeBindings.map((nb) =>
      nb.nodeId === 'stairwell' ? { ...nb, enterRadiusMeters: 0.5 } : nb,
    ),
  };
  assert.throws(
    () => createUnifiedLanServer({ port: 0, roomPackage: shrunkForbidden }),
    /Invalid startup options\.roomPackage: Forbidden graph node stairwell enterRadiusMeters must be >= 1\.0m/,
  );

  const unknownNode = {
    ...basePkg,
    nodeBindings: [
      ...basePkg.nodeBindings,
      { ...basePkg.nodeBindings[0], nodeId: 'nonexistent-room-node', forbidden: false },
    ],
  };
  assert.throws(
    () => createUnifiedLanServer({ port: 0, roomPackage: unknownNode }),
    /Invalid startup options\.roomPackage: Unknown graph nodeId: nonexistent-room-node/,
  );

  // 2. Desktop /api/unified/status, /all-stop, /resume auth, idempotence & host-only resume
  const stopped = [];
  const resumed = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    onAllStop: (e) => stopped.push(e),
    onResume: (e) => resumed.push(e),
  });
  t.after(() => srv.close());
  const { port } = await srv.whenReady;

  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  await Promise.all([host.connect(), guest.connect()]);
  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  host.sendFrame({ type: 'begin', commandId: 'b1', stopGeneration: 0 });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');

  // Unauthenticated and guest-secret status rejected
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/unified/status`)).status, 401);
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/status`, {
      headers: { 'X-Haunt-Host-Secret': gJoin.secret },
    })).status,
    401,
  );

  // Admin token retrieves safe status with zero secret leaks
  const statusRes = await fetch(`http://127.0.0.1:${port}/api/unified/status`, {
    headers: { Authorization: `Bearer ${srv.unified.adminToken}` },
  });
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.roomId, 'minotaur-room-a');
  assert.equal(statusJson.phase, 'PREP');
  assert.equal(statusJson.hostId, hJoin.playerId);
  assert.equal(statusJson.connectedClients, 2);
  assert.equal(statusJson.players.length, 2);
  assert.equal(JSON.stringify(statusJson).includes(hJoin.secret), false);
  assert.equal(JSON.stringify(statusJson).includes(srv.unified.adminToken), false);

  // Resume when not stopped returns 409 NOT_STOPPED
  const notStoppedResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: 0 }),
  });
  assert.equal(notStoppedResume.status, 409);

  // Desktop admin can trigger ALL-STOP; repeated calls do not re-propagate onAllStop (P2-5)
  const stopRes = await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'desktop-operator-stop' }),
  });
  assert.equal(stopRes.status, 200);
  const stopJson = await stopRes.json();
  assert.equal(stopJson.ok, true);
  assert.equal(stopJson.phase, 'STOPPED');
  await guest.waitEvent('unifiedAllStop');
  assert.equal(stopped.length, 1);

  const dupStopRes = await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'retry' }),
  });
  assert.equal(dupStopRes.status, 200);
  assert.equal(stopped.length, 1, 'repeated all-stop must not re-propagate');

  // Guest secret rejected with 401; Admin token (non-host) rejected with 403 (host-only resume policy)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': gJoin.secret },
      body: JSON.stringify({ stopGeneration: stopJson.stopGeneration }),
    })).status,
    401,
  );
  const adminResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ stopGeneration: stopJson.stopGeneration }),
  });
  assert.equal(adminResume.status, 403);

  // Missing or non-integer stopGeneration rejected with 400 (P2-2)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
      body: JSON.stringify({}),
    })).status,
    400,
  );
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
      body: JSON.stringify({ stopGeneration: '1' }),
    })).status,
    400,
  );

  // Stale stopGeneration rejected with 409 even for active host
  const staleResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: 0 }),
  });
  assert.equal(staleResume.status, 409);

  // Active host secret resumes cleanly (even when combined with Bearer admin header) and emits unifiedResumed (P2-1)
  const resumedEventPromise = guest.waitEvent('unifiedResumed');
  const hostResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${srv.unified.adminToken}`,
      'X-Haunt-Host-Secret': hJoin.secret,
    },
    body: JSON.stringify({ stopGeneration: stopJson.stopGeneration }),
  });
  assert.equal(hostResume.status, 200);
  const resumeJson = await hostResume.json();
  assert.equal(resumeJson.ok, true);
  assert.equal(resumeJson.phase, 'PREP');
  assert.equal(resumed.length, 1);
  const resumedEv = await resumedEventPromise;
  assert.equal(resumedEv.resumedBy, hJoin.playerId);

  // Disconnected host cannot resume over HTTP (409 NOT_CONNECTED)
  await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'stop-before-host-drop' }),
  });
  const stopGen2 = srv.unified.haunt.engine._state.stopGeneration;
  await host.close();
  await guest.waitFrame((m) => m.type === 'snapshot' && m.players.find((p) => p.id === hJoin.playerId)?.connected === false, 'host disconnected');
  const disconnectedResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: stopGen2 }),
  });
  assert.equal(disconnectedResume.status, 409);

  await guest.close();
});

test('Wave 4 W4-A: cancelRevive over Socket.IO and /api/unified/status live creature/creatures/attacks/revives telemetry', async (t) => {
  let clock = 200000;
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    now: () => clock,
  });
  t.after(() => srv.close());
  const { port } = await srv.whenReady;

  const getStatus = async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/unified/status`, {
      headers: { Authorization: `Bearer ${srv.unified.adminToken}` },
    });
    assert.equal(res.status, 200);
    return res.json();
  };

  // Safe defaults when no players/host have joined yet (refSnap === null)
  const emptyStatus = await getStatus();
  assert.equal(emptyStatus.creature, null);
  assert.deepEqual(emptyStatus.creatures, []);
  assert.deepEqual(emptyStatus.attacks, []);
  assert.deepEqual(emptyStatus.revives, []);

  // Join host, guest, witness and advance into R1
  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  const witness = new SocketIoTestClient(port, 'witness');
  await Promise.all([host.connect(), guest.connect(), witness.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  witness.sendFrame({ type: 'join', name: 'Witness' });
  await witness.waitFrame((m) => m.type === 'joined', 'witness join');

  let seq = 0;
  const send = (c, type, extra = {}, commandId = `w4-${++seq}`) =>
    c.sendFrame({
      type,
      commandId,
      stopGeneration: srv.unified.haunt.engine._state.stopGeneration,
      ...extra,
    });

  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');
  send(host, 'pickup', { offeringId: 'off-01' });
  send(guest, 'pickup', { offeringId: 'off-02' });
  send(witness, 'move', { toNodeId: 'hall-fork' });
  await witness.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'witness hall-fork');
  send(witness, 'pickup', { offeringId: 'off-03' });
  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'R1');

  // Down guest at hall and park calves at hall so a calf charge fires cleanly alongside revive
  const cp = srv.unified.haunt.checkpoint();
  for (const ep of cp.engine.players) ep.nodeId = 'hall';
  const gPlayer = cp.players.find((p) => p.id === gJoin.playerId);
  gPlayer.downed = true;
  gPlayer.hp = 0;
  gPlayer.downedBy = 'test';
  cp.engine.players.find((p) => p.id === gJoin.playerId).connected = false;
  for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = 'hall';
  cp.nextCreatureAt = cp.vt + 100;
  srv.unified.haunt.restore(cp);
  for (const pid of [hJoin.playerId, gJoin.playerId, 'p3']) srv.unified.haunt.getBrain().ignorePlayer(pid);

  // Advance clock 200ms so an R1 calf starts a telegraphed charge
  clock += 200;
  srv.unified.haunt.advanceTo(clock);

  // Start revive of downed guest from host over Socket.IO
  send(host, 'revive', { targetId: gJoin.playerId });
  const revivingSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && Array.isArray(m.haunt.revives) && m.haunt.revives.length === 1,
    'revive active snapshot',
  );
  assert.equal(revivingSnap.haunt.revives[0].reviverId, hJoin.playerId);
  assert.equal(revivingSnap.haunt.revives[0].targetId, gJoin.playerId);
  assert.ok(revivingSnap.haunt.revives[0].remainingMs > 0);

  // GET /api/unified/status exposes live creature, creatures, attacks, revives
  const liveStatus = await getStatus();
  assert.ok(liveStatus.creature && typeof liveStatus.creature.nodeId === 'string');
  assert.equal(typeof liveStatus.creature.state, 'string');
  assert.equal(typeof liveStatus.creature.frozen, 'boolean');
  assert.ok(Array.isArray(liveStatus.creatures) && liveStatus.creatures.length > 0);
  assert.ok(Array.isArray(liveStatus.attacks) && liveStatus.attacks.length > 0);
  assert.equal(liveStatus.revives.length, 1);
  assert.equal(liveStatus.revives[0].reviverId, hJoin.playerId);
  assert.equal(liveStatus.revives[0].targetId, gJoin.playerId);

  // Cancel revive over Socket.IO before 3s
  clock += 1000;
  send(host, 'cancelRevive', {}, 'cancel-revive-idemp-1');
  await host.waitFrame(
    (m) => m.type === 'snapshot' && Array.isArray(m.haunt.revives) && m.haunt.revives.length === 0,
    'revive cancelled snapshot',
  );

  // Idempotent replay of cancelRevive emits command-replayed
  send(host, 'cancelRevive', {}, 'cancel-revive-idemp-1');
  const replayed = await host.waitFrame((m) => m.type === 'command-replayed' && m.commandId === 'cancel-revive-idemp-1', 'cancelRevive replayed');
  assert.equal(replayed.commandId, 'cancel-revive-idemp-1');

  // Fresh cancelRevive with none active emits NO_ACTIVE_REVIVE
  send(host, 'cancelRevive', {}, 'cancel-revive-none');
  const noActiveErr = await host.waitFrame((m) => m.type === 'error' && m.code === 'NO_ACTIVE_REVIVE', 'NO_ACTIVE_REVIVE');
  assert.equal(noActiveErr.code, 'NO_ACTIVE_REVIVE');

  // Advance past 3s: guest remains downed and status.revives is empty
  clock += 3500;
  srv.unified.haunt.advanceTo(clock);
  const afterStatus = await getStatus();
  assert.deepEqual(afterStatus.revives, []);
  assert.equal(afterStatus.players.find((p) => p.id === gJoin.playerId)?.downed, true);

  await Promise.all([host.close(), guest.close(), witness.close()]);
});
