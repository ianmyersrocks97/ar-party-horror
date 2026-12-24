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
import { mountUnifiedPanel as mountUnifiedPanelRaw } from '../src/unified-panel.mjs';

// Track every mounted panel so a FAILING test (which never reaches its own panel.dispose()) cannot leave a
// 60 s poll timer alive and keep the test process from exiting.
const mountedPanels = [];
function mountUnifiedPanel(...args) {
  const panel = mountUnifiedPanelRaw(...args);
  mountedPanels.push(panel);
  return panel;
}
after(() => {
  for (const p of mountedPanels) {
    try { p.dispose(); } catch { /* already disposed */ }
  }
});

const repoRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const panelPath = join(repoRoot, 'host', 'src', 'unified-panel.mjs');

class FakeElement {
  constructor(tag, namespaceURI = null) {
    this.tagName = tag.toUpperCase();
    this.namespaceURI = namespaceURI;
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
    this.oninput = null;
    this.onchange = null;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; }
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
  findByAttr(key, value) {
    return this.allDescendants().find((el) => el.getAttribute(key) === value) || null;
  }
  findAllByAttr(key, value) {
    return this.allDescendants().filter((el) => (value === undefined ? el.getAttribute(key) !== null : el.getAttribute(key) === value));
  }
  allText() {
    return [this.textContent, ...this.children.map((c) => c.allText())].filter(Boolean).join(' ');
  }
}

function createFakeDoc({ svgNs = true } = {}) {
  const doc = {
    hidden: false,
    createElement(tag) { return new FakeElement(tag); },
  };
  if (svgNs) {
    doc.createElementNS = (ns, tag) => new FakeElement(tag, ns);
  }
  return doc;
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
  // Await every close so nothing (http server, sockets, tick timer, sqlite handles) outlives the file.
  cleanup = async () => {
    unified.close();
    await new Promise((r) => io.close(r)); // also closes the attached http server
    store.close?.();
    closeDatabase();
    process.chdir(prev);
    rmSync(cwd, { recursive: true, force: true });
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

test('2D SVG floorplan & telemetry overlay: nodes, forbidden zones, landmarks, players, Minotaur, charge lane, support creatures, mapRevision auto-refresh, degenerate bounds & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const xssPayload = '<img onerror=alert(1)>';
  let pkgFetchCount = 0;
  let activeRev = 2;

  const pkgByRev = {
    2: {
      roomId: 'minotaur-room-a',
      frameId: 'room-rh-yup-meters',
      mapRevision: 2,
      landmarks: [
        { id: 'lm-door', kind: 'door', label: 'North Door', position: [2.5, 0, -1.7] },
        { id: 'lm-xss', kind: 'custom', label: xssPayload, position: [-1.8, 0, 1.4] },
      ],
      nodeBindings: [
        { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'corner-a', position: [-2.0, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'door-n', position: [2.5, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'stairwell', position: [3.0, 0, 2.0], enterRadiusMeters: 1.25, forbidden: true },
      ],
    },
    3: {
      roomId: 'minotaur-room-a',
      frameId: 'room-rh-yup-meters',
      mapRevision: 3,
      landmarks: [
        { id: 'lm-door', kind: 'door', label: 'North Door', position: [2.5, 0, -1.7] },
        { id: 'lm-altar', kind: 'surface', label: 'Tribute Altar', position: [0, 0, -2.2] },
      ],
      nodeBindings: [
        { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'corner-a', position: [-2.0, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'door-n', position: [2.5, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'alcove-b', position: [-2.5, 0, -2.0], enterRadiusMeters: 0.75, forbidden: false },
        { nodeId: 'stairwell', position: [3.0, 0, 2.0], enterRadiusMeters: 1.25, forbidden: true },
      ],
    },
  };

  const buildStatus = () => ({
    roomId: 'minotaur-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: activeRev,
    phase: 'R3',
    round: 3,
    tributes: { delivered: 7, target: 10, remaining: 3 },
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: pkgByRev[activeRev].landmarks.length,
    nodeBindingCount: pkgByRev[activeRev].nodeBindings.length,
    connectedClients: 4,
    players: [
      { id: 'p1', name: xssPayload, nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Scout', nodeId: 'hall', connected: true, downed: false, trackingState: 'limited', trackingImmune: false },
      { id: 'p3', name: 'LostOne', nodeId: 'corner-a', connected: true, downed: false, trackingState: 'lost', trackingImmune: true },
      { id: 'p4', name: 'Fallen', nodeId: 'door-n', connected: true, downed: true, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'door-n', state: 'Chase' },
    attacks: [{ id: 'atk-1', kind: 'minotaur', targetId: 'p1', hitInMs: 900 }],
    creatures: [
      { id: 'calf-1', nodeId: 'corner-a', health: 20, alive: true },
      { id: 'calf-2', nodeId: 'hall', health: 0, alive: false },
    ],
  });

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, buildStatus());
    if (url === '/api/rooms/minotaur-room-a/package' && (init.method || 'GET') === 'GET') {
      pkgFetchCount += 1;
      return fakeRes(200, pkgByRev[activeRev], { ETag: `"rev-${activeRev}-abc123456789"` });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, {
    getToken: () => 'ctrl-tok-map',
    fetchImpl,
    pollMs: 60000,
    doc,
  });
  await panel.refresh();

  const svg = container.findByAttr('data-role', 'unified-map-svg');
  assert.ok(svg, 'SVG floorplan container rendered');
  assert.equal(svg.namespaceURI, SVG_NS);
  assert.equal(pkgFetchCount, 1, 'package auto-loaded once for mapRevision 2');

  // Verify every SVG child uses SVG namespace and finite numeric geometry attributes.
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS, `element ${node.tagName} must use SVG namespace`);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // Playable nodes, forbidden zones, and landmarks.
  const playable = svg.findAllByAttr('data-node-kind', 'playable');
  const forbidden = svg.findAllByAttr('data-node-kind', 'forbidden');
  assert.equal(playable.length, 3);
  assert.equal(forbidden.length, 1);
  assert.equal(forbidden[0].getAttribute('data-node-id'), 'stairwell');
  assert.ok(forbidden[0].getAttribute('stroke-dasharray'), 'forbidden zone uses dashed stroke');
  assert.ok(Number(forbidden[0].getAttribute('r')) >= 10, 'forbidden zone radius scaled');

  assert.ok(svg.findByAttr('data-landmark-id', 'lm-door'));
  assert.ok(svg.findByAttr('data-landmark-id', 'lm-xss'));

  // XSS safety: payload appears strictly in textContent, never parsed as HTML elements.
  const xssLandmarkLabel = svg.findByAttr('data-landmark-label', 'lm-xss');
  assert.ok(xssLandmarkLabel);
  assert.equal(xssLandmarkLabel.textContent, xssPayload);
  const p1Label = svg.findAllByAttr('data-role', 'player-label').find((el) => el.getAttribute('data-player-id') === 'p1');
  assert.ok(p1Label);
  assert.equal(p1Label.textContent, xssPayload);
  assert.equal(container.allDescendants().filter((el) => el.tagName === 'IMG').length, 0, 'XSS payload must never produce raw HTML elements');

  // Live players: color-coded states, radial offset on shared node, immunity ring, downed X.
  const playerMarkers = svg.findAllByAttr('data-role', 'player-marker');
  assert.equal(playerMarkers.length, 4);
  const byPid = new Map(playerMarkers.map((el) => [el.getAttribute('data-player-id'), el]));
  assert.equal(byPid.get('p1').getAttribute('data-player-state'), 'tracking');
  assert.equal(byPid.get('p1').getAttribute('fill'), '#10b981');
  assert.equal(byPid.get('p2').getAttribute('data-player-state'), 'limited');
  assert.equal(byPid.get('p2').getAttribute('fill'), '#f59e0b');
  assert.equal(byPid.get('p3').getAttribute('data-player-state'), 'lost');
  assert.equal(byPid.get('p3').getAttribute('fill'), '#ef4444');
  assert.equal(byPid.get('p4').getAttribute('data-player-state'), 'downed');
  assert.equal(byPid.get('p4').getAttribute('fill'), '#64748b');

  // p1 and p2 share nodeId 'hall' and must be radially separated.
  assert.notEqual(
    `${byPid.get('p1').getAttribute('cx')},${byPid.get('p1').getAttribute('cy')}`,
    `${byPid.get('p2').getAttribute('cx')},${byPid.get('p2').getAttribute('cy')}`,
    'players sharing a node should receive radial offset',
  );

  // Lost + trackingImmune gets pulsing/dashed immunity ring.
  const immunityRings = svg.findAllByAttr('data-role', 'player-immunity-ring');
  assert.equal(immunityRings.length, 1);
  assert.equal(immunityRings[0].getAttribute('data-player-id'), 'p3');
  assert.ok(immunityRings[0].getAttribute('stroke-dasharray'));

  // Downed player gets X cross lines.
  const downedX = svg.findAllByAttr('data-role', 'player-downed-x');
  assert.equal(downedX.length, 2);
  assert.ok(downedX.every((el) => el.getAttribute('data-player-id') === 'p4'));

  // Live Minotaur marker + label.
  const minotaurMarker = svg.findByAttr('data-role', 'minotaur-marker');
  assert.ok(minotaurMarker);
  assert.equal(minotaurMarker.getAttribute('data-node-id'), 'door-n');
  assert.equal(minotaurMarker.getAttribute('fill'), '#dc2626');
  const minotaurLabel = svg.findByAttr('data-role', 'minotaur-label');
  assert.ok(minotaurLabel);
  assert.equal(minotaurLabel.textContent, 'MINOTAUR (Chase)');

  // Active charge lane from Minotaur (door-n) to target p1 (hall).
  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'door-n');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'hall');
  assert.ok(
    chargeLanes[0].getAttribute('x1') !== chargeLanes[0].getAttribute('x2') ||
      chargeLanes[0].getAttribute('y1') !== chargeLanes[0].getAttribute('y2'),
  );

  // Alive support creatures only (calf-1 alive, calf-2 dead excluded).
  const supportMarkers = svg.findAllByAttr('data-role', 'support-creature');
  assert.equal(supportMarkers.length, 1);
  assert.equal(supportMarkers[0].getAttribute('data-creature-id'), 'calf-1');
  assert.equal(supportMarkers[0].getAttribute('data-node-id'), 'corner-a');

  // Legend/counter reflects live map & entity telemetry.
  const legend = container.findByAttr('data-role', 'unified-map-legend');
  assert.ok(legend);
  assert.match(legend.allText(), /Map rev 2/);
  assert.match(legend.allText(), /3 playable \/ 1 forbidden/);
  assert.match(legend.allText(), /Minotaur: door-n \[Chase\]/);
  assert.match(legend.allText(), /Support creatures: 1\/2 alive/);
  assert.match(legend.allText(), /Charge lanes: 1/);

  // Identical mapRevision must NOT re-fetch package.
  await panel.refresh();
  await panel.refresh();
  assert.equal(pkgFetchCount, 1, 'identical mapRevision must reuse cachedPkg without re-fetching');

  // Incrementing mapRevision automatically reloads package and updates floorplan.
  activeRev = 3;
  await panel.refresh();
  assert.equal(pkgFetchCount, 2, 'incremented mapRevision must trigger automatic package reload');
  assert.ok(svg.findByAttr('data-node-id', 'alcove-b'), 'new rev 3 node rendered on floorplan');
  assert.ok(svg.findByAttr('data-landmark-id', 'lm-altar'), 'new rev 3 landmark rendered on floorplan');
  assert.match(legend.allText(), /Map rev 3/);

  // Polling again on rev 3 reuses cachedPkg.
  await panel.refresh();
  assert.equal(pkgFetchCount, 2);
  panel.dispose();

  // Degenerate bounds (all points share identical X and Z) + minimal fake DOM without createElementNS fallback.
  const minDoc = createFakeDoc({ svgNs: false });
  const minContainer = new FakeElement('div');
  const degPanel = mountUnifiedPanel(minContainer, {
    getToken: () => 'ctrl-tok-deg',
    pollMs: 60000,
    doc: minDoc,
    fetchImpl: async (url) => {
      if (url === '/api/unified/status') {
        return fakeRes(200, {
          roomId: 'minotaur-room-a',
          mapRevision: 1,
          phase: 'LOBBY',
          round: null,
          tributes: { delivered: 0, target: 10 },
          stopped: false,
          stopGeneration: 0,
          landmarkCount: 0,
          nodeBindingCount: 1,
          connectedClients: 1,
          players: [{ id: 'p1', name: 'Solo', nodeId: 'center', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false }],
        });
      }
      if (url === '/api/rooms/minotaur-room-a/package') {
        return fakeRes(200, {
          roomId: 'minotaur-room-a',
          frameId: 'room-rh-yup-meters',
          mapRevision: 1,
          landmarks: [],
          nodeBindings: [{ nodeId: 'center', position: [5, 0, -3], enterRadiusMeters: 0.75, forbidden: false }],
        });
      }
      return fakeRes(404, {});
    },
  });
  await degPanel.refresh();
  const degSvg = minContainer.findByAttr('data-role', 'unified-map-svg');
  assert.ok(degSvg, 'minimal fake DOM fallback renders map container');
  const centerNode = degSvg.findByAttr('data-node-id', 'center');
  assert.ok(centerNode);
  assert.ok(Number.isFinite(Number(centerNode.getAttribute('cx'))));
  assert.ok(Number.isFinite(Number(centerNode.getAttribute('cy'))));
  degPanel.dispose();
});

test('host-only live match controls, breather/revives/economy badges, and XSS-safe recentEvents timeline', async () => {
  const doc = createFakeDoc();
  const container = new FakeElement('div');
  const actionRequests = [];
  let statusRefreshCount = 0;
  let nextActionMode = 'ok';

  const currentStatus = {
    roomId: 'minotaur-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    hostPaused: false,
    stopped: false,
    stopGeneration: 4,
    landmarkCount: 2,
    nodeBindingCount: 2,
    connectedClients: 2,
    breather: null,
    revives: [],
    recentEvents: [],
    players: [
      { id: 'p1', name: 'Host', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false, coins: 40, professionId: 'locksmith', itemCount: 2 },
      { id: 'p2', name: 'Ally', nodeId: 'hall', connected: true, downed: true, trackingState: 'tracking', trackingImmune: false, coins: 0, professionId: 'medic', itemCount: 1 },
    ],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') {
      statusRefreshCount += 1;
      return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    }
    if (url === '/api/unified/action') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      actionRequests.push({
        method: init.method || 'GET',
        headers: init.headers || {},
        body: parsedBody,
      });
      if (nextActionMode === 403) return fakeRes(403, { error: 'Forbidden: host secret required' });
      if (nextActionMode === 409) return fakeRes(409, { error: 'stale stopGeneration or wrong phase' });
      const nextPhase = parsedBody.action === 'begin' ? 'PREP' : parsedBody.action === 'start' ? 'R1' : 'R2';
      currentStatus.phase = nextPhase;
      if (nextPhase === 'R2') currentStatus.breather = null;
      return fakeRes(200, { ok: true, action: parsedBody.action, phase: nextPhase, stopGeneration: currentStatus.stopGeneration });
    }
    if (url === '/api/rooms/minotaur-room-a/package') {
      return fakeRes(200, {
        roomId: 'minotaur-room-a',
        frameId: 'room-rh-yup-meters',
        mapRevision: 2,
        landmarks: [],
        nodeBindings: [{ nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false }],
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, {
    getToken: () => 'ctrl-tok-actions',
    fetchImpl,
    pollMs: 60000,
    doc,
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const playersBox = container.findByDataset('unifiedPlayers');
  const msg = container.findByDataset('unifiedMessage');
  const secret = container.findByDataset('unifiedHostSecret');
  const beginBtn = container.findByAttr('data-role', 'btn-begin');
  const startBtn = container.findByAttr('data-role', 'btn-start');
  const skipBreatherBtn = container.findByAttr('data-role', 'btn-skip-breather');
  const eventsBox = container.findByAttr('data-role', 'unified-events');

  assert.ok(beginBtn && startBtn && skipBreatherBtn && eventsBox, 'new host controls and events box rendered');

  // Empty recentEvents renders graceful empty state.
  assert.match(eventsBox.allText(), /No recent events\./);

  // Player economy/profession/item badges render via textContent.
  assert.match(playersBox.allText(), /40c/);
  assert.match(playersBox.allText(), /locksmith/);
  assert.match(playersBox.allText(), /2 items/);
  assert.match(playersBox.allText(), /0c/);
  assert.match(playersBox.allText(), /medic/);
  assert.match(playersBox.allText(), /1 item/);

  // Phase LOBBY with empty/whitespace secret -> all 3 match buttons disabled.
  assert.equal(beginBtn.disabled, true);
  assert.equal(startBtn.disabled, true);
  assert.equal(skipBreatherBtn.disabled, true);
  secret.value = '   ';
  secret.oninput();
  assert.equal(beginBtn.disabled, true, 'whitespace-only secret must keep Begin disabled');

  // Phase LOBBY with host secret -> only Begin enabled.
  secret.value = 'host-secret-1';
  secret.oninput();
  assert.equal(beginBtn.disabled, false);
  assert.equal(startBtn.disabled, true);
  assert.equal(skipBreatherBtn.disabled, true);

  // Click Begin Haunt (200): sends X-Haunt-Host-Secret + stopGeneration, clears secret, refreshes status to PREP.
  const refreshesBeforeBegin = statusRefreshCount;
  await beginBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared after 200 action');
  assert.equal(actionRequests.length, 1);
  assert.equal(actionRequests[0].method, 'POST');
  assert.equal(actionRequests[0].headers['Authorization'], 'Bearer ctrl-tok-actions');
  assert.equal(actionRequests[0].headers['X-Haunt-Host-Secret'], 'host-secret-1');
  assert.equal(actionRequests[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(actionRequests[0].body, { action: 'begin', stopGeneration: 4 });
  assert.ok(statusRefreshCount > refreshesBeforeBegin, 'refresh called after action');
  // Buttons disabled again because secret was cleared.
  assert.equal(beginBtn.disabled, true);
  assert.equal(startBtn.disabled, true);

  // Now in PREP: entering secret enables only Start Round 1.
  secret.value = 'wrong-secret';
  secret.oninput();
  assert.equal(beginBtn.disabled, true);
  assert.equal(startBtn.disabled, false);
  assert.equal(skipBreatherBtn.disabled, true);

  // 403 Forbidden: clears secret, surfaces host-only message, refreshes.
  nextActionMode = 403;
  const refreshesBefore403 = statusRefreshCount;
  await startBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared on 403 failure');
  assert.match(msg.textContent, /host-only/i);
  assert.ok(statusRefreshCount > refreshesBefore403);
  assert.equal(startBtn.disabled, true);

  // 409 Conflict: clears secret, surfaces stale or rejected; status refreshed message, refreshes.
  secret.value = 'host-secret-1';
  secret.oninput();
  nextActionMode = 409;
  const refreshesBefore409 = statusRefreshCount;
  await startBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared on 409 failure');
  assert.match(msg.textContent, /stale or rejected; status refreshed/i);
  assert.ok(statusRefreshCount > refreshesBefore409);

  // Camazotz microphone warning: the first press only names who is not ready; Start anyway still starts.
  const savedPlayers = currentStatus.players;
  currentStatus.players = [
    { id: 'p1', name: 'Ana', connected: true, micStatus: 'ok' },
    { id: 'p2', name: 'Ben', connected: true, micStatus: 'blocked' },
    { id: 'p3', name: 'Cy', connected: false, micStatus: 'untested' },
  ];
  await panel.refresh();
  const anywayBtn = container.findByAttr('data-role', 'btn-start-anyway');
  assert.equal(anywayBtn.hidden, true);
  assert.match(playersBox.allText(), /mic ready/);
  assert.match(playersBox.allText(), /mic blocked/);
  assert.match(playersBox.allText(), /mic not tested/);
  secret.value = 'host-secret-1';
  secret.oninput();
  const sentBefore = actionRequests.length;
  nextActionMode = 403;
  await startBtn.onclick();
  assert.equal(actionRequests.length, sentBefore, 'nothing is sent on the warning');
  assert.match(msg.textContent, /Not ready: Ben \(mic blocked\)\./);
  assert.equal(anywayBtn.hidden, false);
  assert.equal(anywayBtn.disabled, false);
  assert.equal(startBtn.disabled, false, 'never locked');
  await anywayBtn.onclick();
  assert.equal(actionRequests.length, sentBefore + 1);
  assert.equal(actionRequests.at(-1).body.action, 'start');
  assert.equal(anywayBtn.hidden, true);
  currentStatus.players = savedPlayers;
  await panel.refresh();

  // Start Round 1 (200) succeeds and transitions to R1.
  secret.value = 'host-secret-1';
  secret.oninput();
  nextActionMode = 'ok';
  await startBtn.onclick();
  assert.equal(secret.value, '');
  assert.deepEqual(actionRequests.at(-1).body, { action: 'start', stopGeneration: 4 });

  // During R1 (play phase), all 3 host match buttons remain disabled even with secret.
  secret.value = 'host-secret-1';
  secret.oninput();
  assert.equal(beginBtn.disabled, true);
  assert.equal(startBtn.disabled, true);
  assert.equal(skipBreatherBtn.disabled, true);

  // BREATHER_1 with breather countdown, active revives, and XSS-bearing recentEvents (>12 capped to 12).
  const xss = '<script>alert(1)</script>';
  currentStatus.phase = 'BREATHER_1';
  currentStatus.breather = { remainingMs: 14200 };
  currentStatus.revives = [{ reviverId: 'p1', targetId: 'p2', remainingMs: 2400 }];
  currentStatus.recentEvents = Array.from({ length: 15 }, (_, i) => ({
    t: (i + 1) * 1000,
    phase: 'R1',
    type: i === 14 ? xss : `ev-${i + 1}`,
    detail: i === 14 ? xss : `d-${i + 1}`,
  }));
  await panel.refresh();

  assert.match(summary.allText(), /Breather: 15s remaining/);
  assert.match(summary.allText(), /Reviving: p1 -> p2 \(3s\)/);
  assert.equal(eventsBox.children.length, 12, 'recentEvents capped at 12 rendered entries');
  assert.ok(eventsBox.allText().includes(xss), 'XSS payload rendered verbatim in textContent');
  assert.equal(container.allDescendants().filter((el) => el.tagName === 'SCRIPT').length, 0, 'XSS payload must never create script elements');

  // In BREATHER_1 with secret: only Skip Breather enabled.
  assert.equal(beginBtn.disabled, true);
  assert.equal(startBtn.disabled, true);
  assert.equal(skipBreatherBtn.disabled, false);

  // When stopped, even in BREATHER_1 with secret, Skip Breather must be disabled.
  currentStatus.stopped = true;
  await panel.refresh();
  assert.equal(skipBreatherBtn.disabled, true, 'all match controls disabled while ALL-STOPped');
  currentStatus.stopped = false;
  await panel.refresh();
  assert.equal(skipBreatherBtn.disabled, false);

  // Click Skip Breather (200) sends skipBreather + clears secret.
  await skipBreatherBtn.onclick();
  assert.equal(secret.value, '');
  assert.equal(actionRequests.at(-1).headers['X-Haunt-Host-Secret'], 'host-secret-1');
  assert.deepEqual(actionRequests.at(-1).body, { action: 'skipBreather', stopGeneration: 4 });

  // BREATHER_2 also enables Skip Breather when secret is entered.
  currentStatus.phase = 'BREATHER_2';
  await panel.refresh();
  secret.value = 'host-secret-2';
  secret.oninput();
  assert.equal(skipBreatherBtn.disabled, false);

  panel.dispose();
});

test('host-only live haunt switcher (LOBBY only), Dracula H6-01 telemetry & 2D SVG map overlay, and XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];
  let nextSwitchMode = 200;

  const pkg = {
    roomId: 'dracula-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-mirror', kind: 'surface', label: 'Grand Mirror', position: [0, 0, 0] }],
    nodeBindings: [
      { nodeId: 'spine', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'door-n', position: [2.2, 0, -1.6], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'window-e', position: [-2.2, 0, 1.6], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'dracula-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    availableHaunts: ['minotaur', 'dracula'],
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    wards: null,
    mirror: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: pkg.landmarks.length,
    nodeBindingCount: pkg.nodeBindings.length,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', nodeId: 'spine', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'door-n', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') {
      return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    }
    if (url === '/api/rooms/dracula-room-a/package') {
      return fakeRes(200, pkg, { ETag: '"rev-2-dracula0001"' });
    }
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({
        method: init.method || 'GET',
        headers: init.headers || {},
        body: parsedBody,
      });
      if (nextSwitchMode === 403) return fakeRes(403, { error: 'Forbidden: host secret required' });
      if (nextSwitchMode === 409) return fakeRes(409, { error: 'Haunt can only be switched in LOBBY' });
      currentStatus.hauntType = parsedBody.hauntType;
      currentStatus.scenarioId = parsedBody.hauntType === 'dracula' ? 'H6-01.dracula' : 'minotaur';
      if (parsedBody.hauntType === 'dracula') {
        currentStatus.tributes = null;
        currentStatus.wards = {
          requiredNodes: ['door-n', 'window-e'],
          placedNodes: [],
          remainingNodes: ['door-n', 'window-e'],
        };
        currentStatus.mirror = {
          nodeId: 'spine',
          holyWaterApplied: false,
          crucifixConfirmed: false,
          outcome: null,
          banishedAt: null,
        };
        currentStatus.creature = { nodeId: 'spine', state: 'Stalk' };
        currentStatus.creatures = [
          { id: 'thrall-1', nodeId: 'door-n', alive: true },
          { id: 'bats-1', nodeId: 'window-e', alive: true },
        ];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, {
    getToken: () => 'ctrl-tok-w6d',
    fetchImpl,
    pollMs: 60000,
    doc,
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const msg = container.findByDataset('unifiedMessage');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');

  assert.ok(hauntSelect && switchBtn && svg, 'haunt switcher controls and SVG map rendered');

  // Initial Minotaur LOBBY state: selector enabled, boss glyph "M", no Dracula overlays.
  assert.match(summary.allText(), /Haunt: minotaur/);
  assert.equal(container.findByAttr('data-role', 'dracula-telemetry'), null);
  assert.equal(hauntSelect.disabled, false, 'haunt select enabled in LOBBY');
  assert.equal(switchBtn.disabled, false, 'switch haunt button enabled in LOBBY');
  assert.equal(switchBtn.textContent, 'Switch Haunt');
  assert.equal(hauntSelect.value, 'minotaur');
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').textContent, 'M');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'MINOTAUR (Patrol)');
  assert.equal(svg.findAllByAttr('data-ward-node').length, 0);
  assert.equal(svg.findAllByAttr('data-mirror-node').length, 0);

  // Empty host secret shows "Enter host secret" and does not issue POST.
  hauntSelect.value = 'dracula';
  secret.value = '   ';
  await switchBtn.onclick();
  assert.equal(switchRequests.length, 0);
  assert.match(msg.textContent, /Enter host secret/i);
  assert.equal(secret.value, '');

  // 403 Forbidden: sends X-Haunt-Host-Secret + { hauntType: 'dracula' }, clears secret in finally, shows host-only.
  secret.value = 'bad-secret';
  nextSwitchMode = 403;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret must be cleared on 403');
  assert.equal(switchRequests.length, 1);
  assert.equal(switchRequests[0].method, 'POST');
  assert.equal(switchRequests[0].headers['Authorization'], 'Bearer ctrl-tok-w6d');
  assert.equal(switchRequests[0].headers['X-Haunt-Host-Secret'], 'bad-secret');
  assert.equal(switchRequests[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(switchRequests[0].body, { hauntType: 'dracula' });
  assert.match(msg.textContent, /host-only/i);

  // 409 Conflict: clears secret in finally, surfaces LOBBY only guidance.
  hauntSelect.value = 'dracula';
  secret.value = 'good-secret';
  nextSwitchMode = 409;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret must be cleared on 409');
  assert.match(msg.textContent, /LOBBY only/i);

  // 200 Switch to Dracula: clears secret in finally, refreshes status to Dracula H6-01.
  hauntSelect.value = 'dracula';
  secret.value = 'good-secret';
  nextSwitchMode = 200;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret must be cleared on 200');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'dracula' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'good-secret');
  assert.match(summary.allText(), /Haunt: dracula \(H6-01\.dracula\)/);

  // Move to R1: haunt selector & switch button MUST be disabled with clear LOBBY-only label.
  currentStatus.phase = 'R1';
  currentStatus.round = 1;
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true, 'haunt select disabled in R1');
  assert.equal(switchBtn.disabled, true, 'switch haunt button disabled in R1');
  assert.match(switchBtn.textContent, /LOBBY only/i);
  assert.match(switchBtn.getAttribute('title'), /LOBBY only/i);

  // Unpurified Dracula state: 0/2 wards (amber dashed), slate mirror, boss glyph "D".
  const draculaTelemetry = container.findByAttr('data-role', 'dracula-telemetry');
  assert.ok(draculaTelemetry, 'Dracula telemetry row rendered');
  assert.match(draculaTelemetry.textContent, /Garlic Wards: 0\/2 placed/);
  assert.match(draculaTelemetry.textContent, /Mirror \(@spine\): Unpurified/);
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').textContent, 'D');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'DRACULA (Stalk)');

  const unplacedWards = svg.findAllByAttr('data-ward-node');
  assert.equal(unplacedWards.length, 2);
  for (const w of unplacedWards) {
    assert.equal(w.getAttribute('data-ward-state'), 'remaining');
    assert.equal(w.getAttribute('stroke'), '#f59e0b');
    assert.ok(w.getAttribute('stroke-dasharray'), 'remaining ward uses dashed ring');
  }
  let mirrorMarker = svg.findByAttr('data-mirror-node', 'spine');
  assert.ok(mirrorMarker);
  assert.equal(mirrorMarker.getAttribute('data-mirror-state'), 'unpurified');
  assert.equal(mirrorMarker.getAttribute('fill'), '#475569');

  // Mid-ritual Dracula state: 1/2 wards placed + Mirror Holy Water Applied (cyan).
  currentStatus.wards = {
    requiredNodes: ['door-n', 'window-e'],
    placedNodes: ['door-n'],
    remainingNodes: ['window-e'],
  };
  currentStatus.mirror = {
    nodeId: 'spine',
    holyWaterApplied: true,
    crucifixConfirmed: false,
    outcome: null,
    banishedAt: null,
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'dracula-telemetry').textContent, /Garlic Wards: 1\/2 placed/);
  assert.match(container.findByAttr('data-role', 'dracula-telemetry').textContent, /Mirror \(@spine\): Holy Water Applied/);

  const placedDoorWard = svg.findByAttr('data-ward-node', 'door-n');
  const openWindowWard = svg.findByAttr('data-ward-node', 'window-e');
  assert.equal(placedDoorWard.getAttribute('data-ward-state'), 'placed');
  assert.equal(placedDoorWard.getAttribute('stroke'), '#22c55e');
  assert.equal(placedDoorWard.getAttribute('stroke-dasharray'), null);
  assert.equal(openWindowWard.getAttribute('data-ward-state'), 'remaining');
  assert.equal(openWindowWard.getAttribute('stroke'), '#f59e0b');
  assert.ok(openWindowWard.getAttribute('stroke-dasharray'));

  mirrorMarker = svg.findByAttr('data-mirror-node', 'spine');
  assert.equal(mirrorMarker.getAttribute('data-mirror-state'), 'holy-water');
  assert.equal(mirrorMarker.getAttribute('fill'), '#06b6d4');

  // Banished state: 2/2 wards placed + Mirror BANISHED (gold).
  currentStatus.wards = {
    requiredNodes: ['door-n', 'window-e'],
    placedNodes: ['door-n', 'window-e'],
    remainingNodes: [],
  };
  currentStatus.mirror = {
    nodeId: 'spine',
    holyWaterApplied: true,
    crucifixConfirmed: true,
    outcome: 'banished',
    banishedAt: 1700000123000,
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'dracula-telemetry').textContent, /Garlic Wards: 2\/2 placed/);
  assert.match(container.findByAttr('data-role', 'dracula-telemetry').textContent, /Mirror \(@spine\): BANISHED \[banished\]/);
  mirrorMarker = svg.findByAttr('data-mirror-node', 'spine');
  assert.equal(mirrorMarker.getAttribute('data-mirror-state'), 'banished');
  assert.equal(mirrorMarker.getAttribute('fill'), '#eab308');

  // Verify every Dracula SVG descendant uses SVG_NS and finite numeric coordinates.
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted scenarioId, mirror.outcome, and wards.requiredNodes.
  const xssScenario = '<script>alert("scenario")</script>';
  const xssOutcome = '<img src=x onerror=alert("outcome")>';
  const xssWardNode = '<iframe src="javascript:alert(1)"></iframe>';
  currentStatus.scenarioId = xssScenario;
  currentStatus.mirror.outcome = xssOutcome;
  currentStatus.wards = {
    requiredNodes: ['door-n', xssWardNode],
    placedNodes: ['door-n'],
    remainingNodes: [xssWardNode],
  };
  await panel.refresh();

  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssScenario), 'scenarioId rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssOutcome), 'mirror.outcome rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssWardNode), 'wards.requiredNodes rendered verbatim in textContent');
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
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

test('3-haunt LOBBY switcher to Queen H3-01, Queen telemetry progression, 2D SVG seal overlay, [WEBBED] badge & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];
  let nextSwitchMode = 200;

  const pkg = {
    roomId: 'queen-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-vent', kind: 'surface', label: 'Vent Shaft', position: [-2.0, 0, -1.5] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.2, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'queen-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    // Omit availableHaunts initially to verify fallback defaults to all 10 haunts
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    seals: null,
    thaws: [],
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: pkg.landmarks.length,
    nodeBindingCount: pkg.nodeBindings.length,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', nodeId: 'hall', connected: true, downed: false, webbed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Scout', nodeId: 'mouth', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'mouth', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') {
      return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    }
    if (url === '/api/rooms/queen-room-a/package') {
      return fakeRes(200, pkg, { ETag: '"rev-2-queen0001"' });
    }
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({
        method: init.method || 'GET',
        headers: init.headers || {},
        body: parsedBody,
      });
      if (nextSwitchMode === 403) return fakeRes(403, { error: 'Forbidden: host secret required' });
      if (nextSwitchMode === 409) return fakeRes(409, { error: 'Haunt can only be switched in LOBBY' });
      currentStatus.hauntType = parsedBody.hauntType;
      currentStatus.availableHaunts = ['minotaur', 'dracula', 'queen'];
      currentStatus.scenarioId = parsedBody.hauntType === 'queen' ? 'H3-01.the-queen' : 'minotaur';
      if (parsedBody.hauntType === 'queen') {
        currentStatus.tributes = null;
        currentStatus.seals = {
          vent: { nodeId: 'mouth', sealed: false, sealedBy: null, sealedAt: null },
          door: { nodeId: 'tribute-door', sealed: false, sealedBy: null, sealedAt: null },
          outcome: null,
        };
        currentStatus.thaws = [];
        currentStatus.creature = { nodeId: 'mouth', state: 'Brood' };
        currentStatus.creatures = [
          { id: 'brood-1', nodeId: 'hall', alive: true },
          { id: 'brood-2', nodeId: 'tribute-door', alive: false },
        ];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, {
    getToken: () => 'ctrl-tok-w7b',
    fetchImpl,
    pollMs: 60000,
    doc,
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const playersBox = container.findByDataset('unifiedPlayers');
  const msg = container.findByDataset('unifiedMessage');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  assert.ok(hauntSelect && switchBtn && svg && legend);

  // Fallback availableHaunts includes all 10 haunts; Queen telemetry & seals hidden in Minotaur mode.
  assert.deepEqual(hauntSelect.children.map((o) => o.value), ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow']);
  assert.equal(container.findByAttr('data-role', 'queen-telemetry'), null);
  assert.equal(svg.findAllByAttr('data-role', 'seal-marker').length, 0);
  assert.equal(playersBox.findAllByAttr('data-role', 'webbed-badge').length, 0);
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').textContent, 'M');

  // Empty secret rejected without POST.
  hauntSelect.value = 'queen';
  secret.value = '   ';
  await switchBtn.onclick();
  assert.equal(switchRequests.length, 0);
  assert.equal(secret.value, '');
  assert.match(msg.textContent, /Enter host secret/i);

  // 403 Forbidden clears secret in finally.
  hauntSelect.value = 'queen';
  secret.value = 'wrong-queen-secret';
  nextSwitchMode = 403;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 403');
  assert.equal(switchRequests.length, 1);
  assert.deepEqual(switchRequests[0].body, { hauntType: 'queen' });
  assert.equal(switchRequests[0].headers['X-Haunt-Host-Secret'], 'wrong-queen-secret');
  assert.match(msg.textContent, /host-only/i);

  // 409 Conflict clears secret in finally.
  hauntSelect.value = 'queen';
  secret.value = 'queen-host-secret';
  nextSwitchMode = 409;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 409');
  assert.match(msg.textContent, /LOBBY only/i);

  // 200 Switch to Queen: clears secret in finally, renders Queen H3-01 telemetry & Open/Open seals.
  hauntSelect.value = 'queen';
  secret.value = 'queen-host-secret';
  nextSwitchMode = 200;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 200');
  assert.equal(switchRequests.at(-1).method, 'POST');
  assert.equal(switchRequests.at(-1).headers['Authorization'], 'Bearer ctrl-tok-w7b');
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'queen-host-secret');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'queen' });
  assert.match(summary.allText(), /Haunt: queen \(H3-01\.the-queen\)/);
  assert.equal(container.findByAttr('data-role', 'dracula-telemetry'), null);

  // Stage 1: Open / Open
  let queenTelemetry = container.findByAttr('data-role', 'queen-telemetry');
  assert.ok(queenTelemetry, 'Queen telemetry row rendered');
  assert.match(queenTelemetry.textContent, /Vent \(@mouth\): Open/);
  assert.match(queenTelemetry.textContent, /Door \(@tribute-door\): Open/);
  assert.doesNotMatch(queenTelemetry.textContent, /Thaws:/);
  assert.doesNotMatch(queenTelemetry.textContent, /QUEEN_VENT_SEALED/);

  // SVG markers: boss glyph "Q", QUEEN label, open amber dashed seal rings, Queen legend.
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').textContent, 'Q');
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').getAttribute('data-boss-kind'), 'queen');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'QUEEN (Brood)');

  let ventSeal = svg.findByAttr('data-seal-kind', 'vent');
  let doorSeal = svg.findByAttr('data-seal-kind', 'door');
  assert.ok(ventSeal && doorSeal, 'vent and door seal markers rendered');
  assert.equal(ventSeal.getAttribute('data-role'), 'seal-marker');
  assert.equal(ventSeal.getAttribute('data-seal-node'), 'mouth');
  assert.equal(ventSeal.getAttribute('data-seal-state'), 'open');
  assert.equal(ventSeal.getAttribute('stroke'), '#f59e0b');
  assert.ok(ventSeal.getAttribute('stroke-dasharray'), 'open vent seal uses dashed ring');
  assert.equal(doorSeal.getAttribute('data-role'), 'seal-marker');
  assert.equal(doorSeal.getAttribute('data-seal-node'), 'tribute-door');
  assert.equal(doorSeal.getAttribute('data-seal-state'), 'open');
  assert.equal(doorSeal.getAttribute('stroke'), '#f59e0b');
  assert.ok(doorSeal.getAttribute('stroke-dasharray'), 'open door seal uses dashed ring');

  assert.match(legend.allText(), /Vent\/Door Seals: 0\/2/);
  assert.match(legend.allText(), /Queen \(Q\): mouth \[Brood\]/);
  assert.match(legend.allText(), /Brood: 1\/2 alive/);

  // Stage 2: R1, Vent SEALED / Door Open + active thaw + [WEBBED] player badge
  currentStatus.phase = 'R1';
  currentStatus.round = 1;
  currentStatus.seals = {
    vent: { nodeId: 'mouth', sealed: true, sealedBy: 'p1', sealedAt: 1700000100000 },
    door: { nodeId: 'tribute-door', sealed: false, sealedBy: null, sealedAt: null },
    outcome: null,
  };
  currentStatus.thaws = [{ helperId: 'p1', targetId: 'p2', remainingMs: 2500 }];
  currentStatus.players[1].webbed = true;
  await panel.refresh();

  assert.equal(hauntSelect.disabled, true, 'haunt select disabled in R1');
  assert.equal(switchBtn.disabled, true, 'switch button disabled in R1');
  queenTelemetry = container.findByAttr('data-role', 'queen-telemetry');
  assert.match(queenTelemetry.textContent, /Vent \(@mouth\): SEALED/);
  assert.match(queenTelemetry.textContent, /Door \(@tribute-door\): Open/);
  assert.match(queenTelemetry.textContent, /Thaws: 1/);

  ventSeal = svg.findByAttr('data-seal-kind', 'vent');
  doorSeal = svg.findByAttr('data-seal-kind', 'door');
  assert.equal(ventSeal.getAttribute('data-seal-state'), 'sealed');
  assert.equal(ventSeal.getAttribute('stroke'), '#22c55e');
  assert.equal(ventSeal.getAttribute('stroke-dasharray'), null, 'sealed vent uses solid emerald ring');
  assert.equal(doorSeal.getAttribute('data-seal-state'), 'open');
  assert.equal(doorSeal.getAttribute('stroke'), '#f59e0b');
  assert.ok(doorSeal.getAttribute('stroke-dasharray'));
  assert.match(legend.allText(), /Vent\/Door Seals: 1\/2/);

  const webbedBadges = playersBox.findAllByAttr('data-role', 'webbed-badge');
  assert.equal(webbedBadges.length, 1, 'only webbed player shows [WEBBED] badge');
  assert.equal(webbedBadges[0].textContent, '[WEBBED]');
  assert.equal(playersBox.children[0].findAllByAttr('data-role', 'webbed-badge').length, 0);
  assert.equal(playersBox.children[1].findAllByAttr('data-role', 'webbed-badge').length, 1);

  // Stage 3: Both SEALED [QUEEN_VENT_SEALED]
  currentStatus.seals = {
    vent: { nodeId: 'mouth', sealed: true, sealedBy: 'p1', sealedAt: 1700000100000 },
    door: { nodeId: 'tribute-door', sealed: true, sealedBy: 'p2', sealedAt: 1700000150000 },
    outcome: 'QUEEN_VENT_SEALED',
  };
  currentStatus.thaws = [];
  currentStatus.players[1].webbed = false;
  await panel.refresh();

  queenTelemetry = container.findByAttr('data-role', 'queen-telemetry');
  assert.match(queenTelemetry.textContent, /Vent \(@mouth\): SEALED/);
  assert.match(queenTelemetry.textContent, /Door \(@tribute-door\): SEALED/);
  assert.match(queenTelemetry.textContent, /\[QUEEN_VENT_SEALED\]/);
  assert.doesNotMatch(queenTelemetry.textContent, /Thaws:/);

  ventSeal = svg.findByAttr('data-seal-kind', 'vent');
  doorSeal = svg.findByAttr('data-seal-kind', 'door');
  assert.equal(ventSeal.getAttribute('data-seal-state'), 'sealed');
  assert.equal(ventSeal.getAttribute('stroke'), '#22c55e');
  assert.equal(ventSeal.getAttribute('stroke-dasharray'), null);
  assert.equal(doorSeal.getAttribute('data-seal-state'), 'sealed');
  assert.equal(doorSeal.getAttribute('stroke'), '#22c55e');
  assert.equal(doorSeal.getAttribute('stroke-dasharray'), null);
  assert.match(legend.allText(), /Vent\/Door Seals: 2\/2/);
  assert.equal(playersBox.findAllByAttr('data-role', 'webbed-badge').length, 0);

  // Verify every Queen SVG descendant uses SVG_NS and finite numeric coordinates.
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted seals.outcome, seals.vent.nodeId, and scenarioId.
  const xssScenario = '<script>alert("queen-scenario")</script>';
  const xssOutcome = '<img src=x onerror=alert("queen-outcome")>';
  const xssVentNode = '<iframe src="javascript:alert(1)"></iframe>';
  currentStatus.scenarioId = xssScenario;
  currentStatus.seals = {
    vent: { nodeId: xssVentNode, sealed: true, sealedBy: 'p1', sealedAt: 1700000100000 },
    door: { nodeId: 'tribute-door', sealed: true, sealedBy: 'p2', sealedAt: 1700000150000 },
    outcome: xssOutcome,
  };
  await panel.refresh();

  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssScenario), 'scenarioId rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssOutcome), 'seals.outcome rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssVentNode), 'seals.vent.nodeId rendered verbatim in textContent');
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

test('4-haunt LOBBY switcher to Talos H10-01, Talos telemetry progression, 2D SVG Defuse/Ankle overlay, null tributes hiding & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];
  let nextSwitchMode = 200;

  const pkg = {
    roomId: 'talos-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-core', kind: 'surface', label: 'Defuse Console', position: [0, 0, 0] }],
    nodeBindings: [
      { nodeId: 'spine', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'hall', position: [-2.2, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'talos-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    // Omit availableHaunts initially to verify fallback defaults to all 10 haunts
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: pkg.landmarks.length,
    nodeBindingCount: pkg.nodeBindings.length,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', nodeId: 'spine', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Tech', nodeId: 'tribute-door', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'hall', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') {
      return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    }
    if (url === '/api/rooms/talos-room-a/package') {
      return fakeRes(200, pkg, { ETag: '"rev-2-talos0001"' });
    }
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({
        method: init.method || 'GET',
        headers: init.headers || {},
        body: parsedBody,
      });
      if (nextSwitchMode === 403) return fakeRes(403, { error: 'Forbidden: host secret required' });
      if (nextSwitchMode === 409) return fakeRes(409, { error: 'Haunt can only be switched in LOBBY' });
      currentStatus.hauntType = parsedBody.hauntType;
      currentStatus.availableHaunts = ['minotaur', 'dracula', 'queen', 'talos'];
      currentStatus.scenarioId = parsedBody.hauntType === 'talos' ? 'H10-01.talos' : 'minotaur';
      if (parsedBody.hauntType === 'talos') {
        currentStatus.tributes = null;
        currentStatus.boss = {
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
        };
        currentStatus.creature = { nodeId: 'hall', state: 'Patrol' };
        currentStatus.creatures = [
          { id: 'drone-1', nodeId: 'tribute-door', alive: true },
          { id: 'drone-2', nodeId: 'spine', alive: false },
        ];
        currentStatus.attacks = [{ id: 'talos-atk-1', kind: 'talos', targetId: 'p1', hitInMs: 800 }];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, {
    getToken: () => 'ctrl-tok-w8b',
    fetchImpl,
    pollMs: 60000,
    doc,
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const msg = container.findByDataset('unifiedMessage');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  assert.ok(hauntSelect && switchBtn && svg && legend);

  // Fallback availableHaunts includes all 10 haunts; Talos telemetry & markers hidden in Minotaur mode.
  assert.deepEqual(hauntSelect.children.map((o) => o.value), ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow']);
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null);
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'ankle-marker').length, 0);
  assert.equal(svg.findByAttr('data-role', 'boss-glyph').textContent, 'M');
  assert.match(summary.allText(), /Tributes: 0\/10/);

  // Empty secret rejected without POST.
  hauntSelect.value = 'talos';
  secret.value = '   ';
  await switchBtn.onclick();
  assert.equal(switchRequests.length, 0);
  assert.equal(secret.value, '');
  assert.match(msg.textContent, /Enter host secret/i);

  // 403 Forbidden clears secret in finally.
  hauntSelect.value = 'talos';
  secret.value = 'wrong-talos-secret';
  nextSwitchMode = 403;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 403');
  assert.equal(switchRequests.length, 1);
  assert.deepEqual(switchRequests[0].body, { hauntType: 'talos' });
  assert.equal(switchRequests[0].headers['X-Haunt-Host-Secret'], 'wrong-talos-secret');
  assert.match(msg.textContent, /host-only/i);

  // 409 Conflict clears secret in finally.
  hauntSelect.value = 'talos';
  secret.value = 'talos-host-secret';
  nextSwitchMode = 409;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 409');
  assert.match(msg.textContent, /LOBBY only/i);

  // 200 Switch to Talos: clears secret in finally, renders Talos H10-01 telemetry, hides tributes when null.
  hauntSelect.value = 'talos';
  secret.value = 'talos-host-secret';
  nextSwitchMode = 200;
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared on 200');
  assert.equal(switchRequests.at(-1).method, 'POST');
  assert.equal(switchRequests.at(-1).headers['Authorization'], 'Bearer ctrl-tok-w8b');
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'talos-host-secret');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'talos' });
  assert.match(summary.allText(), /Haunt: talos \(H10-01\.talos\)/);
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must hide the Minotaur tributes line');
  assert.equal(container.findByAttr('data-role', 'dracula-telemetry'), null);
  assert.equal(container.findByAttr('data-role', 'queen-telemetry'), null);

  // Stage 1: Active 200/200 Locked
  let talosTelemetry = container.findByAttr('data-role', 'talos-telemetry');
  assert.ok(talosTelemetry, 'Talos telemetry row rendered');
  assert.match(talosTelemetry.textContent, /Talos HP: 200\/200/);
  assert.match(talosTelemetry.textContent, /ACTIVE/);
  assert.match(talosTelemetry.textContent, /Defuse \(@spine\): LOCKED/);
  assert.doesNotMatch(talosTelemetry.textContent, /TALOS_DEFUSED/);

  // SVG markers: boss glyph "T", TALOS label, locked slate dashed defuse ring, amber ankle ring, charge lane, Talos legend.
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'T');
  assert.equal(bossGlyph.getAttribute('data-boss-kind'), 'talos');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'TALOS (Patrol)');

  let defuseMarker = svg.findByAttr('data-role', 'defuse-marker');
  const ankleMarker = svg.findByAttr('data-role', 'ankle-marker');
  assert.ok(defuseMarker && ankleMarker, 'defuse and ankle markers rendered');
  assert.equal(defuseMarker.getAttribute('data-defuse-node'), 'spine');
  assert.equal(defuseMarker.getAttribute('data-defuse-state'), 'locked');
  assert.equal(defuseMarker.getAttribute('stroke'), '#475569');
  assert.ok(defuseMarker.getAttribute('stroke-dasharray'), 'locked defuse core uses dashed ring');
  assert.equal(ankleMarker.getAttribute('data-ankle-node'), 'tribute-door');
  assert.equal(ankleMarker.getAttribute('stroke'), '#f59e0b');

  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'hall');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'spine');

  assert.match(legend.allText(), /Defuse Core/);
  assert.match(legend.allText(), /Ankle Node/);
  assert.match(legend.allText(), /Talos \(T\)/);
  assert.match(legend.allText(), /Drones: 1\/2 alive/);

  // Stage 2: R1, EMP Shutdown Ready (cyan ring)
  currentStatus.phase = 'R1';
  currentStatus.round = 1;
  currentStatus.boss = {
    hp: 150,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    empShutdown: true,
    empRemainingMs: 5200,
    defuseAvailable: true,
    defuseNodeId: 'spine',
    ankleNodeId: 'tribute-door',
    outcome: null,
  };
  await panel.refresh();

  assert.equal(hauntSelect.disabled, true, 'haunt select disabled in R1');
  assert.equal(switchBtn.disabled, true, 'switch button disabled in R1');
  talosTelemetry = container.findByAttr('data-role', 'talos-telemetry');
  assert.match(talosTelemetry.textContent, /Talos HP: 150\/200/);
  assert.match(talosTelemetry.textContent, /EMP SHUTDOWN \(6s\)/);
  assert.match(talosTelemetry.textContent, /Defuse \(@spine\): READY/);
  defuseMarker = svg.findByAttr('data-role', 'defuse-marker');
  assert.equal(defuseMarker.getAttribute('data-defuse-state'), 'ready');
  assert.equal(defuseMarker.getAttribute('stroke'), '#06b6d4');
  assert.equal(defuseMarker.getAttribute('stroke-dasharray'), null);

  // Stage 3: Suppressed Ready (cyan ring)
  currentStatus.boss = {
    hp: 80,
    maxHp: 200,
    suppressed: true,
    suppressedRemainingMs: 3400,
    empShutdown: false,
    empRemainingMs: 0,
    defuseAvailable: true,
    defuseNodeId: 'spine',
    ankleNodeId: 'tribute-door',
    outcome: null,
  };
  await panel.refresh();

  talosTelemetry = container.findByAttr('data-role', 'talos-telemetry');
  assert.match(talosTelemetry.textContent, /Talos HP: 80\/200/);
  assert.match(talosTelemetry.textContent, /SUPPRESSED \(4s\)/);
  assert.match(talosTelemetry.textContent, /Defuse \(@spine\): READY/);
  defuseMarker = svg.findByAttr('data-role', 'defuse-marker');
  assert.equal(defuseMarker.getAttribute('data-defuse-state'), 'ready');
  assert.equal(defuseMarker.getAttribute('stroke'), '#06b6d4');

  // Stage 4: TALOS_DEFUSED (emerald solid ring)
  currentStatus.boss = {
    hp: 0,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    empShutdown: false,
    empRemainingMs: 0,
    defuseAvailable: false,
    defuseNodeId: 'spine',
    ankleNodeId: 'tribute-door',
    outcome: 'TALOS_DEFUSED',
  };
  await panel.refresh();

  talosTelemetry = container.findByAttr('data-role', 'talos-telemetry');
  assert.match(talosTelemetry.textContent, /Talos HP: 0\/200/);
  assert.match(talosTelemetry.textContent, /\[TALOS_DEFUSED\]/);
  defuseMarker = svg.findByAttr('data-role', 'defuse-marker');
  assert.equal(defuseMarker.getAttribute('data-defuse-state'), 'defused');
  assert.equal(defuseMarker.getAttribute('stroke'), '#22c55e');
  assert.equal(defuseMarker.getAttribute('stroke-dasharray'), null, 'defused core uses solid emerald ring');

  // Verify every Talos SVG descendant uses SVG_NS and finite numeric coordinates.
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted boss.outcome, boss.defuseNodeId, boss.ankleNodeId, and scenarioId.
  const xssScenario = '<script>alert("talos-scenario")</script>';
  const xssOutcome = '<img src=x onerror=alert("talos-outcome")>';
  const xssDefuseNode = '<iframe src="javascript:alert(1)"></iframe>';
  const xssAnkleNode = '<svg onload=alert("ankle")></svg>';
  currentStatus.scenarioId = xssScenario;
  currentStatus.boss = {
    hp: 50,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    empShutdown: false,
    empRemainingMs: 0,
    defuseAvailable: true,
    defuseNodeId: xssDefuseNode,
    ankleNodeId: xssAnkleNode,
    outcome: xssOutcome,
  };
  await panel.refresh();

  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssScenario), 'scenarioId rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssOutcome), 'boss.outcome rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssDefuseNode), 'boss.defuseNodeId rendered verbatim in textContent');
  assert.ok(allSummaryText.includes(xssAnkleNode), 'boss.ankleNodeId rendered verbatim in textContent');
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

test('6-haunt switcher & 11-game-type selector (Default, Auto, B0-B10), LOBBY-only locking & switch-haunt payload', async () => {
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];
  let nextSwitchMode = 200;

  const pkg = {
    roomId: 'v7-switcher-room',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'v7-switcher-room',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    availableHaunts: ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned'],
    gameType: 'scavenger_hunt',
    gameTypeName: 'Scavenger Hunt',
    gameTypeWalkLog: 'no walk needed',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 0,
    nodeBindingCount: 2,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', isHost: true, nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'mouth', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/v7-switcher-room/package') return fakeRes(200, pkg, { ETag: '"rev-2-v7switch"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      if (nextSwitchMode === 403) return fakeRes(403, { error: 'Forbidden: host secret required' });
      if (nextSwitchMode === 409) return fakeRes(409, { error: 'LOBBY only' });
      currentStatus.hauntType = parsedBody.hauntType;
      if (parsedBody.gameType === 'auto') {
        currentStatus.gameType = 'red_light_green_light';
        currentStatus.gameTypeName = 'Red Light Green Light';
        currentStatus.gameTypeWalkLog = 'walked +1 mod 11 (minPlayers 4 > 2)';
      } else if (parsedBody.gameType) {
        currentStatus.gameType = parsedBody.gameType;
        currentStatus.gameTypeName = parsedBody.gameType;
        currentStatus.gameTypeWalkLog = 'no walk needed';
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        gameType: currentStatus.gameType,
        gameTypeName: currentStatus.gameTypeName,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-v7sw', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const gameTypeSelect = container.findByAttr('data-role', 'game-type-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const secret = container.findByDataset('unifiedHostSecret');
  const summary = container.findByDataset('unifiedSummary');

  assert.ok(hauntSelect && gameTypeSelect && switchBtn);
  assert.deepEqual(
    hauntSelect.children.map((o) => o.value),
    ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned'],
  );
  assert.deepEqual(
    hauntSelect.children.map((o) => o.textContent),
    ['Minotaur', 'Dracula', 'Queen', 'Talos', 'Golem', 'Drowned'],
  );
  // 2 meta options (default, auto) + 11 locked game types (B0-B10) = 13 options
  assert.equal(gameTypeSelect.children.length, 13);
  assert.equal(gameTypeSelect.children[0].value, 'default');
  assert.equal(gameTypeSelect.children[1].value, 'auto');
  assert.deepEqual(
    gameTypeSelect.children.slice(2).map((o) => o.value),
    [
      'hide_and_seek',
      'sardines',
      'duck_duck_goose',
      'freeze_tag',
      'zombie_lava',
      'scavenger_hunt',
      'obstacle_trap',
      'spreading_gas',
      'tag',
      'mafia',
      'red_light_green_light',
    ],
  );
  assert.equal(gameTypeSelect.value, 'default');
  assert.equal(gameTypeSelect.disabled, false, 'game-type select enabled in LOBBY');

  // Switch with explicit gameType='auto'
  hauntSelect.value = 'golem';
  gameTypeSelect.value = 'auto';
  secret.value = 'v7-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'golem', gameType: 'auto' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'v7-host-secret');
  // Walk note rendered when walked
  assert.match(summary.allText(), /Walk: walked \+1 mod 11/);

  // Switch with explicit B4 zombie_lava
  hauntSelect.value = 'drowned';
  gameTypeSelect.value = 'zombie_lava';
  secret.value = 'v7-host-secret';
  await switchBtn.onclick();
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'drowned', gameType: 'zombie_lava' });

  // Switch with default omits gameType
  hauntSelect.value = 'minotaur';
  gameTypeSelect.value = 'default';
  secret.value = 'v7-host-secret';
  await switchBtn.onclick();
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'minotaur' });

  // Outside LOBBY: both selects and switch button are disabled
  currentStatus.phase = 'R1';
  currentStatus.round = 1;
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true);
  assert.equal(gameTypeSelect.disabled, true);
  assert.equal(switchBtn.disabled, true);

  panel.dispose();
});

test('Golem H8-01 telemetry, "G" glyph, golem-wipe SVG ring, recovery count, Red-Light badge, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');

  const pkg = {
    roomId: 'golem-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-tablet', kind: 'surface', label: 'Clay Tablet', position: [-2.0, 0, -1.5] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'golem-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'golem',
    availableHaunts: ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned'],
    scenarioId: 'H8-01.golem',
    gameType: 'red_light_green_light',
    gameTypeName: 'Red Light Green Light',
    gameTypeWalkLog: 'no walk needed',
    gameTypeState: {
      gameType: 'red_light_green_light',
      gameIndex: 10,
      gameName: 'Red Light Green Light',
      active: true,
      lightState: 'RED',
      lightRemainingMs: 3200,
      hazardNodes: [],
      safeNodes: [],
      trapNodes: [],
      gasNodes: [],
      lavaNodes: [],
      relicNodes: [],
      concealedPlayerIds: [],
      frozenPlayerIds: [],
      zombiePlayerIds: [],
      walkLog: 'no walk needed',
    },
    phase: 'R1',
    round: 1,
    tributes: null,
    // Populate boss alias too to prove Golem is NEVER misclassified as Talos!
    boss: { hp: 140, maxHp: 200, suppressed: false, defuseNodeId: 'hall', ankleNodeId: 'tribute-door' },
    golem: {
      hp: 140,
      maxHp: 200,
      suppressed: false,
      suppressedRemainingMs: 0,
      suppressionWindowDamage: 25,
      suppressionThreshold: 60,
      recoveries: 1,
      maxRecoveries: 3,
      wipeAvailable: false,
      wipeNodeId: 'mouth',
      lightState: 'RED',
      lightRemainingMs: 3200,
      outcome: null,
    },
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 3,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'tribute-door', state: 'Advance' },
    creatures: [{ id: 'clay-1', nodeId: 'hall', alive: true }],
    attacks: [{ id: 'golem-atk-1', kind: 'golem', targetId: 'p1', hitInMs: 700 }],
  };

  const fetchImpl = async (url) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/golem-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-golem"' });
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-golem', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Tributes hidden, Talos telemetry NOT rendered, Golem telemetry rendered
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for Golem');
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Golem must not be misclassified as Talos');
  let golemTel = container.findByAttr('data-role', 'golem-telemetry');
  assert.ok(golemTel);
  assert.match(golemTel.allText(), /Golem HP: 140\/200/);
  assert.match(golemTel.allText(), /ACTIVE/);
  assert.match(golemTel.allText(), /Recoveries: 1\/3/);
  assert.match(golemTel.allText(), /Wipe \(@mouth\): LOCKED/);
  const redBadge = container.findByAttr('data-role', 'golem-light-badge');
  assert.ok(redBadge);
  assert.equal(redBadge.getAttribute('data-light-state'), 'RED');
  assert.match(redBadge.textContent, /RED \(4s\)/);

  // SVG: "G" glyph with data-boss="golem" + golem-wipe ring on mouth
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'G');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'golem');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'GOLEM (Advance)');

  let wipeRing = svg.findByAttr('data-overlay', 'golem-wipe');
  assert.ok(wipeRing, 'golem-wipe SVG ring rendered');
  assert.equal(wipeRing.getAttribute('data-wipe-node'), 'mouth');
  assert.equal(wipeRing.getAttribute('data-wipe-state'), 'locked');
  assert.ok(wipeRing.getAttribute('stroke-dasharray'), 'locked wipe ring is dashed');
  assert.match(legend.allText(), /Golem \(G\)/);
  assert.match(legend.allText(), /Recoveries: 1\/3/);

  // Stage 2: Suppressed + Wipe READY + YELLOW light
  currentStatus.golem = {
    ...currentStatus.golem,
    hp: 60,
    suppressed: true,
    suppressedRemainingMs: 4500,
    recoveries: 2,
    wipeAvailable: true,
    lightState: 'YELLOW',
    lightRemainingMs: 1400,
  };
  await panel.refresh();
  golemTel = container.findByAttr('data-role', 'golem-telemetry');
  assert.match(golemTel.allText(), /SUPPRESSED \(5s\)/);
  assert.match(golemTel.allText(), /Recoveries: 2\/3/);
  assert.match(golemTel.allText(), /Wipe \(@mouth\): READY/);
  assert.equal(container.findByAttr('data-role', 'golem-light-badge').getAttribute('data-light-state'), 'YELLOW');
  wipeRing = svg.findByAttr('data-overlay', 'golem-wipe');
  assert.equal(wipeRing.getAttribute('data-wipe-state'), 'ready');
  assert.equal(wipeRing.getAttribute('stroke-dasharray'), null);

  // Stage 3: GOLEM_WIPED + GREEN light + XSS payload in outcome/wipeNodeId
  const xssOutcome = '<img src=x onerror=alert("golem")>';
  currentStatus.golem = {
    ...currentStatus.golem,
    hp: 0,
    suppressed: false,
    wipeAvailable: false,
    lightState: 'GREEN',
    lightRemainingMs: 6000,
    outcome: 'GOLEM_WIPED',
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'golem-telemetry').allText(), /Wipe \(@mouth\): WIPED/);
  assert.equal(svg.findByAttr('data-overlay', 'golem-wipe').getAttribute('data-wipe-state'), 'wiped');
  assert.equal(container.findByAttr('data-role', 'golem-light-badge').getAttribute('data-light-state'), 'GREEN');

  currentStatus.golem.outcome = xssOutcome;
  await panel.refresh();
  assert.ok(summary.allText().includes(xssOutcome));
  assert.equal(container.allDescendants().filter((el) => el.tagName === 'IMG').length, 0);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
  }

  panel.dispose();
});

test('Drowned H4-03 telemetry, "D" glyph, flood-node & salt/pour/place SVG rings, water level, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');

  const pkg = {
    roomId: 'drowned-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.2, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.2, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'corner-b', position: [-2.0, 0, 1.8], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'drowned-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'drowned',
    availableHaunts: ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned'],
    scenarioId: 'H4-03.drowned',
    gameType: 'spreading_gas',
    gameTypeName: 'Spreading Gas',
    phase: 'R2',
    round: 2,
    tributes: null,
    flood: {
      waterLevel: 3,
      maxWaterLevel: 5,
      floodedNodes: ['hall', 'mouth'],
      timerRemainingMs: 42300,
      salted: true,
      saltedBy: 'p1',
      poured: true,
      pouredBy: 'p2',
      relicCarriedBy: 'p1',
      relicNodeId: 'hall',
      placed: false,
      saltNodeId: 'tribute-door',
      pourNodeId: 'mouth',
      placeNodeId: 'corner-b',
      outcome: null,
    },
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 0,
    nodeBindingCount: 4,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Diver', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'corner-b', state: 'Surge' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/drowned-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-drowned"' });
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-drowned', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Tributes hidden; Drowned telemetry rendered
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for Drowned');
  const drownedTel = container.findByAttr('data-role', 'drowned-telemetry');
  assert.ok(drownedTel);
  assert.match(drownedTel.allText(), /Water Level: 3\/5/);
  assert.match(drownedTel.allText(), /Finale Timer: 43s/);
  assert.match(container.findByAttr('data-role', 'drowned-salt-badge').textContent, /SALTED/);
  assert.match(container.findByAttr('data-role', 'drowned-pour-badge').textContent, /POURED/);
  assert.match(container.findByAttr('data-role', 'drowned-relic-badge').textContent, /RELIC: p1/);

  // SVG: "D" glyph with data-boss="drowned", 2 flood-node rings, salt/pour/place rings
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'D');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'drowned');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'DROWNED (Surge)');

  const floodRings = svg.findAllByAttr('data-overlay', 'flood-node');
  assert.equal(floodRings.length, 2);
  assert.deepEqual(
    floodRings.map((el) => el.getAttribute('data-node-id')),
    ['hall', 'mouth'],
  );

  const saltRing = svg.findByAttr('data-overlay', 'drowned-salt');
  const pourRing = svg.findByAttr('data-overlay', 'drowned-pour');
  const placeRing = svg.findByAttr('data-overlay', 'drowned-place');
  assert.ok(saltRing && pourRing && placeRing);
  assert.equal(saltRing.getAttribute('data-node-id'), 'tribute-door');
  assert.equal(saltRing.getAttribute('data-state'), 'salted');
  assert.equal(pourRing.getAttribute('data-node-id'), 'mouth');
  assert.equal(pourRing.getAttribute('data-state'), 'poured');
  assert.equal(placeRing.getAttribute('data-node-id'), 'corner-b');
  assert.equal(placeRing.getAttribute('data-state'), 'open');
  assert.match(legend.allText(), /Water: 3\/5/);
  assert.match(legend.allText(), /Drowned \(D\)/);

  // Place relic + XSS safety on outcome/relicCarriedBy
  const xssOutcome = '<script>alert("flood")</script>';
  currentStatus.flood.placed = true;
  currentStatus.flood.outcome = xssOutcome;
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'drowned-place-badge').textContent, /PLACED/);
  assert.equal(svg.findByAttr('data-overlay', 'drowned-place').getAttribute('data-state'), 'placed');
  assert.ok(summary.allText().includes(xssOutcome));
  assert.equal(container.allDescendants().filter((el) => el.tagName === 'SCRIPT').length, 0);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
  }

  panel.dispose();
});

test('Universal Game-Type SVG rings (gt-lava, gt-gas, gt-trap, gt-relic), player state badges & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const xssName = '<img src=x onerror=alert("gt")>';
  const xssWalk = '<script>alert("walk")</script>';

  const pkg = {
    roomId: 'gt-overlay-room',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.0, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'corner-b', position: [-2.0, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'gt-overlay-room',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    gameType: 'zombie_lava',
    gameTypeName: xssName,
    gameTypeWalkLog: xssWalk,
    gameTypeState: {
      gameType: 'zombie_lava',
      gameIndex: 4,
      gameName: xssName,
      active: true,
      lightState: 'YELLOW',
      lightRemainingMs: 1800,
      hazardNodes: ['hall', 'mouth', 'tribute-door'],
      safeNodes: ['corner-b'],
      lavaNodes: ['hall'],
      gasNodes: ['mouth'],
      trapNodes: ['tribute-door'],
      relicNodes: ['corner-b'],
      concealedPlayerIds: ['p1'],
      frozenPlayerIds: ['p2'],
      itPlayerId: 'p3',
      zombiePlayerIds: ['p4'],
      gooseTargetId: 'p1',
      meetingActive: true,
      sabotageCount: 2,
      walkLog: xssWalk,
    },
    phase: 'R1',
    round: 1,
    tributes: { delivered: 1, target: 10 },
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 0,
    nodeBindingCount: 4,
    connectedClients: 4,
    players: [
      { id: 'p1', name: xssName, isHost: true, nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Frost', nodeId: 'mouth', connected: true, downed: false, webbed: true, trackingState: 'tracking', trackingImmune: false },
      { id: 'p3', name: 'Runner', nodeId: 'tribute-door', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p4', name: 'Infected', nodeId: 'corner-b', connected: true, downed: true, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'hall', state: 'Chase' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/gt-overlay-room/package') return fakeRes(200, pkg, { ETag: '"rev-2-gt"' });
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-gt', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const playersBox = container.findByDataset('unifiedPlayers');
  const svg = container.findByAttr('data-role', 'unified-map-svg');

  // Game-type telemetry badges rendered via textContent
  const gtTel = container.findByAttr('data-role', 'game-type-telemetry');
  assert.ok(gtTel);
  assert.ok(gtTel.allText().includes(xssName), 'gameTypeName rendered verbatim in textContent');
  assert.ok(gtTel.allText().includes(xssWalk), 'walkLog rendered verbatim in textContent');
  assert.match(container.findByAttr('data-role', 'game-light-badge').textContent, /YELLOW \(2s\)/);
  assert.match(container.findByAttr('data-role', 'game-hazard-badge').textContent, /Hazards: 3/);
  assert.match(container.findByAttr('data-role', 'game-relic-badge').textContent, /Relics: 1/);

  // Player roster badges: [HOST], [CONCEALED], [GOOSE], [FROZEN], [WEBBED], [IT], [ZOMBIE], downed
  const pText = playersBox.allText();
  assert.match(pText, /\[HOST\]/);
  assert.match(pText, /\[CONCEALED\]/);
  assert.match(pText, /\[GOOSE\]/);
  assert.match(pText, /\[FROZEN\]/);
  assert.match(pText, /\[WEBBED\]/);
  assert.match(pText, /\[IT\]/);
  assert.match(pText, /\[ZOMBIE\]/);
  assert.match(pText, /downed/);
  assert.ok(pText.includes(xssName));

  // Universal SVG rings: gt-lava, gt-gas, gt-trap, gt-relic
  const lava = svg.findByAttr('data-overlay', 'gt-lava');
  const gas = svg.findByAttr('data-overlay', 'gt-gas');
  const trap = svg.findByAttr('data-overlay', 'gt-trap');
  const relic = svg.findByAttr('data-overlay', 'gt-relic');
  assert.ok(lava && gas && trap && relic, 'all 4 game-type SVG overlays rendered');
  assert.equal(lava.getAttribute('data-node-id'), 'hall');
  assert.equal(gas.getAttribute('data-node-id'), 'mouth');
  assert.equal(trap.getAttribute('data-node-id'), 'tribute-door');
  assert.equal(relic.getAttribute('data-node-id'), 'corner-b');

  // XSS safety + SVG namespace check
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.doesNotMatch(summary.allText().toLowerCase(), /traitor/);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
  }

  panel.dispose();
});

test('8-haunt LOBBY switcher to Humming Clown H0-03, Clown telemetry, "C" glyph, clown-strike SVG ring, Humming Throw badge, non-Talos classification, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];

  const pkg = {
    roomId: 'clown-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-stage', kind: 'surface', label: 'Center Ring', position: [-2.0, 0, -1.5] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'clown-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    // Omit availableHaunts initially to verify default fallback includes all 10 haunts
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    clown: null,
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 3,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Host', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'tribute-door', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/clown-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-clown"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      currentStatus.hauntType = parsedBody.hauntType;
      currentStatus.availableHaunts = ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf'];
      if (parsedBody.hauntType === 'clown') {
        currentStatus.scenarioId = 'H0-03.humming-clown';
        currentStatus.tributes = null;
        // Include boss compatibility alias too to prove Clown is NEVER misclassified as Talos!
        currentStatus.boss = {
          hp: 160,
          maxHp: 200,
          suppressed: false,
          suppressedRemainingMs: 0,
          hitsLanded: 1,
          hitsRequired: 3,
          strikeAvailable: false,
          strikeNodeId: 'mouth',
          outcome: null,
        };
        currentStatus.clown = {
          hp: 160,
          maxHp: 200,
          suppressed: false,
          suppressedRemainingMs: 0,
          suppressionWindowDamage: 30,
          suppressionThreshold: 50,
          hitsLanded: 1,
          hitsRequired: 3,
          strikeAvailable: false,
          strikeNodeId: 'mouth',
          activeThrow: { id: 'thr-1', targetId: 'p1', startedAt: 1000, hitAt: 1900, remainingMs: 900 },
          outcome: null,
        };
        currentStatus.creature = { nodeId: 'tribute-door', state: 'Chase' };
        currentStatus.creatures = [{ id: 'stalker-1', nodeId: 'hall', alive: true }];
        currentStatus.attacks = [{ id: 'clown-atk-1', kind: 'clown', targetId: 'p1', hitInMs: 900 }];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-clown', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Verify default 10-haunt fallback options and labels
  assert.deepEqual(
    hauntSelect.children.map((o) => o.value),
    ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow'],
  );
  assert.deepEqual(
    hauntSelect.children.map((o) => o.textContent),
    ['Minotaur', 'Dracula', 'Queen', 'Talos', 'Golem', 'Drowned', 'Clown', 'Werewolf', 'Cerberus', 'Fairy Queen', 'Demon Lord', 'Jotunn Troll', 'Guardian Wakes', 'The Flood', 'Hulking Brute', 'Speak the Name', 'La Llorona', 'Leviathan', 'Reptilian Hunter', 'The Darkness', 'Pharaoh', 'Mech', 'The Hanged', 'Kraken', 'Shoggoth', 'Camazotz', 'The Moult', 'Star-spawn', 'Smoke in the Lamp', 'Deep One', 'Android Mimic', 'The Spitter', 'Crimson Jack', 'Scarecrow'],
  );
  assert.equal(container.findByAttr('data-role', 'clown-telemetry'), null);

  // Switch to Clown in LOBBY
  hauntSelect.value = 'clown';
  secret.value = 'clown-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'clown' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'clown-host-secret');
  assert.match(summary.allText(), /Haunt: clown \(H0-03\.humming-clown\)/);

  // Tributes hidden, Talos telemetry/markers NEVER rendered for Clown
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for Clown');
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Clown must not be misclassified as Talos');
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'ankle-marker').length, 0);

  // Stage 1: Active, Locked, Active Humming Throw
  let clownTel = container.findByAttr('data-role', 'clown-telemetry');
  assert.ok(clownTel, 'clown-telemetry row rendered');
  assert.match(clownTel.allText(), /Clown HP: 160\/200/);
  assert.match(clownTel.allText(), /ACTIVE/);
  assert.match(clownTel.allText(), /Strikes: 1\/3/);
  assert.match(clownTel.allText(), /Strike \(@mouth\): LOCKED/);
  let throwBadge = container.findByAttr('data-role', 'clown-throw-badge');
  assert.ok(throwBadge);
  assert.equal(throwBadge.getAttribute('data-throw-active'), 'true');
  assert.equal(throwBadge.textContent, 'HUMMING THROW -> p1 (1s)');

  // SVG: "C" glyph with data-boss="clown", CLOWN label, amber dashed locked clown-strike ring, charge lane
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'C');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'clown');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'CLOWN (Chase)');

  let strikeRing = svg.findByAttr('data-overlay', 'clown-strike');
  assert.ok(strikeRing, 'clown-strike SVG ring rendered');
  assert.equal(strikeRing.getAttribute('data-strike-node'), 'mouth');
  assert.equal(strikeRing.getAttribute('data-strike-state'), 'locked');
  assert.equal(strikeRing.getAttribute('stroke'), '#f59e0b');
  assert.ok(strikeRing.getAttribute('stroke-dasharray'), 'locked clown strike ring uses dashed stroke');
  assert.equal(strikeRing.getAttribute('class'), null);

  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'tribute-door');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'hall');
  assert.match(legend.allText(), /Clown \(C\)/);
  assert.match(legend.allText(), /Strikes: 1\/3/);

  // Stage 2: R3 Suppressed + Strike READY (emerald pulsing) + NO THROW
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.clown = {
    ...currentStatus.clown,
    hp: 90,
    suppressed: true,
    suppressedRemainingMs: 7400,
    hitsLanded: 2,
    strikeAvailable: true,
    activeThrow: null,
  };
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true, 'haunt select disabled outside LOBBY');
  assert.equal(switchBtn.disabled, true, 'switch button disabled outside LOBBY');

  clownTel = container.findByAttr('data-role', 'clown-telemetry');
  assert.match(clownTel.allText(), /Clown HP: 90\/200/);
  assert.match(clownTel.allText(), /SUPPRESSED \(8s\)/);
  assert.match(clownTel.allText(), /Strikes: 2\/3/);
  assert.match(clownTel.allText(), /Strike \(@mouth\): READY/);
  throwBadge = container.findByAttr('data-role', 'clown-throw-badge');
  assert.equal(throwBadge.getAttribute('data-throw-active'), 'false');
  assert.equal(throwBadge.textContent, 'NO THROW');

  strikeRing = svg.findByAttr('data-overlay', 'clown-strike');
  assert.equal(strikeRing.getAttribute('data-strike-state'), 'ready');
  assert.equal(strikeRing.getAttribute('stroke'), '#10b981');
  assert.equal(strikeRing.getAttribute('stroke-dasharray'), null);
  assert.equal(strikeRing.getAttribute('class'), 'ub-pulse', 'ready clown strike ring pulses emerald');

  // Stage 3: CLOWN_BANISHED (gold solid ring)
  currentStatus.clown = {
    ...currentStatus.clown,
    hp: 0,
    suppressed: false,
    suppressedRemainingMs: 0,
    hitsLanded: 3,
    strikeAvailable: false,
    activeThrow: null,
    outcome: 'CLOWN_BANISHED',
  };
  await panel.refresh();
  clownTel = container.findByAttr('data-role', 'clown-telemetry');
  assert.match(clownTel.allText(), /Strikes: 3\/3/);
  assert.match(clownTel.allText(), /Strike \(@mouth\): BANISHED/);
  assert.match(clownTel.allText(), /\[CLOWN_BANISHED\]/);
  strikeRing = svg.findByAttr('data-overlay', 'clown-strike');
  assert.equal(strikeRing.getAttribute('data-strike-state'), 'banished');
  assert.equal(strikeRing.getAttribute('stroke'), '#eab308');
  assert.equal(strikeRing.getAttribute('stroke-dasharray'), null);
  assert.equal(strikeRing.getAttribute('class'), null);

  // Verify SVG_NS and finite numeric attrs
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted activeThrow.targetId, clown.outcome, strikeNodeId, scenarioId
  const xssTarget = '<img src=x onerror=alert("throw")>';
  const xssOutcome = '<script>alert("clown-outcome")</script>';
  const xssNode = '<iframe src="javascript:alert(1)"></iframe>';
  currentStatus.scenarioId = '<svg onload=alert("clown-scen")></svg>';
  currentStatus.clown = {
    ...currentStatus.clown,
    strikeNodeId: xssNode,
    activeThrow: { id: 'thr-xss', targetId: xssTarget, remainingMs: 500 },
    outcome: xssOutcome,
  };
  await panel.refresh();
  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssTarget));
  assert.ok(allSummaryText.includes(xssOutcome));
  assert.ok(allSummaryText.includes(xssNode));
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

test('Werewolf H6-03 telemetry, "W" glyph, werewolf-restraint SVG ring, Stun/Calm/Dual-Hold/Silver-Stake badges, non-Talos classification, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];

  const pkg = {
    roomId: 'werewolf-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-circle', kind: 'surface', label: 'Silver Circle', position: [-2.0, 0, -1.5] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'werewolf-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    availableHaunts: ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf'],
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    werewolf: null,
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 3,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'HunterA', nodeId: 'mouth', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'HunterB', nodeId: 'mouth', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'tribute-door', state: 'Prowl' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/werewolf-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-wolf"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      currentStatus.hauntType = parsedBody.hauntType;
      if (parsedBody.hauntType === 'werewolf') {
        currentStatus.scenarioId = 'H6-03.werewolf-restraint';
        currentStatus.tributes = null;
        // Include boss compatibility alias too to prove Werewolf is NEVER misclassified as Talos!
        currentStatus.boss = {
          hp: 200,
          maxHp: 200,
          silverStunned: false,
          calmed: false,
          restraintAvailable: false,
          restraintNodeId: 'mouth',
          outcome: null,
        };
        currentStatus.werewolf = {
          hp: 200,
          maxHp: 200,
          silverStunned: false,
          silverStunRemainingMs: 0,
          stunWindowDamage: 0,
          stunThreshold: 50,
          calmed: false,
          calmRemainingMs: 0,
          silverHitsLanded: 0,
          silverHitsRequired: 3,
          restraintAvailable: false,
          restraintNodeId: 'mouth',
          holdAPlayerId: null,
          holdBPlayerId: null,
          dualHoldOverlapMs: 0,
          totalRestraintMs: 4000,
          outcome: null,
        };
        currentStatus.creature = { nodeId: 'tribute-door', state: 'Prowl' };
        currentStatus.creatures = [{ id: 'hound-01', nodeId: 'hall', alive: true }];
        currentStatus.attacks = [{ id: 'wolf-atk-1', kind: 'werewolf', targetId: 'p1', hitInMs: 1100 }];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-wolf', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Switch to Werewolf in LOBBY
  hauntSelect.value = 'werewolf';
  secret.value = 'wolf-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'werewolf' });
  assert.match(summary.allText(), /Haunt: werewolf \(H6-03\.werewolf-restraint\)/);

  // Tributes hidden, Talos telemetry/markers NEVER rendered for Werewolf
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for Werewolf');
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Werewolf must not be misclassified as Talos');
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'ankle-marker').length, 0);

  // Stage 1: PROWLING, LOCKED (amber dashed ring), 0/3 Silver Stakes
  let wolfTel = container.findByAttr('data-role', 'werewolf-telemetry');
  assert.ok(wolfTel, 'werewolf-telemetry row rendered');
  assert.match(wolfTel.allText(), /Werewolf HP: 200\/200/);
  assert.match(wolfTel.allText(), /Restraint \(@mouth\): LOCKED/);
  assert.equal(container.findByAttr('data-role', 'werewolf-state-badge').textContent, 'PROWLING');
  assert.equal(container.findByAttr('data-role', 'werewolf-silver-badge').textContent, 'Silver Stakes: 0/3');
  assert.match(container.findByAttr('data-role', 'werewolf-restraint-badge').textContent, /Holds: — \+ — \(0s\/4s\) LOCKED/);

  // SVG: "W" glyph with data-boss="werewolf", WEREWOLF label, amber dashed locked restraint ring, charge lane
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'W');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'werewolf');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'WEREWOLF (Prowl)');

  let restraintRing = svg.findByAttr('data-overlay', 'werewolf-restraint');
  assert.ok(restraintRing, 'werewolf-restraint SVG ring rendered');
  assert.equal(restraintRing.getAttribute('data-restraint-node'), 'mouth');
  assert.equal(restraintRing.getAttribute('data-restraint-state'), 'locked');
  assert.equal(restraintRing.getAttribute('stroke'), '#f59e0b');
  assert.ok(restraintRing.getAttribute('stroke-dasharray'), 'locked werewolf restraint ring uses dashed stroke');
  assert.match(legend.allText(), /Werewolf \(W\)/);
  assert.match(legend.allText(), /Silver Stakes: 0\/3/);

  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'tribute-door');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'mouth');

  // Stage 2: SILVER STUNNED (cyan ring), 2/3 Silver Stakes
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.werewolf = {
    ...currentStatus.werewolf,
    hp: 110,
    silverStunned: true,
    silverStunRemainingMs: 9600,
    silverHitsLanded: 2,
    calmed: false,
    restraintAvailable: false,
  };
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'werewolf-state-badge'), null);
  assert.equal(container.findByAttr('data-role', 'werewolf-stun-badge').textContent, 'SILVER STUNNED 10s');
  assert.equal(container.findByAttr('data-role', 'werewolf-silver-badge').textContent, 'Silver Stakes: 2/3');
  restraintRing = svg.findByAttr('data-overlay', 'werewolf-restraint');
  assert.equal(restraintRing.getAttribute('data-restraint-state'), 'stunned');
  assert.equal(restraintRing.getAttribute('stroke'), '#06b6d4');
  assert.equal(restraintRing.getAttribute('stroke-dasharray'), null);

  // Stage 3: CALMED & Restraint READY (emerald pulsing ring), Dual Holds p1 + p2 (2.5s/4s)
  currentStatus.werewolf = {
    ...currentStatus.werewolf,
    silverStunned: true,
    silverStunRemainingMs: 8200,
    calmed: true,
    calmRemainingMs: 10500,
    restraintAvailable: true,
    holdAPlayerId: 'p1',
    holdBPlayerId: 'p2',
    dualHoldOverlapMs: 2500,
    totalRestraintMs: 4000,
  };
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'werewolf-stun-badge').textContent, 'SILVER STUNNED 9s');
  assert.equal(container.findByAttr('data-role', 'werewolf-calm-badge').textContent, 'CALMED 11s');
  assert.equal(
    container.findByAttr('data-role', 'werewolf-restraint-badge').textContent,
    'Holds: p1 + p2 (2.5s/4s) READY',
  );
  restraintRing = svg.findByAttr('data-overlay', 'werewolf-restraint');
  assert.equal(restraintRing.getAttribute('data-restraint-state'), 'ready');
  assert.equal(restraintRing.getAttribute('stroke'), '#10b981');
  assert.equal(restraintRing.getAttribute('stroke-dasharray'), null);
  assert.equal(restraintRing.getAttribute('class'), 'ub-pulse');

  // Stage 4A: WEREWOLF_RESTRAINED win (gold solid ring)
  currentStatus.werewolf = {
    ...currentStatus.werewolf,
    silverStunned: false,
    calmed: false,
    restraintAvailable: false,
    dualHoldOverlapMs: 4000,
    outcome: 'WEREWOLF_RESTRAINED',
  };
  await panel.refresh();
  wolfTel = container.findByAttr('data-role', 'werewolf-telemetry');
  assert.match(wolfTel.allText(), /Restraint \(@mouth\): RESTRAINED/);
  assert.match(wolfTel.allText(), /\[WEREWOLF_RESTRAINED\]/);
  assert.match(container.findByAttr('data-role', 'werewolf-restraint-badge').textContent, /4s\/4s\) RESTRAINED/);
  restraintRing = svg.findByAttr('data-overlay', 'werewolf-restraint');
  assert.equal(restraintRing.getAttribute('data-restraint-state'), 'won');
  assert.equal(restraintRing.getAttribute('stroke'), '#eab308');
  assert.equal(restraintRing.getAttribute('class'), null);

  // Stage 4B: WEREWOLF_SILVER_FELLED alternate win (gold solid ring)
  currentStatus.werewolf = {
    ...currentStatus.werewolf,
    hp: 0,
    silverHitsLanded: 3,
    holdAPlayerId: null,
    holdBPlayerId: null,
    dualHoldOverlapMs: 0,
    outcome: 'WEREWOLF_SILVER_FELLED',
  };
  await panel.refresh();
  wolfTel = container.findByAttr('data-role', 'werewolf-telemetry');
  assert.match(wolfTel.allText(), /Restraint \(@mouth\): SILVER FELLED/);
  assert.match(wolfTel.allText(), /\[WEREWOLF_SILVER_FELLED\]/);
  assert.equal(container.findByAttr('data-role', 'werewolf-silver-badge').textContent, 'Silver Stakes: 3/3');
  assert.match(container.findByAttr('data-role', 'werewolf-restraint-badge').textContent, /SILVER FELLED/);
  restraintRing = svg.findByAttr('data-overlay', 'werewolf-restraint');
  assert.equal(restraintRing.getAttribute('data-restraint-state'), 'won');
  assert.equal(restraintRing.getAttribute('stroke'), '#eab308');

  // Verify SVG_NS and finite numeric attrs
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted holdAPlayerId, holdBPlayerId, restraintNodeId, outcome, scenarioId
  const xssHoldA = '<img src=x onerror=alert("holdA")>';
  const xssHoldB = '<script>alert("holdB")</script>';
  const xssOutcome = '<iframe src="javascript:alert(1)"></iframe>';
  currentStatus.scenarioId = '<script>alert("wolf-scen")</script>';
  currentStatus.werewolf = {
    ...currentStatus.werewolf,
    holdAPlayerId: xssHoldA,
    holdBPlayerId: xssHoldB,
    outcome: xssOutcome,
  };
  await panel.refresh();
  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssHoldA));
  assert.ok(allSummaryText.includes(xssHoldB));
  assert.ok(allSummaryText.includes(xssOutcome));
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

test('10-haunt LOBBY switcher to Cerberus H5-03, Cerberus telemetry, "H" glyph, cerberus-gate & cerberus-mirror SVG rings, Mark Tags, Gate/Banish states, non-Talos classification, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];

  const pkg = {
    roomId: 'cerberus-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-gate', kind: 'door', label: 'Underworld Gate', position: [2.4, 0, 1.4] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'spine', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'tribute-door', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'cerberus-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    // Omit availableHaunts initially to verify default 10-haunt fallback
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    cerberus: null,
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 3,
    connectedClients: 2,
    players: [
      { id: 'p1', name: 'Bearer', nodeId: 'tribute-door', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'Witness', nodeId: 'spine', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'hall', state: 'Guard' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/cerberus-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-cerb"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      currentStatus.hauntType = parsedBody.hauntType;
      currentStatus.availableHaunts = ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy'];
      if (parsedBody.hauntType === 'cerberus') {
        currentStatus.scenarioId = 'H5-03.cerberus-gate';
        currentStatus.tributes = null;
        // Include boss compatibility alias too to prove Cerberus is NEVER misclassified as Talos!
        currentStatus.boss = {
          hp: 180,
          maxHp: 200,
          suppressed: false,
          suppressedRemainingMs: 0,
          tributeNodeId: 'tribute-door',
          mirrorNodeId: 'spine',
          outcome: null,
        };
        currentStatus.cerberus = {
          hp: 180,
          maxHp: 200,
          suppressed: false,
          suppressedRemainingMs: 0,
          suppressionWindowDamage: 20,
          suppressionThreshold: 50,
          tributesDelivered: 1,
          tributesRequired: 3,
          markTags: 1,
          maxMarkTags: 3,
          trueNameSpoken: false,
          gateReady: false,
          allLivingAtGate: false,
          mirrorAvailable: false,
          tributeNodeId: 'tribute-door',
          mirrorNodeId: 'spine',
          outcome: null,
        };
        currentStatus.creature = { nodeId: 'hall', state: 'Prowl' };
        currentStatus.creatures = [{ id: 'pup-1', nodeId: 'spine', alive: true }];
        currentStatus.attacks = [{ id: 'cerb-atk-1', kind: 'cerberus', targetId: 'p1', hitInMs: 900 }];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-cerb', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Verify default 10-haunt fallback options and labels
  assert.deepEqual(
    hauntSelect.children.map((o) => o.value),
    ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow'],
  );
  assert.deepEqual(
    hauntSelect.children.map((o) => o.textContent),
    ['Minotaur', 'Dracula', 'Queen', 'Talos', 'Golem', 'Drowned', 'Clown', 'Werewolf', 'Cerberus', 'Fairy Queen', 'Demon Lord', 'Jotunn Troll', 'Guardian Wakes', 'The Flood', 'Hulking Brute', 'Speak the Name', 'La Llorona', 'Leviathan', 'Reptilian Hunter', 'The Darkness', 'Pharaoh', 'Mech', 'The Hanged', 'Kraken', 'Shoggoth', 'Camazotz', 'The Moult', 'Star-spawn', 'Smoke in the Lamp', 'Deep One', 'Android Mimic', 'The Spitter', 'Crimson Jack', 'Scarecrow'],
  );
  assert.equal(container.findByAttr('data-role', 'cerberus-telemetry'), null);

  // Switch to Cerberus in LOBBY
  hauntSelect.value = 'cerberus';
  secret.value = 'cerb-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'cerberus' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'cerb-host-secret');
  assert.match(summary.allText(), /Haunt: cerberus \(H5-03\.cerberus-gate\)/);

  // Tributes hidden (Minotaur tributes line), Talos telemetry/markers NEVER rendered for Cerberus
  assert.equal(
    summary.children.some((el) => el.textContent.startsWith('Tributes:')),
    false,
    'tributes === null must hide the Minotaur tributes line',
  );
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Cerberus must not be misclassified as Talos');
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'ankle-marker').length, 0);

  // Stage 1: Active, Locked Gate & Mirror, 1/3 Obol Tributes, 1/3 Mark Tags
  let cerbTel = container.findByAttr('data-role', 'cerberus-telemetry');
  assert.ok(cerbTel, 'cerberus-telemetry row rendered');
  assert.match(cerbTel.allText(), /Cerberus HP: 180\/200/);
  assert.match(cerbTel.allText(), /ACTIVE/);
  assert.match(cerbTel.allText(), /Obol Tributes: 1\/3/);
  assert.match(cerbTel.allText(), /Gate \(@tribute-door\): LOCKED/);
  assert.equal(container.findByAttr('data-role', 'cerberus-marks-badge').textContent, 'Mark Tags: 1/3');
  assert.equal(container.findByAttr('data-role', 'cerberus-truename-badge').textContent, 'AWAITING TRUE NAME');
  assert.equal(container.findByAttr('data-role', 'cerberus-mirror-badge').textContent, 'Mirror (@spine): MIRROR LOCKED');

  // SVG: "H" glyph with data-boss="cerberus", CERBERUS label, cerberus-gate & cerberus-mirror rings, charge lane
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'H');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'cerberus');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'CERBERUS (Prowl)');

  let gateRing = svg.findByAttr('data-overlay', 'cerberus-gate');
  let mirrorRing = svg.findByAttr('data-overlay', 'cerberus-mirror');
  assert.ok(gateRing && mirrorRing, 'cerberus-gate and cerberus-mirror SVG rings rendered');
  assert.equal(gateRing.getAttribute('data-node-id'), 'tribute-door');
  assert.equal(gateRing.getAttribute('data-gate-state'), 'locked');
  assert.ok(gateRing.getAttribute('stroke-dasharray'), 'locked gate ring is dashed');
  assert.equal(mirrorRing.getAttribute('data-node-id'), 'spine');
  assert.equal(mirrorRing.getAttribute('data-mirror-state'), 'locked');
  assert.ok(mirrorRing.getAttribute('stroke-dasharray'), 'locked mirror ring is dashed');

  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'hall');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'tribute-door');
  assert.match(legend.allText(), /Cerberus \(H\)/);
  assert.match(legend.allText(), /Obol Tributes: 1\/3/);
  assert.match(legend.allText(), /Mark Tags: 1\/3/);

  // Stage 2: R3 Suppressed + True Name Spoken + Mirror READY + 3/3 Tributes (GATHER AT GATE)
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    hp: 95,
    suppressed: true,
    suppressedRemainingMs: 5400,
    tributesDelivered: 3,
    markTags: 2,
    trueNameSpoken: true,
    gateReady: true,
    allLivingAtGate: false,
    mirrorAvailable: true,
  };
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true, 'haunt select disabled outside LOBBY');
  assert.equal(switchBtn.disabled, true, 'switch button disabled outside LOBBY');

  cerbTel = container.findByAttr('data-role', 'cerberus-telemetry');
  assert.match(cerbTel.allText(), /Cerberus HP: 95\/200/);
  assert.match(cerbTel.allText(), /SUPPRESSED \(6s\)/);
  assert.match(cerbTel.allText(), /Obol Tributes: 3\/3/);
  assert.match(cerbTel.allText(), /GATHER AT GATE/);
  assert.equal(container.findByAttr('data-role', 'cerberus-marks-badge').textContent, 'Mark Tags: 2/3');
  assert.equal(container.findByAttr('data-role', 'cerberus-truename-badge').textContent, 'TRUE NAME SPOKEN');
  assert.equal(container.findByAttr('data-role', 'cerberus-mirror-badge').textContent, 'Mirror (@spine): MIRROR READY');

  gateRing = svg.findByAttr('data-overlay', 'cerberus-gate');
  mirrorRing = svg.findByAttr('data-overlay', 'cerberus-mirror');
  assert.equal(gateRing.getAttribute('data-gate-state'), 'gather');
  assert.equal(gateRing.getAttribute('stroke'), '#06b6d4');
  assert.equal(mirrorRing.getAttribute('data-mirror-state'), 'ready');
  assert.equal(mirrorRing.getAttribute('stroke'), '#10b981');
  assert.equal(mirrorRing.getAttribute('class'), 'ub-pulse');

  // Stage 3: All living at gate -> GATE READY (emerald pulsing)
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    allLivingAtGate: true,
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'cerberus-telemetry').allText(), /GATE READY/);
  gateRing = svg.findByAttr('data-overlay', 'cerberus-gate');
  assert.equal(gateRing.getAttribute('data-gate-state'), 'ready');
  assert.equal(gateRing.getAttribute('stroke'), '#10b981');
  assert.equal(gateRing.getAttribute('class'), 'ub-pulse');

  // Stage 4A: CERBERUS_GATE_PASSED win (gold solid gate ring)
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    suppressed: false,
    gateReady: false,
    mirrorAvailable: false,
    outcome: 'CERBERUS_GATE_PASSED',
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'cerberus-telemetry').allText(), /PASSED/);
  assert.match(container.findByAttr('data-role', 'cerberus-telemetry').allText(), /\[CERBERUS_GATE_PASSED\]/);
  gateRing = svg.findByAttr('data-overlay', 'cerberus-gate');
  assert.equal(gateRing.getAttribute('data-gate-state'), 'passed');
  assert.equal(gateRing.getAttribute('stroke'), '#eab308');

  // Stage 4B: CERBERUS_BANISHED alternate win (gold solid mirror ring)
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    hp: 0,
    outcome: 'CERBERUS_BANISHED',
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'cerberus-telemetry').allText(), /BANISHED/);
  assert.match(container.findByAttr('data-role', 'cerberus-telemetry').allText(), /\[CERBERUS_BANISHED\]/);
  mirrorRing = svg.findByAttr('data-overlay', 'cerberus-mirror');
  assert.equal(mirrorRing.getAttribute('data-mirror-state'), 'banished');
  assert.equal(mirrorRing.getAttribute('stroke'), '#eab308');

  // Stage 4C: CERBERUS_TRIBUTE_TAKEN failure (3/3 Mark Tags, red gate ring)
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    markTags: 3,
    outcome: 'CERBERUS_TRIBUTE_TAKEN',
  };
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'cerberus-marks-badge').textContent, 'Mark Tags: 3/3');
  assert.equal(svg.findByAttr('data-overlay', 'cerberus-gate').getAttribute('data-gate-state'), 'failed');

  // Verify SVG_NS and finite numeric attrs
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted outcome, tributeNodeId, mirrorNodeId, scenarioId
  const xssOutcome = '<script>alert("cerb-outcome")</script>';
  const xssGateNode = '<img src=x onerror=alert("gate")>';
  const xssMirrorNode = '<iframe src="javascript:alert(1)"></iframe>';
  currentStatus.scenarioId = '<svg onload=alert("cerb-scen")></svg>';
  currentStatus.cerberus = {
    ...currentStatus.cerberus,
    tributeNodeId: xssGateNode,
    mirrorNodeId: xssMirrorNode,
    outcome: xssOutcome,
  };
  await panel.refresh();
  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssOutcome));
  assert.ok(allSummaryText.includes(xssGateNode));
  assert.ok(allSummaryText.includes(xssMirrorNode));
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

test('Sidhe Fairy Queen H9-02 telemetry, "F" glyph, fairy-ward & fairy-banish SVG rings, hidden vs exposed Changeling privacy, Dual-Node Ward/Banish overlap, Circle Broken failure, non-Talos classification, hidden tributes & XSS safety', async () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];

  // Static privacy check: unified-panel.mjs must NEVER reference hidden changelingId / isChangeling / traitorId
  const panelSrc = readFileSync(panelPath, 'utf8');
  assert.ok(!/\b(changelingId|isChangeling|traitorId)\b/.test(panelSrc), 'unified-panel.mjs must never reference hidden changelingId/isChangeling/traitorId');

  const pkg = {
    roomId: 'fairy-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    landmarks: [{ id: 'lm-circle', kind: 'surface', label: 'Fairy Ring', position: [-2.0, 0, -1.5] }],
    nodeBindings: [
      { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'spine', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
      { nodeId: 'mouth', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    ],
  };

  const currentStatus = {
    roomId: 'fairy-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    availableHaunts: ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy'],
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    fairy: null,
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 3,
    connectedClients: 3,
    players: [
      { id: 'p1', name: 'VoterA', nodeId: 'spine', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p2', name: 'VoterB', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
      { id: 'p3', name: 'VoterC', nodeId: 'mouth', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    ],
    creature: { nodeId: 'hall', state: 'Glamour' },
    creatures: [],
    attacks: [],
  };

  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') return fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
    if (url === '/api/rooms/fairy-room-a/package') return fakeRes(200, pkg, { ETag: '"rev-2-fairy"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      currentStatus.hauntType = parsedBody.hauntType;
      if (parsedBody.hauntType === 'fairy') {
        currentStatus.scenarioId = 'H9-02.fairy-vote';
        currentStatus.tributes = null;
        // Include boss compatibility alias too to prove Fairy Queen is NEVER misclassified as Talos!
        currentStatus.boss = {
          hp: 200,
          maxHp: 200,
          wardNodeId: 'spine',
          banishNodeId: 'mouth',
          outcome: null,
        };
        currentStatus.fairy = {
          hp: 200,
          maxHp: 200,
          changelingExposed: false,
          // Even if a stale/misbehaving payload ever sent a non-null id while changelingExposed === false, UI MUST hide it!
          exposedChangelingId: 'secret-p2-must-stay-hidden',
          removedVoterIds: [],
          eligibleVoterCount: 3,
          trueNameSpoken: false,
          wardAvailable: false,
          banishAvailable: false,
          wardHolderId: null,
          banishHolderId: null,
          dualWardBanishMs: 0,
          banishDurationMs: 2000,
          wardNodeId: 'spine',
          banishNodeId: 'mouth',
          soloMode: false,
          decoyNodeId: null,
          outcome: null,
        };
        currentStatus.creature = { nodeId: 'hall', state: 'Stalk' };
        currentStatus.creatures = [{ id: 'wisp-1', nodeId: 'spine', alive: true }];
        currentStatus.attacks = [{ id: 'fairy-atk-1', kind: 'fairy', targetId: 'p1', hitInMs: 850 }];
      }
      return fakeRes(200, {
        ok: true,
        hauntType: currentStatus.hauntType,
        scenarioId: currentStatus.scenarioId,
        phase: currentStatus.phase,
        stopGeneration: currentStatus.stopGeneration,
      });
    }
    return fakeRes(404, { error: 'not found' });
  };

  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-fairy', fetchImpl, pollMs: 60000, doc });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Switch to Fairy Queen in LOBBY
  hauntSelect.value = 'fairy';
  secret.value = 'fairy-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'fairy' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'fairy-host-secret');
  assert.match(summary.allText(), /Haunt: fairy \(H9-02\.fairy-vote\)/);

  // Tributes hidden, Talos telemetry/markers NEVER rendered for Fairy Queen
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for Fairy Queen');
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Fairy Queen must not be misclassified as Talos');
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'ankle-marker').length, 0);

  // Stage 1: Changeling HIDDEN (strict privacy), Awaiting Name, Locked Ward & Banish
  let fairyTel = container.findByAttr('data-role', 'fairy-telemetry');
  assert.ok(fairyTel, 'fairy-telemetry row rendered');
  assert.match(fairyTel.allText(), /Fairy Queen HP: 200\/200/);
  assert.match(fairyTel.allText(), /Eligible Voters: 3/);
  const circleBadge = container.findByAttr('data-role', 'fairy-circle-badge');
  assert.equal(circleBadge.textContent, 'CHANGELING HIDDEN');
  assert.equal(circleBadge.getAttribute('data-changeling-exposed'), 'false');
  assert.ok(!summary.allText().includes('secret-p2-must-stay-hidden'), 'changeling id MUST NOT leak while changelingExposed === false');
  assert.equal(container.findByAttr('data-role', 'fairy-truename-badge').textContent, 'AWAITING NAME');
  assert.equal(container.findByAttr('data-role', 'fairy-holds-badge').textContent, 'Ward: — + Banish: — (0s/2s) LOCKED');

  // SVG: "F" glyph with data-boss="fairy", FAIRY QUEEN label, fairy-ward & fairy-banish rings, charge lane
  const bossGlyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(bossGlyph.textContent, 'F');
  assert.equal(bossGlyph.getAttribute('data-boss'), 'fairy');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'FAIRY QUEEN (Stalk)');

  let wardRing = svg.findByAttr('data-overlay', 'fairy-ward');
  let banishRing = svg.findByAttr('data-overlay', 'fairy-banish');
  assert.ok(wardRing && banishRing, 'fairy-ward and fairy-banish SVG rings rendered');
  assert.equal(wardRing.getAttribute('data-node-id'), 'spine');
  assert.equal(wardRing.getAttribute('data-ward-state'), 'locked');
  assert.ok(wardRing.getAttribute('stroke-dasharray'), 'locked fairy ward ring is dashed');
  assert.equal(banishRing.getAttribute('data-node-id'), 'mouth');
  assert.equal(banishRing.getAttribute('data-banish-state'), 'locked');
  assert.ok(banishRing.getAttribute('stroke-dasharray'), 'locked fairy banish ring is dashed');

  const chargeLanes = svg.findAllByAttr('data-role', 'charge-lane');
  assert.equal(chargeLanes.length, 1);
  assert.equal(chargeLanes[0].getAttribute('data-source-node'), 'hall');
  assert.equal(chargeLanes[0].getAttribute('data-target-node'), 'spine');
  assert.match(legend.allText(), /Fairy Queen \(F\)/);
  assert.match(legend.allText(), /Eligible Voters: 3/);

  // Stage 2: R3 Changeling Exposed + True Name Spoken + Dual Ward/Banish Overlap (p1 + p3, 1.2s/2s)
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.fairy = {
    ...currentStatus.fairy,
    hp: 140,
    changelingExposed: true,
    exposedChangelingId: 'p2',
    trueNameSpoken: true,
    wardAvailable: true,
    banishAvailable: true,
    wardHolderId: 'p1',
    banishHolderId: 'p3',
    dualWardBanishMs: 1200,
    banishDurationMs: 2000,
  };
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true, 'haunt select disabled outside LOBBY');
  assert.equal(switchBtn.disabled, true, 'switch button disabled outside LOBBY');

  fairyTel = container.findByAttr('data-role', 'fairy-telemetry');
  assert.match(fairyTel.allText(), /Fairy Queen HP: 140\/200/);
  assert.equal(container.findByAttr('data-role', 'fairy-circle-badge').textContent, 'CHANGELING EXPOSED: p2');
  assert.equal(container.findByAttr('data-role', 'fairy-circle-badge').getAttribute('data-changeling-exposed'), 'true');
  assert.equal(container.findByAttr('data-role', 'fairy-truename-badge').textContent, 'TRUE NAME SPOKEN');
  assert.equal(
    container.findByAttr('data-role', 'fairy-holds-badge').textContent,
    'Ward: p1 + Banish: p3 (1.2s/2s) READY',
  );

  wardRing = svg.findByAttr('data-overlay', 'fairy-ward');
  banishRing = svg.findByAttr('data-overlay', 'fairy-banish');
  assert.equal(wardRing.getAttribute('data-ward-state'), 'held');
  assert.equal(wardRing.getAttribute('stroke'), '#10b981');
  assert.equal(wardRing.getAttribute('class'), 'ub-pulse');
  assert.equal(banishRing.getAttribute('data-banish-state'), 'held');
  assert.equal(banishRing.getAttribute('stroke'), '#10b981');
  assert.equal(banishRing.getAttribute('class'), 'ub-pulse');

  // Stage 3A: FAIRY_QUEEN_BANISHED win (gold solid rings)
  currentStatus.fairy = {
    ...currentStatus.fairy,
    hp: 0,
    wardAvailable: false,
    banishAvailable: false,
    dualWardBanishMs: 2000,
    outcome: 'FAIRY_QUEEN_BANISHED',
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'fairy-telemetry').allText(), /\[FAIRY_QUEEN_BANISHED\]/);
  assert.equal(
    container.findByAttr('data-role', 'fairy-holds-badge').textContent,
    'Ward: p1 + Banish: p3 (2s/2s) BANISHED',
  );
  assert.equal(svg.findByAttr('data-overlay', 'fairy-ward').getAttribute('data-ward-state'), 'banished');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-ward').getAttribute('stroke'), '#eab308');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-banish').getAttribute('data-banish-state'), 'banished');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-banish').getAttribute('stroke'), '#eab308');

  // Stage 3B: FAIRY_CIRCLE_BROKEN failure (red rings)
  currentStatus.fairy = {
    ...currentStatus.fairy,
    changelingExposed: false,
    exposedChangelingId: null,
    removedVoterIds: ['p1', 'p3'],
    eligibleVoterCount: 1,
    wardHolderId: null,
    banishHolderId: null,
    dualWardBanishMs: 0,
    outcome: 'FAIRY_CIRCLE_BROKEN',
  };
  await panel.refresh();
  fairyTel = container.findByAttr('data-role', 'fairy-telemetry');
  assert.match(fairyTel.allText(), /Eligible Voters: 1/);
  assert.match(fairyTel.allText(), /Removed: 2/);
  assert.match(fairyTel.allText(), /\[FAIRY_CIRCLE_BROKEN\]/);
  assert.equal(container.findByAttr('data-role', 'fairy-circle-badge').textContent, 'CHANGELING HIDDEN');
  assert.match(container.findByAttr('data-role', 'fairy-holds-badge').textContent, /CIRCLE BROKEN/);
  assert.equal(svg.findByAttr('data-overlay', 'fairy-ward').getAttribute('data-ward-state'), 'broken');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-ward').getAttribute('stroke'), '#ef4444');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-banish').getAttribute('data-banish-state'), 'broken');
  assert.equal(svg.findByAttr('data-overlay', 'fairy-banish').getAttribute('stroke'), '#ef4444');

  // Verify SVG_NS and finite numeric attrs
  const numericAttrs = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, SVG_NS);
    for (const [k, v] of Object.entries(node.attributes)) {
      if (numericAttrs.has(k)) {
        assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
      }
    }
  }

  // XSS safety on untrusted exposedChangelingId, wardHolderId, banishHolderId, outcome, scenarioId
  const xssExposed = '<img src=x onerror=alert("exposed")>';
  const xssWard = '<script>alert("ward")</script>';
  const xssBanish = '<iframe src="javascript:alert(1)"></iframe>';
  const xssOutcome = '<svg onload=alert("fairy-outcome")></svg>';
  currentStatus.scenarioId = '<script>alert("fairy-scen")</script>';
  currentStatus.fairy = {
    ...currentStatus.fairy,
    changelingExposed: true,
    exposedChangelingId: xssExposed,
    wardHolderId: xssWard,
    banishHolderId: xssBanish,
    outcome: xssOutcome,
  };
  await panel.refresh();
  const allSummaryText = summary.allText();
  assert.ok(allSummaryText.includes(xssExposed));
  assert.ok(allSummaryText.includes(xssWard));
  assert.ok(allSummaryText.includes(xssBanish));
  assert.ok(allSummaryText.includes(xssOutcome));
  const descendants = container.allDescendants();
  assert.equal(descendants.filter((el) => el.tagName === 'IMG').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'SCRIPT').length, 0);
  assert.equal(descendants.filter((el) => el.tagName === 'IFRAME').length, 0);

  panel.dispose();
});

const W12_PKG = {
  roomId: 'w12-room-a',
  frameId: 'room-rh-yup-meters',
  mapRevision: 2,
  landmarks: [{ id: 'lm-1', kind: 'surface', label: 'Anchor', position: [-2.0, 0, -1.5] }],
  nodeBindings: [
    { nodeId: 'hall', position: [0, 0, 0], enterRadiusMeters: 0.75, forbidden: false },
    { nodeId: 'spine', position: [-2.0, 0, -1.5], enterRadiusMeters: 0.75, forbidden: false },
    { nodeId: 'mouth', position: [2.4, 0, 1.4], enterRadiusMeters: 0.75, forbidden: false },
    { nodeId: 'corner-a', position: [-3.0, 0, 1.5], enterRadiusMeters: 0.75, forbidden: false },
    { nodeId: 'tribute-door', position: [3.2, 0, -1.8], enterRadiusMeters: 0.75, forbidden: false },
  ],
};
const CONSOLE_HAUNTS = ['minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf', 'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow'];
const W12_NUMERIC_ATTRS = new Set(['x', 'y', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'width', 'height']);

function w12Players() {
  return [
    { id: 'p1', name: 'Alpha', nodeId: 'spine', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    { id: 'p2', name: 'Bravo', nodeId: 'hall', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
    { id: 'p3', name: 'Charlie', nodeId: 'mouth', connected: true, downed: false, trackingState: 'tracking', trackingImmune: false },
  ];
}

function w12Harness(extraByHaunt) {
  const doc = createFakeDoc({ svgNs: true });
  const container = new FakeElement('div');
  const switchRequests = [];
  const currentStatus = {
    roomId: 'w12-room-a',
    frameId: 'room-rh-yup-meters',
    mapRevision: 2,
    hauntType: 'minotaur',
    // Intentionally omit availableHaunts: the Console fallback must list all 16 haunts.
    scenarioId: 'minotaur',
    phase: 'LOBBY',
    round: null,
    tributes: { delivered: 0, target: 10, remaining: 10 },
    demon: null,
    troll: null,
    holds: null,
    boss: null,
    hostPaused: false,
    stopped: false,
    stopGeneration: 0,
    landmarkCount: 1,
    nodeBindingCount: 5,
    connectedClients: 3,
    players: w12Players(),
    creature: { nodeId: 'hall', state: 'Patrol' },
    creatures: [],
    attacks: [],
  };
  let delayedStatus;
  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/unified/status') {
      const response = fakeRes(200, JSON.parse(JSON.stringify(currentStatus)));
      if (!delayedStatus) return response;
      const wait = delayedStatus;
      delayedStatus = null;
      await wait;
      return response;
    }
    if (url === '/api/rooms/w12-room-a/package') return fakeRes(200, W12_PKG, { ETag: '"rev-2-w12"' });
    if (url === '/api/unified/switch-haunt') {
      const parsedBody = init.body ? JSON.parse(init.body) : null;
      switchRequests.push({ method: init.method || 'GET', headers: init.headers || {}, body: parsedBody });
      currentStatus.hauntType = parsedBody.hauntType;
      Object.assign(currentStatus, extraByHaunt[parsedBody.hauntType] || {});
      return fakeRes(200, { ok: true, hauntType: currentStatus.hauntType, scenarioId: currentStatus.scenarioId, phase: currentStatus.phase, stopGeneration: 0 });
    }
    return fakeRes(404, { error: 'not found' });
  };
  const panel = mountUnifiedPanel(container, { getToken: () => 'ctrl-tok-w12', fetchImpl, pollMs: 60000, doc });
  function delayNextStatus() {
    let release;
    delayedStatus = new Promise((resolve) => { release = resolve; });
    return release;
  }
  return { panel, container, currentStatus, switchRequests, delayNextStatus };
}

function w12AssertSvgFinite(svg) {
  for (const node of svg.allDescendants()) {
    assert.equal(node.namespaceURI, 'http://www.w3.org/2000/svg');
    for (const [k, v] of Object.entries(node.attributes)) {
      if (W12_NUMERIC_ATTRS.has(k)) assert.ok(Number.isFinite(Number(v)), `numeric SVG attr ${k}=${v} must be finite`);
    }
  }
}

test('Console: LOBBY switcher to Demon Lord H5-01, "L" glyph, demon circle/banish/loophole SVG rings, caller progress, Reaper mark, noise-ping counter, "solo: hard" notice, strict bargain privacy, non-Talos classification, hidden tributes & XSS safety', async () => {
  // Static privacy: the public console must never reference the Demon private offer, the director view, or the engine nonce.
  const panelSrc = readFileSync(panelPath, 'utf8');
  assert.ok(
    !/\b(bargain|whisper|signBargain|refuseBargain|offerId|signedIds|privateLog|director|matchNonce|answerIndex|riddleSecret)\b/i.test(panelSrc),
    'unified-panel.mjs must never reference private bargain / director / nonce / riddle-key fields',
  );

  const demonBase = {
    hp: 200,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    noisePings: 0,
    noisePingsToDash: 3,
    dashArmed: false,
    trueNameSpoken: false,
    ritual: null,
    reaper: { markedId: null, tags: 0, maxTags: 3 },
    loopholeNodeId: 'spine',
    circleNodeId: 'hall',
    banishNodeId: 'spine',
    soloHard: false,
    outcome: null,
    // Traps: a misbehaving server must never get these onto the public console.
    bargain: { recipientId: 'p2', text: 'SECRET-WHISPER-TEXT', signedIds: ['p2'] },
    signedIds: ['p2'],
    recipientId: 'p2',
    signed: true,
  };
  const { panel, container, currentStatus, switchRequests } = w12Harness({
    demon: {
      scenarioId: 'H5-01.demon-banish',
      tributes: null,
      boss: { hp: 200, maxHp: 200, outcome: null }, // compat alias must NOT make the Demon look like Talos
      demon: demonBase,
      holds: [],
      creature: { nodeId: 'hall', state: 'Stalk' },
      creatures: [{ id: 'imp-1', nodeId: 'spine', alive: true }],
      attacks: [{ id: 'atk-1', kind: 'demon-dash', creatureId: 'demon', targetId: 'p1', hitInMs: 900 }],
    },
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  // Full fallback switcher
  assert.deepEqual(hauntSelect.children.map((o) => o.value), CONSOLE_HAUNTS);
  assert.deepEqual(hauntSelect.children.map((o) => o.textContent).slice(10, 12), ['Demon Lord', 'Jotunn Troll']);
  assert.equal(container.findByAttr('data-role', 'demon-telemetry'), null);

  hauntSelect.value = 'demon';
  secret.value = 'demon-host-secret';
  await switchBtn.onclick();
  assert.equal(secret.value, '', 'host secret cleared after switch');
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'demon' });
  assert.equal(switchRequests.at(-1).headers['X-Haunt-Host-Secret'], 'demon-host-secret');
  assert.match(summary.allText(), /Haunt: demon \(H5-01\.demon-banish\)/);
  assert.doesNotMatch(summary.allText(), /Tributes:/, 'tributes === null must be hidden for the Demon');
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Demon must not be misclassified as Talos');
  assert.equal(svg.findAllByAttr('data-role', 'defuse-marker').length, 0);

  // Stage 1: everything locked
  let tel = container.findByAttr('data-role', 'demon-telemetry');
  assert.ok(tel);
  assert.match(tel.allText(), /Demon Lord HP: 200\/200/);
  assert.match(tel.allText(), /State: ACTIVE/);
  assert.equal(container.findByAttr('data-role', 'demon-solo-badge'), null, 'no solo notice with a full party');
  assert.equal(container.findByAttr('data-role', 'demon-noise-badge').textContent, 'Noise Pings: 0/3');
  assert.equal(container.findByAttr('data-role', 'demon-truename-badge').textContent, 'AWAITING TRUE NAME');
  assert.equal(container.findByAttr('data-role', 'demon-circle-badge').getAttribute('data-circle-state'), 'locked');
  assert.equal(container.findByAttr('data-role', 'demon-banish-badge').getAttribute('data-banish-state'), 'locked');
  assert.equal(container.findByAttr('data-role', 'demon-loophole-badge').getAttribute('data-loophole-state'), 'idle');
  assert.equal(container.findByAttr('data-role', 'demon-reaper-badge'), null);

  const glyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(glyph.textContent, 'L');
  assert.equal(glyph.getAttribute('data-boss'), 'demon');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'DEMON LORD (Stalk)');
  const circle = svg.findByAttr('data-overlay', 'demon-circle');
  const banish = svg.findByAttr('data-overlay', 'demon-banish');
  const loophole = svg.findByAttr('data-overlay', 'demon-loophole');
  assert.ok(circle && banish && loophole);
  assert.equal(circle.getAttribute('data-node-id'), 'hall');
  assert.equal(circle.getAttribute('data-circle-state'), 'locked');
  assert.ok(circle.getAttribute('stroke-dasharray'));
  assert.equal(banish.getAttribute('data-node-id'), 'spine');
  assert.equal(banish.getAttribute('data-banish-state'), 'locked');
  assert.equal(loophole.getAttribute('data-node-id'), 'spine');
  assert.equal(loophole.getAttribute('data-loophole-state'), 'idle');
  assert.equal(svg.findByAttr('data-role', 'demon-banish-progress').getAttribute('data-progress-ms'), '0');
  assert.equal(svg.findAllByAttr('data-role', 'player-reaper-mark').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'charge-lane').length, 1);
  assert.match(legend.allText(), /Demon Lord \(L\)/);
  assert.match(legend.allText(), /Noise Pings: 0\/3/);

  // Private offer data in a misbehaving payload is never rendered anywhere on the console
  for (const text of [summary.allText(), legend.allText(), svg.allText(), container.allText()]) {
    assert.ok(!/SECRET-WHISPER-TEXT|signedIds|recipientId/.test(text), 'private demon data must never render');
  }
  for (const p of container.findAllByAttr('data-role', 'player-marker')) assert.equal(p.getAttribute('data-signed'), null);

  // Stage 2: R3, true name spoken, Caller p1 holding banish 1.2s/2s, circle formed by p2, p3 holds the loophole, p2 Reaper-marked, 2 noise pings
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.demon = {
    ...demonBase,
    hp: 150,
    noisePings: 2,
    trueNameSpoken: true,
    ritual: { callerId: 'p1', progressMs: 1200, durationMs: 2000, paused: false, needsReform: false, circleFormed: true, breaks: 0 },
    reaper: { markedId: 'p2', tags: 1, maxTags: 3 },
  };
  currentStatus.holds = [
    { kind: 'demon-banish', playerId: 'p1', nodeId: 'spine', remainingMs: 800 },
    { kind: 'demon-circle', playerId: 'p2', nodeId: 'hall', remainingMs: 500 },
    { kind: 'demon-loophole', playerId: 'p3', nodeId: 'spine', remainingMs: 6000 },
  ];
  await panel.refresh();
  assert.equal(hauntSelect.disabled, true, 'haunt select disabled outside LOBBY');
  tel = container.findByAttr('data-role', 'demon-telemetry');
  assert.match(tel.allText(), /Demon Lord HP: 150\/200/);
  assert.match(tel.allText(), /Caller: p1/);
  assert.equal(container.findByAttr('data-role', 'demon-noise-badge').textContent, 'Noise Pings: 2/3');
  assert.equal(container.findByAttr('data-role', 'demon-truename-badge').textContent, 'TRUE NAME SPOKEN');
  assert.equal(container.findByAttr('data-role', 'demon-circle-badge').getAttribute('data-circle-state'), 'formed');
  assert.equal(container.findByAttr('data-role', 'demon-banish-badge').textContent, 'Banish (@spine): HELD 1.2s/2s');
  assert.equal(container.findByAttr('data-role', 'demon-loophole-badge').textContent, 'Loophole: HELD by p3 (6s)');
  assert.equal(container.findByAttr('data-role', 'demon-reaper-badge').textContent, 'REAPER MARK: p2 (1/3)');
  assert.equal(svg.findByAttr('data-overlay', 'demon-circle').getAttribute('data-circle-state'), 'formed');
  assert.equal(svg.findByAttr('data-overlay', 'demon-circle').getAttribute('stroke'), '#10b981');
  assert.equal(svg.findByAttr('data-overlay', 'demon-banish').getAttribute('data-banish-state'), 'held');
  assert.equal(svg.findByAttr('data-overlay', 'demon-banish').getAttribute('data-caller-id'), 'p1');
  const progress = svg.findByAttr('data-role', 'demon-banish-progress');
  assert.equal(progress.getAttribute('data-progress-ms'), '1200');
  assert.equal(progress.getAttribute('data-duration-ms'), '2000');
  const [dash] = progress.getAttribute('stroke-dasharray').split(' ').map(Number);
  assert.ok(Math.abs(dash - 2 * Math.PI * 15 * 0.6) < 0.1, 'progress arc is 60% of the ring');
  assert.equal(svg.findByAttr('data-overlay', 'demon-loophole').getAttribute('data-loophole-state'), 'held');
  assert.equal(svg.findByAttr('data-overlay', 'demon-loophole').getAttribute('data-holder-id'), 'p3');
  assert.equal(svg.findByAttr('data-overlay', 'demon-loophole').getAttribute('stroke'), '#a855f7');
  const reaperRing = svg.findAllByAttr('data-role', 'player-reaper-mark');
  assert.equal(reaperRing.length, 1);
  assert.equal(reaperRing[0].getAttribute('data-player-id'), 'p2');
  assert.ok(container.findAllByAttr('data-role', 'reaper-mark-badge').length === 1, 'marked player row carries [REAPER MARK]');
  assert.ok(container.findByAttr('data-role', 'reaper-mark-badge').allText().includes('REAPER MARK'));

  // Stage 3: Noise Dash armed + solo hard notice
  currentStatus.demon = { ...currentStatus.demon, noisePings: 3, dashArmed: true, soloHard: true };
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'demon-noise-badge').textContent, 'Noise Pings: 3/3 DASH ARMED');
  assert.equal(container.findByAttr('data-role', 'demon-solo-badge').textContent, 'solo: hard');
  assert.match(legend.allText(), /solo: hard/);

  // Stage 3b: ALL-STOP cancels the holds but the engine keeps callerId + progress -> PAUSED, never HELD
  const heldHolds = currentStatus.holds;
  currentStatus.holds = [];
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'demon-banish-badge').getAttribute('data-banish-state'), 'paused');
  assert.equal(container.findByAttr('data-role', 'demon-banish-badge').textContent, 'Banish (@spine): PAUSED 1.2s/2s');
  assert.equal(svg.findByAttr('data-overlay', 'demon-banish').getAttribute('data-banish-state'), 'paused');
  assert.equal(svg.findByAttr('data-role', 'demon-banish-progress').getAttribute('data-progress-ms'), '1200', 'paused progress still shown');
  currentStatus.holds = heldHolds;
  await panel.refresh();
  assert.equal(container.findByAttr('data-role', 'demon-banish-badge').getAttribute('data-banish-state'), 'held');

  // Stage 4A: DEMON_BANISHED (gold rings)
  currentStatus.demon = {
    ...currentStatus.demon,
    soloHard: false,
    ritual: { callerId: 'p1', progressMs: 2000, durationMs: 2000, paused: false, needsReform: false, circleFormed: true, breaks: 0 },
    outcome: 'DEMON_BANISHED',
  };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'demon-telemetry').allText(), /\[DEMON_BANISHED\]/);
  assert.equal(svg.findByAttr('data-overlay', 'demon-circle').getAttribute('stroke'), '#eab308');
  assert.equal(svg.findByAttr('data-overlay', 'demon-banish').getAttribute('data-banish-state'), 'banished');

  // Stage 4B: DEMON_REAPER_TAKEN (red rings)
  currentStatus.demon = { ...currentStatus.demon, ritual: null, outcome: 'DEMON_REAPER_TAKEN' };
  await panel.refresh();
  assert.equal(svg.findByAttr('data-overlay', 'demon-circle').getAttribute('data-circle-state'), 'failed');
  assert.equal(svg.findByAttr('data-overlay', 'demon-circle').getAttribute('stroke'), '#ef4444');
  assert.equal(svg.findByAttr('data-overlay', 'demon-banish').getAttribute('data-banish-state'), 'failed');
  w12AssertSvgFinite(svg);

  // XSS safety on caller, loophole holder, reaper id, outcome, scenarioId
  const xss = ['<img src=x onerror=alert("caller")>', '<script>alert("hole")</script>', '<iframe src="javascript:alert(1)"></iframe>', '<svg onload=alert("outcome")></svg>'];
  currentStatus.scenarioId = '<script>alert("demon-scen")</script>';
  currentStatus.demon = {
    ...currentStatus.demon,
    ritual: { callerId: xss[0], progressMs: 100, durationMs: 2000, paused: true, needsReform: false, circleFormed: false, breaks: 1 },
    reaper: { markedId: xss[2], tags: 2, maxTags: 3 },
    outcome: null,
  };
  currentStatus.holds = [{ kind: 'demon-loophole', playerId: xss[1], nodeId: 'spine', remainingMs: 1000 }];
  await panel.refresh();
  let text = summary.allText();
  for (const x of xss.slice(0, 3)) assert.ok(text.includes(x), `untrusted value must appear as text: ${x}`);
  currentStatus.demon = { ...currentStatus.demon, outcome: xss[3] };
  await panel.refresh();
  text = summary.allText();
  assert.ok(text.includes(xss[3]), 'untrusted outcome must appear as text');
  const descendants = container.allDescendants();
  for (const tag of ['IMG', 'SCRIPT', 'IFRAME']) assert.equal(descendants.filter((el) => el.tagName === tag).length, 0);
  w12AssertSvgFinite(svg);

  panel.dispose();
});

test('Console v10: Jotunn Troll H9-03 telemetry, "J" glyph, 5-circuit pips, solved-only riddle parts, stone players, ward/crossing rings, answer-key privacy, non-Talos classification, hidden tributes & XSS safety', async () => {
  const panelSrc = readFileSync(panelPath, 'utf8');
  assert.ok(!/\b(answerIndex|riddleSecret|_riddleSecretForTests|matchNonce)\b/.test(panelSrc), 'console must never reference the riddle key or nonce');

  const trollBase = {
    hp: 200,
    maxHp: 200,
    suppressed: false,
    suppressedRemainingMs: 0,
    soloMode: false,
    riddle: {
      nodeId: 'hall',
      totalParts: 3,
      solvedParts: 1,
      currentPart: 2,
      complete: false,
      parts: [
        { part: 1, status: 'SOLVED', prompt: 'What has keys but opens no locks?', solvedBy: 'p1' },
        // Traps: a misbehaving payload leaking an OPEN part's prompt/options/answer must never render.
        { part: 2, status: 'OPEN', prompt: 'SECRET-OPEN-PROMPT', options: ['SECRET-OPTION-A', 'SECRET-OPTION-B'], answerIndex: 1 },
        { part: 3, status: 'LOCKED', prompt: 'SECRET-LOCKED-PROMPT' },
      ],
    },
    stoneIds: ['p3'],
    stoneCount: 1,
    circuit: { nodeId: 'corner-a', powered: false, poweredBy: null, holderId: null, circuitsPowered: 4, circuitsRequired: 5 },
    toll: { ready: false, wardRequired: true, wardHolderId: null, crossingHolderId: null, crossingMs: 0, bridgeDurationMs: 2000, wardActive: false, crossingActive: false, paused: false, paid: false },
    riddleNodeId: 'hall',
    circuitNodeId: 'corner-a',
    wardNodeId: 'spine',
    bridgeNodeId: 'tribute-door',
    outcome: null,
  };
  const { panel, container, currentStatus, switchRequests } = w12Harness({
    troll: {
      scenarioId: 'H9-03.troll-toll',
      tributes: null,
      boss: { hp: 200, maxHp: 200, outcome: null }, // compat alias must NOT make the Troll look like Talos
      troll: trollBase,
      creature: { nodeId: 'hall', state: 'Patrol' },
      creatures: [{ id: 'gnome-1', nodeId: 'corner-a', alive: true }],
      attacks: [{ id: 'atk-1', kind: 'troll-club', creatureId: 'troll', targetId: 'p2', hitInMs: 700 }],
    },
  });
  await panel.refresh();

  const summary = container.findByDataset('unifiedSummary');
  const secret = container.findByDataset('unifiedHostSecret');
  const hauntSelect = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const svg = container.findByAttr('data-role', 'unified-map-svg');
  const legend = container.findByAttr('data-role', 'unified-map-legend');

  assert.deepEqual(hauntSelect.children.map((o) => o.value), CONSOLE_HAUNTS);
  hauntSelect.value = 'troll';
  secret.value = 'troll-host-secret';
  await switchBtn.onclick();
  assert.deepEqual(switchRequests.at(-1).body, { hauntType: 'troll' });
  assert.equal(secret.value, '');
  assert.match(summary.allText(), /Haunt: troll \(H9-03\.troll-toll\)/);
  assert.doesNotMatch(summary.allText(), /Tributes:/);
  assert.equal(container.findByAttr('data-role', 'talos-telemetry'), null, 'Troll must not be misclassified as Talos');

  // Stage 1: 1/3 riddle parts solved (ONLY the solved part is shown), 4/5 circuits, 1 stone player
  const tel = container.findByAttr('data-role', 'troll-telemetry');
  assert.ok(tel);
  assert.match(tel.allText(), /Troll HP: 200\/200/);
  assert.equal(container.findByAttr('data-role', 'troll-riddle-badge').textContent, 'Riddle: 1/3 solved');
  const parts = container.findAllByAttr('data-role', 'troll-riddle-part');
  assert.equal(parts.length, 1, 'only solved riddle parts are shown');
  assert.equal(parts[0].getAttribute('data-part'), '1');
  assert.match(parts[0].textContent, /^Part 1 solved by p1: What has keys but opens no locks\?$/);
  for (const text of [container.allText(), svg.allText(), legend.allText()]) {
    assert.ok(!/SECRET-/.test(text), 'unanswered riddle prompt/options/answer must never render');
  }
  assert.equal(container.findByAttr('data-role', 'troll-circuits-badge').textContent, 'Circuits: 4/5 powered');
  assert.equal(container.findByAttr('data-role', 'troll-stone-badge').textContent, 'Stone: 1 (p3)');
  assert.equal(container.findByAttr('data-role', 'troll-ward-badge').getAttribute('data-ward-state'), 'idle');
  assert.equal(container.findByAttr('data-role', 'troll-crossing-badge').getAttribute('data-crossing-state'), 'locked');
  assert.equal(container.findAllByAttr('data-role', 'stone-badge').length, 1, 'stone player row badge');

  const glyph = svg.findByAttr('data-role', 'boss-glyph');
  assert.equal(glyph.textContent, 'J');
  assert.equal(glyph.getAttribute('data-boss'), 'troll');
  assert.equal(svg.findByAttr('data-role', 'minotaur-label').textContent, 'TROLL (Patrol)');
  const circuit = svg.findByAttr('data-overlay', 'troll-circuit');
  assert.equal(circuit.getAttribute('data-node-id'), 'corner-a');
  assert.equal(circuit.getAttribute('data-circuit-state'), 'locked');
  assert.equal(circuit.getAttribute('data-circuits-powered'), '4');
  const pips = svg.findAllByAttr('data-role', 'troll-circuit-pip');
  assert.equal(pips.length, 5);
  assert.equal(pips.filter((p) => p.getAttribute('data-powered') === 'true').length, 4);
  assert.equal(svg.findByAttr('data-overlay', 'troll-ward').getAttribute('data-node-id'), 'spine');
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('data-node-id'), 'tribute-door');
  const stoneRings = svg.findAllByAttr('data-role', 'player-stone-ring');
  assert.equal(stoneRings.length, 1);
  assert.equal(stoneRings[0].getAttribute('data-player-id'), 'p3');
  assert.match(legend.allText(), /Troll \(J\)/);
  assert.match(legend.allText(), /Troll Circuits: 4\/5 powered/);
  assert.match(legend.allText(), /Riddle: 1\/3 solved/);

  // Stage 1b: R3 with the riddle unsolved -> the 5th circuit is already available (it runs in parallel with the riddle)
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.troll = { ...trollBase, circuit: { ...trollBase.circuit, circuitsPowered: 4 } };
  await panel.refresh();
  assert.equal(svg.findByAttr('data-overlay', 'troll-circuit').getAttribute('data-circuit-state'), 'ready', 'circuit is not gated on the riddle');
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('data-crossing-state'), 'locked', 'crossing still needs riddle + circuit');

  // Stage 2: all 3 parts solved in order, circuit 5/5 powered, crossing needs a ward
  currentStatus.phase = 'R3';
  currentStatus.round = 3;
  currentStatus.troll = {
    ...trollBase,
    riddle: {
      ...trollBase.riddle,
      solvedParts: 3,
      complete: true,
      parts: [
        { part: 3, status: 'SOLVED', prompt: 'Third prompt', solvedBy: 'p3' },
        { part: 1, status: 'SOLVED', prompt: 'First prompt', solvedBy: 'p1' },
        { part: 2, status: 'SOLVED', prompt: 'Second prompt', solvedBy: 'p2' },
      ],
    },
    stoneIds: [],
    stoneCount: 0,
    circuit: { ...trollBase.circuit, powered: true, poweredBy: 'p2', circuitsPowered: 5 },
    toll: { ...trollBase.toll, ready: true, crossingHolderId: 'p1', crossingMs: 1200, crossingActive: false },
  };
  await panel.refresh();
  const partBadges = container.findAllByAttr('data-role', 'troll-riddle-part');
  assert.deepEqual(partBadges.map((p) => p.getAttribute('data-part')), ['1', '2', '3'], 'solved parts are shown in order');
  assert.equal(container.findByAttr('data-role', 'troll-riddle-badge').textContent, 'Riddle: 3/3 solved');
  assert.equal(container.findByAttr('data-role', 'troll-circuits-badge').textContent, 'Circuits: 5/5 powered');
  assert.equal(container.findByAttr('data-role', 'troll-stone-badge').textContent, 'Stone: 0');
  assert.equal(container.findAllByAttr('data-role', 'stone-badge').length, 0);
  assert.equal(svg.findAllByAttr('data-role', 'player-stone-ring').length, 0);
  assert.equal(svg.findByAttr('data-overlay', 'troll-circuit').getAttribute('data-circuit-state'), 'powered');
  assert.equal(svg.findAllByAttr('data-role', 'troll-circuit-pip').filter((p) => p.getAttribute('data-powered') === 'true').length, 5);
  assert.equal(svg.findByAttr('data-overlay', 'troll-ward').getAttribute('data-ward-state'), 'needed');
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('data-crossing-state'), 'held');
  assert.match(container.findByAttr('data-role', 'troll-crossing-badge').textContent, /Crossing \(@tribute-door\): HELD 1\.2s\/2s/);

  // Stage 3: ward held by p3 while p1 crosses; then a dropped ward pauses the crossing
  currentStatus.troll = { ...currentStatus.troll, toll: { ...currentStatus.troll.toll, wardHolderId: 'p3', wardActive: true, crossingActive: true } };
  await panel.refresh();
  assert.equal(svg.findByAttr('data-overlay', 'troll-ward').getAttribute('data-ward-state'), 'held');
  assert.equal(svg.findByAttr('data-overlay', 'troll-ward').getAttribute('data-holder-id'), 'p3');
  assert.match(container.findByAttr('data-role', 'troll-ward-badge').textContent, /Ward \(@spine\): HELD p3/);
  currentStatus.troll = { ...currentStatus.troll, toll: { ...currentStatus.troll.toll, wardHolderId: null, wardActive: false, crossingActive: false, paused: true } };
  await panel.refresh();
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('data-crossing-state'), 'paused');

  // Stage 4: solo waives the ward; toll paid = gold
  currentStatus.troll = { ...currentStatus.troll, soloMode: true, toll: { ...currentStatus.troll.toll, wardRequired: false, paused: false } };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'troll-ward-badge').textContent, /\(waived\)/);
  assert.match(container.findByAttr('data-role', 'troll-telemetry').allText(), /Solo Mode/);
  currentStatus.troll = { ...currentStatus.troll, toll: { ...currentStatus.troll.toll, paid: true }, outcome: 'TROLL_TOLL_PAID' };
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'troll-telemetry').allText(), /\[TROLL_TOLL_PAID\]/);
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('data-crossing-state'), 'paid');
  assert.equal(svg.findByAttr('data-overlay', 'troll-crossing').getAttribute('stroke'), '#eab308');
  assert.equal(svg.findByAttr('data-overlay', 'troll-circuit').getAttribute('stroke'), '#eab308');
  w12AssertSvgFinite(svg);

  // XSS safety on solved-part text, solvedBy, stone ids, holders, outcome
  const xss = ['<img src=x onerror=alert("riddle")>', '<script>alert("by")</script>', '<iframe src="javascript:alert(1)"></iframe>', '<svg onload=alert("out")></svg>'];
  currentStatus.scenarioId = '<script>alert("troll-scen")</script>';
  currentStatus.troll = {
    ...currentStatus.troll,
    riddle: { ...currentStatus.troll.riddle, parts: [{ part: 1, status: 'SOLVED', prompt: xss[0], solvedBy: xss[1] }] },
    stoneIds: [xss[2]],
    outcome: xss[3],
  };
  await panel.refresh();
  const text = summary.allText();
  assert.ok(text.includes(xss[0]) && text.includes(xss[1]) && text.includes(xss[2]) && text.includes(xss[3]));
  for (const tag of ['IMG', 'SCRIPT', 'IFRAME']) assert.equal(container.allDescendants().filter((el) => el.tagName === tag).length, 0);
  w12AssertSvgFinite(svg);

  panel.dispose();
});

test('Console v11 switches among the Wave 13 haunts and La Llorona and shows the shared objectives by phase', async (t) => {
  const guardian = {
    scenarioId: 'H7-03.guardian-wakes',
    webs: [{ nodeId: 'hall-fork', state: 'cut' }, { nodeId: 'corner-b', state: 'intact' }],
    boss: { present: true, nodeId: 'tribute-door', invulnerable: true },
  };
  const flood = {
    scenarioId: 'H8-03.high-water',
    flood: { highRoom: 'loft', watchman: 'p1' },
  };
  const brute = {
    scenarioId: 'H1-02.lay-them-to-rest',
    barricade: { hp: 20, maxHp: 50, repair: { progressMs: 4000, durationMs: 10000 } },
    brute: { present: true, nodeId: 'tribute-door', windup: { kind: 'brute-board', hitInMs: 500 } },
  };
  const sage = {
    scenarioId: 'H9-01.name-and-wards',
    placements: { required: ['tribute-door'], placed: [] },
    name: { progress: 1 },
    wards: { door: { state: 'placed' }, mirror: { state: 'held' } },
  };
  const llorona = {
    scenarioId: 'H4-01.seance-banish',
    stage: 'stage-3', step: 'idle', attemptId: 'rite-a1', callerId: null, creditMs: 0, durationMs: 5000, intensity: 0,
    circle: { nodeId: 'hall', required: 2, holderIds: ['p2'], complete: false },
    keepsake: { itemId: 'keepsake-1', nodeId: 'corner-a', carried: false },
    mirrorNodeId: 'spine', verse: 1, stages: 5, surge: 0,
    llorona: { recoveries: 0, suppressed: false, suppressedRemainingMs: 0, banished: false, outcome: null },
    whispers: { beats: 2, count: 3 },
  };
  const leviathan = {
    scenarioId: 'H7-01.three-seals',
    partyN: 2, sealsRequired: 2, sealsOpen: false, clearsDone: 3, clearsNeeded: 5, clearDurationMs: 2000,
    deniedNode: 'corner-b', coilRemainingMs: 95000,
    seals: { mode: 'simultaneous', required: 2, durationMs: 5000, sealedCount: 0, overlapActive: false, overlapMs: 0 },
    anchors: [
      { role: 'seal-a', nodeId: 'hall-fork', active: true, holderId: 'p2', sealed: false, denied: false, crushInMs: 2500 },
      { role: 'seal-b', nodeId: 'corner-b', active: true, holderId: null, sealed: false, denied: true, crushInMs: null },
      { role: 'seal-c', nodeId: 'tribute-door', active: false, holderId: null, sealed: false, denied: false, crushInMs: null },
    ],
    boss: { present: true, nodeId: 'spine', state: 'ACTIVE', withdrawn: false, hp: 200, maxHp: 200, suppressionRemainingMs: 0, recoveries: 0, maxRecoveries: 3, outcome: null },
  };
  const hunter = {
    scenarioId: 'H3-02.no-more-hiding', soloRule: 'impossible', soloNotice: null, mirrorOpensInMs: 42000,
    enemies: [{ id: 'hatchling-001', nodeId: 'corner-a', alive: true, stunnedMs: 0 }],
    mirror: { nodeId: 'spine', holderId: 'p1', revealId: 'reveal-2' },
    hunter: {
      present: true, revealed: true, revealId: 'reveal-2', nodeId: 'hall-fork', hp: 200, maxHp: 200, invulnerable: false,
      pinned: false, windup: null, recoveries: 0, maxRecoveries: 3, fall: null, practiceTagged: true, outcome: null,
    },
    attacks: [{ id: 'atk-3', kind: 'hunter-beam', sourceId: 'hunter', targetId: 'p2', hitInMs: 2000 }],
    thaws: [], revives: [],
  };
  const darkness = {
    scenarioId: 'H1-01.burn-the-darkness', soloHard: false, soloRule: null, tagLimit: 3, anchorsActive: true,
    anchorsRequired: 5, burnedCount: 1, rehearsalDone: false, nextRefillInMs: 12000,
    watcherHint: 'stand with the burner, strike what comes, draw the dark away',
    enemies: [{ id: 'shambler-001', nodeId: 'corner-a', alive: true }],
    anchors: [
      { nodeId: 'hall', burned: true, stage: 0, stages: 3, burn: null },
      { nodeId: 'hall-fork', burned: false, stage: 1, stages: 3, burn: { burnerId: 'p1', progressMs: 2000, durationMs: 5000, paused: true } },
    ],
    darkness: { present: true, nodeId: 'mouth', hp: 160, maxHp: 200, untouchable: true, windup: { targetId: 'p2', hitInMs: 1000 }, nextStepInMs: 2000, nextCheckInMs: 6000 },
    attacks: [], revives: [], outcome: null,
  };
  const { panel, container, currentStatus, switchRequests, delayNextStatus } = w12Harness({
    darkness: { scenarioId: darkness.scenarioId, darkness },
    guardian: { scenarioId: guardian.scenarioId, guardian },
    flood: { scenarioId: flood.scenarioId, flood },
    brute: { scenarioId: brute.scenarioId, brute },
    sage: { scenarioId: sage.scenarioId, sage },
    llorona: { scenarioId: llorona.scenarioId, llorona },
    leviathan: { scenarioId: leviathan.scenarioId, leviathan },
    hunter: { scenarioId: hunter.scenarioId, hunter },
    minotaur: { scenarioId: 'minotaur', recentEvents: [] },
  });
  t.after(() => panel.dispose());
  await panel.refresh();
  const select = container.findByAttr('data-role', 'haunt-select');
  const switchBtn = container.findByAttr('data-role', 'btn-switch-haunt');
  const secret = container.findByDataset('unifiedHostSecret');
  const summary = container.findByDataset('unifiedSummary');
  const telemetry = (type) => container.findByAttr('data-role', type + '-telemetry');
  assert.deepEqual(select.children.map((option) => option.value), CONSOLE_HAUNTS);
  assert.deepEqual(select.children.slice(-22).map((option) => option.textContent), [
    'Guardian Wakes', 'The Flood', 'Hulking Brute', 'Speak the Name', 'La Llorona', 'Leviathan', 'Reptilian Hunter', 'The Darkness', 'Pharaoh', 'Mech', 'The Hanged', 'Kraken', 'Shoggoth', 'Camazotz', 'The Moult', 'Star-spawn', 'Smoke in the Lamp', 'Deep One', 'Android Mimic', 'The Spitter', 'Crimson Jack', 'Scarecrow',
  ]);

  async function phase(phaseName) {
    currentStatus.phase = phaseName;
    await panel.refresh();
  }

  async function switchTo(type, scenarioId) {
    await phase('LOBBY');
    select.value = type;
    secret.value = 'private-host-switch-key';
    await switchBtn.onclick();
    const request = switchRequests.at(-1);
    assert.equal(request.method, 'POST');
    assert.deepEqual(request.body, { hauntType: type });
    assert.equal(request.headers['X-Haunt-Host-Secret'], 'private-host-switch-key');
    assert.equal(secret.value, '');
    assert.equal(select.value, type);
    assert.ok(summary.allText().includes('Haunt: ' + type + (scenarioId ? ' (' + scenarioId + ')' : '')));
    for (const inactive of ['guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow'].filter((id) => id !== type)) {
      assert.equal(telemetry(inactive), null);
    }
  }

  await switchTo('guardian', guardian.scenarioId);
  assert.match(telemetry('guardian').allText(), /assemble the party/i);
  await phase('R1');
  assert.match(telemetry('guardian').allText(), /Web cut at hall-fork.*Cut the web at corner-b/s);
  await phase('R2');
  assert.match(telemetry('guardian').allText(), /tribute-door \(invulnerable\)/);
  assert.equal(switchBtn.disabled, true);
  currentStatus.guardian.nameSpoken = true;
  currentStatus.guardian.boss = { present: true, fallen: true, suppressionRemainingMs: 8200, strikerId: 'p1', recoveries: 1 };
  currentStatus.guardian.wipe = { active: true, nodeId: 'mouth', progressMs: 1000, durationMs: 3000 };
  await phase('R3');
  assert.match(telemetry('guardian').allText(), /Recoveries: 1 \/ 3.*NAME SPOKEN.*Guardian fallen.*Striker: p1.*Wipe at mouth: 1s \/ 3s/s);
  assert.equal(telemetry('talos'), null);
  currentStatus.guardian.boss.outcome = 'GUARDIAN_UNMADE';
  await phase('COMPLETE');
  assert.match(telemetry('guardian').allText(), /Guardian unmade/);

  await switchTo('flood', flood.scenarioId);
  await phase('PREP');
  assert.match(telemetry('flood').allText(), /high room at loft/);
  await phase('R2');
  assert.match(telemetry('flood').allText(), /Watchman: p1.*rehearsal rise/s);
  await phase('R3');
  assert.match(telemetry('flood').allText(), /Sealing opens after the first rise/);
  Object.assign(currentStatus.flood.flood, {
    sealOpen: true, risesResolved: 2, risesTotal: 9, deadlineRemainingMs: 90000,
    floodedNodes: [{ nodeId: 'hall' }], sealHp: 40, sealMaxHp: 50,
    arrivals: { inside: 1, living: 2, required: 2 }, repair: { remainingMs: 1000 },
  });
  await panel.refresh();
  assert.match(telemetry('flood').allText(), /Flooded: hall.*Flood time left: 90s.*Rises resolved: 2 \/ 9.*1 \/ 2 living.*Seal: 40 \/ 50 HP.*Seal repair: 1s/s);
  assert.equal(telemetry('drowned'), null);

  await switchTo('brute', brute.scenarioId);
  await phase('R2');
  assert.match(telemetry('brute').allText(), /Barricade: 20 \/ 50.*Repair at spine: 4s \/ 10s.*Swing at the barricade.*manual repair/s);
  Object.assign(currentStatus.brute.brute, {
    failedFalls: 2, windup: null, fall: { strikerId: 'p2', remainingMs: 7000, wipe: { progressMs: 2000, durationMs: 3000 } },
  });
  currentStatus.brute.tags = [{ victimId: 'p1' }];
  await phase('R3');
  assert.match(telemetry('brute').allText(), /Active Chain Tags: 1.*Failed falls: 2 \/ 3.*Window: 7s.*Wipe at mouth: 2s \/ 3s/s);
  currentStatus.brute.barricade.broken = true;
  await panel.refresh();
  assert.match(telemetry('brute').allText(), /Restore the barricade to open the wipe/);

  await switchTo('sage', sage.scenarioId);
  await phase('R2');
  assert.match(telemetry('sage').allText(), /Place a ward at tribute-door.*Practice name: 1 \/ 3/s);
  Object.assign(currentStatus.sage, {
    name: { complete: true },
    banish: { holderId: 'p1', creditMs: 1000, durationMs: 2000, paused: true },
    tier: 2, dreadRadius: 2, impCount: 5, stoned: ['p3'],
  });
  await phase('R3');
  assert.match(telemetry('sage').allText(), /Name ritual: complete.*Turned to stone: 1.*Tier 2.*Ward placed at tribute-door.*Ward held at spine.*Banish paused.*1s \/ 2s/s);
  currentStatus.sage.banish.paused = false;
  await panel.refresh();
  assert.match(telemetry('sage').allText(), /Banish at mouth: 1s \/ 2s/);
  assert.equal(telemetry('dracula'), null);

  await switchTo('llorona', llorona.scenarioId);
  await phase('PREP');
  assert.match(telemetry('llorona').allText(), /carries the keepsake to the mirror/);
  await phase('R2');
  assert.match(telemetry('llorona').allText(), /free practice.*Circle at hall: 1 \/ 2.*Whispers: 3 over 2 beats/s);
  assert.doesNotMatch(telemetry('llorona').allText(), /circle forming/);
  await phase('R3');
  assert.match(telemetry('llorona').allText(), /Intensity: 0 \/ 2.*Keepsake at corner-a.*Bring the keepsake to spine.*Verse 1 \/ 5.*Recoveries: 0 \/ 3.*Sanity drain: 20 per minute/s);
  currentStatus.llorona.circle = { nodeId: 'hall', required: 1, holderIds: ['p2'], complete: false, readyInMs: 2500 };
  await panel.refresh();
  assert.match(telemetry('llorona').allText(), /Circle at hall: 1 \/ 1, circle forming, 3s/);
  Object.assign(currentStatus.llorona, {
    step: 'light', callerId: 'p1', creditMs: 2000, intensity: 1,
    circle: { nodeId: 'hall', required: 2, holderIds: ['p2', 'p3'], complete: true },
    keepsake: { itemId: 'keepsake-1', nodeId: null, carried: true },
    llorona: { recoveries: 1, suppressed: true, suppressedRemainingMs: 4200, banished: false, outcome: null },
  });
  await panel.refresh();
  assert.match(telemetry('llorona').allText(), /Circle at hall: 2 \/ 2 \(complete\).*Intensity: 1 \/ 2.*Keepsake carried by p1.*Light at spine: 2s \/ 5s.*Recoveries: 1 \/ 3.*suppressed: 5s/s);
  currentStatus.llorona.llorona.outcome = 'LLORONA_BANISHED';
  await phase('COMPLETE');
  assert.match(telemetry('llorona').allText(), /La Llorona laid to rest/);

  await switchTo('leviathan', leviathan.scenarioId);
  await phase('PREP');
  assert.match(telemetry('leviathan').allText(), /Seal the coil open at the three anchors/);
  await phase('R2');
  assert.match(telemetry('leviathan').allText(), /rehearsal crush/);
  await phase('R3');
  assert.match(telemetry('leviathan').allText(), /Coil closes in 95s.*Seals set: 0 \/ 2 \(held together\).*Seal held at hall-fork by p2\. Crush lands in 3s.*Crushed \(denied\) at corner-b.*Doors cleared: 3 \/ 5 \(seals locked\).*Denied node: corner-b.*Serpent at spine: 200 \/ 200 HP \(active\).*Recoveries: 0 \/ 3/s);
  Object.assign(currentStatus.leviathan, {
    clearsDone: 5, sealsOpen: true, deniedNode: null,
    seals: { mode: 'simultaneous', required: 2, durationMs: 5000, sealedCount: 0, overlapActive: true, overlapMs: 3000 },
    boss: { present: true, nodeId: 'spine', state: 'WITHDRAWN', withdrawn: true, hp: 80, maxHp: 200, strikerId: 'p2', suppressionRemainingMs: 7000, recoveries: 1, maxRecoveries: 3, outcome: null },
  });
  await panel.refresh();
  assert.match(telemetry('leviathan').allText(), /Doors cleared: 5 \/ 5 \(seals open\).*Seal overlap: 3s \/ 5s.*Leviathan withdrawn: 7s.*Striker: p2.*Recoveries: 1 \/ 3/s);
  currentStatus.leviathan.boss.outcome = 'LEVIATHAN_THREE_SEALS';
  await phase('COMPLETE');
  assert.match(telemetry('leviathan').allText(), /three seals closed/);

  await switchTo('hunter', hunter.scenarioId);
  await phase('PREP');
  assert.match(telemetry('hunter').allText(), /One player holds the mirror at spine while another tags the hunter from mouth/);
  await phase('R2');
  assert.match(telemetry('hunter').allText(), /Practice tag: landed/);
  await phase('R3');
  assert.match(telemetry('hunter').allText(), /Hatchlings standing: 1.*Hunter revealed at hall-fork.*Mirror: held by p1.*Mirror cold: opens in 42s.*Hunter HP: 200 \/ 200.*Tags: 0 \/ 3 \(pin the hunter first\).*Recoveries: 0 \/ 3.*Freeze beam on p2 in 2s/s);
  Object.assign(currentStatus.hunter, {
    mirrorOpensInMs: null, attacks: [],
    hunter: {
      ...currentStatus.hunter.hunter, revealed: false, nodeId: null, pinned: true, recoveries: 1,
      fall: { remainingMs: 9000, strikerId: 'p2', tags: 2, tagsRequired: 3 },
    },
  });
  await panel.refresh();
  const hidden = telemetry('hunter').allText();
  assert.match(hidden, /Hunter hidden.*Mirror ready.*Hunter pinned: 9s left.*Striker: p2.*Tags: 2 \/ 3.*Recoveries: 1 \/ 3/s);
  assert.doesNotMatch(hidden, /hall-fork/, 'a hidden hunter has no node on the console');
  currentStatus.hunter.hunter.outcome = 'HUNTER_EXPOSED';
  await phase('COMPLETE');
  assert.match(telemetry('hunter').allText(), /The hunter is exposed: three tags landed/);

  await switchTo('darkness', darkness.scenarioId);
  await phase('PREP');
  assert.match(telemetry('darkness').allText(), /a second hero watches whoever burns/);
  await phase('R2');
  assert.match(telemetry('darkness').allText(), /Rehearsal burn: not yet/);
  await phase('R3');
  assert.match(telemetry('darkness').allText(), /Shamblers standing: 1.*Anchors burned: 1 \/ 5.*Anchor at hall: burned out.*Anchor at hall-fork: stage 1 \/ 3\. Burn by p1: 2s \/ 5s \(paused: strike the shambler\).*Darkness at mouth \(cannot be struck\): 160 \/ 200.*Darkness moves in 2s, checks in 6s.*Darkness tag on p2 in 1s.*Next shamblers in 12s.*Watcher: stand with the burner/s);
  currentStatus.darkness.outcome = 'DARKNESS_BURNED_OUT';
  await phase('COMPLETE');
  assert.match(telemetry('darkness').allText(), /all five anchors/);

  await phase('LOBBY');
  const release = delayNextStatus();
  const oldRefresh = panel.refresh();
  await switchTo('minotaur');
  release();
  await oldRefresh;
  assert.match(summary.allText(), /Haunt: minotaur/);
  assert.equal(telemetry('sage'), null, 'a late Sage poll cannot restore stale telemetry after the switch');
  assert.equal(telemetry('llorona'), null, 'a late La Llorona poll cannot restore stale telemetry after the switch');
  assert.equal(telemetry('leviathan'), null, 'a late Leviathan poll cannot restore stale telemetry after the switch');
  assert.equal(telemetry('hunter'), null, 'a late Hunter poll cannot restore stale telemetry after the switch');
  assert.equal(telemetry('darkness'), null, 'a late Darkness poll cannot restore stale telemetry after the switch');
  assert.equal(telemetry('drowned'), null, 'stale Flood data cannot activate Drowned telemetry');
});

test('Console v11 only renders shared status and allowlisted log labels', async (t) => {
  const { panel, container, currentStatus } = w12Harness({});
  t.after(() => panel.dispose());
  const markup = '<img src=x onerror=alert(1)>';
  const secrets = ['HIDDEN-WARN', 'HIDDEN-ANSWER', 'HIDDEN-NONCE', 'HIDDEN-METER', 'HIDDEN-HINT', 'HIDDEN-LOG', 'HIDDEN-SPOKEN'];
  Object.assign(currentStatus, {
    hauntType: 'sage', phase: 'R3',
    boss: { hp: 50 },
    wards: { door: { state: 'placed' } },
    director: { name: { answer: secrets[1] }, matchNonce: secrets[2] },
    you: { warning: { target: secrets[0] }, fragment: { text: secrets[1] }, hint: secrets[4] },
    haunt: {
      scenarioId: 'H9-01.name-and-wards',
      name: { progress: 2, revealed: [secrets[6]] },
      wards: { door: { nodeId: markup, state: 'placed' } },
      recentEvents: [
        { type: 'name-complete', phase: secrets[4], nested: { fragments: secrets }, nonce: secrets[2] },
        { type: 'RISE_WARNING', target: secrets[0] },
        secrets[5],
      ],
    },
  });
  currentStatus.players[0].hp = secrets[3];
  await panel.refresh();
  const events = container.findByDataset('unifiedEvents');
  assert.equal(events.allText(), 'Name ritual completed');
  assert.match(container.allText(), /Name ritual: 2 \/ 3/);
  assert.ok(container.allText().includes(markup), 'public node labels are rendered as literal text');
  assert.ok(!container.allDescendants().some((element) => element.tagName === 'IMG'));
  for (const value of secrets) assert.ok(!container.allText().includes(value), value);

  Object.assign(currentStatus, {
    hauntType: 'flood',
    haunt: {
      scenarioId: 'H8-03.high-water',
      flood: { highRoom: 'mouth', risesResolved: 1, risesTotal: 9, warning: { target: secrets[0] } },
      recentEvents: [{ type: 'rise', surge: 'hall', nextWarning: { target: secrets[0] } }],
    },
  });
  await panel.refresh();
  assert.match(container.allText(), /Rises resolved: 1 \/ 9/);
  assert.equal(events.allText(), 'Water rose');
  assert.equal(container.findByAttr('data-role', 'sage-telemetry'), null);
  for (const value of secrets) assert.ok(!container.allText().includes(value), value);
});

test('Console: Camazotz shows a count of unproven phones, the Moult shows only public names, solo included', async (t) => {
  const camazotz = {
    scenarioId: 'H6-02.light-ritual',
    ritual: { banked: 1, needed: 3, ventOpen: true, holderId: 'p1', creditMs: 1000, durationMs: 3000, wardenPresent: false,
      silence: { required: 3, verified: 2, ok: false, missing: 1 } },
    camazotz: { recoveries: 0, suppressed: false },
  };
  const moult = {
    scenarioId: 'H3-03.the-moult.solo-no-traitor', soloHard: true,
    evidence: { collected: 1, required: 3, pieces: [{ nodeId: 'corner-b', state: 'STAGED' }] },
    vote: { open: false, namedTakenId: null, takenLost: false, cleared: [], tier: 0, takenId: 'p2' },
    frozen: ['p1'], beast: { recoveries: 0 }, finale: null,
  };
  const { panel, container, currentStatus } = w12Harness({
    camazotz: { scenarioId: camazotz.scenarioId, camazotz },
    moult: { scenarioId: moult.scenarioId, moult },
  });
  t.after(() => panel.dispose());
  await panel.refresh();
  const select = container.findByAttr('data-role', 'haunt-select');
  const secret = container.findByDataset('unifiedHostSecret');
  async function show(type) {
    currentStatus.phase = 'LOBBY';
    await panel.refresh();
    select.value = type;
    secret.value = 'private-host-switch-key';
    await container.findByAttr('data-role', 'btn-switch-haunt').onclick();
    currentStatus.phase = 'R3';
    await panel.refresh();
    return container.findByAttr('data-role', type + '-telemetry').allText();
  }
  const bats = await show('camazotz');
  assert.match(bats, /Lights kindled: 1 \/ 3/);
  assert.match(bats, /Silence not proven: 1 of 3 phones/);
  assert.match(bats, /No warden near the vent/);
  const beast = await show('moult');
  assert.match(beast, /Proof: 1 \/ 3/);
  assert.match(beast, /Proof waits at corner-b/);
  assert.match(beast, /Frozen: p1/);
  assert.doesNotMatch(beast, /Taken was|p2/);
});

test('Console: Star-spawn shows the real circle need, the Smoke shows no HP, answer or private words', async (t) => {
  const star = {
    scenarioId: 'H2-03.star-spawn-clock', countdownRemainingMs: 60_000, sky: { state: 'open' }, lamps: [],
    cards: [{ id: 'card-1', name: 'Ithaqra', struck: false }],
    ritual: { step: 'idle', alignments: 1, alignmentTarget: 3, holdOutMs: 0, tier: 0,
      circle: { nodeId: 'hall', required: 2, holderIds: ['p1'] }, sitOutIds: ['p2'] },
    starSpawn: { suppressionStrikers: 2, recoveries: 0, hp: 9, maxHp: 12 },
  };
  const lamp = {
    scenarioId: 'H5-02.lamp-wish',
    wish: { lampNodeId: 'hall', lampOpen: false, deskNodeId: 'spine', progressMs: 0, durationMs: 5000,
      slots: [['sit down', 'stand up']], endings: [{ id: 'seal', text: 'Seal it' }], pages: [], twisted: 1, twists: [], tier: 0,
      answer: ['ANSWER-WORD'] },
    smoke: { nodeId: 'hall', hp: 77, maxHp: 99 }, notebook: { traps: [{ word: 'TRAP-WORD' }] },
  };
  const { panel, container, currentStatus } = w12Harness({
    'star-spawn': { scenarioId: star.scenarioId, 'star-spawn': star },
    lamp: { scenarioId: lamp.scenarioId, lamp },
  });
  t.after(() => panel.dispose());
  await panel.refresh();
  const select = container.findByAttr('data-role', 'haunt-select');
  const secret = container.findByDataset('unifiedHostSecret');
  async function show(type) {
    currentStatus.phase = 'LOBBY';
    await panel.refresh();
    select.value = type;
    secret.value = 'private-host-switch-key';
    await container.findByAttr('data-role', 'btn-switch-haunt').onclick();
    currentStatus.phase = 'R3';
    await panel.refresh();
    return container.findByAttr('data-role', type + '-telemetry').allText();
  }
  const sky = await show('star-spawn');
  assert.match(sky, /Circle holders at hall: 1 \/ 2 needed/);
  assert.match(sky, /Cannot speak the next name: p2/);
  assert.match(sky, /Stun needs two strikers/);
  assert.doesNotMatch(sky, /everyone else/i);
  const smoke = await show('lamp');
  assert.match(smoke, /Words 1: sit down \| stand up/);
  assert.match(smoke, /Twisted wishes: 1 \/ 3/);
  assert.doesNotMatch(smoke, /\bHP\b|77|99|ANSWER-WORD|TRAP-WORD|djinn|jinn|genie|demon/i);
});

test('Console: Deep One cues the speaker, the mimic counts holders, the Spitter says why nothing scored', async (t) => {
  const deep = {
    scenarioId: 'H2-01.deep-one-name',
    ritual: { step: 'mirror', speakerId: 'p1', spokenCardId: 'card-2', creditMs: 5000, durationMs: 5000, surfaced: true,
      poolNodeId: 'mouth', readings: 3, readingsNeeded: 3, readerId: 'p2', readByIds: ['p2'], wrongNames: 0, tier: 0,
      cards: [{ id: 'card-2', glyphs: ['hook', 'eye', 'tooth'], struck: false }], circle: { nodeId: 'hall', required: 1, holderIds: [] } },
    deepOne: { recoveries: 0 }, tide: {},
  };
  const mimic = {
    scenarioId: 'H10-02.third-call', android: { state: 'CORE_OUT', nodeId: 'spine' }, calls: { ventNodeId: 'spine', next: 3 },
    breaker: { heldBy: null }, down: { coreOut: true }, shutdown: { holders: 1, required: 2, creditMs: 0, durationMs: 5000 },
  };
  const spitter = {
    scenarioId: 'H1-03.own-mess', spitter: { present: true, nodeId: 'mouth' }, puddles: [], score: 1, scoreNeeded: 3,
    cutWarning: true, recentEvents: [{ type: 'no-score', reason: 'hardened' }],
  };
  const views = { 'deep-one': deep, mimic, spitter };
  const { panel, container, currentStatus } = w12Harness(Object.fromEntries(
    Object.entries(views).map(([type, view]) => [type, { scenarioId: view.scenarioId, [type]: view }])));
  t.after(() => panel.dispose());
  await panel.refresh();
  const select = container.findByAttr('data-role', 'haunt-select');
  const secret = container.findByDataset('unifiedHostSecret');
  async function show(type) {
    currentStatus.phase = 'LOBBY';
    await panel.refresh();
    select.value = type;
    secret.value = 'private-host-switch-key';
    await container.findByAttr('data-role', 'btn-switch-haunt').onclick();
    currentStatus.phase = 'R3';
    await panel.refresh();
    return container.findByAttr('data-role', type + '-telemetry').allText();
  }
  const elder = await show('deep-one');
  assert.match(elder, /p1: finish now!/);
  assert.match(elder, /Saying: card-2 \(hook, eye, tooth\)/);
  assert.match(elder, /Circle holders at hall: 0 \/ 1 needed/);
  assert.match(elder, /Has read this name: p2/);
  assert.doesNotMatch(elder, /cannot speak|everyone/i);
  const android = await show('mimic');
  assert.match(android, /1 holding, 2 holders needed/);
  assert.doesNotMatch(android, /everyone/i);
  const spit = await show('spitter');
  assert.match(spit, /cuts the house/);
  assert.match(container.allText(), /No score: its hide is still hard/);
});

test('Console: Crimson Jack names the Heir, counts down the pass, says why it passed, and never says what was wrong', async (t) => {
  const jack = {
    scenarioId: 'H0-02.lay-him-right', heirId: 'p2', heirPassInMs: 7000,
    jack: { risen: true, nodeId: 'mouth', down: false, braced: true, hp: 100, maxHp: 200 },
    rite: { playerId: null, wrongRests: 1, creditMs: 0, durationMs: 5000 },
    door: { nodeId: 'hall-fork', holderIds: ['p1'], barred: false }, gifts: [{ name: 'coin', carriedBy: 'p2' }],
    recentEvents: [{ type: 'wrong-rest' }, { type: 'heir-changed', reason: 'idle' }],
  };
  const { panel, container, currentStatus } = w12Harness({
    'crimson-jack': { scenarioId: jack.scenarioId, 'crimson-jack': jack },
  });
  t.after(() => panel.dispose());
  await panel.refresh();
  container.findByAttr('data-role', 'haunt-select').value = 'crimson-jack';
  container.findByDataset('unifiedHostSecret').value = 'private-host-switch-key';
  await container.findByAttr('data-role', 'btn-switch-haunt').onclick();
  currentStatus.phase = 'R3';
  await panel.refresh();
  const text = container.findByAttr('data-role', 'crimson-jack-telemetry').allText();
  assert.match(text, /Heir: p2/);
  assert.match(text, /Role passes in 7/);
  assert.match(text, /Jack is up at mouth \(HE IS BRACED\)/);
  assert.match(text, /held by p1/);
  assert.match(text, /p2 carries the coin/);
  assert.match(text, /Wrong rests: 1 \/ 3/);
  assert.match(container.allText(), /The Heir role passed: the Heir sat idle/);
  assert.match(container.allText(), /That was not the way to lay him/);
  assert.doesNotMatch(container.allText(), /wrong (spot|gift|facing)/i);
});

test('Console: Scarecrow shows who watches, too many eyes, the lash, rooted, knots, gates, locks and revives', async (t) => {
  const straw = {
    present: true, nodeId: 'mouth', watched: true, watcherId: 'p2', eyeLeftMs: 5000, crowded: true, lashInMs: 3000,
    rootedMs: 2000, shriekMs: 0, knots: 1, knotsNeeded: 3, knotLockMs: 20000, gates: 1, gateLimit: 3, hp: 150, maxHp: 200,
  };
  const scarecrow = {
    scenarioId: 'H0-04.dont-look-away', scarecrow: straw, gazeReadyIds: ['p1'], gazeNeeded: 2,
    attacks: [{ kind: 'lash', nodeIds: ['mouth', 'spine'], hitInMs: 1000 }, { kind: 'scythe', nodeIds: ['mouth', 'spine'], hitInMs: 1500 },
      { kind: 'dive', targetId: 'p1', hitInMs: 1000 }],
    holds: [{ playerId: 'p1', kind: 'scarecrow-cut', creditMs: 2000, durationMs: 4000 }],
    recentEvents: [{ type: 'lash' }, { type: 'creak' }, { type: 'knot-cut' }],
  };
  const { panel, container, currentStatus } = w12Harness({ scarecrow: { scenarioId: scarecrow.scenarioId, scarecrow } });
  t.after(() => panel.dispose());
  await panel.refresh();
  container.findByAttr('data-role', 'haunt-select').value = 'scarecrow';
  container.findByDataset('unifiedHostSecret').value = 'private-host-switch-key';
  await container.findByAttr('data-role', 'btn-switch-haunt').onclick();
  currentStatus.phase = 'PREP';
  await panel.refresh();
  const telemetry = () => container.findByAttr('data-role', 'scarecrow-telemetry').allText();
  assert.match(telemetry(), /Phones ready to watch: 1 \(needed: 2\): p1/);
  currentStatus.phase = 'R3';
  currentStatus.revives = [{ reviverId: 'p1', targetId: 'p2', remainingMs: 2000 }];
  await panel.refresh();
  const text = telemetry();
  assert.match(text, /Watched by p2: eyes give out in 5/);
  assert.match(text, /TOO MANY EYES: spares look away, or it lashes in 3/);
  assert.match(text, /LASH in 1(\.0)?s at mouth, spine/);
  assert.match(text, /CREAK: it moves to spine/);
  assert.match(text, /A crow dives at p1/);
  assert.match(text, /Rooted for 2/);
  assert.match(text, /Knots cut: 1 \/ 3/);
  assert.match(text, /Next knot locked for 20/);
  assert.match(text, /p1 is cutting: 2/);
  assert.match(text, /Gate reached: 1 \/ 3/);
  assert.match(container.allText(), /Reviving: p1 -> p2/);
  assert.match(container.allText(), /Too many eyes: it lashes out/);
  assert.match(container.allText(), /A knot is cut/);
});

test('Console: the night shows ready marks, purses, the merchant, and a recap, and Start names who is not ready', async (t) => {
  const { panel, container, currentStatus } = w12Harness({});
  t.after(() => panel.dispose());
  const [a, b] = currentStatus.players;
  const xss = '<img src=x onerror=1>';
  currentStatus.phase = 'PREP';
  currentStatus.night = {
    version: 1, kid: false, pickMode: 'math', waiting: [xss], tutorial: null, reveal: null, merchant: null, recap: null, shop: [],
    players: [{ id: a.id, ready: true, rank: 2, coins: 35, held: 'Brick' }, { id: b.id, ready: false, rank: 1, coins: 0, held: null, ghost: true }],
  };
  await panel.refresh();
  const players = container.findByDataset('unifiedPlayers').allText();
  assert.match(players, /35c[\s\S]*level 2[\s\S]*holds Brick/);
  assert.match(players, /not ready[\s\S]*ghost/);
  container.findByDataset('unifiedHostSecret').value = 'k';
  await container.findByAttr('data-role', 'btn-start').onclick();
  assert.ok(container.findByDataset('unifiedMessage').textContent.includes('Not ready: ' + xss), 'as text, never as markup');
  assert.equal(container.findByAttr('data-role', 'btn-start-anyway').hidden, false);
  currentStatus.phase = 'BREATHER_1';
  Object.assign(currentStatus.night, { merchant: { name: 'MyR5', line: 'You died twice. Buy this.' }, shop: [{ name: 'Brick', cost: 20 }] });
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'night-merchant').allText(), /You died twice\. Buy this\.[\s\S]*Brick 20c/);
  currentStatus.phase = 'COMPLETE';
  Object.assign(currentStatus.night, { merchant: null, recap: {
    won: true, name: 'the Mimic', best: 'Ann brought Sam back.', falseWhispers: [{ name: 'Sam', text: 'The cellar is safe.' }],
    players: [{ name: 'Ann', title: 'Lifesaver', objectives: 2, revives: 1, downs: 0, ghostActs: 0, items: [{ name: 'Brick', uses: 2 }], coins: 20, xp: 120, rank: 2, rankUp: true }],
  } });
  await panel.refresh();
  assert.match(container.findByAttr('data-role', 'unified-night').allText(), /You beat the Mimic[\s\S]*Ann brought Sam back[\s\S]*Lifesaver[\s\S]*used Brick x2[\s\S]*\+120 XP[\s\S]*Level 2![\s\S]*A lie told to Sam/);
  assert.equal(container.findByAttr('data-role', 'btn-next-haunt').disabled, false);
});
