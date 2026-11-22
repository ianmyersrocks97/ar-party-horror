'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Web = require('./web-haunts.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const { layouts } = require('../contract.cjs');
const Storage = require('./storage.cjs');

function rig(room, actors = ['p0', 'p1']) {
  let now = 0, nextCommand = 0;
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'h8-web-fixture' });
  actors.forEach(id => rt.join(id));
  const fixture = Web.data.devFixtures.find(x => x.roomId === room.roomId);
  rt.state.scenarioId = 'H3-01.the-queen';
  rt.state.lifecycle = 'RUNNING';
  rt.state.extensions = { webHauntFixtureId: fixture.fixtureId };
  Web.start(rt);
  function moveTo(id, node) {
    const queue = [[rt.state.players[id].nodeRole, []]], seen = new Set();
    while (queue.length) {
      const [at, path] = queue.shift();
      if (at === node) { for (const step of path) rt.move(id, step); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) queue.push([next, [...path, next]]);
      }
    }
    throw Error(`No route to ${node}`);
  }
  function command(actor, type, payload) {
    return rt.command({ actor, commandId: `web-${++nextCommand}`, generation: rt.state.generation, type, payload });
  }
  return { rt, fixture, moveTo, command, setNow: n => { now = n; }, get now() { return now; } };
}

test('runtime routes per-helper thaw holds through Web at each fixture target anchor in both room layouts', () => {
  for (const room of layouts) {
    const r = rig(room, ['p0', 'p1', 'p2', 'p3']);
    r.moveTo('p0', 'mouth'); r.moveTo('p1', 'mouth');
    r.moveTo('p2', 'hall'); r.moveTo('p3', 'hall');
    const web = r.rt.state.extensions.webHaunts;
    web.participants.p1.status = 'FROZEN'; web.participants.p3.status = 'FROZEN';
    r.command('p0', 'action', { action: 'h3-thaw-begin:p1' });
    r.command('p2', 'action', { action: 'h3-thaw-begin:p3' });
    assert.equal(r.rt.state.objective.roles['thaw-touch:p0'], 'mouth');
    assert.equal(r.rt.state.objective.roles['thaw-touch:p2'], 'hall');
    r.rt.begin('p0', 'thaw-touch:p0', { seq: 1, holdId: 'mouth-touch' });
    r.rt.begin('p2', 'thaw-touch:p2', { seq: 1, holdId: 'hall-touch' });
    r.rt.confirm('p0', { seq: 1, holdId: 'mouth-touch' });
    r.rt.confirm('p2', { seq: 1, holdId: 'hall-touch' });
    assert.equal(web.participants.p1.status, 'FREE');
    assert.equal(web.participants.p3.status, 'FREE');
    const thawed = r.rt.state.events.filter(e => e.type === 'h3-frozen-teammate-thawed');
    assert.deepEqual(thawed.map(e => [e.actor, e.helperId]), [['p1', 'p0'], ['p3', 'p2']]);
    const pending = r.rt.state.events.filter(e => e.type === 'h3-thaw-touch-pending');
    assert.deepEqual(pending.map(e => [e.actor, e.nodeRole]), [['p0', 'mouth'], ['p2', 'hall']]);
    assert.equal(thawed.every(e => e.durationMs === null && e.durationStatus === 'SOURCE_DRAFT_UNSET' && e.simulated), true);
  }
});

test('runtime thaw begin rejects another helper dynamic role and confirm rejects a moved target without stale credit', () => {
  const r = rig(layouts[0], ['p0', 'p1', 'p2']);
  r.moveTo('p0', 'mouth'); r.moveTo('p1', 'mouth'); r.moveTo('p2', 'mouth');
  const web = r.rt.state.extensions.webHaunts;
  web.participants.p1.status = 'FROZEN';
  r.command('p0', 'action', { action: 'h3-thaw-begin:p1' });
  assert.throws(() => r.rt.begin('p2', 'thaw-touch:p0', { seq: 1, holdId: 'forged-helper' }), /Invalid or stale thaw-touch target/);
  assert.equal(r.rt.state.objective.holds.p2, undefined);
  r.rt.begin('p0', 'thaw-touch:p0', { seq: 1, holdId: 'stale-target' });
  r.rt.state.players.p1.nodeRole = 'corner-a'; // Explicit DEV fixture movement stimulus.
  r.rt.confirm('p0', { seq: 1, holdId: 'stale-target' });
  assert.equal(web.participants.p1.status, 'FROZEN');
  assert.equal(r.rt.state.events.some(e => e.type === 'h3-frozen-teammate-thawed'), false);
  r.rt.disconnect('p0');
  r.rt.join('p0');
  r.rt.confirm('p0', { seq: 1, holdId: 'stale-target' });
  assert.equal(web.participants.p1.status, 'FROZEN');
  assert.equal(r.rt.state.objective.holds.p0, undefined);
});

test('same-tick Web freeze blocks voluntary movement and action before mutation', () => {
  const r = rig(layouts[0]);
  const web = r.rt.state.extensions.webHaunts;
  web.currentMonsterNodeRole = 'spine';
  r.rt.state.players.p1.nodeRole = 'spine';
  web.freezeAttempt = { targetId: 'p1', targetNodeRole: 'spine', startedAt: r.now, durationMs: 100 };
  r.setNow(100);
  assert.throws(() => r.rt.move('p1', 'corner-a'), /Participant must be free/);
  assert.equal(web.participants.p1.status, 'FROZEN');
  assert.equal(r.rt.state.players.p1.nodeRole, 'spine');
  assert.throws(() => r.command('p1', 'action', { action: 'h3-thaw-begin:p0' }), /Participant must be free/);
  assert.equal(web.thawTargetByActor?.p1, undefined);
});

test('FROZEN participant cannot mutate through item, ability, movement, and hold routes; release, damage, disconnect, and STOP remain available', () => {
  const r = rig(layouts[0]);
  const rt = r.rt, web = rt.state.extensions.webHaunts;
  const p = rt.state.players.p0;
  web.participants.p0.status = 'FROZEN';
  const item = Object.values(rt.state.items)[0];
  assert.ok(item);
  item.owner = 'p0'; p.inventory.push(item.id);
  const before = { sanity: p.sanity, uses: item.uses, nodeRole: p.nodeRole, inventory: [...p.inventory] };
  assert.throws(() => rt.move('p0', 'hall-fork'), /Participant must be free/);
  assert.throws(() => rt.acquire('p0', Object.keys(rt.state.items).find(id => id !== item.id)), /Participant must be free/);
  assert.throws(() => rt.drop('p0', item.id), /Participant must be free/);
  assert.throws(() => rt.use('p0', item.id, 'self'), /Participant must be free/);
  assert.throws(() => rt.ability('p0', 'self'), /Participant must be free/);
  assert.throws(() => rt.begin('p0', 'vent-seal', { seq: 1, holdId: 'blocked' }), /Participant must be free/);
  rt.state.objective.holds.p0 = { actor: 'p0', role: 'vent-seal', nodeRole: p.nodeRole, holdId: 'release-ok', seq: 2, startedAt: r.now, lastAt: r.now };
  rt.release('p0', { holdId: 'release-ok', seq: 2 });
  assert.equal(rt.state.objective.holds.p0, undefined);
  rt.damage('p0', 'health', 10, 'fixture-inbound');
  assert.equal(p.health, 90);
  assert.equal(web.participants.p0.status, 'FROZEN');
  assert.equal(p.sanity, before.sanity);
  assert.equal(item.uses, before.uses);
  assert.deepEqual(p.inventory, before.inventory);
  r.rt.stop('p1');
  assert.equal(rt.state.lifecycle, 'STOPPED');
});

test('explicit Web fixture cannot cold-start registered H3-03 without its authenticated phase transition', () => {
  const room = layouts[0], rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => 0, id: () => 'h8-start-gate' });
  rt.join('p0'); rt.join('p1');
  rt.state.extensions = { webHauntFixtureId: Web.data.devFixtures.find(x => x.roomId === room.roomId).fixtureId };
  const priorScenario = rt.state.scenarioId;
  assert.throws(() => rt.start('p0', 'H3-03.the-moult'), /handler-authenticated H3-01 vent seal and phase transition/);
  assert.equal(rt.state.lifecycle, 'READY');
  assert.equal(rt.state.scenarioId, priorScenario);
  assert.equal(rt.state.extensions.webHaunts, undefined);
});

test('disconnect cancels a frozen actor hold and the legacy H3-02 route does not activate Web', () => {
  const r = rig(layouts[0]);
  const rt = r.rt;
  rt.state.extensions.webHaunts.participants.p0.status = 'FROZEN';
  rt.state.objective.holds.p0 = { actor: 'p0', role: 'thaw-touch:p0', nodeRole: 'hall', holdId: 'disconnect', seq: 1, startedAt: r.now, lastAt: r.now };
  rt.disconnect('p0');
  assert.equal(rt.state.players.p0.connected, false);
  assert.equal(rt.state.objective.holds.p0, undefined);
  rt.join('p0');
  assert.equal(rt.state.players.p0.connected, true);
  assert.equal(rt.state.extensions.webHaunts.participants.p0.status, 'FROZEN');

  rt.state.scenarioId = 'H3-02.no-more-hiding';
  delete rt.state.extensions.webHaunts;
  assert.equal(rt.webActive(), false);
  assert.doesNotThrow(() => rt.move('p0', 'hall-fork'));
});


test('frozen and reeled actors cannot change movement mode or wearable via command or direct World adapter in either room',()=>{
 const World=require('./world-runtime.cjs');
 for(const room of layouts)for(const status of ['FROZEN','WEB_REELED'])for(const direct of [false,true]){
  const r=rig(room),rt=r.rt,item=Object.values(rt.state.items).find(x=>x.typeId==='D147');r.moveTo('p0',item.nodeRole);r.command('p0','acquire',{itemId:item.id});
  r.command('p0','world',{action:'wear-item',data:{itemId:item.id}});rt.state.extensions.webHaunts.participants.p0.status=status;
  const send=(action,data)=>direct?World.stimulus(rt,'p0',action,data):r.command('p0','world',{action,data});
  const before={mode:rt.state.players.p0.movementMode,worn:item.worn,uses:item.uses,sanity:rt.state.players.p0.sanity};
  for(const [action,data] of [['movement-mode',{mode:'running'}],['unwear-item',{itemId:item.id}],['wear-item',{itemId:item.id}]])assert.throws(()=>send(action,data),/Participant must be free/);
  assert.deepEqual({mode:rt.state.players.p0.movementMode,worn:item.worn,uses:item.uses,sanity:rt.state.players.p0.sanity},before);
  rt.state.extensions.webHaunts.participants.p0.status='FREE';send('unwear-item',{itemId:item.id});send('movement-mode',{mode:'running'});send('wear-item',{itemId:item.id});assert.equal(item.worn,true);assert.equal(rt.state.players.p0.movementMode,'running');
 }
});

test('world voluntary entry checks same-tick Web freeze for both direct and command paths',()=>{
 const World=require('./world-runtime.cjs');
 for(const room of layouts)for(const direct of [false,true]){
  const r=rig(room),rt=r.rt,w=rt.state.extensions.webHaunts;r.moveTo('p0','spine');w.currentMonsterNodeRole='spine';w.freezeAttempt={targetId:'p0',targetNodeRole:'spine',startedAt:r.now,durationMs:100};r.setNow(100);
  assert.throws(()=>direct?World.stimulus(rt,'p0','movement-mode',{mode:'running'}):r.command('p0','world',{action:'movement-mode',data:{mode:'running'}}),/Participant must be free/);
  assert.equal(w.participants.p0.status,'FROZEN');assert.notEqual(rt.state.players.p0.movementMode,'running');
 }
});

test('frozen world inbound stimuli and cleanup routes remain available',()=>{
 const World=require('./world-runtime.cjs');
 const r=rig(layouts[0]),rt=r.rt;World.setup(rt);rt.state.extensions.webHaunts.participants.p0.status='FROZEN';
 assert.doesNotThrow(()=>r.command('p0','world',{action:'apply-status',data:{subjectType:'player',subjectId:'p0',type:'panic',durationMs:30000}}));
 assert.doesNotThrow(()=>r.command('p0','world',{action:'fake-cue',data:{kind:'fake-noise',anchorId:'hall'}}));
 assert.doesNotThrow(()=>r.command('p0','world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species:'minotaur',nodeRole:'hall',previousNode:'corner-a',nextNode:'hall-fork'}}));
 assert.doesNotThrow(()=>r.command('p0','contact',{kind:'boss-contact'}));assert.doesNotThrow(()=>r.command('p0','damage',{kind:'health',amount:20}));
 rt.state.objective.holds.p0={actor:'p0',role:'vent-seal',nodeRole:'hall',holdId:'release-ok',seq:2,startedAt:r.now,lastAt:r.now};r.command('p0','release',{holdId:'release-ok',seq:2});assert.equal(rt.state.objective.holds.p0,undefined);
 assert.doesNotThrow(()=>r.command('p0','stop',{}));assert.equal(rt.state.lifecycle,'STOPPED');
});

test('legacy H3-02 without Web authority retains world voluntary controls',()=>{
 const World=require('./world-runtime.cjs'),r=rig(layouts[0]),rt=r.rt,item=Object.values(rt.state.items).find(x=>x.typeId==='D147');r.moveTo('p0',item.nodeRole);r.command('p0','acquire',{itemId:item.id});
 rt.state.scenarioId='H3-02.no-more-hiding';delete rt.state.extensions.webHaunts;
 assert.equal(rt.webActive(),false);World.stimulus(rt,'p0','movement-mode',{mode:'running'});r.command('p0','world',{action:'wear-item',data:{itemId:item.id}});assert.equal(item.worn,true);
});

test('thaw commit respects 1500ms lease under advancing runtime clock in both rooms',()=>{
 let accepted=0,rejected=0;
 for(const room of layouts)for(let start=1400;start<=1501;start++){
  const r=rig(room),rt=r.rt,w=rt.state.extensions.webHaunts;w.participants.p1.status='FROZEN';r.command('p0','action',{action:'h3-thaw-begin:p1'});r.command('p0','begin',{role:'thaw-touch:p0',holdId:'sweep',seq:1});
  const target=w.participants.p1;let value=target.status,atFree=null,clock=start;
  Object.defineProperty(target,'status',{enumerable:true,configurable:true,get(){return value;},set(next){if(next==='FREE')atFree=clock-1;value=next;}});
  rt.now=()=>clock++;r.command('p0','confirm',{holdId:'sweep',seq:1});
  if(atFree!==null){accepted++;assert.ok(atFree<1500,`start ${start}, thaw committed at ${atFree}`);assert.equal(rt.state.events.filter(e=>e.type==='h3-frozen-teammate-thawed').length,1);}
  else {rejected++;assert.equal(target.status,'FROZEN');assert.equal(rt.state.events.filter(e=>e.type==='h3-frozen-teammate-thawed').length,0);}
 }
 assert.ok(accepted>0);assert.ok(rejected>0);
});
