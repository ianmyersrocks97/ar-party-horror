'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSceneServer}=require('../../server.cjs'),C=require('./catalog.cjs');

test('full roster API separates source entries from executable item and profession definitions',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-roster-http-'));
  const server=createSceneServer({port:0,sandboxDataRoot:root});
  t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
  const address=await server.whenReady,base=`http://127.0.0.1:${address.port}/sandbox/content/api`;
  const response=await fetch(base+'/roster');assert.equal(response.status,200);
  const roster=await response.json();
  assert.deepEqual(roster.items.filter(x=>x.playable).map(x=>x.id).sort(),C.itemTypes.map(x=>x.id).sort());
  assert.deepEqual(roster.professions.filter(x=>x.playable).map(x=>x.id).sort(),C.professions.map(x=>x.id).sort());
  assert.equal(roster.summary.playableItemTypes,266);assert.equal(roster.summary.playableProfessions,103);
  const grandfather=roster.professions.find(x=>x.id==='profession-8');
  assert.deepEqual(grandfather.runtimeCoverage.availableTiers,[1,2,3]);
  assert.equal(grandfather.runtimeCoverage.independentlyAccepted,false);
  const rosary=roster.items.find(x=>x.id==='D04');
  assert.equal(rosary.runtimeCoverage.scope,'DEV_FINALE');
  assert.ok(rosary.runtimeCoverage.blockedClauses.length);
  assert.match(rosary.gaps.join(' '),/rosary/i);
  for(const id of ['D43','D49','D59','D60','D64','D80','D144','D148']){
    const item=roster.items.find(x=>x.id===id);assert.ok(item,id);assert.equal(item.playable,false);
    assert.match(item.designStatus,/DROPPED/i);assert.equal(item.runtime,null);
  }
  assert.equal(roster.professions.find(x=>x.id==='profession-61').playable,false,'CEO has incomplete passive rules');
  assert.equal((await fetch(base+'/roster',{method:'POST',body:'{}'})).status,405);
  const run=await (await fetch(base+'/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roomId:'minotaur-room-a'})})).json();
  const rt=server.contentManager.runs.get(run.id).runtime;rt.join('a');
  assert.throws(()=>rt.choose('a','profession-61'),/Invalid class selection/);
  assert.equal(Object.values(rt.state.items).some(x=>x.typeId==='D43'),false);
});
