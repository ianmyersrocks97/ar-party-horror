import datetime, hashlib, json, pathlib, re, shutil, subprocess

ROOT = pathlib.Path('C:/AR-Party-Horror')
OWN = ROOT / 'ops/haunt-build/test_runs/sol-i011-residual-recheck-20261129'
NODE = shutil.which('node') or 'C:/Program Files/nodejs/node.exe'
def stamp(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name, value): (OWN/name).write_text(json.dumps(value, indent=2)+'\n', encoding='utf-8')
def git(*args): return subprocess.check_output(['git',*args], cwd=ROOT, text=True).strip()

manifest = json.loads((ROOT/'ops/haunt-build/test_runs/i011-root-residual-20261129/candidate.json').read_text(encoding='utf-8-sig'))
paths = set(manifest['verifiedArtifacts']) | set(manifest['sourceFiles']) | {
 'ops/haunt-build/reviews/terra-i011-residual-repair-20261129.json',
 'ops/haunt-build/test_runs/i011-root-residual-20261129/candidate.json',
 'ops/haunt-build/test_runs/i011-root-residual-20261129/routing.json',
 'gameplay-dev/minotaur-scene/sandbox/contract.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs',
 'gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs',
 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'}
for folder in ['sol-i011-review-20261128','sol-i011-lifecycle-recheck-20261128','terra-i011-residual-repair-20261129','i011-root-residual-20261129']:
 paths.update(p.relative_to(ROOT).as_posix() for p in (ROOT/'ops/haunt-build/test_runs'/folder).rglob('*') if p.is_file())
def snapshot(): return {p:{'sha256':sha(ROOT/p),'size':(ROOT/p).stat().st_size} for p in sorted(paths)}
before=snapshot()
save('inputs-before.json',before)
preflight={'at':stamp(),'actualCwd':str(ROOT.resolve()),'branch':git('branch','--show-current'),'head':git('rev-parse','HEAD'),'node':NODE,'nodeVersion':subprocess.check_output([NODE,'--version'],text=True).strip(),'candidateMatchesManifest':{p:sha(ROOT/p)==h for p,h in manifest['sourceFiles'].items()},'candidateCommitMatchesFiles':{p:hashlib.sha256(subprocess.check_output(['git','show','52dff31c5649b2c5401c0e6a8468336e0439bbd4:'+p],cwd=ROOT)).hexdigest()==h for p,h in manifest['sourceFiles'].items()}}
save('preflight.json',preflight)
assert preflight['branch']=='build/haunt-full-roster-20261121'
assert all(preflight['candidateMatchesManifest'].values()) and all(preflight['candidateCommitMatchesFiles'].values())

copies={
 'contract-probes.cjs':'ops/haunt-build/test_runs/sol-i011-review-20261128/contract-probes.cjs',
 'original-independent-probes.cjs':'ops/haunt-build/test_runs/sol-i011-lifecycle-recheck-20261128/independent-probes.cjs',
 'module-original.test.cjs':'gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.test.cjs'}
for dest,src in copies.items(): shutil.copyfile(ROOT/src,OWN/dest)
module=(OWN/'module-original.test.cjs').read_text()
for old,new in [("require('./monster-control-items.cjs')","require('../../../../gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs')"),("require('../contract.cjs')","require('../../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs')"),("require('./catalog.cjs')","require('../../../../gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs')")]:
 assert module.count(old)==1
 module=module.replace(old,new)
(OWN/'module.test.cjs').write_text(module,encoding='utf-8')
original=(OWN/'original-independent-probes.cjs').read_text()
adapted=original
start=adapted.index(" const before=JSON.stringify(rt.state),rejected=")
end=adapted.index("\n});",start)
adapted=adapted[:start]+" const accepted=attempt(()=>M.use(rt,req));A.equal(accepted.result?.committed,true);A.notEqual(accepted.result.receipt.monsterInstanceId,r.result.receipt.monsterInstanceId);\n A.equal(M.use(r.rt,req).committed,true,'live private binding survives cleanup');\n observations['restore-marker-cause-control']={acceptedReceipt:accepted.result.receipt,liveCommitted:true};"+adapted[end:]
old="candidate.receipts[1].usesAfter=2;A.equal(M.validateState(r.rt,candidate,30000),true);"
assert adapted.count(old)==1
adapted=adapted.replace(old,old.replace(',true)',',false)')).replace('historicalContradictionAccepted:true','historicalContradictionAccepted:false')
adapted=adapted.replace('diagnostic: live binding or absent retired marker permits the identical eligible payment','updated diagnostic: restored and live entities permit the identical eligible payment')
adapted=adapted.replace('diagnostic: altered historical stock passes while increased present stock remains rejected','updated diagnostic: altered historical stock and increased present stock both reject')
(OWN/'adapted-independent-probes.cjs').write_text(adapted,encoding='utf-8')
import difflib
(OWN/'diagnostic-expectations.diff').write_text(''.join(difflib.unified_diff(original.splitlines(True),adapted.splitlines(True),fromfile='original-independent-probes.cjs',tofile='adapted-independent-probes.cjs')),encoding='utf-8')
save('copy-audit.json',{'sources':{dest:{'source':src,'sourceSha256':sha(ROOT/src),'copySha256':sha(OWN/dest)} for dest,src in copies.items()},'writePathInspection':'Only contract and independent probes call fs.writeFileSync, with path.join(__dirname, observations filename). Module tests read the draft source relative to cwd; no file writes. Same-depth copies resolve repository root using ../../../... Supplemental probes have no file writes. Runner writes only OWN.','adaptations':'Module: three require paths only. Independent: only diagnostics 27 and 29 updated to required fixed behavior; original remains exact, raw run retained. Titles made truthful. See diagnostic-expectations.diff.'})
inspection=[]
for command in [['git','diff','52dff31^','52dff31','--',*manifest['sourceFiles'].keys()],['git','status','--short','--',*manifest['sourceFiles'].keys()]]:
 inspection.append({'at':stamp(),'command':command,'cwd':str(ROOT),'output':subprocess.check_output(command,cwd=ROOT,text=True)})
save('inspection.json',inspection)
results=[]
for label,file in [('module','module.test.cjs'),('original-contract','contract-probes.cjs'),('raw-old-diagnostics','original-independent-probes.cjs'),('adapted-independent','adapted-independent-probes.cjs'),('fresh-residual','fresh-residual-probes.cjs')]:
 command=[NODE,'--test','--test-reporter=tap',(OWN/file).relative_to(ROOT).as_posix()]
 started=stamp(); result=subprocess.run(command,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT); finished=stamp()
 log=OWN/(label+'.tap');log.write_bytes(result.stdout)
 output=result.stdout.decode('utf-8',errors='replace')
 counts={key:int(re.search(r'^# '+key+r' (\d+)',output,re.M).group(1)) for key in ['tests','pass','fail'] if re.search(r'^# '+key+r' (\d+)',output,re.M)}
 results.append({'label':label,'command':command,'cwd':str(ROOT),'startedAt':started,'finishedAt':finished,'exitCode':result.returncode,'counts':counts,'log':log.relative_to(ROOT).as_posix(),'sha256':sha(log)})
 if label=='raw-old-diagnostics' and (OWN/'independent-observations.json').exists(): shutil.copyfile(OWN/'independent-observations.json',OWN/'raw-old-observations.json')
 save('commands.json',results)
 print(label,result.returncode,counts,flush=True)
after=snapshot();save('inputs-after.json',after)
save('preservation.json',{'at':stamp(),'protectedFiles':len(paths),'changedInputs':[p for p in sorted(paths) if before[p]!=after[p]],'headAfter':git('rev-parse','HEAD'),'branchAfter':git('branch','--show-current')})
