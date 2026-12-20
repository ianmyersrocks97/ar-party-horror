import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import QRCode from 'qrcode';
import { DESKTOP_HTML } from '../dist/desktop-pages.js';
import { identity4x4, validateRoomPackageV2 } from '../dist/room-package-v2.js';

const require = createRequire(import.meta.url);
const session = {
  partyId: 'TEST01',
  controllerToken: 'fake-controller',
  setId: 'set-test',
  uploadToken: 'fake-upload',
  jobId: 'job-test',
};
const { setId, jobId } = session;
const roomId = 'test-room';
const frameId = 'a'.repeat(64);
const mapRevision = 2;
const etag = '"rev-1-test"';
const pairingPath = '/api/map-jobs/' + jobId + '/phone-pairing';
const packagePath = '/api/rooms/' + roomId + '/package';
const roomPackage = {
  schemaVersion: 'haunt-room-package/2.0',
  version: '2.0',
  roomId, frameId, mapRevision, jobId, setId,
  reconstructionBackend: 'mapanything-apache',
  units: 'meters',
  metersPerUnit: 1,
  scaleConfidence: 0.92,
  coordinateSystem: 'right-handed; +X right; +Y up; -Z forward',
  up: [0, 1, 0],
  matrixConvention: 'row-major nested 4x4; column vectors; left multiplication',
  reconstructionToRoom: identity4x4(),
  roomToReconstruction: identity4x4(),
  roomToARWorld: null,
  bounds: { min: [0, 0, 0], max: [4, 3, 4] },
  actorClearanceMeters: 0.3,
  assets: {
    visual: { path: 'scene.glb', sha256: frameId, bytes: 2048 },
    collision: null, occlusion: null, cameras: null, frames: null,
    localizationIndex: { path: 'localization.json', sha256: 'c'.repeat(64), bytes: 256 },
  },
  landmarks: [],
  nodeBindings: [],
  tracking: {
    relocalizationMethod: 'xfeat-lightglue-pnp',
    readiness: 'pc_verified',
    physicalPhoneQualified: false,
  },
  physicsReadiness: 'unqualified',
  sourceClips: [{ clipId: 'clip-test', sha256: frameId, bytes: 4096 }],
};

test('desktop preview explicitly installs calibration and keeps phone pairing private', { timeout: 30000 }, async (t) => {
  const moduleName = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
  try {
    require.resolve(moduleName);
  } catch (error) {
    if (process.env.HAUNT_PLAYWRIGHT_MODULE || error.code !== 'MODULE_NOT_FOUND') throw error;
    return t.skip('Install Playwright and Chromium or set HAUNT_PLAYWRIGHT_MODULE');
  }

  validateRoomPackageV2(roomPackage);
  const server = createServer((_request, response) => response.writeHead(404).end());
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const hostUrl = 'http://127.0.0.1:' + server.address().port;
  const desktopUrl = hostUrl + '/host';
  const pairingUrl = hostUrl + '/#haunt-pair?setId=' + setId + '&jobId=' + jobId + '&capability=' + Buffer.alloc(32, 7).toString('base64url');
  const qr = await QRCode.toDataURL(pairingUrl);
  const { chromium } = require(moduleName);
  const browser = await chromium.launch({
    executablePath: process.env.HAUNT_CHROMIUM_EXECUTABLE,
    headless: true,
    timeout: 10000,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.addInitScript((saved) => {
    localStorage.setItem('ar-party-desktop', JSON.stringify(saved));
    window.copiedPairing = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copiedPairing.push(text); } },
    });
  }, session);

  let installed = false;
  let deferIssue = false;
  const delayedIssue = Promise.withResolvers();
  const packageRequests = [];
  const issueRequests = [];
  const job = { jobId, status: 'reconstruction_preview', revision: mapRevision, backendConfigured: true };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/host') return route.fulfill({ contentType: 'text/html', body: DESKTOP_HTML });
    if (path === '/assets/map-viewer.mjs') {
      return route.fulfill({
        contentType: 'text/javascript',
        body: 'export async function showMap() { return { reset() {}, dispose() {} }; }',
      });
    }
    if (path === '/assets/unified-panel.mjs') {
      return route.fulfill({
        contentType: 'text/javascript',
        body: 'export function mountUnifiedPanel() { return { dispose() {} }; }',
      });
    }
    if (path === '/api/desktop/parties/' + session.partyId) {
      return route.fulfill({ json: { room: { phase: 'lobby' }, backendConfigured: true } });
    }
    if (path === '/api/captures/' + setId) {
      return route.fulfill({ json: { revision: mapRevision, clips: [], latestJob: job } });
    }
    if (path === '/api/map-jobs/' + jobId) return route.fulfill({ json: job });
    if (path === pairingPath && request.method() === 'GET') {
      return route.fulfill({ json: {
        ready: installed, canInstall: true, phase: 'LOBBY', setId, jobId, frameId, roomId,
        mapRevision: installed ? mapRevision : 1,
        activeFrameId: installed ? frameId : 'b'.repeat(64),
        localizationAvailable: true,
        reason: installed ? null : 'Install the matching calibrated package.',
      } });
    }
    if (path === pairingPath && request.method() === 'POST') {
      issueRequests.push({ body: request.postDataJSON(), auth: request.headers().authorization });
      if (deferIssue) await delayedIssue.promise;
      return route.fulfill({ status: 201, json: { setId, jobId, frameId, mapRevision, roomId, pairingUrl, qrDataUrl: qr } });
    }
    if (path === packagePath) {
      const method = request.method();
      packageRequests.push({
        method, auth: request.headers().authorization, ifMatch: request.headers()['if-match'],
        body: method === 'PUT' ? request.postDataJSON() : undefined,
      });
      if (method === 'PUT') installed = true;
      return route.fulfill({
        headers: { etag: installed ? '"rev-2-test"' : etag },
        json: installed ? roomPackage : { ...roomPackage, frameId: 'b'.repeat(64), mapRevision: 1 },
      });
    }
    return route.fulfill({ status: 404, json: { error: 'Unexpected fixture path: ' + path } });
  });

  const navigations = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  const waitEnabled = (id) => page.waitForFunction((selector) => {
    const button = document.querySelector(selector);
    return button && !button.disabled;
  }, id);
  const pairing = page.locator('details#phonePairing');
  const summary = pairing.locator('summary');
  const qrImage = page.locator('#pairingQr');
  const copy = page.locator('#pairingCopy');
  const hide = page.locator('#pairingHide');
  const create = page.locator('#pairingCreate');

  await page.goto(desktopUrl);
  await page.locator('#previewStatus').filter({ hasText: /Preview loaded/ }).waitFor();
  await summary.waitFor();
  assert.equal(await pairing.evaluate((details) => details.open), false);
  await qrImage.waitFor({ state: 'hidden' });
  await summary.click();
  await page.locator('#pairingStatus').waitFor();
  await waitEnabled('#pairingFile');
  assert.equal(issueRequests.length, 0);
  await page.locator('input[type=file]#pairingFile').setInputFiles({
    name: 'calibrated-room.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(roomPackage)),
  });
  await waitEnabled('#pairingInstall');
  assert.equal(packageRequests.some(({ method }) => method === 'PUT'), false);
  await page.locator('#pairingInstall').click();
  await waitEnabled('#pairingCreate');
  assert.deepEqual(packageRequests.map(({ method }) => method), ['GET', 'GET', 'PUT']);
  assert.deepEqual(packageRequests[2], {
    method: 'PUT', auth: 'Bearer ' + session.controllerToken, ifMatch: etag, body: roomPackage,
  });
  assert.equal(issueRequests.length, 0);
  assert.deepEqual(await page.evaluate(() => window.copiedPairing), []);

  await create.click();
  await qrImage.waitFor();
  assert.equal(await qrImage.getAttribute('src'), qr);
  assert.deepEqual(await page.evaluate(() => window.copiedPairing), []);
  await copy.click();
  await page.waitForFunction((url) => window.copiedPairing.includes(url), pairingUrl);
  await hide.click();
  assert.equal(await pairing.evaluate((details) => details.open), false);
  assert.notEqual(await qrImage.getAttribute('src'), qr);

  await summary.click();
  await qrImage.waitFor({ state: 'hidden' });
  deferIssue = true;
  const post = (request) => new URL(request.url()).pathname === pairingPath && request.method() === 'POST';
  const pendingRequest = page.waitForRequest(post);
  const settled = Promise.withResolvers();
  page.on('requestfinished', (req) => { if (post(req)) settled.resolve('finished'); });
  page.on('requestfailed', (req) => { if (post(req)) settled.resolve(req.failure()?.errorText); });
  await create.click();
  await pendingRequest;
  await hide.click();
  // Reopen before delivering the old response so a check of details.open alone cannot pass.
  await summary.click();
  delayedIssue.resolve();
  assert.match(await settled.promise, /^(finished|net::ERR_ABORTED)$/);
  await waitEnabled('#pairingCreate');
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  await qrImage.waitFor({ state: 'hidden' });
  assert.notEqual(await qrImage.getAttribute('src'), qr);
  assert.deepEqual(issueRequests, Array.from({ length: 2 }, () => ({
    auth: 'Bearer ' + session.controllerToken, body: { frameId, mapRevision },
  })));
  assert.deepEqual(await page.evaluate(() => window.copiedPairing), [pairingUrl]);
  assert.equal(await page.evaluate(() => JSON.stringify([
    Object.entries(localStorage), Object.entries(sessionStorage),
  ]).includes('capability=')), false);
  assert.deepEqual(navigations, [desktopUrl]);
  assert.equal(context.pages().length, 1);
});
