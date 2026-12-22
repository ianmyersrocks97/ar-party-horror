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

const AVAILABLE_HAUNTS = [
  'minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf',
  'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow',
];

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

  waitForHoldRenewal(hold) {
    return this.waitFrame(
      (m) => m.type === 'snapshot' && m.you?.hold?.id === hold.id && m.you.hold.leaseExpiresAt > hold.leaseExpiresAt,
      `server renewed ${hold.kind}`,
    );
  }

  close() {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once('close', resolve);
      this.ws.close();
    });
  }
}

// Three ordinary 20-damage hits, a second apart, cross the 50-in-5s threshold.
// A fresh frame matters here, especially after the Clown's instant recovery.
async function landThreeHits(client, hit, advanceSecond, isDown) {
  for (let i = 1; i <= 3; i++) {
    if (i > 1) advanceSecond();
    const mark = client.frames.length;
    hit();
    const snap = await client.waitFrame(
      (m) => m.type === 'snapshot' && m.haunt?.phase === 'R3' && client.frames.indexOf(m) >= mark &&
        (i < 3 || isDown(m)),
      `hit ${i} of 3`,
    );
    assert.equal(isDown(snap), i === 3, 'the third base hit crosses the stun threshold');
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
  const wJoin = await witness.waitFrame((m) => m.type === 'joined', 'witness join');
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
  const mismatch = await c.waitEvent('poseError');
  assert.equal(mismatch.code, 'FRAME_MISMATCH');
  assert.equal(mismatch.sampleFrameId, 'f'.repeat(64));
  assert.equal(mismatch.expectedFrameId, pkg.frameId);
  // waitFrame adds a local consumption marker that isn't on the wire.
  const { __seen, ...frameError } = await c.waitFrame((m) => m.type === 'error' && m.code === 'FRAME_MISMATCH', 'pose error');
  assert.deepEqual(frameError, { type: 'error', ...mismatch });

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
  const wJoin = await witness.waitFrame((m) => m.type === 'joined', 'witness join');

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

test('Wave 5 W5-A: selectProfession/shopBuy/useItem/skipBreather over Socket.IO, host-only POST /api/unified/action, and status breather/recentEvents/coins', async (t) => {
  let clock = 300000;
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

  const postAction = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // Safe empty status defaults
  const emptyStatus = await getStatus();
  assert.equal(emptyStatus.breather, null);
  assert.deepEqual(emptyStatus.recentEvents, []);

  // Join host, guest, witness
  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  const witness = new SocketIoTestClient(port, 'witness');
  await Promise.all([host.connect(), guest.connect(), witness.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  witness.sendFrame({ type: 'join', name: 'Witness' });
  const wJoin = await witness.waitFrame((m) => m.type === 'joined', 'witness join');

  let seq = 0;
  const send = (c, type, extra = {}) =>
    c.sendFrame({
      type,
      commandId: `w5-${++seq}`,
      stopGeneration: srv.unified.haunt.engine._state.stopGeneration,
      ...extra,
    });

  // 1. selectProfession over Socket.IO (plus strict Zod schema check)
  send(host, 'selectProfession', { professionId: 'investor' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.professionId === 'investor', 'host investor');
  send(guest, 'selectProfession', { professionId: 'karen' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.professionId === 'karen', 'guest karen');

  // Extra unknown property rejected by strict Zod schema
  send(host, 'selectProfession', { professionId: 'karen', bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict schema')).code, 'BAD_COMMAND');

  // 2. POST /api/unified/action auth & validation
  // 401 unauthenticated and guest secret
  assert.equal((await postAction({ action: 'begin', stopGeneration: 0 })).status, 401);
  assert.equal(
    (await postAction({ action: 'begin', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': gJoin.secret })).status,
    401,
  );
  // 403 controller/admin token (strictly host-only)
  assert.equal(
    (await postAction({ action: 'begin', stopGeneration: 0 }, { Authorization: `Bearer ${srv.unified.adminToken}` })).status,
    403,
  );
  // 400 invalid action or stopGeneration
  assert.equal(
    (await postAction({ action: 'resume', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret })).status,
    400,
  );
  assert.equal(
    (await postAction({ action: 'begin', stopGeneration: -1 }, { 'X-Haunt-Host-Secret': hJoin.secret })).status,
    400,
  );
  assert.equal(
    (await postAction({ action: 'begin', stopGeneration: '0' }, { 'X-Haunt-Host-Secret': hJoin.secret })).status,
    400,
  );
  // 409 wrong phase & stale stopGeneration
  const wrongPhaseRes = await postAction({ action: 'start', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(wrongPhaseRes.status, 409);
  assert.equal((await wrongPhaseRes.json()).code, 'WRONG_PHASE');
  const staleGenRes = await postAction({ action: 'begin', stopGeneration: 99 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(staleGenRes.status, 409);
  assert.equal((await staleGenRes.json()).code, 'STALE_GENERATION');

  // 200 host secret triggers begin -> PREP, broadcasts snapshot, grants investor +10 coins
  const beginRes = await postAction({ action: 'begin', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(beginRes.status, 200);
  const beginJson = await beginRes.json();
  assert.deepEqual(beginJson, { ok: true, action: 'begin', phase: 'PREP', stopGeneration: 0 });
  const prepSnap = await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP broadcast');
  assert.equal(prepSnap.players.find((p) => p.id === hJoin.playerId).coins, 10);

  // 409 PREP_NOT_READY before 3 offerings found
  const notReadyRes = await postAction({ action: 'start', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(notReadyRes.status, 409);
  assert.equal((await notReadyRes.json()).code, 'PREP_NOT_READY');

  // Pick 3 offerings, then POST /api/unified/action { action: 'start' } -> R1
  send(host, 'pickup', { offeringId: 'off-01' });
  send(guest, 'pickup', { offeringId: 'off-02' });
  send(witness, 'move', { toNodeId: 'hall-fork' });
  await witness.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'witness hall-fork');
  send(witness, 'pickup', { offeringId: 'off-03' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.prep.found === 3, 'prep found 3');

  const startRes = await postAction({ action: 'start', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(startRes.status, 200);
  assert.equal((await startRes.json()).phase, 'R1');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'R1 broadcast');

  // Advance to BREATHER_1 via 2 witnessed deliveries on server haunt (using checkpoint to position at door cleanly)
  // First deliver a known false offering to prove GET /api/unified/status NEVER leaks any falseId in recentEvents
  const falseIds = srv.unified.haunt._secret().falseIds;
  assert.ok(Array.isArray(falseIds) && falseIds.length > 0);
  const falseId = falseIds.find((id) => id !== 'off-01' && id !== 'off-02') ?? falseIds[0];
  const cp1 = srv.unified.haunt.checkpoint();
  for (const ep of cp1.engine.players) ep.nodeId = 'tribute-door';
  for (const id of Object.keys(cp1.cnodes)) cp1.cnodes[id] = 'mouth';
  const wEp = cp1.engine.players.find((p) => p.id === wJoin.playerId);
  assert.ok(wEp, 'witness player exists in checkpoint');
  for (const o of cp1.engine.offerings) {
    if (o.carriedBy === wJoin.playerId) {
      o.state = 'STAGED';
      o.carriedBy = null;
    }
  }
  const falseOff = cp1.engine.offerings.find((o) => o.id === falseId);
  assert.ok(falseOff, 'false offering exists in checkpoint');
  falseOff.state = 'CARRIED';
  falseOff.carriedBy = wJoin.playerId;
  falseOff.nodeId = null;
  falseOff.deliveredAt = null;
  wEp.carryingOfferingId = falseId;
  srv.unified.haunt.restore(cp1);
  for (const pid of [hJoin.playerId, gJoin.playerId, wJoin.playerId]) srv.unified.haunt.getBrain().ignorePlayer(pid);

  const fChId = `del-${falseId}`;
  const fDel = srv.unified.haunt.dispatch(wJoin.playerId, { type: 'deliver', commandId: fChId, stopGeneration: 0, offeringId: falseId }, clock);
  assert.equal(fDel.ok, true, `false offering deliver failed: ${JSON.stringify(fDel)}`);
  for (let step = 0; step < 3000; step += 500) {
    clock += 500;
    srv.unified.haunt.advanceTo(clock);
    if (step < 2500) {
      srv.unified.haunt.dispatch(wJoin.playerId, { type: 'holdAck', commandId: `ack-${falseId}-${step}`, stopGeneration: 0, channelId: fChId }, clock);
    }
  }
  const fFin = srv.unified.haunt.dispatch(wJoin.playerId, { type: 'finishDelivery', commandId: `fin-${falseId}`, stopGeneration: 0, channelId: fChId }, clock);
  assert.equal(fFin.ok, true, `false offering finishDelivery failed: ${JSON.stringify(fFin)}`);

  const afterFalseStatus = await getStatus();
  const falseEv = afterFalseStatus.recentEvents.find((e) => e.type === 'false-offering');
  assert.ok(falseEv, 'false-offering event appears in recentEvents');
  assert.equal(falseEv.offeringId, undefined, 'offeringId is stripped from recentEvents');
  const afterFalseText = JSON.stringify(afterFalseStatus);
  for (const fid of falseIds) {
    assert.equal(afterFalseText.includes(fid), false, `status JSON must never leak falseId ${fid}`);
  }

  for (const [pid, offId] of [[hJoin.playerId, 'off-01'], [gJoin.playerId, 'off-02']]) {
    const chId = `del-${offId}`;
    assert.equal(srv.unified.haunt.dispatch(pid, { type: 'deliver', commandId: chId, stopGeneration: 0, offeringId: offId }, clock).ok, true);
    for (let step = 0; step < 3000; step += 500) {
      clock += 500;
      srv.unified.haunt.advanceTo(clock);
      if (step < 2500) {
        srv.unified.haunt.dispatch(pid, { type: 'holdAck', commandId: `ack-${offId}-${step}`, stopGeneration: 0, channelId: chId }, clock);
      }
    }
    assert.equal(srv.unified.haunt.dispatch(pid, { type: 'finishDelivery', commandId: `fin-${offId}`, stopGeneration: 0, channelId: chId }, clock).ok, true);
  }
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');

  // 3. shopBuy over Socket.IO during BREATHER_1
  send(host, 'shopBuy', { itemId: 'brick' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.items.length === 1 && m.you.items[0].id === 'brick', 'host bought brick');
  send(guest, 'shopBuy', { itemId: 'shield' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.items.length === 1 && m.you.items[0].id === 'shield', 'guest bought shield');

  // 4. GET /api/unified/status exposes breather, coins, professionId, itemCount, and sanitized recentEvents (max 12, no secrets/falseIds)
  const breatherStatus = await getStatus();
  assert.ok(breatherStatus.breather && typeof breatherStatus.breather.remainingMs === 'number');
  const hPlayer = breatherStatus.players.find((p) => p.id === hJoin.playerId);
  const gPlayer = breatherStatus.players.find((p) => p.id === gJoin.playerId);
  assert.equal(hPlayer.professionId, 'investor');
  assert.equal(hPlayer.itemCount, 1);
  assert.ok(hPlayer.coins > 0);
  assert.equal(gPlayer.professionId, 'karen');
  assert.equal(gPlayer.itemCount, 1);
  assert.ok(Array.isArray(breatherStatus.recentEvents));
  assert.ok(breatherStatus.recentEvents.length > 0 && breatherStatus.recentEvents.length <= 12);
  assert.ok(breatherStatus.recentEvents.some((e) => e.type === 'shop-buy'));
  const statusText = JSON.stringify(breatherStatus);
  assert.equal(statusText.includes('falseIds'), false);
  assert.equal(statusText.includes(hJoin.secret), false);
  assert.equal(statusText.includes(gJoin.secret), false);
  assert.equal(statusText.includes(srv.unified.adminToken), false);

  // 5. POST /api/unified/action { action: 'skipBreather' } -> R2 (and test Socket.IO skipBreather NOT_HOST check first)
  send(guest, 'skipBreather');
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'NOT_HOST', 'guest skipBreather rejected')).code, 'NOT_HOST');

  const skipRes = await postAction({ action: 'skipBreather', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(skipRes.status, 200);
  assert.equal((await skipRes.json()).phase, 'R2');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R2', 'R2 broadcast');

  // 6. useItem over Socket.IO in R2 (shield on self + brick on Minotaur)
  const cp2 = srv.unified.haunt.checkpoint();
  for (const ep of cp2.engine.players) ep.nodeId = 'hall';
  cp2.brain.nodeId = 'hall-fork';
  srv.unified.haunt.restore(cp2);
  for (const pid of [hJoin.playerId, gJoin.playerId, 'p3']) srv.unified.haunt.getBrain().ignorePlayer(pid);

  send(guest, 'useItem', { itemId: 'shield' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.spotterArmed === true && m.you.items.length === 0, 'shield armed');
  send(host, 'useItem', { itemId: 'brick', targetId: 'minotaur' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.items.length === 1 && m.you.items[0].uses === 1, 'brick used once');

  // Verify breather is null in R2 status and recentEvents includes item-used
  const r2Status = await getStatus();
  assert.equal(r2Status.breather, null);
  assert.ok(r2Status.recentEvents.some((e) => e.type === 'item-used'));

  // Socket.IO skipBreather in R2 returns WRONG_PHASE
  send(host, 'skipBreather');
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'WRONG_PHASE', 'skipBreather in R2')).code, 'WRONG_PHASE');

  await Promise.all([host.close(), guest.close(), witness.close()]);
});

test('Wave 6 W6-A: multi-haunt (minotaur + dracula) LOBBY switcher, Dracula Socket.IO commands, status telemetry, and direct dracula server', async (t) => {
  let clock = 400000;
  const stopEvents = [];
  const resumeEvents = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    now: () => clock,
    onAllStop: (e) => stopEvents.push(e),
    onResume: (e) => resumeEvents.push(e),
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const postAction = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Default Minotaur status metadata
  const initStatus = await getStatus();
  assert.equal(srv.unified.getHauntType(), 'minotaur');
  assert.equal(initStatus.hauntType, 'minotaur');
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(initStatus.scenarioId, 'minotaur');
  assert.deepEqual(initStatus.tributes, { delivered: 0, target: 10, remaining: 10 });
  assert.equal(initStatus.wards, null);
  assert.equal(initStatus.mirror, null);
  assert.equal(initStatus.boss, null);

  // Join host and guest in LOBBY
  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  assert.equal(hJoin.isHost, true);
  assert.equal(gJoin.isHost, false);

  // Set guest trackingState to 'limited' before switching to verify trackingState preservation
  guest.sendFrame({ type: 'trackingState', commandId: 'ts-pre', stopGeneration: 0, state: 'limited' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'limited', 'guest limited before switch');

  // 2. POST /api/unified/switch-haunt auth & validation checks
  // 401 unauthenticated and guest secret
  assert.equal((await postSwitch({ hauntType: 'dracula' })).status, 401);
  assert.equal(
    (await postSwitch({ hauntType: 'dracula' }, { 'X-Haunt-Host-Secret': gJoin.secret })).status,
    401,
  );
  // 403 controller/admin token (strictly host-only)
  assert.equal(
    (await postSwitch({ hauntType: 'dracula' }, { Authorization: `Bearer ${srv.unified.adminToken}` })).status,
    403,
  );
  // 400 invalid hauntType
  assert.equal(
    (await postSwitch({ hauntType: 'frankenstein' }, { 'X-Haunt-Host-Secret': hJoin.secret })).status,
    400,
  );
  assert.equal(
    (await postSwitch({}, { 'X-Haunt-Host-Secret': hJoin.secret })).status,
    400,
  );

  // 200 host switches minotaur -> dracula in LOBBY, preserving host & guest and broadcasting Dracula snapshots
  const switchRes = await postSwitch({ hauntType: 'dracula' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.deepEqual(switchJson, {
    ok: true,
    hauntType: 'dracula',
    scenarioId: 'H6-01.dracula',
    gameType: 'hide_and_seek',
    gameTypeName: 'Hide and Seek / Prop Hunt',
    gameTypeWalkLog: 'no walk needed',
    phase: 'LOBBY',
    stopGeneration: 0,
  });
  assert.equal(srv.unified.getHauntType(), 'dracula');
  assert.equal(srv.unified.haunt.engine, undefined, 'dracula haunt must have no .engine');
  assert.equal(srv.unified.haunt.getHost(), hJoin.playerId);

  const [hDracSnap, gDracSnap] = await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula' && m.haunt.phase === 'LOBBY', 'host dracula lobby snap'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula' && m.haunt.phase === 'LOBBY', 'guest dracula lobby snap'),
  ]);
  assert.equal(hDracSnap.haunt.host, hJoin.playerId);
  assert.equal(hDracSnap.players.length, 2);
  assert.equal(gDracSnap.you.trackingState, 'limited', 'trackingState preserved across haunt switch');

  // Recover guest trackingState to tracking
  guest.sendFrame({ type: 'trackingState', commandId: 'ts-post', stopGeneration: 0, state: 'tracking' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula' && m.you.trackingState === 'tracking', 'guest tracking recovered');

  // 3. GET /api/unified/status in Dracula LOBBY
  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'dracula');
  assert.equal(lobbyStatus.scenarioId, 'H6-01.dracula');
  assert.deepEqual(lobbyStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(lobbyStatus.tributes, null);
  assert.deepEqual(lobbyStatus.wards, {
    requiredNodes: ['tribute-door', 'hall-fork'],
    placedNodes: [],
    remainingNodes: ['tribute-door', 'hall-fork'],
  });
  assert.equal(lobbyStatus.mirror.nodeId, 'spine');
  assert.equal(lobbyStatus.mirror.holyWaterApplied, false);
  assert.equal(lobbyStatus.mirror.crucifixConfirmed, false);
  assert.deepEqual(lobbyStatus.creatures, []);
  assert.equal(lobbyStatus.players.length, 2);

  // 4. Host begins Dracula via /api/unified/action -> PREP; switching now returns 409 WRONG_PHASE
  const beginRes = await postAction({ action: 'begin', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(beginRes.status, 200);
  assert.deepEqual(await beginRes.json(), { ok: true, action: 'begin', phase: 'PREP', stopGeneration: 0 });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula' && m.haunt.phase === 'PREP', 'dracula PREP');

  const lateSwitch = await postSwitch({ hauntType: 'minotaur' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(lateSwitch.status, 409);
  assert.equal((await lateSwitch.json()).code, 'WRONG_PHASE');

  // 5. Live Socket.IO Dracula commands: pickupItem (garlic-1 + garlic-2), poseUpdate movement, start -> R1
  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `w6-${++seq}`, stopGeneration: gen, ...extra });

  // Strict Zod validation check on Dracula schemas
  send(host, 'placeGarlic', { wardNodeId: 'hall-fork', bogus: 123 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict dracula schema')).code, 'BAD_COMMAND');
  send(host, 'hitDracula', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitDracula range')).code, 'BAD_COMMAND');

  send(host, 'pickupItem', { itemId: 'garlic-1' });
  await host.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('garlic-1'), 'host picked garlic-1');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'pickupItem', { itemId: 'garlic-2' });
  await guest.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('garlic-2'), 'guest picked garlic-2');

  // Verify itemCount reflects Dracula carried inventory and poseUpdate works without haunt.engine
  const prepStatus = await getStatus();
  assert.equal(prepStatus.players.find((p) => p.id === hJoin.playerId).itemCount, 1);
  assert.equal(prepStatus.players.find((p) => p.id === gJoin.playerId).itemCount, 1);
  assert.ok(prepStatus.recentEvents.some((e) => e.type === 'item-picked-up' && e.typeId === 'GARLIC' && e.foundCount === 2));

  const pkg = srv.unified.getRoomPackage();
  host.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [5, 0, 2],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'host pose moved to hall-fork');

  // Start R1 via /api/unified/action
  const startRes = await postAction({ action: 'start', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(startRes.status, 200);
  assert.equal((await startRes.json()).phase, 'R1');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'dracula R1');

  // Prevent brain/thrall interference while verifying placeGarlic + holdAck + finishGarlic
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  const r1Status = await getStatus();
  assert.equal(r1Status.phase, 'R1');
  assert.equal(r1Status.round, 1);
  assert.equal(r1Status.creatures.length, 3, 'R1 thralls exposed via status.creatures');

  send(host, 'placeGarlic', { wardNodeId: 'hall-fork', itemId: 'garlic-1' });
  const holdSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.you.hold && m.you.hold.kind === 'garlic' && m.you.hold.nodeId === 'hall-fork',
    'garlic hold started',
  );
  const channelId = holdSnap.you.hold.id;
  assert.ok(channelId);

  // Each heartbeat renews the active channel returned by the server.
  let prevLease = holdSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 4; step += 1) {
    clock += 500;
    srv.unified.haunt.advanceTo(clock);
    if (step < 3) {
      send(host, 'holdAck', { channelId });
      const ackSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === channelId && m.you.hold.leaseExpiresAt > prevLease,
        `holdAck ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }

  send(host, 'finishGarlic', { channelId });
  const wardSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && Array.isArray(m.haunt?.wards?.placedNodes) && m.haunt.wards.placedNodes.includes('hall-fork'),
    'garlic ward placed',
  );
  assert.deepEqual(wardSnap.haunt.wards.placedNodes, ['hall-fork']);
  assert.equal(wardSnap.you.inventory.length, 0);

  const afterWardStatus = await getStatus();
  assert.deepEqual(afterWardStatus.wards.placedNodes, ['hall-fork']);
  assert.equal(afterWardStatus.players.find((p) => p.id === hJoin.playerId).itemCount, 0);
  assert.ok(
    afterWardStatus.recentEvents.some((e) => e.type === 'garlic-ward-placed' && e.nodeId === 'hall-fork' && e.wardsPlaced === 1),
    'recentEvents includes safe Dracula garlic-ward-placed summary',
  );

  // 6. ALL-STOP + host-only resume over Socket.IO AND HTTP (zero haunt.engine crashes)
  send(guest, 'allStop');
  const stopEv1 = await host.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 1);
  assert.equal(stopEv1.triggeredBy, gJoin.playerId);
  assert.equal(stopEvents.length, 1);
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'STOPPED', 'STOPPED via socket');

  // Admin token cannot resume (403); host secret resumes over HTTP (200)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
      body: JSON.stringify({ stopGeneration: 1 }),
    })).status,
    403,
  );
  const httpResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: 1 }),
  });
  assert.equal(httpResume.status, 200);
  const httpResumeJson = await httpResume.json();
  assert.equal(httpResumeJson.ok, true);
  assert.equal(httpResumeJson.phase, 'R1');
  assert.equal(httpResumeJson.stopGeneration, 1);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 1);
  assert.equal(resumeEvents.length, 1);

  // HTTP ALL-STOP + Socket.IO host-only resume
  const httpStop = await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'dracula-http-stop' }),
  });
  assert.equal(httpStop.status, 200);
  const httpStopJson = await httpStop.json();
  assert.equal(httpStopJson.stopGeneration, 2);
  assert.equal(httpStopJson.phase, 'STOPPED');
  await guest.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 2);

  send(guest, 'resume', {}, 2);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'NOT_HOST', 'guest dracula resume denied')).code, 'NOT_HOST');

  send(host, 'resume', {}, 2);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 2);
  await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.stopGeneration === 2 && m.haunt?.phase === 'R1',
    'dracula R1 resumed via socket',
  );
  assert.equal(resumeEvents.length, 2);

  await Promise.all([host.close(), guest.close()]);

  // 7. Direct startup with hauntType: 'dracula'
  const directSrv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    hauntType: 'dracula',
  });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;

  assert.equal(directSrv.unified.getHauntType(), 'dracula');
  assert.equal(directSrv.unified.haunt.engine, undefined);

  const directStatusRes = await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  });
  assert.equal(directStatusRes.status, 200);
  const directStatus = await directStatusRes.json();
  assert.equal(directStatus.hauntType, 'dracula');
  assert.equal(directStatus.scenarioId, 'H6-01.dracula');
  assert.deepEqual(directStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(directStatus.tributes, null);

  const directClient = new SocketIoTestClient(directPort, 'directHost');
  await directClient.connect();
  directClient.sendFrame({ type: 'join', name: 'DirectHost' });
  await directClient.waitFrame((m) => m.type === 'joined' && m.isHost === true, 'direct dracula join');
  const directSnap = await directClient.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-01.dracula', 'direct dracula snapshot');
  assert.equal(directSnap.haunt.phase, 'LOBBY');
  assert.equal(directSnap.haunt.mirror.nodeId, 'spine');
  await directClient.close();
});

test('Wave 7 W7-A: multi-haunt Queen (H3-01.the-queen) LOBBY switcher, Queen Socket.IO commands, status telemetry, and direct queen server', async (t) => {
  let clock = 500000;
  const stopEvents = [];
  const resumeEvents = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    now: () => clock,
    onAllStop: (e) => stopEvents.push(e),
    onResume: (e) => resumeEvents.push(e),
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const postAction = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Default Minotaur status lists all 4 haunts and null/empty Queen/Talos fields
  const initStatus = await getStatus();
  assert.equal(srv.unified.getHauntType(), 'minotaur');
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(initStatus.seals, null);
  assert.deepEqual(initStatus.thaws, []);
  assert.equal(initStatus.boss, null);

  // Join host and guest in LOBBY
  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  assert.equal(hJoin.isHost, true);
  assert.equal(gJoin.isHost, false);

  // Set guest trackingState to 'limited' to verify preservation across switch-haunt
  guest.sendFrame({ type: 'trackingState', commandId: 'q-ts-pre', stopGeneration: 0, state: 'limited' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'limited', 'guest limited before queen switch');

  // 2. Host switches minotaur -> queen in LOBBY
  const switchRes = await postSwitch({ hauntType: 'queen' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.deepEqual(switchJson, {
    ok: true,
    hauntType: 'queen',
    scenarioId: 'H3-01.the-queen',
    gameType: 'freeze_tag',
    gameTypeName: 'Freeze Tag',
    gameTypeWalkLog: 'solo AI fallback allowed for freeze_tag',
    phase: 'LOBBY',
    stopGeneration: 0,
  });
  assert.equal(srv.unified.getHauntType(), 'queen');
  assert.equal(srv.unified.haunt.engine, undefined, 'queen haunt must have no .engine');
  assert.equal(srv.unified.haunt.getHost(), hJoin.playerId);

  const [hQueenSnap, gQueenSnap] = await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen' && m.haunt.phase === 'LOBBY', 'host queen lobby snap'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen' && m.haunt.phase === 'LOBBY', 'guest queen lobby snap'),
  ]);
  assert.equal(hQueenSnap.haunt.host, hJoin.playerId);
  assert.equal(hQueenSnap.players.length, 2);
  assert.equal(gQueenSnap.you.trackingState, 'limited', 'trackingState preserved across switch to queen');

  // Recover guest trackingState to tracking
  guest.sendFrame({ type: 'trackingState', commandId: 'q-ts-post', stopGeneration: 0, state: 'tracking' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen' && m.you.trackingState === 'tracking', 'guest tracking recovered');

  // Verify GET /api/unified/status in Queen LOBBY
  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'queen');
  assert.equal(lobbyStatus.scenarioId, 'H3-01.the-queen');
  assert.deepEqual(lobbyStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.seals.vent.nodeId, 'mouth');
  assert.equal(lobbyStatus.seals.vent.sealed, false);
  assert.equal(lobbyStatus.seals.door.nodeId, 'tribute-door');
  assert.equal(lobbyStatus.seals.door.sealed, false);
  assert.equal(lobbyStatus.seals.outcome, null);
  assert.deepEqual(lobbyStatus.thaws, []);
  assert.equal(lobbyStatus.players.length, 2);
  assert.equal(lobbyStatus.players.every((p) => p.webbed === false), true);

  // 3. Begin PREP via POST /api/unified/action; switching out of PREP is rejected with 409
  const beginRes = await postAction({ action: 'begin', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(beginRes.status, 200);
  assert.deepEqual(await beginRes.json(), { ok: true, action: 'begin', phase: 'PREP', stopGeneration: 0 });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen' && m.haunt.phase === 'PREP', 'queen PREP');

  const lateSwitch = await postSwitch({ hauntType: 'minotaur' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(lateSwitch.status, 409);
  assert.equal((await lateSwitch.json()).code, 'WRONG_PHASE');

  // 4. Live Socket.IO Queen commands + strict Zod validation
  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `w7-${++seq}`, stopGeneration: gen, ...extra });

  // Strict Zod schema rejections
  send(host, 'beginSeal', { anchorNodeId: 'mouth', bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict beginSeal')).code, 'BAD_COMMAND');
  send(host, 'thawTouch', { targetId: gJoin.playerId, extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict thawTouch')).code, 'BAD_COMMAND');
  send(host, 'cutWeb', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict cutWeb')).code, 'BAD_COMMAND');
  send(host, 'hitQueen', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitQueen range')).code, 'BAD_COMMAND');

  // Pickup web-cutter (host at hall) and holy-water (guest at corner-a)
  send(host, 'pickupItem', { itemId: 'web-cutter' });
  await host.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('web-cutter'), 'host picked web-cutter');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen' && m.you?.nodeId === 'corner-a', 'guest moved to corner-a');
  send(guest, 'pickupItem', { itemId: 'holy-water' });
  await guest.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('holy-water'), 'guest picked holy-water');

  // poseUpdate moves host from hall -> hall-fork without haunt.engine
  const pkg = srv.unified.getRoomPackage();
  host.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [5, 0, 2],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'host pose moved to hall-fork');

  // Start R1 via POST /api/unified/action
  const startRes = await postAction({ action: 'start', stopGeneration: 0 }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(startRes.status, 200);
  assert.equal((await startRes.json()).phase, 'R1');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'queen R1');

  const r1Status = await getStatus();
  assert.equal(r1Status.phase, 'R1');
  assert.equal(r1Status.round, 1);
  assert.equal(r1Status.creatures.length, 3, 'R1 spiderlings exposed via status.creatures');

  // Position spiderling-01 at hall-fork, park Queen away, and test Socket.IO strike + thawTouch/cancelThaw + cutWeb
  const cpR1 = srv.unified.haunt.checkpoint();
  cpR1.brain.nodeId = 'mouth';
  cpR1.brain.state = 'Patrol';
  cpR1.brain.nextStepAt = cpR1.vt + 60000;
  cpR1.spiderlings[0].nodeId = 'hall-fork';
  cpR1.players.find((p) => p.id === gJoin.playerId).nodeId = 'hall-fork';
  const hPlayerCp = cpR1.players.find((p) => p.id === hJoin.playerId);
  hPlayerCp.nodeId = 'hall-fork';
  hPlayerCp.webbed = true;
  hPlayerCp.webbedAt = cpR1.vt;
  srv.unified.haunt.restore(cpR1);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // Strike spiderling-01 over Socket.IO
  send(guest, 'strike', { targetId: 'spiderling-01' });
  const struckSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.enemies?.find((e) => e.id === 'spiderling-01')?.health === 20,
    'spiderling struck',
  );
  assert.equal(struckSnap.haunt.enemies.find((e) => e.id === 'spiderling-01').health, 20);

  // Verify webbed + thawTouch + cancelThaw + cutWeb over Socket.IO & status telemetry
  const webbedStatus = await getStatus();
  assert.equal(webbedStatus.players.find((p) => p.id === hJoin.playerId).webbed, true);
  assert.equal(webbedStatus.players.find((p) => p.id === gJoin.playerId).webbed, false);

  send(guest, 'thawTouch', { targetId: hJoin.playerId });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.thaws?.length === 1, 'thawTouch started');
  const thawingStatus = await getStatus();
  assert.equal(thawingStatus.thaws.length, 1);
  assert.equal(thawingStatus.thaws[0].helperId, gJoin.playerId);
  assert.equal(thawingStatus.thaws[0].targetId, hJoin.playerId);
  assert.ok(thawingStatus.recentEvents.some((e) => e.type === 'thaw-started' && e.helperId === gJoin.playerId));

  send(guest, 'cancelThaw');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.thaws?.length === 0, 'thawTouch cancelled');

  send(host, 'cutWeb');
  const freedSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.webbed === false, 'cutWeb freed host');
  assert.equal(freedSnap.you.webbed, false);
  const afterCutStatus = await getStatus();
  assert.equal(afterCutStatus.players.find((p) => p.id === hJoin.playerId).webbed, false);
  assert.ok(afterCutStatus.recentEvents.some((e) => e.type === 'web-cut' && e.usesRemaining === 2));

  // 5. Advance into R3 to verify hitQueen stun + beginSeal/holdAck/finishSeal over Socket.IO
  const cpClearR1 = srv.unified.haunt.checkpoint();
  for (const e of cpClearR1.spiderlings) { e.health = 0; e.status = 'DEAD'; }
  cpClearR1.spiderlings[0].health = 20;
  cpClearR1.spiderlings[0].status = 'ALIVE';
  cpClearR1.spiderlings[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpClearR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(gJoin.playerId, { type: 'strike', commandId: 'q-clear-r1', stopGeneration: 0, targetId: 'spiderling-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'q-skip-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpClearR2 = srv.unified.haunt.checkpoint();
  for (const w of cpClearR2.broods.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpClearR2.broods.waves[0].status = 'COMPLETED';
  cpClearR2.broods.currentWaveIndex = 1;
  cpClearR2.broods.waves[1].status = 'ACTIVE';
  cpClearR2.broods.waves[1].enemies[0].health = 20;
  cpClearR2.broods.waves[1].enemies[0].status = 'ALIVE';
  cpClearR2.broods.waves[1].enemies[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpClearR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(gJoin.playerId, { type: 'strike', commandId: 'q-clear-r2', stopGeneration: 0, targetId: cpClearR2.broods.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'q-skip-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position guest (with holy-water) and Queen at mouth; stun Queen via hitQueen, then complete 5s Vent seal
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'mouth';
  cpR3.brain.nodeId = 'mouth';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextQueenWebAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  await landThreeHits(
    guest, () => send(guest, 'hitQueen', { amount: 20 }), () => { clock += 1000; },
    (m) => m.queen?.state === 'Stunned',
  );

  send(guest, 'beginSeal', { anchorNodeId: 'mouth', itemId: 'holy-water' });
  const sealHoldSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'seal' && m.you.hold.slot === 'vent',
    'seal hold started',
  );
  const sealChannelId = sealHoldSnap.you.hold.id;
  assert.ok(sealChannelId);

  let prevLease = sealHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 5; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 4) {
      send(guest, 'holdAck', { channelId: sealChannelId });
      const ackSnap = await guest.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === sealChannelId && m.you.hold.leaseExpiresAt > prevLease,
        `seal holdAck ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }

  send(guest, 'finishSeal', { channelId: sealChannelId });
  const sealedSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.seals?.vent?.sealed === true,
    'vent sealed',
  );
  assert.equal(sealedSnap.haunt.seals.vent.sealed, true);
  assert.equal(sealedSnap.haunt.seals.door.sealed, false);

  const afterSealStatus = await getStatus();
  assert.equal(afterSealStatus.seals.vent.sealed, true);
  assert.equal(afterSealStatus.seals.door.sealed, false);
  assert.ok(
    afterSealStatus.recentEvents.some((e) => e.type === 'anchor-sealed' && e.slot === 'vent' && e.nodeId === 'mouth'),
    'recentEvents includes safe Queen anchor-sealed summary',
  );

  // 6. ALL-STOP + host-only resume over Socket.IO and HTTP
  send(guest, 'allStop');
  const stopEv1 = await host.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 1);
  assert.equal(stopEv1.triggeredBy, gJoin.playerId);
  assert.equal(stopEvents.length, 1);
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'STOPPED', 'queen STOPPED via socket');

  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
      body: JSON.stringify({ stopGeneration: 1 }),
    })).status,
    403,
  );
  const httpResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: 1 }),
  });
  assert.equal(httpResume.status, 200);
  const httpResumeJson = await httpResume.json();
  assert.equal(httpResumeJson.ok, true);
  assert.equal(httpResumeJson.phase, 'R3');
  assert.equal(httpResumeJson.stopGeneration, 1);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 1);
  assert.equal(resumeEvents.length, 1);

  const httpStop = await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'queen-http-stop' }),
  });
  assert.equal(httpStop.status, 200);
  const httpStopJson = await httpStop.json();
  assert.equal(httpStopJson.stopGeneration, 2);
  assert.equal(httpStopJson.phase, 'STOPPED');
  await guest.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 2);

  send(guest, 'resume', {}, 2);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'NOT_HOST', 'guest queen resume denied')).code, 'NOT_HOST');

  send(host, 'resume', {}, 2);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 2);
  await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.stopGeneration === 2 && m.haunt?.phase === 'R3',
    'queen R3 resumed via socket',
  );
  assert.equal(resumeEvents.length, 2);

  await Promise.all([host.close(), guest.close()]);

  // 7. Direct startup with hauntType: 'queen'
  const directSrv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    hauntType: 'queen',
  });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;

  assert.equal(directSrv.unified.getHauntType(), 'queen');
  assert.equal(directSrv.unified.haunt.engine, undefined);

  const directStatusRes = await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  });
  assert.equal(directStatusRes.status, 200);
  const directStatus = await directStatusRes.json();
  assert.equal(directStatus.hauntType, 'queen');
  assert.equal(directStatus.scenarioId, 'H3-01.the-queen');
  assert.deepEqual(directStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.seals, null);
  assert.deepEqual(directStatus.thaws, []);

  const directClient = new SocketIoTestClient(directPort, 'directQueenHost');
  await directClient.connect();
  directClient.sendFrame({ type: 'join', name: 'DirectQueenHost' });
  await directClient.waitFrame((m) => m.type === 'joined' && m.isHost === true, 'direct queen join');
  const directSnap = await directClient.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H3-01.the-queen', 'direct queen snapshot');
  assert.equal(directSnap.haunt.phase, 'LOBBY');
  assert.equal(directSnap.haunt.seals.vent.nodeId, 'mouth');
  assert.equal(directSnap.haunt.seals.door.nodeId, 'tribute-door');

  const joinedStatusRes = await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  });
  assert.equal(joinedStatusRes.status, 200);
  const joinedStatus = await joinedStatusRes.json();
  assert.equal(joinedStatus.seals.vent.nodeId, 'mouth');
  assert.equal(joinedStatus.players[0].webbed, false);
  await directClient.close();
});

test('Wave 8 W8-A: multi-haunt Talos (H10-01.talos) LOBBY switcher, Talos Socket.IO commands, status telemetry, and direct talos server', async (t) => {
  let clock = 600000;
  const stopEvents = [];
  const resumeEvents = [];
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    now: () => clock,
    onAllStop: (e) => stopEvents.push(e),
    onResume: (e) => resumeEvents.push(e),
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Default Minotaur status lists all 4 haunts, non-null tributes, null boss
  const initStatus = await getStatus();
  assert.equal(srv.unified.getHauntType(), 'minotaur');
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.deepEqual(initStatus.tributes, { delivered: 0, target: 10, remaining: 10 });
  assert.equal(initStatus.boss, null);

  // Join host and guest in LOBBY
  const host = new SocketIoTestClient(port, 'host');
  const guest = new SocketIoTestClient(port, 'guest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');
  assert.equal(hJoin.isHost, true);
  assert.equal(gJoin.isHost, false);

  // Set guest trackingState to 'limited' to verify preservation across switch-haunt
  guest.sendFrame({ type: 'trackingState', commandId: 't-ts-pre', stopGeneration: 0, state: 'limited' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'limited', 'guest limited before talos switch');

  // 2. Host switches minotaur -> talos in LOBBY
  const switchRes = await postSwitch({ hauntType: 'talos' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.deepEqual(switchJson, {
    ok: true,
    hauntType: 'talos',
    scenarioId: 'H10-01.talos',
    gameType: 'obstacle_trap',
    gameTypeName: 'Obstacle Trap',
    gameTypeWalkLog: 'no walk needed',
    phase: 'LOBBY',
    stopGeneration: 0,
  });
  assert.equal(srv.unified.getHauntType(), 'talos');
  assert.equal(srv.unified.haunt.engine, undefined, 'talos haunt must have no .engine');
  assert.equal(srv.unified.haunt.getHost(), hJoin.playerId);

  const [hTalosSnap, gTalosSnap] = await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.haunt.phase === 'LOBBY', 'host talos lobby snap'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.haunt.phase === 'LOBBY', 'guest talos lobby snap'),
  ]);
  assert.equal(hTalosSnap.haunt.host, hJoin.playerId);
  assert.equal(hTalosSnap.players.length, 2);
  assert.equal(gTalosSnap.you.trackingState, 'limited', 'trackingState preserved across switch to talos');

  // Recover guest trackingState to tracking
  guest.sendFrame({ type: 'trackingState', commandId: 't-ts-post', stopGeneration: 0, state: 'tracking' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.you.trackingState === 'tracking', 'guest tracking recovered');

  // Verify GET /api/unified/status in Talos LOBBY
  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'talos');
  assert.equal(lobbyStatus.scenarioId, 'H10-01.talos');
  assert.deepEqual(lobbyStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(lobbyStatus.tributes, null);
  assert.deepEqual(lobbyStatus.boss, {
    hp: 200,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    empShutdown: false,
    empRemainingMs: 0,
    defuseAvailable: false,
    defuseNodeId: 'spine',
    ankleNodeId: 'tribute-door',
    outcome: null,
  });
  assert.equal(lobbyStatus.players.length, 2);

  // 3. Live Socket.IO Talos commands + strict Zod validation
  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `w8-${++seq}`, stopGeneration: gen, ...extra });

  // Begin PREP via Socket.IO; switching out of PREP is rejected with 409
  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.haunt.phase === 'PREP', 'talos PREP');

  const lateSwitch = await postSwitch({ hauntType: 'minotaur' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(lateSwitch.status, 409);
  assert.equal((await lateSwitch.json()).code, 'WRONG_PHASE');

  // Strict Zod schema rejections on unknown / out-of-range Talos fields
  send(host, 'hitTalos', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitTalos amount 0')).code, 'BAD_COMMAND');
  send(host, 'hitTalos', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitTalos amount 201')).code, 'BAD_COMMAND');
  send(host, 'hitTalos', { amount: 20, extra: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitTalos extra')).code, 'BAD_COMMAND');
  send(host, 'strikeAnkle', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strikeAnkle bogus')).code, 'BAD_COMMAND');
  send(host, 'useEmp', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'useEmp extra')).code, 'BAD_COMMAND');
  send(host, 'beginDefuse', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginDefuse bogus')).code, 'BAD_COMMAND');
  send(host, 'finishDefuse', { extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishDefuse extra')).code, 'BAD_COMMAND');

  // Pickup defuse-kit (host at hall), emp-disruptor (guest at corner-a), and arc-wrench (guest at corner-b)
  send(host, 'pickupItem', { itemId: 'defuse-kit' });
  await host.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('defuse-kit'), 'host picked defuse-kit');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.you?.nodeId === 'corner-a', 'guest moved to corner-a');
  send(guest, 'pickupItem', { itemId: 'emp-disruptor' });
  await guest.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('emp-disruptor'), 'guest picked emp-disruptor');

  send(guest, 'move', { toNodeId: 'corner-b' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos' && m.you?.nodeId === 'corner-b', 'guest moved to corner-b');
  send(guest, 'pickupItem', { itemId: 'arc-wrench' });
  await guest.waitFrame((m) => m.type === 'snapshot' && Array.isArray(m.you?.inventory) && m.you.inventory.includes('arc-wrench'), 'guest picked arc-wrench');

  // poseUpdate moves host from hall -> hall-fork without haunt.engine
  const pkg = srv.unified.getRoomPackage();
  host.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [5, 0, 2],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'host pose moved to hall-fork');

  // Start R1 via Socket.IO
  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'talos R1');

  const r1Status = await getStatus();
  assert.equal(r1Status.phase, 'R1');
  assert.equal(r1Status.round, 1);
  assert.equal(r1Status.tributes, null);
  assert.equal(r1Status.creatures.length, 3, 'R1 scout drones exposed via status.creatures');

  // Position scout-drone-01 at hall-fork, park Talos away, and test Socket.IO strike
  const cpR1 = srv.unified.haunt.checkpoint();
  cpR1.brain.nodeId = 'mouth';
  cpR1.brain.state = 'Patrol';
  cpR1.brain.nextStepAt = cpR1.vt + 60000;
  cpR1.scouts[0].nodeId = 'hall-fork';
  cpR1.players.find((p) => p.id === hJoin.playerId).nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpR1);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  send(host, 'strike', { targetId: 'scout-drone-01' });
  const struckSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.enemies?.find((e) => e.id === 'scout-drone-01')?.health === 20,
    'scout-drone-01 struck',
  );
  assert.equal(struckSnap.haunt.enemies.find((e) => e.id === 'scout-drone-01').health, 20);

  // 4. Advance into R3 to verify strikeAnkle, hitTalos, useEmp, ALL-STOP/resume, and beginDefuse/holdAck/finishDefuse over Socket.IO
  const cpClearR1 = srv.unified.haunt.checkpoint();
  for (const e of cpClearR1.scouts) { e.health = 0; e.status = 'DEAD'; }
  cpClearR1.scouts[0].health = 20;
  cpClearR1.scouts[0].status = 'ALIVE';
  cpClearR1.scouts[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpClearR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 't-clear-r1', stopGeneration: 0, targetId: 'scout-drone-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 't-skip-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpClearR2 = srv.unified.haunt.checkpoint();
  for (const w of cpClearR2.securityWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpClearR2.securityWaves.waves[0].status = 'COMPLETED';
  cpClearR2.securityWaves.currentWaveIndex = 1;
  cpClearR2.securityWaves.waves[1].status = 'ACTIVE';
  cpClearR2.securityWaves.waves[1].enemies[0].health = 20;
  cpClearR2.securityWaves.waves[1].enemies[0].status = 'ALIVE';
  cpClearR2.securityWaves.waves[1].enemies[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpClearR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 't-clear-r2', stopGeneration: 0, targetId: cpClearR2.securityWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 't-skip-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position host (defuse-kit) at spine, guest (emp-disruptor + arc-wrench) at tribute-door, Talos at spine
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'spine';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'tribute-door';
  cpR3.brain.nodeId = 'spine';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextTalosShockAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // strikeAnkle with arc-wrench: 60 dmg (200 -> 140) and stuns Talos
  send(guest, 'strikeAnkle', { itemId: 'arc-wrench' });
  const ankleSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'R3' && m.haunt?.boss?.hp === 140,
    'talos ankle struck',
  );
  assert.equal(ankleSnap.haunt.boss.hp, 140);
  assert.equal(ankleSnap.talos.state, 'Stunned');

  // hitTalos from host at spine: 20 dmg (140 -> 120)
  send(host, 'hitTalos', { amount: 20 });
  const hitSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.boss?.hp === 120,
    'talos hit',
  );
  assert.equal(hitSnap.haunt.boss.hp, 120);

  // useEmp from guest: opens 10s EMP shutdown window even at 120 HP
  send(guest, 'useEmp', { itemId: 'emp-disruptor' });
  const empSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.boss?.empShutdown === true,
    'talos emp shutdown',
  );
  assert.equal(empSnap.haunt.boss.defuseAvailable, true);
  assert.equal(empSnap.talos.state, 'Down');

  const empStatus = await getStatus();
  assert.equal(empStatus.boss.hp, 120);
  assert.equal(empStatus.boss.empShutdown, true);
  assert.equal(empStatus.boss.defuseAvailable, true);
  assert.equal(empStatus.tributes, null);
  assert.ok(
    empStatus.recentEvents.some((e) => e.type === 'talos-ankle-struck' && e.wrenchUsed === true && e.damageDealt === 60),
    'recentEvents includes safe Talos talos-ankle-struck summary',
  );
  assert.ok(
    empStatus.recentEvents.some((e) => e.type === 'talos-emp-shutdown' && e.durationMs === 10000 && e.usesRemaining === 2),
    'recentEvents includes safe Talos talos-emp-shutdown summary',
  );

  // 5. ALL-STOP + host-only resume over Socket.IO AND HTTP (EMP window preserved while STOPPED)
  send(guest, 'allStop');
  const stopEv1 = await host.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 1);
  assert.equal(stopEv1.triggeredBy, gJoin.playerId);
  assert.equal(stopEvents.length, 1);
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'STOPPED', 'talos STOPPED via socket');

  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
      body: JSON.stringify({ stopGeneration: 1 }),
    })).status,
    403,
  );
  const httpResume = await fetch(`http://127.0.0.1:${port}/api/unified/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': hJoin.secret },
    body: JSON.stringify({ stopGeneration: 1 }),
  });
  assert.equal(httpResume.status, 200);
  const httpResumeJson = await httpResume.json();
  assert.equal(httpResumeJson.ok, true);
  assert.equal(httpResumeJson.phase, 'R3');
  assert.equal(httpResumeJson.stopGeneration, 1);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 1);
  assert.equal(resumeEvents.length, 1);

  const httpStop = await fetch(`http://127.0.0.1:${port}/api/unified/all-stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.unified.adminToken}` },
    body: JSON.stringify({ reason: 'talos-http-stop' }),
  });
  assert.equal(httpStop.status, 200);
  const httpStopJson = await httpStop.json();
  assert.equal(httpStopJson.stopGeneration, 2);
  assert.equal(httpStopJson.phase, 'STOPPED');
  await guest.waitEvent('unifiedAllStop', (e) => e.stopGeneration === 2);

  send(guest, 'resume', {}, 2);
  assert.equal((await guest.waitFrame((m) => m.type === 'error' && m.code === 'NOT_HOST', 'guest talos resume denied')).code, 'NOT_HOST');

  send(host, 'resume', {}, 2);
  await guest.waitEvent('unifiedResumed', (e) => e.stopGeneration === 2);
  await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.stopGeneration === 2 && m.haunt?.phase === 'R3',
    'talos R3 resumed via socket',
  );
  assert.equal(resumeEvents.length, 2);

  // 6. Complete 5s defuse hold (beginDefuse -> holdAck -> finishDefuse) over Socket.IO -> COMPLETE
  send(host, 'beginDefuse', { itemId: 'defuse-kit' });
  const defuseHoldSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'defuse' && m.you.hold.nodeId === 'spine',
    'defuse hold started',
  );
  const defuseChannelId = defuseHoldSnap.you.hold.id;
  assert.ok(defuseChannelId);

  let prevLease = defuseHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 5; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 4) {
      send(host, 'holdAck', { channelId: defuseChannelId });
      const ackSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === defuseChannelId && m.you.hold.leaseExpiresAt > prevLease,
        `defuse holdAck ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }

  send(host, 'finishDefuse', { channelId: defuseChannelId });
  const completeSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'talos defused COMPLETE',
  );
  assert.equal(completeSnap.haunt.boss.outcome, 'TALOS_DEFUSED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.boss.outcome, 'TALOS_DEFUSED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(
    finalStatus.recentEvents.some((e) => e.type === 'talos-defused' && e.outcome === 'TALOS_DEFUSED' && e.nodeId === 'spine'),
    'recentEvents includes safe Talos talos-defused summary',
  );

  await Promise.all([host.close(), guest.close()]);

  // 7. Direct startup with hauntType: 'talos'
  const directSrv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    hauntType: 'talos',
  });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;

  assert.equal(directSrv.unified.getHauntType(), 'talos');
  assert.equal(directSrv.unified.haunt.engine, undefined);

  const directStatusRes = await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  });
  assert.equal(directStatusRes.status, 200);
  const directStatus = await directStatusRes.json();
  assert.equal(directStatus.hauntType, 'talos');
  assert.equal(directStatus.scenarioId, 'H10-01.talos');
  assert.deepEqual(directStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.boss, null);

  const directClient = new SocketIoTestClient(directPort, 'directTalosHost');
  await directClient.connect();
  directClient.sendFrame({ type: 'join', name: 'DirectTalosHost' });
  await directClient.waitFrame((m) => m.type === 'joined' && m.isHost === true, 'direct talos join');
  const directSnap = await directClient.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H10-01.talos', 'direct talos snapshot');
  assert.equal(directSnap.haunt.phase, 'LOBBY');
  assert.equal(directSnap.haunt.boss.maxHp, 100);
  assert.equal(directSnap.haunt.boss.defuseNodeId, 'spine');
  assert.equal(directSnap.haunt.boss.ankleNodeId, 'tribute-door');

  const joinedStatusRes = await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  });
  assert.equal(joinedStatusRes.status, 200);
  const joinedStatus = await joinedStatusRes.json();
  assert.equal(joinedStatus.hauntType, 'talos');
  assert.equal(joinedStatus.scenarioId, 'H10-01.talos');
  assert.equal(joinedStatus.tributes, null);
  assert.equal(joinedStatus.boss.maxHp, 100);
  assert.equal(joinedStatus.boss.defuseNodeId, 'spine');
  assert.equal(joinedStatus.boss.ankleNodeId, 'tribute-door');
  await directClient.close();
});

test('Wave 9 W9-C1: Golem (H8-01.golem-wipe) LOBBY switcher, strict Zod validation, poseUpdate RED-light motion, useMezuzah/hitGolem/wipe, and direct golem server', async (t) => {
  let clock = 700000;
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Initial status exposes all 16 haunts and all 11 locked game types
  const initStatus = await getStatus();
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(initStatus.availableGameTypes.length, 11);
  assert.equal(initStatus.availableGameTypes[0].id, 'hide_and_seek');
  assert.equal(initStatus.availableGameTypes[10].id, 'red_light_green_light');
  assert.equal(initStatus.gameType, 'scavenger_hunt');
  assert.equal(initStatus.golem, null);
  assert.equal(initStatus.flood, null);

  // Join host and guest
  const host = new SocketIoTestClient(port, 'golemHost');
  const guest = new SocketIoTestClient(port, 'golemGuest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // 2. Host switches to golem in LOBBY -> resets gameType to red_light_green_light
  const switchRes = await postSwitch({ hauntType: 'golem' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.ok, true);
  assert.equal(switchJson.hauntType, 'golem');
  assert.equal(switchJson.scenarioId, 'H8-01.golem-wipe');
  assert.equal(switchJson.gameType, 'red_light_green_light');
  assert.equal(srv.unified.getHauntType(), 'golem');
  assert.equal(srv.unified.getGameType(), 'red_light_green_light');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H8-01.golem-wipe' && m.haunt.phase === 'LOBBY', 'host golem lobby'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H8-01.golem-wipe' && m.haunt.phase === 'LOBBY', 'guest golem lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'golem');
  assert.equal(lobbyStatus.scenarioId, 'H8-01.golem-wipe');
  assert.equal(lobbyStatus.gameType, 'red_light_green_light');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.flood, null);
  assert.equal(lobbyStatus.golem.maxHp, 200);
  assert.equal(lobbyStatus.golem.wipeNodeId, 'mouth');
  assert.equal(lobbyStatus.boss.maxHp, 200);

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `g9-${++seq}`, stopGeneration: gen, ...extra });

  // 3. Begin PREP, validate strict Zod schemas on Golem commands
  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H8-01.golem-wipe' && m.haunt.phase === 'PREP', 'golem PREP');

  send(host, 'hitGolem', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitGolem 0')).code, 'BAD_COMMAND');
  send(host, 'hitGolem', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitGolem 201')).code, 'BAD_COMMAND');
  send(host, 'useMezuzah', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'useMezuzah bogus')).code, 'BAD_COMMAND');
  send(host, 'beginWipe', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginWipe bogus')).code, 'BAD_COMMAND');
  send(host, 'finishWipe', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishWipe extra')).code, 'BAD_COMMAND');
  send(host, 'reportMotion', { unknownField: 123 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'reportMotion bogus')).code, 'BAD_COMMAND');

  // Pickup iron-chisel (host at hall) and mezuzah-ward (guest at corner-a)
  send(host, 'pickupItem', { itemId: 'iron-chisel' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('iron-chisel'), 'host iron-chisel');
  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'pickupItem', { itemId: 'mezuzah-ward' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('mezuzah-ward'), 'guest mezuzah-ward');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'golem R1');

  // Fast-forward R1 & R2 to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.sentinels) { e.health = 0; e.status = 'DEAD'; }
  cpR1.sentinels[0].health = 20;
  cpR1.sentinels[0].status = 'ALIVE';
  cpR1.sentinels[0].nodeId = 'hall';
  cpR1.players.find((p) => p.id === hJoin.playerId).nodeId = 'hall';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'g-clr-r1', stopGeneration: 0, targetId: 'clay-sentinel-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'g-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.wardenWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.wardenWaves.waves[0].status = 'COMPLETED';
  cpR2.wardenWaves.currentWaveIndex = 1;
  cpR2.wardenWaves.waves[1].status = 'ACTIVE';
  cpR2.wardenWaves.waves[1].enemies[0].health = 20;
  cpR2.wardenWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.wardenWaves.waves[1].enemies[0].nodeId = 'hall';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'g-clr-r2', stopGeneration: 0, targetId: cpR2.wardenWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'g-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position host (iron-chisel) & guest (mezuzah-ward) at mouth with Golem in RED light
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'mouth';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'mouth';
  cpR3.brain.nodeId = 'mouth';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextGolemChargeAt = cpR3.vt + 60000;
  cpR3.light = { active: true, state: 'RED', changedAt: cpR3.vt, nextAt: cpR3.vt + 4000 };
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // 4. Physical poseUpdate movement during RED light forwards reportMotion to Golem -> 20 HP gaze hit!
  const pkg = srv.unified.getRoomPackage();
  const mouthBinding = pkg.nodeBindings.find((nb) => nb.nodeId === 'mouth');
  assert.ok(mouthBinding);
  guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [mouthBinding.position[0], 1.6, mouthBinding.position[2]],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  await guest.waitEvent('partyPoses');

  clock += 400;
  guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [mouthBinding.position[0] + 0.35, 1.6, mouthBinding.position[2]],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  const gazeHitSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'R3' && m.you?.hp === 80,
    'golem RED-light pose gaze hit',
  );
  assert.equal(gazeHitSnap.you.hp, 80);

  // 5. useMezuzah (35 dmg) + hitGolem (20 dmg) -> 55 dmg in 5s suppresses Golem, then 3s wipe -> COMPLETE
  send(guest, 'useMezuzah', { itemId: 'mezuzah-ward' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.golem?.hp === 165, 'golem mezuzah hit');

  send(host, 'hitGolem', { amount: 20 });
  const suppressedSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.golem?.suppressed === true && m.haunt?.golem?.wipeAvailable === true,
    'golem suppressed',
  );
  assert.equal(suppressedSnap.haunt.golem.hp, 145);

  send(host, 'beginWipe', { itemId: 'iron-chisel' });
  const wipeHoldSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'wipe',
    'golem wipe started',
  );
  const wipeChannelId = wipeHoldSnap.you.hold.id;
  let prevLease = wipeHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 3; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 2) {
      send(host, 'holdAck', { channelId: wipeChannelId });
      const ackSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === wipeChannelId && m.you.hold.leaseExpiresAt > prevLease,
        `wipe holdAck ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }

  send(host, 'finishWipe', { channelId: wipeChannelId });
  const completeSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'golem COMPLETE',
  );
  assert.equal(completeSnap.haunt.golem.outcome, 'GOLEM_WIPED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.golem.outcome, 'GOLEM_WIPED');
  assert.equal(finalStatus.boss.outcome, 'GOLEM_WIPED');
  assert.equal(finalStatus.tributes, null);

  await Promise.all([host.close(), guest.close()]);

  // 6. Direct startup with hauntType: 'golem'
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'golem' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'golem');
  assert.equal(directSrv.unified.getGameType(), 'red_light_green_light');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'golem');
  assert.equal(directStatus.scenarioId, 'H8-01.golem-wipe');
  assert.equal(directStatus.gameType, 'red_light_green_light');
  assert.equal(directStatus.tributes, null);
});

test('Wave 9 W9-C1: Drowned Ghost (H4-03.drowned-seal) LOBBY switcher, strict Zod validation, flood telemetry, Salt-Pour-Place ritual, and direct drowned server', async (t) => {
  let clock = 800000;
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const host = new SocketIoTestClient(port, 'drownedHost');
  const guest = new SocketIoTestClient(port, 'drownedGuest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // Switch to drowned in LOBBY -> default gameType spreading_gas
  const switchRes = await postSwitch({ hauntType: 'drowned' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.hauntType, 'drowned');
  assert.equal(switchJson.scenarioId, 'H4-03.drowned-seal');
  assert.equal(switchJson.gameType, 'spreading_gas');
  assert.equal(srv.unified.getHauntType(), 'drowned');
  assert.equal(srv.unified.getGameType(), 'spreading_gas');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H4-03.drowned-seal' && m.haunt.phase === 'LOBBY', 'host drowned lobby'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H4-03.drowned-seal' && m.haunt.phase === 'LOBBY', 'guest drowned lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'drowned');
  assert.equal(lobbyStatus.scenarioId, 'H4-03.drowned-seal');
  assert.equal(lobbyStatus.gameType, 'spreading_gas');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.golem, null);
  assert.equal(lobbyStatus.boss, null);
  assert.equal(lobbyStatus.flood.waterLevel, 0);
  assert.equal(lobbyStatus.flood.saltNodeId, 'tribute-door');
  assert.equal(lobbyStatus.flood.pourNodeId, 'mouth');
  assert.equal(lobbyStatus.flood.placeNodeId, 'corner-b');

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `d9-${++seq}`, stopGeneration: gen, ...extra });

  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H4-03.drowned-seal' && m.haunt.phase === 'PREP', 'drowned PREP');

  // Strict Zod validation on Drowned commands
  send(host, 'hitDrowned', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitDrowned 0')).code, 'BAD_COMMAND');
  send(host, 'beginSalt', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginSalt bogus')).code, 'BAD_COMMAND');
  send(host, 'finishSalt', { extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishSalt extra')).code, 'BAD_COMMAND');
  send(host, 'beginPour', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginPour bogus')).code, 'BAD_COMMAND');
  send(host, 'finishPour', { extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishPour extra')).code, 'BAD_COMMAND');
  send(host, 'beginPlace', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginPlace bogus')).code, 'BAD_COMMAND');
  send(host, 'finishPlace', { extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishPlace extra')).code, 'BAD_COMMAND');

  // Pickup sea-salt (host at corner-a) and blessing-flask (guest at corner-b)
  send(host, 'move', { toNodeId: 'corner-a' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'host corner-a');
  send(host, 'pickupItem', { itemId: 'sea-salt' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('sea-salt'), 'host sea-salt');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'move', { toNodeId: 'corner-b' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-b', 'guest corner-b');
  send(guest, 'pickupItem', { itemId: 'blessing-flask' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('blessing-flask'), 'guest blessing-flask');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'drowned R1');

  // Fast-forward R1 & R2 to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.wraiths) { e.health = 0; e.status = 'DEAD'; }
  cpR1.wraiths[0].health = 20;
  cpR1.wraiths[0].status = 'ALIVE';
  cpR1.wraiths[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'd-clr-r1', stopGeneration: 0, targetId: 'tide-wraith-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'd-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.shadeWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.shadeWaves.waves[0].status = 'COMPLETED';
  cpR2.shadeWaves.currentWaveIndex = 1;
  cpR2.shadeWaves.waves[1].status = 'ACTIVE';
  cpR2.shadeWaves.waves[1].enemies[0].health = 20;
  cpR2.shadeWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.shadeWaves.waves[1].enemies[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'd-clr-r2', stopGeneration: 0, targetId: cpR2.shadeWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'd-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position host (sea-salt) at tribute-door, guest (blessing-flask) at mouth, Drowned Ghost at tribute-door
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'tribute-door';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'mouth';
  cpR3.brain.nodeId = 'tribute-door';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextGhostSurgeAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // The salt carrier has no silver bell and needs three ordinary hits.
  await landThreeHits(
    host, () => send(host, 'hitDrowned', { amount: 20 }), () => { clock += 1000; },
    (m) => m.drowned?.state === 'Stunned',
  );

  // Step 1: Host Salts tribute-door (5s)
  send(host, 'beginSalt', { itemId: 'sea-salt' });
  const saltHoldSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'salt', 'salt started');
  const saltId = saltHoldSnap.you.hold.id;
  let prevLease = saltHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 5; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 4) {
      send(host, 'holdAck', { channelId: saltId });
      const ackSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === saltId && m.you.hold.leaseExpiresAt > prevLease,
        `salt ack ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }
  send(host, 'finishSalt', { channelId: saltId });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.flood?.salted === true, 'salted');

  // Step 2: Guest Pours at mouth (3s, distinct player)
  send(guest, 'beginPour', { itemId: 'blessing-flask' });
  const pourHoldSnap = await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'pour', 'pour started');
  const pourId = pourHoldSnap.you.hold.id;
  prevLease = pourHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 3; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 2) {
      send(guest, 'holdAck', { channelId: pourId });
      const ackSnap = await guest.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === pourId && m.you.hold.leaseExpiresAt > prevLease,
        `pour ack ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }
  send(guest, 'finishPour', { channelId: pourId });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.flood?.poured === true, 'poured');

  // Step 3: Host carries drowned-relic from hall to corner-b and Places (3s) -> COMPLETE
  const cpRelic = srv.unified.haunt.checkpoint();
  cpRelic.players.find((p) => p.id === hJoin.playerId).nodeId = 'hall';
  srv.unified.haunt.restore(cpRelic);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  send(host, 'pickupItem', { itemId: 'drowned-relic' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.flood?.relicCarriedBy === hJoin.playerId, 'relic picked');
  send(host, 'move', { toNodeId: 'corner-a' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'host corner-a');
  send(host, 'move', { toNodeId: 'corner-b' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-b', 'host corner-b');

  send(host, 'beginPlace', { itemId: 'drowned-relic' });
  const placeHoldSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'place', 'place started');
  const placeId = placeHoldSnap.you.hold.id;
  prevLease = placeHoldSnap.you.hold.leaseExpiresAt;
  for (let step = 0; step < 3; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 2) {
      send(host, 'holdAck', { channelId: placeId });
      const ackSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.you?.hold?.id === placeId && m.you.hold.leaseExpiresAt > prevLease,
        `place ack ${step}`,
      );
      prevLease = ackSnap.you.hold.leaseExpiresAt;
    }
  }
  send(host, 'finishPlace', { channelId: placeId });
  const sealedSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE', 'drowned COMPLETE');
  assert.equal(sealedSnap.haunt.flood.outcome, 'DROWNED_SEALED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.flood.salted, true);
  assert.equal(finalStatus.flood.poured, true);
  assert.equal(finalStatus.flood.placed, true);
  assert.equal(finalStatus.flood.outcome, 'DROWNED_SEALED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(finalStatus.recentEvents.some((e) => e.type === 'drowned-sealed' && e.outcome === 'DROWNED_SEALED'));

  await Promise.all([host.close(), guest.close()]);

  // Direct startup with hauntType: 'drowned'
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'drowned' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'drowned');
  assert.equal(directSrv.unified.getGameType(), 'spreading_gas');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'drowned');
  assert.equal(directStatus.scenarioId, 'H4-03.drowned-seal');
  assert.equal(directStatus.gameType, 'spreading_gas');
  assert.equal(directStatus.tributes, null);
});

test('Wave 9 W9-C1: 11 locked game types, Haunt Math V2 auto walk, poseUpdate RLGL motion telemetry, Mafia strict traitor privacy, and castGameVote', async (t) => {
  // Part A: Game-type switching (red_light_green_light + auto Haunt Math V2 walk) & poseUpdate RED-light movement
  let clockA = 900000;
  const srvA = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    seed: 7,
    now: () => clockA,
  });
  t.after(() => srvA.close());
  const { port: portA } = await srvA.whenReady;

  const getStatusA = async () => {
    const res = await fetch(`http://127.0.0.1:${portA}/api/unified/status`, {
      headers: { Authorization: `Bearer ${srvA.unified.adminToken}` },
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  const postSwitchA = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${portA}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const p1 = new SocketIoTestClient(portA, 'p1');
  const p2 = new SocketIoTestClient(portA, 'p2');
  await Promise.all([p1.connect(), p2.connect()]);
  p1.sendFrame({ type: 'join', name: 'P1' });
  const j1 = await p1.waitFrame((m) => m.type === 'joined', 'p1 join');
  p2.sendFrame({ type: 'join', name: 'P2' });
  await p2.waitFrame((m) => m.type === 'joined', 'p2 join');

  // Invalid gameType rejected with 400
  assert.equal(
    (await postSwitchA({ gameType: 'not_a_real_game_type' }, { 'X-Haunt-Host-Secret': j1.secret })).status,
    400,
  );

  // Switch gameType ONLY with Haunt Math V2 'auto' + sumS = 132*9 (Mafia index 9); with 2 players, walks +1 mod 11 -> red_light_green_light (10)
  const autoRes = await postSwitchA({ gameType: 'auto', sumS: 132 * 9 }, { 'X-Haunt-Host-Secret': j1.secret });
  assert.equal(autoRes.status, 200);
  const autoJson = await autoRes.json();
  assert.equal(autoJson.hauntType, 'minotaur', 'omitted hauntType preserves current hauntType');
  assert.equal(autoJson.gameType, 'red_light_green_light');
  assert.match(autoJson.gameTypeWalkLog, /walked \+1 mod 11 from 9 to 10/);
  assert.equal(srvA.unified.getGameType(), 'red_light_green_light');

  // Switch explicitly to red_light_green_light, then join p3 so 3 offerings can be carried in Minotaur PREP
  const rlglRes = await postSwitchA({ gameType: 'red_light_green_light' }, { 'X-Haunt-Host-Secret': j1.secret });
  assert.equal(rlglRes.status, 200);
  assert.equal((await rlglRes.json()).gameType, 'red_light_green_light');

  const p3 = new SocketIoTestClient(portA, 'p3');
  await p3.connect();
  p3.sendFrame({ type: 'join', name: 'P3' });
  await p3.waitFrame((m) => m.type === 'joined', 'p3 join');

  // Enter R1 on Minotaur
  let seqA = 0;
  const sendA = (c, type, extra = {}) =>
    c.sendFrame({ type, commandId: `gt-${++seqA}`, stopGeneration: srvA.unified.haunt.engine._state.stopGeneration, ...extra });
  sendA(p1, 'begin');
  await p1.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'PREP');
  sendA(p1, 'pickup', { offeringId: 'off-01' });
  sendA(p2, 'pickup', { offeringId: 'off-02' });
  sendA(p3, 'move', { toNodeId: 'hall-fork' });
  await p3.waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'p3 hall-fork');
  sendA(p3, 'pickup', { offeringId: 'off-03' });
  await p1.waitFrame((m) => m.type === 'snapshot' && m.haunt.prep.found === 3, 'prep found 3');
  sendA(p1, 'start');
  await p1.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'R1');

  // Advance RLGL overlay clock: GREEN (7s) -> YELLOW (2s) -> RED (4s)
  const pkgA = srvA.unified.getRoomPackage();
  p1.emit('poseUpdate', { frameId: pkgA.frameId, position: [2.0, 1.6, 2.0], trackingState: 'tracking', timestampMs: clockA });
  await p1.waitEvent('partyPoses');

  clockA += 7100; // GREEN -> YELLOW
  await p1.waitFrame((m) => m.type === 'snapshot' && m.haunt?.gameType?.lightState === 'YELLOW', 'RLGL YELLOW');
  clockA += 2100; // YELLOW -> RED
  await p1.waitFrame((m) => m.type === 'snapshot' && m.haunt?.gameType?.lightState === 'RED', 'RLGL RED');

  // Hold still on RED first -> no caught event
  clockA += 300;
  p1.emit('poseUpdate', { frameId: pkgA.frameId, position: [2.01, 1.6, 2.0], trackingState: 'tracking', timestampMs: clockA });
  await sleep(60);
  const stillStatus = await getStatusA();
  assert.equal(stillStatus.gameTypeState.lightState, 'RED');
  assert.equal(stillStatus.recentEvents.some((e) => e.type === 'red-light-caught'), false);

  // During RED: 0.30 m/s AR jitter (0.12m in 0.4s) is tolerated (<= 0.35 m/s) -> no caught event
  clockA += 400;
  p1.emit('poseUpdate', { frameId: pkgA.frameId, position: [2.13, 1.6, 2.0], trackingState: 'tracking', timestampMs: clockA });
  await sleep(60);
  const jitterStatus = await getStatusA();
  assert.equal(jitterStatus.recentEvents.some((e) => e.type === 'red-light-caught'), false, '0.30 m/s jitter must not trigger red-light-caught');

  // Move briskly during RED (0.4m in 0.4s = 1.0 m/s > 0.35 m/s) -> red-light-caught!
  const caughtEventPromise = p1.waitEvent('gameTypeEvent', (e) => e.type === 'red-light-caught' && e.playerId === j1.playerId);
  clockA += 400;
  p1.emit('poseUpdate', { frameId: pkgA.frameId, position: [2.53, 1.6, 2.0], trackingState: 'tracking', timestampMs: clockA });
  const caughtEv = await caughtEventPromise;
  assert.equal(caughtEv.playerId, j1.playerId);
  assert.equal(caughtEv.damage, 20);
  assert.equal(caughtEv.gameType, 'red_light_green_light');

  const caughtStatus = await getStatusA();
  assert.ok(caughtStatus.recentEvents.some((e) => e.type === 'red-light-caught' && e.playerId === j1.playerId));
  await Promise.all([p1.close(), p2.close(), p3.close()]);

  // Part B: Mafia with 4 players -> strict traitor privacy + emergency meeting + castGameVote
  let clockB = 950000;
  const srvB = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    seed: 11,
    now: () => clockB,
  });
  t.after(() => srvB.close());
  const { port: portB } = await srvB.whenReady;

  const players = [
    new SocketIoTestClient(portB, 'm1'),
    new SocketIoTestClient(portB, 'm2'),
    new SocketIoTestClient(portB, 'm3'),
    new SocketIoTestClient(portB, 'm4'),
  ];
  await Promise.all(players.map((c) => c.connect()));
  const joins = [];
  for (let i = 0; i < players.length; i += 1) {
    players[i].sendFrame({ type: 'join', name: `Player${i + 1}` });
    joins.push(await players[i].waitFrame((m) => m.type === 'joined', `m${i + 1} join`));
  }

  const mafiaSwitchRes = await fetch(`http://127.0.0.1:${portB}/api/unified/switch-haunt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': joins[0].secret },
    body: JSON.stringify({ gameType: 'mafia' }),
  });
  assert.equal(mafiaSwitchRes.status, 200);
  const mafiaSwitchJson = await mafiaSwitchRes.json();
  assert.equal(mafiaSwitchJson.gameType, 'mafia');
  assert.equal(mafiaSwitchJson.gameTypeWalkLog, 'no walk needed');

  // Verify GET /api/unified/status NEVER contains traitorId or isTraitor!
  const mafiaStatus = await (await fetch(`http://127.0.0.1:${portB}/api/unified/status`, {
    headers: { Authorization: `Bearer ${srvB.unified.adminToken}` },
  })).json();
  assert.equal(mafiaStatus.gameType, 'mafia');
  assert.equal(mafiaStatus.gameTypeState.gameType, 'mafia');
  const mafiaStatusText = JSON.stringify(mafiaStatus);
  assert.equal(mafiaStatusText.includes('traitorId'), false, 'status must NEVER leak traitorId');
  assert.equal(mafiaStatusText.includes('isTraitor'), false, 'status must NEVER leak isTraitor');

  // Verify snapshots: exactly 1 traitor sees you.gameType.isTraitor === true; 3 survivors see false and NEVER see traitorId
  const mafiaSnaps = await Promise.all(
    players.map((c, idx) =>
      c.waitFrame((m) => m.type === 'snapshot' && m.haunt?.gameType?.gameType === 'mafia', `m${idx + 1} mafia snap`),
    ),
  );
  const traitorIndices = [];
  for (let i = 0; i < mafiaSnaps.length; i += 1) {
    const snap = mafiaSnaps[i];
    assert.equal(JSON.stringify(snap.haunt.gameType).includes('traitorId'), false, 'public haunt.gameType never leaks traitorId');
    assert.equal(JSON.stringify(snap.haunt.gameType).includes('isTraitor'), false, 'public haunt.gameType never leaks isTraitor');
    assert.equal(typeof snap.you.gameType.isTraitor, 'boolean');
    if (snap.you.gameType.isTraitor) {
      traitorIndices.push(i);
      assert.equal(snap.you.gameType.role, 'traitor');
    } else {
      assert.equal(snap.you.gameType.role, 'survivor');
    }
  }
  assert.equal(traitorIndices.length, 1, 'exactly 1 player must be assigned Mafia traitor');

  // Start match (PREP -> R1) with all 4 players at hall so 2.5s hall dwell opens an emergency meeting!
  let seqB = 0;
  const sendB = (c, type, extra = {}) =>
    c.sendFrame({ type, commandId: `mf-${++seqB}`, stopGeneration: srvB.unified.haunt.engine._state.stopGeneration, ...extra });

  // Strict Zod validation on castGameVote
  sendB(players[0], 'castGameVote', { targetId: joins[1].playerId, bogus: 1 });
  assert.equal((await players[0].waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'strict castGameVote')).code, 'BAD_COMMAND');

  // Voting outside a meeting returns INVALID_VOTE
  sendB(players[0], 'castGameVote', { targetId: joins[1].playerId });
  assert.equal((await players[0].waitFrame((m) => m.type === 'error' && m.code === 'INVALID_VOTE', 'vote outside meeting')).code, 'INVALID_VOTE');

  sendB(players[0], 'begin');
  const prepSnaps = await Promise.all(
    players.map((c, idx) =>
      c.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP' && m.haunt?.gameType?.gameType === 'mafia', `m${idx + 1} mafia PREP`),
    ),
  );
  const postBeginTraitorIdx = prepSnaps.findIndex((s) => s.you?.gameType?.isTraitor === true);
  assert.ok(postBeginTraitorIdx >= 0, 'exactly one player must be traitor after begin');
  const traitorId = joins[postBeginTraitorIdx].playerId;

  sendB(players[0], 'pickup', { offeringId: 'off-01' });
  sendB(players[1], 'pickup', { offeringId: 'off-02' });
  sendB(players[2], 'move', { toNodeId: 'hall-fork' });
  await players[2].waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall-fork', 'm3 hall-fork');
  sendB(players[2], 'pickup', { offeringId: 'off-03' });
  sendB(players[2], 'move', { toNodeId: 'hall' });
  await players[2].waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'hall', 'm3 back at hall');
  sendB(players[0], 'start');
  await players[0].waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'mafia R1');

  // Verify mafia-sabotage event NEVER leaks nodeId in gameTypeEvent or /api/unified/status recentEvents!
  // Spread survivors off hall first so a 2.5s hall meeting does not preempt the 3.0s sabotage dwell
  const survivorIndices = [0, 1, 2, 3].filter((idx) => idx !== postBeginTraitorIdx);
  for (const sIdx of survivorIndices.slice(1)) {
    sendB(players[sIdx], 'move', { toNodeId: 'corner-a' });
    await players[sIdx].waitFrame((m) => m.type === 'snapshot' && m.you.nodeId === 'corner-a', `s${sIdx} to corner-a`);
  }
  sendB(players[postBeginTraitorIdx], 'move', { toNodeId: 'hall-fork' });
  await players[postBeginTraitorIdx].waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'R1' && m.you?.nodeId === 'hall-fork',
    'traitor alone at hall-fork',
  );
  const sabotageEventPromise = players[survivorIndices[0]].waitEvent('gameTypeEvent', (e) => e.type === 'mafia-sabotage');
  clockB += 3100;
  const sabEv = await sabotageEventPromise;
  assert.equal('nodeId' in sabEv, false, 'public gameTypeEvent mafia-sabotage must NEVER include nodeId');
  assert.equal(JSON.stringify(sabEv).includes(traitorId), false, 'public gameTypeEvent mafia-sabotage must NEVER include traitorId');
  const sabStatus = await (await fetch(`http://127.0.0.1:${portB}/api/unified/status`, {
    headers: { Authorization: `Bearer ${srvB.unified.adminToken}` },
  })).json();
  const sabLog = sabStatus.recentEvents.find((e) => e.type === 'mafia-sabotage');
  assert.ok(sabLog, 'mafia-sabotage logged in recentEvents');
  assert.equal('nodeId' in sabLog, false, 'recentEvents mafia-sabotage must NEVER include nodeId');

  // Gather players back at hall (matching post-sabotage snapshots!) and advance 2600ms -> emergency meeting opens!
  for (const sIdx of survivorIndices.slice(1)) {
    sendB(players[sIdx], 'move', { toNodeId: 'hall' });
    await players[sIdx].waitFrame(
      (m) => m.type === 'snapshot' && m.haunt?.gameType?.sabotageCount === 1 && m.you?.nodeId === 'hall',
      `s${sIdx} back hall`,
    );
  }
  sendB(players[postBeginTraitorIdx], 'move', { toNodeId: 'hall' });
  await players[postBeginTraitorIdx].waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.gameType?.sabotageCount === 1 && m.you?.nodeId === 'hall',
    'traitor back hall',
  );
  clockB += 2600;
  await players[0].waitFrame((m) => m.type === 'snapshot' && m.haunt?.gameType?.meetingActive === true, 'mafia meeting opened');

  // Player with trackingState === 'lost' cannot vote (TRACKING_LOST)
  const pkgB = srvB.unified.getRoomPackage();
  players[3].emit('poseUpdate', { frameId: pkgB.frameId, position: [2, 1.6, 2], trackingState: 'lost', timestampMs: clockB });
  await players[3].waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'lost', 'm4 tracking lost');
  sendB(players[3], 'castGameVote', { targetId: traitorId });
  assert.equal((await players[3].waitFrame((m) => m.type === 'error' && m.code === 'TRACKING_LOST', 'vote while tracking lost')).code, 'TRACKING_LOST');

  // Recover m4 tracking and have all 4 players vote out the traitor via castGameVote!
  players[3].emit('poseUpdate', { frameId: pkgB.frameId, position: [2, 1.6, 2], trackingState: 'tracking', timestampMs: clockB + 100 });
  await players[3].waitFrame((m) => m.type === 'snapshot' && m.you.trackingState === 'tracking', 'm4 tracking restored');

  for (let i = 0; i < players.length; i += 1) {
    sendB(players[i], 'castGameVote', { targetId: traitorId });
  }
  const resolvedSnap = await players[0].waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.gameType?.meetingActive === false && m.haunt?.gameType?.ejectedPlayerIds?.includes(traitorId),
    'mafia meeting resolved with traitor ejected',
  );
  assert.deepEqual(resolvedSnap.haunt.gameType.ejectedPlayerIds, [traitorId]);

  await Promise.all(players.map((c) => c.close()));
});

test('Wave 10 W10-B1: Humming Clown (H0-03.humming-clown) LOBBY switcher, strict Zod validation, poseUpdate sidestep throw-dodge, Flash Bulb suppression, 3x 1.5s strikes, and direct clown server', async (t) => {
  let clock = 1000000;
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Initial status exposes all 16 haunts
  const initStatus = await getStatus();
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(initStatus.clown, null);
  assert.equal(initStatus.werewolf, null);

  const host = new SocketIoTestClient(port, 'clownHost');
  const guest = new SocketIoTestClient(port, 'clownGuest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // 2. Host switches to clown in LOBBY -> default gameType tag
  const switchRes = await postSwitch({ hauntType: 'clown' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.ok, true);
  assert.equal(switchJson.hauntType, 'clown');
  assert.equal(switchJson.scenarioId, 'H0-03.humming-clown');
  assert.equal(switchJson.gameType, 'tag');
  assert.equal(srv.unified.getHauntType(), 'clown');
  assert.equal(srv.unified.getGameType(), 'tag');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H0-03.humming-clown' && m.haunt.phase === 'LOBBY', 'host clown lobby'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H0-03.humming-clown' && m.haunt.phase === 'LOBBY', 'guest clown lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'clown');
  assert.equal(lobbyStatus.scenarioId, 'H0-03.humming-clown');
  assert.equal(lobbyStatus.gameType, 'tag');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.werewolf, null);
  assert.equal(lobbyStatus.clown.maxHp, 200);
  assert.equal(lobbyStatus.clown.hitsRequired, 3);
  assert.equal(lobbyStatus.clown.strikeNodeId, 'mouth');
  assert.equal(lobbyStatus.boss.maxHp, 200);

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `c10-${++seq}`, stopGeneration: gen, ...extra });

  // 3. Begin PREP and validate strict Zod schemas on all 5 Clown commands
  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H0-03.humming-clown' && m.haunt.phase === 'PREP', 'clown PREP');

  send(host, 'dodgeThrow', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'dodgeThrow bogus')).code, 'BAD_COMMAND');
  send(host, 'hitClown', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitClown 0')).code, 'BAD_COMMAND');
  send(host, 'hitClown', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitClown 201')).code, 'BAD_COMMAND');
  send(host, 'useFlashBulb', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'useFlashBulb bogus')).code, 'BAD_COMMAND');
  send(host, 'beginClownStrike', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginClownStrike bogus')).code, 'BAD_COMMAND');
  send(host, 'finishClownStrike', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishClownStrike extra')).code, 'BAD_COMMAND');

  // Pickup 2 items in PREP: sledge-prop (host at hall-fork) and flash-bulb (guest at corner-a)
  send(host, 'move', { toNodeId: 'hall-fork' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'hall-fork', 'host hall-fork');
  send(host, 'pickupItem', { itemId: 'sledge-prop' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('sledge-prop'), 'host sledge-prop');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'pickupItem', { itemId: 'flash-bulb' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('flash-bulb'), 'guest flash-bulb');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'clown R1');

  // Fast-forward R1 & R2 to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.stalkers) { e.health = 0; e.status = 'DEAD'; }
  cpR1.stalkers[0].health = 20;
  cpR1.stalkers[0].status = 'ALIVE';
  cpR1.stalkers[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'c-clr-r1', stopGeneration: 0, targetId: 'stalker-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'c-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.mimicWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.mimicWaves.waves[0].status = 'COMPLETED';
  cpR2.mimicWaves.currentWaveIndex = 1;
  cpR2.mimicWaves.waves[1].status = 'ACTIVE';
  cpR2.mimicWaves.waves[1].enemies[0].health = 20;
  cpR2.mimicWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.mimicWaves.waves[1].enemies[0].nodeId = 'hall-fork';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'c-clr-r2', stopGeneration: 0, targetId: cpR2.mimicWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'c-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position host (sledge-prop) & guest (flash-bulb) at mouth with an active 1.0s Humming Throw targeting guest
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'mouth';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'mouth';
  cpR3.brain.nodeId = 'mouth';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextThrowAt = cpR3.vt + 60000;
  cpR3.activeThrow = {
    id: 'throw-pose-1',
    targetId: gJoin.playerId,
    startedAt: cpR3.vt,
    hitAt: cpR3.vt + 1000,
    gen: 0,
  };
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // 4. Physical poseUpdate sidestep (>= 0.45m lateralImpulse) auto-dodges active Humming Throw hands-free!
  const pkg = srv.unified.getRoomPackage();
  const mouthBinding = pkg.nodeBindings.find((nb) => nb.nodeId === 'mouth');
  assert.ok(mouthBinding);
  guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [mouthBinding.position[0], 1.6, mouthBinding.position[2]],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  await guest.waitEvent('partyPoses');

  clock += 200;
  const dodgeTargetVt = cpR3.vt + 200;
  guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [mouthBinding.position[0] + 0.55, 1.6, mouthBinding.position[2]],
    trackingState: 'tracking',
    timestampMs: clock,
  });
  const dodgedSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'R3' && m.at >= dodgeTargetVt && m.haunt?.clown?.activeThrow === null,
    'clown pose sidestep auto-dodge',
  );
  assert.equal(dodgedSnap.you.hp, 100, 'physical sidestep dodges 20 HP Humming Throw');
  const postDodgeStatus = await getStatus();
  assert.ok(postDodgeStatus.recentEvents.some((e) => e.type === 'clown-throw-dodged' && e.targetId === gJoin.playerId));

  // 5. useFlashBulb (35 dmg) + hitClown (20 dmg) suppresses Clown, then 3 x 1.5s clown-strike holds -> COMPLETE CLOWN_BANISHED
  send(guest, 'useFlashBulb', { itemId: 'flash-bulb' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.clown?.hp === 165, 'clown flash bulb hit');

  send(host, 'hitClown', { amount: 20 });
  await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.clown?.suppressed === true && m.haunt?.clown?.strikeAvailable === true,
    'clown suppressed 1',
  );

  for (let strikeNum = 1; strikeNum <= 3; strikeNum += 1) {
    if (strikeNum > 1) {
      await landThreeHits(
        host, () => send(host, 'hitClown', { amount: 20 }), () => { clock += 1000; },
        (m) => m.haunt.clown.suppressed && m.haunt.clown.hitsLanded === strikeNum - 1,
      );
    }
    send(host, 'beginClownStrike', { itemId: 'sledge-prop' });
    const holdSnap = await host.waitFrame(
      (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'clown-strike' && m.haunt?.clown?.hitsLanded === strikeNum - 1,
      `clown strike ${strikeNum} started`,
    );
    const channelId = holdSnap.you.hold.id;
    const prevLease = holdSnap.you.hold.leaseExpiresAt;

    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    send(host, 'holdAck', { channelId });
    await host.waitFrame(
      (m) => m.type === 'snapshot' && m.you?.hold?.id === channelId && m.you.hold.leaseExpiresAt > prevLease,
      `clown strike ${strikeNum} holdAck`,
    );

    clock += 600;
    srv.unified.haunt.advanceTo(clock);
    send(host, 'finishClownStrike', { channelId });

    if (strikeNum < 3) {
      await host.waitFrame(
        (m) => m.type === 'snapshot' && m.haunt?.clown?.hitsLanded === strikeNum,
        `clown strike ${strikeNum} landed`,
      );
    } else {
      const completeSnap = await host.waitFrame(
        (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
        'clown COMPLETE',
      );
      assert.equal(completeSnap.haunt.clown.hitsLanded, 3);
      assert.equal(completeSnap.haunt.clown.outcome, 'CLOWN_BANISHED');
    }
  }

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.clown.hitsLanded, 3);
  assert.equal(finalStatus.clown.hitsRequired, 3);
  assert.equal(finalStatus.clown.outcome, 'CLOWN_BANISHED');
  assert.equal(finalStatus.boss.outcome, 'CLOWN_BANISHED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(finalStatus.recentEvents.some((e) => e.type === 'clown-banished' && e.hitsLanded === 3 && e.outcome === 'CLOWN_BANISHED'));

  await Promise.all([host.close(), guest.close()]);

  // 6. Direct startup with hauntType: 'clown'
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'clown' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'clown');
  assert.equal(directSrv.unified.getGameType(), 'tag');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'clown');
  assert.equal(directStatus.scenarioId, 'H0-03.humming-clown');
  assert.equal(directStatus.gameType, 'tag');
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);
});

test('Wave 10 W10-B1: Werewolf (H6-03.werewolf-restraint) LOBBY switcher, strict Zod validation, silverStrike stun + calmBowl D72 + 2-player 4s dual-hold restraint, and direct werewolf server', async (t) => {
  let clock = 1100000;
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const host = new SocketIoTestClient(port, 'wolfHost');
  const guest = new SocketIoTestClient(port, 'wolfGuest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // 1. Host switches to werewolf in LOBBY -> default gameType sardines
  const switchRes = await postSwitch({ hauntType: 'werewolf' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.ok, true);
  assert.equal(switchJson.hauntType, 'werewolf');
  assert.equal(switchJson.scenarioId, 'H6-03.werewolf-restraint');
  assert.equal(switchJson.gameType, 'sardines');
  assert.equal(srv.unified.getHauntType(), 'werewolf');
  assert.equal(srv.unified.getGameType(), 'sardines');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-03.werewolf-restraint' && m.haunt.phase === 'LOBBY', 'host werewolf lobby'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-03.werewolf-restraint' && m.haunt.phase === 'LOBBY', 'guest werewolf lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'werewolf');
  assert.equal(lobbyStatus.scenarioId, 'H6-03.werewolf-restraint');
  assert.equal(lobbyStatus.gameType, 'sardines');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.clown, null);
  assert.equal(lobbyStatus.werewolf.maxHp, 200);
  assert.equal(lobbyStatus.werewolf.restraintNodeId, 'mouth');
  assert.equal(lobbyStatus.werewolf.totalRestraintMs, 4000);
  assert.equal(lobbyStatus.boss.maxHp, 200);

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `w10-${++seq}`, stopGeneration: gen, ...extra });

  // 2. Begin PREP and validate strict Zod schemas on all 5 Werewolf commands
  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H6-03.werewolf-restraint' && m.haunt.phase === 'PREP', 'werewolf PREP');

  send(host, 'hitWerewolf', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitWerewolf 0')).code, 'BAD_COMMAND');
  send(host, 'hitWerewolf', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitWerewolf 201')).code, 'BAD_COMMAND');
  send(host, 'hitWerewolf', { amount: 20, silver: 'yes' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitWerewolf bad silver')).code, 'BAD_COMMAND');
  send(host, 'silverStrike', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'silverStrike bogus')).code, 'BAD_COMMAND');
  send(host, 'calmBowl', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'calmBowl bogus')).code, 'BAD_COMMAND');
  send(host, 'beginRestraint', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginRestraint bogus')).code, 'BAD_COMMAND');
  send(host, 'finishRestraint', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishRestraint extra')).code, 'BAD_COMMAND');

  // Pickup 2 items in PREP: silver-blade (host at corner-a) and singing-bowl (guest at corner-b)
  send(host, 'move', { toNodeId: 'corner-a' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'host corner-a');
  send(host, 'pickupItem', { itemId: 'silver-blade' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('silver-blade'), 'host silver-blade');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'move', { toNodeId: 'corner-b' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-b', 'guest corner-b');
  send(guest, 'pickupItem', { itemId: 'singing-bowl' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('singing-bowl'), 'guest singing-bowl');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'werewolf R1');

  // Fast-forward R1 & R2 to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.hounds) { e.health = 0; e.status = 'DEAD'; }
  cpR1.hounds[0].health = 20;
  cpR1.hounds[0].status = 'ALIVE';
  cpR1.hounds[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'w-clr-r1', stopGeneration: 0, targetId: 'hound-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'w-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.stalkerWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.stalkerWaves.waves[0].status = 'COMPLETED';
  cpR2.stalkerWaves.currentWaveIndex = 1;
  cpR2.stalkerWaves.waves[1].status = 'ACTIVE';
  cpR2.stalkerWaves.waves[1].enemies[0].health = 20;
  cpR2.stalkerWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.stalkerWaves.waves[1].enemies[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'w-clr-r2', stopGeneration: 0, targetId: cpR2.stalkerWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'w-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position host (silver-blade) & guest (singing-bowl) at mouth with Werewolf at mouth
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'mouth';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'mouth';
  cpR3.brain.nodeId = 'mouth';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextWerewolfLungeAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // 3. silverStrike gets the blade bonus (40). A silver hit still does base damage (20).
  send(host, 'silverStrike', { itemId: 'silver-blade' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.werewolf?.hp === 160, 'werewolf silverStrike hit');

  send(host, 'hitWerewolf', { amount: 1, silver: true });
  await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.werewolf?.silverStunned === true && m.haunt.werewolf.hp === 140,
    'werewolf silverStunned',
  );

  // 4. calmBowl D72 -> calmed && restraintAvailable
  send(guest, 'calmBowl', { itemId: 'singing-bowl' });
  await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.werewolf?.calmed === true && m.haunt?.werewolf?.restraintAvailable === true,
    'werewolf calmed',
  );

  // 5. 2 distinct players simultaneous 4s beginRestraint / holdAck / finishRestraint at mouth -> COMPLETE WEREWOLF_RESTRAINED
  send(host, 'beginRestraint');
  const holdASnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'restraint' && m.you?.hold?.role === 'wolf-hold-a',
    'wolf-hold-a started',
  );
  const holdAId = holdASnap.you.hold.id;
  let prevLeaseA = holdASnap.you.hold.leaseExpiresAt;

  send(guest, 'beginRestraint');
  const holdBSnap = await guest.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'restraint' && m.you?.hold?.role === 'wolf-hold-b',
    'wolf-hold-b started',
  );
  const holdBId = holdBSnap.you.hold.id;
  let prevLeaseB = holdBSnap.you.hold.leaseExpiresAt;

  for (let step = 0; step < 4; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 3) {
      send(host, 'holdAck', { channelId: holdAId });
      send(guest, 'holdAck', { channelId: holdBId });
      const [ackA, ackB] = await Promise.all([
        host.waitFrame(
          (m) => m.type === 'snapshot' && m.you?.hold?.id === holdAId && m.you.hold.leaseExpiresAt > prevLeaseA,
          `restraint holdAck A ${step}`,
        ),
        guest.waitFrame(
          (m) => m.type === 'snapshot' && m.you?.hold?.id === holdBId && m.you.hold.leaseExpiresAt > prevLeaseB,
          `restraint holdAck B ${step}`,
        ),
      ]);
      prevLeaseA = ackA.you.hold.leaseExpiresAt;
      prevLeaseB = ackB.you.hold.leaseExpiresAt;
    }
  }

  assert.equal(srv.unified.haunt.getSnapshot(hJoin.playerId).haunt.werewolf.dualHoldOverlapMs, 4000);

  send(host, 'finishRestraint', { channelId: holdAId });
  const restrainedSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'werewolf COMPLETE',
  );
  assert.equal(restrainedSnap.haunt.werewolf.outcome, 'WEREWOLF_RESTRAINED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.werewolf.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(finalStatus.boss.outcome, 'WEREWOLF_RESTRAINED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(finalStatus.recentEvents.some((e) => e.type === 'werewolf-restrained' && e.dualHoldOverlapMs === 4000 && e.outcome === 'WEREWOLF_RESTRAINED'));

  await Promise.all([host.close(), guest.close()]);

  // 6. Direct startup with hauntType: 'werewolf'
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'werewolf' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'werewolf');
  assert.equal(directSrv.unified.getGameType(), 'sardines');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'werewolf');
  assert.equal(directStatus.scenarioId, 'H6-03.werewolf-restraint');
  assert.equal(directStatus.gameType, 'sardines');
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);
});

test('Wave 11 W11-B1: Cerberus (H5-03.cerberus-gate) LOBBY switcher, strict Zod validation, 3 witnessed obols + full-party 2s Gate Pass, direct cerberus server, and True-Name Mirror Banish', async (t) => {
  let clock = 1200000;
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. Initial status exposes all 16 haunts and null cerberus/fairy on Minotaur
  const initStatus = await getStatus();
  assert.deepEqual(initStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(initStatus.cerberus, null);
  assert.equal(initStatus.fairy, null);

  const host = new SocketIoTestClient(port, 'cerbHost');
  const guest = new SocketIoTestClient(port, 'cerbGuest');
  await Promise.all([host.connect(), guest.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest.sendFrame({ type: 'join', name: 'Guest' });
  const gJoin = await guest.waitFrame((m) => m.type === 'joined', 'guest join');

  // 2. Host switches to cerberus in LOBBY -> default gameType zombie_lava
  const switchRes = await postSwitch({ hauntType: 'cerberus' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.ok, true);
  assert.equal(switchJson.hauntType, 'cerberus');
  assert.equal(switchJson.scenarioId, 'H5-03.cerberus-gate');
  assert.equal(switchJson.gameType, 'zombie_lava');
  assert.equal(srv.unified.getHauntType(), 'cerberus');
  assert.equal(srv.unified.getGameType(), 'zombie_lava');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H5-03.cerberus-gate' && m.haunt.phase === 'LOBBY', 'host cerberus lobby'),
    guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H5-03.cerberus-gate' && m.haunt.phase === 'LOBBY', 'guest cerberus lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'cerberus');
  assert.equal(lobbyStatus.scenarioId, 'H5-03.cerberus-gate');
  assert.equal(lobbyStatus.gameType, 'zombie_lava');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.fairy, null);
  assert.equal(lobbyStatus.cerberus.maxHp, 200);
  assert.equal(lobbyStatus.cerberus.tributesRequired, 3);
  assert.equal(lobbyStatus.cerberus.tributeNodeId, 'tribute-door');
  assert.equal(lobbyStatus.cerberus.mirrorNodeId, 'spine');
  assert.equal(lobbyStatus.boss.maxHp, 200);

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `c11-${++seq}`, stopGeneration: gen, ...extra });

  // 3. Begin PREP and validate strict Zod schemas on all 8 Cerberus commands
  send(host, 'begin');
  await guest.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H5-03.cerberus-gate' && m.haunt.phase === 'PREP', 'cerberus PREP');

  send(host, 'hitCerberus', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitCerberus 0')).code, 'BAD_COMMAND');
  send(host, 'hitCerberus', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitCerberus 201')).code, 'BAD_COMMAND');
  send(host, 'hitCerberus', { amount: 20, extra: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitCerberus extra')).code, 'BAD_COMMAND');
  send(host, 'speakTrueName', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'speakTrueName bogus')).code, 'BAD_COMMAND');
  send(host, 'beginCerberusTribute', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginCerberusTribute bogus')).code, 'BAD_COMMAND');
  send(host, 'finishCerberusTribute', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishCerberusTribute extra')).code, 'BAD_COMMAND');
  send(host, 'beginGatePass', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginGatePass bogus')).code, 'BAD_COMMAND');
  send(host, 'finishGatePass', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishGatePass extra')).code, 'BAD_COMMAND');
  send(host, 'beginMirrorBanish', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginMirrorBanish bogus')).code, 'BAD_COMMAND');
  send(host, 'finishMirrorBanish', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishMirrorBanish extra')).code, 'BAD_COMMAND');

  // Pickup 2 items in PREP: obol-01 (host at corner-a) and obol-02 (guest at corner-b)
  send(host, 'move', { toNodeId: 'corner-a' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'host corner-a');
  send(host, 'pickupItem', { itemId: 'obol-01' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('obol-01'), 'host obol-01');

  send(guest, 'move', { toNodeId: 'corner-a' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest corner-a');
  send(guest, 'move', { toNodeId: 'corner-b' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-b', 'guest corner-b');
  send(guest, 'pickupItem', { itemId: 'obol-02' });
  await guest.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('obol-02'), 'guest obol-02');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'cerberus R1');

  // Fast-forward R1 (pups) & R2 (houndWaves) to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.pups) { e.health = 0; e.status = 'DEAD'; }
  cpR1.pups[0].health = 20;
  cpR1.pups[0].status = 'ALIVE';
  cpR1.pups[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'c-clr-r1', stopGeneration: 0, targetId: 'pup-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'c-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.houndWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.houndWaves.waves[0].status = 'COMPLETED';
  cpR2.houndWaves.currentWaveIndex = 1;
  cpR2.houndWaves.waves[1].status = 'ACTIVE';
  cpR2.houndWaves.waves[1].enemies[0].health = 20;
  cpR2.houndWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.houndWaves.waves[1].enemies[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'c-clr-r2', stopGeneration: 0, targetId: cpR2.houndWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'c-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position both players at tribute-door carrying all 3 obols; park Cerberus safely away
  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === hJoin.playerId).nodeId = 'tribute-door';
  cpR3.players.find((p) => p.id === gJoin.playerId).nodeId = 'tribute-door';
  const obol3 = cpR3.items.find((it) => it.id === 'obol-03');
  obol3.state = 'CARRIED';
  obol3.carriedBy = hJoin.playerId;
  obol3.nodeId = null;
  cpR3.brain.nodeId = 'mouth';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextMarkDashAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(gJoin.playerId);

  // 4. Deliver 3 witnessed obol tributes at tribute-door (2s hold each)
  const deliveries = [
    { client: host, itemId: 'obol-01', expectedCount: 1 },
    { client: guest, itemId: 'obol-02', expectedCount: 2 },
    { client: host, itemId: 'obol-03', expectedCount: 3 },
  ];
  for (const { client, itemId, expectedCount } of deliveries) {
    send(client, 'beginCerberusTribute', { itemId });
    const holdSnap = await client.waitFrame(
      (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'cerberus-tribute' && m.you?.hold?.itemId === itemId,
      `tribute hold ${itemId}`,
    );
    const channelId = holdSnap.you.hold.id;
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    send(client, 'holdAck', { channelId });
    await client.waitForHoldRenewal(holdSnap.you.hold);
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    send(client, 'finishCerberusTribute', { channelId });
    const doneSnap = await client.waitFrame(
      (m) => m.type === 'snapshot' && m.haunt?.cerberus?.tributesDelivered === expectedCount,
      `tribute delivered ${expectedCount}`,
    );
    if (expectedCount === 3) {
      assert.equal(doneSnap.haunt.cerberus.gateReady, true);
      assert.equal(doneSnap.haunt.cerberus.allLivingAtGate, true);
    }
  }

  // 5. Full-party 2s beginGatePass / finishGatePass -> COMPLETE CERBERUS_GATE_PASSED
  send(host, 'beginGatePass');
  const gateHoldSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'cerberus-gate',
    'gate pass hold started',
  );
  const gateChannelId = gateHoldSnap.you.hold.id;
  clock += 1000;
  srv.unified.haunt.advanceTo(clock);
  send(host, 'holdAck', { channelId: gateChannelId });
  await host.waitForHoldRenewal(gateHoldSnap.you.hold);
  clock += 1000;
  srv.unified.haunt.advanceTo(clock);
  send(host, 'finishGatePass', { channelId: gateChannelId });
  const gateDoneSnap = await host.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'cerberus gate passed COMPLETE',
  );
  assert.equal(gateDoneSnap.haunt.cerberus.outcome, 'CERBERUS_GATE_PASSED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.cerberus.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(finalStatus.cerberus.tributesDelivered, 3);
  assert.equal(finalStatus.boss.outcome, 'CERBERUS_GATE_PASSED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(finalStatus.recentEvents.some((e) => e.type === 'cerberus-gate-passed' && e.tributesDelivered === 3 && e.outcome === 'CERBERUS_GATE_PASSED'));

  await Promise.all([host.close(), guest.close()]);

  // 6. Direct startup with hauntType: 'cerberus' AND True-Name Mirror Banish path
  let directClock = 1250000;
  const directSrv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    hauntType: 'cerberus',
    now: () => directClock,
  });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'cerberus');
  assert.equal(directSrv.unified.getGameType(), 'zombie_lava');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'cerberus');
  assert.equal(directStatus.scenarioId, 'H5-03.cerberus-gate');
  assert.equal(directStatus.gameType, 'zombie_lava');
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);

  const solo = new SocketIoTestClient(directPort, 'cerbSolo');
  await solo.connect();
  solo.sendFrame({ type: 'join', name: 'Solo' });
  const sJoin = await solo.waitFrame((m) => m.type === 'joined', 'solo join');

  let dSeq = 0;
  const sendSolo = (type, extra = {}) =>
    solo.sendFrame({ type, commandId: `cm-${++dSeq}`, stopGeneration: directSrv.unified.haunt.getStopGeneration(), ...extra });

  sendSolo('begin');
  await solo.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP', 'solo cerberus PREP');
  sendSolo('move', { toNodeId: 'hall-fork' });
  await solo.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'hall-fork', 'solo hall-fork');
  sendSolo('pickupItem', { itemId: 'obsidian-mirror' });
  await solo.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('obsidian-mirror'), 'solo mirror');
  sendSolo('move', { toNodeId: 'hall' });
  await solo.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'hall', 'solo hall');
  sendSolo('move', { toNodeId: 'corner-a' });
  await solo.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'solo corner-a');
  sendSolo('pickupItem', { itemId: 'obol-01' });
  await solo.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('obol-01'), 'solo obol-01');
  sendSolo('start');
  await solo.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'solo cerberus R1');

  // Fast-forward solo run to R3
  const scp1 = directSrv.unified.haunt.checkpoint();
  for (const e of scp1.pups) { e.health = 0; e.status = 'DEAD'; }
  scp1.pups[0].health = 20;
  scp1.pups[0].status = 'ALIVE';
  scp1.pups[0].nodeId = 'corner-a';
  directSrv.unified.haunt.restore(scp1);
  directClock += 1200;
  directSrv.unified.haunt.advanceTo(directClock);
  assert.equal(directSrv.unified.haunt.dispatch(sJoin.playerId, { type: 'strike', commandId: 'cs-r1', stopGeneration: 0, targetId: 'pup-01' }, directClock).ok, true);
  assert.equal(directSrv.unified.haunt.dispatch(sJoin.playerId, { type: 'skipBreather', commandId: 'cs-b1', stopGeneration: 0 }, directClock).ok, true);
  const scp2 = directSrv.unified.haunt.checkpoint();
  for (const w of scp2.houndWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  scp2.houndWaves.waves[0].status = 'COMPLETED';
  scp2.houndWaves.currentWaveIndex = 1;
  scp2.houndWaves.waves[1].status = 'ACTIVE';
  scp2.houndWaves.waves[1].enemies[0].health = 20;
  scp2.houndWaves.waves[1].enemies[0].status = 'ALIVE';
  scp2.houndWaves.waves[1].enemies[0].nodeId = 'corner-a';
  directSrv.unified.haunt.restore(scp2);
  directClock += 1200;
  directSrv.unified.haunt.advanceTo(directClock);
  assert.equal(directSrv.unified.haunt.dispatch(sJoin.playerId, { type: 'strike', commandId: 'cs-r2', stopGeneration: 0, targetId: scp2.houndWaves.waves[1].enemies[0].id }, directClock).ok, true);
  assert.equal(directSrv.unified.haunt.dispatch(sJoin.playerId, { type: 'skipBreather', commandId: 'cs-b2', stopGeneration: 0 }, directClock).ok, true);
  assert.equal(directSrv.unified.haunt.getPhase(), 'R3');

  // Position solo player + Cerberus at spine, speakTrueName, suppress with hits, then banish with the mirror.
  const scp3 = directSrv.unified.haunt.checkpoint();
  scp3.players.find((p) => p.id === sJoin.playerId).nodeId = 'spine';
  scp3.brain.nodeId = 'spine';
  scp3.brain.state = 'Patrol';
  scp3.brain.nextStepAt = scp3.vt + 60000;
  scp3.nextMarkDashAt = scp3.vt + 60000;
  directSrv.unified.haunt.restore(scp3);
  directSrv.unified.haunt.getBrain().ignorePlayer(sJoin.playerId);

  sendSolo('speakTrueName');
  await solo.waitFrame((m) => m.type === 'snapshot' && m.haunt?.cerberus?.trueNameSpoken === true, 'cerberus trueNameSpoken');

  await landThreeHits(
    solo, () => sendSolo('hitCerberus', { amount: 20 }), () => { directClock += 1000; },
    (m) => m.haunt.cerberus.suppressed && m.haunt.cerberus.mirrorAvailable,
  );

  sendSolo('beginMirrorBanish', { itemId: 'obsidian-mirror' });
  const mirrorHoldSnap = await solo.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'cerberus-mirror',
    'cerberus mirror banish hold started',
  );
  const mirrorChannelId = mirrorHoldSnap.you.hold.id;
  directClock += 1000;
  directSrv.unified.haunt.advanceTo(directClock);
  sendSolo('holdAck', { channelId: mirrorChannelId });
  await solo.waitForHoldRenewal(mirrorHoldSnap.you.hold);
  directClock += 1000;
  directSrv.unified.haunt.advanceTo(directClock);
  sendSolo('finishMirrorBanish', { channelId: mirrorChannelId });
  const banishedSnap = await solo.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'cerberus mirror banish COMPLETE',
  );
  assert.equal(banishedSnap.haunt.cerberus.outcome, 'CERBERUS_BANISHED');

  const banishedStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(banishedStatus.phase, 'COMPLETE');
  assert.equal(banishedStatus.cerberus.outcome, 'CERBERUS_BANISHED');
  assert.equal(banishedStatus.cerberus.trueNameSpoken, true);
  assert.equal(banishedStatus.tributes, null);

  await solo.close();
});

test('Wave 11 W11-B1: Sidhe Fairy Queen (H9-02.fairy-vote) LOBBY switcher, strict Zod validation, strict changeling privacy, voteChangeling + speakTrueName + dual-node 2s ward/banish, and direct fairy server', async (t) => {
  let clock = 1300000;
  const srv = createUnifiedLanServer({
    port: 0,
    tickMs: 50,
    seed: 1,
    matchNonce: 7,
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

  const postSwitch = (body, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const host = new SocketIoTestClient(port, 'fairyHost');
  const guest1 = new SocketIoTestClient(port, 'fairyGuest1');
  const guest2 = new SocketIoTestClient(port, 'fairyGuest2');
  await Promise.all([host.connect(), guest1.connect(), guest2.connect()]);

  host.sendFrame({ type: 'join', name: 'Host' });
  const hJoin = await host.waitFrame((m) => m.type === 'joined', 'host join');
  guest1.sendFrame({ type: 'join', name: 'Guest1' });
  const g1Join = await guest1.waitFrame((m) => m.type === 'joined', 'guest1 join');
  guest2.sendFrame({ type: 'join', name: 'Guest2' });
  const g2Join = await guest2.waitFrame((m) => m.type === 'joined', 'guest2 join');

  const clientById = new Map([
    [hJoin.playerId, host],
    [g1Join.playerId, guest1],
    [g2Join.playerId, guest2],
  ]);

  // 1. Host switches to fairy in LOBBY -> default gameType mafia
  const switchRes = await postSwitch({ hauntType: 'fairy' }, { 'X-Haunt-Host-Secret': hJoin.secret });
  assert.equal(switchRes.status, 200);
  const switchJson = await switchRes.json();
  assert.equal(switchJson.ok, true);
  assert.equal(switchJson.hauntType, 'fairy');
  assert.equal(switchJson.scenarioId, 'H9-02.fairy-vote');
  assert.equal(switchJson.gameType, 'mafia');
  assert.equal(srv.unified.getHauntType(), 'fairy');
  assert.equal(srv.unified.getGameType(), 'mafia');

  await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'LOBBY', 'host fairy lobby'),
    guest1.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'LOBBY', 'guest1 fairy lobby'),
    guest2.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'LOBBY', 'guest2 fairy lobby'),
  ]);

  const lobbyStatus = await getStatus();
  assert.equal(lobbyStatus.hauntType, 'fairy');
  assert.equal(lobbyStatus.scenarioId, 'H9-02.fairy-vote');
  assert.equal(lobbyStatus.gameType, 'mafia');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.cerberus, null);
  assert.equal(lobbyStatus.fairy.maxHp, 200);
  assert.equal(lobbyStatus.fairy.wardNodeId, 'spine');
  assert.equal(lobbyStatus.fairy.banishNodeId, 'mouth');
  assert.equal(lobbyStatus.fairy.exposedChangelingId, null);
  assert.equal(lobbyStatus.boss.exposedChangelingId, null);

  let seq = 0;
  const send = (c, type, extra = {}, gen = srv.unified.haunt.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `f11-${++seq}`, stopGeneration: gen, ...extra });

  // 2. Begin PREP -> strict changeling privacy check BEFORE exposure + strict Zod validation
  send(host, 'begin');
  const [hPrep, g1Prep, g2Prep] = await Promise.all([
    host.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'PREP', 'host fairy PREP'),
    guest1.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'PREP', 'guest1 fairy PREP'),
    guest2.waitFrame((m) => m.type === 'snapshot' && m.scenarioId === 'H9-02.fairy-vote' && m.haunt.phase === 'PREP', 'guest2 fairy PREP'),
  ]);

  // Exactly 1 player sees you.isChangeling === true
  const prepSnaps = [hPrep, g1Prep, g2Prep];
  const changelingSnaps = prepSnaps.filter((s) => s.you?.isChangeling === true);
  assert.equal(changelingSnaps.length, 1, 'exactly 1 player must see you.isChangeling === true');
  const changelingId = changelingSnaps[0].you.id;
  const nonChangelingSnaps = prepSnaps.filter((s) => s.you?.id !== changelingId);
  assert.equal(nonChangelingSnaps.length, 2);

  // Non-changeling snapshots must NEVER leak changeling identity before exposure
  for (const snap of nonChangelingSnaps) {
    assert.equal(snap.you.isChangeling, false);
    assert.equal(snap.haunt.fairy.changelingExposed, false);
    assert.equal(snap.haunt.fairy.exposedChangelingId, null);
    assert.equal(snap.haunt.boss.exposedChangelingId, null);
    assert.equal('changelingId' in snap.haunt.fairy, false);
    assert.equal('changelingId' in snap.haunt.boss, false);
    for (const p of snap.players) {
      assert.equal('isChangeling' in p, false);
      assert.equal('changelingId' in p, false);
    }
  }

  // /api/unified/status must NEVER leak changeling identity or isChangeling before exposure
  const prepStatus = await getStatus();
  assert.equal(prepStatus.fairy.changelingExposed, false);
  assert.equal(prepStatus.fairy.exposedChangelingId, null);
  assert.equal(prepStatus.boss.exposedChangelingId, null);
  assert.equal('changelingId' in prepStatus.fairy, false);
  assert.equal('isChangeling' in prepStatus.fairy, false);
  for (const p of prepStatus.players) {
    assert.equal('isChangeling' in p, false);
    assert.equal('changelingId' in p, false);
  }
  assert.equal(JSON.stringify(prepStatus.recentEvents).includes('changelingId'), false);
  assert.equal(JSON.stringify(prepStatus.recentEvents).includes('isChangeling'), false);

  // Strict Zod validation on all Fairy commands
  send(host, 'hitFairy', { amount: 0 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitFairy 0')).code, 'BAD_COMMAND');
  send(host, 'hitFairy', { amount: 201 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitFairy 201')).code, 'BAD_COMMAND');
  send(host, 'hitFairy', { amount: 20, extra: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'hitFairy extra')).code, 'BAD_COMMAND');
  send(host, 'useRowanCharm', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'useRowanCharm bogus')).code, 'BAD_COMMAND');
  send(host, 'voteChangeling', {});
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'voteChangeling missing targetId')).code, 'BAD_COMMAND');
  send(host, 'voteChangeling', { targetId: '' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'voteChangeling empty targetId')).code, 'BAD_COMMAND');
  send(host, 'voteChangeling', { targetId: g1Join.playerId, extra: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'voteChangeling extra')).code, 'BAD_COMMAND');
  send(host, 'speakTrueName', { bogus: true });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'speakTrueName bogus')).code, 'BAD_COMMAND');
  send(host, 'beginFairyWard', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginFairyWard bogus')).code, 'BAD_COMMAND');
  send(host, 'beginFairyBanish', { bogus: 1 });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'beginFairyBanish bogus')).code, 'BAD_COMMAND');
  send(host, 'finishFairyBanish', { extra: 'no' });
  assert.equal((await host.waitFrame((m) => m.type === 'error' && m.code === 'BAD_COMMAND', 'finishFairyBanish extra')).code, 'BAD_COMMAND');

  // Pickup 2 items in PREP: cold-iron-nail (host at corner-a) and rowan-charm (guest1 at corner-b)
  send(host, 'move', { toNodeId: 'corner-a' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'host corner-a');
  send(host, 'pickupItem', { itemId: 'cold-iron-nail' });
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('cold-iron-nail'), 'host cold-iron-nail');

  send(guest1, 'move', { toNodeId: 'corner-a' });
  await guest1.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-a', 'guest1 corner-a');
  send(guest1, 'move', { toNodeId: 'corner-b' });
  await guest1.waitFrame((m) => m.type === 'snapshot' && m.you?.nodeId === 'corner-b', 'guest1 corner-b');
  send(guest1, 'pickupItem', { itemId: 'rowan-charm' });
  await guest1.waitFrame((m) => m.type === 'snapshot' && m.you?.inventory?.includes('rowan-charm'), 'guest1 rowan-charm');

  send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt.phase === 'R1', 'fairy R1');

  // Fast-forward R1 (wisps) & R2 (spriteWaves) to R3
  const cpR1 = srv.unified.haunt.checkpoint();
  for (const e of cpR1.wisps) { e.health = 0; e.status = 'DEAD'; }
  cpR1.wisps[0].health = 20;
  cpR1.wisps[0].status = 'ALIVE';
  cpR1.wisps[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR1);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'f-clr-r1', stopGeneration: 0, targetId: 'wisp-01' }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_1');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'f-sk-1', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R2');

  const cpR2 = srv.unified.haunt.checkpoint();
  for (const w of cpR2.spriteWaves.waves) {
    for (const e of w.enemies) { e.health = 0; e.status = 'DEAD'; }
  }
  cpR2.spriteWaves.waves[0].status = 'COMPLETED';
  cpR2.spriteWaves.currentWaveIndex = 1;
  cpR2.spriteWaves.waves[1].status = 'ACTIVE';
  cpR2.spriteWaves.waves[1].enemies[0].health = 20;
  cpR2.spriteWaves.waves[1].enemies[0].status = 'ALIVE';
  cpR2.spriteWaves.waves[1].enemies[0].nodeId = 'corner-a';
  srv.unified.haunt.restore(cpR2);
  clock += 1200;
  srv.unified.haunt.advanceTo(clock);
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'strike', commandId: 'f-clr-r2', stopGeneration: 0, targetId: cpR2.spriteWaves.waves[1].enemies[0].id }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'BREATHER_2');
  assert.equal(srv.unified.haunt.dispatch(hJoin.playerId, { type: 'skipBreather', commandId: 'f-sk-2', stopGeneration: 0 }, clock).ok, true);
  assert.equal(srv.unified.haunt.getPhase(), 'R3');

  // Position ward voter at spine and banish voter at mouth; Fairy Queen at spine
  const wardVoterId = hJoin.playerId;
  const banishVoterId = g1Join.playerId;
  const wardClient = clientById.get(wardVoterId);
  const banishClient = clientById.get(banishVoterId);

  const cpR3 = srv.unified.haunt.checkpoint();
  cpR3.players.find((p) => p.id === wardVoterId).nodeId = 'spine';
  cpR3.players.find((p) => p.id === banishVoterId).nodeId = 'mouth';
  cpR3.players.find((p) => p.id === g2Join.playerId).nodeId = 'hall';
  cpR3.brain.nodeId = 'spine';
  cpR3.brain.state = 'Patrol';
  cpR3.brain.nextStepAt = cpR3.vt + 60000;
  cpR3.nextQueenLureAt = cpR3.vt + 60000;
  srv.unified.haunt.restore(cpR3);
  srv.unified.haunt.getBrain().ignorePlayer(hJoin.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(g1Join.playerId);
  srv.unified.haunt.getBrain().ignorePlayer(g2Join.playerId);

  // Cold iron adds 20 to the base 20 even when the phone claims maximum damage.
  send(wardClient, 'hitFairy', { amount: 200, itemId: 'cold-iron-nail' });
  await wardClient.waitFrame((m) => m.type === 'snapshot' && m.haunt?.fairy?.hp === 160, 'fairy cold iron hit');
  send(banishClient, 'useRowanCharm', { itemId: 'rowan-charm' });
  await banishClient.waitFrame((m) => m.type === 'snapshot' && m.you?.sanity === 90, 'fairy useRowanCharm');

  // 3. voteChangeling exposes the changeling
  send(wardClient, 'voteChangeling', { targetId: changelingId });
  const exposedSnap = await wardClient.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.fairy?.changelingExposed === true,
    'fairy changelingExposed',
  );
  assert.equal(exposedSnap.haunt.fairy.exposedChangelingId, changelingId);

  // 4. speakTrueName at spine unlocks wardAvailable and banishAvailable
  send(wardClient, 'speakTrueName');
  await wardClient.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.fairy?.trueNameSpoken === true && m.haunt?.fairy?.wardAvailable === true && m.haunt?.fairy?.banishAvailable === true,
    'fairy trueNameSpoken',
  );

  // 5. Distinct voters hold beginFairyWard (spine) + beginFairyBanish (mouth) for 2s overlap -> COMPLETE FAIRY_QUEEN_BANISHED
  send(wardClient, 'beginFairyWard');
  const wardHoldSnap = await wardClient.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'fairy-ward',
    'fairy-ward started',
  );
  const wardChannelId = wardHoldSnap.you.hold.id;
  let prevWardLease = wardHoldSnap.you.hold.leaseExpiresAt;

  send(banishClient, 'beginFairyBanish');
  const banishHoldSnap = await banishClient.waitFrame(
    (m) => m.type === 'snapshot' && m.you?.hold?.kind === 'fairy-banish',
    'fairy-banish started',
  );
  const banishChannelId = banishHoldSnap.you.hold.id;
  let prevBanishLease = banishHoldSnap.you.hold.leaseExpiresAt;

  for (let step = 0; step < 2; step += 1) {
    clock += 1000;
    srv.unified.haunt.advanceTo(clock);
    if (step < 1) {
      send(wardClient, 'holdAck', { channelId: wardChannelId });
      send(banishClient, 'holdAck', { channelId: banishChannelId });
      const [ackW, ackB] = await Promise.all([
        wardClient.waitFrame(
          (m) => m.type === 'snapshot' && m.you?.hold?.id === wardChannelId && m.you.hold.leaseExpiresAt > prevWardLease && m.haunt?.fairy?.dualWardBanishMs >= 1000,
          `fairy ward holdAck ${step}`,
        ),
        banishClient.waitFrame(
          (m) => m.type === 'snapshot' && m.you?.hold?.id === banishChannelId && m.you.hold.leaseExpiresAt > prevBanishLease && m.haunt?.fairy?.dualWardBanishMs >= 1000,
          `fairy banish holdAck ${step}`,
        ),
      ]);
      prevWardLease = ackW.you.hold.leaseExpiresAt;
      prevBanishLease = ackB.you.hold.leaseExpiresAt;
    }
  }

  assert.equal(srv.unified.haunt.getSnapshot(wardVoterId).haunt.fairy.dualWardBanishMs, 2000);

  send(banishClient, 'finishFairyBanish', { channelId: banishChannelId });
  const banishedSnap = await banishClient.waitFrame(
    (m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE',
    'fairy COMPLETE',
  );
  assert.equal(banishedSnap.haunt.fairy.outcome, 'FAIRY_QUEEN_BANISHED');

  const finalStatus = await getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.fairy.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(finalStatus.fairy.changelingExposed, true);
  assert.equal(finalStatus.fairy.exposedChangelingId, changelingId);
  assert.equal(finalStatus.fairy.trueNameSpoken, true);
  assert.equal(finalStatus.boss.outcome, 'FAIRY_QUEEN_BANISHED');
  assert.equal(finalStatus.tributes, null);
  assert.ok(finalStatus.recentEvents.some((e) => e.type === 'fairy-queen-banished' && e.dualWardBanishMs === 2000 && e.outcome === 'FAIRY_QUEEN_BANISHED'));

  await Promise.all([host.close(), guest1.close(), guest2.close()]);

  // 6. Direct startup with hauntType: 'fairy' & matchNonce non-predictability check
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'fairy' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'fairy');
  assert.equal(directSrv.unified.getGameType(), 'mafia');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'fairy');
  assert.equal(directStatus.scenarioId, 'H9-02.fairy-vote');
  assert.equal(directStatus.gameType, 'mafia');
  assert.equal(directStatus.tributes, null);
  assert.equal(directStatus.fairy, null);
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);

  // Verify matchNonce is threaded into Fairy haunt so changeling is NOT predictably always p1
  const observedChangelings = new Set();
  for (let nonce = 1; nonce <= 12; nonce += 1) {
    const s = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'fairy', seed: 1, matchNonce: nonce });
    s.unified.haunt.addPlayer({ id: 'p1', name: 'P1' });
    s.unified.haunt.addPlayer({ id: 'p2', name: 'P2' });
    s.unified.haunt.addPlayer({ id: 'p3', name: 'P3' });
    s.unified.haunt.dispatch('p1', { type: 'begin', commandId: 'b1', stopGeneration: 0 }, 100);
    const chosen = ['p1', 'p2', 'p3'].find((id) => s.unified.haunt.getSnapshot(id).you.isChangeling === true);
    observedChangelings.add(chosen);
    await s.close();
  }
  assert.ok(observedChangelings.size >= 2, `expected varied changelings across matchNonces, got ${Array.from(observedChangelings)}`);
});

// ---------------------------------------------------------------------------------------------------------------------
// Wave 12 (12 haunts): Demon Lord (H5-01.demon-banish) + Jotunn Troll (H9-03.troll-toll)
// ---------------------------------------------------------------------------------------------------------------------

// Engine checkpoints are server-private: tests may use them on the engine directly, the host must never expose them.
const w12Checkpoint = (h) => (typeof h.getCheckpoint === 'function' ? h.getCheckpoint() : h.checkpoint());
const w12Json = (x) => JSON.stringify(x);
// waitFrame searches EVERY frame a client ever received, so a predicate that is also true of an old frame (hold === null,
// stone === false, "attack gone") can pass without the command having done anything. Gate such waits on frames that
// arrived after `mark`.
const w12Mark = (c) => c.frames.length;
const w12Fresh = (c, mark, pred) => (m) => c.frames.indexOf(m) >= mark && pred(m);

async function w12Rig(t, hauntType, { matchNonce = 7, names = ['Host', 'Guest1', 'Guest2'], rejoinTtlMs } = {}) {
  const rig = { clock: 1500000, seq: 0 };
  const srv = createUnifiedLanServer({ port: 0, tickMs: 50, seed: 1, matchNonce, rejoinTtlMs, now: () => rig.clock });
  t.after(() => srv.close());
  const { port } = await srv.whenReady;
  rig.srv = srv;
  rig.port = port;
  rig.h = srv.unified.haunt;
  rig.getStatus = async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/unified/status`, {
      headers: { Authorization: `Bearer ${srv.unified.adminToken}` },
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  rig.clients = names.map((n) => new SocketIoTestClient(port, `w12-${hauntType}-${n}`));
  await Promise.all(rig.clients.map((c) => c.connect()));
  rig.joins = [];
  for (let i = 0; i < names.length; i += 1) {
    rig.clients[i].sendFrame({ type: 'join', name: names[i] });
    rig.joins.push(await rig.clients[i].waitFrame((m) => m.type === 'joined', `${names[i]} join`));
  }
  rig.ids = rig.joins.map((j) => j.playerId);
  rig.clientById = new Map(rig.ids.map((id, i) => [id, rig.clients[i]]));
  const sw = await fetch(`http://127.0.0.1:${port}/api/unified/switch-haunt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': rig.joins[0].secret },
    body: JSON.stringify({ hauntType }),
  });
  assert.equal(sw.status, 200, await sw.clone().text());
  rig.switchJson = await sw.json();
  rig.h = srv.unified.haunt; // the engine instance is replaced on switch
  rig.send = (c, type, extra = {}, gen = rig.h.getStopGeneration()) =>
    c.sendFrame({ type, commandId: `w12-${++rig.seq}`, stopGeneration: gen, ...extra });
  rig.dispatch = (pid, cmd) => rig.h.dispatch(pid, { commandId: `w12d-${++rig.seq}`, stopGeneration: rig.h.getStopGeneration(), ...cmd }, rig.clock);
  // Holds carry a 1500 ms lease that only holdAck renews, so virtual time moves in <=400 ms steps and every
  // active holder is acknowledged after each step (this is what a live client's heartbeat does).
  rig.advance = (ms) => {
    for (let left = ms; left > 0; left -= 400) {
      rig.clock += Math.min(400, left);
      rig.h.advanceTo(rig.clock);
      for (const pid of rig.ids) {
        const hold = rig.h.getSnapshot(pid).you?.hold;
        if (hold) rig.dispatch(pid, { type: 'holdAck', channelId: hold.id });
      }
    }
  };
  rig.place = (pid, nodeId) => {
    const cp = w12Checkpoint(rig.h);
    cp.players.find((p) => p.id === pid).nodeId = nodeId;
    rig.h.restore(cp);
  };
  rig.park = (nodeId) => {
    const cp = w12Checkpoint(rig.h);
    cp.brain.nodeId = nodeId;
    cp.brain.state = 'Patrol';
    cp.brain.chase = null;
    cp.brain.attack = null;
    cp.brain.lastKnown = null;
    cp.brain.nextStepAt = cp.vt + 600000;
    if ('nextTrollClubAt' in cp) cp.nextTrollClubAt = cp.vt + 600000;
    rig.h.restore(cp);
  };
  // Send a command and return the error frames the server produced for it. A castGameVote with a stale
  // stopGeneration answers STALE_GENERATION immediately, in order, so it marks the end of this command's replies.
  rig.probe = async (c, type, extra = {}) => {
    const from = c.frames.length;
    rig.send(c, type, extra);
    c.sendFrame({ type: 'castGameVote', commandId: `w12-marker-${++rig.seq}`, stopGeneration: 999999, targetId: 'marker' });
    await c.waitFrame((m) => m.type === 'error' && m.code === 'STALE_GENERATION' && c.frames.indexOf(m) >= from, `${type} marker`);
    return c.frames.slice(from).filter((f) => f.type === 'error' && f.code !== 'STALE_GENERATION');
  };
  rig.pickups = (assignments) => {
    for (const [pid, nodeId, itemId] of assignments) {
      rig.place(pid, nodeId);
      assert.equal(rig.dispatch(pid, { type: 'pickupItem', itemId }).ok, true, `pickup ${itemId}`);
    }
  };
  // Clear a round by striking each enemy (placing the striker on its node).
  rig.clearTo = (pid, targetPhase) => {
    for (let guard = 0; guard < 80 && rig.h.getPhase() !== targetPhase; guard += 1) {
      const snap = rig.h.getSnapshot(pid);
      if (snap.haunt.attacks.some((a) => a.targetId === pid)) rig.dispatch(pid, { type: 'sidestep' });
      const alive = rig.h.getSnapshot(pid).haunt.enemies.find((e) => e.alive);
      if (!alive) break;
      rig.place(pid, alive.nodeId);
      rig.dispatch(pid, { type: 'strike', targetId: alive.id });
      rig.advance(1100);
    }
    assert.equal(rig.h.getPhase(), targetPhase);
  };
  rig.toR3 = (pid) => {
    rig.park('mouth');
    rig.clearTo(pid, 'BREATHER_1');
    assert.equal(rig.dispatch(pid, { type: 'skipBreather' }).ok, true);
    rig.park('mouth');
    rig.clearTo(pid, 'BREATHER_2');
    assert.equal(rig.dispatch(pid, { type: 'skipBreather' }).ok, true);
    assert.equal(rig.h.getPhase(), 'R3');
    rig.park('mouth');
  };
  rig.close = () => Promise.all(rig.clients.map((c) => c.close()));
  return rig;
}

test('Wave 12 W12-B1: Demon Lord (H5-01.demon-banish) LOBBY switcher, strict Zod, PRIVATE whisper bargain, shield/loophole/true-name/circle/banish wiring, and direct demon server', async (t) => {
  const rig = await w12Rig(t, 'demon');
  const { srv, h } = rig;
  const [host, g1, g2] = rig.clients;
  const [hostId, g1Id, g2Id] = rig.ids;

  // 1. LOBBY switcher: 16 haunts, default gameType red_light_green_light, scenario H5-01.demon-banish
  assert.equal(rig.switchJson.ok, true);
  assert.equal(rig.switchJson.hauntType, 'demon');
  assert.equal(rig.switchJson.scenarioId, 'H5-01.demon-banish');
  assert.equal(rig.switchJson.gameType, 'red_light_green_light');
  assert.equal(srv.unified.getHauntType(), 'demon');
  const lobbyStatus = await rig.getStatus();
  assert.deepEqual(lobbyStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(lobbyStatus.hauntType, 'demon');
  assert.equal(lobbyStatus.scenarioId, 'H5-01.demon-banish');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.troll, null);
  assert.ok(lobbyStatus.demon, 'status carries haunt.demon telemetry');
  assert.equal(lobbyStatus.demon.banishNodeId, 'spine');
  assert.equal(lobbyStatus.demon.circleNodeId, 'hall');
  assert.equal(lobbyStatus.demon.loopholeNodeId, 'spine');
  // Invalid hauntType message lists all 12
  const bad = await fetch(`http://127.0.0.1:${rig.port}/api/unified/switch-haunt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': rig.joins[0].secret },
    body: JSON.stringify({ hauntType: 'nope' }),
  });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /guardian.*flood.*brute.*sage/);

  // 2. begin -> PREP; strict Zod on every new Demon command
  rig.send(host, 'begin');
  await Promise.all(rig.clients.map((c) => c.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', 'demon PREP')));
  const badCmds = [
    ['signBargain', { offerId: 'o1', extra: 1 }],
    ['refuseBargain', { offerId: 'o1', extra: 1 }],
    // offerId is REQUIRED (a delayed answer must never sign the next round's offer): missing / empty / non-string / over-long
    ['signBargain', {}],
    ['refuseBargain', {}],
    ['signBargain', { offerId: '' }],
    ['refuseBargain', { offerId: '' }],
    ['signBargain', { offerId: 7 }],
    ['refuseBargain', { offerId: null }],
    ['signBargain', { offerId: { id: 'o1' } }],
    ['signBargain', { offerId: 'x'.repeat(33) }],
    ['refuseBargain', { offerId: 'x'.repeat(33) }],
    ['speakTrueName', { extra: 1 }],
    ['beginCircle', { extra: 1 }],
    ['beginBanish', { extra: 1 }],
    ['raiseShield', { extra: 1 }],
    ['beginLoophole', { itemId: '' }],
    ['beginLoophole', { itemId: 'x'.repeat(65) }],
    ['beginLoophole', { itemId: 'ok', extra: 1 }],
    ['finishLoophole', { channelId: '' }],
    ['finishLoophole', { extra: 1 }],
    ['finishBanish', { channelId: '' }],
    ['finishBanish', { extra: 1 }],
    ['hitDemon', { amount: 0 }],
    ['hitDemon', { amount: 201 }],
    ['hitDemon', { amount: 1.5 }],
    ['hitDemon', { amount: 20, extra: 1 }],
  ];
  for (const [type, extra] of badCmds) {
    const errs = await rig.probe(host, type, extra);
    assert.equal(errs.length, 1, `${type} ${w12Json(extra)} must be rejected`);
    assert.equal(errs[0].code, 'BAD_COMMAND', `${type} ${w12Json(extra)}`);
  }

  // Wiring: every valid Demon command reaches the engine (no UNKNOWN_COMMAND / BAD_COMMAND), even if the phase rejects it.
  for (const [type, extra] of [
    ['signBargain', { offerId: 'w12-wiring' }], ['refuseBargain', { offerId: 'w12-wiring' }], ['speakTrueName', {}], ['beginCircle', {}], ['beginBanish', {}],
    ['raiseShield', {}], ['beginLoophole', { itemId: 'bagua-mirror' }], ['finishLoophole', {}], ['finishBanish', {}], ['hitDemon', {}], ['hitDemon', { amount: 20 }],
  ]) {
    const errs = await rig.probe(host, type, extra);
    for (const e of errs) {
      assert.notEqual(e.code, 'UNKNOWN_COMMAND', `${type} must be wired`);
      assert.notEqual(e.code, 'BAD_COMMAND', `${type} must pass the schema`);
    }
  }
  // A player with no whisper gets the generic NO_BARGAIN_OFFER error (identical whether or not anyone else was whispered)
  // (the answer must carry an offerId; a player holding no offer cannot tell "no whisper" from "stale id" beyond these two codes)
  const noOffer = await rig.probe(host, 'signBargain', { offerId: 'w12-no-such-offer' });
  assert.equal(noOffer.length, 1);
  assert.equal(noOffer[0].code, 'OFFER_STALE', 'no-offer answer is the same neutral OFFER_STALE as a wrong id');

  // 3. PREP pickups -> start -> R1; the round-1 whisper goes to exactly ONE living player
  rig.pickups([[hostId, 'hall-fork', 'bagua-mirror'], [hostId, 'corner-a', 'banish-sigil']]);
  rig.send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', 'demon R1');
  rig.advance(300);
  const offer1 = h.getDirectorSnapshot().director.bargain.offers.find((o) => o.round === 1);
  assert.ok(offer1, 'round-1 whisper exists (engine Director view, test-only)');
  const recipientId = offer1.recipientId;
  const whisperTexts = ['Sign, and the thing in the walls', 'Your friends cannot hear me', 'One small signature and the hunt stops'];
  const recipientClient = rig.clientById.get(recipientId);
  const others = rig.clients.filter((c) => c !== recipientClient);
  const recSnap = await recipientClient.waitFrame((m) => m.type === 'snapshot' && m.you?.bargain?.offer?.text, 'recipient sees own whisper');
  assert.equal(recSnap.you.bargain.offer.offerId, offer1.id);
  assert.equal(recSnap.you.bargain.signed, false);

  // Other players: same shape, no offer, never the recipient or text anywhere in any frame they ever received
  await sleep(150);
  for (const c of others) {
    const snap = c.lastSnapshot();
    assert.equal(snap.you.bargain.offer, null);
    assert.equal(snap.you.bargain.signed, false);
  }
  const frameLeak = (frames, needles) => frames.some((f) => needles.some((n) => w12Json(f).includes(n)));
  for (const c of others) {
    assert.equal(frameLeak(c.frames, whisperTexts), false, 'whisper text never reaches other players');
    assert.equal(frameLeak(c.frames, [offer1.id]), false, 'offer id never reaches other players');
    assert.equal(frameLeak(c.frames, ['"signedIds"', '"director"', '"privateLog"', 'matchNonce']), false);
    for (const f of c.frames.filter((x) => x.type === 'snapshot')) {
      for (const p of f.players) assert.equal('signed' in p, false);
      assert.equal('director' in f, false);
    }
  }
  // Public status: no whisper, recipient, offer, bargain or nonce anywhere (status carries no `you`)
  const r1Status = await rig.getStatus();
  const r1Text = w12Json(r1Status);
  for (const n of [...whisperTexts, offer1.id, 'signedIds', 'privateLog', 'director', 'matchNonce', 'whisper', 'bargain']) {
    assert.equal(r1Text.includes(n), false, `status must not contain ${n}`);
  }
  assert.equal(r1Status.demon.soloHard, false);
  // No route exposes the Demon director/private view or the engine checkpoint
  for (const path of ['/api/unified/director', '/api/unified/private-log', '/api/unified/checkpoint', '/api/unified/demon']) {
    const res = await fetch(`http://127.0.0.1:${rig.port}${path}`, { headers: { Authorization: `Bearer ${srv.unified.adminToken}` } });
    assert.equal(res.status, 404, `${path} must not exist`);
  }

  // 4. Recipient signs: only their own view changes; status / recentEvents / other players stay identical
  const demonBefore = w12Json(r1Status.demon);
  const eventsBefore = w12Json(r1Status.recentEvents);
  rig.send(recipientClient, 'signBargain', { offerId: recSnap.you.bargain.offer.offerId });
  const signedSnap = await recipientClient.waitFrame((m) => m.type === 'snapshot' && m.you?.bargain?.signed === true, 'recipient signed');
  assert.equal(signedSnap.you.bargain.offer, null);
  await sleep(150);
  for (const c of others) {
    assert.equal(c.lastSnapshot().you.bargain.signed, false);
    assert.equal(frameLeak(c.frames, whisperTexts), false);
    for (const f of c.frames.filter((x) => x.type === 'snapshot')) {
      assert.equal(f.players.some((p) => p.signed === true), false);
    }
  }
  const signedStatus = await rig.getStatus();
  assert.equal(w12Json(signedStatus.demon), demonBefore, 'signing must not change public demon status');
  assert.equal(w12Json(signedStatus.recentEvents), eventsBefore, 'signing must not add a public event');
  assert.equal(w12Json(signedStatus).includes('"signed"'), false);
  for (const p of signedStatus.players) assert.equal('signed' in p, false);

  // 5. raiseShield (RIGHT PALM UP is a normal command: PoseUpdateSchema carries no hand/palm signal)
  rig.send(host, 'raiseShield');
  await host.waitFrame((m) => m.type === 'snapshot' && m.you?.shield?.up === true, 'shield up');

  // 6. R3: true name -> loophole (breaks the signed contract) -> circle + banish -> COMPLETE; wiring via real sockets
  rig.toR3(hostId);
  rig.park('yard'); // >5m from spine/hall: ritual noise is never heard
  const nodes = (await rig.getStatus()).demon;
  rig.place(hostId, nodes.banishNodeId);
  rig.place(g1Id, nodes.circleNodeId);
  rig.place(g2Id, nodes.circleNodeId);
  rig.send(host, 'speakTrueName');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.demon?.trueNameSpoken === true, 'true name');
  rig.send(host, 'beginLoophole', { itemId: 'bagua-mirror' });
  const loopSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-loophole', 'loophole hold');
  rig.advance(10500);
  const loopMark = w12Mark(host);
  rig.send(host, 'finishLoophole', { channelId: loopSnap.you.hold.id });
  await host.waitFrame(w12Fresh(host, loopMark, (m) => m.type === 'snapshot' && m.you?.hold === null), 'loophole finished');
  await sleep(100);
  // The public view never says whether anything was signed or broken
  const afterLoop = await rig.getStatus();
  assert.equal(w12Json(afterLoop).includes('broken'), false);
  assert.equal(w12Json(afterLoop).includes('CONTRACT_BINDING'), false);
  assert.equal(recipientClient.lastSnapshot().you.bargain.signed, false, 'the loophole broke the contract');

  rig.send(g1, 'beginCircle');
  rig.send(g2, 'beginCircle');
  await Promise.all([
    g1.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-circle', 'g1 circle'),
    g2.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-circle', 'g2 circle'),
  ]);
  rig.send(host, 'beginBanish');
  const banishSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-banish', 'banish hold');
  for (let i = 0; i < 4; i += 1) {
    rig.advance(700);
    for (const c of [g1, g2, host]) {
      const hold = c.lastSnapshot()?.you?.hold;
      if (hold) rig.send(c, 'holdAck', { channelId: hold.id });
    }
    await sleep(60);
  }
  rig.send(host, 'finishBanish', { channelId: banishSnap.you.hold.id });
  const doneSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE', 'demon COMPLETE');
  assert.equal(doneSnap.haunt.demon.outcome, 'DEMON_BANISHED');
  const finalStatus = await rig.getStatus();
  assert.equal(finalStatus.phase, 'COMPLETE');
  assert.equal(finalStatus.demon.outcome, 'DEMON_BANISHED');
  assert.equal(w12Json(finalStatus).includes('matchNonce'), false);
  await rig.close();

  // 7. Direct startup + matchNonce is CSPRNG-seeded by default and threaded when given
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'demon' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'demon');
  assert.equal(directSrv.unified.getGameType(), 'red_light_green_light');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.hauntType, 'demon');
  assert.equal(directStatus.scenarioId, 'H5-01.demon-banish');
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);
  const recipients = new Set();
  for (let nonce = 1; nonce <= 12; nonce += 1) {
    const clk = 100;
    const s = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'demon', seed: 1, matchNonce: nonce, now: () => clk });
    const e = s.unified.haunt;
    for (const id of ['p1', 'p2', 'p3']) e.addPlayer({ id, name: id });
    e.dispatch('p1', { type: 'begin', commandId: 'b1', stopGeneration: 0 }, clk);
    for (const [id, item] of [['p1', 'bagua-mirror'], ['p1', 'banish-sigil']]) {
      const cp = w12Checkpoint(e);
      cp.players.find((p) => p.id === id).nodeId = item === 'bagua-mirror' ? 'hall-fork' : 'corner-a';
      e.restore(cp);
      e.dispatch(id, { type: 'pickupItem', commandId: `pk-${item}`, stopGeneration: 0, itemId: item }, clk);
    }
    e.dispatch('p1', { type: 'start', commandId: 's1', stopGeneration: 0 }, clk);
    e.advanceTo(clk + 300);
    recipients.add(e.getDirectorSnapshot().director.bargain.offers[0]?.recipientId ?? 'none');
    await s.close();
  }
  assert.ok(recipients.size >= 2, `expected the whispered player to vary across matchNonces, got ${Array.from(recipients)}`);
});

test('Wave 12 W12-B2: Jotunn Troll (H9-03.troll-toll) LOBBY switcher, strict Zod, riddle privacy, stone/bless, circuit, bridge toll + ward, and direct troll server', async (t) => {
  const rig = await w12Rig(t, 'troll');
  const { h } = rig;
  const [host, g1, g2] = rig.clients;
  const [hostId, g1Id, g2Id] = rig.ids;

  // 1. LOBBY switcher
  assert.equal(rig.switchJson.hauntType, 'troll');
  assert.equal(rig.switchJson.scenarioId, 'H9-03.troll-toll');
  assert.equal(rig.switchJson.gameType, 'scavenger_hunt');
  const lobbyStatus = await rig.getStatus();
  assert.deepEqual(lobbyStatus.availableHaunts, AVAILABLE_HAUNTS);
  assert.equal(lobbyStatus.scenarioId, 'H9-03.troll-toll');
  assert.equal(lobbyStatus.tributes, null);
  assert.equal(lobbyStatus.demon, null);
  assert.equal(lobbyStatus.troll.circuitNodeId, 'corner-a');
  assert.equal(lobbyStatus.troll.wardNodeId, 'spine');
  assert.equal(lobbyStatus.troll.bridgeNodeId, 'tribute-door');
  assert.equal(lobbyStatus.troll.circuit.circuitsRequired, 5);

  // 2. begin -> PREP; strict Zod on every new Troll command
  rig.send(host, 'begin');
  await Promise.all(rig.clients.map((c) => c.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', 'troll PREP')));
  const badCmds = [
    ['answerRiddle', {}],
    ['answerRiddle', { part: 0, choice: 0 }],
    ['answerRiddle', { part: 4, choice: 0 }],
    ['answerRiddle', { part: 1, choice: -1 }],
    ['answerRiddle', { part: 1.5, choice: 0 }],
    ['answerRiddle', { part: 1, choice: 0, extra: 1 }],
    ['blessStone', {}],
    ['blessStone', { targetId: '' }],
    ['blessStone', { targetId: 'p', itemId: '' }],
    ['blessStone', { targetId: 'p', extra: 1 }],
    ['finishBlessStone', { channelId: '' }],
    ['finishBlessStone', { extra: 1 }],
    ['finishTrollCircuit', { channelId: '' }],
    ['finishTrollCrossing', { extra: 1 }],
    ['beginTrollCircuit', { extra: 1 }],
    ['beginTrollCrossing', { extra: 1 }],
    ['beginTrollWard', { extra: 1 }],
    ['hitTroll', { amount: 0 }],
    ['hitTroll', { amount: 201 }],
    ['hitTroll', { amount: 20, extra: 1 }],
  ];
  for (const [type, extra] of badCmds) {
    const errs = await rig.probe(host, type, extra);
    assert.equal(errs.length, 1, `${type} ${w12Json(extra)} must be rejected`);
    assert.equal(errs[0].code, 'BAD_COMMAND', `${type} ${w12Json(extra)}`);
  }
  for (const [type, extra] of [
    ['answerRiddle', { part: 1, choice: 0 }], ['blessStone', { targetId: g1Id }], ['finishBlessStone', {}], ['beginTrollCircuit', {}],
    ['finishTrollCircuit', {}], ['beginTrollCrossing', {}], ['finishTrollCrossing', {}], ['beginTrollWard', {}], ['hitTroll', {}], ['hitTroll', { amount: 20 }],
  ]) {
    const errs = await rig.probe(host, type, extra);
    for (const e of errs) {
      assert.notEqual(e.code, 'UNKNOWN_COMMAND', `${type} must be wired`);
      assert.notEqual(e.code, 'BAD_COMMAND', `${type} must pass the schema`);
    }
  }

  // 3. PREP pickups -> start -> R1 -> R3
  rig.pickups([[hostId, 'corner-b', 'bless-stone-01'], [g1Id, 'mouth', 'bless-stone-02']]);
  rig.send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', 'troll R1');
  rig.toR3(hostId);

  // 4. Riddle privacy: the public status never lists a prompt/option for an unanswered part
  const secret = h._riddleSecretForTests(); // engine test accessor; the host must never expose any of it
  const answerKeyNeedles = secret.parts.map((p) => p.prompt).concat(secret.parts.flatMap((p) => p.options));
  const r3Status = await rig.getStatus();
  assert.equal(r3Status.troll.riddle.parts.length, 3);
  for (const part of r3Status.troll.riddle.parts) {
    assert.deepEqual(Object.keys(part).sort(), ['part', 'status'], 'unanswered parts carry only part + status in public status');
  }
  assert.deepEqual(r3Status.boss.riddle.parts.map((p) => Object.keys(p).sort()), [['part', 'status'], ['part', 'status'], ['part', 'status']]);
  const statusText = w12Json(r3Status);
  for (const n of answerKeyNeedles) assert.equal(statusText.includes(w12Json(n)), false, `status must not list unanswered riddle text: ${n}`);
  for (const n of ['answerIndex', '_riddleSecret', 'matchNonce', 'riddleSecret']) assert.equal(statusText.includes(n), false, n);
  // Players DO see the OPEN part in their own frames (they have to answer it) but never the answer key
  const open1 = await g1.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R3' && m.haunt?.troll?.riddle?.parts?.[0]?.status === 'OPEN', 'g1 sees open part 1');
  assert.ok(open1.haunt.troll.riddle.parts[0].options.length >= 2);
  for (const c of rig.clients) {
    const text = c.frames.map(w12Json).join('');
    for (const n of ['answerIndex', '_riddleSecret', 'matchNonce', 'riddleSecret']) assert.equal(text.includes(n), false, `frame leak ${n}`);
    for (const p of c.lastSnapshot().haunt.troll.riddle.parts.filter((x) => x.status === 'LOCKED')) {
      assert.deepEqual(Object.keys(p).sort(), ['part', 'status']);
    }
  }

  // 5. Wrong answer petrifies (stone) -> bless-stone hold frees them -> right answers in order from different voices
  for (const id of rig.ids) rig.place(id, r3Status.troll.riddleNodeId);
  const rightChoice = (part) => secret.parts[part - 1].answerIndex;
  const wrongChoice = (part) => (rightChoice(part) + 1) % secret.parts[part - 1].options.length;
  rig.send(g2, 'answerRiddle', { part: 1, choice: wrongChoice(1) });
  await g2.waitFrame((m) => m.type === 'snapshot' && m.you?.stone === true, 'g2 petrified');
  const stoneStatus = await rig.getStatus();
  assert.deepEqual(stoneStatus.troll.stoneIds, [g2Id]);
  assert.equal(stoneStatus.troll.stoneCount, 1);

  // The legacy schema accepts omitted IDs. An active Troll hold must still
  // reject both omission and another channel, even when it is ready to finish.
  const rejectOtherChannel = async (client, type, otherId) => {
    for (const fields of [{}, { channelId: otherId }]) {
      const errors = await rig.probe(client, type, fields);
      assert.deepEqual(errors.map((e) => e.code), ['STALE_CHANNEL'], `${type} ${w12Json(fields)}`);
    }
  };
  rig.send(host, 'blessStone', { targetId: g2Id, itemId: 'bless-stone-01' });
  const blessSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'troll-bless', 'bless hold');
  rig.advance(2100);
  await rejectOtherChannel(host, 'finishBlessStone', 'retired-bless');
  const freeMark = w12Mark(g2);
  rig.send(host, 'finishBlessStone', { channelId: blessSnap.you.hold.id });
  await g2.waitFrame(w12Fresh(g2, freeMark, (m) => m.type === 'snapshot' && m.you?.stone === false), 'g2 freed');
  assert.equal((await rig.getStatus()).troll.stoneCount, 0);

  rig.send(host, 'answerRiddle', { part: 1, choice: rightChoice(1) });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.troll?.riddle?.solvedParts === 1, 'part 1 solved');
  const part1Status = await rig.getStatus();
  assert.equal(part1Status.troll.riddle.parts[0].status, 'SOLVED');
  assert.equal(part1Status.troll.riddle.parts[0].prompt, secret.parts[0].prompt);
  assert.deepEqual(Object.keys(part1Status.troll.riddle.parts[1]).sort(), ['part', 'status'], 'part 2 still redacted');
  assert.equal(w12Json(part1Status).includes(secret.parts[1].prompt), false);
  rig.send(g1, 'answerRiddle', { part: 2, choice: rightChoice(2) });
  await g1.waitFrame((m) => m.type === 'snapshot' && m.haunt?.troll?.riddle?.solvedParts === 2, 'part 2 solved');
  rig.send(g2, 'answerRiddle', { part: 3, choice: rightChoice(3) });
  await g2.waitFrame((m) => m.type === 'snapshot' && m.haunt?.troll?.riddle?.complete === true, 'riddle complete');
  const solvedStatus = await rig.getStatus();
  assert.deepEqual(solvedStatus.troll.riddle.parts.map((p) => p.status), ['SOLVED', 'SOLVED', 'SOLVED']);

  // 6. 5th circuit at corner-a (a drawn gnome is dodged by sidestep), then the bridge toll with a DIFFERENT living warder at spine
  rig.place(hostId, 'corner-a');
  rig.send(host, 'beginTrollCircuit');
  const circuitSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'troll-circuit', 'circuit hold');
  rig.advance(1500);
  rig.dispatch(hostId, { type: 'sidestep' });
  rig.advance(1600);
  await rejectOtherChannel(host, 'finishTrollCircuit', blessSnap.you.hold.id);
  rig.send(host, 'finishTrollCircuit', { channelId: circuitSnap.you.hold.id });
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.troll?.circuit?.powered === true, 'circuit powered');
  assert.equal((await rig.getStatus()).troll.circuit.circuitsPowered, 5);

  rig.place(g1Id, 'tribute-door');
  rig.place(g2Id, 'spine');
  rig.send(g1, 'beginTrollCrossing');
  const crossSnap = await g1.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'troll-crossing', 'crossing hold');
  rig.send(g2, 'beginTrollWard');
  const wardSnap = await g2.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'troll-ward', 'ward hold');
  // Bypass rig.advance's automatic renewals. Each phone must extend its own
  // 1500 ms lease over the wire for the 2100 ms crossing to succeed.
  rig.clock += 700;
  for (const [client, own, other] of [[g1, crossSnap.you.hold, wardSnap.you.hold], [g2, wardSnap.you.hold, crossSnap.you.hold]]) {
    await rejectOtherChannel(client, 'holdAck', other.id);
    assert.equal(client.lastSnapshot().you.hold.leaseExpiresAt, own.leaseExpiresAt);
    assert.deepEqual(await rig.probe(client, 'holdAck', { channelId: own.id }), []);
    assert.equal(client.lastSnapshot().you.hold.leaseExpiresAt, own.leaseExpiresAt + 700);
  }
  rig.clock += 1400;
  await rejectOtherChannel(g1, 'finishTrollCrossing', wardSnap.you.hold.id);
  rig.send(g1, 'finishTrollCrossing', { channelId: crossSnap.you.hold.id });
  const doneSnap = await g1.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'COMPLETE', 'troll COMPLETE');
  assert.equal(doneSnap.haunt.troll.outcome, 'TROLL_TOLL_PAID');
  const finalStatus = await rig.getStatus();
  assert.equal(finalStatus.troll.outcome, 'TROLL_TOLL_PAID');
  assert.equal(w12Json(finalStatus).includes('matchNonce'), false);
  await rig.close();

  // 7. Direct startup + matchNonce threaded: the riddle set varies with the nonce
  const directSrv = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'troll' });
  t.after(() => directSrv.close());
  const { port: directPort } = await directSrv.whenReady;
  assert.equal(directSrv.unified.getHauntType(), 'troll');
  assert.equal(directSrv.unified.getGameType(), 'scavenger_hunt');
  const directStatus = await (await fetch(`http://127.0.0.1:${directPort}/api/unified/status`, {
    headers: { Authorization: `Bearer ${directSrv.unified.adminToken}` },
  })).json();
  assert.equal(directStatus.scenarioId, 'H9-03.troll-toll');
  assert.equal(directStatus.availableHaunts.length, AVAILABLE_HAUNTS.length);
  const sets = new Set();
  for (let nonce = 1; nonce <= 12; nonce += 1) {
    const s = createUnifiedLanServer({ port: 0, tickMs: 50, hauntType: 'troll', seed: 1, matchNonce: nonce });
    sets.add(w12Json(s.unified.haunt._riddleSecretForTests().parts.map((p) => p.prompt)));
    await s.close();
  }
  assert.ok(sets.size >= 2, 'matchNonce must vary the riddle set');
});

test('Wave 12 W12-B3: Demon + Troll physical poseUpdate sidestep dodges a telegraphed attack hands-free', async (t) => {
  for (const [hauntType, attack] of [
    ['demon', { id: 'atk-pose', kind: 'demon-dash', creatureId: 'demon' }],
    ['troll', { id: 'atk-pose', kind: 'troll-club', creatureId: 'troll' }],
  ]) {
    const rig = await w12Rig(t, hauntType, { names: ['Host', 'Guest'] });
    const { srv, h } = rig;
    const [host, guest] = rig.clients;
    const [hostId, guestId] = rig.ids;
    rig.send(host, 'begin');
    await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', `${hauntType} PREP`);
    if (hauntType === 'demon') rig.pickups([[hostId, 'hall-fork', 'bagua-mirror'], [hostId, 'corner-a', 'banish-sigil']]);
    else rig.pickups([[hostId, 'corner-b', 'bless-stone-01']]);
    rig.send(host, 'start');
    await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', `${hauntType} R1`);
    rig.park('mouth');
    const cp = w12Checkpoint(h);
    cp.attacks.push({ ...attack, targetId: guestId, startedAt: cp.vt, hitAt: cp.vt + 6000, gen: cp.stopGeneration });
    h.restore(cp);
    h.getBrain().ignorePlayer(hostId);
    h.getBrain().ignorePlayer(guestId);
    await guest.waitFrame((m) => m.type === 'snapshot' && m.haunt?.attacks?.some((a) => a.targetId === guestId && a.kind === attack.kind), `${hauntType} attack telegraphed`);

    const pkg = srv.unified.getRoomPackage();
    const hall = pkg.nodeBindings.find((nb) => nb.nodeId === 'hall');
    assert.ok(hall);
    guest.emit('poseUpdate', { frameId: pkg.frameId, position: [hall.position[0], 1.6, hall.position[2]], trackingState: 'tracking', timestampMs: rig.clock });
    await guest.waitEvent('partyPoses');
    // The attack is live right before the second pose, so its disappearance can only come from the forwarded sidestep.
    assert.ok(h.getSnapshot(guestId).haunt.attacks.some((a) => a.targetId === guestId && a.kind === attack.kind), `${hauntType}: attack is live before the pose`);
    rig.clock += 200;
    const poseMark = w12Mark(guest);
    guest.emit('poseUpdate', { frameId: pkg.frameId, position: [hall.position[0] + 0.55, 1.6, hall.position[2]], trackingState: 'tracking', timestampMs: rig.clock });
    const dodged = await guest.waitFrame(
      w12Fresh(guest, poseMark, (m) => m.type === 'snapshot' && m.haunt?.phase === 'R1' && !m.haunt?.attacks?.some((a) => a.targetId === guestId && a.kind === attack.kind)),
      `${hauntType} pose sidestep dodge`,
    );
    assert.equal(dodged.you.hp, 100, `${hauntType}: physical sidestep dodges the telegraphed attack`);
    // ...and the engine itself resolved it as a dodge (not a hit, not a drop).
    const resolved = h.getLog().filter((e) => e.type === 'attack-resolved' && e.id === attack.id);
    assert.equal(resolved.length, 1, `${hauntType}: engine logged exactly one attack-resolved`);
    assert.ok(['turned', 'stumble'].includes(resolved[0].outcome), `${hauntType}: dodge outcome, got ${resolved[0].outcome}`);
    assert.equal(h.getSnapshot(guestId).you.hp, 100);
    await rig.close();
  }
});

test('Wave 12 W12-B4: a second hold by the same player is forwarded as ALREADY_CHANNELLING; no frame/status ever carries matchNonce or a checkpoint', async (t) => {
  for (const hauntType of ['demon', 'troll']) {
    const rig = await w12Rig(t, hauntType, { matchNonce: 11, names: ['Host', 'Guest'] });
    const [host, guest] = rig.clients;
    const [hostId] = rig.ids;
    rig.send(host, 'begin');
    await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', `${hauntType} PREP`);
    if (hauntType === 'demon') rig.pickups([[hostId, 'hall-fork', 'bagua-mirror'], [hostId, 'corner-a', 'banish-sigil']]);
    else rig.pickups([[hostId, 'corner-b', 'bless-stone-01']]);
    rig.send(host, 'start');
    await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', `${hauntType} R1`);
    rig.toR3(hostId);
    await sleep(100);

    // First channel: Demon circle at the hall / Troll 5th circuit at its node. Then try a different channel as the same player.
    if (hauntType === 'demon') {
      rig.place(hostId, 'hall');
      rig.send(host, 'beginCircle');
      await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-circle', 'circle hold');
      const errs = await rig.probe(host, 'beginLoophole');
      assert.deepEqual(errs.map((e) => e.code), ['ALREADY_CHANNELLING'], 'demon second channel forwarded unchanged');
    } else {
      const circuitNode = rig.h.getSnapshot(hostId).haunt.troll.circuit?.nodeId ?? 'spine';
      rig.place(hostId, circuitNode);
      rig.send(host, 'beginTrollCircuit');
      await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'troll-circuit', 'circuit hold');
      const errs = await rig.probe(host, 'beginTrollCircuit');
      assert.deepEqual(errs.map((e) => e.code), ['ALREADY_CHANNELLING'], 'troll second channel forwarded unchanged');
    }

    // Server-private engine state never leaves the host: no frame to any client, and no status, carries the nonce or a checkpoint.
    for (const c of [host, guest]) {
      const text = w12Json(c.frames);
      for (const n of ['matchNonce', 'checkpoint', '"brain"', 'nextTrollClubAt']) assert.equal(text.includes(n), false, `${hauntType} frame leak ${n}`);
    }
    assert.equal(w12Json(await rig.getStatus()).includes('matchNonce'), false);
    for (const route of ['checkpoint', 'state', 'engine']) {
      const res = await fetch(`http://127.0.0.1:${rig.port}/api/unified/${route}`, { headers: { Authorization: `Bearer ${rig.srv.unified.adminToken}` } });
      assert.equal(res.status, 404, `/api/unified/${route}`);
    }
    await rig.close();
  }
});

test('Wave 12 W12-B5: a full circle+banish hold while a bargain is signed ends in exactly RITUAL_BLOCKED; CONTRACT_BINDING appears nowhere', async (t) => {
  const rig = await w12Rig(t, 'demon', { matchNonce: 7 });
  const { h } = rig;
  const [host, g1, g2] = rig.clients;
  const [hostId, g1Id, g2Id] = rig.ids;
  rig.send(host, 'begin');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', 'demon PREP');
  rig.pickups([[hostId, 'hall-fork', 'bagua-mirror'], [hostId, 'corner-a', 'banish-sigil']]);
  rig.send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', 'demon R1');
  rig.advance(300);
  const offer = h.getDirectorSnapshot().director.bargain.offers.find((o) => o.round === 1);
  assert.ok(offer, 'round-1 whisper exists (engine Director view, test-only)');
  const recipient = rig.clientById.get(offer.recipientId);
  const ownOffer = await recipient.waitFrame((m) => m.type === 'snapshot' && m.you?.bargain?.offer?.offerId, 'recipient sees own offer');
  rig.send(recipient, 'signBargain', { offerId: ownOffer.you.bargain.offer.offerId });
  await recipient.waitFrame((m) => m.type === 'snapshot' && m.you?.bargain?.signed === true, 'recipient signed');

  rig.toR3(hostId);
  rig.park('yard');
  const nodes = (await rig.getStatus()).demon;
  rig.place(hostId, nodes.banishNodeId);
  rig.place(g1Id, nodes.circleNodeId);
  rig.place(g2Id, nodes.circleNodeId);
  rig.send(host, 'speakTrueName');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.demon?.trueNameSpoken === true, 'true name');
  assert.equal(recipient.lastSnapshot().you.bargain.signed, true, 'the contract is still signed (no loophole was held)');

  rig.send(g1, 'beginCircle');
  rig.send(g2, 'beginCircle');
  await Promise.all([
    g1.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-circle', 'g1 circle'),
    g2.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-circle', 'g2 circle'),
  ]);
  rig.send(host, 'beginBanish');
  const banishSnap = await host.waitFrame((m) => m.type === 'snapshot' && m.you?.hold?.kind === 'demon-banish', 'banish hold');
  rig.advance(2800); // past the 2 s banish, acked every 400 ms by the rig
  await sleep(100);
  // The ritual really is complete (hold alive, circle formed, progress full) - so the failure below is the contract, not a lapse
  const ritual = h.getSnapshot(hostId).haunt.demon.ritual;
  assert.ok(ritual && ritual.circleFormed && ritual.progressMs >= ritual.durationMs, `ritual complete: ${w12Json(ritual)}`);
  assert.equal(h.getSnapshot(hostId).you.hold?.kind, 'demon-banish', 'the banish hold is still live');
  const errs = await rig.probe(host, 'finishBanish', { channelId: banishSnap.you.hold.id });
  assert.deepEqual(errs.map((e) => e.code), ['RITUAL_BLOCKED'], 'finishBanish with a signed bargain is exactly RITUAL_BLOCKED');
  assert.notEqual(h.getPhase(), 'COMPLETE', 'the blocked ritual does not banish the Demon');

  // Nothing public (or any player's frame) ever names the binding distinction, before or after the failure
  const status = await rig.getStatus();
  assert.equal(w12Json(status).includes('CONTRACT_BINDING'), false, 'status never says CONTRACT_BINDING');
  for (const c of rig.clients) {
    assert.equal(w12Json(c.frames).includes('CONTRACT_BINDING'), false, 'no frame says CONTRACT_BINDING');
  }
  // Only the neutral code was ever sent, and only to the issuer
  const errorCodes = (c) => c.frames.filter((f) => f.type === 'error').map((f) => f.code);
  assert.ok(errorCodes(host).includes('RITUAL_BLOCKED'));
  for (const c of [g1, g2]) assert.equal(errorCodes(c).includes('RITUAL_BLOCKED'), false);
  // Nothing about signatures is public before a terminal outcome
  if (!status.demon.outcome) {
    for (const n of ['bargain', 'signedIds', 'whisper', offer.id]) assert.equal(w12Json(status).includes(n), false, `status must not contain ${n}`);
  }
  await rig.close();
});

test('Wave 12 W12-B6: a delayed bargain answer carrying an OLD round\'s offerId is OFFER_STALE; no contract, nothing new in status/recentEvents', async (t) => {
  const rig = await w12Rig(t, 'demon', { matchNonce: 7 });
  const { h } = rig;
  const [host] = rig.clients;
  const [hostId] = rig.ids;
  rig.send(host, 'begin');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'PREP', 'demon PREP');
  rig.pickups([[hostId, 'hall-fork', 'bagua-mirror'], [hostId, 'corner-a', 'banish-sigil']]);
  rig.send(host, 'start');
  await host.waitFrame((m) => m.type === 'snapshot' && m.haunt?.phase === 'R1', 'demon R1');
  rig.advance(300);
  const offer1 = h.getDirectorSnapshot().director.bargain.offers.find((o) => o.round === 1);
  assert.ok(offer1, 'round-1 whisper exists (engine Director view, test-only)');
  const recipient = rig.clientById.get(offer1.recipientId);
  const own1 = await recipient.waitFrame((m) => m.type === 'snapshot' && m.you?.bargain?.offer?.offerId, 'recipient sees round-1 offer');
  const oldOfferId = own1.you.bargain.offer.offerId;
  assert.equal(oldOfferId, offer1.id, 'the id in the recipient\'s own view is the engine offer id');

  // The round moves on without an answer (round-1 offer is replaced by the round-2 one)
  rig.park('mouth');
  rig.clearTo(hostId, 'BREATHER_1');
  assert.equal(rig.dispatch(hostId, { type: 'skipBreather' }).ok, true);
  assert.equal(h.getPhase(), 'R2');
  rig.advance(300);
  const before = {
    demon: w12Json((await rig.getStatus()).demon),
    logLen: h.getLog().length,
    bargain: w12Json(h.getDirectorSnapshot().director.bargain),
  };

  // Answering late with the old id (sign or refuse) is rejected and changes nothing
  for (const type of ['signBargain', 'refuseBargain']) {
    const errs = await rig.probe(recipient, type, { offerId: oldOfferId });
    assert.deepEqual(errs.map((e) => e.code), ['OFFER_STALE'], `${type} with a stale offerId`);
    // The error echoes the answer's own commandId so the phone can tell which in-flight answer failed.
    assert.ok(typeof errs[0].commandId === 'string' && !errs[0].commandId.startsWith('w12-marker-'), `${type} error echoes its commandId`);
  }
  const errsFake = await rig.probe(recipient, 'signBargain', { offerId: 'never-issued' });
  assert.deepEqual(errsFake.map((e) => e.code), ['OFFER_STALE'], 'an id that was never issued is stale too');
  await sleep(100);
  assert.equal(w12Json(h.getDirectorSnapshot().director.bargain), before.bargain, 'engine bargain state unchanged (no contract)');
  // The public log gained nothing from the stale answers, and the public Demon status is untouched
  // (the rest of status moves with the real-time game-type overlay, so it is not compared whole).
  assert.equal(h.getLog().length, before.logLen, 'no public log entry for a rejected stale answer');
  const afterStatus = await rig.getStatus();
  assert.equal(w12Json(afterStatus.demon), before.demon, 'public demon status unchanged');
  for (const n of ['stale', 'bargain', 'contract', 'OFFER_STALE']) assert.equal(w12Json(afterStatus.recentEvents).includes(n), false, `recentEvents must not contain ${n}`);
  for (const c of rig.clients) assert.equal(c.lastSnapshot().you.bargain.signed, false, 'nobody is signed');
  // Only the issuer ever sees the error code
  for (const c of rig.clients.filter((x) => x !== recipient)) {
    assert.equal(c.frames.some((f) => f.type === 'error' && f.code === 'OFFER_STALE'), false);
  }
  await rig.close();
});

const W13_SCENARIOS = {
  guardian: 'H7-03.guardian-wakes',
  flood: 'H8-03.high-water',
  brute: 'H1-02.lay-them-to-rest',
  sage: 'H9-01.name-and-wards',
};

function w13Wait(c, mark, predicate, label) {
  return c.waitFrame(w12Fresh(c, mark, (m) => m.type === 'snapshot' && predicate(m)), label);
}

async function w13Command(rig, client, type, data, predicate) {
  const mark = w12Mark(client);
  rig.send(client, type, data);
  return w13Wait(client, mark, predicate, type);
}

async function w13Error(rig, client, type, data, code, generation = rig.h.getStopGeneration()) {
  const commandId = `w13-error-${++rig.seq}`;
  client.sendFrame({ type, commandId, stopGeneration: generation, ...data });
  const reply = await client.waitFrame((m) => m.type === 'error' && m.commandId === commandId, `${type}: ${code}`);
  assert.equal(reply.code, code);
  return client.frames.indexOf(reply) + 1;
}

async function w13Phase(rig, client, type, phase) {
  return w13Command(rig, client, type, {}, (m) => m.haunt.phase === phase);
}

async function w13Rig(t, hauntType, options) {
  const rig = await w12Rig(t, hauntType, options);
  t.after(rig.close);
  const scenarioId = W13_SCENARIOS[hauntType];
  assert.equal(rig.switchJson.scenarioId, scenarioId);
  const status = await rig.getStatus();
  assert.equal(status.scenarioId, scenarioId);
  assert.equal(status.hauntType, hauntType);
  assert.deepEqual(status.availableHaunts, AVAILABLE_HAUNTS);
  await Promise.all(rig.clients.map((c, i) => c.waitFrame(
    (m) => m.type === 'snapshot' && m.scenarioId === scenarioId && m.haunt.phase === 'LOBBY' && m.you?.id === rig.ids[i],
    `${hauntType} joined seat survives switch`,
  )));
  return rig;
}

function w13AssertPrivate(value, subject) {
  const serialized = JSON.stringify(value);
  assert.ok(!serialized.includes(JSON.stringify(subject)), `private value leaked: ${subject}`);
}

async function w13SocketStrike(rig, actor, pid, target) {
  // Position the actor without traversing each room. The strike, damage and phase transitions still go through the host.
  rig.place(pid, target.nodeId);
  const hp = target.health;
  await w13Command(rig, actor, 'strike', { targetId: target.id }, (m) => {
    const current = m.haunt.enemies.find((enemy) => enemy.id === target.id);
    return !current || !current.alive || (Number.isFinite(hp) && current.health < hp);
  });
  rig.clock += 1000;
  rig.h.advanceTo(rig.clock);
}

async function w13ClearEnemies(rig, phase) {
  for (let i = 0; i < 60 && rig.h.getPhase() === phase; i += 1) {
    const pid = rig.ids.find((id) => {
      const self = rig.h.getSnapshot(id).you;
      return self.connected && !self.stone && !self.downed;
    });
    assert.ok(pid, 'an able actor is available');
    const enemy = rig.h.getSnapshot(pid).haunt.enemies.find((e) => e.alive);
    if (!enemy) break;
    await w13SocketStrike(rig, rig.clientById.get(pid), pid, enemy);
  }
}

test('Wave 13 a lobby switch replaces the stop generation, including a second switch to the same scenario', async (t) => {
  const rig = await w13Rig(t, 'brute');
  const [host, guest] = rig.clients;
  let revision = host.lastSnapshot().hauntRevision;
  assert.ok(Number.isSafeInteger(revision) && revision > 0);
  for (const type of ['sage', 'sage']) {
    const stopped = await w13Phase(rig, guest, 'allStop', 'STOPPED');
    assert.equal(stopped.hauntRevision, revision);
    assert.equal(stopped.stop.generation, 1);
    await w13Phase(rig, host, 'resume', 'LOBBY');
    const marks = rig.clients.map(w12Mark);
    const result = await fetch(`http://127.0.0.1:${rig.port}/api/unified/switch-haunt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': rig.joins[0].secret },
      body: JSON.stringify({ hauntType: type }),
    });
    assert.equal(result.status, 200);
    rig.h = rig.srv.unified.haunt;
    for (const [i, c] of rig.clients.entries()) {
      const fresh = await w13Wait(c, marks[i], (m) => m.hauntRevision === revision + 1, 'new lobby');
      assert.equal(fresh.scenarioId, W13_SCENARIOS[type]);
      assert.equal(fresh.stop.generation, 0);
      assert.equal(fresh.you.id, rig.ids[i]);
    }
    revision++;
    await w13Error(rig, guest, 'allStop', {}, 'STALE_GENERATION', stopped.stop.generation);
  }
  await w13Phase(rig, host, 'begin', 'PREP');
  await w13Phase(rig, guest, 'allStop', 'STOPPED');
  await w13Phase(rig, host, 'resume', 'PREP');
});

test('Wave 13 guardian socket web holds expire, reject a replaced channel, and complete with a live heartbeat', { timeout: 25000 }, async (t) => {
  const rig = await w13Rig(t, 'guardian');
  const [host, guest] = rig.clients;
  const [, guestId] = rig.ids;
  await w13Error(rig, guest, 'begin', {}, 'NOT_HOST');
  await w13Phase(rig, host, 'begin', 'PREP');
  const round = await w13Phase(rig, host, 'start', 'R1');
  const web = round.haunt.webs.find((w) => w.id === 'web-1');
  assert.equal(web.state, 'intact');
  rig.place(guestId, web.nodeId);

  await w13Error(rig, guest, 'beginCutWeb', { webId: web.id, durationMs: 0 }, 'BAD_COMMAND');
  const observerMark = w12Mark(host);
  const initial = await w13Command(rig, guest, 'beginCutWeb', { webId: web.id }, (m) => m.you.hold?.kind === 'guardian-web');
  const channelId = initial.you.hold.id;
  assert.ok(channelId);
  const observing = await w13Wait(host, observerMark, (m) => m.haunt.webs.some((w) => w.id === web.id && w.reserved), 'reserved web');
  assert.equal(observing.you.hold, null);
  w13AssertPrivate(observing, channelId);
  w13AssertPrivate(await rig.getStatus(), channelId);
  await w13Error(rig, guest, 'finishCutWeb', { channelId }, 'HOLD_TOO_SHORT');

  const expires = w12Mark(guest);
  rig.clock += 1500;
  const expired = await w13Wait(guest, expires, (m) => m.you.hold === null, 'web lease expiry');
  assert.equal(expired.haunt.webs.find((w) => w.id === web.id).state, 'intact');
  const replacement = await w13Command(rig, guest, 'beginCutWeb', { webId: web.id }, (m) => m.you.hold?.kind === 'guardian-web');
  const replacementId = replacement.you.hold.id;
  assert.notEqual(replacementId, channelId);
  await w13Error(rig, guest, 'finishCutWeb', { channelId }, 'STALE_CHANNEL');

  for (let elapsed = 1000; elapsed <= 2000; elapsed += 1000) {
    rig.clock += 1000;
    await w13Command(rig, guest, 'holdAck', { channelId: replacementId }, (m) =>
      m.you.hold?.id === replacementId &&
      m.you.hold.leaseExpiresAt === replacement.you.hold.leaseExpiresAt + elapsed);
  }
  await w13Command(rig, guest, 'finishCutWeb', { channelId: replacementId }, (m) =>
    m.you.hold === null && m.haunt.webs.some((w) => w.id === web.id && w.state === 'cut'));
});

test('Wave 13 flood socket warning reaches the Watchman privately and stays frozen across host reconnect', { timeout: 30000 }, async (t) => {
  const rig = await w13Rig(t, 'flood');
  const [host] = rig.clients;
  const [hostId] = rig.ids;
  await w13Phase(rig, host, 'begin', 'PREP');
  await w13Phase(rig, host, 'start', 'R1');
  await w13Error(rig, host, 'beginSeal', { targetId: 'roof' }, 'BAD_COMMAND');
  await w13Error(rig, host, 'beginSeal', {}, 'WRONG_PHASE');
  await w13ClearEnemies(rig, 'R1');
  assert.equal(rig.h.getPhase(), 'BREATHER_1');
  await w13Phase(rig, host, 'skipBreather', 'R2');

  // Finish wave one to schedule the rehearsal. Stop advancing at the first warning edge.
  for (let i = 0; i < 10 && rig.h.getSnapshot(hostId).haunt.wave.index === 1; i += 1) {
    const target = rig.h.getSnapshot(hostId).haunt.enemies.find((e) => e.alive);
    assert.ok(target);
    await w13SocketStrike(rig, host, hostId, target);
  }
  assert.equal(rig.h.getSnapshot(hostId).haunt.wave.index, 2);
  const publicRoster = rig.h.getSnapshot(hostId).players;
  const watchmanId = publicRoster.find((p) => p.role === 'watchman').id;
  const watchman = rig.clientById.get(watchmanId);
  const observer = rig.clients.find((c) => c !== host && c !== watchman);
  const watchMark = w12Mark(watchman);
  const observerMark = w12Mark(observer);
  for (let i = 0; i < 15 && !rig.h.getSnapshot(watchmanId).you.warning.rise; i += 1) {
    rig.clock += 500;
    rig.h.advanceTo(rig.clock);
  }
  const privateFrame = await w13Wait(watchman, watchMark, (m) => Boolean(m.you.warning?.rise), 'Watchman warning');
  const warning = privateFrame.you.warning.rise;
  assert.equal(warning.shared, false);
  assert.ok(warning.remainingMs > 0);
  assert.ok(warning.text.length > 0);
  const publicFrame = await w13Wait(observer, observerMark, (m) => m.at === privateFrame.at, 'same warning tick');
  assert.equal(publicFrame.you.warning.rise, null);
  w13AssertPrivate(publicFrame, warning.text);
  w13AssertPrivate(await rig.getStatus(), warning.text);

  const pauseMark = w12Mark(observer);
  await host.close();
  const paused = await w13Wait(observer, pauseMark, (m) => m.haunt.hostPaused, 'host disconnect pause');
  rig.clock += 7000;
  assert.equal((await rig.getStatus()).hostPaused, true);
  const back = new SocketIoTestClient(rig.port, 'w13-flood-host-return');
  t.after(() => back.close());
  await back.connect();
  const resumeMark = w12Mark(observer);
  const resumedWatchman = watchman === host ? back : watchman;
  const resumedWatchMark = w12Mark(resumedWatchman);
  back.sendFrame({ type: 'rejoin', playerId: hostId, secret: rig.joins[0].secret });
  const joined = await back.waitFrame((m) => m.type === 'joined' && m.rejoined, 'original host rejoin');
  assert.equal(joined.playerId, hostId);
  const resumed = await w13Wait(observer, resumeMark, (m) => !m.haunt.hostPaused && m.haunt.phase === 'R2', 'host resumed');
  assert.equal(resumed.at, paused.at, 'host loss preserves the virtual clock');
  const resumedWarning = await w13Wait(resumedWatchman, resumedWatchMark,
    (m) => !m.haunt.hostPaused && Boolean(m.you.warning?.rise), 'warning after thaw');
  assert.deepEqual(resumedWarning.you.warning.rise, warning);

  rig.clientById.set(hostId, back);
  await w13ClearEnemies(rig, 'R2');
  if (rig.h.getPhase() === 'R2') {
    const mark = w12Mark(back);
    rig.clock += warning.remainingMs;
    await w13Wait(back, mark, (m) => m.haunt.phase === 'BREATHER_2', 'rehearsal resolves');
  }
  const finale = await w13Phase(rig, back, 'skipBreather', 'R3');
  for (const pid of rig.ids) rig.place(pid, finale.haunt.flood.highRoom);
  await w13Error(rig, back, 'beginSeal', {}, 'SEAL_NOT_OPEN');
  const riseMark = w12Mark(back);
  rig.clock += 19000;
  await w13Wait(back, riseMark, (m) => m.haunt.flood.sealOpen, 'first rise opens the seal');
  const sealing = await w13Command(rig, back, 'beginSeal', {}, (m) => m.you.hold?.kind === 'flood-seal');
  const channelId = sealing.you.hold.id;
  await w13Error(rig, back, 'finishSeal', { channelId }, 'HOLD_TOO_SHORT');
  for (const elapsed of [1000, 2000]) {
    rig.clock += 1000;
    await w13Command(rig, back, 'holdAck', { channelId }, (m) => m.you.hold?.id === channelId &&
      m.you.hold.leaseExpiresAt === sealing.you.hold.leaseExpiresAt + elapsed);
  }
  const complete = await w13Command(rig, back, 'finishSeal', { channelId }, (m) => m.haunt.phase === 'COMPLETE');
  assert.equal(complete.haunt.outcome, 'FLOOD_HIGH_ROOM_SEALED');
});

test('Wave 13 brute socket boards and stale repair messages across stop and resume', { timeout: 25000 }, async (t) => {
  const rig = await w13Rig(t, 'brute');
  const [host, guest] = rig.clients;
  const [hostId, guestId] = rig.ids;
  await w13Phase(rig, host, 'begin', 'PREP');
  const round = await w13Phase(rig, host, 'start', 'R1');
  const target = round.haunt.enemies.find((e) => e.alive);
  assert.ok(target);
  await w13Error(rig, host, 'strike', { targetId: target.id, damage: 200 }, 'BAD_COMMAND');
  await w13SocketStrike(rig, host, hostId, target);
  await w13ClearEnemies(rig, 'R1');
  assert.equal(rig.h.getPhase(), 'BREATHER_1');
  await w13Phase(rig, host, 'skipBreather', 'R2');
  for (let i = 0; i < 10 && !rig.h.getSnapshot(hostId).haunt.brute.present; i += 1) {
    const enemy = rig.h.getSnapshot(hostId).haunt.enemies.find((e) => e.alive);
    assert.ok(enemy);
    await w13SocketStrike(rig, host, hostId, enemy);
  }
  assert.equal(rig.h.getSnapshot(hostId).haunt.brute.present, true);
  const boardDamage = w12Mark(guest);
  rig.clock += 6000;
  await w13Wait(guest, boardDamage, (m) => m.haunt.barricade.hp < m.haunt.barricade.maxHp, 'brute damages the barricade');
  rig.place(guestId, 'spine');
  const repairMark = w12Mark(host);
  const repair = await w13Command(rig, guest, 'beginBoard', {}, (m) => m.you.hold?.kind === 'board');
  const oldChannel = repair.you.hold.id;
  const watching = await w13Wait(host, repairMark, (m) => m.haunt.barricade.repair?.boarderId === guestId, 'public boarder role');
  w13AssertPrivate(watching, oldChannel);
  w13AssertPrivate(await rig.getStatus(), oldChannel);

  const generation = rig.h.getStopGeneration();
  const stopped = await w13Phase(rig, guest, 'allStop', 'STOPPED');
  assert.equal(stopped.stopGeneration, generation + 1);
  await w13Error(rig, guest, 'resume', {}, 'NOT_HOST');
  assert.equal(stopped.you.hold, null);
  const resumed = await w13Phase(rig, host, 'resume', 'R2');
  assert.equal(resumed.stopGeneration, stopped.stopGeneration);
  const nextRepair = await w13Command(rig, guest, 'beginBoard', {}, (m) => m.you.hold?.kind === 'board');
  assert.notEqual(nextRepair.you.hold.id, oldChannel);
  await w13Error(rig, guest, 'finishBoard', { channelId: oldChannel }, 'STALE_GENERATION', generation);
  await w13Error(rig, guest, 'finishBoard', { channelId: oldChannel }, 'STALE_CHANNEL');
  const shortMark = await w13Error(rig, guest, 'finishBoard', { channelId: nextRepair.you.hold.id }, 'HOLD_TOO_SHORT');
  const stillRepairing = await w13Wait(guest, shortMark, (m) => m.haunt.phase === 'R2', 'current board hold survives');
  assert.equal(stillRepairing.you.hold.id, nextRepair.you.hold.id);
  assert.equal(Object.hasOwn(resumed.players.find((p) => p.id === hostId), 'hp'), false);
});

test('Wave 13 sage socket fragments bind to a practice attempt', { timeout: 30000 }, async (t) => {
  const rig = await w13Rig(t, 'sage');
  const [host, guest] = rig.clients;
  const [hostId, guestId] = rig.ids;
  await w13Phase(rig, host, 'begin', 'PREP');
  await w13Phase(rig, host, 'start', 'R1');
  await w13ClearEnemies(rig, 'R1');
  assert.equal(rig.h.getPhase(), 'BREATHER_1');
  const round = await w13Phase(rig, host, 'skipBreather', 'R2');
  const { attemptId, nodes } = round.haunt.name;
  assert.ok(attemptId);
  rig.place(guestId, nodes[0]);
  rig.place(hostId, 'mouth');

  const observerMark = w12Mark(host);
  const guestMark = w12Mark(guest);
  const fragmentFrame = await w13Wait(guest, guestMark, (m) => m.you.fragment?.index === 1, 'local fragment before speaking');
  const text = fragmentFrame.you.fragment.text;
  assert.ok(text);
  const observer = await w13Wait(host, observerMark, (m) => m.haunt.name?.attemptId === attemptId, 'other phone before speaking');
  assert.equal(observer.you.fragment, null);
  w13AssertPrivate(observer, text);
  w13AssertPrivate(await rig.getStatus(), text);

  await w13Error(rig, guest, 'speakFragment', { fragmentIndex: 1 }, 'BAD_COMMAND');
  await w13Error(rig, guest, 'speakFragment', { fragmentIndex: 4, attemptId }, 'BAD_COMMAND');
  const revealMark = w12Mark(host);
  await w13Command(rig, guest, 'speakFragment', { fragmentIndex: 1, attemptId }, (m) => m.haunt.name?.progress === 1);
  const revealed = await w13Wait(host, revealMark, (m) => m.haunt.name?.progress === 1, 'spoken fragment is now public');
  assert.equal(revealed.haunt.name.revealed[0], text);

  const abandonMark = w12Mark(guest);
  rig.clock += 15000;
  const reset = await w13Wait(guest, abandonMark, (m) => m.haunt.name?.attemptId !== attemptId && m.haunt.name?.progress === 0, 'expired name attempt');
  const staleMark = await w13Error(rig, guest, 'speakFragment', { fragmentIndex: 1, attemptId }, 'STALE_ATTEMPT');
  const after = await w13Wait(guest, staleMark, (m) => m.haunt.phase === 'R2', 'state after stale fragment');
  assert.equal(after.haunt.name.attemptId, reset.haunt.name.attemptId);
  assert.equal(after.haunt.name.progress, 0);
  assert.equal(after.haunt.name.namerId, null);
  await w13Command(rig, guest, 'speakFragment', { fragmentIndex: 1, attemptId: reset.haunt.name.attemptId },
    (m) => m.haunt.name?.progress === 1 && m.haunt.name.namerId === guestId);
});

test('Wave 13 sage rejects client-supplied motion and observes stillness from trusted poses', { timeout: 15000 }, async (t) => {
  const rig = await w13Rig(t, 'sage');
  const [host, guest] = rig.clients;
  const [, guestId] = rig.ids;
  await w13Phase(rig, host, 'begin', 'PREP');
  const guestMark = w12Mark(guest);
  await w13Phase(rig, host, 'start', 'R1');
  const round = await w13Wait(guest, guestMark, (m) => m.haunt.phase === 'R1', 'guest R1');
  await w13Error(rig, guest, 'reportMotion', { isStill: true, steadyMs: 5000 }, 'BAD_COMMAND');

  const pkg = rig.srv.unified.getRoomPackage();
  const anchor = pkg.nodeBindings.find((n) => n.nodeId === round.you.nodeId);
  assert.ok(anchor);
  const pose = (dx = 0) => guest.emit('poseUpdate', {
    frameId: pkg.frameId,
    position: [anchor.position[0] + dx, 1.6, anchor.position[2]],
    trackingState: 'tracking',
    timestampMs: rig.clock,
  });

  const beforeMotion = w12Checkpoint(rig.h).players.find((p) => p.id === guestId);
  for (let i = 0; i < 3; i += 1) {
    rig.clock += 400;
    const poseAt = rig.clock;
    pose();
    await guest.waitEvent('partyPoses', (event) => event.poses.some((p) => p.playerId === guestId && p.timestampMs === poseAt));
  }
  const afterMotion = w12Checkpoint(rig.h).players.find((p) => p.id === guestId);
  assert.ok(Number.isFinite(afterMotion.stillSince));
  assert.ok(afterMotion.lastPoseAt > (beforeMotion.lastPoseAt ?? -1));
  rig.clock += 400;
  const movementAt = rig.clock;
  pose(0.3);
  await guest.waitEvent('partyPoses', (event) => event.poses.some((p) => p.playerId === guestId && p.timestampMs === movementAt));
  const moved = w12Checkpoint(rig.h).players.find((p) => p.id === guestId);
  assert.equal(moved.stillSince, null, 'observed motion resets stillness');
  assert.ok(moved.lastPoseAt > afterMotion.lastPoseAt);
});

test('Wave 13 flood socket PREP seat expiry rebuilds the lobby and lets the host begin again', { timeout: 15000 }, async (t) => {
  const rig = await w13Rig(t, 'flood', { names: ['Host', 'Guest'], rejoinTtlMs: 1000 });
  const [host, guest] = rig.clients;
  const [, guestId] = rig.ids;
  const commandId = 'w13-reuse-begin-after-prep-reset';
  const begin = () => {
    const mark = w12Mark(host);
    host.sendFrame({ type: 'begin', commandId, stopGeneration: rig.h.getStopGeneration() });
    return w13Wait(host, mark, (m) => m.haunt.phase === 'PREP', 'begin after replay reset');
  };
  await begin();
  const disconnect = w12Mark(host);
  await guest.close();
  await w13Wait(host, disconnect, (m) => m.players.some((p) => p.id === guestId && !p.connected), 'reserved seat disconnected');
  const expiry = w12Mark(host);
  rig.clock += 1001;
  await w13Wait(host, expiry, (m) => m.haunt.phase === 'LOBBY' && !m.players.some((p) => p.id === guestId), 'PREP restart after seat expiry');
  await begin();
  const restarted = await w13Phase(rig, host, 'start', 'R1');
  assert.equal(restarted.haunt.soloHard, true);
});
