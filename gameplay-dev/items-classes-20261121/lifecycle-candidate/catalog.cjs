'use strict';
const scenarios = [
  { id:'H6-02.light-ritual', source:'S-BOSS H6', status:'DESIGN DRAFT', title:'Light the Ritual', durationMs:3000, roles:{vent:'mouth'}, swarmAI:false },
  { id:'H7-01.three-seals', source:'S-BOSS H7', status:'DESIGN DRAFT', title:'Three Seals', durationMs:5000, roles:{'seal-a':'hall-fork','seal-b':'corner-b','seal-c':'tribute-door'}, collective:true },
  { id:'H9-01.name-and-wards', source:'S-BOSS H9', status:'DESIGN DRAFT', title:'Name and Wards', durationMs:2000, roles:{'fragment-1':'hall','fragment-2':'corner-a','fragment-3':'corner-b','ward-door':'tribute-door','ward-mirror':'spine',sage:'mouth'} },
  ...require('./extra-haunts.cjs').scenarios
];
const professions = [
  {id:'profession-1',sourceId:1,name:'Karen',status:'LOCKED',effect:'Capacity 4; cannot voluntarily drop acquired items.'},
  {id:'profession-4',sourceId:4,name:'Locksmith',status:'PROPOSED',effect:'Eligible individual new-slice holds take 90% duration; not Three Seals or protected revive.'},
  {id:'profession-5',sourceId:5,name:'Tattoo Artist',status:'PROPOSED',effect:'Absorbs first 10 Health damage per session as a pool.'},
  {id:'profession-6',sourceId:6,name:'Mortician',status:'PROPOSED',effect:'Reduces self Sanity damage by 10.'},
  {id:'profession-69',sourceId:69,name:'Entrepreneur',status:'PROPOSED',effect:'+10 coins on first successful discovery of each item.'},
  {id:'profession-70',sourceId:70,name:'Investor',status:'PROPOSED',effect:'+10 coins once when a session starts.'}
];
const itemTypes = [
  {id:'D209',name:'The Brick',status:'MIXED: 20 damage concept LOCKED; timing and uses DRAFT',uses:3,cooldownMs:10000,cost:0,damage:20,source:'S-ITEM D209',effect:'Ranged simulated throw; damage contributes to 50/5s suppression.'},
  {id:'D270',name:'Garlic Braid',status:'DRAFT',uses:3,cooldownMs:10000,cost:10,source:'S-ITEM D270',effect:'Wear to prevent vampire bite or hang at door to prevent entry for this phase.'},
  {id:'D279',name:'Salt Circle',status:'DRAFT',uses:3,cooldownMs:10000,cost:10,source:'S-ITEM D279',effect:'Pour at door to block fairy/wizard crossing for this phase.'}
];
const instanceIds = itemTypes.flatMap(t=>Array.from({length:10},(_,i)=>({id:`r2-${t.id.toLowerCase()}-${String(i+1).padStart(2,'0')}`,typeId:t.id})));
module.exports={VERSION:'horror-content/1',scenarios,professions,itemTypes,instanceIds,roles:['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth']};
