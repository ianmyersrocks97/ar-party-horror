'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const http = require('node:http');
const https = require('node:https');
const { performance } = require('node:perf_hooks');
const catalogRoute = '/sandbox/content/api/dressing/catalog?limit=1&offset=0';
const catalogSchema = 'haunt-local-catalog/1';
const args = process.argv.slice(2), jsonOut = args.includes('--json');
const rootIndex = args.indexOf('--root');
if (rootIndex >= 0 && (!args[rootIndex+1] || args[rootIndex+1].startsWith('--'))) throw Error('--root requires a directory');
const positional = args.filter((arg,i)=>arg!=='--json' && arg!=='--root' && (rootIndex<0 || i!==rootIndex+1));
if (positional.length > 1 || positional.some(arg=>!['doctor','smoke'].includes(arg))) throw Error('Use doctor or smoke, with optional --root DIRECTORY and --json');
const valueAfter = key => { const i=args.indexOf(key); return i>=0 ? args[i+1] : undefined; };
const root = path.resolve(valueAfter('--root') || path.join(__dirname, '..'));
const out = { at: new Date().toISOString(), command: positional[0] || 'doctor', root, checks: [], blockers: [], advice: [] };
function add(name, ok, detail, blocking=true) { out.checks.push({name,ok,detail}); if(!ok&&blocking) out.blockers.push(name); }
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function run(cmd, argv, ms=1500) { const r=spawnSync(cmd,argv,{cwd:root,encoding:'utf8',timeout:ms,windowsHide:true}); return {code:r.status, text:(r.stdout||'').trim(), error:r.error?.message}; }
// Wall-clock deadline also bounds servers that continuously trickle response bytes.
function request(url, {max=65536, timeout=2000, method='GET', body}={}) {
 return new Promise(resolve=>{
  let req, done=false;
  const finish=result=>{if(done)return;done=true;clearTimeout(timer);resolve(result);};
  const timer=setTimeout(()=>{finish({error:`HTTP deadline exceeded (${timeout} ms)`});req?.destroy();},timeout);
  const payload=body===undefined?undefined:JSON.stringify(body);
  try {
   const client=url.startsWith('https:')?https:http;
   req=client.request(url,{method,headers:{connection:'close',...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{})}},res=>{
    let chunks=[],n=0;
    res.on('data',c=>{n+=c.length;if(n>max){finish({error:'response exceeds byte cap'});req.destroy();}else chunks.push(c);});
    res.on('end',()=>finish({status:res.statusCode,body:Buffer.concat(chunks).toString('utf8'),bytes:n}));
    res.on('aborted',()=>finish({error:'HTTP response aborted'}));
    res.on('error',e=>finish({error:e.message}));
   });
   req.on('error',e=>finish({error:e.message}));req.end(payload);
  }catch(e){finish({error:e.message});}
 });
}
function playwrightDependency(repoRoot, configured = process.env.HAUNT_PLAYWRIGHT_MODULE) {
  // Match gameplay-dev/test-playwright.cjs for the selected --root without
  // executing third-party code or starting a browser during diagnostics.
  const requested = configured || 'playwright';
  try {
    const entry = require.resolve(requested, { paths: [path.join(repoRoot, 'host')] });
    return { ok: true, detail: entry };
  } catch (error) {
    return { ok: false, detail: `Cannot resolve "${requested}" (${error.code}). Install Playwright in the repo or set HAUNT_PLAYWRIGHT_MODULE to its path.` };
  }
}

async function initializeCatalog(base, timeout = 15_000) {
  // The first API request loads all content definitions synchronously in this
  // process. Check elapsed time too, since that load can delay the HTTP timer.
  const start = performance.now();
  const result = await request(base + catalogRoute, { timeout });
  const elapsed = performance.now() - start;
  if (result.error) throw Error('Catalog startup failed. ' + result.error);
  if (elapsed > timeout) throw Error(`Catalog startup exceeded its ${timeout} ms deadline`);
  if (result.status !== 200) throw Error(`Catalog startup returned HTTP ${result.status}`);
  let catalog;
  try { catalog = JSON.parse(result.body); } catch { throw Error('Catalog startup returned invalid JSON'); }
  if (catalog?.schemaVersion !== catalogSchema) throw Error('Catalog startup returned an unexpected schema');
  return Math.ceil(elapsed);
}

async function doctor(){
 const git=run('git',['rev-parse','--show-toplevel']); add('git-root',git.code===0&&path.resolve(git.text)===root,git.code===0?git.text:(git.error||git.text));
 const branch=run('git',['branch','--show-current']), head=run('git',['rev-parse','HEAD']), dirty=run('git',['status','--porcelain']);
 add('git-state',branch.code===0&&head.code===0,`branch=${branch.text||'?'} HEAD=${head.text||'?'} dirty=${dirty.code===0?dirty.text.split(/\r?\n/).filter(Boolean).length:'?'}; workspace changes are expected` ,false);
 const remotes=run('git',['remote']); add('git-remotes',remotes.code===0,remotes.text||'(none)',false);
 for(const [name,dir] of [['project',root],['temp',os.tmpdir()]]){try{const st=fs.statfsSync(dir);const free=st.bavail*st.bsize;add(`disk-${name}`,free>512*1024*1024,`${(free/1024/1024).toFixed(0)} MiB free`);}catch(e){add(`disk-${name}`,false,e.message);}}
 add('node',Number(process.versions.node.split('.')[0])>=18,process.version);
 const ws = path.join(root,'host/node_modules/ws/package.json');
 add('dependency-ws',fs.existsSync(ws),ws);
 const playwright = playwrightDependency(root);
 add('dependency-playwright',playwright.ok,playwright.detail);
 const evidence=require('./haunt-source.cjs').seals(root);
 for(const group of evidence.groups)add(`${group.name==='inputs'?'input':group.name}-seal`,group.count===group.expected&&!group.drift.length,`${evidence.baseline} ${group.count} files; drift=${group.drift.length}`);
 for(const [label,url,expected] of [['scene','http://127.0.0.1:3222/','Minotaur'],['content','http://127.0.0.1:3222/sandbox/content/',''],['dressing-client','http://127.0.0.1:3222/sandbox/content/dressing/client.mjs',''],['catalog','http://127.0.0.1:3222/sandbox/content/api/dressing/catalog?limit=1&offset=0','haunt-local-catalog/1'],['mapper','http://127.0.0.1:61469/map','']]){const r=await request(url);const ok=!r.error&&r.status===200&&(!expected||r.body.includes(expected));add(`http-${label}`,ok,r.error||`HTTP ${r.status}${r.body?.includes('haunt-local-catalog/1')?' schema=haunt-local-catalog/1':''}`);if(label==='content'&&r.status===404)out.advice.push('Port 3222 preview is stale: content route returns 404. Do not treat an HTTP 200 on / as the accepted source.');}
 if(out.blockers.includes('disk-project'))out.advice.push('Free project-drive space before builds or saves. No files were removed.');
 if(out.blockers.some(x=>x.startsWith('http-')))out.advice.push('Inspect the listening service and route responses; doctor never stops or restarts processes.');
 out.advice.push('Run `node tools/haunt-dev.cjs smoke` for a temporary isolated route and storage check.');
}
async function smoke(){
 const dataRoot=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-smoke-')); let instance; const timer=setTimeout(()=>{console.error('Smoke exceeded its 30-second deadline; ending the owned test process.');process.exit(124);},30000);
 try {const {createSceneServer}=require(path.join(root,'gameplay-dev/minotaur-scene/server.cjs'));instance=createSceneServer({port:0,sandboxDataRoot:dataRoot});const address=await instance.whenReady;const base=`http://127.0.0.1:${address.port}`;
 const startupMs = await initializeCatalog(base);
 add('smoke-catalog-startup',true,`Catalog ready in ${startupMs} ms`);
 for(const [name,route,expect] of [['scene','/','Minotaur'],['content','/sandbox/content/',''],['dressing-client','/sandbox/content/dressing/client.mjs',''],['catalog',catalogRoute,catalogSchema]]){const r=await request(base+route);add(`smoke-${name}`,!r.error&&r.status===200&&(!expect||r.body.includes(expect)),r.error||`HTTP ${r.status}`);}
 const r=await request(base+'/sandbox/api/layout/minotaur-room-a');add('smoke-layout-read',!r.error&&r.status===200, r.error||`HTTP ${r.status}`);
 if(r.status===200){
  const layout=JSON.parse(r.body),url=base+'/sandbox/api/layout/minotaur-room-a';
  layout.anchors.find(a=>a.id==='hall').position=[2.2,0,2];
  const saved=await request(url,{method:'PUT',body:layout});add('smoke-layout-save',saved.status===200,saved.error||`HTTP ${saved.status}`);
  const reload=await request(url),actual=reload.status===200?JSON.parse(reload.body):null;
  add('smoke-layout-reload',actual?.revision===layout.revision+1&&actual.anchors.find(a=>a.id==='hall').position[0]===2.2,actual?`revision=${actual.revision}; temporary room only`:reload.error||`HTTP ${reload.status}`);
  const conflict=await request(url,{method:'PUT',body:layout});add('smoke-stale-save-rejected',conflict.status===409,conflict.error||`HTTP ${conflict.status}`);
 }
 }catch(e){add('smoke-startup',false,e.message);}finally{
  // Keep the hard watchdog armed until close actually finishes.
  if(instance)await instance.close();
  try{fs.rmSync(dataRoot,{recursive:true,force:true});add('smoke-cleanup',true,'Owned server closed; temporary data removed');}catch(e){add('smoke-cleanup',false,e.message);}
  clearTimeout(timer);
 }
}
module.exports={request, playwrightDependency, initializeCatalog};
if(require.main===module)(async()=>{if(out.command==='smoke')await smoke();else await doctor();out.ok=out.blockers.length===0;if(jsonOut)process.stdout.write(JSON.stringify(out,null,2)+'\n');else{for(const c of out.checks)console.log(`${c.ok?'PASS':'FAIL'} ${c.name}: ${c.detail}`);for(const a of out.advice)console.log(`NEXT ${a}`);console.log(out.ok?'Setup check passed.':'Setup check found blockers.');}process.exitCode=out.ok?0:1;})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
