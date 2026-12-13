import Database from '../../host/.room-mapper/node_modules/better-sqlite3/lib/index.js';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
const jobId='384TGS-set-1794944404249-qv3c1dm-job-1794944518658-4y4y7ky';
const enqueue=process.argv.includes('--enqueue');
const db=new Database(join(process.env.LOCALAPPDATA,'Haunt','RoomMapper','data','ar-party-horror.db'),{readonly:!enqueue});
try{
  const job=db.prepare('SELECT j.*,c.revision AS current_revision,c.party_id,r.phase FROM jobs j JOIN capture_sets c ON c.set_id=j.set_id JOIN rooms r ON r.id=c.party_id WHERE j.job_id=?').get(jobId);
  if(!job)throw new Error('Original room job is missing.');
  console.log(JSON.stringify({jobId:job.job_id,status:job.status,revision:job.revision,currentRevision:job.current_revision,phase:job.phase,backend:JSON.parse(job.result_json||'{}').backend}));
  if(!enqueue)process.exitCode=0;
  else{
    if(job.status!=='reconstruction_preview'||job.revision!==job.current_revision||job.phase==='ended')throw new Error('Room changed; refusing to enqueue an obsolete capture.');
    if(db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE status IN ('running','awaiting_backend')").get().n)throw new Error('Another room is currently queued or running.');
    writeFileSync(new URL('previous-job-before-gaussian-rebuild.json',import.meta.url),JSON.stringify(job,null,2),{flag:'wx'});
    const changed=db.prepare("UPDATE jobs SET status='awaiting_backend',result_json=NULL,error_text=NULL,output_directory=NULL,updated_at=? WHERE job_id=? AND status='reconstruction_preview' AND revision=?").run(Date.now(),jobId,job.revision);
    if(changed.changes!==1)throw new Error('Room changed while enqueueing.');
    console.log('Queued the same saved video for the new combined backend. Original output files preserved.');
  }
}finally{db.close();}
