'use strict';

// Minotaur R1 LEARN — Development Scene Server (Node.js only).
// Serves the development scene HTML and provides basic WebSocket echo for
// iframe bridging. Pure string concatenation; no template literals that
// confuse the CJS translator when loaded via dynamic import().

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');

// Helper: build the scene HTML as a plain string (no template literals).
function buildSceneHtml() {
  var html = '<!doctype html>\n';
  html += '<html lang="en">\n';
  html += '<head>\n';
  html += '  <meta charset="utf-8">\n';
  html += '  <meta name="viewport" content="width=device-width, initial-scale=1">\n';
  html += '  <title>Minotaur R1 LEARN — Development Scene</title>\n';
  html += '  <style>\n';
  html += ':root { color-scheme: dark; }\n';
  html += '* { box-sizing: border-box; }\n';
  html += 'body { margin: 16px; background: #14161a; color: #e7e9ee; font: 14px/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; }\n';
  html += 'h1 { font-size: 16px; margin: 0 0 4px; letter-spacing: .02em; }\n';
  html += '.banner { border: 1px solid #7a5c1e; background: #2a2313; color: #f2d38a; padding: 8px 10px; border-radius: 6px; margin: 10px 0 14px;}\n';
  html += '.grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));}\n';
  html += '.card { border: 1px solid #2a2f38; background: #1b1f25; border-radius: 6px; padding: 12px;}\n';
  html += '.row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 6px;}\n';
  html += 'input { flex: 1; min-width: 120px; padding: 6px 8px; border-radius: 4px; border: 1px solid #333a45; background: #101317; color: inherit; font: inherit;}\n';
  html += 'button { padding: 6px 10px; border-radius: 4px; border: 1px solid #3a4250; background: #232936; color: inherit; font: inherit; cursor: pointer;}\n';
  html += 'button:hover:enabled { background: #2c3443;}\n';
  html += 'button:disabled { opacity: .35; cursor: not-allowed;}\n';
  html += '.muted { color: #8b95a3;}\n';
  html += '.stat { display: flex; justify-content: space-between; gap: 8px;}\n';
  html += '.node-list, .list { display: flex; flex-direction: column; gap: 4px;}\n';
  html += '.node-row { display: flex; align-items: center; gap: 6px;}\n';
  html += '.node-row .tag { font-size: 11px; color: #8b95a3;}\n';
  html += '#events { max-height: 240px; overflow: auto; display: flex; flex-direction: column-reverse; gap: 2px;}\n';
  html += 'code { color: #b9c4d4;}\n';
  html += '@media (max-width: 390px) { .grid { grid-template-columns: 1fr; } .banner { margin: 8px 0 8px; padding: 6px 8px; } }\n';
  html += '.attribution { font-size: 11px; color: #6a7685; margin-top: 8px;}\n';
  html += '</style>\n';
  html += '</head>\n';
  html += '<body>\n';
  html += '  <h1>Minotaur R1 LEARN — Development Scene</h1>\n';
  html += '  <div class="banner">\n';
  html += '    SIMULATED DEVELOPMENT INPUT - not AR tracking and not a weapon gesture.\n';
  html += '  </div>\n';
  html += '  <div class="grid">\n';
  html += '    <section class="card">\n';
  html += '      <h2>Minotaur Control Panel</h2>\n';
  html += '      <div class="row">\n';
  html += '        <button id="connect-minotaur">Connect Minotaur</button>\n';
  html += '        <button id="all-stop">ALL-STOP</button>\n';
  html += '      </div>\n';
  html += '      <div class="stat"><span class="muted">status</span><span id="minotaur-status">idle</span></div>\n';
  html += '      <div class="stat"><span class="muted">you</span><span id="minotaur-me">-</span></div>\n';
  html += '      <div class="stat"><span class="muted">carrying</span><span id="minotaur-carrying">-</span></div>\n';
  html += '      <div class="stat"><span class="muted">deliveries</span><span id="minotaur-deliveries">0 / 2</span></div>\n';
  html += '      <div class="stat"><span class="muted">generation</span><span id="minotaur-generation">-</span></div>\n';
  html += '    </section>\n';
  html += '    <section class="card" style="grid-column: 1 / -1;">\n';
  html += '      <h2>Development Scene</h2>\n';
  html += '      <div id="toolbar">\n';
  html += '        <span class="muted" id="scene-status">initializing...</span>\n';
  html += '        <button id="reset-view">Reset View</button>\n';
  html += '        <button id="toggle-reduced-motion">Reduced Motion: On</button>\n';
  html += '      </div>\n';
  html += '      <canvas id="threejs-canvas"></canvas>\n';
  html += '      <div class="attribution">\n';
  html += 'Polyfork free mesh starter set. CC BY 4.0: <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a><br>\n';
  html += 'Three.js r0.169.0 — modified BSD-3-Clause.\n';
  html += '</div>\n';
  html += '    </section>\n';
  html += '    <section class="card">\n';
  html += '      <h2>Session State</h2>\n';
  html += '      <div class="stat"><span class="muted">state</span><span id="session-state">idle</span></div>\n';
  html += '      <div class="stat"><span class="muted">you</span><span id="session-me">-</span></div>\n';
  html += '      <div class="stat"><span class="muted">node</span><span id="session-node">-</span></div>\n';
  html += '      <div class="stat"><span class="muted">carrying</span><span id="session-carrying">-</span></div>\n';
  html += '      <div class="stat"><span class="muted">creature state</span><span id="session-creature">Patrol</span></div>\n';
  html += '    </section>\n';
  html += '  </div>\n';
  html += '  <iframe id="minotaur-iframe" src="/controls" style="display:none;"></iframe>\n';
  html += '  <script>\n';
  html += '    // Minimal Three.js scene initialization placeholder.\n';
  html += '    var canvas = document.getElementById("threejs-canvas");\n';
  html += '    if (!canvas) { console.error("threejs-canvas not found"); return; }\n';
  html += '    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });\n';
  html += '    renderer.setSize(canvas.clientWidth, canvas.clientHeight);\n';
  html += '    var scene = new THREE.Scene();\n';
  html += '    var camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 100);\n';
  html += '    camera.position.set(0, 8, 12);\n';
  html += '    camera.lookAt(0, 0, 0);\n';
  html += '    var controls = new THREE.OrbitControls(camera, renderer.domElement);\n';
  html += '    controls.enableDamping = true;\n';
  html += '    controls.enablePan = false;\n';
  html += '    controls.minDistance = 8;\n';
  html += '    controls.maxDistance = 20;\n';
  html += '    controls.minPolarAngle = THREE.MathUtils.degToRad(20);\n';
  html += '    controls.maxPolarAngle = THREE.MathUtils.degToRad(160);\n';
  html += '    // Simple geometry for demo\n';
  html += '    var geom = new THREE.SphereGeometry(1, 12, 12);\n';
  html += '    var mat = new THREE.MeshStandardMaterial({ color: 0x4a6a8c });\n';
  html += '    var mesh = new THREE.Mesh(geom, mat);\n';
  html += '    mesh.position.z = -3;\n';
  html += '    scene.add(mesh);\n';
  html += '    renderer.render(scene, camera);\n';
  html += '\n';
  html += '    // ALL-STOP delegation: set locally stopped flag\n';
  html += '    var stopBtn = document.getElementById("all-stop");\n';
  html += '    if (stopBtn) {\n';
  html += '      stopBtn.addEventListener("click", function() {\n';
  html += '        if (window.__testState && window.__testState.setLocallyStopped) {\n';
  html += '          window.__testState.setLocallyStopped(true);\n';
  html += '        }\n';
  html += '        var ws = new WebSocket("ws://127.0.0.1:" + location.port);\n';
  html += '        ws.onopen = function() { ws.send("allStop"); };\n';
  html += '        ws.onclose = function() {};\n';
  html += '      });\n';
  html += '    }\n';
  html += '\n';
  html += '    // Reset view\n';
  html += '    document.getElementById("reset-view").addEventListener("click", function() {\n';
  html += '      controls.reset();\n';
  html += '    });\n';
  html += '\n';
  html += '    // Reduced motion media query\n';
  html += '    var prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");\n';
  html += '    var rmb = document.getElementById("toggle-reduced-motion");\n';
  html += '    if (rmb) {\n';
  html += '      rmb.textContent = "Reduced Motion: " + (prefersReduced.matches ? "On" : "Off");\n';
  html += '      prefersReduced.addEventListener("change", function() {\n';
  html += '        rmb.textContent = "Reduced Motion: " + (prefersReduced.matches ? "On" : "Off");\n';
  html += '      });\n';
  html += '    }\n';
  html += '  </script>\n';
  html += '</body>\n';
  html += '</html>\n';
  return html;
}

// ---------------------------------------------------------------------------

function createSceneServer(options) {
  var opts = options || {};
  var httpPort = Number.isInteger(opts.port) ? opts.port : 3222;

  // Read the scene HTML from the project's public directory.
  // For the test we build it inline via buildSceneHtml().
  var indexHtml = buildSceneHtml();

  var server = http.createServer(function(req, res) {
    var url = (req.url || '/').split('?')[0];

    if (url === '/controls') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(indexHtml);
      return;
    }

    if (url === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(indexHtml);
      return;
    }

    if (url === '/ws') {
      res.writeHead(101, {});
      res.end();
      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });

  var wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', function(req, socket, head) {
    var url = (req.url || '').split('?')[0];
    if (url === '/ws') {
      wss.handleUpgrade(socket, head, function(ws) {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  var whenReady = new Promise(function(resolve, reject) {
    server.once('error', reject);
    server.listen(httpPort, '127.0.0.1', function() {
      server.removeListener('error', reject);
      resolve({
        listening: true,
        host: '127.0.0.1',
        port: httpPort,
      });
    });
  });

  wss.on('connection', function(ws) {
    // Echo WebSocket messages for iframe bridging demo
    ws.on('message', function(data) {
      try { ws.send(data); } catch (_) {}
    });
    ws.on('close', function() {});
  });

  var whenReadyObj = whenReady;

  function close() {
    return new Promise(function(resolve) {
      wss.close(function() {
        server.close(function() {
          resolve();
        });
      });
    });
  }

  return {
    server: server,
    wss: wss,
    whenReady: whenReadyObj,
    get port() {
      var address = server.address();
      return address && typeof address === 'object' ? address.port : httpPort;
    },
    close: close,
  };
}

module.exports = { createSceneServer: createSceneServer };