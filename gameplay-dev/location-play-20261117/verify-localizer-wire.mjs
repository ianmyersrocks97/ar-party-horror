import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {RoomLocalizerProcess} from '../../host/.room-mapper/dist/room-localizer.js';
const root='D:/AR-Party-Horror',python=root+'/reconstruction/.venv/Scripts/python.exe',scene=root+'/reconstruction/output/map-m2b76n/output';
const sample=JSON.parse(execFileSync(python,[root+'/gameplay-dev/location-play-20261117/camera-wire-fixture.py',scene],{maxBuffer:2000000,encoding:'utf8'}));
const localizer=new RoomLocalizerProcess(python,root+'/reconstruction/localize_room.py',scene+'/localization-index.npz'),started=Date.now();
try{const result=await localizer.locate(sample);assert.equal(result.localized,true);assert.equal(result.frameId,sample.frameId);assert.equal(result.worldFromCamera.length,16);assert(result.inliers>=20);assert(result.worldFromCamera.every(Number.isFinite));
 const report={source:'Recorded submitted video camera image, resized/JPEG encoded like the phone contract',frameId:result.frameId,
  pythonTransport:'Real persistent JSON-line child process',inliers:result.inliers,medianReprojectionPixels:result.medianReprojectionPixels,elapsedMs:Date.now()-started,physicalPhoneQualified:false};
 writeFileSync(new URL('./localizer-wire-verification.json',import.meta.url),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{localizer.close();}
