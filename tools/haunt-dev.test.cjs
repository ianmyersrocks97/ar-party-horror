'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { request, playwrightDependency, initializeCatalog } = require('./haunt-dev.cjs');

test('doctor resolves Playwright from the selected checkout or explicit module without running it', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-dependency-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const fixture = relative => {
    const entry = path.join(temp, relative, 'node_modules', 'playwright', 'index.js');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.writeFileSync(entry, 'throw Error("doctor must not run this module")');
    return fs.realpathSync(entry);
  };
  const repo = path.join(temp, 'room project');
  fixture('room project');
  const host = fixture('room project/host');
  const fallback = fixture('root-only');
  const override = fixture('configured');
  assert.deepEqual(playwrightDependency(repo, ''), { ok: true, detail: host });
  assert.deepEqual(playwrightDependency(path.join(temp, 'root-only'), ''), { ok: true, detail: fallback });
  assert.deepEqual(playwrightDependency(repo, path.dirname(override)), { ok: true, detail: override });
  const missing = playwrightDependency(repo, path.join(temp, 'missing'));
  assert.equal(missing.ok, false, 'a broken override must not silently use the host install');
  assert.match(missing.detail, /HAUNT_PLAYWRIGHT_MODULE/);
});

test('catalog startup checks the real route and rejects slow, malformed or incompatible replies', async t => {
  const paths = [];
  let status = 200;
  let body = JSON.stringify({ schemaVersion: 'haunt-local-catalog/1' });
  const server = http.createServer((req, res) => {
    paths.push(req.url);
    if (body !== null) res.writeHead(status).end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.ok(await initializeCatalog(base) >= 0);
  assert.equal(paths[0], '/sandbox/content/api/dressing/catalog?limit=1&offset=0');
  status = 503;
  await assert.rejects(initializeCatalog(base), /HTTP 503/);
  status = 200;
  body = 'not JSON';
  await assert.rejects(initializeCatalog(base), /invalid JSON/);
  body = JSON.stringify({ other: 'haunt-local-catalog/1' });
  await assert.rejects(initializeCatalog(base), /unexpected schema/);
  body = null;
  await assert.rejects(initializeCatalog(base, 100), /deadline/);
});

test('diagnostics terminate on slow, oversized, broken and refused HTTP responses', {timeout:5000}, async t => {
  const server = http.createServer((req,res) => {
    if(req.url === '/slow') {
      res.writeHead(200); res.write('x');
      const tick = setInterval(()=>res.write('x'),10);
      res.once('close',()=>clearInterval(tick));
    } else if(req.url === '/large') res.end('x'.repeat(256));
    else if(req.url === '/broken') { res.writeHead(200,{'content-length':100}); res.write('x'); res.destroy(); }
    else res.end('ready');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await request(base)).body,'ready');
  const started = Date.now();
  assert.match((await request(base+'/slow',{timeout:100})).error,/deadline/);
  assert.ok(Date.now()-started<1500,'a trickling server must not keep the probe alive');
  assert.match((await request(base+'/large',{max:64})).error,/byte cap/);
  assert.ok((await request(base+'/broken')).error);
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  assert.ok((await request(base)).error);
});

test('CLI rejects a missing root value without touching the repository',()=>{
  const result=spawnSync(process.execPath,[path.join(__dirname,'haunt-dev.cjs'),'doctor','--root'],{encoding:'utf8',timeout:2000,windowsHide:true});
  assert.equal(result.status,1);
  assert.match(result.stderr,/--root requires a directory/);
});
