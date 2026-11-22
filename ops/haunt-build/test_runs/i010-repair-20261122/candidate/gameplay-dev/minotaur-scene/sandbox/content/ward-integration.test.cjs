'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs');
const W=require('./world-effects.cjs'),A=require('./world-runtime.cjs'),Ward=require('./ward-items.cjs');
const {layouts}=require('../contract.cjs');
function rig(room){let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time,id:()=>`ward-${++seq}`});rt.join('a');rt.join('b');rt.choose('a','profession-26');rt.choose('b','profession-26');rt.start('a');return{rt,advance(ms){time+=ms;rt.tick();},command(type,payload,actor='a',commandId=`c-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});}};}
function move(r,to,id='a'){const rt=r.rt,queue=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[at,path]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of path)r.command('move',{nodeRole},id);return;}for(const[a,b]of rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...path,next]]);}}throw Error('Unreachable anchor');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(i=>i.typeId===type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function status(r,type,subjectType='player',subjectId='a'){return r.command('world',{action:'apply-status',data:{subjectType,subjectId,type,durationMs:30000}});}
for(const room of layouts){
 test(`18 ward items execute through canonical commands with source costs and retry identity: ${room.roomId}`,()=>{
  for(const row of Ward.ITEMS.values()){
   const r=rig(room),item=acquire(r,row.id),rt=r.rt,p=rt.state.players.a;
   if(row.target==='passive'){const before=p.sanity;r.command('damage-cause',{cause:'curse',amount:20});assert.equal(p.sanity,before-10);assert.equal(item.uses,0);r.command('damage-cause',{cause:'dread',amount:20});assert.equal(p.sanity,before-30);continue;}
   if(['door:self','threshold:self'].includes(row.target))move(r,'tribute-door');
   let target=row.target==='room'?'room':row.target==='self'?'self':`anchor:${p.nodeRole}`;
   if(['cleanse_anchor_curse','cleanse_one_curse'].includes(row.operation))status(r,'curse','anchor',p.nodeRole);
   if(row.operation==='cleanse_self_curse')status(r,'curse');
   const before=p.sanity,uses=item.uses;
   r.command('use',{itemId:item.id,target},'a','same-use');r.command('use',{itemId:item.id,target},'a','same-use');
   assert.equal(p.sanity,before-row.sanityCost,row.id);assert.equal(item.uses,uses-1,row.id);
   assert.equal(rt.state.events.filter(e=>e.type==='ward-item-used'&&e.sourceId===row.id).length,1);
  }
 });
 test(`phase identity drives both status providers, light pulses and cleanup: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt;rt.state.extensions={campaign:{phaseId:'run:phase-1'}};
  const candle=acquire(r,'D70');move(r,'hall');move(r,'hall','b');rt.state.players.a.sanity=30;rt.state.players.b.sanity=30;rt.state.players.b.health=0;
  r.command('use',{itemId:candle.id,target:'anchor:hall'});r.advance(9999);assert.equal(rt.state.players.b.sanity,30);r.advance(1);assert.equal(rt.state.players.b.sanity,40);assert.equal(rt.state.players.b.health,0);assert.deepEqual(rt.snapshot().players.a.world.litAnchors,['hall']);
  W.applyStatus(rt,{subjectType:'anchor',subjectId:'hall',type:'curse',phaseId:'run:phase-1',origin:{kind:'dev-stimulus',id:'phase-curse'}});
  assert.equal(W.statusActive(rt,'anchor','hall','curse'),true);
  const cleanse=acquire(r,'D02');move(r,'hall');r.command('use',{itemId:cleanse.id,target:'anchor:hall'});assert.equal(W.statusActive(rt,'anchor','hall','curse'),false);
  r.command('drop',{itemId:cleanse.id});const amulet=acquire(r,'D96');r.command('use',{itemId:amulet.id,target:'self'});assert.equal(W.statusActive(rt,'player','a','dread-sanity-half'),true);
  const sessionId=rt.state.id;rt.state.extensions.campaign.phaseId='run:phase-2';rt.tick();assert.equal(rt.state.id,sessionId);assert.equal(W.statusActive(rt,'player','a','dread-sanity-half'),false);assert.deepEqual(rt.snapshot().players.a.world.litAnchors,[]);
 });
 test(`wards affect real monster and fake-cue consumers: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,truth=acquire(r,'D110');move(r,'spine');r.command('use',{itemId:truth.id,target:'anchor:spine'});
  r.command('world',{action:'fake-cue',data:{kind:'fake-noise',anchorId:'spine'}});assert.equal(rt.state.events.at(-1).blocked,true);status(r,'fake-view');assert.equal(rt.snapshot().players.a.world.fakeView,false);assert.deepEqual(rt.snapshot().players.a.world.checkedAnchors,['spine']);
  move(r,'mouth');r.command('world',{action:'fake-cue',data:{kind:'fake-noise',anchorId:'mouth'}});assert.equal(rt.state.events.at(-1).blocked,false);status(r,'fake-view');assert.equal(rt.snapshot().players.a.world.fakeView,true);
  const bunker=acquire(r,'D181');r.command('world',{action:'monster-target',data:{monsterId:'dev-haunt',targetId:'b'}});assert.equal(rt.state.monsters['dev-haunt'].targetId,'b');r.command('use',{itemId:bunker.id,target:`anchor:${rt.state.players.a.nodeRole}`});assert.equal(rt.state.monsters['dev-haunt'].targetId,null);assert.equal(rt.snapshot().players.b.world.targetable,false);
  r.command('stop',{});assert.deepEqual(rt.state.wardItemsI004.effects,[]);assert.deepEqual(rt.snapshot().players.a.world.checkedAnchors,[]);
 });
 test(`demon door ward permits internal ghosts and rejects demons through routed crossing: ${room.roomId}`,()=>{
  const r=rig(room),item=acquire(r,'D25');move(r,'tribute-door');r.command('use',{itemId:item.id,target:'anchor:tribute-door'});
  const from=room.graph.edges.flatMap(([a,b])=>a==='tribute-door'?[b]:b==='tribute-door'?[a]:[])[0];
  assert.throws(()=>r.command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'hall',nodeRole:'tribute-door',nextNode:from}}),/anchor must match/);
  for(const species of ['demon','ghost']){r.command('world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species,nodeRole:from,previousNode:'tribute-door',nextNode:'tribute-door'}});r.command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'tribute-door',nodeRole:'tribute-door',nextNode:from}});assert.equal(r.rt.state.events.at(-1).crossed,species==='ghost');}
 });
}
test('world preparation cannot survive a campaign phase change with stable session and clock',()=>{const r=rig(layouts[0]),item=acquire(r,'D96'),rt=r.rt;rt.state.extensions={campaign:{phaseId:'p1'}};const row=W.ITEMS.get('D96'),plan=W.prepareWorldItemEffect(rt,{actorId:'a',itemId:item.id,target:'self',definition:row});rt.state.extensions.campaign.phaseId='p2';rt.state.players.a.sanity-=row.sanityCost;assert.throws(()=>W.applyWorldItemEffect(rt,plan),/changed/);});
