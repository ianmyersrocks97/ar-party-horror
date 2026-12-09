// An isolated copy of Ian's actual reconstruction metadata and hardlinked PLYs.
// Browser tests can save synthetic calibration/GPS here without changing his room.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,copyFileSync,linkSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
const appRoot='D:/AR-Party-Horror';
const require=createRequire(join(appRoot,'host/.room-mapper/package.json'));
const express=require('express'), Database=require('better-sqlite3');
const runtime=JSON.parse(readFileSync(join(appRoot,'host/.room-mapper/running.json'),'utf8'));
const db=new Database(join(runtime.dataDirectory,'data/ar-party-horror.db'),{readonly:true});
const job=db.prepare("SELECT job_id,output_directory FROM jobs WHERE set_id LIKE '384TGS-%' AND status='reconstruction_preview' ORDER BY updated_at DESC LIMIT 1").get();
db.close();
if(!job)throw new Error('The saved actual room reconstruction is unavailable.');
const output=mkdtempSync(join(appRoot,'gameplay-dev/spatial-takeover-20261117/fixture-'));
const room=join(output,'room'), source=join(job.output_directory,'room');mkdirSync(room);
const manifest=JSON.parse(readFileSync(join(source,'scene-index.json'),'utf8'));
copyFileSync(join(source,'scene-index.json'),join(room,'scene-index.json'));
for(const name of [manifest.background,...manifest.objects.map(o=>o.ply)].filter(Boolean))linkSync(join(source,name),join(room,name));
const {createRoomSceneRouter}=await import(pathToFileURL(join(appRoot,'host/.room-mapper/prepared-dist/room-scene-routes.js')));
const app=express();app.use(express.json());
app.use('/room',createRoomSceneRouter((req,res)=>{
  if(req.headers.authorization!=='Bearer spatial-fixture'){res.status(401).json({error:'Unauthorized fixture'});return null;}
  return output;
}));
app.get('/assets/room-editor.mjs',(_req,res)=>res.type('application/javascript').sendFile(join(appRoot,'gameplay-dev/spatial-takeover-20261117/room-editor.staged.mjs')));
for(const file of ['room-paint.mjs','room-spatial-panel.mjs'])app.get('/assets/'+file,(_req,res)=>res.type('application/javascript').sendFile(join(appRoot,'host/src',file)));
app.get('/assets/gaussian-splats-3d.module.js',(_req,res)=>res.type('application/javascript').sendFile(join(appRoot,'host/assets/gaussian-splats-3d.module.js')));
app.use('/assets/three',express.static(join(appRoot,'gameplay-dev/asset-lab/vendor/three')));
app.get('/health',(_req,res)=>res.json({ready:true,sourceJob:job.job_id}));
app.get('/',(_req,res)=>res.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;color:#eee;background:#10131b;font:16px system-ui}input,select,button{font:inherit}#mapPreview{width:100%;height:80vh}*{box-sizing:border-box}</style><script type="importmap">{"imports":{"three":"/assets/three/build/three.module.js","three/addons/":"/assets/three/examples/jsm/"}}</script></head><body><div id="mapPreview"></div><script type="module">import {showRoomEditor} from '/assets/room-editor.mjs';const container=document.querySelector('#mapPreview');try{const manifest=await(await fetch('/room/manifest',{headers:{Authorization:'Bearer spatial-fixture'}})).json();window.roomController=await showRoomEditor(container,'/room','spatial-fixture',manifest);container.dataset.state='loaded';}catch(error){container.dataset.state='error';container.textContent=error.message;console.error(error);}</script></body></html>`));
const port=Number(process.env.HAUNT_SPATIAL_FIXTURE_PORT || '61470');
const server=app.listen(port,'127.0.0.1',()=>{
  writeFileSync(join(dirname(output),'browser-fixture.json'),JSON.stringify({port,output,sourceJob:job.job_id,gaussianCount:manifest.gaussianCount,objects:manifest.objects.length},null,2));
  console.log('Spatial fixture ready at http://127.0.0.1:'+port);
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{server.closeAllConnections();server.close(()=>process.exit(0));});
