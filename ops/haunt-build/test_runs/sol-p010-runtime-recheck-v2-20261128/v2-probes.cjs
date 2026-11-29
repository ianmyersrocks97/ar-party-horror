'use strict';
const {fs,path,assert,ROOT,C,Module,Checkpoint,Room,manifest,hashes,results,probe,error,rig,fixture}=require('./harness.cjs');
const receiptCount=rt=>rt.state.professionFaithLeader?.receipts.length||0;
try{
 for(const room of Room.layouts)for(const mode of ['setup-throw','construction-clock'])probe('v2 watermark-only real native + checkpoint + disk Save/restore '+room.roomId+'/'+mode,()=>{
  const x=rig(1,room),setup=Module.setup;
  x.rt.state.objective.roles={harmless:'hall'};
  for(const id of ['b','c'])x.send('begin',{role:'harmless',holdId:id+'-unrelated',seq:2},id+'-unrelated',id);
  const priorHolds={b:x.rt.state.objective.holds.b,c:x.rt.state.objective.holds.c},priorStats=Object.fromEntries(['a','b','c'].map(id=>[id,[x.rt.state.players[id].health,x.rt.state.players[id].sanity]]));
  assert.equal(x.rt.state.professionFaithLeader,undefined);
  if(mode==='setup-throw')Module.setup=()=>{throw Error('v2 first source setup failure');};
  else x.rt.now=()=>{if(x.rt.inputWatermarks.a===3)throw Error('v2 pre-install construction clock failure');return 1000;};
  let failure;try{failure=error(()=>x.begin('b',{holdId:'first-failed',seq:3},'first-failed'));}finally{Module.setup=setup;x.rt.now=()=>x.now;}
  assert.ok(failure);assert.equal(x.rt.state.professionFaithLeader,undefined);assert.equal(x.rt.state.objective.holds.a,undefined);assert.equal(x.rt.inputWatermarks.a,3);assert.equal(x.rt.seen.has('a:first-failed'),false);assert.equal(receiptCount(x.rt),0);
  for(const id of ['b','c'])assert.equal(x.rt.state.objective.holds[id],priorHolds[id]);
  for(const id of ['a','b','c'])assert.deepEqual([x.rt.state.players[id].health,x.rt.state.players[id].sanity],priorStats[id]);
  const liveRejections=[];
  for(const seq of [1,2,3]){const rejected=error(()=>x.begin('b',{holdId:'live-stale-'+seq,seq},'live-stale-'+seq));assert.match(rejected,/Stale input/);liveRejections.push({seq,rejected});}
  delete x.rt.inputWatermarks.a;
  const packed=Checkpoint.pack(x.entry());Checkpoint.validate(packed);
  assert.equal(packed.state.professionFaithLeader,undefined);assert.deepEqual(packed.faithLeader,{version:1,completed:[],watermarks:{b:2,c:2,a:3}});
  assert.equal(packed.seen.some(([key])=>key==='a:first-failed'),false);
  let at=1000;
  const direct=Checkpoint.unpack(JSON.parse(JSON.stringify(packed)),{now:()=>at}).runtime;
  assert.equal(direct.state.professionFaithLeader,undefined);assert.deepEqual(direct.state.objective.holds,{});assert.equal(direct.inputWatermarks.a,3);
  for(const id of ['a','b','c'])direct.join(id);
  const send=(rt,type,payload,commandId,actor='a')=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});
  const restoredRejections=[];
  for(const seq of [1,2,3]){const rejected=error(()=>send(direct,'begin',{role:'pastoral-care:b',holdId:'restored-stale-'+seq,seq},'restored-stale-'+seq));assert.match(rejected,/Stale input/);restoredRejections.push({seq,rejected});}
  send(direct,'confirm',{holdId:'first-failed',seq:3},'unaccepted-confirm');assert.equal(direct.state.professionFaithLeader,undefined);assert.equal(direct.state.players.b.sanity,40);
  // Save/load use the real disk API rooted entirely in this owned evidence lane.
  const diskRoot=path.join(__dirname,'disk-'+room.roomId+'-'+mode);fs.mkdirSync(diskRoot,{recursive:true});
  const saveInfo=Checkpoint.save(diskRoot,x.entry());const loaded=Checkpoint.load(diskRoot,saveInfo.runId,{now:()=>at}).runtime;
  assert.equal(loaded.state.professionFaithLeader,undefined);assert.deepEqual(loaded.state.objective.holds,{});assert.equal(loaded.inputWatermarks.a,3);
  for(const id of ['a','b','c'])loaded.join(id);
  for(const seq of [1,2,3])assert.throws(()=>send(loaded,'begin',{role:'pastoral-care:b',holdId:'disk-stale-'+seq,seq},'disk-stale-'+seq),/Stale input/);
  const fresh={holdId:'fresh-after-save',seq:4};send(loaded,'begin',{role:'pastoral-care:b',...fresh},'fresh-after-save');
  for(const n of [2000,3000,4000]){at=n;send(loaded,'renew',fresh,'fresh-renew-'+n);}
  send(loaded,'confirm',fresh,'fresh-paid');assert.equal(loaded.state.players.b.sanity,50);assert.equal(receiptCount(loaded),1);
  assert.equal(loaded.state.players.b.health,priorStats.b[0]);assert.equal(loaded.state.players.c.sanity,priorStats.c[1]);assert.equal(loaded.state.players.a.sanity,priorStats.a[1]);
  send(loaded,'confirm',fresh,'fresh-paid');assert.equal(loaded.state.players.b.sanity,50);assert.equal(receiptCount(loaded),1);
  const completed=Checkpoint.pack({runtime:loaded,opened:1000,tokens:x.entry().tokens});Checkpoint.validate(completed);assert.equal(completed.faithLeader.completed.length,1);
  assert.equal(loaded.seen.has('a:first-failed'),false);assert.equal(loaded.seen.has('a:fresh-after-save'),true);assert.equal(loaded.seen.has('a:fresh-paid'),true);
  for(const id of ['b','c'])assert.equal(loaded.inputWatermarks[id],2);
  return {mode,failure,firstSourceLedgerAbsent:true,noInventedReceiptOrBeginProvenance:true,provisionalHoldAbsent:true,unrelatedHoldsAndStatsPreserved:true,liveRejections,restoredRejections,record:packed.faithLeader,directPackValidateUnpack:true,diskSaveLoad:true,freshSeq:4,sanity:50,receiptCount:1,retryNoDuplicate:true};
 });
 probe('v2 watermark-only validation rejects malformed floors, invented provenance and source state',()=>{
  const x=rig(),setup=Module.setup;Module.setup=()=>{throw Error('v2 setup failure for validation');};try{assert.throws(()=>x.begin());}finally{Module.setup=setup;}
  const saved=Checkpoint.pack(x.entry());Checkpoint.validate(saved);assert.equal(saved.state.professionFaithLeader,undefined);
  const tamper=[['zero',r=>r.faithLeader.watermarks.a=0],['negative',r=>r.faithLeader.watermarks.a=-1],['fractional',r=>r.faithLeader.watermarks.a=1.5],['unsafe',r=>r.faithLeader.watermarks.a=Number.MAX_SAFE_INTEGER+1],['string',r=>r.faithLeader.watermarks.a='1'],['null-seq',r=>r.faithLeader.watermarks.a=null],['unknown-actor',r=>r.faithLeader.watermarks.unknown=1],['empty',r=>r.faithLeader.watermarks={}],['array',r=>r.faithLeader.watermarks=[]],['null',r=>r.faithLeader.watermarks=null],['version',r=>r.faithLeader.version=2],['extra-key',r=>r.faithLeader.extra=true],['invented-completion',r=>r.faithLeader.completed.push({receiptId:'invented',begin:{},confirm:{}})],['invented-source-ledger',r=>r.state.professionFaithLeader={receipts:[]}],['non-array-completed',r=>r.faithLeader.completed={}],['forbidden-key',r=>r.faithLeader.watermarks=JSON.parse('{"a":1,"__proto__":1}')]];
  const rejections=tamper.map(([label,change])=>{const r=structuredClone(saved);change(r);const failure=error(()=>Checkpoint.validate(r));assert.ok(failure,label);assert.throws(()=>Checkpoint.unpack(r));return{label,failure};});
  assert.equal(x.rt.state.professionFaithLeader,undefined);assert.equal(x.rt.state.players.b.sanity,40);return{rejections,noLiveMutation:true,trustBoundary:'Saved JSON consistency validation, not cryptographic authenticity; wholesale removal of adapter authority is not authenticated.'};
 });
}finally{C.professions.splice(C.professions.indexOf(fixture),1);}
assert.deepEqual(hashes(),manifest.files);
fs.writeFileSync(path.join(__dirname,'v2-results.json'),JSON.stringify({at:new Date().toISOString(),hashes:hashes(),results},null,2));
