import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';

const dist=process.env.HAUNT_TEST_DIST || fileURLToPath(new URL('../dist/',import.meta.url));
const requireFromDist=createRequire(pathToFileURL(resolve(dist,'capture-store.js')));
const Database=requireFromDist('better-sqlite3');
const {CaptureStore}=await import(pathToFileURL(resolve(dist,'capture-store.js')).href);

test('rebuild snapshots saved clips, preserves completed outputs and survives reopen',async()=>{
  const scratch=join(tmpdir(),`haunt-capture-rebuild-${process.pid}-${Date.now()}`);
  const dbPath=join(scratch,'capture.db'),media=join(scratch,'media'),oldOutput=join(scratch,'old-output');
  mkdirSync(scratch,{recursive:true});mkdirSync(oldOutput);
  const oldArtifact=join(oldOutput,'room-map.json');writeFileSync(oldArtifact,'old map and anchor metadata');
  let store=new CaptureStore({databasePath:dbPath,mediaDirectory:media,maxClipBytes:128});
  try {
    const set=store.createSet('desktop-party');
    const upload=async(label,bytes)=>store.addClip(set.setId,{filename:label+'.mp4',contentType:'video/mp4',stream:Readable.from([Buffer.from(bytes)])});
    const first=await upload('sweep-a','saved-video-a');
    const second=await upload('sweep-b','saved-video-b');
    const original=store.createJob(set.setId);
    assert.deepEqual(store.getJobInput(original.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId]);
    assert(store.markJobRunning(original.jobId));
    assert(store.finishJob(original.jobId,{backend:'mapanything-apache',frameCount:4,clipCount:2,vertexCount:120,faceCount:80,warnings:[]},oldOutput));
    assert.equal(store.getJobOutputDirectory(original.jobId),oldOutput);

    const rebuilt=store.createJob(set.setId,{rebuild:true});
    assert.notEqual(rebuilt.jobId,original.jobId);
    assert.equal(rebuilt.status,'awaiting_backend');
    assert.equal(rebuilt.revision,original.revision+1);
    assert.deepEqual(store.getJobInput(rebuilt.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId]);
    assert.equal(store.getJobOutputDirectory(original.jobId),oldOutput);
    assert.equal(store.getJob(original.jobId).status,'reconstruction_preview');
    assert.equal(readFileSync(oldArtifact,'utf8'),'old map and anchor metadata');

    assert.equal(store.createJob(set.setId,{rebuild:true}).jobId,rebuilt.jobId,'duplicate rebuild returns the same pending job');
    const third=await upload('sweep-c','saved-video-c');
    assert.deepEqual(store.getJobInput(rebuilt.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId],
      'a later upload cannot change the already queued rebuild input');
    const threeClipJob=store.createJob(set.setId);
    assert.deepEqual(store.getJobInput(threeClipJob.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId,third.clipId]);

    store.close();
    store=new CaptureStore({databasePath:dbPath,mediaDirectory:media,maxClipBytes:128});
    assert.deepEqual(store.getJobInput(rebuilt.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId]);
    assert.deepEqual(store.getJobInput(threeClipJob.jobId).clips.map(clip=>clip.clipId),[first.clipId,second.clipId,third.clipId]);
    assert.equal(store.getJobOutputDirectory(original.jobId),oldOutput);
    assert.equal(existsSync(oldArtifact),true);

    const db=new Database(dbPath);
    try {
      const legacyId='legacy-job-without-snapshot';
      db.prepare("INSERT INTO jobs (job_id,set_id,status,created_at,updated_at,revision) VALUES (?,?,'failed',?,?,1)")
        .run(legacyId,set.setId,Date.now(),Date.now());
      assert.deepEqual(store.getJobInput(legacyId).clips.map(clip=>clip.clipId),[first.clipId],
        'legacy rows retain the pre-snapshot revision-count fallback');
      db.prepare('UPDATE job_inputs SET clip_ids_json=? WHERE job_id=?').run('["missing-clip"]',rebuilt.jobId);
      assert.equal(store.getJobInput(rebuilt.jobId),null,'a corrupt snapshot fails closed');
    } finally { db.close(); }
  } finally {
    store.close();
    assert(scratch.startsWith(tmpdir()));
    rmSync(scratch,{recursive:true,force:true});
  }
});
