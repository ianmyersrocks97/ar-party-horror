import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const appRoot='D:/AR-Party-Horror';
const require=createRequire(join(appRoot,'host/.room-mapper/package.json'));
const Database=require('better-sqlite3');
const runtime=JSON.parse(readFileSync(join(appRoot,'host/.room-mapper/running.json'),'utf8'));
const db=new Database(join(runtime.dataDirectory,'data/ar-party-horror.db'),{readonly:true});
try {
  const jobs=db.prepare('SELECT job_id,set_id,status,revision,output_directory FROM jobs ORDER BY updated_at DESC LIMIT 5').all();
  const privateFile=JSON.parse(readFileSync(join(appRoot,'host/.room-mapper/ian-room.private.json'),'utf8'));
  const safe=(value,key='')=>{
    if(/token|secret|password|controller|qr/i.test(key))return '[private]';
    if(typeof value==='string' && /^https?:/.test(value)){const url=new URL(value);return url.origin+url.pathname;}
    if(Array.isArray(value))return value.map(v=>safe(v));
    if(value && typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,safe(v,k)]));
    return value;
  };
  console.log(JSON.stringify({runtime:{pid:runtime.pid,port:runtime.port},jobs,privateStateStructure:safe(privateFile)},null,2));
  const job=jobs.find(j=>j.set_id.startsWith('384TGS-'));
  if(job){
    const manifest=JSON.parse(readFileSync(join(job.output_directory,'room/scene-index.json'),'utf8'));
    const summary={jobId:job.job_id,setId:job.set_id,status:job.status,captureRevision:job.revision,
      sourcePlySha256:manifest.sourcePlySha256,gaussianCount:manifest.gaussianCount,
      objectCount:manifest.objects.length,up:manifest.camera.up,scaleCalibrated:manifest.scaleCalibrated};
    writeFileSync(new URL('./runtime-before.json',import.meta.url),JSON.stringify(summary,null,2));
    console.log(JSON.stringify({actualRoom:summary},null,2));
  }
}finally{db.close();}
