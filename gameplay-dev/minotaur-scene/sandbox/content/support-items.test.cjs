'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const C=require('./catalog.cjs'),{ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),{layouts,clone}=require('../contract.cjs');
function rig(room=layouts[0]){let now=0,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`support-${++seq}`});return{rt,advance:n=>now+=n};}
const moveToItem=(rt,id,itemId)=>{const dest=rt.state.items[itemId].nodeRole,start=rt.state.players[id].nodeRole,edges=require('../contract.cjs').edges,q=[[start,[]]],seen=new Set([start]);while(q.length){const[at,path]=q.shift();if(at===dest){for(const node of path)rt.move(id,node);break;}for(const[a,b]of edges){const next=a===at?b:b===at?a:null;if(next&&C.roles.includes(next)&&!seen.has(next)){seen.add(next);q.push([next,[...path,next]]);}}}rt.acquire(id,itemId);};
function setup(itemId,scenario='H6-02.light-ritual',players=['a','b'],classes={}){const {rt,advance}=rig();for(const id of players){rt.join(id);if(classes[id])rt.choose(id,classes[id]);}rt.start(players[0],scenario);moveToItem(rt,players[0],itemId);return{rt,advance};}
function resource(rt,id,itemId){const p=rt.state.players[id],it=rt.state.items[itemId];return{health:p.health,sanity:p.sanity,uses:it.uses,readyAt:it.readyAt,inventory:[...p.inventory]};}
const ids=['D218','D221','D228','D231','D233','D255','D258','D271','D283'].map(x=>`r2-${x.toLowerCase()}-01`);

test('new source-backed items are DRAFT, use source base counts at L0, and append after the stable 30 IDs',()=>{
  assert.equal(C.instanceIds.length,110);assert.deepEqual(C.instanceIds.slice(0,30),C.LEGACY_INSTANCE_IDS);assert.equal(new Set(C.instanceIds.map(x=>x.id)).size,110);
  const newItems=C.itemTypes.filter(x=>['D218','D221','D228','D231','D233','D255','D258','D271','D283','D172','D183','D198','D199'].includes(x.id));
  assert.deepEqual(newItems.map(x=>x.id),['D218','D221','D228','D231','D233','D255','D258','D271','D283','D172','D183','D198','D199']);
  for(const type of newItems)assert.equal(type.status,'DRAFT');
  for(const type of newItems.filter(x=>['D218','D221','D228','D233','D255','D258'].includes(x.id)))assert.equal(type.uses,2);
  assert.equal(C.itemDefinition('D231').uses,3);assert.equal(C.itemDefinition('D271').uses,1);assert.equal(C.itemDefinition('D283').uses,2);
});

test('Flask charges no sanity, loses health outside Tattoo absorption, caps sanity, and cannot be used once downed',()=>{
  const{rt}=setup(ids[0],'H6-02.light-ritual',['a','b'],{a:'profession-5'});rt.state.players.a.health=5;rt.state.players.a.sanity=90;
  rt.use('a',ids[0],'self');assert.equal(rt.state.players.a.health,0);assert.equal(rt.state.players.a.sanity,100);assert.equal(rt.state.players.a.tattooPool,10);assert.equal(rt.state.items[ids[0]].uses,1);
  assert.throws(()=>rt.use('a',ids[0],'self'),/Downed/);
});

test('Oat Milk pays sanity once, caps healing, and cooldown failures do not spend resources',()=>{
  const{rt}=setup(ids[1]);rt.state.players.a.health=95;const before=resource(rt,'a',ids[1]);rt.use('a',ids[1],'self');assert.equal(rt.state.players.a.health,100);assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.items[ids[1]].uses,1);
  const after=resource(rt,'a',ids[1]);assert.throws(()=>rt.use('a',ids[1],'self'),/cooling down/);assert.deepEqual(resource(rt,'a',ids[1]),after);assert.equal(before.uses,2);
});

test('Hummus resolves only a different connected living teammate at the same node before charging',()=>{
  const{rt,advance}=setup(ids[2]);const target=rt.state.players.b;target.nodeRole=rt.state.players.a.nodeRole;target.health=70;target.sanity=60;
  rt.use('a',ids[2],'player:b');assert.equal(rt.state.players.a.sanity,90);assert.equal(target.health,90);assert.equal(target.sanity,70);
  advance(20000);const before=resource(rt,'a',ids[2]);target.health=0;assert.throws(()=>rt.use('a',ids[2],'player:b'),/connected living teammate/);assert.deepEqual(resource(rt,'a',ids[2]),before);
});

test('Snack Pack supports self or teammate, with same-node and connected recipient checks',()=>{
  const{rt,advance}=setup(ids[5]);rt.state.players.a.health=60;rt.state.players.a.sanity=60;rt.use('a',ids[5],'self');assert.equal(rt.state.players.a.health,80);assert.equal(rt.state.players.a.sanity,70);
  advance(20000);rt.state.players.b.nodeRole=rt.state.players.a.nodeRole;rt.state.players.b.health=50;rt.state.players.b.sanity=50;rt.use('a',ids[5],'player:b');assert.equal(rt.state.players.b.health,70);assert.equal(rt.state.players.b.sanity,60);
  const offline=setup(ids[5]);offline.rt.disconnect('b');const before=resource(offline.rt,'a',ids[5]);assert.throws(()=>offline.rt.use('a',ids[5],'player:b'),/connected living teammate/);assert.deepEqual(resource(offline.rt,'a',ids[5]),before);
});

test('Black Hoodie halves Sanity damage after Mortician reduction, rejects duplicate active use, and expires',()=>{
  const{rt,advance}=setup(ids[3],'H6-02.light-ritual',['a','b'],{a:'profession-6'});rt.state.players.a.sanity=100;rt.use('a',ids[3],'self');rt.damage('a','sanity',20);assert.equal(rt.state.players.a.sanity,95);
  advance(10000);const before=resource(rt,'a',ids[3]);assert.throws(()=>rt.use('a',ids[3],'self'),/already active/);assert.deepEqual(resource(rt,'a',ids[3]),before);
  advance(20000);rt.damage('a','sanity',20);assert.equal(rt.state.players.a.sanity,85);assert.equal(rt.state.players.a.effects.hoodieUntil,undefined);
});

test('Energy Drink and Thermos protect one positive post-Mortician Sanity hit, not item cost, and expire',()=>{
  for(const itemId of [ids[4],ids[6]]){
    const{rt,advance}=setup(itemId,'H6-02.light-ritual',['a','b'],{a:'profession-6'});rt.state.players.a.sanity=80;rt.use('a',itemId,'self');assert.equal(rt.state.players.a.sanity,90);assert.ok(rt.state.players.a.effects.sanityShieldUntil>0);
    rt.damage('a','sanity',20);assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.players.a.effects.sanityShieldUntil,undefined);
    advance(20000);rt.use('a',itemId,'self');advance(30000);rt.damage('a','sanity',20);assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.players.a.effects.sanityShieldUntil,undefined);
  }
});

test('stake and harpoon are scenario-gated, atomic on invalid targets, and share 50-in-5s suppression',()=>{
  const{rt,advance}=setup(ids[7]);let before=resource(rt,'a',ids[7]);assert.throws(()=>rt.use('a',ids[7],'self'),/Invalid item target/);assert.deepEqual(resource(rt,'a',ids[7]),before);
  rt.use('a',ids[7],'boss');assert.equal(rt.state.items[ids[7]].uses,0);assert.equal(rt.state.effects.suppressionUntil,0);assert.equal(rt.state.players.a.health,100);
  const gated=setup(ids[7],'H7-01.three-seals',['g','h','i']);assert.throws(()=>gated.rt.use('g',ids[7],'boss'),/unavailable/);
  const h=setup(ids[8],'H7-01.three-seals',['x','y','z']);const brick='r2-d209-01';moveToItem(h.rt,'x',brick);h.rt.use('x',brick,'boss');h.rt.use('x',ids[8],'boss');assert.equal(h.rt.state.effects.suppressionUntil,2000);assert.equal(h.rt.state.objective.progress,0);h.rt.state.items[ids[8]].readyAt=0;const charged=resource(h.rt,'x',ids[8]);assert.throws(()=>h.rt.use('x',ids[8],'boss'),/suppressed/);assert.deepEqual(resource(h.rt,'x',ids[8]),charged);
  h.advance(2000);h.rt.snapshot();assert.equal(h.rt.state.effects.suppressionUntil,2000);
});

test('temporary effects clear at STOP, completion, and failed terminal lifecycle',()=>{
  const{rt}=setup(ids[3]);rt.use('a',ids[3],'self');rt.stop('a');assert.deepEqual(rt.state.players.a.effects,{});assert.equal(rt.state.items[ids[3]].effect,null);
  const second=setup(ids[4]);second.rt.use('a',ids[4],'self');second.rt.finish();assert.deepEqual(second.rt.state.players.a.effects,{});
  const third=setup(ids[3],'H8-03.high-water',['a']);third.rt.use('a',ids[3],'self');third.advance(240000);third.rt.snapshot();assert.equal(third.rt.state.lifecycle,'FAILED');assert.deepEqual(third.rt.state.players.a.effects,{});
});

test('legacy layouts migrate in memory without writing, and saves persist all 102 exact instances',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'content-39-migrate-'));
  try{const room=layouts[0],file=path.join(root,'content',room.roomId+'.json');fs.mkdirSync(path.dirname(file),{recursive:true});const legacy=S.fixture(room);legacy.instances=legacy.instances.slice(0,30);const original=JSON.stringify(legacy,null,2);fs.writeFileSync(file,original);
    const migrated=S.readLayout(root,room.roomId,room);assert.equal(migrated.instances.length,110);assert.deepEqual(migrated.instances.slice(0,30),legacy.instances);assert.equal(fs.readFileSync(file,'utf8'),original);
    const saved=S.saveLayout(root,room.roomId,migrated,room);assert.equal(saved.instances.length,110);assert.equal(S.readLayout(root,room.roomId,room).instances.length,110);
    const malformed=clone(legacy);malformed.instances[0].typeId='D270';fs.writeFileSync(file,JSON.stringify(malformed));assert.throws(()=>S.readLayout(root,room.roomId,room),/unknown|Missing|instances/i);
    const invalid=S.fixture(room);invalid.instances[38].id='r2-d283-99';assert.throws(()=>S.validate(invalid,room),/unknown|Missing/i);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
