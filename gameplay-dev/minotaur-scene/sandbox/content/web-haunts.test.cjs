'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Web = require('./web-haunts.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const { layouts } = require('../contract.cjs');
const Storage = require('./storage.cjs');
const toHunter = Web.createPhaseReporter(1, 2, evidence => evidence?.sourcePhaseReady === true);
const toMoult = Web.createPhaseReporter(2, 3, evidence => evidence?.sourcePhaseReady === true);

function rig(room, scenarioId, actors = ['p0', 'p1'], fixtureId = room.roomId.endsWith('a') ? 'web-h3-dev-room-a-v1' : 'web-h3-dev-room-b-v1') {
  let now = 0;
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'web-session' });
  actors.forEach(id => rt.join(id));
  rt.state.scenarioId = scenarioId;
  rt.state.lifecycle = 'RUNNING';
  rt.state.extensions = { webHauntFixtureId: fixtureId };
  Web.start(rt);
  const move = (id, node) => {
    const queue = [[rt.state.players[id].nodeRole, []]], seen = new Set();
    while (queue.length) {
      const [at, path] = queue.shift();
      if (at === node) { for (const next of path) rt.move(id, next); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) queue.push([next, [...path, next]]);
      }
    }
    throw Error(`No route to ${node}`);
  };
  return { rt, move, setNow: value => { now = value; }, advance: ms => { now += ms; return now; }, get now() { return now; } };
}

function armQueen(r) {
  r.move('p0', 'mouth'); r.move('p1', 'tribute-door');
  const water = Object.values(r.rt.state.items).find(i => i.typeId === 'D02');
  water.owner = 'p0'; r.rt.state.players.p0.inventory.push(water.id);
  r.rt.use('p0', water.id, 'queen-vent:p1');
  return water;
}
function sealQueen(r, enterMoult = true) {
  armQueen(r);
  const input = { seq: 1, holdId: 'queen-vent-seal' };
  const door = { seq: 1, holdId: 'queen-door-hold' };
  r.rt.begin('p0', 'vent-seal', input); r.rt.begin('p1', 'queen-door', door);
  for (let i = 0; i < 5; i++) { r.advance(1000); r.rt.renew('p0', input); r.rt.renew('p1', door); Web.tick(r.rt, r.now); }
  assert.equal(Web.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0), true);
  r.move('p1', 'hall');
  if (enterMoult === null) return;
  assert.throws(() => Web.enterHunter(r.rt), /registered source-handler/);
  Web.enterHunter(r.rt, toHunter, { sourcePhaseReady: true });
  if (enterMoult) Web.enterMoult(r.rt, toMoult, { sourcePhaseReady: true });
}

function collectAll(r, actorId = 'p0') {
  const f = Web.data.devFixtures.find(x => x.fixtureId === r.rt.state.extensions.webHauntFixtureId);
  for (const evidence of f.evidenceInstances) {
    r.move(actorId, evidence.nodeRole);
    Web.action(r.rt, actorId, `h3-collect:${evidence.id}`);
  }
}

test('source fixture geometry, real evidence instances and idempotent pickup work in both room layouts', () => {
  for (const room of layouts) {
    const r = rig(room, 'H3-01.the-queen');
    const f = Web.data.devFixtures.find(x => x.roomId === room.roomId);
    assert.equal(Web.validateFixture(r.rt, f, Web.scenarios.find(x => x.id === 'H3-03.the-moult')), undefined);
    const first = f.evidenceInstances[1];
    assert.throws(() => Web.action(r.rt, 'p0', `h3-collect:${first.id}`), /named physical anchor/);
    r.move('p0', first.nodeRole);
    Web.action(r.rt, 'p0', `h3-collect:${first.id}`);
    Web.action(r.rt, 'p0', `h3-collect:${first.id}`);
    assert.equal(r.rt.state.extensions.webHaunts.evidence.length, 1);
    assert.equal(r.rt.state.extensions.webHaunts.evidence[0].roomId, room.roomId);
    collectAll(r);
    assert.equal(r.rt.state.extensions.webHaunts.evidence.length, 3);
    assert.throws(() => Web.action(r.rt, 'p0', 'h3-collect:missing-piece'), /does not exist/);
  }
});

test('phase one cannot Web Reel or banish even with seal and evidence; both reporter transitions remain required', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r, null); collectAll(r);
  r.move('p0', 'spine'); r.move('p1', 'spine'); Web.action(r.rt, 'p0', 'h3-name-taken:p1');
  r.rt.state.effects.suppressionUntil = r.now + 10000;
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-web-reel:p1'), /hunter\/moult/);
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'), /authenticated moult/);
  Web.enterHunter(r.rt, toHunter, { sourcePhaseReady: true });
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'), /authenticated moult/);
  assert.throws(() => Web.enterMoult(r.rt, {}, {}), /registered/);
  Web.enterMoult(r.rt, toMoult, { sourcePhaseReady: true });
  Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'); assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('capture remains rescuable at captive node after monster moves', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r, false);
  Web.action(r.rt, 'p0', 'h3-web-reel:p1'); Web.action(r.rt, 'p0', 'h3-monster-move:spine');
  r.move('p0', 'spine'); assert.throws(() => Web.action(r.rt, 'p0', 'h3-tap-free:p1'), /actual node/);
  r.move('p0', 'mouth'); Web.action(r.rt, 'p0', 'h3-tap-free:p1');
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
});

test('different helpers can thaw separate targets at their actual nodes without a shared role', () => {
  const r = rig(layouts[0], 'H3-01.the-queen', ['p0','p1','p2','p3']); sealQueen(r);
  r.move('p0', 'mouth'); r.move('p1', 'mouth'); r.move('p2', 'hall'); r.move('p3', 'hall');
  const o = r.rt.state.extensions.webHaunts; o.participants.p1.status = 'FROZEN'; o.participants.p3.status = 'FROZEN';
  Web.action(r.rt, 'p0', 'h3-thaw-begin:p1'); Web.action(r.rt, 'p2', 'h3-thaw-begin:p3');
  assert.equal(r.rt.state.objective.roles['thaw-touch:p0'], 'mouth'); assert.equal(r.rt.state.objective.roles['thaw-touch:p2'], 'hall');
  r.rt.begin('p0', 'thaw-touch:p0', { seq: 2, holdId: 'a' }); r.rt.begin('p2', 'thaw-touch:p2', { seq: 3, holdId: 'b' });
  assert.equal(Web.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0), true);
  assert.equal(Web.confirm(r.rt, 'p2', r.rt.state.objective.holds.p2), true);
  assert.equal(o.participants.p1.status, 'FREE'); assert.equal(o.participants.p3.status, 'FREE');
  assert.equal(r.rt.state.events.at(-1).durationMs, null);
});

test('actor frozen by the same tick cannot perform an action or confirm a thaw', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r);
  Web.action(r.rt, 'p0', 'h3-monster-move:spine'); r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1'); r.advance(2000);
  assert.throws(() => Web.action(r.rt, 'p1', 'h3-web-reel:p0'), /must be free/);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p0.status, 'FREE');
  const q = rig(layouts[0], 'H3-01.the-queen', ['p0','p1','p2']); sealQueen(q);
  q.move('p1', 'mouth'); q.move('p2', 'mouth');
  q.rt.state.extensions.webHaunts.participants.p2.status = 'FROZEN';
  Web.action(q.rt, 'p1', 'h3-thaw-begin:p2');
  q.rt.begin('p1', 'thaw-touch:p1', { seq: 2, holdId: 'pending-thaw' });
  Web.action(q.rt, 'p0', 'h3-freeze-beam:p1'); q.advance(2000);
  assert.equal(Web.confirm(q.rt, 'p1', q.rt.state.objective.holds.p1), false);
  assert.equal(q.rt.state.extensions.webHaunts.participants.p2.status, 'FROZEN');
});

test('wrong spoken name incurs DRAFT tier, free-only mirror predicate permits captive but never a captive caller', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r); collectAll(r);
  r.move('p0', 'spine'); Web.action(r.rt, 'p0', 'h3-name-taken:p1');
  const o = r.rt.state.extensions.webHaunts; o.participants.p1.status = 'WEB_REELED';
  r.rt.state.effects.suppressionUntil = r.now + 10000;
  Web.action(r.rt, 'p0', 'h3-speak-true-name:wrong');
  assert.equal(o.beastTier, 1); assert.equal(r.rt.state.events.at(-1).type, 'h3-true-name-incorrect');
  assert.throws(() => Web.action(r.rt, 'p1', 'h3-speak-true-name:Asterion'), /must be free/);
  Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'); assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H3-01 unpaid single holder cannot seal the vent', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); r.move('p0', 'mouth');
  const input = {seq:1,holdId:'no-ward'}; r.rt.begin('p0','vent-seal',input);
  for (let i=0;i<5;i++){r.advance(1000);r.rt.renew('p0',input);}
  assert.equal(Web.confirm(r.rt,'p0',r.rt.state.objective.holds.p0),false);
  assert.equal(r.rt.state.extensions.webHaunts.ventSealCompleted,false);
});

test('H3-01 paid two-holder seal requires continuity and disconnect revokes receipt', () => {
  const r=rig(layouts[0],'H3-01.the-queen'); const water=armQueen(r);
  const vent={seq:1,holdId:'seal-one'},door={seq:1,holdId:'door-one'};
  r.rt.begin('p0','vent-seal',vent);r.rt.begin('p1','queen-door',door);
  assert.equal(r.rt.state.extensions.webHaunts.ventSealAttempt,null);
  for(let i=0;i<5;i++){r.advance(1000);r.rt.renew('p0',vent);r.rt.renew('p1',door);}
  assert.equal(Web.confirm(r.rt,'p0',{...vent,actor:'p0',role:'vent-seal'}),true);
  assert.equal(water.uses,1);assert.equal(r.rt.state.players.p0.sanity,90);
  assert.equal(r.rt.state.extensions.webHaunts.ventSealCompleted,true);
  assert.deepEqual(r.rt.state.objective.holds,{});
  const interrupted=rig(layouts[0],'H3-01.the-queen');armQueen(interrupted);
  interrupted.rt.begin('p0','vent-seal',vent);interrupted.rt.begin('p1','queen-door',door);
  interrupted.rt.disconnect('p1');interrupted.rt.join('p1');
  assert.equal(require('./queen-vent-runtime.cjs').snapshot(interrupted.rt,'p0').active,false);
  assert.equal(interrupted.rt.state.extensions.webHaunts.ventSealCompleted,false);
  assert.throws(()=>interrupted.rt.begin('p1','queen-door',{seq:1,holdId:'stale-seq'}),/Stale input/);
});

test('wrong Taken raises beast tier; correct fixture identity and active suppression gate final name', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r);
  collectAll(r);
  r.move('p0', 'spine');
  Web.action(r.rt, 'p0', 'h3-name-taken:p0');
  assert.equal(r.rt.state.extensions.webHaunts.beastTier, 1);
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'), /Correctly name/);
  Web.action(r.rt, 'p0', 'h3-name-taken:p1');
  r.rt.state.effects.suppressionUntil = 10000;
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'), /Every living free participant/);
  r.move('p1', 'spine');
  r.rt.state.effects.suppressionUntil = 0;
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion'), /suppression/);
  r.rt.state.effects.suppressionUntil = 10000;
  Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
  assert.equal(r.rt.state.extensions.webHaunts.status, 'BANISHED');
  assert.equal(r.rt.state.events.find(e => e.type === 'h3-moult-banished').simulated, true);
});

test('captured target is not freed by suppression; a different teammate must tap at the monster node', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r);
  Web.action(r.rt, 'p0', 'h3-web-reel:p1');
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'WEB_REELED');
  assert.equal(r.rt.state.players.p1.nodeRole, 'mouth');
  r.rt.state.effects.suppressionUntil = 5000;
  Web.tick(r.rt, 1000);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'WEB_REELED');
  assert.throws(() => Web.action(r.rt, 'p1', 'h3-tap-free:p1'), /must be free/);
  r.move('p0', 'mouth');
  Web.action(r.rt, 'p0', 'h3-tap-free:p1');
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
});

test('freeze beam needs line of sight and stillness for the source phase lock; break cancels and thaw has no invented timer', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r);
  Web.action(r.rt, 'p0', 'h3-monster-move:spine');
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-freeze-beam:p1'), /line of sight/);
  r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1');
  assert.equal(r.rt.state.extensions.webHaunts.freezeAttempt.durationMs, 2000);
  r.advance(1000); Web.tick(r.rt, r.now);
  r.move('p1', 'corner-a'); Web.tick(r.rt, r.now);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
  r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1');
  r.advance(1999); Web.tick(r.rt, r.now);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
  r.advance(1); Web.tick(r.rt, r.now);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FROZEN');
  r.move('p0', 'spine');
  Web.action(r.rt, 'p0', 'h3-thaw-begin:p1');
  const hold = { seq: 2, holdId: 'thaw-tap' };
  r.rt.begin('p0', 'thaw-touch:p0', hold);
  const live = r.rt.state.objective.holds.p0;
  assert.equal(Web.confirm(r.rt, 'p0', live), true);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
  assert.equal(r.rt.state.events.at(-1).durationStatus, 'SOURCE_DRAFT_UNSET');
});

test('pre-moult H3 freeze lock keeps its separate three-second source parameter', () => {
  const r = rig(layouts[0], 'H3-01.the-queen'); sealQueen(r, false);
  Web.action(r.rt, 'p0', 'h3-monster-move:spine');
  r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1');
  assert.equal(r.rt.state.extensions.webHaunts.freezeAttempt.durationMs, 3000);
  r.advance(2999); Web.tick(r.rt, r.now);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FREE');
  r.advance(1); Web.tick(r.rt, r.now);
  assert.equal(r.rt.state.extensions.webHaunts.participants.p1.status, 'FROZEN');
});

test('solo No Traitor is an explicit pre-start branch with no Hidden Traitor nomination', () => {
  const r = rig(layouts[0], 'H3-03.the-moult.solo-no-traitor', ['p1']);
  const o = r.rt.state.extensions.webHaunts;
  assert.equal(o.branch, 'SOLO_NO_TRAITOR');
  assert.equal(o.directorId, 'director-fixture');
  assert.equal(r.rt.state.events.some(e => e.type === 'h3-solo-no-traitor-declared'), true);
  collectAll(r, 'p1');
  assert.throws(() => Web.action(r.rt, 'p1', 'h3-name-taken:p1'), /no Hidden Traitor vote/);
  r.move('p1', 'spine'); r.rt.state.effects.suppressionUntil = 1000;
  Web.action(r.rt, 'p1', 'h3-speak-true-name:Asterion');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
  assert.equal(r.rt.state.events.find(e => e.type === 'h3-moult-banished').actor, 'director-fixture');

  assert.equal(Web.owns('H3-03.the-moult.solo-no-traitor'), true);
  assert.throws(() => rig(layouts[0], 'H3-03.the-moult.solo-no-traitor', ['p0']), /Taken candidate is not a participant/i);
});

test('multiplayer moult cannot bypass an authenticated queen seal and phase transition', () => {
  assert.throws(() => rig(layouts[0], 'H3-03.the-moult'), /start the queen route first/);
});

test('vent cannot be boarded by hand and the profile never claims a completed full haunt', () => {
  const r = rig(layouts[0], 'H3-01.the-queen');
  assert.throws(() => Web.action(r.rt, 'p0', 'h3-board-vent'), /cannot be boarded by hand/);
  assert.equal(Web.data.claim.includes('full-haunt claim'), true);
  assert.equal(r.rt.state.lifecycle, 'RUNNING');
});

test('the same named-role action trace is deterministic across two physical layouts', () => {
  function trace(room) {
    const r = rig(room, 'H3-01.the-queen'); sealQueen(r);
    collectAll(r);
    r.move('p0', 'spine'); r.move('p1', 'spine');
    Web.action(r.rt, 'p0', 'h3-name-taken:p0');
    Web.action(r.rt, 'p0', 'h3-name-taken:p1');
    r.rt.state.effects.suppressionUntil = 20000;
    Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion');
    const o = r.rt.state.extensions.webHaunts;
    return { status: o.status, tier: o.beastTier, evidenceKeys: o.evidence.map(x => x.evidenceKey), phases: r.rt.state.events.filter(e => e.type.startsWith('h3-')).map(e => e.type) };
  }
  assert.deepEqual(trace(layouts[0]), trace(layouts[1]));
});

test('direct Web thaw requires a current nonfuture native lease at commit',()=>{
 for(const room of layouts)for(const at of [1499,1500]){
  const r=rig(room,'H3-01.the-queen'),rt=r.rt,w=rt.state.extensions.webHaunts;w.participants.p1.status='FROZEN';
  Web.action(rt,'p0','h3-thaw-begin:p1');rt.begin('p0','thaw-touch:p0',{seq:1,holdId:'lease'});const h=rt.state.objective.holds.p0;r.setNow(at);
  assert.equal(Web.confirm(rt,'p0',h),at===1499);assert.equal(w.participants.p1.status,at===1499?'FREE':'FROZEN');
  assert.equal(rt.state.events.filter(e=>e.type==='h3-frozen-teammate-thawed').length,at===1499?1:0);
 }
});

test('thaw rejects backward clock, future lease and changed hold on final clock sample',()=>{
 for(const change of ['backward','future-lease','replacement']){
  const r=rig(layouts[0],'H3-01.the-queen'),rt=r.rt,w=rt.state.extensions.webHaunts;w.participants.p1.status='FROZEN';Web.action(rt,'p0','h3-thaw-begin:p1');rt.begin('p0','thaw-touch:p0',{seq:1,holdId:'lease'});const h=rt.state.objective.holds.p0;
  if(change==='future-lease')h.lastAt=1001;let calls=0;rt.now=()=>{calls++;if(change==='replacement'&&calls===2)rt.state.objective.holds.p0={...h,holdId:'new'};return change==='backward'&&calls===2?999:1000;};
  assert.equal(Web.confirm(rt,'p0',h),false);assert.equal(w.participants.p1.status,'FROZEN');assert.equal(rt.state.events.filter(e=>e.type==='h3-frozen-teammate-thawed').length,0);
 }
});
