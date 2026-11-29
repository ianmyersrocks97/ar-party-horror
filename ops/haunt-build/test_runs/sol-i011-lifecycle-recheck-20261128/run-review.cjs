'use strict';
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process'), crypto=require('node:crypto'), A=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../..');
A.equal(root.toLowerCase(),'c:\\ar-party-horror');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
A.equal(git('branch','--show-current'),'build/haunt-full-roster-20261121');
const read=p=>fs.readFileSync(path.join(root,p));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const write=(p,v)=>fs.writeFileSync(path.join(__dirname,p),JSON.stringify(v,null,2)+'\n');
const frozen=JSON.parse(read('ops/haunt-build/test_runs/i011-root-lifecycle-20261128/candidate.json'));
const inputs=[...Object.keys(frozen.files),
 'ops/haunt-build/test_runs/i011-root-lifecycle-20261128/candidate.json',
 'ops/haunt-build/reviews/sol-i011-monster-control-source-contract.json',
 'ops/haunt-build/reviews/sol-i011-review-20261128.json',
 'ops/haunt-build/reviews/root-i011-small-repair-20261128.json',
 'ops/haunt-build/reviews/terra-i011-lifecycle-repair-20261128.json',
 'ops/haunt-build/test_runs/hi-followup-20261128/recheck-routing.json',
 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md',
 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',
 'gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs',
 'gameplay-dev/minotaur-scene/sandbox/contract.cjs'];
for(const d of ['sol-i011-review-20261128','i011-root-lifecycle-20261128','terra-i011-lifecycle-repair-20261128']) {
 for(const f of fs.readdirSync(path.join(root,'ops/haunt-build/test_runs',d))) {
  const p=`ops/haunt-build/test_runs/${d}/${f}`;
  if(fs.statSync(path.join(root,p)).isFile()) inputs.push(p);
 }
}
const manifest=()=>({at:new Date().toISOString(),cwd:root,branch:git('branch','--show-current'),head:git('rev-parse','HEAD'),hashes:Object.fromEntries([...new Set(inputs)].map(p=>[p,sha(read(p))]))});
if(process.argv[2]==='init') {
 A.equal(fs.existsSync(path.join(__dirname,'inputs-before.json')),false,'new lane only');
 const before=manifest(); write('inputs-before.json',before);
 for(const [p,h] of Object.entries(frozen.files)) {A.equal(before.hashes[p],h);A.equal(sha(cp.execFileSync('git',['show',`a97617b83bb8e047a471da130291f6566e9c9750:${p}`],{cwd:root})),h);}
 fs.copyFileSync(path.join(root,'ops/haunt-build/test_runs/sol-i011-review-20261128/contract-probes.cjs'),path.join(__dirname,'contract-probes.cjs'));
 const src='sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md';
 const lines=read(src).toString('utf8').split(/\r?\n/);
 write('source-evidence.json',{file:src,sha256:sha(read(src)),rows:[1,3,81,108].map(n=>({line:n,text:lines[n-1],sha256:sha(lines[n-1])}))});
 console.log(JSON.stringify({cwd:root,branch:before.branch,head:before.head,candidateMatches:true,inputs:inputs.length,copyIdentical:sha(read('ops/haunt-build/test_runs/sol-i011-review-20261128/contract-probes.cjs'))===sha(fs.readFileSync(path.join(__dirname,'contract-probes.cjs')))}));
} else if(process.argv[2]==='tests') {
 const results=[];
 for(const [label,p] of [['focused','gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.test.cjs'],['original-copied',path.relative(root,path.join(__dirname,'contract-probes.cjs'))],['independent',path.relative(root,path.join(__dirname,'independent-probes.cjs'))]]) {
  const args=['--test','--test-reporter=tap',p];
  const r=cp.spawnSync(process.execPath,args,{cwd:root,encoding:'utf8'});
  fs.writeFileSync(path.join(__dirname,`${label}.tap`),r.stdout+(r.stderr||''));
  results.push({label,cwd:root,command:[process.execPath,...args],exitCode:r.status,error:r.error?.message,counts:Object.fromEntries([...r.stdout.matchAll(/^# (tests|pass|fail) (\d+)/gm)].map(m=>[m[1],Number(m[2])])),log:`${label}.tap`,sha256:sha(r.stdout+(r.stderr||''))});
 }
 write('commands.json',results); console.log(JSON.stringify(results,null,2));
} else if(process.argv[2]==='seal') {
 const before=JSON.parse(fs.readFileSync(path.join(__dirname,'inputs-before.json'))),after=manifest();
 write('inputs-after.json',after);
 const changed=Object.keys(before.hashes).filter(p=>before.hashes[p]!==after.hashes[p]);
 console.log(JSON.stringify({changed,candidateMatches:Object.entries(frozen.files).every(([p,h])=>after.hashes[p]===h),headBefore:before.head,headAfter:after.head}));
 A.deepEqual(changed,[]);
} else throw Error('init|tests|seal required');
