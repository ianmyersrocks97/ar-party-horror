from pathlib import Path
import json,hashlib,subprocess,sys,shutil,datetime
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';RUNS=OPS/'test_runs';OUT=RUNS/'i010-postcommit-phone-preservation-20261122'
assert not OUT.exists();OUT.mkdir()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=json.loads((RUNS/'i009-postcommit-phone-preservation-20261122/before-hashes.json').read_text(encoding='utf-8-sig'))
cross=json.loads((OPS/'reviews/root-crossing-ward-integration.json').read_text(encoding='utf-8-sig'))['phoneEvidence']
names=set(prior)|{str(Path(p).relative_to('ops/haunt-build/test_runs')).replace('\\','/') for p in cross}
before={p:sha(RUNS/p) for p in sorted(names)}
for p in before:
 d=OUT/'before'/p;d.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(RUNS/p,d)
(OUT/'before-hashes.json').write_text(json.dumps(before,indent=2)+'\n')
files=['profession-programmer.browser.test.cjs','profession-tracking.browser.test.cjs','profession-warning.browser.test.cjs','scenario-limits.browser.test.cjs','spatial-items.browser.test.cjs','player-support-items.browser.test.cjs','profession-fisherman.browser.test.cjs','queen-vent.browser.test.cjs','garment-ward.browser.test.cjs','crossing-ward.browser.test.cjs']
cmd=['node','ops/haunt-build/run-checks.cjs','crossing-commit-phone','node','--test','--test-concurrency=1','--test-reporter=tap',*['gameplay-dev/minotaur-scene/sandbox/content/'+p for p in files]]
result=None
try:
 result=subprocess.run(cmd,cwd=ROOT,capture_output=True);(OUT/'driver.log').write_bytes(result.stdout+result.stderr);print(result.stdout.decode(errors='replace')[-1700:],flush=True)
finally:
 after={}
 for p,h in before.items():
  d=OUT/'after'/p;d.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(RUNS/p,d);after[p]=sha(d);assert sha(OUT/'before'/p)==h;shutil.copy2(OUT/'before'/p,RUNS/p)
 restored=all(sha(RUNS/p)==h for p,h in before.items())
 (OUT/'preservation.json').write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'exitCode':result.returncode if result else None,'before':before,'after':after,'files':len(before),'restoredExactly':restored},indent=2)+'\n')
 print('Restored',len(before),'historical phone artifacts exactly:',restored,flush=True);assert restored
if result:sys.exit(result.returncode)
