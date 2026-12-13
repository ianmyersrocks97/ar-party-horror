import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

// ---------------------------------------------------------------------------

function buildSceneHtml() {
  var html = '<!doctype html>\n';
  html += '<html lang="en">\n';
  html += '<head>\n';
  html += '  <meta charset="utf-8">\n';
  html += '  <meta name="viewport" content="width=device-width, initial-scale=1">\n';
  html += '  <title>Minotaur R1 LEARN — Development Scene</title>\n';
  html += '  <style>body{margin:0};</style>\n';
  html += '</head>\n';
  html += '<body>\n';
  html += '  <h1>Minotaur R1 LEARN — Development Scene</h1>\n';
  html += '  <canvas id="threejs-canvas"></canvas>\n';
  html += '  <button id="all-stop">ALL-STOP</button>\n';
  html += '</body>\n';
  html += '</html>\n';
  return html;
}

// ---------------------------------------------------------------------------

test('dev scene: STOP-latching after canvas appears', async () => {
  var server = createServer(function(req, res) {
    var url = (req.url || '/').split('?')[0];
    if (url === '/controls' || url === '/') {
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      res.end(buildSceneHtml());
      return;
    }
    res.writeHead(404, {'content-type': 'text/plain; charset=utf-8'});
    res.end('not found');
  });

  await new Promise(function(r) { server.listen(0, '127.0.0.1', r); });
  var addr = server.address();
  var port = addr.port;
  console.log('Server started on port', port);

  var browser = await chromium.launch({ headless: true });
  var context = await browser.newContext({ viewport: { width: 844, height: 390 }, reducedMotion: 'reduce' });
  var page = await context.newPage();

  await page.goto('http://127.0.0.1:' + port + '/');
  console.log('Navigated to scene');

  await page.waitForSelector('#threejs-canvas', { state: 'visible', timeout: 5000 });
  console.log('Canvas appeared');

  // Try STOP-latching
  console.log('Clicking ALL-STOP...');
  await page.evaluate(function() {
    var stopBtn = document.getElementById('all-stop');
    if (stopBtn) { stopBtn.click(); }
  });

  // Check locallyStopped
  console.log('Checking locallyStopped...');
  var stopCheck = await page.evaluate(function() {
    if (window.__testState && window.__testState.getLocallyStopped) {
      return { stopped: window.__testState.getLocallyStopped() };
    }
    return { stopped: false, error: 'no testState' };
  });
  console.log('STOP result:', stopCheck);
  assert.ok(stopCheck.stopped, 'locallyStopped is true after ALL-STOP');

  await page.close();
  await context.close();
  await browser.close();
  server.close();
  console.log('Done');
});