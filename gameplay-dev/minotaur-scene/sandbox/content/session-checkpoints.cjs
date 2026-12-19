'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./catalog.cjs'),S=require('./storage.cjs'),P=require('./progression.cjs'),{layouts,validateRoom}=require('../contract.cjs');
const {ContentRuntime}=require('./runtime.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function rulesHash(){return hash({catalog:{items:C.itemTypes,scenarios:C.scenarios,professions:C.professions},tiers:P.DATA,informationContract:'profession-information/1',truthRevealContract:require('./truth-reveal-items.json').version,trackingContract:require('./profession-tracking.json').schema,spatialContract:require('./spatial-items.json').schema,playerSupportContract:require('./player-support-items.json').schema,fishermanContract:require('./profession-fisherman.json').schema,queenVentContract:require('./queen-vent-ward.json').schema,garmentWardContract:require('./garment-ward-items.json').schema,draculaMirrorContract:require('./dracula-mirror-ritual.json').schema,crossingWardContract:require('./crossing-ward-items.json').version,floodRiseWarningContract:require('./flood-rise-warning.json'),hauntFinalesContract:require('./haunt-finales.json'),hauntFinalesWave2Contract:require('./haunt-finales-wave2.json'),monsterControlContract:require('./monster-control-items.json').schema,combatMealContract:require('./combat-and-meal-items.json'),tacticalWardContract:require('./tactical-ward-items.json'),arsenalContract:require('./arsenal-items.json'),lureCeasefireContract:require('./lure-ceasefire-items.json'),bondUtilityContract:require('./bond-utility-items.json'),sacredWardContract:require('./sacred-ward-items.json'),relicCounterContract:require('./relic-counter-items.json'),folkArsenalContract:require('./folk-arsenal-items.json'),ritualBlessingContract:require('./ritual-blessing-items.json'),mysticCharmContract:require('./mystic-charm-items.json'),professionWave4Contract:require('./profession-wave4.json'),occultAstralContract:require('./occult-astral-items.cjs').DATA,scienceFringeContract:require('./science-fringe-items.cjs').DATA,professionWave5Contract:require('./profession-wave5.cjs').DATA,communityEverydayContract:require('./community-everyday-items.cjs').DATA,professionWave6aContract:require('./profession-wave6a.cjs').DATA,professionWave6bContract:require('./profession-wave6b.cjs').DATA});}
function finiteJSON(value,depth=0){if(depth>35)throw Error('Checkpoint nesting limit');if(typeof value==='number'&&!Number.isFinite(value))throw Error('Non-finite checkpoint number');if(value&&typeof value==='object')for(const [key,v] of Object.entries(value)){if(['__proto__','prototype','constructor'].includes(key))throw Error('Forbidden checkpoint key');finiteJSON(v,depth+1);}}
function pack(entry){
  const rt=entry.runtime;rt.tick();finiteJSON(rt.state);finiteJSON(rt.room);finiteJSON(rt.layout);
  const record={schema:'haunt-session-checkpoint/1',rulesHash:rulesHash(),savedAt:rt.now(),opened:entry.opened,room:clone(rt.room),layout:clone(rt.layout),state:clone(rt.state),revision:rt.revision,seen:[...rt.seen],terminalSeen:[...rt.terminalSeen],tokens:[...entry.tokens],dressing:entry.dressing||null,dressingCatalog:entry.dressingCatalog||null};
  const faithLeader=require('./profession-faith-leader-runtime.cjs').exportCheckpoint(rt,record.savedAt);if(faithLeader!==undefined)record.faithLeader=faithLeader;
  if(rt.state.scenarioId==='H6-01.dracula'&&rt.state.lifecycle==='RUNNING')record.draculaMirror=require('./dracula-mirror-runtime.cjs').exportCheckpoint(rt,record.savedAt);finiteJSON(record);return record;
}
function validate(r){
  if(!r||r.schema!=='haunt-session-checkpoint/1'||r.rulesHash!==rulesHash())throw Error('Checkpoint schema or rules changed');
  finiteJSON(r);
  const base=layouts.find(x=>x.roomId===r.room?.roomId);if(!base)throw Error('Unknown checkpoint room');validateRoom(r.room,base);S.validate(r.layout,r.room);
  const s=r.state;if(!s||s.roomId!==r.room.roomId||s.frameId!==r.room.frameId||s.roomRevision!==r.room.revision||s.itemLayoutRevision!==r.layout.revision||s.catalogVersion!==C.VERSION||!C.scenarios.some(x=>x.id===s.scenarioId))throw Error('Checkpoint spatial or catalog mismatch');
  if(!Number.isSafeInteger(s.generation)||s.generation<1||!['READY','RUNNING','COMPLETE','FAILED','STOPPED'].includes(s.lifecycle)||typeof s.id!=='string'||!s.id.length)throw Error('Invalid checkpoint run');
  if(!s.objective||typeof s.objective.holds!=='object'||!Array.isArray(s.events)||s.events.length>500||!Number.isFinite(r.savedAt)||!Number.isFinite(r.opened)||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('Invalid checkpoint state');
  require('./web-haunts.cjs').validateCheckpoint(s,r.room);
  if(s.truthRevealItems!==undefined)require('./truth-reveal-items.cjs').validateState(s.truthRevealItems);
  if(s.professionInformation)require('./profession-information.cjs').validateState(s.professionInformation);
  if(s.professionTracking!==undefined&&!require('./profession-tracking.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.professionTracking))throw Error('Invalid Hunter tracking checkpoint');
  if(s.spatialItemsI007!==undefined&&!require('./spatial-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.spatialItemsI007))throw Error('Invalid spatial item checkpoint');
  if(s.playerSupportI008!==undefined&&!require('./player-support-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.playerSupportI008))throw Error('Invalid player support checkpoint');
  if(s.garmentWardItems!==undefined)require('./garment-ward-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.garmentWardItems);
  if(s.crossingWardItemsI010!==undefined&&!require('./crossing-ward-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.crossingWardItemsI010))throw Error('Invalid crossing ward checkpoint');
  if(s[require('./monster-control-items.cjs').STORE_KEY]!==undefined)require('./monster-control-runtime.cjs').validateCheckpoint(s,r.room,new Map(r.seen),r.savedAt);
  if(s[require('./combat-and-meal-items.cjs').STORE_KEY]!==undefined)require('./combat-and-meal-items.cjs').validateState(s[require('./combat-and-meal-items.cjs').STORE_KEY]);
  if(s[require('./tactical-ward-items.cjs').STORE_KEY]!==undefined)require('./tactical-ward-items.cjs').validateState(s[require('./tactical-ward-items.cjs').STORE_KEY]);
  if(s[require('./arsenal-items.cjs').STORE_KEY]!==undefined)require('./arsenal-items.cjs').validateState(s[require('./arsenal-items.cjs').STORE_KEY]);
  if(s[require('./lure-ceasefire-items.cjs').STORE_KEY]!==undefined)require('./lure-ceasefire-items.cjs').validateState(s[require('./lure-ceasefire-items.cjs').STORE_KEY]);
  if(s[require('./bond-utility-items.cjs').STORE_KEY]!==undefined)require('./bond-utility-items.cjs').validateState(s[require('./bond-utility-items.cjs').STORE_KEY]);
  if(s[require('./sacred-ward-items.cjs').STORE_KEY]!==undefined)require('./sacred-ward-items.cjs').validateState(s[require('./sacred-ward-items.cjs').STORE_KEY]);
  if(s[require('./relic-counter-items.cjs').STORE_KEY]!==undefined)require('./relic-counter-items.cjs').validateState(s[require('./relic-counter-items.cjs').STORE_KEY]);
  if(s[require('./folk-arsenal-items.cjs').STORE_KEY]!==undefined)require('./folk-arsenal-items.cjs').validateState(s[require('./folk-arsenal-items.cjs').STORE_KEY]);
  if(s[require('./ritual-blessing-items.cjs').STORE_KEY]!==undefined)require('./ritual-blessing-items.cjs').validateState(s[require('./ritual-blessing-items.cjs').STORE_KEY]);
  if(s[require('./mystic-charm-items.cjs').STORE_KEY]!==undefined)require('./mystic-charm-items.cjs').validateState(s[require('./mystic-charm-items.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s[require('./profession-wave4.cjs').STORE_KEY]!==undefined)require('./profession-wave4.cjs').validateState(s[require('./profession-wave4.cjs').STORE_KEY]);
  if(s[require('./occult-astral-items.cjs').STORE_KEY]!==undefined)require('./occult-astral-items.cjs').validateState(s[require('./occult-astral-items.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s[require('./science-fringe-items.cjs').STORE_KEY]!==undefined)require('./science-fringe-items.cjs').validateState(s[require('./science-fringe-items.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s[require('./profession-wave5.cjs').STORE_KEY]!==undefined)require('./profession-wave5.cjs').validateState(s[require('./profession-wave5.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s[require('./community-everyday-items.cjs').STORE_KEY]!==undefined){const ce=s[require('./community-everyday-items.cjs').STORE_KEY];require('./community-everyday-items.cjs').validateState(ce,{state:s,room:r.room,now:()=>r.savedAt});for(const listKey of ['timed','readings'])for(const entry of ce[listKey]||[])if(!C.itemDefinition(entry.sourceId))throw Error(`Excluded item ${entry.sourceId} is not allowed in session checkpoint`);}
  if(s[require('./profession-wave6a.cjs').STORE_KEY]!==undefined)require('./profession-wave6a.cjs').validateState(s[require('./profession-wave6a.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s[require('./profession-wave6b.cjs').STORE_KEY]!==undefined)require('./profession-wave6b.cjs').validateState(s[require('./profession-wave6b.cjs').STORE_KEY],{state:s,room:r.room,now:()=>r.savedAt});
  if(s.professionFisherman!==undefined){
    const F=require('./profession-fisherman.cjs');F.validateState(s,r.savedAt);
    for(const rest of Object.values(s.professionFisherman.rests)){const p=s.players?.[rest.actorId];if(!p||p.classId!=='profession-38'||p.professionTier!==rest.tier||p.nodeRole!==rest.nodeRole||rest.roundKey!==F.resolveRoundKey(s)||!p.connected||p.health<=0||s.lifecycle!=='RUNNING'||s.professionFisherman.completed.some(x=>x.actorId===p.id&&x.roundKey===rest.roundKey))throw Error('Invalid Fisherman checkpoint binding');}
    if(s.professionFisherman.completed.some(x=>!s.players?.[x.actorId]))throw Error('Invalid Fisherman completion actor');
  }
  const players=Object.values(s.players||{});if(players.length>8)throw Error('Checkpoint party limit');
  if(!s.items||Object.keys(s.items).length!==C.instanceIds.length)throw Error('Checkpoint item roster changed');
  for(const p of players){
    if(s.players[p.id]!==p||!/^[A-Za-z0-9_-]{1,40}$/.test(p.id)||!C.roles.includes(p.nodeRole)||!C.professions.some(x=>x.id===p.classId)||!Array.isArray(p.inventory)||new Set(p.inventory).size!==p.inventory.length)throw Error('Invalid checkpoint participant');
    if(![p.health,p.sanity,p.coins].every(Number.isFinite)||p.health<0||p.health>100||p.sanity<0||p.sanity>100||p.coins<0)throw Error('Invalid checkpoint stats');
    if(p.profileSource!=='lab-fixture')throw Error('Only isolated lab profiles may be saved by this route');
    P.deserializeProgression(p.progression);
    if(![1,2,3].includes(p.professionTier)||!C.professions.find(c=>c.id===p.classId)?.availableTiers.includes(p.professionTier)||p.professionTier>P.effectTier(p.progression,p.classId))throw Error('Invalid checkpoint tier');
    for(const id of p.inventory)if(s.items[id]?.owner!==p.id)throw Error('Checkpoint inventory owner mismatch');
  }
  for(const definition of C.instanceIds){const it=s.items[definition.id],type=C.itemDefinition(definition.typeId);if(!it||it.id!==definition.id||it.typeId!==definition.typeId||!C.roles.includes(it.nodeRole)||!Number.isInteger(it.uses)||it.uses<0||it.uses>type.uses||typeof it.spent!=='boolean'||it.spent!==(it.uses===0)||!Number.isFinite(it.readyAt)||it.owner!==null&&(!s.players[it.owner]||!s.players[it.owner].inventory.includes(it.id)))throw Error('Invalid checkpoint item');}
  for(const [name,max]of [['seen',4096],['terminalSeen',64]]){
    if(!Array.isArray(r[name])||r[name].length>max||new Map(r[name]).size!==r[name].length)throw Error('Invalid checkpoint retry ledger');
    for(const pair of r[name]){if(!Array.isArray(pair)||pair.length!==2||pair.some(x=>typeof x!=='string'))throw Error('Invalid checkpoint retry record');const c=JSON.parse(pair[1]);if(c.generation!==s.generation||!s.players[c.actor]||`${c.actor}:${c.commandId}`!==pair[0])throw Error('Checkpoint retry identity mismatch');}
  }
  require('./profession-faith-leader-runtime.cjs').validateCheckpoint(s,r.room,r.faithLeader,new Map(r.seen),r.savedAt);
  if(!Array.isArray(r.tokens)||r.tokens.length!==players.length||new Map(r.tokens).size!==r.tokens.length||new Set(r.tokens.map(x=>x[1]?.actor)).size!==players.length)throw Error('Invalid checkpoint credentials');
  for(const [token,c]of r.tokens)if(!/^[0-9a-f]{48}$/.test(token)||!s.players[c.actor]||!Number.isSafeInteger(c.epoch)||c.epoch<1)throw Error('Invalid checkpoint credential');
  if(s.scenarioId==='H6-01.dracula'&&s.lifecycle==='RUNNING'){if(!r.draculaMirror)throw Error('Missing Dracula checkpoint');require('./dracula-mirror-runtime.cjs').validateCheckpoint(s,r.room,r.draculaMirror,new Map(r.seen),r.savedAt);}else if(r.draculaMirror!==undefined)throw Error('Unexpected Dracula checkpoint');
  return r;
}
function unpack(record,{now=()=>Date.now()}={}){
  finiteJSON(record);const r=validate(clone(record)),rt=new ContentRuntime({room:r.room,layout:r.layout,now});
  rt.state=r.state;rt.revision=r.revision;rt.seen=new Map(r.seen);rt.terminalSeen=new Map(r.terminalSeen);rt.inputWatermarks={};
  // Input cannot remain held across process death. Absolute clocks continue;
  // resume never refunds charges, consumed abilities, or expired effects.
  for(const p of Object.values(rt.state.players)){p.connected=false;rt.cancel(p.id,{suppressConsequences:true});}
  if(rt.state.professionFisherman)require('./profession-fisherman.cjs').temporaryClear(rt.state);
  if(r.draculaMirror)require('./dracula-mirror-runtime.cjs').restoreCheckpoint(rt,r.draculaMirror,r.savedAt);
  if(r.faithLeader)require('./profession-faith-leader-runtime.cjs').restoreCheckpoint(rt,r.faithLeader,r.savedAt);
  if(rt.state[require('./monster-control-items.cjs').STORE_KEY]!==undefined)require('./monster-control-runtime.cjs').restoreCheckpoint(rt,r.savedAt);
  const tokens=new Map(r.tokens.map(([token,c])=>[token,{...c,lastSeen:0}]));
  rt.event('checkpoint-restored',null,{savedAt:r.savedAt});rt.tick();
  return {runtime:rt,tokens,opened:r.opened,dressing:r.dressing,dressingCatalog:r.dressingCatalog};
}
function fileFor(root,id){if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Invalid checkpoint ID');const dir=path.resolve(root,'content','checkpoints');return path.join(dir,id+'.json');}
function save(root,entry){const r=pack(entry);validate(r);const file=fileFor(root,r.state.id);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(temp,JSON.stringify(r),{flag:'wx',mode:0o600});fs.renameSync(temp,file);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}return{savedAt:r.savedAt,runId:r.state.id};}
function load(root,id,{now=()=>Date.now(),maxAgeMs=3600000}={}){const file=fileFor(root,id);let raw;try{if(fs.statSync(file).size>2*1024*1024)throw Error('Checkpoint exceeds size limit');raw=fs.readFileSync(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}const r=JSON.parse(raw);if(now()-r.opened>maxAgeMs)return null;const entry=unpack(r,{now});if(entry.runtime.state.id!==id)throw Error('Checkpoint ID mismatch');return entry;}
module.exports={pack,validate,unpack,save,load,rulesHash};
