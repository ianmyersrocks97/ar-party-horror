'use strict';
const VERSION = 'haunt-metric-sandbox/1';
const fixture=require('../minotaur/fixture.js');
const graph = fixture.NODES.map(n=>({id:n.id,label:n.label,forbidden:n.tags.some(t=>['no-go','stairs','outside','locked'].includes(t))}));
const edges = [...new Set(fixture.NODES.flatMap(n=>n.connections.map(to=>[n.id,to].sort().join('|'))))].map(e=>e.split('|'));
const points = {
  hall:[2,0,2], 'hall-fork':[5,0,2], 'tribute-door':[8,0,2], spine:[5,0,5], 'corner-a':[2,0,5], 'corner-b':[2,0,8], mouth:[8,0,5], 'cellar-mouth':[10,0,5], stairwell:[5,0,8], yard:[2,0,10], sealed:[8,0,8]
};
function box(id,min,max,kind='wall') { return {id,min,max,kind}; }
function makeLayout(id,label,variant) {
  const pos = Object.fromEntries(Object.entries(points).map(([k,v])=>[k,variant ? [12-v[0],v[1],12-v[2]] : v.slice()]));
  if (variant) { pos.hall=[2,0,10]; pos['hall-fork']=[5,0,10]; pos['tribute-door']=[8,0,10]; pos.spine=[5,0,7]; pos['corner-a']=[2,0,7]; pos['corner-b']=[2,0,4]; pos.mouth=[8,0,7]; pos['cellar-mouth']=[10,0,7]; pos.stairwell=[5,0,4]; pos.yard=[2,0,2]; pos.sealed=[8,0,4]; }
  const walls=[box('north-west',[0,0,0],[4.6,2.8,.18]),box('north-east',[7.4,0,0],[12,2.8,.18]),box('south-west',[0,0,12],[4.6,2.8,12.18]),box('south-east',[7.4,0,12],[12,2.8,12.18]),box('west',[0,0,0],[.18,2.8,12]),box('east',[11.82,0,0],[12,2.8,12])];
  const furniture=variant?[box('altar',[9,0,2.5],[10.5,1.2,3.8],'furniture'),box('bench',[8.5,0,8.5],[10.2,.75,9.3],'furniture')]:[box('table',[3,0,3.4],[4.5,1,4.8],'furniture'),box('cabinet',[7.8,0,6.4],[9.3,2,7.4],'furniture')];
  const anchors=Object.entries(pos).map(([id,position])=>({id,label:graph.find(n=>n.id===id).label,position}));
  const placements=Object.fromEntries(graph.map(n=>[n.id,n.id]));
  return {schemaVersion:VERSION,roomId:id,frameId:(variant?'b':'a').repeat(64),revision:0,units:'meters',metersPerUnit:1,coordinateSystem:'right-handed; +X right; +Y up; -Z forward',origin:[0,0,0],matrixConvention:'row-major nested 4x4, column vectors, left multiplication',roomToARWorld:null,tracking:{readiness:'simulated'},bounds:{min:[0,0,0],max:[12,2.8,12]},actorClearanceMeters:.3,visualGeometry:[{id:'floor',type:'box',min:[0,-.12,0],max:[12,0,12],material:'slate'},...walls,...furniture],collisionGeometry:[...walls,...furniture],occlusionGeometry:[...walls,...furniture],anchors,placements,graph:{nodes:graph,edges},scaleChecks:{referenceCubeMeters:1,markers:[[1,0,1],[3,0,1]],separationMeters:2},variant,label};
}
const layouts=[makeLayout('minotaur-room-a','Ash Hall',false),makeLayout('minotaur-room-b','Ritual Reversal',true)];
function fail(message,code='INVALID') { const e=new Error(message); e.code=code; throw e; }
function finiteVec(v,name) { if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)) fail(`${name} must contain three finite numbers`); }
function validBox(box) { if(!box || typeof box!=='object') fail('Invalid box'); finiteVec(box.min,'box.min'); finiteVec(box.max,'box.max'); if(box.min.some((v,i)=>v>box.max[i])) fail('Inverted box'); }
function contains(box,p) { validBox(box); finiteVec(p,'point'); return p.every((n,i)=>n>=box.min[i]&&n<=box.max[i]); }
function segmentIntersectsAabb(a,b,box) { finiteVec(a,'start'); finiteVec(b,'end'); validBox(box); let lo=0,hi=1; for(let i=0;i<3;i++){const d=b[i]-a[i];if(Math.abs(d)<1e-9){if(a[i]<box.min[i]||a[i]>box.max[i])return false;continue;}let x=(box.min[i]-a[i])/d,y=(box.max[i]-a[i])/d;if(x>y)[x,y]=[y,x];lo=Math.max(lo,x);hi=Math.min(hi,y);if(lo>hi)return false;}return hi>=0&&lo<=1; }
function expanded(box,r=.3) { return {min:box.min.map((x,i)=>i===1?x:x-r),max:box.max.map((x,i)=>i===1?x:x+r)}; }
function lineOfSight(room,a,b) { finiteVec(a,'start'); finiteVec(b,'end'); if(!Array.isArray(room?.occlusionGeometry)) fail('Invalid occlusion geometry'); const blockers=room.occlusionGeometry.filter(box=>segmentIntersectsAabb(a,b,box)); return {visible:blockers.length===0,blockers:blockers.map(x=>x.id)}; }
function resolvePlacement(room,nodeId) { const anchorId=room.placements?.[nodeId], anchor=room.anchors?.find(a=>a.id===anchorId); return anchor?{ok:true,roomId:room.roomId,frameId:room.frameId,role:nodeId,position:anchor.position.slice()}:{ok:false,diagnostic:{code:'PLACEMENT_MISSING',roomId:room.roomId,frameId:room.frameId,role:nodeId}}; }
function validateRoom(room,base) {
  if(!room||room.schemaVersion!==VERSION||!base||room.roomId!==base.roomId||room.frameId!==base.frameId) fail('Unknown room, schema or immutable frame');
  if(!Number.isSafeInteger(room.revision)||room.revision<0)fail('revision must be a nonnegative safe integer');
  for(const key of ['units','metersPerUnit','coordinateSystem','origin','matrixConvention','roomToARWorld','tracking','bounds','actorClearanceMeters','visualGeometry','collisionGeometry','occlusionGeometry','graph','scaleChecks','variant','label'])if(JSON.stringify(room[key])!==JSON.stringify(base[key]))fail(`${key} is fixed by the approved layout`);
  if(room.units!=='meters'||room.metersPerUnit!==1||room.coordinateSystem!==base.coordinateSystem||JSON.stringify(room.origin)!==JSON.stringify([0,0,0])||room.matrixConvention!=='row-major nested 4x4, column vectors, left multiplication'||room.roomToARWorld!==null||room.tracking?.readiness!=='simulated')fail('Metric frame metadata mismatch');
  if(!Array.isArray(room.anchors)||room.anchors.length!==base.anchors.length)fail('Anchor set mismatch');
  const ids=new Set(); for(const a of room.anchors){if(!a||typeof a.id!=='string'||ids.has(a.id))fail('Duplicate/invalid anchor');ids.add(a.id);finiteVec(a.position,a.id);if(!base.anchors.some(x=>x.id===a.id))fail(`Unknown anchor ${a.id}`);if(!room.bounds||!contains(room.bounds,a.position))fail(`Anchor ${a.id} outside room bounds`);if(room.collisionGeometry.some(b=>contains(expanded(b,room.actorClearanceMeters),a.position)))fail(`Anchor ${a.id} collides or lacks actor clearance`);}
  if(!room.placements || typeof room.placements!=='object' || Array.isArray(room.placements)) fail('Invalid placement mapping','PLACEMENT_INVALID');
  const roles=graph.map(n=>n.id), keys=Object.keys(room.placements);
  if(keys.length!==roles.length || keys.some(k=>!roles.includes(k))) fail('Placement roles mismatch','PLACEMENT_INVALID');
  for(const n of graph){if(typeof room.placements[n.id]!=='string' || !ids.has(room.placements[n.id])) fail(`Placement missing: ${n.id}`,'PLACEMENT_MISSING'); if(n.forbidden && room.placements[n.id]!==n.id) fail(`Forbidden role ${n.id} cannot be rebound`,'PLACEMENT_INVALID');}
  for(const [from,to] of room.graph.edges){if(graph.find(n=>n.id===from)?.forbidden||graph.find(n=>n.id===to)?.forbidden)continue;const a=resolvePlacement(room,from).position,b=resolvePlacement(room,to).position;if(room.collisionGeometry.some(box=>segmentIntersectsAabb(a,b,expanded(box,room.actorClearanceMeters))))fail(`Route ${from} â†’ ${to} lacks actor clearance`);}
  for(const n of graph){const r=resolvePlacement(room,n.id);if(n.forbidden){if(room.placements[n.id]!==n.id)fail(`Forbidden role ${n.id} cannot be rebound`);}else if(!r.ok)fail(`Placement missing: ${n.id}`);}
  if(room.placements?.['cellar-mouth']!=='cellar-mouth'||room.placements?.stairwell!=='stairwell'||room.placements?.yard!=='yard'||room.placements?.sealed!=='sealed')fail('Forbidden role mapping changed');
  if(room.scaleChecks?.referenceCubeMeters!==1||room.scaleChecks?.separationMeters!==2)fail('Scale references invalid');
  return room;
}
function clone(x){return JSON.parse(JSON.stringify(x));}
module.exports={VERSION,layouts,graph,edges,contains,segmentIntersectsAabb,lineOfSight,resolvePlacement,validateRoom,clone,fail};

