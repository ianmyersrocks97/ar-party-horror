'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./catalog.cjs');
const Warning = require('./profession-warning.cjs');
const { layouts } = require('../contract.cjs');

function rig(room, { actor = {}, monsters = { m1: { id: 'm1', nodeRole: 'hall' } }, lifecycle = 'RUNNING' } = {}) {
  const state = {
    lifecycle,
    roomId: room.roomId,
    players: {
      a: { id: 'a', connected: true, health: 100, classId: 'profession-5', professionTier: 3, nodeRole: 'hall', ...actor }
    },
    monsters
  };
  const rt = { state, room };
  return { rt, state };
}

for (const room of layouts) {
  test(`source-bound tattoo warning follows only the allowed one-edge graph in ${room.roomId}`, () => {
    const { rt, state } = rig(room, { monsters: { m1: { id: 'm1', nodeRole: 'hall' } } });
    const before = structuredClone(state);
    assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: true }, 'same node counts as within one node');
    assert.deepEqual(state, before, 'query does not mutate runtime state');

    state.monsters.m1.nodeRole = 'hall-fork';
    assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: true }, 'one allowed graph edge warns');

    state.monsters.m1.nodeRole = 'corner-b';
    assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: false }, 'two edges away does not warn');

    state.players.a.nodeRole = 'corner-a';
    assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: true }, 'warning tracks actor movement without cached state');
  });
}

test('foreign-room monsters are ignored and never treated as nodes in the actor room', () => {
  const { rt } = rig(layouts[0], { monsters: { foreign: { id: 'foreign', roomId: 'another-room', nodeRole: 'not-a-role' } } });
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: false });
});

test('missing or malformed actor/monster positions and malformed graph fail closed', () => {
  const { rt } = rig(layouts[0]);
  rt.state.players.a.nodeRole = undefined;
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  rt.state.players.a.nodeRole = 'unmapped';
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  rt.state.players.a.nodeRole = 'hall';
  rt.state.monsters.m1.nodeRole = undefined;
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  rt.state.monsters.m1.nodeRole = 'unmapped';
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  rt.state.monsters.m1.nodeRole = 'hall';
  rt.room = { ...rt.room, graph: { edges: [['hall', 'unknown']] } };
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  rt.room = { ...layouts[0], graph: { edges: [] } };
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
});

test('only connected living profession-5 tier-3 actors receive the warning query', () => {
  const { rt } = rig(layouts[0]);
  for (const actor of [
    { classId: 'profession-5', professionTier: 1 },
    { classId: 'profession-5', professionTier: 2 },
    { classId: 'profession-6', professionTier: 3 },
    { connected: false },
    { health: 0 }
  ]) {
    Object.assign(rt.state.players.a, actor);
    assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  }
  assert.deepEqual(Warning.snapshot(rt, 'missing'), { available: false, warning: false });
});

test('terminal, foreign actor-room, and unavailable monster collections fail closed without mutation', () => {
  const { rt, state } = rig(layouts[0]);
  state.lifecycle = 'STOPPED';
  let before = structuredClone(state);
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  assert.deepEqual(state, before);
  state.lifecycle = 'RUNNING';
  state.players.a.roomId = 'other-room';
  before = structuredClone(state);
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  assert.deepEqual(state, before);
  delete state.players.a.roomId;
  state.monsters = null;
  before = structuredClone(state);
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: false, warning: false });
  assert.deepEqual(state, before);
});

test('source provenance and helper result reveal no monster identity or node', () => {
  const { rt } = rig(layouts[0]);
  assert.deepEqual(Warning.snapshot(rt, 'a'), { available: true, warning: true });
  assert.deepEqual(Warning.SOURCE, {
    file: 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',
    line: 351,
    rowSha256: '07CF80974FB76317EC6AFBA09855A794CD1B575A783636587B97CEE0F5ED850B',
    text: '| T3 | Thick Skin | The first 30 damage you take in a haunt is absorbed by your ink, and your tattoos glow when the monster is within one node (warning). |'
  });
  const result = Warning.snapshot(rt, 'a');
  assert.deepEqual(Object.keys(result).sort(), ['available', 'warning']);
  assert.equal(JSON.stringify(result).includes('m1'), false);
  assert.equal(JSON.stringify(result).includes('hall'), false);
  assert.deepEqual(Warning.snapshot(rt, 'b'), { available: false, warning: false });
});

test('unapproved graph shortcuts or missing edges fail closed for both layouts',()=>{
 for(const base of layouts){
  const a=rig(structuredClone(base),{monsters:{m:{id:'m',nodeRole:'mouth'}}});assert.deepEqual(Warning.snapshot(a.rt,'a'),{available:true,warning:false});a.rt.room.graph.edges.push(['hall','mouth']);assert.deepEqual(Warning.snapshot(a.rt,'a'),{available:false,warning:false});
  const b=rig(structuredClone(base));b.rt.room.graph.edges.pop();assert.deepEqual(Warning.snapshot(b.rt,'a'),{available:false,warning:false});
 }
});

test('conflicting explicit physical-room identities fail closed without leaking proximity',()=>{
 for(const base of layouts){
  for(const pair of [{roomId:base.roomId,physicalRoomId:'elsewhere'},{roomId:'elsewhere',physicalRoomId:base.roomId}]){
   const r=rig(structuredClone(base),{monsters:{m:{id:'m',nodeRole:'hall',...pair}}});assert.deepEqual(Warning.snapshot(r.rt,'a'),{available:false,warning:false});
  }
  const remote=rig(structuredClone(base),{monsters:{m:{id:'m',nodeRole:'unknown',roomId:'elsewhere',physicalRoomId:'elsewhere'}}});assert.deepEqual(Warning.snapshot(remote.rt,'a'),{available:true,warning:false});
  const local=rig(structuredClone(base),{monsters:{m:{id:'m',nodeRole:'hall',roomId:base.roomId,physicalRoomId:base.roomId}}});assert.deepEqual(Warning.snapshot(local.rt,'a'),{available:true,warning:true});
 }
});
