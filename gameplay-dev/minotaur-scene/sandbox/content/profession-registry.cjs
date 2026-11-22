'use strict';
// Canonical source rows are shared by profile validation and gameplay adapters.
// Registration does not mark an unfinished effect implemented or selectable.
const first=require('./profession-tiers.json'),second=require('./profession-tiers-batch2.json');
const professions=new Map(first.professions.map(p=>[p.id,p]));
// Hunter T1/T2 are connected to accepted crossings and private phone projection.
const tracking=require('./profession-tracking.json').professions.map(p=>({...p,tiers:p.tiers.map(t=>t.tier<=2?{...t,status:'implemented'}:t)}));
const programmerData=require('./profession-programmer.json');
const programmer={id:programmerData.professionId,name:programmerData.name,source:programmerData.source,tiers:programmerData.tiers.map(t=>({tier:t.tier,name:'Night Shift',effectName:'Night Shift',sourceText:t.sourceEffect,sourceLine:programmerData.source.line,rowSha256:programmerData.source.rowSha256,effects:{darknessSanityMultiplier:t.darknessSanityMultiplier,...(t.flashlightBatteryBonusSeconds?{flashlightBatteryBonusSeconds:t.flashlightBatteryBonusSeconds}:{})},status:t.tier<=2?'implemented':'PENDING_DEPENDENCY',blocked:t.blocker?[t.blocker]:[]}))};
for(const p of [...second.professions,...tracking,programmer]){if(professions.has(p.id))throw Error(`Duplicate profession source: ${p.id}`);professions.set(p.id,p);}
module.exports={...first,professions:[...professions.values()]};
