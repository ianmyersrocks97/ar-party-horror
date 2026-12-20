// Synthetic reconstruction only. No real captures, localizer process, or LAN interface.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';
import { Server } from 'socket.io';

const appRoot = fileURLToPath(new URL('../../', import.meta.url));
// Deliberately distinct from the default sandbox's all-'a' frame.
const frameId = '3f'.repeat(32);
const otherFrame = 'b4'.repeat(32);
let scratch, db, rooms, store, registerDesktopRoutes, registerUnifiedHaunt;

before(async () => {
  // The desktop database singleton opens ./data at import time.
  scratch = mkdtempSync(join(tmpdir(), 'haunt-pairing-'));
  const cwd = process.cwd();
  try {
    process.chdir(scratch);
    const isolated = await import('../dist/database.js');
    assert.equal(isolated.getDatabasePath(), join(process.cwd(), 'data', 'ar-party-horror.db'));
    db = isolated;
  } finally {
    process.chdir(cwd);
  }
  rooms = await import('../dist/rooms.js');
  const { CaptureStore } = await import('../dist/capture-store.js');
  ({ registerDesktopRoutes } = await import('../dist/desktop-routes.js'));
  ({ registerUnifiedHaunt } = await import('../dist/unified-haunt.js'));
  store = new CaptureStore({ databasePath: db.getDatabasePath(), mediaDirectory: join(scratch, 'media') });
});

after(() => {
  store?.close();
  db?.closeDatabase();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

function finishMap(setId, frame, rebuild = false) {
  const { jobId } = store.createJob(setId, { rebuild });
  const output = join(scratch, jobId);
  mkdirSync(join(output, 'room'), { recursive: true });
  writeFileSync(join(output, 'scene.glb'), 'glTF synthetic');
  writeFileSync(join(output, 'room', 'scene-index.json'), JSON.stringify({ frameId: frame }));
  const index = join(output, 'localization-index.npz');
  writeFileSync(index, 'synthetic index');
  assert.ok(store.markJobRunning(jobId));
  assert.ok(store.finishJob(jobId, {
    backend: 'mapanything-apache', frameCount: 4, clipCount: 1, vertexCount: 12, faceCount: 4, warnings: [],
  }, output));
  return { jobId, setId, frameId: frame, index };
}

async function captureMap(partyId, frame = frameId) {
  const { setId, uploadToken } = store.createSet(partyId);
  await store.addClip(setId, {
    filename: 'fixture.mp4', contentType: 'video/mp4', stream: Readable.from([Buffer.from('synthetic clip')]),
  });
  return { ...finishMap(setId, frame), uploadToken };
}

async function desktop(t, frame = frameId) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const server = createServer(app);
  const io = new Server(server, { serveClient: false });
  const pc = rooms.createDesktopParty('Synthetic PC');
  assert.ok(pc.ok);
  const token = pc.controllerToken;
  let origin, unified;
  t.after(async () => {
    unified?.close();
    await new Promise((resolve) => io.close(resolve));
  });
  const runner = {
    getJobOutputDirectory: (id) => store.getJobOutputDirectory(id),
    getScenePath(id) {
      const output = store.getJobOutputDirectory(id);
      return output && join(output, 'scene.glb');
    },
  };
  registerDesktopRoutes(app, io, store, () => origin, runner, appRoot, undefined,
    () => ({ phase: unified.haunt.getPhase(), roomPackage: unified.getRoomPackage() }));
  unified = registerUnifiedHaunt(app, io, {
    appRoot, hauntType: 'guardian', seed: 42, matchNonce: 7, now: () => 1_000_000,
    authorizeEditor: (req) => {
      const auth = req.headers.authorization;
      return auth?.startsWith('Bearer ') && rooms.getAllParties().some((party) =>
        party.hostKind === 'desktop' && rooms.authenticateDesktopController(party.id, auth.slice(7)) === party.hostId);
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  // The QR must use the configured origin, even when the PC reached a different loopback name.
  const local = 'http://127.0.0.1:' + server.address().port;
  origin = 'http://localhost:' + server.address().port;

  async function api(path, status, { bearer, body, method = body === undefined ? 'GET' : 'POST', headers } = {}) {
    const response = await fetch(local + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { ...(bearer && { Authorization: 'Bearer ' + bearer }), 'Content-Type': 'application/json', ...headers },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const actual = response.status;
    assert.equal(actual, status, `${method} ${path} returned ${actual}, expected ${status}`);
    const data = await response.json();
    if (path.endsWith('/phone-pairing') || path.endsWith('/tracking/sessions')) {
      assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    }
    return { data, etag: response.headers.get('etag') };
  }

  const map = await captureMap(pc.partyId, frame);
  const pairing = `/api/map-jobs/${map.jobId}/phone-pairing`;
  const capture = '/api/captures/' + map.setId;
  const tracking = `${capture}/map-jobs/${map.jobId}/tracking`;
  const roomId = unified.getRoomPackage().roomId;
  const packagePath = `/api/rooms/${roomId}/package`;
  const status = async () => (await api(pairing, 200, { bearer: token })).data;
  const issue = async (body, expected = 201) => (await api(pairing, expected, { bearer: token, body })).data;
  const register = async (bearer, expected = 201) =>
    (await api(tracking + '/sessions', expected, { bearer, body: { name: 'Test phone' } })).data;
  async function install({ frameId, setId, jobId } = map, {
    bearer = token, reconstructionBackend = 'mapanything-apache',
    relocalizationMethod = 'xfeat-lightglue-pnp', readiness = 'pc_verified',
  } = {}) {
    const { data: current, etag } = await api(packagePath, 200);
    const mapRevision = current.mapRevision + 1;
    await api(packagePath, 200, {
      method: 'PUT', bearer, headers: { 'If-Match': etag },
      body: {
        ...current, setId, jobId, frameId, mapRevision, reconstructionBackend,
        tracking: { ...current.tracking, relocalizationMethod, readiness },
      },
    });
    return { frameId, mapRevision };
  }
  return { ...map, pc, token, origin, unified, roomId, pairing, capture, tracking, packagePath,
    api, status, issue, install, register };
}

function readCapability(issued, room) {
  assert.equal(issued.roomId, room.roomId);
  assert.equal(issued.setId, room.setId);
  assert.equal(issued.jobId, room.jobId);
  assert.equal(issued.frameId, room.frameId);
  assert.equal(issued.mapRevision, room.unified.getRoomPackage().mapRevision);
  const link = new URL(issued.pairingUrl);
  assert.equal(link.origin, room.origin);
  assert.ok(link.pathname === '/' && !link.search && !link.username && !link.password);
  assert.ok(link.hash.startsWith('#haunt-pair?'));
  const params = new URLSearchParams(link.hash.slice('#haunt-pair?'.length));
  assert.deepEqual([...params.keys()].sort(), ['capability', 'jobId', 'setId']);
  assert.equal(params.get('setId'), room.setId);
  assert.equal(params.get('jobId'), room.jobId);
  const capability = params.get('capability');
  assert.ok(capability && capability !== room.token && capability !== room.uploadToken);
  // The Unity parser (P3JoinFallbackController.TryParsePrivatePairing) accepts only these shapes.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (const id of [room.setId, room.jobId]) assert.match(id, /^[A-Za-z0-9._:-]{1,128}$/);
  assert.match(capability, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(alphabet.indexOf(capability.at(-1)) % 4, 0, 'a 32-byte ticket has zero padding bits');
  assert.equal(link.href, room.origin + '/#haunt-pair?' + params, 'no extra fields, no encoded authority');
  const prefix = 'data:image/png;base64,';
  assert.ok(issued.qrDataUrl.startsWith(prefix));
  const png = Buffer.from(issued.qrDataUrl.slice(prefix.length), 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return capability;
}

function assertNoCredentials(value, credentials) {
  const serialized = JSON.stringify(value);
  for (const secret of credentials) {
    assert.ok(secret && !serialized.includes(secret), 'a private credential escaped its intended response');
  }
}

// Only the offline phone contract opts in. This QR belongs to the disposable
// loopback server. Keep the expected credential out of the fixture as plaintext.
function recordPhoneQr(room, issued, capability) {
  const path = process.env.HAUNT_TEST_PAIRING_FILE;
  if (!path) return;
  const digest = (text) => createHash('sha256').update(text, 'utf8').digest('base64');
  writeFileSync(path, JSON.stringify({
    origin: room.origin, setId: room.setId, jobId: room.jobId,
    png: issued.qrDataUrl.slice('data:image/png;base64,'.length),
    urlDigest: digest(issued.pairingUrl), capabilityDigest: digest(capability),
  }), { flag: 'wx', mode: 0o600 });
}

test('only the owning PC can issue a private tracking QR for a matching installed map', async (t) => {
  const logs = ['log', 'info', 'warn', 'error', 'debug'].map((name) => t.mock.method(console, name, () => {}));
  const room = await desktop(t);
  const { pairing, api, status, token, uploadToken, tracking, capture, unified } = room;
  const other = rooms.createDesktopParty('Other PC');
  const expected = await room.install();
  for (const bearer of [undefined, uploadToken, other.controllerToken]) {
    await api(pairing, 401, { bearer });
    await api(pairing, 401, { bearer, body: expected });
  }
  await api(pairing, 403, { bearer: token, body: expected, headers: { Origin: 'https://unrelated.invalid' } });
  await room.issue({ ...expected, frameId: otherFrame }, 409);
  await room.issue({ ...expected, mapRevision: expected.mapRevision - 1 }, 409);

  const ready = await status();
  assert.equal(ready.ready, true);
  assert.equal(ready.phase, 'LOBBY');
  assert.equal(ready.activeFrameId, frameId);
  assert.equal(ready.frameId, frameId);
  assert.equal(ready.mapRevision, expected.mapRevision);
  assert.equal(ready.setId, room.setId);
  assert.equal(ready.jobId, room.jobId);
  assert.equal(ready.roomId, room.roomId);
  assert.equal(ready.localizationAvailable, true);
  const issued = await room.issue(expected);
  assertNoCredentials(issued, [token, uploadToken]);
  const capability = readCapability(issued, room);

  const session = await room.register(capability);
  assertNoCredentials(session, [token, uploadToken, capability]);
  assert.equal(session.frameId, frameId);
  assert.equal(session.localizationAvailable, true);
  assert.ok(session.trackerId && session.token && session.token !== capability);
  const posePath = tracking + '/' + session.trackerId + '/pose';
  const pose = { frameId, sequence: 1, sampledAtMs: session.serverTimeMs, trackingState: 'tracking', arPosition: [0, 0, 0] };
  await api(posePath, 401, { bearer: capability, body: pose });
  await api(posePath, 200, { bearer: session.token, body: pose });

  // A registration capability must never be treated as the upload or PC bearer.
  for (const path of [capture, tracking, pairing, '/api/unified/status', '/api/desktop/parties/' + room.pc.partyId]) {
    await api(path, 401, { bearer: capability });
  }
  await api(capture + '/clips', 401, {
    bearer: capability, body: Buffer.from('extra clip'),
    headers: { 'Content-Type': 'video/mp4', 'X-Filename': 'extra.mp4' },
  });
  await api(tracking + '/triggers', 401, {
    method: 'PUT', bearer: capability, body: { version: 1, revision: 0, frameId, triggers: [] },
  });
  await api(tracking + '/all-stop', 401, { bearer: capability, body: {} });
  await api(room.packagePath, 401, { method: 'PUT', bearer: capability, body: unified.getRoomPackage() });
  await api(pairing, 401, { bearer: capability, body: expected });
  assert.equal(store.getSet(room.setId).clipCount, 1);
  // Existing capture authorization still works independently of the new phone credential.
  const dashboard = (await api(tracking, 200, { bearer: uploadToken })).data;
  assert.equal(dashboard.revision, 0);
  const publicState = (await api('/api/unified/status', 200, { bearer: token })).data;
  const credentials = [token, uploadToken, capability, issued.qrDataUrl, session.token];
  assertNoCredentials([ready, await status(), dashboard, publicState, unified.haunt.getLog(),
    db.getAuditLog(room.pc.partyId), logs.flatMap((log) => log.mock.calls.map((call) => call.arguments))], credentials);
  recordPhoneQr(room, issued, capability);
});

test('a matching frame digest alone cannot turn a simulated sandbox into a phone map', async (t) => {
  const room = await desktop(t, 'a'.repeat(64));
  const initial = await room.status();
  assert.equal(initial.frameId, initial.activeFrameId);
  assert.equal(initial.ready, false);
  assert.equal(initial.canInstall, true);
  await room.issue({ frameId: initial.frameId, mapRevision: initial.mapRevision }, 409);

  // Each simulation marker independently disqualifies the active package.
  for (const simulation of [
    { reconstructionBackend: 'sandbox-synthetic' }, { relocalizationMethod: 'simulated' }, { readiness: 'simulated' },
  ]) {
    const candidate = await room.install(room, simulation);
    assert.equal((await room.status()).ready, false);
    await room.issue(candidate, 409);
  }
  const expected = await room.install();
  assert.equal((await room.status()).ready, true);
  const capability = readCapability(await room.issue(expected), room);
  assert.equal((await room.register(capability)).frameId, initial.frameId);
  await room.install(room, { readiness: 'simulated' });
  await room.register(capability, 401);
});

test('an absent index or a different live frame blocks pairing and stale phone registration', async (t) => {
  const room = await desktop(t);
  const initial = await room.status();
  assert.notEqual(initial.activeFrameId, frameId);
  assert.equal(initial.ready, false);
  assert.equal(initial.canInstall, true);
  assert.equal(initial.activeFrameId, room.unified.getRoomPackage().frameId);
  assert.ok(initial.reason);
  const expected = await room.install();
  const capability = readCapability(await room.issue(expected), room);

  rmSync(room.index);
  const missing = await room.status();
  assert.equal(missing.localizationAvailable, false);
  assert.equal(missing.ready, false);
  assert.equal(missing.canInstall, false);
  assert.ok(missing.reason);
  await room.issue(expected, 409);
  await room.register(capability, 409);

  writeFileSync(room.index, 'restored synthetic index');
  assert.equal((await room.status()).ready, true);
  await room.install({ ...room, frameId: otherFrame });
  const replaced = await room.status();
  assert.equal(replaced.activeFrameId, otherFrame);
  assert.equal(replaced.frameId, frameId);
  assert.equal(replaced.ready, false);
  assert.equal(replaced.canInstall, true);
  await room.issue(expected, 409);
  await room.register(capability, 401);
});

test('a room replacement during QR rendering discards the pending phone credential', async (t) => {
  const room = await desktop(t);
  const expected = await room.install();
  const render = QRCode.toDataURL;
  let pending;
  // Change the package inside the asynchronous render, without relying on a timer.
  t.mock.method(QRCode, 'toDataURL', async (link, options) => {
    pending = new URLSearchParams(new URL(link).hash.slice('#haunt-pair?'.length)).get('capability');
    await room.install({ ...room, frameId: otherFrame });
    return render(link, options);
  });
  const denied = await room.issue(expected, 409);
  assert.ok(pending);
  assert.ok(!denied.pairingUrl && !denied.qrDataUrl);
  assertNoCredentials(denied, [pending]);
  assert.equal(room.unified.getRoomPackage().frameId, otherFrame);
  // Even restoring the original frame cannot make the unissued code valid.
  await room.install();
  await room.register(pending, 401);
});

test('a newer completed job supersedes the old link even when the frame digest is unchanged', async (t) => {
  const room = await desktop(t);
  const expected = await room.install();
  const capability = readCapability(await room.issue(expected), room);
  const next = finishMap(room.setId, frameId, true);
  assert.notEqual(next.jobId, room.jobId);
  await room.api(room.pairing, 409, { bearer: room.token });
  await room.issue(expected, 409);
  await room.register(capability, 401);
  await room.install(next);
  await room.api(`${room.capture}/map-jobs/${next.jobId}/tracking/sessions`, 401,
    { bearer: capability, body: { name: 'Old phone' } });
});

test('a different party installing the same frame cannot inherit a previous pairing', async (t) => {
  const room = await desktop(t);
  const expected = await room.install();
  const capability = readCapability(await room.issue(expected), room);
  const other = rooms.createDesktopParty('Replacement PC');
  const replacement = await captureMap(other.partyId);
  await room.install(replacement, { bearer: other.controllerToken });
  const old = await room.status();
  assert.equal(old.activeFrameId, frameId);
  assert.equal(old.ready, false);
  await room.register(capability, 401);
  await room.api(`/api/captures/${replacement.setId}/map-jobs/${replacement.jobId}/tracking/sessions`, 401,
    { bearer: capability, body: { name: 'Old phone' } });
});

test('lobby issuance stops during play but the paired phone can resume until the party ends', async (t) => {
  const room = await desktop(t);
  const expected = await room.install();
  const capability = readCapability(await room.issue(expected), room);
  const original = await room.register(capability);
  // A same-frame revision invalidates stale issuance requests, but an existing
  // phone can still relocalize against the unchanged reconstruction.
  const updated = await room.install();
  await room.issue(expected, 409);
  const { haunt } = room.unified;
  assert.ok(haunt.addPlayer({ id: 'hero', name: 'Hero' }).ok);
  for (const [type, phase] of [['begin', 'PREP'], ['start', 'R1']]) {
    assert.ok(haunt.dispatch('hero', { type, commandId: type, stopGeneration: haunt.getStopGeneration() }, 1_000_000).ok);
    const state = await room.status();
    assert.equal(state.phase, phase);
    assert.equal(state.ready, false);
    assert.equal(state.canInstall, false);
    assert.ok(state.reason);
    await room.issue(updated, 409);
  }
  const resumed = await room.register(capability);
  assert.notEqual(resumed.trackerId, original.trackerId);
  assert.equal(resumed.frameId, original.frameId);
  rooms.setPartyPhase(room.pc.partyId, 'ended');
  await room.register(capability, 409);
});

test('a replaced map cannot revive its old link when the original frame is installed again', async (t) => {
  const room = await desktop(t);
  const expected = await room.install();
  const capability = readCapability(await room.issue(expected), room);
  // Replacement is permanent: no phone ever touched the link while the other map was live.
  await room.install({ ...room, frameId: otherFrame });
  await room.install();
  assert.equal((await room.status()).ready, true);
  await room.register(capability, 401);
  // A freshly issued link for the same map still works.
  const fresh = readCapability(await room.issue(await room.install()), room);
  assert.equal((await room.register(fresh)).frameId, frameId);
});

test('a phone session token and a pairing link can track but never upload, edit or pair others', async (t) => {
  const room = await desktop(t);
  const capability = readCapability(await room.issue(await room.install()), room);
  const session = await room.register(capability);
  const { api, capture, tracking, pairing, packagePath, unified } = room;
  const frame = { frameId, mapRevision: unified.getRoomPackage().mapRevision };
  for (const bearer of [capability, session.token]) {
    await api(capture + '/clips', 401, {
      bearer, body: Buffer.from('extra clip'), headers: { 'Content-Type': 'video/mp4', 'X-Filename': 'extra.mp4' },
    });
    await api(tracking + '/triggers', 401, { method: 'PUT', bearer, body: { version: 1, revision: 0, frameId, triggers: [] } });
    await api(tracking + '/all-stop', 401, { bearer, body: {} });
    await api(packagePath, 401, { method: 'PUT', bearer, body: unified.getRoomPackage() });
    await api(pairing, 401, { bearer, body: frame });
    await api(pairing, 401, { bearer });
  }
  assert.equal(store.getSet(room.setId).clipCount, 1);
  assert.equal(unified.getRoomPackage().frameId, frameId);
  // The tracking session token is not a registration capability.
  await api(tracking + '/sessions', 401, { bearer: session.token, body: { name: 'Second phone' } });
});

test('the private link and QR reach neither player pages nor public room state', async (t) => {
  const room = await desktop(t);
  const issued = await room.issue(await room.install());
  const capability = readCapability(issued, room);
  const { views } = { views: await import('../dist/views.js') };
  const party = rooms.getParty(room.pc.partyId);
  const secrets = [issued.pairingUrl, capability, issued.qrDataUrl.slice(40, 120), room.token, room.uploadToken];
  const pages = [];
  for (const path of ['/player/' + room.pc.partyId, '/capture/' + room.setId, '/api/unified/status']) {
    const res = await fetch(room.origin.replace('localhost', '127.0.0.1') + path, { headers: { Authorization: 'Bearer ' + room.token } });
    pages.push(await res.text());
  }
  assertNoCredentials([pages, views.createRoomStateSnapshot(party), room.unified.haunt.getLog(),
    room.unified.getRoomPackage(), rooms.getAllParties().map((p) => views.createRoomStateSnapshot(p))],
  secrets);
});

test('an uncalibrated package never reports ready or mints a link', async (t) => {
  const room = await desktop(t);
  for (const options of [{ readiness: 'unqualified' }, { relocalizationMethod: null }]) {
    const { mapRevision } = await room.install(room, options);
    assert.equal((await room.status()).ready, false, JSON.stringify(options));
    await room.issue({ frameId, mapRevision }, 409);
  }
  await room.install();
  assert.equal((await room.status()).ready, true);
});

test('revoking links or swapping the map ends the phone sessions made from them', async (t) => {
  const room = await desktop(t);
  const { api, tracking, pairing, token } = room;
  const pose = (s, sequence) => ({ frameId, sequence, sampledAtMs: s.serverTimeMs, trackingState: 'tracking', arPosition: [0, 0, 0] });
  const posePath = s => tracking + '/' + s.trackerId + '/pose';
  const capability = readCapability(await room.issue(await room.install()), room);
  const session = await room.register(capability);
  await api(posePath(session), 200, { bearer: session.token, body: pose(session, 1) });
  // Neither the link nor the session token can revoke; only the owning PC can.
  await api(pairing, 401, { method: 'DELETE', bearer: capability });
  await api(pairing, 401, { method: 'DELETE', bearer: session.token });
  assert.equal((await api(pairing, 200, { method: 'DELETE', bearer: token })).data.revoked, 1);
  await api(posePath(session), 401, { bearer: session.token, body: pose(session, 2) });
  await room.register(capability, 401);
  // A map swap ends a live session too, not only the link.
  const fresh = readCapability(await room.issue(await room.install()), room);
  const second = await room.register(fresh);
  await api(posePath(second), 200, { bearer: second.token, body: pose(second, 1) });
  await room.install({ ...room, frameId: otherFrame });
  await api(posePath(second), 401, { bearer: second.token, body: pose(second, 2) });
});
