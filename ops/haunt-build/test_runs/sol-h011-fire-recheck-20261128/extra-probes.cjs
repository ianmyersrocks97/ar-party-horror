'use strict';
module.exports=({H,build,probe,rejects,assert,results})=>{
 const saveData=w=>[w.rt,w.state,w.room,w.target,...w.actors,...w.sources.flatMap(r=>[r.source,r.action,r.resourceAuthority])].map(o=>[o,Object.getOwnPropertyDescriptors(o)]);
 const restore=rows=>{for(const [o,desc] of rows){for(const k of Reflect.ownKeys(o))if(!Object.hasOwn(desc,k))delete o[k];Object.defineProperties(o,desc);}};
 const mutations={
  'actor-room':w=>{w.actors[0].room={...w.room};},
  'actor-physical-room':w=>{w.actors[0].physicalRoomId='elsewhere';},
  'actor-death':w=>{w.actors[0].alive=false;},
  'actor-instance':w=>{w.state.players={...w.state.players,p1:{...w.actors[0]}};},
  'source-id':w=>{w.sources[0].source.id='new-source';},
  'source-owner':w=>{w.sources[0].source.ownerActorId='p2';},
  'source-item':w=>{w.sources[0].source.itemId='D03';},
  'source-resource-object':w=>{w.sources[0].source.resourceAuthority={...w.sources[0].resourceAuthority};},
  'action-id':w=>{w.sources[0].action.id='other';},
  'action-actor':w=>{w.sources[0].action.actorId='p2';},
  'action-source':w=>{w.sources[0].action.sourceId='s2';},
  'action-target':w=>{w.sources[0].action.target={...w.target};},
  'action-room':w=>{w.sources[0].action.room={...w.room};},
  'action-phase':w=>{w.sources[0].action.phaseId='next';},
  'action-generation':w=>{w.sources[0].action.generation++;},
  'room-id':w=>{w.room.id='other';},
  'room-frame':w=>{w.room.frameId='other';},
  'room-revision':w=>{w.room.revision='other';},
  'room-layout':w=>{w.room.layoutId='pharaoh-chamber-layout-b';},
  'room-physical-id':w=>{w.room.physicalRoomId='other';},
  'room-instance':w=>{w.state.room={...w.room};},
  'target-instance':w=>{w.state.pharaoh={...w.target};},
  'target-active':w=>{w.target.active=false;},
  'target-room':w=>{w.target.room={...w.room};},
  'target-species':w=>{w.target.species='mummy';},
  'state-instance':w=>{w.rt.state={...w.state};},
  'state-phase':w=>{w.state.phaseId='next';},
  'state-run':w=>{w.state.runId='other';},
  'state-scenario':w=>{w.state.scenarioId='finale:H8-03';},
  'state-generation':w=>{w.state.generation++;},
  'state-STOP':w=>{w.state.lifecycle='STOPPED';},
  'resource-replacement-identical-fields':w=>{w.setResource(0,{});},
  'resource-authorized-false':w=>{w.revoke(0);},
  'resource-future-start':w=>{w.setResource(0,{startsAt:101});},
  'resource-exclusive-end':w=>{w.setResource(0,{expiresAt:100});},
  'resource-other-action':w=>{w.setResource(0,{actionId:'other'});},
  'resource-unfrozen':w=>{const a=w.sources[0].resourceAuthority;a.current={...a.current};},
  'resource-proxy':w=>{const a=w.sources[0].resourceAuthority;a.current=new Proxy(a.current,{get(){throw Error('proxy must not be read');}});},
  'resource-field-accessor':w=>{const a=w.sources[0].resourceAuthority;const r={...a.current};Object.defineProperty(r,'authorized',{get(){throw Error('getter must not be read');}});a.current=Object.freeze(r);},
  'resource-current-accessor':w=>{Object.defineProperty(w.sources[0].resourceAuthority,'current',{configurable:true,get(){throw Error('getter must not be read');}});},
  'action-active-accessor':w=>{Object.defineProperty(w.sources[0].action,'active',{configurable:true,get(){throw Error('getter must not be read');}});},
  'actor-placement-accessor':w=>{Object.defineProperty(w.actors[0],'room',{configurable:true,get(){throw Error('getter must not be read');}});},
  'clock-accessor':w=>{Object.defineProperty(w.rt,'now',{configurable:true,get(){throw Error('getter must not be read');}});},
  'players-proxy':w=>{w.state.players=new Proxy(w.state.players,{get(){throw Error('proxy must not be read');}});}
 };
 for(const [name,mutate] of Object.entries(mutations))probe('final-fence-'+name,'Final s3 provider callback invalidates earlier authority; explicit trigger, no receipt, clean changed-command retry',()=>{
  const w=build(),saved=saveData(w);let triggered=0;
  w.hook=(i,n)=>{if(i===2&&n===3){triggered++;mutate(w);}};
  const r=rejects(w);assert.equal(triggered,1);assert.deepEqual(w.calls.slice(0,3),[3,3,3]);
  assert.doesNotMatch(r.error||'',/getter must not be read|proxy must not be read/);
  restore(saved);w.hook=null;
  const receipt=w.producer.observe('clean-new-command');assert.equal(receipt.type,'PHARAOH_BURN_RECORDED');
  assert.equal(w.state.outcome,null);return {triggered,callsBeforeFence:[3,3,3],failure:r.error,retry:receipt.type};
 });
 probe('final-fence-reset','Reset in the final callback invalidates producer and clears mint context',()=>{
  const w=build();let triggered=false,captured;w.observerHook=c=>{captured=c;return w.tokens(c);};w.hook=(i,n)=>{if(i===2&&n===3){triggered=true;H.reset(w.rt);}};
  rejects(w);assert.equal(triggered,true);assert.throws(()=>w.fixture.contact(captured,'p1','s1'),/current observer/);assert.throws(()=>w.producer.observe('retry'),/process-local/);assert.equal(w.state.outcome,null);
 });
 for(const seam of ['clock','observer','provider'])for(const outer of ['commit','snapshot'])for(const throws of [false,true])probe(`reentry-${seam}-${outer}-${throws?'throw':'return'}`,'Whole-runtime guard blocks observe, direct commit and snapshot during all callbacks; clean retry after throw',()=>{
  const w=build();let triggered=0,nestedSamples=0;
  const attack=()=>{if(triggered)return;triggered++;
   for(const call of [()=>w.producer.observe('nested'),()=>H.commitBurn(w.rt,w.producer,'nested-direct'),()=>H.snapshot(w.rt,w.producer,'p1')]){
    assert.throws(call,/already in progress/);nestedSamples++;
   }
   if(throws)throw Error('outer-callback-throws');
  };
  if(seam==='clock')w.clockHook=attack;
  if(seam==='observer')w.observerHook=c=>{attack();return w.tokens(c);};
  if(seam==='provider')w.hook=(i,n)=>{if(i===2&&n===3)attack();};
  const call=()=>outer==='commit'?w.producer.observe('outer'):H.snapshot(w.rt,w.producer,'p1');
  if(throws)assert.throws(call,/outer-callback-throws/);else {const r=call();assert.equal(outer==='commit'?r.type:r.complete,outer==='commit'?'PHARAOH_BURN_RECORDED':false);}
  assert.equal(triggered,1);assert.equal(nestedSamples,3);
  w.clockHook=null;w.observerHook=null;w.hook=null;
  const retry=w.producer.observe(throws||outer==='snapshot'?'clean-new-command':'outer');assert.equal(retry.type,'PHARAOH_BURN_RECORDED');
  assert.deepEqual(w.stock,[3,3,3,3]);return {triggered,blockedNestedCalls:nestedSamples};
 });
 for(const throws of [false,true])probe('escaped-context-'+(throws?'throw':'return'),'Mint context closes even after observer failure; later sample has distinct context and rejects stale context',()=>{
  const w=build();let captured,first=true,oldTokens;
  w.observerHook=c=>{if(first){first=false;captured=c;oldTokens=w.tokens(c);if(throws)throw Error('observer failed');return [];}assert.notEqual(c,captured);assert.throws(()=>w.fixture.contact(captured,'p1','s1'),/current observer/);return w.tokens(c);};
  if(throws)assert.throws(()=>w.producer.observe('first'),/observer failed/);else assert.equal(w.producer.observe('first'),null);
  assert.throws(()=>w.fixture.contact(captured,'p1','s1'),/current observer/);
  assert.equal(w.producer.observe('clean').type,'PHARAOH_BURN_RECORDED');assert.ok(oldTokens.length===3);
 });
 const invalid={version:0,'revision-negative':{revision:-1},'revision-overflow':{revision:Number.MAX_SAFE_INTEGER+1},'revision-nan':{revision:NaN},'authorized-string':{authorized:'true'},'startsAt-negative':{startsAt:-1},'startsAt-future':{startsAt:101},'startsAt-fractional':{startsAt:0.1},'expiresAt-exclusive':{expiresAt:100},'expiresAt-before-start':{startsAt:90,expiresAt:80},'expiresAt-infinite':{expiresAt:Infinity},'expiresAt-undefined':{expiresAt:undefined},'expiresAt-fractional':{expiresAt:100.5},'actionId-other':{actionId:'other'}};
 invalid.version={version:0};
 for(const [name,patch] of Object.entries(invalid))probe('invalid-record-'+name,'Malformed/ineligible provider own-data record rejects despite true callback',()=>{const w=build();const a=w.sources[0].resourceAuthority;a.current=Object.freeze({...a.current,...patch});return rejects(w);});
 probe('legacy-boolean-only-reject','Legacy opaque stock-only callback cannot authorize without current record',()=>{const w=build();delete w.sources[0].resourceAuthority.current;return rejects(w);});
 for(const part of ['current','isCurrent','record-field'])probe('accessor-never-read-'+part,'Accessor replacement is rejected without executing getter',()=>{
  const w=build();let gets=0;const a=w.sources[0].resourceAuthority;
  if(part==='record-field'){const r={...a.current};Object.defineProperty(r,'authorized',{get(){gets++;return true;}});a.current=Object.freeze(r);}
  else Object.defineProperty(a,part,{configurable:true,get(){gets++;return part==='current'?Object.freeze({version:1,revision:1,actionId:'a1',authorized:true,startsAt:0,expiresAt:null}):()=>true;}});
  const r=rejects(w);assert.equal(gets,0);return r;
 });
 for(const part of ['current','authority'])probe('proxy-never-read-'+part,'Proxy replacements reject without invoking get/descriptor traps',()=>{
  const w=build();let traps=0;const a=w.sources[0].resourceAuthority;
  const p=new Proxy(part==='current'?a.current:a,{get(t,k,r){traps++;return Reflect.get(t,k,r);},getOwnPropertyDescriptor(t,k){traps++;return Reflect.getOwnPropertyDescriptor(t,k);}});
  if(part==='current')a.current=p;else w.sources[0].source.resourceAuthority=p;
  const r=rejects(w);assert.equal(traps,0);return r;
 });
 probe('provider-rejection-with-authorized-record','isCurrent false remains a rejection veto; record alone cannot mint contact',()=>{const w=build();w.veto.add(0);assert.equal(w.sources[0].resourceAuthority.current.authorized,true);const r=rejects(w);assert.equal(w.calls[0],1,'original bound provider veto must execute');return r;});
 probe('provider-final-throws-clean-retry','Final provider throw fires at final callback and does not stage a receipt',()=>{const w=build();let trigger=0;w.hook=(i,n)=>{if(i===2&&n===3){trigger++;throw Error('final provider throw');}};assert.throws(()=>w.producer.observe('outer'),/final provider throw/);assert.equal(trigger,1);w.hook=null;assert.equal(w.producer.observe('new-command').type,'PHARAOH_BURN_RECORDED');});
 probe('four-distinct-actors','Four eligible distinct actors all count in one sorted receipt',()=>{const w=build({count:4});assert.deepEqual(w.producer.observe('four').actorIds,['p1','p2','p3','p4']);});
 probe('same-clock-advances-one-sample','Ordinarily advancing clock sampled once; no module hold timer or extra clock sampling',()=>{const w=build();let clockCalls=0;w.clockHook=()=>{clockCalls++;w.time++;};const r=w.producer.observe('one-sample');assert.equal(clockCalls,1);assert.equal(r.observedAt,101);});
 probe('provider-interval-boundaries','Provider absolute validity interval start inclusive and end exclusive; unbounded null accepted',()=>{
  for(const [patch,pass] of [[{startsAt:100,expiresAt:101},true],[{startsAt:0,expiresAt:100},false],[{startsAt:101,expiresAt:null},false],[{startsAt:0,expiresAt:null},true]]){const w=build();for(let i=0;i<3;i++)w.setResource(i,patch);if(pass)assert.equal(w.producer.observe('interval').observedAt,100);else rejects(w);}
 });
 probe('snapshot-full-trio-no-receipt','Snapshot of a valid trio reports count without staging completion or blocking a different subsequent command',()=>{const w=build();const s=H.snapshot(w.rt,w.producer,'p1');assert.deepEqual(s,{canonicalEntryId:'finale:H8-02',phaseId:'burn',actorCount:3,complete:false});assert.equal(w.producer.observe('after-snapshot').type,'PHARAOH_BURN_RECORDED');assert.deepEqual(Object.keys(s).sort(),['actorCount','canonicalEntryId','complete','phaseId']);});
 probe('snapshot-privacy-no-observe-for-outsider','Outsider/dead/disconnected viewer rejected before observer/provider sampling',()=>{const w=build();for(const id of ['outsider','p1','p2']){if(id==='p1')w.actors[0].alive=false;if(id==='p2')w.actors[1].connected=false;const before=w.calls.slice();assert.throws(()=>H.snapshot(w.rt,w.producer,id),/eligible living connected/);assert.deepEqual(w.calls,before);}});
 probe('deep-definition-and-cache-isolation','Deep exported freeze and post-initialization JSON require-cache changes cannot change provenance',()=>{const original=H.definition.sourceHashes.slice();assert.throws(()=>H.definition.sourceHashes.push('forged'),TypeError);assert.throws(()=>{H.definition.clause.costs='free';},TypeError);const p=require.resolve('../../../../gameplay-dev/minotaur-scene/sandbox/content/pharaoh-fire-contact.json');const j=require(p),old=j.sourceHashes.slice();try{j.sourceHashes[1]='a'.repeat(64);assert.deepEqual(build().producer.observe('cache-test').sourceHashes,original);}finally{j.sourceHashes.splice(0,j.sourceHashes.length,...old);}});
 for(const key of ['burnDurationMs','overlapToleranceMs','contactDurationMs','cooldownMs','soloAdaptation'])probe('no-invented-'+key,'Definition leaves unspecified source timing/solo policy null',()=>assert.equal(H.definition.clause[key],null));

 probe('reset-rebind-reentry','Reset/rebind during final provider callback cannot bypass runtime-wide guard via new producer',()=>{
  const w=build();let triggered=false,newFixture,newProducer;
  w.hook=(i,n)=>{if(i===2&&n===3&&!triggered){triggered=true;H.reset(w.rt);
   newFixture=H.createFixture(w.rt,{simulated:true,room:w.room,target:w.target,targetId:w.target.id,roomId:w.room.id,frameId:w.room.frameId,revision:w.room.revision,layoutId:w.room.layoutId,actors:w.actors,sources:w.sources});H.setup(w.rt,newFixture);
   newProducer=H.createFireProducer(w.rt,newFixture,c=>w.sources.map(r=>newFixture.contact(c,r.actorId,r.source.id)));
   assert.throws(()=>newProducer.observe('nested-new-epoch'),/already in progress/);
  }};
  assert.throws(()=>w.producer.observe('old-epoch'));assert.equal(triggered,true);w.hook=null;
  assert.equal(newProducer.observe('clean-new-epoch').type,'PHARAOH_BURN_RECORDED');assert.throws(()=>w.producer.observe('old-epoch'),/process-local/);
 });
 probe('legacy-boolean-only-reject-at-bind','Boolean-only opaque stock fixture rejects during creation',()=>assert.throws(()=>build({legacy:true}),/frozen provider-owned resource record/));
 probe('placement-required-at-bind','Fixture without explicit actor physicalRoomId rejects at creation',()=>assert.throws(()=>build({omitPlacement:true}),/placed in the chamber/));
};
