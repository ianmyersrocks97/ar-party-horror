import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const root='D:/AR-Party-Horror',origin='http://127.0.0.1:61469',report={};
for(const [name,url] of Object.entries({mapper:origin+'/api/room-mapper',house:'http://127.0.0.1:3000/health',locationAsset:origin+'/assets/room-location-panel.mjs',publicRelease:'https://mominc.online/download/haunt/release.json'})){
 const response=await fetch(url,{signal:AbortSignal.timeout(15000)});if(response.status!==200)throw new Error(name+' returned '+response.status);
 const body=await response.text();report[name]={status:response.status,...(name==='publicRelease'?{versionCode:JSON.parse(body).versionCode}:{})};
 if(name==='locationAsset'&&!body.includes('Location gameplay'))throw new Error('Old location asset served.');
}
const apk=await fetch('http://192.168.0.7:61469/downloads/haunt-v6-location-test.apk',{signal:AbortSignal.timeout(30000)});
if(apk.status!==200)throw new Error('LAN APK endpoint is unavailable: '+apk.status);
const digest=createHash('sha256');let bytes=0;for await(const chunk of apk.body){digest.update(chunk);bytes+=chunk.byteLength;}
const sha256=digest.digest('hex'),expected=JSON.parse(readFileSync('D:/outputs/haunt-room-384TGS-20261117/location-build-verification.json'));
if(sha256!==expected.sha256||bytes!==expected.bytes)throw new Error('LAN APK bytes/hash differ from the verified build.');
report.lanApk={status:200,bytes,sha256,contentType:apk.headers.get('content-type')};
const runtime=JSON.parse(readFileSync(join(root,'host/.room-mapper/running.json'))),require=createRequire(join(root,'host/.room-mapper/package.json'));
const Database=require('better-sqlite3'),db=new Database(join(runtime.dataDirectory,'data/ar-party-horror.db'),{readonly:true});
try {const job=db.prepare("SELECT job_id,status,revision,output_directory FROM jobs WHERE set_id LIKE '384TGS-%' ORDER BY updated_at DESC LIMIT 1").get();
 if(job?.status!=='reconstruction_preview'||job.revision!==1)throw new Error('Submitted room did not survive mapper restart.');
 const room=JSON.parse(readFileSync(join(job.output_directory,'room/scene-index.json')));
 if(room.sourcePlySha256!=='8d80ff045e1e3d73ea3bd8beb99254a25145947c26603f07af4a5d184e41fc96')throw new Error('Submitted room was replaced.');
 report.submittedRoom={jobId:job.job_id,status:job.status,revision:job.revision,frameId:room.sourcePlySha256,gaussianCount:room.gaussianCount,objects:room.objects.length};
 report.runtime={pid:runtime.pid,port:runtime.port};
}finally{db.close();}
writeFileSync(new URL('./live-verification.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
