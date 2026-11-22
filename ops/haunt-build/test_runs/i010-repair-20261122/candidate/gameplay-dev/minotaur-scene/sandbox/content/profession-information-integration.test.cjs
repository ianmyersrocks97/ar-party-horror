'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,profession='profession-25'){
 let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time,id:()=>`information-${++seq}`});
 rt.join('a');rt.join('b');rt.choose('a',profession);rt.choose('b','profession-26');
 const command=(type,payload,actor='a',commandId=`cmd-${++seq}`)=>rt.command({type,payload,actor,commandId,generation:rt.state.generation});
 if(profession==='profession-25'){command('profile-level',{level:10});command('unlock-tier',{tier:2});command('unlock-tier',{tier:3});}
 command('start',{scenarioId:'H6-02.light-ritual'});return{rt,command,advance(ms){time+=ms;rt.tick();}};
}
function move(r,to,id='a'){
 const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[at,route]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of route)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...route,next]]);}}throw Error('No path');
}
for(const room of layouts){
 test(`Librarian hint and three room silences have independent live budgets: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt;
  const first=Object.values(rt.state.items).filter(i=>i.nodeRole==='hall').sort((a,b)=>a.id.localeCompare(b.id))[0];assert.ok(first);
  r.command('acquire',{itemId:first.id});r.command('drop',{itemId:first.id});assert.equal(first.found,true);
  r.command('ability',{target:'unfound-item'},'a','hint-once');const own=rt.snapshot('a').players.a.information;
  assert.ok(own.lastResult);assert.equal(own.lastResult.result.roomId,room.roomId);assert.ok(own.lastResult.result.nodeRole);
  r.command('ability',{target:'unfound-item'},'a','hint-once');assert.throws(()=>r.command('ability',{target:'unfound-item'}),/used|exhausted|once|limit/i);
  assert.equal(rt.snapshot().professionInformation,undefined);assert.equal(rt.snapshot().players.a.information,undefined);assert.equal(rt.snapshot('b').players.a.information,undefined);
  assert.equal(rt.state.events.some(e=>e.type==='profession-information-used'&&('result'in e||'roomId'in e||'nodeRole'in e)),false);
  for(let i=0;i<3;i++){r.command('ability',{target:'self'});move(r,i%2===0?'hall-fork':'hall');assert.equal(rt.state.events.filter(e=>e.type==='world-player-moved').at(-1).noise,false);r.advance(30000);}
  assert.throws(()=>r.command('ability',{target:'self'}),/used|exhausted|once|limit/i);
  assert.equal(rt.snapshot('a').players.a.information.lastResult.kind,own.lastResult.kind);
  r.command('stop',{});assert.throws(()=>r.command('ability',{target:'unfound-item'}),/running|terminal/i);
 });
 test(`Retail hint is room-only, persists on restore and resets only on a new round: ${room.roomId}`,()=>{
  const r=rig(room,'profession-26'),rt=r.rt;
  assert.match(rt.state.roundKey,/:DEV_FINALE$/);assert.throws(()=>r.command('ability',{target:'boss'}),/invalid|pending/i);
  r.command('ability',{target:'unclaimed-item'},'a','retail-first');
  assert.deepEqual(rt.snapshot('a').players.a.information.lastResult.result,{roomId:room.roomId});
  assert.throws(()=>r.command('ability',{target:'unclaimed-item'}),/used|exhausted|once|limit/i);
  const entry={runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000};
  const restored=Checkpoint.unpack(Checkpoint.pack(entry),{now:()=>1000}).runtime;restored.join('a');
  assert.deepEqual(restored.snapshot('a').players.a.information.lastResult.result,{roomId:room.roomId});
  assert.throws(()=>restored.ability('a','unclaimed-item'),/used|exhausted|once|limit/i);
  restored.state.extensions={campaign:{runId:restored.state.id,roundKey:`${restored.state.id}:R2`}};
  restored.ability('a','unclaimed-item');assert.deepEqual(restored.snapshot('a').players.a.information.lastResult.result,{roomId:room.roomId});
  assert.throws(()=>restored.ability('a','unclaimed-item'),/used|exhausted|once|limit/i);
 });
}
test('HTTP information is returned only to the authenticated current-epoch viewer',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-private-information-')),server=createSceneServer({port:0,sandboxDataRoot:root});
 t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 const post=async(url,payload,headers={})=>{const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)});assert.equal(r.status,201);return r.json();};
 const run=await post('/run',{roomId:'minotaur-room-a'}),a=await post(`/run/${run.id}/join`,{name:'Private A'}),b=await post(`/run/${run.id}/join`,{name:'Private B'});
 const rt=server.contentManager.runs.get(run.id).runtime;rt.choose(a.actor,'profession-26');rt.start(a.actor);
 const headers={authorization:`Bearer ${a.token}`,'x-connection-epoch':String(a.epoch)};
 const command={actor:a.actor,generation:rt.state.generation,commandId:'private-query',type:'ability',payload:{target:'unclaimed-item'}};
 const reply=await fetch(`${base}/run/${run.id}/command`,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(command)});assert.equal(reply.status,200);
 const own=await reply.json();assert.deepEqual(own.players[a.actor].information.lastResult.result,{roomId:'minotaur-room-a'});assert.equal(own.professionInformation,undefined);
 for(const h of [{},{...headers,'x-connection-epoch':'999'},{authorization:`Bearer ${b.token}`,'x-connection-epoch':String(b.epoch)}]){
  const response=await (await fetch(`${base}/run/${run.id}/state`,{headers:h})).json();assert.equal(response.state.professionInformation,undefined);assert.equal(response.state.players[a.actor].information,undefined);
 }
 const poll=await (await fetch(`${base}/run/${run.id}/state`,{headers})).json();assert.ok(poll.state.players[a.actor].information.lastResult);
});
