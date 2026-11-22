'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./catalog.cjs'),S=require('./storage.cjs');
const {ContentRuntime}=require('./runtime.cjs'),{layouts}=require('../contract.cjs');

function move(rt,actor,destination){
  const queue=[[rt.state.players[actor].nodeRole,[]]],seen=new Set();
  while(queue.length){
    const [at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);
    if(at===destination){for(const node of steps)rt.move(actor,node);return;}
    for(const [a,b] of rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(C.roles.includes(next)&&!seen.has(next))queue.push([next,[...steps,next]]);}
  }
  throw Error('No allowed path to '+destination);
}

for(const scenario of C.scenarios)test(`${scenario.title}: every selectable class can use support items, retain state on reconnect, and stop safely`,()=>{
  for(const room of layouts)for(const profession of C.professions){
    let serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>1000,id:()=>`matrix-${++serial}`});
    for(const id of ['actor','friend','third','fourth'].slice(0,Math.max(3,scenario.minPlayers||0)))rt.join(id);
    rt.choose('actor',profession.id);rt.start('actor',scenario.id);
    const itemId='r2-d255-01';move(rt,'actor',rt.state.items[itemId].nodeRole);move(rt,'friend',rt.state.players.actor.nodeRole);
    rt.acquire('actor',itemId);rt.damage('friend','health',50);rt.damage('friend','sanity',50);
    const before={health:rt.state.players.friend.health,sanity:rt.state.players.friend.sanity};
    rt.use('actor',itemId,'player:friend');
    const boostedHealth=['profession-7','profession-10','profession-46','profession-52','profession-62'].includes(profession.id)?10:0;
    const boostedSanity=['profession-10','profession-47','profession-52'].includes(profession.id)?10:0;
    assert.equal(rt.state.players.friend.health,before.health+20+boostedHealth,`${profession.name}: Health`);
    assert.equal(rt.state.players.friend.sanity,before.sanity+10+boostedSanity,`${profession.name}: Sanity`);
    const held=JSON.stringify(rt.state.players.actor.inventory),uses=rt.state.items[itemId].uses;
    rt.disconnect('actor');rt.join('actor');
    assert.equal(JSON.stringify(rt.state.players.actor.inventory),held);assert.equal(rt.state.items[itemId].uses,uses);
    assert.equal(rt.state.lifecycle,'RUNNING');rt.stop('actor');
    assert.equal(rt.state.lifecycle,'STOPPED');assert.deepEqual(rt.state.players.actor.effects,{});
    assert.throws(()=>rt.use('actor',itemId,'player:friend'),/not running/);
  }
});
