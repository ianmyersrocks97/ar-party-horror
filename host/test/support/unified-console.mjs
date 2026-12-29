// Shared by the two console browser files (desktop and 390px). Each runs every haunt at one width, so a
// file stays well under its time limit as haunts are added.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DESKTOP_HTML } from '../../dist/desktop-pages.js';
import { createUnifiedLanServer } from '../../dist/unified-haunt.js';

const require = createRequire(import.meta.url);
const choices = [
  'minotaur', 'dracula', 'queen', 'talos', 'golem', 'drowned', 'clown', 'werewolf',
  'cerberus', 'fairy', 'demon', 'troll', 'guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow',
];
const scenarios = {
  guardian: ['H7-03.guardian-wakes', /web-cutting item/],
  flood: ['H8-03.high-water', /Locate the high room/],
  brute: ['H1-02.lay-them-to-rest', /ready the throwables/],
  sage: ['H9-01.name-and-wards', /Ward requirements/],
  llorona: ['H4-01.seance-banish', /carries the keepsake to the mirror/],
  leviathan: ['H7-01.three-seals', /Seal the coil open at the three anchors/],
  hunter: ['H3-02.no-more-hiding', /holds the mirror at spine/],
  darkness: ['H1-01.burn-the-darkness', /a second hero watches whoever burns/],
  pharaoh: ['H8-02.pharaoh-burn', /three lit torches together burn the Pharaoh/],
  mech: ['finale:H10-03', /pull the core words, then hold the anchor/],
  hanged: ['H4-02.noose-cut', /Hold a steady light on the noose, cut it/],
  kraken: ['H7-02.kraken-head', /two hold lights at the window/],
  shoggoth: ['H2-02.shoggoth-banish', /Cure the Chosen with a gentle touch/],
  camazotz: ['H6-02.light-ritual', /hold the light under the vent/],
  moult: ['H3-03.the-moult', /Thaw anyone the beam freezes/],
  'star-spawn': ['H2-03.star-spawn-clock', /speak the true name at the mirror/],
  lamp: ['H5-02.lamp-wish', /cannot be fought, only out-worded/],
  'deep-one': ['H2-01.deep-one-name', /Read the elder by light/],
  mimic: ['H10-02.third-call', /Pull it across the vent/],
  spitter: ['H1-03.own-mess', /step in its own mess/],
  'crimson-jack': ['H0-02.lay-him-right', /Lay him right/],
  scarecrow: ['H0-04.dont-look-away', /only moves when nobody is looking/],
};
// Pharaoh, Mech and Kraken refuse to begin below their minimum party; every other haunt runs with two seats.
const seatCounts = { pharaoh: 3, mech: 4, kraken: 3 };
const panelPath = fileURLToPath(new URL('../../src/unified-panel.mjs', import.meta.url));
const awaitOptions = { timeout: 5000 };

async function waitText(locator, pattern) {
  await locator.filter({ hasText: pattern }).waitFor({ state: 'visible' });
}

async function openSeat(page, name) {
  return page.evaluate(async (playerName) => {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket('ws://' + location.host + '/socket.io/?EIO=4&transport=websocket');
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('Timed out joining the haunt'));
      }, 5000);
      const finish = (error) => {
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      socket.addEventListener('error', () => finish(new Error('Haunt socket failed')));
      socket.addEventListener('close', () => finish(new Error('Haunt socket closed')));
      socket.addEventListener('message', ({ data }) => {
        if (data.startsWith('0')) socket.send('40');
        else if (data === '2') socket.send('3');
        else if (data.startsWith('40')) {
          socket.send('42' + JSON.stringify(['frame', JSON.stringify({ type: 'join', name: playerName })]));
        } else if (data.startsWith('42')) {
          const [event, payload] = JSON.parse(data.slice(2));
          if (event !== 'frame') return;
          const frame = JSON.parse(payload);
          if (frame.type === 'joined') {
            window.seatSecret = frame.secret;
            window.seatSocket = socket;
            finish();
          }
          if (frame.type === 'snapshot') window.seatSnapshot = frame;
        }
      });
    });
  }, name);
}

async function hostClick(page, selector) {
  // Keep the generated secret out of locator arguments and failure output.
  const value = await page.evaluate(() => window.seatSecret);
  assert.equal(typeof value, 'string', 'joined host has a secret');
  await page.locator('[data-unified-host-secret]').evaluate((input, secret) => {
    input.value = secret;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  await page.locator(selector).click();
}

export function consoleSuite(title, viewport) {
// Leave each journey's 18 s deadline intact as more haunts join the suite.
test(title, { timeout: 15000 + 18000 * Object.keys(scenarios).length }, async (t) => {
  // Playwright is optional for the Node-only host. An explicitly configured browser must work.
  const moduleName = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
  try {
    require.resolve(moduleName);
  } catch (e) {
    if (process.env.HAUNT_PLAYWRIGHT_MODULE || e.code !== 'MODULE_NOT_FOUND') throw e;
    return t.skip('Install Playwright and Chromium or set HAUNT_PLAYWRIGHT_MODULE for the browser suite');
  }
  const { chromium } = require(moduleName);
  const executablePath = process.env.HAUNT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({ executablePath, headless: true, timeout: 10000 });
  t.after(() => browser.close());

  // Opening a page costs more than a whole haunt walk, so the pages are reused: every haunt navigates each one to
  // its own server (a new origin), which resets it. A failed haunt throws the context away.
  const mobile = viewport.width === 390;
  let shared;
  async function openShared() {
    const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
    const pages = [];
    const errors = [];
    async function pageAt(index) {
      if (!pages[index]) {
        pages[index] = await context.newPage();
        if (index === 0) {
          pages[index].setDefaultTimeout(5000);
          pages[index].on('pageerror', (error) => errors.push(error.name));
        }
      }
      return pages[index];
    }
    return { context, errors, pageAt };
  }

  {
    for (const [haunt, [scenarioId, prepText]] of Object.entries(scenarios)) {
      await t.test(viewport.width + 'px ' + haunt, { timeout: 18000 }, async (subtest) => {
        const server = createUnifiedLanServer({ port: 0 });
        // The reused pages stay connected, so drop their sockets or close() waits for them to time out.
        subtest.after(() => {
          const closed = server.close();
          server.httpServer.closeAllConnections();
          return closed;
        });
        const { port } = await server.whenReady;
        const base = 'http://127.0.0.1:' + port;
        const style = DESKTOP_HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
        const section = DESKTOP_HTML.match(/<div class="section" id="unifiedSection">[\s\S]*?<\/div>\s*<\/div>/)[0];
        server.app.get('/assets/unified-panel.mjs', (_req, res) => res.type('js').sendFile(panelPath));
        server.app.get('/console-fixture', (_req, res) => res.type('html').send(
          '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<script>window.controllerToken = ' + JSON.stringify(server.unified.adminToken) + ';</script>' +
          '<style>' + style + '</style><div class="container">' + section + '</div>' +
          '<script type="module">import { mountUnifiedPanel } from "/assets/unified-panel.mjs";' +
          'const panel = mountUnifiedPanel(document.querySelector("#unifiedMount"), { getToken: () => window.controllerToken, pollMs: 100 });' +
          'window.addEventListener("pagehide", () => panel.dispose(), { once: true });</script>',
        ));
        server.app.get('/seat-fixture', (_req, res) => res.type('html').send('<!doctype html><title>Test seat</title>'));

        shared ??= await openShared();
        const { context, errors, pageAt } = shared;
        let passed = false;
        try {
          const page = await pageAt(0);
          const guest = await pageAt(1);
          errors.length = 0;
          await page.goto(base + '/console-fixture', awaitOptions);
          await guest.goto(base + '/seat-fixture', awaitOptions);
          const summary = page.locator('[data-unified-summary]');
          const menu = page.getByRole('combobox', { name: 'Select haunt' });
          const message = page.locator('[data-unified-message]');
          const telemetry = page.locator('[data-role="' + haunt + '-telemetry"]');
          await waitText(summary, 'Phase: LOBBY');
          assert.deepEqual(await menu.locator('option').evaluateAll((options) => options.map((option) => option.value)), choices);

          await openSeat(page, 'Regression Host');
          await openSeat(guest, 'Regression Guest');
          await waitText(page.locator('[data-unified-players]'), 'Regression Guest');
          const seats = seatCounts[haunt] ?? 2;
          for (let extra = 3; extra <= seats; extra += 1) {
            const page3 = await pageAt(extra - 1);
            await page3.goto(base + '/seat-fixture', awaitOptions);
            await openSeat(page3, 'Regression Extra ' + extra);
          }
          await menu.selectOption(haunt);
          await hostClick(page, '[data-unified-switch-haunt]');
          await waitText(summary, 'Haunt: ' + haunt + ' (' + scenarioId + ')');

          async function checkPhase(phase, stopped) {
            await summary.getByText('Phase: ' + phase, { exact: true }).waitFor();
            await guest.waitForFunction(({ phase, scenarioId }) => {
              const view = window.seatSnapshot?.haunt;
              return view?.phase === phase && window.seatSnapshot?.scenarioId === scenarioId;
            }, { phase, scenarioId }, awaitOptions);
            const response = await context.request.get(base + '/api/unified/status', {
              headers: { Authorization: 'Bearer ' + server.unified.adminToken },
              ...awaitOptions,
            });
            assert.equal(response.status(), 200);
            const status = await response.json();
            assert.equal(status.scenarioId, scenarioId);
            assert.equal(status.phase, phase);
            assert.equal(status.stopped, stopped);
            assert.equal(status.players.length, seats);
            assert.ok(status[haunt] && typeof status[haunt] === 'object', 'scenario public status exists');
            assert.ok(!JSON.stringify(status).includes(server.unified.adminToken), 'status omits controller credential');
            return status.stopGeneration;
          }

          await checkPhase('LOBBY', false);
          await hostClick(page, '[data-role="btn-begin"]');
          await checkPhase('PREP', false);
          await waitText(telemetry, prepText);
          const directing = process.env.HAUNT_DIRECTOR === '1' &&
            process.env.HAUNT_INVESTIGATION !== '0';
          if (directing) {
            await waitText(summary, /Director · R1 preview · authored/);
            await waitText(summary, 'Phones · 0/' + seats + ' ready · quiet');
            if (process.env.HAUNT_GENERATE === '1' && !process.env.HAUNT_DIRECTOR_MODEL)
              await waitText(summary, /Puzzle · authored/);
            if (process.env.HAUNT_ECHOES === '1')
              await waitText(summary, /Echoes · [AR]\d{3} at \d+\.\ds/);
          }
          if (haunt === 'scarecrow') {
            // Start needs a camera direction from two phones.
            const { frameId } = server.unified.getRoomPackage();
            for (const seat of [page, guest]) {
              await seat.evaluate((frame) => window.seatSocket.send('42' + JSON.stringify(['poseUpdate', {
                frameId: frame, position: [2, 1.4, 2], rotation: [0, 0, 0, 1], trackingState: 'tracking', timestampMs: 0,
              }])), frameId);
            }
            await waitText(telemetry, /Phones ready to watch: 2/);
          }
          await hostClick(page, '[data-role="btn-start"]');
          if (haunt === 'camazotz') {
            // No seat has tested its microphone: Start names them first and never locks.
            await waitText(message, /Not ready: .*mic not tested/);
            await hostClick(page, '[data-role="btn-start-anyway"]');
          }
          const generation = await checkPhase('R1', false);
          if (directing) await waitText(summary, /Director · R1 live · safe fallback · quiet · 0 cues/);
          await waitText(telemetry, /Round time left:/);
          await page.locator('[data-unified-all-stop]').click();
          const stoppedGeneration = await checkPhase('STOPPED', true);
          assert.ok(stoppedGeneration > generation);
          await page.locator('[data-unified-banner]').filter({ hasText: /ALL.STOP/ }).waitFor();
          await waitText(telemetry, /Play stopped/);
          await hostClick(page, '[data-unified-resume]');
          await waitText(message, /Resumed/);
          await checkPhase('R1', false);
          assert.equal(await page.locator('[data-unified-host-secret]').inputValue(), '');
          assert.deepEqual(errors, []);

          const contentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
          assert.ok(contentWidth <= viewport.width + 1, 'console width is ' + contentWidth + 'px');
          passed = true;
        } finally {
          if (!passed) {
            shared = undefined;
            await context.close();
          }
        }
      });
    }
  }
});
}
