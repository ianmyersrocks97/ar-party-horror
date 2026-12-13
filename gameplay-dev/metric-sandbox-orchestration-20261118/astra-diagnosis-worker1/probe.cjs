'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root='D:/AR-Party-Horror/gameplay-dev/minotaur-scene';
const c=require(root+'/sandbox/contract.cjs');
const output={at:new Date().toISOString(),target:root,checks:{}};
function capture(name,fn){try{output.checks[name]=fn();}catch(e){output.checks[name]={error:e.message,name:e.name,code:e.code};}}
for(const base of c.layouts){
 capture(base.roomId+' visuals',()=>({total:base.visualGeometry.length,drawn:base.visualGeometry.filter(v=>v.type==='box').map(v=>v.id),omitted:base.visualGeometry.filter(v=>v.type!=='box').map(v=>v.id)}));
 capture(base.roomId+' valid binding',()=>{const r=structuredClone(base);const a=r.anchors.find(a=>a.id==='hall'),b=r.anchors.find(a=>a.id==='hall-fork');a.id='hall-fork';b.id='hall';r.placements.hall='hall-fork';r.placements['hall-fork']='hall';a.position[1]=.4;c.validateRoom(r,base);if(!base.variant)fs.writeFileSync(path.join(__dirname,'valid-rebound-room.json'),JSON.stringify(r,null,2));return{valid:true,resolver:c.resolvePlacement(r,'hall').position,appLookup:r.anchors.find(a=>a.id==='hall').position};});
}
capture('missing mapping',()=>{const r=structuredClone(c.layouts[0]);delete r.placements.hall;return c.validateRoom(r,c.layouts[0]);});
capture('unknown mapping',()=>{const r=structuredClone(c.layouts[0]);r.placements.invented='hall';c.validateRoom(r,c.layouts[0]);return{accepted:true};});
capture('invalid geometry input',()=>({emptyPointContained:c.contains(c.layouts[0].bounds,[]),nanSegmentIntersects:c.segmentIntersectsAabb([NaN,0,0],[1,0,0],c.layouts[0].bounds),nanLos:c.lineOfSight(c.layouts[0],[NaN,0,0],[1,0,0])}));
fs.writeFileSync(path.join(__dirname,'pure-results.json'),JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
