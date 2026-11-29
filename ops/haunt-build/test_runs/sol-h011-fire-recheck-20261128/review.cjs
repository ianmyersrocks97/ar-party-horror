'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'C:/AR-Party-Horror';
const out = path.join(root, 'ops/haunt-build/test_runs/sol-h011-fire-recheck-20261128');
process.chdir(root);
const git = (...args) => cp.execFileSync('git', args, {encoding:'utf8',cwd:root}).trim();
assert.equal(git('rev-parse','--show-toplevel').replaceAll('\\','/'), root);
assert.equal(git('branch','--show-current'),'build/haunt-full-roster-20261121');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const read = p => fs.readFileSync(path.join(root,p));
const json = p => JSON.parse(read(p).toString('utf8').replace(/^\uFEFF/,''));
const save = (p,v) => fs.writeFileSync(path.join(out,p),JSON.stringify(v,null,2)+'\n');
const contractPath='ops/haunt-build/reviews/sol-h011-resume-source-contract-20261128.json';
const contract=json(contractPath);
const frozen=json('ops/haunt-build/test_runs/h011-root-repair-20261128/candidate.json');
const baselinePaths=[...Object.keys(frozen.files),contractPath,
 'ops/haunt-build/test_runs/h011-root-repair-20261128/candidate.json',
 'ops/haunt-build/reviews/root-h011-authority-repair-20261128.json',
 'ops/haunt-build/reviews/sol-h011-fire-review-20261128.json',
 'ops/haunt-build/test_runs/sol-h011-fire-review-20261128/review.cjs',
 ...fs.readdirSync(path.join(root,'ops/haunt-build/test_runs/sol-h011-fire-review-20261128')).filter(n=>fs.statSync(path.join(root,'ops/haunt-build/test_runs/sol-h011-fire-review-20261128',n)).isFile()).map(n=>'ops/haunt-build/test_runs/sol-h011-fire-review-20261128/'+n),
 'ops/haunt-build/reviews/luna-pharaoh-fire-contact-author.json',
 'ops/haunt-build/test_runs/hi-followup-20261128/h011-candidate.json',
 'ops/haunt-build/test_runs/hi-followup-20261128/h011-root-check-result.json',
 ...contract.sourceEvidence.map(x=>x.path),
 'gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/storage.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/session-checkpoints.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs',
 'ops/haunt-build/work_queue.jsonl','ops/haunt-build/catalog_manifest.json','ops/haunt-build/coverage.json'];
const hashes=()=>Object.fromEntries(baselinePaths.map(p=>[p,sha(read(p))]));
const before={at:new Date().toISOString(),head:git('rev-parse','HEAD'),branch:git('branch','--show-current'),root:git('rev-parse','--show-toplevel'),files:hashes()};
save('before.json',before);
for(const [p,h] of Object.entries(frozen.files))assert.equal(before.files[p],h,p);
assert.equal(before.files[contractPath],frozen.sourceContract.sha256);
assert.equal(sha(read(contractPath)), frozen.sourceContract.sha256);
for(const [p,h] of Object.entries(frozen.files)) assert.equal(sha(cp.execFileSync('git',['show','2bba17a20adccac409436ac72268fc9bd8286a9b:'+p])),h,'candidate commit '+p);
const sources=contract.sourceEvidence.map(s=>{
 const bytes=read(s.path), lines=bytes.toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/);
 assert.equal(sha(bytes),s.sha256,s.path);
 return {path:s.path,sha256:sha(bytes),rows:s.rows.map(r=>{
  assert.equal(sha(Buffer.from(lines[r.line-1],'utf8')),r.utf8RowSha256,`${s.path}:${r.line}`);
  return {line:r.line,text:lines[r.line-1],sha256:r.utf8RowSha256};
 })};
});
save('source-rows-verified.json',sources);
const original=cp.spawnSync(process.execPath,['--test','--test-reporter=tap',...Object.keys(frozen.files).filter(p=>p.endsWith('.test.cjs'))],{encoding:'utf8',cwd:root});
fs.writeFileSync(path.join(out,'original.tap'),original.stdout+original.stderr);
save('original-command.json',{argv:[process.execPath,'--test','--test-reporter=tap',Object.keys(frozen.files).find(p=>p.endsWith('.test.cjs'))],exitCode:original.status,logSha256:sha(Buffer.from(original.stdout+original.stderr))});
const H=require(path.join(root,'gameplay-dev/minotaur-scene/sandbox/content/pharaoh-fire-contact.cjs'));
function build(opts={}){
 const room={id:'chamber',kind:'pharaoh-chamber',physicalRoomId:'physical-1',frameId:'frame-1',revision:'rev-1',layoutId:opts.layout||'pharaoh-chamber-layout-a'};
 const target={id:'pharaoh',species:'pharaoh',active:true,room};
 const actors=Array.from({length:opts.count||3},(_,i)=>({id:`p${i+1}`,alive:true,connected:true,room,physicalRoomId:room.physicalRoomId}));
 const state={lifecycle:'RUNNING',scenarioId:'finale:H8-02',runId:'run',phaseId:'burn',generation:1,room,pharaoh:target,players:Object.fromEntries(actors.map(a=>[a.id,a])),outcome:null,stock:9};
 const w={room,target,actors,state,time:100,selected:actors.map(a=>a.id),calls:[0,0,0,0],stock:[3,3,3,3],sources:[],veto:new Set(),hook:null,observerHook:null,clockHook:null};
 w.rt={state,now(){if(w.clockHook)w.clockHook();return w.time;}};
 w.sources=actors.map((actor,i)=>{
  const resourceAuthority={current:Object.freeze({version:1,revision:0,actionId:`a${i+1}`,authorized:true,startsAt:0,expiresAt:1000}),isCurrent(action,context){w.calls[i]++;if(w.hook)w.hook(i,w.calls[i],action,context);const r=this.current;return !w.veto.has(i)&&action.active&&r.authorized===true&&context.at>=r.startsAt&&(r.expiresAt===null||context.at<r.expiresAt);}};
  const source={id:`s${i+1}`,itemId:'COM-84',ownerActorId:actor.id,resourceAuthority};
  const action={id:`a${i+1}`,actorId:actor.id,sourceId:source.id,active:true,target,room,phaseId:'burn',generation:1,startAt:0,endAt:1000};
  return {actorId:actor.id,source,action,resourceAuthority};
 });
 w.setResource=(i,patch)=>{const a=w.sources[i].resourceAuthority;a.current=Object.freeze({...a.current,...patch,revision:a.current.revision+1});};
 w.revoke=i=>{w.stock[i]=0;w.setResource(i,{authorized:false});};
 if(opts.legacy)for(const r of w.sources)delete r.resourceAuthority.current;
 if(opts.omitPlacement)delete w.actors[0].physicalRoomId;
 w.fixture=H.createFixture(w.rt,{simulated:true,room,target,targetId:target.id,roomId:room.id,frameId:room.frameId,revision:room.revision,layoutId:room.layoutId,actors,sources:w.sources});
 H.setup(w.rt,w.fixture);
 w.tokens=context=>w.sources.filter(r=>w.selected.includes(r.actorId)).map(r=>w.fixture.contact(context,r.actorId,r.source.id));
 w.observer=context=>w.observerHook?w.observerHook(context):w.tokens(context);
 w.producer=H.createFireProducer(w.rt,w.fixture,w.observer);
 return w;
}
const results=[];
function probe(id,description,fn){try{const detail=fn();results.push({id,description,pass:true,detail:detail??null});}catch(e){results.push({id,description,pass:false,error:e.message,stack:e.stack});}}
function rejects(w,id='attempt'){let r,e;try{r=w.producer.observe(id);}catch(x){e=x;}assert.ok(e||r===null,`unexpected receipt: ${JSON.stringify(r)}`);return {result:r??null,error:e?.message,stock:w.stock};}
for(const layout of H.definition.simulatedLayouts){
 probe(`trio-${layout}`,'three actors issue a frozen scoped receipt, no cost or global outcome',()=>{const w=build({layout});const before=JSON.stringify(w.state);const r=w.producer.observe('ok');assert.equal(r.type,'PHARAOH_BURN_RECORDED');assert.deepEqual(r.actorIds,['p1','p2','p3']);assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.sourceHashes));assert.equal(JSON.stringify(w.state),before);assert.deepEqual(w.stock,[3,3,3,3]);assert.equal(w.producer.observe('ok'),r);assert.throws(()=>w.producer.observe('conflict'));return r;});
}
for(const n of [0,1,2])probe(`count-${n}`,'insufficient simultaneous actor count',()=>{const w=build();w.selected=w.selected.slice(0,n);assert.equal(w.producer.observe('few'),null);});
probe('duplicate-actor','duplicate contacts count one actor',()=>{const w=build();w.observerHook=c=>[w.fixture.contact(c,'p1','s1'),w.fixture.contact(c,'p1','s1'),w.fixture.contact(c,'p2','s2')];assert.equal(w.producer.observe('dupes'),null);});
for(const count of [1,2])probe(`setup-${count}`,'one/two actor fixtures fail',()=>assert.throws(()=>build({count})));
const changes={release:w=>w.sources[2].action.active=false,expiry:w=>w.setResource(2,{expiresAt:100}),'future-action':w=>w.setResource(2,{startsAt:101}),'resource-revoked':w=>w.revoke(2),'source-owner':w=>w.sources[2].source.ownerActorId='p1','source-id':w=>w.sources[2].source.id='changed','item-namespace':w=>w.sources[2].source.itemId='D203','action-id':w=>w.sources[2].action.id='changed','source-provider-object':w=>w.sources[2].source.resourceAuthority={...w.sources[2].resourceAuthority},'provider-function':w=>w.sources[2].resourceAuthority.isCurrent=()=>true,'monster-clone':w=>w.state.pharaoh={...w.target},'monster-id':w=>w.target.id='changed','monster-species':w=>w.target.species='mummy','action-target-clone':w=>w.sources[2].action.target={...w.target},'physical-room':w=>w.room.physicalRoomId='other','frame':w=>w.room.frameId='other','revision':w=>w.room.revision='other','layout':w=>w.room.layoutId='other','phase':w=>w.state.phaseId='other','generation':w=>w.state.generation++,'run':w=>w.state.runId='other','scenario':w=>w.state.scenarioId='finale:H8-03','STOP':w=>w.state.lifecycle='STOPPED','reset':w=>H.reset(w.rt),'actor-replaced':w=>w.state.players.p3={...w.actors[2]},'dead':w=>w.actors[2].alive=false,'disconnected':w=>w.actors[2].connected=false};
for(const [id,change] of Object.entries(changes))probe(id,'current contact invalidation rejects without receipt',()=>{const w=build();change(w);return rejects(w);});
probe('actor-physical-room-moved','actor moving to another physical room invalidates contact',()=>{const w=build();w.actors[2].room={...w.room,id:'elsewhere',physicalRoomId:'physical-2'};w.actors[2].physicalRoomId='physical-2';return rejects(w);});
for(const [id,mutate] of Object.entries({'release-earlier':w=>w.sources[0].action.active=false,'revoke-earlier':w=>w.revoke(0),'disconnect-earlier':w=>w.actors[0].connected=false,'replace-clock':w=>w.rt.now=()=>100,'replace-earlier-provider':w=>w.sources[0].resourceAuthority.isCurrent=()=>false})){
 probe(`last-callback-${id}`,'last provider callback cannot invalidate an already-checked actor/clock then issue receipt',()=>{const w=build();let triggered=false;w.hook=(i,n)=>{if(i===2&&n===3){triggered=true;mutate(w);}};const r=rejects(w);assert.equal(triggered,true,'final callback trigger did not fire');return {...r,triggered,calls:w.calls};});
}
probe('clock-replacement-in-clock','clock replacing itself must reject',()=>{const w=build();w.clockHook=()=>{w.rt.now=()=>100;};return rejects(w);});
probe('clock-throw-retry','throwing clock leaves no receipt and can retry',()=>{const w=build();w.clockHook=()=>{throw Error('clock boom');};assert.throws(()=>w.producer.observe('retry'),/clock boom/);w.clockHook=null;assert.equal(w.producer.observe('retry').type,'PHARAOH_BURN_RECORDED');});
probe('provider-throw-retry','throwing provider leaves no receipt and no debit',()=>{const w=build();w.hook=()=>{throw Error('provider boom');};assert.throws(()=>w.producer.observe('retry'),/provider boom/);assert.deepEqual(w.stock,[3,3,3,3]);w.hook=null;assert.equal(w.producer.observe('retry').type,'PHARAOH_BURN_RECORDED');});
probe('observer-throw-retry','throwing observer leaves no receipt and can retry',()=>{const w=build();w.observerHook=()=>{throw Error('observer boom');};assert.throws(()=>w.producer.observe('retry'),/observer boom/);w.observerHook=null;assert.equal(w.producer.observe('retry').type,'PHARAOH_BURN_RECORDED');});
probe('provider-reentrant-commit-then-throw','resource callback cannot commit a nested receipt and then fail outer transaction',()=>{const w=build();let nested,armed=true;w.hook=(i,n)=>{if(i===2&&n===3&&armed){armed=false;nested=w.producer.observe('nested');throw Error('outer failed after nested');}};assert.throws(()=>w.producer.observe('outer'));w.hook=null;const r=w.producer.observe('nested');assert.notEqual(r,nested,`nested receipt survived failed outer callback: ${JSON.stringify(r)}`);});
probe('clock-reentrant-commit-then-throw','clock callback cannot commit nested receipt before outer failure',()=>{const w=build();let nested,armed=true;w.clockHook=()=>{if(armed){armed=false;nested=w.producer.observe('nested');throw Error('clock outer failure');}};assert.throws(()=>w.producer.observe('outer'));w.clockHook=null;const r=w.producer.observe('nested');assert.notEqual(r,nested,`nested receipt survived clock failure: ${JSON.stringify(r)}`);});
probe('historic-context','a token from an earlier sample is rejected',()=>{const w=build();let tokens;w.selected=['p1','p2'];w.observerHook=c=>{tokens=w.tokens(c);return tokens;};assert.equal(w.producer.observe('prior'),null);w.observerHook=()=>tokens;return rejects(w);});
probe('json-clone-token','JSON token clones cannot authorize contact',()=>{const w=build();w.observerHook=c=>w.tokens(c).map(x=>JSON.parse(JSON.stringify(x)));return rejects(w);});
probe('json-clone-producer-fixture','JSON producer/fixture clones cannot restore authority',()=>{const w=build();assert.throws(()=>H.commitBurn(w.rt,JSON.parse(JSON.stringify(w.producer)),'clone'));assert.throws(()=>H.setup(w.rt,JSON.parse(JSON.stringify(w.fixture))));});
probe('observer-context-closed','captured observer context cannot mint fresh contacts after observer returns',()=>{const w=build();let captured;w.observerHook=c=>{captured=c;return [];};assert.equal(w.producer.observe('empty'),null);assert.throws(()=>w.fixture.contact(captured,'p1','s1'),'observer context remained open after callback');});
probe('read-pure-no-cost','snapshot cannot alter state, action, stock or public outcome',()=>{const w=build();w.selected=['p1','p2'];const before=JSON.stringify({state:w.state,stock:w.stock,sources:w.sources});const s=H.snapshot(w.rt,w.producer,'p1');assert.equal(s.actorCount,2);assert.equal(JSON.stringify({state:w.state,stock:w.stock,sources:w.sources}),before);assert.equal(s.complete,false);});
probe('readonly-destinations','frozen public state/outcome and source data work with private-only receipt and no debit',()=>{const w=build();for(const r of w.sources){Object.freeze(r.source);Object.freeze(r.action);Object.freeze(r.resourceAuthority);}Object.freeze(w.state);Object.freeze(w.rt);const r=w.producer.observe('private-only');assert.equal(r.type,'PHARAOH_BURN_RECORDED');assert.equal(w.state.outcome,null);assert.deepEqual(w.stock,[3,3,3,3]);return {note:'API has no public outcome/event destination; validates only private receipt atomicity.'};});
probe('post-success-snapshot-throws-retry','fallible viewer check after staging does not duplicate receipt',()=>{const w=build();const r=w.producer.observe('same');assert.throws(()=>H.snapshot(w.rt,w.producer,'outsider'));assert.equal(w.producer.observe('same'),r);assert.deepEqual(w.stock,[3,3,3,3]);});
probe('post-success-stale-phase','retry rejects stale phase',()=>{const w=build();w.producer.observe('same');w.state.phaseId='next';assert.throws(()=>w.producer.observe('same'));});
probe('post-success-clock-replacement','O1 accepted policy: same-command phase-bound retry returns saved receipt without sampling',()=>{const w=build();const r=w.producer.observe('same'),calls=w.calls.slice();w.rt.now=()=>{throw Error('must not sample');};assert.equal(w.producer.observe('same'),r);assert.deepEqual(w.calls,calls);});
probe('definition-mutation','exported definition mutation cannot change canonical receipt provenance',()=>{const w=build();const a=H.definition.sourceHashes;assert.throws(()=>{a[0]='forged';},TypeError);const r=w.producer.observe('provenance');assert.equal(r.sourceHashes[0],'e2b4fb6ec31850b33bfc9457ca3bced6acb2a53e6ab7bd41b1da8af331c2963b');});
for(const time of [NaN,Infinity,-1,Number.MAX_SAFE_INTEGER+1])probe(`bad-clock-${String(time)}`,'invalid clock rejects',()=>{const w=build();w.time=time;return rejects(w);});
probe('backward-clock','backwards observed sample rejects',()=>{const w=build();w.selected=[];assert.equal(w.producer.observe('prior'),null);w.time=99;return rejects(w);});
probe('release-no-history','past two contacts plus later third never accumulate',()=>{const w=build();w.selected=['p1','p2'];assert.equal(w.producer.observe('two'),null);w.sources[0].action.active=false;w.sources[1].action.active=false;w.selected=['p3'];assert.equal(w.producer.observe('one'),null);});
const originalProbeCount=63;assert.deepEqual(results.map(r=>r.id),json('ops/haunt-build/test_runs/sol-h011-fire-review-20261128/probes.json').results.map(r=>r.id),'Retained all 63 original probe IDs in order');
require('./extra-probes.cjs')({H,build,probe,rejects,assert,results});
save('probes.json',{candidate:frozen.files,total:results.length,pass:results.filter(x=>x.pass).length,fail:results.filter(x=>!x.pass).length,results});
fs.writeFileSync(path.join(out,'independent.log'),results.map(r=>`${r.pass?'PASS':'FAIL'} ${r.id}: ${r.description}${r.error?'\n'+r.error:''}`).join('\n')+'\n');
const after={at:new Date().toISOString(),head:git('rev-parse','HEAD'),branch:git('branch','--show-current'),files:hashes()};
save('after.json',after);
save('stability.json',{candidateUnchanged:Object.keys(frozen.files).every(p=>before.files[p]===after.files[p]),contractUnchanged:before.files[contractPath]===after.files[contractPath],changed:baselinePaths.filter(p=>before.files[p]!==after.files[p]).map(p=>({path:p,before:before.files[p],after:after.files[p]})),beforeHead:before.head,afterHead:after.head});
process.exitCode=original.status===0&&results.every(r=>r.pass)?0:1;
console.log(JSON.stringify({originalExit:original.status,total:results.length,pass:results.filter(x=>x.pass).length,fail:results.filter(x=>!x.pass).length,failed:results.filter(x=>!x.pass).map(x=>({id:x.id,error:x.error})),beforeHead:before.head,afterHead:after.head},null,2));
