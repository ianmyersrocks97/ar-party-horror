'use strict';
const {fs,path,assert,ROOT,C,P,Faith,Module,Checkpoint,Room,manifest,hashes,results,probe,error,rig,fixture}=require('./harness.cjs');
const receiptCount=x=>x.rt.state.professionFaithLeader?.receipts.length||0;
const save=x=>{const r=Checkpoint.pack(x.entry());Checkpoint.validate(r);return r;};
const fear=x=>x.send('world',{action:'apply-status',data:{durationMs:10000,subjectId:'b',subjectType:'player',type:'fear'}});
const zero=x=>{assert.equal(x.rt.state.players.b.sanity,40);assert.equal(receiptCount(x),0);};
try {
  probe('R1 native status before/after clear is private; own and public anchor retained',()=>{
    const x=rig(3);fear(x);
    x.rt.state.worldEffects.statuses.push({subjectType:'anchor',subjectId:'hall',type:'curse',expiresAt:20000});
    const raw=JSON.stringify(x.rt.state.worldEffects.statuses);
    for(const viewer of [null,'a','c']){
      const v=x.rt.snapshot(viewer);assert.equal(v.worldEffects.statuses.some(s=>s.subjectType==='player'),false);
      assert.equal(v.worldEffects.statuses.some(s=>s.subjectType==='anchor'),true);
    }
    assert.equal(JSON.stringify(x.rt.state.worldEffects.statuses),raw);
    assert.equal(x.rt.snapshot('b').worldEffects.statuses.some(s=>s.subjectId==='b'),true);
    x.complete();assert.equal(x.rt.state.players.b.sanity,70);
    for(const viewer of [null,'c']){
      const v=x.rt.snapshot(viewer);assert.equal(v.worldEffects.statuses.some(s=>s.subjectId==='b'),false);
      assert.equal(JSON.stringify(v).includes('clearedType'),false);
    }
    for(const viewer of ['a','b'])assert.equal(x.rt.snapshot(viewer).players[viewer].faithLeader.results[0].clearedType,'fear');
    save(x);return {sanity:70,privateBeforeAndAfter:true,ownVisible:true,anchorVisible:true,authoritativeProjectionUnchanged:true};
  });
  probe('R1 implemented exact public eligibility markers preserve actual client targets and private care',()=>{
    const vm=require('node:vm'),x=rig(3);
    for(const type of ['fear','curse','panic','poison','infection'])x.send('world',{action:'apply-status',data:{durationMs:10000,subjectId:'b',subjectType:'player',type}});
    for(const [subjectType,subjectId] of [['anchor','hall'],['room',x.rt.room.roomId]])x.send('world',{action:'apply-status',data:{durationMs:10000,subjectId,subjectType,type:'curse'}});
    // Real room-curse stimulus belongs to Cleanse; seed a World room effect to
    // exercise this projection contract independently of that routing policy.
    x.rt.state.worldEffects.statuses.push({subjectType:'room',subjectId:x.rt.room.roomId,type:'curse',sourceId:'PUBLIC-ROOM-FIXTURE',expiresAt:20000,metadata:{roomId:x.rt.room.roomId}});
    const raw=JSON.stringify(x.rt.state.worldEffects.statuses),src=fs.readFileSync(path.join(ROOT,'gameplay-dev/minotaur-scene/sandbox/content/app.mjs'),'utf8');
    const eligibility=state=>{const ctx={state,actor:'a'};vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('function cleanseItemRule'),src.indexOf('function itemRule')),ctx);return Object.fromEntries(['D08','D72','D92'].map(id=>[id,ctx.cleanseItemRule(C.itemDefinition(id),state.players.a).targets.some(t=>t[0]==='player:b')]));};
    const current=eligibility(x.rt.snapshot('a'));assert.deepEqual(current,{D08:true,D72:true,D92:true});
    const results=[];
    for(const viewer of [null,'a','c','b']){
      const state=x.rt.snapshot(viewer);
      const own=x.rt.state.worldEffects.statuses.filter(s=>s.subjectType==='player'&&s.subjectId===viewer);
      assert.deepEqual(state.worldEffects.statuses.filter(s=>s.subjectType!=='player'),x.rt.state.worldEffects.statuses.filter(s=>s.subjectType!=='player'));
      const playerStatuses=state.worldEffects.statuses.filter(s=>s.subjectType==='player');
      if(viewer!=='b'){
        assert.deepEqual(playerStatuses.map(s=>s.type),['curse','panic']);
        for(const s of playerStatuses)assert.deepEqual(Object.keys(s).sort(),['subjectId','subjectType','type']);
      }else assert.deepEqual(playerStatuses,own);
      if(viewer==='a')assert.deepEqual(eligibility(state),{D08:true,D72:true,D92:true});
      results.push({viewer,projectedKeys:state.worldEffects.statuses.map(s=>Object.keys(s).sort())});
    }
    assert.equal(JSON.stringify(x.rt.state.worldEffects.statuses),raw);
    x.complete();assert.equal(x.rt.state.players.b.sanity,70);
    assert.deepEqual(x.rt.state.worldEffects.statuses.filter(s=>s.subjectType==='player').map(s=>s.type),['curse','panic']);
    assert.deepEqual(x.rt.state.statusCleanseItems.statuses.filter(s=>s.subjectType==='player').map(s=>s.type),['poison','infection']);
    assert.deepEqual(x.rt.snapshot('b').players.b.cleanse.statuses.filter(s=>s.subjectType==='player').map(s=>s.type),['poison','infection']);
    for(const viewer of ['a','b']){const v=x.rt.snapshot(viewer);assert.equal(v.players[viewer].faithLeader.results.length,1);assert.equal(v.players[viewer].faithLeader.results[0].clearedType,'fear');}
    assert.deepEqual(x.rt.snapshot('b').worldEffects.statuses,x.rt.state.worldEffects.statuses);
    for(const viewer of [null,'a','c']){const v=x.rt.snapshot(viewer);const statuses=v.worldEffects.statuses.filter(s=>s.subjectType==='player');assert.deepEqual(statuses.map(s=>s.type),['curse','panic']);for(const s of statuses)assert.deepEqual(Object.keys(s).sort(),['subjectId','subjectType','type']);}
    for(const viewer of [null,'c']){const state=x.rt.snapshot(viewer);assert.equal(JSON.stringify(state).includes('clearedType'),false);assert.equal(state.professionFaithLeader,undefined);assert.equal(state.statusCleanseItems,undefined);assert.equal(state.players.b.cleanse,undefined);for(const p of Object.values(state.players)){if(p.id===viewer)assert.deepEqual(p.faithLeader.results,[]);else assert.equal(p.faithLeader,undefined);}}
    return {classification:'IMPLEMENTED_NATIVE_PROJECTION',currentTargets:current,projections:results,rawStateUnchangedBeforeCompletion:true,limitation:'public curse/panic eligibility and its disappearance are intentionally observable; private fear and care receipts remain private'};
  });
  for(const mode of ['ledger-replace','begin-delete','begin-alter','watermark-delete','watermark-zero','watermark-forward','watermarks-replace'])
    probe('R2 prepayment clock mutation rejects: '+mode,()=>{
      const x=rig(3);fear(x);x.begin();x.advance(4000);let once=false;
      x.rt.now=()=>{if(!once){once=true;
        if(mode==='ledger-replace')x.rt.seen=new Map(x.rt.seen);
        if(mode==='begin-delete')x.rt.seen.delete('a:begin');
        if(mode==='begin-alter'){const b=JSON.parse(x.rt.seen.get('a:begin'));b.payload.role='pastoral-care:c';x.rt.seen.set('a:begin',JSON.stringify(b));}
        if(mode==='watermark-delete')delete x.rt.inputWatermarks.a;
        if(mode==='watermark-zero')x.rt.inputWatermarks.a=0;
        if(mode==='watermark-forward')x.rt.inputWatermarks.a=10;
        if(mode==='watermarks-replace')x.rt.inputWatermarks={...x.rt.inputWatermarks};
      }return 4000;};
      const failure=error(()=>x.send('confirm',x.h,'paid'));assert.ok(failure);zero(x);
      assert.equal(x.rt.state.worldEffects.statuses.some(s=>s.type==='fear'),true);assert.equal(x.rt.seen.has('a:paid'),false);
      x.rt.now=()=>4000;
      const reused=error(()=>x.begin('b',{holdId:'reuse',seq:1},'reuse'));assert.ok(reused);
      const r=save(x);assert.ok(r.faithLeader.watermarks.a>=1);
      const rt=Checkpoint.unpack(r,{now:()=>4000}).runtime;for(const id of ['a','b','c'])rt.join(id);
      assert.throws(()=>rt.command(x.cmd('begin',{role:'pastoral-care:b',holdId:'reuse-restored',seq:1},'reuse-restored')));
      return {failure,sanity:40,statusRetained:true,receipts:0,reused,exportedFloor:r.faithLeader.watermarks.a,restoredFloor:rt.inputWatermarks.a};
    });
  probe('R2 every prepayment clock boundary rejects replaced ledger',()=>{
    const evidence=[];
    for(let injectAt=1;injectAt<=35;injectAt++){
      const x=rig();x.begin();x.advance(4000);let calls=0,injected=false;
      x.rt.now=()=>{calls++;if(calls===injectAt&&x.rt.state.players.b.sanity===40){injected=true;x.rt.seen=new Map(x.rt.seen);}return 4000;};
      const failure=error(()=>x.send('confirm',x.h,'paid'));
      if(injected){assert.ok(failure);zero(x);assert.equal(x.rt.seen.has('a:paid'),false);}
      else {assert.equal(failure,null);assert.equal(x.rt.state.players.b.sanity,50);}
      evidence.push({injectAt,calls,injected,sanity:x.rt.state.players.b.sanity,failure});
    }return evidence;
  });
  probe('R2 throwing outer Map.set is lost response with fully bound payment and no duplicate',()=>{
    const x=rig();x.begin();x.advance(4000);const native=x.rt.seen.set.bind(x.rt.seen);
    x.rt.seen.set=(key,value)=>{if(key==='a:paid')throw Error('injected outer ledger response failure');return native(key,value);};
    const failure=error(()=>x.send('confirm',x.h,'paid'));assert.match(failure,/outer ledger/);
    assert.equal(x.rt.state.players.b.sanity,50);assert.equal(receiptCount(x),1);
    assert.equal(x.rt.seen.has('a:begin'),true);assert.equal(x.rt.seen.has('a:paid'),true);
    const saved=save(x);assert.equal(saved.faithLeader.completed.length,1);
    delete x.rt.seen.set;x.send('confirm',x.h,'paid');assert.equal(x.rt.state.players.b.sanity,50);
    const rt=Checkpoint.unpack(saved,{now:()=>4000}).runtime;for(const id of ['a','b','c'])rt.join(id);
    rt.command(x.cmd('confirm',x.h,'paid'));assert.equal(rt.state.players.b.sanity,50);
    return {failure,sanity:50,receiptCount:1,beginAndConfirmBound:true,saveValidated:true,retryAndRestoreNoDuplicate:true};
  });
  for(const room of Room.layouts)probe('R3 full native approved alias '+room.roomId,()=>{
    let alias;
    for(const from of C.roles){for(const to of C.roles){if(from===to)continue;const copy=structuredClone(room);copy.placements[to]=copy.placements[from];if(!error(()=>Room.validateRoom(copy,room))){alias={copy,from,to};break;}}if(alias)break;}
    assert.ok(alias);const x=rig(1,alias.copy);x.rt.state.players.a.nodeRole=alias.from;x.rt.state.players.b.nodeRole=alias.to;
    x.complete();assert.equal(x.rt.state.players.b.sanity,50);save(x);
    return {roles:[alias.from,alias.to],anchors:[Room.resolvePlacement(x.rt.room,alias.from),Room.resolvePlacement(x.rt.room,alias.to)],sanity:50,receipts:1};
  });
  for(const mode of ['self','foreign-room','foreign-frame','distinct-position','disconnected','invalid-actor'])
    probe('R3/R4 invalid native begin has no new hold: '+mode,()=>{
      const x=rig();
      if(mode==='foreign-room')x.rt.state.players.b.physicalRoomId='foreign';
      if(mode==='foreign-frame')x.rt.state.frameId='f'.repeat(64);
      if(mode==='distinct-position')x.rt.state.players.b.nodeRole='mouth';
      if(mode==='disconnected')x.rt.state.players.b.connected=false;
      if(mode==='invalid-actor')x.rt.state.players.a.classId='profession-1';
      const failure=error(()=>x.begin(mode==='self'?'a':'b'));assert.ok(failure);zero(x);
      assert.equal(x.rt.state.objective.holds.a,undefined);assert.equal(x.rt.seen.has('a:begin'),false);
      return {failure,holdInstalled:false,watermark:x.rt.inputWatermarks.a??null,sanity:40,receipts:0};
    });
  for(const mode of ['self','foreign-actor','invalid-actor'])
    probe('R4 rejected semantic begin preserves existing actor/recipient holds and other leader: '+mode,()=>{
      const x=rig();x.rt.state.players.c.classId='profession-91';
      x.rt.state.objective.roles={harmless:'hall'};
      x.send('begin',{role:'harmless',holdId:'a-other',seq:1},'a-other');
      x.send('begin',{role:'harmless',holdId:'b-other',seq:1},'b-other','b');
      x.send('begin',{role:'pastoral-care:b',holdId:'c-hold',seq:1},'c-begin','c');
      const a=x.rt.state.objective.holds.a,b=x.rt.state.objective.holds.b,c=x.rt.state.objective.holds.c;
      if(mode==='foreign-actor')x.rt.state.players.a.physicalRoomId='foreign';
      if(mode==='invalid-actor')x.rt.state.players.a.classId='profession-1';
      const failure=error(()=>x.begin(mode==='self'?'a':'b',{holdId:'rejected',seq:2},'rejected'));assert.ok(failure);
      assert.equal(x.rt.state.objective.holds.a,a);assert.equal(x.rt.state.objective.holds.b,b);assert.equal(x.rt.state.objective.holds.c,c);
      assert.equal(x.rt.inputWatermarks.a,1);assert.equal(x.rt.seen.has('a:rejected'),false);
      for(const at of [2000,3000,4000]){x.set(at);for(const [actor,h] of [['a',{holdId:'a-other',seq:1}],['b',{holdId:'b-other',seq:1}],['c',{holdId:'c-hold',seq:1}]])x.send('renew',h,undefined,actor);}
      x.send('confirm',{holdId:'c-hold',seq:1},'c-paid','c');assert.equal(x.rt.state.players.b.sanity,50);
      return {failure,actorHoldPreserved:true,recipientHoldPreserved:true,otherLeaderCompleted:true,sanity:50};
    });
  for(const mode of ['setup-throw','clock-throw','begin-throw'])
    probe('R4 provisional cleanup and fresh retry: '+mode,()=>{
      const x=rig(),setup=Module.setup,begin=Module.begin;
      if(mode==='setup-throw')Module.setup=()=>{throw Error('injected setup failure');};
      if(mode==='begin-throw')Module.begin=()=>{throw Error('injected begin failure');};
      if(mode==='clock-throw')x.rt.now=()=>{if(x.rt.state.objective.holds.a)throw Error('injected clock failure');return 1000;};
      let failure;
      try{failure=error(()=>x.begin());}finally{Module.setup=setup;Module.begin=begin;x.rt.now=()=>x.now;}
      assert.ok(failure);zero(x);assert.equal(x.rt.state.objective.holds.a,undefined);assert.equal(x.rt.inputWatermarks.a,1);
      assert.equal(x.rt.seen.has('a:begin'),false);assert.throws(()=>x.begin('b',x.h,'reuse'),/Stale input/);
      x.send('confirm',x.h,'unaccepted-confirm');zero(x);
      const fresh={holdId:'fresh',seq:2};x.begin('b',fresh,'fresh-begin');
      for(const at of [2000,3000,4000]){x.set(at);x.send('renew',fresh);}
      x.send('confirm',fresh,'fresh-paid');assert.equal(x.rt.state.players.b.sanity,50);save(x);
      return {failure,provisionalRemoved:true,reusedInputRejected:true,freshCompleted:true,sanity:50};
    });
  probe('R2/R4 consumed input before first module setup survives checkpoint',()=>{
    const evidence=[];
    for(const mode of ['setup-throw','construction-clock']){
      const x=rig(),setup=Module.setup;let failure;
      if(mode==='setup-throw')Module.setup=()=>{throw Error('injected first setup failure');};
      else x.rt.now=()=>{if(x.rt.inputWatermarks.a===1)throw Error('injected construction clock failure');return 1000;};
      try{failure=error(()=>x.begin());}finally{Module.setup=setup;x.rt.now=()=>x.now;}
      assert.ok(failure);zero(x);assert.equal(x.rt.state.objective.holds.a,undefined);assert.equal(x.rt.inputWatermarks.a,1);
      let restoredAt=1000;
      const saved=save(x),rt=Checkpoint.unpack(saved,{now:()=>restoredAt}).runtime;for(const id of ['a','b','c'])rt.join(id);
      const restoredWatermarkBeforeReuse=rt.inputWatermarks.a??null;
      const reuseFailure=error(()=>rt.command(x.cmd('begin',{role:'pastoral-care:b',holdId:'post-save-reuse',seq:1},'post-save-reuse')));
      if(!reuseFailure){for(const at of [2000,3000,4000]){restoredAt=at;rt.command(x.cmd('renew',{holdId:'post-save-reuse',seq:1},'restored-renew-'+at));}rt.command(x.cmd('confirm',{holdId:'post-save-reuse',seq:1},'restored-paid'));}
      const observation={mode,failure,moduleLedgerPresent:x.rt.state.professionFaithLeader!==undefined,savedRecordPresent:saved.faithLeader!==undefined,consumedWatermark:1,restoredWatermarkBeforeReuse,reuseFailure,sanityAfterReuse:rt.state.players.b.sanity,receiptsAfterReuse:rt.state.professionFaithLeader?.receipts.length||0};
      evidence.push(observation);console.log(JSON.stringify({kind:'first-setup-watermark-observation',...observation}));
    }
    fs.writeFileSync(path.join(__dirname,'first-setup-watermark-observations.json'),JSON.stringify(evidence,null,2));
    assert.ok(evidence.every(e=>e.reuseFailure),'consumed first input must remain stale after save/restore');return evidence;
  });
  probe('R2 completed provenance replay, tampering and historic sanity',()=>{
    const x=rig();x.complete();x.rt.state.players.b.sanity=12;const saved=save(x);
    const rt=Checkpoint.unpack(saved,{now:()=>4000}).runtime;for(const id of ['a','b','c'])rt.join(id);
    rt.command(x.cmd('confirm',x.h,'paid'));assert.equal(rt.state.players.b.sanity,12);assert.deepEqual(rt.state.objective.holds,{});
    const tamper=[r=>{r.faithLeader.completed[0].confirm.commandId='different';},r=>{r.faithLeader.watermarks.a=0;},r=>{r.seen=r.seen.filter(([k])=>k!=='a:begin');},r=>{r.seen=r.seen.filter(([k])=>k!=='a:paid');},r=>{r.faithLeader.completed.push(r.faithLeader.completed[0]);}];
    const rejections=tamper.map(change=>{const r=structuredClone(saved);change(r);const failure=error(()=>Checkpoint.validate(r));assert.ok(failure);return failure;});
    return {sanity:12,restoredHolds:{},tamperRejections:rejections};
  });
  probe('R4 ordinary lost begin response retains accepted gesture and paid replay',()=>{
    const x=rig(),snap=x.rt.snapshot;
    x.rt.snapshot=()=>{throw Error('response lost');};assert.throws(()=>x.begin(),/response lost/);assert.equal(x.rt.seen.has('a:begin'),true);
    x.rt.snapshot=snap;x.begin();x.advance(4000);x.send('confirm',x.h,'paid');x.send('confirm',x.h,'paid');
    assert.equal(x.rt.state.players.b.sanity,50);assert.equal(receiptCount(x),1);save(x);return {sanity:50,receipts:1};
  });
  for(const paid of [false,true])probe('future campaign phase archive remains unimplemented; paid='+paid,()=>{
    const x=rig();if(paid)x.complete();else x.begin();x.rt.state.phaseId='phase-2';x.rt.tick();Faith.clearPending(x.rt);
    const checkpointFailure=error(()=>Checkpoint.pack(x.entry()));assert.ok(checkpointFailure);assert.equal(receiptCount(x),paid?1:0);
    return {checkpointFailure,receiptCount:receiptCount(x),sanity:x.rt.state.players.b.sanity,classification:'remaining future campaign integration; retain history, no silent deletion'};
  });
}finally{C.professions.splice(C.professions.indexOf(fixture),1);}
assert.deepEqual(hashes(),manifest.files);
fs.writeFileSync(path.join(__dirname,'recheck-results.json'),JSON.stringify({at:new Date().toISOString(),hashes:hashes(),results},null,2));
