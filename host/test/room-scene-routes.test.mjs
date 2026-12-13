import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,symlinkSync,unlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import express from 'express';
import {createRoomSceneRouter} from '../dist/room-scene-routes.js';

test('private Gaussian artifacts and object IDs survive saves, reloads and competing revisions',async t=>{
  const root=mkdtempSync(join(tmpdir(),'haunt-room-edits-')), output=join(root,'output'), room=join(output,'room');
  mkdirSync(room,{recursive:true});
  const id='0123456789abcdef', other='fedcba9876543210';
  const manifest={version:1,background:'background.ply',objects:[
    {id,label:'chair',ply:'object_'+id+'.ply'}, {id:other,label:'table',ply:'object_'+other+'.ply'}]};
  const manifestFile=join(room,'scene-index.json');
  writeFileSync(manifestFile,JSON.stringify(manifest));
  writeFileSync(join(room,'background.ply'),'ply\nprivate background');
  writeFileSync(join(room,'object_'+id+'.ply'),'ply\nprivate object');
  const app=express();app.use(express.json());
  app.use('/room',createRoomSceneRouter((req,res)=>{
    if(req.headers.authorization!=='Bearer test-capability'){res.status(401).json({error:'Unauthorized'});return null;}
    return output;
  }));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/room';
  const api=(path,body,token=true)=>fetch(base+path,{method:body?'PUT':'GET',
    headers:{...(token?{Authorization:'Bearer test-capability'}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  try{
    for(const path of ['/manifest','/edits','/assets/background.ply'])assert.equal((await api(path,undefined,false)).status,401);
    assert.deepEqual(await (await api('/manifest')).json(),manifest);
    const asset=await api('/assets/object_'+id+'.ply');assert.equal(asset.status,200);
    assert.match(asset.headers.get('cache-control'),/no-store/);assert.equal(asset.headers.get('x-content-type-options'),'nosniff');
    assert.equal(await asset.text(),'ply\nprivate object');
    assert.equal((await api('/assets/not-listed.ply')).status,404);
    assert.equal((await api('/assets/scene-index.json')).status,404);
    assert.deepEqual(await (await api('/edits')).json(),{version:1,revision:0,objects:{}});
    const change={label:'Reading chair',hidden:true,position:[1,2,3],rotation:[0,0,2,2],scale:[2,2,2],color:'#aa3399',replacement:other};
    let response=await api('/edits',{revision:0,objects:{[id]:change}});assert.equal(response.status,200);
    const saved=await response.json();assert.equal(saved.revision,1);assert.equal(saved.objects[id].label,'Reading chair');
    assert.ok(Math.abs(Math.hypot(...saved.objects[id].rotation)-1)<1e-8);
    assert.deepEqual(await (await api('/edits')).json(),saved);
    assert.deepEqual(JSON.parse(readFileSync(join(room,'edits.json'),'utf8')),saved);
    assert.equal((await api('/edits',{revision:0,objects:{}})).status,409);
    const invalid=[{unknown:{}},{[id]:{hidden:'yes'}},{[id]:{position:[1,2]}},{[id]:{position:[1e5,0,0]}},
      {[id]:{rotation:[0,0,0,0]}},{[id]:{scale:[0,1,1]}},{[id]:{color:'red'}},{[id]:{replacement:'unknown'}},
      {[id]:{replacement:id}},{[id]:{label:'a'.repeat(101)}},{[id]:{extra:true}}];
    for(const objects of invalid)assert.equal((await api('/edits',{revision:1,objects})).status,400);
    const parallel=await Promise.all([api('/edits',{revision:1,objects:{[id]:{hidden:false}}}),api('/edits',{revision:1,objects:{[other]:{hidden:true}}})]);
    assert.deepEqual(parallel.map(r=>r.status).sort(),[200,409]);
    // Reset is a complete document replacement, so deleted overrides stay deleted.
    response=await api('/edits',{revision:2,objects:{}});assert.equal(response.status,200);
    assert.deepEqual((await (await api('/edits')).json()).objects,{});
    writeFileSync(join(room,'edits.json'),'{corrupt');
    assert.equal((await api('/edits')).status,500);
    assert.equal((await api('/edits',{revision:0,objects:{}})).status,500);
    assert.equal(readFileSync(join(room,'edits.json'),'utf8'),'{corrupt');
    unlinkSync(join(room,'edits.json'));
    // A real file symlink cannot make an allowed name escape this capture.
    const secret=join(root,'outside.ply');writeFileSync(secret,'outside room');
    const linked=join(room,'linked.ply');let linksAvailable=true;
    try{symlinkSync(secret,linked,'file');}catch(error){if(error.code==='EPERM')linksAvailable=false;else throw error;}
    if(linksAvailable){
      manifest.objects[0].ply='linked.ply';writeFileSync(manifestFile,JSON.stringify(manifest));
      assert.equal((await api('/assets/linked.ply')).status,403);
      unlinkSync(linked);
      const outsideManifest=join(root,'outside.json');writeFileSync(outsideManifest,JSON.stringify(manifest));
      unlinkSync(manifestFile);symlinkSync(outsideManifest,manifestFile,'file');
      assert.equal((await api('/manifest')).status,403);unlinkSync(manifestFile);
      writeFileSync(manifestFile,JSON.stringify(manifest));
      const outsideEdits=join(root,'outside-edits.json');writeFileSync(outsideEdits,JSON.stringify(saved));
      symlinkSync(outsideEdits,join(room,'edits.json'),'file');
      assert.equal((await api('/edits',{revision:1,objects:{}})).status,403);
      assert.deepEqual(JSON.parse(readFileSync(outsideEdits,'utf8')),saved);
    }else t.diagnostic('File symlink privilege unavailable; route membership and traversal checks still executed.');
  }finally{
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
    assert.ok(resolve(root).startsWith(resolve(join(tmpdir(),'haunt-room-edits-'))));
    rmSync(root,{recursive:true,force:true});
  }
});
