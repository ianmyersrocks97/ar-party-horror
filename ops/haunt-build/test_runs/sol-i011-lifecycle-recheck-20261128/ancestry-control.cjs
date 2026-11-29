'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../..'),p='gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs';
const Room=require(path.join(root,'gameplay-dev/minotaur-scene/sandbox/contract.cjs'));
function rig(){let now=0;const room=structuredClone(Room.layouts[0]);const state={id:'ancestry',scenarioId:'isolated-contract',generation:1,lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,extensions:{campaign:{runId:'run',phaseId:'one'}},players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'hall',inventory:['i']}},items:{i:{id:'i',typeId:'D227',owner:'a',uses:2}},monsters:{x:{id:'x',nodeRole:'hall',targetId:'a'}}};return {state,rt:{state,room,now:()=>now},req:{actorId:'a',itemId:'i',target:'monster:x',commandId:'one',signature:'one'},time:n=>now=n}}
const attempt=fn=>{try{return {result:fn()}}catch(e){return {error:e.message}}};
const results=[];
for(const ref of ['a97617b^','a97617b']){
 const src=cp.execFileSync('git',['show',`${ref}:${p}`],{cwd:root,encoding:'utf8'}),filename=path.join(root,p),mod=new Module(filename,module);
 mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(src,filename);const M=mod.exports,K=M.STORE_KEY;
 let r=rig();M.use(r.rt,r.req);M.reset(r.rt);r.state.extensions.campaign.phaseId='two';const before=JSON.stringify(r.state);const invalid=attempt(()=>M.prepare(r.rt,{...r.req,actorId:'unknown'}));
 const invalidTransition={error:invalid.error,mutated:JSON.stringify(r.state)!==before,phase:r.state[K].phaseId};
 r=rig();M.use(r.rt,r.req);r.time(30000);M.tick(r.rt);const rt={state:structuredClone(r.state),room:structuredClone(r.rt.room),now:()=>30000};const valid=M.validateState(rt,rt.state[K],30000),bound=M.bindRestored(rt,30000);const newUse=attempt(()=>M.use(rt,{...r.req,commandId:'second',signature:'second'}));
 r=rig();M.use(r.rt,r.req);r.time(30000);M.use(r.rt,{...r.req,commandId:'second',signature:'second'});M.reset(r.rt);const candidate=structuredClone(r.state[K]);candidate.receipts[1].usesAfter=2;const corruptHistoryAccepted=M.validateState(r.rt,candidate,30000);
 results.push({ref,sourceSha256:crypto.createHash('sha256').update(src).digest('hex'),invalidTransition,restoreNewUse:{valid,bound,error:newUse.error,committed:newUse.result?.committed},corruptHistoryAccepted});
}
const result={cwd:root,command:'node ops/haunt-build/test_runs/sol-i011-lifecycle-recheck-20261128/ancestry-control.cjs',method:'git show blobs compiled in memory at original module filename for dependency resolution; no source checkout/write',results};
fs.writeFileSync(path.join(__dirname,'ancestry-control.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
