import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {setTimeout as pause} from 'node:timers/promises';
import {CaptureStore} from '../.room-mapper/dist/capture-store.js';
import {MapRunnerImpl} from '../.room-mapper/dist/map-runner.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('full-pass runner accepts all registered views and rejects a different frame or impossible source counts',async()=>{
 const root=mkdtempSync(join(tmpdir(),'haunt-full-pass-runner-'));
 const source=process.env.HAUNT_FULL_PASS_FIXTURE || join(REPO_ROOT,'gameplay-dev','room-usability-20261117','candidate');
 const expected=JSON.parse(readFileSync(join(source,'result.json')));
 const expectedSceneBytes=readFileSync(join(source,'scene.glb')).length;
 const fixture=join(root,'full-pass-fixture.mjs');
 writeFileSync(fixture,`import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';import {join} from 'node:path';
const args=process.argv.slice(2),value=k=>args[args.indexOf(k)+1],output=value('--output-dir'),source=value('--checkpoint');
const manifest=JSON.parse(readFileSync(value('--manifest'))),mode=readFileSync(manifest.clips[0].filePath,'utf8');
mkdirSync(join(output,'room'));for(const name of ['scene.glb','localization-index.npz'])copyFileSync(join(source,name),join(output,name));
for(const name of ['frames.json','cameras.json'])writeFileSync(join(output,name),readFileSync(join(source,name)));
const room=JSON.parse(readFileSync(join(source,'room/scene-index.json')));if(mode==='bad-frame')room.frameId='0'.repeat(64);
writeFileSync(join(output,'room/scene-index.json'),JSON.stringify(room));
const result={...JSON.parse(readFileSync(join(source,'result.json'))),jobId:manifest.jobId,setId:manifest.setId,revision:manifest.revision,clipCount:manifest.clips.length};
if(mode==='bad-count')result.cameraCandidates=result.frameCount-1;
writeFileSync(join(output,'result.json'),JSON.stringify(result));`);
 const store=new CaptureStore({databasePath:join(root,'capture.sqlite'),mediaDirectory:join(root,'media')});
 const runner=new MapRunnerImpl({store,pythonPath:process.execPath,scriptPath:fixture,checkpointPath:source,encoderSourcePath:root,
  outputRoot:join(root,'maps'),backend:'mapanything-apache',pipeline:'full-pass-sfm-tsdf',maxFrames:12,isPartyActive:()=>true,timeoutMs:10000});
 const awaitStatus=async(id,status)=>{const end=Date.now()+15000;while(Date.now()<end){const job=store.getJob(id);if(job.status===status)return job;if(['failed','cancelled'].includes(job.status))assert.equal(job.status,status,job.error);await pause(25);}assert.fail('Timed out waiting for '+status);};
 try {
  runner.start();
  for(const mode of ['good','bad-frame','bad-count']) {
   const set=store.createSet('test-party');await store.addClip(set.setId,{filename:'room.mp4',contentType:'video/mp4',stream:Readable.from([mode])});
   const job=store.createJob(set.setId);runner.enqueue(job.jobId);
   const completed=await awaitStatus(job.jobId,mode==='good'?'reconstruction_preview':'failed');
   if(mode==='good') {
    assert.equal(completed.result.frameCount,expected.frameCount);assert.ok(completed.result.frameCount>12);
    assert.equal(completed.result.pipeline,'full-pass-sfm-tsdf');
    assert.equal(completed.result.sourceFramesDecoded,expected.sourceFramesDecoded);assert.equal(completed.result.cameraCandidates,expected.cameraCandidates);
    assert.ok(runner.getScenePath(job.jobId));assert.equal(readFileSync(runner.getScenePath(job.jobId)).length,expectedSceneBytes);
    runner.cancel(job.jobId);assert.equal(runner.getScenePath(job.jobId),null);
   } else assert.equal(runner.getScenePath(job.jobId),null);
  }
 } finally {runner.close();await pause(50);store.close();}
});
