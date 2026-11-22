'use strict';
// Trusted synchronous API: applyWard(rt,{actorId,doorActorId,itemId}) -> opaque receipt;
// observe(rt,receipt) immediately before and after every hold/participant/phase mutation; confirm(rt,receipt)
// calls rt.tick() first, then samples and validates one final instant. reset(rt) revokes.
// No receipt is serialized; callers must use the command retry ledger and observe every
// transition, including begin/renew/release, movement, status, disconnect and STOP.
const Data=require('./queen-vent-ward.json');
(function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}})(Data);
const {layouts}=require('../contract.cjs');
const fixtures=require('./web-haunt-definitions.json').devFixtures;
const approved=new Map(layouts.map(x=>[x.roomId,{schema:x.schemaVersion,frame:x.frameId,graph:JSON.stringify(x.graph),placements:JSON.stringify(x.placements)}]));
const active=new WeakMap(), receipts=new WeakMap(), clocks=new WeakMap(), epochs=new WeakMap();
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const fail=s=>{throw Error(s);};
function identity(s){const ext=s.extensions;let c;if(ext&&own(ext,'campaign'))c=ext.campaign;else if(own(s,'campaign'))c=s.campaign;else return [s.id,s.phaseId??s.id];if(!c||typeof c.runId!=='string'||!c.runId||typeof c.phaseId!=='string'||!c.phaseId)return null;return [c.runId,c.phaseId];}
function context(rt){
 const s=rt?.state,r=rt?.room,w=s?.extensions?.webHaunts,f=fixtures.find(x=>x.fixtureId===w?.fixtureId),a=approved.get(r?.roomId),id=s&&identity(s);let graph,placements;
 try{graph=JSON.stringify(r?.graph);placements=JSON.stringify(r?.placements);}catch{return null;}
 if(!s||s.lifecycle!=='RUNNING'||s.scenarioId!==Data.scenario||!Number.isSafeInteger(s.generation)||s.generation<1||typeof s.id!=='string'||!s.id||!id||!a||!f||!f.fixtureOnly||!f.simulated||s.extensions?.webHauntFixtureId!==f.fixtureId||w.status!=='ACTIVE'||w.phase!==1||w.roomId!==r.roomId||f.roomId!==r.roomId||s.roomId!==r.roomId||s.physicalRoomId!==undefined&&s.physicalRoomId!==r.roomId||r.schemaVersion!==a.schema||r.frameId!==a.frame||s.frameId!==r.frameId||!Number.isSafeInteger(r.revision)||r.revision<0||s.roomRevision!==r.revision||graph!==a.graph||placements!==a.placements)return null;
 for(const role of [Data.vent,Data.door]){const anchor=r.anchors?.find(x=>x.id===role);if(!anchor||JSON.stringify(anchor.position)!==JSON.stringify(f.nodes[role])||r.placements?.[role]!==role)return null;}
 return {s,r,w,f,id};
}
function clock(rt,s){const now=rt.now?.(),previous=clocks.get(rt);if(!Number.isSafeInteger(now)||now<0||previous?.s===s&&now<previous.now)return null;clocks.set(rt,{s,now});return now;}
function player(ctx,id,node){const p=ctx.s.players?.[id];return p&&p.id===id&&p.connected===true&&Number.isFinite(p.health)&&p.health>0&&p.nodeRole===node&&ctx.w.participants?.[id]?.status==='FREE'&&[p.roomId,p.physicalRoomId].every(v=>v===undefined||v===ctx.r.roomId)?p:null;}
function invalidate(rt,a){a.valid=false;if(active.get(rt)===a)active.delete(rt);}
function paymentSnapshot(c,actorId,doorActorId,itemId){
 const {s,r,w}=c,a=s.players?.[actorId],b=s.players?.[doorActorId],item=s.items?.[itemId],d=Object.getOwnPropertyDescriptor(w,'ventSealCompleted');
 return JSON.stringify([s.id,s.generation,s.scenarioId,s.roomId,s.physicalRoomId,s.frameId,s.roomRevision,s.extensions?.webHauntFixtureId,r.roomId,r.schemaVersion,r.frameId,r.revision,w.schema,w.scenarioId,w.branch,w.fixtureId,w.roomId,w.status,w.phase,w.ventSealCompleted,s.objective?.roles?.['vent-seal'],s.objective?.roles?.['queen-door'],a&&[a.id,a.connected,a.health,a.sanity,a.nodeRole,a.roomId,a.physicalRoomId,a.inventory],b&&[b.id,b.connected,b.health,b.nodeRole,b.roomId,b.physicalRoomId],item&&[item.id,item.typeId,item.owner,item.uses,item.spent,item.readyAt],w.participants?.[actorId]?.status,w.participants?.[doorActorId]?.status,d?{data:own(d,'value'),value:d.value,writable:d.writable,configurable:d.configurable,enumerable:d.enumerable}:null]);
}
function applyWard(rt,{actorId,doorActorId,itemId}={}){
 const ctx=context(rt);if(!ctx)fail('Queen fixture unavailable');
 const snapshot=paymentSnapshot(ctx,actorId,doorActorId,itemId),objectiveBefore=ctx.s.objective,rolesBefore=objectiveBefore?.roles,extensionsBefore=ctx.s.extensions,playersBefore=ctx.s.players,participantsBefore=ctx.w.participants;
 const epoch=epochs.get(rt)||0,actorBefore=ctx.s.players?.[actorId],doorBefore=ctx.s.players?.[doorActorId],itemMapBefore=ctx.s.items,itemBefore=itemMapBefore?.[itemId],sealerStatus=ctx.w.participants?.[actorId],doorStatus=ctx.w.participants?.[doorActorId];
 if(active.has(rt))fail('An attempt is already armed');
 const now=clock(rt,ctx.s);if(now===null)fail('Invalid clock');
 const current=context(rt);
 if(!current||current.s!==ctx.s||current.r!==ctx.r||current.w!==ctx.w||current.f!==ctx.f||paymentSnapshot(current,actorId,doorActorId,itemId)!==snapshot||current.s.objective!==objectiveBefore||current.s.objective?.roles!==rolesBefore||current.s.extensions!==extensionsBefore||current.s.players!==playersBefore||current.w.participants!==participantsBefore||current.id[0]!==ctx.id[0]||current.id[1]!==ctx.id[1]||(epochs.get(rt)||0)!==epoch||active.has(rt)||current.s.players?.[actorId]!==actorBefore||current.s.players?.[doorActorId]!==doorBefore||current.s.items!==itemMapBefore||current.s.items?.[itemId]!==itemBefore||current.w.participants?.[actorId]!==sealerStatus||current.w.participants?.[doorActorId]!==doorStatus)fail('Queen payment context changed');
 if(typeof actorId!=='string'||typeof doorActorId!=='string'||actorId===doorActorId||!player(ctx,actorId,Data.vent)||!player(ctx,doorActorId,Data.door))fail('Two distinct free participants at vent and door required');
 if(active.has(rt))fail('An attempt is already armed');
 const actor=ctx.s.players[actorId],item=ctx.s.items?.[itemId],def=own(Data.items,item?.typeId)?Data.items[item.typeId]:null;
 if(!def||item?.id!==itemId||item.owner!==actorId||!actor.inventory?.includes(itemId)||!Number.isSafeInteger(item.uses)||item.uses<1||item.spent!==false||!Number.isSafeInteger(item.readyAt??0)||now<(item.readyAt??0)||!Number.isFinite(actor.sanity)||actor.sanity<def.sanityCost||!Number.isSafeInteger(now+def.cooldownMs))fail('Invalid item, stock, cooldown, or Sanity');
 for(const [obj,key] of [[actor,'sanity'],[item,'uses'],[item,'spent'],[item,'readyAt']]){const d=Object.getOwnPropertyDescriptor(obj,key);if(d?!('value' in d&&d.writable):!Object.isExtensible(obj))fail('Resource is not writable');}
 const token=Object.freeze({}),record={rt,...ctx,sealer:actor,doorPlayer:ctx.s.players[doorActorId],sealerStatus:ctx.w.participants[actorId],doorStatus:ctx.w.participants[doorActorId],itemMap:ctx.s.items,stateId:ctx.s.id,scenarioId:ctx.s.scenarioId,generation:ctx.s.generation,actorId,doorActorId,itemId,item,typeId:item.typeId,at:now,lastNow:now,valid:true,holds:{},completed:false};
 // No external callback occurs between validation and mutation; retry is the caller's command ledger.
 const old={sanity:actor.sanity,uses:item.uses,spent:item.spent,readyAt:item.readyAt,hadReady:own(item,'readyAt')};
 try{actor.sanity-=def.sanityCost;item.uses--;item.spent=item.uses===0;item.readyAt=now+def.cooldownMs;}
 catch(error){actor.sanity=old.sanity;try{item.uses=old.uses;item.spent=old.spent;if(old.hadReady)item.readyAt=old.readyAt;else delete item.readyAt;}catch{}throw error;}
 receipts.set(token,record);active.set(rt,record);return token;
}
function validContext(rt,a){const c=context(rt);return c&&c.s===a.s&&c.r===a.r&&c.w===a.w&&c.f===a.f&&c.s.generation===a.generation&&c.s.id===a.stateId&&c.s.scenarioId===a.scenarioId&&c.id[0]===a.id[0]&&c.id[1]===a.id[1]&&c.s.items===a.itemMap&&c.s.items?.[a.itemId]===a.item&&a.item.id===a.itemId&&a.item.typeId===a.typeId&&c.s.players?.[a.actorId]===a.sealer&&c.s.players?.[a.doorActorId]===a.doorPlayer&&c.w.participants?.[a.actorId]===a.sealerStatus&&c.w.participants?.[a.doorActorId]===a.doorStatus&&player(c,a.actorId,Data.vent)&&player(c,a.doorActorId,Data.door)?c:null;}
function holdValid(h,id,role,node,now){return !!h&&h.actor===id&&h.role===role&&h.nodeRole===node&&typeof h.holdId==='string'&&h.holdId.length>0&&Number.isSafeInteger(h.seq)&&h.seq>0&&Number.isSafeInteger(h.startedAt)&&h.startedAt>=0&&Number.isSafeInteger(h.lastAt)&&h.lastAt>=h.startedAt&&h.lastAt<=now&&now-h.lastAt<1500;}
function inspect(rt,token){const a=receipts.get(token);if(!a||a.rt!==rt||!a.valid||active.get(rt)!==a||a.completed)return null;const c=validContext(rt,a);if(!c){invalidate(rt,a);return null;}const now=clock(rt,c.s);if(now===null||now<a.lastNow||!a.valid||active.get(rt)!==a||receipts.get(token)!==a||!validContext(rt,a)){invalidate(rt,a);return null;}a.lastNow=now;
 for(const [id,role,node] of [[a.actorId,'vent-seal',Data.vent],[a.doorActorId,'queen-door',Data.door]]){const h=c.s.objective?.holds?.[id],prior=a.holds[id];if(!h){if(prior){invalidate(rt,a);return null;}continue;}if(!holdValid(h,id,role,node,now)||prior&&(prior.object!==h||prior.holdId!==h.holdId||prior.seq!==h.seq||prior.startedAt!==h.startedAt||h.lastAt<prior.lastAt||h.lastAt-prior.lastAt>=1500)){invalidate(rt,a);return null;}a.holds[id]={object:h,holdId:h.holdId,seq:h.seq,startedAt:h.startedAt,lastAt:h.lastAt};}
 const h=a.holds[a.actorId],d=a.holds[a.doorActorId];return {a,now,ready:!!h&&!!d,startedAt:h&&d?Math.max(a.at,h.startedAt,d.startedAt):null};}
function observe(rt,token){const x=inspect(rt,token);return !!x;}
function confirm(rt,token){const a=receipts.get(token);if(!a||a.rt!==rt||!a.valid||active.get(rt)!==a||a.completed)return false;if(typeof rt?.tick==='function')rt.tick();const x=inspect(rt,token);if(!x||!x.ready||x.now-x.startedAt<Data.sealDurationMs)return false;x.a.completed=true;invalidate(rt,x.a);return true;}
function reset(rt){epochs.set(rt,(epochs.get(rt)||0)+1);const a=active.get(rt);if(a)invalidate(rt,a);return true;}
module.exports={DATA:Data,applyWard,observe,confirm,reset};
