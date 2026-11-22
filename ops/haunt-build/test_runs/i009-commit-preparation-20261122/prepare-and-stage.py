from pathlib import Path
import datetime,hashlib,json,shutil,subprocess
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).parent
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,indent=2)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
assert git('branch','--show-current').decode().strip()=='build/haunt-full-roster-20261121'
assert git('rev-parse','HEAD').decode().strip()=='591ab7ae9226940f48780786426a901da78760bd'
assert not git('diff','--cached','--name-only').strip()
review=OPS/'reviews/terra-garment-consumer-retest.json';accept=read(review)
assert sha(review)=='5f622a00599c9be16b6f4927dad9fb880f3239f72442b55f9cb2709b47512000'
assert accept['verdict']=='SCOPED_CONSUMER_ACCEPTED'
receipt=read(OPS/'reviews/root-garment-integration.json')
assert sha(OPS/'reviews/root-garment-integration.json')==accept['rootReceipt']['sha256']
for p,h in {**receipt['sourceHashes'],**receipt['browserArtifacts']}.items():assert sha(ROOT/p)==h,p
unrelated=read(OPS/'test_runs/h009-commit-preparation-20261122/unrelated-before.json')
for p,h in unrelated.items():assert (sha(ROOT/p) if (ROOT/p).exists() else None)==h,p
write(OUT/'unrelated-before.json',unrelated)
shutil.copy2(OPS/'candidate-commit-receipt.json',OUT/'prior-candidate-commit-receipt.json')
phone=OPS/'test_runs/i009-postcommit-phone-preservation-20261122';phone.mkdir(exist_ok=False)
old=read(OPS/'test_runs/h009-postcommit-phone-preservation-20261122/before-hashes.json')
for p,h in receipt['browserArtifacts'].items():old[p.removeprefix('ops/haunt-build/test_runs/')]=h
assert len(old)==242,len(old)
for rel,digest in old.items():
 src=OPS/'test_runs'/rel;assert sha(src)==digest,rel
 dst=phone/'before'/rel;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst)
write(phone/'before-hashes.json',old)
runner=(OPS/'test_runs/h009-postcommit-phone-preservation-20261122/run.py').read_text(encoding='utf-8-sig').replace("'queen-vent.browser.test.cjs']","'queen-vent.browser.test.cjs','garment-ward.browser.test.cjs']").replace('queen-commit-phone','garment-commit-phone')
(phone/'run.py').write_text(runner,encoding='utf-8')
runner=(OPS/'test_runs/h009-commit-preparation-20261122/run-semantic.py').read_text(encoding='utf-8-sig').replace('queen-candidate-semantic','garment-commit-semantic').replace('root-queen-integration.json','root-garment-integration.json').replace("['queen-vent-ward.test.cjs','queen-vent-runtime.test.cjs','queen-vent-consumer.test.cjs']","['garment-ward-items.test.cjs','garment-ward-runtime.test.cjs']")
(OUT/'run-semantic.py').write_text(runner,encoding='utf-8')
commit_receipt={'schema':'haunt-build/root-garment-commit/1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'ACCEPTED_READY_FOR_SCOPED_LOCAL_COMMIT','base':'591ab7ae9226940f48780786426a901da78760bd','candidateReceipt':accept['rootReceipt'],'independentReview':{'path':review.relative_to(ROOT).as_posix(),'sha256':sha(review)},'sourceHashes':receipt['sourceHashes'],'candidateTests':{'passed':307,'failed':0,'emulatedPhone':2},'committedChecks':'PENDING','limits':['D56 typed DEV curse producer only; natural haunt curse-grab producer pending.','No push, persistent restart, physical-phone, Grok orSYSTEM_VERIFIED claim.']}
write(OPS/'reviews/root-garment-commit.json',commit_receipt)
cont=read(OPS/'continuation.json');cont['updatedAt']=commit_receipt['at'];cont['next']=['Commit accepted D56consumer and run actual committed regression plus20 emulatedphone journeys.','Repair H010snapshot purity residual then independently retest and integrate Dracula actualconsumer.','Repair I010complete nine-family sourcecontract; P009realbreather consumer and nextprofession entry remain pending.'];write(OPS/'continuation.json',cont)
progress=OPS/'progress.md';text=progress.read_text(encoding='utf-8-sig');intro='D56 typed curse consumer accepted: root307/307 including2emulatedphone coldload journeys; Terra original32/32, extended38/38, focused95/95. Scopedlocalcommit checks next. H010snapshot purity repair and I010nine-family repair pending; fullroster remains open.\n\n';progress.write_text(text.replace('# HAUNT full-roster local build\n\n','# HAUNT full-roster local build\n\n'+intro,1),encoding='utf-8')
paths=set(receipt['sourceHashes'])|set(receipt['browserArtifacts'])
paths.update('ops/haunt-build/'+x for x in ['catalog_manifest.json','coverage.json','work_queue.jsonl','continuation.json','progress.md','candidate-commit-receipt.json','reviews/root-queen-integration.json','reviews/root-garment-commit.json'])
for parent in [OPS/'reviews',OPS/'test_runs']:
 for p in parent.iterdir():
  if 'garment' in p.name.lower() or p.name.startswith('i009-') or p.name=='luna-d56-consumer-plan.json' or p.name.startswith('queen-commit-') or p.name=='h009-postcommit-phone-preservation-20261122':
   files=[p] if p.is_file() else [f for f in p.rglob('*') if f.is_file()]
   paths.update(f.relative_to(ROOT).as_posix() for f in files if '/h010-before/' not in f.as_posix())
assert not paths.intersection(unrelated),paths.intersection(unrelated)
for p in paths:
 assert (ROOT/p).is_file(),p
 assert not any(x in p.lower() for x in ['therapist','crossing-ward','dracula-mirror']),p
source=sorted(p for p in paths if p.startswith('gameplay-dev/'))
subprocess.run(['git','-c','core.whitespace=blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol','diff','--check','--',*source],cwd=ROOT,check=True)
write(OUT/'final-paths.json',sorted(paths));paths.add((OUT/'final-paths.json').relative_to(ROOT).as_posix())
for i in range(0,len(paths),35):subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*sorted(paths)[i:i+35]],cwd=ROOT,check=True,capture_output=True)
staged=git('diff','--cached','--name-only').decode().splitlines();assert set(staged)<=paths,set(staged)-paths
for p,h in receipt['sourceHashes'].items():assert hashlib.sha256(git('show',':'+p)).hexdigest()==h,p
result={'at':commit_receipt['at'],'selected':len(paths),'staged':len(staged),'sourceBindings':receipt['sourceHashes'],'stagedPaths':staged,'unrelatedUnchanged':True,'reviewSha256':sha(review),'reviewedSourceBlobsMatch':True}
write(OUT/'staged-check.json',result);subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',(OUT/'staged-check.json').relative_to(ROOT).as_posix()],cwd=ROOT,check=True,capture_output=True)
print(json.dumps({k:v for k,v in result.items() if k not in ['sourceBindings','stagedPaths']}))
