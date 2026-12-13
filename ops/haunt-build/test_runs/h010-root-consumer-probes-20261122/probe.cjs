'use strict';
// Root-owned consumer probes: only real ContentRuntime commands and private
// checkpoint loader. These are not a replacement for rendered phone journeys.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const base=path.resolve(__dirname,'../../../../gameplay-dev/minotaur-scene/sandbox');
const {ContentRuntime}=require(base+'/content/runtime.cjs'),S=require(base+'/content/storage.cjs'),CP=require(base+'/content/session-checkpoints.cjs'),{layouts}=require(base+'/contract.cjs');
const target='dracula-mirror:mirror';
function rig(room){let now=1000,seq=0;const rt=new ContentRuntime({room:structuredClone(room),layout:S.fixture(room),now:()=>now});rt.join('a');rt.join('b');rt.choose('a','profession-26');rt.choose('b','profession-39');rt.start('a','H6-01.dracula');return {rt,get now(){return now},set now(v){now=v},next(type,payload={},actor='a'){return {actor,type,payload,generation:this.rt.state.generation,commandId:'h010-root-'+ ++seq};},command(type,payload={},actor='a'){return this.rt.command(this.next(type,payload,actor));}};}
function move(r,to,actor='a'){const q=[[r.rt.state.players[actor].nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},actor);return;}for(const [a,b]of r.rt.room.graph.edges){const n=a===at?b:b===at?a:null;if(n)q.push([n,[...steps,n]]);}}throw Error('No path');}
function acquire(r,type){const it=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(it,'Catalog item '+type);move(r,it.nodeRole);r.command('acquire',{itemId:it.id});return it;}
function pair(r){const cross=acquire(r,'D01'),water=acquire(r,'D02');move(r,'spine');return {cross,water};}
function use(r,it){return r.command('use',{itemId:it.id,target});}
function begin(r,it,seq=1){use(r,it);const input={holdId:'root-hold-'+seq,seq};r.command('begin',{role:'dracula-mirror-vertical',...input});return input;}
function finishCross(r,it,seq=1){const input=begin(r,it,seq),at=r.now;assert.equal(it.uses,2);for(const t of [1000,1999]){r.now=at+t;r.command('renew',input);r.command('confirm',input);assert.equal(it.uses,2);}r.now=at+2000;const paid=r.next('confirm',input);r.rt.command(paid);assert.equal(it.uses,1);assert.ok(r.rt.seen.has('a:'+paid.commandId));return paid;}
function entry(r){return {runtime:r.rt,opened:1000,tokens:new Map(['a','b'].map((actor,i)=>[(i+1).toString(16).repeat(48),{actor,epoch:1,lastSeen:r.now}]))};}
for(const room of layouts){
 test('actual mirror contributions work in both orders and remain bounded: '+room.roomId,()=>{
  for(const waterFirst of [true,false]){const r=rig(room),{cross,water}=pair(r);if(waterFirst)use(r,water);finishCross(r,cross);if(!waterFirst)use(r,water);assert.equal(r.rt.state.players.a.sanity,70);assert.equal(water.uses,1);assert.equal(cross.uses,1);assert.equal(r.rt.state.draculaMirrorOutcome?.type,'DRACULA_MIRROR_BANISHED');assert.equal(r.rt.state.lifecycle,'RUNNING');assert.equal(r.rt.state.events.some(e=>e.type==='complete'),false);assert.deepEqual(r.rt.state.objective.holds,{});}
 });
 test('release and exact lease expiry never debit an incomplete vertical hold: '+room.roomId,()=>{
  for(const release of [true,false]){const r=rig(room),{cross}=pair(r),input=begin(r,cross);r.now=release?1999:2500;if(release)r.command('release',input);r.command('confirm',input);r.now=5000;r.command('renew',input);r.command('confirm',input);assert.equal(cross.uses,2);assert.equal(r.rt.state.players.a.sanity,100);assert.equal(r.rt.state.draculaMirrorOutcome,undefined);}
 });
 test('real polling projections and a roaming same encounter do not invalidate source hold: '+room.roomId,()=>{
  const r=rig(room),{cross}=pair(r),input=begin(r,cross),m=Object.values(r.rt.state.monsters).find(x=>x.species==='dracula');assert.ok(m);
  for(const t of [1800,2600]){r.now=t;m.nodeRole='hall';r.rt.snapshot('a');r.command('renew',input);}
  r.now=3000;r.command('confirm',input);assert.equal(cross.uses,1);assert.equal(r.rt.state.players.a.sanity,80);
 });
 test('paid water is ledgered before a failing response and exact retry stays paid once: '+room.roomId,()=>{
  const r=rig(room),{water}=pair(r),paid=r.next('use',{itemId:water.id,target}),snapshot=r.rt.snapshot;r.rt.snapshot=()=>{throw Error('response observer');};
  assert.throws(()=>r.rt.command(paid));assert.equal(water.uses,1);assert.equal(r.rt.state.players.a.sanity,90);assert.equal(r.rt.seen.get('a:'+paid.commandId),JSON.stringify(paid));r.rt.snapshot=snapshot;r.rt.command(paid);assert.equal(water.uses,1);assert.equal(r.rt.state.players.a.sanity,90);
 });
 test('saved partial contributions survive cold reconstruction, transfer and exact retry: '+room.roomId,()=>{
  const r=rig(room),{cross,water}=pair(r),paid=r.next('use',{itemId:water.id,target});r.rt.command(paid);r.command('drop',{itemId:water.id});move(r,'spine','b');r.command('acquire',{itemId:water.id},'b');
  const record=CP.pack(entry(r));assert.doesNotThrow(()=>CP.validate(record));const restored=CP.unpack(record,{now:()=>r.now});r.rt=restored.runtime;r.rt.join('a');r.rt.join('b');assert.deepEqual(r.rt.state.objective.holds,{});r.rt.command(paid);assert.equal(r.rt.state.items[water.id].owner,'b');assert.equal(r.rt.state.items[water.id].uses,1);finishCross(r,r.rt.state.items[cross.id]);assert.equal(r.rt.state.draculaMirrorOutcome?.type,'DRACULA_MIRROR_BANISHED');assert.equal(r.rt.state.players.a.sanity,70);
 });
 test('inbound water authority replacement before first tick leaves both copies unpaid: '+room.roomId,()=>{
  for(const mode of ['state','room','actor','item','phase']){const r=rig(room),{water}=pair(r),rt=r.rt,s=rt.state,a=s.players.a;let changed=false;rt.now=()=>{if(!changed){changed=true;if(mode==='state')rt.state=structuredClone(s);if(mode==='room')rt.room=structuredClone(rt.room);if(mode==='actor')s.players.a={...a};if(mode==='item')s.items[water.id]={...water};if(mode==='phase')s.phaseId='other-phase';}return r.now;};assert.throws(()=>use(r,water),undefined,mode);assert.equal(water.uses,2,mode);assert.equal(rt.state.items[water.id].uses,2,mode);assert.equal(a.sanity,100,mode);}
 });
}
