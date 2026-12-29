import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import { registerTvCalibration } from '../dist/tv-calibration.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'haunt-tv-'));
let db, store, registerDesktopRoutes;
before(async () => {
  const cwd = process.cwd();
  try {
    process.chdir(scratch);
    db = await import('../dist/database.js');
    const { CaptureStore } = await import('../dist/capture-store.js');
    store = new CaptureStore({ databasePath: db.getDatabasePath(), mediaDirectory: join(scratch, 'media') });
    ({ registerDesktopRoutes } = await import('../dist/desktop-routes.js'));
  } finally { process.chdir(cwd); }
});
after(() => {
  store?.close();
  db?.closeDatabase();
  rmSync(scratch, { recursive: true, force: true });
});

async function openDisplay(t, enabled) {
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  const io = new Server(server, { serveClient: false });
  t.after(() => new Promise(resolve => io.close(resolve)));
  const saved = process.env.HAUNT_TV;
  try {
    process.env.HAUNT_TV = enabled ? '1' : '0';
    registerDesktopRoutes(app, io, store, () => 'http://user:secret@192.168.0.7:3100/path?token=forbidden#private', undefined, root);
  } finally {
    if (saved === undefined) delete process.env.HAUNT_TV;
    else process.env.HAUNT_TV = saved;
  }
  // Synthetic scan lead only. Use the real calibration controller and display.
  let expired = false, paused = false, phase = 'LOBBY';
  const tv = registerTvCalibration(app, {
    frame: () => 'test-floor', seat: req => req.headers['x-haunt-player-id'] || 'lead',
    connections: () => new Map([['lead', 'socket1'], ['guest', 'socket2']]),
    phase: () => phase, paused: () => paused,
    hasSeat: id => id === 'lead' && !expired, alignedPosition: () => [0, 1.5, 0],
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    scan() { expired = false; tv.reset('lead'); },
    pause(value) { paused = value; },
    setPhase(value) { phase = value; },
    expire() { expired = true; },
  };
}

test('TV links and artwork are opt-in and restricted to the host PC', async t => {
  for (const enabled of [false, true]) {
    const { base } = await openDisplay(t, enabled);
    const html = await (await fetch(base + '/host')).text();
    assert.equal(html.includes('href="/tv"'), enabled);
    assert.ok(!(await (await fetch(base + '/map')).text()).includes('href="/tv"'));
    for (const path of ['/tv', '/assets/tv-mark-v1.png', '/api/tv-join', '/assets/tv-voxels.js']) {
      const response = await fetch(base + path);
      assert.equal(response.status, enabled ? 200 : 404);
      if (!enabled) continue;
      assert.match(response.headers.get('cache-control'), /no-store/);
      if (path === '/api/tv-join') {
        const origin = 'http://192.168.0.7:3100';
        const { modules } = QRCode.create(origin, { errorCorrectionLevel: 'M' });
        assert.deepEqual(await response.json(), { origin, size:modules.size, bits:modules.data.join('') });
      } else assert.match(response.headers.get('content-type'), path === '/tv' ? /html/ : path.endsWith('.js') ? /javascript/ : /image\/png/);
      assert.equal((await fetch(base + path, { headers: { Origin: 'http://untrusted.example' } })).status, 403);
    }
  }
});

test('TV scale locks a stationary 22 cm mark and invalidates it on display or scan changes',
  { timeout: 45_000 }, async t => {
    const require = createRequire(import.meta.url);
    const playwright = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
    try { require.resolve(playwright); }
    catch (error) {
      if (process.env.HAUNT_PLAYWRIGHT_MODULE || error.code !== 'MODULE_NOT_FOUND') throw error;
      return t.skip('Set HAUNT_PLAYWRIGHT_MODULE to run the desktop browser checks');
    }
    const { base, scan, expire, pause, setPhase } = await openDisplay(t, true);
    const browser = await require(playwright).chromium.launch({
      headless: true, executablePath: process.env.HAUNT_CHROMIUM_EXECUTABLE,
    });
    t.after(() => browser.close());
    const panel = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await panel.goto(base + '/host');
    const opened = panel.waitForEvent('popup');
    await panel.getByRole('link', { name: /Set up TV alignment/ }).click();
    const page = await opened;
    page.setDefaultTimeout(4000);
    await page.waitForURL(base + '/tv');
    const mark = page.locator('#mark');
    const confirm = page.getByRole('checkbox');
    const lock = page.getByRole('button', { name: 'Lock picture' });
    const status = async () => (await fetch(base + '/api/tv-calibration')).json();
    const measure = async () => {
      assert.ok(await mark.isHidden());
      assert.ok(await lock.isDisabled());
      await confirm.check();
      const before = await page.locator('#square').boundingBox();
      await lock.click();
      await mark.waitFor();
      assert.deepEqual(await mark.boundingBox(), before);
      const state = await status();
      assert.equal(state.widthMeters, 0.22);
      assert.equal(state.artwork, 'tv-mark-v1');
      return state.revision;
    };
    const invalidate = async action => {
      const cleared = page.waitForResponse(r => r.request().method() === 'DELETE');
      await action();
      assert.equal((await cleared).status(), 200);
      assert.equal((await status()).revision, null);
      assert.ok(await mark.isHidden());
      assert.ok(!(await confirm.isChecked()));
    };
    const rescan = page.getByText(/No active scanner.*scan the floor again/);
    const method = page.locator('#method');
    const card = page.locator('#card');
    assert.equal(await method.inputValue(), 'card');
    for (const key of ['Home', 'End', 'ArrowLeft']) {
      await page.getByRole('slider').press(key);
      const square = await page.locator('#square').boundingBox();
      const outline = await card.boundingBox();
      assert.ok(Math.abs(outline.width - square.width * 85.6 / 220) < .05);
      assert.ok(Math.abs(outline.height - square.width * 53.98 / 220) < .05);
    }
    await confirm.check();
    await method.selectOption('ruler');
    assert.ok(await card.isHidden() && await lock.isDisabled());
    await method.selectOption('card');
    await confirm.check();
    await lock.click();
    await rescan.waitFor();
    assert.ok(await mark.isHidden());
    scan();
    await confirm.check();
    await page.getByRole('slider').press('ArrowLeft');
    const revision = await measure();
    assert.ok(await card.isHidden());
    await page.getByRole('heading', { name:'Aim at the crow' }).waitFor();
    await page.getByText(/tap ROOM READY/).waitFor();
    const initialCrow = await mark.boundingBox();
    setPhase('PREP');
    await page.getByText(/Prep alignment needs v51/).waitFor();
    pause(true);
    await page.getByText('Alignment paused', { exact:true }).waitFor();
    pause(false);
    setPhase('R1');
    await page.getByRole('heading', { name:'TV alignment closed' }).waitFor();
    assert.ok(await page.getByText(/Waiting for the lead phone/).isHidden());
    assert.deepEqual(await mark.boundingBox(), initialCrow);
    setPhase('LOBBY');
    await page.getByText(/tap ROOM READY/).waitFor();
    const registerLead = revision => fetch(base + '/api/rooms/test/tv-mark', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, connection:'socket1', frameId: 'test-floor', at: [0, 1, 1], turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] }),
    });
    assert.equal((await registerLead(revision)).status, 204);
    await page.getByRole('heading', { name: 'Line up the phones' }).waitFor();
    await page.getByText(/tap JOIN ROOM/).waitFor();
    // One transient host error, then a successful poll with the original revision.
    const poll = r => r.url().endsWith('/api/tv-calibration') && r.request().method() === 'GET';
    await page.route('**/api/tv-calibration', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.waitForResponse(r => poll(r) && r.status() === 503);
    await page.waitForResponse(r => poll(r) && r.ok());
    assert.equal((await status()).revision, revision);
    assert.ok(await mark.isVisible());
    const at = await mark.boundingBox();
    const scene = name => page.locator('canvas[data-scene="' + name + '"]').waitFor();
    const fallback = page.getByRole('button', { name: 'Allow remaining phones in 2D' });
    await scene('code');
    const codeAt = await page.locator('#voxels').boundingBox();
    assert.ok(await fallback.isVisible());
    const ready = await fetch(base + '/api/rooms/test/tv-ready', {
      method: 'POST', headers: { 'Content-Type':'application/json', 'x-haunt-player-id':'guest' },
      body: JSON.stringify({ frameId:'test-floor', revision, connection:'socket2' }),
    });
    assert.equal(ready.status, 204);
    await scene('turning');
    pause(true);
    await page.getByRole('heading', { name:'Haunt paused' }).waitFor();
    const canvas = page.locator('#voxels');
    const frozen = await canvas.screenshot();
    await page.waitForResponse(r => poll(r) && r.ok());
    assert.deepEqual(await canvas.screenshot(), frozen);
    pause(false);
    await scene('emblem');
    assert.deepEqual(await canvas.boundingBox(), codeAt);
    assert.deepEqual(await mark.boundingBox(), at);
    await page.getByRole('button', { name:'Show join code' }).click();
    await scene('code');
    await page.getByRole('button', { name:'Show emblem' }).click();
    await scene('emblem');
    setPhase('BREATHER_1');
    await page.getByRole('heading', { name:'The shop is open' }).waitFor();
    await page.getByText(/Tap SHOP, then 3D SHOP/).waitFor();
    setPhase('LOBBY');
    await invalidate(() => page.setViewportSize({ width: 1320, height: 760 }));
    await scene('code');
    await page.emulateMedia({ reducedMotion:'reduce' });
    const second = await measure();
    // A host can start with an older or manual player still waiting on the
    // roster. Explicit fallback must remain reachable throughout that game.
    setPhase('PREP');
    await page.getByText(/Prep alignment needs v51/).waitFor();
    assert.equal((await registerLead(second)).status, 204);
    await page.getByRole('heading', { name:'Line up the phones' }).waitFor();
    assert.ok(await fallback.isVisible());
    pause(true);
    await page.getByRole('heading', { name:'Haunt paused' }).waitFor();
    assert.ok(await fallback.isDisabled());
    pause(false);
    for (const phase of ['R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3']) {
      setPhase(phase);
      const title = phase.startsWith('BREATHER') ? 'The shop is open' : 'The haunt is live';
      await page.getByRole('heading', { name:title }).waitFor();
      assert.ok(await fallback.isVisible() && await fallback.isEnabled(), phase);
    }
    await fallback.click();
    await scene('emblem');
    assert.equal((await status()).morph, true);
    setPhase('LOBBY');
    const cdp = await page.context().newCDPSession(page);
    await invalidate(() => cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1320, height: 760, deviceScaleFactor: 1.5, mobile: false,
    }));
    await measure();
    await invalidate(() => page.getByRole('button', { name: 'Full screen' }).click());
    await measure();
    await invalidate(() => page.getByRole('button', { name: 'Reset' }).click());
    await measure();
    scan();
    await mark.waitFor({ state: 'hidden' });
    assert.ok(await lock.isDisabled());
    await measure();
    expire();
    await rescan.waitFor();
    assert.ok(await mark.isHidden());
    assert.equal((await status()).revision, null);
    scan();
    await measure();
    await page.goto('about:blank');
    await t.waitFor(async () => !(await status()).revision);
  });

test('screen size needs full screen, never shrinks a too-large marker and uses CSS pixels once', async t => {
  const require = createRequire(import.meta.url);
  const moduleName = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
  try { require.resolve(moduleName); }
  catch (error) {
    if (process.env.HAUNT_PLAYWRIGHT_MODULE || error.code !== 'MODULE_NOT_FOUND') throw error;
    return t.skip('Set HAUNT_PLAYWRIGHT_MODULE to run the desktop browser checks');
  }
  const { base, scan } = await openDisplay(t, true);
  scan();
  const browser = await require(moduleName).chromium.launch({
    headless:true, executablePath:process.env.HAUNT_CHROMIUM_EXECUTABLE,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:1.5 });
  page.setDefaultTimeout(5000);
  await page.goto(base + '/tv?inches=21.5');
  const confirm = page.getByRole('checkbox');
  const lock = page.locator('#lock');
  const input = page.locator('#inches');
  assert.equal(await input.inputValue(), '21.5');
  assert.ok(await confirm.isDisabled() && await lock.isDisabled());
  await page.locator('#fullscreen').click();
  await page.getByText(/Picture sized for a 21.5/).waitFor();
  assert.equal((await page.locator('#square').boundingBox()).width, 887);
  for (const bad of ['', '10', '151']) {
    await input.fill(bad);
    assert.ok(await confirm.isDisabled() && await lock.isDisabled());
  }
  await input.fill('55');
  await confirm.check();
  await input.fill('65');
  assert.ok(!(await confirm.isChecked()) && await lock.isDisabled());
  await confirm.check();
  await lock.click();
  await page.locator('#mark').waitFor();
  assert.equal((await page.locator('#mark').boundingBox()).width, 294);
  assert.equal((await (await fetch(base + '/api/tv-calibration')).json()).widthMeters, .22);
  const released = page.waitForResponse(r => r.request().method() === 'DELETE');
  await page.locator('#fullscreen').click();
  assert.equal((await released).status(), 200);
  assert.ok(await confirm.isDisabled() && await lock.isDisabled());
});
