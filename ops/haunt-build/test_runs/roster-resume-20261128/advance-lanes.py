import sys,json,hashlib,subprocess,datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4];OUT=Path(__file__).parent
sys.path.insert(0,str(ROOT/'ops/haunt-build'));import campaign as c
db=c.connect()
def write(n,v):(OUT/n).write_text(json.dumps(v,indent=2)+'\n',encoding='utf-8')
author=json.loads((ROOT/'ops/haunt-build/reviews/luna-monster-control-author.json').read_text())
for f in author['implementation']['files']:
 assert hashlib.sha256((ROOT/f['path']).read_bytes()).hexdigest()==f['sha256']
with (OUT/'i011-root-check.tap').open('wb') as log:
 code=subprocess.run(['node','--test','--test-reporter=tap','gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.test.cjs'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT).returncode
assert code==0
c.transition(db,'I-011-monster-control','REVIEW',owner='luna:I011-resume-20261128',reason='Actual T3 Luna completion delivered and executedModel gpt-6-luna verified; three owned file hashes match author report, root reran11/11. Independent Sol source review next; Grok ENV_BLOCKED; no source promotion or consumers.',evidence=['ops/haunt-build/reviews/luna-monster-control-author.json','ops/haunt-build/test_runs/roster-resume-20261128/completed-workers.json','ops/haunt-build/test_runs/roster-resume-20261128/i011-root-check.tap'])
h=dict(db.execute("SELECT * FROM jobs WHERE id='H-013-source-batch'").fetchone());assert h['owner'] is None
write('h013-before.json',h)
remaining=[x for x in json.loads(h['entries']) if x!='finale:H8-02'];assert remaining==['finale:H8-03']
c.enqueue(db,{'id':h['id'],'stream':h['stream'],'entries':remaining,'deps':json.loads(h['deps']),'owned_paths':json.loads(h['owned_paths']),'state':h['state'],'reason':'H8-02 split to bounded isolated H011 fire-contact candidate after current Sol source audit. H8-03 remains on original dependencies/ownership; no acceptance inferred.'})
base='gameplay-dev/minotaur-scene/sandbox/content/'
c.enqueue(db,{'id':'H-011-pharaoh-fire-contact','stream':'H011fire','entries':['finale:H8-02'],'deps':[],'owned_paths':[base+'pharaoh-fire-contact'+ext for ext in ['.cjs','.json','.test.cjs']]+['ops/haunt-build/reviews/luna-pharaoh-fire-contact-author.json'],'state':'READY','reason':'Sol exact contract sol-h011-resume-source-contract-20261128.json supports isolated DRAFT three-current-distinct-fire clause. No invented duration/solo adaptation; real weapon/contact producer, UI and Grok review pending. H013 split archived; no existing live owner.'})
h=c.claim(db,'luna:H011-fire-20261128',1800,'H011fire');assert h
c.transition(db,h['id'],'IMPLEMENTING',owner=h['owner'],reason='Dispatch Luna to four exclusive new paths from exact Sol contract. No shared runtime modifications.')
write('h011-claim.json',h)
c.export(db)
paths=[f['path'] for f in author['implementation']['files']]+['ops/haunt-build/reviews/luna-monster-control-author.json','ops/haunt-build/reviews/sol-i011-monster-control-source-contract.json']
paths.extend(p.relative_to(ROOT).as_posix() for p in (ROOT/'ops/haunt-build/test_runs/i011-resume-20261128').rglob('*') if p.is_file())
assert not subprocess.check_output(['git','diff','--cached','--name-only'],cwd=ROOT,text=True).strip()
subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*paths],cwd=ROOT,check=True)
actual=subprocess.check_output(['git','diff','--cached','--name-only'],cwd=ROOT,text=True).splitlines()
assert set(actual)==set(paths),(actual,paths)
subprocess.run(['git','commit','-m','Add gated D213 and D227 monster control candidate'],cwd=ROOT,check=True)
commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
write('i011-commit.json',{'commit':commit,'paths':paths,'tests':'11 passed, 0 failed','state':'REVIEW','consumerIntegration':False,'GrokAcceptance':'ENV_BLOCKED'})
print(json.dumps({'I011Commit':commit,'H011Revision':h['revision']}))
