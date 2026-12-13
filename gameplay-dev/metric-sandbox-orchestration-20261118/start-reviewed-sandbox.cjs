'use strict';
const {createSceneServer}=require('../minotaur-scene/server.cjs');
const instance=createSceneServer({port:3223});
instance.whenReady.then(a=>console.log('Reviewed metric sandbox: http://127.0.0.1:'+a.port+'/sandbox')).catch(async e=>{console.error(e);await instance.close();process.exitCode=1;});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>instance.close());
