'use strict';
const ProfessionRuntime=require('./professions.cjs');
const scenarios = [
  { id:'H6-02.light-ritual', source:'S-BOSS H6', status:'DESIGN DRAFT', title:'Light the Ritual', durationMs:3000, roles:{vent:'mouth'}, swarmAI:false },
  { id:'H7-01.three-seals', source:'S-BOSS H7', status:'DESIGN DRAFT', title:'Three Seals', durationMs:5000, roles:{'seal-a':'hall-fork','seal-b':'corner-b','seal-c':'tribute-door'}, collective:true },
  { id:'H9-01.name-and-wards', source:'S-BOSS H9', status:'DESIGN DRAFT', title:'Name and Wards', durationMs:2000, roles:{'fragment-1':'hall','fragment-2':'corner-a','fragment-3':'corner-b','ward-door':'tribute-door','ward-mirror':'spine',sage:'mouth'} },
  ...require('./extra-haunts.cjs').scenarios,
  ...require('./robot-catalog.cjs').scenarios,
  ...require('./haunt-handlers.cjs').scenarios.map(s=>({...s,title:({'H3-03':'The Moult','H4-01':'Seance Banish','H4-02':'Cut the Noose'})[s.sourceHauntId],source:`S-BOSS ${s.sourceHauntId}`,sourceRef:s.source})),
  {id:'H3-01.the-queen',sourceHauntId:'H3-01',source:'S-BOSS H3; space-axis L60/L105',status:'DESIGN DRAFT',title:'The Queen: Vent Seal',minPlayers:2,durationMs:5000,roles:{'vent-seal':'mouth','queen-door':'tribute-door'},instructions:'One player applies Holy Water or Zamzam Water at mouth, choosing a teammate at tribute-door. Both hold their roles together for 5 seconds to seal the vent.',limits:'This simulated slice covers the vent seal. Later phases and the survival timer are unavailable.'},
  {id:'H6-01.dracula',sourceHauntId:'H6-01',source:'gap-lane-02:336',status:'DESIGN DRAFT',title:'Dracula: Mirror Banish',minPlayers:1,durationMs:2000,roles:{'dracula-mirror-vertical':'spine'},instructions:'At the simulated mirror at spine, apply Holy Water and hold the Crucifix upright for 2 seconds. Either order works.',limits:'Mirror banish only. The DRAFT 20-minute dawn alternative and the full Dracula encounter are unavailable.'},
  ...require('./haunt-finales.cjs').scenarios
];
const professions = [
  {id:'profession-1',sourceId:1,name:'Karen',status:'LOCKED',capacity:4,effect:'Capacity 4; cannot voluntarily drop acquired items.'},
  {id:'profession-4',sourceId:4,name:'Locksmith',status:'PROPOSED',effect:'Eligible individual new-slice holds take 90% duration; not Three Seals or protected revive.'},
  {id:'profession-5',sourceId:5,name:'Tattoo Artist',status:'PROPOSED',effect:'Absorbs first 10 Health damage per session as a pool.'},
  {id:'profession-6',sourceId:6,name:'Mortician',status:'PROPOSED',effect:'Reduces self Sanity damage by 10.'},
  {id:'profession-69',sourceId:69,name:'Entrepreneur',status:'LOCKED T1',effect:'+10 coins on first successful discovery of each item.'},
  {id:'profession-70',sourceId:70,name:'Investor',status:'LOCKED T1',effect:'+10 coins once when a session starts.'},
  {id:'profession-38',sourceId:38,name:'Fisherman',status:'DEV rest slice; T3 heartbeat pending',effect:'Stand still and quiet for 10s to restore 10 Sanity, once per round. In-app actions simulate stillness and quiet.'},
  {id:'profession-39',sourceId:39,name:'Hunter',status:'DEV tracking slice; T3 gait pending',effect:"The monster's last node stays marked on your phone for 10s after it leaves."},
  {id:'profession-56',sourceId:56,name:'Programmer',status:'DEV darkness drain slice; T3 battery pending',effect:'Your Sanity drain in darkness is reduced by 10%.'},
  ...ProfessionRuntime.professions
];
const itemTypes = [
  {id:'D209',name:'The Brick',status:'MIXED: 20 damage concept LOCKED; timing and uses DRAFT',uses:3,cooldownMs:10000,cost:0,damage:20,source:'S-ITEM D209',effect:'Ranged simulated throw; damage contributes to 50/5s suppression.'},
  {id:'D270',name:'Garlic Braid',status:'DRAFT',uses:3,cooldownMs:10000,cost:10,source:'S-ITEM D270',effect:'Wear to prevent vampire bite or hang at door to prevent entry for this phase.'},
  {id:'D279',name:'Salt Circle',status:'DRAFT',uses:3,cooldownMs:10000,cost:10,source:'S-ITEM D279',effect:'Pour at door to block fairy/wizard crossing for this phase.'},
  {id:'D218',name:'The Flask',status:'DRAFT',uses:2,cooldownMs:30000,cost:0,targets:['self'],eligibleScenarios:'any',healthDelta:-10,sanityDelta:20,tags:['drink'],source:'new-beliefs-master L121; gap-lane-14 row D218',effect:'Gain 20 Sanity and lose 10 Health.'},
  {id:'D221',name:'Oat Milk Carton',status:'DRAFT',uses:2,cooldownMs:20000,cost:10,targets:['self'],eligibleScenarios:'any',healthDelta:30,tags:['food','drink'],source:'new-beliefs-master L192; gap-lane-14 row D221',effect:'Restore 30 Health.'},
  {id:'D228',name:'Hummus Pot',status:'DRAFT',uses:2,cooldownMs:20000,cost:10,targets:['teammate'],eligibleScenarios:'any',healthDelta:20,sanityDelta:10,tags:['food'],source:'new-beliefs-master L199; gap-lane-14 row D228',effect:'A connected living teammate at the same node gains 20 Health and 10 Sanity.'},
  {id:'D231',name:'Black Hoodie',status:'DRAFT',uses:2,cooldownMs:10000,cost:0,targets:['self'],eligibleScenarios:'any',durationMs:30000,sanityDamageMultiplier:0.5,source:'new-beliefs-master L255; gap-lane-14 row D231',effect:'Halve incoming Sanity damage for 30 seconds.'},
  {id:'D233',name:'Flat Energy Drink (Warm, Half-Finished)',status:'DRAFT',uses:2,cooldownMs:20000,cost:10,targets:['self'],eligibleScenarios:'any',durationMs:30000,sanityDelta:20,shieldNextSanityDamage:true,tags:['drink'],source:'new-beliefs-master L257; gap-lane-14 row D233',effect:'Gain 20 Sanity and ignore the next positive incoming Sanity damage within 30 seconds.'},
  {id:'D255',name:'Snack Pack (Goldfish & Granola Bars)',status:'DRAFT',uses:2,cooldownMs:20000,cost:0,targets:['self','teammate'],eligibleScenarios:'any',healthDelta:20,sanityDelta:10,tags:['food'],source:'new-beliefs-master L420; gap-lane-14 row D255',effect:'Self or a connected living teammate at the same node gains 20 Health and 10 Sanity.'},
  {id:'D258',name:'The Thermos (Coffee, Still Warm)',status:'DRAFT',uses:2,cooldownMs:20000,cost:10,targets:['self'],eligibleScenarios:'any',durationMs:30000,sanityDelta:20,shieldNextSanityDamage:true,tags:['drink'],source:'new-beliefs-master L423; gap-lane-14 row D258',effect:'Gain 20 Sanity and ignore the next positive incoming Sanity damage within 30 seconds.'},
  {id:'D271',name:'Wooden Stake',status:'DRAFT',uses:1,cooldownMs:0,cost:0,damage:30,attackKind:'melee',targets:['boss'],eligibleScenarios:['H6-02.light-ritual'],source:'thin-genre L58; gap-lane-14 row D271',effect:'H6 simulated creature damage stimulus; contributes to shared suppression threshold.'},
  {id:'D283',name:'Harpoon',status:'DRAFT',uses:2,cooldownMs:20000,cost:0,damage:30,attackKind:'ranged',targets:['boss'],eligibleScenarios:['H7-01.three-seals'],source:'thin-genre L84; gap-lane-14 row D283',effect:'H7 simulated creature damage stimulus; contributes to shared suppression threshold.'},
  {id:'D172',name:'Rally Flag',status:'DRAFT',uses:2,cooldownMs:15000,cost:10,targets:['anchor-group'],eligibleScenarios:'any',sanityDelta:20,tags:['buff'],source:'S-ITEM D172',effect:'All connected living players at your node gain 20 Sanity.'},
  {id:'D183',name:'Chosen Family Photo',status:'DRAFT',uses:2,cooldownMs:20000,cost:10,targets:['teammate'],eligibleScenarios:'any',sanityDelta:20,source:'S-ITEM D183',effect:'A connected living teammate at your node gains 20 Sanity.'},
  {id:'D198',name:'Meal Prep Box',status:'DRAFT',uses:2,cooldownMs:20000,cost:0,targets:['self'],eligibleScenarios:'any',healthDelta:30,tags:['food'],source:'S-ITEM D198',effect:'Restore 30 Health.'},
  {id:'D199',name:'Spotter Handshake',status:'DRAFT',uses:1,cooldownMs:30000,cost:10,targets:['teammate'],eligibleScenarios:'any',spotterSave:true,source:'S-ITEM D199',effect:'Once this finale, prevent one hit from downing a connected teammate at your node; leave them at 10 Health.'}
];
const FIRST_ROSTER_TYPES = itemTypes.map(t=>t.id);
const Effects=require('./item-effects.cjs');
for(const row of Effects.EFFECTS.values()){
  const existing=itemTypes.find(t=>t.id===row.id);
  if(existing){existing.uses=row.uses;existing.effectKey=row.operation;}
  else itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:row.target==='self_or_teammate'?['self','teammate']:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation});
}
const SECOND_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./world-effects.cjs').ITEMS.values()){
  if(['D208','D212'].includes(row.id))continue;
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate world item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs??0,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.labEffect||row.sourceText,blockedClauses:row.blockedClauses||[],effectKey:row.operation,worldEffect:true,tags:row.tags||(row.id==='D246'?['food']:[]),allowedStatuses:row.allowedStatuses});
}
const THIRD_ROSTER_TYPES=itemTypes.map(t=>t.id);
const WardData=require('./ward-items.json');
const wardLimits={D18:['The source does not quantify steady the room.'],D78:['Actual multiroom ghost entry needs a room-boundary consumer; internal anchor movement is allowed.'],D163:['Mirror and window threshold placements are not mapped in these room fixtures.'],D129:['Anchor ward follows the source reskin distinction; room wording remains ambiguous.']};
for(const row of WardData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate ward item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs??0,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${WardData.sourceDocument}:${row.sourceLine}`,effect:row.sourceText,effectKey:row.operation,wardEffect:true,blockedClauses:wardLimits[row.id]||[]});
}
const FOURTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./robot-catalog.cjs').itemTypes){if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate robot item ${row.id}`);itemTypes.push(row);}
const FIFTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const CleanseData=require('./status-cleanse-items.json');
// D98 needs overlay authority and D120 needs a Knowledge check consumer.
for(const row of CleanseData.items.filter(row=>row.implemented&&!['D98','D120'].includes(row.id))){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate cleanse item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs??0,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${CleanseData.sourceDocument}:${row.sourceLine}`,effect:row.sourceText,effectKey:row.operation,cleanseEffect:true,blockedClauses:(row.partial||[]).filter(text=>text.includes('unspecified'))});
}
const SIXTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const TruthData=require('./truth-reveal-items.json');
// Only these two rows have authoritative consumers in the current lab.
for(const row of TruthData.items.filter(row=>['D48','D52'].includes(row.id))){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate truth/reveal item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target==='monster'?'monster:<id>':row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.sourceText,effectKey:row.operation,truthRevealEffect:true,blockedClauses:row.partialSourceClause?[row.partialSourceClause]:[]});
}
const SEVENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./spatial-items.json').items.filter(row=>['D136','D153','D170','D208','D212'].includes(row.id))){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate spatial item ${row.id}`);
  const ward=['D208','D212'].includes(row.id);
  itemTypes.push({id:row.id,name:row.name,status:row.sourceStatus,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[ward?'door:self':row.id==='D170'?'current-hunt':'monster:<id>'],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.sourceText,effectKey:row.operation,...(ward?{worldEffect:true}:{spatialEffect:true}),blockedClauses:[]});
}
const EIGHTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./player-support-items.json').items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate support item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.id==='D202'?'anchor-group':'self'],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.id==='D202'?'Other connected teammates at your anchor gain 10 Sanity and cannot be panicked for 20s.':'Clear one active curse from yourself.',effectKey:row.operation,playerSupportEffect:true,blockedClauses:[]});
}
const NINTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./garment-ward-items.json').items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate garment item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,provenance:row.provenance,uses:row.uses,cooldownMs:0,cost:row.sanityCost,targets:[],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,sourceText:row.source.text,effect:'While worn, block the first incoming curse once per haunt.',effectKey:row.operation,garmentWardEffect:true,blockedClauses:['The current lab exposes an explicit DEV curse stimulus; actual haunt curse-grab producers remain pending.']});
}
const TENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./crossing-ward-items.json').items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate crossing ward ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.id==='D203'?'Place candlelight at your anchor for 30 seconds; ghosts cannot cross it.':'Seal the tribute door against monsters for 30 seconds.',effectKey:row.operation,wardEffect:true,crossingWardEffect:true,blockedClauses:[]});
}
const ELEVENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
itemTypes.push({id:'D01',name:'Crucifix',status:'DRAFT',uses:2,cooldownMs:30000,cost:20,targets:['dracula-mirror:mirror'],eligibleScenarios:['H6-01.dracula'],source:'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md:58',effect:'At the simulated Dracula mirror, select and hold upright for 2 seconds.',draculaMirrorEffect:true});
const TWELFTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const MonsterControlData=require('./monster-control-items.json');
for(const row of MonsterControlData.source.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate monster-control item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:['monster:<id>'],eligibleScenarios:'any',source:`${MonsterControlData.source.file}:${row.source.line}`,effect:row.id==='D213'?"Break the selected monster's lock-on and make it lose your node for 10 seconds.":'Bind the selected monster to its current node for 10 seconds.',effectKey:row.operation,monsterControlEffect:true,blockedClauses:['Accepts authoritative state.monsters entities only; Web, robot, and Dracula providers remain separate.']});
}
const THIRTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const CombatMealData=require('./combat-and-meal-items.json');
for(const row of CombatMealData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate combat/meal item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,damage:row.damage,attackKind:row.attackKind,durationMs:row.durationMs,silver:row.silver,tags:row.tags,combatMealEffect:true,blockedClauses:[]});
}
const FOURTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const TacticalWardData=require('./tactical-ward-items.json');
for(const row of TacticalWardData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate tactical ward item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,tacticalWardEffect:true,blockedClauses:[]});
}
const FIFTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const ArsenalData=require('./arsenal-items.json');
for(const row of ArsenalData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate arsenal item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,damage:row.damage,attackKind:row.attackKind,durationMs:row.durationMs,unlimitedAmmo:row.unlimitedAmmo,arsenalEffect:true,blockedClauses:[]});
}
const SIXTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const LureCeasefireData=require('./lure-ceasefire-items.json');
for(const row of LureCeasefireData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate lure/ceasefire item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,lureCeasefireEffect:true,blockedClauses:[]});
}
const SEVENTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const BondUtilityData=require('./bond-utility-items.json');
for(const row of BondUtilityData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate bond/utility item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,sanityDelta:row.sanityDelta,bondUtilityEffect:true,blockedClauses:[]});
}
const EIGHTEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const SacredWardData=require('./sacred-ward-items.json');
for(const row of SacredWardData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate sacred ward item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,healthDelta:row.healthDelta,sanityDelta:row.sanityDelta,unlimitedAmmo:row.unlimitedAmmo,sacredWardEffect:true,blockedClauses:[]});
}
const NINETEENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const RelicCounterData=require('./relic-counter-items.json');
for(const row of RelicCounterData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate relic/counter item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,relicCounterEffect:true,blockedClauses:[]});
}
const TWENTIETH_ROSTER_TYPES=itemTypes.map(t=>t.id);
const FolkArsenalData=require('./folk-arsenal-items.json');
for(const row of FolkArsenalData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate folk arsenal item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,damage:row.damage,attackKind:row.attackKind,durationMs:row.durationMs,folkArsenalEffect:true,blockedClauses:[]});
}
const TWENTYFIRST_ROSTER_TYPES=itemTypes.map(t=>t.id);
const RitualBlessingData=require('./ritual-blessing-items.json');
// D44 and D54 remain reserved in truth-reveal-items.json; DROPPED items stay excluded.
for(const row of RitualBlessingData.items){
  if(/DROPPED/i.test(String(row.sourceStatus||row.status||''))||['D44','D54'].includes(row.id))continue;
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate ritual blessing item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status||row.sourceStatus||'DRAFT',uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,ritualBlessingEffect:true,blockedClauses:[]});
}
const MysticCharmData=require('./mystic-charm-items.json');
for(const row of MysticCharmData.items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate mystic charm item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status||'DRAFT',uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.effectText,effectKey:row.operation,durationMs:row.durationMs,mysticCharmEffect:true,blockedClauses:[]});
}
const TWENTYSECOND_ROSTER_TYPES=itemTypes.map(t=>t.id);
const LEGACY_RESERVED_WAVE5_IDS=new Set(['D44','D54','D98','D113','D117','D120','D123','D126','D127','D131','D139','D146','D152','D158','D159','D167','D168','D178','D185','D195']);
const OccultAstralMod=require('./occult-astral-items.cjs');
for(const def of OccultAstralMod.itemDefinitions()){
  if(LEGACY_RESERVED_WAVE5_IDS.has(def.id))continue;
  if(itemTypes.some(t=>t.id===def.id))throw Error(`Duplicate occult astral item ${def.id}`);
  itemTypes.push({...def,occultAstralEffect:true});
}
const ScienceFringeMod=require('./science-fringe-items.cjs');
for(const def of ScienceFringeMod.itemDefinitions()){
  if(LEGACY_RESERVED_WAVE5_IDS.has(def.id))continue;
  if(itemTypes.some(t=>t.id===def.id))throw Error(`Duplicate science fringe item ${def.id}`);
  itemTypes.push({...def,scienceFringeEffect:true});
}
const TWENTYTHIRD_ROSTER_TYPES=itemTypes.map(t=>t.id);
const CommunityEverydayMod=require('./community-everyday-items.cjs');
for(const def of CommunityEverydayMod.itemDefinitions()){
  if(LEGACY_RESERVED_WAVE5_IDS.has(def.id))continue;
  if(itemTypes.some(t=>t.id===def.id))throw Error(`Duplicate community everyday item ${def.id}`);
  itemTypes.push({...def,communityEverydayEffect:true});
}
const TierRuntime=require('./tier-runtime.cjs'),TierData=require('./profession-registry.cjs');
for(const row of TierData.professions)if(TierRuntime.actionTiers.has(row.id))professions.push({id:row.id,sourceId:Number(row.id.split('-')[1]),name:row.name,status:'DEV action slice; source acceptance pending',effect:row.tiers[0].sourceText});
const Wave4ProfData=require('./profession-wave4.json');
for(const row of Wave4ProfData.professions){
  if(professions.some(p=>p.id===row.id))throw Error(`Duplicate wave4 profession ${row.id}`);
  professions.push({id:row.id,sourceId:row.sourceId??Number(row.id.split('-')[1]),name:row.name,status:row.status||'DEV wave4 slice; source acceptance pending',effect:row.effect||row.tiers?.[0]?.sourceText||'',wave4Profession:true});
}
const Wave5ProfMod=require('./profession-wave5.cjs');
for(const row of Wave5ProfMod.catalogEntries()){
  if(professions.some(p=>p.id===row.id))throw Error(`Duplicate wave5 profession ${row.id}`);
  professions.push({...row,wave5Profession:true});
}
const Wave6aProfMod=require('./profession-wave6a.cjs');
for(const row of Wave6aProfMod.catalogEntries()){
  if(row.id==='profession-61')continue;
  if(professions.some(p=>p.id===row.id))throw Error(`Duplicate wave6a profession ${row.id}`);
  professions.push({...row,wave6aProfession:true});
}
const Wave6bProfMod=require('./profession-wave6b.cjs');
for(const row of Wave6bProfMod.catalogEntries()){
  if(professions.some(p=>p.id===row.id))throw Error(`Duplicate wave6b profession ${row.id}`);
  professions.push({...row,wave6bProfession:true});
}
for(const p of professions){p.availableTiers=TierRuntime.available(p.id);p.tiers=TierData.professions.find(x=>x.id===p.id)?.tiers||[];}
const LEGACY_INSTANCE_IDS = itemTypes.slice(0,3).flatMap(t=>Array.from({length:10},(_,i)=>({id:`r2-${t.id.toLowerCase()}-${String(i+1).padStart(2,'0')}`,typeId:t.id})));
const instanceIds = [...LEGACY_INSTANCE_IDS,...itemTypes.slice(3).map(t=>({id:`r2-${t.id.toLowerCase()}-01`,typeId:t.id}))];
const FIRST_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>FIRST_ROSTER_TYPES.includes(i.typeId));
const SECOND_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>SECOND_ROSTER_TYPES.includes(i.typeId));
const THIRD_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>THIRD_ROSTER_TYPES.includes(i.typeId));
const FOURTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>FOURTH_ROSTER_TYPES.includes(i.typeId));
const FIFTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>FIFTH_ROSTER_TYPES.includes(i.typeId));
const SIXTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>SIXTH_ROSTER_TYPES.includes(i.typeId));
const SEVENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>SEVENTH_ROSTER_TYPES.includes(i.typeId));
const EIGHTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>EIGHTH_ROSTER_TYPES.includes(i.typeId));
const NINTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>NINTH_ROSTER_TYPES.includes(i.typeId));
const TENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TENTH_ROSTER_TYPES.includes(i.typeId));
const ELEVENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>ELEVENTH_ROSTER_TYPES.includes(i.typeId));
const TWELFTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TWELFTH_ROSTER_TYPES.includes(i.typeId));
const THIRTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>THIRTEENTH_ROSTER_TYPES.includes(i.typeId));
const FOURTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>FOURTEENTH_ROSTER_TYPES.includes(i.typeId));
const FIFTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>FIFTEENTH_ROSTER_TYPES.includes(i.typeId));
const SIXTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>SIXTEENTH_ROSTER_TYPES.includes(i.typeId));
const SEVENTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>SEVENTEENTH_ROSTER_TYPES.includes(i.typeId));
const EIGHTEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>EIGHTEENTH_ROSTER_TYPES.includes(i.typeId));
const NINETEENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>NINETEENTH_ROSTER_TYPES.includes(i.typeId));
const TWENTIETH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TWENTIETH_ROSTER_TYPES.includes(i.typeId));
const TWENTYFIRST_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TWENTYFIRST_ROSTER_TYPES.includes(i.typeId));
const TWENTYSECOND_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TWENTYSECOND_ROSTER_TYPES.includes(i.typeId));
const TWENTYTHIRD_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TWENTYTHIRD_ROSTER_TYPES.includes(i.typeId));
const itemDefMap = new Map(itemTypes.map(t => [t.id, t]));
const itemDefinition = id => itemDefMap.get(id);
module.exports={VERSION:'horror-content/1',scenarios,professions,itemTypes,itemDefinition,LEGACY_INSTANCE_IDS,FIRST_ROSTER_INSTANCE_IDS,SECOND_ROSTER_INSTANCE_IDS,THIRD_ROSTER_INSTANCE_IDS,FOURTH_ROSTER_INSTANCE_IDS,FIFTH_ROSTER_INSTANCE_IDS,SIXTH_ROSTER_INSTANCE_IDS,SEVENTH_ROSTER_INSTANCE_IDS,EIGHTH_ROSTER_INSTANCE_IDS,NINTH_ROSTER_INSTANCE_IDS,TENTH_ROSTER_INSTANCE_IDS,ELEVENTH_ROSTER_INSTANCE_IDS,TWELFTH_ROSTER_INSTANCE_IDS,THIRTEENTH_ROSTER_INSTANCE_IDS,FOURTEENTH_ROSTER_INSTANCE_IDS,FIFTEENTH_ROSTER_INSTANCE_IDS,SIXTEENTH_ROSTER_INSTANCE_IDS,SEVENTEENTH_ROSTER_INSTANCE_IDS,EIGHTEENTH_ROSTER_INSTANCE_IDS,NINETEENTH_ROSTER_INSTANCE_IDS,TWENTIETH_ROSTER_INSTANCE_IDS,TWENTYFIRST_ROSTER_INSTANCE_IDS,TWENTYSECOND_ROSTER_INSTANCE_IDS,TWENTYTHIRD_ROSTER_INSTANCE_IDS,instanceIds,roles:['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth']};
