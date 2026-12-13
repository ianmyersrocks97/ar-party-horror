'use strict';
const fs=require('node:fs');
const c=require('../minotaur-scene/sandbox/contract.cjs');
const room=c.clone(c.layouts[0]);
const results={visualDescriptors:room.visualGeometry.length,renderedByCurrentTypeFilter:room.visualGeometry.filter(v=>v.type==='box').map(v=>v.id),skipped:room.visualGeometry.filter(v=>v.type!=='box').map(v=>v.id)};
const missing=c.clone(room);delete missing.placements.hall;
try{c.validateRoom(missing,room);results.missingMapping='ACCEPTED';}catch(e){results.missingMapping={name:e.name,code:e.code||null,message:e.message};}
const unknown=c.clone(room);unknown.placements['unknown-game-role']='hall';
try{c.validateRoom(unknown,room);results.unknownRole='ACCEPTED';}catch(e){results.unknownRole=e.message;}
const rebound=c.clone(room);rebound.placements.hall='hall-fork';
try{c.validateRoom(rebound,room);results.rebound={validation:'ACCEPTED',resolver:c.resolvePlacement(rebound,'hall').position,currentRenderer:rebound.anchors.find(a=>a.id==='hall').position};}catch(e){results.rebound=e.message;}
fs.writeFileSync(__dirname+'/triage-probe.json',JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results,null,2));
