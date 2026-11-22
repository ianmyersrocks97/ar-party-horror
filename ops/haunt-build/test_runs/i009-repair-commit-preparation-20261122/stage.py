from pathlib import Path
import datetime, hashlib, json, subprocess
ROOT=Path('D:/AR-Party-Horror'); OPS=ROOT/'ops/haunt-build'; OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
git=lambda *args:subprocess.check_output(['git',*args],cwd=ROOT)
assert git('rev-parse','HEAD').decode().strip()=='d4fab8bbff010fd8074182df6075598e2ff3e230'
assert git('branch','--show-current').decode().strip()=='build/haunt-full-roster-20261121'
assert not git('diff','--cached','--name-only').strip(),'Unexpected existing stage'
receipt=read(OPS/'reviews/root-garment-projection-repair.json')
review=read(OPS/'reviews/sol-garment-projection-regression-review.json')
assert review['verdict']=='PASS_SCOPED_D56_PROJECTION_AND_LAZY_SETUP_REPAIR'
assert sha(OPS/'reviews/sol-garment-projection-regression-review.json')=='889cb77e1039df9927c15ad8a58131128ee765bce6affc056961034bd9420fda'
assert review['candidateSourceBindings']==receipt['sourceHashes']
assert all(sha(ROOT/p)==h for p,h in receipt['sourceHashes'].items())
unrelated=read(OPS/'test_runs/i009-commit-preparation-20261122/unrelated-before.json')
assert all(sha(ROOT/p)==h for p,h in unrelated.items()),'Unrelated edits changed'
meta={'schema':'haunt-build/root-garment-repair-commit/1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'SCOPED_ACCEPTED_COMMIT_PENDING','base':'d4fab8bbff010fd8074182df6075598e2ff3e230','candidateReceipt':{'path':'ops/haunt-build/reviews/root-garment-projection-repair.json','sha256':sha(OPS/'reviews/root-garment-projection-repair.json')},'independentReview':{'path':'ops/haunt-build/reviews/sol-garment-projection-regression-review.json','sha256':sha(OPS/'reviews/sol-garment-projection-regression-review.json')},'sourceHashes':receipt['sourceHashes'],'scopedChecks':{'root':103,'Sol':177,'failed':0},'actualCommittedChecks':'PENDING','limits':['Natural curse-grab producer pending; typed DEV incoming curse only.','No persistent restart, push, physical-phone, Grok or SYSTEM_VERIFIED claim.']}
(OPS/'reviews/root-garment-repair-commit.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
paths=set(receipt['changedPaths'])
for name in ['root-garment-projection-repair.json','sol-garment-projection-regression-review.json','sol-garment-projection-regression-command.log','root-garment-repair-commit.json','i009-projection-regression-routing-20261122.json']:
    paths.add('ops/haunt-build/reviews/'+name)
for folder in ['test_runs/garment-commit-semantic-u1FBKn','test_runs/garment-commit-phone-Epr34v','test_runs/i009-projection-repair-20261122','test_runs/sol-garment-projection-regression-20261122','test_runs/i009-postcommit-phone-preservation-20261122/after/garment-commit-phone','test_runs/i009-repair-commit-preparation-20261122']:
    paths.update(p.relative_to(ROOT).as_posix() for p in (OPS/folder).rglob('*') if p.is_file())
for name in ['garment-commit-phone-preservation.json','garment-commit-phone-runner-output.txt']:
    paths.add('ops/haunt-build/test_runs/i009-postcommit-phone-preservation-20261122/'+name)
paths=sorted(paths)
assert not set(paths)&set(unrelated)
for start in range(0,len(paths),35):subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*paths[start:start+35]],cwd=ROOT,check=True,capture_output=True)
staged=git('diff','--cached','--name-only').decode().splitlines()
assert set(staged)<=set(paths)
assert all(hashlib.sha256(git('show',':'+p)).hexdigest()==h for p,h in receipt['sourceHashes'].items())
assert all(sha(ROOT/p)==h for p,h in unrelated.items())
(OUT/'staged-check.json').write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'paths':staged,'sourceBindings':len(receipt['sourceHashes']),'unrelatedPreserved':len(unrelated)},indent=2)+'\n')
subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',(OUT/'staged-check.json').relative_to(ROOT).as_posix()],cwd=ROOT,check=True)
print(json.dumps({'staged':len(staged)+1,'sourceBindings':25,'unrelatedPreserved':len(unrelated)}))
