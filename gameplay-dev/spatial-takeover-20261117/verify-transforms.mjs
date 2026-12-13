// Independent numeric oracle: compare the API to the existing Three.js viewer math.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import * as THREE from '../asset-lab/vendor/three/build/three.module.js';
import {createRoomSceneRouter} from '../../host/.room-mapper/prepared-dist/room-scene-routes.js';
const require=createRequire(new URL('../../host/.room-mapper/package.json',import.meta.url));
const express=require('express');
const parent=resolve('D:/AR-Party-Horror/gameplay-dev/spatial-takeover-20261117');
const root=mkdtempSync(join(parent,'transform-fixture-')),room=join(root,'room');mkdirSync(room);
const manifest={version:1,sourcePlySha256:'a'.repeat(64),background:null,camera:{up:[0,-.8,-.6]},objects:[
  {id:'object_a',label:'chair',semanticLabel:'chair',ply:'a.ply',center:[10,-4,2],bounds:{min:[9,-6,1],max:[12,-1,4]}},
  {id:'object_b',label:'table',semanticLabel:'table',ply:'b.ply',center:[-3,7,8],bounds:{min:[-6,6,6],max:[1,12,10]}}
]};
writeFileSync(join(room,'scene-index.json'),JSON.stringify(manifest));
const app=express();app.use(express.json());app.use('/room',createRoomSceneRouter(()=>root));
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/room';
async function api(path,body){const r=await fetch(base+path,{method:body?'PUT':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});assert.equal(r.status,200,await r.clone().text());return r.json();}
const near=(got,want)=>{got.forEach((v,i)=>assert.ok(Math.abs(v-want[i])<1e-8,`${got} != ${want}`));};
try{
  const initial=await api('/spatial');assert.equal(initial.calibration,null);assert.equal(initial.geolocation,null);
  await api('/spatial',{revision:initial.revision,frameId:initial.frameId,calibration:{pointA:[0,0,0],pointB:[0,3,0],distanceMeters:6},geolocation:null});
  let editsRevision=0;
  for(let i=0;i<12;i++){
    const quaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(i*.21,.7-i*.12,-.4+i*.13));
    const change={position:[.25,-.75,1],rotation:quaternion.toArray(),scale:[.5,2,1.5],replacement:i%2?'object_b':null,hidden:i%3===0};
    const saved=await api('/edits',{revision:editsRevision,objects:{object_a:change}});editsRevision=saved.revision;
    const map=await api('/spatial-map'), object=map.objects.find(o=>o.id==='object_a');
    const target=manifest.objects[0],source=manifest.objects[i%2?1:0];
    const ratio=i%2?5/7:1;
    const position=new THREE.Vector3(...target.center).add(new THREE.Vector3(...change.position));
    const matrix=new THREE.Matrix4().compose(position,quaternion,new THREE.Vector3(...change.scale).multiplyScalar(ratio));
    const box=new THREE.Box3(new THREE.Vector3(...source.bounds.min).sub(new THREE.Vector3(...source.center)),new THREE.Vector3(...source.bounds.max).sub(new THREE.Vector3(...source.center))).applyMatrix4(matrix);
    near(object.position,position.toArray().map(v=>v*2));near(object.bounds.min,box.min.toArray().map(v=>v*2));near(object.bounds.max,box.max.toArray().map(v=>v*2));
    assert.equal(object.hidden,change.hidden);assert.equal(object.replacement,change.replacement);
    assert.equal(map.frameId,initial.frameId);assert.equal(map.editsRevision,editsRevision);assert.equal(map.units,'meters');assert.equal(map.phoneAligned,false);assert.equal(map.northAligned,false);
  }
  const evidence={passed:true,cases:12,oracle:'Existing Three.js Matrix4.compose and Box3.applyMatrix4',checks:['asymmetric local pivots','rotations about all axes','nonuniform scale before rotation','replacement size normalization','uniform measured calibration','hidden flags','stable frame and edit revisions'],scope:'Synthetic geometry and measured-distance fixture, independent of real room metadata'};
  writeFileSync(join(parent,'transform-verification.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
}finally{
  server.closeAllConnections();await new Promise(done=>server.close(done));
  assert.ok(realpathSync(root).startsWith(realpathSync(parent)+require('node:path').sep));rmSync(root,{recursive:true,force:true});
}
