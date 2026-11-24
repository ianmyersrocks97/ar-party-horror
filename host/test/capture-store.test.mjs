import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rmSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,writeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable,PassThrough} from 'node:stream';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const dist=process.env.HAUNT_TEST_DIST || fileURLToPath(new URL('../dist/',import.meta.url));
const Database=createRequire(pathToFileURL(resolve(dist,'capture-store.js')))('better-sqlite3');
const {CaptureStore}=await import(pathToFileURL(resolve(dist,'capture-store.js')).href);
test('durable video storage contract', {timeout:15000}, async(t)=>{
const scratch=mkdtempSync(join(tmpdir(),'haunt-capture-fixed-'));
const dbPath=join(scratch,'data.db'),media=join(scratch,'media');
writeSync(1,'Opening capture store\n');
let store=new CaptureStore({databasePath:dbPath,mediaDirectory:media,maxClipBytes:64});
writeSync(1,'Capture store opened\n');
try {
async function check(name,fn){await t.test(name,fn);}
const set=store.createSet('PC'),b=Buffer.from('real-room-video-bytes');let first,job;
const put=(id,bytes,extra={})=>store.addClip(id,{filename:'room.mp4',contentType:'video/mp4',stream:Readable.from([bytes]),...extra});
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('operation hung')),1500);})]);}finally{clearTimeout(timer);}}
await check('bytes and hash retained',async()=>{first=await put(set.setId,b,{declaredLength:b.length});assert.equal(first.byteLength,b.length);assert.equal(first.storedHash,createHash('sha256').update(b).digest('hex'));assert.equal(readdirSync(media).length,1);assert.deepEqual(readFileSync(join(media,readdirSync(media)[0])),b);});
await check('concurrent duplicate clips',async()=>{const clips=await Promise.all([put(set.setId,b),put(set.setId,b)]);assert(clips.every(c=>c.clipId===first.clipId));assert.equal(store.getSet(set.setId).revision,1);assert.equal(readdirSync(media).length,1);});
await check('cancel retry job identity',()=>{job=store.createJob(set.setId);assert.equal(store.createJob(set.setId).jobId,job.jobId);assert(store.cancelJob(job.jobId));const once=store.getJob(job.jobId);assert(store.cancelJob(job.jobId));assert.deepEqual(store.getJob(job.jobId),once);assert.equal(store.createJob(set.setId).jobId,job.jobId);assert.equal(store.retryJob(job.jobId).status,'awaiting_backend');assert.equal(store.retryJob(job.jobId).jobId,job.jobId);});
await check('three videos new revision job',async()=>{await put(set.setId,Buffer.from('second video'));await put(set.setId,Buffer.from('third video'));assert.equal(store.getSet(set.setId).clipCount,3);assert.equal(store.getSet(set.setId).revision,3);assert.notEqual(store.createJob(set.setId).jobId,job.jobId);assert.equal(readdirSync(media).length,3);});
const invalid=[
 ['empty',()=>put(set.setId,Buffer.alloc(0))],
 ['oversize',()=>put(set.setId,Buffer.alloc(65))],
 ['length mismatch',()=>put(set.setId,Buffer.from('four'),{declaredLength:5})],
 ['invalid length',()=>put(set.setId,b,{declaredLength:NaN})],
 ['unknown set',()=>put('missing',b)],
 ['source error',()=>{const s=new PassThrough();const p=store.addClip(set.setId,{filename:'error.mp4',contentType:'video/mp4',stream:s});s.write('partial');s.destroy(new Error('source failed'));return p;}],
 ['premature close',()=>{const s=new PassThrough();const p=store.addClip(set.setId,{filename:'abort.mp4',contentType:'video/mp4',stream:s});s.write('partial');s.destroy();return p;}],
];
for(const[name,fn]of invalid)await check(name+' rejects/cleans',async()=>{try{await bounded(fn());assert.fail('accepted invalid input');}catch(e){assert.notEqual(e.message,'operation hung');assert.notEqual(e.message,'accepted invalid input');}assert.equal(readdirSync(media).length,3);assert.equal(store.getSet(set.setId).revision,3);});
await check('DB rollback removes renamed file',async()=>{const db=new Database(dbPath);db.exec("CREATE TRIGGER reject_clip BEFORE INSERT ON clips BEGIN SELECT RAISE(ABORT,'injected failure'); END");try{await assert.rejects(put(set.setId,Buffer.from('triggered failure')));assert.equal(readdirSync(media).length,3);assert.equal(store.getSet(set.setId).revision,3);}finally{db.exec('DROP TRIGGER reject_clip');db.close();}});
await check('public privacy and hash-only token',()=>{const publicJson=JSON.stringify(store.getSet(set.setId));assert(!publicJson.includes(set.uploadToken));assert(!publicJson.includes(media));assert(!/upload_token_hash|file_path/.test(publicJson));const db=new Database(dbPath,{readonly:true});try{const row=db.prepare('SELECT upload_token_hash FROM capture_sets WHERE set_id=?').get(set.setId);assert.equal(row.upload_token_hash,createHash('sha256').update(set.uploadToken).digest('hex'));}finally{db.close();}});
await check('reopen bytes auth jobs',()=>{const latest=store.createJob(set.setId);store.close();store=new CaptureStore({databasePath:dbPath,mediaDirectory:media,maxClipBytes:64});assert(store.authenticateUpload(set.setId,set.uploadToken));assert.equal(store.getSet(set.setId).clipCount,3);assert.equal(store.createJob(set.setId).jobId,latest.jobId);assert(readdirSync(media).some(f=>readFileSync(join(media,f)).equals(b)));});
} finally {
 store.close();
 assert(scratch.startsWith(join(tmpdir(),'haunt-capture-fixed-')));
 rmSync(scratch,{recursive:true,force:true});
}
});
