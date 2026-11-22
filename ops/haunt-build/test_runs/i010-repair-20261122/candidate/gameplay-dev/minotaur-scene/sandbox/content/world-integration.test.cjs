'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),{layouts}=require('../contract.cjs');
function rig(room,classes=['profession-26','profession-26','profession-26'],tiers=[]){
  let now=1000,serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`world-cross-${++serial}`});
  const command=(actor,type,payload,commandId=`c${++serial}`)=>rt.command({actor,type,payload,commandId,generation:rt.state.generation});
  classes.forEach((classId,i)=>{const id=String(i);rt.join(id);command(id,'class',{classId});if(tiers[i]>1){command(id,'profile-level',{level:tiers[i]===3?10:5});for(let tier=2;tier<=tiers[i];tier++)command(id,'unlock-tier',{tier});}});
  return {rt,command,start:(scenarioId='H6-02.light-ritual')=>command('0','start',{scenarioId}),world:(actor,action,data={})=>command(actor,'world',{action,data}),advance:ms=>now+=ms};
}
function move(r,id,destination){
  const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();
  while(queue.length){const [at,path]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===destination){for(const nodeRole of path)r.command(id,'move',{nodeRole});return;}for(const [a,b] of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(C.roles.includes(next))queue.push([next,[...path,next]]);}}
  throw Error('No allowed path');
}
function pickup(r,id,typeId){const item=Object.values(r.rt.state.items).find(x=>x.typeId===typeId&&!x.owner);assert.ok(item);move(r,id,item.nodeRole);r.command(id,'acquire',{itemId:item.id});return item.id;}
function status(r,id,type){r.world(id,'apply-status',{subjectType:'player',subjectId:id,type,durationMs:60000});}
function heldFor(r,id,ms){while(ms){const step=Math.min(ms,1000);r.advance(step);r.command(id,'renew',{holdId:'test-hold',seq:1});ms-=step;}}

for(const room of layouts){
  test(`walking beads validate movement before charging and retry exactly once: ${room.roomId}`,()=>{
    for(const typeId of ['D14','D21']){
      const r=rig(room);r.start();const itemId=pickup(r,'0',typeId),p=r.rt.state.players['0'];p.sanity=40;
      assert.throws(()=>r.command('0','use',{itemId,target:'self'}),/calm/);assert.equal(p.sanity,40);assert.equal(r.rt.state.items[itemId].uses,3);
      r.world('0','movement-mode',{mode:'calm-walking'});r.command('0','use',{itemId,target:'self'},'beads-once');r.command('0','use',{itemId,target:'self'},'beads-once');
      assert.equal(p.sanity,50);assert.equal(r.rt.state.items[itemId].uses,2);
    }
  });
  test(`Night Owl, worn Kippah and phase dread protection route actual damage: ${room.roomId}`,()=>{
    const r=rig(room,['profession-2','profession-26'],[3]);r.start();const kippah=pickup(r,'0','D67');r.world('0','wear-item',{itemId:kippah});
    r.world('0','darkness-on');let view=r.command('0','damage-cause',{cause:'darkness',amount:20});assert.equal(view.players['0'].sanity,86);assert.ok(view.players['0'].professionActions.visibleDarkAnchors.length);assert.deepEqual(view.players['0'].professionActions.mapAnchorRoles,C.roles);
    view=r.command('0','damage-cause',{cause:'dread',amount:20});assert.equal(view.players['0'].sanity,76);assert.equal(view.items[kippah].uses,0);
    view=r.command('0','damage-cause',{cause:'dread',amount:20});assert.equal(view.players['0'].sanity,56);
    const stone=pickup(r,'0','D96');r.command('0','use',{itemId:stone,target:'self'});view=r.command('0','damage-cause',{cause:'dread',amount:20});assert.equal(view.players['0'].sanity,36);
  });
  test(`Barista food trigger emits once and shortens an older finale channel: ${room.roomId}`,()=>{
    const r=rig(room,['profession-13','profession-26'],[3]);r.start('H1-01.burn-the-darkness');const itemId=pickup(r,'0','D246'),p=r.rt.state.players['0'];p.sanity=30;p.health=40;
    r.command('0','use',{itemId,target:'self'},'snack-once');r.command('0','use',{itemId,target:'self'},'snack-once');assert.equal(p.health,70);assert.equal(p.sanity,40);assert.equal(r.rt.state.events.filter(e=>e.type==='profession-barista-sanity').length,1);
    move(r,'0','hall');r.command('0','begin',{role:'burn-1',holdId:'test-hold',seq:1});heldFor(r,'0',3499);r.command('0','confirm',{holdId:'test-hold',seq:1});assert.equal(r.rt.state.objective.progress,0);
    heldFor(r,'0',1);r.command('0','confirm',{holdId:'test-hold',seq:1});assert.equal(r.rt.state.objective.progress,1);
  });
  test(`vanish affects targeting and noise, persists on reconnect and expires exactly: ${room.roomId}`,()=>{
    const r=rig(room,['profession-3','profession-26'],[3]);r.start();r.command('0','ability',{target:'self'},'vanish-once');r.command('0','ability',{target:'self'},'vanish-once');
    assert.equal(r.rt.state.events.filter(e=>e.type==='profession-vanished').length,1);r.command('0','move',{nodeRole:'hall-fork'});let view=r.rt.snapshot();assert.equal(view.players['0'].world.targetable,false);assert.equal(view.players['0'].world.knownNode,null);assert.equal(view.events.filter(e=>e.type==='movement-noise').at(-1).radiusMultiplier,.5);
    r.rt.disconnect('0');r.rt.join('0');assert.equal(r.rt.snapshot().players['0'].abilityUsed,1);r.advance(29999);assert.equal(r.rt.snapshot().players['0'].world.targetable,false);r.advance(1);assert.equal(r.rt.snapshot().players['0'].world.targetable,true);
    r.command('0','stop',{});assert.equal(r.rt.state.professionActions.effects.length,0);assert.throws(()=>r.command('0','ability',{target:'self'}),/running/);
  });
  test(`Grandfather room pulse includes self and downed players without revival: ${room.roomId}`,()=>{
    const r=rig(room,['profession-8','profession-26','profession-26'],[3]);r.start();r.rt.state.players['0'].sanity=10;r.rt.state.players['1'].sanity=10;r.rt.state.players['2'].sanity=10;r.rt.state.players['2'].health=0;move(r,'1','mouth');
    r.command('0','ability',{target:'self'});r.advance(9999);assert.equal(r.rt.snapshot().players['0'].sanity,10);r.advance(1);const view=r.rt.snapshot();assert.deepEqual(['0','1','2'].map(id=>view.players[id].sanity),[60,30,30]);assert.equal(view.players['2'].health,0);assert.equal(view.events.filter(e=>e.type==='profession-rest-completed').length,1);r.command('0','ability',{target:'self'});assert.equal(r.rt.snapshot().players['0'].professionActions.resting,true);r.command('0','stop',{});r.advance(10000);assert.equal(r.rt.snapshot().players['0'].sanity,60);
  });
  test(`Teenager distraction and Librarian silence alter movement consumers: ${room.roomId}`,()=>{
    const r=rig(room,['profession-9','profession-25'],[3,2]);r.start();r.command('0','ability',{target:'monster:dev-haunt'});assert.equal(r.rt.snapshot().players['1'].world.targetable,false);
    r.command('1','ability',{target:'self'});r.command('1','move',{nodeRole:'hall-fork'});assert.equal(r.rt.state.events.filter(e=>e.type==='movement-noise'&&e.actor==='1').length,0);
    r.advance(20000);r.command('1','move',{nodeRole:'tribute-door'});assert.equal(r.rt.state.events.filter(e=>e.type==='movement-noise'&&e.actor==='1').length,1);r.advance(10000);r.rt.snapshot();assert.equal(r.rt.state.monsters['dev-haunt'].nextNode,'hall');assert.equal(r.rt.state.events.filter(e=>e.type==='profession-monster-investigates-phone').length,1);
  });
  test(`shared reveal, audio mute and item cleanse are visible in peer snapshots: ${room.roomId}`,()=>{
    const r=rig(room);r.start();const phone=pickup(r,'0','D204');r.command('0','use',{itemId:phone,target:'monster:dev-haunt'});assert.equal(r.rt.snapshot().players['1'].world.revealed[0].nodeRole,'spine');
    const ear=pickup(r,'1','D234');r.command('1','use',{itemId:ear,target:'self'});assert.deepEqual(r.rt.snapshot().players['1'].world.audio,{whisperMuted:true,tauntMuted:true});assert.equal(r.rt.snapshot().players['0'].world.audio.whisperMuted,false);
    status(r,'2','fear');const bead=pickup(r,'2','D242');r.rt.state.players['2'].sanity=20;r.command('2','use',{itemId:bead,target:'self'});assert.equal(r.rt.state.players['2'].sanity,40);assert.equal(r.rt.state.worldEffects.statuses.some(s=>s.subjectId==='2'&&s.type==='fear'),false);
    r.advance(10000);assert.deepEqual(r.rt.snapshot().players['1'].world.revealed,[]);r.command('0','stop',{});assert.equal(r.rt.state.worldEffects.statuses.length,0);
  });
  test(`dropping a held effect item removes its benefit until a new use: ${room.roomId}`,()=>{
    for(const typeId of ['D96','D128','D211','D250']){
      const r=rig(room);r.start();const itemId=pickup(r,'0',typeId);r.command('0','use',{itemId,target:'self'});
      if(typeId==='D250')assert.equal(r.rt.snapshot().players['0'].world.light,true);
      if(typeId==='D211')assert.equal(r.rt.snapshot().players['0'].world.targetable,false);
      r.command('0','drop',{itemId});const view=r.rt.snapshot();assert.equal(view.players['0'].world.light,false);assert.equal(view.players['0'].world.targetable,true);
      const sanity=r.rt.state.players['0'].sanity;r.command('0','damage-cause',{cause:'dread',amount:20});assert.equal(r.rt.state.players['0'].sanity,sanity-20);
      r.command('0','acquire',{itemId});assert.equal(r.rt.snapshot().players['0'].world.light,false);
    }
  });
}
