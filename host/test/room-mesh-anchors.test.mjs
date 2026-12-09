import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import express from 'express';
import {createRoomSceneRouter} from '../.room-mapper/dist/room-scene-routes.js';
import {registerRoomLocationRoutes} from '../.room-mapper/dist/location-routes.js';

test('mesh anchors keep their real frame through private saves, spatial export and two phone origins',async()=>{
 const output=mkdtempSync(join(tmpdir(),'haunt-mesh-anchor-')),frameId='b'.repeat(64);
 const transform=[[0,0,1,12],[0,1,0,3],[-1,0,0,4],[0,0,0,1]];
 mkdirSync(join(output,'room'));
 writeFileSync(join(output,'room/scene-index.json'),JSON.stringify({version:1,representation:'mesh',frameId,reconstructionToGlb:transform,objects:[],background:null}));
 writeFileSync(join(output,'localization-index.npz'),'controlled localization fixture');
 const app=express();app.use(express.json());let time=100000;
 const authorized=(req,res)=>{if(req.headers.authorization==='Bearer capture')return true;res.status(403).json({error:'Private room'});return false;};
 const base='/api/captures/set/map-jobs/job';
 app.use(base+'/room',createRoomSceneRouter((req,res)=>authorized(req,res)?output:null));
 const pose=x=>[1,0,0,x,0,1,0,0,0,0,1,0,0,0,0,1];
 const locations=registerRoomLocationRoutes(app,{appRoot:'unused',now:()=>time,resolveMap:(req,res,auth)=>auth&&!authorized(req,res)?null:{output,partyId:'party'},stopParty:()=>locations.stopParty('party'),
  localizerFactory:()=>({close(){},async locate(sample){const world=pose(sample.sequence*0.6+5);return {localized:true,frameId,worldFromCamera:world,inliers:90,medianReprojectionPixels:1};}})});
 const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+base;
 const api=async(path,method='GET',body,token='capture')=>{const response=await fetch(url+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json()};};
 try {
  assert.equal((await api('/room/anchors','GET',undefined,'wrong')).status,403);
  let document=(await api('/room/anchors')).data;assert.equal(document.frameId,frameId);assert.equal(document.revision,0);
  const anchor={id:'doorway',label:'Doorway',position:[5,0,0]};
  const body={frameId,revision:0,anchors:[anchor]};
  assert.equal((await api('/room/anchors','PUT',body)).status,200);
  assert.equal((await api('/room/anchors','PUT',body)).status,409);
  assert.equal((await api('/room/anchors','PUT',{...body,revision:1,frameId:'c'.repeat(64)})).status,409);
  document=(await api('/room/anchors')).data;assert.deepEqual(document.anchors,[anchor]);
  assert.equal(JSON.parse(readFileSync(join(output,'room/anchors.json'))).revision,1);
  const spatial=(await api('/room/spatial-map')).data;
  assert.deepEqual(spatial.reconstructionToGlb,transform);assert.deepEqual(spatial.anchors,[anchor]);assert.equal(spatial.frameId,frameId);
  assert.equal(spatial.phoneAligned,false);assert.equal(spatial.scaleCalibrated,false);
  for(const origin of [0,100]) {
   const registered=await api('/tracking/sessions','POST',{name:'Phone origin '+origin});assert.equal(registered.status,201);const session=registered.data;
   let located;
   for(let i=0;i<3;i++) {
    time+=1100;
    located=await api('/tracking/'+session.trackerId+'/localize','POST',{frameId,sequence:i,sampledAtMs:time,jpegBase64:'AAAA',width:640,height:480,intrinsics:[500,0,320,0,500,240,0,0,1],arCameraMatrix:pose(origin+i*.3)},session.token);
   }
   assert.equal(located.status,200);assert.equal(located.data.localized,true);
   assert.deepEqual(located.data.roomMarkers,[anchor]);assert.equal(located.data.frameId,frameId);assert.equal(located.data.anchorsRevision,1);assert.equal(located.data.physicalPhoneQualified,false);
   const state=await api('/tracking/'+session.trackerId+'/pose','POST',{frameId,sequence:0,sampledAtMs:time,trackingState:'tracking',arPosition:[origin,0,0]},session.token);
   assert.equal(state.status,200);state.data.state.position.forEach((v,i)=>assert.ok(Math.abs(v-anchor.position[i])<1e-7));
  }
  writeFileSync(join(output,'room/anchors.json'),'{corrupt');
  assert.equal((await api('/room/anchors')).status,500);
 } finally {locations.close();await new Promise(resolve=>server.close(resolve));}
});
