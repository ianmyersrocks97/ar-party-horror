import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import fs from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/coach-live/node_modules/playwright');

const root = path.dirname(fileURLToPath(import.meta.url));
const server = http.createServer(async (req, res) => {
  try {
    const relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + (relative === '/' ? '/index.html' : relative));
    if (!target.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    const body = await fs.readFile(target);
    res.setHeader('content-type', ({ '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' })[path.extname(target)] || 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

page.on('console', msg => console.log(`CONSOLE [${msg.type()}]:`, msg.text()));
page.on('pageerror', err => console.log('PAGEERROR:', err.message, err.stack));

try {
  await page.goto(base, { waitUntil: 'networkidle', timeout: 30000 });
  console.log('Page loaded');
  
  // Wait for viewer to be ready
  await page.waitForFunction(() => window.__assetViewer?.status().ready, { timeout: 15000 });
  console.log('Viewer ready');
  
  const status = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Initial status:', status);
  
  // Test selecting another asset
  await page.selectOption('select', 'copper-coin-b4ebbb');
  console.log('Selected copper coin');
  
  await page.waitForFunction(() => window.__assetViewer?.status().asset === 'copper-coin-b4ebbb', { timeout: 15000 });
  console.log('Copper coin loaded');
  
  const status2 = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Status after copper coin:', status2);
  
  // Test preview
  await page.getByRole('button', { name: 'Preview Motion', exact: true }).click();
  console.log('Clicked preview');
  await page.waitForTimeout(2000);
  
  // Test pause
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.waitForTimeout(300);
  const pausedStatus = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Paused status:', pausedStatus);
  
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.waitForTimeout(300);
  const resumedStatus = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Resumed status:', resumedStatus);
  
  // Test stop
  await page.evaluate(() => window.__assetViewer?.stop());
  await page.waitForTimeout(300);
  const stoppedStatus = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Stopped status:', stoppedStatus);
  
  // Test dispose
  await page.evaluate(() => window.__assetViewer?.dispose());
  await page.waitForTimeout(300);
  const disposedStatus = await page.evaluate(() => window.__assetViewer?.status());
  console.log('Disposed status:', disposedStatus);
  
  console.log('All tests passed!');
} catch (e) {
  console.error('Test failed:', e);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}