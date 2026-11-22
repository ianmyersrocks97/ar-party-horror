'use strict';
// Record actual candidate execution. Passing a command does not mark roster IDs verified.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),[label,command,...args]=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(label||'')||!command)throw Error('Usage: node run-checks.cjs label command [args...]');
if(args.includes('--test'))for(const arg of args)if(/\.(?:cjs|mjs|js)$/.test(arg)&&!/[?*\[\]{}]/.test(arg)&&!fs.existsSync(path.resolve(root,arg)))throw Error(`Explicit test file does not exist: ${arg}`);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');let files={};
function collect(relative){const absolute=path.join(root,relative);for(const entry of fs.readdirSync(absolute,{withFileTypes:true})){const rel=relative+'/'+entry.name;if(entry.isDirectory()){if(!['evidence','test_runs','baseline','node_modules'].includes(entry.name))collect(rel);}else if(/\.(cjs|mjs|js|json|html|css|py)$/.test(entry.name))files[rel]=sha(fs.readFileSync(path.join(root,rel)));}}
collect('gameplay-dev/minotaur-scene/sandbox/content');
for(const rel of ['gameplay-dev/minotaur-scene/server.cjs','gameplay-dev/minotaur-scene/sandbox/contract.cjs','ops/haunt-build/campaign.py'])files[rel]=sha(fs.readFileSync(path.join(root,rel)));
const git=(...a)=>spawnSync('git',a,{cwd:root,encoding:'utf8',windowsHide:true}).stdout.trim();
const runDir=fs.mkdtempSync(path.join(__dirname,'test_runs',label+'-'));
const before={schema:'haunt-check-run/1',label,startedAt:new Date().toISOString(),cwd:root,command:[command,...args],commit:git('rev-parse','HEAD'),branch:git('branch','--show-current'),sourceFiles:files,sourceDigest:sha(JSON.stringify(files)),trackedDiffSha256:sha(git('diff','--binary')),status:'RUNNING'};
fs.writeFileSync(path.join(runDir,'result.json'),JSON.stringify(before,null,2)+'\n');
const result=spawnSync(command,args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:30*1024*1024});
const log=(result.stdout||'')+(result.stderr||'')+(result.error?'\n'+String(result.error):'');
fs.writeFileSync(path.join(runDir,'command.log'),log);
files={};collect('gameplay-dev/minotaur-scene/sandbox/content');
for(const rel of ['gameplay-dev/minotaur-scene/server.cjs','gameplay-dev/minotaur-scene/sandbox/contract.cjs','ops/haunt-build/campaign.py'])files[rel]=sha(fs.readFileSync(path.join(root,rel)));
const sourceChanges=[...new Set([...Object.keys(before.sourceFiles),...Object.keys(files)])].filter(rel=>before.sourceFiles[rel]!==files[rel]);
const after={...before,finishedAt:new Date().toISOString(),exitCode:result.status,signal:result.signal,status:result.status!==0?'FAIL':sourceChanges.length?'SOURCE_CHANGED':'PASS',sourceChanges,logSha256:sha(log)};
fs.writeFileSync(path.join(runDir,'result.json'),JSON.stringify(after,null,2)+'\n');
process.stdout.write(log);process.stdout.write('\nEvidence: '+path.relative(root,runDir)+' ('+after.status+')\n');process.exitCode=after.status==='PASS'?0:1;
