import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import express from 'express';
import WebSocket from 'ws';
import { Server as IoServer } from 'socket.io';
import { mountUnifiedPanel } from '../src/unified-panel.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const panelPath = join(repoRoot, 'host', 'src', 'unified-panel.mjs');

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.textContent = '';
    this.className = '';
    this.dataset = {};
    this.attributes = {};
    this.style = { cssText: '' };
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.type = '';
    this.autocomplete = '';
    this.onclick = null;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  appendChild(c) { this.children.push(c); return c; }
  replaceChildren(...kids) { this.children = [...kids]; }
  allDescendants() {
    const out = [];
    for (const c of this.children) {
      out.push(c, ...c.allDescendants());
    }
    return out;
  }
  findByDataset(key) {
    return this.allDescendants().find((el) => Object.prototype.hasOwnProperty.call(el.dataset, key)) || null;
  }
  allText() {
    return [this.textContent, ...this.children.map((c) => c.allText())].filter(Boolean).join(' ');
  }
}

function createFakeDoc() {
  return {
    hidden: false,
    createElement(tag) { return new FakeElement(tag); },
  };
}

function fakeRes(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: {
      get(k) {
        const lower = k.toLowerCase();
        for (const [hk, hv] of Object.entries(headers)) {
          if (hk.toLowerCase() === lower) return hv;
        }
        return null;
      },
    },
    async json() { return body; },
  };
}

// Minimal engine.io/socket.io websocket client (same wire shape as unified-lan-server.test.mjs).
class Client {
  constructor(port) { this.url = `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`; this.frames = []; this.waiters = []; }
  connect() {
    return new Promise((res, rej) => {
      const ws = (this.ws = new WebSocket(this.url));
      ws.once('error', rej);
      ws.on('message', (d) => {
        for (const p of d.toString().split('\x1e')) {
          if (p.startsWith('0')) ws.send('40');
          else if (p === '2') ws.send('3');
          else if (p.startsWith('40')) res();
          else if (p.startsWith('42')) {
            const [name, payload] = JSON.parse(p.slice(2));
            if (name === 'frame') { this.frames.push(JSON.parse(payload)); this.waiters = this.waiters.filter((w) => !w()); }
          }
        }
      });
    });
  }
  send(o) { this.ws.send(`42${JSON.stringify(['frame', JSON.stringify(o)])}`); }
  wait(pred) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('frame timeout')), 4000);
      const check = () => { const m = this.frames.find(pred); if (m) { clearTimeout(t); res(m); return true; } return false; };
      if (!check()) this.waiters.push(check);
    });
  }
}

let booted, cleanup;
after(() => cleanup?.());
// One server for the file: dist's sqlite singleton cannot be reopened after close.
const boot = () => (booted ??= start());
async function start() {
  const cwd = mkdtempSync(join(tmpdir(), 'haunt-unified-ui-'));
  const prev = process.cwd();
  process.chdir(cwd); // dist database singleton resolves ./data at import time
  const { createDesktopParty, authenticateDesktopController, getAllParties } = await import('../dist/rooms.js');
  const { closeDatabase } = await import('../dist/database.js');
  const { CaptureStore } = await import('../dist/capture-store.js');
  const { registerDesktopRoutes } = await import('../dist/desktop-routes.js');
  const { registerUnifiedHaunt } = await import('../dist/unified-haunt.js');
  const party = createDesktopParty('UI test');
  assert(party.ok);
  const app = express();
  app.use('/api/rooms', express.json({ limit: '2mb' }));
  app.use(express.json());
  const http = createServer(app);
  const io = new IoServer(http, { serveClient: false, transports: ['websocket'] });
  const store = new CaptureStore({ databasePath: join(cwd, 'cap.db'), mediaDirectory: join(cwd, 'media') });
  registerDesktopRoutes(app, io, store, () => 'http://127.0.0.1', undefined, repoRoot);
  const unified = registerUnifiedHaunt(app, io, {
    appRoot: repoRoot, tickMs: 50,
    authorizeEditor: (req) => {
      const a = req.headers.authorization;
      const tok = a && a.startsWith('Bearer ') ? a.slice(7).trim() : '';
      return !!tok && getAllParties().some((p) => p.hostKind === 'desktop' && authenticateDesktopController(p.id, tok) !== null);
    },
  });
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${http.address().port}`;
  cleanup = () => {
    unified.close(); io.close(); store.close?.();
    closeDatabase(); process.chdir(prev); rmSync(cwd, { recursive: true, force: true });
  };
  return { base, port: http.address().port, token: party.controllerToken, unified };
}

test('node --check passes on unified-panel.mjs', () => {
  execFileSync(process.execPath, ['--check', panelPath]);
});

test('desktop page mounts the operator console without leaking secrets; module served under /assets/ with nosniff', async () => {
  const { base, token, unified } = await boot();
  const page = await fetch(`${base}/host`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Unified Haunt Operator Console/);
  assert.match(html, /id="unifiedMount"/);
  assert.match(html, /from '\/assets\/unified-panel\.mjs'/);
  assert.match(html, /body\.mapper #unifiedSection/);
  assert(!html.includes(token) && !html.includes(unified.adminToken));

  const mod = await fetch(`${base}/assets/unified-panel.mjs`);
  assert.equal(mod.status, 200);
  assert.match(mod.headers.get('content-type'), /javascript/);
  assert.match(mod.headers.get('cache-control'), /no-store/);
  assert.equal(mod.headers.get('x-content-type-options'), 'nosniff');
  const src = await mod.text();
  assert.equal(src, readFileSync(panelPath, 'utf8'));
  assert(!src.includes(token));
  // DOM safety: server data never goes through innerHTML / eval.
  assert(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src));
  // Secrets never travel in URLs.
  assert(!/\?[^'"`\s]*(token|secret)=/i.test(src));
});

test('mountUnifiedPanel DOM behavior: badges, persistent ALL-STOP banner on poll failure, If-Match PUT, resume errors, secret clearing, out-of-order drop & dispose', async () => {
  const doc = createFakeDoc();
  const container = new FakeElement('div');
  let token = '';
  let statusCall = 0;
  let pendingSlowResolve = null;
  const requests = [];

  const baseStatus = {
    roomId: 'minotaur-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 3, target: 10, remaining: 7 },
    hostPaused: false,
    stopped: false,
    stopGeneration: 1,
    landmarkCount: 6,
    nodeBindingCount: 11,
    connectedClients: 2,
    players: [
      { id: 'p1', name: '<b>Host</b>', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Guest', connected: false, downed: true, trackingState: 'lost', trackingImmune: true },
    ],
  };

  let nextStatusMode = 'normal';
  let nextResumeMode = 403;
  let nextStopOk = true;
  let currentEtag = '"rev-2-aabbccddeeff"';

  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    if (url === '/api/unified/status') {
      statusCall += 1;
      if (nextStatusMode === 'slow-stopped') {
        nextStatusMode = 'normal';
        return new Promise((res) => {
          pendingSlowResolve = () => res(fakeRes(200, { ...baseStatus, phase: 'STOPPED', stopped: true, stopGeneration: 1 }));
        });
      }
      if (nextStatusMode === 'stopped') {
        return fakeRes(200, { ...baseStatus, phase: 'STOPPED', stopped: true, stopGeneration: 2 });
      }
      if (nextStatusMode === 'error') {
        throw new Error('network blip');
      }
      return fakeRes(200, { ...baseStatus });
    }
    if (url === '/api/unified/all-stop') {
      return fakeRes(200, { ok: nextStopOk, stopGeneration: 2, phase: 'STOPPED' });
    }
    if (url === '/api/unified/resume') {
      if (nextResumeMode === 403) return fakeRes(403, { error: 'host only' });
      if (nextResumeMode === 409) return fakeRes(409, { error: 'stale generation' });
      return fakeRes(200, { ok: true, phase: 'R1' });
    }
    if (url === '/api/rooms/minotaur-room-a/package' && init.method === 'GET') {
      return fakeRes(200, { roomId: 'minotaur-room-a', frameId: 'room-rh-yup-meters', mapRevision: 2, landmarks: [], nodeBindings: [{ forbidden: true }] }, { ETag: currentEtag });
    }
    if (url === '/api/rooms/minotaur-room-a/package' && init.method === 'PUT') {
      if (init.headers['If-Match'] !== currentEtag) return fakeRes(412, { error: 'mismatch' });
      currentEtag = '"rev-3-112233445566"';
      return fakeRes(200, { roomId: 'minotaur-room-a', frameId: 'room-rh-yup-meters', mapRevision: 3, landmarks: [], nodeBindings: [{ forbidden: true }] }, { ETag: currentEtag });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => token, fetchImpl, pollMs: 60000, doc, nowFn: () => 1700000000000 });
  await Promise.resolve();

  const banner = container.findByDataset('unifiedBanner');
  const summary = container.findByDataset('unifiedSummary');
  const playersBox = container.findByDataset('unifiedPlayers');
  const msg = container.findByDataset('unifiedMessage');
  const stopBtn = container.findByDataset('unifiedAllStop');
  const secret = container.findByDataset('unifiedHostSecret');
  const resumeBtn = container.findByDataset('unifiedResume');
  const loadPkgBtn = container.findByDataset('unifiedLoadPackage');
  const copyPkgBtn = container.findByDataset('unifiedCopyPackage');
  const upload = container.findByDataset('unifiedUpload');
  const putBtn = container.findByDataset('unifiedPutPackage');

  // Neutral idle message with no token (no scary error poll).
  assert.match(summary.allText(), /Start a desktop room session/);
  assert.equal(msg.hidden, true);
  assert.equal(secret.autocomplete, 'new-password');
  assert.equal(resumeBtn.disabled, true);
  assert.equal(putBtn.disabled, true);

  // Authenticated status renders players, badges, tributes, contextual buttons, and raw textContent (no XSS).
  token = 'ctrl-tok-1';
  await panel.refresh();
  assert.equal(banner.hidden, true);
  assert.match(summary.allText(), /Tributes: 3\/10/);
  assert.match(playersBox.allText(), /<b>Host<\/b>/);
  assert.match(playersBox.allText(), /disconnected/);
  assert.match(playersBox.allText(), /downed/);
  assert.match(playersBox.allText(), /tracking lost/);
  assert.match(playersBox.allText(), /immunity armed/);
  assert.equal(resumeBtn.disabled, true, 'resume disabled when not stopped');
  assert.equal(putBtn.disabled, false, 'upload enabled in LOBBY');

  // Load package + copy into editor + PUT sends If-Match ETag and preserves success message.
  await loadPkgBtn.onclick();
  assert.equal(copyPkgBtn.disabled, false);
  copyPkgBtn.onclick();
  assert.equal(JSON.parse(upload.value).mapRevision, 3);
  await putBtn.onclick();
  const putReq = requests.find((r) => r.method === 'PUT');
  assert.ok(putReq);
  assert.equal(putReq.headers['If-Match'], '"rev-2-aabbccddeeff"');
  assert.match(msg.textContent, /Package updated to mapRevision 3/);

  // Simulate concurrent server edit changing ETag => PUT shows 412 conflict guidance.
  currentEtag = '"rev-9-otherclient"';
  upload.value = JSON.stringify({ roomId: 'minotaur-room-a', frameId: 'room-rh-yup-meters', mapRevision: 4, landmarks: [], nodeBindings: [{ forbidden: true }] });
  await putBtn.onclick();
  assert.match(msg.textContent, /412.*reload package/i);

  // ALL-STOP latches banner; failed subsequent poll MUST NOT hide the latched banner.
  nextStatusMode = 'stopped';
  nextStopOk = false;
  await stopBtn.onclick();
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /ALL-STOP LATCHED/);
  assert.equal(resumeBtn.disabled, false, 'resume enabled when stopped');
  assert.equal(putBtn.disabled, true, 'upload disabled when not in LOBBY');

  nextStatusMode = 'error';
  await panel.refresh();
  assert.equal(banner.hidden, false, 'latched ALL-STOP banner must persist across poll error');
  assert.match(msg.textContent, /Status unknown \(stale since/);

  // Resume 403 / 409 / 200 all clear secret input!
  nextStatusMode = 'stopped';
  await panel.refresh();
  secret.value = 'wrong-secret';
  nextResumeMode = 403;
  await resumeBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared even on 403 failure');
  assert.match(msg.textContent, /host-only/);

  secret.value = 'stale-secret';
  nextResumeMode = 409;
  await resumeBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared even on 409 failure');
  assert.match(msg.textContent, /Stale or rejected/);

  // Out-of-order response drop: start a slow stopped refresh, then complete a newer normal refresh.
  nextStatusMode = 'slow-stopped';
  const slowPromise = panel.refresh();
  nextStatusMode = 'normal';
  await panel.refresh();
  assert.equal(banner.hidden, true);
  pendingSlowResolve();
  await slowPromise;
  assert.equal(banner.hidden, true, 'older in-flight stopped response must not overwrite newer non-stopped state');

  // Dot-only roomId rejected safely.
  const dotContainer = new FakeElement('div');
  const dotPanel = mountUnifiedPanel(dotContainer, { getToken: () => token, fetchImpl, pollMs: 60000, roomId: '..', doc });
  await dotPanel.loadPackage();
  assert.match(dotContainer.findByDataset('unifiedMessage').textContent, /Invalid room id/);
  dotPanel.dispose();

  // Dispose stops polling & clears container.
  const countBeforeDispose = statusCall;
  panel.dispose();
  assert.equal(container.children.length, 0);
  await panel.refresh();
  assert.equal(statusCall, countBeforeDispose, 'disposed panel must not issue fetches');
});

test('live authenticated status, RoomPackage v2 If-Match round-trip, ALL-STOP idempotency, and host-only resume', async () => {
  const { base, port, token, unified } = await boot();
  const bearer = { Authorization: `Bearer ${token}` };
  const json = { 'Content-Type': 'application/json' };

  assert.equal((await fetch(`${base}/api/unified/status`)).status, 401);
  assert.equal((await fetch(`${base}/api/unified/all-stop`, { method: 'POST', headers: json, body: '{}' })).status, 401);
  assert.equal((await fetch(`${base}/api/unified/resume`, { method: 'POST', headers: json, body: JSON.stringify({ stopGeneration: 0 }) })).status, 401);

  const host = new Client(port);
  await host.connect();
  try {
    host.send({ type: 'join', name: 'Host' });
    const hJoin = await host.wait((m) => m.type === 'joined');

    let r = await fetch(`${base}/api/unified/status`, { headers: bearer });
    assert.equal(r.status, 200);
    let status = await r.json();
    for (const k of ['phase', 'round', 'tributes', 'stopGeneration', 'mapRevision', 'landmarkCount', 'nodeBindingCount', 'players', 'roomId']) {
      assert(k in status, k);
    }
    assert.equal(status.stopped, false);
    assert.equal(status.round, null);
    assert.equal(status.tributes.delivered, 0);
    assert.equal(status.tributes.target, 10);
    assert.equal(status.players.length, 1);
    assert.equal(status.players[0].name, 'Host');
    assert.equal(status.players[0].connected, true);
    assert.equal(status.players[0].trackingState, 'tracking');
    assert.equal(status.players[0].trackingImmune, false);
    assert(!JSON.stringify(status).includes(hJoin.secret) && !JSON.stringify(status).includes(token));

    // RoomPackage v2 GET / PUT round-trip (LOBBY only) with controller token + If-Match ETag.
    const pkgUrl = `${base}/api/rooms/${status.roomId}/package`;
    const pkgRes = await fetch(pkgUrl);
    const etag = pkgRes.headers.get('etag');
    assert.ok(etag);
    const pkg = await pkgRes.json();
    assert.equal(pkg.mapRevision, status.mapRevision);
    const next = { ...pkg, mapRevision: pkg.mapRevision + 1 };

    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, 'If-Match': etag }, body: JSON.stringify(next) })).status, 401);
    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer }, body: JSON.stringify(next) })).status, 412, 'missing If-Match rejected');
    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': '"rev-0-000000000000"' }, body: JSON.stringify(next) })).status, 412, 'mismatched If-Match rejected');

    r = await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': etag }, body: JSON.stringify(next) });
    assert.equal(r.status, 200);
    const newEtag = r.headers.get('etag');
    assert.ok(newEtag && newEtag !== etag);
    assert.equal((await r.json()).mapRevision, pkg.mapRevision + 1);

    // Old ETag now returns 412; matching newEtag with same mapRevision returns 409; invalid body returns 400.
    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': etag }, body: JSON.stringify({ ...next, mapRevision: next.mapRevision + 1 }) })).status, 412);
    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': newEtag }, body: JSON.stringify(next) })).status, 409);
    assert.equal((await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': newEtag }, body: JSON.stringify({ roomId: 'x' }) })).status, 400);
    assert.equal((await (await fetch(`${base}/api/unified/status`, { headers: bearer })).json()).mapRevision, pkg.mapRevision + 1);

    // Start the match: PUT /package outside LOBBY returns 409.
    host.send({ type: 'begin', commandId: 'b1', stopGeneration: 0 });
    await host.wait((m) => m.type === 'snapshot' && m.haunt.phase === 'PREP');
    assert.equal(
      (await fetch(pkgUrl, { method: 'PUT', headers: { ...json, ...bearer, 'If-Match': newEtag }, body: JSON.stringify({ ...next, mapRevision: next.mapRevision + 1 }) })).status,
      409,
      'PUT outside LOBBY rejected with 409',
    );

    // ALL-STOP latches once; repeat ALL-STOP leaves stopGeneration unchanged.
    r = await fetch(`${base}/api/unified/all-stop`, { method: 'POST', headers: { ...json, ...bearer }, body: JSON.stringify({ reason: 'ui-test' }) });
    assert.equal(r.status, 200);
    const stop = await r.json();
    assert.equal(stop.ok, true);
    const repeatStop = await (await fetch(`${base}/api/unified/all-stop`, { method: 'POST', headers: { ...json, ...bearer }, body: JSON.stringify({ reason: 'repeat' }) })).json();
    assert.equal(repeatStop.stopGeneration, stop.stopGeneration, 'repeat ALL-STOP must not bump stopGeneration');

    status = await (await fetch(`${base}/api/unified/status`, { headers: bearer })).json();
    assert.equal(status.stopped, true);
    assert.equal(status.stopGeneration, stop.stopGeneration);

    // Resume is host-only: controller token and admin token => 403.
    const resume = (headers, body) => fetch(`${base}/api/unified/resume`, { method: 'POST', headers: { ...json, ...headers }, body: JSON.stringify(body) });
    assert.equal((await resume(bearer, { stopGeneration: stop.stopGeneration })).status, 403);
    assert.equal((await resume({ Authorization: `Bearer ${unified.adminToken}` }, { stopGeneration: stop.stopGeneration })).status, 403);
    // Host secret (as the panel sends it: controller Bearer + X-Haunt-Host-Secret).
    const hostHeaders = { ...bearer, 'X-Haunt-Host-Secret': hJoin.secret };
    assert.equal((await resume(hostHeaders, { stopGeneration: 'x' })).status, 400, 'non-integer stopGeneration');
    assert.equal((await resume(hostHeaders, { stopGeneration: stop.stopGeneration + 5 })).status, 409, 'stale stopGeneration');
    r = await resume(hostHeaders, { stopGeneration: stop.stopGeneration });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).ok, true);
    status = await (await fetch(`${base}/api/unified/status`, { headers: bearer })).json();
    assert.equal(status.stopped, false);
  } finally {
    host.ws?.close();
  }
});
