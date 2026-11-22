'use strict';
const ProfessionRuntime=require('./professions.cjs');
const scenarios = [
  { id:'H6-02.light-ritual', source:'S-BOSS H6', status:'DESIGN DRAFT', title:'Light the Ritual', durationMs:3000, roles:{vent:'mouth'}, swarmAI:false },
  { id:'H7-01.three-seals', source:'S-BOSS H7', status:'DESIGN DRAFT', title:'Three Seals', durationMs:5000, roles:{'seal-a':'hall-fork','seal-b':'corner-b','seal-c':'tribute-door'}, collective:true },
  { id:'H9-01.name-and-wards', source:'S-BOSS H9', status:'DESIGN DRAFT', title:'Name and Wards', durationMs:2000, roles:{'fragment-1':'hall','fragment-2':'corner-a','fragment-3':'corner-b','ward-door':'tribute-door','ward-mirror':'spine',sage:'mouth'} },
  ...require('./extra-haunts.cjs').scenarios
];
const professions = [
  {id:'profession-1',sourceId:1,name:'Karen',status:'LOCKED',capacity:4,effect:'Capacity 4; cannot voluntarily drop acquired items.'},
  {id:'profession-4',sourceId:4,name:'Locksmith',status:'PROPOSED',effect:'Eligible individual new-slice holds take 90% duration; not Three Seals or protected revive.'},
  {id:'profession-5',sourceId:5,name:'Tattoo Artist',status:'PROPOSED',effect:'Absorbs first 10 Health damage per session as a pool.'},
  {id:'profession-6',sourceId:6,name:'Mortician',status:'PROPOSED',effect:'Reduces self Sanity damage by 10.'},
  {id:'profession-69',sourceId:69,name:'Entrepreneur',status:'LOCKED T1',effect:'+10 coins on first successful discovery of each item.'},
  {id:'profession-70',sourceId:70,name:'Investor',status:'LOCKED T1',effect:'+10 coins once when a session starts.'},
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
const LEGACY_INSTANCE_IDS = itemTypes.slice(0,3).flatMap(t=>Array.from({length:10},(_,i)=>({id:`r2-${t.id.toLowerCase()}-${String(i+1).padStart(2,'0')}`,typeId:t.id})));
const instanceIds = [...LEGACY_INSTANCE_IDS,...itemTypes.slice(3).map(t=>({id:`r2-${t.id.toLowerCase()}-01`,typeId:t.id}))];
const itemDefinition = id => itemTypes.find(t=>t.id===id);
module.exports={VERSION:'horror-content/1',scenarios,professions,itemTypes,itemDefinition,LEGACY_INSTANCE_IDS,instanceIds,roles:['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth']};
