import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deriveRoomAlignment,isRigidPose} from '../src/location-alignment.ts';
const pose=(x,y,z)=>[1,0,0,x,0,1,0,y,0,0,1,z,0,0,0,1];
test('shared alignment derives estimated room scale from real AR baseline and converts handedness',()=>{
  const samples=[[0,0,0],[.3,.1,0],[.7,.2,.1]].map(([x,y,z],i)=>({arCameraMatrix:pose(x,y,z),worldFromCamera:pose(2*x+5,-2*y+8,2*z-4),sampledAtMs:i*1000}));
  assert.equal(deriveRoomAlignment(samples.slice(0,2)),null,'No invented unit scale before sufficient movement');
  const result=deriveRoomAlignment(samples);
  assert.ok(result);assert.ok(Math.abs(result.metersPerUnit-.5)<1e-8);
  const expected=[2,0,0,5,0,-2,0,8,0,0,2,-4,0,0,0,1];
  result.worldFromAr.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-8));
  assert.equal(isRigidPose(expected),false,'A map similarity is not a raw AR camera pose');
  const malformed=samples.map(s=>({...s,arCameraMatrix:[...s.arCameraMatrix]}));malformed[1].arCameraMatrix[0]=NaN;
  assert.equal(deriveRoomAlignment(malformed),null);
});
test('alignment rejects inconsistent map observations and does not invent scale without baseline',()=>{
  const still=[0,1,2].map(i=>({arCameraMatrix:pose(0,0,0),worldFromCamera:pose(i,0,0),sampledAtMs:i}));
  assert.equal(deriveRoomAlignment(still),null);
  const bad=[0,.3,.7].map((x,i)=>({arCameraMatrix:pose(x,0,0),worldFromCamera:pose(x,10*i,0),sampledAtMs:i}));
  assert.equal(deriveRoomAlignment(bad),null);
});
