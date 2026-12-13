'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./catalog.cjs'),X=require('./extra-haunts.cjs'),{ContentRuntime}=require('./runtime.cjs');
const {layouts}=require('../../minotaur-scene/sandbox/contract.cjs'),S=require('../../minotaur-scene/sandbox/content/storage.cjs');
function rig(room,scenario='H6-02.light-ritual',count=3,classId){let now=0,n=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`candidate-${++n}`});for(let i=0;i<count;i++)rt.join(`p${i}`);if(classId)rt.choose('p0',classId);rt.start('p0',scenario);return {rt,advance(ms){now+=ms;rt.tick();},now:()=>now};}
function moveTo(rt,id,to){const room=rt.room,q=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const [at,path]=q.shift();if(at===to){for(const role of path)rt.move(id,role);return;}if(seen.has(at))continue;seen.add(at);for(const [a,b] of room.graph.edges){const next=a===at?b:b===at?a:null;if(next&&!seen.has(next))q.push([next,[...path,next]]);}}throw Error(`No route to ${to}`);}
let inputSeq=0;function begin(rt,id,role){const input={seq:++inputSeq,holdId:`candidate-hold-${inputSeq}`};rt.begin(id,role,input);return input;}

for(const room of layouts){
  test(`a positive hit interrupts the active hold in all six finale slices: ${room.roomId}`,()=>{
    const cases=[['H6-02.light-ritual','vent','mouth'],['H7-01.three-seals','seal-a','hall-fork'],['H9-01.name-and-wards','sage','mouth'],[X.HUNTER,'hunter-mirror','spine'],[X.FLOOD,'flood-seal',null],[X.DARKNESS,'burn-1','hall']];
    for(const [scenario,role,node] of cases){const {rt}=rig(room,scenario);if(node)moveTo(rt,'p0',node);else moveTo(rt,'p0',rt.state.objective.highRoom);begin(rt,'p0',role);assert.ok(rt.state.objective.holds.p0,`${scenario} hold began`);rt.damage('p0','health',20);assert.equal(rt.state.objective.holds.p0,undefined,`${scenario} hold canceled`);}
  });
  test(`downed participants cannot move, hold, name, scream, acquire, drop, use, contact, or take extra actions: ${room.roomId}`,()=>{
    const {rt}=rig(room);moveTo(rt,'p0','mouth');const item='r2-d209-01';if(rt.state.items[item].nodeRole!=='mouth')moveTo(rt,'p0',rt.state.items[item].nodeRole);rt.acquire('p0',item);
    for(let i=0;i<5;i++)rt.damage('p0','health',20);assert.equal(rt.state.players.p0.health,0);
    assert.throws(()=>rt.move('p0','hall'),/Downed/);assert.throws(()=>begin(rt,'p0','vent'),/Downed/);assert.throws(()=>rt.scream('p0'),/Downed/);
    assert.throws(()=>rt.acquire('p0','r2-d209-02'),/Downed/);assert.throws(()=>rt.drop('p0',item),/Downed/);assert.throws(()=>rt.use('p0',item,'boss'),/Downed/);assert.throws(()=>rt.contact('p0','boss-contact'),/Downed/);
    assert.equal(rt.stop('p0').lifecycle,'STOPPED','safety STOP remains available to a downed connected participant');
    const h9=rig(room,'H9-01.name-and-wards');for(let i=0;i<5;i++)h9.rt.damage('p0','health',20);assert.throws(()=>h9.rt.submitName('p0',['fragment-1','fragment-2','fragment-3']),/Downed/);
    const hunter=rig(room,X.HUNTER);moveTo(hunter.rt,'p1','mouth');for(let i=0;i<5;i++)hunter.rt.damage('p1','health',20);assert.throws(()=>X.action(hunter.rt,'p1','tag-hunter'),/Downed/);
  });
  test(`disconnect/reconnect does not restore action eligibility and terminal release is immutable: ${room.roomId}`,()=>{
    const {rt}=rig(room);moveTo(rt,'p0','mouth');const hold=begin(rt,'p0','vent');rt.disconnect('p0');assert.throws(()=>rt.begin('p0','vent',{seq:hold.seq+1,holdId:'new'}),/Connected participant/);rt.join('p0');assert.ok(rt.state.players.p0.connected);assert.equal(rt.state.objective.holds.p0,undefined);
    const active=begin(rt,'p0','vent');rt.stop('p0');const watermarks={...rt.inputWatermarks};rt.release('p0',active);assert.deepEqual(rt.inputWatermarks,watermarks);assert.equal(rt.state.lifecycle,'STOPPED');
  });
}

test('H7 damage starts a fresh full simultaneous interval after a seal holder is hit',()=>{
  const {rt,advance}=rig(layouts[0],'H7-01.three-seals');for(const [id,role,node] of [['p0','seal-a','hall-fork'],['p1','seal-b','corner-b'],['p2','seal-c','tribute-door']]){moveTo(rt,id,node);begin(rt,id,role);}advance(2000);rt.damage('p0','health',20);assert.equal(rt.state.objective.groupStartedAt,null);
  for(const [id,role] of [['p0','seal-a'],['p1','seal-b'],['p2','seal-c']])begin(rt,id,role);for(let i=0;i<4;i++){advance(1000);for(const id of ['p0','p1','p2'])rt.renew(id,rt.state.objective.holds[id]);}for(const id of ['p0','p1','p2'])rt.confirm(id,rt.state.objective.holds[id]);assert.equal(rt.state.lifecycle,'RUNNING');advance(1000);for(const id of ['p0','p1','p2'])rt.renew(id,rt.state.objective.holds[id]);for(const id of ['p0','p1','p2'])rt.confirm(id,rt.state.objective.holds[id]);assert.equal(rt.state.lifecycle,'COMPLETE');
});

test('H9 Ward loss pauses progress while Banisher damage resets that channel',()=>{
  const {rt,advance}=rig(layouts[0],'H9-01.name-and-wards');rt.state.objective.nameCorrect=true;
  for(const [id,role,node] of [['p0','sage','mouth'],['p1','ward-door','tribute-door'],['p2','ward-mirror','spine']]){moveTo(rt,id,node);begin(rt,id,role);}const renewAll=()=>{for(const id of ['p0','p1','p2']){const h=rt.state.objective.holds[id];if(h)rt.renew(id,h);}};
  advance(1000);renewAll();assert.equal(rt.state.objective.holds.p0.elapsed,1000);rt.release('p1',rt.state.objective.holds.p1);assert.equal(rt.state.objective.holds.p0.elapsed,1000);begin(rt,'p1','ward-door');renewAll();advance(999);renewAll();assert.equal(rt.state.lifecycle,'RUNNING');advance(1);renewAll();for(const id of ['p0','p1','p2'])rt.confirm(id,rt.state.objective.holds[id]);assert.equal(rt.state.lifecycle,'COMPLETE');
  const hit=rig(layouts[0],'H9-01.name-and-wards');hit.rt.state.objective.nameCorrect=true;for(const [id,role,node] of [['p0','sage','mouth'],['p1','ward-door','tribute-door'],['p2','ward-mirror','spine']]){moveTo(hit.rt,id,node);begin(hit.rt,id,role);}hit.advance(1000);for(const id of ['p0','p1','p2'])hit.rt.renew(id,hit.rt.state.objective.holds[id]);hit.rt.damage('p0','health',20);assert.equal(hit.rt.state.objective.holds.p0,undefined);begin(hit.rt,'p0','sage');for(let i=0;i<3;i++){hit.advance(500);for(const id of ['p0','p1','p2'])hit.rt.renew(id,hit.rt.state.objective.holds[id]);}assert.equal(hit.rt.state.lifecycle,'RUNNING');hit.advance(500);for(const id of ['p0','p1','p2'])hit.rt.renew(id,hit.rt.state.objective.holds[id]);for(const id of ['p0','p1','p2'])hit.rt.confirm(id,hit.rt.state.objective.holds[id]);assert.equal(hit.rt.state.lifecycle,'COMPLETE');
});

test('fully absorbed damage preserves the hold; positive reduced damage interrupts it',()=>{
  const {rt}=rig(layouts[0],'H6-02.light-ritual',3,'profession-5');rt.state.players.p0.tattooPool=10;moveTo(rt,'p0','mouth');const hold=begin(rt,'p0','vent');rt.damage('p0','health',5);assert.equal(rt.state.objective.holds.p0.holdId,hold.holdId);rt.damage('p0','health',20);assert.equal(rt.state.players.p0.health,85);assert.equal(rt.state.players.p0.tattooPool,0);assert.equal(rt.state.objective.holds.p0,undefined);
});

test('fully reduced Mortician Sanity damage preserves the hold; positive damage interrupts it',()=>{
  const {rt}=rig(layouts[0],'H6-02.light-ritual',3,'profession-6');moveTo(rt,'p0','mouth');const hold=begin(rt,'p0','vent');rt.damage('p0','sanity',10);assert.equal(rt.state.players.p0.sanity,100);assert.equal(rt.state.objective.holds.p0.holdId,hold.holdId);rt.damage('p0','sanity',20);assert.equal(rt.state.players.p0.sanity,90);assert.equal(rt.state.objective.holds.p0,undefined);
});
