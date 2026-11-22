'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const dir=path.join(process.cwd(),'gameplay-dev/minotaur-scene/sandbox/content'),Web=require(path.join(dir,'web-haunts.cjs')),World=require(path.join(dir,'world-runtime.cjs')),{ContentRuntime}=require(path.join(dir,'runtime.cjs')),S=require(path.join(dir,'storage.cjs')),{layouts}=require(path.join(dir,'../contract.cjs'));
function rig(room){let now=0,n=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`probe-${++n}`});rt.join('p0');rt.join('p1');rt.state.scenarioId='H3-01.the-queen';rt.state.lifecycle='RUNNING';rt.state.extensions={webHauntFixtureId:Web.data.devFixtures.find(f=>f.roomId===room.roomId).fixtureId};Web.start(rt);World.setup(rt);
 const command=(actor,type,payload)=>rt.command({actor,type,payload,generation:rt.state.generation,commandId:`probe-cmd-${++n}`});
 function move(id,to){const q=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)command(id,'move',{nodeRole});return;}for(const[a,b]of room.graph.edges){const node=a===at?b:b===at?a:null;if(node&&!seen.has(node))q.push([node,[...steps,node]]);}}throw Error('No path');}
 const wearable=Object.values(rt.state.items).find(x=>x.typeId==='D147');move('p0',wearable.nodeRole);command('p0','acquire',{itemId:wearable.id});move('p0','spine');
 return {rt,command,wearable,setNow:x=>now=x};}
const rows=[];function probe(name,fn){try{rows.push({name,...fn()});}catch(e){rows.push({name,harnessFailure:e.stack});process.exitCode=1;}}
for(const room of layouts)for(const status of ['FROZEN','WEB_REELED'])probe(`${room.roomId} ${status} voluntary world commands`,()=>{
 const r=rig(room),{rt,wearable,command}=r,p=rt.state.players.p0;rt.state.extensions.webHaunts.participants.p0.status=status;
 const before={mode:p.movementMode||'standing',worn:!!wearable.worn,sanity:p.sanity,uses:wearable.uses};
 command('p0','world',{action:'movement-mode',data:{mode:'running'}});const afterMode=p.movementMode;
 command('p0','world',{action:'wear-item',data:{itemId:wearable.id}});const afterWear=wearable.worn;
 command('p0','world',{action:'unwear-item',data:{itemId:wearable.id}});const afterUnwear=wearable.worn;
 assert.throws(()=>command('p0','move',{nodeRole:'mouth'}),/Participant must be free/);
 assert.equal(afterMode,'running');assert.equal(afterWear,true);assert.equal(afterUnwear,false);assert.equal(p.sanity,before.sanity);assert.equal(wearable.uses,before.uses);
 return {finding:'WEB-GUARD-WORLD-VOLUNTARY',room:room.roomId,status,before,after:{mode:afterMode,wear:afterWear,unwear:afterUnwear},normalMoveRejected:true};
});
probe('same-tick freeze before voluntary world command',()=>{const r=rig(layouts[0]),{rt,command}=r,w=rt.state.extensions.webHaunts;w.currentMonsterNodeRole='spine';w.freezeAttempt={targetId:'p0',targetNodeRole:'spine',startedAt:0,durationMs:100};r.setNow(100);command('p0','world',{action:'movement-mode',data:{mode:'running'}});assert.equal(w.participants.p0.status,'FROZEN');assert.equal(rt.state.players.p0.movementMode,'running');return{finding:'WEB-GUARD-WORLD-VOLUNTARY',freezeAt:100,status:w.participants.p0.status,mode:rt.state.players.p0.movementMode};});
for(const [name,fn] of Object.entries({
 'inbound damage':r=>r.command('p0','damage',{kind:'health',amount:20}),
 'contact stimulus':r=>r.command('p0','contact',{kind:'boss-contact'}),
 'incoming status stimulus':r=>r.command('p0','world',{action:'apply-status',data:{subjectType:'player',subjectId:'p0',type:'panic',durationMs:30000}}),
 'audio stimulus':r=>r.command('p0','world',{action:'fake-cue',data:{kind:'fake-noise',anchorId:'spine'}}),
 'monster stimulus':r=>r.command('p0','world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species:'minotaur',nodeRole:'hall',previousNode:'corner-a',nextNode:'hall-fork'}}),
 'release':r=>{r.rt.state.objective.holds.p0={actor:'p0',role:'vent-seal',nodeRole:'spine',holdId:'release-test',seq:1,startedAt:0,lastAt:0};r.command('p0','release',{holdId:'release-test',seq:1});assert.equal(r.rt.state.objective.holds.p0,undefined);},
 'STOP':r=>r.command('p0','stop',{})
}))probe(`FROZEN preserves ${name}`,()=>{const r=rig(layouts[0]);r.rt.state.extensions.webHaunts.participants.p0.status='FROZEN';fn(r);return{passed:true,lifecycle:r.rt.state.lifecycle};});
probe('FREE actor retains voluntary controls',()=>{const r=rig(layouts[0]);r.command('p0','world',{action:'movement-mode',data:{mode:'running'}});r.command('p0','world',{action:'wear-item',data:{itemId:r.wearable.id}});assert.equal(r.rt.state.players.p0.movementMode,'running');assert.equal(r.wearable.worn,true);return {passed:true};});
console.log(JSON.stringify(rows,null,2));
