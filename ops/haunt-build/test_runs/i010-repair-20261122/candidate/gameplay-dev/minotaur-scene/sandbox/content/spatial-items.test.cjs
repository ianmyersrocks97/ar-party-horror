'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const C = require('./catalog.cjs');
const Spatial = require('./spatial-items.cjs');
const World = require('./world-runtime.cjs');
const WorldEffects = require('./world-effects.cjs');
const { layouts } = require('../contract.cjs');

const root = path.resolve(__dirname, '../../../..');
const masters = {
  'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md': 'ad0e29d731ca8b7eadb8a050351fac6bfb5cf0ad81a107a8741e22d8085de779',
  'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md': '57b6e81f25e720a9e7d17fe9c9fca53da9d2324a989ae861e4236188fec7184b'
};
const rows = { D113:170,D123:180,D126:183,D127:184,D131:188,D136:193,D152:209,D153:210,D159:216,D168:225,D170:227,D208:67,D212:80 };
function rig(room = layouts[0]) {
  let time = 1000;
  const state = {
    id: 'spatial-run', generation: 2, scenarioId: 'H6-02.light-ritual', lifecycle: 'RUNNING',
    roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    extensions: { campaign: { runId: 'spatial-haunt', phaseId: 'spatial-haunt:phase-1' } },
    players: {
      a: { id: 'a', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: ['notebook','heli','ticker'] },
      b: { id: 'b', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: [] },
      c: { id: 'c', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: [] }
    },
    items: {
      notebook: { id: 'notebook', typeId: 'D136', owner: 'a', uses: 1, spent: false, readyAt: 0 },
      heli: { id: 'heli', typeId: 'D153', owner: 'a', uses: 2, spent: false, readyAt: 0 },
      ticker: { id: 'ticker', typeId: 'D170', owner: 'a', uses: 2, spent: false, readyAt: 0 }
    },
    events: [], monsters: {}
  };
  const rt = { state, room, now: () => time, event(type, actor, data = {}) { state.events.push({ at: time, type, actor, ...data }); } };
  World.setup(rt);
  Spatial.setup(rt);
  return { rt, state, now: () => time, setTime(value) { time = value; }, advance(ms) { time += ms; } };
}
function row(id) { return Spatial.definition(id); }
function addCopy(state, id, typeId, owner='a') {
  state.items[id] = { id, typeId, owner, uses: row(typeId).uses, spent: false, readyAt: 0 };
  state.players[owner].inventory.push(id);
}

test('all thirteen source rows retain exact bytes, locators, hashes, and DRAFT/guess status', () => {
  for (const [relative, expected] of Object.entries(masters)) {
    const bytes = fs.readFileSync(path.join(root, relative));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), expected, relative);
  }
  for (const [id, line] of Object.entries(rows)) {
    const item = row(id), file = item.source.file;
    const text = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)[line - 1];
    assert.equal(crypto.createHash('sha256').update(text).digest('hex'), item.source.rowSha256, id);
    assert.equal(item.source.line, line, id);
  }
  assert.equal(row('D170').sourceStatus, 'GENUINE_GUESS');
  assert.match(row('D208').sourceStatus, /NOT user-locked/);
  assert.match(row('D212').sourceStatus, /NOT user-locked/);
});

test('D136 reveals the authoritative next node, charges once, and stays stale-safe without a display timer', () => {
  const { rt, state } = rig();
  const plan = Spatial.prepare(rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  assert.deepEqual(Object.keys(plan).sort(), ['actorId','itemId','sourceId','target']);
  assert.equal(Spatial.apply(rt, plan).sourceId, 'D136');
  assert.equal(state.players.a.sanity, 85);
  assert.equal(state.items.notebook.uses, 0);
  assert.equal(state.items.notebook.readyAt, 1000, 'source has no cooldown');
  assert.deepEqual(Spatial.snapshot(rt, 'a').lastResult, {
    sourceId: 'D136', kind: 'certain_next_node_once_per_haunt', monsterId: 'dev-haunt',
    nodeRole: 'mouth', nextNode: 'spine', at: 1000, hauntId: 'spatial-haunt', phaseId: 'spatial-haunt:phase-1'
  });
  assert.equal(Spatial.snapshot(rt, 'b').lastResult, null, 'answer stays requester-private');
  assert.equal(Spatial.snapshot(rt, 'a').lastResult.expiresAt, undefined, 'no source duration is invented');
  assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' }), /exhausted|already used/i);

  addCopy(state, 'notebook-copy', 'D136');
  assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: 'notebook-copy', target: 'monster:dev-haunt' }), /already used/i);
  state.monsters['dev-haunt'].nextNode = 'corner-a';
  assert.equal(Spatial.snapshot(rt, 'a').lastResult, null, 'next-node change removes the certain prediction');
});

test('supported exact-node reads work in both canonical physical-room layouts', () => {
  for (const room of layouts) {
    const { rt, state } = rig(room);
    Spatial.use(rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
    assert.equal(state.players.a.sanity, 85, room.roomId);
    assert.equal(Spatial.snapshot(rt, 'a').lastResult.nextNode, 'spine', room.roomId);
  }
});

test('D136 stale node, cost, stock, phase, room, generation, and forged plans reject before charge', () => {
  const fresh = rig();
  const plan = Spatial.prepare(fresh.rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  fresh.state.monsters['dev-haunt'].nextNode = 'corner-a';
  const before = { sanity: fresh.state.players.a.sanity, uses: fresh.state.items.notebook.uses };
  assert.throws(() => Spatial.apply(fresh.rt, plan), /stale|valid authoritative next node/i);
  assert.equal(fresh.state.players.a.sanity, before.sanity);
  assert.equal(fresh.state.items.notebook.uses, before.uses);

  const forged = rig();
  const genuine = Spatial.prepare(forged.rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  assert.throws(() => Spatial.apply(forged.rt, Object.freeze({ ...genuine })), /invalid.*plan/i);
  assert.equal(forged.state.players.a.sanity, 100);
  assert.equal(Spatial.apply(forged.rt, genuine).sourceId, 'D136', 'a forged clone cannot consume the opaque plan');
  assert.throws(() => Spatial.apply(forged.rt, genuine), /reused|invalid/i, 'a committed plan cannot be replayed');

  const phase = rig(), phasePlan = Spatial.prepare(phase.rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  phase.state.extensions.campaign.phaseId = 'spatial-haunt:phase-2';
  assert.throws(() => Spatial.apply(phase.rt, phasePlan), /stale|invalid/i);
  assert.equal(phase.state.players.a.sanity, 100);

  const generation = rig(), generationPlan = Spatial.prepare(generation.rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  generation.state.generation++;
  assert.throws(() => Spatial.apply(generation.rt, generationPlan), /stale|invalid/i);
  assert.equal(generation.state.items.notebook.uses, 1);
});

test('D153 reads current node live during 8 seconds; cooldown, expiry boundary, and private scope hold', () => {
  const { rt, state, setTime } = rig();
  Spatial.use(rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  assert.equal(state.players.a.sanity, 90);
  assert.equal(state.items.heli.uses, 1);
  assert.equal(state.items.heli.readyAt, 16000);
  assert.equal(Spatial.snapshot(rt, 'a').lastResult.nodeRole, 'mouth');
  assert.equal(Spatial.snapshot(rt, 'b').lastResult, null);
  state.monsters['dev-haunt'].nodeRole = 'corner-a';
  assert.equal(Spatial.snapshot(rt, 'a').lastResult.nodeRole, 'corner-a', 'position is read live, not frozen at use time');
  setTime(9000);
  assert.equal(Spatial.snapshot(rt, 'a').lastResult, null, 'now == use + 8s expires');
  assert.equal(Spatial.tick(rt), 1);
  assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' }), /cooling down/i);
});

test('D170 follows the same monster current target for the original 10-second party window', () => {
  const { rt, state, setTime } = rig();
  assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: 'ticker', target: 'b' }), /current hunted player/i);
  assert.equal(state.items.ticker.uses, 2);
  assert.equal(state.players.a.sanity, 100);
  assert.equal(World.stimulus(rt, 'a', 'monster-target', { targetId: 'b' }).allowed, true);
  const stalePlan = Spatial.prepare(rt, { actorId: 'a', itemId: 'ticker', target: 'current-hunt' });
  World.stimulus(rt, 'a', 'monster-target', { targetId: 'c' });
  assert.throws(() => Spatial.apply(rt, stalePlan), /stale|authority|invalid/i, 'pre-charge target assignment changes reject');
  assert.equal(state.players.a.sanity, 100);
  assert.equal(state.items.ticker.uses, 2);
  World.stimulus(rt, 'a', 'monster-target', { targetId: 'b' });
  Spatial.use(rt, { actorId: 'a', itemId: 'ticker', target: 'current-hunt' });
  assert.equal(state.players.a.sanity, 90);
  assert.equal(state.items.ticker.uses, 1);
  assert.equal(Spatial.snapshot(rt, 'a').partyResult.targetId, 'b');
  assert.equal(Spatial.snapshot(rt, 'c').partyResult.targetId, 'b');
  state.events = state.events.filter(event => event.type !== 'dev-monster-targeted');
  assert.equal(Spatial.snapshot(rt, 'c').partyResult.targetId, 'b', 'bounded event-log rollover does not erase the live server-owned target');
  assert.equal(Spatial.snapshot(rt, 'missing').partyResult, null);
  const useEvent = state.events.filter(event => event.type === 'spatial-item-used').at(-1);
  assert.equal(Object.hasOwn(useEvent, 'targetId'), false, 'answer is absent from the global use event');

  setTime(9999);
  assert.equal(Spatial.snapshot(rt, 'c').partyResult.targetId, 'b');
  World.stimulus(rt, 'a', 'monster-target', { targetId: 'c' });
  assert.equal(Spatial.snapshot(rt, 'b').partyResult.targetId, 'c', 'target switch updates the live reveal without refreshing expiry');
  state.players.c.connected = false;
  assert.equal(Spatial.snapshot(rt, 'b').partyResult, null, 'invalid current target hides the answer but preserves the window');
  state.players.c.connected = true;
  state.monsters['dev-haunt'].targetId = null;
  assert.equal(Spatial.snapshot(rt, 'b').partyResult, null, 'an unset target hides the answer without ending the window');
  World.stimulus(rt, 'a', 'monster-target', { targetId: 'b' });
  assert.equal(Spatial.snapshot(rt, 'c').partyResult.targetId, 'b', 'a valid reassignment reappears during the original window');
  assert.equal(Spatial.tick(rt), 0, 'missing-target periods do not erase the active timed effect');
  setTime(11000);
  assert.equal(Spatial.snapshot(rt, 'c').partyResult, null, 'now == use + 10s expires inclusively');
  assert.equal(Spatial.tick(rt), 1);

  const newUse = rig();
  World.stimulus(newUse.rt, 'a', 'monster-target', { targetId: 'b' });
  Spatial.use(newUse.rt, { actorId: 'a', itemId: 'ticker', target: 'current-hunt' });
  newUse.state.players.b.connected = false;
  assert.equal(Spatial.snapshot(newUse.rt, 'a').partyResult, null, 'invalid/disconnected target is not revealed');
});

test('plan replay, runtime replacement, clock rollback, STOP, and checkpoint restore fail safely', () => {
  const { rt, state, setTime } = rig();
  const plan = Spatial.prepare(rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  setTime(999);
  assert.throws(() => Spatial.apply(rt, plan), /clock|runtime|stale/i);
  assert.equal(state.items.heli.uses, 2);

  const saved = rig();
  Spatial.use(saved.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  const checkpoint = JSON.parse(JSON.stringify(saved.state.spatialItemsI007));
  const restored = rig(structuredClone(saved.rt.room));
  restored.rt.state.spatialItemsI007 = checkpoint;
  restored.setTime(5000);
  assert.equal(Spatial.validateState(restored.rt), true);
  const expires = restored.state.spatialItemsI007.privateResults.a.expiresAt;
  assert.equal(Spatial.setup(restored.rt), true);
  assert.equal(restored.state.spatialItemsI007.privateResults.a.expiresAt, expires, 'restore never refreshes the timer');
  assert.equal(Spatial.snapshot(restored.rt, 'a').lastResult.expiresAt, 9000);
  restored.state.lifecycle = 'STOPPED';
  assert.equal(Spatial.snapshot(restored.rt, 'a').lastResult, null);
  assert.equal(Spatial.reset(restored.rt), true);
  assert.equal(restored.state.spatialItemsI007.privateResults.a, undefined);
});

test('state identity, duplicate plans, reset revocation, and current-time expiry remain bound', () => {
  const duplicate = rig();
  const first = Spatial.prepare(duplicate.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  const second = Spatial.prepare(duplicate.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  duplicate.setTime(2000);
  Spatial.apply(duplicate.rt, first);
  assert.equal(duplicate.state.items.heli.readyAt, 17000, 'duration/cooldown anchor to commit time');
  assert.equal(duplicate.state.spatialItemsI007.privateResults.a.expiresAt, 10000, 'effect duration anchors to commit time');
  assert.throws(() => Spatial.apply(duplicate.rt, second), /stale|cooling|invalid/i, 'duplicate prepared plans cannot spend twice');
  assert.equal(duplicate.state.items.heli.uses, 1);

  const revoked = rig();
  const plan = Spatial.prepare(revoked.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  Spatial.reset(revoked.rt);
  assert.throws(() => Spatial.apply(revoked.rt, plan), /stale|invalid/i, 'reset revokes outstanding plans');
  assert.equal(revoked.state.items.heli.uses, 2);

  const saved = rig();
  Spatial.use(saved.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  const checkpoint = JSON.parse(JSON.stringify(saved.state.spatialItemsI007));
  const otherScenario = rig();
  otherScenario.state.scenarioId = 'H9-01.name-and-wards';
  assert.equal(Spatial.validateState(otherScenario.rt, checkpoint), false, 'detached checkpoint cannot cross scenario identity');
  const otherState = rig();
  otherState.state.id = 'replacement-state';
  assert.equal(Spatial.validateState(otherState.rt, checkpoint), false, 'checkpoint is bound to concrete state identity');

  const overflow = rig();
  overflow.setTime(Number.MAX_SAFE_INTEGER);
  const overflowPlan = Spatial.prepare(overflow.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' });
  assert.throws(() => Spatial.apply(overflow.rt, overflowPlan), /safe clock range/i);
  assert.equal(overflow.state.players.a.sanity, 100);
  assert.equal(overflow.state.items.heli.uses, 2);
});

test('reset clears phase results but preserves D136 once-per-haunt usage, then new haunt clears the counter', () => {
  const { rt, state } = rig();
  Spatial.use(rt, { actorId: 'a', itemId: 'notebook', target: 'monster:dev-haunt' });
  state.extensions.campaign.phaseId = 'spatial-haunt:phase-2';
  assert.equal(Spatial.reset(rt), true);
  assert.equal(Spatial.snapshot(rt, 'a').lastResult, null);
  addCopy(state, 'copy', 'D136');
  assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: 'copy', target: 'monster:dev-haunt' }), /already used/i);
  state.extensions.campaign.runId = 'spatial-haunt-2';
  state.extensions.campaign.phaseId = 'spatial-haunt-2:phase-1';
  assert.equal(Spatial.reset(rt), true);
  assert.equal(Spatial.snapshot(rt, 'a').uses.D136.used, 0);
});

test('pending rows stay non-playable, and D208/D212 adapt to the existing door ward operation', () => {
  const { rt, state } = rig();
  for (const id of ['D113','D123','D126','D127','D131','D152','D159','D168']) {
    addCopy(state, `pending-${id}`, id);
    const before = { sanity: state.players.a.sanity, uses: state.items[`pending-${id}`].uses };
    assert.throws(() => Spatial.prepare(rt, { actorId: 'a', itemId: `pending-${id}`, target: 'self' }), /not source-complete|PENDING_DEPENDENCY/i, id);
    assert.equal(state.players.a.sanity, before.sanity);
    assert.equal(state.items[`pending-${id}`].uses, before.uses);
  }
  for (const [id, durationMs] of [['D208',30000],['D212',20000]]) {
    const definition = Spatial.wardDefinition(id);
    assert.equal(definition.operation, 'timed_door_ward');
    assert.equal(definition.durationMs, durationMs);
    assert.deepEqual(definition.blocks, ['monster-crossing']);
    assert.equal(definition.playerPassage, true);
    assert.deepEqual(row(id).wardAdapter.anchorIds, ['tribute-door']);
    assert.equal(row(id).wardAdapter.mappingSource, 'existing ward-items.cjs DOOR_ANCHORS');
    assert.equal(WorldEffects.validateWorldEffectDefinition(definition), true);
    assert.equal(Spatial.LIVE.has(id), false, 'adapter-only ward rows have no parallel use implementation');
  }
});

test('invalid actor, insufficient Sanity, and malformed detached state reject without charge', () => {
  const cost = rig();
  cost.state.players.a.sanity = 9;
  assert.throws(() => Spatial.prepare(cost.rt, { actorId: 'a', itemId: 'ticker', target: 'current-hunt' }), /cannot pay/i);
  assert.equal(cost.state.players.a.sanity, 9);
  assert.equal(cost.state.items.ticker.uses, 2);

  const disconnected = rig();
  disconnected.state.players.a.connected = false;
  assert.throws(() => Spatial.prepare(disconnected.rt, { actorId: 'a', itemId: 'heli', target: 'monster:dev-haunt' }), /connected and living/i);
  assert.equal(disconnected.state.items.heli.uses, 2);

  const invalid = rig();
  const beforeClock = invalid.now();
  assert.equal(Spatial.validateState(invalid.rt, { nonsense: true }), false);
  assert.equal(invalid.now(), beforeClock, 'detached checkpoint validation is read-only and does not sample or advance the clock');
  assert.equal(invalid.state.players.a.sanity, 100);
});

test('checkpoint validation rejects future and negative results without advancing operational clock', () => {
  for (const type of ['heli','ticker','notebook']) {
    const x=rig();if(type==='ticker')World.stimulus(x.rt,'a','monster-target',{targetId:'b'});
    Spatial.use(x.rt,{actorId:'a',itemId:type,target:type==='ticker'?'current-hunt':'monster:dev-haunt'});
    const data=JSON.parse(JSON.stringify(x.state.spatialItemsI007)), result=type==='ticker'?data.partyResult:data.privateResults.a;
    result.at=50000;if(result.expiresAt!==undefined)result.expiresAt=50000+(type==='heli'?8000:10000);
    assert.equal(Spatial.validateState(x.rt,data),false,type+' future');
    result.at=-1000;if(result.expiresAt!==undefined)result.expiresAt=-1000+(type==='heli'?8000:10000);
    assert.equal(Spatial.validateState(x.rt,data),false,type+' negative');
    x.setTime(12000);assert.equal(Spatial.validateState(x.rt,{bad:true}),false);x.setTime(2000);
    assert.ok(Spatial.snapshot(x.rt,'a').lastResult || Spatial.snapshot(x.rt,'a').partyResult,'validation does not advance clock');
  }
});

test('D136 result implies once usage; colon run identity stays valid across use and restore', () => {
  const x=rig();x.state.extensions.campaign.runId='run:with:colons';x.state.extensions.campaign.phaseId='phase:1';assert.equal(Spatial.reset(x.rt),true);
  Spatial.use(x.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});
  const saved=JSON.parse(JSON.stringify(x.state.spatialItemsI007));assert.equal(Spatial.validateState(x.rt,saved),true);assert.equal(Spatial.snapshot(x.rt,'a').uses.D136.used,1);
  const bad=structuredClone(saved);bad.oncePerHaunt={};assert.equal(Spatial.validateState(x.rt,bad),false);
  const cloneRig=rig(structuredClone(x.rt.room));cloneRig.state.extensions=structuredClone(x.state.extensions);cloneRig.state.spatialItemsI007=saved;cloneRig.setTime(2000);assert.equal(Spatial.setup(cloneRig.rt),true);assert.equal(Spatial.snapshot(cloneRig.rt,'a').uses.D136.used,1);
  x.state.extensions.campaign.phaseId='phase:2';assert.equal(Spatial.reset(x.rt),true);assert.equal(Spatial.snapshot(x.rt,'a').uses.D136.used,1);
});

test('unapproved room graph, frame and revision fail without charge and valid clone succeeds', () => {
  for (const change of [x=>x.rt.room.graph.edges.push(['hall','mouth']),x=>{x.rt.room.frameId='wrong';},x=>{x.state.roomRevision++;},x=>{x.rt.room.revision++;}]) {
    const x=rig(structuredClone(layouts[0]));change(x);assert.equal(Spatial.validateState(x.rt),false);assert.throws(()=>Spatial.use(x.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'}));assert.equal(x.state.players.a.sanity,100);assert.equal(x.state.items.heli.uses,2);
  }
  const ok=rig(structuredClone(layouts[1]));assert.equal(Spatial.validateState(ok.rt),true);assert.equal(Spatial.use(ok.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'}).sourceId,'D153');
});

test('all present actor room aliases must agree before spending and viewing', () => {
  for (const pair of [{roomId:'minotaur-room-a',physicalRoomId:'foreign'},{roomId:'foreign',physicalRoomId:'minotaur-room-a'},{roomId:'',physicalRoomId:'minotaur-room-a'}]) {
    const x=rig();Object.assign(x.state.players.a,pair);assert.throws(()=>Spatial.use(x.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'}),/outside/);assert.equal(x.state.players.a.sanity,100);assert.equal(x.state.items.heli.uses,2);assert.equal(Spatial.snapshot(x.rt,'a').lastResult,null);
  }
});

test('D136 origin and intent change invalidates result through trusted crossing cleanup', () => {
  const x=rig();Spatial.use(x.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});
  assert.equal(World.crossMonster(x.rt,'dev-haunt','spine','spine','hall-fork').crossed,true);
  assert.equal(Spatial.snapshot(x.rt,'a').lastResult,null);assert.equal(Spatial.tick(x.rt),0,'trusted crossing already cleared the result');
  assert.equal(World.crossMonster(x.rt,'dev-haunt','mouth','mouth','spine').crossed,true);
  assert.equal(Spatial.snapshot(x.rt,'a').lastResult,null,'cleaned answer cannot return after movement back');
});

test('event failure rolls back spatial transaction and advancing clocks remain supported', () => {
  const x=rig(), plan=Spatial.prepare(x.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});x.advance(7);const before=structuredClone(x.state);x.rt.event=()=>{throw Error('event failed');};assert.throws(()=>Spatial.apply(x.rt,plan),/event failed/);assert.deepEqual(x.state,before);
  x.rt.event=(type,actor,data)=>x.state.events.push({type,actor,...data});const success=Spatial.use(x.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});assert.equal(success.sourceId,'D153');assert.equal(x.state.spatialItemsI007.privateResults.a.expiresAt,9007);
});

test('scenario and phase reset preserves D136 once budget for the same authoritative haunt and checkpoint', () => {
  for (const room of layouts) {
    const x=rig(structuredClone(room));Spatial.use(x.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});
    addCopy(x.state,'second','D136');const stale=Spatial.prepare(x.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});
    x.state.scenarioId='H9-01.name-and-wards';x.state.extensions.campaign.phaseId='new-phase';
    assert.equal(Spatial.reset(x.rt),true);assert.equal(Spatial.snapshot(x.rt,'a').lastResult,null);assert.equal(Spatial.snapshot(x.rt,'a').uses.D136.used,1);
    assert.throws(()=>Spatial.apply(x.rt,stale),/stale|invalid/i);
    assert.throws(()=>Spatial.use(x.rt,{actorId:'a',itemId:'second',target:'monster:dev-haunt'}),/already used/i);
    assert.equal(x.state.players.a.sanity,85);assert.equal(x.state.items.second.uses,1);
    assert.equal(Spatial.reset(x.rt),true);const saved=JSON.parse(JSON.stringify(x.state.spatialItemsI007));assert.equal(Spatial.validateState(x.rt,saved),true);
    const restored=rig(structuredClone(room));restored.rt.state=structuredClone(x.state);restored.setTime(2000);assert.equal(Spatial.setup(restored.rt),true);assert.equal(Spatial.snapshot(restored.rt,'a').uses.D136.used,1);
    assert.throws(()=>Spatial.use(restored.rt,{actorId:'a',itemId:'second',target:'monster:dev-haunt'}),/already used/i);
  }
});

test('a new haunt, generation, session or physical room clears old once budget on reset', () => {
  for(const change of [x=>{x.state.extensions.campaign.runId='new-haunt';},x=>{x.state.generation++;},x=>{x.state.id='new-session';},x=>{const next=structuredClone(layouts[1]);x.rt.room=next;x.state.roomId=next.roomId;x.state.frameId=next.frameId;x.state.roomRevision=next.revision;}]){
    const x=rig(structuredClone(layouts[0]));Spatial.use(x.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});change(x);assert.equal(Spatial.reset(x.rt),true);assert.equal(Spatial.snapshot(x.rt,'a').uses.D136.used,0);
  }
});
