// Read-only hardlinks to the submitted room's geometry, independent writable metadata.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,copyFileSync,linkSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const appRoot='D:/AR-Party-Horror',require=createRequire(join(appRoot,'host/.room-mapper/package.json'));
const express=require('express'),Database=require('better-sqlite3');
const state=JSON.parse(readFileSync(join(appRoot,'host/.room-mapper/running.json'))),db=new Database(join(state.dataDirectory,'data/ar-party-horror.db'),{readonly:true});
const job=db.prepare("SELECT job_id,set_id,output_directory FROM jobs WHERE set_id LIKE '384TGS-%' AND status='reconstruction_preview' ORDER BY updated_at DESC LIMIT 1").get();db.close();
if(!job)throw new Error('Submitted room is unavailable.');
const output=mkdtempSync(join(appRoot,'gameplay-dev/location-play-20261117/fixture-'));mkdirSync(join(output,'room'));
const manifest=JSON.parse(readFileSync(join(job.output_directory,'room/scene-index.json')));
copyFileSync(join(job.output_directory,'room/scene-index.json'),join(output,'room/scene-index.json'));
for(const name of [manifest.background,...manifest.objects.map(o=>o.ply)].filter(Boolean))linkSync(join(job.output_directory,'room',name),join(output,'room',name));
linkSync(join(job.output_directory,'localization-index.npz'),join(output,'localization-index.npz'));
const {createRoomSceneRouter}=await import(pathToFileURL(join(appRoot,'host/.room-mapper/dist/room-scene-routes.js')));
const {registerRoomLocationRoutes}=await import(pathToFileURL(join(appRoot,'host/.room-mapper/dist/location-routes.js')));
const base='/api/captures/'+job.set_id+'/map-jobs/'+job.job_id,app=express();app.use(express.json({limit:'1500kb'}));
const authorized=(req,res)=>{if(req.headers.authorization!=='Bearer location-fixture'){res.status(403).json({error:'Wrong test capability.'});return false;}return true;};
app.use(base+'/room',createRoomSceneRouter((req,res)=>authorized(req,res)?output:null));
const location=registerRoomLocationRoutes(app,{appRoot,resolveMap:(req,res,auth)=>{
 if(req.params.jobId!==job.job_id||req.params.setId!==job.set_id){res.status(404).json({error:'Unknown test map'});return null;}
 if(auth&&!authorized(req,res))return null;return {output,partyId:'fixture-party'};
},stopParty:()=>location.stopParty('fixture-party')});
for(const file of ['room-editor.mjs','room-paint.mjs','room-spatial-panel.mjs','room-location-panel.mjs'])app.get('/assets/'+file,(_req,res)=>res.type('application/javascript').sendFile(join(appRoot,'host/src',file)));
app.get('/assets/gaussian-splats-3d.module.js',(_req,res)=>res.type('application/javascript').sendFile(join(appRoot,'host/assets/gaussian-splats-3d.module.js')));
app.use('/assets/three',express.static(join(appRoot,'gameplay-dev/asset-lab/vendor/three')));
app.get('/health',(_req,res)=>res.json({sourceJob:job.job_id,base,output,gaussianCount:manifest.gaussianCount,objectCount:manifest.objects.length}));
app.get('/',(_req,res)=>res.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#10131b;color:#eee;font:16px system-ui}button,input,select{font:inherit}*{box-sizing:border-box}#mapPreview{width:100%;height:auto}</style><script type="importmap">{"imports":{"three":"/assets/three/build/three.module.js","three/addons/":"/assets/three/examples/jsm/"}}</script></head><body><main id="mapPreview"></main><script type="module">import {showRoomEditor} from '/assets/room-editor.mjs';const view=document.querySelector('#mapPreview');try{const manifest=await(await fetch('${base}/room/manifest',{headers:{Authorization:'Bearer location-fixture'}})).json();window.roomController=await showRoomEditor(view,'${base}/room','location-fixture',manifest);view.dataset.state='loaded';}catch(error){view.dataset.state='error';view.textContent=error.message;console.error(error);}</script></body></html>`));
const server=app.listen(61473,'127.0.0.1',()=>console.log('Location fixture ready'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{location.close();server.closeAllConnections();server.close(()=>process.exit(0));});
