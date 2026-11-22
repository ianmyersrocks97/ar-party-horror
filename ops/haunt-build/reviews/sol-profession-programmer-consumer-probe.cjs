'use strict';
const test=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {ContentRuntime}=require('../../../gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs');
const C=require('../../../gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs'),S=require('../../../gameplay-dev/minotaur-scene/sandbox/content/storage.cjs'),CP=require('../../../gameplay-dev/minotaur-scene/sandbox/content/session-checkpoints.cjs'),T=require('../../../gameplay-dev/minotaur-scene/sandbox/content/tier-runtime.cjs');
const {layouts}=require('../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs'),{createSceneServer}=require('../../../gameplay-dev/minotaur-scene/server.cjs');
function rig(room=layouts[0],cls='profession-56',tier=1,start=true){let serial=0,time=1000;const rt=new ContentRuntime({room:structuredClone(room),layout:S.fixture(room),now:()=>time});rt.join('a');rt.join('b');const command=(type,payload,actor='a',id='ind-'+(++serial))=>rt.command({actor,commandId:id,generation:rt.state.generation,type,payload});command('class',{classId:cls});command('profile-level',{level:10});for(let n=2;n<=tier;n++)command('unlock-tier',{tier:n});if(start)command('start',{scenarioId:'H1-01.burn-the-darkness'});return{rt,command,set(n){time=n;rt.tick()},now:()=>time}}
function pack(rt){return CP.pack({runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000})}
function acquire(x,type){const item=Object.values(x.rt.state.items).find(i=>i.typeId===type),q=[[x.rt.state.players.a.nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===item.nodeRole){for(const nodeRole of steps)x.command('move',{nodeRole});x.command('acquire',{itemId:item.id});return item}for(const [a,b]of x.rt.room.graph.edges){const node=a===at?b:b===at?a:null;if(node)q.push([node,[...steps,node]])}}throw Error('path missing')}
for(const room of layouts)test('exact causal/class/tier damage matrix and stock-free passive '+room.roomId,()=>{
 for(const [cls,tier,mult]of [['profession-56',1,.9],['profession-56',2,.8],['profession-2',1,.9],['profession-2',2,.8],['profession-2',3,.7],['profession-1',1,1]]){
  const x=rig(room,cls,tier),p=x.rt.state.players.a,profile=JSON.stringify(p.progression),stock=JSON.stringify(x.rt.state.items);
  for(const kind of ['sanity','health'])for(const cause of ['darkness','Darkness','darkness ','curse','dread','sanity','health'])for(const amount of [0,.125,20]){
   p.health=100;p.sanity=100;x.rt.damage('a',kind,amount,cause);const expected=kind==='sanity'&&cause==='darkness'?amount*mult:amount;
   A.ok(Math.abs(p[kind]-(100-expected))<1e-10,JSON.stringify({cls,tier,kind,cause,amount,actual:p[kind],expected}));
  }
  A.equal(JSON.stringify(p.progression),profile,'damage grants no XP or tier');A.equal(JSON.stringify(x.rt.state.items),stock,'passive damage spends no stock');A.equal(p.coins,0);
 }
});
for(const room of layouts)test('actual Hoodie composes multiplicatively, expires exactly and retry does not recharge '+room.roomId,()=>{
 for(const tier of [1,2]){const x=rig(room,'profession-56',tier),p=x.rt.state.players.a,item=acquire(x,'D231');x.command('use',{itemId:item.id,target:'self'});const remaining=item.uses;
 for(const [i,amount]of [20,.125,0].entries()){p.sanity=100;x.rt.damage('a','sanity',amount,'darkness');A.ok(Math.abs(p.sanity-(100-Math.floor(amount*(tier===1?.9:.8)*.5)))<1e-10);A.equal(item.uses,remaining)}
 p.sanity=100;const payload={amount:20,cause:'darkness'};x.command('damage-cause',payload,'a','one');x.command('damage-cause',payload,'a','one');A.equal(p.sanity,tier===1?91:92);A.throws(()=>x.command('damage-cause',{amount:20,cause:'curse'},'a','one'),/Duplicate command mismatch/);A.equal(p.sanity,tier===1?91:92);
 x.set(31000);p.sanity=100;x.command('damage-cause',payload);A.equal(p.sanity,tier===1?82:84);A.equal(item.uses,remaining);
 }
});
test('checkpoint guard accepts every legitimately available catalog tier in both rooms',()=>{
 let count=0;for(const room of layouts)for(const cls of C.professions)for(const tier of cls.availableTiers){const x=rig(room,cls.id,tier),record=pack(x.rt);A.doesNotThrow(()=>CP.validate(record),cls.id+':T'+tier);const restored=CP.unpack(record,{now:()=>1000}).runtime;restored.join('a');A.equal(restored.state.players.a.professionTier,tier);count++}console.log('LEGITIMATE_CHECKPOINT_TIER_CASES',count);
});
test('earned profile/tier boundaries and pending T3 cannot be forged through commands or checkpoints',()=>{
 const x=rig(layouts[0],'profession-56',1,false),p=x.rt.state.players.a;
 A.throws(()=>x.command('unlock-tier',{tier:3}),/pending gameplay/);A.equal(p.professionTier,1);x.command('unlock-tier',{tier:2});A.equal(p.professionTier,2);A.throws(()=>x.command('unlock-tier',{tier:3}),/pending gameplay/);x.command('start',{scenarioId:'H1-01.burn-the-darkness'});
 const record=pack(x.rt),forged=structuredClone(record);forged.state.players.a.professionTier=3;forged.state.players.a.progression.unlockedTiers['profession-56:T3']=3;A.throws(()=>CP.validate(forged),/checkpoint tier/);
 const fresh=rig(layouts[1],'profession-56',1,false);fresh.command('start',{scenarioId:'H1-01.burn-the-darkness'});const unearned=pack(fresh.rt);unearned.state.players.a.professionTier=2;A.throws(()=>CP.validate(unearned),/checkpoint tier/);
 const low=new ContentRuntime({room:layouts[0],layout:S.fixture(layouts[0]),now:()=>1000});low.join('a');low.choose('a','profession-56');A.throws(()=>T.unlock(low,'a',2));A.equal(low.state.players.a.professionTier,1);
});
test('checkpoint replay, reconnect, STOP and new session keep exact costs/tier boundaries',()=>{
 for(const room of layouts){const x=rig(room,'profession-56',2);x.command('damage-cause',{amount:20,cause:'darkness'},'a','saved');const record=pack(x.rt),restored=CP.unpack(record,{now:()=>1000}).runtime;A.equal(restored.state.players.a.connected,false);restored.join('a');restored.command(JSON.parse(restored.seen.get('a:saved')));A.equal(restored.state.players.a.sanity,84);restored.damage('a','sanity',.125,'darkness');A.equal(restored.state.players.a.sanity,83.9);restored.stop('a');A.throws(()=>restored.damage('a','sanity',20,'darkness'),/Terminal/);A.equal(restored.state.players.a.sanity,83.9);restored.newSession();restored.join('a');A.equal(restored.state.players.a.professionTier,1);A.equal(restored.state.players.a.classId,'profession-1');}
});
test('actual HTTP rejects anon/peer/current-token stale-epoch and permits resumed current actor exactly once',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sol-p007-')),server=createSceneServer({port:0,sandboxDataRoot:folder});
 try{const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 const post=async(url,body,who)=>{const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(who.epoch)}:{})},body:JSON.stringify(body)});return{status:r.status,body:await r.json()}};
 const run=(await post('/run',{roomId:layouts[1].roomId})).body,url=`/run/${run.id}`,a=(await post(url+'/join',{name:'Shift'})).body,b=(await post(url+'/join',{name:'Peer'})).body;let seq=0;const cmd=(type,payload,actor=a.actor)=>({actor,generation:a.state.generation,commandId:'http-'+(++seq),type,payload});
 for(const [type,payload]of [['class',{classId:'profession-56'}],['profile-level',{level:10}],['unlock-tier',{tier:2}],['start',{scenarioId:'H1-01.burn-the-darkness'}]])A.equal((await post(url+'/command',cmd(type,payload),a)).status,200);
 const rt=server.contentManager.runs.get(run.id).runtime,drain=cmd('damage-cause',{amount:20,cause:'darkness'});A.equal((await post(url+'/command',drain,a)).status,200);A.equal((await post(url+'/command',drain,a)).status,200);A.equal(rt.state.players[a.actor].sanity,84);
 for(const who of [undefined,b,{...a,epoch:a.epoch+1}])A.ok((await post(url+'/command',cmd('damage-cause',{amount:20,cause:'darkness'}),who)).status>=400);
 const resumed={...(await post(url+'/resume',{},a)).body,token:a.token};A.equal(resumed.actor,a.actor);A.ok(resumed.epoch>a.epoch);A.ok((await post(url+'/command',cmd('damage-cause',{amount:20,cause:'darkness'}),a)).status>=400);A.equal(rt.state.players[a.actor].sanity,84);
 A.equal((await post(url+'/command',cmd('damage-cause',{amount:20,cause:'darkness'}),resumed)).status,200);A.equal(rt.state.players[a.actor].sanity,68);A.equal(rt.state.players[b.actor].sanity,100);
 const wrong=cmd('damage-cause',{amount:20,cause:'Darkness'});A.ok((await post(url+'/command',wrong,resumed)).status>=400);A.equal(rt.state.players[a.actor].sanity,68);
 }finally{await server.close();const resolved=path.resolve(folder),tmp=path.resolve(os.tmpdir());A.ok(resolved.startsWith(tmp+path.sep)&&path.basename(resolved).startsWith('sol-p007-'));fs.rmSync(resolved,{recursive:true,force:true})}
});
