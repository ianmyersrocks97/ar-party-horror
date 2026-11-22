'use strict';
// Canonical source rows are shared by profile validation and gameplay adapters.
// Registration does not mark an unfinished effect implemented or selectable.
const first=require('./profession-tiers.json'),second=require('./profession-tiers-batch2.json');
const professions=new Map(first.professions.map(p=>[p.id,p]));
// Hunter T1/T2 are connected to accepted crossings and private phone projection.
const tracking=require('./profession-tracking.json').professions.map(p=>({...p,tiers:p.tiers.map(t=>t.tier<=2?{...t,status:'implemented'}:t)}));
for(const p of [...second.professions,...tracking]){if(professions.has(p.id))throw Error(`Duplicate profession source: ${p.id}`);professions.set(p.id,p);}
module.exports={...first,professions:[...professions.values()]};
