'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),out=path.join(__dirname,'terra-cycle1-sealed');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'source-manifest.json'),'utf8'));
fs.mkdirSync(out,{recursive:true});
for(const f of manifest.files){const dest=path.join(out,'source',f.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,f.path),dest);}
for(const name of ['source-manifest.json','source-diff.patch'])fs.copyFileSync(path.join(__dirname,name),path.join(out,name));
fs.cpSync(path.join(root,'gameplay-dev/minotaur-scene/sandbox/evidence/terra-cycle1'),path.join(out,'evidence'),{recursive:true});
fs.copyFileSync(path.join(root,'gameplay-dev/minotaur/qualification.tap'),path.join(out,'evidence/engine-full.tap'));
const diff=spawnSync('git',['diff','--no-index','--',path.join(__dirname,'luna-stage1/source'),path.join(out,'source')],{encoding:'utf8',maxBuffer:8*1024*1024});
if(![0,1].includes(diff.status))throw Error(diff.stderr);
fs.writeFileSync(path.join(out,'repair-diff.patch'),diff.stdout);
console.log(JSON.stringify({sealed:out,files:manifest.files.length,protectedChanges:manifest.protectedChanges}));
