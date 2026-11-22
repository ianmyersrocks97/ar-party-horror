'use strict';
// Read-only production source probe. All server/runtime mutations are isolated fixtures.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),{createSceneServer}=require(path.join(root,'gameplay-dev/minotaur-scene/server.cjs'));
const Web=require(path.join(root,'gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs'));
for(const roomId of ['minotaur-room-a','minotaur-room-b'])test(`current Queen start gaps on real HTTP identities: ${roomId}`,async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'queen-start-probe-')),server=createSceneServer({port:0,sandboxDataRoot:temp});
 t.after(async()=>{await server.close();fs.rmSync(temp,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 const post=async(url,body,headers={})=>{const response=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});return{status:response.status,body:await response.json()};};
 const run=await post('/run',{roomId});assert.equal(run.status,201);
 const a=await post(`/run/${run.body.id}/join`,{name:'Queen Sealer'}),b=await post(`/run/${run.body.id}/join`,{name:'Door Holder'});assert.equal(a.status,201);assert.equal(b.status,201);
 for(const x of[a,b])assert.match(x.body.actor,/^[0-9a-f-]{36}$/);
 const start=await post(`/run/${run.body.id}/command`,{actor:a.body.actor,commandId:'queen-probe-start',generation:a.body.state.generation,type:'start',payload:{scenarioId:'H3-01.the-queen'}},{authorization:`Bearer ${a.body.token}`,'x-connection-epoch':String(a.body.epoch)});
 assert.equal(start.status,400);assert.match(JSON.stringify(start.body),/Unknown scenario/);
 const rt=server.contentManager.runs.get(run.body.id).runtime;
 // Simulate only the missing trusted catalog/start handoff to expose the next gate.
 rt.state.scenarioId='H3-01.the-queen';rt.state.lifecycle='RUNNING';rt.state.extensions={webHauntFixtureId:Web.data.devFixtures.find(x=>x.roomId===roomId).fixtureId};
 assert.throws(()=>Web.start(rt),/Taken candidate is not a participant/);
 assert.equal(rt.state.extensions.webHaunts,undefined);
});
