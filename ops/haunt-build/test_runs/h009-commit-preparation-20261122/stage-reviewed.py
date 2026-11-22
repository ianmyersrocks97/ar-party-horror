from pathlib import Path
import datetime, hashlib, json, subprocess
ROOT=Path('D:/AR-Party-Horror')
OPS=ROOT/'ops/haunt-build'
OUT=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def write(p,d):p.write_text(json.dumps(d,indent=2)+'\n',encoding='utf-8')
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
assert git('branch','--show-current').decode().strip()=='build/haunt-full-roster-20261121'
assert git('rev-parse','HEAD').decode().strip()=='9f66ad825ebefaf6e9d3cb397d92e442134805b0'
assert not git('diff','--cached','--name-only').strip(),'Existing index changes require reconciliation'
review=OPS/'reviews/sol-queen-architecture-retest.json'
assert sha(review)=='da1c2e09d0adcdc7eb23a12ea83526bcd3da9e44124f15f7519bd1b06e74fd27'
accept=read(review);assert accept['verdict']=='PASS_SCOPED_DEV_QUEEN_VENT_CONSUMER' and not accept['findings']
receipt_path=OPS/'reviews/root-queen-integration.json'; receipt=read(receipt_path)
for p,h in receipt['sourceHashes'].items():assert sha(ROOT/p)==h,p
for p,h in accept['candidate'].items():assert sha(ROOT/p)==h,p
unrelated=read(OUT/'unrelated-before.json')
for p,h in unrelated.items():assert (sha(ROOT/p) if (ROOT/p).exists() else None)==h,p
result=OPS/'test_runs/queen-architecture-candidate-semantic-ZExJ8F/result.json'
assert read(result)['status']=='PASS' and read(result)['sourceChanges']==[]
receipt['at']=datetime.datetime.now(datetime.timezone.utc).isoformat()
receipt['status']='ACCEPTED_SCOPED_QUEEN_READY_FOR_LOCAL_COMMIT'
receipt['architectureRepair']['independentAcceptance']={'receipt':str(review.relative_to(ROOT)).replace('\\','/'),'sha256':sha(review),'passed':201,'failed':0,'watchedFiles':111,'sourceChanges':[]}
receipt['architectureCandidateRegression']={'tests':689,'passed':689,'failed':0,'evidence':str(result.relative_to(ROOT)).replace('\\','/'),'sha256':sha(result),'sourceChanges':[]}
receipt['limits'][0]='Final architecture candidate: Sol201/201 and root689/689; actual committed regression and18 emulated phone checks are next. Earlier runs remain historical evidence at their recorded hashes.'
write(receipt_path,receipt)
paths=set(read(OUT/'final-paths.json'))
paths.update(receipt['sourceHashes'])
paths.add('gameplay-dev/minotaur-scene/sandbox/content/queen-vent.browser.test.cjs')
for parent in [OPS/'reviews',OPS/'test_runs']:
    for p in parent.iterdir():
        if 'queen' in p.name.lower() or p.name.startswith('h009-'):
            if p.is_file():paths.add(p.relative_to(ROOT).as_posix())
            else:paths.update(f.relative_to(ROOT).as_posix() for f in p.rglob('*') if f.is_file())
assert not paths.intersection(unrelated),'Unrelated paths selected'
for p in paths:
    assert (ROOT/p).is_file(),p
    assert not any(x in p.lower() for x in ['therapist','garment','i010','h010']),p
source=sorted(p for p in paths if p.startswith('gameplay-dev/'))
subprocess.run(['git','-c','core.whitespace=blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol','diff','--check','--',*source],cwd=ROOT,check=True)
write(OUT/'final-paths.json',sorted(paths))
for i in range(0,len(paths),35):subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*sorted(paths)[i:i+35]],cwd=ROOT,check=True,capture_output=True)
staged=git('diff','--cached','--name-only').decode().splitlines()
assert set(staged)<=paths,set(staged)-paths
bindings=dict(receipt['sourceHashes']);bindings['gameplay-dev/minotaur-scene/sandbox/content/queen-vent.browser.test.cjs']='05ebfb7292f9a8b128647f4e2b4d586a1270b4bdae69e2d41d7e1249cf82dcec'
for p,h in bindings.items():assert hashlib.sha256(git('show',':'+p)).hexdigest()==h,p
manifest={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'selected':len(paths),'staged':len(staged),'bytes':sum((ROOT/p).stat().st_size for p in paths),'sourceBindings':bindings,'stagedPaths':staged,'unrelatedUnchanged':True,'acceptanceSha256':sha(review),'reviewedSourceBlobsMatch':True}
write(OUT/'staged-check.json',manifest)
subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',(OUT/'staged-check.json').relative_to(ROOT).as_posix()],cwd=ROOT,check=True,capture_output=True)
print(json.dumps({k:v for k,v in manifest.items() if k not in ['sourceBindings','stagedPaths']}))
