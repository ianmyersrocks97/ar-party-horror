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
    registerDesktopRoutes(app, io, store, () => 'http://127.0.0.1', undefined, root);
  } finally {
    if (saved === undefined) delete process.env.HAUNT_TV;
    else process.env.HAUNT_TV = saved;
  }
  // Synthetic scan lead only. Use the real calibration controller and display.
  let expired = false;
  const scan = registerTvCalibration(app, {
    frame: () => 'test-floor', seat: () => 'lead',
    hasSeat: id => id === 'lead' && !expired, alignedPosition: () => [0, 1.5, 0],
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    scan() { expired = false; scan('lead'); },
    expire() { expired = true; },
  };
}

test('TV links and artwork are opt-in and restricted to the host PC', async t => {
  for (const enabled of [false, true]) {
    const { base } = await openDisplay(t, enabled);
    const html = await (await fetch(base + '/host')).text();
    assert.equal(html.includes('href="/tv"'), enabled);
    assert.ok(!(await (await fetch(base + '/map')).text()).includes('href="/tv"'));
    for (const path of ['/tv', '/assets/tv-mark-v1.png']) {
      const response = await fetch(base + path);
      assert.equal(response.status, enabled ? 200 : 404);
      if (!enabled) continue;
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.match(response.headers.get('content-type'), path === '/tv' ? /html/ : /image\/png/);
      assert.equal((await fetch(base + path, { headers: { Origin: 'http://untrusted.example' } })).status, 403);
    }
  }
});

test('TV ruler locks a stationary 22 cm mark and invalidates it on display or scan changes',
  { timeout: 30_000 }, async t => {
    const require = createRequire(import.meta.url);
    const playwright = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
    try { require.resolve(playwright); }
    catch (error) {
      if (process.env.HAUNT_PLAYWRIGHT_MODULE || error.code !== 'MODULE_NOT_FOUND') throw error;
      return t.skip('Set HAUNT_PLAYWRIGHT_MODULE to run the desktop browser checks');
    }
    const { base, scan, expire } = await openDisplay(t, true);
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
    await confirm.check();
    await lock.click();
    await rescan.waitFor();
    assert.ok(await mark.isHidden());
    scan();
    await confirm.check();
    await page.getByRole('slider').press('ArrowLeft');
    const revision = await measure();
    await page.getByText(/tap ROOM READY/).waitFor();
    const register = await fetch(base + '/api/rooms/test/tv-mark', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, frameId: 'test-floor', at: [0, 1, 1], turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] }),
    });
    assert.equal(register.status, 204);
    await page.getByRole('heading', { name: 'Line up the phones' }).waitFor();
    await page.getByText(/tap JOIN ROOM/).waitFor();
    // One transient host error, then a successful poll with the original revision.
    const poll = r => r.url().endsWith('/api/tv-calibration') && r.request().method() === 'GET';
    await page.route('**/api/tv-calibration', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.waitForResponse(r => poll(r) && r.status() === 503);
    await page.waitForResponse(r => poll(r) && r.ok());
    assert.equal((await status()).revision, revision);
    assert.ok(await mark.isVisible());
    await invalidate(() => page.setViewportSize({ width: 1320, height: 760 }));
    await measure();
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
