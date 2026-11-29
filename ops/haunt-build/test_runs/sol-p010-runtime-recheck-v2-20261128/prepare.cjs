'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const ROOT='C:/AR-Party-Horror',OUT=__dirname,prior=path.join(ROOT,'ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128');
const git=(...args)=>cp.execFileSync('git',args,{cwd:ROOT,encoding:'utf8'}).trim();
assert.equal(fs.realpathSync(process.cwd()).toLowerCase(),fs.realpathSync(ROOT).toLowerCase());
assert.equal(git('branch','--show-current'),'build/haunt-full-roster-20261121');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,p))).digest('hex');
const manifestPath='ops/haunt-build/test_runs/p010-root-repair-20261128/recheck-candidate-v2.json',manifest=JSON.parse(fs.readFileSync(path.join(ROOT,manifestPath)));
const hashes=Object.fromEntries(Object.keys(manifest.files).map(p=>[p,sha(p)]));assert.deepEqual(hashes,manifest.files);
const protectedFiles=git('ls-files','--','gameplay-dev/minotaur-scene','host','phone').split(/\r?\n/).filter(p=>fs.existsSync(path.join(ROOT,p)));
const contracts=['ops/haunt-build/reviews/sol-p010-faith-leader-source-contract.json','ops/haunt-build/reviews/terra-faith-leader-consumer-contract.json','ops/haunt-build/reviews/sol-p010-runtime-review-20261128.json','ops/haunt-build/reviews/sol-p010-runtime-recheck-20261128.json','gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md','gameplay-dev/full-roster-20261121/source-manifest.json',manifestPath,'ops/haunt-build/test_runs/p010-root-repair-20261128/candidate-v2-before.json'];
const sourceHashes=Object.fromEntries([...new Set([...protectedFiles,...Object.keys(hashes),...contracts])].sort().map(p=>[p,sha(p)]));
fs.writeFileSync(path.join(OUT,'before.json'),JSON.stringify({at:new Date().toISOString(),cwd:process.cwd(),branch:git('branch','--show-current'),head:git('rev-parse','HEAD'),manifest:manifestPath,manifestSha256:sha(manifestPath),candidateHashes:hashes,sourceHashes},null,2));
for(const file of ['harness.cjs','recheck-probes.cjs','original-probes.cjs']){
 const content=fs.readFileSync(path.join(prior,file),'utf8').replaceAll('p010-root-repair-20261128/recheck-candidate.json','p010-root-repair-20261128/recheck-candidate-v2.json');
 fs.writeFileSync(path.join(OUT,file),content);
}
// Run the original observations unchanged except the candidate manifest path.
fs.writeFileSync(path.join(OUT,'adaptations.json'),JSON.stringify({originalProbes:'Only frozen manifest path changed; obsolete disclosure and direct-module alias assertions preserved with expected failures.',recheckProbes:'Copy then update only compatibility policy from simulated to implemented, and add corrected watermark lifecycle/tamper assertions. Original prior evidence is read-only and remains preserved.'},null,2));
console.log(JSON.stringify({cwd:process.cwd(),branch:git('branch','--show-current'),candidateMatches:true,sourceHashCount:Object.keys(sourceHashes).length}));
