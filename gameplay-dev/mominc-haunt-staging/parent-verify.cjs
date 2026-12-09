'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const root = process.argv[2];
if (!root) throw new Error('Pass the public download/haunt directory');
const evidence = path.join(__dirname, 'review-evidence');
fs.mkdirSync(evidence, { recursive: true });
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const expected = '3e93c103bffaade8a76e804ffcf34a1323f01a66ef6ee90a0018a304c0910481';
const report = { checkedAtUtc: new Date().toISOString(), checks: [], errors: [], physicalPhoneTested: false };
const check = label => report.checks.push(label);
async function main() {
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'release.json'), 'utf8'));
  assert.equal(metadata.sha256, expected);
  assert.equal(metadata.bytes, 32308367);
  assert.equal(metadata.package, 'com.horror.party.test');
  assert.equal(metadata.versionCode, 4);
  assert.equal(fs.statSync(path.join(root, 'haunt-v4.apk')).size, metadata.bytes);
  assert.equal(hash(path.join(root, 'haunt-v4.apk')), expected);
  check('APK bytes, SHA256 and release identity');
  assert.equal(fs.readFileSync(path.join(root, 'haunt-v4.apk.sha256'), 'utf8').trim(), expected + '  haunt-v4.apk');
  check('Checksum sidecar matches APK');
  for (const name of ['index.html', 'release.json']) {
    const source = fs.readFileSync(path.join(root, name), 'utf8');
    assert.doesNotMatch(source, /[CD]:[\\/]|Users[\\/]|192\.168\.|Do not promise|streams the house view/i);
  }
  check('Public metadata excludes local paths and invalid setup claims');
  const files = { '': ['index.html', 'text/html; charset=utf-8'], 'index.html': ['index.html', 'text/html; charset=utf-8'], 'haunt-v4.apk': ['haunt-v4.apk', 'application/vnd.android.package-archive'], 'release.json': ['release.json', 'application/json'], 'haunt-v4.apk.sha256': ['haunt-v4.apk.sha256', 'text/plain'] };
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const item = pathname.startsWith('/download/haunt/') && files[pathname.slice('/download/haunt/'.length)];
    if (!item) { res.writeHead(404).end(); return; }
    const file = path.join(root, item[0]);
    res.writeHead(200, { 'Content-Type': item[1], 'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    page.on('pageerror', error => report.errors.push(error.message));
    const url = `http://127.0.0.1:${server.address().port}/download/haunt/`;
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url);
      assert.equal(await page.title(), 'Haunt — Android house test');
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://mominc.online/download/haunt/');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.getByRole('link', { name: /Download haunt-v4.apk/ }).getAttribute('download'), 'haunt-v4.apk');
      assert((await page.locator('main').innerText()).includes(expected));
      if (width === 390) await page.screenshot({ path: path.join(evidence, 'mobile-390.png'), fullPage: true });
      check(`Real Chromium ${width}px: native download link, canonical URL, full checksum and no overflow`);
    }
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Download haunt-v4.apk/ }).click()]);
    assert.equal(download.suggestedFilename(), 'haunt-v4.apk');
    const downloaded = path.join(evidence, 'browser-downloaded-haunt-v4.apk');
    await download.saveAs(downloaded);
    assert.equal(hash(downloaded), expected);
    check('Native link click produces exact APK download');
    assert.deepEqual(report.errors, []);
    check('No browser page errors');
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  report.completedAtUtc = new Date().toISOString();
  report.pass = true;
  fs.writeFileSync(path.join(evidence, 'parent-verification.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { report.pass = false; report.failure = error.stack; fs.writeFileSync(path.join(evidence, 'parent-verification.json'), JSON.stringify(report, null, 2) + '\n'); console.error(error); process.exitCode = 1; });
