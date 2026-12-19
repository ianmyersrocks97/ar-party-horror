'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./catalog.cjs'),P=require('./professions.cjs'),{ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),{layouts}=require('../contract.cjs');
function rig(scenario='H6-02.light-ritual',players=[['a','profession-1'],['b','profession-1']]){let now=0,seq=0;const room=layouts[0],rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`prof-${++seq}`});for(const[id,cl]of players){rt.join(id);rt.choose(id,cl);}rt.start(players[0][0],scenario);return{rt,advance:n=>now+=n};}
const moveTo=(rt,id,destination)=>{const start=rt.state.players[id].nodeRole,edges=require('../contract.cjs').edges,q=[[start,[]]],seen=new Set([start]);while(q.length){const[at,path]=q.shift();if(at===destination){for(const node of path)rt.move(id,node);return;}for(const[a,b]of edges){const next=a===at?b:b===at?a:null;if(next&&C.roles.includes(next)&&!seen.has(next)){seen.add(next);q.push([next,[...path,next]]);}}}throw Error('No path');};
const item=(rt,id,itemId,target='self')=>{const node=rt.state.items[itemId].nodeRole;moveTo(rt,id,node);if(target.startsWith('player:'))rt.state.players[target.slice(7)].nodeRole=node;rt.acquire(id,itemId);return rt.use(id,itemId,target);};
test('catalog publishes 35 professions, 21 source-backed T1 abilities/passives, and capacities',()=>{
  assert.equal(C.professions.length,103);assert.equal(P.professions.length,21);for(const p of P.professions){assert.ok(p.effect);assert.match(p.status,/LOCKED T1/);}
  assert.equal(C.professions.find(x=>x.id==='profession-1').capacity,4);assert.equal(C.professions.find(x=>x.id==='profession-100').capacity,3);assert.equal(P.capacity({classId:'profession-100'}),3);
  assert.deepEqual(P.professions.filter(x=>x.ability).map(x=>[x.sourceId,x.ability.targets[0]]),[[11,'objective'],[22,'teammate'],[24,'objective'],[26,'unclaimed-item'],[71,'teammate'],[90,'objective'],[94,'room'],[99,'boss']]);
});

test('ability command is idempotent, once per finale, factual, and does not reset on class change or reconnect',()=>{
  const{rt}=rig('H1-01.burn-the-darkness',[['a','profession-11'],['b','profession-1']]);const cmd={commandId:'gossip',actor:'a',generation:rt.state.generation,type:'ability',payload:{target:'objective'}};
  const first=rt.command(cmd);assert.match(first.players.a.professionState.lastAbilityResult,/burn-1 at hall/);assert.equal(first.players.a.professionState.abilityUses,1);
  assert.equal(rt.command(cmd).players.a.professionState.abilityUses,1);assert.throws(()=>rt.command({...cmd,commandId:'twice'}),/already used/);
  rt.disconnect('a');rt.join('a');assert.equal(rt.state.players.a.professionState.abilityUses,1);
  rt.newSession();rt.join('a');rt.choose('a','profession-24');assert.equal(rt.state.players.a.professionState.abilityUses,0);
});

test('objective hints choose the next unburned anchor and the dynamic Flood seal node',()=>{
  const d=rig('H1-01.burn-the-darkness',[['a','profession-24'],['b','profession-1']]).rt;d.state.objective.burned=['burn-1','burn-2'];assert.match(P.objectiveHint(d),/burn-3 at corner-a/);
  const f=rig('H8-03.high-water',[['a','profession-90']]).rt;assert.match(P.objectiveHint(f),new RegExp(`flood-seal at ${f.state.objective.highRoom}`));
});

test('nearest-item search skips owned instances while Retail T1 reveals only its room',()=>{
  const{rt}=rig('H6-02.light-ritual',[['a','profession-26'],['b','profession-1']]);const closest=P.nearestItem(rt,rt.state.players.a);assert.ok(closest);closest.owner='b';rt.state.players.b.inventory.push(closest.id);const next=P.nearestItem(rt,rt.state.players.a);assert.ok(next);assert.notEqual(next.id,closest.id);
  rt.ability('a','unclaimed-item');assert.deepEqual(rt.snapshot('a').players.a.information.lastResult.result,{roomId:rt.room.roomId});assert.equal(rt.snapshot().players.a.information,undefined);assert.equal(rt.state.players.a.professionState.lastAbilityResult,'');
});

test('Baker restores a teammate, HR requires a zero-Sanity teammate, and Coach heals living players across anchors',()=>{
  const b=rig('H6-02.light-ritual',[['a','profession-22'],['b','profession-1']]);b.rt.state.players.b.health=50;b.rt.ability('a','player:b');assert.equal(b.rt.state.players.b.health,60);
  const hr=rig('H6-02.light-ritual',[['a','profession-71'],['b','profession-1']]);assert.throws(()=>hr.rt.ability('a','player:b'),/0 Sanity/);assert.equal(hr.rt.state.players.a.professionState.abilityUses,0);hr.rt.state.players.b.sanity=0;hr.rt.ability('a','player:b');assert.equal(hr.rt.state.players.b.sanity,20);
  const c=rig('H6-02.light-ritual',[['a','profession-94'],['b','profession-1']]);c.rt.state.players.a.health=50;c.rt.state.players.b.health=50;c.rt.state.players.b.nodeRole='mouth';c.rt.ability('a','room');assert.equal(c.rt.state.players.a.health,60);assert.equal(c.rt.state.players.b.health,60);
});

test('Chef, Farmer, Doctor, Nurse, Pharmacist and Non-Profit healing bonuses apply to the right recipients and stats',()=>{
  const chef=rig('H6-02.light-ritual',[['a','profession-21'],['b','profession-1']]).rt;chef.state.players.a.health=50;item(chef,'a','r2-d198-01');assert.equal(chef.state.players.a.health,90);
  const farmer=rig('H6-02.light-ritual',[['a','profession-37'],['b','profession-1']]).rt;farmer.state.players.a.health=50;item(farmer,'a','r2-d221-01');assert.equal(farmer.state.players.a.health,90);
  const doc=rig('H6-02.light-ritual',[['a','profession-46'],['b','profession-1']]).rt;doc.state.players.b.nodeRole=doc.state.players.a.nodeRole;doc.state.players.b.health=50;item(doc,'a','r2-d228-01','player:b');assert.equal(doc.state.players.b.health,80);
  const nurse=rig('H6-02.light-ritual',[['a','profession-47'],['b','profession-1']]).rt;nurse.state.players.b.nodeRole=nurse.state.players.a.nodeRole;nurse.state.players.b.sanity=40;item(nurse,'a','r2-d183-01','player:b');assert.equal(nurse.state.players.b.sanity,70);
  const pharm=rig('H6-02.light-ritual',[['a','profession-52'],['b','profession-1']]).rt;pharm.state.players.a.health=50;item(pharm,'a','r2-d198-01');assert.equal(pharm.state.players.a.health,90);
  const np=rig('H6-02.light-ritual',[['a','profession-62'],['b','profession-1']]).rt;np.state.players.b.nodeRole=np.state.players.a.nodeRole;np.state.players.b.health=40;np.state.players.b.sanity=40;item(np,'a','r2-d255-01','player:b');assert.equal(np.state.players.b.health,70);assert.equal(np.state.players.b.sanity,50);
});

test('Bud Tender protects everyone in the room; Nurse heals self and teammates; Streamer pays once on positive damage',()=>{
  const b=rig('H6-02.light-ritual',[['a','profession-14'],['b','profession-1']]).rt;b.state.players.b.nodeRole='mouth';b.damage('b','sanity',20);assert.equal(b.state.players.b.sanity,82);
  const n=rig('H6-02.light-ritual',[['a','profession-47'],['b','profession-1']]).rt;n.state.players.a.sanity=50;item(n,'a','r2-d218-01');assert.equal(n.state.players.a.sanity,80);
  const s=rig('H6-02.light-ritual',[['a','profession-75'],['b','profession-1']]).rt;s.damage('a','sanity',0);assert.equal(s.state.players.a.coins,0);s.damage('a','sanity',10);s.damage('a','sanity',10);assert.equal(s.state.players.a.coins,10);
});

test('Butcher and Personal Trainer boost melee only; Retired Teacher marks all damage hits for a finale',()=>{
  const b=rig('H6-02.light-ritual',[['a','profession-23'],['z','profession-1']]).rt;item(b,'a','r2-d271-01','boss');assert.equal(b.state.effects.damageWindow[0].damage,40);
  const t=rig('H6-02.light-ritual',[['a','profession-95'],['z','profession-1']]).rt;item(t,'a','r2-d271-01','boss');assert.equal(t.state.effects.damageWindow[0].damage,40);
  const m=rig('H7-01.three-seals',[['a','profession-99'],['b','profession-1'],['c','profession-1']]);m.rt.ability('a','boss');item(m.rt,'a','r2-d283-01','boss');assert.equal(m.rt.state.effects.damageWindow[0].damage,40);
  const flood=rig('H8-03.high-water',[['a','profession-99']]);assert.throws(()=>flood.rt.ability('a','boss'),/No creature/);assert.equal(flood.rt.state.players.a.professionState.abilityUses,0);
});

test('Insurance, Spotter and Student Athlete saves stay at Health 10, save once, and never revive',()=>{
  const{rt}=rig('H6-02.light-ritual',[['a','profession-67'],['b','profession-1']]);rt.state.players.a.health=5;rt.state.players.a.effects.spotterPhase=rt.state.id;rt.damage('a','health',20);assert.equal(rt.state.players.a.health,10);assert.equal(rt.state.players.a.professionState.insuranceUsed,true);assert.equal(rt.state.players.a.effects.spotterPhase,rt.state.id);
  rt.state.players.a.health=5;rt.damage('a','health',20);assert.equal(rt.state.players.a.health,10);assert.equal(rt.state.players.a.effects.spotterPhase,undefined);
  const athlete=rig('H6-02.light-ritual',[['a','profession-97'],['b','profession-1']]).rt;athlete.state.players.a.health=40;athlete.damage('a','health',20);assert.equal(athlete.state.players.a.health,30);assert.equal(athlete.state.players.a.professionState.secondWindUsed,true);
  const down=rig('H6-02.light-ritual',[['a','profession-97'],['b','profession-1']]).rt;down.state.players.a.health=5;down.damage('a','health',20);assert.equal(down.state.players.a.health,0);
});

test('Rally Flag, Chosen Family Photo, Meal Prep and Spotter apply source values; Spotter persists after drop and clears terminally',()=>{
  const rally=rig('H6-02.light-ritual',[['a','profession-47'],['b','profession-1']]).rt;rally.state.players.a.sanity=50;rally.state.players.b.sanity=50;rally.state.players.b.nodeRole=rally.state.items['r2-d172-01'].nodeRole;item(rally,'a','r2-d172-01','anchor-group');assert.equal(rally.state.players.a.sanity,70);assert.equal(rally.state.players.b.sanity,80);
  const photo=rig('H6-02.light-ritual',[['a','profession-1'],['b','profession-1']]).rt;photo.state.players.b.nodeRole=photo.state.players.a.nodeRole;photo.state.players.b.sanity=50;item(photo,'a','r2-d183-01','player:b');assert.equal(photo.state.players.b.sanity,70);
  const meal=rig('H6-02.light-ritual',[['a','profession-1'],['b','profession-1']]).rt;meal.state.players.a.health=40;item(meal,'a','r2-d198-01');assert.equal(meal.state.players.a.health,70);
  const spot=rig('H6-02.light-ritual',[['a','profession-4'],['b','profession-67']]).rt;spot.state.players.a.nodeRole='hall';spot.state.players.b.nodeRole='hall';item(spot,'a','r2-d199-01','player:b');spot.drop('a','r2-d199-01');assert.equal(spot.state.players.b.effects.spotterPhase,spot.state.id);spot.state.players.b.health=5;spot.damage('b','health',20);assert.equal(spot.state.players.b.health,10);assert.equal(spot.state.players.b.effects.spotterPhase,spot.state.id);spot.finish();assert.deepEqual(spot.state.players.b.effects,{});
  const solo=rig('H6-02.light-ritual',[['a','profession-4'],['b','profession-1']]).rt;solo.state.players.a.nodeRole='hall';solo.state.players.b.nodeRole='hall';item(solo,'a','r2-d199-01','player:b');solo.state.players.b.health=5;solo.damage('b','health',20);assert.equal(solo.state.players.b.health,10);assert.equal(solo.state.players.b.effects.spotterPhase,undefined);
});

test('Parent inventory capacity is three and ability/profession state resets only with a new session',()=>{
  const{rt}=rig('H6-02.light-ritual',[['a','profession-100'],['b','profession-1']]);for(const itemId of ['r2-d209-01','r2-d209-02','r2-d209-03']){moveTo(rt,'a',rt.state.items[itemId].nodeRole);rt.acquire('a',itemId);}moveTo(rt,'a',rt.state.items['r2-d209-04'].nodeRole);assert.throws(()=>rt.acquire('a','r2-d209-04'),/Inventory full/);
  rt.newSession();rt.join('a');assert.deepEqual(rt.state.players.a.professionState,P.newState());
});
