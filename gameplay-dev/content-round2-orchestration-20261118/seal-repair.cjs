'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const cycle=Number(process.argv[2]);if(!Number.isInteger(cycle)||cycle<1||cycle>3)throw Error('Cycle must be 1..3');
const root=path.resolve(__dirname,'../..'),destination=path.join(__dirname,`terra-cycle${cycle}-sealed`),before=path.join(__dirname,cycle===1?'luna-frozen':`terra-cycle${cycle-1}-sealed`);
if(fs.existsSync(destination))throw Error('Refusing to overwrite a sealed cycle');
const current=JSON.parse(fs.readFileSync(path.join(__dirname,'source-manifest.json'),'utf8')),previous=JSON.parse(fs.readFileSync(path.join(before,'source-manifest.json'),'utf8'));
if(current.protectedChanges.length)throw Error('Protected source changed');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const entry of current.files)if(sha(path.join(root,entry.path))!==entry.sha256)throw Error(`Source changed after packaging: ${entry.path}`);
const patch=[];
for(const entry of current.files){const actual=path.join(root,entry.path),old=previous.files.find(e=>e.path===entry.path);if(old?.sha256===entry.sha256)continue;
 if(old){const diff=spawnSync('git',['diff','--no-index','--',path.join(before,'source',entry.path),actual],{encoding:'utf8',maxBuffer:32*1024*1024});if(![0,1].includes(diff.status))throw Error(diff.stderr);patch.push(diff.stdout);}
 else{const lines=fs.readFileSync(actual,'utf8').replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n');patch.push(`diff --git a/${entry.path} b/${entry.path}\nnew file mode 100644\n--- /dev/null\n+++ b/${entry.path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(l=>'+'+l).join('\n')}\n`);}}
for(const entry of previous.files)if(!current.files.some(e=>e.path===entry.path))throw Error(`Removed prior source needs explicit packaging: ${entry.path}`);
fs.mkdirSync(destination,{recursive:true});
for(const entry of current.files){const copy=path.join(destination,'source',entry.path);fs.mkdirSync(path.dirname(copy),{recursive:true});fs.copyFileSync(path.join(root,entry.path),copy);}
for(const file of ['source-manifest.json','source-diff.patch'])fs.copyFileSync(path.join(__dirname,file),path.join(destination,file));
fs.writeFileSync(path.join(destination,'repair-diff.patch'),patch.join('\n'));
console.log(JSON.stringify({cycle,files:current.files.length,protected:current.protectedFileCount,repairDiffBytes:Buffer.byteLength(patch.join('\n')),destination}));
