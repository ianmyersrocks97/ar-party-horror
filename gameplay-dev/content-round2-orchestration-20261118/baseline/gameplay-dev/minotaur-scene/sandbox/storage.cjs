'use strict';
const fs=require('node:fs');const path=require('node:path');const {layouts,validateRoom,clone,fail}=require('./contract.cjs');
const allowed=new Map(layouts.map(x=>[x.roomId,x]));
function target(root,id){if(!allowed.has(id)||!/^[a-z0-9-]{1,48}$/.test(id))fail('Layout not allowed','NOT_FOUND');const base=path.resolve(root),file=path.resolve(base,id+'.json');if(!file.startsWith(base+path.sep))fail('Invalid path');return file;}
function readLayout(root,id){const file=target(root,id),base=allowed.get(id);let room=clone(base);try{room=JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}validateRoom(room,base);return room;}
function saveLayout(root,id,input){const file=target(root,id),base=allowed.get(id);if(!input||input.roomId!==id)fail('Payload room mismatch');const current=readLayout(root,id);if(input.revision!==current.revision)fail(`Revision conflict: current revision is ${current.revision}`,'CONFLICT');const next=clone(input);next.revision=current.revision+1;validateRoom(next,base);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+process.pid+'.'+Math.random().toString(16).slice(2)+'.tmp';try{fs.writeFileSync(temp,JSON.stringify(next,null,2),{flag:'wx'});fs.renameSync(temp,file);}finally{try{fs.unlinkSync(temp);}catch{}}return next;}
module.exports={readLayout,saveLayout};
