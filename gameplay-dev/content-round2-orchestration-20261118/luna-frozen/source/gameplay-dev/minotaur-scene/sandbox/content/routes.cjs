'use strict';
const crypto=require('node:crypto');
const C=require('./catalog.cjs'),{ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs');
const roomStore=require('../storage.cjs');
const runs=new Map();
const MAX_RUNS=16,MAX_RUN_AGE_MS=60*60*1000;
function pruneRuns(now=Date.now()){for(const [id,entry] of runs)if(now-entry.opened>MAX_RUN_AGE_MS)runs.delete(id);}
async function body(req,limit=32768){let text='',size=0;for await(const b of req){size+=b.length;if(size>limit)throw Object.assign(Error('Payload too large'),{status:413});text+=b;}try{return JSON.parse(text||'{}')}catch{throw Object.assign(Error('Invalid JSON'),{status:400})}}
function send(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));}
async function handle(req,res,root){const url=new URL(req.url,'http://localhost'),p=url.pathname;
  try{
    if(p==='/sandbox/content/api/catalog'&&req.method==='GET'){send(res,200,{schemaVersion:C.VERSION,scenarios:C.scenarios,professions:C.professions,itemTypes:C.itemTypes,instances:C.instanceIds});return true;}
    if(p==='/sandbox/content/api/layout'&&req.method==='GET'){const roomId=url.searchParams.get('roomId'),room=roomStore.readLayout(root,roomId),layout=S.readLayout(root,roomId,room);send(res,200,{room,layout});return true;}
    if(p==='/sandbox/content/api/layout'&&req.method==='PUT'){const input=await body(req),room=roomStore.readLayout(root,input.roomId),next=S.saveLayout(root,input.roomId,input,room);send(res,200,next);return true;}
    if(p==='/sandbox/content/api/run'&&req.method==='POST'){const input=await body(req),room=roomStore.readLayout(root,input.roomId),layout=S.readLayout(root,input.roomId,room);pruneRuns();if(runs.size>=MAX_RUNS)throw Object.assign(Error('Content session limit reached'),{status:503});const runtime=new ContentRuntime({room,layout});runs.set(runtime.state.id,{runtime,tokens:new Map(),opened:Date.now()});send(res,201,{id:runtime.state.id,state:runtime.snapshot()});return true;}
    const m=/^\/sandbox\/content\/api\/run\/([0-9a-f-]{36})(?:\/(join|command|state))?$/.exec(p);if(m){const entry=runs.get(m[1]);if(!entry)throw Object.assign(Error('Run not found'),{status:404});if(m[2]==='join'&&req.method==='POST'){const input=await body(req),actor=crypto.randomUUID(),token=crypto.randomBytes(24).toString('hex');entry.tokens.set(token,actor);entry.runtime.join(actor,input.name||'Participant');send(res,201,{actor,token,state:entry.runtime.snapshot()});return true;}if(m[2]==='state'&&req.method==='GET'){send(res,200,entry.runtime.snapshot());return true;}if(m[2]==='command'&&req.method==='POST'){const input=await body(req),actor=entry.tokens.get(req.headers.authorization?.replace(/^Bearer /,''));if(!actor||input.actor!==actor)throw Object.assign(Error('Participant authentication failed'),{status:401});const state=entry.runtime.command(input);send(res,200,state);return true;}}
    return false;
  }catch(e){send(res,e.status||((e.code==='CONFLICT')?409:400),{error:e.message,code:e.code||'INVALID'});return true;}
}
module.exports={handle,runs,pruneRuns,MAX_RUNS,MAX_RUN_AGE_MS};
