'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('./profession-actions.cjs');
const Rooms=require('../contract.cjs');
function fixture(){return {id:'haunt-1',lifecycle:'RUNNING',roomId:'room-A',players:{p1:{id:'p1',connected:true,health:100,sanity:40,nodeRole:'phone-node'},p2:{id:'p2',connected:true,health:100,sanity:50,nodeRole:'other'},dead:{id:'dead',connected:true,health:0,sanity:10}},monsters:{m1:{id:'m1',kind:'swarm-weakling',nodeRole:'n2',previousNode:'n1',nextNode:'n3',chasingActorId:'p2'}},worldEffects:{lastKnownNodes:{p1:'n2'}}};}
function run(state,opts={}){return {state,nowMs:opts.nowMs??100,areAdjacent:(a,b)=>new Set([a,b]).size===2&&['n1:n2','n2:n1'].includes(`${a}:${b}`),...opts};}
function activate(ctx,args){const p=ctx.state.players[args.actorId];p.classId=args.professionId;p.professionTier=args.tier;return A.activateProfessionAction(ctx,args);}
function consume(ctx,args){const p=ctx.state.players[args.actorId];p.classId=args.professionId;p.professionTier=args.tier;return A.onConsumableUsed(ctx,args);}

test('literal source-tier values drive darkness, item restoration, food gift, and channel hooks',()=>{
  for(const [tier,multiplier,radius] of [[1,.9,10],[2,.8,20],[3,.7,30]]){
    assert.equal(A.darknessSanityMultiplier('profession-2',tier,'darkness'),multiplier);
    assert.equal(A.darknessSanityMultiplier('profession-2',tier,'monster'),1);
    for(const room of Rooms.layouts){
      const hall=require('../contract.cjs').resolvePlacement(room,'hall').position;
      const yard=require('../contract.cjs').resolvePlacement(room,'yard').position;
      assert.equal(A.isDarkAnchorVisible({professionId:'profession-2',tier,room,viewerRole:'hall',anchorRole:'yard',inDarkness:true}),Math.hypot(...hall.map((x,i)=>x-yard[i]))<=radius);
      assert.equal(A.isDarkAnchorVisible({professionId:'profession-2',tier,room,viewerRole:'hall',anchorRole:'yard',inDarkness:true,hasFlashlight:true}),false);
    }
  }
  assert.equal(A.revealsAllAnchorLocations('profession-2',2),false); assert.equal(A.revealsAllAnchorLocations('profession-2',3),true);
  assert.deepEqual(A.modifyGenericItemRestoration({professionId:'profession-10',tier:2,itemTags:['food'],base:{health:5,sanity:2}}),{health:25,sanity:22});
  assert.deepEqual(A.modifyGenericItemRestoration({professionId:'profession-10',tier:3,itemTags:['battery'],base:{battery:15}}),{battery:45});
  assert.deepEqual(A.modifyGenericItemRestoration({professionId:'profession-10',tier:1,itemTags:['weapon'],base:{damage:9}}),{damage:9});
  assert.equal(A.foodGiftHealthBonus({professionId:'profession-7',tier:3,itemTags:['food'],actorId:'p1',recipientId:'p2'}),30);
  assert.equal(A.foodGiftHealthBonus({professionId:'profession-7',tier:3,itemTags:['food'],actorId:'p1',recipientId:'p1'}),0);
});

test('vanish consumes per-haunt uses, clears LKP, expires at boundary, and applies T3 noise radius',()=>{
  const s=fixture(),ctx=run(s); A.createProfessionActionState(s);
  assert.deepEqual(activate(ctx,{actorId:'p1',professionId:'profession-3',tier:3,action:'vanish'}).events[0].durationMs,30000);
  assert.equal(s.worldEffects.lastKnownNodes.p1,undefined);
  assert.equal(A.monsterDistraction(s,'m1',101),null);
  assert.equal(A.channelDurationMultiplier(ctx,{actorId:'p1',nowMs:101,actionKind:'ordinary'}),1);
  assert.equal(s.professionActions.effects[0].noiseMultiplier,.5);
  assert.equal(A.isProfessionVanished(ctx,{actorId:'p1',nowMs:101}),true);
  assert.equal(A.vanishedNoiseRadiusMultiplier(ctx,{actorId:'p1',nowMs:101}),.5);
  activate(ctx,{actorId:'p1',professionId:'profession-3',tier:3,action:'vanish'});
  activate(ctx,{actorId:'p1',professionId:'profession-3',tier:3,action:'vanish'});
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-3',tier:3,action:'vanish'}),/use limit/);
  A.tickProfessionActions(ctx,30100); assert.equal(s.professionActions.effects.length,0); assert.equal(A.isProfessionVanished(ctx,{actorId:'p1',nowMs:30100}),false);
});

test('scold validates class and supplied adjacent previous node before debiting uses',()=>{
  const s=fixture(),ctx=run(s);
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'missing'}),/Unknown simulated/);
  assert.equal(s.professionActions.uses[`${s.id}:p1:profession-7:scold`],undefined);
  s.monsters.m1.kind='normal'; assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'m1'}),/not eligible/);
  assert.equal(s.professionActions.uses[`${s.id}:p1:profession-7:scold`],undefined);
  s.monsters.m1.kind='swarm-weakling'; s.monsters.m1.previousNode='remote';
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'m1'}),/adjacent/);
  assert.equal(s.professionActions.uses[`${s.id}:p1:profession-7:scold`],undefined);
  s.monsters.m1.previousNode='n1'; activate(ctx,{actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'m1'});
  assert.equal(s.monsters.m1.nodeRole,'n1');
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'m1'}),/use limit/);
});

test('T3 scold is tier-gated and room sanity reaches downed participants without revival',()=>{
  const s=fixture(),ctx=run(s); s.monsters.m1.kind='boss'; s.players.p1.sanity=20; s.players.p2.sanity=30;
  activate(ctx,{actorId:'p1',professionId:'profession-7',tier:3,action:'scold',targetId:'m1'});
  assert.equal(s.players.p1.sanity,30); assert.equal(s.players.p2.sanity,40); assert.equal(s.players.dead.sanity,20); assert.equal(s.players.dead.health,0);
});

test('rest completes at fake-clock boundary and interrupts on movement, attack, damage, death, stop, reset',()=>{
  for(const reason of ['movement','attack','damage','death','stop','reset']){
    const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-8',tier:3,action:'rest'});
    assert.equal(A.interruptProfessionActions(ctx,{actorId:'p1',reason,nowMs:200}).length,1);
    assert.equal(A.tickProfessionActions(ctx,10100).some(e=>e.type==='profession-rest-completed'),false);
    assert.equal(s.players.p1.sanity,40);
  }
  const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-8',tier:2,action:'rest'});
  assert.equal(A.tickProfessionActions(ctx,10099).length,0); assert.equal(s.players.p1.sanity,40);
  const ev=A.tickProfessionActions(ctx,10100); assert.equal(ev[0].type,'profession-rest-completed');
  assert.equal(s.players.p1.sanity,70); assert.equal(s.players.p2.sanity,60); assert.equal(s.players.dead.sanity,20); assert.equal(s.players.dead.health,0);
  ctx.nowMs=10100;activate(ctx,{actorId:'p1',professionId:'profession-8',tier:2,action:'rest'});
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-8',tier:2,action:'rest'}),/already active/);
  A.tickProfessionActions(ctx,20100);assert.equal(s.players.p1.sanity,100);assert.equal(s.players.p2.sanity,70);
});

test('rest invalidated by death and terminal lifecycle cannot grant healing',()=>{
  const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-8',tier:1,action:'rest'});
  s.players.p1.health=0; const events=A.tickProfessionActions(ctx,10100);
  assert.equal(events[0].type,'profession-rest-interrupted'); assert.equal(s.players.p1.sanity,40);
  const s2=fixture();s2.lifecycle='STOPPED';assert.throws(()=>activate(run(s2),{actorId:'p1',professionId:'profession-3',tier:1,action:'vanish'}),/running phase/);
});

test('distraction expiry sends T3 monster to supplied phone node and lower tiers only expire',()=>{
  const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-9',tier:3,action:'distract',targetId:'m1'});
  assert.equal(A.monsterDistraction(s,'m1',100).expiresAt,30100); assert.equal(s.monsters.m1.chasingActorId,null);
  assert.equal(A.tickProfessionActions(ctx,30099).length,0); const ev=A.tickProfessionActions(ctx,30100);
  assert.equal(s.monsters.m1.nextNode,'phone-node'); assert.equal(ev[0].type,'profession-monster-investigates-phone');
  assert.equal(A.monsterDistraction(s,'m1',30100),null);
  activate(ctx,{actorId:'p1',professionId:'profession-9',tier:3,action:'distract',targetId:'m1'});
  activate(ctx,{actorId:'p1',professionId:'profession-9',tier:3,action:'distract',targetId:'m1'});
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-9',tier:3,action:'distract',targetId:'m1'}),/use limit/);
});

test('room silence and barista channel effects use exact expiry and preserve fixed action timing',()=>{
  const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-25',tier:3,action:'silence'});
  assert.equal(A.roomNoiseSilenced(ctx,'room-A',100),true); assert.equal(A.roomNoiseSilenced(ctx,'other',100),false);
  assert.equal(A.roomNoiseSilenced(ctx,'room-A',30100),false);
  consume(ctx,{actorId:'p1',professionId:'profession-13',tier:3,itemTags:['drink'],nowMs:100});
  assert.equal(s.players.p1.sanity,50);
  assert.equal(A.channelDurationMultiplier(ctx,{actorId:'p1',nowMs:101,actionKind:'ordinary'}),.7);
  assert.equal(A.channelDurationMultiplier(ctx,{actorId:'p1',nowMs:101,actionKind:'bag-open'}),1);
  assert.equal(A.channelDurationMultiplier(ctx,{actorId:'p1',nowMs:101,actionKind:'revive'}),1);
  assert.equal(A.channelDurationMultiplier(ctx,{actorId:'p1',nowMs:30100,actionKind:'ordinary'}),1);
});

test('Ramen is T3 only, uses are phase-scoped, unknown ops and malformed state fail closed',()=>{
  const s=fixture(),ctx=run(s); assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-10',tier:2,action:'eatRamen'}),/not supported/);
  activate(ctx,{actorId:'p1',professionId:'profession-10',tier:3,action:'eatRamen'}); assert.equal(s.players.p1.sanity,70);
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-10',tier:3,action:'eatRamen'}),/already used/);
  assert.throws(()=>activate(ctx,{actorId:'p1',professionId:'profession-10',tier:3,action:'free-win'}),/Unknown profession action/);
  s.professionActions={version:999}; assert.throws(()=>A.roomNoiseSilenced(ctx,'room-A',100),/Invalid profession action state/);
});

test('activation requires an explicit finite clock and profile-matching profession tier before use',()=>{
  const s=fixture(),ctx=run(s);s.players.p1.classId='profession-3';s.players.p1.professionTier=1;
  assert.throws(()=>activate({state:s},{actorId:'p1',professionId:'profession-3',tier:1,action:'vanish'}),/Finite action clock/);
  assert.throws(()=>A.activateProfessionAction(ctx,{actorId:'p1',professionId:'profession-3',tier:2,action:'vanish'}),/must match/);
  assert.equal(s.professionActions,undefined);
});

test('clear resets all temporary and per-haunt action state',()=>{
  const s=fixture(),ctx=run(s); activate(ctx,{actorId:'p1',professionId:'profession-3',tier:1,action:'vanish'});
  A.clearProfessionActions(s); assert.deepEqual(s.professionActions,{version:1,uses:{},effects:[],rests:{},hints:{}});
});

test('each implemented action tier preserves its literal duration and healing values',()=>{
  const expected={3:[[10,1],[20,2],[30,3]],8:[[10,10,0],[10,20,10],[10,30,20]],9:[[10,1],[20,2],[30,3]],25:[[10,1],[20,2],[30,3]]};
  for(const tier of [1,2,3]){
    for(const [id,action] of [[3,'vanish'],[9,'distract'],[25,'silence']]){
      const s=fixture(),ctx=run(s,{nowMs:500});
      const targetId=id===9?'m1':undefined;
      const event=activate(ctx,{actorId:'p1',professionId:`profession-${id}`,tier,action,targetId}).events[0];
      assert.equal(event.durationMs,expected[id][tier-1][0]*1000);
    }
    const s=fixture(),ctx=run(s,{nowMs:500}),e=expected[8][tier-1];
    activate(ctx,{actorId:'p1',professionId:'profession-8',tier,action:'rest'});
    const completed=A.tickProfessionActions(ctx,500+e[0]*1000)[0];
    assert.equal(completed.selfSanity,e[1]); assert.equal(completed.roomSanity,e[2]);
    const bs=fixture(),bc=run(bs,{nowMs:500});
    consume(bc,{actorId:'p1',professionId:'profession-13',tier,itemTags:['food'],nowMs:500});
    assert.equal(A.channelDurationMultiplier(bc,{actorId:'p1',nowMs:501,actionKind:'generic'}),[.9,.8,.7][tier-1]);
  }
});
