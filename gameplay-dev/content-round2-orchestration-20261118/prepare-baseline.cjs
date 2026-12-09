'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),prior=path.join(root,'gameplay-dev/metric-sandbox-orchestration-20261118');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const accepted=read(path.join(prior,'terra-cycle1-sealed/source-manifest.json'));
const protectedFiles=read(path.join(prior,'protected-hashes.json'));
const changed=[...accepted.files,...protectedFiles].filter(f=>sha(path.join(root,f.path))!==f.sha256);
if(changed.length)throw Error('Baseline drift: '+changed.map(f=>f.path).join(', '));
for(const f of accepted.files){const dest=path.join(__dirname,'baseline',f.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,f.path),dest);}
fs.writeFileSync(path.join(__dirname,'baseline-manifest.json'),JSON.stringify({recordedAt:new Date().toISOString(),branch:'master',baseCommit:accepted.baselineCommit,priorAcceptedSource:accepted.files,protectedFiles,priorTests:{engine:52,scene:14,sandbox:21},activation:'Prior process launches rejected; no updated local URL claimed live'},null,2)+'\n');
console.log(JSON.stringify({copiedSourceFiles:accepted.files.length,protectedFiles:protectedFiles.length,drift:changed.length}));
