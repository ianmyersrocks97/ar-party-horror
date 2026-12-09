'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{EventEmitter}=require('node:events');
const file='D:/AR-Party-Horror/gameplay-dev/minotaur-scene/server.cjs';
function harness(){let handler;const backends=[];
 class Server extends EventEmitter{listen(port,host,cb){this.listening=true;cb();}address(){return{port:12345};}close(cb){this.listening=false;cb();}}
 class Wss extends EventEmitter{constructor(){super();this.clients=new Set();}close(cb){cb();}}
 const createDevServer=()=>{let resolve;const backend={whenReady:new Promise(r=>resolve=r),closeCount:0,engine:{_state:{players:new Map()}},async close(){this.closeCount++;},resolve(){resolve({port:20000+backends.indexOf(backend)});}};backends.push(backend);if(backends.length===1)backend.resolve();return backend;};
 const module={exports:{}};function customRequire(id){if(id==='node:http')return{createServer(fn){handler=fn;return new Server();}};if(id==='../../host/node_modules/ws')return{WebSocketServer:Wss};if(id==='../minotaur/server')return{createDevServer};return require(id);}
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:customRequire,module,exports:module.exports,__dirname:path.dirname(file),console,Buffer,process,setTimeout,clearTimeout});
 const dev=module.exports.createSceneServer({port:0});const responses=[];function request(method,url){const res={status:null,body:null,setHeader(){},writeHead(status){this.status=status;return this;},end(body){this.body=body;}};handler({method,url},res);responses.push(res);return res;}
 return{dev,backends,request,responses};}
const turn=()=>new Promise(r=>setImmediate(r));
(async()=>{const results={at:new Date().toISOString(),method:'Exact production server.cjs VM evaluation, deferred createDevServer readiness, stub network surfaces; no production source edits.'};
 const h=harness();await h.dev.whenReady;for(let i=0;i<12;i++)h.request('POST','/sandbox/api/session');results.concurrent={pending:h.backends.length-1,preReadyRejections:h.responses.filter(r=>r.status===503).length};for(const b of h.backends.slice(1))b.resolve();await turn();results.concurrent.created=h.responses.filter(r=>r.status===201).length;await h.dev.close();
 const s=harness();await s.dev.whenReady;const response=s.request('POST','/sandbox/api/session');await s.dev.close();const pending=s.backends[1];results.shutdown={pendingBackendCloseCalls:pending.closeCount};pending.resolve();await turn();results.shutdown.lateStatus=response.status;const id=JSON.parse(response.body).id;results.shutdown.snapshotAfterClose=s.request('GET',`/sandbox/api/session/${id}/snapshot`).status;results.shutdown.pendingBackendCloseCallsAfterLateReady=pending.closeCount;await pending.close();
 fs.writeFileSync(path.join(__dirname,'session-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));})();
