import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {handleSpatialGet,handleSpatialPut,handleSpatialMapGet} from '../.room-mapper/dist/room-spatial.js';
test('spatial export shares reconstruction identity/up and cannot accept another frame or erase corrupt state',async()=>{
 const root=mkdtempSync(join(tmpdir(),'haunt-map-identity-')),frame='b'.repeat(64);
 const manifest={version:1,sourcePlySha256:frame,objects:[],background:null,camera:{up:[0,-1,0],forward:[0,0,1],pos:[0,0,0]},cameras:[],gaussianCount:0};
 const edits={version:1,revision:0,objects:{}};
 await assert.rejects(()=>handleSpatialPut(root,manifest,edits,{revision:0,frameId:'made-up',calibration:null,geolocation:null}),e=>e.status===409);
 assert.equal(existsSync(join(root,'spatial.json')),false);
 const initial=await handleSpatialGet(root,manifest,edits);assert.equal(initial.frameId,frame);
 const map=await handleSpatialMapGet(root,manifest,edits);assert.equal(map.frameId,frame);assert.deepEqual(map.up,[0,-1,0]);assert.equal(map.phoneAligned,false);
 writeFileSync(join(root,'spatial.json'),'{broken');
 await assert.rejects(()=>handleSpatialGet(root,manifest,edits));
 await assert.rejects(()=>handleSpatialPut(root,manifest,edits,{revision:0,frameId:frame,calibration:null,geolocation:null}));
 assert.equal(readFileSync(join(root,'spatial.json'),'utf8'),'{broken');
});
