'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'baseline-manifest.json'),'utf8'));
const exceptions=['gameplay-dev/minotaur-scene/server.cjs','gameplay-dev/minotaur-scene/sandbox/index.html','gameplay-dev/minotaur-scene/PREPARED.md'];
const protectedFiles=[...baseline.protectedFiles,...baseline.priorAcceptedSource.filter(f=>!exceptions.includes(f.path))];
const protectedChanges=protectedFiles.filter(f=>!fs.existsSync(path.join(root,f.path))||sha(path.join(root,f.path))!==f.sha256);
function files(dir){if(!fs.existsSync(dir))return[];return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{if(['evidence','data','review-evidence','node_modules'].includes(e.name))return[];const p=path.join(dir,e.name);return e.isDirectory()?files(p):/\.(cjs|mjs|js|json|html|css|md)$/.test(e.name)?[p]:[];});}
const created=files(path.join(root,'gameplay-dev/minotaur-scene/sandbox/content')).map(p=>path.relative(root,p).replaceAll('\\','/'));
const diffs=[];for(const file of exceptions){const before=path.join(__dirname,'baseline',file),after=path.join(root,file);if(sha(before)===sha(after))continue;const d=spawnSync('git',['diff','--no-index','--',before,after],{encoding:'utf8',maxBuffer:16*1024*1024});if(![0,1].includes(d.status))throw Error(d.stderr);diffs.push(d.stdout);}
for(const file of created){const contents=fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');const lines=contents.replace(/\n$/,'').split('\n');diffs.push(`diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(l=>'+'+l).join('\n')}\n`);}
const manifest={recordedAt:new Date().toISOString(),baseCommit:baseline.baseCommit,branch:baseline.branch,interfaceVersion:'horror-content/1',protectedFileCount:protectedFiles.length,protectedChanges,files:[...exceptions,...created].map(p=>({path:p,sha256:sha(path.join(root,p))}))};
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');fs.writeFileSync(path.join(__dirname,'source-diff.patch'),diffs.join('\n'));
console.log(JSON.stringify({files:manifest.files.length,protectedFileCount:protectedFiles.length,protectedChanges}));if(protectedChanges.length)process.exitCode=1;
