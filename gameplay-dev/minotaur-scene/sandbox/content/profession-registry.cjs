'use strict';
// Canonical source rows are shared by profile validation and gameplay adapters.
// Registration does not mark an unfinished effect implemented or selectable.
const first=require('./profession-tiers.json'),second=require('./profession-tiers-batch2.json');
const professions=new Map(first.professions.map(p=>[p.id,p]));
for(const p of second.professions){if(professions.has(p.id))throw Error(`Duplicate profession source: ${p.id}`);professions.set(p.id,p);}
module.exports={...first,professions:[...professions.values()]};
