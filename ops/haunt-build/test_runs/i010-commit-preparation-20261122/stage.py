from pathlib import Path
import json,hashlib,subprocess,datetime
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
git=lambda *args:subprocess.check_output(['git',*args],cwd=ROOT)
assert git('rev-parse','HEAD').decode().strip()=='dd13aff5c5318c0aedabea64fe2bad7ed915edbb'
assert git('branch','--show-current').decode().strip()=='build/haunt-full-roster-20261121'
assert not git('diff','--cached','--name-only').strip()
receipt=read(OPS/'reviews/root-crossing-ward-crossing-repair.json');review=read(OPS/'reviews/terra-crossing-ward-consumer-retest.json')
assert sha(OPS/'reviews/terra-crossing-ward-consumer-retest.json')=='26baa2b8d074862b5148b67ad55dfba6cfb81b546833380c05f6022917599539'
assert all(sha(ROOT/p)==h for p,h in receipt['sourceHashes'].items())
unrelated=read(OPS/'test_runs/i009-commit-preparation-20261122/unrelated-before.json');assert all(sha(ROOT/p)==h for p,h in unrelated.items())
meta={'schema':'haunt-build/root-crossing-ward-commit/1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'SCOPED_ACCEPTED_COMMIT_PENDING','base':receipt['baseCommit'],'sourceHashes':receipt['sourceHashes'],'candidate':{'path':'ops/haunt-build/reviews/root-crossing-ward-crossing-repair.json','sha256':sha(OPS/'reviews/root-crossing-ward-crossing-repair.json')},'independentReview':{'path':'ops/haunt-build/reviews/terra-crossing-ward-consumer-retest.json','sha256':sha(OPS/'reviews/terra-crossing-ward-consumer-retest.json')},'actualCommittedChecks':'PENDING','freshPhoneVisualCheck':'Root inspected repaired minotaur-room-a-candle-phone.png:390px controls readable, candle anchor reported.','limits':['DEV consumer only. No persistent restart, push, physical-phone, Grok or SYSTEM_VERIFIED claim.']}
(OPS/'reviews/root-crossing-ward-commit.json').write_text(json.dumps(meta,indent=2)+'\n')
paths=set(receipt['sourceHashes'])
for pattern in ['*crossing-ward*.json','i010-*.json']:
 paths.update(p.relative_to(ROOT).as_posix() for p in (OPS/'reviews').glob(pattern))
paths.update(['ops/haunt-build/crossing-ward-lane.json','ops/haunt-build/reviews/root-garment-repair-commit.json'])
folders=[p for p in (OPS/'test_runs').glob('i010-*') if p.is_dir()]
folders += [OPS/p for p in ['test_runs/browser-crossing-ward','test_runs/garment-repair-commit-semantic-t4RlDX','test_runs/garment-repair-commit-phone-80AqV9','test_runs/i009-postcommit-phone-preservation-20261122/after/garment-repair-commit-phone']]
for folder in folders:paths.update(p.relative_to(ROOT).as_posix() for p in folder.rglob('*') if p.is_file() and '__pycache__' not in p.parts)
for name in ['garment-repair-commit-phone-preservation.json','garment-repair-commit-phone-runner-output.txt']:paths.add('ops/haunt-build/test_runs/i009-postcommit-phone-preservation-20261122/'+name)
paths=sorted(paths);assert not set(paths)&set(unrelated)
for start in range(0,len(paths),35):subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*paths[start:start+35]],cwd=ROOT,check=True,capture_output=True)
staged=git('diff','--cached','--name-only').decode().splitlines();assert set(staged)<=set(paths)
assert all(hashlib.sha256(git('show',':'+p)).hexdigest()==h for p,h in receipt['sourceHashes'].items())
assert all(sha(ROOT/p)==h for p,h in unrelated.items())
(OUT/'staged-check.json').write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'paths':staged,'sourceBindings':len(receipt['sourceHashes']),'unrelatedPreserved':len(unrelated)},indent=2)+'\n')
subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',(OUT/'staged-check.json').relative_to(ROOT).as_posix()],cwd=ROOT,check=True,capture_output=True)
print(json.dumps({'staged':len(staged)+1,'sourceBindings':len(receipt['sourceHashes']),'unrelatedPreserved':len(unrelated)}))
