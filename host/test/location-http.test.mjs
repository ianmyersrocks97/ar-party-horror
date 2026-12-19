import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import express from 'express';
import {registerRoomLocationRoutes} from '../.room-mapper/dist/location-routes.js';
const frame='a'.repeat(64),pose=x=>[1,0,0,x,0,1,0,0,0,0,1,0,0,0,0,1];
test('authenticated HTTP location journey calibrates, triggers once, persists config and honors STOP',async()=>{
 const output=mkdtempSync(join(tmpdir(),'haunt-locations-'));mkdirSync(join(output,'room'));
 writeFileSync(join(output,'room/scene-index.json'),JSON.stringify({sourcePlySha256:frame}));writeFileSync(join(output,'localization-index.npz'),'controlled test index');
 let time=100000,active=true,lastRotationDegrees=null;const app=express();app.use(express.json());
 const handles=registerRoomLocationRoutes(app,{appRoot:'unused',now:()=>time,resolveMap:(req,res,authorize)=>{
   if(req.params.setId!=='set-a'||req.params.jobId!=='job-a'){res.status(404).json({error:'Unknown room'});return null;}
   if(!active){res.status(409).json({error:'Room ended'});return null;}
   if(authorize&&req.headers.authorization!=='Bearer upload-capability'){res.status(403).json({error:'Wrong capability'});return null;}
   return {output,partyId:'party-a'};
 },stopParty:()=>{active=false;handles.stopParty('party-a');},localizerFactory:()=>({close(){},async locate(sample){
   lastRotationDegrees=sample.rotationDegrees??null;
   const x=sample.arCameraMatrix[3];const world=pose(2*x+5);world[7]=8;world[11]=-4;
   return {localized:true,frameId:frame,worldFromCamera:world,inliers:100,medianReprojectionPixels:1};
 }})});
 const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port+'/api/captures/set-a/map-jobs/job-a';
 async function api(path,method='GET',body,token='upload-capability'){
   const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body===undefined?undefined:JSON.stringify(body)});
   return {status:response.status,data:await response.json()};
 }
 try{
  assert.equal((await api('/tracking','GET',undefined,'bad')).status,403);
  const session=(await api('/tracking/sessions','POST',{name:'Phone A'})).data;
  const other=(await api('/tracking/sessions','POST',{name:'Phone B'})).data;
  assert.equal(session.frameId,frame);assert.notEqual(session.token,other.token);
  const initial=(await api('/tracking')).data;
  const cue={id:'room-cue',label:'Doorway cue',kind:'room',center:[5,8,-4],radius:1,exitPadding:.2,cooldownMs:1000,event:'locationCue',enabled:true};
  const doc={version:1,frameId:frame,revision:initial.revision,triggers:[cue]};
  assert.equal((await api('/tracking/triggers','PUT',doc)).status,200);
  assert.equal((await api('/tracking/triggers','PUT',doc)).status,409,'Optimistic revision enforced');
  assert.equal(JSON.parse(readFileSync(join(output,'room/location-triggers.json'))).triggers[0].label,cue.label);
  let sequence=0;const sample=(x=0)=>({frameId:frame,sequence:sequence++,sampledAtMs:time,trackingState:'tracking',arPosition:[x,0,0]});
  const endpoint='/tracking/'+session.trackerId;
  let response=await api(endpoint+'/pose','POST',sample(),session.token);assert.equal(response.data.state.position,null);assert.equal(response.data.events.length,0);
  assert.equal((await api('/tracking/'+other.trackerId+'/pose','POST',sample(),session.token)).status,401);
  for(const [i,x] of [0,.3,.7].entries()){
   time+=1100;
   const camera={frameId:frame,sequence:i,sampledAtMs:time,jpegBase64:'AAAA',width:640,height:480,intrinsics:[500,0,320,0,500,240,0,0,1],arCameraMatrix:pose(x),sensorRotationDegreesCW:90};
   const located=await api(endpoint+'/localize','POST',camera,session.token);assert.equal(located.status,200);
   assert.equal(lastRotationDegrees,90,'sensorRotationDegreesCW must be forwarded as rotationDegrees');
   assert.equal(located.data.localized,i===2,'Needs real AR baseline observations before room alignment');
   if(i===2){
    assert.equal(located.data.frameConvention,'opencv-rh-y-down','localize response must declare frameConvention explicitly');
    assert.deepEqual(located.data.worldFromAr,located.data.roomFromAr,'worldFromAr stays in OpenCV frame for roomMarkers');
    assert.equal(located.data.worldFromAr[7],8,'worldFromAr Y translation is not flipped');
    assert.equal(located.data.unityWorldFromAr[7],-8,'unityWorldFromAr carries Unity LH Y-flipped transform');
   }
  }
  response=await api(endpoint+'/pose','POST',sample(),session.token);response.data.state.position.forEach((v,i)=>assert.ok(Math.abs(v-[5,8,-4][i])<1e-8));assert.equal(response.data.events.length,1);
  time+=1200;assert.equal((await api(endpoint+'/pose','POST',sample(),session.token)).data.events.length,0);
  const snapshot=JSON.stringify((await api('/tracking')).data);assert.equal(snapshot.includes(session.token),false);assert.equal(snapshot.includes('upload-capability'),false);
  time+=3100;assert.equal((await api('/tracking')).data.trackers[0].status,'stale');
  const bad=await api(endpoint+'/pose','POST',{...sample(),arPosition:[null,0,0]},session.token);assert.equal(bad.status,400);
  assert.equal((await api('/tracking/all-stop','POST',{})).status,200);
  assert.equal((await api(endpoint+'/pose','POST',sample(),session.token)).status,409);
 }finally{handles.close();await new Promise(resolve=>server.close(resolve));}
});
test('ALL STOP revokes a camera localization that completes after the stop',async()=>{
 const output=mkdtempSync(join(tmpdir(),'haunt-location-stop-'));mkdirSync(join(output,'room'));
 writeFileSync(join(output,'room/scene-index.json'),JSON.stringify({sourcePlySha256:frame}));writeFileSync(join(output,'localization-index.npz'),'test');
 let active=true,deliver,started;const begun=new Promise(resolve=>started=resolve),app=express();app.use(express.json());
 const routes=registerRoomLocationRoutes(app,{appRoot:'unused',now:()=>100000,resolveMap:(_req,res)=>{if(!active){res.status(409).json({error:'Stopped'});return null;}return {output,partyId:'party'};},
  stopParty:()=>{active=false;routes.stopParty('party');},localizerFactory:()=>({close(){},locate(){started();return new Promise(resolve=>deliver=resolve);}})});
 const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port+'/api/captures/set/map-jobs/job/tracking';
 const send=async(path,body,token='fixture')=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 try{
  const session=await(await send('/sessions',{name:'Phone'})).json();
  const pending=send('/'+session.trackerId+'/localize',{frameId:frame,sequence:0,sampledAtMs:100000,jpegBase64:'AAAA',width:640,height:480,intrinsics:[500,0,320,0,500,240,0,0,1],arCameraMatrix:pose(0)},session.token);
  await begun;assert.equal((await send('/all-stop',{})).status,200);
  deliver({localized:true,frameId:frame,worldFromCamera:pose(0),inliers:100});
  assert.equal((await pending).status,409,'Late camera success cannot re-arm a stopped room');
 }finally{routes.close();await new Promise(resolve=>server.close(resolve));}
});
test('stopParty clears the localizer handle so a subsequent localize creates a fresh instance',async()=>{
 const output=mkdtempSync(join(tmpdir(),'haunt-location-reset-'));mkdirSync(join(output,'room'));
 writeFileSync(join(output,'room/scene-index.json'),JSON.stringify({sourcePlySha256:frame}));writeFileSync(join(output,'localization-index.npz'),'test');
 let factoryCalls=0,closedCalls=0,time=100000;const app=express();app.use(express.json());
 const routes=registerRoomLocationRoutes(app,{appRoot:'unused',now:()=>time,resolveMap:()=>({output,partyId:'party-r'}),
  stopParty:()=>routes.stopParty('party-r'),
  localizerFactory:()=>{factoryCalls++;return {close(){closedCalls++;},async locate(){return {localized:false,frameId:frame,reason:'not-found'};}};}});
 const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port+'/api/captures/set/map-jobs/job/tracking';
 const send=async(path,body,token='fixture')=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 try{
  const session=await(await send('/sessions',{name:'Phone'})).json();
  const body=seq=>({frameId:frame,sequence:seq,sampledAtMs:time,jpegBase64:'AAAA',width:640,height:480,intrinsics:[500,0,320,0,500,240,0,0,1],arCameraMatrix:pose(0)});
  assert.equal((await send('/'+session.trackerId+'/localize',body(0),session.token)).status,200);
  assert.equal(factoryCalls,1);
  routes.stopParty('party-r');
  assert.equal(closedCalls,1);
  time+=1100;
  assert.equal((await send('/'+session.trackerId+'/localize',body(1),session.token)).status,200);
  assert.equal(factoryCalls,2,'stopParty must null entry.localizer so a new instance is created');
 }finally{routes.close();await new Promise(resolve=>server.close(resolve));}
});
