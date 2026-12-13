// Actual original-video HTTP upload -> local GPU job -> authenticated GLB download.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {createRequire} from 'node:module';

const root='D:/AR-Party-Horror';
const evidence=join(root,'gameplay-dev/reconstruction-overseer-20261117');
const privateState=join(root,'host/.qa/reconstruction-overseer-runtime.private.json');
const resumed=process.argv.includes('--resume') ? JSON.parse(await readFile(privateState,'utf8')) : null;
const data=resumed?.data ?? await mkdtemp(join(evidence,'http-real-room-')); // Never changes the saved live room.
process.chdir(data);
Object.assign(process.env, {
  PORT:'0',HOST:'127.0.0.1',HAUNT_APP_ROOT:root,
  HAUNT_RECON_PYTHON:join(root,'reconstruction/.venv/Scripts/python.exe'),
  HAUNT_RECON_CHECKPOINT:'C:/Users/ianmy/.cache/haunt/map-anything-apache',
  HAUNT_RECON_ENCODER:'C:/Users/ianmy/.cache/haunt/dinov2-source',
  HAUNT_RECON_BACKEND:'mapanything-apache',HAUNT_RECON_MAX_FRAMES:'12',
  HAUNT_MAP_OUTPUT_ROOT:join(data,'maps'),HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',
});
const {httpServer}=await import(pathToFileURL(join(root,'host/.room-mapper/dist/server.js')).href);
if(!httpServer.listening)await once(httpServer,'listening');
const origin='http://127.0.0.1:'+httpServer.address().port;
const api=(path,{token,body,method='GET',headers={},stream}={})=>fetch(origin+path,{
  method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},
  body:stream??(body?JSON.stringify(body):undefined),...(stream?{duplex:'half'}:{}),signal:AbortSignal.timeout(60000),
});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
try {
  const identity=await (await api('/api/room-mapper')).json();
  assert.equal(identity.reconstructionBackend,'mapanything-apache');
  let pc=resumed?.pc,set=resumed?.set;
  if(!resumed) {
  const pcResponse=await api('/api/desktop/parties',{method:'POST',body:{hostName:'Apache room check'}});
  assert.equal(pcResponse.status,200,await pcResponse.clone().text());
  pc=await pcResponse.json();
  const setResponse=await api('/api/desktop/parties/'+pc.partyId+'/captures',{method:'POST',token:pc.controllerToken});
  assert.equal(setResponse.status,200,await setResponse.clone().text());
  set=await setResponse.json();
  }
  const manifest=JSON.parse(await readFile(join(root,'gameplay-dev/room-usability-fix-20261117/candidate/manifest.json'),'utf8'));
  const source=[];
  for(const [index,clip] of manifest.clips.entries()) {
    const bytes=await readFile(clip.filePath);
    if(!resumed) {
    const uploaded=await api('/api/captures/'+set.setId+'/clips',{
      method:'POST',token:set.uploadToken,stream:createReadStream(clip.filePath),
      headers:{'Content-Type':'video/mp4','Content-Length':String(bytes.length),'X-Filename':'original-room-'+index+'.mp4'},
    });
    assert.equal(uploaded.status,201,await uploaded.text());
    }
    source.push({bytes:bytes.length,sha256:hash(bytes)});
  }
  await writeFile(privateState,JSON.stringify({data,pc,set}),{mode:0o600});
  const requested=await api('/api/captures/'+set.setId+'/map-jobs',{method:'POST',token:set.uploadToken});
  assert.equal(requested.status,200);
  const requestedJob=await requested.json();
  let job=requestedJob;
  const started=Date.now();
  while(['awaiting_backend','running'].includes(job.status)) {
    assert(Date.now()-started<10*60*1000,'Actual reconstruction exceeded verification budget');
    await new Promise(resolve=>setTimeout(resolve,1000));
    const response=await api('/api/captures/'+set.setId,{token:set.uploadToken});
    assert.equal(response.status,200);
    job=(await response.json()).latestJob;
  }
  assert.equal(job.status,'reconstruction_preview',JSON.stringify(job));
  assert.equal(job.result.backend,'mapanything-apache');
  assert.equal(job.result.clipCount,2);
  assert.equal(job.result.frameCount,12);
  const scenePath='/api/captures/'+set.setId+'/map-jobs/'+job.jobId+'/scene';
  assert.ok([401,403].includes((await api(scenePath)).status));
  const response=await api(scenePath,{token:set.uploadToken});
  assert.equal(response.status,200);
  const downloaded=Buffer.from(await response.arrayBuffer());
  assert.equal(downloaded.subarray(0,4).toString(),'glTF');
  assert.equal(downloaded.readUInt32LE(8),downloaded.length);
  const Database=createRequire(pathToFileURL(join(root,'host/.room-mapper/dist/database.js')))('better-sqlite3');
  const db=new Database(join(data,'data/ar-party-horror.db'),{readonly:true});
  const saved=db.prepare('SELECT output_directory FROM jobs WHERE job_id=?').get(job.jobId);
  db.close();
  const output=saved.output_directory;
  assert.equal(hash(downloaded),hash(await readFile(join(output,'scene.glb'))));
  const pkg=JSON.parse(await readFile(join(output,'room-package.json'),'utf8'));
  assert.equal(pkg.jobId,job.jobId);
  assert.equal(pkg.assets.collision,null);
  assert.equal(pkg.roomToARWorld,null);
  assert.deepEqual(pkg.sourceClips.map(c=>({bytes:c.bytes,sha256:c.sha256})),source);
  const report={pass:true,scope:'Actual original MP4 bytes via HTTP to isolated real host, GPU and authenticated download; no browser/phone qualification',
    identity,jobId:job.jobId,source,output,glbBytes:downloaded.length,glbSha256:hash(downloaded),result:job.result,
    sourceAndPackageHashesMatch:true,missingCapabilityDenied:true,physicalPhoneQualified:false,checkedAt:new Date().toISOString()};
  if(resumed) {
    const previous=JSON.parse(await readFile(join(evidence,'real-flow-verification.json'),'utf8'));
    assert.equal(report.jobId,previous.jobId);
    assert.equal(report.glbSha256,previous.glbSha256);
    assert.deepEqual(report.result,previous.result);
    report.sameJobAndDownloadedBytesAfterRestart=true;
  }
  await writeFile(join(evidence,resumed?'real-flow-restart-verification.json':'real-flow-verification.json'),JSON.stringify(report,null,2));
  console.log('REAL_FLOW_PASS '+JSON.stringify({glbBytes:downloaded.length,jobId:job.jobId,backend:job.result.backend}));
  process.emit('SIGTERM');
} catch(error) {
  await writeFile(join(evidence,'real-flow-failure.json'),JSON.stringify({error:String(error),stack:error.stack},null,2));
  console.error(error);
  process.emit('uncaughtException',error); // Real host cleanup, including owned Python child; exit 1.
}
