// Playwright test for asset viewer
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium: chromiumPath } = require('D:/coach-live/node_modules/playwright');

const BASE_URL = 'http://127.0.0.1:3221';
const ASSETS = [
  'arched-black-cat-407cf6',
  'bubbling-tripod-cauldron-124e15',
  'carved-headstone-09d9f8',
  'cemetery-lantern-post-fed352',
  'coffin-prop-d62082',
  'coin-pouch-be4dd8',
  'copper-coin-b4ebbb',
  'giant-yard-skeleton-770f04',
];

async function runTests() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  const results = {
    server: 'ok',
    assets: [],
    views: [],
    controls: [],
    errors: [],
  };

  page.on('console', msg => {
    if (msg.type() === 'error') results.errors.push(msg.text());
  });
  page.on('pageerror', err => results.errors.push(err.message));

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 30000 });
    // Wait for first render (modelRendered) not just sceneReady
    await page.waitForFunction(() => window.__assetViewer?.status().ready === true, { timeout: 15000 });
    await page.waitForTimeout(500);
    console.log('Page loaded, scene ready');
  } catch (e) {
    results.errors.push(`Initial load failed: ${e.message}`);
    await browser.close();
    return results;
  }

  // Test each asset
  for (const assetId of ASSETS) {
    console.log(`Testing asset: ${assetId}`);
    try {
      await page.selectOption('select', assetId);
      await page.waitForFunction(id => window.__assetViewer?.status().ready && window.__assetViewer?.status().asset === id, assetId, { timeout: 15000 });
      await page.waitForTimeout(500);

      const status = await page.evaluate(() => window.__assetViewer?.status());
      const screenshot = await page.screenshot({ path: `test-${assetId}.png`, fullPage: false });

      results.assets.push({ id: assetId, ready: status?.ready, animations: status?.animations, screenshot: `test-${assetId}.png` });
      console.log(`  ${assetId}: ready=${status?.ready}, animations=${status?.animations}`);
    } catch (e) {
      results.errors.push(`Asset ${assetId}: ${e.message}`);
      results.assets.push({ id: assetId, ready: false, error: e.message });
    }
  }

  // Test view buttons
  console.log('Testing view buttons...');
  const views = ['front', 'side', 'top', 'three-quarter'];
  for (const view of views) {
    try {
      const btnName = view.charAt(0).toUpperCase() + view.slice(1).replace('-', ' ');
      await page.getByRole('button', { name: btnName, exact: true }).click();
      await page.waitForTimeout(800); // Allow camera tween to complete
      const camPos = await page.evaluate(() => {
        const v = window.__assetViewer;
        if (!v) return null;
        const c = v.status();
        return c;
      });
      results.views.push({ view, ok: true, status: camPos });
      console.log(`  ${view}: ok`);
    } catch (e) {
      results.errors.push(`View ${view}: ${e.message}`);
      results.views.push({ view, ok: false, error: e.message });
    }
  }

  // Test reset
  try {
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.waitForTimeout(800);
    results.controls.push({ action: 'reset', ok: true });
    console.log('Reset: ok');
  } catch (e) {
    results.errors.push(`Reset: ${e.message}`);
    results.controls.push({ action: 'reset', ok: false, error: e.message });
  }

  // Test pause/resume
  try {
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForTimeout(300);
    const status1 = await page.evaluate(() => window.__assetViewer?.status());
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.waitForTimeout(300);
    const status2 = await page.evaluate(() => window.__assetViewer?.status());
    const ok = status1?.paused === true && status2?.paused === false;
    results.controls.push({ action: 'pause/resume', ok, status1, status2 });
    console.log(`Pause/Resume: ${ok ? 'ok' : 'fail'}`);
  } catch (e) {
    results.errors.push(`Pause/Resume: ${e.message}`);
    results.controls.push({ action: 'pause/resume', ok: false, error: e.message });
  }

  // Test preview motion - verify actual model rotation change
  try {
    // Load copper coin (no animations) for clean preview test
    await page.selectOption('select', 'copper-coin-b4ebbb');
    await page.waitForFunction(() => window.__assetViewer?.status().asset === 'copper-coin-b4ebbb', { timeout: 10000 });
    await page.waitForTimeout(500);
    
    const beforeRot = await page.evaluate(() => window.__assetViewer?.status().ready && window.__qa?.model?.rotation?.y ?? 0);
    await page.getByRole('button', { name: 'Preview Motion', exact: true }).click();
    await page.waitForTimeout(800);
    const duringRot = await page.evaluate(() => window.__qa?.model?.rotation?.y ?? 0);
    await page.waitForTimeout(2000); // Wait for preview to complete and return to rest
    const afterRot = await page.evaluate(() => window.__qa?.model?.rotation?.y ?? 0);
    
    const moved = Math.abs(duringRot - beforeRot) > 0.001;
    const returned = Math.abs(afterRot) < 0.01;
    results.controls.push({ action: 'preview', ok: moved && returned, before: beforeRot, during: duringRot, after: afterRot });
    console.log(`Preview: ${moved && returned ? 'ok' : 'fail'} (moved=${moved}, returned=${returned})`);
  } catch (e) {
    results.errors.push(`Preview: ${e.message}`);
    results.controls.push({ action: 'preview', ok: false, error: e.message });
  }

  // Test dispose
  try {
    await page.evaluate(() => window.__assetViewer?.dispose());
    await page.waitForTimeout(300);
    const status = await page.evaluate(() => window.__assetViewer?.status());
    results.controls.push({ action: 'dispose', ok: status?.disposed });
    console.log(`Dispose: ${status?.disposed ? 'ok' : 'fail'}`);
  } catch (e) {
    results.errors.push(`Dispose: ${e.message}`);
    results.controls.push({ action: 'dispose', ok: false, error: e.message });
  }

  await browser.close();
  return results;
}

runTests().then(results => {
  console.log('\n=== TEST RESULTS ===');
  console.log(JSON.stringify(results, null, 2));
  process.exit(results.errors.length > 0 ? 1 : 0);
}).catch(e => {
  console.error('Test runner failed:', e);
  process.exit(1);
});