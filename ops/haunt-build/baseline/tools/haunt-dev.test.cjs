'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { request } = require('./haunt-dev.cjs');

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
