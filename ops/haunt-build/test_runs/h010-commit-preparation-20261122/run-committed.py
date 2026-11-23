"""Run the actual committed content paths without watching unrelated worker files."""
from pathlib import Path
import datetime,hashlib,json,shutil,subprocess,sys,tempfile
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';RUNS=OPS/'test_runs';CONTENT='gameplay-dev/minotaur-scene/sandbox/content/'
mode=sys.argv[1];assert mode in ['semantic','phone']
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT,text=True).strip()
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.write_text(json.dumps(v,indent=2)+'\n',encoding='utf-8')
tracked=git('ls-files',CONTENT).splitlines()
sources=[p for p in tracked if Path(p).suffix in ['.cjs','.mjs','.js','.json','.html','.css']]
sources+=['gameplay-dev/minotaur-scene/server.cjs','gameplay-dev/minotaur-scene/sandbox/contract.cjs']
head=git('rev-parse','HEAD');before={p:sha(ROOT/p) for p in sources}
for p,h in before.items():assert hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=ROOT)).hexdigest()==h,p
if mode=='semantic':files=sorted(p for p in tracked if p.endswith('.test.cjs') and 'browser' not in Path(p).name)
else:
 names=['profession-programmer','profession-tracking','profession-warning','scenario-limits','spatial-items','player-support-items','profession-fisherman','queen-vent','garment-ward','crossing-ward','dracula-mirror']
 files=[CONTENT+p+'.browser.test.cjs' for p in names];assert all(p in tracked for p in files)
cmd=['node','--test','--test-concurrency=1','--test-reporter=tap',*files]
out=Path(tempfile.mkdtemp(prefix='dracula-commit-'+mode+'-',dir=RUNS));print('Evidence:',out,flush=True)
record={'schema':'haunt-committed-check-run/1','head':head,'branch':git('branch','--show-current'),'command':cmd,'testFiles':len(files),'startedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceFiles':before,'status':'RUNNING','watchScope':'All tracked content source plus actual server/Room; unrelated untracked P009/P010/I011 modules are not imported by these committed tests.'}
write(out/'result.json',record)
protected={}
if mode=='phone':
 protected=json.loads((RUNS/'i010-postcommit-phone-preservation-20261122/before-hashes.json').read_text(encoding='utf-8-sig'))
 for p in json.loads((OPS/'reviews/terra-dracula-actual-consumer.json').read_text(encoding='utf-8-sig'))['browserArtifacts']:protected[str(Path(p).relative_to('ops/haunt-build/test_runs')).replace('\\','/')]=sha(ROOT/p)
 protected={p:sha(RUNS/p) for p in sorted(protected)}
 for p in protected:
  dest=out/'prior-evidence'/p;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(RUNS/p,dest)
 write(out/'before-hashes.json',protected)
result=None
try:
 result=subprocess.run(cmd,cwd=ROOT,capture_output=True,timeout=1200)
 (out/'command.log').write_bytes(result.stdout+result.stderr)
finally:
 if protected:
  fresh={}
  for p,h in protected.items():
   dest=out/'fresh-evidence'/p;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(RUNS/p,dest);fresh[p]=sha(dest)
   assert sha(out/'prior-evidence'/p)==h;shutil.copy2(out/'prior-evidence'/p,RUNS/p)
  restored=all(sha(RUNS/p)==h for p,h in protected.items())
  write(out/'preservation.json',{'before':protected,'fresh':fresh,'files':len(protected),'restoredExactly':restored})
  print('Restored historical phone artifacts:',len(protected),restored,flush=True);assert restored
after={p:sha(ROOT/p) for p in sources};changes=[p for p in sources if after[p]!=before[p]]
record.update({'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':result.returncode,'sourceChanges':changes,'headAfter':git('rev-parse','HEAD'),'logSha256':sha(out/'command.log')})
record['status']='PASS' if result.returncode==0 and not changes and head==record['headAfter'] else 'FAIL'
write(out/'result.json',record)
print((result.stdout+result.stderr).decode('utf-8',errors='replace')[-2000:]);print('Evidence:',out,record['status'],flush=True)
sys.exit(0 if record['status']=='PASS' else 1)
