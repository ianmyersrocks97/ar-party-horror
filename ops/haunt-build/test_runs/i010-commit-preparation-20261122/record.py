from pathlib import Path
import json,hashlib,subprocess,re,datetime,importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';RUNS=OPS/'test_runs'
read=lambda p:json.loads(p.read_text(encoding='utf-8-sig'));sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();checks=[]
for label,expected in [('crossing-commit-semantic',780),('crossing-commit-phone',22)]:
 files=list(RUNS.glob(label+'-*/result.json'));assert len(files)==1,files;p=files[0];r=read(p);log=p.with_name('command.log').read_text(encoding='utf-8-sig')
 assert r['commit']==head and r['status']=='PASS' and r['sourceChanges']==[],r
 passed=int(re.search(r'^# pass (\d+)$',log,re.M)[1]);failed=int(re.search(r'^# fail (\d+)$',log,re.M)[1]);assert passed==expected and failed==0,(passed,failed)
 checks.append({'path':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'passed':passed,'failed':failed,'sourceChanges':r['sourceChanges']})
p=OPS/'reviews/root-crossing-ward-commit.json';meta=read(p)
assert all(sha(ROOT/f)==h and hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+f],cwd=ROOT)).hexdigest()==h for f,h in meta['sourceHashes'].items())
unrelated=read(RUNS/'i009-commit-preparation-20261122/unrelated-before.json');assert all(sha(ROOT/f)==h for f,h in unrelated.items())
pres=RUNS/'i010-postcommit-phone-preservation-20261122/preservation.json';pv=read(pres);assert pv['restoredExactly']
meta.update({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'LOCALLY_COMMITTED_AND_REGRESSION_CHECKED','commit':head,'actualCommittedChecks':checks,'phoneEvidencePreservation':{'path':pres.relative_to(ROOT).as_posix(),'sha256':sha(pres),'files':pv['files'],'restoredExactly':True},'unrelatedPreserved':len(unrelated)})
p.write_text(json.dumps(meta,indent=2)+'\n')
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect();m.transition(db,'I-010-crossing-wards','REVIEW',reason='Independently accepted actual crossing consumer locally committed '+head+'; actual committed780semantic22emulatedphonePASS and historical artifacts restored. No Grok/system promotion.',evidence=[p.relative_to(ROOT).as_posix()]);m.audit(db);m.export(db)
print(json.dumps({'commit':head,'checks':checks,'receiptSha256':sha(p),'preserved':len(unrelated)},indent=2))
